package sim

// A stage is made from the seed out of pieces: short stretches of level written by hand as text,
// joined end to end where the ground of one meets the ground of the next. Pieces keep a made level
// readable, and every one is written to the jump (48 px up, 56 across): no pit is wider than three
// tiles, no step higher than two. A test has a bot cross thousands of made stages.
//
// A piece's rows are the level's bottom rows. In them:
//
//	#  solid          =  walkway        .  nothing
//	g  somewhere an enemy can stand     a  somewhere one can fly
//	t  somewhere a turret can sit       c  somewhere a capsule can hang
//
// Which of the places get an enemy, and which enemy, is the maker's business: it has a budget for
// each piece, from the heat (heat.go).

// groundRow is the row the ground's surface is on at the start and the end of every stage.
const groundRow = 14

// arenaStart is the column the boss's arena starts at: the stage's last screen.
const arenaStart = LevelW - ScreenW/Tile

type piece struct {
	hard int32 // 0 to 3: the hotter the stage, the harder the pieces it may use
	rows []string
	// The row of the ground's surface at its left and right edges.
	in, out int
}

var pieces = prepare([]piece{
	{hard: 0, rows: []string{ // flat
		"................",
		"................",
		"..........a.....",
		"................",
		"....c...........",
		"................",
		"......g.....g...",
		"################",
		"################",
		"################",
	}},
	{hard: 0, rows: []string{ // a walkway
		"................",
		"......a.........",
		"................",
		"........c.......",
		"......t...g.....",
		"...==========...",
		"..g..........g..",
		"################",
		"################",
		"################",
	}},
	{hard: 0, rows: []string{ // a block to climb over
		"................",
		".........a......",
		"................",
		"................",
		"......t.........",
		"......####......",
		"..g...####...g..",
		"################",
		"################",
		"################",
	}},
	{hard: 0, rows: []string{ // a pit two tiles across
		"..............",
		"..............",
		".......a......",
		"..............",
		"..............",
		"..............",
		"..g........g..",
		"######..######",
		"######..######",
		"######..######",
	}},
	{hard: 0, rows: []string{ // a pit with a walkway over it
		"................",
		"................",
		"................",
		".......c........",
		"......g.........",
		"....========....",
		"..g..........g..",
		"######...#######",
		"######...#######",
		"######...#######",
	}},
	{hard: 0, rows: []string{ // up onto higher ground
		"............",
		"............",
		".....a......",
		"............",
		".........g..",
		"......######",
		"..g...######",
		"############",
		"############",
		"############",
	}},
	{hard: 0, rows: []string{ // higher ground
		"..............",
		"......a.......",
		"..............",
		".......c......",
		"....g.....t...",
		"##############",
		"##############",
		"##############",
		"##############",
		"##############",
	}},
	{hard: 1, rows: []string{ // a pit in higher ground
		"..............",
		"..............",
		".......a......",
		"..............",
		"..g........g..",
		"######..######",
		"######..######",
		"######..######",
		"######..######",
		"######..######",
	}},
	{hard: 0, rows: []string{ // down off higher ground
		"............",
		"............",
		"......a.....",
		"............",
		"..g.........",
		"######......",
		"######...g..",
		"############",
		"############",
		"############",
	}},
	{hard: 1, rows: []string{ // a pit three tiles across
		"................",
		"................",
		".......a........",
		"................",
		"................",
		"................",
		"..g..........g..",
		"######...#######",
		"######...#######",
		"######...#######",
	}},
	{hard: 1, rows: []string{ // two walkways, one over the other
		"....................",
		".........a..........",
		"..........t...g.....",
		"........========....",
		"....g...............",
		"..========......c...",
		"................g...",
		"####################",
		"####################",
		"####################",
	}},
	{hard: 2, rows: []string{ // two pits
		"......................",
		"......................",
		".......a.......a......",
		"......................",
		"......................",
		"......................",
		"..g........g.......g..",
		"######...####...######",
		"######...####...######",
		"######...####...######",
	}},
	{hard: 2, rows: []string{ // two posts with a turret on each
		"....................",
		".........a..........",
		"....................",
		".........c..........",
		"....t.........t.....",
		"....##........##....",
		"....##...g....##..g.",
		"####################",
		"####################",
		"####################",
	}},
	{hard: 3, rows: []string{ // posts across a long pit
		"..................",
		"..................",
		".....a......a.....",
		"..................",
		"..................",
		"..................",
		"..g.............g.",
		"#####..##..##..###",
		"#####..##..##..###",
		"#####..##..##..###",
	}},
})

