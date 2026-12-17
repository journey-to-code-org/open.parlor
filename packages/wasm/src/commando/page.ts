// Parlor Commando's page: the Go game (games/commando) played with the keyboard or a pad, and drawn
// from the atlas art/cut.py makes. The game decides everything; this file only asks it what to draw
// and adds what is for show: the place behind and its life (scenery.ts), the ground's look, things
// standing about, and
// everything that moves (motion.ts): dust, sparks, wrecks, the air of each place, the bar's little
// animations. The sounds are in sound.ts.
//
// The game's own pixels are 480 by 270. The canvas is twice that, and the art is cut at twice the
// size, so it is drawn near the size it was painted; everything below is in the game's pixels.
//
// The game runs at 60 tics a second whatever the screen's rate: each frame plays as many tics as
// the time since the last one calls for, then draws.
//
// ?seed=n picks the seed; ?stage=n starts at a later stage; ?players=2 goes straight into a game
// with Bra (the computer, or whoever holds a second pad); ?demo has the computer play Zu too;
// ?boxes draws the players' boxes over the art. Someone who has asked their device for less motion
// gets no shake, no flashes and still air.
import atlasJson from "../../games/commando/art/out/atlas.json";
import atlasUrl from "../../games/commando/art/out/atlas.webp?url";
import castleUrl from "../../games/commando/art/out/castle.webp?url";
import damUrl from "../../games/commando/art/out/dam.webp?url";
import garageUrl from "../../games/commando/art/out/garage.webp?url";
import labUrl from "../../games/commando/art/out/lab.webp?url";
import refineryUrl from "../../games/commando/art/out/refinery.webp?url";
import siegeUrl from "../../games/commando/art/out/siege.webp?url";
import timberUrl from "../../games/commando/art/out/timber.webp?url";
import timeUrl from "../../games/commando/art/out/time.webp?url";
import titleUrl from "../../games/commando/art/out/title.webp?url";
import valleyUrl from "../../games/commando/art/out/valley.webp?url";
import warehouseUrl from "../../games/commando/art/out/warehouse.webp?url";
import wasm from "../../games/commando/commando.wasm?url";
import { AIRS, Motion, breathe, easeBack, easeOut, rnd } from "./motion.ts";
import { D, DRAW, EVENT, FLAG, H, INPUT, PHASE, POSE, THING, TILE, loadCommando, type Commando, type GameEvent } from "./sim.ts";
import { SCENES, drawScene } from "./scenery.ts";
import { confirm, meter, play, song, toggleMute, wake } from "./sound.ts";
import { BIG_BOOM, BOOM, LOOKS, playerFrame, thingFrame, wreck, type Atlas } from "./sprites.ts";
import { touchControls } from "./touch.ts";
import "./page.css";

const W = 480;
const HGT = 270;
const TIC = 1000 / 60;
const params = new URLSearchParams(location.search);
const boxes = params.has("boxes");
const demo = params.has("demo");
const atlas = atlasJson as Atlas;
const ART = atlas.scale;
/** Less motion, for someone who has asked their device for it. */
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || params.has("calm");

const root = document.getElementById("commando")!;
root.innerHTML = `
  <canvas width="${W * ART}" height="${HGT * ART}" aria-label="The game"></canvas>
  <p class="keys">Arrows or WASD to move and aim · Z or K to jump · X or J to shoot · C or L to dash through danger ·
  Shift to stand and aim · down and jump to drop through a walkway · P to pause · M to mute · Esc for the title</p>`;
const canvas = root.querySelector("canvas")!;
const ctx = canvas.getContext("2d")!;

