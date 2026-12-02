// Shitstorm's pictures and sounds that are files: Mikey's (1 December 2026). The pictures are the
// ground and the sky of each place it is flown over, the bosses and what is picked up (cut out of
// his sheets, with the black behind them taken away); the sounds are his kit, re-encoded small.
// They ride with the arcade's games; the songs are a pack of their own (songs.ts).
import airportGround from "./art/airport-ground.jpg";
import airportHorizon from "./art/airport-horizon.jpg";
import crashGround from "./art/crash-ground.jpg";
import crashHorizon from "./art/crash-horizon.jpg";
import suburbiaGround from "./art/suburbia-ground.jpg";
import suburbiaHorizon from "./art/suburbia-horizon.jpg";
import fryerGround from "./art/fryer-ground.jpg";
import fryerHorizon from "./art/fryer-horizon.jpg";
import redtapeGround from "./art/redtape-ground.jpg";
import redtapeHorizon from "./art/redtape-horizon.jpg";
import casinoGround from "./art/casino-ground.jpg";
import casinoHorizon from "./art/casino-horizon.jpg";
import bossManager from "./art/boss-manager.webp";
import bossManagerFire from "./art/boss-manager-fire.webp";
import bossFatberg from "./art/boss-fatberg.webp";
import bossFatbergFire from "./art/boss-fatberg-fire.webp";
import bossBandit from "./art/boss-bandit.webp";
import bossEnforcer from "./art/boss-enforcer.webp";
import bossEnforcerFire from "./art/boss-enforcer-fire.webp";
import bossFryer from "./art/boss-fryer.webp";
import bossFryerFire from "./art/boss-fryer-fire.webp";
import bossJumbo from "./art/boss-jumbo.webp";
import bossJumboFire from "./art/boss-jumbo-fire.webp";
import bossBull from "./art/boss-bull.webp";
import bossBullFire from "./art/boss-bull-fire.webp";
import skinCard from "./art/skin-card.webp";
import skinD20 from "./art/skin-d20.webp";
import skinHorse from "./art/skin-horse.webp";
import apocalypseGround from "./art/apocalypse-ground.jpg";
import apocalypseHorizon from "./art/apocalypse-horizon.jpg";
import bossCompactorFire from "./art/boss-compactor-fire.webp";
import bossCompactor from "./art/boss-compactor.webp";
import bossDumpster from "./art/boss-dumpster.webp";
import bossEye from "./art/boss-eye.webp";
import bossLeviathanFire from "./art/boss-leviathan-fire.webp";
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
  airport: { ground: airportGround, horizon: airportHorizon },
  crash: { ground: crashGround, horizon: crashHorizon },
  suburbia: { ground: suburbiaGround, horizon: suburbiaHorizon },
  fryer: { ground: fryerGround, horizon: fryerHorizon },
  redtape: { ground: redtapeGround, horizon: redtapeHorizon },
  casino: { ground: casinoGround, horizon: casinoHorizon },
  canyon: { ground, horizon },
} as const;
/** The bosses there are pictures of, by the place each is met, and how wide each picture is for its height. */
export interface BossArt {
  src: string;
  shape: number;
  turns?: boolean;
  /** How it looks for a moment as it fires, where there is a picture of that: how wide for its height, and how big beside the usual one. */
  fire?: { src: string; shape: number; size: number };
  /** What goes round it: a picture (or "error", a window drawn here), how many, and how big. */
  orbit?: { src: string | "error"; count: number; size: number; shape: number };
}
export const BOSS_ART: Partial<Record<string, BossArt>> = {
  gridlock: { src: bossManager, shape: 512 / 254, fire: { src: bossManagerFire, shape: 400 / 149, size: 1.05 } },
  sewage: { src: bossFatberg, shape: 512 / 258, fire: { src: bossFatbergFire, shape: 400 / 176, size: 1.05 } },
  airport: { src: bossJumbo, shape: 512 / 260, fire: { src: bossJumboFire, shape: 400 / 172, size: 1 } },
  crash: { src: bossBull, shape: 512 / 404, fire: { src: bossBullFire, shape: 400 / 359, size: 1.15 } },
  suburbia: { src: bossEnforcer, shape: 512 / 324, fire: { src: bossEnforcerFire, shape: 400 / 216, size: 1.12 } },
  fryer: { src: bossFryer, shape: 512 / 221, fire: { src: bossFryerFire, shape: 400 / 209, size: 1 } },
  casino: { src: bossBandit, shape: 512 / 438 },
  dumpster: { src: bossCompactor, shape: 448 / 374, fire: { src: bossCompactorFire, shape: 400 / 220, size: 1.5 }, orbit: { src: bossDumpster, count: 2, size: 0.8, shape: 128 / 113 } },
  server: { src: bossLeviathan, shape: 512 / 398, fire: { src: bossLeviathanFire, shape: 400 / 284, size: 1.05 }, orbit: { src: "error", count: 3, size: 0.62, shape: 1.5 } },
  apocalypse: { src: bossEye, shape: 1, turns: true },
};
/** An error window, for what goes round the Leviathan: drawn, not cut out. */
export function paintErrorWindow(canvas: HTMLCanvasElement): HTMLCanvasElement {
  canvas.width = 96;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  g.fillStyle = "#0b1440";
  g.fillRect(0, 0, 96, 64);
  g.fillStyle = "#2f6bff";
  g.fillRect(0, 0, 96, 12);
  g.fillStyle = "#ff3355";
  g.fillRect(84, 3, 7, 6);
  g.strokeStyle = "#6fa8ff";
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 93, 61);
  g.fillStyle = "#ff3355";
  g.font = "700 22px monospace";
  g.textAlign = "center";
  g.fillText("ERROR", 48, 38);
  g.fillStyle = "#6fa8ff";
  g.fillRect(14, 46, 68, 4);
  g.fillRect(14, 54, 44, 4);
  return canvas;
}
/** What is picked up, where there is a picture of it: a plunger of gold is a flush, a triple espresso more guns. */
export const DROP_ART: Partial<Record<string, string>> = { bomb: plunger, power: espresso, tape, shield: umbrella };
/**
 * What a stage throws in (open.games 0.1.46), each a picture: how wide it is for its height, and how
 * big it is drawn for the size the game says it is. The wall of fire's picture stands on end, and is
 * laid on its side: its pieces come in a row across the field, and make one line.
 */
