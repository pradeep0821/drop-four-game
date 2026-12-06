import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAppStore } from '../stores/appStore';
import { GlobalFX } from './GlobalFX';

function NavIcon({ name }: { name: 'hub' | 'drop-four' | 'daily' | 'ranks' | 'profile' | 'menu' | 'sound-on' | 'sound-off' | 'settings' | 'close' }) {
  const props = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (name) {
    case 'menu':
      return <svg {...props}><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>;
    case 'close':
      return <svg {...props}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>;
    case 'hub':
      return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case 'drop-four':
      return <svg {...props}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /></svg>;
    case 'daily':
      return <svg {...props}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>;
    case 'ranks':
      return <svg {...props}><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" /><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" /><path d="M4 22h16" /><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" /><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" /><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" /></svg>;
    case 'profile':
      return <svg {...props}><circle cx="12" cy="8" r="4" /><path d="M20 21a8 8 0 0 0-16 0" /></svg>;
    case 'sound-on':
      return <svg {...props}><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /></svg>;
    case 'sound-off':
      return <svg {...props}><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" /></svg>;
    case 'settings':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z" /></svg>;
  }
}

const NAV_ITEMS: Array<{ to: string; label: string; icon: 'hub' | 'drop-four' | 'daily' | 'ranks' | 'profile'; end: boolean }> = [
  { to: '/', label: 'Hub', icon: 'hub', end: true },
  { to: '/drop-four', label: 'Drop Four', icon: 'drop-four', end: false },
  { to: '/daily', label: 'Daily', icon: 'daily', end: false },
  { to: '/leaderboard', label: 'Ranks', icon: 'ranks', end: false },
  { to: '/profile', label: 'Profile', icon: 'profile', end: false },
];

export function isActiveMatchRoute(pathname: string): boolean {
  return pathname === '/drop-four' || pathname.startsWith('/games/');
}

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  const profile = useAppStore((s) => s.profile);
  const themeMode = useAppStore((s) => s.themeMode);
  const themeHue = useAppStore((s) => s.themeHue);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const muted = useAppStore((s) => s.muted);
  const online = useAppStore((s) => s.online);
  const toast = useAppStore((s) => s.toast);
  const pwaUpdateAvailable = useAppStore((s) => s.pwaUpdateAvailable);
  const pwaApplyUpdate = useAppStore((s) => s.pwaApplyUpdate);

  const toggleMute = useAppStore((s) => s.toggleMute);
  const setOnline = useAppStore((s) => s.setOnline);
  const clearToast = useAppStore((s) => s.clearToast);
  const dismissPwaUpdate = useAppStore((s) => s.dismissPwaUpdate);

  const inActiveMatch = isActiveMatchRoute(location.pathname);

  // Apply theme mode and hue to <html>
  useEffect(() => {
    const root = document.documentElement;
    const resolvedDark =
      themeMode === 'dark' ||
      (themeMode === 'system' &&
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches));

    root.setAttribute('data-theme', resolvedDark ? 'dark' : 'light');
    root.setAttribute('data-hue', themeHue);
  }, [themeMode, themeHue]);

  // Apply reduced motion preference (supports system media query + user override)
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const active =
        reducedMotion === 'on' ||
        (reducedMotion === 'system' &&
          typeof window !== 'undefined' &&
          Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
      root.setAttribute('data-reduced-motion', active ? 'true' : 'false');
    };
    apply();
    if (reducedMotion !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [reducedMotion]);

  // Listen to browser online/offline events
  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnline]);

  // Auto-dismiss toast after 2.8s
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => clearToast(), 2800);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  return (
    <div className="app-shell">
      <GlobalFX />

      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn"
            aria-label="Open navigation menu"
            onClick={() => setDrawerOpen(true)}
          >
            <NavIcon name="menu" />
          </button>
          <Link to="/" className="brand-link">
            <span className="brand-badge" aria-hidden="true">
              B
            </span>
            <span>Buildrivo</span>
          </Link>
        </div>

        <div className="topbar-right">
          <Link to="/profile" className="xp-pill" title="View profile">
            <span>Lv.{profile.level}</span>
            <strong className="mono-num">{profile.xp} XP</strong>
          </Link>
          <button
            type="button"
            className="icon-btn"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={toggleMute}
          >
            <NavIcon name={muted ? 'sound-off' : 'sound-on'} />
          </button>
          <Link to="/settings" className="icon-btn" aria-label="Settings" title="Settings">
            <NavIcon name="settings" />
          </Link>
        </div>
      </header>

      {!online && (
        <div className="status-banner offline" role="status">
          <span>You are offline. Local &amp; AI games remain playable.</span>
        </div>
      )}

      {pwaUpdateAvailable && !inActiveMatch && (
        <div className="status-banner pwa-update" role="status" data-testid="pwa-update-banner">
          <span>A new version of Buildrivo Games is ready.</span>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (pwaApplyUpdate) void pwaApplyUpdate();
              }}
            >
              Reload
            </button>
            <button type="button" className="btn btn-sm" onClick={dismissPwaUpdate}>
              Later
            </button>
          </div>
        </div>
      )}

      <main className="app-main">
        <Outlet />
        <footer className="legal-footer" aria-label="Legal">
          <a href="/privacy.html">Privacy</a>
          <span aria-hidden="true">·</span>
          <a href="/terms.html">Terms</a>
        </footer>
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}
          >
            <span className="bottom-nav-icon" aria-hidden="true">
              <NavIcon name={item.icon} />
            </span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {drawerOpen && (
        <div
          className="drawer-backdrop"
          role="presentation"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="drawer-panel"
            aria-label="Arcade Navigation"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-header">
              <span className="brand-link">
                <span className="brand-badge" aria-hidden="true">
                  B
                </span>
                <span>Buildrivo Games</span>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
              >
                <NavIcon name="close" />
              </button>
            </div>

            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) => `drawer-link ${isActive ? 'active' : ''}`}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ))}

            <NavLink
              to="/settings"
              onClick={() => setDrawerOpen(false)}
              className={({ isActive }) => `drawer-link ${isActive ? 'active' : ''}`}
            >
              <NavIcon name="settings" />
              <span>Settings</span>
            </NavLink>
          </aside>
        </div>
      )}

      {toast && (
        <div className="toast-pill" role="status" aria-live="polite">
          {toast.message}
        </div>
      )}
    </div>
  );
}
