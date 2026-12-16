// The first page for Parlor Commando: the Go game played with the keyboard or a pad, drawn as boxes,
// so the feel of running, jumping and shooting can be tried before there is art (step 2 of
// claude/run-and-gun-go.md) or a Zubra shell round it (step 5).
//
// The game runs at 60 tics a second whatever the screen's rate: each frame plays as many tics as
// the time since the last one calls for, then draws.
//
// ?players=2 adds Bra, played by the bot. ?seed=n picks the seed.
import wasm from "../../games/commando/commando.wasm?url";
import { AIM, D, DRAW, FLAG, H, INPUT, PHASE, POSE, TILE, loadCommando, type Commando } from "./sim.ts";
import "./page.css";

const TIC = 1000 / 60;
const params = new URLSearchParams(location.search);
const players = params.get("players") === "2" ? 2 : 1;

const root = document.getElementById("commando")!;
root.innerHTML = `
  <canvas width="480" height="270" aria-label="The game"></canvas>
  <p class="keys">Arrows or WASD to move and aim · Z or K to jump · X or J to shoot · Shift to stand and aim ·
  down and jump to drop through a walkway · R for a new level · <a href="?players=${players === 2 ? 1 : 2}">${players === 2 ? "play alone" : "add Bra (the computer)"}</a></p>`;
const canvas = root.querySelector("canvas")!;
const ctx = canvas.getContext("2d")!;
ctx.imageSmoothingEnabled = false;

// The canvas is scaled to the window in whole pixels, so the boxes stay sharp.
function fit() {
  const scale = Math.max(1, Math.floor(Math.min(innerWidth / 480, (innerHeight - 48) / 270) * devicePixelRatio) / devicePixelRatio);
  canvas.style.width = `${480 * scale}px`;
  canvas.style.height = `${270 * scale}px`;
}
addEventListener("resize", fit);
fit();

