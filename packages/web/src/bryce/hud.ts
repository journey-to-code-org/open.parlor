// What's drawn over the scene: the scope (its reticle shows where the bullet will land at each
// distance, so you put the 300 mark on something 300 metres off), the rangefinder, the wind, the
// rounds, the food left, Bryce in his corner reacting, and the bullet cam's bars.
import { ATLAS, type Frame } from "./atlas";
import { actorBox, groundAt, type Game, type Mood } from "./game";
import type { View } from "./draw";

const MARKS: Record<string, number[]> = {
  stockroom: [5, 10, 15],
  porch: [10, 25, 50],
  yard: [10, 20, 30],
  holler: [100, 200, 300, 400, 500],
  bridge: [50, 100, 150, 200],
};

export function drawHud(ctx: CanvasRenderingContext2D, g: Game, v: View, opts: { scoped: boolean; mag: number; bryce: HTMLImageElement | null; props: HTMLImageElement | null; mood: Mood; touch: boolean; hint: string }) {
  const { w, h } = v;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const u = Math.min(w, h) / 100;
  const font = (px: number, weight = 800) => `${weight} ${Math.round(px)}px "Rockwell", "Roboto Slab", Georgia, serif`;
  const toScreen = (x: number, y: number) => ({ x: (x - v.cx) * v.scale + w / 2, y: (y - v.cy) * v.scale + h / 2 });

  if (g.cam) {
    const bar = h * 0.11 * Math.min(1, g.cam.age * 4);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, bar); ctx.fillRect(0, h - bar, w, bar);
    ctx.fillStyle = "#ffd35c"; ctx.font = font(u * 4); ctx.textAlign = "left";
    ctx.fillText(`BULLET CAM · ${Math.round(g.cam.d)} m`, u * 3, bar - u * 1.5);
    return;
  }

  if (opts.scoped) {
    const R = Math.min(w, h) * 0.46, cx = w / 2, cy = h / 2;
    // Black round the glass.
    ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(cx, cy, R, 0, Math.PI * 2, true); ctx.fill("evenodd");
    const ring = ctx.createRadialGradient(cx, cy, R * 0.82, cx, cy, R);
    ring.addColorStop(0, "rgba(0,0,0,0)"); ring.addColorStop(1, "rgba(0,0,0,0.85)");
    ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    // The reticle.
    ctx.strokeStyle = "rgba(10,10,10,0.9)"; ctx.lineWidth = Math.max(1.5, u * 0.25);
    ctx.beginPath();
    ctx.moveTo(cx - R, cy); ctx.lineTo(cx - R * 0.06, cy); ctx.moveTo(cx + R * 0.06, cy); ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy - R * 0.06); ctx.moveTo(cx, cy + R * 0.06); ctx.lineTo(cx, cy + R);
    ctx.stroke();
    ctx.lineWidth = Math.max(4, u * 0.9);
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx - R * 0.55, cy); ctx.moveTo(cx + R * 0.55, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy + R * 0.55); ctx.lineTo(cx, cy + R); ctx.stroke();
    ctx.fillStyle = "#d22"; ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, u * 0.3), 0, Math.PI * 2); ctx.fill();
    // Where the bullet lands at each distance, with the wind: put the mark on the target.
    ctx.font = font(u * 2.1, 700); ctx.textAlign = "left";
    let side = 1, lastY = -Infinity;
    for (const d of MARKS[g.level.id] ?? []) {
      const b = g.ballistics(d);
      const mx = cx + b.drift * v.scale, my = cy + b.drop * v.scale;
      if (Math.hypot(mx - cx, my - cy) > R * 0.92 || my - cy < 3) continue;
      // Close marks put their numbers on alternate sides.
      side = my - lastY < u * 2.6 ? -side : 1;
      lastY = my;
      ctx.strokeStyle = "rgba(200,30,20,0.95)"; ctx.lineWidth = Math.max(1.5, u * 0.3);
      ctx.beginPath(); ctx.moveTo(mx - u * 1.6, my); ctx.lineTo(mx + u * 1.6, my); ctx.stroke();
      ctx.fillStyle = "rgba(200,30,20,0.95)";
      ctx.textAlign = side > 0 ? "left" : "right";
      ctx.fillText(`${d}`, mx + side * u * 2, my + u * 0.7);
    }
    ctx.textAlign = "left";
    // The rangefinder: what's under the crosshair, or the ground there.
    let range = groundAt(g.level, g.aimed.y), what = "";
    for (const a of g.actors) {
      const box = actorBox(g.level, a, g.time);
      if (g.aimed.x > box.x && g.aimed.x < box.x + box.w && g.aimed.y > box.y && g.aimed.y < box.y + box.h + 30) { range = a.d; what = a.kind === "cat" || a.kind === "decoy" ? "friend" : ""; }
    }
    ctx.fillStyle = "rgba(255,80,60,0.95)"; ctx.font = font(u * 3);
    ctx.textAlign = "center";
    ctx.fillText(`${Math.round(range)} m${what ? " · don't shoot" : ""}`, cx, cy + R * 0.78);
    ctx.font = font(u * 2.2, 700);
    ctx.fillText(`×${opts.mag.toFixed(1)}`, cx + R * 0.6, cy + R * 0.66);
    // Breath.
    const bw = R * 0.6, bx = cx - bw / 2, by = cy + R * 0.86;
    ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(bx, by, bw, u * 0.9);
    ctx.fillStyle = g.gasp > 0 ? "#ff6b5a" : "#9fd8ff"; ctx.fillRect(bx, by, bw * g.breath, u * 0.9);
  } else {
    // Hip: a ring where the bullet might go.
    const s = toScreen(g.aimed.x, g.aimed.y);
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, 18 * v.scale, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(s.x, s.y, 18 * v.scale + 2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.fillRect(s.x - 1, s.y - 1, 3, 3);
  }

  // Score and combo, top left.
  ctx.textAlign = "left";
  ctx.font = font(u * 5);
  ctx.lineWidth = u * 0.8; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.fillStyle = "#ffd35c";
  ctx.strokeText(g.score.points.toLocaleString(), u * 3, u * 7); ctx.fillText(g.score.points.toLocaleString(), u * 3, u * 7);
  if (g.combo >= 2) { ctx.font = font(u * 2.6); ctx.fillStyle = "#fff"; ctx.strokeText(`×${g.combo} in a row`, u * 3, u * 11); ctx.fillText(`×${g.combo} in a row`, u * 3, u * 11); }

  // Food left, top right: plates of it.
  const food = ATLAS.props.anims[g.level.lunch === "pizza" ? "slice" : "spaghetti"][0] as Frame;
  // Smaller plates when the easy settings give Bryce more of them.
  const size = u * 5.5 * Math.min(1, 6 / g.food);
  for (let i = 0; i < g.food; i++) {
    const x = w - u * 3 - 56 * (w / Math.max(1, v.w)) - Math.min(70, u * 10) - (i + 1) * (size + u);
    ctx.globalAlpha = i < g.bites ? 1 : 0.22;
    drawFrame(ctx, opts.props, food, x, u * 2, size, size);
    ctx.globalAlpha = 1;
  }

  // Wind: its speed, and an arrow the way it blows.
  const wind = g.wind();
  ctx.save();
  // Below the pause button (52 page pixels down) however short the screen.
  const css = ctx.canvas.width / Math.max(1, ctx.canvas.clientWidth || ctx.canvas.width);
  const windY = Math.max(u * 13, 60 * css + u * 2.6);
  ctx.translate(w - u * 3, windY);
  ctx.font = font(u * 2.4, 700); ctx.textAlign = "right";
  const label = `wind ${Math.abs(wind).toFixed(1)} m/s`;
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.beginPath(); ctx.roundRect(-tw - u * 12, -u * 2.6, tw + u * 13.5, u * 4.4, u); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillText(label, 0, u * 0.8);
  const dir = Math.sign(wind) || 1, len = u * (1.5 + Math.min(1, Math.abs(wind) / 6) * 6);
  const ax = -tw - u * 6;
  ctx.strokeStyle = "#9fd8ff"; ctx.fillStyle = "#9fd8ff"; ctx.lineWidth = u * 0.5;
  ctx.beginPath(); ctx.moveTo(ax - (len / 2) * dir, 0); ctx.lineTo(ax + (len / 2) * dir, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ax + (len / 2 + u) * dir, 0); ctx.lineTo(ax + (len / 2 - u * 0.6) * dir, -u); ctx.lineTo(ax + (len / 2 - u * 0.6) * dir, u); ctx.closePath(); ctx.fill();
  ctx.restore();

  // Rounds, bottom right.
  for (let i = 0; i < g.diff.magazine; i++) {
    // On a phone the thumb buttons are down there, so the rounds go up under the wind.
    const x = w - u * 4 - i * u * (g.diff.magazine > 6 ? 2 : 2.6), y = opts.touch ? windY + u * 8 : h - u * 9;
    ctx.fillStyle = i < g.rounds && !g.reloading ? "#e9c46a" : "rgba(255,255,255,0.2)";
    ctx.beginPath(); ctx.roundRect(x - u * 0.8, y - u * 3, u * 1.6, u * 5, [u * 0.8, u * 0.8, u * 0.2, u * 0.2]); ctx.fill();
  }
  if (g.reloading) { ctx.fillStyle = "#fff"; ctx.font = font(u * 2.4, 700); ctx.textAlign = "right"; ctx.fillText("Reloading…", w - u * 3, opts.touch ? windY + u * 14.5 : h - u * 13); }

  // Bryce, bottom left.
  if (opts.bryce) {
    const frames = (ATLAS.bryce.anims as Record<string, readonly Frame[]>)[opts.mood] ?? ATLAS.bryce.anims.aim;
    const f = frames[0]!;
    const bh = u * (opts.touch ? 16 : 20), bw = (f[2] / f[3]) * bh;
    const x = u * 2, y = h - bh - u * (opts.touch ? 22 : 2);
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.beginPath(); ctx.roundRect(x - u, y - u, bw + u * 2, bh + u * 2, u * 1.5); ctx.fill();
    drawFrame(ctx, opts.bryce, f, x, y, bw, bh);
  }

  if (opts.hint) {
    ctx.font = font(u * 2.6, 700); ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    const tw = ctx.measureText(opts.hint).width + u * 4;
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2, h - u * (opts.touch ? 40 : 14), tw, u * 5, u); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(opts.hint, w / 2, h - u * (opts.touch ? 36.5 : 10.5));
  }
}

function drawFrame(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, f: Frame, x: number, y: number, w: number, h: number) {
  if (!img) return;
  ctx.drawImage(img, f[0], f[1], f[2], f[3], x, y, w, h);
}
