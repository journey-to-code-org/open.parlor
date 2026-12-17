// Cinderkeep's rules, played by holding buttons: the level is the Unity scene intact, the hero moves
// as the Unity project's scripts had him move, and each kind of event does what it says.
import { describe, expect, it } from "vitest";
import { buildLevel, T, type LevelEvent } from "../src/cinder/level";
import { NO_INPUT, newProgress, Sim, type Input } from "../src/cinder/sim";

const level = buildLevel();
const hold = (sim: Sim, input: Partial<Input>, seconds: number) => { for (let i = 0; i < seconds * 60; i++) sim.step({ ...NO_INPUT, ...input }); };
const indexOf = (match: (e: LevelEvent) => boolean, nth = 0) => level.events.map((e, i) => (match(e) ? i : -1)).filter((i) => i >= 0)[nth]!;
/** A game with the hero stood on a tile's floor (`row` is the floor's row), or at the start. */
function at(place?: { col: number; row: number }, more: Partial<ReturnType<typeof newProgress>> = {}) {
  const sim = new Sim(level, { ...newProgress(), ...more });
  if (place) Object.assign(sim.player, { x: place.col * T + 8, y: place.row * T });
  hold(sim, {}, 0.05);
  sim.player.safe = 0;
  return sim;
}
/** How high a held jump goes from where he stands. */
function leap(sim: Sim) {
  const from = sim.player.y;
  let top = from;
  for (let i = 0; i < 600; i++) { sim.step({ ...NO_INPUT, jump: i < 300 }); top = Math.min(top, sim.player.y); if (i > 20 && sim.player.ground) break; }
  hold(sim, {}, 0.1);
  return from - top;
}

/** Everywhere he could be with legs strong enough: every tile joined to the start through gaps two tiles high. */
const reach = (() => {
  const stone = (c: number, r: number) => r >= 0 && r < level.height && level.tiles[r * level.width + c] !== 0;
  const fits = (c: number, r: number) => c >= 0 && c < level.width && r >= -4 && r < level.height + 2 && !stone(c, r) && !stone(c, r - 1);
  const key = (c: number, r: number) => r * 1000 + c;
  const seen = new Set([key(level.start.col, level.start.row)]), todo = [[level.start.col, level.start.row]];
  while (todo.length) {
    const [c, r] = todo.pop()!;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!seen.has(key(c! + dc!, r! + dr!)) && fits(c! + dc!, r! + dr!)) { seen.add(key(c! + dc!, r! + dr!)); todo.push([c! + dc!, r! + dr!]); }
  }
  return (c: number, r: number) => seen.has(key(c, r));
})();

describe("the level", () => {
  it("is the Unity scene with nothing changed", () => {
    expect([level.width, level.height]).toEqual([172, 86]);
    expect(level.tiles.filter((t) => t === 1).length).toBe(2504);
    expect(level.back.length / 3 + level.decor.length / 3).toBe(954 + 53);
    expect(level.sheets).toEqual(["PlatformerSet1/main_lev_build.png", "PlatformerSet1/other_and_decorative.png"]);
  });
  it("carries the numbers set on the player's scripts in the scene", () => {
    expect(level.player).toEqual({ speed: 1, speedIncrement: 0.001, jumpForce: 1.75, jumpTime: 0.25, jumpForceIncrement: 0.09, jumpTimeIncrement: 0.0025, maxJumpForce: 20, baseJumpIncrement: 0.1 });
    expect(level.unit).toBe(64);
  });
  it("makes ladders of the scene's chains, spikes of its spikes and a torch of its torch", () => {
    expect(level.events.filter((e) => e.type === "ladder").map((e) => e.col)).toEqual([102, 103]);
    expect(level.events.filter((e) => e.type === "torch").length).toBe(1);
    expect(level.events.filter((e) => e.type === "spikes").length).toBe(5);
  });
  it("starts the hero on the floor of the room he was stood in", () => {
    const sim = at();
    expect(sim.player.ground).toBe(true);
    expect(sim.player.y).toBe(22 * T);
    expect(Math.floor(sim.player.x / T)).toBe(26);
  });
  it("stands everything on something, somewhere he can get to", () => {
    const sim = at();
    for (const gate of sim.gates) if (gate.door) for (let r = gate.top; r <= gate.bottom; r++) sim.tiles[r * level.width + gate.col] = 0;
    for (const e of level.events) {
      if (e.type === "platform" || e.type === "saw" || e.type === "ladder" || e.type === "torch" || e.type === "spikes") continue;
      const where = `${e.type} at ${"col" in e ? e.col : e.from},${e.row}`;
      if (e.type === "pickup") { expect(reach(e.col, e.row) || reach(e.col, e.row - 1), `${where} can be got to`).toBe(true); continue; }
      for (const col of e.type === "ambush" || e.type === "boss" ? [e.from + 1, Math.round((e.from + e.to) / 2), e.to - 1] : [e.col]) {
        const stone = sim.solid(col, e.row) || level.events.some((p) => p.type === "platform" && p.row === e.row && col >= p.col && col < p.col + p.len);
        expect(stone, `${where} has floor at ${col}`).toBe(true);
        expect(reach(col, e.row - 1), `${where} can be got to at ${col}`).toBe(true);
      }
    }
  });
});

