// Joyride: things that go roll across the screen while The Joyride Rhythm plays. A tap says the name
// and its sound ("Truck! Honk honk!"): the vehicle words from the song's cover, and a few more.

export interface Vehicle {
  id: string;
  word: string;
  emoji: string;
  /** The sound it makes, said after its name. */
  sound: string;
}

export const VEHICLES: Vehicle[] = [
  { id: "car", word: "Car", emoji: "🚗", sound: "Beep beep!" },
  { id: "truck", word: "Truck", emoji: "🚚", sound: "Honk honk!" },
  { id: "bus", word: "Bus", emoji: "🚌", sound: "Beep beep!" },
  { id: "plane", word: "Plane", emoji: "✈️", sound: "Zoom!" },
  { id: "fire-truck", word: "Fire truck", emoji: "🚒", sound: "Wee-oo, wee-oo!" },
  { id: "tractor", word: "Tractor", emoji: "🚜", sound: "Putt putt putt!" },
  { id: "train", word: "Train", emoji: "🚂", sound: "Choo choo!" },
  { id: "dump-truck", word: "Dump truck", emoji: "🛻", sound: "Rumble rumble!" },
];

export const vehicle = (id: string) => VEHICLES.find((v) => v.id === id);

/** What is said when one is tapped. */
export const vroomWords = (v: Vehicle) => `${v.word}! ${v.sound}`;

/** The song that plays (benny/songs.ts). */
export const RIDE_SONG = "joyride";

/**
 * The road: four lanes, each with two vehicles that take turns, the lower lanes driving right and
 * the upper ones left, each lane at its own speed (seconds to cross).
 */
export const LANES = [0, 1, 2, 3].map((lane) => ({
  lane,
  rightward: lane >= 2,
  seconds: [9, 7, 8, 6][lane]!,
  vehicles: [VEHICLES[lane]!, VEHICLES[lane + 4]!],
}));
