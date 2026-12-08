// On the front page, when you come back: who passed you on the leaderboard while you were away, and
// how much it'd take to win it back. With no news, the nearest place to take: "2 more wins to pass
// Bo for 3rd at Hearts". Nothing at all for someone not on the leaderboard, or with no server.
import { useEffect, useState } from "react";
import { ARCADE_LIST, GAME_LIST } from "../GamePicker";
import { dayStreak } from "../storage";
import { fetchStandings, isNewWeek, newsSince, ordinal, toPass, type News, type Standing } from "../leaders";

const named = (id: string) => [...GAME_LIST, ...ARCADE_LIST].find((g) => g.id === id);
const where = (s: Standing) => (s.key === "overall" ? "on the parlor's leaderboard" : `at ${named(s.game)?.name ?? s.game}${s.label ? ` (${s.label})` : ""}`);

/** The nearest place to take: the board where you're closest to the one ahead (in wins, then points). */
function nearest(all: Standing[]): Standing | null {
  const close = all.filter((s) => s.ahead && s.key !== "overall");
  const wins = close.filter((s) => s.ahead!.unit === "wins").sort((a, b) => a.ahead!.need - b.ahead!.need);
  return wins[0] ?? close.sort((a, b) => a.place - b.place)[0] ?? null;
}

export function LeaderNews({ onGame, onBoard }: { onGame: (game: string) => void; onBoard: (game?: string) => void }) {
  const [news, setNews] = useState<News[]>([]);
  const [next, setNext] = useState<Standing | null>(null);
  const [newWeek, setNewWeek] = useState(false);
  // Days in a row at the parlor, any game: worth keeping going.
  const [streak] = useState(() => dayStreak());
  useEffect(() => {
    let live = true;
    void fetchStandings().then((all) => {
      if (!live || !all) return;
      const slipped = newsSince(all);
      // A new week since this device last looked: the weekly board is wide open (for anyone who's on the leaderboard at all).
      setNewWeek(all.length > 0 && isNewWeek());
      setNews(slipped.slice(0, 2));
      if (!slipped.length) setNext(nearest(all));
    });
    return () => {
      live = false;
    };
  }, []);
  const keepGoing = streak.days >= 2 && !streak.today;
  if (!news.length && !next && !newWeek && !keepGoing) return null;
  return (
    <aside className="leader-news" aria-label="The leaderboard">
      {keepGoing && (
        <p>
          <span aria-hidden="true">🔥</span> <span>
            {streak.days} days in a row at the parlor. Play anything today to make it {streak.days + 1}.
          </span>
        </p>
      )}
      {newWeek && (
        <p>
          <span aria-hidden="true">🗓️</span> <span>A new week on the leaderboard: everyone's back to zero on this week's board.</span>{" "}
          <button type="button" className="tool-link" onClick={() => onBoard()}>
            See who's on it
          </button>
        </p>
      )}
      {news.map(({ standing: s, was }) => (
        <p key={s.key}>
          <span aria-hidden="true">📉</span>{" "}
          <span>
            {s.ahead ? `${s.ahead.name} passed you ` : "You were passed "}
            {where(s)}: you're {ordinal(s.place + 1)} now (you were {ordinal(was + 1)}).
          </span>{" "}
          {s.game ? (
            <button type="button" className="tool-link" onClick={() => onGame(s.game)}>
              Win it back
            </button>
          ) : (
            <button type="button" className="tool-link" onClick={() => onBoard()}>
              See the leaderboard
            </button>
          )}
        </p>
      ))}
      {next?.ahead && (
        <p>
          <span aria-hidden="true">🏆</span>{" "}
          <span>
            You're {ordinal(next.place + 1)} {where(next)}. {toPass(next.ahead)} for {ordinal(next.place)}.
          </span>{" "}
          <button type="button" className="tool-link" onClick={() => onGame(next.game)}>
            Go for it
          </button>
        </p>
      )}
    </aside>
  );
}
