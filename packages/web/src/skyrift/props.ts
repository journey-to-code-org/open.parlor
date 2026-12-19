// What stands on a planet's ground, so it isn't bare: boulders and sandstone hoodoos in the canyon,
// ice spires and snow-covered rocks on the peaks, obsidian spikes and glowing vents on the lava
// moon, and the cloud and ash decks that drift over them. All of it is drawn instanced: a few
// draws for thousands of things. None of it is solid; it is scenery.
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  type Material,
  type Texture,
} from "three";
import { asteroidShapes } from "./models";
import { rng } from "./noise";
import { canyonAt, groundHeight, groundNormal, LAVA_LEVEL, type Mission } from "./world";

export interface Props {
  group: Group;
  /** Where smoke rises from (the lava moon's vents). */
  vents: { x: number; y: number; z: number }[];
  tick(time: number): void;
}

const place = new Object3D();

function scatter(geo: BufferGeometry, material: Material, n: number, spot: (k: number) => { x: number; y: number; z: number; s: number; tilt?: number; sy?: number } | null, shadows: boolean): InstancedMesh {
  const mesh = new InstancedMesh(geo, material, n);
  let count = 0;
  const r = rng(n * 7 + 3);
  for (let k = 0; k < n * 3 && count < n; k++) {
    const at = spot(k);
    if (!at) continue;
    place.position.set(at.x, at.y, at.z);
    place.rotation.set((r() - 0.5) * (at.tilt ?? 0.3), r() * Math.PI * 2, (r() - 0.5) * (at.tilt ?? 0.3));
    place.scale.set(at.s, at.s * (at.sy ?? 1), at.s);
    place.updateMatrix();
    mesh.setMatrixAt(count++, place.matrix);
  }
  mesh.count = count;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  mesh.computeBoundingSphere();
  return mesh;
}

/** A sandstone hoodoo: a stack of worn drums with a cap. Height about 1, centred at its foot. */
function hoodoo(): BufferGeometry {
  const parts = [new CylinderGeometry(0.16, 0.24, 0.35, 7), new CylinderGeometry(0.12, 0.17, 0.32, 7), new CylinderGeometry(0.14, 0.11, 0.25, 7), new CylinderGeometry(0.24, 0.2, 0.08, 7)];
  let y = 0;
  const heights = [0.35, 0.32, 0.25, 0.08];
  parts.forEach((p, i) => { p.translate(0, y + heights[i]! / 2, 0); y += heights[i]!; });
  return mergeAll(parts);
}

