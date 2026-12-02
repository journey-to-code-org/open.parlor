// A painted place (eleven of the stages, and the canyon), drawn flat: a floor going away to a horizon, a
// row of the screen at a time, under a sky that slides a little as you fly. Mikey's renderer (1 December 2026), kept as he wrote it but
// for two things: it is worked out on a small picture and drawn up from that (the art is pixel art,
// and a phone needn't do a million pixels a frame), and the floor is dimmed so bullets show on it.
// The 3-D scene does the same sums on the graphics card (scene3d-gl.ts).
import { PLACE_ART } from "./assets";
import { CANYON, PLACES, laneDrift, placeChance, placeFlash, type StormPlace } from "./place";

/** How wide the small picture is, in pixels. */
const WIDE = 240;
/** How bright the floor and the sky are let be: this is behind a game, not a picture to look at. */
const FLOOR = 0.8;
const SKY = 0.62;

type Painted = keyof typeof PLACE_ART;
export interface CanyonBackdrop {
  /** Whether the place is a painted one and both its pictures have arrived (asking fetches them). Until then nothing is drawn. */
  ready(place: StormPlace): boolean;
  /** Fill `ctx` (W by H) with the place: `run` is how far along it, `slide` how far to one side (-1 to 1), `time` the seconds its own motion has had (keep it still and nothing moves). */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, run: number, slide: number, place: StormPlace, time?: number): void;
}

/** Which of `size` pixels a spot on the floor falls on: the picture is laid end to end, every other one turned over, so it meets itself. */
function mirrored(at: number, size: number): number {
  const twice = size * 2;
  const k = ((at % twice) + twice) % twice | 0;
  return k < size ? k : twice - 1 - k;
}

interface Art { above: HTMLCanvasElement; pixels: Uint8ClampedArray | null; texW: number; texH: number }

