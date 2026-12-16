// Parlor Commando's page: the Go game (games/commando) played with the keyboard or a pad, and drawn
// from the atlas art/cut.py makes. The game decides everything; this file only asks it what to draw
// and adds what is for show: the backdrop, the things standing about, sparks and explosions, the bar
// along the top, and the sounds.
//
// The game runs at 60 tics a second whatever the screen's rate: each frame plays as many tics as
// the time since the last one calls for, then draws.
//
// ?seed=n picks the seed; ?stage=n starts at a later stage; ?players=2 goes straight into a game
// with Bra (the computer, or whoever holds a second pad); ?demo has the computer play Zu too;
// ?boxes draws the players' boxes over the art.
import atlasJson from "../../games/commando/art/out/atlas.json";
import atlasUrl from "../../games/commando/art/out/atlas.png?url";
import castleUrl from "../../games/commando/art/out/castle.png?url";
import damUrl from "../../games/commando/art/out/dam.png?url";
import garageUrl from "../../games/commando/art/out/garage.png?url";
import labUrl from "../../games/commando/art/out/lab.png?url";
import refineryUrl from "../../games/commando/art/out/refinery.png?url";
import siegeUrl from "../../games/commando/art/out/siege.png?url";
import timberUrl from "../../games/commando/art/out/timber.png?url";
import titleUrl from "../../games/commando/art/out/title.png?url";
import valleyUrl from "../../games/commando/art/out/valley.png?url";
import warehouseUrl from "../../games/commando/art/out/warehouse.png?url";
import wasm from "../../games/commando/commando.wasm?url";
import { D, DRAW, EVENT, FLAG, H, INPUT, PHASE, POSE, THING, TILE, loadCommando, type Commando, type GameEvent } from "./sim.ts";
import { play, toggleMute, wake } from "./sound.ts";
import { BIG_BOOM, BOOM, LOOKS, playerFrame, thingFrame, wreck, type Atlas } from "./sprites.ts";
import "./page.css";

const W = 480;
const HGT = 270;
const TIC = 1000 / 60;
const params = new URLSearchParams(location.search);
const boxes = params.has("boxes");
const demo = params.has("demo");
const atlas = atlasJson as Atlas;

const root = document.getElementById("commando")!;
root.innerHTML = `
  <canvas width="${W}" height="${HGT}" aria-label="The game"></canvas>
  <p class="keys">Arrows or WASD to move and aim · Z or K to jump · X or J to shoot · Shift to stand and aim ·
  down and jump to drop through a walkway · P to pause · M to mute · Esc for the title</p>`;
const canvas = root.querySelector("canvas")!;
const ctx = canvas.getContext("2d")!;
ctx.imageSmoothingEnabled = false;

