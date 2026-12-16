// Cinderkeep's level: the tiles laid in Unity (scene1.json, written by scripts/cinder-level.mjs),
// and on top of them everything that happens there. The scene was a cave, a tunnel under it and a
// long bare floor to a flight of stairs; nothing laid there is taken away. What is added is listed
// here as events (a checkpoint, an ambush, a locked door...) and as blocks of extra stone.
import scene from "./scene1.json";

export const T = 16;

export type EnemyKind = "grunt" | "shield" | "brute" | "leaper" | "runner";
export type PickupKind = "gem" | "heart" | "heartUp" | "key" | "feather" | "blade";

/**
 * Everything that can be put in the level. `col` counts tiles from the left; `row` is the row whose
 * top the thing stands on (the main floor is row 39), so a smaller row is higher up.
 */
export type LevelEvent =
  /** A lantern: lights when touched, heals, and is where the hero comes back to. */
  | { type: "checkpoint"; col: number; row: number }
  /** Words shown while the hero stands near. {jump} {attack} {roll} {block} become the player's own buttons. */
  | { type: "sign"; col: number; row: number; text: string }
  /** Something to pick up. `after` names an ambush (its place in this list): hidden until that is won. */
  | { type: "pickup"; what: PickupKind; col: number; row: number; after?: number }
  /** A bed of spikes, `len` tiles long, on the floor of `row`. */
  | { type: "spikes"; col: number; row: number; len: number }
  /** A ledge to stand on, jumped up through from below. Falling ones drop when stood on; moving ones go to `to` and back. */
  | { type: "platform"; kind: "still" | "falling" | "moving"; col: number; row: number; len: number; to?: { col: number; row: number }; period?: number }
  /** A spinning blade going between two places. */
  | { type: "saw"; col: number; row: number; to: { col: number; row: number }; period: number }
  /** A ladder whose top is at `row`, `len` tiles down. */
  | { type: "ladder"; col: number; row: number; len: number }
  | { type: "enemy"; kind: EnemyKind; col: number; row: number }
  /** Gates shut at both ends and enemies drop in, a wave at a time, until all are beaten. */
  | { type: "ambush"; from: number; to: number; row: number; waves: EnemyKind[][] }
  /** A locked door in a wall, `height` tiles tall, standing on `row`. Opens for a key. */
  | { type: "door"; col: number; row: number; height: number }
  /** The Keeper's hall: gates at both ends, shut until it falls. */
  | { type: "boss"; from: number; to: number; row: number }
  /** The way out. */
  | { type: "exit"; col: number; row: number }
  /** A torch on the wall: only light. */
  | { type: "torch"; col: number; row: number };

/** What a tile is: nothing, stone from the Unity scene, stone added here, or a gate or door (shut). */
export const EMPTY = 0, SCENE = 1, ADDED = 2, GATE = 3;

export interface Level {
  width: number;
  height: number;
  /** One of EMPTY, SCENE, ADDED, GATE for each tile, row by row. */
  tiles: Uint8Array;
  /** For each tile, which piece of the sheet it is drawn with (an index into `rects`), or -1. */
  piece: Int16Array;
  /** Pieces of the tile sheet: x, y (from the sheet's bottom, as Unity measures), width, height. */
  rects: number[][];
  /** The sheet's path under the art folder. */
  sheet: string;
  start: { col: number; row: number };
  events: LevelEvent[];
}

const FLOOR = 39;

/** Extra stone: left column, top row, right column, bottom row. */
const BLOCKS: [number, number, number, number][] = [
  [112, 32, 113, 38], // a wall too tall for one jump
  [232, 28, 236, 38], // the first tower
  [252, 30, 256, 38], // the second
  [320, 22, 321, 35], // the wall the locked door is in
  [498, 36, 503, 38], // two steps
  [504, 33, 509, 38],
];

function gems(col: number, row: number, count: number, rise = 0): LevelEvent[] {
  return Array.from({ length: count }, (_, i) => ({ type: "pickup" as const, what: "gem" as const, col: col + i * 2, row: row - Math.round(Math.sin((i / Math.max(1, count - 1)) * Math.PI) * rise) }));
}

function bridge(col: number, row: number, count: number, every: number): LevelEvent[] {
  return Array.from({ length: count }, (_, i) => ({ type: "platform" as const, kind: "falling" as const, col: col + i * every, row, len: 2 }));
}

