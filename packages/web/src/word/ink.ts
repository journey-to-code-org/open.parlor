// How a drawing is put on the page: a sketchbook's warm, ruled paper, and the ink on a layer of
// its own over it (so the eraser rubs the ink out back to the paper, and a fill flows up to the
// lines). Lines are smoothed through the points as they're drawn. A drawing can be played back,
// stroke by stroke, as it was made, by drawing it only so far.
import { CANVAS_COLORS, CANVAS_ERASER, CANVAS_SIZES, type WordStroke } from "@journey-to-code/games";

/** The paper, the ruling and the margin. */
export const PAPER = "#fbf5e6";
const RULE = "rgba(96, 140, 200, 0.22)";
const MARGIN = "rgba(214, 92, 92, 0.32)";

/** The sketchbook's page: warm paper with a little grain, ruled faintly, a margin down the left. */
export function paintPaper(pen: CanvasRenderingContext2D, w: number, h: number) {
  pen.save();
  pen.globalCompositeOperation = "source-over";
  pen.fillStyle = PAPER;
  pen.fillRect(0, 0, w, h);
  // The grain: the same speckle every time, so the page doesn't shimmer as it's redrawn.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const specks = Math.round((w * h) / 900);
  for (let i = 0; i < specks; i++) {
    pen.fillStyle = rand() < 0.5 ? "rgba(120, 90, 40, 0.05)" : "rgba(255, 255, 255, 0.35)";
    pen.fillRect(rand() * w, rand() * h, 1 + rand() * 1.5, 1 + rand() * 1.5);
  }
  pen.lineWidth = Math.max(1, w / 600);
  pen.strokeStyle = RULE;
  const gap = h / 16;
  for (let y = gap * 2; y < h; y += gap) {
    pen.beginPath();
    pen.moveTo(0, y);
    pen.lineTo(w, y);
    pen.stroke();
  }
  pen.strokeStyle = MARGIN;
  pen.beginPath();
  pen.moveTo(w * 0.09, 0);
  pen.lineTo(w * 0.09, h);
  pen.stroke();
  pen.restore();
}

/** A stroke's points, as far as `upTo` of them (a playback partway through it). */
function pointsOf(stroke: WordStroke, upTo = Infinity) {
  const n = Math.min(stroke.points.length / 2, upTo);
  return stroke.points.slice(0, Math.max(1, Math.floor(n)) * 2);
}

/** One line in ink: round ends, smoothed through its points. */
function line(ink: CanvasRenderingContext2D, stroke: WordStroke, w: number, upTo?: number) {
  const k = w / 1000;
  const p = pointsOf(stroke, upTo);
  const erasing = stroke.color === CANVAS_ERASER;
  ink.globalCompositeOperation = erasing ? "destination-out" : "source-over";
  ink.strokeStyle = erasing ? "#000" : (CANVAS_COLORS[stroke.color] ?? "#000");
  ink.fillStyle = ink.strokeStyle;
  ink.lineWidth = (CANVAS_SIZES[stroke.size] ?? 14) * k;
  ink.lineCap = "round";
  ink.lineJoin = "round";
  if (p.length === 2) {
    ink.beginPath();
    ink.arc(p[0]! * k, p[1]! * k, ink.lineWidth / 2, 0, Math.PI * 2);
    ink.fill();
    return;
  }
  // Through every point, curving between them (a Catmull-Rom curve): smooth where the hand was, a
  // corner still a corner where it turned.
  const at = (i: number) => [p[Math.max(0, Math.min(p.length - 2, i * 2))]! * k, p[Math.max(0, Math.min(p.length - 2, i * 2)) + 1]! * k] as const;
  const n = p.length / 2;
  ink.beginPath();
  ink.moveTo(...at(0));
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = at(i - 1);
    const [x1, y1] = at(i);
    const [x2, y2] = at(i + 1);
    const [x3, y3] = at(i + 2);
    // A long jump between points (a quick sweep of the mouse) is a straight line: a curve there would bulge.
    if (Math.hypot(x2 - x1, y2 - y1) > 60 * k) {
      ink.lineTo(x2, y2);
      continue;
    }
    ink.bezierCurveTo(x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6, x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6, x2, y2);
  }
  ink.stroke();
}

/** Parse "#rrggbb". */
const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)] as const;

/**
 * Tip the paint in at a place: every pixel joined to it that looks like it (the same ink, or the
 * same bare paper) takes the colour, up to the lines. The fill reaches a pixel into the soft edges
 * of the lines round it, so no pale ring is left inside a shape.
 */
