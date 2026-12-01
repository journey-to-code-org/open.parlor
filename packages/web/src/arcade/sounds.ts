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

export interface SampleHow {
  /** How much its pitch may wander, and its speed. */
  jitter?: number;
  rate?: number;
  /** The least time in seconds since it was last played (a sound asked for forty times a second is a buzz). */
  gap?: number;
  /** Where it is, from -1 (left) to 1 (right). */
  pan?: number;
  /** Take the top off: nothing much above this many hertz. */
  cut?: number;
  /** Let it sound for this many seconds and then fade it out quickly, so one doesn't smear into the next. */
  hold?: number;
  /** How many may be sounding at once; one more than that isn't played. */
  voices?: number;
  /** What `gap` and `voices` count it as, for one recording used as two different sounds. */
  as?: string;
}
const sounding = new Map<string, number>();

/**
 * Play a recorded sound. False when it wasn't played because it isn't ready; true otherwise, sound
 * switched off included.
 */
export function sample(name: string, vol = 0.5, { jitter = 0.05, rate = 1, gap = 0, pan = 0, cut = 0, hold = 0, voices = 8, as = name }: SampleHow = {}): boolean {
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
  if (gap && t - (lastAt.get(as) ?? -9) < gap) return true;
  const going = sounding.get(as) ?? 0;
  if (going >= voices) return true;
  lastAt.set(as, t);
  sounding.set(as, going + 1);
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
  src.onended = () => sounding.set(as, Math.max(0, (sounding.get(as) ?? 1) - 1));
  const g = ctx.createGain();
  g.gain.value = vol;
  let last: AudioNode = src.connect(g);
  if (hold > 0) {
    g.gain.setValueAtTime(vol, t + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + hold + 0.07);
  }
  if (cut > 0) {
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = cut;
    last = last.connect(soft);
  }
  if (pan && typeof ctx.createStereoPanner === "function") {
    const where = ctx.createStereoPanner();
    where.pan.value = Math.max(-1, Math.min(1, pan));
    last = last.connect(where);
  }
  last.connect(out);

  src.start(t);
  if (hold > 0) src.stop(t + hold + 0.08);
  return true;
}
