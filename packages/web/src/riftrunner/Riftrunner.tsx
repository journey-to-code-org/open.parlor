// Riftrunner: Skyrift's ship and raiders, flown on rails in the manner of the 80s arcade shooters,
// seen from right behind the ship (or, if chosen, from high to one side). Five stages, each a run down a corridor of rock, ice,
// lava or steel, with a boss at the end. The rules and the scene are in game.ts, the courses in
// course.ts, the ground in floor.ts, the models of the course in parts.ts, the display in hud.ts.
// The controls and the sound are Skyrift's (../skyrift/input.ts, ../skyrift/sound.ts), and so are
// the pictures (public/skyrift/), apart from the title art in public/riftrunner/.
// Flown together through the parlor's meets (rift-<code>, Skyrift's Flight in ../skyrift/net.ts); the
// leaderboard is the server's riftrunner.ts, reached through board.ts.
import ActionButton from "@open-parlor/ui/zubra-ui/action-button.zb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TextureLoader, type Texture } from "three";
import { ShareQr } from "../ShareQr";
import { NO_INPUT } from "../skyrift/game";
import { Controls, type Device } from "../skyrift/input";
import { cleanCode, Flight, newCode } from "../skyrift/net";
import { loadName, saveName } from "../storage";
import { fetchBoard, sendRun, type Board, type Sent } from "./board";
import { closeSound, getMix, pauseSound, play, setMix, startMusic, stopMusic, tickEngine, wakeSound, type Mix } from "../skyrift/sound";
import { STAGES, type Stage } from "./course";
import { DT, Game, QUALITY, type Art, type Crew, type Input, type Quality, type Score, type View } from "./game";
import { drawHud } from "./hud";
import "../skyrift/skyrift.css";
import "./riftrunner.css";

const SAVE_AT = "riftrunner:save";
interface Save { reached: number; best: Record<string, number>; quality: Quality; invert: boolean; view: View; mouse: boolean }
function loadSave(): Save {
  const fresh: Save = { reached: 0, best: {}, quality: matchMedia("(pointer: coarse)").matches ? "low" : "medium", invert: false, view: "chase", mouse: true };
  try {
    const kept = JSON.parse(localStorage.getItem(SAVE_AT) ?? "null") as Partial<Save> | null;
    if (!kept) return fresh;
    return {
      reached: Math.max(0, Math.min(STAGES.length - 1, Number(kept.reached) || 0)),
      best: kept.best && typeof kept.best === "object" ? kept.best : {},
      quality: kept.quality && kept.quality in QUALITY ? kept.quality : fresh.quality,
      invert: kept.invert === true,
      // The camera behind the ship is the default now; the high one is kept only by someone who chose it since.
      view: (kept as { camera?: View }).camera === "iso" ? "iso" : "chase",
      mouse: kept.mouse !== false,
    };
  } catch {
    return fresh;
  }
}
function keep(s: Save) {
  try { localStorage.setItem(SAVE_AT, JSON.stringify({ ...s, camera: s.view })); } catch { /* not kept */ }
}

type Mode = "title" | "stages" | "help" | "together" | "leaders" | "loading" | "brief" | "play" | "paused" | "won" | "dead";

