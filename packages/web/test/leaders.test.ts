import { beforeEach, describe, expect, it } from "vitest";
import { isNewWeek, newsSince, ordinal, toPass, weekOf, type Standing } from "../src/leaders";

const at = (key: string, place: number, ahead: Standing["ahead"] = null): Standing => ({ key, game: key.split(":")[1] ?? "", label: "", place, people: 9, ahead });

describe("the leaderboard, from the browser", () => {
  // The tests run in node: a little storage of their own.
  beforeEach(() => {
    const kept = new Map<string, string>();
    globalThis.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear(), key: () => null, length: 0 } as Storage;
  });

  it("tells you who passed you since you last looked, and nothing the first time", () => {
    expect(newsSince([at("t:hearts", 1), at("overall", 4)])).toEqual([]);
    const news = newsSince([at("t:hearts", 2, { name: "Bo", need: 2, unit: "wins" }), at("overall", 3), at("t:spades", 5)]);
    expect(news.map((n) => [n.standing.key, n.was])).toEqual([["t:hearts", 1]]);
    // Told once: the new places are remembered.
    expect(newsSince([at("t:hearts", 2), at("overall", 3)])).toEqual([]);
  });

  it("says what it'd take to pass the one ahead", () => {
    expect(toPass({ name: "Bo", need: 1, unit: "wins" })).toBe("1 more win to pass Bo");
    expect(toPass({ name: "Ann", need: 1200, unit: "points" })).toBe("1,200 points to pass Ann");
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st"]);
  });

  it("knows a new week, Monday to Sunday, once it's been here before", () => {
    const monday = Date.UTC(2026, 11, 7);
    expect(weekOf(monday)).toBe(weekOf(Date.UTC(2026, 11, 13, 23, 59)));
    expect(weekOf(monday - 1)).toBe(weekOf(monday) - 1);
    expect(isNewWeek(monday - 1)).toBe(false);
    expect(isNewWeek(monday + 1)).toBe(true);
    expect(isNewWeek(monday + 2)).toBe(false);
  });
});
