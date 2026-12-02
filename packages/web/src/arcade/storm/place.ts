// Where the storm is flown. There are twelve stages, each a floor and a sky of its own, and each ends
// with its boss: every fifth wave. After the last it is the first again. It goes by the wave the
// game says it is on, so every screen at a table (and anyone who joins late) is in the same place.
// The eleven that are painted come first; the twelfth is the town at night the game began with,
// which is built, not painted, and which the game makes all but impossible (open.games 0.1.47).
// The canyon it also began with is still here, for a mode that asks for it.
import type { ArcadeView } from "@journey-to-code/games";

export const STORM_STAGES = ["gridlock", "sewage", "dumpster", "server", "apocalypse", "airport", "crash", "suburbia", "fryer", "redtape", "casino", "town"] as const;
export type StormStage = (typeof STORM_STAGES)[number];
export type StormPlace = StormStage | "canyon";
export const STORM_PLACES: readonly StormPlace[] = [...STORM_STAGES, "canyon"];
/** A boss comes on every fifth wave, and the place after it is the next one. */
export const WAVES_A_PLACE = 5;

export interface PlaceLook {
  name: string;
  /** Who is met at the end of it; null for the game's own fan under its own name. */
  boss: string | null;
  /** The haze at the horizon, and the glow along it: red green blue out of 255. */
  haze: readonly [number, number, number];
  seam: readonly [number, number, number];
  /** Of the sky's picture, how much of its height is drawn, and how much of its width is one half (the half is drawn with its reflection, so it meets itself). */
  sky: readonly [tall: number, half: number];
  /** How bright its floor is let be, where 1 is as painted: a floor of lava or lawn is turned down, so bullets can be seen on it. */
  dim?: number;
  /** What moves in it (nothing, for a place that is still). */
  motion?: PlaceMotion;
}
/**
 * How a painted place moves, the same flat and in 3-D. Each is 0 for not at all.
 *   pulse    what is lit in the floor (sludge, lava, traces, lane lights) swells and fades, in waves down the field
 *   flash    lightning: how often a second the sky has a chance of it
 *   shimmer  heat: the sky wavers, most at the horizon
 *   glitch   bands of the sky jump sideways
 *   drift    the sky goes round by itself, in turns a second (wind)
 *   motes    what rises off the floor, in 3-D: a colour and how many a second
 *   lanes    the floor is this many lanes across, and each goes by at a pace of its own (traffic)
 *   weather  what blows across in front of everything: a colour, how many a second, how fast, how big (1 is a sheet of paper)
 */
export interface PlaceMotion {
  pulse?: number;
  flash?: number;
  shimmer?: number;
  glitch?: number;
  drift?: number;
  motes?: readonly [colour: string, rate: number];
  lanes?: number;
  weather?: readonly [colour: string, rate: number, speed: number, size: number];
}
/** How much faster or slower than the floor a lane goes by, in floors a second: some lanes crawl, some overtake. */
export const laneDrift = (lane: number): number => (placeChance(lane + 3) - 0.4) * 0.5;

/** How long leaving a place takes, and arriving at the next, in ticks. */
const LEAVING = 34;
const ARRIVING = 56;
/**
 * Going from one place to the next: the old one is lost in a glare while everything rushes by, and
 * the new one comes out of it. `step` is told where the game says it is and how many ticks have
 * passed, and says which place to draw, how much of the glare (0 to 1), and how much faster the
 * floor goes by. With `still` it is simply the place, at once.
 */
