// Tower of Ryan's feats, and the best wave reached, as this device keeps them: goals that last
// longer than a run, so there is always a next one. Nothing here changes how the game plays; it is
// worked out from what a run did (looks.ts's RunTally) and kept in localStorage.
import type { RunTally } from "./looks";

/** A feat: what it's called, what it asks, and whether a run (or the rules it was played under) did it. */
export interface Feat {
  id: string;
  label: string;
  hint: string;
  done: (t: RunTally, rules: FeatRules) => boolean;
  /** How close a run came, 0 to 1, for "closest next": only for feats with a count. */
  near?: (t: RunTally, rules: FeatRules) => number;
}
/** What of the rules a feat may care about. */
export interface FeatRules {
  mode?: string;
  id?: string;
  ascension?: number;
}

const upTo = (n: number, of: number) => Math.max(0, Math.min(1, n / of));
const held = (t: RunTally) => Math.max(0, t.waves - 1);

export const FEATS: Feat[] = [
  { id: "wave10", label: "First wall", hint: "Hold ten waves.", done: (t) => held(t) >= 10, near: (t) => upTo(held(t), 10) },
  { id: "wave20", label: "Old hand", hint: "Hold twenty waves.", done: (t) => held(t) >= 20, near: (t) => upTo(held(t), 20) },
  { id: "wave30", label: "Dusk patrol", hint: "Hold thirty waves.", done: (t) => held(t) >= 30, near: (t) => upTo(held(t), 30) },
  { id: "wave40", label: "Night watch", hint: "Hold forty waves.", done: (t) => held(t) >= 40, near: (t) => upTo(held(t), 40) },
  { id: "wave50", label: "Ryan's own", hint: "Hold fifty waves.", done: (t) => held(t) >= 50, near: (t) => upTo(held(t), 50) },
  { id: "boss1", label: "Giant killer", hint: "Bring down a boss.", done: (t) => t.bosses >= 1 },
  { id: "boss3", label: "Boss hunter", hint: "Bring down three bosses in one run.", done: (t) => t.bosses >= 3, near: (t) => upTo(t.bosses, 3) },
  { id: "clean10", label: "Not one through", hint: "Hold the first ten waves with nothing getting through.", done: (t) => held(t) >= 10 && (!t.firstLeak || t.firstLeak > 10), near: (t) => upTo(t.firstLeak ? t.firstLeak - 1 : held(t), 10) },
  { id: "streak10", label: "Perfectionist", hint: "A perfect streak of ten (Wild).", done: (t) => t.streakBest >= 10, near: (t) => upTo(t.streakBest, 10) },
  { id: "legend", label: "Legend", hint: "A tower with all three stripes (Wild: 80 brought down).", done: (t) => t.rankMost >= 3, near: (t) => upTo(t.rankMost, 3) },
  { id: "elites10", label: "Elite hunter", hint: "Bring down ten elites in one run (Wild).", done: (t) => t.elites >= 10, near: (t) => upTo(t.elites, 10) },
  { id: "contracts3", label: "Contractor", hint: "Keep three contracts in one run (Wild).", done: (t) => t.contracts >= 3, near: (t) => upTo(t.contracts, 3) },
  { id: "meteor8", label: "Extinction event", hint: "Catch eight or more with one meteor.", done: (t) => t.meteorMost >= 8, near: (t) => upTo(t.meteorMost, 8) },
  { id: "hit5000", label: "Heavy hitter", hint: "Take 5,000 off in one hit.", done: (t) => t.biggestHit >= 5000, near: (t) => upTo(t.biggestHit, 5000) },
  { id: "mason", label: "Master mason", hint: "Have ten walls standing at once.", done: (t) => t.wallsMost >= 10, near: (t) => upTo(t.wallsMost, 10) },
  { id: "tycoon", label: "Tycoon", hint: "Have three gold mines going at once.", done: (t) => t.minesMost >= 3, near: (t) => upTo(t.minesMost, 3) },
  { id: "daily", label: "Daily grind", hint: "Hold ten waves of a daily run.", done: (t, r) => r.id === "daily" && held(t) >= 10 },
  { id: "ascend1", label: "Ascended", hint: "Hold thirty waves at ascension 1 or higher.", done: (t, r) => (r.ascension ?? 0) >= 1 && held(t) >= 30 },
];

const FEATS_KEY = "arcade.towerFeats";
const BEST_KEY = "arcade.towerBestWave";

const read = <T>(key: string, fallback: T): T => {
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* no storage: nothing is remembered */
  }
};

/** The feats this device has done. */
export const featsDone = (): string[] => read<string[]>(FEATS_KEY, []).filter((id) => FEATS.some((f) => f.id === id));

/**
 * A run over: which feats it did for the first time (remembered), and the feat it came closest to
 * among those not yet done, with how close (for "next up" on the end card).
 */
export function settleFeats(t: RunTally, rules: FeatRules): { earned: Feat[]; next: { feat: Feat; near: number } | null; done: number; of: number } {
  const had = new Set(featsDone());
  const earned = FEATS.filter((f) => !had.has(f.id) && f.done(t, rules));
  for (const f of earned) had.add(f.id);
  if (earned.length) write(FEATS_KEY, [...had]);
  let next: { feat: Feat; near: number } | null = null;
  for (const f of FEATS) {
    if (had.has(f.id) || !f.near) continue;
    const near = f.near(t, rules);
    if (near > 0 && near < 1 && (!next || near > next.near)) next = { feat: f, near };
  }
  return { earned, next, done: had.size, of: FEATS.length };
}

/** The rules a best wave is kept for: the mode, and how hard (a daily run counts as its own). */
export const bestKey = (r: FeatRules & { toughness?: number; lives?: number }) => `${r.id === "daily" ? "daily" : (r.mode ?? "classic")}:${r.toughness ?? 100}:${r.lives ?? 20}:${r.ascension ?? 0}`;

/** The best wave reached on this device under these rules (0: none yet). */
export const bestWave = (key: string): number => read<Record<string, number>>(BEST_KEY, {})[key] ?? 0;

/** A wave reached: kept if it's the best yet. Says whether it was. */
export function reachWave(key: string, wave: number): boolean {
  const all = read<Record<string, number>>(BEST_KEY, {});
  if (wave <= (all[key] ?? 0)) return false;
  all[key] = wave;
  write(BEST_KEY, all);
  return true;
}

/** The end card's line about the best wave: a new best, or how near it came. */
export function bestLine(wave: number, before: number): string | null {
  if (wave <= 1) return null;
  if (before <= 0) return `First run here: wave ${wave}.`;
  if (wave > before) return `New best: wave ${wave} (was ${before}).`;
  if (wave === before) return `Level with your best: wave ${wave}.`;
  const short = before - wave;
  return short <= 3 ? `So close: ${short} wave${short === 1 ? "" : "s"} short of your best (${before}).` : `Your best here: wave ${before}.`;
}
