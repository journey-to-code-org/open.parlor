// Shitstorm's own sounds, made by arithmetic: wet ones, and rude ones. Mikey's verdict on the first
// set (recordings from a science-fiction kit) was that they were the wrong feel for the game, wore
// on you, and felt thin; so what you fire is a squirt and not a blaster, what you shoot down goes
// splat, a flush sounds like one, and there is rain and thunder to fly through.
//
// Everything here is a pure function from a seed to a strip of samples (one channel, 44.1 kHz,
// -1 to 1), so the same sound can be made in several versions that differ a little: hearing the
// very same recording forty times a minute is most of what makes a sound wear on you. Nothing here
// touches the browser; arcade/sounds.ts plays what these make.

export const RATE = 44100;
const TAU = Math.PI * 2;

/** A small seeded source of chance, 0 to 1. */
function chance(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const strip = (seconds: number) => new Float32Array(Math.round(seconds * RATE));

/** Hiss through a filter whose pitch moves: `at(t)` is the pitch it lets through at a moment, `sharp` how narrowly. */
function hiss(out: Float32Array, rnd: () => number, kind: "band" | "low" | "high", at: (t: number) => number, sharp: number, loud: (t: number) => number, from = 0) {
  let low = 0;
  let band = 0;
  for (let i = from; i < out.length; i++) {
    const t = (i - from) / RATE;
    const f = 2 * Math.sin((Math.PI * Math.min(at(t), RATE / 6.5)) / RATE);
    const high = rnd() * 2 - 1 - low - band / sharp;
    band += f * high;
    low += f * band;
    out[i]! += (kind === "band" ? band : kind === "low" ? low : high) * loud(t);
  }
}
/** A note whose pitch moves. */
function tone(out: Float32Array, pitch: (t: number) => number, loud: (t: number) => number, from = 0, seconds = Infinity, shape: (phase: number) => number = Math.sin) {
  let phase = 0;
  const start = Math.round(from * RATE);
  const end = Math.min(out.length, start + Math.round(seconds * RATE));
  for (let i = start; i < end; i++) {
    const t = (i - start) / RATE;
    phase += (TAU * pitch(t)) / RATE;
    out[i]! += shape(phase) * loud(t);
  }
}
/** One bubble: a note that rises as it dies, which is what a drop into water sounds like. */
function bubble(out: Float32Array, when: number, pitch: number, loud: number, long = 0.07) {
  tone(
    out,
    (t) => pitch * (1 + 1.3 * (t / long)),
    (t) => loud * Math.min(1, t / 0.003) * Math.exp(-t / (long * 0.45)),
    when,
    long * 2.2,
  );
}
/** Take the top off: what is above `hz` is turned down, twice over. */
function soften(out: Float32Array, hz: number): Float32Array {
  const k = 1 - Math.exp((-TAU * hz) / RATE);
  let a = 0;
  let b = 0;
  for (let i = 0; i < out.length; i++) {
    a += k * (out[i]! - a);
    b += k * (a - b);
    out[i] = b;
  }
  return out;
}
/** Up from nothing in `rise` seconds, then dying away at `fall`. */
const swell = (rise: number, fall: number) => (t: number) => Math.min(1, t / rise) * Math.exp(-t / fall);
/** Make the loudest moment `peak`, and take the click off both ends. */
function finish(out: Float32Array, peak: number): Float32Array {
  let most = 0;
  for (const v of out) most = Math.max(most, Math.abs(v));
  const k = most > 0 ? peak / most : 0;
  const edge = Math.min(220, out.length >> 2);
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * k * Math.min(1, i / 32, (out.length - 1 - i) / edge);
  return out;
}
/** Join a strip's end to its start so it can go round for ever without a click. */
function looped(out: Float32Array, overlap: number): Float32Array {
  const n = Math.round(overlap * RATE);
  const kept = out.length - n;
  const made = new Float32Array(kept);
  for (let i = 0; i < kept; i++) {
    if (i < n) {
      const k = i / n;
      made[i] = out[i]! * Math.sqrt(k) + out[kept + i]! * Math.sqrt(1 - k);
    } else made[i] = out[i]!;
  }
  return made;
}

/** Your shot: a squirt of water. Short, soft and breathy, so it can be heard ten times a second. */
export function squirt(seed: number): Float32Array {
  const rnd = chance(seed + 11);
  const out = strip(0.11);
  const from = 950 + rnd() * 400;
  const to = 2500 + rnd() * 900;
  hiss(out, rnd, "band", (t) => from + (to - from) * Math.min(1, t / 0.05), 2.2, swell(0.004, 0.026 + rnd() * 0.01));
  // The little note a water pistol has under the hiss.
  const note = 560 + rnd() * 160;
  tone(out, (t) => note + 900 * Math.min(1, t / 0.04), (t) => 0.16 * swell(0.003, 0.022)(t));
  return finish(soften(out, 5200), 0.8);
}

/** A hit that didn't kill: a wet tick. */
export function tick(seed: number): Float32Array {
  const rnd = chance(seed + 23);
  const out = strip(0.05);
  hiss(out, rnd, "band", () => 2100 + rnd() * 900, 4, swell(0.001, 0.007));
  bubble(out, 0, 900 + rnd() * 500, 0.35, 0.018);
  return finish(out, 0.7);
}

/** Something small shot down: a thump, a wet slap, and a bubble or two after. */
export function splat(seed: number): Float32Array {
  const rnd = chance(seed + 37);
  const out = strip(0.36);
  const low = 120 + rnd() * 50;
  tone(out, (t) => 52 + (low - 52) * Math.exp(-t / 0.035), (t) => 0.95 * swell(0.002, 0.06)(t));
  const top = 3000 + rnd() * 1500;
  hiss(out, rnd, "low", (t) => 380 + (top - 380) * Math.exp(-t / 0.05), 0.9, (t) => 0.5 * swell(0.002, 0.065 + rnd() * 0.0001)(t));
  const pops = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < pops; i++) bubble(out, 0.05 + rnd() * 0.17, 280 + rnd() * 520, 0.22 + rnd() * 0.12, 0.04 + rnd() * 0.03);
  return finish(out, 0.9);
}

