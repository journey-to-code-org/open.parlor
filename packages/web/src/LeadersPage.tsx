// The parlor's leaderboard: everyone who plays here, at whichever game (the server's standings.ts).
// Overall, in parlor points; then each table game by wins; then each arcade game by its best runs,
// board by board. Anyone can take themselves off it.
import { useEffect, useState } from "react";
import { points as scorePoints } from "@journey-to-code/games";
import { ARCADE_LIST, GAME_LIST } from "./GamePicker";
import { loadName } from "./storage";

interface Overall {
  place: number;
  name: string;
  points: number;
  won: number;
  played: number;
  beat: number;
  arcade: number;
  games: number;
  me: boolean;
}
interface Standings {
  overall: Overall[];
  mine: Overall | null;
  tables: { game: string; rows: { name: string; played: number; won: number; beat: number; me: boolean }[] }[];
  arcade: { game: string; name: string; emoji: string; boards: { board: string; label: string; runs: { name: string; score: number; stage: string; place: number; at: number; me: boolean }[] }[] }[];
  hidden: boolean;
  points: { win: number; beat: number; arcadeTop: number };
}

const named = (id: string) => [...GAME_LIST, ...ARCADE_LIST].find((g) => g.id === id) ?? { id, name: id, emoji: "🎲" };
const MEDALS = ["🥇", "🥈", "🥉"];
const placeOf = (place: number) => MEDALS[place] ?? `${place + 1}`;

export function LeadersPage({ onLeave, onPick }: { onLeave: () => void; onPick: (game: never) => void }) {
  const [got, setGot] = useState<Standings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overall" | "tables" | "arcade">("overall");
  const [boards, setBoards] = useState<Record<string, string>>({});

  const load = () =>
    fetch("leaders", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: Standings) => setGot(body))
      .catch(() => setError("The leaderboard can't be reached just now."));
  useEffect(() => {
    void load();
  }, []);

  const hide = async (hidden: boolean) => {
    await fetch("leaders/hide", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ hidden }) }).catch(() => {});
    void load();
  };

  return (
    <main className="leaders">
      <header className="leaders-head">
        <button type="button" className="secondary" onClick={onLeave}>
          ← Back
        </button>
        <h1>🏆 The parlor's leaderboard</h1>
        <p className="leaders-sub">Everyone who plays here, at every game.</p>
      </header>
      <nav className="leaders-tabs" role="tablist" aria-label="Which board">
        {(
          [
            ["overall", "Overall"],
            ["tables", "Table games"],
            ["arcade", "Arcade"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "primary" : "secondary"} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {error && <p className="error">{error}</p>}
      {!got && !error && <p className="leaders-quiet">Fetching the standings…</p>}
      {got && tab === "overall" && (
        <section aria-label="Overall">
          <p className="leaders-how">
            Parlor points: {got.points.win} for a table game won, 1 more for every person you finish ahead of, and up to {got.points.arcadeTop} for a place in an arcade game's top {got.points.arcadeTop}.
          </p>
          {got.overall.length === 0 ? (
            <p className="leaders-quiet">Nobody on it yet. Finish a game at a table, or a run at the arcade, and you could be the first.</p>
          ) : (
            <ol className="leaders-list">
              {got.overall.map((r) => (
                <li key={r.place} className={r.me ? "mine" : ""}>
                  <span className="leaders-place">{placeOf(r.place)}</span>
                  <b>{r.me ? `${r.name} (you)` : r.name}</b>
                  <span className="leaders-points">{r.points} pts</span>
                  <small>
                    {r.won} won of {r.played} · {r.games} game{r.games === 1 ? "" : "s"}
                    {r.arcade ? ` · ${r.arcade} from the arcade` : ""}
                  </small>
                </li>
              ))}
            </ol>
          )}
          {got.mine && got.mine.place >= got.overall.length && (
            <p className="leaders-you">
              You: {placeOf(got.mine.place)} with {got.mine.points} points.
            </p>
          )}
        </section>
      )}
      {got && tab === "tables" && (
        <section aria-label="Table games">
          {got.tables.length === 0 && <p className="leaders-quiet">No table games finished yet.</p>}
          {got.tables
            .sort((a, b) => b.rows.reduce((n, r) => n + r.played, 0) - a.rows.reduce((n, r) => n + r.played, 0))
            .map((t) => (
              <article key={t.game} className="leaders-game">
                <h2>
                  <span aria-hidden="true">{named(t.game).emoji}</span> {named(t.game).name}
                  <button type="button" className="tool-link" onClick={() => onPick(t.game as never)}>
                    Play
                  </button>
                </h2>
                <ol className="leaders-list">
                  {t.rows.map((r, i) => (
                    <li key={r.name + i} className={r.me ? "mine" : ""}>
                      <span className="leaders-place">{placeOf(i)}</span>
                      <b>{r.me ? `${r.name} (you)` : r.name}</b>
                      <span className="leaders-points">{r.won} won</span>
                      <small>
                        of {r.played}
                        {r.beat ? ` · ahead of ${r.beat} ${r.beat === 1 ? "person" : "people"}` : ""}
                      </small>
                    </li>
                  ))}
                </ol>
              </article>
            ))}
        </section>
      )}
      {got && tab === "arcade" && (
        <section aria-label="Arcade">
          {got.arcade.length === 0 && <p className="leaders-quiet">No arcade runs yet. Finish one and it's sent here, checked by playing it again.</p>}
          {got.arcade.map((g) => {
            const board = g.boards.find((b) => b.board === boards[g.game]) ?? g.boards[0]!;
            return (
              <article key={g.game} className="leaders-game">
                <h2>
                  <span aria-hidden="true">{g.emoji}</span> {g.name}
                  <button type="button" className="tool-link" onClick={() => onPick(g.game as never)}>
                    Play
                  </button>
                </h2>
                {g.boards.length > 1 && (
                  <label className="leaders-board">
                    Rules{" "}
                    <select value={board.board} onChange={(e) => setBoards({ ...boards, [g.game]: e.target.value })}>
                      {g.boards.map((b) => (
                        <option key={b.board} value={b.board}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <ol className="leaders-list">
                  {board.runs.map((r) => (
                    <li key={r.place} className={r.me ? "mine" : ""}>
                      <span className="leaders-place">{placeOf(r.place)}</span>
                      <b>{r.me ? `${r.name} (you)` : r.name}</b>
                      <span className="leaders-points">{scorePoints(r.score)}</span>
                      <small>{r.stage}</small>
                    </li>
                  ))}
                </ol>
              </article>
            );
          })}
        </section>
      )}
      {got && (
        <footer className="leaders-foot">
          {!loadName() && <p>You'll show up under the name you play by: set one at a table first.</p>}
          {got.hidden ? (
            <p>
              You're off the leaderboard.{" "}
              <button type="button" className="tool-link" onClick={() => void hide(false)}>
                Put me back on it
              </button>
            </p>
          ) : (
            <p>
              Results are counted for everyone who plays here.{" "}
              <button type="button" className="tool-link" onClick={() => void hide(true)}>
                Take me off the leaderboard
              </button>
            </p>
          )}
        </footer>
      )}
    </main>
  );
}
