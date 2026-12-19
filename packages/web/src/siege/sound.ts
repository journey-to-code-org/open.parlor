// Siege Storm's sounds, made as they play: science fiction, like the rest of the parlor's
// shooters. Each event of a tick is one sound at most, and the busy ones (your guns, the towers,
// the shards) are rationed so a full field doesn't turn to noise. Left or right by where it happened.
import type { ArcadeEvent } from "@journey-to-code/games";
import { arcadeAudio } from "../arcade/sounds";

let noiseBuf: AudioBuffer | null = null;
let noiseFor: AudioContext | null = null;
function noise(ctx: AudioContext) {
  if (noiseBuf && noiseFor === ctx) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noiseFor = ctx;
  return noiseBuf;
}

function out(ctx: AudioContext, pan: number) {
  const g = ctx.createGain();
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
  g.connect(p).connect(ctx.destination);
  return g;
}

function tone(freq: number, to: number, dur: number, type: OscillatorType, vol: number, pan = 0) {
  const ctx = arcadeAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  const g = out(ctx, pan);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hiss(dur: number, vol: number, from: number, to: number, pan = 0) {
  const ctx = arcadeAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
  const g = out(ctx, pan);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

export function createSiegeSound(fieldWidth: number) {
  const lastAt = new Map<string, number>();
  let shot = 0;
  /** At most so many a second of each kind. */
  const may = (kind: string, gapMs: number) => {
    const now = performance.now();
    if (now - (lastAt.get(kind) ?? 0) < gapMs) return false;
    lastAt.set(kind, now);
    return true;
  };
  const panOf = (x: number) => (x / fieldWidth) * 2 - 1;

  function hear(events: readonly ArcadeEvent[], me: number) {
    for (const e of events) {
      const pan = panOf(e.x);
      switch (e.kind) {
        case "shoot":
          if (e.seat === me && may("shoot", 90)) {
            shot = (shot + 1) % 7;
            tone(1250 + shot * 70, 380, 0.07, "square", 0.025, pan);
          }
          break;
        case "dart":
          if (may("dart", 70)) tone(2100, 900, 0.05, "triangle", 0.03, pan);
          break;
        case "frost":
          if (may("frost", 120)) tone(3200, 1800, 0.18, "sine", 0.03, pan);
          break;
        case "zap":
          if (may("zap", 90)) hiss(0.09, 0.05, 9000, 2000, pan);
          break;
        case "mortar":
          if (may("mortar", 120)) {
            tone(140, 40, 0.35, "sine", 0.18, pan);
            hiss(0.3, 0.08, 1800, 120, pan);
          }
          break;
        case "boom":
          if (may("boom", 45)) {
            hiss(0.16, 0.07, 3000, 200, pan);
            tone(320, 70, 0.14, "triangle", 0.05, pan);
          }
          break;
        case "big-boom":
          hiss(0.5, 0.14, 2400, 60, pan);
          tone(120, 30, 0.5, "sine", 0.2, pan);
          break;
        case "boss-down":
          hiss(1.6, 0.25, 3000, 40);
          tone(90, 20, 1.6, "sawtooth", 0.15);
          setTimeout(() => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.25, "triangle", 0.08), i * 110)), 500);
          break;
        case "shard":
          if (may("shard", 35)) tone(900 + Math.min(99, e.amount ?? 1) * 18, 2400, 0.06, "sine", 0.035, pan);
          break;
        case "breach":
          tone(110, 55, 0.6, "sawtooth", 0.14);
          hiss(0.4, 0.1, 900, 80);
          break;
        case "die":
          hiss(0.9, 0.2, 5000, 60, pan);
          tone(600, 40, 0.9, "sawtooth", 0.1, pan);
          break;
        case "mark":
          [880, 1320].forEach((f, i) => setTimeout(() => tone(f, f, 0.12, "sine", 0.06, pan), i * 90));
          break;
        case "respawn":
          tone(300, 1200, 0.35, "triangle", 0.06, pan);
          break;
        case "bomb":
          tone(60, 900, 0.5, "sawtooth", 0.12);
          hiss(1.1, 0.22, 8000, 80);
          break;
        case "built":
          tone(500, 900, 0.12, "square", 0.05, pan);
          setTimeout(() => tone(900, 1350, 0.12, "square", 0.04, pan), 80);
          break;
        case "upgraded":
          [660, 880, 1320].forEach((f, i) => setTimeout(() => tone(f, f * 1.02, 0.1, "square", 0.04, pan), i * 60));
          break;
        case "sold":
          tone(900, 500, 0.18, "triangle", 0.05, pan);
          break;
        case "refused":
          if (e.seat === me) tone(180, 140, 0.15, "square", 0.05);
          break;
        case "wave":
          [440, 660].forEach((f, i) => setTimeout(() => tone(f, f, 0.16, "triangle", 0.07), i * 120));
          break;
        case "warning":
          for (let i = 0; i < 3; i++) setTimeout(() => tone(700, 350, 0.45, "sawtooth", 0.08), i * 520);
          break;
        case "boss-fire":
          if (may("boss-fire", 160)) tone(220, 90, 0.18, "square", 0.04, pan);
          break;
        case "gun":
          if (may("gun", 120)) tone(420, 160, 0.12, "square", 0.03, pan);
          break;
        case "clang":
          if (may("clang", 80)) tone(1800, 1700, 0.08, "triangle", 0.04, pan);
          break;
        case "repair":
          [523, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.18, "sine", 0.08), i * 90));
          break;
        case "sent":
          tone(300, 1600, 0.4, "sawtooth", 0.06);
          break;
        case "cleared":
          tone(784, 1046, 0.2, "triangle", 0.05);
          break;
        case "over":
          tone(220, 30, 2.2, "sawtooth", 0.16);
          hiss(2.2, 0.2, 2000, 40);
          break;
      }
    }
  }
  return { hear };
}
