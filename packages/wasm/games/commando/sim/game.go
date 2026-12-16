// Package sim is Parlor Commando's game: everything that decides what happens, and nothing that
// draws it or plays it. A game is a seed and, for each tic (a sixtieth of a second), one byte of
// input per player. The same seed and the same bytes make the same game on every device, which is
// what lets two players share one through a room, and a run be replayed or checked.
//
// To keep that true, the code here keeps some rules (see claude/run-and-gun-go.md):
//
//   - Whole numbers only. Positions and speeds are in 256ths of a pixel (Scale).
//   - Its own random numbers (Rnd), from the seed. No math/rand, no clock, no goroutines.
//   - No maps, whose order Go shuffles.
//   - The whole game is one value of fixed-size arrays and int32s (Game), with no pointers or
//     slices in it: saving it is copying its bytes, and its hash is a hash of those bytes.
//   - Nothing is allocated in a step.
//
// A run is stage after stage, each made from the seed and the stage's number (level.go), each hotter
// than the last (heat.go), each ending in a boss (boss.go). The stages go through ten places in
// turn (places.go), each with enemies of its own. There is no last stage.
package sim

import "unsafe"

// Version changes whenever a step would play out differently, so a replay knows it is stale.
const Version = 6

const (
	// Scale is how many units make a pixel.
	Scale = 256
	// Tile is a tile's size in pixels.
	Tile = 16
	// The play field, in pixels.
	ScreenW = 480
	ScreenH = 270
	// A stage, in tiles. The last screen of it is the boss's arena.
	LevelW = 320
	LevelH = 17

	MaxPlayers = 2
	MaxShots   = 64
	MaxEShots  = 96
	MaxThings  = 160
	MaxEvents  = 64
)

// What a tile is.
const (
	Empty = 0
	// Solid can't be passed from any side.
	Solid = 1
	// Walkway is stood on from above, jumped up through, and dropped through with down and jump.
	Walkway = 2
)

// The bits of a player's input byte.
const (
	Left  = 1
	Right = 2
	Up    = 4
	Down  = 8
	Jump  = 16
	Fire  = 32
	// Hold keeps the player standing still while they aim.
	Hold = 64
	// Special is the dash: a short burst the way you face, through anything that would hurt.
	Special = 128
)

// What the game is doing.
const (
	Playing = 0
	// Over: nobody has a life left.
	Over = 1
	// Cleared: the stage's boss is down; the next stage starts when Wait runs out.
	Cleared = 2
)

// Aims, counted round from straight ahead: the direction a shot goes.
const (
	AimE  = 0
	AimNE = 1
	AimN  = 2
	AimNW = 3
	AimW  = 4
	AimSW = 5
	AimS  = 6
	AimSE = 7
)

// Poses, for drawing.
const (
	Stand = 0
	Run   = 1
	Air   = 2
	Prone = 3
	Dead  = 4
)

// Weapons. The letters on the capsules are sizes: Small, Medium, Large and Freaking huge.
const (
	Pistol = 0
	// Small: little rounds, very fast.
	GunS = 1
	// Medium: three at a time, in a fan.
	GunM = 2
	// Large: a heavy round that goes through what it hits.
	GunL = 3
	// Freaking huge: one great slow shell that blows up.
	GunF = 4
	// Heart is not a weapon: a capsule can hold health instead.
	Heart = 5
)

// Movement, in units a tic.
const (
	gravity  = 90   // 0.35 px
	maxFall  = 1792 // 7 px
	runSpeed = 448  // 1.75 px
	jumpV    = 1536 // 6 px: about 48 px high, 56 px across
	jumpCut  = 512  // let go of jump and the climb slows to 2 px
	halfW    = 6 * Scale
	standH   = 32 * Scale
	proneH   = 16 * Scale

	respawn  = 90  // tics dead before coming back
	shielded = 120 // tics a player can't be hurt after coming back
	hurtFor  = 60  // and after being hit
	dropTics = 12  // tics a player falls through walkways after dropping
	lives    = 3
	hearts   = 3

	// A little grace, so jumps land the way they were meant: for this many tics after walking off
	// an edge you can still jump, and a jump pressed this many tics before landing still happens.
	coyoteTics = 6
	bufferTics = 6

	// The dash: how fast, how long, and how long before the next. One to a jump in the air.
	dashSpeed = 1024 // 4 px
	dashTics  = 13
	dashEvery = 42

	// Kills one after another build a combo, up to five times the score; it lapses after this long.
	comboTics = 150
	comboMost = 5
	// A life for every so many points.
	lifeEvery = 20000
	mostLives = 9
	// What clearing a stage unhurt is worth, and the time under which there is a bonus for speed.
	flawless = 2000
	parTics  = 6000
	between  = 180 // tics between a boss going down and the next stage
)

