// Riftrunner: Skyrift's ship and raiders, flown on rails in the manner of the 80s arcade shooters,
// seen from high behind and to one side. Five stages, each a run down a corridor of rock, ice,
// lava or steel, with a boss at the end. The rules and the scene are in game.ts, the courses in
// course.ts, the ground in floor.ts, the models of the course in parts.ts, the display in hud.ts.
// The controls and the sound are Skyrift's (../skyrift/input.ts, ../skyrift/sound.ts), and so are
// the pictures (public/skyrift/), apart from the title art in public/riftrunner/.
import ActionButton from "@open-parlor/ui/zubra-ui/action-button.zb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TextureLoader, type Texture } from "three";
import { Controls, type Device } from "../skyrift/input";
import { closeSound, getMix, pauseSound, play, setMix, startMusic, stopMusic, tickEngine, wakeSound, type Mix } from "../skyrift/sound";
import { STAGES, type Stage } from "./course";
import { DT, Game, QUALITY, type Art, type Quality, type Score, type View } from "./game";
import { drawHud } from "./hud";
import "../skyrift/skyrift.css";
import "./riftrunner.css";

const SAVE_AT = "riftrunner:save";
interface Save { reached: number; best: Record<string, number>; quality: Quality; invert: boolean; view: View }
function loadSave(): Save {
  const fresh: Save = { reached: 0, best: {}, quality: matchMedia("(pointer: coarse)").matches ? "low" : "medium", invert: false, view: "iso" };
  try {
    const kept = JSON.parse(localStorage.getItem(SAVE_AT) ?? "null") as Partial<Save> | null;
    if (!kept) return fresh;
    return {
      reached: Math.max(0, Math.min(STAGES.length - 1, Number(kept.reached) || 0)),
      best: kept.best && typeof kept.best === "object" ? kept.best : {},
      quality: kept.quality && kept.quality in QUALITY ? kept.quality : fresh.quality,
      invert: kept.invert === true,
      view: kept.view === "chase" ? "chase" : "iso",
    };
  } catch {
    return fresh;
  }
}
function keep(s: Save) {
  try { localStorage.setItem(SAVE_AT, JSON.stringify(s)); } catch { /* not kept */ }
}

type Mode = "title" | "stages" | "help" | "loading" | "brief" | "play" | "paused" | "won" | "dead";

const sky = () => `${import.meta.env.BASE_URL}skyrift/`;
const own = () => `${import.meta.env.BASE_URL}riftrunner/`;
const loader = new TextureLoader();
const cache = new Map<string, Promise<Texture | null>>();
function picture(name: string): Promise<Texture | null> {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(sky() + name).then((t) => t, () => null);
    cache.set(name, p);
  }
  return p;
}
async function artFor(s: Stage): Promise<Art> {
  const [skyArt, rock, hull, fire, smoke] = await Promise.all([s.sky, s.rock, "tex-hull.jpg", "fx-fire.jpg", "fx-smoke.jpg"].map(picture));
  const copy = (t: Texture | null | undefined) => t?.clone() ?? null;
  return { sky: copy(skyArt), rock: copy(rock), hull: copy(hull), fire: copy(fire), smoke: copy(smoke) };
}

