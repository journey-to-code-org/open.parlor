// Riftrunner's rules and its picture together. The ship flies on rails down -Z, seen from high
// behind and to the side (or, in the chase view, from right behind). It moves only across and up
// and down; the course (course.ts) comes at it: holes in walls, beams, pillars, rocks, vents, rings,
// and raiders in the air and on the ground. At the end of each stage a boss keeps pace ahead of the
// ship until every part of it is shot off.
//
// Stepped sixty times a second by the page (Riftrunner.tsx); drawn as often as the screen asks.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { finish3d, type Finish3d, type Wave3d } from "../arcade/finish3d";
import type { Input, Sound } from "../skyrift/game";
import { asteroidShapes, makeKit, playerShip, type Kit, type ShipModel } from "../skyrift/models";
import { Bolts, Debris, Fx, Ribbon } from "../skyrift/fx";
import { rng } from "../skyrift/noise";
import { arenaOf, buildCourse, halfWidth, LANE_X, MAX_Y, MIN_Y, type Course, type FoeKind, type Piece, type PickKind, type Stage } from "./course";
import { Floor, groundAt } from "./floor";
import { bossModel, fade, fighterModel, gateModel, laserModel, looksFor, mineModel, pickupModel, pillarModel, ringModel, sam, tank, turret, ventModel, type BossModel, type BossPart, type Looks } from "./parts";

export const DT = 1 / 60;
export type { Input, Sound };

export const QUALITY = {
  low: { floor: 0.55, scale: 0.65, glow: false, shadows: 0 },
  medium: { floor: 0.8, scale: 0.85, glow: true, shadows: 0 },
  high: { floor: 1, scale: 1, glow: true, shadows: 2048 },
} as const;
export type Quality = keyof typeof QUALITY;

export interface Art {
  sky: Texture | null;
  rock: Texture | null;
  hull: Texture | null;
  fire: Texture | null;
  smoke: Texture | null;
}

export type View = "iso" | "chase";
export type State = "flying" | "won" | "dead";

export interface Score { points: number; kills: number; rings: number; time: number; accuracy: number; best: number }

interface Foe {
  kind: FoeKind;
  pos: Vector3;
  vel: Vector3;
  hp: number;
  max: number;
  r: number;
  mesh: Object3D;
  aim: Object3D | null;
  cool: number;
  /** A fighter's part in its pass: coming in, keeping pace in front, or going. */
  phase: "in" | "hold" | "out";
  t: number;
  hold: number;
  home: number;
  alive: boolean;
  flash: number;
  /** Shot from the ground (a turret, tank or battery), not in the air. */
  ground: boolean;
}
interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number }
interface Rocket { pos: Vector3; vel: Vector3; life: number; mesh: Mesh; mine: boolean; foe: Foe | null; part: BossPart | null; smoke: number }
interface Thing { piece: Piece; mesh: Object3D; alive: boolean; hit: number; hp: number; spin?: Vector3; drift?: Vector3 }

interface Boss {
  model: BossModel;
  phase: "arrive" | "fight" | "open" | "dying";
  t: number;
  /** How far ahead of the ship it keeps. */
  ahead: number;
  x: number;
  partCool: number[];
  waveIn: number;
  hp: number;
  max: number;
}

const tmp = new Vector3(), tmp2 = new Vector3();
const R = () => Math.random() * 2 - 1;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Points for each kind of kill. */
const WORTH: Record<FoeKind, number> = { fighter: 150, turret: 200, tank: 250, sam: 300, mine: 80 };
const HP: Record<FoeKind, number> = { fighter: 3, turret: 6, tank: 7, sam: 7, mine: 2 };
export const MAX_MISSILES = 6;
export const LIVES = 3;

export class Game {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(36, 1, 6, 6000);
  readonly renderer: WebGLRenderer;
  readonly course: Course;
  readonly stage: Stage;
  private finish: Finish3d | null = null;
  private still: boolean;
  private kit: Kit;
  private looks: Looks;
  private floor: Floor;
  private fx: Fx;
  private debris: Debris;
  private myBolts = new Bolts(0x7ae8ff, 3.2, 300, 0.7, 9);
  private theirBolts = new Bolts(0xff6a3a, 3.4, 300, 1.4, 6);
  private ship: ShipModel;
  private trails: Ribbon[];
  private shadow: Mesh;
  private drop: Mesh;
  private sun: DirectionalLight;
  private flashes: PointLight[] = [];
  private waves: Wave3d[] = [];
  private flashRGBA: [number, number, number, number] = [1, 1, 1, 0];
  private rockShapes = asteroidShapes();
  private random: () => number;

  // The ship.
  readonly pos = new Vector3(0, 50, 0);
  private vx = 0;
  private vy = 0;
  speed: number;
  bank = 0;
  hull = 100;
  shield = 100;
  private shieldWait = 0;
  private hurtFor = 0;
  lives = LIVES;
  /** Down and waiting to come back, for this long. */
  respawnIn = 0;
  rolling = 0;
  private rollDir = 1;
  rollCool = 0;
  /** Just back after a loss: nothing can hurt the ship for this long. */
  private safe = 0;
  spread = 0;
  missiles = MAX_MISSILES;
  private missileCharge = 0;
  private missileWas = false;
  private firing: { at: number; foe: Foe | null; part: BossPart | null }[] = [];
  readonly locks: (Foe | BossPart)[] = [];
  private lockScan = 0;
  private gunCool = 0;
  private gunSide = 0;
  private scrapeCool = 0;
  boosting = false;
  invert = false;
  view: View = "iso";
  /** Leave the camera where it has been put (for stills and tests). */
  holdCamera = false;
  shake = 0;

  // The world.
  private next = 0;
  /** Waves of fighters within sight, waiting for the ship to reach them. */
  private waiting: Extract<Piece, { kind: "foe" }>[] = [];
  private things: Thing[] = [];
  private foes: Foe[] = [];
  private shots: Shot[] = [];
  private theirs: Shot[] = [];
  private rockets: Rocket[] = [];
  boss: Boss | null = null;
  state: State = "flying";
  over = false;
  private endIn = 0;
  time = 0;
  sounds: Sound[] = [];
  messages: { text: string; until: number }[] = [];
  readonly score: Score = { points: 0, kills: 0, rings: 0, time: 0, accuracy: 0, best: 0 };
  combo = 1;
  private comboFor = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  /** What is coming next, for the height gauge: the hole in the next wall, the next beam. */
  ahead: { kind: "gate"; low: number; high: number; dist: number } | { kind: "laser"; y: number; dist: number } | null = null;