/** Whether a finger has touched the page: the controls are on the screen, and the words say "tap". */
let touching = false;
function fit() {
  // On a touchscreen the line about the keys is gone, and the game has the whole screen.
  const scale = Math.min(innerWidth / W, (innerHeight - (touching ? 0 : 48)) / HGT);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(HGT * scale)}px`;
}
addEventListener("resize", fit);
fit();

function picture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}

function blank(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const made = document.createElement("canvas");
  made.width = w;
  made.height = h;
  return [made, made.getContext("2d")!];
}

/** A copy of the atlas with every picture washed in a colour: white for a hit, red for armour. */
function washed(source: HTMLImageElement, colour: string): HTMLCanvasElement {
  const [copy, c] = blank(source.width, source.height);
  c.drawImage(source, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = colour;
  c.fillRect(0, 0, copy.width, copy.height);
  return copy;
}

/**
 * A place's picture pushed back into the distance: a little soft, dimmer, and hazed with the
 * place's own colour, more toward the bottom. The pictures have walkways and floors of their own
 * painted in; this is what stops them reading as somewhere to stand.
 */
function distant(source: HTMLImageElement, haze: string): HTMLCanvasElement {
  const [copy, c] = blank(W * ART, HGT * ART);
  if ("filter" in c) c.filter = "blur(1.6px) saturate(.82) brightness(.74)";
  c.drawImage(source, 0, 0, copy.width, copy.height);
  c.filter = "none";
  const fade = c.createLinearGradient(0, 0, 0, copy.height);
  fade.addColorStop(0, `rgba(${haze}, .12)`);
  fade.addColorStop(0.55, `rgba(${haze}, .34)`);
  fade.addColorStop(1, `rgba(${haze}, .72)`);
  c.fillStyle = fade;
  c.fillRect(0, 0, copy.width, copy.height);
  return copy;
}

// The ten places a run goes through, a stage each, and round again, in the game's order
// (sim/places.go).
const PLACES = [
  { name: "THE REFINERY", url: refineryUrl },
  { name: "THE LAB", url: labUrl },
  { name: "THE FLOODED WAREHOUSE", url: warehouseUrl },
  { name: "THE PARTS WAREHOUSE", url: garageUrl },
  { name: "THE DROWNED VALLEY", url: valleyUrl },
  { name: "THE DAM", url: damUrl },
  { name: "THE TIMBER TOWN", url: timberUrl },
  { name: "THE CASTLE", url: castleUrl },
  { name: "THE SIEGE", url: siegeUrl },
  { name: "THE TIME STORM", url: timeUrl },
];
const [sheet, title, ...painted] = await Promise.all([picture(atlasUrl), picture(titleUrl), ...PLACES.map((place) => picture(place.url))]);
const backdrops = painted.map((image, place) => distant(image, AIRS[place]!.haze));
const hitSheet = washed(sheet!, "rgba(255, 255, 255, .85)");
const toughSheet = washed(sheet!, "rgba(190, 30, 30, .26)");
const game: Commando = await loadCommando(await (await fetch(wasm)).arrayBuffer());

// A soft blob, for fog and for light.
const [soft, softCtx] = blank(128, 128);
{
  const g = softCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255, 255, 255, 1)");
  g.addColorStop(1, "rgba(255, 255, 255, 0)");
  softCtx.fillStyle = g;
  softCtx.fillRect(0, 0, 128, 128);
}
/** The blob in a colour ("r, g, b"), made once each. */
const tinted = new Map<string, HTMLCanvasElement>();
function blob(colour: string): HTMLCanvasElement {
  let made = tinted.get(colour);
  if (!made) {
    const [copy, c] = blank(128, 128);
    c.drawImage(soft, 0, 0);
    c.globalCompositeOperation = "source-in";
    c.fillStyle = `rgb(${colour})`;
    c.fillRect(0, 0, 128, 128);
    tinted.set(colour, (made = copy));
  }
  return made;
}

// ---- keys and pads ----

const KEYS: Record<string, number> = {
  ArrowLeft: INPUT.LEFT, KeyA: INPUT.LEFT,
  ArrowRight: INPUT.RIGHT, KeyD: INPUT.RIGHT,
  ArrowUp: INPUT.UP, KeyW: INPUT.UP,
  ArrowDown: INPUT.DOWN, KeyS: INPUT.DOWN,
  KeyZ: INPUT.JUMP, KeyK: INPUT.JUMP, Space: INPUT.JUMP,
  KeyX: INPUT.FIRE, KeyJ: INPUT.FIRE,
  ShiftLeft: INPUT.HOLD, ShiftRight: INPUT.HOLD,
  KeyC: INPUT.SPECIAL, KeyL: INPUT.SPECIAL,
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
addEventListener("pointerdown", wake);

// A touchscreen: the controls come up at the first touch, and a tap starts a game or the next one.
const touch = touchControls(root, {
  pause: () => mode === "play" && (paused = !paused),
  mute: () => void toggleMute(),
  quit: () => (mode = "title"),
});
addEventListener(
  "pointerdown",
  (e) => {
    if (e.pointerType === "touch" && !touching) {
      touching = true;
      document.documentElement.classList.add("touching");
      touch.show();
      fit();
    }
    if ((e.target as HTMLElement).closest?.(".bar, a")) return;
    if (e.pointerType === "mouse" && e.target !== canvas) return;
    if (mode === "title") begin(1);
    else if (over && clock - since.over > 50) begin(players);
    else if (paused) paused = false;
  },
  true,
);

/** A pad's buttons and stick, as an input byte: the standard mapping's A jumps, X or the right trigger shoots, B dashes. */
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
  if (b(2) || b(7)) bits |= INPUT.FIRE;
  if (b(1)) bits |= INPUT.SPECIAL;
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
const motion = new Motion();
/** Moments, as the tic they began at, for what eases in and out afterwards. */
const since = { stage: -999, banner: -999, cleared: -999, over: -999, boom: -999, lightning: -999, flicker: -999, bossHit: -999 };
/**
 * How much is left of something that began at tic `at` and fades over `length` tics: 1 as it
 * begins, 0 once it is over, and 0 for a moment the clock hasn't reached. (Before this, a moment
 * kept from the last game, later than the new game's clock, came out hundreds of times too strong:
 * the screen went white when a game was left and another started.)
 */
function fading(at: number, length: number): number {
  const gone = clock - at;
  return gone < 0 ? 0 : Math.max(0, 1 - gone / length);
}
let bannerWords = "";
let bannerRed = false;
let shake = 0;
/** For each player: their aim and facing last drawn, the tics their squash, hurt and new gun began at, and the score shown. */
const seats = [0, 1].map(() => ({ aim: 0, left: false, x: 0, y: 0, land: -999, jump: -999, hurt: -999, gun: -999, shown: 0, score: 0, trail: [] as { x: number; y: number; name: string; left: boolean }[] }));
let bossShown = 0;
/** Tics the game holds still for, on a big hit, so it lands. */
let freeze = 0;
/** What the stage just cleared paid out, for the tally. */
let bonuses: { who: number; flawless: boolean; amount: number }[] = [];
/** Where the screen was, last frame drawn: for placing a sound left or right. */
let camNow = 0;

/** The best run on this device: kept between visits, where the browser allows. */
let best = { stage: 0, score: 0 };
try {
  best = { ...best, ...(JSON.parse(localStorage.getItem("commando.best") ?? "{}") as typeof best) };
} catch {
  // No storage here: the best run lasts as long as the page.
}
let newBest = false;
function keepBest(stage: number, score: number) {
  if (demo || score <= best.score) return;
  best = { stage, score };
  newBest = true;
  try {
    localStorage.setItem("commando.best", JSON.stringify(best));
  } catch {
    // As above.
  }
}
/** The place the game is in, kept from the last frame drawn, for what happens between frames. */
let placeNow = 0;

function begin(count: number) {
  players = count;
  seed = Number(params.get("seed") ?? Math.floor(Math.random() * 2 ** 31));
  shows = [];
  motion.bits = [];
  clock = 0;
  // Every moment kept is in the last game's tics: forget them, as the clock starts again.
  for (const key of Object.keys(since) as (keyof typeof since)[]) since[key] = -999;
  shake = 0;
  bannerWords = "";
  bannerRed = false;
  over = false;
  paused = false;
  keys = 0;
  mode = "play";
  for (const seat of seats) Object.assign(seat, { land: -999, jump: -999, hurt: -999, gun: -999, shown: 0, score: 0 });
  bonuses = [];
  newBest = false;
  freeze = 0;
  confirm();
  game.start(seed, players, Number(params.get("stage") ?? 1));
  for (const event of game.events()) happened(event);
  last = performance.now();
}

function show(frames: string[], x: number, y: number, rate: number, more: Partial<Show> = {}) {
  shows.push({ frames, x, y, born: clock, rate, feet: false, flip: false, turn: 0, ...more });
}

/** Half the height of the things that leave a wreck standing on the ground. */
const HALF: Record<number, number> = { [THING.GRUNT]: 17, [THING.HOUND]: 7, [THING.BOSS]: 34, [THING.BRUTE]: 18, [THING.THROWER]: 17, [THING.TORCHER]: 18 };
const METAL = ["#8a8f98", "#5c6068", "#e0a030", "#3a3c44"];

/** What the page does about something that happened in the game: a sound, and something to see. */
function happened(event: GameEvent) {
  play(event, placeNow, event.x || event.y ? Math.max(-1, Math.min(1, (event.x - camNow - W / 2) / (W * 0.55))) : 0);
  const { x, y } = event;
  const seat = seats[event.a & 1]!;
  switch (event.kind) {
    case EVENT.SHOT:
      show([event.b >= 3 ? "flash.1" : "flash.0"], x, y, 3, { turn: (-Math.PI / 4) * seat.aim + Math.PI });
      if (event.b < 3) motion.casing(seat.x, seat.y - 20, seat.left ? -1 : 1);
      break;
    case EVENT.JUMP:
      seat.jump = clock;
      motion.dust(x, y, 3);
      break;
    case EVENT.LAND:
      seat.land = clock;
      motion.dust(x, y, 6);
      break;
    case EVENT.FOE_SHOT:
      if (event.b === 0) show(["spark.0"], x, y, 3);
      break;
    case EVENT.DASH:
      motion.dust(x, y + 16, 5);
      motion.sparks(x, y, 6, event.a === 0 ? "#63e0d2" : "#ffc94a", 1.6);
      break;
    case EVENT.LIFE:
      motion.words(x, y, "EXTRA LIFE", "#7dff9a");
      motion.sparks(x, y, 20, "#7dff9a", 2.6);
      break;
    case EVENT.COMBO:
      motion.words(x, y - 24, `x${event.b}`, ["", "", "#fff", "#ffe28a", "#ffb050", "#ff6a5a"][event.b] ?? "#fff");
      break;
    case EVENT.BONUS:
      bonuses.push({ who: event.a, flawless: event.b === 1, amount: event.x });
      break;
    case EVENT.SPARK:
      // Something thrown going off where it lands, or a shot ending on a wall.
      if (event.a === 1 && event.b === 1) {
        show(BOOM, x, y - 6, 5);
        motion.sparks(x, y - 4, 8, "#ffb050");
      } else {
        show(["spark.1", "spark.0"], x, y, 3);
        motion.sparks(x, y, 3);
      }
      break;
    case EVENT.SWING:
      show(["spark.2"], x, y, 5);
      break;
    case EVENT.HIT:
      show(["spark.0"], x, y, 4);
      motion.sparks(x, y, 4);
      if ((event.a & 255) === THING.BOSS) since.bossHit = clock;
      break;
    case EVENT.DESTROYED: {
      const kind = event.a & 255;
      const left = wreck(placeNow, kind, event.a >> 8);
      show(left.frames, x, y + (left.feet ? (HALF[kind] ?? 0) : 0), left.rate, { feet: left.feet, flip: !left.left });
      if (kind === THING.CAPSULE) motion.sparks(x, y, 10, "#9fe8ff");
      else if (kind === THING.BRUTE || kind === THING.THROWER || kind === THING.TORCHER) motion.dust(x, y + 16, 6);
      else motion.wreck(x, y, kind === THING.BOSS ? 40 : 9, METAL);
      if (kind === THING.TURRET) shake = 8;
      if (kind === THING.BOSS) {
        // It goes up all over, for as long as it takes to fall apart.
        for (let n = 0; n < 14; n++) shows.push({ frames: n % 3 ? BOOM : BIG_BOOM, x: x + ((n * 37) % 60) - 30, y: y + ((n * 53) % 64) - 32, born: clock + n * 10, rate: 5, feet: false, flip: false, turn: 0 });
        shake = 150;
        freeze = 10;
        since.boom = clock;
      }
      // What it was worth, floating up from where it was.
      const who = seats[event.b & 1]!;
      const now = game.frame().hud[H.PLAYER + (event.b & 1) * H.PER_PLAYER + 1] ?? 0;
      if (now > who.score) motion.words(x, y - 14, `+${now - who.score}`);
      who.score = now;
      break;
    }
    case EVENT.BOOM:
      show(BIG_BOOM, x, y, 5);
      motion.sparks(x, y, 16, "#ffb050", 3.4);
      shake = 12;
      freeze = 3;
      since.boom = clock;
      break;
    case EVENT.DIED:
      show(BOOM, x, y, 6);
      motion.wreck(x, y, 12, event.a === 0 ? ["#2fb3a6", "#c22", "#1d6f68"] : ["#d9a21b", "#8a6510", "#f0c860"]);
      shake = 10;
      seat.hurt = clock;
      break;
    case EVENT.HURT:
      show(["spark.2", "spark.0"], x, y, 4);
      motion.sparks(x, y, 8, "#ff6a5a");
      shake = 5;
      freeze = 3;
      seat.hurt = clock;
      break;
    case EVENT.PICKUP:
      show(["spark.1", "spark.2"], x, y, 5);
      motion.sparks(x, y, 12, "#9fe8ff");
      motion.words(x, y - 12, ["", "SMALL", "MEDIUM", "LARGE", "FREAKING HUGE", "+1 HEART"][event.b] ?? "", "#9fe8ff");
      seat.gun = clock;
      break;
    case EVENT.STAGE:
      bannerWords = `STAGE ${event.a} · ${PLACES[(event.a - 1) % PLACES.length]!.name}`;
      bannerRed = false;
      since.banner = since.stage = clock;
      shows = [];
      motion.bits = [];
      bonuses = [];
      for (const each of seats) each.score = each.shown;
      song((event.a - 1) % PLACES.length);
      break;
    case EVENT.BOSS:
      bannerWords = "WARNING";
      bannerRed = true;
      since.banner = clock;
      song(placeNow, true);
      break;
    case EVENT.CLEARED:
      since.cleared = clock;
      bonuses = [];
      song(null);
      for (let n = 0; n < 60; n++) motion.add({ x: rnd(0, W), y: rnd(-20, 0), vx: rnd(-0.4, 0.4), vy: rnd(0.6, 1.6), g: 0.01, max: rnd(90, 170), size: 2, colour: ["#ffd75a", "#63e0d2", "#ff7a5a", "#fff"][n % 4]!, screen: true, sway: 0.6 });
      break;
    case EVENT.OVER: {
      over = true;
      since.over = clock;
      song(null);
      const hud = game.frame().hud;
      keepBest(hud[H.STAGE] ?? 1, Math.max(hud[H.PLAYER + 1] ?? 0, hud[H.PLAYER + H.PER_PLAYER + 1] ?? 0));
      break;
    }
  }
}

function frame(now: number) {
  ctx.setTransform(ART, 0, 0, ART, 0, 0);
  if (mode === "title") {
    if (!calm) {
      breathe(motion, AIRS[8]!, W, HGT);
      motion.step();
    }
    song("title");
    drawTitle(now);
    last = now;
    if (pad(0) & INPUT.JUMP) begin(1);
  } else {
    let tics = Math.min(Math.floor((now - last) / TIC), 6);
    last = tics === 6 ? now : last + tics * TIC;
    while (tics-- > 0 && !paused) {
      // A big hit holds everything still for a few frames, so it lands.
      if (freeze > 0) {
        freeze--;
        continue;
      }
      // Bra is whoever holds a second pad, or the computer.
      game.step(demo ? game.bot(0) : keys | pad(0) | touch.bits(), players === 2 ? (pads() > 1 ? pad(1) : game.bot(1)) : 0);
      clock++;
      if (shake > 0) shake--;
      for (const event of game.events()) happened(event);
      if (!calm) breathe(motion, AIRS[placeNow]!, W, HGT);
      trails();
      motion.step();
    }
    draw(now);
    if (over && pad(0) & INPUT.JUMP) begin(players);
  }
  requestAnimationFrame(frame);
}

/** What trails behind things as they go, a tic's worth: smoke from shells and rockets, dust from running feet. */
function trails() {
  const { hud, rows } = game.frame();
  for (let r = 0; r < (hud[H.DRAWS] ?? 0); r++) {
    const row = rows.subarray(r * D.COUNT, (r + 1) * D.COUNT);
    const kind = row[D.KIND];
    const x = row[D.X] ?? 0;
    const y = row[D.Y] ?? 0;
    const pose = (row[D.POSE] ?? 0) & 255;
    if (kind === DRAW.SHOT && pose === 4 && clock % 2 === 0) motion.smoke(x, y, 2);
    else if (kind === DRAW.FOE_SHOT && pose === 1 && clock % 3 === 0) motion.smoke(x, y, 1.6);
    else if (kind === DRAW.PLAYER && pose === POSE.RUN && (row[D.FRAME] ?? 0) % 14 === 7) motion.dust(x, y, 1);
    else if (kind === DRAW.THING && row[D.WHO] === THING.PICKUP && clock % 24 === 0) motion.sparks(x, y - 12, 1, "#fff", 0.6);
  }
}

// ---- drawing ----

type Sheet = HTMLImageElement | HTMLCanvasElement;

/**
 * Draws a picture of the atlas with its anchor at (x, y), turned to face the other way if need be,
 * and stretched about its anchor (for a squash on landing, or breathing).
 */
function sprite(name: string, x: number, y: number, flip = false, from: Sheet = sheet!, sx = 1, sy = 1) {
  const f = atlas.frames[name];
  if (!f) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((flip ? -1 : 1) * sx, sy);
  ctx.drawImage(from, f.x, f.y, f.w, f.h, -f.ax / ART, -f.ay / ART, f.w / ART, f.h / ART);
  ctx.restore();
}

/** Draws a picture by its middle, turned by an angle (the art points right), at a size. */
function turned(name: string, x: number, y: number, angle: number, size = 1) {
  const f = atlas.frames[name];
  if (!f) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  ctx.drawImage(sheet!, f.x, f.y, f.w, f.h, -f.w / ART / 2, -f.h / ART / 2, f.w / ART, f.h / ART);
  ctx.restore();
}

/**
 * Draws one tile's worth of a piece of ground. The pieces are two tiles wide (and the block two
 * tall), so a tile shows the half, or the quarter, that its place in the level calls for, and the
 * art joins up across tiles.
 */
function ground(name: string, col: number, row: number, x: number, y: number, block: boolean) {
  const f = atlas.frames[name];
  if (!f) return;
  const half = f.w / 2;
  const sx = f.x + (col & 1) * half;
  if (block) ctx.drawImage(sheet!, sx, f.y + (row & 1) * (f.h / 2), half, f.h / 2, x, y, 16, 16);
  else ctx.drawImage(sheet!, sx, f.y, half, f.h, x, y, 16, f.h / ART);
}

function text(words: string, x: number, y: number, size = 8, colour = "#fff", align: CanvasTextAlign = "left") {
  ctx.font = `bold ${size}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = align;
  ctx.fillStyle = "#0b0810";
  ctx.fillText(words, x + 0.75, y + 0.75);
  ctx.fillStyle = colour;
  ctx.fillText(words, x, y);
}

