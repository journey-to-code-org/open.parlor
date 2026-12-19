// Bryce's Lunch Break: the levels hold together, the bullet behaves, and a bot that aims properly
// (allowing for drop, wind and where a target will be) gets through every level.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { actorBox, DT, Game, groundAt, KINDS, W, type Actor, type Input } from "../src/bryce/game";
import { DIFFICULTIES, NORMAL, type Difficulty } from "../src/bryce/difficulty";
import { LEVELS } from "../src/bryce/levels";

/** Where to put the crosshair to hit `a`: its middle where it will be, less the drop and drift, less the sway. */
function aimAt(g: Game, a: Actor) {
  const box = actorBox(g.level, a, g.time);
  const b = g.ballistics(a.d);
  const sw = g.sway();
  return { x: box.x + box.w / 2 + a.vx * b.time - b.drift - sw.x, y: box.y + box.h * 0.55 + a.vy * b.time - b.drop - sw.y };
}

/** Plays a level: shoots whatever is closest to its goal, never the friends. */
function bot(levelIndex: number, seed = 1, skill = 1, diff: Difficulty = NORMAL) {
  const g = new Game(LEVELS[levelIndex]!, seed, undefined, diff);
  let steps = 0;
  const limit = 60 * 60 * 6;
  while (!g.over && steps++ < limit) {
    const targets = g.targets().filter((a) => a.safeUntil <= g.time + 0.2 && a.x > -50 && a.x < W + 50);
    // The mirror ball first in the yard: it stops everything.
    const ball = g.props.find((p) => p.prop.shot?.kind === "ball" && !p.gone);
    targets.sort((a, b) => (b.lane ? b.s / b.lane.total : 0) - (a.lane ? a.s / a.lane.total : 0));
    const t = targets[0];
    const input: Input = { aim: { x: W / 2, y: 500 }, scoped: true, breath: true, fire: false };
    if (ball && g.time > 20) {
      const b = g.ballistics(ball.d);
      input.aim = { x: ball.x - b.drift - g.sway().x, y: ball.y - 20 - b.drop - g.sway().y };
      input.fire = g.ready;
    } else if (t) {
      input.aim = aimAt(g, t);
      // Hold fire while a friend is in the way (or right behind).
      const friends = g.actors.filter((a) => KINDS[a.kind].never);
      const aimed = { x: input.aim.x + g.sway().x, y: input.aim.y + g.sway().y };
      const blocked = friends.some((f) => { const fb = actorBox(g.level, f, g.time), b = g.ballistics(f.d); const x = aimed.x + b.drift, y = aimed.y + b.drop; return x > fb.x - 10 && x < fb.x + fb.w + 10 && y > fb.y - 10 && y < fb.y + fb.h + 10; });
      input.fire = g.ready && !blocked && (skill >= 1 || steps % 2 === 0);
      // Behind a statue: drop the scope a moment and let the gnome walk out.
      if (blocked) input.scoped = steps % 120 < 40;
    }
    g.step(input);
  }
  return g;
}

describe("the levels", () => {
  it("has five, each with lanes on the painting and waves that name real lanes", () => {
    expect(LEVELS.map((l) => l.id)).toEqual(["stockroom", "porch", "yard", "holler", "bridge"]);
    for (const level of LEVELS) {
      const lanes = new Set(level.lanes.map((l) => l.id));
      for (const w of level.waves) expect(lanes.has(w.lane), `${level.id}: ${w.lane}`).toBe(true);
      for (const lane of level.lanes) for (const [u, v] of lane.pts) {
        expect(u).toBeGreaterThan(-0.1); expect(u).toBeLessThan(1.1);
        expect(v).toBeGreaterThan(-0.1); expect(v).toBeLessThan(1.01);
      }
    }
  });

  it("puts every food lane's end near the food", () => {
    for (const level of LEVELS) for (const lane of level.lanes) {
      if (lane.to !== "food") continue;
      const end = lane.pts[lane.pts.length - 1]!;
      expect(Math.hypot((end[0] - level.food[0]) * 2.33, end[1] - level.food[1]), `${level.id} ${lane.id}`).toBeLessThan(0.08);
    }
  });

  it("has its own painting and music for every place, each a file that's there", () => {
    const pub = fileURLToPath(new URL("../public/bryce/", import.meta.url));
    expect(new Set(LEVELS.map((l) => l.music)).size).toBe(LEVELS.length);
    for (const level of LEVELS) {
      expect(existsSync(`${pub}art/${level.art}.webp`), level.art).toBe(true);
      expect(existsSync(`${pub}music/${level.music}.mp3`), level.music).toBe(true);
    }
    expect(existsSync(`${pub}music/title.mp3`)).toBe(true);
  });

  it("has the ground get further away up the painting", () => {
    for (const level of LEVELS) {
      let last = Infinity;
      for (let y = 300; y <= 1000; y += 50) { const d = groundAt(level, y); expect(d).toBeLessThanOrEqual(last + 1e-9); last = d; }
    }
  });
});

describe("the bullet", () => {
  it("drops more the further it goes, and the wind takes it more", () => {
    const g = new Game(LEVELS[3]!, 1);
    const near = g.ballistics(100), far = g.ballistics(400);
    expect(far.drop).toBeGreaterThan(near.drop);
    expect(far.time).toBeCloseTo(400 / 850, 5);
    expect(Math.abs(far.drift)).toBeGreaterThan(Math.abs(near.drift));
  });

  it("misses a far samsquatch aimed dead on, and hits it allowing for the drop", () => {
    for (const allow of [false, true]) {
      const g = new Game(LEVELS[3]!, 3);
      const a = g.spawn("squatch", "ridge")!;
      let hit = false;
      for (let i = 0; i < 400 && !hit; i++) {
        const box = actorBox(g.level, a, g.time), b = g.ballistics(a.d), sw = g.sway();
        const aim = { x: box.x + box.w / 2 + a.vx * b.time - b.drift - sw.x, y: box.y + box.h * 0.55 + a.vy * b.time - (allow ? b.drop : -box.h * 0.6) - sw.y };
        g.step({ aim, scoped: true, breath: true, fire: i === 30 });
        hit = a.state === "down";
      }
      expect(hit).toBe(allow);
    }
  });

  it("is the same game from the same seed", () => {
    expect(bot(0, 7).score).toEqual(bot(0, 7).score);
  });
});