// prepare checks the pieces are well made and works out where their ground comes in and goes out.
func prepare(all []piece) []piece {
	for i := range all {
		p := &all[i]
		w := len(p.rows[0])
		for _, row := range p.rows {
			if len(row) != w {
				panic("commando: a piece's rows are not all one width")
			}
		}
		surface := func(col int) int {
			for r, row := range p.rows {
				if row[col] == '#' {
					return LevelH - len(p.rows) + r
				}
			}
			panic("commando: a piece has no ground at its edge")
		}
		p.in, p.out = surface(0), surface(w-1)
	}
	return all
}

// build makes the stage: a quiet start, pieces chosen from the seed until the arena, and the arena
// with the boss in it.
func (g *Game) build() {
	g.Tiles = [LevelW * LevelH]uint8{}
	g.Things = [MaxThings]Thing{}
	heat := g.Stage
	ground := func(from, to int) {
		for x := from; x < to; x++ {
			for y := groundRow; y < LevelH; y++ {
				g.Tiles[y*LevelW+x] = Solid
			}
		}
	}
	// First the ground, from the seed alone, so a stage's ground is the same whoever is in it:
	// which pieces, in which order. Then the enemies, piece by piece.
	col := 20
	ground(0, col)
	height, last := groundRow, -1
	var fits, chosen, starts [48]int32
	count := 0
	for count < len(chosen) {
		// The pieces that may come next: ones that start where the ground is, are not too hard,
		// fit before the arena, and (if they end on higher ground) leave room to come back down.
		n := 0
		for i := range pieces {
			p := &pieces[i]
			room := arenaStart - 2 - (col + len(p.rows[0]))
			if p.in != height || p.hard > hardest(heat) || room < 0 || (p.out != groundRow && room < 40) || i == last {
				continue
			}
			fits[n] = int32(i)
			n++
		}
		if n == 0 {
			break
		}
		last = int(fits[g.Between(0, int32(n-1))])
		chosen[count], starts[count] = int32(last), int32(col)
		count++
		g.stamp(&pieces[last], col, nil, 0, nil)
		col += len(pieces[last].rows[0])
		height = pieces[last].out
	}
	ground(col, LevelW)
	// The arena has two walkways, to get above what the boss sends along the ground.
	for _, from := range [2]int{arenaStart + 3, arenaStart + 12} {
		for x := from; x < from+6; x++ {
			g.Tiles[(groundRow-2)*LevelW+x] = Walkway
		}
	}
	if g.Peace == 1 {
		return
	}
	sinceCapsule := int32(1)
	var spots [16]spot
	for i := 0; i < count; i++ {
		part := starts[i] * 4 / arenaStart
		g.stamp(&pieces[chosen[i]], int(starts[i]), &spots, budget(heat, part, g.Seats), &sinceCapsule)
	}
	// One capsule before the arena, always, and the boss in it.
	g.capsule((arenaStart-5)*Tile+8, (groundRow-3)*Tile)
	g.addBoss()
}

type spot struct {
	kind byte
	x, y int32
}

