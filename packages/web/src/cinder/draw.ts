// Cinderkeep on a canvas. The world is measured in the tile sheet's own pixels (a tile is 16) and
// drawn a whole number of times bigger, so the pixels stay square. With the art packs in place
// (art.ts) their pictures are used; without them, or for any one that is missing, a stand-in is
// drawn here from plain shapes.
import { BACKDROPS, ENEMY_ANIMS, ENEMY_FACES, ENEMY_LOOK, enemyAnim, FIGURE_SCALE, frameAt, HERO_ANIMS, SMALL, type Anim, type Art, type HeroAnim, type Sprite } from "./art";
import { EMPTY, T } from "./level";
import { enemyStats, type Enemy, type Fx, type Player, type Sim } from "./sim";

// The Unity project's camera showed four units top to bottom: sixteen tiles.
const VIEW_H = 256;
const CHUNK = 32;
const INK = "#0d0b16";
const COLORS = { grunt: "#8a9a4a", shield: "#6d86a8", brute: "#a5483f", leaper: "#8d5fc0", archer: "#d98a3a", keeper: "#7a1f2b", wisp: "#ffd27a", spitter: "#5fae6a", captain: "#c9a24a" } as const;

interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; pull: number }
interface Float { x: number; y: number; text: string; life: number; color: string }

const hash = (a: number, b: number) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

export class Painter {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private art: Art;
  private scale = 3;
  private viewW = 400;
  private camX = 0;
  private camY = 0;
  private heroY = 0;
  private shake = 0;
  private sparks: Spark[] = [];
  private floats: Float[] = [];
  private banner = { text: "", life: 0 };
  private flash = 0;
  private chunks = new Map<number, HTMLCanvasElement>();
  private light: HTMLCanvasElement;
  private first = true;