/** Something big shot down, or you: a heavier thump, a long squelch, and it bubbles. */
export function bigSplat(seed: number): Float32Array {
  const rnd = chance(seed + 41);
  const out = strip(0.85);
  tone(out, (t) => 38 + 80 * Math.exp(-t / 0.06), (t) => swell(0.003, 0.14)(t));
  hiss(out, rnd, "low", (t) => 240 + 2600 * Math.exp(-t / 0.09), 0.9, (t) => 0.6 * swell(0.003, 0.15)(t));
  // The squelch: what is left, wobbling.
  const wobble = 14 + rnd() * 8;
  hiss(out, rnd, "band", (t) => 650 * (1 + 0.45 * Math.sin(TAU * wobble * t)) * Math.exp(-t / 0.5), 3, (t) => 0.45 * swell(0.04, 0.16)(t), Math.round(0.05 * RATE));
  for (let i = 0; i < 6; i++) bubble(out, 0.1 + rnd() * 0.55, 190 + rnd() * 420, 0.2 + rnd() * 0.14, 0.05 + rnd() * 0.04);
  return finish(out, 0.92);
}

/** A medal picked up: one drop into water. `sample` plays it higher for each one in a row. */
export function plop(seed: number): Float32Array {
  const rnd = chance(seed + 53);
  const out = strip(0.2);
  bubble(out, 0, 520 + rnd() * 60, 0.9, 0.075);
  bubble(out, 0.012, 1040 + rnd() * 120, 0.18, 0.05);
  return finish(out, 0.85);
}

/** Losing the run of medals: the drop, backwards. */
export function droop(): Float32Array {
  const out = strip(0.3);
  tone(out, (t) => 620 * Math.exp(-t / 0.12), (t) => swell(0.004, 0.09)(t));
  return finish(out, 0.8);
}

/** A power-up, or a flush picked up: filling up, glug glug glug. `step` is how far the pitch climbs each time. */
export function glug(step: number): Float32Array {
  const out = strip(0.5);
  for (let i = 0; i < 4; i++) bubble(out, i * 0.085, 260 * Math.pow(step, i), 0.8, 0.07);
  return finish(out, 0.85);
}

