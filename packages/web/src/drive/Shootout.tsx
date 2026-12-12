// Road to the Shootout. The game is not the parlor's own code: it is a Rust engine compiled to
// WebAssembly, playing a pack of content, built in journey-to-code-org/wasm-toolkit and kept
// here as files (packages/wasm/public/shootout). This screen is the frame it is shown in.
import { useEffect, useRef, useState } from "react";
import { claimPad, padPoller } from "../arcade/pad";
import { PadMapping } from "../arcade/PadMapping";
import { loadName } from "../storage";

/** The key a code stands for, for a game that looks at `key` rather than `code`. */
const keyOf = (code: string) => (code.startsWith("Key") ? code.slice(3).toLowerCase() : code === "Space" ? " " : code);

// The games compiled to WebAssembly are served beside the app, under wasm/.
const at = (page: string) => `${import.meta.env.BASE_URL}wasm/shootout/${page}`;

export function Shootout({ onHome }: { onHome: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  // The keys go to whichever page has the focus, so give it to the game as soon as it is there.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const focus = () => el.contentWindow?.focus();
    el.addEventListener("load", focus);
    // A controller: the game in the frame knows only keys, so its buttons are pressed into the frame
    // as the keys its mapping says (the frame is served from here, so this page may reach into it).
    const release = claimPad();
    const pad = padPoller("pinkslips", (code, down) => {
      const win = el.contentWindow as (Window & typeof globalThis) | null;
      if (!win) return;
      try {
        win.dispatchEvent(new win.KeyboardEvent(down ? "keydown" : "keyup", { code, key: keyOf(code), bubbles: true }));
      } catch {
        /* not loaded yet */
      }
    });
    let tickFrame = requestAnimationFrame(function tick() {
      pad.poll();
      tickFrame = requestAnimationFrame(tick);
    });
    return () => {
      el.removeEventListener("load", focus);
      cancelAnimationFrame(tickFrame);
      release();
      pad.clear();
    };
  }, []);
  const [buttons, setButtons] = useState(false);
  return (
    <div className="shootout">
      <header className="pinks-top">
        <button type="button" className="pinks-back" onClick={onHome}>← Games</button>
        <h1>🏁 Road to the Shootout</h1>
        <button type="button" className="pinks-back pinks-pad" aria-expanded={buttons} onClick={() => setButtons((b) => !b)} title="A controller's buttons">
          🎮
        </button>
      </header>
      {buttons && (
        <div className="shootout-pad">
          <PadMapping game="pinkslips" open />
        </div>
      )}
      {/* What the player goes by in the parlor is what the others at the game's meet see them as. */}
      <iframe ref={frame} className="shootout-game" src={at(loadName().trim() ? `?name=${encodeURIComponent(loadName().trim())}` : "")} title="Road to the Shootout" allow="autoplay; fullscreen" />
    </div>
  );
}
