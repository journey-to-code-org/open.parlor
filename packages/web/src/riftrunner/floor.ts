// What the ship flies over: a planet's trench, the flagship's hull, or (in open space) a faint
// guide grid so height can be judged. The ground is a treadmill of strips laid down ahead of the
// ship and taken up behind it, so it goes on as long as a boss fight does.
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
} from "three";
import { fbm, ridged } from "../skyrift/noise";
import { triplanar } from "../skyrift/terrain";
import { halfWidth, LANE_X, type Course } from "./course";

const STRIP = 400;
const WIDE = 1900;

/** How high the ground is at x, z. Only the picture uses this; the walls' collision is halfWidth. */
export function groundAt(c: Course, x: number, z: number): number {
  const s = c.stage;
  const hw = halfWidth(c, z);
  // The wall's foot wanders outward (never in, so the picture never stands inside the flight box).
  const wander = s.floor === "hull" ? 0 : (0.5 + 0.5 * fbm(z / 110, x > 0 ? 3 : 9, 2, s.seed + 11)) * 26;
  const ax = Math.abs(x), d = ax - hw - wander;
  if (s.floor === "hull") {
    // Plating in panels, then the trench's walls in blocks of different heights.
    const panel = Math.floor(z / 48) + (x > 0 ? 1000 : 0);
    const bump = (Math.sin(panel * 12.9898) * 43758.5453) % 1;
    if (d < 0) return ax < 6 ? -1.5 : Math.abs(bump) > 0.85 ? 1.2 : 0;
    const tier = 60 + Math.abs(bump) * 70;
    return d < 8 ? tier * (d / 8) : d > 120 ? tier + 50 + Math.abs(((Math.sin(panel * 7.1) * 9999) % 1)) * 60 : tier;
  }
  const seed = s.seed;
  if (s.biome === "desert") {
    if (d < 0) return 1 + fbm(x / 60, z / 60, 3, seed) * 2.5;
    // A slope of scree at the foot, then the cliff, stepped in terraces, with buttresses.
    const scree = Math.min(d, 18) * 0.5;
    const rise = Math.min(1, Math.max(0, d - 14) / 22);
    const top = 120 + 80 * fbm(x / 160, z / 160, 3, seed + 3) + 30 * Math.max(0, fbm(z / 40, x / 40, 2, seed + 4));
    const y = scree + rise * top + Math.max(0, d - 36) * 0.3;
    return 1 + Math.floor(y / 14) * 14 + (y % 14) * 0.3;
  }
  if (s.biome === "ice") {
    if (d < 0) return 2 + fbm(x / 50, z / 50, 3, seed) * 3;
    return 2 + Math.min(1, d / 36) * (110 + 210 * ridged(x / 220, z / 220, 4, seed + 5)) + d * 0.3;
  }
  // Lava: rock floor with pools in the low places, and ragged ridges either side.
  if (d < 0) return fbm(x / 55, z / 55, 3, seed) * 6 + 3.6;
  return 1.2 + Math.min(1, d / 50) * (95 + 70 * fbm(x / 120, z / 120, 4, seed + 7));
}

const PALETTE: Record<string, { floor: number; wall: number; top: number }> = {
  desert: { floor: 0xd9925e, wall: 0xa8482a, top: 0xe0a273 },
  ice: { floor: 0xe8f3f8, wall: 0x7a8f9e, top: 0xffffff },
  lava: { floor: 0x2e221e, wall: 0x3a2a24, top: 0x55382c },
  hull: { floor: 0x8a909a, wall: 0x6a707c, top: 0x9aa2ae },
};

export class Floor {
  readonly group = new Group();
  private strips: { mesh: Mesh; z0: number }[] = [];
  private shaders: ShaderMaterial[] = [];
  private guide: Mesh | null = null;
  private lava: Mesh | null = null;
  private material: MeshStandardMaterial | null = null;
  private nx: number;
  private nz: number;

