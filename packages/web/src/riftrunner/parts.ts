// What the course is built of, as models: gates, beams, pillars, vents, rings, pickups, mines, and
// the five bosses. Everything faces down -Z (toward where the ship is going) with +Y up. The ships
// and ground guns themselves are Skyrift's (../skyrift/models.ts).
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
  type Texture,
} from "three";
import { dreadnought, objective, raider, sam, tank, turret, type Kit } from "../skyrift/models";
import { triplanar } from "../skyrift/terrain";
import type { BossKind, PickKind, Style } from "./course";

const glow = (hex: number, much: number) => new Color(hex).multiplyScalar(much);
const lit = (hex: number, much: number, extra: Partial<MeshBasicMaterial> = {}) => Object.assign(new MeshBasicMaterial({ color: glow(hex, much), toneMapped: false }), extra);

/**
 * Things the camera sees the ship past: drawn thinned out (every other dot left out) once the ship
 * has gone by them, so a wall between the camera and the ship never hides it.
 */
export const fade = { uShipZ: { value: 0 }, uCamZ: { value: 0 } };
export function fadeBehind<M extends Material>(m: M): M {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before?.call(m, shader, renderer);
    shader.uniforms.uShipZ = fade.uShipZ;
    shader.uniforms.uCamZ = fade.uCamZ;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vFadeZ;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvFadeZ = (modelMatrix * vec4(transformed, 1.0)).z;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFadeZ;\nuniform float uShipZ, uCamZ;")
      .replace(
        "void main() {",
        `void main() {
          if (vFadeZ > uShipZ + 6.0 && vFadeZ < uCamZ) {
            vec2 cell = floor(gl_FragCoord.xy);
            if (mod(cell.x + cell.y, 2.0) < 1.0 || mod(cell.y, 2.0) < 1.0) discard;
          }`,
      );
  };
  m.customProgramCacheKey = () => "fade-behind";
  return m;
}

export interface Looks {
  wall: MeshStandardMaterial;
  trim: MeshBasicMaterial;
  field: MeshBasicMaterial;
  pillar: MeshStandardMaterial;
  rock: MeshStandardMaterial;
  beam: MeshBasicMaterial;
  emitter: MeshStandardMaterial;
}

/** The materials a stage's course is drawn in. */
export function looksFor(style: Style, kit: Kit, rock: Texture | null, hull: Texture | null): Looks {
  const trimColour = { station: 0x5ae8ff, fence: 0xffb24a, ice: 0x8ae0ff, obsidian: 0xff6a2a, hull: 0xff3a2a }[style];
  const wall = new MeshStandardMaterial({ color: style === "hull" ? 0x70767f : style === "station" ? 0x8a909a : 0x3a3f48, roughness: 0.55, metalness: 0.6, map: hull, envMapIntensity: 0.9 });
  const pillarLook: Record<Style, () => MeshStandardMaterial> = {
    station: () => new MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.5, metalness: 0.7, map: hull }),
    hull: () => new MeshStandardMaterial({ color: 0x5a1e22, roughness: 0.5, metalness: 0.6, map: hull }),
    fence: () => new MeshStandardMaterial({ color: 0xc07048, roughness: 0.95, map: rock }),
    ice: () => new MeshStandardMaterial({ color: 0xcfe8f6, roughness: 0.25, metalness: 0.1, map: rock, envMapIntensity: 1.4 }),
    obsidian: () => new MeshStandardMaterial({ color: 0x1c1416, roughness: 0.2, metalness: 0.4, map: rock, emissive: new Color(0x2a0802) }),
  };
  // Laid on by world position, so a long wall or a tall column isn't one picture stretched over it.
  const pillar = pillarLook[style]();
  triplanar(wall, 1 / 48);
  triplanar(pillar, style === "station" || style === "hull" ? 1 / 40 : 1 / 60);
  return {
    wall: fadeBehind(wall),
    trim: lit(trimColour, 3),
    field: lit(trimColour, 0.9, { transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }),
    pillar: fadeBehind(pillar),
    rock: fadeBehind(kit.rock.clone()),
    beam: lit(0xff3a3a, 5),
    emitter: new MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.4, metalness: 0.8 }),
  };
}

