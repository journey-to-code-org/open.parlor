// Life in the places behind the level. Each backdrop is one painting, so nothing in it can be
// moved; what can be done is to lay moving things over the spots where the painting shows
// something that would move: smoke over its chimneys, light over its fires and lamps, falling
// streaks over its waterfalls, a ripple through its water, birds and cloud across its sky.
//
// Everything here is worked out from the clock alone (no state), so it stays put on the painting as
// the painting slides by, and is the same on the turned-round copies. Spots are in the painting's
// own pixels as it was sent (1344 by 756, but for the time storm's sky, which is 533 by 300).
import { PLACE } from "./sim.ts";

type Spot = [x: number, y: number];

export interface Scene {
  /** The painting's size, which the spots are in. */
  size?: [number, number];
  /** Smoke rising: where from, how big, and its colour ("r, g, b"). */
  smoke?: { at: Spot[]; size: number; colour: string };
  /** Flames: light that wavers. */
  fires?: { at: Spot[]; size: number };
  /** Lamps and glowing things: light that slowly swells and fades, in a colour. */
  lamps?: { at: Spot[]; size: number; colour: string }[];
  /** Small red lights on top of things, blinking. */
  beacons?: Spot[];
  /** Water falling: boxes (x, y, wide, tall) of streaks going down. */
  falls?: [number, number, number, number][];
  /** Water lying: bands of the painting (from y to y) that ripple. */
  water?: [number, number][];
  /** Bubbles going up: boxes (x, y, wide, tall). */
  bubbles?: [number, number, number, number][];
  /** Birds crossing the sky, how many. */
  birds?: number;
  /** Cloud or smoke drifting across the top: its colour and how thick. */
  cloud?: { colour: string; thick: number };
  /** Lightning out of a point in the sky. */
  storm?: Spot;
}

export const SCENES: Scene[] = [];
SCENES[PLACE.REFINERY] = {
  smoke: { at: [[140, 120], [735, 185], [1000, 90], [432, 160], [1140, 150]], size: 26, colour: "70, 60, 80" },
  fires: { at: [[517, 405], [632, 300], [1165, 385], [590, 520], [300, 395]], size: 44 },
  lamps: [{ at: [[150, 500], [445, 495], [1195, 498], [380, 235], [420, 235], [450, 235], [1130, 520], [1180, 520]], size: 46, colour: "255, 190, 110" }],
  beacons: [[212, 160], [355, 35], [955, 95], [1115, 125], [130, 45]],
  cloud: { colour: "60, 40, 70", thick: 0.2 },
};
SCENES[PLACE.LAB] = {
  lamps: [
    { at: [[215, 490], [1085, 490], [835, 345], [480, 290], [540, 350], [240, 200], [1070, 195], [455, 575], [860, 585]], size: 50, colour: "90, 255, 130" },
    { at: [[815, 400], [150, 300], [755, 470]], size: 40, colour: "190, 110, 255" },
  ],
  bubbles: [[200, 440, 30, 70], [1070, 440, 30, 70], [825, 300, 24, 70], [805, 370, 24, 50]],
  smoke: { at: [[455, 210], [845, 215], [1005, 165]], size: 16, colour: "150, 190, 170" },
};
SCENES[PLACE.WAREHOUSE] = {
  falls: [[238, 395, 22, 135], [1088, 395, 22, 135], [735, 250, 6, 280], [590, 260, 4, 270]],
  water: [[520, 756]],
  lamps: [
    { at: [[360, 410], [985, 410], [505, 425], [845, 425]], size: 44, colour: "255, 190, 110" },
    { at: [[247, 120], [1095, 120], [455, 200], [890, 200]], size: 60, colour: "140, 255, 190" },
  ],
  fires: { at: [[215, 300], [1200, 300]], size: 14 },
};
SCENES[PLACE.GARAGE] = {
  lamps: [
    { at: [[265, 182], [645, 182], [1075, 182]], size: 110, colour: "200, 235, 255" },
    { at: [[760, 315], [925, 315], [190, 477], [1155, 477]], size: 60, colour: "200, 235, 255" },
    { at: [[745, 470], [900, 470]], size: 90, colour: "170, 200, 230" },
  ],
};
SCENES[PLACE.VALLEY] = { water: [[415, 756]], birds: 3, cloud: { colour: "200, 210, 215", thick: 0.22 } };
SCENES[PLACE.DAM] = {
  falls: [[212, 335, 100, 190], [335, 335, 85, 190], [432, 335, 85, 190], [655, 465, 10, 40], [1080, 640, 10, 60], [150, 650, 10, 50]],
  water: [[545, 700]],
  smoke: { at: [[880, 205], [420, 520], [300, 525]], size: 22, colour: "220, 230, 235" },
  birds: 2,
  cloud: { colour: "150, 165, 175", thick: 0.24 },
};
SCENES[PLACE.TIMBER] = {
  smoke: { at: [[520, 215], [855, 180], [770, 185], [1040, 245], [1255, 270]], size: 30, colour: "60, 56, 60" },
  fires: { at: [[855, 195]], size: 30 },
  lamps: [{ at: [[95, 445], [210, 415], [1035, 410], [1305, 355], [1130, 290], [1260, 345], [725, 290], [930, 405]], size: 40, colour: "255, 200, 120" }],
  falls: [[728, 395, 18, 40]],
  water: [[330, 560]],
  birds: 3,
  cloud: { colour: "170, 175, 180", thick: 0.22 },
};
SCENES[PLACE.CASTLE] = {
  fires: { at: [[342, 405], [695, 375], [1250, 310], [640, 480], [105, 675], [465, 675], [520, 605], [140, 585], [985, 570], [1170, 300]], size: 30 },
  smoke: { at: [[342, 385], [695, 355], [1250, 290], [1195, 255]], size: 16, colour: "120, 105, 100" },
  water: [[490, 560]],
  birds: 5,
  cloud: { colour: "255, 225, 190", thick: 0.14 },
};
SCENES[PLACE.SIEGE] = {
  fires: { at: [[475, 255], [580, 215], [985, 315], [1050, 150], [735, 150], [130, 165], [385, 205], [215, 425], [850, 490], [1245, 490], [345, 605], [180, 660], [515, 395], [1245, 190], [300, 165]], size: 46 },
  smoke: { at: [[500, 150], [745, 60], [1135, 60], [320, 130], [175, 110], [985, 280], [1245, 160]], size: 38, colour: "30, 24, 24" },
  cloud: { colour: "30, 20, 18", thick: 0.3 },
};
SCENES[PLACE.TIME] = {
  size: [533, 300],
  storm: [262, 105],
  lamps: [
    { at: [[262, 105]], size: 150, colour: "255, 200, 255" },
    { at: [[440, 210], [480, 230], [395, 250], [505, 255], [300, 265], [340, 250]], size: 26, colour: "120, 220, 255" },
  ],
  cloud: { colour: "140, 70, 200", thick: 0.16 },
};

