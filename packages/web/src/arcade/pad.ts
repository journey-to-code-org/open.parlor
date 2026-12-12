// A controller (gamepad) at the arcade, with its buttons mapped to the game's moves. Each game's
// moves are said here with the key the game already answers to, so a button held is that key held:
// the games' controls don't need to know a controller is there. Each game's mapping starts as the
// usual one for a standard controller, and can be changed on its setup screen; it's kept in this
// browser. Shapestorm's sticks are read as sticks (controls.ts, shapestormPad), and only say here
// which stick does what.
import type { ArcadeGameId } from "@journey-to-code/games";

/**
 * Something on a controller: "b7" is button 7; "a1+" and "a1-" are axis 1 pushed one way or the
 * other; "s0" and "s1" are the left and right sticks, for a move that is a stick.
 */
export type PadControl = string;

export interface PadAction {
  key: string;
  label: string;
  /** The key it holds down, as the table's keyboard handler names keys. "pause" pauses, or starts again once a game is over. */
  sends?: string;
  /** A stick, not a button: bound to "s0" or "s1". */
  stick?: boolean;
  defaults: PadControl[];
}

const PAUSE: PadAction = { key: "pause", label: "Pause, or play again", sends: "pause", defaults: ["b9"] };

/** The moves a controller can make in each game played at the arcade table. */
export const PAD_ACTIONS: Partial<Record<ArcadeGameId, readonly PadAction[]>> = {
  skyfire: [
    { key: "up", label: "Fly up", sends: "arrowup", defaults: ["b12", "a1-"] },
    { key: "down", label: "Fly down", sends: "arrowdown", defaults: ["b13", "a1+"] },
    { key: "left", label: "Fly left", sends: "arrowleft", defaults: ["b14", "a0-"] },
    { key: "right", label: "Fly right", sends: "arrowright", defaults: ["b15", "a0+"] },
    { key: "fire", label: "Fire", sends: "z", defaults: ["b0", "b7"] },
    { key: "bomb", label: "Bomb", sends: "x", defaults: ["b1", "b5"] },
    { key: "slow", label: "Fly slowly", sends: "shift", defaults: ["b4", "b6"] },
    PAUSE,
  ],
  shapestorm: [
    { key: "move", label: "Move", stick: true, defaults: ["s0"] },
    { key: "aim", label: "Aim and fire", stick: true, defaults: ["s1"] },
    { key: "bomb", label: "Bomb", defaults: ["b0", "b4", "b5", "b6", "b7"] },
    PAUSE,
  ],
  pinball: [
    { key: "left", label: "Left flipper", sends: "z", defaults: ["b4", "b6"] },
    { key: "right", label: "Right flipper", sends: "/", defaults: ["b5", "b7"] },
    { key: "launch", label: "Plunger (hold, then let go)", sends: " ", defaults: ["b0"] },
    { key: "nudgeLeft", label: "Nudge left", sends: "x", defaults: ["a0-", "b14"] },
    { key: "nudgeRight", label: "Nudge right", sends: ".", defaults: ["a0+", "b15"] },
    PAUSE,
  ],
  chipstack: [
    { key: "tap", label: "Tap (hold to keep tapping)", sends: " ", defaults: ["b0"] },
    { key: "catch", label: "Catch the gold", sends: "g", defaults: ["b2"] },
    PAUSE,
  ],
  bulwark: [
    { key: "send", label: "Send the next wave", sends: " ", defaults: ["b0"] },
    { key: "undo", label: "Undo the last build", sends: "z", defaults: ["b1"] },
    { key: "blizzard", label: "Blizzard", sends: "b", defaults: ["b2"] },
    { key: "raid", label: "Raid", sends: "r", defaults: ["b3"] },
    PAUSE,
  ],
};

export type PadMap = Record<string, PadControl[]>;

const storeKey = (game: ArcadeGameId) => `cardroom:arcade:pad:${game}`;
const CONTROL = /^(b\d{1,2}|a\d[+-]|s[01])$/;

/** The game's mapping: what's saved here, over the usual one. */
export function loadPadMap(game: ArcadeGameId): PadMap {
  const actions = PAD_ACTIONS[game] ?? [];
  let saved: Record<string, unknown> = {};
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(storeKey(game));
    if (raw) saved = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    saved = {};
  }
  const map: PadMap = {};
  for (const a of actions) {
    const mine = saved[a.key];
    map[a.key] = Array.isArray(mine) ? mine.filter((c): c is string => typeof c === "string" && CONTROL.test(c) && c.startsWith("s") === !!a.stick) : [...a.defaults];
  }
  return map;
}

export function savePadMap(game: ArcadeGameId, map: PadMap | null) {
  try {
    if (map) localStorage.setItem(storeKey(game), JSON.stringify(map));
    else localStorage.removeItem(storeKey(game));
  } catch {
    // Private browsing, or storage full: the mapping lasts as long as the page.
  }
}

/** Whether the mapping is the usual one. */
export function padMapIsUsual(game: ArcadeGameId, map: PadMap): boolean {
  return (PAD_ACTIONS[game] ?? []).every((a) => JSON.stringify(map[a.key] ?? []) === JSON.stringify(a.defaults));
}

/**
 * The mapping with `control` given to `action`, in place of what it had. Anything else that had it
 * loses it, so one button doesn't do two things (a stick given to one move swaps with the other's).
 */
