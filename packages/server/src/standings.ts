// The parlor's leaderboard: everyone, at whichever game. Two kinds of result go into it.
//
// - Tables (Spades, Palace, and every kit game): when a table finishes, each person at it (a bot
//   isn't anyone) is counted: a game played, a win if they won, and the players they finished
//   ahead of. Wherever the table was: a house's, the lobby's, a link's.
// - Arcade runs: a finished run sent in (POST /leaders/runs) is played again here like a house's
//   (scores.ts), and each person's best is kept, per game and per set of rules and crew.
//
// Out of those, one standing across the lot, in parlor points:
//   a table won: 3; and 1 for every person (not bot) finished ahead of;
//   an arcade game: a place in its top ten on any of its boards: 10 for the top down to 1 (the
//   best place each person has in each game counts once).
//
// A person is the browser's player (its cookie), named by the name they played under. Anyone can
// take themselves off it (POST /leaders/hide), and back on.
import * as Games from "@journey-to-code/games";
import { ARCADE_GAMES, arcadeGame, isArcadeGame, KIT_GAMES, type ArcadeGameId } from "@journey-to-code/games";
import { newPlayerId, playerCookie, playerOf } from "@journey-to-code/rooms/server";
import { checkRun, packLog } from "./scores.js";
import { nameOk } from "./names.js";

interface Sync {
  write(collection: string, key: string, fields: Record<string, unknown>): Promise<unknown>;
  documents(): Promise<{ get(collection: string, key: string): Record<string, unknown> | undefined }>;
}

/** One person's tables, game by game. */
export interface TableLine {
  played: number;
  won: number;
  /** People (not bots) they finished ahead of. */
  beat: number;
}
interface Person {
  name: string;
  /** When they last finished something (ms). */
  at: number;
  tables: Record<string, TableLine>;
  /** This week's tables only (`weekOf`): last week's are let go when a new one starts. */
  week?: { id: number; tables: Record<string, TableLine> };
}
/** An arcade run that was checked and kept. */
export interface KeptRun {
  /** For a link to race it (`?race=<game>/<id>`). Runs kept before ids were given get one from when and how they were played. */
  id?: string;
  player: string;
  name: string;
  score: number;
  board: string;
  rules: Record<string, unknown>;
  seats: number;
  seed: number;
  stage: string;
  at: number;
}

/** The week a time falls in, counted from the epoch, each starting Monday 00:00 UTC. */
export const weekOf = (ms: number) => Math.floor((ms / 86_400_000 + 3) / 7);
/** When a week ends (ms): the next Monday 00:00 UTC. */
export const weekEnds = (week: number) => ((week + 1) * 7 - 3) * 86_400_000;

/**
 * What a board is called: the rules' name, then what's been changed from that preset ("Standard ·
 * Map: Caves, Lives 5"), then the crew. Two boards with the same preset name tell apart.
 */
