// Shapestorm's aim assist: a thumb's or a stick's aim bends onto a shape close to its line, and
// leaves it alone otherwise.
import { describe, expect, it } from "vitest";
import { SHAPESTORM_NO_AIM } from "@journey-to-code/games";
import { assistAim } from "../src/arcade/controls";

const ship: [number, number] = [3000, 3000];
/** A shape `degrees` round from straight ahead (0, along +x), `far` away. */
const at = (degrees: number, far = 1500) => ({ x: ship[0] + Math.cos((degrees * Math.PI) / 180) * far, y: ship[1] + Math.sin((degrees * Math.PI) / 180) * far });

describe("Shapestorm's aim assist", () => {
  it("bends the aim right onto a shape close to the line", () => {
    expect(assistAim(0, ship, [at(4)])).toBe(400);
    expect(assistAim(0, ship, [at(-5)])).toBe(35500);
  });
  it("bends it less for a shape further out, and not at all past the window", () => {
    const halfway = assistAim(0, ship, [at(9)]);
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(900);
    expect(assistAim(0, ship, [at(15)])).toBe(0);
  });
  it("leaves alone a shape too far off, no aim, and no ship", () => {
    expect(assistAim(0, ship, [at(3, 5000)])).toBe(0);
    expect(assistAim(SHAPESTORM_NO_AIM, ship, [at(2)])).toBe(SHAPESTORM_NO_AIM);
    expect(assistAim(1000, null, [at(10)])).toBe(1000);
  });
  it("goes for the nearer of two shapes the same way off, and works across north", () => {
    expect(assistAim(0, ship, [at(5, 3000), at(-5, 800)])).toBe(35500);
    expect(assistAim(35900, ship, [at(3)])).toBe(300);
  });
});
