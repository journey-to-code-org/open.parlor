// The pen's bookkeeping, apart from the page it draws on: the line being drawn, a point at a time,
// and the moves a drawing sends, one after another in the order they were made.
import { STROKE_POINTS, type WordStroke } from "@journey-to-code/games";

/** Fewer points for the same line: drop any closer than this to the one kept before it. */
export const STEP = 6;

/**
 * A point the hand reached, added to the line being drawn (`line` is changed in place). One
 * closer than `STEP` to the last is skipped. A line can only hold so many points; when it's full,
 * the whole of it is handed back to be sent, and the line carries on from its last point, so a
 * long scribble or a good rub with the rubber never just stops.
 */
export function extend(line: number[], x: number, y: number, most = STROKE_POINTS): number[] | null {
  const lx = line[line.length - 2]!;
  const ly = line[line.length - 1]!;
  if (Math.hypot(x - lx, y - ly) < STEP) return null;
  if (line.length >= most * 2) {
    const full = line.splice(0, line.length, lx, ly);
    line.push(x, y);
    return full;
  }
  line.push(x, y);
  return null;
}

/** A stroke as one thing: its pen and every point, so two strokes that only share a place aren't taken for each other. */
export const strokeKey = (s: WordStroke) => `${s.color}/${s.size}/${s.fill ? "f" : ""}/${s.points.join(",")}`;

/**
 * Moves sent in turn: each goes once the one before it is answered, so a quick run of strokes all
 * get there, in the order they were drawn, and an Undo or "Pass it on" pressed straight after a
 * line waits for that line rather than overtaking it.
 */
export function inOrder() {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    /** Sends with `go` after everything before it is answered; resolves to what `go` does. */
    add<T>(go: () => Promise<T>): Promise<T> {
      const next = tail.then(go);
      tail = next.catch(() => undefined);
      return next;
    },
    /** Resolves once everything added so far has been answered. */
    settled(): Promise<void> {
      return tail.then(() => undefined);
    },
  };
}