function fill(ink: CanvasRenderingContext2D, stroke: WordStroke, w: number, h: number) {
  const x0 = Math.min(w - 1, Math.max(0, Math.round((stroke.points[0]! * w) / 1000)));
  const y0 = Math.min(h - 1, Math.max(0, Math.round((stroke.points[1]! * h) / 1000)));
  const image = ink.getImageData(0, 0, w, h);
  const px = new Uint32Array(image.data.buffer);
  const erasing = stroke.color === CANVAS_ERASER;
  const [r, g, b] = erasing ? [0, 0, 0] : rgb(CANVAS_COLORS[stroke.color] ?? "#000000");
  // Little-endian pixels: a b g r.
  const paint = erasing ? 0 : ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const seed = px[y0 * w + x0]!;
  if (seed === paint) return;
  const like = (c: number) => {
    const sa = seed >>> 24;
    const ca = c >>> 24;
    // Bare paper is bare paper, whatever colour a rubbed-out pixel was.
    if (sa < 40) return ca < 40;
    if (Math.abs(ca - sa) > 60) return false;
    return Math.abs((c & 255) - (seed & 255)) < 48 && Math.abs(((c >> 8) & 255) - ((seed >> 8) & 255)) < 48 && Math.abs(((c >> 16) & 255) - ((seed >> 16) & 255)) < 48;
  };
  const done = new Uint8Array(w * h);
  const stack = [y0 * w + x0];
  done[y0 * w + x0] = 1;
  const edge: number[] = [];
  while (stack.length) {
    const i = stack.pop()!;
    px[i] = paint;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * (h - 1) ? i + w : -1]) {
      if (j < 0 || done[j]) continue;
      done[j] = 1;
      if (like(px[j]!)) stack.push(j);
      else edge.push(j);
    }
  }
  // Into the soft edge of the lines: a pixel that's only part ink takes the paint under it.
  if (!erasing) for (const j of edge) if (px[j]! >>> 24 < 200) px[j] = paint;
  ink.putImageData(image, 0, 0);
}

/**
 * A playback's clock: how far into the drawing (in `inkLength`'s count) it is `t` ms in. Each line
 * takes as long as it took to draw (`ms`, when it says), or a steady pace by its points; a fill a
 * moment; and a little pause between strokes. A slow drawing is sped up to fit in `most` ms, a
 * quick one never goes faster than it was drawn.
 */
export function playbackClock(strokes: readonly WordStroke[], most = 12_000) {
  const PAUSE = 140;
  const spans = strokes.map((s) => (s.fill ? 320 : (s.ms ?? (s.points.length / 2) * 9)));
  const raw = spans.reduce((a, b) => a + b + PAUSE, 0);
  const k = raw > most ? most / raw : 1;
  const total = Math.max(1, raw * k);
  return {
    total,
    at(t: number) {
      let left = t / k;
      let done = 0;
      for (let i = 0; i < strokes.length; i++) {
        const s = strokes[i]!;
        const len = s.fill ? FILL_LENGTH : s.points.length / 2;
        if (left >= spans[i]!) {
          done += len;
          left -= spans[i]! + PAUSE;
          if (left < 0) return done;
          continue;
        }
        return done + (len * left) / spans[i]!;
      }
      return done;
    },
  };
}

/** How long a drawing is, as a playback counts it: a point of a line is one, a fill is a few. */
export function inkLength(strokes: readonly WordStroke[]): number {
  return strokes.reduce((n, s) => n + (s.fill ? FILL_LENGTH : s.points.length / 2), 0);
}
const FILL_LENGTH = 12;

/**
 * The ink of a drawing on a layer of its own, `w` by `h`, as far as `upTo` (in `inkLength`'s
 * count; all of it, left out). `from` is a layer already holding the first `fromCount` strokes, to
 * carry on from.
 */
export function inkLayer(strokes: readonly WordStroke[], w: number, h: number, upTo = Infinity, from?: { canvas: HTMLCanvasElement; count: number }): HTMLCanvasElement {
  const layer = from?.canvas ?? document.createElement("canvas");
  if (!from) {
    layer.width = w;
    layer.height = h;
  }
  const ink = layer.getContext("2d", { willReadFrequently: true })!;
  let left = upTo;
  for (let i = from?.count ?? 0; i < strokes.length && left > 0; i++) {
    const s = strokes[i]!;
    if (s.fill) {
      if (left >= FILL_LENGTH / 2) fill(ink, s, w, h);
      left -= FILL_LENGTH;
    } else {
      line(ink, s, w, left);
      left -= s.points.length / 2;
    }
  }
  ink.globalCompositeOperation = "source-over";
  return layer;
}

/** The page with a drawing on it: the paper, then the ink laid on it (multiplied, so it sits in the paper like ink does). */
export function paintPage(pen: CanvasRenderingContext2D, layer: HTMLCanvasElement, w: number, h: number) {
  paintPaper(pen, w, h);
  pen.save();
  pen.globalCompositeOperation = "multiply";
  pen.drawImage(layer, 0, 0, w, h);
  // A second pass in the ordinary way keeps light colours (yellow, the pale pens) from vanishing into the paper.
  pen.globalCompositeOperation = "source-over";
  pen.globalAlpha = 0.55;
  pen.drawImage(layer, 0, 0, w, h);
  pen.restore();
}

/**
 * Keeps a drawing's ink between frames: when the strokes are the ones it has with more on the end
 * (as they are while someone draws), only the new ones are inked; otherwise it starts again.
 */
export function inkKeeper() {
  let kept: { canvas: HTMLCanvasElement; keys: string[]; w: number; h: number } | null = null;
  const keyOf = (s: WordStroke) => `${s.color}/${s.size}/${s.fill ? "f" : ""}/${s.points.length}/${s.points[0]},${s.points[1]}/${s.points.at(-2)},${s.points.at(-1)}`;
  return (strokes: readonly WordStroke[], w: number, h: number): HTMLCanvasElement => {
    const keys = strokes.map(keyOf);
    const carries = kept && kept.w === w && kept.h === h && kept.keys.length <= keys.length && kept.keys.every((k, i) => k === keys[i]);
    const canvas = inkLayer(strokes, w, h, Infinity, carries ? { canvas: kept!.canvas, count: kept!.keys.length } : undefined);
    kept = { canvas, keys, w, h };
    return canvas;
  };
}
