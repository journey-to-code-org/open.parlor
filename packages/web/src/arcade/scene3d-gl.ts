// The three.js half of the 3-D arcade games (see scene3d.ts, which loads this on demand).
//
// A game's view says what things are and where, in the field's own units; a world here decides what
// each looks like, as screen.ts does for the flat drawing. There is one world per game that has a
// scene: Tower of Ryan's is a model of a valley on a table, with the road through it, the gate at
// the bottom and the cave the creeps come out of at the top; Shitstorm's is the storm itself, seen
// from over the tail of your plunger-nosed plane.
//
// Scene units are field units / 1000, with x to the right, up as height and z down the screen (the
// field's y). The camera is tipped back from straight overhead and set so that the whole field is
// in the picture; `pick` and `project` turn a spot of the canvas into a spot of the field and back,
// which is all the table needs to know about it.
import { gridOf, outlineOf, tracePath } from "./tower/hexgrid";
import { buildableOf, labelOf, siegeGround, type RoadPlacing } from "./tower/ground";
import { creepPose, daylight, hexOf, Wear } from "./tower/looks";
import { paintWear, rainy } from "./tower/paint2d";
import { FrameWatch } from "./tower/quality";
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  OctahedronGeometry,
  PCFShadowMap,
  PCFSoftShadowMap,
  PerspectiveCamera,
  LinearFilter,
  MirroredRepeatWrapping,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  Texture,
  TextureLoader,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TetrahedronGeometry,
  TorusGeometry,
  Vector3,
  Vector4,
  WebGLRenderer,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ArcadeBuild, ArcadeEvent, ArcadeGameId, ArcadeThing, ArcadeView } from "@journey-to-code/games";
import type { Arcade3d, ArcadeFrame3d } from "./scene3d";
import { bulwarkLook, loadBulwarkLook, lookMotion } from "./bulwark-look";
import { finish3d, type Finish3d, type Wave3d } from "./finish3d";
import { BOSS_ART, DROP_ART, PLACE_ART, bossPicture, hazardArt, type BossArt } from "./storm/assets";
import { paintBulletGlow, paintDropping } from "./storm/dropping";
import { stormLook } from "./storm/mode";
import { CANYON, PLACES, placeFlash, placeTurn, stormNextPlace, stormPlace, type StormPlace } from "./storm/place";
import { outlineBuildable, paintLaidRoad, paintRoads, reachOut, roadHalf, roadLines, wallShape, type WallShape } from "./road";
import { ELITE_COLOURS, toneOf } from "./screen";

const K = 0.001;
/** Tower of Ryan's grass, board and land round about alike. */
const TURF = "#37733a";
/** How far past the field's top and bottom edges Tower of Ryan's roads are painted (field units). */
const REACH_OUT = 1500;
const UP = new Vector3(0, 1, 0);
const NO_FLASH = [0, 0, 0, 0] as const;
const SEAT_TONES = ["blue", "red", "green", "gold"];
const seatColour = (seat: number | undefined) => toneOf(SEAT_TONES[(seat ?? 0) % SEAT_TONES.length]);

// ---- Making things ---------------------------------------------------------------------------------
const paints = new Map<string, MeshStandardMaterial>();
/** A plain painted surface, shared by everything of that colour. */
function paint(color: string, rough = 0.8, metal = 0, glow = 0): MeshStandardMaterial {
  const key = `${color}/${rough}/${metal}/${glow}`;
  let m = paints.get(key);
  if (!m) {
    paints.set(key, (m = new MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: glow ? color : "#000000", emissiveIntensity: glow })));
    m.userData.shared = true;
  }
  return m;
}
const neons = new Map<string, MeshBasicMaterial>();
/**
 * A light with a shape: brighter than its colour by `much`, so where the picture is finished it
 * glows, and where it isn't it is simply bright. What the newer foes are made of.
 */
function neon(color: string, much = 1.7): MeshBasicMaterial {
  const key = `${color}/${much}`;
  let m = neons.get(key);
  if (!m) {
    neons.set(key, (m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(much), toneMapped: false })));
    m.userData.shared = true;
  }
  return m;
}
const lights = new Map<string, MeshBasicMaterial>();
/** Something that glows by itself. */
function lit(color: string): MeshBasicMaterial {
  let m = lights.get(color);
  if (!m) {
    lights.set(color, (m = new MeshBasicMaterial({ color })));
    m.userData.shared = true;
  }
  return m;
}
function put<T extends Object3D>(parent: Object3D, o: T, x = 0, y = 0, z = 0): T {
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
const solid = (g: BufferGeometry, m: Material, shadow = true) => {
  const o = new Mesh(g, m);
  o.castShadow = shadow;
  o.receiveShadow = shadow;
  return o;
};
const box = (w: number, h: number, d: number, m: Material) => solid(new BoxGeometry(w, h, d), m);
const drum = (top: number, bottom: number, h: number, m: Material, sides = 16) => solid(new CylinderGeometry(top, bottom, h, sides), m);
const ball = (r: number, m: Material, sx = 1, sy = 1, sz = 1) => {
  const o = solid(new SphereGeometry(r, 16, 12), m);
  o.scale.set(sx, sy, sz);
  return o;
};
const spike = (r: number, h: number, m: Material, sides = 12) => solid(new ConeGeometry(r, h, sides), m);
/**
 * Spheres for the creeps, of which a wave can have hundreds: one sphere geometry each size of
 * detail, shared and scaled, never freed (`scrap` leaves shared geometry alone). Small parts
 * cast no shadow.
 */
const UNIT_SPHERES = [new SphereGeometry(1, 16, 12), new SphereGeometry(1, 8, 6)];
const orb = (r: number, m: Material, sx = 1, sy = 1, sz = 1) => {
  const o = solid(UNIT_SPHERES[r < 0.3 ? 1 : 0]!, m, r >= 0.3);
  o.scale.set(r * sx, r * sy, r * sz);
  return o;
};
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, n: () => number) => void, seed = 11): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  // Already sRGB. Asking the context for a colour space makes some Windows drivers upload a black texture.
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  draw(g, rng(seed));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/**
 * A canvas texture painted by `draw`, which can be painted again in place: all of it, or only a
 * rectangle (in canvas pixels), the rest left as it was. `draw` is handed the same dice every time,
 * so what it paints outside a change comes out the same; the texture is uploaded again, never made anew.
 */
interface LiveTexture {
  texture: CanvasTexture;
  repaint(rect?: readonly [x: number, y: number, w: number, h: number]): void;
}
function liveTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, n: () => number) => void, seed = 11): LiveTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const repaint = (rect?: readonly [number, number, number, number]) => {
    g.save();
    if (rect) {
      const [x, y, rw, rh] = [Math.max(0, Math.floor(rect[0])), Math.max(0, Math.floor(rect[1])), Math.ceil(rect[2]) + 1, Math.ceil(rect[3]) + 1];
      g.beginPath();
      g.rect(x, y, rw, rh);
      g.clip();
      g.clearRect(x, y, rw, rh);
    } else g.clearRect(0, 0, w, h);
    draw(g, rng(seed));
    g.restore();
    texture.needsUpdate = true;
  };
  repaint();
  return { texture, repaint };
}

/**
 * Free a group of the land altogether: geometry, the materials it made for itself and their
 * textures, and sprites' too (anything marked `shared` is left, for others use it).
 */
function scrapLand(o: Object3D) {
  o.traverse((x) => {
    const mats = (x as Mesh).material as Material | Material[] | undefined;
    if (!mats) return;
    for (const mat of Array.isArray(mats) ? mats : [mats]) {
      if (mat.userData.shared) continue;
      const map = (mat as MeshBasicMaterial).map;
      if (map && !map.userData.shared) map.dispose();
      mat.dispose();
    }
  });
  scrap(o);
}

/**
 * Free a Tower of Ryan tower or creep: its geometry, as `scrap` does, and its materials too, which
 * its model made for itself alone (`scrap` leaves materials, which other scenes' models share).
 */
function scrapModel(o: Object3D) {
  o.traverse((x) => {
    const m = x as Mesh;
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (!mat.userData.shared) mat.dispose();
  });
  scrap(o);
}
/** Free what a group holds on the graphics card, and take it out of the scene. */
function scrap(o: Object3D) {
  o.traverse((x) => {
    const m = x as Mesh;
    if (m.isMesh && !m.geometry.userData.shared) m.geometry.dispose();
  });
  o.removeFromParent();
}

// ---- What flies apart: sparks, rings, beams, and the fire of a blast --------------------------------
interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; colour: Color; fall: number; streak?: number; floor?: boolean }
/** A solid scrap of something, tumbling: a plank, a feather, a sheet of paper. It is lit like anything else. */
interface Chunk { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; w: number; h: number; d: number; colour: Color; fall: number; axis: Vector3; turn: number; spin: number; drag: number }
interface Glow { light: PointLight; strength: number; life: number; max: number }
interface Ring { mesh: Mesh; r: number; grow: number; life: number; max: number }
interface Beam { mesh: Mesh; from: Vector3; to: Vector3; life: number; max: number; kind: "line" | "bolt" | "lob"; wide: number }
interface Puff { sprite: Sprite; vx: number; vy: number; vz: number; life: number; max: number; size: number; grow: number; kind: "fire" | "smoke" | "flash" }

/**
 * What a scene can ask for beyond the sparks every game has: more of them, `hot` (how much brighter
 * than white fire is, where the picture is finished by finish3d and glows), lights that a blast
 * throws on what is round it, solid scraps, and rings of bent air.
 */
interface EffectsWanted { sparks?: number; hot?: number; lights?: number; chunks?: number; waves?: boolean; floor?: boolean }

function effects(scene: Scene, wanted: EffectsWanted = {}) {
  const MAX = wanted.sparks ?? 700;
  const HOT = wanted.hot ?? 1;
  /** Whether what falls stops at the ground (a table) or keeps falling (the sky). */
  const FLOOR = wanted.floor ?? true;
  const sparkMesh = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshBasicMaterial({ color: new Color(HOT, HOT, HOT), toneMapped: false }), MAX);
  sparkMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  sparkMesh.count = 0;
  scene.add(sparkMesh);
  let sparks: Spark[] = [];
  let rings: Ring[] = [];
  let beams: Beam[] = [];
  // Where fire glows, a ring is a thin bright line; elsewhere the band it always was.
  const ringShape = new RingGeometry(HOT > 1 ? 0.94 : 0.82, 1, HOT > 1 ? 64 : 40).rotateX(-Math.PI / 2);
  const rod = new CylinderGeometry(1, 1, 1, 6).rotateX(Math.PI / 2);
  const shell = new SphereGeometry(0.07, 10, 8);
  const m4 = new Matrix4();
  const q = new Quaternion();
  const size = new Vector3();
  const here = new Vector3();
  const tint = new Map<string, Color>();
  const colourOf = (c: string) => tint.get(c) ?? (tint.set(c, new Color(c)), tint.get(c)!);
  const soft = canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.4, "#ffffffcc");
    grad.addColorStop(1, "#ffffff00");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
  let puffs: Puff[] = [];
  const spare: Sprite[] = [];
  // Lights for what burns: a few, lent to whichever blast is brightest and taken back as it fades.
  const glows: Glow[] = Array.from({ length: wanted.lights ?? 0 }, () => {
    const light = new PointLight(0xffffff, 0, 6, 1.6);
    scene.add(light);
    return { light, strength: 0, life: 0, max: 1 };
  });
  const waves: Wave3d[] = [];
  const MAXC = wanted.chunks ?? 0;
  const chunkMesh = MAXC ? new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#ffffff", roughness: 0.75 }), MAXC) : null;
  if (chunkMesh) {
    chunkMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    chunkMesh.frustumCulled = false;
    chunkMesh.count = 0;
    scene.add(chunkMesh);
  }
  let chunks: Chunk[] = [];
  const FORWARD = new Vector3(0, 0, 1);
  const way = new Vector3();
  /** A soft blob: fire and a flash add their light, smoke sits over the picture. Sprites are kept and used again. */
  function puff(x: number, y: number, z: number, kind: Puff["kind"], colour: string, size0: number, life: number, vx: number, vy: number, vz: number, grow: number) {
    if (puffs.length > 480) return;
    const sprite = spare.pop() ?? new Sprite(new SpriteMaterial({ map: soft, transparent: true, depthWrite: false, toneMapped: false }));
    const material = sprite.material as SpriteMaterial;
    material.color.set(colour);
    if (kind !== "smoke") material.color.multiplyScalar(HOT);
    material.opacity = 0.85;
    material.blending = kind === "smoke" ? NormalBlending : AdditiveBlending;
    material.depthWrite = false;
    material.toneMapped = false;
    sprite.position.set(x, y, z);
    sprite.scale.set(size0, size0, 1);
    sprite.renderOrder = 5;
    sprite.visible = true;
    scene.add(sprite);
    puffs.push({ sprite, vx, vy, vz, life, max: life, size: size0, grow, kind });
  }
  const dropPuff = (p: Puff) => {
    p.sprite.removeFromParent();
    spare.push(p.sprite);
  };

  return {
    waves,
    puff,
    /** A burst of bits from a spot: `speed` is scene units a tick, `fall` how hard they are pulled down. */
    burst(x: number, y: number, z: number, n: number, colour: string, speed: number, life: number, size0 = 0.05, fall = 0.004) {
      for (let i = 0; i < n && sparks.length < MAX; i++) {
        const a = Math.random() * Math.PI * 2;
        const up = Math.random();
        const v = speed * (0.35 + Math.random() * 0.65);
        sparks.push({ x, y, z, vx: Math.cos(a) * v, vy: up * v * 1.1, vz: Math.sin(a) * v, life, max: life, size: size0 * (0.6 + Math.random() * 0.8), colour: colourOf(colour), fall, floor: FLOOR });
      }
    },
    /** Sparks drawn out along the way they are going, thrown every way at once (up and down too): what a blast in the air throws. */
    shower(x: number, y: number, z: number, n: number, colour: string, speed: number, life: number, size0 = 0.03, fall = 0.002, streak = 5) {
      for (let i = 0; i < n && sparks.length < MAX; i++) {
        const a = Math.random() * Math.PI * 2;
        const lift = Math.random() * 1.6 - 0.6;
        const flat = Math.sqrt(Math.max(0.05, 1 - Math.min(1, lift * lift)));
        const v = speed * (0.3 + Math.random() * 0.7);
        const long = life * (0.6 + Math.random() * 0.4);
        sparks.push({ x, y, z, vx: Math.cos(a) * v * flat, vy: lift * v, vz: Math.sin(a) * v * flat, life: long, max: long, size: size0 * (0.6 + Math.random() * 0.8), colour: colourOf(colour), fall, streak });
      }
    },
    /** One spark, sent where it is told. */
    spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: string, life: number, size0: number, fall = 0, streak = 0) {
      if (sparks.length < MAX) sparks.push({ x, y, z, vx, vy, vz, life, max: life, size: size0, colour: colourOf(colour), fall, streak });
    },
    /** Bits going round a spot and out from it, as water goes round a bowl. */
    swirl(x: number, y: number, z: number, n: number, colour: string, speed: number, life: number, size0 = 0.035) {
      for (let i = 0; i < n && sparks.length < MAX; i++) {
        const a = Math.random() * Math.PI * 2;
        const far = 0.1 + Math.random() * 0.5;
        const v = speed * (0.5 + Math.random() * 0.5);
        const long = life * (0.6 + Math.random() * 0.4);
        // Mostly round, a little outward.
        sparks.push({ x: x + Math.cos(a) * far, y: y + Math.random() * 0.2, z: z + Math.sin(a) * far, vx: (-Math.sin(a) * 0.9 + Math.cos(a) * 0.45) * v, vy: Math.random() * v * 0.25, vz: (Math.cos(a) * 0.9 + Math.sin(a) * 0.45) * v, life: long, max: long, size: size0 * (0.6 + Math.random() * 0.8), colour: colourOf(colour), fall: 0.0006, streak: 4 });
      }
    },
    /** Solid scraps thrown out, tumbling: `w`, `h` and `d` are a scrap's size, give or take. Needs `chunks`. */
    scraps(x: number, y: number, z: number, n: number, colour: string, speed: number, life: number, w: number, h: number, d: number, fall = 0.004, drag = 0.97) {
      for (let i = 0; i < n && chunks.length < MAXC; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.3 + Math.random() * 0.7);
        const k = 0.6 + Math.random() * 0.8;
        const long = life * (0.7 + Math.random() * 0.3);
        chunks.push({ x, y, z, vx: Math.cos(a) * v, vy: (Math.random() * 1.5 - 0.3) * v, vz: Math.sin(a) * v, life: long, max: long, w: w * k, h: h * k, d: d * k, colour: colourOf(colour), fall, axis: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), turn: Math.random() * 6, spin: (Math.random() - 0.5) * 0.7, drag });
      }
    },
    /** One scrap blown across: a sheet of paper, a piece of something. It doesn't fall; it turns over as it goes. Needs `chunks`. */
    blown(x: number, y: number, z: number, vx: number, vz: number, colour: string, life: number, w: number, h: number, d: number) {
      if (chunks.length >= MAXC) return;
      chunks.push({ x, y, z, vx, vy: (Math.random() - 0.5) * 0.004, vz, life, max: life, w, h, d, colour: colourOf(colour), fall: 0, axis: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), turn: Math.random() * 6, spin: (Math.random() - 0.5) * 0.5, drag: 1 });
    },
    /** Light thrown on what is round a spot, fading. Needs `lights`; takes the dimmest one going. */
    glow(x: number, y: number, z: number, colour: string, strength: number, life: number, reach = 6) {
      let pick: Glow | undefined;
      for (const g of glows) if (!pick || g.strength * (g.life / g.max) < pick.strength * (pick.life / pick.max)) pick = g;
      if (!pick || pick.strength * (pick.life / pick.max) > strength) return;
      pick.light.color.set(colour);
      pick.light.position.set(x, y, z);
      pick.light.distance = reach;
      pick.strength = strength;
      pick.life = pick.max = life;
    },
    /** A ring of bent air going out along the ground. Shown only where the picture is finished by finish3d. */
    wave(x: number, y: number, z: number, r: number, power: number, life: number) {
      if (!wanted.waves || lookMotion() === 0) return;
      waves.push({ x, y, z, r, power, age: 0, life });
      if (waves.length > 8) waves.shift();
    },
    ring(x: number, y: number, z: number, r: number, grow: number, life: number, colour: string) {
      if (rings.length > 50) return;
      const mesh = new Mesh(ringShape, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(HOT), transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false }));
      mesh.position.set(x, y, z);
      scene.add(mesh);
      rings.push({ mesh, r, grow, life, max: life });
    },
    beam(from: Vector3, to: Vector3, colour: string, kind: Beam["kind"], life: number, wide = 0.02) {
      if (beams.length > 80) return;
      const mesh = kind === "lob" ? new Mesh(shell, lit("#2a2622")) : new Mesh(rod, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(HOT), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
      scene.add(mesh);
      beams.push({ mesh, from: from.clone(), to: to.clone(), life, max: life, kind, wide });
    },
    /**
     * A blast in the manner of Over the Hill: a flash, fire that burns from white down to red,
     * a column going up, smoke that hangs, earth and sparks thrown out, and two rings of air.
     * `power` is how large, `smoke` how many puffs are left behind.
     */
    blast(x: number, y: number, z: number, power: number, smoke: number) {
      const motion = lookMotion();
      if (motion === 0) {
        puff(x, y + 0.06, z, "flash", "#fff6e0", 0.28, 5, 0, 0, 0, 0);
        return;
      }
      const scale = power * motion;
      const fires = Math.round(8 + 7 * scale);
      puff(x, y + 0.06, z, "flash", "#fff6e0", 0.42 * scale, 6, 0, 0.01, 0, 0.03);
      for (let i = 0; i < fires; i++) {
        const a = Math.random() * Math.PI * 2;
        const far = Math.random() * 0.16 * scale;
        const fast = (0.01 + Math.random() * 0.018) * scale;
        puff(x + Math.cos(a) * far, y + Math.random() * 0.04, z + Math.sin(a) * far, "fire", "#fff3c4", (0.1 + Math.random() * 0.14) * scale, 16 + Math.random() * 14, Math.cos(a) * fast, (0.01 + Math.random() * 0.018) * scale, Math.sin(a) * fast, 0.003);
      }
      const column = Math.round(3 + 2 * scale);
      for (let i = 0; i < column; i++) puff(x + (Math.random() - 0.5) * 0.08 * scale, y, z + (Math.random() - 0.5) * 0.08 * scale, "fire", "#ffd27a", 0.12 * scale, 20 + Math.random() * 12, (Math.random() - 0.5) * 0.005, 0.018 + Math.random() * 0.016, (Math.random() - 0.5) * 0.005, 0.002);
      const hanging = Math.round(smoke * motion);
      for (let i = 0; i < hanging; i++) puff(x + (Math.random() - 0.5) * 0.22 * scale, y + 0.04, z + (Math.random() - 0.5) * 0.22 * scale, "smoke", Math.random() < 0.5 ? "#4a4540" : "#6b645c", (0.14 + Math.random() * 0.1) * scale, 48 + Math.random() * 36, (Math.random() - 0.5) * 0.004, 0.004 + Math.random() * 0.005, (Math.random() - 0.5) * 0.004, 0.005);
      this.burst(x, y, z, Math.round(8 * scale), "#ffd27a", 0.035 * scale, 20, 0.028, 0.003);
      this.burst(x, y, z, Math.round(6 * scale), "#5b4a33", 0.028 * scale, 26, 0.04, 0.006);
      this.ring(x, FLOOR ? 0.04 : y, z, 0.08 * scale, 0.04 * scale, 14, "#fff1c9");
      this.ring(x, FLOOR ? 0.03 : y - 0.01, z, 0.05 * scale, 0.065 * scale, 16, "#ffb347");
      this.glow(x, y + 0.5, z, "#ffb46a", 26 * scale, 20 + 6 * scale, 5 + 3 * scale);
      this.wave(x, y, z, 0.9 + 0.9 * scale, Math.min(1.2, 0.35 + 0.3 * scale), 22 + 4 * scale);
    },
    /** A tick: everything moves on, and what is spent goes. */
    settle() {
      sparks = sparks.filter((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.z += p.vz;
        p.vx *= 0.94;
        p.vz *= 0.94;
        p.vy = p.vy * 0.94 - p.fall;
        if (p.floor && p.y < 0.02 && p.fall > 0) {
          p.y = 0.02;
          p.vy = 0;
        }
        return --p.life > 0;
      });
      chunks = chunks.filter((c) => {
        c.x += c.vx;
        c.y += c.vy;
        c.z += c.vz;
        c.vx *= c.drag;
        c.vz *= c.drag;
        c.vy = c.vy * c.drag - c.fall;
        c.turn += c.spin;
        return --c.life > 0;
      });
      for (const g of glows) if (g.life > 0) g.life--;
      for (let i = waves.length - 1; i >= 0; i--) if (++waves[i]!.age >= waves[i]!.life) waves.splice(i, 1);
      rings = rings.filter((r) => {
        r.r += r.grow;
        if (--r.life > 0) return true;
        (r.mesh.material as Material).dispose();
        r.mesh.removeFromParent();
        return false;
      });
      beams = beams.filter((b) => {
        if (--b.life > 0) return true;
        if (b.kind !== "lob") (b.mesh.material as Material).dispose();
        b.mesh.removeFromParent();
        return false;
      });
      puffs = puffs.filter((p) => {
        p.sprite.position.x += p.vx;
        p.sprite.position.y += p.vy;
        p.sprite.position.z += p.vz;
        p.vx *= 0.94;
        p.vz *= 0.94;
        p.vy *= p.kind === "smoke" ? 0.985 : 0.96;
        p.size += p.grow;
        if (--p.life > 0) return true;
        dropPuff(p);
        return false;
      });
    },
    /** Put everything where it is for this frame. */
    show() {
      sparkMesh.count = sparks.length;
      sparks.forEach((p, i) => {
        const s = p.size * Math.min(1, (p.life / p.max) * 1.6);
        if (p.streak) {
          // Drawn out along the way it is going, and longer the faster it goes.
          const fast = Math.hypot(p.vx, p.vy, p.vz);
          q.setFromUnitVectors(FORWARD, way.set(p.vx, p.vy, p.vz).divideScalar(fast || 1));
          m4.compose(here.set(p.x, p.y, p.z), q, size.set(s * 0.55, s * 0.55, s * (1 + Math.min(p.streak, fast * 90))));
        } else m4.compose(here.set(p.x, p.y, p.z), q.identity(), size.set(s, s, s));
        sparkMesh.setMatrixAt(i, m4);
        sparkMesh.setColorAt(i, p.colour);
      });
      sparkMesh.instanceMatrix.needsUpdate = true;
      if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
      if (chunkMesh) {
        chunkMesh.count = chunks.length;
        chunks.forEach((c, i) => {
          // It shrinks away at the very end, so nothing is seen to vanish.
          const k = Math.min(1, (c.life / c.max) * 5);
          m4.compose(here.set(c.x, c.y, c.z), q.setFromAxisAngle(c.axis, c.turn), size.set(c.w * k, c.h * k, c.d * k));
          chunkMesh.setMatrixAt(i, m4);
          chunkMesh.setColorAt(i, c.colour);
        });
        chunkMesh.instanceMatrix.needsUpdate = true;
        if (chunkMesh.instanceColor) chunkMesh.instanceColor.needsUpdate = true;
      }
      for (const g of glows) {
        const left = g.life / g.max;
        g.light.intensity = g.life > 0 ? g.strength * left * left : 0;
      }
      for (const r of rings) {
        r.mesh.scale.set(r.r, 1, r.r);
        (r.mesh.material as MeshBasicMaterial).opacity = (r.life / r.max) * 0.9;
      }
      for (const b of beams) {
        const left = b.life / b.max;
        if (b.kind === "lob") {
          // The shell on its way: a ball along an arc.
          const p = 1 - left;
          b.mesh.position.lerpVectors(b.from, b.to, p);
          b.mesh.position.y += Math.sin(p * Math.PI) * 0.9;
          continue;
        }
        const far = b.from.distanceTo(b.to);
        b.mesh.position.lerpVectors(b.from, b.to, 0.5);
        // Lightning shivers.
        if (b.kind === "bolt") b.mesh.position.add(here.set((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08));
        b.mesh.lookAt(b.to);
        const w = b.wide * (b.kind === "bolt" ? 0.7 + Math.random() * 0.9 : 0.4 + left * 0.6);
        b.mesh.scale.set(w, w, far);
        (b.mesh.material as MeshBasicMaterial).opacity = left;
      }
      for (const p of puffs) {
        const mat = p.sprite.material as SpriteMaterial;
        const left = p.life / p.max;
        const age = 1 - left;
        if (p.kind === "fire") {
          mat.color.set(age < 0.15 ? "#fff6dc" : age < 0.4 ? "#ffb347" : age < 0.65 ? "#ff6a1a" : "#c43212").multiplyScalar(HOT);
          mat.opacity = age < 0.5 ? 0.8 : Math.max(0, 0.8 * (1 - (age - 0.5) / 0.28));
        } else if (p.kind === "smoke") mat.opacity = 0.5 * Math.pow(left, 1.4);
        else mat.opacity = left * 0.9;
        p.sprite.scale.set(p.size, p.size, 1);
      }
    },
    clear() {
      sparks = [];
      for (const r of rings) {
        (r.mesh.material as Material).dispose();
        r.mesh.removeFromParent();
      }
      for (const b of beams) {
        if (b.kind !== "lob") (b.mesh.material as Material).dispose();
        b.mesh.removeFromParent();
      }
      for (const p of puffs) dropPuff(p);
      rings = [];
      beams = [];
      puffs = [];
      chunks = [];
      waves.length = 0;
      for (const g of glows) {
        g.life = 0;
        g.light.intensity = 0;
      }
      sparkMesh.count = 0;
      if (chunkMesh) chunkMesh.count = 0;
    },
    /** Give the sprites back to the graphics card. The scene is going away. */
    release() {
      this.clear();
      for (const sprite of spare) (sprite.material as Material).dispose();
      spare.length = 0;
      soft.dispose();
      sparkMesh.geometry.dispose();
      (sparkMesh.material as Material).dispose();
      chunkMesh?.geometry.dispose();
      (chunkMesh?.material as Material | undefined)?.dispose();
    },
  };
}
type Effects = ReturnType<typeof effects>;

