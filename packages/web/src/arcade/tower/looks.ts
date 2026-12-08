// Tower of Ryan's looks that change as a run goes on, worked out apart from the drawing so both
// screens (screen.ts, flat; scene3d-gl.ts, 3-D) agree and the sums can be tested:
//
// - the time of day (morning through a golden afternoon to dusk and night as the waves go by, a boss
//   wave's sky darker still),
// - the wear on the board (the road trodden darker where most has walked, scorch marks left by shells
//   and lightning and meteors, rubble where towers fell),
// - how a creep moves (its bob, squash, lean and wingbeat),
// - and the tally of a run for its end card.
//
// Nothing here draws: it says what to draw.

/** A colour as red, green, blue (0 to 255). */
export type Rgb = [number, number, number];

const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const css = (c: Rgb, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.round(alpha * 1000) / 1000})`;
export const hexOf = (c: Rgb) => `#${c.map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0")).join("")}`;

/** The light over the board at one time of day. */
export interface Daylight {
  /** What to call it. */
  name: "morning" | "afternoon" | "dusk" | "night";
  /** How dark it is, 0 (full day) to 1 (deep night). Torches, lit windows and creeps' eyes show by it. */
  dark: number;
  /** The colour laid over the flat board (multiplied in), and how strongly. */
  tint: Rgb;
  tintStrength: number;
  /** The 3-D sky, the sun's colour and strength, and the light from sky and ground. */
  sky: Rgb;
  sun: Rgb;
  sunStrength: number;
  skyLight: Rgb;
  groundLight: Rgb;
  fill: number;
  /** Where the sun is: -1 low in the east (morning) through 0 overhead to 1 low in the west (dusk). */
  sunSide: number;
}

/** The day in stops, by wave: the light in between is mixed from the two either side. */
const STOPS: { wave: number; name: Daylight["name"]; dark: number; tint: string; tintStrength: number; sky: string; sun: string; sunStrength: number; skyLight: string; groundLight: string; fill: number; sunSide: number }[] = [
  { wave: 1, name: "morning", dark: 0, tint: "#fff6e6", tintStrength: 0.05, sky: "#7fa7c9", sun: "#fff0d2", sunStrength: 2.4, skyLight: "#dcefff", groundLight: "#41553a", fill: 1.25, sunSide: -0.7 },
  { wave: 10, name: "morning", dark: 0, tint: "#ffffff", tintStrength: 0, sky: "#8db7da", sun: "#fff6e4", sunStrength: 2.6, skyLight: "#e4f2ff", groundLight: "#455a3d", fill: 1.3, sunSide: -0.25 },
  { wave: 20, name: "afternoon", dark: 0.05, tint: "#ffd590", tintStrength: 0.16, sky: "#e3b46f", sun: "#ffcf86", sunStrength: 2.5, skyLight: "#ffe6c0", groundLight: "#4f4a32", fill: 1.15, sunSide: 0.45 },
  { wave: 30, name: "dusk", dark: 0.45, tint: "#c0607a", tintStrength: 0.32, sky: "#5a3552", sun: "#ff8a5c", sunStrength: 1.4, skyLight: "#9a7aa8", groundLight: "#2e2a30", fill: 0.8, sunSide: 0.9 },
  { wave: 40, name: "night", dark: 0.85, tint: "#2a3a78", tintStrength: 0.52, sky: "#0c1430", sun: "#9fb4ff", sunStrength: 0.7, skyLight: "#5a6aa8", groundLight: "#141824", fill: 0.55, sunSide: 0.3 },
];

/**
 * The light for a wave: morning for the first ten, a golden afternoon to the twentieth, dusk to the
 * thirtieth, then night; mixed smoothly in between. A boss's wave is darker and redder.
 */
