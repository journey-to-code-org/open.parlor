// Siege Storm, played in this browser: open.games' `siegestorm`, a twin-stick shooter over Tower of
// Ryan's hexes with Shitstorm's bosses. It has a table of its own, apart from the arcade table,
// because a seat's controls are both at once: sticks that are read every tick, and orders (build,
// upgrade, sell, send) carried out on the tick their number changes.
//
// Controls:
//   - Keyboard and mouse: WASD to fly, the mouse to aim, hold the button to fire. 1 to 4 pick a
//     tower; with one picked a click builds it on that hex (Esc puts it down). R builds the picked
//     tower on the hex under your ship, or upgrades the one there. Space flushes, Enter sends the
//     next wave, P pauses.
//   - Touch: a stick wherever the left thumb goes down, another for the right (it fires while
//     held). Pick a tower and tap a hex to build; tap a tower to upgrade or sell it.
//   - A controller: left stick flies, right stick aims and fires, a shoulder flushes, A builds or
//     upgrades under the ship, X picks the next tower, Y sends the wave, Start pauses. With a crew,
//     each controller after the first flies the next ship; the rest are computer pilots.
import { SIEGESTORM_NO_AIM, SIEGESTORM_SPEED, SIEGESTORM_TOWERS, recorder, siegestorm, type ArcadeBuild, type ArcadeView, type SiegestormInput, type SiegestormTower } from "@journey-to-code/games";
import { useEffect, useRef, useState } from "react";
import { loadFeedbackSettings, saveFeedbackSettings } from "../feedback/sounds";
import type { ArcadeRules } from "../storage";
import { loadArcadeBest, saveArcadeBest } from "../storage";
import { claimPad, connectedPads, padStickAt } from "../arcade/pad";
import { setArcadeSound, wakeArcadeSound } from "../arcade/sounds";
import { createShapestormMusic } from "../arcade/shapes/music";
import { ShopIcon } from "../arcade/tower/ShopIcon";
import { createSiegeScreen, hexAt, SEAT_COLOURS, type Overlay } from "./draw";
import { createSiegeSound } from "./sound";

interface Props {
  rules: ArcadeRules;
  seats: number;
  seed: number;
  /** The computer flies seat one, for watching. */
  watch?: boolean;
  onLeave: () => void;
}

interface Ending {
  score: number;
  wave: string;
  best: number;
  isBest: boolean;
  time: string;
  towers: number;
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
}

const WINGMAN = { skill: 0.75, sloppy: 0.04 };
const ACE = { skill: 1, sloppy: 0 };
const TONE: Record<string, string> = { blue: "#4fc3ff", cyan: "#5ff4ff", orange: "#ff9a3d", violet: "#b57bff" };
const clock = (ticks: number, rate: number) => `${Math.floor(ticks / rate / 60)}:${String(Math.floor(ticks / rate) % 60).padStart(2, "0")}`;
const coarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
/** A direction on the screen, as the game's aim: whole hundredths of a degree. */
const aimOf = (x: number, y: number) => (Math.round((Math.atan2(y, x) * 18000) / Math.PI) + 36000) % 36000;

