// Siege Storm on a canvas: Shapestorm's neon over Tower of Ryan's hexes, with Shitstorm's bullets.
// The field and its roads are drawn once into a layer of their own (they never change); everything
// else is drawn each frame from the view, with sparks, rings, beams and words made from the tick's
// events. Nothing here feeds back into the game.
import { SIEGESTORM_GATE, SIEGESTORM_HEX, siegestormCellAt, type ArcadeEvent, type ArcadeThing, type ArcadeView } from "@journey-to-code/games";

export const SEAT_COLOURS = ["#4fc3ff", "#ff5c7a", "#5dff8f", "#ffd24a"];
const TONE: Record<string, string> = {
  blue: "#4fc3ff",
  red: "#ff4d6d",
  green: "#5dff8f",
  gold: "#ffd24a",
  cyan: "#5ff4ff",
  violet: "#b57bff",
  pink: "#ff6ad5",
  orange: "#ff9a3d",
};
const tone = (t?: string) => TONE[t ?? ""] ?? "#ffffff";
const { cols: COLS, rows: ROWS, radius: HEX_R } = SIEGESTORM_HEX;
const GATE_CELL = SIEGESTORM_GATE.row * COLS + SIEGESTORM_GATE.col;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  colour: string;
}
interface Ring {
  x: number;
  y: number;
  r: number;
  grow: number;
  life: number;
  max: number;
  colour: string;
  width: number;
}
interface Beam {
  x: number;
  y: number;
  tx: number;
  ty: number;
  life: number;
  max: number;
  colour: string;
  width: number;
  zig: boolean;
}
interface Word {
  x: number;
  y: number;
  text: string;
  life: number;
  colour: string;
  size: number;
}

export interface Overlay {
  /** The hex the pointer is over while building, and whether a tower can go there. */
  hover: { col: number; row: number; ok: boolean; range: number } | null;
  /** The tower picked out, for its reach. */
  picked: { col: number; row: number; range: number } | null;
  /** Touch sticks: where each started and where the finger is now, in screen pixels. */
  sticks: { x: number; y: number; nx: number; ny: number; colour: string }[];
  /** My seat, for a ring under my ship. */
  me: number;
}

function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    const px = x + r * Math.cos(a);
    const py = y + r * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function polygon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, sides: number, turn: number) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = turn + (i * Math.PI * 2) / sides;
    if (i === 0) ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
    else ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  ctx.closePath();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, points: number, inner: number, turn: number) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = turn + (i * Math.PI) / points;
    const rr = i % 2 ? r * inner : r;
    if (i === 0) ctx.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    else ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
  }
  ctx.closePath();
}

