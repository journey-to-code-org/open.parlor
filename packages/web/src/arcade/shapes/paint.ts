// Shapestorm's screen: a dark arena under a grid of light that bends towards the wells and ripples
// out from what blows up, glowing shapes, sparks, the shards, and the thumb pads where a finger is
// down. Everything is drawn with "lighter" blending (two strokes, a wide faint one under a thin bright
// one) rather than canvas shadows, which are slow on phones.
import type { ArcadeEvent, ArcadeThing, ArcadeView } from "@journey-to-code/games";
import type { ShapestormPads } from "../controls";
import type { ArcadePointer, ArcadeScreen } from "../screen";
import { blip, crash, notes } from "../sounds";
import { lookMotion } from "../bulwark-look";

const COLOURS: Record<string, string> = {
  blue: "#4fc3ff",
  red: "#ff4d6d",
  green: "#5dff8f",
  gold: "#ffd54f",
  purple: "#c77dff",
  pink: "#ff6ad5",
  white: "#ffffff",
};
const colour = (tone?: string) => (tone && COLOURS[tone]) || "#ffffff";
const FONT = "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  colour: string;
}
interface Ring {
  x: number;
  y: number;
  r: number;
  grow: number;
  life: number;
  colour: string;
}
interface Word {
  x: number;
  y: number;
  text: string;
  life: number;
  colour: string;
}
/** A push on the grid from something that went off: it spreads and fades. */
interface Ripple {
  x: number;
  y: number;
  power: number;
  age: number;
}

/** The grid's lines: this many across and down. */
const GRID = 24;
const MAX_SPARKS = 900;