  constructor(private course: Course, rock: Texture | null, hull: Texture | null, detail: number) {
    const s = course.stage;
    this.nx = Math.round(95 * detail);
    this.nz = Math.round(40 * detail);
    if (s.floor === "none") {
      // A grid of light far below the lane, and the lane's edges, so height and side can be read.
      const grid = new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uLane: { value: LANE_X } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        vertexShader: `varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `
          uniform float uTime, uLane; varying vec3 vP;
          float line(float v, float every, float wide){ float f = abs(fract(v / every - 0.5) - 0.5) * every; return 1.0 - smoothstep(0.0, wide, f); }
          void main(){
            float g = max(line(vP.x, 40.0, 0.5), line(vP.z, 40.0, 0.5)) * 0.09;
            float edge = (1.0 - smoothstep(0.0, 1.6, abs(abs(vP.x) - uLane))) * (0.55 + 0.45 * step(0.5, fract(vP.z / 30.0)));
            float far = 1.0 - smoothstep(600.0, 2200.0, abs(vP.z - cameraPosition.z));
            float side = 1.0 - smoothstep(uLane + 40.0, uLane + 260.0, abs(vP.x));
            vec3 c = vec3(0.25, 0.75, 1.3) * g * side + vec3(0.3, 1.0, 1.6) * edge * 0.6;
            gl_FragColor = vec4(c * far, 1.0);
          }`,
      });
      this.guide = new Mesh(new PlaneGeometry(1400, 5000, 1, 1), grid);
      this.guide.rotation.x = -Math.PI / 2;
      this.guide.position.y = 0;
      this.guide.renderOrder = -1;
      this.group.add(this.guide);
      this.shaders.push(grid);
      return;
    }
    const map = s.floor === "hull" ? hull : rock;
    this.material = new MeshStandardMaterial({ vertexColors: true, roughness: s.biome === "ice" ? 0.7 : s.floor === "hull" ? 0.55 : 0.95, metalness: s.floor === "hull" ? 0.55 : 0, map, envMapIntensity: s.biome === "ice" ? 0.6 : 0.35 });
    triplanar(this.material, s.floor === "hull" ? 1 / 46 : s.biome === "desert" ? 1 / 70 : 1 / 100);
    for (let i = 0; i < 9; i++) {
      const geo = new PlaneGeometry(WIDE, STRIP, this.nx, this.nz);
      geo.rotateX(-Math.PI / 2);
      geo.setAttribute("color", new BufferAttribute(new Float32Array(geo.getAttribute("position").count * 3), 3));
      const mesh = new Mesh(geo, this.material);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.strips.push({ mesh, z0: Infinity });
    }
    if (s.biome === "lava") {
      const lava = new ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `
          uniform float uTime; varying vec2 vP;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){
            vec2 p = vP / 40.0;
            float a = n(p + vec2(uTime*0.05, uTime*0.03)) * 0.6 + n(p*2.3 - uTime*0.08) * 0.3 + n(p*6.0 + uTime*0.2) * 0.1;
            float crust = smoothstep(0.55, 0.72, a);
            vec3 hot = mix(vec3(1.15, 0.32, 0.05), vec3(1.55, 0.72, 0.16), n(p*3.0 + uTime*0.3));
            gl_FragColor = vec4(mix(hot, vec3(0.1, 0.04, 0.03), crust), 1.0);
          }`,
      });
      this.lava = new Mesh(new PlaneGeometry(WIDE, 4200, 1, 1), lava);
      this.lava.rotation.x = -Math.PI / 2;
      this.lava.position.y = 1;
      this.group.add(this.lava);
      this.shaders.push(lava);
    }
  }

  /** Lay strips ahead of the ship and take them up behind. */
  update(shipZ: number, time: number) {
    for (const sh of this.shaders) sh.uniforms.uTime!.value = time;
    if (this.guide) this.guide.position.z = shipZ - 1600;
    if (this.lava) this.lava.position.z = shipZ - 1500;
    if (!this.strips.length) return;
    const first = Math.ceil((shipZ + 600) / STRIP) * STRIP;
    const want = new Set<number>();
    for (let i = 0; i < this.strips.length; i++) want.add(first - i * STRIP);
    const free = this.strips.filter((s) => !want.has(s.z0));
    for (const z0 of want) {
      if (this.strips.some((s) => s.z0 === z0)) continue;
      const s = free.pop();
      if (s) this.lay(s, z0);
    }
  }

  private lay(strip: { mesh: Mesh; z0: number }, z0: number) {
    strip.z0 = z0;
    const geo = strip.mesh.geometry;
    const p = geo.getAttribute("position") as BufferAttribute;
    const col = geo.getAttribute("color") as BufferAttribute;
    const s = this.course.stage;
    const pal = PALETTE[s.floor === "hull" ? "hull" : s.biome]!;
    const floor = new Color(pal.floor), wall = new Color(pal.wall), top = new Color(pal.top), c = new Color();
    let i = 0;
    for (let iz = 0; iz <= this.nz; iz++) {
      // Rows run the way the plane was made (furthest first), so its faces stay facing up.
      const z = z0 - STRIP + (iz / this.nz) * STRIP;
      for (let ix = 0; ix <= this.nx; ix++, i++) {
        const x = -WIDE / 2 + (ix / this.nx) * WIDE;
        const y = groundAt(this.course, x, z);
        p.setXYZ(i, x, y, z);
        const k = Math.min(1, Math.max(0, y / 120));
        c.copy(floor).lerp(wall, Math.min(1, k * 2.2)).lerp(top, Math.max(0, k - 0.6) * 1.6);
        if (s.biome === "desert" && y > 8) c.multiplyScalar(0.82 + 0.3 * (0.5 + 0.5 * Math.sin(y * 0.45) * Math.sin(y * 0.13 + 1)));
        if (s.biome === "ice" && y > 20) c.lerp(new Color(0x5f707d), 0.35 * (0.5 + 0.5 * Math.sin(y * 0.2 + x * 0.05)));
        if (s.biome === "lava" && y < 4) c.lerp(new Color(0x6a2410), 1 - Math.max(0, y) / 4);
        col.setXYZ(i, c.r, c.g, c.b);
      }
    }
    p.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  dispose() {
    for (const s of this.strips) s.mesh.geometry.dispose();
    this.material?.dispose();
    for (const sh of this.shaders) sh.dispose();
    this.guide?.geometry.dispose();
    this.lava?.geometry.dispose();
  }
}
