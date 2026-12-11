// Iceberg Ahead!'s screen. The table is drawn in three dimensions (scene.ts, three.js, loaded on
// demand) on a canvas of its own under this one, and this one draws what's written over it: the
// score display across the top, the words for what just happened where it happened, the banner.
// Until the 3-D table has loaded, or where a device can't draw one (no WebGL), this canvas draws
// the table flat, from the engine's own layout (PINBALL_TABLE), as seen from above.
//
// What doesn't move on the flat table (the art, the walls and guides) is drawn once a size to a
// canvas of its own and laid down each frame.
import { PINBALL_FIELD, PINBALL_TABLE, type ArcadeEvent, type ArcadeThing, type ArcadeView } from "@journey-to-code/games";
import type { ArcadeScreen } from "../screen";
import { pinballBuzz, pinballSound } from "./sound";
import type { PinballWorld } from "./scene";
import { loadPinballTheme, pinballTheme, themedWords, type PinballTheme } from "./theme";

const FW = PINBALL_FIELD.width;
const FH = PINBALL_FIELD.height;
const FONT = "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";
const SEATS = ["#4aa8ff", "#ff5a6e", "#3ce07a", "#ffc94a"];

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  colour: string;
}
interface Word {
  x: number;
  y: number;
  text: string;
  life: number;
  colour: string;
  big?: boolean;
}

/** The 3-D table on the page now, to let go of when the next game's screen is made. */
let live: PinballWorld | null = null;

