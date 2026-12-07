// localStorage is shared with the legacy dashboards on tyler-bit-ai.github.io, so every key is prefixed.
const P = 'roamradar.';
export const store = {
  get(k: string): string | null { try { return localStorage.getItem(P + k); } catch { return null; } },
  set(k: string, v: string): void { try { localStorage.setItem(P + k, v); } catch { /* private mode */ } },
};
