// Riftrunner's stages and the course through each: where every gate, laser, pillar, rock and foe
// is, as plain numbers made from a seed, so a course is the same every time it is flown and the
// rules (game.ts) and tests agree on it.
//
// The ship flies down -Z on rails. It can go left and right (x) and up and down (y) inside the
// flight box, and that is all: the course comes to it. A stage starts at z = 0 and its course runs
// to z = -length; past that is the boss's arena, which goes on as long as the fight does.
import type { Biome } from "../skyrift/world";
import { rng } from "../skyrift/noise";

/** How far the ship can go either side of the middle. */
export const LANE_X = 92;
/** How low and high it can fly. */
export const MIN_Y = 8;
export const MAX_Y = 118;
/** How far apart the course's walls are, either side of the middle, where it isn't narrowed. */
export const OPEN_WIDTH = 150;
/** How narrow a narrows gets at its tightest, either side. */
export const NARROW_WIDTH = 66;

export type FoeKind = "fighter" | "turret" | "tank" | "sam" | "mine";
export type PickKind = "shield" | "repair" | "spread" | "missiles";
export type Style = "station" | "fence" | "ice" | "obsidian" | "hull";
export type BossKind = "carrier" | "crawler" | "citadel" | "magma" | "core";

export type Piece =
  /** A wall across the course with one hole in it, `w` wide and `h` high, its middle at x, y. */
  | { kind: "gate"; z: number; x: number; y: number; w: number; h: number }
  /** A beam across the course at height y, swinging `sweep` up and down at `rate`. */
  | { kind: "laser"; z: number; y: number; sweep: number; rate: number; phase: number }
  /** A column from the floor up to `top`. */
  | { kind: "pillar"; z: number; x: number; r: number; top: number }
  /** A rock adrift; it breaks when shot. */
  | { kind: "rock"; z: number; x: number; y: number; r: number }
  /** A vent in the floor that throws up fire, on for 1.2 s in every 3. */
  | { kind: "vent"; z: number; x: number; r: number; phase: number }
  /** A ring to fly through, for points. */
  | { kind: "ring"; z: number; x: number; y: number }
  | { kind: "pickup"; z: number; x: number; y: number; what: PickKind }
  /**
   * A foe. Ground foes (turret, tank, sam) and mines stand where they are put. Fighters come in a
   * wave of `count` when the ship reaches z: from ahead, or overtaking from behind.
   */
  | { kind: "foe"; z: number; foe: FoeKind; x: number; y: number; count: number; from: "ahead" | "behind" };

export type Segment = "open" | "rocks" | "gates" | "lasers" | "pillars" | "narrows" | "ground" | "squadron" | "vents";

export interface Stage {
  id: string;
  name: string;
  place: string;
  brief: string;
  biome: Biome;
  /** The sky and rock pictures, in public/skyrift/ (Skyrift's). */
  sky: string;
  rock: string;
  /** A floor to fly over: planets have ground, the flagship its hull; open space has none. */
  floor: "ground" | "hull" | "none";
  style: Style;
  fog: { colour: number; near: number; far: number } | null;
  sun: { colour: number; at: [number, number, number]; power: number };
  ambient: { sky: number; ground: number; power: number };
  /** The kinds of stretch the course is made of, more of the ones listed more often. */
  recipe: Segment[];
  length: number;
  /** How fast the ship goes, without boost or brake. */
  speed: number;
  boss: BossKind;
  bossName: string;
  seed: number;
}

