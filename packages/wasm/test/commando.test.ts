// Parlor Commando's Go module, as the page loads it. The game's own rules are tested in Go
// (games/commando/sim, `go test ./...`); this checks that the .wasm is the same game: the bots'
// game in replay.json, written by native Go, comes to the same tic, score and hash here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { D, DRAW, EVENT, H, INPUT, PHASE, THING, TILE, VERSION, loadCommando } from "../src/commando/sim.ts";
import { namesUsed, type Atlas } from "../src/commando/sprites.ts";

const dir = join(import.meta.dirname, "../games/commando");
const replay = JSON.parse(readFileSync(join(dir, "replay.json"), "utf8")) as {
  version: number;
  seed: number;
  players: number;
  inputs: [number, number, number][];
  tics: number;
  stage: number;
  score: number;
  hash: number;
};

let module: WebAssembly.Module;
beforeAll(async () => {
  module = await WebAssembly.compile(readFileSync(join(dir, "commando.wasm")));
});

describe("the module", () => {
  test("asks only for the WASI host/go.ts gives, and no files", () => {
    const given = ["args_get", "args_sizes_get", "clock_time_get", "environ_get", "environ_sizes_get", "fd_write", "poll_oneoff", "proc_exit", "random_get", "sched_yield"];
    for (const { module: from, name } of WebAssembly.Module.imports(module)) {
      expect(from).toBe("wasi_snapshot_preview1");
      expect(given).toContain(name);
    }
  });

  test("was built from the version of the game this page is for", async () => {
    const game = await loadCommando(module);
    expect(game.shape.version).toBe(VERSION);
    expect(replay.version).toBe(VERSION);
    expect(game.shape.screenW).toBe(480);
    expect(game.shape.screenH).toBe(270);
  });
});

const score = (hud: Int32Array) => (hud[H.PLAYER + 1] ?? 0) + (hud[H.PLAYER + H.PER_PLAYER + 1] ?? 0);

describe("the same game as native Go", () => {
  test("the bots' game in replay.json comes out the same in the .wasm", async () => {
    const game = await loadCommando(module);
    game.start(replay.seed, replay.players);
    for (const [a, b, count] of replay.inputs) for (let n = 0; n < count; n++) game.step(a, b);
    const hud = game.frame().hud;
    expect(hud[H.TIC]).toBe(replay.tics);
    expect(hud[H.STAGE]).toBe(replay.stage);
    expect(score(hud)).toBe(replay.score);
    expect(game.hash()).toBe(replay.hash);
  });

  test("the bots in the module play the same game as the bots that wrote replay.json", async () => {
    const game = await loadCommando(module);
    game.start(replay.seed, replay.players);
    let phase = PHASE.PLAYING as number;
    for (let t = 0; t < replay.tics && phase !== PHASE.OVER; t++) phase = game.step(game.bot(0), game.bot(1));
    expect(game.hash()).toBe(replay.hash);
  });

  test("two modules given the same inputs stay the same game, tic by tic", async () => {
    const [a, b] = await Promise.all([loadCommando(module), loadCommando(module)]);
    a.start(42, 2, 4);
    b.start(42, 2, 4);
    let x = 12345;
    for (let t = 0; t < 3000; t++) {
      x = (x * 1103515245 + 12345) >>> 0;
      const p1 = ((x >>> 8) & 255) | INPUT.RIGHT;
      const p2 = ((x >>> 16) & 255) | INPUT.FIRE;
      a.step(p1, p2);
      b.step(p1, p2);
      if (t % 100 === 0) expect(a.hash()).toBe(b.hash());
    }
    expect(a.hash()).toBe(b.hash());
  });
});

