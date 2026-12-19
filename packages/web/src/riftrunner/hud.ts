// The display over the picture: the two sights ahead of the ship, boxes on what can be shot and
// locked, a height gauge beside the ship that shows where the next hole or beam is, the stage's
// progress or the boss's health, and the ship's shield, hull, missiles, roll and lives.
import { Vector3 } from "three";
import { MAX_Y, MIN_Y } from "./course";
import { LIVES, MAX_MISSILES, type Game } from "./game";

const CYAN = "#7cf2ff", RED = "#ff5a4a", GOLD = "#ffd24a", GREEN = "#7dff9a", DIM = "rgba(124,242,255,0.35)";
const FONT = "ui-monospace, Menlo, Consolas, monospace";
const at = new Vector3();

function bar(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, v: number, colour: string, label: string, s: number) {
  g.fillStyle = "rgba(0,10,20,0.5)";
  g.fillRect(x, y, w, h);
  g.fillStyle = colour;
  g.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.min(1, Math.max(0, v))), h - 2);
  g.strokeStyle = DIM;
  g.lineWidth = 1;
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.fillStyle = "#d8f6ff";
  g.font = `600 ${10 * s}px ${FONT}`;
  g.textBaseline = "bottom";
  g.textAlign = "left";
  g.fillText(label, x, y - 3 * s);
}

