// Tower of Ryan's looks over a run (src/arcade/tower/looks.ts): the hour, the wear, the gaits, the end card.
import { describe, expect, it } from "vitest";
import { creepPose, daylight, RunCounter, tallyLines, TROD_FIRST, TROD_FULL, Wear, WEAR_MARKS } from "../src/arcade/tower/looks";
import { rainy } from "../src/arcade/tower/paint2d";

describe("Tower of Ryan's hour", () => {
  it("goes from morning through afternoon and dusk to night as the waves go by", () => {
    expect(daylight(1).name).toBe("morning");
    expect(daylight(18).name).toBe("afternoon");
    expect(daylight(28).name).toBe("dusk");
    expect(daylight(45).name).toBe("night");
    // Darker all the way.
    let last = -1;
    for (let w = 1; w <= 45; w += 4) {
      const d = daylight(w).dark;
      expect(d).toBeGreaterThanOrEqual(last);
      last = d;
    }
    expect(daylight(5).dark).toBe(0);
    expect(daylight(45).dark).toBeGreaterThan(0.8);
  });

  it("darkens a boss's wave, whatever the hour", () => {
    for (const w of [10, 20, 30]) expect(daylight(w, true).dark).toBeGreaterThan(daylight(w).dark);
  });

  it("rains on some waves, the same ones every time, never a boss's", () => {
    const wet = Array.from({ length: 60 }, (_, i) => i + 1).filter(rainy);
    expect(wet.length).toBeGreaterThan(5);
    expect(wet.length).toBeLessThan(25);
    expect(wet.some((w) => w % 10 === 0)).toBe(false);
    expect(Array.from({ length: 60 }, (_, i) => i + 1).filter(rainy)).toEqual(wet);
  });
});

describe("Tower of Ryan's wear", () => {
  it("treads a road hex darker in steps, once per creep stepping on", () => {
    const w = new Wear();
    for (let n = 0; n < TROD_FIRST - 1; n++) w.walk([[n, 7]]);
    expect(w.level(7)).toBe(0);
    // Standing still doesn't count.
    for (let n = 0; n < 50; n++) w.walk([[1000, 7]]);
    expect(w.trod.get(7)).toBe(TROD_FIRST);
    const v = w.version;
    for (let n = 0; n < TROD_FULL; n++) w.walk([[2000 + n, 7]]);
    expect(w.level(7)).toBe(1);
    expect(w.version).toBeGreaterThan(v);
  });

  it("marks shells, meteors and fallen towers, a mark on a mark only growing it, and keeps a limit", () => {
    const w = new Wear();
    w.hear([{ kind: "shell", x: 0, y: 0, to: [500, 500], level: 1 }]);
    w.hear([{ kind: "shell", x: 0, y: 0, to: [510, 505], level: 1 }]);
    expect(w.marks).toHaveLength(1);
    w.hear([{ kind: "tower-down", x: 1000, y: 1000 }, { kind: "meteor-hit", x: 3000, y: 3000 }]);
    expect(w.marks.map((m) => m.kind).sort()).toEqual(["crater", "rubble", "scorch"]);
    for (let i = 0; i < WEAR_MARKS + 30; i++) w.hear([{ kind: "shell", x: 0, y: 0, to: [i * 1000, 0] }]);
    expect(w.marks.length).toBe(WEAR_MARKS);
    w.clear();
    expect(w.marks).toHaveLength(0);
  });
});

describe("Tower of Ryan's gaits", () => {
  it("bob and squash as they walk, each in its own time, and stand still when not moving", () => {
    const a = creepPose("grunt", 1, 10);
    const b = creepPose("grunt", 2, 10);
    expect(a.bob).not.toBe(b.bob);
    expect(creepPose("grunt", 1, 10)).toEqual(a);
    expect(creepPose("runner", 1, 10).lean).toBeGreaterThan(creepPose("brute", 1, 10).lean);
    expect(creepPose("grunt", 1, 10, false)).toMatchObject({ bob: 0, squash: 1, lean: 0 });
    // A brute's foot comes down now and then.
    expect(Array.from({ length: 120 }, (_, f) => creepPose("brute", 3, f).stomp).filter(Boolean).length).toBeGreaterThan(0);
  });
});

describe("Tower of Ryan's end card", () => {
  it("counts elites brought down (not ones through the gate), bosses, contracts and the biggest hit", () => {
    const run = new RunCounter();
    run.see([{ id: 1, kind: "creep:grunt", mark: "elite", x: 100, y: 100 }, { id: 2, kind: "creep:runner", mark: "elite", x: 3000, y: 7900 }], []);
    run.see([], [{ kind: "leak", x: 3000, y: 7950 }, { kind: "boss-down", x: 0, y: 0 }, { kind: "contract", x: 0, y: 0 }, { kind: "contract-paid", x: 0, y: 0 }, { kind: "snipe", x: 0, y: 0, hurt: 812 }]);
    const t = run.tally(12, [{ label: "Dart", kills: 40, rank: 2, level: 3 }, { label: "Frost", kills: 3, level: 1 }]);
    expect(t).toMatchObject({ elites: 1, bosses: 1, contracts: 1, contractsOffered: 1, biggestHit: 812, waves: 12 });
    expect(t.best).toMatchObject({ label: "Dart", kills: 40, rank: 2 });
    const lines = tallyLines(t);
    expect(lines[0]).toEqual({ label: "Waves held", value: "11" });
    expect(lines.find((l) => l.label === "Best tower")!.value).toBe("Dart ★★, 40 down");
    expect(lines.find((l) => l.label === "Contracts kept")!.value).toBe("1 of 1");
    // Nothing said of what never came up.
    expect(tallyLines(new RunCounter().tally(3, [])).map((l) => l.label)).toEqual(["Waves held"]);
  });
});

