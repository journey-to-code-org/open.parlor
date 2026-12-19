// What is drawn in 3-D, and what the parlor calls things: the small files the tables import.
import { ARCADE_GAMES, KIT_GAMES } from "@journey-to-code/games";
import { describe, expect, it } from "vitest";
import { arcadeBlurb, arcadeSays } from "../src/arcade/flavour";
import { hasArcade3d } from "../src/arcade/scene3d";
import { STORM_STREAKS, stormShout } from "../src/arcade/screen";
import { PLACES, STORM_STAGES, laneDrift, placeFlash, placeTurn, stormNextPlace, stormPlace, stormSong, stormWave } from "../src/arcade/storm/place";
import { HOUSE_MODE, OWN_LOOK, readStormMode } from "../src/arcade/storm/mode";
import { arcadeGame } from "@journey-to-code/games";
import { hasBoard3d } from "../src/board/board3d";
import { wants3d } from "../src/display";
import { GAME_LIST } from "../src/GamePicker";
import { cardKey } from "../src/handOrder";

describe("which games have a scene", () => {
  it("every game played at the arcade table has one", () => {
    // Road to the Shootout is a game of its own, compiled to WebAssembly (drive/Shootout.tsx).
    // Air hockey has a table of its own too (arcade/AirHockeyTable.tsx), seen from straight above.
    // Shapestorm is drawn flat on purpose: a neon arena seen from above, by a screen of its own (arcade/shapes/paint.ts).
    // Siege Storm has a table of its own too (siege/SiegeTable.tsx), drawn flat in Shapestorm's neon.
    // Iceberg Ahead! (pinball) has a 3-D table of its own (arcade/pinball/scene.ts), drawn by its own screen.
    for (const g of ARCADE_GAMES.filter((a) => a.id !== "pinkslips" && a.id !== "airhockey" && a.id !== "shapestorm" && a.id !== "pinball" && a.id !== "zubraquest" && a.id !== "counter" && a.id !== "siegestorm")) expect(hasArcade3d(g.id), g.id).toBe(true);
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
  it("goes through the twelve stages, changing after each boss, and round again", () => {
    expect(stormPlace("Wave 1")).toBe("gridlock");
    expect(stormPlace("Wave 5 · Boss")).toBe("gridlock");
    expect(stormPlace("Wave 6")).toBe("sewage");
    expect(stormPlace("Wave 10 · Boss")).toBe("sewage");
    expect(stormPlace("Wave 11")).toBe("dumpster");
    expect(stormPlace("Wave 16")).toBe("server");
    expect(stormPlace("Wave 25 · Boss")).toBe("apocalypse");
    expect(stormPlace("Wave 26")).toBe("airport");
    expect(stormPlace("Wave 55 · Boss")).toBe("casino");
    expect(stormPlace("Wave 56")).toBe("town");
    expect(stormPlace("Wave 60 · Boss")).toBe("town");
    expect(stormPlace("Wave 61")).toBe("gridlock");
  });
  it("gives each of the stages motion of its own, and lightning that every screen sees at the same moment", () => {
    for (const stage of STORM_STAGES) if (stage !== "town") expect(Object.keys(PLACES[stage].motion ?? {}).length, stage).toBeGreaterThan(0);
    expect(PLACES.canyon.motion).toBeUndefined();
    // No lightning where there is none; where there is, it strikes sometimes, never more than fully, and the same every time it is asked.
    let struck = 0;
    for (let tick = 0; tick < 3600; tick++) {
      const time = tick / 60;
      expect(placeFlash(time, 0)).toBe(0);
      const bright = placeFlash(time, 0.7);
      expect(bright).toBeGreaterThanOrEqual(0);
      expect(bright).toBeLessThanOrEqual(1);
      expect(placeFlash(time, 0.7)).toBe(bright);
      if (bright > 0.5) struck++;
    }
    // Lit for a moment now and then: not never, and not most of the time.
    expect(struck).toBeGreaterThan(10);
    expect(struck).toBeLessThan(600);
  });
  it("goes from one place to the next through a glare, and at once when nothing should move", () => {
    const turn = placeTurn();
    expect(turn.step("gridlock", 1)).toEqual({ place: "gridlock", veil: 0, rush: 0 });
    // The game says the next place: the old one is still shown while the glare rises, then the new one as it clears.
    const seen: string[] = [];
    let most = 0;
    for (let tick = 0; tick < 120; tick++) {
      const now = turn.step("sewage", 1);
      seen.push(now.place);
      most = Math.max(most, now.veil);
      expect(now.veil).toBeGreaterThanOrEqual(0);
      expect(now.veil).toBeLessThanOrEqual(1);
    }
    expect(seen[0]).toBe("gridlock");
    expect(seen[seen.length - 1]).toBe("sewage");
    expect(most).toBeGreaterThan(0.95);
    expect(seen.indexOf("sewage")).toBeGreaterThan(20);
    expect(turn.step("sewage", 1)).toEqual({ place: "sewage", veil: 0, rush: 0 });
    // Reduced motion: no glare, just the place.
    expect(turn.step("dumpster", 1, true)).toEqual({ place: "dumpster", veil: 0, rush: 0 });
    expect(stormNextPlace("apocalypse")).toBe("airport");
    expect(stormNextPlace("casino")).toBe("town");
    expect(stormNextPlace("town")).toBe("gridlock");
    expect(stormNextPlace("canyon")).toBeNull();
  });
  it("has the highway's lanes going by at paces of their own", () => {
    const paces = Array.from({ length: PLACES.gridlock.motion!.lanes! }, (_, lane) => laneDrift(lane));
    expect(new Set(paces.map((p) => p.toFixed(2))).size).toBeGreaterThan(3);
    expect(paces.some((p) => p > 0) && paces.some((p) => p < 0)).toBe(true);
    for (const pace of paces) expect(Math.abs(pace)).toBeLessThan(0.4);
  });
  it("plays the place's song, the fan's while it is there, and nothing once it is over", () => {
    expect(stormSong({ stage: "Wave 2", over: false })).toBe("canyon");
    expect(stormSong({ stage: "Wave 7", over: false })).toBe("town");
    expect(stormSong({ stage: "Wave 5 · Boss", boss: { name: "The Fan", health: 400 }, over: false })).toBe("boss");
    expect(stormSong({ stage: "Wave 7", over: true })).toBeNull();
  });
});

describe("Shitstorm's own mode, as the host saved it", () => {
  it("is nothing until the host makes one, and nothing again when it is taken off the page", () => {
    expect(readStormMode(undefined)).toBeNull();
    expect(readStormMode({})).toBeNull();
    expect(readStormMode({ name: "Neon night", offered: "no" })).toBeNull();
  });

  it("turns what was saved into rules for the game and a look for the parlor", () => {
    const mode = readStormMode({
      name: "Neon night",
      player: { ships: 5, power: 3, extraShips: "no" },
      waves: { toughness: 200 },
      boss: { every: 3 },
      foes: { drone: { comes: "no" }, seeker: { from: 1, often: 300 }, well: { comes: "yes" } },
      look: { place: "canyon", bullets: "orbs", songs: { town: "none", boss: "one-more-wave" }, sounds: { shot: "railgun", flush: "not-a-sound" } },
    })!;
    expect(mode.rules).toEqual({ id: HOUSE_MODE, name: "Neon night", lives: 5, bombs: 3, bulletSpeed: 100, extends: false, tuning: { toughness: 200, bossEvery: 3, power: 3, foes: { drone: { on: false }, seeker: { from: 1, often: 300 } } } });
    expect(mode.look).toEqual({ place: "canyon", bullets: "orbs", songs: { canyon: "one-more-wave", town: null, boss: "one-more-wave" }, sounds: { shot: "railgun" } });
    // Only one place, all the way through; and its own song.
    expect(stormPlace("Wave 7", mode.look.place)).toBe("canyon");
    expect(stormSong({ stage: "Wave 7", over: false }, mode.look.place)).toBe("canyon");
  });

  it("is rules the game takes, under a name of its own", () => {
    const mode = readStormMode({ name: "Easy does it", waves: { size: 50 } })!;
    const game = arcadeGame("skyfire")!;
    const rules = game.normalize(mode.rules);
    expect(game.validate(rules as never)).toEqual([]);
    expect(rules.id).toBe(HOUSE_MODE);
    expect(rules.name).toBe("Easy does it");
  });

  it("with only a name saved, plays the game's own way and looks the game's own way", () => {
    const mode = readStormMode({ name: "Plain" })!;
    expect("tuning" in mode.rules).toBe(false);
    expect(mode.look).toEqual(OWN_LOOK);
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
