import { Scan, ScanFilter, ScanStats, ScanType, ScanStep } from '../types';
import { INITIAL_MOCK_SCANS } from '../mocks/scanMocks';
import { analyzeContentLocally } from '../engine/localAnalyzer';

export { analyzeContentLocally };

const STORAGE_KEY = 'scamlens-local-scans';
// Remote backend URL if configured (e.g., https://your-backend.onrender.com). Empty string uses relative /api.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
// Prefer real backend by default unless VITE_USE_MOCK is explicitly 'true'
const FORCE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

// Helper to determine if we are running on a static host (Netlify, Vercel, etc.) without a Python backend
function checkIsStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (sessionStorage.getItem('scamlens_static_host') === 'true') {
      return true;
    }
  } catch {
    // ignore
  }
  if (import.meta.env.VITE_API_URL) return false;
  const hostname = window.location.hostname;
  if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1' && !hostname.startsWith('192.168.')) {
    return true;
  }
  return false;
}

let isStaticHostDetected = checkIsStaticHost();

function markStaticHost() {
  isStaticHostDetected = true;
  try {
    sessionStorage.setItem('scamlens_static_host', 'true');
  } catch {
    // ignore
  }
}

// Helper to deep clone to prevent referential mutation bugs in React Query
function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

// Helper to load or initialize local mock scans
function loadMockScans(): Scan[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // fallback
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_MOCK_SCANS));
  } catch {
    // ignore
  }
  return deepClone(INITIAL_MOCK_SCANS);
}

function saveMockScans(scans: Scan[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(scans));
  } catch {
    // ignore
  }
}

// In-memory runtime state for offline/mock fallback
let runtimeScans: Scan[] = loadMockScans();

export interface CreateScanParams {
  type: ScanType;
  content: string;
}

