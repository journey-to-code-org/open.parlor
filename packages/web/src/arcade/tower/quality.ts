// How much Tower of Ryan draws, by how well the device keeps up: frames watched as they come, and
// the extras (night lighting's glows, rain, grass, wear, flying bits, shadows) let go one step at a
// time if frames come slowly for a couple of seconds, and taken back once they come quickly again.

/** 2: everything; 1: the costliest extras let go; 0: only what play needs. */
export type Quality = 0 | 1 | 2;

export class FrameWatch {
  level: Quality = 2;
  private last = 0;
  private slow = 0;
  private fast = 0;

  /** A frame drawn at `now` (ms). Returns the level to draw at. */
  frame(now: number): Quality {
    const gap = this.last ? now - this.last : 16;
    this.last = now;
    // A gap of a second or more is the tab hidden or the game paused, not the device slow.
    if (gap > 250) return this.level;
    if (gap > 26) {
      this.slow++;
      this.fast = 0;
    } else if (gap < 19) {
      this.fast++;
      this.slow = Math.max(0, this.slow - 1);
    }
    // Two seconds' worth of slow frames: down a step. Ten seconds of quick ones: up a step.
    if (this.slow > 80 && this.level > 0) {
      this.level = (this.level - 1) as Quality;
      this.slow = 0;
    } else if (this.fast > 600 && this.level < 2) {
      this.level = (this.level + 1) as Quality;
      this.fast = 0;
    }
    return this.level;
  }
}
