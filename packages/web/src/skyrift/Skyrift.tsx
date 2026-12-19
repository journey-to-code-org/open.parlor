// Skyrift: a 3-D flying shooter in the manner of the 90s ones. Five missions through an asteroid
// belt, a canyon, polar peaks, a burning moon and a flagship in orbit: knock out the targets, then
// get out through the gate. Flown alone, together (the missions as a crew), or against each other
// in a dogfight. The rules and the scene are in game.ts, the places in world.ts, the display in
// hud.ts, the controls in input.ts, the sound in sound.ts and flying together in net.ts. The
// pictures (skies, rock, hull plating, fire and smoke, clouds, the sun, the title art) were made
// with Gemini and Grok and are in public/skyrift/.
import ActionButton from "@open-parlor/ui/zubra-ui/action-button.zb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TextureLoader, type Texture } from "three";
import { ShareQr } from "../ShareQr";
import { loadName, saveName } from "../storage";
import { DOGFIGHT_TO, DT, Game, NO_INPUT, QUALITY, type Art, type NetSetup, type Quality, type Score } from "./game";
import { drawHud } from "./hud";
import { Controls, type Device } from "./input";
import { cleanCode, Flight, joinLink, newCode, type FlightMode } from "./net";
import { closeSound, getMix, pauseSound, play, setMix, startMusic, stopMusic, tickEngine, wakeSound, type Mix } from "./sound";
import { MISSIONS, type Mission } from "./world";
import "./skyrift.css";

const SAVE_AT = "skyrift:save";
interface Save { reached: number; best: Record<string, number>; quality: Quality; invert: boolean; mouse: boolean }
function loadSave(): Save {
  const fresh: Save = { reached: 0, best: {}, quality: matchMedia("(pointer: coarse)").matches ? "low" : "medium", invert: false, mouse: true };
  try {
    const kept = JSON.parse(localStorage.getItem(SAVE_AT) ?? "null") as Partial<Save> | null;
    if (!kept) return fresh;
    return {
      reached: Math.max(0, Math.min(MISSIONS.length - 1, Number(kept.reached) || 0)),
      best: kept.best && typeof kept.best === "object" ? kept.best : {},
      quality: kept.quality && kept.quality in QUALITY ? kept.quality : fresh.quality,
      invert: kept.invert === true,
      mouse: kept.mouse !== false,
    };
  } catch {
    return fresh;
  }
}
function keep(s: Save) {
  try { localStorage.setItem(SAVE_AT, JSON.stringify(s)); } catch { /* not kept */ }
}

type Mode = "title" | "missions" | "brief" | "loading" | "play" | "paused" | "won" | "dead" | "help" | "together";

/** The places a dogfight can be flown in. */
const ARENAS = MISSIONS.filter((m) => !m.boss);

const base = () => `${import.meta.env.BASE_URL}skyrift/`;
const loader = new TextureLoader();
const cache = new Map<string, Promise<Texture | null>>();
function picture(name: string): Promise<Texture | null> {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(base() + name).then((t) => t, () => null);
    cache.set(name, p);
  }
  return p;
}
async function artFor(m: Mission): Promise<Art> {
  const names = [m.sky, m.rock, "tex-hull.jpg", "fx-fire.jpg", "fx-smoke.jpg", "fx-clouds.jpg", "fx-sun.jpg"];
  const [sky, rock, hull, fire, smoke, clouds, sun] = await Promise.all(names.map(picture));
  // Each game owns its textures' settings; hand it copies so one mission doesn't change another's.
  const copy = (t: Texture | null | undefined) => t?.clone() ?? null;
  return { sky: copy(sky), rock: copy(rock), hull: copy(hull), fire: copy(fire), smoke: copy(smoke), clouds: copy(clouds), sun: copy(sun) };
}

/** The flight being got ready, as this device sees it. */
interface Lobby {
  code: string;
  host: boolean;
  hostId: number;
  mode: FlightMode;
  mission: string;
  /** The host has taken off. */
  flying: boolean;
  members: [number, string][];
  error: string;
}

