// Drawing Bryce's Lunch Break on a 2D canvas: the painting, the props, everyone in it far to near
// with shadows and haze, what a shot throws about, the weather, and the light the lighting pass
// (light-gl.ts) puts on top. Without WebGL the same lights are laid on here instead.
import { ATLAS, type Who } from "./atlas";
import { actorBox, KINDS, propBox, toUnits, W, type Bits, type Ev, type Game } from "./game";
import type { Level } from "./levels";

export interface Art { pano: HTMLImageElement; sheets: Record<Who, HTMLImageElement> }

/** What the camera shows: the painting point at the middle of the screen, and pixels per painting unit. */
export interface View { cx: number; cy: number; scale: number; w: number; h: number }

export interface ScreenLight { x: number; y: number; r: number; color: readonly [number, number, number]; power: number }

interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; kind: Bits; size: number; spin: number; rot: number; color: string }
interface Popup { x: number; y: number; text: string; life: number; good: boolean }
interface Drop { x: number; y: number; toY: number; t: number }

const BIT_COLORS: Record<Bits, string[]> = {
  fur: ["#6b5a4a", "#8a7a6a", "#4a3d33"],
  feathers: ["#f4f4f0", "#d8dbe0", "#9aa3ad"],
  ceramic: ["#c8321e", "#2f6b3a", "#e9dcc4", "#d79a2b", "#7a4a2a"],
  ooze: ["#9bd13a", "#6fa52a", "#c6f05c"],
  glass: ["#cfe9ff", "#9cc8e8", "#ffffff"],
  spark: ["#fff2a0", "#ffd35c", "#ff9a3c"],
  dust: ["#b89f7c", "#9c8566", "#d2bfa0"],
  glitter: ["#ffffff", "#bfe8ff", "#ffe9a8", "#ffc2f0"],
  slice: ["#f0b13c", "#c8321e", "#ffd770"],
};

export class Painter {
  private bits: Bit[] = [];
  private popups: Popup[] = [];
  private drops: Drop[] = [];
  private tracer: { x: number; y: number; life: number } | null = null;
  private shake = 0;
  private scratch = document.createElement("canvas");
  private sctx = this.scratch.getContext("2d")!;
  private rain: { x: number; y: number; l: number }[] = [];
  private motes: { x: number; y: number; z: number }[] = [];
  private rand = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  private dNear: number;
  private dFar: number;
  /** How far into the distance something is, 0 at the nearest ground and 1 at the furthest. */
  private far(d: number) { return Math.max(0, Math.min(1, Math.log(d / this.dNear) / Math.log(this.dFar / this.dNear))); }
  /** Lights drawn here when there's no lighting pass. */
  flat = false;
  muzzle = 0;
  private rim: string;

  constructor(private art: Art, private level: Level) {
    const ds = level.ground.map((g) => g[1]);
    this.dNear = Math.min(...ds); this.dFar = Math.max(this.dNear * 1.5, ...ds);
    this.rim = { stockroom: "rgba(255,236,200,0.55)", porch: "rgba(255,240,200,0.5)", yard: "rgba(255,200,240,0.5)", holler: "rgba(240,250,245,0.45)", bridge: "rgba(255,180,120,0.4)" }[level.id] ?? "rgba(255,255,255,0.4)";
    for (let i = 0; i < 260; i++) this.rain.push({ x: this.rand(), y: this.rand(), l: 0.5 + this.rand() });
    for (let i = 0; i < 90; i++) this.motes.push({ x: this.rand() * W, y: this.rand() * 1000, z: 0.3 + this.rand() * 0.7 });
  }

