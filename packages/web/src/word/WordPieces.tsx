// The parts of the word table for the games whose moves can't be typed on a keyboard:
//
// - TraceGrid: a square of letters a word is traced on (Word Hunt). Drag across touching tiles, or
//   tap them one by one; a drag of two tiles or more sends the word when the finger lifts. The
//   trace is drawn: a line through the letters in the order they were taken, out to the finger.
// - PlaceBoard: a board tiles are put on from your own hand (Criss-Crosswords). Tap a tile in your
//   hand, then a square; tap a tile you put down to take it back.
// - Canvas: a picture drawn a stroke at a time (Draw & Guess), with pens to draw it with.
import { CANVAS_COLORS, CANVAS_ERASER, CANVAS_SIZES, STROKE_MS, type PlacedTile, type WordBoard, type WordCanvas, type WordStroke } from "@journey-to-code/games";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { inkKeeper, inkLayer, paintPage } from "./ink";
import { extend, strokeKey } from "./pen";

// ---- A square to trace words on ------------------------------------------------------------------

const touching = (n: number, a: number, b: number) => a !== b && Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1;

/** A word that has just been sent, shown on the square for a moment: the tiles it took, and whether it counted. */
export interface TraceFlash {
  path: number[];
  kind: "good" | "bad";
  word: string;
}

