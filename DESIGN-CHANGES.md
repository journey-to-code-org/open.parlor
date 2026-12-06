# Design changes: Tower of Ryan's screens and sounds

The calls made where a request left room, and why, newest first. The game itself is in open.games
(its own `DESIGN-CHANGES.md`, on the branch of the same name).

## Sounds made as they play, and the hex board (branch `feat/bulwark-hex`, for games 0.1.49)

### Sounds: no recordings any more

This replaces the previous change below, which mapped Tower of Ryan's moments to Shitstorm's recordings. Every Tower of Ryan sound is now made on the spot in `arcade/tower/sfx.ts`, with nothing but the Web Audio API: oscillators, a looping buffer of white noise through filters, and envelopes. `tower/sounds.ts` (the recording map) is gone. Shitstorm keeps its recordings; nothing of its was touched.

**Recipes.** Each recipe is a few voices. Pitches are in hertz, and times are attack/decay in seconds.

| Cue (event) | Recipe | Scales with |
| --- | --- | --- |
| build (`built`) | low-passed noise thump 500→120 Hz; triangle chime 330 then 495 | — |
| upgrade (`upgraded`) | arpeggio of level + 1 notes from 392 Hz up a major third per level; square at level 3; a high-passed sparkle | level: more notes, higher, brighter |
| sell (`sold`) | two sine "coins" 1318 then 988 Hz; band-passed shimmer | — |
| send early (`send`) | band-passed noise rush 300→3000 Hz; rising saw | gold paid (= time given up): 0.35–0.85 s, louder |
| wave start (`wave`) | two-note saw horn (root and fifth), noise swell | boss wave: 98 Hz root, 1.4 s, 7 Hz tremble |
| wave held / interest (`pay`, `interest`) | 1–5 sine pings from 1568 Hz up | gold: more pings |
| game over (`over`) | minor chord of saws falling an octave; low-pass closing 1200→80 Hz | — |
| dart (`shot`) | high-passed click; square zip 1020→600 Hz | level: higher, tighter |
| mortar launch (`shell`) | sine thump 120→55 Hz; noise | — |
| mortar splash (`shell`, delayed) | low-passed noise boom; sine 80→40 Hz; starts 0.15–0.5 s later by how far the shell flew, panned where it lands | level: longer, brighter |
| frost (`frost`) | sines at 1600 and 2400 Hz with an 11–15 Hz vibrato; band-passed hiss | level: higher |
| tesla (`zap`) | saw jumping to six random pitches 500–2000 Hz in 72 ms; high-passed crackle | jump in the chain: higher, quieter (÷√jump) |
| sniper (`snipe`) | high-passed crack; sine tail 200→55 Hz | level: longer tail |
| smasher hit (`struck`) | two inharmonic triangles 420 and 1130 Hz; band-passed noise | what is left of the tower: lower as it weakens |
| tower down (`tower-down`) | low-passed rumble 400→60 Hz; sine drop; 5–9 falling-stone ticks at random times | level: longer, more stones |
| roadworks (`roadworks`) | triangle pick 760 Hz; dull noise thud | — |
| road laid (`laid`) | sine stamp 150→90 Hz; noise | — |
| leak (`leak`) | square buzz ~126 Hz with an 18 Hz wobble | lives lost: lower, longer |
| creep down / boss down (`pop`, `boss-down`) | sine pop 640→220 Hz / long boom with saw | — |
| refused (`nope`, own seat only) | square 150 Hz | — |
| UI (pause, shop pick, volume) | sine tick 1200 Hz, 30 ms | — |

**Variation on every play** ("similar, not identical"; `VARIATION` in `sfx.ts`):
- pitch ±60 cents;
- filter cutoff ±18%;
- decay ±15%;
- loudness ±12%;
- pan ±0.08 around the spot's place left to right.

The tesla and tower-down recipes also roll their own pitches and timings. The dice are `Math.random` on the screen only, so the game stays deterministic. A test loads them to prove that the dice are the only source of difference.

