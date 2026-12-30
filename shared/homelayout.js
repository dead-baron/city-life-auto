// The inside of a home (H62; the owner, 2026-10-11: "going inside your own house would be great to get going"): a little
// level of its own, keyed by the home's kind and furnished by its price - not part of the map, so World v3 can move and
// reshape the homes (and the world's hash doesn't change). The server walks you round it (server/systems/homeinside.js),
// the page draws it (client/render/homeview.js); both read these plans.
//
// A plan is rows of tiles (TILE_IN px each, the world's own tile size, so you're your usual size in there):
//   # wall   = window   D the front door   R the garage's roller door (all solid)
//   . wood floor   c carpet   t tiles (kitchen, bathroom)   g the garage's concrete   + a doorway between rooms
//   furniture (solid; a run of the same letter is one piece): B bed  W wardrobe  S safe  F fridge  H shower  A hall
//   table  Y the garage's key board (those you can use) - K kitchen counter  T table  C couch  V TV  L toilet  N basin
//   O armchair  Q bookshelf  P plant
//   1 2 3: a plant in a home of that price tier or better (shared/homelayout.js tierOf), bare floor below it
//   (H71, an apartment block's lobby) M the mailboxes (use) Z the stairs up - U a flat's door and E the lift's doors (in
//   the back wall, solid like it)
import { levelRows, STAIRS, LEVEL_STAIRS } from './homeups.js';
import { TOWER_PLANS } from './towerrooms.js';
export const TILE_IN = 32;
// (H77) the concept's new pieces, lower case in a plan: x a pool table  j an arcade cabinet  i a row of cinema seats  n a
// kitchen island and its stools  s a sectional sofa (its long side)  b a bedside table and its lamp  l a floor lamp  w a
// washing machine  k a workbench  e an exercise bike  h a bathtub - furniture like the rest (solid, a run one piece)
const PLAN_LOWER = 'xjinsblwkhuyof^pm%ez&@$!_4567';   // (4 5 6 7: an arcade's machines - air hockey, pinball, a claw machine, skee-ball: PLANS.arcade)   // (u y o f: a bathhouse's bath, its hot stones, a bench, the towel shelf; ^ p m % e z &: the
// home upgrades' stairs, fireplace, bar, hot tub, exercise bike, shelves, woodpile - shared/homeups.js)
export const BODY_IN = 10;   // half the size of you, for the walls (px)
// (H77, the owner's HO6 concept: thin walls) a wall is a thin line, not its whole tile: WALL_IN px thick, along the middle
// of a wall tile inside the home and along the inner edge of the outside walls - the rest of the tile is the room's
// floor (or the yard, outside). The tiles stay as they are (the decor, the rooms and the lobby read them); only the
// walking (blocked) sees the line.
export const WALL_IN = 10;

