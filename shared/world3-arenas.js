// Quick play's arenas (the owner, 12-24 10:23: "Private copy (actually I was thinking they would be custom made areas
// with level design specific to the quick games)"; docs/QUICKPLAY-PLAN.md, docs/QUICKPLAY-BUILD.md "An arena"). A match
// of quick play is the game itself - real peds, the game's own guns and cover - so an arena is a place on the map: a
// level laid out for a fight of up to eight, built here out of pieces the art already draws, in COPIES identical
// copies so that as many matches can run at once, each a place of its own.
//
// WHERE: out on the empty plain behind the Sandpiper Coast (district 52) - the one stretch of the world with nothing
// in it: no road, no path, no building, no place, no water, and (a beach district, not a wild one) no animals, no
// hunting and nothing to forage. Each copy is put where AWAY tiles of nothing lie all round it - and that far from
// every other copy - the loneliest spots first (as the Syndicate's compound finds its own: world3-compound.js).
//
// WHAT A COPY IS MADE OF: packed dirt, sand and grass underfoot and solid tiles (T.WALL) for everything that stops a
// body and a bullet - the map's rayTiles stops a shot on a wall tile and on nothing a prop is - so every container,
// wagon, hut and wall here is real cover: its art stands on wall tiles of its own footprint. No pavement, lot, road or
// building tile anywhere in it: the street's people are put where those are (server npc.js peopleBelongAt), and none
// belong here. Walled all round, with no way in: the server sets a match's players down inside and puts out anything
// else it finds there.
//
// m.matchSites: [{ id, name, copy, x0, y0, x1, y1 (the floor's bounds, world px), spawns: [{ x, y, a, team }], modes,
// cars: [{ x, y, a }] (places a car fits, for cover a match may park there) }] - the contract's shape. The server reads
// it (server/systems/matches.js); it goes to the pages with the map as well, whole, in the world's index (shared/
// regionpack.js: about a kilobyte gzipped) - the Guide's Quick Play page asks whether there are any.
// For the whole-world build only, last of its done hook (shared/world3-world.js): every list it adds to, it adds to at
// the end, and it takes nothing out of any (clearProps). Deterministic: integer arithmetic and hashes, no trig.
import { TILE, T } from './constants.js';

// COPIES of each arena; AWAY: tiles of nothing round a copy, and between two; districts: where; flat: the land's rise
// allowed under one (m); step: the scan's; grid: the coarse grid the search for "nothing" is made on (tiles)
export const ARENAS3 = { copies: 2, away: 60, districts: [52], flat: 6, step: 4, grid: 4, modes: ['gdm', 'gtdm'] };

const KEEP = 4, LUSH = 128, ROCK = 32;
// a stone wall's face: how high a fallen wall stands (px, the lowest of three), the ring round a stone level, and the
// longest piece the ring is drawn in (tiles)
const STONE = { low: 20, ring: 32, piece: 9 };
const hh = (a, b, s) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---- the pieces: what stands on the floor ----------------------------------------------------------------------------
// solid: [w, h] tiles of wall under it (its footprint - stops bodies and bullets); prop: the art's piece and what it is
// given; r: a prop's own solid circle where it has no wall tiles (a body bumps it; a bullet passes); tall: drawn high
// (it hides what is just north of it - kept to an arena's north side or to places nothing is fought over behind)
const PIECES = {
  C: { solid: [4, 2], prop: 'container', ex: (k) => ({ a: 0, c: k % 5 }) },            // a shipping container, east-west
  V: { solid: [2, 4], prop: 'container', ex: (k) => ({ a: Math.PI / 2, c: k % 5 }) },  // ...north-south
  K: { solid: [5, 8], prop: 'cstack', ex: (k) => ({ v: k % 6 }), tall: 1 },             // a stack of them, seven high
  B: { solid: [7, 2], prop: 'boxcar', ex: (k) => ({ a: 0, c: k % 4 }) },                // a freight wagon on its siding
  N: { solid: [7, 2], prop: 'tankcar', ex: (k) => ({ a: 0, c: k % 3 }) },               // a tank wagon
  T: { solid: [5, 3], prop: 'tinshack', ex: (k) => ({ s: k % 3 }) },                    // a rusted tin shack
  H: { solid: [4, 3], prop: 'stonehut', ex: () => null },                               // a stone hut, its roof still on
  P: { solid: [3, 1], prop: 'rustpickup', ex: () => ({ a: 0 }) },                       // a burnt-out pickup, east-west
  Q: { solid: [1, 3], prop: 'rustpickup', ex: () => ({ a: Math.PI / 2 }) },             // ...north-south
  M: { solid: [4, 2], prop: 'mission', ex: () => null, dy: 0.6 },                       // the old chapel's front, still standing
  U: { solid: [2, 1], prop: 'ruins', ex: (k) => ({ v: k % 3 }), dy: 0.4 },              // a corner of a fallen house
  O: { solid: [2, 2], prop: 'otank', ex: () => null },                                  // a standing tank
  // what a body walks round and a bullet does not mind. (Only pieces that are nothing but themselves: a 'forklift' is
  // a yard of the forklift job's wherever one stands - shared/loadbays.js yardSites laid a loading bay in the first
  // build's Yard, 12-24 - and a 'campfire', a 'mailbox', a 'scope', a 'fuelpump' are the game's the same way.)
  crates: { r: 12 }, pallet: { r: 11 }, pallet_b: { r: 11 }, drum: { r: 6 }, barrel: { r: 6 }, tires: { r: 8 }, spool: { r: 10 }, lumber: { r: 10 }, pipes: { r: 10 },
  dump_g: { r: 12 }, dump_b: { r: 12 }, dump_o: { r: 12 }, boulder: { r: 12 }, straddle: { r: 14 }, burnbarrel: { r: 6 }, cactus: { r: 5 }, deadtree: { r: 5 },
  headstone: { r: 3 }, wheelbarrow: { r: 6 }, haywagon: { r: 12 }, trough: { r: 8 }, woodpile: { r: 8 }, hoodoo: { r: 12 }, outcrop: { r: 14 },
  // what lies on the ground
  rubble: { r: 0 }, debris: { r: 0 }, trashpile: { r: 0 }, planks: { r: 0 }, gravel: { r: 0 }, bags: { r: 0 }, gcrane: { r: 0, ex: () => ({ a: 0 }) }, flowers_a: { r: 0 }, shrub_a: { r: 0 },
  // light for a fight after dark, from the art's own lamps: the port's yard mast (a floodlight on a pole), and a fire in
  // a barrel ('burnbarrel' above)
  ymast: { r: 6, ex: () => ({ tall: 150 }) },
};

