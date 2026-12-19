// The heads-up display, drawn over the 3-D picture on a flat canvas of its own: the sight, boxes
// round what can be shot, the radar, shield, hull, guns' heat, boost, missiles and the warnings.
import { Vector3 } from "three";
import type { Game } from "./game";

const CYAN = "#7cf2ff", RED = "#ff5a4a", GOLD = "#ffd24a", GREEN = "#7dff9a", DIM = "rgba(124,242,255,0.35)";

function bar(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, v: number, colour: string, label: string, s: number) {
  g.fillStyle = "rgba(0,10,20,0.45)";
  g.fillRect(x, y, w, h);
  g.fillStyle = colour;
  g.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.min(1, v)), h - 2);
  g.strokeStyle = DIM;
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.fillStyle = "#d8f6ff";
  g.font = `600 ${11 * s}px ui-monospace, Menlo, Consolas, monospace`;
  g.textBaseline = "bottom";
  g.fillText(label, x, y - 3 * s);
}

export function drawHud(g: CanvasRenderingContext2D, game: Game, w: number, h: number, s: number, aim: { x: number; y: number } | null, thumbs = false) {
  g.clearRect(0, 0, w, h);
  if (game.state === "dead") return;
  g.lineWidth = 1.5 * s;
  g.font = `600 ${12 * s}px ui-monospace, Menlo, Consolas, monospace`;
  g.textBaseline = "middle";
  g.textAlign = "center";

  // The sight: where the guns meet, ahead of the nose.
  const sightAt = game.pos.clone().addScaledVector(game.forward(), 500);
  const sight = game.project(sightAt);
  if (sight.front) {
    const x = sight.x * w, y = sight.y * h, r = 14 * s;
    g.strokeStyle = game.overheated ? RED : CYAN;
    g.beginPath();
    for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) { g.moveTo(x + a * r * 0.45, y + b * r * 0.45); g.lineTo(x + a * r * 1.3, y + b * r * 1.3); }
    g.stroke();
    g.beginPath();
    g.arc(x, y, 2 * s, 0, Math.PI * 2);
    g.fillStyle = g.strokeStyle;
    g.fill();
    // Closer, a second smaller ring, so it's clear which way the nose points.
    const near = game.project(game.pos.clone().addScaledVector(game.forward(), 120));
    if (near.front) { g.beginPath(); g.arc(near.x * w, near.y * h, 6 * s, 0, Math.PI * 2); g.strokeStyle = DIM; g.stroke(); }
  }
  if (aim) {
    g.strokeStyle = "rgba(255,255,255,0.4)";
    g.beginPath();
    g.arc(((aim.x + 1) / 2) * w, ((aim.y + 1) / 2) * h, 9 * s, 0, Math.PI * 2);
    g.stroke();
  }

  // What can be shot: red boxes for guns and ships, gold diamonds for targets; arrows at the edge for what's behind.
  const fwd = game.forward();
  for (const t of game.hudTargets()) {
    const important = t.kind === "objective" || t.kind === "core";
    if (!important && t.dist > 2200) continue;
    const p = game.project(t.pos);
    const colour = important ? GOLD : RED;
    const on = p.front && p.x > 0.02 && p.x < 0.98 && p.y > 0.04 && p.y < 0.96;
    if (on) {
      const x = p.x * w, y = p.y * h, r = Math.max(9, Math.min(40, 5000 / Math.max(60, t.dist))) * s;
      g.strokeStyle = colour;
      g.beginPath();
      if (important) { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
      else {
        const c = r * 0.4;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { g.moveTo(x + sx * r, y + sy * (r - c)); g.lineTo(x + sx * r, y + sy * r); g.lineTo(x + sx * (r - c), y + sy * r); }
      }
      g.stroke();
      if (t.locked > 0) {
        g.strokeStyle = t.locked >= 1 ? GREEN : "rgba(125,255,154,0.6)";
        g.lineWidth = 2.5 * s;
        const lr = r + 6 * s + (1 - Math.min(1, t.locked)) * 30 * s;
        g.beginPath();
        g.arc(x, y, lr, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 1.5 * s;
        if (t.locked >= 1) { g.fillStyle = GREEN; g.fillText("LOCK", x, y - lr - 9 * s); }
      }
      if (important || t.dist < 700) {
        g.fillStyle = colour;
        g.fillText(`${Math.round(t.dist)}`, x, y + r + 10 * s);
        if (t.hp < 1) { g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(x - 16 * s, y + r + 18 * s, 32 * s, 3 * s); g.fillStyle = colour; g.fillRect(x - 16 * s, y + r + 18 * s, 32 * s * t.hp, 3 * s); }
      }
    } else if (important) {
      // An arrow at the edge, pointing the way.
      const to = t.pos.clone().sub(game.pos).normalize();
      const cam = game.camera;
      const right = new Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      const a = Math.atan2(-to.dot(up), to.dot(right));
      const cx = w / 2 + Math.cos(a) * w * 0.42, cy = h / 2 + Math.sin(a) * h * 0.4;
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.fillStyle = GOLD;
      g.beginPath();
      g.moveTo(12 * s, 0); g.lineTo(-6 * s, -8 * s); g.lineTo(-6 * s, 8 * s);
      g.closePath();
      g.fill();
      g.restore();
    }
    void fwd;
  }
  // The gate, once open.
  const gate = game.gatePos();
  if (gate) {
    const p = game.project(gate);
    if (p.front) {
      const x = p.x * w, y = p.y * h;
      g.strokeStyle = GREEN;
      g.beginPath();
      g.arc(x, y, 18 * s + Math.sin(game.time * 6) * 3 * s, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = GREEN;
      g.fillText(`EXIT ${Math.round(gate.distanceTo(game.pos))}`, x, y + 30 * s);
    }
  }
  // Missiles coming.
  for (const r of game.rocketsIn()) {
    const p = game.project(r);
    if (p.front) { g.strokeStyle = RED; g.beginPath(); g.arc(p.x * w, p.y * h, 7 * s, 0, Math.PI * 2); g.stroke(); }
  }

  // The radar, bottom left: the ship in the middle, facing up.
  const R = Math.min(70 * s, w * 0.13), rx = R + 16 * s, ry = h - R - 16 * s, range = 2200;
  g.fillStyle = "rgba(0,14,24,0.5)";
  g.beginPath(); g.arc(rx, ry, R, 0, Math.PI * 2); g.fill();
  g.strokeStyle = DIM;
  g.beginPath(); g.arc(rx, ry, R, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(rx, ry, R * 0.5, 0, Math.PI * 2); g.stroke();
  const heading = Math.atan2(fwd.x, -fwd.z);
  const dot = (at: Vector3, colour: string, size: number, clamp: boolean) => {
    const dx = at.x - game.pos.x, dz = at.z - game.pos.z;
    let d = Math.hypot(dx, dz) / range;
    if (d > 1 && !clamp) return;
    d = Math.min(0.96, d);
    const a = Math.atan2(dx, -dz) - heading;
    const x = rx + Math.sin(a) * d * R, y = ry - Math.cos(a) * d * R;
    g.fillStyle = colour;
    g.fillRect(x - size / 2, y - size / 2, size, size);
    // Above or below, for space.
    if (game.mission.biome === "space") {
      const dy = (at.y - game.pos.y) / range;
      g.fillRect(x - 0.5, y, 1, -dy * R * 0.5);
    }
  };
  for (const t of game.hudTargets()) dot(t.pos, t.kind === "objective" || t.kind === "core" ? GOLD : RED, (t.kind === "objective" ? 6 : 4) * s, t.kind === "objective" || t.kind === "core");
  if (gate) dot(gate, GREEN, 7 * s, true);
  g.fillStyle = CYAN;
  g.beginPath(); g.moveTo(rx, ry - 6 * s); g.lineTo(rx + 4 * s, ry + 4 * s); g.lineTo(rx - 4 * s, ry + 4 * s); g.closePath(); g.fill();

  // Bars, bottom right.
  // With thumbs on the screen, the bars go up out of their way, under the corner buttons.
  const bw = Math.min(180 * s, w * 0.3), bx = w - bw - 16 * s;
  let by = thumbs ? 66 * s + 4 * 30 * s + 18 * s : h - 18 * s;
  const rows: [number, string, string][] = [
    [game.fuel / 100, "#ffb46a", `BOOST`],
    [game.heat / 100, game.overheated ? RED : "#ff8a4a", game.overheated ? "GUNS HOT" : "GUN HEAT"],
    [game.hull / 100, game.hull < 30 ? RED : "#ff7a9a", `HULL ${Math.round(game.hull)}`],
    [game.shield / 100, "#5ab4ff", `SHIELD ${Math.round(game.shield)}`],
  ];
  for (const [v, colour, label] of rows) {
    by -= 10 * s;
    bar(g, bx, by, bw, 9 * s, v, colour, label, s);
    by -= 20 * s;
  }
  g.textAlign = "right";
  g.textBaseline = "alphabetic";
  g.fillStyle = "#d8f6ff";
  g.font = `600 ${14 * s}px ui-monospace, Menlo, Consolas, monospace`;
  const lines = [`MSL ${game.missiles}${game.spread > 0 ? "  SPREAD " + Math.ceil(game.spread) : ""}`, `${Math.round(game.speed * 3.6)} km/h`];
  const above = game.heightAbove();
  if (Number.isFinite(above)) lines.push(`ALT ${Math.round(above)}`);
  // Under the bars when they're at the top; over them at the bottom.
  lines.forEach((text, i) => g.fillText(text, w - 16 * s, thumbs ? 66 * s + 4 * 30 * s + 40 * s + i * 20 * s : by - 4 * s - i * 20 * s));

  // Top: what's left to do, and the score.
  g.textAlign = "left";
  g.textBaseline = "top";
  g.font = `600 ${13 * s}px ui-monospace, Menlo, Consolas, monospace`;
  g.fillStyle = GOLD;
  const m = game.mission;
  const left = game.coreOpen ? "Destroy the reactor core" : game.gateOpen ? "Fly through the exit" : `${m.objective.what}: ${m.objective.count - game.objectivesLeft} / ${m.objective.count}`;
  g.fillText(left.toUpperCase(), 16 * s, 16 * s);
  g.fillStyle = "#d8f6ff";
  g.fillText(`SCORE ${game.score.points}`, 16 * s, 34 * s);
  const t = Math.floor(game.score.time);
  g.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`, 16 * s, 52 * s);

  // Messages and warnings, in the middle.
  g.textAlign = "center";
  g.font = `700 ${18 * s}px ui-monospace, Menlo, Consolas, monospace`;
  let my = h * 0.22;
  for (const msg of game.messages.slice(-3)) {
    g.fillStyle = "rgba(0,0,0,0.45)";
    const tw = g.measureText(msg.text).width;
    g.fillRect(w / 2 - tw / 2 - 10 * s, my - 4 * s, tw + 20 * s, 28 * s);
    g.fillStyle = "#e8fbff";
    g.fillText(msg.text, w / 2, my);
    my += 32 * s;
  }
  const blink = Math.floor(game.time * 4) % 2 === 0;
  const warn = game.incoming < 0.2 ? "MISSILE" : game.low ? "PULL UP" : game.burning > 0 ? "STORM" : game.outside > 0 ? "TURN BACK" : game.hull < 25 ? "HULL CRITICAL" : "";
  if (warn && blink) {
    g.font = `800 ${22 * s}px ui-monospace, Menlo, Consolas, monospace`;
    g.fillStyle = RED;
    g.fillText(warn, w / 2, h * 0.64);
  }
}
