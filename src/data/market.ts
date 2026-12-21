// Japan / USA marketplace eSIM data. Both legacy dashboards share one codebase; the differences are
// captured in MarketConfig so a single page component renders either market.
import { med, minBy } from '../lib/format.ts';
import { getJson, getText, resolveSource, type ManifestDataset, type ManifestSeries } from './sources.ts';
import { KIND_LABEL, type DataKind } from './domestic.ts';

export type MarketKey = 'jp' | 'us';
export type Net = 'local' | 'roaming' | 'unknown';
export type Gen = '5g_capable' | 'lte_4g_only' | 'unknown';

export interface MarketConfig {
  key: MarketKey;
  currency: 'JPY' | 'USD';
  priceField: 'price_jpy' | 'price_usd';
  countries: [string, string][]; // [code, 한국어]
  sites: Record<string, { n: string; l: string }>;
  vendorBy: 'site' | 'seller'; // competitiveness/filter axis
  vendorLabel: string; // 플랫폼 | 셀러
  per: [string, number, number][]; // ticket buckets [label, lo, hi]
  cmp: [number, number][]; // Local vs Roaming trip buckets
  cmpMaxDays: number;
  heroMode: 'per' | 'unit'; // JP compares one ticket (3일권) total, US compares cheapest per-day
  trendBySite: boolean; // history.json key "site|cc" (JP) or "cc" (US)
  minTrendN: number;
  minPriceGuard: number | null; // JP hides < ¥100 outliers by default
  carriers: Record<string, [string, string][]>;
  carrierAliases: Record<string, Record<string, string[]>>;
  isTravel: (title: string, country: string) => boolean;
  normSeller: (s: string) => string;
}

/* ── travel filters (ported 1:1 from each repo's dashboard/travel-filter.js) ── */
const JP_DOMESTIC_PLAN = /UQ\s*mobile|ウェルカムパッケージ|エントリーパッケージ|事務手数料|ahamo|povo|LINEMO|楽天モバイル|mineo|IIJmio|ワイモバイル|Y!mobile/i;
const JP_SIM_WORD = /sim|シム|ローミング|roaming|データ通信|data/i;
const JP_DEST: Record<string, RegExp> = {
  kr: /韓国|韓國|한국|korea|ソウル|釜山|済州/i,
  vn: /ベトナム|vietnam|越南|ハノイ|ホーチミン|ダナン/i,
  th: /タイ(?![プムヤルトマツミワ])|thailand|バンコク|プーケット/i,
  tw: /台湾|台灣|taiwan|タイワン|台北/i,
  hk: /香港|ホンコン|hong\s*kong/i,
  mo: /マカオ|澳門|澳门|maca[ou]/i,
  us: /アメリカ|米国|(?<![a-z])usa(?![a-z])|united\s*states|ハワイ|hawaii|グアム|guam|北米/i,
};
export function jpTravel(title: string, country: string): boolean {
  if (!title) return true;
  if (JP_DOMESTIC_PLAN.test(title) || !JP_SIM_WORD.test(title)) return false;
  const dest = JP_DEST[country];
  return !dest || dest.test(title);
}

const US_MULTI_REGION = /worldwide|global|asia|europe|\d+\+? countries|china|hong kong|macau|taiwan|japan|korea|thai|vietnam/i;
const US_RULES: [RegExp, boolean][] = [
  [/T-?Mobile|AT&T|Verizon|Jethro Mobile|\bUSA\b|US Mainland|\bHawaii\b/i, true], // US-domestic plans
  [/\badapter\b|\breader\b|physical (nano )?esim card|\bSTK\b/i, false], // eSIM hardware
  [/\btracker\b|(trail|game|security) cameras?|\bGPS\b|\bIoT\b|dash ?cam/i, false], // IoT SIMs
];
export function usTravel(title: string): boolean {
  if (!title || !String(title).trim()) return false;
  for (const [re, skipIfMulti] of US_RULES) {
    if (skipIfMulti && US_MULTI_REGION.test(title)) continue;
    if (re.test(title)) return false;
  }
  return /sim|roaming|data/i.test(title);
}

