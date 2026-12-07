// The arcade screen's drawing: any ArcadeView, on a canvas. The view says what things are and where
// (a "ship", a "bullet", a "foe:drone", in the field's own units); this file decides what each looks
// like. It also keeps what is only for show and never part of the game: the stars going by, the
// sparks and rings of an explosion, the words that float up from a pickup, the shake of a hit. Those
// come from the view's events, one tick's worth at a time.
import { buildableOf, labelOf, rankOf, siegeGround, type RoadPlacing } from "./tower/ground";
import { creepPose, daylight, Wear } from "./tower/looks";
import { createTowerMusic } from "./tower/music";
import { FrameWatch, type Quality } from "./tower/quality";
import { cueOf, paintCue, towerAids } from "./tower/aids";
import { deathBits, edgeScenery, paintBits, paintComboLinks, paintDanger, paintDaylight, paintEyes, paintGateCracks, paintGrass, paintIdle, paintIntro, paintPlinth, paintScaffold, paintTorch, paintWear, paintWeather, rainy, sellBits, stepBits, type Bit } from "./tower/paint2d";
import { gridOf, outlineOf, tracePath } from "./tower/hexgrid";
import type { ArcadeEvent, ArcadeView } from "@journey-to-code/games";
import { bulwarkLook, loadBulwarkLook, lookMotion } from "./bulwark-look";
import { outlineBuildable, paintCaveMouth, paintLaidRoad, paintMoleRun, paintPit, paintRoads, reachOut, roadHalf, roadLines, wallShape, type WallShape } from "./road";
import { arcadeAudio, blip, crash, notes, loadSamples, sample } from "./sounds";
import { BOSS_ART, DROP_ART, STORM_SOUNDS, bossPicture, hazardArt, type StormSound } from "./storm/assets";
import { createTowerSfx } from "./tower/sfx";
import { canyonBackdrop, type CanyonBackdrop } from "./storm/backdrop";
import { paintBulletGlow, paintDropping } from "./storm/dropping";
import { stormLook, type SoundRole } from "./storm/mode";
import { CANYON, PLACES, placeTurn, stormNextPlace, stormPlace, stormStageNumber, type StormPlace } from "./storm/place";

const TONES: Record<string, string> = {
  blue: "#4cc9ff", red: "#ff5a6e", green: "#5ee6a0", gold: "#ffd166", pink: "#ff6ad5", orange: "#ff9f43",
  purple: "#b08cff", teal: "#3fe0d0", grey: "#b9c4d6", crimson: "#ff3355", white: "#ffffff",
  brown: "#a0703f", lime: "#a6f05a", amber: "#ffb000", olive: "#8fa33a", violet: "#9b6bff",
};
export const toneOf = (tone?: string) => (tone && TONES[tone]) || "#ffffff";
/** Whose something is, by seat: the same colours the games give their seats. */
const TONES_BY_SEAT = ["blue", "red", "green", "gold"];
const FONT = "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";

type Shape = [number, number][];
const SHIP: Shape = [[0, -1.15], [0.28, -0.3], [0.95, 0.55], [0.4, 0.5], [0.22, 0.9], [-0.22, 0.9], [-0.4, 0.5], [-0.95, 0.55], [-0.28, -0.3]];
const DRONE: Shape = [[0, 1], [0.9, -0.1], [0.5, -0.8], [-0.5, -0.8], [-0.9, -0.1]];
const DART: Shape = [[1.2, 0], [-0.7, 0.75], [-0.3, 0], [-0.7, -0.75]];
const HEX: Shape = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]);
/** Wild's elites, by the name the game gives them: the colour of each gift. */
export const ELITE_COLOURS: Record<string, string> = { Shielded: "#7df9ff", Armoured: "#c4c8d0", Swift: "#ffa94d", Regenerating: "#a6f08a" };
const STAR: Shape = Array.from({ length: 16 }, (_, i) => {
  const r = i % 2 ? 0.55 : 1;
  return [Math.cos((i * Math.PI) / 8) * r, Math.sin((i * Math.PI) / 8) * r];
});
const BOSS: Shape = [[0, 1], [0.5, 0.55], [1.25, 0.35], [1.05, -0.35], [0.5, -0.5], [0.3, -0.95], [-0.3, -0.95], [-0.5, -0.5], [-1.05, -0.35], [-1.25, 0.35], [-0.5, 0.55]];
const DIAMOND: Shape = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const TRI: Shape = [[0, -1], [0.87, 0.5], [-0.87, 0.5]];
const CARRIER: Shape = [[-1.15, -0.5], [1.15, -0.5], [1.3, 0.1], [0.7, 0.75], [-0.7, 0.75], [-1.3, 0.1]];

interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; colour: string; size: number; kind?: "bit" | "fire" | "smoke" | "flash" }
interface Ring { x: number; y: number; r: number; grow: number; life: number; max: number; colour: string }
interface Word { x: number; y: number; text: string; life: number; max: number; big: boolean; colour: string }
interface Beam { x: number; y: number; tx: number; ty: number; life: number; max: number; colour: string; kind: "line" | "bolt" | "lob"; blast: number }
/** A blast that hasn't gone off yet: something big comes apart in more than one bang. */
interface Fuse { x: number; y: number; ticks: number; scale: number; quiet: boolean }
/** Something on the glass: it lands, runs down a little, and fades. */
interface Splat { x: number; y: number; r: number; run: number; life: number; max: number; drops: [dx: number, dy: number, r: number][] }

/** What Shitstorm shouts when things are shot down one on top of another: how many in a row, and the words. */
export const STORM_STREAKS: readonly [kills: number, words: string][] = [
  [4, "Splat!"],
  [8, "Holy crap!"],
  [14, "Crapalanche!"],
  [22, "Total shitshow!"],
  [32, "Royal flush!"],
];
/** How long, in ticks, after one goes down the next still counts as the same run. */
export const STORM_STREAK_TICKS = 55;
/** The words for a run that has just reached `kills`, if that is one worth shouting about. */
export const stormShout = (kills: number) => STORM_STREAKS.find(([n]) => n === kills)?.[1];

/** What the player is pointing at on a grid, for the screen to show: nothing the game knows about. */
export interface ArcadePointer {
  /** The cell picked out. */
  cell?: [col: number, row: number];
  /** A reach to draw round it: the tower's that stands there, or the one about to be built. */
  range?: number;
  /** Whether something could be built there. */
  open?: boolean;
  tone?: string;
  /** Something is being placed (Tower of Ryan: a tower or Ryan picked, nothing chosen): show where it may go. */
  building?: boolean;
  /** How what is being placed goes on the road: walls also, spikes only (see `roadPlacing`). */
  onRoad?: RoadPlacing;
}

export interface ArcadeScreen {
  /** Fit the canvas to its box, keeping the field's shape. */
  resize(): void;
  /** One tick's events: sparks, shakes and (unless `quiet`) sounds. `me` is the seat whose guns are heard. */
  hear(events: readonly ArcadeEvent[], quiet: boolean, me?: number): void;
  /** Move the sparks on by a tick. */
  settle(): void;
  draw(view: ArcadeView, frame: number, pointer?: ArcadePointer): void;
  /**
   * Only what lies over a field that something else has drawn (the 3-D scene, on a canvas under
   * this one): the bars of what has been hurt, the words that float up, the banner, the boss's bar
   * and the flash of a hit. `project` says where a spot of the field (and a height over it) is in
   * that picture, in the field's units across the canvas.
   */
  drawOverlay(view: ArcadeView, frame: number, project: (x: number, y: number, lift?: number) => [number, number]): void;
  /** Clear what is left over from the last game. */
  reset(): void;
  /**
   * How fast the game should go just now, 1 at its own speed: a big moment (Tower of Ryan's boss
   * down, a meteor landing) slows it for a quarter of a second. Only a game played here heeds it.
   */
  pace?(): number;
}

