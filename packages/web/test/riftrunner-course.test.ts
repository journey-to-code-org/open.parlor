import { describe, expect, it } from "vitest";
import { arenaOf, buildCourse, halfWidth, LANE_X, MAX_Y, MIN_Y, NARROW_WIDTH, OPEN_WIDTH, STAGES } from "../src/riftrunner/course";
import { groundAt } from "../src/riftrunner/floor";

describe("Riftrunner's courses", () => {
  it("has five stages, each with a boss and Skyrift's pictures", () => {
    expect(STAGES.map((s) => s.id)).toEqual(["belt", "canyon", "peaks", "cinder", "dread"]);
    for (const s of STAGES) {
      expect(s.sky).toMatch(/^sky-.*\.jpg$/);
      expect(s.bossName.length).toBeGreaterThan(3);
    }
  });

  it("builds the same course every time from its seed", () => {
    for (const s of STAGES) expect(JSON.stringify(buildCourse(s).pieces)).toEqual(JSON.stringify(buildCourse(s).pieces));
  });

  it("runs the whole length, with the pieces in order and none past the boss's arena", () => {
    for (const s of STAGES) {
      const c = buildCourse(s);
      expect(c.segments[0]!.kind).toBe("open");
      expect(c.segments.at(-1)!.z1).toBeLessThan(-s.length);
      for (let i = 1; i < c.pieces.length; i++) expect(c.pieces[i]!.z).toBeLessThanOrEqual(c.pieces[i - 1]!.z);
      expect(Math.min(...c.pieces.map((p) => p.z))).toBeGreaterThan(arenaOf(c) - 1200);
      expect(c.pieces.length).toBeGreaterThan(80);
    }
  });

  it("puts every hole in a wall where the ship can fly, and close enough to the last one to reach in time", () => {
    for (const s of STAGES) {
      const c = buildCourse(s);
      const gates = c.pieces.filter((p) => p.kind === "gate");
      for (const g of gates) {
        if (g.kind !== "gate") continue;
        expect(Math.abs(g.x) + g.w / 2).toBeLessThanOrEqual(LANE_X + 0.01);
        expect(g.y - g.h / 2).toBeGreaterThanOrEqual(MIN_Y - 0.01);
        expect(g.y + g.h / 2).toBeLessThanOrEqual(MAX_Y + 0.01);
        expect(g.w).toBeGreaterThanOrEqual(40);
        expect(g.h).toBeGreaterThanOrEqual(30);
      }
      for (let i = 1; i < gates.length; i++) {
        const a = gates[i - 1]!, b = gates[i]!;
        if (a.kind !== "gate" || b.kind !== "gate" || a.z - b.z > 400) continue;
        // Even boosting, there's time: the ship goes 100 m a second across and 75 up, and the next
        // hole is never more than four fifths of what it could manage.
        const seconds = (a.z - b.z) / (s.speed * 1.35);
        expect(Math.abs(b.x - a.x)).toBeLessThanOrEqual(100 * seconds * 0.8);
        expect(Math.abs(b.y - a.y)).toBeLessThanOrEqual(75 * seconds * 0.8);
      }
    }
  });

  it("never leaves the narrows narrower than the ship can get through, nor lets two pieces block the same spot", () => {
    for (const s of STAGES) {
      const c = buildCourse(s);
      for (let z = 0; z > arenaOf(c); z -= 25) {
        const w = halfWidth(c, z);
        expect(w).toBeGreaterThanOrEqual(NARROW_WIDTH);
        expect(w).toBeLessThanOrEqual(OPEN_WIDTH);
      }
      // A wall and a beam never sit on top of each other.
      const gates = c.pieces.filter((p) => p.kind === "gate").map((p) => p.z);
      const beams = c.pieces.filter((p) => p.kind === "laser").map((p) => p.z);
      for (const g of gates) for (const b of beams) expect(Math.abs(g - b)).toBeGreaterThan(60);
    }
  });

  it("keeps the floor under the flight box and the walls rising outside it", () => {
    for (const s of STAGES.filter((x) => x.floor !== "none")) {
      const c = buildCourse(s);
      for (let i = 0; i < 300; i++) {
        const z = -(i / 300) * s.length;
        const x = (((i * 37) % 100) / 100) * 2 * LANE_X - LANE_X;
        const under = groundAt(c, x, z);
        expect(Number.isFinite(under)).toBe(true);
        if (Math.abs(x) < halfWidth(c, z) - 10) expect(under).toBeLessThan(MIN_Y);
        expect(groundAt(c, halfWidth(c, z) + 80, z)).toBeGreaterThan(30);
      }
    }
  });
});
