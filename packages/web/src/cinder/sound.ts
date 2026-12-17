// Cinderkeep's sound. Nothing is a recording: every effect and every note of the score is made on
// the spot from oscillators and noise, so the game carries no sound files and they are there offline.
//
// - Effects are built in layers (a thump, a crack and a ring for a blow that lands), placed left or
//   right by where they happen on the screen, and sent through an echo made for a stone hall.
// - The score is written here as chords and patterns and played by a small sequencer. It has three
//   moods: alone in the keep, a fight (an ambush), and the Keeper. It changes mood on the bar, and
//   each level plays it in a key of its own.
// - Under both: wind, a drip now and then, his footsteps, a torch's crackle when one is near, and a
//   heartbeat when he is down to his last heart.
//
// It goes through the parlor's own output chain and keeps to its sound setting. The two volumes
// (score, effects) are the player's, kept on the device.
import { loadFeedbackSettings, output } from "../feedback/sounds";
import type { Fx, Sim } from "./sim";

export interface Mix { music: number; sfx: number }
const MIX_AT = "cinder:sound";
export function loadMix(): Mix {
  try {
    const kept = JSON.parse(localStorage.getItem(MIX_AT) ?? "null") as Partial<Mix> | null;
    const level = (v: unknown, otherwise: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : otherwise);
    return { music: level(kept?.music, 0.7), sfx: level(kept?.sfx, 0.9) };
  } catch {
    return { music: 0.7, sfx: 0.9 };
  }
}

/** Where a sound happens: -1 hard left to 1 hard right, and how near (1 on screen, falling away off it). */
export interface Place { pan: number; near: number }
const HERE: Place = { pan: 0, near: 1 };

export type Mood = 0 | 1 | 2;
const TEMPO = [80, 108, 132];
/** The chords, a bar each, as semitones above the level's root: i VI III VII i iv VI V. */
const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5], [0, 3, 7], [5, 8, 12], [-4, 0, 3], [-5, -1, 2]];
/** The notes the bell wanders over when he is alone: the minor pentatonic, two octaves. */
const WANDER = [0, 3, 5, 7, 10, 12, 15, 17];
/** A root for each level in turn (MIDI notes: D, C, F, E, G, A, B flat). */
const ROOTS = [38, 36, 41, 40, 43, 45, 34];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * Everything that makes sound, on any audio context: the live one, or one that renders to a buffer
 * (which is how the score can be listened to, and checked, without playing).
 */
