// Cinderkeep's controls: a keyboard (whose keys can be changed), a controller, or thumbs on the
// glass. Each tick the page asks what is held, whichever of them it came from.
import { loadFeedbackSettings } from "../feedback/sounds";
import type { Input } from "./sim";

export type Action = "left" | "right" | "up" | "down" | "jump" | "attack" | "roll" | "block";
export const ACTIONS: { id: Action; name: string }[] = [
  { id: "left", name: "Left" }, { id: "right", name: "Right" }, { id: "up", name: "Up (ladders)" }, { id: "down", name: "Down (ladders, drop off a ledge with Jump)" },
  { id: "jump", name: "Jump" }, { id: "attack", name: "Strike" }, { id: "roll", name: "Roll" }, { id: "block", name: "Shield" },
];
export type Keys = Record<Action, string[]>;
export const DEFAULT_KEYS: Keys = {
  left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], up: ["ArrowUp", "KeyW"], down: ["ArrowDown", "KeyS"],
  jump: ["Space", "KeyZ"], attack: ["KeyX", "KeyJ"], roll: ["KeyC", "KeyK"], block: ["KeyV", "KeyL"],
};
const KEYS_AT = "cinder:keys";

export function loadKeys(): Keys {
  try {
    const kept = JSON.parse(localStorage.getItem(KEYS_AT) ?? "null") as Partial<Keys> | null;
    const keys = structuredClone(DEFAULT_KEYS);
    if (kept && typeof kept === "object") for (const { id } of ACTIONS) { const mine = kept[id]; if (Array.isArray(mine) && mine.length && mine.every((code) => typeof code === "string")) keys[id] = mine.slice(0, 3); }
    return keys;
  } catch {
    return structuredClone(DEFAULT_KEYS);
  }
}
export function saveKeys(keys: Keys) {
  try { localStorage.setItem(KEYS_AT, JSON.stringify(keys)); } catch { /* played without being kept */ }
}

/** A key's code as a person would name it. */
export function keyName(code: string) {
  const arrows: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓" };
  return arrows[code] ?? code.replace(/^Key|^Digit/, "").replace(/(Left|Right)$/, "").replace("Numpad", "Num ");
}

export type Device = "keys" | "touch" | "pad";

export class Controls {
  keys: Keys;
  device: Device = "keys";
  /** What thumbs on the glass are holding (the page's buttons write here). */
  touch = { x: 0, y: 0, jump: false, attack: false, roll: false, block: false };
  onPause: () => void = () => {};
  onDevice: (device: Device) => void = () => {};
  /** While a menu is up: Enter, Space or a controller's A presses its first button, and B (or Esc) goes back. */
  menu = false;
  onConfirm: () => void = () => {};
  onBack: () => void = () => {};
  /** Any press on a controller: the page wakes its sound on it, as it does on a tap or a key. */
  onPress: () => void = () => {};
  /** While a key is being chosen for an action, the next key pressed goes here instead of to the game. */
  capture: ((code: string) => void) | null = null;
  private held = new Set<string>();
  private padWas = { start: false, a: false, b: false };

  constructor(keys: Keys) { this.keys = keys; }

  private use(device: Device) { if (this.device !== device) { this.device = device; this.onDevice(device); } }