// ---- the two levels --------------------------------------------------------------------------------------------------
// w, h: the floor (tiles); wall: how its walls are drawn ('wall' a block wall with wire on it; 'rock' rough stone);
// sym: how the half given here is carried to the other ('mirror' east-west, 'turn' half a turn) - so that the two ends
// are the same fight; half: [piece, x, y] in the first half; whole: as given (the middle, and what is for show);
// walls / rocks: [x, y, w, h] runs of plain wall and of stone (walls2: in the middle, as given); sand / grass: patches
// of ground; spawns: [x, y, team]
// (team 0 the first end's - carried to the other end as team 1; -1 anyone's); cars: [x, y, ns] places a car fits
export const ARENA_PLANS = [
  {
    id: 'yard', name: 'The Yard', w: 56, h: 38, wall: 'wall', sym: 'mirror',
    half: [
      // the west end: five alcoves down the wall, set left and right so no line runs the length of it; a row of
      // containers between them and the yard
      ['C', 0, 5], ['C', 2, 13], ['C', 0, 22], ['C', 2, 31],
      ['V', 6, 1], ['V', 6, 7], ['V', 6, 16], ['V', 6, 24], ['V', 6, 34],
      // the north: the stacks, a bay between them, the second stack a step forward
      ['K', 10, 0], ['K', 21, 2], ['V', 17, 5],
      // the yard between: containers set so that no lane runs clear from end to end
      ['C', 8, 10], ['V', 15, 11], ['C', 10, 17], ['V', 16, 19], ['C', 8, 24], ['V', 13, 25], ['C', 18, 29], ['C', 14, 32], ['V', 22, 30],
      // the siding along the south wall: wagons, an alley behind them
      ['B', 9, 34], ['N', 19, 34],
      // what a body goes round
      ['crates', 11, 14], ['pallet', 12, 21], ['drum', 19, 15], ['tires', 9, 29], ['crates', 17, 27], ['pallet_b', 25, 32], ['drum', 5, 10], ['spool', 3, 19], ['crates', 5, 28], ['dump_b', 19, 9],
      ['pallet', 22, 15], ['crates', 23, 22], ['drum', 25, 16], ['tires', 20, 36], ['barrel', 9, 37],
      // the yard's lights: floodlights on masts, three a side and one in the middle (whole)
      ['ymast', 9, 12], ['ymast', 24, 11], ['ymast', 12, 30],
    ],
    walls: [
      // the shed in the middle, its roof gone: a door in each side (the half's part of it)
      [20, 13, 4, 1], [26, 13, 2, 1], [20, 13, 1, 5], [20, 20, 1, 5], [20, 24, 7, 1],
      // a stop half across the alley; the wall behind the forward stack
      [17, 36, 1, 1], [21, 0, 5, 2],
    ],
    whole: [['C', 26, 18], ['V', 27, 9], ['V', 27, 26], ['gcrane', 28, 5], ['pipes', 30, 30], ['ymast', 28, 33], ['straddle', 38, 15], ['rubble', 14, 31], ['debris', 44, 31], ['trashpile', 1, 37], ['planks', 53, 1], ['gravel', 30, 33]],
    walls2: [[27, 36, 2, 2]],
    sand: [[24, 26, 8, 6]], grass: [[0, 36, 5, 2], [51, 0, 5, 2]],
    spawns: [[1, 2, 0], [3, 9, 0], [1, 18, 0], [2, 27, 0], [1, 35, 0], [17, 3, -1], [12, 36, -1]],
    cars: [[7, 14, 0], [22, 26, 0], [4, 15, 1]],
  },
  {
    id: 'ruins', name: 'The Ruins', w: 52, h: 44, wall: 'rock', sym: 'turn',
    half: [
      // the north end: the shack between the houses, a burnt-out pickup in the street, a hut on the square's west side
      ['T', 26, 2], ['P', 5, 10], ['Q', 21, 9], ['U', 45, 11], ['H', 9, 18], ['P', 19, 17], ['U', 31, 10], ['U', 3, 15],
      ['headstone', 45, 2], ['headstone', 47, 2], ['headstone', 49, 3], ['headstone', 45, 5], ['headstone', 48, 6], ['deadtree', 49, 1],
      ['boulder', 12, 9], ['deadtree', 24, 11], ['cactus', 41, 10], ['tires', 29, 7], ['barrel', 16, 9], ['woodpile', 38, 10], ['wheelbarrow', 34, 15], ['cactus', 1, 9], ['trough', 15, 16], ['boulder', 47, 13],
      ['rubble', 6, 3], ['rubble', 20, 5], ['rubble', 34, 3], ['debris', 27, 6], ['rubble', 11, 12], ['rubble', 40, 16], ['debris', 4, 19],
      // the village's only light: fires in barrels along the street (and two in the square, whole)
      ['burnbarrel', 8, 9], ['burnbarrel', 19, 10], ['burnbarrel', 36, 12], ['burnbarrel', 47, 10], ['burnbarrel', 25, 13],
    ],
    rocks: [
      // the first house: its walls to the knee, a door gone from the south side and the east
      [2, 1, 9, 1], [2, 1, 1, 7], [10, 1, 1, 3], [10, 6, 1, 2], [2, 7, 3, 1], [7, 7, 4, 1],
      // the second: two rooms
      [14, 1, 10, 1], [14, 1, 1, 7], [23, 1, 1, 2], [23, 5, 1, 3], [14, 7, 4, 1], [20, 7, 4, 1], [18, 1, 1, 3],
      // the third
      [32, 1, 9, 1], [32, 1, 1, 7], [40, 1, 1, 3], [40, 6, 1, 2], [32, 7, 3, 1], [37, 7, 4, 1],
      // the graveyard's wall, its gate
      [43, 1, 1, 5], [43, 8, 3, 1], [48, 8, 3, 1], [51, 1, 1, 3],
      // behind the shack
      [25, 8, 6, 1],
      // the garden walls south of the street: what divides the north end from the square
      [0, 13, 6, 1], [9, 14, 5, 1], [16, 12, 1, 4], [24, 14, 5, 1], [33, 12, 1, 4], [36, 14, 6, 1], [45, 15, 1, 4], [48, 12, 4, 1],
      // the edges: stone fallen in from the wall, so nothing runs along it
      [0, 4, 1, 2], [12, 0, 1, 2], [30, 0, 1, 1], [42, 0, 1, 1], [51, 9, 1, 2], [0, 17, 2, 2], [50, 18, 2, 2],
      // the square's corners
      [15, 19, 1, 3], [17, 22, 3, 1], [17, 16, 1, 3], [31, 16, 2, 1], [33, 19, 1, 2],
    ],
    whole: [['M', 24, 21], ['O', 4, 21], ['burnbarrel', 22, 24], ['burnbarrel', 29, 19], ['rubble', 28, 24], ['flowers_a', 23, 19], ['shrub_a', 30, 25], ['haywagon', 45, 23], ['hoodoo', 1, 42], ['outcrop', 50, 1]],
    sand: [[18, 16, 16, 12]], grass: [[44, 1, 7, 7], [1, 36, 7, 7], [0, 20, 3, 4], [49, 20, 3, 4]],
    spawns: [[5, 4, 0], [16, 4, 0], [36, 4, 0], [47, 4, 0], [28, 6, 0], [1, 21, -1], [7, 27, -1]],
    cars: [[35, 9, 0], [12, 15, 1], [44, 19, 0]],
  },
];

