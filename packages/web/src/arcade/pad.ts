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
  /** Held, it goes again and again, like a key held down (for moving a cursor or through a list). */
  repeat?: boolean;
  defaults: PadControl[];
}

const PAUSE: PadAction = { key: "pause", label: "Pause, or play again", sends: "pause", defaults: ["b9"] };

/**
 * What a mapping is for: an arcade game, or "everywhere" (every other screen: the card, board,
 * word and sport tables, the menus), where the controller goes from one thing to the next and
 * works it (padFocus.ts, PadAnywhere.tsx).
 */
export type PadGame = ArcadeGameId | "everywhere";

/** The moves a controller can make in each game played at the arcade table, and everywhere else. */
export const PAD_ACTIONS: Partial<Record<PadGame, readonly PadAction[]>> = {
  everywhere: [
    { key: "next", label: "On to the next thing", sends: "padnext", repeat: true, defaults: ["b5"] },
    { key: "prev", label: "Back to the thing before", sends: "padprev", repeat: true, defaults: ["b4"] },
    { key: "up", label: "Up (aim, move on the board, a list, the keyboard)", sends: "arrowup", repeat: true, defaults: ["b12", "a1-"] },
    { key: "down", label: "Down", sends: "arrowdown", repeat: true, defaults: ["b13", "a1+"] },
    { key: "left", label: "Left", sends: "arrowleft", repeat: true, defaults: ["b14", "a0-"] },
    { key: "right", label: "Right", sends: "arrowright", repeat: true, defaults: ["b15", "a0+"] },
    { key: "press", label: "Press it: play, pick, shoot, or type on the keyboard", sends: "enter", defaults: ["b0"] },
    { key: "back", label: "Close it, or rub out on the keyboard", sends: "escape", defaults: ["b1"] },
  ],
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
    { key: "prev", label: "Shop: the one above", sends: "padprev", repeat: true, defaults: ["b12", "b4", "a1-"] },
    { key: "next", label: "Shop: the one below", sends: "padnext", repeat: true, defaults: ["b13", "b5", "a1+"] },
    { key: "buy", label: "Buy the one picked out", sends: "padbuy", defaults: ["b3"] },
    PAUSE,
  ],
  bulwark: [
    { key: "up", label: "Cursor up", sends: "padup", repeat: true, defaults: ["b12", "a1-"] },
    { key: "down", label: "Cursor down", sends: "paddown", repeat: true, defaults: ["b13", "a1+"] },
    { key: "left", label: "Cursor left", sends: "padleft", repeat: true, defaults: ["b14", "a0-"] },
    { key: "right", label: "Cursor right", sends: "padright", repeat: true, defaults: ["b15", "a0+"] },
    { key: "place", label: "Build here, or pick out the tower", sends: "padplace", defaults: ["b0"] },
    { key: "back", label: "Put it down (stop building or picking out)", sends: "escape", defaults: ["b1"] },
    { key: "prev", label: "Shop: the one before", sends: "padprev", repeat: true, defaults: ["b4"] },
    { key: "next", label: "Shop: the one after", sends: "padnext", repeat: true, defaults: ["b5"] },
    { key: "upgrade", label: "Upgrade the tower picked out", sends: "u", defaults: ["b2"] },
    { key: "sell", label: "Sell the tower picked out", sends: "s", defaults: ["b3"] },
    { key: "send", label: "Send the next wave", sends: " ", defaults: ["b7"] },
    { key: "undo", label: "Undo the last build", sends: "z", defaults: ["b6"] },
    { key: "blizzard", label: "Blizzard", sends: "b", defaults: ["b10"] },
    { key: "raid", label: "Raid", sends: "r", defaults: ["b8"] },
    PAUSE,
  ],
  airhockey: [
    { key: "move", label: "Move your mallet", stick: true, defaults: ["s0"] },
    PAUSE,
  ],
  zubraquest: [
    { key: "up", label: "Walk up (and up the title's list)", sends: "arrowup", repeat: true, defaults: ["b12", "a1-"] },
    { key: "down", label: "Walk down", sends: "arrowdown", repeat: true, defaults: ["b13", "a1+"] },
    { key: "left", label: "Walk left", sends: "arrowleft", defaults: ["b14", "a0-"] },
    { key: "right", label: "Walk right", sends: "arrowright", defaults: ["b15", "a0+"] },
    { key: "a", label: "A: swing, talk, pick", sends: "z", defaults: ["b0"] },
    { key: "b", label: "B: use your tool", sends: "x", defaults: ["b1", "b2"] },
    { key: "tool", label: "Change tool", sends: "tab", defaults: ["b3", "b5"] },
    { key: "pause", label: "Start, or pause", sends: "pause", defaults: ["b9"] },
  ],
  // Pink Slips is its own game in a frame: these are the keys it knows (by their codes).
  pinkslips: [
    { key: "gas", label: "Gas", sends: "ArrowUp", defaults: ["b7"] },
    { key: "brake", label: "Brake, or the clutch", sends: "ArrowDown", defaults: ["b6"] },
    { key: "up", label: "Up (menus)", sends: "ArrowUp", repeat: true, defaults: ["b12", "a1-"] },
    { key: "down", label: "Down (menus)", sends: "ArrowDown", repeat: true, defaults: ["b13", "a1+"] },
    { key: "left", label: "Left", sends: "ArrowLeft", repeat: true, defaults: ["b14", "a0-"] },
    { key: "right", label: "Right", sends: "ArrowRight", repeat: true, defaults: ["b15", "a0+"] },
    { key: "shiftUp", label: "Shift up", sends: "KeyE", defaults: ["b5"] },
    { key: "shiftDown", label: "Shift down", sends: "KeyQ", defaults: ["b4"] },
    { key: "nitrous", label: "Nitrous", sends: "KeyN", defaults: ["b2"] },
    { key: "pick", label: "Pick, or go on", sends: "Enter", defaults: ["b0", "b9"] },
    { key: "back", label: "Back", sends: "Escape", defaults: ["b1"] },
    { key: "help", label: "What can be picked", sends: "KeyH", defaults: ["b3"] },
  ],
  // Delbie's Counter is a screen of forms: the controller goes from one thing on it to the next and works it.
  counter: [
    { key: "next", label: "On to the next thing", sends: "padnext", repeat: true, defaults: ["b5"] },
    { key: "prev", label: "Back to the thing before", sends: "padprev", repeat: true, defaults: ["b4"] },
    { key: "up", label: "Up (to the thing before, in a list, on the keyboard)", sends: "arrowup", repeat: true, defaults: ["b12", "a1-"] },
    { key: "down", label: "Down (to the next thing, in a list, on the keyboard)", sends: "arrowdown", repeat: true, defaults: ["b13", "a1+"] },
    { key: "left", label: "Left (in a choice, on the keyboard)", sends: "arrowleft", repeat: true, defaults: ["b14", "a0-"] },
    { key: "right", label: "Right (in a choice, on the keyboard)", sends: "arrowright", repeat: true, defaults: ["b15", "a0+"] },
    { key: "press", label: "Press it, pick it, or type on the keyboard", sends: "enter", defaults: ["b0"] },
    { key: "back", label: "Close it, or rub out on the keyboard", sends: "escape", defaults: ["b1"] },
  ],
};

