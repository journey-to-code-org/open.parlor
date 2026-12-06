// Tower of Ryan's sounds, made as they play: every cue builds a sound without a bad number in it,
// stays under its own cooldown and voice cap and the cap on everything, never goes louder than it
// should, varies a little each time, keeps quiet with no context (sound off) or the volume at
// nothing, and hears a list of events once however often it is drawn. Run against a fake
// AudioContext that records what is asked of it and, like a browser, refuses a ramp to zero.
import { describe, expect, it } from "vitest";
import { CUE_LIMITS, MAX_VOICES, createTowerSfx, setTowerVolume, towerVolume, type Cue } from "../src/arcade/tower/sfx";

interface Call { node: string; param: string; op: string; value: number; at: number; owner: FakeNode }

class FakeParam {
  value = 0;
  constructor(private node: string, private param: string, private log: Call[], private owner: FakeNode) {}
  private note(op: string, value: number, at: number) {
    if (!Number.isFinite(value) || !Number.isFinite(at)) throw new TypeError(`${this.node}.${this.param}.${op}(${value}, ${at}): not finite`);
    this.log.push({ node: this.node, param: this.param, op, value, at, owner: this.owner });
    return this;
  }
  setValueAtTime(v: number, t: number) { return this.note("set", v, t); }
  linearRampToValueAtTime(v: number, t: number) { return this.note("linear", v, t); }
  exponentialRampToValueAtTime(v: number, t: number) {
    if (v <= 0) throw new RangeError("an exponential ramp can't reach zero");
    return this.note("exp", v, t);
  }
  setTargetAtTime(v: number, t: number, k: number) {
    if (!(k > 0)) throw new RangeError("time constant");
    return this.note("target", v, t);
  }
}
class FakeNode {
  out: unknown[] = [];
  started = 0;
  stopped = 0;
  constructor(public kind: string, log: Call[], params: string[]) {
    for (const p of params) (this as unknown as Record<string, FakeParam>)[p] = new FakeParam(kind, p, log, this);
  }
  connect(to: unknown) {
    this.out.push(to);
    return to;
  }
  start(t = 0) {
    if (!Number.isFinite(t)) throw new TypeError("start");
    this.started++;
  }
  stop(t = 0) {
    if (!Number.isFinite(t)) throw new TypeError("stop");
    this.stopped++;
  }
}
class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = "running";
  log: Call[] = [];
  nodes: FakeNode[] = [];
  destination = new FakeNode("destination", this.log, []);
  private make(kind: string, params: string[]) {
    const n = new FakeNode(kind, this.log, params);
    this.nodes.push(n);
    return n;
  }
  createOscillator() { return Object.assign(this.make("osc", ["frequency", "detune"]), { type: "sine" }); }
  createGain() { return this.make("gain", ["gain"]); }
  createBiquadFilter() { return Object.assign(this.make("filter", ["frequency", "Q", "gain"]), { type: "lowpass" }); }
  createStereoPanner() { return this.make("pan", ["pan"]); }
  createDynamicsCompressor() { return this.make("limiter", ["threshold", "knee", "ratio", "attack", "release"]); }
  createBufferSource() { return Object.assign(this.make("noise", ["playbackRate"]), { buffer: null, loop: false }); }
  createBuffer(_ch: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
}
const ALL = Object.keys(CUE_LIMITS) as Cue[];
const engine = (ctx: FakeContext | null, rand: () => number = Math.random) => createTowerSfx(() => ctx as unknown as AudioContext, rand);

