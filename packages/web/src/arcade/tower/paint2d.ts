// Tower of Ryan's flat board, the looks that change as a run goes on (see looks.ts for the sums):
// the light of the hour, the weather, the wear on the board, the gate cracking, towers going up and
// coming down, creeps' deaths, and the moments that matter. screen.ts calls these where they belong
// in its drawing; each draws in field units on the context it is given.
import { css, type Daylight, type Mark, type Wear } from "./looks";

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
interface Grid {
  hex: boolean;
  radius: number;
  centre(cell: number): Pt;
  corners(cell: number, inset?: number): Pt[];
}

/** A little sum for shapes that are the same every time they're drawn. */
const dice = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
};

// ---- The light ------------------------------------------------------------------------------------

/**
 * The hour over the whole board: its colour multiplied in, and as it gets dark, the dark itself
 * (bluer and deeper), cut back round every tower's torch and the gate's lamps.
 */
export function paintDaylight(ctx: Ctx, light: Daylight, FW: number, FH: number, lamps: readonly Pt[], frame: number, still: boolean) {
  if (light.tintStrength > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = css(light.tint, light.tintStrength);
    ctx.fillRect(0, 0, FW, FH);
    ctx.restore();
  }
  if (light.dark <= 0.02) return;
  // The dark, on a layer of its own with holes where the lamps are, so they light the ground round them.
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = `rgba(28,34,70,${0.55 * light.dark})`;
  ctx.fillRect(0, 0, FW, FH);
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const [i, [x, y]] of lamps.entries()) {
    const flicker = still ? 1 : 0.88 + 0.12 * Math.sin(frame / 4 + i * 1.9) * Math.sin(frame / 7 + i);
    const r = 560 * flicker;
    const glow = ctx.createRadialGradient(x, y, 20, x, y, r);
    glow.addColorStop(0, `rgba(255,170,80,${0.42 * light.dark})`);
    glow.addColorStop(0.5, `rgba(255,120,40,${0.14 * light.dark})`);
    glow.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

/** A torch on a tower once it's getting dark: a post at its plinth's corner with a flame on top. */
export function paintTorch(ctx: Ctx, x: number, y: number, dark: number, frame: number, still: boolean, seed: number) {
  if (dark < 0.15) return;
  const tx = x - 175;
  const ty = y - 120;
  ctx.fillStyle = "#3a2a1a";
  ctx.fillRect(tx - 10, ty, 20, 110);
  const lick = still ? 0 : Math.sin(frame / 3 + seed) * 8;
  ctx.globalAlpha = Math.min(1, dark * 1.6);
  ctx.fillStyle = "#ff8a2a";
  ctx.beginPath();
  ctx.ellipse(tx, ty - 22 + lick / 3, 22, 38 + lick, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffe08a";
  ctx.beginPath();
  ctx.ellipse(tx, ty - 14, 10, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Creeps' eyes in the dark: two points of light, red for most, the colour of a gift for an elite. */
export function paintEyes(ctx: Ctx, x: number, y: number, r: number, dark: number, colour = "#ff4b3e") {
  if (dark < 0.3) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, (dark - 0.3) * 2);
  for (const side of [-1, 1]) {
    const ex = x + side * r * 0.2;
    const ey = y - r * 0.45;
    const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 60);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(ex - 60, ey - 60, 120, 120);
    ctx.fillStyle = "#fff2d0";
    ctx.fillRect(ex - 7, ey - 5, 14, 10);
  }
  ctx.restore();
}

// ---- Weather --------------------------------------------------------------------------------------

/**
 * What the weather looks like on the board. Fog comes in drifting banks; an earthquake leaves dust
 * hanging; a gold rush glitters; rain (some waves have it whatever the mode: see `rainy`) falls in
 * streaks, rings the puddles on the road and darkens everything a little; and there is always a
 * little wind, which `paintGrass` shows.
 */
export function paintWeather(ctx: Ctx, kind: string | undefined, rain: boolean, FW: number, FH: number, frame: number, still: boolean, puddles: readonly Pt[]) {
  const f = still ? 0 : frame;
  if (rain) {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "rgba(120,140,160,0.25)";
    ctx.fillRect(0, 0, FW, FH);
    ctx.restore();
    // Rings spreading on the puddles.
    ctx.strokeStyle = "rgba(220,235,255,0.5)";
    ctx.lineWidth = 6;
    for (const [i, [x, y]] of puddles.entries()) {
      ctx.fillStyle = "rgba(90,110,130,0.35)";
      ctx.beginPath();
      ctx.ellipse(x, y, 130, 60, 0.2 * (i % 3), 0, Math.PI * 2);
      ctx.fill();
      const t = ((f + i * 23) % 50) / 50;
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.ellipse(x + ((i * 37) % 60) - 30, y, 20 + t * 90, (20 + t * 90) * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = "rgba(200,220,255,0.45)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let k = 0; k < 220; k++) {
      const x = (k * 733 + f * 26) % (FW + 400) - 200;
      const y = (k * 1931 + f * 110) % (FH + 400) - 200;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 30, y - 140);
    }
    ctx.stroke();
  }
  if (kind === "fog") {
    // Banks of it drifting across, one over another, each its own speed.
    for (let k = 0; k < 9; k++) {
      const y = ((k * 977) % FH) + Math.sin(f / 200 + k) * 200;
      const x = ((k * 1777 + f * (2 + (k % 3))) % (FW + 3000)) - 1500;
      const fog = ctx.createRadialGradient(x, y, 100, x, y, 1500);
      fog.addColorStop(0, "rgba(225,232,240,0.55)");
      fog.addColorStop(1, "rgba(225,232,240,0)");
      ctx.fillStyle = fog;
      ctx.fillRect(x - 1500, y - 1500, 3000, 3000);
    }
  } else if (kind === "quake") {
    ctx.fillStyle = "rgba(160,120,80,0.12)";
    ctx.fillRect(0, 0, FW, FH);
    for (let k = 0; k < 60; k++) {
      const x = (k * 811 + f * 3) % FW;
      const y = (k * 1499 - f * 2 + FH * 4) % FH;
      ctx.fillStyle = "rgba(140,110,80,0.35)";
      ctx.fillRect(x, y, 16, 16);
    }
  } else if (kind === "rush") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 70; k++) {
      const x = (k * 911) % FW;
      const y = (k * 1601 + f * 6) % FH;
      const twinkle = 0.5 + 0.5 * Math.sin(f / 5 + k);
      ctx.fillStyle = `rgba(255,210,90,${0.5 * twinkle})`;
      ctx.fillRect(x - 8, y - 8, 16, 16);
    }
    ctx.restore();
  }
}