const add = (g: Group, geo: BoxGeometry | CylinderGeometry | ConeGeometry | SphereGeometry | TorusGeometry | IcosahedronGeometry | OctahedronGeometry, m: Material, x = 0, y = 0, z = 0) => {
  const mesh = new Mesh(geo, m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
};

/** A wall from side to side with a hole, its frame lit. `side` is how far out the wall goes each way. */
export function gateModel(l: Looks, style: Style, hole: { x: number; y: number; w: number; h: number }, side: number, top: number): Group {
  const g = new Group();
  const t = 5;
  const left = hole.x - hole.w / 2, right = hole.x + hole.w / 2, low = hole.y - hole.h / 2, high = hole.y + hole.h / 2;
  const solid = style === "station" || style === "hull";
  const m = solid ? l.wall : l.field;
  const box = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 < 0.5 || y1 - y0 < 0.5) return;
    add(g, new BoxGeometry(x1 - x0, y1 - y0, solid ? t : 1), m, (x0 + x1) / 2, (y0 + y1) / 2, 0);
  };
  box(-side, left, -10, top);
  box(right, side, -10, top);
  box(left, right, high, top);
  box(left, right, -10, low);
  // The hole's lit frame, so it stands out at a glance.
  const e = 1.6;
  add(g, new BoxGeometry(hole.w + e * 2, e, t + 1), l.trim, hole.x, low - e / 2, 0);
  add(g, new BoxGeometry(hole.w + e * 2, e, t + 1), l.trim, hole.x, high + e / 2, 0);
  add(g, new BoxGeometry(e, hole.h, t + 1), l.trim, left - e / 2, hole.y, 0);
  add(g, new BoxGeometry(e, hole.h, t + 1), l.trim, right + e / 2, hole.y, 0);
  if (!solid) {
    // A force fence: posts at the ends and along it, a lit bar along the top.
    for (let x = -side; x <= side; x += 60) add(g, new BoxGeometry(5, top + 10, 5), l.emitter, x, top / 2 - 5, 0);
    add(g, new BoxGeometry(side * 2, 2, 2), l.trim, 0, top, 0);
  } else {
    // Bulkhead ribs either side of the hole.
    for (const x of [left - 14, right + 14]) add(g, new BoxGeometry(6, top + 10, t + 4), l.wall, x, top / 2 - 5, 0);
  }
  return g;
}

/** A beam across the course, between two emitters. The beam is `children[0]`. */
export function laserModel(l: Looks, side: number): Group {
  const g = new Group();
  const beam = add(g, new CylinderGeometry(1.1, 1.1, side * 2, 8), l.beam);
  beam.rotation.z = Math.PI / 2;
  const halo = add(g, new CylinderGeometry(3.2, 3.2, side * 2, 8), lit(0xff2a2a, 1, { transparent: true, opacity: 0.25, depthWrite: false, blending: AdditiveBlending }));
  halo.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    add(g, new BoxGeometry(8, 12, 8), l.emitter, s * side, 0, 0);
    add(g, new SphereGeometry(2.4, 10, 8), l.beam, s * (side - 4.5), 0, 0);
  }
  return g;
}

/** A column for the ship to weave round, by place: girders, hoodoos, ice spires, obsidian spikes. */
export function pillarModel(l: Looks, style: Style, r: number, top: number): Group {
  const g = new Group();
  if (style === "station" || style === "hull") {
    add(g, new BoxGeometry(r * 1.6, top + 40, r * 1.6), l.pillar, 0, top / 2 - 20, 0);
    for (let y = 20; y < top; y += 40) add(g, new BoxGeometry(r * 1.9, 3, r * 1.9), l.trim, 0, y, 0);
  } else if (style === "fence") {
    // A hoodoo: stacked lumps, a cap on top.
    for (let y = 0, k = 0; y < top; k++) {
      const h = 18 + (k % 3) * 6, w = r * (0.85 + ((k * 37) % 10) / 30);
      const lump = add(g, new CylinderGeometry(w, w * 1.1, h, 9), l.pillar, 0, y + h / 2, 0);
      lump.rotation.y = k;
      y += h;
    }
    add(g, new CylinderGeometry(r * 1.4, r * 1.1, 6, 9), l.pillar, 0, top + 3, 0);
  } else if (style === "ice") {
    add(g, new ConeGeometry(r * 1.2, top * 1.15, 7), l.pillar, 0, (top * 1.15) / 2, 0);
    add(g, new ConeGeometry(r * 0.6, top * 0.6, 6), l.pillar, r * 0.9, top * 0.3, r * 0.3);
  } else {
    add(g, new ConeGeometry(r, top * 1.1, 5), l.pillar, 0, (top * 1.1) / 2, 0).rotation.y = 0.4;
    add(g, new ConeGeometry(r * 0.5, top * 0.5, 5), l.pillar, -r * 0.8, top * 0.25, 0).rotation.z = 0.3;
  }
  return g;
}

