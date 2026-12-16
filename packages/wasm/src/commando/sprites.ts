// Which picture of the atlas (games/commando/art/out, made by art/cut.py) to draw for each thing the
// game hands over. The sheets don't have a picture for everything the game does yet (see "missing
// frames" in claude/run-and-gun-go.md): where one is missing, the nearest one stands in, and the
// comment says so.
import { AIM, FLAG, PLACE, POSE, THING } from "./sim.ts";

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where it stands: its anchor, from its top left. */
  ax: number;
  ay: number;
}

export interface Atlas {
  /** How many of the atlas's pixels make one of the game's. */
  scale: number;
  frames: Record<string, AtlasFrame>;
  anims: Record<string, string[]>;
}

const up = (aim: number) => aim === AIM.NE || aim === AIM.NW || aim === AIM.N;

/** A frame of an animation, `rate` tics each, round and round. */
function cycle(atlas: Atlas, anim: string, tics: number, rate: number): string {
  const frames = atlas.anims[anim] ?? [];
  return frames[Math.floor(tics / rate) % Math.max(1, frames.length)] ?? "";
}

/** The picture for a player. `who` is the seat: 0 is Zu, 1 is Bra. */
export function playerFrame(atlas: Atlas, who: number, pose: number, flags: number, aim: number, tics: number): string {
  const firing = (flags & FLAG.FIRING) !== 0;
  if (who === 0) {
    switch (pose) {
      case POSE.RUN:
        if (up(aim)) return "zu.shoot.3";
        if (firing) return Math.floor(tics / 6) % 2 ? "zu.shoot.2" : "zu.shoot.1";
        return cycle(atlas, "zu.run", tics, 5);
      case POSE.AIR:
        // Aiming up in the air, the gun points up: the shot leaves from there (sim/shots.go).
        if (up(aim)) return "zu.shoot.3";
        if (firing) return "zu.shoot.6";
        // Somersaulting: the two tucked frames of the jump.
        return Math.floor(tics / 5) % 2 ? "zu.air.3" : "zu.air.2";
      case POSE.PRONE:
        // There is no frame lying down: the crouched shot stands in.
        return "zu.shoot.5";
      case POSE.DEAD:
        // Nor of dying: the crouch, drawn faded.
        return "zu.air.5";
      default:
        if (up(aim)) return "zu.shoot.3";
        return firing ? "zu.shoot.0" : cycle(atlas, "zu.idle", tics, 12);
    }
  }
  switch (pose) {
    case POSE.RUN:
      if (up(aim)) return "bra.shoot.3";
      if (firing) return Math.floor(tics / 6) % 2 ? "bra.shoot.5" : "bra.shoot.2";
      return cycle(atlas, "bra.run", tics, 6);
    case POSE.AIR:
      if (up(aim)) return "bra.shoot.3";
      return firing ? "bra.shoot.2" : "bra.air.2";
    case POSE.PRONE:
      return "bra.shoot.4";
    case POSE.DEAD:
      return "bra.air.4";
    default:
      if (up(aim)) return "bra.shoot.3";
      return firing ? (Math.floor(tics / 4) % 2 ? "bra.shoot.1" : "bra.shoot.0") : cycle(atlas, "bra.idle", tics, 14);
  }
}

export interface Pick {
  name: string;
  /** The picture faces left as drawn (the players, the grunt and every later enemy face right). */
  left?: boolean;
  /** Pixels to lift it by: things that hover bob. */
  lift?: number;
}

/** How one enemy of a place looks: a row of a sheet, and which of its frames are for what. */
interface Skin {
  sheet: string;
  /** Moving. The first is also standing still. */
  walk: number[];
  /** Attacking: drawn back, then let go. */
  fire: number[];
  /** Hit and falling, played once where it stood. */
  die: number[];
  /** Runs at you (a tyre, a saw on wheels, a ram): its moving frames are for when it has seen you. */
  charger?: boolean;
}
const skin = (sheet: string, walk: number[], fire: number[], die: number[], charger = false): Skin => ({ sheet, walk, fire, die, charger });
/** Someone on foot: three frames walking, two attacking, four of being hit and falling. */
const onFoot = (sheet: string) => skin(sheet, [0, 1, 2], [3, 4], [5, 6, 7, 8]);

/** The later places' own enemies, by place and kind. Where a kind has several, an enemy keeps one. */
/** The giant rat has only frames of running: it goes up in a puff. */
const RAT = [skin("rat", [0, 1, 2, 3, 4], [0], [], true)];
/** The shield mech: walks with its shield, swings its gun arm. */
const MECH = [skin("mech", [0, 1, 2], [5, 6], [7, 8, 9, 10])];