const PLANS = {
  // a single-wide trailer / shack: the kitchen and the living room in one, the bedroom with the shower in its corner
  trailer: [
    '###==###=###',
    '#KKF..V#BBW#',
    '#......#BB.#',
    '#TT..1.+...#',
    '#1.....#..S#',
    '#A..OCC#HL.#',
    '###D########',
  ],
  // an apartment: the living room and the kitchen, a bedroom, a bathroom off it
  apartment: [
    '#####==###==##',
    '#KKKF1#WW..lS#',
    '#.....#......#',
    '#TT...+.bBBb.#',
    '#TT...#..BB..#',
    '#.....##+#####',
    '#C...V#ttttLN#',
    '#C..A.#HHtttt#',
    '###D##########',
  ],
  // a house (farmhouses, cottages and beach houses too): the kitchen and the dining table, the living room, a hall to the
  // bedroom, the bathroom and the garage
  house: [
    '#####==####==#######',
    '#KKKF1#HHt#WWS#gggg#',
    '#.....#ttt+...#gggg#',
    '#TT...#LNt#.BB#gggg#',
    '#TT...#####.BB#gggg#',
    '#.....+.......+gggg#',
    '#C...V#..2....#gggg#',
    '#C...A#.......#gggY#',
    '###D###########RRRR#',
  ],
  // a mansion (H77, the owner's HO6 concept): along the back the master bedroom (bedside lamps), the walk-in wardrobe
  // with the safe, the bathroom (the bath, the shower) and the home cinema (the big screen, two rows of red seats); the
  // great room - the kitchen, the island and its stools, the dining table, the sectional facing the TV - and the games
  // room (the pool table, two arcade cabinets); the three-car garage through the games room
  mansion: [
    '#' + '##==##' + '#' + '###' + '#' + '#==#' + '#' + '#####' + '#' + '######' + '#',
    '#' + 'lbBBb.' + '#' + 'WWW' + '#' + 'HH.L' + '#' + '.VVV.' + '#' + 'gggggg' + '#',
    '#' + '..BB..' + '#' + '...' + '#' + '...N' + '#' + '.....' + '#' + 'gggggg' + '#',
    '#' + '......' + '+' + '..S' + '#' + 'hh..' + '#' + 'iiii.' + '#' + 'gggggg' + '#',
    '#' + '3.....' + '#' + 'WW.' + '#' + '...P' + '#' + 'iiii.' + '#' + 'gggggg' + '#',
    '#' + '#####+' + '#' + '###' + '#' + '##+#' + '#' + '####+' + '#' + 'gggggg' + '#',
    '#' + 'KKKKF..2...VV.l' + '#' + 'Qj.j.' + '#' + 'gggggg' + '#',
    '=' + '...............' + '+' + '.....' + '#' + 'gggggg' + '#',
    '=' + '.nnn...TTT.....' + '#' + '.xxx.' + '+' + 'gggggg' + '#',
    '#' + '.nnn...TTT.ssss' + '#' + '.xxx.' + '#' + 'gggggg' + '#',
    '#' + '3....A.....ssss' + '#' + 'P...O' + '#' + 'gggggY' + '#',
    '#' + '##==###D##==###' + '#' + '#####' + '#' + 'RRRRRR' + '#',
  ],
  // (H65) an apartment block's units (server/systems/homes.js unitOf): the studio - one room and the bed in its corner,
  // the shower, the basin and the toilet along its far wall
  studio: [
    '#####==###',
    '#KKF.#BBW#',
    '#....#BB.#',
    '#TT..+...#',
    '#.1..#..S#',
    '#CA..#HLN#',
    '###D######',
  ],
  // the penthouse at the top of the building: the apartment's rooms and, through the bedroom, a second bedroom and a
  // den with the city out of its windows
  penthouse: [
    '#####==#######==####',
    '#KKKF1#WW...S#bBBbP#',
    '#.....#......#.BB..#',
    '#TT...+.bBBb.+.....#',
    '#TT...#..BB..#Q.2.W#',
    '#.....##+#####..3..#',
    '#C...V#ttttLN#O....#',
    '#C..A.#HHtttt#P...3#',
    '###D################',
  ],
};
// which of a run of upright cabinets (j) is a JAYWALKER machine - every third, the rest STARFALL (12-23: server
// arcade.js machines, and the two painters - client/art2/props-home.js arcade, client/render/homeview.js). An arcade's
// row of five has one, the flagship's rows of eight two each; a home's pair has none.
export const JAY_CAB = (i) => i % 3 === 2;
// and the last of a row of five or more is the VR rig - VR DUEL (12-23: server arcade.js machines, vrduel.js; the painters)
export const VR_CAB = (i, n) => n >= 5 && i === n - 1;
export const PLAN_KEYS = Object.keys(PLANS);   // (the homes' plans: the lobbies' and the arcade's come after)
// (2026-10-24, the owner: "The Arcade should be a building that has an interior you walk into") an arcade's floor, every
// arcade's door opening into one of its own (server/systems/arcade.js) - (11-07, the owner: "not just the same arcade
// cabinet over and over... skeeball would have a skeeball machine, air hockey is an air hockey table") laid out as the
// AC1 concept: each game its own machine (arcade.js MACHINE: j the upright video cabinets side by side along the back
// wall, 7 skee-ball lanes, 4 an air hockey table, 5 pinball machines, x a pool table; 6 claw machines just for show),
// the prize counter (G) on the back wall with its shelves of plush, plants, aisles between
PLANS.arcade = [
  '####################',
  '#jjjjjcPGGGGGGPc66c#',
  '#cccccccGGGGGGccccc#',
  '#cccccccccccccccccc#',
  '#cc444cccccccc7777c#',
  '#cc444cccccccc7777c#',
  '#ccccccccxxxcc7777c#',
  '#ccccccccxxxccccccc#',
  '#5555cccccccccccccc#',
  '#5555cccccccccccccc#',
  '#cccccccccccccccccP#',
  '#########D##########',
];
// (2026-10-25, the owner: "a really awesome arcade in the neon district") the flagship's floor - the Neon Strip's Pixel
// Arcade (server/systems/arcade.js hallOf: poi.flagship): the back wall's cabinets and an island of them, two air hockey
// tables, two banks of skee-ball, two pool tables, ten pinball machines, the long prize counter, the claw machines
PLANS.arcadeflag = [
  '##########################',
  '#jjjjjjjjcPGGGGGGGGPc6666#',
  '#ccccccccccGGGGGGGGcccccc#',
  '#cccccccccccccccccccccccc#',
  '#cc444ccc444ccc7777cc7777#',
  '#cc444ccc444ccc7777cc7777#',
  '#cccccccccccccc7777cc7777#',
  '#cccccccccccccccccccccccc#',
  '#jjjjjjjjccxxxcccxxxcPccc#',
  '#ccccccccccxxxcccxxxccccc#',
  '#cccccccccccccccccccccccc#',
  '#55555cccccccccccccc55555#',
  '#55555cccccccccccccc55555#',
  '#PccccccccccccccccccccccP#',
  '############D#############',
];
// (the owner, 10-16: "Bathhouses and locker rooms with usable showers") a bathhouse (server/systems/bathhouse.js): in by
// the front door to the lobby - the front desk (I: pay for the day there), the towels on the shelf behind it (f),
// plants; the curtains (X) to the men's locker room (west) and the women's (east) open to you once you've paid - each
// with its lockers (J: change, stash things), a bench (o), the showers along the back (H), the basins (N); through the
// doorway at the back of each, the bath hall: the big bath (u), the steam's hot stones in the corner (y), benches
PLANS.bath = [
  '#########################',
  '#yyttttttttttttttttttttP#',
  '#yyttuuuuuuuuuuuuuuttttt#',
  '#ttttuuuuuuuuuuuuuutttoo#',
  '#oottttttttttttttttttttt#',
  '####+###############+####',
  '#HtHtHtH#..fff..#HtHtHtH#',
  '#ttttttt#.......#ttttttt#',
  '#J......#.IIIII.#......J#',
  '#J..o...#.......#...o..J#',
  '#J..o...#.......#...o..J#',
  '#J......X.......X......J#',
  '#.....NN#P.....P#NN.....#',
  '############D############',
];
// (nat5, the owner 10-31: "a few more bath houses") the other bathhouses' floors, each its own character over the same
// lobby and locker rooms (bathhouse.js geoOf reads them alike: the bathers walk the hall's front row - the one above the
// locker rooms' doorways - to whatever they soak in, each piece of it standing on that row). The new pieces: @ a rock
// pool (an onsen's hot spring, outdoors), $ a cold plunge, ! a sauna (its timber benches, the stove), _ a heated floor
// to lie on (a jjimjilbang's mats; a spa's loungers); : a floor open to the sky (the onsen's flagstones). Drawn by
// client/art2/props-bath.js (BATH_STYLE: the walls, the tiles, the pieces each house draws its own way)
const BATH_LOW = [
  '#HtHtHtH#..fff..#HtHtHtH#',
  '#ttttttt#.......#ttttttt#',
  '#J......#.IIIII.#......J#',
  '#J..o...#.......#...o..J#',
  '#J..o...#.......#...o..J#',
  '#J......X.......X......J#',
  '#.....NN#P.....P#NN.....#',
  '############D############',
];
// the onsen (Granite Hot Springs, L7): the timber bath hall to the west - the hinoki bath, the hot stones, a bench - and
// through the glass the rotenburo open to the sky, two rock pools stepping down among the maples and the lanterns
PLANS.bathonsen = [
  '#########################',
  '#yyttttooot#:::P:::::::P#',
  '#yytttttttt=::@@@@@:::::#',
  '#ttttttttPt=::@@@@@:::::#',
  '#tttuuuuuut=:::::@@@@@@:#',
  '#tttuuuuuut#:P:::@@@@@@:#',
  '#ttttttttttt::::::::::::#',
  '####+###############+####',
  ...BATH_LOW,
];
// the jjimjilbang (the Neon Strip's Moonlight Spa 24, L5/L8): the sauna's timber room, the hot bath (42) and the warm
// (39), the cold plunge (18), the heated floor's mats under the lamps; the sit-down wash stations along the back wall
PLANS.bathkr = [
  '#########################',
  '#ffPttHtHtHtHtHttPttt___#',
  '#tttttttttttttttttttt___#',
  '#!!!!!ttttttttttttttt___#',
  '#!!!!!tuuuuutuuuut$$t___#',
  '#!!!!!tuuuuutuuuut$$t___#',
  '#ttttttttttttttttttttttt#',
  '####+###############+####',
  ...BATH_LOW,
];
// the wellness spa (Bayside's Seaglass Spa, L8): the blue-tiled pool, the steam room's stones, the cedar sauna, the cold
// plunge, the loungers in the garden corner among the palms
PLANS.bathspa = [
  '#########################',
  '#yyyttPtttttttttttPt___P#',
  '#yyytttuuuuuuuuuuttttttt#',
  '#!!!!ttuuuuuuuuuutt$$t__#',
  '#!!!!ttuuuuuuuuuutt$$t__#',
  '#ttttttttttttttttttttttt#',
  '####+###############+####',
  ...BATH_LOW,
];
// the seaside bathhouse (Sunset Beach, L4/L6): the big bath under its mural of the sea, the shower bar down the middle
// of the hall (L4's), the sea-water cold plunge
PLANS.bathsea = [
  '#########################',
  '#Ptuuuuuuuuuuuuuuuuuuu$$#',
  '#ttuuuuuuuuuuuuuuuuuuu$$#',
  '#ttuuuuuuuuuuuuuuuuuuu$$#',
  '#ttttttHtHtHtHtHtttttttt#',
  '#oottttttttttttttttttttP#',
  '####+###############+####',
  ...BATH_LOW,
];
// (H71) an apartment block's lobby (HO5), lobby4 .. lobby8 by its number of flats: in by the front door, the tiled hall -
// the mailboxes on the back wall, the lift beside them, the stairs up in the corner, a plant by the door - and the
// landing's carpet runner along the back wall with the flats' doors, unit 1 first (U, numbered in order), each one's
// spot to stand in front of it
// the tower job's four floors (shared/towerrooms.js; server/systems/tower.js)
Object.assign(PLANS, TOWER_PLANS);
export const lobbyKey = (n) => `lobby${Math.max(4, Math.min(8, n | 0))}`;
for (let n = 4; n <= 8; n++) {
  PLANS[lobbyKey(n)] = [
    '###EE#=##' + '#U'.repeat(n) + '##',
    '#MM' + 't'.repeat(6) + 'c'.repeat(2 * n) + 'c#',
    '#' + 't'.repeat(8) + 'c'.repeat(2 * n) + 'c#',
    '#ZZ' + 't'.repeat(6) + 'c'.repeat(2 * n) + 'P#',
    '#ZZ' + 't'.repeat(5) + '1' + 'c'.repeat(2 * n) + 'c#',
    '####D####' + '##'.repeat(n) + '##',
  ];
}