/** A fire vent: a glowing ring in the floor; its column of fire is `children[1]`. */
export function ventModel(r: number): Group {
  const g = new Group();
  const rim = add(g, new TorusGeometry(r, 2, 6, 20), lit(0xff7a2a, 2.5));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.5;
  const column = add(g, new CylinderGeometry(r * 0.8, r * 1.1, 90, 14, 1, true), lit(0xff8a3a, 2.2, { transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  column.position.y = 45;
  return g;
}

/** A ring of light to fly through. */
export function ringModel(): Group {
  const g = new Group();
  add(g, new TorusGeometry(10, 1.1, 8, 28), lit(0xffd24a, 3));
  add(g, new TorusGeometry(7.5, 0.4, 6, 28), lit(0xfff0a0, 2));
  return g;
}

/** A pickup: a spinning crystal in the colour of what it gives. */
export function pickupModel(what: PickKind): Group {
  const colour = { shield: 0x5ae8ff, repair: 0x7dff9a, spread: 0xff7a4a, missiles: 0xffd24a }[what];
  const g = new Group();
  add(g, new OctahedronGeometry(4.5, 0), lit(colour, 2.6));
  add(g, new TorusGeometry(7, 0.5, 6, 24), lit(colour, 1.6)).rotation.x = Math.PI / 2;
  return g;
}

/** A floating mine: a dark ball of spikes with a blinking eye. The eye is `children[1]`. */
export function mineModel(kit: Kit): Group {
  const g = new Group();
  add(g, new IcosahedronGeometry(4, 0), kit.foeDark);
  add(g, new SphereGeometry(1.6, 8, 6), lit(0xff3a2a, 4), 0, 0, -3.4);
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0.6, 0.6, -0.6], [-0.6, -0.6, 0.6]]) {
    const s = add(g, new ConeGeometry(0.9, 3.4, 5), kit.metal, x! * 4.6, y! * 4.6, z! * 4.6);
    s.lookAt(new Vector3(x! * 10, y! * 10, z! * 10));
    s.rotateX(Math.PI / 2);
  }
  return g;
}

/** A boss's part to be shot off: where it sits on the boss, and what it does. */
export interface BossPart {
  at: Vector3;
  kind: "gun" | "launcher" | "core";
  mesh: Group | Mesh;
  hp: number;
  max: number;
  r: number;
}
export interface BossModel {
  group: Group;
  parts: BossPart[];
  /** How high it flies (or stands, on the ground). */
  y: number;
  /** Covers over the core that open when every other part is gone. */
  seal: Group | null;
  /** Or a shield round it, that drops then. */
  shield: Mesh | null;
}