/** The flush: the lever, the rush going round and down, and the gurgle at the end of it. */
export function flush(): Float32Array {
  const rnd = chance(71);
  const out = strip(2.5);
  // The lever, down and back.
  for (const [when, pitch] of [[0, 1300], [0.075, 900]] as const) tone(out, () => pitch, (t) => 0.5 * swell(0.001, 0.008)(t), when, 0.05);
  // The rush: it goes round faster as it goes down.
  let turn = 0;
  let last = 0;
  hiss(
    out,
    rnd,
    "band",
    (t) => {
      turn += TAU * (3.5 + 6 * Math.min(1, t / 1.5)) * (t - last);
      last = t;
      return (520 + 2100 * Math.exp(-t / 0.75)) * (1 + 0.33 * Math.sin(turn));
    },
    1.3,
    (t) => Math.min(1, t / 0.07) * (t < 1.15 ? 1 : Math.exp(-(t - 1.15) / 0.3)),
    Math.round(0.05 * RATE),
  );
  // The weight of water under it.
  hiss(out, rnd, "low", () => 170, 0.8, (t) => 0.8 * Math.min(1, t / 0.1) * Math.exp(-t / 0.8), Math.round(0.05 * RATE));
  // And the gurgle, going down the pipe.
  for (let i = 0; i < 9; i++) bubble(out, 1.35 + i * 0.105 + rnd() * 0.04, 470 - i * 30 + rnd() * 40, 0.42 - i * 0.025, 0.06);
  return finish(soften(out, 7000), 0.92);
}

/**
 * A raspberry: a low rattle that can't hold its pitch. `from` and `to` are where its pitch starts
 * and ends, and `flap` how unsteady it is. It is the rudest sound the game has, and it is saved
 * for when you are hit, when the fan arrives, and when it is all over.
 */
export function raspberry(seconds: number, from: number, to: number, flap: number, seed: number): Float32Array {
  const rnd = chance(seed + 83);
  const out = strip(seconds);
  let phase = 0;
  let drift = 0;
  let low = 0;
  let band = 0;
  let flutter = 1;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const along = t / seconds;
    // It wanders off its pitch and is pulled back.
    drift += (rnd() - 0.5) * 0.018 * flap - drift * 0.004;
    const pitch = (from + (to - from) * along) * (1 + drift);
    phase += pitch / RATE;
    if (phase >= 1) {
      phase -= 1;
      // Each flap is a little louder or softer than the last.
      flutter = 1 - flap * 0.5 * rnd();
    }
    // A flap is a quick puff: sharp at the front, gone by half way.
    const puff = Math.exp(-phase * 7) * flutter;
    // Through a mouth: the buzz is rounded off.
    const f = 2 * Math.sin((Math.PI * (420 + 260 * (1 - along))) / RATE);
    const high = puff - low - band / 1.4;
    band += f * high;
    low += f * band;
    out[i] = (low * 0.8 + band * 0.5) * Math.min(1, t / 0.012) * Math.min(1, (seconds - t) / 0.09);
  }
  // Take out what doesn't move the air (the puffs are all one way).
  let mean = 0;
  for (let i = 0; i < out.length; i++) {
    mean += (out[i]! - mean) * 0.002;
    out[i] = out[i]! - mean;
  }
  return finish(out, 0.9);
}

/** A gull, diving: one hard cry, falling. */
export function squawk(seed: number): Float32Array {
  const rnd = chance(seed + 97);
  const out = strip(0.3);
  const top = 1900 + rnd() * 500;
  const rasp = 60 + rnd() * 25;
  let buzz = 0;
  tone(
    out,
    (t) => {
      buzz += (TAU * rasp) / RATE;
      return (850 + (top - 850) * Math.exp(-t / 0.11)) * (1 + 0.1 * Math.sin(buzz));
    },
    (t) => swell(0.012, 0.085)(t),
    0,
    Infinity,
    // Not a pure note: a throat.
    (p) => Math.tanh(2.6 * (Math.sin(p) + 0.45 * Math.sin(2 * p) + 0.25 * Math.sin(3 * p))),
  );
  return finish(out, 0.75);
}

