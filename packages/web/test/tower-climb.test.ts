// Tower of Ryan's daily run and ascension as this device keeps them.
import { beforeEach, describe, expect, it } from "vitest";
import { ascensionCleared, ascensionOpen, clearAscension, today } from "../src/arcade/tower/climb";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe("Tower of Ryan: the day and the climb", () => {
  it("names today by this device's calendar", () => {
    expect(today(new Date(2026, 11, 6, 23, 59))).toBe("2026-12-06");
    expect(today(new Date(2027, 0, 1, 0, 1))).toBe("2027-01-01");
  });

  it("opens one level past the highest cleared, and never forgets a higher one", () => {
    expect(ascensionCleared()).toBe(-1);
    expect(ascensionOpen()).toBe(0);
    clearAscension(0);
    expect(ascensionOpen()).toBe(1);
    clearAscension(3);
    clearAscension(2);
    expect(ascensionCleared()).toBe(3);
    expect(ascensionOpen()).toBe(4);
    clearAscension(Number.NaN);
    expect(ascensionCleared()).toBe(3);
  });
});

describe("Tower of Ryan: the day's rules", () => {
  it("are the game's own daily rules", async () => {
    const { bulwarkDaily } = (await import("@journey-to-code/games")) as unknown as { bulwarkDaily?: (day: string) => unknown };
    const { dailyRules } = await import("../src/arcade/tower/climb");
    // Against a games package that has them (0.1.51 and on): the same.
    if (bulwarkDaily) expect(dailyRules("2026-12-06")).toEqual(bulwarkDaily("2026-12-06"));
    expect(dailyRules("2026-12-06")).toMatchObject({ id: "daily", mode: "wild", day: "2026-12-06" });
  });
});
