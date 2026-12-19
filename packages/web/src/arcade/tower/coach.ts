// Tower of Ryan's guided first run: a few words at a time, each when it's wanted, each gone once
// the player has done what it says (or the game has moved past it). This device remembers how far a
// player has got, so the tips are only ever seen once; a player can skip them all.

/** What the coach looks at: the state of the field as the table shows it. */
export interface CoachSees {
  wave: number;
  built: { key: string; level: number }[];
  /** A boss comes with the next wave. */
  bossNext: boolean;
  /** Powers are in this game (every mode but the Original). */
  powers: boolean;
  /** Walls and spikes are in this game. */
  roadKinds: boolean;
  /** Walls are in this game (Siege and Wild; Classic has spikes only). Absent counts as yes. */
  walls?: boolean;
}

export interface CoachTip {
  id: string;
  text: string;
  /** Shown once this holds (or straight away when absent). */
  when?: (s: CoachSees) => boolean;
  /** Done once this holds. */
  done: (s: CoachSees) => boolean;
}

export const COACH: CoachTip[] = [
  { id: "build", text: "Pick a tower in the shop, then tap a stone hex beside the road to build it there.", done: (s) => s.built.length >= 1 },
  { id: "more", text: "Towers shoot whatever comes in reach. Put two or three more along the road, where the roads meet if you can.", done: (s) => s.built.length >= 3 || s.wave >= 4 },
  { id: "send", text: "Ready early? Send the next wave now with the button at the bottom: the sooner, the more bonus gold.", done: (s) => s.wave >= 3 },
  { id: "road", text: "Walls and spikes go on the road itself. A wall sends the waves the long way round your towers; spikes stab whatever walks over.", when: (s) => s.roadKinds && s.walls !== false && s.wave >= 3, done: (s) => s.built.some((b) => b.key === "wall" || b.key === "trap") || s.wave >= 7 },
  { id: "spikes", text: "Spikes go on the road itself: they stab whatever walks over them.", when: (s) => s.roadKinds && s.walls === false && s.wave >= 3, done: (s) => s.built.some((b) => b.key === "trap") || s.wave >= 7 },
  { id: "upgrade", text: "Tap a tower you've built to upgrade it (or sell it). A level-3 tower is worth three level-1s.", when: (s) => s.wave >= 4, done: (s) => s.built.some((b) => b.level >= 2) || s.wave >= 9 },
  { id: "boss", text: "A boss comes with the next wave. Keep gold back for a meteor (M) and drop it just ahead of the boss.", when: (s) => s.bossNext && s.powers, done: (s) => s.wave >= 11 },
];

const KEY = "arcade.towerCoach";

/** The tips this device has seen through, or "skip" for none at all. */
export function coachDone(): Set<string> | "skip" {
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    if (saved === "skip") return "skip";
    return new Set(saved ? (JSON.parse(saved) as string[]) : []);
  } catch {
    return new Set();
  }
}

/** Remember tips seen through, or that they're skipped. */
export function saveCoach(done: Set<string> | "skip") {
  try {
    localStorage.setItem(KEY, done === "skip" ? "skip" : JSON.stringify([...done]));
  } catch {
    /* no storage: the tips come again next time */
  }
}

/**
 * The tip to show now, given what's been seen through: the first not done whose time has come.
 * Tips whose `done` already holds are marked done as they're passed (returned in `finished`).
 */
export function coachNow(sees: CoachSees, done: Set<string> | "skip"): { tip: CoachTip | null; finished: string[] } {
  if (done === "skip") return { tip: null, finished: [] };
  const finished: string[] = [];
  for (const tip of COACH) {
    if (done.has(tip.id)) continue;
    if (tip.done(sees)) {
      finished.push(tip.id);
      continue;
    }
    if (!tip.when || tip.when(sees)) return { tip, finished };
  }
  return { tip: null, finished };
}
