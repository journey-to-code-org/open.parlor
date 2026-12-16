// Package sim is Parlor Commando's game: everything that decides what happens, and nothing that
// draws it or plays it. A game is a seed and, for each tic (a sixtieth of a second), one byte of
// input per player. The same seed and the same bytes make the same game on every device, which is
// what lets two players share one through a room, and a run be replayed or checked.
//
// To keep that true, the code here keeps some rules (see claude/run-and-gun-go.md):
//
//   - Whole numbers only. Positions and speeds are in 256ths of a pixel (Scale).
//   - Its own random numbers (Rand), from the seed. No math/rand, no clock, no goroutines.
//   - No maps, whose order Go shuffles.
//   - The whole game is one value of fixed-size arrays and int32s (Game), with no pointers or
//     slices in it: saving it is copying its bytes, and its hash is a hash of those bytes.
//   - Nothing is allocated in a step.
//
// Step 1 of the plan: one level, built by hand in code, with a pit, a block and two walkways; the
// players run, jump, drop through walkways, lie down and shoot in eight directions; targets stand
// in for enemies, placed from the seed.
package sim

import "unsafe"

// Version changes whenever a step would play out differently, so a replay knows it is stale.
const Version = 1

const (
	// Scale is how many units make a pixel.
	Scale = 256
	// Tile is a tile's size in pixels.
	Tile = 16
	// The play field, in pixels.
	ScreenW = 480
	ScreenH = 270
	// The level, in tiles.
	LevelW = 240
	LevelH = 17

	MaxPlayers = 2
	MaxShots   = 64
	MaxThings  = 64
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
	// Special is spare for now.
	Special = 128
)

// What the game is doing.
const (
	Playing = 0
	// Over: nobody has a life left.
	Over = 1
	// Cleared: somebody reached the end of the level.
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

// Movement, in units a tic.
const (
	gravity  = 90   // 0.35 px
	maxFall  = 1792 // 7 px
	runSpeed = 448  // 1.75 px
	jumpV    = 1536 // 6 px: about 48 px high, 56 px across
	jumpCut  = 512  // let go of jump and the climb slows to 2 px
	shotV    = 1536 // 6 px
	shotDiag = 1086 // 6 px at 45 degrees
	halfW    = 6 * Scale
	standH   = 32 * Scale
	proneH   = 16 * Scale

	fireGap   = 8   // tics between shots
	shotsEach = 4   // shots a player may have in the air
	respawn   = 90  // tics dead before coming back
	shielded  = 120 // tics a player can't be hurt after coming back
	dropTics  = 12  // tics a player falls through walkways after dropping
	lives     = 3
)

// Kinds of event, for sound and for the page.
const (
	EvShot      = 1 // a: player
	EvJump      = 2 // a: player
	EvLand      = 3 // a: player
	EvSpark     = 4 // a, b: where, in pixels
	EvHit       = 5 // a: thing
	EvDestroyed = 6 // a: thing, b: player
	EvDied      = 7 // a: player
	EvBack      = 8 // a: player
	EvOver      = 9
	EvCleared   = 10 // a: player
)

// Kinds of thing.
const (
	Nothing = 0
	Target  = 1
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
	Score    int32
	Prev     int32 // last tic's input
}

// Shot is a bullet in the air.
type Shot struct {
	Live   int32
	Owner  int32 // the player
	X, Y   int32
	VX, VY int32
}

// Thing is anything else in the level: for now, a target. Its position is the middle of its
// bottom.
type Thing struct {
	Kind  int32
	X, Y  int32
	W, H  int32
	HP    int32
	Flash int32
}

// Event is something that happened in the last step.
type Event struct {
	Kind int32
	A, B int32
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
	CamX    int32 // the left of the screen, in units; it only moves forward
	Events  int32 // how many of Ev are this step's
	P       [MaxPlayers]Player
	Shots   [MaxShots]Shot
	Things  [MaxThings]Thing
	Ev      [MaxEvents]Event
	Tiles   [LevelW * LevelH]uint8
}

// Reset starts a new game from a seed, for one or two players.
func (g *Game) Reset(seed uint32, players int) {
	*g = Game{}
	g.Version = Version
	g.Seed = seed
	g.Rand = seed ^ 0x9e3779b9
	if g.Rand == 0 {
		g.Rand = 1
	}
	if players < 1 {
		players = 1
	}
	if players > MaxPlayers {
		players = MaxPlayers
	}
	g.Seats = int32(players)
	g.build()
	for i := 0; i < players; i++ {
		p := &g.P[i]
		p.In = 1
		p.Lives = lives
		p.Facing = 1
		p.X = int32(48+24*i) * Scale
		p.Y = groundTop * Tile * Scale
		p.Ground = 1
	}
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

func (g *Game) event(kind, a, b int32) {
	if g.Events < MaxEvents {
		g.Ev[g.Events] = Event{Kind: kind, A: a, B: b, Tic: g.Tic}
		g.Events++
	}
}

// Step plays one tic with each player's input.
func (g *Game) Step(in [MaxPlayers]uint8) {
	g.Events = 0
	if g.Phase != Playing {
		return
	}
	g.Tic++
	for i := int32(0); i < g.Seats; i++ {
		g.player(i, int32(in[i]))
	}
	g.shots()
	for i := range g.Things {
		if g.Things[i].Flash > 0 {
			g.Things[i].Flash--
		}
	}
	g.camera()
	g.finish()
}

func (g *Game) finish() {
	anyone := false
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.Lives > 0 || p.DeadFor > 0 || p.Pose != Dead {
			anyone = true
		}
		if p.Pose != Dead && p.X >= (LevelW*Tile-24)*Scale {
			g.Phase = Cleared
			g.event(EvCleared, i, 0)
			return
		}
	}
	if !anyone {
		g.Phase = Over
		g.event(EvOver, 0, 0)
	}
}
