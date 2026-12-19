// The rules of Bryce's Lunch Break, apart from any drawing: who comes out where, how they move,
// where a bullet goes, what it hits and what that scores. Stepped at a fixed sixty a second and
// seeded, so the same inputs give the same game (the tests play it with a bot). The painting is
// 1000 units tall and W wide; distances are in metres; a metre at distance d is focal / d units.
import { ATLAS, type Frame, type Who } from "./atlas";
import { NORMAL, type Difficulty } from "./difficulty";
import type { Kind, Lane, Level, Prop, Pt } from "./levels";

export const DT = 1 / 60;
/** The painting's width in its own units (the panoramas are 2240 by 960). */
export const W = 2333;
/** The bullet's speed, metres a second, and how strongly the wind moves it. */
export const MUZZLE = 850;
const GRAVITY = 9.8;
/** Wind drift in metres is the wind times the time of flight squared times this. */
const WIND_PULL = 1.2;
/** How far the crosshair wanders, in painting units, steady and when out of breath. */
const SWAY = 6;
const HIP = 18;

export interface Input { aim: { x: number; y: number }; scoped: boolean; breath: boolean; fire: boolean }
export const NO_INPUT: Input = { aim: { x: W / 2, y: 500 }, scoped: false, breath: false, fire: false };

interface KindDef {
  who: Who; h: number; hp: number; points: number; speed: number;
  move: string; hit: string; down: string; idle?: string;
  fly?: boolean; hostile: boolean; thief?: boolean; never?: boolean;
  /** What a hit throws about, and the sound of it. */
  bits: Bits; sound: string;
}
export type Bits = "fur" | "feathers" | "ceramic" | "ooze" | "glass" | "spark" | "dust" | "glitter" | "slice";

export const KINDS: Record<Kind, KindDef> = {
  scurrier: { who: "scurrier", h: 0.3, hp: 1, points: 100, speed: 0.8, move: "run", hit: "hit", down: "down", hostile: true, bits: "fur", sound: "rat-squeak-1" },
  noodle: { who: "noodle", h: 0.3, hp: 1, points: 150, speed: 0.45, move: "run", hit: "hit", down: "down", hostile: true, bits: "fur", sound: "rat-squeak-2" },
  hardhat: { who: "hardhat", h: 0.33, hp: 2, points: 250, speed: 0.5, move: "run", hit: "hit", down: "down", hostile: true, bits: "fur", sound: "rat-squeak-2" },
  pizzarat: { who: "pizzarat", h: 0.45, hp: 1, points: 200, speed: 0.6, move: "run", hit: "hit", down: "down", hostile: true, bits: "slice", sound: "rat-squeak-1" },
  boss: { who: "boss", h: 0.55, hp: 4, points: 1500, speed: 0.55, move: "run", hit: "hit", down: "down", idle: "hide", hostile: true, bits: "fur", sound: "rat-squeak-2" },
  zombie: { who: "zombie", h: 0.42, hp: 2, points: 250, speed: 0.4, move: "run", hit: "hit", down: "down", hostile: true, bits: "ooze", sound: "rat-squeak-2" },
  pigeon: { who: "birds", h: 0.45, hp: 1, points: 80, speed: 0.5, move: "strut", hit: "hit", down: "hit", hostile: true, bits: "feathers", sound: "birds-squawk" },
  gull: { who: "birds", h: 0.4, hp: 1, points: 120, speed: 7, move: "gull", hit: "hit", down: "hit", fly: true, hostile: true, bits: "feathers", sound: "birds-squawk" },
  crow: { who: "crow", h: 0.5, hp: 1, points: 150, speed: 9, move: "fly", hit: "fly", down: "fly", fly: true, hostile: true, bits: "feathers", sound: "birds-squawk" },
  raccoon: { who: "raccoon", h: 0.7, hp: 1, points: 200, speed: 0.9, move: "run", hit: "dive", down: "down", hostile: true, bits: "fur", sound: "raccoon-chitter" },
  possum: { who: "possumcat", h: 0.42, hp: 1, points: 150, speed: 0.7, move: "possum", hit: "hiss", down: "pdown", hostile: true, bits: "fur", sound: "raccoon-chitter" },
  cat: { who: "possumcat", h: 0.36, hp: 99, points: -1000, speed: 0.35, move: "walk", hit: "sit", down: "sit", idle: "sit", hostile: false, never: true, bits: "fur", sound: "rat-squeak-1" },
  gnome: { who: "gnome", h: 0.62, hp: 1, points: 300, speed: 0.8, move: "run", hit: "freeze", down: "down", idle: "freeze", hostile: true, bits: "ceramic", sound: "gnome-smash" },
  decoy: { who: "decoys", h: 0.62, hp: 1, points: -300, speed: 0, move: "aviator", hit: "aviator", down: "aviator", hostile: false, never: true, bits: "ceramic", sound: "gnome-smash-2" },
  disco: { who: "disco", h: 0.9, hp: 5, points: 3000, speed: 0, move: "dance", hit: "freeze", down: "freeze", idle: "freeze", hostile: true, bits: "ceramic", sound: "gnome-smash" },
  king: { who: "king", h: 0.85, hp: 3, points: 2000, speed: 0, move: "throne", hit: "hit", down: "down", idle: "throne", hostile: true, bits: "ceramic", sound: "gnome-smash" },
  squatch: { who: "squatch", h: 2.4, hp: 1, points: 600, speed: 2.0, move: "walk", hit: "hit", down: "down", hostile: true, bits: "fur", sound: "squatch-howl" },
  squatchPot: { who: "squatch", h: 2.4, hp: 1, points: 800, speed: 2.4, move: "pot", hit: "hit", down: "down", hostile: true, thief: true, bits: "fur", sound: "squatch-howl" },
  squatchPizza: { who: "squatch", h: 2.4, hp: 1, points: 800, speed: 2.4, move: "pizza", hit: "hit", down: "down", hostile: true, thief: true, bits: "fur", sound: "squatch-howl" },
  whiteback: { who: "whiteback", h: 2.7, hp: 2, points: 2500, speed: 1.0, move: "away", hit: "glare", down: "beat", hostile: true, bits: "fur", sound: "squatch-howl" },
  moth: { who: "moth", h: 2.2, hp: 4, points: 4000, speed: 16, move: "flap", hit: "hit", down: "hit", fly: true, hostile: true, bits: "feathers", sound: "moth-screech" },
};

