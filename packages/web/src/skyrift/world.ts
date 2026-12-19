// The places Skyrift is flown in: five missions, and for each planet the shape of its ground.
// Everything here is plain numbers, so the rules (game.ts) and the picture (scene.ts) agree on
// exactly where the ground is.
import { fbm, noise2, ridged, rng } from "./noise";

export type Biome = "space" | "desert" | "ice" | "lava";

export interface Mission {
  id: string;
  name: string;
  /** Where it is, shown under the name. */
  place: string;
  /** What the pilot is told before take-off. */
  brief: string;
  biome: Biome;
  /** The picture all round, in public/skyrift/. */
  sky: string;
  /** The rock laid over the ground (or the asteroids), in public/skyrift/. */
  rock: string;
  /** Half the width of the place: the ship is turned back past it. */
  size: number;
  /** Above this the sky burns the ship (planets only). */
  ceiling: number;
  fog: { colour: number; near: number; far: number } | null;
  sun: { colour: number; at: [number, number, number]; power: number };
  ambient: { sky: number; ground: number; power: number };
  /** What has to be destroyed before the way out opens. */
  objective: { what: string; count: number };
  foes: { fighters: number; turrets: number; tanks: number; sams: number; waves: number };
  asteroids: number;
  boss: boolean;
  seed: number;
}

export const MISSIONS: Mission[] = [
  {
    id: "belt",
    name: "The Outer Belt",
    place: "Kessic Belt, beyond Halveth",
    brief: "Raider beacons are calling ships into the belt. Knock out all four, then make for the jump gate. Mind the rocks: the big ones break.",
    biome: "space",
    sky: "sky-space.jpg",
    rock: "tex-asteroid.jpg",
    size: 3200,
    ceiling: Infinity,
    fog: null,
    sun: { colour: 0xfff1dc, at: [0.5, 0.35, 0.8], power: 2.6 },
    ambient: { sky: 0x8f7bd6, ground: 0x1d2a40, power: 0.9 },
    objective: { what: "raider beacons", count: 4 },
    foes: { fighters: 6, turrets: 0, tanks: 0, sams: 0, waves: 3 },
    asteroids: 520,
    boss: false,
    seed: 11,
  },
  {
    id: "canyon",
    name: "Redstone Canyon",
    place: "Halveth Prime, the dry side",
    brief: "Five shield pylons along the canyon floor keep the raiders' base covered. Fly the canyon, take the pylons down, and get out through the rift. Climb above the rim and the storm will find you.",
    biome: "desert",
    sky: "sky-desert.jpg",
    rock: "tex-sandstone.jpg",
    size: 2600,
    ceiling: 330,
    fog: { colour: 0xd89a72, near: 500, far: 2600 },
    sun: { colour: 0xffd3a0, at: [-0.7, 0.32, -0.55], power: 2.8 },
    ambient: { sky: 0xf0b48c, ground: 0x6a3420, power: 1.0 },
    objective: { what: "shield pylons", count: 5 },
    foes: { fighters: 5, turrets: 10, tanks: 8, sams: 2, waves: 2 },
    asteroids: 0,
    boss: false,
    seed: 23,
  },
  {
    id: "peaks",
    name: "Frostspire",
    place: "Ysolde, the polar ranges",
    brief: "Four radar domes sit on the high peaks, watching the passes. Burn them. Missile batteries hide in the valleys, and the raiders' fighters patrol the ridges.",
    biome: "ice",
    sky: "sky-ice.jpg",
    rock: "tex-snowrock.jpg",
    size: 2800,
    ceiling: 1250,
    fog: { colour: 0xc6e4ee, near: 700, far: 3200 },
    sun: { colour: 0xf2fbff, at: [0.25, 0.3, -0.95], power: 2.4 },
    ambient: { sky: 0xbfe6ff, ground: 0x6b8794, power: 1.15 },
    objective: { what: "radar domes", count: 4 },
    foes: { fighters: 7, turrets: 6, tanks: 0, sams: 6, waves: 3 },
    asteroids: 0,
    boss: false,
    seed: 37,
  },
  {
    id: "cinder",
    name: "Cinder Reach",
    place: "Morrow's Forge, the burning moon",
    brief: "The raiders fuel their fleet from silos on the lava flats. Five silos, five holes in their fleet. Stay off the lava, and watch the volcanoes.",
    biome: "lava",
    sky: "sky-lava.jpg",
    rock: "tex-basalt.jpg",
    size: 2600,
    ceiling: 760,
    fog: { colour: 0x4a1a12, near: 350, far: 2400 },
    sun: { colour: 0xff8a52, at: [0.4, 0.45, 0.7], power: 2.2 },
    ambient: { sky: 0xa0402a, ground: 0x2a0d08, power: 1.0 },
    objective: { what: "fuel silos", count: 5 },
    foes: { fighters: 7, turrets: 8, tanks: 8, sams: 3, waves: 3 },
    asteroids: 0,
    boss: false,
    seed: 41,
  },
  {
    id: "dread",
    name: "The Dreadnought",
    place: "High orbit over Halveth",
    brief: "Their flagship has come for us. Six shield generators ring its hull, and while they stand its reactor is sealed. Bring them down, then put everything you have into the core.",
    biome: "space",
    sky: "sky-space.jpg",
    rock: "tex-asteroid.jpg",
    size: 3400,
    ceiling: Infinity,
    fog: null,
    sun: { colour: 0xfff1dc, at: [-0.4, 0.5, 0.75], power: 2.6 },
    ambient: { sky: 0x8f7bd6, ground: 0x1d2a40, power: 0.9 },
    objective: { what: "shield generators", count: 6 },
    foes: { fighters: 8, turrets: 0, tanks: 0, sams: 0, waves: 4 },
    asteroids: 140,
    boss: true,
    seed: 53,
  },
];

