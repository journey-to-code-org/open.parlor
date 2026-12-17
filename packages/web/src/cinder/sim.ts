// Cinderkeep's rules: the hero, the things that fight him and everything the level's events do. No
// drawing, no sound and no clock of its own: `step` moves the world on by one sixtieth of a second
// from what is held on the pad, and says what happened (`fx`) for the page to show and play.
import { EMPTY, GATE, T, type EnemyKind, type Level, type LevelEvent, type PickupKind } from "./level";

export const DT = 1 / 60;

/** What is held this tick. `x` and `y` are -1, 0 or 1 (up is -1). */
export interface Input { x: number; y: number; jump: boolean; attack: boolean; roll: boolean; block: boolean }
export const NO_INPUT: Input = { x: 0, y: 0, jump: false, attack: false, roll: false, block: false };

/** What is kept between visits: what has been found, opened and beaten, and the last lantern lit. */
export interface Progress {
  /** Events done with, by their place in the level's list: pickups taken, ambushes won, doors opened. */
  done: number[];
  checkpoint: number;
  maxHp: number;
  feather: boolean;
  blade: boolean;
  keys: number;
  gems: number;
  deaths: number;
  /** Seconds played. */
  time: number;
  boss: boolean;
  won: boolean;
  /** Which level this is the progress through (its id). */
  level: string;
  /**
   * What his legs have come to, in the Unity project's own numbers (one unit is four tiles): how
   * fast he leaves the ground, where that drops back to when it reaches its limit, and how fast he
   * runs. Below zero means "not begun": the level's own starting numbers are used.
   */
  jumpForce: number;
  baseJump: number;
  speed: number;
}
export const newProgress = (level = "keep"): Progress => ({ level, done: [], checkpoint: -1, maxHp: 5, feather: false, blade: false, keys: 0, gems: 0, deaths: 0, time: 0, boss: false, won: false, jumpForce: -1, baseJump: -1, speed: -1 });

export type PlayerState = "idle" | "run" | "jump" | "fall" | "attack" | "airAttack" | "roll" | "block" | "climb" | "hurt" | "dead";
export interface Body { x: number; y: number; vx: number; vy: number; w: number; h: number; ground: boolean; face: 1 | -1 }
export interface Player extends Body {
  hp: number;
  state: PlayerState;
  /** Seconds in this state. */
  t: number;
  /** Which blow of the three (0, 1, 2). */
  combo: number;
  /** Seconds left in which nothing can hurt him. */
  safe: number;
  jumpsLeft: number;
}
export type EnemyState = "patrol" | "chase" | "windup" | "strike" | "recover" | "hurt" | "stunned" | "leap" | "charge" | "dead";
export interface Enemy extends Body {
  id: number;
  kind: EnemyKind | "keeper";
  hp: number;
  maxHp: number;
  state: EnemyState;
  t: number;
  /** Seconds left of flashing white from a blow. */
  flash: number;
  /** The ambush or boss event this one belongs to, or -1. */
  owner: number;
  /** The Keeper's blow in hand: "slam", "charge" or "leap". */
  move: string;
  /** Where a wisp hangs when it has nobody to go after. */
  home: { x: number; y: number };
}
export interface Platform { id: number; kind: "still" | "falling" | "moving"; x: number; y: number; w: number; x0: number; y0: number; x1: number; y1: number; period: number; t: number; state: "idle" | "shaking" | "falling" | "gone"; timer: number; dx: number; dy: number }
export interface Saw { x: number; y: number; x0: number; y0: number; x1: number; y1: number; period: number; t: number }
export interface Pickup { event: number; what: PickupKind; x: number; y: number; vy: number; /** Seconds since it appeared. */ t: number }
export interface Shock { x: number; y: number; vx: number; life: number }
export interface Arrow { x: number; y: number; vx: number; life: number }
/** What a spitter lobs: it flies in an arc and bursts where it lands. */
export interface Blob { x: number; y: number; vx: number; vy: number }
export interface Gate { owner: number; col: number; top: number; bottom: number; shut: boolean; /** 0 open to 1 shut, for drawing. */ slide: number; door: boolean }
export interface Lantern { event: number; x: number; y: number; lit: boolean }
export interface Fx { type: string; x: number; y: number; n?: number }

const STATS: Record<EnemyKind | "keeper", { hp: number; w: number; h: number; speed: number; sees: number; range: number; windup: number; strike: number; recover: number; reach: number; damage: number; heavy: boolean }> = {
  // The pack's five opponents: a skeleton with a sword, a dead man behind a shield, a shadow that
  // lies as a mound and lashes out, a spearman who lunges, an archer. He starts slow (64 pixels a
  // second), so they are slower still.
  grunt: { hp: 2, w: 14, h: 34, speed: 26, sees: 110, range: 28, windup: 0.45, strike: 0.15, recover: 0.6, reach: 32, damage: 1, heavy: false },
  shield: { hp: 4, w: 14, h: 34, speed: 22, sees: 120, range: 26, windup: 0.5, strike: 0.15, recover: 0.9, reach: 28, damage: 1, heavy: false },
  brute: { hp: 5, w: 20, h: 16, speed: 12, sees: 100, range: 36, windup: 0.7, strike: 0.25, recover: 1, reach: 44, damage: 2, heavy: true },
  leaper: { hp: 3, w: 14, h: 34, speed: 30, sees: 150, range: 100, windup: 0.5, strike: 0, recover: 0.8, reach: 0, damage: 1, heavy: false },
  archer: { hp: 2, w: 14, h: 34, speed: 24, sees: 210, range: 170, windup: 0.7, strike: 0.1, recover: 1.2, reach: 0, damage: 1, heavy: false },
  // Three more, made from the same pictures: a light that drifts through the air after him, a
  // mound that stays put and lobs what it spits over whatever is in the way, and a captain of
  // skeletons, bigger, who hits twice as hard and is not staggered.
  wisp: { hp: 1, w: 10, h: 10, speed: 38, sees: 170, range: 0, windup: 0, strike: 0, recover: 1.1, reach: 0, damage: 1, heavy: false },
  spitter: { hp: 3, w: 20, h: 16, speed: 0, sees: 200, range: 180, windup: 0.8, strike: 0.1, recover: 1.5, reach: 0, damage: 1, heavy: true },
  captain: { hp: 7, w: 16, h: 44, speed: 30, sees: 150, range: 36, windup: 0.5, strike: 0.18, recover: 0.45, reach: 44, damage: 2, heavy: true },
  keeper: { hp: 48, w: 30, h: 60, speed: 40, sees: 9999, range: 52, windup: 0.7, strike: 0.25, recover: 0.8, reach: 56, damage: 2, heavy: true },
};
export const enemyStats = (kind: EnemyKind | "keeper") => STATS[kind];

