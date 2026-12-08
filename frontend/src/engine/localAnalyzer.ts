import { EvidenceItem, ScanResult, ScanType } from '../types';

interface PrototypeItem {
  label: 0 | 1;
  category: string;
  text: string;
}

// Curated Semantic Reference Bank mirroring Python SemanticSimilarityClassifier
const SEMANTIC_PROTOTYPES: PrototypeItem[] = [
  // Scam exemplars (label = 1)
  { label: 1, category: 'Banking / KYC Phishing', text: 'dear sbi user yono account locked blocked suspended pending kyc pan aadhaar update verify click link' },
  { label: 1, category: 'Banking / KYC Phishing', text: 'hdfc icici axis bank debit card netbanking blocked unblock verify pan card update kyc portal' },
  { label: 1, category: 'Banking / KYC Phishing', text: 'aapka sbi pnb hdfc bank khata account band block freeze ho jayega turant kyc otp update kare link' },
  { label: 1, category: 'Utility Disconnection Scam', text: 'urgent electricity power bill unpaid disconnected tonight 9:30 pm contact electricity officer mobile number' },
  { label: 1, category: 'Utility Disconnection Scam', text: 'bses tata power bijli connection kat diya jayega aaj raat bill pending adhikari call kare' },
  { label: 1, category: 'Digital Arrest / Law Enforcement Extortion', text: 'delhi mumbai police cyber cell cbi ncb narcotics drugs parcel seized airport digital arrest warrant skype whatsapp interrogation' },
  { label: 1, category: 'Digital Arrest / Law Enforcement Extortion', text: 'enforcement directorate supreme court arrest warrant money laundering aadhaar video call verification' },
  { label: 1, category: 'UPI PIN / QR Fraud', text: 'received upi collect request cashback scratch card reward enter upi pin scan qr to receive money bank account' },
  { label: 1, category: 'Customs / Delivery Smishing', text: 'fedex dhl usps indiapost speed post parcel package detained airport customs unpaid duty clearance fee address incomplete update' },
  { label: 1, category: 'Toll / FASTag / Challan Scam', text: 'state toll fastrak ezpass unpaid toll invoice late penalty fee fastag deactivated kyc traffic echallan fine apk' },
  { label: 1, category: 'Task / Recruitment Scheme', text: 'congratulations selected part time work from home earn daily income liking youtube videos hotel google maps review telegram whatsapp' },
  { label: 1, category: 'Prize / Lottery Lure', text: 'congratulations won kbc lucky draw lottery prize reward claim registration fee tax charges' },
  { label: 1, category: 'Loan / Crypto / Extortion Scam', text: 'pre approved instant loan without cibil download apk crypto bitcoin guaranteed 300 profit vip telegram whatsapp webcam recorded' },
  { label: 1, category: 'Account Security Phishing', text: 'apple id paypal netflix unusual sign in unauthorized login account locked restricted confirm billing card credentials' },

  // Legitimate exemplars (label = 0)
  { label: 0, category: 'Official OTP Verification', text: 'one time password otp internet banking transaction valid for minutes never share do not disclose anyone' },
  { label: 0, category: 'Bank Transaction Alert', text: 'debited credited from bank account ending via upi neft available balance avl limit not you call customer care' },
  { label: 0, category: 'Delivery & Order Notification', text: 'swiggy zomato blinkit amazon flipkart order packed out for delivery delivered by delivery partner track in app' },
  { label: 0, category: 'Travel & Ticket Confirmation', text: 'irctc indian railways pnr train coach berth confirmed indigo air india flight web check in boarding gate' },
  { label: 0, category: 'Utility & Telecom Statement', text: 'electricity bill gas bill broadband recharge successful due date pay via official app bbps meter reading' },
  { label: 0, category: 'UPI Payment Receipt', text: 'paid rs inr to via google pay phonepe paytm upi ref transaction successful bank statement' },
  { label: 0, category: 'Personal / Workplace Message', text: 'hey are we meeting coffee today office team standup meeting zoom slides lunch dinner call back when free' },
  { label: 0, category: 'Government / Appointment Notice', text: 'income tax efiling itr processed digilocker appointment doctor clinic school parent portal circular' },
];

