// Tower of Ryan's runs, as this device keeps them: the best run under each set of rules, kept whole
// (its seed and its log of commands) so it can be watched again exactly as it was played; and the
// daily run, day by day, for a streak of days played and the day's best.
import type { ArcadeLog } from "@journey-to-code/games";

/** A run kept to be watched again: what it was played under, and every command given in it. */
export interface KeptRun {
  rules: unknown;
  seats: number;
  seed: number;
  log: ArcadeLog<unknown>;
  wave: number;
  score: number;
  /** When it was played (ms since 1970). */
  at: number;
}

const RUN_KEY = "arcade.towerBestRun:";
const DAYS_KEY = "arcade.towerDays";

const read = <T>(key: string, fallback: T): T => {
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown): boolean => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

/** The best run kept under these rules (see feats.ts's bestKey), if any. */
export const loadBestRun = (key: string): KeptRun | null => {
  const run = read<KeptRun | null>(RUN_KEY + key, null);
  return run && Array.isArray(run.log?.changes) && Number.isInteger(run.log.ticks) ? run : null;
};

/** A run over: kept if it went further than the one kept (or as far, for more points). Says whether it was. */
export function keepIfBest(key: string, run: KeptRun): boolean {
  const had = loadBestRun(key);
  if (had && (run.wave < had.wave || (run.wave === had.wave && run.score <= had.score))) return false;
  return write(RUN_KEY + key, run);
}

/** The daily run, by day: the best wave each day it was played. */
export const dailyDays = (): Record<string, number> => read<Record<string, number>>(DAYS_KEY, {});

/** A daily run over: the day's best kept. */
export function recordDaily(day: string, wave: number) {
  const days = dailyDays();
  days[day] = Math.max(days[day] ?? 0, wave);
  // Only the last few months are worth keeping.
  const keep = Object.keys(days).sort().slice(-120);
  write(DAYS_KEY, Object.fromEntries(keep.map((d) => [d, days[d]!])));
}

/** The day before a day ("2026-12-06" → "2026-12-05"), by the calendar. */
export function dayBefore(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const at = new Date(Date.UTC(y, m - 1, d - 1));
  return at.toISOString().slice(0, 10);
}

/**
 * Days in a row the daily run has been played, up to today (a streak still alive if the last day
 * played was yesterday), and today's best.
 */
export function dailyStreak(today: string, days = dailyDays()): { streak: number; today: number; alive: boolean } {
  let day = days[today] !== undefined ? today : dayBefore(today);
  let streak = 0;
  while (days[day] !== undefined) {
    streak++;
    day = dayBefore(day);
  }
  return { streak, today: days[today] ?? 0, alive: streak > 0 };
}

// A run left part-way (the tab closed, the phone died): kept as it goes, to pick up again.
const RESUME_KEY = "arcade.towerResume";

/** A run in progress: what it's played under, and every command so far, to play it up to where it was. */
export interface Unfinished {
  rules: unknown;
  seats: number;
  seed: number;
  log: ArcadeLog<unknown>;
  wave: number;
  /** When it was last kept (ms since 1970). */
  at: number;
}

/** The run left part-way, if there is one (and it's less than a week old). */
export function loadUnfinished(now = Date.now()): Unfinished | null {
  const run = read<Unfinished | null>(RESUME_KEY, null);
  return run && typeof run.seed === "number" && run.log && Array.isArray(run.log.changes) && now - run.at < 7 * 86_400_000 ? run : null;
}
/** Keep the run as it stands; a copy of its log, so later commands don't change what's kept. */
export const keepUnfinished = (run: Unfinished) => write(RESUME_KEY, { ...run, log: { changes: run.log.changes.slice(), ticks: run.log.ticks } });
/** The run is over (or given up): nothing to pick up. */
export function dropUnfinished() {
  try {
    localStorage.removeItem(RESUME_KEY);
  } catch {
    /* no storage */
  }
}