export type State = "walk" | "hit" | "down" | "gone" | "hide" | "yell" | "freeze" | "beat" | "swoop" | "stole";

export interface Actor {
  id: number;
  kind: Kind;
  lane: LaneGeo | null;
  /** Metres along the lane. */
  s: number;
  x: number; y: number; d: number;
  vx: number; vy: number;
  hp: number;
  state: State;
  /** Seconds in this state. */
  t: number;
  age: number;
  speed: number;
  flip: boolean;
  look: string;
  /** Can't be hurt until this time (a ceramic king behind his guards, a rat in a pot). */
  safeUntil: number;
  /** For the ones that come and go: when they next do something. */
  next: number;
  /** Where it goes back to (the boss's pot, the moth's circle). */
  home: number;
  alpha: number;
}

export interface LaneGeo { lane: Lane; xs: number[]; ys: number[]; ds: number[]; lens: number[]; total: number }

export type Ev =
  | { t: "sound"; name: string; at?: number; gain?: number }
  | { t: "shot"; x: number; y: number }
  | { t: "impact"; x: number; y: number; d: number; bits: Bits; hit: boolean }
  | { t: "score"; x: number; y: number; points: number; label: string }
  | { t: "steal"; x: number; y: number; who: Kind }
  | { t: "bryce"; mood: Mood }
  | { t: "drop"; x: number; y: number; to: { x: number; y: number } }
  | { t: "glitter"; x: number; y: number }
  | { t: "flash" };
export type Mood = "aim" | "fire" | "bolt" | "breath" | "fist" | "thumbs" | "facepalm" | "shocked" | "brow" | "spaghetti" | "pizza" | "peek";

interface Pending { at: number; target: Actor | null; prop: PropState | null; x: number; y: number; d: number; bullseye: boolean; dist: number }
export interface PropState { prop: Prop; x: number; y: number; d: number; gone: boolean; fall: number }

/** How many painting units a metre is at distance d. */
export const ppm = (level: Level, d: number) => level.focal / Math.max(0.5, d);

/** The distance of the ground at a height on the painting (units, 0 to 1000). */
export function groundAt(level: Level, y: number): number {
  const v = y / 1000, g = level.ground;
  if (v <= g[0]![0]) return g[0]![1];
  for (let i = 1; i < g.length; i++) {
    const [v1, d1] = g[i]!, [v0, d0] = g[i - 1]!;
    if (v <= v1) { const k = (v - v0) / (v1 - v0); return 1 / ((1 - k) / d0 + k / d1); }
  }
  return g[g.length - 1]![1];
}

export const toUnits = (level: Level, p: Pt) => ({ x: p[0] * W, y: p[1] * 1000, d: p[2] ?? groundAt(level, p[1] * 1000) });

function laneGeo(level: Level, lane: Lane): LaneGeo {
  const pts = lane.pts.map((p) => toUnits(level, p));
  const lens: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const px = Math.hypot(b.x - a.x, b.y - a.y);
    lens.push(Math.max(0.05, px / ppm(level, (a.d + b.d) / 2) + Math.abs(b.d - a.d)));
  }
  return { lane, xs: pts.map((p) => p.x), ys: pts.map((p) => p.y), ds: pts.map((p) => p.d), lens, total: lens.reduce((s, l) => s + l, 0) };
}

function along(g: LaneGeo, s: number): { x: number; y: number; d: number } {
  let left = Math.max(0, Math.min(g.total, s));
  for (let i = 0; i < g.lens.length; i++) {
    const l = g.lens[i]!;
    if (left <= l || i === g.lens.length - 1) {
      const k = Math.min(1, left / l);
      const d = 1 / ((1 - k) / g.ds[i]! + k / g.ds[i + 1]!);
      return { x: g.xs[i]! + (g.xs[i + 1]! - g.xs[i]!) * k, y: g.ys[i]! + (g.ys[i + 1]! - g.ys[i]!) * k, d };
    }
    left -= l;
  }
  return { x: g.xs[0]!, y: g.ys[0]!, d: g.ds[0]! };
}

