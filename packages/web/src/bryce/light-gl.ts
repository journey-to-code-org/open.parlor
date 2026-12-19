// The lighting pass: the painted frame from draw.ts goes through one shader on the graphics card
// that lights it. Lamps glow and light what's near them, bright things bloom, the place gets its
// colour, the lightning floods it, the rifle flashes, and the corners go dark. Fetched only when
// WebGL is there (Bryce.tsx); without it, draw.ts lays the same lights on flat.
import { CanvasTexture, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer } from "three";
import type { Level } from "./levels";
import type { ScreenLight } from "./draw";

const MAX = 16;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D frame;
uniform vec2 size;
uniform vec3 lift; uniform vec3 gain;
uniform float vignette; uniform float flash; uniform float time;
uniform int count;
uniform vec3 lpos[${MAX}];   // x, y (0 to 1, from the top left), radius (of the screen's height)
uniform vec4 lcol[${MAX}];   // colour, power
varying vec2 vUv;
vec3 tap(vec2 uv) { return texture2D(frame, uv).rgb; }
void main() {
  vec2 uv = vUv;
  vec3 c = tap(uv);
  // Bloom: the bright parts of what's around, a ring of taps at two sizes.
  vec3 glow = vec3(0.0);
  vec2 px = 1.0 / size;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5236;
    vec2 d = vec2(cos(a), sin(a));
    vec3 s1 = tap(uv + d * px * 6.0), s2 = tap(uv + d * px * 16.0);
    glow += max(s1 - 0.62, 0.0) * 0.9 + max(s2 - 0.62, 0.0) * 0.6;
  }
  c += glow / 12.0 * 1.6;
  // The lamps: a glow in the air, and light on what's near them.
  vec2 p = vec2(uv.x, 1.0 - uv.y);
  float aspect = size.x / size.y;
  vec3 add = vec3(0.0);
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= count) break;
    vec2 d = (p - lpos[i].xy) * vec2(aspect, 1.0);
    float r = max(0.002, lpos[i].z);
    float f = clamp(1.0 - length(d) / r, 0.0, 1.0);
    f = f * f;
    add += lcol[i].rgb * lcol[i].a * (f * 0.55 + f * f * 0.6) * (0.35 + c * 0.9);
  }
  c += add;
  // The place's colour.
  c = (c + lift) * gain;
  // Lightning: everything blue-white for a moment.
  c = mix(c, vec3(0.85, 0.9, 1.0) * (0.4 + dot(c, vec3(0.5))), flash * 0.5) + flash * 0.12;
  // The corners.
  vec2 q = uv - 0.5;
  c *= 1.0 - vignette * smoothstep(0.35, 0.85, length(q * vec2(aspect * 0.75, 1.0)));
  // A whisper of grain, so the dark isn't flat.
  float n = fract(sin(dot(uv * size + time, vec2(12.9898, 78.233))) * 43758.5453);
  c += (n - 0.5) * 0.018;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const vert = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class Lighter {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private texture: CanvasTexture;
  private material: ShaderMaterial;
  private geometry = new PlaneGeometry(2, 2);

  constructor(out: HTMLCanvasElement, source: HTMLCanvasElement, level: Level) {
    this.renderer = new WebGLRenderer({ canvas: out, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.texture = new CanvasTexture(source);
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = SRGBColorSpace;
    const g = level.grade;
    this.material = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        frame: { value: this.texture },
        size: { value: new Vector2(1, 1) },
        lift: { value: new Vector3(...g.lift) },
        gain: { value: new Vector3(...g.gain) },
        vignette: { value: g.vignette },
        flash: { value: 0 },
        time: { value: 0 },
        count: { value: 0 },
        lpos: { value: Array.from({ length: MAX }, () => new Vector3()) },
        lcol: { value: Array.from({ length: MAX }, () => new Vector4()) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.scene.add(new Mesh(this.geometry, this.material));
  }

  resize(w: number, h: number) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    (this.material.uniforms.size!.value as Vector2).set(w, h);
  }

  render(lights: ScreenLight[], flash: number, time: number) {
    const u = this.material.uniforms;
    const n = Math.min(MAX, lights.length);
    const pos = u.lpos!.value as Vector3[], col = u.lcol!.value as Vector4[];
    for (let i = 0; i < n; i++) {
      const l = lights[i]!;
      pos[i]!.set(l.x, 1 - l.y, l.r);
      col[i]!.set(l.color[0], l.color[1], l.color[2], l.power);
    }
    u.count!.value = n;
    u.flash!.value = flash;
    u.time!.value = time % 100;
    this.texture.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
    this.renderer.dispose();
  }
}

/** Can this device do the lighting pass at all? */
export function canLight(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") ?? c.getContext("webgl")); } catch { return false; }
}
