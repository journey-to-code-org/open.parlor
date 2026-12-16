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
	Phase   int32      `json:"phase"`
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

// botGame plays bots until the game ends or the tics run out, and gives the inputs as runs.
func botGame(seed uint32, players int, tics int) (*Game, [][3]int32) {
	g := &Game{}
	g.Reset(seed, players)
	var runs [][3]int32
	for t := 0; t < tics && g.Phase == Playing; t++ {
		var in [2]uint8
		for i := 0; i < players; i++ {
			in[i] = g.Bot(int32(i))
		}
		if n := len(runs); n > 0 && runs[n-1][0] == int32(in[0]) && runs[n-1][1] == int32(in[1]) {
			runs[n-1][2]++
		} else {
			runs = append(runs, [3]int32{int32(in[0]), int32(in[1]), 1})
		}
		g.Step(in)
	}
	return g, runs
}

func TestReplay(t *testing.T) {
	const path = "../replay.json"
	if *update {
		g, runs := botGame(7, 2, 60*60*3)
		r := Replay{Version: Version, Seed: 7, Players: 2, Inputs: runs, Tics: g.Tic, Phase: g.Phase, Score: g.P[0].Score + g.P[1].Score, Hash: g.Hash()}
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
	if g.Tic != r.Tics || g.Phase != r.Phase || g.P[0].Score+g.P[1].Score != r.Score || g.Hash() != r.Hash {
		t.Fatalf("the replay came to tic %d, phase %d, score %d, hash %d; replay.json says %d, %d, %d, %d (if the game was meant to change: bump Version and go test ./sim -update)",
			g.Tic, g.Phase, g.P[0].Score+g.P[1].Score, g.Hash(), r.Tics, r.Phase, r.Score, r.Hash)
	}
	if r.Phase != Cleared || r.Score == 0 {
		t.Fatalf("the bots' game in replay.json should clear the level and score: phase %d, score %d", r.Phase, r.Score)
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
			cur = [2]uint8{uint8(x >> 8), uint8(x >> 16)}
			cur[0] |= Right // drift right, so the camera moves
		}
		out[t] = cur
	}
	return out
}

func TestSameSeedSameInputsSameGame(t *testing.T) {
	for seed := uint32(1); seed <= 20; seed++ {
		in := noise(seed, 4000)
		a, b := &Game{}, &Game{}
		a.Reset(seed, 2)
		b.Reset(seed, 2)
		for _, x := range in {
			a.Step(x)
			b.Step(x)
		}
		if a.Hash() != b.Hash() || *a != *b {
			t.Fatalf("seed %d: two games with the same inputs differ", seed)
		}
	}
}

func TestDifferentSeedsPlaceTargetsDifferently(t *testing.T) {
	a, b := &Game{}, &Game{}
	a.Reset(1, 1)
	b.Reset(2, 1)
	if a.Things == b.Things {
		t.Fatal("seeds 1 and 2 placed the same targets")
	}
}

func TestSavedGameCarriesOn(t *testing.T) {
	in := noise(99, 3000)
	whole := &Game{}
	whole.Reset(99, 2)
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
	g.Reset(3, 2)
	in := noise(3, 600)
	i := 0
	allocs := testing.AllocsPerRun(500, func() {
		g.Step(in[i%len(in)])
		i++
	})
	if allocs != 0 {
		t.Fatalf("a step allocated %v times", allocs)
	}
}

func steps(g *Game, n int, in uint8) {
	for i := 0; i < n; i++ {
		g.Step([2]uint8{in, 0})
	}
}

func TestStandingStill(t *testing.T) {
	g := &Game{}
	g.Reset(1, 1)
	steps(g, 120, 0)
	p := g.P[0]
	if p.Ground != 1 || p.Y != groundTop*Tile*Scale || p.Pose != Stand {
		t.Fatalf("a player left alone should stand on the ground: %+v", p)
	}
}