export function daylight(wave: number, boss = false): Daylight {
  const w = Math.max(1, wave);
  let i = 0;
  while (i < STOPS.length - 2 && w > STOPS[i + 1]!.wave) i++;
  const a = STOPS[i]!;
  const b = STOPS[i + 1]!;
  const t = Math.max(0, Math.min(1, (w - a.wave) / (b.wave - a.wave)));
  const at = <K extends "tint" | "sky" | "sun" | "skyLight" | "groundLight">(k: K) => mix(hex(a[k]), hex(b[k]), t);
  const num = <K extends "dark" | "tintStrength" | "sunStrength" | "fill" | "sunSide">(k: K) => a[k] + (b[k] - a[k]) * t;
  const light: Daylight = {
    name: t < 0.5 ? a.name : b.name,
    dark: num("dark"),
    tint: at("tint"),
    tintStrength: num("tintStrength"),
    sky: at("sky"),
    sun: at("sun"),
    sunStrength: num("sunStrength"),
    skyLight: at("skyLight"),
    groundLight: at("groundLight"),
    fill: num("fill"),
    sunSide: num("sunSide"),
  };
  if (boss) {
    // A boss's sky: overcast and ominous, whatever the hour.
    const storm: Rgb = [70, 30, 40];
    light.dark = Math.min(1, light.dark + 0.25);
    light.tint = mix(light.tint, [150, 60, 70], 0.6);
    light.tintStrength = Math.min(0.6, light.tintStrength + 0.14);
    light.sky = mix(light.sky, storm, 0.65);
    light.sun = mix(light.sun, [255, 140, 120], 0.4);
    light.sunStrength *= 0.75;
    light.fill *= 0.85;
  }
  return light;
}

// ---- Wear ---------------------------------------------------------------------------------------------

/** A mark left on the board. */
export interface Mark {
  kind: "scorch" | "rubble" | "crater";
  x: number;
  y: number;
  /** How big, in field units. */
  r: number;
  /** For the shapes of its bits. */
  seed: number;
}

/** The most marks kept: the oldest go first. */
export const WEAR_MARKS = 140;
/** How many steps it takes for a road hex to look trodden at all, and fully. */
export const TROD_FIRST = 40;
export const TROD_FULL = 900;

/**
 * The wear on the board over a run: how much each road hex has been walked on, and the marks left.
 * `version` goes up whenever what is to be drawn changes enough to be worth painting again (a hex
 * crossing a step of wear, a mark added), so a screen paints only then.
 */
export class Wear {
  trod = new Map<number, number>();
  marks: Mark[] = [];
  version = 0;
  private seen = new Map<number, number>();
  private seed = 1;

  /** How trodden a road hex looks, 0 to 1, in eight steps. */
  level(cell: number): number {
    const n = this.trod.get(cell) ?? 0;
    if (n < TROD_FIRST) return 0;
    return Math.min(8, Math.ceil(((n - TROD_FIRST) / (TROD_FULL - TROD_FIRST)) * 8)) / 8;
  }

  /** Creeps seen where they are now (id → cell): each counts once on each hex it steps onto. */
  walk(at: Iterable<[id: number, cell: number]>) {
    const now = new Map<number, number>();
    for (const [id, cell] of at) {
      now.set(id, cell);
      if (cell < 0 || this.seen.get(id) === cell) continue;
      const before = this.level(cell);
      this.trod.set(cell, (this.trod.get(cell) ?? 0) + 1);
      if (this.level(cell) !== before) this.version++;
    }
    this.seen = now;
  }

  /** What happened leaves its marks: shells and meteors scorch, lightning singes, towers fall to rubble. */
  hear(events: readonly { kind: string; x: number; y: number; to?: [number, number]; amount?: number; level?: number }[]) {
    for (const e of events) {
      const [x, y] = e.to ?? [e.x, e.y];
      if (e.kind === "shell") this.mark("scorch", x, y, 120 + (e.level ?? 1) * 30);
      else if (e.kind === "zap" && (this.seed++ % 4 === 0)) this.mark("scorch", x, y, 60);
      else if (e.kind === "meteor-hit") this.mark("crater", e.x, e.y, 420);
      else if (e.kind === "tower-down") this.mark("rubble", e.x, e.y, 170);
      else if (e.kind === "boss-down") this.mark("scorch", e.x, e.y, 300);
    }
  }