  constructor(canvas: HTMLCanvasElement, stage: Stage, art: Art, quality: Quality) {
    this.stage = stage;
    this.course = buildCourse(stage);
    this.random = rng(stage.seed * 7 + 3);
    this.speed = stage.speed;
    const q = QUALITY[quality];
    this.renderer = new WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = SRGBColorSpace;
    if (q.shadows) { this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap; }
    if (q.glow) this.finish = finish3d(this.renderer);
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;

    for (const t of [art.hull, art.rock]) if (t) { t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; }
    for (const t of [art.fire, art.smoke]) if (t) t.colorSpace = SRGBColorSpace;
    this.kit = makeKit(art.hull, art.rock);
    this.looks = looksFor(stage.style, this.kit, art.rock, art.hull);

    if (art.sky) {
      art.sky.mapping = EquirectangularReflectionMapping;
      art.sky.colorSpace = SRGBColorSpace;
      this.scene.background = art.sky;
      const pm = new PMREMGenerator(this.renderer);
      this.scene.environment = pm.fromEquirectangular(art.sky).texture;
      pm.dispose();
    } else this.scene.background = new Color(stage.fog?.colour ?? 0x05040c);
    if (stage.fog) this.scene.fog = new Fog(stage.fog.colour, stage.fog.near, stage.fog.far);
    this.sun = new DirectionalLight(stage.sun.colour, stage.sun.power);
    if (q.shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(q.shadows, q.shadows);
      const box = this.sun.shadow.camera;
      box.left = box.bottom = -320;
      box.right = box.top = 320;
      box.near = 50;
      box.far = 2400;
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 1.2;
    }
    this.scene.add(this.sun, this.sun.target, new HemisphereLight(stage.ambient.sky, stage.ambient.ground, stage.ambient.power), new AmbientLight(0xffffff, 0.1));
    if (q.glow) for (let i = 0; i < 2; i++) { const l = new PointLight(0xff9a4a, 0, 500, 1.6); this.flashes.push(l); this.scene.add(l); }

    this.floor = new Floor(this.course, art.rock, art.hull, q.floor);
    this.scene.add(this.floor.group);
    this.fx = new Fx(this.scene, art.fire, art.smoke);
    this.debris = new Debris(this.kit.foeDark);
    this.scene.add(this.myBolts.mesh, this.theirBolts.mesh, this.debris.mesh);

    this.ship = playerShip(this.kit);
    this.ship.group.scale.setScalar(1.45);
    if (q.shadows) this.ship.group.traverse((c) => { if ((c as Mesh).isMesh) c.castShadow = true; });
    this.scene.add(this.ship.group);
    this.trails = this.ship.tips.map(() => new Ribbon(40, new Color(stage.floor === "none" ? 0x7ad8ff : 0xffffff), stage.floor === "none"));
    for (const t of this.trails) this.scene.add(t.mesh);
    // Under the ship: its shadow on the floor and a thin line down to it, so its height can be read.
    const space = stage.floor === "none";
    this.shadow = new Mesh(space ? new RingGeometry(5, 6.2, 28) : new CircleGeometry(7.5, 24), new MeshBasicMaterial({ color: space ? new Color(0x5ae8ff).multiplyScalar(2) : 0x000000, transparent: true, opacity: space ? 0.8 : 0.4, depthWrite: false, toneMapped: !space }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.drop = new Mesh(new CylinderGeometry(0.25, 0.25, 1, 4), new MeshBasicMaterial({ color: new Color(0x7cf2ff).multiplyScalar(1.6), transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }));
    this.scene.add(this.shadow, this.drop);

    this.place(0);
    this.say(stage.name, 3);
  }

  // ---------- Telling ----------

  say(text: string, seconds: number) {
    this.messages = this.messages.filter((m) => m.text !== text);
    this.messages.push({ text, until: this.time + seconds });
    if (this.messages.length > 3) this.messages.shift();
  }
  private boom(at: Vector3, size: number, hue: "fire" | "blue" | "green" = "fire") {
    this.fx.blast(at.x, at.y, at.z, size, hue);
    if (size > 4) this.debris.burst(at.x, at.y, at.z, size, Math.min(14, Math.round(size)));
    this.sounds.push({ type: "boom", size: size * 1.5, far: at.distanceTo(this.pos) });
    if (size > 6) {
      this.waves.push({ x: at.x, y: at.y, z: at.z, r: size * 9, power: Math.min(1.2, size / 14), age: 0, life: 0.6 });
      if (this.waves.length > 4) this.waves.shift();
      const l = this.flashes.find((f) => f.intensity < 2) ?? this.flashes[0];
      if (l) { l.position.copy(at); l.intensity = Math.min(40, size * 3); }
    }
  }
  private kill(f: Foe, by: "gun" | "missile" | "ram") {
    if (!f.alive) return;
    f.alive = false;
    f.mesh.visible = false;
    this.boom(f.pos, f.kind === "mine" ? 5 : f.ground ? 9 : 7);
    this.score.kills++;
    this.addPoints(WORTH[f.kind] * (by === "missile" ? 1.5 : 1));
  }
  private addPoints(p: number) {
    this.score.points += Math.round(p * this.combo);
    this.combo = Math.min(8, this.combo + 1);
    this.comboFor = 2.4;
  }

  // ---------- The course coming in ----------

  /** Make what is within sight ahead; take away what the ship has left behind. */
  private place(shipZ: number) {
    const sight = shipZ - 2700;
    const pieces = this.course.pieces;
    while (this.next < pieces.length && pieces[this.next]!.z >= sight) {
      const p = pieces[this.next]!;
      // Fighters come when the ship gets there; everything else is put out now, to be seen coming.
      if (p.kind === "foe" && p.foe === "fighter") this.waiting.push(p);
      else this.build(p);
      this.next++;
    }
    while (this.waiting.length && this.waiting[0]!.z >= shipZ) this.wave(this.waiting.shift()!);
    const behind = shipZ + 420;
    for (const t of this.things) if (t.piece.z > behind && t.mesh.parent) { this.scene.remove(t.mesh); t.alive = false; }
    this.things = this.things.filter((t) => t.mesh.parent);
    for (const f of this.foes) if (f.alive && f.pos.z > behind + (f.kind === "fighter" ? 200 : 0)) { f.alive = false; f.mesh.visible = false; }
    for (const f of this.foes) if (!f.alive && f.mesh.parent && f.flash <= -1) this.scene.remove(f.mesh);
    this.foes = this.foes.filter((f) => f.alive || f.mesh.parent);
  }

  private build(p: Piece) {
    const l = this.looks, st = this.stage.style;
    let mesh: Object3D;
    let hp = 1;
    let spin: Vector3 | undefined, drift: Vector3 | undefined;
    switch (p.kind) {
      case "gate": {
        const side = halfWidth(this.course, p.z) + 40;
        mesh = gateModel(l, st, p, side, MAX_Y + 50);
        mesh.position.z = p.z;
        break;
      }
      case "laser": {
        mesh = laserModel(l, halfWidth(this.course, p.z) + 10);
        mesh.position.set(0, p.y, p.z);
        break;
      }
      case "pillar": {
        mesh = pillarModel(l, st, p.r, p.top);
        mesh.position.set(p.x, this.stage.floor === "none" ? -40 : groundAt(this.course, p.x, p.z) - 2, p.z);
        mesh.rotation.y = p.x;
        break;
      }
      case "rock": {
        const m = new Mesh(this.rockShapes[Math.abs(Math.round(p.x * 7)) % this.rockShapes.length]!, l.rock);
        m.scale.setScalar(p.r);
        m.position.set(p.x, p.y, p.z);
        m.rotation.set(p.x, p.y, p.z);
        mesh = m;
        hp = Math.ceil(p.r / 4);
        spin = new Vector3(R(), R(), R()).normalize().multiplyScalar(0.3 + Math.random() * 0.8);
        drift = new Vector3(R() * 6, R() * 3, R() * 4);
        break;
      }
      case "vent": {
        mesh = ventModel(p.r);
        mesh.position.set(p.x, 0, p.z);
        break;
      }
      case "ring": {
        mesh = ringModel();
        mesh.position.set(p.x, p.y, p.z);
        break;
      }
      case "pickup": {
        mesh = pickupModel(p.what);
        mesh.position.set(p.x, p.y, p.z);
        break;
      }
      case "foe": {
        this.ground(p);
        return;
      }
    }
    this.scene.add(mesh);
    this.things.push({ piece: p, mesh, alive: true, hit: 0, hp, spin, drift });
  }

  private ground(p: Extract<Piece, { kind: "foe" }>) {
    const k = this.kit;
    const onFloor = this.stage.floor !== "none";
    let mesh: Group, aim: Object3D | null = null, r = 8, y = p.y;
    if (p.foe === "turret") {
      mesh = turret(k);
      aim = mesh.children[1]!;
      if (!onFloor) {
        // Out in space, a gun stands on a platform of its own.
        const plate = new Mesh(new CylinderGeometry(9, 9, 2, 8), this.looks.wall);
        plate.position.y = -1;
        mesh.add(plate);
      }
    } else if (p.foe === "tank") { mesh = tank(k); aim = mesh.children[3]!; r = 9; }
    else if (p.foe === "sam") { mesh = sam(k); aim = mesh.children[1]!; r = 9; }
    else { mesh = mineModel(k); r = 6; }
    if (onFloor && p.foe !== "mine") y = groundAt(this.course, p.x, p.z);
    mesh.position.set(p.x, y, p.z);
    mesh.rotation.y = Math.PI;
    this.scene.add(mesh);
    this.foes.push({ kind: p.foe, pos: mesh.position, vel: new Vector3(), hp: HP[p.foe], max: HP[p.foe], r, mesh, aim, cool: 1 + Math.random() * 1.5, phase: "hold", t: 0, hold: 0, home: p.x, alive: true, flash: 0, ground: p.foe !== "mine" });
  }

  /** A wave of fighters: from far ahead coming in, or from behind overtaking the ship. */
  private wave(p: Extract<Piece, { kind: "foe" }>) {
    for (let i = 0; i < p.count; i++) {
      const mesh = fighterModel(this.kit);
      const side = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 22;
      const behind = p.from === "behind";
      const at = new Vector3(clamp(p.x + side, -LANE_X, LANE_X), clamp(p.y + (i % 3) * 8 - 8, MIN_Y + 10, MAX_Y - 10), this.pos.z + (behind ? 330 + i * 25 : -1500 - i * 40));
      mesh.position.copy(at);
      this.scene.add(mesh);
      this.foes.push({
        kind: "fighter", pos: mesh.position, vel: new Vector3(), hp: HP.fighter, max: HP.fighter, r: 7, mesh, aim: null,
        cool: 1.2 + i * 0.3, phase: "in", t: 0, hold: 300 + this.random() * 160, home: at.x, alive: true, flash: 0, ground: false,
      });
      mesh.userData.behind = behind;
    }
  }

  // ---------- A step of the rules ----------

  step(input: Input) {
    this.sounds = [];
    this.time += DT;
    const dt = DT;
    if (this.state === "flying") this.score.time += dt;
    if (this.over) return;
    if (this.endIn > 0) { this.endIn -= dt; if (this.endIn <= 0) this.over = true; }
    this.comboFor -= dt;
    if (this.comboFor <= 0) this.combo = 1;

    const alive = this.state === "flying" && this.respawnIn <= 0;
    if (this.respawnIn > 0) {
      this.respawnIn -= dt;
      if (this.respawnIn <= 0) {
        this.hull = 100; this.shield = 100; this.safe = 2.5; this.vx = this.vy = 0;
        this.say("Back in the fight", 2);
      }
    }

    // How fast: boost and brake change it a little; a boss sets the pace in its arena.
    const want = this.stage.speed * (alive && input.boost ? 1.35 : alive && input.brake ? 0.7 : 1);
    this.boosting = alive && input.boost;
    this.speed += (want - this.speed) * Math.min(1, dt * 2.5);
    const prevZ = this.pos.z;
    this.pos.z -= this.speed * dt;

    if (alive) this.fly(input, dt);
    this.place(this.pos.z);
    this.moveThings(dt);
    if (alive) this.collide(prevZ);
    this.moveFoes(dt, alive);
    this.moveShots(dt);
    this.moveRockets(dt);
    this.runBoss(dt, alive);

    if (alive) {
      this.shieldWait -= dt;
      if (this.shieldWait <= 0) this.shield = Math.min(100, this.shield + dt * 9);
    }
    this.hurtFor -= dt;
    this.safe -= dt;
    this.scrapeCool -= dt;
    this.spread = Math.max(0, this.spread - dt);
    if (this.missiles < MAX_MISSILES) {
      this.missileCharge += dt;
      if (this.missileCharge >= 2.6) { this.missileCharge = 0; this.missiles++; }
    }
    this.messages = this.messages.filter((m) => m.until > this.time);
    this.lookAhead();
  }

  private fly(input: Input, dt: number) {
    const up = this.invert ? -input.pitch : input.pitch;
    // A barrel roll (Q/E, the shoulders, or the ROLL button): a quick dash aside that shrugs off bolts.
    const roll = Math.sign(input.roll);
    if (roll && this.rolling <= 0 && this.rollCool <= 0) {
      this.rolling = 0.62;
      this.rollDir = roll;
      this.rollCool = 1.3;
      this.sounds.push({ type: "scrape" });
    }
    this.rollCool -= dt;
    const tx = input.turn * 100 + (this.rolling > 0 ? this.rollDir * 150 : 0);
    const ty = up * 75;
    this.vx += (tx - this.vx) * Math.min(1, dt * 7);
    this.vy += (ty - this.vy) * Math.min(1, dt * 7);
    this.pos.x += this.vx * dt;
    this.pos.y += this.vy * dt;
    // The walls and the box: the lane, or the narrows if they are closer.
    const hw = halfWidth(this.course, this.pos.z);
    const limit = Math.min(LANE_X, hw - 10);
    if (Math.abs(this.pos.x) > limit) {
      if (hw - 10 < LANE_X && Math.abs(this.vx) > 30 && this.scrapeCool <= 0) {
        this.hurt(8, "scrape");
        this.scrapeCool = 0.4;
        this.fx.spark(Math.sign(this.pos.x) * (limit + 6), this.pos.y, this.pos.z, "rock");
      }
      this.pos.x = Math.sign(this.pos.x) * limit;
      this.vx *= -0.3;
    }
    this.pos.y = clamp(this.pos.y, MIN_Y, MAX_Y);
    if (this.rolling > 0) this.rolling -= dt;
    this.bank = -this.vx / 100 * 0.65;

    // Guns: two bolts a step every so often, a spread of three a side with the power-up.
    this.gunCool -= dt;
    if (input.fire && this.gunCool <= 0) {
      this.gunCool = 0.085;
      this.gunSide ^= 1;
      const sx = this.gunSide ? 8.8 : -8.8;
      const aim = this.assist();
      const dirs = this.spread > 0 ? [-0.06, 0, 0.06] : [0];
      for (const d of dirs) {
        tmp.set(aim.x + d, aim.y, -1).normalize();
        const v = 1100 + this.speed;
        this.shots.push({ x: this.pos.x + sx, y: this.pos.y - 0.2, z: this.pos.z - 4, vx: tmp.x * v, vy: tmp.y * v, vz: tmp.z * v, life: 0.9, dmg: 1 });
        this.shotsFired++;
      }
      this.sounds.push({ type: "laser" });
    }

    // Missiles: hold anything in front long enough and it is locked; let go of the button to fire at all of them.
    this.lockScan -= dt;
    if (this.lockScan <= 0) {
      this.lockScan = 0.14;
      this.dropLocks();
      if (this.locks.length < this.missiles) {
        const t = this.lockable();
        if (t) {
          this.locks.push(t);
          this.sounds.push({ type: this.locks.length === this.missiles ? "locked" : "lock" });
        }
      }
    }
    const pressed = input.missile && !this.missileWas;
    this.missileWas = input.missile;
    if (pressed && this.missiles > 0) {
      const targets = this.locks.splice(0, this.locks.length);
      if (targets.length === 0) this.firing.push({ at: this.time, foe: null, part: null });
      targets.forEach((t, i) => this.firing.push({ at: this.time + i * 0.09, foe: "phase" in t ? t : null, part: "phase" in t ? null : t }));
    }
    while (this.firing.length && this.firing[0]!.at <= this.time && this.missiles > 0) {
      const f = this.firing.shift()!;
      this.missiles--;
      const mesh = new Mesh(new CylinderGeometry(0.5, 0.5, 4, 6), new MeshStandardMaterial({ color: 0xd4dae2, metalness: 0.5, roughness: 0.4 }));
      mesh.geometry.rotateX(Math.PI / 2);
      this.scene.add(mesh);
      const side = this.rockets.length % 2 ? 1 : -1;
      this.rockets.push({ pos: new Vector3(this.pos.x + side * 5, this.pos.y - 2, this.pos.z), vel: new Vector3(side * 40, -10, -this.speed - 60), life: 4, mesh, mine: true, foe: f.foe, part: f.part, smoke: 0 });
      this.sounds.push({ type: "missile" });
    }
    if (this.firing.length && this.missiles === 0) this.firing = [];
  }

  /** The guns lean a little toward whatever is nearly in line, so the high view is fair to aim from. */
  private assist(): { x: number; y: number } {
    let best: Vector3 | null = null, bestD = Infinity;
    const consider = (at: Vector3, r: number) => {
      const dz = this.pos.z - at.z;
      if (dz < 30 || dz > 1000) return;
      const room = 8 + r + dz * 0.045;
      const dx = at.x - this.pos.x, dy = at.y - this.pos.y;
      if (Math.abs(dx) > room || Math.abs(dy) > room) return;
      const d = Math.hypot(dx, dy) + dz * 0.02;
      if (d < bestD) { bestD = d; best = at; }
    };
    for (const f of this.foes) if (f.alive) consider(tmp2.copy(f.pos).setY(f.pos.y + (f.ground ? 5 : 0)).clone(), f.r);
    if (this.boss && this.boss.phase !== "arrive" && this.boss.phase !== "dying") for (const p of this.boss.model.parts) if (p.hp > 0 && this.partOpen(p)) consider(this.partAt(p), p.r);
    for (const t of this.things) if (t.alive && t.piece.kind === "rock") consider(t.mesh.position, (t.piece as { r: number }).r);
    if (!best) return { x: 0, y: 0 };
    const b = best as Vector3, dz = this.pos.z - b.z;
    return { x: (b.x - this.pos.x) / dz, y: (b.y - this.pos.y) / dz };
  }

  private lockable(): Foe | BossPart | null {
    let best: Foe | BossPart | null = null, bestD = Infinity;
    const check = (t: Foe | BossPart, at: Vector3) => {
      if (this.locks.includes(t)) return;
      const dz = this.pos.z - at.z;
      if (dz < 100 || dz > 1200) return;
      const room = 30 + dz * 0.1;
      const dx = at.x - this.pos.x, dy = at.y - this.pos.y;
      if (Math.abs(dx) > room || Math.abs(dy) > room * 0.9) return;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = t; }
    };
    for (const f of this.foes) if (f.alive) check(f, f.pos);
    if (this.boss && (this.boss.phase === "fight" || this.boss.phase === "open")) for (const p of this.boss.model.parts) if (p.hp > 0 && this.partOpen(p)) check(p, this.partAt(p));
    return best;
  }
  private dropLocks() {
    for (let i = this.locks.length - 1; i >= 0; i--) {
      const t = this.locks[i]!;
      const gone = "phase" in t ? !t.alive || t.pos.z > this.pos.z - 40 : t.hp <= 0;
      if (gone) this.locks.splice(i, 1);
    }
  }
  /** Where a locked thing is, for the display. */
  lockAt(t: Foe | BossPart): Vector3 {
    return "phase" in t ? t.pos : this.partAt(t);
  }

  private hurt(much: number, how: "hit" | "crash" | "scrape") {
    if (this.hurtFor > 0 && how !== "crash") return;
    if (this.safe > 0 || this.respawnIn > 0 || this.state !== "flying") return;
    this.shieldWait = 3;
    const fromShield = Math.min(this.shield, much * 0.8);
    this.shield -= fromShield;
    this.hull -= much - fromShield;
    this.hurtFor = how === "hit" ? 0.15 : 0.5;
    this.shake = Math.min(3, this.shake + much * 0.08);
    this.flashRGBA = [1, 0.3, 0.2, Math.min(0.35, much * 0.012)];
    this.sounds.push({ type: how === "scrape" ? "scrape" : "hurt", much });
    if (this.hull <= 0) this.lose();
  }

  private lose() {
    this.hull = 0;
    this.boom(this.pos, 12);
    this.lives--;
    this.locks.length = 0;
    this.combo = 1;
    if (this.lives <= 0) {
      this.state = "dead";
      this.endIn = 2.8;
      this.sounds.push({ type: "dead" });
      this.say("Ship lost", 4);
    } else {
      this.respawnIn = 1.6;
      this.say(`${this.lives} ${this.lives === 1 ? "ship" : "ships"} left`, 2.5);
    }
  }

  // ---------- The course's pieces ----------

  private moveThings(dt: number) {
    for (const t of this.things) {
      if (!t.alive) continue;
      const p = t.piece, m = t.mesh;
      if (p.kind === "laser") m.position.y = this.beamY(p);
      else if (p.kind === "rock" && t.spin && t.drift) {
        m.rotation.x += t.spin.x * dt; m.rotation.y += t.spin.y * dt; m.rotation.z += t.spin.z * dt;
        m.position.addScaledVector(t.drift, dt);
      } else if (p.kind === "ring" || p.kind === "pickup") m.rotation.y += dt * (p.kind === "ring" ? 0 : 2.4);
      else if (p.kind === "vent") {
        const on = this.ventOn(p);
        const column = (m as Group).children[1]!;
        column.visible = on;
        if (on) {
          column.scale.set(1 + Math.sin(this.time * 30) * 0.06, 1, 1 + Math.cos(this.time * 27) * 0.06);
          if (Math.random() < 0.5) this.fx.ember(p.x + R() * p.r * 0.5, 4, p.z + R() * p.r * 0.5);
        } else if (this.ventSoon(p) && Math.random() < 0.3) this.fx.trail(p.x + R() * p.r, 2, p.z + R() * p.r, 0, 30, 0, 0.8, true);
      }
      if (t.hit > 0) t.hit -= dt;
    }
  }
  private beamY(p: Extract<Piece, { kind: "laser" }>) {
    return p.y + p.sweep * Math.sin(this.time * p.rate + p.phase);
  }
  private ventOn(p: Extract<Piece, { kind: "vent" }>) {
    return (this.time + p.phase) % 3 < 1.2;
  }
  private ventSoon(p: Extract<Piece, { kind: "vent" }>) {
    return (this.time + p.phase) % 3 > 2.4;
  }

  private collide(prevZ: number) {
    const z = this.pos.z, p = this.pos;
    for (const t of this.things) {
      if (!t.alive) continue;
      const k = t.piece;
      const crossed = prevZ >= k.z && z < k.z;
      if (k.kind === "gate" && crossed) {
        const inside = Math.abs(p.x - k.x) < k.w / 2 - 4 && Math.abs(p.y - k.y) < k.h / 2 - 3;
        if (inside) { this.addPoints(60); this.sounds.push({ type: "objective" }); }
        else {
          this.hurt(34, "crash");
          this.fx.spark(p.x, p.y, k.z, "orange");
          this.boom(tmp.set(p.x, p.y, k.z + 2), 5);
        }
      } else if (k.kind === "laser" && crossed) {
        if (Math.abs(p.y - this.beamY(k)) < 4.5) { this.hurt(22, "crash"); this.fx.spark(p.x, p.y, k.z, "orange"); }
      } else if (k.kind === "ring" && crossed) {
        if (Math.hypot(p.x - k.x, p.y - k.y) < 11) {
          t.alive = false; t.mesh.visible = false;
          this.score.rings++;
          this.addPoints(100);
          this.sounds.push({ type: "pickup" });
          this.fx.spark(k.x, k.y, k.z, "cyan");
        }
      } else if (k.kind === "pillar" && Math.abs(k.z - z) < k.r + 6 && t.hit <= 0) {
        const groundY = this.stage.floor === "none" ? -40 : 0;
        if (Math.hypot(p.x - k.x, p.z - k.z) < k.r + 5 && p.y < groundY + k.top + 40 * (this.stage.floor === "none" ? 1 : 0)) {
          t.hit = 0.6;
          this.hurt(28, "crash");
          this.vx = Math.sign(p.x - k.x || 1) * 120;
          this.fx.spark(p.x, p.y, p.z - 4, "rock");
        }
      } else if (k.kind === "rock" && Math.abs(t.mesh.position.z - z) < 40) {
        const r = (k as { r: number }).r;
        if (t.mesh.position.distanceTo(p) < r * 0.9 + 4.5) {
          this.hurt(Math.min(36, 8 + r * 1.2), "crash");
          this.breakRock(t);
        }
      } else if (k.kind === "vent" && Math.abs(k.z - z) < k.r + 5 && this.ventOn(k) && t.hit <= 0) {
        if (Math.hypot(p.x - k.x, p.z - k.z) < k.r + 4 && p.y < 90) { t.hit = 0.25; this.hurt(9, "crash"); }
      } else if (k.kind === "pickup" && Math.abs(k.z - z) < 12) {
        if (t.mesh.position.distanceTo(p) < 13) {
          t.alive = false; t.mesh.visible = false;
          this.pickUp(k.what);
        }
      }
    }
    for (const f of this.foes) {
      if (!f.alive || f.ground) continue;
      if (f.pos.distanceTo(p) < f.r + 5) { this.hurt(f.kind === "mine" ? 22 : 26, "crash"); this.kill(f, "ram"); }
    }
  }

  private pickUp(what: PickKind) {
    this.sounds.push({ type: "pickup" });
    if (what === "shield") { this.shield = 100; this.say("Shield charged", 2); }
    else if (what === "repair") { this.hull = Math.min(100, this.hull + 40); this.say("Hull repaired", 2); }
    else if (what === "spread") { this.spread = 14; this.say("Spread guns", 2); }
    else { this.missiles = MAX_MISSILES; this.say("Missiles full", 2); }
    this.score.points += 250;
  }

  private breakRock(t: Thing) {
    t.alive = false;
    t.mesh.visible = false;
    const r = (t.piece as { r: number }).r;
    this.boom(t.mesh.position, r * 0.6);
    this.fx.spark(t.mesh.position.x, t.mesh.position.y, t.mesh.position.z, "rock");
  }

  // ---------- Foes ----------

  private moveFoes(dt: number, alive: boolean) {
    const p = this.pos;
    for (const f of this.foes) {
      if (!f.alive) { f.flash -= dt; continue; }
      f.t += dt;
      f.flash = Math.max(0, f.flash - dt);
      f.cool -= dt;
      const dz = p.z - f.pos.z;
      if (f.kind === "fighter") {
        const behind = f.mesh.userData.behind as boolean;
        if (f.phase === "in") {
          if (behind) {
            // Overtaking: rushes past overhead, then settles in front.
            f.vel.set((f.home - f.pos.x) * 0.8, (MAX_Y + 30 - f.pos.y) * 2, -(this.speed + 210));
            if (dz > f.hold) f.phase = "hold";
          } else {
            f.vel.set(Math.sin(f.t * 1.8 + f.home) * 40, Math.cos(f.t * 1.3) * 10, -(this.speed - 140));
            if (dz < f.hold) f.phase = "hold";
          }
        } else if (f.phase === "hold") {
          // Keeping pace in front, weaving and shooting.
          const want = p.z - f.hold;
          f.vel.set(Math.sin(f.t * 1.6 + f.home) * 55, Math.cos(f.t * 1.1 + f.home) * 22, (want - f.pos.z) * 2 - this.speed);
          if (f.t > 6 + (f.home % 3)) { f.phase = "out"; f.t = 0; }
        } else {
          f.vel.set(f.vel.x * 0.98, 30, -(this.speed + 260));
        }
        f.pos.addScaledVector(f.vel, dt);
        f.pos.y = clamp(f.pos.y, MIN_Y + 4, MAX_Y + (f.phase === "out" ? 200 : f.phase === "in" && behind ? 40 : 0));
        if (f.phase !== "out") f.pos.x = clamp(f.pos.x, -LANE_X - 10, LANE_X + 10);
        // It faces the way it moves as the ship sees it: at the ship coming in, away overtaking.
        const relZ = f.vel.z + this.speed;
        const faceZ = Math.abs(relZ) > 40 ? relZ : behind && f.phase !== "hold" ? -60 : 60;
        f.mesh.lookAt(tmp.set(f.pos.x - f.vel.x * 0.4, f.pos.y - f.vel.y * 0.4, f.pos.z - faceZ));
        f.mesh.rotateZ(-f.vel.x * 0.006 * Math.sign(faceZ));
        if (f.phase === "hold" && f.cool <= 0 && alive) { f.cool = 1.1 + Math.random() * 0.9; this.fireAt(f.pos, 280, 8); }
        if (f.phase === "out" && dz > 1900) { f.alive = false; f.mesh.visible = false; }
      } else if (f.kind === "mine") {
        if (dz > 0 && dz < 260) f.pos.addScaledVector(tmp.copy(p).sub(f.pos).normalize(), dt * 26);
        f.mesh.rotation.y += dt;
        (f.mesh as Group).children[1]!.visible = this.time % 0.5 < 0.25;
      } else {
        if (f.kind === "tank") { f.pos.x = f.home + Math.sin(f.t * 0.6) * 30; f.pos.y = this.stage.floor !== "none" ? groundAt(this.course, f.pos.x, f.pos.z) : f.pos.y; }
        if (f.aim && dz > 0) {
          const local = f.mesh.worldToLocal(tmp.copy(p));
          f.aim.rotation.y = Math.atan2(-local.x, -local.z);
        }
        if (alive && dz > 140 && dz < 950 && f.cool <= 0) {
          if (f.kind === "sam") {
            f.cool = 3.4;
            this.launch(tmp.copy(f.pos).setY(f.pos.y + 6));
          } else {
            f.cool = f.kind === "tank" ? 2.2 : 1.5;
            this.fireAt(tmp.copy(f.pos).setY(f.pos.y + 7), 300, 7);
          }
        }
      }
      // A hit shows as a flicker.
      if (f.flash > 0) f.mesh.visible = Math.floor(f.flash * 30) % 2 === 0;
      else f.mesh.visible = true;
    }
  }

  /** A foe's bolt at the ship, aimed a little ahead of where it is going. */
  private fireAt(from: Vector3, speed: number, dmg: number, spread = 0) {
    const lead = 0.35;
    tmp2.set(this.pos.x + this.vx * lead + spread, this.pos.y + this.vy * lead, this.pos.z - this.speed * lead).sub(from).normalize().multiplyScalar(speed);
    this.theirs.push({ x: from.x, y: from.y, z: from.z, vx: tmp2.x, vy: tmp2.y, vz: tmp2.z - this.speed * 0.2, life: 3.5, dmg });
    this.sounds.push({ type: "foeShot", far: from.distanceTo(this.pos) });
  }
  private launch(from: Vector3) {
    const mesh = new Mesh(new CylinderGeometry(0.8, 0.8, 5, 6), new MeshBasicMaterial({ color: new Color(0xff5a3a).multiplyScalar(2.5), toneMapped: false }));
    mesh.geometry.rotateX(Math.PI / 2);
    this.scene.add(mesh);
    this.rockets.push({ pos: from.clone(), vel: new Vector3(0, 90, 40), life: 6, mesh, mine: false, foe: null, part: null, smoke: 0 });
    this.sounds.push({ type: "warn" });
  }

  private moveShots(dt: number) {
    const p = this.pos;
    for (const s of this.shots) {
      s.life -= dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.life <= 0) continue;
      let hit = false;
      for (const f of this.foes) {
        if (!f.alive) continue;
        const cy = f.pos.y + (f.ground ? 5 : 0);
        if (Math.abs(s.z - f.pos.z) < f.r + 14 && Math.hypot(s.x - f.pos.x, s.y - cy) < f.r + 1.5) {
          this.shotsHit++; hit = true;
          f.hp -= s.dmg; f.flash = 0.15;
          this.fx.spark(s.x, s.y, s.z, "cyan");
          if (f.hp <= 0) this.kill(f, "gun"); else this.sounds.push({ type: "hit" });
          break;
        }
      }
      if (!hit) for (const t of this.things) {
        if (!t.alive) continue;
        const k = t.piece;
        if (k.kind === "rock") {
          if (Math.abs(s.z - t.mesh.position.z) < k.r + 14 && Math.hypot(s.x - t.mesh.position.x, s.y - t.mesh.position.y) < k.r) {
            hit = true; this.shotsHit++;
            this.fx.spark(s.x, s.y, s.z, "rock");
            if (--t.hp <= 0) { this.breakRock(t); this.addPoints(20 + Math.round(k.r)); }
            break;
          }
        } else if (k.kind === "gate" && Math.abs(s.z - k.z) < 12) {
          if (Math.abs(s.x - k.x) > k.w / 2 || Math.abs(s.y - k.y) > k.h / 2) { hit = true; this.fx.spark(s.x, s.y, k.z + 3, "orange"); break; }
        } else if (k.kind === "pillar" && Math.abs(s.z - k.z) < k.r + 12 && Math.hypot(s.x - k.x, s.z - k.z) < k.r && s.y < k.top) {
          hit = true; this.fx.spark(s.x, s.y, s.z, "rock"); break;
        }
      }
      if (!hit && this.boss) hit = this.shotBoss(s.x, s.y, s.z, s.dmg);
      if (hit || s.y < 0) s.life = 0;
    }
    this.shots = this.shots.filter((s) => s.life > 0);
    for (const s of this.theirs) {
      s.life -= dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (this.state === "flying" && this.respawnIn <= 0 && Math.abs(s.z - p.z) < 8 && Math.hypot(s.x - p.x, s.y - p.y) < 5.5) {
        s.life = 0;
        if (this.rolling > 0) { this.fx.spark(s.x, s.y, s.z, "cyan"); this.addPoints(10); }
        else this.hurt(s.dmg, "hit");
      }
      if (s.z > p.z + 300) s.life = 0;
    }
    this.theirs = this.theirs.filter((s) => s.life > 0);
    if (this.shotsFired) this.score.accuracy = Math.round((this.shotsHit / this.shotsFired) * 100);
  }

