// Cinderkeep: a side-on action platformer through a dark keep. It began as a Unity project for a
// game jam (one level laid out in tiles, art packs, no code); the level is that one, read out of
// the Unity scene (scripts/cinder-level.mjs), and the game round it is written here. The rules are
// in sim.ts, the pictures in draw.ts and art.ts, the controls in input.ts. Menus are Zubra's.
import ActionButton from "@open-parlor/ui/zubra-ui/action-button.zb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadArt, NO_ART, type Art } from "./art";
import { Painter } from "./draw";
import { ACTIONS, Controls, DEFAULT_KEYS, fillSign, keyName, loadKeys, saveKeys, type Action, type Device, type Keys } from "./input";
import type { Level } from "./level";
import { BUILT_IN_FILES, buildFromFile, builtInLevels, fetchCustomLevels, tidyLevelFile } from "./levels";
import { DT, newProgress, Sim, type Progress } from "./sim";
import { closeSound, getMix, pauseSound, playFx, setMix, tickSound, wakeSound, type Mix } from "./sound";
import "./cinder.css";

const SAVE_AT = "cinder:save";

function loadSave(): Progress | null {
  try {
    const kept = JSON.parse(localStorage.getItem(SAVE_AT) ?? "null") as Partial<Progress> | null;
    if (!kept || typeof kept !== "object" || !Array.isArray(kept.done)) return null;
    const fresh = newProgress();
    const number = (value: unknown, otherwise: number) => (typeof value === "number" && Number.isFinite(value) ? value : otherwise);
    return {
      done: kept.done.filter((n): n is number => Number.isInteger(n)), checkpoint: number(kept.checkpoint, -1), maxHp: Math.max(5, Math.min(9, number(kept.maxHp, 5))),
      feather: kept.feather === true, blade: kept.blade === true, keys: number(kept.keys, 0), gems: number(kept.gems, 0), deaths: number(kept.deaths, 0), time: number(kept.time, 0),
      level: typeof kept.level === "string" ? kept.level : fresh.level,
      boss: kept.boss === true, won: kept.won === true || fresh.won,
      jumpForce: number(kept.jumpForce, -1), baseJump: number(kept.baseJump, -1), speed: number(kept.speed, -1),
    };
  } catch {
    return null;
  }
}
function keep(progress: Progress | null) {
  try { if (progress) localStorage.setItem(SAVE_AT, JSON.stringify(progress)); else localStorage.removeItem(SAVE_AT); } catch { /* played without being kept */ }
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

type Mode = "title" | "play" | "paused" | "keys" | "levels" | "cleared" | "won";

/** A level being made in the admin panel's editor, handed over through this browser's storage (`?cinder=draft`). */
const DRAFT_AT = "cinder:draft";
function draftLevel(): Level | null {
  try {
    const file = tidyLevelFile(JSON.parse(localStorage.getItem(DRAFT_AT) ?? "null"));
    return file ? buildFromFile(file) : null;
  } catch {
    return null;
  }
}

export function Cinderkeep({ onLeave }: { onLeave: () => void }) {
  // The levels: the ones that come with the game, then any made in the admin panel and published.
  const query = useMemo(() => new URLSearchParams(location.search), []);
  const draft = useMemo(() => (query.get("cinder") === "draft" ? draftLevel() : null), [query]);
  const [levels, setLevels] = useState<Level[]>(() => (draft ? [draft] : builtInLevels()));
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
  const [level, setLevel] = useState<Level>(levels[0]!);
  useEffect(() => {
    if (draft) return;
    let live = true;
    void fetchCustomLevels(import.meta.env.BASE_URL).then((custom) => { if (live && custom.length) setLevels((now) => [...now, ...custom.filter((c) => !now.some((l) => l.id === c.id))]); });
    return () => { live = false; };
  }, [draft]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const carryOnRef = useRef(false);
  const simRef = useRef<Sim | null>(null);
  const controls = useMemo(() => new Controls(loadKeys()), []);
  const [mode, setMode] = useState<Mode>("title");
  const modeRef = useRef<Mode>("title");
  modeRef.current = mode;
  const [saved, setSaved] = useState<Progress | null>(loadSave);
  const [art, setArt] = useState<Art>(NO_ART);
  const [device, setDevice] = useState<Device>(() => (matchMedia("(pointer: coarse)").matches ? "touch" : "keys"));
  const [keys, setKeys] = useState<Keys>(controls.keys);
  const [choosing, setChoosing] = useState<Action | null>(null);
  const [result, setResult] = useState<Progress | null>(null);
  const [mix, setMixState] = useState<Mix>(getMix);
  const volume = (which: keyof Mix, value: number) => { const now = { ...getMix(), [which]: value }; setMix(now); setMixState(now); };

  // The art packs, if they have been put in public/cinder/art/.
  useEffect(() => {
    let live = true;
    void loadArt(`${import.meta.env.BASE_URL}cinder/art/`, levelsRef.current[0]!.sheets).then((found) => { if (live) setArt(found); });
    return () => { live = false; };
  }, []);

  const begin = useCallback((progress: Progress) => {
    wakeSound();
    const where = levelsRef.current.find((l) => l.id === progress.level) ?? levelsRef.current[0]!;
    simRef.current = new Sim(where, { ...progress, level: where.id });
    setLevel(where);
    setMode("play");
  }, []);

  // `?level=well` starts a level by its id. `&lantern=3` starts at its fourth lantern; `&col=` and
  // `&row=` stand him on a tile instead, and `&jump=` and `&speed=` give his legs those numbers: for
  // looking at one part of a level. `?cinder=draft` plays the level the admin panel's editor has open.
  const startedFromLink = useRef(false);
  useEffect(() => {
    if (startedFromLink.current) return;
    const q = query, wanted = q.get("lantern"), which = q.get("level");
    if (draft && wanted === null) { startedFromLink.current = true; begin(newProgress(draft.id)); return; }
    if (wanted === null && which === null) return;
    // A level made in this parlor arrives from the server a moment after the page: wait for it.
    if (which && !levels.some((l) => l.id === which)) return;
    startedFromLink.current = true;
    const where = levelsRef.current.find((l) => l.id === which) ?? levelsRef.current[0]!;
    const lanterns = where.events.map((e, i) => (e.type === "checkpoint" ? i : -1)).filter((i) => i >= 0);
    const n = Math.max(0, Math.min(lanterns.length - 1, Number(wanted) || 0));
    begin({ ...newProgress(where.id), checkpoint: wanted === null ? -1 : (lanterns[n] ?? -1), jumpForce: Number(q.get("jump")) || -1, speed: Number(q.get("speed")) || -1 });
    const col = Number(q.get("col")), row = Number(q.get("row")), sim = simRef.current;
    if (col > 0 && row > 0 && sim) Object.assign(sim.player, { x: col * 16 + 8, y: row * 16, safe: 2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [begin, levels]);

  // The keyboard and controller, and the pause they ask for.
  useEffect(() => {
    controls.onPause = () => setMode((now) => (now === "play" ? "paused" : now === "paused" ? "play" : now));
    controls.onDevice = setDevice;
    controls.device = device;
    const detach = controls.attach();
    const hidden = () => { if (document.hidden) setMode((now) => (now === "play" ? "paused" : now)); };
    document.addEventListener("visibilitychange", hidden);
    return () => { detach(); document.removeEventListener("visibilitychange", hidden); closeSound(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls]);

  // The game itself: rules at sixty steps a second, a picture as often as the screen wants one.
  useEffect(() => {
    const canvas = canvasRef.current, stage = stageRef.current;
    if (!canvas || !stage) return;
    const painter = new Painter(canvas, art);
    const fit = () => painter.resize(stage.clientWidth, stage.clientHeight, Math.min(3, devicePixelRatio || 1));
    fit();
    const watcher = new ResizeObserver(fit);
    watcher.observe(stage);
    const attract = new Sim(level);
    let frame = 0, last = performance.now(), owed = 0, sinceSave = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const sim = simRef.current, playing = modeRef.current === "play" && sim;
      if (playing) {
        owed += dt;
        for (let steps = 0; owed >= DT && steps < 5; steps++, owed -= DT) {
          const before = sim.progress.done.length + sim.progress.checkpoint;
          sim.step(controls.read());
          painter.react(sim.fx);
          playFx(sim.fx, painter.view.centre, painter.view.wide);
          // The blows that matter are felt as well as heard: a controller rumbles, a phone buzzes.
          for (const f of sim.fx) {
            if (f.type === "ouch") controls.rumble(0.8, 160);
            else if (f.type === "hit") controls.rumble(0.3, 60);
            else if (f.type === "slam" || f.type === "crash" || f.type === "ambush" || f.type === "bossStart") controls.rumble(1, 260);
            else if (f.type === "died" || f.type === "bossDown") controls.rumble(1, 450);
          }
          if (sim.progress.done.length + sim.progress.checkpoint !== before || sim.progress.won) sinceSave = 99;
          if (sim.progress.won) {
            // Out of this level: on to the next if there is one. A draft from the editor is never kept.
            const last = !nextOf(sim.level);
            if (!draft) { keep(sim.progress); setSaved(sim.progress); }
            setResult({ ...sim.progress });
            setMode(last ? "won" : "cleared");
            break;
          }
        }
        if (owed > DT * 5) owed = 0;
        tickSound(sim, dt, Math.max(0, levelsRef.current.findIndex((l) => l.id === sim.level.id)), painter.view.centre, painter.view.wide);
        if ((sinceSave += dt) > 5) { sinceSave = 0; if (!draft) keep(sim.progress); }
      } else controls.read(); // a controller's Start still pauses and resumes
      const shown = sim ?? attract;
      painter.draw(shown, now / 1000, playing ? dt : 0, playing && shown.sign ? fillSign(shown.sign, controls.labels()) : null);
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); watcher.disconnect(); if (simRef.current && !draft) { keep(simRef.current.progress); } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, level, controls]);

  /** The level after this one, if there is one. */
  const nextOf = (now: Level) => levelsRef.current[levelsRef.current.findIndex((l) => l.id === now.id) + 1];
  /**
   * On to the next level. He keeps what he has found and his hearts; his legs start again, as each
   * level is laid out for legs that begin weak.
   */
  const onward = () => {
    const sim = simRef.current, next = sim && nextOf(sim.level);
    if (!sim || !next) return;
    const { maxHp, feather, blade, gems, deaths, time } = sim.progress;
    const fresh = { ...newProgress(next.id), maxHp, feather, blade, gems, deaths, time };
    keep(fresh); setSaved(fresh); setResult(null);
    begin(fresh);
  };

  // Menus are worked from the keyboard and a controller as well as by tapping: Enter or A presses
  // the first button of whichever is up, Esc or B goes back. And behind a menu the sound sleeps.
  useEffect(() => {
    controls.menu = mode !== "play";
    controls.onPress = wakeSound;
    controls.onConfirm = () => {
      if (mode === "title") { if (carryOnRef.current && saved) begin(saved); else { keep(null); setSaved(null); begin(newProgress(levelsRef.current[0]!.id)); } }
      else if (mode === "paused") setMode("play");
      else if (mode === "cleared") onward();
      else if (mode === "won") { keep(null); setSaved(null); setResult(null); begin(newProgress(levelsRef.current[0]!.id)); }
      else if (mode === "keys" || mode === "levels") setMode(simRef.current && mode === "keys" ? "paused" : "title");
    };
    controls.onBack = () => {
      if (mode === "paused") setMode("play");
      else if (mode === "keys" || mode === "levels") setMode(simRef.current && mode === "keys" ? "paused" : "title");
    };
    pauseSound(mode === "paused" || mode === "keys" || mode === "levels" || mode === "title");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, saved, controls, begin]);

  const leave = () => { if (simRef.current && !simRef.current.progress.won && !draft) keep(simRef.current.progress); onLeave(); };
  const toTitle = () => { const sim = simRef.current; if (sim && !draft) { keep(sim.progress); setSaved({ ...sim.progress }); } simRef.current = null; setMode("title"); };
  const choose = (action: Action) => {
    setChoosing(action);
    controls.capture = (code) => {
      controls.capture = null;
      setChoosing(null);
      if (!code) return;
      const next = { ...controls.keys, [action]: [code] };
      // A key does one thing: it is taken away from whatever had it.
      for (const other of ACTIONS) if (other.id !== action) next[other.id] = next[other.id].filter((c) => c !== code);
      controls.keys = next; setKeys(next); saveKeys(next);
    };
  };
  const resetKeys = () => { const fresh = structuredClone(DEFAULT_KEYS); controls.keys = fresh; setKeys(fresh); saveKeys(fresh); };

  // Thumbs: a stick on the left that follows where the thumb went down, four buttons on the right.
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
    const dx = e.clientX - s.x, dy = e.clientY - s.y, far = Math.hypot(dx, dy), k = far > 40 ? 40 / far : 1;
    controls.touch.x = Math.abs(dx) > 12 ? Math.sign(dx) : 0;
    controls.touch.y = Math.abs(dy) > 22 && Math.abs(dy) > Math.abs(dx) * 0.8 ? Math.sign(dy) : 0;
    setNub((now) => now && { ...now, dx: dx * k, dy: dy * k });
  };
  const stickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null; controls.touch.x = 0; controls.touch.y = 0; setNub(null);
  };
  const press = (button: "jump" | "attack" | "roll" | "block") => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); controls.touched(); wakeSound(); controls.touch[button] = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); },
    onPointerUp: () => { controls.touch[button] = false; },
    onPointerCancel: () => { controls.touch[button] = false; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const labels = controls.labels();
  const carryOn = !draft && !!saved && !saved.won && (saved.checkpoint >= 0 || saved.level !== levels[0]!.id);
  carryOnRef.current = carryOn;
  const sliders = (
    <div className="cinder__sound">
      <label>Score <input type="range" min="0" max="1" step="0.05" value={mix.music} onChange={(e) => volume("music", Number(e.target.value))} /></label>
      <label>Effects <input type="range" min="0" max="1" step="0.05" value={mix.sfx} onChange={(e) => volume("sfx", Number(e.target.value))} /></label>
    </div>
  );
  const fullScreen = () => {
    // A phone gives the game the whole screen, on its side, where the browser allows it.
    const page = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else { void (page.requestFullscreen?.() ?? page.webkitRequestFullscreen?.()); void (screen.orientation as ScreenOrientation & { lock?: (way: string) => Promise<void> }).lock?.("landscape").catch(() => {}); }
    } catch { /* not on this device */ }
  };
  void keys;
  const builtIn = draft ? 0 : BUILT_IN_FILES.length + 1;
  return (
    <div className={`cinder cinder--${device}`}>
      <div className="cinder__stage" ref={stageRef}>
        <canvas ref={canvasRef} className="cinder__screen" aria-label="Cinderkeep" />
        {mode === "play" && <button type="button" className="cinder__pause" aria-label="Pause" onClick={() => setMode("paused")}>❙❙</button>}
        {mode === "play" && device === "touch" && <button type="button" className="cinder__pause cinder__full" aria-label="Full screen" onClick={fullScreen}>⛶</button>}

        {mode === "title" && (
          <div className="cinder__sheet cinder__sheet--title">
            <h1>Cinderkeep</h1>
            <p className="cinder__lede">A dark keep, a sword and a shield. Every jump you make is stronger than the last, and the more you move the faster you run. Light the lanterns, bring down the Keeper, and find the way out.</p>
            <div className="cinder__buttons">
              {carryOn && saved && <ActionButton onClick={() => begin(saved)}>Carry on{levels.length > 1 ? `: ${levels.find((l) => l.id === saved.level)?.name ?? "The Keep"}` : ""}</ActionButton>}
              <ActionButton variant={carryOn ? "outline" : undefined} onClick={() => { keep(null); setSaved(null); begin(newProgress(levels[0]!.id)); }}>{draft ? "Play the draft" : "New game"}</ActionButton>
              {levels.length > 1 && <ActionButton variant="outline" onClick={() => setMode("levels")}>Levels</ActionButton>}
              <ActionButton variant="outline" onClick={() => setMode("keys")}>Controls and sound</ActionButton>
              <ActionButton variant="outline" onClick={leave}>Back to the parlor</ActionButton>
            </div>
            <p className="cinder__small">{device === "pad" ? "A starts. Start pauses." : device === "touch" ? "Tap to start." : "Enter starts. Esc pauses."}</p>
            {saved?.won && <p className="cinder__small">Finished in {clock(saved.time)} with {saved.gems} gems and {saved.deaths} {saved.deaths === 1 ? "fall" : "falls"}.</p>}
            <p className="cinder__small">{art.real ? "Hero and enemies by Szadzi art." : "Drawn with stand-in art: the level's own art packs are not installed."}</p>
          </div>
        )}

        {mode === "paused" && (
          <div className="cinder__sheet">
            <h2>Paused</h2>
            {sliders}
            <div className="cinder__buttons">
              <ActionButton onClick={() => setMode("play")}>Carry on</ActionButton>
              <ActionButton variant="outline" onClick={() => setMode("keys")}>Controls and sound</ActionButton>
              <ActionButton variant="outline" onClick={() => { const sim = simRef.current; if (sim) { sim.spawn(); setMode("play"); } }}>Back to the last lantern</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Leave the keep</ActionButton>
            </div>
          </div>
        )}

        {mode === "keys" && (
          <div className="cinder__sheet">
            <h2>Controls and sound</h2>
            {sliders}
            <p className="cinder__small">Keyboard: press Change, then the key you want. Esc or P pauses; Enter picks a menu's first button.</p>
            <ul className="cinder__keys">
              {ACTIONS.map(({ id, name }) => (
                <li key={id}>
                  <span>{name}</span>
                  <kbd>{choosing === id ? "press a key…" : keys[id].map(keyName).join("  or  ") || "none"}</kbd>
                  <button type="button" onClick={() => choose(id)} disabled={choosing !== null}>Change</button>
                </li>
              ))}
            </ul>
            <p className="cinder__small">Controller: stick or d-pad to move and climb, A jump, X or Y strike, B roll, any shoulder button or trigger for the shield, Start to pause. On menus A picks and B goes back. It rumbles when you are hit.<br />Touch: a stick wherever your left thumb lands (up and down climb), four buttons under the right. The phone buzzes when you are hit, if the parlor's vibration is on.</p>
            <div className="cinder__buttons">
              <ActionButton onClick={() => { controls.capture = null; setChoosing(null); setMode(simRef.current ? "paused" : "title"); }}>Done</ActionButton>
              <ActionButton variant="outline" onClick={resetKeys}>Put the keys back</ActionButton>
            </div>
          </div>
        )}

        {mode === "levels" && (
          <div className="cinder__sheet">
            <h2>Levels</h2>
            <ul className="cinder__levels">
              {levels.map((l, i) => (
                <li key={l.id}>
                  <span><b>{i + 1}.</b> {l.name}</span>
                  <small>{l.width} by {l.height}{i >= builtIn ? " · made in this parlor" : ""}</small>
                  <button type="button" onClick={() => begin(newProgress(l.id))}>Play</button>
                </li>
              ))}
            </ul>
            <p className="cinder__small">Starting a level here starts it fresh: his legs begin again in each.</p>
            <div className="cinder__buttons"><ActionButton onClick={() => setMode("title")}>Back</ActionButton></div>
          </div>
        )}

        {mode === "cleared" && result && (
          <div className="cinder__sheet cinder__sheet--title">
            <h1>{level.name}: done</h1>
            <dl className="cinder__tally">
              <div><dt>Time</dt><dd>{clock(result.time)}</dd></div>
              <div><dt>Gems</dt><dd>{result.gems}</dd></div>
              <div><dt>Falls</dt><dd>{result.deaths}</dd></div>
            </dl>
            <div className="cinder__buttons">
              <ActionButton onClick={onward}>On to {nextOf(level)?.name ?? "the next"}</ActionButton>
              <ActionButton variant="outline" onClick={leave}>Back to the parlor</ActionButton>
            </div>
          </div>
        )}

        {mode === "won" && result && (
          <div className="cinder__sheet cinder__sheet--title">
            <h1>Out of the keep</h1>
            <p className="cinder__lede">{draft ? "The draft can be finished. Close this tab to go back to the editor." : "Every level is behind you."}</p>
            <dl className="cinder__tally">
              <div><dt>Time</dt><dd>{clock(result.time)}</dd></div>
              <div><dt>Gems</dt><dd>{result.gems}</dd></div>
              <div><dt>Falls</dt><dd>{result.deaths}</dd></div>
            </dl>
            <div className="cinder__buttons">
              <ActionButton onClick={() => { keep(null); setSaved(null); setResult(null); begin(newProgress(levels[0]!.id)); }}>{draft ? "Play it again" : "Play again"}</ActionButton>
              <ActionButton variant="outline" onClick={leave}>Back to the parlor</ActionButton>
            </div>
          </div>
        )}
      </div>

      {mode === "play" && device === "touch" && (
        <div className="cinder__pad">
          <div className="cinder__stick" onPointerDown={stickDown} onPointerMove={stickMove} onPointerUp={stickUp} onPointerCancel={stickUp}>
            {nub ? <span className="cinder__ring" style={{ left: nub.x, top: nub.y }}><i style={{ transform: `translate(${nub.dx}px, ${nub.dy}px)` }} /></span> : <span className="cinder__hint">move</span>}
          </div>
          <div className="cinder__thumbs">
            <button type="button" className="cinder__b cinder__b--block" {...press("block")}>{labels.block === "Shield" ? "Shield" : "Shield"}</button>
            <button type="button" className="cinder__b cinder__b--roll" {...press("roll")}>Roll</button>
            <button type="button" className="cinder__b cinder__b--attack" {...press("attack")}>Strike</button>
            <button type="button" className="cinder__b cinder__b--jump" {...press("jump")}>Jump</button>
          </div>
        </div>
      )}
    </div>
  );
}