// Unity's gravity, 9.81 units a second each second, at 64 pixels to the unit. The hero's own speeds
// are not here: they come from the level (the numbers set on his scripts in the Unity scene) and grow.
const GRAVITY = 9.81 * 64, MAX_FALL = 900, ROLL_TIME = 0.42, CLIMB = 72;
/** Unity runs its physics fifty times a second; the speed's growth was written per step of that. */
const UNITY_STEPS = 50;
// A little under two tiles: the scene's tower of wedges leaves gaps exactly two tiles high.
const STAND = 30, LOW = 15;
/** Each blow of the three: how long it takes, and when in it the blade is out. */
const BLOWS = [{ time: 0.28, from: 0.07, to: 0.18, damage: 1 }, { time: 0.28, from: 0.07, to: 0.18, damage: 1 }, { time: 0.42, from: 0.14, to: 0.28, damage: 2 }];
/** A gate reaches up to the stone over it, or this many tiles where there is only sky. */
const GATE_HEIGHT = 14;

export class Sim {
  readonly level: Level;
  /** The level's tiles, with gates and doors written in as they shut and open. */
  readonly tiles: Uint8Array;
  progress: Progress;
  player!: Player;
  enemies: Enemy[] = [];
  platforms: Platform[] = [];
  saws: Saw[] = [];
  pickups: Pickup[] = [];
  shocks: Shock[] = [];
  arrows: Arrow[] = [];
  blobs: Blob[] = [];
  gates: Gate[] = [];
  lanterns: Lantern[] = [];
  spikes: { x: number; y: number; w: number }[] = [];
  ladders: { x: number; y: number; h: number }[] = [];
  torches: { x: number; y: number }[] = [];
  exit = { x: 0, y: 0 };
  /** What happened this tick. */
  fx: Fx[] = [];
  /** The sign he is standing by, if any. */
  sign: string | null = null;
  /** The ambush or boss fight going on (its event), or -1. */
  fight = -1;
  /** Ticks the world holds still for, after a blow lands. */
  freeze = 0;
  tick = 0;
  private wave = 0;
  private nextId = 1;
  private seed = 12345;
  private prev: Input = NO_INPUT;
  private buffer = 0;
  private coyote = 0;
  private rollWait = 0;
  private queued = false;
  private struck = new Set<number>();
  private riding: Platform | null = null;
  private dropping = 0;
  private lastSafe = { x: 0, y: 0 };
  private respawnIn = 0;
  private summoned = false;
  /** Seconds left in which holding jump keeps him rising, and whether he has let go since leaving the ground. */
  private rising = 0;
  private letGo = true;
  private was = { x: 0, y: 0 };
  private hasBoss: boolean;

  constructor(level: Level, progress: Progress = newProgress()) {
    this.level = level;
    this.tiles = level.tiles.slice();
    this.progress = progress;
    if (progress.jumpForce < 0) progress.jumpForce = level.player.jumpForce;
    if (progress.baseJump < 0) progress.baseJump = level.player.baseJumpIncrement;
    if (progress.speed < 0) progress.speed = level.player.speed;
    this.hasBoss = level.events.some((e) => e.type === "boss");
    this.spawn();
  }

  // ---------- Setting the level out ----------

  /** Puts everything back where it starts, less what `progress` says is done with, and the hero at his lantern. */
  spawn() {
    const { level, progress } = this;
    this.tiles.set(level.tiles);
    this.enemies = []; this.platforms = []; this.saws = []; this.pickups = []; this.shocks = []; this.arrows = []; this.blobs = []; this.gates = []; this.lanterns = [];
    this.spikes = []; this.ladders = []; this.torches = [];
    this.fight = -1; this.wave = 0; this.summoned = false; this.riding = null; this.freeze = 0;
    const done = new Set(progress.done);
    level.events.forEach((event, i) => {
      const x = (event.type === "ambush" || event.type === "boss" ? event.from : event.col) * T + T / 2;
      const y = event.row * T;
      switch (event.type) {
        case "checkpoint": this.lanterns.push({ event: i, x, y, lit: i <= progress.checkpoint }); break;
        case "pickup": if (!done.has(i) && (event.after === undefined || done.has(event.after))) this.pickups.push({ event: i, what: event.what, x, y: y - 10, vy: 0, t: 1 }); break;
        case "spikes": this.spikes.push({ x: event.col * T, y, w: event.len * T }); break;
        case "ladder": this.ladders.push({ x, y, h: event.len * T }); break;
        case "torch": this.torches.push({ x, y }); break;
        case "exit": this.exit = { x, y }; break;
        case "enemy": this.enemies.push(this.enemy(event.kind, x, y, -1)); break;
        case "saw": this.saws.push({ x, y: y - 8, x0: x, y0: y - 8, x1: event.to.col * T + T / 2, y1: event.to.row * T - 8, period: event.period, t: 0 }); break;
        case "platform": {
          const to = event.to ?? event;
          this.platforms.push({ id: i, kind: event.kind, x: event.col * T, y, w: event.len * T, x0: event.col * T, y0: y, x1: to.col * T, y1: to.row * T, period: event.period ?? 4, t: 0, state: "idle", timer: 0, dx: 0, dy: 0 });
          break;
        }
        case "door": {
          const gate: Gate = { owner: i, col: event.col, top: event.row - event.height, bottom: event.row - 1, shut: !done.has(i), slide: done.has(i) ? 0 : 1, door: true };
          this.gates.push(gate, { ...gate, col: event.col + 1 });
          break;
        }
        case "ambush": case "boss":
          for (const col of [event.from, event.to]) {
            let top = event.row - 1;
            while (top > event.row - GATE_HEIGHT && level.tiles[(top - 1) * level.width + col] === EMPTY) top--;
            this.gates.push({ owner: i, col, top, bottom: event.row - 1, shut: false, slide: 0, door: false });
          }
          break;
      }
    });
    for (const gate of this.gates) this.writeGate(gate);
    const at = level.events[progress.checkpoint];
    const home = at?.type === "checkpoint" ? { x: at.col * T + T / 2, y: at.row * T } : { x: level.start.col * T + T / 2, y: this.groundBelow(level.start.col, level.start.row) };
    this.player = { x: home.x, y: home.y, vx: 0, vy: 0, w: 12, h: STAND, ground: true, face: 1, hp: progress.maxHp, state: "idle", t: 0, combo: 0, safe: 1, jumpsLeft: 0 };
    this.lastSafe = { ...home };
    this.was = { ...home };
    this.rising = 0; this.letGo = true;
  }

