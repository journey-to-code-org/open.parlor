// The five places of Bryce's Lunch Break, in order. Everything is placed on the painting itself:
// u across it and v down it, each from 0 to 1, as measured off the panoramas in public/bryce/art/.
// How far away a spot is (metres) comes from the level's `ground`, a few heights on the painting and
// the distance of the ground there, or is given outright for something in the air. How big a metre
// looks at a distance is `focal / distance`, in the painting's units (its height is 1000).

/** A point on a path: across, down, and (for the air or a ledge) its distance in metres. */
export type Pt = readonly [number, number, number?];

export interface Lane {
  id: string;
  pts: readonly Pt[];
  /** "food": whoever reaches the end has taken a bite. "exit": they get away (with it, if they carry something). */
  to: "food" | "exit";
}

export type Kind =
  | "scurrier" | "noodle" | "hardhat" | "pizzarat" | "boss" | "zombie"
  | "pigeon" | "gull" | "crow" | "raccoon" | "possum" | "cat"
  | "gnome" | "decoy" | "disco" | "king"
  | "squatch" | "squatchPot" | "squatchPizza" | "whiteback" | "moth";

export interface Wave { at: number; kind: Kind; lane: string; count?: number; gap?: number }

/** Something placed in the scene: drawn from the props sheet, and some do something when shot. */
export interface Prop {
  id: string;
  /** Frame of the props sheet, or a decoy gnome's pose. */
  look: string;
  at: Pt;
  /** Height in metres. */
  h: number;
  /** What a hit does: drop it on whatever is under it, scatter glitter and stun the gnomes, or just smash for points. */
  shot?: { kind: "drop"; to: Pt; radius: number } | { kind: "ball" } | { kind: "smash"; points: number; sound: string };
  /** A hanging prop's wire goes up to here. */
  wire?: Pt;
  /** Only draw it (the food in the painting needs no prop). */
  food?: boolean;
}

export interface Light { at: Pt; color: readonly [number, number, number]; radius: number; power: number; flicker?: number }

export interface Level {
  id: string;
  name: string;
  place: string;
  brief: string;
  art: string;
  music: string;
  /** How big a metre is at one metre, in painting units. */
  focal: number;
  ground: readonly (readonly [number, number])[];
  /** Where the food is: the end of every food lane. */
  food: Pt;
  bites: number;
  /** What Bryce is eating at the start. */
  lunch: "spaghetti" | "pizza";
  lanes: readonly Lane[];
  waves: readonly Wave[];
  props: readonly Prop[];
  /** Standing still, not moving: decoys and the like. */
  statues?: readonly { kind: Kind; at: Pt; look?: string }[];
  /** Wind, metres a second: its base and how far it gusts either way. */
  wind: readonly [number, number];
  lights: readonly Light[];
  /** The look over everything: lift, gain (r, g, b), and how much haze far things get, and its colour. */
  grade: { lift: readonly [number, number, number]; gain: readonly [number, number, number]; haze: number; hazeColor: string; vignette: number };
  weather?: "rain" | "fog" | "dust" | "steam";
  /** The score that earns the top rank. */
  par: number;
  /** The scope's zoom to start with. */
  mag: number;
}

export const RANKS = ["Elbow Macaroni", "Penne", "Rigatoni", "Fettuccine", "Lasagna Supreme"] as const;

