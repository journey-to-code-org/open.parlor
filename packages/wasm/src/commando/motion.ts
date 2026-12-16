// What moves only for show: dust, sparks, smoke, bits of wreck, numbers that float up, and the air
// of each place (embers, rain, fog, spores). None of it is the game's: the game never hears of it,
// so it can use Math.random and the screen's own clock.
import { PLACE } from "./sim.ts";

/** One moving thing. Positions are in the game's pixels: in the level, or (screen) on the screen. */
export interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Pulled down by this much a tic. */
  g: number;
  life: number;
  max: number;
  size: number;
  /** Grows by this much a tic (smoke). */
  grow: number;
  colour: string;
  /** 0 a dot, 1 a soft puff, 2 a streak along its way, 3 words. */
  shape: 0 | 1 | 2 | 3;
  words?: string;
  screen: boolean;
  /** Swings from side to side as it falls (leaves, spores). */
  sway: number;
}

export const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const easeOut = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
/** Overshoots a little and settles. */
export const easeBack = (t: number) => {
  const u = Math.min(1, Math.max(0, t)) - 1;
  return 1 + 2.7 * u ** 3 + 1.7 * u ** 2;
};

export class Motion {
  bits: Bit[] = [];

  add(bit: Partial<Bit> & { x: number; y: number }) {
    if (this.bits.length > 700) this.bits.shift();
    const max = bit.max ?? bit.life ?? 30;
    this.bits.push({ vx: 0, vy: 0, g: 0, size: 1, grow: 0, colour: "#fff", shape: 0, screen: false, sway: 0, ...bit, life: max, max });
  }

  /** A puff of dust at someone's feet. */
  dust(x: number, y: number, count = 4, colour = "rgba(210, 200, 185, .7)") {
    for (let i = 0; i < count; i++) this.add({ x: x + rnd(-5, 5), y: y - rnd(0, 2), vx: rnd(-0.5, 0.5), vy: rnd(-0.35, -0.05), max: rnd(14, 26), size: rnd(1.5, 3), grow: 0.08, colour, shape: 1 });
  }