export function createSiegeScreen(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  let field: HTMLCanvasElement | null = null;
  let fieldFor = "";
  let scale = 1;
  let ox = 0;
  let oy = 0;
  let dpr = 1;
  let sparks: Spark[] = [];
  let rings: Ring[] = [];
  let beams: Beam[] = [];
  let words: Word[] = [];
  let shake = 0;
  let flash = 0;
  let flashColour = "#ffffff";
  let time = 0;
  let sizedFor = "";
  /** Where each thing was last frame, for the shots' streaks and the ships' thrust. */
  const last = new Map<number, [number, number]>();
  /** Which way each tower last fired, for its barrel. */
  const facing = new Map<string, number>();

  function resize() {
    const want = `${canvas.clientWidth}x${canvas.clientHeight}x${window.devicePixelRatio}`;
    if (want === sizedFor) return;
    sizedFor = want;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    const side = Math.min(canvas.width, canvas.height);
    scale = side / 6000;
    ox = (canvas.width - 6000 * scale) / 2;
    oy = (canvas.height - 6000 * scale) / 2;
    fieldFor = "";
  }

  /** A spot on the screen (CSS pixels) as a spot on the field. */
  const toField = (px: number, py: number): [number, number] => [(px * dpr - ox) / scale, (py * dpr - oy) / scale];

  function drawField(view: ArcadeView) {
    const b = view.build!;
    const key = `${canvas.width}x${canvas.height}:${JSON.stringify(b.roads)}`;
    if (key === fieldFor && field) return;
    fieldFor = key;
    field = document.createElement("canvas");
    field.width = canvas.width;
    field.height = canvas.height;
    const f = field.getContext("2d")!;
    f.fillStyle = "#04050c";
    f.fillRect(0, 0, field.width, field.height);
    const neb = (x: number, y: number, r: number, colour: string) => {
      const g = f.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, colour);
      g.addColorStop(1, "rgba(0,0,0,0)");
      f.fillStyle = g;
      f.fillRect(0, 0, field!.width, field!.height);
    };
    const W0 = field!.width;
    const H0 = field!.height;
    neb(W0 * 0.2, H0 * 0.25, Math.max(W0, H0) * 0.55, "rgba(120,30,140,0.22)");
    neb(W0 * 0.85, H0 * 0.8, Math.max(W0, H0) * 0.6, "rgba(20,110,150,0.18)");
    neb(W0 * 0.5, H0 * 0.5, Math.max(W0, H0) * 0.35, "rgba(60,80,200,0.10)");
    // Stars, the same every time for this size.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 220; i++) {
      f.fillStyle = `rgba(220,230,255,${0.2 + rnd() * 0.6})`;
      const r = rnd() * 1.4 * dpr + 0.3;
      f.beginPath();
      f.arc(rnd() * W0, rnd() * H0, r, 0, Math.PI * 2);
      f.fill();
    }
    f.save();
    f.translate(ox, oy);
    f.scale(scale, scale);
    // A faint grid of the arena under the hexes, as Shapestorm's.
    f.strokeStyle = "rgba(80,110,255,0.07)";
    f.lineWidth = 8;
    for (let i = 0; i <= 6000; i += 300) {
      f.beginPath();
      f.moveTo(i, 0);
      f.lineTo(i, 6000);
      f.moveTo(0, i);
      f.lineTo(6000, i);
      f.stroke();
    }
    const closed = new Set(b.closed);
    const roadCells = new Set(b.roads!.flat().map(([x, y]) => `${x},${y}`));
    for (let row = 0; row < ROWS; row++)
      for (let col = 0; col < COLS; col++) {
        const [x, y] = siegestormCellAt(col, row);
        const cell = row * COLS + col;
        hexPath(f, x, y, HEX_R - 14);
        if (roadCells.has(`${x},${y}`)) {
          f.fillStyle = "rgba(255,90,140,0.08)";
          f.fill();
        } else if (!closed.has(cell)) {
          f.fillStyle = "rgba(90,140,255,0.045)";
          f.fill();
          f.strokeStyle = "rgba(110,150,255,0.22)";
          f.lineWidth = 10;
          f.stroke();
        }
      }
    // The roads: a glowing lane from each way in to the gate.
    for (const road of b.roads!) {
      for (const [width, colour] of [[220, "rgba(255,60,130,0.10)"], [120, "rgba(255,80,150,0.22)"], [26, "rgba(255,170,210,0.75)"]] as const) {
        f.strokeStyle = colour;
        f.lineWidth = width;
        f.lineCap = "round";
        f.lineJoin = "round";
        f.beginPath();
        road.forEach(([x, y], i) => (i === 0 ? f.moveTo(x, y) : f.lineTo(x, y)));
        f.stroke();
      }
      // The way in: a rift the shapes warp out of.
      const [sx, sy] = road[0]!;
      const g = f.createRadialGradient(sx, sy, 0, sx, sy, 380);
      g.addColorStop(0, "rgba(255,120,200,0.55)");
      g.addColorStop(1, "rgba(255,60,130,0)");
      f.fillStyle = g;
      f.beginPath();
      f.arc(sx, sy, 380, 0, Math.PI * 2);
      f.fill();
    }
    f.restore();
    // A vignette, as through a lens.
    const v = f.createRadialGradient(field.width / 2, field.height / 2, Math.min(field.width, field.height) * 0.35, field.width / 2, field.height / 2, Math.max(field.width, field.height) * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.6)");
    f.fillStyle = v;
    f.fillRect(0, 0, field.width, field.height);
  }

  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Pieces of a shape thrown clear when it goes, turning. */
  let chunks: { x: number; y: number; vx: number; vy: number; a: number; spin: number; size: number; life: number; colour: string }[] = [];
  function chunk(x: number, y: number, n: number, colour: string, speed: number, size: number) {
    for (let i = 0; i < n && chunks.length < 300; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random());
      chunks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: Math.random() * 6, spin: (Math.random() - 0.5) * 0.4, size: size * (0.5 + Math.random() * 0.7), life: 40 + Math.random() * 25, colour });
    }
  }
  /** When each shape was first seen, for its warping in; where each ship has been, for its trail. */
  const born = new Map<number, number>();
  const trails = new Map<number, [number, number][]>();

  function burst(x: number, y: number, n: number, colour: string, speed: number, size = 26, life = 40) {
    for (let i = 0; i < n && sparks.length < 1600; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.6), max: life, size: size * (0.5 + Math.random()), colour });
    }
  }
  const ring = (x: number, y: number, colour: string, grow: number, life = 26, width = 30, r = 40) => rings.push({ x, y, r, grow, life, max: life, colour, width });
  const word = (x: number, y: number, text: string, colour: string, size = 180) => words.length < 40 && words.push({ x, y, text, life: 60, colour, size });

  /** Whose words are shown: mine, and nobody's while watching. */
  let mine = 0;
  /** The tick's events, as sparks, rings, beams and words. */
  function hear(events: readonly ArcadeEvent[]) {
    for (const e of events) {
      switch (e.kind) {
        case "boom":
          chunk(e.x, e.y, 5, tone(e.tone), 30, 60);
          burst(e.x, e.y, 18, tone(e.tone), 40);
          ring(e.x, e.y, tone(e.tone), 22, 20, 22);
          break;
        case "big-boom":
          chunk(e.x, e.y, 12, tone(e.tone), 40, 90);
          burst(e.x, e.y, 40, tone(e.tone), 60, 34, 55);
          burst(e.x, e.y, 14, "#ffffff", 30, 20, 30);
          ring(e.x, e.y, tone(e.tone), 40, 30, 40);
          shake = Math.max(shake, 10);
          if (e.text && e.seat === mine) word(e.x, e.y, e.text, tone(e.tone), 150);
          break;
        case "boss-down":
          for (let i = 0; i < 5; i++) setTimeout(() => burst(e.x + (Math.random() - 0.5) * 600, e.y + (Math.random() - 0.5) * 600, 60, i % 2 ? "#ffd24a" : "#ff6ad5", 80, 40, 70), i * 120);
          ring(e.x, e.y, "#ffffff", 90, 60, 60);
          ring(e.x, e.y, "#ffd24a", 60, 70, 40);
          shake = 30;
          flash = 1;
          flashColour = "#fff4c8";
          if (e.text) word(e.x, e.y - 300, e.text, "#ffd24a", 300);
          break;
        case "split":
          ring(e.x, e.y, "#ff6ad5", 30, 22, 26);
          break;
        case "shard":
          burst(e.x, e.y, 3, "#d8ff5a", 18, 16, 18);
          if ((e.amount ?? 0) % 10 === 0 && e.seat === mine) word(e.x, e.y, `×${e.amount}`, "#d8ff5a", 170);
          break;
        case "dart":
          if (e.to) beams.push({ x: e.x, y: e.y, tx: e.to[0], ty: e.to[1], life: 7, max: 7, colour: "#4fc3ff", width: 18 + (e.level ?? 1) * 6, zig: false });
          if (e.to) facing.set(`${e.x},${e.y}`, Math.atan2(e.to[1] - e.y, e.to[0] - e.x));
          break;
        case "frost":
          if (e.to) {
            beams.push({ x: e.x, y: e.y, tx: e.to[0], ty: e.to[1], life: 10, max: 10, colour: "#9ff6ff", width: 30, zig: false });
            ring(e.to[0], e.to[1], "#9ff6ff", 18, 18, 18, 60);
            burst(e.to[0], e.to[1], 6, "#e6fdff", 20, 18, 26);
          }
          break;
        case "zap":
          if (e.to) beams.push({ x: e.x, y: e.y, tx: e.to[0], ty: e.to[1], life: 9, max: 9, colour: "#c79bff", width: 22, zig: true });
          break;
        case "mortar":
          if (e.to) {
            const [tx, ty] = e.to;
            const blast = e.amount ?? 500;
            ring(tx, ty, "#ff9a3d", blast / 18, 22, 40, 60);
            burst(tx, ty, 22, "#ffb35c", 45, 30, 40);
            shake = Math.max(shake, 4);
          }
          break;
        case "breach":
          ring(e.x, e.y, "#ff2d55", 50, 40, 60, 200);
          burst(e.x, e.y, 30, "#ff2d55", 50, 30, 45);
          shake = Math.max(shake, 16);
          flash = Math.max(flash, 0.5);
          flashColour = "#ff2d55";
          if (e.text) word(e.x, e.y - 350, e.text, "#ff4d6d", 240);
          break;
        case "die":
          burst(e.x, e.y, 60, SEAT_COLOURS[e.seat ?? 0]!, 70, 30, 60);
          ring(e.x, e.y, "#ffffff", 50, 40, 40);
          shake = Math.max(shake, 22);
          flash = Math.max(flash, 0.6);
          flashColour = "#ffffff";
          break;
        case "mark":
          ring(e.x, e.y, SEAT_COLOURS[e.seat ?? 0]!, 40, 30, 30, 100);
          break;
        case "respawn":
          ring(e.x, e.y, SEAT_COLOURS[e.seat ?? 0]!, 30, 40, 30, 300);
          break;
        case "bomb":
          ring(e.x, e.y, "#ffffff", 140, 40, 80);
          ring(e.x, e.y, "#5ff4ff", 100, 50, 50);
          flash = 1;
          flashColour = "#bff8ff";
          shake = 24;
          break;
        case "built":
        case "upgraded":
          ring(e.x, e.y, "#7dffb0", 24, 26, 26, 120);
          burst(e.x, e.y, 14, "#7dffb0", 30, 20, 30);
          break;
        case "sold":
          ring(e.x, e.y, "#ffd24a", 24, 26, 26, 120);
          if (e.text) word(e.x, e.y, e.text, "#ffd24a", 160);
          break;
        case "repair":
          ring(e.x, e.y, "#7dffb0", 60, 50, 40);
          if (e.text) word(e.x, e.y - 200, e.text, "#7dffb0", 220);
          break;
        case "warp":
          ring(e.x, e.y, "#ff6ad5", 16, 18, 16, 60);
          break;
        case "clang":
          burst(e.x, e.y, 3, "#ffffff", 30, 14, 12);
          break;
        case "shut":
          ring(e.x, e.y, "#ffd24a", 34, 30, 36, 300);
          break;
        case "warning":
          flash = Math.max(flash, 0.35);
          flashColour = "#ff2d55";
          break;
        case "over":
          shake = 40;
          burst(e.x, e.y, 120, "#ff2d55", 90, 40, 90);
          break;
      }
    }
  }

  function drawFoe(t: ArcadeThing) {
    const kind = t.kind.slice(4);
    const colour = t.mark === "hit" ? "#ffffff" : t.mark === "slowed" ? "#9ff6ff" : tone(t.tone);
    const spin = time / 30 + t.id;
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour + "22";
    ctx.lineWidth = kind === "boss" ? 34 : 22;
    const first = born.get(t.id) ?? (born.set(t.id, time), time);
    const grow = still ? 1 : Math.min(1, (time - first) / 18);
    const r = t.r * 0.85 * (1 - Math.pow(1 - grow, 3));
    // A soft glow behind it.
    const halo = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, r * 2.2);
    halo.addColorStop(0, colour + "44");
    halo.addColorStop(1, colour + "00");
    ctx.fillStyle = halo;
    ctx.fillRect(t.x - r * 2.2, t.y - r * 2.2, r * 4.4, r * 4.4);
    if (kind === "trooper") polygon(ctx, t.x, t.y, r, 4, spin * 0.4);
    else if (kind === "runner") polygon(ctx, t.x, t.y, r, 3, spin);
    else if (kind === "chaser") {
      ctx.beginPath();
      ctx.moveTo(t.x, t.y - r);
      ctx.lineTo(t.x + r * 0.6, t.y);
      ctx.lineTo(t.x, t.y + r);
      ctx.lineTo(t.x - r * 0.6, t.y);
      ctx.closePath();
    } else if (kind === "splitter") star(ctx, t.x, t.y, r, 3, 0.45, spin * 0.7);
    else if (kind === "brute") polygon(ctx, t.x, t.y, r, 6, spin * 0.15);
    else if (kind === "gunner") star(ctx, t.x, t.y, r, 5, 0.5, -spin * 0.3);
    else if (kind === "boss") {
      const turn = ((t.angle ?? 0) / 18000) * Math.PI;
      const shut = t.ghost;
      ctx.lineWidth = 40;
      polygon(ctx, t.x, t.y, r, 8, turn);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = shut ? "#ffd24a" : "#ff6ad5";
      star(ctx, t.x, t.y, r * (shut ? 0.75 : 0.62), shut ? 8 : 6, shut ? 0.9 : 0.4, -turn * 1.5);
      ctx.stroke();
      ctx.fillStyle = shut ? "#ffd24a55" : "#ffffffaa";
      ctx.beginPath();
      ctx.arc(t.x, t.y, r * (shut ? 0.2 : 0.3 + Math.sin(time / 6) * 0.05), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fill();
    ctx.stroke();
    if (t.health !== undefined && t.health < 1000 && t.r >= 150) {
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(t.x - t.r, t.y - t.r - 80, t.r * 2, 36);
      ctx.fillStyle = colour;
      ctx.fillRect(t.x - t.r, t.y - t.r - 80, (t.r * 2 * t.health) / 1000, 36);
    }
  }

  function drawTower(t: ArcadeThing) {
    const kind = t.kind.slice(6);
    const colour = tone(t.tone);
    hexPath(ctx, t.x, t.y, HEX_R - 40);
    ctx.fillStyle = "rgba(10,14,30,0.9)";
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 18;
    ctx.stroke();
    const aim = facing.get(`${t.x},${t.y}`) ?? -Math.PI / 2;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineWidth = 26;
    if (kind === "dart") {
      ctx.rotate(aim);
      ctx.beginPath();
      ctx.moveTo(-60, -70);
      ctx.lineTo(170, 0);
      ctx.lineTo(-60, 70);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === "frost") {
      ctx.rotate(time / 90);
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -150);
        ctx.moveTo(-40, -100);
        ctx.lineTo(0, -130);
        ctx.lineTo(40, -100);
        ctx.stroke();
      }
    } else if (kind === "mortar") {
      ctx.beginPath();
      ctx.arc(0, 0, 120, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 50, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) ctx.ellipse(0, -60 + i * 40, 90 - i * 10, 26, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -110, 30 + Math.sin(time / 4 + t.id) * 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Its level, as pips; its stripes, as a star.
    for (let i = 0; i < (t.level ?? 1); i++) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(t.x - 60 + i * 60, t.y + 200, 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShip(t: ArcadeThing, me: boolean) {
    const colour = SEAT_COLOURS[t.seat ?? 0]!;
    const trail = trails.get(t.id) ?? [];
    trail.unshift([t.x, t.y]);
    if (trail.length > 18) trail.length = 18;
    trails.set(t.id, trail);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 1; i < trail.length; i++) {
      ctx.globalAlpha = 0.5 * (1 - i / trail.length);
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(trail[i]![0], trail[i]![1], 55 * (1 - i / trail.length), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (t.ghost && Math.floor(time / 4) % 2) return;
    const a = ((t.angle ?? 27000) / 18000) * Math.PI;
    const prev = last.get(t.id);
    if (prev && (prev[0] !== t.x || prev[1] !== t.y)) {
      const back = Math.atan2(prev[1] - t.y, prev[0] - t.x);
      burst(t.x + Math.cos(back) * 90, t.y + Math.sin(back) * 90, 1, colour, 10, 18, 14);
    }
    if (me) {
      ctx.strokeStyle = colour + "55";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 200, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(a);
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour + "33";
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(150, 0);
    ctx.lineTo(-100, -100);
    ctx.lineTo(-50, 0);
    ctx.lineTo(-100, 100);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(t.x, t.y, 34, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGate(t: ArcadeThing) {
    const health = (t.health ?? 1000) / 1000;
    // Its shield: a ring of light that breathes.
    const shield = 520 + Math.sin(time / 20) * 20;
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = health > 0.5 ? "rgba(125,255,176,0.35)" : health > 0.25 ? "rgba(255,210,74,0.35)" : "rgba(255,77,109,0.4)";
    ctx.lineWidth = 26;
    ctx.setLineDash([60, 40]);
    ctx.lineDashOffset = -time * 3;
    ctx.beginPath();
    ctx.arc(t.x, t.y, shield, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = "source-over";
    const pulse = 1 + Math.sin(time / 12) * 0.04;
    const colour = health > 0.5 ? "#7dffb0" : health > 0.25 ? "#ffd24a" : "#ff4d6d";
    const g = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, 700);
    g.addColorStop(0, colour + "55");
    g.addColorStop(1, colour + "00");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 700, 0, Math.PI * 2);
    ctx.fill();
    hexPath(ctx, t.x, t.y, 260 * pulse);
    ctx.fillStyle = "rgba(8,12,24,0.95)";
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 30;
    ctx.stroke();
    // Ryan's gate: an arch and its portcullis.
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(-90 + t.x, 110 + t.y);
    ctx.lineTo(-90 + t.x, -20 + t.y);
    ctx.arc(t.x, -20 + t.y, 90, Math.PI, 0);
    ctx.lineTo(90 + t.x, 110 + t.y);
    for (const dx of [-45, 0, 45]) {
      ctx.moveTo(t.x + dx, t.y - 90);
      ctx.lineTo(t.x + dx, t.y + 110);
    }
    ctx.stroke();
    // Its lives, as a ring round it.
    ctx.strokeStyle = colour;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 360, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * health);
    ctx.stroke();
  }

  function draw(view: ArcadeView, overlay: Overlay & { watch?: boolean }) {
    time++;
    mine = overlay.watch ? -1 : overlay.me;
    drawField(view);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(field!, 0, 0);
    const sx = shake ? (Math.random() - 0.5) * shake * dpr : 0;
    const sy = shake ? (Math.random() - 0.5) * shake * dpr : 0;
    shake = Math.max(0, shake * 0.9 - 0.3);
    ctx.setTransform(scale, 0, 0, scale, ox + sx, oy + sy);

    // A pulse of light rippling out from the gate over the hexes, every few seconds.
    if (!still) {
      const gate0 = view.things.find((t) => t.kind === "gate");
      if (gate0) {
        const ring0 = (time % 380) / 380;
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `rgba(90,140,255,${0.35 * (1 - ring0)})`;
        ctx.lineWidth = 180;
        ctx.beginPath();
        ctx.arc(gate0.x, gate0.y, 300 + ring0 * 4200, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
      }
    }
    // Reach and placement.
    const reach = overlay.picked ?? overlay.hover;
    if (reach) {
      const [x, y] = siegestormCellAt(reach.col, reach.row);
      ctx.fillStyle = "rgba(120,200,255,0.07)";
      ctx.strokeStyle = "rgba(120,200,255,0.5)";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(x, y, reach.range, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (overlay.hover) {
      const [x, y] = siegestormCellAt(overlay.hover.col, overlay.hover.row);
      hexPath(ctx, x, y, HEX_R - 20);
      ctx.strokeStyle = overlay.hover.ok ? "#7dffb0" : "#ff4d6d";
      ctx.lineWidth = 26;
      ctx.stroke();
    }

    const things = view.things;
    for (const t of things) if (t.kind === "gate") drawGate(t);
    // Marks: a beacon a crewmate has put on a hex.
    for (const t of things)
      if (t.kind === "mark") {
        const colour = SEAT_COLOURS[t.seat ?? 0]!;
        const left = (t.health ?? 1000) / 1000;
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = colour;
        ctx.globalAlpha = 0.4 + 0.6 * left;
        ctx.lineWidth = 34;
        for (let i = 0; i < 2; i++) {
          const grow = ((time + i * 30) % 60) / 60;
          ctx.globalAlpha = (1 - grow) * left;
          ctx.beginPath();
          ctx.arc(t.x, t.y, 120 + grow * 420, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = left;
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(t.x, t.y - 40);
        ctx.lineTo(t.x - 110, t.y - 260);
        ctx.lineTo(t.x + 110, t.y - 260);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    for (const t of things) if (t.kind.startsWith("tower:")) drawTower(t);
    ctx.globalCompositeOperation = "lighter";
    // Shards.
    for (const t of things)
      if (t.kind === "shard") {
        if (t.ghost && Math.floor(time / 5) % 2) continue;
        ctx.fillStyle = "#d8ff5a";
        const a = time / 10 + t.id;
        ctx.beginPath();
        ctx.moveTo(t.x + Math.cos(a) * 70, t.y + Math.sin(a) * 70);
        ctx.lineTo(t.x + Math.cos(a + 2.3) * 45, t.y + Math.sin(a + 2.3) * 45);
        ctx.lineTo(t.x + Math.cos(a + 3.9) * 45, t.y + Math.sin(a + 3.9) * 45);
        ctx.closePath();
        ctx.fill();
      } else if (t.kind === "drop:tape") {
        ctx.strokeStyle = "#cfd8dc";
        ctx.lineWidth = 50;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 100 + Math.sin(time / 8) * 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#7dffb0";
        ctx.font = "bold 140px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("+", t.x, t.y + 8);
      }
    // Beams.
    for (const b of beams) {
      ctx.strokeStyle = b.colour;
      ctx.globalAlpha = b.life / b.max;
      ctx.lineWidth = b.width;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      if (b.zig) {
        const n = 6;
        for (let i = 1; i < n; i++) ctx.lineTo(b.x + ((b.tx - b.x) * i) / n + (Math.random() - 0.5) * 160, b.y + ((b.ty - b.y) * i) / n + (Math.random() - 0.5) * 160);
      }
      ctx.lineTo(b.tx, b.ty);
      ctx.stroke();
      b.life--;
    }
    ctx.globalAlpha = 1;
    beams = beams.filter((b) => b.life > 0);
    ctx.globalCompositeOperation = "source-over";
    for (const t of things) if (t.kind.startsWith("foe:")) drawFoe(t);
    for (const t of things) if (t.kind === "ship") drawShip(t, t.seat === overlay.me);
    ctx.globalCompositeOperation = "lighter";
    // Shots: a streak along where they flew.
    for (const t of things)
      if (t.kind === "shot") {
        const prev = last.get(t.id);
        ctx.strokeStyle = SEAT_COLOURS[t.seat ?? 0]!;
        ctx.lineWidth = 34;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (prev) ctx.moveTo(prev[0], prev[1]);
        else ctx.moveTo(t.x, t.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }
    // Bullets: Shitstorm's hot orbs, a white heart in a red glow.
    for (const t of things)
      if (t.kind === "bullet") {
        ctx.fillStyle = "rgba(255,45,110,0.35)";
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r * 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ff4d8d";
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r * 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    // Pieces, turning as they go.
    for (const c of chunks) {
      ctx.globalAlpha = Math.min(1, c.life / 20);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.a);
      ctx.strokeStyle = c.colour;
      ctx.lineWidth = 14;
      ctx.strokeRect(-c.size / 2, -c.size / 2, c.size, c.size);
      ctx.restore();
      c.x += c.vx;
      c.y += c.vy;
      c.vx *= 0.94;
      c.vy *= 0.94;
      c.a += c.spin;
      c.life--;
    }
    ctx.globalAlpha = 1;
    chunks = chunks.filter((c) => c.life > 0);
    if (time % 60 === 0) {
      const alive = new Set(things.map((t) => t.id));
      for (const id of born.keys()) if (!alive.has(id)) born.delete(id);
      for (const id of trails.keys()) if (!alive.has(id)) trails.delete(id);
    }
    // Sparks and rings.
    for (const p of sparks) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.colour;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.93;
      p.vy *= 0.93;
      p.life--;
    }
    sparks = sparks.filter((p) => p.life > 0);
    for (const r of rings) {
      ctx.globalAlpha = Math.max(0, r.life / r.max);
      ctx.strokeStyle = r.colour;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      r.r += r.grow;
      r.life--;
    }
    rings = rings.filter((r) => r.life > 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    // Words.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const w of words) {
      ctx.globalAlpha = Math.min(1, w.life / 30);
      ctx.fillStyle = w.colour;
      ctx.font = `800 ${w.size}px system-ui, sans-serif`;
      ctx.fillText(w.text, w.x, w.y);
      w.y -= 6;
      w.life--;
    }
    ctx.globalAlpha = 1;
    words = words.filter((w) => w.life > 0);

    last.clear();
    for (const t of things) if (t.kind === "shot" || t.kind === "ship") last.set(t.id, [t.x, t.y]);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (flash > 0) {
      ctx.globalAlpha = flash * 0.45;
      ctx.fillStyle = flashColour;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
      flash = Math.max(0, flash - 0.06);
    }
    // The touch sticks.
    for (const s of overlay.sticks) {
      ctx.strokeStyle = s.colour + "88";
      ctx.lineWidth = 3 * dpr;
      ctx.beginPath();
      ctx.arc(s.x * dpr, s.y * dpr, 56 * dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = s.colour + "66";
      ctx.beginPath();
      ctx.arc(s.nx * dpr, s.ny * dpr, 26 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return { resize, draw, hear, toField };
}

/** The hex nearest a spot on the field, or null off the hexes. */
export function hexAt(x: number, y: number): { col: number; row: number } | null {
  let best: { col: number; row: number } | null = null;
  let bestD = HEX_R * HEX_R * 1.2;
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++) {
      const [cx, cy] = siegestormCellAt(col, row);
      const d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { col, row };
      }
    }
  return best;
}

export const isGate = (col: number, row: number) => row * COLS + col === GATE_CELL;