// stamp writes a piece into the level at a column; given somewhere to list its places, it spends
// the budget on them instead.
func (g *Game) stamp(p *piece, at int, spots *[16]spot, budget int32, sinceCapsule *int32) {
	n := 0
	top := LevelH - len(p.rows)
	for r, row := range p.rows {
		for c := 0; c < len(row); c++ {
			switch ch := row[c]; ch {
			case '#':
				g.Tiles[(top+r)*LevelW+at+c] = Solid
			case '=':
				g.Tiles[(top+r)*LevelW+at+c] = Walkway
			case 'g', 'a', 't', 'c':
				if spots != nil && n < len(spots) {
					spots[n] = spot{ch, int32(at+c)*Tile + Tile/2, int32(top+r+1) * Tile}
					n++
				}
			}
		}
	}
	if spots == nil {
		return
	}
	heat := g.Stage
	*sinceCapsule++
	// Try the places in an order from the seed; each takes what the budget still affords.
	for tries := 0; tries < 2*n && n > 0; tries++ {
		i := g.Between(0, int32(n-1))
		s := spots[i]
		if s.kind == 0 {
			continue
		}
		who := &rosters[PlaceOf(heat)]
		kind := int32(Nothing)
		switch s.kind {
		case 'g':
			n := int32(0)
			for n < 4 && who.ground[n] != Nothing {
				n++
			}
			kind = who.ground[g.Between(0, n-1)]
			if !unlocked(kind, heat) {
				kind = who.ground[0]
			}
		case 'a':
			kind = who.air
		case 't':
			kind = who.perch
		case 'c':
			if *sinceCapsule >= capsuleEvery(heat) {
				g.capsule(s.x, s.y)
				*sinceCapsule = 0
			}
			spots[i].kind = 0
			continue
		}
		if kind == Nothing {
			spots[i].kind = 0
			continue
		}
		if !unlocked(kind, heat) {
			continue
		}
		mod := g.modsFor(kind, heat)
		price := cost(kind)
		for m := mod; m != 0; m &= m - 1 {
			price++
		}
		if price > budget {
			continue
		}
		budget -= price
		spots[i].kind = 0
		g.addFoe(kind, s.x, s.y, mod)
	}
}

func (g *Game) add(t Thing) int {
	for i := range g.Things {
		if g.Things[i].Kind == Nothing {
			g.Things[i] = t
			return i
		}
	}
	return -1
}

// addFoe puts an enemy in, asleep until the screen reaches it. x and y are in pixels.
func (g *Game) addFoe(kind, x, y, mod int32) {
	t := Thing{Kind: kind, X: x * Scale, Y: y * Scale, Facing: -1, Mod: mod}
	switch kind {
	case Grunt:
		t.W, t.H, t.HP = 14*Scale, 34*Scale, 2
	case Hound:
		t.W, t.H, t.HP = 22*Scale, 14*Scale, 1
	case Drone:
		t.W, t.H, t.HP = 20*Scale, 16*Scale, 2
		t.Y -= 8 * Scale
	case Turret:
		t.W, t.H, t.HP = 20*Scale, 18*Scale, 5
	case Brute:
		t.W, t.H, t.HP = 14*Scale, 36*Scale, 4
	case Thrower:
		t.W, t.H, t.HP = 14*Scale, 34*Scale, 2
	case Torcher:
		t.W, t.H, t.HP = 14*Scale, 36*Scale, 3
	}
	// Which of its looks it has, where a place has more than one for a kind.
	t.Aux = g.Between(0, 5)
	t.HP += extraHP(g.Stage)
	if mod&Armoured != 0 {
		t.HP *= 2
	}
	t.Home = t.Y
	g.add(t)
}

// capsule hangs a capsule in the air: a weapon four times in five, a heart the fifth.
func (g *Game) capsule(x, y int32) {
	g.add(Thing{Kind: Capsule, X: x * Scale, Y: y * Scale, W: 14 * Scale, H: 18 * Scale, HP: 1, Aux: g.Between(GunS, Heart)})
}

// At is the tile at a tile's column and row; outside the level is empty, except that the sides
// are walls.
func (g *Game) At(x, y int) uint8 {
	if x < 0 || x >= LevelW {
		return Solid
	}
	if y < 0 || y >= LevelH {
		return Empty
	}
	return g.Tiles[y*LevelW+x]
}

// surface is the row of the highest tile in a column that can be stood on, or -1.
func (g *Game) surface(x int) int {
	for y := 0; y < LevelH; y++ {
		if g.At(x, y) != Empty {
			return y
		}
	}
	return -1
}

// tileOf is the tile a position in units is in.
func tileOf(u int32) int {
	if u < 0 {
		return -1
	}
	return int(u / (Tile * Scale))
}
