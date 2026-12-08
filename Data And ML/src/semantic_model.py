"""
Semantic Similarity Text Classifier for ScamLens (Replaces Logistic Regression).

Embeds messages into an L2-normalized multi-granular semantic vector space
combining word n-grams (1, 2) and subword character n-grams (3, 5), then
classifies inputs by contrasting Cosine Similarity against labeled Scam and
Legitimate reference exemplars (Top-K Nearest Semantic Prototype Margin).
"""
from __future__ import annotations

import numpy as np
from typing import Any, Dict, List, Optional, Sequence
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.pipeline import FeatureUnion
from sklearn.preprocessing import normalize


class SemanticSimilarityClassifier(ClassifierMixin, BaseEstimator):
    """
    Contrastive Cosine Semantic Similarity classifier for scam detection.

    For any query message q:
      sim_scam(q) = mean of top-K cosine similarities to known Scam exemplars
      sim_ham(q)  = mean of top-K cosine similarities to known Legitimate exemplars
      P(Scam | q) = sigmoid(temperature * (sim_scam(q) - sim_ham(q)) + bias)
    """

    _estimator_type = "classifier"

    def __sklearn_tags__(self):
        tags = super().__sklearn_tags__()
        tags.estimator_type = "classifier"
        return tags

    def __init__(
        self,
        k_neighbors: int = 5,
        word_weight: float = 1.0,
        char_weight: float = 0.75,
        max_word_features: int = 25000,
        max_char_features: int = 30000,
        temperature: float = 12.0,
        bias: float = 0.0,
    ):
        self.k_neighbors = k_neighbors
        self.word_weight = word_weight
        self.char_weight = char_weight
        self.max_word_features = max_word_features
        self.max_char_features = max_char_features
        self.temperature = temperature
        self.bias = bias

    def fit(
        self,
        X: Sequence[str],
        y: Sequence[int],
        categories: Optional[Sequence[str]] = None,
    ) -> "SemanticSimilarityClassifier":
        texts = [str(t) if t is not None else "" for t in X]
        y_arr = np.asarray(y, dtype=int)
        cats = list(categories) if categories is not None else ["general"] * len(texts)

        self.vectorizer_ = FeatureUnion(
            [
                (
                    "word",
                    TfidfVectorizer(
                        ngram_range=(1, 2),
                        max_features=self.max_word_features,
                        sublinear_tf=True,
                        min_df=1,
                    ),
                ),
                (
                    "char",
                    TfidfVectorizer(
                        analyzer="char_wb",
                        ngram_range=(3, 5),
                        max_features=self.max_char_features,
                        sublinear_tf=True,
                        min_df=2,
                    ),
                ),
            ],
            transformer_weights={
                "word": self.word_weight,
                "char": self.char_weight,
            },
        )

        X_emb = normalize(self.vectorizer_.fit_transform(texts), norm="l2")

        scam_mask = y_arr == 1
        ham_mask = y_arr == 0

        self.scam_vecs_ = X_emb[scam_mask]
        self.ham_vecs_ = X_emb[ham_mask]
        self.scam_categories_ = [c for c, m in zip(cats, scam_mask) if m]
        self.ham_categories_ = [c for c, m in zip(cats, ham_mask) if m]
        self.scam_previews_ = [t[:140] for t, m in zip(texts, scam_mask) if m]
        self.ham_previews_ = [t[:140] for t, m in zip(texts, ham_mask) if m]
        self.classes_ = np.array([0, 1])
        return self

    def _embed(self, X: Sequence[str]):
        texts = [str(t) if t is not None else "" for t in X]
        return normalize(self.vectorizer_.transform(texts), norm="l2")

    def similarity_scores(self, X: Sequence[str]) -> Dict[str, Any]:
        """Computes semantic similarity metrics and top matching exemplar metadata."""
        Q = self._embed(X)
        sim_scam_mat = cosine_similarity(Q, self.scam_vecs_)
        sim_ham_mat = cosine_similarity(Q, self.ham_vecs_)

        k_s = min(self.k_neighbors, sim_scam_mat.shape[1])
        k_h = min(self.k_neighbors, sim_ham_mat.shape[1])

        top_s_idx = np.argsort(sim_scam_mat, axis=1)[:, -k_s:]
        top_h_idx = np.argsort(sim_ham_mat, axis=1)[:, -k_h:]

        top_s = np.take_along_axis(sim_scam_mat, top_s_idx, axis=1)
        top_h = np.take_along_axis(sim_ham_mat, top_h_idx, axis=1)

        scam_sim = top_s.mean(axis=1)
        ham_sim = top_h.mean(axis=1)
        margin = scam_sim - ham_sim
        probs = 1.0 / (1.0 + np.exp(-(self.temperature * margin + self.bias)))

        best_scam_idx = top_s_idx[:, -1]
        best_ham_idx = top_h_idx[:, -1]

        return {
            "probs": probs,
            "scam_sim": scam_sim,
            "ham_sim": ham_sim,
            "max_scam_sim": top_s[:, -1],
            "max_ham_sim": top_h[:, -1],
            "margin": margin,
            "top_scam_categories": [self.scam_categories_[i] for i in best_scam_idx],
            "top_ham_categories": [self.ham_categories_[i] for i in best_ham_idx],
            "top_scam_previews": [self.scam_previews_[i] for i in best_scam_idx],
        }

    def explain_single(self, text: str) -> Dict[str, Any]:
        """Returns semantic similarity explanation for a single input text."""
        info = self.similarity_scores([text])
        prob = float(info["probs"][0])
        return {
            "scam_probability": round(prob, 4),
            "scam_similarity": round(float(info["scam_sim"][0]), 4),
            "legitimate_similarity": round(float(info["ham_sim"][0]), 4),
            "max_scam_similarity": round(float(info["max_scam_sim"][0]), 4),
            "max_legitimate_similarity": round(float(info["max_ham_sim"][0]), 4),
            "semantic_margin": round(float(info["margin"][0]), 4),
            "closest_scam_category": info["top_scam_categories"][0],
            "closest_ham_category": info["top_ham_categories"][0],
        }

    def predict_proba(self, X: Sequence[str]) -> np.ndarray:
        info = self.similarity_scores(X)
        probs = info["probs"]
        return np.column_stack([1.0 - probs, probs])

    def predict(self, X: Sequence[str]) -> np.ndarray:
        return (self.predict_proba(X)[:, 1] >= 0.5).astype(int)