describe("moving, as the Unity scripts had it", () => {
  it("leaves the ground at 1.75 and rises while the button is held, a little over two tiles at first", () => {
    const sim = at();
    sim.step({ ...NO_INPUT, jump: true });
    // Unity's script sets his speed twice on the frame the button goes down: at 1.75, then, the button being held, at the force already grown.
    expect(sim.player.vy).toBeCloseTo(-(1.75 + 0.18) * 64 + (9.81 * 64) / 60, 0);
    const high = leap(at());
    expect(high).toBeGreaterThan(34);
    expect(high).toBeLessThan(44);
  });
  it("jumps harder every time: 0.18 more each jump", () => {
    const sim = at();
    const heights = [leap(sim), leap(sim), leap(sim), leap(sim), leap(sim)];
    expect(sim.progress.jumpForce).toBeCloseTo(1.75 + 5 * 0.18, 5);
    for (let i = 1; i < heights.length; i++) expect(heights[i]!).toBeGreaterThan(heights[i - 1]! + 3);
  });
  it("a tap is a hop, a hold is a jump", () => {
    const tap = at({ col: 30, row: 22 }, { jumpForce: 4 }), held = at({ col: 30, row: 22 }, { jumpForce: 4 });
    let low = 1e9;
    tap.step({ ...NO_INPUT, jump: true });
    for (let i = 0; i < 90; i++) { tap.step(NO_INPUT); low = Math.min(low, tap.player.y); }
    expect(22 * T - low).toBeLessThan(leap(held) / 2);
  });
  it("drops back to just over one when the force reaches its limit, and a little higher each time it does", () => {
    const sim = at({ col: 100, row: 22 }, { jumpForce: 19.95 });
    sim.enemies = [];
    leap(sim);
    expect(sim.progress.jumpForce).toBeCloseTo(1 + 0.1 + 0.09, 5);
    expect(sim.progress.baseJump).toBeCloseTo(0.2, 5);
    sim.progress.jumpForce = 19.95;
    hold(sim, {}, 6);
    leap(sim);
    expect(sim.progress.jumpForce).toBeCloseTo(1 + 0.2 + 0.09, 5);
  });
  it("runs at one unit a second to begin with, and faster the more he moves", () => {
    const sim = at({ col: 80, row: 22 });
    const from = sim.player.x;
    hold(sim, { x: 1 }, 1);
    expect(sim.player.x - from).toBeGreaterThan(58);
    expect(sim.player.x - from).toBeLessThan(70);
    hold(sim, { x: 1 }, 9);
    expect(sim.progress.speed).toBeCloseTo(1 + 0.05 * 10, 1);
    hold(sim, {}, 2);
    expect(sim.progress.speed).toBeCloseTo(1 + 0.05 * 10, 1); // standing still teaches nothing
  });
  it("is stopped by stone however strong his legs", () => {
    const sim = at({ col: 30, row: 22 }, { jumpForce: 19, speed: 30 });
    leap(sim);
    expect(sim.player.y).toBe(22 * T); // the room has a roof
    hold(sim, { x: -1 }, 2);
    expect(sim.player.x).toBeGreaterThan(21 * T);
    expect(sim.player.hp).toBe(5);
  });
  it("walks up the scene's one-tile stairs", () => {
    const sim = at({ col: 27, row: 22 });
    hold(sim, { x: -1 }, 3);
    expect(sim.player.y).toBeLessThan(22 * T);
  });
  it("falls through the gap in the room's floor onto the long slope, unhurt", () => {
    const sim = at({ col: 39, row: 22 });
    hold(sim, {}, 3);
    expect(sim.player.y).toBeGreaterThan(30 * T);
    expect(sim.player.ground).toBe(true);
    expect(sim.player.hp).toBe(5);
  });
  it("loses a heart off the bottom of the world and comes back to firm ground", () => {
    const sim = at({ col: 60, row: 60 });
    hold(sim, {}, 6);
    expect(sim.player.hp).toBe(4);
    expect(sim.player.ground).toBe(true);
  });
  it("rolls through a blow", () => {
    const sim = at({ col: 45, row: 22 });
    const before = sim.player.x;
    sim.step({ ...NO_INPUT, x: 1, roll: true });
    expect(sim.player.state).toBe("roll");
    expect(sim.hurt(1, sim.player.x + 10)).toBe("missed");
    hold(sim, {}, 0.6);
    expect(sim.player.x - before).toBeGreaterThan(50);
    expect(sim.player.h).toBe(30);
  });
  it("turns a blow from the front with the shield, not one from behind", () => {
    const sim = at();
    hold(sim, { block: true }, 0.5);
    expect(sim.hurt(1, sim.player.x + 20)).toBe("blocked");
    expect(sim.hurt(1, sim.player.x - 20)).toBe("hit");
    expect(sim.player.hp).toBe(4);
  });
  it("climbs the scene's chains", () => {
    const sim = at({ col: 103, row: 70 });
    const from = sim.player.y;
    hold(sim, { y: -1 }, 3);
    expect(sim.player.state).toBe("climb");
    expect(from - sim.player.y).toBeGreaterThan(150);
  });
});

