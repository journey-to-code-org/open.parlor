// Skyrift's sound, all made as it plays (Web Audio): the engine's roar with the throttle, every
// gun, every blast, the warnings, and a driving score under it. Nothing is fetched.
import type { Sound } from "./game";

let ctx: AudioContext | null = null;
let master: GainNode, sfx: GainNode, music: GainNode, noiseBuf: AudioBuffer;
let engine: { osc: OscillatorNode; osc2: OscillatorNode; noise: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
let beat: number | null = null;

const MIX_AT = "skyrift:mix";
export interface Mix { music: number; sfx: number }
export function getMix(): Mix {
  try {
    const m = JSON.parse(localStorage.getItem(MIX_AT) ?? "null") as Mix | null;
    if (m && typeof m.music === "number" && typeof m.sfx === "number") return m;
  } catch { /* the default */ }
  return { music: 0.55, sfx: 0.8 };
}
export function setMix(m: Mix) {
  try { localStorage.setItem(MIX_AT, JSON.stringify(m)); } catch { /* not kept */ }
  if (ctx) { music.gain.value = m.music * 0.5; sfx.gain.value = m.sfx; }
}

/** Sound can only start after a tap or a key: called on the first one. */
export function wakeSound() {
  if (ctx) { void ctx.resume(); return; }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  sfx = ctx.createGain();
  music = ctx.createGain();
  sfx.connect(master);
  music.connect(master);
  const mix = getMix();
  sfx.gain.value = mix.sfx;
  music.gain.value = mix.music * 0.5;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function pauseSound(paused: boolean) {
  if (!ctx) return;
  if (paused) void ctx.suspend();
  else void ctx.resume();
}

export function closeSound() {
  stopMusic();
  if (engine) { try { engine.osc.stop(); engine.osc2.stop(); engine.noise.stop(); } catch { /* already */ } engine = null; }
  void ctx?.close();
  ctx = null;
}

function noise(at: number, length: number, from: number, to: number, gain: number, type: BiquadFilterType = "lowpass", q = 1, out: AudioNode = sfx) {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + length);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0008, at + length);
  src.connect(f).connect(g).connect(out);
  src.start(at, Math.random());
  src.stop(at + length + 0.05);
}

function tone(at: number, length: number, from: number, to: number, gain: number, type: OscillatorType = "square", out: AudioNode = sfx) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0008, at + length);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + length + 0.05);
}

let lastLaser = 0;
export function play(list: readonly Sound[]) {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  for (const s of list) {
    switch (s.type) {
      case "laser":
        if (t - lastLaser < 0.05) break;
        lastLaser = t;
        tone(t, 0.11, 1900 + Math.random() * 200, 320, 0.09, "sawtooth");
        tone(t, 0.07, 3800, 900, 0.03, "square");
        break;
      case "foeShot": {
        const near = Math.max(0, 1 - s.far / 1200);
        if (near > 0.05) tone(t, 0.16, 700, 160, 0.06 * near, "square");
        break;
      }
      case "missile":
        noise(t, 0.9, 3000, 500, 0.22, "bandpass", 0.8);
        tone(t, 0.5, 220, 90, 0.08, "sawtooth");
        break;
      case "lock":
        tone(t, 0.05, 1320, 1320, 0.05, "sine");
        break;
      case "locked":
        tone(t, 0.12, 1760, 1760, 0.08, "sine");
        tone(t + 0.13, 0.18, 2350, 2350, 0.08, "sine");
        break;
      case "boom": {
        const near = Math.max(0.05, 1 - s.far / 2400), big = Math.min(1, s.size / 25);
        noise(t, 0.6 + big * 1.6, 1800 + big * 1200, 60, 0.5 * near * (0.5 + big), "lowpass", 0.7);
        tone(t, 0.4 + big, 110, 30, 0.35 * near * (0.4 + big), "sine");
        break;
      }
      case "hit":
        tone(t, 0.06, 520, 260, 0.04, "triangle");
        break;
      case "hurt":
        noise(t, 0.25, 900, 120, 0.25 + Math.min(0.3, s.much * 0.01), "lowpass", 2);
        tone(t, 0.15, 160, 60, 0.15, "square");
        break;
      case "scrape":
        noise(t, 0.4, 3200, 400, 0.3, "highpass", 0.5);
        break;
      case "pickup":
        for (const [i, f] of [880, 1175, 1568].entries()) tone(t + i * 0.06, 0.18, f, f, 0.08, "triangle");
        break;
      case "warn":
        for (let i = 0; i < 2; i++) tone(t + i * 0.25, 0.18, 620, 620, 0.07, "square");
        break;
      case "overheat":
        noise(t, 0.6, 6000, 2000, 0.12, "highpass", 1);
        break;
      case "objective":
        tone(t, 0.3, 392, 392, 0.1, "triangle");
        tone(t + 0.12, 0.4, 587, 587, 0.1, "triangle");
        break;
      case "gate":
        for (const [i, f] of [523, 659, 784, 1047].entries()) tone(t + i * 0.1, 0.5, f, f, 0.08, "triangle");
        break;
      case "win":
        for (const [i, f] of [392, 523, 659, 784, 1047].entries()) tone(t + i * 0.12, 0.7, f, f * 1.001, 0.1, "sawtooth");
        break;
      case "dead":
        noise(t, 3, 2500, 40, 0.7, "lowpass", 0.6);
        tone(t, 2, 90, 25, 0.4, "sine");
        break;
    }
  }
}

