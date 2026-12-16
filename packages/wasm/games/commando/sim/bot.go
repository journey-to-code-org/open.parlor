package sim

// Bot is a computer player's input for this tic: run on, shoot, and jump at gaps and walls. It is
// all a test needs to show a level can be crossed. Step 4's tuning bots grow from it.
func (g *Game) Bot(i int32) uint8 {
	p := &g.P[i]
	if p.In == 0 || p.Pose == Dead {
		return 0
	}
	in := int32(Right | Fire)
	jump := false
	// No footing just ahead, at the height of the feet: a gap or a drop.
	front := tileOf(p.X + halfW + 2*Scale)
	if p.Ground == 1 && g.At(front, tileOf(p.Y)) == Empty {
		jump = true
	}
	// A wall just ahead.
	wall := tileOf(p.X + halfW + 8*Scale)
	for row := tileOf(p.Y - standH); row <= tileOf(p.Y-1); row++ {
		if g.At(wall, row) == Solid {
			jump = true
		}
	}
	if p.Ground == 1 && jump && p.Prev&Jump == 0 {
		in |= Jump
	}
	// Hold jump all the way up.
	if p.Ground == 0 && p.VY < 0 && p.Prev&Jump != 0 {
		in |= Jump
	}
	// Aim up at a slant now and then, so the replays exercise more than one aim.
	if (g.Tic/40+i)%3 == 1 {
		in |= Up
	}
	return uint8(in)
}
