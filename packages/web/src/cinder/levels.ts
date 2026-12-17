// Cinderkeep's levels. The first is the Unity scene (level.ts). Every other level is a LevelFile:
// rows of letters for its stone and a list of events, which is what the admin panel's level editor
// makes and the server keeps. The two that come with the game are written here in the same form.
//
// A LevelFile has no pictures of its own. Its stone is drawn from the first level's tile sheet: for
// each block, the piece the Unity scene used most often for a block with the same neighbours.
import scene from "./scene1.json";
import { moreLevels } from "./levels-more";
import { buildLevel, ENEMY_KINDS, PICKUP_KINDS, SCENE, T, type EnemyKind, type Level, type LevelEvent } from "./level";

/** A level as it is kept: `rows` are its tiles top to bottom, `#` for stone and anything else for air. */
export interface LevelFile {
  id: string;
  name: string;
  rows: string[];
  start: { col: number; row: number };
  events: LevelEvent[];
}

export const MAX_WIDTH = 320, MAX_HEIGHT = 160, MAX_EVENTS = 500;

// ---------- Stone from letters ----------

/** For a block of stone, which of its eight neighbours are stone too, as one number. */
function around(stone: (c: number, r: number) => boolean, c: number, r: number, corners: boolean) {
  let mask = 0, bit = 1;
  for (const [dc, dr] of corners ? [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] : [[0, -1], [1, 0], [0, 1], [-1, 0]]) { if (stone(c + dc!, r + dr!)) mask |= bit; bit <<= 1; }
  return mask;
}

/** Learnt from the Unity scene: the piece it used most for each arrangement of neighbours. */
const learnt = (() => {
  const at = new Map<number, number>();
  for (let i = 0; i < scene.solid.length; i += 3) at.set(scene.solid[i + 1]! * scene.width + scene.solid[i]!, scene.solid[i + 2]!);
  const stone = (c: number, r: number) => c < 0 || c >= scene.width || at.has(r * scene.width + c);
  const tally = (corners: boolean) => {
    const counts = new Map<number, Map<number, number>>();
    for (const [where, piece] of at) {
      const mask = around(stone, where % scene.width, Math.floor(where / scene.width), corners);
      const seen = counts.get(mask) ?? counts.set(mask, new Map()).get(mask)!;
      seen.set(piece, (seen.get(piece) ?? 0) + 1);
    }
    return new Map([...counts].map(([mask, seen]) => [mask, [...seen].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([piece]) => piece)]));
  };
  return { eight: tally(true), four: tally(false) };
})();

export function buildFromFile(file: LevelFile): Level {
  const height = file.rows.length, width = Math.max(1, ...file.rows.map((row) => row.length));
  const tiles = new Uint8Array(width * height);
  file.rows.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === "#") tiles[r * width + c] = SCENE; });
  const stone = (c: number, r: number) => c < 0 || c >= width || (r >= 0 && r < height && tiles[r * width + c] === SCENE);
  const solid: number[] = [];
  for (let r = 0; r < height; r++)
    for (let c = 0; c < width; c++) {
      if (tiles[r * width + c] !== SCENE) continue;
      const choices = learnt.eight.get(around(stone, c, r, true)) ?? learnt.four.get(around(stone, c, r, false)) ?? learnt.four.get(15) ?? [0];
      // Where the scene used more than one piece for the same neighbours, they are mixed, the same way every time.
      solid.push(c, r, choices[(c * 7 + r * 13) % choices.length]!);
    }
  return {
    id: file.id, name: file.name, width, height, tiles, sheets: scene.sheets, rects: scene.rects, solid, back: [], decor: [],
    start: file.start, unit: scene.tile / scene.gridScale, player: scene.player, events: tieRewards(file.events),
  };
}

function tieRewards(events: LevelEvent[]): LevelEvent[] {
  let ambush = -1;
  return events.map((event, i) => {
    if (event.type === "ambush") ambush = i;
    return event.type === "pickup" && event.after === -1 ? { ...event, after: ambush } : event;
  });
}

// ---------- Checking a level that came from somewhere else ----------

const whole = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const within = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

