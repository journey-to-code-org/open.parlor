// What is done to a 3-D arcade scene's picture after it is drawn, in the manner of Over the Hill
// (field/field3d-gl.ts): everything bright glows, a ring of bent air goes out from a blast, the
// whole picture can flash, and the corners are a little darker, as through a lens.
//
// Five passes a frame:
//   1. The scene, on a target of its own.
//   2. What is bright in it, alone, on a small one.
//   3, 4. That blurred, across and then down: the glow.
//   5. The scene, bent where a ring is going out, with the glow laid over it.
//
// Part of the three.js half (it is imported by scene3d-gl.ts only), so it is fetched with it.
import {
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from "three";

/** A ring of bent air going out along the ground from a blast. */
export interface Wave3d {
  x: number;
  y: number;
  z: number;
  /** How far out it gets, in scene units, and how hard it bends what is seen through it (about 1). */
  r: number;
  power: number;
  age: number;
  life: number;
}

const WAVES = 4;

const QUAD = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const BRIGHT = /* glsl */ `
  precision highp float;
  uniform sampler2D tFrom;
  uniform float uKnee;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tFrom, vUv).rgb;
    float most = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(min(c, vec3(4.0)) * smoothstep(uKnee, uKnee + 0.45, most), 1.0);
  }
`;
const BLUR = /* glsl */ `
  precision highp float;
  uniform sampler2D tFrom;
  uniform vec2 uStep;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(tFrom, vUv).rgb * 0.227;
    sum += (texture2D(tFrom, vUv + uStep * 1.385).rgb + texture2D(tFrom, vUv - uStep * 1.385).rgb) * 0.316;
    sum += (texture2D(tFrom, vUv + uStep * 3.231).rgb + texture2D(tFrom, vUv - uStep * 3.231).rgb) * 0.07;
    gl_FragColor = vec4(sum, 1.0);
  }
`;
const LAST = /* glsl */ `
  precision highp float;
  uniform sampler2D tScene;
  uniform sampler2D tGlow;
  uniform vec2 uSize;
  uniform vec4 uWave[${WAVES}]; // where on the screen, how far out the ring is now, how hard it bends
  uniform float uFlat[${WAVES}]; // how much the ring is squashed, lying on the ground
  uniform float uWide;
  uniform float uGlow;
  uniform vec4 uFlash; // a colour, and how much of it
  varying vec2 vUv;
  void main() {
    vec2 at = vUv * uSize;
    vec2 bent = vec2(0.0);
    for (int i = 0; i < ${WAVES}; i++) {
      if (uWave[i].w <= 0.0) continue;
      vec2 from = (at - uWave[i].xy) * vec2(1.0, uFlat[i]);
      float far = length(from);
      float off = (far - uWave[i].z) / uWide;
      // Only the ring itself bends what is seen through it: pushed outward, most at its middle.
      if (abs(off) < 1.0 && far > 0.001) bent -= (from / far) * (1.0 - off * off) * uWave[i].w;
    }
    vec2 uv = vUv + bent / uSize;
    // Where it bends, the colours come a little apart.
    vec2 split = bent / uSize * 0.4;
    vec3 colour = vec3(texture2D(tScene, uv + split).r, texture2D(tScene, uv).g, texture2D(tScene, uv - split).b);
    colour += texture2D(tGlow, uv).rgb * uGlow;
    colour = mix(colour, uFlash.rgb, uFlash.a);
    float edge = distance(vUv, vec2(0.5)) * 1.25;
    colour *= 1.0 - 0.34 * smoothstep(0.5, 1.05, edge);
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface Finish3d {
  /** Draw `scene` through all of it. `still`: nothing bends (the person has asked for less motion). */
  render(scene: Scene, camera: Camera, waves: readonly Wave3d[], flash: readonly [r: number, g: number, b: number, much: number], still: boolean): void;
  dispose(): void;
}

export function finish3d(renderer: WebGLRenderer): Finish3d {
  // Where the card can draw brighter than white, fire is, and only what is brighter than white glows.
  // Where it can't, what is nearly white glows instead.
  const hdr = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const type = hdr ? HalfFloatType : UnsignedByteType;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new PlaneGeometry(2, 2);
  const size = new Vector2(1, 1);
  const waveAt = Array.from({ length: WAVES }, () => new Vector4());
  const flat = new Array<number>(WAVES).fill(1);
  const flash = new Vector4();
  const flatPass = { depthTest: false, depthWrite: false, toneMapped: false };
  const bright = new Mesh(plane, new ShaderMaterial({ vertexShader: QUAD, fragmentShader: BRIGHT, uniforms: { tFrom: { value: null }, uKnee: { value: hdr ? 1.02 : 0.86 } }, ...flatPass }));
  const blurStep = new Vector2();
  const blur = new Mesh(plane, new ShaderMaterial({ vertexShader: QUAD, fragmentShader: BLUR, uniforms: { tFrom: { value: null }, uStep: { value: blurStep } }, ...flatPass }));
  const last = new Mesh(
    plane,
    new ShaderMaterial({
      vertexShader: QUAD,
      fragmentShader: LAST,
      uniforms: { tScene: { value: null }, tGlow: { value: null }, uSize: { value: size }, uWave: { value: waveAt }, uFlat: { value: flat }, uWide: { value: 20 }, uGlow: { value: hdr ? 0.9 : 0.7 }, uFlash: { value: flash } },
      ...flatPass,
    }),
  );
  const sceneBright = new Scene().add(bright);
  const sceneBlur = new Scene().add(blur);
  const sceneLast = new Scene().add(last);
  const target = (w: number, h: number, depth: boolean) => new WebGLRenderTarget(w, h, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: depth, type, samples: depth ? 4 : 0 });
  let full = target(2, 2, true);
  let glowA = target(2, 2, false);
  let glowB = target(2, 2, false);
  let sized = "";
  const centre = new Vector3();
  const side = new Vector3();
  const deep = new Vector3();
  const buffer = new Vector2();

  return {
    render(scene, view, waves, flashed, still) {
      renderer.getDrawingBufferSize(buffer);
      const w = Math.max(2, buffer.x);
      const h = Math.max(2, buffer.y);
      if (sized !== `${w}x${h}`) {
        sized = `${w}x${h}`;
        for (const t of [full, glowA, glowB]) t.dispose();
        full = target(w, h, true);
        glowA = target(Math.ceil(w / 3), Math.ceil(h / 3), false);
        glowB = target(Math.ceil(w / 3), Math.ceil(h / 3), false);
        size.set(w, h);
      }
      // The rings: each goes out fast and then slower, and bends less as it goes. The newest have the room.
      for (let i = 0; i < WAVES; i++) {
        const wave = still ? undefined : waves[waves.length - 1 - i];
        if (!wave) {
          waveAt[i]!.set(0, 0, 0, 0);
          continue;
        }
        const t = wave.age / wave.life;
        const out = wave.r * (1 - (1 - t) * (1 - t));
        centre.set(wave.x, wave.y, wave.z).project(view);
        side.set(wave.x + out, wave.y, wave.z).project(view);
        deep.set(wave.x, wave.y, wave.z + out).project(view);
        const across = Math.abs(side.x - centre.x) * 0.5 * w;
        const down = Math.max(1, Math.hypot((deep.x - centre.x) * 0.5 * w, (deep.y - centre.y) * 0.5 * h));
        waveAt[i]!.set((centre.x * 0.5 + 0.5) * w, (centre.y * 0.5 + 0.5) * h, across, wave.power * 0.022 * h * (1 - t));
        flat[i] = Math.min(4, across / down);
      }
      last.material.uniforms.uWide!.value = 0.03 * h;
      flash.set(flashed[0], flashed[1], flashed[2], Math.min(0.85, flashed[3]));

      // 1. The scene.
      renderer.setRenderTarget(full);
      renderer.render(scene, view);
      // 2. What is bright, small.
      bright.material.uniforms.tFrom!.value = full.texture;
      renderer.setRenderTarget(glowA);
      renderer.render(sceneBright, camera);
      // 3, 4. Blurred across, then down, twice over for a wide glow.
      for (let pass = 0; pass < 2; pass++) {
        blur.material.uniforms.tFrom!.value = glowA.texture;
        blurStep.set((1 + pass) / glowA.width, 0);
        renderer.setRenderTarget(glowB);
        renderer.render(sceneBlur, camera);
        blur.material.uniforms.tFrom!.value = glowB.texture;
        blurStep.set(0, (1 + pass) / glowA.height);
        renderer.setRenderTarget(glowA);
        renderer.render(sceneBlur, camera);
      }
      // 5. All of it, bent, on the screen.
      last.material.uniforms.tScene!.value = full.texture;
      last.material.uniforms.tGlow!.value = glowA.texture;
      renderer.setRenderTarget(null);
      renderer.render(sceneLast, camera);
    },
    dispose() {
      for (const t of [full, glowA, glowB]) t.dispose();
      plane.dispose();
      for (const mesh of [bright, blur, last]) mesh.material.dispose();
    },
  };
}
