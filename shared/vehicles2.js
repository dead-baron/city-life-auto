// The second lot (the owner, 12-16: "Let's add more vehicles and cars"): thirteen more cars and a tug, in a file of their
// own. They are NOT in shared/vehicles.js on purpose: that file is read by the world's build (world3-boats.js and
// parkcheck.js look up a model's length and width), so it is part of the world's hash (tools/stamp-version.mjs
// world3Hash) - a car added there re-keys World v3 and every chunk of its art, a world update and hours of redrawing for
// a world that has not changed (as a film added to shared/cinema.js did: shared/films.js, 12-15). The world's build
// never reads this file; nothing here may change what it builds - no vehicle of this lot is a berth's or a bay's model.
//
// Who reads it: the server (server/systems/vehicles.js imports it before anything is spawned: the lot adds itself to
// VEHICLES and VEHICLE_BY_INDEX below), and every page from the server - the welcome carries the lot (session.js `vx`)
// and the page adds it the same way (client/main.js), so the page's first load has none of it (its start code is at
// its budget) and a page can never know a car the server does not. The models: client/art2/fleet.js (loaded when one
// is first seen); suv, limo, foodtruck and tugboat are models the scenery already had (client/art2/vehicles.js).
// The fields are shared/vehicles.js's: i (the number on the wire - never reuse one), sprite (the classic view's
// stand-in), rough (the share of rough ground's drag it feels; 0.4 or less and it fords like a 4x4 - shared/physics.js
// fordOf - unless ford says how deep), open (seats in the open air: [forward, side, up]), blurb (the counter's words).
import { VEHICLES, VEHICLE_BY_INDEX } from './vehicles.js';

