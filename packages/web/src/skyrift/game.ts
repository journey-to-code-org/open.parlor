// Skyrift's rules and its picture together: the ship and how it flies, everything that shoots at
// it, what its guns hit, and the scene that shows it all. One Game is one mission, flown once.
//
// The rules are stepped sixty times a second by the page (Skyrift.tsx); the picture is drawn as
// often as the screen asks. Distances are in metres, more or less; the ship is about 14 long.
//
// Flown together (net.ts), each device flies its own ship and says where it is. In a mission the
// host runs the raiders, rocks and pickups and says what happened to them; the others show them
// where the host says and tell the host what their guns hit. Damage to a ship is always decided by
// the device flying it. In a dogfight there are no raiders: a pilot's guns decide what they hit.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  EquirectangularReflectionMapping,
  Euler,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Quaternion,
  RepeatWrapping,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { finish3d, type Finish3d, type Wave3d } from "../arcade/finish3d";
import { Bolts, Debris, Fx, Ribbon } from "./fx";
import { asteroidShapes, dreadnought, gate, LIVERIES, makeKit, objective, playerShip, raider, sam, tank, turret, type Kit, type ShipModel } from "./models";
import type { FlightMode } from "./net";
import { r1, r3 } from "./net";
import { rng } from "./noise";
import { buildProps, type Props } from "./props";
import { buildGround, type Ground } from "./terrain";
import { canyonAt, exitOf, groundHeight, groundNormal, LAVA_LEVEL, objectiveSpots, startOf, volcanoTops, type Mission } from "./world";

export const DT = 1 / 60;

/** What the pilot is asking for this step. Sticks are -1 to 1. */
export interface Input {
  /** Up is +1: the nose rises (unless the pilot inverted it). */
  pitch: number;
  /** Right is +1. */
  turn: number;
  /** Roll right is +1. */
  roll: number;
  fire: boolean;
  missile: boolean;
  boost: boolean;
  brake: boolean;
}
export const NO_INPUT: Input = { pitch: 0, turn: 0, roll: 0, fire: false, missile: false, boost: false, brake: false };

/** Something worth hearing: the page's sound plays these. */
export type Sound =
  | { type: "laser" } | { type: "missile" } | { type: "lock" } | { type: "locked" }
  | { type: "boom"; size: number; far: number } | { type: "hit" } | { type: "hurt"; much: number }
  | { type: "scrape" } | { type: "pickup" } | { type: "warn" } | { type: "foeShot"; far: number }
  | { type: "objective" } | { type: "gate" } | { type: "win" } | { type: "dead" } | { type: "overheat" };

type FoeKind = "fighter" | "turret" | "tank" | "sam" | "objective" | "core";
interface Foe {
  id: number;
  kind: FoeKind;
  pos: Vector3;
  quat: Quaternion;
  speed: number;
  hp: number;
  max: number;
  radius: number;
  mesh: Object3D;
  /** The part that turns to aim (a turret's head, a tank's top). */
  aim: Object3D | null;
  cool: number;
  /** A fighter's plan: where it is heading, and until when. */
  plan: Vector3;
  planFor: number;
  /** A tank's place along the canyon, and which way it drives. */
  along: number;
  dir: number;
  home: Vector3;
  alive: boolean;
  /** Shown as hit for a moment. */
  flash: number;
  burst: number;
  /** Where the host last said it was (a guest's copy), and when that was heard. */
  netPos: Vector3 | null;
  netQuat: Quaternion;
  netAt: number;
}
interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; mine: boolean; /** Another pilot's: shown, decided by their own device. */ seen?: "ally" | "rival" }
interface Rocket {
  pos: Vector3; vel: Vector3; life: number; mesh: Mesh; hp: number; smoke: number;
  /** Mine (it can hurt), a raider's (it can hurt me), or only shown (another pilot's). */
  owner: "mine" | "foe" | "seen";
  foe: Foe | null;
  /** The pilot it is going for, if any. */
  pilot: number | null;
}
interface Rock { pos: Vector3; vel: Vector3; axis: Vector3; spin: number; angle: number; r: number; hp: number; shape: number; alive: boolean }
type PickKind = "shield" | "missiles" | "spread" | "repair";
interface Pick { id: number; pos: Vector3; kind: PickKind; mesh: Mesh; life: number }

/** Another pilot, as their device last said. */
export interface Wing {
  id: number;
  name: string;
  slot: number;
  model: ShipModel;
  pos: Vector3;
  quat: Quaternion;
  netPos: Vector3;
  netQuat: Quaternion;
  netAt: number;
  speed: number;
  firing: boolean;
  boost: boolean;
  dead: boolean;
  home: boolean;
  hull: number;
  shield: number;
  gunCool: number;
  gunSide: number;
  trails: Ribbon[];
  heard: boolean;
}

export interface Score {
  points: number;
  kills: number;
  time: number;
  hull: number;
  accuracy: number;
  deaths: number;
}

export interface Art {
  sky: Texture | null;
  rock: Texture | null;
  hull: Texture | null;
  fire?: Texture | null;
  smoke?: Texture | null;
  clouds?: Texture | null;
  sun?: Texture | null;
}

/** How a game is flown with others. */
export interface NetSetup {
  role: "host" | "guest";
  mode: FlightMode;
  me: number;
  /** Everyone at the flight now, with names, me included. */
  pilots: Map<number, string>;
  /** How many pilots the flight started with: the raiders are set out for that many, the same on every device. */
  crew: number;
}

export type State = "flying" | "won" | "dead";

const UP = new Vector3(0, 1, 0);
const tmp = new Vector3(), tmp2 = new Vector3(), tmp3 = new Vector3();
const tq = new Quaternion();
/** Kills to win a dogfight. */
export const DOGFIGHT_TO = 10;

/** How a quality setting draws: ground detail, picture size, glow, shadows, how much scenery. */
export const QUALITY = {
  low: { ground: 160, scale: 0.6, glow: false, shadows: 0, props: 0.35 },
  medium: { ground: 240, scale: 0.85, glow: true, shadows: 1024, props: 0.7 },
  high: { ground: 320, scale: 1, glow: true, shadows: 2048, props: 1 },
} as const;
export type Quality = keyof typeof QUALITY;

/** Where the guns of a ship are, in its own space. */
const GUNS: [number, number, number][] = [[-6.8, -0.1, -0.5], [6.8, -0.1, -0.5]];