// ---------- The canyon ----------

/** How far the canyon runs from the middle of the place, by angle: a winding loop. */
export function canyonRadius(theta: number): number {
  return 1500 + 330 * Math.sin(2 * theta + 1) + 170 * Math.sin(5 * theta + 0.4) + 60 * Math.sin(9 * theta);
}
function canyonRadiusSlope(theta: number): number {
  return 660 * Math.cos(2 * theta + 1) + 850 * Math.cos(5 * theta + 0.4) + 540 * Math.cos(9 * theta);
}
/** A point on the canyon's line, at an angle, and which way it runs there. */
export function canyonAt(theta: number): { x: number; z: number; dx: number; dz: number } {
  const r = canyonRadius(theta), dr = canyonRadiusSlope(theta);
  const c = Math.cos(theta), s = Math.sin(theta);
  const dx = dr * c - r * s, dz = dr * s + r * c, len = Math.hypot(dx, dz);
  return { x: r * c, z: r * s, dx: dx / len, dz: dz / len };
}
/** How far (x, z) is from the canyon's line, near enough. */
function canyonDistance(x: number, z: number): number {
  const theta = Math.atan2(z, x), r = Math.hypot(x, z);
  const R = canyonRadius(theta), slope = canyonRadiusSlope(theta) / Math.max(1, R);
  return Math.abs(r - R) / Math.sqrt(1 + slope * slope);
}
const smoothstep = (a: number, b: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Ledges, as layered rock wears: `t` 0 to 1 becomes a staircase with rounded steps. */
function terrace(t: number, steps: number): number {
  const s = t * steps, i = Math.floor(s), f = s - i;
  return (i + Math.pow(smoothstep(0.2, 1, f), 3)) / steps;
}

// ---------- The volcanoes ----------

const VOLCANOES: [number, number, number][] = [
  [900, -700, 520], [-1300, 400, 620], [300, 1500, 460], [-500, -1600, 420], [1700, 900, 380],
];

/** How high the lava lies on Cinder Reach. */
export const LAVA_LEVEL = 26;

/** Heights above `cap` are rounded off below it, so there is always sky between the ground and the storm. */
function softCap(h: number, cap: number): number {
  const knee = cap - 60;
  return h < knee ? h : knee + 60 * (1 - Math.exp(-(h - knee) / 60));
}

/** How high the ground is at (x, z). Space has none. */
export function groundHeight(biome: Biome, x: number, z: number): number {
  switch (biome) {
    case "space":
      return -Infinity;
    case "desert": {
      const d = canyonDistance(x, z);
      const wide = 100 + 34 * noise2(x / 420, z / 420, 5);
      const floor = 12 + 6 * fbm(x / 90, z / 90, 3, 9);
      const top = 255 + 34 * fbm(x / 700, z / 700, 4, 3) + 10 * fbm(x / 60, z / 60, 2, 4);
      // Mesas and buttes away from the canyon, and gullies cut into the plateau.
      const butte = Math.max(0, fbm(x / 520, z / 520, 3, 7) - 0.18) * 260;
      const wall = terrace(smoothstep(wide, wide + 120, d + 14 * noise2(x / 40, z / 40, 8)), 5);
      return softCap(floor + (top - floor) * wall + butte * smoothstep(220, 500, d), 290);
    }
    case "ice": {
      const r = ridged(x / 1500, z / 1500, 5, 2);
      const broad = fbm(x / 2600, z / 2600, 2, 6) * 0.5 + 0.5;
      const h = Math.pow(r, 2.2) * 1150 * (0.55 + broad * 0.7) + fbm(x / 80, z / 80, 2, 12) * 8;
      return softCap(Math.max(4, h - 60), 1150);
    }
    case "lava": {
      let h = 70 + 110 * fbm(x / 800, z / 800, 5, 4) + 12 * fbm(x / 60, z / 60, 2, 2);
      for (const [vx, vz, high] of VOLCANOES) {
        const d = Math.hypot(x - vx, z - vz) / (high * 1.6);
        const cone = high * Math.exp(-d * d * 2.2);
        const crater = high * 0.38 * Math.exp(-d * d * 60);
        h += cone - crater;
      }
      return softCap(h, 680);
    }
  }
}

/** The volcanoes' mouths, for the fire they throw. */
export function volcanoTops(): { x: number; y: number; z: number }[] {
  return VOLCANOES.map(([x, z]) => ({ x, z, y: groundHeight("lava", x, z) }));
}

/** Where the mission's targets stand, the same every time. */
export function objectiveSpots(m: Mission): { x: number; y: number; z: number }[] {
  const r = rng(m.seed * 7 + 1), out: { x: number; y: number; z: number }[] = [];
  const n = m.objective.count;
  if (m.biome === "desert") {
    for (let i = 0; i < n; i++) {
      const p = canyonAt(0.9 + (i / n) * Math.PI * 2 * 0.92);
      out.push({ x: p.x, z: p.z, y: groundHeight(m.biome, p.x, p.z) });
    }
  } else if (m.biome === "ice") {
    // The highest point in each of n slices of the place.
    for (let i = 0; i < n; i++) {
      let best = { x: 0, y: -1, z: 0 };
      const a0 = (i / n) * Math.PI * 2;
      for (let k = 0; k < 400; k++) {
        const a = a0 + r() * ((Math.PI * 2) / n), d = 500 + r() * (m.size - 900);
        const x = Math.cos(a) * d, z = Math.sin(a) * d, y = groundHeight(m.biome, x, z);
        if (y > best.y) best = { x, y, z };
      }
      out.push(best);
    }
  } else if (m.biome === "lava") {
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 200; k++) {
        const a = (i / n) * Math.PI * 2 + r() * 0.9, d = 600 + r() * (m.size - 1100);
        const x = Math.cos(a) * d, z = Math.sin(a) * d, y = groundHeight(m.biome, x, z);
        if (y > LAVA_LEVEL + 30 && y < 260) { out.push({ x, y, z }); break; }
        if (k === 199) out.push({ x, y, z });
      }
    }
  } else if (!m.boss) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.6, d = 900 + r() * 900;
      out.push({ x: Math.cos(a) * d, y: (r() - 0.5) * 500, z: Math.sin(a) * d });
    }
  }
  return out;
}

