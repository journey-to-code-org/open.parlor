// Where the storm is flown. Every fan beaten, the place changes: the canyon first, then the town at
// night, and round again. It goes by the wave the game says it is on, so every screen at a table
// (and anyone who joins late) is in the same place.
import type { ArcadeView } from "@journey-to-code/games";

export type StormPlace = "canyon" | "town";
export const STORM_PLACES: readonly StormPlace[] = ["canyon", "town"];
/** A fan comes on every fifth wave, and the place after it is the next one. */
export const WAVES_A_PLACE = 5;

/** The wave a stage's words name: "Wave 7", "Wave 10 · Boss". */
export function stormWave(stage: string): number {
  const found = /(\d+)/.exec(stage);
  return found ? Math.max(1, Number(found[1])) : 1;
}
/** `only`: a mode that is flown over one place all the way through. */
export const stormPlace = (stage: string, only?: StormPlace | "both"): StormPlace => (only && only !== "both" ? only : STORM_PLACES[Math.floor((stormWave(stage) - 1) / WAVES_A_PLACE) % STORM_PLACES.length]!);

/** What should be playing: the fan's song while it is there, else the place's; nothing once it is over. */
export const stormSong = (view: Pick<ArcadeView, "stage" | "boss" | "over">, only?: StormPlace | "both"): "canyon" | "town" | "boss" | null => (view.over ? null : view.boss ? "boss" : stormPlace(view.stage, only));

/** How the canyon is seen, the same flat and in 3-D: where the horizon is down the screen, and the haze things fade into. */
export const CANYON = {
  /** How far down the screen the horizon is (0 the top, 1 the bottom). */
  horizon: 0.3,
  /** How high above the canyon floor, and how long the lens. */
  height: 140,
  fov: 260,
  /** The haze at the horizon, red green blue out of 255. */
  haze: [30, 20, 56],
  /** How fast the floor goes by, in its own units a tick; and how much faster with the fan on. */
  speed: 7.5,
  gale: 2.2,
} as const;
