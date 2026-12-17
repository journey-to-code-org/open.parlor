// Cinderkeep's level: the tiles laid in Unity (scene1.json, written by scripts/cinder-level.mjs),
// and on top of them everything that happens there. The scene is a keep of caves 172 tiles by 86:
// a walled room to start in, a long slope under it, rooms in the middle, a chain shaft, a tower of
// wedges and a long roof road. Not a tile of it is changed. What is added is listed here as events
// (a lantern, an ambush, a locked gate...); the chains, spikes and torch painted in the scene come
// with it as events too.
import scene from "./scene1.json";

export const T = 16;

export type EnemyKind = "grunt" | "shield" | "brute" | "leaper" | "archer" | "wisp" | "spitter" | "captain";
export const ENEMY_KINDS: readonly EnemyKind[] = ["grunt", "shield", "brute", "leaper", "archer", "wisp", "spitter", "captain"];
export const PICKUP_KINDS: readonly PickupKind[] = ["gem", "heart", "heartUp", "key", "feather", "blade"];
export type PickupKind = "gem" | "heart" | "heartUp" | "key" | "feather" | "blade";

/**
 * Everything that can be put in the level. `col` counts tiles from the left; `row` is the row whose
 * top the thing stands on (the starting room's floor is row 22), so a smaller row is higher up.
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
  /** A locked gate, `height` tiles tall, standing on `row`. Opens for a key (or is jumped, by legs strong enough). */
  | { type: "door"; col: number; row: number; height: number }
  /** The Keeper's hall: gates at both ends, shut until it falls. */
  | { type: "boss"; from: number; to: number; row: number }
  /** The way out. It stays sealed while the level's boss stands. */
  | { type: "exit"; col: number; row: number }
  /** A torch on the wall: only light. */
  | { type: "torch"; col: number; row: number };

/** What a tile is: nothing, stone from the Unity scene, or a gate (shut). */
export const EMPTY = 0, SCENE = 1, GATE = 3;

/** What the player's scripts were set to in the Unity scene, in Unity's own units (one unit is four tiles). */
export interface PlayerSettings { speed: number; speedIncrement: number; jumpForce: number; jumpTime: number; jumpForceIncrement: number; jumpTimeIncrement: number; maxJumpForce: number; baseJumpIncrement: number }

export interface Level {
  /** What the level is known by in a save and a link, and what it is called. */
  id: string;
  name: string;
  width: number;
  height: number;
  /** One of EMPTY, SCENE, GATE for each tile, row by row. */
  tiles: Uint8Array;
  /** The tile sheets' paths under the art folder. */
  sheets: string[];
  /** Pieces of the sheets: which sheet, then x, y (from the sheet's bottom, as Unity measures), width, height. */
  rects: number[][];
  /** Three lists of tiles to draw, each as column, row, piece, repeated: the stone, what is behind it, and props in front of that. */
  solid: number[];
  back: number[];
  decor: number[];
  start: { col: number; row: number };
  /** Pixels to one of Unity's units. */
  unit: number;
  player: PlayerSettings;
  events: LevelEvent[];
}

function gems(col: number, row: number, count: number, every = 2): LevelEvent[] {
  return Array.from({ length: count }, (_, i) => ({ type: "pickup" as const, what: "gem" as const, col: col + i * every, row }));
}

const ROOM = 22, ROAD = 22, HALL = 84;

