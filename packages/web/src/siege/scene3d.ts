// Siege Storm in 3-D, with three.js: Tower of Ryan's hexes as a field of glass tiles, the roads as
// rivers of light running to Ryan's castle in the middle, and Shapestorm's shapes as neon solids
// marching down them. Every shape is drawn twice, a dark glassy body and a glowing hull just behind
// it, so its outline burns; the picture is then finished as Over the Hill's and Shitstorm's are
// (arcade/finish3d.ts): what is brighter than white glows, a blast sends a ring of bent air out
// along the ground, and the corners are darker.
//
// Everything that comes in numbers (shapes of a kind, bullets, shots, shards, sparks) is one
// instanced mesh, so a full storm of bullets is a handful of draw calls and a phone keeps up. A
// machine that still falls behind is given fewer pixels.
//
// The camera never changes how much of the field it shows: it is fitted to the canvas when the
// canvas changes size, and otherwise only leans a little towards your ship and shakes. Watching,
// it swings slowly round the field. Words and the touch sticks are drawn on the flat canvas over it.
//
// Field units are a hundredth of a scene unit: the field is 60 across, x along x and the field's y
// along z.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PerspectiveCamera,
  Plane,
  PointLight,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TetrahedronGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  DirectionalLight,
  CanvasTexture,
  Points,
  PointsMaterial,
  type BufferGeometry as Geometry,
} from "three";
import { SIEGESTORM_GATE, SIEGESTORM_HEX, siegestormCellAt, type ArcadeEvent, type ArcadeThing, type ArcadeView } from "@journey-to-code/games";
import { finish3d, type Finish3d, type Wave3d } from "../arcade/finish3d";
import type { Overlay } from "./draw";

const K = 1 / 100;
/** How far the camera leans towards the action, at most, in scene units. */
const LEAN_MOST = 1.6;
const FIELD = 60;
const { cols: COLS, rows: ROWS, radius: HEX_R } = SIEGESTORM_HEX;
const GATE_CELL = SIEGESTORM_GATE.row * COLS + SIEGESTORM_GATE.col;
export const SEAT_HEX = [0x4fc3ff, 0xff5c7a, 0x5dff8f, 0xffd24a];
const TONE_HEX: Record<string, number> = { blue: 0x4fc3ff, red: 0xff4d6d, green: 0x5dff8f, gold: 0xffd24a, cyan: 0x5ff4ff, violet: 0xb57bff, pink: 0xff6ad5, orange: 0xff9a3d };
const toneHex = (t?: string) => TONE_HEX[t ?? ""] ?? 0xffffff;
const FOE_KINDS = ["trooper", "runner", "chaser", "splitter", "brute", "gunner"] as const;
const MAX_FOES = 300;
const MAX_BULLETS = 560;
const MAX_SHOTS = 260;
const MAX_SHARDS = 600;
const MAX_SPARKS = 2400;

// ---- Materials ---------------------------------------------------------------------------------

