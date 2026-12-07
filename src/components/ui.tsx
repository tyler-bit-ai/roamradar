// Small building blocks shared by every page. Markup follows roamingpulse (wds-* / surface-card / section-heading).
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const KPI_ACCENT: Record<string, string> = { blue: 'var(--s1)', red: 'var(--error)', green: 'var(--success)', amber: 'var(--s4)', purple: 'var(--s6)', teal: 'var(--s7)' };

export function KpiCard({ label, value, sub, color = 'blue', trend, trendValue }: {
  label: string; value: ReactNode; sub?: ReactNode; color?: keyof typeof KPI_ACCENT; trend?: 'up' | 'down' | 'neutral'; trendValue?: string;
}) {
  const c = KPI_ACCENT[color];
  const tc = trend === 'up' ? 'var(--success)' : trend === 'down' ? 'var(--error)' : 'var(--text-tertiary)';
  return (
    <article className="wds-kpi-card">
      <div className="wds-kpi-card__top">
        <span className="wds-kpi-card__label">{label}</span>
        <span className="wds-kpi-card__dot-wrap" style={{ background: `color-mix(in srgb, ${c} 10%, transparent)` }}>
          <span className="wds-kpi-card__dot" style={{ background: c }} />
        </span>
      </div>
      <div className="wds-kpi-card__value">{value}</div>
      <div className="wds-kpi-card__bottom">
        {sub && <div className="wds-kpi-card__sub">{sub}</div>}
        {trend && trendValue && (
          <div className="wds-kpi-card__trend" style={{ color: tc }}>
            <span>{trend === 'up' ? '↗' : trend === 'down' ? '↘' : '•'}</span><span>{trendValue}</span>
          </div>
        )}
      </div>
    </article>
  );
}

export function ToggleGroup<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="wds-toggle-group" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} className={`wds-toggle-group__btn ${value === v ? 'is-active' : ''}`} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function Card({ eyebrow, title, sub, actions, children, className = '', id }: {
  eyebrow?: ReactNode; title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string;
}) {
  return (
    <article className={`surface-card surface-card--section ${className}`} id={id}>
      <div className="section-heading">
        <div>
          {eyebrow && <div className="section-heading__eyebrow">{eyebrow}</div>}
          <h3 className="section-title">{title}</h3>
          {sub && <p className="section-heading__subtext">{sub}</p>}
        </div>
        {actions && <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
      </div>
      {children}
    </article>
  );
}

export const Empty = ({ children = '표시할 데이터가 없습니다.' }: { children?: ReactNode }) => <div className="rr-empty">{children}</div>;
export const Skeleton = ({ h = 220 }: { h?: number }) => <div className="rr-skeleton" style={{ height: h }} aria-hidden="true" />;
export const Notice = ({ children }: { children: ReactNode }) => (children ? <div className="rr-notice" role="status">{children}</div> : null);
export const Insight = ({ children }: { children: ReactNode }) => (children ? <div className="rr-insight">{children}</div> : null);
export const Dot = ({ c }: { c: string }) => <span className="rr-dot" style={{ background: c }} />;
export const Name = ({ c, children }: { c?: string; children: ReactNode }) => <span className="rr-name">{c && <Dot c={c} />}{children}</span>;

export function Delta({ pct, title, invert = false }: { pct: number | null | undefined; title?: string; invert?: boolean }) {
  if (pct == null || !Number.isFinite(pct)) return <span className="rr-delta flat" title="비교할 이전 수집분 없음">–</span>;
  if (Math.abs(pct) < 0.5) return <span className="rr-delta flat" title={title}>0.0%</span>;
  // price: down is good (green). invert for counts where up is good.
  const good = invert ? pct > 0 : pct < 0;
  return <span className={`rr-delta ${good ? 'down' : 'up'}`} title={title}>{pct < 0 ? '▼' : '▲'} {Math.abs(pct).toFixed(1)}%</span>;
}

export const NetTag = ({ n }: { n: string }) => <span className={`rr-net ${n}`}>{n === 'local' ? 'Local' : n === 'roaming' ? 'Roaming' : '미확인'}</span>;

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const nums: number[] = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(pages, page + 2); p++) nums.push(p);
  const B = (p: number, l: ReactNode, dis: boolean, act = false) => (
    <button key={`${l}-${p}`} type="button" className={`subtle-button subtle-button--compact${act ? ' is-active' : ''}`} disabled={dis} aria-current={act ? 'page' : undefined} onClick={() => onPage(p)}>{l}</button>
  );
  return (
    <div className="rr-pager" aria-label="페이지">
      {B(1, '처음', page === 1)}{B(page - 1, '이전', page === 1)}
      {nums.map((p) => B(p, p, false, p === page))}
      {B(page + 1, '다음', page >= pages)}{B(pages, '마지막', page >= pages)}
    </div>
  );
}

