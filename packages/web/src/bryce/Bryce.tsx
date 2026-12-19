// Bryce's Lunch Break: a sniper game for Bryce, who loves pasta and pizza. Someone keeps going
// after his lunch, and he's up on the shelf with the rifle: rats in the stockroom, birds and
// raccoons out front, live garden gnomes down the road, samsquatches across the holler and
// something with red eyes at the bridge. The rules are game.ts, the places levels.ts, the
// drawing draw.ts with its lighting pass in light-gl.ts, the display hud.ts, the sound sound.ts.
// The art and sound were made with Gemini and Grok (claude/bryce-sniper.md), in public/bryce/.
import ActionButton from "@open-parlor/ui/zubra-ui/action-button.zb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ATLAS, type Who } from "./atlas";
import { makeMask, Painter, type Art, type View } from "./draw";
import { DIFFICULTIES, difficulty, type DifficultyId } from "./difficulty";
import { DT, Game, W, type Input, type Mood } from "./game";
import { drawHud } from "./hud";
import { LEVELS, RANKS, type Level } from "./levels";
import { closeSound, getMix, pauseSound, play, quietWeather, setMix, startMusic, stopMusic, wakeSound, weather, type Mix } from "./sound";
import "./bryce.css";

const SAVE_AT = "bryce:save";
type Picture = "best" | "good" | "fast" | "flat";
interface Save { reached: number; best: Record<string, number>; stars: Record<string, number>; picture: Picture; tilt: boolean; feel: number; diff: DifficultyId }
function loadSave(): Save {
  const fresh: Save = { reached: 0, best: {}, stars: {}, picture: matchMedia("(pointer: coarse)").matches ? "fast" : "good", tilt: false, feel: 1, diff: "normal" };
  try {
    const k = JSON.parse(localStorage.getItem(SAVE_AT) ?? "null") as Partial<Save> | null;
    if (!k) return fresh;
    return {
      reached: Math.max(0, Math.min(LEVELS.length - 1, Number(k.reached) || 0)),
      best: k.best && typeof k.best === "object" ? k.best : {},
      stars: k.stars && typeof k.stars === "object" ? k.stars : {},
      picture: k.picture && ["best", "good", "fast", "flat"].includes(k.picture) ? k.picture : fresh.picture,
      tilt: k.tilt === true,
      feel: typeof k.feel === "number" ? Math.max(0.4, Math.min(2.5, k.feel)) : 1,
      diff: difficulty(k.diff).id,
    };
  } catch { return fresh; }
}
/** On a phone, ask for the whole screen, on its side, when a place starts (a tap is needed for it,
 * and iPhones say no to both: the tip to turn the phone covers that). */
function bigScreen() {
  if (!matchMedia("(pointer: coarse)").matches || document.fullscreenElement) return;
  const el = document.documentElement;
  void el.requestFullscreen?.({ navigationUI: "hide" })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape"))
    .catch(() => { /* not allowed here */ });
}
function leaveBigScreen() { if (document.fullscreenElement) void document.exitFullscreen().catch(() => { /* fine */ }); }
function keep(s: Save) { try { localStorage.setItem(SAVE_AT, JSON.stringify(s)); } catch { /* not kept */ } }

const RES: Record<Picture, number> = { best: 1, good: 0.8, fast: 0.6, flat: 0.75 };
const art = (f: string) => `${import.meta.env.BASE_URL}bryce/art/${f}`;

function image(src: string) {
  return new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.decoding = "async"; i.onload = () => ok(i); i.onerror = no; i.src = src; });
}
let sheetsP: Promise<Record<Who, HTMLImageElement>> | null = null;
function sheets() {
  sheetsP ??= Promise.all((Object.keys(ATLAS) as Who[]).map(async (w) => [w, await image(art(ATLAS[w].src))] as const)).then((all) => Object.fromEntries(all) as Record<Who, HTMLImageElement>);
  return sheetsP;
}
let maskP: Promise<ReturnType<typeof makeMask>> | null = null;

type Mode = "title" | "levels" | "help" | "loading" | "brief" | "play" | "paused" | "won" | "lost";

interface Result { food: number; diff: string; points: number; best: number; accuracy: number; kills: number; bites: number; longest: number; stars: number; rank: string; penalties: number }

