// Shapestorm's first flight: a tip at a time over the arena until each thing's been done, then
// never again on this device (unless asked for). Twin sticks aren't obvious to someone who's never
// played a game like it, so it starts with the two thumbs.
//
//   1. Move (the left thumb, or WASD), until the ship has flown a little way.
//   2. Aim to fire (the right thumb, the arrow keys or the mouse), until a dozen shots have gone.
//   3. Shoot the shapes, and fly over the shards they leave, until five shards are picked up.
//   4. What the shards and the bomb are for, for a few seconds.
//
// It watches the controls this device sent and what the game said happened: nothing in the game
// changes for it.
import type { ArcadeEvent } from "@journey-to-code/games";

const KEY = "shapestorm:coached";

export const coachedAlready = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "done";
  } catch {
    return true;
  }
};
export const coachDone = () => {
  try {
    localStorage.setItem(KEY, "done");
  } catch {
    /* no storage: it'll show again next time */
  }
};
/** For "Show me the controls again" on the setup page. */
export const coachAgain = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* no storage */
  }
};

export interface ShapestormCoach {
  /** One tick: what this device sent, and what happened. Returns the tip to show now, or null when done. */
  see(input: { dx: number; dy: number; aim: number } | null, events: readonly ArcadeEvent[], seat: number): string | null;
}

export function createShapestormCoach(touch: boolean): ShapestormCoach {
  let step = 0;
  let moved = 0;
  let shots = 0;
  let shards = 0;
  let lastTicks = 0;
  let checked = 0;
  const tips = [
    touch ? "Put your left thumb down anywhere on the left half and slide it: that's how you move." : "Move with W, A, S and D.",
    touch ? "Now your right thumb on the right half: slide it the way you want to shoot. Aiming is firing." : "Aim with the arrow keys, or hold the mouse button and point: wherever you aim, you fire.",
    "Shoot the shapes. Each one leaves a gold shard: fly over it to pick it up.",
    touch ? "Every shard puts your multiplier up. In a tight spot, press Bomb to clear the arena." : "Every shard puts your multiplier up. In a tight spot, Space (or B) is a bomb that clears the arena.",
  ];
  return {
    see(input, events, seat) {
      if (step >= tips.length) return null;
      // Skipped (on the screen, or on another tab): done.
      if (++checked % 30 === 0 && coachedAlready()) step = tips.length;
      if (step >= tips.length) return null;
      if (input) {
        moved += Math.hypot(input.dx, input.dy);
        if (input.aim >= 0) shots += events.some((e) => e.kind === "shoot" && e.seat === seat) ? 1 : 0;
      }
      shards += events.filter((e) => e.kind === "shard" && e.seat === seat).length;
      if (step === 0 && moved > 2500) step = 1;
      else if (step === 1 && shots >= 12) step = 2;
      else if (step === 2 && shards >= 5) step = 3;
      else if (step === 3 && ++lastTicks > 60 * 7) step = 4;
      if (step >= tips.length) {
        coachDone();
        return null;
      }
      return tips[step]!;
    },
  };
}
