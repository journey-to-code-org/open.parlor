// Skyrift's rules and its picture together: the ship and how it flies, everything that shoots at
// it, what its guns hit, and the scene that shows it all. One Game is one mission, flown once.
//
// The rules are stepped sixty times a second by the page (Skyrift.tsx); the picture is drawn as
// often as the screen asks. Distances are in metres, more or less; the ship is about 14 long.
import {
  ACESFilmicToneMapping,
  AmbientLight,
  CircleGeometry,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Euler,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
  type MeshStandardMaterial,
} from "three";
import { finish3d, type Finish3d, type Wave3d } from "../arcade/finish3d";
import { Bolts, Fx } from "./fx";
import { asteroidShapes, dreadnought, gate, makeKit, objective, playerShip, raider, sam, tank, turret, type Kit, type ShipModel } from "./models";
import { rng } from "./noise";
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
}
interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; mine: boolean }
interface Rocket { pos: Vector3; vel: Vector3; target: Foe | null; life: number; mine: boolean; mesh: Mesh; hp: number; smoke: number }
interface Rock { pos: Vector3; vel: Vector3; axis: Vector3; spin: number; angle: number; r: number; hp: number; shape: number; alive: boolean }
type PickKind = "shield" | "missiles" | "spread" | "repair";
interface Pick { pos: Vector3; kind: PickKind; mesh: Mesh; life: number }

export interface Score {
  points: number;
  kills: number;
  time: number;
  hull: number;
  accuracy: number;
}

export interface Art {
  sky: Texture | null;
  rock: Texture | null;
  hull: Texture | null;
}

export type State = "flying" | "won" | "dead";

const UP = new Vector3(0, 1, 0);
const tmp = new Vector3(), tmp2 = new Vector3(), tmp3 = new Vector3();
const tq = new Quaternion();

/** How a quality setting draws: ground detail and how big the picture is. */
export const QUALITY = { low: { ground: 160, scale: 0.6, glow: false }, medium: { ground: 240, scale: 0.85, glow: true }, high: { ground: 320, scale: 1, glow: true } } as const;
export type Quality = keyof typeof QUALITY;