// ---- the tanks' level ---------------------------------------------------------------------------------------------------
// TANK WARS (shared/rules-quickplay.js MATCH.modes.gtw, server/systems/tankwars.js; the owner, 12-25 02:28: "tank
// wars" - and 12-24 10:23: "custom made areas with level design specific to the quick games"). A level of its own
// list: what the two above are asked as a fight on foot (cover every few steps, no lane a rifle sees down) is not what
// a tank wants, and its tests are its own (test/world3arenas.test.js). An Ironclad is 150 px by 80 and its shell flies
// 900 px (rules.js TANK), so:
//  - THE FLOOR is 104 by 70 tiles - 3,328 by 2,240 px, three and a half times The Yard's - TWELVE YARDS, four across
//    and three down, each some 800 px square: room for a fight at a tank's distance in each.
//  - STONE BETWEEN THE YARDS, and a way through every wall ten tiles wide and more, no two ways in a line: from the
//    north-west yard low to the south, from the next by the north wall, then low again. Every yard has two ways out
//    and more, so a wreck standing in one way shuts nobody in.
//  - HARD COVER IN EVERY YARD - a wagon, a shack, a hut, a container or two, a bar of stone - set so that every lane a
//    tank drives is five tiles wide at the least (most are seven and more), and nowhere is a tank further than seven
//    tiles from something to put between it and a gun.
//  - ONLY WHAT A SHELL DOES NOT MOVE: a stone ring and stone runs (the art's rock faces - a block wall's art falls
//    flat under a blast while its tiles stand: props.js blastBreak) and the solid pieces. Nothing small and solid
//    stands on the floor (a drum a body walks round is a snag under a track, and the bots do not look for one): the
//    lights are masts standing in the stone of the walls; what lies about is flat on the ground.
//  - TEN SPAWN POINTS, one in each yard of the outer ring, none in sight of another, 590 px and more apart, each with
//    three tiles clear all round - a fresh tank is put down at the one furthest from the fight (tankwars.js).
// copies: how many are laid (the arenas': ARENAS3.copies); modes: what is played in it (the arenas': ARENAS3.modes);
// away: the least of nothing round it, tiles (the arenas': ARENAS3.away, 60 - a floor this size has no place on the
// plain with sixty from the railway's line as well: 52 is the contract's 1,600 px and the grid's rounding).
// One copy to begin with: a second is this number and a place on the plain (the owner's to ask for).
export const TANK_PLANS = [
  {
    id: 'range', name: 'The Range', w: 104, h: 70, wall: 'rock', sym: 'turn', copies: 1, modes: ['gtw'], away: 52,
    half: [
      // the north-west yard: a wagon between its spawn and the way south
      ['B', 7, 14],
      // the next: a shack in the middle of it, a container by the wall
      ['T', 35, 8], ['C', 29, 3],
      // the third: a tank wagon, a container
      ['N', 58, 12], ['V', 71, 3],
      // the north-east: a hut, a container
      ['H', 82, 17], ['C', 84, 9],
      // the west yard of the middle row: a wagon across the way from north to south
      ['B', 8, 34],
      // the two by the middle
      ['V', 32, 26], ['T', 37, 36], ['O', 45, 28], ['C', 58, 25],
      // the lights: floodlights on masts, each standing in the stone of a wall - nothing a tank can run into
      ['ymast', 25, 5], ['ymast', 78, 5], ['ymast', 51, 14], ['ymast', 52, 25], ['ymast', 25, 25], ['ymast', 18, 12], ['ymast', 92, 10],
      ['ymast', 4, 22], ['ymast', 47, 22], ['ymast', 72, 22], ['ymast', 100, 22],
      // what the shells have left on the ground
      ['rubble', 12, 4], ['debris', 21, 18], ['gravel', 40, 14], ['rubble', 46, 4], ['debris', 66, 8], ['gravel', 74, 17], ['rubble', 96, 16], ['debris', 88, 12],
      ['rubble', 15, 28], ['gravel', 5, 30], ['debris', 30, 34], ['rubble', 44, 33], ['gravel', 62, 30], ['debris', 70, 27],
    ],
    rocks: [
      // between the north yards and the middle ones: a way through in each
      [0, 22, 9, 1], [19, 22, 7, 1], [26, 22, 8, 1], [44, 22, 7, 1], [53, 22, 5, 1], [68, 22, 11, 1], [79, 22, 9, 1], [98, 22, 6, 1],
      // between the north yards: a way low to the south, then one by the north wall, then low again
      [25, 0, 1, 11], [51, 10, 2, 19], [78, 0, 1, 11],
      // between the middle yards
      [25, 23, 1, 6], [25, 39, 1, 8],
      // in the north-west yard: a bar between its spawn and the way east; in the north-east: the same
      [18, 8, 1, 9], [92, 6, 1, 8],
    ],
    whole: [],
    sand: [[41, 28, 22, 14]], grass: [[0, 0, 6, 3], [53, 17, 7, 5], [79, 0, 5, 4]],
    spawns: [[6, 6, 0], [45, 16, 0], [60, 5, 0], [98, 6, 0], [4, 41, 0]],
    cars: [],
  },
];