/** The five bosses: their bodies, and the guns, launchers and core on them. */
export function bossModel(kind: BossKind, kit: Kit, looks: Looks): BossModel {
  const g = new Group();
  const parts: BossPart[] = [];
  const part = (kind: BossPart["kind"], x: number, y: number, z: number, scale = 1) => {
    const mesh = kind === "gun" ? turret(kit) : kind === "launcher" ? sam(kit) : coreModel();
    mesh.scale.setScalar(scale);
    mesh.position.set(x, y, z);
    // Guns on a boss face back at the ship chasing it.
    if (kind !== "core") mesh.rotation.y = Math.PI;
    g.add(mesh);
    const hp = kind === "core" ? 90 : kind === "launcher" ? 30 : 22;
    parts.push({ at: new Vector3(x, y, z), kind, mesh, hp, max: hp, r: kind === "core" ? 14 : 8 * scale });
  };
  let y = 40, seal: Group | null = null;
  if (kind === "carrier") {
    // The flagship's smaller sister: its stern toward the ship, guns on the deck.
    const d = dreadnought(kit);
    d.group.scale.setScalar(0.12);
    d.group.remove(d.seal, d.core);
    g.add(d.group);
    y = 46;
    part("gun", -26, 12, 40, 0.9); part("gun", 26, 12, 40, 0.9);
    part("gun", -46, 0, 70, 0.8); part("gun", 46, 0, 70, 0.8);
    part("launcher", 0, 22, 20, 1);
    part("core", 0, 6, 76);
  } else if (kind === "crawler") {
    // A fortress on treads, as wide as the trench.
    add(g, new BoxGeometry(120, 26, 110), kit.foe, 0, 19, 0);
    for (const s of [-1, 1]) {
      add(g, new BoxGeometry(18, 18, 124), kit.foeDark, s * 62, 9, 0);
      for (let z = -50; z <= 50; z += 20) add(g, new CylinderGeometry(8, 8, 20, 10), kit.metal, s * 62, 9, z).rotation.z = Math.PI / 2;
    }
    add(g, new BoxGeometry(60, 20, 50), kit.foeDark, 0, 42, 10);
    add(g, new BoxGeometry(40, 3, 3), looks.trim, 0, 33, 56);
    y = 0;
    part("gun", -40, 32, 40, 1.1); part("gun", 40, 32, 40, 1.1);
    part("launcher", -24, 52, 0, 1); part("launcher", 24, 52, 0, 1);
    part("gun", 0, 52, 30, 1);
    part("core", 0, 30, 58);
  } else if (kind === "citadel") {
    // A floating fortress of ice and steel, round a radar mast.
    add(g, new CylinderGeometry(50, 30, 30, 8), kit.hullWhite, 0, 0, 0);
    add(g, new ConeGeometry(30, 50, 8), looks.pillar, 0, -40, 0).rotation.x = Math.PI;
    const dome = objective(kit, "ice", false);
    dome.scale.setScalar(1.1);
    dome.position.y = 14;
    g.add(dome);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(g, new ConeGeometry(6, 40, 6), looks.pillar, Math.cos(a) * 48, 20, Math.sin(a) * 48);
    }
    y = 50;
    part("gun", -42, 16, 30, 0.9); part("gun", 42, 16, 30, 0.9);
    part("launcher", -30, 16, -24, 0.9); part("launcher", 30, 16, -24, 0.9);
    part("gun", 0, 52, 20, 0.8);
    part("core", 0, -6, 52);
  } else if (kind === "magma") {
    // A barge riding the lava, its fuel drum glowing.
    add(g, new BoxGeometry(110, 16, 140), kit.foeDark, 0, 8, 0);
    add(g, new BoxGeometry(100, 4, 128), kit.red, 0, 17, 0);
    const silo = objective(kit, "lava", false);
    silo.scale.setScalar(0.7);
    silo.position.set(0, 18, -20);
    g.add(silo);
    for (const s of [-1, 1]) add(g, new BoxGeometry(14, 22, 30), kit.foe, s * 46, 28, 40);
    y = 0;
    part("gun", -46, 40, 40, 1); part("gun", 46, 40, 40, 1);
    part("launcher", -30, 19, 64, 1); part("launcher", 30, 19, 64, 1);
    part("gun", 0, 60, -10, 1);
    part("core", 0, 34, 66);
  } else {
    // The flagship's reactor: a ball of light in a cage of shield generators, behind its seal.
    add(g, new CylinderGeometry(70, 80, 30, 12), kit.foeDark, 0, -20, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      add(g, new BoxGeometry(6, 70, 6), kit.foe, Math.cos(a) * 62, 20, Math.sin(a) * 62);
    }
    add(g, new TorusGeometry(64, 3, 6, 40), looks.trim, 0, 52, 0).rotation.x = Math.PI / 2;
    for (const [x, z] of [[-48, 30], [48, 30], [-48, -30], [48, -30]] as const) {
      const gen = objective(kit, "space", true);
      gen.scale.setScalar(0.5);
      gen.position.set(x, -6, z);
      g.add(gen);
      parts.push({ at: new Vector3(x, 5, z), kind: "launcher", mesh: gen, hp: 30, max: 30, r: 9 });
    }
    y = 40;
    part("gun", -30, 40, 50, 1); part("gun", 30, 40, 50, 1);
    part("core", 0, 22, 30);
    seal = new Group();
    seal.position.set(0, 22, 30);
    for (let i = 0; i < 6; i++) {
      const petal = new Mesh(new SphereGeometry(20, 10, 6, (i * Math.PI) / 3, Math.PI / 3, 0, Math.PI / 2), kit.foeDark);
      petal.rotation.x = Math.PI / 2;
      petal.userData.angle = (i * Math.PI) / 3 + Math.PI / 6;
      seal.add(petal);
    }
    g.add(seal);
  }
  // Until everything else is shot off, the core sits in a shield that bolts spark off.
  const core = parts.find((p) => p.kind === "core");
  let shield: Mesh | null = null;
  if (core && !seal) {
    shield = new Mesh(new SphereGeometry(19, 24, 16), lit(0x5ae8ff, 1.4, { transparent: true, opacity: 0.22, depthWrite: false, blending: AdditiveBlending }));
    shield.position.copy(core.at);
    g.add(shield);
  }
  return { group: g, parts, y, seal, shield };
}

/** A boss's heart: a ball of light with rings round it. */
function coreModel(): Group {
  const g = new Group();
  add(g, new SphereGeometry(11, 20, 14), lit(0x7ae8ff, 4.5));
  add(g, new TorusGeometry(15, 1.2, 6, 32), lit(0x5ae8ff, 2.4));
  add(g, new TorusGeometry(15, 1.2, 6, 32), lit(0x5ae8ff, 2.4)).rotation.y = Math.PI / 2;
  return g;
}

/** A raider fighter, a bit bigger than Skyrift's so it reads from the high camera. */
export function fighterModel(kit: Kit): Group {
  const g = raider(kit);
  g.scale.setScalar(1.25);
  return g;
}
export { tank, turret, sam };
