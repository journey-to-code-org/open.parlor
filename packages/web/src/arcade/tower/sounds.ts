// Tower of Ryan's recorded sounds: a share of Shitstorm's kit (Mikey's, storm/sfx), not copies of
// it. Both games are in this package, so the files are the same files and are named the same as
// Shitstorm names them: `sample` keeps one of each, fetched once, whichever game asked first.
// Until one is ready (or offline) the screen plays the old synthesised blip instead, and all of
// them are under the table's sound switch like everything else.
import { STORM_SOUNDS } from "../storm/assets";

const pick = <K extends keyof typeof STORM_SOUNDS>(...names: K[]) => Object.fromEntries(names.map((n) => [n, STORM_SOUNDS[n]])) as Pick<typeof STORM_SOUNDS, K>;

/**
 * What each moment of the game sounds like (none of these were listened to when they were chosen:
 * they go by the names Mikey gave the recordings):
 *
 * | Event | Moment | Recording |
 * | --- | --- | --- |
 * | `built` | a tower put up | ui-confirm-start |
 * | `upgraded` | a tower upgraded | combo-tier-up |
 * | `sold` | a tower sold | pickup-ember-orb, lower |
 * | `nope` | a command refused | target-lock-beep |
 * | `shot` | a dart fired | player-blaster-shot, short |
 * | `snipe` | a sniper fired | railgun-hyper-shot |
 * | `zap` | tesla lightning | energy-drain-glitch, higher |
 * | `shell` | a mortar fired | plasma-cannon-heavy |
 * | `frost` | a frost pulse | shield-recharge-hum, short and high |
 * | `pop` | an enemy down | explosion-small-drone |
 * | `boss-down` | a boss down | explosion-boss-massive |
 * | `leak` | one through the gate | hull-damage-impact |
 * | `wave` | a wave starts | incoming-hazard-alarm; boss-roar-siren for a boss wave |
 * | `pay` | a wave held | wave-clear-fanfare |
 * | `send` | the next wave sent early | thruster-boost-dash |
 * | `interest` | interest paid | pickup-ember-orb, higher |
 * | `over` | the gate has fallen | game-over-powerdown |
 * | `struck` | Siege: a tower hit | shield-hit-deflect, lower |
 * | `tower-down` | Siege: a tower knocked down | hull-damage-impact and explosion-small-drone, low |
 * | `roadworks` | Siege: road begun | target-lock-beep, low |
 * | `laid` | Siege: a square of road laid | audit-stamp |
 * | pause | the game paused (the table) | pause-engage-whoosh |
 *
 * An enemy being hit has no event of its own: the shot that hit it is the sound. There is no music.
 */
export const TOWER_SOUNDS = pick("start", "comboUp", "pickup", "lock", "shoot", "railgun", "drain", "plasma", "recharge", "explodeSmall", "explodeBoss", "hull", "alarm", "bossRoar", "fanfare", "dash", "gameOver", "shieldHit", "auditStamp", "pause");
export type TowerSound = keyof typeof TOWER_SOUNDS;
