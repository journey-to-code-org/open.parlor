// How hard Bryce's Lunch Break is: five settings, from a picnic to a proper sniper. Each scales the
// same rules (how fast things come, how much food Bryce has to lose, how much the scope wanders and
// the wind pushes, how quick the rifle is, how forgiving a near miss is) and what a hit is worth.

export type DifficultyId = "picnic" | "easy" | "normal" | "hard" | "sniper";

export interface Difficulty {
  id: DifficultyId;
  name: string;
  blurb: string;
  /** Times how fast everything moves. */
  speed: number;
  /** Bites of food added to (or taken off) each level's. Never fewer than one. */
  bites: number;
  /** Times the scope's wander, and the wind's push on the bullet. */
  sway: number;
  wind: number;
  /** How far a shot can miss a creature (not a friend) and still count, in painting units. */
  slack: number;
  /** Seconds to work the bolt and to reload, and the rounds in the magazine. */
  cycle: number;
  reload: number;
  magazine: number;
  /** Times the gaps between arrivals: above one spreads them out. */
  spread: number;
  /** Times the points. */
  points: number;
}

export const DIFFICULTIES: readonly Difficulty[] = [
  { id: "picnic", name: "Picnic", blurb: "Slow critters, almost no wind, a steady scope and near misses count. Just enjoy lunch.", speed: 0.55, bites: 4, sway: 0.25, wind: 0.15, slack: 30, cycle: 0.5, reload: 1.2, magazine: 10, spread: 1.4, points: 0.5 },
  { id: "easy", name: "Easy", blurb: "Slower, a gentler breeze, extra food and a forgiving aim.", speed: 0.75, bites: 2, sway: 0.55, wind: 0.5, slack: 16, cycle: 0.75, reload: 1.8, magazine: 7, spread: 1.2, points: 0.75 },
  { id: "normal", name: "Normal", blurb: "The game as it was made.", speed: 1, bites: 0, sway: 1, wind: 1, slack: 0, cycle: 1, reload: 2.4, magazine: 5, spread: 1, points: 1 },
  { id: "hard", name: "Hard", blurb: "Quicker, windier, shakier, and less food to spare.", speed: 1.15, bites: -1, sway: 1.3, wind: 1.25, slack: 0, cycle: 1.1, reload: 2.7, magazine: 5, spread: 0.9, points: 1.25 },
  { id: "sniper", name: "Sniper", blurb: "Everything at full tilt: four rounds, strong wind, and one or two bites to lose.", speed: 1.3, bites: -2, sway: 1.6, wind: 1.5, slack: 0, cycle: 1.25, reload: 3, magazine: 4, spread: 0.8, points: 1.5 },
];

export const NORMAL: Difficulty = DIFFICULTIES[2]!;

export function difficulty(id: string | null | undefined): Difficulty {
  return DIFFICULTIES.find((d) => d.id === id) ?? NORMAL;
}