  private moveRockets(dt: number) {
    for (const r of this.rockets) {
      r.life -= dt;
      let target: Vector3 | null = null;
      if (r.mine) {
        if (r.foe && r.foe.alive) target = r.foe.pos.clone().setY(r.foe.pos.y + (r.foe.ground ? 5 : 0));
        else if (r.part && r.part.hp > 0) target = this.partAt(r.part);
      } else if (this.state === "flying" && this.respawnIn <= 0 && this.rolling <= 0) target = this.pos;
      const speed = r.mine ? 620 : 230 + this.speed;
      const turn = r.mine ? 5 : 1.5;
      if (target) {
        tmp.copy(target).sub(r.pos).normalize().multiplyScalar(speed);
        r.vel.lerp(tmp, Math.min(1, dt * turn));
      } else if (r.mine) r.vel.z -= 900 * dt;
      r.vel.clampLength(0, speed);
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      r.mesh.lookAt(tmp.copy(r.pos).add(r.vel));
      if ((r.smoke -= dt) <= 0) { r.smoke = 0.03; this.fx.puff(r.pos.x, r.pos.y, r.pos.z); }
      if (r.mine) {
        if (r.foe && r.foe.alive && r.pos.distanceTo(tmp.copy(r.foe.pos).setY(r.foe.pos.y + (r.foe.ground ? 5 : 0))) < r.foe.r + 4) {
          r.foe.hp -= 12; if (r.foe.hp <= 0) this.kill(r.foe, "missile"); r.life = 0; this.boom(r.pos, 4);
        } else if (r.part && r.part.hp > 0 && r.pos.distanceTo(this.partAt(r.part)) < r.part.r + 5) {
          this.damagePart(r.part, 12); r.life = 0; this.boom(r.pos, 5);
        } else if (!r.foe && !r.part) {
          for (const f of this.foes) if (f.alive && r.pos.distanceTo(f.pos) < f.r + 6) { this.kill(f, "missile"); r.life = 0; this.boom(r.pos, 4); break; }
          if (r.life > 0 && this.boss && this.shotBoss(r.pos.x, r.pos.y, r.pos.z, 12)) { r.life = 0; this.boom(r.pos, 5); }
        }
      } else if (r.pos.distanceTo(this.pos) < 7 && this.state === "flying" && this.respawnIn <= 0) {
        this.hurt(24, "crash");
        r.life = 0;
        this.boom(r.pos, 5);
      } else if (r.pos.z > this.pos.z + 200) r.life = 0;
      // My guns can shoot a missile down.
      if (!r.mine && r.life > 0) for (const s of this.shots) if (Math.abs(s.z - r.pos.z) < 14 && Math.hypot(s.x - r.pos.x, s.y - r.pos.y) < 4) { r.life = 0; s.life = 0; this.boom(r.pos, 3); this.addPoints(50); break; }
      if (r.life <= 0) this.scene.remove(r.mesh);
    }
    this.rockets = this.rockets.filter((r) => r.life > 0);
  }

