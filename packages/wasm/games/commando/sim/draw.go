package sim

// What the page draws is handed to it as rows of whole numbers, filled once a frame, so the page
// never has to know how Game is laid out. None of this is part of the game: it is worked out from
// it, and drawing it changes nothing.

const MaxDraws = MaxPlayers + MaxShots + MaxThings

// Kinds of thing to draw.
const (
	DrawPlayer = 1
	DrawShot   = 2
	DrawTarget = 3
)

// Draw flags.
const (
	// FlipX: facing left.
	FlipX = 1
	// Blink: shielded or just hit; the page may draw it pale or every other frame.
	Blink = 2
	// Firing: the player is holding fire, so the page draws the gun out.
	Firing = 4
)

// DrawCols is how many numbers make a row of the draw list.
const DrawCols = 7

// The columns of a row.
const (
	DKind  = 0
	DWho   = 1 // the player, or the thing's number
	DPose  = 2
	DAim   = 3 // a player's aim, or the way a shot is going
	DFrame = 4 // tics in the pose, for picking a frame of animation
	DX     = 5 // the middle of its bottom, in pixels, in the level
	DY     = 6
)

// The numbers of the head-up display.
const (
	HTic = iota
	HPhase
	HCamX // the left of the screen, in pixels
	HSeats
	HEvents
	HLives0
	HScore0
	HLives1
	HScore1
	HDraws
	HCount
)

// Frame is what the page reads once a frame.
type Frame struct {
	Hud  [HCount]int32
	Rows [MaxDraws * DrawCols]int32
}

// Fill works out what to draw.
func (f *Frame) Fill(g *Game) {
	n := 0
	row := func(kind, who, pose, aim, frame, x, y int32) {
		r := f.Rows[n*DrawCols : (n+1)*DrawCols]
		r[DKind], r[DWho], r[DPose], r[DAim], r[DFrame], r[DX], r[DY] = kind, who, pose, aim, frame, x/Scale, y/Scale
		n++
	}
	for t := range g.Things {
		th := &g.Things[t]
		if th.Kind == Target {
			flags := int32(0)
			if th.Flash > 0 {
				flags = Blink
			}
			row(DrawTarget, int32(t), flags, 0, 0, th.X, th.Y)
		}
	}
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.In == 0 || (p.Pose == Dead && p.Lives == 0 && p.DeadFor == 0) {
			continue
		}
		// The facing and the blink ride in the pose's high bits: pose | flags<<8.
		flags := int32(0)
		if p.Facing < 0 {
			flags |= FlipX
		}
		if p.Shield > 0 {
			flags |= Blink
		}
		if p.Prev&Fire != 0 {
			flags |= Firing
		}
		row(DrawPlayer, i, p.Pose|flags<<8, p.Aim, p.Anim, p.X, p.Y)
	}
	for s := range g.Shots {
		sh := &g.Shots[s]
		if sh.Live == 1 {
			row(DrawShot, sh.Owner, 0, aimOf(sh.VX, sh.VY), 0, sh.X, sh.Y)
		}
	}
	f.Hud = [HCount]int32{
		HTic: g.Tic, HPhase: g.Phase, HCamX: g.CamX / Scale, HSeats: g.Seats, HEvents: g.Events,
		HLives0: g.P[0].Lives, HScore0: g.P[0].Score, HLives1: g.P[1].Lives, HScore1: g.P[1].Score,
		HDraws: int32(n),
	}
}

// aimOf is the aim a shot going this way was fired at.
func aimOf(vx, vy int32) int32 {
	for aim, d := range shotDir {
		if d[0] == vx && d[1] == vy {
			return int32(aim)
		}
	}
	return AimE
}