/** Does this wave have rain? About one in five, the same every time for a wave, never a boss's (which is stormy enough). */
export const rainy = (wave: number) => wave > 2 && wave % 10 !== 0 && ((wave * 2654435761) >>> 0) % 5 === 0;

/** Tufts of grass between the hexes and round the edge, leaning with the wind (harder in rain). */
export function paintGrass(ctx: Ctx, tufts: readonly Pt[], frame: number, still: boolean, gust: number) {
  ctx.strokeStyle = "#4f9146";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const [i, [x, y]] of tufts.entries()) {
    const sway = still ? 0.2 : 0.25 * gust + Math.sin(frame / 18 + x / 700 + i * 0.3) * 0.25 * gust;
    for (let b = -1; b <= 1; b++) {
      ctx.moveTo(x + b * 14, y);
      ctx.quadraticCurveTo(x + b * 18 + sway * 30, y - 40, x + b * 22 + sway * 70, y - 80 + Math.abs(b) * 14);
    }
  }
  ctx.stroke();
}

// ---- Wear ---------------------------------------------------------------------------------------

/**
 * The wear on the board, painted on a layer of its own (the size of the ground) when it changes:
 * the road trodden darker, scorch marks and meteors' craters, and the rubble of fallen towers.
 */
export function paintWear(g: Ctx, wear: Wear, grid: Grid, roadCells: Iterable<number>) {
  for (const cell of roadCells) {
    const lv = wear.level(cell);
    if (!lv) continue;
    const [x, y] = grid.centre(cell);
    const r = grid.radius * 0.85;
    const trod = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    trod.addColorStop(0, `rgba(58,44,30,${0.42 * lv})`);
    trod.addColorStop(1, "rgba(58,44,30,0)");
    g.fillStyle = trod;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    // Ruts, deeper the more it's walked.
    if (lv >= 0.5) {
      g.strokeStyle = `rgba(40,30,20,${0.3 * lv})`;
      g.lineWidth = 10;
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + side * 70, y - r * 0.7);
        g.lineTo(x + side * 60, y + r * 0.7);
        g.stroke();
      }
    }
  }
  for (const m of wear.marks) paintMark(g, m);
}