describe("Tower of Ryan's feats and best waves", () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

  it("earns each feat once, and says which is closest next", async () => {
    const { settleFeats, featsDone } = await import("../src/arcade/tower/feats");
    store.clear();
    const run = new RunCounter();
    run.see([], [{ kind: "boss-down", x: 0, y: 0 }], 12);
    const t = run.tally(13, []);
    const first = settleFeats(t, { mode: "classic" });
    expect(first.earned.map((f) => f.id).sort()).toEqual(["boss1", "clean10", "wave10"]);
    expect(featsDone().sort()).toEqual(["boss1", "clean10", "wave10"]);
    // Twelve waves held of twenty: the closest one left.
    expect(first.next?.feat.id).toBe("wave20");
    expect(first.next?.near).toBeCloseTo(0.6);
    expect(settleFeats(t, { mode: "classic" }).earned).toEqual([]);
  });

  it("keeps the best wave per rules, and says how near a run came", async () => {
    const { bestKey, bestLine, bestWave, reachWave } = await import("../src/arcade/tower/feats");
    store.clear();
    const key = bestKey({ mode: "wild", toughness: 100, lives: 20 });
    expect(bestWave(key)).toBe(0);
    expect(reachWave(key, 12)).toBe(true);
    expect(reachWave(key, 9)).toBe(false);
    expect(bestWave(key)).toBe(12);
    expect(bestKey({ mode: "wild", id: "daily" })).not.toBe(key);
    expect(bestLine(14, 12)).toMatch(/New best: wave 14/);
    expect(bestLine(10, 12)).toMatch(/2 waves short/);
    expect(bestLine(3, 12)).toMatch(/Your best here: wave 12/);
    expect(bestLine(5, 0)).toMatch(/First run/);
  });
});

describe("Tower of Ryan's guided first run", () => {
  it("gives one tip at a time, each once it's due, gone once done, and none once skipped", async () => {
    const { coachNow } = await import("../src/arcade/tower/coach");
    const sees = { wave: 1, built: [] as { key: string; level: number }[], bossNext: false, powers: true, roadKinds: true };
    const done = new Set<string>();
    expect(coachNow(sees, done).tip?.id).toBe("build");
    sees.built.push({ key: "dart", level: 1 });
    const next = coachNow(sees, done);
    expect(next.finished).toEqual(["build"]);
    expect(next.tip?.id).toBe("more");
    sees.built.push({ key: "dart", level: 1 }, { key: "frost", level: 1 });
    sees.wave = 3;
    // Built enough and past the second wave: on to walls and spikes.
    expect(coachNow(sees, done).tip?.id).toBe("road");
    // A boss next, everything else done: the boss tip.
    const all = new Set(["build", "more", "send", "road", "upgrade"]);
    expect(coachNow({ ...sees, wave: 9, bossNext: true }, all).tip?.id).toBe("boss");
    expect(coachNow({ ...sees, wave: 9, bossNext: false }, all).tip).toBeNull();
    expect(coachNow(sees, "skip").tip).toBeNull();
  });
});

describe("Tower of Ryan's kept runs and daily streak", () => {
  it("counts days in a row up to today (or yesterday), and today's best", async () => {
    const { dailyStreak, dayBefore } = await import("../src/arcade/tower/runs");
    expect(dayBefore("2026-03-01")).toBe("2026-02-28");
    expect(dayBefore("2026-01-01")).toBe("2025-12-31");
    expect(dailyStreak("2026-12-06", { "2026-12-04": 9, "2026-12-05": 12, "2026-12-06": 15 })).toEqual({ streak: 3, today: 15, alive: true });
    expect(dailyStreak("2026-12-06", { "2026-12-04": 9, "2026-12-05": 12 })).toMatchObject({ streak: 2, today: 0 });
    expect(dailyStreak("2026-12-06", { "2026-12-03": 9 })).toMatchObject({ streak: 0 });
  });

  it("keeps a run only if it went further (or as far for more)", async () => {
    const { keepIfBest, loadBestRun } = await import("../src/arcade/tower/runs");
    const run = (wave: number, score: number) => ({ rules: {}, seats: 1, seed: 1, log: { changes: [], ticks: 10 }, wave, score, at: 0 });
    expect(keepIfBest("k", run(10, 500))).toBe(true);
    expect(keepIfBest("k", run(9, 900))).toBe(false);
    expect(keepIfBest("k", run(10, 400))).toBe(false);
    expect(keepIfBest("k", run(10, 600))).toBe(true);
    expect(loadBestRun("k")?.score).toBe(600);
  });
});

describe("Tower of Ryan's quality and cues", () => {
  it("lets extras go when frames come slowly, and takes them back when they're quick again", async () => {
    const { FrameWatch } = await import("../src/arcade/tower/quality");
    const w = new FrameWatch();
    let now = 0;
    for (let i = 0; i < 100; i++) w.frame((now += 40));
    expect(w.level).toBe(1);
    for (let i = 0; i < 100; i++) w.frame((now += 40));
    expect(w.level).toBe(0);
    // A long gap (paused) is not slowness.
    w.frame((now += 5000));
    for (let i = 0; i < 700; i++) w.frame((now += 16));
    expect(w.level).toBe(1);
  });

  it("marks each creep by a letter and an elite by its gift", async () => {
    const { cueOf } = await import("../src/arcade/tower/aids");
    expect(cueOf("grunt")).toBe("G");
    expect(cueOf("runner", "Shielded")).toBe("R◈");
    expect(cueOf("boss")).toBe("★");
  });
});
