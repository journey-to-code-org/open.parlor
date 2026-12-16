package sim

// gun is what a weapon does: how fast its shots go, how long between them, how many may be in the
// air, what one does to what it hits, and how many things it goes through.
type gun struct {
	speed, gap, most, dmg, pierce, volley int32
}

var guns = [5]gun{
	Pistol: {1536, 9, 4, 1, 0, 1},
	GunS:   {1920, 4, 8, 1, 0, 1},
	GunM:   {1536, 13, 9, 1, 0, 3},
	GunL:   {1280, 18, 3, 4, 3, 1},
	GunF:   {1024, 40, 1, 6, 0, 1},
}

// How far a Freaking huge shell reaches when it goes off, and what it does to what is in reach.
const (
	// Half the height of a shot: it hits what it overlaps, not only what its middle is inside.
	shotHalf  = 3 * Scale
	boomReach = 44 * Scale
	boomDmg   = 5
)

// Where a shot leaves a player's gun, in pixels from their feet as they face right. These are
// measured off the pictures the page draws for each of the two (the tip of Zu's pistol, the mouth
// of Bra's cannon), so a shot starts where the gun is seen to be. Change the pictures a pose uses
// (src/commando/sprites.ts) and these change with them.
type tip [2]int32

type muzzles struct {
	stand, run, up, air, airDown, airSlant, prone tip
}

var muzzle = [MaxPlayers]muzzles{
	{stand: tip{25, -29}, run: tip{16, -29}, up: tip{12, -42}, air: tip{25, -31}, airDown: tip{8, -14}, airSlant: tip{22, -26}, prone: tip{21, -16}},
	{stand: tip{20, -22}, run: tip{21, -23}, up: tip{19, -40}, air: tip{20, -26}, airDown: tip{8, -12}, airSlant: tip{20, -22}, prone: tip{28, -12}},
}

// muzzleOf is where player i's shot starts, from their feet, as they stand and aim now.
func (g *Game) muzzleOf(i int32) (int32, int32) {
	p := &g.P[i]
	m := &muzzle[i]
	at := m.stand
	up := p.Aim == AimN || p.Aim == AimNE || p.Aim == AimNW
	switch {
	case p.Pose == Prone:
		at = m.prone
	case up:
		at = m.up
	case p.Pose == Air && p.Aim == AimS:
		at = m.airDown
	case p.Pose == Air && (p.Aim == AimSE || p.Aim == AimSW):
		at = m.airSlant
	case p.Pose == Air:
		at = m.air
	case p.Pose == Run:
		at = m.run
	}
	return at[0] * p.Facing, at[1]
}