export function bindPad(game: ArcadeGameId, map: PadMap, action: string, control: PadControl): PadMap {
  const next: PadMap = {};
  const before = map[action] ?? [];
  for (const a of PAD_ACTIONS[game] ?? []) {
    const had = map[a.key] ?? [];
    if (a.key === action) next[a.key] = [control];
    else if (had.includes(control)) next[a.key] = a.stick ? before.filter((c) => c !== control) : had.filter((c) => c !== control);
    else next[a.key] = [...had];
  }
  return next;
}

/** How far a stick or a trigger has to go before it counts as pressed. */
const PRESSED = 0.5;

/** Whether a controller has this control pressed (a stick: pushed any way). */
export function padHas(pad: Pick<Gamepad, "buttons" | "axes">, control: PadControl): boolean {
  if (control.startsWith("b")) {
    const b = pad.buttons[Number(control.slice(1))];
    return !!b && (b.pressed || b.value > PRESSED);
  }
  if (control.startsWith("a")) {
    const v = pad.axes[Number(control[1])] ?? 0;
    return control.endsWith("+") ? v > PRESSED : v < -PRESSED;
  }
  const s = Number(control[1]) * 2;
  return Math.hypot(pad.axes[s] ?? 0, pad.axes[s + 1] ?? 0) > PRESSED;
}

/** Which stick (0 left, 1 right) a stick move is on. */
export function padStick(map: PadMap, action: string, otherwise: 0 | 1): 0 | 1 {
  const c = map[action]?.[0];
  return c === "s0" ? 0 : c === "s1" ? 1 : otherwise;
}

/** The keys a controller is holding down, as the mapping says. */
export function padKeys(game: ArcadeGameId, map: PadMap, pad: Pick<Gamepad, "buttons" | "axes">): Set<string> {
  const held = new Set<string>();
  for (const a of PAD_ACTIONS[game] ?? []) {
    if (a.sends && (map[a.key] ?? []).some((c) => padHas(pad, c))) held.add(a.sends);
  }
  return held;
}

const BUTTONS = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Back", "Start", "Left stick press", "Right stick press", "D-pad up", "D-pad down", "D-pad left", "D-pad right", "Home"];
const AXES = ["Left stick left", "Left stick right", "Left stick up", "Left stick down", "Right stick left", "Right stick right", "Right stick up", "Right stick down"];

/** A control's name, as on a standard (Xbox-style) controller. */
export function padControlName(control: PadControl): string {
  if (control === "s0") return "Left stick";
  if (control === "s1") return "Right stick";
  if (control.startsWith("b")) return BUTTONS[Number(control.slice(1))] ?? `Button ${control.slice(1)}`;
  const axis = Number(control[1]);
  return AXES[axis * 2 + (control.endsWith("+") ? 1 : 0)] ?? `Axis ${axis} ${control.endsWith("+") ? "+" : "−"}`;
}

/** The controllers plugged in. */
export function connectedPads(): Gamepad[] {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return [];
  return [...navigator.getGamepads()].filter((p): p is Gamepad => !!p && p.connected);
}

/** A controller's name, without the browser's ids in brackets. */
export function padName(pad: Gamepad): string {
  return pad.id.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim() || "A controller";
}

/**
 * Something on a controller just pressed, compared with how it was at `rest` (some triggers rest
 * pushed all the way one way, so a control counts only once it moves from where it was).
 */
export function pressedSince(rest: Pick<Gamepad, "buttons" | "axes">, now: Pick<Gamepad, "buttons" | "axes">, stick: boolean): PadControl | null {
  if (stick) {
    for (const s of [0, 1]) {
      const was = Math.hypot(rest.axes[s * 2] ?? 0, rest.axes[s * 2 + 1] ?? 0);
      if (!(was > PRESSED) && padHas(now, `s${s}`)) return `s${s}`;
    }
    return null;
  }
  for (let i = 0; i < now.buttons.length; i++) {
    if (!padHas(rest, `b${i}`) && padHas(now, `b${i}`)) return `b${i}`;
  }
  for (let i = 0; i < now.axes.length; i++) {
    for (const way of ["+", "-"]) {
      const c = `a${i}${way}`;
      if (!padHas(rest, c) && padHas(now, c) && Math.abs((now.axes[i] ?? 0) - (rest.axes[i] ?? 0)) > PRESSED) return c;
    }
  }
  return null;
}

/** A controller's state, copied (the browser's objects may change under us). */
export function padSnapshot(pad: Gamepad): Pick<Gamepad, "buttons" | "axes"> {
  return { buttons: pad.buttons.map((b) => ({ pressed: b.pressed, touched: b.touched, value: b.value })), axes: [...pad.axes] };
}

/**
 * A controller held down as keys for the table: call `poll` every frame, and it says each key
 * the mapping holds down as it goes down and as it comes up. It listens to the first controller
 * that has anything pressed, and sticks with it.
 */
export function padPoller(game: ArcadeGameId, send: (key: string, down: boolean) => void, pads: () => Gamepad[] = connectedPads) {
  const map = loadPadMap(game);
  let held = new Set<string>();
  let using: string | null = null;
  return {
    poll() {
      const all = pads();
      let pad = all.find((p) => p.id + p.index === using) ?? null;
      if (!pad) {
        pad = all.find((p) => padKeys(game, map, p).size > 0) ?? null;
        if (pad) using = pad.id + pad.index;
      }
      const now = pad ? padKeys(game, map, pad) : new Set<string>();
      for (const k of held) if (!now.has(k)) send(k, false);
      for (const k of now) if (!held.has(k)) send(k, true);
      held = now;
    },
    clear() {
      for (const k of held) send(k, false);
      held = new Set();
    },
  };
}