const EVENTS: LevelEvent[] = [
  // ---- The cave (the part laid out in Unity) ----
  { type: "sign", col: 9, row: FLOOR, text: "Move with {move}. Jump with {jump}: hold it to jump higher." },
  { type: "torch", col: 10, row: 36 },
  ...gems(12, 38, 3),
  { type: "sign", col: 16, row: FLOOR, text: "Mind the gap. Every jump you make leaves your legs a little stronger: the more you jump, the higher you jump." },
  { type: "sign", col: 23, row: FLOOR, text: "Strike with {attack}, three in a row. {roll} rolls through a blow; hold {block} to turn one aside." },
  { type: "enemy", kind: "grunt", col: 33, row: FLOOR },
  { type: "torch", col: 27, row: 36 },
  ...gems(31, 34, 4),
  { type: "enemy", kind: "grunt", col: 41, row: 35 },
  { type: "sign", col: 37, row: FLOOR, text: "The floor is gone ahead, and something glints far below." },
  // ---- The tunnel under it, and what is at the bottom ----
  { type: "torch", col: 52, row: 42 },
  { type: "enemy", kind: "grunt", col: 56, row: 44 },
  ...gems(47, 43, 3),
  { type: "pickup", what: "feather", col: 79, row: 57 },
  { type: "sign", col: 78, row: 57, text: "The Feather: press {jump} again in the air." },
  // ---- Out onto the road ----
  { type: "checkpoint", col: 54, row: FLOOR },
  { type: "platform", kind: "still", col: 61, row: 35, len: 3 },
  { type: "pickup", what: "heartUp", col: 50, row: 30 },
  ...gems(45, 29, 3),
  { type: "enemy", kind: "grunt", col: 70, row: FLOOR },
  { type: "enemy", kind: "grunt", col: 88, row: FLOOR },
  ...gems(76, 38, 5, 2),
  { type: "torch", col: 66, row: 35 },
  { type: "torch", col: 96, row: 35 },
  { type: "sign", col: 107, row: FLOOR, text: "Too tall for one jump. The cave floor had a hole in it..." },
  ...gems(112, 30, 1),
  // ---- Spikes, and ledges that give way ----
  { type: "spikes", col: 124, row: FLOOR, len: 29 },
  { type: "platform", kind: "still", col: 126, row: 36, len: 3 },
  { type: "platform", kind: "falling", col: 132, row: 35, len: 2 },
  { type: "platform", kind: "falling", col: 137, row: 35, len: 2 },
  { type: "platform", kind: "still", col: 142, row: 34, len: 3 },
  { type: "platform", kind: "falling", col: 148, row: 35, len: 2 },
  ...gems(127, 34, 1), ...gems(132, 33, 1), ...gems(137, 33, 1), ...gems(143, 32, 1), ...gems(148, 33, 1),
  { type: "torch", col: 119, row: 35 },
  { type: "torch", col: 157, row: 35 },
  // ---- The first ambush ----
  { type: "checkpoint", col: 162, row: FLOOR },
  { type: "ambush", from: 169, to: 201, row: FLOOR, waves: [["grunt", "grunt", "leaper"], ["shield", "runner"]] },
  { type: "pickup", what: "heart", col: 185, row: 38, after: -1 },
  { type: "torch", col: 176, row: 34 },
  { type: "torch", col: 194, row: 34 },
  // ---- Two towers: a lift up, a ride across ----
  { type: "enemy", kind: "leaper", col: 214, row: FLOOR },
  ...gems(206, 38, 4, 1),
  { type: "platform", kind: "moving", col: 228, row: 38, len: 3, to: { col: 228, row: 28 }, period: 6 },
  { type: "spikes", col: 237, row: FLOOR, len: 15 },
  { type: "platform", kind: "moving", col: 238, row: 28, len: 3, to: { col: 248, row: 28 }, period: 6 },
  { type: "ladder", col: 251, row: 30, len: 9 },
  { type: "platform", kind: "still", col: 250, row: 30, len: 2 },
  ...gems(240, 26, 5),
  { type: "torch", col: 234, row: 26 },
  { type: "enemy", kind: "runner", col: 259, row: FLOOR },
  // ---- A locked door, and its key up above ----
  { type: "checkpoint", col: 273, row: FLOOR },
  { type: "ladder", col: 284, row: 31, len: 8 },
  { type: "platform", kind: "still", col: 280, row: 31, len: 9 },
  { type: "platform", kind: "falling", col: 292, row: 30, len: 2 },
  { type: "platform", kind: "falling", col: 297, row: 30, len: 2 },
  { type: "platform", kind: "still", col: 302, row: 29, len: 10 },
  { type: "enemy", kind: "brute", col: 306, row: 29 },
  { type: "pickup", what: "key", col: 310, row: 29 },
  ...gems(281, 30, 2),
  { type: "enemy", kind: "shield", col: 300, row: FLOOR },
  { type: "sign", col: 315, row: FLOOR, text: "Locked. Its key hangs somewhere above." },
  { type: "door", col: 320, row: FLOOR, height: 3 },
  { type: "torch", col: 317, row: 35 },
  { type: "torch", col: 324, row: 35 },
  // ---- Blades ----
  { type: "pickup", what: "heart", col: 332, row: 38 },
  { type: "enemy", kind: "runner", col: 342, row: FLOOR },
  { type: "enemy", kind: "runner", col: 352, row: FLOOR },
  { type: "saw", col: 360, row: FLOOR, to: { col: 372, row: FLOOR }, period: 3.2 },
  { type: "spikes", col: 376, row: FLOOR, len: 4 },
  ...gems(376, 35, 2),
  { type: "saw", col: 386, row: 33, to: { col: 386, row: FLOOR }, period: 2.4 },
  { type: "enemy", kind: "leaper", col: 392, row: FLOOR },
  // ---- The second ambush, and what it was guarding ----
  { type: "ambush", from: 397, to: 425, row: FLOOR, waves: [["runner", "runner", "leaper"], ["brute", "shield"]] },
  { type: "pickup", what: "blade", col: 411, row: 38, after: -1 },
  { type: "sign", col: 413, row: FLOOR, text: "The Ember Blade: a longer reach and a harder blow." },
  { type: "torch", col: 404, row: 34 },
  { type: "torch", col: 418, row: 34 },
  // ---- The broken bridge ----
  { type: "checkpoint", col: 430, row: FLOOR },
  { type: "spikes", col: 440, row: FLOOR, len: 47 },
  ...bridge(441, 36, 11, 4),
  { type: "saw", col: 463, row: 30, to: { col: 463, row: 37 }, period: 2.6 },
  ...gems(445, 34, 10),
  // ---- Steps, a ride and a mixed company ----
  { type: "enemy", kind: "shield", col: 506, row: 33 },
  { type: "spikes", col: 510, row: FLOOR, len: 16 },
  { type: "platform", kind: "moving", col: 511, row: 33, len: 3, to: { col: 522, row: 33 }, period: 5 },
  ...gems(513, 31, 5),
  { type: "enemy", kind: "brute", col: 540, row: FLOOR },
  { type: "enemy", kind: "leaper", col: 550, row: FLOOR },
  { type: "enemy", kind: "runner", col: 558, row: FLOOR },
  { type: "pickup", what: "heart", col: 568, row: 38 },
  { type: "torch", col: 534, row: 35 },
  { type: "torch", col: 562, row: 35 },
  // ---- The Keeper ----
  { type: "checkpoint", col: 576, row: FLOOR },
  { type: "sign", col: 580, row: FLOOR, text: "The Keeper waits past here. Jump its shockwaves; when it charges, be elsewhere." },
  { type: "boss", from: 585, to: 633, row: FLOOR },
  { type: "torch", col: 596, row: 33 },
  { type: "torch", col: 609, row: 33 },
  { type: "torch", col: 622, row: 33 },
];