// The same level laid out: every solid tile, every prop, the spawns - in the floor's own tiles (0, 0 its north-west
// corner). { w, h, cells (Uint8Array: 0 dirt, 1 sand, 2 grass, 3 wall, 4 stone), props: [[type, x, y (tiles, its
// middle), r, extra]], solids: [[x, y, w, h, piece]] (the solid pieces' footprints), fences: [[x0, y0, x1, y1]] (tiles:
// the block walls' runs), stones: [[x, y, w, h]] (the stone's), spawns: [{ tx, ty, team }], cars: [{ tx, ty, ns }] }
export const FLOOR = { DIRT: 0, SAND: 1, GRASS: 2, WALL: 3, ROCK: 4 };
export function layoutOf(plan) {
  const { w, h } = plan, cells = new Uint8Array(w * h), props = [], spawns = [], cars = [], solids = [];
  const flip = plan.sym === 'mirror' ? (x, y, pw, ph) => [w - x - pw, y] : (x, y, pw, ph) => [w - x - pw, h - y - ph];
  const rect = (x, y, pw, ph, v) => { for (let yy = y; yy < y + ph; yy++) for (let xx = x; xx < x + pw; xx++) if (xx >= 0 && yy >= 0 && xx < w && yy < h) cells[yy * w + xx] = v; };
  for (const [x, y, pw, ph] of plan.sand || []) rect(x, y, pw, ph, FLOOR.SAND);
  for (const [x, y, pw, ph] of plan.grass || []) rect(x, y, pw, ph, FLOOR.GRASS);
  let n = 0;
  const piece = (t, x, y) => {
    const P = PIECES[t];
    if (!P) throw new Error(`no piece '${t}'`);
    const k = n++;
    if (P.solid) { const [pw, ph] = P.solid; rect(x, y, pw, ph, FLOOR.WALL); solids.push([x, y, pw, ph, t]); props.push([P.prop, x + pw / 2, y + ph / 2 + (P.dy || 0), 0, P.ex(k)]); }
    else props.push([t, x + 0.5, y + 0.5, P.r, P.ex ? P.ex(k) : null]);
  };
  const both = (list, fn, size) => { for (const it of list || []) { fn(it, false); const [pw, ph] = size(it), [fx, fy] = flip(it[size.x], it[size.y], pw, ph); const twin = it.slice(); twin[size.x] = fx; twin[size.y] = fy; fn(twin, true); } };
  const psize = Object.assign((it) => (PIECES[it[0]].solid || [1, 1]), { x: 1, y: 2 }), rsize = Object.assign((it) => [it[2], it[3]], { x: 0, y: 1 });
  both(plan.walls, ([x, y, pw, ph]) => rect(x, y, pw, ph, FLOOR.WALL), rsize);
  for (const [x, y, pw, ph] of plan.walls2 || []) rect(x, y, pw, ph, FLOOR.WALL);
  both(plan.rocks, ([x, y, pw, ph]) => rect(x, y, pw, ph, FLOOR.ROCK), rsize);
  both(plan.half, ([t, x, y]) => piece(t, x, y), psize);
  for (const [t, x, y] of plan.whole || []) piece(t, x, y);
  for (const [x, y, team] of plan.spawns) {
    spawns.push({ tx: x, ty: y, team });
    const [fx, fy] = flip(x, y, 1, 1);
    spawns.push({ tx: fx, ty: fy, team: team < 0 ? -1 : 1 - team });
  }
  for (const [x, y, ns] of plan.cars || []) { cars.push({ tx: x, ty: y, ns }); const [fx, fy] = flip(x, y, ns ? 2 : 3, ns ? 3 : 2); cars.push({ tx: fx, ty: fy, ns }); }
  // the block walls' runs (the art's fence lines along them): every row's and every column's runs of plain wall that no
  // piece stands on - a piece's own tiles are its own art
  const own = new Uint8Array(w * h);
  const mark = (x, y, pw, ph) => { for (let yy = y; yy < y + ph; yy++) for (let xx = x; xx < x + pw; xx++) if (xx >= 0 && yy >= 0 && xx < w && yy < h) own[yy * w + xx] = 1; };
  both(plan.half, ([t, x, y]) => { const P = PIECES[t]; if (P.solid) mark(x, y, P.solid[0], P.solid[1]); }, psize);
  for (const [t, x, y] of plan.whole || []) { const P = PIECES[t]; if (P.solid) mark(x, y, P.solid[0], P.solid[1]); }
  const fences = [], plain = (x, y) => x >= 0 && y >= 0 && x < w && y < h && cells[y * w + x] === FLOOR.WALL && !own[y * w + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!plain(x, y)) continue;
    if (!plain(x - 1, y)) { let e = x; while (plain(e + 1, y)) e++; if (e > x || (!plain(x, y - 1) && !plain(x, y + 1))) fences.push([x, y + 0.5, e + 1, y + 0.5]); }
    if (!plain(x, y - 1)) { let e = y; while (plain(x, e + 1)) e++; if (e > y) fences.push([x + 0.5, y, x + 0.5, e + 1]); }
  }
  // the stone's runs the same way: [x, y, w, h] - each drawn as a low face of rock (lay)
  const stones = [], rock = (x, y) => x >= 0 && y >= 0 && x < w && y < h && cells[y * w + x] === FLOOR.ROCK;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!rock(x, y)) continue;
    if (!rock(x - 1, y)) { let e = x; while (rock(e + 1, y)) e++; if (e > x || (!rock(x, y - 1) && !rock(x, y + 1))) stones.push([x, y, e - x + 1, 1]); }
    if (!rock(x, y - 1)) { let e = y; while (rock(x, e + 1)) e++; if (e > y) stones.push([x, y, 1, e - y + 1]); }
  }
  return { w, h, cells, props, solids, fences, stones, spawns, cars };
}
// can a body stand on a floor cell
export const openCell = (L, x, y) => x >= 0 && y >= 0 && x < L.w && y < L.h && L.cells[y * L.w + x] < FLOOR.WALL;