/* ── configs ── */
const KR_CARRIERS: [string, string][] = [['skt', 'SKT'], ['kt', 'KT'], ['lgu', 'LGU+']];
const COMMON_CARRIERS: Record<string, [string, string][]> = {
  kr: KR_CARRIERS,
  vn: [['viettel', 'Viettel'], ['vinaphone', 'VinaPhone'], ['mobifone', 'MobiFone'], ['vietnamobile', 'Vietnamobile']],
  tw: [['chunghwa', 'Chunghwa Telecom'], ['taiwan_mobile', 'Taiwan Mobile'], ['fareastone', 'Far EasTone']],
  hk: [['cmhk', 'CMHK'], ['csl', 'CSL'], ['smartone', 'SmarTone'], ['three_hk', '3HK']],
  mo: [['ctm', 'CTM'], ['china_telecom_macau', 'China Telecom (Macau)'], ['three_macau', '3 Macau']],
  th: [['ais', 'AIS'], ['dtac', 'dtac'], ['truemove', 'TrueMove H']],
};
const COMMON_ALIASES: Record<string, Record<string, string[]>> = {
  kr: { skt: ['skt', 'sk telecom', 'sktelecom'], kt: ['kt', 'kt olleh', 'olleh'], lgu: ['lg u+', 'lgu+', 'uplus', 'lg u plus', 'lgu'] },
  vn: { viettel: ['viettel'], vinaphone: ['vinaphone', 'vina phone', 'vnpt'], mobifone: ['mobifone', 'mobi phone'], vietnamobile: ['vietnamobile', 'vietnam mobile'] },
  tw: { chunghwa: ['chunghwa', '中華電信', 'cht'], taiwan_mobile: ['taiwan mobile', '台灣大哥大', 'twm'], fareastone: ['far eas tone', 'far eastone', '遠傳', 'fet'] },
  hk: { cmhk: ['cmhk', 'china mobile hong kong', '中國移動香港'], csl: ['csl', 'one2free', '1o1o', 'pccw-hkt'], smartone: ['smartone', 'smart one'], three_hk: ['3hk', '3 hong kong', 'three hk'] },
  mo: { ctm: ['ctm', 'macau telecom', '澳門電訊'], china_telecom_macau: ['china telecom macau', '中國電信澳門', 'ctm macau'], three_macau: ['3 macau', 'three macau', 'hutchison telephone macau'] },
  th: { ais: ['ais', 'advanced info service'], dtac: ['dtac'], truemove: ['truemove', 'truemove h', 'true move'] },
};