/** The picture an actor is showing: which sheet, which animation and frame. */
export function pose(a: Actor, time: number): { who: Who; anim: string; frame: number } {
  const k = KINDS[a.kind];
  const anims = ATLAS[k.who].anims as Record<string, readonly Frame[]>;
  const cyc = (name: string, fps: number) => ({ who: k.who, anim: name, frame: Math.floor((time + a.id * 0.37) * fps) % (anims[name]?.length ?? 1) });
  if (a.kind === "decoy") return { who: k.who, anim: a.look, frame: 0 };
  if (a.state === "down") return { who: k.who, anim: k.down, frame: 0 };
  if (a.state === "hit") return { who: k.who, anim: k.hit, frame: 0 };
  if (a.kind === "boss") {
    if (a.state === "hide") return { who: k.who, anim: "hide", frame: 0 };
    if (a.state === "yell") return { who: k.who, anim: "yell", frame: 0 };
  }
  if (a.kind === "king") {
    if (a.safeUntil > time) return { who: k.who, anim: "guards", frame: 0 };
    if (a.state === "yell") return { who: k.who, anim: "command", frame: 0 };
    return { who: k.who, anim: "throne", frame: 0 };
  }
  if (a.kind === "disco") return a.state === "walk" ? cyc("dance", 3.2) : { who: k.who, anim: "freeze", frame: 0 };
  if (a.kind === "gnome" && a.state === "freeze") return { who: k.who, anim: "freeze", frame: 0 };
  if (a.kind === "cat") return a.state === "walk" ? cyc("walk", 5) : { who: k.who, anim: a.t > 6 ? "sleep" : "sit", frame: 0 };
  if (a.kind === "whiteback" && a.state === "beat") return { who: k.who, anim: "beat", frame: 0 };
  if (a.kind === "gull" && a.state === "swoop") return { who: k.who, anim: "swoop", frame: 0 };
  if (a.kind === "moth" && a.state === "swoop") return { who: k.who, anim: "dive", frame: 0 };
  const fps = k.fly ? 7 : Math.max(4, Math.min(12, k.speed * 7));
  return cyc(k.move, fps);
}

export interface Box { x: number; y: number; w: number; h: number; frame: Frame; flip: boolean; who: Who; scale: number }

/** Where an actor (or prop) is drawn on the painting, in its units. */
export function boxOf(level: Level, who: Who, frame: Frame, h: number, x: number, y: number, d: number, flip: boolean): Box {
  const sheet = ATLAS[who];
  const scale = (h * ppm(level, d)) / sheet.ref;
  const [, , fw, fh, ax, ay] = frame;
  const w = fw * scale, hh = fh * scale;
  const left = flip ? x - (fw - ax) * scale : x - ax * scale;
  return { x: left, y: y - ay * scale, w, h: hh, frame, flip, who, scale };
}

export function actorBox(level: Level, a: Actor, time: number): Box {
  const p = pose(a, time);
  const frames = (ATLAS[p.who].anims as Record<string, readonly Frame[]>)[p.anim]!;
  const f = frames[p.frame % frames.length]!;
  const k = KINDS[a.kind];
  const bob = k.fly ? Math.sin(time * 6 + a.id) * 0.06 * ppm(level, a.d) : 0;
  return boxOf(level, p.who, f, k.h, a.x, a.y + bob, a.d, a.flip);
}

export function propFrame(look: string): Frame {
  const anims = ATLAS.props.anims as Record<string, readonly Frame[]>;
  return anims[look]![0]!;
}
export function propBox(level: Level, p: PropState): Box {
  const f = propFrame(p.prop.look);
  // A prop is scaled by its own frame: `h` is the height of that frame.
  const scale = (p.prop.h * ppm(level, p.d)) / f[3];
  const [, , fw, fh, ax, ay] = f;
  return { x: p.x - ax * scale, y: p.y + p.fall - ay * scale, w: fw * scale, h: fh * scale, frame: f, flip: false, who: "props", scale };
}

/** Is a point on the painting inside the picture? `mask` says if a pixel of an atlas frame is solid. */
export type Mask = (who: Who, fx: number, fy: number) => boolean;
function inside(b: Box, x: number, y: number, mask?: Mask): { hit: boolean; bull: boolean } {
  if (x < b.x || y < b.y || x > b.x + b.w || y > b.y + b.h) return { hit: false, bull: false };
  let u = (x - b.x) / b.w;
  const v = (y - b.y) / b.h;
  if (b.flip) u = 1 - u;
  const solid = mask ? mask(b.who, b.frame[0] + u * b.frame[2], b.frame[1] + v * b.frame[3]) : ((u - 0.5) / 0.42) ** 2 + ((v - 0.55) / 0.45) ** 2 < 1;
  const bull = Math.hypot(u - 0.5, (v - 0.5) * 0.9) < 0.18;
  return { hit: solid, bull: solid && bull };
}