describe("fighting", () => {
  it("two blows fell a skeleton", () => {
    const sim = at({ col: 48, row: 22 });
    const grunt = sim.enemies.find((e) => e.kind === "grunt")!;
    for (let blow = 0; blow < 2; blow++) { Object.assign(grunt, { x: sim.player.x + 20, y: sim.player.y, state: "recover", t: 0 }); sim.step({ ...NO_INPUT, attack: true }); hold(sim, {}, 0.5); }
    expect(grunt.state).toBe("dead");
  });
  it("an enemy left alone wears him down, and he comes back where he began", () => {
    const sim = at({ col: 50, row: 22 });
    for (let i = 0; i < 60 * 60 && sim.progress.deaths === 0; i++) sim.step(NO_INPUT);
    expect(sim.progress.deaths).toBe(1);
    expect(Math.floor(sim.player.x / T)).toBe(26);
    expect(sim.player.hp).toBe(5);
  });
  it("a shield stops a blow from the front", () => {
    const sim = at({ col: 90, row: 46 });
    const shield = sim.enemies.find((e) => e.kind === "shield")!;
    Object.assign(shield, { x: sim.player.x + 22, y: sim.player.y, face: -1, state: "chase", t: 0 });
    sim.step({ ...NO_INPUT, attack: true });
    hold(sim, {}, 0.2);
    expect(shield.hp).toBe(shield.maxHp);
  });
  it("an archer looses an arrow, which a raised shield stops", () => {
    const sim = at({ col: 100, row: 22 });
    const archer = sim.enemies.find((e) => e.kind === "archer")!;
    sim.enemies = [archer];
    for (let i = 0; i < 600 && !sim.arrows.length; i++) sim.step({ ...NO_INPUT, block: true, x: 1 });
    expect(sim.arrows.length).toBe(1);
    hold(sim, { block: true, x: 1 }, 1.5);
    expect(sim.player.hp).toBe(5);
    const open = at({ col: 100, row: 22 });
    open.enemies = open.enemies.filter((e) => e.kind === "archer");
    for (let i = 0; i < 900 && open.player.hp === 5; i++) open.step(NO_INPUT);
    expect(open.player.hp).toBe(4);
  });
});