/** A game's own look: what it builds once, and what it does with each frame's things and events. */
interface World {
  /** How far the camera is tipped back from straight overhead, in radians, and room to leave over the far edge. */
  tilt: number;
  headroom: number;
  show(frame: ArcadeFrame3d): void;
  hear(events: readonly ArcadeEvent[]): void;
  reset(): void;
  /** How hard the picture is shaking just now, in scene units. */
  shake(): number;
  /** The whole picture gone a colour for a moment (a flash of lightning, a blast): red, green, blue, and how much. */
  flash?(): readonly [number, number, number, number];
  /**
   * Stand the camera somewhere other than where the whole field is squarely in the picture: it is
   * handed over at that spot, looking at `aim`, and may lean, roll or step in a little.
   */
  pose?(camera: PerspectiveCamera, aim: Vector3, frame: ArcadeFrame3d): void;
}

// ====================================================================================================
// Tower of Ryan
// ====================================================================================================
const TOWER_TOP: Record<string, number> = { dart: 0.5, mortar: 0.36, frost: 0.56, tesla: 0.62, sniper: 0.78, ballista: 0.32 };

function towerModel(kind: string, colour: string, level: number, seat: number | undefined) {
  // After the tower sheet: each its own silhouette and colour on a dark hex plinth with a cyan
  // light at its foot, and more of it at each level.
  const g = new Group();
  const head = new Group();
  const slate = paint("#2b3039", 0.7, 0.2);
  const iron = paint("#3a3f48", 0.45, 0.6);
  const dark = paint("#22262e", 0.5, 0.5);
  const wood = paint("#9b6b3c", 0.8);
  const tone = paint(colour, 0.45, 0.15);
  const gold = paint("#f2c14e", 0.35, 0.6);
  const cyan = new MeshStandardMaterial({ color: "#64f0ff", emissive: "#64f0ff", emissiveIntensity: 1.2, roughness: 0.3 });
  if (kind === "wall") {
    // A wall stands on the ground, not a plinth, so walls side by side run together: a thin rim in
    // its builder's colour says whose it is. Its stones are laid by `wallInto`, which knows its neighbours.
    const rim = solid(new TorusGeometry(0.27, 0.008, 4, 6), paint(seatColour(seat), 0.6), false);
    rim.rotation.x = Math.PI / 2;
    rim.rotation.z = Math.PI / 6;
    put(g, rim, 0, 0.01, 0);
    g.add(head);
    g.scale.setScalar(1.22);
    return { group: g, head };
  }
  if (kind === "trap") {
    // Spikes: an iron plate set in the road, rows of spikes through it (more each level). No plinth:
    // it is walked over.
    put(g, drum(0.22, 0.23, 0.02, iron, 6), 0, 0.01, 0).rotation.y = Math.PI / 6;
    const steel = paint("#d5dae2", 0.3, 0.8);
    const rows = 2 + level;
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < 4; k++) {
        const x = -0.12 + k * 0.08 + (r % 2) * 0.04 - 0.02;
        const z = -0.11 + (r * 0.22) / Math.max(1, rows - 1);
        put(g, solid(new ConeGeometry(0.018, 0.08, 6), steel), x, 0.06, z);
      }
    g.add(head);
    g.scale.setScalar(1.22);
    return { group: g, head };
  }
  // The plinth: a dark hex, rimmed in the builder's colour, a cyan light for each level on its front.
  // By its level, so its strength reads at a glance: timber, then stone, then stone with brass and a pennant.
  const base = level <= 1 ? paint("#6b4a2c", 0.9) : paint("#6a707c", 0.85);
  put(g, drum(0.255, 0.27, 0.1, base, 6), 0, 0.05, 0);
  // The rim shows round the edge only: the top sits a little higher, inside it.
  put(g, drum(0.275, 0.275, 0.02, paint(seatColour(seat), 0.6), 6), 0, 0.1, 0);
  put(g, drum(0.235, 0.24, 0.025, level <= 1 ? paint("#7d5733", 0.9) : slate, 6), 0, 0.115, 0);
  if (level <= 1) for (let i = 0; i < 6; i++) put(g, box(0.02, 0.012, 0.02, paint("#c9a26b", 0.6)), Math.cos((i * Math.PI) / 3) * 0.2, 0.13, Math.sin((i * Math.PI) / 3) * 0.2);
  if (level >= 3) {
    put(g, drum(0.262, 0.262, 0.018, gold, 6), 0, 0.128, 0);
    const pole = put(g, drum(0.008, 0.008, 0.34, wood, 5), -0.2, 0.3, -0.12);
    const pennant = new Mesh(new PlaneGeometry(0.12, 0.06), new MeshStandardMaterial({ color: seatColour(seat), side: DoubleSide, roughness: 0.8 }));
    pennant.name = "pennant";
    put(pole, pennant, 0.06, 0.13, 0);
  }
  for (let i = 0; i < level; i++) put(g, box(0.045, 0.018, 0.012, cyan), 0.235, 0.06, (i - (level - 1) / 2) * 0.07).rotation.y = Math.PI / 2;
  const grow = 1 + (level - 1) * 0.12;
  /** Three legs splayed from a hub at height `h`. */
  const tripod = (h: number, spread: number, m: MeshStandardMaterial) => {
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + Math.PI / 6;
      const leg = put(g, box(0.03, h * 1.15, 0.03, m), Math.cos(a) * spread * 0.5, 0.1 + h / 2, Math.sin(a) * spread * 0.5);
      leg.rotation.z = Math.cos(a) * 0.45;
      leg.rotation.x = -Math.sin(a) * 0.45;
    }
    put(g, drum(0.06, 0.08, 0.06, m, 10), 0, 0.1 + h, 0);
  };
  if (kind === "mortar") {
    // An orange cannon on a wooden cradle, crates of shells round it (more each level), gears at the top level.
    for (let i = 0; i < level + 1; i++) {
      const a = (i * Math.PI * 2) / 4 + 0.4;
      const crate = put(g, box(0.09, 0.08, 0.09, wood), Math.cos(a) * 0.17, 0.15, Math.sin(a) * 0.17);
      crate.rotation.y = a;
    }
    put(g, box(0.2, 0.1, 0.16, wood), 0, 0.16, 0);
    head.position.y = 0.25;
    // The barrel lies out along +x, raised a little: a cannon, not a pot.
    const tilt = -1.2;
    const along = (d: number): [number, number] => [Math.sin(-tilt) * d, Math.cos(-tilt) * d];
    const barrel = put(head, drum(0.075, 0.1, 0.36, tone, 16), ...along(0.08), 0);
    barrel.rotation.z = tilt;
    for (const at of [-0.05, 0.1]) {
      const band = put(head, drum(0.105, 0.105, 0.025, paint("#b06a2c", 0.4, 0.5), 16), ...along(0.08 + at), 0);
      band.rotation.z = tilt;
    }
    const mouth = put(head, drum(0.06, 0.06, 0.02, dark, 16), ...along(0.265), 0);
    mouth.rotation.z = tilt;
    put(head, ball(0.08, paint("#b06a2c", 0.4, 0.5)), -0.08, -0.02, 0);
    if (level === 3) for (const side of [-1, 1]) put(head, solid(new TorusGeometry(0.045, 0.014, 6, 10), gold), -0.04, 0.0, side * 0.1);
  } else if (kind === "frost") {
    // A crystal spire: a tall shard in the middle, a crown of smaller ones round it, more each level.
    const ice = new MeshStandardMaterial({ color: "#bff3ff", emissive: colour, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.9 });
    put(g, drum(0.17, 0.2, 0.04, paint("#9fdcea", 0.3), 6), 0, 0.12, 0);
    for (let i = 0; i < 3 + level * 2; i++) {
      const a = (i * Math.PI * 2) / (3 + level * 2);
      const shard = put(g, spike(0.035, 0.18 + (i % 2) * 0.06, ice, 5), Math.cos(a) * 0.15, 0.2, Math.sin(a) * 0.15);
      shard.rotation.z = Math.cos(a) * 0.45;
      shard.rotation.x = -Math.sin(a) * 0.45;
    }
    head.position.y = 0.42;
    const crystal = solid(new OctahedronGeometry(0.1, 0), ice);
    crystal.scale.y = 2.4;
    crystal.name = "spin";
    head.add(crystal);
    put(head, ball(0.04, lit("#ffffff")), 0, 0, 0);
  } else if (kind === "tesla") {
    // A coil: a glass dome with a purple orb, posts round it, and a grey ring over the top.
    put(g, drum(0.16, 0.19, 0.06, iron, 10), 0, 0.13, 0);
    for (let i = 0; i < 2 + level; i++) {
      const a = (i * Math.PI * 2) / (2 + level);
      put(g, drum(0.016, 0.016, 0.22, paint("#7d5aa6", 0.4, 0.5), 6), Math.cos(a) * 0.14, 0.27, Math.sin(a) * 0.14);
    }
    const glass = new MeshStandardMaterial({ color: "#c9a8ff", roughness: 0.1, transparent: true, opacity: 0.35 });
    put(g, solid(new SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass, false), 0, 0.16, 0);
    head.position.y = 0.2;
    const orb = solid(new SphereGeometry(0.065, 14, 10), new MeshStandardMaterial({ color: "#ffffff", emissive: colour, emissiveIntensity: 1.6, roughness: 0.2 }), false);
    orb.name = "pulse";
    head.add(orb);
    put(g, drum(0.022, 0.03, 0.2, iron, 8), 0, 0.34, 0);
    const ring = solid(new TorusGeometry(0.11 + level * 0.012, 0.035, 10, 24), paint("#a9adb8", 0.3, 0.7));
    ring.rotation.x = Math.PI / 2;
    put(g, ring, 0, 0.47, 0);
  } else if (kind === "sniper") {
    // A long gold rifle with a scope, on a tripod: the barrel longer each level.
    tripod(0.2, 0.3, iron);
    head.position.y = 0.34;
    put(head, box(0.18, 0.07, 0.08, gold), 0, 0, 0);
    put(head, box(0.08, 0.06, 0.05, paint("#7a6224", 0.5, 0.4)), -0.12, -0.02, 0);
    const barrel = put(head, drum(0.014, 0.018, 0.34 + level * 0.06, dark, 8), 0.24 + level * 0.03, 0.01, 0);
    barrel.rotation.z = Math.PI / 2;
    const scope = put(head, drum(0.022, 0.022, 0.12, dark, 10), 0.03, 0.07, 0);
    scope.rotation.z = Math.PI / 2;
    put(head, ball(0.018, lit("#64f0ff")), 0.095, 0.07, 0);
  } else if (kind === "ballista") {
    // A great crossbow on a turntable: a timber stock, a bow across it (wider each level), a bolt laid.
    put(g, drum(0.12, 0.14, 0.08, wood, 12), 0, 0.17, 0);
    head.position.y = 0.26;
    put(head, box(0.3, 0.04, 0.06, wood), 0.06, 0, 0);
    const bow = solid(new TorusGeometry(0.15 + level * 0.015, 0.014, 6, 16, Math.PI * 0.75), paint("#5a3b1c", 0.7));
    bow.rotation.set(Math.PI / 2, 0, -Math.PI * 0.375);
    put(head, bow, 0.06, 0.02, 0);
    const bolt = put(head, drum(0.01, 0.01, 0.34, paint("#cfd3da", 0.3, 0.7), 6), 0.1, 0.04, 0);
    bolt.rotation.z = Math.PI / 2;
    put(head, spike(0.022, 0.05, paint("#cfd3da", 0.3, 0.7), 6), 0.29, 0.04, 0).rotation.z = -Math.PI / 2;
  } else if (kind === "mine") {
    // A gold mine: a timbered shaft into a mound, and a cart of gold in front (fuller each level).
    const earth = paint("#6b4f33", 0.9);
    put(g, orb(0.17, earth, 1, 0.65, 1), -0.03, 0.12, -0.04);
    put(g, box(0.1, 0.12, 0.02, paint("#1a1410", 0.9)), 0, 0.18, 0.1);
    for (const x of [-0.06, 0.06]) put(g, box(0.02, 0.16, 0.02, wood), x, 0.2, 0.11);
    put(g, box(0.15, 0.02, 0.02, wood), 0, 0.28, 0.11);
    put(g, box(0.14, 0.06, 0.09, iron), 0.06, 0.15, 0.17);
    for (let i = 0; i < 1 + level; i++) put(g, ball(0.028, gold), 0.02 + (i % 3) * 0.035, 0.19 + Math.floor(i / 3) * 0.02, 0.17);
  } else if (kind === "beacon") {
    // A beacon: a stone pillar with a lantern of its own colour on top, lit.
    const stone = paint("#8b8f99", 0.8);
    put(g, drum(0.06, 0.075, 0.3, stone, 6), 0, 0.27, 0);
    put(g, drum(0.09, 0.09, 0.03, paint("#c4c8d0", 0.6), 6), 0, 0.43, 0);
    head.position.y = 0.5;
    const flame = solid(new OctahedronGeometry(0.06 + level * 0.008), new MeshStandardMaterial({ color: "#ffffff", emissive: colour, emissiveIntensity: 1.8, roughness: 0.2 }), false);
    flame.name = "pulse";
    head.add(flame);
  } else if (kind === "bait") {
    // Wild's bait: a fat wedge of cheese on a plate, and a pink sign on a post that says FREE.
    put(g, drum(0.2, 0.2, 0.025, paint("#e9edf2", 0.4), 20), 0, 0.14, 0);
    const cheese = paint("#ffd166", 0.6);
    const wedge = put(g, solid(new CylinderGeometry(0.17, 0.17, 0.12 + level * 0.02, 3, 1, false, 0, Math.PI * 0.6), cheese), 0, 0.21 + level * 0.01, 0);
    wedge.rotation.y = 0.4;
    for (let i = 0; i < 2 + level; i++) put(g, orb(0.025, paint("#e0a93a", 0.7)), Math.cos(i * 1.7) * 0.08, 0.27, Math.sin(i * 1.7) * 0.08 + 0.02);
    put(g, drum(0.012, 0.012, 0.3, wood, 6), 0.14, 0.27, -0.12);
    const sign = put(g, box(0.16, 0.08, 0.015, paint("#ff8ad8", 0.5)), 0.14, 0.42, -0.12);
    sign.rotation.y = -0.4;
  } else {
    // A dart turret on three legs: green, one barrel, two from the second level, a rack of darts at the third.
    tripod(0.16, 0.32, paint("#2f5e2a", 0.6, 0.2));
    head.position.y = 0.32;
    put(head, box(0.16, 0.1, 0.13, tone), 0, 0, 0);
    put(head, box(0.06, 0.05, 0.14, paint("#2f5e2a", 0.6, 0.2)), -0.06, 0.07, 0);
    for (const off of level > 1 ? [-0.035, 0.035] : [0]) {
      const barrel = put(head, drum(0.016, 0.02, 0.22, iron, 8), 0.17, 0.0, off);
      barrel.rotation.z = Math.PI / 2;
      put(head, ball(0.018, paint("#7fe07a", 0.4)), 0.28, 0.0, off);
    }
    if (level === 3) for (let i = 0; i < 3; i++) put(head, drum(0.012, 0.012, 0.08, paint("#9be37c", 0.4), 6), -0.02, 0.0 + i * 0.03, 0.1).rotation.z = Math.PI / 2;
  }
  head.scale.setScalar(grow);
  g.add(head);
  // A little over life size, so that it fills its hex.
  g.scale.setScalar(1.22);
  return { group: g, head };
}

interface Creep {
  group: Group;
  body: Object3D;
  wings: Object3D[];
  skin: MeshStandardMaterial;
  kind: string;
  last: [number, number];
  turn: number;
  slowed: boolean;
  /** What it glows: slowed, or an elite's gift (Wild). */
  glow?: string;
  /** Wild's nemesis: how many hats it has on, and its name over it. */
  hats?: number;
  tag?: Sprite;
  /** Wild's saboteur underground: the mound it shows instead. */
  mound?: Object3D;
  under?: boolean;
}

function creepModel(kind: string, colour: string, r: number): Creep {
  // After the creep sheet: each its own shape at its own size, in the game's colours.
  const g = new Group();
  const body = new Group();
  g.add(body);
  const skin = new MeshStandardMaterial({ color: colour, roughness: 0.65 });
  const dark = paint("#1b1e26", 0.8);
  const steel = paint("#b8bec8", 0.35, 0.7);
  const flesh = paint("#f0d9b5", 0.7);
  const white = lit("#ffffff");
  const wings: Object3D[] = [];
  // Every creep is modelled facing +x and about a unit wide, then scaled to its own size.
  const eyes = (x: number, y: number, apart: number, size: number, iris: Material = dark) => {
    for (const side of [-1, 1]) {
      put(body, orb(size, white), x, y, side * apart);
      put(body, orb(size * 0.55, iris), x + size * 0.6, y, side * apart);
    }
  };
  const feet = (apart: number, size: number) => {
    for (const side of [-1, 1]) wings.push(put(body, orb(size, dark, 1.3, 0.7, 1), 0, size * 0.7, side * apart));
  };
  if (kind === "flyer") {
    // A little blue dragon: body, head, tail, bat wings that flap, and its shadow off on the ground.
    body.position.y = 3.6;
    put(body, orb(0.6, skin, 1.4, 0.8, 0.8), 0, 0, 0);
    put(body, orb(0.36, skin, 1.2, 1, 1), 0.85, 0.35, 0);
    eyes(1.15, 0.45, 0.16, 0.09, paint("#f2c14e", 0.4));
    for (const side of [-1, 1]) put(body, spike(0.06, 0.3, paint("#9fc8ff", 0.5)), 0.75, 0.75, side * 0.15).rotation.z = -0.4;
    const tail = put(body, spike(0.18, 1.1, skin, 8), -0.95, -0.05, 0);
    tail.rotation.z = Math.PI / 2;
    const membrane = paint("#3f6fc2", 0.7);
    for (const side of [-1, 1]) {
      const wing = new Group();
      const bone = put(wing, box(0.08, 0.08, 1.6, skin), 0.15, 0, side * 0.8);
      bone.rotation.x = 0;
      put(wing, box(0.9, 0.04, 1.5, membrane), -0.25, -0.02, side * 0.8);
      put(body, wing, 0, 0.25, side * 0.35);
      wing.userData.side = side;
      wings.push(wing);
    }
    // Its shadow, well off to one side: it is up high.
    const shade = new Mesh(new CircleGeometry(0.85, 16).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.26, depthWrite: false }));
    put(g, shade, -0.9, 0.06, 0.9);
  } else if (kind === "brute") {
    // Grey armour, a visor, spiked shoulders, a shield on one side and a mace in the other hand.
    put(body, solid(new DodecahedronGeometry(0.9, 0), skin), 0, 1.0, 0);
    put(body, orb(0.45, steel, 1, 1.05, 1), 0.15, 2.0, 0);
    put(body, box(0.1, 0.08, 0.5, dark), 0.55, 2.02, 0);
    for (const side of [-1, 1]) {
      put(body, orb(0.42, steel), 0, 1.55, side * 0.9);
      for (let k = 0; k < 2; k++) put(body, spike(0.09, 0.32, steel, 6), k * 0.2 - 0.1, 1.95, side * 0.95);
    }
    put(body, box(0.15, 1.2, 0.95, paint("#6b707a", 0.45, 0.5)), 0.6, 1.0, -1.05);
    put(body, orb(0.18, steel), 0.68, 1.05, -1.05);
    put(body, drum(0.05, 0.05, 0.9, wood3(), 6), 0.6, 0.85, 1.1);
    const mace = put(body, orb(0.24, steel), 0.6, 1.35, 1.1);
    for (let k = 0; k < 6; k++) put(mace, spike(0.06, 0.18, steel, 5), Math.cos(k) * 0.24, Math.sin(k * 2) * 0.2, Math.sin(k) * 0.24);
    feet(0.45, 0.3);
  } else if (kind === "boss") {
    // Big, crimson, armoured and horned, a cape behind, an axe in hand, eyes that glow.
    const plate = paint("#7a1424", 0.4, 0.5);
    put(body, orb(1, skin, 1, 1.1, 1), 0, 1.1, 0);
    put(body, orb(0.5, plate, 1, 1, 1), 0.2, 2.25, 0);
    eyes(0.62, 2.3, 0.2, 0.1, lit("#ffcc33"));
    for (const side of [-1, 1]) {
      const horn = put(body, spike(0.14, 0.9, paint("#e8d6c0", 0.5), 8), 0.05, 2.75, side * 0.42);
      horn.rotation.x = side * 0.55;
      horn.rotation.z = 0.25;
      put(body, orb(0.45, plate, 1.1, 0.8, 1), 0, 1.75, side * 0.95);
    }
    put(body, box(0.12, 1.9, 1.9, paint("#4a0a14", 0.8)), -0.75, 1.05, 0);
    put(body, drum(0.05, 0.05, 2.0, wood3(), 6), 0.8, 1.2, 1.15);
    put(body, box(0.5, 0.6, 0.08, steel), 0.95, 2.0, 1.15);
    feet(0.55, 0.38);
  } else if (kind === "runner") {
    // Lean, leaning into it, goggles on.
    const lean = put(body, orb(0.45, skin, 0.9, 1.4, 0.8), 0.1, 1.05, 0);
    lean.rotation.z = -0.45;
    put(body, orb(0.36, skin), 0.55, 1.85, 0);
    for (const side of [-1, 1]) put(body, orb(0.11, lit("#64f0ff")), 0.85, 1.92, side * 0.14);
    put(body, box(0.06, 0.06, 0.5, dark), 0.8, 1.92, 0);
    put(body, box(0.4, 0.5, 0.5, paint("#8a5a2c", 0.8)), -0.35, 1.2, 0);
    feet(0.25, 0.22);
  } else if (kind === "swarm") {
    // A huddle of little pink ones, each with eyes.
    const spots: [number, number, number, number][] = [[0.1, 0.48, 0, 0.48], [0.55, 0.34, 0.5, 0.34], [0.55, 0.34, -0.5, 0.34], [-0.5, 0.34, 0.42, 0.34], [-0.5, 0.34, -0.42, 0.34]];
    spots.forEach(([x, y, z, size], i) => {
      put(body, orb(size, skin, 1, 0.85, 1), x, y, z);
      // Eyes on the ones at the front: who looks back doesn't show.
      if (i < 3) for (const side of [-1, 1]) put(body, orb(size * 0.22, white), x + size * 0.8, y + size * 0.2, z + side * size * 0.35);
    });
  } else if (kind === "saboteur") {
    // A miner: brown overalls, a yellow helmet with a lamp, a shovel over the shoulder.
    put(body, orb(0.55, skin, 1, 1.15, 1), 0, 0.95, 0);
    put(body, orb(0.38, flesh), 0.1, 1.8, 0);
    eyes(0.4, 1.83, 0.15, 0.07);
    put(body, solid(new SphereGeometry(0.43, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), paint("#ffd166", 0.5)), 0.1, 1.88, 0);
    put(body, orb(0.1, lit("#fff6c4")), 0.5, 2.05, 0);
    const handle = put(body, drum(0.035, 0.035, 1.8, wood3(), 6), -0.1, 1.35, 0.55);
    handle.rotation.x = 0.5;
    put(body, box(0.35, 0.06, 0.3, steel), -0.1, 2.15, 0.95).rotation.x = 0.5;
    feet(0.28, 0.24);
  } else if (kind === "healer") {
    // A lime robe, a halo, a white cross.
    put(body, spike(0.62, 1.6, skin, 12), 0, 0.85, 0);
    put(body, orb(0.36, flesh), 0, 1.9, 0);
    eyes(0.32, 1.93, 0.13, 0.07);
    const halo = put(body, solid(new TorusGeometry(0.32, 0.05, 6, 20), lit("#ffe98a"), false), 0, 2.45, 0);
    halo.rotation.x = Math.PI / 2;
    put(body, box(0.08, 0.45, 0.12, white), 0.5, 1.0, 0);
    put(body, box(0.08, 0.12, 0.42, white), 0.5, 1.1, 0);
  } else if (kind === "bridger") {
    // An orange hard hat, and a plank across the back.
    put(body, orb(0.58, skin, 1, 1.15, 1), 0, 0.95, 0);
    put(body, orb(0.4, flesh), 0.1, 1.82, 0);
    eyes(0.42, 1.85, 0.15, 0.07);
    put(body, solid(new SphereGeometry(0.45, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), paint("#ffb000", 0.4)), 0.1, 1.92, 0);
    const plank = put(body, box(0.25, 0.12, 2.6, paint("#b07a3c", 0.9)), -0.55, 1.3, 0);
    plank.rotation.x = 0.35;
    feet(0.3, 0.24);
  } else if (kind === "gremlin") {
    // Big ears, yellow eyes, and a sack of gold over its shoulder.
    put(body, orb(0.6, skin, 1, 0.95, 1), 0, 0.75, 0);
    eyes(0.48, 0.95, 0.22, 0.1, paint("#ffe066", 0.4));
    for (const side of [-1, 1]) {
      const ear = put(body, spike(0.2, 0.9, skin, 6), 0, 1.15, side * 0.65);
      ear.rotation.x = side * 1.1;
    }
    put(body, orb(0.42, paint("#c9a15a", 0.9)), -0.6, 1.05, 0.2);
    put(body, orb(0.12, paint("#f2c14e", 0.35, 0.6)), -0.55, 1.42, 0.2);
    feet(0.28, 0.22);
  } else if (kind === "splitter" || kind === "splitling") {
    // Two violet blobs stuck together (a splitling is one, small).
    const halves = kind === "splitter" ? [-0.42, 0.42] : [0];
    for (const z of halves) {
      put(body, orb(0.6, skin, 1, 0.9, 1), 0, 0.6, z);
      for (const side of [-1, 1]) put(body, orb(0.1, white), 0.5, 0.8, z + side * 0.18);
    }
    if (kind === "splitter") put(body, box(0.05, 1.0, 0.05, white), 0.45, 0.6, 0);
  } else if (kind === "mum") {
    // A pink cardigan, grey curls, and a handbag.
    put(body, orb(0.7, paint("#d98cb3", 0.9), 1, 1.2, 1), 0, 1.0, 0);
    put(body, orb(0.42, flesh), 0.05, 2.0, 0);
    eyes(0.4, 2.05, 0.15, 0.07);
    for (let k = 0; k < 6; k++) put(body, orb(0.16, paint("#c8c8d0", 0.9)), -0.1 + Math.cos(k) * 0.15, 2.35, Math.sin(k * 1.3) * 0.3);
    put(body, box(0.35, 0.3, 0.15, paint("#8a2a5a", 0.5)), 0.2, 0.9, 0.85);
    const strap = put(body, solid(new TorusGeometry(0.15, 0.025, 6, 12, Math.PI), paint("#6b2a4a", 0.5)), 0.2, 1.05, 0.85);
    strap.rotation.y = Math.PI / 2;
    feet(0.35, 0.26);
  } else {
    // A grunt: red tunic, red helmet, a spear held up beside it.
    put(body, orb(0.62, skin, 1, 1.2, 1), 0, 0.95, 0);
    put(body, orb(0.42, flesh), 0.1, 1.85, 0);
    eyes(0.42, 1.88, 0.16, 0.08);
    put(body, solid(new SphereGeometry(0.47, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin), 0.1, 1.9, 0);
    put(body, box(0.5, 0.06, 0.06, skin), 0.3, 1.88, 0);
    put(body, drum(0.035, 0.035, 2.2, wood3(), 6), 0.45, 1.3, 0.62);
    put(body, spike(0.09, 0.3, steel, 6), 0.45, 2.55, 0.62);
    feet(0.3, 0.24);
  }
  // Only the big parts cast shadows: a wave of hundreds of small ones would cost more than it shows.
  body.traverse((o) => {
    const m = o as Mesh;
    // (Shared spheres are already sorted out by `orb`.)
    if (!m.isMesh || m.geometry.userData.shared) return;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    if ((m.geometry.boundingSphere?.radius ?? 1) < 0.35) m.castShadow = m.receiveShadow = false;
  });
  g.scale.setScalar(r);
  return { group: g, body, wings, skin, kind, last: [NaN, NaN], turn: Math.PI / 2, slowed: false };
}
/** Wood for hafts and shafts. */
const wood3 = () => paint("#8a5a2c", 0.8);