export function Riftrunner({ onLeave }: { onLeave: () => void }) {
  const [save, setSave] = useState<Save>(loadSave);
  const saveRef = useRef(save);
  saveRef.current = save;
  const update = (s: Save) => { setSave(s); keep(s); };
  const [mode, setMode] = useState<Mode>("title");
  const modeRef = useRef<Mode>(mode);
  modeRef.current = mode;
  const [stage, setStage] = useState<Stage>(STAGES[0]!);
  const [result, setResult] = useState<Score | null>(null);
  const [mix, setMixState] = useState<Mix>(getMix);
  const volume = (which: keyof Mix, value: number) => { const now = { ...getMix(), [which]: value }; setMix(now); setMixState(now); };
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const controls = useMemo(() => new Controls(), []);
  const touchRoll = useRef(0);
  const [device, setDevice] = useState<Device>(() => (matchMedia("(pointer: coarse)").matches ? "touch" : "keys"));
  const [run, setRun] = useState(0);
  const query = useMemo(() => new URLSearchParams(location.search), []);

  const index = STAGES.findIndex((s) => s.id === stage.id);
  const next = STAGES[index + 1];

  const go = useCallback((s: Stage) => {
    wakeSound();
    setStage(s);
    setResult(null);
    setMode("loading");
    setRun((n) => n + 1);
  }, []);

  // `?stage=canyon` goes straight to a stage, for trying one.
  useEffect(() => {
    const wanted = STAGES.find((s) => s.id === query.get("stage"));
    if (wanted) go(wanted);
  }, [query, go]);

  // The game: made when a stage is loaded, stepped sixty times a second, drawn every frame.
  useEffect(() => {
    if (run === 0) return;
    const canvas = canvasRef.current, hud = hudRef.current, box = stageRef.current;
    if (!canvas || !hud || !box) return;
    let live = true, frame = 0;
    let game: Game | null = null;
    const hudCtx = hud.getContext("2d")!;
    const fit = () => {
      const w = box.clientWidth, h = box.clientHeight;
      const dpr = Math.min(2, devicePixelRatio || 1) * QUALITY[saveRef.current.quality].scale;
      game?.resize(w, h, dpr);
      const hd = Math.min(2, devicePixelRatio || 1);
      hud.width = Math.round(w * hd);
      hud.height = Math.round(h * hd);
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(box);
    void artFor(stage).then((art) => {
      if (!live) return;
      try {
        game = new Game(canvas, stage, art, saveRef.current.quality);
      } catch {
        setMode("title");
        return;
      }
      game.invert = saveRef.current.invert;
      game.view = saveRef.current.view;
      if (query.get("debug")) (window as unknown as { riftrunner?: Game }).riftrunner = game;
      gameRef.current = game;
      fit();
      setMode(query.get("stage") ? "play" : "brief");
      startMusic(stage.biome, () => {
        const g = gameRef.current;
        if (!g) return 0;
        return Math.min(1, g.targets().length / 4 + (g.boss ? 0.5 : 0.1));
      });
      let last = performance.now(), owed = 0;
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const g = game!;
        const m = modeRef.current;
        if (m === "play") {
          owed += dt;
          for (let n = 0; owed >= DT && n < 6; n++, owed -= DT) {
            const input = controls.read();
            if (touchRoll.current) input.roll = touchRoll.current;
            g.step(input);
            play(g.sounds);
            for (const s of g.sounds) if (s.type === "hurt") controls.rumble(Math.min(1, s.much / 20), 140);
          }
          if (owed > DT * 6) owed = 0;
          tickEngine(g.speed, g.state === "flying", g.incoming < 2, g.hull < 30);
          if (g.over && modeRef.current === "play") {
            if (g.state === "won") {
              const s = saveRef.current, i = STAGES.findIndex((x) => x.id === stage.id);
              update({ ...s, reached: Math.max(s.reached, Math.min(STAGES.length - 1, i + 1)), best: { ...s.best, [stage.id]: Math.max(s.best[stage.id] ?? 0, g.score.points) } });
            }
            setResult({ ...g.score, best: Math.max(saveRef.current.best[stage.id] ?? 0, g.score.points) });
            setMode(g.state === "won" ? "won" : "dead");
          }
        } else controls.read();
        g.draw(m === "play" ? dt : m === "brief" ? dt * 0.25 : 0);
        drawHud(hudCtx, g, hud.width, hud.height, (hud.width / Math.max(1, box.clientWidth)) * (box.clientWidth < 600 ? 0.85 : 1), controls.device === "touch");
      };
      frame = requestAnimationFrame(loop);
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      watcher.disconnect();
      stopMusic();
      game?.dispose();
      gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  useEffect(() => {
    const box = stageRef.current;
    if (!box) return;
    controls.onDevice = setDevice;
    const detach = controls.attach(box);
    const hidden = () => { if (document.hidden) setMode((m) => (m === "play" ? "paused" : m)); };
    document.addEventListener("visibilitychange", hidden);
    return () => { detach(); document.removeEventListener("visibilitychange", hidden); closeSound(); };
  }, [controls]);

  const toggleView = useCallback(() => {
    const s = saveRef.current, view: View = s.view === "iso" ? "chase" : "iso";
    update({ ...s, view });
    if (gameRef.current) gameRef.current.view = view;
  }, []);

  useEffect(() => {
    controls.menu = mode !== "play";
    controls.mouseSteer = false;
    controls.onPause = () => setMode((m) => (m === "play" ? "paused" : m === "paused" ? "play" : m));
    controls.onCamera = toggleView;
    controls.onConfirm = () => {
      if (mode === "title") go(STAGES[save.reached]!);
      else if (mode === "brief" || mode === "paused") { wakeSound(); setMode("play"); }
      else if (mode === "won") go(next ?? STAGES[0]!);
      else if (mode === "dead") go(stage);
    };
    pauseSound(mode === "paused" || mode === "help" || mode === "title" || mode === "stages");
    if (gameRef.current) gameRef.current.invert = save.invert;
  }, [mode, save, controls, go, stage, next, toggleView]);

  const toTitle = () => { setRun(0); gameRef.current = null; setMode("title"); stopMusic(); };

  // Thumbs: a stick on the left wherever the thumb lands; fire, missile and roll on the right.
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const [nub, setNub] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const stickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    controls.touched(); wakeSound();
    e.currentTarget.setPointerCapture(e.pointerId);
    stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    const b = e.currentTarget.getBoundingClientRect();
    setNub({ x: e.clientX - b.left, y: e.clientY - b.top, dx: 0, dy: 0 });
  };
  const stickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stick.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y, far = Math.hypot(dx, dy), k = far > 50 ? 50 / far : 1;
    controls.touch.x = Math.max(-1, Math.min(1, dx / 50));
    controls.touch.y = Math.max(-1, Math.min(1, dy / 50));
    setNub((now) => now && { ...now, dx: dx * k, dy: dy * k });
  };
  const stickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null; controls.touch.x = 0; controls.touch.y = 0; setNub(null);
  };
  const hold = (button: "fire" | "missile" | "boost") => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); controls.touched(); wakeSound(); controls.touch[button] = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); },
    onPointerUp: () => { controls.touch[button] = false; },
    onPointerCancel: () => { controls.touch[button] = false; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const rollButton = {
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); controls.touched(); touchRoll.current = controls.touch.x < -0.2 ? -1 : 1; },
    onPointerUp: () => { touchRoll.current = 0; },
    onPointerCancel: () => { touchRoll.current = 0; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const fullScreen = () => {
    const page = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else { void (page.requestFullscreen?.() ?? page.webkitRequestFullscreen?.()); void (screen.orientation as ScreenOrientation & { lock?: (way: string) => Promise<void> }).lock?.("landscape").catch(() => {}); }
    } catch { /* not allowed here */ }
  };

  const settings = (
    <div className="sky__settings">
      <label>Picture
        <select value={save.quality} onChange={(e) => update({ ...save, quality: e.target.value as Quality })}>
          <option value="low">Fast</option><option value="medium">Good</option><option value="high">Best</option>
        </select>
      </label>
      <label>View
        <select value={save.view} onChange={(e) => { const view = e.target.value as View; update({ ...save, view }); if (gameRef.current) gameRef.current.view = view; }}>
          <option value="iso">High, from the side</option><option value="chase">Behind the ship</option>
        </select>
      </label>
      <label><input type="checkbox" checked={save.invert} onChange={(e) => update({ ...save, invert: e.target.checked })} /> Invert up and down</label>
      <label>Music <input type="range" min="0" max="1" step="0.05" value={mix.music} onChange={(e) => volume("music", Number(e.target.value))} /></label>
      <label>Effects <input type="range" min="0" max="1" step="0.05" value={mix.sfx} onChange={(e) => volume("sfx", Number(e.target.value))} /></label>
    </div>
  );

  const touch = device === "touch" && mode === "play";
  const flying = mode === "play" || mode === "paused" || mode === "brief" || mode === "won" || mode === "dead" || mode === "loading";
  const time = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

  return (
    <div className="sky rift">
      <div className="sky__stage" ref={stageRef}>
        <canvas className="sky__view" ref={canvasRef} style={{ visibility: run && mode !== "loading" ? "visible" : "hidden" }} />
        <canvas className="sky__hud" ref={hudRef} style={{ visibility: mode === "play" || mode === "paused" ? "visible" : "hidden" }} />
        {(mode === "play" || mode === "paused") && (
          <>
            <button type="button" className="sky__corner" aria-label="Pause" onClick={() => setMode(mode === "play" ? "paused" : "play")}>II</button>
            <button type="button" className="sky__corner sky__corner--2" aria-label="Change view" onClick={toggleView}>👁</button>
            <button type="button" className="sky__corner sky__corner--3" aria-label="Full screen" onClick={fullScreen}>⛶</button>
          </>
        )}

        {!flying && (
          <div className="sky__title rift__title" style={{ backgroundImage: `url(${own()}keyart.jpg), url(${sky()}keyart.jpg)` }}>
            <div className="sky__sheet sky__sheet--title">
              {mode === "title" && (
                <>
                  <h1 className="rift__name">RIFTRUNNER</h1>
                  <p className="sky__lede">Skyrift on rails. Dive down trenches and through asteroid fields, thread the holes in blast doors, slip under beams, lock on to everything in front of you and let the missiles go. A boss waits at the end of every run.</p>
                  <div className="sky__buttons">
                    <ActionButton onClick={() => go(STAGES[save.reached]!)}>{save.reached ? `Carry on: ${STAGES[save.reached]!.name}` : "Launch"}</ActionButton>
                    <ActionButton variant="outline" onClick={() => setMode("stages")}>Stages</ActionButton>
                    <ActionButton variant="outline" onClick={() => setMode("help")}>Controls and settings</ActionButton>
                    <ActionButton variant="outline" onClick={onLeave}>Back to the parlor</ActionButton>
                  </div>
                </>
              )}
              {mode === "stages" && (
                <>
                  <h2>Stages</h2>
                  <ol className="sky__missions">
                    {STAGES.map((s, i) => (
                      <li key={s.id}>
                        <span><b>{i + 1}. {s.name}</b><small>{s.place} · {s.bossName}{save.best[s.id] ? ` · best ${save.best[s.id]}` : ""}</small></span>
                        <button type="button" disabled={i > save.reached} onClick={() => go(s)}>{i > save.reached ? "Locked" : "Fly"}</button>
                      </li>
                    ))}
                  </ol>
                  <ActionButton variant="outline" onClick={() => setMode("title")}>Back</ActionButton>
                </>
              )}
              {mode === "help" && (
                <>
                  <h2>Controls</h2>
                  <ul className="sky__keys">
                    <li><span><kbd>W A S D</kbd> <small>or arrows</small></span><span>Up, down, left and right</span></li>
                    <li><span><kbd>Space</kbd></span><span>Guns</span></li>
                    <li><span><kbd>F</kbd></span><span>Missiles: whatever is in front of you locks on by itself; press to fire at every lock</span></li>
                    <li><span><kbd>Q E</kbd></span><span>Barrel roll: a dash aside that shrugs off bolts and breaks missile locks</span></li>
                    <li><span><kbd>Shift</kbd> <kbd>X</kbd></span><span>Faster, slower</span></li>
                    <li><span><kbd>C</kbd></span><span>High view or behind the ship</span></li>
                    <li><span><kbd>Esc</kbd></span><span>Pause</span></li>
                    <li><span><kbd>Controller</kbd></span><span>Left stick flies, RT guns, LT missiles, bumpers roll, B faster, Y slower</span></li>
                  </ul>
                  <p className="sky__small">The gauge beside the ship is your height. It lights up where the hole in the next wall is, and marks the next beam in red. The line under the ship and its shadow show where it is over the ground.</p>
                  {settings}
                  <ActionButton variant="outline" onClick={() => setMode("title")}>Back</ActionButton>
                </>
              )}
            </div>
          </div>
        )}

        {mode === "loading" && <div className="sky__sheet"><p className="sky__lede">Loading {stage.name}…</p></div>}
        {mode === "brief" && (
          <div className="sky__sheet sky__sheet--low">
            <small className="sky__step">Stage {index + 1} of {STAGES.length}</small>
            <h2>{stage.name}</h2>
            <small>{stage.place}</small>
            <p className="sky__lede">{stage.brief}</p>
            <div className="sky__buttons">
              <ActionButton onClick={() => { wakeSound(); setMode("play"); }}>Go</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Back</ActionButton>
            </div>
          </div>
        )}
        {mode === "paused" && (
          <div className="sky__sheet">
            <h2>Paused</h2>
            {settings}
            <div className="sky__buttons">
              <ActionButton onClick={() => setMode("play")}>Carry on</ActionButton>
              <ActionButton variant="outline" onClick={() => go(stage)}>Start the stage again</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Quit to the title</ActionButton>
            </div>
          </div>
        )}
        {(mode === "won" || mode === "dead") && result && (
          <div className="sky__sheet">
            <h2>{mode === "won" ? (next ? "Stage clear" : "The fleet is broken") : "Out of ships"}</h2>
            {mode === "won" && !next && <p className="sky__lede">The reactor is gone and the flagship with it. Halveth's skies are clear.</p>}
            <dl className="sky__tally">
              <div><dt>Score</dt><dd>{result.points}</dd></div>
              <div><dt>Best</dt><dd>{result.best}</dd></div>
              <div><dt>Kills</dt><dd>{result.kills}</dd></div>
              <div><dt>Rings</dt><dd>{result.rings}</dd></div>
              <div><dt>Time</dt><dd>{time(result.time)}</dd></div>
              <div><dt>Hits</dt><dd>{result.accuracy}%</dd></div>
            </dl>
            <div className="sky__buttons">
              {mode === "won" && next && <ActionButton onClick={() => go(next)}>Next: {next.name}</ActionButton>}
              {mode === "won" && !next && <ActionButton onClick={() => go(STAGES[0]!)}>Fly it all again</ActionButton>}
              {mode === "dead" && <ActionButton onClick={() => go(stage)}>Try again</ActionButton>}
              <ActionButton variant="outline" onClick={toTitle}>Title</ActionButton>
            </div>
          </div>
        )}
      </div>
      {touch && (
        <div className="sky__pad">
          <div className="sky__stick" onPointerDown={stickDown} onPointerMove={stickMove} onPointerUp={stickUp} onPointerCancel={stickUp}>
            {!nub && <span className="sky__hint">Fly</span>}
            {nub && <span className="sky__ring" style={{ left: nub.x, top: nub.y }}><i style={{ transform: `translate(${nub.dx}px, ${nub.dy}px)` }} /></span>}
          </div>
          <div className="sky__thumbs">
            <button type="button" className="sky__b sky__b--boost" {...rollButton}>ROLL</button>
            <button type="button" className="sky__b sky__b--missile" {...hold("missile")}>MSL</button>
            <button type="button" className="sky__b sky__b--brake" {...hold("boost")}>FAST</button>
            <button type="button" className="sky__b sky__b--fire" {...hold("fire")}>FIRE</button>
          </div>
        </div>
      )}
    </div>
  );
}
