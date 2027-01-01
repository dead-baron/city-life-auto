// Art v2 transit, port and industrial props as voxel models (voxel.js): tram catenary, shipping
// containers, freight wagons, a gantry crane, forklifts, mooring bollards, cones, gangways, pipework,
// storage tanks, floodlight masts, transit stop poles and bike racks. Each maker returns a Vox, built
// along +x (render at heading PI/2 to run it north-south).
import { Vox } from './voxel.js';
import { MAT, ramp } from './palette.js';
import { F_GLASS, F_NOCAST, F_THIN, hash } from './gbuf.js';

const R = (h, n = 6, k) => ramp(h, n, k);

// a catenary mast with an arm reaching over the track (arm along +y). Contact wire hangs at z = 70.
export function catenaryPole(arm = 40) {
  const m = new Vox(10, arm + 8, 84);
  const p = m.mat({ ramp: R('#2c3036'), k: 3 }), ins = m.mat({ ramp: R('#a8b0a8'), k: 3 });
  m.box(3, 2, 0, 7, 6, 84, p); m.box(2, 1, 0, 8, 7, 4, p);
  m.box(4, 2, 78, 6, arm + 6, 81, p); m.box(4, 2, 70, 6, arm + 6, 72, p);
  for (let k = 0; k < 8; k++) m.box(4, 6 + k * 3, 72 + k, 6, 8 + k * 3, 73 + k, p);
  m.box(3, arm + 2, 66, 7, arm + 6, 70, ins);
  return m;
}
export const CONTAINER_COLS = ['#a8402e', '#2f5a8a', '#3e6a4a', '#c88a30', '#7a7e84', '#6a3a5a', '#2f7a7a'];
// what every shipping container is made of (12-30: it read as a plain coloured box): pressed ribs across its roof and down its sides, a frame
// round every edge with a steel casting at each corner, weather - and doors: two leaves, their locking bars and handles, a plate, the
// line's mark. Every detail is two world px and more: the game draws one art pixel for two (the ribs were one, and vanished)
const RIB = 4;   // (a rib and the hollow after it, px each)
const rib = (u) => ((Math.floor(u / RIB) & 1) ? -1.1 : 0.15);
const worn = (a, b, k) => { const h = hash(Math.floor(a / 6), Math.floor(b / 6), k); return h > 0.93 ? -1.1 : h > 0.86 ? -0.5 : 0; };
const boxMats = (m, col, k = 0) => ({
  side: m.mat({ ramp: R(col), k: 3, shade: (x, y, z) => rib(x + y) + worn(x + y * 3, z, 5 + k) }),
  roof: (along) => m.mat({ ramp: R(col), k: 3, shade: (x, y) => rib(along === 'x' ? x : y) * 0.7 + worn(x, y, 11 + k) }),
  frame: m.mat({ ramp: R(col), k: 2 }), door: m.mat({ ramp: R(col), k: 3, shade: (x, y, z) => worn(x * 2 + y * 2, z, 17 + k) * 0.8 }),
  steel: m.mat({ ramp: MAT.metal, k: 3 }), dark: m.mat({ ramp: R('#1c1f26'), k: 2 }), rust: m.mat({ ramp: R('#7a4a2c'), k: 2 }), mark: m.mat({ ramp: R('#ece8dc'), k: 3 }),
});
// the doors on the face at `at`, `out` of it (-1 or 1), across `w` px from `y0`, `z0` up: put(u, v, u1, v1, material, how far it stands out)
function doors(put, w, h, M, mark) {
  put(3, 4, w - 3, h - 4, M.door, 0); put(w / 2 - 1, 4, w / 2 + 1, h - 4, M.dark, 0);
  for (const u of [9, 18, w - 20, w - 11]) put(u, 5, u + 2, h - 5, M.steel, 1);
  for (const u of [11, w - 18]) put(u, 20, u + 7, 22, M.steel, 1);
  for (const u of [3, w - 5]) for (const v of [9, h / 2, h - 13]) put(u, v, u + 2, v + 4, M.dark, 1);
  if (mark) { put(w / 2 + 3, h - 20, w / 2 + 7, h - 10, M.mark, 0); put(5, h - 16, 9, h - 12, M.mark, 0); }
}
// a 20 ft (len 130) or 40 ft (len 260) shipping container along x, doors at both ends (one of the two is always the end you see)
export function container(color = '#a8402e', len = 130) {
  const W = 54, H = 58, m = new Vox(len, W, H), M = boxMats(m, color), L = len - 1, roof = M.roof('x'), key = parseInt(color.slice(1), 16) % 97;
  m.box(1, 0, 0, L, W, H - 2, M.side); m.box(1, 0, H - 4, L, W, H - 2, M.frame); m.box(1, 2, H - 2, L, W - 2, H - 1, roof);
  for (const y of [0, W - 3]) { m.box(1, y, H - 3, L, y + 3, H, M.frame); m.box(1, y, 0, L, y + 3, 4, M.frame); }
  for (const x of [1, L - 3]) { m.box(x, 0, H - 3, x + 3, W, H, M.frame); for (const y of [0, W - 3]) m.box(x, y, 0, x + 3, y + 3, H, M.frame); }
  for (const x of [1, L - 5]) for (const y of [0, W - 5]) for (const z of [0, H - 5]) m.box(x, y, z, x + 5, y + 5, z + 5, M.steel);
  for (const [x0, d] of [[0, 1], [L, -1]]) doors((u, v, u1, v1, mat, out) => m.box(d > 0 ? x0 + 1 - out : x0 - 1, u, v, d > 0 ? x0 + 2 : x0 + out, u1, v1, mat), W, H, M, true);
  // the line's name on its long sides, in its own shorthand: a pale block and a bar under it, further along on some
  const n = 12 + (key % 3) * 6;
  for (const y of [0, W - 1]) { m.box(n, y, 34, n + 14, y + 1, 46, M.mark); m.box(n + 18, y, 40, n + 40, y + 1, 46, M.mark); m.box(n + 18, y, 34, n + 32, y + 1, 37, M.mark); }
  // what the weather has got to: rust along a rib of the roof, and at a corner
  for (let i = 0; i < 3; i++) { const x = 8 + Math.floor(hash(key, i, 3) * (len - 24)), y = 5 + Math.floor(hash(key, i, 4) * (W - 18)); m.box(x, y, H - 2, x + 4 + (i & 1) * 4, y + 4 + Math.floor(hash(key, i, 6) * 8), H - 1, M.rust); }
  return m;
}
// a freight boxcar on two bogies
export function boxcar(color = '#7a3a2e', len = 230) {
  const m = new Vox(len, 58, 74);
  const b = m.mat({ ramp: R(color), k: 3, shade: (x, y, z) => (Math.round(x) % 14 === 0 ? -0.8 : 0) + (hash(Math.round(x / 5), Math.round(z / 5), 9) > 0.86 ? -0.7 : 0) });
  const d = m.mat({ ramp: R(color), k: 2 }), w = m.mat({ ramp: MAT.tyre, k: 2 }), rail = m.mat({ ramp: MAT.metalDark, k: 2 });
  // (12-30: a roof of ribbed sheets with a walkway down the middle, a door you can see is one, a ladder, the line's mark and number)
  const roof = m.mat({ ramp: R(color), k: 3, shade: (x, y) => (Math.floor(x / 2) % 8 === 0 ? -1 : 0) + worn(x, y, 23) }), plank = m.mat({ ramp: R('#8a8478'), k: 3, shade: (x) => (Math.floor(x / 2) % 5 === 0 ? -1 : 0) }), mark = m.mat({ ramp: R('#ece8dc'), k: 3 }), steel = m.mat({ ramp: MAT.metal, k: 3 });
  m.box(4, 2, 16, len - 4, 56, 72, b); m.box(4, 2, 70, len - 4, 56, 73, roof);
  for (const y of [2, 53]) m.box(4, y, 70, len - 4, y + 3, 74, d);
  m.box(8, 25, 73, len - 8, 33, 74, plank);
  m.box(len / 2 - 26, 0, 20, len / 2 + 26, 2, 66, d); m.box(len / 2 - 26, 56, 20, len / 2 + 26, 58, 66, d);   // sliding doors
  for (const y of [0, 57]) {
    const q = y ? 56 : 1;   // (the door's frame and its brace, the rail it runs on; a ladder up at one end; a mark and a number by it)
    for (const z of [20, 42, 64]) m.box(len / 2 - 26, y, z, len / 2 + 26, y + 1, z + 2, b);
    for (const x of [len / 2 - 26, len / 2 - 1, len / 2 + 24]) m.box(x, y, 20, x + 2, y + 1, 66, b);
    m.box(len / 2 + 14, y, 36, len / 2 + 16, y + 1, 44, steel);
    m.box(len / 2 - 28, q, 66, len - 30, q + 1, 68, rail); m.box(len / 2 - 28, q, 18, len - 30, q + 1, 20, rail);
    for (let z = 20; z < 70; z += 6) m.box(len - 20, q, z, len - 8, q + 1, z + 2, steel);
    m.box(24, q, 44, 40, q + 1, 58, mark); m.box(24, q, 34, 52, q + 1, 38, mark); m.box(44, q, 52, 60, q + 1, 56, mark);
  }
  m.box(0, 20, 14, 4, 38, 20, rail); m.box(len - 4, 20, 14, len, 38, 20, rail);                                 // couplers
  for (const x of [30, len - 30]) { m.box(x - 22, 6, 4, x + 22, 52, 16, rail); for (const dx of [-12, 12]) for (const y of [6, 48]) m.cyl('y', x + dx, 0, 7, 7, y, y + 4, w); }
  return m;
}
export function tankCar(color = '#3a3c44', len = 210) {
  const m = new Vox(len, 58, 74);
  const t = m.mat({ ramp: R(color), k: 3, shade: (x) => (Math.round(x) % 50 === 0 ? -0.8 : 0) }), w = m.mat({ ramp: MAT.tyre, k: 2 }), rail = m.mat({ ramp: MAT.metalDark, k: 2 });
  m.cyl('x', 0, 29, 44, 27, 8, len - 8, t); m.ell(8, 29, 44, 8, 27, 27, t); m.ell(len - 8, 29, 44, 8, 27, 27, t);
  m.cyl('z', len / 2, 29, 0, 8, 68, 74, t);
  m.box(4, 10, 12, len - 4, 48, 16, rail);
  for (const x of [30, len - 30]) { m.box(x - 22, 6, 4, x + 22, 52, 14, rail); for (const dx of [-12, 12]) for (const y of [6, 48]) m.cyl('y', x + dx, 0, 7, 7, y, y + 4, w); }
  return m;
}
// a rail-mounted gantry crane: two legs either side (y), a top girder, a trolley and a hanging spreader
export function gantryCrane(span = 170, h = 200, hook = 1) {
  const m = new Vox(70, span, h + 6);
  const red = m.mat({ ramp: R('#b8442e'), k: 3 }), dk = m.mat({ ramp: R('#8a3424'), k: 3 }), cab = m.mat({ ramp: R('#e8e4d8'), k: 3 }), cable = m.mat({ ramp: MAT.metalDark, k: 2, flag: F_NOCAST });
  for (const y of [0, span - 10]) { m.box(4, y, 0, 14, y + 10, h, red); m.box(56, y, 0, 66, y + 10, h, red); m.box(4, y, 0, 66, y + 10, 10, dk); for (let k = 0; k < 6; k++) m.box(14 + k * 7, y + 3, 20 + k * 22, 21 + k * 7, y + 7, 26 + k * 22, dk); }
  const top = m.mat({ ramp: R('#b8442e'), k: 3, shade: (x, y) => (Math.floor(y / 2) % 12 === 0 ? -1 : 0) + (x > 26 && x < 44 ? -0.9 : 0) }), walk = m.mat({ ramp: R('#8a8478'), k: 3, shade: (x, y) => (Math.floor(y / 2) % 3 === 0 ? -0.8 : 0) }), trim = m.mat({ ramp: R('#e8c040'), k: 3 });
  m.box(0, 0, h - 14, 70, span, h, top); m.box(8, 0, h - 26, 62, span, h - 14, dk);
  m.box(4, 6, h, 12, span - 6, h + 1, walk); m.box(66, 0, h - 14, 70, span, h - 10, trim);   // (12-30: plates across it, a gap between its two beams, a walkway)
  const ty = span * 0.55; m.box(20, ty - 14, h - 34, 50, ty + 14, h - 14, cab);
  if (hook) { for (const dx of [26, 44]) m.box(dx, ty - 1, h - 110, dx + 1, ty + 1, h - 34, cable); m.box(16, ty - 10, h - 116, 54, ty + 10, h - 108, m.mat({ ramp: R('#e8c040'), k: 3 })); }
  return m;
}
export function forklift(color = '#e0b030', load = true) {
  const m = new Vox(46, 26, 50);
  const b = m.mat({ ramp: R(color), k: 3 }), dk = m.mat({ ramp: R('#2a2a30'), k: 2 }), w = m.mat({ ramp: MAT.tyre, k: 1 }), crate = m.mat({ ramp: R('#b08048'), k: 3, shade: (x, y, z) => (Math.round(z) % 5 === 0 ? -0.8 : 0) });
  m.box(2, 3, 6, 30, 23, 20, b); m.box(2, 3, 20, 10, 23, 30, b);
  for (const [x, y] of [[4, 3], [4, 20], [26, 3], [26, 20]]) m.box(x, y, 30, x + 2, y + 2, 46, dk);
  m.box(4, 3, 46, 28, 23, 48, dk);
  m.box(32, 4, 4, 35, 8, 48, dk); m.box(32, 18, 4, 35, 22, 48, dk); m.box(35, 6, 2, 46, 8, 4, dk); m.box(35, 18, 2, 46, 20, 4, dk);
  for (const [x, r] of [[8, 6], [26, 7]]) for (const y of [0, 22]) m.cyl('y', x, 0, r, r, y, y + 4, w);
  if (load) m.box(35, 3, 4, 46, 23, 24, crate);
  return m;
}
export function cone() { const m = new Vox(10, 10, 16); const o = m.mat({ ramp: R('#e8642a'), k: 3, shade: (x, y, z) => (z > 7 && z < 10 ? 2.5 : 0) }), b = m.mat({ ramp: R('#2a2a2e'), k: 2 }); m.box(0, 0, 0, 10, 10, 2, b); m.fill((x, y, z) => (Math.hypot(x - 5, y - 5) < 4.2 - z * 0.24 ? o : -1), 0, 0, 2, 10, 10, 16); return m; }
export function mooringBollard() { const m = new Vox(14, 14, 16); const b = m.mat({ ramp: R('#2a2c32'), k: 3 }), y = m.mat({ ramp: R('#d8b040'), k: 3 }); m.cyl('z', 7, 7, 0, 5, 0, 10, b); m.ell(7, 7, 12, 6.5, 6.5, 3.5, y); return m; }
// a covered gangway ramp (len along x, rising rise px) with railings
export function gangway(len = 90, rise = 18, w = 30) {
  const m = new Vox(len, w, rise + 26);
  const deck = m.mat({ ramp: MAT.metal, k: 3, shade: (x) => (Math.round(x) % 4 === 0 ? -0.6 : 0) }), rail = m.mat({ ramp: R('#c8ccd0'), k: 3 });
  m.fill((x, y, z) => { const top = rise * (x / len); if (z > top + 2 || z < top) return -1; return deck; }, 0, 2, 0, len, w - 2, rise + 3);
  for (const y of [1, w - 2]) m.fill((x, yy, z) => { const top = rise * (x / len); return (Math.abs(z - (top + 20)) < 1 || (Math.round(x) % 10 === 0 && z > top && z < top + 20)) ? rail : -1; }, 0, y, 0, len, y + 1, rise + 24);
  return m;
}
// a run of overground pipe on supports (along x), with a valve wheel
export function pipeRun(len = 120, z = 24, r = 4, color = '#8a5a3a') {
  const m = new Vox(len, 12, z + r + 4);
  const p = m.mat({ ramp: R(color), k: 3 }), s = m.mat({ ramp: MAT.metalDark, k: 2 }), v = m.mat({ ramp: R('#c83a30'), k: 3 });
  m.cyl('x', 0, 6, z, r, 0, len, p);
  for (let x = 10; x < len; x += 40) { m.box(x, 4, 0, x + 3, 8, z - r, s); m.box(x - 3, 3, z - r - 2, x + 6, 9, z - r, s); }
  m.cyl('x', 0, 6, z, r + 1.2, len / 2, len / 2 + 3, s); m.fill((x, y, zz) => (Math.abs(Math.hypot(x - len / 2 - 1, zz - (z + r + 4)) - 3) < 0.8 && Math.abs(y - 6) < 1 ? v : -1), 0, 0, 0, len, 12, z + r + 4);
  return m;
}
// a storage tank / silo with a domed top, a ladder and rust streaks
export function storageTank(r = 44, h = 120, color = '#9aa0a6') {
  const m = new Vox(r * 2 + 4, r * 2 + 4, h + r * 0.5 + 4);
  const c = r + 2, t = m.mat({ ramp: R(color), k: 3, shade: (x, y, z) => (Math.round(z) % 20 === 0 ? -0.7 : 0) + (hash(Math.round(x / 2), Math.round(z / 9), 4) > 0.84 ? -1.4 : 0) }), lad = m.mat({ ramp: MAT.metalDark, k: 2 });
  m.cyl('z', c, c, 0, r, 0, h, t); m.fill((x, y, z) => (((x - c) / r) ** 2 + ((y - c) / r) ** 2 + ((z - h) / (r * 0.45)) ** 2 <= 1 ? t : -1), 0, 0, h, r * 2 + 4, r * 2 + 4, h + r * 0.5 + 4);
  m.fill((x, y, z) => (Math.abs(x - c) < 3 && y > c + r - 1 && y < c + r + 2 && (Math.round(z) % 4 === 0 || Math.abs(x - c) > 2) ? lad : -1), 0, 0, 0, r * 2 + 4, r * 2 + 4, h);
  return m;
}
// a floodlight mast for yards and docks (lamps facing down)
export function floodMast(h = 140, on = 0) {
  const m = new Vox(30, 12, h + 8);
  const p = m.mat({ ramp: MAT.metalDark, k: 3 }), l = m.mat({ ramp: R('#f4f0d8', 5, 3), k: 3, emi: on ? [255, 246, 210, 255] : null, flag: F_NOCAST });
  m.cyl('z', 15, 6, 0, 2.2, 0, h, p); m.box(2, 4, h, 28, 8, h + 3, p);
  for (const x of [3, 11, 19]) m.box(x, 3, h - 6, x + 7, 9, h, l);
  return m;
}
// a transit stop pole with a sign flag (bus or tram), and a timetable panel
export function stopPole(color = '#2a5a9a') {
  const m = new Vox(14, 8, 60);
  const p = m.mat({ ramp: MAT.metal, k: 3, flag: F_THIN }), f = m.mat({ ramp: R(color), k: 3, flag: F_THIN, shade: (x, y, z) => (Math.abs(z - 52) < 3 && x > 6 ? 2 : 0) }), t = m.mat({ ramp: R('#e8e4d8'), k: 3, flag: F_THIN });
  m.box(2, 3, 0, 4, 5, 58, p); m.box(4, 3, 44, 14, 5, 58, f); m.box(4, 3, 26, 11, 5, 40, t);
  return m;
}
// a station's route board (shared/mapcore.js routeBoardAt): a navy panel on two steel posts, its header strip in the
// line's yellow, the line itself - a white rule with the stops as dots, this one ringed in red - and the timetable's rows
// under it; lit a little at night
export function routeBoard() {
  const m = new Vox(46, 8, 52);
  const post = m.mat({ ramp: MAT.metal, k: 3, flag: F_THIN }), pan = m.mat({ ramp: R('#1c2a4a'), k: 3, emi: [60, 90, 160, 40] });
  const head = m.mat({ ramp: R('#f2c21b'), k: 3 }), line = m.mat({ ramp: R('#eef1f8', 5, 3), k: 3, emi: [230, 236, 248, 70] }), here = m.mat({ ramp: R('#e0302a'), k: 3, emi: [255, 80, 60, 90] });
  const rows = m.mat({ ramp: R('#8aa4cc'), k: 3 });
  for (const x of [3, 40]) m.box(x, 3, 0, x + 3, 6, 50, post);
  m.box(1, 2, 16, 45, 4, 50, pan);
  m.box(2, 1, 44, 44, 2, 49, head);
  m.box(4, 1, 37, 42, 2, 38.5, line);
  for (let k = 0; k < 6; k++) { const x = 6 + k * 6.8; m.box(x - 1.2, 0.5, 36, x + 1.2, 2, 39.5, k === 2 ? here : line); }
  for (let r = 0; r < 4; r++) m.box(5, 1, 30 - r * 4, 5 + 24 + ((r * 7) % 11), 2, 31.5 - r * 4, rows);
  return m;
}
export function bikeRack(n = 3) {
  const m = new Vox(n * 12 + 4, 10, 14);
  const r = m.mat({ ramp: MAT.metal, k: 3 });
  for (let i = 0; i < n; i++) m.fill((x, y, z) => (Math.abs(Math.hypot(x - (i * 12 + 8), z - 6) - 6) < 1 && z > 0 && Math.abs(y - 5) < 1 ? r : -1), i * 12, 0, 0, i * 12 + 16, 10, 14);
  return m;
}
// a ticket machine / payment kiosk (lit screen)
export function ticketMachine(on = 0) {
  const m = new Vox(14, 10, 36);
  const b = m.mat({ ramp: R('#2a4a7a'), k: 3 }), s = m.mat({ ramp: R('#6ab0e0'), k: 3, emi: [120, 200, 255, 60 + on * 120] });
  m.box(0, 0, 0, 14, 10, 34, b); m.box(0, 0, 34, 14, 10, 36, m.mat({ ramp: MAT.metalDark, k: 2 })); m.box(2, 9, 20, 12, 10, 30, s);
  return m;
}
// a lifebuoy on a post
export function lifebuoy() {
  const m = new Vox(12, 6, 30);
  const p = m.mat({ ramp: MAT.woodDark, k: 3 }), w = m.mat({ ramp: R('#f0ece4'), k: 3 }), rd = m.mat({ ramp: R('#d8402e'), k: 3 });
  m.box(5, 1, 0, 7, 3, 30, p);
  m.fill((x, y, z) => (Math.abs(Math.hypot(x - 6, z - 22) - 4.5) < 1.6 && y > 2.5 && y < 4.5 ? ((Math.floor((Math.atan2(z - 22, x - 6) + 3.15) * 1.27) & 1) ? w : rd) : -1));
  return m;
}