describe("events", () => {
  it("a lantern becomes the place he comes back to, and heals", () => {
    const sim = at({ col: 78, row: 22 });
    sim.player.hp = 2;
    hold(sim, { x: -1 }, 2);
    expect(sim.progress.checkpoint).toBe(indexOf((e) => e.type === "checkpoint" && e.col === 75));
    expect(sim.player.hp).toBe(5);
  });
  it("pickups do what they are", () => {
    const key = at({ col: 115, row: 72 });
    key.enemies = [];
    hold(key, { x: 1 }, 1);
    expect(key.progress.keys).toBe(1);
    const gems = at({ col: 28, row: 22 });
    hold(gems, { x: 1 }, 3);
    expect(gems.progress.gems).toBe(4);
  });
  it("the scene's spikes and the road's cost a heart", () => {
    for (const place of [{ col: 106, row: 72 }, { col: 98, row: 22 }]) {
      const sim = at(place);
      sim.enemies = [];
      hold(sim, {}, 0.3);
      expect(sim.player.hp, `spikes at ${place.col}`).toBe(4);
    }
  });
  it("a falling ledge gives way under him and comes back", () => {
    const sim = at({ col: 61, row: 21 });
    const ledge = sim.platforms.find((p) => p.kind === "falling")!;
    expect(sim.player.y).toBe(21 * T);
    hold(sim, {}, 1);
    expect(sim.player.y).toBeGreaterThan(21 * T);
    hold(sim, {}, 3);
    expect(ledge.state).toBe("idle");
  });
  it("the lift carries him up to the ledge the way out is on", () => {
    const sim = at({ col: 84, row: 21 });
    sim.enemies = [];
    let top = 1e9;
    for (let i = 0; i < 60 * 3.6; i++) { sim.step(NO_INPUT); top = Math.min(top, sim.player.y); }
    expect(top).toBeLessThan(13.5 * T);
    expect(sim.player.hp).toBe(5);
  });
  it("an ambush shuts its gates, sends its waves, and opens with a reward", () => {
    const sim = at({ col: 145, row: 22 });
    const ambush = indexOf((e) => e.type === "ambush");
    hold(sim, {}, 0.1);
    expect(sim.fight).toBe(ambush);
    expect(sim.solid(131, 21)).toBe(true);
    for (let wave = 0; wave < 2; wave++) {
      expect(sim.enemies.filter((e) => e.owner === ambush && e.state !== "dead").length).toBe(3);
      for (const e of sim.enemies) if (e.owner === ambush) { e.state = "dead"; e.t = 0; }
      hold(sim, {}, 0.1);
    }
    expect(sim.fight).toBe(-1);
    expect(sim.solid(131, 21)).toBe(false);
    expect(sim.pickups.some((p) => p.what === "heart" && p.event > ambush)).toBe(true);
  });
  it("the locked gate stops weak legs, opens for the key, and is cleared by strong legs", () => {
    const run = (more: Partial<ReturnType<typeof newProgress>>, jump: boolean) => {
      const sim = at({ col: 121, row: 22 }, more);
      sim.enemies = []; sim.saws = [];
      hold(sim, { x: 1, jump }, 4);
      return sim.player.x > 126 * T;
    };
    expect(run({}, true)).toBe(false);
    expect(run({ keys: 1 }, false)).toBe(true);
    expect(run({ jumpForce: 6 }, true)).toBe(true);
  });
  it("the way out is sealed until the Keeper falls", () => {
    const sealed = at({ col: 77, row: 13 });
    hold(sealed, {}, 0.5);
    expect(sealed.progress.won).toBe(false);
    const open = at({ col: 77, row: 13 }, { boss: true });
    hold(open, {}, 0.5);
    expect(open.progress.won).toBe(true);
  });
  it("the Keeper's hall shuts, and opens when it falls", () => {
    const sim = at({ col: 136, row: 84 });
    hold(sim, {}, 0.1);
    const keeper = sim.keeper!;
    expect(keeper).toBeTruthy();
    expect(sim.solid(153, 83)).toBe(true);
    keeper.hp = 1;
    Object.assign(keeper, { x: sim.player.x + 30, state: "recover", t: 0 });
    sim.step({ ...NO_INPUT, attack: true });
    hold(sim, {}, 1.5);
    expect(sim.progress.boss).toBe(true);
    expect(sim.solid(153, 83)).toBe(false);
    expect(sim.exitOpen).toBe(true);
  });
  it("the Keeper can be beaten by someone who only backs off, blocks, rolls and strikes", () => {
    const sim = at({ col: 136, row: 84 }, { speed: 1.8, blade: true });
    for (let i = 0; i < 60 * 300 && !sim.progress.boss && sim.progress.deaths === 0; i++) {
      // The Keeper while it stands, then whoever it called in.
      const p = sim.player, k = sim.keeper ?? sim.enemies.find((e) => e.owner === sim.fight && e.state !== "dead");
      if (!k) { sim.step(NO_INPUT); continue; }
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
