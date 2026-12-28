// The title homes (the owner, 12-27 12:14: "there could be some home rewards too for different titles. Like hunters can
// eventually get a hunting cabin ... Fishing would unlock different fishing shacks around the world with boat docks ...
// ones that you might not necessarily get to purchase ... You'd have to earn it through the progression system"; 13:20:
// "Build the homes out and put them in logical areas that support the play style of the different titles ... use some
// creative freedom and logic"). A home a title's tier gives (shared/rules-titlehomes.js has the words; server/systems/
// titlehomes.js hands it over): a small house of the art's own pieces on open ground where that title is played, its
// door on the south wall, a place to park, a drive out to the nearest road or track, and what the title wants by it -
// a pier and a berth for the angler, a pad for the pilot's helicopter, a garage for the driver and the racer, a field
// for the farmer, a fire and hide racks for the hunter.
//
// WHERE: each has places to look round (tiles of World v3's frame), nearest first; the first spot that fits is taken -
// plain open ground nothing else has claimed (no building, no designed place's ground, nothing man-made standing on
// it), level, with a way to a road or a track and, where the home needs one, water for its pier beside it. So a home
// moves with the land if the land is ever redrawn, and one with nowhere to go is left out (out.missed), not forced in.
//
// m.titleHomes: [{ id (the home's, in m.homes), k (the title), tier (1 Skilled, 2 Expert, 3 Master), x, y (the door,
// px), pad: { x, y } (a helipad), stand: { x, y, a } (a plane's), field (its field's index in m.fields) }] - what the
// server reads. The homes themselves are homes like any other (m.homes: `title`, `tier` mark them) and join their
// lists LAST, in this file's order - a home's number is its place in m.homes, and a player's homes are kept by number:
// a new title home is added at the end of TITLE_HOMES3, never between two (server titlehomes.js reconcile mends a
// profile if the numbers ever do move).
// For the whole-world build only, the last line of its done hook (shared/world3-world.js): every list it adds to, it
// adds to at the end; what grew where a home goes is cleared in place, never taken out of the list (the arenas' rule:
// a prop's number is in the art's chunks). Deterministic: integer tiles and hashes, no trig, nothing at load.
import { TILE, T } from './constants.js';
import { skeletonRoom } from './world3-biomes.js';   // (the room kept along the highways' and the arterials' lines: no farm or field on it)

const KEEP = 4, LUSH = 128;
const hh = (a, b, s) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// what grows or lies about by itself: cleared where a home goes, walked through by its drive
const NATURAL = new Set(['boulder', 'cactus', 'shrub_a', 'shrub_b', 'bush_a', 'bush_b', 'bush_c', 'tree_a', 'tree_b', 'deadtree', 'log', 'flowers_a', 'flowers_big', 'palm_a', 'palm_b', 'palm_c', 'palm_d', 'palm_s', 'ginger', 'driftwood', 'bamboo', 'redwood', 'rwstump', 'rwlog', 'painted']);
// what stands tall: drawn up the screen from its foot, so one south of a house stands in front of it - how many tiles
// south of a lot each kind is cleared (a redwood's trunk rises a screen's height)
// (12-27: 14 for a redwood was not enough - the visibility audit, test/visaudit.test.js, found one 18 tiles south of the
// Lake Cabin's lot over its door and its fish table)
const TALL = [[new Set(['redwood']), 26], [new Set(['tree_a', 'tree_b', 'palm_a', 'palm_b', 'palm_c', 'palm_d', 'deadtree']), 6], [new Set(['palm_s', 'bamboo']), 3]];
const WET = (t) => t === T.WATER || t === T.DEEP;
// a way out ends on one of these; a drive is walked over these
const WAY_END = new Set([T.ROAD, T.SIDEWALK, T.LOT]);
const WALKED = new Set([T.GRASS, T.DIRT, T.SAND, T.PLAZA, T.SIDEWALK, T.LOT, T.ROAD]);

