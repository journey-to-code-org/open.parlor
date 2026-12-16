// Cinderkeep's pictures. The game began as a Unity project whose art is two packs: "Hero and
// Opponents" (by Szadzi art: the hero and five enemies, a file a frame) and "PlatformerSet1" (the
// tile sheets, backdrops, torches, diamonds). They are in packages/web/public/cinder/art/, in the
// folders they had in the Unity project's Assets folder. If the folder is empty the game draws
// stand-ins of its own (draw.ts), and any single file that is missing falls back to its stand-in.
import type { EnemyKind } from "./level";
import type { EnemyState, PlayerState } from "./sim";

const HERO = "Hero and Opponents/Sprites/Player/";
const SET = "PlatformerSet1/";
const frames = (stem: string, count: number, pad = 0) => Array.from({ length: count }, (_, i) => `${stem}${String(i + 1).padStart(pad, "0")}.png`);

/** An animation: its frames' files, how many a second, and whether it goes round or stops on its last. */
export interface Anim { files: string[]; fps: number; loop: boolean }
const anim = (files: string[], fps: number, loop = true): Anim => ({ files, fps, loop });

export type HeroAnim = Exclude<PlayerState, "attack"> | "attack0" | "attack1" | "attack2";
export const HERO_ANIMS: Record<HeroAnim, Anim> = {
  // These four are the clips the Unity project's Animator had, frame for frame, at its twelve a second.
  idle: anim([...frames(`${HERO}Idle/idle-`, 6), ...frames(`${HERO}Idle/idle-with-weapon-`, 6)], 12),
  run: anim(frames(`${HERO}Run/run-`, 12), 12),
  jump: anim(frames(`${HERO}Jump/jump-`, 7), 12, false),
  fall: anim(frames(`${HERO}Jump/jump-`, 14).slice(8), 12, false),
  // The rest the project had not got to; the pack has frames for them.
  attack0: anim(frames(`${HERO}Attacks/attack-A`, 8), 30, false),
  attack1: anim(frames(`${HERO}Attacks/attack-B`, 7), 26, false),
  attack2: anim(frames(`${HERO}Attacks/attack-C`, 10), 24, false),
  airAttack: anim(frames(`${HERO}Jump/attack-in-air-A`, 7), 24, false),
  roll: anim(frames(`${HERO}Roll/roll-`, 14), 34, false),
  block: anim(frames(`${HERO}ShieldBlock/shield-block-center-`, 2), 10, false),
  climb: anim(frames(`${HERO}Climb/climb-`, 16), 16),
  hurt: anim(frames(`${HERO}Hit/hit-with-weapon-A`, 4), 14, false),
  dead: anim(frames(`${HERO}Dead/dead-`, 6), 8, false),
};

type EnemyAnim = "idle" | "walk" | "attack" | "hurt" | "dead" | "jump";
const enemy = (n: number, counts: Record<EnemyAnim, number>, walk = "walk-"): Record<EnemyAnim, Anim> => {
  const at = `Hero and Opponents/Sprites/Enemy${n}/`;
  return {
    idle: anim(frames(`${at}idle-`, counts.idle), 6),
    walk: anim(frames(`${at}${walk}`, counts.walk), 10),
    attack: anim(frames(`${at}attack-A`, counts.attack), 18, false),
    hurt: anim(frames(`${at}hit-`, counts.hurt), 12, false),
    dead: anim(frames(`${at}dead-`, counts.dead), 8, false),
    jump: anim(frames(`${at}jump-`, counts.jump), 10, false),
  };
};
/**
 * Which of the pack's five opponents each kind of enemy is drawn as: a skeleton with a sword, a dead
 * man behind a shield, a shadow that lies as a mound, a spearman, an archer. The Keeper is the
 * spearman, far bigger.
 */
export const ENEMY_ANIMS: Record<EnemyKind | "keeper", Record<EnemyAnim, Anim>> = {
  grunt: enemy(1, { idle: 4, walk: 6, attack: 8, hurt: 3, dead: 4, jump: 6 }),
  shield: enemy(2, { idle: 4, walk: 6, attack: 12, hurt: 3, dead: 4, jump: 5 }),
  brute: enemy(3, { idle: 4, walk: 4, attack: 10, hurt: 3, dead: 5, jump: 0 }),
  leaper: enemy(4, { idle: 2, walk: 6, attack: 6, hurt: 3, dead: 4, jump: 5 }),
  archer: enemy(5, { idle: 2, walk: 12, attack: 6, hurt: 4, dead: 4, jump: 6 }, "run-"),
  keeper: enemy(4, { idle: 2, walk: 6, attack: 6, hurt: 3, dead: 4, jump: 5 }),
  // The three made from the others' pictures: see ENEMY_LOOK. The wisp has none; it is drawn as a light.
  wisp: enemy(1, { idle: 0, walk: 0, attack: 0, hurt: 0, dead: 0, jump: 0 }),
  spitter: enemy(3, { idle: 4, walk: 4, attack: 10, hurt: 3, dead: 5, jump: 0 }),
  captain: enemy(1, { idle: 4, walk: 6, attack: 8, hurt: 3, dead: 4, jump: 6 }),
};
/** How much bigger than life a kind is drawn, and a tint to tell it from the one whose pictures it borrows. */
export const ENEMY_LOOK: Partial<Record<EnemyKind | "keeper", { scale?: number; tint?: string }>> = {
  keeper: { scale: 1.8 },
  spitter: { tint: "hue-rotate(110deg) saturate(2.5) brightness(1.5)" },
  captain: { scale: 1.3, tint: "sepia(1) saturate(3) hue-rotate(-25deg)" },
};
/** The pack's opponents are drawn facing this way (1 right, -1 left). Change it if one walks backwards. */
export const ENEMY_FACES: Record<EnemyKind | "keeper", 1 | -1> = { grunt: 1, shield: 1, brute: 1, leaper: 1, archer: 1, keeper: 1, wisp: 1, spitter: 1, captain: 1 };
/**
 * How big a figure's pixels are drawn. In the Unity project a figure's picture was a hundred pixels
 * to the unit and a tile (sixteen pixels) a quarter of a unit, so one of its pixels is 0.64 of a
 * tile's.
 */
