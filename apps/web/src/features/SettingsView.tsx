import { useAppStore, type ThemeHue, type ThemeMode } from '../stores/appStore';

const MODES: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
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
  const muted = useAppStore((s) => s.muted);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const setThemeHue = useAppStore((s) => s.setThemeHue);
  const toggleMute = useAppStore((s) => s.toggleMute);
  const resetProgress = useAppStore((s) => s.resetProgress);
  const showToast = useAppStore((s) => s.showToast);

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
          Resetting clears local XP, streaks, and game statistics on this device.
        </p>
        <div>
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
        </div>
      </div>
    </div>
  );
}
