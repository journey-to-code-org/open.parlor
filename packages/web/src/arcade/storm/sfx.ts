// Shitstorm's sounds, by what they are for. Most are the game's own, made by arithmetic
// (synth.ts): wet, and rude. A few of Mikey's recordings are kept where a recording does it
// better: the fan's last bang, its roar and the alarm, the fanfare, the streak chime, the whoosh of
// a near miss, pausing and the power going down.
import { addSounds, ambience, loadSamples, sample, setEchoes, type SampleHow } from "../sounds";
import { STORM_SOUNDS } from "./assets";
import { duckStormMusic } from "./music";
import { echoes, STORM_VERSIONS, stormRecipes } from "./synth";

let asked = false;
/**
 * Fetch the recordings and make the rest: once, when a game of it is first opened. They are made
 * one at a time with a breath between, so a slow phone doesn't stop while a game is starting; a
 * sound asked for before it is made is made the old way that once.
 */
export function loadStormSounds() {
  if (asked || typeof window === "undefined") return;
  asked = true;
  loadSamples(STORM_SOUNDS);
  const todo = Object.entries(stormRecipes());
  const next = () => {
    const one = todo.shift();
    if (!one) return setEchoes(echoes(1), echoes(2));
    addSounds({ [one[0]]: one[1]() });
    setTimeout(next, 4);
  };
  setTimeout(next, 30);
}

const lastVersion: Partial<Record<keyof typeof STORM_VERSIONS, number>> = {};
/**
 * Play one of the sounds that has several versions: never the same one twice running, which is
 * most of what stops a sound heard all the time from wearing on you.
 */
export function stormSound(kind: keyof typeof STORM_VERSIONS, vol: number, how: SampleHow = {}): boolean {
  const n = STORM_VERSIONS[kind];
  let v = Math.floor(Math.random() * (n - 1));
  if (v >= (lastVersion[kind] ?? -1)) v++;
  if (v >= n) v = 0;
  lastVersion[kind] = v;
  return sample(`${kind}${v}`, vol, { ...how, as: kind });
}

/** Thunder, a moment after the lightning: `side` is where the bolt was (-1 left, 1 right), `near` how close (0 to 1). */
export function stormThunder(side: number, near: number) {
  setTimeout(() => stormSound("thunder", 0.22 + 0.3 * near, { pan: side * 0.6, echo: 0.5, jitter: 0.12, voices: 2, gap: 0.25 }), 180 + (1 - near) * 900);
}

/** The weather, asked for every frame: rain while you are flying, and the wind getting up with the fan on. */
export function stormWeather(flying: boolean, fan: boolean) {
  ambience("rainLoop", flying ? 0.055 : 0);
  ambience("windLoop", flying && fan ? 0.16 : 0);
}

/** Something big enough that the music gets out of its way for a moment. */
export const stormHush = (seconds: number) => duckStormMusic(0.4, seconds);