function paintMark(g: Ctx, m: Mark) {
  const n = dice(m.seed);
  if (m.kind === "rubble") {
    // Stones and a broken beam where a tower stood.
    for (let k = 0; k < 14; k++) {
      const a = n() * Math.PI * 2;
      const d = n() * m.r;
      const s = 18 + n() * 34;
      g.fillStyle = n() < 0.5 ? "#6b7079" : "#8a8f98";
      g.strokeStyle = "#2b2e34";
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d * 0.7, s, s * 0.7, n() * 3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.save();
    g.translate(m.x, m.y);
    g.rotate(n() * 3);
    g.fillStyle = "#5a3b1c";
    g.fillRect(-m.r * 0.6, -10, m.r * 1.2, 20);
    g.restore();
    return;
  }
  const crater = m.kind === "crater";
  const r = m.r;
  const burn = g.createRadialGradient(m.x, m.y, r * 0.1, m.x, m.y, r);
  burn.addColorStop(0, crater ? "rgba(12,8,6,0.85)" : "rgba(20,14,10,0.6)");
  burn.addColorStop(0.55, crater ? "rgba(40,26,16,0.55)" : "rgba(30,22,16,0.3)");
  burn.addColorStop(1, "rgba(30,22,16,0)");
  g.fillStyle = burn;
  // A ragged edge: a few blobs, not a circle.
  g.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + n();
    g.moveTo(m.x + Math.cos(a) * r * 0.3, m.y + Math.sin(a) * r * 0.3);
    g.arc(m.x + Math.cos(a) * r * 0.3, m.y + Math.sin(a) * r * 0.3, r * (0.5 + n() * 0.35), 0, Math.PI * 2);
  }
  g.fill();
  if (crater) {
    g.strokeStyle = "rgba(110,82,54,0.8)";
    g.lineWidth = 26;
    g.beginPath();
    g.ellipse(m.x, m.y, r * 0.45, r * 0.38, 0, 0, Math.PI * 2);
    g.stroke();
  }
}

// ---- The gate -----------------------------------------------------------------------------------

/** The gate taking it: a crack more for every one through (up to a dozen), branching. */
export function paintGateCracks(ctx: Ctx, x: number, top: number, cracks: number) {
  const n = dice(97);
  ctx.strokeStyle = "rgba(20,16,14,0.9)";
  ctx.lineCap = "round";
  for (let k = 0; k < Math.min(12, cracks); k++) {
    const side = k % 2 ? 1 : -1;
    let cx = x + side * (240 + n() * 600);
    let cy = top + 20 + n() * 60;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (n() - 0.5) * 120;
      cy += 30 + n() * 50;
      ctx.lineTo(cx, cy);
      if (s === 2) {
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + (n() - 0.5) * 160, cy + 40);
        ctx.moveTo(cx, cy);
      }
    }
    ctx.stroke();
  }
}

/** Lives running low: the edge of the screen pulsing red, harder the fewer are left. */
export function paintDanger(ctx: Ctx, FW: number, FH: number, how: number, frame: number, still: boolean) {
  if (how <= 0) return;
  const pulse = still ? 0.6 : 0.5 + 0.5 * Math.sin(frame / (12 - how * 5));
  const edge = ctx.createRadialGradient(FW / 2, FH / 2, Math.min(FW, FH) * 0.45, FW / 2, FH / 2, Math.max(FW, FH) * 0.72);
  edge.addColorStop(0, "rgba(255,40,60,0)");
  edge.addColorStop(1, `rgba(255,40,60,${0.45 * how * pulse})`);
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, FW, FH);
}

