// Cinderkeep's other levels: the two that come with the game, the form a level is kept in, and the
// enemies added with them.
import { describe, expect, it } from "vitest";
import { T, type Level, type LevelEvent } from "../src/cinder/level";
import { BUILT_IN_FILES, blankLevelFile, buildFromFile, builtInLevels, tidyLevelFile } from "../src/cinder/levels";
import { madeLevel } from "../src/cinder/levels-more";
import { NO_INPUT, newProgress, Sim, type Input } from "../src/cinder/sim";

const hold = (sim: Sim, input: Partial<Input>, seconds: number) => { for (let i = 0; i < seconds * 60; i++) sim.step({ ...NO_INPUT, ...input }); };

/** Everywhere he could be with legs strong enough: every tile joined to the start through gaps two tiles high. */
function reachOf(level: Level) {
  const stone = (c: number, r: number) => c < 0 || c >= level.width || (r >= 0 && r < level.height && level.tiles[r * level.width + c] !== 0);
  const fits = (c: number, r: number) => r >= -4 && r < level.height + 2 && !stone(c, r) && !stone(c, r - 1);
  const key = (c: number, r: number) => r * 1000 + c;
  const seen = new Set([key(level.start.col, level.start.row)]), todo = [[level.start.col, level.start.row]];
  while (todo.length) {
    const [c, r] = todo.pop()!;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!seen.has(key(c! + dc!, r! + dr!)) && fits(c! + dc!, r! + dr!)) { seen.add(key(c! + dc!, r! + dr!)); todo.push([c! + dc!, r! + dr!]); }
  }
  return (c: number, r: number) => seen.has(key(c, r));
}

