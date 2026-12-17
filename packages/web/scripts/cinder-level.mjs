// Reads the level out of the Unity project Cinderkeep began as (gamejamdev.js-2024) and writes it as
// src/cinder/scene1.json: every tile of the scene's three tilemaps with where its picture is on its
// tile sheet, the torches stood in it, and where the hero starts.
//
//   node scripts/cinder-level.mjs <path to the Unity project, the folder holding Assets> ["Assets/Scenes/Scene I/scene1.unity"]
//
// Only the scene and the .meta files are read, which are text: the pictures are not needed for
// this. Run it again whenever the scene is changed in Unity.
//
// What the scene's tilemaps become:
//   Platform     the stone he stands on and runs into (it is the one with a collider in Unity)
//   Walls        drawn behind, not solid
//   Decorations  drawn behind, not solid
// Tiles on the Platform map that come from the decorations sheet (chains, spikes, bones) were solid
// in Unity only because they were painted on that map. Here they are drawn and not solid: a column
// of them four or more tall is a chain to climb, and the spike picture is a bed of spikes.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2];
if (!root) throw new Error("usage: node scripts/cinder-level.mjs <unity project> [scene path]");
const scenePath = process.argv[3] ?? "Assets/Scenes/Scene I/scene1.unity";
const SOLID_MAP = "Platform";
const SOLID_SHEET = "PlatformerSet1/main_lev_build.png";
const SPIKES = ["other_and_decorative_192"];

/** Unity knows every file by the guid in the .meta beside it. */
const byGuid = new Map();
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith(".meta")) {
      const guid = /^guid: (\w+)/m.exec(readFileSync(path, "utf8").slice(0, 4000))?.[1];
      if (guid) byGuid.set(guid, path.slice(0, -5));
    }
  }
})(join(root, "Assets"));
const assetPath = (guid) => relative(join(root, "Assets"), byGuid.get(guid) ?? "").replaceAll("\\", "/");

/** A sliced sheet's .meta lists each piece: its name, its rectangle (measured from the bottom left) and its id. */
const sliced = new Map();
function pieces(guid) {
  if (sliced.has(guid)) return sliced.get(guid);
  const found = new Map();
  const meta = byGuid.has(guid) ? readFileSync(`${byGuid.get(guid)}.meta`, "utf8") : "";
  const each = /name: (\S+)\n\s+rect:\n\s+serializedVersion: 2\n\s+x: (\d+)\n\s+y: (\d+)\n\s+width: (\d+)\n\s+height: (\d+)[\s\S]*?internalID: (-?\d+)/g;
  for (const m of meta.matchAll(each)) found.set(m[6], { name: m[1], rect: [Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])] });
  sliced.set(guid, found);
  return found;
}