// the houses: w, h (tiles); wall and roof as the art's building spec takes them (client/art2/buildings.js). Every one a
// 'shack' to the art - a cottage's front, a door and windows (a 'house' built this way is drawn with a shop's front and
// its name on a board: seen on a page, 12-27); big: a house to the game (its listing's word, its rooms)
const WOOD = { style: 'siding', pitch: 'gable' };
const LOOKS = {
  leanto: { w: 4, h: 3, bkind: 'shack', roof: 'shingle', spec: { ...WOOD, wallColor: '#6e5238', roof: 'shingle', roofColor: '#4e5a44', slope: 0.5 } },
  cabin: { w: 6, h: 4, bkind: 'shack', roof: 'shingle', spec: { ...WOOD, wallColor: '#7a5a3a', roof: 'shingle', roofColor: '#5a4636', slope: 0.5 } },
  lodge: { w: 10, h: 6, bkind: 'shack', big: 1, roof: 'shingle', spec: { ...WOOD, wallColor: '#6a4a30', roof: 'shingle', roofColor: '#3e4a3a', slope: 0.48 } },
  beachhut: { w: 5, h: 3, bkind: 'shack', roof: 'metal', spec: { ...WOOD, wallColor: '#8fb4c0', roof: 'metal', roofColor: '#8a8f94', slope: 0.42 } },
  lakecabin: { w: 6, h: 4, bkind: 'shack', roof: 'shingle', spec: { ...WOOD, wallColor: '#5e7460', roof: 'shingle', roofColor: '#4a3e34', slope: 0.5 } },
  isleshack: { w: 7, h: 5, bkind: 'shack', roof: 'metal', spec: { ...WOOD, wallColor: '#c9b28a', roof: 'metal', roofColor: '#7a4a3a', slope: 0.46 } },
  farm1: { w: 6, h: 4, bkind: 'shack', roof: 'metal', spec: { ...WOOD, wallColor: '#e2dccb', roof: 'metal', roofColor: '#8a3a30', slope: 0.5 } },
  farm2: { w: 8, h: 5, bkind: 'shack', big: 1, roof: 'shingle', spec: { ...WOOD, wallColor: '#e8e2d0', roof: 'shingle', roofColor: '#5a3a34', slope: 0.5 } },
  farm3: { w: 10, h: 6, bkind: 'shack', big: 1, roof: 'shingle', spec: { ...WOOD, wallColor: '#f0ead8', roof: 'shingle', roofColor: '#4a3030', slope: 0.5 } },
  bunk: { w: 5, h: 3, bkind: 'shack', roof: 'metal', spec: { ...WOOD, wallColor: '#9aa4a8', roof: 'metal', roofColor: '#6a7480', slope: 0.36 } },
  pilot2: { w: 8, h: 5, bkind: 'shack', big: 1, roof: 'metal', spec: { ...WOOD, wallColor: '#d8d2c0', roof: 'metal', roofColor: '#4a5a6a', slope: 0.44 } },
  pilot3: { w: 10, h: 6, bkind: 'shack', big: 1, roof: 'metal', spec: { ...WOOD, wallColor: '#e4dfd0', roof: 'metal', roofColor: '#3a4a5a', slope: 0.44 } },
  flat: { w: 5, h: 4, bkind: 'shack', roof: 'metal', spec: { ...WOOD, wallColor: '#b0a898', roof: 'metal', roofColor: '#5a5e64', slope: 0.38 } },
  house2: { w: 8, h: 5, bkind: 'shack', big: 1, roof: 'shingle', spec: { ...WOOD, wallColor: '#c8c0b0', roof: 'shingle', roofColor: '#4a4a52', slope: 0.48 } },
  house3: { w: 10, h: 6, bkind: 'shack', big: 1, roof: 'shingle', spec: { style: 'stone', pitch: 'gable', wallColor: '#b8b0a0', roof: 'shingle', roofColor: '#3a3e48', slope: 0.48 } },
  tent: { w: 4, h: 3, bkind: 'shack', roof: 'metal', spec: { ...WOOD, wallColor: '#b9a878', roof: 'metal', roofColor: '#a89a70', slope: 0.6 } },
  digshack: { w: 6, h: 4, bkind: 'shack', roof: 'metal', spec: { ...WOOD, wallColor: '#a8845a', roof: 'metal', roofColor: '#8a5a3a', slope: 0.42 } },
  office: { w: 8, h: 5, bkind: 'shack', big: 1, roof: 'metal', spec: { ...WOOD, wallColor: '#8a6a4a', roof: 'metal', roofColor: '#6a3a2a', slope: 0.46 } },
};

