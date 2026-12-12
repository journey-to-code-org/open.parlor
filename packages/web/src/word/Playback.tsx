// Drawings played back: a picture drawn again stroke by stroke as it was made (after each turn of
// Draw & Guess, and in the gallery at the end), the gallery itself, and reactions flying up off a
// drawing as they're thrown.
import type { WordDrawing, WordStroke } from "@journey-to-code/games";
import { useEffect, useMemo, useRef, useState } from "react";
import { inkLayer, inkLength, paintPage, playbackClock } from "./ink";


/**
 * A drawing on its page, drawn again as it was made when `playing` (a fresh `round` starts it over),
 * or finished. Square, as wide as its box.
 */
export function Playback({ strokes, label, playing = true, round = 0, onDone, className }: { strokes: readonly WordStroke[]; label: string; playing?: boolean; round?: number; onDone?: () => void; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  // The drawing as it is, not the list it came in: the table hands over a fresh copy of the same
  // strokes with every change at the table (a reaction thrown, someone pressing "Next drawing"), and
  // a playback that started over each time would never get to the end.
  const drawing = useMemo(() => strokes.map((s) => `${s.color}/${s.size}/${s.fill ? 1 : 0}/${s.points.join(",")}`).join("|"), [strokes]);
  const latest = useRef(strokes);
  latest.current = strokes;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = () => {
      const px = Math.round(el.getBoundingClientRect().width * Math.min(2, devicePixelRatio || 1)) || 300;
      if (el.width !== px) {
        el.width = px;
        el.height = px;
      }
      return px;
    };
    const px = size();
    const pen = el.getContext("2d")!;
    const strokes = latest.current;
    const all = inkLength(strokes);
    const still = () => paintPage(pen, inkLayer(strokes, px, px), px, px);
    if (!playing || !strokes.length || matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      still();
      return;
    }
    // At the speed it was drawn (each stroke says how long it took), a slow drawing sped up to fit.
    const clock = playbackClock(strokes);
    let begun = 0;
    let frame = requestAnimationFrame(function tick(now) {
      begun ||= now;
      const t = now - begun;
      paintPage(pen, inkLayer(strokes, px, px, t >= clock.total ? all : clock.at(t)), px, px);
      if (t < clock.total) frame = requestAnimationFrame(tick);
      else done.current?.();
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, playing, round]);

  return <canvas ref={ref} className={`draw-canvas playback${className ? ` ${className}` : ""}`} role="img" aria-label={label} />;
}

/** A drawing's picture, as a PNG to keep. */
export function savePicture(strokes: readonly WordStroke[], name: string) {
  const px = 1000;
  const page = document.createElement("canvas");
  page.width = px;
  page.height = px;
  paintPage(page.getContext("2d")!, inkLayer(strokes, px, px), px, px);
  const a = document.createElement("a");
  a.href = page.toDataURL("image/png");
  a.download = `${name.replace(/[^\w -]+/g, "").trim() || "drawing"}.png`;
  a.click();
}

/** The end of a game: every drawing, small, with what it was and who got it; one picked is played back big. */
export function Gallery({ drawings, names, me }: { drawings: readonly WordDrawing[]; names: readonly string[]; me: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const who = (seat: number) => (seat === me ? "You" : (names[seat] ?? `Player ${seat + 1}`));
  if (!drawings.length) return null;
  const big = open === null ? null : drawings[open];
  return (
    <section className="gallery" aria-label="The drawings">
      <h2>The gallery</h2>
      {big ? (
        <div className="gallery-big">
          <Playback strokes={big.strokes} label={`${who(big.by)}'s drawing of ${big.word}, being drawn`} round={round} />
          <p className="gallery-caption">
            <strong>{big.word}</strong> by {who(big.by)}
          </p>
          <div className="gallery-actions">
            <button type="button" className="secondary small" onClick={() => setRound((n) => n + 1)}>
              ↻ Play it again
            </button>
            <button type="button" className="secondary small" onClick={() => savePicture(big.strokes, `${big.word} by ${who(big.by)}`)}>
              Keep the picture
            </button>
            <button type="button" className="secondary small" onClick={() => setOpen(null)}>
              All the drawings
            </button>
          </div>
        </div>
      ) : (
        <ul className="gallery-wall">
          {drawings.map((d, i) => (
            <li key={i}>
              <button type="button" className="gallery-frame" aria-label={`${d.word} by ${who(d.by)}: play it back`} onClick={() => (setOpen(i), setRound((n) => n + 1))}>
                <Playback strokes={d.strokes} label="" playing={false} />
                <span className="gallery-word">{d.word}</span>
                <span className="gallery-by">by {who(d.by)}</span>
                <span className="gallery-got">{d.guessed.length ? `✓ ${d.guessed.map(who).join(", ")}` : "Nobody got it"}</span>
                {d.reactions?.length ? <span className="gallery-reacts">{d.reactions.map((r) => `${r.emoji}${r.count > 1 ? `×${r.count}` : ""}`).join(" ")}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Reactions flying up off a drawing: each new one (by `id`) rises from a place of its own and fades. */
export function FlyingReactions({ reactions }: { reactions: readonly { id: number; by: number; emoji: string }[] }) {
  const seen = useRef<number | null>(null);
  const [flying, setFlying] = useState<{ id: number; emoji: string; x: number }[]>([]);
  useEffect(() => {
    const newest = reactions.at(-1)?.id ?? 0;
    // The ones there when the drawing was first seen stay put: only what's thrown from now on flies.
    if (seen.current === null) {
      seen.current = newest;
      return;
    }
    const fresh = reactions.filter((r) => r.id > seen.current!);
    if (!fresh.length) return;
    seen.current = newest;
    setFlying((f) => [...f, ...fresh.map((r) => ({ id: r.id, emoji: r.emoji, x: 12 + ((r.id * 37 + r.by * 23) % 76) }))].slice(-16));
  }, [reactions]);
  return (
    <div className="draw-reactions" aria-hidden>
      {flying.map((f) => (
        <span key={f.id} className="draw-reaction" style={{ left: `${f.x}%` }} onAnimationEnd={() => setFlying((all) => all.filter((x) => x.id !== f.id))}>
          {f.emoji}
        </span>
      ))}
    </div>
  );
}