  sparks(x: number, y: number, count: number, colour = "#ffd75a", speed = 2.2) {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, Math.PI * 2);
      const v = rnd(0.4, speed);
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4, g: 0.06, max: rnd(10, 22), size: 1, colour, shape: 2 });
    }
  }

  /** Bits of something blown apart, and the smoke it leaves. */
  wreck(x: number, y: number, count: number, colours: string[]) {
    for (let i = 0; i < count; i++) this.add({ x: x + rnd(-6, 6), y: y + rnd(-8, 4), vx: rnd(-1.8, 1.8), vy: rnd(-3.2, -0.8), g: 0.16, max: rnd(26, 48), size: rnd(1.5, 3), colour: colours[i % colours.length]!, shape: 0 });
    for (let i = 0; i < 3; i++) this.smoke(x + rnd(-6, 6), y + rnd(-6, 2), rnd(3, 5));
  }

  smoke(x: number, y: number, size = 2.5, colour = "rgba(60, 56, 64, .55)") {
    this.add({ x, y, vx: rnd(-0.15, 0.15), vy: rnd(-0.5, -0.2), max: rnd(26, 44), size, grow: 0.12, colour, shape: 1 });
  }

  /** A spent case, out of the gun and down. */
  casing(x: number, y: number, facing: number) {
    this.add({ x, y, vx: -facing * rnd(0.5, 1.3), vy: rnd(-2.2, -1.2), g: 0.2, max: 34, size: 1.5, colour: "#e0b040", shape: 0 });
  }

  /** Words that float up: a score. */
  words(x: number, y: number, words: string, colour = "#ffd75a") {
    this.add({ x, y, vy: -0.45, max: 48, size: 7, colour, shape: 3, words });
  }

  step() {
    for (const b of this.bits) {
      b.vy += b.g;
      b.x += b.vx + (b.sway ? Math.sin((b.life + b.max) / 14) * b.sway : 0);
      b.y += b.vy;
      b.size += b.grow;
      b.life--;
    }
    this.bits = this.bits.filter((b) => b.life > 0);
  }

  /** Draws the bits of the level (screen false) or of the screen (true). */
  draw(ctx: CanvasRenderingContext2D, cam: number, screen: boolean) {
    for (const b of this.bits) {
      if (b.screen !== screen) continue;
      const x = b.x - (screen ? 0 : cam);
      const fade = Math.min(1, (b.life / b.max) * 1.6);
      ctx.globalAlpha = fade;
      ctx.fillStyle = b.colour;
      if (b.shape === 1) {
        ctx.beginPath();
        ctx.arc(x, b.y, b.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.shape === 2) {
        ctx.strokeStyle = b.colour;
        ctx.lineWidth = b.size;
        ctx.beginPath();
        ctx.moveTo(x, b.y);
        ctx.lineTo(x - b.vx * 2.2, b.y - b.vy * 2.2);
        ctx.stroke();
      } else if (b.shape === 3) {
        ctx.font = `bold ${b.size}px ui-monospace, Menlo, Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#0b0810";
        ctx.fillText(b.words ?? "", x + 0.5, b.y + 0.5);
        ctx.fillStyle = b.colour;
        ctx.fillText(b.words ?? "", x, b.y);
      } else ctx.fillRect(x - b.size / 2, b.y - b.size / 2, b.size, b.size);
    }
    ctx.globalAlpha = 1;
  }
}

/** The air of a place: what drifts through it all the time. */
export interface Air {
  /** Sparks rising, so many a second. */
  embers?: number;
  /** Rain, 0 to 1. */
  rain?: number;
  /** Fog drifting across, as how see-through (0 to 1) and what colour. */
  fog?: number;
  fogColour?: string;
  /** Motes floating up, so many a second, and their colour. */
  motes?: number;
  moteColour?: string;
  /** Leaves coming down, so many a second. */
  leaves?: number;
  /** Drips from above, so many a second. */
  drips?: number;
  /** Lightning now and then. */
  lightning?: boolean;
  /** The lights flicker now and then. */
  flicker?: boolean;
  /** Firelight from below, as "r, g, b". */
  glow?: string;
  /** The colour of the distance, as "r, g, b": the backdrop is hazed with it to push it back. */
  haze: string;
}

export const AIRS: Air[] = [];
AIRS[PLACE.REFINERY] = { embers: 5, fog: 0.1, fogColour: "90, 70, 90", glow: "255, 120, 40", haze: "44, 30, 64" };
AIRS[PLACE.LAB] = { motes: 9, moteColour: "#8dffa6", fog: 0.14, fogColour: "60, 140, 90", haze: "8, 34, 36" };
AIRS[PLACE.WAREHOUSE] = { drips: 6, fog: 0.12, fogColour: "90, 120, 130", haze: "10, 26, 34" };
AIRS[PLACE.GARAGE] = { motes: 5, moteColour: "#e8e4d8", flicker: true, haze: "16, 20, 30" };
AIRS[PLACE.VALLEY] = { rain: 0.5, fog: 0.26, fogColour: "190, 205, 210", haze: "74, 92, 100" };
AIRS[PLACE.DAM] = { rain: 1, fog: 0.2, fogColour: "170, 190, 200", haze: "64, 80, 90" };
AIRS[PLACE.TIMBER] = { leaves: 3, fog: 0.2, fogColour: "200, 205, 200", haze: "84, 92, 96" };
AIRS[PLACE.CASTLE] = { motes: 4, moteColour: "#ffeab0", leaves: 1, haze: "120, 96, 84" };
AIRS[PLACE.SIEGE] = { embers: 16, fog: 0.16, fogColour: "40, 28, 24", glow: "255, 90, 30", haze: "56, 22, 12" };
AIRS[PLACE.TIME] = { motes: 10, moteColour: "#dba4ff", lightning: true, haze: "46, 18, 76" };

/** Puts a tic's worth of a place's air into the motion: what rises, falls and floats on the screen. */
export function breathe(motion: Motion, air: Air, w: number, h: number) {
  const chance = (perSecond: number) => Math.random() < perSecond / 60;
  if (air.embers && chance(air.embers)) motion.add({ x: rnd(0, w), y: h + 2, vx: rnd(-0.15, 0.25), vy: rnd(-0.9, -0.35), max: rnd(120, 260), size: rnd(1, 1.8), colour: Math.random() < 0.3 ? "#ffe28a" : "#ff9a4a", screen: true, sway: 0.25 });
  if (air.motes && chance(air.motes)) motion.add({ x: rnd(0, w), y: rnd(h * 0.3, h), vx: rnd(-0.08, 0.08), vy: rnd(-0.22, -0.05), max: rnd(160, 300), size: rnd(1, 1.6), colour: air.moteColour ?? "#fff", screen: true, sway: 0.18 });
  if (air.leaves && chance(air.leaves)) motion.add({ x: rnd(0, w + 60), y: -4, vx: rnd(-0.6, -0.2), vy: rnd(0.3, 0.6), max: 520, size: 2, colour: ["#c9722a", "#a8571e", "#d9a23a"][Math.floor(rnd(0, 3))]!, screen: true, sway: 0.5 });
  if (air.drips && chance(air.drips)) motion.add({ x: rnd(0, w), y: rnd(0, 60), vy: 1.5, g: 0.12, max: 60, size: 1, colour: "rgba(170, 220, 235, .8)", shape: 2, screen: true });
}
