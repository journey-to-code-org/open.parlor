// A game's controller mapping, on its setup screen: each move with the button (or stick) that makes
// it, and a way to change it by pressing the one you want.
import { useEffect, useRef, useState } from "react";
import type { ArcadeGameId } from "@journey-to-code/games";
import { bindPad, connectedPads, loadPadMap, PAD_ACTIONS, padControlName, padMapIsUsual, padName, padSnapshot, pressedSince, savePadMap, type PadMap } from "./pad";

/** How long to wait for a button before giving up on changing one. */
const WAIT_MS = 8000;

export function PadMapping({ game, open: shown = false }: { game: ArcadeGameId; open?: boolean }) {
  const actions = PAD_ACTIONS[game];
  const [map, setMap] = useState<PadMap>(() => loadPadMap(game));
  const [pads, setPads] = useState<string[]>(() => connectedPads().map(padName));
  /** The move waiting for a button to be pressed. */
  const [listening, setListening] = useState<string | null>(null);
  const [open, setOpen] = useState(shown);
  const mapRef = useRef(map);
  mapRef.current = map;

  // Controllers come and go; the browser only lists one once a button on it has been pressed.
  useEffect(() => {
    const seen = () => setPads(connectedPads().map(padName));
    addEventListener("gamepadconnected", seen);
    addEventListener("gamepaddisconnected", seen);
    const every = setInterval(seen, 1500);
    return () => {
      removeEventListener("gamepadconnected", seen);
      removeEventListener("gamepaddisconnected", seen);
      clearInterval(every);
    };
  }, []);

  // Waiting for a button: the first one pressed on any controller, from how they were when asked.
  useEffect(() => {
    if (!listening) return;
    const action = actions?.find((a) => a.key === listening);
    if (!action) return;
    const rest = new Map(connectedPads().map((p) => [p.index, padSnapshot(p)]));
    const until = performance.now() + WAIT_MS;
    let frame = 0;
    const look = () => {
      for (const p of connectedPads()) {
        const was = rest.get(p.index);
        if (!was) {
          rest.set(p.index, padSnapshot(p));
          continue;
        }
        const control = pressedSince(was, p, !!action.stick);
        if (control) {
          const next = bindPad(game, mapRef.current, action.key, control);
          setMap(next);
          savePadMap(game, next);
          setListening(null);
          return;
        }
      }
      if (performance.now() > until) return setListening(null);
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    const cancel = (e: KeyboardEvent) => e.key === "Escape" && setListening(null);
    addEventListener("keydown", cancel);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("keydown", cancel);
    };
  }, [listening, game, actions]);

  if (!actions) return null;
  const usual = padMapIsUsual(game, map);
  return (
    <section className="pad-mapping" aria-label="Controller">
      <button type="button" className="tool-link" aria-expanded={open} onClick={() => (setOpen((o) => !o), setListening(null))}>
        {open ? "Hide the controller's buttons" : "Playing with a controller? Set its buttons"}
      </button>
      {open && (
        <>
          <p className="fine">{pads.length ? `Found: ${pads.join(", ")}.` : "No controller found yet. Plug one in (or pair it), then press any button on it."}</p>
          <ul className="pad-list">
            {actions.map((a) => {
              const bound = map[a.key] ?? [];
              const waiting = listening === a.key;
              return (
                <li key={a.key} className={waiting ? "listening" : undefined}>
                  <span className="pad-move">{a.label}</span>
                  <span className="pad-bound">{waiting ? (a.stick ? "Push the stick you want…" : "Press a button…") : bound.length ? bound.map(padControlName).join(" or ") : "Nothing"}</span>
                  <button type="button" className="secondary small" onClick={() => setListening(waiting ? null : a.key)}>
                    {waiting ? "Cancel" : "Change"}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="fine">
            Press Change, then the button you want for that move. A button already in use moves over to it.{" "}
            {!usual && (
              <button
                type="button"
                className="tool-link"
                onClick={() => {
                  savePadMap(game, null);
                  setMap(loadPadMap(game));
                  setListening(null);
                }}
              >
                Back to the usual buttons
              </button>
            )}
          </p>
        </>
      )}
    </section>
  );
}