const SUSPICIOUS_TLDS = [
  '.top', '.xyz', '.click', '.site', '.fit', '.link', '.club', '.work',
  '.buzz', '.gq', '.cf', '.tk', '.ml', '.ga', '.online', '.vip', '.monster',
  '.rest', '.stream', '.support', '.cam', '.icu', '.fun', '.win', '.bid',
];

const SHORTENER_DOMAINS = [
  'bit.ly', 'tinyurl.com', 'is.gd', 't.co', 'cutt.ly', 'rb.gy',
  'ow.ly', 'rebrand.ly', 'shorturl.at', 'tiny.cc',
];

const TRUSTED_DOMAINS = [
  'sbi.co.in', 'onlinesbi.sbi', 'onlinesbi.com', 'hdfcbank.com', 'icicibank.com',
  'axisbank.com', 'kotak.com', 'pnbindia.in', 'paytm.com', 'phonepe.com',
  'npci.org.in', 'google.com', 'google.co.in', 'microsoft.com', 'apple.com',
  'amazon.in', 'amazon.com', 'flipkart.com', 'netflix.com', 'paypal.com',
  'incometax.gov.in', 'uidai.gov.in', 'cybercrime.gov.in', 'digilocker.gov.in',
  'irctc.co.in', 'parivahan.gov.in', 'tatapower.com', 'bsesdelhi.com',
  'rbi.org.in', 'swiggy.com', 'zomato.com', 'airtel.in', 'jio.com',
  'usps.com', 'fedex.com', 'ups.com', 'irs.gov', 'github.com', 'wikipedia.org',
];

const BRAND_NAMES = [
  'sbi', 'yono', 'hdfc', 'icici', 'axis', 'pnb', 'paytm', 'phonepe',
  'aadhaar', 'uidai', 'incometax', 'irctc', 'parivahan', 'fastag',
  'fedex', 'usps', 'dhl', 'paypal', 'apple', 'netflix', 'amazon',
  'bses', 'tatapower', 'airtel', 'jio',
];