export const STAGES: Stage[] = [
  {
    id: "belt",
    name: "Belt Run",
    place: "Kessic Belt, beyond Halveth",
    brief: "The raiders' carrier is running for the deep belt. Thread the rocks and the old mining station's bulkheads, and catch it before it jumps.",
    biome: "space",
    sky: "sky-space.jpg",
    rock: "tex-asteroid.jpg",
    floor: "none",
    style: "station",
    fog: null,
    sun: { colour: 0xfff1dc, at: [0.5, 0.55, 0.6], power: 2.6 },
    ambient: { sky: 0x8f7bd6, ground: 0x1d2a40, power: 1.0 },
    recipe: ["open", "rocks", "rocks", "squadron", "gates", "pillars", "lasers", "rocks"],
    length: 11000,
    speed: 160,
    boss: "carrier",
    bossName: "Raider Carrier",
    seed: 101,
  },
  {
    id: "canyon",
    name: "Redstone Trench",
    place: "Halveth Prime, the dry side",
    brief: "Low and fast down the trench: hoodoos, force fences and gun nests all the way to the crawler that holds the rift.",
    biome: "desert",
    sky: "sky-desert.jpg",
    rock: "tex-sandstone.jpg",
    floor: "ground",
    style: "fence",
    fog: { colour: 0xd89a72, near: 700, far: 2600 },
    sun: { colour: 0xffd3a0, at: [-0.6, 0.55, -0.4], power: 2.8 },
    ambient: { sky: 0xf0b48c, ground: 0x6a3420, power: 1.0 },
    recipe: ["open", "narrows", "ground", "pillars", "gates", "squadron", "ground", "narrows"],
    length: 12500,
    speed: 165,
    boss: "crawler",
    bossName: "Sand Crawler",
    seed: 211,
  },
  {
    id: "peaks",
    name: "Frostspire Pass",
    place: "Ysolde, the polar ranges",
    brief: "The passes are watched from the citadel at the top. Weave the ice spires, slip under the sensor beams, and break it.",
    biome: "ice",
    sky: "sky-ice.jpg",
    rock: "tex-snowrock.jpg",
    floor: "ground",
    style: "ice",
    fog: { colour: 0xbfd6e6, near: 700, far: 2700 },
    sun: { colour: 0xfff4e6, at: [0.4, 0.6, -0.6], power: 2.6 },
    ambient: { sky: 0xb4d4f0, ground: 0x4a5a68, power: 1.1 },
    recipe: ["pillars", "narrows", "lasers", "ground", "squadron", "gates", "pillars", "open"],
    length: 13000,
    speed: 170,
    boss: "citadel",
    bossName: "Frost Citadel",
    seed: 307,
  },
  {
    id: "cinder",
    name: "Cinder Reach",
    place: "Morrow, the burning moon",
    brief: "Over the lava fields, where the vents blow without warning. The magma barge at the end feeds their whole fleet: sink it.",
    biome: "lava",
    sky: "sky-lava.jpg",
    rock: "tex-basalt.jpg",
    floor: "ground",
    style: "obsidian",
    fog: { colour: 0x3a1a14, near: 600, far: 2400 },
    sun: { colour: 0xff9a6a, at: [0.3, 0.5, -0.8], power: 2.2 },
    ambient: { sky: 0xc0603a, ground: 0x3a160c, power: 1.35 },
    recipe: ["vents", "ground", "pillars", "narrows", "lasers", "squadron", "vents", "gates"],
    length: 13500,
    speed: 172,
    boss: "magma",
    bossName: "Magma Barge",
    seed: 409,
  },
  {
    id: "dread",
    name: "The Dreadnought",
    place: "High orbit over Halveth",
    brief: "Down the flagship's trench, through its blast doors and gun towers, to the reactor at the heart of it. Everything it has is waiting.",
    biome: "space",
    sky: "sky-space.jpg",
    rock: "tex-asteroid.jpg",
    floor: "hull",
    style: "hull",
    fog: null,
    sun: { colour: 0xdfe8ff, at: [-0.4, 0.6, 0.5], power: 2.4 },
    ambient: { sky: 0x7a8ad6, ground: 0x241a2a, power: 1.0 },
    recipe: ["gates", "lasers", "ground", "narrows", "squadron", "pillars", "gates", "ground"],
    length: 14000,
    speed: 175,
    boss: "core",
    bossName: "Reactor Core",
    seed: 503,
  },
];