  /** How soon a foe's missile reaches me, in seconds (Infinity if none is coming). */
  get incoming() {
    let soon = Infinity;
    for (const r of this.rockets) if (!r.mine) soon = Math.min(soon, r.pos.distanceTo(this.pos) / Math.max(1, r.vel.length()));
    return soon;
  }

  // ---------- The boss ----------

  private runBoss(dt: number, alive: boolean) {
    if (!this.boss && this.pos.z < arenaOf(this.course) + 200 && this.state === "flying") {
      const model = bossModel(this.stage.boss, this.kit, this.looks);
      this.scene.add(model.group);
      const max = model.parts.reduce((s, p) => s + p.max, 0);
      this.boss = { model, phase: "arrive", t: 0, ahead: 1600, x: 0, partCool: model.parts.map((_, i) => 1.5 + i * 0.4), waveIn: 10, hp: max, max };
      this.say(`Warning: ${this.stage.bossName}`, 4);
      this.sounds.push({ type: "warn" });
    }
    const b = this.boss;
    if (!b) return;
    b.t += dt;
    const g = b.model.group;
    if (b.phase === "arrive") {
      b.ahead += (360 - b.ahead) * Math.min(1, dt * 0.9);
      if (b.ahead < 380) { b.phase = "fight"; b.t = 0; }
    } else if (b.phase === "dying") {
      b.ahead += dt * 40;
      g.position.y -= dt * (b.model.y > 0 ? 18 : 4);
      g.rotation.z += dt * 0.15;
      if (Math.random() < 0.35) this.boom(tmp.set(g.position.x + R() * 50, g.position.y + Math.random() * 40, g.position.z + R() * 50), 6 + Math.random() * 10);
      if (b.t > 3.2 && this.state === "flying") this.win();
    }
    b.x = Math.sin(b.t * 0.45) * 46;
    g.position.set(b.x, b.model.y + (b.model.y > 0 ? Math.sin(b.t * 0.8) * 8 : 0) - (b.phase === "dying" ? b.t * 12 : 0), this.pos.z - b.ahead);
    if (b.phase !== "dying") g.position.y = b.model.y + (b.model.y > 0 ? Math.sin(b.t * 0.8) * 8 : 0);
    if (b.model.y === 0 && this.stage.floor !== "none") g.position.y = groundAt(this.course, g.position.x, g.position.z) - 1;
    if (b.model.seal) {
      const open = b.phase === "open" || b.phase === "dying";
      b.model.seal.scale.setScalar(Math.max(0.001, b.model.seal.scale.x + ((open ? 0 : 1) - b.model.seal.scale.x) * Math.min(1, dt * 2)));
    }
    if (b.model.shield) {
      const sh = b.model.shield;
      sh.visible = b.phase === "arrive" || b.phase === "fight";
      sh.scale.setScalar(1 + Math.sin(this.time * 6) * 0.03);
    }
    if (b.phase !== "fight" && b.phase !== "open") return;
    // Its guns aim at me; its launchers send missiles; the core throws rings of bolts once it is bare.
    b.model.parts.forEach((part, i) => {
      if (part.hp <= 0 || !this.partOpen(part)) return;
      const at = this.partAt(part);
      if (part.kind === "gun") {
        const head = part.mesh.children[1];
        if (head) { const local = part.mesh.worldToLocal(tmp.copy(this.pos)); head.rotation.y = Math.atan2(-local.x, -local.z); }
      }
      if (part.kind === "core") part.mesh.rotation.y += dt * 1.5;
      b.partCool[i]! -= dt;
      if (!alive || b.partCool[i]! > 0) return;
      if (part.kind === "gun") { b.partCool[i] = 1.3; this.fireAt(at, 300, 8); this.fireAt(at, 300, 8, 14); this.fireAt(at, 300, 8, -14); }
      else if (part.kind === "launcher") { b.partCool[i] = 4.2; this.launch(at.clone()); }
      else {
        b.partCool[i] = 1.6;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + b.t;
          tmp2.set(Math.cos(a) * 60, Math.sin(a) * 40, 0).add(this.pos).sub(at).normalize().multiplyScalar(240);
          this.theirs.push({ x: at.x, y: at.y, z: at.z, vx: tmp2.x, vy: tmp2.y, vz: tmp2.z, life: 4, dmg: 7 });
        }
        this.sounds.push({ type: "foeShot", far: 300 });
      }
    });
    b.waveIn -= dt;
    if (b.waveIn <= 0) {
      b.waveIn = 13;
      this.wave({ kind: "foe", z: this.pos.z, foe: "fighter", x: R() * 40, y: 40 + R() * 30, count: 3, from: "behind" });
    }
  }
  /** Where a boss's part is in the world now. */
  partAt(p: BossPart): Vector3 {
    return this.boss ? this.boss.model.group.localToWorld(p.at.clone()) : p.at.clone();
  }
  /** The core can only be hit once everything else is shot off. */
  partOpen(p: BossPart) {
    return p.kind !== "core" || this.boss?.phase === "open";
  }
  private shotBoss(x: number, y: number, z: number, dmg: number): boolean {
    const b = this.boss;
    if (!b || (b.phase !== "fight" && b.phase !== "open")) return false;
    for (const p of b.model.parts) {
      if (p.hp <= 0) continue;
      const at = this.partAt(p);
      if (Math.abs(z - at.z) < p.r + 16 && Math.hypot(x - at.x, y - at.y) < p.r + 2) {
        if (!this.partOpen(p)) { this.fx.spark(x, y, z, "cyan"); return true; }
        this.damagePart(p, dmg);
        this.shotsHit++;
        this.fx.spark(x, y, z, "orange");
        return true;
      }
    }
    // The hull takes the shot and nothing comes of it.
    const g = b.model.group.position;
    if (Math.abs(z - g.z) < 70 && Math.abs(x - g.x) < 55 && y > g.y - 10 && y < g.y + 40) { this.fx.spark(x, y, z, "rock"); return true; }
    return false;
  }
  private damagePart(p: BossPart, dmg: number) {
    const b = this.boss!;
    if (p.hp <= 0 || !this.partOpen(p)) return;
    p.hp -= dmg;
    b.hp = Math.max(0, b.hp - dmg);
    if (p.hp > 0) { this.sounds.push({ type: "hit" }); return; }
    p.mesh.visible = false;
    this.boom(this.partAt(p), p.kind === "core" ? 18 : 9);
    this.addPoints(p.kind === "core" ? 5000 : 600);
    if (p.kind === "core") { b.phase = "dying"; b.t = 0; this.say(`${this.stage.bossName} destroyed`, 4); this.flashRGBA = [1, 0.9, 0.7, 0.6]; return; }
    if (b.model.parts.every((q) => q.kind === "core" || q.hp <= 0)) {
      b.phase = "open";
      this.say("The core is open: hit it!", 3);
      this.sounds.push({ type: "objective" });
    }
  }

  private win() {
    this.state = "won";
    this.endIn = 3;
    this.score.points += Math.round(this.hull * 20 + this.lives * 1000);
    this.sounds.push({ type: "win" });
    this.say("Stage clear", 4);
  }

  /** What the height gauge shows: the nearest wall's hole or beam ahead. */
  private lookAhead() {
    this.ahead = null;
    for (const t of this.things) {
      if (!t.alive) continue;
      const k = t.piece, dist = this.pos.z - k.z;
      if (dist < 0 || dist > 700) continue;
      if (k.kind === "gate") { if (!this.ahead || dist < this.ahead.dist) this.ahead = { kind: "gate", low: k.y - k.h / 2, high: k.y + k.h / 2, dist }; }
      else if (k.kind === "laser") { if (!this.ahead || dist < this.ahead.dist) this.ahead = { kind: "laser", y: this.beamY(k), dist }; }
    }
  }

  /** How far through the stage, 0 to 1 (1 is the boss). */
  get progress() {
    return clamp(-this.pos.z / -arenaOf(this.course), 0, 1);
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
    const p = this.pos;
    const shown = this.state !== "dead" && this.respawnIn <= 0;
    const g = this.ship.group;
    g.visible = shown && (this.safe <= 0 || Math.floor(this.time * 16) % 2 === 0);
    g.position.copy(p);
    const roll = this.rolling > 0 ? this.rollDir * -(1 - this.rolling / 0.62) * Math.PI * 2 : 0;
    g.rotation.set(this.vy * 0.004, -this.vx * 0.0015, this.bank + roll, "YXZ");

    // The camera: high, behind and to one side, nearly still; or right behind, after the ship.
    const wide = this.camera.aspect < 1 ? 1.35 : 1;
    if (this.holdCamera) { /* posed by hand, for a still */ }
    else if (this.view === "iso") {
      const look = tmp.set(p.x * 0.5, p.y * 0.4, p.z - 85);
      const want = tmp2.set(look.x + 85, look.y + 140 * wide, look.z + 275 * wide);
      this.camera.position.lerp(want, Math.min(1, dt * 4));
      if (dt === 0 || this.camera.position.distanceTo(want) > 300) this.camera.position.copy(want);
      this.camera.lookAt(look);
      this.setFov(36);
    } else {
      const want = tmp2.set(p.x * 0.75, p.y * 0.8 + 16, p.z + 62 * wide);
      this.camera.position.lerp(want, Math.min(1, dt * 6));
      if (dt === 0 || this.camera.position.distanceTo(want) > 300) this.camera.position.copy(want);
      this.camera.lookAt(tmp.set(p.x * 0.85, p.y * 0.85 + 6, p.z - 80));
      this.camera.rotateZ(this.bank * 0.35);
      this.setFov(58 + (this.speed - this.stage.speed) * 0.08);
    }
    if (this.shake > 0 && !this.still) {
      this.camera.position.x += R() * this.shake;
      this.camera.position.y += R() * this.shake;
      this.shake = Math.max(0, this.shake - dt * 3);
    }
    fade.uShipZ.value = p.z;
    fade.uCamZ.value = this.camera.position.z + 20;

    // The shadow and the drop line.
    const floorY = this.stage.floor === "none" ? 0 : Math.max(0.4, groundAt(this.course, p.x, p.z) + 0.6);
    this.shadow.position.set(p.x, floorY, p.z);
    this.shadow.visible = shown && !this.holdCamera;
    const sc = 1 + (p.y - MIN_Y) / 200;
    this.shadow.scale.setScalar(sc);
    this.drop.visible = shown && this.view === "iso" && !this.holdCamera;
    this.drop.position.set(p.x, (p.y + floorY) / 2, p.z);
    this.drop.scale.y = Math.max(0.1, p.y - floorY - 3);

    this.sun.position.copy(p).add(tmp.set(...this.stage.sun.at).normalize().multiplyScalar(1200));
    this.sun.target.position.copy(p);
    this.sun.target.updateMatrixWorld();
    for (const l of this.flashes) l.intensity *= Math.max(0, 1 - dt * 5);

    const hot = this.speed / this.stage.speed + (this.boosting ? 0.5 : 0);
    this.ship.flame.uniforms.uTime!.value = this.time;
    this.ship.flame.uniforms.uPower!.value = hot;
    for (const f of this.ship.flames) f.scale.set(1, 1, 1 + hot * 2.6 + Math.random() * 0.5);
    for (const l of this.ship.lights) l.visible = l.userData.strobe ? this.time % 1.2 < 0.08 : this.time % 1 < 0.6;
    const vapour = shown ? (this.boosting ? 0.6 : 0.15) + Math.min(0.5, Math.abs(this.vx) / 200) + (this.rolling > 0 ? 0.6 : 0) : 0;
    this.ship.tips.forEach((tip, i) => {
      const at = g.localToWorld(tmp.set(...tip));
      this.trails[i]!.push(at.clone(), new Vector3(0, 0.2, 0), vapour * 0.4);
    });
    if (shown && dt > 0) for (const f of this.ship.flames) {
      const w = f.getWorldPosition(tmp);
      this.fx.trail(w.x, w.y, w.z, 0, 0, 60, hot * 0.5, false);
    }
    // Foes' engines.
    for (const f of this.foes) if (f.alive && f.kind === "fighter" && dt > 0 && Math.random() < 0.6) this.fx.trail(f.pos.x, f.pos.y, f.pos.z + 4, 0, 0, 0, 0.7, true);

    this.floor.update(p.z, this.time);
    this.fx.tick(dt, this.camera.position);
    const space = this.stage.floor === "none";
    this.debris.tick(dt, space ? 0 : 60, (x, z) => (space ? -1e9 : groundAt(this.course, x, z)), this.fx);
    this.myBolts.draw(this.shots);
    this.theirBolts.draw(this.theirs);
    for (const w of this.waves) w.age += dt;
    this.waves = this.waves.filter((w) => w.age < w.life);
    this.flashRGBA[3] = Math.max(0, this.flashRGBA[3] - dt * 1.4);
    if (this.finish) this.finish.render(this.scene, this.camera, this.waves, this.flashRGBA, this.still);
    else this.renderer.render(this.scene, this.camera);
  }
  private setFov(f: number) {
    if (Math.abs(this.camera.fov - f) > 0.05) { this.camera.fov += (f - this.camera.fov) * 0.1; this.camera.updateProjectionMatrix(); }
  }

  /** Where a point is on the screen, 0 to 1 across and down, and whether it's in front of the camera. */
  project(at: Vector3): { x: number; y: number; front: boolean } {
    const v = at.clone().project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2, front: v.z < 1 };
  }
  /** What can be locked or shot, for the display. */
  targets() {
    const out: { at: Vector3; r: number; hp: number; locked: boolean }[] = [];
    for (const f of this.foes) if (f.alive && this.pos.z - f.pos.z > 60 && this.pos.z - f.pos.z < 1300) out.push({ at: f.ground ? f.pos.clone().setY(f.pos.y + 5) : f.pos, r: f.r, hp: f.hp / f.max, locked: this.locks.includes(f) });
    if (this.boss && (this.boss.phase === "fight" || this.boss.phase === "open")) for (const p of this.boss.model.parts) if (p.hp > 0 && this.partOpen(p)) out.push({ at: this.partAt(p), r: p.r, hp: p.hp / p.max, locked: this.locks.includes(p) });
    return out;
  }
  get bossHealth() {
    return this.boss && this.boss.phase !== "arrive" ? this.boss.hp / this.boss.max : null;
  }

  dispose() {
    this.finish?.dispose();
    this.floor.dispose();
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