export const MORE_VEHICLES = {
  suv:       { i: 89, name: 'Summit SUV',          kind: 'car',  L: 104, W: 50, max: 580, accel: 320, brake: 700, rev: 170, turn: 2.5, grip: 8.8, drift: 2.2, mass: 1.8, hp: 320, seats: 4, slots: [[-34, -10], [-34, 10]], price: 14000, rough: 0.5, sprite: 'sedan', blurb: 'seats four, sure on rough ground' },
  limo:      { i: 90, name: 'Monarch Stretch',     kind: 'car',  L: 150, W: 50, max: 520, accel: 250, brake: 640, rev: 140, turn: 1.9, grip: 8.2, drift: 2.2, mass: 2.2, hp: 300, seats: 4, slots: [[-58, 0]], price: 60000, sprite: 'sedan', blurb: 'very long: turns wide' },
  foodtruck: { i: 91, name: 'El Jefe Taco Truck',  kind: 'car',  L: 124, W: 58, max: 430, accel: 210, brake: 560, rev: 130, turn: 2.1, grip: 7.8, drift: 2.4, mass: 2.4, hp: 380, seats: 2, slots: [[-30, 0]], price: 12000, sprite: 'van', blurb: 'slow and heavy' },
  coupe:     { i: 92, name: 'Corsa Coupe',         kind: 'car',  L: 96,  W: 48, max: 680, accel: 400, brake: 760, rev: 175, turn: 2.8, grip: 9.0, drift: 2.1, mass: 1.15, hp: 210, seats: 2, slots: [[-32, 0]], price: 11000, sprite: 'sports', blurb: 'quick, easy to place' },
  supercar:  { i: 93, name: 'Veloce GT',           kind: 'car',  L: 100, W: 52, max: 860, accel: 540, brake: 880, rev: 185, turn: 2.9, grip: 10.0, drift: 1.8, mass: 1.1, hp: 200, seats: 2, slots: [[-30, 0]], price: 85000, sprite: 'sports', blurb: 'the fastest car there is' },
  luxsedan:  { i: 94, name: 'Regent Executive',    kind: 'car',  L: 112, W: 50, max: 640, accel: 340, brake: 740, rev: 170, turn: 2.5, grip: 8.8, drift: 2.0, mass: 1.5, hp: 260, seats: 4, slots: [[-40, 0]], price: 32000, sprite: 'sedan', blurb: 'fast and steady, seats four' },
  wagon:     { i: 95, name: 'Family Wagon',        kind: 'car',  L: 106, W: 48, max: 540, accel: 290, brake: 690, rev: 165, turn: 2.6, grip: 8.5, drift: 2.1, mass: 1.35, hp: 240, seats: 4, slots: [[-36, -9], [-36, 9]], price: 5500, sprite: 'sedan', blurb: 'seats four, room in the back' },
  minivan:   { i: 96, name: 'Caravan Minivan',     kind: 'car',  L: 102, W: 52, max: 500, accel: 270, brake: 660, rev: 160, turn: 2.5, grip: 8.3, drift: 2.2, mass: 1.6, hp: 260, seats: 4, slots: [[-34, -10], [-34, 10]], price: 6500, sprite: 'van', blurb: 'seats four, room in the back' },
  roadster:  { i: 97, name: 'Sparrow Roadster',    kind: 'car',  L: 84,  W: 44, max: 700, accel: 430, brake: 780, rev: 170, turn: 3.2, grip: 9.6, drift: 2.0, mass: 0.85, hp: 170, seats: 2, slots: [[-30, 0]], price: 21000, sprite: 'sports', open: [[-8, -7, 5], [-8, 7, 5]], blurb: 'light and nimble, the top off' },
  rally:     { i: 98, name: 'Gravel King RS',      kind: 'car',  L: 88,  W: 48, max: 740, accel: 470, brake: 800, rev: 175, turn: 3.1, grip: 9.8, drift: 2.4, mass: 1.05, hp: 230, seats: 2, slots: [[-30, 0]], price: 28000, rough: 0.45, sprite: 'compact', blurb: 'fast on dirt and gravel' },
  monster:   { i: 99, name: 'Bigfoot 4x4',         kind: 'car',  L: 112, W: 56, max: 520, accel: 330, brake: 640, rev: 160, turn: 2.3, grip: 9.0, drift: 2.6, mass: 2.2, hp: 450, seats: 2, slots: [[-22, -12], [-22, 12], [-42, -12], [-42, 12]], price: 24000, rough: 0.2, sprite: 'pickup', blurb: 'goes over anything, four crates in the bed' },
  camper:    { i: 100, name: 'Wanderer Camper Van', kind: 'car', L: 118, W: 54, max: 440, accel: 220, brake: 600, rev: 140, turn: 2.2, grip: 7.8, drift: 2.4, mass: 2.0, hp: 320, seats: 4, slots: [[-38, 0]], price: 16000, sprite: 'van', blurb: 'seats four, slow and steady' },
  buggy:     { i: 101, name: 'Sandflea Dune Buggy', kind: 'car', L: 76,  W: 48, max: 620, accel: 420, brake: 700, rev: 170, turn: 3.3, grip: 9.2, drift: 3.0, mass: 0.7, hp: 150, seats: 2, slots: [[-28, 0]], price: 7000, rough: 0.2, ford: 0.5, sprite: 'compact', open: [[-6, -9, 8], [-6, 9, 8]], blurb: 'light, made for sand and dirt' },
  tugboat:   { i: 102, name: 'Harbor Tug',          kind: 'boat', L: 150, W: 64, max: 300, accel: 130, brake: 200, rev: 100, turn: 1.4, grip: 2.4, drift: 1.1, mass: 4.5, hp: 900, seats: 4, slots: [[-50, -14], [-50, 14]], price: 48000, sprite: 'speedboat', blurb: 'slow, takes a beating' },
  // the jobs' own (12-29; shared/rules-missions.js JOB_VEHICLE): never for sale - each comes to whoever has been paid for its job
  // often enough. None is the best of its kind: the van is a slower car with room, the boat quicker than a speedboat and weaker,
  // the truck a rally car that carries, the coupe a coupe (docs/DECISIONS.md: nothing is stronger)
  vaultvan:  { i: 103, name: 'IronVault 88',        kind: 'car',  L: 118, W: 56, max: 470, accel: 230, brake: 620, rev: 140, turn: 2.2, grip: 8.0, drift: 2.3, mass: 2.6, hp: 520, seats: 4, slots: [[-38, -12], [-38, 12], [-14, -12], [-14, 12]], price: 26000, sprite: 'van', job: 'gow', blurb: 'retired, with room for four crates' },
  heron:     { i: 104, name: 'Night Heron',         kind: 'boat', L: 108, W: 42, max: 680, accel: 330, brake: 270, rev: 120, turn: 1.9, grip: 2.5, drift: 1.2, mass: 1.3, hp: 210, seats: 3, slots: [[-30, -8], [-30, 8]], price: 21000, sprite: 'speedboat', job: 'run', blurb: 'low, dark and quick' },
  dustdevil: { i: 105, name: 'Dust Devil',          kind: 'car',  L: 98,  W: 54, max: 670, accel: 420, brake: 720, rev: 170, turn: 2.8, grip: 9.2, drift: 2.6, mass: 1.5, hp: 290, seats: 2, slots: [[-32, 0]], price: 27000, rough: 0.2, sprite: 'pickup', job: 'circuit', blurb: 'a desert racer: rough ground, one crate' },
  blackout:  { i: 106, name: 'Blackout GT',         kind: 'car',  L: 98,  W: 50, max: 720, accel: 440, brake: 780, rev: 175, turn: 2.8, grip: 9.2, drift: 2.1, mass: 1.2, hp: 220, seats: 2, slots: [[-34, 0]], price: 30000, sprite: 'sports', job: 'tower', blurb: 'nothing on it shines' },
};
export const MORE_CARS = Object.keys(MORE_VEHICLES).filter((id) => MORE_VEHICLES[id].kind === 'car' && !MORE_VEHICLES[id].job);   // (those in traffic and on the lots: not the jobs' own)

// A lot added to the tables every part of the game reads (the server's own at load; a page's, the lot its server sent):
// a model already known keeps what it has.
export function addVehicles(lot) {
  for (const id of Object.keys(lot || {})) {
    const v = lot[id];
    if (VEHICLES[id] || !v || VEHICLE_BY_INDEX[v.i]) continue;
    v.id = id;
    VEHICLES[id] = v;
    VEHICLE_BY_INDEX[v.i] = v;
  }
}
addVehicles(MORE_VEHICLES);