// The homes, in the order of their numbers. k, tier: whose; name; look: LOOKS; what: the word for it in a listing;
// worth: what furnishes it (homelayout.js tierOf - never a price: it is not for sale); plan: its rooms (homelayout.js
// PLANS); slots: garage spaces; at: where to look, [tx, ty] nearest first; R: how far round each; ground: what it may
// stand on ('sand': a beach's sand too; 'desert': the desert's sand and bare ground); dock: { len (the pier, tiles), house (a roofed slip) } - it must have water;
// garage: a garage building beside it, that many tiles wide; field: [w, h] tiles of crop; pad: a helipad; stand: a
// plane's stand; props: [piece, dx, dy (tiles from the house's north-west corner), solid r, extra]
export const TITLE_HOMES3 = [
  { k: 'hunter', tier: 1, name: "Hunter's Lean-to", look: 'leanto', what: 'hunting camp', worth: 8000, plan: 'trailer', slots: 1, at: [[1420, 1290], [1500, 1250]], R: 70,
    props: [['campfire', 1.5, 6.2, 0, { rest: 1 }], ['log', -0.4, 6.4, 8, { len: 80, a: 1.2, seat: 1 }], ['hiderack', 5.4, 2.2, 6], ['woodpile', -1.2, 2.2, 6], ['tent', 6.4, 5.6, 10, { v: 1 }], ['lantern', 3.4, 4.4, 4]] },
  { k: 'hunter', tier: 2, name: "Hunter's Cabin", look: 'cabin', what: 'hunting cabin', worth: 30000, plan: 'house', slots: 2, at: [[1160, 470], [1220, 520]], R: 70,
    props: [['campfire', 2.5, 7.4, 0, { rest: 1 }], ['logbench', 0.6, 7.6, 8], ['hiderack', 7.6, 1.6, 6], ['hiderack', 7.6, 3.4, 6], ['woodpile', -1.2, 2.6, 6], ['lantern', 4.6, 5.4, 4], ['barrel', -1.0, 0.8, 6]] },
  { k: 'hunter', tier: 3, name: "Hunter's Lodge", look: 'lodge', what: 'hunting lodge', worth: 90000, plan: 'mansion', slots: 3, at: [[1880, 1100], [1990, 1340]], R: 80,
    props: [['campfire', 4.5, 9.6, 0, { rest: 1 }], ['logbench', 2.4, 9.8, 8], ['logbench', 6.6, 9.8, 8], ['hiderack', 11.6, 1.6, 6], ['hiderack', 11.6, 3.4, 6], ['hiderack', 11.6, 5.2, 6], ['woodpile', -1.2, 2.6, 6], ['woodpile', -1.2, 4.2, 6], ['lantern', 3.2, 7.4, 4], ['lantern', 6.8, 7.4, 4]] },
  { k: 'angler', tier: 1, name: "Angler's Beach Hut", look: 'beachhut', what: 'beach hut with a dock', worth: 8000, plan: 'trailer', slots: 1, at: [[1463, 3768], [1000, 3420], [684, 2644]], R: 70, ground: 'sand', dock: { len: 5 },
    props: [['rods', 5.6, 2.4, 0], ['lobsterpots', -1.0, 2.2, 6], ['cooler', 3.6, 4.4, 4, { v: 1 }], ['chair', 1.2, 4.6, 4, { a: 1.57, v: 2 }], ['surfboard', 5.8, 0.8, 0]] },
  { k: 'angler', tier: 2, name: 'Lake Cabin', look: 'lakecabin', what: 'lake cabin with a boat shed', worth: 30000, plan: 'house', slots: 2, at: [[1650, 1060], [1730, 1160], [1300, 1500]], R: 70, dock: { len: 6, house: 1 },
    props: [['rods', 6.6, 3.4, 0], ['fishtable', -1.4, 3.0, 8], ['netrack', 7.8, 1.6, 6], ['campfire', 2.5, 7.2, 0, { rest: 1 }], ['logbench', 0.6, 7.4, 8]] },
  { k: 'angler', tier: 3, name: 'Island Shack', look: 'isleshack', what: 'island shack with a boat garage', worth: 90000, plan: 'house', slots: 3, at: [[2565, 3403], [604, 3164], [458, 2071]], R: 24, ground: 'sand', dock: { len: 6, house: 1 }, island: 1,
    props: [['rods', 7.6, 4.4, 0], ['fishtable', -1.4, 3.6, 8], ['netrack', 8.8, 1.6, 6], ['lobsterpots', 8.8, 3.6, 6], ['hammock', -2.2, 1.2, 0], ['torch', 2.2, 6.4, 3], ['torch', 4.8, 6.4, 3], ['cooler', 5.8, 6.6, 4, { v: 2 }]] },
  { k: 'farmer', tier: 1, name: 'Smallholding', look: 'farm1', what: 'small farm', worth: 8000, plan: 'house', slots: 2, at: [[2960, 1090], [2990, 1130]], R: 90, field: [12, 8],
    props: [['kgarden', -2.4, 1.6, 0], ['wheelbarrow', 6.8, 3.4, 6], ['hayBale', 7.2, 0.8, 8], ['trough', -1.2, 4.6, 8]] },
  { k: 'farmer', tier: 2, name: 'Valley Farm', look: 'farm2', what: 'farm', worth: 30000, plan: 'house', slots: 3, at: [[3800, 1050], [3700, 1100]], R: 90, field: [18, 12],
    props: [['kgarden', -2.6, 1.8, 0], ['raisedbed', -2.6, 4.2, 0], ['beehive', 9.4, 0.8, 5], ['hayBale', 9.2, 2.6, 8], ['hayBale', 10.4, 2.6, 8], ['haywagon', 10.0, 4.8, 12], ['trough', -1.4, 6.0, 8], ['scarecrow', 4.0, 8.6, 3]] },
  { k: 'farmer', tier: 3, name: 'Big Acre Farm', look: 'farm3', what: 'large farm', worth: 90000, plan: 'mansion', slots: 4, at: [[3560, 1400], [4100, 900], [3300, 1400]], R: 110, field: [26, 16],
    props: [['kgarden', -2.6, 1.8, 0], ['raisedbed', -2.6, 4.2, 0], ['greenhouse', -3.2, 6.6, 10], ['beehive', 11.4, 0.8, 5], ['beehive', 12.4, 0.8, 5], ['silo', 12.4, 3.4, 14], ['hayBale', 11.2, 6.0, 8], ['hayBale', 12.4, 6.0, 8], ['haywagon', 12.0, 8.2, 12], ['scarecrow', 5.0, 9.8, 3]] },
  { k: 'pilot', tier: 1, name: 'Hangar Bunk', look: 'bunk', what: "pilot's bunk at the airstrip", worth: 8000, plan: 'trailer', slots: 1, at: [[3158, 1362]], R: 26,
    props: [['windsock', 6.6, 0.6, 3], ['drum', -1.0, 2.2, 6], ['tires', -1.0, 0.8, 8], ['crates', 6.4, 2.4, 10]] },
  { k: 'pilot', tier: 2, name: "Pilot's House", look: 'pilot2', what: 'house with a helipad', worth: 30000, plan: 'house', slots: 2, at: [[3936, 1256]], R: 30, pad: 1,
    props: [['windsock', 9.6, 0.6, 3], ['drum', -1.0, 2.2, 6], ['crates', -1.2, 3.8, 10]] },
  { k: 'pilot', tier: 3, name: 'Airfield House', look: 'pilot3', what: 'airfield home with a pad and a stand', worth: 90000, plan: 'mansion', slots: 3, at: [[5780, 824]], R: 40, ground: 'desert', pad: 1, stand: 1,
    props: [['windsock', 11.6, 0.6, 3], ['drum', -1.0, 2.2, 6], ['crates', -1.2, 3.8, 10], ['tires', -1.0, 5.2, 8]] },
  { k: 'driver', tier: 1, name: "Driver's Garage Flat", look: 'flat', what: 'flat over a garage', worth: 8000, plan: 'trailer', slots: 2, at: [[1930, 1630], [1900, 1600]], R: 60, garage: 3, road: 16,
    props: [['tires', -1.0, 2.6, 8], ['drum', -1.0, 1.0, 6]] },
  { k: 'driver', tier: 2, name: "Driver's House", look: 'house2', what: 'house with a big garage', worth: 30000, plan: 'house', slots: 4, at: [[4420, 1350], [4600, 1580]], R: 70, garage: 5, road: 16,
    props: [['tires', -1.0, 2.6, 8], ['drum', -1.0, 1.0, 6], ['pallet', -1.4, 4.2, 10]] },
  { k: 'driver', tier: 3, name: 'Roadside Villa', look: 'house3', what: 'home with a showroom garage', worth: 90000, plan: 'mansion', slots: 6, at: [[5940, 1100], [3640, 1420]], R: 80, garage: 7, road: 16,
    props: [['lamp', -1.2, 6.6, 0], ['lamp', 11.2, 6.6, 0], ['bench_m', 2.4, 7.2, 0]] },
  { k: 'racer', tier: 1, name: "Racer's Garage Flat", look: 'flat', what: 'flat over a garage', worth: 8000, plan: 'trailer', slots: 2, at: [[905, 2612], [880, 2530]], R: 60, garage: 3, road: 20,
    props: [['tires', -1.0, 2.6, 8], ['tires', -1.0, 1.2, 8], ['cone', 6.4, 5.4, 0], ['cone', 7.6, 5.4, 0]] },
  { k: 'racer', tier: 2, name: "Racer's House", look: 'house2', what: 'house with a big garage', worth: 30000, plan: 'house', slots: 4, at: [[5250, 1700], [5180, 1640], [5330, 1640]], R: 90, ground: 'desert', garage: 5,
    props: [['tires', -1.0, 2.6, 8], ['tires', -1.0, 1.2, 8], ['cone', 9.4, 6.4, 0], ['drum', -1.0, 4.2, 6]] },
  { k: 'racer', tier: 3, name: 'Hillside Showroom', look: 'house3', what: 'hillside home with a showroom garage', worth: 90000, plan: 'mansion', slots: 6, at: [[1611, 2603], [1500, 2300], [1800, 2700]], R: 110, flat: 6, garage: 7, road: 40,
    props: [['lamp', -1.2, 6.6, 0], ['lamp', 11.2, 6.6, 0], ['flagpole', 12.4, 1.0, 3]] },
  { k: 'treasure', tier: 1, name: "Prospector's Tent", look: 'tent', what: "prospector's camp", worth: 8000, plan: 'trailer', slots: 1, at: [[1200, 545], [1010, 650]], R: 60,
    props: [['campfire', 1.5, 6.0, 0, { rest: 1 }], ['log', 3.6, 6.4, 8, { len: 80, a: 0.3, seat: 1 }], ['crates', 5.4, 1.4, 10], ['lantern', 3.4, 4.2, 4], ['barrel', -1.0, 1.2, 6], ['wheelbarrow', 5.6, 3.6, 6]] },
  { k: 'treasure', tier: 2, name: 'Dig-site Shack', look: 'digshack', what: 'shack at the old mission dig', worth: 30000, plan: 'house', slots: 2, at: [[4712, 830], [4700, 780]], R: 60, ground: 'desert',
    props: [['crates', 7.4, 1.4, 10], ['crates', 7.4, 3.0, 10], ['barrel', -1.0, 1.2, 6], ['wheelbarrow', -1.2, 3.4, 6], ['lantern', 4.4, 5.2, 4], ['rubble', 8.6, 5.4, 0], ['planks', -2.0, 5.6, 0]] },
  { k: 'treasure', tier: 3, name: 'Old Mine Office', look: 'office', what: 'the old mine office', worth: 90000, plan: 'mansion', slots: 3, at: [[4900, 1520], [4830, 1600]], R: 70, ground: 'desert',
    props: [['minecart', 9.6, 2.4, 10], ['crates', 9.4, 4.2, 10], ['barrel', -1.0, 1.2, 6], ['barrel', -1.0, 2.4, 6], ['lantern', 3.2, 6.4, 4], ['lantern', 5.8, 6.4, 4], ['lumber', -1.8, 4.6, 10], ['pipes', 10.2, 6.6, 10]] },
];