export function createArcadeScreen(canvas: HTMLCanvasElement, field: { width: number; height: number }, says: (text: string) => string = (text) => text, game?: string): ArcadeScreen {
  if (game === "bulwark") void loadBulwarkLook();
  const ctx = canvas.getContext("2d", { alpha: true })!;
  const FW = field.width;
  const FH = field.height;
  /** Nothing should travel: Zubra's reduced motion, or the parlor's motion turned off. */
  const frozen = () => lookMotion() === 0;
  const stars = Array.from({ length: 110 }, (_, i) => ({ x: Math.random() * FW, y: Math.random() * FH, z: 1 + (i % 3) }));
  let sparks: Spark[] = [];
  let rings: Ring[] = [];
  let words: Word[] = [];
  let beams: Beam[] = [];
  let shake = 0;
  let flash = 0;
  let streak = 0;
  let fuses: Fuse[] = [];
  let splats: Splat[] = [];
  /** Shitstorm: how many have gone down one on top of another, and how long the run has left. */
  let run = 0;
  let runLeft = 0;
  const storm = game === "skyfire";
  /** Tower of Ryan: its sounds are its own, made as they play (tower/sfx.ts). */
  const tower = game === "bulwark";
  // The storm's recorded sounds and its canyon are fetched when a game of it is opened.
  let canyon: CanyonBackdrop | null = null;
  let canyonRun = 0;
  let canyonSlide = 0;
  let canyonFrame = 0;
  const turn = placeTurn();
  let flecks: { x: number; y: number; vx: number; vy: number; turn: number; spin: number; size: number; colour: string }[] = [];
  /** A painted boss's life: where it was last, how lately it was hit and fired, how angry it is; and the newest bullet seen. */
  const bossNow = { x: 0, y: 0, r: 0, there: false, hit: 0, anger: 0, doing: "", pose: 0 };
  /** A wave with nothing left: a line of gold goes up the field. And the edge of the field, red, while a boss is warned of. */
  let sweep = 0;
  /** The place the flat backdrop is showing, which lags the game's by the moment it takes to get there. */
  let turning: { place: StormPlace; veil: number; rush: number } | null = null;
  /** The place last flown over, and the frame it was come to: its name is written up for a while. */
  let titled: StormPlace | null = null;
  let titledAt = -1000;
  /** The storm's pictures of a boss or of something picked up, fetched the first time each is drawn. */
  const cutouts = new Map<string, HTMLImageElement>();
  const cutout = (src: string): HTMLImageElement | null => {
    let image = cutouts.get(src);
    if (!image) {
      image = new Image();
      image.src = src;
      cutouts.set(src, image);
    }
    return image.complete && image.naturalWidth ? image : null;
  };
  if (storm) {
    loadSamples(STORM_SOUNDS);
    canyon = canyonBackdrop();
  }
  /** The picture of the boss met where this game has got to, once it has arrived. */
  const bossCutout = (view: ArcadeView, health: number) => {
    const art = BOSS_ART[stormPlace(view.stage, stormLook().place)];
    if (!art) return null;
    // Every picture is asked for, so a pose is there by the time it is wanted; the one for now is drawn if it has come, else the one at rest.
    const rest = cutout(art.rest.src);
    for (const name of ["a", "b", "hurt"] as const) cutout(art[name].src);
    if (!rest) return null;
    const which = bossPicture(art, bossNow.pose > 0 ? bossNow.doing : null, health);
    const image = cutout(art[which].src);
    return image ? { image, rest, art, size: art[which].size } : { image: rest, rest, art, size: 1 };
  };
  /** A recorded sound of the storm's. False when it isn't the storm, or the sound isn't ready: make it the old way. */
  const sfx = (name: StormSound, vol: number, how?: Parameters<typeof sample>[2]) => storm && sample(name, vol, how);
  /** The recording for a moment: the game's own, unless the mode being played chose another. */
  const voice = (role: SoundRole, own: StormSound): StormSound => stormLook().sounds[role] ?? own;
  /** Tower of Ryan's sounds, every one made as it plays (tower/sfx.ts). */
  const towerSfx = tower ? createTowerSfx(arcadeAudio) : null;
  /** Tower of Ryan's music, following the run; and how much it draws, by how well the device keeps up. */
  const towerMusic = tower ? createTowerMusic(arcadeAudio) : null;
  const frames = new FrameWatch();
  let quality: Quality = 2;
  /** Where on the screen something is, for which ear hears it: -0.6 at the left edge to 0.6 at the right. */
  const side = (x: number) => Math.max(-0.6, Math.min(0.6, ((x / FW) * 2 - 1) * 0.6));

  // Your guns. The blaster is heard more than anything else in the game, so no two shots are quite
  // alike: the pitch walks through a short pattern, each is a little brighter or duller than the
  // last, every third is louder, each is cut short so it doesn't smear into the next, and there are
  // never more than nine a second. And the guns sound like what they are: with more power the spread
  // volley joins in, and at full power the railgun cracks over the top of it.
  const SHOT_PITCHES = [1, 0.94, 1.07, 0.97, 1.04, 0.91, 1.02];
  let shotsFired = 0;
  let myPower = 1;
  let fullPower = 5;
  function shotSound(x: number): boolean {
    const n = shotsFired++;
    const pan = side(x) * 0.6;
    const played = sfx(voice("shot", "shoot"), n % 3 === 0 ? 0.1 : 0.072, { rate: SHOT_PITCHES[n % SHOT_PITCHES.length]!, jitter: 0.025, cut: 3000 + Math.random() * 4500, hold: 0.085, gap: 0.105, pan, voices: 3 });
    if (myPower >= 2 && n % 4 === 2) sfx("spread", 0.05 + 0.012 * Math.min(4, myPower), { rate: 0.96 + (n % 3) * 0.04, jitter: 0.04, hold: 0.17, gap: 0.3, pan, voices: 2 });
    if (myPower >= fullPower && n % 9 === 4) sfx("railgun", 0.1, { jitter: 0.04, hold: 0.3, gap: 0.8, pan, voices: 1 });
    return played;
  }

  // Their bullets. The game says when you fire but not when they do, so a bullet that wasn't there a
  // frame ago is one just fired: a low dull shot for a few of them (the blaster, an octave down), and
  // the plasma cannon for a whole ring of them at once.
  let newestBullet = -1;
  let mySeat = 0;
  /** Wild's tunnels: where saboteurs went down (and, for a hole they came up by, where from). */
  let holes: { x: number; y: number; life: number; seed: number }[] = [];
  /** Wild's saboteurs underground: the line each is going along (by id while it is under), fading once it's up. */
  let moleRuns: { id: number; pts: [number, number][]; life: number }[] = [];
  function hearBullets(view: ArcadeView) {
    if (!storm) return;
    let fresh = 0;
    let across = 0;
    let newest = newestBullet;
    for (const t of view.things) {
      if (t.kind !== "bullet" || t.id <= newestBullet) continue;
      fresh++;
      across += t.x;
      if (t.id > newest) newest = t.id;
    }
    const first = newestBullet < 0;
    newestBullet = Math.max(newest, 0);
    const mine = view.pilots.find((p) => p.seat === mySeat) ?? view.pilots[0];
    const power = mine?.stats.find((st) => st.key === "power");
    if (power) {
      myPower = power.value;
      fullPower = power.max ?? fullPower;
    }
    // (Not on the first look: a game joined part way through has a skyful already.)
    if (!fresh || first || view.over) return;
    const pan = side(across / fresh);
    if (fresh >= 10) sfx("plasma", 0.2, { rate: 0.92, jitter: 0.07, hold: 0.42, gap: 0.45, pan, voices: 2 });
    else sfx("shoot", 0.03 + 0.007 * fresh, { rate: 0.5, jitter: 0.07, cut: 1500, hold: 0.13, gap: 0.14, pan, voices: 2, as: "theirs" });
  }
  /** How much the big chip is squashed by a tap just now. */
  let bump = 0;
  let scale = 1;
  let dpr = 1;

  function burst(x: number, y: number, n: number, colour: string, speed: number, life: number) {
    if (sparks.length > 900) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, colour, size: 30 + Math.random() * 50 });
    }
  }
  const ring = (x: number, y: number, r: number, grow: number, life: number, colour: string) => rings.push({ x, y, r, grow, life, max: life, colour });
  /**
   * Fire, smoke and a ring of air, as Over the Hill draws a blast. False when this game keeps
   * the old sparks. When nothing is meant to travel, one flash fades where it landed and this
   * still returns true, so the old sparks are not put back.
   */
  function bang(x: number, y: number, scale: number): boolean {
    if (game !== "bulwark" && !storm) return false;
    // Tower of Ryan's host chooses its blasts; the storm always has them.
    const look = storm ? { blast: "blast", smokePuffs: 4 } : bulwarkLook();
    const motion = lookMotion();
    // Embers keep the old sparks, unless nothing is meant to travel: then one flash that fades in place.
    if (look.blast === "embers" && motion > 0) return false;
    if (motion === 0) {
      sparks.push({ x, y, vx: 0, vy: 0, life: 5, max: 5, colour: "#fff6e0", size: 180 * Math.min(1, scale), kind: "flash" });
      return true;
    }
    const power = (look.blast === "inferno" ? 1.65 : 1) * scale * motion;
    sparks.push({ x, y, vx: 0, vy: 0, life: 7, max: 7, colour: "#fff6e0", size: 240 * power, kind: "flash" });
    const fires = Math.round(10 + 8 * power);
    for (let i = 0; i < fires && sparks.length < 900; i++) {
      const a = Math.random() * Math.PI * 2;
      const far = Math.random() * 90 * power;
      const life = 18 + Math.random() * 16;
      sparks.push({
        x: x + Math.cos(a) * far,
        y: y + Math.sin(a) * far * 0.55,
        vx: Math.cos(a) * (18 + Math.random() * 36) * power,
        vy: -(30 + Math.random() * 50) * (0.5 + 0.5 * Math.min(1, power)),
        life,
        max: life,
        colour: Math.random() < 0.34 ? "#fff3c4" : Math.random() < 0.5 ? "#ffb347" : "#ff6a1a",
        size: (55 + Math.random() * 70) * power,
        kind: "fire",
      });
    }
    const column = Math.round(3 + 2 * power);
    for (let i = 0; i < column && sparks.length < 900; i++) {
      const life = 22 + Math.random() * 12;
      sparks.push({ x: x + (Math.random() - 0.5) * 50 * power, y, vx: (Math.random() - 0.5) * 16, vy: -(70 + Math.random() * 80), life, max: life, colour: "#ffd27a", size: (40 + Math.random() * 40) * power, kind: "fire" });
    }
    const smokes = Math.round(look.smokePuffs * Math.min(1.4, scale));
    for (let i = 0; i < smokes && sparks.length < 900; i++) {
      const life = 50 + Math.random() * 40;
      sparks.push({
        x: x + (Math.random() - 0.5) * 120 * power,
        y: y + (Math.random() - 0.5) * 30,
        vx: (Math.random() - 0.5) * 14,
        vy: -(8 + Math.random() * 16),
        life,
        max: life,
        colour: Math.random() < 0.5 ? "#4a4540" : "#6b645c",
        size: (46 + Math.random() * 50) * power,
        kind: "smoke",
      });
    }
    burst(x, y, Math.round(8 * power), "#ffd27a", 80 * power, 22);
    burst(x, y, Math.round(6 * power), "#5b4a33", 55, 28);
    ring(x, y, 36 * power, 30 * power, 14, "#fff1c9");
    ring(x, y, 18 * power, 20 * power, 18, "#ffb347");
    return true;
  }
  /** Muck on the glass, round about a spot. */
  function splatter(x: number, y: number, n: number, spread: number) {
    for (let i = 0; i < n && splats.length < 14; i++) {
      const r = 110 + Math.random() * 170;
      const life = frozen() ? 70 : 130 + Math.random() * 60;
      splats.push({
        x: Math.max(200, Math.min(FW - 200, x + (Math.random() - 0.5) * spread)),
        y: Math.max(300, Math.min(FH - 500, y + (Math.random() - 0.5) * spread)),
        r,
        run: 0,
        life,
        max: life,
        drops: Array.from({ length: 4 + Math.floor(Math.random() * 4) }, () => {
          const a = Math.random() * Math.PI * 2;
          const far = r * (0.9 + Math.random() * 0.9);
          return [Math.cos(a) * far, Math.sin(a) * far, r * (0.12 + Math.random() * 0.22)];
        }),
      });
    }
  }
  function drawSplats() {
    for (const p of splats) {
      const left = p.life / p.max;
      // It lands all at once, and goes slowly.
      ctx.globalAlpha = 0.62 * Math.min(1, left * 2.2);
      ctx.fillStyle = "#5a3a1c";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      for (const [dx, dy, r] of p.drops) {
        ctx.moveTo(p.x + dx + r, p.y + dy);
        ctx.arc(p.x + dx, p.y + dy, r, 0, Math.PI * 2);
      }
      // What runs down from it.
      ctx.rect(p.x - p.r * 0.22, p.y, p.r * 0.44, p.run);
      ctx.moveTo(p.x + p.r * 0.22, p.y + p.run);
      ctx.arc(p.x, p.y + p.run, p.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7a4d27";
      ctx.beginPath();
      ctx.arc(p.x - p.r * 0.2, p.y - p.r * 0.2, p.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  /** One more shot down: the run goes on, and at some lengths it is shouted about. */
  function tally(x: number, y: number, quiet: boolean) {
    run = runLeft > 0 ? run + 1 : 1;
    runLeft = STORM_STREAK_TICKS;
    const shout = stormShout(run);
    if (!shout || words.length >= 40) return;
    words.push({ x, y: y - 260, text: shout, life: 90, max: 90, big: true, colour: "#ffd166" });
    const tier = STORM_STREAKS.findIndex(([n]) => n === run);
    if (!quiet && !sfx("comboUp", 0.4, { rate: 0.9 + tier * 0.08, jitter: 0 })) notes([523, 659, 784, 1046].slice(0, 2 + Math.min(2, tier)), 55, 0.1);
  }
  const beam = (e: ArcadeEvent, kind: Beam["kind"], life: number, blast = 0) => e.to && beams.length < 200 && beams.push({ x: e.x, y: e.y, tx: e.to[0], ty: e.to[1], life, max: life, colour: toneOf(e.tone), kind, blast });

  /** The ground of a game that builds on a grid: grass, the roads, and the cells that can be built on. */
  let ground: HTMLCanvasElement | null = null;
  let groundKey = "";
  /** The laid road the ground was last painted with. */
  let groundLaid: number[] = [];
  function groundFor(build: NonNullable<ArcadeView["build"]>) {
    const grid = gridOf(build);
    const zones = (build as { zones?: number[] }).zones;
    const lanes = (build as { lanes?: number[] }).lanes;
    // Road the waves lay (Siege, Wild) paints the ground again only round what was laid; anything else
    // that changes it (the size, the field, the sides of shared roads) paints it all.
    const laidNow = siegeGround(build).laid;
    const laidKey = laidNow.join(",");
    const key = `${canvas.width}:${bulwarkLook().roadBend}:${build.closed.join(",")}:${grid.hex}:${grid.entries.join(",")}:${zones ? `${zones.join("")}:${lanes?.join(",")}:${mySeat}` : ""}`;
    if (ground && key === groundKey && laidKey === groundLaid.join(",")) return ground;
    let clip: [number, number, number, number] | null = null;
    if (ground && key === groundKey && grid.hex) {
      const before = new Set(groundLaid);
      const changed = laidNow.filter((c) => !before.has(c)).concat(groundLaid.filter((c) => !laidNow.includes(c)));
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      // A laid hex's road reaches its neighbours' middles: a couple of hexes round it.
      const reach = build.cell * 2;
      for (const c of changed) {
        const [cx, cy] = grid.centre(c);
        [x0, y0, x1, y1] = [Math.min(x0, cx - reach), Math.min(y0, cy - reach), Math.max(x1, cx + reach), Math.max(y1, cy + reach)];
      }
      if (changed.length) clip = [Math.floor(x0 * scale), Math.floor(y0 * scale), Math.ceil((x1 - x0) * scale) + 2, Math.ceil((y1 - y0) * scale) + 2];
    } else {
      ground = document.createElement("canvas");
      ground.width = canvas.width;
      ground.height = canvas.height;
    }
    groundKey = key;
    groundLaid = [...laidNow];
    const g = ground!.getContext("2d", { alpha: false })!;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (clip) {
      g.beginPath();
      g.rect(...clip);
      g.clip();
    }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.scale(scale, scale);
    g.fillStyle = "#1d3b2a";
    g.fillRect(0, 0, FW, FH);
    // Turf, flecked.
    let seed = 7;
    const noise = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = noise() < 0.5 ? "rgba(70,130,72,0.35)" : "rgba(14,40,24,0.35)";
      g.fillRect(noise() * FW, noise() * FH, 14, 30 + noise() * 40);
    }
    const closed = new Set(build.closed);
    const laid = new Set(siegeGround(build).laid);
    // The road's own hexes: where the waves walk, whatever the paint does at a bend.
    const roadCells = new Set<number>();
    for (const r of build.roads ?? [build.road]) for (const [x, y] of r) {
      const c = grid.cellAt(x, y);
      if (c >= 0) roadCells.add(c);
    }
    const tiles = () => {
    for (let cell = 0; cell < build.cols * build.rows; cell++) {
      if (closed.has(cell) || laid.has(cell) || (grid.hex && roadCells.has(cell))) continue;
      if (grid.hex) {
        // A stone hex to build on: a dark edge, a lit face, a little worn.
        tracePath(g, grid.corners(cell, 10));
        g.fillStyle = "#3b4a45";
        g.fill();
        tracePath(g, grid.corners(cell, 34));
        const [cx, cy] = grid.centre(cell);
        const face = g.createLinearGradient(cx, cy - grid.radius, cx, cy + grid.radius);
        face.addColorStop(0, (cell * 7) % 3 ? "#5e6e66" : "#66766c");
        face.addColorStop(1, "#46554f");
        g.fillStyle = face;
        g.fill();
        g.strokeStyle = "rgba(255,255,255,0.08)";
        g.lineWidth = 8;
        g.stroke();
        // Shared roads: whose side it is, in the colour of the seat that looks after it (yours brighter).
        const zone = zones?.[cell] ?? -1;
        if (zone >= 0 && lanes) {
          const owner = lanes.indexOf(zone);
          if (owner >= 0) {
            g.fillStyle = toneOf(TONES_BY_SEAT[owner % TONES_BY_SEAT.length]);
            g.globalAlpha = lanes[mySeat] === zone ? 0.2 : 0.09;
            g.fill();
            g.globalAlpha = 1;
          }
        }
      } else {
        const [x, y] = grid.corners(cell, 12)[0]!;
        g.fillStyle = (cell + Math.floor(cell / build.cols)) % 2 ? "#24482f" : "#214330";
        g.fillRect(x, y, build.cell - 24, build.cell - 24);
      }
    }
    };
    // Cobbles on hexes; the dirt road it always had on the Original's squares.
    const ink = grid.hex
      ? { shoulder: "#4a4038", dirt: "#8f8576", crown: "#a89d8c", rut: "rgba(60,52,44,0.5)", stone: "#5c5348", grass: "#2f6a38" }
      : { shoulder: "#5b4a33", dirt: "#cdb48a", crown: "#e4d2ae", rut: "rgba(91,74,51,0.5)", stone: "#6e5a40", grass: "#2f6a38" };
    // Every road, the lanes of a split too, layer by layer so junctions and branches run together.
    // A road that starts inside the field leaves another; one that doesn't run out past the bottom joins another.
    if (grid.hex) {
      // On hexes: the stone first, then the road over it, smooth, carried on off the top into the
      // caves and off the bottom under the gate. The hexes to build on are outlined over it all below.
      tiles();
      // Road the waves laid goes under the road, so the road runs on over where they meet.
      if (laid.size) paintLaidRoad(g, [...laid], (c) => roadCells.has(c), grid, roadHalf(build.cell, bulwarkLook().roadBend));
      paintRoads(g, reachOut(grid.roads, FH, 1500), build.cell, bulwarkLook().roadBend, ink, (r) => ({ start: r[0]![1] >= 0, end: r[r.length - 1]![1] <= FH }));
    } else {
      tiles();
      paintRoads(g, grid.roads, build.cell, bulwarkLook().roadBend, ink, (r) => ({ start: r[0]![1] >= 0, end: r[r.length - 1]![1] <= FH }));
    }
    if (grid.hex) {
      // Every hex that can be built on, outlined over the road where it swings over one, so which
      // they are is never in doubt.
      const free: number[] = [];
      for (let cell = 0; cell < build.cols * build.rows; cell++) if (!closed.has(cell) && !laid.has(cell) && !roadCells.has(cell)) free.push(cell);
      outlineBuildable(g, free, grid);
    } else
      for (const cell of laid) {
        tracePath(g, grid.corners(cell, 14));
        g.fillStyle = "#5b4a33";
        g.fill();
        tracePath(g, grid.corners(cell, 60));
        g.fillStyle = "#b39a70";
        g.fill();
      }
    // The ways in: on hexes, a cave each at the top, the road running up into it, lettered A, B, C;
    // on the Original's squares, the portal it always had.
    grid.entries.forEach((cell, i) => {
      const [x, y] = grid.centre(cell);
      if (grid.hex) {
        // Small enough to sit whole in the strip above the first row, on the field.
        g.save();
        g.translate(x, Math.max(300, y - grid.radius * 0.35));
        g.scale(0.56, 0.56);
        paintCaveMouth(g, 0, 0, String.fromCharCode(65 + i), x > FW / 2);
        g.restore();
        return;
      }
      const py = Math.max(150, y - grid.radius - 40);
      const glow = g.createRadialGradient(x, py, 20, x, py, 260);
      glow.addColorStop(0, "rgba(190,120,255,0.75)");
      glow.addColorStop(1, "rgba(120,60,200,0)");
      g.fillStyle = glow;
      g.fillRect(x - 260, py - 260, 520, 520);
      g.fillStyle = "#2a2140";
      g.strokeStyle = "#8b8f99";
      g.lineWidth = 26;
      g.beginPath();
      g.ellipse(x, py, 150, 110, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = "#b884ff";
      g.beginPath();
      g.ellipse(x, py, 105, 70, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#ff6b6b";
      g.font = "bold 150px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String.fromCharCode(65 + i), x + (x < FW / 2 ? 260 : -260), py + 40);
    });
    // The gate: a wall across the bottom with two towers and a door under the last hex.
    if (grid.exit >= 0) {
      const [x, y] = grid.centre(grid.exit);
      const top = y + grid.radius * 0.6;
      g.fillStyle = "#4b4f57";
      g.fillRect(x - 900, top + 60, 1800, FH - top);
      for (let i = -900; i < 900; i += 120) {
        g.fillStyle = "#5d626b";
        g.fillRect(x + i + 10, top, 90, 80);
      }
      for (const side of [-1, 1]) {
        g.fillStyle = "#5d626b";
        g.fillRect(x + side * 560 - 170, top - 60, 340, FH - top + 60);
        g.fillStyle = "#9b2c2c";
        g.fillRect(x + side * 560 - 50, top + 60, 100, 160);
      }
      if (grid.hex) {
        // A doorway the road runs on into: the arch shaded, not filled, so the road shows through
        // it, the portcullis up in its slot, timber round it and a torch each side.
        g.save();
        g.beginPath();
        g.moveTo(x - 220, FH);
        g.lineTo(x - 220, top + 150);
        g.arc(x, top + 150, 220, Math.PI, 0);
        g.lineTo(x + 220, FH);
        g.closePath();
        g.clip();
        // Through the gate: the road going on south, over the fields to the hills and a far town.
        const hz = top + 95;
        const sky = g.createLinearGradient(x, top - 100, x, hz);
        sky.addColorStop(0, "#8fb6d6");
        sky.addColorStop(1, "#f1dfb4");
        g.fillStyle = sky;
        g.fillRect(x - 240, top - 100, 480, hz - top + 100);
        g.fillStyle = "#6f8f6a";
        for (const [hx, hr] of [[-150, 120], [60, 150], [190, 90]] as const) {
          g.beginPath();
          g.ellipse(x + hx, hz + 10, hr, 46, 0, Math.PI, 0);
          g.fill();
        }
        const fields = g.createLinearGradient(x, hz, x, FH);
        fields.addColorStop(0, "#5f8a52");
        fields.addColorStop(1, "#3c6a38");
        g.fillStyle = fields;
        g.fillRect(x - 240, hz, 480, FH - hz);
        // Hedges across the fields, closer and further.
        g.strokeStyle = "#2f5a2c";
        g.lineWidth = 8;
        for (const [k, yy] of [hz + 18, hz + 45, hz + 90].entries()) {
          g.beginPath();
          g.moveTo(x - 240, yy);
          g.lineTo(x + 240, yy + (k % 2 ? 6 : -4));
          g.stroke();
        }
        g.fillStyle = "#a89d8c";
        g.beginPath();
        g.moveTo(x - 4, hz);
        g.lineTo(x + 4, hz);
        g.lineTo(x + 150, FH);
        g.lineTo(x - 150, FH);
        g.closePath();
        g.fill();
        g.strokeStyle = "rgba(60,52,44,0.5)";
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(x, hz + 6);
        g.lineTo(x, FH);
        g.stroke();
        // The far town: a roof or two and a spire, on the horizon.
        for (const [hx, w, h] of [[-120, 26, 22], [-92, 20, 30], [110, 24, 20]] as const) {
          g.fillStyle = "#d8c8a8";
          g.fillRect(x + hx, hz - h, w, h);
          g.fillStyle = "#9b4a3a";
          g.beginPath();
          g.moveTo(x + hx - 4, hz - h);
          g.lineTo(x + hx + w / 2, hz - h - 14);
          g.lineTo(x + hx + w + 4, hz - h);
          g.fill();
        }
        g.fillStyle = "#c8b898";
        g.fillRect(x - 60, hz - 56, 10, 56);
        const shade = g.createLinearGradient(x, top - 80, x, FH);
        shade.addColorStop(0, "rgba(10,8,6,0.35)");
        shade.addColorStop(0.3, "rgba(10,8,6,0.05)");
        shade.addColorStop(1, "rgba(10,8,6,0.15)");
        g.fillStyle = shade;
        g.fillRect(x - 240, top - 100, 480, FH - top + 100);
        // The portcullis' teeth, up.
        g.fillStyle = "#2c3038";
        for (let i = -3; i <= 3; i++) g.fillRect(x + i * 56 - 9, top - 70, 18, 150);
        g.fillRect(x - 210, top + 60, 420, 22);
        g.restore();
        g.strokeStyle = "#8a5a2c";
        g.lineWidth = 34;
        g.beginPath();
        g.moveTo(x - 220, FH);
        g.lineTo(x - 220, top + 150);
        g.arc(x, top + 150, 220, Math.PI, 0);
        g.lineTo(x + 220, FH);
        g.stroke();
        for (const side of [-1, 1]) {
          const tx = x + side * 310;
          const glow = g.createRadialGradient(tx, top + 140, 6, tx, top + 140, 150);
          glow.addColorStop(0, "rgba(255,200,110,0.8)");
          glow.addColorStop(1, "rgba(255,160,60,0)");
          g.fillStyle = glow;
          g.fillRect(tx - 150, top - 10, 300, 300);
          g.fillStyle = "#3a2a1a";
          g.fillRect(tx - 12, top + 150, 24, 80);
          g.fillStyle = "#ffb347";
          g.fillRect(tx - 18, top + 115, 36, 45);
        }
      } else {
        g.fillStyle = "#2a1d12";
        g.beginPath();
        g.moveTo(x - 200, FH);
        g.lineTo(x - 200, top + 140);
        g.arc(x, top + 140, 200, Math.PI, 0);
        g.lineTo(x + 200, FH);
        g.fill();
        g.fillStyle = "#ffb347";
        for (const side of [-1, 1]) g.fillRect(x + side * 290 - 18, top + 120, 36, 60);
      }
    }
    g.restore();
    return ground;
  }

  // Glowing dots are drawn once and stamped: hundreds of bullets a frame have to be cheap.
  const stamps = new Map<string, HTMLCanvasElement>();
  /** Tower of Ryan's meteors: scorched ground where they landed, fading. And until when the blizzard whitens the field (ms). */
  let craters: { x: number; y: number; life: number }[] = [];
  let frostUntil = 0;
  // ---- Tower of Ryan's looks over a run (tower/looks.ts, tower/paint2d.ts) ----
  /** The wear on the board, and the layer it's painted on (again only when it changes). */
  const wear = new Wear();
  let wearLayer: HTMLCanvasElement | null = null;
  let wearPainted = -1;
  let wearKey = "";
  /** The creeps last drawn (for what came apart where), and where each was (which way it's going). */
  let lastCreeps: { id: number; kind: string; x: number; y: number; r: number; tone: string; label?: string }[] = [];
  const creepWas = new Map<number, [number, number, number]>();
  /** Bits flying: creeps come apart, towers sold. */
  let bits: Bit[] = [];
  /** Until when (ms) a big moment slows the game. */
  let slowUntil = 0;
  /** Things through the gate this game: its cracks. */
  let gateCracks = 0;
  /** When each tower went up (ms), by where, for its scaffolding. */
  const buildingAt = new Map<string, number>();
  /** The next wave, as last seen, for its intro when it comes; and the intro showing. */
  let comingSeen: { kind: string; count: number; tone: string; label?: string }[] = [];
  let intro: { coming: typeof comingSeen; at: number } | null = null;
  /** Where each tower is looking while it has nothing to shoot, and when its aim last changed. */
  const idleAim = new Map<number, { shown: number; was: number; still: number }>();
  /** The turf round the board's edge: tufts that lean with the wind. */
  let edge: ReturnType<typeof edgeScenery> | null = null;
  let edgeKey = "";
  /** Puddles, on the road, for the rain. */
  let puddles: [number, number][] = [];
  /** The most lives seen this game, for how low they are. */
  let livesMax = 0;
  /** Tower of Ryan's spikes, by where they are: when they last stabbed (ms), for them to flash up. */
  const stabbedAt = new Map<string, number>();
  /**
   * Tower of Ryan over everything on the board: bits flying, the weather, the hour (its colour, and
   * in the dark the torches), the edge pulsing red when lives run low, and the wave's intro. `over3d`:
   * drawn over the 3-D scene, which has its own light and weather, so only the bits that are the
   * screen's own (the danger, the intro).
   */
  function towerSky(view: ArcadeView, frame: number, over3d: boolean, project?: (x: number, y: number, lift?: number) => [number, number]) {
    const build = view.build;
    if (!build) return;
    const still = frozen();
    const wave = waveOf(view);
    const boss = /Boss/.test(view.stage ?? "");
    quality = frames.frame(performance.now());
    if (!over3d) {
      if (quality > 0) paintBits(ctx, bits);
      const grid = gridOf(build);
      paintWeather(ctx, (build as { weather?: { key: string } }).weather?.key, quality > 0 && rainy(wave), FW, FH, frame, still, puddles);
      const lamps: [number, number][] = build.built.filter((b) => b.key !== "wall" && b.key !== "trap").map((b) => grid.centre(b.row * build.cols + b.col));
      if (grid.exit >= 0) {
        const [gx, gy] = grid.centre(grid.exit);
        lamps.push([gx - 310, gy + grid.radius * 0.6 + 140], [gx + 310, gy + grid.radius * 0.6 + 140]);
      }
      for (const e of grid.entries) lamps.push(grid.centre(e));
      // The hour's colour always; the lamps' glow in the dark only while the device keeps up.
      paintDaylight(ctx, daylight(wave, boss), FW, FH, quality > 1 ? lamps : [], frame, still);
    } else if (project) {
      // Bits flying, over the 3-D field.
      for (const b of bits) {
        const [x, y] = project(b.x, b.y, b.z);
        ctx.globalAlpha = Math.min(1, (b.life / b.max) * 2);
        ctx.fillStyle = b.colour;
        ctx.fillRect(x - b.size / 2, y - b.size / 2, b.size, b.size);
      }
      ctx.globalAlpha = 1;
    }
    // Lives low: the edge pulsing red.
    livesMax = Math.max(livesMax, build.lives);
    const low = livesMax > 0 && build.lives > 0 ? Math.max(0, 1 - build.lives / Math.max(1, livesMax * 0.35)) : 0;
    paintDanger(ctx, FW, FH, low, frame, still);
    // The music, following the run.
    const light = daylight(wave, boss);
    towerMusic?.follow({ hour: light.name, boss: boss || view.things.some((t) => t.kind === "creep:boss"), streak: (build as { streak?: number }).streak ?? 0, danger: low, playing: !view.over && wave > 0 });
    // Shape cues over the creeps, for players who can't tell the colours apart.
    if (towerAids())
      for (const t of view.things) {
        if (!t.kind.startsWith("creep:") || t.mark === "under") continue;
        const gift = t.mark === "elite" ? labelOf(t) : undefined;
        const [x, y] = over3d && project ? project(t.x, t.y, t.r * 3.2) : [t.x, t.y - t.r - 190];
        paintCue(ctx, x, y, cueOf(t.kind.slice(6), gift), 110);
      }
    comingSeen = (build.next as { coming?: typeof comingSeen } | null)?.coming ?? comingSeen;
    // A new wave: what it brings, for a couple of seconds across the top.
    if (intro) {
      const t = (performance.now() - intro.at) / 2600;
      if (t >= 1) intro = null;
      else paintIntro(ctx, intro.coming, FW, FH * 0.2, t, toneOf);
    }
  }

  /** Tower of Ryan's wave, from the stage ("Wave 12 · Fog"); 0 before the first. */
  function waveOf(view: ArcadeView): number {
    const m = /Wave (\d+)/.exec(view.stage ?? "");
    return m ? Number(m[1]) : 0;
  }
  /** Tower of Ryan's road, as the hexes it runs over (laid road too), kept for a field. */
  let roadKept: { key: string; cells: Set<number> } | null = null;
  function towerRoad(build: NonNullable<ArcadeView["build"]>, grid: ReturnType<typeof gridOf>): Set<number> {
    const laid = siegeGround(build).laid;
    const key = `${build.closed.length}:${grid.entries.join(",")}:${laid.join(",")}:${(build.roads ?? [build.road]).map((r) => r.length).join(",")}`;
    if (roadKept?.key === key) return roadKept.cells;
    const cells = new Set<number>(laid);
    for (const r of build.roads ?? [build.road]) for (const [x, y] of r) {
      const c = grid.cellAt(x, y);
      if (c >= 0) cells.add(c);
    }
    roadKept = { key, cells };
    // Where it puddles in the rain: a few of its hexes, the same each time.
    const list = [...cells].sort((a, b) => a - b);
    puddles = list.filter((_, i) => (i * 7) % 5 === 1).slice(0, 10).map((c) => {
      const [x, y] = grid.centre(c);
      return [x + ((c * 37) % 160) - 80, y + ((c * 53) % 120) - 60] as [number, number];
    });
    return cells;
  }
  function stamp(colour: string, hollow: boolean) {
    const key = colour + (hollow ? "h" : "");
    let c = stamps.get(key);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(hollow ? 0.22 : 0.34, "#ffffff");
    grad.addColorStop(hollow ? 0.3 : 0.44, colour);
    grad.addColorStop(0.62, `${colour}aa`);
    grad.addColorStop(1, `${colour}00`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    stamps.set(key, c);
    return c;
  }

  /** Shitstorm's bullet: the dropping, in a light of the bullet's colour. */
  function stormBullet(colour: string) {
    const key = `${colour}s`;
    let c = stamps.get(key);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d")!;
    paintBulletGlow(g, 96);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = colour;
    g.fillRect(0, 0, 96, 96);
    g.globalCompositeOperation = "source-over";
    paintDropping(g, 48, 66, 20);
    stamps.set(key, c);
    return c;
  }

  function path(shape: Shape, x: number, y: number, r: number, turn = 0) {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    ctx.beginPath();
    shape.forEach(([px, py], i) => {
      const qx = x + (px * c - py * s) * r;
      const qy = y + (px * s + py * c) * r;
      if (i) ctx.lineTo(qx, qy);
      else ctx.moveTo(qx, qy);
    });
    ctx.closePath();
  }
  /** A dark body with a glowing outline in the thing's colour. */
  function solid(shape: Shape, x: number, y: number, r: number, colour: string, turn = 0) {
    const alpha = ctx.globalAlpha;
    path(shape, x, y, r, turn);
    ctx.fillStyle = "#0b1020";
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.11);
    ctx.strokeStyle = colour;
    ctx.shadowColor = colour;
    ctx.shadowBlur = r * 0.5;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = alpha * 0.28;
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.globalAlpha = alpha;
  }

  /** The words that float up from where something happened; `at` says where that is in the picture. */
  function sayWords(at: (x: number, y: number) => [number, number] = (x, y) => [x, y]) {
    for (const w of words) {
      const [x, y] = at(w.x, w.y);
      ctx.globalAlpha = Math.min(1, (w.life / w.max) * 2);
      ctx.fillStyle = w.colour;
      ctx.font = `700 ${w.big ? 330 : 190}px ${FONT}`;
      ctx.fillText(w.text, Math.max(900, Math.min(FW - 900, x)), y - (w.max - w.life) * 9);
    }
  }
  /** What is written across the field: the banner, the boss's bar, and the white of a flash. */
  /** A filled, outlined shape. */
  function shape2(c: CanvasRenderingContext2D, fill: string, ink: string, path: () => void, line = 10) {
    c.fillStyle = fill;
    c.strokeStyle = ink;
    c.lineWidth = line;
    c.beginPath();
    path();
    c.fill();
    c.stroke();
  }

  /** Ryan (Tower of Ryan's Wild): stout, bearded, gold-armoured, with a hammer he brings down when he hits. */
  function drawRyan(t: ArcadeView["things"][number], frame: number) {
    const ink = "#120a0a";
    const r = t.r;
    const slam = t.mark === "slam";
    const sway = frozen() ? 0 : Math.sin(frame / 8) * 10;
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(t.x, t.y + r * 0.85, r * 0.9, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cape.
    shape2(ctx, "#8a1f2c", ink, () => {
      ctx.moveTo(t.x - r * 0.55, t.y - r * 0.4);
      ctx.lineTo(t.x + r * 0.55, t.y - r * 0.4);
      ctx.lineTo(t.x + r * 0.75 + sway, t.y + r * 0.9);
      ctx.lineTo(t.x - r * 0.75 + sway, t.y + r * 0.9);
      ctx.closePath();
    });
    // Body in gold plate.
    shape2(ctx, "#ffd166", ink, () => ctx.roundRect(t.x - r * 0.55, t.y - r * 0.45, r * 1.1, r * 1.05, r * 0.3), 12);
    ctx.fillStyle = "#c9a13a";
    ctx.fillRect(t.x - r * 0.5, t.y + r * 0.1, r, r * 0.12);
    // Head, beard, a crown that's seen better days.
    shape2(ctx, "#f2c9a0", ink, () => ctx.arc(t.x, t.y - r * 0.7, r * 0.36, 0, Math.PI * 2));
    shape2(ctx, "#8a4a22", ink, () => {
      ctx.moveTo(t.x - r * 0.33, t.y - r * 0.62);
      ctx.quadraticCurveTo(t.x, t.y - r * 0.05, t.x + r * 0.33, t.y - r * 0.62);
      ctx.closePath();
    }, 8);
    shape2(ctx, "#ffd166", ink, () => {
      ctx.moveTo(t.x - r * 0.3, t.y - r * 0.95);
      for (let k = 0; k <= 4; k++) ctx.lineTo(t.x - r * 0.3 + k * r * 0.15, t.y - r * (k % 2 ? 1.05 : 1.22));
      ctx.lineTo(t.x + r * 0.3, t.y - r * 0.95);
      ctx.closePath();
    }, 8);
    // Grumpy brows.
    ctx.strokeStyle = ink;
    ctx.lineWidth = 10;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(t.x + side * r * 0.22, t.y - r * 0.85);
      ctx.lineTo(t.x + side * r * 0.06, t.y - r * 0.78);
      ctx.stroke();
    }
    // The hammer: up, or down on whatever he just hit.
    ctx.save();
    ctx.translate(t.x + r * 0.6, t.y - r * 0.1);
    ctx.rotate(slam ? 1.2 : -0.5 + sway / 200);
    ctx.fillStyle = "#6b4a2a";
    ctx.fillRect(-12, -r * 1.1, 24, r * 1.1);
    shape2(ctx, "#a9adb8", ink, () => ctx.roundRect(-r * 0.32, -r * 1.35, r * 0.64, r * 0.36, 12), 10);
    ctx.restore();
    ctx.fillStyle = "#ffd166";
    ctx.font = "800 90px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("RYAN", t.x, t.y + r * 1.15);
  }

  /** The nemesis (Wild): its name over it, and a top hat for every time it got through. */
  function drawNemesis(t: ArcadeView["things"][number], frame: number) {
    const hats = Math.max(1, Math.min(5, t.level ?? 1));
    const top = t.y - t.r * 0.95;
    for (let k = 0; k < hats; k++) {
      const y = top - k * 95;
      const tilt = frozen() ? 0 : Math.sin(frame / 10 + k) * 0.08;
      ctx.save();
      ctx.translate(t.x, y);
      ctx.rotate(tilt);
      shape2(ctx, "#1a1a22", "#000000", () => {
        ctx.rect(-55, -90, 110, 90);
      }, 6);
      shape2(ctx, "#1a1a22", "#000000", () => ctx.ellipse(0, 0, 100, 22, 0, 0, Math.PI * 2), 6);
      ctx.fillStyle = "#ff5a6e";
      ctx.fillRect(-55, -30, 110, 20);
      ctx.restore();
    }
    const y = top - hats * 95 - 40;
    ctx.font = "800 120px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 22;
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.strokeText(labelOf(t)!, t.x, y);
    ctx.fillStyle = "#ff8a8a";
    ctx.fillText(labelOf(t)!, t.x, y);
  }

  /** A meteor on its way down: rings closing on where it lands, and the rock coming down with its shadow growing. */
  function drawMeteor(t: ArcadeView["things"][number], frame: number) {
    const left = t.level ?? 0;
    const near = 1 - Math.min(1, left / 50);
    ctx.save();
    ctx.strokeStyle = "#ff9f43";
    ctx.lineWidth = 22;
    ctx.setLineDash([60, 40]);
    ctx.lineDashOffset = frozen() ? 0 : frame * 8;
    ctx.globalAlpha = 0.5 + 0.5 * near;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * (1 - near * 0.4), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(0,0,0,${0.15 + 0.35 * near})`;
    ctx.beginPath();
    ctx.ellipse(t.x, t.y, 120 + 220 * near, 60 + 110 * near, 0, 0, Math.PI * 2);
    ctx.fill();
    // The rock, falling in from up and to the right, with a tail of fire.
    const rx = t.x + left * 50;
    const ry = t.y - left * 90;
    const tail = ctx.createLinearGradient(rx, ry, rx + 500, ry - 900);
    tail.addColorStop(0, "rgba(255,200,90,0.9)");
    tail.addColorStop(1, "rgba(255,120,40,0)");
    ctx.strokeStyle = tail;
    ctx.lineWidth = 110;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + 500, ry - 900);
    ctx.stroke();
    shape2(ctx, "#5b4636", "#1a120c", () => ctx.arc(rx, ry, 110, 0, Math.PI * 2), 14);
    ctx.fillStyle = "#ffb86b";
    ctx.beginPath();
    ctx.arc(rx - 30, ry + 25, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Wild's elites: a ring in the colour of its gift, a bubble while its shield holds, and its gift's name small over it. */
  function drawElite(t: ArcadeView["things"][number], frame: number) {
    const name = labelOf(t) ?? "";
    const colour = ELITE_COLOURS[name] ?? "#ffffff";
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 20;
    ctx.globalAlpha = 0.8;
    ctx.setLineDash(name === "Swift" ? [50, 30] : []);
    ctx.lineDashOffset = frozen() ? 0 : -frame * 6;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r + 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (name === "Shielded" && (t.level ?? 0) > 0) {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r + 70, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = "800 80px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 16;
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    ctx.strokeText(name, t.x, t.y - t.r - 170);
    ctx.fillStyle = colour;
    ctx.fillText(name, t.x, t.y - t.r - 170);
    ctx.restore();
  }

  /** The weather of the wave (Wild): fog over everything, or a gold rush glinting at the edges. */
  function weatherOver(view: ArcadeView, frame: number) {
    const key = (view.build as { weather?: { key: string } } | undefined)?.weather?.key;
    if (key === "fog") {
      ctx.fillStyle = "rgba(220,228,236,0.28)";
      ctx.fillRect(0, 0, FW, FH);
      const drift = frozen() ? 0 : frame * 3;
      for (let k = 0; k < 9; k++) {
        const x = ((k * 1370 + drift) % (FW + 2000)) - 1000;
        const y = (k * 2311) % FH;
        const glow = ctx.createRadialGradient(x, y, 100, x, y, 1300);
        glow.addColorStop(0, "rgba(235,240,245,0.35)");
        glow.addColorStop(1, "rgba(235,240,245,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - 1300, y - 1300, 2600, 2600);
      }
    } else if (key === "rush") {
      const edge = ctx.createRadialGradient(FW / 2, FH / 2, FH * 0.35, FW / 2, FH / 2, FH * 0.75);
      edge.addColorStop(0, "rgba(255,209,102,0)");
      edge.addColorStop(1, `rgba(255,209,102,${0.22 + (frozen() ? 0 : 0.08 * Math.sin(frame / 8))})`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, FW, FH);
    } else if (key === "mum") {
      ctx.fillStyle = "rgba(255,138,216,0.07)";
      ctx.fillRect(0, 0, FW, FH);
    }
  }

  function hud(view: ArcadeView, frame: number) {
    if (!view.boss) Object.assign(bossNow, { there: false, pose: 0, anger: 0 });
    const W = canvas.width;
    const H = canvas.height;
    if (storm && view.banner === "Warning" && !view.over && !frozen()) {
      // A boss is coming: the edge of the field, red, in time with the word.
      const beat = 0.5 + 0.5 * Math.sin(frame / 4.8);
      const edge = ctx.createRadialGradient(FW / 2, FH / 2, FH * 0.36, FW / 2, FH / 2, FH * 0.72);
      edge.addColorStop(0, "rgba(255, 40, 70, 0)");
      edge.addColorStop(1, `rgba(255, 40, 70, ${0.2 + beat * 0.3})`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, FW, FH);
    }
    if (sweep > 0) {
      // A wave with nothing left: a line of gold goes up the field.
      const at = FH * (sweep / 46);
      const band = ctx.createLinearGradient(0, at - 500, 0, at + 500);
      band.addColorStop(0, "rgba(255, 209, 102, 0)");
      band.addColorStop(0.5, `rgba(255, 209, 102, ${0.5 * Math.min(1, sweep / 12)})`);
      band.addColorStop(1, "rgba(255, 209, 102, 0)");
      ctx.fillStyle = band;
      ctx.fillRect(0, at - 500, FW, 1000);
      if (!frozen()) sweep--;
      else sweep = 0;
    }
    if (view.banner && !view.over) {
      ctx.fillStyle = view.banner === "Warning" && frame % 30 < 15 ? "#ff5a6e" : "#ffffff";
      const banner = says(view.banner).toUpperCase();
      ctx.font = `700 560px ${FONT}`;
      // A long one is set smaller, to fit across.
      const fits = Math.min(1, (FW - 500) / Math.max(1, ctx.measureText(banner).width));
      if (fits < 1) ctx.font = `700 ${Math.floor(560 * fits)}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.globalAlpha = 0.9;
      ctx.fillText(banner, FW / 2, FH * 0.38);
      ctx.globalAlpha = 1;
    }
    if (view.boss) {
      // Tower of Ryan's caves are along the top: its bar goes a little lower, clear of them.
      const by = tower ? 760 : 330;
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      if (tower) ctx.fillRect(470, by - 40, FW - 940, 300);
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(500, by, FW - 1000, 90);
      ctx.fillStyle = "#ff3355";
      ctx.fillRect(500, by, ((FW - 1000) * view.boss.health) / 1000, 90);
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      for (const mark of [1 / 3, 2 / 3]) ctx.fillRect(500 + (FW - 1000) * mark - 8, by - 20, 16, 130);
      ctx.fillStyle = "#ffffff";
      ctx.font = `600 170px ${FONT}`;
      ctx.textAlign = "left";
      const theirs = storm ? PLACES[stormPlace(view.stage, stormLook().place)].boss : null;
      ctx.fillText((theirs ?? says(view.boss.name)).toUpperCase(), 500, by + 210);
    }
    if (storm && !view.over) {
      // A new place: its name, for a few seconds, under where a banner goes.
      const place = stormPlace(view.stage, stormLook().place);
      if (place !== titled) {
        if (titled) sfx("flyby", 0.4, { jitter: 0 });
        titled = place;
        titledAt = frame;
      }
      const shown = frame - titledAt;
      if (shown >= 0 && shown < 200) {
        const number = stormStageNumber(place);
        ctx.globalAlpha = Math.min(1, shown / 12, (200 - shown) / 40) * 0.92;
        ctx.textAlign = "center";
        ctx.fillStyle = `rgb(${PLACES[place].seam.join(",")})`;
        if (number) {
          ctx.font = `600 200px ${FONT}`;
          ctx.fillText(`STAGE ${number}`, FW / 2, FH * 0.5);
        }
        ctx.fillStyle = "#ffffff";
        const name = PLACES[place].name.toUpperCase();
        ctx.font = `700 330px ${FONT}`;
        const fits = Math.min(1, (FW - 600) / Math.max(1, ctx.measureText(name).width));
        if (fits < 1) ctx.font = `700 ${Math.floor(330 * fits)}px ${FONT}`;
        ctx.fillText(name, FW / 2, FH * 0.5 + 380);
        ctx.globalAlpha = 1;
      }
    } else if (view.over) titled = null;
    if (splats.length) drawSplats();
    if (flash > 0.01) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgba(255,255,255,${frozen() ? flash * 0.2 : flash * 0.6})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  return {
    resize() {
      const box = canvas.parentElement?.getBoundingClientRect();
      if (!box || !box.width || !box.height) return;
      const w = Math.min(box.width, (box.height * FW) / FH);
      const h = (w * FH) / FW;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      scale = canvas.width / FW;
    },
    pace() {
      return performance.now() < slowUntil ? 0.3 : 1;
    },
    reset() {
      newestBullet = -1;
      towerMusic?.stop();
      wear.clear();
      bits = [];
      gateCracks = 0;
      buildingAt.clear();
      intro = null;
      comingSeen = [];
      idleAim.clear();
      lastCreeps = [];
      creepWas.clear();
      livesMax = 0;
      slowUntil = 0;
      flecks = [];
      sweep = 0;
      Object.assign(bossNow, { there: false, hit: 0, pose: 0, anger: 0 });
      beams = [];
      sparks = [];
      rings = [];
      words = [];
      fuses = [];
      splats = [];
      holes = [];
      moleRuns = [];
      shake = flash = streak = run = runLeft = 0;
    },
    hear(events, quiet, me = 0) {
      if (towerSfx && !quiet) towerSfx.hear(events, FW, me);
      mySeat = me;
      if (tower) {
        wear.hear(events);
        for (const e of events) {
          if (e.kind === "pop" || e.kind === "boss-down") {
            // What came apart: the creep last seen nearest the spot, in its own way.
            let who: (typeof lastCreeps)[number] | undefined;
            let best = 400 * 400;
            for (const c of lastCreeps) {
              const d = (c.x - e.x) ** 2 + (c.y - e.y) ** 2;
              if (d < best) (best = d), (who = c);
            }
            if (who && bits.length < (quality > 1 ? 400 : 120) && !frozen()) bits.push(...deathBits(who.kind, e.x, e.y, who.r, toneOf(who.tone), who.label));
            if (e.kind === "boss-down") slowUntil = performance.now() + 260;
          } else if ((e.kind === "snipe" || e.kind === "meteor-hit") && ((e as { hurt?: number }).hurt ?? 0) > 0) {
            // A big hit, in big numbers (games 0.1.53 says how big): a meteor's whatever it did, a sniper's when it really hurt.
            const n = (e as { hurt?: number }).hurt!;
            if (e.kind === "meteor-hit" || n >= 250) {
              const [hx, hy] = e.kind === "snipe" && e.to ? e.to : [e.x, e.y];
              if (words.length < 40) words.push({ x: hx, y: hy - 200, text: n.toLocaleString("en-GB"), life: 70, max: 70, big: true, colour: e.kind === "meteor-hit" ? "#ff9f43" : "#ffe08a" });
            }
            if (e.kind === "meteor-hit") slowUntil = performance.now() + 240;
          } else if (e.kind === "sold") {
            if (bits.length < 400 && !frozen()) bits.push(...sellBits(e.x, e.y));
          } else if (e.kind === "built") buildingAt.set(`${Math.round(e.x)}|${Math.round(e.y)}`, performance.now());
          else if (e.kind === "leak" && (e.amount ?? 0) > 0) gateCracks++;
          else if (e.kind === "wave") {
            if (e.amount === 1) {
              wear.clear();
              gateCracks = 0;
              livesMax = 0;
            }
            if (comingSeen.length) intro = { coming: comingSeen, at: performance.now() };
          }
        }
      }
      for (const e of events) {
        switch (e.kind) {
          case "boom":
            if (!bang(e.x, e.y, 0.5)) {
              burst(e.x, e.y, 9, "#ffb347", 70, 22);
              ring(e.x, e.y, 80, 26, 12, "#ffd9a0");
            } else shake = Math.max(shake, 4);
            if (storm) tally(e.x, e.y, quiet);
            if (!quiet) {
              if (!sfx(voice("kill", "explodeSmall"), 0.26, { jitter: 0.14, gap: 0.04 })) crash(0.16, 0.07);
              if (storm) blip(150, 0.12, "sine", 0.07, -90);
            }
            break;
          case "big-boom":
            if (!bang(e.x, e.y, 1.05)) {
              burst(e.x, e.y, 26, "#ff8a3d", 110, 34);
              ring(e.x, e.y, 120, 46, 18, "#fff0c8");
            } else {
              burst(e.x, e.y, 22, "#fff3c4", 150, 26);
              flash = Math.max(flash, 0.18);
            }
            shake = Math.max(shake, storm ? 16 : 10);
            if (storm) tally(e.x, e.y, quiet);
            if (!quiet) {
              if (!sfx(voice("bigKill", "explodeSmall"), 0.5, { rate: 0.62, jitter: 0.08 })) crash(0.4, 0.14);
              sfx("hull", 0.3);
              // The thump under it, which is what makes it a big one.
              if (storm) blip(90, 0.45, "sine", 0.2, -55);
            }
            break;
          case "boss-down":
            if (!bang(e.x, e.y, 2.3)) {
              burst(e.x, e.y, 90, "#ffd166", 170, 60);
              burst(e.x, e.y, 60, "#ff5a6e", 120, 70);
              ring(e.x, e.y, 200, 90, 40, "#ffffff");
            }
            shake = 34;
            flash = 1;
            if (storm) {
              // The fan comes apart bang by bang, and then all at once; and some of it reaches you.
              const wide = (e.amount ?? 600) * 0.9;
              for (let i = 1; i <= 8; i++) fuses.push({ x: e.x + (Math.random() - 0.5) * 2 * wide, y: e.y + (Math.random() - 0.5) * 2 * wide, ticks: i * 7, scale: 0.8 + Math.random() * 0.6, quiet });
              fuses.push({ x: e.x, y: e.y, ticks: 64, scale: 3, quiet });
              splatter(FW / 2, FH / 2, 7, Math.max(FW, FH));
            }
            if (!quiet && !tower) {
              if (!sfx("explodeBoss", 0.7, { jitter: 0 })) {
                crash(1.4, 0.25);
                blip(110, 1.2, "sawtooth", 0.08, -70);
              }
              if (storm) blip(70, 0.9, "sine", 0.24, -38);
            }
            break;
          case "down":
            burst(e.x, e.y, 40, "#9fe3ff", 120, 40);
            ring(e.x, e.y, 100, 60, 22, "#9fe3ff");
            if (storm) {
              bang(e.x, e.y, 1.15);
              run = runLeft = 0;
              // It got you: and you can see what with.
              if (e.seat === me) splatter(e.x, e.y - 900, 5, 2600);
            }
            shake = 20;
            flash = 0.5;
            if (e.seat === me) streak = 0;
            if (!quiet) {
              if (!sfx(voice("hit", "hull"), 0.6)) {
                crash(0.7, 0.2);
                blip(300, 0.6, "sawtooth", 0.08, -250);
              }
              if (e.seat === me) sfx("drain", 0.35);
              if (storm) blip(180, 0.22, "sine", 0.16, -140);
            }
            break;
          case "bomb":
            ring(e.x, e.y, 200, 170, 50, "#ffffff");
            if (storm) {
              ring(e.x, e.y, 120, 130, 50, "#9fe3ff");
              ring(e.x, e.y, 60, 90, 50, "#4cc9ff");
              burst(e.x, e.y, 60, "#9fe3ff", 190, 44);
              // A flush cleans the glass too.
              for (const p of splats) p.life = Math.min(p.life, 14);
            }
            flash = 0.7;
            shake = 14;
            if (!quiet) {
              if (!sfx(voice("flush", "emp"), 0.6, { jitter: 0 })) {
                crash(1.0, 0.2);
                blip(80, 0.9, "sine", 0.15, 300);
              }
              sfx("overdrive", 0.3, { jitter: 0 });
              // And the water going down after it.
              if (storm) setTimeout(() => blip(520, 0.7, "sine", 0.05, -430), 220);
            }
            break;
          case "fizz":
            if (sparks.length < 700) sparks.push({ x: e.x, y: e.y, vx: 0, vy: -8, life: 14, max: 14, colour: "#bfe9ff", size: 55 });
            break;
          case "hit":
            if (sparks.length < 700) burst(e.x, e.y, 1, "#ffffff", 40, 8);
            // A hit on a painted boss lights it up.
            if (bossNow.there && Math.abs(e.x - bossNow.x) < bossNow.r * 1.3 && Math.abs(e.y - bossNow.y) < bossNow.r * 1.6) bossNow.hit = 1;
            break;
          case "split":
            burst(e.x, e.y, 14, "#ff8ad8", 120, 22);
            ring(e.x, e.y, 60, 40, 14, "#ff8ad8");
            if (!quiet) sfx("shieldHit", 0.32, { rate: 1.15, jitter: 0.08, pan: side(e.x) });
            break;
          case "boss-pose": {
            // What the boss is doing, as the game says: the pose is held, and some of them are heard.
            bossNow.doing = e.text ?? "";
            bossNow.pose = e.amount ?? 30;
            const audit = turning?.place === "redtape";
            if (e.text === "slam") {
              ring(e.x, e.y, 300, 110, 24, "#ff1e42");
              burst(e.x, e.y, 40, "#ff5e7e", 240, 30);
              shake = Math.max(shake, 26);
              if (!quiet && !(audit && sfx("auditStamp", 0.6, { jitter: 0, pan: side(e.x) }))) sfx("explodeBoss", 0.35, { rate: 0.8, jitter: 0, pan: side(e.x) });
            } else if (!quiet && audit && (e.text === "stamp" || e.text === "charge")) sfx("auditShredder", 0.4, { jitter: 0, pan: side(e.x) });
            else if (!quiet && audit && e.text === "laser") sfx("auditPurge", 0.55, { jitter: 0 });
            else if (!quiet && (e.text === "charge" || e.text === "drill" || e.text === "bank" || e.text === "dash")) sfx("dash", 0.35, { jitter: 0.05, pan: side(e.x) });
            else if (!quiet && (e.text === "burst" || e.text === "storm" || e.text === "overdrive")) sfx("emp", 0.3, { jitter: 0.05 });
            break;
          }
          case "hazard": {
            // What the stage throws in: the alarm, and a word for it.
            const what = hazardArt(e.text ?? "", turning?.place);
            if (!quiet) sfx("alarm", 0.3, { jitter: 0, gap: 0.6 });
            if (what && words.length < 40) words.push({ x: FW / 2, y: FH * 0.3, text: what.words.toUpperCase(), life: 110, max: 110, big: true, colour: "#ff8a8a" });
            break;
          }
          case "burst":
            ring(e.x, e.y, 120, (e.amount ?? 900) / 14, 14, "#ffd166");
            burst(e.x, e.y, 34, "#ff9f43", 170, 26);
            shake = Math.max(shake, 12);
            if (!quiet) sfx("explodeBoss", 0.3, { rate: 1.5, jitter: 0.06, pan: side(e.x) });
            break;
          case "shield":
            ring(e.x, e.y, 520, -18, 14, "#7fe9ff");
            if (!quiet) sfx("recharge", 0.35, { jitter: 0, pan: side(e.x) });
            break;
          case "shield-down":
            ring(e.x, e.y, 200, 40, 16, "#7fe9ff");
            burst(e.x, e.y, 22, "#7fe9ff", 150, 22);
            flash = Math.max(flash, 0.2);
            if (!quiet) sfx("shieldHit", 0.5, { rate: 0.8, jitter: 0, pan: side(e.x) });
            break;
          case "repair":
            if (!quiet) sfx("comboUp", 0.35, { jitter: 0 });
            break;
          case "implode":
            // A well going, and the bullets round it with it.
            ring(e.x, e.y, e.amount ?? 1700, -((e.amount ?? 1700) / 22), 20, "#c9a0ff");
            burst(e.x, e.y, 30, "#c9a0ff", 150, 30);
            shake = Math.max(shake, 14);
            flash = Math.max(flash, 0.25);
            if (!quiet) {
              sfx("emp", 0.4, { rate: 1.2, jitter: 0.03, pan: side(e.x) });
              sfx("drain", 0.3, { rate: 0.7, jitter: 0.03 });
            }
            break;
          case "graze":
            burst(e.x, e.y, 2, "#ffffff", 50, 10);
            if (!quiet && e.seat === me && !sfx("dash", 0.14, { gap: 0.22, jitter: 0.12 })) blip(1900, 0.03, "square", 0.012);
            break;
          case "medal":
            streak++;
            // Each one in a row is a little higher than the last.
            if (!quiet && !sfx(voice("pickup", "pickup"), 0.2, { rate: 0.9 + Math.min(12, streak) * 0.035, jitter: 0, gap: 0.03 })) blip(660 + Math.min(12, streak) * 70, 0.09, "triangle", 0.06);
            break;
          case "medal-lost":
            streak = 0;
            if (!quiet && !sfx("drain", 0.22)) blip(220, 0.3, "sawtooth", 0.05, -120);
            break;
          case "power":
          case "bomb-up":
            if (!quiet && !sfx(e.kind === "power" ? "recharge" : "start", 0.4, { jitter: 0 })) notes([520, 780], 70, 0.1);
            break;
          case "extend":
          case "perfect":
            if (e.kind === "perfect") sweep = 46;
            if (!quiet && !sfx("fanfare", 0.45, { jitter: 0 }) && e.kind === "extend") notes([523, 659, 784, 1046]);
            break;
          case "boss":
            if (!quiet) {
              if (!sfx(voice("boss", "bossRoar"), 0.55, { jitter: 0 })) {
                blip(140, 0.5, "sawtooth", 0.08);
                setTimeout(() => blip(140, 0.5, "sawtooth", 0.08), 600);
              } else setTimeout(() => sfx("alarm", 0.35, { jitter: 0 }), 900);
            }
            break;
          case "dive":
            if (!quiet && !sfx("lock", 0.2, { gap: 0.25 })) blip(900, 0.18, "sawtooth", 0.025, -600);
            break;
          case "shoot":
            if (!quiet && e.seat === me && !shotSound(e.x)) blip(1250, 0.03, "square", 0.008, -500);
            break;
          // A game that builds: shots go from a tower to what it hit.
          case "shot":
            beam(e, "line", 5);
            // Darts fire all the time: short, quiet, never more than about sixteen a second.
            if (!quiet && !tower) blip(880, 0.025, "square", 0.006, -300);
            break;
          case "bolt":
            beam(e, "line", 9);
            break;
          case "snipe":
            beam(e, "line", 12);
            if (!quiet && !tower) blip(240, 0.14, "sawtooth", 0.035, -150);
            break;
          case "zap":
            beam(e, "bolt", 7);
            if (!quiet && !tower) blip(1500, 0.05, "sawtooth", 0.008, 600);
            break;
          case "shell":
            beam(e, "lob", 9, e.amount ?? 500);
            if (e.to && !bang(e.to[0], e.to[1], 1)) {
              ring(e.to[0], e.to[1], 60, (e.amount ?? 500) / 9, 9, "#ffb347");
              burst(e.to[0], e.to[1], 7, "#ffb347", 60, 16);
            } else if (e.to) shake = Math.max(shake, 8);
            if (!quiet && !tower) crash(0.22, 0.06);
            break;
          case "frost":
            if (rings.length < 60) ring(e.x, e.y, 80, (e.amount ?? 1000) / 14, 14, "#8fe9ff");
            break;
          case "pop":
            if (!bang(e.x, e.y, 0.62)) burst(e.x, e.y, 6, toneOf(e.tone), 55, 16);
            if (!quiet && !tower) blip(520, 0.05, "triangle", 0.02, -200);
            break;
          case "leak":
            bang(e.x, e.y, 0.85);
            flash = Math.max(flash, 0.35);
            shake = Math.max(shake, 12);
            if (!quiet && !tower) blip(160, 0.35, "sawtooth", 0.08, -80);
            break;
          case "built":
          case "upgraded":
            ring(e.x, e.y, 60, 30, 12, toneOf(e.tone));
            if (!quiet && !tower) notes(e.kind === "built" ? [440, 660] : [520, 780, 1040], 60, 0.09);
            break;
          case "sold":
            if (!quiet && !tower) notes([660, 440], 60, 0.09);
            break;
          case "nope":
            if (!quiet && e.seat === me && !tower) blip(140, 0.12, "square", 0.04);
            break;
          case "wave":
            // A boss every tenth wave: the siren for that one.
            if (!quiet && !tower) notes([330, 330, 440], 120, 0.12);
            break;
          // Tower of Ryan's Siege: towers hit and knocked down, and road laid.
          case "meteor-hit":
            bang(e.x, e.y, 1.6);
            burst(e.x, e.y, 40, "#ff9f43", 160, 34);
            burst(e.x, e.y, 20, "#5b4636", 90, 40);
            ring(e.x, e.y, 200, 1400, 26, "#ffb86b");
            shake = Math.max(shake, 24);
            flash = Math.max(flash, 0.35);
            craters.push({ x: e.x, y: e.y, life: 600 });
            break;
          case "blizzard":
            frostUntil = performance.now() + 4000;
            flash = Math.max(flash, 0.3);
            break;
          case "promoted":
            for (let k = 0; k < 3; k++) ring(e.x, e.y, 80, 420, 14 + k * 6, "#ffd166");
            burst(e.x, e.y - 150, 16, "#ffd166", 110, 26);
            break;
          case "enraged":
            ring(e.x, e.y, 120, 900, 30, "#ff3b4e");
            shake = Math.max(shake, 18);
            break;
          case "contract-paid":
            burst(e.x, e.y, 30, "#ffd166", 140, 30);
            break;
          case "spikes":
            stabbedAt.set(`${e.x}|${e.y}`, performance.now());
            if (rings.length < 60) burst(e.x, e.y, 4, "#f2f4f8", 70, 12);
            break;
          case "mined":
            burst(e.x, e.y - 120, 8, "#ffd166", 90, 18);
            break;
          case "unshield":
            ring(e.x, e.y, 60, 160, 16, "#7df9ff");
            break;
          case "struck":
            if (e.to) burst(e.to[0], e.to[1], 5, "#ffd9a0", 60, 14);
            if (!quiet && !tower) blip(200, 0.08, "square", 0.03, -80);
            break;
          case "tower-down":
            bang(e.x, e.y, 0.9);
            burst(e.x, e.y, 24, toneOf(e.tone), 110, 30);
            ring(e.x, e.y, 120, 50, 18, "#ffd9a0");
            shake = Math.max(shake, 14);
            if (!quiet && !tower) crash(0.5, 0.14);
            break;
          case "roadworks":
            if (rings.length < 60) ring(e.x, e.y, 60, 20, 18, "#cdb48a");
            if (!quiet && !tower) blip(330, 0.1, "triangle", 0.02, -60);
            break;
          case "laid":
            burst(e.x, e.y, 10, "#cdb48a", 70, 18);
            if (!quiet && !tower) crash(0.12, 0.05);
            break;
          // A game with a market: taps, purchases, and the golden chip.
          case "tap":
            bump = 1;
            if (!quiet && e.seat === me) blip(700 + Math.random() * 120, 0.035, "triangle", 0.03, -250);
            break;
          case "buy":
            if (!quiet) notes([520, 700], 50, 0.07);
            break;
          case "boost":
            if (!quiet) notes([520, 780, 1040], 60, 0.09);
            break;
          case "golden":
            ring(e.x, e.y, 60, 40, 20, "#ffd166");
            if (!quiet) notes([1320, 1760, 2090], 70, 0.1);
            break;
          case "frenzy":
          case "lucky":
            burst(e.x, e.y, 40, "#ffd166", 120, 40);
            ring(e.x, e.y, 100, 80, 24, "#ffd166");
            flash = Math.max(flash, 0.35);
            if (!quiet) notes([660, 880, 1100, 1320, 1760], 60, 0.12);
            break;
          case "cashout":
            burst(e.x, e.y, 80, "#b08cff", 150, 60);
            flash = 0.8;
            if (!quiet) notes([523, 659, 784, 1046, 1318, 1568], 80, 0.16);
            break;
          case "send":
          case "pay":
          case "interest":
            if (!quiet && !tower) blip(990, 0.08, "triangle", 0.04);
            break;
          // Tower of Ryan's Wild: everything new shows here; its sounds are tower/sfx.ts's.
          case "burrow":
          case "surface":
            if (holes.length < 40) holes.push({ x: e.x, y: e.y, life: 60 * 20, seed: Math.round(e.x * 7 + e.y * 3) });
            burst(e.x, e.y, 14, "#8a6a44", 90, 22);
            ring(e.x, e.y, 80, 24, 14, "#a0703f");
            break;
          case "heal":
            ring(e.x, e.y, 120, 30, 16, "#a6f05a");
            burst(e.x, e.y, 5, "#d8ffb0", 40, 20);
            break;
          case "steal":
            burst(e.x, e.y, 10, "#ffd166", 90, 26);
            break;
          case "pouch":
            burst(e.x, e.y, 22, "#ffd166", 120, 30);
            ring(e.x, e.y, 80, 40, 18, "#ffd166");
            break;
          case "splitter":
            burst(e.x, e.y, 16, "#9b6bff", 120, 22);
            ring(e.x, e.y, 60, 40, 14, "#c9b0ff");
            break;
          case "slam":
            ring(e.x, e.y, 200, 70, 16, "#ffd166");
            burst(e.x, e.y + 100, 12, "#cdb48a", 100, 18);
            shake = Math.max(shake, 6);
            break;
          case "nemesis":
            ring(e.x, e.y, 200, 60, 30, "#ff5a6e");
            break;
          case "nemesis-down":
            burst(e.x, e.y, 50, "#ffd166", 160, 44);
            ring(e.x, e.y, 160, 80, 30, "#ffffff");
            flash = Math.max(flash, 0.4);
            break;
          case "quake":
            shake = Math.max(shake, 40);
            for (let k = 0; k < 8; k++) burst(Math.random() * FW, Math.random() * FH, 6, "#8a6a44", 80, 24);
            break;
          case "rush":
          case "cleared":
          case "mutator":
            flash = Math.max(flash, 0.35);
            burst(FW / 2, FH / 2, 40, "#ffd166", 200, 40);
            break;
          case "mum":
          case "fog":
          case "offer":
          case "raid":
          case "out":
          case "upkeep":
          case "grumble":
            break;
        }
        // Someone else's refusal is theirs to read.
        if (e.kind === "nope" && e.seat !== me) continue;
        if (e.text && words.length < 40 && e.kind !== "boom" && e.kind !== "hazard" && e.kind !== "boss-pose") {
          const big = e.kind === "perfect" || e.kind === "extend" || e.kind === "medal-lost" || ["quake", "fog", "rush", "mum", "offer", "mutator", "cleared", "out"].includes(e.kind);
          const wild = ["quake", "fog", "rush", "mum", "offer", "mutator", "cleared", "nemesis", "nemesis-down", "raid", "out", "grumble", "upkeep", "blizzard", "promoted", "enraged", "contract", "contract-paid", "contract-broken", "streak", "streak-lost"].includes(e.kind);
          const colour =
            e.kind === "medal" || e.kind === "pop" || e.kind === "sold" || e.kind === "pay" || e.kind === "interest" || e.kind === "send" || e.kind === "pouch" || e.kind === "mutator" || e.kind === "cleared" || e.kind === "grumble" || e.kind === "promoted" || e.kind === "contract" || e.kind === "contract-paid" || e.kind === "streak"
              ? "#ffd166"
              : e.kind === "medal-lost" || e.kind === "leak" || e.kind === "nope" || e.kind === "tower-down" || e.kind === "steal" || e.kind === "raid" || e.kind === "out" || e.kind === "nemesis" || e.kind === "enraged" || e.kind === "contract-broken" || e.kind === "streak-lost"
                ? "#ff8a8a"
                : "#ffffff";
          const slow = big || wild || e.kind === "pay" || e.kind === "interest" || e.kind === "send" || e.kind === "nope" || e.kind === "frenzy" || e.kind === "lucky" || e.kind === "cashout";
          words.push({ x: e.x, y: e.y, text: says(e.text), life: slow ? 110 : 46, max: slow ? 110 : 46, big, colour });
        }
      }
    },
    settle() {
      if (bits.length) bits = stepBits(bits);
      holes = holes.filter((h) => --h.life > 0);
      craters = craters.filter((c) => --c.life > 0);
      moleRuns = moleRuns.filter((r) => --r.life > 0);
      sparks = sparks.filter((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.94;
        p.vy *= 0.94;
        if (p.kind === "fire") p.vy -= 1.2;
        else if (p.kind === "smoke") p.vy -= 0.35;
        return --p.life > 0;
      });
      rings = rings.filter((r) => {
        r.r += r.grow;
        return --r.life > 0;
      });
      words = words.filter((w) => --w.life > 0);
      beams = beams.filter((b) => --b.life > 0);
      if (runLeft > 0 && --runLeft === 0) run = 0;
      fuses = fuses.filter((f) => {
        if (--f.ticks > 0) return true;
        bang(f.x, f.y, f.scale);
        burst(f.x, f.y, Math.round(14 * f.scale), "#fff3c4", 140, 26);
        shake = Math.max(shake, 10 * f.scale);
        if (f.scale > 2) flash = 1;
        if (!f.quiet) {
          if (f.scale > 2) {
            if (!sfx("explodeBoss", 0.8, { rate: 0.85, jitter: 0 })) crash(0.3 * f.scale, 0.25);
            sfx("emp", 0.35, { jitter: 0 });
          } else if (!sfx("explodeSmall", 0.4, { rate: 0.8, jitter: 0.15 })) crash(0.3 * f.scale, Math.min(0.25, 0.1 * f.scale));
          blip(110 - 12 * f.scale, 0.3 * f.scale, "sine", 0.16, -50);
        }
        return false;
      });
      splats = splats.filter((p) => {
        if (!frozen()) p.run += p.r * 0.012;
        return --p.life > 0;
      });
      shake *= 0.86;
      flash *= 0.86;
      bump *= 0.8;
    },
    drawOverlay(view, frame, project) {
      hearBullets(view);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      // How much is left of anything that has been hurt, over its head.
      for (const t of view.things) {
        if (t.health === undefined || t.health >= 1000) continue;
        const foe = t.kind.startsWith("foe:");
        if ((!foe && !t.kind.startsWith("creep:") && !t.kind.startsWith("tower:")) || t.kind.endsWith(":boss")) continue;
        const [x, y] = project(t.x, t.y - (foe ? t.r : 0), foe ? 300 : t.kind === "creep:flyer" ? 900 : t.r * 3);
        const w = Math.max(170, t.r * 1.7);
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(x - w / 2 - 6, y - 76, w + 12, 44);
        ctx.fillStyle = t.health > 500 ? "#5ee6a0" : t.health > 250 ? "#ffd166" : "#ff5a6e";
        ctx.fillRect(x - w / 2, y - 70, (w * t.health) / 1000, 32);
      }
      // Tower of Ryan over the 3-D field: meteors on their way down (a ring on the ground closing on
      // where it lands, the rock coming down to it), and the stripes veteran towers have earned.
      for (const t of view.things) {
        if (t.kind === "fx:meteor") {
          const left = t.level ?? 0;
          const near = 1 - Math.min(1, left / 50);
          const r = t.r * (1 - near * 0.4);
          ctx.strokeStyle = "#ff9f43";
          ctx.lineWidth = 36;
          ctx.globalAlpha = 0.55 + 0.45 * near;
          ctx.beginPath();
          for (let k = 0; k <= 32; k++) {
            const [px, py] = project(t.x + Math.cos((k / 32) * Math.PI * 2) * r, t.y + Math.sin((k / 32) * Math.PI * 2) * r, 0);
            if (k) ctx.lineTo(px, py);
            else ctx.moveTo(px, py);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
          const [rx, ry] = project(t.x + left * 50, t.y, left * 120);
          const [gx, gy] = project(t.x, t.y, 0);
          ctx.strokeStyle = "rgba(255,170,70,0.6)";
          ctx.lineWidth = 120;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + (rx - gx) * 0.6, ry + (ry - gy) * 0.6);
          ctx.stroke();
          ctx.fillStyle = "#5b4636";
          ctx.strokeStyle = "#ffb86b";
          ctx.lineWidth = 24;
          ctx.beginPath();
          ctx.arc(rx, ry, 150, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (t.kind.startsWith("tower:") && rankOf(t) > 0) {
          const [x, y] = project(t.x + 170, t.y + 120, 60);
          for (let k = 0; k < rankOf(t); k++)
            for (const [w, c] of [[60, "#1a1a22"], [30, "#ffd166"]] as const) {
              ctx.strokeStyle = c;
              ctx.lineWidth = w;
              ctx.lineJoin = "round";
              ctx.beginPath();
              ctx.moveTo(x - 70, y - 36 + k * 66);
              ctx.lineTo(x, y + 18 + k * 66);
              ctx.lineTo(x + 70, y - 36 + k * 66);
              ctx.stroke();
            }
        }
      }
      if (tower) towerSky(view, frame, true, project);
      // A blizzard, over the 3-D field too.
      const snow = (frostUntil - performance.now()) / 4000;
      if (snow > 0) {
        ctx.fillStyle = `rgba(210,240,255,${0.2 * Math.min(1, snow * 3)})`;
        ctx.fillRect(0, 0, FW, FH);
      }
      sayWords((x, y) => project(x, y, 300));
      ctx.globalAlpha = 1;
      hud(view, frame);
    },
    draw(view, frame, pointer) {
      hearBullets(view);
      const W = canvas.width;
      const H = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const sway = lookMotion();
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#05060f");
      sky.addColorStop(0.6, "#0a1024");
      sky.addColorStop(1, "#141a3a");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      const sx = sway === 0 ? 0 : (Math.random() - 0.5) * shake * dpr * sway;
      const sy = sway === 0 ? 0 : (Math.random() - 0.5) * shake * dpr * sway;
      ctx.setTransform(scale, 0, 0, scale, sx, sy);

      const build = view.build;
      if (build) {
        ctx.setTransform(1, 0, 0, 1, sx, sy);
        ctx.drawImage(groundFor(build), 0, 0);
        const grid = gridOf(build);
        // Tower of Ryan's board as the run has left it: trodden, scorched, strewn with rubble.
        if (tower && grid.hex) {
          const roadCells = towerRoad(build, grid);
          if (frame % 6 === 0) wear.walk(view.things.filter((x) => x.kind.startsWith("creep:") && x.kind !== "creep:flyer" && x.mark !== "under").map((x) => [x.id, grid.cellAt(x.x, x.y)] as [number, number]));
          const key = `${canvas.width}x${canvas.height}`;
          if (key !== wearKey || (wear.version !== wearPainted && frame % (quality > 1 ? 20 : 120) === 0)) {
            if (key !== wearKey || !wearLayer) {
              wearLayer = document.createElement("canvas");
              wearLayer.width = canvas.width;
              wearLayer.height = canvas.height;
              wearKey = key;
            }
            const g = wearLayer.getContext("2d")!;
            g.setTransform(1, 0, 0, 1, 0, 0);
            g.clearRect(0, 0, wearLayer.width, wearLayer.height);
            g.scale(scale, scale);
            paintWear(g, wear, grid, roadCells);
            wearPainted = wear.version;
          }
          if (wearLayer) ctx.drawImage(wearLayer, 0, 0);
        }
        ctx.setTransform(scale, 0, 0, scale, sx, sy);
        if (tower && grid.hex) {
          // The gate cracking as things get through it.
          if (grid.exit >= 0 && gateCracks) {
            const [gx, gy] = grid.centre(grid.exit);
            paintGateCracks(ctx, gx, gy + grid.radius * 0.6 + 60, gateCracks);
          }
          // The grass in the gaps at the board's edge, leaning with the wind (harder in the rain).
          const ek = `${build.cols}x${build.rows}`;
          if (!edge || ek !== edgeKey) {
            edgeKey = ek;
            edge = edgeScenery(FW, FH, (x, y) => {
              if (y < 500 || y > FH - 500) return false;
              const c = grid.cellAt(x, y);
              if (c < 0) return true;
              const [cx, cy] = grid.centre(c);
              return Math.hypot(cx - x, cy - y) > grid.radius * 1.02;
            });
          }
          for (const [x, y, r] of edge.stones) {
            ctx.fillStyle = "#7c818b";
            ctx.beginPath();
            ctx.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          for (const [x, y, c] of edge.flowers) {
            ctx.fillStyle = c;
            ctx.beginPath();
            ctx.arc(x, y, 16, 0, Math.PI * 2);
            ctx.fill();
          }
          if (quality > 1) paintGrass(ctx, edge.tufts, frame, frozen(), rainy(waveOf(view)) ? 1.6 : 0.8);
          // Towers that make a combo together, joined by a glowing thread.
          const combos = build.built.filter((b) => b.combo);
          const pairs: [[number, number], [number, number]][] = [];
          for (let i = 0; i < combos.length; i++)
            for (let j = i + 1; j < combos.length; j++) {
              const a = combos[i]!;
              const b = combos[j]!;
              if (a.combo !== b.combo) continue;
              const pa = grid.centre(a.row * build.cols + a.col);
              const pb = grid.centre(b.row * build.cols + b.col);
              if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < build.cell * 1.3) pairs.push([pa, pb]);
            }
          paintComboLinks(ctx, pairs, frame, frozen());
        }
        // Placing something: every hex it may go on, bright (and in Siege and Wild the road it may go
        // on, dashed), whatever stands near.
        if (pointer?.building && grid.hex) {
          const { free, road } = buildableOf(build, grid, pointer.onRoad);
          outlineBuildable(ctx, free, grid, 1, "bright");
          if (road.length) outlineBuildable(ctx, road, grid, 1, "dashed");
        }
        // Whose tower is whose: its hex rimmed in the builder's colour (a wall draws its own, fainter
        // rim, so a line of walls reads as one wall).
        for (const b of build.built) {
          if (b.key === "wall" || b.key === "trap") continue;
          tracePath(ctx, grid.corners(b.row * build.cols + b.col, 22));
          ctx.strokeStyle = toneOf(TONES_BY_SEAT[b.seat % TONES_BY_SEAT.length]);
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 26;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        // Road being laid: a cell marked out, its edge crawling.
        for (const cell of siegeGround(build).works) {
          // Being dug: staked out with a line between the stakes, a trench begun down the middle, and
          // the spoil heaped beside it.
          ctx.save();
          tracePath(ctx, grid.corners(cell, 60));
          ctx.fillStyle = "rgba(111,82,54,0.45)";
          ctx.fill();
          const [wx, wy] = grid.centre(cell);
          ctx.fillStyle = "#3b2e20";
          ctx.beginPath();
          ctx.ellipse(wx, wy, 150, 70, -0.4, 0, Math.PI * 2);
          ctx.fill();
          for (let i = 0; i < 4; i++) {
            ctx.fillStyle = i % 2 ? "#6f5236" : "#8a6a44";
            ctx.beginPath();
            ctx.ellipse(wx + 120 + i * 18, wy - 90 + i * 10, 70 - i * 10, 45 - i * 6, 0.3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.setLineDash([60, 40]);
          ctx.lineDashOffset = frozen() ? 0 : -frame * 3;
          ctx.strokeStyle = "#e9d5a6";
          ctx.lineWidth = 14;
          tracePath(ctx, grid.corners(cell, 40));
          ctx.stroke();
          ctx.setLineDash([]);
          for (const [sx, sy] of grid.corners(cell, 40)) {
            ctx.fillStyle = "#5a3b1c";
            ctx.fillRect(sx - 14, sy - 60, 28, 70);
            ctx.fillStyle = "#ff8a3d";
            ctx.fillRect(sx - 16, sy - 66, 32, 16);
          }
          ctx.restore();
        }
        // Wild's tunnels: the ridges of cracked earth saboteurs push up going along underground, and
        // the pits they went down and came up by, fading.
        for (const run of moleRuns) paintMoleRun(ctx, run.pts, Math.min(1, run.life / 120));
        for (const h of holes) paintPit(ctx, h.x, h.y, Math.min(1, h.life / 120), h.seed);
        // Where meteors landed: scorched ground, fading.
        for (const c of craters) {
          const glow = ctx.createRadialGradient(c.x, c.y, 40, c.x, c.y, 620);
          const a = Math.min(1, c.life / 200);
          glow.addColorStop(0, `rgba(20,14,10,${0.75 * a})`);
          glow.addColorStop(0.45, `rgba(60,36,20,${0.45 * a})`);
          glow.addColorStop(1, "rgba(60,36,20,0)");
          ctx.fillStyle = glow;
          ctx.fillRect(c.x - 620, c.y - 620, 1240, 1240);
        }
        if (pointer?.cell) {
          const [col, row] = pointer.cell;
          const cell = row * build.cols + col;
          const colour = pointer.open === false ? "#ff5a6e" : toneOf(pointer.tone);
          if (pointer.range && !grid.hex) {
            // The Original's reach is a circle, in field units, drawn as it always was.
            const [x, y] = grid.centre(cell);
            ctx.beginPath();
            ctx.arc(x, y, pointer.range, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(255,255,255,0.07)";
            ctx.fill();
            ctx.strokeStyle = colour;
            ctx.lineWidth = 22;
            ctx.setLineDash([70, 70]);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (pointer.range) {
            // The reach, as the cells it covers: shaded, and its edge drawn round them.
            const covered = grid.reach(cell, pointer.range);
            ctx.fillStyle = "rgba(255,255,255,0.08)";
            for (const c of covered) {
              tracePath(ctx, grid.corners(c, 6));
              ctx.fill();
            }
            // The road it would cover, in its colour, and how much: what a tower there is worth.
            if (tower) {
              const road = towerRoad(build, grid);
              const onRoad = covered.filter((c) => road.has(c) && c !== cell);
              ctx.fillStyle = colour;
              ctx.globalAlpha = 0.28;
              for (const c of onRoad) {
                tracePath(ctx, grid.corners(c, 30));
                ctx.fill();
              }
              ctx.globalAlpha = 1;
              const [lx, ly] = grid.centre(cell);
              ctx.font = "900 120px system-ui, sans-serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.lineWidth = 20;
              ctx.strokeStyle = "rgba(0,0,0,0.75)";
              const words = onRoad.length === 1 ? "1 road hex" : `${onRoad.length} road hexes`;
              ctx.strokeText(words, lx, ly + grid.radius + 110);
              ctx.fillStyle = onRoad.length ? "#ffffff" : "#ff8a8a";
              ctx.fillText(words, lx, ly + grid.radius + 110);
            }
            ctx.strokeStyle = colour;
            ctx.lineWidth = 22;
            ctx.setLineDash([70, 50]);
            ctx.lineDashOffset = frozen() ? 0 : -frame * 2;
            ctx.beginPath();
            for (const [ax, ay, bx, by] of outlineOf(grid, covered)) {
              ctx.moveTo(ax, ay);
              ctx.lineTo(bx, by);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }
          // The cell itself, lit: the tower's colour where it may go, red where it may not.
          tracePath(ctx, grid.corners(cell, 20));
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = colour;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = colour;
          ctx.lineWidth = 34;
          ctx.stroke();
        }
      } else if (view.market) {
        // A card table's felt under the chip.
        const felt = ctx.createRadialGradient(FW / 2, FH / 2, 200, FW / 2, FH / 2, FW * 0.7);
        felt.addColorStop(0, "#2b6a50");
        felt.addColorStop(1, "#143628");
        ctx.fillStyle = felt;
        ctx.fillRect(0, 0, FW, FH);
      } else if (storm && canyon && !canyon.ready((turning = turn.step(stormPlace(view.stage, stormLook().place), Math.max(0, Math.min(3, frame - canyonFrame)), frozen())).place) && turning.veil > 0) {
        // On the way to a place whose pictures haven't come yet: only the glare.
        canyonFrame = frame;
        ctx.fillStyle = `rgb(${PLACES[turning.place].seam.map((c) => Math.round((c * 0.85 + 38) * turning!.veil)).join(",")})`;
        ctx.fillRect(0, 0, FW, FH);
      } else if (storm && turning && canyon?.ready(turning.place)) {
        // A painted place, with the boss there going by faster; you slide across it as you fly.
        const passed = Math.max(0, Math.min(3, frame - canyonFrame));
        canyonFrame = frame;
        if (!frozen() && passed) {
          canyonRun += passed * CANYON.speed * (view.boss ? CANYON.gale : 1) * (1 + turning.rush * 5);
          const mine = view.things.find((t) => t.kind === "ship");
          canyonSlide += ((mine ? (mine.x / FW) * 2 - 1 : 0) - canyonSlide) * 0.08;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        canyon.draw(ctx, W, H, canyonRun, canyonSlide, turning.place, frozen() ? 0 : frame / 60);
        // With a boss here the next place is not far off: fetch its pictures now.
        const after = view.boss && stormLook().place === "both" ? stormNextPlace(turning.place) : null;
        if (after) canyon.ready(after);
        if (turning.veil > 0.01) {
          // Leaving a place, or arriving: it is lost in a glare of its own light.
          ctx.fillStyle = `rgba(${PLACES[turning.place].seam.map((c) => Math.round(c * 0.85 + 38)).join(",")}, ${turning.veil * 0.85})`;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.setTransform(scale, 0, 0, scale, sx, sy);
        // What blows across: papers over the gridlock, wreckage in the storm. Behind everything that matters.
        const weather = frozen() ? undefined : PLACES[turning.place].motion?.weather;
        if (weather && passed && flecks.length < 40 && Math.random() < (weather[1] * passed) / 60) flecks.push({ x: -300, y: Math.random() * FH * 0.95, vx: (50 + Math.random() * 40) * weather[2], vy: (Math.random() - 0.35) * 16, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 0.3, size: (110 + Math.random() * 110) * weather[3], colour: weather[0] });
        flecks = flecks.filter((f) => {
          f.x += f.vx * passed;
          f.y += f.vy * passed;
          f.turn += f.spin * passed;
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.turn);
          ctx.globalAlpha = 0.75;
          ctx.fillStyle = f.colour;
          // It turns over as it goes: seen face on, then edge on.
          ctx.fillRect(-f.size / 2, (-f.size * 0.35) * Math.abs(Math.cos(f.turn * 1.7)), f.size, f.size * 0.7 * Math.abs(Math.cos(f.turn * 1.7)) + 6);
          ctx.restore();
          return f.x < FW + 400;
        });
        ctx.globalAlpha = 1;
      } else {
        for (const st of stars) {
          ctx.globalAlpha = 0.25 + st.z * 0.2;
          ctx.fillStyle = st.z === 3 ? "#cfe6ff" : "#8fa3d6";
          const size = 8 + st.z * 7;
          ctx.fillRect(st.x, (st.y + (frozen() ? 0 : frame * st.z * 9)) % FH, size, size * (1 + st.z));
        }
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Which way each wall runs (Tower of Ryan's Wild): along the road beside it, or across the road under it.
      const walled = view.build && view.things.some((t) => t.kind === "tower:wall") ? view.build : null;
      const wallGrid = walled ? gridOf(walled) : null;
      const wallRoad = new Set<number>();
      if (walled && wallGrid) {
        for (const r of walled.roads ?? [walled.road]) for (const [x, y] of r) {
          const c = wallGrid.cellAt(x, y);
          if (c >= 0) wallRoad.add(c);
        }
        for (const c of siegeGround(walled).laid) wallRoad.add(c);
      }
      const wallCells = new Set(wallGrid ? view.things.filter((t) => t.kind === "tower:wall").map((t) => wallGrid.cellAt(t.x, t.y)) : []);
      const wallLines = walled && wallGrid ? roadLines(wallGrid.roads, walled.cell, bulwarkLook().roadBend) : [];
      const wallOf = (t: { x: number; y: number }): WallShape =>
        wallGrid?.hex ? wallShape(wallGrid.cellAt(t.x, t.y), (c) => wallCells.has(c), (c) => wallRoad.has(c), wallGrid, wallLines) : { runs: [{ angle: 0, length: 220 }, { angle: Math.PI, length: 220 }], pier: false };
      const seenCreeps: typeof lastCreeps = [];
      for (const t of view.things) {
        const colour = toneOf(t.tone);
        if (t.kind === "bullet") {
          const r = t.r * (storm ? 2.6 : 2.1);
          ctx.drawImage(storm && stormLook().bullets === "droppings" ? stormBullet(colour) : stamp(colour, false), t.x - r, t.y - r, r * 2, r * 2);
        } else if (t.kind === "shot") {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = colour;
          ctx.fillRect(t.x - 22, t.y - 60, 44, 230);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(t.x - 9, t.y - 60, 18, 170);
          ctx.globalAlpha = 1;
        } else if (t.kind === "ship") {
          if (t.ghost && frame % 6 < 3) ctx.globalAlpha = 0.35;
          ctx.fillStyle = frame % 4 < 2 ? "#ffd166" : "#ff8a3d";
          path([[-0.16, 0.9], [0.16, 0.9], [0, 1.25 + (frame % 5) * 0.09]], t.x, t.y, t.r);
          ctx.fill();
          solid(SHIP, t.x, t.y, t.r, colour);
          // The only part that can be hit.
          ctx.fillStyle = "#ffffff";
          ctx.shadowColor = "#ffffff";
          ctx.shadowBlur = 14 * dpr;
          ctx.beginPath();
          ctx.arc(t.x, t.y, (t.core ?? 40) * (1.5 + 0.25 * Math.sin(frame / 5)), 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1;
        } else if (t.kind === "blast") {
          ctx.globalAlpha = Math.max(0, 0.5 - t.r / 20000);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 260;
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else if (t.kind === "shield") {
          // An umbrella up.
          ctx.globalAlpha = 0.5 + (frozen() ? 0 : 0.15 * Math.sin(frame / 7));
          ctx.strokeStyle = "#7fe9ff";
          ctx.lineWidth = 34;
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 0.1;
          ctx.fillStyle = "#7fe9ff";
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (t.kind.startsWith("drop:")) {
          const bob = frozen() ? 0 : Math.sin(frame / 8 + t.id) * 20;
          const art = storm ? DROP_ART[t.kind.slice(5)] : undefined;
          const drawn = art ? cutout(art) : null;
          ctx.drawImage(stamp(colour, true), t.x - 260, t.y - 260 + bob, 520, 520);
          ctx.fillStyle = "#0b1020";
          ctx.font = `700 190px ${FONT}`;
          if (drawn) {
            // Each has a little life of its own: it breathes, and the plunger gives off rings.
            const breath = frozen() ? 1 : 1 + Math.sin(frame / 6 + t.id) * 0.07;
            if (!frozen() && t.kind === "drop:bomb" && frame % 34 === 0) ring(t.x, t.y, 200, 9, 26, "#ffd166");
            if (!frozen() && t.kind === "drop:power" && frame % 5 === 0) sparks.push({ x: t.x + (Math.random() - 0.5) * 160, y: t.y - 220, vx: (Math.random() - 0.5) * 6, vy: -14, life: 18, max: 18, colour: "#e8eef5", size: 26 });
            ctx.drawImage(drawn, t.x - 300 * breath, t.y - 300 * breath + bob, 600 * breath, (600 * breath * drawn.naturalHeight) / drawn.naturalWidth);
          } else
          ctx.fillText(t.kind === "drop:medal" ? "★" : t.kind === "drop:power" ? "P" : t.kind === "drop:bomb" ? "B" : "?", t.x, t.y + bob + 8);
        } else if (t.kind.startsWith("foe:")) {
          const kind = t.kind.slice(4);
          if (kind === "drone") solid(DRONE, t.x, t.y, t.r, colour);
          else if (kind === "dart") solid(DART, t.x, t.y, t.r, colour, t.angle === undefined ? Math.PI / 2 : (t.angle / 18000) * Math.PI);
          else if (kind === "gunship") {
            solid(HEX, t.x, t.y, t.r, colour, Math.PI / 6);
            solid(HEX, t.x, t.y, t.r * 0.45, colour);
          } else if (kind === "spinner") {
            solid(STAR, t.x, t.y, t.r, colour, frame / 14);
            solid(HEX, t.x, t.y, t.r * 0.35, "#ffffff");
          } else if (kind === "carrier") {
            solid(CARRIER, t.x, t.y, t.r, colour);
            solid(HEX, t.x - t.r * 0.55, t.y, t.r * 0.22, "#ff9f43");
            solid(HEX, t.x + t.r * 0.55, t.y, t.r * 0.22, "#ff9f43");
          } else if (storm && hazardArt(kind, turning?.place) && cutout(hazardArt(kind, turning?.place)!.src)) {
            const { src, size, onSide, level } = hazardArt(kind, turning?.place)!;
            const image = cutout(src)!;
            const wide = t.r * size * Math.min(1, image.naturalWidth / image.naturalHeight);
            const tall = (wide * image.naturalHeight) / image.naturalWidth;
            const still = frozen();
            ctx.save();
            ctx.translate(t.x, t.y + (still || kind === "firewall" || kind === "canister" ? 0 : Math.sin(frame / (kind === "skimmer" ? 10 : 6) + t.id) * t.r * 0.08));
            if (onSide) {
              // The wall of fire: it crackles along its length.
              ctx.rotate(Math.PI / 2);
              ctx.globalCompositeOperation = "lighter";
              if (!still) {
                ctx.globalAlpha = 0.75 + Math.random() * 0.25;
                ctx.scale(1 + Math.sin(frame * 0.9 + t.id * 1.7) * 0.14, 1);
              }
            } else if (kind === "canister" && !still) ctx.rotate(frame / 14 + t.id);
            else if (kind === "commuter") {
              // It faces the way it is going (the picture is of one heading up and to the right), and rocks.
              const left = t.angle !== undefined && t.angle > 9000 && t.angle < 27000;
              if (left) ctx.scale(-1, 1);
              ctx.rotate((level ? 0 : Math.PI / 4) + (still ? 0 : Math.sin(frame / 9 + t.id) * 0.12));
            }
            ctx.drawImage(image, -wide / 2, -tall / 2, wide, tall);
            if (kind === "canister" && !still && Math.sin(frame / 4 + t.id) > 0.3) {
              // Its warning blinks.
              ctx.globalCompositeOperation = "lighter";
              ctx.globalAlpha = 0.45;
              ctx.drawImage(image, -wide / 2, -tall / 2, wide, tall);
            }
            ctx.restore();
          } else if (kind === "boss" && storm && bossCutout(view, t.health ?? 1000)) {
            const { image, rest, art, size } = bossCutout(view, t.health ?? 1000)!;
            const still = frozen();
            // It hovers, flashes when it is hit, strikes the pose the game says, and is angrier at each third.
            const health = t.health ?? 1000;
            const anger = health < 334 ? 2 : health < 667 ? 1 : 0;
            if (anger > bossNow.anger && bossNow.there) {
              ring(t.x, t.y, t.r, 150, 26, anger > 1 ? "#ff3355" : "#ffb347");
              burst(t.x, t.y, 50, anger > 1 ? "#ff3355" : "#ffb347", 260, 34);
              shake = Math.max(shake, 20);
              bossNow.hit = 1;
              if (anger === 2 && art.ribbons) sfx("auditOverload", 0.5, { jitter: 0 });
            }
            Object.assign(bossNow, { x: t.x, y: t.y, r: t.r, there: true, anger });
            const posing = image !== rest;
            const wide = t.r * 2.9 * Math.min(1, art.rest.shape) * size * (still ? 1 : 1 + Math.sin(frame / 23) * 0.02 + (posing ? 0.04 : 0));
            const tall = (wide * image.naturalHeight) / image.naturalWidth;
            const hover = still ? 0 : Math.sin(frame / (18 - anger * 4) + t.id) * t.r * 0.05;
            // Badly hurt, it twitches.
            const twitch = !still && anger === 2 && Math.floor(frame / 5) % 3 === 0 ? t.r * 0.03 : 0;
            ctx.save();
            ctx.translate(t.x + (Math.random() - 0.5) * twitch, t.y + hover + (Math.random() - 0.5) * twitch);
            if (art.turns && !still) ctx.rotate(frame * 0.012 * (1 + anger));
            ctx.drawImage(image, -wide / 2, -tall / 2, wide, tall);
            const glare = Math.min(1, bossNow.hit * 0.8 + anger * 0.1);
            if (glare > 0.02) {
              // Lit up: white for a hit, and redder the angrier it is.
              ctx.globalCompositeOperation = "lighter";
              ctx.globalAlpha = glare;
              ctx.drawImage(image, -wide / 2, -tall / 2, wide, tall);
              ctx.globalCompositeOperation = "source-over";
              ctx.globalAlpha = 1;
            }
            ctx.restore();
            if (art.ribbons && !still) {
              // Red tape, going round it.
              for (let i = 0; i < 3; i++) {
                const phase = (frame / 27) * (anger === 2 ? 2 : 1) + (i * Math.PI * 2) / 3;
                ctx.strokeStyle = i % 2 ? "#ff5e7e" : "#ff1e42";
                ctx.lineWidth = 34;
                ctx.beginPath();
                ctx.ellipse(t.x, t.y + hover, t.r * 1.5, t.r * 0.45, 0.18 * i, phase - 0.6, phase + 0.6);
                ctx.stroke();
                ctx.fillStyle = "#ffd166";
                ctx.fillRect(t.x + Math.cos(phase) * t.r * 1.5 - 26, t.y + hover + Math.sin(phase) * t.r * 0.45 - 26, 52, 52);
              }
            }
            if (!still) {
              bossNow.hit *= 0.8;
              if (bossNow.pose > 0) bossNow.pose--;
            }
          } else if (kind === "boss") {
            solid(BOSS, t.x, t.y, t.r, colour);
            solid(STAR, t.x, t.y, t.r * 0.38, "#ffd166", -frame / 20);
          } else if (kind === "seeker") {
            solid(DART, t.x, t.y, t.r, colour, t.angle === undefined ? Math.PI / 2 : (t.angle / 18000) * Math.PI);
          } else if (kind === "weaver") {
            // Two frames turning against each other.
            solid(DIAMOND, t.x, t.y, t.r, colour, frame / 16);
            solid(DIAMOND, t.x, t.y, t.r * 0.62, "#0b1020", frame / 16);
            solid(DIAMOND, t.x, t.y, t.r * 0.4, "#ffffff", -frame / 10);
          } else if (kind === "splitter") {
            for (let i = 0; i < 3; i++) {
              const a = frame / 22 + (i * Math.PI * 2) / 3;
              solid(TRI, t.x + Math.cos(a) * t.r * 0.5, t.y + Math.sin(a) * t.r * 0.5, t.r * 0.55, colour, a);
            }
            solid(HEX, t.x, t.y, t.r * 0.2, "#ffffff");
          } else if (kind === "shard") {
            solid(TRI, t.x, t.y, t.r, colour, frame / 6 + t.id);
          } else if (kind === "well") {
            if (t.range !== undefined) {
              // How far it pulls.
              ctx.strokeStyle = colour;
              ctx.globalAlpha = 0.22 + (frozen() ? 0 : 0.1 * Math.sin(frame / 9));
              ctx.lineWidth = 22;
              ctx.setLineDash([120, 120]);
              ctx.lineDashOffset = frozen() ? 0 : frame * 6;
              ctx.beginPath();
              ctx.arc(t.x, t.y, t.range, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.globalAlpha = 1;
            }
            ctx.drawImage(stamp(colour, false), t.x - t.r * 1.7, t.y - t.r * 1.7, t.r * 3.4, t.r * 3.4);
            ctx.fillStyle = "#05030a";
            ctx.beginPath();
            ctx.arc(t.x, t.y, t.r * 0.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = colour;
            ctx.lineWidth = 34;
            ctx.beginPath();
            ctx.ellipse(t.x, t.y, t.r, t.r * 0.42, frame / 20, 0, Math.PI * 2);
            ctx.stroke();
          } else solid(HEX, t.x, t.y, t.r, colour); // a kind this screen hasn't been taught yet
          if (t.health !== undefined && kind !== "boss" && t.health < 1000) {
            ctx.fillStyle = "rgba(255,255,255,0.18)";
            ctx.fillRect(t.x - t.r, t.y - t.r - 110, t.r * 2, 36);
            ctx.fillStyle = colour;
            ctx.fillRect(t.x - t.r, t.y - t.r - 110, (t.r * 2 * t.health) / 1000, 36);
          }
        } else if (t.kind === "chip" || t.kind === "golden") {
          const big = t.kind === "chip";
          const r = big ? t.r * (1 - bump * 0.06) : t.r * (1 + (frozen() ? 0 : Math.sin(frame / 6) * 0.06));
          const face = big ? colour : "#ffd166";
          const edge = big ? "#fbf6ec" : "#fff3c4";
          if (big && t.health) {
            // Heat: a glow round the chip that grows with it.
            ctx.globalAlpha = (t.health / 1000) * 0.55;
            ctx.drawImage(stamp("#ff5a6e", false), t.x - r * 1.6, t.y - r * 1.6, r * 3.2, r * 3.2);
            ctx.globalAlpha = 1;
          }
          if (!big) ctx.drawImage(stamp("#ffd166", false), t.x - r * 2, t.y - r * 2, r * 4, r * 4);
          ctx.fillStyle = "rgba(0,0,0,0.3)";
          ctx.beginPath();
          ctx.arc(t.x + r * 0.05, t.y + r * 0.08, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = face;
          ctx.beginPath();
          ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
          ctx.fill();
          // The stripes round a chip's edge.
          ctx.strokeStyle = edge;
          ctx.lineWidth = r * 0.16;
          ctx.setLineDash([r * 0.3, (r * 2 * Math.PI * 0.92) / 8 - r * 0.3]);
          ctx.beginPath();
          ctx.arc(t.x, t.y, r * 0.92, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineWidth = r * 0.04;
          ctx.beginPath();
          ctx.arc(t.x, t.y, r * 0.68, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = edge;
          ctx.font = `700 ${r * 0.7}px Georgia, 'Times New Roman', serif`;
          ctx.fillText(big ? "♠\uFE0E" : "★", t.x, t.y + r * 0.04);
          if (!big && t.health !== undefined) {
            // How long it has left.
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 36;
            ctx.beginPath();
            ctx.arc(t.x, t.y, r * 1.25, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * t.health) / 1000);
            ctx.stroke();
          }
        } else if (t.kind === "fx:meteor") {
          drawMeteor(t, frame);
        } else if (t.kind === "hero:ryan") {
          drawRyan(t, frame);
        } else if (t.kind.startsWith("tower:")) {
          const kind = t.kind.slice(6);
          const level = t.level ?? 1;
          // With nothing to shoot, a tower looks round at what's coming (Tower of Ryan): its aim eases
          // towards the nearest creep once the game's aim has stood still a while.
          let aim = t.angle ?? 27000;
          if (tower && !frozen() && kind !== "wall" && kind !== "trap" && kind !== "mine" && kind !== "beacon" && kind !== "bait") {
            const st = idleAim.get(t.id) ?? { shown: aim, was: aim, still: 0 };
            if (aim !== st.was) Object.assign(st, { shown: aim, was: aim, still: 0 });
            else if (++st.still > 40) {
              let near: (typeof lastCreeps)[number] | undefined;
              let best = 3000 * 3000;
              for (const c of lastCreeps) {
                const d = (c.x - t.x) ** 2 + (c.y - t.y) ** 2;
                if (d < best) (best = d), (near = c);
              }
              if (near) {
                const want = ((Math.atan2(near.y - t.y, near.x - t.x) / Math.PI) * 18000 + 36000) % 36000;
                const diff = ((want - st.shown + 54000) % 36000) - 18000;
                st.shown = (st.shown + diff * 0.05 + 36000) % 36000;
              }
            }
            idleAim.set(t.id, st);
            aim = st.shown;
          }
          const turn = (aim / 18000) * Math.PI;
          const grow = 1 + (level - 1) * 0.1;
          // Going up: it rises out of its scaffolding over half a second.
          const upAt = tower ? buildingAt.get(`${Math.round(t.x)}|${Math.round(t.y)}`) : undefined;
          const rise = upAt === undefined || frozen() ? 1 : Math.min(1, (performance.now() - upAt) / 500);
          if (rise >= 1 && upAt !== undefined) buildingAt.delete(`${Math.round(t.x)}|${Math.round(t.y)}`);
          const ink = "#0e131c";
          const shape = (fill: string, path: () => void, line = 12) => {
            ctx.fillStyle = fill;
            ctx.strokeStyle = ink;
            ctx.lineWidth = line;
            ctx.beginPath();
            path();
            ctx.fill();
            ctx.stroke();
          };
          // A dark hex plinth with a light at its foot, the same under every tower.
          const plinth = Array.from({ length: 6 }, (_, k) => [t.x + Math.cos(((60 * k - 90) * Math.PI) / 180) * 230, t.y + Math.sin(((60 * k - 90) * Math.PI) / 180) * 230] as const);
          if (kind === "wall" || kind === "trap") {
            // A wall (and spikes, set in the road) stands on the ground, not a plinth, so walls side by side run together: only a
            // thin rim in its builder's colour says whose it is.
            ctx.strokeStyle = toneOf(TONES_BY_SEAT[(t.seat ?? 0) % TONES_BY_SEAT.length]);
            ctx.globalAlpha = 0.45;
            ctx.lineWidth = 10;
            ctx.beginPath();
            plinth.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
            ctx.closePath();
            ctx.stroke();
            ctx.globalAlpha = 1;
          } else if (tower) {
            // Its plinth says its level: timber, stone, stone with brass and a pennant.
            paintPlinth(ctx, t.x, t.y, level, toneOf(TONES_BY_SEAT[(t.seat ?? 0) % TONES_BY_SEAT.length]), frame, frozen());
          } else {
            shape("#2a3140", () => {
              plinth.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
              ctx.closePath();
            }, 16);
            ctx.fillStyle = "#64f0ff";
            ctx.fillRect(t.x - 40, t.y + 170, 80, 20);
          }
          if (t.mark === "combo") {
            // Working with the tower beside it (Wild's combos): a ring that breathes.
            ctx.strokeStyle = "#7df9ff";
            ctx.globalAlpha = 0.45 + 0.25 * Math.sin(frame / 12 + t.id);
            ctx.lineWidth = 18;
            ctx.setLineDash([40, 30]);
            ctx.beginPath();
            ctx.arc(t.x, t.y, 255, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.globalAlpha = 1;
          }
          // Wild's stripes: a gold chevron on its plinth's corner for each.
          for (let k = 0; k < rankOf(t); k++) {
            const cx = t.x + 170;
            const cy = t.y + 70 + k * 42;
            ctx.strokeStyle = "#1a1a22";
            ctx.lineWidth = 34;
            ctx.lineJoin = "round";
            for (const [w, c] of [[34, "#1a1a22"], [18, "#ffd166"]] as const) {
              ctx.strokeStyle = c;
              ctx.lineWidth = w;
              ctx.beginPath();
              ctx.moveTo(cx - 45, cy - 20);
              ctx.lineTo(cx, cy + 12);
              ctx.lineTo(cx + 45, cy - 20);
              ctx.stroke();
            }
          }
          ctx.save();
          ctx.translate(t.x, t.y + 200 * (1 - rise));
          ctx.scale(grow, grow * Math.max(0.05, rise));
          if (kind === "bait") {
            // A fat wedge of cheese on a plate, with a sign: FREE. More holes each level.
            shape("#e9edf2", () => ctx.ellipse(0, 90, 190, 70, 0, 0, Math.PI * 2), 10);
            shape("#ffd166", () => {
              ctx.moveTo(-150, 80);
              ctx.lineTo(150, 80);
              ctx.lineTo(150, -40);
              ctx.lineTo(-150, 10);
              ctx.closePath();
            });
            ctx.fillStyle = "#e0a93a";
            for (let k = 0; k < 2 + level; k++) {
              ctx.beginPath();
              ctx.arc(-100 + k * 60, 40 - (k % 2) * 30, 16 + (k % 3) * 6, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.strokeStyle = "#6b4a2a";
            ctx.lineWidth = 14;
            ctx.beginPath();
            ctx.moveTo(110, -40);
            ctx.lineTo(110, -190);
            ctx.stroke();
            shape("#ff8ad8", () => ctx.roundRect(40, -260, 150, 80, 14), 8);
            ctx.fillStyle = "#3a0d2a";
            ctx.font = "800 52px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("FREE", 115, -219);
          } else if (kind === "wall") {
            // Seen from above: runs of stone blocks out from the middle, along the road as it is drawn
            // (or across the road it stands on), or to meet the walls beside it halfway; thicker at
            // level 2, a coping at level 3, and a pier where runs meet.
            const wall = wallOf(t);
            const thick = 56 + (level > 1 ? 26 : 0);
            for (const run of wall.runs) {
              ctx.save();
              ctx.rotate(run.angle);
              const long = run.length / grow;
              ctx.fillStyle = "rgba(0,0,0,0.28)";
              ctx.fillRect(0, -thick + 16, long, thick * 2);
              const blocks = Math.max(1, Math.round(long / 95));
              const each = long / blocks;
              for (let row = 0; row < 2; row++)
                for (let b = 0; b < blocks; b++) shape((b + row) % 2 ? "#8b8f99" : "#9da2ab", () => ctx.rect(b * each, row ? 0 : -thick, each, thick), 7);
              if (level === 3) shape("#c4c8d0", () => ctx.rect(0, -16, long, 32), 6);
              ctx.restore();
            }
            if (wall.pier) {
              shape("#7c818b", () => ctx.roundRect(-thick - 4, -thick - 4, (thick + 4) * 2, (thick + 4) * 2, 12), 8);
              shape("#c4c8d0", () => ctx.roundRect(-thick + 12, -thick + 12, (thick - 12) * 2, (thick - 12) * 2, 8), 5);
            }
            if (wall.barricade) {
              // Across the road: sharpened stakes out both faces, the way the road comes.
              const across = wall.runs[0]!.angle;
              ctx.save();
              ctx.rotate(across);
              for (let i = -2; i <= 2; i++) {
                for (const face of [-1, 1]) {
                  ctx.fillStyle = "#8a5a2c";
                  ctx.strokeStyle = ink;
                  ctx.lineWidth = 6;
                  ctx.beginPath();
                  ctx.moveTo(i * 80 - 14, face * thick);
                  ctx.lineTo(i * 80, face * (thick + 110));
                  ctx.lineTo(i * 80 + 14, face * thick);
                  ctx.closePath();
                  ctx.fill();
                  ctx.stroke();
                }
              }
              ctx.restore();
            }
          } else if (kind === "trap") {
            // Spikes: an iron plate set in the road, rows of spikes up through it (more each level),
            // that stab up when something walks over (the "spikes" event lights them, see `stabbed`).
            const at = stabbedAt.get(`${t.x}|${t.y}`);
            const up = at === undefined ? 0 : Math.max(0, 12 - (performance.now() - at) / 25);
            shape("#3d4049", () => ctx.roundRect(-170, -150, 340, 300, 30), 10);
            const rows = 2 + level;
            const lift = up > 0 ? 1 : 0.55;
            for (let r = 0; r < rows; r++)
              for (let k = 0; k < 4; k++) {
                const sx = -120 + k * 80 + (r % 2) * 40 - 20;
                const sy = -110 + (r * 220) / Math.max(1, rows - 1);
                shape(up > 0 ? "#f2f4f8" : "#b8bec9", () => {
                  ctx.moveTo(sx - 22, sy + 22);
                  ctx.lineTo(sx, sy - 44 * lift);
                  ctx.lineTo(sx + 22, sy + 22);
                  ctx.closePath();
                }, 6);
              }
            if (up > 0) {
              ctx.strokeStyle = "#ff5d5d";
              ctx.globalAlpha = up / 12;
              ctx.lineWidth = 20;
              ctx.strokeRect(-170, -150, 340, 300);
              ctx.globalAlpha = 1;
            }
          } else if (kind === "mine") {
            // A gold mine: a timbered shaft into a mound, a cart of gold out front (fuller each level).
            shape("#6b4f33", () => ctx.ellipse(0, 20, 200, 150, 0, Math.PI, 0), 12);
            shape("#1a1410", () => ctx.ellipse(0, 20, 90, 100, 0, Math.PI, 0), 8);
            ctx.strokeStyle = "#a9773f";
            ctx.lineWidth = 26;
            ctx.beginPath();
            ctx.moveTo(-95, 30);
            ctx.lineTo(-95, -80);
            ctx.lineTo(95, -80);
            ctx.lineTo(95, 30);
            ctx.stroke();
            shape("#5b5f68", () => ctx.roundRect(-120, 60, 240, 110, 18), 10);
            for (let k = 0; k < 2 + level * 2; k++) shape("#ffd166", () => ctx.arc(-80 + (k % 5) * 40, 70 - Math.floor(k / 5) * 34, 30, 0, Math.PI * 2), 6);
            for (const wx of [-80, 80]) shape("#2a2d33", () => ctx.arc(wx, 175, 26, 0, Math.PI * 2), 6);
          } else if (kind === "beacon") {
            // A beacon: a stone pillar with a lantern on top, its light falling on the hexes round it.
            ctx.globalAlpha = 0.18 + 0.06 * Math.sin(frame / 20 + t.id);
            ctx.fillStyle = "#7df9ff";
            ctx.beginPath();
            ctx.arc(0, 0, 480, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            shape("#7c818b", () => ctx.roundRect(-70, -60, 140, 220, 14), 10);
            shape("#c4c8d0", () => ctx.roundRect(-95, -90, 190, 50, 10), 8);
            ctx.drawImage(stamp(colour, false), -200, -340, 400, 400);
            shape(colour, () => {
              ctx.moveTo(0, -260);
              ctx.lineTo(60, -150);
              ctx.lineTo(0, -95);
              ctx.lineTo(-60, -150);
              ctx.closePath();
            }, 8);
            for (let k = 0; k < level; k++) solid(STAR, -50 + k * 50, 100, 22, "#ffffff", frame / 40 + k);
          } else if (kind === "frost") {
            // A crystal spire: a tall shard, more round it each level, and a cold glow.
            ctx.drawImage(stamp(colour, false), -230, -230, 460, 460);
            const shard = (a: number, len: number, wide: number) =>
              shape("#bff3ff", () => {
                ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
                ctx.lineTo(Math.cos(a - 0.35) * wide, Math.sin(a - 0.35) * wide);
                ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
                ctx.lineTo(Math.cos(a + 0.35) * wide, Math.sin(a + 0.35) * wide);
                ctx.closePath();
              }, 8);
            for (let k = 0; k < 2 + level * 2; k++) shard(frame / 60 + (k * Math.PI * 2) / (2 + level * 2), 150, 70);
            shape(colour, () => {
              ctx.moveTo(0, -190);
              ctx.lineTo(55, -20);
              ctx.lineTo(0, 60);
              ctx.lineTo(-55, -20);
              ctx.closePath();
            });
            solid(STAR, 0, -40, 40, "#ffffff", frame / 30);
          } else if (kind === "tesla") {
            // A coil: a ring over a glass orb, sparking more each level.
            shape("#3b2a52", () => ctx.arc(0, 0, 140, 0, Math.PI * 2));
            ctx.strokeStyle = "#a9adb8";
            ctx.lineWidth = 34;
            ctx.beginPath();
            ctx.ellipse(0, -60, 130, 70, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.drawImage(stamp(colour, false), -140, -140, 280, 280);
            shape(colour, () => ctx.arc(0, 0, 70, 0, Math.PI * 2), 10);
            if (!frozen() && level > 1) {
              ctx.strokeStyle = "#e3c8ff";
              ctx.lineWidth = 10;
              for (let k = 0; k < level; k++) {
                const a = Math.random() * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * 70, Math.sin(a) * 70);
                ctx.lineTo(Math.cos(a + 0.3) * 150 + (Math.random() - 0.5) * 40, Math.sin(a + 0.3) * 150 + (Math.random() - 0.5) * 40);
                ctx.lineTo(Math.cos(a - 0.2) * 210, Math.sin(a - 0.2) * 210);
                ctx.stroke();
              }
            }
          } else {
            if (kind === "mortar") {
              // A squat cannon on crates.
              for (let k = 0; k < level; k++) shape("#9b6b3c", () => ctx.rect(-190 + k * 120, 70, 100, 90), 10);
              shape(colour, () => ctx.arc(0, 0, 135, 0, Math.PI * 2));
              if (level === 3) for (const gx of [-120, 120]) shape("#c9a15a", () => ctx.arc(gx, -90, 38, 0, Math.PI * 2), 8);
            } else if (kind === "sniper") {
              shape("#5a4a24", () => ctx.arc(0, 0, 120, 0, Math.PI * 2));
              shape(colour, () => ctx.arc(0, 0, 80, 0, Math.PI * 2));
            } else if (kind === "ballista") {
              // A timber frame on a turntable, a great bow across it (wider each level).
              shape("#7a5a3a", () => ctx.arc(0, 0, 130, 0, Math.PI * 2));
              shape(colour, () => ctx.arc(0, 0, 70, 0, Math.PI * 2));
            } else {
              // Dart: a turret on three legs.
              ctx.strokeStyle = "#2f5e2a";
              ctx.lineWidth = 26;
              for (let k = 0; k < 3; k++) {
                const a = (k * Math.PI * 2) / 3 + Math.PI / 2;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(a) * 170, Math.sin(a) * 170);
                ctx.stroke();
              }
              shape(colour, () => ctx.roundRect(-95, -95, 190, 190, 40));
            }
            // The barrel (two on a darts' second level and up), turned the way it last fired.
            ctx.rotate(turn);
            if (kind === "ballista") {
              // The bow, drawn back, and the bolt on its stock.
              ctx.strokeStyle = "#5a3b1c";
              ctx.lineWidth = 26;
              ctx.beginPath();
              ctx.arc(70, 0, 150 + level * 15, -1.1, 1.1);
              ctx.stroke();
              ctx.strokeStyle = "#e8e2d0";
              ctx.lineWidth = 6;
              const span = 150 + level * 15;
              ctx.beginPath();
              ctx.moveTo(70 + Math.cos(-1.1) * span, Math.sin(-1.1) * span);
              ctx.lineTo(-20, 0);
              ctx.lineTo(70 + Math.cos(1.1) * span, Math.sin(1.1) * span);
              ctx.stroke();
            }
            const long = kind === "sniper" ? 260 + level * 30 : kind === "mortar" ? 150 : kind === "ballista" ? 240 : 180;
            const wide = kind === "mortar" ? 66 : kind === "sniper" ? 20 : 26;
            const barrels = kind === "dart" && level > 1 ? [-34, 34] : [0];
            for (const off of barrels) shape(kind === "mortar" ? "#7a4a22" : kind === "ballista" ? "#8a6a44" : "#44474f", () => ctx.roundRect(0, off - wide, long, wide * 2, 12), 10);
            if (kind === "ballista") shape("#cfd3da", () => {
              ctx.moveTo(long + 50, 0);
              ctx.lineTo(long, -26);
              ctx.lineTo(long, 26);
              ctx.closePath();
            }, 6);
            if (kind === "sniper") shape("#20242c", () => ctx.roundRect(30, -70, 110, 36, 10), 8); // the scope
            if (kind === "dart" && level === 3) for (let k = 0; k < 3; k++) shape("#9be37c", () => ctx.rect(-80, -60 + k * 40, 50, 26), 6);
          }
          ctx.restore();
          if (rise < 1) paintScaffold(ctx, t.x, t.y, rise);
          if (tower) {
            const dark = daylight(waveOf(view), /Boss/.test(view.stage ?? "")).dark;
            if (kind !== "wall" && kind !== "trap") paintTorch(ctx, t.x, t.y, dark, frame, frozen(), t.id);
            if (!frozen()) paintIdle(ctx, kind, t.x, t.y, frame, t.id);
          }
          // A pip for each level, in the colour of whoever built it.
          ctx.fillStyle = toneOf(TONES_BY_SEAT[(t.seat ?? 0) % TONES_BY_SEAT.length]);
          for (let k = 0; k < level; k++) ctx.fillRect(t.x - 110 + k * 80, t.y + 210, 60, 30);
          // Hurt (Tower of Ryan's Siege): what is left of it, over it.
          if (t.health !== undefined && t.health < 1000) {
            ctx.fillStyle = "rgba(0,0,0,0.55)";
            ctx.fillRect(t.x - 180, t.y - 300, 360, 32);
            ctx.fillStyle = t.health > 500 ? "#5ee6a0" : t.health > 250 ? "#ffd166" : "#ff5a6e";
            ctx.fillRect(t.x - 180, t.y - 300, (360 * t.health) / 1000, 32);
          }
        } else if (t.kind.startsWith("creep:")) {
          const kind = t.kind.slice(6);
          const tint = t.mark === "slowed" ? "#8fe9ff" : colour;
          const bob = frozen() || tower ? 0 : Math.sin(frame / 5 + t.id) * 12;
          const ink = "#120a0a";
          const blob = (x: number, y: number, r: number, fill: string, line = 12) => {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.strokeStyle = ink;
            ctx.lineWidth = line;
            ctx.stroke();
          };
          const r = t.r;
          // Tower of Ryan's creeps walk: each its own gait, leaning the way it's going, a brute's
          // stomp shaking the ground. Remembered for what comes apart where, and towers looking round.
          const was = creepWas.get(t.id);
          const dx = was ? t.x - was[0] : 0;
          const dy = was ? t.y - was[1] : 0;
          creepWas.set(t.id, [t.x, t.y, frame]);
          if (tower) seenCreeps.push({ id: t.id, kind, x: t.x, y: t.y, r, tone: t.tone ?? "red", ...(t.mark === "elite" && labelOf(t) ? { label: labelOf(t)! } : {}) });
          const pose = tower && t.mark !== "under" ? creepPose(kind, t.id, frame, !frozen() && Math.hypot(dx, dy) > 0.5) : null;
          if (pose) {
            ctx.save();
            const foot = t.y + r * 0.8;
            ctx.translate(t.x, foot - pose.bob);
            ctx.rotate(pose.lean * (dx / Math.max(1, Math.hypot(dx, dy))));
            ctx.scale(1 / Math.sqrt(pose.squash), pose.squash);
            ctx.translate(-t.x, -foot);
            if (pose.stomp && (kind === "brute" || kind === "boss")) shake = Math.max(shake, kind === "boss" ? 6 : 2.5);
          }
          if (t.mark === "under") {
            // Underground: the earth heaving up over it, cracked, and the ridge it leaves behind.
            let run = moleRuns.find((m) => m.id === t.id);
            if (!run && moleRuns.length < 30) moleRuns.push((run = { id: t.id, pts: [[t.x, t.y]], life: 60 * 15 }));
            if (run) {
              const [lx, ly] = run.pts[run.pts.length - 1]!;
              if (Math.hypot(t.x - lx, t.y - ly) > 60 && run.pts.length < 200) run.pts.push([t.x, t.y]);
              run.life = 60 * 15;
            }
            const heave = frozen() ? 0 : Math.sin(frame / 3 + t.id) * 10;
            ctx.fillStyle = "#6f5236";
            ctx.strokeStyle = "#2d1f12";
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.ellipse(t.x, t.y + 20, r * 0.95, r * 0.6 + heave, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = "rgba(30,20,10,0.8)";
            ctx.lineWidth = 6;
            for (let c = 0; c < 4; c++) {
              const a = c * 1.6 + t.id;
              ctx.beginPath();
              ctx.moveTo(t.x, t.y + 20);
              ctx.lineTo(t.x + Math.cos(a) * r * 0.5, t.y + 20 + Math.sin(a) * r * 0.32);
              ctx.lineTo(t.x + Math.cos(a + 0.3) * r * 0.8, t.y + 20 + Math.sin(a + 0.3) * r * 0.5);
              ctx.stroke();
            }
            if (!frozen() && frame % 4 === 0 && sparks.length < 700) sparks.push({ x: t.x + (Math.random() - 0.5) * r * 2, y: t.y + 30, vx: (Math.random() - 0.5) * 6, vy: -4 - Math.random() * 4, life: 18, max: 18, colour: "#8a6a44", size: 30 });
          } else if (kind === "saboteur") {
            // A miner: helmet and lamp, a shovel over the shoulder.
            ctx.strokeStyle = "#6b4a2a";
            ctx.lineWidth = 14;
            ctx.beginPath();
            ctx.moveTo(t.x - r * 0.7, t.y + r * 0.7);
            ctx.lineTo(t.x + r * 0.6, t.y - r * 0.9);
            ctx.stroke();
            blob(t.x + r * 0.72, t.y - r * 1.05, r * 0.2, "#a9adb8", 8);
            ctx.fillStyle = tint;
            ctx.strokeStyle = ink;
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.roundRect(t.x - r * 0.5, t.y - r * 0.2 + bob / 3, r, r * 0.9, r * 0.25);
            ctx.fill();
            ctx.stroke();
            blob(t.x, t.y - r * 0.4 + bob / 3, r * 0.42, "#e8c39e", 10);
            blob(t.x, t.y - r * 0.62 + bob / 3, r * 0.4, "#ffd166", 10);
            blob(t.x, t.y - r * 0.78 + bob / 3, r * 0.13, "#fff6c4", 6);
          } else if (kind === "healer") {
            // A robe, a halo, a green cross.
            ctx.fillStyle = tint;
            ctx.strokeStyle = ink;
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.moveTo(t.x, t.y - r * 0.5 + bob / 3);
            ctx.lineTo(t.x + r * 0.65, t.y + r * 0.8);
            ctx.lineTo(t.x - r * 0.65, t.y + r * 0.8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            blob(t.x, t.y - r * 0.55 + bob / 3, r * 0.38, "#f2e6d8", 9);
            ctx.strokeStyle = "#ffe98a";
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.ellipse(t.x, t.y - r * 1.05 + bob / 3, r * 0.4, r * 0.12, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(t.x - r * 0.08, t.y + r * 0.05, r * 0.16, r * 0.5);
            ctx.fillRect(t.x - r * 0.25, t.y + r * 0.22, r * 0.5, r * 0.16);
          } else if (kind === "bridger") {
            // A hard hat and a plank across the back.
            ctx.save();
            ctx.translate(t.x, t.y + bob / 3);
            ctx.rotate(-0.4);
            ctx.fillStyle = "#b07a3c";
            ctx.strokeStyle = ink;
            ctx.lineWidth = 9;
            ctx.beginPath();
            ctx.roundRect(-r * 1.3, -r * 0.2, r * 2.6, r * 0.32, 8);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            ctx.fillStyle = tint;
            ctx.strokeStyle = ink;
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.roundRect(t.x - r * 0.5, t.y - r * 0.15 + bob / 3, r, r * 0.9, r * 0.25);
            ctx.fill();
            ctx.stroke();
            blob(t.x, t.y - r * 0.4 + bob / 3, r * 0.4, "#e8c39e", 10);
            ctx.fillStyle = "#ffb000";
            ctx.strokeStyle = ink;
            ctx.beginPath();
            ctx.ellipse(t.x, t.y - r * 0.62 + bob / 3, r * 0.5, r * 0.28, 0, Math.PI, 0);
            ctx.fill();
            ctx.stroke();
          } else if (kind === "gremlin") {
            // Big ears, a grin, and a sack that fills up.
            for (const side of [-1, 1]) {
              ctx.fillStyle = tint;
              ctx.strokeStyle = ink;
              ctx.lineWidth = 8;
              ctx.beginPath();
              ctx.moveTo(t.x + side * r * 0.3, t.y - r * 0.3 + bob / 2);
              ctx.lineTo(t.x + side * r * 1.2, t.y - r * 0.8 + bob / 2);
              ctx.lineTo(t.x + side * r * 0.45, t.y + r * 0.05 + bob / 2);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            }
            blob(t.x, t.y + bob / 2, r * 0.6, tint, 9);
            ctx.fillStyle = "#ffe066";
            ctx.fillRect(t.x - r * 0.3, t.y - r * 0.15 + bob / 2, r * 0.18, r * 0.14);
            ctx.fillRect(t.x + r * 0.12, t.y - r * 0.15 + bob / 2, r * 0.18, r * 0.14);
            blob(t.x - r * 0.75, t.y + r * 0.45 + bob / 2, r * 0.38, "#c9a15a", 8);
            ctx.fillStyle = "#6b4a2a";
            ctx.font = `800 ${r * 0.45}px system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("$", t.x - r * 0.75, t.y + r * 0.47 + bob / 2);
          } else if (kind === "splitter" || kind === "splitling") {
            // Two blobs stuck together down a seam (a splitling is one, small and quick).
            if (kind === "splitter") {
              blob(t.x - r * 0.3, t.y + bob / 3, r * 0.55, tint, 10);
              blob(t.x + r * 0.3, t.y - bob / 3, r * 0.55, tint, 10);
              ctx.strokeStyle = "#ffffff";
              ctx.setLineDash([16, 14]);
              ctx.lineWidth = 8;
              ctx.beginPath();
              ctx.moveTo(t.x, t.y - r * 0.55);
              ctx.lineTo(t.x, t.y + r * 0.55);
              ctx.stroke();
              ctx.setLineDash([]);
            } else blob(t.x, t.y + bob / 2, r * 0.6, tint, 8);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(t.x - r * 0.25, t.y - r * 0.2, r * 0.14, r * 0.14);
            ctx.fillRect(t.x + r * 0.11, t.y - r * 0.2, r * 0.14, r * 0.14);
          } else if (kind === "mum") {
            // Cardigan, a handbag, curls.
            ctx.fillStyle = "#d98cb3";
            ctx.strokeStyle = ink;
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.roundRect(t.x - r * 0.6, t.y - r * 0.3, r * 1.2, r * 1.1, r * 0.35);
            ctx.fill();
            ctx.stroke();
            blob(t.x, t.y - r * 0.55, r * 0.38, "#f2d2bd", 10);
            for (let k = 0; k < 5; k++) blob(t.x + (k - 2) * r * 0.17, t.y - r * 0.88 + (k % 2) * r * 0.06, r * 0.14, "#c8c8d0", 5);
            ctx.strokeStyle = "#6b2a4a";
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.arc(t.x + r * 0.75, t.y + r * 0.05, r * 0.18, Math.PI, 0);
            ctx.stroke();
            shape2(ctx, "#8a2a5a", ink, () => ctx.roundRect(t.x + r * 0.5, t.y + r * 0.05, r * 0.5, r * 0.38, 10));
          } else if (kind === "flyer") {
            // Wings, a body, and its shadow on the ground well off to one side: it is up high.
            ctx.fillStyle = "rgba(0,0,0,0.25)";
            ctx.beginPath();
            ctx.ellipse(t.x + 90, t.y + 200, r * 0.8, r * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            const flap = frozen() ? 0.6 : 0.6 + Math.sin(frame / 3 + t.id) * 0.35;
            for (const side of [-1, 1]) {
              ctx.fillStyle = tint;
              ctx.strokeStyle = ink;
              ctx.lineWidth = 10;
              ctx.beginPath();
              ctx.moveTo(t.x, t.y + bob);
              ctx.lineTo(t.x + side * r * 1.5, t.y + bob - r * flap);
              ctx.lineTo(t.x + side * r * 1.1, t.y + bob + r * 0.3);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            }
            blob(t.x, t.y + bob, r * 0.45, tint);
            blob(t.x, t.y + bob - r * 0.55, r * 0.25, tint, 8);
          } else if (kind === "brute") {
            // Armoured and broad, a shield on one side, spikes on the shoulders.
            ctx.fillStyle = "#3a3d44";
            ctx.strokeStyle = ink;
            ctx.lineWidth = 14;
            ctx.beginPath();
            ctx.roundRect(t.x - r * 0.8, t.y - r * 0.75, r * 1.6, r * 1.5, r * 0.35);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = tint;
            ctx.beginPath();
            ctx.roundRect(t.x - r * 0.6, t.y - r * 0.6, r * 1.2, r * 1.2, r * 0.3);
            ctx.fill();
            for (const side of [-1, 1]) solid(TRI, t.x + side * r * 0.75, t.y - r * 0.7, r * 0.25, "#cfd3da", side * 0.3);
            blob(t.x + r * 0.85, t.y + r * 0.1, r * 0.45, "#6b707a", 12);
          } else if (kind === "boss") {
            // Big, crimson, horned, a cape behind it.
            ctx.fillStyle = "#5a0f1e";
            ctx.beginPath();
            ctx.moveTo(t.x - r, t.y - r * 0.3);
            ctx.lineTo(t.x + r, t.y - r * 0.3);
            ctx.lineTo(t.x + r * 1.2, t.y + r * 1.1);
            ctx.lineTo(t.x - r * 1.2, t.y + r * 1.1);
            ctx.closePath();
            ctx.fill();
            solid(BOSS, t.x, t.y, r, tint);
            for (const side of [-1, 1]) {
              ctx.strokeStyle = "#e8d6c0";
              ctx.lineWidth = r * 0.16;
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(t.x + side * r * 0.35, t.y - r * 0.55);
              ctx.quadraticCurveTo(t.x + side * r * 0.9, t.y - r * 0.9, t.x + side * r * 0.7, t.y - r * 1.35);
              ctx.stroke();
            }
            solid(STAR, t.x, t.y, r * 0.3, "#ffd166", frame / 20);
          } else if (kind === "runner") {
            // Leaning into it, with streaks behind.
            ctx.strokeStyle = tint;
            ctx.globalAlpha = 0.4;
            ctx.lineWidth = 14;
            for (let k = 0; k < 3; k++) {
              ctx.beginPath();
              ctx.moveTo(t.x - r * 0.4 + k * r * 0.4, t.y - r * 1.2);
              ctx.lineTo(t.x - r * 0.4 + k * r * 0.4, t.y - r * 2);
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
            ctx.fillStyle = tint;
            ctx.strokeStyle = ink;
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.ellipse(t.x, t.y + bob / 2, r * 0.45, r * 0.8, 0.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            blob(t.x + r * 0.2, t.y - r * 0.7 + bob / 2, r * 0.32, tint, 8);
            ctx.fillStyle = "#64f0ff";
            ctx.fillRect(t.x + r * 0.05, t.y - r * 0.8 + bob / 2, r * 0.35, r * 0.14);
          } else if (kind === "swarm") {
            // A huddle of little ones.
            for (let k = 0; k < 5; k++) {
              const a = (k * Math.PI * 2) / 5 + t.id;
              const wob = frozen() ? 0 : Math.sin(frame / 4 + k + t.id) * 8;
              blob(t.x + Math.cos(a) * r * 0.55, t.y + Math.sin(a) * r * 0.55 + wob, r * 0.42, tint, 8);
            }
            blob(t.x, t.y, r * 0.45, tint, 8);
          } else {
            // A grunt: helmet, body and spear.
            ctx.strokeStyle = "#cfd3da";
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.moveTo(t.x + r * 0.6, t.y + r * 0.8);
            ctx.lineTo(t.x + r * 0.9, t.y - r * 1.1);
            ctx.stroke();
            ctx.fillStyle = tint;
            ctx.strokeStyle = ink;
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.roundRect(t.x - r * 0.5, t.y - r * 0.2 + bob / 3, r, r * 0.9, r * 0.25);
            ctx.fill();
            ctx.stroke();
            blob(t.x, t.y - r * 0.45 + bob / 3, r * 0.45, tint, 10);
            ctx.fillStyle = "#3a0d12";
            ctx.fillRect(t.x - r * 0.3, t.y - r * 0.45 + bob / 3, r * 0.6, r * 0.14);
          }
          if (pose) {
            ctx.restore();
            // In the dark, its eyes.
            paintEyes(ctx, t.x, t.y - pose.bob, r, daylight(waveOf(view), /Boss/.test(view.stage ?? "")).dark, t.mark === "elite" ? ELITE_COLOURS[labelOf(t) ?? ""] : undefined);
          }
          if (t.mark === "elite") drawElite(t, frame);
          else if (labelOf(t)) drawNemesis(t, frame);
          // Its health only once it's hurt; an elite's bar in its gift's colour.
          if (t.health !== undefined && t.health < 1000 && kind !== "boss" && t.mark !== "under") {
            const w = Math.max(160, t.r * 1.8);
            ctx.fillStyle = "rgba(0,0,0,0.55)";
            ctx.fillRect(t.x - w / 2, t.y - t.r - 110, w, 32);
            ctx.fillStyle = t.mark === "elite" ? (ELITE_COLOURS[labelOf(t) ?? ""] ?? "#ffffff") : t.health > 500 ? "#5ee6a0" : t.health > 250 ? "#ffd166" : "#ff5a6e";
            ctx.fillRect(t.x - w / 2, t.y - t.r - 110, (w * t.health) / 1000, 32);
          }
        } else {
          const r = t.r * 1.6;
          ctx.drawImage(stamp(colour, false), t.x - r, t.y - r, r * 2, r * 2);
        }
      }

      if (tower) {
        lastCreeps = seenCreeps;
        // Forget where creeps were once they're gone.
        if (creepWas.size > 400) for (const [id, w] of creepWas) if (frame - w[2] > 120) creepWas.delete(id);
      }

      for (const b of beams) {
        const left = b.life / b.max;
        ctx.globalAlpha = left;
        ctx.strokeStyle = b.colour;
        ctx.lineCap = "round";
        if (b.kind === "lob") {
          // The shell on its way: a dot along an arc.
          const p = 1 - left;
          const x = b.x + (b.tx - b.x) * p;
          const y = b.y + (b.ty - b.y) * p - Math.sin(p * Math.PI) * 500;
          ctx.globalAlpha = 1;
          ctx.fillStyle = "#1d1a16";
          ctx.beginPath();
          ctx.arc(x, y, 60, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.lineWidth = b.kind === "bolt" ? 26 : 20;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        if (b.kind === "bolt") {
          // Lightning: a few kinks on the way, different every frame.
          for (let i = 1; i < 4; i++) ctx.lineTo(b.x + ((b.tx - b.x) * i) / 4 + (Math.random() - 0.5) * 160, b.y + ((b.ty - b.y) * i) / 4 + (Math.random() - 0.5) * 160);
        }
        ctx.lineTo(b.tx, b.ty);
        ctx.stroke();
        ctx.lineWidth = 8;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      for (const r of rings) {
        ctx.globalAlpha = r.life / r.max;
        ctx.strokeStyle = r.colour;
        ctx.lineWidth = 40 + 60 * (r.life / r.max);
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const p of sparks) {
        const left = p.life / p.max;
        if (p.kind === "fire" || p.kind === "flash") {
          const age = 1 - left;
          const colour = p.kind === "flash" ? p.colour : age < 0.15 ? "#fff6dc" : age < 0.4 ? "#ffb347" : age < 0.65 ? "#ff6a1a" : "#c43212";
          const r = p.size * (p.kind === "flash" ? left : 0.65 + 0.7 * age);
          ctx.globalAlpha = p.kind === "flash" ? left : Math.min(1, left * 1.5);
          ctx.globalCompositeOperation = "lighter";
          ctx.drawImage(stamp(colour, false), p.x - r, p.y - r, r * 2, r * 2);
          ctx.globalCompositeOperation = "source-over";
        } else if (p.kind === "smoke") {
          const r = p.size * (0.65 + 1.6 * (1 - left));
          ctx.globalAlpha = 0.42 * Math.pow(left, 1.3);
          ctx.fillStyle = p.colour;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = left;
          ctx.fillStyle = p.colour;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        }
      }
      if (tower) towerSky(view, frame, false);
      weatherOver(view, frame);
      // A blizzard: the field whitened, and snow blowing across it, for as long as it lasts.
      const snow = (frostUntil - performance.now()) / 4000;
      if (snow > 0) {
        ctx.fillStyle = `rgba(210,240,255,${0.22 * Math.min(1, snow * 3)})`;
        ctx.fillRect(0, 0, FW, FH);
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        for (let k = 0; k < 120; k++) {
          const x = (k * 977 + (frozen() ? 0 : frame * (40 + (k % 5) * 9))) % FW;
          const y = (k * 2311 + (frozen() ? 0 : frame * 14)) % FH;
          ctx.fillRect(x, y, 18 + (k % 3) * 8, 18 + (k % 3) * 8);
        }
      }
      sayWords();
      ctx.globalAlpha = 1;

      hud(view, frame);
    },
  };
}
