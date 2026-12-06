import { Link } from 'react-router';
import { ARCADE_GAMES, getUtcDateString } from '../lib/gamesRegistry';
import { useAppStore } from '../stores/appStore';

export function HomeView() {
  const profile = useAppStore((s) => s.profile);
  const dailyCompletions = useAppStore((s) => s.dailyCompletions);
  const today = getUtcDateString();
  const dailyGames = ARCADE_GAMES.filter((g) => g.hasDaily);

  return (
    <div className="stack">
      <section className="hero-card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>
            5-in-1 Browser Arcade
          </span>
          <span className="pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>
            🔥 {profile.streak} Streak
          </span>
        </div>
        <h1 className="hero-title">Play Drop Four &amp; 4 More Arcade Classics</h1>
        <p className="hero-sub">
          Jump into local Pass &amp; Play, challenge smart AI, or complete today’s daily puzzles
          — all offline-ready in one fast PWA.
        </p>
        <div className="row">
          <Link
            to="/drop-four"
            className="btn"
            style={{ background: '#fff', color: '#1b1433', borderColor: '#fff' }}
          >
            🔴 Play Drop Four
          </Link>
          <Link
            to="/daily"
            className="btn"
            style={{
              background: 'rgba(255,255,255,0.16)',
              color: '#fff',
              borderColor: 'rgba(255,255,255,0.35)',
            }}
          >
            📅 Daily Challenges
          </Link>
        </div>
      </section>

      <div className="section-header">
        <h2 className="section-title">Daily Challenges</h2>
        <Link to="/daily" className="btn btn-sm">
          View All
        </Link>
      </div>

      <section className="daily-strip" aria-label="Daily Challenges">
        {dailyGames.map((game) => {
          const done = Boolean(dailyCompletions[`${game.id}:${today}`]);
          const target = game.native ? `${game.route}?mode=daily` : `${game.route}?mode=daily`;
          return (
            <Link key={game.id} to={target} className="daily-chip">
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <span style={{ fontSize: '1.4rem' }} aria-hidden="true">
                  {game.icon}
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{game.title}</div>
                  <div className="muted" style={{ fontSize: '0.76rem' }}>
                    {done ? 'Completed today' : 'Ready to play'}
                  </div>
                </div>
              </div>
              <span className="pill">{done ? '✅' : 'Play'}</span>
            </Link>
          );
        })}
      </section>

      <div className="section-header">
        <h2 className="section-title">All Games</h2>
        <span className="muted" style={{ fontSize: '0.85rem' }}>
          {ARCADE_GAMES.length} playable titles
        </span>
      </div>

      <section className="games-grid" aria-label="All Games">
        {ARCADE_GAMES.map((game) => (
          <article key={game.id} className="card game-card">
            <div className="game-card-top">
              <div
                className="game-icon"
                style={{ background: `${game.accent}22`, color: game.accent }}
                aria-hidden="true"
              >
                {game.icon}
              </div>
              <div>
                <h3 className="game-title">{game.title}</h3>
                <p className="game-desc">{game.description}</p>
              </div>
            </div>

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row" style={{ gap: '6px' }}>
                {game.modes.slice(0, 2).map((mode) => (
                  <span key={mode} className="pill">
                    {mode}
                  </span>
                ))}
              </div>
              <Link to={game.route} className="btn btn-primary btn-sm">
                Play
              </Link>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
