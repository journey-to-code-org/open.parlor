// The pilot's hands: keyboard, mouse, controller and touch, all read into one Input each step.
import type { Input } from "./game";

export type Device = "keys" | "mouse" | "pad" | "touch";

const DEAD = 0.14;
const dead = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

export class Controls {
  private down = new Set<string>();
  /** The mouse as a stick: where it is from the middle of the screen, -1 to 1. */
  private mouse = { x: 0, y: 0, on: false, fire: false, missile: false };
  /** The thumbs: the stick's lean, and the buttons held. */
  readonly touch = { x: 0, y: 0, fire: false, missile: false, boost: false, brake: false };
  device: Device = "keys";
  onDevice: (d: Device) => void = () => {};
  onPause: () => void = () => {};
  onCamera: () => void = () => {};
  /** A menu is up: Enter and Escape work it instead of flying. */
  menu = true;
  onConfirm: () => void = () => {};
  private padWas = new Map<number, boolean>();
  private element: HTMLElement | null = null;
  mouseSteer = true;

  private use(d: Device) {
    if (this.device !== d) { this.device = d; this.onDevice(d); }
  }

  attach(element: HTMLElement) {
    this.element = element;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const isDown = e.type === "keydown";
      if (isDown && !e.repeat) {
        if (e.code === "Escape" || e.code === "KeyP") { this.onPause(); e.preventDefault(); return; }
        if (e.code === "KeyC" || e.code === "KeyV") this.onCamera();
        if (this.menu && (e.code === "Enter" || e.code === "NumpadEnter")) { this.onConfirm(); e.preventDefault(); return; }
      }
      if (isDown) this.down.add(e.code);
      else this.down.delete(e.code);
      if (!this.menu && /^(Arrow|Space)/.test(e.code)) e.preventDefault();
      if (isDown) this.use("keys");
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const box = element.getBoundingClientRect();
      this.mouse.x = ((e.clientX - box.left) / box.width) * 2 - 1;
      this.mouse.y = ((e.clientY - box.top) / box.height) * 2 - 1;
      if (!this.menu && this.mouseSteer && (Math.abs(this.mouse.x) > 0.06 || Math.abs(this.mouse.y) > 0.06) && this.device !== "mouse" && this.device !== "pad") this.use("mouse");
      this.mouse.on = true;
    };
    const press = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || this.menu) return;
      if (e.button === 0) this.mouse.fire = e.type === "pointerdown";
      if (e.button === 2) this.mouse.missile = e.type === "pointerdown";
    };
    const noMenu = (e: Event) => { if (!this.menu) e.preventDefault(); };
    const blur = () => { this.down.clear(); this.mouse.fire = this.mouse.missile = false; };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", press);
    element.addEventListener("contextmenu", noMenu);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", press);
      element.removeEventListener("contextmenu", noMenu);
      window.removeEventListener("blur", blur);
    };
  }

  touched() { this.use("touch"); }

  private has(...codes: string[]) {
    return codes.some((c) => this.down.has(c));
  }

  read(): Input {
    const k = (a: string[], b: string[]) => (this.has(...a) ? 1 : 0) - (this.has(...b) ? 1 : 0);
    // W and Up raise the nose; A and D turn; Q and E roll.
    let pitch = k(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]);
    let turn = k(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]);
    let roll = k(["KeyE"], ["KeyQ"]);
    let fire = this.has("Space", "KeyJ", "ControlLeft") || this.mouse.fire || this.touch.fire;
    let missile = this.has("KeyF", "KeyK") || this.mouse.missile || this.touch.missile;
    let boost = this.has("ShiftLeft", "ShiftRight", "KeyL") || this.touch.boost;
    let brake = this.has("KeyX", "KeyB") || this.touch.brake;
    // The mouse steers when it's been moved, as a stick from the middle of the screen.
    if (this.device === "mouse" && this.mouse.on && !pitch && !turn) {
      turn = Math.max(-1, Math.min(1, dead(this.mouse.x * 1.6)));
      pitch = Math.max(-1, Math.min(1, -dead(this.mouse.y * 1.6)));
    }
    if (this.touch.x || this.touch.y) { turn = this.touch.x; pitch = -this.touch.y; }
    // A controller: the left stick flies, triggers shoot, shoulders roll.
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad || !pad.connected) continue;
      const ax = dead(pad.axes[0] ?? 0), ay = dead(pad.axes[1] ?? 0);
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const any = ax || ay || pad.buttons.some((x) => x.pressed);
      if (any) this.use("pad");
      if (this.device === "pad") {
        if (ax || ay) { turn = ax; pitch = -ay; }
        const rx = dead(pad.axes[2] ?? 0);
        if (rx) roll = rx;
        if (b(4)) roll = -1;
        if (b(5)) roll = 1;
        fire ||= b(7) || b(0);
        missile ||= b(6) || b(2);
        boost ||= b(1) || b(10);
        brake ||= b(3);
      }
      const start = b(9);
      if (start && !this.padWas.get(pad.index)) this.onPause();
      if (b(0) && !this.padWas.get(pad.index + 100) && this.menu) this.onConfirm();
      if (b(8) && !this.padWas.get(pad.index + 200)) this.onCamera();
      this.padWas.set(pad.index, start);
      this.padWas.set(pad.index + 100, b(0));
      this.padWas.set(pad.index + 200, b(8));
    }
    return { pitch, turn, roll, fire, missile, boost, brake };
  }

  /** Where the mouse is aiming, for drawing its little ring. */
  mouseAt() {
    return this.device === "mouse" ? { x: this.mouse.x, y: this.mouse.y } : null;
  }

  rumble(much: number, ms: number) {
    for (const pad of navigator.getGamepads?.() ?? []) {
      const act = (pad as Gamepad & { vibrationActuator?: { playEffect: (t: string, o: object) => Promise<unknown> } })?.vibrationActuator;
      void act?.playEffect("dual-rumble", { duration: ms, strongMagnitude: much, weakMagnitude: much * 0.6 }).catch(() => {});
    }
    if (this.device === "touch") navigator.vibrate?.(Math.min(80, ms / 3));
    void this.element;
  }
}
