package sim

import (
	"encoding/json"
	"flag"
	"os"
	"testing"
)

var update = flag.Bool("update", false, "write ../replay.json from the bots' game")

// Replay is a game as its seed and inputs, with what it must come to. ../replay.json is one, played
// by two bots; the page's tests play it again in the .wasm and must reach the same hash, which is
// the check that the module and native Go are the same game.
type Replay struct {
	Version int32      `json:"version"`
	Seed    uint32     `json:"seed"`
	Players int        `json:"players"`
	Inputs  [][3]int32 `json:"inputs"` // runs: player 1's byte, player 2's, for how many tics
	Tics    int32      `json:"tics"`
	Stage   int32      `json:"stage"`
	Score   int32      `json:"score"`
	Hash    uint32     `json:"hash"`
}

func (r *Replay) play() *Game {
	g := &Game{}
	g.Reset(r.Seed, r.Players)
	for _, run := range r.Inputs {
		for n := int32(0); n < run[2]; n++ {
			g.Step([2]uint8{uint8(run[0]), uint8(run[1])})
		}
	}
	return g
}

// botGame plays bots from a game's start until it is over or the tics run out, and gives the inputs
// as runs, and how many hearts were lost.
func botGame(g *Game, tics int) (runs [][3]int32, hurts int) {
	for t := 0; t < tics && g.Phase != Over; t++ {
		var in [2]uint8
		for i := int32(0); i < g.Seats; i++ {
			in[i] = g.Bot(i)
		}
		if n := len(runs); n > 0 && runs[n-1][0] == int32(in[0]) && runs[n-1][1] == int32(in[1]) {
			runs[n-1][2]++
		} else {
			runs = append(runs, [3]int32{int32(in[0]), int32(in[1]), 1})
		}
		g.Step(in)
		for e := int32(0); e < g.Events; e++ {
			if k := g.Ev[e].Kind; k == EvHurt || k == EvDied {
				hurts++
			}
		}
	}
	return
}