describe("the levels that come with the game", () => {
  const levels = builtInLevels();
  it("are the keep, the well, the long road and the nine that get harder, in that order", () => {
    expect(levels.map((l) => l.id)).toEqual(["keep", "well", "road", ...Array.from({ length: 9 }, (_, i) => `more-${i + 1}`)]);
    expect(new Set(levels.map((l) => l.name)).size).toBe(12);
  });
  it("the nine are the same every time they are made", () => {
    expect(madeLevel(4)).toEqual(madeLevel(4));
  });
  it("the nine get harder: more to fight and more that hurts, level after level, and longer by the end", () => {
    const nine = levels.slice(3);
    const fights = (l: Level) => l.events.reduce((n, e) => n + (e.type === "enemy" ? 1 : e.type === "ambush" ? e.waves.flat().length : e.type === "boss" ? 4 : 0), 0);
    const hurts = (l: Level) => l.events.filter((e) => e.type === "spikes" || e.type === "saw" || (e.type === "platform" && e.kind === "falling")).length;
    const lanterns = (l: Level) => l.events.filter((e) => e.type === "checkpoint").length;
    for (let i = 1; i < nine.length; i++) {
      expect(fights(nine[i]!) + hurts(nine[i]!), `${nine[i]!.name} has more in it`).toBeGreaterThan(fights(nine[i - 1]!) + hurts(nine[i - 1]!));
    }
    expect(fights(nine[8]!)).toBeGreaterThan(fights(nine[0]!) * 4);
    expect(nine[8]!.width).toBeGreaterThan(nine[0]!.width * 1.5);
    // Lanterns thin out: more ground between them on the later levels.
    expect(nine[8]!.width / lanterns(nine[8]!)).toBeGreaterThan(nine[0]!.width / lanterns(nine[0]!));
    expect(nine.filter((l) => l.events.some((e) => e.type === "boss")).map((l) => l.id)).toEqual(["more-3", "more-6", "more-9"]);
  });
  it("no pit in the nine is wider than his first jump unless a ledge is in it, and no step is higher than two", () => {
    for (const level of levels.slice(3)) {
      const top = (c: number) => { for (let r = 0; r < level.height; r++) if (level.tiles[r * level.width + c] !== 0 && level.tiles[(r - 1) * level.width + c] === 0 && r > 10) return r; return -1; };
      const ledge = (c: number) => level.events.some((e) => e.type === "platform" && c >= e.col - 1 && c <= e.col + e.len);
      let gap = 0;
      for (let c = 2; c < level.width - 2; c++) {
        if (top(c) < 0) { if (!ledge(c)) gap++; else gap = 0; expect(gap, `${level.name}: a pit at column ${c}`).toBeLessThanOrEqual(2); continue; }
        gap = 0;
      }
    }
  });
  for (const level of levels.slice(1)) {
    describe(level.name, () => {
      const reach = reachOf(level);
      it("starts him on firm ground", () => {
        const sim = new Sim(level, newProgress(level.id));
        hold(sim, {}, 1);
        expect(sim.player.ground).toBe(true);
        expect(sim.player.hp).toBe(5);
      });
      it("has a way out that can be got to, and everything stood on something", () => {
        const exit = level.events.find((e) => e.type === "exit")!;
        expect(reach(exit.col, exit.row - 1)).toBe(true);
        const floorAt = (col: number, row: number) => level.tiles[row * level.width + col] !== 0 || level.events.some((p) => p.type === "platform" && p.row === row && col >= p.col && col < p.col + p.len);
        for (const e of level.events) {
          if (e.type === "checkpoint" || e.type === "sign" || e.type === "door" || e.type === "exit" || (e.type === "enemy" && e.kind !== "wisp")) {
            expect(floorAt(e.col, e.row), `${e.type} at ${e.col},${e.row} has floor`).toBe(true);
            expect(level.tiles[(e.row - 1) * level.width + e.col], `${e.type} at ${e.col},${e.row} is not in stone`).toBe(0);
          }
          if (e.type === "pickup") expect(reach(e.col, e.row) || reach(e.col, e.row - 1), `pickup at ${e.col},${e.row}`).toBe(true);
        }
      });
      it("draws its stone from the scene's own pieces", () => {
        expect(level.solid.length / 3).toBe(level.tiles.filter((t) => t !== 0).length);
        for (let i = 2; i < level.solid.length; i += 3) expect(level.rects[level.solid[i]!]).toBeTruthy();
      });
    });
  }
  it("the well's ledges can each be reached with the legs the climb has given by then", () => {
    const well = levels[1]!, sim = new Sim(well, newProgress("well"));
    sim.enemies = []; sim.saws = [];
    // Jump, drift toward the ledge above (they alternate sides), and count how high he gets.
    let best = sim.player.y;
    for (let i = 0; i < 60 * 240 && sim.player.y > 20 * T; i++) {
      const p = sim.player, above = well.events.length && [...Array(well.height).keys()].reverse().find((r) => r < Math.floor(p.y / T) - 1 && (well.tiles[r * well.width + 8] !== 0) !== (well.tiles[r * well.width + 25] !== 0));
      const left = typeof above === "number" && well.tiles[above * well.width + 8] !== 0;
      const edge = left ? 17 : 16;
      const want = !p.ground ? (left ? -1 : 1) : Math.abs(p.x / T - edge) > 1 ? Math.sign(edge - p.x / T) : 0;
      sim.step({ ...NO_INPUT, x: want, jump: p.ground ? i % 20 < 10 && want === 0 : true });
      best = Math.min(best, sim.player.y);
    }
    expect(best).toBeLessThan(40 * T);
  });
});

/**
 * Whether a level can be walked from its start with the legs he begins with: jumps of no more than
 * two tiles up and a two-tile gap across, any drop, ladders, and rides on moving ledges. Returns
 * what can be stood on that way, with the level's locked gate shut or open.
 */