function buildTermVector(text: string): Map<string, number> {
  const cleaned = text
    .toLowerCase()
    .replace(/https?:\/\//g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned ? cleaned.split(' ') : [];
  const vec = new Map<string, number>();

  const add = (tok: string, weight: number) => {
    if (tok.length < 2) return;
    vec.set(tok, (vec.get(tok) || 0) + weight);
  };

  for (let i = 0; i < words.length; i++) {
    add(words[i], 1.0);
    if (i + 1 < words.length) {
      add(`${words[i]}_${words[i + 1]}`, 1.25);
    }
    // Lightweight subword 4-grams for Hinglish / morphological resilience
    if (words[i].length >= 4) {
      for (let j = 0; j <= words[i].length - 4; j++) {
        add(`#${words[i].slice(j, j + 4)}`, 0.35);
      }
    }
  }
  return vec;
}

function cosineSim(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, va] of a.entries()) {
    normA += va * va;
    const vb = b.get(k);
    if (vb !== undefined) dot += va * vb;
  }
  for (const vb of b.values()) {
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

const PRECOMPUTED_PROTOTYPES = SEMANTIC_PROTOTYPES.map((p) => ({
  ...p,
  vec: buildTermVector(p.text),
}));

function computeSemanticSimilarity(rawText: string) {
  const qVec = buildTermVector(rawText);
  const scamSims: { sim: number; category: string }[] = [];
  const hamSims: { sim: number; category: string }[] = [];

  for (const proto of PRECOMPUTED_PROTOTYPES) {
    const sim = cosineSim(qVec, proto.vec);
    if (proto.label === 1) {
      scamSims.push({ sim, category: proto.category });
    } else {
      hamSims.push({ sim, category: proto.category });
    }
  }

  scamSims.sort((a, b) => b.sim - a.sim);
  hamSims.sort((a, b) => b.sim - a.sim);

  const top3Scam = scamSims.slice(0, 3).reduce((acc, x) => acc + x.sim, 0) / 3;
  const top3Ham = hamSims.slice(0, 3).reduce((acc, x) => acc + x.sim, 0) / 3;

  // Map semantic margin smoothly to 0..100 probability
  const margin = top3Scam - top3Ham;
  const prob = 1 / (1 + Math.exp(-9.5 * margin));

  return {
    semanticScore: prob * 100,
    scamSimilarity: scamSims[0]?.sim || 0,
    hamSimilarity: hamSims[0]?.sim || 0,
    closestScamCategory: scamSims[0]?.category || 'Threat Verification',
    closestHamCategory: hamSims[0]?.category || 'General Communication',
  };
}

function extractDomainsFromInput(content: string, type: ScanType): string[] {
  const urlMatches = content.match(/https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|[a-zA-Z0-9.-]+\.(?:com|in|org|net|xyz|top|site|app|link|cc|co|info|biz|club|work|buzz|vip|fit|click|online)[^\s<>"]*/gi) || [];
  const candidates = type === 'url' && urlMatches.length === 0 ? [content.trim()] : urlMatches;
  return candidates.map((u) =>
    u
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .split(':')[0]
  );
}

/**
 * Calibrated standalone client threat engine combining Semantic Similarity
 * and deterministic structural/heuristic risk indicators.
 * Produces continuous, input-specific Calibrated Index scores (2 - 99).
 */
export function analyzeContentLocally(type: ScanType, rawContent: string): ScanResult {
  const content = (rawContent || '').trim();
  const lower = content.toLowerCase();

  if (content.length < 10) {
    return {
      riskLevel: 'unknown',
      summary: "We can't tell whether this input is risky or legitimate due to minimal context.",
      scoreValidated: false,
      category: 'Inconclusive Input',
      evidence: [
        {
          id: 'ev-short-1',
          title: 'Insufficient context',
          kind: 'not_run',
          detail: 'The submitted input is too brief to compute reliable semantic or structural signals.',
          source: 'ScamLens Classifier',
        },
      ],
      actions: [
        'Exercise standard caution with unfamiliar senders',
        'Provide the complete message or full URL for calibrated scoring',
      ],
    };
  }

  // 1. Semantic Similarity layer
  const sem = computeSemanticSimilarity(content);

  // 2. Structural URL & Domain inspection
  const domains = extractDomainsFromInput(content, type);
  const hasUrl = domains.length > 0;

  let isTrustedDomain = false;
  let hasRiskyTld = false;
  let isShortener = false;
  let isRawIp = false;
  let hasApkPayload = /\.(?:apk|exe|bat|scr|dmg|iso)(?:$|[?\s/])/i.test(lower);
  let hasBrandSpoof = false;
  let isHttpOnly = /http:\/\//i.test(lower) && !/https:\/\//i.test(lower);
  let domainComplexity = 0;

  for (const dom of domains) {
    const trusted = TRUSTED_DOMAINS.some((td) => dom === td || dom.endsWith('.' + td));
    if (trusted) isTrustedDomain = true;
    if (SHORTENER_DOMAINS.some((sd) => dom === sd || dom.endsWith('.' + sd))) isShortener = true;
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(dom)) isRawIp = true;
    if (SUSPICIOUS_TLDS.some((tld) => dom.endsWith(tld))) hasRiskyTld = true;
    if (!trusted && BRAND_NAMES.some((b) => dom.includes(b))) hasBrandSpoof = true;

    const hyphens = (dom.match(/-/g) || []).length;
    const digits = (dom.match(/\d/g) || []).length;
    domainComplexity = Math.max(domainComplexity, hyphens * 3 + Math.min(8, digits * 2) + (dom.length > 26 ? 5 : 0));
  }

  // 3. Behavioral & Heuristic Signal Scoring (additive & distinct per input)
  const evidence: EvidenceItem[] = [];
  let ruleScore = 0;
  let strongAnchorCount = 0;
  let primaryCategory = sem.closestScamCategory;

  const hasUrgency = /(urgent|immediately|tonight|within \d+ hours|suspended|blocked|locked|deactivated|frozen|cut off|turant|band ho)/i.test(lower);
  const hasPersonalPhone = /(?:\+91[\-\s]?)?[6789]\d{9}/.test(content);
  const capsCount = (content.match(/[A-Z]/g) || []).length;
  const capsRatio = content.length > 0 ? capsCount / content.length : 0;
  const exclCount = (content.match(/!/g) || []).length;

  const isKycThreat =
    /(kyc|pan card|aadhaar|aadhar|re-kyc|biometric)/i.test(lower) &&
    /(block|locked|suspend|urgent|immediately|update|verify|expire|band)/i.test(lower);

  const isElectricityScam =
    /(electricity|power|bijli|light bill)/i.test(lower) &&
    /(disconnect|cut|unpaid|tonight|officer|kaat|adhikari)/i.test(lower);

  const isDigitalArrest =
    /(cbi|police|narcotics|customs|enforcement directorate|digital arrest|arrest warrant)/i.test(lower) &&
    /(skype|whatsapp|video call|parcel|drugs|money laundering|interrogation|warrant)/i.test(lower);

  const isUpiTrap =
    /(upi pin|pin to receive|scan qr to receive|accept payment|collect request)/i.test(lower) ||
    (/(cashback|refund|reward)/i.test(lower) && /upi pin/i.test(lower));

  const isCustomsOrToll =
    /(customs|fedex|dhl|usps|speed post|india post|toll|fastrak|ezpass|fastag|challan)/i.test(lower) &&
    /(fee|duty|unpaid|penalty|incomplete address|suspended|detained|seized|fine)/i.test(lower);

  const isJobOrLottery =
    /(part-time|work from home|earn rs|daily income|youtube|hotel review|lottery|lucky draw|kbc|guaranteed.*profit|crypto.*vip)/i.test(lower) &&
    /(telegram|whatsapp|claim|fee|deposit|join|daily|rs|inr|\$)/i.test(lower);

  if (isDigitalArrest) {
    ruleScore += 48;
    strongAnchorCount++;
    primaryCategory = 'Digital Arrest / Law Enforcement Extortion';
    evidence.push({
      id: 'ev-arrest',
      title: 'Law enforcement impersonation',
      kind: 'confirmed',
      detail: 'Fabricates arrest warrants or seized parcels and demands video interrogation.',
      source: 'Heuristic Rule Engine',
    });
  }

  if (isUpiTrap) {
    ruleScore += 46;
    strongAnchorCount++;
    primaryCategory = 'UPI PIN / QR Fraud';
    evidence.push({
      id: 'ev-upi',
      title: 'Reversed UPI payment flow',
      kind: 'confirmed',
      detail: 'Prompts for a UPI PIN or QR scan to "receive" money or cashback.',
      source: 'Payment Protocol Validator',
    });
  }

  if (isKycThreat) {
    ruleScore += 38;
    strongAnchorCount++;
    primaryCategory = 'Banking / KYC Phishing';
    evidence.push({
      id: 'ev-kyc',
      title: 'Fake KYC / account suspension threat',
      kind: 'confirmed',
      detail: 'Coerces urgent KYC, PAN, or Aadhaar updates to prevent fabricated account lockout.',
      source: 'Heuristic Rule Engine',
    });
  }

  if (isElectricityScam) {
    ruleScore += 42;
    strongAnchorCount++;
    primaryCategory = 'Utility Disconnection Scam';
    evidence.push({
      id: 'ev-elec',
      title: 'Utility disconnection deadline threat',
      kind: 'confirmed',
      detail: 'Threatens immediate power cutoff to force calls or APK downloads.',
      source: 'Urgency Pattern Matcher',
    });
  }

  if (isCustomsOrToll) {
    ruleScore += 34;
    strongAnchorCount++;
    primaryCategory = lower.includes('toll') || lower.includes('fastag') || lower.includes('challan')
      ? 'Toll / Challan Smishing'
      : 'Customs / Parcel Fee Scam';
    evidence.push({
      id: 'ev-parcel',
      title: 'Unpaid delivery, customs, or toll fee hook',
      kind: 'confirmed',
      detail: 'Uses small pending fees or address errors to lure victims into payment phishing links.',
      source: 'Smishing Pattern Engine',
    });
  }

  if (isJobOrLottery) {
    ruleScore += 30;
    primaryCategory = 'Task / Advance-Fee Scheme';
    evidence.push({
      id: 'ev-job',
      title: 'Unrealistic reward or task payout lure',
      kind: 'warning',
      detail: 'Promises effortless daily payouts, lottery prizes, or guaranteed investment returns.',
      source: 'Heuristic Rule Engine',
    });
  }

  // URL risk contributions
  if (hasApkPayload) {
    ruleScore += 36;
    strongAnchorCount++;
    evidence.push({
      id: 'ev-apk',
      title: 'Direct executable / APK payload',
      kind: 'confirmed',
      detail: 'Links directly to an installable package (.apk/.exe) outside official app stores.',
      source: 'Structural URL Inspector',
    });
  }

  if (isRawIp) {
    ruleScore += 38;
    strongAnchorCount++;
    evidence.push({
      id: 'ev-ip',
      title: 'Raw numeric IP address',
      kind: 'confirmed',
      detail: 'Hosts target on an unverified numeric IP instead of a registered domain.',
      source: 'Structural URL Inspector',
    });
  }

  if (hasRiskyTld) {
    ruleScore += 28;
    strongAnchorCount++;
    evidence.push({
      id: 'ev-tld',
      title: 'High-risk domain extension',
      kind: 'confirmed',
      detail: 'Uses a disposable top-level domain commonly abused in phishing infrastructure.',
      source: 'Structural URL Inspector',
    });
  }

  if (hasBrandSpoof) {
    ruleScore += 24;
    strongAnchorCount++;
    evidence.push({
      id: 'ev-spoof',
      title: 'Brand impersonation in domain',
      kind: 'confirmed',
      detail: 'References a trusted bank or agency inside an unverified domain.',
      source: 'Domain Brand Inspector',
    });
  }

  if (isShortener) {
    ruleScore += 22;
    evidence.push({
      id: 'ev-short',
      title: 'URL shortener obfuscation',
      kind: 'warning',
      detail: 'Uses a link-shortening service that hides the true destination domain.',
      source: 'Structural URL Inspector',
    });
  }

  if (hasUrl && !isTrustedDomain && !hasRiskyTld && !isRawIp && !isShortener) {
    ruleScore += 32 + Math.min(14, Math.round(domainComplexity * 0.8));
    if (type === 'url') {
      primaryCategory = 'Unverified External Domain';
    }
    evidence.push({
      id: 'ev-unknown-dom',
      title: 'Unverified external domain',
      kind: 'warning',
      detail: `Domain (${domains[0]}) is not on official trusted organization allowlists.`,
      source: 'Domain Allowlist Check',
    });
  }

  // Subtle continuous signal modifiers so every distinct message has calibrated granularity
  if (hasUrgency) ruleScore += 10;
  if (hasPersonalPhone && (hasUrgency || isElectricityScam || isDigitalArrest)) ruleScore += 12;
  if (capsRatio > 0.25) ruleScore += Math.min(8, Math.round(capsRatio * 14));
  if (exclCount > 0) ruleScore += Math.min(5, exclCount * 2);
  if (isHttpOnly && hasUrl && !isTrustedDomain) ruleScore += 4;
  if (hasUrl) ruleScore += Math.min(8, Math.round(domainComplexity * 0.4));

  // 4. Benign / Conflicting Evidence Checks
  const hasBenignOtp =
    /(otp|one time password|verification code)/i.test(lower) &&
    /(never share|do not share|do not disclose|valid for \d+ min)/i.test(lower) &&
    !isKycThreat &&
    !hasRiskyTld &&
    !hasApkPayload;

  const hasBenignBankAlert =
    /(debited|credited|spent on|auto-debit|emi of|bal:|avl limit|available balance)/i.test(lower) &&
    !isKycThreat &&
    !hasRiskyTld &&
    !hasApkPayload &&
    !hasBrandSpoof;

  const hasBenignDelivery =
    /(swiggy|zomato|blinkit|amazon|flipkart|fedex|usps|irctc)/i.test(lower) &&
    /(delivered|out for delivery|picked up|confirmed|pnr|coach|berth|refund.*processed)/i.test(lower) &&
    !isCustomsOrToll &&
    !hasRiskyTld &&
    !hasApkPayload;

  const isConflictingBenign =
    (isTrustedDomain && strongAnchorCount === 0 && !hasApkPayload) ||
    ((hasBenignOtp || hasBenignBankAlert || hasBenignDelivery) && strongAnchorCount === 0);

  // 5. Continuous Calibrated Score Fusion (Semantic Similarity + Rule Signals)
  let rawScore =
    type === 'url'
      ? 0.30 * sem.semanticScore + 0.70 * Math.min(100, ruleScore * 1.15)
      : 0.42 * sem.semanticScore + 0.58 * Math.min(100, ruleScore * 1.12);

  // Boost when strong rule + semantic agreement exists, preserving continuous variance
  if (strongAnchorCount >= 3) {
    rawScore = Math.max(rawScore, 91 + Math.min(8, Math.round(sem.scamSimilarity * 10 + domainComplexity * 0.25)));
  } else if (strongAnchorCount === 2) {
    rawScore = Math.max(rawScore, 82 + Math.min(12, Math.round((sem.semanticScore - 40) * 0.22 + domainComplexity * 0.3)));
  } else if (strongAnchorCount === 1) {
    rawScore = Math.max(rawScore, 71 + Math.min(18, Math.round(ruleScore * 0.22 + sem.scamSimilarity * 14)));
  }

  // Conflicting benign dampening preserves subtle differentiation (2..22)
  if (isConflictingBenign) {
    const tokenSpread = Math.min(7, Math.round((1 - sem.hamSimilarity) * 9 + sem.scamSimilarity * 14));
    rawScore = Math.min(22, Math.max(2, Math.round(rawScore * 0.16 + tokenSpread)));
  } else if (strongAnchorCount === 0 && evidence.length === 0) {
    // Pure benign / conversational text: bounded safely below 30 with continuous semantic spread
    const conversationalOffset = Math.round(sem.scamSimilarity * 22 + (1 - sem.hamSimilarity) * 8);
    rawScore = Math.min(28, Math.max(3, Math.round(sem.semanticScore * 0.30 + conversationalOffset * 0.45)));
  }

  const finalScore = Math.max(2, Math.min(99, Math.round(rawScore)));

  // 6. Semantic similarity evidence item for transparency
  if (sem.scamSimilarity > sem.hamSimilarity && finalScore >= 40) {
    evidence.push({
      id: 'ev-semantic',
      title: 'Semantic similarity pattern match',
      kind: sem.semanticScore >= 70 ? 'confirmed' : 'warning',
      detail: `Matches "${sem.closestScamCategory}" language vectors (cosine ${(sem.scamSimilarity).toFixed(2)} vs ${(sem.hamSimilarity).toFixed(2)} benign).`,
      source: 'Semantic Similarity Engine',
    });
  }

  let riskLevel: ScanResult['riskLevel'] = 'low';
  let summary = '';
  let actions: string[] = [];

  if (finalScore >= 70) {
    riskLevel = 'high';
    summary = `High fraud risk aligned with ${primaryCategory.toLowerCase()} signatures and coercive urgency cues.`;
    actions = [
      'Do not click embedded links, download APKs, or reply to the sender',
      'Never share OTPs, UPI PINs, NetBanking passwords, or card CVVs',
      'Verify independently via your official bank/service app or report to helpline 1930 / cybercrime.gov.in',
    ];
  } else if (finalScore >= 40) {
    riskLevel = 'medium';
    if (type === 'url' && !hasRiskyTld && !isRawIp) {
      primaryCategory = 'Unverified External Domain';
    }
    summary = 'Elevated risk indicators detected. Contains unverified links or unsolicited pressure patterns.';
    actions = [
      'Verify directly through official apps or websites rather than links in this message',
      'Do not pay advance fees or approve incoming UPI collect requests',
    ];
  } else {
    riskLevel = 'low';
    primaryCategory = isConflictingBenign ? 'Verified Service Communication' : sem.closestHamCategory;
    summary = 'Consistent with legitimate transactional or conversational communication with no confirmed threat indicators.';
    if (evidence.length === 0) {
      evidence.push({
        id: 'ev-clean-baseline',
        title: 'Clean semantic & structural check',
        kind: 'confirmed',
        detail: `Closest semantic match: ${sem.closestHamCategory} (benign cosine ${sem.hamSimilarity.toFixed(2)} vs ${sem.scamSimilarity.toFixed(2)} scam).`,
        source: 'Semantic Similarity Engine',
      });
    }
    actions = [
      'No immediate threat indicators detected',
      'Continue to verify unexpected financial or account requests through official channels',
    ];
  }

  return {
    riskLevel,
    summary,
    score: finalScore,
    scoreValidated: true,
    category: primaryCategory,
    evidence,
    actions,
  };
}