// ---- Towers ---------------------------------------------------------------------------------------

/**
 * A tower's plinth by its level, so its strength reads at a glance: timber at the first (planks and
 * pegs), stone at the second (dressed blocks), stone with a brass rim and its builder's pennant at
 * the third.
 */
export function paintPlinth(ctx: Ctx, x: number, y: number, level: number, seat: string, frame: number, still: boolean) {
  const at = (k: number, r: number): Pt => [x + Math.cos(((60 * k - 90) * Math.PI) / 180) * r, y + Math.sin(((60 * k - 90) * Math.PI) / 180) * r];
  const hexPath = (r: number) => {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const [px, py] = at(k, r);
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
  };
  ctx.strokeStyle = "#0e131c";
  ctx.lineWidth = 16;
  if (level <= 1) {
    hexPath(230);
    ctx.fillStyle = "#6b4a2c";
    ctx.fill();
    ctx.stroke();
    // Planks.
    ctx.save();
    hexPath(220);
    ctx.clip();
    ctx.strokeStyle = "rgba(40,26,14,0.7)";
    ctx.lineWidth = 8;
    for (let k = -4; k <= 4; k++) {
      ctx.beginPath();
      ctx.moveTo(x - 240, y + k * 52);
      ctx.lineTo(x + 240, y + k * 52);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = "#c9a26b";
    for (let k = 0; k < 6; k++) {
      const [px, py] = at(k, 190);
      ctx.fillRect(px - 9, py - 9, 18, 18);
    }
    return;
  }
  hexPath(230);
  ctx.fillStyle = "#5c626e";
  ctx.fill();
  ctx.stroke();
  // Dressed stone: a ring of blocks.
  ctx.strokeStyle = "rgba(20,24,32,0.55)";
  ctx.lineWidth = 7;
  hexPath(170);
  ctx.stroke();
  for (let k = 0; k < 6; k++) {
    const [ax, ay] = at(k, 170);
    const [bx, by] = at(k, 226);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  if (level >= 3) {
    ctx.strokeStyle = "#d4a63a";
    ctx.lineWidth = 14;
    hexPath(222);
    ctx.stroke();
    // The pennant, flying from the back corner.
    const [px, py] = at(5, 205);
    ctx.fillStyle = "#3a2a1a";
    ctx.fillRect(px - 8, py - 260, 16, 260);
    const wave = still ? 0 : Math.sin(frame / 8 + x) * 14;
    ctx.fillStyle = seat;
    ctx.strokeStyle = "#0e131c";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(px + 8, py - 255);
    ctx.quadraticCurveTo(px + 70, py - 240 + wave, px + 130, py - 225 + wave);
    ctx.lineTo(px + 8, py - 185);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/** A tower going up: timber scaffolding round it, the tower showing from the ground up behind it (`p`, 0 to 1). */
export function paintScaffold(ctx: Ctx, x: number, y: number, p: number) {
  const h = 420;
  const top = y + 200 - h * Math.min(1, p * 1.15);
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1 - p) * 3);
  ctx.strokeStyle = "#a9773f";
  ctx.lineWidth = 16;
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(x + side * 200, y + 200);
    ctx.lineTo(x + side * 200, top);
  }
  for (let ly = y + 200; ly > top; ly -= 110) {
    ctx.moveTo(x - 210, ly);
    ctx.lineTo(x + 210, ly);
    ctx.moveTo(x - 200, ly);
    ctx.lineTo(x + 200, ly - 110);
  }
  ctx.stroke();
  ctx.restore();
}

/** Towers working together (Wild's combos): a glowing thread between each pair that make one, beading along it. */
export function paintComboLinks(ctx: Ctx, pairs: readonly [Pt, Pt][], frame: number, still: boolean) {
  if (!pairs.length) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const [i, [[ax, ay], [bx, by]]] of pairs.entries()) {
    ctx.strokeStyle = "rgba(125,249,255,0.22)";
    ctx.lineWidth = 46;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.strokeStyle = "rgba(200,255,255,0.6)";
    ctx.lineWidth = 10;
    ctx.stroke();
    const t = still ? 0.5 : ((frame / 50 + i * 0.37) % 1);
    ctx.fillStyle = "#e8ffff";
    ctx.beginPath();
    ctx.arc(ax + (bx - ax) * t, ay + (by - ay) * t, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Idle life: a tesla crackling to itself, frost breathing out mist. */
export function paintIdle(ctx: Ctx, kind: string, x: number, y: number, frame: number, seed: number) {
  if (kind === "tesla" && (frame + seed * 7) % 40 < 6) {
    const n = dice(frame * 31 + seed);
    ctx.strokeStyle = "#c9a8ff";
    ctx.lineWidth = 8;
    ctx.beginPath();
    let px = x;
    let py = y - 250;
    ctx.moveTo(px, py);
    for (let k = 0; k < 4; k++) {
      px += (n() - 0.5) * 120;
      py += 40 + n() * 30;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (kind === "frost") {
    for (let k = 0; k < 3; k++) {
      const t = ((frame + seed * 13 + k * 40) % 120) / 120;
      ctx.fillStyle = `rgba(220,245,255,${0.35 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(x + Math.sin(k * 2.1 + seed) * 120 + t * 60, y + 120 - t * 220, 40 + t * 70, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- Bits flying ------------------------------------------------------------------------------------

/** A bit of something come apart: it flies, falls, spins and fades. */
export interface Bit {
  x: number;
  y: number;
  /** Height off the ground (it falls back to it). */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  turn: number;
  life: number;
  max: number;
  size: number;
  colour: string;
  shape: "plate" | "feather" | "blob" | "coin" | "stone" | "goo";
  /** Floats down rather than falling (feathers). */
  floaty?: boolean;
}

/**
 * The bits a creep of this kind comes apart into: a brute or an armoured elite sheds its plates, a
 * splitter bursts into goo, a swarm scatters, a flyer leaves feathers, a runner a puff of dust; the
 * rest a few bits of whatever colour they were.
 */
export function deathBits(kind: string, x: number, y: number, r: number, colour: string, elite?: string): Bit[] {
  const out: Bit[] = [];
  const n = dice(Math.round(x * 7 + y * 13));
  const add = (count: number, shape: Bit["shape"], col: string, size: number, speed: number, up: number, life: number, floaty = false) => {
    for (let k = 0; k < count; k++) {
      const a = n() * Math.PI * 2;
      const s = speed * (0.4 + n() * 0.8);
      out.push({ x, y, z: r * 0.5, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, vz: up * (0.6 + n() * 0.6), spin: (n() - 0.5) * 0.5, turn: n() * 6, life, max: life, size: size * (0.7 + n() * 0.6), colour: col, shape, floaty });
    }
  };
  if (kind === "brute" || elite === "Armoured") add(7, "plate", "#9aa0aa", r * 0.38, 18, 26, 70);
  if (kind === "splitter" || kind === "splitling") add(kind === "splitter" ? 12 : 6, "goo", colour, r * 0.3, 16, 14, 50);
  else if (kind === "swarm") add(8, "blob", colour, r * 0.32, 28, 10, 34);
  else if (kind === "flyer") add(9, "feather", colour, r * 0.35, 8, 6, 90, true);
  else if (kind === "runner") add(6, "blob", "rgba(180,160,130,0.8)", r * 0.5, 10, 4, 30);
  else if (kind === "mum") add(10, "feather", "#f2b8d4", r * 0.3, 10, 10, 90, true);
  else if (kind === "gremlin") add(8, "coin", "#ffd166", r * 0.22, 14, 22, 60);
  else if (kind !== "brute") add(5, "blob", colour, r * 0.28, 14, 16, 36);
  return out;
}

/** A tower sold: it comes down in stones, and a heap of gold where it stood. */
export function sellBits(x: number, y: number): Bit[] {
  const n = dice(Math.round(x + y));
  const out: Bit[] = [];
  for (let k = 0; k < 12; k++) {
    const a = n() * Math.PI * 2;
    out.push({ x: x + Math.cos(a) * 60, y: y + Math.sin(a) * 60, z: 200 + n() * 200, vx: Math.cos(a) * 6, vy: Math.sin(a) * 4, vz: 4 + n() * 6, spin: (n() - 0.5) * 0.4, turn: 0, life: 55, max: 55, size: 30 + n() * 30, colour: n() < 0.5 ? "#7c818b" : "#5c626e", shape: "stone" });
  }
  for (let k = 0; k < 10; k++) out.push({ x: x + (n() - 0.5) * 120, y: y + (n() - 0.5) * 80, z: 300 + n() * 100, vx: (n() - 0.5) * 4, vy: (n() - 0.5) * 3, vz: 8 + n() * 6, spin: 0.3, turn: 0, life: 70, max: 70, size: 26, colour: "#ffd166", shape: "coin" });
  return out;
}

/** Bits on by a frame (gravity, a bounce, fading at the end); the ones still going. */
export function stepBits(bits: Bit[]): Bit[] {
  for (const b of bits) {
    b.x += b.vx;
    b.y += b.vy;
    b.z += b.vz;
    b.vz -= b.floaty ? 0.25 : 1.6;
    if (b.floaty) {
      b.vz = Math.max(b.vz, -3);
      b.vx += Math.sin(b.life / 6) * 0.6;
    }
    if (b.z < 0) {
      b.z = 0;
      b.vz = -b.vz * 0.35;
      b.vx *= 0.6;
      b.vy *= 0.6;
    }
    b.turn += b.spin;
    b.life--;
  }
  return bits.filter((b) => b.life > 0);
}

export function paintBits(ctx: Ctx, bits: readonly Bit[]) {
  for (const b of bits) {
    const y = b.y - b.z;
    ctx.globalAlpha = Math.min(1, (b.life / b.max) * 2);
    ctx.save();
    ctx.translate(b.x, y);
    ctx.rotate(b.turn);
    ctx.fillStyle = b.colour;
    ctx.strokeStyle = "#120a0a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    if (b.shape === "plate") ctx.roundRect(-b.size / 2, -b.size / 3, b.size, (b.size * 2) / 3, 6);
    else if (b.shape === "feather") ctx.ellipse(0, 0, b.size * 0.25, b.size * 0.7, 0, 0, Math.PI * 2);
    else if (b.shape === "coin") ctx.ellipse(0, 0, b.size * Math.abs(Math.cos(b.turn * 3)) + 3, b.size, 0, 0, Math.PI * 2);
    else if (b.shape === "stone") ctx.rect(-b.size / 2, -b.size / 2, b.size, b.size * 0.8);
    else ctx.arc(0, 0, b.size / 2, 0, Math.PI * 2);
    ctx.fill();
    if (b.shape !== "goo") ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** Scenery for the turf round the board's edge: where tufts, flowers and stones go (the same every game). */
export function edgeScenery(FW: number, FH: number, clear: (x: number, y: number) => boolean): { tufts: Pt[]; flowers: [number, number, string][]; stones: [number, number, number][] } {
  const n = dice(2024);
  const tufts: Pt[] = [];
  const flowers: [number, number, string][] = [];
  const stones: [number, number, number][] = [];
  for (let k = 0; k < 900 && tufts.length < 160; k++) {
    const x = n() * FW;
    const y = n() * FH;
    if (!clear(x, y)) continue;
    const r = n();
    if (r < 0.65) tufts.push([x, y]);
    else if (r < 0.88) flowers.push([x, y, ["#ffd166", "#ff8fb1", "#ffffff", "#b8a6ff"][Math.floor(n() * 4)]!]);
    else stones.push([x, y, 30 + n() * 40]);
  }
  return { tufts, flowers, stones };
}

// ---- The wave coming ------------------------------------------------------------------------------

/** A creep of this kind in a medallion, simply: enough to know it by (the wave's intro, the shop's icons). */
export function paintPortrait(ctx: Ctx, kind: string, x: number, y: number, r: number, tone: string) {
  const ink = "#120a0a";
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(14,21,48,0.9)";
  ctx.strokeStyle = tone;
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = r * 0.07;
  ctx.strokeStyle = ink;
  const blob = (bx: number, by: number, br: number, fill = tone) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(bx * r, by * r, br * r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  if (kind === "swarm") for (let k = 0; k < 5; k++) blob(Math.cos(k * 1.26) * 0.35, Math.sin(k * 1.26) * 0.35, 0.22);
  else if (kind === "flyer") {
    ctx.fillStyle = tone;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(side * 0.85 * r, -0.4 * r);
      ctx.lineTo(side * 0.6 * r, 0.2 * r);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    blob(0, 0, 0.28);
  } else if (kind === "brute") {
    ctx.fillStyle = "#3a3d44";
    ctx.beginPath();
    ctx.roundRect(-0.55 * r, -0.5 * r, 1.1 * r, 1.05 * r, 0.2 * r);
    ctx.fill();
    ctx.stroke();
    blob(0, 0, 0.38);
    blob(0.5, 0.15, 0.28, "#6b707a");
  } else if (kind === "boss") {
    blob(0, 0.1, 0.55);
    ctx.strokeStyle = "#e8d6c0";
    ctx.lineWidth = r * 0.12;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 0.25 * r, -0.3 * r);
      ctx.quadraticCurveTo(side * 0.65 * r, -0.6 * r, side * 0.5 * r, -0.85 * r);
      ctx.stroke();
    }
  } else if (kind === "runner") {
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.ellipse(0, 0.1 * r, 0.3 * r, 0.5 * r, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    blob(0.15, -0.45, 0.22);
  } else if (kind === "splitter" || kind === "splitling") {
    blob(-0.2, 0, 0.36);
    if (kind === "splitter") blob(0.2, 0, 0.36);
  } else if (kind === "gremlin") {
    blob(0, 0.05, 0.4);
    ctx.fillStyle = tone;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 0.2 * r, -0.2 * r);
      ctx.lineTo(side * 0.8 * r, -0.55 * r);
      ctx.lineTo(side * 0.3 * r, 0.05 * r);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === "mum") {
    blob(0, 0.25, 0.42, "#d98cb3");
    blob(0, -0.3, 0.26, "#f2d2bd");
  } else {
    // A grunt (and the rest): helmet and body.
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.roundRect(-0.32 * r, -0.05 * r, 0.64 * r, 0.6 * r, 0.15 * r);
    ctx.fill();
    ctx.stroke();
    blob(0, -0.3, 0.3);
  }
  ctx.restore();
}

/** The wave's intro: what's coming, kind by kind, in medallions across the top with how many of each. */
export function paintIntro(ctx: Ctx, coming: readonly { kind: string; count: number; tone: string; label?: string }[], FW: number, y: number, t: number, toneOf: (tone: string) => string) {
  if (!coming.length) return;
  // In for a quarter of the time, held, out for the last quarter.
  const a = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
  const shown = coming.slice(0, 6);
  const r = 240;
  const gap = 620;
  const x0 = FW / 2 - ((shown.length - 1) * gap) / 2;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, a));
  ctx.fillStyle = "rgba(6,10,24,0.55)";
  ctx.fillRect(x0 - gap / 2 + 40, y - r - 60, shown.length * gap - 80, r * 2 + 280);
  for (const [i, c] of shown.entries()) {
    const x = x0 + i * gap;
    const drop = (1 - Math.min(1, a * 1.2)) * -120 * (1 + i * 0.2);
    paintPortrait(ctx, c.kind, x, y + drop, r, toneOf(c.tone));
    ctx.font = "900 170px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 18;
    ctx.strokeStyle = "rgba(0,0,0,0.8)";
    const word = c.label ?? `×${c.count}`;
    ctx.strokeText(word, x, y + r + 110 + drop);
    ctx.fillStyle = c.label ? "#ff8a8a" : "#ffffff";
    ctx.fillText(word, x, y + r + 110 + drop);
  }
  ctx.restore();
}
