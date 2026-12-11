// Wizard Pinball's controls: keys, the two halves of a touch screen, and the plunger.
import { describe, expect, it } from "vitest";
import { pinballControls } from "../src/arcade/controls";

const box = { left: 0, top: 0, width: 400, height: 700, right: 400, bottom: 700, x: 0, y: 0, toJSON() {} } as DOMRect;

describe("Wizard Pinball's controls", () => {
  it("flips with the keys, the two Shift keys apart", () => {
    const c = pinballControls({ bounds: () => box, ready: () => false });
    c.key("z", true);
    expect(c.read()).toMatchObject({ left: true, right: false });
    c.key("z", false);
    c.key("shiftright", true);
    expect(c.read()).toMatchObject({ left: false, right: true });
  });

  it("flips with a finger on each half, and pulls the plunger with any finger while a ball waits", () => {
    let waiting = false;
    const c = pinballControls({ bounds: () => box, ready: () => waiting });
    c.pointerDown(1, 50, 600);
    expect(c.read()).toMatchObject({ left: true, right: false, launch: false });
    c.pointerDown(2, 350, 600);
    expect(c.read()).toMatchObject({ left: true, right: true });
    waiting = true;
    expect(c.read()).toMatchObject({ left: false, right: false, launch: true });
    c.pointerUp(1);
    c.pointerUp(2);
    expect(c.read().launch).toBe(false);
  });

  it("nudges for a moment on X or a flick up, then can nudge again", () => {
    const c = pinballControls({ bounds: () => box, ready: () => false });
    c.key("x", true);
    expect(c.read().nudge).toBe(-1);
    for (let i = 0; i < 20; i++) c.read();
    expect(c.read().nudge).toBe(0);
    c.pointerDown(3, 350, 600);
    c.pointerMove(3, 350, 500, 1);
    expect(c.read().nudge).toBe(1);
  });
});