func TestRunning(t *testing.T) {
	g := &Game{}
	g.Reset(1, 1)
	x := g.P[0].X
	steps(g, 20, Right)
	if got := g.P[0].X - x; got != 20*runSpeed {
		t.Fatalf("20 tics running moved %d units, not %d", got, 20*runSpeed)
	}
	if g.P[0].Pose != Run {
		t.Fatal("not running")
	}
}

// apex jumps from the ground under the start, holding jump for hold tics, and gives the highest the
// feet got, in pixels.
func apex(hold int) int32 {
	g := &Game{}
	g.Reset(1, 1)
	g.P[0].X = 10 * Tile * Scale // clear of the walkway over the start
	ground := g.P[0].Y
	best := ground
	for i := 0; i < 90; i++ {
		in := uint8(0)
		if i < hold {
			in = Jump
		}
		g.Step([2]uint8{in, 0})
		best = min(best, g.P[0].Y)
	}
	return (ground - best) / Scale
}

func TestJumpHeight(t *testing.T) {
	if h := apex(60); h < 46 || h > 52 {
		t.Fatalf("a full jump went %d px high, not about 48", h)
	}
	if short, full := apex(4), apex(60); short >= full*2/3 {
		t.Fatalf("letting go of jump early should make it lower: %d against %d", short, full)
	}
}

func TestPitKills(t *testing.T) {
	g := &Game{}
	g.Reset(1, 1)
	g.P[0].X = 58 * Tile * Scale
	g.CamX = 50 * Tile * Scale
	for i := 0; i < 200 && g.P[0].Pose != Dead; i++ {
		g.Step([2]uint8{Right, 0})
	}
	if g.P[0].Pose != Dead || g.P[0].Lives != lives-1 {
		t.Fatalf("running into the pit should cost a life: %+v", g.P[0])
	}
	steps(g, respawn+60, 0)
	if g.P[0].Pose == Dead || g.P[0].Ground != 1 || g.P[0].Shield == 0 {
		t.Fatalf("a player should come back, standing, shielded: %+v", g.P[0])
	}
}

func TestLastLifeEndsTheGame(t *testing.T) {
	g := &Game{}
	g.Reset(1, 1)
	for life := 0; life < lives; life++ {
		g.P[0].X = 59*Tile*Scale + Tile*Scale/2
		g.CamX = 50 * Tile * Scale
		g.P[0].Shield = 0
		for i := 0; i < 400 && g.P[0].Pose != Dead; i++ {
			g.Step([2]uint8{Right, 0})
		}
		steps(g, respawn+30, 0)
	}
	if g.Phase != Over {
		t.Fatalf("three deaths should end the game: phase %d, lives %d", g.Phase, g.P[0].Lives)
	}
}

func TestWalkways(t *testing.T) {
	g := &Game{}
	g.Reset(1, 1)
	g.P[0].X = 25 * Tile * Scale // under the walkway over the start, 64 px up: too high
	steps(g, 60, Jump)
	if g.P[0].Y != groundTop*Tile*Scale {
		t.Fatal("the walkway over the start is out of reach from the ground")
	}
	// Put the player on it and drop through.
	g.P[0].Y = (groundTop - 4) * Tile * Scale
	steps(g, 10, 0)
	if g.P[0].Ground != 1 || g.P[0].Y != (groundTop-4)*Tile*Scale {
		t.Fatalf("a player should stand on a walkway: %+v", g.P[0])
	}
	steps(g, 1, 0)
	steps(g, 1, Down|Jump)
	steps(g, 60, 0)
	if g.P[0].Y != groundTop*Tile*Scale {
		t.Fatalf("down and jump should drop through to the ground: y %d", g.P[0].Y/Scale)
	}
	// Jump up through the walkway over the block's far side (row groundTop-2 at 146).
	g.P[0].X = 146*Tile*Scale + 8*Scale
	g.CamX = 140 * Tile * Scale
	steps(g, 1, 0)
	steps(g, 40, Jump)
	steps(g, 30, 0)
	if g.P[0].Y != (groundTop-2)*Tile*Scale {
		t.Fatalf("jumping up through a walkway should land on it: y %d", g.P[0].Y/Scale)
	}
}

