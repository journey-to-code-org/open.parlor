// The game's sound, all of it made on the spot with Web Audio: there are no recordings. The music is
// written out below, a song for each place, and played by a small sequencer. Nothing plays until
// the page has been touched or a key pressed, as browsers ask.
//
// What this is built to (it was first built louder and busier, and was hard to listen to):
//  - It has to work on a phone's speaker. The bass sits where a small speaker can play it, and
//    nothing hisses: noise is kept under about 4 kHz.
//  - What is heard most is quietest. The player's gun fires several times a second, so it is a
//    short soft note, not a crack; the music is steady under it and nothing ducks it.
//  - Effects are dry. Only the music has a little echo.
//  - The music is put down half a second ahead, so a busy frame doesn't make it stumble.
//
// Mikey: to use recorded songs instead, give `song` a file for a place in RECORDED and it plays that
// (looping) in place of the written one.
import { EVENT, PLACE, THING, type GameEvent } from "./sim.ts";

let audio: AudioContext | undefined;
let out: GainNode; // everything
let fx: GainNode; // effects
let band: GainNode; // music
let lane: GainNode; // the song playing now: a new one for each song, so the last fades out under it
let echo: GainNode; // into a soft repeat, for the music
let analyser: AnalyserNode;
let hiss: AudioBuffer;
let muted = false;
const LOUD = 0.8;

/** A place's recorded song, if there is one: a URL to an audio file. */
export const RECORDED: Partial<Record<number | "title", string>> = {};

export function wake() {
  if (!audio) {
    audio = new AudioContext();
    // Only a ceiling, for the moments a lot goes off at once: set high enough that it leaves the
    // music alone the rest of the time.
    const ceiling = audio.createDynamicsCompressor();
    ceiling.threshold.value = -4;
    ceiling.knee.value = 2;
    ceiling.ratio.value = 16;
    ceiling.attack.value = 0.002;
    ceiling.release.value = 0.09;
    out = audio.createGain();
    out.gain.value = LOUD;
    analyser = audio.createAnalyser();
    analyser.fftSize = 2048;
    out.connect(ceiling).connect(analyser).connect(audio.destination);
    fx = audio.createGain();
    fx.gain.value = 0.6;
    band = audio.createGain();
    band.gain.value = 0.7;
    fx.connect(out);
    band.connect(out);
    // One soft repeat, dulled, a little of it fed back.
    echo = audio.createGain();
    const delay = audio.createDelay(0.5);
    delay.delayTime.value = 0.23;
    const dull = audio.createBiquadFilter();
    dull.type = "lowpass";
    dull.frequency.value = 1700;
    const back = audio.createGain();
    back.gain.value = 0.26;
    const wet = audio.createGain();
    wet.gain.value = 0.5;
    echo.connect(delay).connect(dull).connect(wet).connect(out);
    dull.connect(back).connect(delay);
    newLane();
    hiss = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    setInterval(schedule, 40);
  }
  void audio.resume();
}

/** A fresh way in for a song; the one before fades, with whatever of it was still to sound. */
function newLane() {
  const now = audio!.currentTime;
  lane?.gain.setTargetAtTime(0, now, 0.04);
  lane = audio!.createGain();
  lane.connect(band);
  const send = audio!.createGain();
  send.gain.value = 0.16;
  lane.connect(send).connect(echo);
}

export function toggleMute(): boolean {
  muted = !muted;
  if (audio) out.gain.setTargetAtTime(muted ? 0 : LOUD, audio.currentTime, 0.02);
  if (recorded) recorded.volume = muted ? 0 : 0.6;
  return muted;
}

