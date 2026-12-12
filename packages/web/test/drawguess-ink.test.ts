// Draw & Guess's ink: how long a drawing is, as its playback counts it.
import { describe, expect, it } from "vitest";
import { inkLength, playbackClock } from "../src/word/ink";

describe("a drawing's ink", () => {
  it("counts a line by its points and a fill as a few", () => {
    expect(inkLength([])).toBe(0);
    expect(inkLength([{ points: [0, 0, 10, 10, 20, 20], color: 0, size: 1 }])).toBe(3);
    expect(inkLength([{ points: [5, 5], color: 1, size: 0, fill: true }, { points: [0, 0], color: 0, size: 1 }])).toBe(13);
  });

  it("plays back at the speed it was drawn, a slow drawing sped up to fit", () => {
    const quick = { points: [0, 0, 10, 10, 20, 20, 30, 30], color: 0, size: 1, ms: 400 };
    const clock = playbackClock([quick, quick]);
    // Two strokes of 400 ms with a pause after each.
    expect(clock.total).toBe(400 * 2 + 140 * 2);
    expect(clock.at(0)).toBe(0);
    expect(clock.at(200)).toBe(2);
    expect(clock.at(450)).toBe(4);
    expect(clock.at(540 + 400)).toBe(8);
    // A minute's drawing fits in twelve seconds, and gets all the way through.
    const slow = playbackClock(Array.from({ length: 60 }, () => ({ ...quick, ms: 1000 })));
    expect(slow.total).toBeCloseTo(12_000);
    expect(slow.at(slow.total)).toBe(240);
    // With no times, a steady pace by the points.
    expect(playbackClock([{ points: [0, 0, 5, 5], color: 0, size: 1 }]).total).toBe(18 + 140);
  });
});