/** Ryan (Wild): stout, gold-armoured, bearded and crowned, a red cape, and a hammer he brings down. */
function ryanModel(r: number) {
  const g = new Group();
  const body = new Group();
  g.add(body);
  const gold = paint("#ffd166", 0.35, 0.6);
  const flesh = paint("#f2c9a0", 0.7);
  const dark = paint("#1b1e26", 0.8);
  put(body, orb(0.7, gold, 1, 1.15, 1), 0, 1.05, 0);
  put(body, box(0.14, 1.5, 1.5, paint("#8a1f2c", 0.8)), -0.6, 1.0, 0);
  put(body, orb(0.42, flesh), 0.05, 2.05, 0);
  put(body, orb(0.33, paint("#8a4a22", 0.9), 1, 1.1, 1), 0.22, 1.82, 0);
  for (const side of [-1, 1]) put(body, orb(0.07, dark), 0.4, 2.15, side * 0.15);
  for (let k = 0; k < 5; k++) put(body, spike(0.08, 0.28, gold, 4), 0.05 + Math.cos((k * Math.PI * 2) / 5) * 0.28, 2.5, Math.sin((k * Math.PI * 2) / 5) * 0.28);
  const hammer = new Group();
  put(hammer, drum(0.05, 0.05, 1.5, wood3(), 6), 0, 0.75, 0);
  put(hammer, box(0.6, 0.35, 0.35, paint("#a9adb8", 0.35, 0.7)), 0, 1.5, 0);
  hammer.name = "hammer";
  put(body, hammer, 0.35, 1.0, 0.75);
  for (const side of [-1, 1]) put(body, orb(0.28, dark, 1.3, 0.7, 1), 0, 0.2, side * 0.35);
  g.scale.setScalar((r * K) / 0.9);
  return { group: g, body, hammer, last: [NaN, NaN] as [number, number], turn: Math.PI / 2 };
}

/** A name on a card, as a sprite over a creep (the nemesis). */
function nameTag(text: string, colour = "#ff8a8a"): Sprite {
  const w = 512;
  const h = 128;
  const map = canvasTexture(w, h, (g) => {
    g.font = "800 72px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 14;
    g.strokeStyle = "rgba(0,0,0,0.8)";
    g.strokeText(text, w / 2, h / 2);
    g.fillStyle = colour;
    g.fillText(text, w / 2, h / 2);
  });
  const s = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false }));
  s.renderOrder = 6;
  return s;
}

function tree(n: () => number): Group {
  const g = new Group();
  const h = 0.5 + n() * 0.5;
  const leaf = paint(["#2f7a3a", "#3a8a42", "#2a6b35", "#4a9648"][Math.floor(n() * 4)]!, 0.95);
  put(g, drum(0.04, 0.06, h * 0.5, paint("#6a4a2c", 0.9), 6), 0, h * 0.25, 0);
  if (n() < 0.55) {
    for (let i = 0; i < 3; i++) put(g, spike(0.26 - i * 0.06, 0.36, leaf, 7), 0, h * 0.5 + i * 0.2, 0);
  } else {
    put(g, ball(0.26, leaf, 1, 0.9, 1), 0, h * 0.72, 0);
    put(g, ball(0.18, leaf), 0.14, h * 0.9, 0.05);
  }
  g.rotation.y = n() * 6;
  return g;
}

/** The inside of a cave: dark, seen from within. One material, shared. */
let cavern: MeshBasicMaterial | null = null;
function caveDark(): MeshBasicMaterial {
  if (!cavern) {
    cavern = new MeshBasicMaterial({ color: "#140c20", side: DoubleSide });
    cavern.userData.shared = true;
  }
  return cavern;
}

/**
 * Lay a wall's stones in its head (Tower of Ryan's Wild): a run of blocks for each run of its shape,
 * a course higher each level, and a pier where runs meet. Lengths in field units; the tower's group
 * is scaled 1.22, so they are taken down by that.
 */
function wallInto(head: Group, shape: WallShape, level: number) {
  for (const o of [...head.children]) scrap(o);
  const stone = [paint("#8b8f99", 0.9), paint("#9da2ab", 0.9)];
  const thick = 0.1 + (level > 1 ? 0.03 : 0);
  for (const run of shape.runs) {
    const long = (run.length * K) / 1.22;
    const blocks = Math.max(1, Math.round(long / 0.1));
    const each = long / blocks;
    const [dx, dz] = [Math.cos(run.angle), Math.sin(run.angle)];
    for (let k = 0; k < level + 1; k++)
      for (let b = 0; b < blocks; b++) {
        const d = (b + 0.5) * each;
        const block = put(head, box(each * 0.96, 0.07, thick, stone[(b + k) % 2]!), dx * d, 0.04 + k * 0.072, dz * d);
        block.rotation.y = -run.angle;
      }
    if (level === 3) {
      const cap = put(head, box(long, 0.03, thick + 0.02, paint("#c4c8d0", 0.8)), (dx * long) / 2, 0.04 + (level + 1) * 0.072 - 0.02, (dz * long) / 2);
      cap.rotation.y = -run.angle;
    }
  }
  // Where runs meet, a pier a little wider than the wall and just above it.
  const top = 0.04 + (level + 1) * 0.072 + (level === 3 ? 0.01 : -0.035);
  if (shape.pier) put(head, box(thick + 0.012, top + 0.008, thick + 0.012, paint("#7c818b", 0.9)), 0, (top + 0.008) / 2, 0);
  if (shape.barricade) {
    // Across the road: sharpened stakes out both faces, leaning the way the road comes.
    const along = shape.runs[0]!.angle;
    const [ax, az] = [Math.cos(along), Math.sin(along)];
    const [fx, fz] = [-az, ax];
    for (let i = -2; i <= 2; i++)
      for (const face of [-1, 1]) {
        const stake = put(head, spike(0.012, 0.16, wood3(), 5), ax * i * 0.075 + fx * face * (thick / 2 + 0.05), 0.07, az * i * 0.075 + fz * face * (thick / 2 + 0.05));
        // Tip out from the face, and up a little.
        stake.lookAt(stake.position.x + fx * face, stake.position.y + 0.5, stake.position.z + fz * face);
        stake.rotateX(Math.PI / 2);
      }
  }
}

/** A soft round glow, for lanterns: one texture, shared. */
let halo: CanvasTexture | null = null;
function haloTexture(): CanvasTexture {
  if (!halo)
    halo = canvasTexture(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 1, 32, 32, 32);
      r.addColorStop(0, "rgba(255,255,255,1)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
    });
  halo.userData.shared = true;
  return halo;
}

/** Free a creep's model, and its name tag if it has one (a sprite, which `scrapModel` doesn't see). */
function dropCreep(c: Creep) {
  if (c.tag) {
    c.tag.material.map?.dispose();
    c.tag.material.dispose();
  }
  scrapModel(c.group);
}

