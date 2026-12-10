// Shapestorm's screen: a dark arena under a grid of light that bends towards the wells and ripples
// out from what blows up, glowing shapes, sparks, the shards, and the thumb pads where a finger is
// down. Everything is drawn with "lighter" blending (two strokes, a wide faint one under a thin bright
// one) rather than canvas shadows, which are slow on phones.
import { SHAPESTORM_ARENA_GAP, SHAPESTORM_FIELD, type ArcadeEvent, type ArcadeThing, type ArcadeView } from "@journey-to-code/games";
import type { ShapestormPads } from "../controls";
import type { ArcadePointer, ArcadeScreen } from "../screen";
import { shapestormBuzz, shapestormSound, panOf } from "./sound";
import { createShapestormMusic, type ShapestormMusic } from "./music";
import { lookMotion } from "../bulwark-look";
import { FrameWatch, type Quality } from "../tower/quality";

const COLOURS: Record<string, string> = {
  blue: "#4fc3ff",
  red: "#ff4d6d",
  green: "#5dff8f",
  gold: "#ffd54f",
  purple: "#c77dff",
  pink: "#ff6ad5",
  orange: "#ffa24a",
  cyan: "#3ff5e8",
  yellow: "#fff14d",
  silver: "#d6e2ff",
  white: "#ffffff",
};
/** Where the rainbow paint has got to (turned each frame drawn). */
let rainbowHue = 0;
/** A tone by name, a paint job's own colour ("#…"), or the rainbow. */
const colour = (tone?: string) => (tone === "rainbow" ? `hsl(${rainbowHue}, 100%, 65%)` : tone?.startsWith("#") ? tone : (tone && COLOURS[tone]) || "#ffffff");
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
/** The flash at the middle of a blast. */
interface Core {
  x: number;
  y: number;
  r: number;
  life: number;
  of: number;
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

/** The music playing now, if any: one screen's at a time. */
let activeMusic: ShapestormMusic | null = null;
/** The game paused, or carrying on. */
export const holdShapestormMusic = (paused: boolean) => activeMusic?.hold(paused);
/** The game left: the music stops. */
export function stopShapestormMusic() {
  activeMusic?.stop();
  activeMusic = null;
}

/** Overflow lays the arenas side by side: which one a spot across the view's field is in, and where in it. */
const STRIDE = SHAPESTORM_FIELD.width + SHAPESTORM_ARENA_GAP;
const arenaAt = (x: number) => Math.max(0, Math.floor(x / STRIDE));

export function createShapestormScreen(canvas: HTMLCanvasElement, field: { width: number; height: number }, says: (text: string) => string, pads: () => ShapestormPads, me: () => number = () => 0, paint: () => string = () => ""): ArcadeScreen {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  /** One arena is drawn big: yours. In Overflow the others are small, along the top. */
  const FW = SHAPESTORM_FIELD.width;
  const FH = field.height;
  const ARENAS = Math.max(1, Math.round((field.width + SHAPESTORM_ARENA_GAP) / STRIDE));
  /** The arena drawn big: your seat's in Overflow (one each), else the only one. */
  const mine = () => (ARENAS > 1 ? Math.min(ARENAS - 1, me()) : 0);
  /** A thing or an event in your arena, moved to where it is in it; null when it's in someone else's. */
  const inMine = <T extends { x: number }>(it: T): T | null => {
    if (ARENAS === 1) return it;
    const arena = arenaAt(it.x);
    return arena === mine() ? { ...it, x: it.x - arena * STRIDE } : null;
  };
  let dpr = 1;
  let scale = 1;
  let sparks: Spark[] = [];
  let rings: Ring[] = [];
  let words: Word[] = [];
  let cores: Core[] = [];
  let ripples: Ripple[] = [];
  let shake = 0;
  let flash = 0;
  let wells: ArcadeThing[] = [];
  /** Overflow: frames left of the "Incoming!" warning. */
  let incoming = 0;
  /** The music, made as it plays (music.ts): one for this screen. */
  const music: ShapestormMusic | null = typeof window !== "undefined" ? createShapestormMusic() : null;
  activeMusic?.stop();
  activeMusic = music;
  /** Each ship's last few places, for the light it trails. */
  const trails = new Map<number, [number, number][]>();
  /** Your multiplier going up: it pops in the corner for a moment. */
  let multPop = { value: 1, life: 0 };
  /** Played with thumbs (pads have been seen): what sits in the bottom corners moves up. */
  let touched = false;
  /** Drawn small (a phone held upright): the busiest things are toned down. */
  let narrow = false;
  /** How much to draw, by how well the device keeps up: 2 all of it, 1 a lighter grid and fewer sparks, 0 no grid bending or trails. */
  const frames = new FrameWatch();
  let quality: Quality = 2;
  const sparkCap = () => (quality === 2 ? MAX_SPARKS : quality === 1 ? 400 : 150);
  const still = () => lookMotion() === 0;

  const burst = (x: number, y: number, count: number, tone: string | undefined, speed = 60) => {
    if (still()) return;
    for (let i = 0; i < count && sparks.length < sparkCap(); i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 25 + Math.random() * 25, colour: colour(tone) });
    }
  };

  /** Where a point of the grid is drawn: pulled towards the wells, pushed out by what's gone off. */
  const bend = (x: number, y: number): [number, number] => {
    if (quality === 0) return [x, y];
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
    ctx.strokeStyle = "rgba(70, 110, 255, 0.13)";
    const lines = quality === 2 ? GRID : GRID / 2;
    const step = FW / lines;
    ctx.beginPath();
    for (let i = 0; i <= lines; i++) {
      for (let j = 0; j <= lines; j++) {
        const [x, y] = bend(i * step, (j * FH) / lines);
        if (j === 0) ctx.moveTo(x * scale, y * scale);
        else ctx.lineTo(x * scale, y * scale);
      }
      for (let j = 0; j <= lines; j++) {
        const [x, y] = bend((j * FW) / lines, i * (FH / lines));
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
  function glow(points: [number, number][], x: number, y: number, r: number, angle: number, tone: string | undefined, alpha = 1, close = true, fill = 0) {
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
    // A faint fill, so a shape reads as a thing and not only a line.
    if (fill > 0 && close) {
      ctx.fillStyle = colour(tone);
      ctx.globalAlpha = fill * alpha;
      path();
      ctx.fill();
    }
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
  const RING12: [number, number][] = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);
  const HEX: [number, number][] = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]);
  const OCT: [number, number][] = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
  const STAR: [number, number][] = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6) * (i % 2 ? 0.45 : 1), Math.sin((i * Math.PI) / 6) * (i % 2 ? 0.45 : 1)]);
  const SHIP: [number, number][] = [[1.1, 0], [-0.5, 0.75], [-0.15, 0.3], [-0.6, 0], [-0.15, -0.3], [-0.5, -0.75]];
  // The other ships: the Dart a long thin needle, the Hammer a broad blunt wedge, the Comet a round head with a split tail.
  const HULLS: Record<string, [number, number][]> = {
    arrow: SHIP,
    dart: [[1.35, 0], [-0.45, 0.42], [-0.2, 0.12], [-0.7, 0], [-0.2, -0.12], [-0.45, -0.42]],
    hammer: [[0.75, 0.35], [0.95, 0.15], [0.95, -0.15], [0.75, -0.35], [-0.55, -0.85], [-0.4, -0.25], [-0.6, 0], [-0.4, 0.25], [-0.55, 0.85]],
    comet: [[1.0, 0], [0.7, 0.55], [0.1, 0.75], [-0.25, 0.35], [-0.8, 0.55], [-0.5, 0], [-0.8, -0.55], [-0.25, -0.35], [0.1, -0.75], [0.7, -0.55]],
  };
  const toRad = (a?: number) => ((a ?? 0) / 100) * (Math.PI / 180);

  function drawThing(t: ArcadeThing, frame: number) {
    const fade = t.ghost ? 0.35 + 0.25 * Math.sin(frame / 3) : 1;
    const a = toRad(t.angle);
    // A shape warping in: a ring closing on where it will be, and the shape faint inside it.
    if (t.ghost && t.kind.startsWith("foe:") && t.kind !== "foe:well") {
      // Closing in, brighter as it lands; fainter on a small screen, where a wave of them would fill it.
      const phase = ((frame + t.id * 7) % 24) / 24;
      const closing = 1 + 0.9 * (1 - phase);
      ctx.globalAlpha = (0.12 + 0.22 * phase) * (narrow ? 0.7 : 1);
      ctx.strokeStyle = colour(t.tone);
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.arc(t.x * scale, t.y * scale, t.r * closing * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    switch (t.kind) {
      case "ship": {
        // The light it trails, then the ship.
        const trail = trails.get(t.id);
        if (trail && trail.length > 1 && quality > 0) {
          ctx.strokeStyle = colour(t.tone);
          ctx.lineCap = "round";
          for (let i = 1; i < trail.length; i++) {
            ctx.globalAlpha = (i / trail.length) * 0.35;
            ctx.lineWidth = (2 + (i / trail.length) * 8) * dpr;
            ctx.beginPath();
            ctx.moveTo(trail[i - 1]![0] * scale, trail[i - 1]![1] * scale);
            ctx.lineTo(trail[i]![0] * scale, trail[i]![1] * scale);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        // Its engine: a flame out of the back, longer while it moves.
        const moving = trail && trail.length > 2 ? Math.min(1, Math.hypot(trail[trail.length - 1]![0] - trail[0]![0], trail[trail.length - 1]![1] - trail[0]![1]) / 600) : 0;
        if (moving > 0.1 && trail) {
          const [lx, ly] = trail[Math.max(0, trail.length - 3)]!;
          const back = Math.atan2(ly - t.y, lx - t.x);
          const len = (120 + 140 * moving + Math.random() * 60) * scale;
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = "#ffd28a";
          ctx.lineWidth = 4 * dpr;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(t.x * scale, t.y * scale);
          ctx.lineTo(t.x * scale + Math.cos(back) * len, t.y * scale + Math.sin(back) * len);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        glow(HULLS[t.label ?? "arrow"] ?? SHIP, t.x, t.y, t.r * 1.1, a, t.tone, t.ghost ? fade : 1, true, 0.2);
        // A power-up working: a ring round the ship in its colour (a bubble for the shield), and the seconds left as an arc.
        if (t.mark) {
          const tone = t.mark === "shield" ? "white" : t.mark === "rapid" ? "red" : t.mark === "spread" ? "green" : "blue";
          const left = Math.min(1, (t.level ?? 0) / 10);
          const warn = (t.level ?? 0) <= 2 ? 0.4 + 0.6 * Math.abs(Math.sin(frame / 4)) : 1;
          ctx.strokeStyle = colour(tone);
          ctx.globalAlpha = (t.mark === "shield" ? 0.55 : 0.35) * warn;
          ctx.lineWidth = (t.mark === "shield" ? 5 : 3) * dpr;
          ctx.beginPath();
          ctx.arc(t.x * scale, t.y * scale, (t.r + 110) * scale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 0.9 * warn;
          ctx.lineWidth = 2 * dpr;
          ctx.beginPath();
          ctx.arc(t.x * scale, t.y * scale, (t.r + 170) * scale, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        break;
      }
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
        // A Hammer's shots (drawn bigger by the game) are fat slugs.
        const heavy = t.r > 40;
        const len = heavy ? 60 : 70;
        glow(heavy ? [[1, 0], [0.2, 0.45], [-1, 0], [0.2, -0.45]] : [[1, 0], [-1, 0]], t.x, t.y, len, a, t.tone, 1, heavy);
        // A hot white head.
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc((t.x + Math.cos(a) * len) * scale, (t.y + Math.sin(a) * len) * scale, 1.6 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case "shard":
        glow(DIAMOND, t.x, t.y, t.r, toRad((frame * 400) % 36000), "gold", t.ghost ? fade : 1, true, 0.25);
        // A twinkle now and then.
        if ((frame + t.id * 13) % 40 < 4) {
          const s2 = t.r * 1.8 * scale;
          ctx.globalAlpha = 0.8;
          ctx.strokeStyle = "#fff6c8";
          ctx.lineWidth = 1.2 * dpr;
          ctx.beginPath();
          ctx.moveTo(t.x * scale - s2, t.y * scale);
          ctx.lineTo(t.x * scale + s2, t.y * scale);
          ctx.moveTo(t.x * scale, t.y * scale - s2);
          ctx.lineTo(t.x * scale, t.y * scale + s2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        break;
      case "foe:drifter":
      case "foe:spinner":
        glow(PINWHEEL, t.x, t.y, t.r, a + frame * 0.05, t.tone, fade, false);
        break;
      case "foe:chaser":
        glow(DIAMOND, t.x, t.y, t.r, Math.sin(frame / 12) * 0.2, t.tone, fade, true, 0.12);
        break;
      case "foe:dodger":
        glow(SQUARE, t.x, t.y, t.r, a, t.tone, fade, true, 0.1);
        glow([[0.8, 0.8], [-0.8, -0.8]], t.x, t.y, t.r, a, t.tone, fade * 0.7, false);
        glow([[-0.8, 0.8], [0.8, -0.8]], t.x, t.y, t.r, a, t.tone, fade * 0.7, false);
        break;
      case "foe:splitter":
        glow(SQUARE, t.x, t.y, t.r, a, t.tone, fade, true, 0.08);
        glow(SQUARE, t.x, t.y, t.r * 0.55, -a, t.tone, fade, true, 0.15);
        break;
      case "foe:snake":
        // The head: an arrowhead with eyes, pointed the way it's going.
        glow([[1.1, 0], [-0.6, 0.8], [-0.3, 0], [-0.6, -0.8]], t.x, t.y, t.r, a, t.tone, fade, true, 0.3);
        break;
      case "foe:snake-tail":
        glow(RING12, t.x, t.y, t.r, 0, t.tone, fade * 0.8, true, 0.12);
        break;
      case "foe:layer":
        glow(HEX, t.x, t.y, t.r, a + frame * 0.02, t.tone, fade, true, 0.12);
        glow(HEX, t.x, t.y, t.r * 0.45, -a, t.tone, fade, true, 0.3);
        break;
      case "foe:mine": {
        // A small spiked star, blinking.
        const blink = 0.55 + 0.45 * Math.abs(Math.sin(frame / 7 + t.id));
        glow(STAR, t.x, t.y, t.r, frame * 0.04, t.tone, blink, true, 0.25);
        break;
      }
      case "foe:guard": {
        // A ring, and its shield: a bright arc across its front.
        glow(RING12, t.x, t.y, t.r * 0.75, 0, t.tone, fade, true, 0.1);
        ctx.strokeStyle = "#ffffff";
        ctx.globalAlpha = 0.9 * fade;
        ctx.lineWidth = 6 * dpr;
        ctx.beginPath();
        ctx.arc(t.x * scale, t.y * scale, t.r * scale, a - 1.22, a + 1.22);
        ctx.stroke();
        ctx.globalAlpha = 0.3 * fade;
        ctx.lineWidth = 14 * dpr;
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
      case "foe:boss": {
        if (t.mark === "hydra" || t.mark === "lance") {
          const spin = frame * 0.012;
          if (t.mark === "hydra") {
            // A spiked many-headed blob, its spikes pulsing: fewer spikes the more it has broken.
            const spikes = [9, 7, 5][t.level ?? 0] ?? 5;
            const pulse = 1 + 0.08 * Math.sin(frame / 5 + t.id);
            const star: [number, number][] = Array.from({ length: spikes * 2 }, (_, i) => {
              const ang = (i * Math.PI) / spikes;
              const out = i % 2 ? 0.62 : 1.12 * pulse;
              return [Math.cos(ang) * out, Math.sin(ang) * out];
            });
            glow(star, t.x, t.y, t.r, spin * 1.5, t.tone, fade, true, 0.18);
            glow(OCT, t.x, t.y, t.r * 0.42, -spin * 3, "orange", fade, true, 0.35);
          } else {
            // A heavy ring with a cannon that turns with the beam (drawn below, as its own thing).
            glow(RING12, t.x, t.y, t.r, spin, t.tone, fade, true, 0.15);
            glow(HEX, t.x, t.y, t.r * 0.62, -spin * 2, "silver", fade, true, 0.2);
            glow(RING12, t.x, t.y, t.r * 0.25, 0, "yellow", fade, true, 0.6);
          }
          const health = (t.health ?? 1000) / 1000;
          ctx.globalAlpha = 0.8;
          ctx.strokeStyle = colour("red");
          ctx.lineWidth = 4 * dpr;
          ctx.beginPath();
          ctx.arc(t.x * scale, t.y * scale, t.r * 1.3 * scale, -Math.PI / 2, -Math.PI / 2 + health * Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        // A big shell of eight petals: shut tight, or open with its core showing; its health round it.
        const open = t.mark === "open";
        const spin = frame * 0.01;
        for (let i = 0; i < 8; i++) {
          const ang = spin + (i * Math.PI) / 4;
          const out = open ? 1.25 : 0.95;
          glow([[0.35, -0.22], [out, -0.14], [out, 0.14], [0.35, 0.22]], t.x, t.y, t.r, ang, t.tone, fade, true, 0.15);
        }
        glow(OCT, t.x, t.y, t.r * 0.45, -spin * 2, open ? "white" : t.tone, fade, true, open ? 0.5 : 0.15);
        if (open) {
          const pulse = 0.6 + 0.4 * Math.sin(frame / 4);
          glow(RING12, t.x, t.y, t.r * 0.2 * (1 + pulse * 0.3), 0, "yellow", 1, true, 0.6);
        }
        const health = (t.health ?? 1000) / 1000;
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = colour("red");
        ctx.lineWidth = 4 * dpr;
        ctx.beginPath();
        ctx.arc(t.x * scale, t.y * scale, t.r * 1.45 * scale, -Math.PI / 2, -Math.PI / 2 + health * Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
      case "foe:gate": {
        // Two posts and the beam between them, shimmering; set it off by flying through the beam.
        const half = (t.range ?? 450) * scale;
        const cx = t.x * scale;
        const cy = t.y * scale;
        const ux = Math.cos(a) * half;
        const uy = Math.sin(a) * half;
        const live = t.ghost ? fade : 1;
        const shimmer = 0.55 + 0.25 * Math.sin(frame / 3 + t.id);
        ctx.strokeStyle = colour(t.tone);
        ctx.globalAlpha = 0.25 * live;
        ctx.lineWidth = 12 * dpr;
        ctx.beginPath();
        ctx.moveTo(cx - ux, cy - uy);
        ctx.lineTo(cx + ux, cy + uy);
        ctx.stroke();
        ctx.globalAlpha = shimmer * live;
        ctx.lineWidth = 2.5 * dpr;
        ctx.setLineDash([10 * dpr, 6 * dpr]);
        ctx.lineDashOffset = -frame * 2 * dpr;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        for (const sign of [1, -1]) glow(RING12, t.x + (sign * Math.cos(a) * (t.range ?? 450)), t.y + (sign * Math.sin(a) * (t.range ?? 450)), t.r, 0, "orange", live, true, 0.45);
        break;
      }
      case "beam": {
        // The Lance's beam: a thin flickering dashed line while it aims, a blazing bar while it sweeps.
        const reach = (t.range ?? 5200) * scale;
        const x0 = t.x * scale;
        const y0 = t.y * scale;
        const x1 = x0 + Math.cos(a) * reach;
        const y1 = y0 + Math.sin(a) * reach;
        ctx.lineCap = "round";
        if (t.mark === "fire") {
          for (const [width, alpha, tone] of [[t.r * 4, 0.18, colour("red")], [t.r * 2, 0.45, colour("red")], [t.r * 0.7, 0.95, "#ffffff"]] as const) {
            ctx.globalAlpha = alpha * (0.85 + 0.15 * Math.sin(frame * 1.7));
            ctx.strokeStyle = tone;
            ctx.lineWidth = Math.max(1, width * scale);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
        } else {
          ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(frame / 3));
          ctx.strokeStyle = colour("red");
          ctx.lineWidth = 2 * dpr;
          ctx.setLineDash([14 * dpr, 10 * dpr]);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.globalAlpha = 1;
        break;
      }
      case "foe:bolt":
        glow(RING12, t.x, t.y, t.r, 0, t.tone, 1, true, 0.6);
        break;
      case "power": {
        // A turning square, a ring, and what it is: R(apid), S(pread), B(ounce), or the shield's ring.
        const bob = Math.sin(frame / 10 + t.id) * 30;
        glow(SQUARE, t.x, t.y + bob, t.r * 0.8, frame * 0.03, t.tone, t.ghost ? fade : 1, true, 0.2);
        glow(RING12, t.x, t.y + bob, t.r * 1.2, 0, t.tone, (t.ghost ? fade : 1) * 0.5);
        ctx.globalAlpha = t.ghost ? fade : 1;
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${Math.round(11 * dpr)}px ${FONT}`;
        ctx.fillText({ rapid: "R", spread: "S", bounce: "B", shield: "◎" }[t.mark ?? ""] ?? "?", t.x * scale, (t.y + bob) * scale);
        ctx.textBaseline = "alphabetic";
        ctx.globalAlpha = 1;
        break;
      }
      case "foe:invader":
        // Sent by a rival in Overflow: an arrowhead, pointed the way it's coming.
        glow([[1, 0], [-0.8, 0.7], [-0.4, 0], [-0.8, -0.7]], t.x, t.y, t.r, a, t.tone, fade, true, 0.15);
        break;
      case "foe:well": {
        const pulse = 1 + 0.06 * Math.sin(frame / 6);
        // Motes drawn in, wheeling round as they fall: what it pulls, shown.
        if (!t.ghost && quality > 0 && !still()) {
          const reach = (t.range ?? 2400) * 0.8;
          ctx.fillStyle = colour(t.tone);
          for (let i = 0; i < (quality === 2 ? 28 : 12); i++) {
            const seed = (t.id * 97 + i * 131) % 360;
            const fall = ((frame * 1.3 + seed * 7) % 120) / 120;
            const d = reach * (1 - fall) + t.r;
            const ang = seed + fall * 4 + frame * 0.01;
            ctx.globalAlpha = 0.25 + 0.6 * fall;
            ctx.fillRect((t.x + Math.cos(ang) * d) * scale - dpr, (t.y + Math.sin(ang) * d) * scale - dpr, 2 * dpr, 2 * dpr);
          }
          ctx.globalAlpha = 1;
        }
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

  /** The arena's floor: deep blue at the middle, near black at the edges. Made once a size. */
  let floor: CanvasGradient | null = null;
  let floorFor = 0;
  function background(): CanvasGradient {
    if (!floor || floorFor !== canvas.width) {
      floor = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 0, canvas.width / 2, canvas.height / 2, canvas.width * 0.72);
      floor.addColorStop(0, "#0b1030");
      floor.addColorStop(0.6, "#060818");
      floor.addColorStop(1, "#020208");
      floorFor = canvas.width;
    }
    return floor;
  }

  /**
   * Bloom: what's been drawn, shrunk twice and laid back over itself brighter, so the lines glow
   * into the dark around them. Small canvases and the browser's own smoothing do the blur; only at
   * full quality.
   */
  const small = document.createElement("canvas");
  const smaller = document.createElement("canvas");
  function bloom() {
    if (quality < 2) return;
    const w = Math.max(1, Math.round(canvas.width / 4));
    const h = Math.max(1, Math.round(canvas.height / 4));
    if (small.width !== w) {
      small.width = w;
      small.height = h;
      smaller.width = Math.max(1, Math.round(w / 2));
      smaller.height = Math.max(1, Math.round(h / 2));
    }
    const s1 = small.getContext("2d")!;
    const s2 = smaller.getContext("2d")!;
    s1.globalCompositeOperation = "copy";
    s1.drawImage(canvas, 0, 0, w, h);
    s2.globalCompositeOperation = "copy";
    s2.drawImage(small, 0, 0, smaller.width, smaller.height);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.55;
    ctx.drawImage(smaller, 0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 0.35;
    ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  /** Overflow: everyone else's arena, small, along the top: their ship, what's after them, and their score. */
  function drawRivals(whole: ArcadeView, frame: number) {
    const others = Array.from({ length: ARENAS }, (_, a) => a).filter((a) => a !== mine());
    const size = Math.min(canvas.width * 0.24, (canvas.width - 8 * dpr * (others.length + 1)) / others.length);
    const k = size / FW;
    others.forEach((arena, i) => {
      const left = 8 * dpr + i * (size + 8 * dpr);
      const top = 8 * dpr;
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(4, 5, 13, 0.85)";
      ctx.fillRect(left, top, size, size);
      const pilot = whole.pilots[arena];
      const out = pilot && !pilot.playing;
      ctx.strokeStyle = out ? "rgba(255, 255, 255, 0.25)" : colour(["blue", "red", "green", "gold"][arena % 4]);
      ctx.lineWidth = 2 * dpr;
      ctx.strokeRect(left, top, size, size);
      ctx.globalCompositeOperation = "lighter";
      for (const t of whole.things) {
        if (arenaAt(t.x) !== arena) continue;
        const x = left + (t.x - arena * STRIDE) * k;
        const y = top + t.y * k;
        ctx.fillStyle = colour(t.kind === "shard" ? "gold" : t.tone);
        const r = t.kind === "ship" ? 3.5 * dpr : t.kind === "shot" ? 0.8 * dpr : t.kind === "foe:well" ? 4 * dpr : 1.8 * dpr;
        ctx.globalAlpha = t.ghost ? 0.4 : 1;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.textAlign = "left";
      ctx.font = `700 ${Math.round(9 * dpr)}px ${FONT}`;
      ctx.fillStyle = out ? "rgba(255, 255, 255, 0.5)" : "#ffffff";
      ctx.fillText(out ? says("Out") : `${pilot?.score.toLocaleString("en-GB") ?? ""}`, left + 4 * dpr, top + size - 4 * dpr);
      void frame;
    });
  }

  function drawPads() {
    const now = pads();
    if (now.move || now.aim) touched = true;
    const box = canvas.getBoundingClientRect();
    const at = (x: number, y: number): [number, number] => [(x - box.left) * dpr, (y - box.top) * dpr];
    for (const [pad, tone] of [[now.move, "#7fb3ff"], [now.aim, "#ff8fb1"]] as const) {
      if (!pad) continue;
      const [cx, cy] = at(pad.x, pad.y);
      const [nx, ny] = at(pad.nowX, pad.nowY);
      // Faint, so what's under a thumb still shows round it.
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = tone;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, 56 * dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = tone;
      const dx = nx - cx;
      const dy = ny - cy;
      const far = Math.hypot(dx, dy);
      const k = far > 56 * dpr ? (56 * dpr) / far : 1;
      ctx.beginPath();
      ctx.arc(cx + dx * k, cy + dy * k, 16 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function hearOne(e: ArcadeEvent, quiet: boolean, me?: number) {
    const loud = !quiet;
    const pan = panOf(e.x, FW);
    const mine = e.seat === me;
    switch (e.kind) {
      case "shoot":
        if (loud && mine) shapestormSound.shoot();
        break;
      case "boom":
        burst(e.x, e.y, 22, e.tone);
        cores.push({ x: e.x, y: e.y, r: 320, life: 9, of: 9, colour: colour(e.tone) });
        ripples.push({ x: e.x, y: e.y, power: 60, age: 0 });
        // Points float up from what's brought down: quietly, the big ones a little louder.
        if (e.text && e.seat === me) words.push({ x: e.x, y: e.y, text: e.text, life: (e.amount ?? 0) >= 2000 ? 34 : 22, colour: colour(e.tone) });
        if (loud) shapestormSound.boom(mine ? 1 : 0.6, pan);
        break;
      case "big-boom":
        burst(e.x, e.y, 120, e.tone, 110);
        cores.push({ x: e.x, y: e.y, r: 1100, life: 18, of: 18, colour: colour(e.tone) });
        rings.push({ x: e.x, y: e.y, r: 200, grow: 90, life: 30, colour: colour(e.tone) });
        ripples.push({ x: e.x, y: e.y, power: 260, age: 0 });
        shake = Math.max(shake, 10);
        if (e.text) words.push({ x: e.x, y: e.y, text: e.text, life: 60, colour: "#ffffff" });
        if (loud) shapestormSound.wellGone(false, pan);
        if (mine) shapestormBuzz.wellGone();
        break;
      case "ship":
        // A ship changed at the start: a flash round it and its name.
        rings.push({ x: e.x, y: e.y, r: 150, grow: 40, life: 16, colour: "#ffffff" });
        if (mine && e.text) words.push({ x: e.x, y: e.y - 300, text: e.text, life: 50, colour: "#ffffff" });
        break;
      case "gate":
        // A gate gone off: a wave out to the edge of its blast.
        rings.push({ x: e.x, y: e.y, r: 200, grow: 75, life: 18, colour: colour("yellow") });
        rings.push({ x: e.x, y: e.y, r: 100, grow: 55, life: 22, colour: "#ffffff" });
        cores.push({ x: e.x, y: e.y, r: 900, life: 12, of: 12, colour: colour("yellow") });
        burst(e.x, e.y, 40, "yellow", 90);
        ripples.push({ x: e.x, y: e.y, power: 200 + 20 * (e.amount ?? 0), age: 0 });
        shake = Math.max(shake, Math.min(12, 3 + (e.amount ?? 0)));
        if (e.text && mine) words.push({ x: e.x, y: e.y - 200, text: e.text, life: 40, colour: "#ffffff" });
        if (loud) shapestormSound.gate(e.amount ?? 0, pan);
        if (mine && (e.amount ?? 0) >= 6) shapestormBuzz.wellGone();
        break;
      case "hit":
        burst(e.x, e.y, 4, e.tone, 30);
        if (loud) shapestormSound.hit(pan);
        break;
      case "shard":
        if (e.seat === me) multPop = { value: e.amount ?? 1, life: 30 };
        if (loud && mine) shapestormSound.shard(e.amount ?? 1);
        break;
      case "swallow":
        if (loud) shapestormSound.swallow(pan);
        break;
      case "burst":
        burst(e.x, e.y, 160, "red", 130);
        cores.push({ x: e.x, y: e.y, r: 1300, life: 20, of: 20, colour: colour("red") });
        ripples.push({ x: e.x, y: e.y, power: 320, age: 0 });
        shake = Math.max(shake, 14);
        if (loud) shapestormSound.wellGone(true, pan);
        shapestormBuzz.wellGone();
        break;
      case "down":
        burst(e.x, e.y, 200, e.tone, 140);
        cores.push({ x: e.x, y: e.y, r: 1500, life: 24, of: 24, colour: colour(e.tone) });
        rings.push({ x: e.x, y: e.y, r: 100, grow: 140, life: 35, colour: colour(e.tone) });
        ripples.push({ x: e.x, y: e.y, power: 380, age: 0 });
        shake = Math.max(shake, 18);
        flash = Math.max(flash, 0.35);
        if (mine) {
          if (loud) shapestormSound.down();
          shapestormBuzz.down();
          music?.drop();
        } else if (loud) shapestormSound.boom(1.4, pan);
        break;
      case "bomb":
        rings.push({ x: e.x, y: e.y, r: 200, grow: 260, life: 30, colour: "#ffffff" });
        ripples.push({ x: e.x, y: e.y, power: 500, age: 0 });
        flash = Math.max(flash, 0.5);
        shake = Math.max(shake, 12);
        if (loud) shapestormSound.bomb();
        if (mine) shapestormBuzz.bomb();
        break;
      case "level":
        if (loud) shapestormSound.level();
        break;
      case "extend":
      case "bomb-up":
        if (e.text && e.seat === me) words.push({ x: e.x, y: e.y - 300, text: says(e.text), life: 70, colour: "#ffd54f" });
        if (mine) {
          if (loud) shapestormSound.extra();
          shapestormBuzz.extra();
        }
        break;
      case "rescued":
        rings.push({ x: e.x, y: e.y, r: 100, grow: 70, life: 25, colour: colour(e.tone) });
        burst(e.x, e.y, 60, e.tone, 80);
        if (e.text) words.push({ x: e.x, y: e.y - 300, text: says(e.text), life: 60, colour: colour(e.tone) });
        if (loud) shapestormSound.rescued();
        if (mine) shapestormBuzz.rescued();
        break;
      case "back":
        rings.push({ x: e.x, y: e.y, r: 600, grow: -18, life: 30, colour: "#ffffff" });
        if (loud && mine) shapestormSound.back();
        break;
      case "clang":
        burst(e.x, e.y, 3, "white", 25);
        if (loud) shapestormSound.clang(pan);
        break;
      case "boss":
        rings.push({ x: e.x, y: e.y, r: 2400, grow: -70, life: 30, colour: colour("red") });
        ripples.push({ x: e.x, y: e.y, power: 300, age: 0 });
        shake = Math.max(shake, 10);
        if (loud) shapestormSound.bossIn();
        shapestormBuzz.wellGone();
        music?.drop();
        break;
      case "boss-split":
        burst(e.x, e.y, 80, "red", 120);
        burst(e.x, e.y, 40, "orange", 80);
        rings.push({ x: e.x, y: e.y, r: 200, grow: 90, life: 22, colour: colour("orange") });
        ripples.push({ x: e.x, y: e.y, power: 300, age: 0 });
        shake = Math.max(shake, 12);
        if (e.text && e.seat === me) words.push({ x: e.x, y: e.y, text: e.text, life: 40, colour: "#ffffff" });
        if (loud) shapestormSound.wellGone(false, pan);
        shapestormBuzz.bomb();
        break;
      case "beam-aim":
        if (loud) shapestormSound.beamAim(pan);
        break;
      case "beam":
        shake = Math.max(shake, 6);
        flash = Math.max(flash, 0.12);
        if (loud) shapestormSound.beam(pan);
        shapestormBuzz.incoming();
        break;
      case "boss-down":
        burst(e.x, e.y, 300, "red", 160);
        burst(e.x, e.y, 150, "yellow", 110);
        cores.push({ x: e.x, y: e.y, r: 2400, life: 30, of: 30, colour: colour("yellow") });
        rings.push({ x: e.x, y: e.y, r: 300, grow: 160, life: 40, colour: "#ffffff" });
        ripples.push({ x: e.x, y: e.y, power: 600, age: 0 });
        shake = Math.max(shake, 22);
        flash = Math.max(flash, 0.4);
        if (e.text) words.push({ x: e.x, y: e.y, text: e.text, life: 80, colour: "#ffffff" });
        if (loud) shapestormSound.bossDown();
        shapestormBuzz.down();
        break;
      case "volley":
        if (loud) shapestormSound.volley(pan);
        break;
      case "power-in":
        rings.push({ x: e.x, y: e.y, r: 700, grow: -20, life: 25, colour: "#ffffff" });
        if (loud) shapestormSound.powerIn(pan);
        break;
      case "power":
        rings.push({ x: e.x, y: e.y, r: 200, grow: 80, life: 20, colour: "#ffffff" });
        if (mine) {
          if (e.text) words.push({ x: e.x, y: e.y - 300, text: says(e.text), life: 60, colour: "#ffffff" });
          if (loud) shapestormSound.power();
          shapestormBuzz.extra();
        }
        break;
      case "power-out":
        if (loud && mine) shapestormSound.powerOut();
        break;
      case "won":
        if (loud && mine) shapestormSound.won();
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
      narrow = w < 520;
    },
    hear(events, quiet) {
      // Whose these are: this device's seat (at a table it isn't always the first).
      const seat = me();
      for (const e of events) {
        // A new level is everyone's.
        const here = e.kind === "level" ? e : inMine(e);
        if (here) hearOne(here, quiet, seat);
        // Overflow: a pack sent your way is shouted; one you sent is told.
        if (ARENAS > 1 && e.kind === "incoming" && e.seat === mine()) {
          incoming = 60;
          if (!quiet) shapestormSound.incoming();
          shapestormBuzz.incoming();
        }
        if (ARENAS > 1 && e.kind === "sent" && e.seat === mine() && !quiet) shapestormSound.sent();
        if (ARENAS > 1 && e.kind === "sent" && e.seat === mine()) words.push({ x: FW / 2, y: FH * 0.2, text: says(e.text ?? "Sent!"), life: 50, colour: "#ffb347" });
      }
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
      for (const c of cores) c.life--;
      cores = cores.filter((c) => c.life > 0);
      words = words.filter((w) => w.life > 0).slice(-30);
      for (const r of ripples) r.age++;
      ripples = ripples.filter((r) => r.age < 40).slice(-24);
      shake *= 0.85;
      flash *= 0.88;
      if (incoming > 0) incoming--;
      if (multPop.life > 0) multPop.life--;
    },
    draw(whole: ArcadeView, frame: number, _pointer?: ArcadePointer) {
      // Your arena, as if it were the only one; the others are drawn small at the end.
      const view: ArcadeView = ARENAS === 1 ? whole : { ...whole, things: whole.things.flatMap((t) => inMine(t) ?? []) };
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = background();
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const jolt = still() ? 0 : shake;
      if (jolt > 0.5) ctx.translate((Math.random() - 0.5) * jolt * dpr, (Math.random() - 0.5) * jolt * dpr);
      ctx.globalCompositeOperation = "lighter";
      drawGrid(view);
      quality = frames.frame(performance.now());
      // The music follows the game: the level, and how close the danger is to you.
      const ship = view.things.find((t) => t.kind === "ship" && t.seat === me());
      let near = 0;
      if (ship)
        for (const t of view.things) {
          if (!t.kind.startsWith("foe:") || t.ghost) continue;
          const d = Math.hypot(t.x - ship.x, t.y - ship.y);
          if (d < 1800) near += t.kind === "foe:well" ? 4 : 1;
          // Something about to land on you: the faintest tick on a phone.
          if (d < t.r + ship.r + 120) shapestormBuzz.close();
        }
      music?.set({ level: Number(/Level (\d+)/.exec(view.stage ?? "")?.[1] ?? 1), heat: Math.min(1, near / 14), playing: !view.over });
      // Where each ship has been, and a spark or two from behind it while it moves.
      for (const t of view.things) {
        if (t.kind !== "ship") continue;
        const trail = trails.get(t.id) ?? [];
        const last = trail[trail.length - 1];
        if (!last || Math.hypot(last[0] - t.x, last[1] - t.y) > 30) {
          trail.push([t.x, t.y]);
          if (trail.length > 10) trail.shift();
          if (last && !still() && quality > 0 && sparks.length < sparkCap()) {
            const away = Math.atan2(last[1] - t.y, last[0] - t.x) + (Math.random() - 0.5) * 0.6;
            sparks.push({ x: t.x, y: t.y, vx: Math.cos(away) * 30, vy: Math.sin(away) * 30, life: 12, colour: colour(t.tone) });
          }
        } else if (trail.length > 1) trail.shift();
        trails.set(t.id, trail);
      }
      // Shards and shapes under the shots and the ships.
      const order = (t: ArcadeThing) => (t.kind === "wreck" || t.kind === "shard" ? 0 : t.kind.startsWith("foe:") ? 1 : t.kind === "shot" ? 2 : 3);
      // Your own paint job, on your ship and your shots.
      rainbowHue = (frame * 3) % 360;
      const mine = paint();
      const things = mine ? view.things.map((t) => (t.seat === me() && (t.kind === "ship" || t.kind === "shot") ? { ...t, tone: mine } : t)) : view.things;
      for (const t of [...things].sort((a, b) => order(a) - order(b))) drawThing(t, frame);
      // Sparks as streaks along the way they fly: brighter and longer while they're quick.
      ctx.lineCap = "round";
      for (const p of sparks) {
        ctx.globalAlpha = Math.min(1, p.life / 25);
        ctx.strokeStyle = p.colour;
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.moveTo(p.x * scale, p.y * scale);
        ctx.lineTo((p.x - p.vx * 2.2) * scale, (p.y - p.vy * 2.2) * scale);
        ctx.stroke();
      }
      // The hot middle of what's just gone off.
      for (const c of cores) {
        const g = ctx.createRadialGradient(c.x * scale, c.y * scale, 0, c.x * scale, c.y * scale, c.r * scale);
        g.addColorStop(0, `rgba(255, 255, 255, ${0.45 * (c.life / c.of)})`);
        g.addColorStop(0.4, c.colour + Math.round(0x80 * (c.life / c.of)).toString(16).padStart(2, "0"));
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x * scale, c.y * scale, c.r * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      bloom();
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
      ctx.font = `700 ${Math.round(10 * dpr)}px ${FONT}`;
      for (const w of words) {
        ctx.globalAlpha = Math.min(0.85, w.life / 16);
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
      // The arena's corners darker, so what's in the middle stands out.
      const v = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.width * 0.35, canvas.width / 2, canvas.height / 2, canvas.width * 0.75);
      v.addColorStop(0, "rgba(0, 0, 0, 0)");
      v.addColorStop(1, "rgba(0, 0, 0, 0.45)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Your multiplier, popping as it goes up.
      if (multPop.life > 0) {
        const grow = 1 + (multPop.life / 30) * 0.5;
        ctx.globalAlpha = Math.min(1, multPop.life / 10);
        ctx.textAlign = "right";
        ctx.font = `800 ${Math.round(20 * grow * dpr)}px ${FONT}`;
        ctx.fillStyle = "#ffd54f";
        // Out from under the right thumb on a touch screen: the top corner.
        ctx.fillText(`×${multPop.value}`, canvas.width - 10 * dpr, touched ? 28 * dpr * grow : canvas.height - 12 * dpr);
        ctx.globalAlpha = 1;
      }
      if (ARENAS > 1) drawRivals(whole, frame);
      if (incoming > 0) {
        ctx.globalAlpha = Math.min(1, incoming / 20) * (0.6 + 0.4 * Math.sin(frame / 3));
        ctx.textAlign = "center";
        ctx.font = `800 ${Math.round(22 * dpr)}px ${FONT}`;
        ctx.fillStyle = "#ffb347";
        ctx.fillText(says("Incoming!"), canvas.width / 2, canvas.height * 0.82);
        ctx.globalAlpha = 1;
      }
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
      trails.clear();
      cores = [];
      multPop = { value: 1, life: 0 };
      sparks = [];
      rings = [];
      words = [];
      ripples = [];
      shake = 0;
      flash = 0;
    },
  };
}