export function placeTurn() {
  let shown: StormPlace | null = null;
  let since = -1;
  return {
    step(want: StormPlace, dt: number, still = false): { place: StormPlace; veil: number; rush: number } {
      if (shown === null || still) {
        shown = want;
        since = -1;
      }
      if (since < 0 && want !== shown) since = 0;
      if (since < 0) return { place: shown, veil: 0, rush: 0 };
      since += dt;
      if (since >= LEAVING) shown = want;
      if (since >= LEAVING + ARRIVING) {
        since = -1;
        return { place: shown, veil: 0, rush: 0 };
      }
      const k = since < LEAVING ? since / LEAVING : 1 - (since - LEAVING) / ARRIVING;
      const veil = k * k * (3 - 2 * k);
      return { place: shown, veil, rush: veil };
    },
  };
}
export const PLACES: Record<StormPlace, PlaceLook> = {
  gridlock: { name: "Monday Morning Gridlock", boss: "The Micro-Manager", haze: [54, 40, 36], seam: [255, 170, 100], sky: [1, 1], motion: { pulse: 0.35, drift: 0.004, shimmer: 0.4, lanes: 6, weather: ["#d8d2c4", 2.2, 1, 1] } },
  sewage: { name: "Sewage & Skyline", boss: "King Fatberg", haze: [12, 44, 24], seam: [120, 255, 110], sky: [1, 1], motion: { pulse: 0.7, flash: 0.45, drift: 0.002, motes: ["#8cff7a", 5] } },
  dumpster: { name: "Dumpster Fire Canyon", boss: "The Inferno Compactor", haze: [70, 26, 22], seam: [255, 130, 60], sky: [1, 1], motion: { pulse: 0.8, shimmer: 1.2, motes: ["#ff9f43", 16] } },
  server: { name: "Server Meltdown", boss: "Blue Screen Leviathan", haze: [58, 14, 28], seam: [255, 70, 90], sky: [1, 1], motion: { pulse: 0.9, glitch: 1, motes: ["#6fe6ff", 7] } },
  apocalypse: { name: "Category 5 Apocalypse", boss: "The Eye of the Shitstorm", haze: [52, 32, 66], seam: [255, 210, 120], sky: [1, 1], motion: { pulse: 0.6, flash: 0.7, drift: 0.012, motes: ["#c9a0ff", 9], weather: ["#3a3344", 3, 1.7, 1.5] } },
  airport: { name: "Final Boarding Call", boss: "The Red-Eye", haze: [60, 34, 40], seam: [255, 160, 90], sky: [1, 1], motion: { pulse: 0.5, drift: 0.006, weather: ["#1c1a24", 3, 1.4, 1.2] } },
  crash: { name: "Market Crash", boss: "The Golden Bull", haze: [40, 12, 14], seam: [90, 255, 120], sky: [1, 1], motion: { pulse: 0.9, flash: 0.6, glitch: 0.5, motes: ["#ffd166", 8] } },
  suburbia: { name: "HOA Violation", boss: "The Lawn Enforcer", haze: [70, 40, 60], seam: [255, 170, 110], sky: [1, 1], dim: 0.62, motion: { pulse: 0.25, drift: 0.008, weather: ["#d9772b", 4, 1.2, 0.6] } },
  fryer: { name: "Deep Fried Inferno", boss: "The Fry Cook", haze: [72, 30, 16], seam: [255, 150, 50], sky: [1, 1], dim: 0.5, motion: { pulse: 0.8, shimmer: 1.3, motes: ["#ffb347", 18] } },
  redtape: { name: "Red Tape Vortex", boss: "The Final Audit", haze: [40, 10, 40], seam: [255, 60, 100], sky: [1, 1], motion: { pulse: 0.7, drift: 0.01, glitch: 0.3, motes: ["#ff5a8a", 5], weather: ["#bfe3ff", 4, 1.3, 0.8] } },
  casino: { name: "The House Always Wins", boss: "The One-Armed Bandit", haze: [10, 44, 30], seam: [255, 215, 120], sky: [1, 1], dim: 0.72, motion: { pulse: 0.5, drift: 0.003, motes: ["#ffd166", 10], weather: ["#f4f1e8", 2.5, 1.2, 0.8] } },
  canyon: { name: "The canyon", boss: null, haze: [30, 20, 56], seam: [255, 128, 77], sky: [0.8, 0.5] },
  town: { name: "Where It All Began", boss: null, haze: [12, 16, 27], seam: [255, 80, 80], sky: [1, 1] },
};

/** The wave a stage's words name: "Wave 7", "Wave 10 · Boss". */
export function stormWave(stage: string): number {
  const found = /(\d+)/.exec(stage);
  return found ? Math.max(1, Number(found[1])) : 1;
}
/** `only`: a mode that is flown over one place all the way through. */
export const stormPlace = (stage: string, only?: StormPlace | "both"): StormPlace => (only && only !== "both" ? only : STORM_STAGES[Math.floor((stormWave(stage) - 1) / WAVES_A_PLACE) % STORM_STAGES.length]!);
/** The place that comes after this one, so its pictures can be fetched before they are wanted. */
export const stormNextPlace = (place: StormPlace): StormPlace | null => (STORM_STAGES.includes(place as StormStage) ? STORM_STAGES[(STORM_STAGES.indexOf(place as StormStage) + 1) % STORM_STAGES.length]! : null);
/** Which stage a place is, counting from one; nothing for a place that isn't one of the five. */
export const stormStageNumber = (place: StormPlace): number | null => (STORM_STAGES.includes(place as StormStage) ? STORM_STAGES.indexOf(place as StormStage) + 1 : null);

/**
 * What should be playing: the boss's song while it is there, else the place's; nothing once it is
 * over. There are two songs for the places, taken by turns down the stages.
 */
export function stormSong(view: Pick<ArcadeView, "stage" | "boss" | "over">, only?: StormPlace | "both"): "canyon" | "town" | "boss" | null {
  if (view.over) return null;
  if (view.boss) return "boss";
  const place = stormPlace(view.stage, only);
  return place === "town" || (stormStageNumber(place) ?? 1) % 2 === 0 ? "town" : "canyon";
}

/** A number from 0 to 1 that is always the same for the same `n`: the drawings agree on when lightning strikes. */
export const placeChance = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
/** How bright a strike of lightning is `time` seconds in (0 for none): a chance every beat, then a crack that dies away with one soft echo (never a fast flicker: it is most of the screen). */
export function placeFlash(time: number, often: number): number {
  if (!often) return 0;
  const beat = time * often;
  const into = beat - Math.floor(beat);
  return placeChance(Math.floor(beat)) > 0.55 ? Math.exp(-into * 9) * (0.75 + 0.25 * Math.cos(into * 25)) : 0;
}

/** How a painted place is seen, the same flat and in 3-D: where the horizon is down the screen, and how fast it goes by. */
export const CANYON = {
  /** How far down the screen the horizon is (0 the top, 1 the bottom). */
  horizon: 0.3,
  /** How high above the floor, and how long the lens. */
  height: 140,
  fov: 260,
  /** How fast the floor goes by, in its own units a tick; and how much faster with the boss there. */
  speed: 7.5,
  gale: 2.2,
} as const;