const KEYS: Record<string, number> = {
  ArrowLeft: INPUT.LEFT, KeyA: INPUT.LEFT,
  ArrowRight: INPUT.RIGHT, KeyD: INPUT.RIGHT,
  ArrowUp: INPUT.UP, KeyW: INPUT.UP,
  ArrowDown: INPUT.DOWN, KeyS: INPUT.DOWN,
  KeyZ: INPUT.JUMP, KeyK: INPUT.JUMP, Space: INPUT.JUMP,
  KeyX: INPUT.FIRE, KeyJ: INPUT.FIRE,
  ShiftLeft: INPUT.HOLD, ShiftRight: INPUT.HOLD,
};
let keys = 0;
addEventListener("keydown", (e) => {
  if (e.code === "KeyR") return void restart(Math.floor(Math.random() * 2 ** 31));
  const bit = KEYS[e.code];
  if (bit) {
    keys |= bit;
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => {
  keys &= ~(KEYS[e.code] ?? 0);
});
addEventListener("blur", () => (keys = 0));

/** The first pad's buttons and stick, as an input byte: the standard mapping's A jumps, X or B shoots. */
function pad(): number {
  const p = navigator.getGamepads?.().find((g) => g);
  if (!p) return 0;
  const b = (i: number) => p.buttons[i]?.pressed ?? false;
  const [x = 0, y = 0] = p.axes;
  let bits = 0;
  if (x < -0.4 || b(14)) bits |= INPUT.LEFT;
  if (x > 0.4 || b(15)) bits |= INPUT.RIGHT;
  if (y < -0.4 || b(12)) bits |= INPUT.UP;
  if (y > 0.4 || b(13)) bits |= INPUT.DOWN;
  if (b(0)) bits |= INPUT.JUMP;
  if (b(2) || b(1)) bits |= INPUT.FIRE;
  if (b(4) || b(5)) bits |= INPUT.HOLD;
  return bits;
}

const game: Commando = await loadCommando(await (await fetch(wasm)).arrayBuffer());
let seed = Number(params.get("seed") ?? Math.floor(Math.random() * 2 ** 31));
function restart(next: number) {
  seed = next;
  game.start(seed, players);
  last = performance.now();
}
let last = performance.now();
restart(seed);

function frame(now: number) {
  let tics = Math.min(Math.floor((now - last) / TIC), 6);
  last = tics === 6 ? now : last + tics * TIC;
  while (tics-- > 0) game.step(keys | pad(), players === 2 ? game.bot(1) : 0);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const PLAYER_COLOURS = ["#2fb3a6", "#d9a21b"];

function draw() {
  const { hud, rows } = game.frame();
  const cam = hud[H.CAM_X] ?? 0;
  const { tile, levelW, levelH } = game.shape;

  const sky = ctx.createLinearGradient(0, 0, 0, 270);
  sky.addColorStop(0, "#1b1626");
  sky.addColorStop(1, "#5a3a4a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 480, 270);

  const tiles = game.tiles();
  for (let col = Math.floor(cam / tile); col <= Math.min(levelW - 1, Math.floor((cam + 480) / tile)); col++) {
    for (let row = 0; row < levelH; row++) {
      const t = tiles[row * levelW + col];
      const x = col * tile - cam;
      const y = row * tile;
      if (t === TILE.SOLID) {
        ctx.fillStyle = "#3c3a40";
        ctx.fillRect(x, y, tile, tile);
        if (tiles[(row - 1) * levelW + col] !== TILE.SOLID) {
          ctx.fillStyle = "#e0b020";
          ctx.fillRect(x, y, tile, 2);
        }
      } else if (t === TILE.WALKWAY) {
        ctx.fillStyle = "#7d7f86";
        ctx.fillRect(x, y, tile, 4);
        ctx.fillStyle = "#4a4c52";
        ctx.fillRect(x + 2, y + 4, 2, 6);
      }
    }
  }

  for (let r = 0; r < (hud[H.DRAWS] ?? 0); r++) {
    const row = rows.subarray(r * D.COUNT, (r + 1) * D.COUNT);
    const kind = row[D.KIND];
    const x = (row[D.X] ?? 0) - cam;
    const y = row[D.Y] ?? 0;
    const pose = (row[D.POSE] ?? 0) & 255;
    const flags = (row[D.POSE] ?? 0) >> 8;
    if (kind === DRAW.TARGET) {
      ctx.fillStyle = pose & FLAG.BLINK ? "#ffffff" : "#b8322a";
      ctx.fillRect(x - 7, y - 30, 14, 30);
      ctx.fillStyle = "#f2d3c9";
      ctx.fillRect(x - 4, y - 24, 8, 8);
    } else if (kind === DRAW.SHOT) {
      ctx.fillStyle = "#ffe680";
      ctx.fillRect(x - 2, y - 2, 4, 4);
    } else if (kind === DRAW.PLAYER) {
      if (flags & FLAG.BLINK && Math.floor(performance.now() / 80) % 2) continue;
      const colour = PLAYER_COLOURS[row[D.WHO] ?? 0]!;
      const h = pose === POSE.PRONE ? 16 : pose === POSE.DEAD ? 8 : 32;
      ctx.fillStyle = pose === POSE.DEAD ? "#555" : colour;
      ctx.fillRect(x - 6, y - h, 12, h);
      // The headband, and a line for the aim.
      ctx.fillStyle = "#c22";
      if (pose !== POSE.DEAD) ctx.fillRect(x - 6, y - h + 3, 12, 2);
      const aim = row[D.AIM] ?? 0;
      const [dx, dy] = AIM_LINE[aim] ?? [1, 0];
      const from = pose === POSE.PRONE ? y - 6 : y - 21;
      ctx.strokeStyle = "#ddd";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, from);
      ctx.lineTo(x + dx * 12, from + dy * 12);
      ctx.stroke();
    }
  }

  ctx.fillStyle = "#fff";
  ctx.font = "10px monospace";
  ctx.fillText(`1P ZU  ${"♥".repeat(Math.max(0, hud[H.LIVES0] ?? 0))}  ${String(hud[H.SCORE0]).padStart(6, "0")}`, 8, 14);
  if (players === 2) ctx.fillText(`2P BRA ${"♥".repeat(Math.max(0, hud[H.LIVES1] ?? 0))}  ${String(hud[H.SCORE1]).padStart(6, "0")}`, 340, 14);
  ctx.fillText(`seed ${seed}`, 8, 262);
  const phase = hud[H.PHASE];
  if (phase !== PHASE.PLAYING) {
    ctx.fillStyle = "rgba(0,0,0,.6)";
    ctx.fillRect(0, 110, 480, 50);
    ctx.fillStyle = "#fff";
    ctx.font = "16px monospace";
    ctx.textAlign = "center";
    ctx.fillText(phase === PHASE.CLEARED ? "LEVEL CLEARED · R FOR ANOTHER" : "GAME OVER · R TO TRY AGAIN", 240, 140);
    ctx.textAlign = "start";
  }
}

const D45 = Math.SQRT1_2;
const AIM_LINE: Record<number, [number, number]> = {
  [AIM.E]: [1, 0], [AIM.NE]: [D45, -D45], [AIM.N]: [0, -1], [AIM.NW]: [-D45, -D45],
  [AIM.W]: [-1, 0], [AIM.SW]: [-D45, D45], [AIM.S]: [0, 1], [AIM.SE]: [D45, D45],
};
