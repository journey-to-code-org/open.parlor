// Light and fire: sparks, fireballs and smoke as points, and the bolts of every gun as stretched
// bars drawn all at once. None of it changes what happens; it is only seen.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Material,
  type Scene,
  type Texture,
} from "three";

const POINT_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute vec4 aColour;
  varying vec4 vColour;
  uniform float uScale;
  void main() {
    vColour = aColour;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(1.0, -view.z);
    gl_Position = projectionMatrix * view;
  }
`;
const POINT_FRAGMENT = /* glsl */ `
  varying vec4 vColour;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d) * 2.0;
    float a = smoothstep(1.0, 0.0, r);
    a *= a;
    gl_FragColor = vec4(vColour.rgb, vColour.a * a);
  }
`;

interface Bit {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; age: number;
  size: number; grow: number;
  r: number; g: number; b: number;
  drag: number; rise: number;
}

/** A pool of soft round points, all in one draw. */
class Cloud {
  readonly points: Points;
  private bits: Bit[] = [];
  private pos: Float32Array;
  private size: Float32Array;
  private colour: Float32Array;
  constructor(private max: number, additive: boolean) {
    const g = new BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.colour = new Float32Array(max * 4);
    g.setAttribute("position", new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute("aSize", new BufferAttribute(this.size, 1).setUsage(DynamicDrawUsage));
    g.setAttribute("aColour", new BufferAttribute(this.colour, 4).setUsage(DynamicDrawUsage));
    const m = new ShaderMaterial({
      vertexShader: POINT_VERTEX,
      fragmentShader: POINT_FRAGMENT,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.points = new Points(g, m);
    this.points.frustumCulled = false;
  }
  setScale(height: number) {
    (this.points.material as ShaderMaterial).uniforms.uScale!.value = height * 0.9;
  }
  add(b: Bit) {
    if (this.bits.length >= this.max) this.bits.shift();
    this.bits.push(b);
  }
  tick(dt: number) {
    const keep: Bit[] = [];
    let n = 0;
    for (const b of this.bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      const k = Math.exp(-b.drag * dt);
      b.vx *= k; b.vy = b.vy * k + b.rise * dt; b.vz *= k;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      keep.push(b);
      const t = b.age / b.life;
      this.pos[n * 3] = b.x; this.pos[n * 3 + 1] = b.y; this.pos[n * 3 + 2] = b.z;
      this.size[n] = b.size * (1 + b.grow * t);
      const fade = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      this.colour[n * 4] = b.r; this.colour[n * 4 + 1] = b.g; this.colour[n * 4 + 2] = b.b; this.colour[n * 4 + 3] = fade;
      n++;
    }
    this.bits = keep;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const name of ["position", "aSize", "aColour"]) (g.getAttribute(name) as BufferAttribute).needsUpdate = true;
  }
  clear() { this.bits = []; }
}

const R = () => Math.random() * 2 - 1;

/** Bolts: stretched glowing bars, as many as there are, in one draw per colour. */
export class Bolts {
  readonly mesh: InstancedMesh;
  private m = new Matrix4();
  private q = new Quaternion();
  private s = new Vector3();
  private dir = new Vector3();
  private fwd = new Vector3(0, 0, -1);
  private one = new Vector3(1, 1, 1);
  constructor(colour: number, much: number, private max: number, width: number, length: number) {
    const g = new BoxGeometry(width, width, length);
    this.mesh = new InstancedMesh(g, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(much), toneMapped: false }), max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  draw(list: readonly { x: number; y: number; z: number; vx: number; vy: number; vz: number }[]) {
    let n = 0;
    for (const b of list) {
      if (n >= this.max) break;
      this.dir.set(b.vx, b.vy, b.vz).normalize();
      this.q.setFromUnitVectors(this.fwd, this.dir);
      this.s.set(b.x, b.y, b.z);
      this.m.compose(this.s, this.q, this.one);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Fx {
  readonly fire = new Cloud(5000, true);
  readonly smoke = new Cloud(2200, false);
  /** The painted fireballs and smoke (fx-fire.jpg, fx-smoke.jpg), when they've loaded. */
  readonly balls: Boards;
  readonly plumes: Boards;
  constructor(scene: Scene, fireArt: Texture | null = null, smokeArt: Texture | null = null) {
    this.balls = new Boards(220, fireArt, true);
    this.plumes = new Boards(260, smokeArt, false);
    scene.add(this.smoke.points, this.plumes.mesh, this.fire.points, this.balls.mesh);
    this.smoke.points.renderOrder = 2;
    this.fire.points.renderOrder = 3;
  }
  /** The painted fire, at its size, for the bigger blasts. */
  private painted(x: number, y: number, z: number, size: number, hue: "fire" | "blue" | "green") {
    const tint = hue === "blue" ? [0.35, 0.8, 1.6] : hue === "green" ? [0.5, 1.3, 0.6] : [1.05, 0.82, 0.68];
    const n = size > 12 ? 5 : size > 5 ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const off = i === 0 ? 0 : size * 0.8;
      this.balls.add({ x: x + R() * off, y: y + R() * off, z: z + R() * off, vx: R() * size, vy: R() * size + size * 0.4, vz: R() * size, size: size * (2.4 + Math.random() * 1.4) * (i ? 0.7 : 1), grow: 1.5, turn: Math.random() * 6.3, spin: R() * 1.2, life: 0.8 + Math.random() * 0.5 + size * 0.012, r: tint[0]!, g: tint[1]!, b: tint[2]!, peak: i ? 0.7 : 0.9, rise: size * 0.6 });
    }
    for (let i = 0; i < n + 2; i++) {
      this.plumes.add({ x: x + R() * size, y: y + R() * size, z: z + R() * size, vx: R() * size * 0.8, vy: size * 0.5 + Math.random() * size, vz: R() * size * 0.8, size: size * (3 + Math.random() * 3), grow: 2.2, turn: Math.random() * 6.3, spin: R() * 0.5, life: 2.4 + Math.random() * 2.5, r: 0.16, g: 0.14, b: 0.13, peak: 0.85, rise: 2 });
    }
  }
  setScale(height: number) {
    this.fire.setScale(height);
    this.smoke.setScale(height);
  }
  tick(dt: number, camera: Vector3) {
    this.fire.tick(dt);
    this.smoke.tick(dt);
    this.balls.tick(dt, camera);
    this.plumes.tick(dt, camera);
  }
  clear() { this.fire.clear(); this.smoke.clear(); this.balls.clear(); this.plumes.clear(); }

  /** An explosion of `size` (about the radius of what blew up). */
  blast(x: number, y: number, z: number, size: number, hue: "fire" | "blue" | "green" = "fire") {
    const [r, g, b] = hue === "blue" ? [0.6, 1.6, 3.2] : hue === "green" ? [0.8, 3, 1.2] : [3.4, 1.5, 0.45];
    this.painted(x, y, z, size, hue);
    const many = Math.min(70, 10 + size * 2.4);
    // With the painted fire to carry the blast, the glowing points are only its brightest licks.
    const soft = this.balls.mesh.visible ? 0.35 : 1;
    for (let i = 0; i < many * (soft < 1 ? 0.4 : 1); i++) {
      const s = size * (2 + Math.random() * 4);
      this.fire.add({ x, y, z, vx: R() * s, vy: R() * s, vz: R() * s, life: 0.5 + Math.random() * 0.7, age: 0, size: size * (1.4 + Math.random() * 1.6) * (soft < 1 ? 0.5 : 1), grow: 1.4, r: r * soft, g: g * soft, b: b * soft, drag: 3, rise: 0 });
    }
    for (let i = 0; i < many; i++) {
      const s = size * (10 + Math.random() * 14);
      this.fire.add({ x, y, z, vx: R() * s, vy: R() * s, vz: R() * s, life: 0.4 + Math.random() * 0.8, age: 0, size: 0.6 + Math.random() * 0.9, grow: -0.5, r: 4, g: 2.4, b: 1, drag: 2, rise: -20 });
    }
    // A flash in the middle.
    const painted = this.balls.mesh.visible;
    this.fire.add({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.18, age: 0, size: size * (painted ? 4 : 9), grow: 0.6, r: painted ? 1.6 : 4, g: painted ? 1.3 : 3.4, b: painted ? 1 : 2.6, drag: 0, rise: 0 });
    for (let i = 0; i < many * (this.plumes.mesh.visible ? 0.25 : 0.6); i++) {
      const s = size * (1 + Math.random() * 2);
      this.smoke.add({ x: x + R() * size, y: y + R() * size, z: z + R() * size, vx: R() * s, vy: R() * s + size * 0.6, vz: R() * s, life: 1.6 + Math.random() * 1.8, age: 0, size: size * (2 + Math.random() * 2), grow: 2, r: 0.14, g: 0.12, b: 0.11, drag: 1.4, rise: 4 });
    }
  }
  /** A bolt striking something. */
  spark(x: number, y: number, z: number, colour: "cyan" | "orange" | "rock") {
    const [r, g, b] = colour === "cyan" ? [1, 3, 4] : colour === "orange" ? [4, 2, 0.6] : [2.2, 1.8, 1.4];
    for (let i = 0; i < 8; i++) {
      this.fire.add({ x, y, z, vx: R() * 70, vy: R() * 70, vz: R() * 70, life: 0.25 + Math.random() * 0.25, age: 0, size: 0.8, grow: -0.6, r, g, b, drag: 4, rise: 0 });
    }
    this.fire.add({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.12, age: 0, size: 7, grow: 0.5, r, g, b, drag: 0, rise: 0 });
    if (colour === "rock") this.smoke.add({ x, y, z, vx: R() * 6, vy: 6, vz: R() * 6, life: 1.2, age: 0, size: 6, grow: 2, r: 0.4, g: 0.32, b: 0.26, drag: 1, rise: 2 });
  }
  /** What an engine leaves behind. */
  trail(x: number, y: number, z: number, vx: number, vy: number, vz: number, hot: number, red: boolean) {
    const [r, g, b] = red ? [3, 0.6, 0.4] : [2.6 * hot, 1.4 * hot, 0.6 * hot];
    this.fire.add({ x, y, z, vx, vy, vz, life: 0.18 + 0.12 * hot, age: 0, size: 1.6 + hot, grow: -0.6, r, g, b, drag: 6, rise: 0 });
  }
  /** A missile's smoke. */
  puff(x: number, y: number, z: number) {
    this.smoke.add({ x, y, z, vx: R() * 2, vy: R() * 2, vz: R() * 2, life: 1.4, age: 0, size: 2.4, grow: 2.2, r: 0.75, g: 0.72, b: 0.7, drag: 1, rise: 1 });
    this.fire.add({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.1, age: 0, size: 3, grow: -0.5, r: 4, g: 2.6, b: 1, drag: 0, rise: 0 });
  }
  /** Fire thrown up from a volcano. */
  ember(x: number, y: number, z: number) {
    this.fire.add({ x, y, z, vx: R() * 40, vy: 60 + Math.random() * 90, vz: R() * 40, life: 2.5, age: 0, size: 4, grow: -0.4, r: 4, g: 1.3, b: 0.3, drag: 0.2, rise: -40 });
    if (Math.random() < 0.12) this.plumes.add({ x, y: y + 20, z, vx: R() * 8, vy: 40, vz: R() * 8, size: 60, grow: 3, turn: Math.random() * 6.3, spin: R() * 0.2, life: 9, r: 0.12, g: 0.1, b: 0.1, peak: 0.7, rise: 4 });
    else if (Math.random() < 0.2) this.smoke.add({ x, y, z, vx: R() * 8, vy: 30, vz: R() * 8, life: 6, age: 0, size: 30, grow: 3, r: 0.12, g: 0.1, b: 0.1, drag: 0.3, rise: 3 });
  }
}

// ---------- Pictures that face the camera: fireballs and smoke from the made art ----------

const BOARD_VERTEX = /* glsl */ `
  attribute vec3 aAt;
  attribute vec4 aLook; // size, turn, alpha, unused
  attribute vec3 aTint;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vUv = uv;
    vAlpha = aLook.z;
    vTint = aTint;
    float c = cos(aLook.y), s = sin(aLook.y);
    vec2 corner = mat2(c, -s, s, c) * position.xy * aLook.x;
    vec4 view = viewMatrix * vec4(aAt, 1.0);
    view.xy += corner;
    gl_Position = projectionMatrix * view;
  }
