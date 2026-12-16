// Which picture of the atlas (games/commando/art/out, made by art/cut.py) to draw for each thing the
// game hands over. The sheets don't have a picture for everything the game does yet (see "missing
// frames" in claude/run-and-gun-go.md): where one is missing, the nearest one stands in, and the
// comment says so.
import { AIM, FLAG, POSE, THING } from "./sim.ts";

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
  /** The picture faces left as drawn (the players and the grunt face right). */
  left?: boolean;
  /** Pixels to lift it by: things that hover bob. */
  lift?: number;
}

/** Up and down, a pixel at a time, `reach` either way. */
const bob = (tics: number, rate: number, reach: number) => Math.abs((Math.floor(tics / rate) % (reach * 4)) - reach * 2) - reach;

/** The picture for a thing: an enemy, a capsule, a pickup or the boss. `aux` is what a capsule holds. */
export function thingFrame(kind: number, flags: number, aux: number, tics: number): Pick {
  const firing = (flags & FLAG.FIRING) !== 0;
  switch (kind) {
    case THING.GRUNT:
      // Three frames standing, three walking, two firing.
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
export function wreck(kind: number): { frames: string[]; rate: number; feet: boolean; left?: boolean } {
  switch (kind) {
    case THING.GRUNT:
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

/** Every name these functions can give, for a test that the atlas has them all. */
export function namesUsed(atlas: Atlas): string[] {
  const names = new Set<string>([...BOOM, ...BIG_BOOM, "turret", "tower", "tile.fill", "tile.cap", "tile.deck.0", "tile.deck.1", "flash.0", "flash.1", "spark.0", "spark.1", "spark.2", "face.0", "face.1", "heart.0", "heart.1"]);
  for (const who of [0, 1])
    for (const pose of Object.values(POSE))
      for (const flags of [0, FLAG.FIRING])
        for (const aim of Object.values(AIM)) for (let tics = 0; tics < 120; tics++) names.add(playerFrame(atlas, who, pose, flags, aim, tics));
  for (const kind of Object.values(THING)) {
    for (const flags of [0, FLAG.FIRING, FLAG.MOVING])
      for (const aux of kind === THING.CAPSULE || kind === THING.PICKUP ? [1, 2, 3, 4, 5] : [0]) for (let tics = 0; tics < 120; tics++) names.add(thingFrame(kind, flags, aux, tics).name);
    for (const name of wreck(kind).frames) names.add(name);
  }
  for (let i = 0; i < 5; i++) names.add(`shot.${i}`);
  for (let i = 0; i < 3; i++) names.add(`foeshot.${i}`);
  for (let i = 0; i < PROPS; i++) names.add(`prop.${i}`);
  return [...names];
}

/** How many props there are to stand about (prop.0 on). */
export const PROPS = 8;
