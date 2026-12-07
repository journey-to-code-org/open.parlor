// Tower of Ryan's sounds, every one made on the spot with the Web Audio API: no recordings. Each
// cue is a small recipe of oscillators, filtered noise and envelopes, and each time it plays it is
// nudged a little (pitch, filter, decay, loudness, where it sits left to right), so the hundredth
// dart sounds like the first one's brother, not its copy. The game itself never hears any of this:
// the variation comes from Math.random here, on the screen, and the simulation stays as it was.
//
// Kept from running away in a dense wave: each cue has its own cooldown and its own cap on how many
// may sound at once, there is a cap on everything at once, and all of it goes through one master
// gain (the volume) and a limiter before the speakers. The table's sound switch is honoured through
// `arcadeAudio()`, which has no context while sound is off.
//
// Zero dependencies: the context comes from whoever makes the engine, so tests hand it a fake.
import type { ArcadeEvent } from "@journey-to-code/games";

export type Cue =
  | "build" | "upgrade" | "sell" | "send" | "wave" | "interest" | "over"
  | "dart" | "mortar" | "splash" | "frost" | "tesla" | "sniper" | "ballista"
  | "struck" | "towerDown" | "roadworks" | "laid" | "leak"
  | "pop" | "bossDown" | "nope" | "ui"
  // Wild
  | "burrow" | "heal" | "steal" | "split" | "slam" | "grumble" | "quake" | "fog" | "rush" | "mum"
  | "mutator" | "offer" | "nemesis" | "nemesisDown" | "raid" | "out" | "cleared"
  // Structures and elites (games 0.1.52)
  | "spikes" | "mined" | "unshield"
  // Powers, stripes, wild bosses and contracts (games 0.1.52)
  | "meteor" | "meteorHit" | "blizzard" | "promoted" | "enraged" | "contract" | "contractPaid" | "contractBroken"
  // Wild's perfect streak (games 0.1.53)
  | "streak" | "streakLost";

export interface CueHow {
  /** Left to right, -1 to 1. */
  pan?: number;
  /** A tower's level, 1 to 3. */
  level?: number;
  /** How much: gold for a send or interest, lives for a leak, what is left of a tower (0–1000) when struck, which jump of a chain. */
  amount?: number;
  /** Seconds from now to start (a mortar's splash lands after its shell flies). */
  delay?: number;
}

/** How often a cue may start, and how many of it may sound at once. */
export const CUE_LIMITS: Record<Cue, { cooldown: number; voices: number }> = {
  build: { cooldown: 0.06, voices: 2 },
  upgrade: { cooldown: 0.08, voices: 2 },
  sell: { cooldown: 0.06, voices: 2 },
  send: { cooldown: 0.3, voices: 1 },
  wave: { cooldown: 0.5, voices: 1 },
  interest: { cooldown: 0.2, voices: 1 },
  over: { cooldown: 1, voices: 1 },
  dart: { cooldown: 0.045, voices: 4 },
  mortar: { cooldown: 0.09, voices: 3 },
  splash: { cooldown: 0.09, voices: 3 },
  frost: { cooldown: 0.2, voices: 2 },
  tesla: { cooldown: 0.05, voices: 4 },
  sniper: { cooldown: 0.12, voices: 2 },
  ballista: { cooldown: 0.1, voices: 2 },
  struck: { cooldown: 0.08, voices: 3 },
  towerDown: { cooldown: 0.15, voices: 2 },
  roadworks: { cooldown: 0.3, voices: 1 },
  laid: { cooldown: 0.15, voices: 2 },
  leak: { cooldown: 0.15, voices: 2 },
  pop: { cooldown: 0.03, voices: 5 },
  bossDown: { cooldown: 0.4, voices: 1 },
  nope: { cooldown: 0.12, voices: 1 },
  ui: { cooldown: 0.04, voices: 2 },
  burrow: { cooldown: 0.12, voices: 2 },
  heal: { cooldown: 0.15, voices: 2 },
  steal: { cooldown: 0.12, voices: 2 },
  split: { cooldown: 0.06, voices: 3 },
  slam: { cooldown: 0.2, voices: 1 },
  grumble: { cooldown: 1.5, voices: 1 },
  quake: { cooldown: 2, voices: 1 },
  fog: { cooldown: 2, voices: 1 },
  rush: { cooldown: 2, voices: 1 },
  mum: { cooldown: 2, voices: 1 },
  mutator: { cooldown: 1, voices: 1 },
  offer: { cooldown: 1, voices: 1 },
  nemesis: { cooldown: 1, voices: 1 },
  nemesisDown: { cooldown: 1, voices: 1 },
  raid: { cooldown: 0.5, voices: 1 },
  out: { cooldown: 1, voices: 1 },
  cleared: { cooldown: 2, voices: 1 },
  spikes: { cooldown: 0.09, voices: 2 },
  mined: { cooldown: 0.08, voices: 2 },
  unshield: { cooldown: 0.1, voices: 2 },
  meteor: { cooldown: 0.2, voices: 2 },
  meteorHit: { cooldown: 0.15, voices: 2 },
  blizzard: { cooldown: 1, voices: 1 },
  promoted: { cooldown: 0.3, voices: 1 },
  enraged: { cooldown: 1, voices: 1 },
  contract: { cooldown: 1, voices: 1 },
  contractPaid: { cooldown: 1, voices: 1 },
  contractBroken: { cooldown: 1, voices: 1 },
  streak: { cooldown: 1, voices: 1 },
  streakLost: { cooldown: 1, voices: 1 },
};
/** The most sounds at once, all cues together. */
export const MAX_VOICES = 24;
/** The loudest any one sound starts, before the volume and the limiter. */
const PEAK = 0.5;

