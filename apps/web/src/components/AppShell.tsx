import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useAppStore } from '../stores/appStore';

const NAV_ITEMS = [
  { to: '/', label: 'Hub', icon: '🏠', end: true },
  { to: '/drop-four', label: 'Drop Four', icon: '🔴', end: false },
  { to: '/daily', label: 'Daily', icon: '📅', end: false },
  { to: '/leaderboard', label: 'Ranks', icon: '🏆', end: false },
  { to: '/profile', label: 'Profile', icon: '👤', end: false },
];

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const profile = useAppStore((s) => s.profile);
  const themeMode = useAppStore((s) => s.themeMode);
  const themeHue = useAppStore((s) => s.themeHue);
  const muted = useAppStore((s) => s.muted);
  const online = useAppStore((s) => s.online);
  const toast = useAppStore((s) => s.toast);
  const pwaUpdateAvailable = useAppStore((s) => s.pwaUpdateAvailable);
  const pwaApplyUpdate = useAppStore((s) => s.pwaApplyUpdate);

  const toggleMute = useAppStore((s) => s.toggleMute);
  const setOnline = useAppStore((s) => s.setOnline);
  const clearToast = useAppStore((s) => s.clearToast);
  const dismissPwaUpdate = useAppStore((s) => s.dismissPwaUpdate);

  // Apply theme mode and hue to <html>
  useEffect(() => {
    const root = document.documentElement;
    const resolvedDark =
      themeMode === 'dark' ||
      (themeMode === 'system' &&
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches);

    root.setAttribute('data-theme', resolvedDark ? 'dark' : 'light');
    root.setAttribute('data-hue', themeHue);
  }, [themeMode, themeHue]);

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
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn"
            aria-label="Open navigation menu"
            onClick={() => setDrawerOpen(true)}
          >
            ☰
          </button>
          <Link to="/" className="brand-link">
            <span className="brand-badge" aria-hidden="true">
              🕹️
            </span>
            <span>Buildrivo</span>
          </Link>
        </div>

        <div className="topbar-right">
          <Link to="/profile" className="xp-pill" title="View profile">
            <span>{profile.avatar}</span>
            <span>Lv.{profile.level}</span>
            <strong>{profile.xp} XP</strong>
          </Link>
          <button
            type="button"
            className="icon-btn"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={toggleMute}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <Link to="/settings" className="icon-btn" aria-label="Settings" title="Settings">
            ⚙️
          </Link>
        </div>
      </header>

      {!online && (
        <div className="status-banner offline" role="status">
          <span>📡 You are offline. Local & AI games remain playable!</span>
        </div>
      )}

      {pwaUpdateAvailable && (
        <div className="status-banner pwa-update" role="status">
          <span>✨ A new version of Buildrivo Games is ready.</span>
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
              {item.icon}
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
                  🕹️
                </span>
                <span>Buildrivo Games</span>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
              >
                ✕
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
                <span aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}

            <NavLink
              to="/settings"
              onClick={() => setDrawerOpen(false)}
              className={({ isActive }) => `drawer-link ${isActive ? 'active' : ''}`}
            >
              <span aria-hidden="true">⚙️</span>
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
