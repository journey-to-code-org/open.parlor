// Cinderkeep's rules, played by holding buttons: the ground holds, the jumps the level asks for can
// be made, and each kind of event does what it says.
import { describe, expect, it } from "vitest";
import { buildLevel, T, type LevelEvent } from "../src/cinder/level";
import { JUMPS_TO_FULL, NO_INPUT, newProgress, Sim, type Input } from "../src/cinder/sim";

const level = buildLevel();
const hold = (sim: Sim, input: Partial<Input>, seconds: number) => { for (let i = 0; i < seconds * 60; i++) sim.step({ ...NO_INPUT, ...input }); };
const indexOf = (match: (e: LevelEvent) => boolean, nth = 0) => level.events.map((e, i) => (match(e) ? i : -1)).filter((i) => i >= 0)[nth]!;
/** A game with the hero stood at a lantern, or put somewhere. */
function at(checkpoint: number, more: Partial<ReturnType<typeof newProgress>> = {}, place?: { col: number; row: number }) {
  const sim = new Sim(level, { ...newProgress(), checkpoint: checkpoint < 0 ? -1 : indexOf((e) => e.type === "checkpoint", checkpoint), ...more });
  if (place) Object.assign(sim.player, { x: place.col * T + 8, y: place.row * T });
  hold(sim, {}, 0.05);
  sim.player.safe = 0;
  return sim;
}

describe("the level", () => {
  it("is the Unity scene with nothing taken away", () => {
    expect(level.width).toBe(649);
    expect(level.tiles.filter((t) => t === 1).length).toBe(1179);
  });
  it("starts the hero on the cave floor where he was stood", () => {
    const sim = at(-1);
    expect(sim.player.ground).toBe(true);
    expect(sim.player.y).toBe(39 * T);
    expect(Math.floor(sim.player.x / T)).toBe(level.start.col);
  });
  it("stands every checkpoint, enemy and sign on something", () => {
    const sim = at(-1);
    for (const e of level.events) {
      if (e.type !== "checkpoint" && e.type !== "enemy" && e.type !== "sign" && e.type !== "door") continue;
      const stone = sim.solid(e.col, e.row) || level.events.some((p) => p.type === "platform" && p.row === e.row && e.col >= p.col && e.col < p.col + p.len);
      expect(stone, `${e.type} at ${e.col},${e.row}`).toBe(true);
      expect(sim.solid(e.col, e.row - 1) && e.type !== "door", `${e.type} at ${e.col},${e.row} is inside stone`).toBe(false);
    }
  });
  it("has its way out at the head of the stairs", () => {
    const exit = level.events.find((e) => e.type === "exit")!;
    expect(exit.col).toBeGreaterThan(640);
    expect(exit.row).toBeLessThan(36);
  });
});

