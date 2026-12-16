package sim

// A run goes through ten places in turn, a stage each, and round again. What a place looks like is
// the page's business; what matters here is who is in it: which kinds of enemy stand on its ground,
// which fly, and which sit up on its posts and ledges.

// Places is how many places there are.
const Places = 10

// The places, in the order a run meets them.
const (
	Refinery = iota
	Lab
	Warehouse
	Garage
	Valley
	Dam
	Timber
	Castle
	Siege
	Time
)

type roster struct {
	ground [4]int32 // the kinds that stand on the ground (Nothing ends the list)
	air    int32    // what flies, if anything
	perch  int32    // what is put where a turret would sit
}

var rosters = [Places]roster{
	Refinery:  {[4]int32{Grunt, Grunt, Hound}, Drone, Turret},
	Lab:       {[4]int32{Grunt, Grunt, Hound}, Drone, Turret},
	Warehouse: {[4]int32{Grunt, Grunt, Hound}, Drone, Turret},
	// The parts warehouse: robots, tyres that roll at you, mechanics with wrenches, welders.
	Garage: {[4]int32{Grunt, Hound, Brute, Torcher}, Nothing, Turret},
	// The valley and the dam add the shield mech, which walks up and hits.
	Valley: {[4]int32{Grunt, Grunt, Hound, Brute}, Drone, Turret},
	Dam:    {[4]int32{Grunt, Grunt, Hound, Brute}, Drone, Turret},
	// The timber town: a steam saw on wheels, miners and loggers, a guard with dynamite.
	Timber: {[4]int32{Hound, Brute, Brute, Thrower}, Nothing, Thrower},
	// The castle: crossbows, men at arms, fire pots.
	Castle: {[4]int32{Grunt, Brute, Brute, Thrower}, Nothing, Grunt},
	// The siege: archers, spears and maces, fire pots, a ram.
	Siege: {[4]int32{Grunt, Hound, Brute, Thrower}, Nothing, Grunt},
	// The time storm: robots and troopers that shoot; a knight, a Roman and a reaper that swing.
	Time: {[4]int32{Grunt, Grunt, Brute, Brute}, Nothing, Grunt},
}

// PlaceOf is the place a stage is in.
func PlaceOf(stage int32) int32 { return (max(stage, 1) - 1) % Places }
