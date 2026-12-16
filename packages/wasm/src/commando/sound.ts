// The game's sounds, made on the spot with Web Audio: there are no recordings yet. Each is a short
// tone or a burst of noise. Nothing plays until a key has been pressed, as browsers ask.
import { EVENT, THING, type GameEvent } from "./sim.ts";

let audio: AudioContext | undefined;
let noise: AudioBuffer | undefined;
let muted = false;

export function wake() {
  audio ??= new AudioContext();
  void audio.resume();
}

export function toggleMute(): boolean {
  muted = !muted;
  return muted;
}

function tone(type: OscillatorType, from: number, to: number, length: number, volume: number) {
  if (!audio || muted) return;
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), now + length);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + length);
}

function burst(length: number, volume: number, cutoff: number) {
  if (!audio || muted) return;
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const now = audio.currentTime;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = noise;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, now);
  filter.frequency.exponentialRampToValueAtTime(80, now + length);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(now, Math.random() * 0.5, length);
}

/** The sound of something that happened in the game. */
export function play(event: GameEvent) {
  switch (event.kind) {
    case EVENT.SHOT:
      // The bigger the gun, the lower.
      return tone("square", [880, 1200, 700, 420, 200][event.b] ?? 880, 180, event.b === 4 ? 0.25 : 0.07, 0.05);
    case EVENT.FOE_SHOT:
      return tone("sawtooth", 300, 120, 0.1, 0.04);
    case EVENT.JUMP:
      return tone("triangle", 260, 520, 0.12, 0.05);
    case EVENT.HIT:
      return burst(0.05, 0.08, 3000);
    case EVENT.DESTROYED:
      return (event.a & 255) === THING.BOSS ? burst(1.6, 0.4, 900) : (event.a & 255) === THING.CAPSULE ? tone("triangle", 600, 900, 0.1, 0.06) : burst(0.3, 0.2, 1400);
    case EVENT.BOOM:
      return burst(0.5, 0.3, 700);
    case EVENT.HURT:
      return tone("sawtooth", 220, 70, 0.25, 0.1);
    case EVENT.DIED:
      return tone("sawtooth", 400, 40, 0.7, 0.12);
    case EVENT.PICKUP:
      tone("square", 660, 660, 0.07, 0.05);
      return setTimeout(() => tone("square", 990, 990, 0.12, 0.05), 70);
    case EVENT.CLEARED:
      return [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone("square", f, f, 0.18, 0.06), i * 140));
    case EVENT.SWING:
      return burst(0.12, 0.12, 2400);
    case EVENT.BOSS:
      return tone("sawtooth", 90, 60, 0.9, 0.15);
  }
}