export class Game {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 1, 14000);
  private renderer: WebGLRenderer;
  private finish: Finish3d | null = null;
  private kit: Kit;
  private ground: Ground | null = null;
  private props: Props | null = null;
  private fx: Fx;
  private debris: Debris;
  private myBolts = new Bolts(0x6af0ff, 4, 500, 0.45, 9);
  private theirBolts = new Bolts(0xff6a2a, 4, 500, 0.8, 7);
  private ship: ShipModel;
  private trails: Ribbon[];
  private shadow: Mesh;
  private sun: DirectionalLight;
  private sunDir: Vector3;
  private sunSprite: Sprite | null = null;
  private shadows: boolean;
  private flashes: PointLight[] = [];
  private rocksMesh: InstancedMesh[] = [];
  private exitGate: Group | null = null;
  private boss: ReturnType<typeof dreadnought> | null = null;
  private dust: LineSegments;
  private dustAt: Float32Array;
  private waves: Wave3d[] = [];
  private flash: [number, number, number, number] = [1, 0.3, 0.2, 0];
  private volcanoes: { x: number; y: number; z: number }[] = [];

  // The ship.
  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  speed = 150;
  shield = 100;
  hull = 100;
  fuel = 100;
  heat = 0;
  overheated = false;
  missiles = 12;
  spread = 0;
  private sinceHit = 99;
  private gunSide = 0;
  private gunCool = 0;
  private missileCool = 0;
  private scrapeCool = 0;
  private roll = 0;
  private pitched = 0;
  private shake = 0;
  private firing = false;
  private boosting = false;
  lockOn: { kind: "foe"; foe: Foe } | { kind: "wing"; wing: Wing } | null = null;
  lockTime = 0;
  private lockBeep = 0;
  /** Seconds since a missile was last seen coming at the ship (for the warning). */
  incoming = 99;
  outside = 0;
  burning = 0;
  /** How near the ground is under the ship, for the warning. */
  low = false;

  readonly foes: Foe[] = [];
  private shots: Shot[] = [];
  private rockets: Rocket[] = [];
  readonly rocks: Rock[] = [];
  private picks: Pick[] = [];
  private nextPick = 1;
  private wavesLeft: number;
  private waveCool = 28;
  objectivesLeft: number;
  gateOpen = false;
  coreOpen = false;
  private sealOpen = 0;
  state: State = "flying";
  private endIn = -1;
  readonly sounds: Sound[] = [];
  readonly messages: { text: string; until: number }[] = [];
  readonly score: Score = { points: 0, kills: 0, time: 0, hull: 100, accuracy: 0, deaths: 0 };
  private fired = 0;
  private landed = 0;
  time = 0;
  cockpit = false;
  invert = false;
  private random: () => number;
  private still = false;

  // Flying together.
  readonly role: "solo" | "host" | "guest";
  readonly mode: "mission" | FlightMode;
  readonly me: number;
  readonly wings = new Map<number, Wing>();
  /** What has happened that the others need to hear, until the page sends it. */
  private out: unknown[][] = [];
  /** Kills and losses, by pilot (dogfight standings, and who did what in a mission). */
  readonly tally = new Map<number, { kills: number; deaths: number }>();
  /** Through the gate: waiting for the others. */
  home = false;
  respawnIn = -1;
  private lastHitBy = -1;
  /** Who won a dogfight, once it's over. */
  winner: number | null = null;
  private crew = 1;
  /** Raiders numbered from here on came later (waves), not from the seed. */
  private firstSpawn = 0;
  private turn = 0;

  constructor(canvas: HTMLCanvasElement, readonly mission: Mission, art: Art, quality: Quality, net?: NetSetup) {
    this.role = net?.role ?? "solo";
    this.mode = net ? net.mode : "mission";
    this.me = net?.me ?? 0;
    this.random = rng(mission.seed * 101 + 5);
    const q = QUALITY[quality];
    this.renderer = new WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.shadows = q.shadows > 0 && mission.biome !== "space";
    if (this.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFShadowMap;
    }
    if (q.glow) this.finish = finish3d(this.renderer);
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const m = mission;
    for (const t of [art.hull, art.rock]) if (t) { t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; }
    for (const t of [art.fire, art.smoke, art.sun]) if (t) t.colorSpace = SRGBColorSpace;
    this.kit = makeKit(art.hull, art.rock);

    // The sky, and the light it gives.
    if (art.sky) {
      art.sky.mapping = EquirectangularReflectionMapping;
      art.sky.colorSpace = SRGBColorSpace;
      this.scene.background = art.sky;
      const pm = new PMREMGenerator(this.renderer);
      this.scene.environment = pm.fromEquirectangular(art.sky).texture;
      pm.dispose();
      this.scene.backgroundIntensity = m.biome === "space" ? 1 : 0.9;
    } else this.scene.background = new Color(m.fog?.colour ?? 0x070512);
    if (m.fog) this.scene.fog = new Fog(m.fog.colour, m.fog.near, m.fog.far);
    this.sunDir = new Vector3(...m.sun.at).normalize();
    this.sun = new DirectionalLight(m.sun.colour, m.sun.power);
    this.sun.position.copy(this.sunDir).multiplyScalar(1000);
    if (this.shadows) {
      // Shadows near the ship: a box of light that rides along with it.
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(q.shadows, q.shadows);
      const box = this.sun.shadow.camera;
      box.left = box.bottom = -380;
      box.right = box.top = 380;
      box.near = 50;
      box.far = 3500;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 1.5;
    }
    this.scene.add(this.sun, this.sun.target, new HemisphereLight(m.ambient.sky, m.ambient.ground, m.ambient.power), new AmbientLight(0xffffff, 0.08));
    // The sun itself, painted (fx-sun.jpg), far off where the light comes from.
    if (art.sun) {
      this.sunSprite = new Sprite(new SpriteMaterial({ map: art.sun, color: new Color(m.sun.colour).multiplyScalar(m.biome === "space" ? 2.2 : 1.6), blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, transparent: true }));
      this.sunSprite.scale.setScalar(m.biome === "space" ? 2600 : 2000);
      this.sunSprite.renderOrder = -1;
      this.scene.add(this.sunSprite);
    }
    // Two lights for the biggest blasts, moved to wherever one goes off.
    if (q.glow) for (let i = 0; i < 2; i++) { const l = new PointLight(0xff9a4a, 0, 600, 1.6); this.flashes.push(l); this.scene.add(l); }

    if (m.biome !== "space") {
      this.ground = buildGround(m, art.rock, q.ground);
      this.ground.mesh.receiveShadow = this.shadows;
      this.scene.add(this.ground.mesh, ...this.ground.extras);
      this.props = buildProps(m, art.rock, art.clouds ?? null, this.shadows, q.props);
      this.scene.add(this.props.group);
    }
    if (m.biome === "lava") this.volcanoes = volcanoTops();

    this.fx = new Fx(this.scene, art.fire ?? null, art.smoke ?? null);
    this.debris = new Debris(this.kit.foeDark);
    this.scene.add(this.myBolts.mesh, this.theirBolts.mesh, this.debris.mesh);

    this.ship = playerShip(this.kit, LIVERIES[net ? this.slotOf(this.me, net.pilots) : 0]);
    this.castShadows(this.ship.group);
    this.scene.add(this.ship.group);
    this.trails = this.ship.tips.map(() => new Ribbon(48, new Color(m.biome === "space" ? 0x7ad8ff : 0xffffff), m.biome === "space"));
    for (const t of this.trails) this.scene.add(t.mesh);
    this.shadow = new Mesh(new CircleGeometry(9, 20), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.visible = m.biome !== "space" && !this.shadows;
    this.scene.add(this.shadow);

    // Specks that rush past as streaks, so speed is felt even with nothing near.
    const dustGeo = new BufferGeometry();
    this.dustAt = new Float32Array(400 * 3);
    for (let i = 0; i < 400; i++) for (let k = 0; k < 3; k++) this.dustAt[i * 3 + k] = (this.random() - 0.5) * 300;
    dustGeo.setAttribute("position", new BufferAttribute(new Float32Array(400 * 6), 3).setUsage(DynamicDrawUsage));
    this.dust = new LineSegments(dustGeo, new LineBasicMaterial({ color: m.biome === "space" ? 0xc8d8ff : 0xffffff, transparent: true, opacity: m.biome === "space" ? 0.55 : 0.35, depthWrite: false }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    const start = this.spawnPoint();
    this.pos.copy(start.at);
    this.quat.copy(start.quat);
    this.camera.position.copy(this.pos).add(new Vector3(0, 6, 24).applyQuaternion(this.quat));
    this.camera.quaternion.copy(this.quat);

    this.wavesLeft = m.foes.waves;
    this.objectivesLeft = this.mode === "dogfight" ? 0 : m.objective.count;
    this.crew = net?.crew ?? 1;
    if (net) for (const [id, name] of net.pilots) if (id !== this.me) this.addWing(id, name, this.slotOf(id, net.pilots));
    this.tally.set(this.me, { kills: 0, deaths: 0 });
    this.populate();
    this.firstSpawn = this.foes.length;
    if (this.mode === "dogfight") this.say(`Dogfight: first to ${DOGFIGHT_TO} kills`, 5);
    else this.say(m.boss ? "Destroy the six shield generators" : `Destroy the ${m.objective.count} ${m.objective.what}`, 5);
  }

  private castShadows(o: Object3D) {
    if (!this.shadows) return;
    o.traverse((c) => { if ((c as Mesh).isMesh && !((c as Mesh).material as MeshBasicMaterial).isMeshBasicMaterial) c.castShadow = true; });
  }

  /** A pilot's place in the flight's paint order, by who joined first. */
  private slotOf(id: number, pilots: Map<number, string>): number {
    return Math.max(0, [...pilots.keys()].sort((a, b) => a - b).indexOf(id)) % LIVERIES.length;
  }

  /** Where this ship starts, and starts again: spread out when there are others. */
  private spawnPoint(): { at: Vector3; quat: Quaternion } {
    const m = this.mission, s = startOf(m);
    const at = new Vector3(s.x, s.y, s.z);
    const dir = new Vector3(s.dx, 0, s.dz);
    if (this.mode === "dogfight") {
      // Round a circle, each pilot facing the middle, a different place each time.
      const r = rng(this.me * 977 + this.score.deaths * 131 + 1);
      const a = r() * Math.PI * 2, d = m.size * (0.35 + r() * 0.3);
      at.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      if (m.biome === "desert") { const p = canyonAt(a); at.set(p.x, 0, p.z); dir.set(p.dx, 0, p.dz); }
      else dir.set(-at.x, 0, -at.z).normalize();
      at.y = m.biome === "space" ? (r() - 0.5) * 300 : Math.min(m.ceiling - 80, groundHeight(m.biome, at.x, at.z) + (m.biome === "desert" ? 70 : 220));
    } else if (this.role !== "solo") {
      // Side by side in a loose line abreast.
      const n = this.me % 4;
      const side = new Vector3(-dir.z, 0, dir.x);
      at.addScaledVector(side, (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 26).addScaledVector(dir, -n * 18);
      if (m.biome !== "space") at.y = Math.max(at.y, groundHeight(m.biome, at.x, at.z) + 40);
    }
    return { at, quat: new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), dir.normalize()) };
  }

  // ---------- Setting up ----------

  private foe(kind: FoeKind, mesh: Object3D, pos: Vector3, hp: number, radius: number, aim: Object3D | null = null): Foe {
    mesh.position.copy(pos);
    this.castShadows(mesh);
    this.scene.add(mesh);
    const f: Foe = { id: this.foes.length, kind, pos: pos.clone(), quat: mesh.quaternion.clone(), speed: 0, hp, max: hp, radius, mesh, aim, cool: 5 + this.random() * 3, plan: pos.clone(), planFor: 0, along: 0, dir: 1, home: pos.clone(), alive: true, flash: 0, burst: 0, netPos: null, netQuat: new Quaternion(), netAt: 0 };
    this.foes.push(f);
    return f;
  }

  /** A place on the ground away from the start, for a gun or a tank. */
  private groundSpot(near?: Vector3, spread = 600): Vector3 {
    const m = this.mission, start = startOf(m);
    for (let k = 0; k < 60; k++) {
      let x: number, z: number;
      if (m.biome === "desert" && !near) {
        const p = canyonAt(this.random() * Math.PI * 2);
        x = p.x + (this.random() - 0.5) * 70;
        z = p.z + (this.random() - 0.5) * 70;
      } else if (near) {
        x = near.x + (this.random() - 0.5) * spread;
        z = near.z + (this.random() - 0.5) * spread;
      } else {
        x = (this.random() - 0.5) * m.size * 1.8;
        z = (this.random() - 0.5) * m.size * 1.8;
      }
      const y = groundHeight(m.biome, x, z);
      if (m.biome === "lava" && y < LAVA_LEVEL + 6) continue;
      if (Math.hypot(x - start.x, z - start.z) < 700) continue;
      return new Vector3(x, y, z);
    }
    return new Vector3(0, groundHeight(m.biome, 0, 0), 0);
  }

  /** The same on every device: everything is placed from the mission's seed. */
  private populate() {
    const m = this.mission, k = this.kit;
    if (this.mode !== "dogfight") {
      if (m.boss) {
        this.boss = dreadnought(k);
        this.scene.add(this.boss.group);
        for (const [x, y, z] of this.boss.mounts) this.foe("objective", objective(k, "space", true), new Vector3(x, y, z), 40, 16);
        // Guns along the hull's back and sides.
        for (let i = 0; i < 14; i++) {
          const t = turret(k);
          const side = i % 2 ? 1 : -1, z = -520 + Math.floor(i / 2) * 150;
          const f = this.foe("turret", t, new Vector3(side * 70, 45, z), 6, 8, t.children[1]!);
          f.mesh.scale.setScalar(1.3);
        }
      } else {
        for (const s of objectiveSpots(m)) this.foe("objective", objective(k, m.biome, false), new Vector3(s.x, s.y, s.z), m.biome === "space" ? 25 : 30, m.biome === "space" ? 18 : 20);
      }
      // More pilots, a few more raiders.
      const extra = Math.max(0, this.crew - 1) * 2;
      for (let i = 0; i < m.foes.fighters + extra; i++) this.spawnFighter(true);
      for (let i = 0; i < m.foes.turrets; i++) {
        const near = this.foes.filter((f) => f.kind === "objective")[i % Math.max(1, m.objective.count)];
        const t = turret(k), at = i % 2 && near ? this.groundSpot(near.pos, 260) : this.groundSpot();
        this.foe("turret", t, at, 5, 8, t.children[1]!);
      }
      for (let i = 0; i < m.foes.tanks; i++) {
        const t = tank(k), at = this.groundSpot();
        const f = this.foe("tank", t, at, 6, 8, t.children[3]!);
        f.along = Math.atan2(at.z, at.x);
        f.dir = this.random() < 0.5 ? -1 : 1;
      }
      for (let i = 0; i < m.foes.sams; i++) {
        const t = sam(k), at = this.groundSpot();
        this.foe("sam", t, at, 6, 8, t.children[1]!);
      }
    }
    // The rocks.
    if (m.asteroids) {
      const shapes = asteroidShapes();
      const per = Math.ceil((m.asteroids * 2) / shapes.length);
      for (const s of shapes) {
        const im = new InstancedMesh(s, this.kit.rock, per);
        im.count = 0;
        im.frustumCulled = false;
        this.rocksMesh.push(im);
        this.scene.add(im);
      }
      const start = startOf(m);
      for (let i = 0; i < m.asteroids; i++) {
        const a = this.random() * Math.PI * 2, d = 200 + Math.sqrt(this.random()) * m.size * 0.85;
        const pos = new Vector3(Math.cos(a) * d, (this.random() - 0.5) * (m.boss ? 1400 : 700), Math.sin(a) * d);
        const r = this.random() < 0.08 ? 40 + this.random() * 50 : 6 + Math.pow(this.random(), 2) * 30;
        const vel = new Vector3((this.random() - 0.5) * 8, (this.random() - 0.5) * 4, (this.random() - 0.5) * 8);
        const shape = Math.floor(this.random() * shapes.length), axis = new Vector3(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).normalize(), spin = (this.random() - 0.5) * 0.8, angle = this.random() * 6;
        // Kept even where it isn't wanted, so every device numbers the rocks the same.
        const away = pos.distanceTo(new Vector3(start.x, start.y, start.z)) < 260 || (m.boss && Math.abs(pos.x) < 400 && Math.abs(pos.y) < 300 && Math.abs(pos.z) < 900);
        this.rocks.push({ pos, vel, axis, spin, angle, r, hp: Math.ceil(r / 6), shape, alive: !away });
      }
    }
  }

  private addRock(pos: Vector3, vel: Vector3, r: number, slot?: number): number {
    const shape = Math.floor(Math.random() * Math.max(1, this.rocksMesh.length));
    const axis = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const rock: Rock = { pos, vel, axis, spin: (Math.random() - 0.5) * 0.8, angle: Math.random() * 6, r, hp: Math.ceil(r / 6), shape, alive: true };
    let at = slot ?? this.rocks.findIndex((x) => !x.alive);
    if (at < 0) at = this.rocks.length;
    this.rocks[at] = rock;
    return at;
  }

  private spawnFighter(atStart: boolean, at?: Vector3): Foe {
    const m = this.mission;
    const g = raider(this.kit);
    let pos: Vector3;
    if (at) pos = at.clone();
    else if (atStart) {
      const near = this.foes.filter((f) => f.kind === "objective");
      const base = near.length ? near[Math.floor(this.random() * near.length)]!.pos : new Vector3();
      pos = base.clone().add(new Vector3((this.random() - 0.5) * 600, 120 + this.random() * 200, (this.random() - 0.5) * 600));
    } else {
      // Ahead of a pilot and off to a side, so they arrive in sight.
      const pilots = this.pilots();
      const who = pilots[Math.floor(Math.random() * pilots.length)] ?? { pos: this.pos, fwd: this.forward() };
      pos = who.pos.clone().addScaledVector(who.fwd, 1300).add(new Vector3((Math.random() - 0.5) * 900, 150 + Math.random() * 200, (Math.random() - 0.5) * 900));
    }
    if (m.biome !== "space") pos.y = Math.min(m.ceiling - 40, Math.max(pos.y, groundHeight(m.biome, pos.x, pos.z) + 90));
    const f = this.foe("fighter", g, pos, 3, 7);
    // Waves arrive already hunting.
    f.speed = atStart ? 140 : 240;
    f.quat.setFromEuler(new Euler(0, this.random() * Math.PI * 2, 0));
    f.cool = 2 + this.random() * 2;
    return f;
  }

  // ---------- The other pilots ----------

  /** How many pilots the raiders were set out for. */
  get crewAtStart() {
    return this.crew;
  }

  addWing(id: number, name: string, slot?: number) {
    if (id === this.me || this.wings.has(id)) return;
    slot ??= (Math.max(0, ...[...this.wings.values()].map((w) => w.slot)) + 1) % LIVERIES.length;
    const model = playerShip(this.kit, LIVERIES[slot]!);
    this.castShadows(model.group);
    this.scene.add(model.group);
    const trails = model.tips.map(() => new Ribbon(40, new Color(this.mission.biome === "space" ? 0x7ad8ff : 0xffffff), this.mission.biome === "space"));
    for (const t of trails) this.scene.add(t.mesh);
    const start = this.spawnPoint();
    model.group.visible = false;
    this.wings.set(id, { id, name, slot, model, pos: start.at.clone(), quat: start.quat.clone(), netPos: start.at.clone(), netQuat: start.quat.clone(), netAt: this.time, speed: 0, firing: false, boost: false, dead: false, home: false, hull: 100, shield: 100, gunCool: 0, gunSide: 0, trails, heard: false });
    if (!this.tally.has(id)) this.tally.set(id, { kills: 0, deaths: 0 });
  }
  removeWing(id: number) {
    const w = this.wings.get(id);
    if (!w) return;
    this.scene.remove(w.model.group);
    for (const t of w.trails) this.scene.remove(t.mesh);
    this.wings.delete(id);
    if (this.lockOn?.kind === "wing" && this.lockOn.wing === w) this.lockOn = null;
    this.checkHome();
  }

  /** Every pilot in the air, me included: what the raiders hunt. */
  private pilots(): { id: number; pos: Vector3; fwd: Vector3; speed: number }[] {
    const out: { id: number; pos: Vector3; fwd: Vector3; speed: number }[] = [];
    if (this.state === "flying" && !this.home) out.push({ id: this.me, pos: this.pos, fwd: this.forward(), speed: this.speed });
    for (const w of this.wings.values()) if (w.heard && !w.dead && !w.home) out.push({ id: w.id, pos: w.pos, fwd: new Vector3(0, 0, -1).applyQuaternion(w.quat), speed: w.speed });
    return out;
  }
  private pilotPos(id: number | null): Vector3 | null {
    if (id === null) return null;
    if (id === this.me) return this.state === "flying" ? this.pos : null;
    const w = this.wings.get(id);
    return w && !w.dead ? w.pos : null;
  }
  private nearestPilot(at: Vector3) {
    let best: ReturnType<Game["pilots"]>[number] | null = null, d = Infinity;
    for (const p of this.pilots()) { const k = p.pos.distanceToSquared(at); if (k < d) { d = k; best = p; } }
    return best;
  }

  // ---------- Each step ----------

  say(text: string, seconds = 3) {
    this.messages.push({ text, until: this.time + seconds });
  }
  private tell(...event: unknown[]) {
    if (this.role !== "solo") this.out.push(event);
  }
  private tallyOf(id: number) {
    let t = this.tally.get(id);
    if (!t) { t = { kills: 0, deaths: 0 }; this.tally.set(id, t); }
    return t;
  }

  /** Damage to the ship: the shield takes it first. `by` is the pilot whose guns did it, if any. */
  private hurt(much: number, by = -1) {
    if (this.state !== "flying" || this.home) return;
    this.sinceHit = 0;
    if (by >= 0) this.lastHitBy = by;
    const onShield = Math.min(this.shield, much);
    this.shield -= onShield;
    this.hull -= much - onShield;
    this.shake = Math.min(1.4, this.shake + much * 0.04);
    this.flash = onShield >= much ? [0.3, 0.7, 1, 0.18] : [1, 0.15, 0.1, 0.3];
    this.sounds.push({ type: "hurt", much });
    if (this.hull <= 0) {
      this.hull = 0;
      this.state = "dead";
      this.score.deaths++;
      this.tallyOf(this.me).deaths++;
      this.fx.blast(this.pos.x, this.pos.y, this.pos.z, 10);
      this.debris.burst(this.pos.x, this.pos.y, this.pos.z, 10, 14);
      this.boom(this.pos, 10);
      this.waves.push({ x: this.pos.x, y: this.pos.y, z: this.pos.z, r: 120, power: 1.4, age: 0, life: 1.2 });
      this.ship.group.visible = false;
      this.sounds.push({ type: "dead" });
      if (this.role === "solo") this.endIn = 2.5;
      else {
        // Together, a lost ship comes back after a moment; in a mission it costs the crew.
        this.respawnIn = 4;
        const by = this.mode === "dogfight" && this.sinceHit < 6 ? this.lastHitBy : -1;
        if (by >= 0 && by !== this.me) this.tallyOf(by).kills++;
        this.tell("down", by);
        if (this.mode !== "dogfight") this.say("Ship lost. Back in a moment", 3);
        else this.say(by >= 0 ? `Shot down by ${this.wings.get(by)?.name ?? "a rival"}` : "You crashed", 3);
        if (this.role === "host" && this.mode !== "dogfight") this.score.points = Math.max(0, this.score.points - 300);
        this.checkHome();
      }
    }
  }

  private respawn() {
    const s = this.spawnPoint();
    this.pos.copy(s.at);
    this.quat.copy(s.quat);
    this.hull = 100; this.shield = 100; this.fuel = 100; this.heat = 0; this.overheated = false;
    this.missiles = Math.max(this.missiles, 8);
    this.speed = 160;
    this.state = "flying";
    this.respawnIn = -1;
    this.ship.group.visible = true;
    this.lastHitBy = -1;
    this.sinceHit = 0;
    this.shield = 100;
    this.camera.position.copy(this.pos).add(new Vector3(0, 6, 24).applyQuaternion(this.quat));
    this.camera.quaternion.copy(this.quat);
  }

  /** A blast's light on what's near it. */
  private boom(at: Vector3, size: number) {
    if (!this.flashes.length || size < 8) return;
    const l = this.flashes.reduce((a, b) => (a.intensity < b.intensity ? a : b));
    l.position.copy(at);
    l.intensity = Math.min(4000, size * 200);
    l.distance = size * 30;
  }

  private kill(f: Foe, by = this.me, heard = false) {
    if (!f.alive) return;
    // A guest only hears of kills; it asks the host with a hit.
    if (this.role === "guest" && !heard) return;
    f.alive = false;
    if (f.kind !== "core") this.scene.remove(f.mesh);
    const big = f.kind === "objective" ? 24 : f.kind === "core" ? 60 : f.kind === "fighter" ? 6 : 9;
    const at = f.pos.clone().add(new Vector3(0, f.kind === "objective" && this.mission.biome !== "space" ? 30 : 0, 0));
    this.fx.blast(at.x, at.y, at.z, big);
    this.debris.burst(at.x, at.y, at.z, Math.min(16, big), f.kind === "fighter" ? 8 : 14);
    this.boom(at, big);
    this.waves.push({ x: f.pos.x, y: f.pos.y, z: f.pos.z, r: big * 8, power: big > 10 ? 1.2 : 0.6, age: 0, life: 1 });
    this.sounds.push({ type: "boom", size: big, far: f.pos.distanceTo(this.pos) });
    this.tallyOf(by).kills++;
    if (by === this.me) this.score.kills++;
    if (this.role !== "guest") this.score.points += { fighter: 150, turret: 100, tank: 120, sam: 140, objective: 500, core: 3000 }[f.kind];
    if (this.role === "host") this.tell("kill", f.id, by);
    if (this.lockOn?.kind === "foe" && this.lockOn.foe === f) { this.lockOn = null; this.lockTime = 0; }
    if (f.kind === "objective") {
      this.objectivesLeft--;
      this.sounds.push({ type: "objective" });
      if (this.role !== "guest") this.drop(f.pos, this.random() < 0.5 ? "shield" : "missiles");
      if (this.objectivesLeft > 0) this.say(`${this.mission.boss ? "Generator" : "Target"} down. ${this.objectivesLeft} to go`, 3);
      else if (this.mission.boss) {
        this.coreOpen = true;
        this.say("The reactor is open. Hit the core!", 5);
        const c = this.boss!.core;
        const where = new Vector3();
        c.getWorldPosition(where);
        const core = this.foe("core", new Object3D(), where, 120 + this.wings.size * 60, 40);
        core.mesh = c; // the flagship's own core is what is shown
        this.sounds.push({ type: "gate" });
      } else this.openGate();
    } else if (f.kind === "core") {
      // The flagship goes up in a chain of blasts.
      this.boss!.core.visible = false;
      for (let i = 0; i < 14; i++) setTimeout(() => {
        const p = new Vector3((Math.random() - 0.5) * 300, (Math.random() - 0.3) * 120, (Math.random() - 0.5) * 1000);
        this.fx.blast(p.x, p.y, p.z, 30 + Math.random() * 30);
        this.debris.burst(p.x, p.y, p.z, 16, 10);
        this.boom(p, 40);
        this.waves.push({ x: p.x, y: p.y, z: p.z, r: 400, power: 1.4, age: 0, life: 1.3 });
        this.sounds.push({ type: "boom", size: 50, far: p.distanceTo(this.pos) });
      }, i * 180);
      this.flash = [1, 0.9, 0.7, 0.6];
      if (this.role !== "guest") { this.tell("won"); this.finishMission(3); }
    } else if (this.role !== "guest" && Math.random() < (f.kind === "fighter" ? 0.18 : 0.12)) {
      const r = Math.random();
      this.drop(f.pos, r < 0.4 ? "shield" : r < 0.7 ? "missiles" : r < 0.9 ? "spread" : "repair");
    }
  }

  private openGate() {
    this.gateOpen = true;
    const e = exitOf(this.mission);
    this.exitGate = gate();
    this.exitGate.position.set(e.x, e.y, e.z);
    if (this.mission.biome === "desert") {
      const p = canyonAt(0.25 - 0.35);
      this.exitGate.lookAt(e.x + p.dx, e.y, e.z + p.dz);
    } else this.exitGate.lookAt(this.pos.x, e.y, this.pos.z);
    this.scene.add(this.exitGate);
    this.say(this.mission.biome === "space" ? "All down. The jump gate is open: fly through it" : "All down. The rift is open: fly through it", 6);
    this.sounds.push({ type: "gate" });
  }

  private finishMission(after: number) {
    if (this.state === "won") return;
    this.state = "won";
    this.ship.group.visible = !this.home;
    this.endIn = after;
    if (this.mode === "mission" || this.mode === "coop") this.score.points += Math.round(this.hull * 20 + Math.max(0, 600 - this.time) * 5);
    this.sounds.push({ type: "win" });
  }

  /** The host's end of a mission flown together: done when everyone left is through the gate. */
  private checkHome() {
    if (this.role !== "host" || this.mode !== "coop" || !this.gateOpen || this.state === "won") return;
    const all = [{ home: this.home, dead: this.state === "dead" }, ...[...this.wings.values()].map((w) => ({ home: w.home, dead: w.dead }))];
    if (all.some((p) => p.home) && all.every((p) => p.home || p.dead)) {
      this.tell("won");
      this.finishMission(2.5);
    }
  }

  /** True once the mission is over and its end has been shown long enough. */
  get over() {
    if (this.role === "solo") return this.state !== "flying" && this.endIn <= 0;
    return this.state === "won" && this.endIn <= 0;
  }

  private drop(at: Vector3, kind: PickKind, id?: number, exact = false) {
    const colour = { shield: 0x5ab4ff, missiles: 0xffc23a, spread: 0x6aff8a, repair: 0xff5a7a }[kind];
    const mesh = new Mesh(new CircleGeometry(4, 6), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(3), toneMapped: false, transparent: true, side: 2 }));
    const pos = at.clone();
    if (!exact && this.mission.biome !== "space") pos.y = Math.max(pos.y + 20, groundHeight(this.mission.biome, pos.x, pos.z) + 20);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const pick = { id: id ?? this.nextPick++, pos, kind, mesh, life: 25 };
    this.picks.push(pick);
    if (id === undefined) this.tell("drop", pick.id, kind, r1(pos.x), r1(pos.y), r1(pos.z));
  }

  /** Is the line from a to b clear of the ground? */
  private clear(a: Vector3, b: Vector3): boolean {
    const biome = this.mission.biome;
    if (biome === "space") return true;
    const d = a.distanceTo(b), n = Math.ceil(d / 40);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
      if (groundHeight(biome, x, z) > y + 2) return false;
    }
    return true;
  }

  step(input: Input) {
    const dt = DT;
    this.time += dt;
    if (this.state === "flying" || (this.role !== "solo" && this.state === "dead")) this.score.time = this.time;
    if (this.endIn > 0) this.endIn -= dt;
    this.sounds.length = 0;
    for (let i = this.messages.length - 1; i >= 0; i--) if (this.messages[i]!.until < this.time) this.messages.splice(i, 1);

    if (this.state === "flying" && !this.home) this.fly(input, dt);
    else {
      this.firing = false;
      if (this.state === "won" || this.home) {
        // Through the gate and away, climbing.
        this.speed += 300 * dt;
        const fwdNow = this.forward();
        if (this.mission.biome !== "space" && fwdNow.y < 0.35) { tq.setFromAxisAngle(new Vector3(1, 0, 0), dt * 0.8); this.quat.multiply(tq); }
        this.pos.addScaledVector(this.forward(), this.speed * dt);
        if (this.mission.biome !== "space") this.pos.y = Math.max(this.pos.y, groundHeight(this.mission.biome, this.pos.x, this.pos.z) + 10);
      }
      if (this.state === "dead" && this.respawnIn > 0 && (this.respawnIn -= dt) <= 0) this.respawn();
    }

    this.moveWings(dt);
    this.moveFoes(dt);
    this.moveShots(dt);
    this.moveRockets(dt);
    this.moveRocks(dt);
    this.movePicks(dt);

    // More fighters, while there are waves left and few in the air. The host's call.
    if (this.role !== "guest" && this.mode !== "dogfight" && this.state !== "won" && this.wavesLeft > 0) {
      this.waveCool -= dt;
      const flying = this.foes.filter((f) => f.alive && f.kind === "fighter").length;
      if (this.waveCool <= 0 && flying < 5) {
        this.wavesLeft--;
        this.waveCool = 35;
        const n = 3 + Math.floor((this.mission.foes.waves - this.wavesLeft) / 2) + this.wings.size;
        for (let i = 0; i < n; i++) {
          const f = this.spawnFighter(false);
          this.tell("spawn", f.id, r1(f.pos.x), r1(f.pos.y), r1(f.pos.z));
        }
        this.say("Raiders inbound", 2.5);
        this.sounds.push({ type: "warn" });
        this.tell("say", "Raiders inbound");
      }
    }
    // Volcanoes throw fire; vents smoke.
    for (const v of this.volcanoes) if (Math.random() < 0.4) this.fx.ember(v.x + (Math.random() - 0.5) * 30, v.y, v.z + (Math.random() - 0.5) * 30);
    if (this.props) for (const v of this.props.vents) if (Math.random() < 0.02) this.fx.plumes.add({ x: v.x, y: v.y + 4, z: v.z, vx: 0, vy: 12, vz: 0, size: 14, grow: 3, turn: Math.random() * 6, spin: 0.2, life: 5, r: 0.2, g: 0.16, b: 0.14, peak: 0.5, rise: 1 });
    // The gate: flown through.
    if (this.exitGate && this.state === "flying" && !this.home && this.pos.distanceTo(this.exitGate.position) < 62) {
      this.flash = [0.5, 0.9, 1, 0.5];
      if (this.role === "solo") { this.say("Mission complete", 4); this.finishMission(2.5); }
      else {
        this.home = true;
        this.ship.group.visible = false;
        this.say("Through! Waiting for the others", 4);
        this.tell("home");
        this.checkHome();
      }
    }
    // A dogfight is over when someone has enough kills.
    if (this.role === "host" && this.mode === "dogfight" && this.state !== "won") {
      for (const [id, t] of this.tally) if (t.kills >= DOGFIGHT_TO) { this.winner = id; this.tell("over", id); this.finishMission(3); this.say(`${this.nameOf(id)} wins!`, 5); break; }
    }
    if (this.state === "flying") this.score.hull = Math.round(this.hull);
    this.score.accuracy = this.fired ? Math.round((this.landed / this.fired) * 100) : 0;
  }

  nameOf(id: number): string {
    return id === this.me ? "You" : this.wings.get(id)?.name ?? "A pilot";
  }

  private fly(input: Input, dt: number) {
    const m = this.mission;
    // Turning: the nose follows the stick; the ship banks into a turn on its own, and levels out after.
    const pitch = (this.invert ? -input.pitch : input.pitch) * 1.55;
    const turn = input.turn;
    const fwd = tmp.set(0, 0, -1).applyQuaternion(this.quat);
    const right = tmp2.set(1, 0, 0).applyQuaternion(this.quat);
    const up = tmp3.set(0, 1, 0).applyQuaternion(this.quat);
    // How far the ship is rolled from level, about its nose.
    const flatUp = UP.clone().addScaledVector(fwd, -UP.dot(fwd));
    let rolled = 0;
    if (flatUp.lengthSq() > 0.01) {
      flatUp.normalize();
      rolled = Math.atan2(right.dot(flatUp), up.dot(flatUp));
    }
    // Rolled is positive with the right wing up; a right turn wants the right wing down.
    let rollRate: number;
    if (Math.abs(input.roll) > 0.05) rollRate = -input.roll * 3.2;
    else rollRate = Math.max(-2.6, Math.min(2.6, (rolled + turn * 0.95) * -3.2 * (m.biome === "space" ? 0.6 : 1)));
    const yawRate = -turn * 1.15;
    tq.setFromAxisAngle(new Vector3(1, 0, 0), pitch * dt);
    this.quat.multiply(tq);
    // Yaw is about the world's up, so a banked turn stays level.
    tq.setFromAxisAngle(UP, yawRate * dt);
    this.quat.premultiply(tq);
    tq.setFromAxisAngle(new Vector3(0, 0, 1), rollRate * dt);
    this.quat.multiply(tq);
    this.quat.normalize();
    this.roll += (turn - this.roll) * Math.min(1, dt * 4);
    this.pitched += (Math.abs(input.pitch) - this.pitched) * Math.min(1, dt * 4);

    // Speed: steady, faster on boost while the fuel lasts, slower on the brake.
    const boosting = input.boost && this.fuel > 2 && !input.brake;
    this.boosting = boosting;
    const target = input.brake ? 70 : boosting ? 340 : 175;
    this.speed += (target - this.speed) * Math.min(1, dt * (boosting ? 1.6 : 1.1));
    this.fuel = boosting ? Math.max(0, this.fuel - 28 * dt) : Math.min(100, this.fuel + 11 * dt);
    fwd.set(0, 0, -1).applyQuaternion(this.quat);
    this.pos.addScaledVector(fwd, this.speed * dt);

    // The ground and the sky.
    if (m.biome !== "space") {
      const h = groundHeight(m.biome, this.pos.x, this.pos.z);
      const lava = m.biome === "lava" ? Math.max(h, LAVA_LEVEL) : h;
      this.low = this.pos.y - lava < 25 && fwd.y < 0.05;
      if (this.pos.y < lava + 3.5) {
        // Glanced off it: turned away along the way the ground faces, hurt by how square the hit was.
        const n = h >= lava ? new Vector3(...groundNormal(m.biome, this.pos.x, this.pos.z)) : UP.clone();
        const into = Math.max(0, -fwd.dot(n));
        const out = fwd.clone().addScaledVector(n, into * 1.4 + 0.08).normalize();
        tq.setFromUnitVectors(fwd.clone(), out);
        this.quat.premultiply(tq).normalize();
        this.pos.addScaledVector(n, 2);
        if (this.pos.y < lava + 3.5) this.pos.y = lava + 3.5;
        if (this.scrapeCool <= 0) {
          this.hurt(h >= LAVA_LEVEL || m.biome !== "lava" ? 4 + this.speed * 0.03 + into * 30 : 18);
          this.sounds.push({ type: "scrape" });
          this.fx.spark(this.pos.x, this.pos.y - 3, this.pos.z, "rock");
          this.scrapeCool = 0.35;
        }
      }
      // Above the ceiling the storm burns.
      if (this.pos.y > m.ceiling) {
        this.burning += dt;
        if (Math.floor(this.burning * 3) !== Math.floor((this.burning - dt) * 3)) {
          this.hurt(4);
          this.flash = [0.7, 0.9, 1, 0.25];
        }
        this.pos.y -= (this.pos.y - m.ceiling) * dt * 0.8;
        if (this.burning < dt * 1.5) this.say("Storm! Get below the rim", 2);
      } else this.burning = 0;
      // The round shadow, when there are no real ones.
      if (this.shadow.visible || !this.shadows) {
        this.shadow.position.set(this.pos.x, h + 0.6, this.pos.z);
        const above = this.pos.y - h;
        this.shadow.visible = !this.shadows && above < 260;
        (this.shadow.material as MeshBasicMaterial).opacity = 0.42 * Math.max(0, 1 - above / 260);
        this.shadow.scale.setScalar(1 + above / 120);
      }
    }
    // The flagship's hull is solid.
    if (this.boss) {
      const hx = 136 - Math.abs(this.pos.x), hy = 50 - Math.abs(this.pos.y), hz = 560 - Math.abs(this.pos.z);
      if (hx > 0 && hy > 0 && hz > 0) {
        const n = new Vector3();
        if (hx < hy && hx < hz) { n.x = Math.sign(this.pos.x); this.pos.x = n.x * 136; }
        else if (hy < hz) { n.y = Math.sign(this.pos.y); this.pos.y = n.y * 50; }
        else { n.z = Math.sign(this.pos.z); this.pos.z = n.z * 560; }
        const into = Math.max(0, -fwd.dot(n));
        tq.setFromUnitVectors(fwd.clone(), fwd.clone().addScaledVector(n, into * 1.4 + 0.1).normalize());
        this.quat.premultiply(tq).normalize();
        if (this.scrapeCool <= 0) { this.hurt(5 + into * 30); this.sounds.push({ type: "scrape" }); this.fx.spark(this.pos.x, this.pos.y, this.pos.z, "orange"); this.scrapeCool = 0.35; }
      }
    }
    // The edge of the place: turned back toward the middle.
    const away = m.biome === "space" ? this.pos.length() : Math.hypot(this.pos.x, this.pos.z);
    if (away > m.size) {
      this.outside += dt;
      const back = tmp2.copy(this.pos).multiplyScalar(-1);
      if (m.biome !== "space") back.y = 0;
      back.normalize();
      tq.setFromUnitVectors(fwd.clone(), back);
      const q = this.quat.clone().premultiply(tq);
      this.quat.slerp(q, Math.min(1, dt * 0.9 * Math.min(3, this.outside)));
      if (this.outside < dt * 1.5) this.say("Leaving the area: turning back", 2);
    } else this.outside = 0;
    if (this.scrapeCool > 0) this.scrapeCool -= dt;

    // The shield comes back once the ship has been left alone a while.
    this.sinceHit += dt;
    if (this.sinceHit > 3) this.shield = Math.min(100, this.shield + 6 * dt);
    if (this.spread > 0) this.spread -= dt;

    // Guns: two at the wing tips, firing in turn; they heat up and must cool.
    this.heat = Math.max(0, this.heat - (this.overheated ? 22 : 34) * dt);
    if (this.overheated && this.heat < 35) this.overheated = false;
    this.gunCool -= dt;
    this.firing = input.fire && !this.overheated;
    if (this.firing && this.gunCool <= 0) {
      this.gunCool = 0.085;
      this.gunsFrom(this.pos, this.quat, this.speed, this.gunSide++, this.spread > 0, "mine");
      this.fired += this.spread > 0 ? 3 : 1;
      this.heat += this.spread > 0 ? 4.2 : 3.4;
      if (this.heat >= 100) { this.overheated = true; this.sounds.push({ type: "overheat" }); this.say("Guns overheated", 1.5); }
      this.sounds.push({ type: "laser" });
    }

    // Missiles: hold the sight on something to lock it; a missile fired goes to what is locked.
    this.updateLock(dt, fwd);
    this.missileCool -= dt;
    if (input.missile && this.missileCool <= 0 && this.missiles > 0) {
      this.missileCool = 0.5;
      this.missiles--;
      const at = new Vector3(0, -1.5, 0).applyQuaternion(this.quat).add(this.pos);
      const vel = fwd.clone().multiplyScalar(this.speed + 120);
      const locked = this.lockTime >= 1 ? this.lockOn : null;
      const foe = locked?.kind === "foe" ? locked.foe : null, pilot = locked?.kind === "wing" ? locked.wing.id : null;
      this.launch(at, vel, "mine", foe, pilot);
      this.tell("msl", r1(at.x), r1(at.y), r1(at.z), r1(vel.x), r1(vel.y), r1(vel.z), foe ? foe.id : -1, pilot ?? -1);
      this.sounds.push({ type: "missile" });
    }
  }

  /** One round from a ship's guns: mine (it can hit), or another pilot's, shown. */
  private gunsFrom(pos: Vector3, quat: Quaternion, speed: number, side: number, spread: boolean, whose: "mine" | "ally" | "rival") {
    const gun = GUNS[side % 2]!;
    const fwd = new Vector3(0, 0, -1).applyQuaternion(quat);
    const at = new Vector3(...gun).applyQuaternion(quat).add(pos);
    for (const s of spread ? [-0.035, 0, 0.035] : [0]) {
      const dir = fwd.clone().addScaledVector(new Vector3(1, 0, 0).applyQuaternion(quat), s).normalize();
      // The two guns meet a little way ahead, where the sight is.
      dir.addScaledVector(new Vector3(-gun[0], 0, 0).applyQuaternion(quat), 1 / 500).normalize();
      const v = 1200 + speed;
      this.shots.push({ x: at.x, y: at.y, z: at.z, vx: dir.x * v, vy: dir.y * v, vz: dir.z * v, life: 1.1, dmg: 1, mine: whose === "mine", seen: whose === "mine" ? undefined : whose });
    }
  }

  private launch(at: Vector3, vel: Vector3, owner: Rocket["owner"], foe: Foe | null, pilot: number | null) {
    const colour = owner === "foe" ? 0xff7a3a : 0xffe0a0;
    const mesh = new Mesh(new CircleGeometry(owner === "foe" ? 1.4 : 1.2, 6), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(4), toneMapped: false }));
    this.scene.add(mesh);
    this.rockets.push({ pos: at.clone(), vel: vel.clone(), life: owner === "foe" ? 7 : 5, mesh, hp: 1, smoke: 0, owner, foe, pilot });
  }

  private updateLock(dt: number, fwd: Vector3) {
    type Lock = NonNullable<Game["lockOn"]>;
    let best: Lock | null = null, bestCos = Math.cos(0.2);
    const consider = (lock: Lock, at: Vector3, bonus: number) => {
      const to = tmp2.copy(at).sub(this.pos);
      const d = to.length();
      if (d > 1800 || d < 30) return;
      const c = to.divideScalar(d).dot(fwd) + bonus;
      if (c > bestCos) { bestCos = c; best = lock; }
    };
    for (const f of this.foes) if (f.alive && (f.kind !== "core" || this.coreOpen)) consider({ kind: "foe", foe: f }, f.pos, f.kind === "objective" || f.kind === "core" ? 0.01 : 0);
    if (this.mode === "dogfight") for (const w of this.wings.values()) if (w.heard && !w.dead) consider({ kind: "wing", wing: w }, w.pos, 0.01);
    const same = (a: Lock | null, b: Lock | null) => !!a && !!b && (a.kind === "foe" && b.kind === "foe" ? a.foe === b.foe : a.kind === "wing" && b.kind === "wing" ? a.wing === b.wing : false);
    if (best && same(best, this.lockOn)) {
      const was = this.lockTime;
      this.lockTime = Math.min(1.2, this.lockTime + dt * 1.6);
      if (was < 1 && this.lockTime >= 1) this.sounds.push({ type: "locked" });
      else if (this.lockTime < 1 && (this.lockBeep -= dt) <= 0) { this.lockBeep = 0.16; this.sounds.push({ type: "lock" }); }
    } else {
      this.lockOn = best;
      this.lockTime = 0;
    }
  }

  /** A raider's guns at a pilot (the host's). Everyone is told of the shot; the pilot it hits decides the damage. */
  private shoot(from: Vector3, target: { pos: Vector3; fwd: Vector3; speed: number }, speed: number, dmg: number, wobble: number) {
    const t = from.distanceTo(target.pos) / speed;
    const aim = target.pos.clone().addScaledVector(target.fwd, target.speed * t * 0.85);
    aim.add(new Vector3((Math.random() - 0.5) * wobble, (Math.random() - 0.5) * wobble, (Math.random() - 0.5) * wobble));
    const dir = aim.sub(from).normalize().multiplyScalar(speed);
    this.shots.push({ x: from.x, y: from.y, z: from.z, vx: dir.x, vy: dir.y, vz: dir.z, life: 2.4, dmg, mine: false });
    this.tell("fs", r1(from.x), r1(from.y), r1(from.z), r1(dir.x), r1(dir.y), r1(dir.z), dmg);
    this.sounds.push({ type: "foeShot", far: from.distanceTo(this.pos) });
  }

  private moveWings(dt: number) {
    for (const w of this.wings.values()) {
      const shown = w.heard && !w.dead && !w.home;
      w.model.group.visible = shown;
      if (!shown) { for (const t of w.trails) t.push(w.pos, new Vector3(), 0); continue; }
      // Where it was said to be, carried on at its speed since, eased toward.
      const since = Math.min(0.4, this.time - w.netAt);
      const ahead = w.netPos.clone().addScaledVector(new Vector3(0, 0, -1).applyQuaternion(w.netQuat), w.speed * since);
      if (w.pos.distanceTo(ahead) > 200) w.pos.copy(ahead);
      else w.pos.lerp(ahead, Math.min(1, dt * 12));
      w.quat.slerp(w.netQuat, Math.min(1, dt * 12));
      w.model.group.position.copy(w.pos);
      w.model.group.quaternion.copy(w.quat);
      // Their guns, seen.
      w.gunCool -= dt;
      if (w.firing && w.gunCool <= 0) {
        w.gunCool = 0.085;
        this.gunsFrom(w.pos, w.quat, w.speed, w.gunSide++, false, this.mode === "dogfight" ? "rival" : "ally");
      }
    }
  }

  private moveFoes(dt: number) {
    const m = this.mission, hosting = this.role !== "guest";
    for (const f of this.foes) {
      if (!f.alive) continue;
      if (f.flash > 0) f.flash -= dt;
      const target = this.nearestPilot(f.pos);
      const tpos = target?.pos ?? this.pos;
      const to = tmp.copy(tpos).sub(f.pos);
      const dist = target ? to.length() : Infinity;
      f.cool -= dt;
      if (f.kind === "fighter") {
        if (hosting) {
          // Chase the nearest pilot, break away when too close, come round again.
          f.planFor -= dt;
          // Far off and not yet seen: they patrol round where they started. Once near, they hunt.
          const hunting = dist < 1700 || f.speed > 200;
          if (f.planFor <= 0 && !hunting) {
            f.plan.copy(f.home).add(new Vector3(Math.cos(this.time * 0.3 + f.home.x) * 400, 0, Math.sin(this.time * 0.3 + f.home.x) * 400));
            f.planFor = 1;
          } else if (f.planFor <= 0 && target) {
            if (dist < 160 || (dist < 400 && Math.random() < 0.3)) {
              f.plan.copy(f.pos).add(new Vector3((Math.random() - 0.5) * 900, (Math.random() - 0.2) * 300, (Math.random() - 0.5) * 900));
              f.planFor = 2 + Math.random() * 1.5;
            } else {
              f.plan.copy(target.pos).addScaledVector(target.fwd, Math.min(400, dist * 0.4));
              f.planFor = 0.4;
            }
          }
          if (!target) f.plan.copy(f.pos).add(new Vector3(0, 100, -400).applyQuaternion(f.quat));
          if (m.biome !== "space") {
            const h = groundHeight(m.biome, f.pos.x, f.pos.z), ahead = new Vector3(0, 0, -1).applyQuaternion(f.quat).multiplyScalar(150).add(f.pos);
            const hAhead = groundHeight(m.biome, ahead.x, ahead.z);
            f.plan.y = Math.max(f.plan.y, Math.max(h, hAhead, m.biome === "lava" ? LAVA_LEVEL : 0) + 60);
            f.plan.y = Math.min(f.plan.y, m.ceiling - 30);
          }
          const want = tmp2.copy(f.plan).sub(f.pos).normalize();
          const look = new Matrix4().lookAt(f.pos, f.pos.clone().add(want), UP);
          tq.setFromRotationMatrix(look);
          const turn = Math.min(1, (1.5 * dt) / Math.max(0.05, f.quat.angleTo(tq)));
          f.quat.slerp(tq, turn);
          const fwd = new Vector3(0, 0, -1).applyQuaternion(f.quat);
          // They close the distance fast, then slow to fight.
          const pace = hunting ? (dist > 700 ? 250 : 175) : 140;
          f.speed += (pace - f.speed) * Math.min(1, dt);
          f.pos.addScaledVector(fwd, f.speed * dt);
          if (m.biome !== "space") f.pos.y = Math.max(f.pos.y, groundHeight(m.biome, f.pos.x, f.pos.z) + 12);
          if (target && f.cool <= 0 && dist < 750 && fwd.dot(to.clone().normalize()) > 0.96) {
            f.cool = 0.35 + Math.random() * 0.5;
            this.shoot(new Vector3(0, 0, -5).applyQuaternion(f.quat).add(f.pos), target, 750, 3.5, 18);
          }
        } else this.follow(f, dt);
        // Bank into the turn, for the look of it.
        const fwd = new Vector3(0, 0, -1).applyQuaternion(f.quat);
        const side = new Vector3(1, 0, 0).applyQuaternion(f.quat).dot(to.clone().normalize());
        f.mesh.quaternion.copy(f.quat).multiply(tq.setFromAxisAngle(new Vector3(0, 0, 1), -side * 0.9));
        f.mesh.position.copy(f.pos);
        if (Math.random() < 0.5) {
          const back = new Vector3(0, 0, 4).applyQuaternion(f.quat).add(f.pos);
          this.fx.trail(back.x, back.y, back.z, -fwd.x * 30, -fwd.y * 30, -fwd.z * 30, 0.8, true);
        }
        // Rammed: my own ship's business.
        if (this.state === "flying" && !this.home && f.pos.distanceTo(this.pos) < f.radius + 6) {
          this.hurt(25);
          if (hosting) this.kill(f);
          else this.tell("hit", f.id, 99);
        }
      } else if (f.kind === "turret" || f.kind === "tank" || f.kind === "sam") {
        if (f.kind === "tank") {
          if (hosting) {
            // Drive along the canyon, or round where it started.
            if (m.biome === "desert") {
              f.along += (f.dir * 9 * dt) / 1500;
              const p = canyonAt(f.along);
              const nx = p.x + Math.sin(f.along * 23) * 25, nz = p.z + Math.cos(f.along * 23) * 25;
              f.mesh.rotation.y = Math.atan2(-(nx - f.pos.x), -(nz - f.pos.z));
              f.pos.set(nx, groundHeight(m.biome, nx, nz), nz);
            } else {
              f.along += dt * 0.06 * f.dir;
              const nx = f.home.x + Math.cos(f.along) * 120, nz = f.home.z + Math.sin(f.along) * 120;
              f.mesh.rotation.y = Math.atan2(-(nx - f.pos.x), -(nz - f.pos.z));
              f.pos.set(nx, Math.max(groundHeight(m.biome, nx, nz), m.biome === "lava" ? LAVA_LEVEL : -1e9), nz);
            }
            f.quat.copy(f.mesh.quaternion);
          } else {
            this.follow(f, dt);
            f.mesh.quaternion.copy(f.quat);
          }
          f.mesh.position.copy(f.pos);
        }
        // The head turns to the nearest pilot.
        if (f.aim && dist < 2000) {
          const local = f.mesh.worldToLocal(tpos.clone());
          f.aim.rotation.y = Math.atan2(-local.x, -local.z);
          if (f.kind !== "tank") f.aim.rotation.x = Math.atan2(local.y - f.aim.position.y, Math.hypot(local.x, local.z)) * (f.kind === "sam" ? 0.7 : 1);
        }
        const muzzle = f.pos.clone().add(new Vector3(0, f.kind === "tank" ? 5 : 7, 0).multiply(f.mesh.scale));
        if (hosting && target && f.cool <= 0 && dist < (f.kind === "sam" ? 1500 : 950) && this.clear(muzzle, tpos)) {
          if (f.kind === "sam") {
            f.cool = 5 + Math.random() * 3;
            const vel = new Vector3(0, 220, 0).add(to.clone().normalize().multiplyScalar(120));
            this.launch(muzzle, vel, "foe", null, target.id);
            this.tell("em", r1(muzzle.x), r1(muzzle.y), r1(muzzle.z), r1(vel.x), r1(vel.y), r1(vel.z), target.id);
            this.sounds.push({ type: "missile" });
            if (target.id === this.me) this.say("Missile launch!", 1.5);
          } else if (f.kind === "tank") {
            f.cool = 2.2 + Math.random() * 1.5;
            this.shoot(muzzle, target, 520, 7, 25);
          } else {
            // Turrets fire in bursts.
            f.burst = f.burst > 0 ? f.burst - 1 : 3;
            f.cool = f.burst > 0 ? 0.16 : 1.6 + Math.random();
            this.shoot(muzzle, target, 680, 4, 22);
          }
        }
      } else if (f.kind === "objective") {
        const pulse = f.mesh.userData.pulse as MeshBasicMaterial | undefined;
        if (pulse) pulse.color.setRGB(4, 3, 0.8).multiplyScalar(0.6 + 0.4 * Math.sin(this.time * 4 + f.pos.x));
        if (m.biome === "space" && !this.boss) { f.mesh.rotation.y += dt * 0.4; f.mesh.rotation.x += dt * 0.15; }
        if (m.biome === "ice" && f.mesh.children[4]) f.mesh.children[4].rotation.z += dt * 1.2;
      } else if (f.kind === "core") {
        (this.boss!.core.material as MeshBasicMaterial).color.setRGB(2, 6, 8).multiplyScalar(0.7 + 0.3 * Math.sin(this.time * 9));
      }
      // Hit: a flash of white.
      if (f.kind !== "core") f.mesh.visible = !(f.flash > 0 && Math.floor(f.flash * 30) % 2 === 0);
    }
    // The flagship's reactor seal opens once its generators are down.
    if (this.boss) {
      if (this.coreOpen) this.sealOpen = Math.min(1, this.sealOpen + dt * 0.5);
      for (const petal of this.boss.seal.children) {
        const a = petal.userData.angle as number;
        petal.rotation.set(-1.2 * this.sealOpen * Math.sin(a), 0, 1.2 * this.sealOpen * Math.cos(a));
      }
      this.boss.group.rotation.z = Math.sin(this.time * 0.1) * 0.02;
    }
  }

  /** A guest's copy of a moving raider: where the host last said, carried on, eased toward. */
  private follow(f: Foe, dt: number) {
    if (!f.netPos) return;
    const since = Math.min(0.5, this.time - f.netAt);
    const ahead = f.netPos.clone().addScaledVector(new Vector3(0, 0, -1).applyQuaternion(f.netQuat), f.kind === "fighter" ? f.speed * since : 0);
    if (f.pos.distanceTo(ahead) > 250) f.pos.copy(ahead);
    else f.pos.lerp(ahead, Math.min(1, dt * 8));
    f.quat.slerp(f.netQuat, Math.min(1, dt * 8));
  }

  private hitFoe(f: Foe, dmg: number, at: Vector3, by = this.me) {
    if (f.kind === "core" && !this.coreOpen) return;
    f.flash = 0.12;
    if (by === this.me) { this.fx.spark(at.x, at.y, at.z, "cyan"); this.sounds.push({ type: "hit" }); }
    if (this.role === "guest") {
      // Shown at once; the host decides.
      f.hp = Math.max(1, f.hp - dmg);
      this.tell("hit", f.id, dmg);
      return;
    }
    f.hp -= dmg;
    if (f.hp <= 0) this.kill(f, by);
  }

  /** A shot of mine against another pilot, in a dogfight: I decide it hit, and say so. */
  private hitWing(w: Wing, dmg: number, at: Vector3) {
    this.fx.spark(at.x, at.y, at.z, "orange");
    this.sounds.push({ type: "hit" });
    this.tell("pvp", w.id, dmg);
  }

  private moveShots(dt: number) {
    const m = this.mission;
    const keep: Shot[] = [];
    const p = new Vector3();
    for (const s of this.shots) {
      s.life -= dt;
      if (s.life <= 0) continue;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      p.set(s.x, s.y, s.z);
      let gone = false;
      if (m.biome !== "space" && groundHeight(m.biome, s.x, s.z) > s.y) {
        this.fx.spark(s.x, s.y, s.z, "rock");
        // A shot into the ground near a gun still hurts it a little.
        if (s.mine) for (const f of this.foes) if (f.alive && f.kind !== "fighter" && f.pos.distanceTo(p) < f.radius + 10) { this.hitFoe(f, s.dmg * 0.5, p); this.landed++; break; }
        continue;
      }
      if (this.boss && Math.abs(s.x) < 130 && Math.abs(s.y) < 45 && Math.abs(s.z) < 550) {
        this.fx.spark(s.x, s.y, s.z, s.mine || s.seen === "ally" ? "cyan" : "orange");
        if (s.mine) for (const f of this.foes) if (f.alive && f.pos.distanceTo(p) < f.radius + 12) { this.hitFoe(f, s.dmg, p); this.landed++; break; }
        continue;
      }
      if (s.seen) {
        // Another pilot's shot: shown, and it stops where it hits something; their device decides.
        for (const f of this.foes) {
          if (!f.alive) continue;
          const dx = s.x - f.pos.x, dy = s.y - f.pos.y, dz = s.z - f.pos.z;
          if (dx * dx + dy * dy + dz * dz < f.radius * f.radius) { this.fx.spark(s.x, s.y, s.z, "cyan"); gone = true; break; }
        }
        if (!gone && s.seen === "rival" && this.state === "flying") {
          const dx = s.x - this.pos.x, dy = s.y - this.pos.y, dz = s.z - this.pos.z;
          if (dx * dx + dy * dy + dz * dz < 40) { this.fx.spark(s.x, s.y, s.z, "orange"); gone = true; }
        }
      } else if (s.mine) {
        for (const f of this.foes) {
          if (!f.alive) continue;
          const reach = f.radius + (f.kind === "objective" && m.biome !== "space" && !this.boss ? 0 : 2);
          // Tall targets: hit anywhere up their height.
          const cy = f.kind === "objective" && m.biome !== "space" ? Math.max(f.pos.y, Math.min(f.pos.y + (m.biome === "desert" ? 75 : 40), s.y)) : f.pos.y;
          const dx = s.x - f.pos.x, dy = s.y - cy, dz = s.z - f.pos.z;
          if (dx * dx + dy * dy + dz * dz < reach * reach) {
            this.hitFoe(f, s.dmg, p);
            this.landed++;
            gone = true;
            break;
          }
        }
        if (!gone && this.mode === "dogfight") for (const w of this.wings.values()) {
          if (!w.heard || w.dead) continue;
          if (w.pos.distanceToSquared(p) < 49) { this.hitWing(w, s.dmg * 1.6, p); this.landed++; gone = true; break; }
        }
        if (!gone) for (const r of this.rockets) {
          if (r.owner === "foe" && r.pos.distanceToSquared(p) < 64) { r.hp = 0; gone = true; break; }
        }
      } else {
        const dx = s.x - this.pos.x, dy = s.y - this.pos.y, dz = s.z - this.pos.z;
        if (this.state === "flying" && !this.home && dx * dx + dy * dy + dz * dz < 36) {
          this.hurt(s.dmg);
          this.fx.spark(s.x, s.y, s.z, "orange");
          gone = true;
        }
      }
      if (!gone && this.rocks.length) {
        for (let i = 0; i < this.rocks.length; i++) {
          const r = this.rocks[i]!;
          if (!r.alive) continue;
          const dx = s.x - r.pos.x, dy = s.y - r.pos.y, dz = s.z - r.pos.z;
          if (dx * dx + dy * dy + dz * dz < r.r * r.r * 0.8) {
            this.fx.spark(s.x, s.y, s.z, "rock");
            if (s.mine) this.hitRock(i, s.dmg);
            gone = true;
            break;
          }
        }
      }
      if (!gone) keep.push(s);
    }
    this.shots = keep;
  }

  private hitRock(i: number, dmg: number) {
    const r = this.rocks[i];
    if (!r || !r.alive) return;
    if (this.role === "guest") { this.tell("rock", i, dmg); return; }
    r.hp -= dmg;
    if (r.hp > 0) return;
    this.breakRock(i);
    this.score.points += Math.round(5 + r.r);
    // A big rock breaks into smaller ones.
    if (r.r > 16) {
      for (let k = 0; k < 3; k++) {
        const v = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(20 + Math.random() * 25);
        const size = r.r * (0.38 + Math.random() * 0.15);
        const at = r.pos.clone().addScaledVector(v, r.r * 0.03), vel = v.add(r.vel);
        const slot = this.addRock(at, vel, size);
        this.tell("ra", slot, r1(at.x), r1(at.y), r1(at.z), r1(vel.x), r1(vel.y), r1(vel.z), r1(size));
      }
    }
    if (Math.random() < 0.05) this.drop(r.pos, Math.random() < 0.5 ? "missiles" : "shield");
  }
  private breakRock(i: number) {
    const r = this.rocks[i]!;
    r.alive = false;
    this.fx.blast(r.pos.x, r.pos.y, r.pos.z, Math.min(20, r.r * 0.5));
    if (r.r > 12) this.debris.burst(r.pos.x, r.pos.y, r.pos.z, Math.min(10, r.r * 0.3), 6);
    this.sounds.push({ type: "boom", size: r.r * 0.4, far: r.pos.distanceTo(this.pos) });
    if (this.role === "host") this.tell("rx", i);
  }

  private moveRockets(dt: number) {
    const keep: Rocket[] = [];
    let coming = false;
    for (const r of this.rockets) {
      r.life -= dt;
      const target = r.foe ? (r.foe.alive ? r.foe.pos : null) : this.pilotPos(r.pilot);
      const speed = r.vel.length();
      const mine = r.owner !== "foe";
      const top = mine ? 900 : 360;
      const v = r.vel.clone().normalize();
      if (target) {
        const want = target.clone().sub(r.pos).normalize();
        const angle = v.angleTo(want);
        const most = (mine ? 3.4 : 1.25) * dt;
        if (angle > 1e-4) v.lerp(want, Math.min(1, most / angle)).normalize();
      }
      r.vel.copy(v.multiplyScalar(Math.min(top, speed + (mine ? 700 : 160) * dt)));
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      r.mesh.lookAt(this.camera.position);
      if ((r.smoke -= dt) <= 0) { r.smoke = 0.02; this.fx.puff(r.pos.x, r.pos.y, r.pos.z); }
      let done = r.life <= 0 || r.hp <= 0;
      const forMe = r.pilot === this.me && r.owner !== "mine";
      if (forMe && this.state === "flying" && !this.home) {
        coming = true;
        if (r.pos.distanceTo(this.pos) < 9) { if (r.owner === "foe") this.hurt(14); done = true; }
      } else if (r.owner === "foe" && target && r.pos.distanceTo(target) < 9) done = true;
      if (r.owner === "seen" && target && r.pos.distanceTo(target) < 10) done = true;
      if (r.owner === "mine") {
        for (const f of this.foes) {
          if (!f.alive) continue;
          const cy = f.kind === "objective" && this.mission.biome !== "space" ? Math.max(f.pos.y, Math.min(f.pos.y + 60, r.pos.y)) : f.pos.y;
          if (tmp.set(f.pos.x, cy, f.pos.z).distanceTo(r.pos) < f.radius + 6) {
            this.hitFoe(f, 8, r.pos);
            // The blast hurts things near.
            for (const g of this.foes) if (g !== f && g.alive && g.pos.distanceTo(r.pos) < 45) this.hitFoe(g, 3, g.pos);
            done = true;
            break;
          }
        }
        if (!done && this.mode === "dogfight") for (const w of this.wings.values()) if (w.heard && !w.dead && w.pos.distanceTo(r.pos) < 10) { this.hitWing(w, 22, r.pos); done = true; break; }
        if (!done) for (let i = 0; i < this.rocks.length; i++) { const k = this.rocks[i]!; if (k.alive && k.pos.distanceTo(r.pos) < k.r) { this.hitRock(i, 6); done = true; break; } }
      }
      if (this.mission.biome !== "space" && groundHeight(this.mission.biome, r.pos.x, r.pos.z) > r.pos.y) done = true;
      if (done) {
        this.fx.blast(r.pos.x, r.pos.y, r.pos.z, 6);
        this.sounds.push({ type: "boom", size: 6, far: r.pos.distanceTo(this.pos) });
        this.scene.remove(r.mesh);
      } else keep.push(r);
    }
    this.rockets = keep;
    if (coming) this.incoming = 0;
    else this.incoming += dt;
  }

  private moveRocks(dt: number) {
    if (!this.rocks.length) return;
    const counts = this.rocksMesh.map(() => 0);
    const mat = new Matrix4(), q = new Quaternion(), s = new Vector3();
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i]!;
      if (!r.alive) continue;
      r.pos.addScaledVector(r.vel, dt);
      r.angle += r.spin * dt;
      // The ship hitting a rock.
      if (this.state === "flying" && !this.home) {
        const d = r.pos.distanceTo(this.pos);
        if (d < r.r * 0.85 + 5) {
          const push = this.pos.clone().sub(r.pos).normalize();
          this.pos.copy(r.pos).addScaledVector(push, r.r * 0.85 + 5.5);
          if (this.scrapeCool <= 0) {
            this.hurt(8 + this.speed * 0.07);
            this.sounds.push({ type: "scrape" });
            this.fx.spark(this.pos.x, this.pos.y, this.pos.z, "rock");
            this.scrapeCool = 0.4;
            this.speed *= 0.6;
            this.hitRock(i, r.r > 30 ? 1 : 3);
          }
        }
      }
      const im = this.rocksMesh[r.shape % this.rocksMesh.length]!;
      const n = counts[r.shape % this.rocksMesh.length]!;
      if (n >= im.instanceMatrix.count) continue;
      q.setFromAxisAngle(r.axis, r.angle);
      mat.compose(r.pos, q, s.setScalar(r.r));
      im.setMatrixAt(n, mat);
      counts[r.shape % this.rocksMesh.length] = n + 1;
    }
    this.rocksMesh.forEach((im, i) => { im.count = counts[i]!; im.instanceMatrix.needsUpdate = true; });
  }

  private movePicks(dt: number) {
    const keep: Pick[] = [];
    for (const p of this.picks) {
      p.life -= dt;
      const d = p.pos.distanceTo(this.pos);
      const free = this.state === "flying" && !this.home;
      if (d < 120 && free) p.pos.lerp(this.pos, Math.min(1, dt * 4));
      p.mesh.position.copy(p.pos);
      p.mesh.lookAt(this.camera.position);
      p.mesh.rotateZ(this.time * 3);
      p.mesh.scale.setScalar(1 + 0.2 * Math.sin(this.time * 8));
      if (d < 14 && free) {
        this.take(p);
        this.tell("took", p.id);
        this.scene.remove(p.mesh);
        continue;
      }
      if (p.life <= 0) { this.scene.remove(p.mesh); continue; }
      keep.push(p);
    }
    this.picks = keep;
  }
  private take(p: Pick) {
    this.sounds.push({ type: "pickup" });
    if (p.kind === "shield") { this.shield = Math.min(100, this.shield + 50); this.say("Shield recharged", 1.5); }
    else if (p.kind === "missiles") { this.missiles = Math.min(24, this.missiles + 4); this.say("+4 missiles", 1.5); }
    else if (p.kind === "spread") { this.spread = 18; this.say("Spread guns!", 1.5); }
    else { this.hull = Math.min(100, this.hull + 25); this.say("Hull repaired", 1.5); }
  }

  // ---------- Over the wire ----------

  /**
   * What this device says, several times a second: where its ship is and what it's doing, all
   * that has happened since last time, and (from the host, in a mission) where the raiders are.
   */
  netState(world: boolean): Record<string, unknown> {
    const msg: Record<string, unknown> = {
      t: "s",
      p: [r1(this.pos.x), r1(this.pos.y), r1(this.pos.z)],
      q: [r3(this.quat.x), r3(this.quat.y), r3(this.quat.z), r3(this.quat.w)],
      v: Math.round(this.speed),
      f: this.firing ? 1 : 0,
      b: this.boosting ? 1 : 0,
      d: this.state === "dead" ? 1 : 0,
      h: this.home ? 1 : 0,
      hp: Math.round(this.hull),
      sh: Math.round(this.shield),
    };
    // A message may be no longer than the meet passes on (about 3,800 characters): the raiders
    // take turns, and what happened goes in oldest first, the rest next time.
    let room = 3500;
    if (world && this.role === "host" && this.mode !== "dogfight") {
      const moving = this.foes.filter((f) => f.alive && (f.kind === "fighter" || f.kind === "tank"));
      const take = 26, from = moving.length > take ? (this.turn++ * take) % moving.length : 0;
      msg.w = [...moving, ...moving].slice(from, from + Math.min(take, moving.length)).map((f) => [f.id, r1(f.pos.x), r1(f.pos.y), r1(f.pos.z), r3(f.quat.x), r3(f.quat.y), r3(f.quat.z), r3(f.quat.w), Math.round(f.speed)]);
      const hurt = this.foes.filter((f) => f.alive && f.hp < f.max && (f.kind === "objective" || f.kind === "core")).map((f) => [f.id, Math.round(f.hp)]);
      if (hurt.length) msg.hp2 = hurt;
      msg.sc = this.score.points;
    }
    room -= JSON.stringify(msg).length;
    const events: unknown[][] = [];
    while (this.out.length) {
      const size = JSON.stringify(this.out[0]).length + 1;
      if (size > room) break;
      room -= size;
      events.push(this.out.shift()!);
    }
    if (events.length) msg.e = events;
    return msg;
  }

  /** What another device said. */
  netReceive(from: number, msg: Record<string, unknown>) {
    if (msg.t !== "s") return;
    const w = this.wings.get(from);
    if (w) {
      const p = msg.p as number[], q = msg.q as number[];
      if (Array.isArray(p) && p.length === 3) w.netPos.set(p[0]!, p[1]!, p[2]!);
      if (Array.isArray(q) && q.length === 4) w.netQuat.set(q[0]!, q[1]!, q[2]!, q[3]!).normalize();
      w.netAt = this.time;
      if (!w.heard) { w.pos.copy(w.netPos); w.quat.copy(w.netQuat); }
      w.heard = true;
      w.speed = Number(msg.v) || 0;
      w.firing = msg.f === 1;
      w.boost = msg.b === 1;
      const dead = msg.d === 1;
      if (dead && !w.dead) { this.fx.blast(w.pos.x, w.pos.y, w.pos.z, 10); this.debris.burst(w.pos.x, w.pos.y, w.pos.z, 10, 12); this.sounds.push({ type: "boom", size: 10, far: w.pos.distanceTo(this.pos) }); }
      if (!dead && w.dead) w.pos.copy(w.netPos);
      w.dead = dead;
      const home = msg.h === 1;
      w.home = home;
      w.hull = Number(msg.hp) || 0;
      w.shield = Number(msg.sh) || 0;
    }
    // The host's word on the raiders.
    if (Array.isArray(msg.w) && this.role === "guest") {
      for (const row of msg.w as number[][]) {
        const f = this.foes[row[0]!];
        if (!f || !f.alive) continue;
        if (!f.netPos) { f.netPos = new Vector3(); f.pos.set(row[1]!, row[2]!, row[3]!); f.quat.set(row[4]!, row[5]!, row[6]!, row[7]!).normalize(); }
        f.netPos.set(row[1]!, row[2]!, row[3]!);
        f.netQuat.set(row[4]!, row[5]!, row[6]!, row[7]!).normalize();
        f.speed = row[8]!;
        f.netAt = this.time;
      }
      for (const [id, hp] of (msg.hp2 as number[][] | undefined) ?? []) { const f = this.foes[id!]; if (f) f.hp = hp!; }
      if (typeof msg.sc === "number") this.score.points = msg.sc;
    }
    for (const e of (msg.e as unknown[][] | undefined) ?? []) this.event(from, e);
  }

  private event(from: number, e: unknown[]) {
    const [kind, ...a] = e as [string, ...number[]];
    const n = (i: number) => Number(a[i]);
    const v = (i: number) => new Vector3(n(i), n(i + 1), n(i + 2));
    switch (kind) {
      case "fs": // a raider's shot
        if (this.role === "guest") {
          this.shots.push({ x: n(0), y: n(1), z: n(2), vx: n(3), vy: n(4), vz: n(5), life: 2.4, dmg: n(6), mine: false });
          this.sounds.push({ type: "foeShot", far: v(0).distanceTo(this.pos) });
        }
        break;
      case "em": // a raider's missile, at a pilot
        if (this.role === "guest") {
          this.launch(v(0), v(3), "foe", null, n(6));
          if (n(6) === this.me) this.say("Missile launch!", 1.5);
        }
        break;
      case "msl": { // another pilot's missile
        const foe = n(6) >= 0 ? this.foes[n(6)] ?? null : null;
        this.launch(v(0), v(3), "seen", foe, n(7) >= 0 ? n(7) : null);
        break;
      }
      case "kill": {
        const f = this.foes[n(0)];
        if (f && this.role === "guest") this.kill(f, n(1), true);
        break;
      }
      case "hit": { // a guest's guns, on the host's raider
        const f = this.foes[n(0)];
        if (f && f.alive && this.role === "host") this.hitFoe(f, n(1), f.pos, from);
        break;
      }
      case "spawn":
        if (this.role === "guest") {
          while (this.foes.length < n(0)) this.foes.push({ ...this.foes[0]!, id: this.foes.length, alive: false });
          const f = this.spawnFighter(false, v(1));
          f.id = n(0);
          this.foes[n(0)] = f;
          if (this.foes.length > n(0) + 1) this.foes.length = n(0) + 1;
        }
        break;
      case "rock": if (this.role === "host") this.hitRock(n(0), n(1)); break;
      case "rx": if (this.role === "guest" && this.rocks[n(0)]?.alive) this.breakRock(n(0)); break;
      case "ra": if (this.role === "guest") this.addRock(v(1), v(4), n(7), n(0)); break;
      case "drop": if (this.role === "guest") this.drop(v(2), a[1] as unknown as PickKind, n(0), true); break;
      case "took": {
        const p = this.picks.find((x) => x.id === n(0));
        if (p) { this.scene.remove(p.mesh); this.picks = this.picks.filter((x) => x !== p); }
        break;
      }
      case "home": { const w = this.wings.get(from); if (w) { w.home = true; this.say(`${w.name} is through`, 2.5); } this.checkHome(); break; }
      case "won": if (this.role === "guest") this.finishMission(2.5); break;
      case "down": { // a pilot lost their ship
        const by = n(0);
        const w = this.wings.get(from);
        if (w) this.tallyOf(from).deaths++;
        if (this.mode === "dogfight" && by >= 0) {
          this.tallyOf(by).kills++;
          if (by === this.me) { this.score.kills++; this.say(`You shot down ${w?.name ?? "a rival"}!`, 2.5); }
          else this.say(`${this.nameOf(by)} shot down ${w?.name ?? "a rival"}`, 2.5);
        } else if (w) this.say(`${w.name} went down`, 2.5);
        this.checkHome();
        break;
      }
      case "pvp": // a rival's guns decided they hit me
        if (n(0) === this.me && this.mode === "dogfight") this.hurt(n(1), from);
        break;
      case "over":
        if (this.role === "guest") { this.winner = n(0); this.say(`${this.nameOf(n(0))} wins!`, 5); this.finishMission(3); }
        break;
      case "say": if (this.role === "guest") this.say(String(a[0]), 2.5); break;
    }
  }

  /** For someone joining a mission already flying: what has changed since the start. */
  syncFor(): Record<string, unknown> {
    return {
      t: "sync",
      time: Math.round(this.time),
      dead: this.foes.filter((f) => !f.alive).map((f) => f.id),
      spawned: this.foes.filter((f) => f.kind === "fighter" && f.id >= this.firstSpawn).map((f) => [f.id, r1(f.pos.x), r1(f.pos.y), r1(f.pos.z)]),
      rocks: this.rocks.map((r, i) => (r.alive ? -1 : i)).filter((i) => i >= 0).slice(0, 300),
      sc: this.score.points,
      tally: [...this.tally].map(([id, t]) => [id, t.kills, t.deaths]),
    };
  }
  applySync(s: Record<string, unknown>) {
    for (const row of (s.spawned as number[][]) ?? []) this.event(0, ["spawn", ...row]);
    for (const id of (s.dead as number[]) ?? []) {
      const f = this.foes[id];
      if (!f || !f.alive) continue;
      // Quietly gone: no blast, but what a target's end opens still opens.
      f.alive = false;
      if (f.kind !== "core") this.scene.remove(f.mesh);
      if (f.kind === "objective") {
        this.objectivesLeft--;
        if (this.objectivesLeft <= 0 && !this.mission.boss) this.openGate();
        if (this.objectivesLeft <= 0 && this.mission.boss && !this.coreOpen) {
          this.coreOpen = true;
          const where = new Vector3();
          this.boss!.core.getWorldPosition(where);
          const core = this.foe("core", new Object3D(), where, 120 + this.wings.size * 60, 40);
          core.mesh = this.boss!.core;
        }
      }
    }
    for (const i of (s.rocks as number[]) ?? []) if (this.rocks[i]) this.rocks[i]!.alive = false;
    if (typeof s.sc === "number") this.score.points = s.sc;
    for (const [id, k, d] of (s.tally as number[][]) ?? []) this.tally.set(id!, { kills: k!, deaths: d! });
  }

  // ---------- The picture ----------

  resize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * dpr);
  }

  /** Who the camera rides behind: me, or (while I'm gone) another pilot. */
  private watched(): { pos: Vector3; quat: Quaternion; speed: number } {
    if ((this.home || this.state === "dead") && this.role !== "solo") {
      for (const w of this.wings.values()) if (w.heard && !w.dead && !w.home) return w;
    }
    return this;
  }

  draw(dt: number) {
    const fwd = this.forward();
    this.ship.group.position.copy(this.pos);
    this.ship.group.quaternion.copy(this.quat);
    this.ship.group.visible = !this.cockpit && this.state !== "dead" && !this.home;
    // The camera rides behind and above, swinging after the ship; in the cockpit it is the ship.
    const view = this.watched();
    if (this.cockpit && view === this) {
      this.camera.position.copy(this.pos).add(new Vector3(0, 0.9, -3).applyQuaternion(this.quat));
      this.camera.quaternion.copy(this.quat);
    } else if (this.state !== "won" || view !== this) {
      const k = Math.min(1, dt * 6);
      this.camera.quaternion.slerp(view.quat, k);
      const behind = new Vector3(0, 5.5, 21 + (view.speed - 175) * 0.02).applyQuaternion(this.camera.quaternion);
      this.camera.position.copy(view.pos).add(behind);
      if (this.mission.biome !== "space") {
        const h = groundHeight(this.mission.biome, this.camera.position.x, this.camera.position.z) + 2;
        if (this.camera.position.y < h) this.camera.position.y = h;
      }
    } else this.camera.lookAt(this.pos);
    if (this.shake > 0 && !this.still) {
      this.camera.position.add(new Vector3((Math.random() - 0.5) * this.shake * 2, (Math.random() - 0.5) * this.shake * 2, 0).applyQuaternion(this.camera.quaternion));
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    const fov = 66 + Math.max(0, view.speed - 175) * 0.07;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3); this.camera.updateProjectionMatrix(); }

    // The sun's light rides with the ship, so its shadows are sharp near it; the sun itself, far off.
    const c = this.camera.position;
    this.sun.position.copy(view.pos).addScaledVector(this.sunDir, 1500);
    this.sun.target.position.copy(view.pos);
    this.sun.target.updateMatrixWorld();
    if (this.sunSprite) this.sunSprite.position.copy(c).addScaledVector(this.sunDir, 9000);
    for (const l of this.flashes) l.intensity *= Math.max(0, 1 - dt * 5);

    // The ships: flames with the throttle, lights blinking, vapour off the tips in a hard turn.
    const ships: { model: ShipModel; pos: Vector3; quat: Quaternion; speed: number; boost: boolean; trails: Ribbon[]; shown: boolean; pull: number }[] = [
      { model: this.ship, pos: this.pos, quat: this.quat, speed: this.speed, boost: this.boosting, trails: this.trails, shown: this.ship.group.visible || (this.cockpit && this.state === "flying"), pull: Math.max(Math.abs(this.roll), this.pitched) },
    ];
    for (const w of this.wings.values()) ships.push({ model: w.model, pos: w.pos, quat: w.quat, speed: w.speed, boost: w.boost, trails: w.trails, shown: w.model.group.visible, pull: 0.5 });
    for (const s of ships) {
      const hot = Math.min(1.5, s.speed / 220) + (s.boost ? 0.4 : 0);
      s.model.flame.uniforms.uTime!.value = this.time;
      s.model.flame.uniforms.uPower!.value = hot;
      for (const f of s.model.flames) f.scale.set(1, 1, 1 + hot * 3.2 + Math.random() * 0.5);
      for (const l of s.model.lights) l.visible = l.userData.strobe ? this.time % 1.2 < 0.08 : this.time % 1 < 0.6;
      const vapour = s.shown && (s.boost || s.pull > 0.55 || this.mission.biome === "space") ? Math.min(1, (s.boost ? 0.7 : 0) + (s.pull - 0.4) * 1.5 + (this.mission.biome === "space" ? 0.45 : 0)) : 0;
      s.model.tips.forEach((tip, i) => {
        const at = new Vector3(...tip).applyQuaternion(s.quat).add(s.pos);
        const side = new Vector3(0, 0.16, 0).applyQuaternion(s.quat);
        s.trails[i]!.push(at, side, Math.max(0, vapour) * (this.mission.biome === "space" ? 0.5 : 0.22));
      });
      if (s.shown && s.model === this.ship && !this.cockpit) {
        for (const f of s.model.flames) {
          const w = f.getWorldPosition(new Vector3());
          const back = new Vector3(0, 0, -1).applyQuaternion(s.quat).multiplyScalar(-40);
          this.fx.trail(w.x, w.y, w.z, back.x, back.y, back.z, hot * 0.5, false);
        }
      }
    }

    // The specks: streaks round the camera, longer the faster the ship goes.
    const dust = this.dust.geometry.getAttribute("position") as BufferAttribute;
    const streak = fwd.clone().multiplyScalar(-Math.max(0.6, (view.speed - 120) * 0.035));
    for (let i = 0; i < 400; i++) {
      let x = this.dustAt[i * 3]!, y = this.dustAt[i * 3 + 1]!, z = this.dustAt[i * 3 + 2]!;
      const wrap = (v: number, cv: number) => (v - cv > 150 ? v - 300 : v - cv < -150 ? v + 300 : v);
      x = wrap(x, c.x); y = wrap(y, c.y); z = wrap(z, c.z);
      this.dustAt[i * 3] = x; this.dustAt[i * 3 + 1] = y; this.dustAt[i * 3 + 2] = z;
      dust.setXYZ(i * 2, x, y, z);
      dust.setXYZ(i * 2 + 1, x + streak.x, y + streak.y, z + streak.z);
    }
    dust.needsUpdate = true;

    if (this.exitGate) {
      this.exitGate.children[0]!.rotation.z += dt * 0.6;
      this.exitGate.children[1]!.rotation.z -= dt * 1.1;
      const s = 1 + 0.03 * Math.sin(this.time * 5);
      this.exitGate.children[2]!.scale.set(s, s, 0.08);
    }
    this.ground?.tick(this.time);
    this.props?.tick(this.time);
    this.fx.tick(dt, c);
    const biome = this.mission.biome;
    this.debris.tick(dt, biome === "space" ? 0 : 60, (x, z) => (biome === "space" ? -1e9 : Math.max(groundHeight(biome, x, z), biome === "lava" ? LAVA_LEVEL : -1e9)), this.fx);
    this.myBolts.draw(this.shots.filter((s) => s.mine || s.seen === "ally"));
    this.theirBolts.draw(this.shots.filter((s) => !s.mine && s.seen !== "ally"));
    for (const w of this.waves) w.age += dt;
    this.waves = this.waves.filter((w) => w.age < w.life);
    this.flash[3] = Math.max(0, this.flash[3] - dt * 1.5);

    if (this.finish) this.finish.render(this.scene, this.camera, this.waves, this.flash, this.still);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Where a point is on the screen, 0 to 1 across and down, and whether it's in front. */
  project(at: Vector3): { x: number; y: number; front: boolean } {
    const v = at.clone().project(this.camera);
    const front = at.clone().sub(this.camera.position).dot(new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion)) > 0;
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2, front };
  }

  /** What the heads-up display shows. */
  hudTargets() {
    return this.foes.filter((f) => f.alive && (f.kind !== "core" || this.coreOpen)).map((f) => ({
      kind: f.kind,
      pos: f.kind === "objective" && this.mission.biome !== "space" ? f.pos.clone().add(new Vector3(0, 30, 0)) : f.pos,
      dist: f.pos.distanceTo(this.pos),
      locked: this.lockOn?.kind === "foe" && this.lockOn.foe === f ? this.lockTime : 0,
      hp: f.hp / f.max,
    }));
  }
  /** The other pilots, for the display: name, where, and whether friend or rival. */
  hudWings() {
    return [...this.wings.values()].filter((w) => w.heard && !w.dead && !w.home).map((w) => ({
      name: w.name,
      pos: w.pos,
      dist: w.pos.distanceTo(this.pos),
      rival: this.mode === "dogfight",
      locked: this.lockOn?.kind === "wing" && this.lockOn.wing === w ? this.lockTime : 0,
      hp: (w.hull + w.shield) / 200,
      colour: LIVERIES[w.slot]!,
    }));
  }
  /** Kills and losses, best first. */
  standings() {
    const ids = [this.me, ...this.wings.keys()];
    return ids.map((id) => ({ id, name: this.nameOf(id), me: id === this.me, ...(this.tally.get(id) ?? { kills: 0, deaths: 0 }) })).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }
  /** Where the sun is on the screen, if it can be seen. */
  sunOnScreen() {
    const at = this.camera.position.clone().addScaledVector(this.sunDir, 5000);
    const p = this.project(at);
    if (!p.front || p.x < -0.2 || p.x > 1.2 || p.y < -0.2 || p.y > 1.2) return null;
    if (this.mission.biome !== "space" && !this.clear(this.camera.position, this.camera.position.clone().addScaledVector(this.sunDir, 2500))) return null;
    return p;
  }
  rocketsIn() {
    return this.rockets.filter((r) => r.owner === "foe" && r.pilot === this.me).map((r) => r.pos);
  }
  gatePos() {
    return this.exitGate?.position ?? null;
  }
  forward() {
    return new Vector3(0, 0, -1).applyQuaternion(this.quat);
  }
  heightAbove() {
    return this.mission.biome === "space" ? Infinity : this.pos.y - groundHeight(this.mission.biome, this.pos.x, this.pos.z);
  }

  dispose() {
    this.finish?.dispose();
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as MeshStandardMaterial | MeshStandardMaterial[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