// ---- where they go -----------------------------------------------------------------------------------------------------
const NATURAL = new Set(['boulder', 'cactus', 'shrub_a', 'shrub_b', 'bush_a', 'bush_b', 'bush_c', 'outcrop', 'cliff', 'hoodoo', 'rk', 'tree_a', 'tree_b', 'deadtree', 'log', 'flowers_a', 'flowers_big', 'palm_a', 'palm_b', 'palm_c', 'palm_d', 'palm_s', 'ginger', 'driftwood', 'bamboo']);
const GROUND = new Set([T.GRASS, T.SAND, T.DIRT]);
const PLACES = ['pois', 'natureSites', 'landmarks', 'parking', 'tracks', 'airPads', 'jumps', 'restSpots', 'wayside', 'pickables', 'springs', 'gates', 'homes'];   // (the lists of things with a place of their own: all there by the time this runs)
// Every thing on any of the map's lists that has a place - an x and a y, a tx and a ty (tiles), a pair of numbers (a
// point of a line), entries walked through and through - as the arenas' test asks it of the ground round a copy
// (test/world3arenas.test.js `things`: PLACES above names the lists of places; a railway's line and what there is to
// forage are on lists of their own, and the tanks' first place stood 47 tiles from a line of rails). A list counts in
// tiles when none of its points lies past the map's width and height in tiles, else in px. fn(tx, ty), in tiles.
const NOT_PLACES = new Set(['props', 'matchSites', 'world3']);
function eachPlace(m, fn) {
  const walk = (v, got, d) => {
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || v instanceof Map || v instanceof Set || d > 5) return;
    if (Array.isArray(v)) { if (v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number') got.pair.push(v); else for (const q of v) walk(q, got, d + 1); return; }
    if (typeof v.x === 'number' && typeof v.y === 'number') got.xy.push([v.x, v.y]);
    if (typeof v.tx === 'number' && typeof v.ty === 'number') got.t.push([v.tx, v.ty]);
    for (const key of Object.keys(v)) { const c = v[key]; if (c && typeof c === 'object') walk(c, got, d + 1); }
  };
  for (const k of Object.keys(m)) {
    if (NOT_PLACES.has(k) || !Array.isArray(m[k])) continue;
    const got = { xy: [], pair: [], t: [] };
    walk(m[k], got, 0);
    for (const [x, y] of got.t) fn(x, y);
    for (const P of [got.xy, got.pair]) { const tiles = P.every(([x, y]) => x < m.w && y < m.h); for (const [x, y] of P) fn(tiles ? x : x / TILE, tiles ? y : y / TILE); }
  }
}
// how far (tiles) every cell of a coarse grid is from anything of the world's: a built tile, water, a cliff, a thing
// that is not a plant or a stone, a place of the game's. { G, GW, GH, D } - D in grid cells
function nothingMap(m, every = false) {
  const S = ARENAS3, G = S.grid, W = m.w, H = m.h, GW = Math.ceil(W / G), GH = Math.ceil(H / G), D = new Uint16Array(GW * GH).fill(65535);
  const mark = (tx, ty, r = 0) => { for (let y = Math.floor((ty - r) / G); y <= Math.floor((ty + r) / G); y++) for (let x = Math.floor((tx - r) / G); x <= Math.floor((tx + r) / G); x++) if (x >= 0 && y >= 0 && x < GW && y < GH) D[y * GW + x] = 0; };
  for (let ty = 0; ty < H; ty++) { const row = ty * W, gy = Math.floor(ty / G) * GW; for (let tx = 0; tx < W; tx++) if (!GROUND.has(m.tiles[row + tx]) || !m.land[row + tx]) D[gy + Math.floor(tx / G)] = 0; }
  for (const p of m.props) if (!NATURAL.has(p.t)) mark(p.x / TILE, p.y / TILE, 1);
  for (const b of m.buildings) if (b && !b.gone) mark(b.tx + b.tw / 2, b.ty + b.th / 2, Math.max(b.tw, b.th) / 2 + 1);
  for (const k of PLACES) for (const q of (Array.isArray(m[k]) ? m[k] : [])) {
    if (!q) continue;
    if (typeof q.x === 'number' && typeof q.y === 'number') { mark(q.x / TILE, q.y / TILE, 2); if (typeof q.w === 'number' && typeof q.h === 'number') mark((q.x + q.w) / TILE, (q.y + q.h) / TILE, 2); }
    for (const pt of q.pts || []) mark((pt[0] ?? pt.x) / TILE, (pt[1] ?? pt.y) / TILE, 2);
  }
  if (every) eachPlace(m, (tx, ty) => mark(tx, ty, 2));   // (the tanks' level: everything on any of the map's lists - a railway's line, a thing to forage)
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const i = y * GW + x; let d = D[i]; if (x > 0) d = Math.min(d, D[i - 1] + 1); if (y > 0) { d = Math.min(d, D[i - GW] + 1); if (x > 0) d = Math.min(d, D[i - GW - 1] + 1); if (x < GW - 1) d = Math.min(d, D[i - GW + 1] + 1); } D[i] = d; }
  for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) { const i = y * GW + x; let d = D[i]; if (x < GW - 1) d = Math.min(d, D[i + 1] + 1); if (y < GH - 1) { d = Math.min(d, D[i + GW] + 1); if (x > 0) d = Math.min(d, D[i + GW - 1] + 1); if (x < GW - 1) d = Math.min(d, D[i + GW + 1] + 1); } D[i] = d; }
  return { G, GW, GH, D };
}

