// 방한 외국인 입국 통계 (Inbound). Feature parity with kresident: 단기/장기, 7 charts, detail table + Excel.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ActiveFilters, Card, Chip, Empty, FilterGroup, HelpModal, Insight, KpiCard, MultiSelect, Notice, Pager, Popover, Skeleton, ToggleGroup, useAsync, type Tag } from '../components/ui.tsx';
import { AreaTrend, axisKo, Donut, Heatmap } from '../components/charts.tsx';
import { Page } from '../components/Shell.tsx';
import { DATASETS, loadArrivals, modesOf, monthlyTotalsOf, rowSnapshot, type ArrivalRow, type DatasetKey } from '../data/arrivals.ts';
import { SOURCES } from '../data/sources.ts';
import { fmt, fmtDateTime, pct, period } from '../lib/format.ts';
import { downloadXls } from '../lib/download.ts';

const PAGE = 20;
const CONTINENT: Record<string, string> = { 아시아: 'var(--s1)', 유럽: 'var(--s3)', 북아메리카: 'var(--s2)', 남아메리카: 'var(--s5)', 오세아니아: 'var(--s4)', 아프리카: 'var(--s6)' };
const continentColor = (n: string | null) => CONTINENT[String(n ?? '').replace(/주$/, '')] ?? 'var(--s8)';