function bulwarkWorld(scene: Scene, fx: Effects, FW: number, FH: number): World {
  void loadBulwarkLook();
  scene.background = new Color("#22382b");
  const hemi = new HemisphereLight(0xdcefff, 0x41553a, 1.25);
  scene.add(hemi);
  const sun = new DirectionalLight(0xfff0d2, 2.4);
  sun.position.set(FW / 2 - 4, 9, FH / 2 - 2.5);
  sun.target.position.set(FW / 2, 0, FH / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  const cam = sun.shadow.camera;
  const reach = Math.hypot(FW, FH) * 0.6;
  cam.left = cam.bottom = -reach;
  cam.right = cam.top = reach;
  cam.near = 1;
  cam.far = 30;
  scene.add(sun, sun.target);

  const land = new Group();
  scene.add(land);
  let landKey = "";
  const towers = new Map<number, { group: Group; head: Group; level: number; kind: string; wall?: string }>();
  const creeps = new Map<number, Creep>();
  const live = new Group();
  scene.add(live);
  let shaking = 0;
  let ryan: ReturnType<typeof ryanModel> | null = null;
  // The sheet that lights up where something may be built, and the board's ground: painted again in
  // place (see buildLand), from the view they were last painted for.
  let placing: Mesh | null = null;
  let ground: LiveTexture | null = null;
  let sheet: LiveTexture | null = null;
  let groundNow: ArcadeBuild | null = null;
  let sheetNow: ArcadeBuild | null = null;
  let groundKey = "";
  let sheetKey = "";
  /** How what is being placed goes on the road, for the sheet. */
  let sheetRoad: RoadPlacing = "never";
  let groundScale = { s: 1, reach: 1000 };
  // Roadworks (stakes round the hex being dug), and Wild's tunnel holes, which fade.
  const works = new Group();
  scene.add(works);
  let worksKey = "";
  const holes = new Group();
  scene.add(holes);
  const holeRim = paint("#6f5236", 0.95);
  const holeSpoil = paint("#8a6a44", 0.95);
  // Wild's saboteurs underground: the ridge each leaves (bumps of earth, laid as it goes, sinking away).
  const moles = new Group();
  scene.add(moles);
  const moleLast = new Map<number, [number, number]>();
  const fogged = new Fog("#c8d2dc", 11, 26);
  // ---- The run's looks (tower/looks.ts) ----
  /** The wear on the board, painted on a sheet over it when it changes. */
  const wear = new Wear();
  let wearSheet: { canvas: HTMLCanvasElement; texture: CanvasTexture; mesh: Mesh } | null = null;
  let wearPainted = -1;
  /** Rain: streaks falling over the field. */
  const DROPS = 420;
  const rainAt = new Float32Array(DROPS * 6);
  const rainGeo = new BufferGeometry();
  rainGeo.setAttribute("position", new BufferAttribute(rainAt, 3).setUsage(DynamicDrawUsage));
  const rain = new LineSegments(rainGeo, new LineBasicMaterial({ color: "#c8dcff", transparent: true, opacity: 0.45, depthWrite: false }));
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);
  for (let i = 0; i < DROPS; i++) {
    const x = Math.random() * (FW + 2) - 1;
    const y = Math.random() * 4;
    const z = Math.random() * (FH + 2) - 1;
    rainAt.set([x, y, z, x - 0.03, y + 0.22, z - 0.02], i * 6);
  }
  /** Towers that make a combo together: a glowing thread between each pair. */
  const links = new Group();
  scene.add(links);
  let linksKey = "";
  /** When each tower was first seen (ms): it rises out of the ground. */
  const bornAt = new Map<number, number>();
  /** Where each tower is looking while it has nothing to shoot. */
  const idle = new Map<number, { shown: number; was: number; still: number }>();
  /** A soft glow, for torches and eyes in the dark. */
  const torchHalo = haloTexture();
  /** How much to draw, by how well the device keeps up: shadows go first, then rain and fog banks. */
  const frames = new FrameWatch();
  /** The gate: where it is, and the cracks in its face, one more for each thing through. */
  let gateAt = { x: FW / 2, z: FH + 0.28 };
  const cracks = new Group();
  scene.add(cracks);
  let cracked = 0;
  /** Fog coming in banks, drifting across (the fog weather). */
  const banks = new Group();
  scene.add(banks);
  for (let i = 0; i < 7; i++) {
    const bank = new Sprite(new SpriteMaterial({ map: torchHalo, color: "#e1e8f0", transparent: true, opacity: 0, depthWrite: false }));
    bank.scale.set(4.5, 1.6, 1);
    bank.position.set(Math.random() * FW, 0.35 + (i % 3) * 0.15, (i / 7) * FH + 0.3);
    bank.userData.speed = 0.004 + (i % 3) * 0.002;
    banks.add(bank);
  }

  // Where the player is pointing: a frame round the square, and the reach of what stands or would stand there.
  const frameBars = new Group();
  const barMaterial = new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.95, depthWrite: false });
  const reachRing = new Mesh(new RingGeometry(0.975, 1, 72).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthWrite: false }));
  const reachFill = new Mesh(new CircleGeometry(1, 72).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.09, depthWrite: false }));
  reachRing.renderOrder = reachFill.renderOrder = 3;
  scene.add(frameBars, reachRing, reachFill);
  let frameKey = "";

  function buildLand(build: ArcadeBuild) {
    scrapLand(land);
    scene.add(land);
    land.clear();
    groundNow = build;
    sheetNow = build;
    sheetKey = "";
    const cell = build.cell * K;
    const closed = new Set(build.closed);
    const grid = gridOf(build);
    const laid = new Set(siegeGround(build).laid);
    const n = rng(4242);
    // The board: turf, the cells that can be built on (stone hexes, or squares), and every road, painted once.
    const px = 128;
    const s = px / build.cell;
    // (FW and FH are the field in scene units here; the texture is painted in field units × s.)
    const tw = Math.round((FW / K) * s);
    const th = Math.round((FH / K) * s);
    /**
     * Turf, the same wherever it is laid: the board, the ground past its edges, and the land round
     * about, so none of it shows as a patch. One base colour, flecks of grass the same size on the
     * ground whatever the texture's resolution (`perUnit`: its pixels to a scene unit), and soft light
     * and dark patches a couple of hexes across.
     */
    const turf = (g: CanvasRenderingContext2D, w: number, h: number, noise: () => number, perUnit: number) => {
      const z = perUnit / 250;
      g.fillStyle = TURF;
      g.fillRect(0, 0, w, h);
      const patches = Math.round((w * h) / (perUnit * perUnit) * 1.6);
      for (let i = 0; i < patches; i++) {
        const x = noise() * w;
        const y = noise() * h;
        const r = (0.35 + noise() * 0.6) * perUnit;
        const glow = g.createRadialGradient(x, y, 0, x, y, r);
        const light = noise() < 0.5;
        glow.addColorStop(0, light ? "rgba(92,150,80,0.22)" : "rgba(30,72,36,0.22)");
        glow.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = glow;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      const flecks = Math.round(w * h * 0.0031);
      for (let i = 0; i < flecks; i++) {
        g.globalAlpha = 0.2 + noise() * 0.25;
        g.fillStyle = noise() < 0.5 ? "#2e6430" : "#4f9146";
        g.fillRect(noise() * w, noise() * h, Math.max(1, 2 * z), Math.max(1.5, (3 + noise() * 4) * z));
      }
      g.globalAlpha = 1;
    };
    // The board's ground is painted again in place when road is laid (groundNow changes), never rebuilt.
    ground = liveTexture(tw, th, (g, noise) => {
      const laid = new Set(siegeGround(groundNow ?? build).laid);
      turf(g, tw, th, noise, s / K);
      const scaled = (pts: [number, number][]) => pts.map(([x, y]) => [x * s, y * s] as [number, number]);
      const zones = (groundNow as { zones?: number[] } | null)?.zones;
      const lanes = (groundNow as { lanes?: number[] } | null)?.lanes;
      // The road's own hexes (see the flat board's ground): filled, the painted road over them, and the
      // hexes that can be built on laid last, so paint that swings wide at a bend never covers one.
      const roadCells = new Set<number>();
      for (const r of build.roads ?? [build.road]) for (const [x, y] of r) {
        const c = grid.cellAt(x, y);
        if (c >= 0) roadCells.add(c);
      }
      const ink = grid.hex
        ? { shoulder: "#4a4038", dirt: "#8f8576", crown: "#a89d8c", rut: "rgba(60,52,44,0.45)", stone: "#5c5348", grass: "#2f6a33" }
        : { shoulder: "#4d3c27", dirt: "#b99a6b", crown: "#c9ac7c", rut: "rgba(77,60,39,0.45)", stone: "#6e5a40", grass: "#2f6a33" };
      const road = () =>
        paintRoads(
          g,
          (grid.hex ? reachOut(grid.roads, FH / K, REACH_OUT) : grid.roads).map((r) => r.map(([x, y]) => [x * s, y * s] as [number, number])),
          px,
          bulwarkLook().roadBend,
          ink,
          (r) => ({ start: r[0]![1] >= 0, end: r[r.length - 1]![1] <= th }),
        );
      for (let c = 0; c < build.cols * build.rows; c++) {
        if (closed.has(c) || laid.has(c) || (grid.hex && roadCells.has(c))) continue;
        tracePath(g, scaled(grid.corners(c, 8)));
        g.fillStyle = grid.hex ? "#58665f" : (c + Math.floor(c / build.cols)) % 2 ? "rgba(255,255,255,0.075)" : "rgba(0,0,0,0.06)";
        g.fill();
        // Shared roads: whose side it is, in that seat's colour.
        const owner = zones && lanes && zones[c]! >= 0 ? lanes.indexOf(zones[c]!) : -1;
        if (owner >= 0) {
          g.globalAlpha = 0.22;
          g.fillStyle = seatColour(owner);
          g.fill();
          g.globalAlpha = 1;
        }
        g.strokeStyle = grid.hex ? "#323d38" : "rgba(20,50,24,0.35)";
        g.lineWidth = grid.hex ? 5 : 2;
        g.stroke();
        if (grid.hex) {
          tracePath(g, scaled(grid.corners(c, 36)));
          g.fillStyle = (c * 7) % 3 ? "#6b7a71" : "#73826f";
          g.fill();
        }
      }
      // Road the waves laid (Tower of Ryan's Siege and Wild), under the road so the road runs on over
      // where they meet (see road.ts); then the road over the stone, smooth (on hexes the buildable
      // ones are outlined over it, below).
      if (grid.hex && laid.size) paintLaidRoad(g, [...laid], (c) => roadCells.has(c), grid, roadHalf(build.cell, bulwarkLook().roadBend), s);
      road();
      if (grid.hex) {
        // Every hex that can be built on, outlined over the road where it swings over one.
        const free: number[] = [];
        for (let c = 0; c < build.cols * build.rows; c++) if (!closed.has(c) && !laid.has(c) && !roadCells.has(c)) free.push(c);
        outlineBuildable(g, free, grid, s);
      }
      else for (const c of laid) {
        tracePath(g, scaled(grid.corners(c, 10)));
        g.fillStyle = "#4d3c27";
        g.fill();
        tracePath(g, scaled(grid.corners(c, 50)));
        g.fillStyle = "#b99a6b";
        g.fill();
      }
      // The ways in, on the Original's squares: a purple glow over each (on hexes, the caves have their own).
      if (!grid.hex) for (const e of grid.entries) {
        const [x, y] = grid.centre(e);
        const glow = g.createRadialGradient(x * s, (y - grid.radius) * s, 4, x * s, (y - grid.radius) * s, 60);
        glow.addColorStop(0, "rgba(190,120,255,0.9)");
        glow.addColorStop(1, "rgba(120,60,200,0)");
        g.fillStyle = glow;
        g.fillRect(x * s - 60, (y - grid.radius) * s - 60, 120, 120);
      }
    });
    groundScale = { s, reach: build.cell * 2 };
    const board = new Mesh(new PlaneGeometry(FW, FH).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: ground.texture, roughness: 1 }));
    board.receiveShadow = true;
    put(land, board, FW / 2, 0, FH / 2);
    // Placing something: every hex it may go on lit up (and in Siege and Wild the road it may go on,
    // dashed), on a sheet over the board, shown only while something is being placed. Painted with the
    // ground (again when road is laid); a tower stands over its own hex's rim.
    if (grid.hex) {
      const ow = Math.round(tw / 2);
      const oh = Math.round(th / 2);
      // Painted again whenever towers or road change while it is showing, so a tower's hex isn't lit.
      sheet = liveTexture(ow, oh, (g) => {
        const { free, road: roadFree } = buildableOf(sheetNow ?? build, grid, sheetRoad);
        outlineBuildable(g, free, grid, s / 2, "bright");
        if (roadFree.length) outlineBuildable(g, roadFree, grid, s / 2, "dashed");
      });
      placing = new Mesh(new PlaneGeometry(FW, FH).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: sheet.texture, transparent: true, depthWrite: false }));
      placing.renderOrder = 2;
      placing.visible = false;
      put(land, placing, FW / 2, 0.006, FH / 2);
      // The board's edge: a low stone lip round it, open where a road crosses, so the board sits in the land.
      const lip = paint("#6f6a60", 0.95);
      const gaps = [...grid.entries, ...(grid.exit >= 0 ? [grid.exit] : [])].map((c) => grid.centre(c)[0] * K);
      const half = roadHalf(build.cell, bulwarkLook().roadBend) * K * 1.25;
      const edge = (x0: number, z0: number, x1: number, z1: number, open: number[]) => {
        // Pieces between the openings, along a straight edge.
        const along = x0 === x1 ? "z" : "x";
        const from = along === "x" ? x0 : z0;
        const to = along === "x" ? x1 : z1;
        const holes = open.map((o) => [o - half, o + half] as const).sort((a, b) => a[0] - b[0]);
        let at = from;
        for (const [a, b] of [...holes, [to, to] as const]) {
          if (a > at + 0.01) {
            const mid = (at + Math.min(a, to)) / 2;
            const long = Math.min(a, to) - at;
            const piece = along === "x" ? box(long, 0.03, 0.05, lip) : box(0.05, 0.03, long, lip);
            piece.receiveShadow = true;
            put(land, piece, along === "x" ? mid : x0, 0.012, along === "x" ? z0 : mid);
          }
          at = Math.max(at, b);
        }
      };
      edge(0, 0, FW, 0, gaps.slice(0, grid.entries.length));
      edge(0, FH, FW, FH, grid.exit >= 0 ? [gaps[gaps.length - 1]!] : []);
      edge(0, 0, 0, FH, []);
      edge(FW, 0, FW, FH, []);
    }
    // The land it stands on, running off under the edge of the picture: the very same turf, tiled.
    const tiles = 29;
    const grass = canvasTexture(512, 512, (g, noise) => turf(g, 512, 512, noise, (512 * tiles) / 60), 5);
    grass.wrapS = grass.wrapT = RepeatWrapping;
    grass.repeat.set(tiles, tiles);
    const outer = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: grass, roughness: 1 }));
    outer.receiveShadow = true;
    put(land, outer, FW / 2, -0.012, FH / 2);

    // Woods and rocks down both sides, clear of the board.
    for (let i = 0; i < 70; i++) {
      const side = i % 2 ? -1 : 1;
      const x = side < 0 ? -0.35 - n() * 3.2 : FW + 0.35 + n() * 3.2;
      const z = -1.5 + n() * (FH + 2.5);
      if (n() < 0.82) put(land, tree(n), x, 0, z).scale.setScalar(0.9 + n() * 0.9);
      else {
        const rock = solid(new DodecahedronGeometry(0.16 + n() * 0.16, 0), paint("#8c8f96", 0.95));
        rock.scale.y = 0.6;
        rock.rotation.y = n() * 6;
        put(land, rock, x, 0.06, z);
      }
    }

    // The top of each road: a cave in a crag, where they come from (one for every way in). On hexes
    // the road runs on off the board, over the grass and up into the cave's mouth, timbered like a
    // mine, a lantern each side, the dark going back and the glow of what is coming in it.
    const crag = paint("#70747e", 0.95);
    const timber = paint("#8a5a2c", 0.8);
    const doors = grid.entries.length ? grid.entries.map((e) => [grid.centre(e)[0], grid.centre(e)[1] - build.cell] as const) : [build.road[0]!];
    // Past the board's top and bottom edges: the ground the roads run on over to the caves and under
    // the gate, painted by the same paintRoads with the very same roads (reachOut), on turf the
    // colour of the board's, so the road crosses the edge without a seam.
    if (grid.hex) {
      const strip = (from: number, to: number) => {
        const sh = Math.round((to - from) * s);
        const tex = canvasTexture(tw, sh, (g, noise) => {
          turf(g, tw, sh, noise, s / K);
          g.translate(0, -from * s);
          paintRoads(
            g,
            reachOut(grid.roads, FH / K, REACH_OUT).map((r) => r.map(([x, y]) => [x * s, y * s] as [number, number])),
            px,
            bulwarkLook().roadBend,
            { shoulder: "#4a4038", dirt: "#8f8576", crown: "#a89d8c", rut: "rgba(60,52,44,0.45)", stone: "#5c5348", grass: "#2f6a33" },
            (r) => ({ start: r[0]![1] >= 0, end: r[r.length - 1]![1] <= th }),
          );
        }, 77);
        const mesh = new Mesh(new PlaneGeometry(FW, (to - from) * K).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: tex, roughness: 1 }));
        mesh.receiveShadow = true;
        put(land, mesh, FW / 2, -0.004, ((from + to) / 2) * K);
      };
      strip(-REACH_OUT + 200, 0);
      // Past the gate the road goes on south, out of the picture. One strip of
      // ground from the board's edge down, and the road on it the board's own road carried on: the
      // same line as it crosses the edge (so the two meet without a step), then easing into gentle
      // bends. The fences follow the very same line.
      const F = FH / K;
      const down = grid.roads.find((r) => r.length > 1 && r[r.length - 1]![1] >= F - build.cell) ?? grid.roads[0]!;
      // Its last run, the one reachOut carries on off the board (so the board's paint and this agree).
      const [ax, ay] = down[down.length - 2]!;
      const [bx, by] = down[down.length - 1]!;
      const slope = by !== ay ? (bx - ax) / (by - ay) : 0;
      const turnAt = F + 300;
      const lineX = (y: number) => bx + slope * (Math.min(y, turnAt) - by);
      const southX = (y: number) => lineX(y) + (y > turnAt ? 380 * Math.sin((y - turnAt) / 760) * Math.min(1, (y - turnAt) / 900) : 0);
      // Only as far as the picture shows past the wall, and a little more.
      const end = F + 1500;
      const way: [number, number][] = [[ax, ay]];
      for (let y = Math.max(ay + 60, F - 300); y <= end + 200; y += 90) way.push([southX(y), y]);
      const sh = Math.round((end - F) * s);
      const south = canvasTexture(tw, sh, (g, noise) => {
        turf(g, tw, sh, noise, s / K);
        g.translate(0, -F * s);
        paintRoads(g, [way.map(([x, y]) => [x * s, y * s] as [number, number])], px, bulwarkLook().roadBend, { shoulder: "#4a4038", dirt: "#8f8576", crown: "#a89d8c", rut: "rgba(60,52,44,0.45)", stone: "#5c5348", grass: "#2f6a33" }, () => ({ start: false, end: false }));
      }, 79);
      const southMesh = new Mesh(new PlaneGeometry(FW, (end - F) * K).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: south, roughness: 1 }));
      southMesh.receiveShadow = true;
      put(land, southMesh, FW / 2, -0.004, ((F + end) / 2) * K);
      // Fences along it, either side, from just past the wall.
      const post = paint("#7a5a3a", 0.9);
      const apart = roadHalf(build.cell, bulwarkLook().roadBend) + 170;
      for (let y = F + 700; y < end - 300; y += 320) {
        const x = southX(y);
        const dx = southX(y + 160) - southX(y - 160);
        const len = Math.hypot(dx, 320);
        // Across the road: square to the way it runs here.
        const ox = (320 / len) * apart;
        const oz = (-dx / len) * apart;
        for (const side of [-1, 1]) {
          const px2 = (x + side * ox) * K;
          const pz2 = (y + side * oz) * K;
          put(land, box(0.025, 0.09, 0.025, post), px2, 0.045, pz2);
          const nx = (southX(y + 320) + side * ox) * K;
          const nz = (y + 320 + side * oz) * K;
          const rail = put(land, box(Math.hypot(nx - px2, nz - pz2), 0.012, 0.012, post), (px2 + nx) / 2, 0.07, (pz2 + nz) / 2);
          rail.rotation.y = -Math.atan2(nz - pz2, nx - px2);
        }
      }
    }
    // Round the board: a fence down each side, and a ruined wall in the woods.
    if (grid.hex) {
      const post = paint("#7a5a3a", 0.9);
      for (const x of [-0.3, FW + 0.3])
        for (let z = 0.2; z < FH - 0.1; z += 0.42) {
          put(land, box(0.03, 0.12, 0.03, post), x, 0.06, z);
          put(land, box(0.014, 0.014, 0.42, post), x, 0.09, z + 0.21);
          put(land, box(0.014, 0.014, 0.42, post), x, 0.05, z + 0.21);
        }
      const ruin = paint("#8f8a7e", 0.95);
      for (let i = 0; i < 7; i++) {
        const block = put(land, box(0.26, 0.08 + n() * 0.28, 0.14, ruin), -1.1 - (i % 2) * 0.05, 0, FH * 0.42 + i * 0.28);
        block.position.y = (block.geometry as BoxGeometry).parameters.height / 2;
        block.rotation.y = (n() - 0.5) * 0.3;
      }
      for (let i = 0; i < 5; i++) put(land, solid(new DodecahedronGeometry(0.06 + n() * 0.05, 0), ruin), -0.9 - n() * 0.5, 0.03, FH * 0.42 + n() * 2);
      // The caves are in a hillside: green mounds over and behind them, rock showing through.
      const hill = paint("#4f7a45", 0.95);
      const rock = paint("#6f737c", 0.95);
      for (let i = 0; i < 16; i++) {
        const mound = solid(new DodecahedronGeometry(0.9 + n() * 0.9, 1), i % 4 ? hill : rock);
        mound.scale.set(1.4, 0.45 + n() * 0.25, 1);
        put(land, mound, -1 + (i / 15) * (FW + 2), 0, -1.9 - n() * 1.4);
      }
    }
    for (const [sx, sy] of doors) {
      const mouthZ = Math.min(sy * K, 0) - 0.42;
      const mouth = new Group();
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * Math.PI;
        const rock = solid(new DodecahedronGeometry(0.2 + n() * 0.08, 0), crag);
        put(mouth, rock, Math.cos(a) * 0.55, Math.sin(a) * 0.6, (n() - 0.5) * 0.1 - 0.05);
      }
      for (let i = 0; i < 14; i++) {
        const rock = solid(new DodecahedronGeometry(0.3 + n() * 0.35, 0), paint(n() < 0.5 ? "#666a74" : "#7c8089", 0.95));
        put(mouth, rock, (n() - 0.5) * 3.2, n() * 0.5, -0.55 - n() * 0.8);
      }
      // The dark going back: a half tube into the rock, the floor the road's.
      const tunnel = solid(new CylinderGeometry(0.4, 0.4, 0.7, 20, 1, true, -Math.PI / 2, Math.PI), caveDark(), false);
      tunnel.rotation.x = Math.PI / 2;
      put(mouth, tunnel, 0, 0, -0.33);
      put(mouth, new Mesh(new CircleGeometry(0.4, 20, 0, Math.PI), lit("#0b0712")), 0, 0, -0.67);
      if (grid.hex) put(mouth, new Mesh(new PlaneGeometry(0.62, 0.7).rotateX(-Math.PI / 2), lit("#4a4048")), 0, 0.004, -0.33);
      const glowMouth = new Mesh(new CircleGeometry(0.34, 20, 0, Math.PI), new MeshBasicMaterial({ color: "#8a4dff", transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }));
      glowMouth.name = "cave-glow";
      put(mouth, glowMouth, 0, 0, -0.6);
      if (grid.hex) {
        // Rock over the tunnel's roof, so from above it is the hill it goes into.
        for (let i = 0; i < 6; i++) put(mouth, solid(new DodecahedronGeometry(0.22 + n() * 0.08, 0), crag), (n() - 0.5) * 0.5, 0.42 + n() * 0.12, -0.15 - i * 0.1);
        // What is coming lights the floor just inside: seen from above, where the camera is.
        const spill = new Mesh(new CircleGeometry(0.32, 20).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#9a5cff", transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }));
        spill.name = "cave-glow";
        spill.scale.z = 0.7;
        put(mouth, spill, 0, 0.012, -0.02);
      }
      // Mine timbers: two posts and a lintel, and a lantern hung each side.
      if (grid.hex) {
        for (const side of [-1, 1]) {
          put(mouth, box(0.1, 0.56, 0.1, timber), side * 0.42, 0.28, 0.08);
          const lamp = put(mouth, box(0.06, 0.08, 0.06, paint("#2a2a30", 0.5, 0.5)), side * 0.56, 0.34, 0.14);
          put(lamp, box(0.04, 0.05, 0.065, lit("#ffd98a")), 0, 0, 0);
          const halo = new Sprite(new SpriteMaterial({ map: haloTexture(), color: "#ff9f43", transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }));
          halo.scale.set(0.22, 0.22, 1);
          put(mouth, halo, side * 0.56, 0.34, 0.16);
        }
        put(mouth, box(1.06, 0.1, 0.12, timber), 0, 0.58, 0.08);
      }
      put(land, mouth, sx * K, 0, mouthZ);
    }

    // The bottom of the road: the wall of Ryan's tower, and the gate nobody is to get through.
    const [ex] = build.road[build.road.length - 1]!;
    const wallStone = paint("#a7a294", 0.9);
    const wallDark = paint("#857f71", 0.9);
    const zWall = FH + 0.28;
    gateAt = { x: build.road[build.road.length - 1]![0] * K, z: zWall };
    for (const c of [...cracks.children]) scrap(c);
    cracked = 0;
    const gate = ex * K;
    const wallHigh = 0.34;
    for (const [from, to] of [[-0.6, gate - cell * 0.62], [gate + cell * 0.62, FW + 0.6]] as const) {
      if (to - from < 0.05) continue;
      put(land, box(to - from, wallHigh, 0.24, wallStone), (from + to) / 2, wallHigh / 2, zWall);
      for (let x = from + 0.08; x < to - 0.04; x += 0.2) put(land, box(0.1, 0.08, 0.24, wallDark), x, wallHigh + 0.04, zWall);
    }
    for (const side of [-1, 1]) {
      const x = gate + side * cell * 0.74;
      put(land, drum(0.17, 0.19, 0.62, wallStone, 10), x, 0.31, zWall);
      put(land, drum(0.21, 0.17, 0.07, wallDark, 10), x, 0.65, zWall);
      put(land, spike(0.2, 0.26, paint("#b5432f", 0.7), 10), x, 0.81, zWall);
    }
    // The gatehouse over the road: the wall carried across, the road running in under it through an
    // arched doorway (dark going in, the portcullis down in front), and on out the far side.
    put(land, box(cell * 1.24, wallHigh, 0.24, wallStone), gate, wallHigh / 2, zWall);
    put(land, box(cell * 1.2, 0.12, 0.26, wallDark), gate, 0.46, zWall);
    const arch = new Group();
    const door = cell * 0.52;
    const dark = lit("#120c08");
    put(arch, box(door, 0.2, 0.02, dark), 0, 0.1, 0);
    put(arch, new Mesh(new CircleGeometry(door / 2, 16, 0, Math.PI), dark), 0, 0.2, 0);
    // Timber round the doorway.
    const frame = paint("#8a5a2c", 0.8);
    for (const side of [-1, 1]) put(arch, box(0.03, 0.2, 0.03, frame), side * (door / 2 + 0.015), 0.1, 0.005);
    for (let i = -2; i <= 2; i++) put(arch, drum(0.008, 0.008, 0.2 + (Math.abs(i) < 2 ? door / 2 - 0.02 : 0.02), paint("#2c3038", 0.4, 0.7), 5), i * door * 0.18, (0.2 + (Math.abs(i) < 2 ? door / 2 - 0.02 : 0.02)) / 2, 0.012);
    put(arch, box(door, 0.012, 0.012, paint("#2c3038", 0.4, 0.7)), 0, 0.12, 0.014);
    put(land, arch, gate, 0, zWall + 0.125);
    // Ryan's colours over the gate.
    const banner = canvasTexture(256, 96, (g) => {
      g.fillStyle = "#8f2a22";
      g.fillRect(0, 0, 256, 96);
      g.strokeStyle = "#f2c14e";
      g.lineWidth = 8;
      g.strokeRect(6, 6, 244, 84);
      g.fillStyle = "#f8e7b6";
      g.font = "900 54px Georgia, 'Times New Roman', serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("RYAN", 128, 50);
    });
    const flag = new Mesh(new PlaneGeometry(0.52, 0.2), new MeshBasicMaterial({ map: banner, side: DoubleSide }));
    flag.rotation.x = -0.6;
    put(land, flag, gate, 0.62, zWall + 0.02);
  }

  /** How far a shot from a tower starts above the ground, by what stands at the spot. */
  function muzzle(x: number, y: number): number {
    for (const t of towers.values()) if (Math.abs(t.group.position.x - x * K) < 0.05 && Math.abs(t.group.position.z - y * K) < 0.05) return ((TOWER_TOP[t.kind] ?? 0.5) + (t.level - 1) * 0.03) * 1.22;
    return 0.5;
  }
  const from = new Vector3();
  const to = new Vector3();

  return {
    tilt: 0.6,
    headroom: 0.9,
    shake: () => shaking,
    reset() {
      for (const t of towers.values()) scrapModel(t.group);
      for (const c of creeps.values()) dropCreep(c);
      towers.clear();
      creeps.clear();
      if (ryan) scrapModel(ryan.group);
      ryan = null;
      landKey = "";
      for (const h of [...holes.children]) scrapModel(h);
      for (const m of [...moles.children]) m.removeFromParent();
      moleLast.clear();
      for (const w of [...works.children]) scrap(w);
      worksKey = "";
      scene.fog = null;
      shaking = 0;
    },
    hear(events) {
      shaking *= 0.86;
      wear.hear(events);
      for (const e of events) {
        if (e.kind === "wave" && e.amount === 1) {
          wear.clear();
          for (const c of [...cracks.children]) scrap(c);
          cracked = 0;
        }
        if (e.kind === "leak" && (e.amount ?? 0) > 0 && cracked < 12) {
          // The gate's face cracks a little more: a jagged line of dark down the stone.
          const n = rng(97 + cracked * 13);
          const side = cracked % 2 ? 1 : -1;
          let cx = gateAt.x + side * (0.12 + n() * 0.5);
          let cy = 0.32;
          const crack = new Group();
          for (let k = 0; k < 4; k++) {
            const nx = cx + (n() - 0.5) * 0.08;
            const ny = cy - 0.05 - n() * 0.04;
            const seg = new Mesh(new BoxGeometry(Math.hypot(nx - cx, ny - cy), 0.008, 0.004), new MeshBasicMaterial({ color: "#14100c" }));
            seg.position.set((cx + nx) / 2, (cy + ny) / 2, gateAt.z + 0.123);
            seg.rotation.z = Math.atan2(ny - cy, nx - cx);
            crack.add(seg);
            [cx, cy] = [nx, ny];
          }
          cracks.add(crack);
          cracked++;
        }
        if (e.kind !== "pop" && e.kind !== "sold") continue;
        const x = e.x * K;
        const z = e.y * K;
        if (e.kind === "sold") {
          // It comes down in stones, gold where it stood.
          fx.burst(x, 0.3, z, 16, "#7c818b", 0.04, 30, 0.06, 0.006);
          fx.ring(x, 0.04, z, 0.08, 0.04, 16, "#ffd166");
          continue;
        }
        // What came apart: the creep last drawn nearest, in its own way.
        let who: Creep | undefined;
        let best = 0.5 * 0.5;
        for (const c of creeps.values()) {
          const d = (c.last[0] * K - x) ** 2 + (c.last[1] * K - z) ** 2;
          if (d < best) (best = d), (who = c);
        }
        const kind = who?.kind;
        if (kind === "brute" || who?.glow === "#c4c8d0") fx.burst(x, 0.2, z, 12, "#9aa0aa", 0.05, 40, 0.07, 0.006);
        else if (kind === "splitter" || kind === "splitling") fx.burst(x, 0.15, z, 18, "#9b6bff", 0.05, 30, 0.05, 0.003);
        else if (kind === "swarm") fx.burst(x, 0.12, z, 20, toneOf(e.tone), 0.07, 22, 0.03);
        else if (kind === "flyer") fx.burst(x, 0.5, z, 14, toneOf(e.tone), 0.02, 80, 0.04, 0.0006);
        else if (kind === "gremlin") fx.burst(x, 0.2, z, 14, "#ffd166", 0.05, 40, 0.04, 0.005);
        else if (kind === "runner") fx.burst(x, 0.08, z, 10, "#b4a082", 0.03, 26, 0.06, 0.001);
      }
      for (const h of [...holes.children]) {
        h.userData.life--;
        const left = Math.min(1, h.userData.life / 120);
        h.traverse((o) => {
          const m = (o as Mesh).material as MeshBasicMaterial | undefined;
          if (m && !m.userData.shared) m.opacity = left;
        });
        if (h.userData.life <= 0) scrapModel(h);
      }
      for (const m of [...moles.children]) {
        m.userData.life--;
        const left = Math.min(1, m.userData.life / 180);
        m.scale.set(left, left * 0.9, left);
        if (m.userData.life <= 0) m.removeFromParent();
      }
      for (const e of events) {
        const colour = toneOf(e.tone);
        const x = e.x * K;
        const z = e.y * K;
        const tx = (e.to?.[0] ?? e.x) * K;
        const tz = (e.to?.[1] ?? e.y) * K;
        // A full blast when the host has asked for one. Embers keep the old sparks, unless nothing is meant to travel.
        const bang = (bx: number, by: number, bz: number, scale: number) => {
          const look = bulwarkLook();
          if (look.blast === "embers" && lookMotion() > 0) return false;
          const power = (look.blast === "inferno" ? 1.65 : 1) * scale;
          fx.blast(bx, by, bz, power, Math.round(look.smokePuffs * Math.min(1.5, scale)));
          return true;
        };
        switch (e.kind) {
          case "shot":
            fx.beam(from.set(x, muzzle(e.x, e.y), z), to.set(tx, 0.16, tz), colour, "line", 5, 0.02);
            break;
          case "bolt":
            fx.beam(from.set(x, muzzle(e.x, e.y), z), to.set(tx, e.to ? 0.3 : 0.16, tz), "#e8e2d0", "line", 7, 0.025);
            break;
          case "snipe":
            fx.beam(from.set(x, muzzle(e.x, e.y), z), to.set(tx, 0.16, tz), colour, "line", 12, 0.03);
            fx.burst(tx, 0.16, tz, 4, "#ffffff", 0.03, 10, 0.03);
            break;
          case "zap":
            fx.beam(from.set(x, e.to && muzzle(e.x, e.y) > 0.5 ? muzzle(e.x, e.y) : 0.2, z), to.set(tx, 0.18, tz), colour, "bolt", 7, 0.03);
            break;
          case "shell":
            fx.beam(from.set(x, muzzle(e.x, e.y), z), to.set(tx, 0.05, tz), colour, "lob", 9);
            if (!bang(tx, 0.1, tz, 1)) {
              fx.ring(tx, 0.04, tz, 0.06, ((e.amount ?? 500) * K) / 9, 9, "#ffb347");
              fx.burst(tx, 0.08, tz, 10, "#ffb347", 0.05, 16, 0.045);
              fx.burst(tx, 0.08, tz, 5, "#5b4a33", 0.035, 20, 0.05);
            } else shaking = Math.max(shaking, 0.04);
            break;
          case "frost":
            fx.ring(x, 0.05, z, 0.08, ((e.amount ?? 1000) * K) / 14, 14, "#8fe9ff");
            break;
          case "pop":
            if (!bang(x, 0.18, z, 0.62)) fx.burst(x, 0.2, z, 9, colour, 0.04, 18, 0.05);
            break;
          case "boss-down":
            if (!bang(x, 0.4, z, 2.3)) {
              fx.burst(x, 0.4, z, 70, "#ffd166", 0.09, 50, 0.07);
              fx.burst(x, 0.4, z, 40, colour, 0.07, 60, 0.08);
              fx.ring(x, 0.05, z, 0.2, 0.09, 36, "#ffffff");
            }
            shaking = 0.14;
            break;
          case "leak":
            shaking = Math.max(shaking, 0.06);
            if (!bang(x, 0.2, Math.min(z, FH), 0.85)) fx.burst(x, 0.2, Math.min(z, FH), 14, "#ff5a6e", 0.05, 22, 0.05);
            break;
          case "built":
          case "upgraded":
            fx.ring(x, 0.04, z, 0.06, 0.03, 12, colour);
            fx.burst(x, 0.1, z, e.kind === "built" ? 8 : 14, e.kind === "built" ? "#d8cdb0" : "#ffd166", 0.03, 18, 0.04);
            break;
          case "sold":
            fx.burst(x, 0.2, z, 10, "#ffd166", 0.035, 20, 0.04);
            break;
          // Tower of Ryan's Siege: a tower knocked down, and road laid.
          case "tower-down":
            if (!bang(x, 0.2, z, 0.9)) fx.burst(x, 0.2, z, 24, colour, 0.05, 30, 0.05);
            fx.burst(x, 0.1, z, 12, "#5b4a33", 0.04, 26, 0.05);
            shaking = Math.max(shaking, 0.05);
            break;
          case "laid":
            fx.burst(x, 0.05, z, 10, "#b99a6b", 0.03, 18, 0.04);
            break;
          // Wild.
          case "burrow":
          case "surface": {
            // A hole in the ground, left a while.
            if (holes.children.length < 30) {
              // A pit: dark going down, a ragged rim of broken earth, and the spoil heaped to one side.
              const hole = new Group();
              put(hole, new Mesh(new CircleGeometry(0.13, 10).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#5b4630", transparent: true })), 0, 0.006, 0);
              put(hole, new Mesh(new CircleGeometry(0.085, 14).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#060403", transparent: true })), 0, 0.009, 0);
              for (let k = 0; k < 8; k++) put(hole, orb(0.026 + (k % 3) * 0.006, holeRim, 1.3, 0.55, 1), Math.cos(k * 0.8) * 0.115, 0.012, Math.sin(k * 0.8) * 0.095);
              const side = ((Math.round(x * 100) + Math.round(z * 100)) % 6) * (Math.PI / 3);
              for (let k = 0; k < 4; k++) put(hole, orb(0.05 - k * 0.008, k % 2 ? holeRim : holeSpoil, 1.2, 0.55, 1), Math.cos(side) * 0.2 + Math.cos(k * 2) * 0.03, 0.01 + k * 0.008, Math.sin(side) * 0.2 + Math.sin(k * 2) * 0.03);
              hole.userData.life = 60 * 20;
              put(holes, hole, x, 0, z);
            }
            fx.burst(x, 0.05, z, 14, "#8a6a44", 0.035, 22, 0.05);
            fx.ring(x, 0.04, z, 0.06, 0.02, 14, "#a0703f");
            break;
          }
          case "heal":
            fx.ring(x, 0.05, z, 0.1, 0.025, 16, "#a6f05a");
            fx.burst(x, 0.25, z, 5, "#d8ffb0", 0.02, 20, 0.03);
            break;
          case "steal":
          case "pouch":
            fx.burst(x, 0.25, z, e.kind === "pouch" ? 22 : 10, "#ffd166", 0.04, 26, 0.04);
            break;
          case "splitter":
            fx.burst(x, 0.2, z, 16, "#9b6bff", 0.05, 22, 0.05);
            break;
          case "slam":
            fx.ring(x, 0.04, z, 0.2, 0.06, 16, "#ffd166");
            fx.burst(x, 0.05, z, 12, "#cdb48a", 0.04, 18, 0.05);
            shaking = Math.max(shaking, 0.03);
            break;
          case "nemesis":
            fx.ring(x, 0.05, z, 0.2, 0.05, 30, "#ff5a6e");
            break;
          case "nemesis-down":
            fx.burst(x, 0.4, z, 50, "#ffd166", 0.08, 44, 0.06);
            fx.ring(x, 0.05, z, 0.16, 0.07, 30, "#ffffff");
            break;
          case "quake":
            shaking = Math.max(shaking, 0.2);
            for (let k = 0; k < 8; k++) fx.burst(Math.random() * FW, 0.05, Math.random() * FH, 8, "#8a6a44", 0.04, 24, 0.05);
            break;
          case "rush":
          case "cleared":
          case "mutator":
            fx.burst(FW / 2, 0.5, FH / 2, 40, "#ffd166", 0.08, 40, 0.05);
            break;
        }
      }
    },
    show({ view, frame, pointer, still }) {
      const build = view.build;
      if (!build) return;
      // The hour: morning to night as the waves go by, a boss's sky darker.
      const wave = Number(/Wave (\d+)/.exec(view.stage ?? "")?.[1] ?? 0);
      const light = daylight(wave, /Boss/.test(view.stage ?? ""));
      if (!(scene.background instanceof Color)) scene.background = new Color();
      (scene.background as Color).set(hexOf(light.sky));
      hemi.color.set(hexOf(light.skyLight));
      hemi.groundColor.set(hexOf(light.groundLight));
      hemi.intensity = light.fill;
      sun.color.set(hexOf(light.sun));
      sun.intensity = light.sunStrength;
      sun.position.set(FW / 2 + light.sunSide * 6, 9 - Math.abs(light.sunSide) * 3, FH / 2 - 2.5);
      fogged.color.set(hexOf(light.sky)).lerp(new Color("#c8d2dc"), 0.6);
      const quality = frames.frame(performance.now());
      if (sun.castShadow !== quality > 1) sun.castShadow = quality > 1;
      // Rain on some waves: streaks falling, the light greyer (the streaks only while the device keeps up).
      const wet = rainy(wave) && quality > 0;
      rain.visible = wet;
      if (wet) {
        hemi.intensity *= 0.8;
        sun.intensity *= 0.6;
        if (!still) {
          for (let i = 0; i < DROPS; i++) {
            const o = i * 6;
            let y = rainAt[o + 1]! - 0.12;
            if (y < 0) y += 4;
            rainAt[o + 1] = y;
            rainAt[o + 4] = y + 0.22;
          }
          rainGeo.attributes.position!.needsUpdate = true;
        }
      }
      // Wear: the road trodden darker, scorches and rubble, on a sheet over the board.
      const wg = gridOf(build);
      if (wg.hex) {
        if (frame % 6 === 0) wear.walk(view.things.filter((x) => x.kind.startsWith("creep:") && x.kind !== "creep:flyer" && x.mark !== "under").map((x) => [x.id, wg.cellAt(x.x, x.y)] as [number, number]));
        if (!wearSheet) {
          const canvas = document.createElement("canvas");
          canvas.width = 768;
          canvas.height = Math.round((768 * FH) / FW);
          const texture = new CanvasTexture(canvas);
          texture.colorSpace = SRGBColorSpace;
          const mesh = new Mesh(new PlaneGeometry(FW, FH).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
          mesh.renderOrder = 1;
          mesh.position.set(FW / 2, 0.004, FH / 2);
          scene.add(mesh);
          wearSheet = { canvas, texture, mesh };
        }
        if (wear.version !== wearPainted && frame % 30 === 0) {
          wearPainted = wear.version;
          const g = wearSheet.canvas.getContext("2d")!;
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, wearSheet.canvas.width, wearSheet.canvas.height);
          g.scale(wearSheet.canvas.width / (FW / K), wearSheet.canvas.height / (FH / K));
          const road = new Set<number>(siegeGround(build).laid);
          for (const r of build.roads ?? [build.road]) for (const [x, y] of r) {
            const c = wg.cellAt(x, y);
            if (c >= 0) road.add(c);
          }
          paintWear(g, wear, wg, road);
          wearSheet.texture.needsUpdate = true;
        }
      }
      // Towers that make a combo together, joined by a glowing thread.
      const combos = build.built.filter((b) => b.combo);
      const lk = combos.map((b) => `${b.id}:${b.combo}`).join(",");
      if (lk !== linksKey) {
        linksKey = lk;
        for (const l of [...links.children]) scrap(l);
        for (let i = 0; i < combos.length; i++)
          for (let j = i + 1; j < combos.length; j++) {
            const a = combos[i]!;
            const b = combos[j]!;
            if (a.combo !== b.combo) continue;
            const [ax, az] = wg.centre(a.row * build.cols + a.col);
            const [bx, bz] = wg.centre(b.row * build.cols + b.col);
            const len = Math.hypot(bx - ax, bz - az) * K;
            if (len > build.cell * K * 1.3) continue;
            const thread = new Mesh(new BoxGeometry(len, 0.012, 0.012), new MeshBasicMaterial({ color: "#9ff8ff", transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false }));
            thread.position.set(((ax + bx) / 2) * K, 0.42, ((az + bz) / 2) * K);
            thread.rotation.y = -Math.atan2(bz - az, bx - ax);
            links.add(thread);
          }
      }
      for (const l of links.children) ((l as Mesh).material as MeshBasicMaterial).opacity = still ? 0.8 : 0.55 + 0.35 * Math.sin(frame / 10);
      // The land is built once for a field; road laid since (and the sides of shared roads) only
      // paints the ground again, where it changed.
      const zones = (build as { zones?: number[] }).zones;
      const key = `${build.cols}x${build.rows}:${bulwarkLook().roadBend}:${build.closed.join(",")}:${gridOf(build).entries.join(",")}:${(build.roads ?? [build.road]).map((r) => r.length + ":" + r[0]).join("|")}`;
      const laidNow = siegeGround(build).laid;
      const ground2 = `${laidNow.join(",")}:${zones?.join("") ?? ""}`;
      if (key !== landKey) {
        landKey = key;
        groundKey = ground2;
        buildLand(build);
      } else if (ground2 !== groundKey && ground) {
        const before = new Set(siegeGround(groundNow ?? build).laid);
        const zonesBefore = (groundNow as { zones?: number[] } | null)?.zones?.join("") ?? "";
        groundKey = ground2;
        groundNow = build;
        const changed = laidNow.filter((c) => !before.has(c)).concat([...before].filter((c) => !laidNow.includes(c)));
        if ((zones?.join("") ?? "") !== zonesBefore || !changed.length) ground.repaint();
        else {
          // Only round what was laid: a ribbon reaches its neighbours' middles, so a couple of hexes.
          const g2 = gridOf(build);
          const { s: px, reach } = groundScale;
          let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
          for (const c of changed) {
            const [cx, cy] = g2.centre(c);
            [x0, y0, x1, y1] = [Math.min(x0, cx - reach), Math.min(y0, cy - reach), Math.max(x1, cx + reach), Math.max(y1, cy + reach)];
          }
          ground.repaint([x0 * px, y0 * px, (x1 - x0) * px, (y1 - y0) * px]);
        }
      }
      const seenTowers = new Set<number>();
      const seenCreeps = new Set<number>();
      let sawRyan = false;
      // Which way each wall runs: along the road beside it, or across the road under it.
      const walls = view.things.some((t) => t.kind === "tower:wall");
      const wallGrid = walls ? gridOf(build) : null;
      const wallRoad = new Set<number>();
      if (wallGrid) {
        for (const r of build.roads ?? [build.road]) for (const [x, y] of r) {
          const c = wallGrid.cellAt(x, y);
          if (c >= 0) wallRoad.add(c);
        }
        for (const c of siegeGround(build).laid) wallRoad.add(c);
      }
      const wallCells = new Set(wallGrid ? view.things.filter((t) => t.kind === "tower:wall").map((t) => wallGrid.cellAt(t.x, t.y)) : []);
      const wallLines = wallGrid ? roadLines(wallGrid.roads, build.cell, bulwarkLook().roadBend) : [];
      const wallOf = (t: { x: number; y: number }): WallShape =>
        wallGrid?.hex ? wallShape(wallGrid.cellAt(t.x, t.y), (c) => wallCells.has(c), (c) => wallRoad.has(c), wallGrid, wallLines) : { runs: [{ angle: 0, length: 220 }, { angle: Math.PI, length: 220 }], pier: false };
      for (const t of view.things) {
        if (t.kind === "hero:ryan") {
          sawRyan = true;
          if (!ryan) {
            ryan = ryanModel(t.r);
            live.add(ryan.group);
          }
          const dx = t.x - ryan.last[0];
          const dy = t.y - ryan.last[1];
          const moving = Number.isFinite(dx) && Math.hypot(dx, dy) > 0.5;
          if (moving) ryan.turn = Math.atan2(dy, dx);
          ryan.last = [t.x, t.y];
          ryan.group.position.set(t.x * K, 0, t.y * K);
          ryan.group.rotation.y = -ryan.turn;
          const step = still || !moving ? 0 : Math.sin(frame / 6);
          ryan.body.position.y = Math.abs(step) * 0.12;
          ryan.hammer.rotation.z = t.mark === "slam" ? -1.3 : 0.4 + step * 0.1;
        } else if (t.kind.startsWith("tower:")) {
          seenTowers.add(t.id);
          const kind = t.kind.slice(6);
          let tower = towers.get(t.id);
          if (!tower || tower.level !== (t.level ?? 1) || tower.kind !== kind) {
            if (tower) scrapModel(tower.group);
            const made = towerModel(kind, toneOf(t.tone), t.level ?? 1, t.seat);
            tower = { ...made, level: t.level ?? 1, kind };
            towers.set(t.id, tower);
            live.add(made.group);
          }
          tower.group.position.set(t.x * K, 0, t.y * K);
          // Going up: it rises out of the ground over half a second.
          if (!bornAt.has(t.id)) bornAt.set(t.id, frame < 5 ? -1 : performance.now());
          const born = bornAt.get(t.id)!;
          const rise = born < 0 || still ? 1 : Math.min(1, (performance.now() - born) / 500);
          tower.group.scale.set(1, Math.max(0.05, rise), 1);
          // A torch once it's getting dark (not on walls and spikes).
          if (kind !== "wall" && kind !== "trap") {
            let torch = tower.group.getObjectByName("torch");
            if (light.dark > 0.15 && !torch) {
              torch = new Group();
              torch.name = "torch";
              put(torch, box(0.016, 0.16, 0.016, paint("#3a2a1a", 0.9)), 0, 0.08, 0);
              put(torch, ball(0.018, lit("#ffb347")), 0, 0.18, 0);
              const halo = new Sprite(new SpriteMaterial({ map: torchHalo, color: "#ff9f43", transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false }));
              halo.name = "halo";
              halo.scale.set(0.3, 0.3, 1);
              put(torch, halo, 0, 0.19, 0);
              put(tower.group, torch, 0.22, 0, 0.12);
            }
            if (torch) {
              torch.visible = light.dark > 0.15;
              const halo = torch.getObjectByName("halo") as Sprite | undefined;
              if (halo) {
                (halo.material as SpriteMaterial).opacity = Math.min(1, light.dark * 1.3) * (still ? 1 : 0.85 + 0.15 * Math.sin(frame / 4 + t.id));
                halo.scale.setScalar(0.25 + light.dark * 0.35);
              }
            }
          }
          const pennant = tower.group.getObjectByName("pennant");
          if (pennant && !still) pennant.rotation.y = Math.sin(frame / 9 + t.id) * 0.3;
          // With nothing to shoot, it looks round at what's coming.
          let aim = t.angle ?? 27000;
          if (kind !== "wall" && kind !== "trap" && kind !== "mine" && kind !== "beacon" && kind !== "bait" && !still) {
            const st = idle.get(t.id) ?? { shown: aim, was: aim, still: 0 };
            if (aim !== st.was) Object.assign(st, { shown: aim, was: aim, still: 0 });
            else if (++st.still > 40) {
              let near: Creep | undefined;
              let best = 3000 * 3000;
              for (const c of creeps.values()) {
                const d = (c.last[0] - t.x) ** 2 + (c.last[1] - t.y) ** 2;
                if (d < best) (best = d), (near = c);
              }
              if (near) {
                const want = ((Math.atan2(near.last[1] - t.y, near.last[0] - t.x) / Math.PI) * 18000 + 36000) % 36000;
                const diff = ((want - st.shown + 54000) % 36000) - 18000;
                st.shown = (st.shown + diff * 0.05 + 36000) % 36000;
              }
            }
            idle.set(t.id, st);
            aim = st.shown;
          }
          if (kind === "wall") {
            // Its stones follow the road and its neighbours: laid again whenever that changes.
            const shape = wallOf(t);
            const key = shape.runs.map((r) => `${r.angle.toFixed(3)}:${Math.round(r.length)}`).join(",") + (shape.pier ? "p" : "");
            if (tower.wall !== key) {
              tower.wall = key;
              wallInto(tower.head, shape, t.level ?? 1);
            }
          } else tower.head.rotation.y = -((aim / 18000) * Math.PI);
          // Wild's combos: a ring of light round the plinth.
          let combo = tower.group.getObjectByName("combo");
          if (t.mark === "combo" && !combo) {
            combo = solid(new TorusGeometry(0.29, 0.012, 6, 36), lit("#7df9ff"), false);
            combo.name = "combo";
            combo.rotation.x = Math.PI / 2;
            put(tower.group, combo, 0, 0.13, 0);
          }
          if (combo) {
            combo.visible = t.mark === "combo";
            combo.scale.setScalar(still ? 1 : 1 + Math.sin(frame / 12 + t.id) * 0.04);
          }
          const spin = tower.head.getObjectByName("spin");
          if (spin && !still) spin.rotation.y = frame / 30;
          const pulse = tower.head.getObjectByName("pulse");
          if (pulse) pulse.scale.setScalar(still ? 1 : 1 + Math.sin(frame / 4 + t.id) * 0.14);
        } else if (t.kind.startsWith("creep:")) {
          seenCreeps.add(t.id);
          const kind = t.kind.slice(6);
          let c = creeps.get(t.id);
          if (!c || c.kind !== kind) {
            if (c) scrapModel(c.group);
            c = creepModel(kind, toneOf(t.tone), (t.r * K) / (kind === "boss" || kind === "swarm" || kind === "brute" ? 1 : 0.9));
            creeps.set(t.id, c);
            live.add(c.group);
          }
          // It faces the way it is going.
          const dx = t.x - c.last[0];
          const dy = t.y - c.last[1];
          if (Number.isFinite(dx) && Math.hypot(dx, dy) > 0.5) {
            const want = Math.atan2(dy, dx);
            let d = want - c.turn;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            c.turn += d * 0.3;
          }
          c.last = [t.x, t.y];
          c.group.position.set(t.x * K, 0, t.y * K);
          c.group.rotation.y = -c.turn;
          const pace = kind === "runner" ? 2.4 : kind === "swarm" ? 3.2 : kind === "brute" || kind === "boss" ? 6 : 4;
          const step = still ? 0 : Math.sin(frame / pace + t.id);
          // Its gait: squashing as it lands, leaning into it, a brute's stomp shaking the ground.
          const pose = creepPose(kind, t.id, frame, !still && Number.isFinite(dx) && Math.hypot(dx, dy) > 0.5);
          if (kind !== "flyer") {
            const w = 1 / Math.sqrt(pose.squash);
            c.body.scale.set(w, pose.squash, w);
          }
          if (pose.stomp && (kind === "brute" || kind === "boss")) shaking = Math.max(shaking, kind === "boss" ? 0.025 : 0.01);
          // In the dark, its eyes.
          let eyes = c.group.getObjectByName("eyes") as Sprite | undefined;
          if (light.dark > 0.3 && !eyes && kind !== "flyer") {
            eyes = new Sprite(new SpriteMaterial({ map: torchHalo, color: c.glow && c.glow !== "#3aa9d6" ? c.glow : "#ff4b3e", transparent: true, blending: AdditiveBlending, depthWrite: false }));
            eyes.name = "eyes";
            eyes.scale.set(0.7, 0.3, 1);
            put(c.group, eyes, 0.3, 0.75, 0);
          }
          if (eyes) {
            eyes.visible = light.dark > 0.3 && !c.under;
            (eyes.material as SpriteMaterial).opacity = Math.min(1, (light.dark - 0.3) * 2);
          }
          if (kind === "flyer") {
            c.body.position.y = 3.6 + step * 0.25;
            for (const w of c.wings) w.rotation.x = (w.userData.side as number) * step * 0.6;
          } else {
            c.body.position.y = Math.abs(step) * (kind === "brute" || kind === "boss" ? 0.08 : 0.22);
            c.body.rotation.z = step * 0.06 - pose.lean;
            c.wings.forEach((foot, i) => (foot.position.x = (i ? -1 : 1) * step * 0.22));
          }
          // Underground (Wild's saboteur): a mound of earth on the move instead.
          const under = t.mark === "under";
          if (under !== !!c.under) {
            c.under = under;
            if (under && !c.mound) {
              c.mound = solid(new SphereGeometry(0.8, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), paint("#5b4128", 0.95));
              c.group.add(c.mound);
            }
            c.body.visible = !under;
            if (c.mound) c.mound.visible = under;
          }
          if (under && c.mound) c.mound.scale.set(1, 0.6 + (still ? 0 : Math.abs(Math.sin(frame / 3 + t.id)) * 0.3), 1);
          if (under) {
            // The ridge it pushes up as it goes: a bump of cracked earth every so often behind it.
            const last = moleLast.get(t.id);
            if (!last || Math.hypot(t.x - last[0], t.y - last[1]) > 70) {
              moleLast.set(t.id, [t.x, t.y]);
              if (moles.children.length < 240) {
                const bump = solid(UNIT_SPHERES[1]!, holeRim, false);
                bump.scale.set(1, 0.9, 1);
                const lump = new Group();
                lump.add(bump);
                bump.scale.set(0.055, 0.03, 0.055);
                lump.userData.life = 60 * 15;
                put(moles, lump, t.x * K, 0.004, t.y * K);
              }
            }
          } else moleLast.delete(t.id);
          // The nemesis: a top hat for every time it got through, and its name.
          const hats = labelOf(t) && t.mark !== "elite" ? Math.max(1, Math.min(5, t.level ?? 1)) : 0;
          if (hats !== (c.hats ?? 0)) {
            for (const old of c.body.children.filter((o) => o.name === "hat")) scrap(old);
            for (let k = 0; k < hats; k++) {
              const hat = new Group();
              hat.name = "hat";
              put(hat, drum(0.42, 0.42, 0.06, paint("#1a1a22", 0.6), 16), 0, 0, 0);
              put(hat, drum(0.28, 0.3, 0.5, paint("#1a1a22", 0.6), 16), 0, 0.28, 0);
              put(hat, drum(0.305, 0.305, 0.1, paint("#ff5a6e", 0.6), 16), 0, 0.1, 0);
              put(c.body, hat, 0.1, 2.5 + k * 0.6, 0).rotation.z = (k % 2 ? 1 : -1) * 0.12;
            }
            c.hats = hats;
          }
          if (labelOf(t) && !c.tag) {
            c.tag = nameTag(labelOf(t)!, t.mark === "elite" ? ELITE_COLOURS[labelOf(t)!] : undefined);
            c.group.add(c.tag);
          }
          if (c.tag) {
            const s = c.group.scale.x || 1;
            c.tag.position.set(0, 3.2 + hats * 0.6, 0);
            c.tag.scale.set(0.9 / s, 0.225 / s, 1);
          }
          // Slowed: a cold glow. Wild's elites glow the colour of their gift.
          const glow = t.mark === "slowed" ? "#3aa9d6" : t.mark === "elite" ? (ELITE_COLOURS[labelOf(t) ?? ""] ?? null) : null;
          if ((glow ?? "") !== (c.glow ?? "")) {
            c.glow = glow ?? "";
            c.skin.emissive.set(glow ?? "#000000");
            c.skin.emissiveIntensity = glow ? (t.mark === "elite" ? 0.45 : 0.7) : 0;
          }
        }
      }
      for (const [id, t] of towers)
        if (!seenTowers.has(id)) {
          scrapModel(t.group);
          towers.delete(id);
          bornAt.delete(id);
          idle.delete(id);
        }
      for (const [id, c] of creeps)
        if (!seenCreeps.has(id)) {
          dropCreep(c);
          creeps.delete(id);
        }
      if (!sawRyan && ryan) {
        scrapModel(ryan.group);
        ryan = null;
      }
      if (placing) {
        placing.visible = !!pointer?.building;
        // Painted again for the towers and road as they are, but only while it is being looked at.
        const want = `${landKey}|${laidNow.join(",")}|${build.built.map((b) => b.row * build.cols + b.col).join(",")}|${pointer?.onRoad ?? "never"}`;
        if (placing.visible && sheet && want !== sheetKey) {
          sheetKey = want;
          sheetRoad = pointer?.onRoad ?? "never";
          sheetNow = build;
          sheet.repaint();
        }
      }
      // Roadworks: stakes at the corners of the hex being dug, with a flag on each.
      const dug = siegeGround(build).works;
      const wk = dug.join(",");
      if (wk !== worksKey) {
        worksKey = wk;
        for (const w of [...works.children]) scrap(w);
        const g2 = gridOf(build);
        for (const cellNo of dug) {
          for (const [px, py] of g2.corners(cellNo, 40)) {
            const stake = new Group();
            put(stake, box(0.025, 0.14, 0.025, paint("#5a3b1c", 0.9)), 0, 0.07, 0);
            put(stake, box(0.04, 0.025, 0.006, paint("#ff8a3d", 0.6)), 0.02, 0.13, 0);
            put(works, stake, px * K, 0, py * K);
          }
          const [cx, cy] = g2.centre(cellNo);
          const scar = new Mesh(new CircleGeometry(g2.radius * K * 0.7, 6, Math.PI / 2).rotateX(-Math.PI / 2), paint("#6f5236", 1));
          put(works, scar, cx * K, 0.005, cy * K);
          // A line strung between the stakes, a trench begun down the middle, and the spoil heaped beside it.
          const corners = g2.corners(cellNo, 40);
          corners.forEach(([ax, ay], i) => {
            const [bx, by] = corners[(i + 1) % corners.length]!;
            const len = Math.hypot(bx - ax, by - ay) * K;
            const rope = put(works, box(len, 0.004, 0.004, paint("#f2e6c8", 0.9)), ((ax + bx) / 2) * K, 0.11, ((ay + by) / 2) * K);
            rope.rotation.y = -Math.atan2(by - ay, bx - ax);
          });
          const trench = put(works, new Mesh(new CircleGeometry(0.1, 14).rotateX(-Math.PI / 2), paint("#3b2e20", 1)), cx * K, 0.007, cy * K);
          trench.scale.set(1.6, 1, 0.7);
          for (let k = 0; k < 3; k++) put(works, orb(0.05 - k * 0.01, k % 2 ? holeRim : holeSpoil, 1.2, 0.6, 1), cx * K + 0.13 + k * 0.02, 0.012 + k * 0.01, cy * K - 0.08);
        }
      }
      // Wild's fog: the far side of the field goes grey.
      const weatherKey = (build as { weather?: { key: string } }).weather?.key;
      const fog = weatherKey === "fog";
      if (fog !== (scene.fog === fogged)) scene.fog = fog ? fogged : null;
      // Fog comes in banks drifting across; an earthquake leaves dust hanging; a gold rush glitters.
      for (const bank of banks.children as Sprite[]) {
        const m = bank.material as SpriteMaterial;
        m.opacity += ((fog ? 0.55 : 0) - m.opacity) * 0.05;
        bank.visible = m.opacity > 0.01 && quality > 0;
        if (bank.visible && !still) {
          bank.position.x += bank.userData.speed as number;
          if (bank.position.x > FW + 2.5) bank.position.x = -2.5;
        }
      }
      if (!still && frame % 8 === 0) {
        if (weatherKey === "quake") fx.burst(Math.random() * FW, 0.05, Math.random() * FH, 6, "#9a7a58", 0.02, 50, 0.05, 0.0004);
        else if (weatherKey === "rush") fx.burst(Math.random() * FW, 0.3 + Math.random() * 0.4, Math.random() * FH, 3, "#ffd166", 0.01, 40, 0.025, 0.0002);
      }
      land.traverse((o) => {
        if (o.name === "cave-glow") ((o as Mesh).material as MeshBasicMaterial).opacity = still ? 0.35 : 0.3 + Math.sin(frame / 14 + o.id) * 0.12;
      });

      // The cell pointed at: a frame round it, and the cells the reach of what stands or would stand there covers.
      const grid = gridOf(build);
      const shown = !!pointer?.cell;
      reachRing.visible = reachFill.visible = shown && !!pointer?.range && !grid.hex;
      const want = pointer?.cell ? `${landKey}|${pointer.cell.join(",")}:${pointer.range ?? 0}:${pointer.open}:${pointer.tone}` : "";
      if (want !== frameKey) {
        frameKey = want;
        for (const m of frameBars.children) (m as Mesh).geometry.dispose();
        frameBars.clear();
        if (pointer?.cell) {
          const [col, row] = pointer.cell;
          const at = row * build.cols + col;
          const colour = pointer.open === false ? "#ff5a6e" : toneOf(pointer.tone);
          barMaterial.color.set(colour);
          const edge = (ax: number, ay: number, bx: number, by: number, thick: number, y: number) => {
            const len = Math.hypot(bx - ax, by - ay) * K;
            const bar = new Mesh(new BoxGeometry(len, 0.02, thick), barMaterial);
            bar.position.set(((ax + bx) / 2) * K, y, ((ay + by) / 2) * K);
            bar.rotation.y = -Math.atan2(by - ay, bx - ax);
            bar.renderOrder = 4;
            frameBars.add(bar);
          };
          const pts = grid.corners(at, 30);
          pts.forEach(([ax, ay], k) => {
            const [bx, by] = pts[(k + 1) % pts.length]!;
            edge(ax, ay, bx, by, 0.035, 0.03);
          });
          if (pointer.range && !grid.hex) {
            // The Original's reach is a circle, in field units, as it always was.
            const [cx, cy] = grid.centre(at);
            const r = pointer.range * K;
            reachRing.position.set(cx * K, 0.025, cy * K);
            reachFill.position.set(cx * K, 0.02, cy * K);
            reachRing.scale.set(r, 1, r);
            reachFill.scale.set(r, 1, r);
            (reachRing.material as MeshBasicMaterial).color.set(colour);
          } else if (pointer.range) {
            const covered = grid.reach(at, pointer.range);
            (reachFill.material as MeshBasicMaterial).color.set("#ffffff");
            for (const c of covered) {
              const [cx, cy] = grid.centre(c);
              const tile = new Mesh(new CircleGeometry(grid.radius * K * 0.96, grid.hex ? 6 : 4, grid.hex ? Math.PI / 2 : Math.PI / 4).rotateX(-Math.PI / 2), reachFill.material);
              tile.position.set(cx * K, 0.02, cy * K);
              tile.renderOrder = 3;
              frameBars.add(tile);
            }
            for (const [ax, ay, bx, by] of outlineOf(grid, covered)) edge(ax, ay, bx, by, 0.022, 0.025);
          }
        }
      }
      frameBars.visible = shown;
    },
  };
}

// ====================================================================================================
// Shitstorm
// ====================================================================================================
// What the name means, here: it is raining exactly that. The sky is a storm over a town at night;
// what comes at you is birds, flying outhouses, whirling toilet rolls and a honey wagon, and what
// they throw is what you would expect. You fly a little plane with a plunger for a nose and shoot
// water. Every fifth wave it hits the fan: the boss is the fan.

interface Foe { group: Group; kind: string; spin: Object3D[]; flap: Object3D[] }

/** A picture of the storm's, as a texture: fetched once, however many things wear it. */
const pictures = new Map<string, Texture>();
function picture(src: string): Texture {
  let t = pictures.get(src);
  if (!t) {
    t = new TextureLoader().load(src);
    t.colorSpace = SRGBColorSpace;
    pictures.set(src, t);
  }
  return t;
}

/** `art`: a boss there is a picture of is that picture, lying face up; the game's own is the fan. */
function foeModel(kind: string, colour: string, art?: BossArt, where?: string | null): Foe {
  const g = new Group();
  const spin: Object3D[] = [];
  const flap: Object3D[] = [];
  const tone = paint(colour, 0.5, 0.1, 0.25);
  const white = paint("#f3f1ea", 0.7);
  const dark = paint("#1d2028", 0.7);
  const steel = paint("#9aa3b2", 0.35, 0.7);
  // Everything is modelled about a unit in radius, flying down the screen (+z).
  if (kind === "drone") {
    // A pigeon.
    const feather = paint("#8791a6", 0.8);
    put(g, ball(0.55, feather, 0.8, 0.7, 1.25), 0, 0, 0);
    put(g, ball(0.3, feather), 0, 0.22, 0.62);
    put(g, drum(0.3, 0.3, 0.12, tone, 12), 0, 0.12, 0.42).rotation.x = Math.PI / 2;
    put(g, spike(0.09, 0.26, paint("#f0a030", 0.5), 6), 0, 0.2, 0.95).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      put(g, ball(0.06, lit("#ff4b3a")), side * 0.17, 0.34, 0.8);
      const wing = new Group();
      put(wing, box(0.95, 0.06, 0.6, feather), side * 0.5, 0, 0);
      put(wing, box(0.3, 0.05, 0.45, dark), side * 0.95, 0, 0.04);
      wing.userData.side = side;
      put(g, wing, side * 0.35, 0.1, 0);
      flap.push(wing);
    }
    put(g, box(0.4, 0.05, 0.4, dark), 0, 0, -0.75);
  } else if (kind === "dart") {
    // A gull, coming in fast with its wings back.
    put(g, ball(0.42, white, 0.75, 0.65, 1.7), 0, 0, 0);
    put(g, ball(0.26, white), 0, 0.1, 0.72);
    put(g, spike(0.1, 0.42, paint("#f2c230", 0.5), 6), 0, 0.08, 1.12).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      put(g, ball(0.05, dark), side * 0.14, 0.22, 0.86);
      const wing = new Group();
      const span = put(wing, box(1.25, 0.05, 0.36, white), side * 0.62, 0, -0.2);
      span.rotation.y = side * 0.55;
      const end = put(wing, box(0.42, 0.045, 0.26, tone), side * 1.22, 0, -0.62);
      end.rotation.y = side * 0.55;
      wing.userData.side = side;
      put(g, wing, side * 0.2, 0.06, 0.1);
      flap.push(wing);
    }
  } else if (kind === "gunship") {
    // An outhouse on rotors.
    put(g, box(1.05, 1.0, 1.05, tone), 0, 0, 0);
    put(g, box(1.24, 0.1, 1.24, white), 0, 0.52, 0);
    // A pitched roof in its own colour, which is most of what is seen of it from up here.
    for (const side of [-1, 1]) put(g, box(0.62, 0.08, 1.16, tone), side * 0.27, 0.66, 0).rotation.z = -side * 0.42;
    put(g, box(0.1, 0.06, 1.2, white), 0, 0.79, 0);
    put(g, box(0.62, 0.74, 0.04, paint("#20242c", 0.6)), 0, -0.06, 0.54);
    put(g, drum(0.07, 0.07, 0.34, steel, 8), 0.34, 0.76, -0.3);
    // The moon cut in the door.
    put(g, ball(0.11, lit("#ffe9a6"), 1, 1, 0.3), 0, 0.14, 0.56);
    for (const side of [-1, 1]) {
      put(g, box(0.5, 0.06, 0.1, dark), side * 0.75, 0.2, 0);
      const rotor = new Group();
      put(rotor, box(1.0, 0.02, 0.1, steel));
      put(rotor, box(0.1, 0.02, 1.0, steel));
      put(g, rotor, side * 1.0, 0.3, 0);
      spin.push(rotor);
    }
  } else if (kind === "spinner") {
    // A toilet roll, whirling, with its paper flying.
    const roll = new Group();
    put(roll, drum(0.62, 0.62, 0.62, white, 22));
    put(roll, drum(0.24, 0.24, 0.64, paint("#a98a5c", 0.9), 14));
    put(roll, drum(0.2, 0.2, 0.66, dark, 12));
    put(roll, drum(0.635, 0.635, 0.1, tone, 22), 0, 0.2, 0);
    for (let i = 0; i < 3; i++) {
      const arm = new Group();
      put(arm, box(0.9, 0.02, 0.3, white), 0.95, 0, 0);
      const tail = put(arm, box(0.5, 0.02, 0.3, white), 1.55, 0, 0.16);
      tail.rotation.y = -0.7;
      arm.rotation.y = (i * Math.PI * 2) / 3;
      roll.add(arm);
    }
    g.add(roll);
    spin.push(roll);
  } else if (kind === "carrier") {
    // The honey wagon: a tanker with no business being up here.
    const tank = put(g, drum(0.5, 0.5, 2.0, steel, 18), 0, 0, 0);
    tank.rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) put(g, ball(0.5, steel, 0.5, 1, 1), side * 1.0, 0, 0);
    for (const x of [-0.6, 0, 0.6]) put(g, drum(0.515, 0.515, 0.07, tone, 18), x, 0, 0).rotation.z = Math.PI / 2;
    for (const x of [-0.55, 0.55]) put(g, drum(0.2, 0.22, 0.16, paint("#ff9f43", 0.4, 0.2, 0.5), 10), x, 0.52, 0);
    put(g, box(0.7, 0.55, 0.5, paint("#c9a437", 0.5)), 0, -0.05, 0.62);
    put(g, box(0.56, 0.2, 0.06, lit("#9fe3ff")), 0, 0.06, 0.88);
    const hose = solid(new TorusGeometry(0.34, 0.06, 8, 16, Math.PI), paint("#3c7a45", 0.7));
    hose.rotation.y = Math.PI / 2;
    put(g, hose, -1.05, -0.3, 0.2);
    for (const side of [-1, 1]) {
      const rotor = new Group();
      put(rotor, box(1.3, 0.02, 0.12, dark));
      put(rotor, box(0.12, 0.02, 1.3, dark));
      put(g, rotor, side * 0.8, 0.75, -0.2);
      spin.push(rotor);
    }
  } else if (hazardArt(kind, where)) {
    // What a stage throws in: its picture, lying face up.
    const { src, shape, size, onSide, level } = hazardArt(kind, where)!;
    g.userData.level = !!level;
    const wide = onSide ? size : shape >= 1 ? size : size * shape;
    const deep = onSide ? size * shape : wide / shape;
    const plane = new PlaneGeometry(onSide ? deep : wide, onSide ? wide : deep);
    if (onSide) plane.rotateZ(Math.PI / 2);
    const card = new Mesh(plane.rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: picture(src), transparent: true, alphaTest: 0.04, depthWrite: false, toneMapped: false, fog: false, ...(onSide ? { blending: AdditiveBlending } : {}) }));
    card.position.y = 0.3;
    if (!onSide && kind !== "commuter" && kind !== "canister") card.rotation.x = 0.3;
    g.add(card);
    g.userData.card = card;
  } else if (kind === "boss" && art) {
    // A painted boss: each of its pictures is a card lying face up, and one is shown at a time.
    const wide = art.rest.shape >= 1 ? 3.3 : 3.3 * art.rest.shape;
    const cards: Record<string, Mesh> = {};
    for (const name of ["rest", "hurt", "a", "b"] as const) {
      const pic = art[name];
      const w = wide * pic.size;
      const card = new Mesh(new PlaneGeometry(w, w / pic.shape).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: picture(pic.src), transparent: true, alphaTest: 0.04, depthWrite: false, toneMapped: false, fog: false }));
      card.position.y = 0.3;
      // Tipped up a little towards you, so it isn't seen edge on from where the camera is.
      if (!art.turns) card.rotation.x = 0.3;
      card.visible = name === "rest";
      g.add(card);
      cards[name] = card;
    }
    g.userData.cards = cards;
    g.userData.card = cards.rest;
    if (art.ribbons) {
      // Red tape, going round it.
      const tape: Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const loop = new Mesh(new TorusGeometry(1.9, 0.03, 6, 48, Math.PI * 0.7), new MeshBasicMaterial({ color: new Color(i % 2 ? "#ff5e7e" : "#ff1e42"), transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
        loop.rotation.x = Math.PI / 2 + 0.18 * i;
        loop.position.y = 0.36 + i * 0.03;
        loop.scale.set(1, 0.55, 1);
        g.add(loop);
        tape.push(loop);
      }
      g.userData.tape = tape;
    }
  } else if (kind === "boss") {
    // The fan. It lies face up to you, in a cage, and everything hits it.
    const housing = solid(new TorusGeometry(1.0, 0.1, 10, 40), steel);
    housing.rotation.x = Math.PI / 2;
    g.add(housing);
    const guard = solid(new TorusGeometry(0.62, 0.025, 6, 30), steel);
    guard.rotation.x = Math.PI / 2;
    put(g, guard, 0, 0.16, 0);
    for (let i = 0; i < 8; i++) {
      const strut = put(g, box(2.0, 0.03, 0.03, steel), 0, 0.16, 0);
      strut.rotation.y = (i * Math.PI) / 8;
    }
    const blades = new Group();
    for (let i = 0; i < 5; i++) {
      const arm = new Group();
      const blade = put(arm, box(0.72, 0.03, 0.36, tone), 0.5, 0, 0);
      blade.rotation.x = 0.5;
      arm.rotation.y = (i * Math.PI * 2) / 5;
      blades.add(arm);
    }
    g.add(blades);
    spin.push(blades);
    put(g, drum(0.2, 0.24, 0.3, paint("#ffd166", 0.3, 0.6, 0.3), 14), 0, 0.06, 0);
    put(g, drum(0.5, 0.42, 0.5, dark, 14), 0, -0.3, 0);
    // What has hit it already.
    const muck = paint("#6b4423", 0.6);
    const n = rng(99);
    for (let i = 0; i < 9; i++) {
      const a = n() * Math.PI * 2;
      put(g, ball(0.07 + n() * 0.06, muck, 1, 0.5, 1), Math.cos(a) * 1.0, 0.1, Math.sin(a) * 1.0);
    }
  } else if (kind === "seeker") {
    // An arrowhead of light, pointing the way it is going.
    const head = put(g, solid(new ConeGeometry(0.62, 1.7, 4), neon(colour)), 0, 0, 0.15);
    head.rotation.x = Math.PI / 2;
    head.scale.set(1, 1, 0.34);
    const heart = put(g, solid(new ConeGeometry(0.2, 0.7, 4), dark), 0, 0.14, 0);
    heart.rotation.x = Math.PI / 2;
    heart.scale.set(1, 1, 0.3);
    for (const side of [-1, 1]) put(g, box(0.5, 0.05, 0.12, neon(colour, 1.2)), side * 0.5, 0, -0.75).rotation.y = side * 0.7;
  } else if (kind === "weaver") {
    // Two square frames, one inside the other, turning against each other: it is never quite where it was.
    const outer = new Group();
    put(outer, solid(new TorusGeometry(0.92, 0.085, 6, 4).rotateX(Math.PI / 2), neon(colour)));
    const inner = new Group();
    put(inner, solid(new TorusGeometry(0.5, 0.07, 6, 4).rotateX(Math.PI / 2), neon("#ffffff", 1.3)));
    inner.userData.back = true;
    put(g, outer, 0, 0, 0);
    put(g, inner, 0, 0.05, 0);
    spin.push(outer, inner);
    put(g, ball(0.16, neon(colour, 2.4)), 0, 0.05, 0);
  } else if (kind === "splitter") {
    // Three pieces flying as one, round a bright middle: shoot it and they come apart.
    const turn = new Group();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const piece = put(turn, solid(new TetrahedronGeometry(0.62, 0), neon(colour)), Math.cos(a) * 0.52, 0, Math.sin(a) * 0.52);
      piece.rotation.set(0.6, a, 0.3);
    }
    put(g, turn);
    spin.push(turn);
    put(g, ball(0.2, neon("#ffffff", 2.2)), 0, 0.05, 0);
  } else if (kind === "shard") {
    // One of the three, on its own and tumbling.
    const piece = put(g, solid(new TetrahedronGeometry(1.05, 0), neon(colour)));
    piece.userData.tumble = true;
    spin.push(piece);
  } else if (kind === "well") {
    // A hole in the sky with light going round it, and a ring on the air to show how far it reaches.
    put(g, ball(0.6, lit("#05030a")));
    for (const [tilt, wide, speedy] of [[0.5, 0.92, false], [-0.9, 0.74, true]] as const) {
      const ring = new Group();
      put(ring, solid(new TorusGeometry(wide, 0.06, 6, 40).rotateX(Math.PI / 2), neon(speedy ? "#ffffff" : colour, speedy ? 1.3 : 2)));
      const holder = new Group();
      holder.rotation.z = tilt;
      holder.add(ring);
      put(g, holder);
      if (speedy) ring.userData.back = true;
      spin.push(ring);
    }
    const reach = put(g, new Mesh(new RingGeometry(0.985, 1, 96).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })), 0, -0.1, 0);
    reach.name = "reach";
    reach.visible = false;
  } else put(g, solid(new IcosahedronGeometry(0.9, 0), tone));
  return { group: g, kind, spin, flap };
}