  constructor(canvas: HTMLCanvasElement, art: Art) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.art = art;
    this.light = document.createElement("canvas");
  }

  setArt(art: Art) { this.art = art; this.chunks.clear(); }

  /** Where the middle of the picture is in the world, and how wide the picture is: sounds are placed by it. */
  get view() { return { centre: this.camX + this.viewW / 2, wide: this.viewW }; }

  /**
   * Fits the picture to a box of the page. It is as tall as the box (or as wide, if the box is
   * narrow), drawn at the next whole multiple of a pixel up and shrunk to fit by the page.
   */
  resize(width: number, height: number, ratio: number) {
    const fit = Math.max(0.5, Math.min((height * ratio) / VIEW_H, (width * ratio) / 300));
    this.scale = Math.max(1, Math.min(6, Math.ceil(fit - 0.05)));
    this.viewW = Math.max(300, Math.min(620, Math.floor((width * ratio) / fit)));
    this.canvas.width = this.viewW * this.scale;
    this.canvas.height = VIEW_H * this.scale;
    this.canvas.style.aspectRatio = `${this.viewW} / ${VIEW_H}`;
    this.light.width = this.viewW;
    this.light.height = VIEW_H;
  }

  // ---------- What just happened ----------

  react(fx: Fx[]) {
    for (const f of fx) {
      switch (f.type) {
        case "hit": this.burst(f.x, f.y, 8, "#fff3c4", 130); this.shake = Math.max(this.shake, 2 + (f.n ?? 1)); this.floats.push({ x: f.x, y: f.y - 8, text: String(f.n ?? 1), life: 0.6, color: "#fff3c4" }); break;
        case "slain": this.burst(f.x, f.y, 18, "#ffb347", 170); this.burst(f.x, f.y, 10, "#ffffff", 90); break;
        case "bossDown": this.burst(f.x, f.y, 60, "#ffb347", 260); this.burst(f.x, f.y, 40, "#ff5a4d", 200); this.shake = 10; this.flash = 0.5; this.say("THE KEEPER FALLS"); break;
        case "ouch": this.burst(f.x, f.y, 10, "#ff5a4d", 140); this.shake = Math.max(this.shake, 4); this.flash = Math.max(this.flash, 0.18); break;
        case "died": this.burst(f.x, f.y, 26, "#ff5a4d", 190); this.shake = 6; break;
        case "clang": case "parry": this.burst(f.x, f.y, f.type === "parry" ? 14 : 7, "#bfe6ff", 150); this.shake = Math.max(this.shake, 2); break;
        case "jump": case "land": case "roll": this.burst(f.x, f.y, 5, "#b9b2c9", 50, -20); break;
        case "jump2": this.burst(f.x, f.y, 10, "#d9f7ff", 80, 30); break;
        case "poof": this.burst(f.x, f.y, 14, "#cfc7e6", 90); break;
        case "slam": case "crash": this.burst(f.x, f.y, 22, "#c9b79a", 200, -60); this.shake = Math.max(this.shake, 7); break;
        case "warn": this.floats.push({ x: f.x, y: f.y - 6, text: "!", life: 0.5, color: "#ff5a4d" }); break;
        case "got-gem": this.burst(f.x, f.y, 6, "#7df0ff", 80); break;
        case "got-heart": this.burst(f.x, f.y, 8, "#ff6b81", 80); break;
        case "got-heartUp": this.burst(f.x, f.y, 24, "#ff6b81", 150); this.say("A HEART GAINED"); break;
        case "got-key": this.burst(f.x, f.y, 14, "#ffd75e", 110); this.say("A KEY"); break;
        case "got-feather": this.burst(f.x, f.y, 30, "#d9f7ff", 160); this.say("THE FEATHER"); break;
        case "got-blade": this.burst(f.x, f.y, 30, "#ff9a3d", 160); this.say("THE EMBER BLADE"); break;
        case "checkpoint": this.burst(f.x, f.y, 20, "#ffd27a", 110, 40); this.say("LANTERN LIT"); break;
        case "unlock": this.burst(f.x, f.y, 20, "#ffd75e", 130); this.say("UNLOCKED"); break;
        case "ambush": this.say("AMBUSH"); this.shake = 5; break;
        case "wave": if ((f.n ?? 1) > 1) this.say(`WAVE ${f.n}`); break;
        case "cleared": this.say("CLEARED"); break;
        case "bossStart": this.say("THE KEEPER"); this.shake = 6; break;
        case "roar": this.shake = 8; this.say("IT CALLS FOR HELP"); break;
        case "fell": this.flash = 0.25; break;
        case "respawn": this.first = true; break;
        case "splat": this.burst(f.x, f.y, 10, "#a8f0a0", 90); break;
        case "spent": this.burst(f.x, f.y + 30, 24, "#a8f0a0", 160, 60); this.say("JUMP POWER SPENT: IT BUILDS AGAIN"); break;
      }
    }
  }

  private say(text: string) { this.banner = { text, life: 2.2 }; }

  private burst(x: number, y: number, count: number, color: string, speed: number, lift = 0) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7), life = 0.25 + Math.random() * 0.45;
      this.sparks.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - lift, life, max: life, color, size: Math.random() < 0.3 ? 2 : 1, pull: 320 });
    }
    if (this.sparks.length > 600) this.sparks.splice(0, this.sparks.length - 600);
  }

  // ---------- A frame ----------

  draw(sim: Sim, time: number, dt: number, sign: string | null) {
    const { ctx, scale, viewW } = this, p = sim.player, level = sim.level;
    // The camera leads a little the way he faces, and does not look past the level's ends.
    const wantX = Math.max(0, Math.min(level.width * T - viewW, p.x + p.face * 28 - viewW / 2));
    const wantY = Math.max(0, Math.min(level.height * T - VIEW_H + 24, p.y - VIEW_H * 0.62));
    if (this.first) { this.camX = wantX; this.camY = wantY; this.heroY = p.y; this.first = false; }
    const ease = 1 - Math.exp(-dt * 7);
    this.camX += (wantX - this.camX) * ease;
    this.camY += (wantY - this.camY) * (1 - Math.exp(-dt * 5));
    // A step up a stair is a jump of a whole tile in the rules; the picture climbs it over a few frames.
    this.heroY = Math.abs(p.y - this.heroY) > T + 2 || !p.ground ? p.y : this.heroY + (p.y - this.heroY) * (1 - Math.exp(-dt * 30));
    this.shake = Math.max(0, this.shake - dt * 24);
    this.flash = Math.max(0, this.flash - dt);
    const sx = this.shake ? (Math.random() - 0.5) * this.shake : 0, sy = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const cx = Math.round((this.camX + sx) * scale) / scale, cy = Math.round((this.camY + sy) * scale) / scale;

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    this.backdrop(cx, cy, time);
    ctx.save();
    ctx.translate(-cx, -cy);
    const seen = (x: number, w = 40) => x > cx - w && x < cx + viewW + w;

    for (const torch of sim.torches) if (seen(torch.x)) this.torch(torch.x, torch.y, time);
    const c0 = Math.floor(cx / T / CHUNK), c1 = Math.floor((cx + viewW) / T / CHUNK);
    for (let c = c0; c <= c1; c++) if (c >= 0 && c * CHUNK < level.width) ctx.drawImage(this.chunk(sim, c), c * CHUNK * T, 0);
    // With the art, the scene's own chains are already in the picture of the level.
    if (!this.art.sheets.length) for (const ladder of sim.ladders) if (seen(ladder.x)) this.ladder(ladder.x, ladder.y, ladder.h);
    for (const spikes of sim.spikes) if (seen(spikes.x, spikes.w + 40)) this.spikes(spikes.x, spikes.y, spikes.w);
    for (const plat of sim.platforms) if (plat.state !== "gone" && seen(plat.x, 80)) this.platform(plat.x + (plat.state === "shaking" ? Math.sin(time * 70) * 1 : 0), plat.y, plat.w, plat.kind);
    for (const gate of sim.gates) if (gate.slide > 0.01 && seen(gate.col * T)) this.gate(gate.col * T, gate.top * T, (gate.bottom - gate.top + 1) * T, gate.slide, gate.door);
    for (const lantern of sim.lanterns) if (seen(lantern.x)) this.lantern(lantern.x, lantern.y, lantern.lit, time);
    if (seen(sim.exit.x)) this.exit(sim.exit.x, sim.exit.y, time, sim.exitOpen);
    for (const item of sim.pickups) if (seen(item.x)) this.pickup(item.what, item.x, item.y + (item.event >= 0 ? Math.sin(time * 3 + item.x) * 2 : 0), time);
    for (const enemy of sim.enemies) if (seen(enemy.x, 80)) this.enemy(enemy, time);
    this.hero(p, sim, time);
    for (const saw of sim.saws) if (seen(saw.x)) this.saw(saw.x, saw.y, time);
    for (const shock of sim.shocks) this.shock(shock.x, shock.y, time);
    for (const blob of sim.blobs) {
      ctx.fillStyle = "#3d7d4a"; ctx.beginPath(); ctx.arc(Math.round(blob.x), Math.round(blob.y), 4, 0, 7); ctx.fill();
      ctx.fillStyle = "#a8f0a0"; ctx.fillRect(Math.round(blob.x) - 2, Math.round(blob.y) - 2, 2, 2);
    }
    for (const arrow of sim.arrows) {
      const way = Math.sign(arrow.vx);
      ctx.fillStyle = "#e8dcc0"; ctx.fillRect(Math.round(arrow.x - (way > 0 ? 10 : 0)), Math.round(arrow.y), 10, 1);
      ctx.fillStyle = "#c7cedb"; ctx.fillRect(Math.round(arrow.x + (way > 0 ? 0 : -2)), Math.round(arrow.y) - 1, 2, 3);
    }

    for (const s of this.sparks) {
      s.life -= dt; s.vy += s.pull * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      ctx.globalAlpha = Math.max(0, s.life / s.max);
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
    ctx.globalAlpha = 1;
    ctx.restore();

    this.darkness(sim, cx, cy, time);

    ctx.save();
    ctx.translate(-cx, -cy);
    ctx.textAlign = "center";
    ctx.font = "700 9px ui-monospace, Menlo, Consolas, monospace";
    for (const f of this.floats) {
      f.life -= dt; f.y -= 26 * dt;
      ctx.globalAlpha = Math.min(1, f.life * 3);
      ctx.fillStyle = INK; ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    this.floats = this.floats.filter((f) => f.life > 0);
    ctx.globalAlpha = 1;
    ctx.restore();

    if (this.flash > 0) { ctx.fillStyle = `rgba(255,90,77,${Math.min(0.35, this.flash)})`; ctx.fillRect(0, 0, viewW, VIEW_H); }
    this.hud(sim, time, dt, sign);
  }

  // ---------- Behind everything ----------

  private backdrop(cx: number, cy: number, time: number) {
    const { ctx, viewW } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sky.addColorStop(0, "#15122a"); sky.addColorStop(0.6, "#231a38"); sky.addColorStop(1, "#120f1d");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, VIEW_H);
    const real = BACKDROPS.map((file) => this.art.get(file)).filter((s): s is Sprite => !!s);
    if (real.length) {
      real.forEach((layer, i) => {
        const k = VIEW_H / layer.image.height, w = layer.image.width * k, drift = (cx * (0.08 + i * 0.1)) % w;
        for (let x = -drift; x < viewW; x += w) ctx.drawImage(layer.image, Math.round(x), 0, Math.ceil(w), VIEW_H);
      });
      return;
    }
    // Stand-in: a moon, two ranges of far towers and a row of near columns, each sliding at its own speed.
    ctx.fillStyle = "#3b3157"; ctx.beginPath(); ctx.arc(viewW * 0.72 - cx * 0.01, 46, 22, 0, 7); ctx.fill();
    ctx.fillStyle = "#231a38"; ctx.beginPath(); ctx.arc(viewW * 0.72 - cx * 0.01 + 8, 41, 20, 0, 7); ctx.fill();
    const range = (speed: number, base: number, step: number, color: string, tall: number) => {
      ctx.fillStyle = color;
      const first = Math.floor((cx * speed) / step) - 1;
      for (let i = first; i < first + viewW / step + 3; i++) {
        const h = tall * (0.35 + hash(i, step) * 0.65), w = step * (0.45 + hash(i, 7) * 0.4), x = Math.round(i * step - cx * speed);
        ctx.fillRect(x, base - h - cy * speed * 0.4, w, VIEW_H);
        if (hash(i, 3) > 0.5) { ctx.fillRect(x - 2, base - h - cy * speed * 0.4 - 4, 4, 4); ctx.fillRect(x + w - 2, base - h - cy * speed * 0.4 - 4, 4, 4); }
      }
    };
    range(0.12, 190, 46, "#1c1730", 110);
    range(0.28, 220, 64, "#181326", 120);
    for (let i = Math.floor((cx * 0.5) / 96) - 1; i < Math.floor((cx * 0.5) / 96) + viewW / 96 + 2; i++) {
      const x = Math.round(i * 96 - cx * 0.5);
      ctx.fillStyle = "#130f1f";
      ctx.fillRect(x, -10, 12, VIEW_H + 20);
      ctx.fillRect(x - 3, 60 - cy * 0.2 + Math.sin(time * 0.3 + i) * 0, 18, 4);
    }
  }

  // ---------- The stone ----------

  /** The level is painted once, a strip of it at a time, and the strips are kept. */
  private chunk(sim: Sim, index: number): HTMLCanvasElement {
    const kept = this.chunks.get(index);
    if (kept) return kept;
    const { level } = sim, canvas = document.createElement("canvas");
    canvas.width = CHUNK * T; canvas.height = level.height * T;
    const ctx = canvas.getContext("2d")!, sheets = this.art.sheets, c0 = index * CHUNK;
    if (sheets.length) {
      // With the art: what is behind, then the props, then the stone, each tile from its place on its sheet.
      for (const cells of [level.back, level.decor, level.solid])
        for (let i = 0; i < cells.length; i += 3) {
          const c = cells[i]! - c0;
          if (c < 0 || c >= CHUNK) continue;
          const rect = level.rects[cells[i + 2]!]!, sheet = sheets[rect[0]!];
          if (sheet) ctx.drawImage(sheet, rect[1]!, sheet.height - rect[2]! - rect[4]!, rect[3]!, rect[4]!, c * T, cells[i + 1]! * T, T, T);
        }
      this.chunks.set(index, canvas);
      return canvas;
    }
    const stone = (c: number, r: number) => c < 0 || c >= level.width || (r >= 0 && r < level.height && level.tiles[r * level.width + c] === 1);
    for (let r = 0; r < level.height; r++)
      for (let c = c0; c < Math.min(level.width, c0 + CHUNK); c++) {
        if (level.tiles[r * level.width + c] !== 1) continue;
        const x = (c - c0) * T, y = r * T;
        // Stand-in stone: blocks of a few shades, a lit lip and moss where it is open above, shade where open below.
        const n = hash(c, r), open = !stone(c, r - 1);
        ctx.fillStyle = n < 0.33 ? "#393250" : n < 0.66 ? "#3f3759" : "#352e4a";
        ctx.fillRect(x, y, T, T);
        ctx.fillStyle = "#2a2440";
        ctx.fillRect(x, y + (r % 2 ? 7 : 15), T, 1);
        ctx.fillRect(x + ((c + r) % 2 ? 4 : 11), y + (r % 2 ? 0 : 8), 1, 8);
        if (n > 0.86) { ctx.fillStyle = "#4a4168"; ctx.fillRect(x + 3 + Math.floor(n * 40) % 8, y + 9, 2, 2); }
        if (open) {
          ctx.fillStyle = "#5d527c"; ctx.fillRect(x, y, T, 3);
          ctx.fillStyle = "#6f9a5a"; ctx.fillRect(x, y, T, 1);
          for (let i = 0; i < 4; i++) if (hash(c * 4 + i, r) > 0.45) ctx.fillRect(x + i * 4 + 1, y + 1, 2, 1 + Math.floor(hash(c, i) * 2));
        }
        if (!stone(c, r + 1)) { ctx.fillStyle = "#231d36"; ctx.fillRect(x, y + T - 3, T, 3); }
        if (!stone(c - 1, r)) { ctx.fillStyle = "#4a4168"; ctx.fillRect(x, y + (open ? 3 : 0), 1, T - (open ? 3 : 0)); }
        if (!stone(c + 1, r)) { ctx.fillStyle = "#231d36"; ctx.fillRect(x + T - 1, y + (open ? 3 : 0), 1, T - (open ? 3 : 0)); }
      }
    this.chunks.set(index, canvas);
    return canvas;
  }

  // ---------- The level's furniture ----------

  private small(a: Anim, x: number, y: number, time: number, anchor: "middle" | "bottom"): boolean {
    const sprite = this.art.get(frameAt(a, time) ?? "");
    if (!sprite) return false;
    const { image } = sprite;
    this.ctx.drawImage(image, Math.round(x - image.width / 2), Math.round(anchor === "bottom" ? y - image.height : y - image.height / 2));
    return true;
  }

  private torch(x: number, y: number, time: number) {
    const { ctx } = this;
    if (this.small(SMALL.torch, x, y, time + x, "bottom")) return;
    ctx.fillStyle = "#4b3a2a"; ctx.fillRect(x - 1, y - 12, 3, 12);
    ctx.fillStyle = "#2c2233"; ctx.fillRect(x - 3, y - 13, 7, 2);
    const f = Math.sin(time * 14 + x) * 1.2;
    ctx.fillStyle = "#ff7a2e"; ctx.fillRect(x - 2, y - 19 - f, 5, 6 + f);
    ctx.fillStyle = "#ffd27a"; ctx.fillRect(x - 1, y - 17 - f * 0.5, 3, 4);
  }

  private ladder(x: number, y: number, h: number) {
    const { ctx } = this;
    ctx.fillStyle = "#6b4d32"; ctx.fillRect(x - 6, y, 2, h); ctx.fillRect(x + 4, y, 2, h);
    ctx.fillStyle = "#8a6642";
    for (let r = y + 3; r < y + h; r += 5) ctx.fillRect(x - 5, r, 10, 1);
  }

  private spikes(x: number, y: number, w: number) {
    const { ctx } = this;
    for (let i = 0; i < w; i += 4) {
      ctx.fillStyle = "#9aa3b5"; ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + 2, y - 7); ctx.lineTo(x + i + 4, y); ctx.fill();
      ctx.fillStyle = "#e9eef7"; ctx.fillRect(x + i + 2, y - 7, 1, 2);
    }
  }

  private platform(x: number, y: number, w: number, kind: string) {
    const { ctx } = this;
    x = Math.round(x); y = Math.round(y);
    ctx.fillStyle = kind === "falling" ? "#7a5a3c" : kind === "moving" ? "#56607a" : "#5d527c";
    ctx.fillRect(x, y, w, 5);
    ctx.fillStyle = kind === "falling" ? "#a17a52" : kind === "moving" ? "#8a97b8" : "#7d70a3";
    ctx.fillRect(x, y, w, 1);
    ctx.fillStyle = INK; ctx.globalAlpha = 0.35; ctx.fillRect(x + 1, y + 5, w - 2, 1); ctx.globalAlpha = 1;
    if (kind === "falling") { ctx.fillStyle = "#4b3623"; for (let i = 5; i < w; i += 9) ctx.fillRect(x + i, y + 1, 1, 4); }
    if (kind === "moving") { ctx.fillStyle = "#ffd27a"; ctx.fillRect(x + 2, y + 2, 2, 2); ctx.fillRect(x + w - 4, y + 2, 2, 2); }
  }

  private gate(x: number, y: number, h: number, slide: number, door: boolean) {
    const { ctx } = this, shown = h * slide;
    // A gate drops from above; a door's leaf lifts away upward as it opens.
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, T, h); ctx.clip();
    const top = y - (h - shown);
    ctx.fillStyle = door ? "#6b4d32" : "#4d5670"; ctx.fillRect(x + 2, top, T - 4, h);
    ctx.fillStyle = door ? "#8a6642" : "#7884a6";
    for (let r = top + 4; r < top + h; r += 8) ctx.fillRect(x + 2, r, T - 4, 1);
    ctx.fillStyle = door ? "#ffd75e" : "#2c3247";
    if (door) ctx.fillRect(x + 6, top + h - 26, 4, 5); else { ctx.fillRect(x + 4, top, 2, h); ctx.fillRect(x + 10, top, 2, h); }
    ctx.restore();
  }

  private lantern(x: number, y: number, lit: boolean, time: number) {
    const { ctx } = this;
    ctx.fillStyle = "#3a3348"; ctx.fillRect(x - 1, y - 26, 2, 26); ctx.fillRect(x - 4, y - 2, 8, 2); ctx.fillRect(x - 1, y - 27, 7, 2);
    ctx.fillStyle = "#2a2438"; ctx.fillRect(x + 2, y - 25, 6, 9);
    if (lit && this.small(SMALL.light, x + 5, y - 20, time, "middle")) return;
    ctx.fillStyle = lit ? (Math.sin(time * 9) > 0 ? "#ffd27a" : "#ffbf5e") : "#4d4560";
    ctx.fillRect(x + 3, y - 23, 4, 6);
  }

  private exit(x: number, y: number, time: number, open: boolean) {
    const { ctx } = this;
    ctx.fillStyle = "#2a2438"; ctx.fillRect(x - 10, y - 34, 20, 34);
    if (!open) {
      // Sealed: a dark door with a bar across it.
      ctx.fillStyle = "#3a0d15"; ctx.fillRect(x - 7, y - 31, 14, 31);
      ctx.fillStyle = "#8f9bb3"; ctx.fillRect(x - 9, y - 18, 18, 3);
      ctx.fillStyle = "#5d527c"; ctx.fillRect(x - 12, y - 37, 24, 4);
      return;
    }
    const glow = ctx.createLinearGradient(0, y - 32, 0, y);
    glow.addColorStop(0, "#fff3c4"); glow.addColorStop(1, "#ffb347");
    ctx.fillStyle = glow; ctx.globalAlpha = 0.8 + Math.sin(time * 3) * 0.15; ctx.fillRect(x - 7, y - 31, 14, 31); ctx.globalAlpha = 1;
    ctx.fillStyle = "#5d527c"; ctx.fillRect(x - 12, y - 37, 24, 4);
  }

  private pickup(what: string, x: number, y: number, time: number) {
    const { ctx } = this;
    x = Math.round(x); y = Math.round(y);
    if (what === "gem") {
      if (this.small(SMALL.gem, x, y, time + x * 0.01, "middle")) return;
      const w = 1.5 + Math.abs(Math.sin(time * 4 + x)) * 2.5;
      ctx.fillStyle = "#7df0ff"; ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + w, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - w, y); ctx.fill();
      ctx.fillStyle = "#e6fdff"; ctx.fillRect(x - 1, y - 3, 1, 3);
    } else if (what === "heart" || what === "heartUp") {
      this.heart(x - 4, y - 4, true, what === "heartUp" ? "#ffd75e" : "#ff6b81");
      if (what === "heartUp") { ctx.strokeStyle = "#fff3c4"; ctx.lineWidth = 1; ctx.strokeRect(x - 7.5, y - 7.5, 15, 15); }
    } else if (what === "key") {
      ctx.fillStyle = "#ffd75e"; ctx.fillRect(x - 5, y - 3, 5, 6); ctx.fillRect(x, y - 1, 7, 2); ctx.fillRect(x + 4, y + 1, 1, 2); ctx.fillRect(x + 6, y + 1, 1, 3);
      ctx.fillStyle = INK; ctx.fillRect(x - 3, y - 1, 2, 2);
    } else if (what === "feather") {
      ctx.fillStyle = "#d9f7ff"; ctx.beginPath(); ctx.ellipse(x, y, 3, 8, 0.5, 0, 7); ctx.fill();
      ctx.fillStyle = "#8fd3e8"; ctx.fillRect(x - 3, y + 5, 1, 4); ctx.fillRect(x - 1, y - 4, 1, 8);
    } else if (what === "blade") {
      ctx.fillStyle = "#ff9a3d"; ctx.fillRect(x - 1, y - 9, 3, 13);
      ctx.fillStyle = "#fff3c4"; ctx.fillRect(x, y - 9, 1, 12);
      ctx.fillStyle = "#6b4d32"; ctx.fillRect(x - 4, y + 4, 9, 2); ctx.fillRect(x - 1, y + 6, 3, 4);
    }
  }

  private heart(x: number, y: number, full: boolean, color = "#ff6b81") {
    const { ctx } = this;
    ctx.fillStyle = full ? color : "#3a3348";
    ctx.fillRect(x + 1, y, 2, 1); ctx.fillRect(x + 5, y, 2, 1); ctx.fillRect(x, y + 1, 8, 3); ctx.fillRect(x + 1, y + 4, 6, 1); ctx.fillRect(x + 2, y + 5, 4, 1); ctx.fillRect(x + 3, y + 6, 2, 1);
    if (full) { ctx.fillStyle = "#ffffff"; ctx.globalAlpha = 0.7; ctx.fillRect(x + 1, y + 1, 1, 1); ctx.globalAlpha = 1; }
  }

  private saw(x: number, y: number, time: number) {
    const { ctx } = this;
    ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(time * 14);
    ctx.fillStyle = "#c7cedb";
    for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(6, -3); ctx.lineTo(11, 0); ctx.lineTo(6, 3); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill();
    ctx.fillStyle = "#6c7689"; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
    ctx.fillStyle = "#2c3247"; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  private shock(x: number, y: number, time: number) {
    const { ctx } = this;
    const h = 11 + Math.sin(time * 40) * 2;
    ctx.fillStyle = "#ffb347"; ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x, y - h); ctx.lineTo(x + 7, y); ctx.fill();
    ctx.fillStyle = "#fff3c4"; ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.lineTo(x, y - h * 0.6); ctx.lineTo(x + 3, y); ctx.fill();
  }

  // ---------- Figures ----------

  /**
   * Draws a pack's frame with the figure's feet at x, y. Every frame of a figure is one size with
   * the figure in the middle, as Unity placed it; its feet are where its standing frame's solid
   * pixels end.
   */
  private figure(file: string | undefined, standing: string | undefined, x: number, y: number, scale: number, face: number, white: boolean, tint?: string): boolean {
    const sprite = this.art.get(file ?? ""), base = this.art.get(standing ?? "") ?? sprite;
    if (!sprite || !base) return false;
    const { ctx } = this, same = sprite.image.height === base.image.height;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(face * scale, scale);
    if (white) ctx.filter = "brightness(3)";
    else if (tint) ctx.filter = tint;
    ctx.drawImage(sprite.image, -sprite.image.width / 2, -(same ? base.bottom : sprite.bottom));
    ctx.restore();
    return true;
  }

  private hero(p: Player, sim: Sim, time: number) {
    const { ctx } = this, y = p.state === "dead" || !p.ground ? p.y : this.heroY;
    if (p.safe > 0 && p.state !== "dead" && Math.floor(time * 20) % 2 === 0 && p.state !== "hurt") return;
    const name: HeroAnim = p.state === "attack" ? (`attack${p.combo}` as HeroAnim) : p.state;
    if (this.figure(frameAt(HERO_ANIMS[name], p.t), HERO_ANIMS.idle.files[0], p.x, y, FIGURE_SCALE, p.face, p.state === "hurt" && p.t < 0.08)) return;
    // The stand-in: a small knight in a teal tunic, with a red scarf, a shield and a sword.
    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(y));
    ctx.scale(p.face * 0.9, 0.9);
    const run = p.state === "run" ? Math.sin(p.t * 22) : 0, bob = p.state === "idle" ? Math.round(Math.sin(time * 3)) : 0;
    const blade = sim.progress.blade ? "#ff9a3d" : "#dfe6f2";
    if (p.state === "roll") {
      ctx.translate(0, -9); ctx.rotate(p.t * 26);
      ctx.fillStyle = "#3fb8a6"; ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill();
      ctx.fillStyle = "#e23d4e"; ctx.fillRect(-9, -2, 8, 3);
      ctx.fillStyle = "#f0c9a0"; ctx.fillRect(2, -6, 5, 5);
      ctx.restore();
      return;
    }
    if (p.state === "dead") { ctx.translate(0, -5); ctx.rotate(Math.min(1.5, p.t * 5)); ctx.translate(0, 14); }
    if (p.state === "hurt") ctx.rotate(-0.25);
    const climb = p.state === "climb" ? Math.sin(p.t * 14) * 3 : 0;
    // scarf, trailing behind
    ctx.fillStyle = "#e23d4e";
    for (let i = 0; i < 4; i++) ctx.fillRect(-6 - i * 3 - Math.abs(run) * 2, -29 + bob + Math.round(Math.sin(time * 9 + i) * 1.5) + (p.ground ? 0 : -i), 3, 3);
    // legs
    ctx.fillStyle = "#2d2a44";
    if (p.ground || p.state === "climb") { ctx.fillRect(-4 + run * 3, -11, 4, 11 + (p.state === "climb" ? climb : 0)); ctx.fillRect(1 - run * 3, -11, 4, 11 - (p.state === "climb" ? climb : 0)); }
    else { ctx.fillRect(-5, -11, 4, 8); ctx.fillRect(1, -12, 4, 7); }
    // body, belt, head, helm
    ctx.fillStyle = "#3fb8a6"; ctx.fillRect(-6, -27 + bob, 12, 17);
    ctx.fillStyle = "#2a8f81"; ctx.fillRect(-6, -14 + bob, 12, 2);
    ctx.fillStyle = "#ffd75e"; ctx.fillRect(-1, -14 + bob, 2, 2);
    ctx.fillStyle = "#f0c9a0"; ctx.fillRect(-4, -36 + bob, 9, 9);
    ctx.fillStyle = "#8f9bb3"; ctx.fillRect(-5, -39 + bob, 11, 5); ctx.fillRect(4, -35 + bob, 2, 3);
    ctx.fillStyle = INK; ctx.fillRect(2, -32 + bob, 2, 2);
    // shield
    if (p.state === "block") { ctx.fillStyle = "#6d86a8"; ctx.fillRect(6, -32, 5, 22); ctx.fillStyle = "#bfe6ff"; ctx.fillRect(6, -32, 1, 22); ctx.fillStyle = "#ffd75e"; ctx.fillRect(8, -23, 2, 4); }
    else { ctx.fillStyle = "#56698a"; ctx.fillRect(-9, -26 + bob, 4, 12); }
    // sword
    const attack = p.state === "attack" || p.state === "airAttack";
    if (attack) {
      const length = p.state === "attack" ? [0.28, 0.28, 0.42][p.combo]! : 0.3, k = Math.min(1, p.t / length);
      const from = p.combo === 1 ? 1.1 : -2.0, to = p.combo === 1 ? -1.6 : 1.2, angle = from + (to - from) * Math.min(1, k * 1.8);
      const reach = sim.progress.blade ? 30 : 24;
      if (k > 0.15 && k < 0.75) {
        ctx.strokeStyle = blade; ctx.globalAlpha = 0.55 * (1 - k); ctx.lineWidth = p.combo === 2 ? 5 : 3;
        ctx.beginPath(); ctx.arc(2, -22, reach - 3, Math.min(from, angle), Math.max(from, angle)); ctx.stroke(); ctx.globalAlpha = 1;
      }
      ctx.save(); ctx.translate(3, -22); ctx.rotate(angle);
      ctx.fillStyle = blade; ctx.fillRect(4, -1, reach - 6, 2);
      ctx.fillStyle = "#6b4d32"; ctx.fillRect(0, -1, 4, 2); ctx.fillRect(3, -3, 1, 6);
      ctx.restore();
      ctx.fillStyle = "#f0c9a0"; ctx.fillRect(2, -24, 3, 3);
    } else if (p.state === "climb") {
      ctx.fillStyle = "#f0c9a0"; ctx.fillRect(-7, -33 - climb, 3, 3); ctx.fillRect(5, -33 + climb, 3, 3);
    } else {
      ctx.fillStyle = blade; ctx.fillRect(7, -30 + bob - run, 2, 14);
      ctx.fillStyle = "#6b4d32"; ctx.fillRect(5, -16 + bob - run, 6, 2);
      ctx.fillStyle = "#f0c9a0"; ctx.fillRect(6, -15 + bob - run, 3, 3);
    }
    ctx.restore();
  }

  private enemy(e: Enemy, time: number) {
    const { ctx } = this, stats = enemyStats(e.kind), white = e.flash > 0;
    const dying = e.state === "dead" ? Math.max(0, 1 - e.t / 0.6) : 1;
    ctx.globalAlpha = dying;
    const anims = ENEMY_ANIMS[e.kind], name = enemyAnim(e.state, e.kind);
    const local = name === "walk" || name === "idle" ? time + e.id : e.state === "strike" ? e.t + stats.windup : e.t;
    const drawn = this.figure(frameAt(anims[name], local), anims.idle.files[0], e.x, e.y, FIGURE_SCALE * (ENEMY_LOOK[e.kind]?.scale ?? 1), e.face * ENEMY_FACES[e.kind], white, ENEMY_LOOK[e.kind]?.tint);
    if (!drawn) this.standIn(e, time, white);
    ctx.globalAlpha = 1;
    // What it is about to do is told the same way whatever it is drawn with: a mark over its head while it winds up.
    if (e.state === "windup") {
      const tell = e.move === "charge" ? "#ffb347" : e.move === "leap" || e.kind === "leaper" ? "#8fd3ff" : "#ff5a4d";
      const k = Math.min(1, e.t / stats.windup);
      ctx.fillStyle = tell; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 30);
      ctx.fillRect(e.x - 1, e.y - e.h - 14, 3, 7); ctx.fillRect(e.x - 1, e.y - e.h - 5, 3, 2);
      ctx.globalAlpha = 0.25 + k * 0.3;
      if (e.move !== "leap" && e.kind !== "leaper" && e.move !== "charge") ctx.fillRect(e.face > 0 ? e.x : e.x - stats.reach, e.y - 2, stats.reach, 2);
      ctx.globalAlpha = 1;
    }
    if (e.state === "stunned") for (let i = 0; i < 3; i++) { ctx.fillStyle = "#ffd75e"; ctx.fillRect(e.x + Math.cos(time * 8 + i * 2.1) * 9, e.y - e.h - 6 + Math.sin(time * 8 + i * 2.1) * 2, 2, 2); }
    if (e.kind !== "keeper" && e.hp < e.maxHp && e.state !== "dead") { ctx.fillStyle = INK; ctx.fillRect(e.x - 8, e.y - e.h - 6, 16, 3); ctx.fillStyle = "#ff6b81"; ctx.fillRect(e.x - 7, e.y - e.h - 5, Math.max(0, 14 * e.hp / e.maxHp), 1); }
  }

  private standIn(e: Enemy, time: number, white: boolean) {
    if (e.kind === "wisp") {
      // A light with a tail, the same with or without the art: the pack has no picture for it.
      const { ctx } = this, x = Math.round(e.x), y = Math.round(e.y - 5), pulse = 1 + Math.sin(time * 9 + e.id) * 0.25;
      ctx.fillStyle = white ? "#ffffff" : "#ff9a3d"; ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.arc(x, y, 7 * pulse, 0, 7); ctx.fill(); ctx.globalAlpha /= 0.35;
      ctx.fillStyle = white ? "#ffffff" : "#ffd27a"; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff8e0"; ctx.fillRect(x - 1, y - 1, 2, 2);
      for (let i = 1; i <= 3; i++) { ctx.fillStyle = "#ff9a3d"; ctx.fillRect(Math.round(x - e.vx * 0.05 * i), Math.round(y - e.vy * 0.05 * i + Math.sin(time * 12 + i) * 1.5), 2, 2); }
      return;
    }
    const { ctx } = this, stats = enemyStats(e.kind), color = white ? "#ffffff" : COLORS[e.kind], dark = white ? "#ffffff" : INK;
    const walk = e.state === "patrol" || e.state === "chase" || e.state === "charge" ? Math.sin(time * (e.state === "charge" ? 26 : 12) + e.id) : 0;
    const wind = e.state === "windup" ? Math.min(1, e.t / stats.windup) : 0, w = e.w + 4, h = e.h;
    ctx.save();
    ctx.translate(Math.round(e.x), Math.round(e.y));
    ctx.scale(e.face, 1);
    if (e.state === "dead") { ctx.rotate(Math.min(1.4, e.t * 6)); }
    if (e.state === "hurt") ctx.rotate(-0.2);
    if (e.state === "charge") ctx.rotate(0.22);
    const squash = e.state === "windup" && (e.kind === "leaper" || e.move === "leap") ? wind * 5 : 0;
    // legs
    ctx.fillStyle = dark; ctx.fillRect(-w / 2 + 2 + walk * 2, -h * 0.28, w * 0.3, h * 0.28); ctx.fillRect(w / 2 - 2 - w * 0.3 - walk * 2, -h * 0.28, w * 0.3, h * 0.28);
    // body, with a belt, and a head a little narrower than its shoulders
    const neck = -h * 0.72 + squash;
    ctx.fillStyle = color; ctx.fillRect(-w / 2, neck, w, h * 0.48 - squash); ctx.fillRect(-w / 2 + 2, -h + squash, w - 3, h * 0.3);
    ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.fillRect(-w / 2, -h * 0.4, w, 3); ctx.fillRect(-w / 2, neck, w, 1); ctx.fillRect(-w / 2, neck, 3, h * 0.3);
    ctx.fillStyle = "rgba(255,255,255,0.2)"; ctx.fillRect(-w / 2 + 2, -h + squash, w - 3, 2);
    // eyes, looking where it faces
    ctx.fillStyle = e.kind === "keeper" ? "#ffb347" : "#fff3c4"; ctx.fillRect(w / 2 - 7, -h + 7 + squash, 3, 3); ctx.fillRect(w / 2 - 12, -h + 7 + squash, 3, 3);
    ctx.fillStyle = dark; ctx.fillRect(w / 2 - 6, -h + 8 + squash, 1, 2);
    if (e.kind === "keeper") {
      ctx.fillStyle = white ? "#ffffff" : "#e8dcc0"; ctx.beginPath(); ctx.moveTo(-w / 2 + 2, -h); ctx.lineTo(-w / 2 - 4, -h - 12); ctx.lineTo(-w / 2 + 8, -h); ctx.fill();
      ctx.beginPath(); ctx.moveTo(w / 2 - 2, -h); ctx.lineTo(w / 2 + 4, -h - 12); ctx.lineTo(w / 2 - 8, -h); ctx.fill();
      ctx.fillStyle = white ? "#ffffff" : "#3a0d15"; ctx.fillRect(-w / 2 - 5, -h + 10, 5, h * 0.62);
    }
    if (e.kind === "brute") { ctx.fillStyle = dark; ctx.fillRect(-w / 2, -h - 3, w, 4); }
    if (e.kind === "leaper") { ctx.fillStyle = color; ctx.fillRect(-w / 2 + 1, -h - 5 + squash, 3, 6); ctx.fillRect(w / 2 - 4, -h - 5 + squash, 3, 6); }
    if (e.kind === "archer") { ctx.strokeStyle = white ? "#ffffff" : "#8a6642"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(w / 2 + 2, -h * 0.55, 9, -1.2, 1.2); ctx.stroke(); }
    if (e.kind === "shield" && (e.state === "patrol" || e.state === "chase" || e.state === "recover" && false)) { ctx.fillStyle = "#c7cedb"; ctx.fillRect(w / 2 - 1, -h + 6, 5, h * 0.62); ctx.fillStyle = "#6c7689"; ctx.fillRect(w / 2 + 1, -h + 14, 2, 6); }
    // its weapon: raised while winding up, swept through on the strike
    if (e.kind !== "leaper" && e.state !== "dead") {
      const angle = e.state === "windup" && e.move !== "charge" ? -1.2 - wind * 1.2 : e.state === "strike" ? -1.6 + Math.min(1, e.t / Math.max(0.05, stats.strike)) * 2.6 : 0.5;
      ctx.save(); ctx.translate(w / 2 - 3, -h * 0.55); ctx.rotate(angle);
      ctx.fillStyle = white ? "#ffffff" : e.kind === "brute" || e.kind === "keeper" ? "#5a4a3a" : "#c7cedb";
      ctx.fillRect(0, -1, stats.reach * 0.62, e.kind === "brute" || e.kind === "keeper" ? 3 : 2);
      if (e.kind === "brute" || e.kind === "keeper") { ctx.fillStyle = white ? "#ffffff" : "#8f9bb3"; ctx.fillRect(stats.reach * 0.62 - 6, -5, 8, 11); }
      ctx.restore();
      if (e.state === "strike") { ctx.strokeStyle = "#fff3c4"; ctx.globalAlpha *= 0.5; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w / 2 - 3, -h * 0.55, stats.reach * 0.6, -1.4, 1); ctx.stroke(); }
    }
    ctx.restore();
  }

  // ---------- Light ----------

  /** The keep is dark; torches, lanterns, the way out and the hero each cut a pool of light in it. */
  private darkness(sim: Sim, cx: number, cy: number, time: number) {
    const { viewW } = this, l = this.light.getContext("2d")!;
    l.globalCompositeOperation = "source-over";
    l.clearRect(0, 0, viewW, VIEW_H);
    l.fillStyle = "rgba(9,7,18,0.5)";
    l.fillRect(0, 0, viewW, VIEW_H);
    l.globalCompositeOperation = "destination-out";
    const pool = (x: number, y: number, r: number, strength = 1) => {
      const px = x - cx, py = y - cy;
      if (px < -r || px > viewW + r || py < -r || py > VIEW_H + r) return;
      const g = l.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(1, "rgba(0,0,0,0)");
      l.fillStyle = g; l.fillRect(px - r, py - r, r * 2, r * 2);
    };
    const p = sim.player;
    pool(p.x, p.y - 20, 92, 0.95);
    for (const t of sim.torches) pool(t.x, t.y - 14, 62 + Math.sin(time * 11 + t.x) * 3, 0.9);
    for (const lantern of sim.lanterns) if (lantern.lit) pool(lantern.x + 4, lantern.y - 20, 70, 0.95);
    if (sim.exitOpen) pool(sim.exit.x, sim.exit.y - 16, 80);
    for (const item of sim.pickups) pool(item.x, item.y, item.what === "gem" ? 16 : 34, 0.7);
    for (const shock of sim.shocks) pool(shock.x, shock.y - 6, 30, 0.8);
    for (const e of sim.enemies) if (e.kind === "keeper") pool(e.x, e.y - 30, 70, 0.5); else if (e.kind === "wisp" && e.state !== "dead") pool(e.x, e.y - 5, 34, 0.85);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(this.light, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    // and a warm wash over each flame
    this.ctx.globalCompositeOperation = "lighter";
    for (const t of sim.torches) {
      const px = t.x - cx, py = t.y - 16 - cy;
      if (px < -50 || px > viewW + 50) continue;
      const g = this.ctx.createRadialGradient(px, py, 0, px, py, 44);
      g.addColorStop(0, "rgba(255,150,60,0.22)"); g.addColorStop(1, "rgba(255,150,60,0)");
      this.ctx.fillStyle = g; this.ctx.fillRect(px - 44, py - 44, 88, 88);
    }
    this.ctx.globalCompositeOperation = "source-over";
  }

  // ---------- Over everything ----------

  private hud(sim: Sim, time: number, dt: number, sign: string | null) {
    const { ctx, viewW } = this, { progress, player } = sim;
    for (let i = 0; i < progress.maxHp; i++) this.heart(6 + i * 10, 6, i < player.hp);
    ctx.font = "700 8px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    this.pickup("gem", 10, 22, 0.4);
    this.text(String(progress.gems), 17, 25, "#e6fdff");
    let x = 40;
    for (let i = 0; i < progress.keys; i++, x += 16) this.pickup("key", x, 22, 0);
    if (progress.feather) { ctx.save(); ctx.translate(x, 22); ctx.scale(0.7, 0.7); this.pickup("feather", 0, 0, 0); ctx.restore(); x += 12; }
    if (progress.blade) { ctx.save(); ctx.translate(x, 23); ctx.scale(0.7, 0.7); this.pickup("blade", 0, 0, 0); ctx.restore(); }
    // What his legs have come to, in the numbers the Unity project used.
    ctx.textAlign = "left";
    this.text(`JUMP ${progress.jumpForce.toFixed(2)}`, 6, 37, "#a8f0a0");
    this.text(`SPEED ${progress.speed.toFixed(2)}`, 62, 37, "#8fd3ff");
    const total = Math.floor(progress.time);
    ctx.textAlign = "right";
    this.text(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`, viewW - 6, 54, "#b9b2c9");
    const keeper = sim.keeper;
    if (keeper) {
      const w = Math.min(220, viewW - 60), bx = (viewW - w) / 2;
      ctx.fillStyle = INK; ctx.fillRect(bx - 1, VIEW_H - 15, w + 2, 7);
      ctx.fillStyle = "#3a0d15"; ctx.fillRect(bx, VIEW_H - 14, w, 5);
      ctx.fillStyle = keeper.hp <= keeper.maxHp / 2 ? "#ff5a4d" : "#d9364a"; ctx.fillRect(bx, VIEW_H - 14, (w * keeper.hp) / keeper.maxHp, 5);
      ctx.textAlign = "center"; this.text("THE KEEPER", viewW / 2, VIEW_H - 18, "#fff3c4");
    }
    if (this.banner.life > 0) {
      this.banner.life -= dt;
      const a = Math.min(1, this.banner.life * 2, (2.2 - this.banner.life) * 6);
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = "rgba(9,7,18,0.6)"; ctx.fillRect(0, 54, viewW, 22);
      ctx.font = "700 12px ui-monospace, Menlo, Consolas, monospace"; ctx.textAlign = "center";
      this.text(this.banner.text, viewW / 2, 69, "#fff3c4");
      ctx.globalAlpha = 1;
    }
    if (sign && !keeper) {
      ctx.font = "600 8px ui-monospace, Menlo, Consolas, monospace"; ctx.textAlign = "center";
      const lines = wrap(ctx, sign, Math.min(viewW - 40, 300)), h = lines.length * 10 + 8, top = VIEW_H - h - 8;
      ctx.fillStyle = "rgba(9,7,18,0.78)"; ctx.fillRect((viewW - 316) / 2 > 12 ? (viewW - 316) / 2 : 12, top, Math.min(316, viewW - 24), h);
      lines.forEach((line, i) => this.text(line, viewW / 2, top + 12 + i * 10, "#f3ecdc"));
    }
    void time;
  }

  private text(text: string, x: number, y: number, color: string) {
    const { ctx } = this;
    ctx.fillStyle = INK; ctx.fillText(text, x + 1, y + 1);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