// The way each aim points, in 256ths.
var aimDir = [8][2]int32{
	AimE: {256, 0}, AimNE: {181, -181}, AimN: {0, -256}, AimNW: {-181, -181},
	AimW: {-256, 0}, AimSW: {-181, 181}, AimS: {0, 256}, AimSE: {181, 181},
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

func (g *Game) addShot(sh Shot) {
	for s := range g.Shots {
		if g.Shots[s].Live == 0 {
			g.Shots[s] = sh
			return
		}
	}
}

func (g *Game) fire(i int32) {
	p := &g.P[i]
	w := guns[p.Weapon]
	mx, my := g.muzzleOf(i)
	d := aimDir[p.Aim]
	sh := Shot{Live: 1, Owner: i, Kind: p.Weapon, X: p.X + mx*Scale, Y: p.Y + my*Scale, VX: d[0] * w.speed / 256, VY: d[1] * w.speed / 256, Dmg: w.dmg, Pierce: w.pierce}
	g.event(EvShot, i, p.Weapon, sh.X, sh.Y)
	// Something right up against the gun, between the player and where the shot would start, takes
	// it at once.
	for t := range g.Things {
		th := &g.Things[t]
		if th.shootable() && th.X+th.W/2 > min(p.X, sh.X) && th.X-th.W/2 < max(p.X, sh.X) && sh.Y+shotHalf > th.Y-th.H && sh.Y-shotHalf < th.Y {
			g.damage(t, sh.Dmg, i)
			g.endShot(&sh)
			return
		}
	}
	g.addShot(sh)
	if p.Weapon == GunM {
		// Two more, a little to either side: turned by about twelve degrees.
		for _, sin := range [2]int32{54, -54} {
			side := sh
			side.VX = (sh.VX*250 - sh.VY*sin) / 256
			side.VY = (sh.VY*250 + sh.VX*sin) / 256
			g.addShot(side)
		}
	}
}

// shots moves every one of the players' shots, and ends it at a wall, off the screen, or in a thing.
func (g *Game) shots() {
	for s := range g.Shots {
		sh := &g.Shots[s]
		if sh.Live == 0 {
			continue
		}
		sh.X += sh.VX
		sh.Y += sh.VY
		if sh.X < g.CamX-16*Scale || sh.X > g.CamX+(ScreenW+16)*Scale || sh.Y < -32*Scale || sh.Y >= LevelH*Tile*Scale {
			sh.Live = 0
			continue
		}
		if g.At(tileOf(sh.X), tileOf(sh.Y)) == Solid {
			g.endShot(sh)
			g.event(EvSpark, 0, 0, sh.X, sh.Y)
			continue
		}
		for t := range g.Things {
			th := &g.Things[t]
			if !th.shootable() || sh.Last == int32(t)+1 || sh.X < th.X-th.W/2 || sh.X > th.X+th.W/2 || sh.Y+shotHalf < th.Y-th.H || sh.Y-shotHalf > th.Y {
				continue
			}
			g.damage(t, sh.Dmg, sh.Owner)
			if sh.Pierce > 0 {
				sh.Pierce--
				sh.Last = int32(t) + 1
				continue
			}
			g.endShot(sh)
			break
		}
	}
}

// endShot ends a shot; a Freaking huge one goes off, hurting everything near.
func (g *Game) endShot(sh *Shot) {
	sh.Live = 0
	if sh.Kind != GunF {
		return
	}
	g.event(EvBoom, 0, 0, sh.X, sh.Y)
	for t := range g.Things {
		th := &g.Things[t]
		if !th.shootable() {
			continue
		}
		dx, dy := th.X-sh.X, th.Y-th.H/2-sh.Y
		if dx > -boomReach-th.W/2 && dx < boomReach+th.W/2 && dy > -boomReach-th.H/2 && dy < boomReach+th.H/2 {
			g.damage(t, boomDmg, sh.Owner)
		}
	}
}

func (t *Thing) shootable() bool {
	return t.Active == 1 && t.Kind != Nothing && t.Kind != Pickup
}

// damage takes health off a thing, and ends it when it has none.
func (g *Game) damage(t int, dmg, by int32) {
	th := &g.Things[t]
	th.HP -= dmg
	th.Flash = 6
	mid := th.Y - th.H/2
	if th.HP > 0 {
		g.event(EvHit, th.Kind, by, th.X, mid)
		return
	}
	kind := th.Kind
	score := [kinds]int32{Grunt: 100, Hound: 100, Drone: 150, Turret: 200, Boss: 2000 + 500*g.Stage, Brute: 200, Thrower: 150, Torcher: 200}[kind]
	if th.Mod&Armoured != 0 {
		score *= 2
	}
	if isFoe(kind) {
		// One after another, kills are worth more: twice, three times, up to five.
		p := &g.P[by]
		p.Combo = min(p.Combo+1, comboMost)
		p.ComboT = comboTics
		score *= p.Combo
		if p.Combo > 1 {
			g.event(EvCombo, by, p.Combo, th.X, mid)
		}
	}
	g.award(by, score)
	look := int32(0)
	if isFoe(kind) {
		look = th.Aux << 8
	}
	g.event(EvDestroyed, kind|look, by, th.X, mid)
	switch kind {
	case Capsule:
		// What it held falls out.
		*th = Thing{Kind: Pickup, Active: 1, X: th.X, Y: th.Y, W: 14 * Scale, H: 14 * Scale, Aux: th.Aux}
	case Boss:
		th.Kind = Nothing
		g.clear()
	default:
		// Now and then one of them leaves a heart behind.
		if isFoe(kind) && g.Between(0, 13) == 0 {
			*th = Thing{Kind: Pickup, Active: 1, X: th.X, Y: th.Y, W: 14 * Scale, H: 14 * Scale, Aux: Heart}
		} else {
			th.Kind = Nothing
		}
	}
}

// addFoeShot fires an enemy's shot, if the heat allows another in the air.
func (g *Game) addFoeShot(e EShot, by int32) {
	live := int32(0)
	free := -1
	for s := range g.EShots {
		if g.EShots[s].Live == 1 {
			live++
		} else if free < 0 {
			free = s
		}
	}
	// The boss's shots are over and above what the rest may have in the air.
	if free < 0 || (by != Boss && live >= maxFoeShots(g.Stage)) {
		return
	}
	e.Live = 1
	g.EShots[free] = e
	g.event(EvFoeShot, by, e.Kind, e.X, e.Y)
}

// eshots moves the enemies' shots, and hurts whoever one reaches.
func (g *Game) eshots() {
	for s := range g.EShots {
		e := &g.EShots[s]
		if e.Live == 0 {
			continue
		}
		if e.Kind == 1 {
			e.VY += gravity / 2
		}
		e.X += e.VX
		e.Y += e.VY
		if e.Kind == 2 {
			e.Life--
			if e.Life <= 0 {
				e.Live = 0
				continue
			}
		}
		if e.X < g.CamX-24*Scale || e.X > g.CamX+(ScreenW+24)*Scale || e.Y < -200*Scale || e.Y >= LevelH*Tile*Scale {
			e.Live = 0
			continue
		}
		if e.Y >= 0 && g.At(tileOf(e.X), tileOf(e.Y)) == Solid {
			e.Live = 0
			g.event(EvSpark, 1, e.Kind, e.X, e.Y)
			continue
		}
		for i := int32(0); i < g.Seats; i++ {
			p := &g.P[i]
			if p.In == 0 || p.Pose == Dead {
				continue
			}
			l, t, r, b := p.box()
			if e.X >= l-2*Scale && e.X <= r+2*Scale && e.Y >= t && e.Y <= b {
				if p.Shield == 0 {
					e.Live = 0
				}
				g.hurt(i)
				break
			}
		}
	}
}

// camera moves the screen forward with whoever is furthest on, never back, and never so far that
// whoever is furthest behind falls off its left edge. It stops at the arena.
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
	arena := int32(arenaStart * Tile * Scale)
	target := min(lead-ScreenW*2/5*Scale, trail-halfW, arena)
	if target > g.CamX {
		g.CamX = target
	}
	// Near the arena the screen goes on by itself and shuts everyone in.
	if g.CamX > arena-200*Scale && g.CamX < arena {
		g.CamX = min(arena, g.CamX+384)
	}
}