/** The engine: a low roar that rises with speed, and a rush of air over it. */
export function tickEngine(speed: number, flying: boolean, missileWarn: boolean, low: boolean) {
  if (!ctx) return;
  if (!engine) {
    const osc = ctx.createOscillator(), osc2 = ctx.createOscillator();
    osc.type = "sawtooth";
    osc2.type = "sawtooth";
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 3;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    osc2.connect(filter);
    const ng = ctx.createGain();
    ng.gain.value = 0.6;
    noiseSrc.connect(ng).connect(filter);
    filter.connect(gain).connect(sfx);
    osc.start();
    osc2.start();
    noiseSrc.start();
    engine = { osc, osc2, noise: noiseSrc, filter, gain };
  }
  const t = ctx.currentTime, k = Math.min(1.6, speed / 220);
  engine.osc.frequency.setTargetAtTime(40 + k * 50, t, 0.1);
  engine.osc2.frequency.setTargetAtTime(40.7 + k * 51, t, 0.1);
  engine.filter.frequency.setTargetAtTime(220 + k * 900, t, 0.1);
  engine.gain.gain.setTargetAtTime(flying ? 0.07 + k * 0.04 : 0, t, 0.2);
  warnTick(t, missileWarn, low);
}

let nextWarn = 0;
function warnTick(t: number, missile: boolean, low: boolean) {
  if (t < nextWarn) return;
  if (missile) { tone(t, 0.08, 1500, 1500, 0.06, "square"); nextWarn = t + 0.18; }
  else if (low) { tone(t, 0.12, 880, 660, 0.04, "triangle"); nextWarn = t + 0.5; }
}

// ---------- The score: bass, drums and a lead, in a minor key, made as it plays ----------

const SCALES: Record<string, number[]> = {
  space: [0, 3, 7, 10, 12, 15], desert: [0, 1, 5, 7, 8, 12], ice: [0, 2, 3, 7, 9, 12], lava: [0, 1, 3, 6, 7, 12],
};
export function startMusic(biome: string, intense: () => number) {
  if (!ctx || beat !== null) return;
  const root = { space: 41, desert: 38, ice: 43, lava: 36 }[biome] ?? 40;
  const scale = SCALES[biome] ?? SCALES.space!;
  const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
  const step = 60 / 128 / 4;
  let i = 0, at = ctx.currentTime + 0.1;
  const progression = [0, 0, -4, -2];
  const lead = Array.from({ length: 32 }, (_, k) => (k % 3 === 0 || k % 8 === 5 ? scale[(k * 7 + 3) % scale.length]! : -1));
  beat = window.setInterval(() => {
    if (!ctx) return;
    while (at < ctx.currentTime + 0.25) {
      const bar = Math.floor(i / 16) % 4, s = i % 16, chord = root + progression[bar]!;
      const hot = intense();
      // Drums.
      if (s % 4 === 0) { tone(at, 0.25, 140, 40, 0.5, "sine", music); }
      if (s % 8 === 4) noise(at, 0.18, 4000, 900, 0.22, "bandpass", 0.7, music);
      if (s % 2 === 1) noise(at, 0.04, 9000, 7000, 0.05 + hot * 0.04, "highpass", 1, music);
      // Bass on the off-beats.
      if (s % 2 === 0) tone(at, step * 1.8, hz(chord - 12 + (s % 8 === 6 ? 7 : 0)), hz(chord - 12), 0.16, "sawtooth", music);
      // A lead that comes in when the fighting is on.
      const n = lead[(i + bar * 3) % 32]!;
      if (n >= 0 && hot > 0.3) tone(at, step * 2.5, hz(chord + 12 + n), hz(chord + 12 + n), 0.05 * hot, "square", music);
      // A pad on each bar.
      if (s === 0) for (const off of [0, scale[2]!, scale[4] ?? 7]) tone(at, step * 15, hz(chord + off), hz(chord + off), 0.025, "triangle", music);
      at += step;
      i++;
    }
  }, 60);
}
export function stopMusic() {
  if (beat !== null) window.clearInterval(beat);
  beat = null;
}
