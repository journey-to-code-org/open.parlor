// Shapestorm's crew of ships: yours first, then the computer players flying the others in turn.
import { SHAPESTORM_SHIP_IDS, type ShapestormShip } from "@journey-to-code/games";

/** Your ship first, then the computer players' in turn from the others. */
export const crewShips = (mine: ShapestormShip, crew: number): ShapestormShip[] => {
  const others = SHAPESTORM_SHIP_IDS.filter((s) => s !== mine);
  return Array.from({ length: crew }, (_, seat) => (seat === 0 ? mine : others[(seat - 1) % others.length]!));
};

const SHIP_KEY = "cardroom:shapestorm:ship";
/** The ship chosen on this device (an Arrow until one is). */
export function loadShapestormShip(): ShapestormShip {
  try {
    const saved = JSON.parse(localStorage.getItem(SHIP_KEY) ?? "null") as unknown;
    return SHAPESTORM_SHIP_IDS.includes(saved as ShapestormShip) ? (saved as ShapestormShip) : "arrow";
  } catch {
    return "arrow";
  }
}
export function saveShapestormShip(ship: ShapestormShip) {
  try {
    localStorage.setItem(SHIP_KEY, JSON.stringify(ship));
  } catch {
    /* not remembered */
  }
}

/** A daily run's board: everyone who flew it today, best first (from the parlor's leaderboard). */
export interface DailyRow {
  name: string;
  score: number;
  me: boolean;
  place: number;
}
export async function fetchDailyBoard(board: string): Promise<{ rows: DailyRow[]; mine: DailyRow | null; people: number } | null> {
  try {
    const response = await fetch("leaders/game/shapestorm", { credentials: "same-origin" });
    if (!response.ok) return null;
    const body = (await response.json()) as { boards?: { board: string; people: number; runs: DailyRow[]; mine: DailyRow | null }[] };
    const found = body.boards?.find((b) => b.board === board);
    return found ? { rows: found.runs.slice(0, 5), mine: found.mine, people: found.people } : { rows: [], mine: null, people: 0 };
  } catch {
    return null;
  }
}