func TestCameraOnlyGoesForward(t *testing.T) {
	g := &Game{}
	g.Reset(1, 1)
	steps(g, 300, Right)
	cam := g.CamX
	if cam == 0 {
		t.Fatal("the camera didn't follow")
	}
	steps(g, 300, Left)
	if g.CamX != cam {
		t.Fatal("the camera went back")
	}
	if g.P[0].X != cam+halfW {
		t.Fatalf("a player can't leave the screen to the left: x %d, camera %d", g.P[0].X/Scale, cam/Scale)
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
		g := &Game{}
		g.Reset(1, 1)
		g.P[0].X = 10 * Tile * Scale
		if !c.ground {
			g.P[0].Y -= 40 * Scale
			g.P[0].Ground = 0
		}
		g.Step([2]uint8{c.in | Fire, 0})
		if g.P[0].Aim != c.aim {
			t.Fatalf("input %08b: aim %d, not %d", c.in, g.P[0].Aim, c.aim)
		}
		found := false
		for _, s := range g.Shots {
			if s.Live == 1 {
				found = true
				if s.VX != shotDir[c.aim][0] || s.VY != shotDir[c.aim][1] {
					t.Fatalf("input %08b: the shot went %d,%d", c.in, s.VX, s.VY)
				}
			}
		}
		if !found {
			t.Fatalf("input %08b: no shot", c.in)
		}
	}
}

func TestShootingATarget(t *testing.T) {
	g := &Game{}
	g.Reset(1, 1)
	// A target on open ground: solid underfoot and nothing in the way for six tiles before it.
	open := func(c int) bool {
		for x := c - 6; x <= c; x++ {
			if g.At(x, groundTop) != Solid || g.At(x, groundTop-1) != Empty || g.At(x, groundTop-2) != Empty {
				return false
			}
		}
		return true
	}
	var th Thing
	for _, x := range g.Things {
		if x.Kind == Target && x.Y == groundTop*Tile*Scale && open(tileOf(x.X)) {
			th = x
			break
		}
	}
	g.Things = [MaxThings]Thing{th}
	g.CamX = th.X - 200*Scale
	g.P[0].X = th.X - 80*Scale
	g.P[0].Y = th.Y
	g.P[0].Facing = 1
	for i := 0; i < 120 && g.Things[0].Kind != Nothing; i++ {
		g.Step([2]uint8{Fire, 0})
	}
	if g.Things[0].Kind != Nothing || g.P[0].Score != 100 {
		t.Fatalf("three shots should destroy a target and score 100: %+v, score %d", g.Things[0], g.P[0].Score)
	}
}

func TestBotsClearEverySeed(t *testing.T) {
	for seed := uint32(1); seed <= 50; seed++ {
		for players := 1; players <= 2; players++ {
			g, _ := botGame(seed, players, 60*60*3)
			if g.Phase != Cleared {
				t.Fatalf("seed %d, %d players: the bots didn't clear the level (phase %d, tic %d, x %d, lives %d)",
					seed, players, g.Phase, g.Tic, g.P[0].X/Scale, g.P[0].Lives)
			}
			if g.P[0].Lives != lives {
				t.Fatalf("seed %d: the bot lost a life at x %d", seed, g.P[0].X/Scale)
			}
		}
	}
}

func TestDrawList(t *testing.T) {
	g := &Game{}
	g.Reset(1, 2)
	steps(g, 30, Fire)
	var f Frame
	f.Fill(g)
	players, shots := 0, 0
	for r := int32(0); r < f.Hud[HDraws]; r++ {
		switch f.Rows[r*DrawCols+DKind] {
		case DrawPlayer:
			players++
		case DrawShot:
			shots++
		}
	}
	if players != 2 || shots == 0 || f.Hud[HTic] != 30 || f.Hud[HLives0] != lives {
		t.Fatalf("draw list: %d players, %d shots, hud %v", players, shots, f.Hud)
	}
}
