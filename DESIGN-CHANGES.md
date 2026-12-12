# Design changes: Tower of Ryan's screens and sounds

The calls made where a request left room, and why, newest first. The game itself is in open.games
(its own `DESIGN-CHANGES.md`, on the branch of the same name).

## The follow-up list: everything but shipping (same branch, with games 0.1.53)

Asked for: "implement each of these besides shipping it".

- **The 3-D gaps.**
  - The gate's face cracks a little more for each thing through, up to a dozen jagged cracks.
  - Fog comes in banks drifting across, an earthquake raises dust, and a gold rush glitters, as on the flat board.
- **A guided first run** (`tower/coach.ts`).
  - Six tips, one at a time, each when it's wanted and gone once done: build a tower, build a few more, send a wave early, walls and spikes go on the road, upgrade a tower, and (the wave before a boss) keep gold for a meteor.
  - They're seen once per device and can be skipped. Not when watching, nor at a shared table.
- **The boss warned of.** A red line over the rail for the whole wave before a boss ("Boss next: wave 20. Keep gold back for a meteor…"), and a toast as that wave starts.
- **The ballista** (games 0.1.53), drawn in both views: a timber frame and a great bow on a turntable, with a bolt laid. A heavy twang when it fires, a pale bolt's line to what it hits, and its own shop icon.
- **Daily streak.** The setup page counts days in a row the daily run has been played (alive till the end of the day after) and shows today's best, beside the feats so far.
- **Share this run.** The end card has a button that paints the run as a 1080×1350 picture (wave, score, best tower and the rest) and hands it to the device's share sheet, or downloads it where there isn't one.
- **Watch your best run.**
  - The best run under each set of rules is kept whole on this device: seed, rules and every command given (a run's log is small, since only changes are kept).
  - The setup page offers "Watch your best run (wave N)", which plays it back exactly as it was played. Nothing is kept or posted from watching.
  - Call: the best by wave (score breaking a tie), the same as the best wave that's kept.
- **Named fields** (games 0.1.53): a "Field" choice on setup (a new field every game, Long Valley, Three Caves, The Short Cut, The Tangle). Not for the daily run or the Original.
- **Music that follows the run** (`tower/music.ts`), made as it plays, quiet under the game's sounds and at its volume:
  - bright plucks in the morning, warmer in the afternoon;
  - a minor pad at dusk, sparse bells at night;
  - a boss's wave a low pulse and a darker scale;
  - a streak of five brings hi-hats in, and ten picks up the tempo;
  - a heartbeat under it once lives are low.
- **Colour cues.** A setup choice (kept on the device) for players who can't tell the colours apart. Every creep gets a letter over it, and an elite its gift's symbol (R◈ a shielded runner), in both views.
- **Phone performance** (`tower/quality.ts`). Frames are watched as they come. After a couple of seconds of slow ones, the costliest extras go a step at a time:
  - first the lamps' glow at night, the grass, the 3-D shadows and wear painted less often;
  - then rain, fog banks and flying bits.

  They come back after ten seconds of quick frames. A long gap (paused, hidden) doesn't count.

## Fun and coming back: a playtest, perfect streaks, best waves and feats (same branch)

Asked for: "run through this game again to make sure its incredibly fun and addictive".

**A playtest by simulation first:** bot games at three skills in every mode, measured for waves, run length, dead time, gold banked, what gets through and when.
- **Pacing is good for "one more go":** waves of about 15 seconds, runs of 3 to 10 minutes, almost no dead time.
- **Runs end at bosses, nearly always:** deaths bunch at waves 11–13, 21–23, 32–34. Bosses are most of what gets through in Wild, with flyers too in Standard.
- **The waves between bosses had nothing at stake:** next to nothing got through them.

**What changed:**
- **Perfect streaks (Wild, games 0.1.53):** something to protect on every wave. Each wave held with nothing through pays more, one leak loses it. While a streak of two or more is on, a line over the rail says what this wave is worth ("🔥 Perfect ×5 · +24 gold"). It's said in words when it grows or is lost, with a rising arpeggio or a falling slide.
- **Best wave, kept per rules on this device** (mode, toughness, lives, ascension; the daily run apart). Passing it mid-run says "New best wave!" over the field once, with a chime; a toast over the picture takes no room. The end card says how this run stood: "New best: wave 25 (was 23)", "So close: 2 waves short of your best (23)", or the best to beat.
- **Feats:** eighteen goals longer than a run, kept on this device, among them:
  - holding 10, 20, 30, 40 and 50 waves;
  - a boss, and three in a run;
  - the first ten waves with nothing through;
  - a perfect streak of ten;
  - a Legend tower;
  - ten elites, three contracts;
  - eight in one meteor, 5,000 in one hit;
  - ten walls, three mines;
  - a daily run's ten waves;
  - thirty waves ascended.

  The end card names any new ones, and the one this run came closest to, with how close ("Next feat: Old hand (65% there)"), and the count ("Feats: 7 of 18").
- **Calls:**
  - Best waves and feats are kept on the device only, and change nothing in play: every mode gets them without touching Classic's or Siege's rules, and recorded games still replay.
  - A watched game earns nothing.
  - Bosses are left as the walls they are: the run's big moments, and what the meteor is for.

## Tower of Ryan looks like a place, and a run shows its history (branch `feat/bulwark-looks`)

Asked for: the visual list (the board as a place, towers, creeps, feedback, interface) "and a road headed south after getting to the gate", in one patch. The sums are in `tower/looks.ts` (tested); the flat drawing is in `tower/paint2d.ts`; the 3-D in `scene3d-gl.ts`.

**The board as a place**
- **Time of day**, mixed smoothly by wave:
  - morning to wave 10, a golden afternoon to 20, dusk to 30, night after;
  - a boss's wave darker and redder whatever the hour.
  - Flat board: the hour's colour multiplied over it, and in the dark a blue-black layer with the torches' and lamps' light cut through it.
  - 3-D: the sky, the sun's colour, strength and angle, and the light from sky and ground.
  - Torches come out on towers as it gets dark, and creeps' eyes glow (in an elite's gift colour).