// The canvas is scaled to the window in whole pixels, so the art stays sharp.
function fit() {
  const scale = Math.max(1, Math.floor(Math.min(innerWidth / W, (innerHeight - 48) / HGT) * devicePixelRatio) / devicePixelRatio);
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${HGT * scale}px`;
}
addEventListener("resize", fit);
fit();

function picture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}

/** A copy of the atlas with every picture washed in a colour: white for a hit, red for armour. */
function washed(source: HTMLImageElement, colour: string): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  const c = copy.getContext("2d")!;
  c.drawImage(source, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = colour;
  c.fillRect(0, 0, copy.width, copy.height);
  return copy;
}

// The nine places a run goes through, a stage each, and round again, in the game's order
// (sim/places.go). Four still wear the refinery's tiles, washed in a colour of their own.
const PLACES = [
  { name: "THE REFINERY", url: refineryUrl, wash: "" },
  { name: "THE LAB", url: labUrl, wash: "rgba(40, 110, 50, .3)" },
  { name: "THE FLOODED WAREHOUSE", url: warehouseUrl, wash: "rgba(20, 50, 70, .38)" },
  { name: "THE PARTS WAREHOUSE", url: garageUrl, wash: "" },
  { name: "THE DROWNED VALLEY", url: valleyUrl, wash: "rgba(70, 80, 50, .25)" },
  { name: "THE DAM", url: damUrl, wash: "rgba(40, 40, 50, .3)" },
  { name: "THE TIMBER TOWN", url: timberUrl, wash: "" },
  { name: "THE CASTLE", url: castleUrl, wash: "" },
  { name: "THE SIEGE", url: siegeUrl, wash: "" },
];
const [sheet, title, ...backdrops] = await Promise.all([picture(atlasUrl), picture(titleUrl), ...PLACES.map((place) => picture(place.url))]);
const hitSheet = washed(sheet!, "rgba(255, 255, 255, .85)");
const toughSheet = washed(sheet!, "rgba(190, 30, 30, .26)");
const game: Commando = await loadCommando(await (await fetch(wasm)).arrayBuffer());

// ---- keys and pads ----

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
  wake();
  if (e.repeat) return;
  if (mode === "title") {
    if (e.code === "Enter" || e.code === "Space" || e.code === "Digit1") begin(1);
    else if (e.code === "Digit2") begin(2);
    return;
  }
  if (e.code === "Escape") return void (mode = "title");
  if (e.code === "KeyP") return void (paused = !paused);
  if (e.code === "KeyM") return void toggleMute();
  if (e.code === "Enter" && over) return void begin(players);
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

/** A pad's buttons and stick, as an input byte: the standard mapping's A jumps, X or B shoots. */
function pad(which: number): number {
  const p = navigator.getGamepads?.().filter((g) => g)[which];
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
const pads = () => navigator.getGamepads?.().filter((g) => g).length ?? 0;

// ---- a game ----

let mode: "title" | "play" = "title";
let players = 1;
let seed = 0;
let paused = false;
let over = false;
/** Tics played of this game, for timing what is only for show. */
let clock = 0;
let last = performance.now();

/** Something only for show: frames of the atlas played once at a place in the level. */
interface Show {
  frames: string[];
  x: number;
  y: number;
  born: number;
  rate: number;
  feet: boolean;
  flip: boolean;
  turn: number;
}
let shows: Show[] = [];
let banner = { text: "", until: 0 };
let shake = 0;
const aims = [0, 0];

function begin(count: number) {
  players = count;
  seed = Number(params.get("seed") ?? Math.floor(Math.random() * 2 ** 31));
  shows = [];
  clock = 0;
  over = false;
  paused = false;
  keys = 0;
  mode = "play";
  game.start(seed, players, Number(params.get("stage") ?? 1));
  for (const event of game.events()) happened(event);
  last = performance.now();
}

function show(frames: string[], x: number, y: number, rate: number, more: Partial<Show> = {}) {
  shows.push({ frames, x, y, born: clock, rate, feet: false, flip: false, turn: 0, ...more });
}

/** Half the height of the things that leave a wreck standing on the ground. */
const HALF: Record<number, number> = { [THING.GRUNT]: 17, [THING.HOUND]: 7, [THING.BOSS]: 34, [THING.BRUTE]: 18, [THING.THROWER]: 17, [THING.TORCHER]: 18 };
/** The place the game is in, kept from the last frame drawn, for what happens between frames. */
let placeNow = 0;

/** What the page does about something that happened in the game: a sound, and something to see. */
function happened(event: GameEvent) {
  play(event);
  const { x, y } = event;
  switch (event.kind) {
    case EVENT.SHOT:
      show([event.b >= 3 ? "flash.1" : "flash.0"], x, y, 3, { turn: (-Math.PI / 4) * (aims[event.a] ?? 0) + Math.PI });
      break;
    case EVENT.FOE_SHOT:
      if (event.b === 0) show(["spark.0"], x, y, 3);
      break;
    case EVENT.SPARK:
      // Something thrown going off where it lands, or a shot ending on a wall.
      if (event.a === 1 && event.b === 1) show(BOOM, x, y - 6, 5);
      else show(["spark.1", "spark.0"], x, y, 3);
      break;
    case EVENT.SWING:
      show(["spark.2"], x, y, 5);
      break;
    case EVENT.HIT:
      show(["spark.0"], x, y, 4);
      break;
    case EVENT.DESTROYED: {
      const kind = event.a & 255;
      const left = wreck(placeNow, kind, event.a >> 8);
      show(left.frames, x, y + (left.feet ? (HALF[kind] ?? 0) : 0), left.rate, { feet: left.feet, flip: !left.left });
      if (kind === THING.TURRET) shake = 8;
      if (kind === THING.BOSS) {
        // It goes up all over, for as long as it takes to fall apart.
        for (let n = 0; n < 14; n++) shows.push({ frames: n % 3 ? BOOM : BIG_BOOM, x: x + ((n * 37) % 60) - 30, y: y + ((n * 53) % 64) - 32, born: clock + n * 10, rate: 5, feet: false, flip: false, turn: 0 });
        shake = 150;
      }
      break;
    }
    case EVENT.BOOM:
      show(BIG_BOOM, x, y, 5);
      shake = 12;
      break;
    case EVENT.DIED:
      show(BOOM, x, y, 6);
      shake = 10;
      break;
    case EVENT.HURT:
      show(["spark.2", "spark.0"], x, y, 4);
      shake = 5;
      break;
    case EVENT.PICKUP:
      show(["spark.1", "spark.2"], x, y, 5);
      break;
    case EVENT.STAGE:
      banner = { text: `STAGE ${event.a} · ${PLACES[(event.a - 1) % PLACES.length]!.name}`, until: clock + 150 };
      shows = [];
      break;
    case EVENT.BOSS:
      banner = { text: "WARNING", until: clock + 110 };
      break;
    case EVENT.OVER:
      over = true;
      break;
  }
}

function frame(now: number) {
  if (mode === "title") {
    drawTitle(now);
    last = now;
    if (pad(0) & INPUT.JUMP) begin(1);
  } else {
    let tics = Math.min(Math.floor((now - last) / TIC), 6);
    last = tics === 6 ? now : last + tics * TIC;
    while (tics-- > 0 && !paused) {
      // Bra is whoever holds a second pad, or the computer.
      game.step(demo ? game.bot(0) : keys | pad(0), players === 2 ? (pads() > 1 ? pad(1) : game.bot(1)) : 0);
      clock++;
      if (shake > 0) shake--;
      for (const event of game.events()) happened(event);
    }
    draw();
    if (over && pad(0) & INPUT.JUMP) begin(players);
  }
  requestAnimationFrame(frame);
}

// ---- drawing ----

type Sheet = HTMLImageElement | HTMLCanvasElement;

/** Draws a picture of the atlas with its anchor at (x, y), turned to face the other way if need be. */
function sprite(name: string, x: number, y: number, flip = false, from: Sheet = sheet!) {
  const f = atlas.frames[name];
  if (!f) return;
  if (flip) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(from, f.x, f.y, f.w, f.h, -(x + (f.w - f.ax)), y - f.ay, f.w, f.h);
    ctx.restore();
  } else ctx.drawImage(from, f.x, f.y, f.w, f.h, x - f.ax, y - f.ay, f.w, f.h);
}

/** Draws a picture by its middle, turned by an angle (the art points right). */
function turned(name: string, x: number, y: number, angle: number) {
  const f = atlas.frames[name];
  if (!f) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(sheet!, f.x, f.y, f.w, f.h, -f.w / 2, -f.h / 2, f.w, f.h);
  ctx.restore();
}

/** Draws a tile of the atlas with its top left at (x, y). */
function tilePicture(name: string, x: number, y: number) {
  const f = atlas.frames[name];
  if (f) ctx.drawImage(sheet!, f.x, f.y, f.w, f.h, x, y, f.w, f.h);
}

function text(words: string, x: number, y: number, size = 8, colour = "#fff", align: CanvasTextAlign = "left") {
  ctx.font = `bold ${size}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = align;
  ctx.fillStyle = "#0b0810";
  ctx.fillText(words, x + 1, y + 1);
  ctx.fillStyle = colour;
  ctx.fillText(words, x, y);
}