  private mark(kind: Mark["kind"], x: number, y: number, r: number) {
    // A mark right on top of one just like it only darkens that one: no point drawing it twice.
    const near = this.marks.find((m) => m.kind === kind && Math.abs(m.x - x) < r * 0.4 && Math.abs(m.y - y) < r * 0.4);
    if (near) {
      if (near.r < r * 1.6) {
        near.r = Math.round(near.r * 1.08);
        this.version++;
      }
      return;
    }
    this.marks.push({ kind, x: Math.round(x), y: Math.round(y), r, seed: (this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0) });
    if (this.marks.length > WEAR_MARKS) this.marks.shift();
    this.version++;
  }

  /** A new run: a clean board. */
  clear() {
    this.trod.clear();
    this.marks = [];
    this.seen.clear();
    this.version++;
  }
}

// ---- Creeps on the move -----------------------------------------------------------------------------

/** How a creep is carrying itself this frame. */
export interface Pose {
  /** Up off the ground, in field units. */
  bob: number;
  /** Squashed (below 1) or stretched (above 1), up and down; the width goes the other way. */
  squash: number;
  /** Leaning into the way it's going, in radians. */
  lean: number;
  /** A flyer's wings: -1 down to 1 up. */
  flap: number;
  /** A brute's foot coming down this frame (a little shake). */
  stomp: boolean;
}

/** Each kind's step: how fast it bobs (steps a second at 60 frames), how high, how much it squashes, how far it leans. */
const GAITS: Record<string, { rate: number; bob: number; squash: number; lean: number }> = {
  grunt: { rate: 2.2, bob: 22, squash: 0.08, lean: 0.06 },
  runner: { rate: 3.6, bob: 18, squash: 0.06, lean: 0.28 },
  brute: { rate: 1.2, bob: 30, squash: 0.12, lean: 0.03 },
  swarm: { rate: 4.4, bob: 12, squash: 0.1, lean: 0.12 },
  flyer: { rate: 2.8, bob: 40, squash: 0, lean: 0.1 },
  boss: { rate: 0.9, bob: 36, squash: 0.08, lean: 0.02 },
  saboteur: { rate: 2.6, bob: 14, squash: 0.06, lean: 0.18 },
  healer: { rate: 1.8, bob: 20, squash: 0.05, lean: 0.04 },
  bridger: { rate: 1.6, bob: 18, squash: 0.06, lean: 0.06 },
  gremlin: { rate: 4, bob: 20, squash: 0.14, lean: 0.2 },
  splitter: { rate: 1.6, bob: 26, squash: 0.16, lean: 0.04 },
  splitling: { rate: 4, bob: 14, squash: 0.14, lean: 0.12 },
  mum: { rate: 1.4, bob: 16, squash: 0.06, lean: 0.03 },
};

/**
 * How a creep of this kind carries itself at this frame: each its own step, out of time with the
 * others (by its id), and still when `moving` is false (or nothing is meant to move).
 */
export function creepPose(kind: string, id: number, frame: number, moving = true): Pose {
  const g = GAITS[kind] ?? GAITS.grunt!;
  if (!moving) return { bob: 0, squash: 1, lean: 0, flap: kind === "flyer" ? Math.sin(frame / 8 + id) : 0, stomp: false };
  const phase = (frame / 60) * g.rate * Math.PI * 2 + id * 1.7;
  const step = Math.abs(Math.sin(phase));
  const stomp = kind === "brute" || kind === "boss" ? Math.sin(phase) * Math.sin(phase - ((g.rate * Math.PI * 2) / 60)) < 0 : false;
  return {
    bob: step * g.bob,
    // Down on the landing, up in the air.
    squash: 1 + (step - 0.5) * 2 * g.squash,
    lean: g.lean,
    flap: kind === "flyer" ? Math.sin(phase * 2) : 0,
    stomp,
  };
}

// ---- The run, told at the end ---------------------------------------------------------------------

/** What a run comes to, for the card at its end. */
export interface RunTally {
  waves: number;
  elites: number;
  bosses: number;
  contracts: number;
  contractsOffered: number;
  meteors: number;
  biggestHit: number;
  best: { label: string; kills: number; rank: number; level: number } | null;
  /** The first wave anything got through (0: nothing has). */
  firstLeak: number;
  /** The most a single meteor caught, the longest perfect streak, and the most of these standing at once. */
  meteorMost: number;
  streakBest: number;
  wallsMost: number;
  minesMost: number;
  /** The highest stripes any tower reached. */
  rankMost: number;
}