describe("moving", () => {
  it("runs, and stops at a wall", () => {
    const sim = at(-1);
    hold(sim, { x: -1 }, 3);
    expect(sim.player.x).toBe(2 * T + 6);
    expect(sim.player.y).toBe(37 * T); // up the cave's steps to its wall
  });
  it("runs over the one-tile gap in the cave floor but walks into it", () => {
    const sim = at(-1);
    hold(sim, { x: 1 }, 2.2);
    expect(sim.player.x).toBeGreaterThan(22 * T);
    expect(sim.player.hp).toBe(5);
  });
  it("jumps from the cave floor onto the ledge above it", () => {
    const sim = at(-1, {}, { col: 27, row: 39 });
    hold(sim, { x: 1, jump: true }, 0.9);
    hold(sim, {}, 0.3);
    expect(sim.player.y).toBe(35 * T);
  });
  it("a tap jumps lower than a hold", () => {
    const tap = at(-1), held = at(-1);
    let low = 1e9, high = 1e9;
    tap.step({ ...NO_INPUT, jump: true });
    for (let i = 0; i < 60; i++) { tap.step(NO_INPUT); held.step({ ...NO_INPUT, jump: true }); low = Math.min(low, tap.player.y); high = Math.min(high, held.player.y); }
    expect(39 * T - high).toBeGreaterThan(66);
    expect(39 * T - low).toBeLessThan(40);
  });
  it("jumps higher the more he has jumped, up to a quarter more", () => {
    const height = (jumps: number) => {
      const sim = at(-1, { jumps });
      let top = 1e9;
      for (let i = 0; i < 70; i++) { sim.step({ ...NO_INPUT, jump: true }); top = Math.min(top, sim.player.y); }
      return 39 * T - top;
    };
    const fresh = height(0), half = height(JUMPS_TO_FULL / 2), full = height(JUMPS_TO_FULL), beyond = height(JUMPS_TO_FULL * 5);
    expect(half).toBeGreaterThan(fresh + 5);
    expect(full).toBeGreaterThan(half + 5);
    expect(full / fresh).toBeGreaterThan(1.2);
    expect(full / fresh).toBeLessThan(1.3);
    expect(beyond).toBe(full);
  });
  it("counts each jump, and says so when his legs reach a new stage", () => {
    const sim = at(-1, { jumps: JUMPS_TO_FULL / 4 - 1 });
    const said: string[] = [];
    sim.step({ ...NO_INPUT, jump: true });
    said.push(...sim.fx.map((f) => f.type));
    expect(sim.progress.jumps).toBe(JUMPS_TO_FULL / 4);
    expect(said).toContain("stronger");
  });
  it("cannot clear the tall wall without the Feather, however strong his legs, and can with it", () => {
    const over = (feather: boolean) => {
      const sim = at(0, { feather, jumps: JUMPS_TO_FULL * 2 }, { col: 108, row: 39 });
      hold(sim, { x: 1, jump: true }, 0.35);
      hold(sim, { x: 1 }, 0.1);
      hold(sim, { x: 1, jump: true }, 1.5);
      hold(sim, { x: 1 }, 1);
      return sim.player.x > 114 * T;
    };
    expect(over(false)).toBe(false);
    expect(over(true)).toBe(true);
  });
  it("falls through the hole in the cave floor into the tunnel, and can climb back out", () => {
    const sim = at(-1, {}, { col: 38, row: 39 });
    hold(sim, { x: 1 }, 1);
    expect(sim.player.y).toBeGreaterThan(41 * T);
    expect(sim.player.hp).toBe(5);
    hold(sim, { x: -1 }, 1);
    hold(sim, { x: -1, jump: true }, 0.6);
    hold(sim, { x: -1 }, 0.5);
    expect(sim.player.y).toBe(39 * T);
    expect(sim.player.x).toBeLessThan(39 * T);
  });
  it("loses a heart down a pit and comes back to firm ground", () => {
    const sim = at(-1, {}, { col: 20, row: 39 });
    hold(sim, {}, 4);
    expect(sim.player.hp).toBe(4);
    expect(sim.player.ground).toBe(true);
  });
  it("rolls under a blow and through an enemy", () => {
    const sim = at(-1, {}, { col: 30, row: 39 });
    const before = sim.player.x;
    sim.step({ ...NO_INPUT, x: 1, roll: true });
    expect(sim.player.state).toBe("roll");
    expect(sim.hurt(1, sim.player.x + 10)).toBe("missed");
    hold(sim, {}, 0.6);
    expect(sim.player.x - before).toBeGreaterThan(60);
    expect(sim.player.h).toBe(38);
  });
  it("turns a blow from the front with the shield, not one from behind", () => {
    const sim = at(-1);
    hold(sim, { block: true }, 0.5);
    expect(sim.player.state).toBe("block");
    expect(sim.hurt(1, sim.player.x + 20)).toBe("blocked");
    expect(sim.hurt(1, sim.player.x - 20)).toBe("hit");
    expect(sim.player.hp).toBe(4);
  });
  it("climbs a ladder to the ledge at its head", () => {
    const ladder = level.events.find((e) => e.type === "ladder" && e.col === 284)!;
    const sim = at(-1, {}, { col: 284, row: 39 });
    hold(sim, { y: -1 }, 3);
    expect(sim.player.y).toBe(ladder.row * T);
    expect(sim.player.ground).toBe(true);
  });
});

describe("fighting", () => {
  it("three blows fell a grunt", () => {
    const sim = at(-1, {}, { col: 31, row: 39 });
    const grunt = sim.enemies.find((e) => e.kind === "grunt")!;
    Object.assign(grunt, { x: sim.player.x + 20, state: "recover", t: 0 });
    for (let blow = 0; blow < 3 && grunt.state !== "dead"; blow++) { sim.step({ ...NO_INPUT, attack: true }); hold(sim, {}, 0.5); grunt.x = sim.player.x + 20; if (grunt.hp > 0) grunt.state = "recover"; }
    expect(grunt.state).toBe("dead");
  });
  it("an enemy left alone wears the hero down, and he comes back at his lantern", () => {
    const sim = at(0, {}, { col: 68, row: 39 });
    for (let i = 0; i < 60 * 40 && sim.progress.deaths === 0; i++) sim.step(NO_INPUT);
    expect(sim.progress.deaths).toBe(1);
    expect(Math.floor(sim.player.x / T)).toBe(54);
    expect(sim.player.hp).toBe(5);
  });
  it("a shield stops a blow from the front", () => {
    const sim = at(0, {}, { col: 60, row: 39 });
    const shield = sim.enemies.find((e) => e.kind === "shield")!;
    Object.assign(shield, { x: sim.player.x + 22, y: sim.player.y, face: -1, state: "chase", t: 0 });
    sim.step({ ...NO_INPUT, attack: true });
    hold(sim, {}, 0.2);
    expect(shield.hp).toBe(shield.maxHp);
  });
});

