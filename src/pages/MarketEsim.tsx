// Japan / USA marketplace eSIM page. Feature parity with eSIMPriceJapan & eSIMPriceUSA dashboards.
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Card, Chip, Delta, Empty, FilterGroup, HelpModal, Insight, KpiCard, MultiSelect, Name, NetTag, Notice, Pager, Popover, Skeleton, ToggleGroup, ActiveFilters, useAsync, type Tag } from '../components/ui.tsx';
import { Heatmap, LineTrend } from '../components/charts.tsx';
import { Page } from '../components/Shell.tsx';
import { cellMap, computeDiff, dataLabel, loadMarket, MARKETS, premium, specLabel, vendorStats, withKrw, type DiffEntry, type Listing, type MarketKey } from '../data/market.ts';
import { KIND_LABEL, type DataKind } from '../data/domestic.ts';
import { SOURCES } from '../data/sources.ts';
import { fetchFx, fxLabel } from '../lib/fx.ts';
import { countBy, fmt, fmtDateTime, med, minBy, pct, topic, won } from '../lib/format.ts';
import { countryColor, seriesColor, siteStyle } from '../lib/palette.ts';
import { downloadCsv } from '../lib/download.ts';

const PAGE = 15, DIFF_STEP = 30;

interface Filters { country: Set<string>; vendor: Set<string>; per: Set<string>; net: string; gen: string; data: string; kind: '' | DataKind; phone: '' | 'yes' | 'no'; scope: '' | 'single'; carrier: string; pmin: number | null; pmax: number | null; q: string; sort: string; guard: boolean }
// Multi-country plans are left out by default: their price covers other destinations too.
const F0 = (): Filters => ({ country: new Set(), vendor: new Set(), per: new Set(), net: '', gen: '', data: '', kind: '', phone: '', scope: 'single', carrier: '', pmin: null, pmax: null, q: '', sort: 'unit', guard: true });
const KIND_ORDER: DataKind[] = ['unlimited_full', 'unlimited', 'unlimited_throttled', 'daily', 'total'];
const CARRIER_NONE = 'none';
const salesWeight = (r: Listing) => r.monthlySold || r.reviewCount || 0;

const SORTS: { key: string; label: string; only?: MarketKey; fn: (a: Listing, b: Listing) => number }[] = [
  { key: 'unit', label: '1일당 낮은순 (가성비)', fn: (a, b) => (a.unit ?? 1e12) - (b.unit ?? 1e12) },
  { key: 'price', label: '가격 낮은순', fn: (a, b) => a.price - b.price },
  { key: 'priceDesc', label: '가격 높은순', fn: (a, b) => b.price - a.price },
  { key: 'review', label: '리뷰 많은순', fn: (a, b) => (b.reviewCount ?? -1) - (a.reviewCount ?? -1) },
  { key: 'sales', label: '판매량 높은순 (Amazon)', only: 'jp', fn: (a, b) => (b.monthlySold ?? -1) - (a.monthlySold ?? -1) },
  { key: 'position', label: '검색 상위순 (Qoo10)', only: 'jp', fn: (a, b) => (a.searchPosition ?? 1e9) - (b.searchPosition ?? 1e9) },
  { key: 'rank', label: 'SIM 카테고리 순위순', only: 'us', fn: (a, b) => (a.bestsellerRank ?? 1e9) - (b.bestsellerRank ?? 1e9) },
  { key: 'days', label: '사용기간 짧은순', fn: (a, b) => (a.days ?? 1e9) - (b.days ?? 1e9) },
];

const GEN_LABEL: Record<string, string> = { '5g_capable': '5G', lte_4g_only: 'LTE', unknown: '미확인' };

