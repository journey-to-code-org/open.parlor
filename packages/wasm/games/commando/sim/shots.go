package sim

// Where a shot leaves a player, in pixels from their feet, by aim: standing, then lying down.
var muzzle = [8][2]int32{
	AimE: {12, -21}, AimNE: {10, -30}, AimN: {2, -36}, AimNW: {-10, -30},
	AimW: {-12, -21}, AimSW: {-8, -8}, AimS: {0, -4}, AimSE: {8, -8},
}

var shotDir = [8][2]int32{
	AimE: {shotV, 0}, AimNE: {shotDiag, -shotDiag}, AimN: {0, -shotV}, AimNW: {-shotDiag, -shotDiag},
	AimW: {-shotV, 0}, AimSW: {-shotDiag, shotDiag}, AimS: {0, shotV}, AimSE: {shotDiag, shotDiag},
}

func (g *Game) shotsOf(i int32) int32 {
	n := int32(0)
	for s := range g.Shots {
		if g.Shots[s].Live == 1 && g.Shots[s].Owner == i {
			n++
		}
	}
	return n
}

func (g *Game) fire(i int32) {
	p := &g.P[i]
	for s := range g.Shots {
		if g.Shots[s].Live == 1 {
			continue
		}
		at := muzzle[p.Aim]
		if p.Pose == Prone {
			at = [2]int32{14 * p.Facing, -6}
		}
		g.Shots[s] = Shot{Live: 1, Owner: i, X: p.X + at[0]*Scale, Y: p.Y + at[1]*Scale, VX: shotDir[p.Aim][0], VY: shotDir[p.Aim][1]}
		g.event(EvShot, i, 0)
		return
	}
}

// shots moves every shot, and ends it at a wall, off the screen, or in a target.
func (g *Game) shots() {
	for s := range g.Shots {
		sh := &g.Shots[s]
		if sh.Live == 0 {
			continue
		}
		sh.X += sh.VX
		sh.Y += sh.VY
		if sh.X < g.CamX-16*Scale || sh.X > g.CamX+(ScreenW+16)*Scale || sh.Y < 0 || sh.Y >= LevelH*Tile*Scale {
			sh.Live = 0
			continue
		}
		if g.At(tileOf(sh.X), tileOf(sh.Y)) == Solid {
			sh.Live = 0
			g.event(EvSpark, sh.X/Scale, sh.Y/Scale)
			continue
		}
		for t := range g.Things {
			th := &g.Things[t]
			if th.Kind == Nothing || sh.X < th.X-th.W/2 || sh.X > th.X+th.W/2 || sh.Y < th.Y-th.H || sh.Y > th.Y {
				continue
			}
			sh.Live = 0
			th.HP--
			th.Flash = 6
			g.event(EvHit, int32(t), sh.Owner)
			if th.HP <= 0 {
				th.Kind = Nothing
				g.P[sh.Owner].Score += 100
				g.event(EvDestroyed, int32(t), sh.Owner)
			}
			break
		}
	}
}

// camera moves the screen forward with whoever is furthest on, never back, and never so far that
// whoever is furthest behind falls off its left edge.
func (g *Game) camera() {
	lead, trail := int32(-1), int32(1<<30)
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.In == 0 || p.Pose == Dead {
			continue
		}
		lead = max(lead, p.X)
		trail = min(trail, p.X)
	}
	if lead < 0 {
		return
	}
	target := min(lead-ScreenW*2/5*Scale, trail-halfW)
	target = min(target, (LevelW*Tile-ScreenW)*Scale)
	if target > g.CamX {
		g.CamX = target
	}
}
