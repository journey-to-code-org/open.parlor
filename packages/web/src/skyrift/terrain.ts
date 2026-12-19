// A planet's ground as a mesh: heights from world.ts, coloured by height and steepness, with the
// rock picture laid on from three sides (so a canyon wall is not a smear), and the lava, ice and
// storm that lie over it.
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
} from "three";
import { groundHeight, LAVA_LEVEL, type Mission } from "./world";

/** The rock picture laid on by world position from three sides, blended by which way the ground faces. */
export function triplanar(material: MeshStandardMaterial, scale: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTri = { value: scale };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNormal;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTriNormal = normalize(mat3(modelMatrix) * objectNormal);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNormal;\nuniform float uTri;")
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
          vec3 tw = pow(abs(normalize(vTriNormal)), vec3(4.0));
          tw /= (tw.x + tw.y + tw.z);
          vec3 tp = vTriPos * uTri;
          vec4 tx = texture2D(map, tp.zy) * tw.x + texture2D(map, tp.xz) * tw.y + texture2D(map, tp.xy) * tw.z;
          vec4 tf = texture2D(map, tp.xz * 0.13 + 0.37);
          // The picture lends its light and dark to the ground's own colour, near and far.
          diffuseColor.rgb *= mix(vec3(1.0), tx.rgb * 1.7, 0.75) * mix(1.0, tf.r * 1.6, 0.35);
        #endif`,
      );
  };
}

const PALETTES: Record<string, { low: number; mid: number; high: number; steep: number; top: number }> = {
  desert: { low: 0xd9925e, mid: 0xb4532e, high: 0xc8754a, steep: 0x8e3a22, top: 0xe0a273 },
  ice: { low: 0xe8f3f8, mid: 0x9fb3c0, high: 0xf4fbff, steep: 0x5f707d, top: 0xffffff },
  lava: { low: 0x2a1e1c, mid: 0x3a2a26, high: 0x4a3a34, steep: 0x1c1312, top: 0x5a2a1a },
};

export interface Ground {
  mesh: Mesh;
  /** What lies over the ground: lava, the storm. Each is drawn and moved with the clock. */
  extras: Mesh[];
  tick(time: number): void;
}

export function buildGround(m: Mission, rock: Texture | null, detail: number): Ground {
  const size = m.size + 900;
  const n = detail;
  const geo = new PlaneGeometry(size * 2, size * 2, n, n);
  geo.rotateX(-Math.PI / 2);
  const p = geo.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(m.biome, p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.getAttribute("normal");
  const colours = new Float32Array(p.count * 3);
  const pal = PALETTES[m.biome]!;
  const low = new Color(pal.low), mid = new Color(pal.mid), high = new Color(pal.high), steep = new Color(pal.steep), top = new Color(pal.top);
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), up = nrm.getY(i);
    if (m.biome === "desert") {
      // Strata: bands of colour by height, as the canyon walls show.
      const band = 0.5 + 0.5 * Math.sin(y * 0.11) * Math.sin(y * 0.031 + 1);
      c.copy(low).lerp(mid, Math.min(1, y / 120)).lerp(high, band * Math.min(1, y / 200));
      if (y > 235) c.lerp(top, Math.min(1, (y - 235) / 40));
    } else if (m.biome === "ice") {
      c.copy(mid).lerp(high, Math.min(1, Math.max(0, (y - 120) / 500)));
      if (y < 8) c.set(0xb8dcec);
    } else {
      c.copy(low).lerp(high, Math.min(1, y / 300));
      // Ground near the lava glows a little, warmed from below.
      if (y < LAVA_LEVEL + 25) c.lerp(new Color(0x7a2a10), 1 - (y - LAVA_LEVEL) / 25);
    }
    const flat = Math.max(0, Math.min(1, (up - 0.55) / 0.35));
    if (m.biome === "ice") c.lerp(steep, 1 - flat);
    else c.lerp(steep, (1 - flat) * 0.6);
    colours[i * 3] = c.r;
    colours[i * 3 + 1] = c.g;
    colours[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new BufferAttribute(colours, 3));
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: m.biome === "ice" ? 0.7 : 0.95, metalness: 0, map: rock, envMapIntensity: m.biome === "ice" ? 0.6 : 0.25 });
  triplanar(material, m.biome === "desert" ? 1 / 70 : 1 / 110);
  const mesh = new Mesh(geo, material);

  const extras: Mesh[] = [];
  const shaders: ShaderMaterial[] = [];
  if (m.biome === "lava") {
    const lava = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uTime; varying vec2 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vP / 60.0;
          float a = n(p + vec2(uTime*0.05, uTime*0.03)) * 0.6 + n(p*2.3 - uTime*0.08) * 0.3 + n(p*6.0 + uTime*0.2) * 0.1;
          float crust = smoothstep(0.55, 0.7, a);
          vec3 hot = mix(vec3(3.2, 1.0, 0.15), vec3(4.0, 2.2, 0.5), n(p*3.0 + uTime*0.3));
          vec3 col = mix(hot, vec3(0.12, 0.05, 0.04), crust);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const plane = new Mesh(new PlaneGeometry(size * 2, size * 2, 1, 1), lava);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = LAVA_LEVEL;
    extras.push(plane);
    shaders.push(lava);
  }
  if (Number.isFinite(m.ceiling)) {
    // The storm overhead: a sheet of moving cloud that crackles, faint from below.
    const tint = m.biome === "desert" ? "vec3(1.0,0.55,0.35)" : m.biome === "ice" ? "vec3(0.6,0.9,1.0)" : "vec3(1.0,0.4,0.25)";
    const storm = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      vertexShader: `varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uTime; varying vec2 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vP / 260.0;
          float c = n(p + uTime*0.02) * 0.55 + n(p*2.7 - uTime*0.04) * 0.3 + n(p*7.0 + uTime*0.1) * 0.15;
          float bolt = smoothstep(0.985, 1.0, n(p*14.0 + floor(uTime*3.0))) * step(0.7, h(floor(p*3.0) + floor(uTime*2.0)));
          float a = smoothstep(0.45, 0.85, c) * 0.22 + bolt * 1.5;
          gl_FragColor = vec4(${tint} * a, 1.0);
        }`,
    });
    const sheet = new Mesh(new PlaneGeometry(size * 2, size * 2, 1, 1), storm);
    sheet.rotation.x = Math.PI / 2;
    sheet.position.y = m.ceiling + 40;
    extras.push(sheet);
    shaders.push(storm);
  }
  return {
    mesh,
    extras,
    tick(time) {
      for (const s of shaders) s.uniforms.uTime!.value = time;
    },
  };
}
