// Tower of Ryan's music: made as it plays, and changing with the run. A bright pluck in the
// morning, warmer in the afternoon, a minor pad at dusk, sparse bells at night; a boss's wave a low
// drone and a driving pulse; a long perfect streak brings hi-hats in and the tempo up; lives low, a
// heartbeat under it all. Quiet under the sounds of the game, at the game's own volume.
import { towerVolume } from "./sfx";

/** What the music follows. */
export interface TowerMood {
  hour: "morning" | "afternoon" | "dusk" | "night";
  boss: boolean;
  streak: number;
  /** How low the lives are, 0 (fine) to 1 (one left). */
  danger: number;
  /** A game going on (no music on the end card, or paused). */
  playing: boolean;
}

/** Each hour's key (semitones above A2, a scale over it) and pace. */
const KEYS: Record<TowerMood["hour"] | "boss", { root: number; scale: number[]; bpm: number; wave: OscillatorType }> = {
  morning: { root: 3, scale: [0, 2, 4, 7, 9], bpm: 96, wave: "triangle" },
  afternoon: { root: 10, scale: [0, 2, 4, 7, 9], bpm: 100, wave: "triangle" },
  dusk: { root: 0, scale: [0, 3, 5, 7, 10], bpm: 92, wave: "sine" },
  night: { root: 5, scale: [0, 3, 5, 7, 10], bpm: 84, wave: "sine" },
  boss: { root: 7, scale: [0, 1, 3, 5, 7, 8, 10], bpm: 120, wave: "sawtooth" },
};

const hz = (semis: number) => 110 * 2 ** (semis / 12);

export interface TowerMusic {
  /** The mood now: called every frame or so; notes are scheduled a little ahead. */
  follow(mood: TowerMood): void;
  stop(): void;
}

export function createTowerMusic(audio: () => AudioContext | null): TowerMusic {
  let chain: { ctx: AudioContext; out: GainNode } | null = null;
  let nextAt = 0;
  let step = 0;
  let seed = 7;
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  let melody = 2;

  function ready() {
    const ctx = audio();
    if (!ctx) return null;
    if (chain?.ctx === ctx) return chain;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
    chain = { ctx, out };
    nextAt = ctx.currentTime + 0.1;
    return chain;
  }

  function note(c: NonNullable<typeof chain>, at: number, freq: number, dur: number, vol: number, wave: OscillatorType, attack = 0.01) {
    const o = c.ctx.createOscillator();
    const g = c.ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(c.out);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  function hat(c: NonNullable<typeof chain>, at: number, vol: number) {
    const len = Math.floor(c.ctx.sampleRate * 0.04);
    const buf = c.ctx.createBuffer(1, len, c.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * (1 - i / len);
    const s = c.ctx.createBufferSource();
    s.buffer = buf;
    const f = c.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7000;
    const g = c.ctx.createGain();
    g.gain.value = vol;
    s.connect(f).connect(g).connect(c.out);
    s.start(at);
  }

  return {
    follow(mood) {
      const c = ready();
      if (!c) return;
      const now = c.ctx.currentTime;
      // Quiet under the game, at its volume; gone between games.
      const want = mood.playing ? towerVolume() * 0.32 : 0;
      c.out.gain.setTargetAtTime(want, now, 0.4);
      if (!mood.playing || want <= 0) {
        nextAt = Math.max(nextAt, now + 0.1);
        return;
      }
      const key = KEYS[mood.boss ? "boss" : mood.hour];
      const bpm = key.bpm + (mood.streak >= 10 ? 10 : mood.streak >= 5 ? 5 : 0);
      const sixteenth = 60 / bpm / 4;
      if (nextAt < now) nextAt = now + 0.05;
      // Schedule what falls in the next fifth of a second.
      while (nextAt < now + 0.2) {
        const at = nextAt;
        const beat = step % 16;
        const bar = Math.floor(step / 16);
        const deg = (i: number) => key.scale[((i % key.scale.length) + key.scale.length) % key.scale.length]! + 12 * Math.floor(i / key.scale.length);
        // Bass on the one and the and-of-three: the root, then the fifth every other bar.
        if (beat === 0 || beat === 10) note(c, at, hz(key.root - 12 + (beat === 10 && bar % 2 ? 7 : 0)), sixteenth * 5, mood.boss ? 0.16 : 0.12, mood.boss ? "sawtooth" : "triangle");
        // A pad through each bar, from dusk on and in a boss's wave.
        if (beat === 0 && (mood.hour === "dusk" || mood.hour === "night" || mood.boss)) for (const iv of [0, mood.boss ? 1 : 3, 7]) note(c, at, hz(key.root + iv), sixteenth * 16, 0.035, "sine", 0.4);
        // The tune: a walk up and down the scale, sparser at night.
        const odds = mood.boss ? 0.55 : mood.hour === "night" ? 0.22 : mood.hour === "dusk" ? 0.35 : 0.5;
        if (beat % 2 === 0 && rand() < odds) {
          melody = Math.max(0, Math.min(9, melody + Math.round((rand() - 0.5) * 3)));
          note(c, at, hz(key.root + 12 + deg(melody)), sixteenth * (mood.hour === "night" ? 6 : 2.5), mood.hour === "night" ? 0.05 : 0.06, mood.hour === "night" ? "sine" : key.wave);
        }
        // A boss's pulse: the root on every eighth, low.
        if (mood.boss && beat % 2 === 0) note(c, at, hz(key.root - 12), sixteenth * 0.9, 0.06, "square");
        // A long streak: hi-hats on the eighths.
        if (mood.streak >= 5 && beat % 2 === 0) hat(c, at, beat % 4 === 0 ? 0.05 : 0.03);
        // Lives low: a heartbeat on the one and the and-of-one.
        if (mood.danger > 0.3 && (beat === 0 || beat === 3)) note(c, at, 55, 0.18, 0.12 * mood.danger, "sine", 0.005);
        nextAt += sixteenth;
        step++;
      }
    },
    stop() {
      if (chain) chain.out.gain.setTargetAtTime(0, chain.ctx.currentTime, 0.1);
    },
  };
}
