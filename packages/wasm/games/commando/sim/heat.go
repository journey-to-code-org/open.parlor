package sim

// The heat is the stage's number, and never falls: everything that makes the game hard is worked out
// from it here, so the whole curve is in one place. Some of it stops rising at a cap, where more
// would be unfair, not harder (a shot too fast to see); the budget and the bosses never stop.

// fireEvery is how many tics an enemy waits between shots.
func fireEvery(heat int32) int32 { return max(50, 150-8*heat) }

// windUp is how long an enemy shows it is about to fire before it does. It never gets short.
const windUp = 22

// foeShotSpeed is how fast an enemy's bullet goes, in units a tic: 1.4 px at the first stage, 3.25 at
// most.
func foeShotSpeed(heat int32) int32 { return min(832, 320+40*heat) }

// maxFoeShots is how many enemy shots may be in the air at once.
func maxFoeShots(heat int32) int32 { return min(MaxEShots-16, 5+3*heat) }

// extraHP is added to every enemy's health.
func extraHP(heat int32) int32 { return heat / 4 }

// budget is what a piece of level may spend on enemies: more the hotter, more the further into the
// stage (part runs from 0 to 3), and half as much again with two players.
func budget(heat, part, seats int32) int32 {
	b := 1 + heat + part
	if seats > 1 {
		b += b / 2
	}
	return b
}

// hardest is the hardest piece of level that may be used (pieces are rated 0 to 3).
func hardest(heat int32) int32 { return min(3, (heat-1)/2) }

// capsuleEvery is how many pieces of level go by between capsules: help gets rarer.
func capsuleEvery(heat int32) int32 { return min(6, 2+heat/3) }

// What an enemy costs, and from which stage it may appear.
func cost(kind int32) int32 {
	switch kind {
	case Drone:
		return 3
	case Turret:
		return 4
	case Brute, Thrower, Torcher:
		return 3
	}
	return 2
}

func unlocked(kind, heat int32) bool {
	switch kind {
	case Drone:
		return heat >= 2
	case Hound:
		return heat >= 3
	}
	return true
}

// modsFor picks the changes made to one enemy: none at first, likelier the hotter.
func (g *Game) modsFor(kind, heat int32) int32 {
	mod := int32(0)
	roll := func(from int32) bool { return heat >= from && g.Between(0, 99) < min(60, 12+6*(heat-from)) }
	if roll(4) {
		mod |= Armoured
	}
	if (kind == Grunt || kind == Turret || kind == Thrower) && roll(5) {
		mod |= Burst
	}
	if (kind == Turret || kind == Drone) && roll(6) {
		mod |= Lead
	}
	return mod
}

// bossHP is the boss's health.
func bossHP(heat, seats int32) int32 {
	hp := 110 + 30*heat
	if seats > 1 {
		hp += hp / 2
	}
	return hp
}

// bossEvery is how long the boss waits between attacks, before it is hurt.
func bossEvery(heat int32) int32 { return max(60, 150-9*heat) }