/** Closes when clicking outside or pressing Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, close]);
  return ref;
}

/** Dropdown trigger + popover, roamingpulse filter style. */
export function Popover({ label, summary, children, width = 300, active }: { label: string; summary: ReactNode; children: ReactNode; width?: number; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const id = useId();
  return (
    <div className="rr-popover-wrap" ref={ref}>
      <button type="button" className={`wds-dropdown-trigger${open || active ? ' is-open' : ''}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <span style={{ color: 'var(--text-tertiary)' }}>{label}</span> {summary} <span aria-hidden="true">⌄</span>
      </button>
      {open && <div className="filter-popover country-picker" id={id} style={{ width }}>{children}</div>}
    </div>
  );
}

export interface Opt { value: string; label: ReactNode; count?: number; color?: string; search?: string }

/** Multi-select list for a Popover. Empty selection = 전체. */
export function MultiSelect({ options, selected, onChange, searchable = false, allowEmpty = true }: {
  options: Opt[]; selected: Set<string>; onChange: (s: Set<string>) => void; searchable?: boolean; allowEmpty?: boolean;
}) {
  const [q, setQ] = useState('');
  const shown = q ? options.filter((o) => (o.search ?? String(o.label)).toLowerCase().includes(q.toLowerCase())) : options;
  const toggle = (v: string) => {
    const n = new Set(selected); n.has(v) ? n.delete(v) : n.add(v);
    if (n.size || allowEmpty) onChange(n);
  };
  return (
    <>
      {searchable && <input className="country-picker__search" placeholder="검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="옵션 검색" />}
      <div className="rr-popover-list" style={{ marginTop: searchable ? 8 : 0 }}>
        {shown.map((o) => (
          <label key={o.value} className="country-picker__option">
            <input type="checkbox" className="country-picker__checkbox" checked={selected.has(o.value)} onChange={() => toggle(o.value)} />
            <span className="country-picker__name"><Name c={o.color}>{o.label}</Name></span>
            <span className="country-picker__iso">{o.count ?? ''}</span>
          </label>
        ))}
        {!shown.length && <Empty>검색 결과 없음</Empty>}
      </div>
      <div className="rr-popover-foot">
        <button type="button" className="subtle-button subtle-button--compact" onClick={() => onChange(new Set(allowEmpty ? [] : options.map((o) => o.value)))}>{allowEmpty ? '전체 해제' : '전체 선택'}</button>
        <span className="muted-label" style={{ alignSelf: 'center' }}>{selected.size ? `${selected.size}개 선택` : '전체'}</span>
      </div>
    </>
  );
}

export function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return <div className="wds-filterbar__group"><span className="wds-filterbar__label">{label}</span>{children}</div>;
}

export function Chip({ on, onClick, children, color, title }: { on: boolean; onClick: () => void; children: ReactNode; color?: string; title?: string }) {
  return <button type="button" className="wds-chip" aria-pressed={on} title={title} onClick={onClick} style={color ? ({ '--chip-color': color } as CSSProperties) : undefined}>{children}</button>;
}

export interface Tag { key: string; label: string; clear: () => void }
export function ActiveFilters({ tags, result, onReset }: { tags: Tag[]; result: ReactNode; onReset?: () => void }) {
  return (
    <div className="rr-active">
      <span>{tags.length ? '적용된 필터' : '필터 없음 · 전체 데이터'}</span>
      {tags.map((t) => (
        <span className="rr-tag" key={t.key}>{t.label}<button type="button" aria-label={`${t.label} 필터 해제`} onClick={t.clear}>×</button></span>
      ))}
      {tags.length > 0 && onReset && <button type="button" className="subtle-button subtle-button--compact" onClick={onReset}>초기화</button>}
      <span className="rr-active__result">{result}</span>
    </div>
  );
}

export function HelpModal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="page-guide-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="page-guide-backdrop" aria-label="닫기" onClick={onClose} />
      <div className="page-guide-dialog">
        <div className="page-guide-header">
          <div><div className="section-heading__eyebrow">Guide</div><h2 className="section-title" style={{ fontSize: 16 }}>{title}</h2></div>
          <button ref={closeRef} type="button" className="wds-btn wds-btn--ghost wds-btn--sm" onClick={onClose}>닫기</button>
        </div>
        <div className="page-guide-body rr-help">{children}</div>
      </div>
    </div>
  );
}

/** Async loader with per-call cancellation (stale responses are dropped). */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean } {
  const [s, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    set((p) => ({ ...p, loading: true, error: null }));
    fn().then((data) => alive && set({ data, error: null, loading: false }), (e) => alive && set({ data: null, error: e instanceof Error ? e.message : String(e), loading: false }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return s;
}
