// The first page for Parlor Commando: the Go game played with the keyboard or a pad, drawn with the
// first of the art (art/cut.py: Zu, Bra, a grunt for the targets, the refinery), so the feel of
// running, jumping and shooting can be tried before there is a Zubra shell round it (step 5 of
// claude/run-and-gun-go.md).
//
// The game runs at 60 tics a second whatever the screen's rate: each frame plays as many tics as
// the time since the last one calls for, then draws.
//
// ?players=2 adds Bra, played by the bot. ?seed=n picks the seed. ?boxes draws boxes, not the art.
import atlasJson from "../../games/commando/art/out/atlas.json";
import atlasUrl from "../../games/commando/art/out/atlas.png?url";
import refineryUrl from "../../games/commando/art/out/refinery.png?url";
import wasm from "../../games/commando/commando.wasm?url";
import { AIM, D, DRAW, FLAG, H, INPUT, PHASE, POSE, TILE, loadCommando, type Commando } from "./sim.ts";
import { playerFrame, targetFrame, type Atlas } from "./sprites.ts";
import "./page.css";

const TIC = 1000 / 60;
const params = new URLSearchParams(location.search);
const players = params.get("players") === "2" ? 2 : 1;
const boxes = params.has("boxes");
const atlas = atlasJson as Atlas;

function picture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}
const [sheet, backdrop] = await Promise.all([picture(atlasUrl), picture(refineryUrl)]);

const root = document.getElementById("commando")!;
root.innerHTML = `
  <canvas width="480" height="270" aria-label="The game"></canvas>
  <p class="keys">Arrows or WASD to move and aim · Z or K to jump · X or J to shoot · Shift to stand and aim ·
  down and jump to drop through a walkway · R for a new level · <a href="?${boxes ? "" : "boxes&"}players=${players}">${boxes ? "the art" : "boxes"}</a> · <a href="?players=${players === 2 ? 1 : 2}">${players === 2 ? "play alone" : "add Bra (the computer)"}</a></p>`;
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

/** Draws a picture of the atlas standing at (x, y), turned to face left if need be. */
function sprite(name: string, x: number, y: number, flip = false, alpha = 1) {
  const f = atlas.frames[name];
  if (!f) return;
  ctx.globalAlpha = alpha;
  if (flip) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, f.x, f.y, f.w, f.h, -(x + (f.w - f.ax)), y - f.ay, f.w, f.h);
    ctx.restore();
  } else ctx.drawImage(sheet, f.x, f.y, f.w, f.h, x - f.ax, y - f.ay, f.w, f.h);
  ctx.globalAlpha = 1;
}

/** Draws a tile of the atlas with its top left at (x, y). */
function tilePicture(name: string, x: number, y: number) {
  const f = atlas.frames[name];
  if (f) ctx.drawImage(sheet, f.x, f.y, f.w, f.h, x, y, f.w, f.h);
}

function draw() {
  const { hud, rows } = game.frame();
  const cam = hud[H.CAM_X] ?? 0;
  const tic = hud[H.TIC] ?? 0;
  const { tile, levelW, levelH } = game.shape;

  if (boxes) {
    const sky = ctx.createLinearGradient(0, 0, 0, 270);
    sky.addColorStop(0, "#1b1626");
    sky.addColorStop(1, "#5a3a4a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 480, 270);
  } else {
    // The refinery, a quarter as fast as the level, every other copy turned round so they join.
    const back = Math.floor(cam / 4);
    for (let i = Math.floor(back / 480); i * 480 - back < 480; i++) {
      const x = i * 480 - back;
      if (i % 2) {
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(backdrop, -x - 480, 0);
        ctx.restore();
      } else ctx.drawImage(backdrop, x, 0);
    }
  }

  const tiles = game.tiles();
  for (let col = Math.floor(cam / tile); col <= Math.min(levelW - 1, Math.floor((cam + 480) / tile)); col++) {
    for (let row = 0; row < levelH; row++) {
      const t = tiles[row * levelW + col];
      const x = col * tile - cam;
      const y = row * tile;
      const open = tiles[(row - 1) * levelW + col] !== TILE.SOLID;
      if (t === TILE.SOLID) {
        if (boxes) {
          ctx.fillStyle = "#3c3a40";
          ctx.fillRect(x, y, tile, tile);
          if (open) {
            ctx.fillStyle = "#e0b020";
            ctx.fillRect(x, y, tile, 2);
          }
        } else {
          tilePicture("refinery.fill", x, y);
          if (open) tilePicture("refinery.top", x, y);
          else {
            // Below the surface, darker the deeper, so the ground sits in the dusk.
            ctx.fillStyle = `rgba(14, 10, 24, ${Math.min(0.7, 0.3 + 0.15 * (row - 13))})`;
            ctx.fillRect(x, y, tile, tile);
          }
        }
      } else if (t === TILE.WALKWAY) {
        if (boxes) {
          ctx.fillStyle = "#7d7f86";
          ctx.fillRect(x, y, tile, 4);
        } else tilePicture("refinery.walkway", x, y);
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
    const aim = row[D.AIM] ?? 0;
    if (kind === DRAW.TARGET) {
      // A target's flags are in the low bits of its pose.
      if (boxes) {
        ctx.fillStyle = pose & FLAG.BLINK ? "#ffffff" : "#b8322a";
        ctx.fillRect(x - 7, y - 30, 14, 30);
      } else sprite(targetFrame(atlas, pose, tic + (row[D.WHO] ?? 0) * 7), x, y, true);
    } else if (kind === DRAW.SHOT) {
      if (boxes) {
        ctx.fillStyle = "#ffe680";
        ctx.fillRect(x - 2, y - 2, 4, 4);
      } else {
        const f = atlas.frames["shot.plasma"];
        if (f) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate((-Math.PI / 4) * aim);
          ctx.drawImage(sheet, f.x, f.y, f.w, f.h, -f.w + 2, -f.h / 2, f.w, f.h);
          ctx.restore();
        }
      }
    } else if (kind === DRAW.PLAYER) {
      if (flags & FLAG.BLINK && Math.floor(performance.now() / 80) % 2) continue;
      const who = row[D.WHO] ?? 0;
      if (!boxes) {
        sprite(playerFrame(atlas, who, pose, flags, aim, row[D.FRAME] ?? 0), x, y, (flags & FLAG.FLIP_X) !== 0, pose === POSE.DEAD ? 0.4 : 1);
        continue;
      }
      const h = pose === POSE.PRONE ? 16 : pose === POSE.DEAD ? 8 : 32;
      ctx.fillStyle = pose === POSE.DEAD ? "#555" : PLAYER_COLOURS[who]!;
      ctx.fillRect(x - 6, y - h, 12, h);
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