function mergeAll(parts: BufferGeometry[]): BufferGeometry {
  // A small merge, enough for these: positions, normals and uvs, all non-indexed.
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const p of parts) {
    const g = p.toNonIndexed();
    pos.push(...(g.getAttribute("position").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
    uv.push(...(g.getAttribute("uv").array as Float32Array));
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  return out;
}

export function buildProps(m: Mission, rock: Texture | null, clouds: Texture | null, shadows: boolean, many: number): Props {
  const group = new Group();
  const vents: Props["vents"] = [];
  const r = rng(m.seed * 13 + 9);
  const size = m.size + 600;
  const anywhere = () => ({ x: (r() - 0.5) * 2 * size, z: (r() - 0.5) * 2 * size });
  const decks: Mesh[] = [];
  const rocks = asteroidShapes();

  if (m.biome === "desert") {
    const stone = new MeshStandardMaterial({ color: 0xb8664a, roughness: 0.95, map: rock });
    // Boulders on the canyon floor, and more on the plateau.
    group.add(scatter(rocks[0]!, stone, Math.round(900 * many), (k) => {
      const onFloor = k % 3 !== 0;
      let x: number, z: number;
      if (onFloor) { const p = canyonAt(r() * Math.PI * 2); x = p.x + (r() - 0.5) * 180; z = p.z + (r() - 0.5) * 180; }
      else ({ x, z } = anywhere());
      const y = groundHeight(m.biome, x, z), up = groundNormal(m.biome, x, z)[1];
      if (up < 0.8) return null;
      return { x, y: y - 0.5, z, s: 1.2 + Math.pow(r(), 3) * 7 };
    }, shadows));
    // Hoodoos: up on the plateau and on the canyon's ledges.
    group.add(scatter(hoodoo(), stone, Math.round(260 * many), () => {
      const { x, z } = anywhere();
      const y = groundHeight(m.biome, x, z), up = groundNormal(m.biome, x, z)[1];
      if (up < 0.92) return null;
      return { x, y: y - 1, z, s: 22 + r() * 40, sy: 1.6 + r() * 1.2, tilt: 0.1 };
    }, shadows));
  } else if (m.biome === "ice") {
    const ice = new MeshPhysicalMaterial({ color: 0xa8e4ff, roughness: 0.08, metalness: 0, transmission: 0.35, thickness: 4, clearcoat: 1, envMapIntensity: 1.4, emissive: new Color(0x0a2a3a) });
    const spire = new ConeGeometry(0.35, 1, 5);
    spire.translate(0, 0.5, 0);
    // Ice spires in clusters, on the gentler slopes.
    group.add(scatter(spire, ice, Math.round(700 * many), () => {
      const { x, z } = anywhere();
      const y = groundHeight(m.biome, x, z), up = groundNormal(m.biome, x, z)[1];
      if (up < 0.75 || y > 900) return null;
      return { x, y: y - 1, z, s: 6 + r() * 18, sy: 1.5 + r() * 2.5, tilt: 0.5 };
    }, shadows));
    const snowy = new MeshStandardMaterial({ color: 0xe8f2f8, roughness: 0.8, map: rock });
    group.add(scatter(rocks[1]!, snowy, Math.round(700 * many), () => {
      const { x, z } = anywhere();
      const y = groundHeight(m.biome, x, z);
      return { x, y: y - 1, z, s: 2 + Math.pow(r(), 2) * 12 };
    }, shadows));
  } else if (m.biome === "lava") {
    const obsidian = new MeshStandardMaterial({ color: 0x18141a, roughness: 0.25, metalness: 0.2, envMapIntensity: 1.2 });
    const spike = new ConeGeometry(0.3, 1, 5);
    spike.translate(0, 0.5, 0);
    group.add(scatter(spike, obsidian, Math.round(800 * many), () => {
      const { x, z } = anywhere();
      const y = groundHeight(m.biome, x, z);
      if (y < LAVA_LEVEL + 4) return null;
      return { x, y: y - 1, z, s: 5 + r() * 14, sy: 1.5 + r() * 3, tilt: 0.7 };
    }, shadows));
    const crust = new MeshStandardMaterial({ color: 0x2a2220, roughness: 0.9, map: rock });
    group.add(scatter(rocks[2]!, crust, Math.round(600 * many), () => {
      const { x, z } = anywhere();
      const y = groundHeight(m.biome, x, z);
      if (y < LAVA_LEVEL + 2) return null;
      return { x, y: y - 1, z, s: 2 + Math.pow(r(), 2) * 10 };
    }, shadows));
    // Vents: glowing cracks that smoke.
    const glow = new MeshBasicMaterial({ color: new Color(0xff6a1a).multiplyScalar(3), toneMapped: false });
    const vent = new CylinderGeometry(1, 1.4, 0.6, 9);
    group.add(scatter(vent, glow, 40, () => {
      const { x, z } = anywhere();
      const y = groundHeight(m.biome, x, z);
      if (y < LAVA_LEVEL + 10 || y > 300) return null;
      vents.push({ x, y, z });
      return { x, y: y - 0.1, z, s: 3 + r() * 4, sy: 0.4, tilt: 0.1 };
    }, false));
  }

  // A deck of cloud (or ash) drifting over the place.
  if (clouds && m.biome !== "space" && m.biome !== "desert") {
    const deck = (y: number, colour: number, opacity: number) => {
      const tex = clouds.clone();
      tex.wrapS = tex.wrapT = RepeatWrapping;
      tex.repeat.set(5, 5);
      tex.needsUpdate = true;
      const mat = new MeshBasicMaterial({ color: colour, alphaMap: tex, transparent: true, opacity, depthWrite: false, side: DoubleSide, fog: true });
      const mesh = new Mesh(new PlaneGeometry(size * 2.2, size * 2.2), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      mesh.renderOrder = 1;
      group.add(mesh);
      decks.push(mesh);
    };
    if (m.biome === "ice") deck(640, 0xf4fbff, 0.6);
    else deck(620, 0x2a1410, 0.7);
  }

  return {
    group,
    vents,
    tick(time) {
      decks.forEach((d, i) => {
        const map = (d.material as MeshBasicMaterial).alphaMap;
        if (map) map.offset.set(time * 0.004 * (i + 1), time * 0.0025);
      });
    },
  };
}
