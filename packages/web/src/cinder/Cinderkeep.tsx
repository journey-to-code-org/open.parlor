// Cinderkeep: a side-on action platformer through a dark keep. It began as a Unity project for a
// game jam (one level laid out in tiles, art packs, no code); the level is that one, read out of
// the Unity scene (scripts/cinder-level.mjs), and the game round it is written here. The rules are
// in sim.ts, the pictures in draw.ts and art.ts, the controls in input.ts. Menus are Zubra's.
import ActionButton from "@open-parlor/ui/zubra-ui/action-button.zb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadArt, NO_ART, type Art } from "./art";
import { Painter } from "./draw";
import { ACTIONS, Controls, DEFAULT_KEYS, fillSign, keyName, loadKeys, saveKeys, type Action, type Device, type Keys } from "./input";
import { buildLevel } from "./level";
import { DT, newProgress, Sim, type Progress } from "./sim";
import { closeSound, playFx, wakeSound } from "./sound";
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

type Mode = "title" | "play" | "paused" | "keys" | "won";

export function Cinderkeep({ onLeave }: { onLeave: () => void }) {
  const level = useMemo(buildLevel, []);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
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

  // The art packs, if they have been put in public/cinder/art/.
  useEffect(() => {
    let live = true;
    void loadArt(`${import.meta.env.BASE_URL}cinder/art/`, level.sheets).then((found) => { if (live) setArt(found); });
    return () => { live = false; };
  }, [level]);

  const begin = useCallback((progress: Progress) => {
    wakeSound();
    simRef.current = new Sim(level, progress);
    setMode("play");
  }, [level]);

  // `?lantern=3` starts at the fourth lantern; `&col=` and `&row=` stand him on a tile instead, and
  // `&jump=` and `&speed=` give his legs those numbers: for looking at one part of the level.
  useEffect(() => {
    const wanted = new URLSearchParams(location.search).get("lantern");
    if (wanted === null) return;
    const lanterns = level.events.map((e, i) => (e.type === "checkpoint" ? i : -1)).filter((i) => i >= 0);
    const n = Math.max(0, Math.min(lanterns.length - 1, Number(wanted) || 0));
    const q = new URLSearchParams(location.search);
    begin({ ...newProgress(), checkpoint: lanterns[n]!, jumpForce: Number(q.get("jump")) || -1, speed: Number(q.get("speed")) || -1 });
    const col = Number(q.get("col")), row = Number(q.get("row")), sim = simRef.current;
    if (col > 0 && row > 0 && sim) Object.assign(sim.player, { x: col * 16 + 8, y: row * 16, safe: 2 });
  }, [level, begin]);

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
          playFx(sim.fx);
          if (sim.progress.done.length + sim.progress.checkpoint !== before || sim.progress.won) sinceSave = 99;
          if (sim.progress.won) { keep(sim.progress); setSaved(sim.progress); setResult({ ...sim.progress }); setMode("won"); break; }
        }
        if (owed > DT * 5) owed = 0;
        if ((sinceSave += dt) > 5) { sinceSave = 0; keep(sim.progress); }
      } else controls.read(); // a controller's Start still pauses and resumes
      const shown = sim ?? attract;
      painter.draw(shown, now / 1000, playing ? dt : 0, playing && shown.sign ? fillSign(shown.sign, controls.labels()) : null);
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); watcher.disconnect(); if (simRef.current) { keep(simRef.current.progress); } };
  }, [art, level, controls]);

  const leave = () => { if (simRef.current && !simRef.current.progress.won) keep(simRef.current.progress); onLeave(); };
  const toTitle = () => { const sim = simRef.current; if (sim) { keep(sim.progress); setSaved({ ...sim.progress }); } simRef.current = null; setMode("title"); };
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
  void keys;
  return (
    <div className={`cinder cinder--${device}`}>
      <div className="cinder__stage" ref={stageRef}>
        <canvas ref={canvasRef} className="cinder__screen" aria-label="Cinderkeep" />
        {mode === "play" && <button type="button" className="cinder__pause" aria-label="Pause" onClick={() => setMode("paused")}>❙❙</button>}

        {mode === "title" && (
          <div className="cinder__sheet cinder__sheet--title">
            <h1>Cinderkeep</h1>
            <p className="cinder__lede">A dark keep, a sword and a shield. Every jump you make is stronger than the last, and the more you move the faster you run. Light the lanterns, bring down the Keeper, and find the way out.</p>
            <div className="cinder__buttons">
              {saved && !saved.won && saved.checkpoint >= 0 && <ActionButton onClick={() => begin(saved)}>Carry on</ActionButton>}
              <ActionButton variant={saved && !saved.won && saved.checkpoint >= 0 ? "outline" : undefined} onClick={() => { keep(null); setSaved(null); begin(newProgress()); }}>New game</ActionButton>
              <ActionButton variant="outline" onClick={() => setMode("keys")}>Controls</ActionButton>
              <ActionButton variant="outline" onClick={leave}>Back to the parlor</ActionButton>
            </div>
            {saved?.won && <p className="cinder__small">Finished in {clock(saved.time)} with {saved.gems} gems and {saved.deaths} {saved.deaths === 1 ? "fall" : "falls"}.</p>}
            <p className="cinder__small">{art.real ? "Hero and enemies by Szadzi art." : "Drawn with stand-in art: the level's own art packs are not installed."}</p>
          </div>
        )}

        {mode === "paused" && (
          <div className="cinder__sheet">
            <h2>Paused</h2>
            <div className="cinder__buttons">
              <ActionButton onClick={() => setMode("play")}>Carry on</ActionButton>
              <ActionButton variant="outline" onClick={() => setMode("keys")}>Controls</ActionButton>
              <ActionButton variant="outline" onClick={() => { const sim = simRef.current; if (sim) { sim.spawn(); setMode("play"); } }}>Back to the last lantern</ActionButton>
              <ActionButton variant="outline" onClick={toTitle}>Leave the keep</ActionButton>
            </div>
          </div>
        )}

        {mode === "keys" && (
          <div className="cinder__sheet">
            <h2>Controls</h2>
            <p className="cinder__small">Keyboard: press Change, then the key you want. Esc or P pauses.</p>
            <ul className="cinder__keys">
              {ACTIONS.map(({ id, name }) => (
                <li key={id}>
                  <span>{name}</span>
                  <kbd>{choosing === id ? "press a key…" : keys[id].map(keyName).join("  or  ") || "none"}</kbd>
                  <button type="button" onClick={() => choose(id)} disabled={choosing !== null}>Change</button>
                </li>
              ))}
            </ul>
            <p className="cinder__small">Controller: stick or d-pad to move, A jump, X strike, B roll, a shoulder button for the shield, Start to pause.<br />Touch: a stick under the left thumb, four buttons under the right.</p>
            <div className="cinder__buttons">
              <ActionButton onClick={() => { controls.capture = null; setChoosing(null); setMode(simRef.current ? "paused" : "title"); }}>Done</ActionButton>
              <ActionButton variant="outline" onClick={resetKeys}>Put the keys back</ActionButton>
            </div>
          </div>
        )}

        {mode === "won" && result && (
          <div className="cinder__sheet cinder__sheet--title">
            <h1>Out of the keep</h1>
            <p className="cinder__lede">The Keeper is down and the way out stands open.</p>
            <dl className="cinder__tally">
              <div><dt>Time</dt><dd>{clock(result.time)}</dd></div>
              <div><dt>Gems</dt><dd>{result.gems}</dd></div>
              <div><dt>Falls</dt><dd>{result.deaths}</dd></div>
            </dl>
            <div className="cinder__buttons">
              <ActionButton onClick={() => { keep(null); setSaved(null); setResult(null); begin(newProgress()); }}>Play again</ActionButton>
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