export const MARKETS: Record<MarketKey, MarketConfig> = {
  jp: {
    key: 'jp', currency: 'JPY', priceField: 'price_jpy',
    countries: [['kr', '한국'], ['vn', '베트남'], ['th', '태국'], ['tw', '대만'], ['hk', '홍콩'], ['mo', '마카오'], ['us', '미국']],
    sites: { amazon_jp: { n: 'Amazon JP', l: 'A' }, qoo10_jp: { n: 'Qoo10 JP', l: 'Q' } },
    vendorBy: 'site', vendorLabel: '플랫폼',
    per: [['1일', 1, 1], ['2일', 2, 2], ['3일', 3, 3], ['4일', 4, 4], ['5일', 5, 5], ['7일', 6, 7], ['8일+', 8, 999]],
    cmp: [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 7], [8, 10], [11, 15], [16, 30]], cmpMaxDays: 30,
    heroMode: 'per', trendBySite: true, minTrendN: 50, minPriceGuard: 100,
    carriers: { ...COMMON_CARRIERS, us: [['att', 'AT&T'], ['tmobile', 'T-Mobile'], ['verizon', 'Verizon']] },
    carrierAliases: { ...COMMON_ALIASES, us: { att: ['at&t', 'att'], tmobile: ['t-mobile', 'tmobile'], verizon: ['verizon'] } },
    isTravel: jpTravel,
    normSeller: (s) => s.replace('のストアを表示', ''),
  },
  us: {
    key: 'us', currency: 'USD', priceField: 'price_usd',
    countries: [['kr', '한국'], ['vn', '베트남'], ['th', '태국'], ['tw', '대만'], ['hk', '홍콩'], ['mo', '마카오'], ['jp', '일본']],
    sites: { amazon_us: { n: 'Amazon US', l: 'A' } },
    vendorBy: 'seller', vendorLabel: '셀러',
    // Amazon US plans cluster at 1 / 7 / 15 / 30 days, so buckets differ from Japan.
    per: [['1일', 1, 1], ['2~3일', 2, 3], ['4~5일', 4, 5], ['6~7일', 6, 7], ['8~10일', 8, 10], ['11~15일', 11, 15], ['16일+', 16, 999]],
    cmp: [[1, 99999]], cmpMaxDays: Infinity, // legacy USA compares all trip lengths at once
    heroMode: 'unit', trendBySite: false, minTrendN: 10, minPriceGuard: null,
    carriers: { ...COMMON_CARRIERS, jp: [['docomo', 'NTT docomo'], ['au', 'au (KDDI)'], ['softbank', 'SoftBank'], ['rakuten', 'Rakuten Mobile']] },
    carrierAliases: { ...COMMON_ALIASES, jp: { docomo: ['docomo', 'ntt docomo'], au: ['au', 'kddi', 'au by kddi'], softbank: ['softbank', 'soft bank'], rakuten: ['rakuten mobile', 'rakuten'] } },
    isTravel: (t) => usTravel(t),
    normSeller: (s) => s.replace(/^Brand:\s*/i, '').trim(),
  },
};

export const NO_SELLER = '셀러 미확인';

/* ── normalized listing ── */
export interface Listing {
  site: string; country: string; title: string; url: string | null;
  price: number; priceKrw: number | null; unit: number | null; // unit = KRW per day
  days: number | null; per: string | null; dataAmount: string | null;
  net: Net; gen: Gen; carriers: string[];
  reviewCount: number | null; monthlySold: number | null; isBestseller: boolean | null; bestsellerRank: number | null;
  sellerBadge: string | null; searchPosition: number | null;
  seller: string | null; brand: string | null; asin: string | null; siteProductId: string | null;
  activation: string | null; usage: string | null;
  vendor: string; key: string;
  /* plan spec (direct bundle only; legacy rows leave them unknown/null) */
  dataKind: DataKind; dailyMb: number | null; totalMb: number | null; afterCap: string | null;
  phone: boolean | null; scope: 'single' | 'regional' | 'global' | null; specKey: string | null;
  priceBasis: 'listing' | 'option' | 'unresolved' | null;
  optionExtra: boolean; // an extra day/data option of a product: priced, but not counted as a product
}

type Raw = Record<string, any>;
const num = (v: unknown): number | null => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
export const daysOf = (v: unknown): number | null => { const m = String(v || '').match(/(\d{1,4})\s*일/); return m ? Number(m[1]) : null; };
export const perOf = (cfg: MarketConfig, d: number | null): string | null => (d ? cfg.per.find(([, lo, hi]) => d >= lo && d <= hi)?.[0] ?? null : null);