describe("what the page reads", () => {
  test("a saved game put back in another module carries on as the first", async () => {
    const [a, b] = await Promise.all([loadCommando(module), loadCommando(module)]);
    a.start(5, 1);
    for (let t = 0; t < 600; t++) a.step(a.bot(0));
    b.load(a.save());
    expect(b.hash()).toBe(a.hash());
    for (let t = 0; t < 600; t++) {
      a.step(a.bot(0));
      b.step(b.bot(0));
    }
    expect(b.hash()).toBe(a.hash());
    expect(() => b.load(new Uint8Array(10))).toThrow(/another build/);
  });

  test("the draw list has the players, their shots and the enemies; the bar has hearts and lives", async () => {
    const game = await loadCommando(module);
    game.start(1, 2);
    const seen = new Set<number>();
    const things = new Set<number>();
    for (let t = 0; t < 900; t++) {
      game.step(game.bot(0), game.bot(1));
      if (t % 10) continue;
      const { hud, rows } = game.frame();
      for (let r = 0; r < (hud[H.DRAWS] ?? 0); r++) {
        seen.add(rows[r * D.COUNT + D.KIND]!);
        if (rows[r * D.COUNT + D.KIND] === DRAW.THING) things.add(rows[r * D.COUNT + D.WHO]!);
      }
    }
    expect([...seen].sort()).toEqual([DRAW.PLAYER, DRAW.SHOT, DRAW.FOE_SHOT, DRAW.THING]);
    expect(things).toContain(THING.GRUNT);
    game.start(1, 2);
    const hud = game.frame().hud;
    expect([...hud.subarray(H.PLAYER, H.PLAYER + H.PER_PLAYER)]).toEqual([3, 0, 3, 0, 0]);
    expect(hud[H.STAGE]).toBe(1);
    const tiles = game.tiles();
    expect(tiles[game.shape.levelW * (game.shape.levelH - 1)]).toBe(TILE.SOLID);
  });

  test("a later stage of a seed can be started at, and says so", async () => {
    const game = await loadCommando(module);
    game.start(9, 1, 7);
    expect(game.frame().hud[H.STAGE]).toBe(7);
    expect(game.events().map((e) => [e.kind, e.a])).toContainEqual([EVENT.STAGE, 7]);
  });

  test("a jump and a shot are events of the step they happen in, with where", async () => {
    const game = await loadCommando(module);
    game.start(1, 1);
    game.step(INPUT.JUMP | INPUT.FIRE);
    const events = game.events();
    expect(events.map((e) => e.kind)).toContain(EVENT.JUMP);
    const shot = events.find((e) => e.kind === EVENT.SHOT)!;
    expect(shot.x).toBeGreaterThan(48);
    expect(shot.y).toBeLessThan(14 * 16);
    game.step(INPUT.JUMP);
    expect(game.events().map((e) => e.kind)).not.toContain(EVENT.JUMP);
  });
});

describe("the art", () => {
  const atlas = JSON.parse(readFileSync(join(dir, "art/out/atlas.json"), "utf8")) as Atlas;

  test("every picture the page asks for is in the atlas (art/cut.py)", () => {
    const missing = namesUsed(atlas).filter((name) => !atlas.frames[name]);
    expect(missing).toEqual([]);
  });

  test("every picture has a size, and its anchor is on it", () => {
    expect(atlas.scale).toBe(2);
    for (const [name, f] of Object.entries(atlas.frames)) {
      expect(f.w, name).toBeGreaterThan(0);
      expect(f.h, name).toBeGreaterThan(0);
      expect(f.ax, name).toBeLessThanOrEqual(f.w);
      expect(f.ay, name).toBeLessThanOrEqual(f.h);
    }
  });

  test("the players are drawn about their height in the game, and the ground in pieces two tiles wide", () => {
    for (const name of [...(atlas.anims["zu.idle"] ?? []), ...(atlas.anims["bra.idle"] ?? [])]) {
      const f = atlas.frames[name]!;
      expect(f.h / atlas.scale, name).toBeGreaterThanOrEqual(36);
      expect(f.h / atlas.scale, name).toBeLessThanOrEqual(48);
    }
    // And the boss about the size of its box (52 by 68).
    expect(atlas.frames["boss.0"]!.h / atlas.scale).toBeGreaterThanOrEqual(64);
    expect(atlas.frames["boss.0"]!.h / atlas.scale).toBeLessThanOrEqual(84);
    for (const [name, f] of Object.entries(atlas.frames)) {
      if (!name.includes("tile.")) continue;
      expect(f.w / atlas.scale, name).toBe(32);
      if (name.endsWith(".fill")) expect(f.h / atlas.scale, name).toBe(32);
    }
  });
});
