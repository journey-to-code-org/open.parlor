# Design changes: Tower of Ryan's sounds and Siege on screen

This is the screen half. The game half (Siege mode, enemies that smash towers, road-laying waves, tower limits) is in open.games on the branch `feat/tower-of-ryan-siege`, with its own `DESIGN-CHANGES.md`.

## Sounds

**How Tower of Ryan made sound.** It used no files. `arcade/screen.ts` played a synthesised Web Audio blip for each event the game sent. ShitStorm's recorded kit is already in this package (`arcade/storm/sfx`, small MP3s), played by `sample()` in `arcade/sounds.ts` and fetched once per name.

**No files were copied.** Both games are in the same web package, so a copy would only send the same bytes twice under another hashed name. `arcade/tower/sounds.ts` takes a share of `STORM_SOUNDS` under the same names, so a file either game asks for is fetched and decoded once. The format is unchanged (the storm's MP3s).

**Kept as it was:**
- The table's sound switch. `sample()` honours it, as before.
- There is no volume control for the arcade, only on and off, and that is unchanged.
- Until a recording has loaded (first moments, or offline), the old blip plays instead.

**Every event, and what it plays.** The full table is in `arcade/tower/sounds.ts`:

| Moment | Recording (ShitStorm's kit) |
| --- | --- |
| Tower built / upgraded / sold | ui-confirm-start / combo-tier-up / pickup-ember-orb |
| Command refused | target-lock-beep |
| Dart / sniper / tesla / mortar fires | player-blaster-shot / railgun-hyper-shot / energy-drain-glitch / plasma-cannon-heavy |
| Frost pulse (was silent) | shield-recharge-hum |
| Enemy down / boss down | explosion-small-drone / explosion-boss-massive |
| Base damaged (one through the gate) | hull-damage-impact |
| Wave starts / boss wave starts | incoming-hazard-alarm / boss-roar-siren |
| Wave held (cleared) | wave-clear-fanfare |
| Next wave sent early / interest | thruster-boost-dash / pickup-ember-orb |
| Game over (was silent) | game-over-powerdown |
| Pause (UI) | pause-engage-whoosh |
| Siege: tower hit / tower knocked down | shield-hit-deflect / hull-damage-impact with explosion-small-drone |
| Siege: road begun / square laid | target-lock-beep / audit-stamp |

- **Enemy hit** has no event of its own in the game. The shot that hit is the sound.
- **Music**: Tower of Ryan had none, and none was added. ShitStorm's songs are about 2.5 MB each, and a game with no stages has no obvious song for a moment.
- **Shop and other UI taps** had no sound and still have none.
- Shared table sounds (`feedback/sounds.ts`) were looked at, and none was needed.
- **None of these were listened to.** They were chosen by the names of the recordings, and the volumes and rate limits were set by reading the code, not by ear.

## Siege on screen

- **The mode selector** is wherever an arcade game is set up (`ArcadeSetup`):
  - a **Siege** preset in the rules list;
  - a **Mode** (Classic / Siege) choice among the rule fields.
  Both come from the game's own `presets` and `fields`, so the room and lobby setup get them too. No screen code was needed.
- **Laid road** is painted as packed dirt squares, on the flat board and on the 3-D one. **Road being laid** has a crawling outline on the flat board.
- **A hurt tower** shows a health bar on both boards.
- **A tower knocked down** gets a burst on both boards. It is gone from the view, so both boards drop it as they drop a sold tower.
- The new view fields (`build.laid`, `build.works`) are read through `arcade/tower/ground.ts`. The screen then builds against the published `@journey-to-code/games` 0.1.46 as well as the new 0.1.48. **The dependency range was not raised**: 0.1.48 is not on npm yet, and raising it would break `npm ci`. Until it is published and the range and lockfile updated, Siege is not offered here, because the installed games package has no such mode.

## Not verified

- **How any of it sounds.** None of the sounds were listened to.
- **The game in a browser, and console errors.** There was no network to install this repo's dependencies. `arcade/screen.ts` and the new `tower/` files were type-checked alone against both games packages, and passed. `scene3d-gl.ts` and `ArcadeTable.tsx` were not compiled: three.js and React were missing.
- Both modes were played headless in open.games, by its computer player and by tests.