/** Where the ship begins, and which way it is facing (a unit x, z). */
export function startOf(m: Mission): { x: number; y: number; z: number; dx: number; dz: number } {
  if (m.biome === "desert") {
    const p = canyonAt(0.25);
    return { x: p.x, z: p.z, y: groundHeight(m.biome, p.x, p.z) + 70, dx: p.dx, dz: p.dz };
  }
  // The flagship is first seen side-on, its length laid out ahead.
  if (m.boss) return { x: 1900, y: 300, z: 1900, dx: -Math.SQRT1_2, dz: -Math.SQRT1_2 };
  if (m.biome === "space") return { x: 0, y: 0, z: m.size * 0.8, dx: 0, dz: -1 };
  const x = 0, z = m.size * 0.75;
  let y = 0;
  for (let d = -300; d <= 300; d += 30) y = Math.max(y, groundHeight(m.biome, x, z + d));
  return { x, y: Math.min(m.ceiling - 120, y + 160), z, dx: 0, dz: -1 };
}

/** Where the way out opens once the targets are down. */
export function exitOf(m: Mission): { x: number; y: number; z: number } {
  if (m.biome === "desert") {
    const p = canyonAt(0.25 - 0.35);
    return { x: p.x, z: p.z, y: groundHeight(m.biome, p.x, p.z) + 80 };
  }
  if (m.biome === "space") return { x: 0, y: 120, z: m.boss ? 0 : -m.size * 0.6 };
  const x = 0, z = -m.size * 0.55;
  return { x, z, y: Math.min(m.ceiling - 150, groundHeight(m.biome, x, z) + 170) };
}

/** Which way the ground faces at (x, z): a unit vector, up for flat ground. */
export function groundNormal(biome: Biome, x: number, z: number): [number, number, number] {
  const e = 3;
  const dx = (groundHeight(biome, x + e, z) - groundHeight(biome, x - e, z)) / (2 * e);
  const dz = (groundHeight(biome, x, z + e) - groundHeight(biome, x, z - e)) / (2 * e);
  const len = Math.hypot(dx, 1, dz);
  return [-dx / len, 1 / len, -dz / len];
}
