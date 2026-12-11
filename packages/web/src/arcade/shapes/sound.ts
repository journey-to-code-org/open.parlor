// Shapestorm's sounds and buzzes. Everything is made on the spot with the Web Audio API (no
// recordings to fetch), under the table's sound switch, through one compressor so a screen full of
// blasts gets louder without breaking up; and a phone's buzz for what you should feel, under the
// parlor's vibration setting.
//
// The shards play a tune: each one picked up is the next note up a pentatonic scale from where your
// multiplier stands, so stacking them is a climbing run, and the run falls back when it's halved.
import { loadFeedbackSettings } from "../../feedback/sounds";
import { arcadeAudio } from "../sounds";

let bus: { ctx: AudioContext; in: GainNode } | null = null;
let noise: AudioBuffer | null = null;
/** When each kind of sound last started, to keep a busy screen from piling the same one up. */
const last = new Map<string, number>();

/** The way in to the speakers: a gain, then a compressor. Made once per audio context. */
function out(): { ctx: AudioContext; in: GainNode } | null {
  const ctx = arcadeAudio();
  if (!ctx) return null;
  if (bus?.ctx === ctx) return bus;
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -18;
  squash.knee.value = 12;
  squash.ratio.value = 6;
  squash.attack.value = 0.003;
  squash.release.value = 0.2;
  const gain = ctx.createGain();
  gain.gain.value = 0.9;
  gain.connect(squash).connect(ctx.destination);
  bus = { ctx, in: gain };
  noise = null;
  return bus;
}

function noiseOf(ctx: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  const length = Math.floor(ctx.sampleRate * 1.5);
  noise = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/** Whether a sound of this kind may start now: no more often than every `gap` ms. */
function room(kind: string, gap: number): boolean {
  const now = performance.now();
  if (now - (last.get(kind) ?? -1e9) < gap) return false;
  last.set(kind, now);
  return true;
}

/** A tone: a wave, sliding from one pitch to another, rising fast and falling away. */
function tone(o: { ctx: AudioContext; in: AudioNode }, wave: OscillatorType, from: number, to: number, dur: number, vol: number, at = 0, filter?: { type: BiquadFilterType; freq: number; q?: number }, pan = 0) {
  const t = o.ctx.currentTime + at;
  const osc = o.ctx.createOscillator();
  const g = o.ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(from, t);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.01, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = osc;
  if (filter) {
    const f = o.ctx.createBiquadFilter();
    f.type = filter.type;
    f.frequency.value = filter.freq;
    f.Q.value = filter.q ?? 1;
    node = node.connect(f);
  }
  node.connect(g);
  if (pan && o.ctx.createStereoPanner) {
    const p = o.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p).connect(o.in);
  } else g.connect(o.in);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** A burst of noise through a filter that sweeps: explosions, whooshes, the hiss of a bomb. */
function hiss(o: { ctx: AudioContext; in: AudioNode }, dur: number, vol: number, from: number, to: number, type: BiquadFilterType = "lowpass", at = 0, pan = 0) {
  const t = o.ctx.currentTime + at;
  const src = o.ctx.createBufferSource();
  src.buffer = noiseOf(o.ctx);
  const f = o.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
  const g = o.ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g);
  if (pan && o.ctx.createStereoPanner) {
    const p = o.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p).connect(o.in);
  } else g.connect(o.in);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

/** A minor pentatonic over three octaves from A3: where the shards' run climbs. */
const RUN = [220, 261.63, 293.66, 329.63, 392];
const runNote = (step: number) => RUN[step % RUN.length]! * 2 ** Math.min(3, Math.floor(step / RUN.length));

/** Where across the arena something happened, as left to right in the speakers (gently). */
export const panOf = (x: number, width: number) => ((x / Math.max(1, width)) * 2 - 1) * 0.6;

// ---- The sounds ----------------------------------------------------------------------------------