// Kinds of event, for sound and for the page. X and Y are where, in pixels, when it has a where.
const (
	EvShot      = 1  // a: player, b: weapon
	EvJump      = 2  // a: player
	EvLand      = 3  // a: player
	EvSpark     = 4  // a shot ended on a wall
	EvHit       = 5  // a: the kind of thing hit
	EvDestroyed = 6  // a: the kind of thing, and above its low eight bits which look it had; b: player
	EvDied      = 7  // a: player
	EvBack      = 8  // a: player
	EvOver      = 9  //
	EvCleared   = 10 // a: the stage cleared
	EvHurt      = 11 // a: player
	EvPickup    = 12 // a: player, b: what (a weapon, or Heart)
	EvFoeShot   = 13 // a: the kind of thing that fired
	EvBoom      = 14 // a shell went off
	EvStage     = 15 // a: the stage starting
	EvBoss      = 16 // the boss has woken
	EvSwing     = 17 // a brute has swung
	EvDash      = 18 // a: player
	EvLife      = 19 // a: player, who has earned a life
	EvBonus     = 20 // a: player, b: 0 for speed, 1 for clearing a stage unhurt; x: how much
	EvCombo     = 21 // a: player, b: the combo now
)

// Kinds of thing.
const (
	Nothing = 0
	// Grunt stands or walks, and shoots.
	Grunt = 1
	// Hound runs at you along the ground.
	Hound = 2
	// Drone flies over and shoots down.
	Drone = 3
	// Turret sits and aims.
	Turret = 4
	// Capsule holds a pickup: shoot it open.
	Capsule = 5
	// Pickup is a weapon or a heart to walk into. Aux says which.
	Pickup = 6
	// Boss is the walker at the end of a stage.
	Boss = 7
	// Brute walks up to you and swings: a wrench, an axe, a mace.
	Brute = 8
	// Thrower keeps back and lobs something that comes down where you are.
	Thrower = 9
	// Torcher comes close and sends out fire at chest height: lie down under it.
	Torcher = 10
	kinds   = 11
)

// isFoe is whether a kind of thing is an enemy (and not a capsule, a pickup or the boss).
func isFoe(kind int32) bool {
	return kind >= Grunt && kind <= Turret || kind >= Brute && kind <= Torcher
}

// Changes made to an enemy, as bits of Mod.
const (
	// Armoured: twice the health.
	Armoured = 1
	// Burst: three shots at a time.
	Burst = 2
	// Lead: aims where you will be.
	Lead = 4
)

// Player is one of the commandos. Its position is its feet: the middle of the bottom of its box.
type Player struct {
	In       int32 // 1 if this seat is playing
	X, Y     int32
	VX, VY   int32
	Facing   int32 // 1 right, -1 left
	Aim      int32
	Pose     int32
	Anim     int32 // counts tics in the pose
	Ground   int32 // 1 standing on something
	Cooldown int32
	DeadFor  int32 // tics left until coming back, while dead
	Shield   int32 // tics left that it can't be hurt
	Drop     int32 // tics left falling through walkways
	Lives    int32
	HP       int32
	Weapon   int32
	Score    int32
	Prev     int32 // last tic's input
	Coyote   int32 // tics left in which a jump still counts, after leaving the ground
	Buffer   int32 // tics left in which a pressed jump still waits for the ground
	Dash     int32 // tics left of a dash
	DashCool int32 // tics until the next dash
	AirDash  int32 // 1 once it has dashed in this jump
	Combo    int32 // kills in a row
	ComboT   int32 // tics until the combo lapses
	NextLife int32 // the score the next life comes at
	Hurts    int32 // hearts lost this stage
}