describe("events", () => {
  it("a lantern becomes the place he comes back to, and heals", () => {
    const sim = at(-1, {}, { col: 58, row: 39 });
    sim.player.hp = 2;
    hold(sim, { x: -1 }, 1);
    expect(sim.progress.checkpoint).toBe(indexOf((e) => e.type === "checkpoint"));
    expect(sim.player.hp).toBe(5);
  });
  it("pickups do what they are", () => {
    const sim = at(-1, {}, { col: 78, row: 57 });
    hold(sim, { x: 1 }, 0.5);
    expect(sim.progress.feather).toBe(true);
    const gems = at(-1, {}, { col: 11, row: 39 });
    hold(gems, { x: 1 }, 1);
    expect(gems.progress.gems).toBe(3);
  });
  it("spikes cost a heart", () => {
    const sim = at(0, {}, { col: 130, row: 39 });
    hold(sim, {}, 0.3);
    expect(sim.player.hp).toBe(4);
  });
  it("a falling ledge gives way under him and comes back", () => {
    const sim = at(0, {}, { col: 132, row: 35 });
    const ledge = sim.platforms.find((p) => p.kind === "falling")!;
    expect(sim.player.y).toBe(35 * T);
    hold(sim, {}, 1);
    expect(sim.player.y).toBeGreaterThan(35 * T);
    hold(sim, {}, 3);
    expect(ledge.state).toBe("idle");
  });
  it("a moving ledge carries him", () => {
    const sim = at(0, {}, { col: 229, row: 38 });
    let top = 1e9;
    for (let i = 0; i < 60 * 3.2; i++) { sim.step(NO_INPUT); top = Math.min(top, sim.player.y); }
    expect(top).toBeLessThan(29 * T);
    expect(sim.player.hp).toBe(5);
  });
  it("an ambush shuts its gates, sends its waves, and opens with a reward", () => {
    const sim = at(1, {}, { col: 180, row: 39 });
    const ambush = indexOf((e) => e.type === "ambush");
    hold(sim, {}, 0.1);
    expect(sim.fight).toBe(ambush);
    expect(sim.solid(169, 38)).toBe(true);
    for (let wave = 0; wave < 2; wave++) {
      expect(sim.enemies.filter((e) => e.owner === ambush).length).toBeGreaterThan(1);
      for (const e of sim.enemies) if (e.owner === ambush) { e.state = "dead"; e.t = 0; }
      hold(sim, {}, 0.1);
    }
    expect(sim.fight).toBe(-1);
    expect(sim.solid(169, 38)).toBe(false);
    expect(sim.progress.done).toContain(ambush);
    expect(sim.pickups.some((p) => p.what === "heart" && p.event > ambush)).toBe(true);
  });
  it("a door stays shut without its key and opens with it", () => {
    const shut = at(3, {}, { col: 318, row: 39 });
    hold(shut, { x: 1 }, 1.5);
    expect(shut.player.x).toBeLessThan(320 * T);
    const open = at(3, { keys: 1 }, { col: 318, row: 39 });
    hold(open, { x: 1 }, 1.5);
    expect(open.player.x).toBeGreaterThan(322 * T);
    expect(open.progress.keys).toBe(0);
  });
  it("the Keeper's hall shuts, and opens when it falls; then the stairs lead out", () => {
    const sim = at(4, { blade: true, feather: true }, { col: 594, row: 39 });
    hold(sim, {}, 0.1);
    const keeper = sim.keeper!;
    expect(keeper).toBeTruthy();
    expect(sim.solid(633, 38)).toBe(true);
    keeper.hp = 1;
    Object.assign(keeper, { x: sim.player.x + 30, state: "recover", t: 0 });
    sim.step({ ...NO_INPUT, attack: true });
    hold(sim, {}, 1.5);
    expect(sim.progress.boss).toBe(true);
    expect(sim.solid(633, 38)).toBe(false);
    for (let i = 0; i < 60 * 30 && !sim.progress.won; i++) sim.step({ ...NO_INPUT, x: 1, jump: i % 40 < 20 });
    expect(sim.progress.won).toBe(true);
  });
  it("the Keeper can be beaten by someone who only backs off, jumps and strikes", () => {
    const sim = at(4, { blade: true, feather: true }, { col: 594, row: 39 });
    for (let i = 0; i < 60 * 240 && !sim.progress.boss && sim.progress.deaths < 8; i++) {
      const k = sim.keeper, p = sim.player;
      if (!k) { sim.step({ ...NO_INPUT, x: 1 }); continue; }
      const dx = k.x - p.x, toward = dx > 0 ? 1 : -1, near = Math.abs(dx);
      const shock = sim.shocks.find((w) => Math.abs(w.x - p.x) < 36);
      const danger = k.state === "leap" || k.state === "strike" || (k.state === "windup" && near < 80) || (k.state === "charge" && near >= 70);
      const input: Input = shock ? { ...NO_INPUT, x: shock.x > p.x ? 1 : -1, block: true }
        : k.state === "charge" && near < 70 ? { ...NO_INPUT, x: toward, roll: i % 4 < 2 }
        : { ...NO_INPUT, x: danger ? -toward : near > 30 ? toward : 0, attack: !danger && near < 44 && i % 12 === 0 };
      sim.step(input);
    }
    expect(sim.progress.boss).toBe(true);
  });
});
