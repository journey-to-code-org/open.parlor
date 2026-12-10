// Shapestorm's music: made as it plays, not recorded. A driving synth loop in A minor that builds
// with the level: the kick from the start, the bass line at level 2, hi-hats at 3, a pad at 4, a
// lead at 6, and a little quicker every level. When the arena is crowded (or a well is on the field)
// the bass's filter opens and it gets brighter and harder; when a ship is lost it drops out for a
// bar. It's under the table's sound switch (it plays only while the arcade's audio is running) and
// stops while the game's paused.
//
// It's scheduled a little ahead on the audio clock (a look-ahead of a fifth of a second, topped up
// every 50 ms), so the beat stays steady however busy the page is.
import { arcadeAudio } from "../sounds";

/** The chords, a bar each: Am, F, C, G. Bass roots, and each chord's notes for the pad and lead. */
const BARS = [
  { root: 55, chord: [220, 261.63, 329.63] },
  { root: 43.65, chord: [174.61, 220, 261.63] },
  { root: 65.41, chord: [261.63, 329.63, 392] },
  { root: 49, chord: [196, 246.94, 293.66] },
];
/** The lead's pattern over a bar, in sixteenths: which note of the chord (an octave up), or none. */
const LEAD = [0, -1, 2, -1, 1, -1, 2, 1, 0, -1, 2, -1, 1, 2, -1, 1];
/** The bass's pattern over a bar: the root, its octave, or rest. */
const BASS = [1, 0, 2, 1, 1, 0, 2, 1, 1, 0, 2, 1, 1, 2, 1, 2];

export interface ShapestormMusic {
  /** What the game is like now: the level, how crowded (0 to 1), whether the game's going at all. */
  set(how: { level: number; heat: number; playing: boolean }): void;
  /** A ship lost: the music drops out for a bar. */
  drop(): void;
  hold(paused: boolean): void;
  stop(): void;
}

export function createShapestormMusic(): ShapestormMusic {
  let level = 1;
  let heat = 0;
  let playing = false;
  let held = false;
  let dropUntil = 0;
  let step = 0;
  let nextAt = 0;
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;

  const bpm = () => Math.min(152, 118 + level * 3);
  const sixteenth = () => 60 / bpm() / 4;

  function ensure(): boolean {
    const now = arcadeAudio();
    if (!now) return false;
    if (now !== ctx) {
      ctx = now;
      master = ctx.createGain();
      master.gain.value = 0.32;
      master.connect(ctx.destination);
      noise = null;
      nextAt = ctx.currentTime + 0.1;
    }
    return true;
  }

  const noiseBuf = (c: AudioContext) => {
    if (noise) return noise;
    const n = Math.floor(c.sampleRate * 0.25);
    noise = c.createBuffer(1, n, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  };

  function kick(t: number) {
    const c = ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(master!);
    o.start(t);
    o.stop(t + 0.25);
  }

  function hat(t: number, open: boolean) {
    const c = ctx!;
    const src = c.createBufferSource();
    src.buffer = noiseBuf(c);
    const f = c.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7000;
    const g = c.createGain();
    const dur = open ? 0.12 : 0.04;
    g.gain.setValueAtTime(open ? 0.12 : 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master!);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  function bass(t: number, freq: number, dur: number) {
    const c = ctx!;
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    o.type = "sawtooth";
    o.frequency.value = freq;
    f.type = "lowpass";
    // Opens with the heat: dark and round when it's quiet, biting when it's busy.
    const open = 260 + heat * 1800 + Math.min(10, level) * 40;
    f.frequency.setValueAtTime(open * 2.2, t);
    f.frequency.exponentialRampToValueAtTime(open, t + dur);
    f.Q.value = 6;
    g.gain.setValueAtTime(0.34, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function pad(t: number, chord: number[], dur: number) {
    const c = ctx!;
    for (const [i, freq] of chord.entries()) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.value = freq;
      o.detune.value = (i - 1) * 6;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(master!);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  function lead(t: number, freq: number, dur: number) {
    const c = ctx!;
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    o.type = "square";
    o.frequency.value = freq;
    f.type = "lowpass";
    f.frequency.value = 2200 + heat * 1500;
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9);
    o.connect(f).connect(g).connect(master!);
    o.start(t);
    o.stop(t + dur);
  }

  function play(t: number) {
    const s = step % 16;
    const bar = BARS[Math.floor(step / 16) % BARS.length]!;
    const len = sixteenth();
    if (t < dropUntil) return;
    if (s % 4 === 0) kick(t);
    if (level >= 2) {
      const b = BASS[s]!;
      if (b) bass(t, bar.root * b, len * 1.8);
    }
    if (level >= 3) {
      if (s % 4 === 2) hat(t, true);
      else if (level >= 5 && s % 2 === 1) hat(t, false);
    }
    if (level >= 4 && s === 0) pad(t, bar.chord, len * 16);
    if (level >= 6) {
      const n = LEAD[s]!;
      if (n >= 0) lead(t, bar.chord[n]! * 2, len * 1.6);
    }
  }

  const timer = setInterval(() => {
    if (!playing || held || !ensure()) return;
    const c = ctx!;
    // Behind (the tab was hidden, the sound was off): start again from now, on a bar.
    if (nextAt < c.currentTime - 0.05) {
      nextAt = c.currentTime + 0.05;
      step = Math.ceil(step / 16) * 16;
    }
    while (nextAt < c.currentTime + 0.2) {
      play(nextAt);
      nextAt += sixteenth();
      step++;
    }
  }, 50);

  return {
    set(how) {
      level = Math.max(1, how.level);
      heat = Math.max(0, Math.min(1, how.heat));
      if (how.playing && !playing && ctx) nextAt = ctx.currentTime + 0.1;
      playing = how.playing;
    },
    drop() {
      if (ctx) dropUntil = ctx.currentTime + sixteenth() * 16;
    },
    hold(paused) {
      held = paused;
      if (!paused && ctx) nextAt = ctx.currentTime + 0.1;
    },
    stop() {
      clearInterval(timer);
      playing = false;
      try {
        master?.disconnect();
      } catch {
        /* already gone */
      }
    },
  };
}