// The copies' places: for each plan in turn COPIES rectangles (the floor and the wall round it), each with AWAY tiles
// of nothing round it and AWAY from every one chosen before, on level ground in the districts - the loneliest first.
// (taken, N: the places chosen so far and the map of nothing, handed on from one list of plans to the next - allPlaces)
function placesFor(m, plans, taken = [], N = nothingMap(m)) {
  const S = ARENAS3, { G, GW, D } = N, W = m.w, H = m.h, DS = new Set(S.districts), out = [];
  const clear = (x0, y0, w, h) => {   // (tiles of nothing round the rectangle, at the least: the grid's own, rounded down)
    let lo = 65535;
    for (let y = Math.floor(y0 / G); y <= Math.floor((y0 + h - 1) / G); y++) for (let x = Math.floor(x0 / G); x <= Math.floor((x0 + w - 1) / G); x++) lo = Math.min(lo, D[y * GW + x]);
    return (lo - 1) * G;
  };
  const level = (x0, y0, w, h) => {
    let lo = 255, hi = 0;
    for (let y = y0; y < y0 + h; y += 2) for (let x = x0; x < x0 + w; x += 2) {
      const i = m.idx(x, y);
      if (!DS.has(m.dist[i]) || !m.land[i]) return false;
      if (m.relief) { lo = Math.min(lo, m.relief[i]); hi = Math.max(hi, m.relief[i]); if (hi - lo > S.flat) return false; }
    }
    return true;
  };
  for (let c = 0; c < S.copies; c++) for (const plan of plans) {
    if (c >= (plan.copies || S.copies)) continue;   // (a level laid fewer times than the arenas are: the tanks')
    const w = plan.w + 2, h = plan.h + 2, away = plan.away || S.away;   // (with its wall; a level's own least of nothing round it)
    let best = null;
    for (let y = S.away; y + h + S.away < H; y += S.step) for (let x = S.away; x + w + S.away < W; x += S.step) {
      if (!DS.has(m.dist[m.idx(x + (w >> 1), y + (h >> 1))])) continue;
      const cl = clear(x, y, w, h);
      if (cl < away) continue;
      let apart = true;
      for (const t of taken) if (x < t.x + t.w + away && t.x < x + w + away && y < t.y + t.h + away && t.y < y + h + away) { apart = false; break; }
      if (!apart || !level(x, y, w, h)) continue;
      const score = cl + hh(x, y, 9301) * 3;
      if (!best || score > best.score) best = { x, y, w, h, score, clear: cl };
    }
    if (!best) continue;
    taken.push(best);
    out.push({ plan, copy: c, tx: best.x + 1, ty: best.y + 1, clear: best.clear });
  }
  return out;
}

