// Iceberg Ahead!'s sounds and buzzes: made on the spot with the Web Audio API through Shapestorm's
// pieces (one compressor, under the table's sound switch; buzzes under the vibration setting). A
// real machine's: the clack of a flipper, the pop of a bumper, the ding of a lane, chimes for the
// big moments, a ship's horn off the ramps, and a spooky little tune when the multiball starts.
import { soundKit } from "../shapes/sound";

const { out, tone, hiss, room, buzz, runNote } = soundKit;

export const pinballSound = {
  /** A flipper going up: a solenoid's clack. */
  flip(pan = 0) {
    const o = out();
    if (!o || !room(`flip${pan > 0 ? "r" : "l"}`, 40)) return;
    tone(o, "square", 120, 70, 0.05, 0.12, 0, { type: "lowpass", freq: 900 }, pan);
    hiss(o, 0.04, 0.1, 3000, 600, "bandpass", 0, pan);
  },
  /** The ball off a flipper, hard: a meaty thock. */
  thock(power: number, pan = 0) {
    const o = out();
    if (!o || !room("thock", 50)) return;
    tone(o, "sine", 200, 90, 0.08, Math.min(0.25, 0.08 + power / 2500), 0, undefined, pan);
  },
  /** A pop bumper firing: a bright pop and a ring. */
  bumper(pan = 0) {
    const o = out();
    if (!o || !room("bumper", 45)) return;
    tone(o, "square", 880, 440, 0.07, 0.07, 0, { type: "bandpass", freq: 1200, q: 2 }, pan);
    tone(o, "sine", 1320, 1320, 0.18, 0.05, 0.01, undefined, pan);
    hiss(o, 0.05, 0.1, 5000, 1500, "highpass", 0, pan);
  },
  /** A slingshot: a snappy thwack. */
  sling(pan = 0) {
    const o = out();
    if (!o || !room("sling", 60)) return;
    tone(o, "triangle", 300, 150, 0.06, 0.1, 0, undefined, pan);
    hiss(o, 0.06, 0.12, 2500, 400, "lowpass", 0, pan);
  },
  /** The ball against a wall or a post. */
  thud(power: number, pan = 0) {
    const o = out();
    if (!o || !room("thud", 70)) return;
    tone(o, "sine", 140, 80, 0.05, Math.min(0.12, power / 600), 0, undefined, pan);
  },
  /** A drop target going down: a clunk and a rising note for its letter. */
  target(letter: number, pan = 0) {
    const o = out();
    if (!o) return;
    hiss(o, 0.08, 0.15, 1800, 300, "lowpass", 0, pan);
    tone(o, "triangle", runNote(5 + letter), runNote(5 + letter), 0.25, 0.07, 0.02, undefined, pan);
  },
  /** A top lane lit: a ding. */
  lane(i: number, pan = 0) {
    const o = out();
    if (!o) return;
    tone(o, "sine", runNote(10 + i * 2), runNote(10 + i * 2), 0.35, 0.07, 0, undefined, pan);
  },
  /** All three lanes: a chime up the scale. */
  bonusX() {
    const o = out();
    if (!o) return;
    [0, 2, 4, 7].forEach((step, i) => tone(o, "sine", runNote(10 + step), runNote(10 + step), 0.3, 0.07, i * 0.07));
  },
  /** WIZARD spelt: a fanfare. */
  spelt() {
    const o = out();
    if (!o) return;
    [0, 2, 4, 5, 7, 9, 12].forEach((step, i) => tone(o, "triangle", runNote(5 + step), runNote(5 + step), 0.22, 0.08, i * 0.08));
    tone(o, "sawtooth", 110, 110, 0.9, 0.05, 0.56, { type: "lowpass", freq: 800 });
  },
  /** Round the orbit: a whoosh, higher for each one of a combo. */
  orbit(combo: number) {
    const o = out();
    if (!o) return;
    hiss(o, 0.4, 0.14, 600 + combo * 300, 5000, "bandpass");
    tone(o, "sine", runNote(8 + combo), runNote(10 + combo), 0.3, 0.06, 0.05);
  },
  /** The cauldron taking the ball: a bubbling gulp. */
  cauldron() {
    const o = out();
    if (!o) return;
    for (let i = 0; i < 5; i++) tone(o, "sine", 180 + Math.random() * 160, 90, 0.12, 0.08, i * 0.09);
  },
  /** The cauldron kicking it back out. */
  kick() {
    const o = out();
    if (!o) return;
    tone(o, "square", 90, 60, 0.08, 0.12, 0, { type: "lowpass", freq: 700 });
  },
  /** Multiball (Sink the Titanic!): an eerie run over a low drone, like a ship's band playing on. */
  multiball() {
    const o = out();
    if (!o) return;
    const tune = [0, 3, 7, 6, 3, 0, 10, 7];
    tune.forEach((step, i) => tone(o, "triangle", runNote(7 + step), runNote(7 + step), 0.2, 0.07, i * 0.13));
    tone(o, "sawtooth", 55, 55, 1.2, 0.08, 0, { type: "lowpass", freq: 500 });
    hiss(o, 1.1, 0.1, 300, 4000, "bandpass");
  },
  /** A jackpot: bells. */
  jackpot() {
    const o = out();
    if (!o) return;
    for (let i = 0; i < 8; i++) tone(o, "sine", runNote(12 + (i % 4) * 2), runNote(12 + (i % 4) * 2), 0.25, 0.07, i * 0.06);
  },
  /** The skill shot. */
  skill() {
    const o = out();
    if (!o) return;
    [12, 14, 17].forEach((step, i) => tone(o, "square", runNote(step), runNote(step), 0.12, 0.05, i * 0.06, { type: "lowpass", freq: 3000 }));
  },
  /** The plunger let go: a spring's thwang. */
  launch(power: number) {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 90 + power, 60, 0.18, 0.1, 0, { type: "lowpass", freq: 1200 });
    hiss(o, 0.15, 0.08, 2000, 400, "lowpass");
  },
  /** The spinner going round: a fast run of ticks, as many as it turns (up to a point). */
  spin(turns: number) {
    const o = out();
    if (!o) return;
    for (let i = 0; i < Math.min(16, turns); i++) tone(o, "square", 2200, 2200, 0.015, 0.03, i * (0.03 + i * 0.004), { type: "bandpass", freq: 2400 });
  },
  /** A ball going up a ramp: a rising rumble. */
  rampUp() {
    const o = out();
    if (!o) return;
    hiss(o, 0.9, 0.08, 300, 1600, "bandpass");
    tone(o, "sine", 110, 330, 0.9, 0.05);
  },
  /** Off the end of a ramp: a ship's horn, deeper for a combo. */
  ramp(combo: number) {
    const o = out();
    if (!o) return;
    const base = combo > 1 ? 98 : 131;
    tone(o, "sawtooth", base, base, 0.7, 0.09, 0, { type: "lowpass", freq: 700 });
    tone(o, "sawtooth", base * 1.5, base * 1.5, 0.7, 0.05, 0, { type: "lowpass", freq: 900 });
  },
  /** The ship going down: a groan of steel, a long horn, a splash. */
  sunk() {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 82, 41, 2.2, 0.12, 0, { type: "lowpass", freq: 500 });
    tone(o, "sawtooth", 123, 123, 1.6, 0.06, 0.2, { type: "lowpass", freq: 800 });
    hiss(o, 2.0, 0.2, 2500, 150, "lowpass", 0.6);
    [12, 9, 7, 4, 0].forEach((step, i) => tone(o, "triangle", runNote(step), runNote(step), 0.3, 0.06, 1.2 + i * 0.18));
  },
  /** A ball drained: a low, falling moan. */
  lost() {
    const o = out();
    if (!o) return;
    tone(o, "sawtooth", 220, 55, 0.7, 0.08, 0, { type: "lowpass", freq: 700 });
  },
  /** A ball saved: a quick rising pair. */
  saved() {
    const o = out();
    if (!o) return;
    [7, 12].forEach((step, i) => tone(o, "sine", runNote(step), runNote(step), 0.18, 0.07, i * 0.09));
  },
  /** A nudge: the cabinet knocked. */
  nudge() {
    const o = out();
    if (!o) return;
    hiss(o, 0.08, 0.2, 600, 150, "lowpass");
  },
  /** The tilt warning, and the tilt: a buzzer. */
  warning() {
    const o = out();
    if (!o || !room("warning", 400)) return;
    tone(o, "square", 220, 220, 0.25, 0.06, 0, { type: "lowpass", freq: 1200 });
  },
  tilt() {
    const o = out();
    if (!o) return;
    tone(o, "square", 110, 108, 1.2, 0.1, 0, { type: "lowpass", freq: 800 });
  },
  /** The bonus counted at the end of a ball: a run of ticks. */
  bonus(count: number) {
    const o = out();
    if (!o) return;
    for (let i = 0; i < Math.min(12, count); i++) tone(o, "square", 1200, 1200, 0.03, 0.03, i * 0.06, { type: "bandpass", freq: 1500 });
  },
};

export const pinballBuzz = {
  flipHit: () => buzz(12, 90),
  bumper: () => buzz(8, 90),
  tilt: () => buzz([80, 40, 80], 0),
  lost: () => buzz(60),
  multiball: () => buzz([20, 40, 20, 40, 60]),
  jackpot: () => buzz([30, 30, 30]),
};