func TestReplay(t *testing.T) {
	const path = "../replay.json"
	if *update {
		g := &Game{}
		g.Reset(7, 2)
		runs, _ := botGame(g, 60*90)
		r := Replay{Version: Version, Seed: 7, Players: 2, Inputs: runs, Tics: g.Tic, Stage: g.Stage, Score: g.P[0].Score + g.P[1].Score, Hash: g.Hash()}
		b, _ := json.Marshal(r)
		if err := os.WriteFile(path, append(b, '\n'), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var r Replay
	if err := json.Unmarshal(b, &r); err != nil {
		t.Fatal(err)
	}
	if r.Version != Version {
		t.Fatalf("replay.json is for version %d, the game is %d: go test ./sim -update", r.Version, Version)
	}
	g := r.play()
	if g.Tic != r.Tics || g.Stage != r.Stage || g.P[0].Score+g.P[1].Score != r.Score || g.Hash() != r.Hash {
		t.Fatalf("the replay came to tic %d, stage %d, score %d, hash %d; replay.json says %d, %d, %d, %d (if the game was meant to change: bump Version and go test ./sim -update)",
			g.Tic, g.Stage, g.P[0].Score+g.P[1].Score, g.Hash(), r.Tics, r.Stage, r.Score, r.Hash)
	}
	if r.Tics < 1200 || r.Score == 0 {
		t.Fatalf("the bots' game in replay.json should last and score: %d tics, score %d", r.Tics, r.Score)
	}
}

// noise is a made-up player: whatever a small generator of its own says, held for a few tics.
func noise(seed uint32, tics int) [][2]uint8 {
	x := seed | 1
	out := make([][2]uint8, tics)
	var cur [2]uint8
	for t := range out {
		x ^= x << 13
		x ^= x >> 17
		x ^= x << 5
		if x%7 == 0 {
			cur = [2]uint8{uint8(x>>8) | Right, uint8(x>>16) | Fire}
		}
		out[t] = cur
	}
	return out
}

func TestSameSeedSameInputsSameGame(t *testing.T) {
	for seed := uint32(1); seed <= 20; seed++ {
		in := noise(seed, 4000)
		a, b := &Game{}, &Game{}
		a.ResetAt(seed, 2, int32(seed%9)+1, false)
		b.ResetAt(seed, 2, int32(seed%9)+1, false)
		for _, x := range in {
			a.Step(x)
			b.Step(x)
		}
		if a.Hash() != b.Hash() || *a != *b {
			t.Fatalf("seed %d: two games with the same inputs differ", seed)
		}
	}
}

func TestSavedGameCarriesOn(t *testing.T) {
	in := noise(99, 3000)
	whole := &Game{}
	whole.ResetAt(99, 2, 4, false)
	var saved Game
	for i, x := range in {
		if i == 1200 {
			saved = *whole // a save is a copy
		}
		whole.Step(x)
	}
	resumed := saved
	for _, x := range in[1200:] {
		resumed.Step(x)
	}
	if resumed.Hash() != whole.Hash() {
		t.Fatal("a game saved and carried on differs from the game played straight through")
	}
}

func TestStepAllocatesNothing(t *testing.T) {
	g := &Game{}
	g.ResetAt(3, 2, 6, false)
	in := noise(3, 600)
	i := 0
	allocs := testing.AllocsPerRun(1500, func() {
		g.Step(in[i%len(in)])
		i++
	})
	if allocs != 0 {
		t.Fatalf("a step allocated %v times", allocs)
	}
}

// ---- the levels ----

func TestPiecesAreWellMade(t *testing.T) {
	for i, p := range pieces {
		w := len(p.rows[0])
		if len(p.rows) > LevelH || w > 24 {
			t.Fatalf("piece %d is %d by %d", i, w, len(p.rows))
		}
		if p.in != groundRow && p.in != groundRow-2 || p.out != groundRow && p.out != groundRow-2 {
			t.Fatalf("piece %d comes in at row %d and goes out at %d", i, p.in, p.out)
		}
		// No pit wider than three tiles: the bottom row says where the pits are.
		gap := 0
		for _, c := range p.rows[len(p.rows)-1] {
			if c == '#' {
				gap = 0
			} else if gap++; gap > 3 {
				t.Fatalf("piece %d has a pit wider than three tiles", i)
			}
		}
	}
}

func TestAStageIsItsSeedAndNumber(t *testing.T) {
	a, b, c := &Game{}, &Game{}, &Game{}
	a.ResetAt(5, 1, 3, false)
	b.ResetAt(6, 1, 3, false)
	if a.Tiles == b.Tiles {
		t.Fatal("seeds 5 and 6 made the same third stage")
	}
	// Played through to, a stage is the stage it would be if started at.
	c.ResetAt(5, 1, 1, true)
	for n := 0; n < 20000 && c.Stage < 3; n++ {
		c.Step([2]uint8{c.Bot(0), 0})
	}
	d := &Game{}
	d.ResetAt(5, 1, 3, true)
	if c.Stage != 3 || c.Tiles != d.Tiles {
		t.Fatalf("stage 3 reached by playing (stage %d) is not stage 3 as started at", c.Stage)
	}
	if a.Tiles != d.Tiles {
		t.Fatal("a stage's ground should be the same with and without its enemies")
	}
}

func TestABotCrossesEveryStage(t *testing.T) {
	seeds := uint32(400)
	if testing.Short() {
		seeds = 40
	}
	used := make([]bool, LevelW*LevelH)
	for _, heat := range []int32{1, 2, 3, 5, 7, 12, 30} {
		for seed := uint32(1); seed <= seeds; seed++ {
			g := &Game{}
			g.ResetAt(seed, 1+int(seed%2), heat, true)
			for i, tile := range g.Tiles {
				used[i] = used[i] || tile != Empty
			}
			for n := 0; n < 5000 && g.Stage == heat; n++ {
				g.Step([2]uint8{g.Bot(0), g.Bot(1)})
			}
			if g.Stage != heat+1 || g.P[0].Lives != lives {
				t.Fatalf("seed %d, stage %d: the bot didn't cross it clean (stage %d, x %d, lives %d)", seed, heat, g.Stage, g.P[0].X/Scale, g.P[0].Lives)
			}
		}
	}
}

func count(g *Game, kind int32) (n int) {
	for _, th := range g.Things {
		if th.Kind == kind {
			n++
		}
	}
	return
}

func TestStagesFillUpAsTheyGetHotter(t *testing.T) {
	foes := func(heat int32) (total int, seen [kinds]int, modded int) {
		for seed := uint32(1); seed <= 60; seed++ {
			g := &Game{}
			g.ResetAt(seed, 1, heat, false)
			for _, th := range g.Things {
				if isFoe(th.Kind) {
					total++
					seen[th.Kind]++
					if th.Mod != 0 {
						modded++
					}
				}
			}
			if count(g, Boss) != 1 || count(g, Capsule) < 1 {
				t.Fatalf("seed %d stage %d: %d bosses, %d capsules", seed, heat, count(g, Boss), count(g, Capsule))
			}
		}
		return
	}
	first, kinds1, mods1 := foes(1)
	third, kinds3, _ := foes(3)
	tenth, _, mods10 := foes(10)
	if !(first < third && third < tenth) {
		t.Fatalf("enemies over 60 seeds: %d at stage 1, %d at 3, %d at 10: should rise", first, third, tenth)
	}
	if kinds1[Drone]+kinds1[Hound] != 0 || kinds3[Drone] == 0 || kinds3[Hound] == 0 {
		t.Fatalf("drones and hounds come in after the first stage: %v then %v", kinds1, kinds3)
	}
	if mods1 != 0 || mods10 == 0 {
		t.Fatalf("armour and the rest come in later: %d at stage 1, %d at 10", mods1, mods10)
	}
	t.Logf("enemies a stage: %.1f at stage 1, %.1f at 3, %.1f at 10", float64(first)/60, float64(third)/60, float64(tenth)/60)
}

func TestTheCurveOnlyRises(t *testing.T) {
	for h := int32(1); h < 60; h++ {
		if fireEvery(h+1) > fireEvery(h) || foeShotSpeed(h+1) < foeShotSpeed(h) || maxFoeShots(h+1) < maxFoeShots(h) ||
			budget(h+1, 0, 1) <= budget(h, 0, 1) || bossHP(h+1, 1) <= bossHP(h, 1) || bossEvery(h+1) > bossEvery(h) || hardest(h+1) < hardest(h) {
			t.Fatalf("something gets easier from stage %d to %d", h, h+1)
		}
	}
	// What would be unfair stops: a shot is never faster than 3.25 px a tic, nor the wait under 50.
	if foeShotSpeed(1000) > 832 || fireEvery(1000) < 50 || windUp < 20 {
		t.Fatal("a cap is gone")
	}
}

func TestHotStagesHurtMore(t *testing.T) {
	hurts := func(heat int32) (total int) {
		for seed := uint32(1); seed <= 40; seed++ {
			g := &Game{}
			g.ResetAt(seed, 1, heat, false)
			g.P[0].Lives = 99
			_, h := botGame(g, 2400)
			total += h
		}
		return
	}
	one, five, twelve := hurts(1), hurts(5), hurts(12)
	t.Logf("hearts a bot loses in 40 seconds, over 40 seeds: %d at stage 1, %d at 5, %d at 12", one, five, twelve)
	if !(one < five && five < twelve) {
		t.Fatalf("a hotter stage should hurt the same bot more: %d, %d, %d", one, five, twelve)
	}
}

func TestABotCanFinishTheFirstStage(t *testing.T) {
	wins := 0
	for seed := uint32(1); seed <= 60; seed++ {
		g := &Game{}
		g.Reset(seed, 1)
		for n := 0; n < 60*150 && g.Phase != Over && g.Stage == 1; n++ {
			g.Step([2]uint8{g.Bot(0), 0})
		}
		if g.Stage == 2 {
			wins++
		} else if testing.Verbose() {
			t.Logf("seed %d: ended at x %d of %d, boss %d of %d, tic %d", seed, g.P[0].X/Scale, arenaStart*Tile, g.Things[max(g.Boss-1, 0)].HP, g.BossMax, g.Tic)
		}
	}
	t.Logf("the bot beat the first stage and its boss on %d of 60 seeds", wins)
	if wins < 15 {
		t.Fatalf("the first stage should be within a simple bot's reach: %d of 60", wins)
	}
}

// ---- moving about, on ground laid by hand ----

// field is a game of flat ground with nothing on it, for laying out a test.
func field(players int) *Game {
	g := &Game{}
	g.ResetAt(1, players, 1, true)
	g.Tiles = [LevelW * LevelH]uint8{}
	g.fill(0, groundRow, LevelW-1, LevelH-1, Solid)
	return g
}

func (g *Game) fill(x0, y0, x1, y1 int, tile uint8) {
	for y := y0; y <= y1; y++ {
		for x := x0; x <= x1; x++ {
			g.Tiles[y*LevelW+x] = tile
		}
	}
}

const floor = groundRow * Tile * Scale

func steps(g *Game, n int, in uint8) {
	for i := 0; i < n; i++ {
		g.Step([2]uint8{in, 0})
	}
}

func TestStandingAndRunning(t *testing.T) {
	g := field(1)
	steps(g, 120, 0)
	if p := g.P[0]; p.Ground != 1 || p.Y != floor || p.Pose != Stand {
		t.Fatalf("a player left alone should stand on the ground: %+v", p)
	}
	x := g.P[0].X
	steps(g, 20, Right)
	if got := g.P[0].X - x; got != 20*runSpeed || g.P[0].Pose != Run {
		t.Fatalf("20 tics running moved %d units, not %d", got, 20*runSpeed)
	}
}

func apex(hold int) int32 {
	g := field(1)
	best := int32(floor)
	for i := 0; i < 90; i++ {
		in := uint8(0)
		if i < hold {
			in = Jump
		}
		g.Step([2]uint8{in, 0})
		best = min(best, g.P[0].Y)
	}
	return (floor - best) / Scale
}

func TestJumpHeight(t *testing.T) {
	if h := apex(60); h < 46 || h > 52 {
		t.Fatalf("a full jump went %d px high, not about 48", h)
	}
	if short, full := apex(4), apex(60); short >= full*2/3 {
		t.Fatalf("letting go of jump early should make it lower: %d against %d", short, full)
	}
}

func TestPitsAndLives(t *testing.T) {
	g := field(1)
	g.fill(10, groundRow, 14, LevelH-1, Empty)
	g.P[0].X = 8 * Tile * Scale
	for i := 0; i < 200 && g.P[0].Pose != Dead; i++ {
		g.Step([2]uint8{Right, 0})
	}
	if g.P[0].Pose != Dead || g.P[0].Lives != lives-1 {
		t.Fatalf("running into the pit should cost a life: %+v", g.P[0])
	}
	steps(g, respawn+60, 0)
	if p := g.P[0]; p.Pose == Dead || p.Ground != 1 || p.Shield == 0 || p.HP != hearts {
		t.Fatalf("a player should come back, standing, shielded, whole: %+v", p)
	}
	for life := 1; life < lives; life++ {
		g.P[0].X, g.P[0].Y = 12*Tile*Scale, floor+Scale
		steps(g, respawn+120, 0)
	}
	if g.Phase != Over {
		t.Fatalf("three deaths should end the game: phase %d, lives %d", g.Phase, g.P[0].Lives)
	}
}

func TestWalkways(t *testing.T) {
	g := field(1)
	g.fill(2, groundRow-2, 8, groundRow-2, Walkway)
	g.fill(20, groundRow-4, 26, groundRow-4, Walkway)
	g.P[0].X = 5 * Tile * Scale
	steps(g, 40, Jump)
	steps(g, 30, 0)
	if g.P[0].Y != (groundRow-2)*Tile*Scale || g.P[0].Ground != 1 {
		t.Fatalf("jumping up through a walkway two tiles up should land on it: y %d", g.P[0].Y/Scale)
	}
	steps(g, 1, Down|Jump)
	steps(g, 60, 0)
	if g.P[0].Y != floor {
		t.Fatalf("down and jump should drop through to the ground: y %d", g.P[0].Y/Scale)
	}
	g.P[0].X = 23 * Tile * Scale
	steps(g, 60, Jump)
	steps(g, 30, 0)
	if g.P[0].Y != floor {
		t.Fatal("a walkway four tiles up is out of reach from the ground")
	}
}

func TestCameraOnlyGoesForward(t *testing.T) {
	g := field(1)
	steps(g, 300, Right)
	cam := g.CamX
	if cam == 0 {
		t.Fatal("the camera didn't follow")
	}
	steps(g, 300, Left)
	if g.CamX != cam || g.P[0].X != cam+halfW {
		t.Fatalf("the camera went back, or the player left the screen: x %d, camera %d then %d", g.P[0].X/Scale, cam/Scale, g.CamX/Scale)
	}
}

func TestEightAims(t *testing.T) {
	cases := []struct {
		in     uint8
		ground bool
		aim    int32
	}{
		{0, true, AimE}, {Up, true, AimN}, {Up | Right, true, AimNE}, {Up | Left, true, AimNW},
		{Left, true, AimW}, {Down | Right, false, AimSE}, {Down, false, AimS}, {Down | Left, false, AimSW},
		{Down | Right | Hold, true, AimSE},
	}
	for _, c := range cases {
		g := field(1)
		g.P[0].X = 10 * Tile * Scale
		if !c.ground {
			g.P[0].Y -= 40 * Scale
			g.P[0].Ground = 0
		}
		g.Step([2]uint8{c.in | Fire, 0})
		sh := g.Shots[0]
		if g.P[0].Aim != c.aim || sh.Live != 1 || aimOf(sh.VX, sh.VY) != c.aim {
			t.Fatalf("input %08b: aim %d, shot going %d,%d, wanted aim %d", c.in, g.P[0].Aim, sh.VX, sh.VY, c.aim)
		}
	}
}

// ---- fighting ----

// facing stands a player on the field with one enemy a way in front, awake.
func facing(kind int32, away int32) *Game {
	g := field(1)
	g.Peace = 0
	g.P[0].X = 100 * Scale
	g.addFoe(kind, 100+away, groundRow*Tile, 0)
	steps(g, 1, 0)
	return g
}

func TestShootingAGrunt(t *testing.T) {
	g := facing(Grunt, 120)
	for i := 0; i < 200 && count(g, Grunt) == 1; i++ {
		g.Step([2]uint8{Fire, 0})
	}
	if count(g, Grunt) != 0 || g.P[0].Score != 100 || g.P[0].Combo != 1 {
		t.Fatalf("two pistol shots should down a grunt for 100: score %d", g.P[0].Score)
	}
}

func TestEnemiesShowTheyAreAboutToFireAndThenHurt(t *testing.T) {
	g := facing(Grunt, 160)
	wound, fired := 0, false
	for i := 0; i < 600 && g.P[0].HP == hearts; i++ {
		g.Step([2]uint8{0, 0})
		for _, th := range g.Things {
			if th.Kind == Grunt && th.State == 1 && !fired {
				wound++
			}
		}
		for e := int32(0); e < g.Events; e++ {
			fired = fired || g.Ev[e].Kind == EvFoeShot
		}
	}
	if !fired || wound < windUp-1 {
		t.Fatalf("a grunt should wind up for %d tics before its first shot: %d, fired %v", windUp, wound, fired)
	}
	if p := g.P[0]; p.HP != hearts-1 || p.Shield == 0 || p.Lives != lives {
		t.Fatalf("standing in front of a grunt should cost a heart, not a life: %+v", p)
	}
	// Lying down, its shots go over.
	g = facing(Grunt, 160)
	steps(g, 600, Down)
	if g.P[0].HP != hearts {
		t.Fatal("a grunt's shot should pass over a player lying down")
	}
}

func TestThreeHeartsAreALife(t *testing.T) {
	g := field(1)
	for n := 0; n < hearts; n++ {
		g.P[0].Shield = 0
		g.hurt(0)
	}
	if p := g.P[0]; p.Pose != Dead || p.Lives != lives-1 {
		t.Fatalf("three hits should cost a life: %+v", p)
	}
}

func TestCapsulesAndWeapons(t *testing.T) {
	for weapon := int32(GunS); weapon <= Heart; weapon++ {
		g := field(1)
		g.P[0].X = 100 * Scale
		g.P[0].HP = 1
		g.add(Thing{Kind: Capsule, Active: 1, X: 160 * Scale, Y: floor - 16*Scale, W: 14 * Scale, H: 18 * Scale, HP: 1, Aux: weapon})
		steps(g, 30, Fire)
		if count(g, Capsule) != 0 || count(g, Pickup) != 1 {
			t.Fatalf("a shot capsule should drop what it holds: %d capsules, %d pickups", count(g, Capsule), count(g, Pickup))
		}
		steps(g, 80, Right)
		if weapon == Heart {
			if g.P[0].HP != 2 || g.P[0].Weapon != Pistol {
				t.Fatalf("a heart should give a heart back: %+v", g.P[0])
			}
			continue
		}
		if g.P[0].Weapon != weapon || count(g, Pickup) != 0 {
			t.Fatalf("walking into pickup %d should arm the player with it: weapon %d", weapon, g.P[0].Weapon)
		}
		// What each fires: M three at once, the rest one; none more in the air than it may have.
		g.Shots = [MaxShots]Shot{}
		g.P[0].Cooldown = 0
		steps(g, 1, Fire|Hold)
		want := int32(1)
		if weapon == GunM {
			want = 3
		}
		if n := g.shotsOf(0); n != want {
			t.Fatalf("weapon %d fired %d shots at once, not %d", weapon, n, want)
		}
		most := int32(0)
		for i := 0; i < 120; i++ {
			g.Step([2]uint8{Fire | Hold | Up, 0})
			most = max(most, g.shotsOf(0))
		}
		if most > guns[weapon].most {
			t.Fatalf("weapon %d had %d shots in the air, more than %d", weapon, most, guns[weapon].most)
		}
	}
}

func TestLargeGoesThroughAndHugeBlowsUp(t *testing.T) {
	line := func(weapon int32) *Game {
		g := field(1)
		g.Peace = 0
		g.P[0].X, g.P[0].Weapon = 100*Scale, weapon
		for _, x := range []int32{200, 220, 240} {
			g.addFoe(Grunt, x, groundRow*Tile, 0)
		}
		steps(g, 1, 0)
		steps(g, 1, Fire)
		for i := range g.Things {
			g.Things[i].Timer = 9999
		}
		steps(g, 50, 0)
		return g
	}
	if n := count(line(Pistol), Grunt); n != 3 {
		t.Fatalf("one pistol shot should down nobody: %d grunts left", n)
	}
	if n := count(line(GunL), Grunt); n != 0 {
		t.Fatalf("one Large round should go through three grunts in a line: %d left", n)
	}
	if n := count(line(GunF), Grunt); n != 0 {
		t.Fatalf("one Freaking huge shell should take three grunts standing together: %d left", n)
	}
}

func TestTheBossEndsTheStage(t *testing.T) {
	g := &Game{}
	g.Reset(11, 1)
	if count(g, Boss) != 1 || g.Boss != 0 {
		t.Fatal("a stage has one boss, asleep")
	}
	// Carry the player to the arena.
	g.P[0].X = (arenaStart + 1) * Tile * Scale
	g.CamX = (arenaStart - 20) * Tile * Scale
	g.P[0].Shield = 1 << 20
	steps(g, 400, 0)
	if g.Boss == 0 || g.BossMax != bossHP(1, 1) {
		t.Fatalf("the boss should wake when the screen reaches the arena: %d, %d", g.Boss, g.BossMax)
	}
	shots := 0
	for i := 0; i < 900; i++ {
		g.Step([2]uint8{0, 0})
		for e := int32(0); e < g.Events; e++ {
			if g.Ev[e].Kind == EvFoeShot && g.Ev[e].A == Boss {
				shots++
			}
		}
	}
	if shots < 6 {
		t.Fatalf("the boss should attack: %d shots in 15 seconds", shots)
	}
	score := g.P[0].Score
	g.damage(int(g.Boss-1), 100000, 0)
	// 2,500 for the boss, 2,000 more for coming through unhurt, and something for being quick.
	if gained := g.P[0].Score - score; g.Phase != Cleared || gained < 2500+flawless || gained > 2500+flawless+parTics/2 || count(g, Boss) != 0 {
		t.Fatalf("downing the boss unhurt clears the stage for 4500 and a bonus for speed: phase %d, score +%d", g.Phase, gained)
	}
	g.P[0].Weapon = GunM
	steps(g, between+1, 0)
	if g.Phase != Playing || g.Stage != 2 || g.CamX != 0 || g.P[0].X != 48*Scale || g.P[0].Weapon != GunM || g.P[0].HP != hearts {
		t.Fatalf("the next stage should start, with the weapon kept: phase %d stage %d %+v", g.Phase, g.Stage, g.P[0])
	}
}

func TestBossArmsComeFromTheSeed(t *testing.T) {
	var seen [3]bool
	for seed := uint32(1); seed < 40; seed++ {
		g := &Game{}
		g.Reset(seed, 1)
		for _, th := range g.Things {
			if th.Kind == Boss {
				a, b := th.Aux&15, th.Aux>>4
				if a == b || a > 2 || b > 2 {
					t.Fatalf("seed %d: arms %d and %d", seed, a, b)
				}
				seen[a], seen[b] = true, true
			}
		}
	}
	if seen != [3]bool{true, true, true} {
		t.Fatalf("every arm should turn up over 40 seeds: %v", seen)
	}
}

func TestDrawList(t *testing.T) {
	g := facing(Turret, 150)
	steps(g, 30, Fire)
	var f Frame
	f.Fill(g)
	var kinds [5]int
	for r := int32(0); r < f.Hud[HDraws]; r++ {
		kinds[f.Rows[r*DrawCols+DKind]]++
	}
	if kinds[DrawPlayer] != 1 || kinds[DrawShot] == 0 || kinds[DrawThing] != 1 || f.Hud[HTic] != 31 || f.Hud[HPlayer] != lives || f.Hud[HPlayer+2] != hearts || f.Hud[HStage] != 1 {
		t.Fatalf("draw list: %v, hud %v", kinds, f.Hud)
	}
}

// ---- the places ----

func TestEachPlaceHasItsOwnEnemies(t *testing.T) {
	for place := int32(0); place < Places; place++ {
		who := rosters[place]
		allowed := [kinds]bool{}
		for _, k := range who.ground {
			allowed[k] = true
		}
		allowed[who.air], allowed[who.perch] = true, true
		var seen [kinds]int
		// The second time round, so everything has been let in.
		stage := Places + place + 1
		if PlaceOf(stage) != place {
			t.Fatalf("stage %d should be in place %d", stage, place)
		}
		for seed := uint32(1); seed <= 30; seed++ {
			g := &Game{}
			g.ResetAt(seed, 1, stage, false)
			for _, th := range g.Things {
				if isFoe(th.Kind) {
					seen[th.Kind]++
					if !allowed[th.Kind] {
						t.Fatalf("place %d has a thing of kind %d, which is not on its list", place, th.Kind)
					}
				}
			}
		}
		for k := int32(1); k < kinds; k++ {
			if allowed[k] && isFoe(k) && seen[k] == 0 {
				t.Fatalf("place %d never had its kind %d over 30 seeds", place, k)
			}
		}
	}
}

func TestABruteHasToSwing(t *testing.T) {
	g := facing(Brute, 120)
	// It walks up without hurting, draws back for the wind-up, and then it hurts.
	swung := 0
	for i := 0; i < 400 && g.P[0].HP == hearts; i++ {
		g.Step([2]uint8{0, 0})
		for _, th := range g.Things {
			if th.Kind == Brute && th.State == 1 && th.Timer > 0 {
				swung++
			}
		}
	}
	if g.P[0].HP != hearts-1 || swung < windUp-1 {
		t.Fatalf("a brute should draw back for %d tics and then hurt: %d, hearts %d", windUp, swung, g.P[0].HP)
	}
	// Step back while it draws back, and it misses.
	g = facing(Brute, 120)
	for i, done := 0, false; i < 400 && !done; i++ {
		in := uint8(0)
		for _, th := range g.Things {
			if th.Kind == Brute && th.State == 1 {
				in = Left
			}
		}
		g.Step([2]uint8{in, 0})
		for e := int32(0); e < g.Events; e++ {
			done = done || g.Ev[e].Kind == EvSwing
		}
	}
	if g.P[0].HP != hearts {
		t.Fatal("backing away from a brute as it draws back should make it miss")
	}
}

func TestAThrowerLobs(t *testing.T) {
	g := facing(Thrower, 200)
	lobbed := false
	for i := 0; i < 600 && g.P[0].HP == hearts; i++ {
		g.Step([2]uint8{0, 0})
		for _, e := range g.EShots {
			if e.Live == 1 && e.Kind == 1 && e.VY < 0 {
				lobbed = true
			}
		}
	}
	if !lobbed || g.P[0].HP != hearts-1 {
		t.Fatalf("a thrower's lob should go up and come down on someone standing still: lobbed %v, hearts %d", lobbed, g.P[0].HP)
	}
}

func TestATorchersFireGoesOverSomeoneLyingDown(t *testing.T) {
	g := facing(Torcher, 80)
	steps(g, 500, 0)
	if g.P[0].HP == hearts {
		t.Fatal("standing in a torcher's fire should hurt")
	}
	g = facing(Torcher, 80)
	steps(g, 500, Down)
	if g.P[0].HP != hearts {
		t.Fatal("a torcher's fire should go over a player lying down")
	}
}

// ---- what makes it kinder and quicker to play ----

func TestAJumpJustAfterTheEdgeStillCounts(t *testing.T) {
	g := field(1)
	g.fill(10, groundRow, 20, LevelH-1, Empty)
	g.P[0].X = 9*Tile*Scale + 8*Scale
	// Run off the edge, and press jump a few tics later, in the air.
	for g.P[0].Ground == 1 {
		g.Step([2]uint8{Right, 0})
	}
	steps(g, 3, Right)
	y := g.P[0].Y
	steps(g, 6, Right|Jump)
	if g.P[0].Y >= y {
		t.Fatal("a jump pressed three tics after leaving an edge should still happen")
	}
	// But not long after.
	g = field(1)
	g.fill(10, groundRow, 20, LevelH-1, Empty)
	g.P[0].X = 9*Tile*Scale + 8*Scale
	for g.P[0].Ground == 1 {
		g.Step([2]uint8{Right, 0})
	}
	steps(g, coyoteTics+3, Right)
	y = g.P[0].Y
	steps(g, 6, Right|Jump)
	if g.P[0].Y < y {
		t.Fatal("a jump pressed long after leaving an edge should not happen")
	}
}

func TestAJumpPressedJustBeforeLandingStillCounts(t *testing.T) {
	g := field(1)
	for steps(g, 1, Jump); g.P[0].VY <= 0; {
		g.Step([2]uint8{Jump, 0})
	}
	steps(g, 1, 0)
	// Coming down: press jump a few tics above the ground and let go again.
	for g.P[0].Y < floor-12*Scale {
		g.Step([2]uint8{0, 0})
	}
	steps(g, 1, Jump)
	jumped := false
	for i := 0; i < 12; i++ {
		g.Step([2]uint8{Jump, 0})
		for e := int32(0); e < g.Events; e++ {
			jumped = jumped || g.Ev[e].Kind == EvJump
		}
	}
	if !jumped {
		t.Fatal("a jump pressed just before landing should happen on landing")
	}
}

func TestTheDash(t *testing.T) {
	g := field(1)
	x := g.P[0].X
	steps(g, 1, Special)
	steps(g, dashTics-1, 0)
	if moved := g.P[0].X - x; moved != dashTics*dashSpeed {
		t.Fatalf("a dash should carry %d units, not %d", dashTics*dashSpeed, moved)
	}
	// Nothing hurts in it, and it can't be done again at once.
	g = field(1)
	steps(g, 1, Special)
	g.hurt(0)
	if g.P[0].HP != hearts {
		t.Fatal("a dash should go through what would hurt")
	}
	steps(g, dashTics, 0)
	x = g.P[0].X
	steps(g, 1, 0)
	steps(g, 3, Special)
	if g.P[0].X != x {
		t.Fatal("a second dash should have to wait")
	}
	// In the air it holds its height, once to a jump.
	g = field(1)
	steps(g, 12, Jump)
	y := g.P[0].Y
	steps(g, 1, Jump|Special)
	steps(g, dashTics-1, Jump)
	if g.P[0].Y > y {
		t.Fatal("a dash in the air should not fall")
	}
	g.P[0].DashCool = 0
	x = g.P[0].X
	steps(g, 1, 0)
	steps(g, 3, Special)
	if g.P[0].X != x || g.P[0].Ground == 1 {
		t.Fatalf("there should be one dash to a jump: moved %d", g.P[0].X-x)
	}
}

func TestCombosAndLives(t *testing.T) {
	g := field(1)
	g.Peace = 0
	// Six grunts downed one after another: 100, 200, 300, 400, 500, 500.
	for n := 0; n < 6; n++ {
		g.addFoe(Grunt, 300, groundRow*Tile, 0)
		for i := range g.Things {
			if g.Things[i].Kind == Grunt {
				g.Things[i].Active = 1
				g.damage(i, 99, 0)
			}
		}
	}
	if g.P[0].Score != 2000 || g.P[0].Combo != comboMost {
		t.Fatalf("six kills in a row should be worth 2000 at a combo of %d: %d at %d", comboMost, g.P[0].Score, g.P[0].Combo)
	}
	// It lapses in time, and being hurt ends it.
	steps(g, comboTics+1, 0)
	if g.P[0].Combo != 0 {
		t.Fatal("a combo should lapse")
	}
	// A life at every 20,000.
	g.award(0, lifeEvery*2-2000)
	if g.P[0].Lives != lives+2 {
		t.Fatalf("40,000 points should have earned two lives: %d", g.P[0].Lives)
	}
	g.P[0].Lives = mostLives
	g.award(0, lifeEvery)
	if g.P[0].Lives != mostLives {
		t.Fatal("lives stop at nine")
	}
}

func TestBeingHurtCostsTheFlawlessBonus(t *testing.T) {
	bonus := func(hurt bool) int32 {
		g := &Game{}
		g.Reset(11, 1)
		if hurt {
			g.hurt(0)
		}
		g.Played = parTics // no bonus for speed
		before := g.P[0].Score
		for i := range g.Things {
			if g.Things[i].Kind == Boss {
				g.Things[i].Active = 1
				g.damage(i, 100000, 0)
			}
		}
		return g.P[0].Score - before - 2500
	}
	if clean, hit := bonus(false), bonus(true); clean != flawless || hit != 0 {
		t.Fatalf("clearing a stage unhurt is worth %d more, and nothing if hurt: %d and %d", flawless, clean, hit)
	}
}