describe("Tower of Ryan's sounds (made as they play)", () => {
  it("makes every cue, at every level and any amount, without a bad number or a ramp to nothing", () => {
    setTowerVolume(0.8);
    for (const cue of ALL) {
      for (const how of [{}, { level: 1 }, { level: 3, amount: 1000 }, { level: 9, amount: -5, pan: 7 }, { level: Number.NaN, amount: Number.POSITIVE_INFINITY, pan: Number.NaN, delay: -3 }]) {
        const ctx = new FakeContext();
        const sfx = engine(ctx);
        expect(sfx.play(cue, how)).toBe(true);
        // Every oscillator and noise started is stopped again.
        const sources = ctx.nodes.filter((n) => n.kind === "osc" || n.kind === "noise");
        expect(sources.length).toBeGreaterThan(0);
        for (const s of sources) expect(s.stopped).toBe(s.started);
        // Nothing louder than it should be: every envelope at most the peak, pan inside -1..1.
        for (const c of ctx.log) {
          // (A gain feeding a pitch, a vibrato's depth in hertz, is not loudness.)
          const loudness = c.node === "gain" && c.param === "gain" && !(c.owner.out[0] instanceof FakeParam);
          if (loudness && c.op !== "target") expect(c.value).toBeLessThanOrEqual(c.value === 0.8 ? 0.8 : 0.5);
          if (c.node === "pan") expect(Math.abs(c.value)).toBeLessThanOrEqual(1);
          if (c.param === "frequency" && c.node === "osc") expect(c.value).toBeGreaterThan(0);
          expect(c.at).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("puts everything through one volume and a limiter, and follows the volume", () => {
    const ctx = new FakeContext();
    const sfx = engine(ctx);
    setTowerVolume(0.5);
    sfx.play("build");
    const limiter = ctx.nodes.filter((n) => n.kind === "limiter");
    expect(limiter).toHaveLength(1);
    expect(limiter[0]!.out).toEqual([ctx.destination]);
    const master = ctx.nodes.find((n) => n.kind === "gain" && n.out[0] === limiter[0])!;
    expect(ctx.log.find((c) => c.node === "gain" && c.op === "set" && c.value === 0.5)).toBeTruthy();
    ctx.currentTime = 1;
    sfx.play("sell");
    // Still the one limiter, and every sound reaches it through the master.
    expect(ctx.nodes.filter((n) => n.kind === "limiter")).toHaveLength(1);
    for (const p of ctx.nodes.filter((n) => n.kind === "pan")) expect(p.out).toEqual([master]);
    setTowerVolume(0.25);
    expect(ctx.log.some((c) => c.op === "target" && c.value === 0.25)).toBe(true);
    setTowerVolume(7);
    expect(towerVolume()).toBe(1);
    setTowerVolume(Number.NaN);
    expect(towerVolume()).toBe(1);
    setTowerVolume(0.8);
  });

  it("keeps quiet with no context (sound off), before a tap has started it, and with the volume at nothing", () => {
    expect(engine(null).play("dart")).toBe(false);
    const waiting = new FakeContext();
    waiting.state = "suspended";
    expect(engine(waiting).play("dart")).toBe(false);
    expect(waiting.nodes).toHaveLength(0);
    const ctx = new FakeContext();
    const sfx = engine(ctx);
    setTowerVolume(0);
    const silent = sfx.play("dart");
    const made = ctx.nodes.length;
    setTowerVolume(0.8);
    expect(silent).toBe(false);
    expect(made).toBe(0);
    expect(sfx.play("dart")).toBe(true);
  });

  it("holds each cue to its cooldown and its voices, and everything to the cap", () => {
    for (const cue of ALL) {
      const ctx = new FakeContext();
      const sfx = engine(ctx);
      const { cooldown, voices } = CUE_LIMITS[cue];
      expect(sfx.play(cue)).toBe(true);
      // Asked again straight away: not played.
      expect(sfx.play(cue)).toBe(false);
      // Asked as fast as its cooldown lets it: never more than its voices at once.
      let most = 0;
      for (let i = 0; i < 40; i++) {
        ctx.currentTime += cooldown + 0.0001;
        sfx.play(cue);
        most = Math.max(most, sfx.sounding());
      }
      expect(most).toBeLessThanOrEqual(voices);
    }
    // A dense wave: every cue, many times a tick, never more than MAX_VOICES at once.
    const ctx = new FakeContext();
    const sfx = engine(ctx);
    let most = 0;
    for (let tick = 0; tick < 600; tick++) {
      ctx.currentTime = tick / 60;
      for (let i = 0; i < 6; i++) for (const cue of ALL) sfx.play(cue, { level: 3, amount: 3 });
      most = Math.max(most, sfx.sounding());
    }
    expect(most).toBeLessThanOrEqual(MAX_VOICES);
  });

  it("swarm and a chain of teslas: a hundred zaps a tick plays a handful", () => {
    const ctx = new FakeContext();
    const sfx = engine(ctx);
    let played = 0;
    for (let tick = 0; tick < 60; tick++) {
      ctx.currentTime = tick / 60;
      for (let i = 0; i < 100; i++) if (sfx.play("tesla", { amount: 1 + (i % 6) })) played++;
      for (let i = 0; i < 100; i++) sfx.play("pop");
    }
    // One second, a 50 ms cooldown: twenty at most, however many asked.
    expect(played).toBeLessThanOrEqual(20);
    expect(played).toBeGreaterThan(5);
  });

  it("varies each play a little: never the same twice, never far apart", () => {
    const freqs: number[] = [];
    for (let i = 0; i < 40; i++) {
      const ctx = new FakeContext();
      engine(ctx).play("dart", { level: 1 });
      freqs.push(ctx.log.find((c) => c.node === "osc" && c.param === "frequency" && c.op === "set")!.value);
    }
    expect(new Set(freqs.map((f) => f.toFixed(3))).size).toBeGreaterThan(30);
    const lo = Math.min(...freqs);
    const hi = Math.max(...freqs);
    // ±60 cents: within about 7% of each other, either way.
    expect(hi / lo).toBeLessThan(Math.pow(2, 121 / 1200));
    // With the dice loaded the same way, the same sound: the variation is the dice, nothing else.
    const fixed = () => {
      const ctx = new FakeContext();
      let seed = 1;
      engine(ctx, () => ((seed = (seed * 16807) % 2147483647) / 2147483647)).play("upgrade", { level: 2, pan: 0.3 });
      return ctx.log;
    };
    expect(fixed()).toEqual(fixed());
  });

  it("scales with what happened: an upgrade gets a note more each level, a send longer for more time given up", () => {
    const notesFor = (level: number) => {
      const ctx = new FakeContext();
      engine(ctx, () => 0.5).play("upgrade", { level });
      return ctx.nodes.filter((n) => n.kind === "osc").length;
    };
    expect([notesFor(1), notesFor(2), notesFor(3)]).toEqual([2, 3, 4]);
    const lengthOf = (amount: number) => {
      const ctx = new FakeContext();
      engine(ctx, () => 0.5).play("send", { amount });
      return Math.max(...ctx.log.filter((c) => c.op === "exp" && c.node === "gain").map((c) => c.at));
    };
    expect(lengthOf(80)).toBeGreaterThan(lengthOf(5));
  });

  it("hears a tick's events once, however often they are drawn, and only its own refusals", () => {
    const ctx = new FakeContext();
    const sfx = engine(ctx);
    const events = [
      { kind: "shot", x: 100, y: 0, level: 2 },
      { kind: "shell", x: 3000, y: 0, to: [3000, 2000] as [number, number], level: 1 },
      { kind: "nope", x: 0, y: 0, seat: 1 },
      { kind: "something-else", x: 0, y: 0 },
    ];
    sfx.hear(events, 6000, 0);
    const made = ctx.nodes.length;
    expect(made).toBeGreaterThan(0);
    // The splash lands later than the shell is fired.
    expect(Math.max(...ctx.log.map((c) => c.at))).toBeGreaterThan(0.15);
    ctx.currentTime = 5;
    sfx.hear(events, 6000, 0);
    expect(ctx.nodes.length).toBe(made);
    // Another seat's refusal is not this one's to hear.
    const other = new FakeContext();
    engine(other).hear([{ kind: "nope", x: 0, y: 0, seat: 1 }], 6000, 0);
    expect(other.nodes).toHaveLength(0);
    engine(other).hear([{ kind: "nope", x: 0, y: 0, seat: 1 }], 6000, 1);
    expect(other.nodes.length).toBeGreaterThan(0);
  });
});
