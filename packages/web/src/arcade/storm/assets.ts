// Shitstorm's pictures and sounds that are files: Mikey's (1 December 2026). The pictures are the
// ground and the sky of each place it is flown over, the bosses and what is picked up (cut out of
// his sheets, with the black behind them taken away); the sounds are his kit, re-encoded small.
// They ride with the arcade's games; the songs are a pack of their own (songs.ts).
import apocalypseGround from "./art/apocalypse-ground.jpg";
import apocalypseHorizon from "./art/apocalypse-horizon.jpg";
import bossCompactor from "./art/boss-compactor.webp";
import bossEye from "./art/boss-eye.webp";
import bossLeviathan from "./art/boss-leviathan.webp";
import dumpsterGround from "./art/dumpster-ground.jpg";
import dumpsterHorizon from "./art/dumpster-horizon.jpg";
import gridlockGround from "./art/gridlock-ground.jpg";
import gridlockHorizon from "./art/gridlock-horizon.jpg";
import canister from "./art/hazard-canister.webp";
import commuter from "./art/hazard-commuter.webp";
import firewall from "./art/hazard-firewall.webp";
import skimmer from "./art/hazard-skimmer.webp";
import espresso from "./art/pickup-espresso.webp";
import plunger from "./art/pickup-plunger.webp";
import tape from "./art/pickup-tape.webp";
import umbrella from "./art/pickup-umbrella.webp";
import serverGround from "./art/server-ground.jpg";
import serverHorizon from "./art/server-horizon.jpg";
import sewageGround from "./art/sewage-ground.jpg";
import sewageHorizon from "./art/sewage-horizon.jpg";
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
import flyby from "./sfx/sonic-boom-flyby.mp3";
import fanfare from "./sfx/wave-clear-fanfare.mp3";

/** The floor and the sky of every place that is a pair of pictures (the town is built, not painted). */
export const PLACE_ART = {
  gridlock: { ground: gridlockGround, horizon: gridlockHorizon },
  sewage: { ground: sewageGround, horizon: sewageHorizon },
  dumpster: { ground: dumpsterGround, horizon: dumpsterHorizon },
  server: { ground: serverGround, horizon: serverHorizon },
  apocalypse: { ground: apocalypseGround, horizon: apocalypseHorizon },
  canyon: { ground, horizon },
} as const;
/** The bosses there are pictures of, by the place each is met, and how wide each picture is for its height. */
export const BOSS_ART: Partial<Record<string, { src: string; shape: number; turns?: boolean }>> = {
  dumpster: { src: bossCompactor, shape: 512 / 316 },
  server: { src: bossLeviathan, shape: 512 / 398 },
  apocalypse: { src: bossEye, shape: 1, turns: true },
};
/** What is picked up, where there is a picture of it: a plunger of gold is a flush, a triple espresso more guns. */
export const DROP_ART: Partial<Record<string, string>> = { bomb: plunger, power: espresso, tape, shield: umbrella };
/**
 * What a stage throws in (open.games 0.1.46), each a picture: how wide it is for its height, and how
 * big it is drawn for the size the game says it is. The wall of fire's picture stands on end, and is
 * laid on its side: its pieces come in a row across the field, and make one line.
 */
export const HAZARD_ART: Partial<Record<string, { src: string; shape: number; size: number; onSide?: boolean; words: string }>> = {
  commuter: { src: commuter, shape: 1, size: 3.3, words: "Traffic!" },
  skimmer: { src: skimmer, shape: 192 / 150, size: 2.8, words: "Sludge!" },
  canister: { src: canister, shape: 1, size: 2.7, words: "Don't shoot the cans!" },
  firewall: { src: firewall, shape: 189 / 256, size: 2.5, onSide: true, words: "Firewall! Find the gap" },
};

/** The recorded sounds, by what they are for. */
export const STORM_SOUNDS = { bossRoar, comboUp, emp, drain, explodeBoss, explodeSmall, gameOver, hull, alarm, overdrive, pause, pickup, plasma, shoot, railgun, spread, shieldHit, recharge, lock, dash, start, fanfare, flyby } as const;
export type StormSound = keyof typeof STORM_SOUNDS;