// ---- World v3's container port (Port Westport, docs/WORLD-V3.md 8.5) ----------------------------------------------
// a ship-to-shore gantry crane: two portal frames straddling the quay's rails (the legs at x = 300 and 402, the frames
// at y = 0 and d - 10), the boom out over the water to x = 0 and a short back reach, the machinery house on the portal,
// the A-frame and its stays, the trolley over the water with the spreader on its cables and, on some, a box hanging
export function stsCrane(hook = 0) {
  const W = 470, D = 140, H = 320, m = new Vox(W, D, H);
  const red = m.mat({ ramp: R('#c4482e'), k: 3 }), dk = m.mat({ ramp: R('#8e3222'), k: 3 }), wh = m.mat({ ramp: R('#e8e4d8'), k: 3 }), gl = m.mat({ ramp: R('#3a4a5a'), k: 2, flag: F_GLASS });
  const cable = m.mat({ ramp: MAT.metalDark, k: 2, flag: F_NOCAST }), yel = m.mat({ ramp: R('#e8c040'), k: 3 });
  const LW = 300, LL = 402, BZ = 226;
  for (const y of [0, D - 10]) {
    for (const x of [LW, LL]) m.box(x - 6, y, 0, x + 6, y + 10, BZ, red);
    m.box(LW - 8, y, 0, LL + 8, y + 10, 8, dk);
    m.box(LW - 6, y, 140, LL + 6, y + 10, 150, red);
    for (let k = 0; k < 24; k++) { const t = k / 24; m.box(LW + 6 + (LL - LW - 18) * t, y + 3, 150 + 70 * t, LW + 12 + (LL - LW - 18) * t, y + 7, 154 + 70 * t, dk); }
  }
  for (const x of [LW, LL]) m.box(x - 5, 0, 130, x + 5, D, 140, red);
  m.box(0, 30, BZ, W, D - 30, BZ + 14, red); m.box(0, 36, BZ + 14, W, D - 36, BZ + 18, dk);
  for (let x = 8; x < W; x += 24) m.box(x, 30, BZ - 6, x + 3, D - 30, BZ, dk);
  m.box(LL - 40, 24, BZ + 18, W - 4, D - 24, BZ + 56, wh);
  for (let x = LL - 34; x < W - 10; x += 14) m.box(x, D - 25, BZ + 38, x + 8, D - 24, BZ + 46, gl);
  for (const y of [32, D - 38]) {
    for (let z = BZ + 18; z < H - 4; z++) { const t = (z - BZ - 18) / (H - BZ - 22); m.box(LW - 4 + 40 * t, y, z, LW + 4 + 40 * t, y + 6, z + 1, red); m.box(LL + 30 - 32 * t, y, z, LL + 38 - 32 * t, y + 6, z + 1, red); }
    for (let x = 10; x < LW + 36; x += 2) { const z = BZ + 18 + (H - BZ - 26) * (x - 10) / (LW + 26); m.box(x, y + 2, z, x + 2, y + 4, z + 2, dk); }
  }
  const tx = 70, cy = D / 2;
  m.box(tx - 18, 32, BZ - 10, tx + 18, D - 32, BZ, dk); m.box(tx - 10, cy - 12, BZ - 34, tx + 10, cy + 12, BZ - 10, wh); m.box(tx - 10, cy + 11, BZ - 30, tx + 10, cy + 12, BZ - 18, gl);
  const sz = hook ? 100 : 160;
  for (const dy of [-14, 14]) m.box(tx - 1, cy + dy, sz + 6, tx + 1, cy + dy + 1, BZ - 34, cable);
  m.box(tx - 28, cy - 20, sz, tx + 28, cy + 20, sz + 6, yel);
  if (hook) { const col = CONTAINER_COLS[(hook * 3) % CONTAINER_COLS.length], c = m.mat({ ramp: R(col), k: 3, shade: (x, y) => rib(y) * 0.8 }); m.box(tx - 26, cy - 64, sz - 56, tx + 26, cy + 64, sz, c); }
  return m;
}
// a block of container stacks in the yard: three rows of 40 ft boxes along y (doors to the south, +y), two to four
// high by the variant, each its own colour; an invented line's mark (a pale panel) on some doors
export function containerStack(v = 0) {
  const CW = 53, CL = 254, CH = 58, hs = [[3, 4, 2], [2, 3, 3], [4, 4, 3], [2, 2, 3], [3, 2, 4], [2, 4, 2]][v % 6];
  const m = new Vox(CW * 3 + 1, CL + 2, Math.max(...hs) * CH + 2);
  for (let c = 0; c < 3; c++) for (let k = 0; k < hs[c]; k++) {
    const M = boxMats(m, CONTAINER_COLS[(v * 5 + c * 3 + k * 2) % CONTAINER_COLS.length], c * 3 + k), x0 = c * CW + 1, x1 = x0 + CW - 2, z0 = k * CH, z1 = z0 + CH - 1, top = k === hs[c] - 1;
    m.box(x0, 1, z0, x1, CL + 1, z1 - 1, M.side); m.box(x0 + 2, 2, z1 - 2, x1 - 2, CL, z1 - 1, M.roof('y'));
    for (const x of [x0, x1 - 3]) m.box(x, 1, z1 - 3, x + 3, CL + 1, z1, M.frame);
    for (const y of [1, CL - 2]) m.box(x0, y, z1 - 3, x1, y + 3, z1, M.frame);
    for (const x of [x0, x1 - 5]) for (const y of [1, CL - 4]) for (const z of top ? [z0, z1 - 5] : [z0]) m.box(x, y, z, x + 5, y + 5, z + 5, M.steel);
    doors((u, w, u1, w1, mat, out) => m.box(x0 + u, CL, z0 + w, x0 + u1, CL + 1 + out, z0 + w1, mat), CW - 2, CH - 1, M, (v + c + k) % 3 === 0);
    if (top) for (let i = 0; i < 3; i++) { const x = x0 + 6 + Math.floor(hash(v, c, i) * 30), y = 10 + Math.floor(hash(c, v, i + 7) * (CL - 30)); m.box(x, y, z1 - 2, x + 6, y + 4 + (i & 1) * 4, z1 - 1, M.rust); }
  }
  return m;
}
// a straddle carrier, parked: legs either side on their wheels, the beams over, the spreader raised, the cab on top
export function straddleCarrier() {
  const m = new Vox(64, 96, 128);
  const y = m.mat({ ramp: R('#e0a828'), k: 3 }), dk = m.mat({ ramp: R('#2a2c32'), k: 2 }), w = m.mat({ ramp: MAT.tyre, k: 1 }), wh = m.mat({ ramp: R('#e8e4d8'), k: 3 }), gl = m.mat({ ramp: R('#3a4a5a'), k: 2, flag: F_GLASS });
  for (const x of [0, 54]) {
    m.box(x, 0, 14, x + 10, 96, 24, y);
    for (const yy of [6, 80]) m.box(x + 1, yy, 24, x + 9, yy + 10, 110, y);
    m.box(x, 0, 104, x + 10, 96, 116, y);
    for (const yy of [12, 36, 60, 84]) m.cyl('x', 0, yy, 9, 8.5, x, x + 10, w);
  }
  m.box(0, 4, 108, 64, 14, 118, y); m.box(0, 82, 108, 64, 92, 118, y);
  m.box(42, 70, 116, 62, 94, 128, wh); m.box(44, 93, 119, 60, 94, 126, gl);
  m.box(8, 30, 60, 56, 66, 66, dk);
  return m;
}
// a container ship moored at the quay, in sections built along +x (the bow toward +x; render at heading PI/2 to run it
// north-south): part 2 the stern (the accommodation block, the bridge and its wings, the funnel), 1 a hold (hatch
// covers and a bay of boxes two to three high), 0 the bow (the forecastle, a breakwater, winches)
export function shipSection(part = 1, c = 0) {
  const L = part === 0 ? 320 : 256, B = 220, FB = 56, HT = part === 2 ? 240 : FB + 3 * 58 + 4;
  const m = new Vox(L, B, HT);
  const hull = m.mat({ ramp: R(['#2a3a5a', '#7a2a24', '#2a4a3a', '#3a3c44'][c % 4]), k: 3, shade: (x) => (Math.round(x) % 32 === 0 ? -0.5 : 0) }), boot = m.mat({ ramp: R('#a83a2e'), k: 3 });
  const deck = m.mat({ ramp: R('#5a6a5a'), k: 3 }), rail = m.mat({ ramp: R('#e8e4d8'), k: 3, flag: F_THIN }), wh = m.mat({ ramp: R('#ece8de'), k: 3 }), gl = m.mat({ ramp: R('#2a3a4a'), k: 2, flag: F_GLASS }), dk = m.mat({ ramp: MAT.metalDark, k: 2 });
  const half = (x) => (part === 0 ? (B / 2) * Math.min(1, Math.sqrt(Math.max(0, (L - x) / (L * 0.8)))) : B / 2);
  m.fill((x, y, z) => (Math.abs(y - B / 2) <= half(x) - (z < 12 ? (12 - z) * 0.5 : 0) ? (z < 8 ? boot : hull) : -1), 0, 0, 0, L, B, FB);
  m.fill((x, y) => (Math.abs(y - B / 2) <= half(x) - 5 ? deck : -1), 0, 0, FB - 3, L, B, FB);
  m.fill((x, y) => { const h = half(x); return h > 6 && Math.abs(Math.abs(y - B / 2) - (h - 2)) < 1.4 ? rail : -1; }, 0, 0, FB, L, B, FB + 7);
  const boxes = (xa, xb, tiers) => {
    const n = Math.floor((xb - xa) / 127);
    for (let j = 0; j < 4; j++) for (let s = 0; s < n; s++) for (let k = 0; k < tiers[j % tiers.length]; k++) {
      const col = CONTAINER_COLS[(c * 3 + j * 5 + s * 2 + k) % CONTAINER_COLS.length], b = m.mat({ ramp: R(col), k: 3, shade: (x, y, z) => rib(x) * 0.8 + worn(x, y + z, c + j) });
      m.box(xa + s * 127 + 1, 6 + j * 52, FB + k * 58, xa + s * 127 + 126, 6 + j * 52 + 51, FB + k * 58 + 57, b);
    }
  };
  if (part === 1) {
    m.box(2, 4, FB, L - 2, B - 4, FB + 4, dk);
    boxes(1, L - 1, [[3, 2, 3, 2], [2, 3, 3, 3], [3, 3, 2, 3], [2, 2, 3, 2]][c % 4]);
  } else if (part === 2) {
    m.box(20, 30, FB, 120, B - 30, FB + 140, wh);
    for (let z = FB + 16; z < FB + 136; z += 22) m.box(120, 40, z, 121, B - 40, z + 8, gl);
    m.box(96, 0, FB + 140, 128, B, FB + 160, wh); m.box(127, 6, FB + 146, 128, B - 6, FB + 156, gl);
    m.box(24, 20, FB + 160, 60, B - 20, FB + 164, dk);
    m.box(2, 92, FB, 30, 128, FB + 176, m.mat({ ramp: R('#2a2c34'), k: 3 })); m.box(2, 92, FB + 140, 30, 128, FB + 156, m.mat({ ramp: R(['#d8b040', '#e8e4d8', '#c8402e', '#2f7a7a'][c % 4]), k: 3 }));
    boxes(130, L - 2, [2, 2, 1, 2]);
  } else {
    m.fill((x, y) => (x > 200 && Math.abs(y - B / 2) <= half(x) - 4 ? deck : -1), 0, 0, FB, L, B, FB + 14);
    m.fill((x, y) => (Math.abs(x - 186 + Math.abs(y - B / 2) * 0.3) < 3 && Math.abs(y - B / 2) < half(x) - 6 ? wh : -1), 0, 0, FB, L, B, FB + 40);
    for (const y of [70, B - 70]) m.cyl('z', 240, y, 0, 10, FB + 14, FB + 26, dk);
    m.box(272, B / 2 - 3, FB + 14, 278, B / 2 + 3, FB + 110, wh);
    boxes(2, 170, [2, 3, 3, 2]);
  }
  return m;
}
