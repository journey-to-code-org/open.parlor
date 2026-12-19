// Siege Storm, played in this browser: open.games' `siegestorm`, a twin-stick shooter over Tower of
// Ryan's hexes with Shitstorm's bosses. It has a table of its own, apart from the arcade table,
// because a seat's controls are both at once: sticks that are read every tick, and orders (build,
// upgrade, sell, send) carried out on the tick their number changes.
//
// Three ways to be here:
//   - Playing on this device: alone, or with a crew of computer pilots, or friends on controllers.
//   - Watching: the computer flies every ship (the crew size chosen), as fast as you like, and you
//     can take over the first ship at any moment.
//   - At a live table on the server (`stream`): flown over a socket the way Shitstorm is (see
//     server/src/flight.ts and arcade/predict.ts). Orders are part of a seat's controls, so they
//     travel with them, and every page at the table plays the same game.
//
// Controls:
//   - Keyboard and mouse: WASD to fly, the mouse to aim, hold the button to fire. 1 to 4 pick a
//     tower; with one picked a click builds it on that hex (Esc puts it down). R builds the picked
//     tower on the hex under your ship, or upgrades the one there. Space flushes, Enter sends the
//     next wave, P pauses, V switches between 3-D and flat.
//   - Touch: a stick wherever the left thumb goes down, another for the right (it fires while
//     held). Pick a tower and tap a hex to build; tap a tower to upgrade or sell it.
//   - A controller: left stick flies, right stick aims and fires, a shoulder flushes, A builds or
//     upgrades under the ship, X picks the next tower, Y sends the wave, Start pauses. With a crew,
//     each controller after the first flies the next ship; the rest are computer pilots.
//
// The field never changes size while it is played: everything that comes and goes (the boss's
// bar, words, the end card) is laid over it, and the rails above and below it are of a fixed height.
import { SIEGESTORM_NO_AIM, SIEGESTORM_SPEED, SIEGESTORM_TOWERS, recorder, siegestorm, type ArcadeBuild, type ArcadeEvent, type SiegestormInput, type SiegestormState, type SiegestormTower } from "@journey-to-code/games";
import { useEffect, useRef, useState } from "react";
import { loadFeedbackSettings, saveFeedbackSettings } from "../feedback/sounds";
import type { ArcadeRules } from "../storage";
import { loadArcadeBest, saveArcadeBest } from "../storage";
import { claimPad, connectedPads, padStickAt } from "../arcade/pad";
import { setArcadeSound, wakeArcadeSound } from "../arcade/sounds";
import { createShapestormMusic } from "../arcade/shapes/music";
import { ShopIcon } from "../arcade/tower/ShopIcon";
import { createPredictor, type Frame } from "../arcade/predict";
import { createSiegeScreen, hexAt, SEAT_COLOURS, type Overlay } from "./draw";
import { createSiege3d, type Siege3d } from "./scene3d";
import { createSiegeSound } from "./sound";

/** A live table on the server, as the arcade table is told of one (arcade/ArcadeTable.tsx). */
export interface SiegeStream {
  table: string;
  seat: number | null;
  names: string[];
  result: { score: number; stage: string; scores: number[]; ticks: number } | null;
}

interface Props {
  rules: ArcadeRules;
  seats: number;
  seed: number;
  /** The computer flies every ship, for watching. */
  watch?: boolean;
  stream?: SiegeStream;
  onLeave: () => void;
}

interface Ending {
  score: number;
  wave: string;
  best: number;
  isBest: boolean;
  time: string;
  towers: number;
  scores: number[];
  watched: boolean;
}

interface Hud {
  score: number;
  gold: number;
  lives: number;
  mult: number;
  bombs: number;
  stage: string;
  banner: string;
  boss: { name: string; health: number } | null;
  next: ArcadeBuild["next"];
  down: number;
  scores: number[];
}

type Look = "3d" | "flat";
const LOOK_KEY = "cardroom:siegestorm:look";
const loadLook = (): Look => {
  try {
    return localStorage.getItem(LOOK_KEY) === "flat" ? "flat" : "3d";
  } catch {
    return "3d";
  }
};
const saveLook = (look: Look) => {
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    /* kept for this visit only */
  }
};

