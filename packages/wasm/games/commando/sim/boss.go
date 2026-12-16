package sim

// The boss is a walker with two arms, picked from the seed out of three. It paces its end of the
// arena and uses its arms in turn; the more it is hurt, the faster it walks and the less it waits.

// The arms.
const (
	// ArmGun fires a string of aimed shots.
	ArmGun = 0
	// ArmRockets lobs rockets that come down where you are.
	ArmRockets = 1
	// ArmFlame sends fire along the ground: get up on a walkway, or get back.
	ArmFlame = 2
)

func (g *Game) addBoss() {
	a := g.Between(0, 2)
	b := (a + 1 + g.Between(0, 1)) % 3
	x := int32(LevelW-7) * Tile * Scale
	g.add(Thing{Kind: Boss, X: x, Y: groundRow * Tile * Scale, W: 52 * Scale, H: 68 * Scale, HP: bossHP(g.Stage, g.Seats), Facing: -1, Aux: a | b<<4, Home: x, VX: -1})
}

// wakeBoss starts the fight once the screen has reached the arena.
func (g *Game) wakeBoss(t int) {
	if g.CamX < arenaStart*Tile*Scale {
		return
	}
	th := &g.Things[t]
	th.Active = 1
	th.Timer = 120
	g.Boss, g.BossMax = int32(t)+1, th.HP
	g.event(EvBoss, th.Aux&15, th.Aux>>4, th.X, th.Y)
}

// boss plays a tic of the boss. p is the nearest player.
func (g *Game) boss(th *Thing, p *Player) {
	heat := g.Stage
	// How hurt it is: 0 whole, 3 nearly done.
	hurt := max(0, min(3, 3-th.HP*4/max(g.BossMax, 1)))
	th.Timer--
	if th.Timer > windUp {
		// Pacing its end of the arena.
		th.State = 0
		lo, hi := int32(arenaStart*Tile+220)*Scale, int32(LevelW*Tile-36)*Scale
		th.X += th.VX * (96 + 40*hurt)
		if th.X < lo {
			th.X, th.VX = lo, 1
		} else if th.X > hi {
			th.X, th.VX = hi, -1
		}
		return
	}
	th.State = 1
	if th.Timer > 0 {
		return
	}
	arm := (th.Aux >> (4 * (th.Count & 1))) & 15
	if th.N == 0 {
		th.N = [3]int32{ArmGun: 4 + hurt, ArmRockets: 3 + hurt/2, ArmFlame: 9}[arm]
	}
	th.N--
	switch arm {
	case ArmGun:
		x, y := th.X+30*Scale*th.Facing, th.Y-40*Scale
		vx, vy := toward(x, y, p, foeShotSpeed(heat)+128, false)
		g.addFoeShot(EShot{X: x, Y: y, VX: vx, VY: vy}, Boss)
		th.Timer = 8
	case ArmRockets:
		// Up and over, to come down by you: each a little further along than the last.
		const flight = 72
		x, y := th.X, th.Y-66*Scale
		dx := p.X + (th.N-1)*44*Scale - x
		dy := p.Y - 8*Scale - y
		g.addFoeShot(EShot{Kind: 1, X: x, Y: y, VX: dx / flight, VY: (dy - gravity/2*flight*flight/2) / flight}, Boss)
		th.Timer = 16
	case ArmFlame:
		g.addFoeShot(EShot{Kind: 2, X: th.X + 30*Scale*th.Facing, Y: th.Y - 9*Scale, VX: 832 * th.Facing, Life: 38}, Boss)
		th.Timer = 3
	}
	if th.N == 0 {
		th.Count++
		th.Timer = bossEvery(heat)*(5-hurt)/5 + windUp
	}
}