- **Weather you can see.**
  - Rain, a look only: it never changes play. It comes in short spells (waves 11–13, 24–26, 37–39 and so on, never a boss's), with streaks, puddles ringing on the road and greyer light. Call: the game's weathers are quake, fog, gold rush and Ryan's mum, none of them rain, so rain is decided by the wave, the same every time.
  - Fog drifts in banks, a quake leaves dust hanging, a gold rush glitters.
  - The wind leans the grass at the board's edge (harder in rain).
  - 3-D keeps its fog for the fog weather and gets the rain; the dust, glitter and drifting banks are flat-board only for now.
- **Wear.**
  - The road is trodden darker in steps where most has walked, with ruts once it's well used.
  - Shells and lightning leave scorch marks, meteors leave craters, and fallen towers leave rubble.
  - It's kept to 140 marks (a mark landing on another only grows it) and painted again only when it changes, on a layer of its own in both views.
- **Scenery.**
  - 3-D: a fence down each side of the board, a ruined wall in the woods, and a green hillside the caves are dug into.
  - Flat board: tufts, flowers and stones in the gaps at its edge. It has almost no margin, so most scenery is 3-D's.
- **The road south.**
  - 3-D: past the gate the road goes on south, fenced, a little way past the bottom of the picture. The picture is the size it always was. (A first go stretched the picture to show the road winding on to a far town; asked for only the road, where the board was, that was taken out.)
  - Fix (after a look at it): it didn't line up with the board's road. It is now the board's own last run carried straight on across the edge and under the gate, then easing into bends, on one strip of ground from the board's edge down, so there's no step and no seam. The fences follow the same line. The hedged field stripes are gone, since they showed as seams.
  - Flat board: the field ends at the gate, so the gate's arch shows the road going away to hills and the town on the horizon.

**Towers**
- **Visible levels**: a timber plinth at level 1, dressed stone at 2, stone with a brass rim and the builder's pennant at 3, in both views.
- **Going up**: a new tower rises out of timber scaffolding over half a second (in 3-D, out of the ground). **Selling** brings it down in stones with gold where it stood.
- **Combo links**: a glowing thread, beaded with light, between each pair of towers making a combo.
- **Idle life**: with nothing to shoot for a moment, a tower eases round towards the nearest creep. A tesla crackles to itself, and frost breathes out mist.

**Creeps**
- **Walk cycles**: each kind has its own gait (bob, squash and lean; a runner leans hard, a brute plods). A brute's or boss's stomp shakes the screen slightly.
- **Deaths by kind**:
  - brutes and armoured elites shed their plates;
  - splitters burst into goo;
  - swarms scatter;
  - flyers and Ryan's mum leave feathers drifting down;
  - gremlins spill coins;
  - runners leave a puff of dust.
  - Call: the game's `pop` event doesn't say what died, so the screens match it to the creep last drawn nearest the spot.
- **Health bars** only once hurt (as before), now in an elite's gift colour.

**Feedback**
- **Big numbers on big hits only**: a meteor's total, and a sniper shot of 250 or more (games 0.1.53 says how much in `hurt`; older games show none).
- **A beat of slow motion** on a boss going down or a meteor landing: the game runs at 30% for about a quarter of a second. Only for a game played here; a shared table keeps time.
- **The gate cracks** a little more for each thing through (flat board). **The screen's edge pulses red** once lives are under about a third of the most seen.
- **Wave intros**: when a wave starts, what it brings drops in across the top as medallions with counts, the nemesis by name (from games 0.1.53's `next.coming`).

**Interface**
- **Shop icons**: a small drawing of each thing (and the powers) on its button. On a phone the picture stands in for the name (still read out, and in the tip line), so the shop takes no more room.
- **Coverage**: placing a tower shades the road hexes it would cover in its colour and says how many ("7 road hexes").
- **End card**: the game-over sheet adds the run's lines. These are waves held, the best tower (stars for its stripes, and its kills), and, when they happened, bosses down, elites down, contracts kept, meteors called and the biggest hit.

## Powers, stripes, wild bosses and contracts on screen; leaving build mode (same branch)

Asked for: "keep on iterating on more fun and challenging concepts", and "leave build mode if a user hasnt selected where to place an item after 12 seconds, or if they click outside of the canvas".

- **Leaving build mode.** Something picked to place, or a meteor being aimed, is dropped after 12 seconds with nothing placed, and at once on a tap anywhere off the field.
  - Calls: placing something starts the 12 seconds again, so building a row doesn't time out halfway.
  - The shop and the power buttons don't count as "outside", since tapping them picks something else; anything else on the page does.
  - Escape still drops it at once.
- **Powers beside the send button**: each shows its price, or its seconds to wait. A meteor is aimed: tap it ("Tap a hex"), then the field; the next tap lands it and leaves aiming. A blizzard goes off at once. Keys: M and B.
- **A meteor on its way** is drawn as a dashed ring closing on where it'll land, a shadow growing, and the rock coming in with a fiery tail. It lands with a boom, a shake and scorched ground that fades. On the 3-D field the ring and rock are drawn over the scene.
- **A blizzard** whitens the field with blowing snow for its four seconds.
- **Stripes**: gold chevrons on a veteran tower's plinth, one per stripe, and a bugle and a burst of rings when it earns one.
- **A boss going wild**: a red shockwave, a shake and a roar.
- **Contracts**: a gold badge with the terms, the bounty and (against the clock) the seconds left, struck through when broken. Each has its own sound when offered, paid or broken.

## Structures you can find and use (branch `feat/bulwark-structures`, for games 0.1.52)

Asked for: "i dont see how to use the wall and other structure types so that needs improved...keep making the game more fun and challenging". The game side (walls and spikes in Classic, mines, beacons, elites) is in open.games.

- **First, the parlor never had them.** It was still on games 0.1.49, so Wild, walls, bait and Ryan were drawn by the screens but never sent by the game. Raised to 0.1.51 on its own branch (`chore/games-0.1.51`); this branch needs 0.1.52 for the new structures, and shows nothing wrong on an older one (every new field is read as optional).
- **The shop wraps**: with up to a dozen things in it, one row squeezed them unreadable on a phone.
- **Locked things stay in the shop**, dimmed with a dashed edge and a 🔒 for a price. Tapping one picks it, and the tip line says why it's locked and where to find it. Call: picking a locked thing shows no placing outlines, so it can't look buildable.
- **A tip line under the shop**: what the thing picked does and where it goes, always on the page. Tooltips don't exist on touch screens, which was much of why walls were a mystery. Things that may go on the road say "goes on the road".
- **Placing outlines follow the thing**: a wall lights the free ground and the road (dashed) even in Classic; spikes light only the road; towers as before.
- **Drawn in both views:**
  - spikes, an iron plate set in the road (no plinth, since it's walked over), which flash up when they stab;
  - a gold mine, a timbered shaft in a mound with a cart of gold, fuller each level, and coins out of it when it pays;
  - a beacon, a stone pillar with a lit lantern in its own colour, glowing over the hexes it lights.
- **Elites**: a ring in the colour of their gift (dashed and turning for Swift), a bubble while a shield holds, and the gift's name over them; in 3-D they glow that colour and carry the name. Call: the name is the gift ("Shielded"), so a player learns what each does by seeing it, and the nemesis keeps its hats to itself.
- **Sounds**: spikes snick, a mine chinks coins (only for whoever built it), a shield shatters.

## The road is its hexes (a fix)

Reported: "I'm able to build on some road nodes." In Classic the game never lets a tower onto a road hex, so this was the drawing, not the rules. The road was painted as one wide smooth ribbon through the hex middles. On a slant and at a tight bend it swung across the corners of hexes beside it: in 30 maps, about two hexes a map that can be built on were a quarter to two fifths painted as road (the worst 42%), and some road hexes' own corners were left bare. From the board you couldn't tell which hexes were road.

- **First fix:** each road hex was filled with cobbles, the road painted over, and the buildable hexes laid last, whole. That made the road jagged where buildable hexes cut into its curves. It was replaced by the outlines below ("One smooth road").
- **The Original's squares** are drawn as they always were.
- **Siege and Wild** still allow towers on road hexes by design, wherever every way in keeps a way to the gate. They now look like road, as they are.

### One smooth road, out to the caves, with the buildable hexes outlined

Asked for, after a first try with kerbs: no hard joins between the road and the caves' roads, and no hexes cutting into the road. "The road can overlap the hexes as long as it's apparent which hexes are buildable."

- **The road is drawn once, smooth, over the stone.** The kerbs along hex edges and the hexes laid over the road made it jagged, so they are gone. Walls still turn (below).
- **The road reaches the caves and the gate** (`reachOut` in `road.ts`): each road's point off the top or bottom of the field is carried straight on, further, along the line it was on. So the very road the board paints runs on into the cave mouth and under the gate.
  - The 3-D board paints the ground past its top and bottom edges as two strips of turf the board's own colour. They hold the same roads, painted by the same `paintRoads`, so the road crosses the board's edge without a seam.
  - The separate lanes are gone: the join between a lane and the road was the hard transition.
- **Which hexes are buildable is shown, not left to the paint** (`outlineBuildable`): every hex you can build on gets a crisp rim (dark under, light over), drawn over everything, road included. Where the road swings over a corner of one, its rim still shows the whole hex. Road hexes have no rim.
- **Walls follow the road as it is drawn, and join each other** (`wallShape` in `road.ts`), on both boards:
  - **A lone wall** runs along the road beside it: the direction of the road's painted centre line (the same smoothing as `paintRoads`), taken across a stretch of a little over two hexes either side of the nearest point. So the road's small wobble through its hexes doesn't turn the wall. The first try lined walls up with the hex side they share with the road; hex sides only come in 60° steps, so beside a curve the wall sat clearly off it.
  - **On a road hex** (Siege and Wild) a lone wall runs across the road, as a barricade. Call: across, not along. A wall running along the road it blocks would look like a lane divider.
  - **Beside road the waves laid**, which isn't painted as a smooth line, it falls back on the side it shares (`wallAngle`).
  - **Walls side by side join.** Each runs to the middle of the side it shares with each wall beside it, so runs meet halfway and a line of walls is one wall, with a low pier where runs meet. The end of a line carries on a little the way the line goes.
  - **No plinth under a wall**, and no thick rim in its builder's colour, which boxed each one in. A faint rim still says whose it is.
  - The flat board draws the runs from above, a row thicker at level 2 and a coping at level 3. The 3-D board lays its stones again whenever its shape changes, for example when a wall beside it is built or sold.
  - Tests check the joins and the line-up on a real field.

### Laid road, tunnels and roadworks, drawn again

Asked for: "the graphics for the saboteur roads and what not are very poorly done." They were:
- laid road was a fat, pale cross of round-ended ribbons painted over the road, so it read as a spill, not a road;
- a tunnel was a brown disc;
- a saboteur underground was a blob.

- **Laid road is a side road, freshly dug** (`paintLaidRoad`):
  - as wide as the road, in darker earth than its cobbles, with wheel ruts and clods of spoil along both edges;
  - painted *under* the road, so where they meet the road runs on unbroken and the new one comes in as a side road does.
- **Tunnels:**
  - **Pits** (`paintPit`): where a saboteur goes down or comes up there's a pit, dark going down, with a ragged rim of broken earth and the spoil heaped to one side, fading after 20 seconds.
  - **Mole runs** (`paintMoleRun`): while it is underground the earth heaves over it, cracked, and behind it runs a raised ridge of cracked earth along the line it went, as a mole leaves, fading 15 seconds after it comes up. The screen keeps the line from where it draws the saboteur each frame. The old dotted line from hole to hole is gone, since the ridge shows the way it really went.
  - **3-D:** the pits are a dark hole, a rim of broken lumps and a heap of spoil. The ridge is a line of low lumps laid behind it as it goes, sinking away.
- **Roadworks:** besides the stakes and their flags, a line strung between them, a trench begun down the middle and a heap of spoil beside it, on both boards.

### Painting the ground again only where it changed, and what the 3-D board leaked

- **What it was doing:** every hex of road the waves laid rebuilt the 3-D board's whole land:
  - a new ground texture, a new placing sheet, and the strips past both edges;
  - every tree, rock, cave and the gate.

  Its old materials and textures were never freed (`scrap` frees geometry only). Measured over a Siege game in headless Chrome, textures on the graphics card went from 9 to 30 after four hexes laid. The flat board likewise painted its whole ground on a new canvas each time.
- **Now:**
  - **The land is built once for a field** (its size, roads, ways in and what is closed). Scenery is never rebuilt for road laid.
  - **The 3-D ground is a `liveTexture`:** a canvas painted again in place and uploaded again, never made anew. Road laid repaints only a rectangle a couple of hexes round what changed. `draw` is handed the same dice every time, so what it paints there matches what was there.
  - **A change to the sides of shared roads** repaints all of it.
  - **The placing sheet** is a `liveTexture` too. It is painted again for the towers and road as they are, and only while it is showing. So a hex with a tower on it is no longer lit (that was a limitation of the first version).
  - **When the land is rebuilt** (a new field), `scrapLand` frees materials and their textures as well as geometry. What is shared (the halo, the cave's dark) is marked so and kept.
  - **The flat board** keeps its ground canvas and repaints a clipped rectangle round road laid.
  - **Checked:**
    - textures held at 10 through the same game (was 9 to 30);
    - a flat board painted in part after three hexes laid matches one painted whole, but for 111 of 480,000 pixels: faint anti-aliasing along the edges of the repainted rectangle, at most 28 of 765 in colour;
    - a 3-D board with road laid after its first frame shows it joined in, with no marks.
- **The 3-D board losing its graphics context, which was there before this branch:**
  - **The leak above was real but was not the cause:** with it fixed, the context was still lost at the same moment (a swarm wave at wave 6).
  - **With shadows off it lasted to wave 15 and beyond.** It was not the creeps' own shadows (turned off: still lost), the blasts' lights (Tower of Ryan's have none), effects at all (turned off: lost a little later), the number of creeps (60 swarmers in a still scene: fine), soft shadow filtering, or the shadow map's size.
  - **So it comes with shadows over a long, busy game in Chrome's software renderer.** Whether a real graphics chip does the same isn't known from here.
  - **What is checked:** it recovers. The scene already gives way to the flat board when its context is lost. Chrome gave the context back about 1.3 s later, and the 3-D board drew again with nothing done by hand (three re-uploads what it holds, from the canvases kept here). A player sees the flat board for a moment, then 3-D again.
  - **Call: shadows stay on**, and no other change was kept for this. Only the leak fix is in, and a `memory()` read-out on `Arcade3d` (geometries, textures, lost) for anyone looking into it on a real device.

### Placing, laid road, the caves' room, the gate, piers and barricades, the board's edge

Asked for: every improvement suggested after the transitions, the small polish included.

- **Where something may go, while placing it.** The rims on buildable hexes are faint as part of the ground (they still show which hexes are buildable where the road clips one). While a tower is picked and nothing chosen, bright rims light every hex it may go on. In Siege and Wild, dashed gold rims light the road it may go on too, which nothing showed before.
  - The table tells the screens it is placing (`building` on the pointer), with or without a hover, so a finger sees it too.
  - The 3-D board paints the bright rims on a sheet over the board, with the ground, and shows it only while placing. A tower stands over its own hex's rim.
  - `buildableOf` in `tower/ground.ts` says where; the game still refuses a build that would close a way.
  - Picking Ryan doesn't light anything: he goes anywhere.
- **Laid road is a branch of the road** (`paintLaidRoad`): smooth ribbons of fresh earth from each laid hex's middle to every road or laid hex beside it, layer by layer with round ends, so they run together like the road. The patches of hex-shaped earth and the timber edging are gone.
- **The flat board's caves have room:** set a little lower and smaller, so they sit whole on the field. In Tower of Ryan the boss's bar moves down below them, on a dark band, so the two no longer overlap.
- **The flat board's gate is a doorway:**
  - the road runs on into it, seen through a shaded arch, not a black one;
  - the portcullis is up in its slot;
  - timber frames the arch, with a torch each side.

  The Original keeps its gate.
- **Walls:**
  - the piers where walls meet are now only a little wider and higher than the wall;
  - a lone wall on the road is drawn as a barricade, with sharpened stakes out of both faces the way the road comes, on both boards.
- **The 3-D board's edge:** a low stone lip round it, open where a road crosses into the caves or under the gate, so the board sits in the land.
- **Tests:** a new one for where something may be built (Classic, and Siege's road).

### One turf, board and land alike (3-D)

Asked for: the board's grass and the grass round it met at a hard edge. It did: the board was a lighter green (#3f7d3c, flecked finely) on darker land (#2f6a33, flecked coarsely, tiled small), so it showed as a bright rectangle. Now the board, the ground past its top and bottom edges, and the land round about are painted by one `turf`:

- the same base colour (`TURF`);
- flecks of grass the same size on the ground whatever each texture's resolution;
- soft light and dark patches a couple of hexes across.

The land's texture is tiled so its pixels to a scene unit match the board's. Measured in a render, the land beside the board and the board's own edge now come out the same colour. What still darkens the ground down the left is the trees' shade, under a sun from that side.

### Where roads meet the caves, and where they are laid or tunnelled

Asked for: better graphics where the caves meet the roads, and where roads are built or tunnelled.

- **The caves.**
  - **3-D:** each road now runs on off the board, over the grass and into its cave. The mouth is timbered like a mine (two posts and a lintel), with a lantern hung each side and rock piled over the tunnel. The purple glow of what is coming lights the floor just inside, where the camera can see it. It used to sit up in the rocks, a strip of grass from the road's end, with a purple glow painted on the board.
  - **Flat board:** the floating purple ovals are now the same timbered cave mouth, small enough for the strip above the first row, with the road running up into it and the letter A, B or C beside it. The Original keeps its portals.
- **Road the waves lay** (Siege and Wild) reads as new road joined on to the old, and is drawn the same in both boards (`paintLaidRoad` in `road.ts`):
  - a lane of packed earth runs out to every road or laid hex beside it;
  - the hex itself is tamped earth;
  - timber edging runs along every side that faces open ground.

  It used to be a loose hex of dirt with gaps round it.
- **Roadworks** (a hex being dug): staked out at its corners with orange flags, the ground broken, and the dashed line between the stakes on the flat board. The 3-D board showed nothing before; now it has the stakes and the broken ground.
- **Tunnels** (Wild's saboteurs): where one goes down and comes up there is a hole in the ground, rimmed with spoil, which fades after 20 seconds. On the flat board a dotted line joins a way down to its way up: the screen pairs each hole it came up by with the nearest one that went down and has no way out yet. The screen keeps these; the game doesn't.


## Wild, the daily run, ascension and playing together, on screen (needs games 0.1.51)

The game half is in open.games (its DESIGN-CHANGES.md). This is what the parlor draws, plays and remembers.

- **Both boards draw everything new.**
  - **Creeps:** saboteurs (a miner with a lamp and shovel), healers (robe, halo, green cross), bridgers (hard hat, plank), gremlins (ears and a sack of gold), splitters (two blobs down a seam) and splitlings, and Ryan's mum (cardigan, curls, handbag).
  - **Underground:** a saboteur is a mound of earth on the move, with dust.
  - **The nemesis** wears a top hat for every time it got through, with its name over it.
  - **Towers:** bait is a wedge of cheese with a FREE sign; a wall is courses of stone. Towers in a combo get a breathing ring of light under them.
  - **Ryan:** gold armour, beard, a crown that has seen better days, a cape, and a hammer that comes down when he hits.
- **Weather:**
  - fog greys the flat board and hazes the far side of the 3-D one;
  - a gold rush glints at the flat board's edges;
  - mum tints it pink;
  - an earthquake shakes both boards.
- **Shared roads:** each seat's side is tinted in its colour on the ground, and yours more brightly on the flat board.
- **Sounds**, made like the rest in `tower/sfx.ts` with no recordings: a crunch for digging, a chime for healing, coins and a cackle for stealing, a wet double pop for a split, a hammer thud, Ryan grumbling (a low voice in a few lumps, its vowel wandering), a rumble, a breath of fog, pouring coins, a doorbell (ding-dong) for mum, arpeggios for a mutator and a cleared level, a hanging question for the draft, a sting when the nemesis is back and a fifth when it's gone, a war horn for a raid. Each has its own cooldown and voice cap, like the others.
- **The table:**
  - a row to pick a mutator when one is on offer (each with what it does);
  - badges for the wave's weather and every mutator in force;
  - the next wave's weather on the Send button;
  - Ryan in the shop (pick him, tap anywhere);
  - shop keys 1 to 8.
- **Rivals:** your own gold and lives in the rail, and a Raid button for each rival still standing (R raids whoever has most lives).
- **Traitor:** a line saying whether you are the traitor. The traitor alone gets "Send runners" (R).
- **Seat names:** words that name seats ("{0} raids {1}", the traitor's reveal) are written with names, through the room's `roomNamed`.
- **The daily run:** a "Today's run" button on the setup screen and a "Daily (date)" preset, by this device's calendar. Posted to a house, runs of the same day land on the same leaderboard, because the rules (and so the board) include the day.
- **Ascension:** the setup screen offers levels up to one past the highest cleared on this device (`tower/climb.ts`, remembered when a game says a level was cleared at wave 30). Call: kept per device, not per account, as best scores are.
- **The engine's event `split` is called `splitter`**, because Skyfire already has a `split` with its own sound.

### Not verified

- **Checked in headless Chrome:** a Wild field set out with every new creep, tower, combo, the nemesis, Ryan, an offer and mutators, drawn by the real flat and 3-D boards, clear, in fog, and as shared roads with two seats: no errors.
- **Not checked:** the new table controls (offer row, raid buttons, badges) are typechecked but not clicked in a browser. The sounds pass the sound tests with a fake context but nobody has listened to them.
- **Builds before and after games 0.1.51.** Everything new in the view is read through `tower/ground.ts` (`wildBuild`, `labelOf`), and the daily run's rules are written in `tower/climb.ts` (a test checks they match the game's own), so the parlor builds and typechecks against the published 0.1.50 as well. With 0.1.50 none of it shows; with 0.1.51 all of it does. Raise the range and lockfile once 0.1.51 is out.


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

## The parlor's leaderboard: everyone, every game

Asked for: "a leaderboard that spans everyone playing whichever game they are playing on this server". The calls made:

- **Who counts.** People, not computer players. A person is the browser's player cookie (the one rooms already use); the name shown is the name they played under, and a name the lobby's name filter would refuse is not counted. Nobody signs up.
- **What counts.**
  - *Table games* (Spades, Palace, every kit game), at any table on the server: house, lobby or link. A finished table records, for each person at it: played, won, and how many people they finished ahead of. Games whose summary doesn't say who won (no order, no winners) aren't counted.
  - *Arcade runs*, sent from the end of a run played on the device. The server plays the run again (the same check the houses' score boards use, now `checkRun` in `scores.ts`) and keeps each person's best per board, a board being the game, its rules and its seats. Watched runs, shared tables' runs, runs with no score, and runs played with no name set aren't sent. Air Hockey (no score to rank) and Zubra Quest (kept on the device) aren't on it.
- **One standing across the lot, in parlor points.** 3 for a table game won, 1 more for every person finished ahead of, and 10 down to 1 for a place in the top ten on any arcade board. Winning counts most; playing a lot counts a little; the arcade is worth as much as a few wins, so neither side drowns the other.
- **Opting out.** "Take me off the leaderboard" on the page hides that player from every list (they're still counted, so coming back loses nothing).
- **Where it is.** `GET /leaders` on the server (`standings.ts`), kept in the sync documents under `standings/…`; a 🏆 Leaderboard link on the front page (shown only where the server has it), and a line on an arcade run's end card when it makes the top ten.
- **Each game's own board.** Asked for next: "each game should have its own individual board too". Every game (Spades, Palace, each kit game, each arcade game that sends runs) has a page of its own: `GET /leaders/game/<id>` on the server, `?leaders=<id>` in the address. A table game's board ranks everyone by games won (ties: who finished ahead of more people), with their win rate; an arcade game's has a board per set of rules, picked from a list. Each shows the top 100 and, past that, where you stand. It's reached from a 🏆 Leaderboard line at the top of the game's setup page ("You're 4th of 23"), from "Full board →" on the main leaderboard, and from a "Choose a game" list there. A game nobody's played yet shows an empty board rather than a missing page.
- **Limits.** 5000 people, 400 kept runs a game; the main page shows the top 100 overall and the top 10 of each game, a game's own board its top 100.
- Delbie's Counter is off the arcade boards too: it's played on a screen of its own that doesn't send runs.

### Not verified

- The server's tests (`test/standings.test.ts`) couldn't be run here: its dependencies weren't installed. The standings logic was run under bun with those modules stubbed, and passed.
- The page in a browser. `LeadersPage.tsx`, `ArcadeTable.tsx` and `scores.ts` were type-checked against the games package; styles were not looked at.

## The leaderboard, for sharing and coming back

Asked for: "keep going with ideas like this to improve the likelihood of someone sharing the game with others and coming back for more". What was built, and the calls made:

- **Race my run.** Every arcade run on the leaderboard has a link, `?race=<game>/<id>`, that opens a page saying who set it and what to beat, then plays the very same game: same rules, same crew, same seed, so everything comes at you as it came at them. Their score is on the end card ("You beat Bo at the very same game"). The end card has "Challenge a friend to beat it" once the run is on the leaderboard: the share sheet where there is one, the clipboard where there isn't. If this run wasn't their best with these rules, the link races their best (and says "my best"). Every row of an arcade board (not your own) has "Race this run". Run ids are new; runs kept before them get one from when and how they were played. A run knocked off the board (more than 400 a game) can't be raced: the page says so and offers the game.
- **"Bo passed you."** On the front page, when you come back: the boards where someone has moved ahead of you since this device last looked (two at most, the biggest fall first), with "Win it back". With no such news, the nearest place to take: "You're 4th at Hearts. 2 more wins to pass Bo for 3rd." The places are remembered on the device (`parlor.leaders.seen`), so a first visit says nothing, and each piece of news is told once. The server answers `GET /leaders/me` with every board you're on and who's just ahead.
- **What it'd take.** A game's setup page says "You're 4th of 23: 2 more wins to pass Bo" (or "top of the board"). For a table game, "wins to pass" is their wins less yours, plus one; ties on wins actually go to who finished ahead of more people, so it can take one fewer.
- **Share a board.** A game's board has "Share this board": "I'm 3rd at Hearts on the parlor's leaderboard. Think you can pass me?", linking to `?leaders=<game>`.

### Not verified

- The Solid end card (`solid/arcade/Sheets.tsx`) couldn't be type-checked here (no Solid types); the change is one button like the share button beside it.
- The server tests for race links and `/leaders/me` were added but not run here; the same paths were run under bun with the rooms module stubbed, and passed. `test/leaders.test.ts` (web) ran and passed.
- No page was looked at in a browser.
- **This week's board.** Every board, overall and each game's, has "All time" and "This week". The week runs Monday 00:00 UTC to Sunday, the same everywhere; on Monday everyone's back to zero, so there's always a board a newcomer can top. Tables count into both; an arcade run is kept on this week's board when it's your best this week, even if it's not your best ever (`standings/arcade-week/<game>`, let go when the week turns). The front page says "A new week on the leaderboard" the first time a device comes back in a new week, to anyone who's on the leaderboard. Runs on this week's board can be raced too. The week is counted in UTC, not the player's own time, so that it's one board for everyone: in New York it turns over on Sunday at 7pm.

## Quality of life: the leaderboard, Tower of Ryan, the parlor

Asked for: every item of a list of fourteen. What was built, and the calls made.

**The leaderboard**
1. *Jump to me.* While your own row is off the screen, a bar along the bottom says your place, with "Jump to me".
2. *A name before your first run.* A run finished with no name set waits on the end card: "Add a name to put this run on the parlor's leaderboard", then it's sent. Only where the parlor has a leaderboard.
3. *Rename yourself everywhere.* "Change my name" at the foot of the leaderboard renames you on everything already on it (tables, all-time and this week's runs), as well as what comes, and saves it as your name here (`POST /leaders/name`).
4. *Remember the last view.* The tab, all time or this week, and the rules picked for each arcade game, are remembered on the device (`parlor.leaders.view`).
5. *Watch the top run.* Every arcade run on the leaderboard has "Watch": it's played again move for move, with its name on the end card. Runs' moves are now kept with them (`standings/log/<game>/<id>`, packed) and let go when a run drops off every board. Runs kept before this have no moves, and say they can't be watched.
6. *Clearer rule names.* A board is called by its preset, then what's been changed from it ("Standard · Three Caves · Lives 3 · 2 seats"); Tower of Ryan's named fields count, since they're chosen on the setup page and not among its rules' fields.

**Tower of Ryan**
7. *Faster.* "▶ 1× / ⏩ 2×" in the rail, and F: twice as fast, alone only (never at a table, never when watching). It goes back to normal by itself while a boss or a nemesis is on the field, and the button says so.
8. *Undo.* "↶ Undo · Arrow · +50" in the rail, and Z: the last thing built, back for all it cost (open.games 0.1.53's `undo`: no wave started since, nothing hit, whole). The button is there only while it would work.
9. *Pick up where you left off.* A run is kept on the device every five seconds, when the page is hidden, and when it's left; once it's over it's let go. The setup page offers "Continue your run (wave N)" (or "Let it go"); it's played up to where it was before the first frame, then it's yours. Calls: one run is kept, the latest, so starting a new one past wave 1 replaces it; it's kept a week; the end card's tally counts only what came after picking it up; a long run takes a moment to play up to.
10. *Keys.* The keys were there (1–8, U, S, Space, M, B, R, P/Esc); now also Z and F, and "?" (or the ⌨ button, where there's a mouse) shows the list.
11. *Range before placing.* A mouse already showed it on hover. On a touchscreen the first tap on a hex now shows the tower there and its reach; a second tap on the same hex builds it, another hex moves it. Walls and spikes (no reach) still go down with one tap.

**Around the parlor**
12. *Play again with the same people.* At a family table's end, "🔁 Play again with the same people" opens a new table with the same game, rules, seats and settings; everyone still on the old table is told ("Ann started the next game with everyone. Join them") and joins with a tap. Only someone who sat at the table can start it; the first one started is everyone's (`/rematch/<table>` on the server, rematch.ts). The new table isn't added to a house's list of tables.
13. *Fewer taps to start.* "▶ Play again" beside the game played last on the front page: an arcade game or a card game of the kit starts at once with the rules (and players) it was played with last; leaving goes to its setup page. Spades, Palace and the rest go to their setup page as before.
14. *Offline and loading.* The leaderboard says when you're offline, and comes back by itself once you're online; when the server doesn't answer, it says so with "Try again". A race link offline says the same, and waits. "Watch" says it's fetching the moves.

### Not verified

- Nothing was looked at in a browser, including the touch double-tap and the rematch bar's place over each game's end sheet.
- The server's new paths (rematch, names, kept moves, board names) were run under bun with the rooms module stubbed, and passed; its vitest tests couldn't run here.
- RoomTable.tsx and the Solid end card couldn't be type-checked here (no types for the rooms kit or Solid); the rest of the web changes were.

## Coming back: the hall of fame, crowns, "Bo passed you" on your phone, days in a row

Asked for: "what else keep going". Picked from the ideas not yet built, for coming back:

- **Hall of fame.** When a week ends, its board is kept: the top three overall and each game's best (an arcade game's busiest board). The last twelve weeks are kept; the leaderboard's Overall tab shows the latest four under "🏛️ Hall of fame". It's done by whatever comes first in the new week (a page asking, a table finishing, a run sent in), before anything of the new week is written over the old.
- **Crowns.** Last week's winner overall, and each game's, wear a 👑 by their name on every board all this week. Player ids stay on the server: a page gets names and crowns only.
- **"Bo passed you", on your phone.** Whoever passes someone on a board (a table game won, an arcade run kept) sends that someone a notice, if they've turned notifications on: "🏆 Bo passed you at Tower of Ryan. You're 4th now. Race their run and take it back?", which opens the race (for a table game, the game's board). Only the one passed directly, only someone who was ahead before, and at most one notice every six hours a person. "Get a buzz when someone passes you" is at the foot of the leaderboard (the parlor's notifications, as for challenges).
- **Daily boards named.** Tower of Ryan's daily run already has a board of its own each day; it's now called "Daily · 2026-12-07".
- **Days in a row.** The front page says "🔥 4 days in a row at the parlor. Play anything today to make it 5." when there's a streak of two or more and today isn't played yet. Any game counts; it's kept on the device, by its own calendar.

### Not verified

- The server's new parts ran under bun with the rooms module stubbed (and its tests were added); no notice was sent to a real phone.
- Nothing was looked at in a browser.

## Copyright, and the Android app

Asked for: "add the copyright notice to the parlor then start wrapping it with bubblewrap".

- **Copyright.** `LICENSE` at the root: all rights reserved to Mikey Nichols, no licence granted to copy, change, publish or sell. Left out of it, under their own licences: `packages/wasm` (GPL-2.0-or-later, because of the Doom engine), the MIT `@journey-to-code` packages from open.games, and other third-party packages. The root `package.json` points at it. The front page's footer said "Open source on GitHub"; it now says "Source on GitHub", since it no longer is.
- **The Android app is a Trusted Web Activity** (`android/`): the live site, full-screen in Chrome's engine. Bubblewrap couldn't run here (no network), so what's committed is what it builds from: `twa-manifest.json`, `configure.mjs` to point it at the parlor's address, and the steps in `android/README.md`. Calls made:
  - Package `dev.mnix.parlor` (from mnix.dev, the site in the footer). It can be changed with `configure.mjs --package` until the first upload to Google Play, never after.
  - The address is left as `YOUR-PARLOR-DOMAIN`: the repository doesn't say where the parlor is deployed, and the app is tied to it for good.
  - Notifications on (the parlor's web push, through Chrome); three shortcuts on a long press of the icon: Tower of Ryan, open tables, the leaderboard; orientation left to each game.
  - The signing key is made on your machine and never committed.
- **The site vouches for the app:** `/.well-known/assetlinks.json` (server `android.ts`), from `CARDROOM_ANDROID_PACKAGE` and `CARDROOM_ANDROID_FINGERPRINTS`; a 404 until both are set.
- **The web manifest:** an `id`, the icons split into `any`, `maskable` and a new `monochrome` one (the spade alone, for Android 13's themed icons), categories, and the shortcuts.
## Shapestorm in the parlor (step 1 of 4)

Asked for: a game like Geometry Wars built from Shitstorm's engine, made for playing together, called Shapestorm. The game is open.games 0.1.54's `shapestorm`; this is its screen and controls. Step 1 is the game alone (and with computer pilots); co-op at live tables, Overflow versus and the full neon look come next.

- **Controls** (`arcade/controls.ts`, `shapestormControls`): WASD moves and the arrow keys aim; a mouse aims from your ship at the pointer, firing while the button's held (or always, with autofire on); on a touch screen the left half of the field is a move pad and the right half an aim pad, each from wherever the thumb goes down. Aiming is firing. Space, X or B, or the Bomb button, for a bomb. A controller (gamepad) is left for the co-op step, where couch play needs it.
- **The screen** (`arcade/shapes/paint.ts`) is its own, not Shitstorm's: a dark arena under a grid of light that bends towards the wells and ripples out from what blows up, glowing outlines for the ships and shapes, sparks, rings, floating points, and the thumb pads drawn where a thumb is down. The glow is two strokes with "lighter" blending, not canvas shadows, which are slow on phones. Motion turned off (or reduced) stops the sparks and the shake.
- **On the shelf** with the other arcade games, with its own little screen on its tile; its runs go on the leaderboard and can be raced and watched like the rest, and the setup page offers to watch the computer play it.
- Needs games 0.1.54 published, then `@journey-to-code/games` raised to `^0.1.54`.

### Shapestorm step 2: together, at a table and on the sofa

- **At a table on the server.** Shapestorm is played live like Shitstorm: the server flies the one real game and every page at the table is told each tick's controls (`flight.ts`'s `FLIGHT_GAMES`, and the web's `LIVE_ARCADE`). So it can be opened from the lobby, a house or a link, with computer pilots in the empty seats.
- **Flying together** is the game's (open.games): one multiplier for the crew, and a wreck a crewmate can bring back. The screen draws the wreck faint inside a dashed circle, filling in as a crewmate stays beside it.
- **Controllers.** Shapestorm takes a gamepad: the left stick moves, the right stick aims and fires, a bumper, a trigger or A bombs. The first controller is yours alongside the keys and the screen. **Couch co-op:** playing here with a crew, each controller after the first flies the next ship, from the moment it's touched; ships with no controller are computer pilots. A controller lying on the sofa untouched isn't counted as a pilot.
- Not yet: a live table with controllers at more than one seat on one device; at a table, each device flies its own seat.

### Shapestorm steps 3 and 4: Overflow on screen, and the look

- **Overflow on one screen:** your arena is drawn big, the others small along the top (their ship, what's after them, their score, or "Out"), so a phone in portrait still has a full-size arena to play in. A pack sent at you flashes "Incoming!"; one you send says how many. At a table each device draws its own seat's arena big.
- **The look:** a light trail behind each ship and sparks off its tail as it moves, a ring closing in on each shape as it warps in, invaders as orange arrowheads pointing the way they're coming, the corners of the arena darkened, and your multiplier popping in the corner as it goes up.
- **Kept quick:** the screen watches its own frame rate (Tower of Ryan's `FrameWatch`) and, on a device that can't keep up, halves the grid, then stops it bending and drops the trails, and draws fewer sparks; it takes them back when frames come quickly again. Motion turned off stops the sparks, trails and shake.

### Shapestorm: more passes on the look

Asked for: "more passes to improve the visuals". Looked at frames from the real game and screen (computer pilots, early, busy and late, with a well, and with a crew), and changed what they showed:

- **Glow.** The lines were thin and flat. A bloom pass now lays a shrunken, softened copy of the frame back over itself, so everything bright glows into the dark around it. It's done with two small canvases and the browser's own smoothing (no canvas filters, which not every browser has), only at full quality.
- **Shapes read as things,** not just outlines: a faint fill inside each, a brighter inner square on a splitter, and shards that twinkle now and then.
- **Blasts:** sparks are streaks along the way they fly instead of dots, with a hot flash at the middle (small for a shape, big for a well, a burst or a lost ship).
- **Ships:** a flame from the engine while moving, on top of the trail; shots have a hot white head.
- **Wells** show what they do: motes wheeling in towards the middle.
- **Calmer:** the floor is a deep blue at the middle fading to black, the grid fainter (the glow brightens it), and the floating points smaller and shorter-lived, the big ones lasting longest.

### Shapestorm: its own sound, phone buzzes, and aim assist

Asked for: the first three of a list of enhancements, gone through extensively: its own sound, phone vibration, and aim assist on touch.

**Sound** (`arcade/shapes/sound.ts`, `arcade/shapes/music.ts`). Shapestorm was using the arcade's shared blips. Now everything is its own, made on the spot with the Web Audio API (nothing to fetch, so it works offline), under the table's sound switch:

- **Music** made as it plays: a driving synth loop in A minor (Am, F, C, G) that builds with the level (the kick from the start, the bass line at level 2, hi-hats at 3, a pad at 4, faster hats at 5, a lead at 6) and gets a little quicker every level, 121 to 152 beats a minute. The bass's filter opens with how close the danger is to your ship (a well counts four), so a crowded moment sounds harder. Losing a ship drops it out for a bar. It's scheduled a fifth of a second ahead on the audio clock so the beat holds however busy the page, stops while paused, and picks up on a bar after the tab's been hidden.
- **Sounds**, all through one compressor so thirty blasts in a second get louder without breaking up: a soft zap for your shots (a few a second at most, whatever the fire rate); a thump and crackle for each shape, quieter for a crewmate's; a gulp when a well swallows something; a deep drop and roar when a well goes or bursts; a long crash with everything falling away when you lose a ship; a rush and white-out for a bomb; calls for a new level, an extra, a rescue, a win; and in Overflow a two-tone alarm for a pack sent at you and a whoosh for one you send. Blasts are placed left to right in the speakers by where they happened.
- **The shards play a tune:** each one picked up is the next note up a pentatonic scale from your multiplier, so stacking them climbs, and the run starts lower again when it's halved.
- **Checked** by recording everything through the browser (every sound, the music at five levels, and thirty blasts at once): nothing clips (the loudest peak is 0.7), every sound is there, and the music grows layer by layer.

**Buzzes** on a phone, under the parlor's vibration setting: a long heavy one when you lose a ship, two knocks for a bomb, a jolt when a well goes, a pattern for a pack sent at you, a little one when you're rescued or get an extra, and the faintest tick when a shape is about to land on you (no more than one every 0.7 seconds).

**Aim assist** (`assistAim` in `arcade/controls.ts`): with a thumb or a controller, a shape within 12° of where you're aiming (and within 3,600 of your ship) bends the aim onto it, fully within 6° and less further out; of two the same way off, the nearer. Never with the keys or a mouse, which can be exact. It's on unless turned off on the setup page ("Aim assist"). It only changes what the controls send, so the game and the computer pilots know nothing of it and recorded runs play back the same. The screen's ship and shapes are handed to the controls each frame for it.

## Shapestorm: drawing the new shapes, the boss and power-ups, and a first-flight coach

- **New shapes are drawn as their own outlines**: the snake's head is an arrowhead and its tail a chain of rings; the mine-layer a turning double hexagon; mines blinking spiked stars; the guard a ring with a bright arc for its shield, facing where the engine says it faces.
- **The boss** is eight petals round a core: tucked in while shut, spread with a pulsing yellow heart while open, its health as a red arc round it. Its arrival shrinks a red ring onto it, drops the music and buzzes; its fall is the biggest burst in the game.
- **Power-ups** bob and turn, with a letter for what they are (R, S, B, ◎). A ship with one working gets a ring in the power's colour and an arc for the seconds left, blinking for the last two.
- **Sounds**: clang (shots off shields, shells and tails, rate-limited), boss arrival drone and siren, boss-down blast and run up the scale, volley, glint for a power-up arriving, a rising chord for taking one, a blip when it runs out.
- **First-flight coach**: on your first solo Shapestorm, four short tips (move, fire, collect shards, bombs) step forward as you do each thing, with a Skip. It never shows when watching, replaying, streaming or at a table, and only once per device; "Show me the controls again" on the setup screen brings it back. Decided tips by doing, not a separate tutorial level, so a new player is flying from the first second.

## Shapestorm: Pacifism and the daily run on screen

- **Gates** are two orange posts with a shimmering dashed yellow beam between them, turning as the engine turns them. Setting one off sends a yellow wave out to the edge of its blast, with a rushing sweep and a chord that climbs with how many it took; a big catch (six or more) buzzes.
- **The daily run** is offered on Shapestorm's setup as "Today's run", as Tower of Ryan's is, with its own streak and today's best kept on this device (`arcade.shapestormDays`); the end of a daily run says whether it beat the day's best and how long the streak is.
- The first-flight coach isn't shown in Pacifism (its tips are about firing and bombs).

## Shapestorm: feats

Fifteen feats, kept on this device as Tower of Ryan's are, so there's always a next goal: levels 5, 10 and 15; ×99; a million and ten million in a run; a boss, three bosses; level 5 without a bomb; five power-ups in a run; ten caught by one gate; level 5 in Pacifism; bringing a crewmate back; winning Overflow; 100,000 in a daily run. They're counted only from what the screen is told (no engine change), only for the pilot at this screen, and not while watching, replaying or streaming. The end of a run lists new feats and the closest next one; the setup line shows how many are done. Decided: "bringing a crewmate back" counts for every pilot flying when the rescue lands, since the engine doesn't say who stood by the wreck.

## Shapestorm: choosing a ship

- A **Ship** choice on Shapestorm's setup (Arrow, Dart, Hammer, Comet), remembered on this device, with a line on what the chosen one does. Computer players in your crew fly the other ships in turn, so a crew shows them off.
- Decided: the ships go into the rules as flown (`ships`), so **each ship has its own bests and house boards**: a Hammer run isn't ranked against a Dart's. The rules picker still shows the preset you chose, since the ship is picked apart from it, and the rules kept for next time don't carry it.
- Each ship has its own outline: the Dart a long needle, the Hammer a broad blunt wedge, the Comet a round head with a split tail. A Hammer's heavier shots are fat slugs.

## Shapestorm: your own ship at a live table, and the daily board

- **Live tables**: each person flies the ship chosen on their own device: it goes in with their controls in the game's opening two seconds (games 0.1.59), so everyone at the table sees the same thing. The computer players at a table fly the other ships, as in a crew.
- **The daily run is one board for the whole parlor**, whichever ship each pilot flies: the ship goes in with the controls rather than the rules, so every daily run's rules are the same. With the daily run picked, the setup page shows today's top five from the parlor's leaderboard, your own place if you're further down, and how many have flown it.
- **The leaderboard keeps every board's top ten**, however full it is. Before, it kept the 400 best runs of a game across all its boards, so a daily board's scores (small next to a long Standard run) could be pushed off as soon as they were sent. Daily boards are let go a fortnight after their day.
- A ship changed at the start flashes, with its name over it.

## Shapestorm: drawing the Hydra and the Lance

- **The Hydra** is a pulsing spiked star round an orange core, with fewer spikes each time it breaks; breaking is a big orange burst with a buzz.
- **The Lance** is a heavy ring round a turning hexagon and a yellow core. Its beam is a flickering dashed red line while it aims (with a rising whine), and a blazing red-and-white bar while it sweeps (a searing buzz held for the sweep, a shake and a buzz on the phone).

## Shapestorm on a phone

A film of the game at a phone's width (390 points, two pixels each) with a crew of three and both new bosses showed three things in the way:

- **Shapes warping in drew rings up to three times their size**, growing outward over and over: at level 15 a new wave filled a phone screen with overlapping circles. The ring now closes in on where the shape will land (from just under twice its size), brighter as it lands, and fainter still on a small screen.
- **The thumb pads hid what was under them**: their rings and knobs are fainter and the knob smaller, so shapes under a thumb show round it.
- **The multiplier sat under the right thumb** (bottom right). Once the pads have been used it pops in the top right instead.

Also measured, with the computer's processor slowed fourfold and no graphics chip (so slower than a real phone's drawing): a busy level-15 frame takes about 48 ms at full effects, and the screen already steps its effects down when frames come slowly, to about 26 ms and then 24 ms. That stepping-down is what a slow phone will lean on; nothing further was changed for it without a real phone to measure on.

## Shapestorm: paint jobs

Feats now unlock paint jobs for your own ship, its trail and its shots: Ice (level 5), Ember (a boss), Violet (five power-ups), Ghost (level 5 without a bomb), Jade (level 5 in Pacifism), Gold (a million), Crimson (three bosses) and Rainbow (ten million), which turns through every colour. Picked on the setup page under the ship, with what's still to unlock and how; the end of a run says when one has been unlocked. Decided: a paint job shows on your own screen only. At a table everyone else still sees you in your seat's colour, which is how they tell the ships apart.

## Arcade runs count when they're left part-way

Reported: Tower of Ryan's score wasn't kept, and in other games a run left early didn't count. A run only counted once the game said it was over. Left before then, by the Leave button, by going back or by closing the page, it was never a best on the device, never went on the leaderboard or to the house, and the name to put it under was never asked for. Tower of Ryan runs are long, so most were left part-way (kept only to carry on later).

- **The server takes a run that was left** (`left: true` with the run): it plays the run back to where it was left and keeps the score it had earned there, marked "left early" after how far it got. Leaving can't earn more than playing on would, so there's nothing to gain by it, and the score is still checked move by move.
- **The pause sheet has "End the run here"**: the run ends where it is, the end card ("Run ended") shows the score, the best, the feats and the daily run as a finished one would, and asks for a name for the leaderboard if there isn't one yet.
- **Leaving part-way counts it too, quietly**: as a best on the device, and on the leaderboard and the house's board where there's a name. On closing the page it's sent so it outlives the page, where the run is small enough to (most are). Tower of Ryan still keeps the run to carry on later as well; carried on and finished, the finished run counts as usual.
- Not counted: a run of under five seconds or with no score, a run watched or played back, and a shared table's.

## Wizard Pinball

Asked for: "a pinball wizard game". An original wizard-themed table from games 0.1.61, played at the arcade table with a screen of its own (`arcade/pinball/`).

- **Drawn from the engine's own layout** (`PINBALL_TABLE`), so the walls drawn are the walls the ball hits. A night-sky playfield with a crescent moon and rune circles round the bumpers and the cauldron; walls as rails of light (rubber pale and thick, slingshots orange, the plunger lane's gate blue). What doesn't move is drawn once a size to a canvas of its own.
- **What lights**: bumpers flash white when they fire, slingshots when they kick, top lanes green when lit (the skill shot's lane flashes blue), targets as gold plates that drop leaving their letter lit, the cauldron glowing and bubbling, "MULTIBALL" or "JACKPOT" under it when it's worth one. Flippers are in the colour of the player up.
- **The score on the apron** under the flippers, where a real machine has its display, with the ball, the bonus multiplier and the other players' scores. Decided after the first look: up in the corner it covered the left orbit lane and hid the ball there.
- **Controls**: Z, the left arrow or the left Shift for the left flipper; /, the right arrow or the right Shift for the right (the table tells the two Shifts apart for pinball only); Space or the down arrow held to pull the plunger; X and . to nudge. On a touch screen each half of the screen is a flipper, any finger is the plunger while a ball waits on it, and a flick up nudges. A controller's shoulder buttons and triggers flip, A launches, the stick pushed hard nudges.
- **Friends take turns here**: with more than one player the others are computer players, or (a switch on the setup page) friends on this device taking turns at the same controls, a ball each, as at a real machine.
- **Sounds** made on the spot through Shapestorm's pieces: a solenoid's clack for a flipper, a pop and a ring for a bumper, a ding a lane, a note up the scale for each WIZARD letter, a fanfare for WIZARD spelt, a bubbling gulp for the cauldron, an eerie little tune for multiball, bells for a jackpot, a buzzer for the tilt. Buzzes on the phone for a hard hit, the tilt, multiball and a jackpot.
- Listed with the other arcade games: the home page's little screen for it, the games the `<card-room>` widget can deal (regenerated), watchable (watch the computer play), and drawn flat on purpose (no 3-D scene).

## Iceberg Ahead! in 3-D

Asked for, after Wizard Pinball looked flat and empty: a tilted 3-D table, ramps and more shots, and the Titanic (games 0.1.62 has the table).

- **Drawn in three dimensions** (`arcade/pinball/scene.ts`, three.js, loaded only when the game is opened): the table seen from the player's end, as real pinball video games do. Night sea for a playfield, the Titanic steaming across the middle with her four funnels and lit portholes, the iceberg off her bow, a big gold ICEBERG AHEAD! over the flippers. Wooden cabinet sides and a chrome lockdown bar, chrome guides, white rubber, orange plastic slingshots, ice floes for pop bumpers (translucent, flaring when they fire), gold ICEBERG drop targets that sink into the playfield, lamp inserts (S-O-S, the ramps' arrows, a ring round the breach, the water level, the bonus multiplier) that light, a spinner that turns, a mirror-steel ball with a soft shadow.
- **The ramps** are narrow plastic channels on chrome wireforms, ice blue on the left and red on the right, coming back round the outside over the orbit lanes. Decided after the first look: as fat clear tubes they hid half the table, and coming down the middle they covered the targets.
- **The camera** is steeper on a tall screen (a phone held upright) and lower on a wide one, then as close as it can be with all of the table in view under the score display. A narrow fixed view either cut the table's sides off on a phone or left it small.
- **The score display** across the top is amber dot-matrix, as a real machine's is: the score, the ball, the bonus multiplier and the water; the banner ("SINK THE TITANIC!") takes its place. The words for what just happened are drawn where it happened on the 3-D table.
- **Without WebGL**, or until three.js has loaded, the table is drawn flat as before (now as Iceberg Ahead!).
- Sounds for the new shots: the spinner's run of ticks, a rumble up a ramp, a ship's horn off the end (deeper for a combo), and for the ship going down, a groan of steel, a long horn and a splash.

## Iceberg Ahead!'s look is the host's to change

- The table has four themes: the Titanic's (the default), the Wizard's Tower, Deep Space and Neon
  Night. A host picks one under Tuning in the admin panel (as "Iceberg Ahead!: the table's look"),
  and can then change its words (the title, the target word, the ship, the multiball's name) and
  ten colours, each with a colour picker, or leave each as the theme has it.
- The game's own words stay the Titanic's; the parlor says them in the theme's (themedWords), so
  results, banners and the target letters follow the theme without the engine knowing of it.
- Tunables gained a colour shape (#rrggbb) for this; the admin form shows it as a colour picker.
- Promoting writes packages/web/src/arcade/pinball/theme.json, which the table reads before what's
  saved.

## Moments at the table, and the computer players have a word about them

Asked for: make the games more fun with shared features, table sports and board & dice games first.

- Every table sport and board or dice game marks its moments now (games 0.1.64: a strike, a hole in
  one, a Yacht, checkmate, down a snake), and the table makes something of each (kit/MomentShow.tsx):
  a small one is a word at the top for a second and a half; a big one a gold banner that pops in;
  one to remember a bigger banner with confetti and the winning fanfare. A bad one (a gutter ball, a
  snake, a bust) is a groan in grey. Who it was is under it ("You" for you). Only what happens with
  the table open is shown: nothing from before it opened.
- On a green, a lane or a table, the moment waits for the ball to stop rolling (the table's `shown`
  view already does). Bowling's moments are its callout under the ball, as they always were; the
  callout now says the bigger ones in the game's words (DOUBLE!, TURKEY! 🦃, THE 7-10, PICKED UP!), and
  the banner stays out of bowling, so nothing is said twice.
- Computer players talk about moments (games 0.1.64, `reactToMoment`): the one whose moment it was
  crows or groans, and another cheers or ribs them. The bigger the moment, the likelier; on a green
  they wait for the ball to stop. It's in the chat bubbles they already had for hello and the end,
  at a table in the browser and at a table on the server alike (games.ts, `talk.react`).
- Wins in a row and your record were there already (record.ts): nothing new was needed for streaks.
## Draw & Guess: a sketchbook, its drawings played back, and more to it

Asked for: record the drawings, and make it look better and more fun. Asked which: a playback after
each drawing and a gallery at the end; hints, "so close!", reactions and better tools; a sketchbook look.

- The page is a sketchbook's (word/ink.ts): warm paper with a little grain, ruled faintly with a
  margin, a spiral binding along the top; the table is a wooden desk. Ink is on a layer of its own
  over the paper, so the rubber rubs ink out back to the paper (and not to white), and a fill flows up
  to the lines. Lines are smoothed through every point the screen saw (coalesced pointer events), a
  long jump drawn straight so a quick corner stays a corner.
- Tools in a tray under the page: a pen, the paint pot and the rubber; sixteen colours (white is a
  paint again: the rubber is a pen of its own, so old drawings that rubbed out with white look as
  they did); four widths.
- A reaction at most every quarter of a second from one device (and the game caps each seat at
  twenty a drawing).
- After each drawing it's played back, stroke by stroke at the speed it was drawn (each stroke
  says how long it took; a fill is a moment, and there's a breath between strokes; a slow drawing is
  sped up to fit in twelve seconds), with the result: "Again", "Keep the picture"
  (a 1000-pixel PNG), and reactions now it's out. Someone who'd rather less motion sees it finished.
- At the end, the gallery: every drawing, pinned up a little crooked, with what it was, who drew
  it, who got it and the reactions; one tapped is played back big, to play again or keep.
- Reactions thrown fly up off the page and fade; only ones thrown after the drawing was first seen fly.
- "So close!" shows to the guesser in a pill under the word; hint letters land in the tiles.
- Draw for fun (the sketchbook on your own) and Pass the Picture get the new page and tools too;
  Draw for fun can play its drawing back.
## Controllers at the arcade, with their buttons mapped

- Every game played at the arcade table (Shitstorm, Shapestorm, Iceberg Ahead!, Chip Stack, Tower
  of Ryan) takes a controller. Each game's setup screen has "Playing with a controller? Set its
  buttons": every move with its button, "Change" to press the one you want (Escape or eight seconds
  without a press cancels), and "Back to the usual buttons". Mappings are kept in this browser, one
  per game.
- A controller's buttons are held down as the keys the game already answers to (pad.ts), so the
  games' controls didn't change. Shapestorm's sticks stay sticks (the mapping only says which stick
  moves and which aims; giving one move the other's stick swaps them), and its second to fourth
  controllers use the same mapping.
- Start pauses, or once a game is over plays again, in every game.
- A button given to a move is taken from whatever move had it, so one button never does two things.
- Tower of Ryan: the d-pad or stick moves a cursor over the field (the first press shows it where
  it is), the shoulders go through the shop, A builds what's picked or picks out the tower there
  (with a controller, A builds straight away, as a mouse click does: the cursor has already shown
  where it would go and what it'd reach), B puts it down, X upgrades, Y sells, RT sends the next
  wave, LT undoes, Back raids, the left stick's press is the blizzard. A held direction repeats.
- Chip Stack: up and down (or the shoulders) go through the shop, picked out in gold and kept in
  sight; Y buys it.
- Air Hockey: a mallet on the stick, as far as a held key moves it in a tick at full tilt. The
  first controller moved takes the near end, the next the far end; the far end's player faces the
  other way, so their stick is turned round to match.
- Zubra Quest: the d-pad or stick walks (and goes up and down the title's list, repeating when
  held), A and B are the game's A and B, Y or RB changes tool, Start begins or pauses.
- Pink Slips is its own game in a frame and knows only keys: the parlor presses the controller's
  buttons into the frame as the keys they're mapped to (RT gas, LT brake or clutch, the shoulders
  shift, X nitrous, A picks, B goes back). Its mapping is behind a 🎮 button in its top bar, as it
  has no setup screen.
- Delbie's Counter is forms: the shoulders (or d-pad left and right) go from one thing on the
  screen to the next, into the components' shadow roots and only within a dialog when one's open;
  A presses a button, tab or choice, or is Enter on anything else; the arrows go to what has the
  focus (a list, a choice); B is Escape. A number field (the change to hand back, a count) is dialled:
  up and down a dollar, left and right a cent.
- A field that wants words (a part's name at the counter, a name for the leaderboard) brings up a
  keyboard on the screen when a controller presses A on it: the d-pad moves round it, A types, B
  rubs out (and with nothing left puts it away), Done puts it away and sends the field's form (so
  "Put me on it" goes at once). The first letter of an empty field is a capital, as on a phone.
  It's only for a controller: only a controller's A brings it up (a tap, a click or a key on a
  field never does), and it goes the moment a real keyboard is typed on (the key still types) or
  the screen is touched or clicked anywhere but on it; while it's up its keys can be tapped. It draws itself (not from the stylesheet), so it looks the same
  inside a component or a dialog; with a dialog open it goes inside it, so the dialog doesn't shut
  it out. The shoulders finish with the field and go on to the next thing.
- On a plain button, or a field for words with no list to it, the d-pad goes between things, so
  the d-pad alone gets round a form; in a list, a choice or a combobox the arrows are its own.
- When an arcade game is paused or over, a controller also works the card on the screen, as it
  works the counter: its buttons, and the name for the leaderboard on that keyboard. That card's
  buttons are the ones every other screen has (set in any table's ⚙︎ sheet). Start doesn't start
  the next game while a name is being typed there.
- A controller works every screen now, not only the arcade's (arcade/PadAnywhere.tsx, mounted once
  for the whole app): the card, board, word, sport and field tables, the menus and setup screens.
  The bumpers go on to the next thing and back; A presses (plays a card, taps a cell, shoots, picks);
  B goes back (closes a sheet); the d-pad goes to whatever has the focus as the keyboard's arrows
  would, so it walks a board's cells and aims a shot (up and down the power), and on a plain button
  it goes to the nearest thing that way on the screen. Text fields bring up the keyboard on the
  screen. Its buttons can be changed in the ⚙︎ sheet at any table.
- Two marks on a page help it: `data-pad-arrows` on something whose arrows are its own (a board's
  grid), and `data-pad-home` on where the controller starts when nothing has the focus: the board,
  the stage to aim on, your hand of cards, the word game's keyboard.
- An arcade game, Zubra Quest, Air Hockey, Pink Slips and Delbie's Counter read the controller
  themselves, and claim it while they're open (pad.ts, `claimPad`), so the two never both act.
- Nothing is polled until a controller is plugged in.
## Shapestorm's multiplier on the bar is a number

- The bar over the game drew Shapestorm's multiplier as a dot for each step (its stat is "mult",
  not "multiplier", so it wasn't taken for one), which at ×40 ran far past the edge. It's ×N now,
  like Shitstorm's. And any stat past 8 is drawn as a number rather than dots, and a row of dots
  can't grow past its cell, so the same can't happen to another game's stat.

## Draw & Guess: the playback no longer starts over

Reported: the replay "repeats strangely". It started over every time the table changed at all: the
table hands over a fresh copy of the same strokes with every move anyone makes (a reaction thrown,
someone pressing "Next drawing"), and the playback started again on each new copy. It now starts
again only when the drawing itself is different, or when "Again" is pressed.