export const WADE = 'u@$', WADE_SLOW = 0.55;   // (a bathhouse's water - the bath, the hot spring's pools, the cold plunge: walked into and waded round, slower - stepInside)
const SOLID = new Set(['#', '=', 'D', 'R', 'U', 'E', ...'BWSFHAYKTCVLNOQPMZGIJ', ...[...PLAN_LOWER].filter((c) => !WADE.includes(c))]);   // (X - a bathhouse's curtain - isn't: blocked lets the paid through)
const WALLISH = new Set(['#', '=', 'D', 'R', 'U', 'E']);
const FLOORS = new Set(['.', 'c', 't', 'g', '+']);
export const USES = { B: 'bed', W: 'wardrobe', S: 'safe', F: 'fridge', H: 'shower', A: 'hall', Y: 'garage', M: 'mail', G: 'prizes', I: 'desk', J: 'locker', u: 'bath', y: 'steam', '@': 'spring', $: 'plunge', '!': 'sauna', _: 'lounge',
  '^': 'stairs', p: 'fire', '%': 'tub', m: 'bar', 'e': 'bike', k: 'bench', z: 'store', '&': 'store' };   // (G: an arcade's prize counter; I J u y: a bathhouse's; the rest the home upgrades' - server homeups.js)

// The plan for a home: its kind (a trailer, an apartment, a house, a mansion) and how well it's furnished (0 a shack's
// odds and ends .. 3 a mansion's)
export function planOf(home) {
  if (home && home.plan && PLANS[home.plan]) return home.plan;   // (an apartment block's unit: its own - H65)
  const k = home && home.kind;
  return k === 'shack' ? 'trailer' : k === 'apartment' ? 'apartment' : k === 'mansion' ? 'mansion' : 'house';
}
export function tierOf(home) {
  const p = (home && home.price) || 0;
  return p < 10000 ? 0 : p < 20000 ? 1 : p < 50000 ? 2 : 3;
}