// ---- the ground --------------------------------------------------------------------------------------------------------
// what grew there, cleared where it stands (the arenas' way: its place in the list kept as 'painted', its solid gone
// from its tile's list - never the tile's entry itself) -> how many
// (only: the kinds to clear; plain: only what stands on open ground nothing has claimed - never a street's tree, a
// park's, a designed place's; bare: the desert's bare ground is open ground too - a desert home's trees stood on it)
function clearProps(m, grid, x0, y0, x1, y1, only = NATURAL, plain = false, bare = false) {
  let n = 0;
  for (const i of propsIn(grid, x0, y0, x1, y1)) {
    const p = m.props[i];
    if (!p || p.t === 'painted' || !only.has(p.t) || p.x < x0 || p.x >= x1 || p.y < y0 || p.y >= y1) continue;
    if (plain) { const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE); if (!m.inside(tx, ty)) continue; const j = m.idx(tx, ty), t = m.tiles[j]; if ((m.reserve[j] & ~LUSH) || !(t === T.GRASS || t === T.SAND || (bare && t === T.DIRT))) continue; }
    const e = m.propSolid.get(i);
    if (e) {
      const own = m.solidProps.get(m.idx(Math.floor(e.x / TILE), Math.floor(e.y / TILE))), at = own ? own.indexOf(e) : -1;
      if (at >= 0) own.splice(at, 1);
      m.propSolid.delete(i);
    }
    m.props[i] = { t: 'painted', x: p.x, y: p.y };
    n++;
  }
  return n;
}
// the props by where they stand: cells of CELL tiles -> their numbers
const CELL = 8;
function propGrid(m) {
  const G = new Map(), gw = Math.ceil(m.w / CELL);
  for (let i = 0; i < m.props.length; i++) { const p = m.props[i]; if (!p) continue; const k = Math.floor(p.y / TILE / CELL) * gw + Math.floor(p.x / TILE / CELL); const a = G.get(k); if (a) a.push(i); else G.set(k, [i]); }
  return { G, gw };
}
function propsIn(grid, x0, y0, x1, y1) {
  const out = [];
  for (let cy = Math.floor(y0 / TILE / CELL); cy <= Math.floor(y1 / TILE / CELL); cy++) for (let cx = Math.floor(x0 / TILE / CELL); cx <= Math.floor(x1 / TILE / CELL); cx++) { const a = grid.G.get(cy * grid.gw + cx); if (a) for (const i of a) out.push(i); }
  return out;
}