const SKINS: Partial<Record<number, Partial<Record<number, Skin[]>>>> = {
  [PLACE.LAB]: { [THING.HOUND]: RAT },
  [PLACE.WAREHOUSE]: { [THING.HOUND]: RAT },
  [PLACE.VALLEY]: { [THING.HOUND]: RAT, [THING.BRUTE]: MECH },
  [PLACE.DAM]: { [THING.BRUTE]: MECH },
  [PLACE.TIME]: {
    [THING.GRUNT]: [skin("time.robot", [0, 1, 2, 3], [4, 5], [6, 7, 8, 9]), onFoot("city.trooper")],
    [THING.BRUTE]: [onFoot("time.knight"), onFoot("time.roman"), onFoot("time.reaper")],
  },
  [PLACE.GARAGE]: {
    [THING.GRUNT]: [skin("garage.robot", [0, 1, 2, 3], [4, 5], [6, 7])],
    [THING.HOUND]: [skin("garage.tire", [0, 1, 2, 3], [4, 5], [6, 7, 8, 9], true)],
    [THING.BRUTE]: [onFoot("garage.mechanic")],
    [THING.TORCHER]: [skin("garage.welder", [0, 1, 2], [3, 3], [5, 6, 7, 8])],
  },
  [PLACE.TIMBER]: {
    [THING.HOUND]: [skin("timber.logger", [0, 1, 2, 3], [4, 5], [6, 7, 8, 9], true)],
    [THING.BRUTE]: [onFoot("timber.miner"), onFoot("timber.axe")],
    [THING.THROWER]: [onFoot("timber.dynamite")],
  },
  [PLACE.CASTLE]: {
    [THING.GRUNT]: [onFoot("castle.crossbow")],
    [THING.BRUTE]: [skin("castle.halberd", [0, 1, 2], [3, 4], [5, 6, 8, 9]), onFoot("castle.knight"), onFoot("castle.hammer")],
    [THING.THROWER]: [onFoot("castle.fire")],
  },
  [PLACE.SIEGE]: {
    [THING.GRUNT]: [onFoot("siege.archer")],
    [THING.HOUND]: [skin("siege.ram", [0, 2], [3], [4, 5, 6], true)],
    [THING.BRUTE]: [onFoot("siege.spear"), onFoot("siege.mace")],
    [THING.THROWER]: [onFoot("siege.firepot")],
  },
};

/** The places whose boss is not the walker: a loader in the garage, a boiler on legs in the timber town. */
const BOSSES: Partial<Record<number, Skin>> = {
  [PLACE.GARAGE]: skin("garage.loader", [0, 1, 2], [3, 4], [5, 5, 6, 7, 8]),
  [PLACE.TIMBER]: skin("timber.boiler", [0, 1, 2, 3], [4, 4], [5, 5, 6, 7, 8]),
  [PLACE.TIME]: skin("city.mech", [0, 1, 2], [3, 4], [5, 5, 6, 7, 8]),
};

const skinOf = (place: number, kind: number, look: number): Skin | undefined => {
  if (kind === THING.BOSS) return BOSSES[place];
  const all = SKINS[place]?.[kind];
  return all?.[look % all.length];
};

const at = (frames: number[], tics: number, rate: number) => frames[Math.floor(tics / rate) % frames.length]!;

/** Up and down, a pixel at a time, `reach` either way. */
const bob = (tics: number, rate: number, reach: number) => Math.abs((Math.floor(tics / rate) % (reach * 4)) - reach * 2) - reach;

/** The picture for a thing: an enemy, a capsule, a pickup or the boss. `aux` is what a capsule holds, or which look an enemy has. */
export function thingFrame(place: number, kind: number, flags: number, aux: number, tics: number): Pick {
  const firing = (flags & FLAG.FIRING) !== 0;
  const own = skinOf(place, kind, aux);
  if (own) {
    let frame = own.walk[0]!;
    if (own.charger) frame = firing ? at(own.walk, tics, 4) : frame;
    else if (flags & FLAG.STRUCK) frame = own.fire[own.fire.length - 1]!;
    else if (firing) frame = kind === THING.BRUTE ? own.fire[0]! : at(own.fire, tics, kind === THING.BOSS ? 10 : 7);
    else if (flags & FLAG.MOVING || kind === THING.BOSS) frame = at(own.walk, tics, kind === THING.BOSS ? 16 : 7);
    return { name: `${own.sheet}.${frame}` };
  }
  switch (kind) {
    case THING.GRUNT:
    case THING.BRUTE:
    case THING.THROWER:
    case THING.TORCHER:
      // Three frames standing, three walking, two firing. (The grunt stands in where a place has
      // nobody of its own for a kind.)
      if (firing) return { name: `grunt.${6 + (Math.floor(tics / 5) % 2)}` };
      if (flags & FLAG.MOVING) return { name: `grunt.${3 + (Math.floor(tics / 8) % 3)}` };
      return { name: `grunt.${Math.floor(tics / 20) % 3}` };
    case THING.HOUND:
      // Still until it has seen you, then four frames of running.
      return { name: `hound.${firing ? Math.floor(tics / 4) % 4 : 0}`, left: true };
    case THING.DRONE:
      return { name: `drone.${firing ? 4 + (Math.floor(tics / 5) % 2) : Math.floor(tics / 3) % 4}`, left: true, lift: bob(tics, 6, 2) };
    case THING.TURRET:
      return { name: "turret", left: true };
    case THING.CAPSULE:
      return { name: `capsule.${aux}`, lift: bob(tics, 8, 2) + 4 };
    case THING.PICKUP:
      return { name: `pickup.${aux}`, lift: 8 + bob(tics, 6, 1) };
    case THING.BOSS:
      // Standing and striding as it paces; the firing frame while it winds up and attacks.
      return { name: `boss.${firing ? 2 : Math.floor(tics / 24) % 2}`, left: true };
  }
  return { name: "" };
}