function tidyEvent(raw: unknown, width: number, height: number): LevelEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  const col = (v: unknown) => whole(v, 0, width - 1), row = (v: unknown) => within(v, 0, height);
  const to = e.to && typeof e.to === "object" ? (e.to as Record<string, unknown>) : null;
  switch (e.type) {
    case "checkpoint": case "exit": case "torch": return col(e.col) && row(e.row) ? { type: e.type, col: e.col as number, row: e.row as number } : null;
    case "sign": return col(e.col) && row(e.row) && typeof e.text === "string" && e.text.trim() ? { type: "sign", col: e.col as number, row: e.row as number, text: e.text.trim().slice(0, 240) } : null;
    case "pickup": return col(e.col) && row(e.row) && PICKUP_KINDS.includes(e.what as never) ? { type: "pickup", what: e.what as (typeof PICKUP_KINDS)[number], col: e.col as number, row: e.row as number, ...(e.after === -1 ? { after: -1 } : {}) } : null;
    case "spikes": case "ladder": return col(e.col) && row(e.row) && whole(e.len, 1, 200) ? { type: e.type, col: e.col as number, row: e.row as number, len: e.len } : null;
    case "enemy": return col(e.col) && row(e.row) && ENEMY_KINDS.includes(e.kind as never) ? { type: "enemy", kind: e.kind as EnemyKind, col: e.col as number, row: e.row as number } : null;
    case "platform": {
      if (!col(e.col) || !row(e.row) || !whole(e.len, 1, 40) || !["still", "falling", "moving"].includes(e.kind as string)) return null;
      const moving = e.kind === "moving" && to && col(to.col) && row(to.row);
      return { type: "platform", kind: e.kind as "still" | "falling" | "moving", col: e.col as number, row: e.row as number, len: e.len, ...(moving ? { to: { col: to.col as number, row: to.row as number }, period: within(e.period, 1, 60) ? e.period : 5 } : {}) };
    }
    case "saw": return col(e.col) && row(e.row) && to && col(to.col) && row(to.row) ? { type: "saw", col: e.col as number, row: e.row as number, to: { col: to.col as number, row: to.row as number }, period: within(e.period, 0.5, 60) ? e.period : 3 } : null;
    case "door": return col(e.col) && row(e.row) && whole(e.height, 1, 30) ? { type: "door", col: e.col as number, row: e.row as number, height: e.height } : null;
    case "boss": return col(e.from) && col(e.to) && (e.to as number) - (e.from as number) >= 14 && row(e.row) ? { type: "boss", from: e.from as number, to: e.to as number, row: e.row as number } : null;
    case "ambush": {
      if (!col(e.from) || !col(e.to) || (e.to as number) - (e.from as number) < 12 || !row(e.row) || !Array.isArray(e.waves)) return null;
      const waves = e.waves.slice(0, 6).map((wave) => (Array.isArray(wave) ? wave.filter((k): k is EnemyKind => ENEMY_KINDS.includes(k as never)).slice(0, 6) : [])).filter((wave) => wave.length);
      return waves.length ? { type: "ambush", from: e.from as number, to: e.to as number, row: e.row as number, waves } : null;
    }
    default: return null;
  }
}

/** A level from the server or the editor, with anything that isn't a level left out; null if nothing playable is left. */
export function tidyLevelFile(raw: unknown): LevelFile | null {
  if (!raw || typeof raw !== "object") return null;
  const f = raw as Record<string, unknown>;
  if (typeof f.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(f.id) || !Array.isArray(f.rows) || f.rows.length < 6 || f.rows.length > MAX_HEIGHT) return null;
  if (!f.rows.every((row): row is string => typeof row === "string" && row.length <= MAX_WIDTH)) return null;
  const width = Math.max(...f.rows.map((row) => row.length)), height = f.rows.length;
  if (width < 12) return null;
  const start = f.start as { col?: unknown; row?: unknown } | undefined;
  if (!start || !whole(start.col, 0, width - 1) || !whole(start.row, 0, height - 1)) return null;
  const events = (Array.isArray(f.events) ? f.events : []).slice(0, MAX_EVENTS).map((e) => tidyEvent(e, width, height)).filter((e): e is LevelEvent => e !== null);
  if (!events.some((e) => e.type === "exit")) return null;
  return { id: f.id, name: typeof f.name === "string" && f.name.trim() ? f.name.trim().slice(0, 60) : "A level", rows: f.rows.map((row) => row.padEnd(width, " ")), start: { col: start.col, row: start.row }, events };
}

// ---------- The two that come with the game ----------