describe("the rules", () => {
  it("costs points to shoot the cat or a statue, and the cat doesn't die", () => {
    const g = new Game(LEVELS[0]!, 1);
    const cat = g.spawn("cat", "crate")!;
    for (let i = 0; i < 40; i++) {
      const box = actorBox(g.level, cat, g.time), sw = g.sway();
      g.step({ aim: { x: box.x + box.w / 2 - sw.x, y: box.y + box.h / 2 - sw.y }, scoped: true, breath: true, fire: i === 5 });
    }
    expect(g.score.points).toBe(-1000);
    expect(g.score.penalties).toBe(1);
    expect(g.actors.includes(cat)).toBe(true);
    expect(cat.state).not.toBe("down");
  });

  it("keeps live gnomes still while the scope is up", () => {
    const g = new Game(LEVELS[2]!, 1);
    const gnome = g.spawn("gnome", "left")!;
    for (let i = 0; i < 60; i++) g.step({ aim: { x: 0, y: 0 }, scoped: true, breath: false, fire: false });
    const x = gnome.x;
    for (let i = 0; i < 60; i++) g.step({ aim: { x: 0, y: 0 }, scoped: true, breath: false, fire: false });
    expect(gnome.x).toBe(x);
    for (let i = 0; i < 60; i++) g.step({ aim: { x: 0, y: 0 }, scoped: false, breath: false, fire: false });
    expect(gnome.x).not.toBe(x);
  });

  it("loses the level when the food is all gone", () => {
    const g = new Game(LEVELS[0]!, 1);
    let n = 0;
    while (!g.over && n++ < 60 * 300) g.step({ aim: { x: 0, y: 0 }, scoped: false, breath: false, fire: false });
    expect(g.over).toBe("lost");
    expect(g.bites).toBeLessThanOrEqual(0);
  });

  it("is won by a bot that aims properly, on every level", () => {
    for (let i = 0; i < LEVELS.length; i++) {
      const g = bot(i, 1);
      expect(g.over, `${LEVELS[i]!.id}: ${g.bites} bites left, ${g.score.kills} kills, ${g.time.toFixed(0)} s, still ${g.targets().map((a) => a.kind).join(",")}`).toBe("won");
      expect(g.score.penalties).toBe(0);
      expect(g.score.points).toBeGreaterThan(0);
    }
  });

  it("is won by the bot at every difficulty, on every level", () => {
    for (const diff of DIFFICULTIES) {
      if (diff.id === "normal") continue;
      for (let i = 0; i < LEVELS.length; i++) {
        const g = bot(i, 2, 1, diff);
        expect(g.over, `${diff.id} ${LEVELS[i]!.id}: ${g.bites} of ${g.food} left`).toBe("won");
        expect(g.score.penalties).toBe(0);
      }
    }
  });

  it("goes from easiest to hardest, Normal being the game as made", () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(["picnic", "easy", "normal", "hard", "sniper"]);
    for (let i = 1; i < DIFFICULTIES.length; i++) {
      const a = DIFFICULTIES[i - 1]!, b = DIFFICULTIES[i]!;
      expect(b.speed).toBeGreaterThan(a.speed);
      expect(b.sway).toBeGreaterThan(a.sway);
      expect(b.wind).toBeGreaterThan(a.wind);
      expect(b.bites).toBeLessThan(a.bites);
      expect(b.points).toBeGreaterThan(a.points);
      expect(b.slack).toBeLessThanOrEqual(a.slack);
    }
    const n = new Game(LEVELS[0]!, 1);
    expect(n.diff).toBe(NORMAL);
    expect(n.food).toBe(LEVELS[0]!.bites);
    expect(n.rounds).toBe(5);
    for (const l of LEVELS) expect(new Game(l, 1, undefined, DIFFICULTIES[4]).food).toBeGreaterThanOrEqual(1);
  });

  it("counts a near miss on a rat on the easy settings only", () => {
    for (const [diff, want] of [[DIFFICULTIES[0]!, true], [NORMAL, false]] as const) {
      const g = new Game(LEVELS[0]!, 4, undefined, diff);
      const a = g.spawn("scurrier", LEVELS[0]!.lanes[0]!.id)!;
      let hit = false;
      for (let i = 0; i < 300 && !hit; i++) {
        const box = actorBox(g.level, a, g.time), b = g.ballistics(a.d), sw = g.sway();
        const aim = { x: box.x + box.w / 2 + a.vx * b.time - b.drift - sw.x, y: box.y - 8 + a.vy * b.time - b.drop - sw.y };
        g.step({ aim, scoped: true, breath: true, fire: i === 30 });
        hit = a.state === "down";
      }
      expect(hit, diff.id).toBe(want);
    }
  });

  it("has every hostile kind worth points and every friend cost points", () => {
    for (const [, k] of Object.entries(KINDS)) expect(k.hostile ? k.points > 0 : k.points < 0).toBe(true);
  });

  it("steps at sixty a second", () => expect(DT).toBeCloseTo(1 / 60));
});