function shipModel(colour: string): { group: Group; flame: Mesh; core: Mesh } {
  const g = new Group();
  const hull = paint(colour, 0.35, 0.3, 0.15);
  const trim = paint("#e9edf5", 0.4, 0.2);
  // Nose up the screen (−z), about a unit from middle to wingtip.
  const body = put(g, drum(0.2, 0.26, 1.3, hull, 12), 0, 0, 0);
  body.rotation.x = Math.PI / 2;
  put(g, ball(0.19, new MeshStandardMaterial({ color: "#bfe9ff", roughness: 0.1, metalness: 0.4, emissive: "#3aa9d6", emissiveIntensity: 0.35 }), 1, 0.8, 1.7), 0, 0.17, -0.12);
  put(g, box(2.0, 0.07, 0.5, hull), 0, -0.02, 0.2);
  put(g, box(2.0, 0.075, 0.12, trim), 0, -0.02, 0.0);
  put(g, box(0.8, 0.06, 0.3, hull), 0, 0, 0.72);
  put(g, box(0.06, 0.4, 0.34, trim), 0, 0.2, 0.72);
  for (const side of [-1, 1]) put(g, drum(0.07, 0.07, 0.5, trim, 8), side * 0.98, -0.02, 0.2).rotation.x = Math.PI / 2;
  // The plunger: a wooden handle out of the nose and a red rubber cup on the end of it.
  put(g, drum(0.045, 0.045, 0.5, paint("#b98a55", 0.7), 8), 0, 0, -0.88).rotation.x = Math.PI / 2;
  const cup = solid(new SphereGeometry(0.27, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new MeshStandardMaterial({ color: "#c8372d", roughness: 0.45, side: DoubleSide }));
  cup.rotation.x = Math.PI / 2;
  put(g, cup, 0, 0, -1.32);
  const flame = new Mesh(new ConeGeometry(0.16, 0.7, 8).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#ffd166", transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }));
  put(g, flame, 0, 0, 1.0);
  // The only part that can be hit.
  const core = new Mesh(new SphereGeometry(1, 12, 10), lit("#ffffff"));
  put(g, core, 0, 0.42, 0);
  return { group: g, flame, core };
}

function dropModel(kind: string, colour: string): Group {
  const g = new Group();
  const halo = new Mesh(new CircleGeometry(0.5, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false }));
  put(g, halo, 0, -0.1, 0);
  const turn = new Group();
  turn.name = "turn";
  const art = DROP_ART[kind];
  if (art) {
    // One there is a picture of: it stands up and faces you.
    const card = new Sprite(new SpriteMaterial({ map: picture(art), transparent: true, depthWrite: false, toneMapped: false }));
    card.scale.setScalar(1.25);
    card.position.y = 0.25;
    g.add(card);
  } else if (kind === "medal") {
    // A golden roll.
    const gold = paint("#ffd166", 0.25, 0.8, 0.35);
    put(turn, drum(0.24, 0.24, 0.26, gold, 18)).rotation.x = Math.PI / 2;
    put(turn, drum(0.09, 0.09, 0.27, paint("#7a5a18", 0.6), 12)).rotation.x = Math.PI / 2;
  } else if (kind === "power") {
    // A spare plunger: more pressure.
    put(turn, drum(0.03, 0.03, 0.42, paint("#b98a55", 0.7), 8), 0, 0.12, 0);
    put(turn, solid(new SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new MeshStandardMaterial({ color: "#e0453a", roughness: 0.4, emissive: "#e0453a", emissiveIntensity: 0.3, side: DoubleSide })), 0, -0.2, 0);
  } else {
    // A flush: a drop of clean water.
    const water = new MeshStandardMaterial({ color: "#9fe3ff", emissive: colour, emissiveIntensity: 0.5, roughness: 0.1, metalness: 0.2 });
    put(turn, ball(0.2, water), 0, -0.05, 0);
    put(turn, spike(0.16, 0.32, water, 12), 0, 0.2, 0);
  }
  g.add(turn);
  g.scale.setScalar(0.72);
  return g;
}

/** What a foe is made of, for what flies off it when it goes: [colour, how many, width, height, depth, how hard it falls, what slows it]. */
const SCRAPS: Record<string, [colour: string, n: number, w: number, h: number, d: number, fall: number, drag: number][]> = {
  // The ones made of light break like glass.
  seeker: [["tone", 9, 0.13, 0.015, 0.05, 0.003, 0.96]],
  weaver: [["tone", 8, 0.16, 0.02, 0.03, 0.003, 0.96], ["#f3f1ea", 4, 0.09, 0.02, 0.03, 0.003, 0.96]],
  splitter: [["tone", 12, 0.12, 0.08, 0.05, 0.0035, 0.965]],
  shard: [["tone", 5, 0.09, 0.05, 0.04, 0.0035, 0.965]],
  well: [["tone", 26, 0.16, 0.015, 0.04, 0.002, 0.95], ["#1d2028", 12, 0.12, 0.1, 0.1, 0.004, 0.97]],
  // Feathers: they hang about.
  drone: [["#8791a6", 9, 0.11, 0.006, 0.04, 0.0009, 0.92], ["#f3f1ea", 4, 0.08, 0.006, 0.03, 0.0009, 0.92]],
  dart: [["#f3f1ea", 10, 0.12, 0.006, 0.04, 0.0009, 0.92]],
  // Planks, and what was inside.
  gunship: [["tone", 12, 0.2, 0.025, 0.06, 0.004, 0.97], ["#f3f1ea", 8, 0.09, 0.004, 0.09, 0.0012, 0.93], ["#6b4423", 8, 0.06, 0.05, 0.06, 0.005, 0.97]],
  // Paper, everywhere.
  spinner: [["#f3f1ea", 22, 0.11, 0.004, 0.11, 0.001, 0.92], ["#a98a5c", 3, 0.07, 0.07, 0.07, 0.004, 0.97]],
  // A tanker of it.
  carrier: [["#9aa3b2", 14, 0.2, 0.02, 0.14, 0.004, 0.97], ["#6b4423", 46, 0.08, 0.06, 0.08, 0.0045, 0.965], ["#c9a437", 5, 0.12, 0.1, 0.1, 0.004, 0.97]],
  boss: [["#9aa3b2", 40, 0.26, 0.02, 0.05, 0.004, 0.975], ["tone", 14, 0.34, 0.02, 0.18, 0.0035, 0.975], ["#6b4423", 60, 0.09, 0.07, 0.09, 0.0045, 0.965]],
};

/**
 * The canyon: a floor going away to a horizon under a sky, behind everything. Mikey's renderer
 * (storm/backdrop.ts has it as he wrote it, for the flat drawing); here the same sums are done on
 * the graphics card, a pixel at a time, on one sheet that fills the picture.
 */
function canyonSheet(glowing: boolean) {
  const loader = new TextureLoader();
  type Painted = keyof typeof PLACE_ART;
  const fetched = new Map<Painted, { sky: Texture; floor: Texture }>();
  /** A place's two pictures, fetched the first time it is flown over. */
  function pair(place: Painted) {
    let had = fetched.get(place);
    if (!had) {
      const sky = loader.load(PLACE_ART[place].horizon);
      const floor = loader.load(PLACE_ART[place].ground);
      for (const t of [sky, floor]) {
        t.colorSpace = SRGBColorSpace;
        t.wrapS = t.wrapT = RepeatWrapping;
        t.anisotropy = 4;
      }
      sky.generateMipmaps = false;
      sky.minFilter = LinearFilter;
      // The floor's picture doesn't meet itself top to bottom, so every other one is turned over.
      floor.wrapS = floor.wrapT = MirroredRepeatWrapping;
      fetched.set(place, (had = { sky, floor }));
    }
    return had;
  }
  const material = new ShaderMaterial({
    uniforms: {
      tSky: { value: null as Texture | null },
      tFloor: { value: null as Texture | null },
      uSky: { value: new Vector3(1, 1, 0) },
      uSeam: { value: new Vector3(1, 0.5, 0.3) },
      uTime: { value: 0 },
      uMotion: { value: new Vector4(0, 0, 0, 0) },
      uDrift: { value: 0 },
      uLanes: { value: 0 },
      uDim: { value: 1 },
      uVeil: { value: 0 },
      uRun: { value: 0 },
      uSlide: { value: 0 },
      uHorizon: { value: CANYON.horizon },
      uShape: { value: 0.75 },
      uLens: { value: new Vector3(CANYON.height, CANYON.fov, glowing ? 1 : 0) },
      uHaze: { value: new Color() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSky;
      uniform sampler2D tFloor;
      uniform float uRun;
      uniform float uSlide;
      uniform float uHorizon;
      uniform float uShape; // how wide the picture is for its height
      uniform vec3 uLens; // how high, how long a lens, and whether what is bright may glow
      uniform vec3 uHaze;
      uniform vec3 uSky; // how much of the sky's height is drawn, and how much of its width is one half
      uniform vec3 uSeam;
      uniform float uTime;
      uniform vec4 uMotion; // what is lit swelling, how bright the lightning is just now, heat shimmer, glitch
      uniform float uDrift;
      uniform float uLanes;
      uniform float uDim;
      uniform float uVeil;
      varying vec2 vUv;
      float chance(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      void main() {
        float down = 1.0 - vUv.y;
        vec3 colour;
        if (down < uHorizon) {
          // The sky: all of the picture squeezed in above the horizon, sliding a little.
          // (One half of the picture and its reflection, so it meets itself going round.)
          float fall = down / uHorizon;
          float u = vUv.x - uSlide * 0.04 + uTime * uDrift;
          // Heat makes it waver, most where it meets the ground.
          u += sin(fall * 46.0 + uTime * 3.1) * 0.0022 * uMotion.z * fall * fall;
          // A band of it jumps sideways now and then.
          float beat = floor(uTime * 8.0);
          float band = floor(fall * 14.0);
          if (uMotion.w > 0.0 && chance(band * 3.7 + beat) > 1.0 - 0.14 * uMotion.w) u += (chance(band + beat * 5.0) - 0.5) * 0.12;
          u = fract(u);
          colour = texture2D(tSky, vec2((u < 0.5 ? u : 1.0 - u) * 2.0 * uSky.y, 1.0 - uSky.x * fall)).rgb * 0.5;
          colour += (colour * 1.6 + uSeam * 0.12) * uMotion.y;
        } else {
          // The floor, as on a screen 800 rows tall: a row is one distance away.
          float row = (down - uHorizon) * 800.0 + 1.0;
          float z = uLens.x * uLens.y / row;
          float across = (vUv.x - 0.5) * 800.0 * uShape * (z / uLens.y) + uSlide * 180.0;
          float along = (z + uRun) / 286.0;
          if (uLanes > 0.0) {
            // Traffic: each lane of the floor goes by at a pace of its own (place.ts has the same sum, laneDrift).
            float lane = min(uLanes - 1.0, floor((1.0 - abs(mod(across / 512.0, 2.0) - 1.0)) * uLanes));
            along += (chance(lane + 3.0) - 0.4) * 0.5 * uTime;
          }
          vec3 ground = texture2D(tFloor, vec2(across / 512.0, along)).rgb;
          // What is lit in the rock (the seams, the lamps) is let glow; the rock itself is kept dark.
          float lit = smoothstep(0.3, 0.75, max(ground.r, max(ground.g, ground.b)));
          // What is lit swells and fades in waves down the field; lightning lights all of it.
          float swell = 1.0 + uMotion.x * 0.45 * sin(uTime * 2.6 + (z + uRun) * 0.02 + across * 0.004);
          ground *= (0.5 + lit * (0.5 + uLens.z * 1.1) * swell) * (1.0 + uMotion.y * 0.5) * uDim;
          float haze = pow(1.0 - (down - uHorizon) / (1.0 - uHorizon), 2.2);
          colour = mix(ground, uHaze, min(1.0, haze));
        }
        // The glow along the horizon, which hides the join.
        float seam = 1.0 - smoothstep(0.0, 0.035, abs(down - uHorizon - 0.004));
        colour += uSeam * seam * 0.16;
        // Leaving a place, or arriving: all of it is lost in a glare of the place's own light.
        colour = mix(colour, uSeam * 0.85 + 0.15, uVeil * (0.55 + 0.45 * smoothstep(0.9, 0.0, abs(down - uHorizon))));
        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const sheet = new Mesh(new PlaneGeometry(2, 2), material);
  sheet.frustumCulled = false;
  sheet.renderOrder = -100;
  return {
    sheet,
    /** Fetch a place's pictures before they are wanted. */
    fetch(place: StormPlace) {
      if (place in PLACE_ART) pair(place as Painted);
    },
    /** How much of the glare between two places there is (0 to 1). */
    veil(much: number) {
      material.uniforms.uVeil!.value = much;
    },
    /** Which place it is: its pictures, its haze and the glow along its horizon. */
    use(place: StormPlace) {
      if (!(place in PLACE_ART)) return;
      const { sky, floor } = pair(place as Painted);
      const look = PLACES[place];
      material.uniforms.tSky!.value = sky;
      material.uniforms.tFloor!.value = floor;
      (material.uniforms.uSky!.value as Vector3).set(look.sky[0], look.sky[1], 0);
      (material.uniforms.uSeam!.value as Vector3).set(look.seam[0] / 255, look.seam[1] / 255, look.seam[2] / 255);
      (material.uniforms.uHaze!.value as Color).set(`rgb(${look.haze.join(",")})`);
      material.uniforms.uDim!.value = look.dim ?? 1;
    },
    /** Where it has got to, how far to one side you are, and the picture's shape. */
    set(run: number, slide: number, shape: number, time: number, place: StormPlace | null) {
      // The seconds the place's own motion has had, and what moves there.
      const motion = (place && PLACES[place].motion) || {};
      material.uniforms.uTime!.value = time % 3600;
      (material.uniforms.uMotion!.value as Vector4).set(motion.pulse ?? 0, placeFlash(time, motion.flash ?? 0), motion.shimmer ?? 0, motion.glitch ?? 0);
      material.uniforms.uDrift!.value = motion.drift ?? 0;
      material.uniforms.uLanes!.value = motion.lanes ?? 0;
      material.uniforms.uRun!.value = run % (286 * 2 * 64);
      material.uniforms.uSlide!.value = slide;
      material.uniforms.uShape!.value = shape;
    },
  };
}

interface StormFoe extends Foe { tone: string; x: number; z: number; r: number; vx: number; vz: number; lean: number; pop: number; doom: number; doomed: number }
interface Wreck { group: Group; kind: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; axis: Vector3; spin: number; r: number; fuse: number; age: number; burns: boolean }

function skyfireWorld(scene: Scene, fx: Effects, FW: number, FH: number, glowing: boolean): World {
  const NIGHT = "#0c101b";
  scene.background = new Color(NIGHT);
  scene.fog = new Fog(NIGHT, 15, 39);
  const sky = new HemisphereLight(0xaab8dc, 0x2a2118, 1.2);
  const key = new DirectionalLight(0xfff2dc, 1.7);
  key.position.set(FW / 2 - 3, 10, FH / 2 + 5);
  key.target.position.set(FW / 2, 0, FH / 2);
  // The moon, from ahead and to one side: it picks out an edge on everything, which is most of what makes a thing look solid.
  const moon = new DirectionalLight(0x86a8ff, 1.3);
  moon.position.set(FW / 2 + 7, 4, -9);
  moon.target.position.set(FW / 2, 0, FH / 2);
  scene.add(sky, key, key.target, moon, moon.target);

  // The town, a long way down: streets and lit windows on the ground, and the buildings standing up out of it.
  const DEEP = -9;
  const town = canvasTexture(512, 512, (g, n) => {
    g.fillStyle = "#0c1018";
    g.fillRect(0, 0, 512, 512);
    for (let by = 0; by < 8; by++)
      for (let bx = 0; bx < 8; bx++) {
        const x = bx * 64 + 7;
        const y = by * 64 + 7;
        g.fillStyle = ["#2a3350", "#232b44", "#313b5c", "#1f2740"][Math.floor(n() * 4)]!;
        if (n() < 0.12) {
          // A park.
          g.fillStyle = "#1c3a2a";
          g.fillRect(x, y, 50, 50);
          continue;
        }
        const split = n() < 0.5;
        g.fillRect(x, y, split ? 23 : 50, 50);
        if (split) g.fillRect(x + 27, y, 23, 50);
        for (let i = 0; i < 12; i++) {
          g.fillStyle = n() < 0.7 ? "#ffe09a" : "#b5e2ff";
          g.globalAlpha = 0.5 + n() * 0.5;
          g.fillRect(x + 3 + Math.floor(n() * 11) * 4, y + 3 + Math.floor(n() * 11) * 4, 3, 3);
        }
        g.globalAlpha = 1;
      }
    // Street lamps along the streets.
    g.fillStyle = "#ffb65c";
    for (let i = 0; i < 8; i++)
      for (let k = 0; k < 8; k++) {
        g.globalAlpha = 0.7;
        g.fillRect(i * 64 + 1, k * 64 + 30, 2, 2);
        g.fillRect(k * 64 + 30, i * 64 + 1, 2, 2);
      }
    g.globalAlpha = 1;
  }, 5);
  town.wrapS = town.wrapT = RepeatWrapping;
  const GROUND_DEEP = 100;
  const TILES = 10;
  town.repeat.set(7, TILES);
  const ground = new Mesh(new PlaneGeometry(70, GROUND_DEEP).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: town, color: "#8f96b0" }));
  put(scene, ground, FW / 2, DEEP, FH / 2 - 22);

  const n = rng(77);
  // The buildings: one box drawn many times, each its own size, with its windows lit from inside.
  const windows = canvasTexture(64, 128, (g, r) => {
    g.fillStyle = "#121827";
    g.fillRect(0, 0, 64, 128);
    for (let row = 0; row < 14; row++)
      for (let col = 0; col < 6; col++) {
        if (r() > 0.42) continue;
        g.fillStyle = r() < 0.75 ? "#ffd98a" : "#a9dcff";
        g.globalAlpha = 0.55 + r() * 0.45;
        g.fillRect(5 + col * 10, 5 + row * 9, 5, 5);
      }
    g.globalAlpha = 1;
  }, 31);
  const wall = new MeshStandardMaterial({ map: windows, emissive: "#ffffff", emissiveMap: windows, emissiveIntensity: glowing ? 1.05 : 0.8, roughness: 0.9 });
  const roof = new MeshStandardMaterial({ color: "#10151f", roughness: 1 });
  const BLOCKS = 230;
  const Z0 = -62;
  const SPAN = 84;
  const blocks = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), [wall, wall, roof, roof, wall, wall], BLOCKS);
  blocks.frustumCulled = false;
  blocks.instanceMatrix.setUsage(DynamicDrawUsage);
  scene.add(blocks);
  const lots = Array.from({ length: BLOCKS }, () => {
    const tall = n() < 0.14;
    return { x: FW / 2 + (n() - 0.5) * 56, z: n() * SPAN, w: 0.8 + n() * 1.5, d: 0.8 + n() * 1.5, h: tall ? 3 + n() * 2 : 0.7 + n() * 2.1 };
  });

  // The storm: clouds between you and the town, coming up the screen at you.
  const cloudStuff = new MeshStandardMaterial({ color: "#434b64", roughness: 1, transparent: true, opacity: 0.5, depthWrite: false, emissive: "#c8d4ff", emissiveIntensity: 0 });
  const clouds: { group: Group; speed: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const g = new Group();
    const puffs = 4 + Math.floor(n() * 4);
    for (let k = 0; k < puffs; k++) {
      const puff = new Mesh(new SphereGeometry(0.45 + n() * 0.45, 18, 12), cloudStuff);
      puff.scale.y = 0.4;
      puff.position.set((n() - 0.5) * 2.2, (n() - 0.5) * 0.25, (n() - 0.5) * 1.3);
      g.add(puff);
    }
    const deep = n();
    g.position.set(-4 + n() * (FW + 8), -1.4 - deep * 4.5, -8 + n() * (FH + 14));
    g.scale.setScalar(0.8 + deep * 0.9);
    scene.add(g);
    clouds.push({ group: g, speed: 0.05 - deep * 0.028 });
  }
  // And rags of it above you, going by fast and close: you are in the storm, not over it.
  const mist = canvasTexture(64, 64, (g) => {
    const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, "#ffffff");
    fade.addColorStop(0.5, "#ffffff66");
    fade.addColorStop(1, "#ffffff00");
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
  });
  const ragStuff = new SpriteMaterial({ map: mist, color: "#9aa6c8", transparent: true, opacity: 0.1, depthWrite: false });
  const rags: Sprite[] = [];
  for (let i = 0; i < 4; i++) {
    const rag = new Sprite(ragStuff);
    rag.scale.set(3 + n() * 2.5, 5 + n() * 4, 1);
    rag.position.set(n() * FW, 1.6 + n() * 1.2, -6 + n() * (FH + 12));
    rag.renderOrder = 6;
    scene.add(rag);
    rags.push(rag);
  }
  // Rain, the ordinary kind, slanting through all of it.
  const DROPS = 320;
  const drops = new Float32Array(DROPS * 6);
  const rainAt = Array.from({ length: DROPS }, () => [-3 + n() * (FW + 6), -6 + n() * 9, -4 + n() * (FH + 8)] as [number, number, number]);
  const rain = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: "#9db4dc", transparent: true, opacity: 0.2 }));
  rain.geometry.setAttribute("position", new BufferAttribute(drops, 3).setUsage(DynamicDrawUsage));
  rain.frustumCulled = false;
  scene.add(rain);

  // Bullets, by the hundred: one mesh drawn many times, and a ring of the bullet's own colour
  // under each, which is what the eye follows.
  const MAXB = 760;
  const bright = glowing ? 1.5 : 1;
  // A bullet is a painted dropping stood up to face you, so it is the same shape wherever it is on
  // the screen, with a light of its own colour round it.
  const FACING = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -(Math.PI / 2 - 0.6));
  const ROCK = new Vector3(0, 0, 1);
  const rock = new Quaternion();
  const dropping = canvasTexture(128, 128, (g) => paintDropping(g, 64, 112, 44));
  const glowing2 = canvasTexture(128, 128, (g) => paintBulletGlow(g, 128));
  const bead = canvasTexture(64, 64, (g) => {
    const light = g.createRadialGradient(32, 32, 0, 32, 32, 15);
    light.addColorStop(0, "#ffffff");
    light.addColorStop(0.7, "#ffffff");
    light.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = light;
    g.fillRect(0, 0, 64, 64);
  });
  const droppings = new InstancedMesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map: dropping, transparent: true, alphaTest: 0.5, toneMapped: false }), MAXB);
  const halos = new InstancedMesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map: glowing2, color: new Color(bright, bright, bright), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }), MAXB);
  // Your shots: water, each a long drop.
  const jets = new InstancedMesh(new SphereGeometry(1, 8, 6).scale(0.034, 0.034, 0.3), new MeshBasicMaterial({ color: new Color(bright, bright, bright), transparent: true, opacity: 0.95 }), 400);
  for (const m of [droppings, halos, jets]) {
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
  }
  halos.renderOrder = 2;

  const foes = new Map<number, StormFoe>();
  const ships = new Map<number, ReturnType<typeof shipModel> & { lastX: number; bank: number }>();
  const pickups = new Map<number, { group: Group; kind: string }>();
  const blasts = new Map<number, Mesh>();
  let wrecks: Wreck[] = [];
  const live = new Group();
  scene.add(live);
  let shaking = 0;
  let strike = 0;
  let nextStrike = 200;
  /** The camera: stepped in towards a blast, rolled by a big one, and leaning the way you fly. */
  let punch = 0;
  let roll = 0;
  let lean = 0;
  /** How hard it is blowing: the fan is on. */
  let wind = 0;
  let run = 0;
  let lastFrame = 0;
  let placed = false;

  // The painted places the storm is flown over: every boss beaten, it is the next one's turn.
  const canyon = canyonSheet(glowing);
  scene.add(canyon.sheet);
  let canyonRun = 0;
  let placeTime = 0;
  const turn = placeTurn();
  // What the boss is doing, as the game last said (a `boss-pose` event), and for how many more ticks.
  const bossPose = { name: "", left: 0 };
  let place: StormPlace | null = null;
  function go(next: StormPlace) {
    place = next;
    const town = next === "town";
    canyon.sheet.visible = !town;
    canyon.use(next);
    ground.visible = blocks.visible = town;
    for (const c of clouds) c.group.visible = town;
    (scene.fog as Fog).color.set(town ? NIGHT : `rgb(${PLACES[next].haze.join(",")})`);
    // The town is under a moon; the canyon has the last of a sunset behind it.
    sky.color.set(town ? 0xaab8dc : 0xc8b0f0);
    sky.groundColor.set(town ? 0x2a2118 : 0x402238);
    key.color.set(town ? 0xfff2dc : 0xffd9b8);
    moon.color.set(town ? 0x86a8ff : 0xff86c8);
    ragStuff.color.set(town ? "#9aa6c8" : "#c9a0d8");
  }

  const m4 = new Matrix4();
  const q = new Quaternion();
  const pos = new Vector3();
  const size = new Vector3();
  const from = new Vector3();
  const to = new Vector3();
  const colours = new Map<string, Color>();
  const colourOf = (c: string) => colours.get(c) ?? (colours.set(c, new Color(c)), colours.get(c)!);
  const still = () => lookMotion() === 0;

  /** The foe at a spot, near enough: an event says where something happened, not to what. */
  function foeAt(x: number, z: number, slack: number): StormFoe | undefined {
    let best: StormFoe | undefined;
    let nearest = Infinity;
    for (const f of foes.values()) {
      const far = Math.hypot(f.x - x, f.z - z) - f.r;
      if (far < slack && far < nearest) {
        nearest = far;
        best = f;
      }
    }
    return best;
  }
  /** What a foe is made of, thrown out from where it was. */
  function debris(kind: string, tone: string, x: number, z: number, much: number) {
    if (still()) return;
    for (const [colour, count, w, h, d, fall, drag] of SCRAPS[kind] ?? []) fx.scraps(x, 0.25, z, Math.round(count * much), colour === "tone" ? tone : colour, 0.05 + 0.03 * much, 70, w, h, d, fall, drag);
  }
  /** Lightning: a crooked line from the cloud to the town, and everything lit by it for a moment. */
  function bolt(x: number, z: number) {
    strike = 1;
    if (still()) return;
    from.set(x, 1.2, z);
    for (let i = 1; i <= 7; i++) {
      to.set(x + (Math.random() - 0.5) * 1.6, 1.2 + ((DEEP - 1.2) * i) / 7, z + (Math.random() - 0.5) * 1.6);
      fx.beam(from, to, "#dfe8ff", "bolt", 7 + Math.floor(Math.random() * 4), 0.05);
      from.copy(to);
    }
    fx.glow(x, -1, z, "#bcd0ff", 60, 10, 16);
  }
  /** A foe that has gone, shot down: it is thrown clear, turning over, and falls to the town. */
  function fall(f: StormFoe, id: number) {
    const boss = f.kind === "boss";
    if (still() || wrecks.length >= 26) return scrap(f.group);
    wrecks.push({
      group: f.group,
      kind: f.kind,
      x: f.group.position.x,
      y: f.group.position.y,
      z: f.group.position.z,
      vx: f.vx * 0.6 + (Math.random() - 0.5) * 0.02,
      vy: boss ? 0 : 0.03 + Math.random() * 0.03,
      vz: f.vz * 0.6 + 0.012,
      axis: new Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).normalize(),
      spin: (0.1 + Math.random() * 0.16) * (id % 2 ? 1 : -1),
      r: f.r,
      // The fan doesn't go at once: it shakes itself to bits first.
      fuse: boss ? 64 : 0,
      age: 0,
      burns: !["drone", "dart", "seeker", "weaver", "shard", "splitter"].includes(f.kind),
    });
  }

  return {
    tilt: 0.6,
    headroom: 0.35,
    shake: () => shaking,
    flash: () => [0.72, 0.8, 1, strike * 0.09],
    pose(camera, aim) {
      // Leaning the way you fly, so what is near slides over what is far; in towards a blast; rolled by a big one.
      camera.position.x += lean * 0.45;
      camera.position.addScaledVector(pos.copy(aim).sub(camera.position).normalize(), punch);
      camera.lookAt(to.set(aim.x + lean * 0.13, aim.y, aim.z));
      camera.rotateZ(roll - lean * 0.014);
    },
    reset() {
      for (const f of foes.values()) scrap(f.group);
      for (const s of ships.values()) scrap(s.group);
      for (const p of pickups.values()) scrap(p.group);
      for (const b of blasts.values()) scrap(b);
      for (const w of wrecks) scrap(w.group);
      foes.clear();
      ships.clear();
      pickups.clear();
      bossPose.left = 0;
      blasts.clear();
      wrecks = [];
      shaking = punch = roll = wind = 0;
    },
    hear(events) {
      shaking *= 0.86;
      punch *= 0.86;
      roll *= 0.9;
      for (const e of events) {
        const x = e.x * K;
        const z = e.y * K;
        switch (e.kind) {
          case "boom": {
            // Feathers, and the rest.
            const f = foeAt(x, z, 0.5);
            if (f) (f.doom = 1), (f.doomed = 0);
            fx.blast(x, 0.25, z, 1.15, 2);
            fx.shower(x, 0.25, z, 16, "#ffd27a", 0.09, 22, 0.028, 0.002, 6);
            debris(f?.kind ?? "drone", f?.tone ?? "#f3f1ea", x, z, 1);
            shaking = Math.max(shaking, 0.022);
            punch = Math.max(punch, 0.05);
            break;
          }
          case "big-boom": {
            const f = foeAt(x, z, 0.6);
            if (f) (f.doom = 2), (f.doomed = 0);
            fx.blast(x, 0.25, z, 2.3, 5);
            fx.shower(x, 0.25, z, 60, "#ffb347", 0.14, 34, 0.035, 0.002, 7);
            fx.shower(x, 0.25, z, 24, "#fff6dc", 0.19, 22, 0.025, 0.001, 9);
            debris(f?.kind ?? "gunship", f?.tone ?? "#ff9f43", x, z, 1);
            shaking = Math.max(shaking, 0.075);
            punch = Math.max(punch, 0.2);
            break;
          }
          case "boss-down": {
            // It has hit the fan for the last time. This is only the first of it: see the wreck.
            const f = foeAt(x, z, 1.2);
            if (f) (f.doom = 3), (f.doomed = 0);
            fx.blast(x, 0.3, z, 3.2, 8);
            fx.shower(x, 0.3, z, 160, "#ffd166", 0.2, 60, 0.04, 0.002, 8);
            fx.shower(x, 0.3, z, 80, "#fff6dc", 0.27, 36, 0.03, 0.001, 10);
            fx.ring(x, 0.25, z, 0.2, 0.09, 40, "#ffffff");
            debris("boss", f?.tone ?? "#ff3355", x, z, 0.5);
            fx.wave(x, 0.25, z, 6, 1.5, 40);
            shaking = 0.18;
            punch = 0.5;
            roll = (Math.random() < 0.5 ? -1 : 1) * 0.035;
            wind = 0;
            break;
          }
          case "down":
            // A plunger lost: water everywhere.
            fx.blast(x, 0.3, z, 2.2, 4);
            fx.shower(x, 0.3, z, 90, "#9fe3ff", 0.16, 40, 0.035, 0.0015, 7);
            fx.ring(x, 0.25, z, 0.1, 0.06, 22, "#9fe3ff");
            fx.scraps(x, 0.3, z, 14, "#e9edf5", 0.07, 70, 0.16, 0.02, 0.07, 0.004);
            fx.scraps(x, 0.3, z, 3, "#c8372d", 0.06, 70, 0.1, 0.1, 0.1, 0.004);
            shaking = 0.13;
            punch = Math.max(punch, 0.3);
            roll = (Math.random() < 0.5 ? -1 : 1) * 0.02;
            break;
          case "bomb":
            // The flush: it all goes round and away.
            fx.ring(x, 0.25, z, 0.2, 0.17, 50, "#9fe3ff");
            fx.ring(x, 0.25, z, 0.1, 0.12, 50, "#ffffff");
            fx.ring(x, 0.25, z, 0.05, 0.07, 50, "#4cc9ff");
            fx.swirl(x, 0.25, z, 260, "#9fe3ff", 0.16, 60, 0.04);
            fx.swirl(x, 0.25, z, 90, "#ffffff", 0.22, 40, 0.03);
            fx.puff(x, 0.3, z, "flash", "#bfe9ff", 1.1, 9, 0, 0, 0, 0.12);
            fx.glow(x, 0.9, z, "#8fdcff", 70, 34, 12);
            fx.wave(x, 0.25, z, 7.5, 1.6, 46);
            shaking = 0.09;
            punch = Math.max(punch, 0.28);
            break;
          case "fizz":
            fx.shower(x, 0.25, z, 3, "#bfe9ff", 0.045, 14, 0.022, 0, 3);
            break;
          case "hit": {
            const f = foeAt(x, z, 0.3);
            if (f) f.pop = 1;
            fx.shower(x, 0.28, z, 3, "#bfe9ff", 0.06, 9, 0.02, 0.001, 4);
            break;
          }
          case "graze":
            fx.shower(x, 0.3, z, 5, "#ffffff", 0.08, 10, 0.02, 0, 6);
            break;
          case "shoot":
            // Spray off the nose.
            for (let i = 0; i < 2; i++) fx.spark(x + (Math.random() - 0.5) * 0.1, 0.3, z - 0.25, (Math.random() - 0.5) * 0.03, Math.random() * 0.01, -0.03 - Math.random() * 0.03, "#bfe9ff", 7, 0.018, 0, 4);
            break;
          case "medal":
          case "power":
          case "bomb-up":
            fx.shower(x, 0.35, z, e.kind === "medal" ? 8 : 22, e.kind === "medal" ? "#ffd166" : "#9fe3ff", 0.06, 18, 0.022, 0.001, 4);
            if (e.kind !== "medal") fx.ring(x, 0.3, z, 0.06, 0.03, 14, "#ffffff");
            break;
          case "extend":
          case "perfect":
            fx.shower(x, 0.35, z, 60, "#ffd166", 0.12, 40, 0.03, 0.001, 6);
            fx.ring(x, 0.3, z, 0.1, 0.06, 24, "#ffd166");
            break;
          case "split":
            // One thing becomes three, in a flash of its own colour.
            fx.shower(x, 0.25, z, 36, "#ff8ad8", 0.13, 26, 0.03, 0.001, 7);
            fx.ring(x, 0.25, z, 0.08, 0.05, 16, "#ff8ad8");
            break;
          case "boss-pose":
            bossPose.name = e.text ?? "";
            bossPose.left = e.amount ?? 30;
            if (e.text === "slam") {
              // It has come down: the ground goes out in a ring from under it.
              fx.wave(x, 0.25, z, 9, 1.4, 26);
              fx.ring(x, 0.3, z, 0.3, 0.16, 22, "#ff1e42");
              fx.shower(x, 0.35, z, 30, "#ff5e7e", 0.16, 24, 0.024, 0.002, 6);
            }
            break;
          case "burst":
            // A canister going off, and what is near it with it.
            fx.shower(x, 0.35, z, 40, "#ff9f43", 0.12, 24, 0.03, 0.002, 6);
            fx.ring(x, 0.3, z, 0.1, 0.09, 16, "#ffd166");
            fx.wave(x, 0.25, z, (e.amount ?? 900) * K * 1.4, 1.2, 22);
            break;
          case "shield":
            fx.ring(x, 0.3, z, 0.5, -0.03, 14, "#7fe9ff");
            break;
          case "shield-down":
            fx.shower(x, 0.35, z, 26, "#7fe9ff", 0.1, 20, 0.025, 0.001, 5);
            fx.ring(x, 0.3, z, 0.08, 0.06, 16, "#7fe9ff");
            break;
          case "repair":
            fx.shower(x, 0.35, z, 14, "#e8eef5", 0.06, 20, 0.022, 0.001, 4);
            break;
          case "implode": {
            // A well going: everything round it is drawn into where it was, and then there is nothing.
            const far = (e.amount ?? 1700) * K;
            for (let i = 0; i < 150; i++) {
              const a = Math.random() * Math.PI * 2;
              const from = far * (0.4 + Math.random() * 0.6);
              fx.spark(x + Math.cos(a) * from, 0.25, z + Math.sin(a) * from, -Math.cos(a) * from * 0.05, 0, -Math.sin(a) * from * 0.05, i % 3 ? "#c9a0ff" : "#ffffff", 19, 0.03, 0, 8);
            }
            fx.wave(x, 0.25, z, far * 1.6, 1.5, 34);
            fx.glow(x, 0.8, z, "#b98cff", 80, 26, 10);
            fx.ring(x, 0.25, z, 0.1, 0.09, 24, "#c9a0ff");
            shaking = Math.max(shaking, 0.09);
            punch = Math.max(punch, 0.25);
            break;
          }
          case "boss":
            // It is about to hit the fan: the sky says so.
            bolt(-0.8, FH * 0.25);
            bolt(FW + 0.8, FH * 0.4);
            bolt(FW * 0.5, -1.5);
            shaking = Math.max(shaking, 0.07);
            wind = 1;
            break;
        }
      }
    },
    show({ view, frame, still: calm, width, height }) {
      const dt = Math.max(0, Math.min(3, frame - lastFrame));
      lastFrame = frame;
      // Where the game says it is, and where the picture has got to on its way there.
      const wanted = stormPlace(view.stage, stormLook().place);
      const turning = turn.step(wanted, dt, calm);
      if (turning.place !== place) go(turning.place);
      canyon.veil(turning.veil);
      // With a boss here the next place is not far off: fetch its pictures now.
      const after = view.boss && place && stormLook().place === "both" ? stormNextPlace(place) : null;
      if (after) canyon.fetch(after);
      // A mode may have plain orbs of light for bullets: the bead in the middle is all that changes.
      const orbs = stormLook().bullets === "orbs";
      if (droppings.material.map !== (orbs ? bead : dropping)) {
        droppings.material.map = orbs ? bead : dropping;
        droppings.material.needsUpdate = true;
      }
      if (!calm) canyonRun += dt * CANYON.speed * (1 + wind * (CANYON.gale - 1)) * (1 + turning.rush * 5);
      if (!calm) placeTime += dt / 60;
      canyon.set(canyonRun, lean, width / Math.max(1, height), placeTime, place);
      // What blows across in front of it all: papers over the gridlock, wreckage in the storm.
      const weather = place && !calm ? PLACES[place].motion?.weather : undefined;
      if (weather && Math.random() < (weather[1] * dt) / 60) fx.blown(-0.6, 0.5 + Math.random() * 1.4, Math.random() * FH, (0.07 + Math.random() * 0.05) * weather[2], 0.02 + wind * 0.03, weather[0], 150, 0.17 * weather[3], 0.004, 0.12 * weather[3]);
      // What rises off the floor of this place: embers, fumes, sparks of light.
      const motes = place && !calm ? PLACES[place].motion?.motes : undefined;
      if (motes && Math.random() < (motes[1] * dt) / 60) {
        const far = Math.random();
        fx.spark(Math.random() * FW, 0.05, FH * (0.15 + far * 0.85), (Math.random() - 0.5) * 0.01, 0.012 + Math.random() * 0.014, 0.01 + wind * 0.02, motes[0], 70 + Math.random() * 50, 0.016 + far * 0.014, -0.00012, 0);
      }
      if (!view.boss) wind *= 0.97;
      else wind = Math.min(1, wind + 0.02);
      // The storm goes by, and faster with the fan on.
      if (!calm) {
        run += dt * (0.034 + wind * 0.03);
        town.offset.y = (run / (GROUND_DEEP / TILES)) % 1;
        lots.forEach((lot, i) => {
          m4.compose(pos.set(lot.x, DEEP, Z0 + ((lot.z + run) % SPAN)), q.identity(), size.set(lot.w, lot.h, lot.d));
          blocks.setMatrixAt(i, m4);
        });
        blocks.instanceMatrix.needsUpdate = true;
        for (const c of clouds) {
          c.group.position.z += c.speed * (1 + wind);
          if (c.group.position.z > FH + 7) c.group.position.z = -9;
        }
        for (const rag of rags) {
          rag.position.z += 0.2 + wind * 0.14;
          if (rag.position.z > FH + 8) rag.position.set(Math.random() * FW, 1.5 + Math.random() * 1.3, -8);
        }
        let k = 0;
        for (const d of rainAt) {
          d[1] -= 0.34;
          d[2] += 0.1 + wind * 0.22;
          if (d[1] < -6) {
            d[1] = 3;
            d[2] = -4 + Math.random() * (FH + 8);
          }
          drops[k++] = d[0];
          drops[k++] = d[1];
          drops[k++] = d[2];
          drops[k++] = d[0];
          drops[k++] = d[1] + 0.42;
          drops[k++] = d[2] - 0.12 - wind * 0.26;
        }
        rain.geometry.getAttribute("position").needsUpdate = true;
        // Lightning, now and then: a bolt somewhere off to the side, and the clouds lit from inside for a moment.
        if (frame > nextStrike) {
          bolt(Math.random() < 0.5 ? -1 - Math.random() * 3 : FW + 1 + Math.random() * 3, Math.random() * FH * 0.7);
          nextStrike = frame + (view.boss ? 90 : 220) + Math.random() * (view.boss ? 160 : 480);
        }
        strike *= 0.86;
        cloudStuff.emissiveIntensity = strike * (0.6 + Math.random() * 0.4);
        sky.intensity = 1.2 + strike * 1.6;
      } else if (!placed) {
        // Standing still: the town is put where it is, once.
        lots.forEach((lot, i) => {
          m4.compose(pos.set(lot.x, DEEP, Z0 + (lot.z % SPAN)), q.identity(), size.set(lot.w, lot.h, lot.d));
          blocks.setMatrixAt(i, m4);
        });
        blocks.instanceMatrix.needsUpdate = true;
      }
      placed = true;

      let bullets = 0;
      let shots = 0;
      let flown = 0;
      let leaning = 0;
      const seen = new Set<number>();
      for (const t of view.things) {
        const x = t.x * K;
        const z = t.y * K;
        if (t.kind === "bullet") {
          if (bullets >= MAXB) continue;
          // It rocks from side to side as it comes, and its light breathes.
          const r = t.r * K * 1.7;
          q.copy(FACING).multiply(rock.setFromAxisAngle(ROCK, calm ? 0 : Math.sin(frame * 0.16 + t.id * 1.7) * 0.3));
          m4.compose(pos.set(x, 0.24, z), q, size.set(r, r, r));
          droppings.setMatrixAt(bullets, m4);
          const h = t.r * K * (2.9 + (calm ? 0 : Math.sin(frame * 0.21 + t.id) * 0.22));
          m4.compose(pos.set(x, 0.2, z), FACING, size.set(h, h, h));
          halos.setMatrixAt(bullets, m4);
          halos.setColorAt(bullets, colourOf(toneOf(t.tone)));
          bullets++;
        } else if (t.kind === "shot") {
          if (shots >= 400) continue;
          m4.compose(pos.set(x, 0.25, z + 0.05), q.identity(), size.set(1, 1, 1));
          jets.setMatrixAt(shots, m4);
          jets.setColorAt(shots, colourOf(shots % 2 ? "#c9f1ff" : "#6fd0ff"));
          shots++;
        } else if (t.kind === "ship") {
          seen.add(t.id);
          let ship = ships.get(t.id);
          if (!ship) {
            ship = { ...shipModel(toneOf(t.tone)), lastX: t.x, bank: 0 };
            ship.group.scale.setScalar(t.r * K * 1.3);
            ships.set(t.id, ship);
            live.add(ship.group);
          }
          // It banks into a turn.
          ship.bank += (Math.max(-1, Math.min(1, (t.x - ship.lastX) / 70)) - ship.bank) * 0.25;
          ship.lastX = t.x;
          ship.group.position.set(x, 0.3 + (calm ? 0 : Math.sin(frame / 14 + t.id) * 0.02), z);
          ship.group.rotation.z = -ship.bank * 0.75;
          ship.group.rotation.x = calm ? 0 : Math.sin(frame / 19 + t.id) * 0.04;
          ship.group.visible = !(t.ghost && frame % 6 < 3);
          ship.flame.scale.set(1, 1, 0.7 + (frame % 5) * 0.14);
          const core = ((t.core ?? 40) / t.r) * (1.5 + 0.25 * Math.sin(frame / 5));
          ship.core.scale.setScalar(core);
          flown++;
          leaning += (t.x / (FW / K)) * 2 - 1;
          if (!calm && dt > 0 && ship.group.visible) {
            const reach = t.r * K * 1.3;
            // What it leaves behind it: fire from the tail, and in a hard turn the wet air off its wingtips.
            fx.spark(x + (Math.random() - 0.5) * 0.04, 0.3, z + reach * 1.15, (Math.random() - 0.5) * 0.008, 0, 0.05 + Math.random() * 0.03, "#ffb347", 9, 0.02, 0, 3);
            if (Math.abs(ship.bank) > 0.45) for (const side of [-1, 1]) fx.spark(x + side * reach * 0.95, 0.3 - side * ship.bank * 0.06, z + reach * 0.25, 0, 0, 0.07, "#cfe6ff", 12, 0.012, 0, 6);
          }
        } else if (t.kind === "shield") {
          // An umbrella up: a dome of light over the ship that has it.
          seen.add(t.id);
          let dome = blasts.get(t.id);
          if (!dome) {
            dome = new Mesh(new SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new MeshBasicMaterial({ color: new Color("#7fe9ff"), transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false }));
            blasts.set(t.id, dome);
            live.add(dome);
          }
          const r = t.r * K;
          dome.position.set(x, 0.05, z);
          dome.scale.set(r, r * 0.9, r);
          (dome.material as MeshBasicMaterial).opacity = 0.2 + (calm ? 0 : 0.06 * Math.sin(frame / 7));
        } else if (t.kind === "blast") {
          seen.add(t.id);
          let ring = blasts.get(t.id);
          if (!ring) {
            ring = new Mesh(new TorusGeometry(1, 0.035, 8, 64).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: new Color("#bfe9ff").multiplyScalar(bright), transparent: true, blending: AdditiveBlending, depthWrite: false }));
            blasts.set(t.id, ring);
            live.add(ring);
          }
          const r = t.r * K;
          ring.position.set(x, 0.25, z);
          ring.scale.set(r, 3, r);
          ring.rotation.y = frame * 0.4;
          (ring.material as MeshBasicMaterial).opacity = Math.max(0, 0.9 - t.r / 12000);
          // Water going round with it as it goes out.
          if (!calm && dt > 0)
            for (let i = 0; i < 8; i++) {
              const a = Math.random() * Math.PI * 2;
              fx.spark(x + Math.cos(a) * r, 0.25, z + Math.sin(a) * r, -Math.sin(a) * 0.07, 0.01, Math.cos(a) * 0.07, "#9fe3ff", 12, 0.03, 0.0005, 5);
            }
        } else if (t.kind.startsWith("drop:")) {
          seen.add(t.id);
          const kind = t.kind.slice(5);
          let drop = pickups.get(t.id);
          if (!drop) {
            drop = { group: dropModel(kind, toneOf(t.tone)), kind };
            pickups.set(t.id, drop);
            live.add(drop.group);
          }
          drop.group.position.set(x, 0.35 + (calm ? 0 : Math.sin(frame / 8 + t.id) * 0.04), z);
          const turn = drop.group.getObjectByName("turn");
          if (turn && !calm) turn.rotation.y = frame / 12 + t.id;
          if (!calm && dt > 0) {
            // Each has a little life of its own: steam off the coffee, rings off the plunger, a glint on the rest.
            drop.group.scale.setScalar(0.72 * (1 + Math.sin(frame / 6 + t.id) * 0.06));
            if (kind === "power" && Math.random() < 0.22) fx.spark(x + (Math.random() - 0.5) * 0.12, 0.6, z, (Math.random() - 0.5) * 0.004, 0.012, -0.004, "#e8eef5", 26, 0.02, -0.0001, 0);
            else if (kind === "bomb" && frame % 34 === 0) fx.ring(x, 0.12, z, 0.12, 0.016, 26, "#ffd166");
            else if ((kind === "tape" || kind === "shield") && Math.random() < 0.06) fx.spark(x + (Math.random() - 0.5) * 0.35, 0.45 + Math.random() * 0.3, z, 0, 0.002, 0, "#ffffff", 9, 0.035, 0, 0);
          }
        } else if (t.kind.startsWith("foe:")) {
          seen.add(t.id);
          const kind = t.kind.slice(4);
          let foe = foes.get(t.id);
          if (!foe || foe.kind !== kind) {
            if (foe) scrap(foe.group);
            foe = { ...foeModel(kind, toneOf(t.tone), kind === "boss" ? BOSS_ART[wanted] : undefined, place), tone: toneOf(t.tone), x, z, r: t.r * K, vx: 0, vz: 0, lean: 0, pop: 0, doom: 0, doomed: 0 };
            foes.set(t.id, foe);
            live.add(foe.group);
          }
          if (dt > 0) {
            foe.vx += ((x - foe.x) / dt - foe.vx) * 0.3;
            foe.vz += ((z - foe.z) / dt - foe.vz) * 0.3;
          }
          foe.x = x;
          foe.z = z;
          foe.r = t.r * K;
          const big = kind === "boss" || kind === "carrier";
          // Each rides the air a little differently, and jumps when it is hit.
          foe.pop *= 0.8;
          foe.lean += (Math.max(-1, Math.min(1, foe.vx * 28)) - foe.lean) * 0.2;
          foe.group.position.set(x, (big ? 0.1 : 0.25) + (calm ? 0 : Math.sin(frame / 17 + t.id * 2.3) * 0.045), z);
          // (The ones made of light are drawn a little over their size: a thin bright shape reads smaller than it is.)
          foe.group.scale.setScalar(t.r * K * (kind === "boss" ? 1 : kind === "carrier" ? 0.95 : kind === "seeker" || kind === "weaver" || kind === "shard" ? 1.35 : 1.05) * (1 + foe.pop * 0.14));
          // A gull points where it dives; the rest face down the screen.
          foe.group.rotation.y = (kind === "dart" || kind === "seeker") && t.angle !== undefined ? Math.PI / 2 - (t.angle / 18000) * Math.PI : 0;
          const reach = kind === "well" ? foe.group.getObjectByName("reach") : undefined;
          if (reach) {
            // How far it pulls, shown while it is pulling, with light being drawn in from the edge of it.
            reach.visible = t.range !== undefined;
            if (t.range !== undefined) {
              reach.scale.setScalar(t.range / (t.r * 1.05 * (1 + foe.pop * 0.14)));
              if (!calm && dt > 0)
                for (let i = 0; i < 2; i++) {
                  const a = Math.random() * Math.PI * 2;
                  const far = t.range * K * (0.5 + Math.random() * 0.5);
                  fx.spark(x + Math.cos(a) * far, 0.2, z + Math.sin(a) * far, -Math.cos(a) * far * 0.045, 0, -Math.sin(a) * far * 0.045, foe.tone, 20, 0.02, 0, 6);
                }
            }
          }
          if (!calm) {
            const rate = kind === "boss" ? 0.5 + (1 - (t.health ?? 1000) / 1000) * 0.5 : kind === "spinner" ? 0.07 : kind === "weaver" ? 0.07 : kind === "splitter" ? 0.045 : kind === "well" ? 0.11 : kind === "shard" ? 0.16 : 0.9;
            for (const s of foe.spin) {
              s.rotation.y = s.userData.slow ? frame * (s.userData.slow as number) * (1 + (1 - (t.health ?? 1000) / 1000) * 3) : (s.userData.back ? -1.6 : 1) * frame * rate + t.id;
              if (s.userData.tumble) s.rotation.x = frame * rate * 0.7 + t.id;
            }
            const beat = Math.sin(frame / (kind === "dart" ? 3 : 2.2) + t.id);
            for (const w of foe.flap) w.rotation.z = (w.userData.side as number) * beat * (kind === "dart" ? 0.25 : 0.7);
            // It banks the way it is going, and rocks when it is hit.
            foe.group.rotation.z = (kind === "gunship" || kind === "carrier" ? Math.sin(frame / 22 + t.id) * 0.08 : 0) - (kind === "boss" || kind === "dart" || kind === "seeker" || kind === "well" ? 0 : foe.lean * 0.5) + foe.pop * 0.22 * Math.sin(frame * 1.9);
            foe.group.rotation.x = kind === "boss" ? Math.sin(frame / 31) * 0.1 + foe.pop * 0.1 : 0;
            const card = foe.group.userData.card as Mesh | undefined;
            if (card && kind === "boss") {
              // A painted boss: it hovers, flashes when it is hit, strikes the pose the game says, and is angrier at each third.
              const health = t.health ?? 1000;
              const anger = health < 334 ? 2 : health < 667 ? 1 : 0;
              const art = BOSS_ART[wanted];
              if (anger > (foe.group.userData.anger ?? 0)) {
                fx.wave(x, 0.25, z, foe.r * 3.2, 1.6, 30);
                fx.shower(x, 0.4, z, 34, anger > 1 ? "#ff3355" : "#ffb347", 0.2, 26, 0.022, 0.001, 7);
                foe.pop = 1;
              }
              foe.group.userData.anger = anger;
              if (bossPose.left > 0) bossPose.left -= dt;
              const shown = art ? bossPicture(art, bossPose.left > 0 ? bossPose.name : null, health) : "rest";
              const cards = foe.group.userData.cards as Record<string, Mesh>;
              const posing = shown === "a" || shown === "b";
              const lift = 0.3 + Math.sin(frame / (18 - anger * 4) + t.id) * 0.06;
              const hot = 1 + foe.pop * 1.3;
              // Badly hurt, it twitches.
              const twitch = anger === 2 && Math.floor(frame / 5) % 3 === 0 ? 0.035 : 0;
              for (const name in cards) {
                const one = cards[name]!;
                one.visible = name === shown;
                one.position.set((Math.random() - 0.5) * twitch, lift, (Math.random() - 0.5) * twitch);
                one.scale.setScalar(1 + Math.sin(frame / 23) * 0.02 + (posing ? 0.04 : 0));
                (one.material as MeshBasicMaterial).color.setRGB(hot, hot * (1 - anger * 0.08), hot * (1 - anger * 0.13));
              }
              const tape = foe.group.userData.tape as Mesh[] | undefined;
              if (tape) tape.forEach((loop, i) => (loop.rotation.z = (frame / 26) * (anger === 2 ? 2 : 1) + (i * Math.PI * 2) / 3));
            } else if (card && kind === "canister") {
              // It tumbles as it falls, and its warning blinks.
              card.rotation.y = frame / 14 + t.id;
              (card.material as MeshBasicMaterial).color.setScalar(1 + Math.max(0, Math.sin(frame / 4 + t.id)) * 0.5);
            } else if (card && kind === "commuter") {
              // It faces the way it is going (the picture is of one heading up and to the right), and rocks.
              const left = t.angle !== undefined && t.angle > 9000 && t.angle < 27000;
              card.scale.x = left ? -1 : 1;
              card.rotation.y = (foe.group.userData.level ? 0 : (left ? 1 : -1) * (Math.PI / 4)) + Math.sin(frame / 9 + t.id) * 0.12;
              card.position.y = 0.3 + Math.sin(frame / 6 + t.id) * 0.03;
            } else if (card && kind === "firewall") {
              // It crackles along its length, and spits.
              card.scale.z = 1 + Math.sin(frame * 0.9 + t.id * 1.7) * 0.14;
              (card.material as MeshBasicMaterial).color.setScalar(0.85 + Math.random() * 0.5);
              if (dt > 0 && Math.random() < 0.18) fx.spark(x + (Math.random() - 0.5) * foe.r * 2, 0.3, z, (Math.random() - 0.5) * 0.03, 0.02 + Math.random() * 0.02, (Math.random() - 0.5) * 0.05, "#ff5a6e", 16, 0.022, 0.001, 4);
            } else if (card && kind === "skimmer") {
              // It bobs, and drips.
              card.position.y = 0.3 + Math.sin(frame / 10 + t.id) * 0.06;
              if (dt > 0 && Math.random() < 0.25) fx.spark(x + (Math.random() - 0.5) * foe.r, 0.25, z + foe.r * 0.5, 0, -0.004, 0.03, "#8cff7a", 18, 0.02, 0.0006, 3);
            }
            // Something badly hurt smokes, and then burns.
            const health = t.health ?? 1000;
            if (dt > 0 && health < 500 && frame % (health < 250 ? 3 : 6) === 0) {
              const a = Math.random() * Math.PI * 2;
              const far = Math.random() * foe.r * 0.7;
              const sx = x + Math.cos(a) * far;
              const sz = z + Math.sin(a) * far;
              fx.puff(sx, 0.4, sz, "smoke", "#3d3a37", 0.16 + foe.r * 0.25, 34, 0, 0.012, 0.02, 0.006);
              if (health < 250) fx.puff(sx, 0.38, sz, "fire", "#ffb347", 0.12 + foe.r * 0.14, 14, 0, 0.012, 0.012, 0.002);
            }
          }
        }
      }
      droppings.count = halos.count = bullets;
      jets.count = shots;
      for (const m of [droppings, halos, jets]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      lean += ((flown && !calm ? leaning / flown : 0) - lean) * 0.05;
      for (const [id, f] of foes) {
        if (f.doom && ++f.doomed > 12) f.doom = 0;
        if (seen.has(id)) continue;
        // Shot down, it falls; flown off the field, it is only gone.
        if (f.doom) fall(f, id);
        else scrap(f.group);
        foes.delete(id);
      }
      for (const [id, s] of ships) if (!seen.has(id)) (scrap(s.group), ships.delete(id));
      for (const [id, p] of pickups) if (!seen.has(id)) (scrap(p.group), pickups.delete(id));
      for (const [id, b] of blasts)
        if (!seen.has(id)) {
          (b.material as Material).dispose();
          scrap(b);
          blasts.delete(id);
        }

      // What has been shot down, on its way to the town.
      for (let step = 0; step < dt; step++)
        wrecks = wrecks.filter((w) => {
          w.age++;
          if (w.fuse > 0) {
            // The fan, coming apart where it is: a bang somewhere on it every few ticks, and it shakes.
            w.fuse--;
            w.group.position.set(w.x + (Math.random() - 0.5) * 0.08, w.y, w.z + (Math.random() - 0.5) * 0.08);
            w.group.rotation.z += (Math.random() - 0.5) * 0.12;
            if (w.fuse % 7 === 0) {
              const a = Math.random() * Math.PI * 2;
              const far = Math.random() * w.r * 0.9;
              fx.blast(w.x + Math.cos(a) * far, 0.3, w.z + Math.sin(a) * far, 1.5 + Math.random() * 1.0, 3);
              fx.shower(w.x + Math.cos(a) * far, 0.3, w.z + Math.sin(a) * far, 26, "#ffd27a", 0.14, 28, 0.03, 0.002, 7);
              debris("boss", "#9aa3b2", w.x + Math.cos(a) * far, w.z + Math.sin(a) * far, 0.12);
              shaking = Math.max(shaking, 0.08);
              punch = Math.max(punch, 0.12);
            }
            if (w.fuse === 0) {
              // And then all of it at once.
              fx.blast(w.x, 0.3, w.z, 3.8, 10);
              fx.shower(w.x, 0.3, w.z, 240, "#ffd166", 0.24, 70, 0.045, 0.002, 9);
              fx.shower(w.x, 0.3, w.z, 120, "#ffffff", 0.32, 40, 0.03, 0.001, 12);
              debris("boss", "#ff3355", w.x, w.z, 1);
              fx.wave(w.x, 0.25, w.z, 9, 1.8, 50);
              fx.glow(w.x, 1, w.z, "#ffd9a0", 110, 40, 14);
              shaking = 0.22;
              punch = 0.6;
              roll = -roll || 0.04;
              w.vy = 0.05;
              w.spin *= 2.2;
            }
            return true;
          }
          w.vy -= 0.0042;
          w.x += w.vx;
          w.y += w.vy;
          w.z += w.vz;
          w.vx *= 0.985;
          w.group.position.set(w.x, w.y, w.z);
          w.group.rotateOnAxis(w.axis, w.spin);
          if (w.burns && w.age % 2 === 0) fx.puff(w.x, w.y, w.z, "fire", "#ffb347", 0.1 + w.r * 0.35, 12, 0, 0.01, -0.01, 0.004);
          if (w.age % (w.burns ? 3 : 5) === 0) fx.puff(w.x, w.y + 0.05, w.z, "smoke", w.burns ? "#3d3a37" : "#8791a6", 0.1 + w.r * (w.burns ? 0.4 : 0.2), w.burns ? 40 : 22, 0, 0.006, 0, 0.007);
          if (w.y > DEEP + 0.6 && w.age < 260) return true;
          // It comes down on somebody's roof.
          if (w.burns) {
            fx.puff(w.x, DEEP + 0.8, w.z, "flash", "#ffd9a0", 1.2 + w.r * 2, 9, 0, 0, 0.03, 0.1);
            fx.glow(w.x, DEEP + 1.5, w.z, "#ffb46a", 50 + w.r * 60, 22, 9);
            fx.shower(w.x, DEEP + 0.6, w.z, 18, "#ffb347", 0.1, 26, 0.05, 0.003, 5);
          }
          scrap(w.group);
          return false;
        });
    },
  };
}