/** A number that is always the same for a place in a stage: what stands there never changes. */
const chance = (a: number, b: number) => (Math.imul(a + 1, 2654435761) ^ Math.imul(b + 7, 40503)) >>> 0;

function drawTitle(now: number) {
  ctx.drawImage(title!, 0, 0);
  // The picture has a menu of its own painted in; ours goes over the bottom of it.
  const shade = ctx.createLinearGradient(0, 168, 0, 196);
  shade.addColorStop(0, "rgba(11, 8, 16, 0)");
  shade.addColorStop(1, "rgba(11, 8, 16, .97)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 168, W, HGT - 168);
  if (Math.floor(now / 500) % 2) text("PRESS ENTER TO START", W / 2, 222, 12, "#ffd75a", "center");
  text("1  ONE PLAYER      2  TWO PLAYERS (BRA IS THE COMPUTER, OR A SECOND PAD)", W / 2, 238, 7, "#fff", "center");
  text("MOVE: ARROWS / WASD    JUMP: Z    SHOOT: X    STAND AND AIM: SHIFT", W / 2, 251, 7, "#b9b2c6", "center");
  text("EVERY STAGE IS MADE FROM A SEED, AND EACH IS HOTTER THAN THE LAST", W / 2, 263, 6, "#7d768c", "center");
}

function draw() {
  const { hud, rows } = game.frame();
  const cam = hud[H.CAM_X] ?? 0;
  const stage = hud[H.STAGE] ?? 1;
  placeNow = (stage - 1) % PLACES.length;
  const place = PLACES[placeNow]!;
  const look = LOOKS[placeNow]!;
  const backdrop = backdrops[placeNow]!;
  const round = Math.floor((stage - 1) / PLACES.length);
  const { tile, levelW, levelH } = game.shape;
  const tiles = game.tiles();
  const at = (col: number, row: number) => (col < 0 || col >= levelW || row < 0 || row >= levelH ? TILE.EMPTY : tiles[row * levelW + col]);

  ctx.save();
  if (shake > 0) ctx.translate(((clock * 7) % 5) - 2, ((clock * 13) % 5) - 2);

  // The place, a quarter as fast as the level, every other copy turned round so they join.
  const back = Math.floor(cam / 4);
  for (let i = Math.floor(back / W); i * W - back < W; i++) {
    const x = i * W - back;
    if (i % 2) {
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(backdrop, -x - W, 0);
      ctx.restore();
    } else ctx.drawImage(backdrop, x, 0);
  }
  // Dusk over it, so what is in front stands out; later rounds are darker.
  ctx.fillStyle = `rgba(12, 8, 24, ${Math.min(0.6, 0.28 + 0.14 * round)})`;
  ctx.fillRect(-4, -4, W + 8, HGT + 8);

  const first = Math.floor(cam / tile) - 1;
  const lastCol = Math.min(levelW - 1, Math.floor((cam + W) / tile) + 1);
  // Behind the ground: the towers that hold walkways up, and things standing about.
  for (let col = first; col <= lastCol; col++) {
    const x = col * tile - cam;
    for (let row = 0; row < levelH; row++) {
      const end = at(col, row) === TILE.WALKWAY && (at(col - 1, row) !== TILE.WALKWAY || at(col + 1, row) !== TILE.WALKWAY);
      if (look.tiles === "tile" && end && at(col, row + 2) === TILE.SOLID && at(col, row + 1) === TILE.EMPTY) sprite("tower", x + 8, (row + 2) * tile);
    }
    let top = 0;
    while (top < levelH && at(col, top) === TILE.EMPTY) top++;
    const pick = chance(col, stage * 31 + seed);
    if (col > 6 && at(col, top) === TILE.SOLID && at(col + 1, top) === TILE.SOLID && at(col + 1, top - 1) === TILE.EMPTY && pick % 7 === 0) {
      sprite(`${look.props}.${(pick >>> 8) % look.propCount}`, x + 8, top * tile, (pick >>> 5) % 2 === 1);
    }
  }
  for (let col = first; col <= lastCol; col++) {
    const x = col * tile - cam;
    let depth = 0;
    for (let row = 0; row < levelH; row++) {
      const t = at(col, row);
      const y = row * tile;
      if (t === TILE.SOLID) {
        tilePicture(`${look.tiles}.fill`, x, y);
        if (depth === 0) tilePicture(`${look.tiles}.cap`, x, y);
        if (place.wash) {
          ctx.fillStyle = place.wash;
          ctx.fillRect(x, y, tile, tile);
        }
        if (depth > 0) {
          // Below the surface, darker the deeper.
          ctx.fillStyle = `rgba(14, 10, 24, ${Math.min(0.72, 0.22 + 0.17 * depth)})`;
          ctx.fillRect(x, y, tile, tile);
        }
        depth++;
      } else {
        depth = 0;
        if (t === TILE.WALKWAY) tilePicture(`${look.tiles}.deck.${col % look.decks}`, x, y);
      }
    }
  }

  for (let r = 0; r < (hud[H.DRAWS] ?? 0); r++) {
    const row = rows.subarray(r * D.COUNT, (r + 1) * D.COUNT);
    const kind = row[D.KIND];
    const who = row[D.WHO] ?? 0;
    const x = (row[D.X] ?? 0) - cam;
    const y = row[D.Y] ?? 0;
    const pose = (row[D.POSE] ?? 0) & 255;
    const flags = (row[D.POSE] ?? 0) >> 8;
    const aim = row[D.AIM] ?? 0;
    const tics = row[D.FRAME] ?? 0;
    const facingLeft = (flags & FLAG.FLIP_X) !== 0;
    if (kind === DRAW.THING) {
      const pick = thingFrame(placeNow, who, flags, aim, tics);
      const flip = who === THING.CAPSULE || who === THING.PICKUP ? false : facingLeft !== (pick.left ?? false);
      sprite(pick.name, x, y - (pick.lift ?? 0), flip, flags & FLAG.TOUGH ? toughSheet : sheet!);
      if (flags & FLAG.BLINK) {
        // Hit: washed white for a moment (the boss, being so big, only half).
        ctx.globalAlpha = who === THING.BOSS ? 0.3 : 0.9;
        sprite(pick.name, x, y - (pick.lift ?? 0), flip, hitSheet);
        ctx.globalAlpha = 1;
      }
      // A turret has one picture: a flash at its mouth says it is about to fire.
      if (who === THING.TURRET && pick.name === "turret" && flags & FLAG.FIRING && tics % 6 < 3) sprite("spark.0", x + (facingLeft ? -11 : 11), y - 12);
    } else if (kind === DRAW.PLAYER) {
      aims[who] = aim;
      if (pose === POSE.DEAD || (flags & FLAG.BLINK && Math.floor(clock / 4) % 2)) continue;
      sprite(playerFrame(atlas, who, pose, flags, aim, tics), x, y, facingLeft);
    } else if (kind === DRAW.SHOT) {
      turned(`shot.${pose}`, x, y, (-Math.PI / 4) * aim);
    } else if (kind === DRAW.FOE_SHOT) {
      if (pose === 2) turned("foeshot.2", x, y - 2, aim ? 0 : Math.PI);
      else if (pose === 1) turned("foeshot.1", x, y, tics / 6);
      else sprite(tics % 8 < 4 ? "foeshot.0" : "spark.0", x, y);
    }
    if (boxes && kind === DRAW.PLAYER) {
      ctx.strokeStyle = "#3f6";
      ctx.strokeRect(x - 6.5, y - (pose === POSE.PRONE ? 16 : 32) + 0.5, 12, pose === POSE.PRONE ? 16 : 32);
    }
  }

  shows = shows.filter((s) => clock - s.born < s.frames.length * s.rate);
  for (const s of shows) {
    if (clock < s.born) continue;
    const name = s.frames[Math.floor((clock - s.born) / s.rate)]!;
    if (s.turn) turned(name, s.x - cam, s.y, s.turn);
    else sprite(name, s.x - cam, s.y, s.flip);
  }
  ctx.restore();

  // The bar along the top: a face, hearts, lives, the gun and the score for each player.
  for (let i = 0; i < (hud[H.SEATS] ?? 1); i++) {
    const [lives = 0, score = 0, hearts = 0, weapon = 0] = hud.subarray(H.PLAYER + i * H.PER_PLAYER, H.PLAYER + (i + 1) * H.PER_PLAYER);
    const left = i === 0 ? 4 : W - 112;
    ctx.fillStyle = "rgba(11, 8, 16, .55)";
    ctx.fillRect(left, 3, 108, 26);
    sprite(`face.${i}`, left + 13, 16);
    text(i === 0 ? "1P ZU" : "2P BRA", left + 27, 11, 7, i === 0 ? "#63e0d2" : "#ffc94a");
    for (let h = 0; h < 3; h++) sprite(h < hearts ? "heart.1" : "heart.0", left + 62 + h * 10, 9);
    text(String(score).padStart(6, "0"), left + 27, 24, 9);
    text(`x${Math.max(lives, 0)}`, left + 66, 24, 7, "#b9b2c6");
    if (weapon > 0) sprite(`pickup.${weapon}`, left + 97, 16);
  }
  text(`STAGE ${stage}`, W / 2, 11, 8, "#fff", "center");
  text(place.name, W / 2, 20, 6, "#b9b2c6", "center");

  const bossMax = hud[H.BOSS_MAX] ?? 0;
  if (bossMax > 0 && hud[H.PHASE] === PHASE.PLAYING) {
    const hp = Math.max(0, hud[H.BOSS] ?? 0);
    ctx.fillStyle = "rgba(11, 8, 16, .7)";
    ctx.fillRect(W / 2 - 102, HGT - 14, 204, 8);
    ctx.fillStyle = hp * 4 < bossMax ? "#ff5a3c" : "#e0a020";
    ctx.fillRect(W / 2 - 100, HGT - 12, Math.round((200 * hp) / bossMax), 4);
  }

  const band = (words: string, more = "") => {
    ctx.fillStyle = "rgba(11, 8, 16, .68)";
    ctx.fillRect(0, 112, W, more ? 46 : 32);
    text(words, W / 2, 133, 14, "#ffd75a", "center");
    if (more) text(more, W / 2, 150, 8, "#fff", "center");
  };
  if (over) band("GAME OVER", `YOU REACHED STAGE ${stage} · SEED ${seed} · ENTER TO GO AGAIN`);
  else if (paused) band("PAUSED");
  else if (hud[H.PHASE] === PHASE.CLEARED) band("STAGE CLEARED");
  else if (clock < banner.until && Math.floor(clock / 8) % 4) band(banner.text);
  ctx.textAlign = "left";
}

if (params.has("players")) begin(params.get("players") === "2" ? 2 : 1);
requestAnimationFrame(frame);
