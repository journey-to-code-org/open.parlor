// Keys and fingers turned into a pilot's controls for a tick. Each arcade game has its own idea
// of an input, so each has its own controls here; the arcade table asks for the ones that go with
// its game.
import { loadPadMap, padHas, padStick, type PadMap } from "./pad";
import { SHAPESTORM_FIELD, SHAPESTORM_NO_AIM, SHAPESTORM_SPEED, SKYFIRE_SPEED, type ArcadeGameId, type BulwarkInput, type ChipStackInput, type PinballInput, type ShapestormInput, type SkyfireInput, type TowerKind } from "@journey-to-code/games";

export interface ArcadeControls<I> {
  /** What the controls are doing now. Called once a tick: it uses up what a finger has moved since the last. */
  read(): I;
  key(key: string, down: boolean): void;
  /** A finger (or the mouse) on the field: `scale` is field units to a CSS pixel. `kind` is the pointer's type ("mouse", "touch", "pen"). */
  pointerDown(id: number, x: number, y: number, kind?: string): void;
  pointerMove(id: number, x: number, y: number, scale: number): void;
  pointerUp(id: number): void;
  /** A button on the screen for the game's special move. */
  special(): void;
  /** Let go of everything: the window lost focus, or a new game began. */
  clear(): void;
  /** The name of the special move, for its button; empty when the game has none. */
  specialLabel: string;
  /**
   * For a game that is played by giving orders (building on a grid): queue one. The table turns
   * taps on the field and on the shop into these, going by the view's `build`. For a game with a
   * market, `cmd` is the key of the item bought, or "tap" or "catch".
   */
  order?(cmd: string, col?: number, row?: number, key?: string): void;
}

/** A careful pace, with Shift held. */
const SLOW = 30;

/**
 * Shitstorm (skyfire): arrows or WASD to move (Shift to go slowly), Z, Space or J to fire, X, B or K to bomb.
 * A finger drags the ship from wherever it touches, a little further than the finger moves, and a
 * second finger is a bomb. `autofire` keeps the guns going without a key held.
 */
export function skyfireControls(options: { autofire: () => boolean }): ArcadeControls<SkyfireInput> {
  const keys = new Set<string>();
  let finger: { id: number; x: number; y: number } | null = null;
  /** How far the finger has moved that the ship hasn't yet, in field units. */
  let pull = { x: 0, y: 0 };
  let bomb = false;
  return {
    specialLabel: "Bomb",
    read() {
      const pace = keys.has("shift") ? SLOW : SKYFIRE_SPEED;
      let dx = 0;
      let dy = 0;
      if (keys.has("arrowleft") || keys.has("a")) dx -= pace;
      if (keys.has("arrowright") || keys.has("d")) dx += pace;
      if (keys.has("arrowup") || keys.has("w")) dy -= pace;
      if (keys.has("arrowdown") || keys.has("s")) dy += pace;
      if (dx && dy) {
        dx = Math.trunc(dx * 0.7071);
        dy = Math.trunc(dy * 0.7071);
      }
      if (!dx && !dy && (pull.x || pull.y)) {
        const far = Math.hypot(pull.x, pull.y);
        const step = Math.min(far, SKYFIRE_SPEED);
        dx = Math.round((pull.x / far) * step);
        dy = Math.round((pull.y / far) * step);
        pull = { x: Math.abs(pull.x - dx) < 1 ? 0 : pull.x - dx, y: Math.abs(pull.y - dy) < 1 ? 0 : pull.y - dy };
      }
      const input = { dx, dy, fire: options.autofire() || finger !== null || keys.has("z") || keys.has(" ") || keys.has("j"), bomb: bomb || keys.has("x") || keys.has("b") || keys.has("k") };
      bomb = false;
      return input;
    },
    key(key, down) {
      if (down) keys.add(key.toLowerCase());
      else keys.delete(key.toLowerCase());
    },
    pointerDown(id, x, y) {
      if (finger && finger.id !== id) bomb = true;
      else finger = { id, x, y };
    },
    pointerMove(id, x, y, scale) {
      if (!finger || finger.id !== id) return;
      pull.x += (x - finger.x) * scale * 1.25;
      pull.y += (y - finger.y) * scale * 1.25;
      // The ship is never asked to catch up more than a moment's flying.
      const far = Math.hypot(pull.x, pull.y);
      if (far > 900) pull = { x: (pull.x * 900) / far, y: (pull.y * 900) / far };
      finger.x = x;
      finger.y = y;
    },
    pointerUp(id) {
      if (finger?.id !== id) return;
      finger = null;
      pull = { x: 0, y: 0 };
    },
    special() {
      bomb = true;
    },
    clear() {
      keys.clear();
      finger = null;
      pull = { x: 0, y: 0 };
      bomb = false;
    },
  };
}