export const shapestormSound = {
  /** Your guns: a soft, short zap, a few a second at most whatever the fire rate. */
  shoot() {
    const o = out();
    if (!o || !room("shoot", 95)) return;
    tone(o, "square", 1400 + Math.random() * 120, 520, 0.06, 0.05, 0, { type: "bandpass", freq: 1800, q: 2 });
  },
  /** A shape brought down: a thump and a crackle, pitched by what it was. */
  boom(big: number, pan = 0) {
    const o = out();
    if (!o || !room("boom", 28)) return;
    tone(o, "sine", 160 + Math.random() * 40, 45, 0.18, 0.22 * big, 0, undefined, pan);
    hiss(o, 0.22, 0.16 * big, 4200, 300, "lowpass", 0, pan);
  },
  /** A hit that didn't finish it. */
  hit(pan = 0) {
    const o = out();
    if (!o || !room("hit", 40)) return;
    tone(o, "triangle", 900, 600, 0.04, 0.05, 0, undefined, pan);
  },
  /** A shard picked up: the next note of the run, from your multiplier. */
  shard(mult: number) {
    const o = out();
    if (!o || !room("shard", 30)) return;
    const f = runNote(Math.max(0, mult - 1));
    tone(o, "sine", f, f, 0.12, 0.07);
    tone(o, "triangle", f * 2, f * 2, 0.08, 0.025, 0.01);
  },
  /** A well taking a shape in: a low gulp. */
  swallow(pan = 0) {
    const o = out();
    if (!o || !room("swallow", 120)) return;
    tone(o, "sine", 140, 60, 0.2, 0.12, 0, undefined, pan);
  },
  /** A well brought down, or bursting: a deep drop, a long roar, and a shimmer. */
  wellGone(burst: boolean, pan = 0) {
    const o = out();
    if (!o) return;
    tone(o, "sine", burst ? 90 : 120, 28, 0.9, 0.45, 0, undefined, pan);
    hiss(o, 1.1, 0.35, 3000, 120, "lowpass", 0, pan);
    if (!burst) for (let i = 0; i < 5; i++) tone(o, "triangle", runNote(10 + i), runNote(10 + i), 0.15, 0.03, 0.06 * i);
  },
  /** Your ship gone: everything drops out under a long crash. */
  down() {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 420, 40, 0.8, 0.18, 0, { type: "lowpass", freq: 1600 });
    tone(o, "sine", 110, 30, 1.0, 0.4);
    hiss(o, 1.4, 0.4, 6000, 80);
  },
  /** A bomb: a rush up, then a white-out. */
  bomb() {
    const o = out();
    if (!o) return;
    hiss(o, 0.25, 0.25, 300, 8000, "bandpass");
    hiss(o, 1.2, 0.4, 8000, 100, "lowpass", 0.22);
    tone(o, "sine", 70, 30, 1.0, 0.5, 0.2);
  },
  /** A new level: a rising three-note call. */
  level() {
    const o = out();
    if (!o) return;
    [0, 2, 4].forEach((step, i) => tone(o, "square", runNote(step + 5), runNote(step + 5), 0.16, 0.05, i * 0.09, { type: "lowpass", freq: 2400 }));
  },
  /** An extra ship or bomb: a bright arpeggio. */
  extra() {
    const o = out();
    if (!o) return;
    [5, 7, 9, 10].forEach((step, i) => tone(o, "triangle", runNote(step), runNote(step), 0.18, 0.08, i * 0.07));
  },
  /** A crewmate back from the wreck. */
  rescued() {
    const o = out();
    if (!o) return;
    [3, 5, 8].forEach((step, i) => tone(o, "sine", runNote(step), runNote(step), 0.25, 0.09, i * 0.1));
  },
  /** Your ship back after losing one: a soft rising sweep. */
  back() {
    const o = out();
    if (!o) return;
    tone(o, "sine", 300, 900, 0.4, 0.06);
  },
  /** Overflow: a pack sent at you (a two-tone alarm), or one you sent (a whoosh away). */
  incoming() {
    const o = out();
    if (!o || !room("incoming", 400)) return;
    [0, 0.16, 0.32].forEach((at, i) => tone(o, "square", i % 2 ? 660 : 880, i % 2 ? 660 : 880, 0.12, 0.05, at, { type: "lowpass", freq: 3000 }));
  },
  sent() {
    const o = out();
    if (!o) return;
    hiss(o, 0.4, 0.18, 400, 6000, "bandpass");
  },
  /** A shot stopped by a shield, a shell or a snake's tail: a hard metallic tick. */
  clang(pan = 0) {
    const o = out();
    if (!o || !room("clang", 60)) return;
    tone(o, "square", 2400, 1800, 0.05, 0.03, 0, { type: "highpass", freq: 1500 }, pan);
    tone(o, "triangle", 3100, 3100, 0.08, 0.02, 0, undefined, pan);
  },
  /** A gate set off: a rushing sweep, and a chord that climbs with how many it took. */
  gate(caught = 0, pan = 0) {
    const o = out();
    if (!o) return;
    hiss(o, 0.5, 0.25, 800, 5000, "bandpass");
    tone(o, "sawtooth", 110, 440, 0.3, 0.08, 0, { type: "lowpass", freq: 2200 }, pan);
    const top = Math.min(12, 3 + Math.floor(caught / 2));
    [0, 2, 4].forEach((step, i) => tone(o, "triangle", runNote(top + step), runNote(top + step), 0.3, 0.06, 0.04 * i, undefined, pan));
  },
  /** The Lance taking aim: a rising whine for the second and a half before it fires. */
  beamAim(pan = 0) {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 180, 1400, 1.5, 0.05, 0, { type: "bandpass", freq: 900 }, pan);
    tone(o, "sine", 90, 360, 1.5, 0.08, 0, undefined, pan);
  },
  /** The Lance firing: a searing buzz that holds while it sweeps. */
  beam(pan = 0) {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 70, 66, 3, 0.12, 0, { type: "lowpass", freq: 900 }, pan);
    tone(o, "square", 140, 132, 3, 0.04, 0, { type: "lowpass", freq: 1600 }, pan);
    hiss(o, 3, 0.1, 3000, 1500, "bandpass", 0, pan);
  },
  /** A boss arriving: a low swelling drone and a falling siren. */
  bossIn() {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 55, 55, 1.6, 0.18, 0, { type: "lowpass", freq: 400 });
    tone(o, "square", 880, 220, 1.2, 0.05, 0.2, { type: "lowpass", freq: 2400 });
    hiss(o, 1.4, 0.18, 200, 2000, "bandpass");
  },
  /** A boss brought down: the biggest blast there is, then a run up the scale. */
  bossDown() {
    const o = out();
    if (!o) return;
    tone(o, "sine", 80, 22, 1.8, 0.6);
    hiss(o, 2.0, 0.45, 6000, 80);
    for (let i = 0; i < 8; i++) tone(o, "triangle", runNote(5 + i), runNote(5 + i), 0.2, 0.06, 0.5 + i * 0.07);
  },
  /** A boss's ring of bolts going out. */
  volley(pan = 0) {
    const o = out();
    if (!o || !room("volley", 300)) return;
    tone(o, "square", 300, 900, 0.18, 0.05, 0, { type: "lowpass", freq: 2000 }, pan);
  },
  /** A power-up arriving somewhere in the arena: a glint. */
  powerIn(pan = 0) {
    const o = out();
    if (!o) return;
    [0, 0.06, 0.12].forEach((at, i) => tone(o, "sine", runNote(12 + i * 2), runNote(12 + i * 2), 0.12, 0.04, at, undefined, pan));
  },
  /** A power-up taken: a bright rising chord. */
  power() {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 220, 880, 0.35, 0.07, 0, { type: "lowpass", freq: 3000 });
    [7, 9, 12].forEach((step, i) => tone(o, "triangle", runNote(step), runNote(step), 0.25, 0.06, 0.05 + i * 0.05));
  },
  /** A power-up run out: a little falling blip. */
  powerOut() {
    const o = out();
    if (!o) return;
    tone(o, "triangle", 660, 330, 0.2, 0.05);
  },
  /** The last one flying. */
  won() {
    const o = out();
    if (!o) return;
    [0, 2, 4, 5, 7, 10].forEach((step, i) => tone(o, "triangle", runNote(step + 5), runNote(step + 5), 0.3, 0.09, i * 0.11));
  },
};