export class Game {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 1, 14000);
  private renderer: WebGLRenderer;
  private finish: Finish3d | null = null;
  private kit: Kit;
  private ground: Ground | null = null;
  private fx: Fx;
  private myBolts = new Bolts(0x6af0ff, 4, 400, 0.45, 9);
  private theirBolts = new Bolts(0xff6a2a, 4, 500, 0.8, 7);
  private ship: ShipModel;
  private shadow: Mesh;
  private rocksMesh: InstancedMesh[] = [];
  private exitGate: Group | null = null;
  private boss: ReturnType<typeof dreadnought> | null = null;
  private dust: InstancedMesh;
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
  private shake = 0;
  lockOn: Foe | null = null;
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
  readonly score: Score = { points: 0, kills: 0, time: 0, hull: 100, accuracy: 0 };
  private fired = 0;
  private landed = 0;
  time = 0;
  cockpit = false;
  invert = false;
  private random: () => number;
  private still = false;

  constructor(canvas: HTMLCanvasElement, readonly mission: Mission, art: Art, quality: Quality) {
    this.random = rng(mission.seed * 101 + 5);
    this.renderer = new WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = SRGBColorSpace;
    if (QUALITY[quality].glow) this.finish = finish3d(this.renderer);
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const m = mission;
    for (const t of [art.hull, art.rock]) if (t) { t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; }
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
    const sun = new DirectionalLight(m.sun.colour, m.sun.power);
    sun.position.set(...m.sun.at).multiplyScalar(1000);
    this.scene.add(sun, new HemisphereLight(m.ambient.sky, m.ambient.ground, m.ambient.power), new AmbientLight(0xffffff, 0.08));

    if (m.biome !== "space") {
      this.ground = buildGround(m, art.rock, QUALITY[quality].ground);
      this.scene.add(this.ground.mesh, ...this.ground.extras);
    }
    if (m.biome === "lava") this.volcanoes = volcanoTops();

    this.fx = new Fx(this.scene);
    this.scene.add(this.myBolts.mesh, this.theirBolts.mesh);

    this.ship = playerShip(this.kit);
    this.scene.add(this.ship.group);
    this.shadow = new Mesh(new CircleGeometry(9, 20), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.visible = m.biome !== "space";
    this.scene.add(this.shadow);

    // Specks that rush past, so speed is felt even with nothing near.
    this.dust = new InstancedMesh(new CircleGeometry(0.18, 4), new MeshBasicMaterial({ color: m.biome === "space" ? 0xc8d8ff : 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }), 260);
    this.dust.frustumCulled = false;
    const mm = new Matrix4();
    for (let i = 0; i < 260; i++) this.dust.setMatrixAt(i, mm.makeTranslation((this.random() - 0.5) * 300, (this.random() - 0.5) * 300, (this.random() - 0.5) * 300));
    this.scene.add(this.dust);

    const start = startOf(m);
    this.pos.set(start.x, start.y, start.z);
    this.quat.setFromUnitVectors(new Vector3(0, 0, -1), new Vector3(start.dx, 0, start.dz));
    this.camera.position.copy(this.pos).add(new Vector3(0, 6, 24).applyQuaternion(this.quat));
    this.camera.quaternion.copy(this.quat);

    this.wavesLeft = m.foes.waves;
    this.objectivesLeft = m.objective.count;
    this.populate();
    this.say(m.boss ? "Destroy the six shield generators" : `Destroy the ${m.objective.count} ${m.objective.what}`, 5);
  }

  // ---------- Setting up ----------

  private foe(kind: FoeKind, mesh: Object3D, pos: Vector3, hp: number, radius: number, aim: Object3D | null = null): Foe {
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const f: Foe = { kind, pos: pos.clone(), quat: mesh.quaternion.clone(), speed: 0, hp, max: hp, radius, mesh, aim, cool: 5 + this.random() * 3, plan: pos.clone(), planFor: 0, along: 0, dir: 1, home: pos.clone(), alive: true, flash: 0, burst: 0 };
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

  private populate() {
    const m = this.mission, k = this.kit;
    if (m.boss) {
      this.boss = dreadnought(k);
      this.scene.add(this.boss.group);
      for (const [x, y, z] of this.boss.mounts) {
        const g = objective(k, "space", true);
        this.foe("objective", g, new Vector3(x, y, z), 40, 16);
      }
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
    for (let i = 0; i < m.foes.fighters; i++) this.spawnFighter(true);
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
        if (pos.distanceTo(new Vector3(start.x, start.y, start.z)) < 260) continue;
        if (m.boss && Math.abs(pos.x) < 400 && Math.abs(pos.y) < 300 && Math.abs(pos.z) < 900) continue;
        const r = this.random() < 0.08 ? 40 + this.random() * 50 : 6 + Math.pow(this.random(), 2) * 30;
        this.addRock(pos, new Vector3((this.random() - 0.5) * 8, (this.random() - 0.5) * 4, (this.random() - 0.5) * 8), r);
      }
    }
  }

  private addRock(pos: Vector3, vel: Vector3, r: number) {
    const shape = Math.floor(this.random() * Math.max(1, this.rocksMesh.length));
    const axis = new Vector3(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).normalize();
    const free = this.rocks.find((x) => !x.alive);
    const rock: Rock = { pos, vel, axis, spin: (this.random() - 0.5) * 0.8, angle: this.random() * 6, r, hp: Math.ceil(r / 6), shape, alive: true };
    if (free) Object.assign(free, rock);
    else this.rocks.push(rock);
  }

  private spawnFighter(atStart: boolean) {
    const m = this.mission;
    const g = raider(this.kit);
    let pos: Vector3;
    if (atStart) {
      const near = this.foes.filter((f) => f.kind === "objective");
      const base = near.length ? near[Math.floor(this.random() * near.length)]!.pos : new Vector3();
      pos = base.clone().add(new Vector3((this.random() - 0.5) * 600, 120 + this.random() * 200, (this.random() - 0.5) * 600));
    } else {
      // Ahead of the ship and off to a side, so they arrive in sight.
      const fwd = new Vector3(0, 0, -1).applyQuaternion(this.quat);
      pos = this.pos.clone().addScaledVector(fwd, 1300).add(new Vector3((this.random() - 0.5) * 900, 150 + this.random() * 200, (this.random() - 0.5) * 900));
    }
    if (m.biome !== "space") pos.y = Math.min(m.ceiling - 40, Math.max(pos.y, groundHeight(m.biome, pos.x, pos.z) + 90));
    const f = this.foe("fighter", g, pos, 3, 7);
    // Waves arrive already hunting.
    f.speed = atStart ? 140 : 240;
    f.quat.setFromEuler(new Euler(0, this.random() * Math.PI * 2, 0));
    f.cool = 2 + this.random() * 2;
  }

  // ---------- Each step ----------

  say(text: string, seconds = 3) {
    this.messages.push({ text, until: this.time + seconds });
  }

  /** Damage to the ship: the shield takes it first. */
  private hurt(much: number) {
    if (this.state !== "flying") return;
    this.sinceHit = 0;
    const onShield = Math.min(this.shield, much);
    this.shield -= onShield;
    this.hull -= (much - onShield) * 1;
    this.shake = Math.min(1.4, this.shake + much * 0.04);
    this.flash = onShield >= much ? [0.3, 0.7, 1, 0.18] : [1, 0.15, 0.1, 0.3];
    this.sounds.push({ type: "hurt", much });
    if (this.hull <= 0) {
      this.hull = 0;
      this.state = "dead";
      this.fx.blast(this.pos.x, this.pos.y, this.pos.z, 10);
      this.waves.push({ x: this.pos.x, y: this.pos.y, z: this.pos.z, r: 120, power: 1.4, age: 0, life: 1.2 });
      this.ship.group.visible = false;
      this.sounds.push({ type: "dead" });
      this.endIn = 2.5;
    }
  }

  private kill(f: Foe) {
    if (!f.alive) return;
    f.alive = false;
    this.scene.remove(f.mesh);
    const big = f.kind === "objective" ? 24 : f.kind === "core" ? 60 : f.kind === "fighter" ? 6 : 9;
    this.fx.blast(f.pos.x, f.pos.y + (f.kind === "objective" && this.mission.biome !== "space" ? 30 : 0), f.pos.z, big);
    this.waves.push({ x: f.pos.x, y: f.pos.y, z: f.pos.z, r: big * 8, power: big > 10 ? 1.2 : 0.6, age: 0, life: 1 });
    this.sounds.push({ type: "boom", size: big, far: f.pos.distanceTo(this.pos) });
    this.score.kills++;
    this.score.points += { fighter: 150, turret: 100, tank: 120, sam: 140, objective: 500, core: 3000 }[f.kind];
    if (this.lockOn === f) { this.lockOn = null; this.lockTime = 0; }
    if (f.kind === "objective") {
      this.objectivesLeft--;
      this.sounds.push({ type: "objective" });
      this.drop(f.pos, this.random() < 0.5 ? "shield" : "missiles");
      if (this.objectivesLeft > 0) this.say(`${this.mission.boss ? "Generator" : "Target"} down. ${this.objectivesLeft} to go`, 3);
      else if (this.mission.boss) {
        this.coreOpen = true;
        this.say("The reactor is open. Hit the core!", 5);
        const c = this.boss!.core;
        const at = new Vector3();
        c.getWorldPosition(at);
        const core = this.foe("core", new Object3D(), at, 120, 40);
        core.mesh = c; // the boss's own core is what is shown; it isn't added twice
        this.sounds.push({ type: "gate" });
      } else this.openGate();
    } else if (f.kind === "core") {
      // The flagship goes up in a chain of blasts.
      this.boss!.core.visible = false;
      for (let i = 0; i < 14; i++) setTimeout(() => {
        const p = new Vector3((Math.random() - 0.5) * 300, (Math.random() - 0.3) * 120, (Math.random() - 0.5) * 1000);
        this.fx.blast(p.x, p.y, p.z, 30 + Math.random() * 30);
        this.waves.push({ x: p.x, y: p.y, z: p.z, r: 400, power: 1.4, age: 0, life: 1.3 });
        this.sounds.push({ type: "boom", size: 50, far: p.distanceTo(this.pos) });
      }, i * 180);
      this.flash = [1, 0.9, 0.7, 0.6];
      this.finishMission(3);
    } else if (this.random() < (f.kind === "fighter" ? 0.18 : 0.12)) {
      const r = this.random();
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
    if (this.state !== "flying") return;
    this.state = "won";
    this.endIn = after;
    this.score.points += Math.round(this.hull * 20 + Math.max(0, 600 - this.time) * 5);
    this.sounds.push({ type: "win" });
  }

  /** True once the mission is over and its end has been shown long enough. */
  get over() {
    return this.state !== "flying" && this.endIn <= 0;
  }

  private drop(at: Vector3, kind: PickKind) {
    const colour = { shield: 0x5ab4ff, missiles: 0xffc23a, spread: 0x6aff8a, repair: 0xff5a7a }[kind];
    const mesh = new Mesh(new CircleGeometry(4, 6), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(3), toneMapped: false, transparent: true, side: 2 }));
    const pos = at.clone();
    if (this.mission.biome !== "space") pos.y = Math.max(pos.y + 20, groundHeight(this.mission.biome, pos.x, pos.z) + 20);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.picks.push({ pos, kind, mesh, life: 25 });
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
    const dt = DT, m = this.mission;
    this.time += dt;
    if (this.state === "flying") this.score.time = this.time;
    if (this.endIn > 0) this.endIn -= dt;
    this.sounds.length = 0;
    for (let i = this.messages.length - 1; i >= 0; i--) if (this.messages[i]!.until < this.time) this.messages.splice(i, 1);

    if (this.state === "flying") this.fly(input, dt);
    else if (this.state === "won") {
      // Through the gate and away, climbing.
      this.speed += 300 * dt;
      const fwdNow = new Vector3(0, 0, -1).applyQuaternion(this.quat);
      if (this.mission.biome !== "space" && fwdNow.y < 0.35) { tq.setFromAxisAngle(new Vector3(1, 0, 0), dt * 0.8); this.quat.multiply(tq); }
      if (this.mission.biome !== "space") this.pos.y = Math.max(this.pos.y, groundHeight(this.mission.biome, this.pos.x, this.pos.z) + 10);
      this.pos.addScaledVector(new Vector3(0, 0, -1).applyQuaternion(this.quat), this.speed * dt);
    }

    this.moveFoes(dt);
    this.moveShots(dt);
    this.moveRockets(dt);
    this.moveRocks(dt);
    this.movePicks(dt);

    // More fighters, while there are waves left and few in the air.
    if (this.state === "flying" && this.wavesLeft > 0) {
      this.waveCool -= dt;
      const flying = this.foes.filter((f) => f.alive && f.kind === "fighter").length;
      if (this.waveCool <= 0 && flying < 5) {
        this.wavesLeft--;
        this.waveCool = 35;
        const n = 3 + Math.floor((this.mission.foes.waves - this.wavesLeft) / 2);
        for (let i = 0; i < n; i++) this.spawnFighter(false);
        this.say("Raiders inbound", 2.5);
        this.sounds.push({ type: "warn" });
      }
    }
    // Volcanoes throw fire.
    for (const v of this.volcanoes) if (Math.random() < 0.4) this.fx.ember(v.x + (Math.random() - 0.5) * 30, v.y, v.z + (Math.random() - 0.5) * 30);
    // The gate: flown through.
    if (this.exitGate && this.state === "flying" && this.pos.distanceTo(this.exitGate.position) < 62) {
      this.say("Mission complete", 4);
      this.flash = [0.5, 0.9, 1, 0.5];
      this.finishMission(2.5);
    }
    if (this.state === "flying") this.score.hull = Math.round(this.hull);
    this.score.accuracy = this.fired ? Math.round((this.landed / this.fired) * 100) : 0;
    void m;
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
    // A turn is part yaw, part pitch in the bank, so the nose swings about the world's up.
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

    // Speed: steady, faster on boost while the fuel lasts, slower on the brake.
    const boosting = input.boost && this.fuel > 2 && !input.brake;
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
        const nose = into;
        if (this.scrapeCool <= 0) {
          this.hurt(h >= LAVA_LEVEL || m.biome !== "lava" ? 4 + this.speed * 0.03 + nose * 30 : 18);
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
      // The shadow, on the ground below.
      this.shadow.position.set(this.pos.x, h + 0.6, this.pos.z);
      const above = this.pos.y - h;
      this.shadow.visible = above < 260;
      (this.shadow.material as MeshBasicMaterial).opacity = 0.42 * Math.max(0, 1 - above / 260);
      this.shadow.scale.setScalar(1 + above / 120);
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
    if (input.fire && !this.overheated && this.gunCool <= 0) {
      this.gunCool = 0.085;
      const gun = this.ship.guns[this.gunSide++ % 2]!;
      const at = new Vector3(...gun).applyQuaternion(this.quat).add(this.pos);
      const spread = this.spread > 0 ? [-0.035, 0, 0.035] : [0];
      for (const s of spread) {
        const dir = fwd.clone().addScaledVector(tmp2.set(1, 0, 0).applyQuaternion(this.quat), s).normalize();
        // The two guns meet a little way ahead, where the sight is.
        dir.addScaledVector(tmp2.set(-gun[0], 0, 0).applyQuaternion(this.quat), 1 / 500).normalize();
        const v = 1200 + this.speed;
        this.shots.push({ x: at.x, y: at.y, z: at.z, vx: dir.x * v, vy: dir.y * v, vz: dir.z * v, life: 1.1, dmg: 1, mine: true });
        this.fired++;
      }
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
      const mesh = new Mesh(new CircleGeometry(1.2, 6), new MeshBasicMaterial({ color: new Color(0xffe0a0).multiplyScalar(4), toneMapped: false }));
      this.scene.add(mesh);
      const at = new Vector3(0, -1.5, 0).applyQuaternion(this.quat).add(this.pos);
      this.rockets.push({ pos: at, vel: fwd.clone().multiplyScalar(this.speed + 120), target: this.lockTime >= 1 ? this.lockOn : null, life: 5, mine: true, mesh, hp: 1, smoke: 0 });
      this.sounds.push({ type: "missile" });
    }

    // The engines' fire.
    const hot = Math.min(1.4, this.speed / 240);
    for (const f of this.ship.flames) {
      f.scale.set(1, 1, 0.8 + hot * 1.8 + Math.random() * 0.4);
      const w = f.getWorldPosition(new Vector3());
      const back = fwd.clone().multiplyScalar(-40);
      if (!this.cockpit) this.fx.trail(w.x, w.y, w.z + 0, back.x, back.y, back.z, hot * 0.6, false);
    }
  }

  private updateLock(dt: number, fwd: Vector3) {
    let best: Foe | null = null, bestCos = Math.cos(0.2);
    for (const f of this.foes) {
      if (!f.alive) continue;
      const to = tmp2.copy(f.pos).sub(this.pos);
      const d = to.length();
      if (d > 1800 || d < 30) continue;
      const c = to.divideScalar(d).dot(fwd);
      // Things that matter more are favoured when near the sight.
      const want = c + (f.kind === "objective" || f.kind === "core" ? 0.01 : 0);
      if (want > bestCos) { bestCos = want; best = f; }
    }
    if (best && best === this.lockOn) {
      const was = this.lockTime;
      this.lockTime = Math.min(1.2, this.lockTime + dt * 1.6);
      if (was < 1 && this.lockTime >= 1) this.sounds.push({ type: "locked" });
      else if (this.lockTime < 1 && (this.lockBeep -= dt) <= 0) { this.lockBeep = 0.16; this.sounds.push({ type: "lock" }); }
    } else {
      this.lockOn = best;
      this.lockTime = 0;
    }
  }

  private shoot(from: Vector3, at: Vector3, speed: number, dmg: number, lead: boolean, wobble: number) {
    const aim = at.clone();
    if (lead) {
      const t = from.distanceTo(at) / speed;
      aim.addScaledVector(new Vector3(0, 0, -1).applyQuaternion(this.quat), this.speed * t * 0.85);
    }
    aim.add(new Vector3((Math.random() - 0.5) * wobble, (Math.random() - 0.5) * wobble, (Math.random() - 0.5) * wobble));
    const dir = aim.sub(from).normalize().multiplyScalar(speed);
    this.shots.push({ x: from.x, y: from.y, z: from.z, vx: dir.x, vy: dir.y, vz: dir.z, life: 2.4, dmg, mine: false });
    this.sounds.push({ type: "foeShot", far: from.distanceTo(this.pos) });
  }

  private moveFoes(dt: number) {
    const m = this.mission, alive = this.state === "flying";
    for (const f of this.foes) {
      if (!f.alive) continue;
      if (f.flash > 0) f.flash -= dt;
      const to = tmp.copy(this.pos).sub(f.pos);
      const dist = to.length();
      f.cool -= dt;
      if (f.kind === "fighter") {
        // Chase the ship, break away when too close, come round again.
        f.planFor -= dt;
        // Far off and not yet seen: they patrol round where they started. Once near, they hunt.
        const hunting = dist < 1700 || f.speed > 200;
        if (f.planFor <= 0 && !hunting) {
          f.plan.copy(f.home).add(new Vector3(Math.cos(this.time * 0.3 + f.home.x) * 400, 0, Math.sin(this.time * 0.3 + f.home.x) * 400));
          f.planFor = 1;
        } else if (f.planFor <= 0) {
          if (dist < 160 || (dist < 400 && Math.random() < 0.3)) {
            f.plan.copy(f.pos).add(new Vector3((Math.random() - 0.5) * 900, (Math.random() - 0.2) * 300, (Math.random() - 0.5) * 900));
            f.planFor = 2 + Math.random() * 1.5;
          } else {
            f.plan.copy(this.pos).addScaledVector(new Vector3(0, 0, -1).applyQuaternion(this.quat), Math.min(400, dist * 0.4));
            f.planFor = 0.4;
          }
        }
        if (!alive) f.plan.copy(f.pos).add(new Vector3(0, 100, -400).applyQuaternion(f.quat));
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
        // Bank into the turn, for the look of it.
        const side = new Vector3(1, 0, 0).applyQuaternion(f.quat).dot(want);
        f.mesh.quaternion.copy(f.quat).multiply(tq.setFromAxisAngle(new Vector3(0, 0, 1), -side * 1.1));
        f.mesh.position.copy(f.pos);
        if (Math.random() < 0.5) {
          const back = new Vector3(0, 0, 4).applyQuaternion(f.quat).add(f.pos);
          this.fx.trail(back.x, back.y, back.z, -fwd.x * 30, -fwd.y * 30, -fwd.z * 30, 0.8, true);
        }
        if (alive && f.cool <= 0 && dist < 750 && fwd.dot(to.clone().normalize()) > 0.96) {
          f.cool = 0.35 + Math.random() * 0.5;
          this.shoot(new Vector3(0, 0, -5).applyQuaternion(f.quat).add(f.pos), this.pos, 750, 3.5, true, 18);
        }
        // Rammed.
        if (alive && dist < f.radius + 6) { this.hurt(25); this.kill(f); }
      } else if (f.kind === "turret" || f.kind === "tank" || f.kind === "sam") {
        if (f.kind === "tank") {
          // Drive along the canyon, or round where it started.
          if (m.biome === "desert") {
            f.along += (f.dir * 9 * dt) / 1500;
            const p = canyonAt(f.along);
            const nx = p.x + Math.sin(f.along * 23) * 25, nz = p.z + Math.cos(f.along * 23) * 25;
            const heading = Math.atan2(-(nx - f.pos.x), -(nz - f.pos.z));
            f.pos.set(nx, groundHeight(m.biome, nx, nz), nz);
            f.mesh.rotation.y = heading;
          } else {
            f.along += dt * 0.06 * f.dir;
            const nx = f.home.x + Math.cos(f.along) * 120, nz = f.home.z + Math.sin(f.along) * 120;
            const heading = Math.atan2(-(nx - f.pos.x), -(nz - f.pos.z));
            f.pos.set(nx, Math.max(groundHeight(m.biome, nx, nz), m.biome === "lava" ? LAVA_LEVEL : -1e9), nz);
            f.mesh.rotation.y = heading;
          }
          f.mesh.position.copy(f.pos);
        }
        if (this.boss && f.kind === "turret") {
          // On the flagship: turn with nothing, it doesn't move.
        }
        // The head turns to the ship.
        if (f.aim && dist < 2000) {
          const local = f.mesh.worldToLocal(this.pos.clone());
          f.aim.rotation.y = Math.atan2(-local.x, -local.z);
          if (f.kind !== "tank") f.aim.rotation.x = Math.atan2(local.y - f.aim.position.y, Math.hypot(local.x, local.z)) * (f.kind === "sam" ? 0.7 : 1);
        }
        const muzzle = f.pos.clone().add(new Vector3(0, f.kind === "tank" ? 5 : 7, 0).multiply(f.mesh.scale));
        if (alive && f.cool <= 0 && dist < (f.kind === "sam" ? 1500 : 950) && this.clear(muzzle, this.pos)) {
          if (f.kind === "sam") {
            f.cool = 5 + Math.random() * 3;
            const mesh = new Mesh(new CircleGeometry(1.4, 6), new MeshBasicMaterial({ color: new Color(0xff7a3a).multiplyScalar(4), toneMapped: false }));
            this.scene.add(mesh);
            this.rockets.push({ pos: muzzle.clone(), vel: new Vector3(0, 220, 0).add(to.clone().normalize().multiplyScalar(120)), target: null, life: 7, mine: false, mesh, hp: 1, smoke: 0 });
            this.sounds.push({ type: "missile" });
            this.say("Missile launch!", 1.5);
          } else if (f.kind === "tank") {
            f.cool = 2.2 + Math.random() * 1.5;
            this.shoot(muzzle, this.pos, 520, 7, true, 25);
          } else {
            // Turrets fire in bursts.
            f.burst = f.burst > 0 ? f.burst - 1 : 3;
            f.cool = f.burst > 0 ? 0.16 : 1.6 + Math.random();
            this.shoot(muzzle, this.pos, 680, 4, true, 22);
          }
        }
      } else if (f.kind === "objective") {
        const pulse = f.mesh.userData.pulse as MeshBasicMaterial | undefined;
        if (pulse) pulse.color.setRGB(4, 3, 0.8).multiplyScalar(0.6 + 0.4 * Math.sin(this.time * 4 + f.pos.x));
        if (m.biome === "space" && !this.boss) f.mesh.rotation.y += dt * 0.4;
        if (m.biome === "space" && !this.boss) f.mesh.rotation.x += dt * 0.15;
        if (m.biome === "ice") f.mesh.children[4] && (f.mesh.children[4]!.rotation.z += dt * 1.2);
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

  private hitFoe(f: Foe, dmg: number, at: Vector3) {
    if (f.kind === "core" && !this.coreOpen) return;
    f.hp -= dmg;
    f.flash = 0.12;
    this.fx.spark(at.x, at.y, at.z, "cyan");
    this.sounds.push({ type: "hit" });
    if (f.hp <= 0) this.kill(f);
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
        this.fx.spark(s.x, s.y, s.z, s.mine ? "cyan" : "orange");
        if (s.mine) for (const f of this.foes) if (f.alive && f.pos.distanceTo(p) < f.radius + 12) { this.hitFoe(f, s.dmg, p); this.landed++; break; }
        continue;
      }
      if (s.mine) {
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
        if (!gone) for (const r of this.rockets) {
          if (!r.mine && r.pos.distanceToSquared(p) < 64) { r.hp = 0; gone = true; break; }
        }
      } else {
        const dx = s.x - this.pos.x, dy = s.y - this.pos.y, dz = s.z - this.pos.z;
        if (this.state === "flying" && dx * dx + dy * dy + dz * dz < 36) {
          this.hurt(s.dmg);
          this.fx.spark(s.x, s.y, s.z, "orange");
          gone = true;
        }
      }
      if (!gone && this.rocks.length) {
        for (const r of this.rocks) {
          if (!r.alive) continue;
          const dx = s.x - r.pos.x, dy = s.y - r.pos.y, dz = s.z - r.pos.z;
          if (dx * dx + dy * dy + dz * dz < r.r * r.r * 0.8) {
            this.fx.spark(s.x, s.y, s.z, "rock");
            if (s.mine) this.hitRock(r, s.dmg);
            gone = true;
            break;
          }
        }
      }
      if (!gone) keep.push(s);
    }
    this.shots = keep;
  }

  private hitRock(r: Rock, dmg: number) {
    r.hp -= dmg;
    if (r.hp > 0) return;
    r.alive = false;
    this.fx.blast(r.pos.x, r.pos.y, r.pos.z, Math.min(20, r.r * 0.5));
    this.sounds.push({ type: "boom", size: r.r * 0.4, far: r.pos.distanceTo(this.pos) });
    this.score.points += Math.round(5 + r.r);
    // A big rock breaks into smaller ones.
    if (r.r > 16) {
      for (let i = 0; i < 3; i++) {
        const v = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(20 + Math.random() * 25);
        this.addRock(r.pos.clone().addScaledVector(v, r.r * 0.03), v.add(r.vel), r.r * (0.38 + Math.random() * 0.15));
      }
    }
    if (Math.random() < 0.05) this.drop(r.pos, Math.random() < 0.5 ? "missiles" : "shield");
  }

  private moveRockets(dt: number) {
    const keep: Rocket[] = [];
    for (const r of this.rockets) {
      r.life -= dt;
      // Steer toward the target: the player's toward what was locked, theirs toward the ship.
      const target = r.mine ? (r.target && r.target.alive ? r.target.pos : null) : this.state === "flying" ? this.pos : null;
      const speed = r.vel.length();
      const top = r.mine ? 900 : 360;
      const v = r.vel.clone().normalize();
      if (target) {
        const want = target.clone().sub(r.pos).normalize();
        const angle = v.angleTo(want);
        const most = (r.mine ? 3.4 : 1.25) * dt;
        if (angle > 1e-4) v.lerp(want, Math.min(1, most / angle)).normalize();
      }
      r.vel.copy(v.multiplyScalar(Math.min(top, speed + (r.mine ? 700 : 160) * dt)));
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      r.mesh.lookAt(this.camera.position);
      if ((r.smoke -= dt) <= 0) { r.smoke = 0.02; this.fx.puff(r.pos.x, r.pos.y, r.pos.z); }
      let done = r.life <= 0 || r.hp <= 0;
      if (!r.mine && this.state === "flying") {
        this.incoming = Math.min(this.incoming, 0);
        if (r.pos.distanceTo(this.pos) < 9) { this.hurt(14); done = true; }
      }
      if (r.mine) {
        for (const f of this.foes) {
          if (!f.alive) continue;
          const reach = f.radius + 6;
          const cy = f.kind === "objective" && this.mission.biome !== "space" ? Math.max(f.pos.y, Math.min(f.pos.y + 60, r.pos.y)) : f.pos.y;
          if (tmp.set(f.pos.x, cy, f.pos.z).distanceTo(r.pos) < reach) {
            this.hitFoe(f, 8, r.pos);
            // The blast hurts things near.
            for (const g of this.foes) if (g !== f && g.alive && g.pos.distanceTo(r.pos) < 45) this.hitFoe(g, 3, g.pos);
            done = true;
            break;
          }
        }
        for (const k of this.rocks) if (k.alive && k.pos.distanceTo(r.pos) < k.r) { this.hitRock(k, 6); done = true; break; }
      }
      if (this.mission.biome !== "space" && groundHeight(this.mission.biome, r.pos.x, r.pos.z) > r.pos.y) done = true;
      if (done) {
        this.fx.blast(r.pos.x, r.pos.y, r.pos.z, 6);
        this.sounds.push({ type: "boom", size: 6, far: r.pos.distanceTo(this.pos) });
        this.scene.remove(r.mesh);
      } else keep.push(r);
    }
    this.rockets = keep;
    if (this.rockets.some((r) => !r.mine)) this.incoming = 0;
    else this.incoming += dt;
  }

  private moveRocks(dt: number) {
    if (!this.rocks.length) return;
    const counts = this.rocksMesh.map(() => 0);
    const mat = new Matrix4(), q = new Quaternion(), s = new Vector3();
    for (const r of this.rocks) {
      if (!r.alive) continue;
      r.pos.addScaledVector(r.vel, dt);
      r.angle += r.spin * dt;
      // The ship hitting a rock.
      if (this.state === "flying") {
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
            this.hitRock(r, r.r > 30 ? 1 : 3);
          }
        }
      }
      const im = this.rocksMesh[r.shape]!;
      const n = counts[r.shape]!;
      if (n >= im.instanceMatrix.count) continue;
      q.setFromAxisAngle(r.axis, r.angle);
      mat.compose(r.pos, q, s.setScalar(r.r));
      im.setMatrixAt(n, mat);
      counts[r.shape] = n + 1;
    }
    this.rocksMesh.forEach((im, i) => { im.count = counts[i]!; im.instanceMatrix.needsUpdate = true; });
  }

  private movePicks(dt: number) {
    const keep: Pick[] = [];
    for (const p of this.picks) {
      p.life -= dt;
      const d = p.pos.distanceTo(this.pos);
      if (d < 120 && this.state === "flying") p.pos.lerp(this.pos, Math.min(1, dt * 4));
      p.mesh.position.copy(p.pos);
      p.mesh.lookAt(this.camera.position);
      p.mesh.rotateZ(this.time * 3);
      p.mesh.scale.setScalar(1 + 0.2 * Math.sin(this.time * 8));
      if (d < 14 && this.state === "flying") {
        this.sounds.push({ type: "pickup" });
        if (p.kind === "shield") { this.shield = Math.min(100, this.shield + 50); this.say("Shield recharged", 1.5); }
        else if (p.kind === "missiles") { this.missiles = Math.min(24, this.missiles + 4); this.say("+4 missiles", 1.5); }
        else if (p.kind === "spread") { this.spread = 18; this.say("Spread guns!", 1.5); }
        else { this.hull = Math.min(100, this.hull + 25); this.say("Hull repaired", 1.5); }
        this.scene.remove(p.mesh);
        continue;
      }
      if (p.life <= 0) { this.scene.remove(p.mesh); continue; }
      keep.push(p);
    }
    this.picks = keep;
  }

  // ---------- The picture ----------

  resize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * dpr);
  }

  draw(dt: number) {
    // The camera rides behind and above, swinging after the ship; in the cockpit it is the ship.
    const fwd = new Vector3(0, 0, -1).applyQuaternion(this.quat);
    this.ship.group.position.copy(this.pos);
    this.ship.group.quaternion.copy(this.quat);
    this.ship.group.visible = !this.cockpit && this.state !== "dead";
    if (this.cockpit) {
      this.camera.position.copy(this.pos).add(new Vector3(0, 0.9, -3).applyQuaternion(this.quat));
      this.camera.quaternion.copy(this.quat);
    } else if (this.state !== "won") {
      const k = Math.min(1, dt * 6);
      tq.copy(this.quat);
      this.camera.quaternion.slerp(tq, k);
      const behind = new Vector3(0, 5.5 - this.roll * 0, 21 + (this.speed - 175) * 0.02).applyQuaternion(this.camera.quaternion);
      this.camera.position.copy(this.pos).add(behind);
      // Never under the ground.
      if (this.mission.biome !== "space") {
        const h = groundHeight(this.mission.biome, this.camera.position.x, this.camera.position.z) + 2;
        if (this.camera.position.y < h) this.camera.position.y = h;
      }
    } else {
      // Watched from behind as it goes through.
      this.camera.lookAt(this.pos);
    }
    if (this.shake > 0 && !this.still) {
      this.camera.position.add(new Vector3((Math.random() - 0.5) * this.shake * 2, (Math.random() - 0.5) * this.shake * 2, 0).applyQuaternion(this.camera.quaternion));
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    const fov = 66 + Math.max(0, this.speed - 175) * 0.07;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3); this.camera.updateProjectionMatrix(); }

    // The specks: always round the camera, carried past.
    const mm = new Matrix4(), p = new Vector3(), c = this.camera.position;
    for (let i = 0; i < 260; i++) {
      this.dust.getMatrixAt(i, mm);
      p.setFromMatrixPosition(mm);
      p.addScaledVector(fwd, -this.speed * dt * 0.0);
      for (const axis of ["x", "y", "z"] as const) {
        const d = p[axis] - c[axis];
        if (d > 150) p[axis] -= 300;
        else if (d < -150) p[axis] += 300;
      }
      mm.makeTranslation(p.x, p.y, p.z);
      mm.multiply(new Matrix4().makeRotationFromQuaternion(this.camera.quaternion));
      this.dust.setMatrixAt(i, mm);
    }
    this.dust.instanceMatrix.needsUpdate = true;

    if (this.exitGate) {
      this.exitGate.children[0]!.rotation.z += dt * 0.6;
      this.exitGate.children[1]!.rotation.z -= dt * 1.1;
      const s = 1 + 0.03 * Math.sin(this.time * 5);
      this.exitGate.children[2]!.scale.set(s, s, 0.08);
    }
    this.ground?.tick(this.time);
    this.fx.tick(dt);
    this.myBolts.draw(this.shots.filter((s) => s.mine));
    this.theirBolts.draw(this.shots.filter((s) => !s.mine));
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
      locked: f === this.lockOn ? this.lockTime : 0,
      hp: f.hp / f.max,
    }));
  }
  rocketsIn() {
    return this.rockets.filter((r) => !r.mine).map((r) => r.pos);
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
