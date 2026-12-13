// A drawing on the television (Pass the Picture's chains): the paint pot's fills poured up to the
// lines, and the rubber taking ink back to the paper, as they look on the phones.
import { CANVAS_COLORS, CANVAS_ERASER } from "@journey-to-code/games";
import { describe, expect, it } from "vitest";
import { rgb } from "../src/paint.js";
import { paintDrawing } from "../src/tv.js";

const at = (pic: ReturnType<typeof paintDrawing>, x: number, y: number) => [...pic.px.subarray((y * pic.w + x) * 3, (y * pic.w + x) * 3 + 3)];
const WHITE = [255, 255, 255];

describe("a drawing on the television", () => {
  // A black box from 200 to 800, its sides drawn as four lines.
  const box = { points: [200, 200, 800, 200, 800, 800, 200, 800, 200, 200], color: 0, size: 1 };

  it("fills a shape up to its lines, and leaves the page outside it alone", () => {
    const pic = paintDrawing([box, { points: [500, 500], color: 1, size: 0, fill: true }], 200);
    expect(at(pic, 100, 100)).toEqual(rgb(CANVAS_COLORS[1]!));
    expect(at(pic, 20, 20)).toEqual(WHITE);
    expect(at(pic, 190, 190)).toEqual(WHITE);
    // The line itself keeps its ink.
    expect(at(pic, 40, 100)).toEqual(rgb(CANVAS_COLORS[0]!));
  });

  it("isn't a dot where the paint pot was tipped", () => {
    const pic = paintDrawing([{ points: [500, 500], color: 5, size: 0, fill: true }], 100);
    // An empty page, filled: all of it, corner to corner.
    expect(at(pic, 0, 0)).toEqual(rgb(CANVAS_COLORS[5]!));
    expect(at(pic, 99, 99)).toEqual(rgb(CANVAS_COLORS[5]!));
  });

  it("rubs out back to the paper", () => {
    const line = { points: [100, 500, 900, 500], color: 0, size: 3 };
    const rubbed = { points: [100, 500, 900, 500], color: CANVAS_ERASER, size: 3 };
    expect(at(paintDrawing([line], 100), 50, 50)).toEqual(rgb(CANVAS_COLORS[0]!));
    expect(at(paintDrawing([line, rubbed], 100), 50, 50)).toEqual(WHITE);
  });
});