// ---- The buzzes -----------------------------------------------------------------------------------

let lastBuzz = 0;

/** A buzz on a phone, if it has one and the parlor's vibration setting is on; never more than a few a second. */
function buzz(pattern: number | number[], gap = 180) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (!loadFeedbackSettings().vibrate) return;
  const now = performance.now();
  if (now - lastBuzz < gap) return;
  lastBuzz = now;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* a browser that won't */
  }
}

export const shapestormBuzz = {
  /** Your ship lost: a long heavy one. */
  down: () => buzz([70, 40, 140], 0),
  /** A bomb: two sharp knocks. */
  bomb: () => buzz([35, 30, 50], 0),
  /** A well going, near you or by you. */
  wellGone: () => buzz(40),
  /** Back in after a rescue. */
  rescued: () => buzz([20, 40, 20]),
  /** A pack of invaders sent your way. */
  incoming: () => buzz([15, 60, 15, 60, 15], 0),
  /** A shape about to hit you: the faintest tick, to warn. */
  close: () => buzz(8, 700),
  /** An extra ship or bomb. */
  extra: () => buzz([10, 30, 10]),
};

/** The pieces the sounds are made of, for another game's sounds (Wizard Pinball's) to be made of too. */
export const soundKit = { out, tone, hiss, room, buzz, runNote };
