package sim

// player plays one tic of one player.
func (g *Game) player(i int32, in int32) {
	p := &g.P[i]
	if p.In == 0 {
		return
	}
	defer func() { p.Prev = in }()
	if p.Pose == Dead {
		if p.DeadFor > 0 {
			p.DeadFor--
			if p.DeadFor == 0 && p.Lives > 0 {
				g.comeBack(i)
			}
		}
		return
	}
	pressed := in &^ p.Prev
	horiz := in&(Left|Right) != 0
	up, down := in&Up != 0, in&Down != 0
	hold := in&Hold != 0

	if in&Left != 0 && in&Right == 0 {
		p.Facing = -1
	} else if in&Right != 0 && in&Left == 0 {
		p.Facing = 1
	}
	prone := p.Ground == 1 && down && !hold

	// Across.
	p.VX = 0
	if horiz && !hold && !prone {
		p.VX = runSpeed * p.Facing
	}

	// Jumping, with a little grace either side of the ground; dropping through a walkway; and
	// letting go of jump early.
	if p.Ground == 1 {
		p.Coyote, p.AirDash = coyoteTics, 0
	} else if p.Coyote > 0 {
		p.Coyote--
	}
	if pressed&Jump != 0 {
		p.Buffer = bufferTics
	} else if p.Buffer > 0 {
		p.Buffer--
	}
	if pressed&Jump != 0 && p.Ground == 1 && down && g.onWalkway(p) {
		p.Drop, p.Ground, p.Coyote, p.Buffer = dropTics, 0, 0, 0
		p.Y += Scale
	} else if p.Buffer > 0 && p.Coyote > 0 && p.VY >= 0 {
		p.VY = -jumpV
		p.Ground, p.Coyote, p.Buffer = 0, 0, 0
		prone = false
		g.event(EvJump, i, 0, p.X, p.Y)
	}

	// The dash: a burst the way you face that nothing can hurt you in.
	if p.DashCool > 0 {
		p.DashCool--
	}
	if pressed&Special != 0 && p.Dash == 0 && p.DashCool == 0 && (p.Ground == 1 || p.AirDash == 0) {
		p.Dash, p.DashCool = dashTics, dashEvery
		if p.Ground == 0 {
			p.AirDash = 1
		}
		g.event(EvDash, i, 0, p.X, p.Y-16*Scale)
	}
	if p.Dash > 0 {
		p.Dash--
		p.VX = dashSpeed * p.Facing
		prone = false
	}
	if p.ComboT > 0 {
		if p.ComboT--; p.ComboT == 0 {
			p.Combo = 0
		}
	}
	if in&Jump == 0 && p.VY < -jumpCut {
		p.VY = -jumpCut
	}
	if p.Drop > 0 {
		p.Drop--
	}

	p.VY += gravity
	if p.VY > maxFall {
		p.VY = maxFall
	}
	if p.Dash > 0 && p.VY > 0 {
		p.VY = 0 // a dash in the air doesn't fall
	}
	h := int32(standH)
	if prone {
		h = proneH
	}
	g.moveX(p, h)
	wasGround := p.Ground
	g.moveY(p, h)
	if p.Ground == 1 && wasGround == 0 {
		g.event(EvLand, i, 0, p.X, p.Y)
	}
	if p.Ground == 0 {
		prone = false
	}
	if p.Y > (LevelH*Tile+48)*Scale {
		g.die(i)
		return
	}

	// Aim.
	switch {
	case up && horiz:
		p.Aim = turn(AimNE, AimNW, p.Facing)
	case up:
		p.Aim = AimN
	case down && horiz && (p.Ground == 0 || hold):
		p.Aim = turn(AimSE, AimSW, p.Facing)
	case down && p.Ground == 0:
		p.Aim = AimS
	default:
		p.Aim = turn(AimE, AimW, p.Facing)
	}

	pose := int32(Stand)
	switch {
	case p.Ground == 0:
		pose = Air
	case prone:
		pose = Prone
	case p.VX != 0:
		pose = Run
	}
	if pose != p.Pose {
		p.Pose, p.Anim = pose, 0
	} else {
		p.Anim++
	}

	if p.Cooldown > 0 {
		p.Cooldown--
	}
	if in&Fire != 0 && p.Cooldown == 0 && g.shotsOf(i)+guns[p.Weapon].volley <= guns[p.Weapon].most {
		g.fire(i)
		p.Cooldown = guns[p.Weapon].gap
	}
	if p.Shield > 0 {
		p.Shield--
	}
}

