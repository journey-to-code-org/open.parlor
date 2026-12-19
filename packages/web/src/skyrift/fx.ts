// Light and fire: sparks, fireballs and smoke as points, and the bolts of every gun as stretched
// bars drawn all at once. None of it changes what happens; it is only seen.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  NormalBlending,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Scene,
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
  constructor(scene: Scene) {
    scene.add(this.smoke.points, this.fire.points);
    this.smoke.points.renderOrder = 2;
    this.fire.points.renderOrder = 3;
  }
  setScale(height: number) {
    this.fire.setScale(height);
    this.smoke.setScale(height);
  }
  tick(dt: number) {
    this.fire.tick(dt);
    this.smoke.tick(dt);
  }
  clear() { this.fire.clear(); this.smoke.clear(); }

  /** An explosion of `size` (about the radius of what blew up). */
  blast(x: number, y: number, z: number, size: number, hue: "fire" | "blue" | "green" = "fire") {
    const [r, g, b] = hue === "blue" ? [0.6, 1.6, 3.2] : hue === "green" ? [0.8, 3, 1.2] : [3.4, 1.5, 0.45];
    const many = Math.min(90, 14 + size * 3);
    for (let i = 0; i < many; i++) {
      const s = size * (2 + Math.random() * 4);
      this.fire.add({ x, y, z, vx: R() * s, vy: R() * s, vz: R() * s, life: 0.5 + Math.random() * 0.7, age: 0, size: size * (1.4 + Math.random() * 1.6), grow: 1.4, r, g, b, drag: 3, rise: 0 });
    }
    for (let i = 0; i < many; i++) {
      const s = size * (10 + Math.random() * 14);
      this.fire.add({ x, y, z, vx: R() * s, vy: R() * s, vz: R() * s, life: 0.4 + Math.random() * 0.8, age: 0, size: 0.6 + Math.random() * 0.9, grow: -0.5, r: 4, g: 2.4, b: 1, drag: 2, rise: -20 });
    }
    // A flash in the middle.
    this.fire.add({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.22, age: 0, size: size * 9, grow: 0.6, r: 4, g: 3.4, b: 2.6, drag: 0, rise: 0 });
    for (let i = 0; i < many * 0.6; i++) {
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
    if (Math.random() < 0.4) this.smoke.add({ x, y, z, vx: R() * 8, vy: 30, vz: R() * 8, life: 6, age: 0, size: 30, grow: 3, r: 0.12, g: 0.1, b: 0.1, drag: 0.3, rise: 3 });
  }
}