export function Bryce({ onLeave }: { onLeave: () => void }) {
  const [save, setSave] = useState<Save>(loadSave);
  const saveRef = useRef(save);
  saveRef.current = save;
  const update = (s: Save) => { setSave(s); keep(s); };
  const [mode, setMode] = useState<Mode>("title");
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [level, setLevel] = useState<Level>(LEVELS[0]!);
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [mix, setMixState] = useState<Mix>(getMix);
  const [touch, setTouch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [scopeOn, setScopeOn] = useState(false);
  const volume = (which: keyof Mix, value: number) => { const now = { ...getMix(), [which]: value }; setMix(now); setMixState(now); };
  const query = useMemo(() => new URLSearchParams(location.search), []);

  const stageRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const flatRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);

  // What the hands are doing, read every step.
  const hands = useRef({ aim: { x: W / 2, y: 600 }, scoped: false, toggled: false, breath: false, fire: false, mag: 3, keys: new Set<string>(), locked: false });
  const viewRef = useRef<View>({ cx: W / 2, cy: 500, scale: 1, w: 1, h: 1 });

  const index = LEVELS.findIndex((l) => l.id === level.id);
  const next = LEVELS[index + 1];

  const go = useCallback((l: Level) => {
    wakeSound();
    bigScreen();
    setLevel(l);
    setResult(null);
    setMode("loading");
    setRun((n) => n + 1);
  }, []);

  useEffect(() => {
    const wanted = LEVELS.find((l) => l.id === query.get("level"));
    if (wanted) go(wanted);
  }, [query, go]);

  // The title has its own tune.
  useEffect(() => {
    if (mode === "title" || mode === "levels" || mode === "help") { if (run === 0) startMusic("title"); }
  }, [mode, run]);

  // ---------- The game: made when a level loads, stepped at sixty a second ----------
  useEffect(() => {
    if (run === 0) return;
    const glCanvas = glRef.current, flatCanvas = flatRef.current, hud = hudRef.current, box = stageRef.current;
    if (!glCanvas || !flatCanvas || !hud || !box) return;
    let live = true, frame = 0;
    let painter: Painter | null = null;
    let lighter: import("./light-gl").Lighter | null = null;
    const paint = document.createElement("canvas");
    const hudCtx = hud.getContext("2d")!;
    let images: { pano: HTMLImageElement; sheets: Record<Who, HTMLImageElement> } | null = null;
    let mood: { mood: Mood; until: number } = { mood: level.lunch, until: 3 };
    let hint = "";
    const flat = saveRef.current.picture === "flat" || query.has("flat");

    const fit = () => {
      const w = box.clientWidth, h = box.clientHeight;
      const dpr = Math.min(2, devicePixelRatio || 1) * RES[saveRef.current.picture];
      const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
      paint.width = pw; paint.height = ph;
      flatCanvas.width = pw; flatCanvas.height = ph;
      lighter?.resize(pw, ph);
      const hd = Math.min(2, devicePixelRatio || 1);
      hud.width = Math.round(w * hd); hud.height = Math.round(h * hd);
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(box);

    void (async () => {
      const [pano, sh] = await Promise.all([image(art(`${level.art}.webp`)), sheets()]);
      if (!live) return;
      maskP ??= Promise.resolve(makeMask(sh));
      const mask = await maskP;
      images = { pano, sheets: sh };
      const game = new Game(level, Math.floor(Math.random() * 1e6) + 1, mask, difficulty(query.get("diff") ?? saveRef.current.diff));
      if (query.get("debug")) Object.assign(window as object, { bryce: game, bryceHands: hands.current });
      gameRef.current = game;
      painter = new Painter(images as Art, level);
      if (!flat) {
        try {
          const m = await import("./light-gl");
          if (m.canLight()) lighter = new m.Lighter(glCanvas, paint, level);
        } catch { lighter = null; }
      }
      if (!live) { lighter?.dispose(); return; }
      painter.flat = !lighter;
      glCanvas.style.visibility = lighter ? "visible" : "hidden";
      flatCanvas.style.visibility = lighter ? "hidden" : "visible";
      fit();
      hands.current.aim = { x: (level.food[0] + 0.12) * W, y: level.food[1] * 1000 - 60 };
      hands.current.scoped = false; hands.current.toggled = false; hands.current.mag = level.mag;
      setScopeOn(false);
      startMusic(level.music);
      setMode(query.get("level") ? "play" : "brief");
      hint = touch ? "Drag to aim · SCOPE to look · FIRE to shoot" : "Right mouse (or Z) for the scope · click to shoot · Shift holds your breath";
      const hintUntil = 7;

      let last = performance.now(), owed = 0;
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const m = modeRef.current;
        const hd = hands.current;
        const v = viewRef.current;
        const scoped = hd.scoped || hd.toggled;
        pollPad(hd, dt, v);
        if (m === "play") {
          // Keys and sticks move the aim.
          const speed = (scoped ? 260 / hd.mag : 700) * dt * saveRef.current.feel;
          const k = hd.keys;
          if (k.has("ArrowLeft") || k.has("KeyA")) hd.aim.x -= speed;
          if (k.has("ArrowRight") || k.has("KeyD")) hd.aim.x += speed;
          if (k.has("ArrowUp") || k.has("KeyW")) hd.aim.y -= speed;
          if (k.has("ArrowDown") || k.has("KeyS")) hd.aim.y += speed;
          hd.aim.x = Math.max(0, Math.min(W, hd.aim.x)); hd.aim.y = Math.max(0, Math.min(1000, hd.aim.y));
          owed += dt;
          for (let n = 0; owed >= DT && n < 6; n++, owed -= DT) {
            const input: Input = { aim: hd.aim, scoped, breath: hd.breath || k.has("ShiftLeft") || k.has("ShiftRight"), fire: hd.fire };
            hd.fire = false;
            game.step(input);
            for (const e of game.events) {
              if (e.t === "sound") play(e.name, e.at ?? 0, e.gain ?? 1);
              if (e.t === "bryce") mood = { mood: e.mood, until: game.time + (e.mood === "fire" ? 0.35 : e.mood === "breath" ? 0.2 : 1.4) };
            }
            painter!.take(game.events);
            game.events = [];
          }
          if (owed > DT * 6) owed = 0;
          weather(game.wind(), level.weather === "rain");
          if (game.over) {
            const s = game.score, acc = game.accuracy;
            const kept = game.bites / game.food;
            const stars = game.over === "won" ? (kept >= 1 && acc >= 60 ? 3 : kept >= 0.5 ? 2 : 1) : 0;
            const rank = RANKS[Math.max(0, Math.min(RANKS.length - 1, Math.floor((s.points / (level.par * game.diff.points)) * RANKS.length)))]!;
            const sv = saveRef.current;
            if (game.over === "won") {
              update({ ...sv, reached: Math.max(sv.reached, Math.min(LEVELS.length - 1, index + 1)), best: { ...sv.best, [level.id]: Math.max(sv.best[level.id] ?? 0, s.points) }, stars: { ...sv.stars, [level.id]: Math.max(sv.stars[level.id] ?? 0, stars) } });
              play("win", 0.3);
            }
            setResult({ food: game.food, diff: game.diff.name, points: s.points, best: Math.max(sv.best[level.id] ?? 0, s.points), accuracy: acc, kills: s.kills, bites: game.bites, longest: s.longest, stars, rank, penalties: s.penalties });
            setMode(game.over);
            quietWeather();
          }
        } else if (m === "brief") {
          game.events = [];
        }
        // The camera.
        const w = paint.width, h = paint.height;
        const base = Painter.base(w, h);
        if (game.cam) {
          const k = Math.min(1, game.cam.age / (game.cam.dur * 0.7));
          const e = k * k * (3 - 2 * k);
          v.cx = game.aimed.x + (game.cam.x - game.aimed.x) * e; v.cy = game.aimed.y + (game.cam.y - game.aimed.y) * e;
          v.scale = base * Math.max(4, hd.mag * 1.6);
        } else if (scoped && m === "play") {
          v.cx = game.aimed.x; v.cy = game.aimed.y; v.scale = base * hd.mag;
        } else {
          v.scale = base * 1.04;
          const hw = w / 2 / v.scale, hh = h / 2 / v.scale;
          const want = Math.max(hw, Math.min(W - hw, v.cx + Math.max(0, Math.abs(hd.aim.x - v.cx) - hw * 0.6) * Math.sign(hd.aim.x - v.cx)));
          v.cx += (want - v.cx) * Math.min(1, dt * 6);
          v.cx = Math.max(hw, Math.min(W - hw, v.cx));
          v.cy = Math.max(hh, Math.min(1000 - hh, hd.aim.y));
          if (hh >= 500) v.cy = 500;
        }
        v.w = w; v.h = h;
        const t = game.time;
        const ctx = (lighter ? paint : flatCanvas).getContext("2d")!;
        painter!.draw(ctx, game, v, m === "play" ? dt * game.slow : m === "brief" ? dt * 0.3 : 0, t);
        if (lighter) lighter.render(painter!.lights(game, v, t), game.flash, t);
        // The HUD is drawn at the HUD's own resolution.
        const hv: View = { ...v, w: hud.width, h: hud.height, scale: v.scale * (hud.width / w) };
        if (game.time > mood.until && mood.mood !== "aim") mood = { mood: scoped ? "aim" : "peek", until: Infinity };
        drawHud(hudCtx, game, hv, { scoped: scoped && m === "play", mag: hd.mag, bryce: images!.sheets.bryce, props: images!.sheets.props, mood: mood.mood, touch: touchRef.current, hint: m === "play" && game.time < hintUntil ? hint : "" });
      };
      frame = requestAnimationFrame(loop);
    })();

    return () => {
      live = false;
      cancelAnimationFrame(frame);
      watcher.disconnect();
      lighter?.dispose();
      quietWeather();
      gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const touchRef = useRef(touch);
  touchRef.current = touch;

  // ---------- Hands: mouse, keys, touch, tilt ----------
  useEffect(() => {
    const box = stageRef.current;
    if (!box) return;
    const hd = hands.current;
    const toPainting = (clientX: number, clientY: number) => {
      const r = box.getBoundingClientRect(), v = viewRef.current;
      const px = (clientX - r.left) * (v.w / r.width), py = (clientY - r.top) * (v.h / r.height);
      return { x: v.cx + (px - v.w / 2) / v.scale, y: v.cy + (py - v.h / 2) / v.scale };
    };
    const scopedNow = () => hd.scoped || hd.toggled;
    const setScope = (on: boolean) => {
      const was = scopedNow();
      hd.scoped = on;
      if (scopedNow() !== was) { play("scope"); setScopeOn(scopedNow()); }
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const down = e.type === "keydown";
      if (down && !e.repeat) {
        if (e.code === "Escape" || e.code === "KeyP") { setMode((m) => (m === "play" ? "paused" : m === "paused" ? "play" : m)); e.preventDefault(); return; }
        if (modeRef.current === "play") {
          if (e.code === "Space") { hd.fire = true; e.preventDefault(); }
          if (e.code === "KeyZ" || e.code === "KeyE" || e.code === "KeyQ") { hd.toggled = !hd.toggled; play("scope"); setScopeOn(scopedNow()); }
          if (e.code === "Equal" || e.code === "NumpadAdd" || e.code === "KeyR") hd.mag = Math.min(6, hd.mag + 0.5);
          if (e.code === "Minus" || e.code === "NumpadSubtract" || e.code === "KeyF") hd.mag = Math.max(2, hd.mag - 0.5);
        }
        if (e.code === "Enter" && (modeRef.current === "brief" || modeRef.current === "paused")) { wakeSound(); setMode("play"); }
      }
      if (down) hd.keys.add(e.code); else hd.keys.delete(e.code);
      if (modeRef.current === "play" && /^(Arrow|Space)/.test(e.code)) e.preventDefault();
      if (down) setTouch(false);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || modeRef.current !== "play") return;
      const v = viewRef.current, r = box.getBoundingClientRect(), k = v.w / r.width;
      if (scopedNow() || document.pointerLockElement === box) {
        hd.aim.x += (e.movementX * k / v.scale) * saveRef.current.feel * 0.9;
        hd.aim.y += (e.movementY * k / v.scale) * saveRef.current.feel * 0.9;
      } else hd.aim = toPainting(e.clientX, e.clientY);
      hd.aim.x = Math.max(0, Math.min(W, hd.aim.x)); hd.aim.y = Math.max(0, Math.min(1000, hd.aim.y));
    };
    const press = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || modeRef.current !== "play") return;
      setTouch(false);
      wakeSound();
      if (e.button === 0 && e.type === "pointerdown") hd.fire = true;
      if (e.button === 2) {
        const on = e.type === "pointerdown";
        setScope(on);
        try { if (on) void box.requestPointerLock?.(); else if (document.pointerLockElement) document.exitPointerLock(); } catch { /* not allowed here */ }
      }
    };
    const wheel = (e: WheelEvent) => { if (modeRef.current !== "play") return; e.preventDefault(); hd.mag = Math.max(2, Math.min(6, hd.mag - Math.sign(e.deltaY) * 0.5)); };
    const noMenu = (e: Event) => { if (modeRef.current === "play") e.preventDefault(); };
    const blur = () => { hd.keys.clear(); hd.scoped = false; hd.breath = false; setScopeOn(hd.toggled); if (modeRef.current === "play") setMode("paused"); };
    const hidden = () => { if (document.hidden) blur(); };
    // Thumbs: drag anywhere on the scene to aim.
    let drag: { id: number; x: number; y: number } | null = null;
    const tdown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || modeRef.current !== "play") return;
      setTouch(true); wakeSound();
      if ((e.target as HTMLElement).closest("button")) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const tmove = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      const v = viewRef.current, r = box.getBoundingClientRect(), k = v.w / r.width;
      const gain = (scopedNow() ? 1.3 : 1.6) * saveRef.current.feel;
      hd.aim.x = Math.max(0, Math.min(W, hd.aim.x + ((e.clientX - drag.x) * k / v.scale) * gain));
      hd.aim.y = Math.max(0, Math.min(1000, hd.aim.y + ((e.clientY - drag.y) * k / v.scale) * gain));
      drag.x = e.clientX; drag.y = e.clientY;
    };
    const tup = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null; };
    // Tilt: the phone is the scope.
    let tiltWas: { b: number; g: number } | null = null;
    const tilt = (e: DeviceOrientationEvent) => {
      if (!saveRef.current.tilt || modeRef.current !== "play" || e.beta == null || e.gamma == null) { tiltWas = null; return; }
      const land = Math.abs(screen.orientation?.angle ?? 0) === 90;
      const b = land ? e.gamma : e.beta, g = land ? e.beta * Math.sign(screen.orientation?.angle ?? 90) : e.gamma;
      if (tiltWas) {
        const v = viewRef.current;
        const per = (scopedNow() ? 9 : 22) / Math.max(0.0001, v.scale / Painter.base(v.w, v.h));
        hd.aim.x = Math.max(0, Math.min(W, hd.aim.x + (g - tiltWas.g) * per * 6));
        hd.aim.y = Math.max(0, Math.min(1000, hd.aim.y - (b - tiltWas.b) * per * 6));
      }
      tiltWas = { b, g };
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", press);
    box.addEventListener("pointerdown", tdown);
    window.addEventListener("pointermove", tmove);
    window.addEventListener("pointerup", tup);
    window.addEventListener("pointercancel", tup);
    box.addEventListener("wheel", wheel, { passive: false });
    box.addEventListener("contextmenu", noMenu);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("deviceorientation", tilt);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", press);
      box.removeEventListener("pointerdown", tdown);
      window.removeEventListener("pointermove", tmove);
      window.removeEventListener("pointerup", tup);
      window.removeEventListener("pointercancel", tup);
      box.removeEventListener("wheel", wheel);
      box.removeEventListener("contextmenu", noMenu);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("deviceorientation", tilt);
      closeSound();
    };
  }, []);

  useEffect(() => {
    pauseSound(mode === "paused" || mode === "help");
    if (mode !== "play" && document.pointerLockElement) document.exitPointerLock();
  }, [mode]);

  const toTitle = () => { setRun(0); gameRef.current = null; setMode("title"); stopMusic(); startMusic("title"); };

  const askTilt = async (on: boolean) => {
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (on && D.requestPermission) { try { if ((await D.requestPermission()) !== "granted") return; } catch { return; } }
    update({ ...saveRef.current, tilt: on });
  };

  const thumbs = {
    scope: () => { const hd = hands.current; hd.toggled = !hd.toggled; play("scope"); setScopeOn(hd.scoped || hd.toggled); },
    fire: (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); wakeSound(); hands.current.fire = true; },
    breath: (on: boolean) => (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); hands.current.breath = on; },
    zoom: (by: number) => (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); const hd = hands.current; hd.mag = Math.max(2, Math.min(6, hd.mag + by)); },
  };

  const settings = (
    <div className="bry__settings">
      <label>Picture
        <select value={save.picture} onChange={(e) => update({ ...save, picture: e.target.value as Picture })}>
          <option value="best">Best</option><option value="good">Good</option><option value="fast">Fast</option><option value="flat">Flat (no lighting)</option>
        </select>
      </label>
      <label>Aim speed <input type="range" min="0.4" max="2.5" step="0.1" value={save.feel} onChange={(e) => update({ ...save, feel: Number(e.target.value) })} /></label>
      <label><input type="checkbox" checked={save.tilt} onChange={(e) => void askTilt(e.target.checked)} /> Aim by tilting the phone</label>
      <label>Music <input type="range" min="0" max="1" step="0.05" value={mix.music} onChange={(e) => volume("music", Number(e.target.value))} /></label>
      <label>Effects <input type="range" min="0" max="1" step="0.05" value={mix.sfx} onChange={(e) => volume("sfx", Number(e.target.value))} /></label>
    </div>
  );

  const diffNow = difficulty(save.diff);
  const picker = (restart?: boolean) => (
    <div className="bry__diff" role="radiogroup" aria-label="Difficulty">
      <div className="bry__diffs">
        {DIFFICULTIES.map((d) => (
          <button key={d.id} type="button" role="radio" aria-checked={d.id === save.diff} className={d.id === save.diff ? "is-on" : ""}
            onClick={() => { if (d.id === save.diff) return; update({ ...saveRef.current, diff: d.id }); if (restart) go(level); }}>{d.name}</button>
        ))}
      </div>
      <p className="bry__small">{diffNow.blurb}</p>
    </div>
  );

  const playing = mode === "play" || mode === "paused" || mode === "brief" || mode === "won" || mode === "lost" || mode === "loading";
  const stars = (n: number) => <span className="bry__stars">{[0, 1, 2].map((i) => (i < n ? "★" : <i key={i}>★</i>))}</span>;

  return (
    <div className="bry">
      <div className="bry__stage" ref={stageRef}>
        <canvas className="bry__view" ref={glRef} style={{ visibility: "hidden" }} />
        <canvas className="bry__view" ref={flatRef} style={{ visibility: "hidden" }} />
        <canvas className="bry__hud" ref={hudRef} style={{ visibility: mode === "play" || mode === "paused" ? "visible" : "hidden" }} />
        {(mode === "play" || mode === "paused") && (
          <button type="button" className="bry__corner" aria-label="Pause" onClick={() => setMode(mode === "play" ? "paused" : "play")}>II</button>
        )}

        {!playing && (
          <div className="bry__title" style={{ backgroundImage: `url(${art("keyart.webp")})` }}>
            <div className="bry__sheet bry__sheet--title">
              {mode === "title" && (
                <>
                  <h1 className="bry__name">Bryce's Lunch Break<small>a sniper game, with sauce</small></h1>
                  <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "center", paddingBottom: 26 }}>
                    <p className="bry__lede">Somebody keeps going after Bryce's lunch. He's up on the shelf with the rifle. Rats in the stockroom, gulls and raccoons out front, live garden gnomes down the road, samsquatches across the holler, and something with red eyes at the bridge.</p>
                    {picker()}
                    <div className="bry__buttons">
                      <ActionButton onClick={() => go(LEVELS[save.reached]!)}>{save.reached ? `Carry on: ${LEVELS[save.reached]!.name}` : "Start"}</ActionButton>
                      <ActionButton variant="outline" onClick={() => setMode("levels")}>Places</ActionButton>
                      <ActionButton variant="outline" onClick={() => setMode("help")}>Controls and settings</ActionButton>
                      <ActionButton variant="outline" onClick={() => { leaveBigScreen(); onLeave(); }}>Back to the parlor</ActionButton>
                    </div>
                  </div>
                </>
              )}
              {mode === "levels" && (
                <div className="bry__sheet" style={{ position: "relative", background: "rgba(18,10,6,0.82)", borderRadius: 14, margin: "auto 0" }}>
                  <h2>The places</h2>
                  {picker()}
                  <ol className="bry__levels">
                    {LEVELS.map((l, i) => (
                      <li key={l.id}>
                        <img src={art(`${l.art}.webp`)} alt="" loading="lazy" />
                        <span><b>{i + 1}. {l.name}</b><small>{l.place}{save.best[l.id] ? ` · best ${save.best[l.id]!.toLocaleString()}` : ""}</small>{save.stars[l.id] ? stars(save.stars[l.id]!) : null}</span>
                        <button type="button" disabled={i > save.reached} onClick={() => go(l)}>{i > save.reached ? "Locked" : "Go"}</button>
                      </li>
                    ))}
                  </ol>
                  <ActionButton variant="outline" onClick={() => setMode("title")}>Back</ActionButton>
                </div>
              )}
              {mode === "help" && (
                <div className="bry__sheet" style={{ position: "relative", background: "rgba(18,10,6,0.86)", borderRadius: 14, margin: "auto 0" }}>
                  <h2>Controls</h2>
                  <ul className="bry__keys">
                    <li><span><kbd>Mouse</kbd></span><span>Aim. Hold the right button for the scope; left click shoots; the wheel zooms</span></li>
                    <li><span><kbd>Shift</kbd></span><span>Hold your breath: the scope goes steady for a few seconds</span></li>
                    <li><span><kbd>Z</kbd> <kbd>Space</kbd></span><span>Scope on and off; shoot</span></li>
                    <li><span><kbd>W A S D</kbd> <kbd>R F</kbd></span><span>Aim without a mouse; zoom in and out</span></li>
                    <li><span><kbd>Controller</kbd></span><span>Left stick aims, LT scope, RT shoots, A holds your breath, bumpers zoom</span></li>
                    <li><span><kbd>Phone</kbd></span><span>Drag to aim, SCOPE, FIRE and BREATH buttons; or tilt the phone to aim</span></li>
                  </ul>
                  <p className="bry__small">The red marks under the crosshair show where the bullet lands at that many metres, wind and all: put the mark for the distance on the target. The number at the bottom of the scope is how far away whatever's under the crosshair is. Don't shoot the store cat, or the plain garden statues.</p>
                  {settings}
                  <ActionButton variant="outline" onClick={() => setMode("title")}>Back</ActionButton>
                </div>
              )}
            </div>
          </div>
        )}

        {mode === "loading" && <div className="bry__sheet"><p className="bry__lede">Setting the table: {level.name}…</p></div>}
        {mode === "brief" && (
          <div className="bry__sheet bry__sheet--low">
            <small>Place {index + 1} of {LEVELS.length} · {level.place}</small>
            <h2>{level.name}</h2>
            <p className="bry__lede">{level.brief}</p>
            {picker(true)}
            <div className="bry__buttons">
              <ActionButton onClick={() => { wakeSound(); setMode("play"); }}>Go</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Back</ActionButton>
            </div>
          </div>
        )}
        {mode === "paused" && (
          <div className="bry__sheet">
            <h2>Paused</h2>
            <p className="bry__small">Difficulty: {diffNow.name}. To change it, start this place again from the title or the places list.</p>
            {settings}
            <div className="bry__buttons">
              <ActionButton onClick={() => { wakeSound(); setMode("play"); }}>Carry on</ActionButton>
              <ActionButton variant="outline" onClick={() => go(level)}>Start this place again</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Quit to the title</ActionButton>
            </div>
          </div>
        )}
        {(mode === "won" || mode === "lost") && result && (
          <div className="bry__sheet">
            <h2>{mode === "won" ? (next ? "Lunch is saved" : "Bryce eats in peace") : "They ate it all"}</h2>
            {mode === "won" && stars(result.stars)}
            <div className="bry__rank">{result.rank}</div>
            <dl className="bry__tally">
              <div><dt>Score</dt><dd>{result.points.toLocaleString()}</dd></div>
              <div><dt>Best</dt><dd>{result.best.toLocaleString()}</dd></div>
              <div><dt>Hits</dt><dd>{result.accuracy}%</dd></div>
              <div><dt>Got</dt><dd>{result.kills}</dd></div>
              <div><dt>Longest</dt><dd>{result.longest} m</dd></div>
              <div><dt>Lunch left</dt><dd>{Math.max(0, result.bites)} of {result.food}</dd></div>
              <div><dt>Difficulty</dt><dd>{result.diff}</dd></div>
            </dl>
            {result.penalties > 0 && <p className="bry__small">{result.penalties === 1 ? "One shot went somewhere it shouldn't have." : `${result.penalties} shots went where they shouldn't have.`}</p>}
            {mode === "won" && !next && <p className="bry__lede">The rats, the gulls, the gnomes, the samsquatches and the thing at the bridge, all seen off. Bryce finishes his spaghetti.</p>}
            <div className="bry__buttons">
              {mode === "won" && next && <ActionButton onClick={() => go(next)}>Next: {next.name}</ActionButton>}
              {mode === "won" && !next && <ActionButton onClick={() => go(LEVELS[0]!)}>Start again from the stockroom</ActionButton>}
              {mode === "lost" && <ActionButton onClick={() => go(level)}>Try again</ActionButton>}
              <ActionButton variant="outline" onClick={() => go(level)}>{mode === "won" ? "Play this place again" : "Same place, fresh plate"}</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Title</ActionButton>
            </div>
          </div>
        )}
        {mode === "play" && touch && (
          <div className="bry__pad">
            <div className="bry__zoom">
              <button type="button" className="bry__b" onPointerDown={thumbs.zoom(-0.5)} aria-label="Zoom out">−</button>
              <button type="button" className="bry__b" onPointerDown={thumbs.zoom(0.5)} aria-label="Zoom in">+</button>
            </div>
            <div className="bry__thumbs">
              <button type="button" className="bry__b" aria-pressed={scopeOn} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); thumbs.scope(); }}>SCOPE</button>
              <button type="button" className="bry__b" onPointerDown={thumbs.breath(true)} onPointerUp={thumbs.breath(false)} onPointerCancel={thumbs.breath(false)} onPointerLeave={thumbs.breath(false)}>BREATH</button>
              <span />
              <button type="button" className="bry__b bry__b--fire" onPointerDown={thumbs.fire}>FIRE</button>
            </div>
          </div>
        )}
        {mode === "play" && touch && <div className="bry__turn bry__turn--on" key={run}>Tip: turn the phone on its side for the whole view</div>}
      </div>
    </div>
  );
}