export function Skyrift({ onLeave }: { onLeave: () => void }) {
  const [save, setSave] = useState<Save>(loadSave);
  const saveRef = useRef(save);
  saveRef.current = save;
  const update = (s: Save) => { setSave(s); keep(s); };
  const [mode, setMode] = useState<Mode>("title");
  const modeRef = useRef<Mode>(mode);
  modeRef.current = mode;
  const [mission, setMission] = useState<Mission>(MISSIONS[0]!);
  const [result, setResult] = useState<{ score: Score; standings: ReturnType<Game["standings"]>; winner: string | null; together: FlightMode | null } | null>(null);
  const [mix, setMixState] = useState<Mix>(getMix);
  const volume = (which: keyof Mix, value: number) => { const now = { ...getMix(), [which]: value }; setMix(now); setMixState(now); };
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const controls = useMemo(() => new Controls(), []);
  const [device, setDevice] = useState<Device>(() => (matchMedia("(pointer: coarse)").matches ? "touch" : "keys"));
  const [run, setRun] = useState(0);
  const query = useMemo(() => new URLSearchParams(location.search), []);

  // Flying together.
  const flightRef = useRef<Flight | null>(null);
  const netRef = useRef<NetSetup | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const lobbyRef = useRef<Lobby | null>(null);
  lobbyRef.current = lobby;
  const [name, setName] = useState(() => loadName() || "");
  const [joining, setJoining] = useState(() => cleanCode(query.get("code") ?? ""));
  const pendingSync = useRef<Record<string, unknown> | null>(null);

  const index = MISSIONS.findIndex((m) => m.id === mission.id);
  const next = MISSIONS[index + 1];

  const fly = useCallback((m: Mission, net: NetSetup | null = null) => {
    wakeSound();
    netRef.current = net;
    setMission(m);
    setResult(null);
    setMode("loading");
    setRun((n) => n + 1);
  }, []);

  // `?mission=canyon` goes straight to a mission, for trying one. `?skyrift=join&code=…` opens the flight to join.
  useEffect(() => {
    const wanted = MISSIONS.find((m) => m.id === query.get("mission"));
    if (wanted) fly(wanted);
    else if (query.get("skyrift") === "join") setMode("together");
  }, [query, fly]);

  // The game: made when a mission is loaded, stepped sixty times a second, drawn every frame.
  useEffect(() => {
    if (run === 0) return;
    const canvas = canvasRef.current, hud = hudRef.current, stage = stageRef.current;
    if (!canvas || !hud || !stage) return;
    let live = true, frame = 0;
    let game: Game | null = null;
    const hudCtx = hud.getContext("2d")!;
    const net = netRef.current;
    const fit = () => {
      const w = stage.clientWidth, h = stage.clientHeight;
      const q = QUALITY[saveRef.current.quality];
      const dpr = Math.min(2, devicePixelRatio || 1) * q.scale;
      game?.resize(w, h, dpr);
      const hd = Math.min(2, devicePixelRatio || 1);
      hud.width = Math.round(w * hd);
      hud.height = Math.round(h * hd);
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(stage);
    void artFor(mission).then((art) => {
      if (!live) return;
      try {
        game = new Game(canvas, mission, art, saveRef.current.quality, net ?? undefined);
      } catch {
        setMode("title");
        alertNoGl();
        return;
      }
      game.invert = saveRef.current.invert;
      // `&debug=1` leaves the game where a test can reach it.
      if (query.get("debug")) (window as unknown as { skyrift?: Game }).skyrift = game;
      gameRef.current = game;
      if (pendingSync.current) { game.applySync(pendingSync.current); pendingSync.current = null; }
      fit();
      // Together there's no briefing to sit on: the others are already in the air.
      setMode(query.get("mission") || net ? "play" : "brief");
      startMusic(mission.biome, () => {
        const g = gameRef.current;
        if (!g) return 0;
        const near = g.hudTargets().filter((t) => t.dist < 900 && t.kind !== "objective").length + g.hudWings().filter((w) => w.rival && w.dist < 900).length;
        return Math.min(1, near / 3 + (g.state === "flying" ? 0.1 : 0));
      });
      let last = performance.now(), owed = 0, steps = 0;
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const g = game!;
        const m = modeRef.current;
        // Flown with others, the game never stops: a menu leaves the ship flying straight on.
        const stepping = m === "play" || (net !== null && (m === "paused" || m === "help"));
        if (stepping) {
          owed += dt;
          for (let n = 0; owed >= DT && n < 6; n++, owed -= DT) {
            g.step(m === "play" ? controls.read() : NO_INPUT);
            play(g.sounds);
            for (const s of g.sounds) if (s.type === "hurt") controls.rumble(Math.min(1, s.much / 20), 140);
            // Fifteen times a second: where I am and what happened; the raiders every other time.
            if (net && ++steps % 4 === 0) flightRef.current?.send(g.netState(steps % 8 === 0));
          }
          if (owed > DT * 6) owed = 0;
          tickEngine(g.speed, g.state === "flying", g.incoming < 0.2, g.low);
          if (g.over && modeRef.current !== "won" && modeRef.current !== "dead") {
            if (g.state === "won" && !net) {
              const s = saveRef.current, i = MISSIONS.findIndex((x) => x.id === mission.id);
              update({ ...s, reached: Math.max(s.reached, Math.min(MISSIONS.length - 1, i + 1)), best: { ...s.best, [mission.id]: Math.max(s.best[mission.id] ?? 0, g.score.points) } });
            }
            setResult({ score: { ...g.score }, standings: g.standings(), winner: g.winner !== null ? g.nameOf(g.winner) : null, together: net?.mode ?? null });
            setMode(g.state === "won" ? "won" : "dead");
          }
        } else if (m === "brief") {
          // Behind the briefing, the ship idles forward so the place can be seen.
          g.step(NO_INPUT);
        } else controls.read();
        g.draw(stepping || m === "brief" ? dt : 0);
        drawHud(hudCtx, g, hud.width, hud.height, hud.width / Math.max(1, stage.clientWidth) * (stage.clientWidth < 600 ? 0.85 : 1), controls.mouseAt(), controls.device === "touch");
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

  // Keys, mouse and controller; leaving the tab pauses (alone).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    controls.onDevice = setDevice;
    const detach = controls.attach(stage);
    const hidden = () => { if (document.hidden && !netRef.current) setMode((m) => (m === "play" ? "paused" : m)); };
    document.addEventListener("visibilitychange", hidden);
    return () => { detach(); document.removeEventListener("visibilitychange", hidden); closeSound(); flightRef.current?.close(); };
  }, [controls]);

  // ---------- The flight's messages ----------

  const members = (f: Flight): [number, string][] => [...f.members].sort((a, b) => a[0] - b[0]);
  const setupFor = (f: Flight, l: Lobby, crew?: number): NetSetup => ({ role: l.host ? "host" : "guest", mode: l.mode, me: f.me, pilots: new Map(f.members), crew: crew ?? f.members.size });

  const connect = async (code: string, host: boolean) => {
    flightRef.current?.close();
    const who = name.trim() || "Pilot";
    if (name.trim()) saveName(name.trim());
    const f = new Flight(code, who);
    flightRef.current = f;
    setLobby({ code, host, hostId: host ? 0 : -1, mode: "coop", mission: MISSIONS[Math.min(saveRef.current.reached, MISSIONS.length - 1)]!.id, flying: false, members: [], error: "" });
    f.onMembers = () => setLobby((l) => l && { ...l, members: members(f) });
    f.onClose = (why) => setLobby((l) => l && { ...l, error: why });
    f.onJoin = (id) => {
      const l = lobbyRef.current, g = gameRef.current;
      if (g) g.addWing(id, f.members.get(id) ?? "Pilot");
      if (!l?.host) return;
      f.send({ t: "lobby", mode: l.mode, mission: l.mission, flying: l.flying }, id);
      // Someone joining a flight already in the air goes straight up, with what has changed since.
      if (l.flying && g) {
        f.send({ t: "start", mode: l.mode, mission: l.mission, crew: g.crewAtStart, late: true }, id);
        f.send(g.syncFor(), id);
      }
    };
    f.onLeft = (id) => {
      gameRef.current?.removeWing(id);
      const l = lobbyRef.current;
      if (l && !l.host && id === l.hostId) {
        setLobby((x) => x && { ...x, flying: false, error: "The host left, so the flight is over." });
        setRun(0);
        gameRef.current = null;
        netRef.current = null;
        stopMusic();
        setMode("together");
      }
    };
    f.onMessage = (from, m) => {
      const l = lobbyRef.current;
      if (!l) return;
      if (m.t === "s") { gameRef.current?.netReceive(from, m); return; }
      if (l.host) return;
      if (m.t === "lobby") {
        setLobby((x) => x && { ...x, hostId: from, mode: m.mode === "dogfight" ? "dogfight" : "coop", mission: String(m.mission), flying: m.flying === true });
        return;
      }
      if (m.t === "start") {
        const place = MISSIONS.find((x) => x.id === m.mission) ?? MISSIONS[0]!;
        const now: Lobby = { ...l, hostId: from, mode: m.mode === "dogfight" ? "dogfight" : "coop", mission: place.id, flying: true };
        setLobby(now);
        lobbyRef.current = now;
        fly(place, setupFor(f, now, Number(m.crew) || undefined));
        return;
      }
      if (m.t === "sync") {
        if (gameRef.current) gameRef.current.applySync(m);
        else pendingSync.current = m;
        return;
      }
      if (m.t === "land") {
        // The host has called everyone back to the lobby.
        setLobby((x) => x && { ...x, flying: false });
        setRun(0);
        gameRef.current = null;
        netRef.current = null;
        stopMusic();
        setMode("together");
      }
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
    f.send({ t: "lobby", mode: now.mode, mission: now.mission, flying: now.flying });
  };
  const takeOff = () => {
    const l = lobbyRef.current, f = flightRef.current;
    if (!l || !f || !l.host) return;
    const now = { ...l, flying: true };
    setLobby(now);
    lobbyRef.current = now;
    f.send({ t: "start", mode: now.mode, mission: now.mission, crew: f.members.size });
    fly(MISSIONS.find((x) => x.id === now.mission) ?? MISSIONS[0]!, setupFor(f, now));
  };
  const backToLobby = () => {
    setRun(0);
    gameRef.current = null;
    netRef.current = null;
    stopMusic();
    if (lobbyRef.current?.host) { hostSays({ flying: false }); flightRef.current?.send({ t: "land" }); }
    setMode("together");
  };
  const leaveFlight = () => {
    flightRef.current?.close();
    flightRef.current = null;
    netRef.current = null;
    setLobby(null);
    setRun(0);
    gameRef.current = null;
    stopMusic();
    setMode("title");
  };

  useEffect(() => {
    controls.menu = mode !== "play";
    controls.mouseSteer = save.mouse;
    controls.onPause = () => setMode((m) => (m === "play" ? "paused" : m === "paused" ? "play" : m));
    controls.onCamera = () => { const g = gameRef.current; if (g) g.cockpit = !g.cockpit; };
    controls.onConfirm = () => {
      if (mode === "title") fly(MISSIONS[save.reached]!);
      else if (mode === "brief" || mode === "paused") { wakeSound(); setMode("play"); }
      else if (mode === "won" && !netRef.current) fly(next ?? MISSIONS[0]!);
      else if (mode === "dead" && !netRef.current) fly(mission);
    };
    pauseSound((mode === "paused" && !netRef.current) || mode === "help" || mode === "title" || mode === "missions" || mode === "together");
    if (gameRef.current) gameRef.current.invert = save.invert;
  }, [mode, save, controls, fly, mission, next]);

  const toTitle = () => {
    if (flightRef.current) { leaveFlight(); return; }
    setRun(0); gameRef.current = null; setMode("title"); stopMusic();
  };

  // Thumbs: a stick on the left wherever the thumb lands; fire, missile, boost and brake on the right.
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const [nub, setNub] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const stickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    controls.touched(); wakeSound();
    e.currentTarget.setPointerCapture(e.pointerId);
    stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    const box = e.currentTarget.getBoundingClientRect();
    setNub({ x: e.clientX - box.left, y: e.clientY - box.top, dx: 0, dy: 0 });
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
  const hold = (button: "fire" | "missile" | "boost" | "brake") => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); controls.touched(); wakeSound(); controls.touch[button] = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); },
    onPointerUp: () => { controls.touch[button] = false; },
    onPointerCancel: () => { controls.touch[button] = false; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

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
        <select value={save.quality} onChange={(e) => { update({ ...save, quality: e.target.value as Quality }); }}>
          <option value="low">Fast</option><option value="medium">Good</option><option value="high">Best</option>
        </select>
      </label>
      <label><input type="checkbox" checked={save.invert} onChange={(e) => update({ ...save, invert: e.target.checked })} /> Invert up and down</label>
      <label><input type="checkbox" checked={save.mouse} onChange={(e) => update({ ...save, mouse: e.target.checked })} /> Steer with the mouse</label>
      <label>Music <input type="range" min="0" max="1" step="0.05" value={mix.music} onChange={(e) => volume("music", Number(e.target.value))} /></label>
      <label>Effects <input type="range" min="0" max="1" step="0.05" value={mix.sfx} onChange={(e) => volume("sfx", Number(e.target.value))} /></label>
    </div>
  );

  const touch = device === "touch" && mode === "play";
  const together = netRef.current !== null;
  const flying = mode === "play" || mode === "paused" || mode === "brief" || mode === "won" || mode === "dead" || mode === "loading" || (mode === "help" && together);
  const lobbyPlace = lobby ? MISSIONS.find((m) => m.id === lobby.mission) ?? MISSIONS[0]! : null;
  const hostName = lobby ? lobby.members.find(([id]) => id === lobby.hostId)?.[1] ?? "The host" : "";

  return (
    <div className="sky">
      <div className="sky__stage" ref={stageRef}>
        <canvas className="sky__view" ref={canvasRef} style={{ visibility: run && mode !== "loading" ? "visible" : "hidden" }} />
        <canvas className="sky__hud" ref={hudRef} style={{ visibility: mode === "play" || mode === "paused" ? "visible" : "hidden" }} />
        {(mode === "play" || mode === "paused") && (
          <>
            <button type="button" className="sky__corner" aria-label="Pause" onClick={() => setMode(mode === "play" ? "paused" : "play")}>II</button>
            <button type="button" className="sky__corner sky__corner--2" aria-label="Change view" onClick={() => { const g = gameRef.current; if (g) g.cockpit = !g.cockpit; }}>👁</button>
            <button type="button" className="sky__corner sky__corner--3" aria-label="Full screen" onClick={fullScreen}>⛶</button>
          </>
        )}

        {!flying && (
          <div className="sky__title" style={{ backgroundImage: `url(${base()}keyart.jpg)` }}>
            <div className="sky__sheet sky__sheet--title">
              {mode === "title" && (
                <>
                  <h1>SKYRIFT</h1>
                  <p className="sky__lede">Fly through asteroid fields, down canyons and over frozen peaks. Shoot the raiders out of the sky and off the ground, knock out every target, and get out through the gate. Alone, as a crew, or against each other.</p>
                  <div className="sky__buttons">
                    <ActionButton onClick={() => fly(MISSIONS[save.reached]!)}>{save.reached ? `Carry on: ${MISSIONS[save.reached]!.name}` : "Take off"}</ActionButton>
                    <ActionButton variant="outline" onClick={() => setMode("together")}>Fly together</ActionButton>
                    <ActionButton variant="outline" onClick={() => setMode("missions")}>Missions</ActionButton>
                    <ActionButton variant="outline" onClick={() => setMode("help")}>Controls and settings</ActionButton>
                    <ActionButton variant="outline" onClick={onLeave}>Back to the parlor</ActionButton>
                  </div>
                </>
              )}
              {mode === "missions" && (
                <>
                  <h2>Missions</h2>
                  <ol className="sky__missions">
                    {MISSIONS.map((m, i) => (
                      <li key={m.id}>
                        <span><b>{i + 1}. {m.name}</b><small>{m.place}{save.best[m.id] ? ` · best ${save.best[m.id]}` : ""}</small></span>
                        <button type="button" disabled={i > save.reached} onClick={() => fly(m)}>{i > save.reached ? "Locked" : "Fly"}</button>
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
                    <li><span><kbd>W A S D</kbd> <small>or arrows, or the mouse</small></span><span>Fly</span></li>
                    <li><span><kbd>Space</kbd> <small>or left click</small></span><span>Guns</span></li>
                    <li><span><kbd>F</kbd> <small>or right click</small></span><span>Missile: hold the sight on a target to lock it</span></li>
                    <li><span><kbd>Shift</kbd></span><span>Boost</span></li>
                    <li><span><kbd>X</kbd></span><span>Brake</span></li>
                    <li><span><kbd>Q E</kbd></span><span>Roll</span></li>
                    <li><span><kbd>C</kbd></span><span>Cockpit or chase view</span></li>
                    <li><span><kbd>Esc</kbd></span><span>Pause</span></li>
                    <li><span><kbd>Controller</kbd></span><span>Left stick flies, RT guns, LT missile, B boost, Y brake, bumpers roll</span></li>
                  </ul>
                  {settings}
                  <ActionButton variant="outline" onClick={() => setMode("title")}>Back</ActionButton>
                </>
              )}
              {mode === "together" && !lobby && (
                <>
                  <h2>Fly together</h2>
                  <p className="sky__lede">Up to four pilots, each on their own device. Fly the missions as a crew, or take each other on in a dogfight.</p>
                  <label className="sky__field">Your call sign <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Pilot" /></label>
                  <div className="sky__buttons">
                    <ActionButton onClick={() => void connect(newCode(), true)}>Start a flight</ActionButton>
                  </div>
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
                      <div className="sky__choose">
                        <button type="button" aria-pressed={lobby.mode === "coop"} onClick={() => hostSays({ mode: "coop", mission: MISSIONS[Math.min(save.reached, MISSIONS.length - 1)]!.id })}>Missions as a crew</button>
                        <button type="button" aria-pressed={lobby.mode === "dogfight"} onClick={() => hostSays({ mode: "dogfight", mission: ARENAS.some((a) => a.id === lobby.mission) ? lobby.mission : ARENAS[1]!.id })}>Dogfight</button>
                      </div>
                      <label className="sky__field">{lobby.mode === "dogfight" ? "Arena" : "Mission"}
                        <select value={lobby.mission} onChange={(e) => hostSays({ mission: e.target.value })}>
                          {(lobby.mode === "dogfight" ? ARENAS : MISSIONS).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </label>
                      <p className="sky__small">{lobby.mode === "dogfight" ? `Everyone against everyone, first to ${DOGFIGHT_TO} kills. A downed ship comes back after a moment.` : "The whole crew flies the mission together: more raiders for more pilots, and you're through when everyone still flying is through the gate."}</p>
                      <div className="sky__buttons">
                        <ActionButton onClick={takeOff}>Take off</ActionButton>
                        <ActionButton variant="outline" onClick={leaveFlight}>Leave</ActionButton>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="sky__lede">{lobby.hostId > 0 ? `${hostName} is choosing: ${lobby.mode === "dogfight" ? "a dogfight" : "missions as a crew"}, ${lobbyPlace?.name}.` : "Joining…"} You'll take off when they do.</p>
                      <div className="sky__buttons"><ActionButton variant="outline" onClick={leaveFlight}>Leave</ActionButton></div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {mode === "loading" && <div className="sky__sheet"><p className="sky__lede">Loading {mission.name}…</p></div>}
        {mode === "brief" && (
          <div className="sky__sheet sky__sheet--low">
            <small className="sky__step">Mission {index + 1} of {MISSIONS.length}</small>
            <h2>{mission.name}</h2>
            <small>{mission.place}</small>
            <p className="sky__lede">{mission.brief}</p>
            <div className="sky__buttons">
              <ActionButton onClick={() => { wakeSound(); setMode("play"); }}>Launch</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Back</ActionButton>
            </div>
          </div>
        )}
        {mode === "paused" && (
          <div className="sky__sheet">
            <h2>{together ? "Menu" : "Paused"}</h2>
            {together && <p className="sky__small">The others are still flying: your ship flies straight on while this is open.</p>}
            {settings}
            <div className="sky__buttons">
              <ActionButton onClick={() => setMode("play")}>Carry on</ActionButton>
              {!together && <ActionButton variant="outline" onClick={() => fly(mission)}>Start the mission again</ActionButton>}
              {together && lobby?.host && <ActionButton variant="outline" onClick={backToLobby}>Call everyone back to the lobby</ActionButton>}
              <ActionButton variant="outline" onClick={toTitle}>{together ? "Leave the flight" : "Quit to the title"}</ActionButton>
            </div>
          </div>
        )}
        {(mode === "won" || mode === "dead") && result && (
          <div className="sky__sheet">
            <h2>{result.together === "dogfight" ? `${result.winner ?? "Someone"} ${result.winner === "You" ? "win" : "wins"}!` : mode === "won" ? (next || result.together ? "Mission complete" : "The fleet is broken") : "Ship lost"}</h2>
            {mode === "won" && !next && !result.together && <p className="sky__lede">The flagship is gone and the raiders with it. Halveth's skies are clear.</p>}
            {result.together !== "dogfight" && (
              <dl className="sky__tally">
                <div><dt>{result.together ? "Crew score" : "Score"}</dt><dd>{result.score.points}</dd></div>
                <div><dt>Kills</dt><dd>{result.score.kills}</dd></div>
                <div><dt>Time</dt><dd>{Math.floor(result.score.time / 60)}:{String(Math.floor(result.score.time % 60)).padStart(2, "0")}</dd></div>
                <div><dt>Hits</dt><dd>{result.score.accuracy}%</dd></div>
              </dl>
            )}
            {result.together && (
              <ol className="sky__standings">
                {result.standings.map((r) => <li key={r.id} className={r.me ? "me" : ""}><b>{r.name}</b><span>{r.kills} kills · {r.deaths} lost</span></li>)}
              </ol>
            )}
            <div className="sky__buttons">
              {!result.together && mode === "won" && next && <ActionButton onClick={() => fly(next)}>Next: {next.name}</ActionButton>}
              {!result.together && mode === "won" && !next && <ActionButton onClick={() => fly(MISSIONS[0]!)}>Fly it all again</ActionButton>}
              {!result.together && mode === "dead" && <ActionButton onClick={() => fly(mission)}>Try again</ActionButton>}
              {result.together && <ActionButton onClick={backToLobby}>Back to the lobby</ActionButton>}
              <ActionButton variant="outline" onClick={toTitle}>{result.together ? "Leave the flight" : "Title"}</ActionButton>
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
            <button type="button" className="sky__b sky__b--brake" {...hold("brake")}>BRAKE</button>
            <button type="button" className="sky__b sky__b--missile" {...hold("missile")}>MSL</button>
            <button type="button" className="sky__b sky__b--boost" {...hold("boost")}>BOOST</button>
            <button type="button" className="sky__b sky__b--fire" {...hold("fire")}>FIRE</button>
          </div>
        </div>
      )}
    </div>
  );
}

function alertNoGl() {
  // Without WebGL there is no game: say so on the title rather than showing a black screen.
  const note = document.createElement("p");
  note.className = "sky__nogl";
  note.textContent = "This device's browser can't draw 3-D (WebGL), which Skyrift needs.";
  document.querySelector(".sky__sheet--title")?.append(note);
}
