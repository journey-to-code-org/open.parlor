// Tower of Ryan's run left part-way: kept as it goes, picked up again, let go.
import { beforeEach, describe, expect, it } from "vitest";
import { dropUnfinished, keepUnfinished, loadUnfinished } from "../src/arcade/tower/runs";
import { dayStreak, playedToday } from "../src/storage";

describe("a run left part-way", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    globalThis.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear(), key: () => null, length: 0 } as Storage;
  });

  it("is kept as it stands, a copy, and let go when it's over", () => {
    const log = { changes: [[3, 0, { n: 1 }]] as [number, number, unknown][], ticks: 40 };
    const now = Date.UTC(2026, 11, 7);
    keepUnfinished({ rules: { mode: "wild" }, seats: 1, seed: 9, log, wave: 4, at: now });
    log.changes.push([50, 0, { n: 2 }]);
    expect(loadUnfinished(now + 1000)).toMatchObject({ seed: 9, wave: 4, log: { changes: [[3, 0, { n: 1 }]], ticks: 40 } });
    // A week on, it's let go.
    expect(loadUnfinished(now + 8 * 86_400_000)).toBeNull();
    dropUnfinished();
    expect(loadUnfinished(now)).toBeNull();
  });

  it("counts days in a row at the parlor, still alive until a day's missed", () => {
    const day = (d: number) => new Date(2026, 11, d, 12);
    expect(dayStreak(day(7))).toEqual({ days: 0, today: false });
    playedToday(day(4));
    playedToday(day(5));
    playedToday(day(6));
    expect(dayStreak(day(7))).toEqual({ days: 3, today: false });
    playedToday(day(7));
    expect(dayStreak(day(7))).toEqual({ days: 4, today: true });
    expect(dayStreak(day(9))).toEqual({ days: 0, today: false });
  });
});
