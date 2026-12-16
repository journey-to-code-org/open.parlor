// Which picture of the atlas (games/commando/art/out, made by art/cut.py) to draw for each thing the
// game hands over. The sheets don't have a picture for everything the game does yet (see "missing
// frames" in claude/run-and-gun-go.md): where one is missing, the nearest one stands in, and the
// comment says so.
import { AIM, FLAG, POSE } from "./sim.ts";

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

/** The picture for a target: the grunt standing about, or the frame of him hit. */
export function targetFrame(_atlas: Atlas, flags: number, tics: number): string {
  // The first three frames of his row are him standing about.
  return flags & FLAG.BLINK ? "grunt.all.8" : `grunt.all.${Math.floor(tics / 20) % 3}`;
}

/** Every name these functions can give, for a test that the atlas has them all. */
export function namesUsed(atlas: Atlas): string[] {
  const names = new Set<string>();
  for (const who of [0, 1])
    for (const pose of Object.values(POSE))
      for (const flags of [0, FLAG.FIRING])
        for (const aim of Object.values(AIM)) for (let tics = 0; tics < 120; tics++) names.add(playerFrame(atlas, who, pose, flags, aim, tics));
  for (let tics = 0; tics < 120; tics++) {
    names.add(targetFrame(atlas, 0, tics));
    names.add(targetFrame(atlas, FLAG.BLINK, tics));
  }
  return [...names];
}