`;
const BOARD_FIRE = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv; varying float vAlpha; varying vec3 vTint;
  void main() {
    // Laid over what's behind, not added to it: a fireball in daylight stays a fireball.
    vec3 c = texture2D(map, vUv).rgb;
    float a = clamp(max(c.r, max(c.g, c.b)) * 1.5, 0.0, 1.0);
    gl_FragColor = vec4(c * vTint * 1.6, a * vAlpha);
  }
`;
const BOARD_SMOKE = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv; varying float vAlpha; varying vec3 vTint;
  void main() {
    float a = texture2D(map, vUv).g;
    gl_FragColor = vec4(vTint * (0.55 + a * 0.6), a * vAlpha);
  }
`;

interface Board { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; turn: number; spin: number; age: number; life: number; r: number; g: number; b: number; peak: number; rise: number }

/** Many camera-facing pictures in one draw: fire added on, or smoke laid over. */
export class Boards {
  readonly mesh: Mesh;
  private list: Board[] = [];
  private at: Float32Array;
  private look: Float32Array;
  private tint: Float32Array;
  private geo: InstancedBufferGeometry;
  constructor(private max: number, map: Texture | null, fire: boolean) {
    const quad = new PlaneGeometry(1, 1);
    const geo = new InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute("position", quad.getAttribute("position"));
    geo.setAttribute("uv", quad.getAttribute("uv"));
    this.at = new Float32Array(max * 3);
    this.look = new Float32Array(max * 4);
    this.tint = new Float32Array(max * 3);
    geo.setAttribute("aAt", new InstancedBufferAttribute(this.at, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute("aLook", new InstancedBufferAttribute(this.look, 4).setUsage(DynamicDrawUsage));
    geo.setAttribute("aTint", new InstancedBufferAttribute(this.tint, 3).setUsage(DynamicDrawUsage));
    geo.instanceCount = 0;
    this.geo = geo;
    const material = new ShaderMaterial({
      vertexShader: BOARD_VERTEX,
      fragmentShader: fire ? BOARD_FIRE : BOARD_SMOKE,
      uniforms: { map: { value: map } },
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
    });
    this.mesh = new Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = fire ? 4 : 2;
    this.mesh.visible = !!map;
  }
  add(b: Omit<Board, "age">) {
    if (!this.mesh.visible) return;
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ ...b, age: 0 });
  }
  tick(dt: number, camera: Vector3) {
    const keep: Board[] = [];
    let n = 0;
    // Furthest first, so smoke lies over smoke properly.
    for (const b of this.list) {
      b.age += dt;
      if (b.age >= b.life) continue;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.vx *= 1 - dt * 1.2; b.vy = b.vy * (1 - dt * 1.2) + b.rise * dt; b.vz *= 1 - dt * 1.2;
      b.turn += b.spin * dt;
      keep.push(b);
    }
    keep.sort((p, q) => (q.x - camera.x) ** 2 + (q.y - camera.y) ** 2 + (q.z - camera.z) ** 2 - ((p.x - camera.x) ** 2 + (p.y - camera.y) ** 2 + (p.z - camera.z) ** 2));
    for (const b of keep) {
      const t = b.age / b.life;
      this.at[n * 3] = b.x; this.at[n * 3 + 1] = b.y; this.at[n * 3 + 2] = b.z;
      this.look[n * 4] = b.size * (1 + b.grow * Math.sqrt(t));
      this.look[n * 4 + 1] = b.turn;
      this.look[n * 4 + 2] = b.peak * (t < 0.08 ? t / 0.08 : Math.pow(1 - (t - 0.08) / 0.92, 1.6));
      this.tint[n * 3] = b.r; this.tint[n * 3 + 1] = b.g; this.tint[n * 3 + 2] = b.b;
      n++;
    }
    this.list = keep;
    this.geo.instanceCount = n;
    for (const name of ["aAt", "aLook", "aTint"]) (this.geo.getAttribute(name) as InstancedBufferAttribute).needsUpdate = true;
  }
  clear() { this.list = []; }
}

// ---------- Burning pieces thrown out of a blast ----------

interface Piece { x: number; y: number; z: number; vx: number; vy: number; vz: number; ax: Vector3; spin: number; angle: number; size: number; life: number; age: number }

export class Debris {
  readonly mesh: InstancedMesh;
  private list: Piece[] = [];
  private m = new Matrix4();
  private q = new Quaternion();
  private p = new Vector3();
  private s = new Vector3();
  constructor(material: Material, private max = 160) {
    this.mesh = new InstancedMesh(new DodecahedronGeometry(1, 0), material, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = true;
  }
  burst(x: number, y: number, z: number, size: number, many: number) {
    for (let i = 0; i < many; i++) {
      if (this.list.length >= this.max) this.list.shift();
      const sp = size * (6 + Math.random() * 10);
      this.list.push({ x, y, z, vx: R() * sp, vy: Math.random() * sp * 0.9 + sp * 0.2, vz: R() * sp, ax: new Vector3(R(), R(), R()).normalize(), spin: R() * 8, angle: 0, size: size * (0.1 + Math.random() * 0.18), life: 2 + Math.random() * 2, age: 0 });
    }
  }
  /** `ground` gives the height under a point, for pieces to land on; `fx` gets the fire they trail. */
  tick(dt: number, gravity: number, ground: (x: number, z: number) => number, fx: Fx) {
    const keep: Piece[] = [];
    let n = 0;
    for (const b of this.list) {
      b.age += dt;
      if (b.age >= b.life) continue;
      b.vy -= gravity * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.angle += b.spin * dt;
      const h = ground(b.x, b.z);
      if (b.y < h + b.size) { b.y = h + b.size; b.vy *= -0.3; b.vx *= 0.5; b.vz *= 0.5; b.spin *= 0.5; }
      if (b.age < b.life * 0.6 && Math.random() < 0.7) fx.trail(b.x, b.y, b.z, 0, 0, 0, 0.9, false);
      keep.push(b);
      this.q.setFromAxisAngle(b.ax, b.angle);
      const fade = b.age > b.life - 0.5 ? (b.life - b.age) / 0.5 : 1;
      this.m.compose(this.p.set(b.x, b.y, b.z), this.q, this.s.setScalar(b.size * fade));
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.list = keep;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.list = []; }
}

// ---------- Trails of vapour from the wing tips ----------

/** A ribbon that follows a point: the newest end where the point is, fading out behind. */
export class Ribbon {
  readonly mesh: Mesh;
  private points: { x: number; y: number; z: number; sx: number; sy: number; sz: number; a: number }[] = [];
  private pos: Float32Array;
  private col: Float32Array;
  constructor(private length: number, private colour: Color, additive: boolean) {
    const geo = new BufferGeometry();
    this.pos = new Float32Array(length * 2 * 3);
    this.col = new Float32Array(length * 2 * 4);
    geo.setAttribute("position", new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute("color", new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < length - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(index);
    this.mesh = new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, blending: additive ? AdditiveBlending : NormalBlending, toneMapped: !additive }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }
  /** Add where the tip is now; `side` is half the ribbon's width across; `strength` 0 lets it fade. */
  push(at: Vector3, side: Vector3, strength: number) {
    this.points.unshift({ x: at.x, y: at.y, z: at.z, sx: side.x, sy: side.y, sz: side.z, a: strength });
    if (this.points.length > this.length) this.points.pop();
    const n = this.points.length;
    for (let i = 0; i < this.length; i++) {
      const p = this.points[Math.min(i, n - 1)]!;
      const k = i < n ? (1 - i / this.length) * p.a : 0;
      for (const [j, s] of [[0, 1], [1, -1]] as const) {
        const v = (i * 2 + j) * 3;
        this.pos[v] = p.x + p.sx * s; this.pos[v + 1] = p.y + p.sy * s; this.pos[v + 2] = p.z + p.sz * s;
        const c = (i * 2 + j) * 4;
        this.col[c] = this.colour.r; this.col[c + 1] = this.colour.g; this.col[c + 2] = this.colour.b; this.col[c + 3] = k;
      }
    }
    const g = this.mesh.geometry;
    (g.getAttribute("position") as BufferAttribute).needsUpdate = true;
    (g.getAttribute("color") as BufferAttribute).needsUpdate = true;
  }
}
