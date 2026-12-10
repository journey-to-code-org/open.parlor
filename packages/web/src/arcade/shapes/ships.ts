// Shapestorm's crew of ships: yours first, then the computer players flying the others in turn.
import { SHAPESTORM_SHIP_IDS, type ShapestormShip } from "@journey-to-code/games";

/** Your ship first, then the computer players' in turn from the others. */
export const crewShips = (mine: ShapestormShip, crew: number): ShapestormShip[] => {
  const others = SHAPESTORM_SHIP_IDS.filter((s) => s !== mine);
  return Array.from({ length: crew }, (_, seat) => (seat === 0 ? mine : others[(seat - 1) % others.length]!));
};
