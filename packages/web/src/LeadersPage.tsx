// The parlor's leaderboard: everyone who plays here, at whichever game (the server's standings.ts).
// Overall, in parlor points; then each table game by wins; then each arcade game by its best runs,
// board by board. Every game also has a board of its own, longer (`game`). Anyone can take
// themselves off it.
import { useEffect, useState } from "react";
import { points as scorePoints } from "@journey-to-code/games";
import { ARCADE_LIST, GAME_LIST } from "./GamePicker";
import { OFF_THE_BOARD } from "./arcade/scores";
import { loadName } from "./storage";
import { boardUrl, ordinal, sendOn } from "./leaders";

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
interface TableRow {
  place: number;
  name: string;
  played: number;
  won: number;
  beat: number;
  me: boolean;
}
interface Run {
  id: string;
  name: string;
  score: number;
  stage: string;
  place: number;
  at: number;
  me: boolean;
}
interface Board {
  board: string;
  label: string;
  people: number;
  runs: Run[];
  mine?: Run | null;
}
/** One game's own board (GET leaders/game/<id>). */
type GameBoard = { game: string; hidden: boolean; week?: Week } & ({ kind: "table"; people: number; rows: TableRow[]; mine: TableRow | null } | { kind: "arcade"; name: string; emoji: string; boards: Board[] } | { kind: "empty" });
/** This week, and when it ends; `only` when the board is this week's alone. */
interface Week {
  id: number;
  ends: number;
  only: boolean;
}
/** "3 days left", "5 hours left". */
const left = (ends: number) => {
  const hours = Math.max(1, Math.round((ends - Date.now()) / 3_600_000));
  return hours >= 36 ? `${Math.round(hours / 24)} days left` : `${hours} hour${hours === 1 ? "" : "s"} left`;
};

/** All time, or this week (which starts again on Monday). */
function WhenPicker({ weekly, onWeekly, week }: { weekly: boolean; onWeekly: (weekly: boolean) => void; week?: Week }) {
  return (
    <div className="leaders-when" role="group" aria-label="Which time">
      <button type="button" className={weekly ? "secondary small" : "primary small"} aria-pressed={!weekly} onClick={() => onWeekly(false)}>
        All time
      </button>
      <button type="button" className={weekly ? "primary small" : "secondary small"} aria-pressed={weekly} onClick={() => onWeekly(true)}>
        This week
      </button>
      {weekly && week && <small>Starts again Monday: {left(week.ends)}.</small>}
    </div>
  );
}

interface Standings {
  week: Week;
  overall: Overall[];
  mine: Overall | null;
  tables: { game: string; people: number; rows: TableRow[] }[];
  arcade: { game: string; name: string; emoji: string; boards: Board[] }[];
  hidden: boolean;
  points: { win: number; beat: number; arcadeTop: number };
}

const named = (id: string) => [...GAME_LIST, ...ARCADE_LIST].find((g) => g.id === id) ?? { id, name: id, emoji: "🎲" };
const MEDALS = ["🥇", "🥈", "🥉"];
const placeOf = (place: number) => MEDALS[place] ?? `${place + 1}`;
const you = (r: { name: string; me: boolean }) => (r.me ? `${r.name} (you)` : r.name);
const percent = (won: number, played: number) => (played ? `${Math.round((won / played) * 100)}%` : "–");

function TableRows({ rows, full }: { rows: TableRow[]; full?: boolean }) {
  return (
    <ol className="leaders-list">
      {rows.map((r) => (
        <li key={r.place} className={r.me ? "mine" : ""}>
          <span className="leaders-place">{placeOf(r.place)}</span>
          <b>{you(r)}</b>
          <span className="leaders-points">{r.won} won</span>
          <small>
            of {r.played}
            {full ? ` (${percent(r.won, r.played)})` : ""}
            {r.beat ? ` · ahead of ${r.beat} ${r.beat === 1 ? "person" : "people"}` : ""}
          </small>
        </li>
      ))}
    </ol>
  );
}