const scene = readFileSync(join(root, scenePath), "utf8");
const docs = scene.split(/^--- /m).slice(1);
const number = (text, re) => Number(re.exec(text)?.[1] ?? NaN);
const objectOf = (doc) => /m_GameObject: \{fileID: (\d+)\}/.exec(doc)?.[1];
const names = new Map(docs.filter((d) => d.startsWith("!u!1 ")).map((d) => [/^!u!1 &(\d+)/.exec(d)[1], /m_Name: (.*)/.exec(d)[1].trim()]));
const transforms = docs.filter((d) => d.startsWith("!u!4 "));
const transformOf = (objectId) => transforms.find((d) => objectOf(d) === objectId) ?? "";
const place = (transform) => [number(transform, /m_LocalPosition: \{x: ([-\d.]+)/), number(transform, /m_LocalPosition: \{x: [-\d.]+, y: ([-\d.]+)/)];

// The grid the tilemaps are on is scaled (a quarter, in this scene): one of Unity's units is that many tiles.
const gridDoc = docs.find((d) => d.startsWith("!u!156049354"));
const gridScale = number(transformOf(objectOf(gridDoc ?? "")), /m_LocalScale: \{x: ([-\d.]+)/) || 1;

const maps = [];
for (const doc of docs.filter((d) => d.startsWith("!u!1839735485"))) {
  const sprites = [.../m_TileSpriteArray:\n([\s\S]*?)\n {2}m_TileMatrixArray/.exec(doc)[1].matchAll(/m_Data: \{fileID: (-?\d+)(?:, guid: (\w+))?/g)];
  const tiles = [];
  for (const [, x, y, spriteIndex] of doc.matchAll(/- first: \{x: (-?\d+), y: (-?\d+), z: 0\}\n\s+second:\n\s+serializedVersion: 2\n\s+m_TileIndex: \d+\n\s+m_TileSpriteIndex: (\d+)/g)) {
    const [, fileId, guid] = sprites[Number(spriteIndex)];
    const piece = guid ? pieces(guid).get(fileId) : undefined;
    if (!piece) throw new Error(`tile at ${x},${y} has no picture on a sheet`);
    tiles.push({ x: Number(x), y: Number(y), sheet: assetPath(guid), ...piece });
  }
  maps.push({ name: names.get(objectOf(doc)), tiles });
}
if (!maps.some((m) => m.name === SOLID_MAP)) throw new Error(`no tilemap called ${SOLID_MAP} in that scene (found: ${maps.map((m) => m.name).join(", ")})`);

const all = maps.flatMap((m) => m.tiles);
const left = Math.min(...all.map((t) => t.x)), top = Math.max(...all.map((t) => t.y));
const width = Math.max(...all.map((t) => t.x)) - left + 1, height = top - Math.min(...all.map((t) => t.y)) + 1;

// Each different piece of a sheet once (sheet, x, y, width, height), then every tile as column, row, piece.
const sheets = [], rects = [], rectIndex = new Map();
function cellsOf(tiles) {
  const cells = [];
  for (const t of tiles) {
    if (!sheets.includes(t.sheet)) sheets.push(t.sheet);
    const key = `${t.sheet}:${t.rect.join(",")}`;
    if (!rectIndex.has(key)) rectIndex.set(key, rects.push([sheets.indexOf(t.sheet), ...t.rect]) - 1);
    cells.push(t.x - left, top - t.y, rectIndex.get(key));
  }
  return cells;
}
const platform = maps.find((m) => m.name === SOLID_MAP).tiles;
const stone = platform.filter((t) => t.sheet === SOLID_SHEET), props = platform.filter((t) => t.sheet !== SOLID_SHEET);
const solid = cellsOf(stone);
const back = cellsOf(maps.filter((m) => m.name !== SOLID_MAP).flatMap((m) => m.tiles));
const decor = cellsOf(props);

// Chains: columns of props four or more tall. Spikes: runs of the spike picture along a row.
const propAt = new Map(props.map((t) => [`${t.x - left},${top - t.y}`, t]));
const ladders = [], spikes = [];
for (const t of props) {
  const col = t.x - left, row = top - t.y;
  if (SPIKES.includes(t.name)) {
    if (SPIKES.includes(propAt.get(`${col - 1},${row}`)?.name)) continue;
    let len = 1;
    while (SPIKES.includes(propAt.get(`${col + len},${row}`)?.name)) len++;
    spikes.push({ col, row: row + 1, len });
  } else if (!propAt.has(`${col},${row - 1}`) || SPIKES.includes(propAt.get(`${col},${row - 1}`)?.name)) {
    let len = 1;
    while (propAt.has(`${col},${row + len}`) && !SPIKES.includes(propAt.get(`${col},${row + len}`).name)) len++;
    if (len >= 4) ladders.push({ col, row, len });
  }
}

// Sprites stood in the scene: the hero (the one with scripts on it) and anything else, by its picture.
const cell = ([x, y]) => ({ col: x - left, row: top - y });
let start = { col: 2, row: 2 };
const torches = [];
for (const doc of docs.filter((d) => d.startsWith("!u!212 "))) {
  const id = objectOf(doc), transform = transformOf(id), [x, y] = place(transform);
  const picture = assetPath(/m_Sprite: \{fileID: -?\d+, guid: (\w+)/.exec(doc)?.[1] ?? "");
  const inGrid = /m_Father: \{fileID: (\d+)\}/.exec(transform)?.[1] !== "0";
  const at = cell(inGrid ? [x, y] : [x / gridScale, y / gridScale]);
  if (names.get(id) === "Player") start = { col: Math.floor(at.col), row: Math.floor(at.row) };
  // A torch's picture is two tiles tall and placed by its middle; `row` here is where its foot is.
  else if (picture.includes("torch")) torches.push({ col: Math.floor(at.col), row: Math.round((at.row + 1) * 100) / 100 });
}

// What the player's scripts were set to in the scene (the numbers typed into Unity's inspector, which override the scripts' own).
const setting = (script, field) => {
  const guid = [...byGuid].find(([, path]) => path.endsWith(script))?.[0];
  const doc = docs.find((d) => d.startsWith("!u!114 ") && guid && d.includes(`guid: ${guid}`));
  return doc ? number(doc, new RegExp(`\\n {2}${field}: ([-\\d.e]+)`)) : undefined;
};
const player = {
  speed: setting("Player.cs", "speed"), speedIncrement: setting("Player.cs", "speedIncrement"),
  jumpForce: setting("PlayerJump.cs", "jumpForce"), jumpTime: setting("PlayerJump.cs", "jumpTime"), jumpForceIncrement: setting("PlayerJump.cs", "jumpForceIncrement"),
  jumpTimeIncrement: setting("PlayerJump.cs", "jumpTimeIncrement"), maxJumpForce: setting("PlayerJump.cs", "maxJumpForce"), baseJumpIncrement: setting("PlayerJump.cs", "baseJumpIncrement"),
};

const out = { from: scenePath, tile: 16, gridScale, width, height, start, sheets, rects, solid, back, decor, ladders, spikes, torches, player };
const file = fileURLToPath(new URL("../src/cinder/scene1.json", import.meta.url));
writeFileSync(file, `${JSON.stringify(out)}\n`);
console.log(`${width} by ${height}: ${solid.length / 3} solid, ${back.length / 3} behind, ${decor.length / 3} props; ${ladders.length} chains, ${spikes.length} spike beds, ${torches.length} torches; hero at ${start.col},${start.row}`);
console.log("player:", JSON.stringify(player));
console.log(`-> ${file}`);
