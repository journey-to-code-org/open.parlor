// Every ship, gun and building in Skyrift, made of plain shapes in code. Each faces down -Z (its
// nose) with +Y up, about its own middle. Glowing parts are drawn brighter than white so the glow
// pass (arcade/finish3d.ts) catches them.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  ShaderMaterial,
  type Material,
  type Texture,
} from "three";
import { fbm } from "./noise";

/** A colour brighter than white, for things that glow. */
export const glow = (hex: number, much: number) => new Color(hex).multiplyScalar(much);
const lit = (hex: number, much: number) => new MeshBasicMaterial({ color: glow(hex, much), toneMapped: false });

export interface Kit {
  hull: MeshStandardMaterial;
  hullWhite: MeshStandardMaterial;
  red: MeshStandardMaterial;
  dark: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  foe: MeshStandardMaterial;
  foeDark: MeshStandardMaterial;
  metal: MeshStandardMaterial;
  concrete: MeshStandardMaterial;
  rock: MeshStandardMaterial;
}

/** The materials, made once a mission with its hull and rock pictures. */
export function makeKit(hullMap: Texture | null, rockMap: Texture | null): Kit {
  const m = (colour: number, rough: number, metal: number, map: Texture | null = null) =>
    new MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal, map, envMapIntensity: 0.9 });
  return {
    // The player's ship is painted plain, as in the title picture; the plating is for big things.
    hull: m(0x5a78c0, 0.38, 0.5),
    hullWhite: m(0xd4dae2, 0.62, 0.12),
    red: m(0xb22a2a, 0.45, 0.3),
    dark: m(0x22262e, 0.6, 0.6),
    glass: new MeshStandardMaterial({ color: 0x0d1a2a, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.6 }),
    foe: m(0x5a1e22, 0.5, 0.6, hullMap),
    foeDark: m(0x1c1416, 0.55, 0.7),
    metal: m(0x8a8f98, 0.45, 0.8, hullMap),
    concrete: m(0x6f6a64, 0.85, 0.1, hullMap),
    rock: m(0xb8aea4, 0.95, 0.0, rockMap),
  };
}

function wing(span: number, root: number, tip: number, sweep: number, thick: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, 0);
  s.lineTo(span, sweep);
  s.lineTo(span, sweep + tip);
  s.lineTo(0, root);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.3, bevelSize: thick * 0.3, bevelSegments: 1 });
  // Lie it flat: shape's x along the span, shape's y back along +Z.
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  // Extruded shapes' pictures are laid on in their own units: bring them to one picture across.
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / span, uv.getY(i) / span);
  return g;
}

/** A body of diamond cross-section, `length` long down Z, `wide` across and `high` up. */
function body(length: number, wide: number, high: number, noseLong: number): BufferGeometry {
  const g = new CylinderGeometry(1, 1, length, 6, 1);
  g.rotateX(Math.PI / 2);
  g.scale(wide, high, 1);
  const nose = new ConeGeometry(1, noseLong, 6);
  nose.rotateX(-Math.PI / 2);
  nose.scale(wide, high, 1);
  nose.translate(0, 0, -length / 2 - noseLong / 2);
  return merge([g, nose]);
}