export function createShapestormScreen(canvas: HTMLCanvasElement, field: { width: number; height: number }, says: (text: string) => string, pads: () => ShapestormPads): ArcadeScreen {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const FW = field.width;
  const FH = field.height;
  let dpr = 1;
  let scale = 1;
  let sparks: Spark[] = [];
  let rings: Ring[] = [];
  let words: Word[] = [];
  let ripples: Ripple[] = [];
  let shake = 0;
  let flash = 0;
  /** Shots are many: their sound is a soft tick, a few a second at most. */
  let lastShot = 0;
  let wells: ArcadeThing[] = [];
  const still = () => lookMotion() === 0;

  const burst = (x: number, y: number, count: number, tone: string | undefined, speed = 60) => {
    if (still()) return;
    for (let i = 0; i < count && sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 25 + Math.random() * 25, colour: colour(tone) });
    }
  };

  /** Where a point of the grid is drawn: pulled towards the wells, pushed out by what's gone off. */
  const bend = (x: number, y: number): [number, number] => {
    let ox = 0;
    let oy = 0;
    for (const w of wells) {
      const dx = w.x - x;
      const dy = w.y - y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = w.range ?? 2400;
      if (d < reach) {
        const pull = Math.min(d * 0.6, (220 * (reach - d)) / reach);
        ox += (dx / d) * pull;
        oy += (dy / d) * pull;
      }
    }
    for (const r of ripples) {
      const dx = x - r.x;
      const dy = y - r.y;
      const d = Math.hypot(dx, dy) || 1;
      const front = r.age * 70;
      const off = Math.abs(d - front);
      if (off < 500) {
        const push = ((500 - off) / 500) * r.power * Math.max(0, 1 - r.age / 40);
        ox += (dx / d) * push;
        oy += (dy / d) * push;
      }
    }
    return [x + ox, y + oy];
  };

  function drawGrid(view: ArcadeView) {
    wells = view.things.filter((t) => t.kind === "foe:well" && !t.ghost);
    ctx.lineWidth = 1.2 * dpr;
    ctx.strokeStyle = "rgba(70, 110, 255, 0.22)";
    const step = FW / GRID;
    ctx.beginPath();
    for (let i = 0; i <= GRID; i++) {
      for (let j = 0; j <= GRID; j++) {
        const [x, y] = bend(i * step, (j * FH) / GRID);
        if (j === 0) ctx.moveTo(x * scale, y * scale);
        else ctx.lineTo(x * scale, y * scale);
      }
      for (let j = 0; j <= GRID; j++) {
        const [x, y] = bend((j * FW) / GRID, i * (FH / GRID));
        if (j === 0) ctx.moveTo(x * scale, y * scale);
        else ctx.lineTo(x * scale, y * scale);
      }
    }
    ctx.stroke();
    // The arena's edge.
    ctx.strokeStyle = "rgba(120, 160, 255, 0.7)";
    ctx.lineWidth = 3 * dpr;
    ctx.strokeRect(1.5 * dpr, 1.5 * dpr, FW * scale - 3 * dpr, FH * scale - 3 * dpr);
  }

  /** A shape's outline, glowing: wide and faint, then thin and bright. */
  function glow(points: [number, number][], x: number, y: number, r: number, angle: number, tone: string | undefined, alpha = 1, close = true) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const path = () => {
      ctx.beginPath();
      points.forEach(([px, py], i) => {
        const fx = (x + (px * c - py * s) * r) * scale;
        const fy = (y + (px * s + py * c) * r) * scale;
        if (i === 0) ctx.moveTo(fx, fy);
        else ctx.lineTo(fx, fy);
      });
      if (close) ctx.closePath();
    };
    ctx.strokeStyle = colour(tone);
    ctx.globalAlpha = 0.25 * alpha;
    ctx.lineWidth = 7 * dpr;
    path();
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2.2 * dpr;
    path();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const DIAMOND: [number, number][] = [[1, 0], [0, 0.7], [-1, 0], [0, -0.7]];
  const SQUARE: [number, number][] = [[0.8, 0.8], [-0.8, 0.8], [-0.8, -0.8], [0.8, -0.8]];
  const PINWHEEL: [number, number][] = [[0, 0], [0.9, -0.3], [0.9, 0.3], [0, 0], [0.3, 0.9], [-0.3, 0.9], [0, 0], [-0.9, 0.3], [-0.9, -0.3], [0, 0], [-0.3, -0.9], [0.3, -0.9]];
  const SHIP: [number, number][] = [[1.1, 0], [-0.5, 0.75], [-0.15, 0.3], [-0.6, 0], [-0.15, -0.3], [-0.5, -0.75]];
  const toRad = (a?: number) => ((a ?? 0) / 100) * (Math.PI / 180);

  function drawThing(t: ArcadeThing, frame: number) {
    const fade = t.ghost ? 0.35 + 0.25 * Math.sin(frame / 3) : 1;
    const a = toRad(t.angle);
    switch (t.kind) {
      case "ship":
        glow(SHIP, t.x, t.y, t.r * 1.1, a, t.tone, t.ghost ? fade : 1);
        break;
      case "wreck": {
        // A crewmate's wreck: the ship faint and still, the reach to stand in, and how far a rescue has got.
        glow(SHIP, t.x, t.y, 165, -Math.PI / 2, t.tone, 0.3 + 0.15 * Math.sin(frame / 8));
        ctx.globalAlpha = 0.35;
        ctx.setLineDash([6 * dpr, 8 * dpr]);
        ctx.strokeStyle = colour(t.tone);
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.arc(t.x * scale, t.y * scale, t.r * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        const got = (t.health ?? 0) / 1000;
        if (got > 0) {
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 5 * dpr;
          ctx.beginPath();
          ctx.arc(t.x * scale, t.y * scale, t.r * scale, -Math.PI / 2, -Math.PI / 2 + got * Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case "shot": {
        const len = 70;
        glow([[1, 0], [-1, 0]], t.x, t.y, len, a, t.tone, 1, false);
        break;
      }
      case "shard":
        glow(DIAMOND, t.x, t.y, t.r, toRad((frame * 400) % 36000), "gold", t.ghost ? fade : 1);
        break;
      case "foe:drifter":
      case "foe:spinner":
        glow(PINWHEEL, t.x, t.y, t.r, a + frame * 0.05, t.tone, fade, false);
        break;
      case "foe:chaser":
        glow(DIAMOND, t.x, t.y, t.r, Math.sin(frame / 12) * 0.2, t.tone, fade);
        break;
      case "foe:dodger":
        glow(SQUARE, t.x, t.y, t.r, a, t.tone, fade);
        glow([[0.8, 0.8], [-0.8, -0.8]], t.x, t.y, t.r, a, t.tone, fade * 0.7, false);
        glow([[-0.8, 0.8], [0.8, -0.8]], t.x, t.y, t.r, a, t.tone, fade * 0.7, false);
        break;
      case "foe:splitter":
        glow(SQUARE, t.x, t.y, t.r, a, t.tone, fade);
        glow(SQUARE, t.x, t.y, t.r * 0.55, -a, t.tone, fade);
        break;
      case "foe:well": {
        const pulse = 1 + 0.06 * Math.sin(frame / 6);
        const ring = Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)] as [number, number]);
        glow(ring, t.x, t.y, t.r * pulse, 0, t.tone, fade);
        glow(ring, t.x, t.y, t.r * 0.6 * pulse, 0, t.tone, fade * 0.8);
        glow(ring, t.x, t.y, t.r * 0.25, 0, "white", fade * 0.8);
        break;
      }
      default:
        glow(DIAMOND, t.x, t.y, t.r, a, t.tone, fade);
    }
  }

  function drawPads() {
    const now = pads();
    const box = canvas.getBoundingClientRect();
    const at = (x: number, y: number): [number, number] => [(x - box.left) * dpr, (y - box.top) * dpr];
    for (const [pad, tone] of [[now.move, "#7fb3ff"], [now.aim, "#ff8fb1"]] as const) {
      if (!pad) continue;
      const [cx, cy] = at(pad.x, pad.y);
      const [nx, ny] = at(pad.nowX, pad.nowY);
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = tone;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, 56 * dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = tone;
      const dx = nx - cx;
      const dy = ny - cy;
      const far = Math.hypot(dx, dy);
      const k = far > 56 * dpr ? (56 * dpr) / far : 1;
      ctx.beginPath();
      ctx.arc(cx + dx * k, cy + dy * k, 20 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function hearOne(e: ArcadeEvent, quiet: boolean, me?: number) {
    const loud = !quiet;
    switch (e.kind) {
      case "shoot":
        if (loud && e.seat === me && performance.now() - lastShot > 110) {
          lastShot = performance.now();
          blip(880 + Math.random() * 60, 0.03, "square", 0.012);
        }
        break;
      case "boom":
        burst(e.x, e.y, 22, e.tone);
        ripples.push({ x: e.x, y: e.y, power: 60, age: 0 });
        if (e.text && e.seat === me) words.push({ x: e.x, y: e.y, text: e.text, life: 40, colour: colour(e.tone) });
        if (loud) blip(220 + Math.random() * 80, 0.09, "sawtooth", 0.03, -120);
        break;
      case "big-boom":
        burst(e.x, e.y, 120, e.tone, 110);
        rings.push({ x: e.x, y: e.y, r: 200, grow: 90, life: 30, colour: colour(e.tone) });
        ripples.push({ x: e.x, y: e.y, power: 260, age: 0 });
        shake = Math.max(shake, 10);
        if (e.text) words.push({ x: e.x, y: e.y, text: e.text, life: 60, colour: "#ffffff" });
        if (loud) crash(0.5, 0.25);
        break;
      case "hit":
        burst(e.x, e.y, 4, e.tone, 30);
        if (loud) blip(520, 0.03, "triangle", 0.02);
        break;
      case "shard":
        if (loud && e.seat === me) blip(660 + Math.min(40, e.amount ?? 1) * 18, 0.05, "sine", 0.03);
        break;
      case "swallow":
        if (loud) blip(110, 0.08, "sine", 0.04, -40);
        break;
      case "burst":
        burst(e.x, e.y, 160, "red", 130);
        ripples.push({ x: e.x, y: e.y, power: 320, age: 0 });
        shake = Math.max(shake, 14);
        if (loud) crash(0.7, 0.3);
        break;
      case "down":
        burst(e.x, e.y, 200, e.tone, 140);
        rings.push({ x: e.x, y: e.y, r: 100, grow: 140, life: 35, colour: colour(e.tone) });
        ripples.push({ x: e.x, y: e.y, power: 380, age: 0 });
        shake = Math.max(shake, 18);
        flash = Math.max(flash, 0.35);
        if (loud) crash(0.9, 0.35);
        break;
      case "bomb":
        rings.push({ x: e.x, y: e.y, r: 200, grow: 260, life: 30, colour: "#ffffff" });
        ripples.push({ x: e.x, y: e.y, power: 500, age: 0 });
        flash = Math.max(flash, 0.5);
        shake = Math.max(shake, 12);
        if (loud) crash(0.8, 0.3);
        break;
      case "level":
        if (loud) notes([523, 659, 784]);
        break;
      case "extend":
      case "bomb-up":
        if (e.text && e.seat === me) words.push({ x: e.x, y: e.y - 300, text: says(e.text), life: 70, colour: "#ffd54f" });
        if (loud && e.seat === me) notes([784, 988, 1175]);
        break;
      case "rescued":
        rings.push({ x: e.x, y: e.y, r: 100, grow: 70, life: 25, colour: colour(e.tone) });
        burst(e.x, e.y, 60, e.tone, 80);
        if (e.text) words.push({ x: e.x, y: e.y - 300, text: says(e.text), life: 60, colour: colour(e.tone) });
        if (loud) notes([523, 784, 1046]);
        break;
      case "back":
        rings.push({ x: e.x, y: e.y, r: 600, grow: -18, life: 30, colour: "#ffffff" });
        break;
    }
  }

  return {
    resize() {
      const box = canvas.parentElement?.getBoundingClientRect();
      if (!box || !box.width || !box.height) return;
      const w = Math.min(box.width, (box.height * FW) / FH);
      const h = (w * FH) / FW;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      scale = canvas.width / FW;
    },
    hear(events, quiet, me) {
      for (const e of events) hearOne(e, quiet, me);
    },
    settle() {
      for (const p of sparks) {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.92;
        p.vy *= 0.92;
        p.life--;
      }
      sparks = sparks.filter((p) => p.life > 0);
      for (const r of rings) {
        r.r += r.grow;
        r.life--;
      }
      rings = rings.filter((r) => r.life > 0 && r.r > 0);
      for (const w of words) {
        w.y -= 12;
        w.life--;
      }
      words = words.filter((w) => w.life > 0).slice(-30);
      for (const r of ripples) r.age++;
      ripples = ripples.filter((r) => r.age < 40).slice(-24);
      shake *= 0.85;
      flash *= 0.88;
    },
    draw(view: ArcadeView, frame: number, _pointer?: ArcadePointer) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#04050d";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const jolt = still() ? 0 : shake;
      if (jolt > 0.5) ctx.translate((Math.random() - 0.5) * jolt * dpr, (Math.random() - 0.5) * jolt * dpr);
      ctx.globalCompositeOperation = "lighter";
      drawGrid(view);
      // Shards and shapes under the shots and the ships.
      const order = (t: ArcadeThing) => (t.kind === "wreck" || t.kind === "shard" ? 0 : t.kind.startsWith("foe:") ? 1 : t.kind === "shot" ? 2 : 3);
      for (const t of [...view.things].sort((a, b) => order(a) - order(b))) drawThing(t, frame);
      for (const p of sparks) {
        ctx.globalAlpha = Math.min(1, p.life / 25);
        ctx.fillStyle = p.colour;
        ctx.fillRect(p.x * scale - dpr, p.y * scale - dpr, 2.5 * dpr, 2.5 * dpr);
      }
      for (const r of rings) {
        ctx.globalAlpha = Math.min(1, r.life / 20);
        ctx.strokeStyle = r.colour;
        ctx.lineWidth = 3 * dpr;
        ctx.beginPath();
        ctx.arc(r.x * scale, r.y * scale, r.r * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.textAlign = "center";
      ctx.font = `700 ${Math.round(12 * dpr)}px ${FONT}`;
      for (const w of words) {
        ctx.globalAlpha = Math.min(1, w.life / 20);
        ctx.fillStyle = w.colour;
        ctx.fillText(w.text, w.x * scale, w.y * scale);
      }
      ctx.globalAlpha = 1;
      if (view.banner) {
        ctx.font = `800 ${Math.round(30 * dpr)}px ${FONT}`;
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        ctx.fillText(says(view.banner), (FW * scale) / 2, (FH * scale) / 2);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (flash > 0.02) {
        ctx.fillStyle = `rgba(255, 255, 255, ${flash})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      drawPads();
    },
    drawOverlay() {
      // Shapestorm has no 3-D scene: it's drawn whole by `draw`.
    },
    reset() {
      sparks = [];
      rings = [];
      words = [];
      ripples = [];
      shake = 0;
      flash = 0;
    },
  };
}