export function drawHud(g: CanvasRenderingContext2D, game: Game, w: number, h: number, s: number, thumbs: boolean) {
  g.clearRect(0, 0, w, h);
  // A dark edge round everything drawn, so it reads over snow and sand as well as space.
  g.shadowColor = "rgba(0,0,0,0.75)";
  g.shadowBlur = 3 * s;
  const P = (v: Vector3) => { const p = game.project(v); return { x: p.x * w, y: p.y * h, front: p.front }; };
  const flying = game.state === "flying" && game.respawnIn <= 0;
  g.lineJoin = "round";

  if (flying) {
    // The sights: where the guns' bolts will be 150 m and 400 m on.
    const p = game.pos;
    for (const [d, r, a] of [[150, 9, 0.85], [420, 6, 0.6]] as const) {
      const q = P(at.set(p.x, p.y, p.z - d));
      if (!q.front) continue;
      g.strokeStyle = `rgba(124,242,255,${a})`;
      g.lineWidth = 1.6 * s;
      const rr = r * s;
      g.beginPath();
      g.moveTo(q.x - rr * 1.8, q.y); g.lineTo(q.x - rr * 0.6, q.y);
      g.moveTo(q.x + rr * 0.6, q.y); g.lineTo(q.x + rr * 1.8, q.y);
      g.moveTo(q.x, q.y - rr * 1.8); g.lineTo(q.x, q.y - rr * 0.6);
      g.moveTo(q.x, q.y + rr * 0.6); g.lineTo(q.x, q.y + rr * 1.8);
      g.stroke();
      g.beginPath(); g.arc(q.x, q.y, rr, 0, Math.PI * 2); g.stroke();
    }

    // What can be shot: thin corners; what is locked: a red diamond that spins.
    for (const t of game.targets()) {
      const q = P(t.at);
      if (!q.front || q.x < -40 || q.x > w + 40 || q.y < -40 || q.y > h + 40) continue;
      const far = game.pos.distanceTo(t.at);
      const r = Math.max(9 * s, Math.min(40 * s, (t.r * 900 * s) / Math.max(60, far)));
      if (t.locked) {
        g.save();
        g.translate(q.x, q.y);
        g.rotate(game.time * 3);
        g.strokeStyle = RED;
        g.lineWidth = 2.2 * s;
        g.strokeRect(-r, -r, r * 2, r * 2);
        g.restore();
        g.fillStyle = RED;
        g.font = `700 ${9 * s}px ${FONT}`;
        g.textAlign = "center";
        g.textBaseline = "top";
        g.fillText("LOCK", q.x, q.y + r + 4 * s);
      } else {
        g.strokeStyle = "rgba(255,210,74,0.55)";
        g.lineWidth = 1.2 * s;
        const c = r * 0.45;
        g.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          g.moveTo(q.x + sx * r, q.y + sy * (r - c)); g.lineTo(q.x + sx * r, q.y + sy * r); g.lineTo(q.x + sx * (r - c), q.y + sy * r);
        }
        g.stroke();
      }
      if (t.hp < 1) {
        g.fillStyle = "rgba(0,0,0,0.5)";
        g.fillRect(q.x - r, q.y - r - 6 * s, r * 2, 3 * s);
        g.fillStyle = GOLD;
        g.fillRect(q.x - r, q.y - r - 6 * s, r * 2 * t.hp, 3 * s);
      }
    }

    // The height gauge, beside the ship: where it is, and where the next hole or beam is.
    const ship = P(game.pos);
    const gh = 120 * s, gx = Math.min(w - 40 * s, ship.x + 46 * s), gy = Math.max(30 * s, Math.min(h - gh - 30 * s, ship.y - gh / 2));
    const yAt = (y: number) => gy + gh - ((y - MIN_Y) / (MAX_Y - MIN_Y)) * gh;
    g.fillStyle = "rgba(0,12,22,0.4)";
    g.fillRect(gx, gy, 8 * s, gh);
    const ahead = game.ahead;
    if (ahead && ahead.kind === "gate") {
      const inside = game.pos.y > ahead.low + 3 && game.pos.y < ahead.high - 3;
      g.fillStyle = inside ? "rgba(125,255,154,0.75)" : "rgba(255,210,74,0.75)";
      g.fillRect(gx, yAt(Math.min(MAX_Y, ahead.high)), 8 * s, yAt(Math.max(MIN_Y, ahead.low)) - yAt(Math.min(MAX_Y, ahead.high)));
    } else if (ahead && ahead.kind === "laser") {
      g.fillStyle = RED;
      g.fillRect(gx - 3 * s, yAt(ahead.y) - 2 * s, 14 * s, 4 * s);
    }
    g.strokeStyle = DIM;
    g.strokeRect(gx + 0.5, gy + 0.5, 8 * s, gh);
    g.fillStyle = CYAN;
    const sy = yAt(game.pos.y);
    g.beginPath(); g.moveTo(gx - 2 * s, sy); g.lineTo(gx - 9 * s, sy - 5 * s); g.lineTo(gx - 9 * s, sy + 5 * s); g.closePath(); g.fill();

    // A foe missile coming.
    if (game.incoming < 3) {
      g.fillStyle = Math.floor(game.time * 6) % 2 ? RED : "#ffb0a0";
      g.font = `800 ${14 * s}px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("MISSILE — ROLL!", w / 2, h * 0.3);
    }
  }

  // Crew-mates: a name over each ship, in its paint.
  for (const t of game.wingTags()) {
    const q = P(at.copy(t.at).setY(t.at.y + 10));
    if (!q.front) continue;
    g.textAlign = "center";
    g.textBaseline = "bottom";
    g.font = `700 ${11 * s}px ${FONT}`;
    g.fillStyle = `#${t.colour.toString(16).padStart(6, "0")}`;
    g.fillText(t.name, q.x, q.y);
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.fillRect(q.x - 14 * s, q.y + 2 * s, 28 * s, 3 * s);
    g.fillStyle = t.hull < 0.3 ? RED : GREEN;
    g.fillRect(q.x - 14 * s, q.y + 2 * s, 28 * s * t.hull, 3 * s);
  }
  if (game.out && game.state === "flying") {
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `800 ${18 * s}px ${FONT}`;
    g.fillStyle = GOLD;
    g.fillText("Out of ships — your crew flies on", w / 2, h * 0.45);
  }

  // The top: score and combo on the left, the stage's progress or the boss's health in the middle.
  const top = 14 * s;
  g.textBaseline = "top";
  g.textAlign = "left";
  g.font = `800 ${20 * s}px ${FONT}`;
  g.fillStyle = "#fff3c4";
  g.fillText(String(game.score.points).padStart(7, "0"), 14 * s, top);
  if (game.crew) {
    g.font = `700 ${11 * s}px ${FONT}`;
    g.fillStyle = "#d8f6ff";
    g.fillText(`CREW ${game.crewPoints}`, 14 * s, top + 42 * s);
  }
  if (game.combo > 1) {
    g.font = `800 ${13 * s}px ${FONT}`;
    g.fillStyle = GOLD;
    g.fillText(`×${game.combo}`, 14 * s, top + 24 * s);
  }
  const mw = Math.min(w * 0.42, 340 * s), mx = (w - mw) / 2;
  const boss = game.bossHealth;
  if (boss !== null) {
    bar(g, mx, top + 12 * s, mw, 9 * s, boss, RED, game.stage.bossName.toUpperCase(), s);
  } else {
    g.fillStyle = "rgba(0,10,20,0.5)";
    g.fillRect(mx, top + 12 * s, mw, 5 * s);
    g.fillStyle = CYAN;
    g.fillRect(mx, top + 12 * s, mw * game.progress, 5 * s);
    g.fillStyle = RED;
    g.beginPath(); g.arc(mx + mw, top + 14.5 * s, 4 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#d8f6ff";
    g.font = `600 ${10 * s}px ${FONT}`;
    g.textBaseline = "bottom";
    g.textAlign = "left";
    g.fillText(game.stage.name.toUpperCase(), mx, top + 9 * s);
  }

  // The bottom left: shield, hull, missiles, roll, and the ships left.
  const bx = 16 * s, by = h - (thumbs ? 0.6 * h : 70 * s);
  bar(g, bx, by, 150 * s, 8 * s, game.shield / 100, CYAN, "SHIELD", s);
  bar(g, bx, by + 26 * s, 150 * s, 8 * s, game.hull / 100, game.hull < 30 ? RED : GREEN, "HULL", s);
  g.textBaseline = "top";
  g.font = `700 ${10 * s}px ${FONT}`;
  for (let i = 0; i < MAX_MISSILES; i++) {
    g.fillStyle = i < game.missiles ? (i < game.locks.length ? RED : GOLD) : "rgba(255,210,74,0.2)";
    g.fillRect(bx + 170 * s + i * 9 * s, by - 2 * s, 6 * s, 14 * s);
  }
  g.fillStyle = "#d8f6ff";
  g.textAlign = "left";
  g.fillText(game.locks.length ? `${game.locks.length} LOCKED` : "MSL", bx + 170 * s, by + 16 * s);
  g.fillStyle = game.rollCool <= 0 ? CYAN : "rgba(124,242,255,0.3)";
  g.fillText("ROLL", bx + 170 * s, by + 30 * s);
  if (game.spread > 0) { g.fillStyle = "#ff9a6a"; g.fillText(`SPREAD ${Math.ceil(game.spread)}`, bx + 215 * s, by + 30 * s); }
  for (let i = 0; i < LIVES; i++) {
    g.fillStyle = i < game.lives ? CYAN : "rgba(124,242,255,0.18)";
    const x = w - 30 * s - i * 20 * s, y = top + 50 * s;
    g.beginPath(); g.moveTo(x, y - 7 * s); g.lineTo(x + 7 * s, y + 6 * s); g.lineTo(x - 7 * s, y + 6 * s); g.closePath(); g.fill();
  }

  // What is being said.
  g.textAlign = "center";
  g.textBaseline = "middle";
  game.messages.forEach((m, i) => {
    g.font = `800 ${(i === game.messages.length - 1 ? 20 : 15) * s}px ${FONT}`;
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillText(m.text, w / 2 + 2 * s, h * 0.2 + i * 26 * s + 2 * s);
    g.fillStyle = i === game.messages.length - 1 ? GOLD : "#d8f6ff";
    g.fillText(m.text, w / 2, h * 0.2 + i * 26 * s);
  });
  if (game.respawnIn > 0 && game.state === "flying") {
    g.font = `800 ${24 * s}px ${FONT}`;
    g.fillStyle = GOLD;
    g.fillText(`Back in ${Math.ceil(game.respawnIn)}`, w / 2, h * 0.45);
  }
}
