// The Top Floor (docs/HEISTS-AND-MISSIONS-PLAN.md item 10, the tower job; server/systems/tower.js runs it): the four floors, a
// little level of their own as a home's rooms are (shared/homelayout.js draws the plans, homeinside.js walks you round them) - not
// part of the map, so nothing of the world changes. Pure data, read by the server and by the page that draws them.
//   the first four are the ones it began with; after them, others that stand in for one of those (`slot`) - which a run has is drawn when
//   it starts (tower.js), so the way up is not the same twice
//   plan      rows of tiles in homelayout.js's letters; here J is a rack of servers, k a desk, I the front desk, Q a shelf of
//             files, W a statue, G the case with the prize, E the lift up, D the way you came (the street door, then the lift down)
//   guards    each: p, the points of his round [tx, ty, how long he stands there] (tiles), walked in turn; off: where he begins
//   cams      { at, a, sw, s } where it hangs, which way it looks (radians), how far it turns to each side, and in how long
//   notes     desks with a number on them (all of them read: the lift's code); breakers: the switches (all of them off at once:
//             the beams are off); beams: [x0, y0, x1, y1] (tiles), on: 'breakers' or [seconds on, seconds off, begin]
export const TOWER_FLOORS = [
  { name: 'The lobby', say: 'The night desk. The elevator is behind it.', lift: 'card',
    plan: [
      '###########EE###########',
      '#PttttttttttttttttttttP#',
      '#tttt#tttttttttttt#tttt#',
      '#tttt#tttIIIIIIttt#tttt#',
      '#tttt+tttttttttttt+tttt#',
      '#QQtt#tttttttttttt#ttQQ#',
      '######tttttttttttt######',
      '#CCtt#ttPttttttPtt#ttCC#',
      '#tttt+tttttttttttt+tttt#',
      '#tttt#tttttttttttt#tttt#',
      '#TTtt#ttPttttttPtt#ttTT#',
      '#tttt#tttttttttttt#tttt#',
      '###########D############',
    ],
    guards: [{ p: [[7, 5, 1.5], [16, 5, 1.5], [16, 9, 1.5], [7, 9, 1.5]], off: 0 }],
    cams: [{ at: [6.4, 1.2], a: 0.75, sw: 0.75, s: 7 }], notes: [], breakers: [], beams: [] },
  { name: 'The offices', say: 'The elevator wants three numbers. People write them down.', lift: 'code',
    plan: [
      '###########EE###########',
      '#cccccccccccccccccccccc#',
      '#cQQcccQQccccccQQcccQQc#',
      '#ckkccckkcccccckkccckkc#',
      '#cccccccccccccccccccccc#',
      '#cQQcccQQccccccQQcccQQc#',
      '#ckkccckkcccccckkccckkc#',
      '#cccccccccccccccccccccc#',
      '####+######cc######+####',
      '#.......#..cc..#.......#',
      '#.kk....+..cc..+....kk.#',
      '#..O....#..cc..#....O..#',
      '#P.....P#..cc..#P.....P#',
      '###########D############',
    ],
    guards: [{ p: [[5, 1, 1.2], [18, 1, 1.2], [18, 7, 1.2], [5, 7, 1.2]], off: 1 }, { p: [[12, 9, 2], [6, 10, 2.5], [12, 11, 1.5], [17, 10, 2.5]], off: 0 }],
    cams: [], notes: [[2, 10], [20, 10], [7, 3]], breakers: [], beams: [] },
  { name: 'The machine room', say: 'Beams across the elevator. Two breakers, and both have to be off.', lift: 'card',
    plan: [
      '###########EE###########',
      '#tttttttttttttttttttttt#',
      '#tttttttttttttttttttttt#',
      '#tJJJJttJJJJJJJJttJJJJt#',
      '#tttttttttttttttttttttt#',
      '#tJJJJttJJJttJJJttJJJJt#',
      '#tttttttttttttttttttttt#',
      '#tJJJJttJJJttJJJttJJJJt#',
      '#tttttttttttttttttttttt#',
      '#tJJJJttJJJttJJJttJJJJt#',
      '#tttttttttttttttttttttt#',
      '#tttttttttttttttttttttt#',
      '###########D############',
    ],
    guards: [{ p: [[1, 4, 1], [22, 4, 1], [22, 6, 1], [1, 6, 1]], off: 0 }, { p: [[22, 10, 1], [1, 10, 1], [1, 8, 1], [22, 8, 1]], off: 2 }],
    cams: [], notes: [], breakers: [[1, 8], [22, 8]], beams: [{ b: [8, 1, 8, 3], on: 'breakers' }, { b: [16, 1, 16, 3], on: 'breakers' }] },
  { name: 'The top floor', say: 'There it is. Mind the beams.', lift: '',
    plan: [
      '##==##==##==##==##==##==',
      '#cccccccccccccccccccccc#',
      '#cPccccccccccccccccccPc#',
      '#cccccccccccGGccccccccc#',
      '#cccccQccccccccccQccccc#',
      '#cccccQccccccccccQccccc#',
      '#cccOccccccccccccccOccc#',
      '#cccccccccccccccccccccc#',
      '#cccccccQQccccccQQccccc#',
      '#cccccccccccccccccccccc#',
      '#cPccccccccccccccccccPc#',
      '#ccQQccccccccccccccQQcc#',
      '#cccccccccccccccccccccc#',
      '###########D############',
    ],
    guards: [{ p: [[1, 1, 1], [22, 1, 1], [22, 12, 1], [1, 12, 1]], off: 0 }, { p: [[2, 7, 1.6], [21, 7, 1.6]], off: 0 }, { p: [[22, 9, 1.4], [1, 9, 1.4]], off: 0 }],
    cams: [], notes: [], breakers: [],
    beams: [{ b: [10, 2, 16, 2], on: [2.6, 1.8, 0] }, { b: [16, 2, 16, 6], on: [2.6, 1.8, 1.1] }, { b: [10, 6, 16, 6], on: [2.6, 1.8, 2.2] }, { b: [10, 2, 10, 6], on: [2.6, 1.8, 3.3] }] },
  // ---- the other floors (12-29): the ones a crew may find instead, up from the lobby - `slot`: the one it stands in for
  { name: 'The trading floor', slot: 1, say: 'Three numbers for the elevator, on three desks. Somewhere.', lift: 'code',
    plan: [
      '###########EE###########',
      '#cccccccccccccccccccccc#',
      '#cckkkkcccQccQccckkkkcc#',
      '#cccccccccQccQccccccccc#',
      '#cQcckkkkcccccckkkkccQc#',
      '#cQccccccccccccccccccQc#',
      '#cccccccQQccccQQccccccc#',
      '#cckkkkcccccccccckkkkcc#',
      '#cccccccccQccQccccccccc#',
      '#cQcckkkkcQccQckkkkccQc#',
      '#cQccccccccccccccccccQc#',
      '#cPccccccccccccccccccPc#',
      '###########D############',
    ],
    guards: [{ p: [[1, 3, 1.2], [8, 1, 0.6], [11, 1, 1], [11, 7, 1.2], [9, 7, 0.4], [9, 10, 1.5], [3, 10, 1], [3, 8, 0.3], [1, 8, 0.3]], off: 0 }, { p: [[22, 3, 1.2], [15, 1, 0.6], [12, 1, 1], [12, 7, 1.2], [14, 7, 0.4], [14, 10, 1.5], [20, 10, 1], [20, 8, 0.3], [22, 8, 0.3]], off: 4 }],
    cams: [{ at: [1.2, 1.2], a: 0.7, sw: 0.6, s: 6 }], notes: [[4, 2], [18, 4], [6, 9]], breakers: [], beams: [] },
  { name: 'The archive', slot: 2, say: 'Forty years of paper, and beams across the elevator. Two breakers, both off.', lift: 'card',
    plan: [
      '###########EE###########',
      '#tttttttttttttttttttttt#',
      '#tttttttttttttttttttttt#',
      '#QQQQtQQQQttttQQQQtQQQQ#',
      '#tttttttttttttttttttttt#',
      '#tttttttttttttttttttttt#',
      '#tQQQQtQQttttttQQtQQQQt#',
      '#tttttttttttttttttttttt#',
      '#QQQQtQQQQttttQQQQtQQQQ#',
      '#tttttttttttttttttttttt#',
      '#tttQQQttttttttttQQQttt#',
      '#tttttttttttttttttttttt#',
      '###########D############',
    ],
    guards: [{ p: [[2, 4, 1.2], [21, 4, 1.2]], off: 0 }, { p: [[18, 7, 0.4], [21, 7, 1], [2, 7, 1], [5, 7, 0.4], [5, 9, 0.4], [2, 9, 1], [21, 9, 1], [18, 9, 0.4]], off: 4 }],
    cams: [], notes: [], breakers: [[1, 5], [22, 5]], beams: [{ b: [8, 1, 8, 3], on: 'breakers' }, { b: [16, 1, 16, 3], on: 'breakers' }, { b: [10, 3.5, 14, 3.5], on: 'breakers' }] },
  { name: 'The gallery', slot: 3, say: 'One case, in the middle. Count the beams.', lift: '',
    plan: [
      '##==##==##==##==##==##==',
      '#cccccccccccccccccccccc#',
      '#cPccccccWccccWccccccPc#',
      '#cccccccccccccccccccccc#',
      '#ccccWccccccccccccWcccc#',
      '#ccccccccccGGcccccccccc#',
      '#cccccccccccccccccccccc#',
      '#ccccWccccccccccccWcccc#',
      '#cccccccccccccccccccccc#',
      '#ccWcWccccWccWccccWcWcc#',
      '#cccccccccccccccccccccc#',
      '#cPccccccccccccccccccPc#',
      '#cccccccccccccccccccccc#',
      '###########D############',
    ],
    guards: [{ p: [[1, 3, 1], [22, 3, 1], [22, 8, 1], [1, 8, 1]], off: 0 }, { p: [[3, 10, 1.6], [20, 10, 1.6]], off: 0 }, { p: [[8, 1, 1.6], [15, 1, 1.6]], off: 0 }],
    cams: [], notes: [], breakers: [],
    beams: [{ b: [9, 4, 14, 4], on: [2.4, 1.8, 0] }, { b: [14, 4, 14, 8], on: [2.4, 1.8, 1] }, { b: [9, 8, 14, 8], on: [2.4, 1.8, 2] }, { b: [9, 4, 9, 8], on: [2.4, 1.8, 3] }, { b: [1, 11, 23, 11], on: [2.2, 2.4, 0.5] }] },
];
export const levelOf = (n) => (TOWER_FLOORS[n - 1].slot ?? n - 1) + 1;   // (homelayout.js's `tower` number -> how high up it is, 1 to 4)
export const TOWER_UP = 4;   // (floors to a run; the ones there may be for each: floorsFor)
export const floorsFor = (slot) => TOWER_FLOORS.map((F, i) => i).filter((i) => (TOWER_FLOORS[i].slot ?? i) === slot);
export const TOWER_PLANS = Object.fromEntries(TOWER_FLOORS.map((f, i) => [`tower${i + 1}`, f.plan]));
// is a beam lit at this moment (t: seconds since the floor was reached; off: every breaker of it off)
export const beamOn = (B, t, off) => (B.on === 'breakers' ? !off : ((t + B.on[2]) % (B.on[0] + B.on[1])) < B.on[0]);
// where a camera looks at t
export const camAngle = (C, t) => C.a + C.sw * Math.sin((t / C.s) * Math.PI * 2);
// can eyes at (x0, y0) see (x1, y1) (px; L: homelayout.js layout): walls and what stands taller than you are in the way
const T = 32, TALL = new Set(['J', 'Q', 'W']);
export function sees(L, x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 7);
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n, tx = Math.floor(x / T), ty = Math.floor(y / T), w = L.walls[ty * L.cols + tx];
    if (w) { const lx = x - tx * T, ly = y - ty * T; for (const q of w) if (lx > q[0] && lx < q[2] && ly > q[1] && ly < q[3]) return false; } else if (TALL.has(L.cell(tx, ty))) return false;
  }
  return true;
}
