// The arcade's sounds: short synthesised blips and bursts, made with the Web Audio API like every
// other sound in the parlor, and under the same switch (the table's sound setting).
import { loadFeedbackSettings } from "../feedback/sounds";

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let on = true;

/** Call from a tap or a key press: browsers only start audio then. */
export function wakeArcadeSound() {
  on = loadFeedbackSettings().sound;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!ctx && Ctor) ctx = new Ctor();
    if (ctx?.state === "suspended") void ctx.resume().catch(() => undefined);
  } catch {
    ctx = null;
  }
}
export const setArcadeSound = (sound: boolean) => (on = sound);
/** The audio context, when sound is on and running: for a sound that has to be held and bent, like an engine. */
export const arcadeAudio = (): AudioContext | null => (on && ctx?.state === "running" ? ctx : null);

export function blip(freq: number, dur: number, type: OscillatorType = "square", vol = 0.05, slide = 0) {
  if (!ctx || !on || ctx.state !== "running") return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

/** A burst of noise, falling away: an explosion. */
export function crash(dur: number, vol: number) {
  if (!ctx || !on || ctx.state !== "running") return;
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1800, t);
  filter.frequency.exponentialRampToValueAtTime(120, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t);
  src.stop(t + dur);
}

/** A few notes one after the other. */
export const notes = (freqs: number[], gap = 90, dur = 0.14) => freqs.forEach((f, i) => setTimeout(() => blip(f, dur, "triangle", 0.07), i * gap));

// Recorded sounds: a game that has them (Shitstorm) hands over where they are, and they are fetched
// then and made ready when there is something to play them with. Until one is ready, `sample` says
// it didn't play, and the caller makes the sound the old way.
const fetched = new Map<string, ArrayBuffer>();
const ready = new Map<string, AudioBuffer>();
const making = new Set<string>();
const lastAt = new Map<string, number>();
let out: AudioNode | null = null;

export function loadSamples(urls: Readonly<Record<string, string>>) {
  for (const [name, url] of Object.entries(urls)) {
    if (fetched.has(name) || ready.has(name) || making.has(name)) continue;
    making.add(name);
    void fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
      .then(
        (data) => (fetched.set(name, data), making.delete(name)),
        () => making.delete(name),
      );
  }
}

/**
 * Play a recorded sound: `jitter` is how much its pitch may wander, `rate` its speed, `gap` the
 * least time in seconds since it was last played (a sound asked for forty times a second is a buzz).
 * False when it wasn't played because it isn't ready; true otherwise, sound switched off included.
 */
export function sample(name: string, vol = 0.5, { jitter = 0.05, rate = 1, gap = 0 }: { jitter?: number; rate?: number; gap?: number } = {}): boolean {
  if (!on) return true;
  if (!ctx || ctx.state !== "running") return false;
  const buffer = ready.get(name);
  if (!buffer) {
    const data = fetched.get(name);
    if (data && !making.has(name)) {
      making.add(name);
      fetched.delete(name);
      const audio = ctx;
      void audio.decodeAudioData(data).then(
        (made) => (ready.set(name, made), making.delete(name)),
        () => making.delete(name),
      );
    }
    return false;
  }
  const t = ctx.currentTime;
  if (gap && t - (lastAt.get(name) ?? -9) < gap) return true;
  lastAt.set(name, t);
  if (!out) {
    // Everything recorded goes through one limiter, so a screenful of bangs doesn't clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 12;
    limiter.connect(ctx.destination);
    out = limiter;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(g).connect(out);
  src.start(t);
  return true;
}