function carriersOf(cfg: MarketConfig, raw: Raw, country: string): string[] {
  const defs = cfg.carriers[country] || [];
  if (!defs.length) return [];
  // Direct bundle: carrier_local is the collector's decision (absent = none named). No alias guessing.
  if (isV2(raw)) return defs.map(([c]) => c).filter((c) => (raw.carrier_local ?? []).includes(c));
  let src: Record<string, unknown> | null = raw.carrier_support_local && typeof raw.carrier_support_local === 'object' ? raw.carrier_support_local : null;
  if (!src && country === 'kr' && raw.carrier_support_kr && typeof raw.carrier_support_kr === 'object') src = raw.carrier_support_kr;
  if (!src) {
    const ev = raw.evidence && typeof raw.evidence === 'object' ? Object.values(raw.evidence).flat().filter(Boolean) : [];
    const bag = [raw.title, raw.seller, raw.brand, ...ev].join(' ').toLowerCase();
    src = Object.fromEntries(Object.entries(cfg.carrierAliases[country] || {}).map(([code, aliases]) => [code, aliases.some((a) => bag.includes(a))]));
  }
  return defs.map(([c]) => c).filter((c) => src![c] === true);
}

const isV2 = (raw: Raw) => typeof raw.data_kind === 'string';
const KINDS: DataKind[] = ['daily', 'total', 'unlimited_throttled', 'unlimited_full', 'unlimited', 'unknown'];

/** Raw JSONL record -> Listing (without KRW; see withKrw). Returns null for rows the legacy dashboard hides. */
export function normalize(cfg: MarketConfig, raw: Raw, rec: { site: string; country: string }): Listing | null {
  const country = String(raw.country || rec.country || 'kr').toLowerCase();
  const site = raw.site || rec.site;
  const price = Number(raw[cfg.priceField]);
  if (!Number.isFinite(price) || price <= 0) return null;
  const title = raw.title || '';
  if (!cfg.isTravel(title, country)) return null;
  const usage = raw.usage_validity || raw.validity || null;
  const seller = raw.seller ? cfg.normSeller(String(raw.seller)) || null : null;
  const days = daysOf(usage);
  const id = raw.asin || raw.site_product_id || title;
  return {
    site, country, title, url: typeof raw.product_url === 'string' && /^https?:\/\//i.test(raw.product_url) ? raw.product_url : null,
    price, priceKrw: null, unit: null, days, per: perOf(cfg, days), dataAmount: raw.data_amount || null,
    net: (['local', 'roaming'].includes(raw.network_type) ? raw.network_type : 'unknown') as Net,
    gen: (['5g_capable', 'lte_4g_only'].includes(raw.network_generation) ? raw.network_generation : 'unknown') as Gen,
    carriers: carriersOf(cfg, raw, country),
    reviewCount: num(raw.review_count), monthlySold: num(raw.monthly_sold_count),
    isBestseller: typeof raw.is_bestseller === 'boolean' ? raw.is_bestseller : null, bestsellerRank: num(raw.bestseller_rank),
    sellerBadge: raw.seller_badge || null, searchPosition: num(raw.search_position),
    seller, brand: raw.brand || null, asin: raw.asin || null, siteProductId: raw.site_product_id || null,
    activation: raw.activation_validity || null, usage,
    vendor: cfg.vendorBy === 'site' ? cfg.sites[site]?.n ?? site : seller || NO_SELLER,
    key: `${site}|${country}|${id}`,
    dataKind: KINDS.includes(raw.data_kind) ? raw.data_kind : 'unknown',
    dailyMb: num(raw.data_daily_mb), totalMb: num(raw.data_total_mb), afterCap: raw.after_cap_speed || null,
    phone: typeof raw.has_phone_number === 'boolean' ? raw.has_phone_number : null,
    scope: ['single', 'regional', 'global'].includes(raw.plan_scope) ? raw.plan_scope : null,
    specKey: raw.spec_key || null,
    priceBasis: ['listing', 'option', 'unresolved'].includes(raw.price_basis) ? raw.price_basis : null,
    optionExtra: raw.option_extra === true,
  };
}

export const withKrw = (items: Listing[], rate: number | null): Listing[] => items.map((r) => {
  const priceKrw = rate ? Math.round(r.price * rate) : null;
  return { ...r, priceKrw, unit: priceKrw && r.days ? Math.round(priceKrw / r.days) : null };
});

export const parseJsonl = (text: string): Raw[] =>
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });

/* ── index.json -> dataset groups (latest + one per crawl date) ── */
export interface RunRec { site: string; country: string; jsonl: string; crawled_at?: string; item_count?: number; limit?: number }
export interface Group { id: string; date: string; crawledAt: string | null; recs: Map<string, RunRec>; countries: Set<string>; count: number; label: string; file?: string }

export function dateKey(v: string | null | undefined): string {
  if (!v) return 'unknown';
  const m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/); // legacy MM/DD/YYYY
  return m ? `${m[3]}-${m[1]}-${m[2]}` : String(v).slice(0, 10);
}

export function buildGroups(index: { latest?: Raw; runs?: Raw[] }, defaultSite: string): Group[] {
  const meta = (id: string, recs: Map<string, RunRec>) => {
    const rs = [...recs.values()];
    const crawledAt = rs.map((r) => r.crawled_at || '').sort().at(-1) || null;
    return { id, recs, crawledAt, date: dateKey(crawledAt), countries: new Set(rs.map((r) => r.country)), count: rs.reduce((n, r) => n + (Number(r.item_count) || 0), 0) };
  };
  const latest = new Map<string, RunRec>();
  Object.entries(index.latest || {}).forEach(([site, v]) => {
    const byCountry = v && (v.jsonl || v.csv) ? { kr: v } : v || {};
    Object.entries(byCountry as Raw).forEach(([c, rec]) => { if (rec?.jsonl) latest.set(`${site}|${c}`, { ...rec, site, country: rec.country || c }); });
  });
  const byDate = new Map<string, Map<string, RunRec>>();
  (index.runs || []).forEach((run) => {
    if (!run?.jsonl) return;
    const site = run.site || defaultSite, country = run.country || 'kr', d = dateKey(run.crawled_at);
    if (!byDate.has(d)) byDate.set(d, new Map());
    const g = byDate.get(d)!, k = `${site}|${country}`, prev = g.get(k);
    if (!prev || (run.crawled_at || '') > (prev.crawled_at || '')) g.set(k, { ...run, site, country } as RunRec);
  });
  const groups: Group[] = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, recs]) => {
    const g = meta(d, recs);
    return { ...g, label: `${g.date} · ${g.countries.size}개국 · ${g.count.toLocaleString('ko-KR')}개` };
  });
  if (latest.size) {
    const g = meta('latest', latest);
    groups.unshift({ ...g, label: `최신 (${g.date}) · ${g.countries.size}개국` });
  }
  return groups;
}

export function resolveDataPath(base: string, p: string | undefined, fallback: string): string {
  if (!p) return base + fallback;
  const t = String(p).trim();
  const dashboard = base.replace(/data\/$/, '');
  if (t.startsWith('./')) return dashboard + t.slice(2);
  if (t.startsWith('/')) return dashboard + t.slice(1);
  return base + t;
}

/* ── plan spec labels ── */
export const sizeLabel = (mb: number | null) => (!mb ? '?' : mb >= 1000 ? `${+(mb / 1024).toFixed(1)}GB` : `${mb}MB`);
/** "매일 1GB" / "총 10GB" / "완전 무제한" ... falls back to the crawler's data_amount for legacy rows. */
export function dataLabel(r: Pick<Listing, 'dataKind' | 'dailyMb' | 'totalMb' | 'dataAmount'>): string {
  switch (r.dataKind) {
    case 'daily': return `매일 ${sizeLabel(r.dailyMb)}`;
    case 'total': return `총 ${sizeLabel(r.totalMb)}`;
    case 'unlimited_throttled': return r.totalMb ? `총 ${sizeLabel(r.totalMb)} 후 저속` : '무제한(저속 구간 있음)';
    case 'unlimited_full': return KIND_LABEL.unlimited_full;
    case 'unlimited': return KIND_LABEL.unlimited;
    default: return r.dataAmount ?? '-';
  }
}
/** "kr|3|unlimited_full|-" -> "3일 · 완전 무제한" */
export function specLabel(key: string): string {
  const [, days, kind, q] = key.split('|');
  const d = days.includes('+') ? `${days.replace('+', '')}일+` : `${days}일`;
  const k = kind === 'daily' ? `매일 ${q}` : kind === 'total' ? `총 ${q}` : kind === 'unlimited_throttled' ? `총 ${q} 후 저속` : KIND_LABEL[kind as DataKind] ?? kind;
  return `${d} · ${k}`;
}