function Runs({ runs, onRace }: { runs: Run[]; /** Race one of these runs: the same game, to beat it. */ onRace?: (id: string) => void }) {
  return (
    <ol className="leaders-list">
      {runs.map((r) => (
        <li key={r.place} className={r.me ? "mine" : ""}>
          <span className="leaders-place">{placeOf(r.place)}</span>
          <b>{you(r)}</b>
          <span className="leaders-points">{scorePoints(r.score)}</span>
          <small>
            {r.stage}
            {r.at ? ` · ${new Date(r.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}
            {onRace && !r.me && (
              <>
                {" · "}
                <button type="button" className="tool-link" onClick={() => onRace(r.id)}>
                  Race this run
                </button>
              </>
            )}
          </small>
        </li>
      ))}
    </ol>
  );
}

/** A choice of an arcade game's boards (one per set of rules and crew), and the one chosen. */
function useBoards(boards: Board[], key: string) {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const board = boards.find((b) => b.board === chosen[key]) ?? boards[0]!;
  const picker =
    boards.length > 1 ? (
      <label className="leaders-board">
        Rules{" "}
        <select value={board.board} onChange={(e) => setChosen({ ...chosen, [key]: e.target.value })}>
          {boards.map((b) => (
            <option key={b.board} value={b.board}>
              {b.label} ({b.people})
            </option>
          ))}
        </select>
      </label>
    ) : null;
  return { board, picker };
}

function ArcadeCard({ g, onGame, onPick, onRace }: { g: Standings["arcade"][number]; onGame: (game: string) => void; onPick: (game: never) => void; onRace: (game: string, id: string) => void }) {
  const { board, picker } = useBoards(g.boards, g.game);
  return (
    <article className="leaders-game">
      <h2>
        <span aria-hidden="true">{g.emoji}</span> {g.name}
        <button type="button" className="tool-link" onClick={() => onGame(g.game)}>
          Full board →
        </button>
        <button type="button" className="tool-link" onClick={() => onPick(g.game as never)}>
          Play
        </button>
      </h2>
      {picker}
      <Runs runs={board.runs} onRace={(id) => onRace(g.game, id)} />
    </article>
  );
}

function Foot({ hidden, onHide }: { hidden: boolean; onHide: (hidden: boolean) => void }) {
  return (
    <footer className="leaders-foot">
      {!loadName() && <p>You'll show up under the name you play by: set one at a table first.</p>}
      {hidden ? (
        <p>
          You're off the leaderboard.{" "}
          <button type="button" className="tool-link" onClick={() => onHide(false)}>
            Put me back on it
          </button>
        </p>
      ) : (
        <p>
          Results are counted for everyone who plays here.{" "}
          <button type="button" className="tool-link" onClick={() => onHide(true)}>
            Take me off the leaderboard
          </button>
        </p>
      )}
    </footer>
  );
}

const hideMe = (hidden: boolean) =>
  fetch("leaders/hide", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ hidden }) }).catch(() => {});

/** One game's own board: its top hundred, and where you stand. */
function OneGame({ game, onAll, onPick, onRace }: { game: string; onAll: () => void; onPick: (game: never) => void; onRace: (game: string, id: string) => void }) {
  const [got, setGot] = useState<GameBoard | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weekly, setWeekly] = useState(false);
  const load = () =>
    fetch(`leaders/game/${encodeURIComponent(game)}${weekly ? "?week=1" : ""}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: GameBoard) => setGot(body))
      .catch(() => setError("This game's board can't be reached just now."));
  useEffect(() => {
    void load();
  }, [game, weekly]);
  const g = got?.kind === "arcade" ? got : named(game);
  const boards = got?.kind === "arcade" ? got.boards : [];
  const { board, picker } = useBoards(boards.length ? boards : [{ board: "", label: "", people: 0, runs: [] }], game);
  return (
    <main className="leaders">
      <header className="leaders-head">
        <button type="button" className="secondary" onClick={onAll}>
          ← Every leaderboard
        </button>
        <h1>
          <span aria-hidden="true">{g.emoji}</span> {g.name} leaderboard
        </h1>
        <p className="leaders-sub">
          {got?.kind === "table" && `Everyone who's finished a game of ${g.name} here, by games won.`}
          {got?.kind === "arcade" && "Everyone's best run here, for each set of rules. Every run is checked by playing it again."}
          {got?.kind === "empty" && "Nobody on it yet."}{" "}
          <button type="button" className="tool-link" onClick={() => onPick(game as never)}>
            Play {g.name}
          </button>
        </p>
      </header>
      <WhenPicker weekly={weekly} onWeekly={setWeekly} week={got?.week} />
      {error && <p className="error">{error}</p>}
      {!got && !error && <p className="leaders-quiet">Fetching the board…</p>}
      {got?.kind === "empty" && <p className="leaders-quiet">{weekly ? `Nobody's played ${g.name} here this week. Be the first and you're top of it.` : `Finish a game of ${g.name} here and you'll be the first on its board.`}</p>}
      {got?.kind === "table" && (
        <section aria-label={`${g.name} leaderboard`}>
          <p className="leaders-how">
            {got.people} {got.people === 1 ? "person" : "people"} on it. Ties go to whoever finished ahead of more people.
          </p>
          <TableRows rows={got.rows} full />
          {got.mine && got.mine.place >= got.rows.length && (
            <p className="leaders-you">
              You: {placeOf(got.mine.place)} of {got.people}, {got.mine.won} won of {got.mine.played}.
            </p>
          )}
        </section>
      )}
      {got?.kind === "arcade" && (
        <section aria-label={`${g.name} leaderboard`}>
          {picker}
          <p className="leaders-how">
            {board.people} {board.people === 1 ? "person" : "people"} on this board.
          </p>
          <Runs runs={board.runs} onRace={(id) => onRace(game, id)} />
          {board.mine && board.mine.place >= board.runs.length && (
            <p className="leaders-you">
              You: {placeOf(board.mine.place)} of {board.people}, with {scorePoints(board.mine.score)}.
            </p>
          )}
        </section>
      )}
      {got && got.kind !== "empty" && (
        <p className="leaders-share">
          <button
            type="button"
            className="secondary"
            onClick={() => {
              const at = got.kind === "table" ? got.mine : board.mine;
              const text = at ? `I'm ${ordinal(at.place + 1)} at ${g.name} on the parlor's leaderboard${weekly ? " this week" : ""}. Think you can pass me?` : `The ${g.name} leaderboard on the parlor. Think you can get on it?`;
              void sendOn({ title: `${g.name} leaderboard`, text, url: boardUrl(game) }).then((how) => how === "copied" && setSent("Link copied"));
            }}
          >
            {sent ?? "Share this board"}
          </button>
        </p>
      )}
      {got && got.kind !== "empty" && (
        <Foot
          hidden={got.hidden}
          onHide={(hidden) => {
            void hideMe(hidden).then(load);
          }}
        />
      )}
    </main>
  );
}

export function LeadersPage({ game, onLeave, onPick, onGame, onRace }: { game?: string; onLeave: () => void; onPick: (game: never) => void; /** Open one game's board; none for the whole leaderboard. */ onGame: (game?: string) => void; /** Race a run on it. */ onRace: (game: string, id: string) => void }) {
  if (game) return <OneGame game={game} onAll={() => onGame()} onPick={onPick} onRace={onRace} />;
  return <Everyone onLeave={onLeave} onPick={onPick} onGame={onGame} onRace={onRace} />;
}

function Everyone({ onLeave, onPick, onGame, onRace }: { onLeave: () => void; onPick: (game: never) => void; onGame: (game: string) => void; onRace: (game: string, id: string) => void }) {
  const [got, setGot] = useState<Standings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overall" | "tables" | "arcade">("overall");
  const [weekly, setWeekly] = useState(false);

  const load = () =>
    fetch(weekly ? "leaders?week=1" : "leaders", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: Standings) => setGot(body))
      .catch(() => setError("The leaderboard can't be reached just now."));
  useEffect(() => {
    void load();
  }, [weekly]);

  // Every game's own board, to jump to: the ones with anyone on them first, then the rest.
  const onBoards = new Set([...(got?.tables ?? []).map((t) => t.game), ...(got?.arcade ?? []).map((g) => g.game)]);
  const every = [...GAME_LIST, ...ARCADE_LIST.filter((g) => !OFF_THE_BOARD.has(g.id))].sort((a, b) => Number(onBoards.has(b.id)) - Number(onBoards.has(a.id)) || a.name.localeCompare(b.name));

  return (
    <main className="leaders">
      <header className="leaders-head">
        <button type="button" className="secondary" onClick={onLeave}>
          ← Back
        </button>
        <h1>🏆 The parlor's leaderboard</h1>
        <p className="leaders-sub">Everyone who plays here, at every game.</p>
        <label className="leaders-board">
          A game's own board{" "}
          <select value="" onChange={(e) => e.target.value && onGame(e.target.value)}>
            <option value="">Choose a game…</option>
            {every.map((g) => (
              <option key={g.id} value={g.id}>
                {g.emoji} {g.name}
                {onBoards.has(g.id) ? "" : " (nobody yet)"}
              </option>
            ))}
          </select>
        </label>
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
      <WhenPicker weekly={weekly} onWeekly={setWeekly} week={got?.week} />
      {error && <p className="error">{error}</p>}
      {!got && !error && <p className="leaders-quiet">Fetching the standings…</p>}
      {got && tab === "overall" && (
        <section aria-label="Overall">
          <p className="leaders-how">
            Parlor points: {got.points.win} for a table game won, 1 more for every person you finish ahead of, and up to {got.points.arcadeTop} for a place in an arcade game's top {got.points.arcadeTop}.
          </p>
          {got.overall.length === 0 ? (
            <p className="leaders-quiet">{weekly ? "Nobody on it yet this week: it's anyone's. Finish a game or a run and you're top of it." : "Nobody on it yet. Finish a game at a table, or a run at the arcade, and you could be the first."}</p>
          ) : (
            <ol className="leaders-list">
              {got.overall.map((r) => (
                <li key={r.place} className={r.me ? "mine" : ""}>
                  <span className="leaders-place">{placeOf(r.place)}</span>
                  <b>{you(r)}</b>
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
          {[...got.tables]
            .sort((a, b) => b.people - a.people)
            .map((t) => (
              <article key={t.game} className="leaders-game">
                <h2>
                  <span aria-hidden="true">{named(t.game).emoji}</span> {named(t.game).name}
                  <button type="button" className="tool-link" onClick={() => onGame(t.game)}>
                    Full board{t.people > t.rows.length ? ` (${t.people})` : ""} →
                  </button>
                  <button type="button" className="tool-link" onClick={() => onPick(t.game as never)}>
                    Play
                  </button>
                </h2>
                <TableRows rows={t.rows} />
              </article>
            ))}
        </section>
      )}
      {got && tab === "arcade" && (
        <section aria-label="Arcade">
          {got.arcade.length === 0 && <p className="leaders-quiet">No arcade runs yet. Finish one and it's sent here, checked by playing it again.</p>}
          {got.arcade.map((g) => (
            <ArcadeCard key={g.game} g={g} onGame={onGame} onPick={onPick} onRace={onRace} />
          ))}
        </section>
      )}
      {got && (
        <Foot
          hidden={got.hidden}
          onHide={(hidden) => {
            void hideMe(hidden).then(load);
          }}
        />
      )}
    </main>
  );
}