export interface Course {
  stage: Stage;
  /** Every piece, nearest first (z falling). */
  pieces: Piece[];
  /** Where the walls close in: from z0 down to z1, either side of the middle at `w`. */
  narrows: { z0: number; z1: number; w: number }[];
  /** Where each stretch starts and what it is, for the tests and the progress bar. */
  segments: { kind: Segment; z0: number; z1: number }[];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** How far it is to a wall either side of the middle at z. */
export function halfWidth(c: Course, z: number): number {
  let w = OPEN_WIDTH;
  for (const n of c.narrows) {
    if (z > n.z0 + 140 || z < n.z1 - 140) continue;
    // In and out over 140 m.
    const into = Math.min(1, (n.z0 + 140 - z) / 140, (z - (n.z1 - 140)) / 140);
    w = Math.min(w, OPEN_WIDTH + (n.w - OPEN_WIDTH) * clamp(into, 0, 1));
  }
  return w;
}

/** How long each kind of stretch is. */
const LENGTH: Record<Segment, number> = { open: 700, rocks: 900, gates: 900, lasers: 760, pillars: 820, narrows: 1000, ground: 900, squadron: 800, vents: 820 };

export function buildCourse(stage: Stage): Course {
  const r = rng(stage.seed);
  const between = (a: number, b: number) => a + (b - a) * r();
  const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const pieces: Piece[] = [];
  const narrows: Course["narrows"] = [];
  const segments: Course["segments"] = [];
  const space = stage.floor === "none";
  const hasGround = stage.floor !== "none";
  let z = -650;
  let last: Segment | null = null;
  let since = 0;

  // A wave of fighters at z.
  const wave = (at: number, n: number, from: "ahead" | "behind") => pieces.push({ kind: "foe", z: at, foe: "fighter", x: between(-60, 60), y: between(30, 90), count: n, from });

  while (z > -stage.length) {
    const t = clamp(-z / stage.length, 0, 1);
    let kind: Segment = pick(stage.recipe);
    if (kind === last) kind = pick(stage.recipe);
    if (kind === last) kind = "open";
    // The first stretch is always an easy one.
    if (segments.length === 0) kind = "open";
    const len = LENGTH[kind];
    const z0 = z, z1 = z - len;
    segments.push({ kind, z0, z1 });

    switch (kind) {
      case "open": {
        wave(z0 - 60, 3 + Math.round(t * 2), "behind");
        if (t > 0.3) wave(z0 - len * 0.6, 3, "ahead");
        // A line of rings that swings about: follow it for the points.
        let x = between(-40, 40), y = between(30, 90);
        for (let k = 0; k < 6; k++) {
          pieces.push({ kind: "ring", z: z0 - 180 - k * 70, x, y });
          x = clamp(x + between(-28, 28), -LANE_X + 20, LANE_X - 20);
          y = clamp(y + between(-18, 18), MIN_Y + 20, MAX_Y - 20);
        }
        break;
      }
      case "rocks": {
        const many = Math.round(34 + t * 34);
        for (let k = 0; k < many; k++) {
          const rr = r() < 0.18 ? between(16, 26) : between(5, 12);
          pieces.push({ kind: "rock", z: z0 - 40 - r() * (len - 80), x: between(-LANE_X - 30, LANE_X + 30), y: between(MIN_Y - 4, MAX_Y + 10), r: rr });
        }
        if (r() < 0.6) wave(z0 - len * 0.4, 3, "ahead");
        break;
      }
      case "gates": {
        const n = 5;
        let x = between(-30, 30), y = between(40, 80);
        for (let k = 0; k < n; k++) {
          const w = Math.round(68 - t * 18), h = Math.round(50 - t * 12);
          if (k > 0) {
            // Each hole is somewhere else, but no further than the ship can get to in time.
            x = clamp(x + between(-55, 55), -LANE_X + w / 2, LANE_X - w / 2);
            y = clamp(y + between(-38, 38), MIN_Y + h / 2, MAX_Y - h / 2);
          }
          pieces.push({ kind: "gate", z: z0 - 120 - k * 165, x, y, w, h });
        }
        break;
      }
      case "lasers": {
        for (let k = 0; k < 6; k++) {
          const at = z0 - 100 - k * 115;
          const sweep = r() < 0.25 + t * 0.4 ? between(14, 28) : 0;
          // Low, middle or high: a beam is gone over or under.
          const y = pick([28, 48, 64, 80, 98]);
          pieces.push({ kind: "laser", z: at, y, sweep, rate: between(1.4, 2.4), phase: r() * 6.28 });
          if (t > 0.45 && r() < 0.35) pieces.push({ kind: "laser", z: at - 6, y: y > 60 ? y - 46 : y + 46, sweep: 0, rate: 0, phase: 0 });
        }
        break;
      }
      case "pillars": {
        const many = Math.round(14 + t * 10);
        const placed: { x: number; z: number; r: number }[] = [];
        for (let tries = 0; placed.length < many && tries < many * 20; tries++) {
          const p = { x: between(-LANE_X - 10, LANE_X + 10), z: z0 - 60 - r() * (len - 120), r: between(6, stage.style === "station" ? 9 : 14) };
          // Never so close that two make a wall the ship can't get between.
          if (placed.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.r + p.r + 34)) continue;
          placed.push(p);
          pieces.push({ kind: "pillar", z: p.z, x: p.x, r: p.r, top: space ? MAX_Y + 40 : between(MAX_Y * 0.55, MAX_Y + 60) });
        }
        if (r() < 0.5) wave(z0 - len * 0.5, 3, "behind");
        break;
      }
      case "narrows": {
        narrows.push({ z0: z0 - 40, z1: z1 + 40, w: NARROW_WIDTH + Math.round((1 - t) * 14) });
        if (hasGround) {
          for (let k = 0; k < 3 + Math.round(t * 3); k++) pieces.push({ kind: "foe", z: z0 - 160 - k * 140, foe: "turret", x: (k % 2 ? 1 : -1) * between(34, 52), y: 0, count: 1, from: "ahead" });
        } else {
          for (let k = 0; k < 4; k++) pieces.push({ kind: "foe", z: z0 - 160 - k * 170, foe: "mine", x: between(-48, 48), y: between(20, 100), count: 1, from: "ahead" });
        }
        wave(z0 - len * 0.55, 3, "ahead");
        break;
      }
      case "ground": {
        if (!hasGround) {
          // In open space, gun platforms float in the lane instead.
          for (let k = 0; k < 5; k++) pieces.push({ kind: "foe", z: z0 - 120 - k * 150, foe: "turret", x: between(-70, 70), y: between(10, 40), count: 1, from: "ahead" });
          break;
        }
        const guns = Math.round(4 + t * 3), tanks = Math.round(2 + t * 2), sams = 1 + Math.round(t * 2);
        for (let k = 0; k < guns; k++) pieces.push({ kind: "foe", z: z0 - 80 - r() * (len - 160), foe: "turret", x: between(-80, 80), y: 0, count: 1, from: "ahead" });
        for (let k = 0; k < tanks; k++) pieces.push({ kind: "foe", z: z0 - 80 - r() * (len - 160), foe: "tank", x: between(-70, 70), y: 0, count: 1, from: "ahead" });
        for (let k = 0; k < sams; k++) pieces.push({ kind: "foe", z: z0 - 200 - r() * (len - 300), foe: "sam", x: pick([-1, 1]) * between(60, 100), y: 0, count: 1, from: "ahead" });
        break;
      }
      case "squadron": {
        wave(z0 - 40, 4 + Math.round(t * 2), "behind");
        wave(z0 - 320, 4, "ahead");
        wave(z0 - 620, 3 + Math.round(t * 3), r() < 0.5 ? "behind" : "ahead");
        break;
      }
      case "vents": {
        const many = Math.round(8 + t * 6);
        for (let k = 0; k < many; k++) pieces.push({ kind: "vent", z: z0 - 60 - (k / many) * (len - 120), x: between(-LANE_X, LANE_X), r: between(12, 18), phase: r() * 3 });
        if (r() < 0.5) wave(z0 - len * 0.4, 3, "ahead");
        break;
      }
    }
    // Something to pick up every other stretch or so: what's needed most, more often.
    if (++since >= 2 && kind !== "gates" && kind !== "lasers") {
      since = 0;
      const what = pick<PickKind>(["shield", "shield", "repair", "spread", "missiles"]);
      pieces.push({ kind: "pickup", z: z1 + 120, x: between(-50, 50), y: between(30, 90), what });
    }
    last = kind;
    z = z1 - 140;
  }

  pieces.sort((a, b) => b.z - a.z);
  return { stage, pieces, narrows, segments };
}

/** Where the boss's fight begins. */
export const arenaOf = (c: Course) => -c.stage.length - 300;