// ====================================================================================================
// Chip Stack
// ====================================================================================================
// A card table with the one big chip on it that everything comes from. What has been earned stands
// round it in stacks: the more in the bank, the more of them and the higher. The golden chip stands
// on its edge and spins.

/** A chip's edge: its own colour with white insets, the way a casino chip is striped. */
function chipEdge(colour: string): CanvasTexture {
  return canvasTexture(256, 16, (g) => {
    g.fillStyle = colour;
    g.fillRect(0, 0, 256, 16);
    g.fillStyle = "#fbf6ec";
    for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 4, 0, 12, 16);
  });
}
/** A chip's face: a ring of insets, an inner ring, and a spade. */
function chipFace(colour: string): CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    g.fillStyle = colour;
    g.beginPath();
    g.arc(128, 128, 128, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#fbf6ec";
    g.lineWidth = 22;
    g.setLineDash([36, 54]);
    g.beginPath();
    g.arc(128, 128, 114, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 5;
    g.beginPath();
    g.arc(128, 128, 84, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "#fbf6ec";
    g.font = "700 96px Georgia, 'Times New Roman', serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("\u2660\uFE0E", 128, 134);
  });
}

function chipstackWorld(scene: Scene, fx: Effects, FW: number, FH: number): World {
  scene.background = new Color("#143628");
  scene.add(new HemisphereLight(0xfff6e0, 0x1c3a2b, 1.5));
  const lamp = new DirectionalLight(0xfff0d0, 2.2);
  lamp.position.set(FW / 2 - 2, 8, FH / 2 + 4);
  lamp.target.position.set(FW / 2, 0, FH / 2);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0006;
  const cam = lamp.shadow.camera;
  cam.left = cam.bottom = -5;
  cam.right = cam.top = 5;
  cam.near = 1;
  cam.far = 30;
  scene.add(lamp, lamp.target);
  // The felt, darker towards its edges.
  const felt = canvasTexture(256, 256, (g, n) => {
    const fade = g.createRadialGradient(128, 128, 20, 128, 128, 180);
    fade.addColorStop(0, "#2f7355");
    fade.addColorStop(1, "#143628");
    g.fillStyle = fade;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) {
      g.globalAlpha = 0.06;
      g.fillStyle = n() < 0.5 ? "#000000" : "#ffffff";
      g.fillRect(n() * 256, n() * 256, 1, 1);
    }
  });
  const table = new Mesh(new PlaneGeometry(FW * 3, FH * 3.4).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: felt, roughness: 1 }));
  table.receiveShadow = true;
  put(scene, table, FW / 2, 0, FH / 2);

  const faces = new Map<string, MeshStandardMaterial[]>();
  /** The three sides of a chip in a colour: its edge, and its two faces. */
  const skin = (colour: string) => {
    let m = faces.get(colour);
    if (!m) {
      const edge = new MeshStandardMaterial({ map: chipEdge(colour), roughness: 0.5 });
      const face = new MeshStandardMaterial({ map: chipFace(colour), roughness: 0.45 });
      faces.set(colour, (m = [edge, face, face]));
    }
    return m;
  };
  const big = new Mesh(new CylinderGeometry(1, 1, 0.22, 48), skin(toneOf("red")));
  big.castShadow = true;
  scene.add(big);
  const heat = new Mesh(new CircleGeometry(1.5, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#ff5a6e", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
  scene.add(heat);
  const golden = new Group();
  const coin = new Mesh(new CylinderGeometry(1, 1, 0.2, 36).rotateX(Math.PI / 2), skin("#f2c230"));
  coin.castShadow = true;
  const timer = new Mesh(new RingGeometry(1.25, 1.4, 48), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false }));
  golden.add(coin, timer);
  golden.visible = false;
  scene.add(golden);

  // The winnings: stacks of small chips round the big one.
  const SPOTS: [number, number][] = [];
  const n = rng(2024);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + n() * 0.2;
    const far = 1.75 + (i % 3) * 0.48 + n() * 0.12;
    SPOTS.push([FW / 2 + Math.cos(a) * far * 1.45, FH / 2 + Math.sin(a) * far * 0.8]);
  }
  const TALL = 14;
  const stacks = new InstancedMesh(new CylinderGeometry(0.2, 0.2, 0.05, 20), new MeshStandardMaterial({ color: "#ffffff", roughness: 0.5 }), SPOTS.length * TALL);
  stacks.castShadow = true;
  stacks.count = 0;
  stacks.instanceMatrix.setUsage(DynamicDrawUsage);
  scene.add(stacks);
  const COLOURS = ["#c8372d", "#2f6fd0", "#3f9a55", "#1d1a16", "#8a5bd6", "#f2c230"].map((c) => new Color(c));
  const cream = new Color("#fbf6ec");
  let stacked = -1;
  const m4 = new Matrix4();
  const q = new Quaternion();
  const at = new Vector3();
  const one = new Vector3(1, 1, 1);
  function restack(bank: number) {
    // A chip more for every doubling and a half, near enough: it never stops growing, but slowly.
    const chips = Math.min(SPOTS.length * TALL, Math.floor(Math.log2(Math.max(1, bank)) * 5));
    if (chips === stacked) return;
    stacked = chips;
    let k = 0;
    for (let level = 0; level < TALL && k < chips; level++)
      for (let spot = 0; spot < SPOTS.length && k < chips; spot++) {
        const [x, z] = SPOTS[spot]!;
        q.setFromAxisAngle(UP, spot * 1.3 + level * 0.4);
        m4.compose(at.set(x + Math.sin(level * 2.1 + spot) * 0.012, 0.025 + level * 0.05, z + Math.cos(level * 1.7 + spot) * 0.012), q, one);
        stacks.setMatrixAt(k, m4);
        stacks.setColorAt(k, (level + spot) % 5 === 4 ? cream : COLOURS[spot % COLOURS.length]!);
        k++;
      }
    stacks.count = k;
    stacks.instanceMatrix.needsUpdate = true;
    if (stacks.instanceColor) stacks.instanceColor.needsUpdate = true;
  }

  let bump = 0;
  let shaking = 0;
  return {
    tilt: 0.78,
    headroom: 0.4,
    shake: () => shaking,
    reset() {
      bump = shaking = 0;
      stacked = -1;
    },
    hear(events) {
      shaking *= 0.86;
      bump *= 0.8;
      for (const e of events) {
        const x = e.x * K;
        const z = e.y * K;
        switch (e.kind) {
          case "tap":
            bump = 1;
            fx.burst(FW / 2, 0.3, FH / 2, 3, "#ffd166", 0.06, 22, 0.05);
            break;
          case "buy":
          case "boost":
            fx.burst(FW / 2, 0.3, FH / 2, 12, e.kind === "buy" ? "#fbf6ec" : "#ffd166", 0.07, 26, 0.05);
            break;
          case "golden":
            fx.ring(x, 0.05, z, 0.06, 0.04, 20, "#ffd166");
            break;
          case "frenzy":
          case "lucky":
            fx.burst(x, 0.4, z, 50, "#ffd166", 0.12, 44, 0.06);
            fx.ring(x, 0.05, z, 0.1, 0.08, 24, "#ffd166");
            shaking = 0.05;
            break;
          case "cashout":
            fx.burst(FW / 2, 0.4, FH / 2, 90, "#b08cff", 0.16, 60, 0.07);
            fx.burst(FW / 2, 0.4, FH / 2, 50, "#ffd166", 0.13, 60, 0.06);
            shaking = 0.08;
            break;
        }
      }
    },
    show({ view, frame, still }) {
      restack(view.market?.bank ?? 0);
      golden.visible = false;
      for (const t of view.things) {
        const r = t.r * K;
        if (t.kind === "chip") {
          const colour = toneOf(t.tone);
          big.material = skin(colour === "#ffffff" ? "#c8372d" : colour);
          // A tap squashes it for a moment.
          big.scale.set(r * (1 + bump * 0.05), 1 - bump * 0.3, r * (1 + bump * 0.05));
          big.position.set(t.x * K, 0.11 * (1 - bump * 0.3), t.y * K);
          big.rotation.y = still ? 0 : frame * 0.004;
          heat.position.set(t.x * K, 0.012, t.y * K);
          heat.scale.setScalar(r);
          (heat.material as MeshBasicMaterial).opacity = ((t.health ?? 0) / 1000) * 0.55;
        } else if (t.kind === "golden") {
          golden.visible = true;
          golden.position.set(t.x * K, r * 1.25 + (still ? 0 : Math.sin(frame / 7) * 0.05), t.y * K);
          golden.scale.setScalar(r);
          coin.rotation.y = still ? 0.5 : frame * 0.09;
          // How long it has left: the ring round it runs down.
          timer.geometry.dispose();
          timer.geometry = new RingGeometry(1.25, 1.4, 48, 1, Math.PI / 2, -Math.PI * 2 * ((t.health ?? 1000) / 1000));
        }
      }
    },
  };
}