const cache = new Map();
// The plan built: { key, tier, cols, rows, w, h, cell(tx, ty) -> char, solid(tx, ty), pieces [{ ch, use, x, y, w, h }]
// (px), door { x, y } (the front door's tile, px centre), spawn { x, y } (just inside it), garage bays [{ x, y }] }
// (the home upgrades - shared/homeups.js specOf: key may be a spec, plan~level~code - the ground floor with the stairs in
// it, or a level up or down the stairs: L.key is then 'upper' or 'cellar', L.home the home's plan, L.lv the level)
export function layout(key, tier = 0) {
  const ck = key + ':' + tier;
  if (cache.has(ck)) return cache.get(ck);
  const sp = String(key).split('~'), home = PLANS[sp[0]] ? sp[0] : 'house', lv = sp.length === 3 ? Math.trunc(+sp[1]) || 0 : 0;
  let rows0 = PLANS[sp.length === 3 ? home : key] || PLANS.house, stairs = null;
  if (sp.length === 3 && lv) { rows0 = levelRows(home, lv, sp[2].split(',').map((k) => (k === '-' ? null : k)), tier); stairs = LEVEL_STAIRS; }
  else if (sp.length === 3 && sp[2] && STAIRS[home]) {
    stairs = STAIRS[home];
    const [sx, sy] = stairs.at;
    rows0 = rows0.map((r, y) => (y === sy || y === sy + 1 ? r.slice(0, sx) + '^^' + r.slice(sx + 2) : r));
  }
  const rows = rows0.map((r) => [...r].map((ch, x) => (ch >= '1' && ch <= '3' ? (tier >= +ch ? 'P' : (r[x - 1] && FLOORS.has(r[x - 1]) ? r[x - 1] : '.')) : ch)));
  const R = rows.length, C = Math.max(...rows.map((r) => r.length));
  const at = (tx, ty) => (ty >= 0 && ty < R && tx >= 0 && tx < C ? rows[ty][tx] || '#' : '#');
  const seen = new Set(), pieces = [];
  for (let ty = 0; ty < R; ty++) for (let tx = 0; tx < C; tx++) {
    const ch = at(tx, ty);
    if (!(/[A-Z]/.test(ch) || PLAN_LOWER.includes(ch)) || ch === 'D' || ch === 'R' || ch === 'U' || ch === 'E' || ch === 'X' || seen.has(tx + ',' + ty)) continue;
    let w = 1, h = 1;
    while (at(tx + w, ty) === ch && !seen.has(tx + w + ',' + ty)) w++;
    while ([...Array(w).keys()].every((i) => at(tx + i, ty + h) === ch)) h++;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) seen.add(tx + i + ',' + (ty + j));
    pieces.push({ ch, use: USES[ch] || null, tx, ty, tw: w, th: h, x: tx * TILE_IN, y: ty * TILE_IN, w: w * TILE_IN, h: h * TILE_IN });
  }
  let door = null, bays = [];
  const doors = [];   // (H71: a lobby's flats' doors, unit 1 first)
  for (let ty = 0; ty < R; ty++) for (let tx = 0; tx < C; tx++) {
    if (at(tx, ty) === 'D' && !door) door = { tx, ty, x: (tx + 0.5) * TILE_IN, y: (ty + 0.5) * TILE_IN };
    if (at(tx, ty) === 'U') doors.push({ n: doors.length + 1, tx, ty, x: (tx + 0.5) * TILE_IN, y: (ty + 0.5) * TILE_IN });
    if (at(tx, ty) === 'R' && at(tx, ty - 1) === 'g' && tx % 2 === 1) bays.push({ x: (tx + 0.5) * TILE_IN, y: (ty - 2) * TILE_IN });
  }
  bays = bays.slice(0, 4);
  // (H64: the cars park nose-in at the garage's back wall, spread evenly across it - clear of the door from the hall,
  // which comes in lower down, and of the key board by the roller door; parked, a car is solid: carRects)
  if (bays.length) {
    let gx0 = C, gx1 = 0, gy0 = R;
    for (let ty = 0; ty < R; ty++) for (let tx = 0; tx < C; tx++) if (at(tx, ty) === 'g') { gx0 = Math.min(gx0, tx); gx1 = Math.max(gx1, tx); gy0 = Math.min(gy0, ty); }
    const gw = (gx1 - gx0 + 1) * TILE_IN;
    bays = bays.map((_, i) => ({ x: gx0 * TILE_IN + gw * (i + 0.5) / bays.length, y: gy0 * TILE_IN + 4 + CAR_IN.l / 2 }));
  }
  // (H77) the walls' thin lines: per wall tile, its rects [x0, y0, x1, y1] (px, in the tile) - a line along the middle (the
  // inner edge on the outside walls) toward each wall beside it, out to the tile's edge where a doorway or a wall goes on
  const T = TILE_IN, mid0 = (T - WALL_IN) / 2;
  const isW = (tx, ty) => tx >= 0 && ty >= 0 && tx < C && ty < R && WALLISH.has(at(tx, ty));
  const goes = (tx, ty) => isW(tx, ty) || (tx >= 0 && ty >= 0 && tx < C && ty < R && (at(tx, ty) === '+' || at(tx, ty) === 'X'));
  const walls = new Array(C * R).fill(null), wallRects = [];
  for (let ty = 0; ty < R; ty++) for (let tx = 0; tx < C; tx++) {
    if (!isW(tx, ty)) continue;
    const bx = tx === 0 ? T - WALL_IN : tx === C - 1 ? 0 : mid0, by = ty === 0 ? T - WALL_IN : ty === R - 1 ? 0 : mid0;
    const l = goes(tx - 1, ty), r = goes(tx + 1, ty), u = goes(tx, ty - 1), d = goes(tx, ty + 1);
    const rs = [];
    if (l || r || !(u || d)) rs.push([l ? 0 : bx, by, r ? T : bx + WALL_IN, by + WALL_IN]);
    if (u || d) rs.push([bx, u ? 0 : by, bx + WALL_IN, d ? T : by + WALL_IN]);
    walls[ty * C + tx] = rs;
    for (const q of rs) wallRects.push({ tx, ty, ch: at(tx, ty), x: tx * T + q[0], y: ty * T + q[1], w: q[2] - q[0], h: q[3] - q[1] });
  }
  const arrive = stairs ? { x: (stairs.arrive[0] + 0.5) * TILE_IN, y: (stairs.arrive[1] + 0.5) * TILE_IN } : null;
  const L = {
    key: lv > 0 ? 'upper' : lv < 0 ? 'cellar' : sp.length === 3 ? home : key, spec: String(key), home: sp.length === 3 ? home : key, lv, arrive,
    stairsKind: !stairs ? '' : lv ? (lv > 0 ? 'down' : 'up') : sp[2],   // (the stairs' look: 'u' up, 'd' down, 'ud' both ways; on a level the way back)
    bath: /^bath/.test(String(key)) ? String(key).slice(4) || 'sento' : '',   // (a bathhouse's floor: its house style - 'sento', 'onsen', 'kr', 'spa', 'sea')
    tower: /^tower\d+$/.test(String(key)) ? +String(key).slice(5) : 0,   // (a floor of the tower job: its number)
    tier, cols: C, rows: R, w: C * TILE_IN, h: R * TILE_IN, grid: rows, pieces, door, bays, doors, walls, wallRects,
    spawn: door ? { x: door.x, y: door.y - TILE_IN } : arrive,
    cell: at,
    solid: (tx, ty) => SOLID.has(at(tx, ty)),
  };
  cache.set(ck, L);
  return L;
}

