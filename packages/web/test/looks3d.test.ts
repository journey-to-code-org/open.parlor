// What is drawn in 3-D, and what the parlor calls things: the small files the tables import.
import { ARCADE_GAMES, KIT_GAMES } from "@journey-to-code/games";
import { describe, expect, it } from "vitest";
import { arcadeBlurb, arcadeSays } from "../src/arcade/flavour";
import { hasArcade3d } from "../src/arcade/scene3d";
import { STORM_STREAKS, stormShout } from "../src/arcade/screen";
import { hasBoard3d } from "../src/board/board3d";
import { wants3d } from "../src/display";
import { GAME_LIST } from "../src/GamePicker";
import { cardKey } from "../src/handOrder";

describe("which games have a scene", () => {
  it("every game played at the arcade table has one", () => {
    // Road to the Shootout is a game of its own, compiled to WebAssembly (drive/Shootout.tsx).
    // Air hockey has a table of its own too (arcade/AirHockeyTable.tsx), seen from straight above.
    for (const g of ARCADE_GAMES.filter((a) => a.id !== "pinkslips" && a.id !== "airhockey" && a.id !== "zubraquest" && a.id !== "counter")) expect(hasArcade3d(g.id), g.id).toBe(true);
  });
  it("every board of squares has one, and a card game never asks for one", () => {
    for (const id of ["chess", "checkers", "reversi", "go", "tictactoe", "dropfour", "combat"]) expect(hasBoard3d(id), id).toBe(true);
    for (const g of KIT_GAMES.filter((k) => k.category === "cards")) expect(hasBoard3d(g.id), g.id).toBe(false);
  });
  it("the setting decides, and mini golf's best is its flat drawing", () => {
    expect(wants3d("chess", "auto")).toBe(true);
    expect(wants3d("minigolf", "auto")).toBe(false);
    expect(wants3d("minigolf", "3d")).toBe(true);
    expect(wants3d("bowling", "flat")).toBe(false);
  });
});

describe("the parlor's words for Shitstorm", () => {
  it("changes whole phrases and words inside a line", () => {
    expect(arcadeSays("skyfire", "Bombs")).toBe("Flushes");
    expect(arcadeSays("skyfire", "Thunderhead")).toBe("The Fan");
    expect(arcadeSays("skyfire", "Press X for a bomb, or tap with a second finger.")).toBe("Press X for a flush, or tap with a second finger.");
  });
  it("leaves the other games as their engines have them", () => {
    expect(arcadeSays("bulwark", "Bombs")).toBe("Bombs");
    expect(arcadeBlurb("bulwark", "as given")).toBe("as given");
  });
});

describe("what Shitstorm shouts", () => {
  it("shouts when a run reaches a length worth it, once, and not in between", () => {
    expect(stormShout(3)).toBeUndefined();
    expect(stormShout(4)).toBe("Splat!");
    expect(stormShout(5)).toBeUndefined();
    expect(stormShout(8)).toBe("Holy crap!");
  });
  it("asks for more each time", () => {
    const lengths = STORM_STREAKS.map(([kills]) => kills);
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths);
    expect(new Set(lengths).size).toBe(lengths.length);
    expect(new Set(STORM_STREAKS.map(([, words]) => words)).size).toBe(STORM_STREAKS.length);
  });
});

describe("games the parlor can't draw yet", () => {
  it("lists every game the engine has, billiards included now that it has been seen on a screen", () => {
    for (const g of KIT_GAMES) expect(GAME_LIST.some((l) => l.id === g.id), g.id).toBe(true);
  });
  it("lists Mahjong Riichi now that it has a table", () => {
    expect(GAME_LIST.some((g) => g.id === "mahjongriichi")).toBe(true);
  });
  it("leaves a rack of tiles in the order the engine gave it", () => {
    const tile = { kind: "tile" as const };
    expect(cardKey(tile)).toEqual({ suit: 6, rank: 0 });
  });
});