/** How far each play may wander: ± this share of pitch (in cents), filter, decay and loudness. */
export const VARIATION = { cents: 60, filter: 0.18, decay: 0.15, gain: 0.12, pan: 0.08 };

// The volume, shared by every engine (one table, one setting), saved between visits.
const KEY = "arcade.towerVolume";
let volume = 0.8;
try {
  const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  if (saved !== null && Number.isFinite(Number(saved))) volume = Math.min(1, Math.max(0, Number(saved)));
} catch {
  /* no storage: the default */
}
const listeners = new Set<(v: number) => void>();
export const towerVolume = () => volume;
export function setTowerVolume(v: number) {
  volume = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : volume;
  try {
    localStorage.setItem(KEY, String(volume));
  } catch {
    /* fine */
  }
  for (const l of listeners) l(volume);
}

const finite = (n: unknown, fallback: number) => (typeof n === "number" && Number.isFinite(n) ? n : fallback);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export interface TowerSfx {
  /** Play a cue. False when it didn't (no sound, cooling down, too many going). */
  play(cue: Cue, how?: CueHow): boolean;
  /** One tick's events from the game, as cues. A list heard before (the same view drawn again) is not heard twice. */
  hear(events: readonly ArcadeEvent[], fieldWidth: number, me?: number): void;
  /** How many sounds are going now. */
  sounding(): number;
}

/**
 * An engine. `audio` gives the context when sound may play (null when it is off or not yet
 * started by a tap); `rand` is the dice for the variation (Math.random, but a test can load them).
 */
