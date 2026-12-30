// Art v2 furniture for the tower job's floors (shared/towerrooms.js, server/systems/tower.js): voxel models as props-home.js's and
// props-bath.js's, one per piece of those plans - the night desk, a desk with its screens, a rack of machines, the case the prize
// stands in (the prize itself is drawn over it while it is there: client/render/towerview.js). Only client/render/homeart2.js loads
// this. Each maker takes the footprint (w along x, d along y, world px) and returns a Vox facing +y.
import { statue } from './props-home.js';
import { Vox } from './voxel.js';
import { ramp } from './palette.js';
import { F_NOCAST, hash, step } from './gbuf.js';

const R = (h, n = 6, k) => ramp(h, n, k);
// the night desk: dark stone, a pale top, two screens turned to whoever sits there, a lamp
export function nightDesk(w = 192, d = 32) {
  const m = new Vox(w, d, 40);
  const st = m.mat({ ramp: R('#2e3440'), k: 3, shade: (x, y, z) => (y > d - 3 && Math.round(x) % 32 === 0 ? -1 : hash(Math.round(x / 5), Math.round(z / 4), 3) > 0.86 ? 0.4 : 0) });
  const top = m.mat({ ramp: R('#c8ccd4'), k: 4 }), gold = m.mat({ ramp: R('#c8a050'), k: 4 }), dark = m.mat({ ramp: R('#1c2028'), k: 3 }), lamp = m.mat({ ramp: R('#ffe0a0', 5, 3), k: 3, emi: [255, 214, 140, 160], flag: F_NOCAST });
  m.box(1, 6, 0, w - 1, d - 2, 23, st); m.box(0, 4, 23, w, d, 26, top); m.box(4, d - 2, 10, w - 4, d - 1, 12, gold);
  for (const x of [w * 0.3, w * 0.62]) { m.box(x, 10, 26, x + 22, 13, 40, dark); m.box(x + 8, 12, 26, x + 14, 17, 27, dark); }
  m.box(w - 22, 10, 26, w - 18, 14, 36, dark); m.box(w - 26, 8, 36, w - 14, 16, 39, lamp);
  return m;
}
// a desk: a pale top on steel legs, one or two screens lit, a keyboard, a mug
export function officeDesk(w = 64, d = 32, tier = 3, seed = 0) {
  const m = new Vox(w, d, 40);
  const top = m.mat({ ramp: R('#d8d0c0'), k: 4 }), leg = m.mat({ ramp: R('#5a626e'), k: 3 }), dark = m.mat({ ramp: R('#20242c'), k: 3 }), key = m.mat({ ramp: R('#8a909a'), k: 3 }), mug = m.mat({ ramp: R(seed % 2 ? '#c85a3a' : '#3a7ac8'), k: 3 });
  const scr = m.mat({ ramp: R('#4a9ad8', 5, 3), k: 3, emi: [90, 170, 240, 120], flag: F_NOCAST, shade: (x, y, z) => (Math.round(z) % 3 === 0 && hash(Math.round(x / 4), Math.round(z), 7) > 0.4 ? 1 : 0) });
  m.box(0, 6, 18, w, d - 2, 21, top);
  for (const x of [2, w - 5]) for (const y of [8, d - 6]) m.box(x, y, 0, x + 3, y + 3, 18, leg);
  for (const x of w > 40 ? [8, w - 30] : [6]) { m.box(x, 8, 24, x + 22, 10, 38, dark); m.box(x + 1, 10, 25, x + 21, 11, 37, scr); m.box(x + 8, 8, 21, x + 14, 14, 23, dark); m.box(x + 2, 18, 21, x + 18, 24, 22, key); }
  m.cyl('z', w - 5, 22, 0, 3, 21, 26, mug);
  return m;
}
// a rack of machines: black steel, slotted fronts, their lights
export function rack(w = 128, d = 32) {
  const m = new Vox(w, d, 46), n = Math.max(1, Math.round(w / 26)), cw = w / n;
  const b = m.mat({ ramp: R('#2a2e36'), k: 3, shade: (x, y, z) => (y > d - 4 && Math.abs(x % cw) < 1 ? -1.4 : y > d - 4 && Math.round(z) % 5 === 0 ? -0.8 : 0) }), top = m.mat({ ramp: R('#3a404a'), k: 3 });
  const L = [['#50e890', [70, 240, 140, 150]], ['#58b0ff', [80, 170, 255, 150]], ['#ffb048', [255, 176, 72, 150]]].map(([c, e]) => m.mat({ ramp: R(c, 5, 3), k: 3, emi: e, flag: F_NOCAST }));
  m.box(0, 6, 0, w, d - 2, 44, b); m.box(0, 5, 44, w, d - 1, 46, top);
  for (let i = 0; i < n; i++) for (let z = 7; z < 42; z += 5) for (let k = 0; k < 4; k++) { const r = hash(i * 7 + k, z, w); if (r > 0.45) m.box(i * cw + 4 + k * 5, d - 2, z, i * cw + 6 + k * 5, d - 1, z + 2, L[r > 0.92 ? 2 : r > 0.75 ? 1 : 0]); }
  return m;
}
// the case: a black plinth with a gold line round it, the glass over it, a light in its foot
export function prizeCase(w = 64, d = 32) {
  const m = new Vox(w, d, 46);
  const b = m.mat({ ramp: R('#23262e'), k: 3 }), gold = m.mat({ ramp: R('#d8b050'), k: 4 }), lit = m.mat({ ramp: R('#d8ecff', 5, 3), k: 3, emi: [190, 225, 255, 170], flag: F_NOCAST }), rim = m.mat({ ramp: R('#a8c8dc'), k: 4 });
  const x0 = w / 2 - 18, x1 = w / 2 + 18;
  m.box(x0, 6, 0, x1, d - 2, 20, b); m.box(x0 - 1, 5, 17, x1 + 1, d - 1, 19, gold); m.box(x0 + 3, 9, 20, x1 - 3, d - 5, 21, lit);
  for (const x of [x0, x1 - 2]) for (const y of [6, d - 4]) m.box(x, y, 20, x + 2, y + 2, 44, rim);
  m.box(x0, 6, 44, x1, 8, 46, rim); m.box(x0, d - 4, 44, x1, d - 2, 46, rim); m.box(x0, 6, 44, x0 + 2, d - 2, 46, rim); m.box(x1 - 2, 6, 44, x1, d - 2, 46, rim);
  return m;
}
export const TOWER_MAKERS = { I: nightDesk, k: officeDesk, J: rack, G: prizeCase, W: (w, d, tier, on) => statue(w, d, tier, on, w > 32 ? 1 : 0) };   // (W: the gallery's statues)
export const TOWER_WALL = ['#8a94a6', '#9a9488', '#5a6676', '#4a4258'];   // (each floor's back wall)