/** The flight being got ready, as this device sees it. */
interface Lobby { code: string; host: boolean; hostId: number; stage: string; flying: boolean; members: [number, string][]; error: string }
/** The link that brings someone into a flight. */
const joinLink = (code: string) => `${location.origin}${location.pathname}?riftrunner=join&code=${code}`;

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
  const [result, setResult] = useState<(Score & { crew: string[] | null; crewPoints: number }) | null>(null);
  // The leaderboard: what was sent, and the board it went on (or the one being looked at).
  const [sent, setSent] = useState<Sent | "sending" | "unsent">("unsent");
  const [board, setBoard] = useState<Board | null | "loading">(null);
  const [boardPick, setBoardPick] = useState<{ stage: string; crew: boolean }>({ stage: "all", crew: false });
  const [name, setName] = useState(() => loadName() || "");
  // Flying together.
  const flightRef = useRef<Flight | null>(null);
  const crewRef = useRef<Crew | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const lobbyRef = useRef<Lobby | null>(null);
  lobbyRef.current = lobby;
  const pendingJump = useRef<number | null>(null);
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
  const [joining, setJoining] = useState(() => cleanCode(query.get("code") ?? ""));

  const index = STAGES.findIndex((s) => s.id === stage.id);
  const next = STAGES[index + 1];

  const go = useCallback((s: Stage, crew: Crew | null = null) => {
    wakeSound();
    crewRef.current = crew;
    setStage(s);
    setResult(null);
    setSent("unsent");
    setMode("loading");
    setRun((n) => n + 1);
  }, []);

  // `?stage=canyon` goes straight to a stage, for trying one.
  useEffect(() => {
    const wanted = STAGES.find((s) => s.id === query.get("stage"));
    if (wanted) go(wanted);
    else if (query.get("riftrunner") === "join") setMode("together");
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
        game = new Game(canvas, stage, art, saveRef.current.quality, crewRef.current);
        if (pendingJump.current !== null) { game.jumpTo(pendingJump.current); pendingJump.current = null; }
      } catch {
        setMode("title");
        return;
      }
      game.invert = saveRef.current.invert;
      game.view = saveRef.current.view;
      if (query.get("debug")) (window as unknown as { riftrunner?: Game }).riftrunner = game;
      gameRef.current = game;
      fit();
      // Together there's no briefing to sit on: the others are already going.
      setMode(query.get("stage") || crewRef.current ? "play" : "brief");
      startMusic(stage.biome, () => {
        const g = gameRef.current;
        if (!g) return 0;
        return Math.min(1, g.targets().length / 4 + (g.boss ? 0.5 : 0.1));
      });
      let last = performance.now(), owed = 0, steps = 0;
      const crew = crewRef.current;
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const g = game!;
        const m = modeRef.current;
        // Flown with others, the game never stops: a menu leaves the ship flying straight on.
        if (m === "play" || (crew && (m === "paused" || m === "help"))) {
          owed += dt;
          for (let n = 0; owed >= DT && n < 6; n++, owed -= DT) {
            const input: Input = m === "play" ? controls.read() : { ...NO_INPUT };
            // With a mouse, the ship goes where it points.
            if (m === "play" && controls.device === "mouse") { const at = controls.mouseAt(); if (at) input.aim = { x: at.x, y: -at.y }; }
            if (touchRoll.current && m === "play") input.roll = touchRoll.current;
            g.step(input);
            if (crew) {
              const f = flightRef.current;
              if (g.outbox.length) { f?.send({ t: "ev", e: g.outbox }); g.outbox = []; }
              if (++steps % 4 === 0) f?.send(g.netState());
            }
            play(g.sounds);
            for (const s of g.sounds) if (s.type === "hurt") controls.rumble(Math.min(1, s.much / 20), 140);
          }
          if (owed > DT * 6) owed = 0;
          tickEngine(g.speed, g.state === "flying", g.incoming < 2, g.hull < 30);
          if (g.over && modeRef.current !== "won" && modeRef.current !== "dead") {
            if (g.state === "won" && !crew) {
              const s = saveRef.current, i = STAGES.findIndex((x) => x.id === stage.id);
              update({ ...s, reached: Math.max(s.reached, Math.min(STAGES.length - 1, i + 1)), best: { ...s.best, [stage.id]: Math.max(s.best[stage.id] ?? 0, g.score.points) } });
            }
            const names = crew ? [crew.pilots.get(crew.me) ?? "Pilot", ...[...g.wings.values()].map((w) => w.name)] : null;
            setResult({ ...g.score, best: Math.max(saveRef.current.best[stage.id] ?? 0, g.score.points), crew: names, crewPoints: g.crewPoints });
            setMode(g.state === "won" ? "won" : "dead");
            // A stage flown to its end goes on the board: alone, or the crew's together (sent by the host).
            if (g.state === "won" && (!crew || crew.host === crew.me)) post(stage.id, { ...g.score }, names, g.crewPoints);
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
    const hidden = () => { if (document.hidden && !crewRef.current) setMode((m) => (m === "play" ? "paused" : m)); };
    document.addEventListener("visibilitychange", hidden);
    return () => { detach(); document.removeEventListener("visibilitychange", hidden); closeSound(); flightRef.current?.close(); };
  }, [controls]);

  // ---------- The leaderboard ----------

  const showBoard = useCallback((stageId: string, crew: boolean) => {
    setBoardPick({ stage: stageId, crew });
    setBoard("loading");
    void fetchBoard(stageId, crew).then(setBoard);
  }, []);
  const post = (stageId: string, score: Score, crew: string[] | null, crewPoints: number, as = loadName()) => {
    if (!as.trim()) { setSent("unsent"); showBoard(stageId, crew !== null); return; }
    setSent("sending");
    void sendRun({ stage: stageId, name: as.trim(), score: crew ? crewPoints : score.points, kills: score.kills, time: score.time, ...(crew ? { crew } : {}) }).then((r) => {
      setSent(r);
      showBoard(stageId, crew !== null);
    });
  };

  // ---------- Flying together ----------

  const members = (f: Flight): [number, string][] => [...f.members].sort((a, b) => a[0] - b[0]);
  const crewFor = (f: Flight, l: Lobby): Crew => ({ me: f.me, host: l.host ? f.me : l.hostId, pilots: new Map(f.members) });
  const backToLobby = () => {
    setRun(0); gameRef.current = null; crewRef.current = null; stopMusic();
    setLobby((x) => x && { ...x, flying: false });
    setMode("together");
  };
  const connect = async (code: string, host: boolean) => {
    flightRef.current?.close();
    const who = name.trim() || "Pilot";
    if (name.trim()) saveName(name.trim());
    const f = new Flight(code, who, "rift");
    flightRef.current = f;
    setLobby({ code, host, hostId: host ? 0 : -1, stage: STAGES[Math.min(saveRef.current.reached, STAGES.length - 1)]!.id, flying: false, members: [], error: "" });
    f.onMembers = () => setLobby((l) => l && { ...l, members: members(f) });
    f.onClose = (why) => setLobby((l) => l && { ...l, error: why });
    f.onJoin = (id) => {
      const l = lobbyRef.current, g = gameRef.current;
      g?.addWing(id, f.members.get(id) ?? "Pilot");
      if (!l?.host) return;
      f.send({ t: "lobby", stage: l.stage, flying: l.flying }, id);
      // Someone joining a flight already going goes straight in, where the crew is.
      if (l.flying && g) f.send({ t: "start", stage: l.stage, z: Math.round(g.pos.z) }, id);
    };
    f.onLeft = (id) => {
      gameRef.current?.removeWing(id);
      const l = lobbyRef.current;
      if (l && !l.host && id === l.hostId) {
        backToLobby();
        setLobby((x) => x && { ...x, error: "The host left, so the flight is over." });
      }
    };
    f.onMessage = (from, m) => {
      const l = lobbyRef.current;
      if (!l) return;
      if (m.t === "p") { gameRef.current?.netReceive(from, m); return; }
      if (m.t === "ev") { for (const e of (m.e as Record<string, unknown>[]) ?? []) gameRef.current?.netReceive(from, e); return; }
      if (l.host) return;
      if (m.t === "lobby") { setLobby((x) => x && { ...x, hostId: from, stage: String(m.stage), flying: m.flying === true }); return; }
      if (m.t === "start") {
        const place = STAGES.find((x) => x.id === m.stage) ?? STAGES[0]!;
        const now: Lobby = { ...l, hostId: from, stage: place.id, flying: true };
        setLobby(now);
        lobbyRef.current = now;
        pendingJump.current = typeof m.z === "number" ? m.z : null;
        go(place, crewFor(f, now));
        return;
      }
      if (m.t === "land") backToLobby();
    };
    try {
      await f.open();
      if (host) setLobby((l) => l && { ...l, hostId: f.me });
    } catch (e) {
      setLobby((l) => l && { ...l, error: e instanceof Error ? e.message : "Couldn't reach the parlor." });
    }
  };
  const hostSays = (change: Partial<Lobby>) => {
    const l = lobbyRef.current, f = flightRef.current;
    if (!l || !f || !l.host) return;
    const now = { ...l, ...change };
    setLobby(now);
    lobbyRef.current = now;
    f.send({ t: "lobby", stage: now.stage, flying: now.flying });
  };
  const takeOff = (stageId = lobbyRef.current?.stage) => {
    const l = lobbyRef.current, f = flightRef.current;
    if (!l || !f || !l.host || !stageId) return;
    const now = { ...l, stage: stageId, flying: true };
    setLobby(now);
    lobbyRef.current = now;
    f.send({ t: "lobby", stage: now.stage, flying: true });
    f.send({ t: "start", stage: now.stage });
    go(STAGES.find((x) => x.id === now.stage) ?? STAGES[0]!, crewFor(f, now));
  };
  const land = () => {
    if (lobbyRef.current?.host) { flightRef.current?.send({ t: "land" }); hostSays({ flying: false }); }
    backToLobby();
  };
  const leaveFlight = () => {
    flightRef.current?.close();
    flightRef.current = null;
    crewRef.current = null;
    setLobby(null);
    setRun(0); gameRef.current = null; stopMusic();
    setMode("title");
  };

  const toggleView = useCallback(() => {
    const s = saveRef.current, view: View = s.view === "iso" ? "chase" : "iso";
    update({ ...s, view });
    if (gameRef.current) gameRef.current.view = view;
  }, []);

  useEffect(() => {
    controls.menu = mode !== "play";
    controls.mouseSteer = save.mouse;
    controls.onPause = () => setMode((m) => (m === "play" ? "paused" : m === "paused" ? "play" : m));
    controls.onCamera = toggleView;
    controls.onConfirm = () => {
      if (crewRef.current && (mode === "won" || mode === "dead")) return;
      if (mode === "title") go(STAGES[save.reached]!);
      else if (mode === "brief" || mode === "paused") { wakeSound(); setMode("play"); }
      else if (mode === "won") go(next ?? STAGES[0]!);
      else if (mode === "dead") go(stage);
    };
    pauseSound((mode === "paused" && !crewRef.current) || mode === "help" || mode === "title" || mode === "stages" || mode === "together" || mode === "leaders");
    if (gameRef.current) gameRef.current.invert = save.invert;
  }, [mode, save, controls, go, stage, next, toggleView]);

  const toTitle = () => {
    if (flightRef.current) { leaveFlight(); return; }
    setRun(0); gameRef.current = null; setMode("title"); stopMusic();
  };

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
          <option value="chase">Behind the ship</option><option value="iso">High, from the side</option>
        </select>
      </label>
      <label><input type="checkbox" checked={save.invert} onChange={(e) => update({ ...save, invert: e.target.checked })} /> Invert up and down</label>
      <label><input type="checkbox" checked={save.mouse} onChange={(e) => update({ ...save, mouse: e.target.checked })} /> Steer with the mouse</label>
      <label>Music <input type="range" min="0" max="1" step="0.05" value={mix.music} onChange={(e) => volume("music", Number(e.target.value))} /></label>
      <label>Effects <input type="range" min="0" max="1" step="0.05" value={mix.sfx} onChange={(e) => volume("sfx", Number(e.target.value))} /></label>
    </div>
  );

  const touch = device === "touch" && mode === "play";
  const flying = mode === "play" || mode === "paused" || mode === "brief" || mode === "won" || mode === "dead" || mode === "loading" || (mode === "help" && crewRef.current !== null);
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
                    <ActionButton variant="outline" onClick={() => setMode("together")}>Fly together</ActionButton>
                    <ActionButton variant="outline" onClick={() => setMode("stages")}>Stages</ActionButton>
                    <ActionButton variant="outline" onClick={() => { setMode("leaders"); showBoard(boardPick.stage, boardPick.crew); }}>Leaderboard</ActionButton>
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
              {mode === "together" && !lobby && (
                <>
                  <h2>Fly together</h2>
                  <p className="sky__lede">Up to four pilots, each on their own device, down the same course at the same pace. Kills, rocks and damage to the boss count for everyone. Run out of ships and you watch until the crew finishes.</p>
                  <label className="sky__field">Your call sign <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Pilot" /></label>
                  <div className="sky__buttons"><ActionButton onClick={() => void connect(newCode(), true)}>Start a flight</ActionButton></div>
                  <div className="sky__join">
                    <label className="sky__field">Or join one: code <input value={joining} maxLength={4} onChange={(e) => setJoining(cleanCode(e.target.value))} placeholder="abcd" autoCapitalize="none" /></label>
                    <ActionButton variant="outline" disabled={joining.length !== 4} onClick={() => void connect(joining, false)}>Join</ActionButton>
                  </div>
                  <ActionButton variant="outline" onClick={() => setMode("title")}>Back</ActionButton>
                </>
              )}
              {mode === "together" && lobby && (
                <>
                  <h2>{lobby.host ? "Your flight" : "Flight " + lobby.code.toUpperCase()}</h2>
                  {lobby.error && <p className="sky__error">{lobby.error}</p>}
                  {lobby.host && (
                    <div className="sky__code">
                      <span>Code</span><b>{lobby.code.toUpperCase()}</b>
                      <button type="button" className="sky__copy" onClick={() => void navigator.clipboard?.writeText(joinLink(lobby.code)).catch(() => {})}>Copy the link</button>
                      <ShareQr url={joinLink(lobby.code)} label={`A QR code for flight ${lobby.code}`} what="Point a phone's camera here to join" />
                    </div>
                  )}
                  <ul className="sky__crew">
                    {lobby.members.map(([id, who]) => <li key={id}>{who}{id === lobby.hostId ? " (host)" : ""}{flightRef.current?.me === id ? " · you" : ""}</li>)}
                  </ul>
                  {lobby.host ? (
                    <>
                      <label className="sky__field">Stage
                        <select value={lobby.stage} onChange={(e) => hostSays({ stage: e.target.value })}>
                          {STAGES.map((x, i) => <option key={x.id} value={x.id} disabled={i > save.reached}>{i + 1}. {x.name}{i > save.reached ? " (locked)" : ""}</option>)}
                        </select>
                      </label>
                      <div className="sky__buttons">
                        <ActionButton onClick={() => takeOff()}>Launch</ActionButton>
                        <ActionButton variant="outline" onClick={leaveFlight}>Leave</ActionButton>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="sky__lede">{lobby.hostId > 0 ? `The host is choosing: ${STAGES.find((x) => x.id === lobby.stage)?.name}.` : "Joining…"} You'll launch when they do.</p>
                      <div className="sky__buttons"><ActionButton variant="outline" onClick={leaveFlight}>Leave</ActionButton></div>
                    </>
                  )}
                </>
              )}
              {mode === "leaders" && (
                <>
                  <h2>Leaderboard</h2>
                  <div className="sky__choose rift__tabs">
                    <button type="button" aria-pressed={boardPick.stage === "all"} onClick={() => showBoard("all", false)}>All stages</button>
                    {STAGES.map((x, i) => <button key={x.id} type="button" aria-pressed={boardPick.stage === x.id} onClick={() => showBoard(x.id, boardPick.crew)}>{i + 1}</button>)}
                  </div>
                  {boardPick.stage !== "all" && (
                    <div className="sky__choose">
                      <button type="button" aria-pressed={!boardPick.crew} onClick={() => showBoard(boardPick.stage, false)}>Alone</button>
                      <button type="button" aria-pressed={boardPick.crew} onClick={() => showBoard(boardPick.stage, true)}>Crews</button>
                    </div>
                  )}
                  <small>{boardPick.stage === "all" ? "Each pilot's best solo runs on all five stages, added up" : STAGES.find((x) => x.id === boardPick.stage)?.name}</small>
                  <BoardList board={board} />
                  <ActionButton variant="outline" onClick={() => setMode("title")}>Back</ActionButton>
                </>
              )}
              {mode === "help" && (
                <>
                  <h2>Controls</h2>
                  <ul className="sky__keys">
                    <li><span><kbd>W A S D</kbd> <small>or arrows</small></span><span>Up, down, left and right</span></li>
                    <li><span><kbd>Mouse</kbd></span><span>The ship goes where you point; left click guns, right click missiles</span></li>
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
            <h2>{crewRef.current ? "Menu" : "Paused"}</h2>
            {crewRef.current && <p className="sky__small">The crew is still flying: your ship flies straight on while this is open.</p>}
            {settings}
            <div className="sky__buttons">
              <ActionButton onClick={() => setMode("play")}>Carry on</ActionButton>
              {!crewRef.current && <ActionButton variant="outline" onClick={() => go(stage)}>Start the stage again</ActionButton>}
              {crewRef.current && lobby?.host && <ActionButton variant="outline" onClick={land}>Call everyone back to the lobby</ActionButton>}
              <ActionButton variant="outline" onClick={toTitle}>{crewRef.current ? "Leave the flight" : "Quit to the title"}</ActionButton>
            </div>
          </div>
        )}
        {(mode === "won" || mode === "dead") && result && (
          <div className="sky__sheet">
            <h2>{mode === "won" ? (next ? "Stage clear" : "The fleet is broken") : "Out of ships"}</h2>
            {mode === "won" && !next && <p className="sky__lede">The reactor is gone and the flagship with it. Halveth's skies are clear.</p>}
            <dl className="sky__tally">
              <div><dt>Score</dt><dd>{result.points}</dd></div>
              {result.crew ? <div><dt>Crew</dt><dd>{result.crewPoints}</dd></div> : <div><dt>Best</dt><dd>{result.best}</dd></div>}
              <div><dt>Kills</dt><dd>{result.kills}</dd></div>
              <div><dt>Rings</dt><dd>{result.rings}</dd></div>
              <div><dt>Time</dt><dd>{time(result.time)}</dd></div>
              <div><dt>Hits</dt><dd>{result.accuracy}%</dd></div>
            </dl>
            {mode === "won" && (!result.crew || lobby?.host) && (
              <div className="rift__sent">
                {sent === "sending" && <small>Putting it on the leaderboard…</small>}
                {sent === null && <small>Couldn't reach the parlor's leaderboard: the run is kept on this device only.</small>}
                {sent && sent !== "sending" && sent !== "unsent" && "error" in sent && <small className="sky__error">{sent.error}</small>}
                {sent && sent !== "sending" && sent !== "unsent" && "kept" in sent && <small>{sent.kept ? `On the leaderboard: ${place(sent.place)}` : `Your best here is still ${sent.best}`}</small>}
                {sent === "unsent" && (
                  <div className="sky__join">
                    <label className="sky__field">Your name for the leaderboard <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Pilot" /></label>
                    <ActionButton variant="outline" disabled={!name.trim()} onClick={() => { saveName(name.trim()); post(stage.id, result, result.crew, result.crewPoints, name.trim()); }}>Put it on</ActionButton>
                  </div>
                )}
              </div>
            )}
            {mode === "won" && board !== null && <BoardList board={board} short />}
            <div className="sky__buttons">
              {!result.crew && mode === "won" && next && <ActionButton onClick={() => go(next)}>Next: {next.name}</ActionButton>}
              {!result.crew && mode === "won" && !next && <ActionButton onClick={() => go(STAGES[0]!)}>Fly it all again</ActionButton>}
              {!result.crew && mode === "dead" && <ActionButton onClick={() => go(stage)}>Try again</ActionButton>}
              {result.crew && lobby?.host && <ActionButton onClick={() => takeOff(mode === "won" && next ? next.id : stage.id)}>{mode === "won" && next ? `Next: ${next.name}` : "Fly it again"}</ActionButton>}
              {result.crew && lobby?.host && <ActionButton variant="outline" onClick={land}>Back to the lobby</ActionButton>}
              {result.crew && !lobby?.host && <small>Waiting for the host to pick the next stage…</small>}
              <ActionButton variant="outline" onClick={toTitle}>{result.crew ? "Leave the flight" : "Title"}</ActionButton>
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

const place = (n: number) => `${n + 1}${(n + 1) % 100 >= 11 && (n + 1) % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][(n + 1) % 10] ?? "th")}`;

/** One board's top runs, mine marked. */
function BoardList({ board, short = false }: { board: Board | null | "loading"; short?: boolean }) {
  if (board === "loading") return <p className="sky__small">Loading the board…</p>;
  if (board === null) return <p className="sky__small">The leaderboard is kept by the parlor, and it can't be reached from here right now.</p>;
  if (!board.runs.length) return <p className="sky__small">Nobody's on this board yet.</p>;
  const runs = short ? board.runs.slice(0, 5) : board.runs;
  const t = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return (
    <ol className="sky__standings rift__board">
      {runs.map((r, i) => (
        <li key={i} className={r.me ? "me" : ""}>
          <b>{i + 1}. {r.crew ? r.crew.join(", ") : r.name}</b>
          <span>{r.score.toLocaleString()} · {r.kills} kills · {t(r.time)}</span>
        </li>
      ))}
      {short && board.place >= runs.length && <li className="me"><b>{place(board.place)}: you</b><span>of {board.people}</span></li>}
    </ol>
  );
}
