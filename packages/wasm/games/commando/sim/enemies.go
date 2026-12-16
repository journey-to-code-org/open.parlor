package sim

func abs(x int32) int32 {
	if x < 0 {
		return -x
	}
	return x
}

func sign(x int32) int32 {
	if x < 0 {
		return -1
	}
	return 1
}

// isqrt is the whole-number square root, the same on every machine.
func isqrt(n int64) int64 {
	if n < 2 {
		return max(n, 0)
	}
	x := n
	y := (x + 1) / 2
	for y < x {
		x = y
		y = (x + n/x) / 2
	}
	return x
}

// nearest is the living player nearest a place across, or nil.
func (g *Game) nearest(x int32) *Player {
	var best *Player
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.In == 1 && p.Pose != Dead && (best == nil || abs(p.X-x) < abs(best.X-x)) {
			best = p
		}
	}
	return best
}

// toward is the speed, across and down, of a shot from a place to a player's middle. With lead it
// is aimed at where they will be if they keep on as they are.
func toward(fromX, fromY int32, p *Player, speed int32, lead bool) (int32, int32) {
	tx, ty := p.X, p.Y-16*Scale
	if p.Pose == Prone {
		ty = p.Y - 8*Scale
	}
	dx, dy := int64(tx-fromX), int64(ty-fromY)
	if lead {
		dx += int64(p.VX) * isqrt(dx*dx+dy*dy) / int64(speed)
	}
	length := max(isqrt(dx*dx+dy*dy), 1)
	return int32(dx * int64(speed) / length), int32(dy * int64(speed) / length)
}

// touches is whether a thing's box is on a player's.
func (th *Thing) touches(p *Player) bool {
	l, t, r, b := p.box()
	return th.X+th.W/2 > l && th.X-th.W/2 < r && th.Y > t && th.Y-th.H < b
}

// footing is whether a thing on the ground can step this way: something to stand on, nothing in
// the way.
func (g *Game) footing(th *Thing, step int32) bool {
	col := tileOf(th.X + step + sign(step)*th.W/2)
	return g.At(col, tileOf(th.Y)) != Empty && g.At(col, tileOf(th.Y-Scale)) != Solid
}

// things plays a tic of everything that isn't a player or a shot.
func (g *Game) things() {
	heat := g.Stage
	wake := g.CamX + (ScreenW+20)*Scale
	for t := range g.Things {
		th := &g.Things[t]
		if th.Kind == Nothing {
			continue
		}
		if th.Flash > 0 {
			th.Flash--
		}
		if th.Active == 0 {
			if th.Kind == Boss {
				g.wakeBoss(t)
			} else if th.X < wake {
				th.Active = 1
				th.Timer = fireEvery(heat)/2 + g.Between(0, 40)
			}
			continue
		}
		if th.Kind != Boss && th.X < g.CamX-64*Scale {
			th.Kind = Nothing // left behind
			continue
		}
		th.Anim++
		if th.Kind == Pickup {
			g.pickup(th)
			continue
		}
		p := g.nearest(th.X)
		if p == nil || th.Kind == Capsule {
			continue
		}
		dx := p.X - th.X
		th.Facing = sign(dx)
		switch th.Kind {
		case Grunt:
			// Walks nearer while you are far off; stops to fire.
			th.VX = 0
			if step := 128 * th.Facing; th.State == 0 && abs(dx) > 150*Scale && g.footing(th, step) {
				th.X += step
				th.VX = step
			}
			if g.ready(th) && abs(dx) < 420*Scale {
				// From the end of its gun, as it is drawn.
				x, y := th.X+22*Scale*th.Facing, th.Y-30*Scale
				vx, vy := foeShotSpeed(heat)*th.Facing, int32(0)
				// Up or down at a slant when you are well above or below, and near.
				if dy := p.Y - th.Y; abs(dy) > 36*Scale && abs(dx) < 220*Scale {
					vx, vy = vx*181/256, sign(dy)*foeShotSpeed(heat)*181/256
				}
				g.addFoeShot(EShot{X: x, Y: y, VX: vx, VY: vy}, Grunt)
			}
		case Hound:
			// Once it has seen you it runs at you, as far as the ground goes.
			if abs(dx) < 260*Scale {
				th.State = 1
			}
			if step := 576 * th.Facing; th.State == 1 && abs(dx) > 4*Scale && g.footing(th, step) {
				th.X += step
			}
		case Drone:
			// Keeps a little ahead of you and well above, and shoots down.
			wantX, wantY := p.X+84*Scale, max(p.Y-104*Scale, 20*Scale)
			th.X += max(-288, min(288, wantX-th.X))
			th.Y += max(-192, min(192, wantY-th.Y))
			if g.ready(th) {
				vx, vy := toward(th.X, th.Y, p, foeShotSpeed(heat), th.Mod&Lead != 0)
				g.addFoeShot(EShot{X: th.X, Y: th.Y, VX: vx, VY: vy}, Drone)
			}
		case Turret:
			if g.ready(th) && abs(dx) < 360*Scale {
				x, y := th.X+8*Scale*th.Facing, th.Y-12*Scale
				vx, vy := toward(x, y, p, foeShotSpeed(heat), th.Mod&Lead != 0)
				g.addFoeShot(EShot{X: x, Y: y, VX: vx, VY: vy}, Turret)
			}
		case Brute:
			g.brute(th, p)
		case Thrower:
			// Backs off if you come close, and lobs from where it stands.
			th.VX = 0
			if step := -160 * th.Facing; th.State == 0 && abs(dx) < 90*Scale && g.footing(th, step) {
				th.X += step
				th.VX = step
			}
			if g.ready(th) && abs(dx) < 330*Scale {
				const flight = 64
				x, y := th.X+16*Scale*th.Facing, th.Y-26*Scale
				g.addFoeShot(EShot{Kind: 1, X: x, Y: y, VX: (p.X - x) / flight, VY: (p.Y - 8*Scale - y - gravity/2*flight*flight/2) / flight}, Thrower)
			}
		case Torcher:
			// Walks up until you are in reach, then sends out a string of fire.
			th.VX = 0
			if step := 160 * th.Facing; th.State == 0 && th.N == 0 && abs(dx) > 100*Scale && g.footing(th, step) {
				th.X += step
				th.VX = step
			}
			if th.N > 0 {
				th.State = 1
				if th.Anim%3 == 0 {
					g.addFoeShot(EShot{Kind: 2, X: th.X + 20*Scale*th.Facing, Y: th.Y - 26*Scale, VX: 640 * th.Facing, Life: 34}, Torcher)
					th.N--
				}
			} else if g.ready(th) && abs(dx) < 130*Scale {
				th.N = 8
			}
		case Boss:
			g.boss(th, p)
		}
		// Walking into any of them hurts, but a turret is only in the way, and a brute has to swing.
		if th.Kind == Turret || th.Kind == Brute {
			continue
		}
		for i := int32(0); i < g.Seats; i++ {
			if q := &g.P[i]; q.In == 1 && q.Pose != Dead && th.touches(q) {
				g.hurt(i)
			}
		}
	}
}