/* ── loading: direct bundle (schema v2) or the legacy dashboard files ── */
export type TrendHistory = Record<string, Record<string, [number, number]>>;
export interface DateSummary { spec: Record<string, [number, number]>; carrier: Record<string, Record<string, number>>; carrier_weighted: Record<string, Record<string, number>>; new_sellers?: Record<string, string[]>; top10?: Record<string, { entered: [string, string][]; left: [string, string][] }> }
export interface MarketSource {
  mode: 'direct' | 'legacy'; groups: Group[]; trend: TrendHistory; byDate: Record<string, DateSummary>; series: ManifestSeries[];
  load: (g: Group) => Promise<Listing[]>;
}

const runCache = new Map<string, Promise<Listing[]>>();
function cached(url: string, make: () => Promise<Listing[]>) {
  if (!runCache.has(url)) runCache.set(url, make());
  return runCache.get(url)!;
}

export function groupsFromManifest(datasets: ManifestDataset[]): Group[] {
  return datasets.map((d) => {
    const recs = new Map<string, RunRec>((d.series ?? []).map((k) => { const [site, country] = k.split('|'); return [k, { site, country, jsonl: d.file }]; }));
    const date = d.date ?? dateKey(d.crawled_at);
    const countries = new Set(d.countries ?? []);
    const label = d.id === 'latest' ? `최신 (${date}) · ${countries.size}개국` : `${date} · ${countries.size}개국 · ${(d.count ?? 0).toLocaleString('ko-KR')}개`;
    return { id: d.id, date, crawledAt: d.crawled_at ?? null, recs, countries, count: d.count ?? 0, label, file: d.file };
  });
}

export async function loadMarket(cfg: MarketConfig): Promise<MarketSource> {
  const s = await resolveSource(cfg.key);
  if (s.mode === 'direct') {
    const hist = await getJson<{ trend: TrendHistory; by_date: Record<string, DateSummary> }>(s.base + 'history.json').catch(() => ({ trend: {}, by_date: {} }));
    return {
      mode: 'direct', groups: groupsFromManifest(s.manifest.datasets), trend: hist.trend ?? {}, byDate: hist.by_date ?? {}, series: s.manifest.series ?? [],
      load: (g) => cached(s.base + g.file, () => getJson<{ rows: Raw[] }>(s.base + g.file).then((d) => d.rows.flatMap((raw) => normalize(cfg, raw, { site: raw.site, country: raw.country }) ?? []))),
    };
  }
  const [index, trend] = await Promise.all([getJson<Raw>(s.base + 'index.json'), getJson<TrendHistory>(s.base + 'history.json').catch(() => ({}))]);
  const loadRun = (rec: RunRec) => {
    const url = resolveDataPath(s.base, rec.jsonl, `sites/${rec.site}/${rec.country}/latest.jsonl`);
    return cached(url, () => getText(url).then((t) => parseJsonl(t).flatMap((raw) => normalize(cfg, raw, rec) ?? [])));
  };
  return {
    mode: 'legacy', groups: buildGroups(index, Object.keys(cfg.sites)[0]), trend, byDate: {}, series: [],
    load: (g) => Promise.all([...g.recs.values()].map(loadRun)).then((l) => l.flat()),
  };
}

/* ── pure analytics shared by the page ── */
export type CellMap = Record<string, Record<string, Listing[]>>;
export function cellMap(rows: Listing[]): CellMap {
  const m: CellMap = {};
  for (const r of rows) if (r.unit != null && r.per) ((m[r.country] ??= {})[r.per] ??= []).push(r);
  return m;
}

