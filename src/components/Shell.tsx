// App shell: dark sidebar (roamingpulse) + per-page sticky header and filter bar.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { EXTERNAL_TOOLS } from '../data/sources.ts';
import { store } from '../lib/store.ts';

type Icon = 'grid' | 'users' | 'yen' | 'dollar' | 'plane' | 'link';
const NAV: { label: string; items: { path: string; label: string; ko: string; icon: Icon; dir?: 'in' | 'out' }[]; ext?: typeof EXTERNAL_TOOLS.inbound }[] = [
  { label: 'Overview', items: [{ path: '/', label: 'Overview', ko: '통합 요약', icon: 'grid' }] },
  {
    label: 'Inbound', ext: EXTERNAL_TOOLS.inbound,
    items: [
      { path: '/arrivals', label: 'Arrivals', ko: '방한 외국인 입국', icon: 'users', dir: 'in' },
      { path: '/market/jp', label: 'Japan Market eSIM', ko: '일본 마켓 eSIM', icon: 'yen', dir: 'in' },
      { path: '/market/us', label: 'USA Market eSIM', ko: '미국 마켓 eSIM', icon: 'dollar', dir: 'in' },
    ],
  },
  { label: 'Outbound', ext: EXTERNAL_TOOLS.outbound, items: [{ path: '/domestic', label: 'Domestic eSIM', ko: '국내 판매 해외 eSIM', icon: 'plane', dir: 'out' }] },
  { label: 'Tools', ext: EXTERNAL_TOOLS.other, items: [] },
];

function NavIcon({ type }: { type: Icon }) {
  const s = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (type === 'grid') return <svg {...s}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>;
  if (type === 'users') return <svg {...s}><circle cx="9" cy="8" r="3" /><path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19" /><path d="M16 5.5a3 3 0 0 1 0 5.8M17 13.2a4.8 4.8 0 0 1 3.5 4.6V19" /></svg>;
  if (type === 'yen') return <svg {...s}><path d="M7 4l5 7 5-7M12 11v9M8 13h8M8 16.5h8" /></svg>;
  if (type === 'dollar') return <svg {...s}><path d="M12 3v18M16.5 7.5c0-1.9-2-3-4.5-3s-4.5 1.2-4.5 3.2c0 4.6 9 2.6 9 7.2 0 2-2 3.4-4.5 3.4s-4.5-1.2-4.5-3.2" /></svg>;
  if (type === 'plane') return <svg {...s}><path d="M10.5 13.5L3 11l1.5-1.5 7.5 1L16.5 6a2 2 0 0 1 3 3l-4.5 4.5 1 7.5-1.5 1.5-2.5-7.5L9 17.5V20l-1.5 1L6 17l-4-1.5L3 14h2.5z" /></svg>;
  return <svg {...s}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>;
}

const DIR_COLOR = { in: 'var(--color-inbound)', out: 'var(--color-outbound)' };

function Sidebar({ open, onCollapse, onNavigate }: { open: boolean; onCollapse: () => void; onNavigate: () => void }) {
  return (
    <aside className={`wds-sidebar${open ? ' is-open' : ''}`} aria-label="주 메뉴">
      <div className="wds-sidebar__logo">
        <div className="wds-sidebar__logo-mark">RR</div>
        <div>
          <div className="wds-sidebar__logo-name">RoamRadar</div>
          <div className="wds-sidebar__logo-sub">Roaming Marketing</div>
        </div>
        <button type="button" className="wds-sidebar__toggle" onClick={onCollapse} aria-label="좌측 메뉴 접기" title="좌측 메뉴 접기">‹</button>
      </div>
      <nav className="wds-sidebar__nav">
        {NAV.map((g) => (
          <div className="wds-sidebar__nav-group" key={g.label}>
            <div className="wds-sidebar__nav-label">{g.label}</div>
            {g.items.map((it) => (
              <NavLink key={it.path} to={it.path} end={it.path === '/'} onClick={onNavigate}
                className={({ isActive }) => `wds-sidebar__nav-item${isActive ? ' is-active' : ''}`}>
                <span className="wds-sidebar__nav-icon"><NavIcon type={it.icon} /></span>
                <span>
                  <span className="wds-sidebar__nav-en">{it.label}</span>
                  <span className="wds-sidebar__nav-ko">{it.dir && <span className="wds-sidebar__dir" style={{ background: DIR_COLOR[it.dir] }} />}{it.ko}</span>
                </span>
              </NavLink>
            ))}
            {g.ext?.map((t) => (
              <a key={t.url} href={t.url} target="_blank" rel="noopener noreferrer" className="wds-sidebar__nav-item is-external">
                <span className="wds-sidebar__nav-icon"><NavIcon type="link" /></span>
                <span><span className="wds-sidebar__nav-en">{t.label}</span><span className="wds-sidebar__nav-ko">{t.labelKo}</span></span>
                <span className="wds-sidebar__ext" aria-label="새 창">↗</span>
              </a>
            ))}
          </div>
        ))}
      </nav>
      <div className="wds-sidebar__footer">
        <span className="wds-sidebar__status-dot" />
        <div>
          <div className="wds-sidebar__status-label">4개 데이터 소스 연결</div>
          <div className="wds-sidebar__status-time">원본 파이프라인 그대로 사용</div>
        </div>
      </div>
    </aside>
  );
}