const EVENTS: LevelEvent[] = [
  // ---- The room he starts in ----
  { type: "sign", col: 28, row: ROOM, text: "Move with {move}. Jump with {jump}, and hold it to rise. Every jump you make is stronger than the last, and the more you move the faster you run." },
  ...gems(30, ROOM - 1, 4),
  { type: "sign", col: 43, row: ROOM, text: "Strike with {attack}, three in a row. {roll} rolls through a blow; hold {block} to turn one aside." },
  { type: "enemy", kind: "grunt", col: 52, row: ROOM },
  { type: "sign", col: 36, row: ROOM, text: "The floor is gone here. Down is one way on. Up is another, for stronger legs." },
  ...gems(52, 17, 4, 3),
  { type: "pickup", what: "heartUp", col: 65, row: 18 },
  // Three ledges that give way, from the room's edge across to the road.
  { type: "platform", kind: "falling", col: 61, row: 21, len: 2 },
  { type: "platform", kind: "falling", col: 65, row: 21, len: 2 },
  { type: "platform", kind: "falling", col: 69, row: 21, len: 2 },
  // ---- Under the room: the flat, the long platform, the middle rooms ----
  ...gems(69, 26, 5),
  { type: "enemy", kind: "grunt", col: 78, row: 27 },
  ...gems(74, 36, 6, 3),
  { type: "enemy", kind: "leaper", col: 84, row: 37 },
  ...gems(89, 40, 4),
  { type: "checkpoint", col: 80, row: 46 },
  { type: "enemy", kind: "shield", col: 93, row: 46 },
  { type: "pickup", what: "heart", col: 71, row: 47 },
  { type: "sign", col: 98, row: 46, text: "The chains go down. Hold {move} up or down on them to climb." },
  // ---- The foot of the chains: spikes, bones and a key ----
  { type: "enemy", kind: "brute", col: 113, row: 72 },
  { type: "pickup", what: "key", col: 116, row: 71 },
  ...gems(112, 71, 2),
  // ---- The long slope's foot ----
  { type: "checkpoint", col: 92, row: 76 },
  ...gems(90, 75, 3),
  // ---- The Keeper's hall, at the bottom of everything ----
  { type: "checkpoint", col: 140, row: 70 },
  { type: "sign", col: 138, row: 70, text: "The Keeper waits below. Jump its shockwaves; when it charges, be elsewhere." },
  { type: "saw", col: 136, row: 77, to: { col: 143, row: 77 }, period: 3 },
  { type: "boss", from: 126, to: 153, row: HALL },
  // ---- Inside the tower ----
  { type: "pickup", what: "feather", col: 149, row: 70 },
  { type: "pickup", what: "blade", col: 152, row: 75 },
  // ---- The road along the roof ----
  { type: "checkpoint", col: 75, row: ROAD },
  { type: "platform", kind: "moving", col: 83, row: 21, len: 3, to: { col: 83, row: 13 }, period: 7 },
  ...gems(86, ROAD - 1, 4),
  { type: "enemy", kind: "grunt", col: 92, row: ROAD },
  { type: "spikes", col: 97, row: ROAD, len: 3 },
  { type: "enemy", kind: "archer", col: 106, row: ROAD },
  { type: "saw", col: 110, row: ROAD, to: { col: 118, row: ROAD }, period: 3.2 },
  ...gems(111, ROAD - 3, 4),
  { type: "sign", col: 121, row: ROAD, text: "A locked gate. Its key lies at the foot of the chains... or legs strong enough will clear it." },
  { type: "door", col: 124, row: ROAD, height: 8 },
  { type: "pickup", what: "heart", col: 128, row: ROAD - 1 },
  { type: "ambush", from: 131, to: 160, row: ROAD, waves: [["grunt", "grunt", "leaper"], ["shield", "archer", "brute"]] },
  { type: "pickup", what: "heart", col: 145, row: ROAD - 1, after: -1 },
  ...gems(163, ROAD - 1, 4),
  // ---- The way out, on the ledge over the road's start ----
  { type: "sign", col: 71, row: 13, text: "The way out. It is sealed while the Keeper stands." },
  { type: "exit", col: 77, row: 13 },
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
  for (let i = 0; i < scene.solid.length; i += 3) tiles[scene.solid[i + 1]! * width + scene.solid[i]!] = SCENE;
  // What was painted in the scene: its chains are ladders, its spikes are spikes, its torch is a torch.
  const painted: LevelEvent[] = [
    ...scene.ladders.map((l) => ({ type: "ladder" as const, ...l })),
    ...scene.spikes.map((s) => ({ type: "spikes" as const, ...s })),
    ...scene.torches.map((t) => ({ type: "torch" as const, ...t })),
  ];
  return {
    id: "keep", name: "The Keep", width, height, tiles, sheets: scene.sheets, rects: scene.rects, solid: scene.solid, back: scene.back, decor: scene.decor,
    start: scene.start, unit: scene.tile / scene.gridScale, player: scene.player, events: tieRewards([...EVENTS, ...painted]),
  };
}