/** Where Shapestorm's thumb pads are, for the screen to draw: where each went down, and where it is now (CSS pixels on the page). */
export interface ShapestormPads {
  move: { x: number; y: number; nowX: number; nowY: number } | null;
  aim: { x: number; y: number; nowX: number; nowY: number } | null;
}

/** How far a thumb goes from where it went down for full speed, in CSS pixels. */
const PAD_FULL = 56;
/** How far before a thumb counts as moved at all. */
const PAD_DEAD = 8;
/** An angle in hundredths of a degree, 0 along +x and 9000 down the screen: only a way of saying where the guns point. */
const angleOf = (dx: number, dy: number) => (Math.round((Math.atan2(dy, dx) * 18000) / Math.PI) + 36000) % 36000;

/** Aim assist: a shape within this many degrees of where a thumb or a stick points pulls the aim onto it. */
const ASSIST_DEGREES = 12;
/** And it has to be within this far of the ship, in field units. */
const ASSIST_REACH = 3600;

/**
 * Aim assist, for a thumb or a stick (never the keys or a mouse, which can be exact): if a shape is
 * close to the line you're aiming along, the aim bends towards it, fully when it's within half the
 * window and less the further out, so it helps without taking over. The nearer of two equally
 * close shapes wins. It only changes the input the controls give; the game and the computer pilots
 * know nothing of it, so a recorded run plays back the same.
 */
export function assistAim(angle: number, ship: [number, number] | null, targets: readonly { x: number; y: number }[]): number {
  if (angle === SHAPESTORM_NO_AIM || !ship) return angle;
  let best: { off: number; score: number } | null = null;
  for (const t of targets) {
    const dx = t.x - ship[0];
    const dy = t.y - ship[1];
    const d = Math.hypot(dx, dy);
    if (d > ASSIST_REACH || d < 1) continue;
    let off = (angleOf(dx, dy) - angle) / 100;
    off = ((off + 540) % 360) - 180;
    if (Math.abs(off) > ASSIST_DEGREES) continue;
    const score = Math.abs(off) + d / 600;
    if (!best || score < best.score) best = { off, score };
  }
  if (!best) return angle;
  const pull = Math.min(1, 2 - (2 * Math.abs(best.off)) / ASSIST_DEGREES);
  return (Math.round(angle + best.off * 100 * Math.max(0, pull)) % 36000 + 36000) % 36000;
}

/** How far a controller's stick has to go before it counts. */
const STICK_DEAD = 0.25;

/** Shapestorm's controller mapping, read again when a new game begins (see `freshPadMap`). */
let stormMap: PadMap | null = null;
/** Read the controller mapping afresh: it may have been changed on the setup screen. */
export function freshPadMap() {
  stormMap = null;
}

/**
 * A controller (gamepad) as Shapestorm's controls: as the mapping says (pad.ts), by default the left
 * stick moves, the right stick aims (and so fires), and a bumper, a trigger or A is a bomb. Null when
 * there's no controller in that place, or it hasn't been touched since it was plugged in (a
 * controller lying on the sofa isn't a pilot).
 */
export function shapestormPad(index: number): ShapestormInput | null {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
  const pad = navigator.getGamepads()[index];
  if (!pad || !pad.connected) return null;
  const map = (stormMap ??= loadPadMap("shapestorm"));
  const moveStick = padStick(map, "move", 0) * 2;
  const aimStick = padStick(map, "aim", 1) * 2;
  const ax = pad.axes[moveStick] ?? 0;
  const ay = pad.axes[moveStick + 1] ?? 0;
  const rx = pad.axes[aimStick] ?? 0;
  const ry = pad.axes[aimStick + 1] ?? 0;
  const bomb = (map.bomb ?? []).some((c) => padHas(pad, c));
  const moving = Math.hypot(ax, ay) > STICK_DEAD;
  const aiming = Math.hypot(rx, ry) > STICK_DEAD;
  if (moving || aiming || bomb) touchedPads.add(index);
  if (!touchedPads.has(index)) return null;
  const far = Math.min(1, Math.hypot(ax, ay));
  return {
    dx: moving ? Math.trunc((ax / Math.hypot(ax, ay)) * far * SHAPESTORM_SPEED) : 0,
    dy: moving ? Math.trunc((ay / Math.hypot(ax, ay)) * far * SHAPESTORM_SPEED) : 0,
    aim: aiming ? angleOf(rx, ry) : SHAPESTORM_NO_AIM,
    bomb,
  };
}
/** The controllers someone has picked up. */
const touchedPads = new Set<number>();