// A car parked in a bay (H64): its footprint, the biggest a bay takes (homeview.js draws them no bigger)
export const CAR_IN = { l: 104, w: 52 };
// The first n bays' cars, as rects (px) - the cars parked in the garage are solid
export function carRects(L, n) {
  return L.bays.slice(0, Math.max(0, n | 0)).map((b) => ({ x: b.x - CAR_IN.w / 2 - 2, y: b.y - CAR_IN.l / 2 - 2, w: CAR_IN.w + 4, h: CAR_IN.l + 4 }));
}

// Does a body at (x, y) touch a wall or a piece of furniture - or one of the nc cars parked in the garage? (a bathhouse's
// curtains, X, too - unless pass: paid for the day, or one of its bathers)
export function blocked(L, x, y, r = BODY_IN, nc = 0, pass = false) {
  const x0 = Math.floor((x - r) / TILE_IN), x1 = Math.floor((x + r - 0.001) / TILE_IN);
  const y0 = Math.floor((y - r) / TILE_IN), y1 = Math.floor((y + r - 0.001) / TILE_IN);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const wr = tx >= 0 && ty >= 0 && tx < L.cols && ty < L.rows ? L.walls[ty * L.cols + tx] : null;
    if (wr) {   // (H77: a wall tile - only its thin line is solid)
      const lx = x - tx * TILE_IN, ly = y - ty * TILE_IN;
      for (const q of wr) if (lx + r > q[0] && lx - r < q[2] && ly + r > q[1] && ly - r < q[3]) return true;
    } else if (L.solid(tx, ty) || (!pass && L.cell(tx, ty) === 'X')) return true;
  }
  if (nc > 0) for (const c of carRects(L, nc)) if (x + r > c.x && x - r < c.x + c.w && y + r > c.y && y - r < c.y + c.h) return true;
  return false;
}