/** Counts a run's moments as they happen. Elites are counted by name going off the field without getting through. */
export class RunCounter {
  private t: RunTally = RunCounter.empty();
  private elitesOn = new Map<number, { x: number; y: number }>();
  static empty(): RunTally {
    return { waves: 0, elites: 0, bosses: 0, contracts: 0, contractsOffered: 0, meteors: 0, biggestHit: 0, best: null, firstLeak: 0, meteorMost: 0, streakBest: 0, wallsMost: 0, minesMost: 0, rankMost: 0 };
  }
  clear() {
    this.t = RunCounter.empty();
    this.elitesOn.clear();
  }
  /** One frame: what's on the field, and what happened. */
  see(things: readonly { id: number; kind: string; mark?: string; x: number; y: number; rank?: number }[], events: readonly { kind: string; x: number; y: number; hurt?: number; amount?: number }[], wave = 0) {
    const now = new Map<number, { x: number; y: number }>();
    for (const t of things) if (t.mark === "elite") now.set(t.id, { x: t.x, y: t.y });
    const leaks = events.filter((e) => e.kind === "leak");
    for (const [id, at] of this.elitesOn) {
      if (now.has(id)) continue;
      // Gone, and not through the gate (where the leak was), means brought down.
      if (!leaks.some((l) => Math.abs(l.x - at.x) < 700 && Math.abs(l.y - at.y) < 700)) this.t.elites++;
    }
    this.elitesOn = now;
    let walls = 0;
    let mines = 0;
    for (const t of things) {
      if (t.kind === "tower:wall") walls++;
      else if (t.kind === "tower:mine") mines++;
      if ((t.rank ?? 0) > this.t.rankMost) this.t.rankMost = t.rank!;
    }
    this.t.wallsMost = Math.max(this.t.wallsMost, walls);
    this.t.minesMost = Math.max(this.t.minesMost, mines);
    for (const e of events) {
      if (e.kind === "leak" && (e.amount ?? 0) > 0 && !this.t.firstLeak) this.t.firstLeak = Math.max(1, wave);
      if (e.kind === "meteor-hit") this.t.meteorMost = Math.max(this.t.meteorMost, e.amount ?? 0);
      if (e.kind === "streak") this.t.streakBest = Math.max(this.t.streakBest, e.amount ?? 0);
      if (e.kind === "boss-down") this.t.bosses++;
      else if (e.kind === "contract") this.t.contractsOffered++;
      else if (e.kind === "contract-paid") this.t.contracts++;
      else if (e.kind === "meteor-hit") this.t.meteors++;
      if (e.hurt && e.hurt > this.t.biggestHit) this.t.biggestHit = e.hurt;
    }
  }
  /** The run so far, given the wave reached and what stands. */
  tally(wave: number, built: readonly { label: string; kills?: number; rank?: number; level: number }[]): RunTally {
    let best: RunTally["best"] = null;
    for (const b of built) {
      const kills = b.kills ?? 0;
      if (kills > (best?.kills ?? 0)) best = { label: b.label, kills, rank: b.rank ?? 0, level: b.level };
    }
    return { ...this.t, waves: wave, best };
  }
}

/** The end card's lines, in words: only what there is to say (nothing about contracts in a game without them). */
export function tallyLines(t: RunTally): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [{ label: "Waves held", value: String(Math.max(0, t.waves - 1)) }];
  if (t.best) lines.push({ label: "Best tower", value: `${t.best.label}${t.best.rank ? ` ${"★".repeat(t.best.rank)}` : ""}, ${t.best.kills} down` });
  if (t.bosses) lines.push({ label: "Bosses down", value: String(t.bosses) });
  if (t.elites) lines.push({ label: "Elites down", value: String(t.elites) });
  if (t.contractsOffered) lines.push({ label: "Contracts kept", value: `${t.contracts} of ${t.contractsOffered}` });
  if (t.meteors) lines.push({ label: "Meteors", value: String(t.meteors) });
  if (t.biggestHit) lines.push({ label: "Biggest hit", value: t.biggestHit.toLocaleString("en-GB") });
  return lines;
}
