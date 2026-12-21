// Chart conventions from roamingpulse GlobalOverview: no axis/tick lines, faint dashed grid,
// dark tooltip, 2.5px monotone lines. Colors are CSS variables so light/dark switch without re-render.
import type { CSSProperties, ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Empty } from './ui.tsx';

const tick = { fill: 'var(--chart-tick)', fontSize: 11 };
export const tooltipStyle = {
  contentStyle: { backgroundColor: 'var(--tooltip-bg)', border: '1px solid var(--tooltip-border)', borderRadius: 6, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', color: 'var(--tooltip-fg)', fontSize: 11 },
  itemStyle: { color: 'var(--tooltip-fg)', padding: 0 },
  labelStyle: { color: 'var(--tooltip-fg)', fontWeight: 600, marginBottom: 4 },
};

export interface Series { key: string; name: string; color: string; dash?: string }

/** Multi-series line chart over a shared x key. Missing points stay as gaps. */
export function LineTrend({ data, xKey, series, height = 280, yFormat, tipFormat, xFormat }: {
  data: Record<string, unknown>[]; xKey: string; series: Series[]; height?: number;
  yFormat?: (v: number) => string; tipFormat?: (v: number) => string; xFormat?: (v: string) => string;
}) {
  if (data.length < 2 || !series.length) return <Empty>비교할 수집 이력이 2회 미만입니다.</Empty>;
  return (
    <div className="trend-chart-reveal">
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="4 4" stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey={xKey} tick={tick} axisLine={false} tickLine={false} minTickGap={20} tickFormatter={xFormat} />
          <YAxis width={62} tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={yFormat} domain={['auto', 'auto']} />
          <Tooltip {...tooltipStyle} formatter={(v) => (tipFormat ? tipFormat(Number(v)) : String(v))} labelFormatter={(l) => (xFormat ? xFormat(String(l)) : String(l))} />
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dash}
              dot={{ r: 3, strokeWidth: 2, fill: 'var(--surface)' }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AreaTrend({ data, xKey, yKey, name, height = 280, yFormat, tipFormat, xFormat, color = 'var(--s1)' }: {
  data: Record<string, unknown>[]; xKey: string; yKey: string; name: string; height?: number;
  yFormat?: (v: number) => string; tipFormat?: (v: number) => string; xFormat?: (v: string) => string; color?: string;
}) {
  if (!data.length) return <Empty />;
  return (
    <div className="trend-chart-reveal">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 0 }}>
          <defs>
            <linearGradient id={`rr-area-${yKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 4" stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey={xKey} tick={tick} axisLine={false} tickLine={false} minTickGap={28} tickFormatter={xFormat} />
          <YAxis width={62} tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={yFormat} />
          <Tooltip {...tooltipStyle} formatter={(v) => (tipFormat ? tipFormat(Number(v)) : String(v))} labelFormatter={(l) => (xFormat ? xFormat(String(l)) : String(l))} />
          <Area type="monotone" dataKey={yKey} name={name} stroke={color} strokeWidth={2.5} fill={`url(#rr-area-${yKey})`} dot={{ r: 3, strokeWidth: 2, fill: 'var(--surface)' }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Share-of-total donut with a value legend underneath. Each entry carries its own `fill`. */
export function Donut({ data, height = 220, tipFormat }: {
  data: { name: string; value: number; fill: string; meta: string }[]; height?: number; tipFormat: (v: number) => string;
}) {
  return (
    <>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" stroke="var(--surface)" strokeWidth={2} isAnimationActive={false} />
          <Tooltip {...tooltipStyle} formatter={(v) => tipFormat(Number(v))} />
        </PieChart>
      </ResponsiveContainer>
      <ul className="rr-donut-legend">
        {data.map((d) => <li key={d.name}><span className="rr-swatch" style={{ background: d.fill }} /><span className="rr-ellipsis">{d.name}</span><span>{d.meta}</span></li>)}
      </ul>
    </>
  );
}

/** Compact axis labels: 1,234,567 -> 123만 / 1.2억 (Korean units). */
export const axisKo = (v: number): string => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(1)}억` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e4).toLocaleString('ko-KR')}만` : Math.round(v).toLocaleString('ko-KR'));

export interface HeatCell { value: number | null; label: ReactNode; sub?: ReactNode; title?: string; win?: boolean; sel?: boolean; onClick?: () => void }

/** Rows x columns heat table. t (0..1) is computed per column (default) or globally. */
export function Heatmap({ rows, cols, cell, scale = 'col', invert = false }: {
  rows: { key: string; label: ReactNode }[]; cols: { key: string; label: ReactNode }[];
  cell: (r: string, c: string) => HeatCell | null; scale?: 'col' | 'all'; invert?: boolean;
}) {
  const grid = rows.map((r) => cols.map((c) => cell(r.key, c.key)));
  const vals = (j?: number) => grid.flatMap((row) => (j == null ? row : [row[j]])).map((x) => x?.value).filter((v): v is number => v != null);
  const range = cols.map((_, j) => { const v = vals(scale === 'col' ? j : undefined); return [Math.min(...v), Math.max(...v)]; });
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="rr-heat">
        <thead><tr><th />{cols.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key}>
              <td className="rr-heat__label">{r.label}</td>
              {cols.map((c, j) => {
                const x = grid[i][j];
                if (!x || x.value == null) return <td key={c.key}><div className="rr-heat__cell is-empty"><b>–</b></div></td>;
                const [lo, hi] = range[j];
                let t = hi === lo ? 0 : (x.value - lo) / (hi - lo);
                if (invert) t = 1 - t;
                const style = { '--t': `${Math.round(t * 100)}%`, ...(t > 0.55 ? { '--hm-fg': '#fff' } : {}) } as CSSProperties;
                const cls = `rr-heat__cell${x.win ? ' is-win' : ''}${x.sel ? ' is-sel' : ''}`;
                const body = <><b>{x.label}</b>{x.sub != null && <span>{x.sub}</span>}</>;
                return <td key={c.key}>{x.onClick
                  ? <button type="button" className={cls} style={style} title={x.title} aria-pressed={!!x.sel} onClick={x.onClick}>{body}</button>
                  : <div className={cls} style={style} title={x.title}>{body}</div>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
