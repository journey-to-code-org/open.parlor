// What is drawn in 3-D, and what the parlor calls things: the small files the tables import.
import { ARCADE_GAMES, KIT_GAMES } from "@journey-to-code/games";
import { describe, expect, it } from "vitest";
import { arcadeBlurb, arcadeSays } from "../src/arcade/flavour";
import { hasArcade3d } from "../src/arcade/scene3d";
import { STORM_STREAKS, stormShout } from "../src/arcade/screen";
import { stormPlace, stormSong, stormWave } from "../src/arcade/storm/place";
import { echoes, RATE, STORM_VERSIONS, stormRecipes } from "../src/arcade/storm/synth";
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

describe("where Shitstorm is flown", () => {
  it("reads the wave out of the stage's words", () => {
    expect(stormWave("Wave 1")).toBe(1);
    expect(stormWave("Wave 10 · Boss")).toBe(10);
    expect(stormWave("")).toBe(1);
  });
  it("starts over the canyon, and changes place after each fan", () => {
    expect(stormPlace("Wave 1")).toBe("canyon");
    expect(stormPlace("Wave 5 · Boss")).toBe("canyon");
    expect(stormPlace("Wave 6")).toBe("town");
    expect(stormPlace("Wave 10 · Boss")).toBe("town");
    expect(stormPlace("Wave 11")).toBe("canyon");
  });
  it("plays the place's song, the fan's while it is there, and nothing once it is over", () => {
    expect(stormSong({ stage: "Wave 2", over: false })).toBe("canyon");
    expect(stormSong({ stage: "Wave 7", over: false })).toBe("town");
    expect(stormSong({ stage: "Wave 5 · Boss", boss: { name: "The Fan", health: 400 }, over: false })).toBe("boss");
    expect(stormSong({ stage: "Wave 7", over: true })).toBeNull();
  });
});

describe("the sounds Shitstorm makes for itself", () => {
  const made = Object.fromEntries(Object.entries(stormRecipes()).map(([name, make]) => [name, make()]));
  it("makes every one a real sound: never silent, never louder than the speaker goes, with no click at either end", () => {
    for (const [name, data] of Object.entries({ ...made, echoes: echoes(1) })) {
      let peak = 0;
      let broken = 0;
      for (let i = 0; i < data.length; i++) {
        if (!Number.isFinite(data[i]!)) broken++;
        else if (Math.abs(data[i]!) > peak) peak = Math.abs(data[i]!);
      }
      expect(broken, name).toBe(0);
      expect(peak, name).toBeGreaterThan(0.3);
      expect(peak, name).toBeLessThanOrEqual(1);
      // A loop meets itself instead of fading out.
      if (!name.endsWith("Loop")) expect(Math.abs(data[data.length - 1]!), name).toBeLessThan(0.02);
      expect(Math.abs(data[0]!), name).toBeLessThan(name.endsWith("Loop") ? 1 : 0.02);
    }
  });
  it("has every version it says it has, and no two the same", () => {
    for (const [kind, n] of Object.entries(STORM_VERSIONS)) {
      const versions = Array.from({ length: n }, (_, v) => made[`${kind}${v}`]!);
      for (const v of versions) expect(v, kind).toBeDefined();
      for (let i = 1; i < n; i++) expect(versions[i]!.some((x, at) => Math.abs(x - versions[0]![at]!) > 0.01), `${kind}${i}`).toBe(true);
    }
  });
  it("keeps the shot short, since it is heard nine times a second", () => {
    expect(made.squirt0!.length / RATE).toBeLessThan(0.15);
    expect(made.tick0!.length / RATE).toBeLessThan(0.08);
  });
  it("makes the same sound every time it is asked", () => {
    expect(Array.from(stormRecipes().splat2!().slice(0, 400))).toEqual(Array.from(made.splat2!.slice(0, 400)));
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