/** A sheet of air to carve a level into, with the same helpers the two levels below are written with. */
function sheet(width: number, height: number) {
  const grid = Array.from({ length: height }, () => Array<string>(width).fill(" "));
  const fill = (c0: number, r0: number, c1: number, r1: number, what = "#") => { for (let r = Math.max(0, r0); r <= Math.min(height - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(width - 1, c1); c++) grid[r]![c] = what; };
  return { fill, clear: (c0: number, r0: number, c1: number, r1: number) => fill(c0, r0, c1, r1, " "), rows: () => grid.map((row) => row.join("")) };
}
const gems = (col: number, row: number, count: number, every = 2): LevelEvent[] => Array.from({ length: count }, (_, i) => ({ type: "pickup" as const, what: "gem" as const, col: col + i * every, row }));

/**
 * The Well: straight up. Each ledge is a little further above the last than the one before, by just
 * what his legs have gained from the jumps it took to get there. Wisps drift in the shaft.
 */
function theWell(): LevelFile {
  const width = 34, rises = [2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 7, 8], height = rises.reduce((a, b) => a + b, 0) + 14;
  const s = sheet(width, height), events: LevelEvent[] = [];
  s.fill(0, 0, 1, height - 1); s.fill(width - 2, 0, width - 1, height - 1); s.fill(0, height - 2, width - 1, height - 1); s.fill(0, 0, width - 1, 1);
  const floor = height - 2;
  let row = floor;
  events.push({ type: "sign", col: 5, row: floor, text: "The Well. The way out is at the top. Each ledge is a little higher than the last, and so is each jump." }, { type: "torch", col: 9, row: floor - 1 });
  rises.forEach((rise, i) => {
    row -= rise;
    const left = i % 2 === 0, c0 = left ? 2 : width - 16, c1 = left ? 15 : width - 3;
    s.fill(c0, row, c1, row);
    events.push(...gems(left ? 5 : width - 12, row - 1, 3, 3));
    if (i === 4 || i === 9 || i === 13) events.push({ type: "checkpoint", col: left ? 4 : width - 5, row });
    if (i === 3 || i === 8) events.push({ type: "enemy", kind: "grunt", col: left ? 11 : width - 12, row });
    if (i === 6 || i === 11) events.push({ type: "enemy", kind: "spitter", col: left ? 4 : width - 5, row });
    if (i === 10 || i === 14) events.push({ type: "enemy", kind: "archer", col: left ? 5 : width - 6, row });
    if (i >= 2 && i % 2 === 0) events.push({ type: "enemy", kind: "wisp", col: 17, row: row - 2 });
    if (i === 7) events.push({ type: "pickup", what: "heart", col: left ? 13 : width - 14, row: row - 1 });
    if (i === 12) events.push({ type: "pickup", what: "heartUp", col: left ? 13 : width - 14, row: row - 1 });
    if (i === 5 || i === 12) events.push({ type: "saw", col: left ? 18 : 8, row: row - 1, to: { col: left ? 26 : 15, row: row - 1 }, period: 3 });
  });
  // The top: a floor across the shaft with a gap to come up through, and the way out on it.
  const top = row - 6;
  s.fill(2, top, width - 3, top); s.clear(15, top, 19, top);
  events.push({ type: "platform", kind: "still", col: 15, row: top + 3, len: 5 }, { type: "sign", col: 8, row: top, text: "Out of the Well." }, { type: "exit", col: 5, row: top }, ...gems(21, top - 1, 4));
  return { id: "well", name: "The Well", rows: s.rows(), start: { col: 6, row: floor - 2 }, events };
}

/**
 * The Long Road: one way, left to right, and everything on it. Pits no wider than he can jump when
 * he arrives, ledges that give way, blades, a locked gate with its key up a side path, every kind
 * of enemy, an ambush, and a captain and his company holding the hall at the end.
 */
function theLongRoad(): LevelFile {
  const width = 250, height = 30, floor = 22;
  const s = sheet(width, height), events: LevelEvent[] = [];
  s.fill(0, floor, width - 1, floor + 2); s.fill(0, 0, 1, floor); s.fill(width - 2, 0, width - 1, floor);
  const pit = (from: number, to: number) => s.clear(from, floor, to, floor + 2);
  events.push({ type: "sign", col: 5, row: floor, text: "The Long Road. Keep moving: the further you run, the faster you run." }, { type: "torch", col: 8, row: floor - 1 }, ...gems(10, floor - 1, 5));
  pit(18, 19); pit(27, 28);
  events.push({ type: "enemy", kind: "grunt", col: 35, row: floor }, ...gems(22, floor - 2, 2));
  // Steps up and down, with a spitter on top.
  s.fill(42, floor - 1, 53, floor - 1); s.fill(45, floor - 2, 53, floor - 2); s.fill(48, floor - 3, 53, floor - 3);
  events.push({ type: "enemy", kind: "spitter", col: 51, row: floor - 3 }, ...gems(46, floor - 4, 3), { type: "checkpoint", col: 58, row: floor });
  // A long pit under ledges that give way.
  pit(63, 79);
  for (let c = 64; c <= 78; c += 4) events.push({ type: "platform", kind: "falling", col: c, row: floor, len: 2 }, { type: "pickup", what: "gem", col: c, row: floor - 2 });
  events.push({ type: "enemy", kind: "wisp", col: 71, row: floor - 4 }, { type: "enemy", kind: "wisp", col: 77, row: floor - 5 });
  events.push({ type: "enemy", kind: "shield", col: 88, row: floor }, { type: "enemy", kind: "archer", col: 97, row: floor }, { type: "spikes", col: 92, row: floor, len: 2 });
  // Blades, and a wall with the key above it.
  events.push({ type: "saw", col: 103, row: floor, to: { col: 110, row: floor }, period: 2.8 }, { type: "saw", col: 114, row: floor - 5, to: { col: 114, row: floor }, period: 2.4 }, { type: "checkpoint", col: 119, row: floor });
  s.fill(124, floor - 4, 134, floor - 4); s.fill(133, floor - 12, 134, floor - 5);
  events.push({ type: "ladder", col: 123, row: floor - 4, len: 4 }, { type: "platform", kind: "still", col: 122, row: floor - 4, len: 2 }, { type: "enemy", kind: "leaper", col: 129, row: floor - 4 }, { type: "pickup", what: "key", col: 131, row: floor - 4 });
  events.push({ type: "sign", col: 138, row: floor, text: "A locked gate. The key was back there, up the ladder." }, { type: "door", col: 142, row: floor, height: 9 });
  s.fill(142, 0, 143, floor - 10);
  // Past the gate: the ambush.
  events.push({ type: "pickup", what: "heart", col: 147, row: floor - 1 }, { type: "ambush", from: 150, to: 180, row: floor, waves: [["grunt", "archer", "wisp"], ["shield", "spitter", "leaper"], ["captain"]] }, { type: "pickup", what: "blade", col: 165, row: floor - 1, after: -1 });
  // A lift over spikes.
  events.push({ type: "checkpoint", col: 184, row: floor }, { type: "spikes", col: 190, row: floor, len: 14 }, { type: "platform", kind: "moving", col: 189, row: floor - 2, len: 3, to: { col: 201, row: floor - 2 }, period: 6 }, ...gems(192, floor - 4, 5));
  events.push({ type: "enemy", kind: "captain", col: 212, row: floor }, { type: "enemy", kind: "archer", col: 219, row: floor }, { type: "checkpoint", col: 224, row: floor });
  // The end: the Keeper's cousin holds no hall here; the road just stops at a door.
  events.push({ type: "boss", from: 227, to: 247, row: floor }, { type: "sign", col: 225, row: floor, text: "The road's end is held." }, { type: "exit", col: 245, row: floor });
  return { id: "road", name: "The Long Road", rows: s.rows(), start: { col: 4, row: floor - 2 }, events };
}

/** The Well, the Long Road, and then the nine that get harder (levels-more.ts). */
export const BUILT_IN_FILES: LevelFile[] = [theWell(), theLongRoad(), ...moreLevels()];
/** The levels that come with the game, in the order they are played. */
export const builtInLevels = (): Level[] => [buildLevel(), ...BUILT_IN_FILES.map(buildFromFile)];

/** A new, nearly empty level for the editor to start from. */
export function blankLevelFile(id: string, name: string): LevelFile {
  const s = sheet(60, 24);
  s.fill(0, 20, 59, 23); s.fill(0, 0, 1, 23); s.fill(58, 0, 59, 23);
  return { id, name, rows: s.rows(), start: { col: 4, row: 18 }, events: [{ type: "checkpoint", col: 6, row: 20 }, { type: "exit", col: 55, row: 20 }] };
}

/** Levels made in the admin panel and published, from the parlor's server. None if it can't be reached. */
export async function fetchCustomLevels(base: string): Promise<Level[]> {
  try {
    const answer = await fetch(`${base}cinder/levels`, { headers: { accept: "application/json" } });
    if (!answer.ok || !(answer.headers.get("content-type") ?? "").includes("json")) return [];
    const body = (await answer.json()) as { levels?: unknown[] };
    return (body.levels ?? []).map(tidyLevelFile).filter((f): f is LevelFile => f !== null).map(buildFromFile);
  } catch {
    return [];
  }
}

export { T };
