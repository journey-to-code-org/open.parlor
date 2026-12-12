// A controller on every screen that doesn't read one itself: the card, board, word and sport tables,
// the menus. It goes from one thing to the next and works it (padFocus.ts): the bumpers move on and
// back, A presses, B goes back, and the d-pad goes to whatever has the focus, as the keyboard's
// arrows would (a board's cursor, a shot's aim). A screen that reads the controller itself (an
// arcade game, the counter) claims it (pad.ts, claimPad), and this stands aside while it does.
import { useEffect } from "react";
import { padClaimed, padPoller } from "./pad";
import { padFocus } from "./padFocus";

export function PadAnywhere() {
  useEffect(() => {
    // Only once there's a controller: a page with none is never polled.
    let frame = 0;
    let running = false;
    const focus = padFocus(() => document.body);
    const pad = padPoller("everywhere", focus);
    let standing = false;
    const tick = () => {
      if (padClaimed()) {
        if (!standing) (pad.clear(), focus.close());
        standing = true;
      } else {
        standing = false;
        pad.poll();
      }
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      if (running) return;
      running = true;
      frame = requestAnimationFrame(tick);
    };
    addEventListener("gamepadconnected", start);
    if (typeof navigator.getGamepads === "function" && [...navigator.getGamepads()].some(Boolean)) start();
    return () => {
      removeEventListener("gamepadconnected", start);
      cancelAnimationFrame(frame);
      focus.close();
    };
  }, []);
  return null;
}
