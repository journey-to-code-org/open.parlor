// The road Tower of Ryan draws. The game's road is a line of square cells, and the creeps walk
// that line. What is painted can bend through the corners and wander a little, so it reads as a
// track worn into the grass rather than a row of blocks. `bend` is 0 to 100: 0 stays on the
// corners, 100 rounds them off and lets the edges drift.

export interface RoadInk {
  shoulder: string;
  dirt: string;
  crown: string;
  rut: string;
  stone: string;
  grass: string;
}

function hash(x: number, y: number): number {
  let n = Math.imul(Math.round(x), 374761393) ^ Math.imul(Math.round(y), 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

interface Pt {
  x: number;
  y: number;
}

/** Points to stroke, already bent. The first and last stay put, so the cave and the gate still meet it. */
export function roadCenterline(points: readonly (readonly [number, number])[], cell: number, bend: number): [number, number][] {
  const pts: Pt[] = points.map(([x, y]) => ({ x, y }));
  if (pts.length < 2) return pts.map((p) => [p.x, p.y]);
  const t = Math.min(1, Math.max(0, bend / 100));
  const radius = cell * (0.08 + 0.5 * t);
  const wander = cell * 0.07 * t;
  const out: Pt[] = [];
  const add = (x: number, y: number, drift: boolean) => {
    if (drift && wander > 0) {
      const prev = out[out.length - 1];
      if (prev) {
        const dx = x - prev.x;
        const dy = y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const n = (hash(x, y) - 0.5) * 2 * wander;
        x += (-dy / len) * n;
        y += (dx / len) * n;
      }
    }
    const last = out[out.length - 1];
    if (last && Math.hypot(last.x - x, last.y - y) < 0.4) return;
    out.push({ x, y });
  };

  add(pts[0]!.x, pts[0]!.y, false);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    const ab = Math.hypot(b.x - a.x, b.y - a.y);
    const bc = Math.hypot(c.x - b.x, c.y - b.y);
    const ux = (b.x - a.x) / (ab || 1);
    const uy = (b.y - a.y) / (ab || 1);
    const vx = (c.x - b.x) / (bc || 1);
    const vy = (c.y - b.y) / (bc || 1);
    const turning = ux * vx + uy * vy < 0.92;
    const r = Math.min(radius, ab * 0.46, bc * 0.46);
    if (!turning || r < 1) {
      add(b.x, b.y, true);
      continue;
    }
    const p0x = b.x - ux * r;
    const p0y = b.y - uy * r;
    const p2x = b.x + vx * r;
    const p2y = b.y + vy * r;
    add(p0x, p0y, true);
    const steps = 8;
    for (let s = 1; s <= steps; s++) {
      const u = s / steps;
      const k = 1 - u;
      add(k * k * p0x + 2 * k * u * b.x + u * u * p2x, k * k * p0y + 2 * k * u * b.y + u * u * p2y, false);
    }
  }
  add(pts[pts.length - 1]!.x, pts[pts.length - 1]!.y, false);
  return out.map((p) => [p.x, p.y]);
}

function normals(line: readonly (readonly [number, number])[]): [number, number][] {
  return line.map((p, i) => {
    const prev = line[Math.max(0, i - 1)]!;
    const next = line[Math.min(line.length - 1, i + 1)]!;
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    return [-dy / len, dx / len];
  });
}

/** How wide the road is here, a little fatter and thinner along its length. */
function widthAt(x: number, y: number, half: number, cell: number): number {
  const step = Math.max(1, cell * 0.5);
  return half * (0.9 + 0.22 * hash(Math.round(x / step), Math.round(y / step)));
}

function fillRibbon(g: CanvasRenderingContext2D, line: readonly (readonly [number, number])[], half: number, cell: number, colour: string) {
  if (line.length < 2) return;
  const n = normals(line);
  g.beginPath();
  line.forEach((p, i) => {
    const w = widthAt(p[0], p[1], half, cell);
    const x = p[0] + n[i]![0] * w;
    const y = p[1] + n[i]![1] * w;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  for (let i = line.length - 1; i >= 0; i--) {
    const p = line[i]!;
    const w = widthAt(p[0], p[1], half, cell);
    g.lineTo(p[0] - n[i]![0] * w, p[1] - n[i]![1] * w);
  }
  g.closePath();
  g.fillStyle = colour;
  g.fill();
}

function strokeOffset(g: CanvasRenderingContext2D, line: readonly (readonly [number, number])[], off: number, colour: string, width: number) {
  const n = normals(line);
  g.beginPath();
  line.forEach((p, i) => {
    const x = p[0] + n[i]![0] * off;
    const y = p[1] + n[i]![1] * off;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.setLineDash([width * 7, width * 5]);
  g.stroke();
  g.setLineDash([]);
}

/** Stones and tufts of grass along the edges, so the shoulder isn't a ruled line. */
function dress(g: CanvasRenderingContext2D, line: readonly (readonly [number, number])[], half: number, cell: number, colour: RoadInk) {
  const n = normals(line);
  const end = Math.max(2, Math.floor(line.length * 0.06));
  for (let i = end; i < line.length - end; i += 2) {
    const p = line[i]!;
    const h = hash(p[0], p[1] + 3);
    if (h < 0.62) continue;
    const side = h < 0.8 ? 1 : -1;
    const nx = n[i]![0] * side;
    const ny = n[i]![1] * side;
    const edge = widthAt(p[0], p[1], half, cell) * 1.05;
    const x = p[0] + nx * edge;
    const y = p[1] + ny * edge;
    if (h > 0.86) {
      g.fillStyle = colour.stone;
      g.beginPath();
      g.ellipse(x, y, cell * 0.035, cell * 0.022, h * 6, 0, Math.PI * 2);
      g.fill();
    } else {
      g.strokeStyle = colour.grass;
      g.lineWidth = Math.max(1, cell * 0.012);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + nx * cell * 0.06, y + ny * cell * 0.06 - cell * 0.02);
      g.stroke();
    }
  }
}

/** Paint the road: a dark shoulder, the dirt, a lighter crown, two ruts, and the rough edge. */
export function paintRoad(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], cell: number, bend: number, ink: RoadInk): void {
  const line = roadCenterline(points, cell, bend);
  if (line.length < 2) return;
  g.lineCap = "round";
  g.lineJoin = "round";
  const t = Math.min(1, Math.max(0, bend / 100));
  const half = cell * (0.4 + 0.05 * t);
  fillRibbon(g, line, half * 1.14, cell, ink.shoulder);
  fillRibbon(g, line, half * 0.9, cell, ink.dirt);
  fillRibbon(g, line, half * 0.46, cell, ink.crown);
  const rut = Math.max(1.5, cell * 0.028);
  strokeOffset(g, line, cell * 0.13, ink.rut, rut);
  strokeOffset(g, line, -cell * 0.13, ink.rut, rut);
  if (t > 0.15) dress(g, line, half, cell, ink);
}

/** A line with `start` and `end` field units cut off its ends (as far as it goes). */
function trimmed(line: readonly (readonly [number, number])[], start: number, end: number): [number, number][] {
  const cut = (pts: [number, number][], by: number) => {
    let left = by;
    while (pts.length > 2 && left > 0) {
      const [ax, ay] = pts[0]!;
      const [bx, by2] = pts[1]!;
      const d = Math.hypot(bx - ax, by2 - ay);
      if (d > left) {
        pts[0] = [ax + ((bx - ax) * left) / d, ay + ((by2 - ay) * left) / d];
        break;
      }
      left -= d;
      pts.shift();
    }
    return pts;
  };
  const pts = cut(line.map((p) => [p[0], p[1]] as [number, number]), start);
  return cut(pts.reverse(), end).reverse();
}

/**
 * Paint roads that meet: every road's shoulder first, then its stones and tufts, then every road's
 * dirt, crown and ruts, so where one road joins another (or a road splits and meets itself) they run
 * together as one surface instead of one's edge cutting across the other. A road whose end lies on
 * another road (`joins` says which ends do) has its ruts stopped short of it.
 */
export function paintRoads(
  g: CanvasRenderingContext2D,
  roads: readonly (readonly (readonly [number, number])[])[],
  cell: number,
  bend: number,
  ink: RoadInk,
  joins: (road: readonly (readonly [number, number])[]) => { start: boolean; end: boolean } = () => ({ start: false, end: false }),
): void {
  const lines = roads.map((r) => ({ line: roadCenterline(r, cell, bend), joined: joins(r) })).filter((l) => l.line.length >= 2);
  g.lineCap = "round";
  g.lineJoin = "round";
  const t = Math.min(1, Math.max(0, bend / 100));
  const half = cell * (0.4 + 0.05 * t);
  for (const { line } of lines) fillRibbon(g, line, half * 1.14, cell, ink.shoulder);
  if (t > 0.15) for (const { line } of lines) dress(g, line, half, cell, ink);
  for (const { line } of lines) fillRibbon(g, line, half * 0.9, cell, ink.dirt);
  for (const { line } of lines) fillRibbon(g, line, half * 0.46, cell, ink.crown);
  const rut = Math.max(1.5, cell * 0.028);
  for (const { line, joined } of lines) {
    const run = trimmed(line, joined.start ? half * 1.05 : 0, joined.end ? half * 1.05 : 0);
    if (run.length < 2) continue;
    strokeOffset(g, run, cell * 0.13, ink.rut, rut);
    strokeOffset(g, run, -cell * 0.13, ink.rut, rut);
  }
}

/** What `paintLaidRoad` and `paintCaveMouth` need of a grid: where a cell is, its corners, what is across each side. */
export interface RoadGrid {
  centre(cell: number): [number, number];
  corners(cell: number, inset?: number): [number, number][];
  across(cell: number): number[];
  radius: number;
}

/**
 * Road the waves laid (Tower of Ryan's Siege and Wild), so it reads as new road joined on to the
 * old: a lane of packed earth out to every road or laid hex beside it, the hex itself tamped down,
 * and timber edging on the sides that face open ground. `k` scales field units to the canvas.
 */
export function paintLaidRoad(g: CanvasRenderingContext2D, laid: readonly number[], isRoad: (cell: number) => boolean, grid: RoadGrid, k = 1): void {
  const at = (p: readonly [number, number]): [number, number] => [p[0] * k, p[1] * k];
  const hex = (cell: number, inset: number) => {
    const pts = grid.corners(cell, inset).map(at);
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  };
  const own = new Set(laid);
  const joined = (n: number) => n >= 0 && (own.has(n) || isRoad(n));
  g.lineCap = "round";
  // The lanes out to whatever it joins: a dark shoulder, then the earth.
  for (const [width, colour] of [[0.62, "#4d3c27"], [0.48, "#a88a5c"]] as const) {
    g.strokeStyle = colour;
    g.lineWidth = grid.radius * 2 * width * k;
    for (const cell of laid) {
      const [x, y] = at(grid.centre(cell));
      for (const n of grid.across(cell)) {
        if (!joined(n)) continue;
        const [nx, ny] = at(grid.centre(n));
        g.beginPath();
        g.moveTo(x, y);
        // Halfway is enough: the hex across is road already, or will draw its own half.
        g.lineTo((x + nx) / 2, (y + ny) / 2);
        g.stroke();
      }
    }
  }
  for (const cell of laid) {
    hex(cell, 22);
    g.fillStyle = "#5b4a33";
    g.fill();
    hex(cell, 58);
    g.fillStyle = "#b39a70";
    g.fill();
    // Tamped: a few darker marks, the same for a cell every time.
    const [cx, cy] = at(grid.centre(cell));
    g.fillStyle = "rgba(77,60,39,0.35)";
    for (let i = 0; i < 5; i++) {
      const a = ((cell * 37 + i * 71) % 360) * (Math.PI / 180);
      const r = ((cell * 13 + i * 29) % 100) / 100;
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * r * grid.radius * 0.45 * k, cy + Math.sin(a) * r * grid.radius * 0.45 * k, 26 * k, 14 * k, a, 0, Math.PI * 2);
      g.fill();
    }
    // Timber edging on every side that faces open ground.
    const pts = grid.corners(cell, 30).map(at);
    grid.across(cell).forEach((n, side) => {
      if (joined(n)) return;
      const [ax, ay] = pts[side]!;
      const [bx, by] = pts[(side + 1) % pts.length]!;
      g.strokeStyle = "#5a3b1c";
      g.lineWidth = 34 * k;
      g.lineCap = "butt";
      g.beginPath();
      g.moveTo(ax + (bx - ax) * 0.1, ay + (by - ay) * 0.1);
      g.lineTo(bx - (bx - ax) * 0.1, by - (by - ay) * 0.1);
      g.stroke();
      g.strokeStyle = "#8a5a2c";
      g.lineWidth = 18 * k;
      g.stroke();
      g.lineCap = "round";
    });
  }
}

/**
 * Where a road comes on at the top of the field: a cave in a heap of rock, timbered like a mine,
 * a lantern each side and the dark going back, with the glow of whatever is coming in it. The road
 * runs up into its mouth. (x, y): the middle of the bottom of the mouth, in field units; `k` scales.
 */
export function paintCaveMouth(g: CanvasRenderingContext2D, x: number, y: number, label: string, labelLeft: boolean, k = 1, glowing = 0.75): void {
  const X = x * k;
  const Y = y * k;
  const u = (n: number) => n * k;
  // The road, on up into the dark.
  g.fillStyle = "#4a4038";
  g.fillRect(X - u(170), Y - u(260), u(340), u(300));
  g.fillStyle = "#8f8576";
  g.fillRect(X - u(130), Y - u(260), u(260), u(300));
  // Rock heaped round the mouth.
  const rocks: [number, number, number, string][] = [
    [-330, -150, 150, "#5c606a"], [330, -150, 150, "#5c606a"], [-250, -300, 170, "#6b6f79"], [250, -300, 170, "#6b6f79"],
    [0, -360, 190, "#737782"], [-450, -40, 110, "#555963"], [450, -40, 110, "#555963"], [-130, -420, 130, "#62666f"], [130, -420, 130, "#62666f"],
  ];
  for (const [dx, dy, r, colour] of rocks) {
    g.fillStyle = colour;
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + dx * 0.01;
      const rr = r * (0.85 + ((i * 37 + dx) % 30) / 100);
      const px = X + u(dx) + Math.cos(a) * u(rr);
      const py = Y + u(dy) + Math.sin(a) * u(rr) * 0.8;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(20,22,28,0.5)";
    g.lineWidth = u(10);
    g.stroke();
  }
  // The mouth: dark, deeper in the middle, and the glow of what is coming.
  g.save();
  g.beginPath();
  g.moveTo(X - u(185), Y + u(20));
  g.lineTo(X - u(185), Y - u(170));
  g.quadraticCurveTo(X, Y - u(330), X + u(185), Y - u(170));
  g.lineTo(X + u(185), Y + u(20));
  g.closePath();
  const dark = g.createLinearGradient(X, Y + u(20), X, Y - u(260));
  dark.addColorStop(0, "#2a2238");
  dark.addColorStop(1, "#0b0712");
  g.fillStyle = dark;
  g.fill();
  g.clip();
  const glow = g.createRadialGradient(X, Y - u(120), u(10), X, Y - u(120), u(200));
  glow.addColorStop(0, `rgba(190,120,255,${glowing})`);
  glow.addColorStop(1, "rgba(120,60,200,0)");
  g.fillStyle = glow;
  g.fillRect(X - u(200), Y - u(330), u(400), u(360));
  g.restore();
  // Mine timbers: two posts and a lintel.
  g.fillStyle = "#5a3b1c";
  for (const side of [-1, 1]) g.fillRect(X + side * u(195) - u(28), Y - u(220), u(56), u(250));
  g.fillRect(X - u(240), Y - u(250), u(480), u(60));
  g.fillStyle = "#8a5a2c";
  for (const side of [-1, 1]) g.fillRect(X + side * u(195) - u(16), Y - u(215), u(32), u(240));
  g.fillRect(X - u(232), Y - u(242), u(464), u(32));
  // A lantern each side.
  for (const side of [-1, 1]) {
    const lx = X + side * u(270);
    const ly = Y - u(150);
    const halo = g.createRadialGradient(lx, ly, u(4), lx, ly, u(110));
    halo.addColorStop(0, "rgba(255,214,120,0.85)");
    halo.addColorStop(1, "rgba(255,180,80,0)");
    g.fillStyle = halo;
    g.fillRect(lx - u(110), ly - u(110), u(220), u(220));
    g.fillStyle = "#2a2a30";
    g.fillRect(lx - u(22), ly - u(34), u(44), u(68));
    g.fillStyle = "#ffd98a";
    g.fillRect(lx - u(14), ly - u(24), u(28), u(44));
  }
  if (label) {
    g.font = `bold ${u(150)}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = u(18);
    g.strokeStyle = "rgba(0,0,0,0.6)";
    const lx = X + (labelLeft ? -1 : 1) * u(430);
    g.strokeText(label, lx, Y - u(110));
    g.fillStyle = "#ff8a8a";
    g.fillText(label, lx, Y - u(110));
  }
}

/**
 * Which way a wall on `cell` runs, in radians (0: along +x): beside a road, parallel to the side it
 * shares with the road (the first such side, going round from down-left, or along the most of them);
 * on a road hex itself, across the way the road goes, as a barricade; with no road near, flat.
 */
export function wallAngle(cell: number, isRoad: (cell: number) => boolean, grid: RoadGrid): number {
  const pts = grid.corners(cell, 0);
  const sides = grid.across(cell);
  const edge = (side: number) => {
    const [ax, ay] = pts[side]!;
    const [bx, by] = pts[(side + 1) % pts.length]!;
    return Math.atan2(by - ay, bx - ax);
  };
  const roadSides = sides.map((n, i) => (n >= 0 && isRoad(n) ? i : -1)).filter((i) => i >= 0);
  if (isRoad(cell)) {
    // The way the road runs through: between its two roadmost sides, if it has two opposite, else
    // towards the one there is. A barricade goes across that.
    const [cx, cy] = grid.centre(cell);
    const towards = roadSides.map((i) => {
      const [nx, ny] = grid.centre(sides[i]!);
      return Math.atan2(ny - cy, nx - cx);
    });
    if (!towards.length) return 0;
    return towards[0]! + Math.PI / 2;
  }
  if (!roadSides.length) return 0;
  // The side of the most road: where two or more road sides meet, the middle one of the run.
  return edge(roadSides[Math.floor((roadSides.length - 1) / 2)]!);
}

/**
 * Roads that leave the field (from a way in, to the gate) carried on further, straight: the point
 * off the top or the bottom moved out to `far` beyond the edge, along the line it was already on, so
 * the road runs on into a cave or under the gate and a picture of the ground past the field's edge
 * paints the very same road. `height`: the field's.
 */
export function reachOut(roads: readonly (readonly (readonly [number, number])[])[], height: number, far: number): [number, number][][] {
  return roads.map((r) => {
    const out = r.map((p) => [p[0], p[1]] as [number, number]);
    const stretch = (end: number, next: number, to: number) => {
      const [x, y] = out[end]!;
      const [nx, ny] = out[next] ?? [x, y];
      const dy = y - ny;
      if (!dy) return;
      out[end] = [x + ((x - nx) * (to - y)) / dy, to];
    };
    if (out.length > 1 && out[0]![1] < 0) stretch(0, 1, -far);
    if (out.length > 1 && out[out.length - 1]![1] > height) stretch(out.length - 1, out.length - 2, height + far);
    return out;
  });
}

/**
 * The hexes that can be built on, outlined over everything (road paint too), so it shows which they
 * are wherever the road swings over a corner of one. `k` scales field units to the canvas.
 */
export function outlineBuildable(g: CanvasRenderingContext2D, cells: Iterable<number>, grid: RoadGrid, k = 1): void {
  const trace = (cell: number, inset: number) => {
    const pts = grid.corners(cell, inset);
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
    g.closePath();
  };
  g.lineJoin = "round";
  for (const cell of cells) {
    trace(cell, 14);
    g.strokeStyle = "rgba(20,28,25,0.75)";
    g.lineWidth = 16 * k;
    g.stroke();
    g.strokeStyle = "rgba(214,232,222,0.6)";
    g.lineWidth = 7 * k;
    g.stroke();
  }
}

/** The way a wall goes: runs out from its middle (angle in radians, length in field units), and whether a pier stands at the middle. */
export interface WallShape {
  runs: { angle: number; length: number }[];
  pier: boolean;
}

/**
 * The road's centre lines as they are painted (the same smoothing as `paintRoads`), for walls to
 * line up with. Kept for as long as the roads are the same.
 */
const lineCache = new Map<string, [number, number][][]>();
export function roadLines(roads: readonly (readonly (readonly [number, number])[])[], cell: number, bend: number): [number, number][][] {
  const key = `${cell}:${bend}:${roads.map((r) => r.map((p) => `${p[0]},${p[1]}`).join(";")).join("|")}`;
  let lines = lineCache.get(key);
  if (!lines) {
    if (lineCache.size > 8) lineCache.clear();
    lines = roads.map((r) => roadCenterline(r, cell, bend));
    lineCache.set(key, lines);
  }
  return lines;
}

/**
 * The nearest point on any of `lines` to (x, y): how far, and which way the road runs there (radians),
 * taken across `span` field units of it either side, so the small wobble of a painted road through
 * its hexes doesn't turn a wall beside it.
 */
export function nearestRun(lines: readonly (readonly [number, number])[][], x: number, y: number, span = 0): { distance: number; angle: number } {
  let best = { distance: Infinity, angle: 0, line: -1, at: 0 };
  lines.forEach((line, li) => {
    // `at`: how far along the line the nearest point is.
    let walked = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1]!;
      const [bx, by] = line[i]!;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const len = Math.sqrt(len2);
      if (!len2) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
      if (d < best.distance) best = { distance: d, angle: Math.atan2(dy, dx), line: li, at: walked + len * t };
      walked += len;
    }
  });
  if (span > 0 && best.line >= 0) {
    const line = lines[best.line]!;
    const pointAt = (want: number): [number, number] => {
      let walked = 0;
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1]!;
        const [bx, by] = line[i]!;
        const len = Math.hypot(bx - ax, by - ay);
        if (walked + len >= want) {
          const t = len ? (want - walked) / len : 0;
          return [ax + (bx - ax) * t, ay + (by - ay) * t];
        }
        walked += len;
      }
      return [...line[line.length - 1]!] as [number, number];
    };
    const [ax, ay] = pointAt(Math.max(0, best.at - span));
    const [bx, by] = pointAt(best.at + span);
    if (bx !== ax || by !== ay) best.angle = Math.atan2(by - ay, bx - ax);
  }
  return { distance: best.distance, angle: best.angle };
}

/**
 * How a wall on `cell` is drawn (Tower of Ryan's Wild). Walls beside each other join: a run from each
 * to the middle of the side between them, and a pier where it meets its own. A wall with none beside
 * it runs along the road as it is drawn (the nearest stretch of `lines`), or across the road when it
 * stands on it; beside road that isn't drawn smooth (laid by the waves), along the side it shares.
 */
export function wallShape(cell: number, isWall: (cell: number) => boolean, isRoad: (cell: number) => boolean, grid: RoadGrid, lines: readonly (readonly [number, number])[][]): WallShape {
  const [cx, cy] = grid.centre(cell);
  const joined = grid.across(cell).filter((n) => n >= 0 && isWall(n));
  if (joined.length) {
    const runs = joined.map((n) => {
      const [nx, ny] = grid.centre(n);
      return { angle: Math.atan2(ny - cy, nx - cx), length: Math.hypot(nx - cx, ny - cy) / 2 };
    });
    // The end of a line of walls carries on a little the way the line goes.
    if (runs.length === 1) runs.push({ angle: runs[0]!.angle + Math.PI, length: grid.radius * 0.62 });
    return { runs, pier: true };
  }
  const near = nearestRun(lines, cx, cy, grid.radius * 2.2);
  const along = near.distance <= grid.radius * 2.2 ? near.angle + (isRoad(cell) ? Math.PI / 2 : 0) : wallAngle(cell, isRoad, grid);
  const length = grid.radius * 0.75;
  return { runs: [{ angle: along, length }, { angle: along + Math.PI, length }], pier: false };
}