// is tile (tx, ty) plain open ground a home may take? g: 0 grass; 1 a beach's sand too; 2 the desert - its sand and
// its bare packed ground (never a track's: rectOpen keeps a desert lot clear of every claimed tile)
function openAt(m, tx, ty, g) {
  if (!m.inside(tx, ty)) return false;
  const i = m.idx(tx, ty), t = m.tiles[i];
  if (!m.land[i] || !(t === T.GRASS || (g && t === T.SAND) || (g === 2 && t === T.DIRT)) || m.bld[i] >= 0 || m.deck[i] || (m.reserve[i] & ~LUSH)) return false;
  const s = m.solidProps.get(i);
  if (s) for (const e of s) if (e.pi < 0 || !NATURAL.has(m.props[e.pi].t)) return false;   // (a thing made by hand, or anything man-made, stands on it)
  return true;
}
function rectOpen(m, grid, x0, y0, w, h, g, flat) {
  let lo = 255, hi = 0;
  // (the desert: nothing claimed - a track's line, a country site's ground - and no road within three tiles of the lot)
  if (g === 2) for (let y = y0 - 3; y < y0 + h + 3; y++) for (let x = x0 - 3; x < x0 + w + 3; x++) { if (!m.inside(x, y)) return false; const i = m.idx(x, y); if ((m.reserve[i] & ~LUSH) || m.tiles[i] === T.ROAD || m.bld[i] >= 0) return false; }
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (!openAt(m, x, y, g)) return false;
    if (m.relief) { const r = m.relief[m.idx(x, y)]; if (r < lo) lo = r; if (r > hi) hi = r; if (hi - lo > flat) return false; }
  }
  // nothing man-made in it, solid or not (a bench, a sign, a fence's line)
  for (const i of propsIn(grid, x0 * TILE, y0 * TILE, (x0 + w) * TILE, (y0 + h) * TILE)) { const p = m.props[i]; if (p && !NATURAL.has(p.t) && p.x >= x0 * TILE && p.x < (x0 + w) * TILE && p.y >= y0 * TILE && p.y < (y0 + h) * TILE) return false; }
  return true;
}

// ---- the way out ---------------------------------------------------------------------------------------------------------
// can a drive cross tile (tx, ty)? open ground of any kind, nothing built or made standing on it
function driveAt(m, tx, ty) {
  if (!m.inside(tx, ty)) return false;
  const i = m.idx(tx, ty), t = m.tiles[i];
  if (!WALKED.has(t) || !m.land[i] || m.bld[i] >= 0 || m.deck[i]) return false;
  const s = m.solidProps.get(i);
  if (s) for (const e of s) if (e.pi < 0 || !NATURAL.has(m.props[e.pi].t)) return false;
  return true;
}
// is the dirt at (tx, ty) a track's or a road's - more than a camp's patch of it? (a flood over dirt, to `need` tiles)
function longDirt(m, tx, ty, need = 120) {
  const seen = new Set([m.idx(tx, ty)]), q = [[tx, ty]];
  while (q.length && seen.size < need) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (!m.inside(X, Y)) continue; const j = m.idx(X, Y); if (seen.has(j) || m.tiles[j] !== T.DIRT) continue; seen.add(j); q.push([X, Y]); }
  }
  return seen.size >= need;
}
// The shortest way from tile (sx, sy) to a road, a pavement, a lot or a track, no further than `far` tiles and never
// through `shut` (the home's own lot: a Set of tile numbers): its tiles, the end first - or null. wide: a drive (every
// tile of it with open ground either side), else a footpath. to: a tile to reach instead ([tx, ty])
function wayOut(m, sx, sy, far, shut, wide, to = null) {
  const R = far, W = 2 * R + 1, prev = new Int32Array(W * W).fill(-2), li = (x, y) => (y - sy + R) * W + (x - sx + R);
  const ok = (x, y) => { if (Math.abs(x - sx) > R || Math.abs(y - sy) > R || !driveAt(m, x, y)) return false; if (shut && shut.has(m.idx(x, y))) return false; return true; };
  const roomy = (x, y) => { if (!wide) return true; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && !driveAt(m, x + dx, y + dy)) return false; return true; };
  const isEnd = (x, y) => { if (to) return x === to[0] && y === to[1]; const t = m.tiles[m.idx(x, y)]; return WAY_END.has(t) || (t === T.DIRT && longDirt(m, x, y)); };
  if (!driveAt(m, sx, sy)) return null;
  prev[li(sx, sy)] = -1;
  let q = [[sx, sy]], end = null;
  for (let d = 0; q.length && !end && d <= far; d++) {
    const nq = [];
    for (const [x, y] of q) {
      if (isEnd(x, y)) { end = [x, y]; break; }
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (!ok(X, Y) || prev[li(X, Y)] !== -2) continue;
        // (the end itself needs no room: a road's edge, a track's)
        const t = m.tiles[m.idx(X, Y)];
        if (!(WAY_END.has(t) || t === T.DIRT || (to && X === to[0] && Y === to[1])) && !roomy(X, Y)) continue;
        prev[li(X, Y)] = li(x, y);
        nq.push([X, Y]);
      }
    }
    q = nq;
  }
  if (!end) return null;
  const out = [];
  for (let k = li(end[0], end[1]); k >= 0; k = prev[k]) out.push([sx - R + (k % W), sy - R + Math.floor(k / W)]);
  return out;
}
// lay a way: grass to dirt along it (and a tile either side for a drive), what grew on it cleared; sand, paving and a
// road stay as they are
function layWay(m, grid, way, wide) {
  let n = 0;
  for (const [x, y] of way) for (let dy = wide ? -1 : 0; dy <= (wide ? 1 : 0); dy++) for (let dx = wide ? -1 : 0; dx <= (wide ? 1 : 0); dx++) {
    const X = x + dx, Y = y + dy;
    if (!m.inside(X, Y)) continue;
    const i = m.idx(X, Y);
    if (m.tiles[i] !== T.GRASS || !m.land[i] || m.bld[i] >= 0) continue;
    m.tiles[i] = T.DIRT; m.reserve[i] = (m.reserve[i] | KEEP) & ~LUSH; n++;
  }
  for (const [x, y] of way) clearProps(m, grid, (x - (wide ? 1.6 : 0.6)) * TILE, (y - (wide ? 1.6 : 0.6)) * TILE, (x + (wide ? 2.6 : 1.6)) * TILE, (y + (wide ? 2.6 : 1.6)) * TILE);
  return n;
}

