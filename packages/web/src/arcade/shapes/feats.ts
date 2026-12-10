// Shapestorm's feats, as this device keeps them: goals that last longer than a run, so there is
// always a next one. Nothing here changes how the game plays; it is counted from what the screen is
// told (the view's events and pilots) and kept in localStorage.
import type { ArcadeView } from "@journey-to-code/games";

/** What a run did, as far as the feats care, for the pilot at this screen. */
export interface StormTally {
  level: number;
  score: number;
  multBest: number;
  bosses: number;
  gates: number;
  gateBest: number;
  powers: number;
  rescues: number;
  bombs: number;
  /** The level reached before the first bomb (the level reached, if none). */
  levelNoBomb: number;
  won: boolean;
}

/** What of the rules a feat may care about. */
export interface StormFeatRules {
  id?: string;
  pacifism?: boolean;
  overflow?: boolean;
}

export interface StormFeat {
  id: string;
  label: string;
  hint: string;
  done: (t: StormTally, rules: StormFeatRules) => boolean;
  /** How close a run came, 0 to 1, for "next up": only for feats with a count. */
  near?: (t: StormTally, rules: StormFeatRules) => number;
}

const upTo = (n: number, of: number) => Math.max(0, Math.min(1, n / of));

export const STORM_FEATS: StormFeat[] = [
  { id: "level5", label: "Warmed up", hint: "Reach level 5.", done: (t) => t.level >= 5, near: (t) => upTo(t.level, 5) },
  { id: "level10", label: "Storm chaser", hint: "Reach level 10.", done: (t) => t.level >= 10, near: (t) => upTo(t.level, 10) },
  { id: "level15", label: "Eye of the storm", hint: "Reach level 15.", done: (t) => t.level >= 15, near: (t) => upTo(t.level, 15) },
  { id: "mult99", label: "Maxed out", hint: "Take the multiplier to ×99.", done: (t) => t.multBest >= 99, near: (t) => upTo(t.multBest, 99) },
  { id: "score1m", label: "Millionaire", hint: "Score 1,000,000 in one run.", done: (t) => t.score >= 1_000_000, near: (t) => upTo(t.score, 1_000_000) },
  { id: "score10m", label: "Ten million", hint: "Score 10,000,000 in one run.", done: (t) => t.score >= 10_000_000, near: (t) => upTo(t.score, 10_000_000) },
  { id: "boss1", label: "Shell cracker", hint: "Bring down a boss.", done: (t) => t.bosses >= 1 },
  { id: "boss3", label: "Boss rush", hint: "Bring down three bosses in one run.", done: (t) => t.bosses >= 3, near: (t) => upTo(t.bosses, 3) },
  { id: "steady", label: "Steady hands", hint: "Reach level 5 without a bomb.", done: (t) => t.levelNoBomb >= 5, near: (t) => upTo(t.levelNoBomb, 5) },
  { id: "powers5", label: "Power hungry", hint: "Take five power-ups in one run.", done: (t) => t.powers >= 5, near: (t) => upTo(t.powers, 5) },
  { id: "gate10", label: "Through the gates", hint: "Catch ten or more with one gate (Pacifism).", done: (t) => t.gateBest >= 10, near: (t) => upTo(t.gateBest, 10) },
  { id: "pacifist", label: "Conscientious objector", hint: "Reach level 5 in Pacifism.", done: (t, r) => !!r.pacifism && t.level >= 5, near: (t, r) => (r.pacifism ? upTo(t.level, 5) : 0) },
  { id: "rescue", label: "Nobody left behind", hint: "Bring a crewmate back from their wreck.", done: (t) => t.rescues >= 1 },
  { id: "overflow", label: "Last one flying", hint: "Win at Overflow.", done: (t, r) => !!r.overflow && t.won },
  { id: "daily", label: "Daily storm", hint: "Score 100,000 in a daily run.", done: (t, r) => r.id === "daily" && t.score >= 100_000, near: (t, r) => (r.id === "daily" ? upTo(t.score, 100_000) : 0) },
];

const FEATS_KEY = "arcade.shapestormFeats";

/** The feats this device has done. */
export function stormFeatsDone(): string[] {
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(FEATS_KEY);
    const ids = saved ? (JSON.parse(saved) as unknown) : [];
    return Array.isArray(ids) ? ids.filter((id): id is string => STORM_FEATS.some((f) => f.id === id)) : [];
  } catch {
    return [];
  }
}

/** A run's count, fed every tick with what the screen is told. */
export function createStormTally(me: number) {
  const t: StormTally = { level: 1, score: 0, multBest: 1, bosses: 0, gates: 0, gateBest: 0, powers: 0, rescues: 0, bombs: 0, levelNoBomb: 1, won: false };
  return {
    see(view: ArcadeView) {
      const level = Number(/Level (\d+)/.exec(view.stage ?? "")?.[1] ?? t.level);
      t.level = Math.max(t.level, level);
      const pilot = view.pilots.find((p) => p.seat === me);
      if (pilot) {
        t.score = Math.max(t.score, pilot.score);
        const mult = pilot.stats?.find((s) => s.key === "mult")?.value ?? 1;
        t.multBest = Math.max(t.multBest, mult);
      }
      // The level reached before the first bomb: a bomb at level 2 still counts level 2 as reached clean.
      if (t.bombs === 0) t.levelNoBomb = t.level;
      for (const e of view.events) {
        if (e.kind === "boss-down" && e.seat === me) t.bosses++;
        else if (e.kind === "gate" && e.seat === me) {
          t.gates++;
          t.gateBest = Math.max(t.gateBest, e.amount ?? 0);
        } else if (e.kind === "power" && e.seat === me) t.powers++;
        else if (e.kind === "bomb" && e.seat === me) t.bombs++;
        else if (e.kind === "won" && e.seat === me) t.won = true;
        // A crewmate brought back: whoever was beside the wreck did it, and this screen's pilot was one if it's flying.
        else if (e.kind === "rescued" && e.seat !== me && pilot?.playing) t.rescues++;
      }
    },
    tally: (): StormTally => ({ ...t }),
  };
}

/**
 * A run over: which feats it did for the first time (remembered), and the feat it came closest to
 * among those not yet done, with how close.
 */
export function settleStormFeats(t: StormTally, rules: StormFeatRules): { earned: StormFeat[]; next: { feat: StormFeat; near: number } | null; done: number; of: number } {
  const had = new Set(stormFeatsDone());
  const earned = STORM_FEATS.filter((f) => !had.has(f.id) && f.done(t, rules));
  for (const f of earned) had.add(f.id);
  if (earned.length)
    try {
      localStorage.setItem(FEATS_KEY, JSON.stringify([...had]));
    } catch {
      /* no storage: nothing is remembered */
    }
  let next: { feat: StormFeat; near: number } | null = null;
  for (const f of STORM_FEATS) {
    if (had.has(f.id) || !f.near) continue;
    const near = f.near(t, rules);
    if (near > 0 && near < 1 && (!next || near > next.near)) next = { feat: f, near };
  }
  return { earned, next, done: had.size, of: STORM_FEATS.length };
}