**Safety in a dense wave:**
- Each cue has a cooldown (30–1000 ms) and a cap on voices (`CUE_LIMITS`): darts 45 ms and 4 voices, tesla 50 ms and 4, creep pops 30 ms and 5.
- No more than 24 sounds play at once in total (`MAX_VOICES`).
- No envelope starts above 0.5.
- Everything goes through one master gain (the volume) and a limiter (−14 dB threshold, 20:1 ratio, 3 ms attack).
- A list of events drawn twice is heard once. When the table catches up several ticks in one frame, the cooldowns run on the audio clock, so those ticks collapse into one sound per cue.

**Controls:**
- The table's existing sound switch still mutes everything: the engine only gets a context while sound is on.
- A new **volume slider** sits beside the switch at a Tower of Ryan table (0–100%, saved in local storage as `arcade.towerVolume`).
- **Unlock**: the engine plays nothing until a tap or key has started the audio context, which the table already does.

### The board, after the reference pictures

Hit-testing and drawing go through `arcade/tower/hexgrid.ts`:
- where each cell's middle is;
- which cell a spot is in;
- a cell's corners and the cell across each side;
- the cells a reach covers, and the edge round them.

It draws squares too, with reach in field units, so the screens work with games 0.1.48 as well.

- **From the map picture:**
  - stone hex tiles to build on, with grass between;
  - grey-brown cobbled roads painted along every road and lane, so junctions and branches join up;
  - a purple portal over each way in, lettered A, B, C;
  - a walled gatehouse with two towers and a door under the gate hex.
- **From the tower sheet**, each on a dark hex plinth with a cyan foot light:
  - Dart: green, on three legs; two barrels at level 2, a rack at 3.
  - Mortar: orange, a squat cannon on crates, one crate a level, gears at 3.
  - Frost: teal crystal spire, more shards each level.
  - Tesla: purple coil and orb, sparking from level 2.
  - Sniper: gold, a long barrel and scope, longer each level.
  - The builder's seat colour rims the tower's hex, and pips under it show its level.
