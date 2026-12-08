// The parlor's leaderboard, from the browser: where you stand (and what's changed since you last
// looked), links to race a run on it or to see a game's board, and sending those on.
import type { ArcadeRules } from "./storage";

/** One board you're on, and who's just ahead (the server's standings.ts, `mine`). */
export interface Standing {
  /** "overall", "t:<game>" or "a:<game>:<board>". */
  key: string;
  game: string;
  /** The rules, for an arcade game with more than one board. */
  label: string;
  /** From 0. */
  place: number;
  people: number;
  ahead: { name: string; need: number; unit: "points" | "wins" } | null;
}

/** A run on the leaderboard to race: its game, rules, crew and seed, and the score to beat. */
export interface RaceRun {
  game: string;
  id: string;
  name: string;
  score: number;
  stage: string;
  seed: number;
  seats: number;
  rules: ArcadeRules;
}

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const here = (query: string) => new URL(`${import.meta.env.BASE_URL}?${query}`, location.origin).href;
/** A link that opens a run to race: the same game, same luck. */
export const raceUrl = (game: string, id: string) => here(`race=${encodeURIComponent(game)}/${encodeURIComponent(id)}`);
/** A link to one game's board. */
export const boardUrl = (game: string) => here(`leaders=${encodeURIComponent(game)}`);

export async function fetchStandings(): Promise<Standing[] | null> {
  try {
    const r = await fetch("leaders/me", { credentials: "same-origin" });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    const body = (await r.json()) as { places?: Standing[] };
    return Array.isArray(body.places) ? body.places : null;
  } catch {
    return null;
  }
}

let here_: Promise<boolean> | null = null;
/** Whether this parlor's server keeps a leaderboard (asked once a visit). */
export const leadersHere = () =>
  (here_ ??= fetch("leaders/me", { credentials: "same-origin" })
    .then((r) => r.ok && (r.headers.get("content-type") ?? "").includes("json"))
    .catch(() => false));

/** Show me under a new name: on everything already on the leaderboard, as well as what comes. */
export async function renameOnLeaders(name: string): Promise<boolean> {
  try {
    const r = await fetch("leaders/name", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    return r.ok;
  } catch {
    return false;
  }
}

/** A run's moves, kept on the leaderboard, to watch it. */
export async function fetchRunLog(game: string, id: string): Promise<string | null> {
  try {
    const r = await fetch(`leaders/run/${encodeURIComponent(game)}/${encodeURIComponent(id)}/log`, { credentials: "same-origin" });
    return r.ok ? (((await r.json()) as { logz?: string }).logz ?? null) : null;
  } catch {
    return null;
  }
}

/** Which board was looked at last, to open on it again. */
export interface LeadersView {
  tab: "overall" | "tables" | "arcade";
  weekly: boolean;
  /** The rules chosen for each arcade game. */
  boards: Record<string, string>;
}
const VIEW_KEY = "parlor.leaders.view";
export function loadView(): LeadersView {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as Partial<LeadersView>;
    return { tab: v.tab === "tables" || v.tab === "arcade" ? v.tab : "overall", weekly: v.weekly === true, boards: v.boards && typeof v.boards === "object" ? v.boards : {} };
  } catch {
    return { tab: "overall", weekly: false, boards: {} };
  }
}
export function saveView(change: Partial<LeadersView>) {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify({ ...loadView(), ...change }));
  } catch {
    /* no storage */
  }
}

export async function fetchRace(game: string, id: string): Promise<RaceRun | null> {
  try {
    const r = await fetch(`leaders/run/${encodeURIComponent(game)}/${encodeURIComponent(id)}`, { credentials: "same-origin" });
    return r.ok ? ((await r.json()) as RaceRun) : null;
  } catch {
    return null;
  }
}

/** "2 more wins to pass Bo", "120 points to pass Ann". */
export const toPass = (ahead: NonNullable<Standing["ahead"]>) => `${ahead.need.toLocaleString("en-GB")} ${ahead.unit === "wins" ? (ahead.need === 1 ? "more win" : "more wins") : ahead.need === 1 ? "point" : "points"} to pass ${ahead.name}`;

/** The share sheet where there is one, else the clipboard. What happened, for a word on the button. */
export async function sendOn(what: { title: string; text: string; url: string }): Promise<"shared" | "copied" | null> {
  try {
    if (typeof navigator.share === "function") {
      await navigator.share(what);
      return "shared";
    }
    await navigator.clipboard.writeText(`${what.text} ${what.url}`);
    return "copied";
  } catch {
    // They closed the share sheet, or the clipboard said no.
    return null;
  }
}

// The week (Monday to Sunday, UTC) as the server counts it (standings.ts, `weekOf`).
const WEEK_KEY = "parlor.leaders.week";
export const weekOf = (ms: number) => Math.floor((ms / 86_400_000 + 3) / 7);

/** Whether a new week has started since this device last asked (and it has asked before). Remembers this one. */
export function isNewWeek(now = Date.now()): boolean {
  const week = weekOf(now);
  let was: number | null = null;
  try {
    const kept = localStorage.getItem(WEEK_KEY);
    was = kept === null ? null : Number(kept);
    localStorage.setItem(WEEK_KEY, String(week));
  } catch {
    /* no storage */
  }
  return was !== null && was < week;
}

// What's changed since this device last looked: places kept per board, to tell "Bo passed you".
const SEEN_KEY = "parlor.leaders.seen";

export interface News {
  standing: Standing;
  /** Where you were the last time this device looked. */
  was: number;
}

/**
 * The boards you've slipped down since this device last looked (worst slip first), and the places
 * remembered afresh. A board you've only climbed, or are new to, is no news.
 */
export function newsSince(now: Standing[]): News[] {
  let seen: Record<string, number> = {};
  try {
    seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, number>;
  } catch {
    /* nothing remembered, or no storage */
  }
  const news = now
    .filter((s) => typeof seen[s.key] === "number" && s.place > seen[s.key]!)
    .map((standing) => ({ standing, was: seen[standing.key]! }))
    .sort((a, b) => a.was - b.was);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(now.map((s) => [s.key, s.place]))));
  } catch {
    /* storage full or off */
  }
  return news;
}