/**
 * Shapestorm: twin sticks. WASD moves and the arrow keys aim; a mouse aims at the pointer (with the
 * button held, or always with autofire on); on a touch screen, a thumb on the left half moves and a
 * thumb on the right half aims, each from wherever it went down. Aiming is firing. Space, X or B
 * (or the Bomb button) for a bomb.
 */
export function shapestormControls(options: {
  autofire: () => boolean;
  /** The field's box on the page, to put a pointer on the field. */
  bounds: () => DOMRect | null;
  /** Where your ship is on the field, to aim from it at the mouse. */
  ship: () => [number, number] | null;
  /** The shapes on the field (yours, in Overflow), for aim assist; and whether it's on. */
  targets?: () => readonly { x: number; y: number }[];
  assist?: () => boolean;
}): ArcadeControls<ShapestormInput> & { pads(): ShapestormPads } {
  const keys = new Set<string>();
  let move: { id: number; x: number; y: number; nowX: number; nowY: number } | null = null;
  let aim: { id: number; x: number; y: number; nowX: number; nowY: number; angle: number } | null = null;
  let mouse: { x: number; y: number; held: boolean } | null = null;
  let lastAim = 27000;
  let bomb = false;
  const onLeft = (x: number) => {
    const box = options.bounds();
    return box ? x < box.left + box.width / 2 : true;
  };
  /** The mouse, on the field: where it is in field units. */
  const fieldAt = (x: number, y: number): [number, number] | null => {
    const box = options.bounds();
    if (!box || !box.width || !box.height) return null;
    return [((x - box.left) / box.width) * SHAPESTORM_FIELD.width, ((y - box.top) / box.height) * SHAPESTORM_FIELD.height];
  };
  return {
    specialLabel: "Bomb",
    pads: () => ({ move: move && { x: move.x, y: move.y, nowX: move.nowX, nowY: move.nowY }, aim: aim && { x: aim.x, y: aim.y, nowX: aim.nowX, nowY: aim.nowY } }),
    read() {
      // Moving: the keys, or the left thumb's pad (further from where it went down is faster).
      let dx = 0;
      let dy = 0;
      if (keys.has("a")) dx -= 1;
      if (keys.has("d")) dx += 1;
      if (keys.has("w")) dy -= 1;
      if (keys.has("s")) dy += 1;
      if (dx || dy) {
        const len = Math.hypot(dx, dy);
        dx = Math.trunc((dx / len) * SHAPESTORM_SPEED);
        dy = Math.trunc((dy / len) * SHAPESTORM_SPEED);
      } else if (move) {
        const ox = move.nowX - move.x;
        const oy = move.nowY - move.y;
        const far = Math.hypot(ox, oy);
        if (far > PAD_DEAD) {
          const pace = Math.min(1, (far - PAD_DEAD) / (PAD_FULL - PAD_DEAD)) * SHAPESTORM_SPEED;
          dx = Math.trunc((ox / far) * pace);
          dy = Math.trunc((oy / far) * pace);
        }
      }
      // Aiming: the arrow keys, the right thumb's pad, or the mouse.
      let angle = SHAPESTORM_NO_AIM;
      let ax = 0;
      let ay = 0;
      if (keys.has("arrowleft")) ax -= 1;
      if (keys.has("arrowright")) ax += 1;
      if (keys.has("arrowup")) ay -= 1;
      if (keys.has("arrowdown")) ay += 1;
      if (ax || ay) angle = angleOf(ax, ay);
      else if (aim) angle = options.assist?.() !== false ? assistAim(aim.angle, options.ship(), options.targets?.() ?? []) : aim.angle;
      else if (mouse && (mouse.held || options.autofire())) {
        const ship = options.ship();
        const at = fieldAt(mouse.x, mouse.y);
        if (ship && at && Math.hypot(at[0] - ship[0], at[1] - ship[1]) > 60) angle = angleOf(at[0] - ship[0], at[1] - ship[1]);
        else angle = lastAim;
      }
      // The first controller is yours too, when the keys and the screen are left alone.
      const pad = shapestormPad(0);
      if (pad) {
        if (!dx && !dy) {
          dx = pad.dx;
          dy = pad.dy;
        }
        if (angle === SHAPESTORM_NO_AIM) angle = options.assist?.() !== false ? assistAim(pad.aim, options.ship(), options.targets?.() ?? []) : pad.aim;
      }
      if (angle !== SHAPESTORM_NO_AIM) lastAim = angle;
      const input = { dx, dy, aim: angle, bomb: bomb || !!pad?.bomb || keys.has(" ") || keys.has("x") || keys.has("b") };
      bomb = false;
      return input;
    },
    key(key, down) {
      if (down) keys.add(key.toLowerCase());
      else keys.delete(key.toLowerCase());
    },
    pointerDown(id, x, y, kind) {
      if (kind === "mouse") {
        mouse = { x, y, held: true };
        return;
      }
      if (onLeft(x)) {
        if (!move) move = { id, x, y, nowX: x, nowY: y };
      } else if (!aim) aim = { id, x, y, nowX: x, nowY: y, angle: lastAim };
    },
    pointerMove(id, x, y) {
      if (move?.id === id) {
        move.nowX = x;
        move.nowY = y;
      } else if (aim?.id === id) {
        aim.nowX = x;
        aim.nowY = y;
        const ox = x - aim.x;
        const oy = y - aim.y;
        if (Math.hypot(ox, oy) > PAD_DEAD) aim.angle = angleOf(ox, oy);
      } else if (!move && !aim) mouse = { x, y, held: mouse?.held ?? false };
    },
    pointerUp(id) {
      if (move?.id === id) move = null;
      else if (aim?.id === id) aim = null;
      else if (mouse) mouse.held = false;
    },
    special() {
      bomb = true;
    },
    clear() {
      keys.clear();
      move = null;
      aim = null;
      mouse = null;
      bomb = false;
    },
  };
}