const ACE = { skill: 1, sloppy: 0 };
const WINGMEN = [ACE, { skill: 0.85, sloppy: 0.02 }, { skill: 0.75, sloppy: 0.04 }, { skill: 0.9, sloppy: 0.03 }];
const SPEEDS = [1, 2, 4];
const TONE: Record<string, string> = { blue: "#4fc3ff", cyan: "#5ff4ff", orange: "#ff9a3d", violet: "#b57bff" };
const clock = (ticks: number, rate: number) => `${Math.floor(ticks / rate / 60)}:${String(Math.floor(ticks / rate) % 60).padStart(2, "0")}`;
const coarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
/** A direction on the screen, as the game's aim: whole hundredths of a degree. */
const aimOf = (x: number, y: number) => (Math.round((Math.atan2(y, x) * 18000) / Math.PI) + 36000) % 36000;

export function SiegeTable({ rules, seats, seed, watch, stream, onLeave }: Props) {
  const game = siegestorm;
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [ending, setEnding] = useState<Ending | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [build, setBuild] = useState<ArcadeBuild | null>(null);
  const [pick, setPick] = useState<SiegestormTower | null>(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;
  /** The tower picked out, to upgrade or sell. */
  const [chosen, setChosen] = useState<{ col: number; row: number } | null>(null);
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;
  const [sound, setSound] = useState(() => loadFeedbackSettings().sound);
  const [look, setLook] = useState<Look>(loadLook);
  const lookRef = useRef(look);
  lookRef.current = look;
  const [no3d, setNo3d] = useState(false);
  const live = !!stream;
  const spectator = live && stream!.seat === null;
  const me = stream?.seat ?? 0;
  /** Watching: whether the computer still has the first ship, and how fast it goes. */
  const [watching, setWatching] = useState(!!watch || spectator);
  const watchingRef = useRef(watching);
  watchingRef.current = watching;
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const flushRef = useRef<() => void>(() => {});
  const orderRef = useRef<(cmd: SiegestormInput["cmd"], col?: number, row?: number, kind?: SiegestormTower) => void>(() => {});
  const [touch] = useState(coarse);
  const normalRules = siegestorm.normalize(rules);
  /** The seat that commands, as the game will make it. */
  const commanderSeat = seats >= 2 && normalRules.commander === 1 ? 0 : seats >= 2 && normalRules.commander === 2 ? seats - 1 : -1;
  const iCommand = commanderSeat === me && !spectator;
  const namesBase = stream?.names ?? Array.from({ length: seats }, (_, i) => (watch ? (i === 0 ? "Ace" : `Wingman ${i}`) : i === 0 ? "You" : `Wingman ${i}`));
  const names = namesBase.map((n, i) => (i === commanderSeat ? `${n} (commander)` : n));

  useEffect(() => {
    const el = canvas.current!;
    const glEl = glCanvas.current!;
    const normal = game.normalize(rules);
    const playing = run === 0 ? seed : Math.floor(Math.random() * 2 ** 31);
    let state = game.newGame(normal, seats, playing) as SiegestormState;
    // At a live table: the server's game, as this page plays it, and the socket it comes over.
    const flight = stream ? createPredictor(game, stream.seat) : null;
    flight?.reset(state, 0, Array.from({ length: seats }, () => game.idle));
    let serverOver = false;
    let joined = false;
    let socket: WebSocket | null = null;
    let again: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    // The picture: 3-D where it can be, flat otherwise. It can be swapped mid-game.
    let screen3d: Siege3d | null = null;
    let screen2d: ReturnType<typeof createSiegeScreen> | null = null;
    let showing: Look | null = null;
    function show(want: Look) {
      if (showing === want) return;
      screen3d?.dispose();
      screen3d = null;
      screen2d = null;
      if (want === "3d") {
        screen3d = createSiege3d(glEl, el);
        if (!screen3d) {
          setNo3d(true);
          setLook("flat");
          want = "flat";
        }
      }
      if (want === "flat") screen2d = createSiegeScreen(el);
      glEl.style.visibility = want === "3d" ? "visible" : "hidden";
      showing = want;
      sizeWas = "";
      resize();
    }
    const screen = {
      hear: (events: readonly ArcadeEvent[]) => (screen3d ?? screen2d)?.hear(events),
      toField: (x: number, y: number): [number, number] => (screen3d ?? screen2d)?.toField(x, y) ?? [3000, 3000],
    };

    const sfx = createSiegeSound(game.view(state).field.width);
    const music = createShapestormMusic();
    const rec = recorder(game, seats);
    const release = claimPad();
    const keys = new Set<string>();
    let mouse: { x: number; y: number; down: boolean } | null = null;
    /** Touch: the finger flying the ship, the one aiming, and a tap that may be a build. */
    const fingers = new Map<number, { role: "move" | "aim" | "tap"; x: number; y: number; nx: number; ny: number; at: number }>();
    let order: Pick<SiegestormInput, "n" | "cmd" | "col" | "row" | "kind"> = { n: 0, cmd: "none", col: 0, row: 0, kind: "dart" };
    let bombNow = false;
    const padWas: boolean[][] = [];
    let over = false;
    let raf = 0;
    let lastFrame = performance.now();
    let owed = 0;
    let hudKey = "";
    let buildKey = "";
    let sizeWas = "";
    setEnding(null);
    setPaused(false);
    setPick(null);
    setChosen(null);
    setSpeed(1);
    setWatching(!!watch || spectator);
    watchingRef.current = !!watch || spectator;

    const stepMs = 1000 / game.rate;
    const myShip = () => game.view(state).things.find((t) => t.kind === "ship" && t.seat === me);
    const mine = () => !spectator && !watchingRef.current;

    function give(cmd: SiegestormInput["cmd"], col = 0, row = 0, kind: SiegestormTower = "dart") {
      if (!mine() || over) return;
      // A live table knows the last order it carried out for me: the next is one more than that.
      const seen = state.seen[me] ?? 0;
      order = { n: Math.max(order.n, seen) + 1, cmd, col, row, kind };
    }
    orderRef.current = give;
    flushRef.current = () => (bombNow = true);

    /** Build the picked tower on a hex, or pick out the tower that stands there. */
    function tapHex(col: number, row: number) {
      const b = game.view(state).build!;
      const there = b.built.find((t) => t.col === col && t.row === row);
      if (there) {
        setChosen({ col, row });
        setPick(null);
        return;
      }
      const kind = pickRef.current;
      if (kind) give("build", col, row, kind);
      else if (state.commander === me) give("mark", col, row);
      setChosen(null);
    }

    /** Under the ship: the picked tower built there, or the tower there upgraded. */
    function underShip(kind: SiegestormTower | null) {
      const ship = myShip();
      if (!ship) return;
      const cell = hexAt(ship.x, ship.y);
      if (!cell) return;
      const b = game.view(state).build!;
      const there = b.built.find((t) => t.col === cell.col && t.row === cell.row);
      if (there) give("upgrade", cell.col, cell.row);
      else give("build", cell.col, cell.row, kind ?? "dart");
    }

    function nextPick() {
      const i = pickRef.current ? SIEGESTORM_TOWERS.indexOf(pickRef.current) : -1;
      setPick(SIEGESTORM_TOWERS[(i + 1) % SIEGESTORM_TOWERS.length]!);
      setChosen(null);
    }

    /** My controls for this tick, from whatever is being held. */
    function read(): SiegestormInput {
      let dx = 0;
      let dy = 0;
      let aim = SIEGESTORM_NO_AIM;
      if (keys.has("a") || keys.has("arrowleft")) dx -= 1;
      if (keys.has("d") || keys.has("arrowright")) dx += 1;
      if (keys.has("w") || keys.has("arrowup")) dy -= 1;
      if (keys.has("s") || keys.has("arrowdown")) dy += 1;
      if (dx || dy) {
        const l = Math.hypot(dx, dy);
        dx = (dx / l) * SIEGESTORM_SPEED;
        dy = (dy / l) * SIEGESTORM_SPEED;
      }
      const ship = myShip();
      if (mouse && ship && mouse.down && !pickRef.current) {
        const [fx, fy] = screen.toField(mouse.x, mouse.y);
        aim = aimOf(fx - ship.x, fy - ship.y);
      }
      for (const f of fingers.values()) {
        const vx = f.nx - f.x;
        const vy = f.ny - f.y;
        const far = Math.hypot(vx, vy);
        if (f.role === "move" && far > 6) {
          const k = Math.min(1, far / 56);
          dx = (vx / far) * SIEGESTORM_SPEED * k;
          dy = (vy / far) * SIEGESTORM_SPEED * k;
        }
        if (f.role === "aim" && far > 10) aim = aimOf(vx, vy);
      }
      const pad = connectedPads()[0];
      if (pad) {
        const [mx, my] = padStickAt(pad, 0);
        if (mx || my) {
          dx = mx * SIEGESTORM_SPEED;
          dy = my * SIEGESTORM_SPEED;
        }
        const [ax, ay] = padStickAt(pad, 1);
        if (ax || ay) aim = aimOf(ax, ay);
        const pressed = (i: number) => !!pad.buttons[i]?.pressed;
        const was = padWas[0] ?? [];
        const press = (i: number) => pressed(i) && !was[i];
        if (press(0)) underShip(pickRef.current);
        if (press(2)) nextPick();
        if (press(3)) give("send");
        if (press(9) && !live) setPaused((p) => !p);
        if (pressed(4) || pressed(5) || pressed(6) || pressed(7)) bombNow = true;
        padWas[0] = pad.buttons.map((b) => b.pressed);
      }
      const input = game.input({ dx, dy, aim, bomb: bombNow || keys.has(" "), ...order });
      bombNow = false;
      return input;
    }

    /** A controller after the first flies the next ship, on this device. */
    function padSeat(seat: number): SiegestormInput | null {
      const pad = connectedPads()[seat];
      if (!pad) return null;
      const [mx, my] = padStickAt(pad, 0);
      const [ax, ay] = padStickAt(pad, 1);
      return game.input({ dx: mx * SIEGESTORM_SPEED, dy: my * SIEGESTORM_SPEED, aim: ax || ay ? aimOf(ax, ay) : SIEGESTORM_NO_AIM, bomb: pad.buttons.slice(4, 8).some((b) => b.pressed), n: state.seen[seat] ?? 0 });
    }

    function heard(events: readonly ArcadeEvent[]) {
      screen.hear(events);
      sfx.hear(events, me);
      if (events.some((e) => e.kind === "die" && e.seat === me)) music.drop();
    }

    function tick() {
      const inputs: SiegestormInput[] = [watchingRef.current ? game.bot(state, 0, ACE) : read()];
      for (let seat = 1; seat < seats; seat++) inputs.push((watchingRef.current ? null : padSeat(seat)) ?? game.bot(state, seat, WINGMEN[seat]!));
      game.step(state, rec.tick(inputs));
      const view = game.view(state);
      heard(view.events);
      if (view.over && !over) finish();
    }

    /** One frame at a live table: my controls out, the server's ticks in. */
    function fly() {
      const out = flight!.frame(spectator ? game.idle : read());
      if (out.send && socket?.readyState === 1) socket.send(out.send);
      state = out.state as SiegestormState;
      heard(out.events as ArcadeEvent[]);
      if (serverOver && !flight!.behind && !over) {
        state = flight!.real as SiegestormState;
        finish();
      }
    }

    function connect() {
      if (!stream || !flight || !alive) return;
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/live/${encodeURIComponent(stream.table)}`);
      socket = ws;
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as { snap?: SiegestormState; tick?: number; inputs?: unknown[]; over?: boolean; f?: Frame[] };
        if (m.snap) {
          flight.reset(m.snap, m.tick ?? 0, m.inputs ?? []);
          state = m.snap;
          order = { ...order, n: m.snap.seen?.[me] ?? 0 };
          joined = true;
          serverOver = !!m.over;
        } else if (m.f) flight.told(m.f);
        if (m.over) serverOver = true;
      };
      ws.onclose = (e) => {
        if (!alive || over) return;
        if (e.code === 4404) {
          over = true;
          const r = stream.result;
          setEnding({ score: r?.score ?? 0, wave: r?.stage ?? (joined ? game.view(state).stage : "Lost in the storm"), best: 0, isBest: false, time: clock(r?.ticks ?? 0, game.rate), towers: 0, scores: r?.scores ?? [], watched: spectator });
          return;
        }
        again = setTimeout(connect, 1000);
      };
    }

    function finish() {
      over = true;
      const sum = game.summary(state);
      const view = game.view(state);
      const counts = !watchingRef.current && !watch && !live;
      const isBest = counts && saveArcadeBest("siegestorm", rules, seats, sum.score);
      setEnding({ score: sum.score, wave: view.stage, best: loadArcadeBest("siegestorm", rules, seats), isBest, time: clock(sum.ticks, game.rate), towers: view.build?.built.length ?? 0, scores: sum.scores, watched: !!watch && watchingRef.current });
      music.set({ level: 1, heat: 0, playing: false });
    }

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(250, now - lastFrame);
      lastFrame = now;
      if (showing !== lookRef.current) show(lookRef.current);
      music.hold(pausedRef.current && !live);
      if (live) {
        if (!over) fly();
      } else if (!pausedRef.current && !over) {
        const pace = watchingRef.current ? speedRef.current : 1;
        owed += dt * pace;
        let n = 0;
        while (owed >= stepMs && n++ < 6 * pace && !over) {
          owed -= stepMs;
          tick();
        }
        if (owed > stepMs * 6 * pace) owed = 0;
      }
      const view = game.view(state);
      const b = view.build!;
      const mePilot = view.pilots[me] ?? view.pilots[0]!;
      const stat = (key: string) => mePilot.stats.find((s) => s.key === key)?.value ?? 0;
      const wave = Number(/Wave (\d+)/.exec(view.stage)?.[1] ?? 0);
      music.set({ level: 1 + Math.floor(wave / 3), heat: Math.min(1, view.things.filter((t) => t.kind === "bullet").length / 120), playing: !over });
      const next: Hud = { score: view.score, gold: b.bank, lives: b.lives, mult: stat("mult"), bombs: stat("bombs"), stage: view.stage, banner: view.banner ?? "", boss: view.boss ?? null, next: b.next, down: watchingRef.current ? 0 : stat("down"), scores: view.pilots.map((p) => p.score) };
      const key = JSON.stringify({ ...next, next: next.next ? { w: next.next.wave, s: Math.ceil(next.next.inTicks / game.rate), b: next.next.bonus } : null });
      if (key !== hudKey) {
        hudKey = key;
        setHud(next);
      }
      const bk = JSON.stringify([b.bank, b.built.map((t) => [t.col, t.row, t.level, t.kills]), b.shop.map((s) => s.cost)]);
      if (bk !== buildKey) {
        buildKey = bk;
        setBuild(b);
      }
      const picked = chosenRef.current;
      const standing = picked ? b.built.find((t) => t.col === picked.col && t.row === picked.row) : undefined;
      // Hovering a hex with a tower picked: green where it can go, red where it can't.
      let hover: Overlay["hover"] = null;
      const kind = pickRef.current;
      if ((kind || state.commander === me) && mouse) {
        const [fx, fy] = screen.toField(mouse.x, mouse.y);
        const cell = hexAt(fx, fy);
        hover = cell ? { ...cell, ok: !b.closed.includes(cell.row * b.cols + cell.col) && !b.built.some((t) => t.col === cell.col && t.row === cell.row), range: kind ? b.shop.find((s) => s.key === kind)!.range : 0 } : null;
      }
      const sticks: Overlay["sticks"] = [...fingers.values()].filter((f) => f.role !== "tap").map((f) => ({ x: f.x, y: f.y, nx: f.nx, ny: f.ny, colour: f.role === "move" ? "#4fc3ff" : "#ff5c7a" }));
      const overlay = { hover, picked: standing ? { col: standing.col, row: standing.row, range: standing.range } : null, sticks, me, watch: watchingRef.current };
      if (screen3d) screen3d.draw(view, overlay);
      else screen2d?.draw(view, overlay);
    }

    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    function down(e: PointerEvent) {
      wakeArcadeSound();
      if (!mine()) return;
      const [x, y] = local(e);
      if (e.pointerType === "mouse") {
        mouse = { x, y, down: true };
        if (pickRef.current || e.button === 2 || state.commander === me) {
          const [fx, fy] = screen.toField(x, y);
          const cell = hexAt(fx, fy);
          if (cell) tapHex(cell.col, cell.row);
          mouse.down = false;
        }
        return;
      }
      el.setPointerCapture(e.pointerId);
      // Building, a touch is a tap on a hex; otherwise each thumb is a stick.
      const roles = [...fingers.values()].map((f) => f.role);
      const role = pickRef.current || state.commander === me ? "tap" : x < el.clientWidth / 2 && !roles.includes("move") ? "move" : !roles.includes("aim") ? "aim" : "tap";
      fingers.set(e.pointerId, { role, x, y, nx: x, ny: y, at: performance.now() });
    }
    function move(e: PointerEvent) {
      const [x, y] = local(e);
      if (e.pointerType === "mouse") {
        mouse = { x, y, down: mouse?.down ?? false };
        return;
      }
      const f = fingers.get(e.pointerId);
      if (f) {
        f.nx = x;
        f.ny = y;
      }
    }
    function up(e: PointerEvent) {
      if (e.pointerType === "mouse") {
        if (mouse) mouse.down = false;
        return;
      }
      const f = fingers.get(e.pointerId);
      fingers.delete(e.pointerId);
      // A short touch that hardly moved is a tap on the field: build, or pick out a tower.
      if (f && performance.now() - f.at < 260 && Math.hypot(f.nx - f.x, f.ny - f.y) < 14) {
        const [fx, fy] = screen.toField(f.x, f.y);
        const cell = hexAt(fx, fy);
        if (cell && (pickRef.current || state.commander === me || game.view(state).build!.built.some((t) => t.col === cell.col && t.row === cell.row))) tapHex(cell.col, cell.row);
      }
    }
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const isDown = e.type === "keydown";
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea")) return;
      if (isDown) wakeArcadeSound();
      if (isDown && !e.repeat) {
        if (over && k === "enter" && !live) return setRun((n) => n + 1);
        if (k === "v") {
          const next: Look = lookRef.current === "3d" ? "flat" : "3d";
          saveLook(next);
          return setLook(next);
        }
        if (k === "p" && !live) return setPaused((p) => !p);
        if (k === "escape") {
          if (pickRef.current || chosenRef.current) {
            setPick(null);
            setChosen(null);
          } else if (!live) setPaused((p) => !p);
          return;
        }
        if (mine()) {
          const n = Number(k);
          if (n >= 1 && n <= 4) {
            setPick(SIEGESTORM_TOWERS[n - 1]!);
            setChosen(null);
          }
          if (k === "q" || k === "tab") nextPick();
          if (k === "r") underShip(pickRef.current);
          if (k === "enter") give("send");
          if (k === "u" && chosenRef.current) give("upgrade", chosenRef.current.col, chosenRef.current.row);
          if (k === "m") {
            const ship = myShip();
            const at: [number, number] | null = mouse ? screen.toField(mouse.x, mouse.y) : ship ? [ship.x, ship.y] : null;
            const cell = at ? hexAt(at[0], at[1]) : null;
            if (cell) give("mark", cell.col, cell.row);
          }
        }
      }
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright", "tab"].includes(k)) e.preventDefault();
      if (isDown) keys.add(k);
      else keys.delete(k);
    };
    const onBlur = () => {
      keys.clear();
      if (!over && !live && !watchingRef.current) setPaused(true);
    };
    const onHide = () => document.hidden && !over && !live && setPaused(true);
    const noMenu = (e: Event) => e.preventDefault();
    // Only a real change of size redraws the field: nothing on the page can push it about.
    function resize() {
      const size = `${el.clientWidth}x${el.clientHeight}`;
      if (size === sizeWas) return;
      sizeWas = size;
      screen3d?.resize();
      screen2d?.resize();
    }
    show(lookRef.current);
    raf = requestAnimationFrame(frame);
    addEventListener("keydown", onKey);
    addEventListener("keyup", onKey);
    addEventListener("blur", onBlur);
    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onHide);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("contextmenu", noMenu);
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
    if (el.parentElement) watcher?.observe(el.parentElement);
    wakeArcadeSound();
    connect();
    (window as unknown as { __siege?: unknown }).__siege = {
      get state() {
        return state;
      },
      game,
    };
    return () => {
      alive = false;
      clearTimeout(again);
      socket?.close();
      cancelAnimationFrame(raf);
      music.stop();
      release();
      screen3d?.dispose();
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
      removeEventListener("blur", onBlur);
      removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onHide);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("contextmenu", noMenu);
      watcher?.disconnect();
    };
  }, [run]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    saveFeedbackSettings({ ...loadFeedbackSettings(), sound: next });
    setArcadeSound(next);
    if (next) wakeArcadeSound();
  }
  function switchLook() {
    const next: Look = look === "3d" ? "flat" : "3d";
    setLook(next);
    saveLook(next);
  }

  const standing = chosen && build ? build.built.find((t) => t.col === chosen.col && t.row === chosen.row) : undefined;
  const nextIn = hud?.next ? Math.ceil(hud.next.inTicks / game.rate) : 0;
  const canBuild = !watching && !spectator && !ending && (commanderSeat < 0 || iCommand);
  const pilotUnderCommand = !watching && !spectator && !ending && commanderSeat >= 0 && !iCommand;
  return (
    <main className="arcade siege">
      <div className="arcade-cabinet">
        <div className="arcade-rail siege-rail">
          <div className="arcade-cell">
            <small>{watching ? "Watching" : live ? "Crew score" : "Score"}</small>
            <b className="arcade-score">{(hud?.score ?? 0).toLocaleString()}</b>
          </div>
          <div className="arcade-cell">
            <small>Multiplier</small>
            <b style={{ color: "#d8ff5a" }}>×{hud?.mult ?? 1}</b>
          </div>
          <span className="arcade-grow" />
          <div className="arcade-cell siege-wave">
            <small>{hud?.stage ?? "Get ready"}</small>
            <b>{hud?.next ? `Next in ${nextIn}s` : hud?.boss ? "Boss" : "Incoming"}</b>
          </div>
          <span className="arcade-grow" />
          <div className="arcade-cell right">
            <small>Gate</small>
            <b style={{ color: (hud?.lives ?? 20) > 5 ? "#7dffb0" : "#ff4d6d" }}>♥ {hud?.lives ?? 0}</b>
          </div>
          <div className="arcade-cell right">
            <small>Gold</small>
            <b style={{ color: "var(--gold)" }}>{hud?.gold ?? 0}</b>
          </div>
        </div>
        <div className="arcade-stage siege-stage">
          <canvas ref={glCanvas} className="siege-gl" aria-hidden="true" />
          <canvas ref={canvas} className="siege-flat" tabIndex={0} aria-label="Siege Storm: the field, with the gate in the middle and the roads coming in to it." />
          {hud?.boss && (
            <div className="siege-boss" aria-label={`${hud.boss.name}: ${Math.round(hud.boss.health / 10)}% left`}>
              <span style={{ width: `${hud.boss.health / 10}%` }} />
              <b>{hud.boss.name}</b>
            </div>
          )}
          {seats > 1 && hud && (
            <ol className="siege-crew" aria-label="The crew's scores">
              {hud.scores.map((n, s) => (
                <li key={s} style={{ color: SEAT_COLOURS[s] }}>
                  <span>{names[s] ?? `Ship ${s + 1}`}</span> {n.toLocaleString()}
                </li>
              ))}
            </ol>
          )}
          {hud?.banner && !ending && <div className="siege-banner">{hud.banner}</div>}
          {!!hud?.down && !ending && <div className="siege-down">Back in {hud.down}…</div>}
          {paused && !ending && (
            <section className="arcade-sheet" aria-label="Paused">
              <div className="arcade-card">
                <h2>Paused</h2>
                <ul className="arcade-controls">
                  {game.controls.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                  <li>Keys: 1–4 pick a tower, R builds it under your ship (or upgrades what's there), Enter sends the wave, Esc puts the tower down, V switches 3-D and flat.</li>
                  <li>Controller: A builds or upgrades under your ship, X picks the next tower, Y sends the wave.</li>
                  {commanderSeat >= 0 && <li>Commander: {iCommand ? "you" : names[commanderSeat]} place every tower (for a fifth less) and send the waves; a tap on an empty hex marks it for the pilots. Pilots: fly, shoot and fetch the gold; M marks the hex under the pointer.</li>}
                  {seats > 1 && <li>A crew: fly close to a crewmate and a beam joins you, burning whatever crosses it. Finish what a crewmate started for a crossfire, worth double.</li>}
                </ul>
                <div className="arcade-row">
                  <button type="button" className="primary" autoFocus onClick={() => setPaused(false)}>
                    Carry on
                  </button>
                  <button type="button" className="secondary" onClick={onLeave}>
                    Leave the game
                  </button>
                </div>
              </div>
            </section>
          )}
          {ending && (
            <section className="arcade-sheet" aria-label="Game over">
              <div className="arcade-card">
                <h2>{ending.isBest ? "A new best!" : "The gate has fallen"}</h2>
                <div className="arcade-final">{ending.score.toLocaleString()}</div>
                <dl className="arcade-stats">
                  <dt>Held to</dt>
                  <dd>{ending.wave}</dd>
                  {ending.scores.length > 1 &&
                    ending.scores.map((n, s) => (
                      <div key={s} style={{ display: "contents" }}>
                        <dt style={{ color: SEAT_COLOURS[s] }}>{names[s] ?? `Ship ${s + 1}`}</dt>
                        <dd>{n.toLocaleString()}</dd>
                      </div>
                    ))}
                  {!live && (
                    <>
                      <dt>Towers standing</dt>
                      <dd>{ending.towers}</dd>
                    </>
                  )}
                  <dt>Time</dt>
                  <dd>{ending.time}</dd>
                  {!live && !ending.watched && (
                    <>
                      <dt>Best here</dt>
                      <dd>{ending.best.toLocaleString()}</dd>
                    </>
                  )}
                </dl>
                <div className="arcade-row">
                  {!live && (
                    <button type="button" className="primary" autoFocus onClick={() => setRun((n) => n + 1)}>
                      {ending.watched ? "Watch another" : "Play again"}
                    </button>
                  )}
                  <button type="button" className={live ? "primary" : "secondary"} onClick={onLeave}>
                    {live ? "Leave the table" : "Change the rules"}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
        <div className="arcade-shop siege-shop">
          {pilotUnderCommand ? (
            <>
              <div className="arcade-cell">
                <small>{names[commanderSeat] ?? "The commander"} builds</small>
                <b>{touch ? "Fly, shoot, fetch the gold" : "Fly · M marks a hex for the crew"}</b>
              </div>
              <span className="arcade-grow" />
              <button type="button" className="arcade-btn item siege-flush" disabled={!hud?.bombs} title="Flush: clears every bullet, hurts what's near (Space)" onClick={() => flushRef.current()}>
                <b>Flush</b>
                <small>{hud?.bombs ?? 0}</small>
              </button>
            </>
          ) : !canBuild || !build ? (
            <>
              <div className="arcade-cell">
                <small>{spectator ? "At the table" : watching ? "The computer is flying" : "Siege Storm"}</small>
                <b>{spectator ? "Watching" : watching ? `A crew of ${seats}, at ${speed}×` : "—"}</b>
              </div>
              <span className="arcade-grow" />
              {watching && !live && !ending && (
                <>
                  {SPEEDS.map((n) => (
                    <button key={n} type="button" className="arcade-btn" aria-pressed={speed === n} onClick={() => setSpeed(n)}>
                      {n}×
                    </button>
                  ))}
                  <button type="button" className="arcade-btn buy" title="Fly the first ship yourself, from here" onClick={() => (setWatching(false), setSpeed(1))}>
                    Take over
                  </button>
                </>
              )}
            </>
          ) : standing ? (
            <>
              <div className="arcade-cell arcade-about">
                <small>
                  Level {standing.level} of {standing.maxLevel} · {standing.kills ?? 0} down
                </small>
                <b>{standing.label}</b>
              </div>
              <span className="arcade-grow" />
              <button type="button" className="arcade-btn buy" disabled={standing.upgrade === null || standing.upgrade > build.bank} onClick={() => orderRef.current("upgrade", standing.col, standing.row)}>
                {standing.upgrade === null ? "Fully upgraded" : `Upgrade · ${standing.upgrade}`}
              </button>
              <button
                type="button"
                className="arcade-btn"
                onClick={() => {
                  orderRef.current("sell", standing.col, standing.row);
                  setChosen(null);
                }}
              >
                Sell · {standing.sell}
              </button>
              <button type="button" className="arcade-btn" aria-label="Back to the towers" onClick={() => setChosen(null)}>
                ✕
              </button>
            </>
          ) : (
            <>
              {build.shop.map((item, i) => (
                <button key={item.key} type="button" className="arcade-btn item" data-tone={item.tone === "violet" ? "purple" : item.tone === "cyan" ? "teal" : item.tone} aria-pressed={pick === item.key} disabled={item.cost > build.bank && pick !== item.key} title={`${item.hint} (key ${i + 1})`} onClick={() => setPick(pick === item.key ? null : (item.key as SiegestormTower))}>
                  <ShopIcon kind={item.key} colour={TONE[item.tone] ?? "#fff"} />
                  <b>{item.label}</b>
                  <small>{item.cost}</small>
                </button>
              ))}
              {pick ? (
                <button type="button" className="arcade-btn item siege-send" title="Put the tower down and fly (Esc)" onClick={() => setPick(null)}>
                  <b>Fly</b>
                  <small>✕</small>
                </button>
              ) : (
                <button type="button" className="arcade-btn item siege-send" disabled={!hud?.next} title="Send the next wave now, for a gold a second not waited (Enter)" onClick={() => orderRef.current("send")}>
                  <b>Send</b>
                  <small>{hud?.next ? `+${hud.next.bonus}` : "—"}</small>
                </button>
              )}
              {!iCommand && (
                <button type="button" className="arcade-btn item siege-flush" disabled={!hud?.bombs} title="Flush: clears every bullet, hurts what's near (Space)" onClick={() => flushRef.current()}>
                  <b>Flush</b>
                  <small>{hud?.bombs ?? 0}</small>
                </button>
              )}
            </>
          )}
        </div>
        <div className="arcade-rail low siege-rail">
          <div className="arcade-cell siege-hint">
            <small>Siege Storm{live ? " · live" : ""}</small>
            <b>{iCommand && !pick ? (touch ? "You command: tap a hex to mark it" : "You command: click a hex to mark it") : pick ? (touch ? `Tap a hex for a ${pick}` : `Click a hex for a ${pick}`) : watching ? "Watch, or take over" : seats > 1 ? `A crew of ${seats}` : "Hold the gate"}</b>
          </div>
          <span className="arcade-grow" />
          <button type="button" className="arcade-btn" disabled={no3d} title={no3d ? "This device can't draw it in 3-D" : "3-D or flat (V)"} onClick={switchLook}>
            {look === "3d" ? "3D" : "Flat"}
          </button>
          {!live && (
            <button type="button" className="arcade-btn" onClick={() => !ending && setPaused((p) => !p)}>
              {paused ? "Carry on" : "Pause"}
            </button>
          )}
          <button type="button" className="arcade-btn" aria-pressed={sound} aria-label={sound ? "Turn sounds off" : "Turn sounds on"} onClick={toggleSound}>
            {sound ? "🔊" : "🔇"}
          </button>
        </div>
      </div>
    </main>
  );
}