/** Join geometries into one (positions, normals and uvs only). */
function merge(parts: BufferGeometry[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.getAttribute("position").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
    const u = g.getAttribute("uv");
    if (u) uv.push(...(u.array as Float32Array));
    else for (let i = 0; i < g.getAttribute("position").count; i++) uv.push(0, 0);
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  return out;
}

const add = (group: Group, g: BufferGeometry, mat: Material, x = 0, y = 0, z = 0) => {
  const mesh = new Mesh(g, mat);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
};

export interface ShipModel {
  group: Group;
  /** The engines' flames, scaled with the throttle. */
  flames: Mesh[];
  /** Where the guns are, in the ship's own space. */
  guns: [number, number, number][];
  /** Lights that blink: red on the left tip, green on the right, white at the tail. */
  lights: Mesh[];
  /** Where the wing tips are, for vapour trails. */
  tips: [number, number, number][];
  /** The flames' shader, whose power follows the throttle. */
  flame: ShaderMaterial;
}

/** A flame: white-hot at the nozzle, orange, then nothing, flickering. `uPower` is 0 to about 1.5. */
export function flameMaterial(hot: number, cool: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uHot: { value: new Color(hot) }, uCool: { value: new Color(cool) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime, uPower; uniform vec3 uHot, uCool; varying vec2 vUv;
      void main(){
        float t = vUv.y;
        float flick = 0.85 + 0.15 * sin(uTime * 63.0 + vUv.x * 40.0) * sin(uTime * 41.0);
        float a = pow(1.0 - t, 1.6) * flick;
        vec3 c = mix(uHot * 2.0, uCool * 1.8, smoothstep(0.0, 0.45, t));
        gl_FragColor = vec4(c * a * (0.4 + uPower * 0.6), 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });
}

/** The paint a pilot's ship gets: the first is the one in the title picture. */
export const LIVERIES = [0x5a78c0, 0x4aa06a, 0xd0782a, 0x8a5ac8, 0xc84a5a, 0x3ab0c0] as const;

/** A pilot's ship: blue and white (or another livery), red-striped, two big engines. About 14 long. */
export function playerShip(kit: Kit, livery: number = LIVERIES[0]): ShipModel {
  const g = new Group();
  const paint = livery === LIVERIES[0] ? kit.hull : kit.hull.clone();
  if (paint !== kit.hull) paint.color.set(livery);
  add(g, body(9, 1.25, 0.9, 4), paint);
  // The spine and its stripe.
  add(g, new BoxGeometry(0.9, 0.5, 6), kit.hullWhite, 0, 0.75, 0.6);
  add(g, new BoxGeometry(0.3, 0.52, 5), kit.red, 0, 0.78, 0.8);
  // The canopy.
  const canopy = add(g, new SphereGeometry(1, 16, 10), kit.glass, 0, 0.75, -2.6);
  canopy.scale.set(0.7, 0.55, 1.8);
  // Wings, swept back, white with a red band.
  for (const side of [-1, 1]) {
    const w = add(g, wing(6.2, 5.2, 1.4, 4.2, 0.22), kit.hullWhite, side * 0.9, -0.15, -0.8);
    if (side < 0) w.scale.x = -1;
    const band = add(g, wing(4.2, 1, 0.7, 2.8, 0.24), kit.red, side * 2.6, -0.14, 0.9);
    if (side < 0) band.scale.x = -1;
    // Wing-tip cannons.
    const gun = add(g, new CylinderGeometry(0.12, 0.12, 3.2, 6), kit.dark, side * 6.8, -0.1, 2.4);
    gun.rotation.x = Math.PI / 2;
    // Tail fins, canted out.
    const fin = add(g, wing(2.6, 2.6, 0.9, 1.9, 0.16), paint, side * 1.1, 0.5, 2.6);
    fin.rotation.z = side * (Math.PI / 2 - 0.35);
    if (side < 0) fin.scale.x = -1;
  }
  // The engines.
  const flames: Mesh[] = [];
  const flame = flameMaterial(0xfff0d0, 0xff6a1a);
  for (const side of [-1, 1]) {
    const pod = add(g, new CylinderGeometry(0.85, 0.95, 4.2, 12), kit.metal, side * 1.55, -0.1, 3.4);
    pod.rotation.x = Math.PI / 2;
    const ring = add(g, new TorusGeometry(0.82, 0.14, 6, 16), kit.dark, side * 1.55, -0.1, 5.5);
    ring.rotation.y = 0;
    const core = add(g, new CylinderGeometry(0.7, 0.7, 0.1, 12), lit(0xff8a3a, 1.35), side * 1.55, -0.1, 5.5);
    core.rotation.x = Math.PI / 2;
    const cone = new Mesh(new ConeGeometry(0.6, 1, 14, 1, true), flame);
    cone.geometry.rotateX(Math.PI / 2);
    cone.geometry.translate(0, 0, 0.5);
    cone.position.set(side * 1.55, -0.1, 5.6);
    g.add(cone);
    flames.push(cone);
  }
  // Navigation lights, and a glow along the canopy's edge.
  const lights = [
    add(g, new SphereGeometry(0.22, 8, 6), lit(0xff2a2a, 6), -7.1, 0, 1.2),
    add(g, new SphereGeometry(0.22, 8, 6), lit(0x2aff6a, 6), 7.1, 0, 1.2),
    add(g, new SphereGeometry(0.18, 8, 6), lit(0xffffff, 8), 0, 1.15, 3.6),
  ];
  lights[2]!.userData.strobe = true;
  const rim = add(g, new TorusGeometry(0.72, 0.05, 4, 24), lit(0x7ae8ff, 2.5), 0, 0.82, -2.6);
  rim.scale.set(1, 2.4, 1);
  rim.rotation.x = Math.PI / 2;
  return { group: g, flames, guns: [[-6.8, -0.1, -0.5], [6.8, -0.1, -0.5]], lights, tips: [[-7, 0, 1.4], [7, 0, 1.4]], flame };
}

/** A raider fighter: dark red, forward-swept, a single red eye of an engine. About 11 long. */
export function raider(kit: Kit): Group {
  const g = new Group();
  add(g, body(7, 1.1, 0.8, 3), kit.foe);
  for (const side of [-1, 1]) {
    const w = add(g, wing(5, 2.2, 3.4, -2.6, 0.2), kit.foeDark, side * 0.8, 0, 0.6);
    if (side < 0) w.scale.x = -1;
    const blade = add(g, new BoxGeometry(0.18, 2.6, 2.2), kit.foe, side * 5.6, 0, -1.6);
    blade.rotation.z = side * 0.15;
    add(g, new BoxGeometry(0.2, 0.2, 0.6), lit(0xff2a2a, 3), side * 5.6, 1.2, -2.6);
  }
  const eye = add(g, new SphereGeometry(0.4, 10, 8), lit(0xff3a2a, 4), 0, 0.55, -2.4);
  eye.scale.set(1.4, 0.6, 1);
  const engine = add(g, new CylinderGeometry(0.75, 0.75, 0.1, 12), lit(0xff4a3a, 4), 0, 0, 3.6);
  engine.rotation.x = Math.PI / 2;
  return g;
}

/** A gun on the ground: a squat base and a head with two barrels. Its head is `children[1]`. */
export function turret(kit: Kit): Group {
  const g = new Group();
  add(g, new CylinderGeometry(5, 6.5, 4, 8), kit.concrete, 0, 2, 0);
  const head = new Group();
  head.position.y = 6;
  g.add(head);
  add(head, new BoxGeometry(6, 3.4, 6), kit.foeDark);
  for (const side of [-1, 1]) {
    const b = add(head, new CylinderGeometry(0.4, 0.5, 7, 6), kit.metal, side * 1.4, 0.4, -5);
    b.rotation.x = Math.PI / 2;
  }
  add(head, new BoxGeometry(1.6, 0.6, 0.3), lit(0xff3a2a, 3), 0, 0.6, -3.1);
  return g;
}

/** A tank: a hull on treads and a turret; its turret is `children[3]`. */
export function tank(kit: Kit): Group {
  const g = new Group();
  add(g, new BoxGeometry(7, 2.4, 10), kit.foe, 0, 2.2, 0);
  add(g, new BoxGeometry(1.8, 2, 11), kit.foeDark, -4, 1.2, 0);
  add(g, new BoxGeometry(1.8, 2, 11), kit.foeDark, 4, 1.2, 0);
  const top = new Group();
  top.position.y = 4.2;
  g.add(top);
  add(top, new BoxGeometry(4.6, 1.8, 5), kit.foeDark);
  const barrel = add(top, new CylinderGeometry(0.35, 0.45, 7, 6), kit.metal, 0, 0.2, -5);
  barrel.rotation.x = Math.PI / 2;
  add(top, new BoxGeometry(1, 0.4, 0.3), lit(0xff7a2a, 3), 0, 0.7, -2.6);
  return g;
}

/** A missile battery: a block with a rack of tubes that leans toward its target; the rack is `children[1]`. */
export function sam(kit: Kit): Group {
  const g = new Group();
  add(g, new BoxGeometry(8, 3, 8), kit.concrete, 0, 1.5, 0);
  const rack = new Group();
  rack.position.y = 4.5;
  g.add(rack);
  for (let i = 0; i < 4; i++) {
    const t = add(rack, new CylinderGeometry(0.8, 0.8, 6, 8), kit.foe, (i % 2 ? 1 : -1) * 1, i < 2 ? 0.9 : -0.9, 0);
    t.rotation.x = Math.PI / 2;
    add(rack, new CylinderGeometry(0.55, 0.55, 0.1, 8), lit(0xffc23a, 3), (i % 2 ? 1 : -1) * 1, i < 2 ? 0.9 : -0.9, -3.05).rotation.x = Math.PI / 2;
  }
  return g;
}

/** What the mission's targets look like, by place. Each has a glowing part that pulses: `userData.pulse`. */
export function objective(kit: Kit, biome: string, boss: boolean): Group {
  const g = new Group();
  const pulse = lit(0xffd24a, 4);
  if (boss) {
    // A shield generator: a sphere in two rings, on a stalk.
    add(g, new CylinderGeometry(3, 5, 16, 8), kit.metal, 0, 8, 0);
    add(g, new SphereGeometry(7, 20, 14), pulse, 0, 22, 0);
    for (const tilt of [0.4, -0.4]) add(g, new TorusGeometry(11, 0.8, 6, 32), kit.foeDark, 0, 22, 0).rotation.set(Math.PI / 2 + tilt, 0, 0);
  } else if (biome === "space") {
    // A raider beacon: a spinning open frame round a bright core.
    add(g, new SphereGeometry(8, 20, 14), pulse);
    for (let i = 0; i < 3; i++) add(g, new TorusGeometry(16, 1.4, 6, 24), kit.foe).rotation.set((i * Math.PI) / 3, i, 0);
    for (const s of [-1, 1]) add(g, new BoxGeometry(2, 50, 2), kit.foeDark, 0, s * 4, 0).rotation.z = s * 0.8;
  } else if (biome === "desert") {
    // A shield pylon: a tall tapering tower with a crown of light.
    add(g, new CylinderGeometry(3, 7, 70, 6), kit.foeDark, 0, 35, 0);
    add(g, new BoxGeometry(18, 3, 18), kit.concrete, 0, 1.5, 0);
    add(g, new SphereGeometry(6, 16, 12), pulse, 0, 76, 0);
    for (let i = 0; i < 3; i++) add(g, new BoxGeometry(1.4, 30, 1.4), kit.metal, Math.cos((i * 2 * Math.PI) / 3) * 5, 60, Math.sin((i * 2 * Math.PI) / 3) * 5).rotation.z = 0.12;
  } else if (biome === "ice") {
    // A radar dome on a mast, its dish turning.
    add(g, new CylinderGeometry(9, 11, 8, 12), kit.concrete, 0, 4, 0);
    const dome = add(g, new SphereGeometry(12, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), kit.hullWhite, 0, 8, 0);
    dome.scale.y = 0.9;
    add(g, new CylinderGeometry(0.8, 0.8, 18, 6), kit.metal, 0, 26, 0);
    const dish = add(g, new SphereGeometry(7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), kit.metal, 0, 34, 0);
    dish.rotation.x = Math.PI / 2;
    dish.material = kit.metal;
    (dish.material as MeshStandardMaterial).side = DoubleSide;
    add(g, new SphereGeometry(2, 10, 8), pulse, 0, 36, -2);
  } else {
    // A fuel silo: a tall drum banded in warning red, a glowing cap.
    add(g, new CylinderGeometry(10, 11, 46, 16), kit.metal, 0, 23, 0);
    for (const y of [10, 24, 38]) add(g, new CylinderGeometry(10.3, 10.3, 3, 16), kit.red, 0, y, 0);
    add(g, new CylinderGeometry(6, 10, 6, 16), kit.foeDark, 0, 49, 0);
    add(g, new CylinderGeometry(4, 4, 2, 12), pulse, 0, 53, 0);
  }
  g.userData.pulse = pulse;
  return g;
}

/** The way out: a ring with a shimmering middle. */
export function gate(): Group {
  const g = new Group();
  const ring = new Mesh(new TorusGeometry(60, 5, 12, 48), lit(0x5ae8ff, 3));
  g.add(ring);
  const inner = new Mesh(new TorusGeometry(52, 2, 8, 48), lit(0xb4f6ff, 2));
  g.add(inner);
  const sheet = new Mesh(new SphereGeometry(55, 24, 12), new MeshBasicMaterial({ color: glow(0x3ab4ff, 1.2), transparent: true, opacity: 0.22, depthWrite: false, side: DoubleSide, toneMapped: false }));
  sheet.scale.z = 0.08;
  g.add(sheet);
  return g;
}

/** Lumpy rocks: a few shapes to share among all the asteroids. Each is about radius 1. */
export function asteroidShapes(): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const g = new IcosahedronGeometry(1, 3);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + 0.32 * fbm(x * 1.6 + k * 7, y * 1.6 + z * 1.3 - k * 3, 4, 3 + k) + 0.08 * fbm(x * 6, z * 6 + y * 5, 2, 9);
      const squash = [1, 0.75, 1.15][k % 3]!;
      p.setXYZ(i, x * n, y * n * squash, z * n);
    }
    g.computeVertexNormals();
    out.push(g);
  }
  return out;
}