export function canyonBackdrop(): CanyonBackdrop {
  const arts = new Map<Painted, Art>();
  const small = document.createElement("canvas");
  const pen = small.getContext("2d", { alpha: false });
  let frame: ImageData | null = null;
  /** A place's pictures, fetched the first time they are asked for. */
  function art(place: Painted): Art {
    const had = arts.get(place);
    if (had) return had;
    const made: Art = { above: document.createElement("canvas"), pixels: null, texW: 0, texH: 0 };
    arts.set(place, made);
    const sky = new Image();
    const floor = new Image();
    let loaded = 0;
    const arrived = () => {
      if (++loaded < 2) return;
      // The sky as it is drawn: one half of the picture and that half's reflection, so it meets
      // itself going round; and no more of its height than the place says (the canyon's has a
      // floor of its own along the bottom, and ours starts at the mountains' feet).
      const [tall, part] = PLACES[place].sky;
      const half = Math.floor(sky.width * part);
      const cut = Math.floor(sky.height * tall);
      made.above.width = half * 2;
      made.above.height = cut;
      const a = made.above.getContext("2d");
      if (a) {
        a.drawImage(sky, 0, 0, half, cut, 0, 0, half, cut);
        a.translate(half * 2, 0);
        a.scale(-1, 1);
        a.drawImage(sky, 0, 0, half, cut, 0, 0, half, cut);
      }
      // The floor's pixels, read once: the sums below pick from them.
      const texW = Math.min(floor.width, 512);
      const texH = Math.round((texW * floor.height) / floor.width);
      const read = document.createElement("canvas");
      read.width = texW;
      read.height = texH;
      const g = read.getContext("2d", { willReadFrequently: true });
      if (!g) return;
      g.drawImage(floor, 0, 0, texW, texH);
      made.texW = texW;
      made.texH = texH;
      made.pixels = g.getImageData(0, 0, texW, texH).data;
    };
    sky.onload = floor.onload = arrived;
    sky.src = PLACE_ART[place].horizon;
    floor.src = PLACE_ART[place].ground;
    return made;
  }

  return {
    ready: (place) => place in PLACE_ART && !!art(place as Painted).pixels && !!pen,
    draw(ctx, W, H, run, slide, place, time = 0) {
      if (!(place in PLACE_ART) || !pen) return;
      const { above, pixels, texW, texH } = art(place as Painted);
      if (!pixels) return;
      const w = WIDE;
      const h = Math.max(8, Math.round((WIDE * H) / W));
      if (small.width !== w || small.height !== h) {
        small.width = w;
        small.height = h;
        frame = null;
      }
      const horizon = Math.floor(h * CANYON.horizon);
      const across = slide * 180;
      // 1. The sky, down to a little below the horizon, sliding less than the floor does.
      const skyTall = horizon + Math.ceil(h * 0.03);
      const motion = PLACES[place].motion ?? {};
      const strike = placeFlash(time, motion.flash ?? 0);
      const off = Math.round((-(across * 0.15) - time * (motion.drift ?? 0) * w) % w);
      pen.filter = `brightness(${SKY})`;
      pen.drawImage(above, off, 0, w, skyTall);
      if (off < 0) pen.drawImage(above, off + w, 0, w, skyTall);
      else if (off > 0) pen.drawImage(above, off - w, 0, w, skyTall);
      pen.filter = "none";
      if (motion.glitch) {
        // A band or two of the sky jumps sideways, eight times a second.
        const beat = Math.floor(time * 8);
        for (let k = 0; k < 2; k++) {
          if (placeChance(beat * 3 + k) > 0.5 * motion.glitch) continue;
          const band = Math.max(2, Math.round(skyTall / 14));
          const y = Math.floor(placeChance(beat + k * 17) * (skyTall - band));
          pen.drawImage(small, 0, y, w, band, Math.round((placeChance(beat * 5 + k) - 0.5) * w * 0.12), y, w, band);
        }
      }
      if (strike > 0.02) {
        pen.globalCompositeOperation = "lighter";
        pen.fillStyle = `rgba(${PLACES[place].seam.join(", ")}, ${Math.min(0.34, strike * 0.34)})`;
        pen.fillRect(0, 0, w, skyTall);
        pen.globalCompositeOperation = "source-over";
      }
      // 2. The floor: each row is one distance away, and the further the row the more of the floor it spans.
      const tall = h - horizon;
      frame ??= pen.createImageData(w, tall);
      if (frame.height !== tall) frame = pen.createImageData(w, tall);
      const out = frame.data;
      const [hazeR, hazeG, hazeB] = PLACES[place].haze;
      const lanes = motion.lanes ?? 0;
      const laneRow: number[] = [];
      // The sums are done as for a screen 800 rows tall, whatever size this one is, so the floor
      // looks the same here as on the graphics card.
      const rows = 800 / h;
      const wide = (800 * (W / H)) / w;
      for (let y = 0; y < tall; y++) {
        const z = (CANYON.height * CANYON.fov) / ((y + 1) * rows);
        const scale = (z / CANYON.fov) * wide;
        const haze = Math.min(1, Math.pow(1 - y / tall, 2.2));
        // What is lit swells and fades in waves down the field; lightning lights all of it.
        const swell = motion.pulse ? 1 + motion.pulse * 0.22 * Math.sin(time * 2.6 + (z + run) * 0.02) : 1;
        const clear = (1 - haze) * FLOOR * (PLACES[place].dim ?? 1) * swell * (1 + strike * 0.35);
        const row = mirrored(z + run, texH) * texW;
        // Traffic: each lane of the floor goes by at a pace of its own.
        if (lanes) for (let lane = 0; lane < lanes; lane++) laneRow[lane] = mirrored(z + run + laneDrift(lane) * time * texH, texH) * texW;
        let to = y * w * 4;
        for (let x = 0; x < w; x++) {
          const worldX = (x - w * 0.5) * scale + across;
          const col = mirrored(worldX, texW);
          const from = ((lanes ? laneRow[Math.min(lanes - 1, ((col * lanes) / texW) | 0)]! : row) + col) * 4;
          out[to++] = pixels[from]! * clear + hazeR * haze;
          out[to++] = pixels[from + 1]! * clear + hazeG * haze;
          out[to++] = pixels[from + 2]! * clear + hazeB * haze;
          out[to++] = 255;
        }
      }
      pen.putImageData(frame, 0, horizon);
      // 3. A glow along the horizon, which hides the join.
      const seam = pen.createLinearGradient(0, horizon - h * 0.02, 0, horizon + h * 0.04);
      const glow = PLACES[place].seam.join(", ");
      seam.addColorStop(0, `rgba(${glow}, 0)`);
      seam.addColorStop(0.45, `rgba(${glow}, 0.2)`);
      seam.addColorStop(1, `rgba(${hazeR}, ${hazeG}, ${hazeB}, 0)`);
      pen.fillStyle = seam;
      pen.fillRect(0, horizon - h * 0.02, w, h * 0.06);
      const smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, W, H);
      ctx.imageSmoothingEnabled = smooth;
    },
  };
}
