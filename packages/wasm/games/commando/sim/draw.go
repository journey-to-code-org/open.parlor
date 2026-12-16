package sim

// What the page draws is handed to it as rows of whole numbers, filled once a frame, so the page
// never has to know how Game is laid out. None of this is part of the game: it is worked out from
// it, and drawing it changes nothing.

const MaxDraws = MaxPlayers + MaxShots + MaxEShots + MaxThings

// Kinds of row.
const (
	DrawPlayer = 1
	// DrawShot: one of the players' shots. Who is the player, Pose the weapon, Aim the way it goes.
	DrawShot = 2
	// DrawFoeShot: an enemy's. Pose is its kind (0 bullet, 1 rocket, 2 flame); Aim is 1 going left.
	DrawFoeShot = 3
	// DrawThing: Who is the kind of thing, Aim its Aux (what a capsule holds, a boss's arms, which
	// look an enemy has).
	DrawThing = 4
)

// Flags, in a row's pose above its low eight bits.
const (
	// FlipX: facing left.
	FlipX = 1
	// Blink: shielded or just hit; the page may draw it pale or every other frame.
	Blink = 2
	// Firing: a player holding fire, or an enemy winding up to shoot.
	Firing = 4
	// Tough: an armoured enemy.
	Tough = 8
	// Moving: an enemy walking.
	Moving = 16
	// Struck: a brute that has just swung.
	Struck = 32
	// Dashing: a player in a dash.
	Dashing = 64
)

// DrawCols is how many numbers make a row of the draw list.
const DrawCols = 7

// The columns of a row.
const (
	DKind  = 0
	DWho   = 1
	DPose  = 2
	DAim   = 3
	DFrame = 4 // tics in the pose, for picking a frame of animation
	DX     = 5 // the middle of its bottom, in pixels, in the level
	DY     = 6
)

// The numbers of the head-up display. Each player has five from HPlayer: lives, score, hearts,
// weapon and combo.
const (
	HTic = iota
	HPhase
	HCamX // the left of the screen, in pixels
	HSeats
	HStage
	HWait
	HBoss    // the boss's health, once it has woken
	HBossMax //
	HDraws
	HPlayer
	HPerPlayer = 5
	HCount     = HPlayer + MaxPlayers*HPerPlayer
)

// Frame is what the page reads once a frame.
type Frame struct {
	Hud  [HCount]int32
	Rows [MaxDraws * DrawCols]int32
}

// Fill works out what to draw: things, then players, then shots, so that is the order they are
// painted in.
func (f *Frame) Fill(g *Game) {
	n := 0
	row := func(kind, who, pose, aim, frame, x, y int32) {
		r := f.Rows[n*DrawCols : (n+1)*DrawCols]
		r[DKind], r[DWho], r[DPose], r[DAim], r[DFrame], r[DX], r[DY] = kind, who, pose, aim, frame, x/Scale, y/Scale
		n++
	}
	left, right := g.CamX-80*Scale, g.CamX+(ScreenW+80)*Scale
	for t := range g.Things {
		th := &g.Things[t]
		if th.Kind == Nothing || th.X < left || th.X > right {
			continue
		}
		flags := int32(0)
		if th.Facing < 0 {
			flags |= FlipX
		}
		if th.Flash > 0 {
			flags |= Blink
		}
		if th.State == 1 {
			flags |= Firing
			if th.Kind == Brute && th.Timer <= 0 {
				flags |= Struck
			}
		}
		if th.Mod&Armoured != 0 {
			flags |= Tough
		}
		if th.VX != 0 {
			flags |= Moving
		}
		row(DrawThing, th.Kind, flags<<8, th.Aux, th.Anim, th.X, th.Y)
	}
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.In == 0 || (p.Pose == Dead && p.Lives == 0 && p.DeadFor == 0) {
			continue
		}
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
		if p.Dash > 0 {
			flags |= Dashing
		}
		row(DrawPlayer, i, p.Pose|flags<<8, p.Aim, p.Anim, p.X, p.Y)
	}
	for s := range g.Shots {
		if sh := &g.Shots[s]; sh.Live == 1 {
			row(DrawShot, sh.Owner, sh.Kind, aimOf(sh.VX, sh.VY), g.Tic, sh.X, sh.Y)
		}
	}
	for s := range g.EShots {
		if e := &g.EShots[s]; e.Live == 1 {
			back := int32(0)
			if e.VX < 0 {
				back = 1
			}
			row(DrawFoeShot, 0, e.Kind, back, g.Tic+int32(s)*5, e.X, e.Y)
		}
	}
	f.Hud = [HCount]int32{
		HTic: g.Tic, HPhase: g.Phase, HCamX: g.CamX / Scale, HSeats: g.Seats, HStage: g.Stage, HWait: g.Wait,
		HBossMax: g.BossMax, HDraws: int32(n),
	}
	if g.Boss > 0 && g.Things[g.Boss-1].Kind == Boss {
		f.Hud[HBoss] = g.Things[g.Boss-1].HP
	}
	for i := 0; i < MaxPlayers; i++ {
		p := &g.P[i]
		copy(f.Hud[HPlayer+i*HPerPlayer:], []int32{p.Lives, p.Score, p.HP, p.Weapon, p.Combo})
	}
}

// aimOf is the nearest of the eight aims to the way a shot is going.
func aimOf(vx, vy int32) int32 {
	ax, ay := abs(vx), abs(vy)
	switch {
	case ay*2 < ax:
		if vx < 0 {
			return AimW
		}
		return AimE
	case ax*2 < ay:
		if vy < 0 {
			return AimN
		}
		return AimS
	case vx >= 0 && vy < 0:
		return AimNE
	case vx < 0 && vy < 0:
		return AimNW
	case vx < 0:
		return AimSW
	}
	return AimSE
}
