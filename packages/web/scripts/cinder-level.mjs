// Reads the level out of the Unity project Cinderkeep began as (the `metroidvania-tutorial` branch of
// gamejamdev.js-2024) and writes it as src/cinder/scene1.json: every tile of the scene's tilemap with
// where its picture is on the tile sheet, and where the hero was stood.
//
//   node scripts/cinder-level.mjs <path to the Unity checkout> ["Assets/Scenes/Scene I/scene1.unity"]
//
// The pictures themselves are in Git LFS and are not needed for this: only the scene and the .meta
// files, which are text. Run it again whenever the scene is changed in Unity.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2];
if (!root) throw new Error("usage: node scripts/cinder-level.mjs <unity checkout> [scene path]");
const scenePath = process.argv[3] ?? "Assets/Scenes/Scene I/scene1.unity";

/** Unity knows every file by the guid in the .meta beside it. */
const byGuid = new Map();
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === ".git" || name === "Library") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith(".meta")) {
      const guid = /^guid: (\w+)/m.exec(readFileSync(path, "utf8").slice(0, 4000))?.[1];
      if (guid) byGuid.set(guid, path.slice(0, -5));
    }
  }
})(join(root, "Assets"));

/** A sliced sheet's .meta lists each piece: its rectangle (measured from the bottom left) and its id. */
const sheets = new Map();
function pieces(guid) {
  if (sheets.has(guid)) return sheets.get(guid);
  const found = new Map();
  const path = byGuid.get(guid);
  if (path) {
    const meta = readFileSync(`${path}.meta`, "utf8");
    const each = /name: \S+\n\s+rect:\n\s+serializedVersion: 2\n\s+x: (\d+)\n\s+y: (\d+)\n\s+width: (\d+)\n\s+height: (\d+)[\s\S]*?internalID: (-?\d+)/g;
    for (const m of meta.matchAll(each)) found.set(m[5], [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]);
  }
  sheets.set(guid, found);
  return found;
}

const scene = readFileSync(join(root, scenePath), "utf8");
const docs = scene.split(/^--- /m);
const number = (text, re) => Number(re.exec(text)?.[1] ?? NaN);

// The grid the tilemap is on is scaled (a quarter, in this scene), and the hero is placed in the
// scene's own units, so his place is divided by the grid's scale to give it in tiles.
const gridDoc = docs.find((d) => d.startsWith("!u!156049354"));
const gridObject = /m_GameObject: \{fileID: (\d+)\}/.exec(gridDoc ?? "")?.[1];
const transforms = docs.filter((d) => d.startsWith("!u!4 "));
const transformOf = (objectId) => transforms.find((d) => new RegExp(`m_GameObject: \\{fileID: ${objectId}\\}`).test(d)) ?? "";
const gridScale = number(transformOf(gridObject), /m_LocalScale: \{x: ([-\d.]+)/) || 1;

const tilemap = docs.find((d) => d.startsWith("!u!1839735485"));
if (!tilemap) throw new Error("no tilemap in that scene");
const spriteList = [.../m_TileSpriteArray:\n([\s\S]*?)\n {2}m_TileMatrixArray/.exec(tilemap)[1].matchAll(/m_Data: \{fileID: (-?\d+)(?:, guid: (\w+))?/g)];
const placed = [...tilemap.matchAll(/- first: \{x: (-?\d+), y: (-?\d+), z: 0\}\n\s+second:\n\s+serializedVersion: 2\n\s+m_TileIndex: \d+\n\s+m_TileSpriteIndex: (\d+)/g)];

const tiles = [];
const sheetNames = new Set();
for (const [, x, y, spriteIndex] of placed) {
  const [, fileId, guid] = spriteList[Number(spriteIndex)];
  const rect = guid ? pieces(guid).get(fileId) : undefined;
  if (!rect) throw new Error(`tile at ${x},${y} has no picture on a sheet`);
  sheetNames.add(relative(join(root, "Assets"), byGuid.get(guid)).replaceAll("\\", "/"));
  tiles.push({ x: Number(x), y: Number(y), rect });
}
if (sheetNames.size !== 1) throw new Error(`the level is drawn from ${sheetNames.size} sheets; the game takes one: ${[...sheetNames].join(", ")}`);

const left = Math.min(...tiles.map((t) => t.x));
const top = Math.max(...tiles.map((t) => t.y));
const width = Math.max(...tiles.map((t) => t.x)) - left + 1;
const height = top - Math.min(...tiles.map((t) => t.y)) + 1;

// Each different piece of the sheet once, then every tile as column, row, piece.
const rects = [];
const rectIndex = new Map();
const cells = [];
for (const t of tiles) {
  const key = t.rect.join(",");
  if (!rectIndex.has(key)) rectIndex.set(key, rects.push(t.rect) - 1);
  cells.push(t.x - left, top - t.y, rectIndex.get(key));
}

// The hero: the one sprite in the scene that is not the tilemap.
const heroDoc = docs.find((d) => d.startsWith("!u!212 "));
const heroPlace = transformOf(/m_GameObject: \{fileID: (\d+)\}/.exec(heroDoc ?? "")?.[1]);
const hx = number(heroPlace, /m_LocalPosition: \{x: ([-\d.]+)/);
const hy = number(heroPlace, /m_LocalPosition: \{x: [-\d.]+, y: ([-\d.]+)/);
const start = Number.isFinite(hx) ? { col: Math.floor(hx / gridScale) - left, row: top - Math.floor(hy / gridScale) } : { col: 2, row: 2 };

const out = { from: scenePath, sheet: [...sheetNames][0], tile: 16, gridScale, width, height, start, rects, cells };
const file = fileURLToPath(new URL("../src/cinder/scene1.json", import.meta.url));
writeFileSync(file, `${JSON.stringify(out)}\n`);
console.log(`${tiles.length} tiles, ${width} by ${height}, ${rects.length} pieces of ${out.sheet}; hero at column ${start.col}, row ${start.row} -> ${file}`);