export interface HazardArt {
  src: string;
  shape: number;
  size: number;
  onSide?: boolean;
  words: string;
  /** The picture is of one already facing the way it goes (to the right), not up and to the right. */
  level?: boolean;
}
/** A stage may dress a hazard as something of its own: it is the same hazard, in another coat. */
const HAZARD_SKINS: Partial<Record<string, Partial<Record<string, HazardArt>>>> = {
  casino: {
    commuter: { src: skinHorse, shape: 166 / 192, size: 3.2, words: "They're off!", level: true },
    canister: { src: skinD20, shape: 161 / 192, size: 2.8, words: "Don't shoot the dice!" },
    skimmer: { src: skinCard, shape: 172 / 192, size: 2.8, words: "The dealer!" },
  },
};
/** The picture of a hazard, as the place it is met dresses it. */
export const hazardArt = (kind: string, place?: string | null): HazardArt | undefined => (place && HAZARD_SKINS[place]?.[kind]) || HAZARD_ART[kind];
export const HAZARD_ART: Partial<Record<string, HazardArt>> = {
  commuter: { src: commuter, shape: 1, size: 3.3, words: "Traffic!" },
  skimmer: { src: skimmer, shape: 192 / 150, size: 2.8, words: "Sludge!" },
  canister: { src: canister, shape: 1, size: 2.7, words: "Don't shoot the cans!" },
  firewall: { src: firewall, shape: 189 / 256, size: 2.5, onSide: true, words: "Firewall! Find the gap" },
};

/** The recorded sounds, by what they are for. */
export const STORM_SOUNDS = { bossRoar, comboUp, emp, drain, explodeBoss, explodeSmall, gameOver, hull, alarm, overdrive, pause, pickup, plasma, shoot, railgun, spread, shieldHit, recharge, lock, dash, start, fanfare, flyby } as const;
export type StormSound = keyof typeof STORM_SOUNDS;
