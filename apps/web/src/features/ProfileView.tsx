import { useState, type FormEvent } from 'react';
import { useAppStore } from '../stores/appStore';

const AVATARS = ['🎮', '🦊', '🚀', '👾', '🐉', '⚡', '🏆', '🧩'];

export function ProfileView() {
  const profile = useAppStore((s) => s.profile);
  const setProfileName = useAppStore((s) => s.setProfileName);
  const setProfileAvatar = useAppStore((s) => s.setProfileAvatar);
  const showToast = useAppStore((s) => s.showToast);

  const [nameInput, setNameInput] = useState(profile.name);
  const xpIntoLevel = profile.xp % 100;

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setProfileName(nameInput);
    showToast('Profile saved!');
  };

  return (
    <div className="stack" style={{ maxWidth: '640px', margin: '0 auto' }}>
      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row">
            <span style={{ fontSize: '2.2rem' }}>{profile.avatar}</span>
            <div>
              <h1 className="section-title" style={{ margin: 0 }}>
                {profile.name}
              </h1>
              <span className="muted" style={{ fontSize: '0.88rem' }}>
                Level {profile.level} · {profile.xp} Total XP
              </span>
            </div>
          </div>
          <span className="pill">🔥 {profile.streak} Streak</span>
        </div>

        <div>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              Next Level Progress
            </span>
            <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>{xpIntoLevel} / 100 XP</span>
          </div>
          <div
            style={{
              height: '10px',
              borderRadius: '999px',
              background: 'var(--soft)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${xpIntoLevel}%`,
                height: '100%',
                background: 'var(--bd)',
                borderRadius: '999px',
              }}
            />
          </div>
        </div>
      </div>

      <form className="card stack" onSubmit={handleSave}>
        <h2 className="section-title" style={{ margin: 0 }}>
          Customize Guest Profile
        </h2>

        <label className="stack" style={{ gap: '6px' }}>
          <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>Display Name</span>
          <input
            type="text"
            maxLength={24}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            style={{
              padding: '10px 12px',
              borderRadius: '12px',
              border: '1.5px solid var(--line)',
              background: 'var(--bg)',
              color: 'var(--ink)',
            }}
          />
        </label>

        <div className="stack" style={{ gap: '8px' }}>
          <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>Avatar</span>
          <div className="row">
            {AVATARS.map((av) => (
              <button
                key={av}
                type="button"
                className={`icon-btn ${profile.avatar === av ? 'btn-primary' : ''}`}
                style={
                  profile.avatar === av
                    ? { borderColor: 'var(--bd)', background: 'var(--bd-soft)' }
                    : undefined
                }
                onClick={() => setProfileAvatar(av)}
              >
                {av}
              </button>
            ))}
          </div>
        </div>

        <div>
          <button type="submit" className="btn btn-primary">
            Save Profile
          </button>
        </div>
      </form>
    </div>
  );
}