- **From the creep sheet** (the colours were already the game's):
  - Grunt: red, helmet and spear.
  - Runner: orange, leaning, with streaks behind.
  - Swarm: a huddle of pink.
  - Brute: grey armour, shield and shoulder spikes.
  - Flyer: blue wings that flap, with its shadow well off to one side.
  - Boss: large and crimson, horns and cape.
- **Roads join cleanly** (`paintRoads` in `road.ts`). Every road and lane is painted layer by layer: all the edges, then the stones and tufts, then all the surfaces, crowns and ruts. Where a road joins another, or a split meets itself again, they run together as one surface instead of one road's dark edge cutting across the other. Ruts stop short where a road runs into another.
- **Straight runs are drawn straight** (rare now: games 0.1.49's roads wind on the hex slants; this is for what straight runs are left). Pointy-topped hexes have no straight up-and-down: going straight down steps half a hex right, then half a hex left, and a road drawn through every middle wobbled. A hex in the middle of such a run is drawn on the line between its two columns. This is worked out per hex, so every road through it agrees and junctions still meet. Walkers there are drawn on that line too (`onRoad`), blended between the two rows they are between. This changes only where they are drawn; the game's numbers are untouched.
- **The pointer** lights its hex: the tower's colour where it may build, red where it may not. A reach is shown as the hexes it covers, shaded, with a crawling edge round them.
- **3-D board:**
  - the land is painted in hexes and roads across the whole field;
  - towers stand on hex plinths rimmed in the seat colour;
  - every way in has its own cave;
  - the pointer frame and the reach are hexes.

### 3-D models, after the reference sheets

- **Towers**, on a dark hex plinth rimmed in the seat colour, with a cyan light on the front for each level:
  - Dart: a green turret on three legs; two barrels from level 2, a rack of darts at 3.
  - Mortar: an orange cannon lying out along its aim on a wooden cradle, with crates round it (one more each level) and gears at 3.
  - Frost: a tall crystal with a crown of shards, more each level.
  - Tesla: a glass dome over a purple orb, posts round it, and a grey ring over the top.
  - Sniper: a gold rifle and scope on a tripod, the barrel longer each level.
  The plinth's top used to render entirely in the seat colour, because a full disc sat on it. It is now a rim.
- **Creeps**:
  - Grunt: red tunic and helmet, a spear held up.
  - Runner: leaning, goggles on.
  - Swarm: a huddle of five pink ones, with eyes on the front three.
  - Brute: grey armour, a visor, spiked shoulders, a shield and a mace.
  - Flyer: a blue dragon with flapping wings and a tail, its shadow well off to one side.
  - Boss: crimson armour, horns, a cape and an axe, with glowing eyes.
- **Cost**: creep spheres share one geometry, scaled (`orb`), and small parts cast no shadows. A first version made every sphere its own geometry, and a 22-strong swarm wave lost the WebGL context in headless Chrome.
- **Freeing**: a removed tower or creep now frees the materials it made for itself (`scrapModel`). The cached `paint()`, `lit()` and `neon()` materials are marked shared and left alone.
- **A fix to my earlier change**: the 3-D board's land texture was sized from the field in scene units (6 by 8) instead of field units, so it came out one pixel wide and the ground showed plain green with no hexes or roads. It was found by rendering it; it is now sized correctly.

### The Original on screen

Games 0.1.49 brings back the Original mode (squares, one road). The boards draw it with the square fallback in `hexgrid.ts`, with the dirt road it always had and its reach as a circle in field units, flat and in 3-D, as before.

### Needs games 0.1.49 first

The new tests and the new view fields come from `@journey-to-code/games` 0.1.49. The screens themselves compile and draw against 0.1.48, but `test/tower-hexgrid.test.ts` needs 0.1.49. The range is now `^0.1.49` in web and server, raised once 0.1.49 was published. The lockfile records 0.1.49's integrity as the sha1 that npm printed when the release workflow published it, because the registry could not be reached from where this was done. Running `npm install` anywhere with registry access will replace it with npm's sha512.

### Not verified

- **How any of it sounds.** Nothing was listened to. The recipes and ranges come from reading, and only their safety is tested.
- **The 3-D board** was rendered in headless Chrome with three.js 0.187 (fetched from its repository), in Classic, Siege and the Original, and type-checked against `@types/three` 0.187. `ArcadeTable.tsx` type-checks, apart from one private UI package not available here.
- **Long 3-D games in headless Chrome**: a game run at many times real speed through to waves 14–16 loses the WebGL context. The 3-D file from before tonight's model changes does the same, so it is not new. It may be the software renderer; on a real GPU it is not known.
- **The flat board** was drawn in headless Chrome from the real `screen.ts`, playing Classic and Siege games, with no errors. Hit-testing was checked in tests, not by hand.

## Recorded sounds, and Siege on the board (games 0.1.48)

This is the screen half. The game half (Siege mode, enemies that smash towers, road-laying waves, tower limits) is in open.games on the branch `feat/tower-of-ryan-siege`, with its own `DESIGN-CHANGES.md`.

### Sounds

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

### Siege on screen

- **The mode selector** is wherever an arcade game is set up (`ArcadeSetup`):
  - a **Siege** preset in the rules list;
  - a **Mode** (Classic / Siege) choice among the rule fields.
  Both come from the game's own `presets` and `fields`, so the room and lobby setup get them too. No screen code was needed.
- **Laid road** is painted as packed dirt squares, on the flat board and on the 3-D one. **Road being laid** has a crawling outline on the flat board.
- **A hurt tower** shows a health bar on both boards.
- **A tower knocked down** gets a burst on both boards. It is gone from the view, so both boards drop it as they drop a sold tower.
- The new view fields (`build.laid`, `build.works`) are read through `arcade/tower/ground.ts`. The screen then builds against the published `@journey-to-code/games` 0.1.46 as well as the new 0.1.48. The range is now `^0.1.48` in web and server (raised once 0.1.48 was published), so Siege is offered here.

### Not verified

- **How any of it sounds.** None of the sounds were listened to.
- **The game in a browser, and console errors.** There was no network to install this repo's dependencies. `arcade/screen.ts` and the new `tower/` files were type-checked alone against both games packages, and passed. `scene3d-gl.ts` and `ArcadeTable.tsx` were not compiled: three.js and React were missing.
- Both modes were played headless in open.games, by its computer player and by tests.