/** The flagship: a long hull of plates and towers, with its reactor in the middle. About 1400 long. */
export function dreadnought(kit: Kit): { group: Group; core: Mesh; seal: Group; mounts: [number, number, number][] } {
  const g = new Group();
  // Its own plating: lighter than the guns', so it shows against the dark.
  const plate = kit.metal.clone();
  plate.color.set(0xa4aab4);
  plate.metalness = 0.35;
  plate.roughness = 0.55;
  plate.emissive.set(0x141a24);
  const hull = (w: number, h: number, l: number, x: number, y: number, z: number, mat: Material = plate) => {
    const box = new BoxGeometry(w, h, l);
    // A picture every 60 metres or so, on every face.
    const uv = box.getAttribute("uv"), n = box.getAttribute("normal");
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      const [a, b] = ax > 0.5 ? [l, h] : ay > 0.5 ? [w, l] : [w, h];
      uv.setXY(i, (uv.getX(i) * a) / 180, (uv.getY(i) * b) / 180);
    }
    return add(g, box, mat, x, y, z);
  };
  hull(260, 90, 1100, 0, 0, 0);
  hull(180, 70, 300, 0, 0, -680, kit.foe);
  add(g, new ConeGeometry(110, 260, 4), kit.foe, 0, 0, -950).rotation.set(-Math.PI / 2, 0, Math.PI / 4);
  hull(420, 30, 360, 0, -20, 200, kit.foeDark);
  hull(110, 120, 200, 0, 100, 330, kit.foe);
  hull(60, 80, 80, 0, 190, 360, kit.foeDark);
  for (const side of [-1, 1]) {
    hull(60, 60, 700, side * 160, 30, -100);
    hull(30, 160, 40, side * 230, 0, 380, kit.foeDark);
    for (let i = 0; i < 4; i++) {
      const e = add(g, new CylinderGeometry(34, 40, 80, 16), kit.foeDark, side * (60 + i * 0), -10 + (i % 2) * 0, 560 + 0);
      e.rotation.x = Math.PI / 2;
      e.position.x = side * (40 + (i > 1 ? 90 : 0));
      e.position.y = i % 2 ? 30 : -30;
      const flame = add(g, new CylinderGeometry(28, 28, 2, 16), lit(0xff5a3a, 3), e.position.x, e.position.y, 601);
      flame.rotation.x = Math.PI / 2;
    }
    // Trench lights down the sides.
    for (let z = -500; z <= 500; z += 80) hull(4, 4, 30, side * 131, -10, z, lit(0xff3a2a, 2.5));
  }
  // The reactor: a glowing ball under a sealed dome on the back.
  const core = add(g, new SphereGeometry(38, 24, 16), lit(0x7ae8ff, 5), 0, 70, -120);
  const seal = new Group();
  seal.position.set(0, 70, -120);
  g.add(seal);
  for (let i = 0; i < 6; i++) {
    const petal = add(seal, new SphereGeometry(48, 12, 8, (i * Math.PI) / 3, Math.PI / 3, 0, Math.PI / 2), kit.foeDark);
    petal.userData.angle = (i * Math.PI) / 3 + Math.PI / 6;
  }
  // Where the shield generators stand on the hull.
  const mounts: [number, number, number][] = [[-90, 45, -420], [90, 45, -420], [-160, 60, 40], [160, 60, 40], [-185, -5, 260], [185, -5, 260]];
  return { group: g, core, seal, mounts };
}