  /** Whether the way out will open: not while the level's boss stands. */
  get exitOpen() { return !this.hasBoss || this.progress.boss; }

  /** Pixels to one of Unity's units. */
  private get unit() { return this.level.unit; }

  private groundBelow(col: number, row: number) {
    for (let r = row; r < this.level.height; r++) if (this.solid(col, r)) return r * T;
    return row * T;
  }

  private enemy(kind: EnemyKind | "keeper", x: number, y: number, owner: number): Enemy {
    const s = STATS[kind];
    return { id: this.nextId++, kind, x, y, vx: 0, vy: 0, w: s.w, h: s.h, ground: false, face: -1, hp: s.hp, maxHp: s.hp, state: "patrol", t: 0, flash: 0, owner, move: "", home: { x, y } };
  }

  private writeGate(gate: Gate) {
    for (let r = gate.top; r <= gate.bottom; r++) {
      const at = r * this.level.width + gate.col;
      if (this.level.tiles[at] === EMPTY) this.tiles[at] = gate.shut ? GATE : EMPTY;
    }
  }

  private random() {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let n = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  }

  // ---------- Stone ----------

  solid(col: number, row: number) {
    if (col < 0 || col >= this.level.width) return true;
    if (row < 0 || row >= this.level.height) return false;
    return this.tiles[row * this.level.width + col] !== EMPTY;
  }

  private boxHits(x: number, y: number, w: number, h: number) {
    const c0 = Math.floor((x - w / 2) / T), c1 = Math.floor((x + w / 2 - 0.001) / T);
    const r0 = Math.floor((y - h) / T), r1 = Math.floor((y - 0.001) / T);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (this.solid(c, r)) return true;
    return false;
  }

  /**
   * Moves a body by its speed, stopping it at stone. Says whether it ran into a wall. A fast body is
   * moved in several short steps, so that nothing is passed through however strong his legs get.
   */
  private move(b: Body, dt: number, platforms: boolean): boolean {
    const steps = Math.min(400, Math.max(1, Math.ceil((Math.max(Math.abs(b.vx), Math.abs(b.vy)) * dt) / 6)));
    let walled = false;
    for (let i = 0; i < steps; i++) if (this.moveOnce(b, dt / steps, platforms)) walled = true;
    return walled;
  }

  private moveOnce(b: Body, dt: number, platforms: boolean): boolean {
    let walled = false;
    const dx = b.vx * dt;
    if (dx !== 0) {
      b.x += dx;
      if (this.boxHits(b.x, b.y, b.w, b.h)) {
        // A step one tile high is walked up (the scene's stairs are all such steps), and in the air a
        // lip of a few pixels is, so the corner of a ledge doesn't stop a jump that all but made it.
        const lip = Math.ceil(b.y / T) * T - T;
        if (b.y - lip <= (b.ground ? T : 5) && b.vy >= 0 && !this.boxHits(b.x, lip, b.w, b.h)) b.y = lip;
        else {
          b.x = dx > 0 ? Math.floor((b.x + b.w / 2 - 0.001) / T) * T - b.w / 2 : Math.floor((b.x - b.w / 2) / T + 1) * T + b.w / 2;
          b.vx = 0;
          walled = true;
        }
      }
    }
    const before = b.y;
    b.y += b.vy * dt;
    b.ground = false;
    if (this.boxHits(b.x, b.y, b.w, b.h)) {
      if (b.vy > 0) { b.y = Math.floor((b.y - 0.001) / T) * T; b.ground = true; }
      else b.y = Math.floor((b.y - b.h) / T + 1) * T + b.h;
      b.vy = 0;
    } else if (b.vy >= 0 && this.boxHits(b.x, b.y + 1, b.w, b.h)) b.ground = true;
    if (platforms && b.vy >= 0 && !b.ground) {
      for (const p of this.platforms) {
        if (p.state === "gone" || p.state === "falling") continue;
        if (b.x + b.w / 2 <= p.x || b.x - b.w / 2 >= p.x + p.w) continue;
        if (before <= p.y + 2 && b.y >= p.y - 0.5) { b.y = p.y; b.vy = 0; b.ground = true; if (b === this.player) this.riding = p; break; }
      }
    }
    return walled;
  }

  // ---------- A tick ----------

  step(input: Input) {
    this.fx = [];
    if (this.progress.won) return;
    if (this.freeze > 0) { this.freeze--; this.prev = input; return; }
    this.tick++;
    this.progress.time += DT;
    this.stepPlatforms();
    this.stepPlayer(input);
    // As Character.cs has it: whenever he has moved, he runs a little faster from then on.
    const p = this.player;
    if (p.state !== "dead" && (p.x !== this.was.x || p.y !== this.was.y)) this.progress.speed += this.level.player.speedIncrement * UNITY_STEPS * DT;
    this.was = { x: p.x, y: p.y };
    for (const enemy of this.enemies) this.stepEnemy(enemy);
    this.enemies = this.enemies.filter((e) => !(e.state === "dead" && e.t > 0.6));
    this.stepHazards();
    this.stepEvents();
    this.prev = input;
  }