/**
 * Tower of Ryan (bulwark): nothing is steered. Orders wait in a line and go out one a tick, each with the next
 * number, which is how the game knows an order from the same order still being held.
 */
export function bulwarkControls(): ArcadeControls<BulwarkInput> {
  const waiting: Omit<BulwarkInput, "n">[] = [];
  let last: BulwarkInput = { n: 0, cmd: "none", col: 0, row: 0, kind: "dart" };
  return {
    specialLabel: "",
    read() {
      const next = waiting.shift();
      if (next) last = { ...next, n: last.n + 1 };
      return last;
    },
    order(cmd, col = 0, row = 0, key = "dart") {
      // A power (games 0.1.52) says which in `power`; everything else, what to build in `kind`.
      if (waiting.length < 8) waiting.push(cmd === "power" ? ({ cmd: cmd as BulwarkInput["cmd"], col, row, kind: "dart", power: key } as Omit<BulwarkInput, "n">) : { cmd: cmd as BulwarkInput["cmd"], col, row, kind: key as TowerKind });
    },
    key() {},
    pointerDown() {},
    pointerMove() {},
    pointerUp() {},
    special() {},
    clear() {
      waiting.length = 0;
    },
  };
}

/**
 * Chip Stack: taps and purchases wait in a line and go out one a tick, each with the next number.
 * Holding Space taps as fast as counts; 1 to 9 and 0 buy the earners in order; G catches the gold.
 */
export function chipStackControls(): ArcadeControls<ChipStackInput> {
  const waiting: Omit<ChipStackInput, "n">[] = [];
  let last: ChipStackInput = { n: 0, cmd: "none", item: 0 };
  let holding = false;
  let since = 0;
  const order = (cmd: string) => {
    if (waiting.length >= 12) return;
    const [what, which] = cmd.split(":");
    const item = Number(which) || 0;
    if (what === "tap" || what === "catch" || what === "power" || what === "cashout" || what === "buy" || what === "boost") waiting.push({ cmd: what, item });
  };
  return {
    specialLabel: "",
    read() {
      // A held key taps every fourth tick: as fast as the game counts.
      if (holding && ++since >= 4 && !waiting.some((w) => w.cmd === "tap")) {
        since = 0;
        order("tap");
      }
      const next = waiting.shift();
      if (next) last = { ...next, n: last.n + 1 };
      return last;
    },
    order,
    key(key, down) {
      if (key === " ") {
        if (down && !holding) order("tap");
        holding = down;
        return;
      }
      if (!down) return;
      if (key === "g") order("catch");
      else if (key >= "0" && key <= "9") order(`buy:${key === "0" ? 9 : Number(key) - 1}`);
    },
    pointerDown() {},
    pointerMove() {},
    pointerUp() {},
    special() {},
    clear() {
      waiting.length = 0;
      holding = false;
    },
  };
}