/** How loud it is right now, and how bright: for checking it by measurement. */
export function meter(): { peak: number; rms: number; bright: number } {
  if (!audio) return { peak: 0, rms: 0, bright: 0 };
  const wave = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(wave);
  let peak = 0;
  let sum = 0;
  for (const v of wave) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  const bins = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(bins);
  let weight = 0;
  let total = 0;
  bins.forEach((db, i) => {
    const power = 10 ** (db / 10);
    weight += power * i;
    total += power;
  });
  return { peak, rms: Math.sqrt(sum / wave.length), bright: total ? ((weight / total) * audio.sampleRate) / analyser.fftSize : 0 };
}

// ---- the pieces sounds are made of ----

interface Tone {
  type?: OscillatorType;
  from: number;
  to?: number;
  dur: number;
  vol: number;
  /** Seconds from now. */
  at?: number;
  attack?: number;
  /** -1 left to 1 right. */
  pan?: number;
  /** A low-pass on it, in Hz, falling to `cutTo`. */
  cut?: number;
  cutTo?: number;
  into?: AudioNode;
  when?: number;
}

/** Sends a sound on its way: to one side if it has one, else straight in. */
function leave(node: AudioNode, pan = 0, into: AudioNode = fx) {
  if (Math.abs(pan) < 0.05) return void node.connect(into);
  const place = audio!.createStereoPanner();
  place.pan.value = Math.max(-1, Math.min(1, pan)) * 0.7;
  node.connect(place).connect(into);
}

function tone(t: Tone) {
  if (!audio) return;
  const start = t.when ?? audio.currentTime + (t.at ?? 0);
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = t.type ?? "sine";
  osc.frequency.setValueAtTime(t.from, start);
  if (t.to) osc.frequency.exponentialRampToValueAtTime(Math.max(t.to, 1), start + t.dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(t.vol, start + (t.attack ?? 0.006));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + t.dur);
  let last: AudioNode = osc;
  if (t.cut) {
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(t.cut, start);
    if (t.cutTo) filter.frequency.exponentialRampToValueAtTime(t.cutTo, start + t.dur);
    last = osc.connect(filter);
  }
  leave(last.connect(gain), t.pan, t.into);
  osc.start(start);
  osc.stop(start + t.dur + 0.02);
}

interface Noise {
  dur: number;
  vol: number;
  from: number;
  to?: number;
  kind?: BiquadFilterType;
  q?: number;
  at?: number;
  attack?: number;
  pan?: number;
  into?: AudioNode;
  when?: number;
}

/** The highest any noise is let through at: above this it is hiss, and a small speaker makes it harsh. */
const HISS = 4000;