// ready counts an enemy's timer down, shows it winding up, and says when it fires. After the shot
// (or the last of a burst) the wait starts again.
func (g *Game) ready(th *Thing) bool {
	th.Timer--
	if th.Timer > windUp {
		th.State = 0
		return false
	}
	th.State = 1
	if th.Timer > 0 {
		return false
	}
	if th.Mod&Burst != 0 && th.N < 2 {
		th.N++
		th.Timer = 9
	} else {
		th.N = 0
		th.Timer = fireEvery(g.Stage) + g.Between(0, 40)
	}
	return true
}

// pickup lets what a capsule held fall to the ground, and gives it to whoever walks into it.
func (g *Game) pickup(th *Thing) {
	th.VY = min(th.VY+gravity, maxFall)
	y := th.Y + th.VY
	if row := tileOf(y); g.At(tileOf(th.X), row) != Empty {
		y, th.VY = int32(row)*Tile*Scale, 0
	}
	th.Y = y
	if th.Y > LevelH*Tile*Scale {
		th.Kind = Nothing
		return
	}
	for i := int32(0); i < g.Seats; i++ {
		p := &g.P[i]
		if p.In == 0 || p.Pose == Dead || !th.touches(p) {
			continue
		}
		if th.Aux == Heart {
			p.HP = min(p.HP+1, hearts)
		} else {
			p.Weapon = th.Aux
			p.Cooldown = 0
		}
		g.award(i, 50)
		g.event(EvPickup, i, th.Aux, th.X, th.Y-8*Scale)
		th.Kind = Nothing
		return
	}
}

// How far a brute reaches when it swings, and how long it stands after.
const (
	bruteReach = 34 * Scale
	bruteRests = 30
)

// brute plays a tic of a brute: it walks up to the nearest player, draws back (State 1, the timer
// counting down), swings as the timer reaches nothing, and stands a moment after.
func (g *Game) brute(th *Thing, p *Player) {
	dx := p.X - th.X
	th.VX = 0
	if th.State == 0 {
		switch step := 230 * th.Facing; {
		case abs(dx) < 26*Scale && abs(p.Y-th.Y) < 30*Scale:
			th.State, th.Timer = 1, windUp
		case abs(dx) < 320*Scale && abs(dx) > 12*Scale && g.footing(th, step):
			th.X += step
			th.VX = step
		}
		return
	}
	th.Timer--
	if th.Timer == 0 {
		g.event(EvSwing, th.Kind, 0, th.X, th.Y-20*Scale)
		for i := int32(0); i < g.Seats; i++ {
			q := &g.P[i]
			if ahead := (q.X - th.X) * th.Facing; q.In == 1 && q.Pose != Dead && ahead > -8*Scale && ahead < bruteReach && abs(q.Y-th.Y) < 34*Scale {
				g.hurt(i)
			}
		}
	}
	if th.Timer <= -bruteRests {
		th.State = 0
	}
}