/** A controller: left stick aims, LT scope, RT fires, A holds breath, bumpers zoom, Start pauses. */
const padWas: Record<number, boolean> = {};
function pollPad(hd: { aim: { x: number; y: number }; scoped: boolean; breath: boolean; fire: boolean; mag: number }, dt: number, v: View) {
  const pads = navigator.getGamepads?.() ?? [];
  for (const p of pads) {
    if (!p) continue;
    const dead = (x: number) => (Math.abs(x) < 0.15 ? 0 : x);
    const speed = (hd.scoped ? 300 : 800) * dt / Math.max(1, v.scale / Painter.base(v.w, v.h) / 2);
    hd.aim.x = Math.max(0, Math.min(W, hd.aim.x + dead(p.axes[0] ?? 0) * speed + dead(p.axes[2] ?? 0) * speed * 0.3));
    hd.aim.y = Math.max(0, Math.min(1000, hd.aim.y + dead(p.axes[1] ?? 0) * speed + dead(p.axes[3] ?? 0) * speed * 0.3));
    const b = (i: number) => p.buttons[i]?.pressed ?? false;
    const edge = (i: number) => { const now = b(i), was = padWas[i] ?? false; padWas[i] = now; return now && !was; };
    if ((p.buttons[6]?.value ?? 0) > 0.3) hd.scoped = true; else if (padWas[106]) hd.scoped = false;
    padWas[106] = (p.buttons[6]?.value ?? 0) > 0.3;
    if (edge(7)) hd.fire = true;
    hd.breath = b(0);
    if (edge(4)) hd.mag = Math.max(2, hd.mag - 0.5);
    if (edge(5)) hd.mag = Math.min(6, hd.mag + 0.5);
    break;
  }
}
