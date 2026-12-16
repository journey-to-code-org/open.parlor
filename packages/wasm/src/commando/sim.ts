// Parlor Commando's game, running: the Go module instantiated, and the few calls the page makes into
// it. Nothing here touches the DOM, so it runs the same in a page and in Node.
//
// What to draw is not asked for a thing at a time: the module fills a table once a frame (`draw`),
// and the page reads it in place. The numbers here are the Go code's (games/commando/sim): the
// module says what it was built with, and loading checks it agrees.
import { goWasi } from "../../host/go.ts";

/** The bits of a player's input byte. */
export const INPUT = { LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, JUMP: 16, FIRE: 32, HOLD: 64, SPECIAL: 128 } as const;

export const PHASE = { PLAYING: 0, OVER: 1, CLEARED: 2 } as const;

export const TILE = { EMPTY: 0, SOLID: 1, WALKWAY: 2 } as const;

export const POSE = { STAND: 0, RUN: 1, AIR: 2, PRONE: 3, DEAD: 4 } as const;

/** Aims, counted round from straight ahead: east, north-east, north, … */
export const AIM = { E: 0, NE: 1, N: 2, NW: 3, W: 4, SW: 5, S: 6, SE: 7 } as const;

export const DRAW = { PLAYER: 1, SHOT: 2, TARGET: 3 } as const;

/** Flags in a drawn thing's pose, above its low eight bits. */
export const FLAG = { FLIP_X: 1, BLINK: 2, FIRING: 4 } as const;

/** Columns of a row of the draw list. */
export const D = { KIND: 0, WHO: 1, POSE: 2, AIM: 3, FRAME: 4, X: 5, Y: 6, COUNT: 7 } as const;

/** The head-up numbers. */
export const H = { TIC: 0, PHASE: 1, CAM_X: 2, SEATS: 3, EVENTS: 4, LIVES0: 5, SCORE0: 6, LIVES1: 7, SCORE1: 8, DRAWS: 9, COUNT: 10 } as const;

export const EVENT = { SHOT: 1, JUMP: 2, LAND: 3, SPARK: 4, HIT: 5, DESTROYED: 6, DIED: 7, BACK: 8, OVER: 9, CLEARED: 10 } as const;

/** What the module was built with, in the order its `shape` table has them. */
export interface Shape {
  version: number;
  scale: number;
  tile: number;
  screenW: number;
  screenH: number;
  levelW: number;
  levelH: number;
  players: number;
  events: number;
  draws: number;
  drawColumns: number;
  hudColumns: number;
  eventColumns: number;
}
const SHAPE: (keyof Shape)[] = ["version", "scale", "tile", "screenW", "screenH", "levelW", "levelH", "players", "events", "draws", "drawColumns", "hudColumns", "eventColumns"];

/** The version of the game this page was written for (sim.Version). */
export const VERSION = 1;

export interface GameEvent {
  kind: number;
  a: number;
  b: number;
  tic: number;
}

export interface Frame {
  /** Index with H. */
  hud: Int32Array;
  /** `hud[H.DRAWS]` rows of D.COUNT numbers each. */
  rows: Int32Array;
}

export interface Commando {
  readonly shape: Shape;
  start(seed: number, players: number): void;
  /** Plays one tic with each player's input byte; says the phase after it. */
  step(a: number, b?: number): number;
  /** A computer player's input byte for the next tic. */
  bot(player: number): number;
  hash(): number;
  /** What to draw now. The arrays are views of the module's memory, good until the next call into it. */
  frame(): Frame;
  /** What happened in the last step. */
  events(): GameEvent[];
  /** The level's tiles, a row at a time (TILE). A view, as `frame`'s are. */
  tiles(): Uint8Array;
  /** The whole game, as bytes. */
  save(): Uint8Array;
  /** Puts back a game `save` gave, from a module of the same build. */
  load(bytes: Uint8Array): void;
}

interface Exports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  start(seed: number, players: number): void;
  step(a: number, b: number): number;
  bot(player: number): number;
  draw(): void;
  hash(): number;
  shape_at(): number;
  shape_length(): number;
  frame_at(): number;
  events_at(): number;
  event_count(): number;
  tiles_at(): number;
  game_at(): number;
  game_size(): number;
}

/** Instantiates the module. `source` is the .wasm file's bytes, or a module already compiled. */
export async function loadCommando(source: BufferSource | WebAssembly.Module, print?: (line: string) => void): Promise<Commando> {
  let memory: WebAssembly.Memory | undefined;
  const imports = { wasi_snapshot_preview1: goWasi({ name: "commando", memory: () => memory!, stdout: print, stderr: print ?? ((line) => console.warn(line)) }) };
  const instance = source instanceof WebAssembly.Module ? await WebAssembly.instantiate(source, imports) : (await WebAssembly.instantiate(source, imports)).instance;
  const wasm = instance.exports as unknown as Exports;
  memory = wasm.memory;
  wasm._initialize();

  const words = (at: number, length: number) => new Int32Array(wasm.memory.buffer, at, length);
  const table = words(wasm.shape_at(), wasm.shape_length());
  const shape = Object.fromEntries(SHAPE.map((name, i) => [name, table[i] ?? 0])) as unknown as Shape;
  if (shape.version !== VERSION || shape.drawColumns !== D.COUNT || shape.hudColumns !== H.COUNT) {
    throw new Error(`the game module is version ${shape.version} with ${shape.drawColumns}-column draws; this page is for version ${VERSION} with ${D.COUNT}`);
  }

  wasm.start(1, 1);
  return {
    shape,
    start: (seed, players) => wasm.start(seed >>> 0, players),
    step: (a, b = 0) => wasm.step(a & 255, b & 255),
    bot: (player) => wasm.bot(player),
    hash: () => wasm.hash() >>> 0,
    frame() {
      wasm.draw();
      const at = wasm.frame_at();
      const hud = words(at, H.COUNT);
      return { hud, rows: words(at + H.COUNT * 4, (hud[H.DRAWS] ?? 0) * D.COUNT) };
    },
    events() {
      const count = wasm.event_count();
      const log = words(wasm.events_at(), count * shape.eventColumns);
      const n = shape.eventColumns;
      return Array.from({ length: count }, (_, i) => ({ kind: log[i * n] ?? 0, a: log[i * n + 1] ?? 0, b: log[i * n + 2] ?? 0, tic: log[i * n + 3] ?? 0 }));
    },
    tiles: () => new Uint8Array(wasm.memory.buffer, wasm.tiles_at(), shape.levelW * shape.levelH),
    save: () => new Uint8Array(wasm.memory.buffer, wasm.game_at(), wasm.game_size()).slice(),
    load(bytes) {
      if (bytes.length !== wasm.game_size()) throw new Error(`a saved game of ${bytes.length} bytes, not ${wasm.game_size()}: from another build`);
      new Uint8Array(wasm.memory.buffer, wasm.game_at(), bytes.length).set(bytes);
    },
  };
}