export function createPinballScreen(canvas: HTMLCanvasElement, gameSays: (text: string) => string, options: { solid?: boolean } = {}): ArcadeScreen {
  const ctx = canvas.getContext("2d")!;
  // The host's theme: its words for the game's, and its colours. Fetched first; the table waits for it.
  let theme: PinballTheme = pinballTheme();
  const says = (text: string) => themedWords(theme, gameSays(text));
  // The 3-D table: its canvas goes under this one, in the same place, once three.js has loaded.
  let world: PinballWorld | null = null;
  let glCanvas: HTMLCanvasElement | null = null;
  let cssW = 0;
  let cssH = 0;
  if (options.solid !== false && typeof document !== "undefined" && canvas.parentElement) {
    void Promise.all([import("./scene"), loadPinballTheme()])
      .then(([{ createPinballWorld }, chosen]) => {
        theme = chosen;
        table = null;
        if (!canvas.isConnected) return;
        // A new game here: the last one's 3-D table goes, and its WebGL with it.
        live?.dispose();
        for (const old of canvas.parentElement!.querySelectorAll(".arcade-pinball-gl")) old.remove();
        const gl = document.createElement("canvas");
        gl.className = "arcade-pinball-gl";
        gl.setAttribute("aria-hidden", "true");
        canvas.parentElement!.insertBefore(gl, canvas);
        try {
          world = createPinballWorld(gl, theme);
          live = world;
          glCanvas = gl;
          screen.resize();
        } catch {
          // No WebGL here: the flat table it is.
          gl.remove();
        }
      })
      .catch(() => {});
  }
  let dpr = 1;
  let scale = 1;
  let table: HTMLCanvasElement | null = null;
  const sparks: Spark[] = [];
  const words: Word[] = [];
  /** Bumpers and slingshots lit for a moment after they fire, by which. */
  const flashes = new Map<string, number>();
  let shake = 0;
  let flash = 0;
  const X = (x: number) => x * scale;
  const Y = (y: number) => y * scale;

  /** The playfield and everything fixed on it, drawn to a canvas of its own. */
  function drawTable() {
    const off = document.createElement("canvas");
    off.width = canvas.width;
    off.height = canvas.height;
    const g = off.getContext("2d")!;
    // The night sky: deep violet to midnight, with stars that are the same every time.
    const sky = g.createLinearGradient(0, 0, 0, off.height);
    sky.addColorStop(0, "#2a1458");
    sky.addColorStop(0.55, "#170b36");
    sky.addColorStop(1, "#0a0618");
    g.fillStyle = sky;
    g.fillRect(0, 0, off.width, off.height);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 160; i++) {
      const sx = 200 + rand() * 5100;
      const sy = 150 + rand() * 9000;
      g.globalAlpha = 0.25 + rand() * 0.6;
      g.fillStyle = rand() < 0.15 ? "#ffe9a8" : "#ffffff";
      g.beginPath();
      g.arc(X(sx), Y(sy), Math.max(0.6, (rand() * 14 + 6) * scale), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // A crescent moon, high on the left.
    g.fillStyle = "rgba(255, 236, 170, 0.85)";
    g.beginPath();
    g.arc(X(1150), Y(1800), 260 * scale, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#24114d";
    g.beginPath();
    g.arc(X(1260), Y(1720), 230 * scale, 0, Math.PI * 2);
    g.fill();
    // A rune circle round the cauldron, and round the bumpers.
    const runeRing = (x: number, y: number, r: number, colour: string) => {
      g.strokeStyle = colour;
      g.lineWidth = Math.max(1, 10 * scale);
      g.globalAlpha = 0.45;
      g.beginPath();
      g.arc(X(x), Y(y), r * scale, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([30 * scale, 24 * scale]);
      g.beginPath();
      g.arc(X(x), Y(y), (r - 70) * scale, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        g.beginPath();
        g.moveTo(X(x + Math.cos(a) * (r - 40)), Y(y + Math.sin(a) * (r - 40)));
        g.lineTo(X(x + Math.cos(a + Math.PI / 1.5) * (r - 40)), Y(y + Math.sin(a + Math.PI / 1.5) * (r - 40)));
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    runeRing(PINBALL_TABLE.breach.x, PINBALL_TABLE.breach.y, 620, "#4fc3ff");
    runeRing(2750, 2850, 1150, "#ff6fd8");
    // The inlane arrows and the words of the table.
    g.fillStyle = "rgba(255, 220, 120, 0.25)";
    g.font = `700 ${Math.round(150 * scale)}px ${FONT}`;
    g.textAlign = "center";
    g.fillText(`${theme.title} ${theme.subtitle}`, X(2750), Y(7300));
    g.font = `700 ${Math.round(90 * scale)}px ${FONT}`;
    g.fillText(`SPELL ${theme.targets} · HIT THE BREACH`, X(2750), Y(7450));
    // The walls: rails of light. Rubber is thicker and pale; slingshots glow orange.
    for (const w of PINBALL_TABLE.walls) {
      const colour = w.kick ? "#ff8a3d" : w.oneWay ? "#7fd8ff" : w.rubber ? "#f2e8ff" : "#c9b8ff";
      for (const [width, alpha] of [[w.rubber || w.kick ? 70 : 46, 0.18], [w.rubber || w.kick ? 34 : 20, 0.95]] as const) {
        g.strokeStyle = colour;
        g.globalAlpha = alpha;
        g.lineWidth = Math.max(1, width * scale);
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(X(w.a[0]), Y(w.a[1]));
        g.lineTo(X(w.b[0]), Y(w.b[1]));
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    // The slingshots' triangles, filled in faintly.
    for (const [x1, y1, x2, y2, x3, y3] of [
      [1550, 7100, 1550, 7850, 1900, 8250],
      [3950, 7100, 3950, 7850, 3600, 8250],
    ]) {
      g.fillStyle = "rgba(255, 138, 61, 0.12)";
      g.beginPath();
      g.moveTo(X(x1!), Y(y1!));
      g.lineTo(X(x2!), Y(y2!));
      g.lineTo(X(x3!), Y(y3!));
      g.closePath();
      g.fill();
    }
    // The plunger lane's floor, darker.
    g.fillStyle = "rgba(0, 0, 0, 0.35)";
    g.fillRect(X(5300), Y(2500), X(500), Y(7200));
    // The drain, a dark mouth.
    const drain = g.createLinearGradient(0, Y(9200), 0, Y(10000));
    drain.addColorStop(0, "rgba(0,0,0,0)");
    drain.addColorStop(1, "rgba(0,0,0,0.8)");
    g.fillStyle = drain;
    g.fillRect(X(700), Y(9200), X(4100), Y(800));
    table = off;
  }

  function burst(x: number, y: number, n: number, colour: string, speed = 60) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 18 + Math.random() * 18, colour });
    }
  }
  const pan = (x: number) => ((x / FW) * 2 - 1) * 0.6;

  function hearOne(e: ArcadeEvent, quiet: boolean) {
    const loud = !quiet;
    switch (e.kind) {
      case "flip":
        if (loud) pinballSound.flip(e.text === "right" ? 0.4 : -0.4);
        break;
      case "flip-hit":
        if (loud) pinballSound.thock(e.amount ?? 200, pan(e.x));
        if ((e.amount ?? 0) > 300) pinballBuzz.flipHit();
        break;
      case "thud":
        if (loud) pinballSound.thud(e.amount ?? 30, pan(e.x));
        break;
      case "bumper":
        world?.flash("bumper", e.x, e.y);
        flashes.set(`b${e.x},${e.y}`, 10);
        burst(e.x, e.y, 10, "#ff6fd8", 70);
        if (loud) pinballSound.bumper(pan(e.x));
        pinballBuzz.bumper();
        break;
      case "sling":
        world?.flash("sling", e.x, e.y);
        flashes.set(`s${e.text}`, 8);
        burst(e.x, e.y, 8, "#ff8a3d", 60);
        if (loud) pinballSound.sling(pan(e.x));
        break;
      case "target":
        burst(e.x, e.y, 16, "#ffd84a", 80);
        {
          // The theme's letter for the target (the game's are ICEBERG's), at the same place in the word.
          const at = PINBALL_TABLE.targets.findIndex((t) => Math.abs((t.a[0] + t.b[0]) / 2 - e.x) < 2 && Math.abs((t.a[1] + t.b[1]) / 2 - e.y) < 2);
          const letter = at >= 0 ? (theme.targets[at] ?? e.text ?? "") : (e.text ?? "");
          words.push({ x: e.x + (e.x < FW / 2 ? 500 : -500), y: e.y, text: letter, life: 40, colour: theme.colours.targets });
          if (loud) pinballSound.target(Math.max(0, at), pan(e.x));
        }
        break;
      case "spelt":
        flash = 0.3;
        shake = 10;
        burst(e.x, e.y, 80, "#ffd84a", 160);
        if (loud) pinballSound.spelt();
        break;
      case "lane":
        burst(e.x, e.y, 10, "#3ce07a", 50);
        if (loud) pinballSound.lane(e.level ?? 0, pan(e.x));
        break;
      case "lane-again":
        if (loud) pinballSound.lane(0, pan(e.x));
        break;
      case "bonus-x":
        burst(e.x, e.y, 40, "#3ce07a", 120);
        if (loud) pinballSound.bonusX();
        break;
      case "orbit":
        words.push({ x: e.x - 600, y: e.y, text: says(e.text ?? "Orbit"), life: 50, colour: "#7fd8ff" });
        if (loud) pinballSound.orbit(e.level ?? 1);
        break;
      case "breach":
        burst(e.x, e.y, 30, "#4fc3ff", 70);
        if (loud) pinballSound.cauldron();
        break;
      case "spin":
        world?.spin(e.amount ?? 1);
        if (loud) pinballSound.spin(e.amount ?? 1);
        break;
      case "ramp-up":
        if (loud) pinballSound.rampUp();
        break;
      case "ramp":
        words.push({ x: e.x, y: e.y + 600, text: says(e.text ?? "Ramp"), life: 60, colour: "#ffc94a", big: (e.level ?? 1) > 1 });
        burst(e.x, e.y, 30, "#ffc94a", 100);
        if (loud) pinballSound.ramp(e.level ?? 1);
        break;
      case "super":
        flash = 0.45;
        shake = 16;
        burst(e.x, e.y, 160, "#ffd84a", 220);
        words.push({ x: e.x, y: e.y - 600, text: `+${(e.amount ?? 0).toLocaleString()}`, life: 80, colour: "#ffd84a", big: true });
        if (loud) pinballSound.jackpot();
        pinballBuzz.jackpot();
        break;
      case "sunk":
        flash = 0.5;
        shake = 20;
        burst(e.x, e.y, 180, "#4fc3ff", 240);
        words.push({ x: e.x, y: e.y - 400, text: says(e.text ?? "She's going down!"), life: 100, colour: "#4fc3ff", big: true });
        if (loud) pinballSound.sunk();
        pinballBuzz.multiball();
        break;
      case "kick":
        if (loud) pinballSound.kick();
        break;
      case "multiball":
        flash = 0.45;
        shake = 16;
        burst(e.x, e.y, 140, "#b388ff", 200);
        if (loud) pinballSound.multiball();
        pinballBuzz.multiball();
        break;
      case "jackpot":
        flash = 0.35;
        shake = 12;
        burst(e.x, e.y, 100, "#ffd84a", 180);
        words.push({ x: e.x, y: e.y - 600, text: `+${(e.amount ?? 0).toLocaleString()}`, life: 70, colour: "#ffd84a", big: true });
        if (loud) pinballSound.jackpot();
        pinballBuzz.jackpot();
        break;
      case "skill":
        burst(e.x, e.y, 50, "#7fd8ff", 140);
        if (loud) pinballSound.skill();
        break;
      case "launch":
        if (loud) pinballSound.launch(e.amount ?? 60);
        break;
      case "lost":
        if (loud) pinballSound.lost();
        pinballBuzz.lost();
        break;
      case "saved":
        if (loud) pinballSound.saved();
        break;
      case "bonus":
        words.push({ x: FW / 2 - 250, y: 5900, text: says(e.text ?? "Bonus"), life: 90, colour: "#ffffff", big: true });
        if (loud) pinballSound.bonus(Math.ceil((e.amount ?? 0) / 4000));
        break;
      case "nudge":
        shake = Math.max(shake, 6);
        if (loud) pinballSound.nudge();
        break;
      case "warning":
        if (loud) pinballSound.warning();
        break;
      case "tilt":
        flash = 0.5;
        if (loud) pinballSound.tilt();
        pinballBuzz.tilt();
        break;
    }
  }

  function glowCircle(x: number, y: number, r: number, colour: string, alpha: number) {
    const grad = ctx.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * scale);
    grad.addColorStop(0, colour);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(X(x), Y(y), r * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawThing(t: ArcadeThing, frame: number, up: string) {
    switch (t.kind) {
      case "lane": {
        const lit = t.mark === "lit";
        const skill = t.label === "skill" && Math.floor(frame / 6) % 2 === 0;
        if (lit || skill) glowCircle(t.x, t.y, 260, skill ? "#7fd8ff" : "#3ce07a", 0.6);
        ctx.fillStyle = lit ? "#3ce07a" : skill ? "#7fd8ff" : "rgba(60, 224, 122, 0.25)";
        ctx.beginPath();
        ctx.arc(X(t.x), Y(t.y), t.r * scale, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case "target": {
        const down = t.mark === "down";
        const left = t.x < FW / 2;
        const x = t.x + (left ? 15 : -15);
        // Up: a bright gold plate with its letter. Down: flat in the playfield, just its letter lit.
        if (!down) {
          ctx.fillStyle = "#ffd84a";
          ctx.fillRect(X(x - 30), Y(t.y - t.r + 20), X(60), Y(2 * t.r - 40));
          glowCircle(x, t.y, 260, "#ffd84a", 0.25);
        }
        ctx.fillStyle = down ? "rgba(255, 216, 74, 0.95)" : "rgba(255, 216, 74, 0.35)";
        ctx.font = `800 ${Math.round(170 * scale)}px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        // (The view's ids for targets run from 20, in the order of the word.)
        ctx.fillText(theme.targets[t.id - 20] ?? t.label ?? "", X(t.x + (left ? 230 : -230)), Y(t.y));
        ctx.textBaseline = "alphabetic";
        break;
      }
      case "breach": {
        const lit = t.mark === "lit" || t.mark === "super";
        const pulse = 0.6 + 0.4 * Math.sin(frame / 6);
        glowCircle(t.x, t.y, t.r * 2.4, t.mark === "super" ? "#ffd84a" : "#4fc3ff", lit ? 0.75 * pulse : 0.25);
        ctx.fillStyle = "#07040f";
        ctx.beginPath();
        ctx.ellipse(X(t.x), Y(t.y), t.r * scale, t.r * 0.8 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        // Bubbles.
        for (let i = 0; i < 5; i++) {
          const phase = (frame / 20 + i * 0.37) % 1;
          ctx.globalAlpha = (1 - phase) * (lit ? 0.9 : 0.4);
          ctx.fillStyle = lit ? "#d6b8ff" : "#7d5fc0";
          ctx.beginPath();
          ctx.arc(X(t.x + Math.sin(i * 2.1 + frame / 30) * 110), Y(t.y - phase * 260), (18 + i * 6) * scale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#b388ff";
        ctx.lineWidth = Math.max(1, 24 * scale);
        ctx.beginPath();
        ctx.ellipse(X(t.x), Y(t.y), t.r * scale, t.r * 0.8 * scale, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (lit) {
          ctx.fillStyle = "#ffffff";
          ctx.font = `800 ${Math.round(110 * scale)}px ${FONT}`;
          ctx.textAlign = "center";
          ctx.fillText(t.mark === "super" ? "SUPER JACKPOT" : "MULTIBALL", X(t.x), Y(t.y + t.r + 160));
        }
        break;
      }
      case "flipper": {
        const a = ((t.angle ?? 0) / 100) * (Math.PI / 180);
        const len = t.range ?? 900;
        const tx = t.x + Math.cos(a) * len;
        const ty = t.y + Math.sin(a) * len;
        const nx = -Math.sin(a);
        const ny = Math.cos(a);
        const r0 = t.r;
        const r1 = t.core ?? 80;
        ctx.globalAlpha = t.ghost ? 0.35 : 1;
        // A tapering bat: white rubber round a coloured body.
        ctx.fillStyle = up;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1, 26 * scale);
        ctx.beginPath();
        ctx.moveTo(X(t.x + nx * r0), Y(t.y + ny * r0));
        ctx.lineTo(X(tx + nx * r1), Y(ty + ny * r1));
        ctx.arc(X(tx), Y(ty), r1 * scale, a + Math.PI / 2, a - Math.PI / 2, true);
        ctx.lineTo(X(t.x - nx * r0), Y(t.y - ny * r0));
        ctx.arc(X(t.x), Y(t.y), r0 * scale, a - Math.PI / 2, a + Math.PI / 2, true);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(X(t.x), Y(t.y), r0 * 0.35 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case "plunger": {
        const pull = (t.level ?? 0) / 100;
        const top = t.y + 30 + pull * 320;
        ctx.fillStyle = "#555a6e";
        ctx.fillRect(X(t.x - 40), Y(top), X(80), Y(9690 - top));
        ctx.fillStyle = pull > 0 ? `hsl(${120 - pull * 120}, 90%, 55%)` : "#c9c9d6";
        ctx.fillRect(X(t.x - 170), Y(top - 20), X(340), Y(60));
        // How far it's pulled, up the side of the lane.
        if (pull > 0) {
          ctx.fillStyle = `hsl(${120 - pull * 120}, 90%, 55%)`;
          ctx.fillRect(X(5330), Y(9650 - pull * 1600), X(40), Y(pull * 1600));
        }
        break;
      }
      case "ball": {
        const held = t.mark === "held";
        if (held) break;
        // Steel: dark at the rim, the sky's violet below, a hard white shine up and to the left.
        const grad = ctx.createRadialGradient(X(t.x - t.r * 0.35), Y(t.y - t.r * 0.4), t.r * 0.08 * scale, X(t.x), Y(t.y), t.r * scale);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.25, "#dfe4f2");
        grad.addColorStop(0.7, "#7c7f96");
        grad.addColorStop(1, "#2b2940");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(X(t.x), Y(t.y), t.r * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(179, 136, 255, 0.35)";
        ctx.beginPath();
        ctx.arc(X(t.x + t.r * 0.25), Y(t.y + t.r * 0.45), t.r * 0.35 * scale, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
  }

  /** Over the 3-D table: the score display along the top, like a machine's dot-matrix one, the words and the banner. */
  function drawOver(view: ArcadeView, frame: number) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const W = canvas.width;
    const at = (x: number, y: number, lift = 0): [number, number] => {
      const [px, py] = world!.project(x, y, lift);
      return [px * dpr, py * dpr];
    };
    // Sparks and words, where they happened on the table.
    for (const s of sparks) {
      const [px, py] = at(s.x, s.y, 60);
      ctx.globalAlpha = Math.min(1, s.life / 14);
      ctx.fillStyle = s.colour;
      ctx.fillRect(px - dpr, py - dpr, 3 * dpr, 3 * dpr);
    }
    ctx.textAlign = "center";
    for (const w of words) {
      const [px, py] = at(w.x, w.y, 300);
      ctx.globalAlpha = Math.min(1, w.life / 15);
      ctx.font = `900 ${Math.round((w.big ? 30 : 20) * dpr)}px ${FONT}`;
      ctx.lineWidth = 4 * dpr;
      ctx.strokeStyle = "rgba(0,0,0,0.7)";
      ctx.strokeText(w.text, px, py);
      ctx.fillStyle = w.colour;
      ctx.fillText(w.text, px, py);
    }
    ctx.globalAlpha = 1;
    // The display: amber on black, its dots showing, the score big; the banner takes its place when there is one.
    const me = view.pilots.find((p) => p.playing) ?? view.pilots[0];
    const h = Math.round(Math.min(96, Math.max(64, canvas.height / dpr / 9)) * dpr);
    ctx.fillStyle = "#050302";
    ctx.fillRect(0, 0, W, h);
    ctx.strokeStyle = "#3a2410";
    ctx.lineWidth = 2 * dpr;
    ctx.strokeRect(dpr, dpr, W - 2 * dpr, h - 2 * dpr);
    const amber = theme.colours.display;
    ctx.shadowColor = amber;
    ctx.shadowBlur = 10 * dpr;
    ctx.fillStyle = amber;
    if (view.banner) {
      const blink = view.banner === "TILT" ? Math.floor(frame / 8) % 2 === 0 : true;
      if (blink) {
        ctx.font = `900 ${Math.round(h * 0.38)}px ${FONT}`;
        ctx.fillText(says(view.banner), W / 2, h * 0.62, W - 20 * dpr);
      }
    } else if (me) {
      ctx.font = `900 ${Math.round(h * 0.46)}px ${FONT}`;
      ctx.fillText(me.score.toLocaleString(), W / 2, h * 0.55, W - 20 * dpr);
      ctx.font = `700 ${Math.round(h * 0.2)}px ${FONT}`;
      const bonusX = me.stats.find((s) => s.key === "bonusx")?.value ?? 1;
      const water = me.stats.find((s) => s.key === "water")?.value ?? 0;
      const others = view.pilots.filter((p) => p !== me).map((p) => `${says(`{${p.seat}}`)} ${p.score.toLocaleString()}`);
      ctx.fillText([says(view.stage), bonusX > 1 ? `×${bonusX}` : "", `water ${water}%`, ...others].filter(Boolean).join("  ·  "), W / 2, h * 0.86, W - 20 * dpr);
    }
    ctx.shadowBlur = 0;
    // The dots of the display, over it all.
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    const dot = Math.max(2, Math.round(2 * dpr));
    for (let y = 0; y < h; y += dot * 2) ctx.fillRect(0, y, W, dot);
    if (flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flash})`;
      ctx.fillRect(0, 0, W, canvas.height);
    }
  }

  const screen: ArcadeScreen = {
    resize() {
      const box = canvas.parentElement?.getBoundingClientRect();
      if (!box || !box.width || !box.height) return;
      // In 3-D the table fills the stage (no wider than three to four); flat, it keeps the field's shape.
      const w = world ? Math.min(box.width, box.height * 0.8) : Math.min(box.width, (box.height * FW) / FH);
      const h = world ? box.height : (w * FH) / FW;
      cssW = w;
      cssH = h;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      if (world && glCanvas) {
        glCanvas.style.width = `${w}px`;
        glCanvas.style.height = `${h}px`;
        world.resize(w, h, dpr);
      }
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      scale = canvas.width / FW;
      drawTable();
    },
    hear(events, quiet) {
      for (const e of events) hearOne(e, quiet);
    },
    settle() {
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]!;
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 3;
        s.vx *= 0.94;
        s.vy *= 0.94;
        if (--s.life <= 0) sparks.splice(i, 1);
      }
      for (let i = words.length - 1; i >= 0; i--) {
        const w = words[i]!;
        w.y -= 8;
        if (--w.life <= 0) words.splice(i, 1);
      }
      for (const [key, left] of flashes) {
        if (left <= 1) flashes.delete(key);
        else flashes.set(key, left - 1);
      }
      if (shake > 0) shake *= 0.82;
      if (shake < 0.3) shake = 0;
      if (flash > 0) flash = Math.max(0, flash - 0.03);
    },
    draw(view, frame) {
      if (world) {
        world.render(view, frame);
        return drawOver(view, frame);
      }
      if (!table) drawTable();
      const up = SEATS[(view.pilots.find((p) => p.playing)?.seat ?? 0) % SEATS.length]!;
      ctx.save();
      if (shake) ctx.translate((Math.random() - 0.5) * shake * dpr, (Math.random() - 0.5) * shake * dpr);
      ctx.drawImage(table!, 0, 0);
      // The bumpers: a body, a cap that flashes when it fires.
      for (const b of PINBALL_TABLE.bumpers) {
        const lit = flashes.get(`b${b.x},${b.y}`) ?? 0;
        glowCircle(b.x, b.y, b.r * 1.9, "#ff6fd8", 0.25 + lit * 0.06);
        ctx.fillStyle = "#3a1050";
        ctx.beginPath();
        ctx.arc(X(b.x), Y(b.y), b.r * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = lit ? "#ffffff" : "#ff6fd8";
        ctx.lineWidth = Math.max(1, 40 * scale);
        ctx.stroke();
        const cap = ctx.createRadialGradient(X(b.x - 60), Y(b.y - 70), 10 * scale, X(b.x), Y(b.y), b.r * 0.7 * scale);
        cap.addColorStop(0, lit ? "#ffffff" : "#ffd6f5");
        cap.addColorStop(1, lit ? "#ff6fd8" : "#8a2f9e");
        ctx.fillStyle = cap;
        ctx.beginPath();
        ctx.arc(X(b.x), Y(b.y), b.r * 0.68 * scale, 0, Math.PI * 2);
        ctx.fill();
        // A star on each cap.
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.font = `${Math.round(200 * scale)}px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("✦", X(b.x), Y(b.y + 10));
        ctx.textBaseline = "alphabetic";
      }
      // The slingshots lit when they kick.
      for (const [side, x1, y1, x2, y2] of [
        ["left", 1550, 7100, 1900, 8250],
        ["right", 3950, 7100, 3600, 8250],
      ] as const) {
        const lit = flashes.get(`s${side}`) ?? 0;
        if (!lit) continue;
        ctx.strokeStyle = "#ffffff";
        ctx.globalAlpha = lit / 8;
        ctx.lineWidth = Math.max(1, 60 * scale);
        ctx.beginPath();
        ctx.moveTo(X(x1), Y(y1));
        ctx.lineTo(X(x2), Y(y2));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const order = (t: ArcadeThing) => (t.kind === "ball" ? 3 : t.kind === "flipper" ? 2 : 1);
      for (const t of [...view.things].sort((a, b) => order(a) - order(b))) drawThing(t, frame, up);
      // Sparks.
      for (const s of sparks) {
        ctx.globalAlpha = Math.min(1, s.life / 14);
        ctx.fillStyle = s.colour;
        ctx.fillRect(X(s.x) - dpr, Y(s.y) - dpr, 2.5 * dpr, 2.5 * dpr);
      }
      ctx.globalAlpha = 1;
      // Words for what just happened.
      ctx.textAlign = "center";
      for (const w of words) {
        ctx.globalAlpha = Math.min(1, w.life / 15);
        ctx.fillStyle = w.colour;
        ctx.font = `800 ${Math.round((w.big ? 260 : 170) * scale)}px ${FONT}`;
        ctx.fillText(w.text, X(w.x), Y(w.y));
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      // The score and the ball on the apron under the flippers, where a real machine has them, and
      // the other players' scores beside it; the banner across the middle.
      const me = view.pilots.find((p) => p.playing) ?? view.pilots[0];
      if (me) {
        ctx.fillStyle = "rgba(10, 6, 24, 0.8)";
        ctx.fillRect(X(760), Y(9420), X(3980), Y(560));
        ctx.strokeStyle = "rgba(201, 184, 255, 0.5)";
        ctx.lineWidth = Math.max(1, 14 * scale);
        ctx.strokeRect(X(760), Y(9420), X(3980), Y(560));
        ctx.fillStyle = up;
        ctx.textAlign = "center";
        ctx.font = `800 ${Math.round(230 * scale)}px ${FONT}`;
        ctx.fillText(me.score.toLocaleString(), X(2750), Y(9680));
        ctx.fillStyle = "#d6c8ff";
        ctx.font = `600 ${Math.round(115 * scale)}px ${FONT}`;
        const bonusX = me.stats.find((s) => s.key === "bonusx")?.value ?? 1;
        const others = view.pilots.filter((p) => p !== me).map((p) => `${says(`{${p.seat}}`)} ${p.score.toLocaleString()}`);
        ctx.fillText([says(view.stage), bonusX > 1 ? `Bonus ×${bonusX}` : "", ...others].filter(Boolean).join(" · "), X(2750), Y(9880));
      }
      if (view.banner) {
        const pulse = 0.8 + 0.2 * Math.sin(frame / 4);
        ctx.fillStyle = "rgba(10, 6, 24, 0.7)";
        ctx.fillRect(0, Y(4250), canvas.width, Y(480));
        ctx.fillStyle = view.banner === "TILT" ? "#ff5a6e" : "#ffd84a";
        ctx.globalAlpha = pulse;
        ctx.font = `900 ${Math.round(300 * scale)}px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText(says(view.banner), canvas.width / 2, Y(4600));
        ctx.globalAlpha = 1;
      }
      if (flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${flash})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    },
    drawOverlay() {},
    reset() {
      sparks.length = 0;
      words.length = 0;
      flashes.clear();
      shake = 0;
      flash = 0;
    },
  };
  void cssW;
  void cssH;
  return screen;
}
