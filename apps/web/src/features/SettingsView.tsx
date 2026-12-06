import { useAppStore, type ReducedMotionMode, type ThemeHue, type ThemeMode } from '../stores/appStore';

const MODES: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const MOTION_MODES: Array<{ value: ReducedMotionMode; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'on', label: 'Reduced' },
  { value: 'off', label: 'Full' },
];

const HUES: Array<{ value: ThemeHue; label: string; color: string }> = [
  { value: 'violet', label: 'Violet', color: '#7048e8' },
  { value: 'ocean', label: 'Ocean', color: '#228be6' },
  { value: 'emerald', label: 'Emerald', color: '#12b886' },
  { value: 'sunset', label: 'Sunset', color: '#ff4d6d' },
];

export function SettingsView() {
  const themeMode = useAppStore((s) => s.themeMode);
  const themeHue = useAppStore((s) => s.themeHue);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const muted = useAppStore((s) => s.muted);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const setThemeHue = useAppStore((s) => s.setThemeHue);
  const setReducedMotion = useAppStore((s) => s.setReducedMotion);
  const toggleMute = useAppStore((s) => s.toggleMute);
  const resetProgress = useAppStore((s) => s.resetProgress);
  const exportUserData = useAppStore((s) => s.exportUserData);
  const deleteAllUserData = useAppStore((s) => s.deleteAllUserData);
  const showToast = useAppStore((s) => s.showToast);

  const handleExport = () => {
    const json = exportUserData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buildrivo-arcade-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Data exported as JSON.');
  };

  return (
    <div className="stack" style={{ maxWidth: '640px', margin: '0 auto' }}>
      <div className="card stack">
        <h1 className="section-title" style={{ margin: 0 }}>
          ⚙️ Settings
        </h1>

        <div className="stack" style={{ gap: '8px' }}>
          <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Theme Mode</span>
          <div className="df-seg" role="group" aria-label="Theme Mode">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                className={themeMode === m.value ? 'active' : ''}
                onClick={() => setThemeMode(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="stack" style={{ gap: '8px' }}>
          <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Accent Hue</span>
          <div className="row">
            {HUES.map((h) => (
              <button
                key={h.value}
                type="button"
                className={`btn btn-sm ${themeHue === h.value ? 'btn-primary' : ''}`}
                onClick={() => setThemeHue(h.value)}
              >
                <span
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: h.color,
                    display: 'inline-block',
                  }}
                />
                {h.label}
              </button>
            ))}
          </div>
        </div>

        <div className="stack" style={{ gap: '8px' }}>
          <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Reduced Motion</span>
          <div className="df-seg" role="group" aria-label="Reduced Motion">
            {MOTION_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                className={reducedMotion === m.value ? 'active' : ''}
                onClick={() => setReducedMotion(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <strong>Sound Effects</strong>
            <div className="muted" style={{ fontSize: '0.82rem' }}>
              Mute or unmute in-game audio cues
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={toggleMute}>
            {muted ? '🔇 Muted' : '🔊 Enabled'}
          </button>
        </div>
      </div>

      <div className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>
          Data &amp; Storage
        </h2>
        <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
          Export your unified v2 profile, game stats, and daily history, or permanently erase all device data (GDPR).
        </p>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={handleExport}>
            Export Data (JSON)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ borderColor: 'var(--err)', color: 'var(--err)' }}
            onClick={() => {
              resetProgress();
              showToast('Local progress reset.');
            }}
          >
            Reset Local Progress
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ borderColor: 'var(--err)', color: 'var(--err)' }}
            onClick={() => {
              deleteAllUserData();
              showToast('All local & legacy data deleted.');
            }}
          >
            Delete All Data
          </button>
        </div>
      </div>
    </div>
  );
}
