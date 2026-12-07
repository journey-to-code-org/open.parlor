// What the screens know of Tower of Ryan's hexes: that they agree with the game about where every
// cell is, which cell a spot is in, what a reach covers, and the edge drawn round it.
import { BULWARK_HEX, bulwark, hexAt, hexDistance } from "@journey-to-code/games";
import { describe, expect, it } from "vitest";
import { gridOf, hexSteps, onRoad, outlineOf } from "../src/arcade/tower/hexgrid";

const view = (seed = 1) => bulwark.view(bulwark.newGame(bulwark.normalize(undefined), 1, seed));

describe("Tower of Ryan's hexes, on the screen", () => {
  it("puts every cell where the game does, and finds the cell under a spot as the game does", () => {
    const grid = gridOf(view().build!);
    expect(grid.hex).toBe(true);
    const { cols, rows } = BULWARK_HEX;
    for (let cell = 0; cell < cols * rows; cell++) {
      const [x, y] = grid.centre(cell);
      expect(grid.cellAt(x, y)).toBe(cell);
      expect(hexAt(x, y)).toBe(cell);
      // Anywhere well inside the hex.
      for (let a = 0; a < 6; a++) expect(grid.cellAt(x + Math.cos(a) * 200, y + Math.sin(a) * 200)).toBe(cell);
      for (let other = 0; other < cols * rows; other += 17) expect(hexSteps(cell, other, cols)).toBe(hexDistance(cell, other));
    }
    // Off the board, nothing.
    expect(grid.cellAt(-400, -400)).toBe(-1);
  });

  it("knows the cell across each side of a hex", () => {
    const grid = gridOf(view().build!);
    const middle = 8 * BULWARK_HEX.cols + 5;
    const across = grid.across(middle);
    expect(across).toHaveLength(6);
    expect(new Set(across).size).toBe(6);
    for (const n of across) expect(hexDistance(middle, n)).toBe(1);
  });

  it("covers the cells a reach covers, and draws the edge round them", () => {
    const grid = gridOf(view().build!);
    const middle = 8 * BULWARK_HEX.cols + 5;
    expect(grid.reach(middle, 0)).toEqual([middle]);
    expect(grid.reach(middle, 1)).toHaveLength(7);
    expect(grid.reach(middle, 2)).toHaveLength(19);
    // Round seven hexes, eighteen sides of edge; round one, six.
    expect(outlineOf(grid, grid.reach(middle, 1))).toHaveLength(18);
    expect(outlineOf(grid, [middle])).toHaveLength(6);
  });

  it("gives every road, the ways in and the gate to draw", () => {
    const build = view(4).build!;
    const grid = gridOf(build);
    expect(grid.roads.length).toBeGreaterThanOrEqual(2);
    expect(grid.entries.length).toBeGreaterThanOrEqual(2);
    expect(grid.exit).toBeGreaterThan(0);
  });

  it("draws a road going straight down straight, and the walkers on it along the same line", () => {
    let checked = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const state = bulwark.newGame(bulwark.normalize(undefined), 1, seed);
      const grid = gridOf(bulwark.view(state).build!);
      const { cols } = BULWARK_HEX;
      const road = new Set(state.road);
      // A run straight down: three road hexes in one column, nothing beside the middle one.
      const mids = state.road.filter((c) => road.has(c - cols) && road.has(c + cols) && road.has(c + 2 * cols) && !road.has(c - 1) && !road.has(c + 1) && !road.has(c + cols - 1) && !road.has(c + cols + 1) && c % cols > 0 && c % cols < cols - 1 && c >= cols);
      for (const c of mids) {
        const [ax, ay] = grid.centre(c);
        const [bx, by] = grid.centre(c + cols);
        // Walking from one middle to the next, it is drawn on one line.
        const xs = [0, 0.25, 0.5, 0.75, 1].map((f) => grid.drawX(ax + (bx - ax) * f, ay + (by - ay) * f));
        for (const x of xs) expect(Math.abs(x - xs[0]!)).toBeLessThan(1);
        expect(Math.abs(xs[0]! - (ax + bx) / 2)).toBeLessThan(1);
        checked++;
      }
      // And the road is drawn through that line: some point of a road sits on it.
      for (const c of mids.slice(0, 1)) {
        const line = (grid.centre(c)[0] + grid.centre(c + cols)[0]) / 2;
        expect(grid.roads.some((r) => r.some(([x, y]) => Math.abs(x - line) < 1 && Math.abs(y - grid.centre(c)[1]) < 1))).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(10);
    // Only walkers on Tower of Ryan's hexes are moved, never flyers, towers or the game's own numbers.
    const state = bulwark.newGame(bulwark.normalize(undefined), 1, 3);
    const v = bulwark.view(state);
    const shown = onRoad({ ...v, things: [{ id: 1, kind: "creep:flyer", x: 1000, y: 1000, r: 100 }, { id: 2, kind: "tower:dart", x: 1000, y: 1000, r: 100 }] });
    expect(shown.things.map((t) => t.x)).toEqual([1000, 1000]);
  });

  it("still draws the squares of an older game package, with reach in field units", () => {
    const build = { ...view().build!, shape: undefined, hex: undefined, roads: undefined, entries: undefined, exit: undefined, cols: 12, rows: 16, cell: 500 };
    const grid = gridOf(build);
    expect(grid.hex).toBe(false);
    expect(grid.cellAt(750, 250)).toBe(1);
    expect(grid.corners(0)).toEqual([[0, 0], [500, 0], [500, 500], [0, 500]]);
    expect(grid.reach(0, 500)).toEqual([0, 1, 12]);
    expect(grid.roads).toEqual([build.road]);
  });
});

describe("Tower of Ryan: which way a wall runs", () => {
  it("runs along the side it shares with the road beside it, across the road it stands on, and flat with no road near", async () => {
    const { wallAngle } = await import("../src/arcade/road");
    const { bulwark, BULWARK_PRESETS } = await import("@journey-to-code/games");
    const s = bulwark.newGame(bulwark.normalize(BULWARK_PRESETS[0]), 1, 4);
    const build = bulwark.view(s).build!;
    const grid = gridOf(build);
    const road = new Set<number>();
    for (const r of build.roads ?? [build.road]) for (const [x, y] of r) road.add(grid.cellAt(x, y));
    const isRoad = (c: number) => road.has(c);
    const all = Array.from({ length: build.cols * build.rows }, (_, c) => c);
    // Beside exactly one road hex: along the side between them.
    const beside = all.find((c) => !road.has(c) && grid.across(c).filter((n) => n >= 0 && road.has(n)).length === 1)!;
    const side = grid.across(beside).findIndex((n) => n >= 0 && road.has(n));
    const pts = grid.corners(beside, 0);
    const [ax, ay] = pts[side]!;
    const [bx, by] = pts[(side + 1) % 6]!;
    expect(wallAngle(beside, isRoad, grid)).toBeCloseTo(Math.atan2(by - ay, bx - ax));
    // On the road: across the way to a road hex beside it.
    const on = all.find((c) => road.has(c) && grid.across(c).some((n) => n >= 0 && road.has(n)))!;
    const next = grid.across(on).find((n) => n >= 0 && road.has(n))!;
    const [cx, cy] = grid.centre(on);
    const [nx, ny] = grid.centre(next);
    expect(wallAngle(on, isRoad, grid)).toBeCloseTo(Math.atan2(ny - cy, nx - cx) + Math.PI / 2);
    // Nothing near: flat.
    const alone = all.find((c) => !road.has(c) && grid.across(c).every((n) => n < 0 || !road.has(n)))!;
    expect(wallAngle(alone, isRoad, grid)).toBe(0);
  });
});

describe("Tower of Ryan: walls that join, and follow the road as drawn", () => {
  it("joins walls side by side halfway, and lines a lone wall up with the road beside it", async () => {
    const { wallShape, roadLines, nearestRun } = await import("../src/arcade/road");
    const { bulwark, BULWARK_PRESETS } = await import("@journey-to-code/games");
    const s = bulwark.newGame(bulwark.normalize(BULWARK_PRESETS[0]), 1, 4);
    const build = bulwark.view(s).build!;
    const grid = gridOf(build);
    const road = new Set<number>();
    for (const r of build.roads ?? [build.road]) for (const [x, y] of r) road.add(grid.cellAt(x, y));
    const lines = roadLines(grid.roads, build.cell, 72);
    const all = Array.from({ length: build.cols * build.rows }, (_, c) => c);
    const ground = all.filter((c) => !road.has(c));
    // Two walls side by side: each runs to the middle of the side between them, with a pier.
    const a = ground.find((c) => grid.across(c).some((n) => n >= 0 && !road.has(n)))!;
    const b = grid.across(a).find((n) => n >= 0 && !road.has(n))!;
    const walls = new Set([a, b]);
    const shape = wallShape(a, (c) => walls.has(c), (c) => road.has(c), grid, lines);
    const [ax, ay] = grid.centre(a);
    const [bx, by] = grid.centre(b);
    expect(shape.pier).toBe(true);
    expect(shape.runs[0]!.angle).toBeCloseTo(Math.atan2(by - ay, bx - ax));
    expect(shape.runs[0]!.length).toBeCloseTo(Math.hypot(bx - ax, by - ay) / 2);
    // A lone wall beside the road: along the road as drawn there, both ways.
    const lone = ground.find((c) => grid.across(c).some((n) => n >= 0 && road.has(n)))!;
    const [lx, ly] = grid.centre(lone);
    const alone = wallShape(lone, () => false, (c) => road.has(c), grid, lines);
    const run = nearestRun(lines, lx, ly, grid.radius * 2.2);
    expect(alone.pier).toBe(false);
    expect(alone.runs.map((r) => r.angle)).toEqual([run.angle, run.angle + Math.PI]);
    expect(run.distance).toBeLessThan(grid.radius * 2.2);
  });
});

describe("Tower of Ryan: where something may be built", () => {
  it("is every hex off the road with nothing on it, and in Siege and Wild the road too", async () => {
    const { buildableOf } = await import("../src/arcade/tower/ground");
    const { bulwark, BULWARK_PRESETS } = await import("@journey-to-code/games");
    for (const id of ["standard", "siege"]) {
      const s = bulwark.newGame(bulwark.normalize(BULWARK_PRESETS.find((p) => p.id === id)), 1, 6);
      const build = bulwark.view(s).build!;
      const grid = gridOf(build);
      const road = new Set<number>();
      for (const r of build.roads ?? [build.road]) for (const [x, y] of r) if (grid.cellAt(x, y) >= 0) road.add(grid.cellAt(x, y));
      const { free, road: onRoad } = buildableOf(build, grid);
      expect(free.every((c) => !road.has(c))).toBe(true);
      expect(free.length + road.size).toBe(build.cols * build.rows);
      expect(onRoad.length).toBe(id === "siege" ? road.size : 0);
      // A wall may go on the road in either mode; spikes only on the road.
      const walls = buildableOf(build, grid, "also");
      expect(walls.road.length).toBe(road.size);
      expect(walls.free).toEqual(free);
      const spikes = buildableOf(build, grid, "only");
      expect(spikes.free).toEqual([]);
      expect(spikes.road.length).toBe(road.size);
    }
  });

  it("says how each thing in the shop goes on the road", async () => {
    const { roadPlacing } = await import("../src/arcade/tower/ground");
    expect(roadPlacing(undefined)).toBe("never");
    expect(roadPlacing({ key: "dart", label: "Dart", cost: 1, hint: "", range: 2, tone: "green" })).toBe("never");
    expect(roadPlacing({ key: "wall", label: "Wall", cost: 1, hint: "", range: 0, tone: "grey", road: true })).toBe("also");
    expect(roadPlacing({ key: "trap", label: "Spikes", cost: 1, hint: "", range: 0, tone: "red", road: true })).toBe("only");
  });
});