/** A `pickup` with `after: -1` belongs to the ambush listed before it. */
function tieRewards(events: LevelEvent[]): LevelEvent[] {
  let ambush = -1;
  return events.map((event, i) => {
    if (event.type === "ambush") ambush = i;
    return event.type === "pickup" && event.after === -1 ? { ...event, after: ambush } : event;
  });
}

export function buildLevel(): Level {
  const { width, height } = scene;
  const tiles = new Uint8Array(width * height);
  const piece = new Int16Array(width * height).fill(-1);
  for (let i = 0; i < scene.cells.length; i += 3) {
    const at = scene.cells[i + 1]! * width + scene.cells[i]!;
    tiles[at] = SCENE;
    piece[at] = scene.cells[i + 2]!;
  }
  // Added stone borrows the floor's own pieces: the long floor is one run of them repeated, so the
  // commonest fourteen in the scene are that run.
  const used = new Map<number, number>();
  for (let i = 2; i < scene.cells.length; i += 3) used.set(scene.cells[i]!, (used.get(scene.cells[i]!) ?? 0) + 1);
  const floorRun = [...used].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([index]) => index).sort((a, b) => scene.rects[a]![0]! - scene.rects[b]![0]!);
  for (const [c0, r0, c1, r1] of BLOCKS)
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        if (tiles[r * width + c]) continue;
        tiles[r * width + c] = ADDED;
        piece[r * width + c] = floorRun[c % floorRun.length] ?? -1;
      }
  // The way out is at the head of the stairs the scene ends with: above the highest stone in its last columns.
  let exit = { col: width - 2, row: FLOOR };
  for (let r = 0; r < height; r++) {
    const c = [width - 1, width - 2, width - 3].find((col) => tiles[r * width + col]);
    if (c !== undefined) { exit = { col: c, row: r }; break; }
  }
  const events = tieRewards([...EVENTS, { type: "exit", ...exit }]);
  return { width, height, tiles, piece, rects: scene.rects, sheet: scene.sheet, start: scene.start, events };
}
