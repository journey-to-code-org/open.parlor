// Shitstorm's pictures and sounds that are files: Mikey's (1 December 2026). The pictures are the
// canyon's ground and the sky over it; the sounds are the few of his kit that are kept (sfx.ts says which), re-encoded small. They ride with
// the arcade's games; the songs are a pack of their own (songs.ts).
import ground from "./ground.jpg";
import horizon from "./horizon.jpg";
import bossRoar from "./sfx/boss-roar-siren.mp3";
import comboUp from "./sfx/combo-tier-up.mp3";
import explodeBoss from "./sfx/explosion-boss-massive.mp3";
import explodeSmall from "./sfx/explosion-small-drone.mp3";
import gameOver from "./sfx/game-over-powerdown.mp3";
import alarm from "./sfx/incoming-hazard-alarm.mp3";
import pause from "./sfx/pause-engage-whoosh.mp3";
import dash from "./sfx/thruster-boost-dash.mp3";
import fanfare from "./sfx/wave-clear-fanfare.mp3";

export const CANYON_GROUND = ground;
export const CANYON_HORIZON = horizon;

/** The recorded sounds, by what they are for. The rest of what the storm sounds like is made in synth.ts. */
export const STORM_SOUNDS = { bossRoar, comboUp, explodeBoss, explodeSmall, gameOver, alarm, pause, dash, fanfare } as const;
export type StormSound = keyof typeof STORM_SOUNDS;