export interface VendorStat { name: string; wins: number; rows: Listing[] }
export function vendorStats(rows: Listing[]): { ranked: VendorStat[]; total: number } {
  const by: Record<string, VendorStat> = {};
  for (const r of rows) (by[r.vendor] ??= { name: r.vendor, wins: 0, rows: [] }).rows.push(r);
  Object.values(cellMap(rows)).forEach((byp) => Object.values(byp).forEach((a) => { by[minBy(a, (r) => r.unit)!.vendor].wins++; }));
  const ranked = Object.values(by).sort((a, b) => b.wins - a.wins || b.rows.length - a.rows.length);
  return { ranked, total: ranked.reduce((n, v) => n + v.wins, 0) };
}

export interface PremBucket { label: string; l: Listing[]; r: Listing[]; a: number; b: number; pct: number; w: number }
export interface Prem { c: string; bk: PremBucket[]; nL: number; nR: number; tL: number; tR: number; na: boolean; pct: number; mL: Listing[]; mR: Listing[] }
/** Local vs Roaming per-day median gap, compared within the same trip-length bucket and weighted by the smaller side. */
export function premium(cfg: MarketConfig, rows: Listing[], c: string): Prem {
  const pick = (net: Net) => rows.filter((r) => r.country === c && r.net === net && r.unit && r.days! <= cfg.cmpMaxDays).sort((x, y) => x.unit! - y.unit!);
  const L = pick('local'), R = pick('roaming');
  const bk = cfg.cmp.flatMap(([lo, hi]) => {
    const inb = (r: Listing) => r.days! >= lo && r.days! <= hi, l = L.filter(inb), r = R.filter(inb);
    if (!l.length || !r.length) return [];
    const a = med(l.map((x) => x.unit!))!, b = med(r.map((x) => x.unit!))!;
    return [{ label: hi > 999 ? '전체' : lo === hi ? `${lo}일` : `${lo}~${hi}일`, l, r, a, b, pct: (b - a) / a * 100, w: Math.min(l.length, r.length) }];
  });
  const nL = bk.reduce((s, x) => s + x.l.length, 0), nR = bk.reduce((s, x) => s + x.r.length, 0), W = bk.reduce((s, x) => s + x.w, 0);
  const inBk = (side: 'l' | 'r') => (x: Listing) => bk.some((b) => b[side].includes(x));
  return {
    c, bk, nL, nR, tL: L.length, tR: R.length, na: nL < 3 || nR < 3,
    pct: W ? bk.reduce((s, x) => s + x.pct * x.w, 0) / W : 0,
    mL: L.filter(inBk('l')), mR: R.filter(inBk('r')),
  };
}

export type DiffType = 'down' | 'up' | 'new' | 'gone';
export interface DiffEntry { type: DiffType; cur?: Listing; old?: Listing; pct?: number }
export function computeDiff(cur: Listing[], base: Listing[]): { entries: DiffEntry[]; series: Set<string> } {
  const sk = (r: Listing) => `${r.site}|${r.country}`;
  const curSeries = new Set(cur.map(sk)), series = new Set(base.map(sk).filter((k) => curSeries.has(k)));
  const cm = new Map(cur.filter((r) => series.has(sk(r))).map((r) => [r.key, r]));
  const bm = new Map(base.filter((r) => series.has(sk(r))).map((r) => [r.key, r]));
  const out: DiffEntry[] = [];
  cm.forEach((c, k) => {
    const o = bm.get(k);
    if (!o) out.push({ type: 'new', cur: c });
    else if (c.price !== o.price) out.push({ type: c.price < o.price ? 'down' : 'up', cur: c, old: o, pct: (c.price - o.price) / o.price * 100 });
  });
  bm.forEach((o, k) => { if (!cm.has(k)) out.push({ type: 'gone', old: o }); });
  return { entries: out, series };
}