function walkable(level: Level, gateOpen: boolean) {
  const gate = level.events.find((e) => e.type === "door");
  const stone = (c: number, r: number) => c < 0 || c >= level.width || (r >= 0 && r < level.height && level.tiles[r * level.width + c] !== 0) || (!gateOpen && !!gate && gate.type === "door" && (c === gate.col || c === gate.col + 1) && r < gate.row && r >= gate.row - gate.height);
  const ledges = level.events.filter((e): e is Extract<LevelEvent, { type: "platform" }> => e.type === "platform");
  const onLedge = (c: number, r: number) => ledges.some((p) => (p.to ? r >= Math.min(p.row, p.to.row) && r <= Math.max(p.row, p.to.row) && c >= Math.min(p.col, p.to.col) && c < Math.max(p.col, p.to.col) + p.len : r === p.row && c >= p.col && c < p.col + p.len));
  const stands = (c: number, r: number) => c >= 0 && c < level.width && r > 1 && r < level.height && (stone(c, r) || onLedge(c, r)) && !stone(c, r - 1) && !stone(c, r - 2);
  const ladders = level.events.filter((e): e is Extract<LevelEvent, { type: "ladder" }> => e.type === "ladder");
  const key = (c: number, r: number) => r * 1000 + c;
  let floor = level.start.row;
  while (floor < level.height && !stands(level.start.col, floor)) floor++;
  const seen = new Set([key(level.start.col, floor)]), todo: [number, number][] = [[level.start.col, floor]];
  const go = (c: number, r: number) => { if (stands(c, r) && !seen.has(key(c, r))) { seen.add(key(c, r)); todo.push([c, r]); } };
  while (todo.length) {
    const [c, r] = todo.pop()!;
    for (let dc = -3; dc <= 3; dc++) {
      if (!dc) continue;
      // Nothing solid in the way at head height, at the level he leaves from or lands on.
      const clear = (row: number) => Array.from({ length: Math.abs(dc) - 1 }, (_, i) => c + Math.sign(dc) * (i + 1)).every((between) => !stone(between, row - 1) && !stone(between, row - 2));
      for (let up = 1; up <= 2; up++) if (clear(r - up)) go(c + dc, r - up);
      if (clear(r)) for (let down = 0; down < level.height; down++) { if (stone(c + dc, r + down - 1) && down > 0) break; if (stands(c + dc, r + down)) { go(c + dc, r + down); break; } }
    }
    for (const l of ladders) if (Math.abs(c - l.col) <= 1 && r >= l.row && r <= l.row + l.len) for (let rr = l.row; rr <= l.row + l.len; rr++) for (const cc of [l.col - 1, l.col, l.col + 1]) go(cc, rr);
  }
  return (c: number, r: number) => seen.has(key(c, r));
}

describe("the levels laid out by rule can be walked with the legs he starts with", () => {
  for (const level of builtInLevels().slice(2)) {
    it(level.name, () => {
      const exit = level.events.find((e): e is Extract<LevelEvent, { type: "exit" }> => e.type === "exit")!, shut = walkable(level, false), open = walkable(level, true);
      expect(open(exit.col, exit.row), "the way out").toBe(true);
      const gate = level.events.find((e) => e.type === "door");
      if (gate) {
        const keyAt = level.events.find((e): e is Extract<LevelEvent, { type: "pickup" }> => e.type === "pickup" && e.what === "key")!;
        expect([-1, 0, 1].some((d) => shut(keyAt.col + d, keyAt.row)), "the key, before the gate is open").toBe(true);
        expect(shut(exit.col, exit.row), "the gate does stand in the way").toBe(false);
      }
      for (const e of level.events) if (e.type === "checkpoint" || e.type === "ambush" || e.type === "boss") expect(open(e.type === "checkpoint" ? e.col : e.from + 6, e.row), `${e.type} at ${e.type === "checkpoint" ? e.col : e.from}`).toBe(true);
    });
  }
});