// ====================================================================================================
// The scene
// ====================================================================================================
export function build(canvas: HTMLCanvasElement, game: ArcadeGameId, field: { width: number; height: number }): Arcade3d | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
  } catch {
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  const FW = field.width * K;
  const FH = field.height * K;
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, FW / FH, 0.5, 120);
  // Shitstorm's picture is finished the way Over the Hill's is (finish3d.ts), so its fire is brighter than white and glows.
  let finish: Finish3d | null = null;
  if (game === "skyfire") {
    try {
      finish = finish3d(renderer);
    } catch {
      finish = null;
    }
  }
  const fx = game === "skyfire" ? effects(scene, { sparks: 2600, hot: finish ? 2.4 : 1, lights: 4, chunks: 520, waves: !!finish, floor: false }) : effects(scene);
  let world: World;
  if (game === "bulwark") {
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    world = bulwarkWorld(scene, fx, FW, FH);
  } else if (game === "skyfire") world = skyfireWorld(scene, fx, FW, FH, !!finish);
  else if (game === "chipstack") {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    world = chipstackWorld(scene, fx, FW, FH);
  }
  else {
    renderer.dispose();
    return null;
  }

  let lost = false;
  let proved = false;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    lost = true;
  });
  canvas.addEventListener("webglcontextrestored", () => (lost = false));
  /** True when the picture that was just drawn has some light in it. A frame of black is a driver that didn't present. */
  function drew(): boolean {
    try {
      const gl = renderer.getContext();
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      if (w < 2 || h < 2) return true;
      const px = new Uint8Array(4);
      for (const x of [w >> 2, w >> 1, (w * 3) >> 2]) {
        for (const y of [h >> 2, h >> 1, (h * 3) >> 2]) {
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const red = px[0] ?? 0;
          const green = px[1] ?? 0;
          const blue = px[2] ?? 0;
          if (red > 16 || green > 16 || blue > 16) return true;
        }
      }
      return false;
    } catch {
      return true;
    }
  }

  /** Where the camera stands when the whole field is squarely in the picture, and where it stands just now (a world may lean it). */
  const home = new Vector3();
  const stand = new Vector3();
  const face = new Quaternion();
  const aim = new Vector3();
  const v = new Vector3();
  let fitted = "";
  /** Stand the camera back until the whole field (and a little over its far edge) is in the picture. */
  function fit(aspect: number) {
    camera.aspect = aspect;
    const away = new Vector3(0, Math.cos(world.tilt), Math.sin(world.tilt));
    let far = FH * 2;
    let cz = FH / 2;
    const corners: [number, number, number][] = [[0, 0, 0], [FW, 0, 0], [0, 0, FH], [FW, 0, FH], [0, world.headroom, 0], [FW, world.headroom, 0], [0, 0.25, FH], [FW, 0.25, FH]];
    for (let i = 0; i < 30; i++) {
      aim.set(FW / 2, 0, cz);
      camera.position.copy(aim).addScaledVector(away, far);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      let wide = 0;
      let top = -Infinity;
      let bottom = Infinity;
      for (const c of corners) {
        v.set(...c).project(camera);
        wide = Math.max(wide, Math.abs(v.x));
        top = Math.max(top, v.y);
        bottom = Math.min(bottom, v.y);
      }
      far *= Math.max(wide, (top - bottom) / 2) / 0.985;
      // Level it up: as much room over the far edge as under the near one.
      cz -= (((top + bottom) / 2) * far * Math.tan((camera.fov * Math.PI) / 360)) / Math.cos(world.tilt) * 0.6;
    }
    home.copy(camera.position);
    stand.copy(home);
    face.copy(camera.quaternion);
  }

  let size = "";
  // A machine that can't keep up is asked for less: first fewer pixels, then the picture as it is
  // drawn, unfinished. `?lush` in the address keeps all of it whatever the pace, for looking at it.
  let thrift = 0;
  const lush = /[?&]lush\b/.test(location.search);
  let lastAt = 0;
  let counted = 0;
  let late = 0;
  const api: Arcade3d = {
    memory: () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, lost }),
    render(frame) {
      if (lost) return false;
      const { width, height, dpr } = frame;
      if (!width || !height) return false;
      if (finish && !lush && thrift < 2) {
        const now = performance.now();
        const gap = now - lastAt;
        lastAt = now;
        // A frame that took longer than 26ms is late; a gap of more than a tenth of a second is the page having been away.
        if (gap < 120) {
          counted++;
          if (gap > 26) late++;
          if (counted >= 150) {
            if (late > 90) thrift++;
            counted = late = 0;
          }
        }
      }
      const next = `${width}|${height}|${dpr}|${thrift}`;
      if (next !== size) {
        size = next;
        renderer.setPixelRatio(thrift ? Math.max(1, dpr * 0.7) : dpr);
        renderer.setSize(width, height, false);
      }
      const aspect = width / height;
      if (fitted !== aspect.toFixed(4)) {
        fitted = aspect.toFixed(4);
        fit(aspect);
      }
      try {
        world.show(frame);
        fx.show();
        const sway = frame.still ? 0 : lookMotion();
        const shake = sway === 0 ? 0 : world.shake() * sway;
        camera.position.copy(home);
        camera.lookAt(aim);
        if (sway > 0) world.pose?.(camera, aim, frame);
        stand.copy(camera.position);
        face.copy(camera.quaternion);
        if (shake > 0.002) camera.position.add(v.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
        camera.updateMatrixWorld();
        if (finish && thrift < 2) finish.render(scene, camera, fx.waves, world.flash?.() ?? NO_FLASH, sway === 0);
        else renderer.render(scene, camera);
        if (!proved) {
          proved = true;
          if (!drew()) {
            lost = true;
            return false;
          }
        }
        return true;
      } catch {
        lost = true;
        return false;
      }
    },
    hear(events) {
      world.hear(events);
    },
    settle() {
      fx.settle();
    },
    reset() {
      world.reset();
      fx.clear();
    },
    pick(u, w) {
      // The ray through that point of the picture, met with the ground.
      camera.position.copy(stand);
      camera.quaternion.copy(face);
      camera.updateMatrixWorld();
      v.set(u * 2 - 1, 1 - w * 2, 0.5).unproject(camera).sub(stand).normalize();
      if (v.y > -1e-4) return null;
      const t = -stand.y / v.y;
      return [(stand.x + v.x * t) / K, (stand.z + v.z * t) / K];
    },
    project(x, y, lift = 0) {
      const at = camera.position.clone();
      camera.position.copy(stand);
      camera.quaternion.copy(face);
      camera.updateMatrixWorld();
      v.set(x * K, lift * K, y * K).project(camera);
      camera.position.copy(at);
      return [((v.x + 1) / 2) * field.width, ((1 - v.y) / 2) * field.height];
    },
    dispose() {
      world.reset();
      fx.release();
      finish?.dispose();
      renderer.dispose();
    },
  };
  return api;
}