export const LEVELS: readonly Level[] = [
  {
    id: "stockroom",
    name: "The Stockroom",
    place: "The break room and stockroom, after the lunch rush",
    brief: "Bryce has just sat down to his spaghetti and the rats have smelled it. They come off the shelves, under the racks and in at the bay door. Stop them before they reach the table, and mind the store cat on the crate.",
    art: "pano-stockroom",
    music: "stockroom",
    focal: 1500,
    ground: [[0.33, 10], [0.58, 10], [0.65, 8.5], [0.75, 7], [0.9, 5.5], [1, 4.8]],
    food: [0.27, 0.735],
    bites: 5,
    lunch: "spaghetti",
    lanes: [
      { id: "door", to: "food", pts: [[0.84, 0.64], [0.7, 0.68], [0.52, 0.73], [0.38, 0.76], [0.29, 0.75]] },
      { id: "racks", to: "food", pts: [[0.6, 0.6], [0.52, 0.66], [0.4, 0.71], [0.3, 0.745]] },
      { id: "left", to: "food", pts: [[0.01, 0.8], [0.12, 0.82], [0.2, 0.79], [0.26, 0.76]] },
      { id: "shelf", to: "food", pts: [[0.76, 0.335, 9.5], [0.62, 0.335, 9.5], [0.5, 0.34, 9.5], [0.4, 0.6, 8], [0.32, 0.74], [0.29, 0.745]] },
      { id: "pot", to: "food", pts: [[0.62, 0.69], [0.52, 0.71], [0.4, 0.74], [0.3, 0.75]] },
      { id: "crate", to: "exit", pts: [[0.765, 0.7, 6.6], [0.84, 0.7, 6.6]] },
    ],
    waves: [
      { at: 3, kind: "scurrier", lane: "door", count: 3, gap: 2.2 },
      { at: 2, kind: "cat", lane: "crate" },
      { at: 8, kind: "noodle", lane: "racks", count: 2, gap: 3 },
      { at: 14, kind: "scurrier", lane: "left", count: 3, gap: 1.5 },
      { at: 21, kind: "hardhat", lane: "door", count: 2, gap: 3 },
      { at: 27, kind: "pizzarat", lane: "racks", count: 2, gap: 2.5 },
      { at: 33, kind: "scurrier", lane: "shelf", count: 2, gap: 2 },
      { at: 37, kind: "noodle", lane: "left", count: 2, gap: 2.5 },
      { at: 44, kind: "hardhat", lane: "racks" },
      { at: 45, kind: "scurrier", lane: "door", count: 4, gap: 1.1 },
      { at: 54, kind: "boss", lane: "pot" },
    ],
    props: [
      { id: "pot", look: "pot", at: [0.62, 0.7], h: 0.42 },
      { id: "lamp", look: "lamp", at: [0.47, 0.45, 8.2], h: 0.55, wire: [0.47, 0.17, 8.2], shot: { kind: "drop", to: [0.47, 0.72], radius: 1.4 } },
    ],
    wind: [0, 0.3],
    lights: [
      { at: [0.33, 0.09], color: [1, 0.96, 0.85], radius: 0.32, power: 0.5, flicker: 0.04 },
      { at: [0.2, 0.15], color: [1, 0.95, 0.8], radius: 0.25, power: 0.4 },
      { at: [0.52, 0.18], color: [1, 0.95, 0.8], radius: 0.22, power: 0.35 },
      { at: [0.63, 0.15], color: [1, 0.95, 0.8], radius: 0.22, power: 0.35, flicker: 0.12 },
      { at: [0.78, 0.27], color: [1, 0.72, 0.35], radius: 0.18, power: 0.6, flicker: 0.05 },
      { at: [0.86, 0.28], color: [1, 0.72, 0.35], radius: 0.16, power: 0.55 },
      { at: [0.25, 0.5], color: [0.8, 0.9, 1], radius: 0.14, power: 0.3 },
      { at: [0.84, 0.62], color: [1, 0.95, 0.85], radius: 0.3, power: 0.45 },
      { at: [0.47, 0.47, 8.2], color: [1, 0.78, 0.45], radius: 0.16, power: 0.55 },
    ],
    grade: { lift: [0.02, 0.015, 0.01], gain: [1.05, 1, 0.92], haze: 0, hazeColor: "#d9c3a0", vignette: 0.5 },
    weather: "steam",
    par: 9000,
    mag: 2.5,
  },
  {
    id: "porch",
    name: "Porch and Parking Lot",
    place: "Out front, Friday afternoon, the pizza just arrived",
    brief: "The Friday pizza is sitting on top of the dump trailer, and everything in the county wants a slice: gulls off the river, pigeons off the van, raccoons out of the scrap, a possum under the porch. Shoot the bottle and can on the guardrail for fun.",
    art: "pano-porch",
    music: "porch",
    focal: 1500,
    ground: [[0.25, 90], [0.3, 70], [0.4, 30], [0.5, 15], [0.6, 10], [0.75, 7.5], [0.9, 6], [1, 5.4]],
    food: [0.655, 0.575, 9],
    bites: 5,
    lunch: "pizza",
    lanes: [
      { id: "gullL", to: "food", pts: [[-0.06, 0.12, 30], [0.3, 0.17, 25], [0.55, 0.34, 14], [0.65, 0.55, 9]] },
      { id: "gullR", to: "food", pts: [[1.06, 0.1, 34], [0.85, 0.2, 24], [0.72, 0.38, 14], [0.66, 0.55, 9]] },
      { id: "porch", to: "food", pts: [[0.33, 0.71], [0.45, 0.69], [0.55, 0.645], [0.63, 0.6, 9]] },
      { id: "field", to: "food", pts: [[1.02, 0.63], [0.86, 0.655], [0.73, 0.62], [0.67, 0.585, 9]] },
      { id: "van", to: "food", pts: [[0.42, 0.53], [0.52, 0.575], [0.6, 0.6], [0.645, 0.585, 9]] },
      { id: "under", to: "food", pts: [[0.29, 0.82], [0.42, 0.79], [0.54, 0.71], [0.63, 0.61, 9]] },
      { id: "crow", to: "exit", pts: [[-0.06, 0.2, 40], [0.5, 0.12, 40], [1.06, 0.17, 40]] },
      { id: "bench", to: "exit", pts: [[0.13, 0.72, 7], [0.22, 0.7, 7], [0.26, 0.69, 7]] },
    ],
    waves: [
      { at: 1, kind: "pigeon", lane: "van", count: 3, gap: 2 },
      { at: 2, kind: "cat", lane: "bench" },
      { at: 8, kind: "gull", lane: "gullL" },
      { at: 12, kind: "raccoon", lane: "porch" },
      { at: 17, kind: "gull", lane: "gullR", count: 2, gap: 3 },
      { at: 23, kind: "possum", lane: "under" },
      { at: 27, kind: "crow", lane: "crow" },
      { at: 29, kind: "raccoon", lane: "field", count: 2, gap: 4 },
      { at: 37, kind: "gull", lane: "gullL", count: 2, gap: 2 },
      { at: 41, kind: "pigeon", lane: "van", count: 4, gap: 1.2 },
      { at: 49, kind: "raccoon", lane: "porch" },
      { at: 50, kind: "raccoon", lane: "field" },
      { at: 56, kind: "gull", lane: "gullR", count: 2, gap: 1.5 },
      { at: 58, kind: "gull", lane: "gullL" },
    ],
    props: [
      { id: "pizza", look: "pizzabox", at: [0.655, 0.585, 9], h: 0.26, food: true },
      { id: "bottle", look: "bottle", at: [0.795, 0.465, 24], h: 0.32, shot: { kind: "smash", points: 150, sound: "bottle-smash" } },
      { id: "can", look: "can", at: [0.83, 0.47, 24], h: 0.16, shot: { kind: "smash", points: 200, sound: "can-clang" } },
    ],
    wind: [1.5, 1.2],
    lights: [
      { at: [0.8, -0.05], color: [1, 0.86, 0.6], radius: 0.6, power: 0.55 },
      { at: [0.95, 0.2], color: [1, 0.8, 0.5], radius: 0.4, power: 0.3 },
    ],
    grade: { lift: [0.02, 0.01, 0], gain: [1.06, 1.01, 0.9], haze: 0.35, hazeColor: "#e8d3a6", vignette: 0.35 },
    weather: "dust",
    par: 9000,
    mag: 3,
  },
  {
    id: "yard",
    name: "The Gnome Yard",
    place: "A ranch house down the road, dusk, 1977 by the look of it",
    brief: "Bryce's pizza is on the hood of the station wagon, and the garden gnomes are alive. They only move when you aren't looking through the scope, so look up, see who moved, and get them. The plain statues are just statues: leave them be. The Gnome King gives the orders, and the Disco Gnome is the boss. Shoot the mirror ball and the whole yard stops dead.",
    art: "pano-yard",
    music: "yard",
    focal: 1500,
    ground: [[0.45, 30], [0.6, 16], [0.7, 12], [0.8, 9], [0.9, 7.5], [1, 6.5]],
    food: [0.78, 0.67, 10],
    bites: 4,
    lunch: "pizza",
    lanes: [
      { id: "left", to: "food", pts: [[0.03, 0.73], [0.25, 0.745], [0.45, 0.765], [0.62, 0.75], [0.75, 0.7]] },
      { id: "house", to: "food", pts: [[0.47, 0.63], [0.6, 0.68], [0.7, 0.7], [0.765, 0.685]] },
      { id: "right", to: "food", pts: [[1.01, 0.82], [0.9, 0.79], [0.8, 0.72]] },
      { id: "well", to: "food", pts: [[0.27, 0.7], [0.4, 0.72], [0.55, 0.73], [0.68, 0.72], [0.76, 0.69]] },
      { id: "king", to: "exit", pts: [[0.235, 0.705], [0.236, 0.705]] },
      { id: "disco", to: "exit", pts: [[0.52, 0.735], [0.521, 0.735]] },
    ],
    waves: [
      { at: 1, kind: "king", lane: "king" },
      { at: 1, kind: "disco", lane: "disco" },
      { at: 2, kind: "gnome", lane: "left" },
      { at: 6, kind: "gnome", lane: "right" },
      { at: 11, kind: "gnome", lane: "house", count: 2, gap: 4 },
      { at: 22, kind: "gnome", lane: "well", count: 2, gap: 3 },
      { at: 32, kind: "gnome", lane: "left" },
      { at: 33, kind: "gnome", lane: "right" },
      { at: 34, kind: "gnome", lane: "house" },
    ],
    props: [
      { id: "pizza", look: "pizzabox", at: [0.78, 0.672, 10], h: 0.3, food: true },
      { id: "ball", look: "ball", at: [0.518, 0.305, 15], h: 0.6, shot: { kind: "ball" } },
    ],
    statues: [
      { kind: "decoy", at: [0.15, 0.755], look: "aviator" },
      { kind: "decoy", at: [0.31, 0.705], look: "fisher" },
      { kind: "decoy", at: [0.4, 0.8], look: "barrow" },
      { kind: "decoy", at: [0.46, 0.685], look: "moon" },
      { kind: "decoy", at: [0.6, 0.81], look: "aviator" },
      { kind: "decoy", at: [0.67, 0.73], look: "fisher" },
      { kind: "decoy", at: [0.88, 0.84], look: "moon" },
      { kind: "decoy", at: [0.22, 0.83], look: "barrow" },
    ],
    wind: [0.8, 0.8],
    lights: [
      { at: [0.34, 0.49], color: [1, 0.75, 0.4], radius: 0.08, power: 0.6 },
      { at: [0.42, 0.5], color: [1, 0.55, 0.7], radius: 0.08, power: 0.6, flicker: 0.2 },
      { at: [0.58, 0.49], color: [1, 0.75, 0.4], radius: 0.08, power: 0.5 },
      { at: [0.76, 0.48], color: [1, 0.75, 0.4], radius: 0.07, power: 0.45 },
      { at: [0.518, 0.305], color: [1, 0.95, 0.85], radius: 0.12, power: 0.7, flicker: 0.3 },
    ],
    grade: { lift: [0.03, 0.01, 0.05], gain: [1.02, 0.95, 1.05], haze: 0.25, hazeColor: "#7a5a8a", vignette: 0.55 },
    par: 9000,
    mag: 3,
  },
  {
    id: "holler",
    name: "The Holler",
    place: "Out back, across the valley, early morning fog",
    brief: "The samsquatches have been at the camp. They come out of the trees on the far side of the holler with Bryce's stockpot and his pizza box. They're a long way off: aim above them for the drop and into the wind, using the marks under the crosshair. The white-back walks the far ridge and takes two shots.",
    art: "pano-holler",
    music: "holler",
    focal: 5000,
    ground: [[0.4, 520], [0.45, 470], [0.5, 380], [0.55, 320], [0.6, 260], [0.7, 175], [0.8, 115], [0.9, 82], [1, 65]],
    food: [0.5, 0.95, 70],
    bites: 3,
    lunch: "spaghetti",
    lanes: [
      { id: "clearing", to: "exit", pts: [[0.29, 0.555], [0.45, 0.6], [0.6, 0.62], [0.72, 0.585], [0.81, 0.53]] },
      { id: "ridge", to: "exit", pts: [[0.28, 0.43], [0.5, 0.445], [0.72, 0.425]] },
      { id: "creek", to: "exit", pts: [[0.34, 0.78], [0.45, 0.745], [0.55, 0.7], [0.63, 0.66]] },
      { id: "east", to: "exit", pts: [[1.01, 0.6], [0.82, 0.62], [0.65, 0.645], [0.45, 0.62], [0.35, 0.565]] },
      { id: "crow", to: "exit", pts: [[1.06, 0.25, 160], [0.5, 0.3, 140], [-0.06, 0.22, 160]] },
    ],
    waves: [
      { at: 2, kind: "squatch", lane: "clearing" },
      { at: 9, kind: "squatchPot", lane: "creek" },
      { at: 17, kind: "crow", lane: "crow" },
      { at: 19, kind: "squatchPizza", lane: "east" },
      { at: 28, kind: "squatch", lane: "clearing", count: 2, gap: 5 },
      { at: 37, kind: "squatchPot", lane: "clearing" },
      { at: 44, kind: "whiteback", lane: "ridge" },
      { at: 47, kind: "squatch", lane: "ridge", count: 2, gap: 3 },
      { at: 58, kind: "squatchPizza", lane: "creek" },
      { at: 60, kind: "squatchPot", lane: "east" },
    ],
    props: [],
    wind: [4, 2.5],
    lights: [
      { at: [0.25, 0.02], color: [1, 0.95, 0.8], radius: 0.4, power: 0.35 },
      { at: [0.45, 0.08], color: [1, 0.95, 0.8], radius: 0.35, power: 0.25 },
    ],
    grade: { lift: [0.01, 0.02, 0.02], gain: [0.96, 1.02, 1], haze: 0.4, hazeColor: "#c8d4cf", vignette: 0.45 },
    weather: "fog",
    par: 8000,
    mag: 5,
  },
  {
    id: "bridge",
    name: "The Bridge",
    place: "The old truss bridge over the gorge, a thunderstorm, midnight",
    brief: "Bryce is eating on the rocks by the bridge when the zombie rats come up out of the gorge. Something with red eyes is circling the bridge. You'll only see it clearly in the lightning and under the lamps. Four hits bring it down.",
    art: "pano-bridge",
    music: "holler",
    focal: 3000,
    ground: [[0.6, 60], [0.7, 35], [0.8, 18], [0.86, 12], [0.95, 9], [1, 8]],
    food: [0.33, 0.862, 12],
    bites: 5,
    lunch: "spaghetti",
    lanes: [
      { id: "woods", to: "food", pts: [[-0.02, 0.72], [0.12, 0.78], [0.22, 0.84], [0.31, 0.862]] },
      { id: "rocks", to: "food", pts: [[0.63, 0.99], [0.5, 0.93], [0.4, 0.885], [0.345, 0.865]] },
      { id: "deck", to: "food", pts: [[0.17, 0.6, 40], [0.14, 0.68, 30], [0.2, 0.8, 16], [0.3, 0.86]] },
      { id: "circle", to: "exit", pts: [[1.06, 0.2, 170], [0.85, 0.25, 160], [0.6, 0.2, 130], [0.4, 0.3, 110], [0.25, 0.4, 90], [0.45, 0.55, 100], [0.7, 0.4, 130], [0.85, 0.25, 160], [0.6, 0.2, 130], [0.4, 0.3, 110], [0.25, 0.4, 90], [0.45, 0.55, 100], [0.7, 0.4, 130], [0.85, 0.25, 160]] },
    ],
    waves: [
      { at: 1, kind: "zombie", lane: "woods", count: 2, gap: 4 },
      { at: 9, kind: "zombie", lane: "rocks", count: 2, gap: 4 },
      { at: 17, kind: "moth", lane: "circle" },
      { at: 22, kind: "zombie", lane: "deck", count: 3, gap: 5 },
      { at: 38, kind: "zombie", lane: "woods", count: 2, gap: 2 },
      { at: 40, kind: "zombie", lane: "rocks", count: 2, gap: 3 },
    ],
    props: [{ id: "bowl", look: "spaghetti", at: [0.33, 0.868, 12], h: 0.22, food: true }],
    wind: [2, 1.5],
    lights: [
      { at: [0.205, 0.44], color: [1, 0.62, 0.25], radius: 0.13, power: 0.8, flicker: 0.05 },
      { at: [0.52, 0.375], color: [1, 0.62, 0.25], radius: 0.1, power: 0.7 },
      { at: [0.7, 0.33], color: [1, 0.62, 0.25], radius: 0.08, power: 0.6, flicker: 0.15 },
      { at: [0.81, 0.3], color: [1, 0.62, 0.25], radius: 0.07, power: 0.5 },
      { at: [0.78, 0.7], color: [1, 0.7, 0.4], radius: 0.1, power: 0.35 },
      { at: [0.33, 0.86, 12], color: [1, 0.8, 0.5], radius: 0.06, power: 0.35, flicker: 0.1 },
    ],
    grade: { lift: [0, 0.005, 0.03], gain: [0.92, 0.95, 1.08], haze: 0.4, hazeColor: "#2c3550", vignette: 0.65 },
    weather: "rain",
    par: 8000,
    mag: 4,
  },
];