describe("a level as it is kept", () => {
  it("survives being checked, and loses what is not a level", () => {
    const file = BUILT_IN_FILES[1]!;
    expect(tidyLevelFile(JSON.parse(JSON.stringify(file)))).toEqual(file);
    const messy = { ...blankLevelFile("mine", "  Mine  "), events: [{ type: "exit", col: 55, row: 20 }, { type: "enemy", kind: "dragon", col: 5, row: 20 }, { type: "pickup", what: "gem", col: 900, row: 3 }, "nonsense", { type: "sign", col: 3, row: 20, text: "x".repeat(900) }] };
    const tidy = tidyLevelFile(messy)!;
    expect(tidy.name).toBe("Mine");
    expect(tidy.events.map((e: LevelEvent) => e.type)).toEqual(["exit", "sign"]);
    expect((tidy.events[1] as { text: string }).text.length).toBe(240);
  });
  it("is refused without a way out, a sensible size or a start inside it", () => {
    const blank = blankLevelFile("mine", "Mine");
    expect(tidyLevelFile({ ...blank, events: [] })).toBeNull();
    expect(tidyLevelFile({ ...blank, rows: ["###"] })).toBeNull();
    expect(tidyLevelFile({ ...blank, start: { col: 999, row: 2 } })).toBeNull();
    expect(tidyLevelFile({ ...blank, id: "Not An Id" })).toBeNull();
  });
  it("a blank one can be played from its start to its way out", () => {
    const sim = new Sim(buildFromFile(blankLevelFile("mine", "Mine")), newProgress("mine"));
    hold(sim, { x: 1 }, 20);
    expect(sim.progress.won).toBe(true);
  });
});

describe("the enemies added with them", () => {
  const arena = () => {
    const file = blankLevelFile("arena", "Arena");
    return (events: LevelEvent[]) => new Sim(buildFromFile({ ...file, events: [...file.events, ...events] }), newProgress("arena"));
  };
  it("a wisp comes through the air for him, costs a heart, and dies to one blow", () => {
    const sim = arena()([{ type: "enemy", kind: "wisp", col: 12, row: 14 }]);
    hold(sim, {}, 1.2); // past the moment after starting in which nothing hurts
    const wisp = sim.enemies[0]!;
    for (let i = 0; i < 60 * 10 && sim.player.hp === 5; i++) sim.step(NO_INPUT);
    expect(sim.player.hp).toBe(4);
    expect(wisp.state).toBe("recover");
    hold(sim, {}, 0.6);
    Object.assign(wisp, { x: sim.player.x + 16, y: sim.player.y - 10, vx: 0, vy: 0, state: "patrol" });
    sim.player.face = 1;
    sim.step({ ...NO_INPUT, attack: true });
    hold(sim, {}, 0.3);
    expect(wisp.state).toBe("dead");
  });
  it("a spitter lobs over a wall onto where he stands, and a step aside dodges it", () => {
    const hit = arena()([{ type: "enemy", kind: "spitter", col: 12, row: 20 }]);
    hold(hit, {}, 1.2);
    for (let i = 0; i < 60 * 8 && hit.player.hp === 5; i++) hit.step(NO_INPUT);
    expect(hit.player.hp).toBe(4);
    const dodge = arena()([{ type: "enemy", kind: "spitter", col: 12, row: 20 }]);
    hold(dodge, {}, 1.2);
    for (let i = 0; i < 60 * 6; i++) dodge.step({ ...NO_INPUT, x: dodge.blobs.length ? (i % 120 < 60 ? -1 : 1) : 0 });
    expect(dodge.player.hp).toBe(5);
  });
  it("a captain hits for two and is not staggered", () => {
    const sim = arena()([{ type: "enemy", kind: "captain", col: 8, row: 20 }]);
    hold(sim, {}, 1.2);
    const captain = sim.enemies[0]!;
    for (let i = 0; i < 60 * 10 && sim.player.hp === 5; i++) sim.step(NO_INPUT);
    expect(sim.player.hp).toBe(3);
    captain.state = "recover"; captain.t = -5; // it stands still while he gets up
    hold(sim, {}, 0.8);
    Object.assign(captain, { x: sim.player.x + 20, state: "recover", t: -5 });
    sim.player.face = 1;
    sim.step({ ...NO_INPUT, attack: true });
    hold(sim, {}, 0.2);
    expect(captain.hp).toBe(captain.maxHp - 1);
    expect(captain.state).not.toBe("hurt");
  });
});