  attach(): () => void {
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (this.capture) { event.preventDefault(); if (event.code !== "Escape") this.capture(event.code); else this.capture(""); return; }
      if (this.menu) {
        if (event.repeat) return;
        if (event.code === "Enter" || event.code === "Space") { event.preventDefault(); this.use("keys"); this.onConfirm(); }
        else if (event.code === "Escape" || event.code === "Backspace") this.onBack();
        return;
      }
      if (event.code === "Escape" || event.code === "KeyP") { if (!event.repeat) this.onPause(); return; }
      if (!Object.values(this.keys).some((codes) => codes.includes(event.code))) return;
      event.preventDefault(); // the arrows and the space bar would scroll the page
      this.held.add(event.code);
      this.use("keys");
    };
    const up = (event: KeyboardEvent) => this.held.delete(event.code);
    const blur = () => { this.held.clear(); Object.assign(this.touch, { x: 0, y: 0, jump: false, attack: false, roll: false, block: false }); };
    addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", blur);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", blur); };
  }

  touched() { this.use("touch"); }

  read(): Input {
    const on = (action: Action) => this.keys[action].some((code) => this.held.has(code));
    const input: Input = {
      x: (on("right") ? 1 : 0) - (on("left") ? 1 : 0) || this.touch.x,
      y: (on("down") ? 1 : 0) - (on("up") ? 1 : 0) || this.touch.y,
      jump: on("jump") || this.touch.jump, attack: on("attack") || this.touch.attack, roll: on("roll") || this.touch.roll, block: on("block") || this.touch.block,
    };
    const pad = typeof navigator.getGamepads === "function" ? [...navigator.getGamepads()].find((p) => p && p.connected) : null;
    if (pad) {
      const b = (i: number) => !!pad.buttons[i]?.pressed, ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      const x = b(15) || ax > 0.4 ? 1 : b(14) || ax < -0.4 ? -1 : 0, y = b(13) || ay > 0.55 ? 1 : b(12) || ay < -0.55 ? -1 : 0;
      if (x || y || [0, 1, 2, 3, 4, 5, 6, 7].some(b)) this.use("pad");
      input.x ||= x; input.y ||= y;
      input.jump ||= b(0); input.attack ||= b(2) || b(3); input.roll ||= b(1); input.block ||= b(4) || b(5) || b(6) || b(7);
      const now = { start: b(9) || b(8), a: b(0), b: b(1) };
      if ((now.start && !this.padWas.start) || (now.a && !this.padWas.a) || (now.b && !this.padWas.b)) this.onPress();
      if (this.menu) {
        // On a menu the controller presses its buttons: A (or Start) the first one, B back.
        if ((now.a && !this.padWas.a) || (now.start && !this.padWas.start)) { this.use("pad"); this.onConfirm(); }
        else if (now.b && !this.padWas.b) this.onBack();
      } else if (now.start && !this.padWas.start) this.onPause();
      this.padWas = now;
    }
    return input;
  }

  /**
   * A jolt he can feel: a controller rumbles, a phone buzzes. `strength` is 0 to 1. Phones keep to
   * the parlor's own vibration setting.
   */
  rumble(strength: number, ms: number) {
    try {
      if (this.device === "pad") {
        const pad = typeof navigator.getGamepads === "function" ? [...navigator.getGamepads()].find((p) => p && p.connected) : null;
        const motor = (pad as (Gamepad & { vibrationActuator?: { playEffect?: (kind: string, how: object) => Promise<unknown> } }) | null | undefined)?.vibrationActuator;
        void motor?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: Math.min(1, strength * 1.4) })?.catch(() => {});
      } else if (this.device === "touch" && typeof navigator.vibrate === "function" && loadFeedbackSettings().vibrate) navigator.vibrate(Math.round(ms * (0.4 + strength * 0.6)));
    } catch { /* nothing to shake */ }
  }

  /** What to call each button in the level's signs, for whatever is being played with. */
  labels(): Record<string, string> {
    if (this.device === "touch") return { move: "the stick", jump: "Jump", attack: "Strike", roll: "Roll", block: "Shield" };
    if (this.device === "pad") return { move: "the stick", jump: "A", attack: "X", roll: "B", block: "a shoulder button" };
    const first = (action: Action) => keyName(this.keys[action][0] ?? "?");
    return { move: `${first("left")} ${first("right")}`, jump: first("jump"), attack: first("attack"), roll: first("roll"), block: first("block") };
  }
}

export const fillSign = (text: string, labels: Record<string, string>) => text.replace(/\{(\w+)\}/g, (whole, token: string) => labels[token] ?? whole);
