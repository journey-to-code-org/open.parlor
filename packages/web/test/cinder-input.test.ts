// Cinderkeep's controls: a keyboard, a controller and thumbs on the glass all come out as the same
// held buttons, and each can work the menus.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Controls, DEFAULT_KEYS, fillSign, keyName } from "../src/cinder/input";

type Listener = (event: { code: string; repeat?: boolean; preventDefault: () => void; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }) => void;
let listeners: Record<string, Listener[]>;
let pads: (Partial<Gamepad> | null)[];
const key = (type: "keydown" | "keyup", code: string) => { let stopped = false; for (const l of listeners[type] ?? []) l({ code, preventDefault: () => { stopped = true; } }); return stopped; };
const pad = (pressed: number[] = [], axes: number[] = [0, 0]) => ({ connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) })) }) as unknown as Gamepad;

beforeEach(() => {
  listeners = {};
  pads = [];
  vi.stubGlobal("addEventListener", (type: string, l: Listener) => { (listeners[type] ??= []).push(l); });
  vi.stubGlobal("removeEventListener", (type: string, l: Listener) => { listeners[type] = (listeners[type] ?? []).filter((x) => x !== l); });
  vi.stubGlobal("navigator", { getGamepads: () => pads });
});
afterEach(() => vi.unstubAllGlobals());

const fresh = () => { const controls = new Controls(structuredClone(DEFAULT_KEYS)); const detach = controls.attach(); return { controls, detach }; };

describe("the keyboard", () => {
  it("has two keys for every action to begin with, arrows and letters", () => {
    for (const codes of Object.values(DEFAULT_KEYS)) expect(codes.length).toBe(2);
  });
  it("holds what is held, and lets go", () => {
    const { controls } = fresh();
    key("keydown", "ArrowRight"); key("keydown", "Space"); key("keydown", "KeyX");
    expect(controls.read()).toMatchObject({ x: 1, y: 0, jump: true, attack: true, roll: false, block: false });
    key("keyup", "ArrowRight"); key("keydown", "KeyA"); key("keydown", "KeyW"); key("keydown", "KeyC"); key("keydown", "KeyV");
    expect(controls.read()).toMatchObject({ x: -1, y: -1, roll: true, block: true });
  });
  it("keeps the arrows and the space bar from scrolling the page, and leaves other keys alone", () => {
    fresh();
    expect(key("keydown", "ArrowDown")).toBe(true);
    expect(key("keydown", "Space")).toBe(true);
    expect(key("keydown", "KeyQ")).toBe(false);
  });
  it("pauses on Esc or P, and takes a new key for an action", () => {
    const { controls } = fresh();
    let paused = 0;
    controls.onPause = () => paused++;
    key("keydown", "Escape"); key("keydown", "KeyP");
    expect(paused).toBe(2);
    let chosen = "";
    controls.capture = (code) => { chosen = code; };
    key("keydown", "KeyG");
    expect(chosen).toBe("KeyG");
    expect(controls.read().jump).toBe(false);
  });
  it("works a menu: Enter or Space picks, Esc goes back, and nothing reaches the game", () => {
    const { controls } = fresh();
    const seen: string[] = [];
    controls.menu = true;
    controls.onConfirm = () => seen.push("pick"); controls.onBack = () => seen.push("back"); controls.onPause = () => seen.push("pause");
    key("keydown", "Enter"); key("keydown", "Space"); key("keydown", "Escape"); key("keydown", "ArrowRight");
    expect(seen).toEqual(["pick", "pick", "back"]);
    expect(controls.read()).toMatchObject({ x: 0, jump: false });
  });
  it("stops reading when it is taken off the page", () => {
    const { controls, detach } = fresh();
    detach();
    key("keydown", "ArrowRight");
    expect(controls.read().x).toBe(0);
  });
});

