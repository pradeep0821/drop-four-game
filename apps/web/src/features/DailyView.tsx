import { Link } from 'react-router';
import { ARCADE_GAMES, getUtcDateString } from '../lib/gamesRegistry';
import { useAppStore } from '../stores/appStore';

export function DailyView() {
  const dailyCompletions = useAppStore((s) => s.dailyCompletions);
  const today = getUtcDateString();
  const dailyGames = ARCADE_GAMES.filter((g) => g.hasDaily);
  const completedCount = dailyGames.filter((g) => dailyCompletions[`${g.id}:${today}`]).length;

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h1 className="section-title" style={{ margin: 0 }}>
            📅 Daily Challenges
          </h1>
          <span className="pill">{today} UTC</span>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Completed {completedCount} of {dailyGames.length} daily challenges today.
        </p>
      </div>

      <div className="games-grid">
        {dailyGames.map((game) => {
          const done = Boolean(dailyCompletions[`${game.id}:${today}`]);
          return (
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
                  <h2 className="game-title">{game.title}</h2>
                  <p className="game-desc">{game.description}</p>
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="pill">{done ? '✅ Completed' : '🕒 Pending'}</span>
                <Link to={`${game.route}?mode=daily`} className="btn btn-primary btn-sm">
                  {done ? 'Replay' : 'Play Daily'}
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