func turn(right, left, facing int32) int32 {
	if facing < 0 {
		return left
	}
	return right
}

// moveX moves a player across, stopping at walls and at the edges of the screen.
func (g *Game) moveX(p *Player, h int32) {
	x := p.X + p.VX
	if p.VX != 0 {
		edge := x + halfW - 1
		if p.VX < 0 {
			edge = x - halfW
		}
		col := tileOf(edge)
		for row := tileOf(p.Y - h); row <= tileOf(p.Y-1); row++ {
			if g.At(col, row) == Solid {
				if p.VX > 0 {
					x = int32(col)*Tile*Scale - halfW
				} else {
					x = int32(col+1)*Tile*Scale + halfW
				}
				break
			}
		}
	}
	lo, hi := g.CamX+halfW, g.CamX+ScreenW*Scale-halfW
	if x < lo {
		x = lo
	}
	if x > hi {
		x = hi
	}
	p.X = x
}

// moveY moves a player up or down, landing on what is under them and bumping what is over them.
func (g *Game) moveY(p *Player, h int32) {
	y := p.Y + p.VY
	left, right := tileOf(p.X-halfW), tileOf(p.X+halfW-1)
	p.Ground = 0
	if p.VY > 0 {
		for row := tileOf(p.Y); row <= tileOf(y); row++ {
			top := int32(row) * Tile * Scale
			if top < p.Y || top > y {
				continue
			}
			for col := left; col <= right; col++ {
				t := g.At(col, row)
				if t == Solid || (t == Walkway && p.Drop == 0) {
					p.Y, p.VY, p.Ground = top, 0, 1
					return
				}
			}
		}
	} else if p.VY < 0 && y-h >= 0 {
		row := tileOf(y - h)
		for col := left; col <= right; col++ {
			if g.At(col, row) == Solid {
				y = int32(row+1)*Tile*Scale + h
				p.VY = 0
				break
			}
		}
	}
	p.Y = y
}

// onWalkway is whether everything a player stands on is walkway, so they can drop through it.
func (g *Game) onWalkway(p *Player) bool {
	row := tileOf(p.Y)
	any := false
	for col := tileOf(p.X - halfW); col <= tileOf(p.X+halfW-1); col++ {
		switch g.At(col, row) {
		case Solid:
			return false
		case Walkway:
			any = true
		}
	}
	return any
}

// hurt takes a heart off a player, unless they are shielded; the last heart is a life.
func (g *Game) hurt(i int32) {
	p := &g.P[i]
	if p.In == 0 || p.Pose == Dead || p.Shield > 0 || p.Dash > 0 || g.Phase != Playing {
		return
	}
	p.HP--
	p.Hurts++
	p.Combo, p.ComboT = 0, 0
	if p.HP <= 0 {
		g.die(i)
		return
	}
	p.Shield = hurtFor
	g.event(EvHurt, i, 0, p.X, p.Y-16*Scale)
}

// die costs a life, and the weapon.
func (g *Game) die(i int32) {
	p := &g.P[i]
	g.event(EvDied, i, 0, p.X, min(p.Y, LevelH*Tile*Scale)-16*Scale)
	p.Pose, p.Anim = Dead, 0
	p.VX, p.VY, p.Ground = 0, 0, 0
	p.HP, p.Weapon = 0, Pistol
	p.Combo, p.ComboT, p.Dash = 0, 0, 0
	p.Hurts++
	p.Lives--
	p.DeadFor = respawn
}

// comeBack puts a player back in, dropping from the top of the screen over solid footing near the
// left of it.
func (g *Game) comeBack(i int32) {
	p := &g.P[i]
	col := tileOf(g.CamX) + 4
	for n := 0; n < 24 && g.surface(col) < 0; n++ {
		col++
	}
	p.X = int32(col)*Tile*Scale + Tile*Scale/2
	p.Y = standH + Tile*Scale
	p.VX, p.VY, p.Ground, p.Drop = 0, 0, 0, 0
	p.Pose, p.Anim = Air, 0
	p.HP = hearts
	p.Shield = shielded
	p.Cooldown = 0
	g.event(EvBack, i, 0, p.X, p.Y)
}

// box is a player's box: left, top, right, bottom.
func (p *Player) box() (int32, int32, int32, int32) {
	h := int32(standH)
	if p.Pose == Prone {
		h = proneH
	}
	return p.X - halfW, p.Y - h, p.X + halfW, p.Y
}
