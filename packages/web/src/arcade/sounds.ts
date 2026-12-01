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

// Sounds that are strips of samples: recordings (a game hands over where they are, and they are
// fetched and made ready when there is something to play them with) and sounds a game has made by
// arithmetic (handed over as the samples themselves). Until one is ready, `sample` says it didn't
// play, and the caller makes the sound the old way.
const fetched = new Map<string, ArrayBuffer>();
const made = new Map<string, Float32Array>();
const ready = new Map<string, AudioBuffer>();
const making = new Set<string>();
const lastAt = new Map<string, number>();
const sounding = new Map<string, number>();
let out: AudioNode | null = null;
let echo: ConvolverNode | null = null;
let echoOf: [Float32Array, Float32Array] | null = null;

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
/** Sounds made by arithmetic: one channel each, at 44.1 kHz. */
export function addSounds(sounds: Readonly<Record<string, Float32Array>>) {
  for (const [name, data] of Object.entries(sounds)) if (!ready.has(name)) made.set(name, data);
}
/** What a bang comes back as from the space the game is in: one strip for each ear. Sounds ask for some of it with `echo`. */
export function setEchoes(left: Float32Array, right: Float32Array) {
  echoOf = [left, right];
  echo = null;
}

/** Where everything recorded or made goes: through one limiter, so a screenful of bangs doesn't clip. */
function bus(audio: AudioContext): AudioNode {
  if (out) return out;
  const limiter = audio.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 12;
  limiter.connect(audio.destination);
  return (out = limiter);
}
function echoes(audio: AudioContext): ConvolverNode | null {
  if (echo || !echoOf) return echo;
  const strip = audio.createBuffer(2, echoOf[0].length, 44100);
  strip.getChannelData(0).set(echoOf[0]);
  strip.getChannelData(1).set(echoOf[1].subarray(0, echoOf[0].length));
  echo = audio.createConvolver();
  echo.buffer = strip;
  echo.connect(bus(audio));
  return echo;
}
/** The strip for a name, if it is ready or can be made ready on the spot. A recording is started on its way and isn't ready this time. */
function bufferOf(audio: AudioContext, name: string): AudioBuffer | null {
  const have = ready.get(name);
  if (have) return have;
  const samples = made.get(name);
  if (samples) {
    const strip = audio.createBuffer(1, samples.length, 44100);
    strip.getChannelData(0).set(samples);
    ready.set(name, strip);
    made.delete(name);
    return strip;
  }
  const data = fetched.get(name);
  if (data && !making.has(name)) {
    making.add(name);
    fetched.delete(name);
    void audio.decodeAudioData(data).then(
      (strip) => (ready.set(name, strip), making.delete(name)),
      () => making.delete(name),
    );
  }
  return null;
}

export interface SampleHow {
  /** How much its pitch may wander, and its speed. */
  jitter?: number;
  rate?: number;
  /** The least time in seconds since it was last played: a sound asked for forty times a second is a buzz. */
  gap?: number;
  /** Where it is, from -1 (left) to 1 (right). */
  pan?: number;
  /** How much of it comes back from the space (0 to 1). */
  echo?: number;
  /** How many of it may be sounding at once; one more than that isn't played. `as` names what is counted, for a sound with several versions. */
  voices?: number;
  as?: string;
}

/**
 * Play a strip of samples. False when it wasn't played because it isn't ready; true otherwise,
 * sound switched off included (so the caller doesn't make the sound some other way).
 */
export function sample(name: string, vol = 0.5, { jitter = 0.05, rate = 1, gap = 0, pan = 0, echo: send = 0, voices = 6, as = name }: SampleHow = {}): boolean {
  if (!on) return true;
  if (!ctx || ctx.state !== "running") return false;
  const buffer = bufferOf(ctx, name);
  if (!buffer) return false;
  const t = ctx.currentTime;
  if (gap && t - (lastAt.get(as) ?? -9) < gap) return true;
  const going = sounding.get(as) ?? 0;
  if (going >= voices) return true;
  lastAt.set(as, t);
  sounding.set(as, going + 1);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
  src.onended = () => sounding.set(as, Math.max(0, (sounding.get(as) ?? 1) - 1));
  const g = ctx.createGain();
  g.gain.value = vol;
  let last: AudioNode = src.connect(g);
  if (pan && typeof ctx.createStereoPanner === "function") {
    const where = ctx.createStereoPanner();
    where.pan.value = Math.max(-1, Math.min(1, pan));
    last = last.connect(where);
  }
  last.connect(bus(ctx));
  const space = send > 0 ? echoes(ctx) : null;
  if (space) {
    const some = ctx.createGain();
    some.gain.value = send;
    last.connect(some).connect(space);
  }
  src.start(t);
  return true;
}

// Sounds that go round for as long as they are wanted: rain, wind. Each is asked for by how loud it
// should be just now, as often as you like; it is started when first wanted and eased to that.
const rounds = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
export function ambience(name: string, level: number) {
  const going = rounds.get(name);
  if (!ctx || ctx.state !== "running") return;
  const want = on ? level : 0;
  if (!going) {
    if (want <= 0) return;
    const buffer = bufferOf(ctx, name);
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(bus(ctx));
    src.start();
    rounds.set(name, { src, gain });
    gain.gain.setTargetAtTime(want, ctx.currentTime, 0.6);
    return;
  }
  going.gain.gain.setTargetAtTime(want, ctx.currentTime, 0.35);
}
/** Stop everything that goes round: the game has been left. */
export function hushAmbience() {
  for (const { src, gain } of rounds.values()) {
    try {
      gain.gain.cancelScheduledValues(0);
      gain.gain.value = 0;
      src.stop();
    } catch {
      // Already stopped.
    }
  }
  rounds.clear();
}
