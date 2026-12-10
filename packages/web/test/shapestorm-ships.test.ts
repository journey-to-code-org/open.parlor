// Shapestorm's crew of ships: yours first, the computer players flying the others in turn.
import { describe, expect, it } from "vitest";
import { crewShips } from "../src/arcade/shapes/ships";

describe("Shapestorm crew ships", () => {
  it("puts your ship first and gives the computer players the others", () => {
    expect(crewShips("hammer", 1)).toEqual(["hammer"]);
    expect(crewShips("hammer", 4)).toEqual(["hammer", "arrow", "dart", "comet"]);
    expect(new Set(crewShips("dart", 4)).size).toBe(4);
  });
});