export function createEngine(ctx: BaseAudioContext, mix: Mix) {
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(output(ctx));
  const sfxBus = ctx.createGain(), musicBus = ctx.createGain();
  sfxBus.connect(master); musicBus.connect(master);
  const setMix = (now: Mix) => { sfxBus.gain.value = 0.55 * now.sfx; musicBus.gain.value = 0.42 * now.music; };
  setMix(mix);

  // The hall: an echo made from decaying noise, duller the longer it rings.
  const hall = ctx.createConvolver();
  {
    const seconds = 2.8, buffer = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let smooth = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / ctx.sampleRate, keep = Math.min(0.9, 0.35 + t * 0.3);
        smooth = smooth * keep + (Math.random() * 2 - 1) * (1 - keep);
        data[i] = smooth * Math.exp(-t * 2.1) * (t < 0.012 ? t / 0.012 : 1) * 2.4;
      }
    }
    hall.buffer = buffer;
  }
  const hallOut = ctx.createGain();
  hallOut.gain.value = 0.5;
  hall.connect(hallOut).connect(master);

  // A repeat for the plucked notes, a dotted eighth behind.
  const repeat = ctx.createDelay(1.5), repeatBack = ctx.createGain(), repeatTone = ctx.createBiquadFilter();
  repeat.delayTime.value = 0.42; repeatBack.gain.value = 0.36; repeatTone.type = "lowpass"; repeatTone.frequency.value = 2200;
  repeat.connect(repeatTone).connect(repeatBack).connect(repeat);
  repeatTone.connect(musicBus);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const data = noise.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; }

  /** Somewhere for a sound to go: into a bus, placed left or right, with some of it sent to the hall. */
  function into(bus: AudioNode, place: Place = HERE, wet = 0.25): AudioNode {
    const input = ctx.createGain();
    input.gain.value = place.near;
    let last: AudioNode = input;
    if (place.pan && typeof ctx.createStereoPanner === "function") { const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, place.pan)); input.connect(pan); last = pan; }
    last.connect(bus);
    if (wet > 0) { const send = ctx.createGain(); send.gain.value = wet; last.connect(send).connect(hall); }
    return input;
  }

  interface Tone { type?: OscillatorType; from: number; to?: number; at: number; for: number; gain: number; rise?: number; detune?: number }
  function tone(dest: AudioNode, o: Tone) {
    const osc = ctx.createOscillator(), g = ctx.createGain(), rise = o.rise ?? 0.004;
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(o.from, o.at);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), o.at + o.for);
    if (o.detune) osc.detune.value = o.detune;
    g.gain.setValueAtTime(0.0001, o.at);
    g.gain.exponentialRampToValueAtTime(o.gain, o.at + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, o.at + o.for);
    osc.connect(g).connect(dest);
    osc.start(o.at); osc.stop(o.at + o.for + 0.03);
    return osc;
  }
  interface Hiss { kind?: BiquadFilterType; from: number; to?: number; q?: number; at: number; for: number; gain: number; rise?: number }
  function hiss(dest: AudioNode, o: Hiss) {
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain(), rise = o.rise ?? 0.003;
    src.buffer = noise; src.loop = true;
    filter.type = o.kind ?? "bandpass"; filter.Q.value = o.q ?? 1;
    filter.frequency.setValueAtTime(o.from, o.at);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), o.at + o.for);
    g.gain.setValueAtTime(0.0001, o.at);
    g.gain.exponentialRampToValueAtTime(o.gain, o.at + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, o.at + o.for);
    src.connect(filter).connect(g).connect(dest);
    src.start(o.at, Math.random() * 1.5); src.stop(o.at + o.for + 0.03);
  }
  /** Struck metal: a handful of partials that don't line up, the high ones dying first. */
  function metal(dest: AudioNode, f: number, at: number, ring: number, gain: number) {
    [1, 2.76, 5.4, 8.93].forEach((ratio, i) => tone(dest, { type: i ? "sine" : "triangle", from: f * ratio, at, for: ring / (1 + i * 0.7), gain: gain / (1 + i * 0.8) }));
  }
  /** A bell: one sine bent by another, the bend dying away. */
  function bell(dest: AudioNode, f: number, at: number, ring: number, gain: number, bright = 3) {
    const carrier = ctx.createOscillator(), bend = ctx.createOscillator(), depth = ctx.createGain(), g = ctx.createGain();
    carrier.frequency.value = f; bend.frequency.value = f * 3.01;
    depth.gain.setValueAtTime(f * bright, at); depth.gain.exponentialRampToValueAtTime(1, at + ring * 0.6);
    bend.connect(depth).connect(carrier.frequency);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    carrier.connect(g).connect(dest);
    carrier.start(at); bend.start(at); carrier.stop(at + ring + 0.03); bend.stop(at + ring + 0.03);
  }
  const notes = (dest: AudioNode, list: number[], at: number, step: number, ring: number, gain: number) => list.forEach((f, i) => bell(dest, f, at + i * step, ring, gain));

  // ---------- Effects ----------

  let gemRun = 0, gemAt = -9, stepFoot = 0;
  const EFFECTS: Record<string, (d: AudioNode, t: number, n: number) => void> = {
    // The harder his legs have grown, the higher the note he leaves on.
    jump: (d, t, n) => { const f = 190 * (1 + Math.min(18, Math.max(0, n - 1.75)) * 0.07); tone(d, { type: "triangle", from: f, to: f * 1.9, at: t, for: 0.13, gain: 0.16 }); hiss(d, { from: 500, to: 1800, at: t, for: 0.1, gain: 0.07 }); },
    jump2: (d, t) => { tone(d, { type: "triangle", from: 420, to: 990, at: t, for: 0.15, gain: 0.14 }); hiss(d, { kind: "highpass", from: 2500, to: 7000, at: t, for: 0.18, gain: 0.07 }); bell(d, 1320, t + 0.03, 0.3, 0.05); },
    land: (d, t) => { tone(d, { from: 110, to: 50, at: t, for: 0.1, gain: 0.25 }); hiss(d, { kind: "lowpass", from: 700, to: 200, at: t, for: 0.08, gain: 0.12 }); },
    step: (d, t) => { stepFoot ^= 1; hiss(d, { kind: "lowpass", from: stepFoot ? 520 : 640, to: 180, at: t, for: 0.06, gain: 0.07 }); tone(d, { from: stepFoot ? 95 : 82, to: 55, at: t, for: 0.05, gain: 0.06 }); },
    roll: (d, t) => { hiss(d, { from: 1400, to: 300, at: t, for: 0.28, gain: 0.14, rise: 0.04 }); tone(d, { from: 140, to: 70, at: t, for: 0.2, gain: 0.08 }); },
    swing: (d, t, n) => { const big = n === 2; hiss(d, { from: big ? 500 : 900, to: big ? 2600 : 3800, q: 1.6, at: t, for: big ? 0.11 : 0.07, gain: big ? 0.26 : 0.18, rise: 0.02 }); hiss(d, { from: big ? 2600 : 3800, to: 700, q: 1.6, at: t + (big ? 0.1 : 0.06), for: 0.1, gain: big ? 0.2 : 0.13 }); },
    hit: (d, t, n) => { tone(d, { from: 170, to: 48, at: t, for: 0.14, gain: 0.4 }); hiss(d, { kind: "highpass", from: 1800, at: t, for: 0.05, gain: 0.3 }); metal(d, 620 + n * 60, t, 0.18, 0.07); },
    slain: (d, t) => { for (let i = 0; i < 5; i++) hiss(d, { from: 2400 - i * 320, q: 6, at: t + i * 0.045, for: 0.05, gain: 0.22 }); tone(d, { from: 130, to: 40, at: t + 0.05, for: 0.32, gain: 0.3 }); hiss(d, { kind: "lowpass", from: 900, to: 150, at: t + 0.1, for: 0.35, gain: 0.12 }); },
    clang: (d, t) => metal(d, 880, t, 0.5, 0.16),
    parry: (d, t) => { metal(d, 1175, t, 0.9, 0.2); metal(d, 1760, t + 0.02, 0.7, 0.08); hiss(d, { kind: "highpass", from: 5000, at: t, for: 0.06, gain: 0.15 }); },
    ouch: (d, t) => { tone(d, { from: 120, to: 42, at: t, for: 0.22, gain: 0.45 }); tone(d, { type: "sawtooth", from: 330, to: 110, at: t, for: 0.2, gain: 0.14 }); hiss(d, { from: 900, to: 250, at: t, for: 0.12, gain: 0.18 }); },
    died: (d, t) => { [0, 1, 2, 3].forEach((i) => { tone(d, { type: "sawtooth", from: hz(62 - i * 4), to: hz(60 - i * 4), at: t + i * 0.22, for: 0.5, gain: 0.12 }); tone(d, { from: hz(38 - i * 4), at: t + i * 0.22, for: 0.6, gain: 0.25 }); }); },
    fell: (d, t) => { tone(d, { from: 620, to: 70, at: t, for: 0.7, gain: 0.2 }); hiss(d, { from: 3000, to: 300, at: t, for: 0.7, gain: 0.1 }); },
    respawn: (d, t) => notes(d, [hz(62), hz(69), hz(74)], t, 0.09, 0.7, 0.1),
    swipe: (d, t) => { hiss(d, { from: 700, to: 2400, q: 2, at: t, for: 0.07, gain: 0.16, rise: 0.02 }); hiss(d, { from: 2400, to: 500, q: 2, at: t + 0.06, for: 0.1, gain: 0.12 }); },
    loose: (d, t) => { tone(d, { type: "sawtooth", from: 520, to: 180, at: t, for: 0.09, gain: 0.14 }); hiss(d, { kind: "highpass", from: 3500, to: 1500, at: t, for: 0.22, gain: 0.09 }); },
    spit: (d, t) => { tone(d, { type: "sawtooth", from: 150, to: 480, at: t, for: 0.16, gain: 0.14 }); hiss(d, { from: 600, to: 1600, q: 4, at: t, for: 0.14, gain: 0.1 }); },
    splat: (d, t) => { hiss(d, { kind: "lowpass", from: 1400, to: 200, at: t, for: 0.16, gain: 0.2 }); tone(d, { from: 200, to: 70, at: t, for: 0.1, gain: 0.14 }); },
    leap: (d, t) => { tone(d, { type: "square", from: 130, to: 420, at: t, for: 0.2, gain: 0.08 }); hiss(d, { from: 600, to: 2200, at: t, for: 0.2, gain: 0.08 }); },
    warn: (d, t) => { tone(d, { type: "square", from: 740, at: t, for: 0.07, gain: 0.07 }); tone(d, { type: "square", from: 740, at: t + 0.1, for: 0.07, gain: 0.07 }); },
    charge: (d, t) => { tone(d, { type: "sawtooth", from: 55, to: 220, at: t, for: 0.6, gain: 0.22, rise: 0.2 }); hiss(d, { kind: "lowpass", from: 200, to: 1200, at: t, for: 0.6, gain: 0.14, rise: 0.2 }); },
    slam: (d, t) => { tone(d, { from: 95, to: 28, at: t, for: 0.6, gain: 0.7 }); hiss(d, { kind: "lowpass", from: 1800, to: 90, at: t, for: 0.5, gain: 0.35 }); for (let i = 0; i < 4; i++) hiss(d, { from: 900 + i * 500, q: 5, at: t + 0.12 + i * 0.07, for: 0.06, gain: 0.08 }); },
    crash: (d, t) => { tone(d, { from: 80, to: 26, at: t, for: 0.5, gain: 0.7 }); hiss(d, { kind: "lowpass", from: 2600, to: 120, at: t, for: 0.6, gain: 0.4 }); metal(d, 310, t, 0.5, 0.08); },
    roar: (d, t) => { [0, 7, 13].forEach((cents, i) => tone(d, { type: "sawtooth", from: 150 - i * 20, to: 58, at: t, for: 1.1, gain: 0.2, rise: 0.08, detune: cents * 10 })); hiss(d, { from: 500, to: 180, q: 0.6, at: t, for: 1.1, gain: 0.2, rise: 0.1 }); },
    poof: (d, t) => { hiss(d, { from: 400, to: 2200, at: t, for: 0.2, gain: 0.12, rise: 0.03 }); tone(d, { from: 240, to: 520, at: t, for: 0.15, gain: 0.05 }); },
    creak: (d, t) => { tone(d, { type: "sawtooth", from: 92, to: 74, at: t, for: 0.36, gain: 0.1, rise: 0.05 }); hiss(d, { from: 320, q: 9, at: t, for: 0.3, gain: 0.1 }); },
    // Gems picked up one after another climb a scale.
    "got-gem": (d, t) => { gemRun = t - gemAt < 1.3 ? Math.min(gemRun + 1, WANDER.length - 1) : 0; gemAt = t; const f = hz(86 + WANDER[gemRun]!); bell(d, f, t, 0.5, 0.11, 2); bell(d, f * 1.5, t + 0.05, 0.4, 0.06, 2); },
    "got-heart": (d, t) => notes(d, [hz(72), hz(76), hz(79)], t, 0.06, 0.6, 0.11),
    "got-heartUp": (d, t) => { notes(d, [hz(72), hz(76), hz(79), hz(84), hz(88)], t, 0.08, 1, 0.11); tone(d, { from: hz(48), at: t, for: 1, gain: 0.16, rise: 0.1 }); },
    "got-key": (d, t) => { metal(d, 1560, t, 0.5, 0.1); metal(d, 2090, t + 0.09, 0.6, 0.1); },
    "got-feather": (d, t) => { notes(d, [hz(76), hz(79), hz(83), hz(88)], t, 0.1, 1.1, 0.1); hiss(d, { kind: "highpass", from: 3000, to: 9000, at: t, for: 0.8, gain: 0.06, rise: 0.3 }); },
    "got-blade": (d, t) => { metal(d, 440, t, 1.2, 0.18); notes(d, [hz(57), hz(64), hz(69), hz(76)], t + 0.05, 0.09, 1, 0.1); hiss(d, { from: 800, to: 5000, at: t, for: 0.5, gain: 0.1, rise: 0.25 }); },
    checkpoint: (d, t) => { hiss(d, { kind: "lowpass", from: 500, to: 2600, at: t, for: 0.5, gain: 0.14, rise: 0.2 }); [hz(57), hz(64), hz(69), hz(73)].forEach((f, i) => tone(d, { type: "triangle", from: f, at: t + i * 0.07, for: 1.3, gain: 0.07, rise: 0.15 })); },
    unlock: (d, t) => { tone(d, { type: "square", from: 190, to: 140, at: t, for: 0.07, gain: 0.2 }); for (let i = 0; i < 5; i++) metal(d, 1400 + (i % 2) * 300, t + 0.12 + i * 0.05, 0.12, 0.05); tone(d, { from: 90, to: 45, at: t + 0.4, for: 0.4, gain: 0.35 }); },
    ambush: (d, t) => { tone(d, { from: 80, to: 30, at: t, for: 0.6, gain: 0.7 }); metal(d, 220, t, 0.7, 0.14); [hz(50), hz(56)].forEach((f) => tone(d, { type: "sawtooth", from: f, at: t + 0.25, for: 0.7, gain: 0.12, rise: 0.05 })); },
    wave: (d, t) => { [hz(50), hz(56)].forEach((f) => tone(d, { type: "sawtooth", from: f, at: t, for: 0.5, gain: 0.1, rise: 0.04 })); tone(d, { from: 70, to: 40, at: t, for: 0.3, gain: 0.3 }); },
    cleared: (d, t) => { notes(d, [hz(62), hz(66), hz(69), hz(74)], t, 0.1, 1.2, 0.11); tone(d, { from: hz(38), at: t, for: 1.2, gain: 0.2, rise: 0.05 }); },
    bossStart: (d, t) => { tone(d, { from: 60, to: 28, at: t, for: 1.4, gain: 0.7, rise: 0.02 }); [hz(38), hz(44), hz(45)].forEach((f, i) => tone(d, { type: "sawtooth", from: f, at: t + 0.1, for: 1.6, gain: 0.12, rise: 0.5, detune: i * 6 })); hiss(d, { kind: "lowpass", from: 150, to: 900, at: t, for: 1.4, gain: 0.2, rise: 0.8 }); },
    bossDown: (d, t) => { tone(d, { from: 90, to: 22, at: t, for: 1.6, gain: 0.7 }); hiss(d, { kind: "lowpass", from: 3000, to: 60, at: t, for: 1.5, gain: 0.35 }); notes(d, [hz(62), hz(66), hz(69), hz(74), hz(78), hz(81)], t + 0.5, 0.13, 1.6, 0.12); },
    spent: (d, t) => { tone(d, { type: "triangle", from: 900, to: 140, at: t, for: 0.6, gain: 0.14 }); notes(d, [hz(79), hz(74), hz(67)], t, 0.1, 0.5, 0.08); },
    won: (d, t) => { notes(d, [hz(62), hz(66), hz(69), hz(74), hz(78), hz(81), hz(86)], t, 0.12, 1.8, 0.13); [hz(38), hz(45), hz(50)].forEach((f) => tone(d, { type: "triangle", from: f, at: t, for: 2.4, gain: 0.14, rise: 0.2 })); },
    drip: (d, t) => { const f = 1200 + Math.random() * 900; tone(d, { from: f, to: f * 1.6, at: t, for: 0.05, gain: 0.05 }); },
    crackle: (d, t) => hiss(d, { from: 2000 + Math.random() * 3000, q: 8, at: t, for: 0.02 + Math.random() * 0.03, gain: 0.05 }),
    heartbeat: (d, t) => { tone(d, { from: 62, to: 40, at: t, for: 0.12, gain: 0.3 }); tone(d, { from: 58, to: 38, at: t + 0.17, for: 0.14, gain: 0.22 }); },
  };
  /** How much of each effect goes to the hall: the big ones ring, the close ones stay dry. */
  const WET: Record<string, number> = { step: 0.1, slam: 0.6, crash: 0.6, roar: 0.7, bossStart: 0.7, bossDown: 0.7, ambush: 0.6, drip: 0.9, clang: 0.5, parry: 0.6, checkpoint: 0.5, won: 0.6, died: 0.5, "got-gem": 0.35 };
  function effect(name: string, place: Place = HERE, n = 0, at = ctx.currentTime + 0.005) {
    EFFECTS[name]?.(into(sfxBus, place, WET[name] ?? 0.25), at, n);
  }

  // ---------- The score ----------

  let mood: Mood = 0, wanted: Mood = 0, root = ROOTS[0]!, step = 0, next = 0, seed = 7;
  const chance = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const dry = into(musicBus, HERE, 0.2), roomy = into(musicBus, HERE, 0.7), echoed = ctx.createGain();
  echoed.connect(musicBus); echoed.connect(repeat);

  function pad(chord: number[], at: number, bar: number) {
    const open = mood === 0 ? 700 : mood === 1 ? 1300 : 1900;
    const filter = ctx.createBiquadFilter(), g = ctx.createGain();
    filter.type = "lowpass"; filter.frequency.setValueAtTime(open * 0.6, at); filter.frequency.linearRampToValueAtTime(open, at + bar * 0.5); filter.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(mood === 0 ? 0.075 : 0.05, at + bar * 0.3); g.gain.linearRampToValueAtTime(0.0001, at + bar * 1.15);
    filter.connect(g).connect(roomy);
    for (const semi of chord) for (const cents of [-7, 7]) { const osc = ctx.createOscillator(); osc.type = "sawtooth"; osc.frequency.value = hz(root + 24 + semi); osc.detune.value = cents; osc.connect(filter); osc.start(at); osc.stop(at + bar * 1.2); }
  }
  function bass(semi: number, at: number, len: number, accent: number) {
    const f = hz(root + semi);
    if (mood === 0) { tone(dry, { type: "triangle", from: f, at, for: len, gain: 0.2 * accent, rise: 0.03 }); tone(dry, { from: f / 2, at, for: len, gain: 0.16 * accent, rise: 0.03 }); return; }
    const osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), g = ctx.createGain();
    osc.type = "sawtooth"; osc.frequency.value = f;
    filter.type = "lowpass"; filter.Q.value = mood === 2 ? 9 : 5; filter.frequency.setValueAtTime(mood === 2 ? 1500 : 900, at); filter.frequency.exponentialRampToValueAtTime(120, at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.24 * accent, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(filter).connect(g).connect(dry); osc.start(at); osc.stop(at + len + 0.03);
    tone(dry, { from: f / 2, at, for: len, gain: 0.18 * accent });
  }
  function pluck(semi: number, at: number, gain: number) {
    const f = hz(root + 36 + semi), osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), g = ctx.createGain();
    osc.type = "triangle"; osc.frequency.value = f;
    filter.type = "lowpass"; filter.frequency.setValueAtTime(f * 6, at); filter.frequency.exponentialRampToValueAtTime(f * 1.2, at + 0.25);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
    osc.connect(filter).connect(g).connect(echoed); osc.start(at); osc.stop(at + 0.45);
  }
  const kick = (at: number, gain: number) => { tone(dry, { from: 130, to: 42, at, for: 0.2, gain }); hiss(dry, { kind: "lowpass", from: 900, to: 200, at, for: 0.03, gain: gain * 0.4 }); };
  const snare = (at: number, gain: number) => { hiss(roomy, { from: 1900, q: 0.8, at, for: 0.16, gain }); tone(dry, { type: "triangle", from: 210, to: 150, at, for: 0.09, gain: gain * 0.7 }); };
  const hat = (at: number, gain: number) => hiss(dry, { kind: "highpass", from: 7500, at, for: 0.035, gain });
  const tom = (at: number, f: number, gain: number) => tone(roomy, { from: f, to: f * 0.55, at, for: 0.22, gain });

  /** One sixteenth of the score, at `at`. */
  function play(at: number, sixteenth: number) {
    const s = step % 16, bar = Math.floor(step / 16) % CHORDS.length, chord = CHORDS[bar]!, barLength = sixteenth * 16;
    if (s === 0) pad(chord, at, barLength);
    if (mood === 0) {
      // Alone: long bass notes, a soft pulse every other bar, a bell wandering, a few plucked notes.
      if (s === 0 || s === 8) bass(chord[0]!, at, sixteenth * 7, s ? 0.7 : 1);
      if (s === 0 && bar % 2 === 0) kick(at, 0.14);
      if ((s === 0 || s === 10) && chance() < 0.6) bell(roomy, hz(root + 36 + chord[0]! + WANDER[Math.floor(chance() * 6)]!), at, 2.4, 0.065, 2);
      if ((s === 4 || s === 12 || s === 14) && chance() < 0.4) pluck(chord[Math.floor(chance() * 3)]!, at, 0.05);
    } else if (mood === 1) {
      // A fight: eighths in the bass, a steady beat, the chord climbing in plucked notes.
      if (s % 2 === 0) bass(chord[0]! + (s === 14 ? 7 : 0), at, sixteenth * 1.8, s % 8 === 0 ? 1 : 0.75);
      if (s === 0 || s === 8 || s === 10) kick(at, 0.5);
      if (s === 4 || s === 12) snare(at, 0.22);
      if (s % 2 === 0) hat(at, s % 4 === 2 ? 0.07 : 0.04);
      if (s % 2 === 0) pluck(chord[(s / 2) % 3]! + (s >= 8 ? 12 : 0), at, 0.07);
    } else {
      // The Keeper: sixteenths, a broken kick, every note of the chord up and down, toms into each fourth bar.
      bass(chord[0]! + (s % 4 === 3 ? 12 : 0), at, sixteenth * 0.9, s % 4 === 0 ? 1 : 0.7);
      if (s === 0 || s === 3 || s === 8 || s === 11) kick(at, 0.55);
      if (s === 4 || s === 12) snare(at, 0.26);
      hat(at, s % 4 === 2 ? 0.08 : 0.04);
      pluck(chord[[0, 1, 2, 1][s % 4]!]! + (s % 8 >= 4 ? 12 : 0), at, 0.065);
      if (bar % 4 === 3 && s >= 12) tom(at, 200 - (s - 12) * 28, 0.3);
      if (s === 0 && bar % 2 === 0) tone(roomy, { type: "sawtooth", from: hz(root + 12 + chord[0]!), at, for: barLength, gain: 0.07, rise: 0.05 });
    }
  }

  /** Writes the score into the context from `from` up to `until` (seconds on the context's clock). */
  function schedule(until: number) {
    if (next < ctx.currentTime - 0.3) next = ctx.currentTime + 0.05;
    while (next < until) {
      if (step % 16 === 0) mood = wanted; // moods change on the bar
      const sixteenth = 60 / TEMPO[mood]! / 4;
      play(next, sixteenth);
      next += sixteenth;
      step++;
    }
  }

  return {
    effect, schedule, setMix,
    setMood: (m: Mood) => { wanted = m; },
    /** The mood now, without waiting for the bar: for a render that starts in one. */
    startIn: (m: Mood, level = 0) => { mood = wanted = m; root = ROOTS[level % ROOTS.length]!; step = 0; next = 0; seed = 7 + level; },
    setLevel: (level: number) => { root = ROOTS[level % ROOTS.length]!; },
    /** A bed of wind under everything, with a slow swell: started once, for as long as the context lives. */
    wind() {
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain(), swell = ctx.createOscillator(), depth = ctx.createGain();
      src.buffer = noise; src.loop = true;
      filter.type = "lowpass"; filter.frequency.value = 420; filter.Q.value = 0.4;
      g.gain.value = 0.05; swell.frequency.value = 0.07; depth.gain.value = 0.03;
      swell.connect(depth).connect(g.gain);
      src.connect(filter).connect(g).connect(into(sfxBus, HERE, 0.4));
      src.start(); swell.start();
    },
    /** The score falls back for a moment (he has died; the Keeper has fallen) and returns. */
    hush(seconds: number) {
      const now = ctx.currentTime, level = musicBus.gain.value;
      musicBus.gain.cancelScheduledValues(now); musicBus.gain.setValueAtTime(level, now);
      musicBus.gain.linearRampToValueAtTime(level * 0.15, now + 0.15); musicBus.gain.linearRampToValueAtTime(level, now + seconds);
    },
  };
}