export function createTowerSfx(audio: () => AudioContext | null, rand: () => number = Math.random): TowerSfx {
  let chain: { ctx: AudioContext; master: GainNode; noise: AudioBuffer } | null = null;
  const endsAt: { cue: Cue; end: number }[] = [];
  const lastAt = new Map<Cue, number>();
  const heard = new WeakSet<readonly ArcadeEvent[]>();
  listeners.add((v) => chain && chain.master.gain.setTargetAtTime(v, chain.ctx.currentTime, 0.02));

  /** The master gain and limiter, made once for a context. */
  function ready(): typeof chain {
    const ctx = audio();
    // Nothing until a tap or a key has started the context: browsers won't play before that.
    if (!ctx || ctx.state !== "running") return null;
    if (chain && chain.ctx === ctx) return chain;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-14, ctx.currentTime);
    limiter.knee.setValueAtTime(6, ctx.currentTime);
    limiter.ratio.setValueAtTime(20, ctx.currentTime);
    limiter.attack.setValueAtTime(0.003, ctx.currentTime);
    limiter.release.setValueAtTime(0.15, ctx.currentTime);
    limiter.connect(ctx.destination);
    const master = ctx.createGain();
    master.gain.setValueAtTime(volume, ctx.currentTime);
    master.connect(limiter);
    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = rand() * 2 - 1;
    chain = { ctx, master, noise };
    return chain;
  }

  /** ±share, at random. */
  const wobble = (share: number) => 1 + (rand() * 2 - 1) * share;

  function play(cue: Cue, how: CueHow = {}): boolean {
    if (volume <= 0) return false;
    const c = ready();
    if (!c) return false;
    const { ctx } = c;
    const now = ctx.currentTime;
    const limits = CUE_LIMITS[cue];
    if (!limits) return false;
    // Cooldown, then voices: this cue's own, and everything at once.
    if (now - (lastAt.get(cue) ?? -Infinity) < limits.cooldown) return false;
    for (let i = endsAt.length - 1; i >= 0; i--) if (endsAt[i]!.end <= now) endsAt.splice(i, 1);
    if (endsAt.length >= MAX_VOICES) return false;
    if (endsAt.filter((v) => v.cue === cue).length >= limits.voices) return false;
    lastAt.set(cue, now);

    const level = clamp(Math.round(finite(how.level, 1)), 1, 3);
    const amount = finite(how.amount, 0);
    const t0 = now + clamp(finite(how.delay, 0), 0, 2);
    // This play's own small differences.
    const pitch = Math.pow(2, ((rand() * 2 - 1) * VARIATION.cents) / 1200);
    const bright = wobble(VARIATION.filter);
    const long = wobble(VARIATION.decay);
    const loud = wobble(VARIATION.gain);
    const pan = clamp(finite(how.pan, 0) + (rand() * 2 - 1) * VARIATION.pan, -1, 1);

    // Where this sound goes: its own pan into the master.
    const outlet = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (outlet) {
      outlet.pan.setValueAtTime(pan, t0);
      outlet.connect(c.master);
    }
    const dest: AudioNode = outlet ?? c.master;
    let end = t0;

    /** An envelope: up to `peak` in `attack`, down to nothing over `decay`. */
    const env = (peak: number, attack: number, decay: number, at = t0) => {
      const g = ctx.createGain();
      const p = clamp(peak * loud, 0, PEAK);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, p), at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay * long);
      end = Math.max(end, at + attack + decay * long);
      return g;
    };
    /** A tone: a shape, from one pitch to another, through an envelope. */
    const tone = (type: OscillatorType, from: number, to: number, peak: number, attack: number, decay: number, at = t0, into: AudioNode = dest) => {
      const o = ctx.createOscillator();
      o.type = type;
      const f0 = clamp(from * pitch, 20, 18000);
      const f1 = clamp(to * pitch, 20, 18000);
      o.frequency.setValueAtTime(f0, at);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + attack + decay * long);
      const g = env(peak, attack, decay, at);
      o.connect(g).connect(into);
      o.start(at);
      o.stop(at + attack + decay * long + 0.05);
      return o;
    };
    /** Noise through a filter that may sweep, through an envelope. */
    const hiss = (type: BiquadFilterType, from: number, to: number, q: number, peak: number, attack: number, decay: number, at = t0) => {
      const src = ctx.createBufferSource();
      src.buffer = c.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      const f0 = clamp(from * bright, 30, 16000);
      const f1 = clamp(to * bright, 30, 16000);
      f.frequency.setValueAtTime(f0, at);
      if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, at + attack + decay * long);
      f.Q.setValueAtTime(clamp(q, 0.0001, 30), at);
      const g = env(peak, attack, decay, at);
      src.connect(f).connect(g).connect(dest);
      src.start(at, rand() * 0.5);
      src.stop(at + attack + decay * long + 0.05);
      return src;
    };

    switch (cue) {
      // ---- Economy and waves
      case "build":
        // A stone set down and a chime over it.
        hiss("lowpass", 500, 120, 1, 0.35, 0.004, 0.18);
        tone("triangle", 330, 330, 0.18, 0.005, 0.12, t0 + 0.03);
        tone("triangle", 495, 495, 0.14, 0.005, 0.16, t0 + 0.09);
        break;
      case "upgrade": {
        // Up an arpeggio: a note more, and higher and brighter, each level.
        const base = 392 * Math.pow(2, ((level - 1) * 4) / 12);
        const steps = [0, 4, 7, 12].slice(0, level + 1);
        steps.forEach((st, i) => tone(level === 3 ? "square" : "triangle", base * Math.pow(2, st / 12), base * Math.pow(2, st / 12), level === 3 ? 0.08 : 0.15, 0.004, 0.14 + level * 0.03, t0 + i * 0.06));
        hiss("highpass", 4000, 6000, 0.7, 0.04 * level, 0.01, 0.2, t0 + steps.length * 0.06);
        break;
      }
      case "sell":
        // Coins: two bright notes, down.
        tone("sine", 1318, 1318, 0.16, 0.002, 0.12);
        tone("sine", 988, 988, 0.16, 0.002, 0.2, t0 + 0.07);
        hiss("bandpass", 7000, 5000, 4, 0.05, 0.002, 0.15, t0 + 0.07);
        break;
      case "send": {
        // A rush of air, longer and louder the more time was given up (the gold it paid).
        const much = clamp(amount / 60, 0.2, 1);
        hiss("bandpass", 300, 3000, 1.2, 0.18 + 0.17 * much, 0.05, 0.35 + 0.5 * much);
        tone("sawtooth", 110, 220 + 220 * much, 0.06, 0.05, 0.4 + 0.4 * much);
        break;
      }
      case "wave": {
        // A horn; on a boss wave, lower and longer, with a tremble.
        const boss = amount > 0 && amount % 10 === 0;
        const root = boss ? 98 : 147;
        for (const mult of [1, 1.5]) {
          const o = tone("sawtooth", root * mult, root * mult * 0.98, 0.1, 0.08, boss ? 1.4 : 0.7);
          if (boss) {
            const lfo = ctx.createOscillator();
            const depth = ctx.createGain();
            lfo.frequency.setValueAtTime(7, t0);
            depth.gain.setValueAtTime(6, t0);
            lfo.connect(depth).connect(o.frequency);
            lfo.start(t0);
            lfo.stop(t0 + 1.6);
          }
        }
        hiss("lowpass", 200, 900, 1, 0.08, 0.1, boss ? 1.2 : 0.6);
        break;
      }
      case "interest": {
        // A trickle of coins, more for more gold.
        const coins = clamp(1 + Math.floor(amount / 20), 1, 5);
        for (let i = 0; i < coins; i++) tone("sine", 1568 + i * 110, 1568 + i * 110, 0.09, 0.002, 0.09, t0 + i * 0.055 + rand() * 0.015);
        break;
      }
      case "over":
        // A minor chord falling, the filter closing over it.
        for (const f of [220, 261.6, 329.6]) tone("sawtooth", f, f / 2, 0.08, 0.05, 1.6);
        hiss("lowpass", 1200, 80, 1, 0.15, 0.05, 1.8);
        break;

      // ---- Combat
      case "dart":
        // A tick and a short zip, higher and tighter each level.
        hiss("highpass", 3000, 3000, 0.7, 0.12, 0.001, 0.025);
        tone("square", 900 + level * 120, 520 + level * 80, 0.06, 0.002, 0.05);
        break;
      case "mortar":
        // A deep thump going up.
        tone("sine", 120, 55, 0.4, 0.003, 0.22);
        hiss("lowpass", 700, 150, 1, 0.22, 0.003, 0.15);
        break;
      case "splash":
        // Where it lands: a dull boom, bigger for a bigger shell.
        hiss("lowpass", 900 + level * 150, 90, 0.8, 0.32, 0.004, 0.35 + level * 0.08);
        tone("sine", 80, 40, 0.3, 0.004, 0.3);
        break;
      case "frost": {
        // A cold shimmer: two high tones with a quick vibrato, and a hiss.
        for (const f of [1600, 2400]) {
          const o = tone("sine", f + level * 80, f * 0.97, 0.05, 0.02, 0.4);
          const lfo = ctx.createOscillator();
          const depth = ctx.createGain();
          lfo.frequency.setValueAtTime(11 + rand() * 4, t0);
          depth.gain.setValueAtTime(f * 0.012, t0);
          lfo.connect(depth).connect(o.frequency);
          lfo.start(t0);
          lfo.stop(t0 + 0.5);
        }
        hiss("bandpass", 6000, 3000, 2, 0.06, 0.02, 0.35);
        break;
      }
      case "tesla": {
        // An arc: a saw that jumps about, and crackle. Each jump down a chain is higher and quieter.
        const jump = clamp(Math.round(amount) || 1, 1, 8);
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        const steps = 6;
        for (let i = 0; i < steps; i++) o.frequency.setValueAtTime(clamp((500 + rand() * 1500) * (1 + jump * 0.08) * pitch, 40, 9000), t0 + i * 0.012);
        const g = env(0.09 / Math.sqrt(jump), 0.001, 0.08);
        o.connect(g).connect(dest);
        o.start(t0);
        o.stop(t0 + 0.13);
        hiss("highpass", 2500, 5000, 0.8, 0.1 / Math.sqrt(jump), 0.001, 0.07);
        break;
      }
      case "ballista":
        // A heavy twang: the bowstring, and the thud of the stock.
        tone("triangle", 330, 180, 0.12, 0.002, 0.18);
        tone("sine", 90, 60, 0.12, 0.002, 0.1);
        break;
      case "sniper":
        // A crack and a long low tail.
        hiss("highpass", 2200, 1200, 0.7, 0.3, 0.001, 0.05);
        tone("sine", 200, 55, 0.25, 0.002, 0.35 + level * 0.05);
        break;

      // ---- Siege and breaches
      case "struck": {
        // A clank on stone and iron: two notes that don't agree, lower the less is left of the tower.
        const left = clamp(amount / 1000, 0, 1);
        const at = 0.7 + 0.3 * left;
        tone("triangle", 420 * at, 400 * at, 0.16, 0.001, 0.12);
        tone("triangle", 1130 * at, 1080 * at, 0.08, 0.001, 0.09);
        hiss("bandpass", 1800, 900, 2, 0.12, 0.001, 0.08);
        break;
      }
      case "towerDown": {
        // A rumble, and stones falling in it: longer for a taller tower.
        hiss("lowpass", 400, 60, 0.9, 0.4, 0.01, 0.9 + level * 0.25);
        tone("sine", 70, 35, 0.3, 0.01, 0.8);
        for (let i = 0; i < 3 + level * 2; i++) hiss("bandpass", 600 + rand() * 1400, 400, 3, 0.12, 0.002, 0.06, t0 + 0.1 + rand() * (0.6 + level * 0.2));
        break;
      }
      case "roadworks":
        // A pick into the ground.
        tone("triangle", 760, 700, 0.12, 0.001, 0.06);
        hiss("lowpass", 900, 200, 1, 0.16, 0.002, 0.1, t0 + 0.02);
        break;
      case "laid":
        // A hex of road stamped down.
        tone("sine", 150, 90, 0.3, 0.003, 0.14);
        hiss("lowpass", 600, 150, 1, 0.2, 0.003, 0.12);
        break;
      case "leak": {
        // An alarm buzz at the gate: longer and lower for more lives lost.
        const lives = clamp(amount || 1, 1, 10);
        const o = tone("square", 130 - lives * 4, 110 - lives * 4, 0.14, 0.01, 0.3 + lives * 0.04);
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.setValueAtTime(18, t0);
        depth.gain.setValueAtTime(12, t0);
        lfo.connect(depth).connect(o.frequency);
        lfo.start(t0);
        lfo.stop(t0 + 0.8);
        break;
      }
      case "pop":
        tone("sine", 640, 220, 0.12, 0.002, 0.07);
        hiss("bandpass", 1500, 600, 1.5, 0.08, 0.001, 0.05);
        break;
      case "bossDown":
        hiss("lowpass", 1400, 50, 0.8, 0.45, 0.005, 1.3);
        tone("sine", 90, 30, 0.4, 0.005, 1.1);
        tone("sawtooth", 220, 110, 0.06, 0.01, 0.9);
        break;
      case "nope":
        tone("square", 150, 140, 0.08, 0.002, 0.11);
        break;
      case "ui":
        tone("sine", 1200, 1100, 0.07, 0.001, 0.03);
        break;

      // ---- Wild
      case "burrow":
        // Earth giving way: a crunch, and a muffled thud under it.
        hiss("bandpass", 900, 300, 1.5, 0.22, 0.004, 0.22);
        tone("sine", 110, 60, 0.18, 0.005, 0.18);
        break;
      case "heal":
        // A soft rising chime.
        tone("sine", 660, 990, 0.08, 0.02, 0.3);
        tone("sine", 990, 1320, 0.05, 0.02, 0.3, t0 + 0.05);
        break;
      case "steal":
        // Coins snatched, and a little cackle (two quick notes, up and down).
        tone("sine", 1760, 1760, 0.1, 0.002, 0.06);
        tone("square", 620, 760, 0.04, 0.004, 0.05, t0 + 0.06);
        tone("square", 760, 560, 0.04, 0.004, 0.06, t0 + 0.12);
        break;
      case "spikes":
        // Iron punching up: a short metallic snick and a scrape.
        tone("square", 2400, 1600, 0.05, 0.001, 0.04);
        hiss("highpass", 4000, 2500, 2, 0.12, 0.001, 0.07);
        break;
      case "mined":
        // A pick on rock, then coins dropping into the cart.
        hiss("bandpass", 2200, 1800, 4, 0.12, 0.001, 0.05);
        tone("sine", 1568, 1568, 0.07, 0.002, 0.1, t0 + 0.08);
        tone("sine", 2093, 2093, 0.06, 0.002, 0.12, t0 + 0.14);
        break;
      case "meteor":
        // Something coming down: a long falling whistle.
        tone("sine", 2200, 380, 0.08, 0.05, 0.85);
        hiss("bandpass", 3000, 600, 3, 0.05, 0.1, 0.8);
        break;
      case "meteorHit":
        // The landing: a deep boom with rubble after it.
        tone("sine", 70, 28, 0.6, 0.002, 0.7);
        hiss("lowpass", 1800, 120, 0.8, 0.5, 0.002, 0.6);
        hiss("bandpass", 900, 400, 2, 0.15, 0.08, 0.4, t0 + 0.12);
        break;
      case "blizzard":
        // Wind getting up, and a cold shimmer.
        hiss("bandpass", 500, 1400, 4, 0.18, 0.4, 1.4);
        tone("sine", 1760, 1980, 0.04, 0.2, 1.0);
        tone("sine", 2637, 2349, 0.03, 0.3, 1.0, t0 + 0.1);
        break;
      case "promoted":
        // A short bugle: up a fourth, up a third.
        tone("triangle", 523, 523, 0.1, 0.01, 0.12);
        tone("triangle", 698, 698, 0.1, 0.01, 0.12, t0 + 0.12);
        tone("triangle", 880, 880, 0.12, 0.01, 0.3, t0 + 0.24);
        break;
      case "enraged":
        // A roar: a growl that climbs, with grit.
        tone("sawtooth", 70, 140, 0.25, 0.05, 0.9);
        hiss("lowpass", 600, 1400, 1, 0.25, 0.05, 0.8);
        break;
      case "contract":
        // A quill on paper, and a seal.
        hiss("highpass", 3000, 5000, 2, 0.06, 0.01, 0.25);
        tone("sine", 330, 300, 0.12, 0.002, 0.15, t0 + 0.25);
        break;
      case "contractPaid":
        // A till: two bells and coins.
        tone("sine", 1319, 1319, 0.1, 0.002, 0.25);
        tone("sine", 1760, 1760, 0.1, 0.002, 0.4, t0 + 0.1);
        hiss("bandpass", 6000, 6000, 6, 0.06, 0.002, 0.2, t0 + 0.15);
        break;
      case "streak":
        // Up a step, brighter for a longer streak: a rising arpeggio.
        tone("triangle", 784, 784, 0.08, 0.005, 0.1);
        tone("triangle", 988, 988, 0.08, 0.005, 0.1, t0 + 0.08);
        tone("triangle", 1175, 1175, 0.1, 0.005, 0.22, t0 + 0.16);
        break;
      case "streakLost":
        // The air let out: a falling slide.
        tone("sawtooth", 520, 160, 0.06, 0.01, 0.45);
        break;
      case "contractBroken":
        // Paper tearing, and a low note down.
        hiss("bandpass", 2500, 900, 1.5, 0.12, 0.01, 0.35);
        tone("triangle", 330, 220, 0.08, 0.02, 0.4, t0 + 0.1);
        break;
      case "unshield":
        // Glass going: a bright shatter falling away.
        hiss("highpass", 6000, 3000, 1, 0.18, 0.001, 0.25);
        tone("triangle", 2600, 900, 0.07, 0.001, 0.2);
        break;
      case "split":
        // A wet pop, twice.
        tone("sine", 500, 180, 0.14, 0.002, 0.08);
        tone("sine", 620, 220, 0.12, 0.002, 0.08, t0 + 0.06);
        break;
      case "slam":
        // A hammer on the ground: thud, and a ring of iron.
        tone("sine", 90, 40, 0.42, 0.002, 0.3);
        hiss("lowpass", 1200, 100, 0.9, 0.3, 0.002, 0.2);
        tone("triangle", 880, 860, 0.05, 0.002, 0.4, t0 + 0.01);
        break;
      case "grumble": {
        // Ryan muttering: a low voice, its vowel wandering, in three or four lumps.
        const lumps = 3 + Math.floor(rand() * 2);
        for (let i = 0; i < lumps; i++) {
          const at = t0 + i * (0.13 + rand() * 0.05);
          const f = 95 + rand() * 25;
          const o = ctx.createOscillator();
          o.type = "sawtooth";
          o.frequency.setValueAtTime(f * pitch, at);
          o.frequency.linearRampToValueAtTime(f * pitch * (0.85 + rand() * 0.2), at + 0.12);
          const vowel = ctx.createBiquadFilter();
          vowel.type = "bandpass";
          vowel.Q.setValueAtTime(5, at);
          vowel.frequency.setValueAtTime((500 + rand() * 400) * bright, at);
          vowel.frequency.linearRampToValueAtTime((700 + rand() * 500) * bright, at + 0.12);
          const g = env(0.22, 0.02, 0.12, at);
          o.connect(vowel).connect(g).connect(dest);
          o.start(at);
          o.stop(at + 0.2);
        }
        break;
      }
      case "quake":
        // The ground going: a long low rumble that swells and settles.
        hiss("lowpass", 160, 60, 0.7, 0.5, 0.3, 1.8);
        tone("sine", 45, 32, 0.35, 0.3, 1.6);
        break;
      case "fog":
        // A cold breath rolling in.
        hiss("bandpass", 400, 1200, 0.8, 0.12, 0.6, 1.4);
        break;
      case "rush":
        // Coins pouring.
        for (let i = 0; i < 8; i++) tone("sine", 1400 + rand() * 900, 1400 + rand() * 900, 0.07, 0.002, 0.08, t0 + i * 0.045 + rand() * 0.02);
        break;
      case "mum":
        // The doorbell: ding-dong.
        tone("sine", 659, 659, 0.2, 0.004, 0.6);
        tone("sine", 523, 523, 0.2, 0.004, 0.9, t0 + 0.35);
        break;
      case "mutator":
      case "cleared": {
        // Something changed for good: an arpeggio up (a longer one for a cleared level).
        const steps = cue === "cleared" ? [0, 4, 7, 12, 16, 19, 24] : [0, 3, 7, 10, 14];
        steps.forEach((st, i) => tone("triangle", 392 * Math.pow(2, st / 12), 392 * Math.pow(2, st / 12), 0.12, 0.004, 0.2, t0 + i * 0.07));
        hiss("highpass", 5000, 8000, 0.7, 0.05, 0.02, 0.5, t0 + steps.length * 0.07);
        break;
      }
      case "offer":
        // A question: three notes, the last left hanging up.
        [523, 659, 880].forEach((f, i) => tone("triangle", f, f, 0.12, 0.004, i === 2 ? 0.5 : 0.15, t0 + i * 0.12));
        break;
      case "nemesis":
        // It's back: a low sting, a half step that doesn't resolve.
        tone("sawtooth", 110, 104, 0.12, 0.02, 0.8);
        tone("sawtooth", 116.5, 110, 0.1, 0.02, 0.8);
        hiss("lowpass", 500, 120, 1, 0.08, 0.05, 0.7);
        break;
      case "nemesisDown":
        // Got it: a rising fifth, bright.
        tone("square", 392, 392, 0.08, 0.004, 0.18);
        tone("square", 587, 587, 0.08, 0.004, 0.35, t0 + 0.14);
        hiss("highpass", 4000, 7000, 0.7, 0.06, 0.01, 0.3, t0 + 0.14);
        break;
      case "raid":
        // A war horn, short.
        for (const mult of [1, 1.5]) tone("sawtooth", 165 * mult, 175 * mult, 0.08, 0.06, 0.5);
        break;
      case "out":
        // Someone out: three notes down.
        [440, 349, 262].forEach((f, i) => tone("triangle", f, f * 0.98, 0.12, 0.004, 0.25, t0 + i * 0.16));
        break;
    }
    endsAt.push({ cue, end: end + 0.05 });
    return true;
  }

  return {
    play,
    hear(events, fieldWidth, me = 0) {
      if (heard.has(events)) return;
      heard.add(events);
      const side = (x: number) => clamp((finite(x, fieldWidth / 2) / Math.max(1, fieldWidth)) * 2 - 1, -1, 1) * 0.8;
      for (const e of events) {
        const how: CueHow = { pan: side(e.x), level: (e as { level?: number }).level, amount: e.amount };
        switch (e.kind) {
          case "built": play("build", how); break;
          case "upgraded": play("upgrade", how); break;
          case "sold": play("sell", how); break;
          case "send": play("send", how); break;
          case "wave": play("wave", how); break;
          case "pay": play("interest", { ...how, amount: 60 }); break;
          case "interest": play("interest", how); break;
          case "over": play("over", how); break;
          case "shot": play("dart", how); break;
          case "snipe": play("sniper", how); break;
          case "bolt": play("ballista", how); break;
          case "zap": play("tesla", how); break;
          case "frost": play("frost", how); break;
          case "shell": {
            play("mortar", how);
            // The splash, where it lands, once the shell has flown (a moment, more for further).
            const far = e.to ? Math.hypot(e.to[0] - e.x, e.to[1] - e.y) : 1000;
            play("splash", { ...how, pan: e.to ? side(e.to[0]) : how.pan, delay: clamp(far / 6000, 0.15, 0.5) });
            break;
          }
          case "struck": play("struck", how); break;
          case "tower-down": play("towerDown", how); break;
          case "roadworks": play("roadworks", how); break;
          case "laid": play("laid", how); break;
          case "leak": play("leak", how); break;
          case "pop": play("pop", how); break;
          case "boss-down": play("bossDown", how); break;
          case "nope": if (e.seat === undefined || e.seat === me) play("nope", how); break;
          // Wild
          case "burrow":
          case "surface": play("burrow", how); break;
          case "heal": play("heal", how); break;
          case "steal": play("steal", how); break;
          case "pouch": play("interest", how); break;
          case "splitter": play("split", how); break;
          case "spikes": play("spikes", how); break;
          case "mined": if (e.seat === undefined || e.seat === me) play("mined", how); break;
          case "unshield": play("unshield", how); break;
          case "meteor": play("meteor", how); break;
          case "meteor-hit": play("meteorHit", how); break;
          case "blizzard": play("blizzard", how); break;
          case "promoted": play("promoted", how); break;
          case "enraged": play("enraged", how); break;
          case "contract": play("contract", how); break;
          case "contract-paid": play("contractPaid", how); break;
          case "contract-broken": play("contractBroken", how); break;
          case "streak": play("streak", how); break;
          case "streak-lost": play("streakLost", how); break;
          case "slam": play("slam", how); break;
          case "grumble": play("grumble", how); break;
          case "quake": play("quake", how); break;
          case "fog": play("fog", how); break;
          case "rush": play("rush", how); break;
          case "mum": play("mum", how); break;
          case "mutator": play("mutator", how); break;
          case "offer": play("offer", how); break;
          case "nemesis": play("nemesis", how); break;
          case "nemesis-down": play("nemesisDown", how); break;
          case "raid": play("raid", how); break;
          case "out": play("out", how); break;
          case "cleared": play("cleared", how); break;
          case "upkeep": play("sell", how); break;
        }
      }
    },
    sounding() {
      const c = audio();
      const now = c ? c.currentTime : 0;
      return endsAt.filter((v) => v.end > now).length;
    },
  };
}