export function SiegeTable({ rules, seats, seed, watch, onLeave }: Props) {
  const game = siegestorm;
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
  const flushRef = useRef<() => void>(() => {});
  const orderRef = useRef<(cmd: SiegestormInput["cmd"], col?: number, row?: number, kind?: SiegestormTower) => void>(() => {});
  const [touch] = useState(coarse);

  useEffect(() => {
    const el = canvas.current!;
    const normal = game.normalize(rules);
    const playing = run === 0 ? seed : Math.floor(Math.random() * 2 ** 31);
    const state = game.newGame(normal, seats, playing);
    const screen = createSiegeScreen(el);
    const sfx = createSiegeSound(game.view(state).field.width);
    const music = createShapestormMusic();
    const rec = recorder(game, seats);
    const release = claimPad();
    const me = 0;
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
    let hover: Overlay["hover"] = null;
    setEnding(null);
    setPaused(false);
    setPick(null);
    setChosen(null);

    const stepMs = 1000 / game.rate;
    const myShip = () => game.view(state).things.find((t) => t.kind === "ship" && t.seat === me);

    function give(cmd: SiegestormInput["cmd"], col = 0, row = 0, kind: SiegestormTower = "dart") {
      if (watch || over) return;
      order = { n: order.n + 1, cmd, col, row, kind };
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
      if (mouse && ship) {
        const [fx, fy] = screen.toField(mouse.x, mouse.y);
        if (mouse.down && !pickRef.current) aim = aimOf(fx - ship.x, fy - ship.y);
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
        if (press(9)) setPaused((p) => !p);
        if (pressed(4) || pressed(5) || pressed(6) || pressed(7)) bombNow = true;
        padWas[0] = pad.buttons.map((b) => b.pressed);
      }
      const input = game.input({ dx, dy, aim, bomb: bombNow || keys.has(" "), ...order });
      bombNow = false;
      return input;
    }

    /** A controller after the first flies the next ship. */
    function padSeat(seat: number): SiegestormInput | null {
      const pad = connectedPads()[seat];
      if (!pad) return null;
      const [mx, my] = padStickAt(pad, 0);
      const [ax, ay] = padStickAt(pad, 1);
      return game.input({ dx: mx * SIEGESTORM_SPEED, dy: my * SIEGESTORM_SPEED, aim: ax || ay ? aimOf(ax, ay) : SIEGESTORM_NO_AIM, bomb: pad.buttons.slice(4, 8).some((b) => b.pressed), n: state.seen[seat] ?? 0 });
    }

    function tick() {
      const inputs: SiegestormInput[] = [watch ? game.bot(state, 0, ACE) : read()];
      for (let seat = 1; seat < seats; seat++) inputs.push((watch ? null : padSeat(seat)) ?? game.bot(state, seat, WINGMAN));
      game.step(state, rec.tick(inputs));
      const view = game.view(state);
      screen.hear(view.events);
      sfx.hear(view.events, me);
      if (view.events.some((e) => e.kind === "die" && e.seat === me)) music.drop();
      if (view.over && !over) finish(view);
    }

    function finish(view: ArcadeView) {
      over = true;
      const sum = game.summary(state);
      const isBest = !watch && saveArcadeBest("siegestorm", rules, seats, sum.score);
      setEnding({ score: sum.score, wave: view.stage, best: loadArcadeBest("siegestorm", rules, seats), isBest, time: clock(sum.ticks, game.rate), towers: view.build?.built.length ?? 0 });
      music.set({ level: 1, heat: 0, playing: false });
    }

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(250, now - lastFrame);
      lastFrame = now;
      music.hold(pausedRef.current);
      if (!pausedRef.current && !over) {
        owed += dt;
        let n = 0;
        while (owed >= stepMs && n++ < 6) {
          owed -= stepMs;
          tick();
        }
        if (owed > stepMs * 6) owed = 0;
      }
      const view = game.view(state);
      const b = view.build!;
      const me0 = view.pilots[me]!;
      const stat = (key: string) => me0.stats.find((s) => s.key === key)?.value ?? 0;
      const wave = Number(/Wave (\d+)/.exec(view.stage)?.[1] ?? 0);
      music.set({ level: 1 + Math.floor(wave / 3), heat: Math.min(1, view.things.filter((t) => t.kind === "bullet").length / 120), playing: !over });
      const next: Hud = { score: view.score, gold: b.bank, lives: b.lives, mult: stat("mult"), bombs: stat("bombs"), stage: view.stage, banner: view.banner ?? "", boss: view.boss ?? null, next: b.next, down: stat("down") };
      const key = JSON.stringify({ ...next, next: next.next ? { w: next.next.wave, s: Math.ceil(next.next.inTicks / game.rate), b: next.next.bonus } : null });
      if (key !== hudKey) {
        hudKey = key;
        setHud(next);
      }
      const bk = JSON.stringify([b.bank, b.built.map((t) => [t.col, t.row, t.level]), b.shop.map((s) => s.cost)]);
      if (bk !== buildKey) {
        buildKey = bk;
        setBuild(b);
      }
      const picked = chosenRef.current;
      const standing = picked ? b.built.find((t) => t.col === picked.col && t.row === picked.row) : undefined;
      // Hovering a hex with a tower picked: green where it can go, red where it can't.
      let hov = hover;
      const kind = pickRef.current;
      if (kind && mouse) {
        const [fx, fy] = screen.toField(mouse.x, mouse.y);
        const cell = hexAt(fx, fy);
        hov = cell ? { ...cell, ok: !b.closed.includes(cell.row * b.cols + cell.col) && !b.built.some((t) => t.col === cell.col && t.row === cell.row), range: b.shop.find((s) => s.key === kind)!.range } : null;
      } else if (!kind) hov = null;
      hover = hov;
      const sticks: Overlay["sticks"] = [...fingers.values()].filter((f) => f.role !== "tap").map((f) => ({ x: f.x, y: f.y, nx: f.nx, ny: f.ny, colour: f.role === "move" ? "#4fc3ff" : "#ff5c7a" }));
      screen.draw(view, { hover: hov, picked: standing ? { col: standing.col, row: standing.row, range: standing.range } : null, sticks, me });
    }

    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    function down(e: PointerEvent) {
      wakeArcadeSound();
      const [x, y] = local(e);
      if (e.pointerType === "mouse") {
        mouse = { x, y, down: true };
        if (pickRef.current || e.button === 2) {
          const [fx, fy] = screen.toField(x, y);
          const cell = hexAt(fx, fy);
          if (cell) tapHex(cell.col, cell.row);
          mouse.down = false;
        }
        return;
      }
      el.setPointerCapture(e.pointerId);
      // Building, a touch is a tap on a hex; otherwise each thumb is a stick.
      const role = pickRef.current ? "tap" : [...fingers.values()].some((f) => f.role === "move") || x > el.clientWidth / 2 ? ([...fingers.values()].some((f) => f.role === "aim") ? "tap" : "aim") : "move";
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
        if (cell && (pickRef.current || game.view(state).build!.built.some((t) => t.col === cell.col && t.row === cell.row))) tapHex(cell.col, cell.row);
      }
    }
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const isDown = e.type === "keydown";
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea")) return;
      if (isDown) wakeArcadeSound();
      if (isDown && !e.repeat) {
        if (over && k === "enter") return setRun((n) => n + 1);
        if (k === "p") return setPaused((p) => !p);
        if (k === "escape") {
          if (pickRef.current || chosenRef.current) {
            setPick(null);
            setChosen(null);
          } else setPaused((p) => !p);
          return;
        }
        const n = Number(k);
        if (n >= 1 && n <= 4) {
          setPick(SIEGESTORM_TOWERS[n - 1]!);
          setChosen(null);
        }
        if (k === "q" || k === "tab") nextPick();
        if (k === "r") underShip(pickRef.current);
        if (k === "enter") give("send");
        if (k === "u" && chosenRef.current) give("upgrade", chosenRef.current.col, chosenRef.current.row);
      }
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright", "tab"].includes(k)) e.preventDefault();
      if (isDown) keys.add(k);
      else keys.delete(k);
    };
    const onBlur = () => {
      keys.clear();
      if (!over) setPaused(true);
    };
    const onHide = () => document.hidden && !over && setPaused(true);
    const noMenu = (e: Event) => e.preventDefault();
    const resize = () => screen.resize();
    resize();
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
    (window as unknown as { __siege?: unknown }).__siege = { state, game };
    return () => {
      cancelAnimationFrame(raf);
      music.stop();
      release();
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

  const standing = chosen && build ? build.built.find((t) => t.col === chosen.col && t.row === chosen.row) : undefined;
  const nextIn = hud?.next ? Math.ceil(hud.next.inTicks / game.rate) : 0;
  return (
    <main className="arcade siege">
      <div className="arcade-cabinet">
        <div className="arcade-rail">
          <div className="arcade-cell">
            <small>{watch ? "Watching" : "Score"}</small>
            <b className="arcade-score">{(hud?.score ?? 0).toLocaleString()}</b>
          </div>
          <div className="arcade-cell">
            <small>Multiplier</small>
            <b style={{ color: "#d8ff5a" }}>×{hud?.mult ?? 1}</b>
          </div>
          <span className="arcade-grow" />
          <div className="arcade-cell" style={{ alignItems: "center" }}>
            <small>{hud?.stage ?? "Get ready"}</small>
            <b>{hud?.next ? `Wave ${hud.next.wave} in ${nextIn}s` : hud?.boss ? hud.boss.name : "Incoming"}</b>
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
        {hud?.boss && (
          <div className="siege-boss" aria-label={`${hud.boss.name}: ${Math.round(hud.boss.health / 10)}% left`}>
            <span style={{ width: `${hud.boss.health / 10}%` }} />
            <b>{hud.boss.name}</b>
          </div>
        )}
        <div className="arcade-stage">
          <canvas ref={canvas} tabIndex={0} aria-label="Siege Storm: the field, with the gate in the middle and the roads coming in to it." />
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
                  <li>Keys: 1–4 pick a tower, R builds it under your ship (or upgrades what's there), Enter sends the wave, Esc puts the tower down.</li>
                  <li>Controller: A builds or upgrades under your ship, X picks the next tower, Y sends the wave.</li>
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
                  <dt>Towers standing</dt>
                  <dd>{ending.towers}</dd>
                  <dt>Time</dt>
                  <dd>{ending.time}</dd>
                  <dt>Best here</dt>
                  <dd>{ending.best.toLocaleString()}</dd>
                </dl>
                <div className="arcade-row">
                  <button type="button" className="primary" autoFocus onClick={() => setRun((n) => n + 1)}>
                    Play again
                  </button>
                  <button type="button" className="secondary" onClick={onLeave}>
                    Change the rules
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
        {build && !ending && !watch && (
          <div className="arcade-shop siege-shop">
            {standing ? (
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
                {pick && touch && (
                  <button type="button" className="arcade-btn" onClick={() => setPick(null)}>
                    Fly
                  </button>
                )}
                <button type="button" className="arcade-btn item siege-send" disabled={!hud?.next} title="Send the next wave now, for a gold a second not waited (Enter)" onClick={() => orderRef.current("send")}>
                  <b>Send</b>
                  <small>{hud?.next ? `+${hud.next.bonus}` : "—"}</small>
                </button>
                <button type="button" className="arcade-btn item siege-flush" disabled={!hud?.bombs} title="Flush: clears every bullet, hurts what's near (Space)" onClick={() => flushRef.current()}>
                  <b>Flush</b>
                  <small>{hud?.bombs ?? 0}</small>
                </button>
              </>
            )}
          </div>
        )}
        <div className="arcade-rail low">
          <div className="arcade-cell">
            <small>Siege Storm</small>
            <b>{pick ? (touch ? `Tap a hex for a ${pick}` : `Click a hex for a ${pick} · Esc to fly`) : seats > 1 ? `A crew of ${seats}` : "Hold the gate"}</b>
          </div>
          <span className="arcade-grow" />
          {Array.from({ length: seats }, (_, s) => (
            <span key={s} className="siege-seat" style={{ background: SEAT_COLOURS[s] }} title={s === 0 ? "You" : `Ship ${s + 1}`} />
          ))}
          <button type="button" className="arcade-btn" onClick={() => !ending && setPaused((p) => !p)}>
            {paused ? "Carry on" : "Pause"}
          </button>
          <button type="button" className="arcade-btn" aria-pressed={sound} aria-label={sound ? "Turn sounds off" : "Turn sounds on"} onClick={toggleSound}>
            {sound ? "🔊" : "🔇"}
          </button>
        </div>
      </div>
    </main>
  );
}