/* ── theme ── */
type Theme = 'light' | 'dark';
const current = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
export function useTheme(): [Theme, () => void] {
  const [t, setT] = useState<Theme>(current);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = (e: MediaQueryListEvent) => { if (!store.get('theme')) { document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; setT(current()); } };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return [t, () => { const n: Theme = current() === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; store.set('theme', n); setT(n); }];
}

/* ── shell ── */
const MenuCtx = createContext<() => void>(() => {});

export function Shell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => store.get('sidebar') === 'collapsed');
  const [mobileOpen, setMobileOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMobileOpen(false); }, [loc.pathname]);
  const collapse = () => {
    if (mobileOpen) { setMobileOpen(false); return; }
    setCollapsed(true); store.set('sidebar', 'collapsed');
  };
  return (
    <MenuCtx.Provider value={() => setMobileOpen(true)}>
      <div className={`wds-shell${collapsed ? ' wds-shell--sidebar-collapsed' : ''}`}>
        <Sidebar open={mobileOpen} onCollapse={collapse} onNavigate={() => setMobileOpen(false)} />
        {mobileOpen && <button type="button" className="rr-backdrop" aria-label="메뉴 닫기" onClick={() => setMobileOpen(false)} />}
        {collapsed && (
          <button type="button" className="wds-sidebar-reopen" aria-label="좌측 메뉴 펼치기" title="좌측 메뉴 펼치기" onClick={() => { setCollapsed(false); store.set('sidebar', 'open'); }}>›</button>
        )}
        <div className="wds-main">{children}</div>
      </div>
    </MenuCtx.Provider>
  );
}

export function Page({ crumb, title, scope, actions, filters, children, legacyUrl, onHelp }: {
  crumb: string; title: string; scope?: 'inbound' | 'outbound'; actions?: ReactNode; filters?: ReactNode; children: ReactNode; legacyUrl?: string; onHelp?: () => void;
}) {
  const openMenu = useContext(MenuCtx);
  const [theme, toggle] = useTheme();
  useEffect(() => { document.title = `${title} · RoamRadar`; }, [title]);
  return (
    <>
      <header className="wds-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button type="button" className="wds-btn wds-btn--ghost wds-btn--sm rr-menu-btn" onClick={openMenu} aria-label="메뉴 열기">☰</button>
          <div>
            <div className="wds-header__breadcrumb">RoamRadar <span aria-hidden="true">/</span> {crumb}</div>
            <div className="rr-header-title">
              <h1 className="wds-header__title">{title}</h1>
              {scope && <span className={`scope-badge scope-badge--${scope}`}><span className="scope-badge__dot" />{scope === 'inbound' ? 'Inbound' : 'Outbound'}</span>}
            </div>
          </div>
        </div>
        <div className="rr-header-actions">
          {actions}
          {legacyUrl && <a className="wds-btn wds-btn--ghost wds-btn--sm" href={legacyUrl} target="_blank" rel="noopener noreferrer" title="기존 대시보드를 새 창에서 엽니다">원본 ↗</a>}
          {onHelp && <button type="button" className="wds-btn wds-btn--ghost wds-btn--sm" onClick={onHelp}>도움말</button>}
          <button type="button" className="wds-btn wds-btn--ghost wds-btn--sm" onClick={toggle} aria-pressed={theme === 'dark'} title={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}>
            {theme === 'dark' ? '☀ 라이트' : '☾ 다크'}
          </button>
        </div>
      </header>
      {filters && <div className="wds-filterbar">{filters}</div>}
      <main className="wds-scroll">
        <div className="dashboard-main__inner">
          <div className="dashboard-content"><div className="dashboard-grid dashboard-grid--airy">{children}</div></div>
        </div>
      </main>
    </>
  );
}
