// Shared number/date helpers. Pure (no DOM) so data modules and tests can import them.
const nf = new Intl.NumberFormat('ko-KR');

export const fmt = (n: number | null | undefined): string => (n == null || !Number.isFinite(n) ? '-' : nf.format(Math.round(n)));
export const won = (n: number | null | undefined): string => (n == null || !Number.isFinite(n) ? '-' : '₩' + nf.format(Math.round(n)));
export const pct = (ratio: number | null | undefined, digits = 1): string => (ratio == null || !Number.isFinite(ratio) ? '-' : `${(ratio * 100).toFixed(digits)}%`);
export const signedPct = (p: number, digits = 1): string => `${p >= 0 ? '+' : ''}${p.toFixed(digits)}%`;

export function med(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function minBy<T>(rows: T[], pick: (r: T) => number | null | undefined): T | null {
  let best: T | null = null, bv = Infinity;
  for (const r of rows) { const v = pick(r); if (v != null && v < bv) { bv = v; best = r; } }
  return best;
}

export function countBy<T>(rows: T[], key: (r: T) => string): Record<string, number> {
  const m: Record<string, number> = {};
  for (const r of rows) { const k = key(r); m[k] = (m[k] || 0) + 1; }
  return m;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

/** "2026-10" -> "2026.10" */
export const period = (key: string | null | undefined): string => {
  if (!key) return '-';
  const [y, m] = key.split('-');
  return `${y}.${String(m).padStart(2, '0')}`;
};

export const daysSince = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? (Date.now() - t) / 86_400_000 : null;
};

/** Korean topic particle (은/는) for the last syllable of a word. */
export const topic = (w: string): string => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 ? '은' : '는';
};