export function boardLabel(game: ArcadeGameId, rules: Record<string, unknown>, seats: number): string {
  const g = arcadeGame(game);
  const name = (typeof rules.name === "string" && rules.name ? rules.name : "Custom rules") + (typeof rules.day === "string" && rules.day ? ` · ${rules.day}` : "");
  const preset = g?.presets.find((p) => (p as { id?: unknown }).id === rules.id && p.name === rules.name) ?? g?.presets.find((p) => p.name === rules.name);
  const changed = preset && g
    ? g.fields
        .filter((f) => f.key !== "name" && f.key !== "id" && JSON.stringify(rules[f.key]) !== JSON.stringify((preset as Record<string, unknown>)[f.key]))
        .map((f) => {
          const v = rules[f.key];
          if (f.kind === "toggle") return `${f.label}: ${v ? "on" : "off"}`;
          if (f.kind === "choice") return `${f.label}: ${f.options.find(([o]) => o === v)?.[1] ?? String(v)}`;
          return `${f.label} ${String(v)}`;
        })
    : [];
  // Tower of Ryan's named fields aren't among its rule fields: they're chosen on the setup page.
  const maps = (Games as unknown as { BULWARK_MAPS?: Record<string, { label: string }> }).BULWARK_MAPS;
  if (typeof rules.map === "string" && rules.map && !g?.fields.some((f) => f.key === "map")) changed.unshift(maps?.[rules.map]?.label ?? rules.map);
  return [name, ...(changed.length > 3 ? [...changed.slice(0, 3), `${changed.length - 3} more`] : changed), ...(seats > 1 ? [`${seats} seats`] : [])].join(" · ");
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** A kept run's id, for a link to race it. */
export const runIdOf = (r: KeptRun) => r.id ?? `${r.at.toString(36)}${(r.seed >>> 0).toString(36)}`;

/** How a table finished, seat by seat: its place (0 first; partners share one) and whether it won. */
export interface Finish {
  places: number[];
  won: boolean[];
}

/** The most people kept, the most runs kept for a game, how many places on a board score. */
const PEOPLE = 5000;
const RUNS = 400;
/** However full the list, each board keeps its top this many, so a board of small scores (a daily run's) isn't pushed off by big ones. */
const BOARD_KEEPS = 10;
/** A daily run's board is kept this many days after its day. */
const DAILY_DAYS = 14;

/**
 * The runs worth keeping, best first: daily boards past their fortnight let go, every board's top
 * `BOARD_KEEPS` kept whatever, and the rest by score up to `RUNS` all told.
 */
export function keepRuns(list: KeptRun[], now: number): KeptRun[] {
  const oldest = new Date(now - DAILY_DAYS * 86_400_000).toISOString().slice(0, 10);
  const fresh = list.filter((r) => typeof r.rules.day !== "string" || r.rules.day >= oldest);
  const byScore = [...fresh].sort((a, b) => b.score - a.score || a.at - b.at);
  const seen = new Map<string, number>();
  const kept = new Set<KeptRun>();
  for (const run of byScore) {
    const n = seen.get(run.board) ?? 0;
    if (n < BOARD_KEEPS) kept.add(run);
    seen.set(run.board, n + 1);
  }
  for (const run of byScore) if (kept.size < RUNS) kept.add(run);
  return byScore.filter((r) => kept.has(r));
}
const TOP = 10;
/** Parlor points. */
export const POINTS = { win: 3, beat: 1, arcade: (place: number) => Math.max(0, TOP - place) };

/**
 * How a finished table's seats came out, from its summary: Spades by the winning side; Palace by
 * the order they went out; a kit game by its own order and winners. Null for anything else (an
 * arcade game played at a table is everyone on one side).
 */
export function finishOf(summary: unknown, seats: number): Finish | null {
  const s = summary as Record<string, unknown> | null;
  if (!s) return null;
  // Spades: two sides, seats 0 and 2 against 1 and 3.
  if ((s.winner === 0 || s.winner === 1) && s.phase === "finished" && !("game" in s)) {
    const won = Array.from({ length: seats }, (_, i) => i % 2 === s.winner);
    return { won, places: won.map((w) => (w ? 0 : 1)) };
  }
  // Palace: out first is first; the one left with cards is last.
  if (s.game === "palace" && s.phase === "finished" && Array.isArray(s.finished) && typeof s.loser === "number") {
    const order = [...(s.finished as number[]), s.loser];
    const places = Array.from({ length: seats }, (_, i) => Math.max(0, order.indexOf(i)));
    return { places, won: places.map((p) => p === 0) };
  }
  // A kit game: its order best to worst (partners together), and its winners.
  if (s.over === true && Array.isArray(s.order)) {
    const order = s.order as number[];
    const winners = Array.isArray(s.winners) ? (s.winners as number[]) : order.slice(0, 1);
    // Partners finish together: winners first, everyone else after.
    const places = Array.from({ length: seats }, (_, i) => {
      if (s.teams) return winners.includes(i) ? 0 : 1;
      const at = order.indexOf(i);
      return at < 0 ? seats : at;
    });
    return { places, won: Array.from({ length: seats }, (_, i) => winners.includes(i)) };
  }
  return null;
}

/** A week gone, remembered: its top three overall, and each game's best. Names only. */
export interface HallWeek {
  week: number;
  overall: { name: string; points: number }[];
  games: { game: string; name: string; what: string }[];
}
/** Who held the top of each board last week (player ids, never shown): for their 👑 this week. */
interface Crowns {
  week: number;
  overall: string | null;
  games: Record<string, string>;
}
/** Weeks kept in the hall of fame. */
const HALL = 12;
/** The least time between two "you've been passed" notices to one person. */
const PASSED_EVERY_MS = 6 * 60 * 60_000;

/** Somebody's place on a board taken: the one just passed, if it was someone else. `before` and `after` are player ids, best first. */
export function passedBy(before: string[], after: string[], who: string): string | null {
  const at = after.indexOf(who);
  const next = after[at + 1];
  if (at < 0 || !next || next === who) return null;
  const was = before.indexOf(who);
  const theirs = before.indexOf(next);
  // The one now below was on the board, ahead of them (or they weren't on it), and now isn't.
  return theirs >= 0 && (was < 0 || was > theirs) ? next : null;
}

export function createStandings(sync: Sync, { blockedWords = [] as string[], now = Date.now, notify }: { blockedWords?: string[]; now?: () => number; /** A phone's notice to a player (push.ts), for "someone passed you". */ notify?: (player: string, notice: { title: string; body: string; url: string; tag?: string }) => Promise<unknown> } = {}) {
  const people = async (): Promise<Record<string, Person>> => ((await sync.documents()).get("standings", "people")?.people as Record<string, Person> | undefined) ?? {};
  const hidden = async (): Promise<string[]> => ((await sync.documents()).get("standings", "hidden")?.players as string[] | undefined) ?? [];
  const runsOf = async (game: ArcadeGameId): Promise<KeptRun[]> => ((await sync.documents()).get("standings", `arcade/${game}`)?.runs as KeptRun[] | undefined) ?? [];
  const named = (name: unknown) => {
    const n = typeof name === "string" ? name.trim().slice(0, 24) : "";
    return n && nameOk(n, blockedWords) ? n : "";
  };
  // One write at a time: a finished table and a run sent in at once would each overwrite the other.
  let queue = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>) => {
    const done = queue.then(work);
    queue = done.then(
      () => undefined,
      () => undefined,
    );
    return done;
  };

  /** This week's best runs of a game, a board each per person; none once the week is over. */
  const weekRunsOf = async (game: ArcadeGameId, week: number): Promise<KeptRun[]> => {
    const doc = (await sync.documents()).get("standings", `arcade-week/${game}`);
    return doc?.week === week ? ((doc.runs as KeptRun[] | undefined) ?? []) : [];
  };

  const crownsOf = async (): Promise<Crowns | null> => ((await sync.documents()).get("standings", "crowns") as Crowns | undefined) ?? null;
  const hallOf = async (): Promise<HallWeek[]> => ((await sync.documents()).get("standings", "hall")?.weeks as HallWeek[] | undefined) ?? [];

  /**
   * A new week: last week's board kept in the hall of fame, and its winners crowned, before
   * anything this week is written over it. Done once, by whatever comes first in the new week.
   */
  async function archiveIfDue() {
    const week = weekOf(now());
    const crowns = await crownsOf();
    if (crowns && crowns.week >= week) return;
    const last = await collect(null, week - 1, true);
    const games: HallWeek["games"] = [];
    for (const t of last.tables) if (t.rows[0]) games.push({ game: t.game, name: t.rows[0].name, what: `${t.rows[0].won} won` });
    for (const g of last.arcade) {
      const top = g.boards[0]?.runs[0];
      if (top) games.push({ game: g.game, name: top.name, what: `${top.score.toLocaleString("en-GB")} (${g.boards[0]!.label})` });
    }
    if (last.overall.length) {
      const weeks = [{ week: week - 1, overall: last.overall.slice(0, 3).map((r) => ({ name: r.name, points: r.points })), games }, ...(await hallOf()).filter((w) => w.week !== week - 1)].slice(0, HALL);
      await sync.write("standings", "hall", { weeks, deleted: false });
    }
    await sync.write("standings", "crowns", { week, overall: last.ids.overall, games: last.ids.games, deleted: false });
  }

  /** A table game's board, best first, as player ids. */
  const tableOrder = (all: Record<string, Person>, game: string) =>
    Object.entries(all)
      .flatMap(([player, p]) => (p.tables[game] ? [{ player, name: p.name, ...p.tables[game]! }] : []))
      .sort((a, b) => b.won - a.won || b.beat - a.beat || a.played - b.played || a.name.localeCompare(b.name))
      .map((r) => r.player);

  /** "Bo passed you at Hearts": to a phone that said yes, at most once every few hours. Never waited for. */
  function tellPassed(player: string, by: string, game: string, place: number, url: string) {
    if (!notify) return;
    void (async () => {
      const told = ((await sync.documents()).get("standings", "told")?.at as Record<string, number> | undefined) ?? {};
      if (now() - (told[player] ?? 0) < PASSED_EVERY_MS) return;
      await sync.write("standings", "told", { at: { ...told, [player]: now() }, deleted: false });
      const what = isArcadeGame(game) ? arcadeGame(game)!.name : (KIT_GAMES.find((g) => g.id === game)?.name ?? (game === "palace" ? "Palace" : game === "spades" ? "Spades" : game));
      await notify(player, { title: `🏆 ${by} passed you at ${what}`, body: `You're ${ordinal(place + 1)} now. ${isArcadeGame(game) ? "Race their run and take it back?" : "Win one and take it back?"}`, url: `/${url}`, tag: `passed:${game}` });
    })().catch((e) => console.error("standings: telling", e));
  }

  /** Every standing, in full (`me` marks the asker's own lines). With `week`, that week's only. */
  async function collect(me: string | null, week?: number, archiving = false) {
    const [all, off] = [await people(), new Set(await hidden())];
    // Last week's winners wear a crown this week (not on the board being archived).
    const crowns = archiving ? null : await crownsOf();
    const crowned = (player: string, game?: string) => !!crowns && crowns.week === weekOf(now()) && (game ? crowns.games[game] === player : crowns.overall === player);
    const overall = new Map<string, { name: string; points: number; won: number; played: number; beat: number; arcade: number; games: Set<string> }>();
    const line = (player: string, name: string) => {
      let l = overall.get(player);
      if (!l) overall.set(player, (l = { name, points: 0, won: 0, played: 0, beat: 0, arcade: 0, games: new Set() }));
      return l;
    };
    const tables: Record<string, { player: string; name: string; played: number; won: number; beat: number }[]> = {};
    for (const [player, p] of Object.entries(all)) {
      if (off.has(player)) continue;
      const counted = week === undefined ? p.tables : p.week?.id === week ? p.week.tables : {};
      for (const [game, t] of Object.entries(counted)) {
        const l = line(player, p.name);
        l.played += t.played;
        l.won += t.won;
        l.beat += t.beat;
        l.points += t.won * POINTS.win + t.beat * POINTS.beat;
        l.games.add(game);
        (tables[game] ??= []).push({ player, name: p.name, ...t });
      }
    }
    const arcade: { game: string; name: string; emoji: string; boards: { board: string; label: string; runs: (Omit<KeptRun, "player" | "rules" | "board"> & { me: boolean; place: number; crown: boolean })[] }[] }[] = [];
    // Who's top of each game (of its busiest board, for an arcade game): crowned next week.
    const tops: Record<string, string> = {};
    for (const g of ARCADE_GAMES) {
      const runs = (week === undefined ? await runsOf(g.id) : await weekRunsOf(g.id, week)).filter((r) => !off.has(r.player));
      if (!runs.length) continue;
      const boards = new Map<string, KeptRun[]>();
      for (const r of runs) (boards.get(r.board) ?? boards.set(r.board, []).get(r.board)!).push(r);
      // The best place each person has in this game, over its boards: that's what counts overall.
      const bestPlace = new Map<string, number>();
      const shown = [...boards.entries()]
        .map(([board, list]) => {
          const ranked = list.sort((a, b) => b.score - a.score || a.at - b.at);
          ranked.forEach((r, place) => bestPlace.set(r.player, Math.min(bestPlace.get(r.player) ?? TOP, place)));
          return { board, label: boardLabel(g.id, ranked[0]!.rules, ranked[0]!.seats), rules: ranked[0]!.rules, seats: ranked[0]!.seats, runs: ranked.map(({ player, rules: _r, board: _b, ...r }, place) => ({ ...r, id: runIdOf({ player, rules: _r, board: _b, ...r }), place, me: player === me, crown: crowned(player, g.id) })), size: list.length, top: ranked[0]!.player };
        })
        .sort((a, b) => b.size - a.size)
        .map(({ size: _s, top, ...b }, i) => {
          if (i === 0) tops[g.id] = top;
          return b;
        });
      for (const [player, place] of bestPlace) {
        const r = runs.find((x) => x.player === player)!;
        const l = line(player, all[player]?.name ?? r.name);
        l.arcade += POINTS.arcade(place);
        l.points += POINTS.arcade(place);
        l.games.add(g.id);
      }
      arcade.push({ game: g.id, name: g.name, emoji: g.emoji, boards: shown });
    }
    const ranked = [...overall.entries()]
      .filter(([, l]) => l.points > 0 || l.played > 0)
      .sort((a, b) => b[1].points - a[1].points || b[1].won - a[1].won || a[1].name.localeCompare(b[1].name))
      .map(([player, l], place) => ({ place, name: l.name, points: l.points, won: l.won, played: l.played, beat: l.beat, arcade: l.arcade, games: l.games.size, me: player === me, crown: crowned(player), player }));
    for (const [game, rows] of Object.entries(tables)) {
      rows.sort((a, b) => b.won - a.won || b.beat - a.beat || a.played - b.played || a.name.localeCompare(b.name));
      if (rows[0]) tops[game] = rows[0].player;
    }
    return {
      // Player ids stay in here (for the crowns, and who's passed whom): never in what a page gets.
      ids: { overall: ranked[0]?.player ?? null, games: tops },
      overall: ranked.map(({ player: _p, ...r }) => r),
      tables: Object.entries(tables).map(([game, rows]) => ({
        game,
        rows: rows.map(({ player, ...r }, place) => ({ place, ...r, me: player === me, crown: crowned(player, game) })),
      })),
      arcade,
      hidden: me ? off.has(me) : false,
      points: { win: POINTS.win, beat: POINTS.beat, arcadeTop: TOP },
      // This week, and when it ends: the weekly board starts again then.
      week: { id: weekOf(now()), ends: weekEnds(weekOf(now())), only: week !== undefined },
    };
  }

  /** The front of the leaderboard: the top hundred overall, and the top of each game's board. */
  async function standings(me: string | null, week?: number) {
    const { ids: _ids, ...all } = await collect(me, week);
    return {
      ...all,
      // Weeks gone: their top three, and each game's best.
      hall: week === undefined ? (await hallOf()).slice(0, 4) : [],
      overall: all.overall.slice(0, 100),
      // Where the asker stands, if past the hundred shown.
      mine: all.overall.find((r) => r.me) ?? null,
      tables: all.tables.map((t) => ({ ...t, people: t.rows.length, rows: t.rows.slice(0, 10) })),
      arcade: all.arcade.map((g) => ({ ...g, boards: g.boards.map((b) => ({ ...b, people: b.runs.length, runs: b.runs.slice(0, 10) })) })),
    };
  }

  /**
   * Where the asker stands, everywhere they're on the leaderboard, and who's just ahead: for the
   * front page's "Bo passed you" and "2 more wins to pass Ann". `key` names the board.
   */
  async function mine(me: string | null) {
    if (!me) return { places: [] };
    const all = await collect(me);
    type Place = { key: string; game: string; label: string; place: number; people: number; ahead: { name: string; need: number; unit: "points" | "wins" } | null };
    const places: Place[] = [];
    const o = all.overall.findIndex((r) => r.me);
    if (o >= 0) {
      const a = all.overall[o - 1];
      places.push({ key: "overall", game: "", label: "Overall", place: o, people: all.overall.length, ahead: a ? { name: a.name, need: a.points - all.overall[o]!.points + 1, unit: "points" } : null });
    }
    for (const t of all.tables) {
      const i = t.rows.findIndex((r) => r.me);
      if (i < 0) continue;
      const a = t.rows[i - 1];
      places.push({ key: `t:${t.game}`, game: t.game, label: "", place: i, people: t.rows.length, ahead: a ? { name: a.name, need: Math.max(1, a.won - t.rows[i]!.won + 1), unit: "wins" } : null });
    }
    for (const g of all.arcade)
      for (const b of g.boards) {
        const i = b.runs.findIndex((r) => r.me);
        if (i < 0) continue;
        const a = b.runs[i - 1];
        places.push({ key: `a:${g.game}:${b.board}`, game: g.game, label: g.boards.length > 1 ? b.label : "", place: i, people: b.runs.length, ahead: a ? { name: a.name, need: a.score - b.runs[i]!.score + 1, unit: "points" } : null });
      }
    return { places, hidden: all.hidden };
  }

  /** A kept run's moves, to watch it (`standings/log/<game>/<id>`), packed. */
  const logOf = async (game: string, id: string) => {
    const doc = (await sync.documents()).get("standings", `log/${game}/${id}`);
    return doc && !doc.deleted && typeof doc.logz === "string" ? doc.logz : null;
  };
  /** Let go of the moves of runs no longer kept anywhere. */
  const forget = async (game: string, gone: KeptRun[], still: KeptRun[][]) => {
    const kept = new Set(still.flat().map(runIdOf));
    for (const r of gone) if (r.id && !kept.has(r.id)) await sync.write("standings", `log/${game}/${r.id}`, { logz: "", deleted: true });
  };

  /** A kept run, to race: the same game, rules, crew and seed, and the score to beat. */
  async function runToRace(game: string, id: string) {
    if (!isArcadeGame(game)) return null;
    const run = [...(await runsOf(game)), ...(await weekRunsOf(game, weekOf(now())))].find((r) => runIdOf(r) === id);
    return run ? { game, id, name: run.name, score: run.score, stage: run.stage, seed: run.seed, seats: run.seats, rules: run.rules } : null;
  }

  /** One game's own board, longer: its top hundred, and where the asker stands on it. Null for a game nobody's on. */
  async function gameBoard(me: string | null, game: string, week?: number) {
    const all = await collect(me, week);
    const table = all.tables.find((t) => t.game === game);
    if (table) return { game, kind: "table" as const, people: table.rows.length, rows: table.rows.slice(0, 100), mine: table.rows.find((r) => r.me) ?? null, hidden: all.hidden, points: all.points, week: all.week };
    const arcade = all.arcade.find((g) => g.game === game);
    if (arcade)
      return {
        game,
        kind: "arcade" as const,
        name: arcade.name,
        emoji: arcade.emoji,
        boards: arcade.boards.map((b) => ({ ...b, people: b.runs.length, runs: b.runs.slice(0, 100), mine: b.runs.find((r) => r.me) ?? null })),
        hidden: all.hidden,
        points: all.points,
        week: all.week,
      };
    return null;
  }

  return {
    /**
     * A table finished: count each person at it. `holders` is the player sitting at each seat (null
     * for a bot or an empty one), `names` what each seat was called.
     */
    tableFinished(game: string, summary: unknown, holders: (string | null)[], names: (string | null | undefined)[]) {
      const finish = finishOf(summary, holders.length);
      if (!finish) return Promise.resolve();
      const people = holders.map((h, i) => (h ? { player: h, name: named(names[i]) } : null));
      if (!people.some((p) => p?.name)) return Promise.resolve();
      return inTurn(async () => {
        await archiveIfDue();
        const all = await (async () => ((await sync.documents()).get("standings", "people")?.people as Record<string, Person> | undefined) ?? {})();
        const before = tableOrder(all, game);
        people.forEach((p, seat) => {
          if (!p?.name) return;
          const person = (all[p.player] ??= { name: p.name, at: 0, tables: {} });
          person.name = p.name;
          person.at = now();
          // This week's count starts again on Monday.
          const week = weekOf(now());
          if (person.week?.id !== week) person.week = { id: week, tables: {} };
          // People finished ahead of: every other person whose place is worse.
          const beat = people.filter((o, other) => o && other !== seat && finish.places[other]! > finish.places[seat]!).length;
          for (const line of [(person.tables[game] ??= { played: 0, won: 0, beat: 0 }), (person.week.tables[game] ??= { played: 0, won: 0, beat: 0 })]) {
            line.played++;
            if (finish.won[seat]) line.won++;
            line.beat += beat;
          }
        });
        // The longest-quiet go first once there are too many.
        const kept = Object.entries(all)
          .sort((a, b) => b[1].at - a[1].at)
          .slice(0, PEOPLE);
        await sync.write("standings", "people", { people: Object.fromEntries(kept), deleted: false });
        // Whoever won and moved up past someone: that someone hears about it.
        const after = tableOrder(all, game);
        people.forEach((p, seat) => {
          if (!p?.name || !finish.won[seat]) return;
          const passed = passedBy(before, after, p.player);
          if (passed) tellPassed(passed, p.name, game, after.indexOf(passed), `?leaders=${encodeURIComponent(game)}`);
        });
      });
    },

    /** Answers /leaders requests; null for anything else. */
    async fetch(request: Request): Promise<Response | null> {
      const url = new URL(request.url);
      if (url.pathname !== "/leaders" && !url.pathname.startsWith("/leaders/")) return null;
      const known = playerOf(request);
      // Someone new sending something in becomes a player here, as at a house.
      const me = known ?? (request.method === "POST" ? newPlayerId() : null);
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...(me && !known ? { "set-cookie": playerCookie(me, request) } : {}) } });
      // A new week: last week's kept before anything's shown.
      if (request.method === "GET") await inTurn(archiveIfDue);
      // ?week=1: this week's board only.
      const week = url.searchParams.get("week") === "1" ? weekOf(now()) : undefined;
      if (url.pathname === "/leaders" && request.method === "GET") return json(await standings(me, week));
      if (url.pathname === "/leaders/me" && request.method === "GET") return json(await mine(me));
      const race = /^\/leaders\/run\/([A-Za-z0-9_-]{1,40})\/([a-z0-9]{1,32})$/.exec(url.pathname);
      const watch = /^\/leaders\/run\/([A-Za-z0-9_-]{1,40})\/([a-z0-9]{1,32})\/log$/.exec(url.pathname);
      if (watch && request.method === "GET") {
        const logz = await logOf(watch[1]!, watch[2]!);
        return logz ? json({ logz }) : json({ error: "That run's moves weren't kept." }, 404);
      }
      if (race && request.method === "GET") {
        const run = await runToRace(race[1]!, race[2]!);
        return run ? json(run) : json({ error: "That run isn't on the leaderboard any more." }, 404);
      }
      // One game's board: /leaders/game/<id>. A game with nobody on it yet is an empty board, not a miss.
      const one = /^\/leaders\/game\/([A-Za-z0-9_-]{1,40})$/.exec(url.pathname);
      if (one && request.method === "GET") return json((await gameBoard(me, one[1]!, week)) ?? { game: one[1], kind: "empty", hidden: false, points: { win: POINTS.win, beat: POINTS.beat, arcadeTop: TOP }, week: { id: weekOf(now()), ends: weekEnds(weekOf(now())), only: week !== undefined } });
      if (request.method !== "POST" || !me) return json({ error: "Not found" }, 404);
      const input = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      // A new name, on everything already on the leaderboard as well as what comes.
      if (url.pathname === "/leaders/name") {
        const name = named(input.name);
        if (!name) return json({ error: "That name can't go on the leaderboard." }, 400);
        await inTurn(async () => {
          const all = await people();
          if (all[me]) {
            all[me]!.name = name;
            await sync.write("standings", "people", { people: all, deleted: false });
          }
          for (const g of ARCADE_GAMES) {
            const doc = (await sync.documents()).get("standings", `arcade-week/${g.id}`);
            const runs = await runsOf(g.id);
            if (runs.some((r) => r.player === me)) await sync.write("standings", `arcade/${g.id}`, { runs: runs.map((r) => (r.player === me ? { ...r, name } : r)), deleted: false });
            const week = (doc?.runs as KeptRun[] | undefined) ?? [];
            if (week.some((r) => r.player === me)) await sync.write("standings", `arcade-week/${g.id}`, { week: doc!.week, runs: week.map((r) => (r.player === me ? { ...r, name } : r)), deleted: false });
          }
        });
        return json({ name });
      }
      if (url.pathname === "/leaders/hide") {
        const hide = input.hidden === true;
        await inTurn(async () => {
          const off = new Set(await hidden());
          if (hide) off.add(me);
          else off.delete(me);
          await sync.write("standings", "hidden", { players: [...off], deleted: false });
        });
        return json({ hidden: hide });
      }
      if (url.pathname === "/leaders/runs") {
        const name = named(input.name);
        if (!name) return json({ error: "A run on the leaderboard needs a name to go with it." }, 400);
        if (!isArcadeGame(input.game)) return json({ error: "That is not an arcade game." }, 400);
        const checked = checkRun(input);
        if (!checked.ok) return json({ error: checked.error }, 400);
        const game = checked.game;
        const board = `${checked.seats}:${JSON.stringify(checked.rules)}`;
        const result = await inTurn(async () => {
          await archiveIfDue();
          const run: KeptRun = { id: `${now().toString(36)}${Math.floor(Math.random() * 36 ** 4).toString(36)}`, player: me, name, score: checked.score, board, rules: checked.rules, seats: checked.seats, seed: checked.seed, stage: checked.stage, at: now() };
          // This week's board first: a run that's no best ever can still be this week's best.
          const week = weekOf(now());
          const weekRuns = await weekRunsOf(game, week);
          const weekMine = weekRuns.find((r) => r.player === me && r.board === board);
          const runs = await runsOf(game);
          const mine = runs.find((r) => r.player === me && r.board === board);
          const weekBest = !weekMine || weekMine.score < checked.score;
          const best = !mine || mine.score < checked.score;
          // Its moves are kept with it, to be watched.
          if (weekBest || best) await sync.write("standings", `log/${game}/${run.id}`, { logz: packLog(checked.log), deleted: false });
          const weekNext = weekBest ? keepRuns([...weekRuns.filter((r) => r !== weekMine), run], now()) : weekRuns;
          if (weekBest) await sync.write("standings", `arcade-week/${game}`, { week, runs: weekNext, deleted: false });
          if (!best) {
            await forget(game, weekRuns.filter((r) => !weekNext.includes(r)), [weekNext, runs]);
            return { kept: false, best: mine!.score, id: runIdOf(mine!) };
          }
          // Keep the best of every board, most recent first among the rest.
          const next = keepRuns([...runs.filter((r) => r !== mine), run], now());
          // Someone passed on this board hears about it, with a link to race the run that did it.
          const order = (list: KeptRun[]) => list.filter((r) => r.board === board).sort((a, b) => b.score - a.score || a.at - b.at).map((r) => r.player);
          const after = order(next);
          const passed = passedBy(order(runs), after, me);
          if (passed) tellPassed(passed, name, game, after.indexOf(passed), `?race=${game}/${run.id}`);
          await sync.write("standings", `arcade/${game}`, { runs: next, deleted: false });
          await forget(game, [...runs, ...weekRuns].filter((r) => !next.includes(r) && !weekNext.includes(r)), [next, weekNext]);
          return { kept: true, best: checked.score, id: run.id! };
        });
        const place = (await runsOf(game)).filter((r) => r.board === board).sort((a, b) => b.score - a.score || a.at - b.at).findIndex((r) => r.player === me);
        return json({ ...result, place, game: arcadeGame(game)!.name });
      }
      return json({ error: "Not found" }, 404);
    },
  };
}