// Shot is one of the players' shots in the air.
type Shot struct {
	Live   int32
	Owner  int32 // the player
	Kind   int32 // the weapon it came from
	X, Y   int32
	VX, VY int32
	Dmg    int32
	Pierce int32 // how many more things it may go through
	Last   int32 // the thing it last hit, plus one, so it hits each once
}

// EShot is an enemy's shot.
type EShot struct {
	Live   int32
	Kind   int32 // 0 a bullet, 1 a rocket (it falls), 2 flame (it dies out)
	X, Y   int32
	VX, VY int32
	Life   int32
}

// Thing is anything else in the level. Its position is the middle of its bottom.
type Thing struct {
	Kind   int32
	Active int32 // enemies sleep until the screen reaches them
	X, Y   int32
	VX, VY int32
	W, H   int32
	HP     int32
	Flash  int32
	Timer  int32 // tics until it next does something
	State  int32 // 1 while it is winding up to fire
	Facing int32
	Mod    int32
	Anim   int32
	Aux    int32 // what a capsule or a pickup holds; a boss's two arms; which look an enemy has
	N      int32 // shots left of a burst, or of a boss's attack
	Count  int32 // how many attacks a boss has made
	Home   int32 // where a drone keeps to, or a boss started
}

// Event is something that happened in the last step.
type Event struct {
	Kind int32
	A, B int32
	X, Y int32
	Tic  int32
}

// Game is the whole of a game. Its bytes are its save.
type Game struct {
	Version int32
	Seed    uint32
	Rand    uint32
	Tic     int32
	Phase   int32
	Seats   int32
	Stage   int32 // from 1; it is also the heat
	Wait    int32 // tics until the next stage, while Cleared
	Played  int32 // tics played of this stage
	Peace   int32 // 1: stages are made with nothing in them (for tests of the levels alone)
	CamX    int32 // the left of the screen, in units; it only moves forward
	Boss    int32 // the boss's place in Things plus one, once it has woken
	BossMax int32
	Events  int32 // how many of Ev are this step's
	P       [MaxPlayers]Player
	Shots   [MaxShots]Shot
	EShots  [MaxEShots]EShot
	Things  [MaxThings]Thing
	Ev      [MaxEvents]Event
	Tiles   [LevelW * LevelH]uint8
}

// Reset starts a new game from a seed, for one or two players, at the first stage.
func (g *Game) Reset(seed uint32, players int) { g.ResetAt(seed, players, 1, false) }

// ResetAt starts a game at a stage of its seed. In peace, stages have nothing in them but ground.
func (g *Game) ResetAt(seed uint32, players int, stage int32, peace bool) {
	*g = Game{}
	g.Version = Version
	g.Seed = seed
	players = max(1, min(players, MaxPlayers))
	g.Seats = int32(players)
	if peace {
		g.Peace = 1
	}
	for i := 0; i < players; i++ {
		p := &g.P[i]
		p.In = 1
		p.Lives = lives
		p.NextLife = lifeEvery
	}
	g.Stage = max(1, stage)
	g.startStage()
}

// startStage builds the stage and stands everyone still in the game at its start.
func (g *Game) startStage() {
	// A stage's numbers come from the seed and its own number, so stage 7 of a seed is always the
	// same stage 7 however the six before it went.
	g.Rand = (g.Seed ^ 0x9e3779b9) + uint32(g.Stage)*0x85ebca6b
	if g.Rand == 0 {
		g.Rand = 1
	}
	for i := 0; i < 8; i++ {
		g.Rnd()
	}
	g.CamX, g.Boss, g.BossMax, g.Played = 0, 0, 0, 0
	g.Shots = [MaxShots]Shot{}
	g.EShots = [MaxEShots]EShot{}
	g.build()
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.Lives <= 0 {
			continue
		}
		weapon := p.Weapon
		*p = Player{In: 1, Lives: p.Lives, Score: p.Score, NextLife: p.NextLife, Weapon: weapon, HP: hearts, Facing: 1, Ground: 1}
		p.X = (48 + 24*i) * Scale
		p.Y = groundRow * Tile * Scale
	}
	g.event(EvStage, g.Stage, 0, 0, 0)
}

