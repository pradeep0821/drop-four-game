import { ARCADE_GAMES } from '../lib/gamesRegistry';
import { useAppStore } from '../stores/appStore';

export function LeaderboardView() {
  const profile = useAppStore((s) => s.profile);
  const arcadeStats = useAppStore((s) => s.arcadeStats);

  return (
    <div className="stack">
      <div className="card stack">
        <h1 className="section-title" style={{ margin: 0 }}>
          🏆 Local Leaderboard &amp; Records
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          Your personal bests across all 5 Buildrivo arcade titles.
        </p>
      </div>

      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row">
            <span style={{ fontSize: '1.6rem' }}>{profile.avatar}</span>
            <div>
              <strong>{profile.name}</strong>
              <div className="muted" style={{ fontSize: '0.82rem' }}>
                Level {profile.level} · {profile.xp} XP
              </div>
            </div>
          </div>
          <span className="pill">
            {profile.wins}W / {profile.gamesPlayed}P
          </span>
        </div>
      </div>

      <div className="games-grid">
        {ARCADE_GAMES.map((game) => {
          const stats = arcadeStats[game.id] ?? { played: 0, wins: 0 };
          const winRate =
            stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0;

          return (
            <article key={game.id} className="card stack">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row">
                  <span style={{ fontSize: '1.4rem' }}>{game.icon}</span>
                  <strong>{game.title}</strong>
                </div>
                <span className="pill">{winRate}% Win</span>
              </div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Played: {stats.played}
                </span>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Wins: {stats.wins}
                </span>
                {typeof stats.bestScore === 'number' && (
                  <span className="pill">Best: {stats.bestScore}</span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