function noise(n: Noise) {
  if (!audio) return;
  const start = n.when ?? audio.currentTime + (n.at ?? 0);
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = hiss;
  filter.type = n.kind === "bandpass" ? "bandpass" : "lowpass";
  filter.Q.value = n.q ?? 0.8;
  filter.frequency.setValueAtTime(Math.min(n.from, HISS), start);
  if (n.to) filter.frequency.exponentialRampToValueAtTime(Math.min(n.to, HISS), start + n.dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(n.vol, start + (n.attack ?? 0.004));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
  leave(source.connect(filter).connect(gain), n.pan, n.into);
  source.start(start, Math.random(), n.dur + 0.05);
}

/** Notes one after another: a little tune. */
function tune(notes: number[], gap: number, each: Partial<Tone> & { vol: number; dur: number }) {
  notes.forEach((from, i) => tone({ ...each, from, at: (each.at ?? 0) + i * gap }));
}

// The same sound asked for many times in a moment is played once.
const lately = new Map<string, number>();
function fresh(name: string, gap = 0.03): boolean {
  const now = audio?.currentTime ?? 0;
  if (now - (lately.get(name) ?? -1) < gap) return false;
  lately.set(name, now);
  return true;
}

// ---- the effects ----

const olden = (place: number) => place === PLACE.CASTLE || place === PLACE.SIEGE || place === PLACE.TIMBER;

/** An explosion of a size: a thump and a low roar. */
function blast(size: number, pan: number) {
  if (!fresh("blast", 0.07)) return;
  tone({ from: 105 / size, to: 38, dur: 0.24 * size, vol: 0.34, pan });
  noise({ dur: 0.3 * size, vol: 0.2, from: 1500, to: 110, pan });
}

/**
 * A player's gun, each its own: pistol, Small, Medium, Large, Freaking huge. These are heard more
 * than anything else in the game, so they are short, soft notes with no hiss in them.
 */
function gun(weapon: number, pan: number) {
  if (!fresh(`gun${weapon}`, 0.06)) return;
  switch (weapon) {
    case 1: // little rounds, very fast: a light tick
      return tone({ type: "triangle", from: 1250, to: 620, dur: 0.04, vol: 0.085, pan });
    case 2: // three in a fan: a short low bark
      tone({ type: "square", from: 500, to: 170, dur: 0.09, vol: 0.07, cut: 1700, pan });
      return noise({ dur: 0.06, vol: 0.05, from: 1500, to: 500, pan });
    case 3: // goes through things: a falling beam
      return tone({ type: "sawtooth", from: 880, to: 210, dur: 0.18, vol: 0.075, cut: 2000, cutTo: 500, pan });
    case 4: // one great shell: a cough
      tone({ from: 140, to: 48, dur: 0.26, vol: 0.34, pan });
      return noise({ dur: 0.2, vol: 0.1, from: 700, to: 250, pan });
    default: // the pistol: a small "pew"
      return tone({ type: "square", from: 860, to: 320, dur: 0.055, vol: 0.065, cut: 2400, pan });
  }
}

/** The sound of something that happened in the game, in a place, at a spot (-1 left to 1 right). */
export function play(event: GameEvent, place = 0, pan = 0) {
  if (!audio) return;
  const kind = event.a & 255;
  switch (event.kind) {
    case EVENT.SHOT:
      return gun(event.b, pan);
    case EVENT.FOE_SHOT:
      if (!fresh(`foe${kind}${event.b}`, 0.05)) return;
      if (kind === THING.BOSS) {
        if (event.b === 1) {
          // A rocket leaving.
          noise({ dur: 0.5, vol: 0.18, from: 500, to: 2600, kind: "bandpass", q: 2, pan });
          return tone({ from: 90, to: 50, dur: 0.2, vol: 0.24, pan });
        }
        if (event.b === 2) return noise({ dur: 0.22, vol: 0.132, from: 700, to: 1800, kind: "bandpass", q: 0.9, pan });
        tone({ type: "square", from: 190, to: 70, dur: 0.09, vol: 0.18, cut: 1200, pan });
        return noise({ dur: 0.07, vol: 0.18, from: 2400, to: 400, pan });
      }
      if (kind === THING.THROWER) return tone({ from: 420, to: 980, dur: 0.3, vol: 0.072, pan }); // a whistle going up
      if (kind === THING.TORCHER) return noise({ dur: 0.2, vol: 0.12, from: 600, to: 1600, kind: "bandpass", q: 0.8, pan });
      if (kind === THING.DRONE) return tune([1500, 1100], 0.04, { type: "triangle", dur: 0.07, vol: 0.084, pan });
      if (kind === THING.TURRET) {
        tone({ type: "square", from: 240, to: 90, dur: 0.1, vol: 0.144, cut: 1500, pan });
        return noise({ dur: 0.06, vol: 0.12, from: 2000, pan });
      }
      if (olden(place)) {
        // A bowstring.
        tone({ type: "triangle", from: 240, to: 170, dur: 0.16, vol: 0.12, pan });
        return noise({ dur: 0.04, vol: 0.06, from: 3000, pan });
      }
      tone({ type: "sawtooth", from: 520, to: 180, dur: 0.07, vol: 0.084, cut: 2400, pan });
      return noise({ dur: 0.04, vol: 0.084, from: 3000, pan });
    case EVENT.JUMP:
      return tone({ type: "triangle", from: 250, to: 520, dur: 0.11, vol: 0.072, pan });
    case EVENT.LAND:
      tone({ from: 110, to: 50, dur: 0.09, vol: 0.168, pan });
      return noise({ dur: 0.06, vol: 0.06, from: 900, to: 200, pan });
    case EVENT.DASH:
      return noise({ dur: 0.2, vol: 0.156, from: 500, to: 4200, kind: "bandpass", q: 1.2, pan });
    case EVENT.SWING:
      return noise({ dur: 0.14, vol: 0.12, from: 2600, to: 500, kind: "bandpass", q: 1.6, pan });
    case EVENT.SPARK:
      if (event.a === 1 && event.b === 1) return blast(0.6, pan);
      if (!fresh("tick", 0.09)) return;
      return noise({ dur: 0.025, vol: 0.06, from: 5000, pan });
    case EVENT.HIT:
      if (!fresh(`hit${kind}`, 0.07)) return;
      if (kind === THING.BOSS) {
        tone({ type: "square", from: 320, to: 210, dur: 0.07, vol: 0.084, cut: 2200, pan });
        return noise({ dur: 0.05, vol: 0.096, from: 3400, kind: "bandpass", q: 3, pan });
      }
      if ((kind === THING.BRUTE || kind === THING.THROWER) && olden(place)) return tone({ from: 170, to: 80, dur: 0.07, vol: 0.156, pan }); // a thud
      tone({ type: "square", from: 1500, to: 900, dur: 0.04, vol: 0.06, pan }); // a clank
      return noise({ dur: 0.03, vol: 0.084, from: 4200, kind: "bandpass", q: 2.5, pan });
    case EVENT.DESTROYED:
      switch (kind) {
        case THING.BOSS:
          for (let n = 0; n < 9; n++) setTimeout(() => blast(1 + Math.random() * 0.8, pan + (Math.random() - 0.5)), n * 190);
          return tone({ type: "sawtooth", from: 300, to: 30, dur: 2, vol: 0.18, cut: 900, cutTo: 80 });
        case THING.CAPSULE: // glass
          tune([1320, 1760, 2640], 0.035, { dur: 0.3, vol: 0.072, pan });
          return noise({ dur: 0.07, vol: 0.084, from: 6000, pan });
        case THING.TURRET:
          tone({ type: "square", from: 500, to: 60, dur: 0.3, vol: 0.12, cut: 1800, pan });
          return blast(1.1, pan);
        case THING.DRONE: // whines down and pops
          tone({ type: "sawtooth", from: 1400, to: 160, dur: 0.24, vol: 0.084, cut: 3000, pan });
          return setTimeout(() => blast(0.6, pan), 160);
        case THING.HOUND:
          tone({ type: "square", from: 900, to: 1700, dur: 0.07, vol: 0.06, pan });
          return blast(0.5, pan);
        case THING.BRUTE:
        case THING.THROWER:
        case THING.TORCHER:
          if (place !== PLACE.VALLEY && place !== PLACE.DAM) {
            // A grunt and a fall.
            tone({ type: "sawtooth", from: 170, to: 80, dur: 0.2, vol: 0.12, cut: 700, pan });
            return tone({ from: 90, to: 45, dur: 0.14, vol: 0.204, at: 0.12, pan });
          }
          return blast(0.7, pan);
        default:
          if (olden(place)) {
            tone({ type: "sawtooth", from: 200, to: 90, dur: 0.18, vol: 0.108, cut: 800, pan });
            return tone({ from: 90, to: 45, dur: 0.14, vol: 0.18, at: 0.1, pan });
          }
          noise({ dur: 0.12, vol: 0.12, from: 1800, to: 300, kind: "bandpass", q: 2, pan }); // a crunch
          return blast(0.7, pan);
      }
    case EVENT.BOOM:
      return blast(1.5, pan);
    case EVENT.HURT:
      tone({ type: "sawtooth", from: 260, to: 70, dur: 0.24, vol: 0.18, cut: 1500, pan });
      return noise({ dur: 0.1, vol: 0.12, from: 1200, pan });
    case EVENT.DIED:
      tune([440, 370, 294, 220, 147], 0.09, { type: "square", dur: 0.16, vol: 0.084, cut: 1800 });
      return blast(0.9, pan);
    case EVENT.BACK:
      return tune([294, 440, 587], 0.06, { type: "triangle", dur: 0.14, vol: 0.072 });
    case EVENT.PICKUP: {
      // Each thing has its own few notes.
      const notes = [[660, 880], [880, 1175, 1568], [659, 784, 988], [392, 523, 659, 784], [196, 262, 330, 392, 523], [523, 659, 784]][event.b] ?? [660, 880];
      return tune(notes, 0.055, { type: event.b === 5 ? "sine" : "square", dur: 0.14, vol: 0.072, cut: 3200 });
    }
    case EVENT.COMBO:
      // A step higher with each one more.
      return tone({ type: "triangle", from: 520 * 2 ** (event.b / 6), dur: 0.09, vol: 0.084 });
    case EVENT.LIFE:
      return tune([523, 659, 784, 1047, 1319, 1568], 0.07, { type: "square", dur: 0.16, vol: 0.084, cut: 4000 });
    case EVENT.BONUS:
      return tune([988, 1319], 0.07, { dur: 0.22, vol: 0.072, at: 0.5 + event.b * 0.5 });
    case EVENT.CLEARED: {
      // A fanfare, in thirds.
      const notes = [523, 523, 523, 659, 784, 1047];
      const gaps = [0, 0.14, 0.28, 0.42, 0.62, 0.84];
      notes.forEach((from, i) => {
        tone({ type: "square", from, dur: i === 5 ? 0.9 : 0.16, vol: 0.084, at: gaps[i], cut: 3000 });
        tone({ type: "sawtooth", from: from * 1.26, dur: i === 5 ? 0.9 : 0.16, vol: 0.048, at: gaps[i], cut: 2400 });
      });
      return;
    }
    case EVENT.STAGE:
      return noise({ dur: 0.7, vol: 0.084, from: 300, to: 5000, kind: "bandpass", q: 1.5 });
    case EVENT.BOSS:
      // A siren, three times, over something heavy arriving.
      for (let n = 0; n < 3; n++) tune([620, 470], 0.2, { type: "sawtooth", dur: 0.2, vol: 0.084, at: n * 0.42, cut: 2000 });
      return tone({ from: 70, to: 38, dur: 1.2, vol: 0.3 });
    case EVENT.OVER:
      return tune([392, 370, 330, 294, 196], 0.22, { type: "triangle", dur: 0.5, vol: 0.096 });
  }
}

/** Starting a game from the title. */
export function confirm() {
  tune([523, 784, 1047], 0.06, { type: "square", dur: 0.14, vol: 0.084, cut: 3200 });
}

// ---- the music ----

const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  // The fifth mode of the harmonic minor: the sound of the old city.
  hijaz: [0, 1, 4, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

type Voice = "saw" | "square" | "pluck" | "bell" | "soft";

/**
 * A song: four bars, round and round. Each line is sixteen steps to a bar. Drums: x is a hit. Bass:
 * x the chord's root, o an octave up, 5 its fifth. Lead: a note of the scale (0 the key's root, 7
 * an octave up, a to e higher still), a dot for a rest.
 */
interface Song {
  bpm: number;
  /** The key's root, as a MIDI note, for the bass. */
  root: number;
  scale: number[];
  /** The chord of each bar, as a step of the scale. */
  bars: number[];
  kick: string;
  snare: string;
  hat: string;
  tom?: string;
  bass: string;
  bassVoice: OscillatorType;
  lead: [string, string, string, string];
  leadVoice: Voice;
  /** Broken chords under it, as which chord note (0 to 3) on each step. */
  arp?: string;
  arpVoice?: Voice;
  /** Held chords behind it all. */
  pad?: boolean;
  /** How far the off-beats lean back, 0 to about 0.2. */
  swing?: number;
}

const SONGS: Partial<Record<number | "title", Song>> = {
  // Heroes: bright and marching.
  title: {
    bpm: 126, root: 45, scale: SCALES.minor, bars: [0, 5, 2, 6],
    kick: "x...x...x...x...", snare: "....x.......x...", hat: "..x...x...x...x.",
    bass: "x.x.x.x.x.x.x.xo", bassVoice: "sawtooth",
    lead: ["7...7.9.a...9.7.", "5...5.7.9...7.5.", "4...4.5.7...9.7.", "6...6.8.9.8.6.4."], leadVoice: "square",
    arp: "0.1.2.3.2.1.0.1.", arpVoice: "soft", pad: true,
  },
  // The refinery: machinery, driving.
  [PLACE.REFINERY]: {
    bpm: 132, root: 40, scale: SCALES.minor, bars: [0, 0, 5, 6],
    kick: "x...x...x..xx...", snare: "....x.......x..x", hat: "x.x.x.x.x.x.x.x.",
    bass: "x.xx.xx.x.xx.xo.", bassVoice: "sawtooth",
    lead: ["0..3..5.7..5..3.", "0..3..5.7.8.7.5.", "5..7..9.a..9..7.", "6..8..9.8.6.4.6."], leadVoice: "saw",
  },
  // The lab: slow, bells in the dark.
  [PLACE.LAB]: {
    bpm: 104, root: 37, scale: SCALES.minor, bars: [0, 5, 0, 3],
    kick: "x.........x.....", snare: "........x.......", hat: "..x...x...x...xx",
    bass: "x.......x..x....", bassVoice: "triangle",
    lead: ["7.....9...7...4.", "5.....7...9...7.", "7...9...b...9.7.", "5.....7...5...3."], leadVoice: "bell", pad: true,
  },
  // The flooded warehouse: deep and dripping.
  [PLACE.WAREHOUSE]: {
    bpm: 96, root: 38, scale: SCALES.minor, bars: [0, 0, 3, 4],
    kick: "x.....x...x.....", snare: "....x.......x...", hat: "..o...x...o...x.",
    bass: "x..x....x.x.....", bassVoice: "triangle",
    lead: ["9.......7.......", "4.......2.......", "a.......7...5...", "8.......6......."], leadVoice: "bell",
    arp: "0...2...1...3...", arpVoice: "pluck", pad: true,
  },
  // The parts warehouse: a working shuffle.
  [PLACE.GARAGE]: {
    bpm: 116, root: 40, scale: SCALES.dorian, bars: [0, 3, 0, 4], swing: 0.14,
    kick: "x..x..x...x..x..", snare: "....x.......x...", hat: "x.xxx.xxx.xxx.xx",
    bass: "x..x.x..x.xo.x..", bassVoice: "square",
    lead: ["0.2.3.4.7...4.3.", "3.5.6.7.a...7.6.", "0.2.3.4.7.9.7.4.", "4.6.7.8.b...8.6."], leadVoice: "square",
  },
  // The drowned valley: slow and sad.
  [PLACE.VALLEY]: {
    bpm: 88, root: 45, scale: SCALES.minor, bars: [0, 5, 3, 4],
    kick: "x.......x.......", snare: "....x.......x...", hat: "..x...x...x...x.",
    bass: "x.......x.......", bassVoice: "triangle",
    lead: ["7...9...b...9...", "5...7...9...7...", "3...5...7...5.4.", "4...6...8...6..."], leadVoice: "pluck",
    arp: "0.2.1.3.0.2.1.2.", arpVoice: "soft", pad: true,
  },
  // The dam: tense, climbing.
  [PLACE.DAM]: {
    bpm: 124, root: 38, scale: SCALES.minor, bars: [0, 6, 5, 4],
    kick: "x..x..x.x..x..x.", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x.", tom: "..........x.x.xx",
    bass: "xxx.xxx.xxx.xxxo", bassVoice: "sawtooth",
    lead: ["0.2.4.5.7.5.4.2.", "6.8.a.b.d.b.a.8.", "5.7.9.a.c.a.9.7.", "4.6.8.9.b.9.8.6."], leadVoice: "saw",
  },
  // The timber town: a picked string and a stomp.
  [PLACE.TIMBER]: {
    bpm: 122, root: 43, scale: SCALES.major, bars: [0, 3, 0, 4], swing: 0.16,
    kick: "x.......x.......", snare: "....x.......x...", hat: "..x...x...x...x.",
    bass: "x...5...x...5...", bassVoice: "triangle",
    lead: ["0.2.4.7.9.7.4.2.", "3.5.7.a.c.a.7.5.", "0.2.4.7.9.b.9.7.", "4.6.8.b.d.b.8.6."], leadVoice: "pluck",
    arp: ".0.2.1.2.0.2.1.3", arpVoice: "pluck", pad: true,
  },
  // The castle: a lute over a drone.
  [PLACE.CASTLE]: {
    bpm: 108, root: 38, scale: SCALES.dorian, bars: [0, 6, 3, 0],
    kick: "x.....x...x.....", snare: "................", hat: "..x.x...x.x...x.",
    bass: "x.......5.......", bassVoice: "triangle",
    lead: ["7..9.a..9..7.5..", "6..8.9..8..6.4..", "3..5.7..a..7.5..", "7..9.a..b..a.9.7"], leadVoice: "pluck",
    arp: "0.....2.....1...", arpVoice: "pluck", pad: true,
  },
  // The siege: war drums and a reed.
  [PLACE.SIEGE]: {
    bpm: 112, root: 40, scale: SCALES.hijaz, bars: [0, 1, 0, 6],
    kick: "x.....x.x.....x.", snare: "............x...", hat: "................", tom: "..x.x.....x.x.xx",
    bass: "x...x...x...x.x.", bassVoice: "sawtooth",
    lead: ["7.8.9.8.7...4.5.", "8.9.a.9.8...5.7.", "7.8.9.a.b.a.9.8.", "6.8.a.8.6...6.5."], leadVoice: "square", pad: true,
  },
  // The time storm: fast, bright, running broken chords.
  [PLACE.TIME]: {
    bpm: 138, root: 42, scale: SCALES.minor, bars: [0, 5, 3, 6],
    kick: "x...x...x...x...", snare: "....x.......x...", hat: ".xx..xx..xx..xx.",
    bass: "x.x.x.x.x.x.x.x.", bassVoice: "sawtooth",
    lead: ["7.......9.......", "c.......9.......", "a.......c...a...", "8.......a...d..."], leadVoice: "square",
    arp: "0123012301230123", arpVoice: "saw", pad: true,
  },
};

let playing: Song | undefined;
let heat = false; // the boss is here: faster and busier
let step = 0;
let next = 0;
let recorded: HTMLAudioElement | undefined;

/** Plays a place's song (or the title's), or nothing. With `boss`, it is pushed harder. */
export function song(which: number | "title" | null, boss = false) {
  recorded?.pause();
  recorded = undefined;
  const file = which === null ? undefined : RECORDED[which];
  if (file) {
    recorded = new Audio(file);
    recorded.loop = true;
    recorded.volume = muted ? 0 : 0.6;
    void recorded.play().catch(() => {});
    if (audio && playing) newLane();
    playing = undefined;
    return;
  }
  const wanted = which === null ? undefined : SONGS[which];
  if (wanted !== playing) {
    step = 0;
    next = (audio?.currentTime ?? 0) + 0.08;
    // What was put down ahead of the old song goes quiet with it.
    if (audio) newLane();
  }
  playing = wanted;
  heat = boss;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const degree = (s: Song, d: number) => s.root + s.scale[((d % 7) + 7) % 7]! + 12 * Math.floor(d / 7);

function voice(kind: Voice, midi: number, when: number, dur: number, vol: number) {
  const from = hz(midi);
  const into = lane;
  switch (kind) {
    case "saw":
      return tone({ type: "sawtooth", from, dur, vol: vol * 0.8, when, cut: 2000, cutTo: 700, into });
    case "square":
      return tone({ type: "square", from, dur, vol: vol * 0.7, when, cut: 1900, into });
    case "pluck": // a picked string: bright, then gone
      tone({ type: "triangle", from, dur: 0.42, vol, when, into });
      return tone({ type: "square", from: from * 2, dur: 0.05, vol: vol * 0.2, when, cut: 2400, into });
    case "bell": // a round note with the twelfth ringing over it
      tone({ from, dur: 0.8, vol, when, into });
      return tone({ from: from * 3, dur: 0.28, vol: vol * 0.16, when, into });
    default:
      return tone({ type: "triangle", from, dur, vol, when, into });
  }
}

/** How far ahead the music is put down, in seconds: enough that a slow frame on a phone is not heard. */
const AHEAD = 0.5;

/** Puts the next few steps of the song into the future, ahead of when they sound. */
function schedule() {
  if (!audio || !playing || muted) return;
  const s = playing;
  const into = lane;
  const length = 60 / (s.bpm * (heat ? 1.07 : 1)) / 4;
  if (next < audio.currentTime) next = audio.currentTime + 0.05;
  while (next < audio.currentTime + AHEAD) {
    const at = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const chord = s.bars[bar]!;
    const when = next + (at % 2 ? (s.swing ?? 0) * length : 0);
    if (s.kick[at] === "x") tone({ from: 125, to: 50, dur: 0.12, vol: 0.32, when, into });
    if (s.snare[at] === "x") {
      noise({ dur: 0.1, vol: 0.15, from: 1700, kind: "bandpass", q: 0.8, when, into });
      tone({ type: "triangle", from: 190, to: 130, dur: 0.06, vol: 0.1, when, into });
    }
    const hat = s.hat[at];
    if (hat === "x" || hat === "o" || (heat && at % 2 === 1)) noise({ dur: hat === "o" ? 0.1 : 0.03, vol: 0.045, from: 3800, kind: "bandpass", q: 1.4, when, into });
    if (s.tom?.[at] === "x") tone({ from: at % 4 === 0 ? 150 : 115, to: 75, dur: 0.18, vol: 0.28, when, into });
    const low = s.bass[at];
    if (low && low !== ".") {
      // An octave under the tune and no lower: 70 to 110 Hz or so, with something an octave above
      // it that a phone's speaker can play.
      const note = degree(s, chord + (low === "5" ? 4 : 0)) + (low === "o" || (heat && at % 4 === 2) ? 12 : 0);
      tone({ type: s.bassVoice, from: hz(note), dur: length * 1.7, vol: s.bassVoice === "triangle" ? 0.3 : 0.17, when, cut: 800, cutTo: 260, into });
      tone({ type: "triangle", from: hz(note + 12), dur: length * 1.4, vol: 0.07, when, into });
    }
    const high = s.lead[bar]![at];
    if (high && high !== ".") voice(s.leadVoice, degree(s, parseInt(high, 36)) + 12, when, length * 2.6, 0.15);
    const broken = s.arp?.[at];
    if (broken && broken !== ".") voice(s.arpVoice ?? "soft", degree(s, chord + [0, 2, 4, 7][Number(broken)]!) + 12, when, length * 1.4, 0.06);
    if (s.pad && at === 0) {
      // The bar's chord, held softly behind it all.
      for (const up of [0, 2, 4]) tone({ type: "triangle", from: hz(degree(s, chord + up) + 12), dur: length * 16, vol: 0.035, attack: length * 3, when, into });
    }
    step++;
    next += length;
  }
}
