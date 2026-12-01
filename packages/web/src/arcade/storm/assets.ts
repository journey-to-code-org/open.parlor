// Shitstorm's pictures and sounds that are files: Mikey's (1 December 2026). The pictures are the
// canyon's ground and the sky over it; the sounds are his kit, re-encoded small. They ride with
// the arcade's games; the songs are a pack of their own (songs.ts).
import ground from "./ground.jpg";
import horizon from "./horizon.jpg";
import bossRoar from "./sfx/boss-roar-siren.mp3";
import comboUp from "./sfx/combo-tier-up.mp3";
import emp from "./sfx/emp-shockwave-blast.mp3";
import drain from "./sfx/energy-drain-glitch.mp3";
import explodeBoss from "./sfx/explosion-boss-massive.mp3";
import explodeSmall from "./sfx/explosion-small-drone.mp3";
import gameOver from "./sfx/game-over-powerdown.mp3";
import hull from "./sfx/hull-damage-impact.mp3";
import alarm from "./sfx/incoming-hazard-alarm.mp3";
import overdrive from "./sfx/overdrive-ignite.mp3";
import pause from "./sfx/pause-engage-whoosh.mp3";
import pickup from "./sfx/pickup-ember-orb.mp3";
import plasma from "./sfx/plasma-cannon-heavy.mp3";
import shoot from "./sfx/player-blaster-shot.mp3";
import railgun from "./sfx/railgun-hyper-shot.mp3";
import shieldHit from "./sfx/shield-hit-deflect.mp3";
import recharge from "./sfx/shield-recharge-hum.mp3";
import spread from "./sfx/spread-shot-volley.mp3";
import lock from "./sfx/target-lock-beep.mp3";
import dash from "./sfx/thruster-boost-dash.mp3";
import start from "./sfx/ui-confirm-start.mp3";
import fanfare from "./sfx/wave-clear-fanfare.mp3";

export const CANYON_GROUND = ground;
export const CANYON_HORIZON = horizon;

/** The recorded sounds, by what they are for. */
export const STORM_SOUNDS = { bossRoar, comboUp, emp, drain, explodeBoss, explodeSmall, gameOver, hull, alarm, overdrive, pause, pickup, plasma, shoot, railgun, spread, shieldHit, recharge, lock, dash, start, fanfare } as const;
export type StormSound = keyof typeof STORM_SOUNDS;
