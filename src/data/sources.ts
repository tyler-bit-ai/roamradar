// Every external data location in one place. All legacy dashboards are on the same origin and
// serve `Access-Control-Allow-Origin: *`, so RoamRadar only reads their published files (never writes).
const ORIGIN = 'https://tyler-bit-ai.github.io';

export const SOURCES = {
  jp: { data: `${ORIGIN}/eSIMPriceJapan/dashboard/data/`, legacy: `${ORIGIN}/eSIMPriceJapan/dashboard/`, repo: 'https://github.com/tyler-bit-ai/eSIMPriceJapan' },
  us: { data: `${ORIGIN}/eSIMPriceUSA/dashboard/data/`, legacy: `${ORIGIN}/eSIMPriceUSA/dashboard/`, repo: 'https://github.com/tyler-bit-ai/eSIMPriceUSA' },
  domestic: { data: `${ORIGIN}/eSIMPriceCollectorDomestic/data/`, legacy: `${ORIGIN}/eSIMPriceCollectorDomestic/`, repo: 'https://github.com/tyler-bit-ai/eSIMPriceCollectorDomestic' },
  arrivals: { data: `${ORIGIN}/kresident/data/`, legacy: `${ORIGIN}/kresident/`, repo: 'https://github.com/tyler-bit-ai/kresident' },
} as const;

/** Tools from the legacy Program Hub that stay as external links. */
export const EXTERNAL_TOOLS = {
  inbound: [{ label: 'Keyword Signals', labelKo: '방한 eSIM 키워드', url: `${ORIGIN}/eSIMKeywordAnalysis/` }],
  outbound: [
    { label: 'Competitor Monitor', labelKo: 'KT·LGU+ 로밍 상품', url: 'https://outbound-dashboard-orpin.vercel.app/' },
    { label: 'Churn Analyzer', labelKo: '로밍 이탈 분석', url: 'https://churnanalyzer.vercel.app/' },
  ],
  other: [
    { label: 'NewsCollector', labelKo: '뉴스 수집', url: 'https://github.com/tyler-bit-ai/NewsCollectorV2' },
    { label: 'YouTube Comments', labelKo: '유튜브 댓글 분석', url: 'https://youtubecommentanalysisversel.vercel.app/' },
  ],
};

const cache = new Map<string, Promise<unknown>>();

/** Fetch once per session (HTTP cache still applies; the legacy pages use no-store, we let GitHub's 10 min max-age work). */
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
