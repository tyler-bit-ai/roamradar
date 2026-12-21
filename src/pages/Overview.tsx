// Cross-source summary. Uses only files the four pipelines already publish (no extra backend).
import { Link } from 'react-router-dom';
import { Card, Empty, Insight, KpiCard, Name, Skeleton, useAsync } from '../components/ui.tsx';
import { AreaTrend, axisKo, LineTrend } from '../components/charts.tsx';
import { Page } from '../components/Shell.tsx';
import { loadArrivals } from '../data/arrivals.ts';
import { loadDomIndex, loadDomLatest } from '../data/domestic.ts';
import { buildGroups, marketBase } from '../data/market.ts';
import { getJson, SOURCES } from '../data/sources.ts';
import { fetchFx } from '../lib/fx.ts';
import { daysSince, fmt, fmtDateTime, pct, period, won } from '../lib/format.ts';
import { siteStyle } from '../lib/palette.ts';

type History = Record<string, Record<string, [number, number]>>;

export default function Overview() {
  const arrivals = useAsync(() => loadArrivals('short'), []);
  const jpIdx = useAsync(() => getJson<Record<string, any>>(marketBase('jp') + 'index.json'), []);
  const usIdx = useAsync(() => getJson<Record<string, any>>(marketBase('us') + 'index.json'), []);
  const jpHist = useAsync(() => getJson<History>(marketBase('jp') + 'history.json'), []);
  const usHist = useAsync(() => getJson<History>(marketBase('us') + 'history.json'), []);
  const jpy = useAsync(() => fetchFx('JPY'), []);
  const usd = useAsync(() => fetchFx('USD'), []);
  const domIdx = useAsync(loadDomIndex, []);
  const dom = useAsync(loadDomLatest, []);

  /* arrivals */
  const A = arrivals.data;
  const trend = (A?.monthlyTrend ?? []).map((p) => ({ p: p.periodKey, v: Number(p.shortTermVisitorsTotal ?? 0) })).filter((x) => x.v > 0);
  const last = trend.at(-1), prev = trend.at(-2), yearAgo = last ? trend.find((x) => x.p === `${+last.p.slice(0, 4) - 1}${last.p.slice(4)}`) : undefined;
  const mom = last && prev ? (last.v - prev.v) / prev.v : null;
  const yoy = last && yearAgo ? (last.v - yearAgo.v) / yearAgo.v : null;
  const topCountries = last ? (A?.detailTable ?? []).filter((r) => r.periodKey === last.p).map((r) => ({ name: r.normalizedCountryLabel, v: Number(r.shortTermVisitorsTotal ?? 0) })).sort((a, b) => b.v - a.v).slice(0, 10) : [];

  /* KR-bound eSIM median in JP / US marketplaces (history.json medians x current FX) */
  const series = [
    { key: 'amazon_jp', name: 'Amazon JP', h: jpHist.data?.['amazon_jp|kr'], rate: jpy.data?.rate },
    { key: 'qoo10_jp', name: 'Qoo10 JP', h: jpHist.data?.['qoo10_jp|kr'], rate: jpy.data?.rate },
    { key: 'amazon_us', name: 'Amazon US', h: usHist.data?.['kr'], rate: usd.data?.rate },
  ].filter((s) => s.h && s.rate);
  const dates = [...new Set(series.flatMap((s) => Object.keys(s.h!)))].sort();
  const esimTrend = dates.map((d) => ({ d, ...Object.fromEntries(series.map((s) => [s.key, s.h![d] ? Math.round(s.h![d][0] * s.rate!) : null])) }));
  const latestMed = (s: (typeof series)[number] | undefined) => { if (!s) return null; const k = Object.keys(s.h!).sort().at(-1)!; return { krw: Math.round(s.h![k][0] * s.rate!), local: s.h![k][0], n: s.h![k][1], date: k }; };
  const jpLatest = latestMed(series.find((s) => s.key === 'amazon_jp')), usLatest = latestMed(series.find((s) => s.key === 'amazon_us'));

  /* domestic */
  const D = dom.data;
  const cheapestCountry = D ? [...D.country_summary].sort((a, b) => a.lowest_price_krw - b.lowest_price_krw)[0] : null;

  /* freshness */
  const latestCrawl = (idx: Record<string, any> | null, site: string) => (idx ? buildGroups(idx, site)[0]?.crawledAt ?? null : null);
  const sources = [
    { name: '방한 외국인 입국 (kresident)', dir: 'Inbound', path: '/arrivals', legacy: SOURCES.arrivals.legacy, cadence: '월 1회 (20~31일)', at: A?.metadata.generatedAt ?? null, warnDays: 40, err: arrivals.error },
    { name: '일본 마켓 eSIM', dir: 'Inbound', path: '/market/jp', legacy: SOURCES.jp.legacy, cadence: '격주 월요일', at: latestCrawl(jpIdx.data, 'amazon_jp'), warnDays: 16, err: jpIdx.error },
    { name: '미국 마켓 eSIM', dir: 'Inbound', path: '/market/us', legacy: SOURCES.us.legacy, cadence: '격주 월요일', at: latestCrawl(usIdx.data, 'amazon_us'), warnDays: 16, err: usIdx.error },
    { name: '국내 판매 해외 eSIM', dir: 'Outbound', path: '/domestic', legacy: SOURCES.domestic.legacy, cadence: '매주 월요일', at: domIdx.data?.generated_at ?? null, warnDays: 9, err: domIdx.error },
  ];

  return (
    <Page crumb="Overview" title="통합 요약">
      <div className="kpi-grid">
        <KpiCard label={`최근월 방한 단기 입국자${last ? ` (${period(last.p)})` : ''}`} value={last ? fmt(last.v) : '…'} color="amber"
          sub={yoy != null ? `전년동월 대비 ${yoy >= 0 ? '+' : ''}${(yoy * 100).toFixed(1)}%` : undefined}
          trend={mom == null ? undefined : mom >= 0 ? 'up' : 'down'} trendValue={mom == null ? undefined : `전월 대비 ${mom >= 0 ? '+' : ''}${(mom * 100).toFixed(1)}%`} />
        <KpiCard label="일본 Amazon · 한국행 eSIM 중앙가" value={jpLatest ? won(jpLatest.krw) : '…'} color="red" sub={jpLatest ? `¥${fmt(jpLatest.local)} · 표본 ${jpLatest.n}개 · ${jpLatest.date}` : undefined} />
        <KpiCard label="미국 Amazon · 한국행 eSIM 중앙가" value={usLatest ? won(usLatest.krw) : '…'} color="blue" sub={usLatest ? `$${usLatest.local.toFixed(2)} · 표본 ${usLatest.n}개 · ${usLatest.date}` : undefined} />
        <KpiCard label="국내 판매 해외 eSIM 최저가" value={cheapestCountry ? won(cheapestCountry.lowest_price_krw) : '…'} color="green"
          sub={cheapestCountry ? `${cheapestCountry.country_name_ko} · 옵션 ${fmt(cheapestCountry.option_count)}개 · ${D!.summary.site_count}개 사이트` : undefined} />
      </div>

      <div className="rr-section-label"><span className="rr-dot" style={{ background: 'var(--color-inbound)' }} />Inbound</div>
      <div className="chart-grid">
        <Card eyebrow="Arrivals" title="방한 단기 입국자 월별 추이" sub="B1·B2·C1·C3·C4 합계 · 최근 36개월" actions={<Link className="rr-card-link" to="/arrivals">상세 보기 →</Link>}>
          {arrivals.loading ? <Skeleton h={260} /> : <AreaTrend data={trend.slice(-36)} xKey="p" yKey="v" name="단기 입국자" height={260} xFormat={period} yFormat={axisKo} tipFormat={(v) => `${fmt(v)}명`} color="var(--color-inbound)" />}
        </Card>
        <Card eyebrow="Top countries" title={`국가별 단기 입국자${last ? ` (${period(last.p)})` : ''}`} sub="상위 10개 국가군">
          {arrivals.loading ? <Skeleton /> : topCountries.length ? <div className="rr-hbars">
            {topCountries.map((c) => (
              <div className="rr-hbar" key={c.name}><span className="rr-hbar__label rr-ellipsis">{c.name}</span><span className="rr-hbar__track"><i style={{ width: `${c.v / topCountries[0].v * 100}%`, background: 'var(--color-inbound)' }} /></span><span className="rr-hbar__meta">{fmt(c.v)} · {pct(last ? c.v / last.v : 0)}</span></div>
            ))}
          </div> : <Empty />}
        </Card>
      </div>
      <Card eyebrow="Inbound eSIM" title="해외 마켓의 한국행 eSIM 중앙가 추이 (KRW)" sub="일본·미국 마켓플레이스에서 판매되는 한국(방한)용 eSIM의 수집 시점별 중앙가. 현재 환율로 일괄 환산합니다."
        actions={<><Link className="rr-card-link" to="/market/jp">일본 →</Link><Link className="rr-card-link" to="/market/us">미국 →</Link></>}>
        <div className="rr-legend" style={{ marginBottom: 8 }}>{series.map((s) => <span key={s.key}><span className="rr-swatch" style={{ background: siteStyle(s.key).c }} />{s.name}</span>)}</div>
        {jpHist.loading || usHist.loading || jpy.loading ? <Skeleton h={260} /> : <LineTrend data={esimTrend} xKey="d" height={260} xFormat={(d) => d.slice(2).replace(/-/g, '.')}
          series={series.map((s) => ({ key: s.key, name: s.name, color: siteStyle(s.key).c }))} yFormat={(v) => fmt(v)} tipFormat={won} />}
        <Insight>{series.length ? '중앙가는 각 수집분의 전체 한국행 상품(기간·용량 무관) 기준이라 상품 구성 변화에 영향을 받습니다. 기간권별 비교는 각 마켓 페이지의 히트맵을 보세요.' : null}</Insight>
      </Card>

      <div className="rr-section-label"><span className="rr-dot" style={{ background: 'var(--color-outbound)' }} />Outbound</div>
      <Card eyebrow="Domestic eSIM" title="국내 판매 해외 eSIM 국가별 최저가" sub={D ? `수집 ${fmtDateTime(D.summary.last_collected_at)} · 전체 ${fmt(D.summary.record_count)}개 옵션` : undefined}
        actions={<Link className="rr-card-link" to="/domestic">상세 보기 →</Link>}>
        {dom.loading ? <Skeleton h={90} /> : D ? (
          <div className="rr-ccards">
            {D.country_summary.map((c) => (
              <Link key={c.country_code} to="/domestic" className="rr-ccard">
                <div className="rr-ccard__row"><span>{c.country_name_ko} <span className="muted-label">{c.country_code}</span></span></div>
                <div className="rr-ccard__px">{won(c.lowest_price_krw)}<small>최저</small></div>
                <div className="rr-ccard__sub"><span>옵션 {fmt(c.option_count)}개</span><span>{c.site_count}개 사이트</span></div>
              </Link>
            ))}
          </div>
        ) : <Empty>{dom.error}</Empty>}
      </Card>

      <Card eyebrow="Data sources" title="데이터 수집 현황" sub="각 수집 파이프라인은 기존 저장소에서 그대로 운영되며, RoamRadar는 공개된 결과 파일만 읽습니다.">
        <div className="overflow-x-auto">
          <table className="content-table rr-source-table">
            <thead><tr><th>소스</th><th>방향</th><th>수집 주기</th><th>최근 수집</th><th>상태</th><th /></tr></thead>
            <tbody>
              {sources.map((s) => {
                const age = daysSince(s.at);
                const st = s.err ? ['is-err', '로드 실패'] : age == null ? ['is-warn', '확인 중'] : age > s.warnDays ? ['is-warn', `${Math.floor(age)}일 경과`] : ['', '정상'];
                return (
                  <tr key={s.path}>
                    <td><Link className="rr-link" to={s.path}>{s.name}</Link></td>
                    <td><span className={`scope-badge scope-badge--${s.dir.toLowerCase()}`}><span className="scope-badge__dot" />{s.dir}</span></td>
                    <td className="nw">{s.cadence}</td>
                    <td className="nw">{fmtDateTime(s.at)}</td>
                    <td><span className={`rr-status ${st[0]}`}><i />{st[1]}</span></td>
                    <td className="nw"><a className="action-link" href={s.legacy} target="_blank" rel="noopener noreferrer">원본 ↗</a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="section-copy" style={{ textAlign: 'center' }}><Name c="var(--s8)">RoamRadar · 로밍팀</Name></p>
    </Page>
  );
}
