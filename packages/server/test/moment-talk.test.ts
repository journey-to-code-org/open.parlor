// The computer players at a table on the server have a word about a moment (a strike, a Yacht,
// three in a row), as they do at a table in the browser.
import { kitGame } from "@journey-to-code/games";
import { afterEach, describe, expect, it, vi } from "vitest";
import { talk } from "../src/games.js";

afterEach(() => vi.restoreAllMocks());

describe("table talk about a moment", () => {
  const game = kitGame("tictactoe")!;
  const before = game.newGame(game.normalize(game.presets[0]), 2, 1);
  const cast = { bots: [{ seat: 1, name: "Lou" }] };

  it("has the bot whose moment it is say something, after a new one only", () => {
    // Always chatty, for the test.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const after = { ...before, moments: 1, moment: { id: 1, text: "Three in a row!", seat: 1, size: 2, mood: "good" } };
    const said = talk.react(before, after, cast);
    expect(said.some((r) => r.seat === 1)).toBe(true);
    // The same moment again (another move with nothing new): nothing more about it.
    expect(talk.react(after, { ...after }, cast).filter((r) => r.seat === 1)).toEqual([]);
  });
});