export const FIGURE_SCALE = 16 / 25;

export function enemyAnim(state: EnemyState, kind: EnemyKind | "keeper"): EnemyAnim {
  const has = (name: EnemyAnim) => ENEMY_ANIMS[kind][name].files.length > 0;
  switch (state) {
    case "patrol": case "chase": case "charge": return "walk";
    case "windup": case "strike": return "attack";
    case "leap": return has("jump") ? "jump" : "attack";
    case "hurt": case "stunned": return "hurt";
    case "dead": return "dead";
    default: return "idle";
  }
}

export const BACKDROPS = ["01 background.png", "02 background.png", "03 background A.png", "04 background.png", "05 background.png"].map((name) => SET + name);
export const SMALL = {
  gem: anim(frames(`${SET}Animated/diamond-`, 5, 2), 8),
  torch: anim(frames(`${SET}Animated/torch-A-`, 4, 2), 9),
  light: anim(frames(`${SET}Animated/light-`, 4, 2), 7),
};

/** A picture, and where the figure in it is: its box of solid pixels, so feet can be put on the floor. */
export interface Sprite { image: HTMLImageElement; left: number; top: number; right: number; bottom: number }

export interface Art {
  /** Whether the packs were found. */
  real: boolean;
  /** The tile sheets, in the level's order. */
  sheets: HTMLImageElement[];
  get(file: string): Sprite | undefined;
}

export const NO_ART: Art = { real: false, sheets: [], get: () => undefined };

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(url));
    image.src = url;
  });
}

function measure(image: HTMLImageElement): Sprite {
  const whole: Sprite = { image, left: 0, top: 0, right: image.width, bottom: image.height };
  try {
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    let left = image.width, top = image.height, right = 0, bottom = 0;
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if (data[(y * image.width + x) * 4 + 3]! > 40) { if (x < left) left = x; if (x >= right) right = x + 1; if (y < top) top = y; if (y >= bottom) bottom = y + 1; }
    return right > left ? { image, left, top, right, bottom } : whole;
  } catch {
    return whole;
  }
}

/**
 * Looks for the packs under `base` (the art folder's address, ending in a slash). The tile sheets
 * are asked for first: without them there is nothing to draw the level with, and the stand-ins are used.
 */
export async function loadArt(base: string, sheetPaths: string[]): Promise<Art> {
  const url = (file: string) => base + file.split("/").map(encodeURIComponent).join("/");
  let sheets: HTMLImageElement[];
  try {
    // A server that answers every unknown address with the page itself would "find" the sheet: ask what it is.
    const probe = await fetch(url(sheetPaths[0] ?? ""), { method: "HEAD" });
    if (!probe.ok || !(probe.headers.get("content-type") ?? "").startsWith("image/")) return NO_ART;
    sheets = await Promise.all(sheetPaths.map((path) => load(url(path))));
  } catch {
    return NO_ART;
  }
  const files = new Set<string>([...BACKDROPS, ...Object.values(SMALL).flatMap((a) => a.files), ...Object.values(HERO_ANIMS).flatMap((a) => a.files), ...Object.values(ENEMY_ANIMS).flatMap((set) => Object.values(set).flatMap((a) => a.files))]);
  const sprites = new Map<string, Sprite>();
  await Promise.all([...files].map(async (file) => { try { sprites.set(file, measure(await load(url(file)))); } catch { /* its stand-in is drawn */ } }));
  return { real: true, sheets, get: (file) => sprites.get(file) };
}

/** The frame of an animation that is showing `t` seconds in. */
export function frameAt(a: Anim, t: number): string | undefined {
  if (!a.files.length) return undefined;
  const i = Math.floor(Math.max(0, t) * a.fps);
  return a.files[a.loop ? i % a.files.length : Math.min(i, a.files.length - 1)];
}
