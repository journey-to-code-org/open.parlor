package sim

// Bot is a computer player's input for this tic. It runs on, jumps at gaps and walls, and shoots at
// whatever is nearest in the eight ways it can; at the boss it keeps its distance and gets up on a
// walkway. It is no great player, on purpose: the tests use it to show a made stage can be crossed,
// and how much harder a hot stage is than a cool one.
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

	// The nearest enemy awake and on the screen.
	var foe *Thing
	for t := range g.Things {
		th := &g.Things[t]
		if th.Active == 1 && th.Kind != Nothing && th.Kind != Pickup && th.Kind != Capsule && th.X < g.CamX+ScreenW*Scale &&
			(foe == nil || abs(th.X-p.X) < abs(foe.X-p.X)) {
			foe = th
		}
	}
	// And the nearest one standing in the way: ahead, level with the gun, nothing between.
	var block *Thing
	for t := range g.Things {
		th := &g.Things[t]
		if th.Active == 1 && (th.Kind == Grunt || th.Kind == Hound || th.Kind == Turret) && th.X > p.X && th.X-p.X < 120*Scale &&
			th.Y-th.H < p.Y-10*Scale && th.Y > p.Y-21*Scale && (block == nil || th.X < block.X) && g.clearTo(p, th) {
			block = th
		}
	}
	if block != nil {
		in = Right | Hold | Fire
		if block.H < 21*Scale {
			in |= Down // it is low: lie down to reach it
			in &^= Hold
		}
	} else if foe != nil {
		dx, dy := foe.X-p.X, (foe.Y-foe.H/2)-(p.Y-21*Scale)
		switch {
		case abs(dx) < 5*Scale && dy < 0:
			in = Up | Fire // right overhead: stop and shoot up
		case dx < 0 && abs(dx) < 140*Scale:
			in = Left | Hold | Fire // turn and shoot what is behind, without running back
			if -dy*2 > abs(dx) {
				in |= Up
			}
		case dx > 0 && -dy*2 > dx:
			in |= Up // up at a slant, running on
		}
		if foe.Kind == Boss {
			// Stand off, up on the first walkway if it can.
			in |= Hold
			if want := int32(arenaStart*Tile+88) * Scale; p.Ground == 1 && abs(p.X-want) > 12*Scale {
				in &^= Hold | Left | Right
				if p.X < want {
					in |= Right
				} else {
					in |= Left
				}
			} else if p.Ground == 1 && p.Y == groundRow*Tile*Scale {
				jump = true
			}
		}
	}
	// A bullet coming at body height, a quarter of a second off: jump it.
	for s := range g.EShots {
		e := &g.EShots[s]
		if e.Live == 1 && e.Kind == 0 && e.VX != 0 && sign(p.X-e.X) == sign(e.VX) && abs(p.X-e.X) < abs(e.VX)*16+8*Scale {
			if at := e.Y + e.VY*(abs(p.X-e.X)/abs(e.VX)); at > p.Y-36*Scale && at < p.Y+4*Scale {
				jump = true
			}
		}
	}
	if p.Ground == 1 && jump && p.Prev&Jump == 0 {
		in |= Jump
	}
	// Hold jump all the way up.
	if p.Ground == 0 && p.VY < 0 && p.Prev&Jump != 0 {
		in |= Jump
	}
	return uint8(in)
}

// clearTo is whether nothing solid is between a player's gun and a thing ahead of them.
func (g *Game) clearTo(p *Player, th *Thing) bool {
	row := tileOf(p.Y - 21*Scale)
	for col := tileOf(p.X); col <= tileOf(th.X); col++ {
		if g.At(col, row) == Solid {
			return false
		}
	}
	return true
}