  private stepPlatforms() {
    const p = this.player;
    for (const plat of this.platforms) {
      const { x, y } = plat;
      plat.t += DT;
      if (plat.kind === "moving") {
        const k = (1 - Math.cos((plat.t / plat.period) * Math.PI * 2)) / 2;
        plat.x = plat.x0 + (plat.x1 - plat.x0) * k;
        plat.y = plat.y0 + (plat.y1 - plat.y0) * k;
      } else if (plat.kind === "falling") {
        if (plat.state === "idle" && this.riding === plat) { plat.state = "shaking"; plat.timer = 0.45; this.fx.push({ type: "creak", x: plat.x + plat.w / 2, y: plat.y }); }
        else if (plat.state === "shaking" && (plat.timer -= DT) <= 0) { plat.state = "falling"; plat.timer = 0.6; if (this.riding === plat) this.riding = null; }
        else if (plat.state === "falling") { plat.y += 260 * DT; if ((plat.timer -= DT) <= 0) { plat.state = "gone"; plat.timer = 2; } }
        else if (plat.state === "gone" && (plat.timer -= DT) <= 0) { plat.state = "idle"; plat.y = plat.y0; this.fx.push({ type: "poof", x: plat.x + plat.w / 2, y: plat.y }); }
      }
      plat.dx = plat.x - x;
      plat.dy = plat.y - y;
      if (this.riding === plat && plat.kind === "moving") {
        p.x += plat.dx;
        p.y = plat.y;
        if (this.boxHits(p.x, p.y, p.w, p.h)) p.x -= plat.dx;
      }
    }
  }

  private onLadder() {
    const p = this.player;
    return this.ladders.find((l) => Math.abs(p.x - l.x) < 9 && p.y > l.y - 2 && p.y - p.h < l.y + l.h);
  }

  private stepPlayer(input: Input) {
    const p = this.player, pressed = (key: "jump" | "attack" | "roll") => input[key] && !this.prev[key];
    p.t += DT;
    p.safe = Math.max(0, p.safe - DT);
    this.rollWait = Math.max(0, this.rollWait - DT);
    this.dropping = Math.max(0, this.dropping - DT);
    if (p.state === "dead") {
      p.vx = 0; p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * DT);
      this.move(p, DT, true);
      if ((this.respawnIn -= DT) <= 0) { this.progress.deaths++; this.spawn(); this.fx.push({ type: "respawn", x: this.player.x, y: this.player.y }); }
      return;
    }
    this.buffer = pressed("jump") ? 0.12 : Math.max(0, this.buffer - DT);
    this.coyote = p.ground ? 0.1 : Math.max(0, this.coyote - DT);
    if (p.ground) p.jumpsLeft = this.progress.feather ? 1 : 0;
    const wasRiding = this.riding;
    this.riding = null;

    const set = (state: PlayerState) => { if (p.state !== state) { p.state = state; p.t = 0; } };
    const ladder = this.onLadder();

    // Leaving a state that has run its time.
    if (p.state === "attack" && p.t >= BLOWS[p.combo]!.time) {
      if (this.queued && p.combo < 2) { p.combo++; p.t = 0; this.struck.clear(); this.queued = false; this.fx.push({ type: "swing", x: p.x, y: p.y - 20, n: p.combo }); }
      else set("idle");
    }
    // A swing begun in the air is finished even if he lands in the middle of it.
    if (p.state === "airAttack" && p.t >= 0.3) set("idle");
    if (p.state === "hurt" && p.t >= 0.3) set("idle");
    if (p.state === "roll" && p.t >= ROLL_TIME) {
      // Under something too low to stand in, he keeps rolling until he is out.
      if (this.boxHits(p.x, p.y, p.w, STAND)) p.t = ROLL_TIME - 0.05;
      else { p.h = STAND; this.rollWait = 0.2; set("idle"); }
    }

    if (p.state === "climb") {
      if (!ladder) set("fall");
      else {
        p.vx = input.x * 40; p.vy = input.y * CLIMB;
        if (input.y === 0 && input.x === 0) p.t -= DT; // the climbing picture holds still when he does
        if (pressed("jump")) { set("jump"); if (input.y > 0) p.vy = 0; else this.jump(); }
        this.move(p, DT, false);
        // At the head of the ladder he steps off onto whatever is there.
        if (p.y <= ladder.y) { p.y = ladder.y; p.vy = 0; set("idle"); }
        else if (p.ground && input.y >= 0) set("idle");
        return this.afterMove(p);
      }
    }

    const now = p.state as PlayerState;
    const free = now !== "attack" && now !== "airAttack" && now !== "roll" && now !== "hurt";
    if (free) {
      if (ladder && input.y !== 0 && !(input.y > 0 && p.ground && p.y >= ladder.y + ladder.h - 1) && !(input.y < 0 && p.y <= ladder.y + 1)) { set("climb"); p.x += (ladder.x - p.x) * 0.5; p.vx = 0; p.vy = 0; return; }
      if (pressed("roll") && p.ground && this.rollWait <= 0) {
        set("roll"); p.h = LOW; if (input.x) p.face = input.x > 0 ? 1 : -1;
        this.fx.push({ type: "roll", x: p.x, y: p.y });
      } else if (pressed("attack")) {
        this.struck.clear(); this.queued = false;
        if (p.ground) { set("attack"); p.t = 0; p.combo = 0; } else { set("airAttack"); p.t = 0; }
        if (input.x) p.face = input.x > 0 ? 1 : -1;
        this.fx.push({ type: "swing", x: p.x, y: p.y - 20, n: 0 });
      }
    } else if (p.state === "attack" && pressed("attack")) this.queued = true;

