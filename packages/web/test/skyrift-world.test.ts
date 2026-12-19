import { describe, expect, it } from "vitest";
import { canyonAt, exitOf, groundHeight, LAVA_LEVEL, MISSIONS, objectiveSpots, startOf } from "../src/skyrift/world";

describe("Skyrift's places", () => {
  it("has five missions, each with a sky, rock and targets to destroy", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["belt", "canyon", "peaks", "cinder", "dread"]);
    for (const m of MISSIONS) {
      expect(m.sky).toMatch(/\.jpg$/);
      expect(m.objective.count).toBeGreaterThan(0);
    }
  });

  it("puts every planet's ground at a real height, below the storm", () => {
    for (const m of MISSIONS.filter((x) => x.biome !== "space")) {
      for (let i = 0; i < 400; i++) {
        const x = Math.sin(i * 12.9898) * m.size, z = Math.cos(i * 78.233) * m.size;
        const h = groundHeight(m.biome, x, z);
        expect(Number.isFinite(h)).toBe(true);
        expect(h).toBeLessThan(m.ceiling);
      }
    }
  });

  it("starts the ship in the air, clear of the ground and under the storm", () => {
    for (const m of MISSIONS) {
      const s = startOf(m);
      if (m.biome === "space") continue;
      expect(s.y - groundHeight(m.biome, s.x, s.z)).toBeGreaterThan(30);
      expect(s.y).toBeLessThan(m.ceiling);
    }
  });

  it("cuts the canyon deep: its floor far below the rim", () => {
    for (const t of [0, 1, 2, 3, 4, 5]) {
      const p = canyonAt(t);
      expect(groundHeight("desert", p.x, p.z)).toBeLessThan(40);
      // Well off the line, the plateau.
      expect(groundHeight("desert", p.x + p.dz * 400, p.z - p.dx * 400)).toBeGreaterThan(200);
    }
  });

  it("stands every target on dry ground, and opens the way out in the air", () => {
    for (const m of MISSIONS) {
      const spots = objectiveSpots(m);
      if (!m.boss) expect(spots).toHaveLength(m.objective.count);
      if (m.biome === "lava") for (const s of spots) expect(s.y).toBeGreaterThan(LAVA_LEVEL);
      const e = exitOf(m);
      if (m.biome !== "space") expect(e.y).toBeGreaterThan(groundHeight(m.biome, e.x, e.z) + 40);
    }
  });
});