// ---- laying one down ---------------------------------------------------------------------------------------------------
const FACE = [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4, Math.PI, -3 * Math.PI / 4, -Math.PI / 2, -Math.PI / 4];
// which of eight ways a spawn faces: toward the middle of the floor (no trig: by which side of the diagonals it is)
const facing = (dx, dy) => { const ax = Math.abs(dx), ay = Math.abs(dy); if (ax > 2 * ay) return dx > 0 ? 0 : 4; if (ay > 2 * ax) return dy > 0 ? 2 : 6; return dx > 0 ? (dy > 0 ? 1 : 7) : (dy > 0 ? 3 : 5); };
// What grew where a level goes is cleared where it stands - the generator's own way for a designed place (shared/
// naturesites.js dropProp: the slot kept as 'painted', its solid footprint gone) - and never taken out of the list.
// A prop's number is in the art's chunks (the pole a signal's lights hang from: client/art2/game/chunkbake.js
// signalLenses) and the server compares each chunk it bakes with the build before's byte for byte (server/artbake.js):
// measured 12-24, the plain's palms stand before all 3,188 signal poles in the list, so one of them taken out would
// have had every chunk with a traffic light drawn again and sent to every page again. The same care for the solid
// footprints' table: nothing is taken out of it. -> how many were cleared
function clearProps(m, x0, y0, x1, y1) {
  let n = 0;
  for (let i = 0; i < m.props.length; i++) {
    const p = m.props[i];
    if (!p || p.t === 'painted' || p.x < x0 || p.x >= x1 || p.y < y0 || p.y >= y1) continue;
    const e = m.propSolid.get(i);
    if (e) {
      const k = m.idx(Math.floor(e.x / TILE), Math.floor(e.y / TILE)), own = m.solidProps.get(k), at = own ? own.indexOf(e) : -1;
      if (at >= 0) own.splice(at, 1);   // (its tile's list stays, empty: a tile taken out of solidProps would move every later tile's place in it - their numbers in the world's region files, shared/regionpack.js: 74 far regions' files changed for that, measured 12-24)
      m.propSolid.delete(i);
    }
    m.props[i] = { t: 'painted', x: p.x, y: p.y };
    n++;
  }
  return n;
}