  /** The game's events, turned into things to see. */
  take(events: Ev[]) {
    for (const e of events) {
      if (e.t === "impact") this.burst(e.x, e.y, e.bits, e.hit ? 18 : 9, e.d);
      if (e.t === "score") this.popups.push({ x: e.x, y: e.y, text: `${e.points > 0 ? "+" : ""}${e.points}  ${e.label}`, life: 1.6, good: e.points > 0 });
      if (e.t === "steal") this.popups.push({ x: e.x, y: e.y - 50, text: "A bite gone!", life: 1.8, good: false });
      if (e.t === "shot") { this.tracer = { x: e.x, y: e.y, life: 0.12 }; this.shake = 1; this.muzzle = 1; }
      if (e.t === "glitter") this.burst(e.x, e.y, "glitter", 70, 15);
      if (e.t === "drop") this.drops.push({ x: e.x, y: e.y, toY: e.to.y, t: 0 });
    }
  }

  private burst(x: number, y: number, kind: Bits, n: number, d: number) {
    const k = Math.max(0.25, Math.min(3, this.level.focal / Math.max(1, d) / 150));
    const colors = BIT_COLORS[kind];
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2, sp = (40 + this.rand() * 160) * k;
      const up = kind === "glitter" ? 0.4 : kind === "feathers" ? 0.2 : 1;
      this.bits.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 90 * k * up, life: 0, max: 0.6 + this.rand() * (kind === "feathers" || kind === "glitter" ? 1.6 : 0.7), kind, size: (kind === "spark" ? 2 : 3 + this.rand() * 4) * k, spin: (this.rand() - 0.5) * 12, rot: this.rand() * 6, color: colors[i % colors.length]! });
    }
  }

  /** Fit the painting to the screen: its full height, or its width on a very wide one. */
  static base(w: number, h: number) { return Math.max(h / 1000, w / W); }

  private toScreen(v: View, x: number, y: number) { return { x: (x - v.cx) * v.scale + v.w / 2, y: (y - v.cy) * v.scale + v.h / 2 }; }

  draw(ctx: CanvasRenderingContext2D, g: Game, v: View, dt: number, time: number) {
    const L = this.level;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, v.w, v.h);
    this.shake = Math.max(0, this.shake - dt * 6);
    const sx = (this.rand() - 0.5) * this.shake * 6, sy = (this.rand() - 0.5) * this.shake * 6;
    ctx.translate(v.w / 2 + sx, v.h / 2 + sy);
    ctx.scale(v.scale, v.scale);
    ctx.translate(-v.cx, -v.cy);
    ctx.imageSmoothingQuality = "high";

    // The painting.
    ctx.drawImage(this.art.pano, 0, 0, W, 1000);

    // Weather behind everyone: the fog in the holler drifts in bands.
    if (L.weather === "fog") {
      for (let i = 0; i < 5; i++) {
        const y = 430 + i * 55, x = ((time * (8 + i * 3) + i * 600) % (W + 1200)) - 600;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, 520);
        gr.addColorStop(0, "rgba(220,230,228,0.28)"); gr.addColorStop(1, "rgba(220,230,228,0)");
        ctx.fillStyle = gr; ctx.fillRect(x - 520, y - 160, 1040, 320);
      }
    }

    // Props: the hanging lamp on its wire, the pot, the food.
    for (const p of g.props) {
      if (p.gone && p.prop.shot?.kind !== "ball") continue;
      if (p.gone) continue;
      const b = propBox(L, p);
      if (p.prop.wire) {
        const w = toUnits(L, p.prop.wire);
        ctx.strokeStyle = "rgba(20,18,16,0.9)"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.lineTo(b.x + b.w / 2, b.y + p.fall); ctx.stroke();
      }
      if (p.prop.look === "ball") continue; // the ball is in the painting; its glints are the lights
      this.sprite(ctx, b.who, b.frame, b.x, b.y, b.w, b.h, false, 1, 0);
    }

    // Everyone, far to near, with a shadow under the ones on the ground.
    const order = [...g.actors].sort((a, b) => b.d - a.d);
    for (const a of order) {
      const k = KINDS[a.kind];
      const box = actorBox(L, a, time);
      const haze = L.grade.haze * this.far(a.d) * 0.8;
      let alpha = a.alpha;
      if (a.kind === "moth") alpha *= this.lit(g, a.x, a.y);
      if (!k.fly && a.state !== "stole") {
        ctx.fillStyle = `rgba(0,0,0,${0.28 * alpha})`;
        ctx.beginPath(); ctx.ellipse(a.x, a.y, box.w * 0.36, box.w * 0.08 + 1, 0, 0, Math.PI * 2); ctx.fill();
      }
      this.sprite(ctx, box.who, box.frame, box.x, box.y, box.w, box.h, box.flip, alpha, haze);
    }

    // The lamp falling.
    for (const d of this.drops) d.t += dt;
    this.drops = this.drops.filter((d) => d.t < 1);

    // Bits flying.
    for (const b of this.bits) {
      b.life += dt;
      b.vy += (b.kind === "feathers" ? 60 : b.kind === "glitter" ? 40 : 420) * dt;
      b.vx *= b.kind === "feathers" ? 0.96 : 0.99;
      b.x += (b.vx + g.wind() * 6) * dt; b.y += b.vy * dt; b.rot += b.spin * dt;
      const fade = 1 - b.life / b.max;
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = b.color;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot);
      if (b.kind === "ceramic" || b.kind === "glass") { ctx.beginPath(); ctx.moveTo(-b.size, -b.size * 0.6); ctx.lineTo(b.size, -b.size * 0.2); ctx.lineTo(0, b.size); ctx.closePath(); ctx.fill(); }
      else if (b.kind === "spark") { ctx.fillRect(-b.size * 3, -b.size * 0.4, b.size * 6, b.size * 0.8); }
      else if (b.kind === "feathers") { ctx.beginPath(); ctx.ellipse(0, 0, b.size * 1.6, b.size * 0.5, 0, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(0, 0, b.size * (b.kind === "dust" ? 1.5 + b.life * 3 : 1), 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    this.bits = this.bits.filter((b) => b.life < b.max);

    // The weather in front.
    if (L.weather === "steam") {
      const f = toUnits(L, L.food);
      for (let i = 0; i < 6; i++) {
        const t = (time * 0.6 + i / 6) % 1;
        ctx.fillStyle = `rgba(255,255,255,${0.18 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(f.x + Math.sin(time * 2 + i) * 6 + g.wind() * t * 20, f.y - 25 - t * 70, 6 + t * 14, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (L.weather === "dust" || L.weather === "fog") {
      for (const m of this.motes) {
        m.x += (g.wind() * 14 * m.z + 4) * dt; m.y += Math.sin(time + m.x) * 4 * dt;
        if (m.x > W) m.x -= W; if (m.x < 0) m.x += W;
        ctx.fillStyle = L.weather === "dust" ? `rgba(255,236,190,${0.35 * m.z})` : `rgba(240,248,245,${0.25 * m.z})`;
        ctx.fillRect(m.x, m.y, 2 * m.z + 0.5, 2 * m.z + 0.5);
      }
    }

    // Score popups.
    for (const p of this.popups) {
      p.life -= dt;
      const up = (1.6 - p.life) * 40;
      ctx.globalAlpha = Math.min(1, p.life * 2);
      const size = 22 / Math.sqrt(v.scale);
      ctx.font = `800 ${size}px "Rockwell", "Roboto Slab", Georgia, serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = size / 5; ctx.strokeStyle = "rgba(0,0,0,0.75)";
      ctx.strokeText(p.text, p.x, p.y - up);
      ctx.fillStyle = p.good ? "#ffd35c" : "#ff6b5a";
      ctx.fillText(p.text, p.x, p.y - up);
    }
    ctx.globalAlpha = 1;
    this.popups = this.popups.filter((p) => p.life > 0);

    // The bullet's streak.
    if (this.tracer) {
      this.tracer.life -= dt;
      const from = { x: v.cx + (Math.min(v.w, 900) * 0.15) / v.scale, y: v.cy + (v.h * 0.6) / v.scale };
      ctx.strokeStyle = `rgba(255,240,200,${Math.max(0, this.tracer.life * 6)})`;
      ctx.lineWidth = 2 / v.scale;
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(this.tracer.x, this.tracer.y); ctx.stroke();
      if (this.tracer.life <= 0) this.tracer = null;
    }

    // The bullet cam's bullet.
    if (g.cam) {
      const k = Math.min(1, g.cam.age / (g.cam.dur * 0.8));
      const bx = g.cam.x + (1 - k) * 220, by = g.cam.y - (1 - k) * 40;
      ctx.fillStyle = "#e9c46a";
      ctx.beginPath(); ctx.ellipse(bx, by, 6 / Math.max(1, v.scale / 4), 2 / Math.max(1, v.scale / 4), 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 1.5 / v.scale;
      for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.arc(bx + i * 18, by + i * 3, 4 + i * 2, -1, 1); ctx.stroke(); }
    }

    ctx.restore();

    // Rain and lightning, on the screen itself.
    if (L.weather === "rain") {
      ctx.strokeStyle = "rgba(190,205,235,0.35)"; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const r of this.rain) {
        r.y += dt * (1.6 + r.l); r.x += dt * g.wind() * 0.02;
        if (r.y > 1) { r.y -= 1; r.x = this.rand(); }
        if (r.x > 1) r.x -= 1; if (r.x < 0) r.x += 1;
        const x = r.x * v.w, y = r.y * v.h;
        ctx.moveTo(x, y); ctx.lineTo(x + g.wind() * 2, y + 14 * r.l);
      }
      ctx.stroke();
    }
    if (g.flash > 0) { ctx.fillStyle = `rgba(210,220,255,${g.flash * 0.55})`; ctx.fillRect(0, 0, v.w, v.h); }
    this.muzzle = Math.max(0, this.muzzle - dt * 9);

    if (this.flat) this.flatLights(ctx, this.lights(g, v, time), v);
  }

  /** How well lit a spot is: lightning, or a lamp near it. For seeing the moth. */
  lit(g: Game, x: number, y: number): number {
    let best = 0.2 + g.flash * 0.8;
    for (const l of this.level.lights) {
      const p = toUnits(this.level, l.at);
      const r = l.radius * 1000 * 1.4;
      best = Math.max(best, l.power * Math.max(0, 1 - Math.hypot(p.x - x, p.y - y) / r) * 1.4);
    }
    return Math.min(1, best);
  }

  /** The lights on the screen now: the level's, the mirror ball's spots, the rifle's flash. */
  lights(g: Game, v: View, time: number): ScreenLight[] {
    const out: ScreenLight[] = [];
    for (const l of this.level.lights) {
      if (l.at[0] === 0.518 && g.ballBroken) continue;
      const p = toUnits(this.level, l.at);
      const s = this.toScreen(v, p.x, p.y);
      const flick = l.flicker ? 1 - l.flicker * (0.5 + 0.5 * Math.sin(time * 23 + p.x) * Math.sin(time * 7.1)) : 1;
      out.push({ x: s.x / v.w, y: s.y / v.h, r: (l.radius * 1000 * v.scale) / v.h, color: l.color, power: l.power * flick });
    }
    if (this.level.id === "yard" && !g.ballBroken) {
      for (let i = 0; i < 6; i++) {
        const a = time * 0.7 + (i * Math.PI) / 3;
        const p = { x: 0.518 * W + Math.cos(a) * (260 + i * 30), y: 650 + Math.sin(a * 1.3) * 90 };
        const s = this.toScreen(v, p.x, p.y);
        const c: readonly [number, number, number] = [[1, 0.6, 0.9], [0.6, 0.85, 1], [1, 0.95, 0.6]][i % 3] as unknown as readonly [number, number, number];
        out.push({ x: s.x / v.w, y: s.y / v.h, r: (40 * v.scale) / v.h, color: c, power: 0.55 });
      }
    }
    if (this.muzzle > 0) out.push({ x: 0.55, y: 1.05, r: 0.7, color: [1, 0.85, 0.55], power: this.muzzle * 0.9 });
    return out;
  }

  private flatLights(ctx: CanvasRenderingContext2D, lights: ScreenLight[], v: View) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of lights) {
      const x = l.x * v.w, y = l.y * v.h, r = Math.max(4, l.r * v.h);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      const [cr, cg, cb] = l.color.map((c) => Math.round(c * 255));
      gr.addColorStop(0, `rgba(${cr},${cg},${cb},${0.45 * l.power})`); gr.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
    const vg = ctx.createRadialGradient(v.w / 2, v.h / 2, Math.min(v.w, v.h) * 0.35, v.w / 2, v.h / 2, Math.max(v.w, v.h) * 0.75);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, `rgba(0,0,0,${this.level.grade.vignette * 0.8})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, v.w, v.h);
  }

  /** One frame of a sheet, flipped if it faces left, hazed toward the distance colour. */
  private sprite(ctx: CanvasRenderingContext2D, who: Who, f: readonly number[], x: number, y: number, w: number, h: number, flip: boolean, alpha: number, haze: number) {
    const img = this.art.sheets[who];
    if (!img || alpha <= 0.01) return;
    const [fx, fy, fw, fh] = f as [number, number, number, number];
    ctx.globalAlpha = Math.min(1, alpha);
    // A thin rim of light, so a grey rat still stands off a grey floor.
    ctx.shadowColor = this.rim;
    ctx.shadowBlur = 5;
    if (haze > 0.04) {
      // Hazed: drawn on a scratch canvas, tinted there, then put down.
      const sw = Math.max(1, Math.ceil(fw)), sh = Math.max(1, Math.ceil(fh));
      if (this.scratch.width < sw || this.scratch.height < sh) { this.scratch.width = Math.max(this.scratch.width, sw); this.scratch.height = Math.max(this.scratch.height, sh); }
      const s = this.sctx;
      s.globalCompositeOperation = "source-over";
      s.clearRect(0, 0, sw, sh);
      s.drawImage(img, fx, fy, fw, fh, 0, 0, fw, fh);
      s.globalCompositeOperation = "source-atop";
      s.globalAlpha = Math.min(0.85, haze);
      s.fillStyle = this.level.grade.hazeColor;
      s.fillRect(0, 0, sw, sh);
      s.globalAlpha = 1;
      this.drawFlipped(ctx, this.scratch, 0, 0, fw, fh, x, y, w, h, flip);
    } else this.drawFlipped(ctx, img, fx, fy, fw, fh, x, y, w, h, flip);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
  }

  private drawFlipped(ctx: CanvasRenderingContext2D, img: CanvasImageSource, fx: number, fy: number, fw: number, fh: number, x: number, y: number, w: number, h: number, flip: boolean) {
    if (!flip) { ctx.drawImage(img, fx, fy, fw, fh, x, y, w, h); return; }
    ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(img, fx, fy, fw, fh, 0, 0, w, h); ctx.restore();
  }
}

/** The atlas pictures' solid pixels, for hitting exactly what's drawn. */
export function makeMask(sheets: Record<Who, HTMLImageElement>) {
  const alpha = new Map<Who, { w: number; h: number; a: Uint8ClampedArray }>();
  for (const who of Object.keys(ATLAS) as Who[]) {
    const img = sheets[who];
    if (!img) continue;
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(img, 0, 0);
    try { alpha.set(who, { w: c.width, h: c.height, a: x.getImageData(0, 0, c.width, c.height).data }); } catch { /* left to the outline */ }
  }
  return (who: Who, fx: number, fy: number) => {
    const m = alpha.get(who);
    if (!m) return true;
    // A little forgiving: any solid pixel in a 5 by 5 square.
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const px = Math.round(fx) + dx, py = Math.round(fy) + dy;
      if (px < 0 || py < 0 || px >= m.w || py >= m.h) continue;
      if (m.a[(py * m.w + px) * 4 + 3]! > 60) return true;
    }
    return false;
  };
}
