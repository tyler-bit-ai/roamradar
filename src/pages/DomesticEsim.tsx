// 국내 판매 해외 eSIM (Outbound). Feature parity with eSIMPriceCollectorDomestic dashboard.
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ActiveFilters, Card, Chip, Delta, Empty, FilterGroup, HelpModal, Insight, KpiCard, MultiSelect, Name, NetTag, Notice, Pager, Popover, Skeleton, ToggleGroup, useAsync, type Tag } from '../components/ui.tsx';
import { Heatmap, LineTrend } from '../components/charts.tsx';
import { Page } from '../components/Shell.tsx';
import { diffKey, dominantLabel, HEATMAP_DAYS, KIND_LABEL, kindOf, loadDomIndex, loadDomSnapshot, QUICK_DAYS, totalGb, TREND_DAYS, unitPrice, type DataKind, type DomPayload, type DomRow, type DomSnapshot } from '../data/domestic.ts';
import { SOURCES } from '../data/sources.ts';
import { fmt, fmtDateTime, minBy, won } from '../lib/format.ts';
import { siteStyle } from '../lib/palette.ts';
import { downloadCsv } from '../lib/download.ts';

const PAGE = 20;
interface Filters { country: string; sites: Set<string>; days: string; kind: 'all' | DataKind; quota: string; network: string; sort: string }
const SORTS: [string, string][] = [['price', '최저가 낮은순'], ['days', '사용일수 낮은순'], ['unit_price', '가성비순 (₩/GB)'], ['site', '사이트명 순']];
const KINDS: DataKind[] = ['daily', 'total', 'unlimited_throttled', 'unlimited_full', 'unlimited'];
const minRow = (rows: DomRow[]) => minBy(rows, (r) => r.lowest_price_krw);