/** A small seeded random. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export interface Score { points: number; shots: number; hits: number; kills: number; bites: number; best: number; longest: number; penalties: number }

export class Game {
  readonly level: Level;
  /** How hard it is (see difficulty.ts). */
  readonly diff: Difficulty;
  time = 0;
  actors: Actor[] = [];
  props: PropState[];
  lanes = new Map<string, LaneGeo>();
  events: Ev[] = [];
  bites: number;
  score: Score;
  combo = 0;
  /** Rounds left in the magazine; when the next shot can go. */
  rounds: number;
  readyAt = 0;
  reloading = false;
  breath = 1;
  gasp = 0;
  scoped = false;
  /** Where the bullet would go if fired now, after sway. */
  aimed = { x: W / 2, y: 500 };
  over: "won" | "lost" | null = null;
  /** The bullet cam: from the rifle to where it lands, seconds into it. */
  cam: { x: number; y: number; d: number; age: number; dur: number } | null = null;
  /** The lightning (the bridge): how bright it is now, and when it next strikes. */
  flash = 0;
  private nextFlash = 6;
  /** The mirror ball's spell on the gnomes. */
  stunUntil = 0;
  ballBroken = false;
  private pending: Pending[] = [];
  private spawns: { at: number; kind: Kind; lane: string }[] = [];
  private lastSpawn = 0;
  private nextId = 1;
  private rand: () => number;
  private phase: number[];
  mask?: Mask;
  private camCooldown = 0;

  constructor(level: Level, seed = 1, mask?: Mask, diff: Difficulty = NORMAL) {
    this.level = level;
    this.diff = diff;
    this.rounds = diff.magazine;
    this.mask = mask;
    this.rand = rng(seed * 2654435761 + level.id.length);
    this.phase = [0, 1, 2, 3].map(() => this.rand() * Math.PI * 2);
    this.bites = this.food;
    this.score = { points: 0, shots: 0, hits: 0, kills: 0, bites: this.food, best: 0, longest: 0, penalties: 0 };
    for (const lane of level.lanes) this.lanes.set(lane.id, laneGeo(level, lane));
    this.props = level.props.map((prop) => { const u = toUnits(level, prop.at); return { prop, x: u.x, y: u.y, d: u.d, gone: false, fall: 0 }; });
    for (const w of level.waves) for (let i = 0; i < (w.count ?? 1); i++) this.spawns.push({ at: (w.at + i * (w.gap ?? 1)) * diff.spread, kind: w.kind, lane: w.lane });
    this.spawns.sort((a, b) => a.at - b.at);
    this.lastSpawn = this.spawns[this.spawns.length - 1]?.at ?? 0;
    for (const st of level.statues ?? []) {
      const u = toUnits(level, st.at);
      this.actors.push(this.make(st.kind, null, u.x, u.y, u.d, st.look ?? "aviator"));
    }
    this.nextFlash = level.weather === "rain" ? 4 + this.rand() * 6 : Infinity;
    this.events.push({ t: "bryce", mood: level.lunch });
  }

  private make(kind: Kind, lane: LaneGeo | null, x: number, y: number, d: number, look = ""): Actor {
    const k = KINDS[kind];
    return { id: this.nextId++, kind, lane, s: 0, x, y, d, vx: 0, vy: 0, hp: k.hp, state: "walk", t: 0, age: 0, speed: k.speed * this.diff.speed * (0.88 + this.rand() * 0.24), flip: false, look, safeUntil: 0, next: 0, home: 0, alpha: 1 };
  }

  spawn(kind: Kind, laneId: string): Actor | null {
    const g = this.lanes.get(laneId);
    if (!g) return null;
    const p = along(g, 0);
    const a = this.make(kind, g, p.x, p.y, p.d);
    if (kind === "boss") { a.state = "hide"; a.next = this.time + 2.5; a.safeUntil = Infinity; }
    if (kind === "king") { a.next = this.time + 12; }
    if (kind === "disco") { a.state = "freeze"; a.next = this.time + 36; a.safeUntil = this.time + 36; a.home = p.x; }
    if (kind === "cat") { a.state = "freeze"; a.next = this.time + 3; }
    if (kind === "moth") { a.next = this.time + 8; a.home = g.lens[0] ?? 0; }
    this.actors.push(a);
    return a;
  }

  /** Wind now, metres a second; plus is to the right. */
  wind(at = this.time): number {
    const [base, gust] = this.level.wind;
    return base + gust * Math.sin(at * 0.37 + this.phase[0]!) * Math.cos(at * 0.13 + this.phase[1]!);
  }

  /** How far a bullet falls and drifts by the time it has gone d metres, in painting units. */
  ballistics(d: number, at = this.time): { drop: number; drift: number; time: number } {
    const t = d / MUZZLE, k = ppm(this.level, d);
    return { drop: 0.5 * GRAVITY * t * t * k, drift: this.wind(at) * this.diff.wind * t * t * WIND_PULL * k, time: t };
  }

  /** The crosshair's wander now, in painting units. */
  sway(): { x: number; y: number } {
    if (!this.scoped) return { x: 0, y: 0 };
    const held = this.gasp <= 0 && this.breathHeld;
    const amp = SWAY * this.diff.sway * (this.gasp > 0 ? 2.2 : held ? 0.12 : 1);
    const t = this.time, p = this.phase;
    return { x: amp * (Math.sin(t * 1.1 + p[0]!) + 0.6 * Math.sin(t * 2.3 + p[1]!)), y: amp * (0.8 * Math.sin(t * 1.7 + p[2]!) + 0.5 * Math.sin(t * 3.1 + p[3]!)) };
  }
  private breathHeld = false;

  get ready() { return !this.reloading && this.time >= this.readyAt && this.rounds > 0; }
  get accuracy() { return this.score.shots ? Math.round((this.score.hits / this.score.shots) * 100) : 0; }
  get slow() { return this.cam ? 0.12 : 1; }

  step(input: Input) {
    if (this.over) return;
    const real = DT;
    if (this.cam) { this.cam.age += real; if (this.cam.age >= this.cam.dur) this.cam = null; }
    const dt = real * this.slow;
    this.time += dt;
    this.camCooldown -= dt;

    // Breath: holding it steadies the rifle until it runs out; then a gasp.
    this.scoped = input.scoped;
    const want = input.breath && input.scoped;
    if (this.gasp > 0) { this.gasp -= dt; this.breathHeld = false; this.breath = Math.min(1, this.breath + dt / 5); }
    else if (want && this.breath > 0) {
      if (!this.breathHeld) this.events.push({ t: "bryce", mood: "breath" });
      this.breathHeld = true;
      this.breath -= dt / 4;
      if (this.breath <= 0) { this.breath = 0; this.gasp = 1.2; this.events.push({ t: "sound", name: "gasp" }); }
    } else { this.breathHeld = false; this.breath = Math.min(1, this.breath + dt / 5); }

    const sw = this.sway();
    this.aimed = { x: input.aim.x + sw.x, y: input.aim.y + sw.y };

    // The rifle: work the bolt after each shot, reload after five.
    if (this.reloading && this.time >= this.readyAt) { this.reloading = false; this.rounds = this.diff.magazine; }
    if (input.fire) this.fire(input);

    // Spawning.
    while (this.spawns.length && this.spawns[0]!.at <= this.time) {
      const s = this.spawns.shift()!;
      this.spawn(s.kind, s.lane);
    }

    // Lightning.
    if (this.time >= this.nextFlash) { this.flash = 1; this.nextFlash = this.time + 5 + this.rand() * 9; this.events.push({ t: "flash" }, { t: "sound", name: "thunder", at: 0.4 + this.rand() * 1.2 }); }
    this.flash = Math.max(0, this.flash - dt * 3.5);

    for (const a of this.actors) this.move(a, dt);
    this.actors = this.actors.filter((a) => a.state !== "gone");
    for (const p of this.props) {
      if (p.fall <= 0 || p.gone || p.prop.shot?.kind !== "drop") continue;
      p.fall += dt * 900;
      if (p.y + p.fall >= toUnits(this.level, p.prop.shot.to).y) p.gone = true;
    }

    // Bullets arriving.
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const b = this.pending[i]!;
      if (this.time < b.at) continue;
      this.pending.splice(i, 1);
      this.land(b);
    }

    if (this.bites <= 0) { this.over = "lost"; this.events.push({ t: "bryce", mood: "shocked" }); }
    else if (!this.spawns.length && !this.pending.length && !this.actors.some((a) => KINDS[a.kind].hostile && a.state !== "down")) {
      this.over = "won";
      this.events.push({ t: "bryce", mood: "brow" });
    }
    this.score.bites = this.bites;
  }

  private fire(input: Input) {
    if (!this.ready) {
      if (this.rounds <= 0 || this.reloading) return;
      return;
    }
    this.score.shots++;
    this.rounds--;
    this.readyAt = this.time + this.diff.cycle;
    if (this.rounds <= 0) { this.reloading = true; this.readyAt = this.time + this.diff.reload; this.events.push({ t: "sound", name: "reload", at: 0.5 }); }
    this.events.push({ t: "shot", x: this.aimed.x, y: this.aimed.y }, { t: "sound", name: "rifle-shot" }, { t: "sound", name: "rifle-bolt", at: 0.38 }, { t: "sound", name: "rifle-casing", at: 0.7 }, { t: "bryce", mood: "fire" });
    let ax = this.aimed.x, ay = this.aimed.y;
    if (!input.scoped) { const r = HIP * Math.sqrt(this.rand()), th = this.rand() * Math.PI * 2; ax += Math.cos(th) * r; ay += Math.sin(th) * r; }

    // What it meets first, nearest first: each target where it will be when the bullet gets there.
    let best: Pending | null = null;
    const consider = (d: number, test: (x: number, y: number, lead: number) => { hit: boolean; bull: boolean }, target: Actor | null, prop: PropState | null) => {
      const b = this.ballistics(d);
      const x = ax + b.drift, y = ay + b.drop;
      const r = test(x, y, b.time);
      if (r.hit && (!best || d < best.d)) best = { at: this.time + b.time, target, prop, x, y, d, bullseye: r.bull, dist: d };
    };
    for (const a of this.actors) {
      if (a.state === "down" || a.state === "gone") continue;
      consider(a.d, (x, y, lead) => {
        const box = actorBox(this.level, a, this.time);
        const px = x - a.vx * lead, py = y - a.vy * lead;
        const r = inside(box, px, py, this.mask);
        // The easier settings let a near miss on a creature count (never on a friend).
        const slack = this.diff.slack;
        if (r.hit || !slack || !KINDS[a.kind].hostile) return r;
        for (const f of [0.5, 1]) for (let i = 0; i < 8; i++) {
          const th = (i / 8) * Math.PI * 2;
          if (inside(box, px + Math.cos(th) * slack * f, py + Math.sin(th) * slack * f, this.mask).hit) return { hit: true, bull: false };
        }
        return r;
      }, a, null);
    }
    for (const p of this.props) {
      if (p.gone || !p.prop.shot) continue;
      consider(p.d, (x, y) => inside(propBox(this.level, p), x, y, this.mask), null, p);
    }
    const hit = best as Pending | null;
    if (hit) {
      this.pending.push(hit);
      const kills = hit.target && hit.target.hp <= 1 && hit.target.safeUntil <= hit.at;
      const big = hit.target && (KINDS[hit.target.kind].hp >= 3 || hit.dist >= 220);
      if (kills && big && this.camCooldown <= 0) { this.cam = { x: hit.x, y: hit.y, d: hit.dist, age: 0, dur: 1.4 }; this.camCooldown = 6; }
    } else {
      // A miss lands on the ground behind.
      const d = groundAt(this.level, ay);
      const b = this.ballistics(d);
      this.pending.push({ at: this.time + b.time, target: null, prop: null, x: ax + b.drift, y: ay + b.drop, d, bullseye: false, dist: d });
    }
    // Noise: things near where you shot scatter faster for a moment.
    for (const a of this.actors) if (KINDS[a.kind].hostile && Math.abs(a.x - ax) < 260) a.speed *= 1.12;
  }

  private land(b: Pending) {
    const lvl = this.level;
    if (b.prop) {
      const p = b.prop, shot = p.prop.shot!;
      this.score.hits++;
      if (shot.kind === "smash") {
        p.gone = true;
        this.events.push({ t: "impact", x: b.x, y: b.y, d: b.d, bits: shot.sound === "can-clang" ? "spark" : "glass", hit: true }, { t: "sound", name: shot.sound });
        this.award(b.x, b.y, shot.points, "Target practice");
      } else if (shot.kind === "ball") {
        p.gone = true;
        this.ballBroken = true;
        this.stunUntil = this.time + 6;
        this.events.push({ t: "glitter", x: p.x, y: p.y }, { t: "sound", name: "bottle-smash" }, { t: "sound", name: "gnome-smash-2", at: 0.2 });
        this.award(b.x, b.y, 500, "Disco's over");
        for (const a of this.actors) if (a.kind === "disco") a.safeUntil = Math.min(a.safeUntil, this.time);
      } else {
        // The lamp comes down on whatever is under it.
        const to = toUnits(lvl, shot.to);
        p.fall = 1;
        this.events.push({ t: "drop", x: p.x, y: p.y, to: { x: to.x, y: to.y } }, { t: "sound", name: "ricochet" });
        const rad = shot.radius * ppm(lvl, to.d);
        let n = 0;
        for (const a of this.actors) {
          if (!KINDS[a.kind].hostile || a.state === "down" || Math.hypot(a.x - to.x, (a.y - to.y) * 2) > rad) continue;
          a.hp = 0; this.down(a); n++;
          this.award(a.x, a.y - 40, KINDS[a.kind].points * 2, "Lights out");
        }
        this.events.push({ t: "impact", x: to.x, y: to.y, d: to.d, bits: "glass", hit: true }, { t: "sound", name: "bottle-smash", at: 0.25 });
        if (!n) this.award(to.x, to.y, 50, "Lamp down");
      }
      this.combo++;
      return;
    }
    const a = b.target;
    if (!a || a.state === "down" || a.state === "gone") {
      this.combo = 0;
      this.events.push({ t: "impact", x: b.x, y: b.y, d: b.d, bits: "dust", hit: false }, { t: "sound", name: "miss" }, { t: "bryce", mood: "facepalm" });
      return;
    }
    const k = KINDS[a.kind];
    if (k.never) {
      this.score.penalties++;
      this.combo = 0;
      this.score.points += k.points;
      this.events.push({ t: "impact", x: b.x, y: b.y, d: b.d, bits: k.bits, hit: true }, { t: "score", x: a.x, y: a.y - 60, points: k.points, label: a.kind === "cat" ? "Not the cat!" : "That's a statue" }, { t: "sound", name: k.sound }, { t: "bryce", mood: "shocked" });
      if (a.kind === "decoy") { a.state = "gone"; }
      else { a.state = "walk"; a.speed = 2.5; a.t = 0; }
      return;
    }
    this.score.hits++;
    if (a.safeUntil > this.time) {
      this.events.push({ t: "impact", x: b.x, y: b.y, d: b.d, bits: "spark", hit: true }, { t: "sound", name: "ricochet" }, { t: "bryce", mood: "peek" });
      return;
    }
    a.hp--;
    this.events.push({ t: "impact", x: b.x, y: b.y, d: b.d, bits: a.kind === "hardhat" && a.hp > 0 ? "spark" : k.bits, hit: true }, { t: "sound", name: a.kind === "hardhat" && a.hp > 0 ? "ricochet" : k.sound });
    if (a.hp > 0) {
      a.state = "hit"; a.t = 0;
      if (a.kind === "king") { a.safeUntil = this.time + 3; a.state = "walk"; }
      if (a.kind === "disco") { a.safeUntil = this.time + 2; a.state = "freeze"; a.next = this.time + 2; }
      if (a.kind === "whiteback") { a.state = "beat"; a.t = 0; }
      if (a.kind === "boss") { a.state = "hide"; a.t = 0; a.safeUntil = Infinity; a.next = this.time + 2.2; }
      if (a.kind === "moth") { a.state = "hit"; }
      this.award(b.x, b.y, Math.round(k.points * 0.1), "Hit");
      this.combo++;
      return;
    }
    this.down(a);
    let pts = k.points * (b.bullseye ? 1.5 : 1) * (1 + Math.min(10, this.combo) * 0.1);
    let label = b.bullseye ? "Bullseye" : "Got it";
    if (b.dist >= 100) { pts += Math.round(b.dist * 2); label = `${Math.round(b.dist)} m`; }
    if (a.kind === "noodle") label = b.bullseye ? "Bullseye" : "Noodle snapped";
    this.combo++;
    this.score.kills++;
    this.score.longest = Math.max(this.score.longest, Math.round(b.dist));
    this.award(a.x, a.y - 40, Math.round(pts), label);
    this.events.push({ t: "bryce", mood: k.hp >= 3 || this.combo % 5 === 0 ? "thumbs" : "fist" });
  }

  /** The bites of food Bryce starts with at this difficulty. */
  get food() { return Math.max(1, this.level.bites + this.diff.bites); }

  private award(x: number, y: number, points: number, label: string) {
    if (points > 0) points = Math.round(points * this.diff.points);
    this.score.points += points;
    this.score.best = Math.max(this.score.best, points);
    this.events.push({ t: "score", x, y, points, label });
  }

  private down(a: Actor) {
    a.state = "down"; a.t = 0; a.vx = a.vy = 0;
  }

  private steal(a: Actor, bites = 1) {
    this.bites -= bites;
    this.combo = 0;
    const f = toUnits(this.level, this.level.food);
    this.events.push({ t: "steal", x: f.x, y: f.y, who: a.kind }, { t: "sound", name: "steal" }, { t: "bryce", mood: "shocked" });
  }

  private walk(a: Actor, dt: number, dir = 1) {
    const g = a.lane!;
    const before = { x: a.x, y: a.y };
    a.s = Math.max(0, Math.min(g.total, a.s + a.speed * dt * dir));
    const p = along(g, a.s);
    a.x = p.x; a.y = p.y; a.d = p.d;
    a.vx = (a.x - before.x) / Math.max(1e-6, dt); a.vy = (a.y - before.y) / Math.max(1e-6, dt);
    if (Math.abs(a.x - before.x) > 0.01) a.flip = a.x < before.x;
  }

  private move(a: Actor, dt: number) {
    a.t += dt; a.age += dt;
    const k = KINDS[a.kind];
    if (a.state === "down") { a.vx = a.vy = 0; if (a.t > 2.2) a.alpha = Math.max(0, 1 - (a.t - 2.2) * 1.5); if (a.alpha <= 0) a.state = "gone"; return; }
    if (a.state === "stole") { a.alpha -= dt * 1.5; if (a.alpha <= 0) a.state = "gone"; return; }
    if (!a.lane) return;
    const g = a.lane;
    const end = () => {
      if (g.lane.to === "food" || k.thief) this.steal(a, a.kind === "boss" ? 2 : 1);
      a.state = "stole"; a.t = 0;
    };
    switch (a.kind) {
      case "cat": {
        // Wanders its crate or bench, sits a while, naps.
        if (a.state === "freeze") { a.vx = a.vy = 0; if (this.time > a.next) { a.state = "walk"; a.t = 0; a.home = a.s < g.total / 2 ? 1 : -1; } return; }
        this.walk(a, dt, a.home || 1);
        if ((a.home > 0 && a.s >= g.total) || (a.home < 0 && a.s <= 0) || a.t > 6) { a.state = "freeze"; a.t = 0; a.next = this.time + 5 + this.rand() * 6; }
        return;
      }
      case "gnome": {
        // Red light, green light: still while you look through the scope, or under the ball's spell.
        if (a.state === "hit") { if (a.t > 0.3) a.state = "walk"; return; }
        const still = this.scoped || this.time < this.stunUntil;
        if (still) { if (a.state !== "freeze") { a.state = "freeze"; a.t = 0; } a.vx = a.vy = 0; return; }
        if (a.state === "freeze") { a.state = "walk"; a.t = 0; }
        this.walk(a, dt);
        if (a.s >= g.total) end();
        return;
      }
      case "king": {
        if (this.time < this.stunUntil) return;
        if (a.state === "yell") { if (a.t > 1.2) { a.state = "walk"; a.t = 0; } return; }
        if (this.time > a.next && this.spawns.length + this.actors.filter((x) => x.kind === "gnome" && x.state !== "down").length < 8) {
          a.state = "yell"; a.t = 0; a.next = this.time + 10;
          this.spawn("gnome", "well");
          this.events.push({ t: "sound", name: "gnome-smash-2", gain: 0.4 });
        }
        return;
      }
      case "disco": {
        if (this.time < this.stunUntil) { a.state = "freeze"; return; }
        if (a.state === "freeze") { if (this.time > a.next) { a.state = "walk"; a.t = 0; a.safeUntil = this.ballBroken ? 0 : 0; } return; }
        // Dancing: slides about under the ball.
        const sway = Math.sin(a.t * 0.9) * 0.06 * W;
        const was = a.x;
        a.x = a.home + sway;
        a.vx = (a.x - was) / Math.max(1e-6, dt);
        a.flip = a.vx < 0;
        if (this.time > this.lastSpawn - 4 && a.t > 4 && (a.age | 0) % 9 === 0 && this.actors.filter((x) => x.kind === "gnome" && x.state !== "down").length < 3) {
          this.spawn("gnome", this.rand() < 0.5 ? "left" : "right");
          a.age += 1;
        }
        return;
      }
      case "boss": {
        if (a.state === "hide") {
          a.vx = a.vy = 0;
          if (this.time > a.next) { a.state = "walk"; a.t = 0; a.safeUntil = 0; a.home = 1; }
          return;
        }
        if (a.state === "hit") { if (a.t > 0.35) a.state = "walk"; return; }
        if (a.state === "yell") {
          if (a.t > 1.4) { a.state = "walk"; a.t = 0; a.home = -1; }
          return;
        }
        this.walk(a, dt, a.home);
        if (a.home > 0 && a.s > Math.min(g.total, 2.2 + (4 - a.hp) * 0.8)) {
          a.state = "yell"; a.t = 0;
          for (const lane of ["door", "left"]) this.spawn("scurrier", lane);
          this.events.push({ t: "sound", name: "rat-squeak-2" });
        }
        if (a.home > 0 && a.s >= g.total) { this.steal(a, 2); a.home = -1; }
        if (a.home < 0 && a.s <= 0) { a.state = "hide"; a.t = 0; a.safeUntil = Infinity; a.next = this.time + 2.5; }
        return;
      }
      case "whiteback": {
        if (a.state === "beat") { a.vx = a.vy = 0; if (a.t > 1.6) { a.state = "walk"; a.t = 0; a.speed *= 1.4; } return; }
        if (a.state === "hit") { a.state = "beat"; a.t = 0; return; }
        this.walk(a, dt);
        a.flip = false;
        if (a.s >= g.total) end();
        return;
      }
      case "moth": {
        if (a.state === "hit") { if (a.t > 0.4) { a.state = "walk"; a.t = 0; } }
        if (a.state === "swoop") {
          // Down to the food and back up to where it left the circle.
          const f = toUnits(this.level, this.level.food), from = along(g, a.s);
          const k2 = a.t < 1.6 ? a.t / 1.6 : Math.max(0, 1 - (a.t - 1.6) / 1.4);
          const before = { x: a.x, y: a.y };
          const e = k2 * k2 * (3 - 2 * k2);
          a.x = from.x + (f.x - from.x) * e; a.y = from.y + (f.y - 60 - from.y) * e; a.d = 1 / ((1 - e) / from.d + e / f.d);
          a.vx = (a.x - before.x) / dt; a.vy = (a.y - before.y) / dt; a.flip = a.vx < 0;
          if (a.t >= 1.6 && a.t - dt < 1.6) this.steal(a);
          if (a.t > 3) { a.state = "walk"; a.t = 0; a.next = this.time + 10 + this.rand() * 4; }
          return;
        }
        // Round and round the bridge.
        const loop = g.total - a.home;
        a.s += a.speed * dt;
        if (a.s >= g.total) a.s = a.home + ((a.s - a.home) % loop);
        const before = { x: a.x, y: a.y };
        const p = along(g, a.s);
        a.x = p.x; a.y = p.y; a.d = p.d;
        a.vx = (a.x - before.x) / dt; a.vy = (a.y - before.y) / dt; a.flip = a.vx < 0;
        if (this.time > a.next && a.state === "walk") { a.state = "swoop"; a.t = 0; this.events.push({ t: "sound", name: "moth-screech" }); }
        return;
      }
      default: {
        if (a.state === "hit") { a.vx = a.vy = 0; if (a.t > 0.3) { a.state = "walk"; a.t = 0; } return; }
        this.walk(a, dt);
        if (a.kind === "gull" && a.s > g.total - 6) a.state = "swoop";
        if (a.s >= g.total) end();
      }
    }
  }

  /** The things a bot or the HUD might want: everything that can still be shot and isn't a friend. */
  targets(): Actor[] {
    return this.actors.filter((a) => KINDS[a.kind].hostile && a.state !== "down" && a.state !== "gone" && a.state !== "stole");
  }
}