// ---------- Playing it live ----------

let ctx: AudioContext | null = null;
let engine: ReturnType<typeof createEngine> | null = null;
let mix = loadMix();
let clock: ReturnType<typeof setInterval> | null = null;
let since = { step: 0, drip: 3, crackle: 0, heart: 0 };

/** Called from a tap, a key or a controller's button: browsers keep sound off until then. */
export function wakeSound() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      engine = createEngine(ctx, mix);
      engine.wind();
      // The score is written a little ahead of the clock, a few times a second.
      clock = setInterval(() => { if (ctx && engine && ctx.state === "running" && audible()) engine.schedule(ctx.currentTime + 0.25); }, 60);
    }
    ctx.resume().catch(() => {});
  } catch { /* no sound on this device */ }
}

export function closeSound() {
  if (clock) clearInterval(clock);
  clock = null;
  ctx?.close().catch(() => {});
  ctx = null; engine = null;
}

/** Sound is on in the parlor's settings (checked a few times a second, not on every sound). */
let heard = { at: 0, on: true };
function audible() {
  const now = Date.now();
  if (now - heard.at > 500) heard = { at: now, on: loadFeedbackSettings().sound };
  return heard.on;
}

export const getMix = () => mix;
export function setMix(now: Mix) {
  mix = now;
  engine?.setMix(now);
  try { localStorage.setItem(MIX_AT, JSON.stringify(now)); } catch { /* played without being kept */ }
}

