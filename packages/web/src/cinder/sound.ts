// Cinderkeep's sounds, made on the spot from oscillators and noise: there are no sound files. They
// go through the parlor's own output chain and keep to its sound setting.
import { loadFeedbackSettings, output } from "../feedback/sounds";
import type { Fx } from "./sim";

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** Called from a tap or a key: browsers keep sound off until then. */
export function wakeSound() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = 0.5;
      out.connect(output(ctx));
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    ctx.resume().catch(() => {});
  } catch { /* no sound on this device */ }
}

export function closeSound() {
  ctx?.close().catch(() => {});
  ctx = null; out = null;
}

function tone(type: OscillatorType, from: number, to: number, time: number, gain: number, delay = 0) {
  if (!ctx || !out) return;
  const t = ctx.currentTime + delay, osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  osc.connect(g).connect(out);
  osc.start(t); osc.stop(t + time + 0.02);
}

function hiss(time: number, gain: number, from: number, to: number, delay = 0) {
  if (!ctx || !out || !noise) return;
  const t = ctx.currentTime + delay, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise; src.loop = true;
  filter.type = "bandpass"; filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + time);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  src.connect(filter).connect(g).connect(out);
  src.start(t, Math.random()); src.stop(t + time + 0.02);
}

const chime = (notes: number[], step: number, gain = 0.16, type: OscillatorType = "triangle") => notes.forEach((f, i) => tone(type, f, f, 0.22, gain, i * step));

const SOUNDS: Record<string, (n: number) => void> = {
  jump: () => tone("square", 260, 520, 0.1, 0.06),
  jump2: () => { tone("square", 420, 880, 0.12, 0.06); hiss(0.12, 0.06, 2000, 6000); },
  land: () => hiss(0.07, 0.1, 300, 120),
  roll: () => hiss(0.22, 0.09, 900, 300),
  swing: (n) => hiss(n === 2 ? 0.18 : 0.11, n === 2 ? 0.2 : 0.14, n === 2 ? 1800 : 2600, 500),
  hit: () => { tone("square", 220, 70, 0.09, 0.16); hiss(0.07, 0.22, 1500, 400); },
  slain: () => { tone("sawtooth", 300, 50, 0.3, 0.14); hiss(0.25, 0.16, 800, 150); },
  clang: () => { tone("square", 1400, 900, 0.08, 0.09); tone("triangle", 2100, 1800, 0.2, 0.07); },
  parry: () => { tone("square", 1800, 1200, 0.1, 0.1); tone("triangle", 2700, 2400, 0.35, 0.09); },
  ouch: () => { tone("sawtooth", 330, 110, 0.22, 0.2); hiss(0.1, 0.15, 500, 200); },
  died: () => chime([330, 262, 196, 131], 0.16, 0.2, "sawtooth"),
  fell: () => tone("sine", 500, 90, 0.5, 0.18),
  respawn: () => chime([262, 392], 0.1),
  swipe: () => hiss(0.12, 0.12, 1200, 400),
  slam: () => { tone("sine", 110, 35, 0.4, 0.5); hiss(0.3, 0.3, 400, 80); },
  crash: () => { tone("sine", 90, 30, 0.35, 0.5); hiss(0.4, 0.35, 900, 100); },
  charge: () => tone("sawtooth", 80, 240, 0.5, 0.16),
  leap: () => tone("square", 140, 420, 0.18, 0.08),
  warn: () => tone("square", 660, 660, 0.09, 0.07),
  roar: () => { tone("sawtooth", 140, 60, 0.9, 0.3); tone("sawtooth", 147, 64, 0.9, 0.25); },
  poof: () => hiss(0.18, 0.1, 500, 1800),
  creak: () => tone("sawtooth", 95, 70, 0.3, 0.1),
  "got-gem": () => chime([1320, 1760], 0.05, 0.08),
  "got-heart": () => chime([523, 784], 0.07),
  "got-heartUp": () => chime([523, 659, 784, 1047], 0.09),
  "got-key": () => chime([880, 1109, 1319], 0.07, 0.12),
  "got-feather": () => chime([659, 784, 988, 1319], 0.1),
  "got-blade": () => chime([392, 523, 659, 784, 1047], 0.09, 0.16),
  spent: () => chime([784, 587, 392], 0.09, 0.12),
  loose: () => { hiss(0.08, 0.14, 3000, 900); tone("triangle", 500, 300, 0.08, 0.06); },
  spit: () => tone("sawtooth", 180, 420, 0.14, 0.1),
  splat: () => hiss(0.12, 0.14, 700, 250),
  checkpoint: () => chime([523, 659, 784], 0.11),
  unlock: () => { tone("square", 200, 160, 0.08, 0.14); chime([659, 880], 0.12, 0.12); },
  ambush: () => { tone("sine", 70, 40, 0.5, 0.5); chime([220, 208], 0.18, 0.14, "sawtooth"); },
  wave: () => chime([220, 208], 0.15, 0.1, "sawtooth"),
  cleared: () => chime([392, 523, 659], 0.1),
  bossStart: () => { tone("sine", 60, 35, 0.9, 0.5); chime([147, 139, 131], 0.25, 0.16, "sawtooth"); },
  bossDown: () => { tone("sine", 80, 25, 1.2, 0.5); hiss(1, 0.3, 1200, 60); chime([392, 494, 587, 784], 0.14, 0.14); },
  won: () => chime([523, 659, 784, 1047, 1319], 0.13, 0.18),
};

export function playFx(fx: Fx[]) {
  if (!ctx || ctx.state !== "running" || !fx.length || !loadFeedbackSettings().sound) return;
  const heard = new Set<string>();
  for (const f of fx) {
    if (heard.has(f.type)) continue; // twelve gems at once are one chime
    heard.add(f.type);
    SOUNDS[f.type]?.(f.n ?? 0);
  }
}