/** A number that is always the same for a place in a stage: what stands there never changes. */
const chance = (a: number, b: number) => (Math.imul(a + 1, 2654435761) ^ Math.imul(b + 7, 40503)) >>> 0;

/** Light: a soft blob of a colour, added to what is under it. */
function light(colour: string, x: number, y: number, radius: number, strength: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = strength;
  ctx.drawImage(blob(colour), x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

/** Red at the edges of the screen: hurt, down to the last heart, or a boss coming. */
function edges(colour: string, strength: number) {
  if (strength <= 0) return;
  const g = ctx.createRadialGradient(W / 2, HGT / 2, HGT * 0.62, W / 2, HGT / 2, W * 0.66);
  g.addColorStop(0, `rgba(${colour}, 0)`);
  g.addColorStop(1, `rgba(${colour}, ${Math.min(0.85, strength)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, HGT);
}

function drawTitle(now: number) {
  // The picture drifts and breathes a little, with sparks rising over it and a light passing over the name.
  const t = now / 1000;
  const grow = calm ? 1 : 1.035 + 0.02 * Math.sin(t / 3.1);
  ctx.save();
  ctx.translate(W / 2 + (calm ? 0 : 3 * Math.sin(t / 4.3)), HGT / 2 + (calm ? 0 : 2 * Math.cos(t / 5.7)));
  ctx.scale(grow, grow);
  ctx.drawImage(title!, -W / 2, -HGT / 2, W, HGT);
  ctx.restore();
  if (!calm) {
    const sweep = ((t % 5) / 5) * (W + 240) - 120;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.16;
    ctx.transform(1, 0, -0.5, 1, 0, 0);
    ctx.drawImage(soft, sweep + 20, -20, 90, 160);
    ctx.restore();
    light("255, 150, 60", 60 + 20 * Math.sin(t * 2.3), 196, 70, 0.1 + 0.05 * Math.sin(t * 9));
    light("255, 150, 60", 420 + 20 * Math.sin(t * 1.9), 196, 70, 0.1 + 0.05 * Math.sin(t * 11));
    motion.draw(ctx, 0, true);
  }
  // The picture has a menu of its own painted in; ours goes over the bottom of it.
  const shade = ctx.createLinearGradient(0, 166, 0, 196);
  shade.addColorStop(0, "rgba(11, 8, 16, 0)");
  shade.addColorStop(1, "rgba(11, 8, 16, .97)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 166, W, HGT - 166);
  ctx.globalAlpha = calm ? 1 : 0.75 + 0.25 * Math.sin(t * 4);
  const beat = calm ? 1 : 1 + 0.03 * Math.sin(t * 4);
  ctx.save();
  ctx.translate(W / 2, 220);
  ctx.scale(beat, beat);
  text(touching ? "TAP TO START" : "PRESS ENTER TO START", 0, 0, 13, "#ffd75a", "center");
  ctx.restore();
  ctx.globalAlpha = 1;
  text("1  ONE PLAYER      2  TWO PLAYERS (BRA IS THE COMPUTER, OR A SECOND PAD)", W / 2, 238, 7, "#fff", "center");
  text("MOVE: ARROWS / WASD    JUMP: Z    SHOOT: X    DASH: C    STAND AND AIM: SHIFT", W / 2, 251, 7, "#b9b2c6", "center");
  text(best.score ? `BEST RUN ON THIS DEVICE: ${best.score} · STAGE ${best.stage}` : "EVERY STAGE IS MADE FROM A SEED, AND EACH IS HOTTER THAN THE LAST", W / 2, 263, 6, best.score ? "#ffd75a" : "#7d768c", "center");
  ctx.textAlign = "left";
}

function draw(now: number) {
  const { hud, rows } = game.frame();
  const cam = (camNow = hud[H.CAM_X] ?? 0);
  const stage = hud[H.STAGE] ?? 1;
  placeNow = (stage - 1) % PLACES.length;
  const place = PLACES[placeNow]!;
  const look = LOOKS[placeNow]!;
  const air = AIRS[placeNow]!;
  const backdrop = backdrops[placeNow]!;
  const round = Math.floor((stage - 1) / PLACES.length);
  const { tile, levelW, levelH } = game.shape;
  const tiles = game.tiles();
  const at = (col: number, row: number) => (col < 0 || col >= levelW || row < 0 || row >= levelH ? TILE.EMPTY : tiles[row * levelW + col]);
  const t = now / 1000;

  ctx.save();
  if (shake > 0 && !calm) ctx.translate(((clock * 7) % 5) - 2, ((clock * 13) % 5) - 2);

  // The place, far off: a quarter as fast as the level, every other copy turned round so they join,
  // and a little bigger than the screen so its own painted floor sinks behind the ground.
  const back = Math.floor(cam / 4);
  if (air.lightning && !calm && clock - since.lightning > 200 && Math.random() < 0.006) since.lightning = clock;
  const flash = air.lightning && !calm ? fading(since.lightning, 26) : 0;
  for (let i = Math.floor(back / W); i * W - back < W + 8; i++) {
    const x = i * W - back;
    ctx.save();
    if (i % 2) {
      ctx.scale(-1, 1);
      ctx.drawImage(backdrop, -x - W, -22, W, HGT + 22);
    } else ctx.drawImage(backdrop, x, -22, W, HGT + 22);
    ctx.restore();
    // The painting's own life: its smoke, fires, lamps, water and birds (scenery.ts).
    if (!calm) drawScene(ctx, SCENES[placeNow]!, backdrop, x, -22, W, HGT + 22, i % 2 === 1, t, blob, flash);
  }
  // Later rounds are darker.
  if (round > 0) {
    ctx.fillStyle = `rgba(8, 6, 20, ${Math.min(0.5, 0.2 * round)})`;
    ctx.fillRect(-4, -4, W + 8, HGT + 8);
  }
  if (!calm) {
    // Fog, drifting at its own pace behind everything that can be stood on.
    if (air.fog) {
      const fog = blob(air.fogColour ?? "200, 200, 200");
      ctx.globalAlpha = air.fog;
      for (let n = 0; n < 5; n++) {
        const wide = 260 + n * 40;
        const x = ((n * 173 + t * (6 + n * 3) - cam * (0.3 + n * 0.05)) % (W + wide)) - wide;
        ctx.drawImage(fog, x < -wide ? x + W + wide : x, 120 + n * 22 + 6 * Math.sin(t / 3 + n), wide, 70);
      }
      ctx.globalAlpha = 1;
    }
    // Firelight from below, never still.
    if (air.glow) light(air.glow, W / 2, HGT + 30, 300, 0.1 + 0.035 * Math.sin(t * 7) + 0.03 * Math.sin(t * 13.3));
    if (air.lightning) {
      if (flash > 0) {
        ctx.fillStyle = `rgba(215, 190, 255, ${0.3 * flash * (clock % 6 < 3 ? 1 : 0.4)})`;
        ctx.fillRect(-4, -4, W + 8, HGT + 8);
      }
    }
  }

  const first = Math.floor(cam / tile) - 3;
  const lastCol = Math.min(levelW - 1, Math.floor((cam + W) / tile) + 3);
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
    if (col > 6 && at(col, top) === TILE.SOLID && at(col + 1, top) === TILE.SOLID && at(col + 1, top - 1) === TILE.EMPTY && at(col - 1, top) === TILE.SOLID && pick % 6 === 0) {
      const which = (pick >>> 8) % look.propCount;
      sprite(`${look.props}.${which}`, x + 8, top * tile + 1, (pick >>> 5) % 2 === 1);
      if (look.fires.includes(which) && !calm) {
        // Alight: its light wavers and it throws sparks.
        light("255, 150, 50", x + 8, top * tile - 14, 34 + 3 * Math.sin(t * 11 + col), 0.3 + 0.1 * Math.sin(t * 17 + col * 3));
        if (!paused && Math.random() < 0.12) motion.add({ x: col * tile + 8 + rnd(-3, 3), y: top * tile - 12, vx: rnd(-0.15, 0.15), vy: rnd(-0.8, -0.3), max: rnd(20, 50), size: 1, colour: "#ffb050" });
      }
    }
  }
  // The ground: a block of the place's own, a cap along the top, shade in the depths and on the
  // faces, and a shadow under every walkway.
  for (let col = first; col <= lastCol; col++) {
    const x = col * tile - cam;
    let depth = 0;
    for (let row = 0; row < levelH; row++) {
      const kind = at(col, row);
      const y = row * tile;
      if (kind === TILE.SOLID) {
        ground(`${look.tiles}.fill`, col, row, x, y, true);
        if (look.wash) {
          ctx.fillStyle = look.wash;
          ctx.fillRect(x, y, tile, tile);
        }
        if (depth > 0) {
          ctx.fillStyle = `rgba(10, 8, 18, ${Math.min(0.62, 0.1 + 0.16 * depth)})`;
          ctx.fillRect(x, y, tile, tile);
        }
        // A face open to the air is in shade at its edge.
        for (const side of [-1, 1]) {
          if (at(col + side, row) === TILE.SOLID) continue;
          const g = ctx.createLinearGradient(side < 0 ? x : x + tile, 0, side < 0 ? x + 7 : x + tile - 7, 0);
          g.addColorStop(0, "rgba(8, 6, 14, .6)");
          g.addColorStop(1, "rgba(8, 6, 14, 0)");
          ctx.fillStyle = g;
          ctx.fillRect(x, y, tile, tile);
        }
        if (depth === 0) ground(`${look.tiles}.cap`, col, row, x, y, false);
        depth++;
      } else {
        depth = 0;
        if (kind === TILE.WALKWAY) {
          const deck = `${look.tiles}.deck.${(col >> 1) % look.decks}`;
          const g = ctx.createLinearGradient(0, y + 4, 0, y + 20);
          g.addColorStop(0, "rgba(8, 6, 14, .42)");
          g.addColorStop(1, "rgba(8, 6, 14, 0)");
          ctx.fillStyle = g;
          ctx.fillRect(x, y + 4, tile, 16);
          ground(deck, col, row, x, y, false);
        }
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
      const loose = who === THING.CAPSULE || who === THING.PICKUP;
      const flip = loose ? false : facingLeft !== (pick.left ?? false);
      // Standing still, it breathes; hit, it shudders.
      const still = !loose && who !== THING.TURRET && !(flags & (FLAG.FIRING | FLAG.MOVING)) && !calm;
      const sy = still ? 1 + 0.022 * Math.sin((tics + aim * 13) / 11) : 1;
      const jolt = flags & FLAG.BLINK && !calm ? (clock & 1 ? 1 : -1) : 0;
      if (loose && !calm) light(who === THING.CAPSULE ? "120, 220, 255" : "255, 230, 140", x, y - 10, 16 + 2 * Math.sin(tics / 9), 0.28);
      sprite(pick.name, x + jolt, y - (pick.lift ?? 0), flip, flags & FLAG.TOUGH ? toughSheet : sheet!, 1, sy);
      if (flags & FLAG.BLINK) {
        // Hit: washed white for a moment (the boss, being so big, only half).
        ctx.globalAlpha = who === THING.BOSS ? 0.3 : 0.9;
        sprite(pick.name, x + jolt, y - (pick.lift ?? 0), flip, hitSheet, 1, sy);
        ctx.globalAlpha = 1;
      }
      // A turret has one picture: a flash at its mouth says it is about to fire.
      if (who === THING.TURRET && pick.name === "turret" && flags & FLAG.FIRING && tics % 6 < 3) sprite("spark.0", x + (facingLeft ? -11 : 11), y - 12);
    } else if (kind === DRAW.PLAYER) {
      const seat = seats[who]!;
      Object.assign(seat, { aim, left: facingLeft, x: row[D.X] ?? 0, y });
      if (pose === POSE.DEAD || (flags & FLAG.BLINK && Math.floor(clock / 4) % 2)) continue;
      // Squashed for a moment on landing, stretched on taking off.
      const landed = calm ? 0 : Math.max(0, 1 - (clock - seat.land) / 9);
      const sprung = calm ? 0 : Math.max(0, 1 - (clock - seat.jump) / 9);
      const name = playerFrame(atlas, who, pose, flags, aim, tics);
      // In a dash, it leaves itself behind for a moment.
      if (flags & FLAG.DASHING) seat.trail.push({ x: row[D.X] ?? 0, y, name, left: facingLeft });
      else if (seat.trail.length) seat.trail.shift();
      if (seat.trail.length > 6) seat.trail.shift();
      seat.trail.forEach((ghost, n) => {
        ctx.globalAlpha = 0.1 + 0.07 * n;
        sprite(ghost.name, ghost.x - cam, ghost.y, ghost.left, hitSheet);
      });
      ctx.globalAlpha = 1;
      // Zu has no picture lying down: the crouch stands in, pressed lower, which puts the pistol
      // where the game fires a lying shot from.
      const low = who === 0 && pose === POSE.PRONE ? 0.8 : 1;
      sprite(name, x, y, facingLeft, sheet!, 1 + 0.16 * landed - 0.1 * sprung, (1 - 0.16 * landed + 0.12 * sprung) * low);
    } else if (kind === DRAW.SHOT) {
      const angle = (-Math.PI / 4) * aim;
      if (pose >= 3 && !calm) {
        // The big ones leave a streak behind them.
        ctx.globalAlpha = 0.35;
        turned(`shot.${pose}`, x - Math.cos(angle) * 7, y - Math.sin(angle) * 7, angle);
        ctx.globalAlpha = 1;
      }
      turned(`shot.${pose}`, x, y, angle);
      if (pose === 3 && !calm) light("120, 255, 140", x, y, 12, 0.3);
    } else if (kind === DRAW.FOE_SHOT) {
      if (pose === 2) {
        turned("foeshot.2", x, y - 2, aim ? 0 : Math.PI, 0.75 + 0.35 * Math.abs(Math.sin(tics / 4)));
        if (!calm) light("255, 140, 40", x, y - 2, 16, 0.25);
      } else if (pose === 1) turned("foeshot.1", x, y, tics / 6);
      else {
        sprite(tics % 8 < 4 ? "foeshot.0" : "spark.0", x, y);
        if (!calm) light("255, 80, 80", x, y, 8, 0.3);
      }
    }
    if (boxes && kind === DRAW.PLAYER) {
      ctx.strokeStyle = "#3f6";
      ctx.lineWidth = 0.5;
      ctx.strokeRect(x - 6, y - (pose === POSE.PRONE ? 16 : 32), 12, pose === POSE.PRONE ? 16 : 32);
    }
  }

  shows = shows.filter((s) => clock - s.born < s.frames.length * s.rate);
  for (const s of shows) {
    if (clock < s.born) continue;
    const name = s.frames[Math.floor((clock - s.born) / s.rate)]!;
    if (s.turn) turned(name, s.x - cam, s.y, s.turn);
    else sprite(name, s.x - cam, s.y, s.flip);
  }
  motion.draw(ctx, cam, false);
  ctx.restore();

  // In front of everything in the level: the place's weather and what floats in its air.
  if (!calm) {
    if (air.rain) {
      ctx.strokeStyle = "rgba(200, 220, 235, .34)";
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let n = 0; n < 70 * air.rain; n++) {
        const x = (n * 97 + clock * 2.2 - cam * 0.6) % (W + 40);
        const y = (n * 61 + clock * (7 + (n % 3))) % (HGT + 20);
        ctx.moveTo((x < 0 ? x + W + 40 : x) - 20, y - 10);
        ctx.lineTo((x < 0 ? x + W + 40 : x) - 23, y - 2);
      }
      ctx.stroke();
    }
    motion.draw(ctx, cam, true);
    if (air.flicker) {
      // A tube on its way out: the light dips for a few frames now and then.
      if (clock - since.flicker > 160 && Math.random() < 0.01) since.flicker = clock;
      const dip = clock - since.flicker;
      if (dip < 14 && dip % 5 < 3) {
        ctx.fillStyle = "rgba(6, 8, 14, .2)";
        ctx.fillRect(0, 0, W, HGT);
      }
    }
    // A flash when something big goes up; red at the edges when hurt, on the last heart, or warned.
    const bang = fading(since.boom, 16);
    if (bang > 0) {
      ctx.fillStyle = `rgba(255, 240, 210, ${0.28 * bang})`;
      ctx.fillRect(0, 0, W, HGT);
    }
    let red = 0;
    for (let i = 0; i < (hud[H.SEATS] ?? 1); i++) {
      red = Math.max(red, 0.42 * fading(seats[i]!.hurt, 26));
      const [lives = 0, , hearts = 0] = hud.subarray(H.PLAYER + i * H.PER_PLAYER, H.PLAYER + (i + 1) * H.PER_PLAYER);
      if (hearts === 1 && lives > 0) red = Math.max(red, 0.13 + 0.06 * Math.sin(t * 6));
    }
    if (bannerRed && clock - since.banner < 110) red = Math.max(red, 0.3 + 0.15 * Math.sin(t * 12));
    edges("200, 20, 20", red);
  }

  // The bar along the top: a face, hearts, lives, the gun and the score for each player.
  for (let i = 0; i < (hud[H.SEATS] ?? 1); i++) {
    const seat = seats[i]!;
    const [lives = 0, score = 0, hearts = 0, weapon = 0, combo = 0] = hud.subarray(H.PLAYER + i * H.PER_PLAYER, H.PLAYER + (i + 1) * H.PER_PLAYER);
    // The score runs up to what it is; a hit rattles the hearts; a new gun pops in.
    seat.shown += Math.ceil((score - seat.shown) / 6);
    const rattle = calm ? 0 : Math.max(0, 1 - (clock - seat.hurt) / 24);
    const pop = calm ? 1 : easeBack((clock - seat.gun) / 16);
    const left = i === 0 ? 4 : W - 112;
    ctx.fillStyle = "rgba(11, 8, 16, .55)";
    ctx.fillRect(left, 3, 108, 26);
    sprite(`face.${i}`, left + 13 + rattle * Math.sin(clock * 2.1) * 1.5, 16);
    text(i === 0 ? "1P ZU" : "2P BRA", left + 27, 11, 7, i === 0 ? "#63e0d2" : "#ffc94a");
    for (let h = 0; h < 3; h++) {
      const beat = hearts === 1 && h === 0 && !calm ? 1 + 0.18 * Math.abs(Math.sin(t * 6)) : 1;
      sprite(h < hearts ? "heart.1" : "heart.0", left + 62 + h * 10 + rattle * Math.sin(clock * 1.7 + h * 2) * 2, 9 + rattle * Math.cos(clock * 2.3 + h) * 1.5, false, sheet!, beat, beat);
    }
    text(String(seat.shown).padStart(6, "0"), left + 27, 24, 9, seat.shown < score ? "#ffd75a" : "#fff");
    text(`x${Math.max(lives, 0)}`, left + 66, 24, 7, "#b9b2c6");
    if (weapon > 0) sprite(`pickup.${weapon}`, left + 97, 16, false, sheet!, pop, pop);
    // Kills one after another: the combo, bigger and hotter the higher it is.
    if (combo > 1) text(`x${combo}`, i === 0 ? left + 112 : left - 4, 22 + (calm ? 0 : Math.sin(clock / 3) * 0.8), 8 + combo, ["", "", "#fff", "#ffe28a", "#ffb050", "#ff6a5a"][combo] ?? "#fff", i === 0 ? "left" : "right");
  }
  text(`STAGE ${stage}`, W / 2, 11, 8, "#fff", "center");
  text(place.name, W / 2, 20, 6, "#b9b2c6", "center");

  const bossMax = hud[H.BOSS_MAX] ?? 0;
  if (bossMax > 0 && hud[H.PHASE] === PHASE.PLAYING) {
    // The boss's health runs down to what it is, and the bar jumps when it is hit.
    const hp = Math.max(0, hud[H.BOSS] ?? 0);
    bossShown = bossShown < hp ? hp : bossShown - Math.max(0.2, (bossShown - hp) / 10);
    const jump = calm ? 0 : fading(since.bossHit, 8) * 1.5 * Math.sin(clock * 2.5);
    const y = HGT - 14 + jump;
    ctx.fillStyle = "rgba(11, 8, 16, .7)";
    ctx.fillRect(W / 2 - 102, y, 204, 8);
    ctx.fillStyle = "#fff";
    ctx.fillRect(W / 2 - 100, y + 2, Math.round((200 * Math.max(bossShown, hp)) / bossMax), 4);
    ctx.fillStyle = hp * 4 < bossMax ? "#ff5a3c" : "#e0a020";
    ctx.fillRect(W / 2 - 100, y + 2, Math.round((200 * hp) / bossMax), 4);
  } else bossShown = 0;

  // Words across the middle slide in, wait, and slide out.
  const band = (words: string, age: number, stay: number, more = "", colour = "#ffd75a") => {
    const slide = calm ? 0 : (1 - easeBack(age / 18)) * -W + (stay > 0 ? easeOut((age - stay + 16) / 16) * W : 0);
    const open = calm ? 1 : easeOut(age / 10);
    ctx.fillStyle = "rgba(11, 8, 16, .7)";
    ctx.fillRect(0, 128 - 16 * open, W, (more ? 46 : 32) * open);
    text(words, W / 2 + slide, 133, 14, colour, "center");
    if (more) text(more, W / 2 - slide, 150, 8, "#fff", "center");
  };
  if (over) {
    ctx.fillStyle = `rgba(11, 8, 16, ${0.55 * easeOut((clock - since.over) / 40)})`;
    ctx.fillRect(0, 0, W, HGT);
    band("GAME OVER", clock - since.over, 0, `${newBest ? "A NEW BEST · " : ""}YOU REACHED STAGE ${stage} · SEED ${seed} · ${touching ? "TAP" : "ENTER"} TO GO AGAIN`, "#ff7a5a");
  } else if (paused) band("PAUSED", 999, 0);
  else if (hud[H.PHASE] === PHASE.CLEARED) {
    band("STAGE CLEARED", clock - since.cleared, 0);
    // What it paid, a line at a time.
    bonuses.forEach((bonus, n) => {
      const age = clock - since.cleared - 30 - n * 26;
      if (age < 0) return;
      const grow = calm ? 1 : easeBack(age / 14);
      ctx.save();
      ctx.translate(W / 2, 166 + n * 13);
      ctx.scale(grow, grow);
      text(`${(hud[H.SEATS] ?? 1) > 1 ? (bonus.who === 0 ? "ZU · " : "BRA · ") : ""}${bonus.flawless ? "NOT A SCRATCH" : "QUICK WORK"}  +${bonus.amount}`, 0, 0, 9, bonus.flawless ? "#7dff9a" : "#9fe8ff", "center");
      ctx.restore();
    });
  }
  else if (clock - since.banner < 150) band(bannerWords, clock - since.banner, 150, "", bannerRed ? "#ff5a3c" : "#ffd75a");

  // A stage opens out of the dark, and closes into it.
  const dark = Math.max(1 - (clock - since.stage) / 36, hud[H.PHASE] === PHASE.CLEARED ? 1 - (hud[H.WAIT] ?? 99) / 30 : 0);
  if (dark > 0) {
    ctx.fillStyle = `rgba(11, 8, 16, ${Math.min(1, dark)})`;
    ctx.fillRect(0, 0, W, HGT);
  }
  ctx.textAlign = "left";
}

// For checking the sound by measurement (?probe): what is coming out right now.
if (params.has("probe")) Object.assign(window, { commandoProbe: { meter, wake, song } });
if (params.has("probe")) Object.assign(window, { commandoTouch: () => ({ bits: touch.bits(), x: seats[0]!.x, mode, shown: touch.shown() }) });
if (params.has("players")) begin(params.get("players") === "2" ? 2 : 1);
requestAnimationFrame(frame);