/** The game is paused or on a menu: the context sleeps, so nothing plays on behind it. */
export function pauseSound(paused: boolean) {
  if (!ctx) return;
  if (paused) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
}

/** What happened this tick, heard from where the camera is looking (`centre`, in the world's pixels; the screen is `wide`). */
export function playFx(fx: Fx[], centre = 0, wide = 400) {
  if (!ctx || !engine || ctx.state !== "running" || !fx.length || !audible()) return;
  const done = new Set<string>();
  for (const f of fx) {
    if (done.has(f.type)) continue; // twelve gems at once are one chime
    done.add(f.type);
    const off = (f.x - centre) / (wide / 2);
    engine.effect(f.type, { pan: Math.max(-1, Math.min(1, off)) * 0.8, near: Math.abs(off) <= 1 ? 1 : Math.max(0.15, 1 / (off * off)) }, f.n ?? 0);
    if (f.type === "died") engine.hush(3);
    if (f.type === "bossDown") engine.hush(4);
  }
}

/** Once a frame while playing: the score's mood, his footsteps, drips, torches, and his heart. */
export function tickSound(sim: Sim, dt: number, levelIndex: number, centre: number, wide: number) {
  if (!ctx || !engine || ctx.state !== "running" || !audible()) return;
  const p = sim.player;
  engine.setLevel(levelIndex);
  engine.setMood(sim.keeper ? 2 : sim.fight >= 0 || sim.enemies.some((e) => e.state !== "dead" && e.state !== "patrol" && Math.abs(e.x - p.x) < 150 && Math.abs(e.y - p.y) < 70) ? 1 : 0);
  // Footsteps come quicker the faster he runs.
  if (p.state === "run" && p.ground) { if ((since.step -= dt) <= 0) { since.step = Math.max(0.12, 18 / Math.max(40, Math.abs(p.vx))); engine.effect("step"); } } else since.step = 0.05;
  if ((since.drip -= dt) <= 0) { since.drip = 2.5 + Math.random() * 6; engine.effect("drip", { pan: Math.random() * 1.6 - 0.8, near: 0.5 + Math.random() * 0.5 }); }
  // A torch crackles when it is near, louder the nearer.
  let nearest = Infinity, side = 0;
  for (const torch of sim.torches) { const d = Math.hypot(torch.x - p.x, torch.y - p.y); if (d < nearest) { nearest = d; side = torch.x - centre; } }
  for (const lantern of sim.lanterns) if (lantern.lit) { const d = Math.hypot(lantern.x - p.x, lantern.y - p.y); if (d < nearest) { nearest = d; side = lantern.x - centre; } }
  if (nearest < 160 && (since.crackle -= dt) <= 0) { since.crackle = 0.04 + Math.random() * 0.14; engine.effect("crackle", { pan: Math.max(-1, Math.min(1, side / (wide / 2))) * 0.8, near: 1 - nearest / 160 }); }
  if (p.hp === 1 && p.state !== "dead") { if ((since.heart -= dt) <= 0) { since.heart = 0.95; engine.effect("heartbeat"); } } else since.heart = 0;
}