export default function DomesticEsim() {
  const index = useAsync(loadDomIndex, []);
  const snaps = useMemo(() => [...(index.data?.snapshots ?? [])].sort((a, b) => b.collected_at.localeCompare(a.collected_at)), [index.data]);
  const [primaryId, setPrimaryId] = useState('');
  const [compareId, setCompareId] = useState('');
  const primary = snaps.find((s) => s.run_id === (primaryId || index.data?.latest_run_id)) ?? snaps[0] ?? null;
  const compare = snaps.find((s) => s.run_id === compareId) ?? null;
  const I = index.data;
  const direct = I?.mode === 'direct';
  const payload = useAsync(() => (primary && I ? loadDomSnapshot(I, primary) : Promise.resolve(null)), [primary?.run_id, I]);
  const comparePayload = useAsync(() => (compare && I ? loadDomSnapshot(I, compare) : Promise.resolve(null)), [compare?.run_id, I]);

  // All snapshots in the background for the trend chart and "vs previous" deltas (same as legacy).
  const [history, setHistory] = useState<{ snap: DomSnapshot; payload: DomPayload }[]>([]);
  useEffect(() => {
    if (!snaps.length || !I) return;
    let alive = true;
    Promise.allSettled(snaps.map((s) => loadDomSnapshot(I, s))).then((res) => {
      if (!alive) return;
      setHistory(snaps.flatMap((snap, i) => (res[i].status === 'fulfilled' ? [{ snap, payload: (res[i] as PromiseFulfilledResult<DomPayload>).value }] : []))
        .sort((a, b) => a.snap.collected_at.localeCompare(b.snap.collected_at)));
    });
    return () => { alive = false; };
  }, [snaps, I]);

  const P = payload.data;
  const allSites = P?.filters.sites ?? [];
  const countries = P?.filters.countries ?? [];
  const siteLabel = useMemo(() => new Map((P?.comparison_rows ?? []).map((r) => [r.site, r.site_label])), [P]);
  const sl = (s: string) => siteLabel.get(s) ?? s;
  const cname = (c: string) => countries.find(([k]) => k === c)?.[1] ?? c;

  const F0 = (): Filters => ({ country: 'all', sites: new Set(), days: 'all', kind: 'all', quota: 'all', network: 'all', sort: 'price' });
  const [F, setF] = useState<Filters>(F0);
  const [page, setPage] = useState(1);
  const [help, setHelp] = useState(false);
  const upd = (p: Partial<Filters>) => { setF((f) => ({ ...f, ...p })); setPage(1); };

  const matches = (r: DomRow, { country = true, days = true, quota = true } = {}) =>
    (!country || F.country === 'all' || r.country_code === F.country) && (!F.sites.size || F.sites.has(r.site))
    && (!days || F.days === 'all' || String(r.days) === F.days) && (!quota || F.quota === 'all' || r.data_quota_label === F.quota)
    && (F.kind === 'all' || kindOf(r) === F.kind) && (F.network === 'all' || r.network_type === F.network);
  const sortRows = (rows: DomRow[]) => {
    const s = [...rows];
    if (F.sort === 'days') s.sort((a, b) => a.days - b.days || (a.lowest_price_krw ?? 0) - (b.lowest_price_krw ?? 0));
    else if (F.sort === 'site') s.sort((a, b) => a.site.localeCompare(b.site) || a.days - b.days);
    else if (F.sort === 'unit_price') s.sort((a, b) => (unitPrice(a) ?? Infinity) - (unitPrice(b) ?? Infinity));
    else s.sort((a, b) => (a.lowest_price_krw ?? Infinity) - (b.lowest_price_krw ?? Infinity) || a.days - b.days);
    return s;
  };
  const rows = useMemo(() => sortRows((P?.comparison_rows ?? []).filter((r) => matches(r))), [P, F]); // eslint-disable-line react-hooks/exhaustive-deps
  const optionSum = (rs: DomRow[]) => rs.reduce((n, r) => n + (r.option_count ?? 1), 0);
  // Prices are compared within one data condition ("매일 1GB", "총 5GB", "완전 무제한" ...): the quota filter's,
  // else the condition with the widest country x day coverage. Legacy payloads keep the old mixed behaviour.
  const cmpLabel = F.quota !== 'all' ? F.quota : direct ? dominantLabel((P?.comparison_rows ?? []).filter((r) => matches(r, { country: false, days: false, quota: false }))) : null;
  const sameCond = (r: DomRow) => !cmpLabel || r.data_quota_label === cmpLabel;
  const cmpNote = cmpLabel ? `${cmpLabel} 조건끼리 비교${F.quota === 'all' ? ' (가장 많이 겹치는 조건 자동 선택, 용량 필터로 변경)' : ''}` : '';
  const stale = (I?.series ?? []).filter((x) => x.status === 'stale');

  /* ── deltas vs previous snapshot ── */
  const prevPayload = (() => { const i = history.findIndex((h) => h.snap.run_id === primary?.run_id); return i > 0 ? history[i - 1].payload : null; })();
  const deltaPct = (country: string | null) => {
    if (!prevPayload || !P) return null;
    const pick = (p: DomPayload) => minRow(p.comparison_rows.filter((r) => sameCond(r) && (country ? matches(r, { country: false }) && r.country_code === country : matches(r))));
    const a = pick(P), b = pick(prevPayload);
    return a && b ? ((a.lowest_price_krw! - b.lowest_price_krw!) / b.lowest_price_krw!) * 100 : null;
  };
  const best = minRow(rows.filter(sameCond));

  /* ── trend ── */
  const [trendCountry, setTrendCountry] = useState('');
  const tc = trendCountry || (F.country !== 'all' ? F.country : countries[0]?.[0] ?? '');
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const trendSeries = allSites.filter((s) => history.some((h) => minRow(h.payload.comparison_rows.filter((r) => r.country_code === tc && r.site === s && r.days === TREND_DAYS && sameCond(r)))));
  const trendData = history.map((h) => ({
    t: h.snap.collected_at,
    ...Object.fromEntries(trendSeries.filter((s) => !hidden.has(s)).map((s) => [s, minRow(h.payload.comparison_rows.filter((r) => r.country_code === tc && r.site === s && r.days === TREND_DAYS && sameCond(r)))?.lowest_price_krw ?? null])),
  }));
  const lastBy = trendSeries.filter((s) => !hidden.has(s)).map((s) => {
    const pts = trendData.map((d) => (d as Record<string, unknown>)[s] as number | null).filter((v): v is number => v != null);
    return { s, first: pts[0], last: pts.at(-1) };
  }).filter((x) => x.last != null);
  const cheapest = [...lastBy].sort((a, b) => a.last! - b.last!)[0];
  const drop = [...lastBy].map((x) => ({ ...x, p: (x.last! - x.first!) / x.first! })).sort((a, b) => a.p - b.p)[0];

  /* ── heatmap + vendors ── */
  const heatBase = (P?.comparison_rows ?? []).filter((r) => matches(r, { country: false, days: false }) && sameCond(r));
  const cells = new Map<string, DomRow | null>();
  for (const d of HEATMAP_DAYS) for (const [c] of countries) cells.set(`${c}|${d}`, minRow(heatBase.filter((r) => r.country_code === c && r.days === d)));
  const colMin = Object.fromEntries(HEATMAP_DAYS.map((d) => [d, Math.min(...countries.map(([c]) => cells.get(`${c}|${d}`)?.lowest_price_krw ?? Infinity))]));
  const wins: Record<string, number> = {};
  let totalCells = 0;
  for (const r of cells.values()) if (r) { wins[r.site] = (wins[r.site] ?? 0) + 1; totalCells++; }
  const vendors = (F.sites.size ? allSites.filter((s) => F.sites.has(s)) : allSites).map((site) => {
    const own = rows.filter((r) => r.site === site && sameCond(r));
    const st = I?.series.find((x) => x.site === site);
    return { site, min: minRow(own), options: optionSum(rows.filter((r) => r.site === site)), wins: wins[site] ?? 0, at: st?.collected_at ?? null, stale: st?.status === 'stale' };
  }).sort((a, b) => (a.min?.lowest_price_krw ?? Infinity) - (b.min?.lowest_price_krw ?? Infinity));

  /* ── Local vs Roaming ── */
  const premRows = (P?.network_premium_summary ?? []).filter((r) => (!F.sites.size || F.sites.has(r.site)) && (F.days === 'all' || String(r.days) === F.days)
    && (F.quota === 'all' || r.data_quota_label === F.quota) && r.local_price_krw > 0 && r.roaming_price_krw > 0);
  const prem = countries.map(([code, name]) => {
    const rs = premRows.filter((r) => r.country_code === code);
    if (!rs.length) return { code, name, pct: null as number | null, n: 0 };
    const avg = (k: 'local_price_krw' | 'roaming_price_krw') => rs.reduce((n, r) => n + r[k], 0) / rs.length;
    return { code, name, pct: (avg('roaming_price_krw') / avg('local_price_krw') - 1) * 100, n: rs.length };
  });
  const premValid = prem.filter((p) => p.pct != null);

  /* ── snapshot diff ── */
  const changed = useMemo(() => {
    if (!comparePayload.data) return null;
    const a = new Map(rows.map((r) => [diffKey(r), r]));
    const b = new Map(comparePayload.data.comparison_rows.filter((r) => matches(r)).map((r) => [diffKey(r), r]));
    return [...new Set([...a.keys(), ...b.keys()])].flatMap((k) => {
      const p = a.get(k) ?? null, c = b.get(k) ?? null;
      const ch = !p || !c || p.lowest_price_krw == null || c.lowest_price_krw == null || p.lowest_price_krw !== c.lowest_price_krw;
      return ch ? [{ row: (p ?? c)!, p, c }] : [];
    }).sort((x, y) => (x.row.lowest_price_krw ?? Infinity) - (y.row.lowest_price_krw ?? Infinity) || x.row.days - y.row.days);
  }, [comparePayload.data, rows]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── tables ── */
  const valued = rows.map((r) => ({ r, u: unitPrice(r) })).filter((x) => x.u != null).sort((a, b) => a.u! - b.u!).slice(0, 10);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const pg = Math.min(page, pages);
  const exportCsv = () => downloadCsv(`${P?.summary.run_id ?? 'domestic'}-comparison.csv`,
    ['국가', '국가코드', '사이트', '사이트ID', '일수', '데이터', '망유형', '최저가KRW', '옵션수', '대표옵션', '수집시각', '원본URL'],
    rows.map((r) => [r.country_name_ko, r.country_code, r.site_label, r.site, r.days, r.data_quota_label ?? '', r.network_type, r.lowest_price_krw ?? '', r.option_count, r.sample_option_name ?? '', fmtDateTime(r.last_collected_at), r.source_url]));

  const tags: Tag[] = [
    ...(F.country !== 'all' ? [{ key: 'c', label: `국가 · ${cname(F.country)}`, clear: () => upd({ country: 'all' }) }] : []),
    ...(F.sites.size ? [{ key: 's', label: `사이트 · ${F.sites.size}/${allSites.length}`, clear: () => upd({ sites: new Set() }) }] : []),
    ...(F.days !== 'all' ? [{ key: 'd', label: `일수 · ${F.days}일`, clear: () => upd({ days: 'all' }) }] : []),
    ...(F.kind !== 'all' ? [{ key: 'k', label: `유형 · ${KIND_LABEL[F.kind]}`, clear: () => upd({ kind: 'all' }) }] : []),
    ...(F.quota !== 'all' ? [{ key: 'q', label: `용량 · ${F.quota}`, clear: () => upd({ quota: 'all' }) }] : []),
    ...(F.network !== 'all' ? [{ key: 'n', label: `네트워크 · ${F.network}`, clear: () => upd({ network: 'all' }) }] : []),
  ];
  const countryCounts = (c: string) => optionSum((P?.comparison_rows ?? []).filter((r) => matches(r, { country: false }) && r.country_code === c));
  const loading = index.loading || payload.loading;
  const err = index.error || payload.error;

  const filters = (
    <>
      <FilterGroup label="국가">
        <ToggleGroup label="국가" value={F.country} onChange={(v) => { upd({ country: v }); if (v !== 'all') setTrendCountry(v); }}
          options={[['all', '전체'], ...countries.map(([c, n]) => [c, n] as [string, string])]} />
      </FilterGroup>
      <FilterGroup label="사이트">
        <Popover label="" summary={F.sites.size ? `${F.sites.size}개 사이트` : '전체 사이트'} active={F.sites.size > 0}>
          <MultiSelect selected={F.sites} onChange={(s) => upd({ sites: s })}
            options={allSites.map((s) => ({ value: s, label: sl(s), color: siteStyle(s).c, count: optionSum((P?.comparison_rows ?? []).filter((r) => r.site === s && (F.country === 'all' || r.country_code === F.country))) }))} />
        </Popover>
      </FilterGroup>
      <span className="wds-filterbar__divider" />
      <FilterGroup label="사용 일수">
        <div className="wds-filterbar__chips" style={{ flexWrap: 'wrap' }}>
          {['all', ...QUICK_DAYS.map(String)].map((d) => <Chip key={d} on={F.days === d} onClick={() => upd({ days: d })}>{d === 'all' ? '전체' : `${d}일`}</Chip>)}
        </div>
      </FilterGroup>
      <span className="wds-filterbar__divider" />
      <FilterGroup label="네트워크"><ToggleGroup label="네트워크" value={F.network} onChange={(v) => upd({ network: v })} options={[['all', '전체'], ...(P?.filters.network_types ?? []).map((t) => [t, t[0].toUpperCase() + t.slice(1)] as [string, string])]} /></FilterGroup>
      {direct && <FilterGroup label="데이터 유형">
        <select className="rr-select" aria-label="데이터 유형" value={F.kind} onChange={(e) => upd({ kind: e.target.value as Filters['kind'], quota: 'all' })}>
          <option value="all">전체</option>{KINDS.filter((k) => (P?.comparison_rows ?? []).some((r) => kindOf(r) === k)).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </FilterGroup>}
      <FilterGroup label="용량">
        <select className="rr-select" aria-label="용량" value={F.quota} onChange={(e) => upd({ quota: e.target.value })}>
          <option value="all">{direct ? '자동 (비교 조건)' : '전체'}</option>{(P?.filters.data_quota_labels ?? []).filter((q) => F.kind === 'all' || (P?.comparison_rows ?? []).some((r) => r.data_quota_label === q && kindOf(r) === F.kind)).map((q) => <option key={q} value={q}>{q}</option>)}
        </select>
      </FilterGroup>
    </>
  );

  return (
    <Page crumb="Outbound / Domestic eSIM" title="국내 판매 해외 eSIM 가격 비교" scope="outbound" filters={filters} legacyUrl={SOURCES.domestic.legacy} onHelp={() => setHelp(true)}
      actions={<select className="rr-select" aria-label="기준 시점" value={primary?.run_id ?? ''} onChange={(e) => { setPrimaryId(e.target.value); if (e.target.value === compareId) setCompareId(''); }}>
        {snaps.map((s, i) => <option key={s.run_id} value={s.run_id}>{i === 0 ? '최신 · ' : ''}{fmtDateTime(s.collected_at)}</option>)}
      </select>}>
      <ActiveFilters tags={tags} onReset={() => { setF(F0()); setPage(1); }} result={<><b>{fmt(rows.length)}</b>개 비교 행 · 수집 {fmtDateTime(P?.summary.last_collected_at)}</>} />
      {err && <Notice>데이터 로드 실패: {err}</Notice>}
      {stale.length > 0 && <Notice>수집 지연: {stale.map((x) => `${x.site_label ?? x.site} (이번 ${fmt(x.option_count)}개 / 직전 ${fmt(x.previous_count)}개)`).join(', ')}. 이번 수집이 크게 줄어 직전 수집 값을 대신 보여줍니다.</Notice>}

      <div className="kpi-grid">
        <KpiCard label={cmpLabel ? `가장 저렴한 옵션 (${cmpLabel})` : '지금 가장 저렴한 옵션'} value={best ? won(best.lowest_price_krw) : loading ? '…' : '-'} color="blue"
          sub={best ? <>{best.country_name_ko} · {best.days}일 · {best.data_quota_label ?? '용량 정보 없음'} · {best.site_label} · {best.network_type}<br />직전 수집 대비 <Delta pct={deltaPct(null)} /></> : '조건에 맞는 옵션이 없어요'} />
        <KpiCard label="옵션 수" value={fmt(optionSum(rows))} color="amber" sub={`비교 행 ${fmt(rows.length)}개 · 전체 수집 ${fmt(P?.summary.record_count)}건`} />
        <KpiCard label="국가 · 사이트" value={`${new Set(rows.map((r) => r.country_code)).size} · ${new Set(rows.map((r) => r.site)).size}`} color="green" sub={allSites.map(sl).join(' · ')} />
        <KpiCard label="Local vs Roaming 비교" value={`${premValid.filter((p) => p.pct! > 0).length}/${premValid.length}개국`} color="purple" sub="Roaming이 더 비싼 국가 수 (같은 조건 평균)" />
      </div>

      <Card eyebrow="Countries" title={cmpLabel ? `국가별 최저가 · ${cmpLabel}` : '국가별 최저가'} sub={`카드를 누르면 해당 국가로 필터링됩니다. 변동률은 직전 수집 대비 같은 조건 최저가 기준입니다.${cmpNote ? ` ${cmpNote}.` : ''}`}>
        {loading ? <Skeleton h={90} /> : (
          <div className="rr-ccards">
            {countries.map(([code, name]) => {
              const m = minRow((P?.comparison_rows ?? []).filter((r) => matches(r, { country: false }) && sameCond(r) && r.country_code === code));
              return (
                <button key={code} type="button" className={`rr-ccard${F.country !== 'all' && F.country !== code ? ' is-dim' : ''}`} aria-pressed={F.country === code}
                  onClick={() => { upd({ country: F.country === code ? 'all' : code }); setTrendCountry(code); }}>
                  <div className="rr-ccard__row"><span>{name} <span className="muted-label">{code}</span></span><Delta pct={deltaPct(code)} title="직전 수집 대비 최저가 변동" /></div>
                  <div className="rr-ccard__px">{m ? won(m.lowest_price_krw) : '—'}</div>
                  <div className="rr-ccard__sub"><span>{m ? `${m.days}일 · ${m.data_quota_label ?? '-'}` : '조건 없음'}</span><span>{m?.site_label ?? ''}</span></div>
                  <div className="rr-ccard__sub"><span>옵션 {fmt(countryCounts(code))}개</span></div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      <div className="two-col-grid">
        <Card eyebrow="Trend" title={`사이트별 ${TREND_DAYS}일권 최저가 추이${cmpLabel ? ` · ${cmpLabel}` : ''}`} sub="수집 시점마다 사이트별 7일 상품 최저가입니다(같은 데이터 조건). 범례를 눌러 사이트를 켜고 끕니다."
          actions={<ToggleGroup value={tc} onChange={setTrendCountry} options={countries.map(([c, n]) => [c, n] as [string, string])} />}>
          {history.length < 2 ? (history.length ? <Empty>비교할 수집 이력이 부족합니다.</Empty> : <Skeleton h={280} />) : <>
            <div className="rr-legend" style={{ marginBottom: 8 }}>
              {trendSeries.map((s) => (
                <button key={s} type="button" aria-pressed={!hidden.has(s)} onClick={() => { const n = new Set(hidden); n.has(s) ? n.delete(s) : n.add(s); setHidden(n); }}>
                  <svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke={siteStyle(s).c} strokeWidth="2.5" strokeDasharray={siteStyle(s).d} strokeLinecap="round" /></svg>{sl(s)}
                </button>
              ))}
            </div>
            <LineTrend data={trendData} xKey="t" xFormat={(t) => { const d = new Date(t); return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }}
              series={trendSeries.filter((s) => !hidden.has(s)).map((s) => ({ key: s, name: sl(s), color: siteStyle(s).c, dash: siteStyle(s).d }))}
              yFormat={(v) => fmt(v)} tipFormat={won} />
            <Insight>{cheapest ? <>{cname(tc)} {TREND_DAYS}일 기준 최근 수집 최저가는 <b>{sl(cheapest.s)} {won(cheapest.last)}</b>.{drop && drop.p < 0 ? <> 첫 수집 대비 가장 많이 내린 곳은 <b>{sl(drop.s)} ({Math.round(drop.p * 100)}%)</b>입니다.</> : null}</> : null}</Insight>
          </>}
        </Card>
        <Card eyebrow="Value" title="가성비 Top 10 (₩/GB)" sub={direct ? '기간 전체에 받는 고속 데이터 1GB당 가격입니다. 매일 제공형은 일 제공량 × 일수로 계산하고, 무제한 상품은 용량을 알 수 없어 제외합니다.' : '기존 대시보드 데이터는 매일/총량 구분이 없어 가성비를 계산하지 않습니다.'}>
          <div className="overflow-x-auto">
            <table className="content-table market-table content-table--tight">
              <thead><tr><th>#</th><th>국가</th><th>사이트</th><th>일수 · 데이터</th><th>망</th><th className="is-num">최저가</th><th className="is-num">₩/GB</th></tr></thead>
              <tbody>
                {valued.length ? valued.map(({ r, u }, i) => (
                  <tr key={diffKey(r)}>
                    <td><span className="rr-rank__no" style={i < 3 ? { background: 'var(--accent-soft)', color: 'var(--wds-blue)' } : undefined}>{i + 1}</span></td>
                    <td className="nw">{r.country_name_ko}</td><td className="nw"><Name c={siteStyle(r.site).c}>{r.site_label}</Name></td>
                    <td className="nw">{r.days}일 · {r.data_quota_label ?? '-'}<div className="rr-sub">총 {+(totalGb(r) ?? 0).toFixed(1)}GB</div></td><td><NetTag n={r.network_type} /></td>
                    <td className="is-num">{won(r.lowest_price_krw)}</td>
                    <td className="is-num"><span className="rr-ubar"><i style={{ '--w': `${Math.max(8, u! / valued.at(-1)!.u! * 100)}%`, '--c': u! <= valued[0].u! * 1.15 ? 'var(--s3)' : 'var(--s1)' } as CSSProperties} /><b>{fmt(u)}</b></span></td>
                  </tr>
                )) : <tr><td colSpan={7}><Empty>가성비 계산 가능한 데이터가 없습니다.</Empty></td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card eyebrow="Heatmap" title={`국가 × 사용일수 최저가 (총액 KRW)${cmpLabel ? ` · ${cmpLabel}` : ''}`} sub={`열(일수)마다 색을 비교합니다. 초록 테두리는 해당 일수 최저가, 셀을 누르면 국가·일수 필터가 적용됩니다.${cmpNote ? ` ${cmpNote}.` : ''}`}>
        {loading ? <Skeleton /> : <Heatmap rows={countries.map(([c, n]) => ({ key: c, label: <>{n} <span className="muted-label">{c}</span></> }))} cols={HEATMAP_DAYS.map((d) => ({ key: String(d), label: `${d}일` }))}
          cell={(c, d) => {
            const r = cells.get(`${c}|${d}`); if (!r) return null;
            const sel = F.country === c && F.days === d;
            return { value: r.lowest_price_krw, label: won(r.lowest_price_krw), sub: r.site_label, win: r.lowest_price_krw === colMin[+d], sel,
              title: `${cname(c)} ${d}일 ${won(r.lowest_price_krw)} · ${r.site_label} · ${r.data_quota_label ?? '용량 정보 없음'} ${r.network_type}`,
              onClick: () => { upd({ country: c, days: d, sort: 'price' }); setTrendCountry(c); } };
          }} />}
        <div className="rr-heat-legend"><span>저렴</span><i /><span>비쌈</span></div>
      </Card>

      <div className="two-col-grid">
        <Card eyebrow="Competition" title="벤더 경쟁력" sub="히트맵 칸별 최저가 보유 수와 현재 필터 기준 최저가">
          {loading ? <Skeleton /> : vendors.length ? (
            <ol className="rr-rank">
              {vendors.map((v, i) => (
                <li key={v.site}>
                  <span className="rr-rank__no">{i + 1}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="rr-rank__name"><Name c={siteStyle(v.site).c}>{sl(v.site)}</Name></div>
                    <div className="rr-bar"><i style={{ width: `${totalCells ? v.wins / totalCells * 100 : 0}%`, background: siteStyle(v.site).c }} /></div>
                    <div className="rr-rank__sub">최저가 보유 {v.wins}/{totalCells}칸 · 옵션 {fmt(v.options)}개{v.at ? ` · 수집 ${fmtDateTime(v.at)}` : ''}{v.stale ? <span className="wds-badge wds-badge--red" style={{ marginLeft: 6 }}>수집 지연</span> : null}</div>
                  </div>
                  <div className="rr-rank__val">{won(v.min?.lowest_price_krw)}<small>전체 최저가</small></div>
                </li>
              ))}
            </ol>
          ) : <Empty>사이트를 선택하세요.</Empty>}
        </Card>
        <Card eyebrow="Network" title="Local vs Roaming 가격 차이" sub="같은 사이트·일수·용량 조건에서 Roaming 평균가가 Local보다 얼마나 비싼지 (+면 Local 유리)">
          {loading ? <Skeleton /> : <>
            {prem.map((p) => (
              <div key={p.code} className="rr-axis-row">
                <span>{p.name} <span className="muted-label">{p.code}</span></span>
                <div className="rr-axis">{p.pct != null && <i className={p.pct >= 0 ? 'pos' : 'neg'} style={{ [p.pct >= 0 ? 'left' : 'right']: '50%', width: `${Math.min(Math.abs(p.pct), 50)}%` }} />}</div>
                {p.pct == null ? <span className="rr-axis-v na">비교 데이터 없음</span>
                  : <span className={`rr-axis-v ${p.pct >= 0 ? 'pos' : 'neg'}`}>{p.pct >= 0 ? '+' : '−'}{Math.abs(p.pct).toFixed(1)}%<small>{p.pct >= 0 ? 'Local 유리' : 'Roaming 유리'} · {p.n}건</small></span>}
              </div>
            ))}
            <div className="rr-axis-legend"><span /><div><span>◀ Roaming 유리</span><span>Local 유리 ▶</span></div><span /></div>
            <Insight>{premValid.length ? (() => { const big = [...premValid].sort((a, b) => Math.abs(b.pct!) - Math.abs(a.pct!))[0]; return <>{premValid.length}개국 중 <b>{premValid.filter((p) => p.pct! > 0).length}개국</b>에서 Local이 더 저렴합니다. 차이가 가장 큰 곳은 <b>{big.name} ({big.pct! >= 0 ? '+' : '−'}{Math.abs(big.pct!).toFixed(1)}%)</b>입니다.</>; })() : 'Local/Roaming 비교 데이터가 부족합니다.'}</Insight>
          </>}
        </Card>
      </div>

      <Card eyebrow="Changes" title="시점 비교: 달라진 상품" sub={compare && primary ? `${fmtDateTime(compare.collected_at)} → ${fmtDateTime(primary.collected_at)} · 가격 또는 노출 여부가 달라진 조건만 표시 (최대 50건)` : '비교 시점을 고르면 가격 또는 노출 여부가 달라진 조건만 표시합니다.'}
        actions={<select className="rr-select" aria-label="비교 시점" value={compareId} onChange={(e) => setCompareId(e.target.value)}>
          <option value="">비교 시점 선택</option>
          {snaps.filter((s) => s.run_id !== primary?.run_id).map((s) => <option key={s.run_id} value={s.run_id}>{fmtDateTime(s.collected_at)}</option>)}
        </select>}>
        {!compare ? <Empty>비교할 시점을 선택해 주세요.</Empty> : comparePayload.loading || !changed ? <Skeleton h={160} /> : changed.length ? <>
          <div className="muted-label" style={{ marginBottom: 6 }}>{fmt(changed.length)}건</div>
          {changed.slice(0, 50).map(({ row, p, c }) => (
            <div className="rr-diff" key={diffKey(row)}>
              <div style={{ minWidth: 0 }}>
                <div><Name c={siteStyle(row.site).c}>{row.site_label}</Name> <span className="muted-label">{row.country_code}</span></div>
                <div className="rr-diff__meta"><span>{row.country_name_ko}</span><span>{row.days}일</span><span>{row.data_quota_label ?? '-'}</span><span>{row.network_type}</span></div>
              </div>
              <div className="rr-diff__chg">
                {!c ? <><span className="wds-badge wds-badge--green" style={{ marginRight: 6 }}>기준 시점에만 노출</span>{won(p!.lowest_price_krw)}</>
                  : !p ? <><span className="wds-badge wds-badge--gray" style={{ marginRight: 6 }}>비교 시점에만 노출</span><s>{won(c.lowest_price_krw)}</s></>
                  : p.lowest_price_krw == null || c.lowest_price_krw == null ? <span className="wds-badge wds-badge--gray">비교 불가</span>
                  : <><s>{won(c.lowest_price_krw)}</s>{won(p.lowest_price_krw)} <Delta pct={(p.lowest_price_krw - c.lowest_price_krw) / c.lowest_price_krw * 100} /></>}
              </div>
            </div>
          ))}
        </> : <Empty>현재 필터 조건에서 달라진 상품이 없습니다.</Empty>}
      </Card>

      <Card eyebrow="Detail" title={`상세 비교 (${fmt(rows.length)}행)`} sub="국가 × 사이트 × 일수 × 용량 × 망 조건별 최저가입니다."
        actions={<div className="rr-table-tools">
          <select className="rr-select" aria-label="정렬" value={F.sort} onChange={(e) => upd({ sort: e.target.value })}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button type="button" className="wds-btn wds-btn--primary wds-btn--sm" onClick={exportCsv} disabled={!rows.length}>CSV 다운로드</button>
        </div>}>
        <div className="overflow-x-auto">
          <table className="content-table market-table">
            <thead><tr><th>국가</th><th>사이트</th><th className="is-num">일수</th><th>데이터</th><th>망</th><th className="is-num">최저가</th><th className="is-num">옵션</th><th>대표 옵션</th><th>원본</th></tr></thead>
            <tbody>
              {rows.slice((pg - 1) * PAGE, pg * PAGE).map((r) => (
                <tr key={diffKey(r)}>
                  <td className="nw">{r.country_name_ko} <span className="muted-label">{r.country_code}</span></td>
                  <td className="nw"><Name c={siteStyle(r.site).c}>{r.site_label}</Name></td>
                  <td className="is-num">{r.days}일</td><td className="nw">{r.data_quota_label ?? '-'}</td><td><NetTag n={r.network_type} /></td>
                  <td className="is-num">{won(r.lowest_price_krw)}</td><td className="is-num">{fmt(r.option_count)}</td>
                  <td><div className="rr-title rr-clamp rr-sub" style={{ marginTop: 0 }}>{r.sample_option_name ?? '-'}</div></td>
                  <td className="nw"><a className="action-link" href={r.source_url} target="_blank" rel="noopener noreferrer">열기 ↗</a></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={9}>{loading ? <Skeleton h={120} /> : <Empty>선택한 필터에 맞는 결과가 없습니다.</Empty>}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pagination-bar"><span className="muted-label">{pg} / {pages} 페이지</span><Pager page={pg} pages={pages} onPage={setPage} /></div>
      </Card>

      <HelpModal open={help} onClose={() => setHelp(false)} title="국내 판매 해외 eSIM 도움말">
        <h3>무엇을 보여주나요</h3><p>유심사·핀다이렉트·로밍도깨비·말톡·도시락eSIM 5개 국내 사이트가 판매하는 해외용 eSIM(일본·베트남·미국·필리핀·태국·대만·중국·홍콩·싱가포르) 옵션을 매주 수집해, 국가 × 사이트 × 사용일수 × 용량 × 망(Local/Roaming) 조건별 최저가로 비교합니다.</p>
        <h3>필터</h3><p>상단 필터바는 모든 섹션에 공통 적용됩니다. 국가 카드나 히트맵 셀을 눌러도 필터가 적용됩니다.</p>
        <h3>시점</h3><p>우측 상단에서 기준 시점을, “시점 비교” 카드에서 비교 시점을 고릅니다. 국가 카드와 최저가 KPI의 변동률은 직전 수집 시점 대비입니다.</p>
        <h3>Local vs Roaming</h3><p>같은 사이트·일수·용량의 Local/Roaming 가격이 모두 있는 조건만 모아 평균가를 비교합니다. +면 Roaming이 비싸므로 Local이 유리합니다.</p>
        <h3>데이터 조건</h3><p>"매일 2GB"(하루 2GB, 이후 저속)와 "총 2GB"(기간 전체 2GB)는 다른 상품입니다. 최저가·국가 카드·히트맵·추이·벤더 경쟁력은 한 가지 데이터 조건 안에서만 비교하며, 용량 필터를 고르지 않으면 국가·일수 조합이 가장 많이 겹치는 조건을 자동으로 씁니다. "무제한(조건 미표기)"은 판매 페이지에 속도 제한 조건이 없는 무제한 상품입니다.</p>
        <h3>가성비</h3><p>최저가 ÷ 기간 전체 고속 데이터(GB)입니다. 매일 제공형은 일 제공량 × 일수로 계산합니다. 무제한 상품은 용량을 알 수 없어 제외합니다(이전의 "무제한 = 100GB" 가정은 쓰지 않습니다).</p>
        <h3>수집 지연</h3><p>어떤 사이트의 이번 수집 옵션 수가 직전의 절반 아래로 줄면(차단·페이지 변경 등) 그 사이트는 직전 수집 값을 대신 보여주고 "수집 지연"으로 표시합니다.</p>
        <h3>원본 링크</h3><p>“열기 ↗”는 해당 조건을 수집한 판매 페이지입니다. 같은 페이지에 여러 옵션이 있을 수 있습니다.</p>
      </HelpModal>
    </Page>
  );
}
