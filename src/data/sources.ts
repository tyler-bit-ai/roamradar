// Every external data location in one place.
//
// Two tracks while the legacy dashboards fade out:
//   direct  - the collectors push a bundle into this repo (public/data/<source>/manifest.json, schema v2),
//             served from the same deployment. Preferred.
//   legacy  - the files the legacy dashboards publish on their own GitHub Pages (same origin, CORS *).
//             Used only when the direct bundle is missing or has another schema version.
const ORIGIN = 'https://tyler-bit-ai.github.io';
const BASE = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/roamradar/';

export type SourceKey = 'jp' | 'us' | 'domestic' | 'arrivals';
export const SCHEMA_VERSION = 2;

export const SOURCES = {
  jp: { data: `${ORIGIN}/eSIMPriceJapan/dashboard/data/`, legacy: `${ORIGIN}/eSIMPriceJapan/dashboard/`, repo: 'https://github.com/tyler-bit-ai/eSIMPriceJapan' },
  us: { data: `${ORIGIN}/eSIMPriceUSA/dashboard/data/`, legacy: `${ORIGIN}/eSIMPriceUSA/dashboard/`, repo: 'https://github.com/tyler-bit-ai/eSIMPriceUSA' },
  domestic: { data: `${ORIGIN}/eSIMPriceCollectorDomestic/data/`, legacy: `${ORIGIN}/eSIMPriceCollectorDomestic/`, repo: 'https://github.com/tyler-bit-ai/eSIMPriceCollectorDomestic' },
  arrivals: { data: `${ORIGIN}/kresident/data/`, legacy: `${ORIGIN}/kresident/`, repo: 'https://github.com/tyler-bit-ai/kresident' },
} as const;

/** Base URL of the direct (track B) bundle for a source. */
export const directBase = (k: SourceKey) => `${BASE}data/${k}/`;

/** Tools from the legacy Program Hub that stay as external links. */
export const EXTERNAL_TOOLS = {
  inbound: [{ label: 'Keyword Signals', labelKo: '방한 eSIM 키워드', url: `${ORIGIN}/eSIMKeywordAnalysis/` }],
  outbound: [
    { label: 'Competitor Monitor', labelKo: 'KT·LGU+ 로밍 상품', url: 'https://outbound-dashboard-orpin.vercel.app/' },
    { label: 'Churn Analyzer', labelKo: '로밍 이탈 분석', url: 'https://churnanalyzer.vercel.app/' },
  ],
};

const cache = new Map<string, Promise<unknown>>();

/** Fetch once per session (HTTP cache still applies; GitHub Pages sends a 10 min max-age). */
export function getJson<T>(url: string): Promise<T> {
  if (!cache.has(url)) {
    const p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); });
    p.catch(() => cache.delete(url)); // allow retry after a failure
    cache.set(url, p);
  }
  return cache.get(url) as Promise<T>;
}

export function getText(url: string): Promise<string> {
  if (!cache.has(url)) {
    const p = fetch(url).then((r) => (r.ok ? r.text() : ''));
    cache.set(url, p);
  }
  return cache.get(url) as Promise<string>;
}

/* ── direct bundle manifest ── */
export interface ManifestDataset { id: string; date?: string; file: string; count?: number | null; crawled_at?: string | null; collected_at?: string | null; generated_at?: string | null; countries?: string[]; series?: string[] }
export interface ManifestSeries { site: string; site_label?: string; country?: string; crawled_at?: string | null; collected_at?: string | null; item_count?: number | null; option_count?: number; previous_count?: number; status: 'ok' | 'stale' }
export interface Manifest { schema_version: number; spec_version?: number; source: SourceKey; generated_at: string; run_id: string | null; datasets: ManifestDataset[]; series?: ManifestSeries[]; files: string[]; currency?: string; price_field?: string }

export type Resolved = { mode: 'direct'; base: string; manifest: Manifest } | { mode: 'legacy'; base: string; manifest: null; reason: string };

export function pickResolved(k: SourceKey, m: Manifest | null, error?: string): Resolved {
  return m?.schema_version === SCHEMA_VERSION && Array.isArray(m.datasets) && m.datasets.length > 0
    ? { mode: 'direct', base: directBase(k), manifest: m }
    : { mode: 'legacy', base: SOURCES[k].data, manifest: null, reason: error ?? `schema ${m?.schema_version ?? '?'}` };
}

const resolved = new Map<SourceKey, Promise<Resolved>>();
/** Direct bundle when its manifest loads with the expected schema; otherwise the legacy dashboard files. */
export function resolveSource(k: SourceKey): Promise<Resolved> {
  if (!resolved.has(k)) {
    resolved.set(k, getJson<Manifest>(directBase(k) + 'manifest.json').then((m) => pickResolved(k, m), (e: Error) => pickResolved(k, null, e.message)));
  }
  return resolved.get(k)!;
}