    const state = p.state as PlayerState;
    const run = this.progress.speed * this.unit;
    if (state === "roll") p.vx = p.face * Math.max(150, run * 1.5);
    else if (state === "attack") p.vx *= 0.8;
    else if (state === "hurt") p.vx *= 0.94;
    else {
      const blocking = input.block && p.ground && state !== "airAttack";
      if (blocking) { set("block"); p.vx *= 0.7; if (input.x) p.face = input.x > 0 ? 1 : -1; }
      else {
        if (p.state === "block") set("idle");
        const want = input.x * run, rate = Math.max(1400, run * 12);
        p.vx += Math.max(-rate * DT, Math.min(rate * DT, want - p.vx));
        if (input.x && state !== "airAttack") p.face = input.x > 0 ? 1 : -1;
      }
      // Jumping: a press is remembered a moment, and so is the ground just left.
      if (this.buffer > 0 && !blocking) {
        if (input.y > 0 && wasRiding && p.ground) { this.dropping = 0.2; p.y += 2; this.buffer = 0; }
        else if (this.coyote > 0) { this.coyote = 0; this.buffer = 0; this.jump(); }
        // The Feather's second jump is as strong as his legs are now, but it is not a jump from the ground: it does not train them.
        else if (p.jumpsLeft > 0) { p.vy = -this.progress.jumpForce * this.unit * 0.85; p.jumpsLeft--; this.buffer = 0; this.rising = 0; this.fx.push({ type: "jump2", x: p.x, y: p.y }); }
      }
      // While the button stays down he keeps leaving at the same speed, for as long as the jump lasts.
      if (!input.jump) { this.rising = 0; this.letGo = true; }
      else if (!this.letGo && this.rising > 0) { p.vy = -this.progress.jumpForce * this.unit; this.rising -= DT; }
    }

    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * DT);
    this.move(p, DT, this.dropping <= 0);
    if (p.state === "idle" || p.state === "run" || p.state === "jump" || p.state === "fall") {
      if (!p.ground) set(p.vy < 0 ? "jump" : "fall");
      else { if (p.state === "fall" && p.t > 0.25) this.fx.push({ type: "land", x: p.x, y: p.y }); set(Math.abs(p.vx) > 12 ? "run" : "idle"); }
    }
    this.afterMove(p);
    this.strike(p);
  }

  /**
   * A jump from the ground, as PlayerJump.cs has it: he leaves at his jump force, and the force
   * then grows (twice over, as the script adds its increment twice), so the next jump is stronger.
   * When the force reaches its limit it drops back to one and a bit, and the bit is bigger each time.
   */
  private jump() {
    const { progress, player: p } = this, set = this.level.player;
    p.vy = -progress.jumpForce * this.unit;
    progress.jumpForce += set.jumpForceIncrement;
    if (progress.jumpForce >= set.maxJumpForce) {
      progress.jumpForce = 1 + progress.baseJump;
      progress.baseJump += 0.1;
      this.fx.push({ type: "spent", x: p.x, y: p.y - 30 });
    }
    progress.jumpForce += set.jumpForceIncrement;
    this.rising = set.jumpTime + set.jumpTimeIncrement;
    this.letGo = false;
    this.fx.push({ type: "jump", x: p.x, y: p.y, n: progress.jumpForce });
  }

  private afterMove(p: Player) {
    if (p.ground && !this.riding && p.state !== "roll" && this.solid(Math.floor(p.x / T), Math.floor(p.y / T)) && !this.nearSpikes(p.x)) this.lastSafe = { x: p.x, y: p.y };
    // Off the bottom of the world: a heart, and back to the last firm ground.
    if (p.y > this.level.height * T + 40) {
      p.hp--;
      this.fx.push({ type: "fell", x: p.x, y: this.level.height * T });
      if (p.hp <= 0) return this.die();
      Object.assign(p, { x: this.lastSafe.x, y: this.lastSafe.y, vx: 0, vy: 0, safe: 1.2, state: "idle", t: 0, h: STAND });
    }
  }

  private nearSpikes(x: number) {
    return this.spikes.some((s) => x > s.x - 24 && x < s.x + s.w + 24);
  }

  /** The hero's blade against whatever is in front of it. */
  private strike(p: Player) {
    const blow = p.state === "attack" ? BLOWS[p.combo]! : p.state === "airAttack" ? { time: 0.3, from: 0.05, to: 0.2, damage: 1 } : null;
    if (!blow || p.t < blow.from || p.t > blow.to) return;
    const reach = this.progress.blade ? 36 : 28, damage = blow.damage + (this.progress.blade ? 1 : 0);
    const x0 = p.face > 0 ? p.x - 2 : p.x - reach, x1 = x0 + reach + 2;
    for (const e of this.enemies) {
      if (e.state === "dead" || this.struck.has(e.id)) continue;
      if (e.x + e.w / 2 < x0 || e.x - e.w / 2 > x1 || e.y < p.y - p.h - 8 || e.y - e.h > p.y + 4) continue;
      this.struck.add(e.id);
      // A shield turns a blow from the front, unless its bearer is mid-swing, reeling or stunned.
      if (e.kind === "shield" && e.face === -p.face && (e.state === "patrol" || e.state === "chase")) {
        this.fx.push({ type: "clang", x: (p.x + e.x) / 2, y: e.y - e.h * 0.6 });
        p.vx = -p.face * 90;
        e.state = "windup"; e.t = 0.2; // and answers at once
        continue;
      }
      this.wound(e, damage, p.face);
    }
  }

  private wound(e: Enemy, damage: number, from: 1 | -1) {
    e.hp -= damage;
    e.flash = 0.12;
    this.freeze = e.hp <= 0 ? 5 : 3;
    this.fx.push({ type: "hit", x: e.x, y: e.y - e.h * 0.55, n: damage });
    const heavy = STATS[e.kind].heavy;
    if (e.hp <= 0) {
      e.state = "dead"; e.t = 0; e.vx = from * 90; e.vy = -150;
      this.fx.push({ type: e.kind === "keeper" ? "bossDown" : "slain", x: e.x, y: e.y - e.h / 2 });
      const roll = this.random();
      if (e.kind === "keeper") for (let i = 0; i < 12; i++) this.drop("gem", e.x + (i - 6) * 9, e.y - 30);
      else if (roll < 0.14) this.drop("heart", e.x, e.y - 14);
      else if (roll < 0.6) this.drop("gem", e.x, e.y - 14);
    } else if (!heavy) { e.state = "hurt"; e.t = 0; e.vx = from * 110; e.vy = -110; }
  }

  private drop(what: PickupKind, x: number, y: number) {
    this.pickups.push({ event: -1, what, x, y, vy: -160 - this.random() * 60, t: 0 });
  }

  /** Something hits the hero from `fromX`. A roll passes through what can be rolled through; a raised shield stops what comes from the front. */
  hurt(damage: number, fromX: number, how: { roll?: boolean; block?: boolean } = { roll: true, block: true }): "hit" | "blocked" | "missed" {
    const p = this.player;
    if (p.state === "dead" || p.safe > 0 || (how.roll && p.state === "roll")) return "missed";
    const side = fromX >= p.x ? 1 : -1;
    if (how.block && p.state === "block" && p.face === side) {
      p.vx = -side * 80;
      this.fx.push({ type: p.t < 0.2 ? "parry" : "clang", x: p.x + side * 10, y: p.y - 22 });
      return "blocked";
    }
    p.hp -= damage;
    this.fx.push({ type: "ouch", x: p.x, y: p.y - 20, n: damage });
    this.freeze = 4;
    if (p.hp <= 0) { this.die(); return "hit"; }
    Object.assign(p, { state: "hurt", t: 0, safe: 1.1, vx: -side * 150, vy: -190, h: this.boxHits(p.x, p.y, p.w, STAND) ? p.h : STAND });
    return "hit";
  }

  private die() {
    const p = this.player;
    p.hp = 0; p.state = "dead"; p.t = 0; p.vy = -220; p.h = STAND > p.h && this.boxHits(p.x, p.y, p.w, STAND) ? p.h : STAND;
    this.respawnIn = 1.6;
    this.fx.push({ type: "died", x: p.x, y: p.y - 20 });
  }

  // ---------- Enemies ----------

  private stepEnemy(e: Enemy) {
    const s = STATS[e.kind], p = this.player;
    e.t += DT;
    e.flash = Math.max(0, e.flash - DT);
    const dx = p.x - e.x, near = Math.abs(dx), level = Math.abs(p.y - e.y) < 46, alive = p.state !== "dead";
    const to = (state: EnemyState) => { e.state = state; e.t = 0; };
    const faceHim = () => { if (near > 4) e.face = dx > 0 ? 1 : -1; };
    const fury = e.kind === "keeper" && e.hp <= e.maxHp / 2 ? 1.35 : 1;
    if (e.kind === "wisp" && e.state !== "dead") return this.stepWisp(e);
    switch (e.state) {
      case "dead": e.vx *= 0.95; break;
      case "hurt": if (e.t > 0.28) to("chase"); break;
      case "stunned": e.vx = 0; if (e.t > 1.2) to("chase"); break;
      case "patrol": {
        e.vx = e.face * s.speed * 0.6;
        if (e.ground && (this.solid(Math.floor((e.x + e.face * (e.w / 2 + 2)) / T), Math.floor((e.y - 2) / T)) || !this.standable(e.x + e.face * (e.w / 2 + 2), e.y))) { e.face = -e.face as 1 | -1; e.vx = 0; }
        if (alive && near < s.sees && (level || e.owner >= 0)) to("chase");
        break;
      }
      case "chase": {
        faceHim();
        if (!alive || (near > s.sees * 1.6 && e.owner < 0)) { to("patrol"); break; }
        const edge = e.ground && !this.standable(e.x + e.face * (e.w / 2 + 2), e.y);
        e.vx = near > s.range * 0.7 && !edge ? e.face * s.speed * fury : 0;
        // An archer backs off from him when he is close, if there is floor behind it.
        if (e.kind === "archer" && near < 70 && e.ground && this.standable(e.x - e.face * (e.w / 2 + 2), e.y)) e.vx = -e.face * s.speed;
        if (e.kind === "keeper") { this.keeperChooses(e, near); break; }
        if (near < s.range && (level || e.kind === "leaper" || e.kind === "spitter") && e.t > 0.25 && e.ground) to("windup");
        break;
      }
      case "windup": {
        e.vx = 0;
        if (e.t < s.windup / fury) break;
        if (e.kind === "leaper" || e.move === "leap") {
          to("leap"); faceHim();
          const far = Math.max(-150, Math.min(150, dx / 0.62));
          e.vx = far; e.vy = e.kind === "keeper" ? -265 : -195; e.ground = false;
          this.fx.push({ type: "leap", x: e.x, y: e.y });
        } else if (e.move === "charge") { to("charge"); e.vx = e.face * 250 * fury; this.fx.push({ type: "charge", x: e.x, y: e.y }); }
        else if (e.kind === "spitter") {
          // Lobbed to come down where he is standing now: step aside, roll, or raise the shield.
          to("strike"); faceHim();
          const flight = 0.95;
          this.blobs.push({ x: e.x, y: e.y - 14, vx: Math.max(-260, Math.min(260, dx / flight)), vy: (p.y - 14 - (e.y - 14)) / flight - (GRAVITY * flight) / 2 });
          this.fx.push({ type: "spit", x: e.x, y: e.y - 14 });
        } else if (e.kind === "archer") { to("strike"); faceHim(); this.arrows.push({ x: e.x + e.face * 10, y: e.y - 22, vx: e.face * 230, life: 2 }); this.fx.push({ type: "loose", x: e.x, y: e.y - 22 }); }
        else { to("strike"); this.fx.push({ type: e.kind === "keeper" ? "slam" : "swipe", x: e.x + e.face * s.reach * 0.6, y: e.y - e.h * 0.5 }); if (e.kind === "keeper") this.shockwaves(e.x + e.face * 30, e.y); }
        break;
      }
      case "strike": {
        e.vx = 0;
        const x0 = e.face > 0 ? e.x : e.x - s.reach;
        if (p.x + p.w / 2 > x0 && p.x - p.w / 2 < x0 + s.reach && p.y > e.y - e.h - 6 && p.y - p.h < e.y + 4 && this.hurt(s.damage, e.x) === "blocked" && p.t < 0.2 && !s.heavy) { to("stunned"); break; }
        if (e.t >= s.strike) to("recover");
        break;
      }
      case "leap": {
        if (this.touching(e) && this.hurt(1, e.x) === "blocked") e.vx = -e.vx * 0.5;
        if (e.ground && e.t > 0.1) { to("recover"); e.vx = 0; if (e.kind === "keeper") { this.shockwaves(e.x, e.y); this.fx.push({ type: "slam", x: e.x, y: e.y }); } }
        break;
      }
      case "charge": {
        if (this.touching(e)) this.hurt(1, e.x, { roll: true, block: false });
        if (e.vx === 0 || e.t > 2.2) { to("stunned"); this.fx.push({ type: "crash", x: e.x + e.face * e.w / 2, y: e.y - 24 }); }
        break;
      }
      case "recover": e.vx = 0; if (e.t >= s.recover / fury) { e.move = ""; to("chase"); } break;
    }
    e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * DT);
    const speed = e.vx;
    const walled = this.move(e, DT, true);
    if (e.state === "charge" && walled) e.vx = 0;
    else if (e.state === "leap" && walled) e.vx = -speed * 0.3;
    if (e.y > this.level.height * T + 60 && e.state !== "dead") { e.state = "dead"; e.t = 1; }
  }

  /** A wisp: it hangs in the air, comes for him when he is near, and backs off when it has touched him or been hit. */
  private stepWisp(e: Enemy) {
    const p = this.player, s = STATS.wisp;
    e.t += DT;
    e.flash = Math.max(0, e.flash - DT);
    const tx = p.x - e.x, ty = p.y - p.h / 2 - (e.y - 5), far = Math.hypot(tx, ty) || 1;
    if (e.state === "hurt" || e.state === "recover") { e.vx *= 0.96; e.vy *= 0.96; if (e.t > s.recover) { e.state = "patrol"; e.t = 0; } }
    else if (p.state !== "dead" && far < s.sees) {
      e.state = "chase";
      e.vx += ((tx / far) * s.speed - e.vx) * 0.06; e.vy += ((ty / far) * s.speed - e.vy) * 0.06;
      if (Math.abs(tx) > 2) e.face = tx > 0 ? 1 : -1;
      if (this.touching(e) && this.hurt(s.damage, e.x) !== "missed") { e.state = "recover"; e.t = 0; e.vx = -(tx / far) * 90; e.vy = -(ty / far) * 90 - 30; }
    } else {
      e.state = "patrol";
      e.vx += ((e.home.x - e.x) * 0.5 - e.vx) * 0.05; e.vy += ((e.home.y - e.y) * 0.5 + Math.sin(this.tick / 40 + e.id) * 6 - e.vy) * 0.05;
    }
    this.move(e, DT, false);
  }

  private standable(x: number, y: number) {
    if (this.platforms.some((p) => p.kind === "still" && Math.abs(p.y - y) < 2 && x > p.x && x < p.x + p.w)) return true;
    return this.solid(Math.floor(x / T), Math.floor((y + 2) / T));
  }

  private touching(e: Enemy) {
    const p = this.player;
    return Math.abs(p.x - e.x) < (p.w + e.w) / 2 && p.y > e.y - e.h && p.y - p.h < e.y;
  }

  /** The Keeper: a slam when he is close, a charge or a leap when he is not, and help once it is half beaten. */
  private keeperChooses(e: Enemy, near: number) {
    if (e.t < 0.7 || !e.ground) return;
    const furious = e.hp <= e.maxHp / 2;
    if (furious && !this.summoned) {
      this.summoned = true;
      this.fx.push({ type: "roar", x: e.x, y: e.y - 40 });
      // Its help rises from the floor beside it, always inside the hall: anywhere else it might never be reached.
      const hall = this.level.events[e.owner], lo = hall?.type === "boss" ? (hall.from + 2) * T : e.x - 60, hi = hall?.type === "boss" ? (hall.to - 1) * T : e.x + 60;
      for (const side of [-1, 1]) { const ally = this.enemy("grunt", Math.max(lo, Math.min(hi, e.x + side * 60)), e.y, e.owner); ally.state = "recover"; this.enemies.push(ally); this.fx.push({ type: "poof", x: ally.x, y: ally.y }); }
    }
    e.move = near < STATS.keeper.range ? "slam" : this.random() < (furious ? 0.45 : 0.6) ? "charge" : "leap";
    e.state = "windup"; e.t = 0;
    this.fx.push({ type: "warn", x: e.x, y: e.y - e.h });
  }

  private shockwaves(x: number, y: number) {
    for (const side of [-1, 1]) this.shocks.push({ x, y, vx: side * 165, life: 1.5 });
  }

  // ---------- Things that hurt, things to take ----------

  private stepHazards() {
    const p = this.player;
    for (const s of this.spikes) if (p.x + p.w / 2 > s.x + 2 && p.x - p.w / 2 < s.x + s.w - 2 && p.y > s.y - 7 && p.y <= s.y + 2 && this.hurt(1, p.x - p.face, {}) === "hit" && p.state !== "dead") p.vy = -260;
    for (const saw of this.saws) {
      saw.t += DT;
      const k = (1 - Math.cos((saw.t / saw.period) * Math.PI * 2)) / 2;
      saw.x = saw.x0 + (saw.x1 - saw.x0) * k;
      saw.y = saw.y0 + (saw.y1 - saw.y0) * k;
      const nx = Math.max(p.x - p.w / 2, Math.min(saw.x, p.x + p.w / 2)), ny = Math.max(p.y - p.h, Math.min(saw.y, p.y));
      if ((nx - saw.x) ** 2 + (ny - saw.y) ** 2 < 11 * 11) this.hurt(1, saw.x, {});
    }
    for (const shock of this.shocks) {
      shock.x += shock.vx * DT;
      shock.life -= DT;
      if (this.solid(Math.floor(shock.x / T), Math.floor((shock.y - 4) / T))) shock.life = 0;
      if (Math.abs(p.x - shock.x) < 10 && p.y > shock.y - 14 && p.y - p.h < shock.y) if (this.hurt(1, shock.x) !== "missed") shock.life = 0;
    }
    this.shocks = this.shocks.filter((s) => s.life > 0);
    for (const arrow of this.arrows) {
      arrow.x += arrow.vx * DT;
      arrow.life -= DT;
      if (this.solid(Math.floor(arrow.x / T), Math.floor(arrow.y / T))) arrow.life = 0;
      if (Math.abs(p.x - arrow.x) < p.w / 2 + 3 && arrow.y < p.y && arrow.y > p.y - p.h && this.hurt(1, arrow.x - Math.sign(arrow.vx) * 20) !== "missed") arrow.life = 0;
    }
    this.arrows = this.arrows.filter((a) => a.life > 0);
    this.blobs = this.blobs.filter((blob) => {
      blob.vy += GRAVITY * DT; blob.x += blob.vx * DT; blob.y += blob.vy * DT;
      const hit = Math.abs(p.x - blob.x) < p.w / 2 + 4 && blob.y > p.y - p.h - 2 && blob.y < p.y + 2 && this.hurt(1, blob.x - Math.sign(blob.vx) * 20) !== "missed";
      if (!hit && !this.solid(Math.floor(blob.x / T), Math.floor(blob.y / T)) && blob.y < this.level.height * T + 60) return true;
      this.fx.push({ type: "splat", x: blob.x, y: blob.y });
      return false;
    });
    for (const item of this.pickups) {
      item.t += DT;
      if (item.event < 0) { item.vy = Math.min(300, item.vy + 700 * DT); item.y += item.vy * DT; if (item.vy > 0 && this.solid(Math.floor(item.x / T), Math.floor((item.y + 8) / T))) { item.y = Math.floor((item.y + 8) / T) * T - 8; item.vy = 0; } }
    }
    this.pickups = this.pickups.filter((item) => {
      if (item.t < 0.35 || p.state === "dead" || Math.abs(p.x - item.x) > 13 || item.y < p.y - p.h - 6 || item.y > p.y + 6) return true;
      if (item.what === "heart" && p.hp >= this.progress.maxHp && item.event >= 0) return true; // left for when it is needed
      this.take(item);
      return false;
    });
  }

  private take(item: Pickup) {
    const { progress, player } = this;
    if (item.event >= 0) progress.done.push(item.event);
    switch (item.what) {
      case "gem": progress.gems++; break;
      case "heart": player.hp = Math.min(progress.maxHp, player.hp + 1); break;
      case "heartUp": progress.maxHp++; player.hp = progress.maxHp; break;
      case "key": progress.keys++; break;
      case "feather": progress.feather = true; break;
      case "blade": progress.blade = true; break;
    }
    this.fx.push({ type: `got-${item.what}`, x: item.x, y: item.y });
  }

  // ---------- The level's events ----------

  private stepEvents() {
    const p = this.player, { progress, level } = this;
    this.sign = null;
    if (p.state === "dead") return;
    for (const lantern of this.lanterns) {
      if (lantern.lit && progress.checkpoint === lantern.event) continue;
      if (Math.abs(p.x - lantern.x) < 14 && Math.abs(p.y - lantern.y) < 30 && this.fight < 0) {
        lantern.lit = true; progress.checkpoint = lantern.event; p.hp = progress.maxHp;
        this.fx.push({ type: "checkpoint", x: lantern.x, y: lantern.y - 24 });
      }
    }
    level.events.forEach((event, i) => {
      if (event.type === "sign" && Math.abs(p.x - (event.col * T + 8)) < 30 && Math.abs(p.y - event.row * T) < 28) this.sign = event.text;
      if ((event.type === "ambush" || event.type === "boss") && this.fight < 0 && !progress.done.includes(i) && p.x > (event.from + 5) * T && p.x < (event.to - 4) * T && Math.abs(p.y - event.row * T) < 120) this.begin(event, i);
    });
    for (const gate of this.gates) {
      if (gate.door && gate.shut && progress.keys > 0 && Math.abs(p.x - (gate.col * T + 8)) < 24 && p.y > gate.top * T && p.y <= (gate.bottom + 1) * T + 2) {
        progress.keys--; progress.done.push(gate.owner);
        for (const leaf of this.gates) if (leaf.owner === gate.owner) { leaf.shut = false; this.writeGate(leaf); }
        this.fx.push({ type: "unlock", x: gate.col * T + 16, y: (gate.bottom + 1) * T - 24 });
      }
      gate.slide += Math.max(-DT * 2.5, Math.min(DT * 2.5, (gate.shut ? 1 : 0) - gate.slide));
    }
    if (this.fight >= 0 && !this.enemies.some((e) => e.owner === this.fight && e.state !== "dead")) this.nextWave();
    if (this.exitOpen && Math.abs(p.x - this.exit.x) < 14 && Math.abs(p.y - this.exit.y) < 20 && p.ground) { progress.won = true; this.fx.push({ type: "won", x: p.x, y: p.y }); }
  }

  private begin(event: Extract<LevelEvent, { type: "ambush" | "boss" }>, index: number) {
    this.fight = index;
    this.wave = -1;
    for (const gate of this.gates) if (gate.owner === index) { gate.shut = true; this.writeGate(gate); }
    this.fx.push({ type: event.type === "boss" ? "bossStart" : "ambush", x: this.player.x, y: this.player.y - 40 });
    this.nextWave();
  }

  private nextWave() {
    const event = this.level.events[this.fight]!;
    this.wave++;
    if (event.type === "boss" && this.wave === 0) {
      const keeper = this.enemy("keeper", (event.to - 9) * T, event.row * T, this.fight);
      keeper.state = "chase";
      this.enemies.push(keeper);
      return;
    }
    if (event.type === "ambush" && this.wave < event.waves.length) {
      const kinds = event.waves[this.wave]!, span = (event.to - event.from - 8) * T;
      kinds.forEach((kind, i) => {
        // They rise from the floor, spread along the hall, but never under his feet.
        let x = (event.from + 4) * T + (span * (i + 0.5)) / kinds.length;
        if (Math.abs(x - this.player.x) < 40) x += x < (event.from + event.to) * T / 2 ? 56 : -56;
        const enemy = this.enemy(kind, x, event.row * T, this.fight);
        enemy.state = "recover";
        this.enemies.push(enemy);
        this.fx.push({ type: "poof", x, y: enemy.y });
      });
      this.fx.push({ type: "wave", x: this.player.x, y: this.player.y - 40, n: this.wave + 1 });
      return;
    }
    // Won: the gates lift, and whatever the fight was guarding appears.
    const index = this.fight;
    this.fight = -1;
    this.progress.done.push(index);
    if (event.type === "boss") this.progress.boss = true;
    for (const gate of this.gates) if (gate.owner === index) { gate.shut = false; this.writeGate(gate); }
    this.level.events.forEach((reward, i) => {
      if (reward.type === "pickup" && reward.after === index && !this.progress.done.includes(i)) {
        this.pickups.push({ event: i, what: reward.what, x: reward.col * T + 8, y: reward.row * T - 10, vy: 0, t: 0 });
        this.fx.push({ type: "poof", x: reward.col * T + 8, y: reward.row * T - 10 });
      }
    });
    this.fx.push({ type: "cleared", x: this.player.x, y: this.player.y - 40 });
  }

  /** The Keeper, while its fight is on. */
  get keeper() {
    return this.enemies.find((e) => e.kind === "keeper" && e.state !== "dead");
  }

  /** How many gems the level has in all (the ones lying about; what enemies drop is extra). */
  get gemsToFind() {
    return this.level.events.filter((e) => e.type === "pickup" && e.what === "gem").length;
  }
}