export default function MarketEsim({ market }: { market: MarketKey }) {
  const cfg = MARKETS[market];
  const cur$ = cfg.currency === 'JPY' ? (n: number) => '¥' + fmt(n) : (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cn = (c: string) => cfg.countries.find(([k]) => k === c)?.[1] ?? c.toUpperCase();
  const countryCodes = cfg.countries.map(([c]) => c);

  const fx = useAsync(() => fetchFx(cfg.currency), [cfg.currency]);
  const src = useAsync(() => loadMarket(cfg), [market]);
  const S = src.data;
  const direct = S?.mode === 'direct';
  const groups = S?.groups ?? [];

  const [datasetId, setDatasetId] = useState('latest');
  const cur = groups.find((g) => g.id === datasetId) ?? groups[0] ?? null;
  const items = useAsync(() => (cur && S ? S.load(cur) : Promise.resolve([])), [cur?.id, market, S]);
  const rate = fx.data && !fx.data.unavailable ? fx.data.rate : null;
  // `priced` holds every day/data option (price comparisons); `all` holds one row per product (counts, lists, shares).
  const priced = useMemo(() => withKrw(items.data ?? [], rate), [items.data, rate]);
  const all = useMemo(() => priced.filter((r) => !r.optionExtra), [priced]);

  const [F, setF] = useState<Filters>(F0);
  const [page, setPage] = useState(1);
  const [help, setHelp] = useState(false);
  const upd = (p: Partial<Filters>) => { setF((f) => ({ ...f, ...p })); setPage(1); };
  const toggleIn = (k: 'country' | 'vendor' | 'per', v: string) => { const s = new Set(F[k]); s.has(v) ? s.delete(v) : s.add(v); upd({ [k]: s }); };

  const pass = (r: Listing, skip?: string) => {
    const q = F.q.trim().toLowerCase();
    return (skip === 'country' || !F.country.size || F.country.has(r.country))
      && (skip === 'vendor' || !F.vendor.size || F.vendor.has(r.vendor))
      && (skip === 'per' || !F.per.size || (r.per != null && F.per.has(r.per)))
      && (!cfg.minPriceGuard || !F.guard || r.price >= cfg.minPriceGuard)
      && (!F.net || r.net === F.net) && (!F.gen || r.gen === F.gen) && (!F.data || dataLabel(r) === F.data)
      && (!F.kind || r.dataKind === F.kind) && (!F.phone || r.phone === (F.phone === 'yes'))
      && (!F.scope || r.scope == null || r.scope === 'single')
      && (!F.carrier || (F.carrier === 'any' ? r.carriers.length > 0 : r.carriers.includes(F.carrier)))
      && (F.pmin == null || r.price >= F.pmin) && (F.pmax == null || r.price <= F.pmax)
      && (!q || [r.title, r.seller, r.brand, r.sellerBadge].join(' ').toLowerCase().includes(q));
  };
  const rows = useMemo(() => all.filter((r) => pass(r)), [all, F]); // eslint-disable-line react-hooks/exhaustive-deps
  // Price comparisons (KPI, country cards, heatmap, competition, Top 10) use one data type at a time:
  // the filter's, else the most common one. Listings whose option price is unresolved never set a minimum.
  const kindCounts = countBy(rows.filter((r) => r.dataKind !== 'unknown'), (r) => r.dataKind);
  const cmpKind: DataKind | '' = F.kind || (direct ? KIND_ORDER.filter((k) => kindCounts[k]).sort((a, b) => kindCounts[b] - kindCounts[a])[0] ?? '' : '');
  const comparable = (r: Listing) => (!cmpKind || r.dataKind === cmpKind) && r.priceBasis !== 'unresolved';
  const cmpRows = priced.filter((r) => pass(r) && comparable(r));
  const cmpNote = cmpKind ? `${KIND_LABEL[cmpKind]} 상품끼리 비교${F.kind ? '' : ' (가장 많은 유형 자동 선택)'}` : '';
  const rowsSkip = (k: string) => priced.filter((r) => pass(r, k) && comparable(r));
  const shownCountries = countryCodes.filter((c) => !F.country.size || F.country.has(c));

  /* ── hero / KPI ── */
  const heroPer = cfg.per.map(([l]) => l).find((l) => F.per.has(l)) ?? '3일';
  const heroRows = cfg.heroMode === 'per' ? cmpRows.filter((r) => r.per === heroPer && r.priceKrw != null) : cmpRows;
  const best = cfg.heroMode === 'per' ? minBy(heroRows, (r) => r.priceKrw) : minBy(cmpRows, (r) => r.unit);
  const heroMed = cfg.heroMode === 'per' ? med(heroRows.map((r) => r.priceKrw!)) : med(cmpRows.map((r) => r.unit).filter((v): v is number => v != null));
  const g5 = rows.length ? rows.filter((r) => r.gen === '5g_capable').length / rows.length : 0;

  /* ── trend ── */
  const sites = Object.keys(cfg.sites);
  const [trendSite, setTrendSite] = useState(sites[0]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const hkey = (c: string, site = trendSite) => (cfg.trendBySite ? `${site}|${c}` : c);
  const H = S?.trend ?? {};
  const trendCountries = shownCountries.filter((c) => H[hkey(c)] && Object.keys(H[hkey(c)]).length >= (cfg.trendBySite ? 1 : 2));
  const trendDates = [...new Set(trendCountries.flatMap((c) => Object.keys(H[hkey(c)])))].sort();
  const trendData = trendDates.map((d) => ({ d, ...Object.fromEntries(trendCountries.filter((c) => !off.has(c)).map((c) => [c, H[hkey(c)][d]?.[0] ?? null])) }));
  const trendChange = trendCountries.filter((c) => !off.has(c)).flatMap((c) => {
    const t = H[hkey(c)], k = Object.keys(t).sort();
    return k.length > 1 ? [[c, (t[k.at(-1)!][0] - t[k[0]][0]) / t[k[0]][0] * 100] as [string, number]] : [];
  }).sort((a, b) => a[1] - b[1]);
  const snapDelta = (c: string) => {
    const site = cfg.trendBySite ? (F.vendor.size === 1 ? Object.keys(cfg.sites).find((s) => F.vendor.has(cfg.sites[s].n)) ?? sites[0] : sites[0]) : '';
    const t = H[hkey(c, site)]; if (!t) return null;
    const d = Object.keys(t).sort(); if (d.length < 2) return null;
    const a = t[d.at(-2)!][0], b = t[d.at(-1)!][0];
    return (b - a) / a * 100;
  };

  /* ── heatmap ── */
  const [hm, setHm] = useState<'min' | 'med'>('min');
  const cm = useMemo(() => cellMap(priced.filter((r) => pass(r, 'per') && comparable(r))), [priced, F, cmpKind]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── premium ── */
  const [premOpen, setPremOpen] = useState('');
  const prem = shownCountries.map((c) => premium(cfg, cmpRows, c));
  const premOk = prem.filter((p) => !p.na);
  const premMax = Math.max(30, ...premOk.map((p) => Math.abs(p.pct)));

  /* ── diff ── */
  const diffOpts = cur ? groups.filter((g) => g.id !== 'latest' && g.date < cur.date && [...g.recs.keys()].some((k) => cur.recs.has(k))) : [];
  const [diffBaseId, setDiffBaseId] = useState('');
  const diffBase = diffOpts.find((g) => g.id === diffBaseId) ?? diffOpts[0] ?? null;
  const baseItems = useAsync(() => (diffBase && S ? S.load(diffBase) : Promise.resolve(null)), [diffBase?.id, market, S]);
  const [diffTab, setDiffTab] = useState<'all' | DiffEntry['type']>('all');
  const [diffLimit, setDiffLimit] = useState(DIFF_STEP);
  const diff = useMemo(() => {
    if (!baseItems.data || !diffBase || !cur) return null;
    const { entries, series } = computeDiff(all, baseItems.data.filter((r) => !r.optionExtra));
    const warn = [...series].flatMap((k) => {
      const a = diffBase.recs.get(k), b = cur.recs.get(k);
      const la = Number(a?.limit) || 0, lb = Number(b?.limit) || 0, ca = Number(a?.item_count) || 0, cb = Number(b?.item_count) || 0;
      return (la && lb && la !== lb) ? [`${la}→${lb}개 수집 제한`] : (ca && cb && Math.min(ca, cb) / Math.max(ca, cb) < 0.7) ? [`${ca}→${cb}개 수집`] : [];
    });
    return { entries: entries.filter((e) => pass((e.cur ?? e.old)!)), series: series.size, warn };
  }, [baseItems.data, all, F]); // eslint-disable-line react-hooks/exhaustive-deps
  const DIFF_RANK = { down: 0, up: 1, new: 2, gone: 3 };
  const diffList = (diff?.entries ?? []).filter((e) => diffTab === 'all' || e.type === diffTab)
    .sort((a, b) => DIFF_RANK[a.type] - DIFF_RANK[b.type] || Math.abs(b.pct ?? 0) - Math.abs(a.pct ?? 0));

  /* ── tables ── */
  const sorts = SORTS.filter((s) => !s.only || s.only === market);
  const sortFn = (sorts.find((s) => s.key === F.sort) ?? sorts[0]).fn;
  const sorted = useMemo(() => [...rows].sort(sortFn), [rows, sortFn]);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  const pg = Math.min(page, pages);
  const top10 = cmpRows.filter((r) => r.unit != null).sort((a, b) => a.unit! - b.unit!).slice(0, 10);
  const topMax = Math.max(1, ...top10.map((r) => r.unit!));
  const carrierText = (r: Listing) => (cfg.carriers[r.country] || []).filter(([c]) => r.carriers.includes(c)).map(([, l]) => l).join(', ');

  const exportCsv = () => {
    const head = ['site', 'country', 'title', cfg.priceField, 'price_krw', 'unit_price_krw', 'usage_validity', 'activation_validity', 'data_amount', 'data_kind', 'data_label', 'spec_key', 'has_phone_number', 'plan_scope', 'price_basis', 'network_type', 'network_generation', 'carrier_support_local', 'review_count', 'monthly_sold_count', 'is_bestseller', 'bestseller_rank', 'seller_badge', 'search_position', 'seller', 'brand', 'asin', 'site_product_id', 'product_url'];
    downloadCsv(`roamradar_${market}_esim_${cur?.date ?? 'data'}.csv`, head, sorted.map((r) => [r.site, r.country, r.title, r.price, r.priceKrw, r.unit, r.usage, r.activation, r.dataAmount, r.dataKind, dataLabel(r), r.specKey, r.phone, r.scope, r.priceBasis, r.net, r.gen, carrierText(r), r.reviewCount, r.monthlySold, r.isBestseller, r.bestsellerRank, r.sellerBadge, r.searchPosition, r.seller, r.brand, r.asin, r.siteProductId, r.url]));
  };

  /* ── filter options ── */
  const vendorCounts = countBy(rowsSkip('vendor'), (r) => r.vendor);
  const vendorNames = cfg.vendorBy === 'site'
    ? sites.map((s) => cfg.sites[s].n)
    : [...new Set([...Object.keys(vendorCounts).sort((a, b) => vendorCounts[b] - vendorCounts[a]).slice(0, 8), ...F.vendor])];
  const countryCounts = countBy(rowsSkip('country'), (r) => r.country);
  const dataOpts = Object.entries(countBy(all.filter((r) => dataLabel(r) !== '-'), (r) => dataLabel(r))).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const kindOpts = KIND_ORDER.map((k) => [k, countBy(rowsSkip('kind'), (r) => r.dataKind)[k] ?? 0] as const).filter(([, n]) => n);
  const carrierOpts = F.country.size === 1 ? cfg.carriers[[...F.country][0]] ?? [] : [];
  const vendorColor = (name: string) => {
    const site = sites.find((s) => cfg.sites[s].n === name);
    return site ? siteStyle(site).c : seriesColor(vendorNames.indexOf(name) + 1);
  };

  const tags: Tag[] = [
    ...[...F.country].map((c) => ({ key: `c${c}`, label: cn(c), clear: () => toggleIn('country', c) })),
    ...[...F.vendor].map((v) => ({ key: `v${v}`, label: v, clear: () => toggleIn('vendor', v) })),
    ...[...F.per].map((p) => ({ key: `p${p}`, label: `${p}권`, clear: () => toggleIn('per', p) })),
    ...(F.net ? [{ key: 'net', label: F.net === 'local' ? 'Local' : 'Roaming', clear: () => upd({ net: '' }) }] : []),
    ...(F.gen ? [{ key: 'gen', label: GEN_LABEL[F.gen], clear: () => upd({ gen: '' }) }] : []),
    ...(F.data ? [{ key: 'data', label: F.data, clear: () => upd({ data: '' }) }] : []),
    ...(F.kind ? [{ key: 'kind', label: KIND_LABEL[F.kind], clear: () => upd({ kind: '' }) }] : []),
    ...(F.phone ? [{ key: 'phone', label: F.phone === 'yes' ? '현지 번호 포함' : '데이터 전용', clear: () => upd({ phone: '' }) }] : []),
    ...(!F.scope ? [{ key: 'scope', label: '다국가 플랜 포함', clear: () => upd({ scope: 'single' }) }] : []),
    ...(F.carrier ? [{ key: 'carrier', label: F.carrier === 'any' ? '통신사 명시' : carrierOpts.find(([c]) => c === F.carrier)?.[1] ?? F.carrier, clear: () => upd({ carrier: '' }) }] : []),
    ...(F.pmin != null || F.pmax != null ? [{ key: 'price', label: `${F.pmin ?? 0}~${F.pmax ?? ''} ${cfg.currency}`, clear: () => upd({ pmin: null, pmax: null }) }] : []),
    ...(F.q ? [{ key: 'q', label: `"${F.q}"`, clear: () => upd({ q: '' }) }] : []),
  ];
  useEffect(() => { if (F.carrier && F.carrier !== 'any' && !carrierOpts.some(([c]) => c === F.carrier)) upd({ carrier: '' }); }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── carrier share (direct bundle) ── */
  const [shareBy, setShareBy] = useState<'count' | 'sales'>('count');
  const [idxCountry, setIdxCountry] = useState('');
  const BD = S?.byDate ?? {};
  // collector-side changes of the selected crawl date (direct bundle only)
  const day = cur ? BD[cur.date] : undefined;
  const newSellers = shownCountries.flatMap((c) => (day?.new_sellers?.[c] ?? []).map((s) => [c, s] as const));
  const topMoves = Object.entries(day?.top10 ?? {}).filter(([k]) => shownCountries.includes(k.split('|')[1]));
  const bdDates = Object.keys(BD).sort();
  const idxCountries = new Set(bdDates.flatMap((d) => Object.keys(BD[d].spec).map((k) => k.split('|')[0])));
  const shareCountry = idxCountry && idxCountries.has(idxCountry) ? idxCountry : F.country.size === 1 ? [...F.country][0] : idxCountries.has('kr') ? 'kr' : [...idxCountries][0] ?? countryCodes[0];
  const carrierDefs = (c: string) => [...(cfg.carriers[c] ?? []).map(([k, l], i) => [k, l, seriesColor(i + 1)] as [string, string, string]), [CARRIER_NONE, '미표시', 'var(--stack-unk)'] as [string, string, string]];
  const shareRows = rows.filter((r) => r.country === shareCountry);
  const shareOf = (acc: Record<string, number>) => {
    const seg = carrierDefs(shareCountry).map(([k, l, col]) => ({ k, l, col, v: acc[k] ?? 0 })).filter((x) => x.v > 0);
    return { seg, n: seg.reduce((a, x) => a + x.v, 0) };
  };
  const shareNow = (() => {
    const acc: Record<string, number> = {};
    for (const r of shareRows) {
      const ks = r.carriers.length ? r.carriers : [CARRIER_NONE], w = shareBy === 'count' ? 1 : salesWeight(r);
      for (const k of ks) acc[k] = (acc[k] ?? 0) + w / ks.length;
    }
    return shareOf(acc);
  })();
  // Earlier collections from history.json (whole collection, not the current filter).
  const shareKey = shareBy === 'count' ? 'carrier' : 'carrier_weighted';
  const sharePast = bdDates.slice(-6).reverse().flatMap((d) => {
    const m = BD[d][shareKey]?.[shareCountry]; if (!m) return [];
    const { _total, ...acc } = m; void _total;
    return [{ d, ...shareOf(acc) }];
  });
  const carrierPrice = carrierDefs(shareCountry).map(([k, l, col]) => {
    const a = shareRows.filter((r) => (k === CARRIER_NONE ? !r.carriers.length : r.carriers.includes(k)));
    return { k, l, col, n: a.length, med: med(a.filter(comparable).map((r) => r.unit).filter((u): u is number => u != null)), sales: a.reduce((s, r) => s + salesWeight(r), 0) };
  }).filter((x) => x.n > 0);
  const shareInsight = (() => {
    if (!shareNow.n) return null;
    const named = shareNow.seg.filter((x) => x.k !== CARRIER_NONE).sort((a, b) => b.v - a.v);
    const pctOf = (x?: { v: number }) => Math.round((x?.v ?? 0) / (shareNow.n || 1) * 100);
    const skt = shareNow.seg.find((x) => x.k === 'skt');
    const trendOf = (k: string) => { const [a, b] = [sharePast[1], sharePast[0]]; if (!a || !b) return null; const f = (h: typeof a) => (h.seg.find((x) => x.k === k)?.v ?? 0) / (h.n || 1) * 100; return [a.d, f(a), b.d, f(b)] as const; };
    const t = shareCountry === 'kr' ? trendOf('skt') : named[0] ? trendOf(named[0].k) : null;
    return <>{cn(shareCountry)} 상품 중 통신사를 밝힌 상품은 <b>{100 - pctOf(shareNow.seg.find((x) => x.k === CARRIER_NONE))}%</b>
      {named[0] ? <>, 1위는 <b>{named[0].l} {pctOf(named[0])}%</b></> : null}{shareCountry === 'kr' && named[0]?.k !== 'skt' ? <> (SKT {pctOf(skt)}%)</> : null}{shareBy === 'sales' ? ' · 판매 신호 가중' : ''}.
      {t ? <> 수집분 전체 기준 {shareCountry === 'kr' ? 'SKT' : named[0].l} {t[0]} {t[1].toFixed(0)}% → {t[2]} {t[3].toFixed(0)}%.</> : null}</>;
  })();

  /* ── price index by spec_key (direct bundle) ── */
  const idxKeys = (() => {
    const last = bdDates.at(-1); if (!last) return [];
    return Object.entries(BD[last].spec).filter(([k, [, n]]) => k.startsWith(`${shareCountry}|`) && n >= 3).sort((a, b) => b[1][1] - a[1][1]).slice(0, 4).map(([k]) => k);
  })();
  const idxSeries = idxKeys.map((k, i) => ({ key: k, name: specLabel(k), color: seriesColor(i + 1) }));
  const idxData = bdDates.map((d) => ({ d, ...Object.fromEntries(idxKeys.map((k) => [k, (BD[d].spec[k]?.[1] ?? 0) >= 3 ? BD[d].spec[k][0] : null])) }));
  const idxInsight = (() => {
    const moves = idxKeys.flatMap((k) => { const pts = idxData.map((x) => (x as Record<string, unknown>)[k] as number | null).filter((v): v is number => v != null); return pts.length > 1 ? [[k, (pts.at(-1)! - pts.at(-2)!) / pts.at(-2)! * 100] as [string, number]] : []; });
    if (!moves.length) return null;
    const big = moves.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    return <>직전 수집 대비 변동이 가장 큰 조건은 <b>{specLabel(big[0])}</b> ({big[1] >= 0 ? '+' : ''}{big[1].toFixed(1)}%)입니다.</>;
  })();

  const title = market === 'jp' ? '일본 마켓 eSIM 가격 비교' : '미국 마켓 eSIM 가격 비교';
  const loading = src.loading || items.loading;
  const err = src.error || items.error;

  const filters = (
    <>
      <FilterGroup label="국가">
        <Popover label="" summary={F.country.size ? `${F.country.size}개국` : '전체 국가'} active={F.country.size > 0}>
          <MultiSelect selected={F.country} onChange={(s) => upd({ country: s })}
            options={cfg.countries.map(([c, l]) => ({ value: c, label: `${l} (${c.toUpperCase()})`, count: countryCounts[c] ?? 0, color: countryColor(c) }))} />
        </Popover>
      </FilterGroup>
      <FilterGroup label={cfg.vendorLabel}>
        <Popover label="" summary={F.vendor.size ? `${F.vendor.size}개` : `전체 ${cfg.vendorLabel}`} active={F.vendor.size > 0} width={320}>
          <MultiSelect selected={F.vendor} onChange={(s) => upd({ vendor: s })} searchable={cfg.vendorBy === 'seller'}
            options={vendorNames.map((v) => ({ value: v, label: v, count: vendorCounts[v] ?? 0, color: vendorColor(v), search: v }))} />
        </Popover>
      </FilterGroup>
      <span className="wds-filterbar__divider" />
      <FilterGroup label="사용기간">
        <div className="wds-filterbar__chips" style={{ flexWrap: 'wrap' }}>{cfg.per.map(([l]) => <Chip key={l} on={F.per.has(l)} onClick={() => toggleIn('per', l)}>{l}</Chip>)}</div>
      </FilterGroup>
      <span className="wds-filterbar__divider" />
      <FilterGroup label="네트워크"><ToggleGroup label="네트워크" value={F.net} onChange={(v) => upd({ net: v })} options={[['', '전체'], ['local', 'Local'], ['roaming', 'Roaming']]} /></FilterGroup>
      <FilterGroup label="망 세대"><ToggleGroup label="망 세대" value={F.gen} onChange={(v) => upd({ gen: v })} options={[['', '전체'], ['5g_capable', '5G'], ['lte_4g_only', 'LTE']]} /></FilterGroup>
      {direct && <FilterGroup label="데이터 유형">
        <select className="rr-select" aria-label="데이터 유형" value={F.kind} onChange={(e) => upd({ kind: e.target.value as Filters['kind'] })}>
          <option value="">자동 (가장 많은 유형)</option>{kindOpts.map(([k, n]) => <option key={k} value={k}>{KIND_LABEL[k]} ({n})</option>)}
        </select>
      </FilterGroup>}
      <Popover label="상세" summary={[F.data, F.carrier, F.phone, F.scope ? '' : 'multi', F.pmin ?? F.pmax].filter((x) => x != null && x !== '').length ? '적용됨' : '데이터·통신사·가격'} width={300}
        active={!!(F.data || F.carrier || F.phone || !F.scope || F.pmin != null || F.pmax != null)}>
        <div style={{ display: 'grid', gap: 12 }}>
          {direct && <>
            <label className="muted-label" style={{ display: 'grid', gap: 6 }}>현지 전화번호
              <select className="rr-select" value={F.phone} onChange={(e) => upd({ phone: e.target.value as Filters['phone'] })}>
                <option value="">전체</option><option value="yes">번호 포함</option><option value="no">데이터 전용</option>
              </select>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={!F.scope} onChange={(e) => upd({ scope: e.target.checked ? '' : 'single' })} /> 다국가 플랜 포함 (아시아·글로벌 등)
            </label>
          </>}
          <label className="muted-label" style={{ display: 'grid', gap: 6 }}>데이터
            <select className="rr-select" value={F.data} onChange={(e) => upd({ data: e.target.value })}>
              <option value="">전체</option>{dataOpts.map(([d, n]) => <option key={d} value={d}>{d} ({n})</option>)}
            </select>
          </label>
          <label className="muted-label" style={{ display: 'grid', gap: 6 }}>통신사 {F.country.size !== 1 && <span style={{ textTransform: 'none', fontWeight: 500 }}>(국가 1개 선택 시 개별 통신사)</span>}
            <select className="rr-select" value={F.carrier} onChange={(e) => upd({ carrier: e.target.value })}>
              <option value="">전체</option><option value="any">통신사 명시 상품</option>
              {carrierOpts.map(([c, l]) => <option key={c} value={c}>{l} 지원</option>)}
            </select>
          </label>
          <div className="muted-label" style={{ display: 'grid', gap: 6 }}>가격 범위 ({cfg.currency})
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input className="rr-input rr-input--num" type="number" min={0} placeholder="최소" value={F.pmin ?? ''} aria-label="최소 가격" onChange={(e) => upd({ pmin: e.target.value === '' ? null : +e.target.value })} />
              <span>~</span>
              <input className="rr-input rr-input--num" type="number" min={0} placeholder="최대" value={F.pmax ?? ''} aria-label="최대 가격" onChange={(e) => upd({ pmax: e.target.value === '' ? null : +e.target.value })} />
            </div>
          </div>
          {cfg.minPriceGuard && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={F.guard} onChange={(e) => upd({ guard: e.target.checked })} /> 이상치 제외 (¥{cfg.minPriceGuard} 미만 숨김)
            </label>
          )}
        </div>
      </Popover>
      <span className="wds-filterbar__spacer" />
      <input className="rr-input" style={{ width: 200 }} type="search" placeholder="상품명·셀러 검색" value={F.q} onChange={(e) => upd({ q: e.target.value })} aria-label="상품 검색" />
    </>
  );

  return (
    <Page crumb={`Inbound / ${market === 'jp' ? 'Japan' : 'USA'} Market eSIM`} title={title} scope="inbound" filters={filters} legacyUrl={SOURCES[market].legacy} onHelp={() => setHelp(true)}
      actions={<>
        <span className="wds-header__badge" title={fx.data ? `기준일 ${fx.data.updatedAt ?? '-'} · Frankfurter (ECB)` : ''}>환율 {fxLabel(fx.data)}</span>
        <select className="rr-select" aria-label="수집 시점" value={cur?.id ?? ''} onChange={(e) => { setDatasetId(e.target.value); setPage(1); }}>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
        </select>
      </>}>
      <ActiveFilters tags={tags} onReset={() => { setF(F0()); setPage(1); }} result={<><b>{fmt(rows.length)}</b>개 상품 · 수집 {fmtDateTime(cur?.crawledAt)}</>} />
      {err && <Notice>데이터 로드 실패: {err}</Notice>}
      {fx.data?.unavailable && <Notice>환율을 불러오지 못해 KRW 환산과 1일당 비교를 표시할 수 없습니다. ({cfg.currency} 가격은 정상 표시)</Notice>}

      <div className="kpi-grid">
        {cfg.heroMode === 'per' ? (
          <KpiCard label={`${heroPer}권 최저가 (현재 필터)`} value={best ? won(best.priceKrw) : loading ? '…' : '-'} color="blue"
            sub={best ? <><b>{won(best.unit)}/일</b> · {cn(best.country)} · {best.vendor} · {dataLabel(best)}<br /><a href={best.url ?? undefined} target="_blank" rel="noopener noreferrer" className="rr-clamp">{best.title}</a></> : `${heroPer}권 상품이 없습니다.`} />
        ) : (
          <KpiCard label="1일 최저가 (현재 필터)" value={best ? `${won(best.unit)}/일` : loading ? '…' : '-'} color="blue"
            sub={best ? <>{cn(best.country)} · {best.vendor} · {best.days}일 · {dataLabel(best)}<br /><a href={best.url ?? undefined} target="_blank" rel="noopener noreferrer" className="rr-clamp">{best.title}</a></> : '조건에 맞는 상품이 없습니다.'} />
        )}
        <KpiCard label={cfg.heroMode === 'per' ? `${heroPer}권 중앙값` : '1일당 중앙값'} value={heroMed != null ? won(heroMed) : '-'} color="amber" sub={cfg.heroMode === 'per' ? `${heroPer}권 상품 ${fmt(heroRows.length)}개 기준` : '사용기간이 확인된 상품 기준'} />
        <KpiCard label="상품 수" value={fmt(rows.length)} color="green" sub={<>{new Set(all.map((r) => r.country)).size}개국 · {new Set(all.map((r) => r.vendor)).size}개 {cfg.vendorLabel} · 전체 {fmt(all.length)}개{cmpNote && <><br />가격 비교: {cmpNote}</>}</>} />
        <KpiCard label="5G 지원 비중" value={pct(g5, 0)} color="purple" sub="망 세대 근거가 있는 5G 지원 상품 비율" />
      </div>

      <Card eyebrow="Countries" title={cfg.heroMode === 'per' ? `국가별 ${heroPer}권 최저가` : '국가별 1일 최저가'} sub="카드를 누르면 해당 국가로 필터링됩니다. 변동률은 직전 수집 대비 중앙가 기준입니다.">
        {loading ? <Skeleton h={90} /> : (
          <div className="rr-ccards">
            {countryCodes.map((c) => {
              const base = rowsSkip('country').filter((r) => r.country === c && (cfg.heroMode === 'unit' || r.per === heroPer));
              const mn = cfg.heroMode === 'per' ? minBy(base, (r) => r.priceKrw) : minBy(base, (r) => r.unit);
              const on = !F.country.size || F.country.has(c);
              return (
                <button key={c} type="button" className={`rr-ccard${on ? '' : ' is-dim'}`} aria-pressed={F.country.has(c)} onClick={() => toggleIn('country', c)}>
                  <div className="rr-ccard__row"><Name c={countryColor(c)}>{cn(c)}</Name><Delta pct={snapDelta(c)} title="직전 수집 대비 중앙가 변동" /></div>
                  <div className="rr-ccard__px">{mn ? won(cfg.heroMode === 'per' ? mn.priceKrw : mn.unit) : '-'}<small>{cfg.heroMode === 'per' ? `${heroPer}권` : '/일'}</small></div>
                  <div className="rr-ccard__sub"><span>{cmpKind ? `${KIND_LABEL[cmpKind]} ` : '상품 '}{base.length}개</span><span className="rr-ellipsis">{mn?.vendor ?? ''}</span></div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {direct && <div className="two-col-grid">
        <Card eyebrow="Carriers" title={`${cn(shareCountry)} 현지 통신사망 점유율`} sub="상품에 명시된 현지 통신사 기준입니다. 여러 통신사를 쓰는 상품은 나눠서 셉니다. 명시가 없으면 '미표시'로 둡니다(추측하지 않음). 판매 신호는 월 판매량, 없으면 리뷰 수입니다."
          actions={<><ToggleGroup value={shareCountry} onChange={setIdxCountry} options={countryCodes.filter((c) => idxCountries.has(c)).map((c) => [c, cn(c)] as [string, string])} /><ToggleGroup value={shareBy} onChange={setShareBy} options={[['count', '상품 수'], ['sales', '판매 신호']]} /></>}>
          {loading ? <Skeleton /> : <>
            <div className="rr-legend" style={{ marginBottom: 10 }}>
              {carrierDefs(shareCountry).map(([c, l, col]) => <span key={c}><span className="rr-swatch" style={{ background: col }} />{l}</span>)}
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {[{ d: '현재 필터', ...shareNow }, ...sharePast].filter((x) => x.n > 0).map(({ d, seg, n }) => (
                <div key={d} className="rr-stack-row">
                  <span className="muted-label">{d === '현재 필터' ? <b>{d}</b> : d}</span>
                  <div className="rr-stack" role="img" aria-label={`${d} ${seg.map((x) => `${x.l} ${Math.round(x.v / (n || 1) * 100)}%`).join(', ')}`}>
                    {seg.map((x) => <i key={x.k} style={{ width: `${x.v / (n || 1) * 100}%`, background: x.col, color: x.k === CARRIER_NONE ? 'var(--text-tertiary)' : '#fff' }} title={`${x.l} ${Math.round(x.v / (n || 1) * 100)}%`}>{x.v / (n || 1) >= 0.12 ? `${Math.round(x.v / (n || 1) * 100)}%` : ''}</i>)}
                  </div>
                  <span className="rr-stack-row__v">{shareBy === 'count' ? `${fmt(n)}개` : fmt(n)}</span>
                </div>
              ))}
            </div>
            {carrierPrice.length > 0 && <div className="overflow-x-auto" style={{ marginTop: 12 }}>
              <table className="content-table content-table--tight">
                <thead><tr><th>{cn(shareCountry)} 통신사</th><th className="is-num">상품 수</th><th className="is-num">1일당 중앙</th><th className="is-num">판매 신호 합</th></tr></thead>
                <tbody>{carrierPrice.map((x) => <tr key={x.k}><td><Name c={x.col}>{x.l}</Name></td><td className="is-num">{fmt(x.n)}</td><td className="is-num">{won(x.med)}</td><td className="is-num">{fmt(x.sales)}</td></tr>)}</tbody>
              </table>
            </div>}
            <Insight>{shareInsight}</Insight>
          </>}
        </Card>
        <Card eyebrow="Price index" title={`${cn(shareCountry)} 대표 조건별 중앙가 추이 (${cfg.currency})`} sub="같은 국가·기간·데이터 조건(단일국가, 옵션가 확정 상품)만 묶은 수집 시점별 중앙가입니다. 표본 3개 이상인 조건 중 상품이 많은 4개입니다. 국가는 왼쪽 카드에서 고릅니다.">
          {idxSeries.length ? <>
            <LineTrend data={idxData} xKey="d" xFormat={(d) => d.slice(2).replace(/-/g, '.')} series={idxSeries}
              yFormat={(v) => (cfg.currency === 'JPY' ? '¥' + fmt(v) : '$' + v.toFixed(v < 10 ? 1 : 0))} tipFormat={cur$} />
            <Insight>{idxInsight}</Insight>
          </> : <Empty>{loading ? '…' : '표본이 충분한 조건이 아직 없습니다.'}</Empty>}
        </Card>
      </div>}

      <Card eyebrow="Trend" title={`수집 시점별 중앙가 추이 (${cfg.currency})`} sub={`표본 ${cfg.minTrendN}개 미만 수집분은 제외 · 범례를 눌러 국가를 켜고 끕니다.`}
        actions={cfg.trendBySite ? <ToggleGroup value={trendSite} onChange={setTrendSite} options={sites.map((s) => [s, cfg.sites[s].n] as [string, string])} /> : undefined}>
        {src.loading ? <Skeleton h={280} /> : <>
          <div className="rr-legend" style={{ marginBottom: 8 }}>
            {trendCountries.map((c) => (
              <button key={c} type="button" aria-pressed={!off.has(c)} onClick={() => { const s = new Set(off); s.has(c) ? s.delete(c) : s.add(c); setOff(s); }}><span className="rr-swatch" style={{ background: countryColor(c) }} />{cn(c)}</button>
            ))}
          </div>
          <LineTrend data={trendData} xKey="d" xFormat={(d) => d.slice(2).replace(/-/g, '.')}
            series={trendCountries.filter((c) => !off.has(c)).map((c) => ({ key: c, name: cn(c), color: countryColor(c) }))}
            yFormat={(v) => (cfg.currency === 'JPY' ? '¥' + fmt(v) : '$' + v.toFixed(v < 10 ? 1 : 0))} tipFormat={cur$} />
          <Insight>{trendChange.length ? <>{trendDates[0]} 대비 <b>{cn(trendChange[0][0])}</b> 중앙가는 {Math.abs(trendChange[0][1]).toFixed(1)}% {trendChange[0][1] < 0 ? '하락' : '상승'}, <b>{cn(trendChange.at(-1)![0])}</b>{topic(cn(trendChange.at(-1)![0]))} {Math.abs(trendChange.at(-1)![1]).toFixed(1)}% {trendChange.at(-1)![1] < 0 ? '하락' : '상승'}했습니다.</> : null}</Insight>
        </>}
      </Card>

      <Card eyebrow="Competition" title={`${cfg.vendorLabel} 경쟁력`} sub="국가 × 기간권 칸마다 1일당 최저가를 가진 곳을 집계합니다.">
        {loading ? <Skeleton /> : (() => {
          const { ranked, total } = vendorStats(cmpRows);
          const mx = Math.max(1, ...ranked.map((v) => v.wins));
          const shown = ranked.slice(0, cfg.vendorBy === 'site' ? 10 : 6);
          return shown.length ? <>
            <div className="overflow-x-auto">
              <table className="content-table">
                <thead><tr><th>#</th><th>{cfg.vendorLabel}</th><th>최저가 보유</th><th className="is-num">상품 수</th><th className="is-num">1일당 중앙</th><th className="is-num">최저 1일가</th><th className="is-num">5G</th><th className="is-num">평균 리뷰</th></tr></thead>
                <tbody>
                  {shown.map((v, i) => {
                    const mn = minBy(v.rows, (r) => r.unit), units = v.rows.map((r) => r.unit).filter((u): u is number => u != null);
                    const rv = v.rows.map((r) => r.reviewCount).filter((n): n is number => n != null);
                    return (
                      <tr key={v.name}>
                        <td><span className="rr-rank__no" style={i < 3 ? { background: 'var(--accent-soft)', color: 'var(--wds-blue)' } : undefined}>{i + 1}</span></td>
                        <td className="nw"><Name c={vendorColor(v.name)}>{v.name}</Name></td>
                        <td style={{ width: '30%', minWidth: 160 }}><div className="rr-bar"><i style={{ width: `${v.wins / mx * 100}%`, background: vendorColor(v.name) }} /></div><div className="rr-sub">{v.wins}칸 ({Math.round(v.wins / (total || 1) * 100)}%)</div></td>
                        <td className="is-num">{fmt(v.rows.length)}</td>
                        <td className="is-num">{won(med(units))}</td>
                        <td className="is-num"><b>{won(mn?.unit)}</b></td>
                        <td className="is-num">{Math.round(v.rows.filter((r) => r.gen === '5g_capable').length / v.rows.length * 100)}%</td>
                        <td className="is-num">{rv.length ? fmt(rv.reduce((a, b) => a + b, 0) / rv.length) : '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {ranked.length > shown.length && <p className="section-copy">외 {ranked.length - shown.length}개 {cfg.vendorLabel} (필터·검색으로 확인)</p>}
          </> : <Empty />;
        })()}
      </Card>

      <Card eyebrow="Heatmap" title="국가 × 기간권 1일당 가격 (KRW)" sub={`열(기간권)마다 색을 비교합니다. 초록 테두리는 해당 기간권 최저가, 셀을 누르면 국가·기간 필터가 적용됩니다.${cmpNote ? ` ${cmpNote}.` : ''}`}
        actions={<ToggleGroup value={hm} onChange={setHm} options={[['min', '최저가'], ['med', '중앙가']]} />}>
        {loading ? <Skeleton /> : (() => {
          const val = (c: string, p: string) => { const a = cm[c]?.[p]; if (!a) return null; return hm === 'min' ? minBy(a, (r) => r.unit)!.unit! : Math.round(med(a.map((r) => r.unit!))!); };
          const colMin = Object.fromEntries(cfg.per.map(([p]) => [p, Math.min(...shownCountries.map((c) => val(c, p) ?? Infinity))]));
          return <Heatmap rows={shownCountries.map((c) => ({ key: c, label: <Name c={countryColor(c)}>{cn(c)}</Name> }))} cols={cfg.per.map(([p]) => ({ key: p, label: p }))}
            cell={(c, p) => {
              const v = val(c, p); if (v == null) return null;
              const a = cm[c][p], m = hm === 'min' ? minBy(a, (r) => r.unit) : null;
              const sel = F.country.size === 1 && F.country.has(c) && F.per.size === 1 && F.per.has(p);
              return { value: v, label: won(v), sub: `${m && cfg.vendorBy === 'site' ? cfg.sites[m.site]?.l + ' · ' : ''}${a.length}개`, win: v === colMin[p], sel,
                title: `${cn(c)} ${p} ${won(v)}${m ? ` · ${m.vendor}` : ''}`, onClick: () => upd({ country: new Set(sel ? [] : [c]), per: new Set(sel ? [] : [p]) }) };
            }} />;
        })()}
        <div className="rr-heat-legend"><span>저렴</span><i /><span>비쌈</span></div>
      </Card>

      <div className="two-col-grid">
        <Card eyebrow="Network" title="Local vs Roaming 1일당 가격 차이" sub={cfg.cmp.length > 1 ? '같은 기간권끼리 중앙값 비교 · 30일 초과 제외 · 국가를 누르면 근거를 봅니다.' : '국가별 Local·Roaming 1일당 중앙값 비교 (각 3개 이상)'}>
          {loading ? <Skeleton /> : <>
            {prem.map((p) => {
              const open = premOpen === p.c;
              return (
                <div key={p.c}>
                  <button type="button" className="rr-axis-row" aria-expanded={open} onClick={() => setPremOpen(open ? '' : p.c)}>
                    <Name c={countryColor(p.c)}>{cn(p.c)}</Name>
                    <div className="rr-axis">{!p.na && <i className={p.pct >= 0 ? 'pos' : 'neg'} style={{ [p.pct >= 0 ? 'left' : 'right']: '50%', width: `${Math.min(50, Math.abs(p.pct) / premMax * 50)}%` }} />}</div>
                    {p.na ? <span className="rr-axis-v na">표본 부족<small>L {p.tL} · R {p.tR}</small></span>
                      : <span className={`rr-axis-v ${p.pct >= 0 ? 'pos' : 'neg'}`}>{p.pct >= 0 ? '+' : ''}{p.pct.toFixed(0)}%<small>{cfg.cmp.length > 1 ? `${p.bk.length}개 기간 · ` : ''}L {p.nL} · R {p.nR}</small></span>}
                  </button>
                  {open && (
                    <div className="inset-card rr-detail">
                      {p.bk.length ? <table className="content-table"><thead><tr><th>기간</th><th className="is-num">Local 1일당 (n)</th><th className="is-num">Roaming 1일당 (n)</th><th className="is-num">차이</th></tr></thead>
                        <tbody>{p.bk.map((x) => <tr key={x.label}><td>{x.label}</td><td className="is-num">{won(x.a)} ({x.l.length})</td><td className="is-num">{won(x.b)} ({x.r.length})</td><td className="is-num" style={{ color: x.pct >= 0 ? 'var(--s2)' : 'var(--s1)' }}>{x.pct >= 0 ? '+' : ''}{x.pct.toFixed(0)}%</td></tr>)}</tbody></table>
                        : <Empty>Local과 Roaming이 같은 기간권에 함께 있는 경우가 없습니다.</Empty>}
                      <div className="rr-detail-cols">
                        {([['Local', p.mL], ['Roaming', p.mR]] as const).map(([l, a]) => (
                          <div key={l}><h4>{l} <span>저렴한 순 {Math.min(3, a.length)}개</span></h4>
                            {a.length ? <ol>{a.slice(0, 3).map((r) => <li key={r.key}>{r.url ? <a className="rr-link" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}<b>{r.vendor} · {won(r.unit)}/일 · {r.days}일 {won(r.priceKrw)}</b></li>)}</ol> : <p className="section-copy">표본 없음</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            <div className="rr-axis-legend"><span /><div><span>◀ Roaming 저렴</span><span>Roaming 비쌈 ▶</span></div><span /></div>
            <Insight>{premOk.length ? (() => { const t = [...premOk].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0]; return <>Roaming이 Local보다 비싼 국가 <b>{premOk.filter((p) => p.pct > 0).length}/{premOk.length}곳</b>. 차이가 가장 큰 <b>{cn(t.c)}</b>{topic(cn(t.c))} Roaming이 {Math.abs(t.pct).toFixed(0)}% {t.pct < 0 ? '저렴' : '비쌈'}합니다.</>; })() : '같은 기간권에서 Local과 Roaming을 함께 비교할 수 있는 국가가 없습니다.'}</Insight>
          </>}
        </Card>
        <Card eyebrow="Generation" title="망 세대 분포" sub="근거가 부족한 상품은 미확인으로 둡니다 (추측하지 않음).">
          {loading ? <Skeleton /> : <>
            <div className="rr-legend" style={{ marginBottom: 10 }}>
              <span><span className="rr-swatch" style={{ background: 'var(--stack-5g)' }} />5G</span><span><span className="rr-swatch" style={{ background: 'var(--stack-lte)' }} />LTE</span><span><span className="rr-swatch" style={{ background: 'var(--stack-unk)' }} />미확인</span>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {shownCountries.map((c) => {
                const a = rows.filter((r) => r.country === c), n = a.length || 1;
                const seg = (['5g_capable', 'lte_4g_only', 'unknown'] as const).map((k, i) => ({ k, n: a.filter((r) => r.gen === k).length, bg: ['var(--stack-5g)', 'var(--stack-lte)', 'var(--stack-unk)'][i] }));
                return (
                  <div key={c} className="rr-stack-row">
                    <Name c={countryColor(c)}>{cn(c)}</Name>
                    <div className="rr-stack" role="img" aria-label={`${cn(c)} ${seg.map((s) => `${GEN_LABEL[s.k]} ${s.n}개`).join(', ')}`}>
                      {seg.map((s) => <i key={s.k} style={{ width: `${s.n / n * 100}%`, background: s.bg, color: s.k === 'unknown' ? 'var(--text-tertiary)' : '#fff' }} title={`${GEN_LABEL[s.k]} ${Math.round(s.n / n * 100)}% (${s.n}개)`}>{s.n / n >= 0.1 ? `${Math.round(s.n / n * 100)}%` : ''}</i>)}
                    </div>
                    <span className="rr-stack-row__v">{a.length}개</span>
                  </div>
                );
              })}
            </div>
            <Insight>{rows.length ? `망 세대 확인 상품은 ${Math.round(rows.filter((r) => r.gen !== 'unknown').length / rows.length * 100)}%이며, 나머지는 근거 부족으로 미확인 처리됩니다.` : null}</Insight>
          </>}
        </Card>
      </div>

      <Card eyebrow="Changes" title="시점별 변경 상품" sub={diff && diffBase && cur ? `${diffBase.date} → ${cur.date} · 비교 가능 ${diff.series}개 시리즈 · 변경 ${diff.entries.length}건 · 가격은 ${cfg.currency} 기준${diff.warn.length ? ` · 주의: ${diff.warn.length}개 시리즈는 수집 규모가 달라(${diff.warn[0]}) 신규·종료는 순위권 변동일 수 있음` : ''}` : '이전 수집분과 비교해 가격 인하·인상, 신규 노출, 노출 종료 상품을 보여줍니다.'}
        actions={<>
          <select className="rr-select" aria-label="비교 기준" value={diffBase?.id ?? ''} disabled={!diffOpts.length} onChange={(e) => { setDiffBaseId(e.target.value); setDiffLimit(DIFF_STEP); }}>
            {diffOpts.length ? diffOpts.map((g) => <option key={g.id} value={g.id}>비교 기준 {g.label}</option>) : <option value="">이전 수집 없음</option>}
          </select>
        </>}>
        {(newSellers.length > 0 || topMoves.length > 0) && <details style={{ marginBottom: 10 }}>
          <summary>직전 수집 대비 · 신규 셀러 {newSellers.length}곳 · 상위 10위 진입 {topMoves.reduce((n, [, v]) => n + v.entered.length, 0)}건 · 이탈 {topMoves.reduce((n, [, v]) => n + v.left.length, 0)}건</summary>
          {newSellers.length > 0 && <p className="section-copy">신규 셀러: {newSellers.map(([c, s]) => `${s} (${cn(c)})`).join(', ')}</p>}
          {topMoves.map(([k, v]) => <div key={k} className="section-copy">
            <b>{cfg.sites[k.split('|')[0]]?.n ?? k.split('|')[0]} · {cn(k.split('|')[1])}</b>
            <ul>{v.entered.map(([t, u]) => <li key={u}>진입 · <a className="rr-link" href={u} target="_blank" rel="noopener noreferrer">{t}</a></li>)}
              {v.left.map(([t, u]) => <li key={u}>이탈 · <a className="rr-link" href={u} target="_blank" rel="noopener noreferrer">{t}</a></li>)}</ul>
          </div>)}
        </details>}
        {!diffBase ? <Empty>이전 수집분이 쌓이면 가격·노출 변경을 비교할 수 있습니다.</Empty> : baseItems.loading || !diff ? <Skeleton h={160} /> : <>
          <div style={{ marginBottom: 10 }}>
            <ToggleGroup value={diffTab} onChange={(v) => { setDiffTab(v); setDiffLimit(DIFF_STEP); }}
              options={([['all', '전체'], ['down', '가격 인하'], ['up', '가격 인상'], ['new', '신규 노출'], ['gone', '노출 종료']] as const).map(([v, l]) => [v, `${l} ${diff.entries.filter((e) => v === 'all' || e.type === v).length}`] as [typeof v, string])} />
          </div>
          {diffList.length ? <>
            {diffList.slice(0, diffLimit).map((e) => {
              const r = (e.cur ?? e.old)!;
              return (
                <div className="rr-diff" key={`${e.type}${r.key}`}>
                  <div style={{ minWidth: 0 }}>
                    <div className="rr-ellipsis">
                      {e.type === 'new' && <span className="wds-badge wds-badge--green" style={{ marginRight: 6 }}>신규 노출</span>}
                      {e.type === 'gone' && <span className="wds-badge wds-badge--gray" style={{ marginRight: 6 }}>노출 종료</span>}
                      {r.url ? <a className="rr-link" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}
                    </div>
                    <div className="rr-diff__meta"><Name c={countryColor(r.country)}>{cn(r.country)}</Name><span>{r.vendor}</span><span>{r.days ? `${r.days}일` : '-'}</span><span>{dataLabel(r)}</span></div>
                  </div>
                  <div className="rr-diff__chg">
                    {e.type === 'new' ? cur$(r.price) : e.type === 'gone' ? <s>{cur$(r.price)}</s> : <><s>{cur$(e.old!.price)}</s>{cur$(r.price)} <Delta pct={e.pct} /></>}
                  </div>
                </div>
              );
            })}
            {diffList.length > diffLimit && <button type="button" className="subtle-button" style={{ marginTop: 10 }} onClick={() => setDiffLimit((n) => n + DIFF_STEP)}>더 보기 ({diffList.length - diffLimit}건 남음)</button>}
          </> : <Empty>조건에 맞는 변경 상품이 없습니다.</Empty>}
        </>}
      </Card>

      <Card eyebrow="Value" title="가성비 Top 10 (1일당 KRW)" sub="현재 필터 기준 1일당 가격이 가장 낮은 상품입니다.">
        <div className="overflow-x-auto">
          <table className="content-table">
            <thead><tr><th>#</th><th>상품</th><th>국가</th><th>{cfg.vendorLabel}</th><th>기간</th><th>데이터</th><th>네트워크</th><th className="is-num">가격</th><th className="is-num">1일당</th></tr></thead>
            <tbody>
              {top10.length ? top10.map((r, i) => (
                <tr key={r.key}>
                  <td><span className="rr-rank__no" style={i < 3 ? { background: 'var(--accent-soft)', color: 'var(--wds-blue)' } : undefined}>{i + 1}</span></td>
                  <td><div className="rr-title rr-clamp">{r.url ? <a className="rr-link" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}</div></td>
                  <td className="nw"><Name c={countryColor(r.country)}>{cn(r.country)}</Name></td>
                  <td className="nw"><span className="rr-ellipsis" style={{ display: 'inline-block', maxWidth: 160 }}>{r.vendor}</span></td>
                  <td className="nw">{r.days}일</td><td className="nw">{dataLabel(r)}</td><td><NetTag n={r.net} /></td>
                  <td className="is-num">{cur$(r.price)}</td>
                  <td className="is-num"><span className="rr-ubar"><i style={{ '--w': `${r.unit! / topMax * 100}%`, '--c': countryColor(r.country) } as CSSProperties} /><b>{won(r.unit)}</b></span></td>
                </tr>
              )) : <tr><td colSpan={9}><Empty /></td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card eyebrow="Detail" title={`상세 상품 (${fmt(sorted.length)}개)`} sub="현재 필터가 모두 적용된 전체 목록입니다."
        actions={<div className="rr-table-tools">
          <select className="rr-select" aria-label="정렬" value={F.sort} onChange={(e) => setF((f) => ({ ...f, sort: e.target.value }))}>
            {sorts.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <button type="button" className="wds-btn wds-btn--primary wds-btn--sm" onClick={exportCsv} disabled={!sorted.length}>CSV 다운로드</button>
        </div>}>
        <div className="overflow-x-auto">
          <table className="content-table market-table">
            <thead><tr><th>국가</th>{cfg.vendorBy === 'site' && <th>플랫폼</th>}<th>상품</th><th className="is-num">{cfg.currency}</th><th className="is-num">KRW</th><th className="is-num">1일당</th><th>기간</th><th>데이터</th><th>네트워크</th><th>망</th><th>통신사</th><th>리뷰·판매</th></tr></thead>
            <tbody>
              {sorted.slice((pg - 1) * PAGE, pg * PAGE).map((r) => (
                <tr key={r.key}>
                  <td className="nw"><Name c={countryColor(r.country)}>{cn(r.country)}</Name></td>
                  {cfg.vendorBy === 'site' && <td className="nw"><Name c={siteStyle(r.site).c}>{cfg.sites[r.site]?.n}</Name></td>}
                  <td><div className="rr-title rr-clamp">{r.url ? <a className="rr-link" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}</div><div className="rr-sub">{r.seller ?? '-'}</div></td>
                  <td className="is-num">{cur$(r.price)}</td><td className="is-num">{won(r.priceKrw)}</td><td className="is-num">{won(r.unit)}</td>
                  <td className="nw">{r.days ? `${r.days}일` : '-'}{r.activation && <div className="rr-sub">활성화 {r.activation}</div>}</td>
                  <td className="nw">{dataLabel(r)}<SpecBadges r={r} /></td><td><NetTag n={r.net} /></td>
                  <td><span className={`rr-gen${r.gen === '5g_capable' ? ' g5' : ''}`}>{GEN_LABEL[r.gen]}</span></td>
                  <td className="nw">{carrierText(r) || <span className="rr-sub">미표시</span>}</td>
                  <td className="nw rr-sub">{[r.reviewCount != null ? `리뷰 ${fmt(r.reviewCount)}` : '리뷰 -', r.monthlySold ? `월 ${fmt(r.monthlySold)}+` : '', r.isBestseller ? '베스트셀러' : '', r.bestsellerRank && market === 'us' ? `SIM 순위 #${fmt(r.bestsellerRank)}` : '', r.sellerBadge ?? '', r.searchPosition ? `검색 ${r.searchPosition}위` : ''].filter(Boolean).join(' · ')}</td>
                </tr>
              ))}
              {!sorted.length && <tr><td colSpan={12}>{loading ? <Skeleton h={120} /> : <Empty>조건에 맞는 상품이 없습니다.</Empty>}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pagination-bar"><span className="muted-label">{pg} / {pages} 페이지</span><Pager page={pg} pages={pages} onPage={setPage} /></div>
      </Card>

      <HelpModal open={help} onClose={() => setHelp(false)} title={`${title} 도움말`}>
        <h3>필터</h3><p>상단 필터바는 모든 섹션에 공통 적용됩니다. 국가·{cfg.vendorLabel}·사용기간은 여러 개를 동시에 선택할 수 있고, 적용된 필터 칩의 ×로 하나씩 해제합니다. 국가 카드나 히트맵 셀을 눌러도 필터가 적용됩니다.</p>
        {cfg.heroMode === 'per' && <><h3>기간권 최저가</h3><p>최저가 KPI는 같은 기간권(예: 3일권)끼리 총액(KRW)을 비교합니다. 기간 필터를 선택하지 않으면 3일권, 하나 이상 선택하면 가장 짧은 선택 기간 기준입니다. 7일권은 6~7일, 8일+는 8일 이상 상품을 묶습니다.</p></>}
        <h3>1일당 가격</h3><p>{cfg.currency} 가격을 실시간 환율(Frankfurter, ECB 기준)로 KRW 환산한 뒤 사용기간(일)으로 나눈 값입니다. 사용기간을 알 수 없는 상품은 1일당 비교에서 제외됩니다. 환율 조회에 실패하면 최근 성공 환율 캐시(최대 7일)를 쓰고, 캐시도 없으면 KRW 환산이 비활성화됩니다.</p>
        <h3>제외되는 상품</h3><p>{market === 'jp' ? '일본 국내 통신사 가입 패키지(UQ mobile 등)나 SIM과 무관한 상품, 검색 국가와 다른 목적지 상품은 숨깁니다. “이상치 제외”는 ¥100 미만의 비정상 가격을 숨기는 토글입니다(상세 필터).' : '미국 현지 통신사 플랜(T-Mobile·Jethro Mobile·“USA eSIM” 등), eSIM 어댑터·리더·물리 eSIM 카드, IoT·트래커·카메라용 SIM, SIM과 무관한 상품, 제목이 없는 행은 숨깁니다. 여러 나라를 함께 안내하는 다국가 플랜은 제외하지 않습니다.'}</p>
        {cfg.vendorBy === 'seller' && <><h3>셀러 경쟁력</h3><p>Amazon US는 플랫폼이 하나라 셀러 기준으로 비교합니다. 국가 × 기간권 칸마다 1일당 가격이 가장 낮은 셀러가 “최저가 보유”로 집계됩니다. 같은 사업자가 분명한 다른 스토어명만 합칩니다. 옵션이 여러 개인 상품은 옵션별 가격을 비교에 쓰되, 상품 수와 점유율은 상품 1개로 셉니다.</p></>}
        <h3>시점별 변경 상품</h3><p>“비교 기준”에서 이전 수집 시점을 고르면 같은 국가·{cfg.vendorBy === 'site' ? '플랫폼' : '사이트'} 시리즈에서 가격이 달라졌거나({cfg.currency} 기준), 검색 결과에 새로 나타났거나(신규 노출) 사라진(노출 종료) 상품을 보여줍니다. ‘노출 종료’는 판매 종료가 아니라 수집 범위 밖으로 밀린 경우도 포함합니다.</p>
        <h3>가격 추이</h3><p>수집 시점별 상품 중앙가({cfg.currency})입니다. 표본이 {cfg.minTrendN}개 미만인 수집분은 제외합니다.</p>
        <h3>주요 용어</h3>
        <dl>
          <dt><code>usage_validity</code></dt><dd>실제 사용 가능 기간</dd>
          <dt><code>activation_validity</code></dt><dd>구매 후 개통해야 하는 기한</dd>
          <dt><code>network_type</code></dt><dd>local / roaming / unknown. 현지 회선·현지 번호·로밍 문구로 분류합니다.</dd>
          <dt><code>network_generation</code></dt><dd>5G 지원 / LTE·4G 전용 / 미확인</dd>
          <dt><code>monthly_sold_count</code></dt><dd>Amazon 최근 1개월 판매량 신호(공개된 경우만)</dd>
          {market === 'jp' ? <><dt><code>seller_badge</code></dt><dd>Qoo10 셀러 등급(Power / Good / General seller)</dd></> : <><dt><code>bestseller_rank</code></dt><dd>Cell Phone SIM Cards 카테고리 판매 순위</dd></>}
        </dl>
      </HelpModal>
    </Page>
  );
}

/** Small badges next to the data label: phone number, multi-country, unresolved option price. */
function SpecBadges({ r }: { r: Listing }) {
  const b: [string, string, string][] = [];
  if (r.phone) b.push(['blue', '번호', '현지 전화번호 포함']);
  if (r.scope && r.scope !== 'single') b.push(['gray', r.scope === 'global' ? '글로벌' : '다국가', '여러 나라에서 쓰는 플랜 (가격 비교에서 기본 제외)']);
  if (r.priceBasis === 'unresolved') b.push(['red', '옵션가?', '한 페이지에 여러 일수·용량 옵션이 있어 표시 가격과 기간이 맞는지 확인되지 않음 (최저가 계산에서 제외)']);
  if (r.afterCap) b.push(['gray', `이후 ${r.afterCap}`, '제공량 소진 후 속도']);
  return b.length ? <div className="rr-sub">{b.map(([c, l, t]) => <span key={l} className={`wds-badge wds-badge--${c}`} title={t} style={{ marginRight: 4 }}>{l}</span>)}</div> : null;
}