describe("a controller", () => {
  it("moves with the stick or the d-pad, past a dead middle", () => {
    const { controls } = fresh();
    pads = [pad([], [0.2, 0.1])];
    expect(controls.read()).toMatchObject({ x: 0, y: 0 });
    pads = [pad([], [0.9, -0.8])];
    expect(controls.read()).toMatchObject({ x: 1, y: -1 });
    pads = [pad([14, 13])];
    expect(controls.read()).toMatchObject({ x: -1, y: 1 });
    expect(controls.device).toBe("pad");
  });
  it("jumps on A, strikes on X or Y, rolls on B, and shields on any shoulder or trigger", () => {
    const { controls } = fresh();
    pads = [pad([0, 2])];
    expect(controls.read()).toMatchObject({ jump: true, attack: true, roll: false, block: false });
    pads = [pad([1, 3])];
    expect(controls.read()).toMatchObject({ jump: false, attack: true, roll: true });
    for (const shoulder of [4, 5, 6, 7]) { pads = [pad([shoulder])]; expect(controls.read().block, `button ${shoulder}`).toBe(true); }
  });
  it("pauses on Start, once for each press", () => {
    const { controls } = fresh();
    let paused = 0;
    controls.onPause = () => paused++;
    pads = [pad([9])]; controls.read(); controls.read();
    pads = [pad([])]; controls.read();
    pads = [pad([9])]; controls.read();
    expect(paused).toBe(2);
  });
  it("works a menu: A or Start picks, B goes back, once for each press", () => {
    const { controls } = fresh();
    const seen: string[] = [];
    controls.menu = true;
    controls.onConfirm = () => seen.push("pick"); controls.onBack = () => seen.push("back"); controls.onPause = () => seen.push("pause"); controls.onPress = () => seen.push("press");
    pads = [pad([0])]; controls.read(); controls.read();
    pads = [pad([])]; controls.read();
    pads = [pad([1])]; controls.read();
    pads = [pad([])]; controls.read();
    pads = [pad([9])]; controls.read();
    expect(seen).toEqual(["press", "pick", "press", "back", "press", "pick"]);
  });
  it("is passed over when none is plugged in", () => {
    const { controls } = fresh();
    pads = [null, null];
    expect(controls.read()).toMatchObject({ x: 0, jump: false });
    expect(controls.device).toBe("keys");
  });
  it("rumbles when asked, if it can", () => {
    const { controls } = fresh();
    const shaken: unknown[] = [];
    pads = [{ ...pad([0]), vibrationActuator: { playEffect: (kind: string, how: object) => { shaken.push([kind, how]); return Promise.resolve(); } } } as unknown as Gamepad];
    controls.read();
    controls.rumble(0.8, 160);
    expect(shaken).toEqual([["dual-rumble", { duration: 160, strongMagnitude: 0.8, weakMagnitude: 1 }]]);
    pads = [pad([0])];
    expect(() => controls.rumble(1, 100)).not.toThrow();
  });
});

describe("thumbs on the glass", () => {
  it("are read like any other buttons, and add to the keyboard's", () => {
    const { controls } = fresh();
    controls.touched();
    Object.assign(controls.touch, { x: -1, y: 1, jump: true, block: true });
    expect(controls.read()).toMatchObject({ x: -1, y: 1, jump: true, attack: false, block: true });
    expect(controls.device).toBe("touch");
    key("keydown", "ArrowRight");
    expect(controls.read().x).toBe(1);
  });
});

describe("what the signs call the buttons", () => {
  it("follows whatever is being played with", () => {
    const { controls } = fresh();
    const sign = "Jump with {jump}. Strike with {attack}. {roll} rolls; hold {block}. Move with {move}.";
    expect(fillSign(sign, controls.labels())).toBe("Jump with Space. Strike with X. C rolls; hold V. Move with ← →.");
    controls.touched();
    expect(fillSign(sign, controls.labels())).toBe("Jump with Jump. Strike with Strike. Roll rolls; hold Shield. Move with the stick.");
    pads = [pad([0])]; controls.read();
    expect(fillSign(sign, controls.labels())).toContain("Jump with A.");
    controls.keys = { ...controls.keys, jump: ["KeyG"] };
    key("keydown", "KeyG"); controls.read();
    expect(fillSign("{jump}", controls.labels())).toBe("A"); // the controller is still held
    expect(keyName("ShiftLeft")).toBe("Shift");
  });
});