// Rnd is the next random number: xorshift32, from the seed.
func (g *Game) Rnd() uint32 {
	x := g.Rand
	x ^= x << 13
	x ^= x >> 17
	x ^= x << 5
	g.Rand = x
	return x
}

// Between is a random whole number from lo to hi.
func (g *Game) Between(lo, hi int32) int32 {
	if hi <= lo {
		return lo
	}
	return lo + int32(g.Rnd()%uint32(hi-lo+1))
}

// Hash is FNV-1a over the game's bytes: two games with the same hash are, for every purpose, the
// same game.
func (g *Game) Hash() uint32 {
	bytes := unsafe.Slice((*byte)(unsafe.Pointer(g)), unsafe.Sizeof(*g))
	h := uint32(2166136261)
	for _, b := range bytes {
		h ^= uint32(b)
		h *= 16777619
	}
	return h
}

// event notes something for the page; x and y are in units.
func (g *Game) event(kind, a, b, x, y int32) {
	if g.Events < MaxEvents {
		g.Ev[g.Events] = Event{Kind: kind, A: a, B: b, X: x / Scale, Y: y / Scale, Tic: g.Tic}
		g.Events++
	}
}

// Step plays one tic with each player's input.
func (g *Game) Step(in [MaxPlayers]uint8) {
	g.Events = 0
	if g.Phase == Over {
		return
	}
	g.Tic++
	if g.Phase == Cleared {
		g.Wait--
		if g.Wait <= 0 {
			g.Stage++
			g.Phase = Playing
			g.startStage()
			return
		}
	}
	if g.Phase == Playing {
		g.Played++
	}
	for i := int32(0); i < g.Seats; i++ {
		g.player(i, int32(in[i]))
	}
	g.shots()
	g.things()
	g.eshots()
	g.camera()
	g.finish()
}

func (g *Game) finish() {
	if g.Phase != Playing {
		return
	}
	anyone := false
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.In == 1 && (p.Pose != Dead || p.Lives > 0) {
			anyone = true
		}
		// With no boss to beat (a stage made in peace), walking off the end clears it.
		if g.Peace == 1 && p.In == 1 && p.Pose != Dead && p.X >= (LevelW*Tile-24)*Scale {
			g.clear()
			return
		}
	}
	if !anyone {
		g.Phase = Over
		g.event(EvOver, 0, 0, 0, 0)
	}
}

// clear ends the stage: the shots in the air go, and everyone gets their health back.
func (g *Game) clear() {
	g.Phase = Cleared
	g.Wait = between
	g.EShots = [MaxEShots]EShot{}
	for i := range g.Things {
		if k := g.Things[i].Kind; k != Nothing && k != Pickup {
			g.Things[i].Kind = Nothing
		}
	}
	g.event(EvCleared, g.Stage, 0, 0, 0)
	// Everyone still standing gets their hearts back, something for being quick, and more for
	// coming through unhurt.
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.In == 0 || p.Pose == Dead {
			continue
		}
		p.HP = hearts
		if quick := max(0, parTics-g.Played) / 20 * 10; quick > 0 {
			g.award(i, quick)
			g.event(EvBonus, i, 0, quick*Scale, 0)
		}
		if p.Hurts == 0 {
			g.award(i, flawless)
			g.event(EvBonus, i, 1, flawless*Scale, 0)
		}
	}
}

// award gives a player points, and a life each time the score passes another lifeEvery.
func (g *Game) award(i, points int32) {
	p := &g.P[i]
	p.Score += points
	for p.NextLife > 0 && p.Score >= p.NextLife {
		p.NextLife += lifeEvery
		if p.Lives < mostLives {
			p.Lives++
			g.event(EvLife, i, 0, p.X, p.Y-24*Scale)
		}
	}
}