/** A number from 0 to 1 that is always the same for a number: where a streak or a bird starts. */
const fixed = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Draws the life of a place over one copy of its painting, which has just been drawn at (x, y),
 * `wide` by `tall`, turned round or not. `t` is in seconds. `blob` gives a soft round of a colour.
 */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  painting: CanvasImageSource,
  x: number,
  y: number,
  wide: number,
  tall: number,
  turned: boolean,
  t: number,
  blob: (colour: string) => CanvasImageSource,
  flash: number,
) {
  const [w0, h0] = scene.size ?? [1344, 756];
  const k = wide / w0;
  ctx.save();
  // Work in the painting's own pixels, turned round with it.
  ctx.translate(turned ? x + wide : x, y);
  ctx.scale(turned ? -k : k, tall / h0);

  // Lying water ripples: the band is drawn again in thin strips, each pushed a little to one side.
  for (const [from, to] of scene.water ?? []) {
    const source = (painting as HTMLCanvasElement).height / h0;
    for (let row = from; row < to; row += 5) {
      const push = Math.sin(t * 2.1 + row * 0.11) * (1.2 + (row - from) * 0.012);
      ctx.drawImage(painting, 0, row * source, (painting as HTMLCanvasElement).width, 5 * source, push, row, w0, 5.2);
    }
    // And glints run along it.
    ctx.fillStyle = "rgba(235, 245, 250, .2)";
    for (let n = 0; n < 26; n++) {
      const gy = from + 14 + fixed(n) * (to - from - 20);
      const gx = (fixed(n + 50) * w0 + t * (10 + fixed(n + 9) * 16)) % w0;
      if (Math.sin(t * 3 + n) > 0.2) ctx.fillRect(gx, gy, 14 + fixed(n + 3) * 22, 1.6);
    }
  }

  // Falling water: streaks going down, and spray where it lands.
  for (const [fx, fy, fw, fh] of scene.falls ?? []) {
    ctx.fillStyle = "rgba(240, 250, 255, .34)";
    const count = Math.max(3, Math.round(fw / 5));
    for (let n = 0; n < count * 3; n++) {
      const sx = fx + fixed(n + fx) * fw;
      const sy = fy + ((fixed(n * 3 + fy) * fh + t * (150 + fixed(n) * 90)) % fh);
      ctx.fillRect(sx, sy, 2, 10 + fixed(n + 7) * 16);
    }
    if (fw > 30) {
      ctx.globalAlpha = 0.3 + 0.08 * Math.sin(t * 5 + fx);
      const spray = fw * 1.5 + 8 * Math.sin(t * 3 + fx);
      ctx.drawImage(blob("240, 250, 255"), fx + fw / 2 - spray / 2, fy + fh - spray * 0.3, spray, spray * 0.6);
      ctx.globalAlpha = 1;
    }
  }

  // Bubbles going up their tubes.
  for (const [bx, by, bw, bh] of scene.bubbles ?? []) {
    ctx.fillStyle = "rgba(220, 255, 230, .6)";
    for (let n = 0; n < 5; n++) {
      const up = (fixed(n + bx) + t * (0.25 + fixed(n + by) * 0.2)) % 1;
      ctx.beginPath();
      ctx.arc(bx + fixed(n * 7 + bx) * bw + Math.sin(t * 3 + n) * 2, by + bh - up * bh, 1.6 + fixed(n) * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Smoke: a string of puffs, each rising, widening and thinning, then starting again.
  if (scene.smoke) {
    const puff = blob(scene.smoke.colour);
    for (const [index, [sx, sy]] of scene.smoke.at.entries()) {
      for (let n = 0; n < 7; n++) {
        const age = (t * 0.11 + n / 7 + fixed(index) * 0.5) % 1;
        const size = scene.smoke.size * (0.7 + age * 2.6);
        ctx.globalAlpha = 0.5 * (1 - age) * Math.min(1, age * 6);
        ctx.drawImage(puff, sx + age * 46 + Math.sin(age * 7 + n + index) * 7 - size / 2, sy - age * 150 - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Cloud across the top, at its own slow pace.
  if (scene.cloud) {
    const cloud = blob(scene.cloud.colour);
    ctx.globalAlpha = scene.cloud.thick;
    for (let n = 0; n < 5; n++) {
      const cw = w0 * (0.42 + fixed(n + 20) * 0.3);
      const cx = ((fixed(n + 31) * (w0 + cw) + t * (6 + n * 2.5)) % (w0 + cw)) - cw;
      ctx.drawImage(cloud, cx, h0 * (-0.06 + fixed(n + 40) * 0.2), cw, h0 * 0.26);
    }
    ctx.globalAlpha = 1;
  }

  // Light is added to what is under it.
  ctx.globalCompositeOperation = "lighter";
  if (scene.fires) {
    const fire = blob("255, 140, 40");
    const heart = blob("255, 225, 150");
    for (const [index, [fx, fy]] of scene.fires.at.entries()) {
      // Never still: two wavers at different paces, and a jump now and then.
      const waver = 0.72 + 0.16 * Math.sin(t * 9.3 + index * 2.1) + 0.12 * Math.sin(t * 15.7 + index * 5.3);
      const size = scene.fires.size * 2.4 * (0.85 + 0.15 * waver);
      ctx.globalAlpha = 0.5 * waver;
      ctx.drawImage(fire, fx - size / 2, fy - size * 0.62, size, size);
      ctx.globalAlpha = 0.45 * waver;
      ctx.drawImage(heart, fx - size / 5, fy - size * 0.36 - 3 * Math.sin(t * 12 + index), size / 2.5, size / 2);
    }
  }
  for (const lamps of scene.lamps ?? []) {
    const glow = blob(lamps.colour);
    for (const [index, [lx, ly]] of lamps.at.entries()) {
      const swell = 0.7 + 0.3 * Math.sin(t * (0.9 + fixed(index + lx) * 1.6) + index * 1.9);
      // One lamp in a few is on its way out, and stutters.
      const failing = fixed(index * 13 + ly) > 0.82 && Math.sin(t * 23 + index) > 0.55 && Math.sin(t * 1.3 + index) > 0.3;
      ctx.globalAlpha = failing ? 0.06 : 0.34 * swell;
      const size = lamps.size * 2 * (0.9 + 0.1 * swell);
      ctx.drawImage(glow, lx - size / 2, ly - size / 2, size, size);
    }
  }
  for (const [index, [bx, by]] of (scene.beacons ?? []).entries()) {
    if ((t * 0.8 + fixed(index) * 2) % 2 < 0.5) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(blob("255, 50, 40"), bx - 12, by - 12, 24, 24);
    }
  }
  if (scene.storm && flash > 0) {
    // A fork of lightning out of the eye of the storm, a new one each time it strikes.
    const [sx, sy] = scene.storm;
    const strike = Math.floor(flash * 1000) % 7;
    ctx.strokeStyle = `rgba(235, 215, 255, ${0.9 * Math.min(1, flash * 2)})`;
    ctx.lineWidth = 2;
    for (let fork = 0; fork < 2; fork++) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      let px = sx;
      for (let step = 1; step <= 9; step++) {
        px += (fixed(step * 3 + strike + fork * 20 + Math.floor(t / 4)) - 0.5) * 40 + (fork ? 12 : -8);
        ctx.lineTo(px, sy + step * (h0 - sy) * 0.11);
      }
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;

  // Birds, far off: two strokes that flap.
  if (scene.birds) {
    ctx.strokeStyle = "rgba(30, 30, 40, .7)";
    ctx.lineWidth = 2;
    for (let n = 0; n < scene.birds; n++) {
      const bx = ((fixed(n + 60) * w0 + t * (26 + n * 7)) % (w0 + 80)) - 40;
      const by = h0 * (0.1 + fixed(n + 70) * 0.2) + Math.sin(t * 0.7 + n) * 14;
      const flap = Math.sin(t * (7 + n)) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by - flap);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + 8, by - flap);
      ctx.stroke();
    }
  }
  ctx.restore();
}