export default function Arrivals() {
  const [params, setParams] = useSearchParams();
  const ds: DatasetKey = params.get('ds') === 'long' ? 'long' : 'short';
  const cfg = DATASETS[ds];
  const data = useAsync(() => loadArrivals(ds), [ds]);
  const D = data.data;
  const modes = modesOf(ds, D);
  const partition = modes.filter((m) => m.key !== 'all');

  const [sel, setSel] = useState<{ modes: Set<string>; countries: Set<string>; years: Set<string>; months: Record<string, Set<string>> }>({ modes: new Set(), countries: new Set(), years: new Set(), months: {} });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [help, setHelp] = useState(false);
  const reset = () => { setSel({ modes: new Set(), countries: new Set(), years: new Set(), months: {} }); setQ(''); setPage(1); };
  const switchDs = (k: DatasetKey) => { reset(); setParams(k === 'long' ? { ds: 'long' } : {}, { replace: true }); };
  const upd = (p: Partial<typeof sel>) => { setSel((s) => ({ ...s, ...p })); setPage(1); };

  const active = partition.filter((m) => sel.modes.has(m.key));
  const activeModes = active.length ? active : modes.filter((m) => m.key === 'all').slice(0, 1);
  const modeLabel = activeModes.map((m) => m.label).join(' + ') || '전체';
  const totals = useMemo(() => (D ? monthlyTotalsOf(D, modes) : new Map()), [D, modes]);
  const yearMonths = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const r of D?.detailTable ?? []) { const y = String(r.year); if (!m.has(y)) m.set(y, []); if (!m.get(y)!.includes(String(r.month))) m.get(y)!.push(String(r.month)); }
    return new Map([...m.entries()].sort((a, b) => +a[0] - +b[0]).map(([y, ms]) => [y, ms.sort((a, b) => +a - +b)]));
  }, [D]);
  const countryOptions = useMemo(() => [...new Set((D?.detailTable ?? []).map((r) => r.normalizedCountryLabel))].sort((a, b) => a.localeCompare(b, 'ko')), [D]);

  const rows = useMemo(() => (D?.detailTable ?? []).filter((r) => {
    if (sel.countries.size && !sel.countries.has(r.normalizedCountryLabel)) return false;
    if (!sel.years.size) return true;
    const y = String(r.year); if (!sel.years.has(y)) return false;
    const ms = sel.months[y]; return !ms?.size || ms.has(String(r.month));
  }), [D, sel]);
  const snap = (r: ArrivalRow) => rowSnapshot(r, activeModes, totals);
  const enriched = useMemo(() => rows.map((r) => ({ r, s: snap(r) })), [rows, activeModes.map((m) => m.key).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  /* aggregations */
  const sumBy = (key: (r: ArrivalRow) => string) => { const m = new Map<string, number>(); for (const { r, s } of enriched) m.set(key(r), (m.get(key(r)) ?? 0) + s.total); return m; };
  const byPeriod = sumBy((r) => r.periodKey);
  const periods = [...byPeriod.keys()].sort();
  const total = enriched.reduce((n, x) => n + x.s.total, 0);
  const last = periods.at(-1), prev = periods.at(-2);
  const mom = prev && byPeriod.get(prev) ? (byPeriod.get(last!)! - byPeriod.get(prev)!) / byPeriod.get(prev)! : null;
  const byCountry = [...sumBy((r) => r.normalizedCountryLabel).entries()].sort((a, b) => b[1] - a[1]);
  const top = byCountry[0];

  const visaRatio = (() => {
    const m = new Map<string, { v: number; t: number }>();
    for (const { r, s } of enriched) { const c = m.get(r.normalizedCountryLabel) ?? { v: 0, t: 0 }; c.v += s.total; c.t += r.totalPopulationCount ?? 0; m.set(r.normalizedCountryLabel, c); }
    return [...m.entries()].map(([name, x]) => ({ name, ratio: x.t > 0 ? x.v / x.t : null, v: x.v })).filter((x) => x.ratio != null && x.v > 0).sort((a, b) => b.ratio! - a.ratio!);
  })();
  const gender = (() => {
    const m = new Map<string, { male: number; female: number }>();
    for (const { r, s } of enriched) { const c = m.get(r.normalizedCountryLabel) ?? { male: 0, female: 0 }; c.male += s.male ?? 0; c.female += s.female ?? 0; m.set(r.normalizedCountryLabel, c); }
    return [...m.entries()].map(([name, x]) => ({ name, ...x, t: x.male + x.female })).filter((x) => x.t > 0).sort((a, b) => b.t - a.t);
  })();
  const recent = periods.slice(-12);
  const top10 = byCountry.slice(0, 10).map(([n]) => n);
  const heat = useMemo(() => { const m = new Map<string, number>(); for (const { r, s } of enriched) if (recent.includes(r.periodKey) && top10.includes(r.normalizedCountryLabel)) m.set(`${r.normalizedCountryLabel}|${r.periodKey}`, (m.get(`${r.normalizedCountryLabel}|${r.periodKey}`) ?? 0) + s.total); return m; }, [enriched, recent.join(), top10.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const continents = [...sumBy((r) => r.continentName ?? '기타').entries()].sort((a, b) => b[1] - a[1]);
  const yoy = (() => {
    if (!last) return { label: '', list: [] as { name: string; cur: number; ch: number }[] };
    const [y, m] = last.split('-'), py = `${+y - 1}-${m}`;
    const cur = new Map<string, number>(), old = new Map<string, number>();
    for (const { r, s } of enriched) { if (r.periodKey === last) cur.set(r.normalizedCountryLabel, (cur.get(r.normalizedCountryLabel) ?? 0) + s.total); if (r.periodKey === py) old.set(r.normalizedCountryLabel, (old.get(r.normalizedCountryLabel) ?? 0) + s.total); }
    const list = [...new Set([...cur.keys(), ...old.keys()])].map((name) => ({ name, cur: cur.get(name) ?? 0, ch: old.get(name) ? ((cur.get(name) ?? 0) - old.get(name)!) / old.get(name)! : NaN }))
      .filter((x) => Number.isFinite(x.ch) && x.cur > 0).sort((a, b) => b.ch - a.ch);
    return { label: `${period(last)} vs ${period(py)}`, list };
  })();

  /* table */
  const tableRows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return enriched.filter(({ r }) => !k || [r.countryName, r.normalizedCountryLabel, r.continentName ?? '', r.periodKey].some((v) => String(v).toLowerCase().includes(k)))
      .sort((a, b) => b.r.periodKey.localeCompare(a.r.periodKey) || a.r.normalizedCountryLabel.localeCompare(b.r.normalizedCountryLabel, 'ko'));
  }, [enriched, q]);
  const pages = Math.max(1, Math.ceil(tableRows.length / PAGE));
  const pg = Math.min(page, pages);
  const exportXls = () => {
    if (!tableRows.length) return;
    const ps = tableRows.map((x) => x.r.periodKey).sort();
    const modePart = active.length ? active.map((m) => m.key).join('-') : 'all';
    downloadXls(`${cfg.exportPrefix}-${modePart}-${ps[0]}-${ps.at(-1)}.xls`, 'Detail Data',
      ['기준월', '대륙', '국가', '입국 구분', cfg.noun, '남성', '여성', '월 비중', cfg.ratioLabel, '원본 게시글', '원본 게시일'],
      tableRows.map(({ r, s }) => [period(r.periodKey), r.continentName ?? '-', r.normalizedCountryLabel, modeLabel, s.total, s.male ?? '', s.female ?? '', s.shareRatio == null ? '' : `${(s.shareRatio * 100).toFixed(2)}%`, s.visaRatio == null ? '' : `${(s.visaRatio * 100).toFixed(2)}%`, r.sourceFile?.articleTitle ?? '', r.sourceFile?.publishedAt ?? '']));
  };

  const setYears = (ys: Set<string>) => upd({ years: ys, months: Object.fromEntries([...ys].map((y) => [y, sel.months[y] ?? new Set<string>()])) });
  const monthCount = [...sel.years].reduce((n, y) => n + (sel.months[y]?.size ?? 0), 0);
  const tags: Tag[] = [
    ...active.map((m) => ({ key: `m${m.key}`, label: m.shortLabel, clear: () => { const s = new Set(sel.modes); s.delete(m.key); upd({ modes: s }); } })),
    ...(sel.countries.size ? [{ key: 'c', label: `국가 ${sel.countries.size}개`, clear: () => upd({ countries: new Set() }) }] : []),
    ...(sel.years.size ? [{ key: 'y', label: `${[...sel.years].sort().join(', ')}년${monthCount ? ` · ${monthCount}개월` : ''}`, clear: () => upd({ years: new Set(), months: {} }) }] : []),
  ];
  const coverage = D ? `${period(D.monthlyTrend[0]?.periodKey)} — ${period(D.monthlyTrend.at(-1)?.periodKey)}` : '-';

  const filters = (
    <>
      <FilterGroup label="데이터셋"><ToggleGroup label="데이터셋" value={ds} onChange={switchDs} options={[['short', '단기'], ['long', '장기']]} /></FilterGroup>
      <span className="wds-filterbar__divider" />
      <FilterGroup label="입국 구분">
        <div className="wds-filterbar__chips" style={{ flexWrap: 'wrap' }}>
          <Chip on={!sel.modes.size} onClick={() => upd({ modes: new Set() })}>전체</Chip>
          {partition.map((m) => <Chip key={m.key} on={sel.modes.has(m.key)} title={m.label} onClick={() => { const s = new Set(sel.modes); s.has(m.key) ? s.delete(m.key) : s.add(m.key); upd({ modes: s }); }}>{m.shortLabel}</Chip>)}
        </div>
      </FilterGroup>
      <span className="wds-filterbar__divider" />
      <FilterGroup label="국가">
        <Popover label="" summary={sel.countries.size ? `${sel.countries.size}개 국가군` : '전체 국가'} active={sel.countries.size > 0}>
          <MultiSelect searchable selected={sel.countries} onChange={(s) => upd({ countries: s })} options={countryOptions.map((c) => ({ value: c, label: c, search: c }))} />
        </Popover>
      </FilterGroup>
      <FilterGroup label="기간">
        <Popover label="" summary={sel.years.size ? `${sel.years.size}개 연도${monthCount ? ` · ${monthCount}개월` : ''}` : '전체 기간'} active={sel.years.size > 0} width={340}>
          <div className="muted-label" style={{ marginBottom: 6 }}>연도</div>
          <div className="rr-chipwrap">{[...yearMonths.keys()].map((y) => <Chip key={y} on={sel.years.has(y)} onClick={() => { const s = new Set(sel.years); s.has(y) ? s.delete(y) : s.add(y); setYears(s); }}>{y}</Chip>)}</div>
          {sel.years.size > 0 && <div className="rr-month-grid" style={{ marginTop: 12 }}>
            {[...sel.years].sort().map((y) => (
              <div key={y}>
                <div className="rr-month-grid__year">{y}년 <button type="button" className="subtle-button subtle-button--compact" onClick={() => upd({ months: { ...sel.months, [y]: new Set() } })}>전체 월</button></div>
                <div className="rr-chipwrap">{(yearMonths.get(y) ?? []).map((m) => <Chip key={m} on={!!sel.months[y]?.has(m)} onClick={() => { const s = new Set(sel.months[y] ?? []); s.has(m) ? s.delete(m) : s.add(m); upd({ months: { ...sel.months, [y]: s } }); }}>{m}월</Chip>)}</div>
              </div>
            ))}
          </div>}
          <div className="rr-popover-foot"><button type="button" className="subtle-button subtle-button--compact" onClick={() => upd({ years: new Set(), months: {} })}>전체 해제</button></div>
        </Popover>
      </FilterGroup>
    </>
  );

  const hbar = (name: string, w: number, meta: string, color = 'var(--s1)') => (
    <div className="rr-hbar" key={name}><span className="rr-hbar__label rr-ellipsis">{name}</span><span className="rr-hbar__track"><i style={{ width: `${w * 100}%`, background: color }} /></span><span className="rr-hbar__meta">{meta}</span></div>
  );

  return (
    <Page crumb="Inbound / Arrivals" title={`방한 외국인 입국 통계 (${cfg.label})`} scope="inbound" filters={filters} legacyUrl={SOURCES.arrivals.legacy + (ds === 'long' ? '#long' : '')} onHelp={() => setHelp(true)}
      actions={<span className="wds-header__badge" title="법무부 출입국 통계월보 원본 파일 수">원본 {fmt(D?.metadata.sourceRecordCount)}개 · {coverage}</span>}>
      <ActiveFilters tags={tags} onReset={reset} result={<>{modeLabel} · 생성 {fmtDateTime(D?.metadata.generatedAt)}</>} />
      {data.error && <Notice>데이터 로드 실패: {data.error}</Notice>}

      <div className="kpi-grid">
        <KpiCard label={`총 ${cfg.noun}`} value={D ? fmt(total) : '…'} color="amber" sub={`선택 기간 ${periods.length}개월 합계`} />
        <KpiCard label="월평균" value={D ? fmt(periods.length ? total / periods.length : 0) : '…'} color="blue" sub={last ? `최근 ${period(last)} · ${fmt(byPeriod.get(last))}명` : undefined} />
        <KpiCard label="전월 대비" value={mom == null ? '-' : `${mom >= 0 ? '+' : ''}${(mom * 100).toFixed(1)}%`} color={mom != null && mom < 0 ? 'red' : 'green'} sub={prev ? `${period(prev)} → ${period(last)}` : '비교 월 없음'}
          trend={mom == null ? undefined : mom >= 0 ? 'up' : 'down'} trendValue={mom == null ? undefined : `${fmt(byPeriod.get(last!)! - byPeriod.get(prev!)!)}명`} />
        <KpiCard label="최다 국가" value={top?.[0] ?? '-'} color="purple" sub={top ? `${fmt(top[1])}명 · ${pct(total ? top[1] / total : 0)}` : '집계 가능한 데이터 없음'} />
      </div>

      <div className="chart-grid">
        <Card eyebrow="Chart 01" title={`${cfg.noun} 월별 추이`} sub={`${modeLabel} · ${sel.countries.size || countryOptions.length}개 국가군`}>
          {data.loading ? <Skeleton h={300} /> : <AreaTrend data={periods.filter((p) => byPeriod.get(p)! > 0).map((p) => ({ p, v: byPeriod.get(p) }))} xKey="p" yKey="v" name={cfg.noun} height={300} xFormat={period} yFormat={axisKo} tipFormat={(v) => `${fmt(v)}명`} color="var(--color-inbound)" />}
          {last && <Insight>최근값 <b>{period(last)} {fmt(byPeriod.get(last))}명</b>{mom != null && <> · 전월 대비 {mom >= 0 ? '+' : ''}{(mom * 100).toFixed(1)}%</>}</Insight>}
        </Card>
        <Card eyebrow="Chart 02" title="대륙별 분포" sub={`총 ${fmt(total)}명`}>
          {data.loading ? <Skeleton h={300} /> : continents.length ? <Donut tipFormat={(v) => `${fmt(v)}명`}
            data={continents.map(([n, v]) => ({ name: n, value: v, fill: continentColor(n), meta: `${fmt(v)}명 · ${pct(total ? v / total : 0)}` }))} /> : <Empty />}
        </Card>
      </div>

      <div className="two-col-grid">
        <Card eyebrow="Chart 03" title={`국가별 ${cfg.ratioLabel}`} sub={`${modeLabel} ÷ 국가별 총 입국자`}>
          {data.loading ? <Skeleton /> : visaRatio.length ? <div className="rr-hbars">{(() => { const mx = Math.max(0.01, ...visaRatio.map((x) => x.ratio!)); return visaRatio.map((x) => hbar(x.name, x.ratio! / mx, pct(x.ratio))); })()}</div> : <Empty />}
        </Card>
        <Card eyebrow="Chart 04" title={`국가별 ${cfg.noun} 비중`} sub={`총 ${fmt(total)}명`}>
          {data.loading ? <Skeleton /> : byCountry.length ? <div className="rr-hbars">{byCountry.map(([n, v]) => hbar(n, v / (byCountry[0][1] || 1), `${fmt(v)}명 · ${pct(total ? v / total : 0)}`))}</div> : <Empty />}
        </Card>
      </div>

      <div className="two-col-grid">
        <Card eyebrow="Chart 05" title="국가별 성별 비중" sub={`${modeLabel} · 남성 / 여성`}
          actions={<div className="rr-legend"><span><span className="rr-swatch" style={{ background: 'var(--s1)' }} />남성</span><span><span className="rr-swatch" style={{ background: 'var(--s2)' }} />여성</span></div>}>
          {data.loading ? <Skeleton /> : gender.length ? <div style={{ display: 'grid', gap: 8 }}>
            {gender.map((g) => (
              <div key={g.name} className="rr-stack-row">
                <span className="rr-ellipsis" style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>{g.name}</span>
                <div className="rr-stack" role="img" aria-label={`${g.name} 남성 ${pct(g.male / g.t)}, 여성 ${pct(g.female / g.t)}`}>
                  <i style={{ width: `${g.male / g.t * 100}%`, background: 'var(--s1)' }}>{g.male / g.t >= 0.12 ? pct(g.male / g.t) : ''}</i>
                  <i style={{ width: `${g.female / g.t * 100}%`, background: 'var(--s2)' }}>{g.female / g.t >= 0.12 ? pct(g.female / g.t) : ''}</i>
                </div>
                <span className="rr-stack-row__v">{fmt(g.t)}명</span>
              </div>
            ))}
          </div> : <Empty />}
        </Card>
        <Card eyebrow="Chart 06" title="전년동월비 (YoY) 순위" sub={yoy.label || '비교할 데이터가 없습니다.'}>
          {data.loading ? <Skeleton /> : yoy.list.length ? <>
            {(() => { const mx = Math.max(0.01, ...yoy.list.map((x) => Math.abs(x.ch))); return yoy.list.map((x, i) => (
              <div key={x.name} className="rr-axis-row rr-axis-row--compact">
                <span className="rr-name"><span className="rr-rank__no" style={i < 3 ? { background: 'var(--accent-soft)', color: 'var(--wds-blue)' } : undefined}>{i + 1}</span><span className="rr-ellipsis">{x.name}</span></span>
                <div className="rr-axis"><i style={{ [x.ch >= 0 ? 'left' : 'right']: '50%', width: `${Math.abs(x.ch) / mx * 50}%`, background: x.ch >= 0 ? 'var(--s3)' : 'var(--error)' }} /></div>
                <span className="rr-axis-v" style={{ color: x.ch >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{x.ch >= 0 ? '+' : ''}{(x.ch * 100).toFixed(1)}%<small>{fmt(x.cur)}명</small></span>
              </div>
            )); })()}
          </> : <Empty>비교할 데이터가 없습니다.</Empty>}
        </Card>
      </div>

      <Card eyebrow="Chart 07" title="국가 × 월 히트맵" sub="최근 12개월 · 상위 10개 국가군 (전체 범위 기준 색상)">
        {data.loading ? <Skeleton /> : recent.length ? <>
          <Heatmap scale="all" rows={top10.map((c) => ({ key: c, label: c }))} cols={recent.map((p) => ({ key: p, label: period(p).slice(2) }))}
            cell={(c, p) => { const v = heat.get(`${c}|${p}`) ?? 0; return { value: v, label: axisKo(v), title: `${c} ${period(p)}: ${fmt(v)}명` }; }} />
          <div className="rr-heat-legend"><span>적음</span><i /><span>많음</span></div>
        </> : <Empty />}
      </Card>

      <Card eyebrow="Detail" title="상세 데이터" sub={`${fmt(tableRows.length)}건 · 현재 필터 적용`}
        actions={<div className="rr-table-tools">
          <input className="rr-input" type="search" placeholder="국가·대륙·기준월 검색" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="상세 데이터 검색" />
          <button type="button" className="wds-btn wds-btn--primary wds-btn--sm" onClick={exportXls} disabled={!tableRows.length}>Excel 다운로드</button>
        </div>}>
        <div className="overflow-x-auto">
          <table className="content-table">
            <thead><tr><th>기준월</th><th>대륙</th><th>국가</th><th className="is-num">{cfg.noun}</th><th className="is-num">남성</th><th className="is-num">여성</th><th className="is-num">월 비중</th></tr></thead>
            <tbody>
              {tableRows.slice((pg - 1) * PAGE, pg * PAGE).map(({ r, s }) => (
                <tr key={`${r.periodKey}|${r.normalizedCountryLabel}`}>
                  <td className="nw">{period(r.periodKey)}</td><td className="nw">{r.continentName ?? '-'}</td><td className="nw">{r.normalizedCountryLabel}</td>
                  <td className="is-num">{fmt(s.total)}</td><td className="is-num">{s.male == null ? '-' : fmt(s.male)}</td><td className="is-num">{s.female == null ? '-' : fmt(s.female)}</td><td className="is-num">{pct(s.shareRatio)}</td>
                </tr>
              ))}
              {!tableRows.length && <tr><td colSpan={7}>{data.loading ? <Skeleton h={120} /> : <Empty>조건에 맞는 데이터가 없습니다.</Empty>}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pagination-bar"><span className="muted-label">{pg} / {pages} 페이지</span><Pager page={pg} pages={pages} onPage={setPage} /></div>
      </Card>

      <HelpModal open={help} onClose={() => setHelp(false)} title="방한 외국인 입국 통계 도움말">
        <h3>무엇을 보여주나요</h3>
        <p>법무부 출입국 통계월보의 외국인 입국자 원본 엑셀을 월별로 읽어 국가별 입국 분포를 정리한 화면입니다. {ds === 'long' ? '장기 체류자격(D1~D10, E1~E10, F1~F6, G1, H1, H2) 입국자 기준입니다.' : '단기 입국자(B1, B2, C1, C3, C4) 기준입니다.'} 상단 필터를 바꾸면 모든 차트와 상세 데이터가 같은 조건으로 갱신됩니다. 데이터셋 토글로 단기/장기를 전환합니다.</p>
        <h3>입국 구분</h3>
        <p>{ds === 'long' ? '전체는 D1~H2 장기 체류자격 합계(원본 ‘기타’ 열 제외)입니다. D2(유학), D4(일반연수), F4(재외동포)는 각각 따로 보며, “D2·D4·F4 제외”는 비전문취업(E9)·결혼이민(F6)·방문동거(F1) 등 나머지 장기 체류자격을 모두 포함합니다.' : '전체는 B1, B2, C1, C3, C4 합계입니다. B1(사증면제), B2(관광통과)는 각각 따로 보고, “B1,B2 제외”는 전체 단기 입국자에서 B1과 B2를 뺀 값입니다.'} 여러 구분을 함께 선택하면 합계로 계산합니다(선택이 없으면 전체).</p>
        <h3>차트</h3>
        <p>시계열은 월별 흐름, 비자 비율은 국가별 총 입국자 중 선택한 구분의 비중, 히트맵은 국가 × 월 교차, 대륙별 분포, 성별 비중, YoY는 가장 최근 월의 전년동월비 증감입니다.</p>
        <h3>업데이트</h3>
        <p>매월 20~31일 매일 07:00(KST)에 새 통계월보를 확인해 자동 반영합니다. 원본 파이프라인은 kresident 저장소에서 그대로 운영됩니다.</p>
      </HelpModal>
    </Page>
  );
}