/** What is left of a thing when it is destroyed: frames to play where it was, and how fast. */
export function wreck(place: number, kind: number, look = 0): { frames: string[]; rate: number; feet: boolean; left?: boolean } {
  const own = skinOf(place, kind, look);
  if (own?.die.length) return { frames: own.die.map((frame) => `${own.sheet}.${frame}`), rate: kind === THING.BOSS ? 22 : 8, feet: true };
  switch (kind) {
    case THING.GRUNT:
    case THING.BRUTE:
    case THING.THROWER:
    case THING.TORCHER:
      return { frames: ["grunt.9", "grunt.10", "grunt.11"], rate: 7, feet: true };
    case THING.HOUND:
      return { frames: ["hound.6", "hound.7", "hound.8", "hound.8"], rate: 7, feet: true, left: true };
    case THING.DRONE:
      return { frames: ["drone.6", "drone.7", "drone.8"], rate: 6, feet: false, left: true };
    case THING.BOSS:
      return { frames: ["boss.die.0", "boss.die.0", "boss.die.1", "boss.die.1", "boss.die.2", "boss.die.2", "boss.die.3", "boss.die.3", "boss.die.3"], rate: 18, feet: true, left: true };
    case THING.CAPSULE:
      return { frames: ["spark.1", "spark.0"], rate: 4, feet: false };
  }
  return { frames: BOOM, rate: 5, feet: false };
}

export const BOOM = ["boom.0", "boom.1", "boom.2", "boom.3"];
export const BIG_BOOM = ["bigboom.0", "bigboom.1", "bigboom.2", "bigboom.3"];

/** How each place is drawn: its ground (a block, a cap, and so many decks), and the things that stand about it. */
export interface Look {
  tiles: string;
  decks: number;
  props: string;
  propCount: number;
  /** Which of its props are alight, and flicker. */
  fires: number[];
  /** A colour washed over the ground, where a place wears another's. */
  wash: string;
}
const look = (tiles: string, decks: number, props: string, propCount: number, fires: number[] = [], wash = ""): Look => ({ tiles, decks, props, propCount, fires, wash });
const own = (place: string, fires: number[] = []) => look(`${place}.tile`, 1, `${place}.prop`, 10, fires);
/** By place. The flooded warehouse, the valley and the dam wear the refinery's ground for now. */
export const LOOKS: Look[] = [
  look("tile", 2, "prop", 8),
  own("lab"),
  look("tile", 2, "warehouse.prop", 8, [], "rgba(20, 50, 70, .3)"),
  own("garage"),
  look("tile", 2, "prop", 8, [], "rgba(70, 80, 50, .22)"),
  look("tile", 2, "prop", 8, [], "rgba(40, 40, 50, .25)"),
  own("timber", [9]),
  own("castle", [7]),
  own("siege", [0, 1, 7]),
  own("time"),
];

/** Every name these functions can give, for a test that the atlas has them all. */
export function namesUsed(atlas: Atlas): string[] {
  const names = new Set<string>([...BOOM, ...BIG_BOOM, "turret", "tower", "flash.0", "flash.1", "spark.0", "spark.1", "spark.2", "face.0", "face.1", "heart.0", "heart.1"]);
  for (const who of [0, 1])
    for (const pose of Object.values(POSE))
      for (const flags of [0, FLAG.FIRING])
        for (const aim of Object.values(AIM)) for (let tics = 0; tics < 120; tics++) names.add(playerFrame(atlas, who, pose, flags, aim, tics));
  for (let place = 0; place < PLACE.COUNT; place++) {
    for (const kind of Object.values(THING)) {
      for (const aux of kind === THING.CAPSULE || kind === THING.PICKUP ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5]) {
        for (const flags of [0, FLAG.FIRING, FLAG.MOVING, FLAG.FIRING | FLAG.STRUCK]) for (let tics = 0; tics < 120; tics++) names.add(thingFrame(place, kind, flags, aux, tics).name);
        for (const name of wreck(place, kind, aux).frames) names.add(name);
      }
    }
    const drawn = LOOKS[place]!;
    names.add(`${drawn.tiles}.fill`).add(`${drawn.tiles}.cap`);
    for (let i = 0; i < drawn.decks; i++) names.add(`${drawn.tiles}.deck.${i}`);
    for (let i = 0; i < drawn.propCount; i++) names.add(`${drawn.props}.${i}`);
  }
  for (let i = 0; i < 5; i++) names.add(`shot.${i}`);
  for (let i = 0; i < 3; i++) names.add(`foeshot.${i}`);
  return [...names];
}