/**
 * Iceberg Ahead! (pinball): Z or the left arrow (or the left Shift) is the left flipper, / or the right arrow
 * (or the right Shift) the right; Space or the down arrow, held, pulls the plunger back; X and .
 * nudge left and right. On a touch screen a finger on the left half is the left flipper and one on
 * the right half the right (both at once to launch, or any finger while a ball's on the plunger),
 * and a quick flick upward nudges that way. A controller holds down these keys, as its mapping says
 * (pad.ts): by default the shoulder buttons or triggers flip, A launches, the left stick pushed hard
 * left or right nudges.
 */
export function pinballControls(options: { bounds: () => DOMRect | null; ready: () => boolean }): ArcadeControls<PinballInput> {
  const keys = new Set<string>();
  const fingers = new Map<number, { half: "left" | "right"; y: number; flicked: boolean }>();
  let nudge = 0;
  let nudgeTicks = 0;
  const halfOf = (x: number): "left" | "right" => {
    const box = options.bounds();
    return box && x < box.left + box.width / 2 ? "left" : "right";
  };
  return {
    specialLabel: "Nudge",
    read() {
      const touch = [...fingers.values()];
      // While a ball waits on the plunger, a finger anywhere is the plunger, not a flipper.
      const waiting = options.ready();
      const touchLeft = !waiting && touch.some((f) => f.half === "left");
      const touchRight = !waiting && touch.some((f) => f.half === "right");
      const left = keys.has("z") || keys.has("arrowleft") || keys.has("shiftleft") || touchLeft;
      const right = keys.has("/") || keys.has("arrowright") || keys.has("shiftright") || touchRight;
      // Held pulls the plunger back; let go to launch.
      const launch = keys.has(" ") || keys.has("arrowdown") || keys.has("enter") || (waiting && touch.length > 0);
      // A nudge is a moment: held for a few ticks, then let go, so the next one counts.
      let out = 0;
      if (nudge !== 0) {
        out = nudge;
        if (++nudgeTicks > 4) {
          nudge = 0;
          nudgeTicks = -8;
        }
      } else if (nudgeTicks < 0) nudgeTicks++;
      else nudgeTicks = 0;
      return { left, right, launch, nudge: out };
    },
    key(key, down) {
      if (down) {
        keys.add(key);
        if ((key === "x" || key === ".") && nudge === 0 && nudgeTicks === 0) nudge = key === "x" ? -1 : 1;
      } else keys.delete(key);
    },
    pointerDown(id, x, y) {
      fingers.set(id, { half: halfOf(x), y, flicked: false });
    },
    pointerMove(id, _x, y) {
      const f = fingers.get(id);
      // A quick flick upward: a nudge, that way.
      if (f && !f.flicked && f.y - y > 60 && nudge === 0 && nudgeTicks === 0) {
        f.flicked = true;
        nudge = f.half === "left" ? -1 : 1;
      }
    },
    pointerUp(id) {
      fingers.delete(id);
    },
    special() {
      if (nudge === 0 && nudgeTicks === 0) nudge = 1;
    },
    clear() {
      keys.clear();
      fingers.clear();
      nudge = 0;
      nudgeTicks = 0;
    },
  };
}

export function controlsFor(game: ArcadeGameId, options: { autofire: () => boolean; bounds?: () => DOMRect | null; ship?: () => [number, number] | null; targets?: () => readonly { x: number; y: number }[]; assist?: () => boolean; ready?: () => boolean }): ArcadeControls<unknown> {
  switch (game) {
    case "skyfire":
      return skyfireControls(options);
    case "shapestorm":
      return shapestormControls({ autofire: options.autofire, bounds: options.bounds ?? (() => null), ship: options.ship ?? (() => null), targets: options.targets, assist: options.assist });
    case "bulwark":
      return bulwarkControls();
    case "chipstack":
      return chipStackControls();
    case "pinball":
      return pinballControls({ bounds: options.bounds ?? (() => null), ready: options.ready ?? (() => false) });
    case "airhockey":
      // It has a table of its own (AirHockeyTable.tsx), where a finger is the mallet.
      throw new Error("Air Hockey is played at its own table");
    case "counter":
      // It has a screen of its own (counter/Counter.vue), made of forms.
      throw new Error("Delbie's Counter is played on its own screen");
    case "zubraquest":
      // It has a screen of its own (quest/QuestTable.tsx), with a pad and two buttons.
      throw new Error("Zubra Quest is played on its own screen");
    case "siegestorm":
      // It has a table of its own (siege/SiegeTable.tsx): sticks and orders at once.
      throw new Error("Siege Storm is played at its own table");
    case "mountainroad":
    case "pinkslips":
      // It is a game of its own, compiled to WebAssembly (drive/Shootout.tsx), with its own controls.
      throw new Error("Pink Slips is driven from its own screen");
  }
}