/**
 * The score and some effects, rendered to a buffer and not played: `seconds` of each mood in turn,
 * with a handful of effects over the top. For listening to the sound, or measuring it, without a
 * game going on.
 */
export async function renderSample(seconds = 8, level = 0): Promise<AudioBuffer> {
  const rate = 44100, offline = new OfflineAudioContext(2, Math.floor(rate * seconds * 3), rate), made = createEngine(offline, { music: 0.7, sfx: 0.9 });
  made.startIn(0, level);
  made.schedule(seconds);
  made.setMood(1);
  made.schedule(seconds * 2);
  made.setMood(2);
  made.schedule(seconds * 3 - 0.5);
  const at = (name: string, t: number, pan = 0, n = 0) => made.effect(name, { pan, near: 1 }, n, t);
  at("jump", 1, 0, 1.75); at("land", 1.6); at("got-gem", 2.2, 0.3); at("got-gem", 2.5, 0.4); at("got-gem", 2.8, 0.5); at("checkpoint", 4, -0.3); at("jump", 6, 0, 6);
  at("ambush", seconds, 0); at("swing", seconds + 1.5, 0, 0); at("hit", seconds + 1.6, 0.3, 1); at("swing", seconds + 2, 0, 1); at("hit", seconds + 2.1, 0.3, 1); at("swing", seconds + 2.5, 0, 2); at("hit", seconds + 2.65, 0.3, 2); at("slain", seconds + 2.7, 0.3); at("parry", seconds + 4.5, -0.2); at("loose", seconds + 5.5, 0.7); at("ouch", seconds + 5.9);
  at("bossStart", seconds * 2); at("warn", seconds * 2 + 2.5, 0.4); at("slam", seconds * 2 + 3.2, 0.4); at("charge", seconds * 2 + 4.5, -0.5); at("crash", seconds * 2 + 5.3, 0.6); at("roar", seconds * 2 + 6, 0.2);
  return offline.startRendering();
}
