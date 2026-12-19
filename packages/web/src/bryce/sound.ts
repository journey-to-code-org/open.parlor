// Bryce's Lunch Break's sound. The effects are the recordings cut from Grok's clips
// (public/bryce/sfx/), fetched once and played through Web Audio; a few are made here (thunder,
// a gasp, a bullet going by, the "a bite gone" horn, the scope's click), with wind and rain under
// the level. The music is Gemini's, one track a place, streamed from public/bryce/music/.
const BASE = () => `${import.meta.env.BASE_URL}bryce/`;
const RECORDED = ["rifle-shot", "rifle-bolt", "rifle-casing", "ricochet", "rat-squeak-1", "rat-squeak-2", "gnome-smash", "gnome-smash-2", "bottle-smash", "can-clang", "birds-squawk", "raccoon-chitter", "raccoon-clank", "squatch-howl", "moth-screech"] as const;

let ctx: AudioContext | null = null;
let master: GainNode, fx: GainNode, amb: GainNode, noise: AudioBuffer;
const buffers = new Map<string, AudioBuffer | null>();
let music: HTMLAudioElement | null = null;
let musicName = "";
let wind: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
let rain: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

const MIX_AT = "bryce:mix";
export interface Mix { music: number; sfx: number }
export function getMix(): Mix {
  try {
    const m = JSON.parse(localStorage.getItem(MIX_AT) ?? "null") as Mix | null;
    if (m && typeof m.music === "number" && typeof m.sfx === "number") return m;
  } catch { /* the default */ }
  return { music: 0.6, sfx: 0.85 };
}
export function setMix(m: Mix) {
  try { localStorage.setItem(MIX_AT, JSON.stringify(m)); } catch { /* not kept */ }
  if (ctx) fx.gain.value = m.sfx;
  if (music) music.volume = m.music * 0.7;
}

/** Sound can only start after a tap or a key. */
export function wakeSound() {
  if (ctx) { void ctx.resume(); return; }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  fx = ctx.createGain(); fx.gain.value = getMix().sfx; fx.connect(master);
  amb = ctx.createGain(); amb.gain.value = 0.6; amb.connect(fx);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  let b = 0;
  for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = (Math.random() * 2 - 1) * 0.6 + b * 4; }
  for (const name of RECORDED) void load(name);
}

async function load(name: string) {
  if (!ctx || buffers.has(name)) return;
  buffers.set(name, null);
  try {
    const r = await fetch(`${BASE()}sfx/${name}.mp3`);
    const data = await r.arrayBuffer();
    buffers.set(name, await ctx.decodeAudioData(data));
  } catch { buffers.delete(name); }
}

export function pauseSound(paused: boolean) {
  if (ctx) { if (paused) void ctx.suspend(); else void ctx.resume(); }
  if (music) { if (paused) music.pause(); else void music.play().catch(() => {}); }
}

/** One effect, now or a little later, a touch higher or lower each time so it doesn't repeat. */
export function play(name: string, at = 0, gain = 1) {
  if (!ctx) return;
  const when = ctx.currentTime + at;
  const buf = buffers.get(name);
  if (buf) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf;
    s.playbackRate.value = name === "rifle-shot" ? 0.97 + Math.random() * 0.06 : 0.9 + Math.random() * 0.2;
    g.gain.value = gain * (name === "rifle-shot" ? 1 : 0.8);
    s.connect(g).connect(fx);
    s.start(when);
    return;
  }
  const made = MADE[name];
  if (made) made(when, gain);
}

function burst(when: number, length: number, type: BiquadFilterType, freq: number, gain: number, sweep?: number) {
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = noise; s.loop = true;
  f.type = type; f.frequency.setValueAtTime(freq, when);
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, when + length);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, when + length);
  s.connect(f).connect(g).connect(fx);
  s.start(when, Math.random()); s.stop(when + length + 0.05);
}
function tone(when: number, from: number, to: number, length: number, gain: number, type: OscillatorType = "triangle") {
  const o = ctx!.createOscillator(), g = ctx!.createGain();
  o.type = type; o.frequency.setValueAtTime(from, when); o.frequency.exponentialRampToValueAtTime(to, when + length);
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(gain, when + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, when + length);
  o.connect(g).connect(fx); o.start(when); o.stop(when + length + 0.05);
}

const MADE: Record<string, (when: number, gain: number) => void> = {
  thunder: (w, g) => { burst(w, 3.2, "lowpass", 600, 0.9 * g, 80); burst(w, 0.4, "lowpass", 2500, 0.5 * g, 300); },
  gasp: (w, g) => burst(w, 0.6, "bandpass", 1400, 0.25 * g, 700),
  miss: (w, g) => burst(w, 0.25, "bandpass", 3000, 0.12 * g, 900),
  steal: (w, g) => { tone(w, 392, 370, 0.22, 0.25 * g); tone(w + 0.24, 349, 330, 0.22, 0.25 * g); tone(w + 0.48, 311, 220, 0.6, 0.25 * g); },
  scope: (w, g) => { tone(w, 2200, 1800, 0.04, 0.12 * g, "square"); },
  reload: (w, g) => { play("rifle-bolt", w - ctx!.currentTime, 0.9 * g); play("rifle-casing", w - ctx!.currentTime + 0.5, 0.6 * g); play("rifle-bolt", w - ctx!.currentTime + 1.3, g); },
  win: (w, g) => { [523, 659, 784, 1047].forEach((f, i) => tone(w + i * 0.12, f, f, 0.4, 0.2 * g)); },
};

/** The level's air: how hard the wind blows, and the rain on the bridge. */
export function weather(windSpeed: number, raining: boolean) {
  if (!ctx) return;
  if (!wind) {
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = noise; src.loop = true; filter.type = "bandpass"; filter.Q.value = 0.7; gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(amb); src.start();
    wind = { src, filter, gain };
  }
  const w = Math.min(1, Math.abs(windSpeed) / 7);
  wind.gain.gain.setTargetAtTime(0.04 + w * 0.22, ctx.currentTime, 0.5);
  wind.filter.frequency.setTargetAtTime(300 + w * 700, ctx.currentTime, 0.5);
  if (raining && !rain) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = noise; src.loop = true; f.type = "highpass"; f.frequency.value = 2500; gain.gain.value = 0.16;
    src.connect(f).connect(gain).connect(amb); src.start();
    rain = { src, gain };
  }
  if (!raining && rain) { rain.src.stop(); rain = null; }
}

export function quietWeather() {
  if (wind) { try { wind.src.stop(); } catch { /* already */ } wind = null; }
  if (rain) { try { rain.src.stop(); } catch { /* already */ } rain = null; }
}

export function startMusic(name: string) {
  if (musicName === name && music) { void music.play().catch(() => {}); return; }
  stopMusic();
  musicName = name;
  music = new Audio(`${BASE()}music/${name}.mp3`);
  music.loop = true;
  music.volume = getMix().music * 0.7;
  void music.play().catch(() => {});
}
export function stopMusic() {
  if (music) { music.pause(); music.src = ""; }
  music = null; musicName = "";
}

export function closeSound() {
  stopMusic(); quietWeather();
  void ctx?.close();
  ctx = null;
  buffers.clear();
}