export type PadMap = Record<string, PadControl[]>;

const storeKey = (game: PadGame) => `cardroom:arcade:pad:${game}`;
const CONTROL = /^(b\d{1,2}|a\d[+-]|s[01])$/;

/** The game's mapping: what's saved here, over the usual one. */
export function loadPadMap(game: PadGame): PadMap {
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

export function savePadMap(game: PadGame, map: PadMap | null) {
  try {
    if (map) localStorage.setItem(storeKey(game), JSON.stringify(map));
    else localStorage.removeItem(storeKey(game));
  } catch {
    // Private browsing, or storage full: the mapping lasts as long as the page.
  }
}

/** Whether the mapping is the usual one. */
export function padMapIsUsual(game: PadGame, map: PadMap): boolean {
  return (PAD_ACTIONS[game] ?? []).every((a) => JSON.stringify(map[a.key] ?? []) === JSON.stringify(a.defaults));
}

/**
 * The mapping with `control` given to `action`, in place of what it had. Anything else that had it
 * loses it, so one button doesn't do two things (a stick given to one move swaps with the other's).
 */
export function bindPad(game: PadGame, map: PadMap, action: string, control: PadControl): PadMap {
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

/**
 * A screen that reads the controller itself (an arcade game, the counter) claims it while it's
 * open, so the controller's everywhere-else navigation (PadAnywhere) stands aside.
 */
let claims = 0;
export function claimPad(): () => void {
  claims += 1;
  let done = false;
  return () => {
    if (!done) claims -= 1;
    done = true;
  };
}
export const padClaimed = () => claims > 0;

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
export function padKeys(game: PadGame, map: PadMap, pad: Pick<Gamepad, "buttons" | "axes">): Set<string> {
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

/** A held move that repeats: first after this long, then this often (ms). */
const REPEAT_FIRST = 320;
const REPEAT_EVERY = 130;

/** How far a stick goes before it counts. */
export const STICK_DEAD = 0.25;

/** A stick (0 left, 1 right), as [x, y] from -1 to 1, nothing inside the dead zone. */
export function padStickAt(pad: Pick<Gamepad, "axes">, stick: 0 | 1): [number, number] {
  const x = pad.axes[stick * 2] ?? 0;
  const y = pad.axes[stick * 2 + 1] ?? 0;
  const far = Math.hypot(x, y);
  if (far < STICK_DEAD) return [0, 0];
  const k = Math.min(1, (far - STICK_DEAD) / (1 - STICK_DEAD)) / far;
  return [x * k, y * k];
}

/**
 * A controller held down as keys for the table: call `poll` every frame, and it says each key
 * the mapping holds down as it goes down and as it comes up. It listens to the first controller
 * that has anything pressed, and sticks with it.
 */
export function padPoller(game: PadGame, send: (key: string, down: boolean, repeat?: boolean) => void, pads: () => Gamepad[] = connectedPads, now: () => number = () => performance.now()) {
  const map = loadPadMap(game);
  const repeats = new Set((PAD_ACTIONS[game] ?? []).filter((a) => a.repeat && a.sends).map((a) => a.sends!));
  let held = new Set<string>();
  let using: string | null = null;
  /** When each held key that repeats goes again. */
  const again = new Map<string, number>();
  return {
    poll() {
      const all = pads();
      let pad = all.find((p) => p.id + p.index === using) ?? null;
      if (!pad) {
        pad = all.find((p) => padKeys(game, map, p).size > 0) ?? null;
        if (pad) using = pad.id + pad.index;
      }
      const keys = pad ? padKeys(game, map, pad) : new Set<string>();
      const t = now();
      for (const k of held) if (!keys.has(k)) (send(k, false), again.delete(k));
      for (const k of keys) {
        if (!held.has(k)) {
          send(k, true);
          if (repeats.has(k)) again.set(k, t + REPEAT_FIRST);
        } else if ((again.get(k) ?? Infinity) <= t) {
          send(k, true, true);
          again.set(k, t + REPEAT_EVERY);
        }
      }
      held = keys;
    },
    clear() {
      for (const k of held) send(k, false);
      held = new Set();
      again.clear();
    },
  };
}