/** Thunder: the crack, and then the sky rolling it about. */
export function thunder(seed: number): Float32Array {
  const rnd = chance(seed + 101);
  const out = strip(3.4);
  hiss(out, rnd, "band", () => 1900, 0.8, (t) => 0.3 * swell(0.002, 0.03)(t));
  // The roll: several bumps, each later and softer than the last.
  const bumps = Array.from({ length: 6 }, (_, i) => ({ at: i === 0 ? 0.02 : 0.12 + rnd() * 1.5, size: (0.5 + rnd() * 0.5) / (1 + i * 0.35), long: 0.28 + rnd() * 0.5 }));
  hiss(out, rnd, "low", (t) => 95 + 130 * Math.exp(-t / 0.5), 0.75, (t) => {
    let loud = 0;
    for (const b of bumps) if (t > b.at) loud += b.size * Math.min(1, (t - b.at) / 0.03) * Math.exp(-(t - b.at) / b.long);
    return loud * Math.min(1, (3.4 - t) / 0.6);
  });
  return finish(soften(out, 4000), 0.9);
}

/** Rain, going round: a steady hiss, never quite even, with a drop landing near you now and then. */
export function rainLoop(): Float32Array {
  const rnd = chance(113);
  const out = strip(5.2);
  let gust = 1;
  hiss(out, rnd, "band", () => 2400, 0.8, () => {
    gust += (rnd() - 0.5) * 0.004 - (gust - 1) * 0.0006;
    return 0.5 * gust;
  });
  for (let i = 0; i < 26; i++) bubble(out, 0.2 + rnd() * 4.3, 1500 + rnd() * 2600, 0.05 + rnd() * 0.07, 0.012 + rnd() * 0.012);
  return finish(looped(soften(out, 4200), 0.6), 0.6);
}

/** Wind, going round: the fan is on. */
export function windLoop(): Float32Array {
  const rnd = chance(127);
  const out = strip(6.6);
  const round = 6.0;
  hiss(out, rnd, "band", (t) => 430 * (1 + 0.4 * Math.sin((TAU * 2 * t) / round) + 0.2 * Math.sin((TAU * 5 * t) / round)), 2.2, (t) => 0.7 + 0.3 * Math.sin((TAU * 3 * t) / round + 1));
  // And the blades, beating.
  hiss(out, rnd, "low", () => 140, 1, (t) => 0.9 * (0.55 + 0.45 * Math.sin((TAU * 54 * t) / round)));
  return finish(looped(soften(out, 1800), 0.6), 0.7);
}

/** What a big open sky does to a bang: it comes back, duller, for a second and a half. Two of these, one for each ear. */
export function echoes(seed: number): Float32Array {
  const rnd = chance(seed + 131);
  const out = strip(1.7);
  let dull = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    // The later it comes back, the duller it is.
    const k = 0.08 + 0.6 * Math.exp(-t / 0.3);
    dull += k * ((rnd() * 2 - 1) - dull);
    out[i] = dull * Math.exp(-t / 0.36) * Math.min(1, t / 0.004);
  }
  return finish(out, 0.9);
}

/** How many versions there are of the sounds that have several. */
export const STORM_VERSIONS = { squirt: 5, tick: 4, splat: 6, bigSplat: 3, squawk: 3, thunder: 3 } as const;

/**
 * Every sound made here, by the name it is played under, as the making of it: so they can be made
 * one at a time, between frames, and not all at once while a game is starting.
 */
export function stormRecipes(): Record<string, () => Float32Array> {
  const recipes: Record<string, () => Float32Array> = {};
  const several: Record<keyof typeof STORM_VERSIONS, (seed: number) => Float32Array> = { squirt, tick, splat, bigSplat, squawk, thunder };
  // The ones heard first and most go first.
  for (const kind of ["squirt", "splat", "tick", "bigSplat", "squawk", "thunder"] as const) for (let v = 0; v < STORM_VERSIONS[kind]; v++) recipes[`${kind}${v}`] = () => several[kind](v);
  recipes.plop = () => plop(0);
  recipes.droop = droop;
  recipes.glug = () => glug(1.19);
  recipes.glugLow = () => glug(1.09);
  recipes.flush = flush;
  // When you are hit: short, and falling. When the fan arrives: long, low and unsteady. When it is over: slow, and running out.
  recipes.raspberry = () => raspberry(0.5, 150, 70, 1, 1);
  recipes.raspberryFan = () => raspberry(1.4, 62, 96, 1.5, 2);
  recipes.raspberryOver = () => raspberry(1.9, 120, 32, 0.8, 3);
  recipes.rainLoop = rainLoop;
  recipes.windLoop = windLoop;
  return recipes;
}