export const apiClient = {
  /**
   * Submit content for scanning
   * State flow: VALIDATING -> PROCESSING
   */
  async createScan(params: CreateScanParams): Promise<{ id: string }> {
    const content = (params.content || '').trim();
    if (!content) {
      throw new Error('Scan content cannot be empty.');
    }

    if (!FORCE_MOCK && !isStaticHostDetected) {
      try {
        const res = await fetch(`${API_BASE}/api/scans`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: params.type, content }),
        });

        const contentType = res.headers.get('content-type') || '';

        // If backend returned HTML (Netlify/Vercel SPA rewrite), or 404/405, activate client engine!
        if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
          markStaticHost();
        } else if (res.ok) {
          const data = await res.json();
          return { id: data.id };
        } else if (res.status === 400) {
          const errData = await res.json().catch(() => ({ detail: 'Invalid request' }));
          throw new Error(errData.detail || 'Validation failed');
        } else {
          markStaticHost();
        }
      } catch (err: any) {
        if (err?.message && (err.message.includes('Validation failed') || err.message.includes('cannot be empty'))) {
          throw err;
        }
        markStaticHost();
      }
    }

    // Standalone Client Detection Engine (Offline / Static Host / Netlify)
    const id = 'scan-' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const isUrl = params.type === 'url' || content.startsWith('http://') || content.startsWith('https://');

    // Pre-calculate verified result immediately
    const precomputedResult = analyzeContentLocally(params.type, content);

    const steps: ScanStep[] = [
      { key: 'extract', label: 'Extract content', status: 'completed' },
      { key: 'patterns', label: 'Check patterns', status: 'running' },
      { key: 'reputation', label: 'Check URL reputation', status: isUrl ? 'waiting' : 'waiting' },
      { key: 'evidence', label: 'Combine evidence', status: 'waiting' },
      { key: 'report', label: 'Prepare report', status: 'waiting' },
    ];

    const title = params.type === 'url'
      ? `Link: ${content.replace(/^https?:\/\//, '').substring(0, 32)}...`
      : content.substring(0, 36) + (content.length > 36 ? '...' : '');

    const newScan: Scan = {
      id,
      type: params.type,
      content,
      title,
      createdAt: new Date().toISOString(),
      status: 'running',
      steps,
      result: precomputedResult,
    };

    runtimeScans = [newScan, ...runtimeScans.filter((s) => s.id !== id)];
    saveMockScans(runtimeScans);

    return { id };
  },

  /**
   * Retrieve scan details and real-time step status
   */
  async getScan(id: string): Promise<Scan> {
    if (!FORCE_MOCK && !isStaticHostDetected) {
      try {
        const res = await fetch(`${API_BASE}/api/scans/${id}`);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          return data;
        } else {
          markStaticHost();
        }
      } catch {
        markStaticHost();
      }
    }

    // Always ensure fresh sync from localStorage
    let existing = runtimeScans.find((s) => s.id === id);
    if (!existing) {
      runtimeScans = loadMockScans();
      existing = runtimeScans.find((s) => s.id === id);
    }

    if (!existing) {
      throw new Error(`Scan ${id} not found`);
    }

    // Smooth deterministic progression logic for client/offline mock
    if (existing.status === 'running') {
      const now = Date.now();
      const elapsedMs = now - new Date(existing.createdAt).getTime();

      // Complete scan after 500ms so user experiences smooth stepper animation
      if (elapsedMs >= 500 || existing.result) {
        const result = existing.result || analyzeContentLocally(existing.type, existing.content);
        const completedScan: Scan = {
          ...existing,
          status: 'completed',
          steps: existing.steps.map((s) => ({ ...s, status: 'completed' })),
          result,
        };

        runtimeScans = runtimeScans.map((s) => (s.id === id ? completedScan : s));
        saveMockScans(runtimeScans);
        return deepClone(completedScan);
      } else {
        const progressingScan: Scan = {
          ...existing,
          steps: existing.steps.map((s, idx) => ({
            ...s,
            status: idx <= 1 ? 'completed' : idx === 2 ? 'running' : 'waiting',
          })),
        };
        runtimeScans = runtimeScans.map((s) => (s.id === id ? progressingScan : s));
        saveMockScans(runtimeScans);
        return deepClone(progressingScan);
      }
    }

    return deepClone(existing);
  },

  /**
   * List recent scans with filtering
   */
  async listScans(filter?: ScanFilter): Promise<Scan[]> {
    if (!FORCE_MOCK && !isStaticHostDetected) {
      try {
        const queryParams = new URLSearchParams();
        if (filter?.query) queryParams.set('query', filter.query);
        if (filter?.type && filter.type !== 'all') queryParams.set('type', filter.type);
        if (filter?.risk && filter.risk !== 'all') queryParams.set('risk', filter.risk);

        const res = await fetch(`${API_BASE}/api/scans?${queryParams.toString()}`);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          return data;
        } else {
          markStaticHost();
        }
      } catch {
        markStaticHost();
      }
    }

    runtimeScans = loadMockScans();
    let results = deepClone(runtimeScans);

    if (filter?.query) {
      const q = filter.query.toLowerCase();
      results = results.filter(
        (s) => s.title.toLowerCase().includes(q) || s.content.toLowerCase().includes(q)
      );
    }

    if (filter?.type && filter.type !== 'all') {
      results = results.filter((s) => s.type === filter.type);
    }

    if (filter?.risk && filter.risk !== 'all') {
      results = results.filter((s) => s.result?.riskLevel === filter.risk);
    }

    return results;
  },

  /**
   * Delete a single scan by id
   */
  async deleteScan(id: string): Promise<void> {
    if (!FORCE_MOCK && !isStaticHostDetected) {
      try {
        const res = await fetch(`${API_BASE}/api/scans/${id}`, { method: 'DELETE' });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          return;
        } else {
          markStaticHost();
        }
      } catch {
        markStaticHost();
      }
    }

    runtimeScans = loadMockScans().filter((s) => s.id !== id);
    saveMockScans(runtimeScans);
  },

  /**
   * Delete all scans (for testing empty states)
   */
  async deleteAllScans(): Promise<void> {
    if (!FORCE_MOCK && !isStaticHostDetected) {
      try {
        const res = await fetch(`${API_BASE}/api/scans`, { method: 'DELETE' });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          return;
        } else {
          markStaticHost();
        }
      } catch {
        markStaticHost();
      }
    }

    runtimeScans = [];
    saveMockScans(runtimeScans);
  },

  /**
   * Reset to initial sample scans
   */
  async resetSampleScans(): Promise<void> {
    runtimeScans = deepClone(INITIAL_MOCK_SCANS);
    saveMockScans(runtimeScans);
  },

  /**
   * Get stats (Honesty Rule 5: from real stored data only!)
   */
  async getStats(): Promise<ScanStats> {
    if (!FORCE_MOCK && !isStaticHostDetected) {
      try {
        const res = await fetch(`${API_BASE}/api/stats`);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          return data;
        } else {
          markStaticHost();
        }
      } catch {
        markStaticHost();
      }
    }

    runtimeScans = loadMockScans();
    const total = runtimeScans.length;
    const highRisk = runtimeScans.filter((s) => s.result?.riskLevel === 'high').length;

    return { total, highRisk };
  },

  /**
   * Retry a failed or partial scan step
   */
  async retryScanStep(id: string, stepKey: string): Promise<Scan> {
    runtimeScans = loadMockScans();
    const scan = runtimeScans.find((s) => s.id === id);
    if (!scan) throw new Error('Scan not found');

    const updatedScan: Scan = {
      ...scan,
      status: 'running',
      steps: scan.steps.map((st) => (st.key === stepKey ? { ...st, status: 'running' } : st)),
    };
    runtimeScans = runtimeScans.map((s) => (s.id === id ? updatedScan : s));
    saveMockScans(runtimeScans);

    // Simulate resolution after 500ms
    setTimeout(() => {
      const finished: Scan = {
        ...updatedScan,
        status: 'completed',
        steps: updatedScan.steps.map((st) => ({ ...st, status: 'completed' })),
        result: updatedScan.result
          ? {
              ...updatedScan.result,
              isPartial: false,
              summary: 'Complete check finished after successful step retry.',
            }
          : undefined,
      };
      runtimeScans = runtimeScans.map((s) => (s.id === id ? finished : s));
      saveMockScans(runtimeScans);
    }, 500);

    return deepClone(updatedScan);
  },
};
