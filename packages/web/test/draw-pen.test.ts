// The drawing games' pen: a line a point at a time, carried on as a new stroke when it's full, and
// the strokes sent one after another so a quick run of them all arrive, in order.
import { STROKE_POINTS } from "@journey-to-code/games";
import { describe, expect, it } from "vitest";
import { extend, inOrder, STEP, strokeKey } from "../src/word/pen";

describe("the line being drawn", () => {
  it("skips a point too close to the last, and keeps the rest", () => {
    const line = [100, 100];
    expect(extend(line, 102, 101)).toBeNull();
    expect(line).toEqual([100, 100]);
    expect(extend(line, 100 + STEP, 100)).toBeNull();
    expect(line).toEqual([100, 100, 100 + STEP, 100]);
  });

  it("hands back a full line and carries on from its last point, so a long scribble never stops", () => {
    const line = [0, 0];
    const sent: number[][] = [];
    for (let i = 1; i <= STROKE_POINTS + 100; i++) {
      const full = extend(line, (i * 10) % 1000, Math.floor(i / 100) * 10);
      if (full) sent.push(full);
    }
    expect(sent.length).toBe(1);
    expect(sent[0]!.length).toBe(STROKE_POINTS * 2);
    // The next stroke starts where the last one ended: no gap in the line.
    expect(line.slice(0, 2)).toEqual(sent[0]!.slice(-2));
    expect(line.length).toBeLessThanOrEqual(STROKE_POINTS * 2);
    // Every point drawn is in one stroke or the other.
    expect(sent[0]!.length / 2 + line.length / 2 - 1).toBe(STROKE_POINTS + 101);
  });

  it("tells two strokes in the same place apart by their pens", () => {
    const red = { points: [500, 500], color: 1, size: 0, fill: true as const };
    const blue = { ...red, color: 5 };
    expect(strokeKey(red)).not.toBe(strokeKey(blue));
    expect(strokeKey(red)).toBe(strokeKey({ ...red, points: [500, 500] }));
  });
});

describe("moves sent in turn", () => {
  it("sends a quick run of strokes one after another, none lost, none overtaking", async () => {
    const line = inOrder();
    const log: string[] = [];
    let open = 0;
    const slow = (name: string, ms: number) => () =>
      new Promise<boolean>((done) => {
        open += 1;
        expect(open).toBe(1);
        log.push(`start ${name}`);
        setTimeout(() => {
          log.push(`end ${name}`);
          open -= 1;
          done(true);
        }, ms);
      });
    const answers = await Promise.all([line.add(slow("a", 30)), line.add(slow("b", 5)), line.add(slow("c", 1))]);
    expect(answers).toEqual([true, true, true]);
    expect(log).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
  });

  it("lets a button wait for the strokes before it, and carries on past one that failed", async () => {
    const line = inOrder();
    const log: string[] = [];
    void line.add(() => new Promise((done) => setTimeout(() => (log.push("stroke"), done(true)), 20)));
    const failed = line.add(() => Promise.reject(new Error("gone")));
    await expect(failed).rejects.toThrow("gone");
    await line.settled();
    log.push("done pressed");
    expect(log).toEqual(["stroke", "done pressed"]);
    expect(await line.add(() => Promise.resolve("after"))).toBe("after");
  });
});