// ---- the pier ------------------------------------------------------------------------------------------------------------
const DIRS4 = [[0, 1], [1, 0], [-1, 0], [0, -1]];
const ANGLE = (dx, dy) => (dx > 0 ? 0 : dx < 0 ? Math.PI : dy > 0 ? Math.PI / 2 : -Math.PI / 2);
// A place for a pier within R tiles of (cx, cy): a tile of open shore with dry land behind it and `run` tiles of open
// water ahead, three either side, no planks near - the nearest: { tx, ty, dx, dy } or null (shared/map.js findLaunch's
// rule, for one home)
function findLaunch(m, cx, cy, R, run, shut) {
  let best = null, bd = Infinity;
  for (let ty = cy - R; ty <= cy + R; ty++) for (let tx = cx - R; tx <= cx + R; tx++) {
    if (!m.inside(tx, ty)) continue;
    const i = m.idx(tx, ty), t = m.tiles[i];
    if (!(t === T.GRASS || t === T.SAND || t === T.DIRT) || !m.land[i] || m.bld[i] >= 0 || m.deck[i] || (m.reserve[i] & ~LUSH) || (shut && shut.has(i))) continue;
    const d0 = (tx - cx) * (tx - cx) + (ty - cy) * (ty - cy);
    if (d0 > R * R || d0 >= bd) continue;
    for (const [dx, dy] of DIRS4) {
      const px = -dy, py = dx;
      if (!m.inside(tx - dx, ty - dy) || !m.land[m.idx(tx - dx, ty - dy)] || WET(m.tiles[m.idx(tx - dx, ty - dy)])) continue;
      let ok = true;
      for (let k = 1; k <= run && ok; k++) for (let o = -3; o <= 3; o++) {
        const X = tx + dx * k + px * o, Y = ty + dy * k + py * o;
        if (!m.inside(X, Y)) { ok = false; break; }
        const j = m.idx(X, Y);
        if (!WET(m.tiles[j]) || m.land[j] || (m.reserve[j] & 2) || m.deck[j]) { ok = false; break; }
      }
      for (let k = -2; k <= run + 2 && ok; k++) for (let o = -6; o <= 6; o++) { const X = tx + dx * k + px * o, Y = ty + dy * k + py * o; if (m.inside(X, Y) && (m.tiles[m.idx(X, Y)] === T.DOCK || m.tiles[m.idx(X, Y)] === T.BRIDGE)) { ok = false; break; } }
      if (!ok) continue;
      best = { tx, ty, dx, dy }; bd = d0;
      break;
    }
  }
  return best;
}
// the pier laid, two planks wide, `len` out; with `house` a roofed slip beside it (m.boathouses: the art's); the
// home's berth and where you step off (home.dock, as a waterfront home's - shared/map.js buildBoatDocks)
function layPier(m, H3, home, L, len, house) {
  const { tx, ty, dx, dy } = L, px = -dy, py = dx, side = hh(tx, ty, 9401) < 0.5 ? 1 : -1;
  for (let k = 0; k <= len; k++) for (const o of [0, -side]) {
    const X = tx + dx * k + px * o, Y = ty + dy * k + py * o;
    if (!m.inside(X, Y)) continue;
    const j = m.idx(X, Y);
    if (k === 0 ? o === 0 : WET(m.tiles[j])) { m.tiles[j] = T.DOCK; m.reserve[j] |= KEEP; }
  }
  if (house) {
    const a = { x: tx + dx * 1 + px * side, y: ty + dy * 1 + py * side }, b = { x: tx + dx * 4 + px * 2 * side, y: ty + dy * 4 + py * 2 * side };
    (m.boathouses ||= []).push({ home: home.id, tx: Math.min(a.x, b.x), ty: Math.min(a.y, b.y), tw: Math.abs(b.x - a.x) + 1, th: Math.abs(b.y - a.y) + 1, dx, dy });
  }
  home.dock = { x: (tx + 0.5 + dx * 2.5 + px * 1.5 * side) * TILE, y: (ty + 0.5 + dy * 2.5 + py * 1.5 * side) * TILE, a: ANGLE(dx, dy), walk: { x: (tx + 0.5 - dx * 0.2) * TILE, y: (ty + 0.5 - dy * 0.2) * TILE } };
  home.waterfront = true;
  H3.addProp(m, 'lamp', (tx + 0.5 + dx * len - px * side) * TILE, (ty + 0.5 + dy * len - py * side) * TILE);
}