// One step of walking round the inside (the server's and the page's, the same): along the walls, never through them
// (s.nc: how many cars are parked in the garage - they're solid too; s.pass: through a bathhouse's curtains)
export function stepInside(L, s, mx, my, dt, speed) {
  let len = Math.hypot(mx, my);
  if (len < 0.15) return false;
  if (len > 1) { mx /= len; my /= len; len = 1; }
  const wc = L.cell(Math.floor(s.x / TILE_IN), Math.floor(s.y / TILE_IN));
  if (wc && WADE.includes(wc)) speed *= WADE_SLOW;   // (wading: slower through the water)
  const dx = mx * speed * dt, dy = my * speed * dt;
  const slide = (axis, d) => {
    const from = s[axis];
    s[axis] = from + d;
    if (!blocked(L, s.x, s.y, BODY_IN, s.nc, s.pass)) return;
    let lo = 0, hi = 1;   // as far as it goes
    for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; s[axis] = from + d * m; if (blocked(L, s.x, s.y, BODY_IN, s.nc, s.pass)) hi = m; else lo = m; }
    s[axis] = from + d * lo;
  };
  slide('x', dx); slide('y', dy);
  s.a = Math.atan2(my, mx);
  return true;
}

// The thing within reach of (x, y) - a piece of furniture you can use, or the front door - nearest first; null: none
export function useAt(L, x, y, reach) {
  let best = null, bd = Infinity;
  // (to its edge; a tie - between two things in a corner - goes to the one whose middle is nearer)
  const near = (rx, ry, rw, rh) => Math.hypot(Math.max(rx - x, 0, x - (rx + rw)), Math.max(ry - y, 0, y - (ry + rh))) + Math.hypot(rx + rw / 2 - x, ry + rh / 2 - y) * 0.01;
  for (const p of L.pieces) {
    if (!p.use) continue;
    const d = near(p.x, p.y, p.w, p.h);
    if (d <= reach + 2 && d < bd) { bd = d; best = p; }
  }
  for (const d of L.doors || []) {   // (H71: a flat's door along a lobby's landing)
    const e = near(d.x - TILE_IN / 2, d.y - TILE_IN / 2, TILE_IN, TILE_IN);
    if (e <= reach + 2 && e < bd) { bd = e; best = { use: 'unit', n: d.n, x: d.x - TILE_IN / 2, y: d.y - TILE_IN / 2, w: TILE_IN, h: TILE_IN }; }
  }
  const dd = L.door ? near(L.door.x - TILE_IN / 2, L.door.y - TILE_IN / 2, TILE_IN, TILE_IN) : Infinity;   // (a level up or down the stairs has no front door)
  if (dd <= reach + 2 && dd < bd) best = { use: 'door', x: L.door.x - TILE_IN / 2, y: L.door.y - TILE_IN / 2, w: TILE_IN, h: TILE_IN };
  return best;
}