/** A dark glassy body that brightens where it is seen edge-on. Instance colours tint it. */
function glassMaterial(strength = 1) {
  return new ShaderMaterial({
    uniforms: { uRim: { value: 2.2 * strength }, uBase: { value: 0.16 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vC;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        vN = normalize(mat3(m) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uRim;
      uniform float uBase;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vC;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float rim = pow(f, 2.0);
        vec3 c = vC * (uBase + rim * uRim) + vec3(0.02, 0.025, 0.05);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** The glowing hull: back faces of a slightly bigger copy, brighter than white, so the outline burns. */
const hullMaterial = (much = 2.6) => new MeshBasicMaterial({ color: new Color(much, much, much), side: BackSide, toneMapped: false });
const glow = (hex: number, much = 2.5, extra: Partial<ConstructorParameters<typeof MeshBasicMaterial>[0]> = {}) => new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(much), toneMapped: false, ...extra });
const additive = (hex: number, much = 2, opacity = 1) => new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(much), toneMapped: false, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false });

/** A geometry scaled about its middle: for a hull. */
const grown = (g: Geometry, by: number) => g.clone().scale(by, by, by);

function starShape(points: number, outer: number, inner: number) {
  const s = new Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}

/** The shape each kind of foe is, about a unit across. */
function foeGeometry(kind: (typeof FOE_KINDS)[number]): Geometry {
  switch (kind) {
    case "trooper":
      return new BoxGeometry(1.3, 1.3, 1.3);
    case "runner":
      return new TetrahedronGeometry(1.05).rotateX(Math.PI / 5);
    case "chaser":
      return new OctahedronGeometry(1).scale(0.7, 1, 0.7);
    case "splitter":
      return new ExtrudeGeometry(starShape(3, 1.1, 0.45), { depth: 0.5, bevelEnabled: false }).translate(0, 0, -0.25).rotateX(-Math.PI / 2);
    case "brute":
      return new CylinderGeometry(1, 1, 1.2, 6);
    case "gunner":
      return new IcosahedronGeometry(1, 0);
  }
}

// ---- Pools -------------------------------------------------------------------------------------

/** Instanced things of one look, filled afresh each frame. */
function pool(scene: Scene, geometry: Geometry, material: Material, most: number, coloured = true) {
  const mesh = new InstancedMesh(geometry, material, most);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  if (coloured) mesh.setColorAt(0, new Color(1, 1, 1));
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const sc = new Vector3();
  const c = new Color();
  let n = 0;
  return {
    mesh,
    begin() {
      n = 0;
    },
    put(x: number, y: number, z: number, scale: number | [number, number, number], rot: Quaternion | null, colour?: number | Color) {
      if (n >= most) return;
      p.set(x, y, z);
      if (typeof scale === "number") sc.setScalar(scale);
      else sc.set(scale[0], scale[1], scale[2]);
      m.compose(p, rot ?? q.identity(), sc);
      mesh.setMatrixAt(n, m);
      if (coloured && colour !== undefined) mesh.setColorAt(n, typeof colour === "number" ? c.setHex(colour) : colour);
      n++;
    },
    end() {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  colour: Color;
  fall: number;
}

export interface Siege3d {
  resize(): void;
  draw(view: ArcadeView, overlay: Overlay & { watch?: boolean }): void;
  hear(events: readonly ArcadeEvent[]): void;
  toField(px: number, py: number): [number, number];
  dispose(): void;
}

/** The 3-D scene on `canvas`, with words and sticks on `flat` over it. Null where there is no WebGL. */
export function createSiege3d(canvas: HTMLCanvasElement, flat: HTMLCanvasElement): Siege3d | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x03040a, 1);
  let finish: Finish3d | null = null;
  try {
    finish = finish3d(renderer);
  } catch {
    finish = null;
  }
  const ctx = flat.getContext("2d")!;
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 1, 500);
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  scene.add(new HemisphereLight(0x6070ff, 0x100818, 0.9));
  const sun = new DirectionalLight(0xbfd0ff, 1.1);
  sun.position.set(20, 60, 40);
  scene.add(sun);

  // ---- The ground: a hex of glass for every cell, and a thin bright rim round each one you can build on.
  const cells: { col: number; row: number; x: number; z: number; cell: number }[] = [];
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++) {
      const [x, y] = siegestormCellAt(col, row);
      cells.push({ col, row, x: x * K, z: y * K, cell: row * COLS + col });
    }
  const tileGeo = new CylinderGeometry(HEX_R * K * 0.93, HEX_R * K * 0.97, 0.5, 6).translate(0, -0.25, 0);
  const [gateX, gateY] = siegestormCellAt(SIEGESTORM_GATE.col, SIEGESTORM_GATE.row);
  const tileMat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGate: { value: new Vector2(gateX * K, gateY * K) }, uR: { value: HEX_R * K * 0.93 }, uHurt: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vC;
      varying vec2 vLocal;
      varying vec2 vWorld;
      varying float vTop;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        vLocal = position.xz;
        vWorld = wp.xz;
        vTop = step(0.5, normal.y);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uGate;
      uniform float uR;
      uniform float uHurt;
      varying vec3 vC;
      varying vec2 vLocal;
      varying vec2 vWorld;
      varying float vTop;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 q = abs(vLocal);
        // How far out from the middle of the hex, 0 at the middle and 1 at the edge.
        float d = max(q.x, dot(q, vec2(0.5, 0.8660254))) / (uR * 0.8660254);
        float edge = smoothstep(0.78, 0.97, d);
        float inner = smoothstep(0.55, 0.0, d);
        // A pulse rippling out from the gate every few seconds, and a slow shimmer.
        float far = distance(vWorld, uGate);
        float ring = fract(uTime * 0.16);
        float pulse = exp(-pow((far - ring * 46.0) / 2.2, 2.0)) * (1.0 - ring);
        float twinkle = 0.75 + 0.25 * sin(uTime * 1.3 + hash(floor(vWorld * 0.35)) * 6.28);
        vec3 glass = mix(vec3(0.018, 0.022, 0.05), vC * 0.09, inner) ;
        vec3 c = glass + vC * edge * (0.9 * twinkle + pulse * 2.4) + vC * pulse * 0.25;
        c += vec3(1.0, 0.1, 0.2) * uHurt * edge * 1.5;
        c = mix(vec3(0.01, 0.012, 0.03) + vC * 0.05, c, vTop);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const tiles = new InstancedMesh(tileGeo, tileMat, cells.length);
  const rimGeo = new RingGeometry(HEX_R * K * 0.84, HEX_R * K * 0.92, 6, 1, Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
  const rims = new InstancedMesh(rimGeo, new MeshBasicMaterial({ color: new Color(1.15, 1.15, 1.15), toneMapped: false, transparent: true, opacity: 0.7, depthWrite: false }), cells.length);
  scene.add(tiles, rims);
  // An endless dark floor under the field, catching the light.
  const floorMat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vW;
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xz; gl_Position = projectionMatrix * viewMatrix * wp; }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        vec2 p = vW * 0.025;
        float n = fbm(p + vec2(uTime * 0.01, -uTime * 0.006));
        float m = fbm(p * 1.7 - vec2(uTime * 0.008, 0.0) + 4.0);
        vec3 c = vec3(0.012, 0.012, 0.03);
        c += vec3(0.32, 0.05, 0.35) * pow(n, 3.0) * 0.55 + vec3(0.02, 0.22, 0.35) * pow(m, 3.0) * 0.45;
        // Stars: a few, twinkling.
        vec2 cell = floor(vW * 0.6);
        float star = step(0.985, hash(cell)) * smoothstep(0.32, 0.0, length(fract(vW * 0.6) - 0.5));
        c += vec3(0.8, 0.85, 1.0) * star * (0.6 + 0.4 * sin(uTime * 2.0 + hash(cell) * 30.0));
        // Darker under the field, so it sits on the dark.
        float under = smoothstep(42.0, 26.0, distance(vW, vec2(30.0)));
        c *= 1.0 - under * 0.6;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const floor = new Mesh(new CylinderGeometry(160, 160, 0.1, 48), floorMat);
  floor.position.set(FIELD / 2, -2.5, FIELD / 2);
  scene.add(floor);
  // Motes of light drifting up through the field.
  const MOTES = 260;
  const moteGeo = new BufferGeometry();
  const motePos = new Float32Array(MOTES * 3);
  const moteSeed = Array.from({ length: MOTES }, () => [Math.random() * 64 - 2, Math.random() * 9, Math.random() * 64 - 2, 0.004 + Math.random() * 0.01]);
  moteGeo.setAttribute("position", new BufferAttribute(motePos, 3));
  const moteDot = document.createElement("canvas");
  moteDot.width = moteDot.height = 32;
  {
    const g = moteDot.getContext("2d")!;
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  }
  const motes = new Points(moteGeo, new PointsMaterial({ size: 0.28, map: new CanvasTexture(moteDot), color: new Color(0.9, 0.7, 1.6), transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
  motes.frustumCulled = false;
  scene.add(motes);
  let hurt = 0;
  let groundFor = "";
  let roadSet = new Set<number>();
  let closedSet = new Set<number>();
  let hoverWas = "";

  // ---- The roads: ribbons of light along the walk, with chevrons running to the gate.
  const roadMat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    side: DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.82, across) * (0.25 + 0.75 * smoothstep(0.55, 0.95, across));
        float run = fract(vUv.x * 0.55 - uTime * 0.9 - across * 0.35);
        float chevron = smoothstep(0.0, 0.12, run) * smoothstep(0.35, 0.12, run) * smoothstep(0.9, 0.2, across);
        float core = smoothstep(0.22, 0.0, across) * 0.6;
        vec3 c = vec3(1.0, 0.25, 0.6) * (edge * 1.6 + core) + vec3(1.0, 0.7, 0.9) * chevron * 2.2;
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const roadGroup = new Group();
  scene.add(roadGroup);
  const portals: Group[] = [];

  function ribbon(points: [number, number][], width: number): BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let along = 0;
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i]!;
      const prev = points[Math.max(0, i - 1)]!;
      const next = points[Math.min(points.length - 1, i + 1)]!;
      let dx = next[0] - prev[0];
      let dz = next[1] - prev[1];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      if (i > 0) along += Math.hypot(x - points[i - 1]![0], z - points[i - 1]![1]);
      pos.push(x - dz * width, 0.06, z + dx * width, x + dz * width, 0.06, z - dx * width);
      uv.push(along, 0, along, 1);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    return g;
  }

  /** Smoothed corners: each bend of the walk eased, so a road reads as a river and not a zig-zag. */
  function smooth(points: [number, number][]): [number, number][] {
    if (points.length < 3) return points;
    const out: [number, number][] = [points[0]!];
    for (let i = 1; i < points.length - 1; i++) {
      const [ax, az] = points[i - 1]!;
      const [bx, bz] = points[i]!;
      const [cx, cz] = points[i + 1]!;
      for (let t = 0; t <= 4; t++) {
        const s = t / 4;
        const ex = bx + (ax - bx) * 0.45;
        const ez = bz + (az - bz) * 0.45;
        const fx = bx + (cx - bx) * 0.45;
        const fz = bz + (cz - bz) * 0.45;
        out.push([(1 - s) * (1 - s) * ex + 2 * (1 - s) * s * bx + s * s * fx, (1 - s) * (1 - s) * ez + 2 * (1 - s) * s * bz + s * s * fz]);
      }
    }
    out.push(points[points.length - 1]!);
    return out;
  }

  function buildGround(view: ArcadeView) {
    const b = view.build!;
    const key = JSON.stringify(b.roads);
    if (key === groundFor) return;
    groundFor = key;
    closedSet = new Set(b.closed);
    roadSet = new Set(b.roads!.flat().map(([x, y]) => cells.find((c) => Math.abs(c.x - x * K) < 0.01 && Math.abs(c.z - y * K) < 0.01)?.cell ?? -1));
    const m = new Matrix4();
    const c = new Color();
    cells.forEach((cell, i) => {
      m.makeTranslation(cell.x, 0, cell.z);
      tiles.setMatrixAt(i, m);
      rims.setMatrixAt(i, m);
      tiles.setColorAt(i, c.setHex(roadSet.has(cell.cell) ? 0xff3d9a : cell.cell === GATE_CELL ? 0x7dffb0 : 0x3a6cff));
      rims.setColorAt(i, c.setHex(0x000000));
    });
    tiles.instanceMatrix.needsUpdate = true;
    rims.instanceMatrix.needsUpdate = true;
    tiles.instanceColor!.needsUpdate = true;
    rims.instanceColor!.needsUpdate = true;
    for (const o of [...roadGroup.children]) {
      roadGroup.remove(o);
      (o as Mesh).geometry.dispose();
    }
    for (const p of portals) scene.remove(p);
    portals.length = 0;
    for (const road of b.roads!) {
      const pts = smooth(road.map(([x, y]) => [x * K, y * K] as [number, number]));
      roadGroup.add(new Mesh(ribbon(pts, 1.25), roadMat));
      // The way in: a rift of turning rings over a column of light.
      const [sx, sz] = pts[0]!;
      const portal = new Group();
      portal.position.set(sx, 0, sz);
      for (let i = 0; i < 3; i++) {
        const ring = new Mesh(new TorusGeometry(1.4 + i * 0.35, 0.07, 6, 40), glow(0xff6ad5, 2.4 - i * 0.5));
        ring.position.y = 1.2 + i * 0.6;
        ring.rotation.x = Math.PI / 2;
        portal.add(ring);
      }
      const column = new Mesh(new CylinderGeometry(1.1, 1.6, 7, 16, 1, true), additive(0xff3d9a, 0.7, 0.55));
      column.position.y = 3.5;
      portal.add(column);
      scene.add(portal);
      portals.push(portal);
    }
  }

  // ---- Ryan's castle, at the gate.
  const castle = new Group();
  {
    const [gx, gy] = siegestormCellAt(SIEGESTORM_GATE.col, SIEGESTORM_GATE.row);
    castle.position.set(gx * K, 0, gy * K);
    const stone = new MeshStandardMaterial({ color: 0x2a3348, roughness: 0.7, metalness: 0.25 });
    const roof = new MeshStandardMaterial({ color: 0x3a2050, roughness: 0.5, metalness: 0.4 });
    const base = new Mesh(new CylinderGeometry(2.6, 2.9, 1, 6), stone);
    base.position.y = 0.5;
    castle.add(base);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const tower = new Mesh(new CylinderGeometry(0.42, 0.5, 2.4, 8), stone);
      tower.position.set(Math.sin(a) * 2.3, 1.7, Math.cos(a) * 2.3);
      const cap = new Mesh(new ConeGeometry(0.6, 1, 8), roof);
      cap.position.set(tower.position.x, 3.4, tower.position.z);
      castle.add(tower, cap);
    }
    const keep = new Mesh(new BoxGeometry(2.2, 2.6, 2.2), stone);
    keep.position.y = 2.2;
    castle.add(keep);
    for (let i = 0; i < 4; i++) {
      const merlon = new Mesh(new BoxGeometry(0.4, 0.5, 0.4), stone);
      merlon.position.set(i % 2 ? 0.9 : -0.9, 3.75, i < 2 ? 0.9 : -0.9);
      castle.add(merlon);
    }
  }
  const archMat = glow(0x7dffb0, 2.2);
  const arch = new Mesh(new BoxGeometry(1, 1.4, 0.1), archMat);
  arch.position.set(0, 1.3, 1.13);
  castle.add(arch);
  const crystalMat = glow(0x7dffb0, 3);
  const crystal = new Mesh(new OctahedronGeometry(0.8), crystalMat);
  crystal.position.y = 5.2;
  castle.add(crystal);
  const castleLight = new PointLight(0x7dffb0, 40, 22, 2);
  castleLight.position.y = 5;
  castle.add(castleLight);
  const lifeMat = glow(0x7dffb0, 2.4, { transparent: true, opacity: 0.95 });
  let lifeRing = new Mesh(new RingGeometry(3.4, 3.75, 64), lifeMat);
  lifeRing.rotation.x = -Math.PI / 2;
  lifeRing.position.y = 0.08;
  castle.add(lifeRing);
  let lifeWas = -1;
  const domeMat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new Color(0x7dffb0) }, uHit: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uHit;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
        float bands = 0.5 + 0.5 * sin(vP.y * 9.0 - uTime * 3.0);
        float hex = abs(sin(atan(vP.z, vP.x) * 9.0)) * abs(sin(vP.y * 7.0));
        float a = f * (0.55 + 0.25 * bands) + smoothstep(0.92, 1.0, hex) * 0.18 + uHit * (0.4 + f);
        gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.2, 0.3), uHit) * a * 1.6, 1.0);
      }
    `,
  });
  const dome = new Mesh(new SphereGeometry(4.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  castle.add(dome);
  // A column of light from the crystal up into the dark.
  const column = new Mesh(new CylinderGeometry(0.18, 0.5, 30, 12, 1, true), additive(0x7dffb0, 0.9, 0.35));
  column.position.y = 20;
  castle.add(column);
  scene.add(castle);

  // ---- Towers: a model each, made when built and kept by id.
  const towerParts = {
    plinth: new CylinderGeometry(1.9, 2.2, 0.7, 6),
    dartHead: new BoxGeometry(1.1, 0.8, 1.1),
    dartBarrel: new CylinderGeometry(0.16, 0.2, 1.8, 8).rotateZ(Math.PI / 2).translate(0.9, 0, 0),
    frost: new OctahedronGeometry(0.85),
    frostRing: new TorusGeometry(1.25, 0.08, 6, 32).rotateX(Math.PI / 2),
    mortarBody: new CylinderGeometry(0.9, 1.1, 0.9, 10),
    mortarBarrel: new CylinderGeometry(0.42, 0.5, 1.3, 10).rotateZ(-0.6).translate(0.35, 0.5, 0),
    teslaCoil: new TorusGeometry(0.55, 0.13, 6, 18).rotateX(Math.PI / 2),
    teslaBall: new SphereGeometry(0.45, 16, 12),
    pip: new BoxGeometry(0.3, 0.12, 0.3),
  };
  const metal = new MeshStandardMaterial({ color: 0x202a3c, roughness: 0.35, metalness: 0.85 });
  const towers = new Map<number, { group: Group; head: Object3D; kind: string; level: number; spin: Object3D | null }>();
  const facing = new Map<string, number>();

  function makeTower(t: ArcadeThing) {
    const kind = t.kind.slice(6);
    const tone = toneHex(t.tone);
    const group = new Group();
    const plinth = new Mesh(towerParts.plinth, metal);
    plinth.position.y = 0.35;
    group.add(plinth);
    const band = new Mesh(new TorusGeometry(1.95, 0.06, 4, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6), glow(tone, 2.6));
    band.position.y = 0.72;
    group.add(band);
    const head = new Group();
    head.position.y = 1.2;
    group.add(head);
    let spin: Object3D | null = null;
    const accent = glow(tone, 2.8);
    if (kind === "dart") {
      head.add(new Mesh(towerParts.dartHead, metal), new Mesh(towerParts.dartBarrel, accent));
      head.position.y = 1.15;
    } else if (kind === "frost") {
      const gem = new Mesh(towerParts.frost, glow(0x9ff6ff, 2.4, { transparent: true, opacity: 0.9 }));
      gem.position.y = 0.9;
      const ring = new Mesh(towerParts.frostRing, accent);
      ring.position.y = 0.5;
      head.add(gem, ring);
      spin = gem;
    } else if (kind === "mortar") {
      head.add(new Mesh(towerParts.mortarBody, metal), new Mesh(towerParts.mortarBarrel, metal));
      const lip = new Mesh(new TorusGeometry(0.46, 0.08, 6, 16).rotateX(Math.PI / 2).rotateZ(-0.6).translate(0.75, 1.05, 0), accent);
      head.add(lip);
    } else {
      for (let i = 0; i < 4; i++) {
        const coil = new Mesh(towerParts.teslaCoil, i % 2 ? metal : accent);
        coil.position.y = i * 0.34;
        head.add(coil);
      }
      const ball = new Mesh(towerParts.teslaBall, glow(0xe0c8ff, 3));
      ball.position.y = 1.6;
      head.add(ball);
      spin = ball;
    }
    scene.add(group);
    const kept = { group, head, kind, level: 0, spin };
    towers.set(t.id, kept);
    return kept;
  }

  // ---- Foes, a pool for each kind: glassy bodies and burning hulls.
  const foeBody = Object.fromEntries(FOE_KINDS.map((k) => [k, pool(scene, foeGeometry(k), glassMaterial(), MAX_FOES)])) as Record<(typeof FOE_KINDS)[number], ReturnType<typeof pool>>;
  const foeHull = Object.fromEntries(FOE_KINDS.map((k) => [k, pool(scene, grown(foeGeometry(k), 1.14), hullMaterial(), MAX_FOES)])) as Record<(typeof FOE_KINDS)[number], ReturnType<typeof pool>>;
  const healthBar = pool(scene, new BoxGeometry(1, 0.08, 0.16), new MeshBasicMaterial({ color: new Color(2, 2, 2), toneMapped: false }), MAX_FOES);

  // The boss: a group of its own.
  const boss = new Group();
  const bossCore = new Mesh(new IcosahedronGeometry(1, 1), glassMaterial(1.4));
  const bossHull = new Mesh(grown(new IcosahedronGeometry(1, 1), 1.08), hullMaterial(3));
  const bossHeart = new Mesh(new SphereGeometry(0.45, 20, 14), glow(0xffffff, 4));
  const bossRings = [0, 1, 2].map((i) => {
    const r = new Mesh(new TorusGeometry(1.5 + i * 0.25, 0.05, 6, 48), glow(i === 1 ? 0xff6ad5 : 0xffd24a, 3));
    return r;
  });
  const shell = new Mesh(grown(new DodecahedronGeometry(1, 0), 1.1), new MeshStandardMaterial({ color: 0x3a2c10, emissive: new Color(0xffd24a), emissiveIntensity: 0.6, metalness: 0.9, roughness: 0.3, flatShading: true }));
  boss.add(bossCore, bossHull, bossHeart, ...bossRings, shell);
  const bossLight = new PointLight(0xff6ad5, 0, 30, 2);
  boss.add(bossLight);
  boss.visible = false;
  scene.add(boss);

  // ---- Ships: a dart each, in the seat's colour, with a light under it.
  const shipShape = new Shape();
  shipShape.moveTo(1.5, 0);
  shipShape.lineTo(-1, -1);
  shipShape.lineTo(-0.45, 0);
  shipShape.lineTo(-1, 1);
  shipShape.closePath();
  const shipGeo = new ExtrudeGeometry(shipShape, { depth: 0.35, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }).translate(0, 0, -0.175).rotateX(Math.PI / 2);
  const ships = SEAT_HEX.map((hex) => {
    const group = new Group();
    const body = new Mesh(shipGeo, new MeshStandardMaterial({ color: 0x101520, emissive: new Color(hex), emissiveIntensity: 0.5, metalness: 0.8, roughness: 0.25 }));
    const hull = new Mesh(grown(shipGeo, 1.12), hullMaterial(3.2));
    (hull.material as MeshBasicMaterial).color.setHex(hex).multiplyScalar(3);
    const engine = new Mesh(new SphereGeometry(0.32, 12, 8), glow(hex, 4));
    engine.position.set(-0.7, 0, 0);
    const lean = new Group();
    lean.add(body, hull, engine);
    const light = new PointLight(hex, 18, 10, 2);
    light.position.y = 1.5;
    const halo = new Mesh(new RingGeometry(2, 2.15, 48).rotateX(-Math.PI / 2), additive(hex, 1.4, 0.6));
    halo.position.y = -0.85;
    lean.scale.setScalar(1.45);
    group.add(lean, light, halo);
    group.visible = false;
    scene.add(group);
    return { group, lean, halo, last: [0, 0] as [number, number], bank: 0 };
  });

  // ---- Tethers between crewmates.
  const beaconPool = pool(scene, new CylinderGeometry(0.35, 0.9, 14, 12, 1, true).translate(0, 7, 0), additive(0xffffff, 1.6, 0.5), 12);
  const beaconRing = pool(scene, new TorusGeometry(1, 0.08, 6, 40).rotateX(Math.PI / 2), glow(0xffffff, 2.8), 24);
  const trailPool = pool(scene, new SphereGeometry(1, 10, 8), additive(0xffffff, 1.8, 0.55), 4 * 22);
  const tetherBeam = pool(scene, new CylinderGeometry(1, 1, 1, 8, 1, true), additive(0xffffff, 2.2, 0.85), 8);
  const tetherCore = pool(scene, new CylinderGeometry(1, 1, 1, 6), glow(0xffffff, 3.4), 8);

  // ---- What flies.
  const bullets = pool(scene, new IcosahedronGeometry(1, 1), glow(0xffffff, 3.6), MAX_BULLETS);
  const bulletHalo = pool(scene, new IcosahedronGeometry(1, 1), additive(0xff2d6f, 1.6, 0.5), MAX_BULLETS, false);
  const shots = pool(scene, new CylinderGeometry(0.5, 0.5, 1, 6).rotateZ(Math.PI / 2), new MeshBasicMaterial({ color: new Color(3, 3, 3), toneMapped: false }), MAX_SHOTS);
  const shards = pool(scene, new OctahedronGeometry(1), glow(0xd8ff5a, 3.2), MAX_SHARDS, false);
  const tape = new Group();
  tape.add(new Mesh(new TorusGeometry(1.1, 0.42, 10, 28).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: 0xb0bec5, metalness: 0.6, roughness: 0.4 })));
  const cross = glow(0x7dffb0, 3);
  tape.add(new Mesh(new BoxGeometry(1.2, 0.25, 0.35), cross), new Mesh(new BoxGeometry(0.35, 0.25, 1.2), cross));
  tape.visible = false;
  scene.add(tape);

  // ---- Effects: sparks, rings, beams, arcs, lights.
  const sparkPool = pool(scene, new OctahedronGeometry(1), new MeshBasicMaterial({ color: new Color(2.8, 2.8, 2.8), toneMapped: false }), MAX_SPARKS);
  let sparks: Spark[] = [];
  const chunkPool = pool(scene, new BoxGeometry(1, 1, 1), glassMaterial(1.6), 400);
  let chunks: { x: number; y: number; z: number; vx: number; vy: number; vz: number; ax: Vector3; spin: number; turn: number; life: number; max: number; size: number; colour: Color }[] = [];
  function chunk(x: number, z: number, hex: number, n: number, size: number, speed: number) {
    const c = new Color(hex);
    for (let i = 0; i < n && chunks.length < 400; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.5 + Math.random());
      chunks.push({ x, y: 1, z, vx: Math.cos(a) * v, vy: 0.15 + Math.random() * 0.25, vz: Math.sin(a) * v, ax: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: (Math.random() - 0.5) * 0.4, turn: 0, life: 50 + Math.random() * 30, max: 80, size: size * (0.5 + Math.random() * 0.7), colour: c });
    }
  }
  const ringGeo = new RingGeometry(0.92, 1, 64).rotateX(-Math.PI / 2);
  const rings = Array.from({ length: 28 }, () => {
    const m = new Mesh(ringGeo, additive(0xffffff, 2.5, 1));
    m.visible = false;
    scene.add(m);
    return { mesh: m, life: 0, max: 1, grow: 0, r: 0 };
  });
  const beamGeo = new CylinderGeometry(1, 1, 1, 6, 1, true);
  const beams = Array.from({ length: 48 }, () => {
    const m = new Mesh(beamGeo, additive(0xffffff, 3, 1));
    m.visible = false;
    scene.add(m);
    return { mesh: m, life: 0, max: 1 };
  });
  const zigs = Array.from({ length: 16 }, () => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(8 * 3), 3));
    const l = new Line(g, new LineBasicMaterial({ color: new Color(2.4, 1.6, 3.6), toneMapped: false, transparent: true, blending: AdditiveBlending }));
    l.frustumCulled = false;
    l.visible = false;
    scene.add(l);
    return { line: l, life: 0, from: new Vector3(), to: new Vector3() };
  });
  const shellGeo = new SphereGeometry(0.4, 10, 8);
  const arcs = Array.from({ length: 16 }, () => {
    const m = new Mesh(shellGeo, glow(0xffb35c, 3.5));
    m.visible = false;
    scene.add(m);
    return { mesh: m, life: 0, max: 22, from: new Vector3(), to: new Vector3(), blast: 0 };
  });
  const lights = Array.from({ length: 6 }, () => {
    const l = new PointLight(0xffffff, 0, 16, 2);
    scene.add(l);
    return { light: l, life: 0, max: 1, power: 0 };
  });
  let lightAt = 0;
  const waves: Wave3d[] = [];
  let flash: [number, number, number, number] = [1, 1, 1, 0];
  let flashAt = 0;
  const NO_FLASH: [number, number, number, number] = [0, 0, 0, 0];
  let shake = 0;
  let time = 0;
  /** The frame each shape was first seen, for its warping in. */
  const foeBorn = new Map<number, number>();
  /** Where each ship has been lately, for its trail; where each bullet was last frame. */
  const shipTrail = SEAT_HEX.map(() => [] as [number, number, number][]);
  const lastBullet = new Map<number, [number, number]>();
  /** Where each shot was last frame, for its streak. */
  const lastShot = new Map<number, [number, number]>();
  let words: { x: number; y: number; z: number; text: string; life: number; colour: string; size: number }[] = [];

  const v3 = new Vector3();
  const up = new Vector3(0, 1, 0);
  const q = new Quaternion();

  function spark(x: number, y: number, z: number, n: number, hex: number, speed: number, size = 0.22, life = 40, fall = 0.012) {
    const c = new Color(hex);
    for (let i = 0; i < n && sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 1.2 - 0.2;
      const v = speed * (0.3 + Math.random());
      sparks.push({ x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + speed * 0.4, vz: Math.sin(a) * Math.cos(e) * v, life: life * (0.6 + Math.random() * 0.7), max: life, size: size * (0.5 + Math.random()), colour: c, fall });
    }
  }
  function ring(x: number, z: number, hex: number, grow: number, life = 26, r = 0.5, much = 2.5) {
    const slot = rings.find((r) => r.life <= 0) ?? rings[0]!;
    slot.life = life;
    slot.max = life;
    slot.grow = grow;
    slot.r = r;
    slot.mesh.position.set(x, 0.15, z);
    (slot.mesh.material as MeshBasicMaterial).color.setHex(hex).multiplyScalar(much);
    slot.mesh.visible = true;
  }
  function beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, hex: number, width: number, life = 7) {
    const slot = beams.find((b) => b.life <= 0) ?? beams[0]!;
    const from = new Vector3(ax, ay, az);
    const to = new Vector3(bx, by, bz);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const dir = to.clone().sub(from);
    const len = dir.length();
    slot.mesh.position.copy(mid);
    slot.mesh.quaternion.setFromUnitVectors(up, dir.normalize());
    slot.mesh.scale.set(width, len, width);
    (slot.mesh.material as MeshBasicMaterial).color.setHex(hex).multiplyScalar(3);
    slot.life = life;
    slot.max = life;
    slot.mesh.visible = true;
  }
  function boom(x: number, z: number, hex: number, power: number, life = 18) {
    const slot = lights[lightAt++ % lights.length]!;
    slot.light.position.set(x, 2.2, z);
    slot.light.color.setHex(hex);
    slot.power = power;
    slot.life = life;
    slot.max = life;
  }
  function wave(x: number, z: number, r: number, power: number, life = 40) {
    if (reduced) return;
    waves.push({ x, y: 0, z, r, power, age: 0, life });
    if (waves.length > 4) waves.shift();
  }
  const word = (x: number, z: number, text: string, colour: string, size = 22) => words.length < 30 && words.push({ x, y: 2.5, z, text, life: 60, colour, size });

  /** Whose words are shown: mine, and nobody's while watching. */
  let mine = 0;
  function hear(events: readonly ArcadeEvent[]) {
    for (const e of events) {
      const x = e.x * K;
      const z = e.y * K;
      const hex = e.tone ? toneHex(e.tone) : 0xffffff;
      switch (e.kind) {
        case "boom":
          chunk(x, z, hex, 5, 0.32, 0.12);
          spark(x, 0.8, z, 16, hex, 0.28);
          ring(x, z, hex, 0.18, 18);
          boom(x, z, hex, 30, 12);
          break;
        case "big-boom":
          chunk(x, z, hex, 12, 0.5, 0.18);
          spark(x, 1, z, 50, hex, 0.42, 0.3, 55);
          spark(x, 1, z, 16, 0xffffff, 0.25, 0.2, 30);
          ring(x, z, hex, 0.32, 30);
          boom(x, z, hex, 90, 20);
          wave(x, z, 7, 0.6, 32);
          shake = Math.max(shake, 0.35);
          if (e.text && e.seat === mine) word(x, z, e.text, "#" + hex.toString(16).padStart(6, "0"), 18);
          break;
        case "boss-down":
          chunk(x, z, 0xffd24a, 40, 0.8, 0.3);
          for (let i = 0; i < 6; i++) setTimeout(() => {
            const ox = x + (Math.random() - 0.5) * 6;
            const oz = z + (Math.random() - 0.5) * 6;
            spark(ox, 2, oz, 70, i % 2 ? 0xffd24a : 0xff6ad5, 0.6, 0.38, 70);
            boom(ox, oz, 0xffd24a, 160, 26);
          }, i * 110);
          ring(x, z, 0xffffff, 0.8, 60, 1, 3);
          ring(x, z, 0xffd24a, 0.55, 70, 1, 3);
          wave(x, z, 22, 1.4, 70);
          shake = 1.2;
          flash = [1, 0.96, 0.8, 0.7];
          if (e.text) word(x, z, e.text, "#ffd24a", 34);
          break;
        case "split":
          ring(x, z, 0xff6ad5, 0.25, 22);
          break;
        case "shard":
          spark(x, 0.6, z, 3, 0xd8ff5a, 0.14, 0.14, 16, 0);
          if ((e.amount ?? 0) % 10 === 0 && (e.amount ?? 0) > 0 && e.seat === mine) word(x, z, `×${e.amount}`, "#d8ff5a", 20);
          break;
        case "crossfire":
          word(x, z, "Crossfire ×2", "#ffffff", 22);
          ring(x, z, 0xffffff, 0.3, 24, 0.5, 3);
          break;
        case "tether":
          spark(x, 0.8, z, 2, 0xffffff, 0.2, 0.12, 12);
          break;
        case "dart":
          if (e.to) {
            beam(x, 2, z, e.to[0] * K, 0.8, e.to[1] * K, 0x4fc3ff, 0.08 + (e.level ?? 1) * 0.03, 6);
            facing.set(`${e.x},${e.y}`, Math.atan2(e.to[1] - e.y, e.to[0] - e.x));
          }
          break;
        case "frost":
          if (e.to) {
            beam(x, 2.2, z, e.to[0] * K, 0.8, e.to[1] * K, 0x9ff6ff, 0.16, 10);
            ring(e.to[0] * K, e.to[1] * K, 0x9ff6ff, 0.12, 20, 0.6, 2);
            spark(e.to[0] * K, 0.8, e.to[1] * K, 8, 0xe6fdff, 0.18, 0.18, 30, 0.004);
          }
          break;
        case "zap":
          if (e.to) {
            const slot = zigs.find((z) => z.life <= 0) ?? zigs[0]!;
            slot.from.set(x, e.kind === "zap" ? 2.4 : 1, z);
            slot.to.set(e.to[0] * K, 0.9, e.to[1] * K);
            slot.life = 8;
            slot.line.visible = true;
            spark(e.to[0] * K, 0.9, e.to[1] * K, 4, 0xc79bff, 0.2, 0.14, 14);
          }
          break;
        case "mortar":
          if (e.to) {
            const slot = arcs.find((a) => a.life <= 0) ?? arcs[0]!;
            slot.from.set(x, 2, z);
            slot.to.set(e.to[0] * K, 0.3, e.to[1] * K);
            slot.life = slot.max;
            slot.blast = (e.amount ?? 500) * K;
            slot.mesh.visible = true;
          }
          break;
        case "breach":
          domeMat.uniforms.uHit!.value = 1;
          hurt = 1;
          ring(x, z, 0xff2d55, 0.5, 40, 3, 3);
          spark(x, 2, z, 40, 0xff2d55, 0.45, 0.3, 45);
          boom(x, z, 0xff2d55, 120, 24);
          wave(x, z, 10, 0.9, 40);
          shake = Math.max(shake, 0.6);
          flash = [1, 0.18, 0.3, 0.35];
          if (e.text) word(x, z - 3, e.text, "#ff4d6d", 30);
          break;
        case "die":
          spark(x, 1, z, 70, SEAT_HEX[e.seat ?? 0]!, 0.55, 0.3, 60);
          ring(x, z, 0xffffff, 0.5, 40, 0.5, 3);
          boom(x, z, SEAT_HEX[e.seat ?? 0]!, 140, 26);
          wave(x, z, 9, 1, 40);
          shake = Math.max(shake, 0.8);
          flash = [1, 1, 1, 0.4];
          break;
        case "mark":
          ring(x, z, SEAT_HEX[e.seat ?? 0]!, 0.25, 30, 1, 3);
          break;
        case "respawn":
          ring(x, z, SEAT_HEX[e.seat ?? 0]!, 0.2, 40, 4, 2.5);
          break;
        case "bomb":
          ring(x, z, 0xffffff, 1.5, 40, 1, 3);
          ring(x, z, 0x5ff4ff, 1.1, 50, 1, 3);
          wave(x, z, 26, 1.6, 60);
          boom(x, z, 0x5ff4ff, 220, 30);
          flash = [0.75, 0.97, 1, 0.65];
          shake = 0.9;
          break;
        case "built":
        case "upgraded":
          ring(x, z, 0x7dffb0, 0.16, 26, 1.2, 2.5);
          spark(x, 1.5, z, 18, 0x7dffb0, 0.25, 0.18, 34);
          break;
        case "sold":
          ring(x, z, 0xffd24a, 0.16, 26, 1.2, 2.5);
          if (e.text) word(x, z, e.text, "#ffd24a", 20);
          break;
        case "repair":
          ring(x, z, 0x7dffb0, 0.5, 50, 1, 3);
          if (e.text) word(x, z - 2, e.text, "#7dffb0", 26);
          break;
        case "warp":
          ring(x, z, 0xff6ad5, 0.12, 16, 0.6, 2.2);
          break;
        case "clang":
          spark(x, 2, z, 4, 0xffffff, 0.3, 0.12, 12);
          break;
        case "shut":
          ring(x, z, 0xffd24a, 0.4, 30, 3, 2.6);
          break;
        case "warning":
          flash = [1, 0.18, 0.3, 0.3];
          break;
        case "over":
          shake = 1.6;
          spark(x, 3, z, 160, 0xff2d55, 0.8, 0.4, 90);
          wave(x, z, 30, 1.6, 80);
          break;
      }
    }
  }

  // ---- The camera: fitted to the canvas, never zoomed after.
  const look = new Vector3(FIELD / 2, 0, FIELD / 2 + 1);
  let dist = 90;
  /** How steeply the camera looks down: steeper on a tall screen, so the field fills more of it. */
  let TILT = (54 * Math.PI) / 180;
  let width = 1;
  let height = 1;
  let dpr = 1;
  let thrift = 0;
  let slowFrames = 0;
  let lastAt = 0;

  function place(yaw: number, lean: [number, number], shakeBy: number) {
    const cx = look.x + lean[0];
    const cz = look.z + lean[1];
    camera.position.set(cx + Math.sin(yaw) * Math.cos(TILT) * dist, Math.sin(TILT) * dist, cz + Math.cos(yaw) * Math.cos(TILT) * dist);
    camera.lookAt(cx + (Math.random() - 0.5) * shakeBy, 0, cz + (Math.random() - 0.5) * shakeBy);
  }

  function fit() {
    camera.aspect = width / height;
    TILT = ((camera.aspect < 0.8 ? 70 : camera.aspect < 1.1 ? 60 : 54) * Math.PI) / 180;
    camera.updateProjectionMatrix();
    const corners = [
      [0.5, 0, 0.5],
      [FIELD - 0.5, 0, 0.5],
      [0.5, 0, FIELD - 0.5],
      [FIELD - 0.5, 0, FIELD - 0.5],
    ];
    let lo = 20;
    let hi = 260;
    for (let i = 0; i < 30; i++) {
      dist = (lo + hi) / 2;
      // Fitted with room for the camera's lean, so leaning never crops the field.
      let fits = true;
      for (const lean of [[0, 0], [LEAN_MOST, LEAN_MOST], [-LEAN_MOST, -LEAN_MOST], [LEAN_MOST, -LEAN_MOST], [-LEAN_MOST, LEAN_MOST]] as [number, number][]) {
        place(0, lean, 0);
        camera.updateMatrixWorld();
        for (const [x, y, z] of corners) {
          v3.set(x!, y!, z!).project(camera);
          if (Math.abs(v3.x) > 0.985 || Math.abs(v3.y) > 0.975) fits = false;
        }
      }
      if (fits) hi = dist;
      else lo = dist;
    }
    dist = hi;
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const ratio = Math.min(thrift ? 1 : 1.75, window.devicePixelRatio || 1);
    if (w === width && h === height && ratio === dpr) return;
    width = w;
    height = h;
    dpr = ratio;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    flat.width = Math.round(w * dpr);
    flat.height = Math.round(h * dpr);
    fit();
  }

  const raycaster = new Raycaster();
  const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  const ndc = new Vector2();
  function toField(px: number, py: number): [number, number] {
    ndc.set((px / width) * 2 - 1, -(py / height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.ray.intersectPlane(groundPlane, v3);
    return hit ? [hit.x / K, hit.z / K] : [3000, 3000];
  }

  // ---- A frame.
  const tmpColor = new Color();
  const white = new Color(1, 1, 1);
  const slowed = new Color(0.6, 1.4, 1.6);
  const yaw = 0;
  const lean: [number, number] = [0, 0];

  function draw(view: ArcadeView, overlay: Overlay & { watch?: boolean }) {
    const now = performance.now();
    mine = overlay.watch ? -1 : overlay.me;
    if (lastAt) {
      // A machine that keeps falling behind is given fewer pixels.
      if (now - lastAt > 26) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 90 && !thrift) {
        thrift = 1;
        width = 0;
        resize();
      }
    }
    lastAt = now;
    time++;
    buildGround(view);
    roadMat.uniforms.uTime!.value = reduced ? 0 : time / 60;
    const b = view.build!;

    // The camera: leaning a little towards my ship; watching, swinging slowly round.
    const me = view.things.find((t) => t.kind === "ship" && t.seat === overlay.me);
    // Watching, the camera drifts towards wherever the fighting is thickest.
    let focus: [number, number] | null = me && !overlay.watch ? [me.x * K, me.y * K] : null;
    if (overlay.watch) {
      const bossNow = view.things.find((t) => t.kind === "foe:boss");
      if (bossNow) focus = [bossNow.x * K, bossNow.y * K];
      else {
        let sx = 0;
        let sz = 0;
        let n = 0;
        for (const t of view.things) if (t.kind.startsWith("foe:")) (sx += t.x * K), (sz += t.y * K), n++;
        if (n) focus = [sx / n, sz / n];
      }
    }
    const clampLean = (v: number) => Math.max(-LEAN_MOST, Math.min(LEAN_MOST, v));
    const wantLean: [number, number] = focus ? [clampLean((focus[0] - FIELD / 2) * 0.08), clampLean((focus[1] - FIELD / 2) * 0.08)] : [0, 0];
    lean[0] += (wantLean[0] - lean[0]) * 0.05;
    lean[1] += (wantLean[1] - lean[1]) * 0.05;
    shake = Math.max(0, shake * 0.88 - 0.005);
    place(yaw, lean, reduced ? 0 : shake);

    // The ground: the hex under the pointer.
    const hover = overlay.hover ? `${overlay.hover.col},${overlay.hover.row},${overlay.hover.ok}` : "";
    if (hover !== hoverWas) {
      hoverWas = hover;
      cells.forEach((cell, i) => {
        const on = overlay.hover && overlay.hover.col === cell.col && overlay.hover.row === cell.row;
        rims.setColorAt(i, tmpColor.setHex(on ? (overlay.hover!.ok ? 0x7dffb0 : 0xff4d6d) : 0x000000));
      });
      rims.instanceColor!.needsUpdate = true;
    }
    // Every buildable rim breathes a little; the one picked out, more.
    (rims.material as MeshBasicMaterial).opacity = 1;
    tileMat.uniforms.uTime!.value = reduced ? 0 : time / 60;
    hurt = Math.max(0, hurt - 0.03);
    tileMat.uniforms.uHurt!.value = hurt;

    // The castle: its crystal and its ring tell its lives.
    const gate = view.things.find((t) => t.kind === "gate");
    if (gate) {
      const health = (gate.health ?? 1000) / 1000;
      const hex = health > 0.5 ? 0x7dffb0 : health > 0.25 ? 0xffd24a : 0xff4d6d;
      crystalMat.color.setHex(hex).multiplyScalar(3);
      archMat.color.setHex(hex).multiplyScalar(2.2);
      lifeMat.color.setHex(hex).multiplyScalar(2.4);
      castleLight.color.setHex(hex);
      (domeMat.uniforms.uColor!.value as Color).setHex(hex);
      domeMat.uniforms.uTime!.value = time / 60;
      domeMat.uniforms.uHit!.value = Math.max(0, (domeMat.uniforms.uHit!.value as number) - 0.04);
      ((column.material as MeshBasicMaterial).color as Color).setHex(hex).multiplyScalar(0.9);
      crystal.rotation.y = time / 50;
      crystal.position.y = 5.2 + Math.sin(time / 30) * 0.2;
      const lives = Math.round(health * 200);
      if (lives !== lifeWas) {
        lifeWas = lives;
        lifeRing.geometry.dispose();
        lifeRing.geometry = new RingGeometry(3.4, 3.75, 64, 1, Math.PI / 2, Math.max(0.001, Math.PI * 2 * health));
      }
    }

    // Towers: made, levelled, aimed and taken down as the view says.
    const standing = new Set<number>();
    for (const t of view.things) {
      if (!t.kind.startsWith("tower:")) continue;
      standing.add(t.id);
      const kept = towers.get(t.id) ?? makeTower(t);
      kept.group.position.set(t.x * K, 0, t.y * K);
      const lv = t.level ?? 1;
      if (kept.level !== lv) {
        kept.level = lv;
        kept.group.scale.setScalar(1 + (lv - 1) * 0.12);
        for (const o of kept.group.children.filter((c) => c.userData.pip)) kept.group.remove(o);
        for (let i = 0; i < lv; i++) {
          const pip = new Mesh(towerParts.pip, glow(0xffffff, 2.4));
          pip.position.set((i - (lv - 1) / 2) * 0.5, 0.75, 1.55);
          pip.userData.pip = true;
          kept.group.add(pip);
        }
      }
      const aim = facing.get(`${t.x},${t.y}`);
      if (aim !== undefined && (kept.kind === "dart" || kept.kind === "mortar")) {
        const want = -aim;
        let d = want - kept.head.rotation.y;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        kept.head.rotation.y += d * 0.3;
      }
      if (kept.spin) kept.spin.rotation.y = time / 25;
    }
    for (const [id, kept] of towers)
      if (!standing.has(id)) {
        scene.remove(kept.group);
        towers.delete(id);
      }

    // Foes.
    for (const k of FOE_KINDS) {
      foeBody[k].begin();
      foeHull[k].begin();
    }
    healthBar.begin();
    const seenFoes = new Set<number>();
    let bossSeen: ArcadeThing | null = null;
    for (const t of view.things) {
      if (!t.kind.startsWith("foe:")) continue;
      const kind = t.kind.slice(4) as (typeof FOE_KINDS)[number] | "boss";
      if (kind === "boss") {
        bossSeen = t;
        continue;
      }
      seenFoes.add(t.id);
      const born = foeBorn.get(t.id) ?? (foeBorn.set(t.id, time), time);
      const grow = Math.min(1, (time - born) / 20);
      const r = t.r * K * (reduced ? 1 : 1 - Math.pow(1 - grow, 3));
      const spinBy = time / (kind === "runner" ? 14 : kind === "brute" ? 80 : 32) + t.id + (1 - grow) * 6;
      q.setFromAxisAngle(up, spinBy);
      if (kind === "trooper" || kind === "gunner") q.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), spinBy * 0.6));
      const bob = reduced ? 0 : Math.sin(time / 12 + t.id) * 0.15;
      const y = r * 1.1 + 0.3 + bob;
      const tone = new Color(toneHex(t.tone));
      const body = t.mark === "hit" ? white : t.mark === "slowed" ? slowed : tone;
      foeBody[kind].put(t.x * K, y, t.y * K, r * 0.9, q, body);
      foeHull[kind].put(t.x * K, y, t.y * K, r * 0.9, q, t.mark === "hit" ? white : t.mark === "slowed" ? tmpColor.setRGB(0.6, 1, 1.1) : tone);
      if (t.health !== undefined && t.health < 1000) healthBar.put(t.x * K - r * (1 - t.health / 1000), y + r * 1.4, t.y * K, [r * 2 * (t.health / 1000), 1, 1], null, tone);
    }
    for (const k of FOE_KINDS) {
      foeBody[k].end();
      foeHull[k].end();
    }
    for (const id of foeBorn.keys()) if (!seenFoes.has(id)) foeBorn.delete(id);
    healthBar.end();
    boss.visible = !!bossSeen;
    if (bossSeen) {
      const r = bossSeen.r * K;
      const shut = !!bossSeen.ghost;
      boss.position.set(bossSeen.x * K, r * 1.2 + 0.8 + (reduced ? 0 : Math.sin(time / 20) * 0.3), bossSeen.y * K);
      boss.scale.setScalar(r);
      const turn = ((bossSeen.angle ?? 0) / 18000) * Math.PI;
      bossCore.rotation.set(time / 90, turn, 0);
      bossHull.rotation.copy(bossCore.rotation);
      bossRings.forEach((ring, i) => ring.rotation.set(Math.PI / 2 + Math.sin(time / (40 + i * 13)) * 0.8, turn * (i + 1) * 0.5, time / (60 - i * 12)));
      shell.visible = shut;
      shell.rotation.set(time / 70, -turn, 0);
      bossHeart.scale.setScalar(shut ? 0.5 : 1 + Math.sin(time / 5) * 0.15);
      bossLight.intensity = shut ? 30 : 90 + Math.sin(time / 4) * 30;
      ((bossHull.material as MeshBasicMaterial).color as Color).setRGB(bossSeen.mark === "hit" ? 4 : 3, bossSeen.mark === "hit" ? 4 : shut ? 2.2 : 0.8, bossSeen.mark === "hit" ? 4 : shut ? 0.6 : 2.2);
    }

    // Ships.
    const seen = new Set<number>();
    for (const t of view.things) {
      if (t.kind !== "ship") continue;
      const seat = t.seat ?? 0;
      const ship = ships[seat]!;
      seen.add(seat);
      ship.group.visible = !(t.ghost && Math.floor(time / 4) % 2);
      const x = t.x * K;
      const z = t.y * K;
      const moved: [number, number] = [x - ship.last[0], z - ship.last[1]];
      ship.last = [x, z];
      ship.group.position.set(x, 1.2 + (reduced ? 0 : Math.sin(time / 15 + seat) * 0.08), z);
      const a = ((t.angle ?? 27000) / 18000) * Math.PI;
      ship.lean.rotation.y = -a;
      // Banking into a turn: across the way it's pointing.
      const across = -moved[0] * Math.sin(a) + moved[1] * Math.cos(a);
      ship.bank += (Math.max(-0.6, Math.min(0.6, across * 1.2)) - ship.bank) * 0.15;
      ship.lean.rotation.x = ship.bank;
      ship.halo.visible = seat === overlay.me && !overlay.watch;
      if (Math.hypot(moved[0], moved[1]) > 0.05 && !reduced) spark(x - Math.cos(a) * 0.8, 1.1, z - Math.sin(a) * 0.8, 1, SEAT_HEX[seat]!, 0.04, 0.16, 18, 0);
    }
    ships.forEach((s, seat) => {
      if (!seen.has(seat)) {
        s.group.visible = false;
        shipTrail[seat]!.length = 0;
        return;
      }
      const trail = shipTrail[seat]!;
      const p = s.group.position;
      trail.unshift([p.x, p.y, p.z]);
      if (trail.length > 22) trail.length = 22;
    });
    beaconPool.begin();
    beaconRing.begin();
    for (const t of view.things) {
      if (t.kind !== "mark") continue;
      const left = (t.health ?? 1000) / 1000;
      const c = new Color(SEAT_HEX[t.seat ?? 0]!).multiplyScalar(0.4 + 0.6 * left);
      beaconPool.put(t.x * K, 0, t.y * K, [1, left, 1], null, c);
      for (let i = 0; i < 2; i++) {
        const grow = ((time + i * 30) % 60) / 60;
        beaconRing.put(t.x * K, 0.3 + grow * 1.5, t.y * K, 1.2 + grow * 3, null, new Color(SEAT_HEX[t.seat ?? 0]!).multiplyScalar((1 - grow) * left));
      }
    }
    beaconPool.end();
    beaconRing.end();
    trailPool.begin();
    shipTrail.forEach((trail, seat) => {
      const c = new Color(SEAT_HEX[seat]!);
      trail.forEach(([x, y, z], i) => i > 0 && trailPool.put(x, y - 0.1, z, 0.42 * (1 - i / trail.length), null, c));
    });
    trailPool.end();

    // Tethers: a beam between crewmates, crackling.
    tetherBeam.begin();
    tetherCore.begin();
    for (const t of view.things) {
      if (t.kind !== "tether") continue;
      const A = ships[t.seat ?? 0]!.group.position;
      const B = ships[t.level ?? 1]!.group.position;
      const mid = v3.copy(A).add(B).multiplyScalar(0.5);
      const dir = B.clone().sub(A);
      const len = dir.length();
      q.setFromUnitVectors(up, dir.normalize());
      const flicker = reduced ? 1 : 0.8 + Math.random() * 0.4;
      const colour = new Color(SEAT_HEX[t.seat ?? 0]!).lerp(new Color(SEAT_HEX[t.level ?? 1]!), 0.5);
      tetherBeam.put(mid.x, mid.y, mid.z, [0.34 * flicker, len, 0.34 * flicker], q.clone(), colour);
      tetherCore.put(mid.x, mid.y, mid.z, [0.07, len, 0.07], q.clone(), white);
    }
    tetherBeam.end();
    tetherCore.end();

    // Bullets, shots, shards, the tape.
    bullets.begin();
    bulletHalo.begin();
    shots.begin();
    shards.begin();
    let tapeSeen = false;
    for (const t of view.things) {
      if (t.kind === "bullet") {
        const r = t.r * K;
        bullets.put(t.x * K, 1.2, t.y * K, r * 0.75, null, 0xffd0e0);
        const prev = lastBullet.get(t.id);
        const bx = t.x * K;
        const bz = t.y * K;
        const mvx = prev ? bx - prev[0] : 0;
        const mvz = prev ? bz - prev[1] : 0;
        const speed = Math.hypot(mvx, mvz);
        const pulse = 1.9 + (reduced ? 0 : Math.sin(time / 3 + t.id) * 0.2);
        if (speed > 0.01) {
          q.setFromAxisAngle(up, -Math.atan2(mvz, mvx));
          bulletHalo.put(bx - mvx * 1.5, 1.2, bz - mvz * 1.5, [r * pulse + speed * 3, r * pulse * 0.8, r * pulse * 0.8], q.clone());
        } else bulletHalo.put(bx, 1.2, bz, r * pulse, null);
      } else if (t.kind === "shot") {
        const prev = lastShot.get(t.id);
        const x = t.x * K;
        const z = t.y * K;
        const dx = prev ? x - prev[0] : 0;
        const dz = prev ? z - prev[1] : 0;
        const len = Math.max(0.6, Math.hypot(dx, dz) * 1.4);
        q.setFromAxisAngle(up, -Math.atan2(dz, dx));
        shots.put(x, 1.2, z, [len, 0.22, 0.22], q.clone(), new Color(SEAT_HEX[t.seat ?? 0]!));
      } else if (t.kind === "shard") {
        if (t.ghost && Math.floor(time / 5) % 2) continue;
        q.setFromAxisAngle(up, time / 12 + t.id);
        shards.put(t.x * K, 0.7 + (reduced ? 0 : Math.sin(time / 9 + t.id) * 0.2), t.y * K, 0.32, q.clone());
      } else if (t.kind === "drop:tape") {
        tapeSeen = true;
        tape.position.set(t.x * K, 1.3 + Math.sin(time / 12) * 0.3, t.y * K);
        tape.rotation.y = time / 30;
      }
    }
    tape.visible = tapeSeen;
    bullets.end();
    bulletHalo.end();
    shots.end();
    shards.end();
    lastShot.clear();
    lastBullet.clear();
    for (const t of view.things) {
      if (t.kind === "shot") lastShot.set(t.id, [t.x * K, t.y * K]);
      else if (t.kind === "bullet") lastBullet.set(t.id, [t.x * K, t.y * K]);
    }

    // Effects.
    chunkPool.begin();
    for (const ch of chunks) {
      ch.x += ch.vx;
      ch.y += ch.vy;
      ch.z += ch.vz;
      ch.vy -= 0.018;
      if (ch.y < 0.15) {
        ch.y = 0.15;
        ch.vy = -ch.vy * 0.4;
        ch.vx *= 0.6;
        ch.vz *= 0.6;
        ch.spin *= 0.6;
      }
      ch.turn += ch.spin;
      ch.life--;
      q.setFromAxisAngle(ch.ax, ch.turn);
      chunkPool.put(ch.x, ch.y, ch.z, ch.size * Math.min(1, ch.life / 20), q.clone(), ch.colour);
    }
    chunks = chunks.filter((ch) => ch.life > 0);
    chunkPool.end();
    // The motes.
    for (let i = 0; i < MOTES; i++) {
      const m = moteSeed[i]!;
      if (!reduced) m[1] = (m[1]! + m[3]!) % 9;
      motePos[i * 3] = m[0]! + Math.sin(time / 90 + i) * 0.4;
      motePos[i * 3 + 1] = m[1]!;
      motePos[i * 3 + 2] = m[2]!;
    }
    moteGeo.getAttribute("position").needsUpdate = true;
    floorMat.uniforms.uTime!.value = reduced ? 0 : time / 60;
    sparkPool.begin();
    for (const p of sparks) {
      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;
      p.vy -= p.fall;
      if (p.y < 0.1) {
        p.y = 0.1;
        p.vy = -p.vy * 0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      p.vx *= 0.95;
      p.vz *= 0.95;
      p.life--;
      sparkPool.put(p.x, p.y, p.z, p.size * Math.max(0.05, p.life / p.max), null, p.colour);
    }
    sparks = sparks.filter((p) => p.life > 0);
    sparkPool.end();
    for (const r of rings) {
      if (r.life <= 0) continue;
      r.life--;
      r.r += r.grow;
      r.mesh.scale.setScalar(r.r);
      (r.mesh.material as MeshBasicMaterial).opacity = r.life / r.max;
      if (r.life <= 0) r.mesh.visible = false;
    }
    for (const bm of beams) {
      if (bm.life <= 0) continue;
      bm.life--;
      (bm.mesh.material as MeshBasicMaterial).opacity = bm.life / bm.max;
      if (bm.life <= 0) bm.mesh.visible = false;
    }
    for (const zg of zigs) {
      if (zg.life <= 0) continue;
      zg.life--;
      const pos = zg.line.geometry.getAttribute("position") as BufferAttribute;
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const jitter = i === 0 || i === 7 ? 0 : 0.9;
        pos.setXYZ(i, zg.from.x + (zg.to.x - zg.from.x) * t + (Math.random() - 0.5) * jitter, zg.from.y + (zg.to.y - zg.from.y) * t + (Math.random() - 0.5) * jitter, zg.from.z + (zg.to.z - zg.from.z) * t + (Math.random() - 0.5) * jitter);
      }
      pos.needsUpdate = true;
      (zg.line.material as LineBasicMaterial).opacity = zg.life / 8;
      if (zg.life <= 0) zg.line.visible = false;
    }
    for (const a of arcs) {
      if (a.life <= 0) continue;
      a.life--;
      const t = 1 - a.life / a.max;
      a.mesh.position.lerpVectors(a.from, a.to, t);
      a.mesh.position.y += Math.sin(t * Math.PI) * 6;
      if (a.life <= 0) {
        a.mesh.visible = false;
        ring(a.to.x, a.to.z, 0xff9a3d, a.blast / 16, 22, 0.6, 3);
        spark(a.to.x, 0.5, a.to.z, 26, 0xffb35c, 0.35, 0.26, 40);
        boom(a.to.x, a.to.z, 0xff9a3d, 70, 16);
        wave(a.to.x, a.to.z, a.blast * 1.8, 0.4, 26);
        shake = Math.max(shake, 0.15);
      }
    }
    for (const l of lights) {
      if (l.life <= 0) {
        l.light.intensity = 0;
        continue;
      }
      l.life--;
      l.light.intensity = l.power * (l.life / l.max);
    }
    for (const w of waves) w.age++;
    while (waves.length && waves[0]!.age >= waves[0]!.life) waves.shift();
    for (const p of portals) {
      p.children.forEach((c, i) => {
        if (i < 3) c.rotation.z = (time / (40 - i * 8)) * (i % 2 ? -1 : 1);
      });
    }

    const since = Math.min(100, now - (flashAt || now));
    flashAt = now;
    flash = [flash[0], flash[1], flash[2], Math.min(0.42, Math.max(0, flash[3] - since / 600))];
    if (finish) finish.render(scene, camera, waves, reduced ? NO_FLASH : flash, reduced);
    else renderer.render(scene, camera);

    // Over it, flat: the words, the reach of what's picked out, and the sticks.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, flat.width, flat.height);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const w of words) {
      v3.set(w.x, w.y + (60 - w.life) * 0.04, w.z).project(camera);
      ctx.globalAlpha = Math.min(1, w.life / 25);
      ctx.fillStyle = w.colour;
      ctx.font = `900 ${Math.round(w.size * dpr)}px system-ui, sans-serif`;
      ctx.shadowColor = w.colour;
      ctx.shadowBlur = 14 * dpr;
      ctx.fillText(w.text, ((v3.x + 1) / 2) * flat.width, ((1 - v3.y) / 2) * flat.height);
      w.life--;
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    words = words.filter((w) => w.life > 0);
    const reach = overlay.picked ?? overlay.hover;
    if (reach) {
      const [cx, cy] = siegestormCellAt(reach.col, reach.row);
      ctx.strokeStyle = "rgba(140,210,255,0.8)";
      ctx.fillStyle = "rgba(120,200,255,0.08)";
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        v3.set(cx * K + Math.cos(a) * reach.range * K, 0.1, cy * K + Math.sin(a) * reach.range * K).project(camera);
        const sx = ((v3.x + 1) / 2) * flat.width;
        const sy = ((1 - v3.y) / 2) * flat.height;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.fill();
      ctx.stroke();
    }
    for (const s of overlay.sticks) {
      ctx.strokeStyle = s.colour + "99";
      ctx.lineWidth = 3 * dpr;
      ctx.beginPath();
      ctx.arc(s.x * dpr, s.y * dpr, 56 * dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = s.colour + "77";
      ctx.beginPath();
      ctx.arc(s.nx * dpr, s.ny * dpr, 26 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    void b;
  }

  function dispose() {
    finish?.dispose();
    scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
    renderer.dispose();
  }

  resize();
  return { resize, draw, hear, toField, dispose };
}
