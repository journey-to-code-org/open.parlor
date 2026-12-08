// The parlor's leaderboard: everyone who plays here, at whichever game (the server's standings.ts).
// Overall, in parlor points; then each table game by wins; then each arcade game by its best runs,
// board by board. Every game also has a board of its own, longer (`game`). Anyone can take
// themselves off it.
import { createContext, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { points as scorePoints } from "@journey-to-code/games";
import { ARCADE_LIST, GAME_LIST } from "./GamePicker";
import { OFF_THE_BOARD } from "./arcade/scores";
import { loadName } from "./storage";
import { boardUrl, loadView, ordinal, renameOnLeaders, saveView, sendOn } from "./leaders";
import { saveName } from "./storage";
import { useOnline } from "./offline";
import { NotifyButton } from "./NotifyButton";

interface Overall {
  place: number;
  name: string;
  crown?: boolean;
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
  crown?: boolean;
  played: number;
  won: number;
  beat: number;
  me: boolean;
}
interface Run {
  id: string;
  name: string;
  crown?: boolean;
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

interface HallWeek {
  week: number;
  overall: { name: string; points: number }[];
  games: { game: string; name: string; what: string }[];
}
interface Standings {
  week: Week;
  hall?: HallWeek[];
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
/** A name on a board: last week's winner wears a crown all this week. */
const you = (r: { name: string; me: boolean; crown?: boolean }) => `${r.crown ? "👑 " : ""}${r.me ? `${r.name} (you)` : r.name}`;
/** The Monday a week starts on, as "1 Dec". */
const weekStart = (week: number) => new Date((week * 7 - 3) * 86_400_000).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

/** Weeks gone: who topped them, overall and game by game. */
function Hall({ weeks }: { weeks: HallWeek[] }) {
  if (!weeks.length) return null;
  return (
    <section className="leaders-hall" aria-label="Hall of fame">
      <h2>🏛️ Hall of fame</h2>
      <p className="leaders-how">Each week's winners, kept. Last week's wear a 👑 all this week.</p>
      {weeks.map((w) => (
        <details key={w.week} open={w === weeks[0]}>
          <summary>
            Week of {weekStart(w.week)}: {w.overall.map((r, i) => `${MEDALS[i]} ${r.name}`).join("  ")}
          </summary>
          <ul>
            {w.games.map((g) => (
              <li key={g.game}>
                <span aria-hidden="true">{named(g.game).emoji}</span> {named(g.game).name}: <b>{g.name}</b> <small>{g.what}</small>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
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

/** What can be done with a run on a board: race it, or watch it. App's, given to the page. */
const RunActs = createContext<{ race: (game: string, id: string) => void; watch: (game: string, id: string) => Promise<boolean> } | null>(null);

function Runs({ runs, game }: { runs: Run[]; game: string }) {
  const acts = useContext(RunActs);
  // A run whose moves couldn't be fetched (or opened, in an older browser).
  const [unwatchable, setUnwatchable] = useState<string | null>(null);
  const [fetching, setFetching] = useState<string | null>(null);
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
            {acts && (
              <>
                {" · "}
                {unwatchable === r.id ? (
                  "can't be watched just now"
                ) : fetching === r.id ? (
                  "fetching its moves…"
                ) : (
                  <button
                    type="button"
                    className="tool-link"
                    onClick={() => {
                      setFetching(r.id);
                      void acts.watch(game, r.id).then((ok) => {
                        setFetching(null);
                        if (!ok) setUnwatchable(r.id);
                      });
                    }}
                  >
                    Watch
                  </button>
                )}
                {!r.me && (
                  <>
                    {" · "}
                    <button type="button" className="tool-link" onClick={() => acts.race(game, r.id)}>
                      Race this run
                    </button>
                  </>
                )}
              </>
            )}
          </small>
        </li>
      ))}
    </ol>
  );
}

/**
 * While your own row is off the screen, a bar along the bottom says where you are and takes you
 * there. `deps`: what changes the rows (a new board, a new tab).
 */
function MeBar({ deps }: { deps: unknown[] }) {
  const [row, setRow] = useState<HTMLElement | null>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const mine = document.querySelector<HTMLElement>("main.leaders li.mine");
    setRow(mine);
    if (!mine || typeof IntersectionObserver === "undefined") return setAway(false);
    const watch = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting));
    watch.observe(mine);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  if (!row || !away) return null;
  return (
    <div className="leaders-me-bar" role="status">
      <span>
        You're {row.querySelector(".leaders-place")?.textContent ?? ""} on this board
      </span>
      <button type="button" className="primary small" onClick={() => row.scrollIntoView({ behavior: "smooth", block: "center" })}>
        Jump to me
      </button>
    </div>
  );
}

/** A choice of an arcade game's boards (one per set of rules and crew), and the one chosen. */
function useBoards(boards: Board[], key: string) {
  // The rules looked at last for this game, remembered (leaders.ts).
  const [chosen, setChosen] = useState<Record<string, string>>(() => loadView().boards);
  const board = boards.find((b) => b.board === chosen[key]) ?? boards[0]!;
  const picker =
    boards.length > 1 ? (
      <label className="leaders-board">
        Rules{" "}
        <select value={board.board} onChange={(e) => {
            const next = { ...chosen, [key]: e.target.value };
            setChosen(next);
            saveView({ boards: next });
          }}>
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

function ArcadeCard({ g, onGame, onPick }: { g: Standings["arcade"][number]; onGame: (game: string) => void; onPick: (game: never) => void }) {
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
      <Runs runs={board.runs} game={g.game} />
    </article>
  );
}

function Foot({ hidden, onHide, onRenamed }: { hidden: boolean; onHide: (hidden: boolean) => void; /** After a new name: the board again. */ onRenamed: () => void }) {
  const [name, setName] = useState(loadName());
  const [editing, setEditing] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const rename = async (e: FormEvent) => {
    e.preventDefault();
    const next = name.trim();
    if (!next) return;
    const ok = await renameOnLeaders(next);
    if (!ok) return setSaid("That name can't go on the leaderboard. Try another.");
    saveName(next);
    setEditing(false);
    setSaid(`You're ${next} now, on everything already on the leaderboard too.`);
    onRenamed();
  };
  return (
    <footer className="leaders-foot">
      {editing ? (
        <form className="leaders-rename" onSubmit={(e) => void rename(e)}>
          <label>
            Show me as{" "}
            <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} autoFocus />
          </label>{" "}
          <button type="submit" className="primary small">
            Save
          </button>{" "}
          <button type="button" className="tool-link" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <p>
          {loadName() ? <>You're on it as <b>{loadName()}</b>. </> : "You'll show up under the name you play by. "}
          <button type="button" className="tool-link" onClick={() => setEditing(true)}>
            {loadName() ? "Change my name" : "Choose a name"}
          </button>
        </p>
      )}
      {said && <p>{said}</p>}
      {/* A buzz on this phone when someone passes you (the server sends at most one every few hours). */}
      {!hidden && <NotifyButton what="someone passes you on the leaderboard" />}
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

/**
 * Why the board isn't here, and a way to try again: offline (it comes back by itself once the
 * device is online), or the server didn't answer.
 */
function Unreached({ what, onRetry }: { what: string; onRetry: () => void }) {
  const online = useOnline();
  const was = useRef(online);
  useEffect(() => {
    // Only when the device comes back online.
    if (online && !was.current) onRetry();
    was.current = online;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);
  return (
    <div className="leaders-unreached" role="status">
      <p>{online ? `${what} can't be reached just now.` : `You're offline: ${what.toLowerCase()} needs the internet. It'll come back by itself once you're online.`}</p>
      {online && (
        <button type="button" className="secondary small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

const hideMe = (hidden: boolean) =>
  fetch("leaders/hide", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ hidden }) }).catch(() => {});

/** One game's own board: its top hundred, and where you stand. */
function OneGame({ game, onAll, onPick }: { game: string; onAll: () => void; onPick: (game: never) => void }) {
  const [got, setGot] = useState<GameBoard | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weekly, setWeekly] = useState(() => loadView().weekly);
  const load = () =>
    fetch(`leaders/game/${encodeURIComponent(game)}${weekly ? "?week=1" : ""}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: GameBoard) => (setGot(body), setError(null)))
      .catch(() => setError("This game's board"));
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
      <WhenPicker weekly={weekly} onWeekly={(w) => (setWeekly(w), saveView({ weekly: w }))} week={got?.week} />
      <MeBar deps={[got, board.board]} />
      {error && !got && <Unreached what={error} onRetry={() => void load()} />}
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
          <Runs runs={board.runs} game={game} />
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
          onRenamed={() => void load()}
        />
      )}
    </main>
  );
}

export function LeadersPage({ game, onLeave, onPick, onGame, onRace, onWatch }: { game?: string; onLeave: () => void; onPick: (game: never) => void; /** Open one game's board; none for the whole leaderboard. */ onGame: (game?: string) => void; /** Race a run on it. */ onRace: (game: string, id: string) => void; /** Watch a run on it played again. */ onWatch: (game: string, id: string) => Promise<boolean> }) {
  return <RunActs.Provider value={{ race: onRace, watch: onWatch }}>{game ? <OneGame game={game} onAll={() => onGame()} onPick={onPick} /> : <Everyone onLeave={onLeave} onPick={onPick} onGame={onGame} />}</RunActs.Provider>;
}

function Everyone({ onLeave, onPick, onGame }: { onLeave: () => void; onPick: (game: never) => void; onGame: (game: string) => void }) {
  const [got, setGot] = useState<Standings | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Opened where it was left (leaders.ts).
  const [tab, setTabNow] = useState(() => loadView().tab);
  const [weekly, setWeeklyNow] = useState(() => loadView().weekly);
  const setTab = (tab: "overall" | "tables" | "arcade") => (setTabNow(tab), saveView({ tab }));
  const setWeekly = (weekly: boolean) => (setWeeklyNow(weekly), saveView({ weekly }));

  const load = () =>
    fetch(weekly ? "leaders?week=1" : "leaders", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: Standings) => (setGot(body), setError(null)))
      .catch(() => setError("The leaderboard"));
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
      <MeBar deps={[got, tab]} />
      {error && !got && <Unreached what={error} onRetry={() => void load()} />}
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
          {!weekly && <Hall weeks={got.hall ?? []} />}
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
            <ArcadeCard key={g.game} g={g} onGame={onGame} onPick={onPick} />
          ))}
        </section>
      )}
      {got && (
        <Foot
          hidden={got.hidden}
          onHide={(hidden) => {
            void hideMe(hidden).then(load);
          }}
          onRenamed={() => void load()}
        />
      )}
    </main>
  );
}