function lay(m, H3, site) {
  const { plan, copy, tx: X, ty: Y } = site, L = layoutOf(plan), { w, h } = L;
  const stone = plan.wall === 'rock';
  // the ground cleared of what grew there, a little past the wall
  site.cleared = clearProps(m, (X - 3) * TILE, (Y - 3) * TILE, (X + w + 3) * TILE, (Y + h + 3) * TILE);
  const set = (x, y, t, res) => { const i = m.idx(x, y); m.tiles[i] = t; m.reserve[i] = ((m.reserve[i] | KEEP) & ~(LUSH | ROCK)) | res; };
  // the wall all round (no way in), then the floor and what stands on it
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h) { set(X + x, Y + y, T.WALL, stone ? ROCK : 0); continue; }
    const c = L.cells[y * w + x];
    if (c === FLOOR.WALL) set(X + x, Y + y, T.WALL, 0);
    else if (c === FLOOR.ROCK) set(X + x, Y + y, T.WALL, ROCK);
    else set(X + x, Y + y, c === FLOOR.SAND ? T.SAND : c === FLOOR.GRASS ? T.GRASS : T.DIRT, 0);
  }
  const px = (t) => Math.round(t * TILE);
  // the block walls' art: the outer wall's four sides (a block wall's - a stone ring needs none), the runs inside
  const runs = L.fences.map(([a, b, c, d]) => [X + a, Y + b, X + c, Y + d]);
  if (!stone) runs.push([X - 1, Y - 0.5, X + w + 1, Y - 0.5], [X - 1, Y + h + 0.5, X + w + 1, Y + h + 0.5], [X - 0.5, Y - 1, X - 0.5, Y + h + 1], [X + w + 0.5, Y - 1, X + w + 0.5, Y + h + 1]);
  for (const [a, b, c, d] of runs) H3.addProp(m, 'fenceline', px(a), px(b), 0, { kind: 'wall', tx: px(c) - px(a), ty: px(d) - px(b) });
  // the stone's art: each run a low face of mossy rock standing on its tiles (the relief's own piece - a wall you can
  // see is one: bare rock tiles read as ground you walk into, the owner 10-21); the ring round a stone level the same,
  // higher and rougher (each face's own look by its place in the level, not on the map: every copy the same stones)
  const face = (x, y, pw, ph, ht, rough) => H3.addProp(m, 'cliff', px(X + x + pw / 2), px(Y + y + ph), 0, { w: pw * TILE, d: ph * TILE, h: ht, s: 1 + Math.floor(hh(x, y, 9311) * 40), ...(rough && { rough: 1 }) });
  for (const [x, y, pw, ph] of L.stones) face(x, y, pw, ph, STONE.low + 2 * Math.floor(hh(x, y, 9313) * 3), hh(x, y, 9317) < 0.35);
  if (stone) for (const [x, y, pw, ph] of [[-1, -1, w + 2, 1], [-1, 0, 1, h], [w, 0, 1, h], [-1, h, w + 2, 1]]) { const n = Math.ceil(Math.max(pw, ph) / STONE.piece); for (let k = 0; k < n; k++) { const a = Math.floor(k * Math.max(pw, ph) / n), b = Math.floor((k + 1) * Math.max(pw, ph) / n); if (pw > ph) face(x + a, y, b - a, 1, STONE.ring, true); else face(x, y + a, 1, b - a, STONE.ring, true); } }
  for (const [t, x, y, r, ex] of L.props) H3.addProp(m, t, px(X + x), px(Y + y), r, ex);
  // the site, as the server reads it
  const mx = w / 2, my = h / 2;
  (m.matchSites ||= []).push({
    id: plan.id, name: plan.name, copy,
    x0: X * TILE, y0: Y * TILE, x1: (X + w) * TILE, y1: (Y + h) * TILE,
    spawns: L.spawns.map((s) => ({ x: px(X + s.tx + 0.5), y: px(Y + s.ty + 0.5), a: FACE[facing(mx - s.tx - 0.5, my - s.ty - 0.5)], team: s.team })),
    modes: (plan.modes || ARENAS3.modes).slice(),
    cars: L.cars.map((c) => ({ x: px(X + c.tx + (c.ns ? 1 : 1.5)), y: px(Y + c.ty + (c.ns ? 1.5 : 1)), a: c.ns ? Math.PI / 2 : 0 })),
  });
}

// Every level's place: the arenas' first - exactly where they were before there was another list - then the tanks'
// level: the loneliest place left for a floor its size, at least its own `away` from everything on ANY of the map's
// lists (nothingMap `every`) and from each arena. All chosen before anything is laid.
function allPlaces(m) {
  const taken = [], N = nothingMap(m);
  return [...placesFor(m, ARENA_PLANS, taken, N), ...placesFor(m, TANK_PLANS, taken, nothingMap(m, true))];
}

// where the copies would go, nothing laid: [{ id, copy, x, y (the floor's corner, tiles), w, h, clear }] - for a look at
// the land before (tools/arena-shot.mjs --cost: the art's chunks as they were)
export const planSites3 = (m) => allPlaces(m).map((s) => ({ id: s.plan.id, copy: s.copy, x: s.tx, y: s.ty, w: s.plan.w, h: s.plan.h, clear: s.clear }));

// The arenas laid on the map (the whole-world build's last step). -> { built, sites: [{ id, copy, x, y, w, h, clear
// (tiles of nothing round it), cleared (props that grew there) }] }
export function matchSites3(m, H3) {
  const out = { built: 0, sites: [] };
  if (!H3 || !H3.addProp || m.matchSites) return out;
  for (const site of allPlaces(m)) {
    lay(m, H3, site);
    out.built++;
    out.sites.push({ id: site.plan.id, copy: site.copy, x: site.tx, y: site.ty, w: site.plan.w, h: site.plan.h, clear: site.clear, cleared: site.cleared });
  }
  return out;
}
