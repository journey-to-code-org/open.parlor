// Iceberg Ahead! in three dimensions: the table seen from the player's end, tipped up as a real one
// is, built from the engine's own layout (PINBALL_TABLE) so every rail is where the ball meets it.
// A night sea for a playfield with the Titanic steaming across it, polished wooden side rails,
// chrome guides, white rubber, clear plastic ramps on their wireforms, ice floes for pop bumpers,
// lamp inserts that light, and a mirror-steel ball. Loaded on demand by paint.ts (three.js is big),
// which draws the flat table until it's ready and, from then on, only what's written over it.
//
// Scene units are field units / 1000: x to the right, y up off the playfield, z down the table
// toward the flippers (the field's y).
import { PINBALL_FIELD, PINBALL_TABLE, type ArcadeThing, type ArcadeView, type PinballRamp } from "@journey-to-code/games";
import type { PinballTheme } from "./theme";
import {
  ACESFilmicToneMapping,
  BufferAttribute,
  BufferGeometry,
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  OctahedronGeometry,
  TorusGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";

const K = 1 / 1000;
const FW = PINBALL_FIELD.width;
const FH = PINBALL_FIELD.height;
const SEATS = [0x4aa8ff, 0xff5a6e, 0x3ce07a, 0xffc94a];
/** How much higher a ramp is drawn than the engine has it: a touch lower, so it doesn't loom. */
const RAMP_LIFT = 0.75;

export interface PinballWorld {
  resize(w: number, h: number, dpr: number): void;
  render(view: ArcadeView, frame: number): void;
  /** Where a spot of the table (and a height over it) is on the canvas, in CSS pixels. */
  project(x: number, y: number, lift?: number): [number, number];
  /** Something lit for a moment: a bumper, a slingshot. */
  flash(kind: "bumper" | "sling", x: number, y: number): void;
  spin(turns: number): void;
  dispose(): void;
}

/** The playfield's art, drawn once: the theme's sky and its centrepiece across it, the inserts' wells. */
function playfieldArt(theme: PinballTheme): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 2000;
  const g = c.getContext("2d")!;
  const s = c.width / FW;
  const X = (x: number) => x * s;
  // The theme's sky, from the far end down to the flippers.
  const sea = g.createLinearGradient(0, 0, 0, c.height);
  sea.addColorStop(0, theme.colours.sky);
  sea.addColorStop(1, theme.colours.sea);
  g.fillStyle = sea;
  g.fillRect(0, 0, c.width, c.height);
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (theme.art !== "titanic") centrepiece(g, X, theme, rand);
  // The swell, for the sea.
  for (let i = 0; i < (theme.art === "titanic" ? 900 : 0); i++) {
    const x = rand() * c.width;
    const y = 300 + rand() * (c.height - 300);
    g.strokeStyle = `rgba(150, 200, 255, ${0.04 + rand() * 0.12})`;
    g.lineWidth = 1 + rand() * 2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 14, y - 5, x + 28 + rand() * 30, y);
    g.stroke();
  }
  // Stars up top, and the moon.
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(255, 255, 255, ${0.3 + rand() * 0.7})`;
    g.fillRect(rand() * c.width, rand() * 380, 2, 2);
  }
  g.fillStyle = "#fff4cc";
  g.shadowColor = "#fff4cc";
  g.shadowBlur = 40;
  g.beginPath();
  g.arc(X(4400), X(1550), X(230), 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  if (theme.art === "titanic") {
  // The Titanic, steaming across the middle of the table: black hull, white superstructure, four
  // buff funnels with black tops, portholes lit, and the bow toward the iceberg on the right.
  // (Drawn tall: the table is seen at a slant, which squashes what's painted on it.)
  g.save();
  g.translate(0, X(6650));
  g.scale(1, 1.5);
  g.translate(0, -X(6650));
  const shipY = X(6650);
  const left = X(900);
  const right = X(4400);
  g.fillStyle = "#06070c";
  g.beginPath();
  g.moveTo(left, shipY - X(120));
  g.lineTo(right + X(140), shipY - X(170));
  g.lineTo(right - X(40), shipY + X(140));
  g.lineTo(left + X(60), shipY + X(140));
  g.closePath();
  g.fill();
  g.fillStyle = "#b5241f";
  g.fillRect(left + X(70), shipY + X(95), right - left - X(110), X(45));
  g.fillStyle = "#eef0f2";
  g.fillRect(left + X(300), shipY - X(300), right - left - X(620), X(180));
  g.fillStyle = "#d9dde2";
  g.fillRect(left + X(480), shipY - X(400), right - left - X(980), X(100));
  for (let i = 0; i < 4; i++) {
    const fx = left + X(640 + i * 620);
    g.fillStyle = "#d8a040";
    g.beginPath();
    g.moveTo(fx, shipY - X(400));
    g.lineTo(fx + X(190), shipY - X(400));
    g.lineTo(fx + X(240), shipY - X(820));
    g.lineTo(fx + X(50), shipY - X(820));
    g.closePath();
    g.fill();
    g.fillStyle = "#111";
    g.fillRect(fx + X(50), shipY - X(820), X(190), X(90));
  }
  g.fillStyle = "#ffd98a";
  g.shadowColor = "#ffd98a";
  g.shadowBlur = 8;
  for (let i = 0; i < 30; i++) g.fillRect(left + X(180 + i * 108), shipY - X(30), X(34), X(34));
  g.shadowBlur = 0;
  // Name on the bow.
  g.fillStyle = "#e8d28a";
  g.font = `700 ${X(110)}px Georgia, serif`;
  g.textAlign = "center";
  g.fillText("TITANIC", (left + right) / 2, shipY + X(80));
  g.restore();
  // The iceberg, waiting off the bow.
  g.fillStyle = "rgba(210, 240, 255, 0.92)";
  g.beginPath();
  g.moveTo(X(4300), X(7200));
  g.lineTo(X(4480), X(6650));
  g.lineTo(X(4580), X(6820));
  g.lineTo(X(4720), X(6500));
  g.lineTo(X(4760), X(7200));
  g.closePath();
  g.fill();
  // Words of the table.
  }
  // The logo, big and gold over the flippers (drawn tall, as the ship is, for the slant).
  g.save();
  g.translate(X(2750), X(7650));
  g.scale(1, 1.6);
  g.textAlign = "center";
  g.fillStyle = theme.colours.logo;
  g.shadowColor = theme.colours.display;
  g.shadowBlur = 18;
  const font = theme.art === "neon" || theme.art === "space" ? "'Trebuchet MS', sans-serif" : "Georgia, serif";
  g.font = `900 ${X(250)}px ${font}`;
  g.fillText(theme.title, 0, 0, X(3600));
  g.font = `900 ${X(190)}px ${font}`;
  g.fillText(theme.subtitle, 0, X(170), X(3200));
  g.restore();
  g.shadowBlur = 0;
  g.textAlign = "center";
  g.font = `700 ${X(70)}px sans-serif`;
  g.fillStyle = "rgba(190, 230, 255, 0.8)";
  g.fillText(`SPELL ${theme.targets} · HIT THE BREACH · ${theme.multiball.toUpperCase()}`, X(2750), X(8320), X(4200));
  // The plunger lane's floor.
  g.fillStyle = "#03060d";
  g.fillRect(X(5300), X(2400), X(500), X(7400));
  // The wells the inserts sit in: arrows to each ramp, the orbits and the breach.
  const arrow = (x: number, y: number, ang: number, colour: string) => {
    g.save();
    g.translate(X(x), X(y));
    g.rotate(ang);
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, -X(150));
    g.lineTo(X(95), X(70));
    g.lineTo(0, X(20));
    g.lineTo(-X(95), X(70));
    g.closePath();
    g.fill();
    g.restore();
  };
  for (const ramp of PINBALL_TABLE.ramps) arrow((ramp.mouth.x1 + ramp.mouth.x2) / 2, ramp.mouth.y2 + 450, 0, ramp.side === "left" ? "rgba(79,195,255,0.35)" : "rgba(255,110,90,0.35)");
  arrow(450, 4300, -0.05, "rgba(60,224,122,0.3)");
  arrow(5050, 4300, 0.05, "rgba(255,201,74,0.3)");
  // A ring of coloured lamps round the breach, as a real table's inserts.
  const ringColours = ["#ff5a6e", "#ffc94a", "#3ce07a", "#4fc3ff", "#b388ff"];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2;
    g.fillStyle = ringColours[i % ringColours.length]!;
    g.globalAlpha = 0.45;
    g.beginPath();
    g.arc(X(2750 + Math.cos(a) * 520), X(5300 + Math.sin(a) * 520), X(55), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  return c;
}

/** The middle of the playfield for a theme that isn't the Titanic's: its sky's furniture and its "ship". */
function centrepiece(g: CanvasRenderingContext2D, X: (x: number) => number, theme: PinballTheme, rand: () => number) {
  const stars = (n: number, top: number) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(255, 255, 255, ${0.25 + rand() * 0.75})`;
      const size = rand() < 0.1 ? 3 : 2;
      g.fillRect(rand() * g.canvas.width, rand() * top, size, size);
    }
  };
  if (theme.art === "wizard") {
    stars(400, g.canvas.height * 0.8);
    // A crescent moon, a rune circle and the tower against it.
    g.fillStyle = "#fff0c0";
    g.beginPath();
    g.arc(X(1300), X(1700), X(260), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = theme.colours.sky;
    g.beginPath();
    g.arc(X(1420), X(1620), X(230), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(220, 180, 255, 0.45)";
    g.lineWidth = X(16);
    for (const r of [900, 780]) {
      g.beginPath();
      g.arc(X(2750), X(6500), X(r), 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      g.beginPath();
      g.moveTo(X(2750 + Math.cos(a) * 780), X(6500 + Math.sin(a) * 780));
      g.lineTo(X(2750 + Math.cos(a + 2.1) * 780), X(6500 + Math.sin(a + 2.1) * 780));
      g.stroke();
    }
    g.fillStyle = "#120826";
    g.fillRect(X(2450), X(5900), X(600), X(1100));
    g.beginPath();
    g.moveTo(X(2350), X(5900));
    g.lineTo(X(2750), X(5200));
    g.lineTo(X(3150), X(5900));
    g.fill();
    g.fillStyle = "#ffd84a";
    for (const [x, y] of [[2650, 6150], [2850, 6150], [2750, 6500]]) g.fillRect(X(x!), X(y!), X(70), X(110));
  } else if (theme.art === "space") {
    stars(900, g.canvas.height);
    // A ringed planet up top, and the mothership across the middle.
    const planet = g.createRadialGradient(X(4300), X(1500), X(40), X(4300), X(1600), X(420));
    planet.addColorStop(0, "#ffd9a0");
    planet.addColorStop(1, "#a0502a");
    g.fillStyle = planet;
    g.beginPath();
    g.arc(X(4300), X(1600), X(380), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(255, 220, 170, 0.7)";
    g.lineWidth = X(30);
    g.beginPath();
    g.ellipse(X(4300), X(1600), X(650), X(150), -0.3, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "#c9d2e3";
    g.beginPath();
    g.ellipse(X(2750), X(6600), X(1800), X(380), 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#7d8aa6";
    g.beginPath();
    g.ellipse(X(2750), X(6450), X(800), X(260), 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#4fe0ff";
    for (let i = 0; i < 14; i++) g.fillRect(X(1200 + i * 230), X(6700), X(60), X(40));
  } else if (theme.art === "neon") {
    // A synthwave sun, striped, and a grid running to the horizon.
    const sun = g.createLinearGradient(0, X(1200), 0, X(3400));
    sun.addColorStop(0, "#ffe14f");
    sun.addColorStop(1, "#ff2f8f");
    g.fillStyle = sun;
    g.beginPath();
    g.arc(X(2750), X(2600), X(1200), Math.PI, 0);
    g.fill();
    g.fillStyle = theme.colours.sky;
    for (let i = 0; i < 6; i++) g.fillRect(X(1500), X(1900 + i * 130), X(2500), X(18 + i * 8));
    g.strokeStyle = "rgba(41, 243, 255, 0.55)";
    g.lineWidth = X(10);
    for (let i = 0; i <= 12; i++) {
      g.beginPath();
      g.moveTo(X(2750), X(2600));
      g.lineTo(X(-2000 + i * 800), X(10000));
      g.stroke();
    }
    for (let k = 0; k < 14; k++) {
      const y = 2600 + (k * k * 42);
      g.beginPath();
      g.moveTo(0, X(y));
      g.lineTo(g.canvas.width, X(y));
      g.stroke();
    }
  }
}

/** A word on a little canvas, for a target's face or a lane's insert. */
function label(text: string, colour: string, back: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = back;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = colour;
  g.font = "900 96px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 64, 70);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/**
 * What the steel and the chrome reflect: an arcade at night, as a few panels of light round a dark
 * room (a bright strip overhead, warm signs to the sides, the cool glow of the backbox ahead).
 */
function reflections(): Scene {
  const room = new Scene();
  room.background = new Color(0x050508);
  const panel = (w: number, h: number, colour: number, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: colour, side: DoubleSide }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    room.add(m);
  };
  panel(8, 2.5, 0xffffff, 0, 6, 0, 0, Math.PI / 2);
  panel(3, 2, 0xffb070, -6, 2, 0, Math.PI / 2);
  panel(3, 2, 0x70b8ff, 6, 2, 1, -Math.PI / 2);
  panel(5, 2.5, 0x9fd0ff, 0, 2.5, -7);
  panel(4, 1, 0xff6fd8, 0, 1, 7, Math.PI);
  return room;
}

export function createPinballWorld(canvas: HTMLCanvasElement, theme: PinballTheme): PinballWorld {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene();
  scene.background = new Color(0x02040a);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(reflections(), 0.04).texture;
  scene.environmentIntensity = 1.6;
  const camera = new PerspectiveCamera(38, 0.6, 0.1, 100);
  const table = new Group();
  scene.add(table);

  // Light: a cool sky from above, a warm key from the player's left, and the room's reflections.
  scene.add(new HemisphereLight(0xb8ccff, 0x202430, 1.0));
  scene.add(new AmbientLight(0x505870, 0.5));
  const key = new DirectionalLight(0xfff2dd, 1.8);
  key.position.set(1, 9, 13);
  scene.add(key);

  // The playfield.
  const artTex = new CanvasTexture(playfieldArt(theme));
  artTex.colorSpace = SRGBColorSpace;
  artTex.anisotropy = 8;
  const field = new Mesh(new PlaneGeometry(FW * K, FH * K), new MeshStandardMaterial({ map: artTex, roughness: 0.35, metalness: 0.0 }));
  field.rotation.x = -Math.PI / 2;
  field.position.set((FW * K) / 2, 0, (FH * K) / 2);
  table.add(field);
  // A clear coat over it all: the glass-smooth shine of a playfield, catching the room's light.
  const coat = new Mesh(new PlaneGeometry(FW * K, FH * K), new MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.05, metalness: 0, clearcoat: 1 }));
  coat.rotation.x = -Math.PI / 2;
  coat.position.set((FW * K) / 2, 0.002, (FH * K) / 2);
  table.add(coat);

  // The cabinet's wooden sides and its lockdown bar at the bottom.
  const wood = new MeshStandardMaterial({ color: new Color(theme.colours.cabinet), roughness: 0.55, metalness: 0.05 });
  for (const [x, w] of [[-0.18, 0.36], [FW * K + 0.18, 0.36]] as const) {
    const side = new Mesh(new BoxGeometry(w, 0.55, FH * K + 0.6), wood);
    side.position.set(x, 0.15, (FH * K) / 2);
    table.add(side);
  }
  const top = new Mesh(new BoxGeometry(FW * K + 0.72, 0.55, 0.36), wood);
  top.position.set((FW * K) / 2, 0.15, -0.18);
  table.add(top);
  const chrome = new MeshStandardMaterial({ color: 0xf0f4fa, metalness: 0.85, roughness: 0.28 });
  const bar = new Mesh(new BoxGeometry(FW * K + 0.72, 0.18, 0.3), chrome);
  bar.position.set((FW * K) / 2, 0.38, FH * K + 0.15);
  table.add(bar);

  // The walls: chrome guides, white rubber, orange plastic slingshots, a blue gate.
  const rubber = new MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.7 });
  const slingColour = new Color(theme.colours.slings);
  const slingTop = new MeshPhysicalMaterial({ color: slingColour, emissive: slingColour.clone().multiplyScalar(0.25), transparent: true, opacity: 0.85, roughness: 0.25, clearcoat: 1 });
  const gate = new MeshStandardMaterial({ color: 0x7fd8ff, emissive: 0x0d3a55, metalness: 0.4, roughness: 0.3 });
  for (const w of PINBALL_TABLE.walls) {
    const dx = (w.b[0] - w.a[0]) * K;
    const dz = (w.b[1] - w.a[1]) * K;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) continue;
    const thick = w.rubber || w.kick ? 0.075 : 0.045;
    const height = w.oneWay ? 0.08 : w.rubber || w.kick ? 0.12 : 0.22;
    const mesh = new Mesh(new BoxGeometry(len, height, thick), w.oneWay ? gate : w.kick || w.rubber ? rubber : chrome);
    mesh.position.set((w.a[0] + w.b[0]) * K * 0.5, height / 2, (w.a[1] + w.b[1]) * K * 0.5);
    mesh.rotation.y = -Math.atan2(dz, dx);
    table.add(mesh);
    // The rubber's posts at each end.
    if (w.rubber || w.kick) {
      for (const [px, pz] of [w.a, w.b]) {
        const post = new Mesh(new CylinderGeometry(0.06, 0.06, 0.2, 12), chrome);
        post.position.set(px * K, 0.1, pz * K);
        table.add(post);
      }
    }
  }
  // The slingshots' plastics: triangles over each, lit when they kick.
  const slings: { mesh: Mesh; side: "left" | "right"; glow: number }[] = [];
  for (const [side, pts] of [
    ["left", [[1550, 7100], [1550, 7850], [1900, 8250]]],
    ["right", [[3950, 7100], [3950, 7850], [3600, 8250]]],
  ] as const) {
    const shape = new Shape();
    shape.moveTo(pts[0][0] * K, pts[0][1] * K);
    for (const p of pts.slice(1)) shape.lineTo(p[0] * K, p[1] * K);
    shape.closePath();
    const geo = new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
    const mat = slingTop.clone();
    const mesh = new Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = 0.14;
    table.add(mesh);
    slings.push({ mesh, side, glow: 0 });
  }

  // Pop bumpers as floes of ice: a chrome skirt, a translucent ice cap that flares when it fires.
  const bumpers: { cap: Mesh; light: PointLight; x: number; y: number; glow: number }[] = [];
  for (const b of PINBALL_TABLE.bumpers) {
    const base = new Mesh(new CylinderGeometry(b.r * K, b.r * K * 1.05, 0.06, 32), chrome);
    base.position.set(b.x * K, 0.03, b.y * K);
    table.add(base);
    const body = new Mesh(new CylinderGeometry(b.r * K * 0.82, b.r * K * 0.82, 0.18, 24), new MeshStandardMaterial({ color: 0x0f2a55, roughness: 0.4 }));
    body.position.set(b.x * K, 0.12, b.y * K);
    table.add(body);
    // Each theme's own: ice floes, crystals, moons, neon rings.
    const capColour = new Color(theme.colours.bumpers);
    const capGeo = theme.art === "wizard" ? new OctahedronGeometry(b.r * K * 0.8, 0) : theme.art === "space" ? new SphereGeometry(b.r * K * 0.75, 24, 16) : theme.art === "neon" ? new TorusGeometry(b.r * K * 0.62, b.r * K * 0.16, 12, 32) : new IcosahedronGeometry(b.r * K * 0.85, 0);
    const cap = new Mesh(capGeo, new MeshPhysicalMaterial({ color: capColour, emissive: capColour.clone().multiplyScalar(0.35), emissiveIntensity: 0.6, roughness: 0.1, transmission: theme.art === "neon" ? 0 : 0.4, thickness: 0.2, transparent: true, opacity: 0.92 }));
    if (theme.art === "neon") cap.rotation.x = Math.PI / 2;
    else cap.scale.y = theme.art === "space" ? 0.8 : 0.5;
    cap.position.set(b.x * K, 0.28, b.y * K);
    table.add(cap);
    const light = new PointLight(capColour, 0.4, 1.4);
    light.position.set(b.x * K, 0.5, b.y * K);
    table.add(light);
    bumpers.push({ cap, light, x: b.x, y: b.y, glow: 0 });
  }

  // The drop targets: ICEBERG on gold plates; down, they sink into the playfield.
  const plateColour = new Color(theme.colours.targets);
  const targets = PINBALL_TABLE.targets.map((t, i) => {
    const letter = theme.targets[i] ?? t.letter;
    const len = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]) * K - 0.04;
    // Its letter on the faces toward the middle of the table (and the back, for the look of it).
    const face = new MeshStandardMaterial({ map: label(letter, "#1a1200", theme.colours.targets), emissive: plateColour.clone().multiplyScalar(0.15), roughness: 0.35 });
    const plain = new MeshStandardMaterial({ color: plateColour, emissive: plateColour.clone().multiplyScalar(0.2), roughness: 0.35, metalness: 0.2 });
    const mesh = new Mesh(new BoxGeometry(0.06, 0.26, len), [face, face, plain, plain, plain, plain]);
    const x = (t.a[0] + t.b[0]) / 2 + (t.a[0] < FW / 2 ? 30 : -30);
    mesh.position.set(x * K, 0.13, ((t.a[1] + t.b[1]) / 2) * K);
    table.add(mesh);
    // Its insert in front: the letter, lit once it's down.
    const insert = new Mesh(new CircleGeometry(0.13, 24), new MeshBasicMaterial({ map: label(letter, "#ffffff", "#1d2a44"), transparent: true }));
    insert.rotation.x = -Math.PI / 2;
    insert.position.set((x + (t.a[0] < FW / 2 ? 300 : -300)) * K, 0.004, mesh.position.z);
    table.add(insert);
    return { mesh, insert, down: 0 };
  });

  // Lamp inserts: the S-O-S lanes, the breach, the ramps' arrows, the orbits.
  const lamp = (x: number, y: number, r: number, colour: number) => {
    const m = new Mesh(new CircleGeometry(r * K, 28), new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.25 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x * K, 0.005, y * K);
    table.add(m);
    const halo = new Mesh(new CircleGeometry(r * K * 2.4, 28), new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(x * K, 0.006, y * K);
    table.add(halo);
    return { m, halo, colour };
  };
  const lanes = PINBALL_TABLE.lanes.map((l, i) => {
    const lit = lamp(l.x, l.y, 120, 0x3ce07a);
    const word = new Mesh(new CircleGeometry(0.09, 20), new MeshBasicMaterial({ map: label("SOS"[i]!, "#ffffff", "#0b1d3e"), transparent: true }));
    word.rotation.x = -Math.PI / 2;
    word.position.set(l.x * K, 0.007, (l.y + 330) * K);
    table.add(word);
    return lit;
  });
  const rampLamps = PINBALL_TABLE.ramps.map((ramp) => lamp((ramp.mouth.x1 + ramp.mouth.x2) / 2, ramp.mouth.y2 + 420, 130, 0xffc94a));
  const waterLamps = Array.from({ length: 10 }, (_, i) => lamp(2150 + i * 133, 6080, 45, 0x4fc3ff));
  // The bonus multiplier's lamps, 2× to 5×, in a row over the flippers.
  const bonusLamps = [2, 3, 4, 5].map((n, i) => {
    const l = lamp(2150 + i * 400, 8600, 95, 0xff9a1f);
    const word = new Mesh(new CircleGeometry(0.085, 20), new MeshBasicMaterial({ map: label(`${n}×`, "#ffffff", "#2a1600"), transparent: true }));
    word.rotation.x = -Math.PI / 2;
    word.position.set((2150 + i * 400) * K, 0.008, 8600 * K);
    table.add(word);
    return l;
  });

  // The breach: a dark hole in the ship's hull, ringed in brass, glowing when lit.
  const b = PINBALL_TABLE.breach;
  const hole = new Mesh(new CircleGeometry(b.r * K, 32), new MeshBasicMaterial({ color: 0x000000 }));
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(b.x * K, 0.003, b.y * K);
  table.add(hole);
  const brass = new Mesh(new CylinderGeometry(b.r * K * 1.12, b.r * K * 1.12, 0.03, 32, 1, true), new MeshStandardMaterial({ color: 0xc99a3c, metalness: 1, roughness: 0.25, side: DoubleSide }));
  brass.position.set(b.x * K, 0.015, b.y * K);
  table.add(brass);
  const breachLamp = lamp(b.x, b.y, b.r * 1.3, 0xff5a3c);

  // The ramps: narrow plastic channels on chrome wireforms, rising over the table; the left one
  // tinted ice blue, the right one red, so a player can tell which is which from the flippers.
  const rampCurve = (ramp: PinballRamp) => new CatmullRomCurve3(ramp.path.map(([x, y, z]) => new Vector3(x * K, Math.max(0.0, z * K * RAMP_LIFT) + 0.02, y * K)), false, "centripetal");
  const wire = new MeshStandardMaterial({ color: 0xe8eef5, metalness: 1, roughness: 0.2 });
  for (const ramp of PINBALL_TABLE.ramps) {
    const curve = rampCurve(ramp);
    const tint = new Color(ramp.side === "left" ? theme.colours.leftRamp : theme.colours.rightRamp);
    const plastic = new MeshPhysicalMaterial({ color: tint, transparent: true, opacity: 0.3, roughness: 0.08, metalness: 0, clearcoat: 1, side: DoubleSide, depthWrite: false, emissive: tint, emissiveIntensity: 0.12 });
    const steps = 140;
    const pts = curve.getPoints(steps);
    const half = 0.17;
    const floor: number[] = [];
    const walls: number[] = [];
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k]!;
      const b2 = pts[k + 1]!;
      const along = new Vector3().subVectors(b2, a).setY(0).normalize();
      const ax = new Vector3(-along.z, 0, along.x).multiplyScalar(half);
      const quad = (p: Vector3, q: Vector3, dp: Vector3, dq: Vector3, out: number[]) => {
        out.push(p.x, p.y, p.z, q.x, q.y, q.z, dq.x, dq.y, dq.z, p.x, p.y, p.z, dq.x, dq.y, dq.z, dp.x, dp.y, dp.z);
      };
      const la = a.clone().add(ax);
      const ra = a.clone().sub(ax);
      const lb = b2.clone().add(ax);
      const rb = b2.clone().sub(ax);
      quad(la, ra, lb, rb, floor);
      for (const [p, q] of [[la, lb], [ra, rb]] as const) quad(p, q, p.clone().setY(p.y + 0.07), q.clone().setY(q.y + 0.07), walls);
    }
    const geo = (arr: number[]) => {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(arr), 3));
      g.computeVertexNormals();
      return g;
    };
    table.add(new Mesh(geo(floor), plastic));
    table.add(new Mesh(geo(walls), plastic));
    // The wireform rails along its top edges.
    for (const side of [-1, 1]) {
      const rail = pts.map((p, k) => {
        const next = pts[Math.min(pts.length - 1, k + 1)]!;
        const prev = pts[Math.max(0, k - 1)]!;
        const along = new Vector3().subVectors(next, prev).setY(0).normalize();
        return p.clone().add(new Vector3(-along.z, 0, along.x).multiplyScalar(half * side)).setY(p.y + 0.08);
      });
      table.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(rail), 160, 0.01, 6, false), wire));
    }
    // Posts holding it up, every so often.
    for (const p of curve.getPoints(12).slice(1, -1)) {
      if (p.y < 0.1) continue;
      const post = new Mesh(new CylinderGeometry(0.014, 0.014, p.y, 6), wire);
      post.position.set(p.x, p.y / 2, p.z);
      table.add(post);
    }
  }

  // The spinner: a thin plate on a wire across the left orbit, turning when it's spun.
  const sp = PINBALL_TABLE.spinner;
  const spinner = new Group();
  const plate = new Mesh(new BoxGeometry(0.42, 0.16, 0.012), new MeshStandardMaterial({ color: 0xdfe6ee, metalness: 1, roughness: 0.25 }));
  plate.position.y = -0.08;
  spinner.add(plate);
  spinner.position.set(sp.x * K, 0.24, sp.y * K);
  table.add(spinner);
  const spinFrame = new Mesh(new BoxGeometry(0.5, 0.02, 0.02), wire);
  spinFrame.position.set(sp.x * K, 0.25, sp.y * K);
  table.add(spinFrame);
  let spinSpeed = 0;

  // The flippers: tapered bats, white rubber round a coloured top.
  const flippers = PINBALL_TABLE.flippers.map((f) => {
    const shape = new Shape();
    const L = f.length * K;
    const r0 = f.pivotR * K;
    const r1 = f.tipR * K;
    shape.absarc(0, 0, r0, Math.PI / 2, -Math.PI / 2, false);
    shape.lineTo(L, -r1);
    shape.absarc(L, 0, r1, -Math.PI / 2, Math.PI / 2, false);
    shape.lineTo(0, r0);
    const geo = new ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
    geo.rotateX(Math.PI / 2);
    const top = new MeshStandardMaterial({ color: SEATS[0], roughness: 0.35, metalness: 0.1 });
    const mesh = new Mesh(geo, [top, rubber]);
    mesh.position.set(f.x * K, 0.13, f.y * K);
    table.add(mesh);
    const pin = new Mesh(new CylinderGeometry(0.03, 0.03, 0.16, 10), chrome);
    pin.position.set(f.x * K, 0.13, f.y * K);
    table.add(pin);
    return { mesh, top };
  });

  // The plunger: a chrome rod and knob, drawn back as it's pulled.
  const plunger = new Mesh(new CylinderGeometry(0.06, 0.06, 0.5, 12), chrome);
  plunger.rotation.x = Math.PI / 2;
  table.add(plunger);

  // Balls: steel, with a soft shadow under each.
  // Steel: a mirror, with a little light of its own so it never goes dark against the sea.
  const steel = new MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08, emissive: 0x334055, emissiveIntensity: 0.6 });
  const ballGeo = new SphereGeometry(0.15, 32, 20);
  const shadowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, "rgba(0,0,0,0.75)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new CanvasTexture(c);
  })();
  const shadowMat = new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const balls = new Map<number, { ball: Mesh; shadow: Mesh; light: PointLight }>();

  let width = 1;
  let height = 1;
  const placeCamera = () => {
    // From the player's end, looking up the table: steeper on a tall screen (a phone held upright,
    // where the table has to fill the height), lower on a wide one. Then as close as it can be with
    // all of the table in, cabinet sides and all, under the score display.
    const aspect = width / height;
    camera.aspect = aspect;
    camera.fov = 40;
    const pitch = ((aspect < 0.7 ? 64 : aspect < 1.1 ? 56 : 48) * Math.PI) / 180;
    const centre = new Vector3((FW * K) / 2, 0, FH * K * 0.52);
    const top = 1 - (2 * Math.min(96, Math.max(64, height / 9))) / height;
    const corners = [
      [-0.4, 0.3, -0.4],
      [FW * K + 0.4, 0.3, -0.4],
      [-0.4, 0.4, FH * K + 0.35],
      [FW * K + 0.4, 0.4, FH * K + 0.35],
    ];
    const place = (d: number) => {
      camera.position.set(centre.x, Math.sin(pitch) * d, centre.z + Math.cos(pitch) * d);
      camera.lookAt(centre);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };
    let d = 6;
    for (; d < 40; d += 0.1) {
      place(d);
      const box = corners.map(([x, y, z]) => tmp.set(x!, y!, z!).project(camera).clone());
      if (box.every((p) => Math.abs(p.x) <= 0.98 && p.y <= top - 0.01 && p.y >= -0.99)) break;
    }
    // Centre it in the room under the display: shift the view so the table's top and bottom sit evenly.
    const ys = corners.map(([x, y, z]) => tmp.set(x!, y!, z!).project(camera).y);
    const spare = (top - Math.max(...ys) - (Math.min(...ys) + 1)) / 2;
    camera.setViewOffset(width, height, 0, (spare * height) / 2, width, height);
    camera.updateProjectionMatrix();
  };

  const tmp = new Vector3();
  return {
    resize(w, h, dpr) {
      width = w;
      height = h;
      renderer.setPixelRatio(Math.min(2, dpr));
      renderer.setSize(w, h, false);
      placeCamera();
    },
    project(x, y, lift = 0) {
      tmp.set(x * K, lift * K, y * K).project(camera);
      return [((tmp.x + 1) / 2) * width, ((1 - tmp.y) / 2) * height];
    },
    flash(kind, x, y) {
      if (kind === "bumper") {
        const hit = bumpers.find((b) => b.x === x && b.y === y);
        if (hit) hit.glow = 1;
      } else {
        const hit = slings.find((s) => (s.side === "left") === x < FW / 2);
        if (hit) hit.glow = 1;
      }
    },
    spin(turns) {
      spinSpeed = Math.min(0.9, spinSpeed + turns * 0.06);
    },
    render(view, frame) {
      const things = view.things;
      const up = view.pilots.find((p) => p.playing)?.seat ?? 0;
      for (const f of flippers) f.top.color.setHex(SEATS[up % SEATS.length]!);
      // Flippers to their angles (the engine's: hundredths of a degree, y down the table).
      let fi = 0;
      for (const t of things) {
        if (t.kind !== "flipper") continue;
        const f = flippers[fi++];
        if (!f) continue;
        f.mesh.rotation.y = -((t.angle ?? 0) / 100) * (Math.PI / 180);
        (f.mesh.material as MeshStandardMaterial[])[0]!.opacity = t.ghost ? 0.4 : 1;
      }
      // Targets up or down.
      let ti = 0;
      for (const t of things) {
        if (t.kind !== "target") continue;
        const tg = targets[ti++];
        if (!tg) continue;
        const want = t.mark === "down" ? 1 : 0;
        tg.down += (want - tg.down) * 0.35;
        tg.mesh.position.y = 0.13 - tg.down * 0.3;
        (tg.insert.material as MeshBasicMaterial).opacity = 0.35 + tg.down * 0.65;
      }
      const pulse = 0.5 + 0.5 * Math.sin(frame / 5);
      const setLamp = (l: { m: Mesh; halo: Mesh }, on: number) => {
        (l.m.material as MeshBasicMaterial).opacity = 0.22 + on * 0.78;
        (l.halo.material as MeshBasicMaterial).opacity = on * 0.35;
      };
      let li = 0;
      for (const t of things) {
        if (t.kind === "lane") {
          const l = lanes[li++];
          if (l) setLamp(l, t.mark === "lit" ? 1 : t.label === "skill" ? (Math.floor(frame / 6) % 2 ? 1 : 0) : 0);
        } else if (t.kind === "breach") {
          setLamp(breachLamp, t.mark === "lit" || t.mark === "super" ? pulse : 0.15);
          const water = (t.level ?? 0) / 10;
          waterLamps.forEach((w, i) => setLamp(w, i < water ? 1 : 0));
        } else if (t.kind === "ramp") {
          const r = rampLamps[t.label === "right" ? 1 : 0];
          if (r) setLamp(r, t.mark === "jackpot" ? pulse : t.mark === "combo" ? (Math.floor(frame / 4) % 2 ? 1 : 0.2) : 0.1);
        } else if (t.kind === "plunger") {
          const pull = (t.level ?? 0) / 100;
          plunger.position.set(t.x * K, 0.12, (t.y + 250 + pull * 300) * K);
        }
      }
      const bonusX = view.pilots.find((p) => p.playing)?.stats.find((s) => s.key === "bonusx")?.value ?? 1;
      bonusLamps.forEach((l, i) => setLamp(l, bonusX >= i + 2 ? 1 : 0));
      // Bumpers and slings flaring and fading.
      for (const bp of bumpers) {
        bp.glow *= 0.82;
        (bp.cap.material as MeshPhysicalMaterial).emissiveIntensity = 0.6 + bp.glow * 3;
        bp.light.intensity = 0.4 + bp.glow * 3;
      }
      for (const sl of slings) {
        sl.glow *= 0.8;
        (sl.mesh.material as MeshPhysicalMaterial).emissiveIntensity = 1 + sl.glow * 6;
      }
      spinner.rotation.x += spinSpeed;
      spinSpeed *= 0.97;
      // The balls: where they are, up a ramp's height when on one, gone into the breach when held.
      const seen = new Set<number>();
      for (const t of things) {
        if (t.kind !== "ball") continue;
        seen.add(t.id);
        let b = balls.get(t.id);
        if (!b) {
          const ball = new Mesh(ballGeo, steel);
          const shadow = new Mesh(new CircleGeometry(0.2, 20), shadowMat);
          shadow.rotation.x = -Math.PI / 2;
          const light = new PointLight(0xbfd8ff, 0.15, 0.8);
          table.add(ball, shadow, light);
          b = { ball, shadow, light };
          balls.set(t.id, b);
        }
        const lift = t.mark === "ramp" ? (t.level ?? 0) * K * RAMP_LIFT + 0.04 : 0;
        const sunk = t.mark === "held";
        b.ball.visible = !sunk;
        b.shadow.visible = !sunk;
        b.ball.position.set(t.x * K, 0.15 + lift, t.y * K);
        b.shadow.position.set(t.x * K + 0.05, 0.004, t.y * K + 0.06);
        b.shadow.scale.setScalar(1 + lift * 0.8);
        (b.shadow.material as MeshBasicMaterial).opacity = Math.max(0.2, 1 - lift);
        b.light.position.set(t.x * K, 0.4 + lift, t.y * K);
      }
      for (const [id, b] of balls) {
        if (seen.has(id)) continue;
        table.remove(b.ball, b.shadow, b.light);
        balls.delete(id);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      renderer.dispose();
      pmrem.dispose();
    },
  };
}

export type { ArcadeThing };
