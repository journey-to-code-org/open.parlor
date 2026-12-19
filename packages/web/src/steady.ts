import { useCallback } from "react";

/**
 * A part of a table that should never shrink back during a game: give it this as its ref and it keeps
 * the tallest height it has had (as a min-height), so the felt or field beside it stays one size while
 * lines, buttons and cards come and go in it. It only lets go when the window changes size, and it
 * never holds more than `cap` of the window's height, so one big moment can't crush the table for good.
 */
export function useSteadyHeight<T extends HTMLElement>(cap = 0.45) {
  return useCallback(
    (el: T | null) => {
      if (!el || typeof ResizeObserver !== "function") return;
      let held = 0;
      const hold = () => {
        const h = el.getBoundingClientRect().height;
        if (h <= held + 0.5) return;
        held = Math.min(h, window.innerHeight * cap);
        el.style.minHeight = `${held}px`;
      };
      const watch = new ResizeObserver(hold);
      watch.observe(el);
      let size = `${window.innerWidth}x${window.innerHeight}`;
      const onResize = () => {
        const now = `${window.innerWidth}x${window.innerHeight}`;
        if (now === size) return;
        size = now;
        held = 0;
        el.style.minHeight = "";
        hold();
      };
      window.addEventListener("resize", onResize);
      return () => {
        watch.disconnect();
        window.removeEventListener("resize", onResize);
        el.style.minHeight = "";
      };
    },
    [cap],
  );
}