/** The trace as the points of a line: the middles of its tiles, in order. */
export const tracePoints = (path: number[], middles: readonly (readonly [number, number])[]) =>
  path
    .map((tile) => middles[tile])
    .filter((at): at is readonly [number, number] => !!at)
    .map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`)
    .join(" ");

export function TraceGrid({ board, path, flash, onPath, onSend, disabled }: { board: WordBoard; path: number[]; /** A word just sent, shown in place of the trace until it fades. */ flash?: TraceFlash | null; onPath: (path: number[]) => void; onSend: (path: number[]) => void; disabled: boolean }) {
  const n = board.cols;
  const letters = board.rows.flat().map((t) => t.letter);
  const drag = useRef<{ start: number[]; moved: boolean } | null>(null);
  const now = useRef(path);
  now.current = path;
  // Where the tiles are, to draw the trace through the middle of each: measured, since the square
  // is as wide as the screen lets it be.
  const grid = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ w: number; h: number; middles: [number, number][] }>({ w: 0, h: 0, middles: [] });
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const middles = [...el.querySelectorAll<HTMLElement>("[data-tile]")].map((tile): [number, number] => [tile.offsetLeft + tile.offsetWidth / 2, tile.offsetTop + tile.offsetHeight / 2]);
      setRoom({ w: box.width, h: box.height, middles });
    };
    measure();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    watch?.observe(el);
    return () => watch?.disconnect();
  }, [n, letters.length]);
  /** Where the finger is on the square while it drags, for the end of the line that follows it. */
  const [finger, setFinger] = useState<[number, number] | null>(null);

  /** The tile under a point, if it's one of this grid's. Touch keeps sending events to the first tile, so look it up. */
  const tileAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-tile]");
    // Only the middle of a tile counts while dragging, so a diagonal doesn't catch a corner of the one beside it.
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const inset = box.width * 0.18;
    if (x < box.left + inset || x > box.right - inset || y < box.top + inset || y > box.bottom - inset) return null;
    return Number(el.dataset.tile);
  };
  const extend = (from: number[], tile: number): number[] | null => {
    if (!from.length) return [tile];
    const last = from[from.length - 1]!;
    // Back onto the tile before: take the last one off.
    if (from.length > 1 && tile === from[from.length - 2]) return from.slice(0, -1);
    if (from.includes(tile) || !touching(n, last, tile)) return null;
    return [...from, tile];
  };

  const down = (e: React.PointerEvent, tile: number) => {
    if (disabled) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    const p = now.current;
    // A tap on the last tile takes it back; on another, the path grows if it touches, or starts again.
    if (p.length && p[p.length - 1] === tile) {
      onPath(p.slice(0, -1));
      drag.current = { start: p.slice(0, -1), moved: false };
      return;
    }
    const grown = extend(p, tile) ?? [tile];
    drag.current = { start: grown, moved: false };
    onPath(grown);
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!drag.current) return;
      const box = grid.current?.getBoundingClientRect();
      if (box) setFinger([e.clientX - box.left, e.clientY - box.top]);
      const tile = tileAt(e.clientX, e.clientY);
      if (tile === null) return;
      const p = now.current;
      if (p[p.length - 1] === tile) return;
      const grown = extend(p, tile);
      if (!grown) return;
      drag.current.moved = true;
      // A tick under the finger for each letter taken, where the device has one.
      if (grown.length > p.length) navigator.vibrate?.(8);
      onPath(grown);
    };
    const up = () => {
      const d = drag.current;
      drag.current = null;
      setFinger(null);
      // A drag across two tiles or more is a word, sent as the finger lifts.
      if (d?.moved && now.current.length >= 2) onSend(now.current);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    return () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
  }, [n, onPath, onSend]);

  // What is drawn: the word just sent, while it shows, or the trace being made.
  const shown = flash ? flash.path : path;
  const last = room.middles[shown[shown.length - 1] ?? -1];
  const first = room.middles[shown[0] ?? -1];
  const cell = room.w / n;
  return (
    <div ref={grid} className={`trace-grid cols-${n}${shown.length && !flash ? " tracing" : ""}${flash ? ` is-${flash.kind}` : ""}`} style={{ "--cols": n } as React.CSSProperties} role="group" aria-label={`${board.label}: drag across touching letters, or tap them in turn`}>
      {first && room.w > 0 && (
        <svg className="trace-line" viewBox={`0 0 ${room.w} ${room.h}`} aria-hidden>
          <polyline className="trace-line-path" points={tracePoints(shown, room.middles)} style={{ strokeWidth: cell * 0.26 }} />
          {!flash && finger && last && <line className="trace-line-tail" x1={last[0]} y1={last[1]} x2={finger[0]} y2={finger[1]} style={{ strokeWidth: cell * 0.12 }} />}
          <circle className="trace-line-start" cx={first[0]} cy={first[1]} r={cell * 0.2} />
        </svg>
      )}
      {letters.map((letter, i) => {
        const at = shown.indexOf(i);
        const next = !flash && path.length ? !path.includes(i) && touching(n, path[path.length - 1]!, i) : true;
        return (
          <button
            key={i}
            type="button"
            data-tile={i}
            className={`word-tile trace-tile${at >= 0 ? " on" : ""}${at === shown.length - 1 && at >= 0 ? " last" : ""}${path.length && next ? " next" : ""}`}
            style={at >= 0 ? ({ "--i": at } as React.CSSProperties) : undefined}
            disabled={disabled}
            aria-pressed={at >= 0}
            aria-label={`${letter.toUpperCase()}, row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}${at >= 0 ? `, letter ${at + 1} of your word` : ""}`}
            onPointerDown={(e) => down(e, i)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                const p = now.current;
                onPath(p.length && p[p.length - 1] === i ? p.slice(0, -1) : (extend(p, i) ?? [i]));
              }
            }}
          >
            {letter}
          </button>
        );
      })}
    </div>
  );
}

// ---- A board to put tiles on ----------------------------------------------------------------------

const BONUS_LABEL: Record<string, string> = { dl: "2L", tl: "3L", dw: "2W", tw: "3W", start: "★" };
const BONUS_WORDS: Record<string, string> = { dl: "double letter", tl: "triple letter", dw: "double word", tw: "triple word", start: "the middle: double word" };

export function PlaceBoard({
  board,
  pending,
  values,
  canPlace,
  onSquare,
}: {
  board: WordBoard;
  pending: PlacedTile[];
  values: Record<string, number>;
  /** A hand tile is chosen and it is your turn: empty squares take it. */
  canPlace: boolean;
  onSquare: (row: number, col: number) => void;
}) {
  const at = new Map(pending.map((t) => [`${t.row},${t.col}`, t.letter]));
  return (
    <div className="place-board" style={{ "--cols": board.cols } as React.CSSProperties} role="grid" aria-label={board.label}>
      {board.rows.map((row, r) => (
        <div key={r} className="place-row" role="row">
          {row.map((tile, c) => {
            const mine = at.get(`${r},${c}`);
            const letter = tile.letter || mine || "";
            const label = letter ? `${letter.toUpperCase()}${mine ? ", yours to play (tap to take back)" : ""}` : tile.bonus ? BONUS_WORDS[tile.bonus]! : "empty";
            return (
              <button
                key={c}
                type="button"
                role="gridcell"
                className={`place-square${tile.bonus ? ` bonus-${tile.bonus}` : ""}${tile.letter ? " filled" : ""}${mine ? " pending" : ""}${tile.fresh ? " fresh" : ""}`}
                disabled={!!tile.letter || (!mine && !canPlace)}
                aria-label={`Row ${r + 1}, column ${c + 1}: ${label}`}
                onClick={() => onSquare(r, c)}
              >
                {letter ? (
                  <>
                    <span className="place-letter">{letter}</span>
                    <span className="place-value" aria-hidden>
                      {values[letter] ?? ""}
                    </span>
                  </>
                ) : tile.bonus ? (
                  <span className="place-bonus" aria-hidden>
                    {BONUS_LABEL[tile.bonus]}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ---- A picture ------------------------------------------------------------------------------------

/**
 * Where the page is on the screen: the canvas inside any border it has (the picture is drawn
 * inside it, so a point measured from the border's outer edge lands off to one side), scaled as the
 * screen shows it.
 */
function pageBox(el: HTMLElement) {
  const box = el.getBoundingClientRect();
  const k = el.offsetWidth ? box.width / el.offsetWidth : 1;
  return { left: box.left + el.clientLeft * k, top: box.top + el.clientTop * k, width: el.clientWidth * k || box.width, height: el.clientHeight * k || box.height };
}

/** The pens in the box, the rubber apart: it's a tool of its own. */
const PENS = CANVAS_COLORS.map((hex, i) => ({ hex, i })).filter((p) => p.i !== CANVAS_ERASER);
const SIZE_NAMES = ["Fine", "Medium", "Thick", "Huge"];
type Tool = "pen" | "fill" | "rubber";

/**
 * The drawing on the table, on a sketchbook's page (ink.ts). The artist draws with a finger or the
 * mouse: a pen (a box of colours, four widths), the paint pot (a fill, up to the lines), and the
 * rubber. Anything put over the picture (reactions flying up) goes in `children`.
 */
export function Canvas({ canvas, onStroke, children }: { canvas: WordCanvas; onStroke: (stroke: WordStroke) => Promise<boolean>; children?: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  const [tool, setTool] = useState<Tool>("pen");
  /** Strokes drawn here that the table hasn't sent back yet: shown meanwhile, so the line doesn't vanish as the finger lifts. */
  const [waiting, setWaiting] = useState<WordStroke[]>([]);
  const live = useRef<number[] | null>(null);
  /** The finger (or mouse) drawing that line: a second finger landing meanwhile is a palm, not a new line. */
  const pointer = useRef<number | null>(null);
  /** When the line being drawn was begun, so it can say how long it took (for a playback at the speed it was drawn). */
  const began = useRef(0);
  const keeper = useRef(inkKeeper());
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const draw = canvas.draw;
  const penColor = tool === "rubber" ? CANVAS_ERASER : color;

  const redraw = () => {
    const el = ref.current;
    if (!el) return;
    const { width: w, height: h } = el;
    const pen = el.getContext("2d")!;
    let layer = keeper.current([...canvas.strokes, ...waiting], w, h);
    if (live.current) {
      // The line being drawn goes on a copy, so the rubber rubs out as it goes without touching what's kept.
      const copy = (scratch.current ??= document.createElement("canvas"));
      if (copy.width !== w || copy.height !== h) {
        copy.width = w;
        copy.height = h;
      }
      const c = copy.getContext("2d")!;
      c.globalCompositeOperation = "copy";
      c.drawImage(layer, 0, 0);
      c.globalCompositeOperation = "source-over";
      inkLayer([{ points: live.current, color: penColor, size }], w, h, Infinity, { canvas: copy, count: 0 });
      layer = copy;
    }
    paintPage(pen, layer, w, h);
  };

  // Sharp on every screen: as many pixels as the box has, times the screen's density.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const px = Math.round(pageBox(el).width * Math.min(2, devicePixelRatio || 1));
      if (px && el.width !== px) {
        el.width = px;
        el.height = px;
      }
      redraw();
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  });
  // A stroke the table has taken back drops off the waiting list.
  useEffect(() => {
    if (!waiting.length) return;
    const sent = new Set(canvas.strokes.map(strokeKey));
    setWaiting((w) => w.filter((s) => !sent.has(strokeKey(s))));
  }, [canvas.strokes]);
  useEffect(() => {
    if (!canvas.strokes.length) setWaiting([]);
  }, [canvas.strokes.length]);

  const point = (e: { clientX: number; clientY: number }): [number, number] => {
    const box = pageBox(ref.current!);
    const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));
    return [clamp(((e.clientX - box.left) / box.width) * 1000), clamp(((e.clientY - box.top) / box.height) * 1000)];
  };
  const send = (stroke: WordStroke) => {
    setWaiting((w) => [...w, stroke]);
    void onStroke(stroke).then((ok) => !ok && setWaiting((w) => w.filter((s) => s !== stroke)));
  };
  /** The line drawn so far, sent; `ms` is how long the hand took over it. */
  const sendLine = (points: number[]) => {
    const ms = Math.min(STROKE_MS, Math.max(1, Math.round(performance.now() - began.current)));
    send({ points, color: penColor, size, ms });
  };
  const start = (e: React.PointerEvent) => {
    if (!draw) return;
    e.preventDefault();
    if (live.current) {
      if (e.pointerId !== pointer.current) return;
      // The same pointer down again: its lift was never seen, so that line is over.
      sendLine(live.current);
      live.current = null;
    }
    if (tool === "fill") return send({ points: point(e), color, size, fill: true });
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointer.current = e.pointerId;
    live.current = point(e);
    began.current = performance.now();
    redraw();
  };
  const move = (e: React.PointerEvent) => {
    const line = live.current;
    if (!line || e.pointerId !== pointer.current) return;
    // Every point the screen saw since the last frame, so a quick line stays smooth.
    const seen = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
    for (const one of seen.length ? seen : [e.nativeEvent]) {
      const [x, y] = point(one);
      // A line too long for one stroke goes as it is, and carries on as the next.
      const full = extend(line, x, y);
      if (full) {
        sendLine(full);
        began.current = performance.now();
      }
    }
    redraw();
  };
  const end = (e: React.PointerEvent) => {
    const line = live.current;
    if (!line || e.pointerId !== pointer.current) return;
    live.current = null;
    pointer.current = null;
    sendLine(line);
  };

  return (
    <div className="draw-area">
      <div className="draw-paper">
        <canvas
          ref={ref}
          className={`draw-canvas${draw ? ` drawing tool-${tool}` : ""}`}
          role="img"
          aria-label={draw ? "Your drawing: draw with your finger or the mouse" : `The drawing, ${canvas.strokes.length} ${canvas.strokes.length === 1 ? "stroke" : "strokes"} so far`}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
        {children}
      </div>
      {draw && (
        <div className="draw-tools">
          <div className="draw-kinds" role="group" aria-label="Tools">
            {(
              [
                ["pen", "✏️", "Pen"],
                ["fill", "🪣", "Paint pot: fill a shape"],
                ["rubber", "🩹", "Rubber"],
              ] as const
            ).map(([key, icon, label]) => (
              <button key={key} type="button" className={`draw-kind${tool === key ? " on" : ""}`} aria-label={label} title={label} aria-pressed={tool === key} onClick={() => setTool(key)}>
                {icon}
              </button>
            ))}
          </div>
          <div className="draw-pens" role="group" aria-label="Colours">
            {PENS.map(({ hex, i }) => (
              <button
                key={hex}
                type="button"
                className={`draw-pen${color === i && tool !== "rubber" ? " on" : ""}`}
                style={{ background: hex }}
                aria-label={`Colour ${i + 1}`}
                aria-pressed={color === i}
                onClick={() => {
                  setColor(i);
                  if (tool === "rubber") setTool("pen");
                }}
              />
            ))}
          </div>
          <span className="draw-sizes" role="group" aria-label="Widths">
            {CANVAS_SIZES.map((w, i) => (
              <button key={w} type="button" className={`draw-size${size === i ? " on" : ""}`} aria-label={SIZE_NAMES[i] ?? `Width ${i + 1}`} aria-pressed={size === i} disabled={tool === "fill"} onClick={() => setSize(i)}>
                <span style={{ width: 3 + i * 6, height: 3 + i * 6, background: tool === "rubber" ? "#fbf5e6" : CANVAS_COLORS[color] }} />
              </button>
            ))}
          </span>
        </div>
      )}
    </div>
  );
}