// ---- one home ------------------------------------------------------------------------------------------------------------
// The lot of spec S with its house's north-west corner on (x, y): the house, a step in front, a yard round it and, east
// of it, the garage or the place to park. -> { x0, y0, w, h (the lot), gx (the garage's or the parking's west tile) }
function lotOf(S, x, y) {
  const L = LOOKS[S.look], gw = S.garage || 3;
  return { x0: x - 3, y0: y - 2, w: L.w + 3 + 2 + gw + 2, h: L.h + 2 + 5, gx: x + L.w + 2 };
}
// where S goes round (ax, ay): the nearest spot that fits -> { x, y, lot, way, launch, field, far } or null
function findSpot(m, grid, S, ax, ay, taken, why = null, room = null) {
  // (room: the skeleton's kept room, a byte a tile - a farm's lot and its field keep off it, as every field does)
  const offRoom = (x0, y0, w, h) => { if (!room) return true; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (room[m.idx(x, y)]) return false; return true; };
  const L = LOOKS[S.look], sand = S.ground === 'desert' ? 2 : S.ground === 'sand' ? 1 : 0, R = S.R, flat = S.flat ?? 2, cand = [];
  for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) if (dx * dx + dy * dy <= R * R) cand.push([dx * dx + dy * dy, dy, dx]);
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  for (const [, dy, dx] of cand) {
    const x = ax + dx, y = ay + dy, lot = lotOf(S, x, y);
    if (taken.some((t) => Math.abs(t.x - x) < 60 && Math.abs(t.y - y) < 60)) continue;
    if (!rectOpen(m, grid, lot.x0, lot.y0, lot.w, lot.h, sand, flat) || (S.field && !offRoom(lot.x0, lot.y0, lot.w, lot.h))) { if (why) why.lot = (why.lot || 0) + 1; continue; }
    const shut = new Set();
    for (let Y = lot.y0; Y < lot.y0 + lot.h; Y++) for (let X = lot.x0; X < lot.x0 + lot.w; X++) shut.add(m.idx(X, Y));
    // the way out: from the lot's south edge below the parking, out to a road or a track
    const gw = S.garage || 3, sx = lot.gx + (gw >> 1), sy = lot.y0 + lot.h;
    let way = null;
    if (!S.island) { way = wayOut(m, sx, sy, S.far || 70, shut, true); if (!way || (S.road && way.length > S.road)) { if (why) why.way = (why.way || 0) + 1; continue; } }
    let launch = null;
    if (S.dock) { launch = findLaunch(m, x + (L.w >> 1), y + L.h, 16, S.dock.len + 3, shut); if (!launch) { if (why) why.dock = (why.dock || 0) + 1; continue; } }
    let field = null;
    if (S.field) {
      const [fw, fh] = S.field;
      for (const [fx, fy] of [[lot.x0, lot.y0 + lot.h + 4], [lot.x0 - fw - 3, lot.y0], [lot.x0 + lot.w + 3, lot.y0], [lot.x0, lot.y0 - fh - 3]]) {
        if (!rectOpen(m, grid, fx - 1, fy - 1, fw + 2, fh + 2, 0, flat + 2) || !offRoom(fx, fy, fw, fh)) continue;
        // (the way out must not run through it)
        if (way && way.some(([wx, wy]) => wx >= fx - 2 && wx < fx + fw + 2 && wy >= fy - 2 && wy < fy + fh + 2)) continue;
        field = { x: fx, y: fy, w: fw, h: fh }; break;
      }
      if (!field) { if (why) why.field = (why.field || 0) + 1; continue; }
    }
    return { x, y, lot, way, launch, field, shut };
  }
  return null;
}