// What lies round a floor (the owner's homes have a yard there: client/render/homeart2.js buildYard). The lobby: the plaza's
// paving. The floors above: the building's ledge, and past it the city a long way down - its blocks, roofs and streets,
// smaller the higher you are. (wx, wy) world px in the room's own frame, W x H its size, E where its walls begin.
const PLAZA = ramp('#8e8c92', 6, 3), LEDGE = ramp('#4c525e', 6, 3), STREET = ramp('#343a46', 5, 2);
const ROOFS = ['#4a5262', '#5a5058', '#3e4c5a', '#625c54', '#46505a', '#544a5e'].map((c) => ramp(c, 6, 3)), CARS = [[255, 236, 180], [255, 120, 90]];
export function outside(n, wx, wy, W, H, E, x, y) {
  if (n <= 1) return step(PLAZA, 0.5 + ((((wx % 32) + 32) % 32 < 1 || ((wy % 32) + 32) % 32 < 1) ? -0.35 : (hash(Math.floor(wx / 32), Math.floor(wy / 32), 3) - 0.5) * 0.22), x, y, 0.3);
  const off = Math.max(E - wx, wx - (W - E), E - wy, wy - (H - E));   // (how far out from the walls)
  if (off < 12) return step(LEDGE, off < 2 ? 0.8 : off >= 10 ? 0.12 : 0.5, x, y, 0.3);
  if (off < 16) return step(STREET, 0.05, x, y, 0.2);   // (the drop: a dark line under the ledge)
  const S = [0, 0, 48, 38, 30][n] || 30, X = wx + 4000, Y = wy + 4000, D = S * 4, gap = Math.round(S * 0.2), wide = Math.round(S * 0.36);
  const u = X % D, v = Y % D, bx = Math.floor(X / S), by = Math.floor(Y / S), a = X % S, b = Y % S, cx = Math.floor(X / D), cy = Math.floor(Y / D);
  if (u < wide || v < wide) {   // an avenue, every fourth block: its lights, one way red and the other white
    const mid = u < wide ? u - wide / 2 : v - wide / 2, along = Math.floor((u < wide ? Y : X) / 5);
    if (Math.abs(Math.abs(mid) - wide * 0.24) < 1.2 && hash(along, (u < wide ? cx : cy) * 7 + (mid > 0 ? 1 : 0), 21) > 0.8) return CARS[mid > 0 ? 1 : 0];
    return step(STREET, 0.42, x, y, 0.2);
  }
  const deep = hash(Math.floor(bx / 2), by, 12) > 0.6, tall = hash(bx, Math.floor(by / 2), 13) > 0.68;   // (some blocks run on over the street between)
  if ((a < gap && !(deep && bx % 2)) || (b < gap && !(tall && by % 2))) return step(STREET, 0.26, x, y, 0.2);
  const k = Math.floor(hash(deep ? bx >> 1 : bx, tall ? by >> 1 : by, 9) * ROOFS.length), lit = hash(Math.floor(X / 5), Math.floor(Y / 5), 31) > 0.985;
  return lit ? [255, 214, 140] : step(ROOFS[k], 0.34 + (a >= gap && a < gap + 2 || b >= gap && b < gap + 2 ? 0.14 : a > S - 2 || b > S - 2 ? -0.2 : 0) + (hash(Math.floor(X / S * 2), Math.floor(Y / S * 2), 6) - 0.5) * 0.14, x, y, 0.2);
}
