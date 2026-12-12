// Draw & Guess's ink: how long a drawing is, as its playback counts it.
import { describe, expect, it } from "vitest";
import { inkLength } from "../src/word/ink";

describe("a drawing's ink", () => {
  it("counts a line by its points and a fill as a few", () => {
    expect(inkLength([])).toBe(0);
    expect(inkLength([{ points: [0, 0, 10, 10, 20, 20], color: 0, size: 1 }])).toBe(3);
    expect(inkLength([{ points: [5, 5], color: 1, size: 0, fill: true }, { points: [0, 0], color: 0, size: 1 }])).toBe(13);
  });
});