function lay(m, H3, grid, S, site) {
  const L = LOOKS[S.look], { x, y, lot } = site, w = L.w, h = L.h;
  const d = m.dist[m.idx(x + (w >> 1), y + (h >> 1))];
  clearProps(m, grid, lot.x0 * TILE, lot.y0 * TILE, (lot.x0 + lot.w) * TILE, (lot.y0 + lot.h) * TILE);
  // (and in front of it, as you see it: no tree standing over the house from the south of its lot - a clearing)
  // (from the lot's north edge: a tree beside the lot hangs its crown over the yard too - the audit's fish table)
  for (const [kinds, far] of TALL) clearProps(m, grid, (lot.x0 - 3) * TILE, lot.y0 * TILE, (lot.x0 + lot.w + 3) * TILE, (lot.y0 + lot.h + far) * TILE, kinds, true, S.ground === 'desert');
  for (let Y = lot.y0; Y < lot.y0 + lot.h; Y++) for (let X = lot.x0; X < lot.x0 + lot.w; X++) { const i = m.idx(X, Y); m.reserve[i] = (m.reserve[i] | KEEP) & ~LUSH; }
  const dirt = (X, Y) => { const i = m.idx(X, Y); if (m.tiles[i] === T.GRASS) m.tiles[i] = T.DIRT; };
  // the house (as a shack of the fishing village is built: shared/world3-west.js addBld)
  const bid = m.buildings.length, id = m.homes.length, dtx = x + (w >> 1);
  m.roofs.push({ tx: x, ty: y, tw: w, th: h, kind: L.roof, seed: (Math.imul(x, 7919) ^ Math.imul(y, 104729)) >>> 0, d, b: bid });
  const b = { id: bid, prefab: -1, roof: m.roofs.length - 1, tx: x, ty: y, tw: w, th: h, kind: L.bkind, name: S.name, business: null, signs: [], art: { noShop: true, spec: { floors: 1, ...L.spec } }, home: id, door: { tx: dtx, ty: y + h } };
  m.buildings.push(b);
  for (let Y = y; Y < y + h; Y++) for (let X = x; X < x + w; X++) { const i = m.idx(X, Y); m.tiles[i] = T.BUILDING; m.bld[i] = bid; }
  const door = { x: (dtx + 0.5) * TILE, y: (y + h + 0.8) * TILE };
  // the step and the yard in front: packed dirt from the door across to the parking and down to the lot's edge
  const gw = S.garage || 3, gx = lot.gx, yEnd = lot.y0 + lot.h - 1;
  for (let Y = y + h; Y <= y + h + 1; Y++) for (let X = dtx - 1; X <= gx + gw - 1; X++) dirt(X, Y);
  for (let Y = y + h; Y <= yEnd; Y++) for (let X = gx; X < gx + gw; X++) dirt(X, Y);
  const home = { id, kind: L.big ? 'house' : 'shack', what: S.what, plan: S.plan, name: S.name, price: S.worth, slots: S.slots, x: door.x, y: door.y, garage: null, b: bid, title: S.k, tier: S.tier };
  if (S.garage) {
    // a garage beside the house, its door south (shared/map.js addGarage)
    const gy = y + h - 3;
    for (let Y = gy; Y < gy + 3; Y++) for (let X = gx; X < gx + gw; X++) m.tiles[m.idx(X, Y)] = T.BUILDING;
    (m.garages ||= []).push({ tx: gx, ty: gy, tw: gw, th: 3, south: true, home: id });
    home.garage = { x: (gx + gw / 2) * TILE, y: (gy + 4.2) * TILE, a: Math.PI / 2 };
    home.garageDoor = { x: (gx + gw / 2) * TILE, y: (gy + 3) * TILE, w: gw * TILE };
  } else home.garage = { x: (gx + gw / 2) * TILE, y: (y + h + 1.6) * TILE, a: Math.PI / 2 };
  m.homes.push(home);
  m.pois.push({ id: m.pois.length, kind: 'home', home: id, label: home.name, x: door.x, y: door.y, r: 40, b: bid });
  const rec = { id, k: S.k, tier: S.tier, x: Math.round(door.x), y: Math.round(door.y) };
  // the way out, the pier and the path down to it
  if (site.way) rec.way = layWay(m, grid, site.way, true);
  if (site.launch) {
    layPier(m, H3, home, site.launch, S.dock.len, !!S.dock.house);
    const foot = wayOut(m, dtx, y + h + 2, 40, null, false, [site.launch.tx - site.launch.dx, site.launch.ty - site.launch.dy]);
    if (foot) layWay(m, grid, foot, false);
  }
  if (site.field) {
    const f = site.field;
    clearProps(m, grid, (f.x - 1) * TILE, (f.y - 1) * TILE, (f.x + f.w + 1) * TILE, (f.y + f.h + 1) * TILE);
    for (let Y = f.y; Y < f.y + f.h; Y++) for (let X = f.x; X < f.x + f.w; X++) { const i = m.idx(X, Y); m.tiles[i] = T.FIELD; m.reserve[i] = (m.reserve[i] | KEEP) & ~LUSH; }
    (m.fields ||= []).push({ x: f.x * TILE, y: f.y * TILE, w: f.w * TILE, h: f.h * TILE, home: id });
    rec.field = m.fields.length - 1;
  }
  // a helipad west of the door's yard, a plane's stand beyond it: packed ground, runway lights at the corners
  const yard = (X0, Y0, n, t) => { for (let Y = Y0; Y < Y0 + n; Y++) for (let X = X0; X < X0 + n; X++) { const i = m.idx(X, Y); if (m.tiles[i] === T.GRASS || m.tiles[i] === T.DIRT || m.tiles[i] === T.SAND) m.tiles[i] = t; } };
  if (S.pad) {
    const X0 = x - 2, Y0 = y + h + 1;
    yard(X0, Y0, 4, T.PLAZA);
    for (const [cx, cy] of [[0, 0], [4, 0], [0, 4], [4, 4]]) H3.addProp(m, 'rwlight', (X0 + cx) * TILE, (Y0 + cy) * TILE, 0);
    rec.pad = { x: Math.round((X0 + 2) * TILE), y: Math.round((Y0 + 2) * TILE) };
  }
  if (S.stand) {
    const X0 = x + 4, Y0 = y + h + 2;
    yard(X0, Y0, 3, T.DIRT);
    // (its nose south, away from the house two tiles behind it - a plane only turns as it rolls; two lights behind its tail)
    for (const cx of [0, 3]) H3.addProp(m, 'rwlight', (X0 + cx) * TILE, Y0 * TILE, 0);
    rec.stand = { x: Math.round((X0 + 1.5) * TILE), y: Math.round((Y0 + 1.5) * TILE), a: Math.PI / 2 };
  }
  // what stands about it: only on the lot's own open ground
  for (const [t, dx, dy, r, ex] of S.props || []) {
    const X = Math.floor(x + dx), Y = Math.floor(y + dy);
    if (X < lot.x0 || Y < lot.y0 || X >= lot.x0 + lot.w || Y >= lot.y0 + lot.h) continue;
    const tt = m.tiles[m.idx(X, Y)];
    if (tt !== T.GRASS && tt !== T.DIRT && tt !== T.SAND) continue;
    H3.addProp(m, t, Math.round((x + dx) * TILE), Math.round((y + dy) * TILE), r || 0, ex || null);
  }
  (m.titleHomes ||= []).push(rec);
  return rec;
}

// The title homes laid on the map. -> { built, missed: [the names with nowhere to go], list: [{ id, k, tier, tx, ty
// (the house's corner), d (its district), way (tiles of drive laid) }] }
// (why: a tool's - how many spots each home turned down, by what was missing)
export function titleHomes3(m, H3, why = null) {
  const out = { built: 0, missed: [], list: [] };
  if (!H3 || !H3.addProp || m.titleHomes || !m.homes || !m.solidProps) return out;
  m.titleHomes = [];
  const grid = propGrid(m), taken = [], room = skeletonRoom(m.w, m.h);
  // (well away from quick play's arenas: nothing of the world stands near one - shared/world3-arenas.js)
  for (const s of m.matchSites || []) taken.push({ x: Math.round((s.x0 + s.x1) / 2 / TILE), y: Math.round((s.y0 + s.y1) / 2 / TILE), far: 1 });
  const far = (x, y) => taken.some((t) => t.far && Math.abs(t.x - x) < 260 && Math.abs(t.y - y) < 260);
  for (const S of TITLE_HOMES3) {
    let site = null;
    for (const [ax, ay] of S.at) { if (far(ax, ay)) continue; site = findSpot(m, grid, S, ax, ay, taken, why ? (why[S.name] ||= {}) : null, room); if (site) break; }
    if (!site) { out.missed.push(S.name); continue; }
    const rec = lay(m, H3, grid, S, site);
    taken.push({ x: site.x, y: site.y });
    out.built++;
    out.list.push({ id: rec.id, k: S.k, tier: S.tier, tx: site.x, ty: site.y, d: m.dist[m.idx(site.x, site.y)], way: site.way ? site.way.length : 0 });
  }
  return out;
}
// (tools and tests: where a spec would go round a spot, nothing laid)
export const _tool = { findSpot, propGrid, LOOKS };
