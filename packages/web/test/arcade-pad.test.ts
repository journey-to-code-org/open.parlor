// A controller at the arcade: its buttons mapped to each game's moves, changed and kept, and held
// down as the keys the games answer to.
import { beforeEach, describe, expect, it } from "vitest";
import { bindPad, claimPad, loadPadMap, padClaimed, PAD_ACTIONS, padControlName, padHas, padKeys, padMapIsUsual, padPoller, pressedSince, savePadMap } from "../src/arcade/pad";

/** A standard controller, at rest, with what's given pressed or pushed. */
function pad(pressed: number[] = [], axes: number[] = [0, 0, 0, 0], index = 0): Gamepad {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), touched: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 }));
  return { id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)", index, connected: true, buttons, axes, mapping: "standard", timestamp: 0 } as unknown as Gamepad;
}

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };
});

describe("a controller at the arcade", () => {
  it("starts with the usual buttons, and holds down the keys the game answers to", () => {
    const map = loadPadMap("pinball");
    expect(padMapIsUsual("pinball", map)).toBe(true);
    expect([...padKeys("pinball", map, pad([4]))]).toEqual(["z"]);
    expect([...padKeys("pinball", map, pad([7, 0]))].sort()).toEqual([" ", "/"]);
    expect([...padKeys("pinball", map, pad([], [-0.9, 0, 0, 0]))]).toEqual(["x"]);
    expect([...padKeys("skyfire", loadPadMap("skyfire"), pad([12, 0]))].sort()).toEqual(["arrowup", "z"]);
  });

  it("changes a move's button, takes it from the move that had it, and keeps it", () => {
    let map = loadPadMap("pinball");
    map = bindPad("pinball", map, "left", "b2");
    expect(map.left).toEqual(["b2"]);
    map = bindPad("pinball", map, "launch", "b2");
    expect(map.launch).toEqual(["b2"]);
    expect(map.left).toEqual([]);
    savePadMap("pinball", map);
    expect(loadPadMap("pinball")).toEqual(map);
    expect(padMapIsUsual("pinball", map)).toBe(false);
    savePadMap("pinball", null);
    expect(padMapIsUsual("pinball", loadPadMap("pinball"))).toBe(true);
  });

  it("swaps Shapestorm's sticks when one is given the other's", () => {
    const map = bindPad("shapestorm", loadPadMap("shapestorm"), "move", "s1");
    expect(map.move).toEqual(["s1"]);
    expect(map.aim).toEqual(["s0"]);
  });

  it("ignores a saved mapping it can't read", () => {
    store.set("cardroom:arcade:pad:pinball", JSON.stringify({ left: ["b99x", 4, "b3"], aim: ["s0"] }));
    expect(loadPadMap("pinball").left).toEqual(["b3"]);
    store.set("cardroom:arcade:pad:shapestorm", JSON.stringify({ move: ["b3"] }));
    expect(loadPadMap("shapestorm").move).toEqual([]);
    store.set("cardroom:arcade:pad:skyfire", "{not json");
    expect(padMapIsUsual("skyfire", loadPadMap("skyfire"))).toBe(true);
  });

  it("hears the button pressed, not one that rests pressed", () => {
    // Some triggers rest pushed all the way: only a change counts.
    const rest = pad([], [0, 0, 0, 0, 1]);
    expect(pressedSince(rest, pad([], [0, 0, 0, 0, 1]), false)).toBeNull();
    expect(pressedSince(rest, pad([3], [0, 0, 0, 0, 1]), false)).toBe("b3");
    expect(pressedSince(rest, pad([], [0, 0, 0, 0, -1]), false)).toBe("a4-");
    expect(pressedSince(rest, pad([], [0, 0, 0.9, 0, 1]), true)).toBe("s1");
    expect(padHas(pad([], [0, 0.7]), "a1+")).toBe(true);
  });

  it("presses and lets go of keys as the controller does, and uses the controller that was picked up", () => {
    const sent: string[] = [];
    let pads = [pad([], [0, 0, 0, 0], 0), pad([], [0, 0, 0, 0], 1)];
    const p = padPoller("pinball", (key, down) => sent.push(`${down ? "+" : "-"}${key}`), () => pads);
    p.poll();
    expect(sent).toEqual([]);
    pads = [pad([], [0, 0, 0, 0], 0), pad([5], [0, 0, 0, 0], 1)];
    p.poll();
    p.poll();
    // The first controller, still on the sofa, isn't listened to now the second one plays.
    pads = [pad([4], [0, 0, 0, 0], 0), pad([5, 9], [0, 0, 0, 0], 1)];
    p.poll();
    pads = [pad([], [0, 0, 0, 0], 0), pad([], [0, 0, 0, 0], 1)];
    p.poll();
    expect(sent).toEqual(["+/", "+pause", "-/", "-pause"]);
  });

  it("repeats a held move that repeats (a cursor), and not one that doesn't", () => {
    const sent: string[] = [];
    let clock = 0;
    let pads = [pad([12, 0])];
    const p = padPoller("bulwark", (key, down, repeat) => sent.push(`${down ? (repeat ? "*" : "+") : "-"}${key}`), () => pads, () => clock);
    for (clock = 0; clock <= 600; clock += 50) p.poll();
    pads = [pad()];
    p.poll();
    // Up: once, then again at 350 ms (320 after) and 500 (130 after that); A (place) only once.
    expect(sent).toEqual(["+padup", "+padplace", "*padup", "*padup", "-padup", "-padplace"]);
  });

  it("gives every game played on the arcade's screens its moves", () => {
    for (const game of ["skyfire", "shapestorm", "pinball", "chipstack", "bulwark", "airhockey", "zubraquest", "pinkslips", "counter", "everywhere"] as const) expect(PAD_ACTIONS[game]?.length).toBeGreaterThan(1);
  });

  it("works every other screen too: bumpers go on and back, the d-pad is the arrows, A presses, B goes back", () => {
    const map = loadPadMap("everywhere");
    expect([...padKeys("everywhere", map, pad([5]))]).toEqual(["padnext"]);
    expect([...padKeys("everywhere", map, pad([0, 14]))].sort()).toEqual(["arrowleft", "enter"]);
    expect([...padKeys("everywhere", map, pad([], [0, 0.9, 0, 0]))]).toEqual(["arrowdown"]);
    expect([...padKeys("everywhere", map, pad([1]))]).toEqual(["escape"]);
  });

  it("stands aside while a screen that reads the controller itself has claimed it", () => {
    expect(padClaimed()).toBe(false);
    const a = claimPad();
    const b = claimPad();
    a();
    a();
    expect(padClaimed()).toBe(true);
    b();
    expect(padClaimed()).toBe(false);
  });

  it("names every usual button", () => {
    for (const actions of Object.values(PAD_ACTIONS)) for (const a of actions!) for (const c of a.defaults) expect(padControlName(c)).not.toMatch(/Button|Axis/);
    expect(padControlName("b6")).toBe("LT");
    expect(padControlName("a1-")).toBe("Left stick up");
  });
});
