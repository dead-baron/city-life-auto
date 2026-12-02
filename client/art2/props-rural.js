// Art v2 country props as voxel models (voxel.js): farm (corn rows, hay, troughs, a windmill, a gate
// arch, a porch, a scarecrow), desert (saguaro, mesas, pump jacks, fuel pumps and canopy, a water
// tower, a windsock, road signs, propane, a flare stack), forest (tents, a campfire, camp chairs, a
// picnic table, a trail map board, finger posts, quarry terraces, a wind turbine) and civic pieces
// (lion statues, flagpoles, barrier arms, a helipad). Each maker returns a Vox, built along +x.
import { Vox } from './voxel.js';
import { MAT, ramp } from './palette.js';
import { F_GLASS, F_NOCAST, F_LEAF, F_THIN, hash } from './gbuf.js';

const R = (h, n = 6, k) => ramp(h, n, k);

// ---- farm ---------------------------------------------------------------------------------------------
// a block of corn: rows along x, stalks with leaves and gold tassels
export function cornField(w = 200, d = 100, seed = 1) {
  const m = new Vox(w, d, 36);
  const st = m.mat({ ramp: MAT.leaf, k: 3, flag: F_LEAF, shade: (x, y, z) => (hash(Math.round(x), Math.round(y), Math.round(z / 3)) > 0.7 ? 1 : 0) - (z < 8 ? 1 : 0) });
  const tas = m.mat({ ramp: R('#d8b040'), k: 3, flag: F_LEAF });
  for (let y = 4; y < d - 2; y += 10) for (let x = 2; x < w - 2; x += 5) {
    const h = 24 + hash(x, y, seed) * 8, jx = (hash(x, y, seed + 1) - 0.5) * 2;
    for (let z = 0; z < h; z++) m.box(x + jx, y, z, x + jx + 1.5, y + 1.5, z + 1, st);
    for (let k = 0; k < 4; k++) { const lz = 8 + k * 5, dir = (k & 1) ? 1 : -1; for (let s = 0; s < 5; s++) m.box(x + jx + dir * s * 0.6, y + dir * s, lz + s * 0.3 - (s > 3 ? 1 : 0), x + jx + dir * s * 0.6 + 1, y + dir * s + 1, lz + s * 0.3 + 1, st); }
    m.box(x + jx - 0.5, y - 0.5, h, x + jx + 2, y + 2, h + 3, tas);
  }
  return m;
}
export function hayBale(round = false) {
  const m = new Vox(24, 16, 16);
  const h = m.mat({ ramp: R('#d8b45a'), k: 3, shade: (x, y, z) => (hash(Math.round(x), Math.round(y), Math.round(z)) > 0.8 ? 0.8 : 0) + (!round && Math.round(x) % 8 === 0 ? -0.8 : 0) });
  if (round) m.cyl('y', 12, 0, 8, 8, 0, 16, h); else m.box(0, 0, 0, 24, 16, 14, h);
  return m;
}
export function trough() { const m = new Vox(36, 16, 12); const mt = m.mat({ ramp: MAT.metal, k: 3 }), w = m.mat({ ramp: R('#3a7a8a'), k: 3, flag: 2 }); m.box(0, 0, 0, 36, 16, 10, mt); m.box(2, 2, 6, 34, 14, 10, w); return m; }
export function wheelbarrow() { const m = new Vox(30, 14, 14); const b = m.mat({ ramp: R('#3a6a3a'), k: 3 }), h = m.mat({ ramp: MAT.woodDark, k: 3 }), t = m.mat({ ramp: MAT.tyre, k: 1 }); m.fill((x, y, z) => (z > 5 && z < 12 && x > 8 && x < 24 - (12 - z) * 0.3 && y > 2 && y < 12 ? b : -1)); m.box(0, 2, 8, 10, 4, 10, h); m.box(0, 10, 8, 10, 12, 10, h); m.cyl('y', 26, 0, 5, 4.5, 5, 9, t); return m; }
export function scarecrow() {
  const m = new Vox(30, 8, 56);
  const p = m.mat({ ramp: MAT.woodDark, k: 3 }), shirt = m.mat({ ramp: R('#a8442e'), k: 3 }), straw = m.mat({ ramp: R('#d8b45a'), k: 3 }), hat = m.mat({ ramp: R('#7a5a3a'), k: 3 });
  m.box(14, 3, 0, 16, 5, 50, p); m.box(2, 3, 36, 28, 5, 38, p);
  m.box(10, 2, 24, 20, 6, 40, shirt); m.box(2, 2, 34, 10, 6, 39, shirt); m.box(20, 2, 34, 28, 6, 39, shirt);
  m.ell(15, 4, 44, 4, 3.5, 4, straw); m.box(9, 0, 48, 21, 8, 49, hat); m.box(12, 2, 49, 18, 6, 54, hat);
  return m;
}
// a farm windmill: lattice tower, a bladed wheel facing south and a tail vane
export function windmill(h = 120) {
  const m = new Vox(40, 40, h + 26);
  const s = m.mat({ ramp: MAT.metal, k: 3 }), b = m.mat({ ramp: R('#d8d8d0'), k: 3 }), r = m.mat({ ramp: R('#c83a30'), k: 3 });
  for (const [x, y] of [[6, 6], [32, 6], [6, 32], [32, 32]]) for (let z = 0; z < h; z++) { const t = z / h, X = x + (20 - x) * t * 0.8, Y = y + (20 - y) * t * 0.8; m.box(X, Y, z, X + 2, Y + 2, z + 1, s); }
  for (let z = 10; z < h; z += 24) { const t = z / h, a = 6 + 14 * t * 0.8, c = 34 - 14 * t * 0.8; m.box(a, a, z, c, a + 1, z + 1, s); m.box(a, c, z, c, c + 1, z + 1, s); m.box(a, a, z, a + 1, c, z + 1, s); m.box(c, a, z, c + 1, c, z + 1, s); }
  m.fill((x, y, z) => { const dx = x - 20, dz = z - (h + 10), d = Math.hypot(dx, dz), a = Math.atan2(dz, dx); return d < 16 && d > 3 && Math.abs(y - 30) < 1.5 && Math.abs(((a * 18 / Math.PI) % 2 + 2) % 2 - 1) < 0.55 ? (d > 13 ? r : b) : -1; }, 0, 26, h - 8, 40, 34, h + 26);
  m.box(18, 10, h + 8, 22, 30, h + 12, s); m.box(19, 2, h + 4, 21, 12, h + 18, b);
  return m;
}
// a range stock tank (the desert's windmills and stock tanks: shared/world3-stocktanks.js): a round galvanized steel
// tank, its corrugated ring rusting at the foot, brim-full of water; the windmill's pipe over its rim
export function stockTank(r = 26) {
  const W = r * 2 + 6, c = W / 2, m = new Vox(W, W, 19);
  const st = m.mat({ ramp: R('#a4acb0'), k: 3, shade: (x, y, z) => (Math.round(Math.atan2(y - c, x - c) * r * 0.8) % 3 === 0 ? -0.7 : 0) + (z < 3 ? -1.1 : 0) + (hash(Math.round(x), Math.round(y), Math.round(z)) > 0.9 ? -0.6 : 0) });
  const rust = m.mat({ ramp: R('#8a5a3a'), k: 3 }), rim = m.mat({ ramp: R('#d0d6d8'), k: 3 }), wt = m.mat({ ramp: R('#3a7480'), k: 3, flag: 2 });
  const pipe = m.mat({ ramp: MAT.metal, k: 3, flag: F_THIN });
  m.cyl('z', c, c, 0, r, 0, 14, st, r - 1.6, 0);
  m.fill((x, y) => { const q = Math.hypot(x - c, y - c); return q <= r && q > r - 1.6 && hash(Math.round(x), Math.round(y), 7) > 0.55 ? rust : -1; }, 0, 0, 0, W, W, 3);
  m.cyl('z', c, c, 0, r - 1.6, 0, 12, wt);
  m.cyl('z', c, c, 14, r + 0.6, 14, 16, rim, r - 1.8, 0);
  m.box(c + r - 4, c - 1, 13, W, c + 1, 15, pipe); m.box(c + r - 4, c - 1, 10, c + r - 2, c + 1, 15, pipe);
  return m;
}
// a cattle grid where a ranch track meets the road (under its gate arch: shared/world3-stocktanks.js): steel rails
// across the way over a dark pit, in a concrete frame; built along +x (the arch's span), the track running along y
export function cattleGrid(w = 64, d = 28) {
  const m = new Vox(w, d, 3);
  const cc = m.mat({ ramp: MAT.stone, k: 3 }), st = m.mat({ ramp: MAT.metal, k: 3 }), pit = m.mat({ ramp: R('#2a2622', 4, 2), k: 1 });
  m.box(0, 0, 0, w, d, 1, pit);
  m.box(0, 0, 0, 4, d, 3, cc); m.box(w - 4, 0, 0, w, d, 3, cc); m.box(0, 0, 0, w, 2, 2, cc); m.box(0, d - 2, 0, w, d, 2, cc);
  for (let y = 3; y < d - 3; y += 4) m.box(4, y, 0, w - 4, y + 2, 2, st);
  return m;
}
// a ranch gate arch: two posts, a crossbeam, a hanging board with a cow silhouette
export function gateArch(w = 90) {
  const m = new Vox(w, 8, 66);
  const p = m.mat({ ramp: MAT.woodDark, k: 3 }), board = m.mat({ ramp: R('#c8b48a'), k: 3, shade: (x, y, z) => { const cx = x - w / 2, cz = z - 44; return (Math.abs(cx) < 9 && cz > -3 && cz < 4 && !(cz < -1 && Math.abs(Math.abs(cx) - 6) > 1.2)) || (cx > 7 && cx < 11 && cz > 0 && cz < 5) ? -3 : 0; } });
  for (const x of [0, w - 6]) m.box(x, 1, 0, x + 6, 7, 64, p);
  m.box(0, 2, 58, w, 6, 63, p);
  m.box(w / 2 - 15, 3, 36, w / 2 + 15, 5, 52, board); for (const x of [w / 2 - 12, w / 2 + 11]) m.box(x, 3.5, 52, x + 1, 4.5, 58, p);
  return m;
}
// a farmhouse porch: deck, posts, rail and a shed roof (stands in front of a facade)
export function porch(w = 120, d = 26, h = 48, color = '#ecebe4', roof = '#5c606c') {
  const m = new Vox(w, d, h + 8);
  const c = m.mat({ ramp: R(color), k: 3 }), deck = m.mat({ ramp: MAT.woodDock, k: 3 }), rf = m.mat({ ramp: R(roof), k: 3, shade: (x, y) => (Math.round(y) % 4 === 0 ? -0.6 : 0) });
  m.box(0, 0, 0, w, d, 5, deck);
  for (let x = 2; x < w; x += 28) m.box(x, d - 4, 5, x + 3, d - 1, h, c);
  m.box(w - 4, d - 4, 5, w - 1, d - 1, h, c);
  m.fill((x, y, z) => (z === 18 || z === 19 || (Math.round(x) % 4 === 0 && z > 5 && z < 18)) && y > d - 4 && y < d - 1 && !(x > w / 2 - 12 && x < w / 2 + 12) ? c : -1, 0, 0, 5, w, d, 20);
  m.fill((x, y, z) => (z >= h - 2 + (d - y) * 0.2 && z < h + 2 + (d - y) * 0.2 ? rf : -1), 0, 0, h - 4, w, d, h + 8);
  return m;
}
export function sunflowers(n = 6, seed = 1) {
  const m = new Vox(24, 10, 40);
  const st = m.mat({ ramp: MAT.leaf, k: 3, flag: F_LEAF }), pet = m.mat({ ramp: R('#f0c030'), k: 3, flag: F_LEAF }), mid = m.mat({ ramp: R('#5a3a22'), k: 2 });
  for (let i = 0; i < n; i++) { const x = 3 + hash(i, 1, seed) * 18, y = 2 + hash(i, 2, seed) * 6, h = 24 + hash(i, 3, seed) * 12; m.box(x, y, 0, x + 1, y + 1, h, st); m.fill((px, py, pz) => { const d = Math.hypot(px - x - 0.5, pz - h - 2); return Math.abs(py - y - 1.5) < 1 && d < 4.2 ? (d < 1.8 ? mid : pet) : -1; }, Math.floor(x - 5), Math.floor(y - 1), Math.floor(h - 3), Math.ceil(x + 6), Math.ceil(y + 4), Math.ceil(h + 7)); }
  return m;
}
export function woodpile() { const m = new Vox(30, 12, 16); const w = m.mat({ ramp: R('#8a5a3a'), k: 3 }), e = m.mat({ ramp: R('#d8b080'), k: 3 }); for (let r = 0; r < 3; r++) for (let i = 0; i < 6 - r; i++) { const x = 3 + i * 4.5 + r * 2.2, z = 2.5 + r * 4.2; m.cyl('y', x, 0, z, 2.3, 0, 12, w); m.cyl('y', x, 0, z, 1.6, 11, 12, e); } return m; }
export function plough() { const m = new Vox(44, 40, 14); const r = m.mat({ ramp: R('#b83a2e'), k: 3 }), s = m.mat({ ramp: MAT.metal, k: 3 }); m.box(0, 2, 8, 44, 6, 11, r); m.box(0, 34, 8, 44, 38, 11, r); m.box(40, 2, 8, 44, 38, 11, r); for (let x = 4; x < 40; x += 9) for (const y of [8, 18, 28]) m.cyl('z', x, y, 0, 3, 0, 9, s); return m; }

// ---- desert --------------------------------------------------------------------------------------------
export function saguaro(seed = 1, h = 56) {
  const m = new Vox(30, 14, h + 2);
  const g = m.mat({ ramp: R('#4a8a4a'), k: 3, shade: (x, y) => (Math.round(Math.atan2(y - 7, x - 15) * 4) % 2 ? -0.5 : 0) });
  m.ell(15, 7, h - 4, 4.2, 4.2, 4, g); m.cyl('z', 15, 7, 0, 4.2, 0, h - 4, g);
  const arms = [[-1, 0.35 + hash(seed, 1, 2) * 0.2], [1, 0.45 + hash(seed, 2, 2) * 0.2]];
  for (const [s, t] of arms) { const z0 = h * t, len = 8; for (let k = 0; k < len; k++) m.box(15 + s * (4 + k) - 2, 5, z0, 15 + s * (4 + k) + 2, 9, z0 + 4, g); const ax = 15 + s * (4 + len); m.cyl('z', ax, 7, 0, 3.2, z0, z0 + h * 0.35, g); m.ell(ax, 7, z0 + h * 0.35, 3.2, 3.2, 3, g); }
  m.smooth = 1;
  return m;
}
export function barrelCactus() { const m = new Vox(12, 12, 12); const g = m.mat({ ramp: R('#5a8a3e'), k: 3, shade: (x, y) => (Math.round(Math.atan2(y - 6, x - 6) * 4) % 2 ? -0.6 : 0) }), f = m.mat({ ramp: R('#e85a6a'), k: 3 }); m.ell(6, 6, 5, 5, 5, 5.5, g); m.box(5, 5, 10, 7, 7, 12, f); return m; }
// a mesa / butte: stacked ledges of banded red rock with a crumbling skirt of boulders
export function mesa(w = 180, d = 120, h = 90, seed = 1) {
  const m = new Vox(w, d, h);
  const rk = m.mat({ ramp: R('#b05a3a', 7, 3), k: 3, shade: (x, y, z) => (Math.round(z) % 9 < 2 ? -1 : 0) + (hash(Math.round(x / 4), Math.round(y / 4), Math.round(z / 3) + seed) - 0.5) * 1.2 + (Math.round(z) % 9 === 8 ? 0.8 : 0) });
  const cx = w / 2, cy = d / 2;
  m.fill((x, y, z) => {
    const tier = Math.floor(z / 22), shrink = 1 - tier * 0.12, a = Math.atan2(y - cy, x - cx);
    const wob = 1 + Math.sin(a * 5 + seed + tier) * 0.06 + Math.sin(a * 11 + seed * 3) * 0.04 + (hash(Math.round(a * 20), tier, seed) - 0.5) * 0.05;
    return ((x - cx) / (w / 2 * shrink * wob)) ** 2 + ((y - cy) / (d / 2 * shrink * wob)) ** 2 < 1 ? rk : -1;
  });
  m.smooth = 1;
  return m;
}
export function pumpJack(phase = 0) {
  const m = new Vox(70, 20, 60);
  const b = m.mat({ ramp: R('#3a3c44'), k: 3 }), head = m.mat({ ramp: R('#c8442e'), k: 3 }), base = m.mat({ ramp: MAT.concrete, k: 2 });
  m.box(0, 2, 0, 70, 18, 4, base);
  for (const y of [5, 13]) for (let k = 0; k < 40; k++) m.box(30 - k * 0.15, y, 4 + k, 32 - k * 0.15, y + 2, 5 + k, b);
  const tilt = Math.sin(phase * 6.28) * 0.25;
  for (let x = 4; x < 66; x++) { const z = 44 + (x - 30) * tilt; m.box(x, 8, z, x + 1, 12, z + 4, b); }
  const hz = 44 + 36 * tilt; m.fill((x, y, z) => (Math.abs(x - 64) < 6 - Math.abs(z - hz) * 0.4 && y > 6 && y < 14 && Math.abs(z - hz) < 12 ? head : -1));
  m.box(62, 9, 4, 64, 11, hz - 10, b);
  m.box(2, 4, 4, 18, 16, 16, b);
  return m;
}
export function fuelPump(color = '#c8342e', on = 0) {
  const m = new Vox(12, 10, 34);
  const b = m.mat({ ramp: R(color), k: 3 }), w = m.mat({ ramp: R('#ecebe4'), k: 3 }), s = m.mat({ ramp: R('#2a3a4a'), k: 2, emi: [140, 220, 255, 40 + on * 100] });
  m.box(0, 0, 0, 12, 10, 4, w); m.box(1, 1, 4, 11, 9, 30, b); m.box(1, 1, 30, 11, 9, 34, w); m.box(3, 9, 18, 9, 10, 26, s); m.box(10, 3, 12, 12, 5, 20, w);
  return m;
}
// A hotel's or a motel office's entrance canopy (the bake's own, statics.js addLots: until 11-26 the forecourt's white
// slab stood there): cloth in the house's colour stretched flat from the wall out over the pavement, a little crowned
// along its middle, a scalloped valance with a pale trim round the three open sides, two brass posts at the front
// corners, a warm lamp under it. Its back edge is made fast to the wall: no posts there.
export const ENTRY_COLS = ['#7a1e2a', '#1e3a5e', '#2a4a3a', '#3a2c4a', '#2a2c38'];
export function entryCanopy(w = 96, d = 34, h = 46, col = ENTRY_COLS[0], on = 0) {
  const m = new Vox(w, d, h + 6);
  const cloth = m.mat({ ramp: R(col), k: 3, shade: (x, y) => (Math.round(x) % 12 === 0 ? -0.5 : 0) - Math.abs(y / d - 0.5) * 0.5 });
  const val = m.mat({ ramp: R(col), k: 2 }), trim = m.mat({ ramp: R('#e8dcc0'), k: 4 }), brass = m.mat({ ramp: R('#b8904a'), k: 3, flag: F_THIN });
  const lamp = m.mat({ ramp: R('#f4e2b0'), k: 4, emi: [255, 214, 140, 30 + on * 190], flag: F_NOCAST });
  m.box(0, 0, h, w, d, h + 3, cloth);
  m.box(2, Math.round(d * 0.3), h + 3, w - 2, Math.round(d * 0.7), h + 4, cloth);   // (the crown along its middle)
  // the valance: down the front and the two sides, scalloped (every third tooth short), a pale trim along its foot
  const tooth = (k) => (k % 6 < 5 ? 5 : 3);
  for (let x = 0; x < w; x++) { m.box(x, d - 1, h - tooth(x), x + 1, d, h + 3, val); m.box(x, d - 1, h - tooth(x), x + 1, d, h - tooth(x) + 1, trim); }
  for (let y = 0; y < d - 1; y++) for (const x of [0, w - 1]) { m.box(x, y, h - tooth(y), x + 1, y + 1, h + 3, val); m.box(x, y, h - tooth(y), x + 1, y + 1, h - tooth(y) + 1, trim); }
  for (const x of [2, w - 4]) { m.box(x, d - 4, 0, x + 2, d - 2, h, brass); m.box(x - 1, d - 5, 0, x + 3, d - 1, 2, brass); }
  m.box(Math.round(w / 2) - 5, Math.round(d * 0.4), h - 1, Math.round(w / 2) + 5, Math.round(d * 0.6), h, lamp);
  return m;
}
// a forecourt canopy on four posts with a lit red band round the fascia
export function fuelCanopy(w = 150, d = 80, h = 52, on = 0) {
  const m = new Vox(w, d, h + 10);
  const roof = m.mat({ ramp: R('#bcbcb8'), k: 3, shade: (x, y) => (Math.round(x) % 20 === 0 || Math.round(y) % 20 === 0 ? -0.8 : 0) }), band = m.mat({ ramp: R('#d8343a'), k: 3, emi: [255, 70, 60, 40 + on * 160] }), post = m.mat({ ramp: R('#ecebe4'), k: 3 }), light = m.mat({ ramp: R('#f8f0d0'), k: 4, emi: [255, 246, 220, 30 + on * 200], flag: F_NOCAST });
  m.box(0, 0, h, w, d, h + 8, roof); m.box(0, d - 1, h + 2, w, d, h + 6, band); m.box(0, 0, h + 2, 1, d, h + 6, band); m.box(w - 1, 0, h + 2, w, d, h + 6, band);
  for (const [x, y] of [[w * 0.2, d * 0.3], [w * 0.8, d * 0.3], [w * 0.2, d * 0.75], [w * 0.8, d * 0.75]]) m.box(x - 2, y - 2, 0, x + 2, y + 2, h, post);
  for (const x of [w * 0.35, w * 0.65]) m.box(x - 6, d * 0.4, h - 1, x + 6, d * 0.6, h, light);
  return m;
}
export function waterTower(h = 90) {
  const m = new Vox(40, 40, h + 40);
  const leg = m.mat({ ramp: MAT.woodDark, k: 3 }), tank = m.mat({ ramp: R('#8a6a4a'), k: 3, shade: (x, y, z) => (Math.round(z) % 6 === 0 ? -0.8 : 0) }), cap = m.mat({ ramp: R('#5a5a60'), k: 3 });
  for (const [x, y] of [[6, 6], [32, 6], [6, 32], [32, 32]]) m.box(x, y, 0, x + 3, y + 3, h, leg);
  for (const z of [h * 0.35, h * 0.7]) { m.box(6, 6, z, 35, 8, z + 2, leg); m.box(6, 32, z, 35, 34, z + 2, leg); m.box(6, 6, z, 8, 35, z + 2, leg); m.box(32, 6, z, 34, 35, z + 2, leg); }
  m.cyl('z', 20, 20, 0, 18, h, h + 28, tank);
  m.fill((x, y, z) => (Math.hypot(x - 20, y - 20) < 19 - (z - h - 28) * 1.6 ? cap : -1), 0, 0, h + 28, 40, 40, h + 40);
  return m;
}
// a high-wing single-engine light plane parked on its gear (nose along +x): white with a coloured cheat line,
// cabin windows under the wing, struts, a fin with a stripe, a two-blade prop (a grey blur)
export function lightPlane(col = '#c83a30') {
  const S = 1.3, m = new Vox(Math.ceil(66 * S), Math.ceil(86 * S), Math.ceil(30 * S)), cy = 43 * S;
  const body = m.mat({ ramp: R('#ecebe4'), k: 3 }), stripe = m.mat({ ramp: R(col), k: 3 }), glass = m.mat({ ramp: R('#2a3a4a'), k: 2, flag: F_GLASS, gloss: 0.6 });
  const dark = m.mat({ ramp: MAT.tyre, k: 2 }), metal = m.mat({ ramp: MAT.metal, k: 2, flag: F_THIN }), prop = m.mat({ ramp: R('#5a5e66'), k: 2, flag: F_NOCAST });
  const box = (x0, y0, z0, x1, y1, z1, mt) => m.box(x0 * S, y0 * S, z0 * S, x1 * S, y1 * S, z1 * S, mt);
  // the fuselage: round in section, thin at the tail, a blunt nose (u, v, w: the unscaled model's coordinates)
  m.fill((X, Y, Z) => {
    const x = X / S, y = Y / S, z = Z / S, c = 43;
    const t = x < 22 ? 0.35 + (x - 4) / 18 * 0.65 : x > 54 ? 1 - (x - 54) / 9 * 0.45 : 1;
    if (x < 4 || x > 63 || t <= 0) return -1;
    const zc = x < 22 ? 14 + (22 - x) * 0.18 : 14, ry = 5.4 * t, rz = 6 * t;
    if (((y - c) / ry) ** 2 + ((z - zc) / rz) ** 2 > 1) return -1;
    if (x > 30 && x < 47 && z > zc + 0.5 && z < zc + 5 && Math.abs(y - c) > ry * 0.55) return glass;   // the cabin windows
    if (x > 44 && x < 50 && z > zc + 2 && Math.abs(y - c) < ry * 0.7) return glass;                       // the windscreen
    return Math.abs(z - (zc - 1)) < 0.9 && x > 8 ? stripe : body;
  }, 0, Math.floor(30 * S), Math.floor(4 * S), Math.ceil(66 * S), Math.ceil(56 * S), Math.ceil(26 * S));
  // the high wing across the cabin roof, coloured tips
  for (let y = 0; y < 86; y++) box(32, y, 20, 45, y + 1, 22, Math.abs(y - 43) > 36 ? stripe : body);
  // struts from the belly to under the wing
  for (const s of [-1, 1]) for (let k = 0; k <= 20; k++) box(38, 43 + s * (5 + k), 9 + k * 0.55, 40, 43 + s * (5 + k) + 1, 10 + k * 0.55, metal);
  // the tail: a stabiliser and a fin with a stripe
  box(3, 30, 16, 12, 56, 17.5, body);
  m.fill((X, Y, Z) => { const x = X / S, y = Y / S, z = Z / S; return y > 42 && y < 44 && z > 16 && z < 16 + (x - 2) * 1.2 && x < 15 && z < 30 ? (z > 23 && z < 26 ? stripe : body) : -1; }, Math.floor(2 * S), Math.floor(42 * S), Math.floor(16 * S), Math.ceil(15 * S), Math.ceil(44 * S), Math.ceil(30 * S));
  // the gear: two mains on legs, a nose wheel; the spinner and the prop's blur
  for (const s of [-1, 1]) { box(39, 43 + s * 4, 4, 41, 43 + s * 9, 9, metal); m.cyl('y', 40 * S, 0, 3 * S, 3 * S, (43 + s * 9 - 1) * S, (43 + s * 9 + 2) * S, dark); }
  box(55, 42.5, 3, 56, 43.5, 9, metal); m.cyl('y', 55.5 * S, 0, 2.6 * S, 2.6 * S, 42 * S, 44 * S, dark);
  m.ell(63 * S, cy, 14 * S, 2.5 * S, 2 * S, 2 * S, stripe);
  m.fill((x, y, z) => (Math.hypot(y - cy, z - 14 * S) < 11 * S && Math.abs(Math.atan2(z - 14 * S, y - cy) % Math.PI) < 0.5 ? prop : -1), Math.floor(64 * S), Math.floor(cy - 12 * S), 0, Math.ceil(65 * S), Math.ceil(cy + 12 * S), Math.ceil(30 * S));
  return m;
}
export function windsock(bare) { if (bare) { const m = new Vox(6, 6, 48), p = m.mat({ ramp: MAT.metal, k: 3 }); m.box(2, 2, 0, 4, 4, 46, p); m.box(1, 1, 38, 5, 5, 39, p); m.box(1, 1, 45, 5, 5, 46, p); return m; }   /* (12-01: the pole and the sock's hoop alone - the sock flies live, liveart.js FLAGS.sock) */
  const m = new Vox(30, 6, 48); const p = m.mat({ ramp: MAT.metal, k: 3 }), a = m.mat({ ramp: R('#e8642a'), k: 3 }), w = m.mat({ ramp: R('#ecebe4'), k: 3 }); m.box(2, 2, 0, 4, 4, 46, p); for (let k = 0; k < 24; k++) { const r = 4 - k * 0.12; m.fill((x, y, z) => (Math.hypot(y - 3, z - (42 - k * 0.3)) < r && Math.abs(x - 4 - k) < 0.6 ? (Math.floor(k / 5) % 2 ? w : a) : -1), 4 + k, 0, 30, 5 + k, 6, 48); } return m; }
// a road sign on two posts: 'arrow' (green with a white arrow) or 'curve' (yellow diamond)
export function roadSign(kind = 'arrow') {
  if (kind === 'curve') { const m = new Vox(18, 4, 44); const p = m.mat({ ramp: MAT.metal, k: 2, flag: F_THIN }), y = m.mat({ ramp: R('#e8c030'), k: 3, flag: F_THIN, shade: (x, yy, z) => (Math.abs(Math.sin((z - 34) * 0.5) * 3 - (x - 9)) < 1.2 ? -3 : 0) }); m.box(8, 1, 0, 10, 3, 30, p); m.fill((x, yy, z) => (Math.abs(x - 9) + Math.abs(z - 34) < 9 && yy > 1 && yy < 3 ? y : -1)); return m; }
  const m = new Vox(50, 4, 52);
  const p = m.mat({ ramp: MAT.metal, k: 2, flag: F_THIN }), g = m.mat({ ramp: R('#2e7a4e'), k: 3, flag: F_THIN, shade: (x, y, z) => { const ax = x - 25, az = z - 40; return (Math.abs(az) < 1.5 && ax > -10 && ax < 8) || (ax >= 4 && Math.abs(az) < 10 - ax * 0.8 && ax < 12) ? 3 : 0; } });
  m.box(6, 1, 0, 8, 3, 30, p); m.box(42, 1, 0, 44, 3, 30, p); m.box(0, 1, 30, 50, 3, 52, g);
  return m;
}
export function propaneTank() { const m = new Vox(60, 24, 30); const t = m.mat({ ramp: R('#ecebe4'), k: 3 }), l = m.mat({ ramp: MAT.metalDark, k: 2 }); m.cyl('x', 0, 12, 16, 11, 8, 52, t); m.ell(8, 12, 16, 8, 11, 11, t); m.ell(52, 12, 16, 8, 11, 11, t); for (const x of [14, 46]) m.box(x, 6, 0, x + 3, 18, 6, l); return m; }
export function flareStack(on = 1) { const m = new Vox(14, 14, 90); const p = m.mat({ ramp: MAT.metalDark, k: 3, flag: F_THIN }), f = m.mat({ ramp: R('#f8b040', 5, 3), k: 4, emi: [255, 160, 60, 255 * on], flag: F_NOCAST }); m.cyl('z', 7, 7, 0, 2.6, 0, 76, p); m.box(1, 1, 0, 13, 13, 4, p); if (on) m.fill((x, y, z) => (Math.hypot(x - 7, y - 7) < 3.2 - (z - 76) * 0.2 + Math.sin(z) * 0.5 ? f : -1), 0, 0, 76, 14, 14, 90); return m; }

// ---- forest --------------------------------------------------------------------------------------------
export function tent(color = '#e0702e') {
  const m = new Vox(40, 34, 28);
  const t = m.mat({ ramp: R(color), k: 3 }), d = m.mat({ ramp: R(color), k: 1 }), pole = m.mat({ ramp: MAT.metalDark, k: 2 });
  m.fill((x, y, z) => { const ny = Math.abs(y - 17) / 17, nx = Math.abs(x - 20) / 20; const top = 26 * (1 - Math.max(nx * 0.7, ny)); return z < top ? ((y > 30 && Math.abs(x - 20) < 6 - z * 0.15) ? d : t) : -1; });
  m.box(19, 16, 26, 21, 18, 28, pole);
  m.smooth = 1;
  return m;
}
// a campfire: a ring of stones, logs and flames (lit), with smoke wisps
export function campfire(on = 1) {
  const m = new Vox(28, 28, 26);
  const st = m.mat({ ramp: R('#8a8478'), k: 3 }), lg = m.mat({ ramp: R('#5a3a22'), k: 3 }), ash = m.mat({ ramp: R('#3a3634'), k: 2 });
  const fl = m.mat({ ramp: R('#f8a030', 5, 3), k: 4, emi: [255, 150, 50, 255 * on], flag: F_NOCAST }), core = m.mat({ ramp: R('#fff0a0', 5, 3), k: 4, emi: [255, 230, 140, 255 * on], flag: F_NOCAST });
  for (let a = 0; a < 6.28; a += 0.5) m.ell(14 + Math.cos(a) * 11, 14 + Math.sin(a) * 11, 2, 2.6, 2.6, 2.4, st);
  m.fill((x, y, z) => (Math.hypot(x - 14, y - 14) < 8 && z < 1.5 ? ash : -1));
  for (const a of [0.3, 1.9, 3.5, 5.0]) for (let k = 0; k < 9; k++) m.box(14 + Math.cos(a) * (8 - k), 14 + Math.sin(a) * (8 - k), 1 + k * 0.5, 15.5 + Math.cos(a) * (8 - k), 15.5 + Math.sin(a) * (8 - k), 2.5 + k * 0.5, lg);
  if (on) m.fill((x, y, z) => { const d = Math.hypot(x - 14, y - 14), top = 18 - d * 2.2 + Math.sin(x * 1.3 + y) * 3; return z > 3 && z < top ? (d < 2.4 && z < top - 4 ? core : fl) : -1; }, 6, 6, 3, 22, 22, 26);
  return m;
}
export function campChair(color = '#2e6a3e') { const m = new Vox(12, 12, 20); const c = m.mat({ ramp: R(color), k: 3 }), f = m.mat({ ramp: MAT.metalDark, k: 2 }); m.box(1, 1, 7, 11, 11, 9, c); m.box(1, 1, 9, 11, 3, 20, c); for (const [x, y] of [[1, 1], [10, 1], [1, 10], [10, 10]]) m.box(x, y, 0, x + 1, y + 1, 8, f); m.box(0, 1, 11, 1, 11, 12, f); m.box(11, 1, 11, 12, 11, 12, f); return m; }
export function picnicTable() { const m = new Vox(44, 36, 18); const w = m.mat({ ramp: MAT.woodDock, k: 3, shade: (x, y) => (Math.round(y) % 5 === 0 ? -0.7 : 0) }); m.box(0, 10, 15, 44, 26, 17, w); for (const y of [2, 28]) m.box(2, y, 8, 42, y + 6, 10, w); for (const x of [6, 36]) { for (let k = 0; k < 15; k++) { m.box(x, 10 - k * 0.6, k, x + 2, 12 - k * 0.6, k + 1, w); m.box(x, 24 + k * 0.6, k, x + 2, 26 + k * 0.6, k + 1, w); } } return m; }
// a trail map board under a little roof, on two log posts
export function mapBoard() {
  const m = new Vox(46, 10, 46);
  const p = m.mat({ ramp: R('#6a4a30'), k: 3 }), map = m.mat({ ramp: R('#c8c09a'), k: 3, shade: (x, y, z) => (hash(Math.round(x / 3), Math.round(z / 3), 7) > 0.7 ? -1.2 : hash(Math.round(x / 2), Math.round(z / 2), 9) > 0.85 ? 1 : 0) + (Math.abs(Math.sin(x * 0.3) * 4 - (z - 28)) < 1 ? -2.5 : 0) }), rf = m.mat({ ramp: R('#4a3a2a'), k: 3 });
  for (const x of [2, 40]) m.box(x, 3, 0, x + 4, 7, 42, p);
  m.box(4, 4, 16, 42, 6, 38, p); m.box(6, 6, 18, 40, 7, 36, map);
  m.fill((x, y, z) => (z >= 40 + (5 - Math.abs(y - 5)) * 0.6 && z < 43 + (5 - Math.abs(y - 5)) * 0.6 ? rf : -1), 0, 0, 38, 46, 10, 46);
  return m;
}
// a finger post with two pointing boards
export function fingerPost() { const m = new Vox(30, 6, 44); const p = m.mat({ ramp: R('#6a4a30'), k: 3, flag: F_THIN }), b = m.mat({ ramp: R('#a8865a'), k: 3, flag: F_THIN }); m.box(13, 2, 0, 17, 6, 44, p); m.fill((x, y, z) => (y > 2 && y < 5 && ((z > 34 && z < 40 && x > 3 && x < 17 + 10 && !(x > 24 && Math.abs(z - 37) > 27 - x)) || (z > 25 && z < 31 && x > 2 && x < 27 && !(x < 6 && Math.abs(z - 28) > x - 3))) ? b : -1)); return m; }
// a quarry terrace: a bench of grey rock with a broken face and a gravel top (w along x, h tall)
export function terrace(w = 300, d = 60, h = 40, seed = 1) {
  const m = new Vox(w, d, h);
  const rk = m.mat({ ramp: R('#8a8680', 7, 3), k: 3, shade: (x, y, z) => (hash(Math.round(x / 5), Math.round(z / 4), seed) - 0.5) * 1.6 + (Math.round(z) % 10 < 1 ? -0.8 : 0) });
  const top = m.mat({ ramp: R('#a8a296'), k: 3, shade: (x, y) => (hash(Math.round(x), Math.round(y), seed) > 0.85 ? 0.8 : 0) });
  m.fill((x, y, z) => { const lip = d - 3 - (hash(Math.round(x / 6), Math.round(z / 6), seed + 1)) * 5; return y < lip ? (z > h - 2 ? top : rk) : -1; });
  return m;
}
// a wind turbine: tower, nacelle and three blades turning in the plane facing south
export function windTurbine(h = 260, r = 80, angle = 0.3) {
  const m = new Vox(r * 2 + 8, 24, h + r + 6);
  const w = m.mat({ ramp: R('#ecebe8'), k: 3, flag: F_THIN }), cx = r + 4;
  m.fill((x, y, z) => (Math.hypot(x - cx, y - 12) < 4.5 - z / h * 2 && z < h ? w : -1), 0, 0, 0, r * 2 + 8, 24, h);
  m.box(cx - 5, 4, h - 3, cx + 5, 22, h + 6, w);
  for (let b = 0; b < 3; b++) { const a = angle + b * 2.094; for (let k = 4; k < r; k++) { const x = cx + Math.cos(a) * k, z = h + 2 + Math.sin(a) * k, t = 2.6 - k / r * 1.8; m.box(x - t, 21, z - t * 0.6, x + t, 23, z + t * 0.6, w); } }
  m.cyl('y', cx, 0, h + 2, 4, 21, 24, w);
  return m;
}

// ---- civic ---------------------------------------------------------------------------------------------
export function lionStatue() {
  const m = new Vox(18, 30, 34);
  const st = m.mat({ ramp: R('#c8c0b0'), k: 3 }), pl = m.mat({ ramp: R('#b8b0a0'), k: 3 });
  m.box(0, 0, 0, 18, 30, 12, pl);
  m.ell(9, 12, 18, 6, 10, 6, st); m.ell(9, 22, 26, 7, 6, 7, st); m.ell(9, 25, 22, 4, 4, 4, st);
  for (const x of [4, 12]) m.box(x, 22, 12, x + 3, 28, 18, st);
  m.smooth = 1;
  return m;
}
// a flagpole with a flag streaming east: 'stars' (a stars-and-stripes style flag) or a hex colour; none: the bare pole
// (the game's: its flag is drawn live, in the wind - game/liveart.js)
export function flagpole(h = 110, flag = 'stars') {
  const m = new Vox(46, 8, h + 4);
  const p = m.mat({ ramp: MAT.chrome, k: 3, flag: F_THIN }), red = m.mat({ ramp: R('#c8343a'), k: 3, flag: F_THIN }), white = m.mat({ ramp: R('#f0eee8'), k: 3, flag: F_THIN }), blue = m.mat({ ramp: R(flag === 'stars' ? '#2a3a7a' : flag || '#2a3a7a'), k: 3, flag: F_THIN });
  m.box(2, 3, 0, 4, 5, h, p); m.ell(3, 4, h + 1, 2, 2, 2, p);
  if (flag) m.fill((x, y, z) => { const fx = x - 4, fz = h - 2 - z + Math.sin(fx * 0.25) * 1.2; if (fx < 0 || fx > 40 || fz < 0 || fz > 24 || Math.abs(y - 4) > 0.8) return -1; if (flag !== 'stars') return blue; if (fx < 16 && fz < 13) return (Math.round(fx) % 3 === 1 && Math.round(fz) % 3 === 1) ? white : blue; return Math.floor(fz / 2) % 2 ? white : red; }, 0, 0, h - 30, 46, 8, h);
  return m;
}
export function barrierArm(len = 70, open = false) {
  const m = new Vox(len + 10, 10, open ? len + 20 : 30);
  const b = m.mat({ ramp: R('#e8c030'), k: 3 }), a = m.mat({ ramp: R('#f0eee8'), k: 3, shade: (x, y, z) => (Math.floor((open ? z : x) / 8) % 2 ? -3 : 0) });
  m.box(0, 1, 0, 10, 9, 24, b);
  if (open) m.box(4, 4, 24, 7, 7, len + 18, a); else m.box(10, 4, 18, len + 10, 7, 22, a);
  return m;
}
export function helipad(r = 40) {
  const m = new Vox(r * 2 + 2, r * 2 + 2, 3);
  const c = r + 1, base = m.mat({ ramp: R('#5a5e66'), k: 3 }), y = m.mat({ ramp: R('#e8c030'), k: 3 }), w = m.mat({ ramp: R('#f0eee8'), k: 4 });
  m.fill((x, yy, z) => { const d = Math.hypot(x - c, yy - c); if (d > r) return -1; if (Math.abs(d - (r - 4)) < 1.5) return y; const hx = x - c, hy = yy - c; if ((Math.abs(Math.abs(hx) - 9) < 2.5 && Math.abs(hy) < 14) || (Math.abs(hy) < 2 && Math.abs(hx) < 9)) return w; return base; });
  return m;
}

// ---- vineyard ---------------------------------------------------------------------------------------
// a row of grapevines on a trellis (len along x): weathered posts every 40 px with two wires, gnarled trunks every
// 16 px, the leafy canopy trained along the wires (lumpy, swaying in the wind) and bunches of grapes hanging
// under it on both sides - dark purple, or pale green for white wine (kind 1); autumn turns the leaves (k 1)
export function vineRow(len = 160, seed = 1, kind = 0, autumn = 0) {
  const m = new Vox(len, 20, 34);
  const post = m.mat({ ramp: R('#6a5644'), k: 3, flag: F_THIN }), wire = m.mat({ ramp: R('#a8acae'), k: 3, flag: F_NOCAST | F_THIN }), trunk = m.mat({ ramp: R('#5a4232'), k: 3 });
  const lv = autumn ? [R('#b8862e'), R('#9a5a2a'), R('#c8a040')] : [R('#5f7f2c'), R('#4f7028'), R('#7a9234')];
  const leaves = lv.map((rp, i) => m.mat({ ramp: rp, k: 3, flag: F_LEAF, shade: (x, y, z) => (hash(Math.round(x / 2), Math.round(z / 2) + i * 31, seed + 5) - 0.5) * 1.3 + (z > 22 ? 0.5 : 0) }));
  const grape = m.mat({ ramp: kind ? R('#a8b450') : R('#4a2a58'), k: 3, shade: (x, y, z) => (Math.round(x + z) % 2 ? -0.5 : 0.3) });
  for (let x = 1; x < len - 1; x += 40) m.box(x, 9, 0, x + (x === 1 ? 3 : 2), 11, 31, post);
  m.box(len - 3, 9, 0, len, 11, 31, post);
  for (const z of [16, 26]) m.box(0, 9.5, z, len, 10.5, z + 0.6, wire);
  for (let x = 6; x < len - 4; x += 16) { const j = (hash(x, 1, seed) - 0.5) * 3; for (let z = 0; z < 15; z++) m.box(x + Math.sin(z * 0.6 + x) * 0.8 + j * (z / 15), 9, z, x + 2 + Math.sin(z * 0.6 + x) * 0.8 + j * (z / 15), 11, z + 1, trunk); }
  // the canopy: a lumpy hedge along the wires
  m.fill((x, y, z) => {
    const n = hash(Math.round(x / 3), Math.round(z / 3), seed) + hash(Math.round(x / 7), 9, seed + 1) * 0.6, half = 5.2 + n * 1.8 - Math.max(0, z - 28) * 0.8, top = 30 + n * 2.4, bot = 13 - n * 1.8;
    if (Math.abs(y - 10) > half || z < bot || z > top || x < 2 || x > len - 2) return -1;
    if (Math.abs(y - 10) > half - 1 && hash(Math.round(x), Math.round(z), seed + 2) > 0.7) return -1;   // (ragged edges)
    return leaves[Math.floor(hash(Math.round(x / 5), Math.round(z / 4), seed + 3) * 3)];
  }, 0, 0, 9, len, 20, 34);
  // the bunches, under the canopy's edge on both sides
  for (let x = 5; x < len - 5; x += 6 + Math.floor(hash(x, 2, seed) * 5)) for (const y of [3.4, 16.6]) if (hash(x, y, seed + 4) > 0.2) {
    const h = 3.5 + hash(x, y, seed + 6) * 3;
    m.fill((X, Y, Z) => { const t = (15 - Z) / h; return t >= 0 && t <= 1 && Math.hypot(X - x, (Y - y) * 1.2) < 2.1 * (1 - t * 0.6) ? grape : -1; }, x - 3, Math.floor(y - 3), 9, x + 3, Math.ceil(y + 3), 16);
  }
  return m;
}
// a stone winery (the ridge along x, the front facing +y): honey-coloured limestone walls laid in courses with
// paler quoins, a terracotta tile roof, a big arched oak door in the middle of the front, arched windows either
// side (lit at night) and small shuttered windows above, a bell tower at the east end with an open arch and a
// tiled pyramid roof, a vine climbing the front, barrels by the door
export function winery(on = 0.6) {
  const w = 264, d = 112, H = 64, tw = 40, TH = 118, m = new Vox(w + 12, d + 20, TH + 28);
  const stone = m.mat({ ramp: R('#c8a878'), k: 3, shade: (x, y, z) => { const row = Math.floor(z / 5), off = row % 2 ? 4 : 0, cell = Math.floor((x + y + off) / 9); return (Math.round(z) % 5 === 0 || Math.round(x + y + off) % 9 === 0 ? -1.1 : 0) + (hash(cell, row, 71) - 0.5) * 0.8 + (z < 4 ? -0.4 : 0); } });
  const quoin = m.mat({ ramp: R('#e2cfa6'), k: 3, shade: (x, y, z) => (Math.round(z) % 6 === 0 ? -0.9 : 0) });
  const tile = m.mat({ ramp: R('#b45a3a'), k: 3, shade: (x, y, z) => (Math.round(z * 1.4) % 3 === 0 ? -0.9 : 0.2) + (Math.round(x) % 6 === 0 ? -0.35 : 0) + (hash(Math.round(x / 6), Math.round(z), 72) - 0.5) * 0.5 });
  const oak = m.mat({ ramp: R('#6a4228'), k: 3, shade: (x) => (Math.round(x) % 4 === 0 ? -0.9 : 0) }), iron = m.mat({ ramp: R('#2a2a2c'), k: 2 });
  const glass = m.mat({ ramp: R('#f0c878', 5, 3), k: 4, emi: [255, 196, 120, Math.round(220 * on)], flag: F_NOCAST }), dark = m.mat({ ramp: R('#2a2420'), k: 1 });
  const shut = m.mat({ ramp: R('#5a7a5a'), k: 3, shade: (x, y, z) => (Math.round(z) % 2 ? -0.6 : 0) }), vine = m.mat({ ramp: R('#5a7a2e'), k: 3, flag: F_LEAF }), sill = m.mat({ ramp: R('#e8dcc0'), k: 3 });
  const x0 = 6, y0 = 6, x1 = x0 + w, y1 = y0 + d, cy = (y0 + y1) / 2;
  m.box(x0, y0, 0, x1, y1, H, stone);
  for (const [a, b] of [[x0, y1 - 4], [x1 - 4, y1 - 4], [x0, y0], [x1 - 4, y0]]) m.box(a, b, 0, a + 4, b + 4, H, quoin);
  // the roof: a gable along x, overhanging, tiles in courses; the ridge capped
  m.fill((x, y, z) => { const top = H + 30 - Math.abs(y - cy) * 0.62; return z >= top - 3 && z < top ? tile : -1; }, x0 - 4, y0 - 5, H - 2, x1 + 4, y1 + 5, H + 32);
  m.fill((x, y, z) => (Math.abs(y - cy) * 0.62 + (z - H) < 30 && z >= H ? stone : -1), x0, y0 + 1, H, x0 + 4, y1 - 1, H + 30);
  m.fill((x, y, z) => (Math.abs(y - cy) * 0.62 + (z - H) < 30 && z >= H ? stone : -1), x1 - 4, y0 + 1, H, x1, y1 - 1, H + 30);
  // the front: the arched door in the middle, arched windows either side, small shuttered windows above
  const arch = (cx, hw, top, z0 = 0) => (x, z) => z >= z0 && (z < top - hw ? Math.abs(x - cx) < hw : Math.hypot(x - cx, z - (top - hw)) < hw);
  const door = arch(x0 + w / 2, 15, 44);
  m.fill((x, y, z) => (door(x, z) ? (Math.hypot(x - (x0 + w / 2), z - 29) > 13.5 && z > 29 ? quoin : (Math.round(x) % 6 === 0 && z % 9 < 1 ? iron : oak)) : -1), x0 + w / 2 - 16, y1 - 1, 0, x0 + w / 2 + 16, y1 + 1, 46);
  for (const cx of [x0 + 32, x0 + 70, x0 + 108, x1 - 108, x1 - 70, x1 - 32]) {
    const win = arch(cx, 8, 36, 12);
    m.fill((x, y, z) => (win(x, z) ? (Math.round(x - cx) === 0 || Math.round(z) === 24 ? dark : glass) : -1), cx - 8, y1 - 1, 12, cx + 8, y1 + 0.5, 37);
    m.box(cx - 9, y1 - 1, 11, cx + 9, y1 + 2, 12.5, sill);
    m.box(cx - 5, y1 - 1, 44, cx + 5, y1 + 0.5, 53, glass); m.box(cx - 10, y1 - 1, 44, cx - 5, y1 + 1, 53, shut); m.box(cx + 5, y1 - 1, 44, cx + 10, y1 + 1, 53, shut);
  }
  // a vine climbing the front by the door, along under the eaves
  m.fill((x, y, z) => { const n = hash(Math.round(x / 2), Math.round(z / 2), 73); return (Math.abs(x - (x0 + w / 2 - 22)) < 2.5 + n * 2 && z < 50) || (z > 50 && z < 55 + n * 3 && x > x0 + 50 && x < x1 - 50 && n > 0.25) ? vine : -1; }, x0 + 40, y1, 0, x1 - 40, y1 + 3, 58);
  // the bell tower at the east end, rising from the ridge: an open arch with the bell, a tiled pyramid roof
  const tx0 = x1 - tw - 8, ty0 = cy - tw / 2;
  m.box(tx0, ty0, 0, tx0 + tw, ty0 + tw, TH, stone);
  for (const [a, b] of [[tx0, ty0], [tx0 + tw - 4, ty0], [tx0, ty0 + tw - 4], [tx0 + tw - 4, ty0 + tw - 4]]) m.box(a, b, H, a + 4, b + 4, TH, quoin);
  const belfry = arch(tx0 + tw / 2, 8, TH - 6, TH - 30);
  m.fill((x, y, z) => (belfry(x, z) ? dark : -1), tx0 + 4, ty0 - 1, TH - 30, tx0 + tw - 4, ty0 + tw + 1, TH - 5);
  m.fill((x, y, z) => (belfry(y + tx0 - ty0, z) ? dark : -1), tx0 - 1, ty0 + 4, TH - 30, tx0 + tw + 1, ty0 + tw - 4, TH - 5);
  m.ell(tx0 + tw / 2, ty0 + tw / 2, TH - 18, 5, 5, 6, m.mat({ ramp: R('#b08a3a'), k: 4 }));
  m.fill((x, y, z) => { const t = (z - TH) / 22, r = (tw / 2 + 3) * (1 - t); return t >= 0 && Math.abs(x - (tx0 + tw / 2)) < r && Math.abs(y - (ty0 + tw / 2)) < r ? tile : -1; }, tx0 - 4, ty0 - 4, TH, tx0 + tw + 4, ty0 + tw + 4, TH + 24);
  return m;
}
// oak wine barrels on a cradle: two below, one on top, lying along x, iron hoops
export function wineBarrels() {
  const m = new Vox(22, 30, 26), oak = m.mat({ ramp: R('#8a5a34'), k: 3, shade: (x, y, z) => (Math.round(Math.atan2(z - 8, y - 8) * 6) % 2 ? -0.5 : 0.2) }), hoop = m.mat({ ramp: R('#3a3a3c'), k: 2 }), cr = m.mat({ ramp: R('#5a4232'), k: 3 }), end = m.mat({ ramp: R('#a8784a'), k: 3 });
  m.box(1, 2, 0, 21, 28, 3, cr);
  for (const [cy, cz] of [[8, 9], [22, 9], [15, 20]]) {
    m.fill((x, y, z) => { const r = 6.4 - Math.abs(x - 11) * 0.06 + (1 - Math.abs(x - 11) / 11) * 0.6; return Math.hypot(y - cy, z - cz) < r ? (x < 2.5 || x > 19.5 ? end : (Math.abs(x - 4) < 0.8 || Math.abs(x - 18) < 0.8 || Math.abs(x - 8) < 0.5 || Math.abs(x - 14) < 0.5 ? hoop : oak)) : -1; }, 1, cy - 8, cz - 8, 21, cy + 8, cz + 8);
  }
  return m;
}

// ---- hot-air balloons -------------------------------------------------------------------------------------
const BALLOON_PALS = [['#d8342e', '#f08a2a', '#f0c830', '#4aa84a', '#2f7ac8', '#7a4ab8'], ['#d8342e', '#f2f0ea'], ['#2f5ab8', '#f0c830'], ['#1e8a7a', '#f2ece0', '#e86a2a']];
// a hot-air balloon standing on its basket (or aloft, raised by the caller): the envelope a teardrop of coloured
// gores with a band round its widest part, the dark skirt at the throat, ropes down to a wicker basket, the
// burner frame over it (its flame lit when burn > 0)
export function hotAirBalloon(pal = 0, burn = 1) {
  const S = 1.75, W = Math.round(88 * S), m = new Vox(W, W, Math.round(152 * S)), cx = W / 2, cy = W / 2, P = BALLOON_PALS[pal % BALLOON_PALS.length];
  const gores = P.map((c) => m.mat({ ramp: R(c), k: 3, shade: (x, y, z) => (Math.round(z) % 9 === 0 ? -0.35 : 0) }));
  const band = m.mat({ ramp: R(P.length > 2 ? '#f2f0ea' : P[1] === '#f2f0ea' ? '#2a3a7a' : '#f2f0ea'), k: 3 });
  const skirt = m.mat({ ramp: R('#3a3438'), k: 2 }), rope = m.mat({ ramp: R('#5a4a3a'), k: 2, flag: F_NOCAST | F_THIN }), wick = m.mat({ ramp: R('#a8804a'), k: 3, shade: (x, y, z) => ((Math.round(x + z) % 3 === 0) ? -0.8 : 0.2) });
  const rim = m.mat({ ramp: R('#5a3a24'), k: 3 }), steel = m.mat({ ramp: R('#9aa0a6'), k: 3 }), flame = m.mat({ ramp: R('#ffd070', 5, 3), k: 4, emi: [255, 190, 90, Math.round(255 * burn)], flag: F_NOCAST });
  const ZC = 104 * S, RC = 40 * S, ZT = 50 * S, RT = 9 * S, BK = 8 * 1.2, BH = 13 * 1.2;
  const rad = (z) => z >= ZC ? Math.sqrt(Math.max(0, RC * RC - (z - ZC) * (z - ZC))) : RT + (RC - RT) * Math.pow(Math.max(0, (z - ZT) / (ZC - ZT)), 0.7);
  m.fill((x, y, z) => {
    if (z < ZT) return -1;
    const r = rad(z), d = Math.hypot(x - cx, y - cy);
    if (d > r || d < r - 3) return -1;   // (a shell)
    if (Math.abs(z - (ZC - 10)) < 3.5) return band;
    const a = Math.atan2(y - cy, x - cx), k = Math.floor((a + Math.PI) / (Math.PI * 2) * 14);
    return gores[k % gores.length];
  }, 0, 0, Math.floor(ZT), W, W, Math.ceil(ZC + RC + 1));
  m.fill((x, y, z) => (Math.hypot(x - cx, y - cy) < rad(z) - 0.5 && z > ZC + RC - 8 ? gores[0] : -1), cx - 26, cy - 26, Math.floor(ZC + RC - 10), cx + 26, cy + 26, Math.ceil(ZC + RC + 1));   // (the crown cap)
  m.fill((x, y, z) => { const d = Math.hypot(x - cx, y - cy); return z >= ZT - 9 && z < ZT + 2 && d < RT + 1.5 && d > RT - 2.5 ? skirt : -1; }, cx - 20, cy - 20, Math.floor(ZT - 9), cx + 20, cy + 20, Math.ceil(ZT + 2));
  // the basket and its burner
  m.box(cx - BK, cy - BK, 0, cx + BK, cy + BK, BH, wick); m.box(cx - BK - 0.5, cy - BK - 0.5, BH - 1, cx + BK + 0.5, cy + BK + 0.5, BH + 1, rim);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const ax = cx + sx * (BK - 1), ay = cy + sy * (BK - 1), bx = cx + sx * RT * 0.8, by = cy + sy * RT * 0.8;
    for (let k = 0; k <= 60; k++) { const t = k / 60, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = BH + 1 + t * (ZT - 10 - BH); m.box(x - 0.4, y - 0.4, z, x + 0.4, y + 0.4, z + 1, rope); }
  }
  const BZ = BH + 12;
  m.box(cx - 7, cy - 7, BZ, cx + 7, cy + 7, BZ + 2, steel); m.box(cx - 3.5, cy - 3.5, BZ + 2, cx + 3.5, cy + 3.5, BZ + 7, steel);
  if (burn > 0) m.fill((x, y, z) => (Math.hypot(x - cx, y - cy) < 3.8 - (z - BZ - 7) * 0.17 ? flame : -1), cx - 5, cy - 5, BZ + 7, cx + 5, cy + 5, BZ + 26);
  m.smooth = 1;
  return m;
}
// a balloon laid out on the grass before inflation (along x, the throat at x 0), its gores in stripes
export function balloonLaid(pal = 1) {
  const m = new Vox(130, 46, 8), P = BALLOON_PALS[pal % BALLOON_PALS.length];
  const gores = P.map((c) => m.mat({ ramp: R(c), k: 3 }));
  m.fill((x, y, z) => { const t = x / 130, hw = 6 + Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * 16 - Math.max(0, t - 0.85) * 60, h = 2 + Math.sin(t * Math.PI) * 4 + Math.sin(x * 0.3 + y * 0.2) * 0.6; return Math.abs(y - 23) < hw && z < h ? gores[Math.floor((y - 23 + hw) / (hw * 2) * 6) % gores.length] : -1; });
  return m;
}
// an inflation fan on its frame (the cage facing +x) and a fuel tank
export function inflationFan() {
  const m = new Vox(30, 26, 26), fr = m.mat({ ramp: R('#3a3a3c'), k: 2 }), cage = m.mat({ ramp: R('#9aa0a6'), k: 3, flag: F_NOCAST }), blade = m.mat({ ramp: R('#e8642a'), k: 3 }), tank = m.mat({ ramp: R('#d8d4cc'), k: 3 });
  m.box(2, 6, 0, 20, 20, 4, fr);
  m.fill((x, y, z) => { const d = Math.hypot(y - 13, z - 14); return x >= 14 && x < 17 && d < 10 && (d > 9 || Math.round(Math.atan2(z - 14, y - 13) * 4) % 3 === 0) ? cage : -1; });
  m.fill((x, y, z) => { const d = Math.hypot(y - 13, z - 14), a = Math.atan2(z - 14, y - 13); return x >= 12 && x < 14 && d < 8 && Math.abs(Math.sin(a * 2)) > 0.6 ? blade : -1; });
  m.box(4, 10, 4, 12, 16, 12, fr);
  m.cyl('z', 25, 6, 0, 4, 0, 18, tank);
  return m;
}

// ---- the old mission ruins ----------------------------------------------------------------------------------
// The roofless shell of an old adobe mission church (the nave along y, the front facing +y): thick walls of
// sun-faded plaster over adobe and stone, crumbled to broken tops and fallen away in places to show the brick,
// the front with its great arched doorway and the bell gable rising over it (three arched openings, two bells
// still hanging), rubble on the floor inside; along the east side what's left of the cloister's arcade, arches on
// square piers, two of them fallen. (The wall heights are noise, so no two stretches crumble alike.)
export function missionRuins() {
  const W = 236, D = 196, m = new Vox(W, D, 132);
  const adobe = m.mat({ ramp: R('#c8a07a'), k: 3, shade: (x, y, z) => (hash(Math.round(x / 4), Math.round(z / 3) + Math.round(y / 4), 91) - 0.5) * 0.7 + (z < 5 ? -0.5 : 0) });
  const plaster = m.mat({ ramp: R('#e6d8bc'), k: 3, shade: (x, y, z) => (hash(Math.round(x / 3), Math.round(z / 3) + Math.round(y / 3), 92) - 0.5) * 0.5 });
  const brick = m.mat({ ramp: R('#a8603e'), k: 3, shade: (x, y, z) => (Math.round(z) % 3 === 0 || Math.round(x + y + (Math.floor(z / 3) % 2) * 3) % 6 === 0 ? -1 : 0) });
  const rub = m.mat({ ramp: R('#b8926a'), k: 3, shade: (x, y, z) => (hash(Math.round(x), Math.round(y), 93) - 0.5) * 1.2 }), dark = m.mat({ ramp: R('#3a2a22'), k: 1 });
  const bell = m.mat({ ramp: R('#8a7a3a'), k: 4 }), beam = m.mat({ ramp: R('#5a4232'), k: 3 });
  // a wall material by where on the wall: plaster mostly, adobe where it has fallen away, brick at the breaks
  const wallMat = (x, y, z, top) => (top - z < 3 && hash(Math.round(x / 2), Math.round(y / 2), 94) > 0.4 ? brick : hash(Math.round(x / 9), Math.round(z / 7) + Math.round(y / 9), 95) > 0.62 ? adobe : plaster);
  const crumble = (u, base, amp, seed) => base - amp * Math.abs(Math.sin(u * 0.045 + seed)) * (0.6 + 0.4 * hash(Math.floor(u / 10), 1, seed)) - (hash(Math.floor(u / 6), 2, seed) > 0.8 ? 6 : 0);
  // the nave: x 24..124, y 40..186 (front at y 186); walls 10 thick
  const nx0 = 24, nx1 = 124, ny0 = 40, ny1 = 186, T = 10;
  m.fill((x, y, z) => {
    const inWestWall = x >= nx0 && x < nx0 + T, inEastWall = x >= nx1 - T && x < nx1, inBack = y >= ny0 && y < ny0 + T, inFront = y >= ny1 - T && y < ny1;
    if (y < ny0 || y >= ny1 || x < nx0 || x >= nx1) return -1;
    if (!(inWestWall || inEastWall || inBack || inFront)) return z < 2 ? rub : -1;
    let top;
    if (inFront) {
      const cx = (nx0 + nx1) / 2, dx = Math.abs(x - cx);
      top = x < cx - 32 ? crumble(x, 40, 16, 11) : 76 - (dx > 40 ? (dx - 40) * 0.6 : 0);               // (the west corner has fallen)
      if (dx < 16 && (z < 46 || Math.hypot(dx, z - 46) < 16)) return z < 1 ? rub : -1;                    // the great doorway
    } else if (inBack) top = crumble(x, 36, 20, 3);
    else top = Math.max(8, crumble(y + (inWestWall ? 0 : 400), 44, inWestWall ? 30 : 20, inWestWall ? 5 : 7) + (y - ny0) * 0.12);   // (lower toward the back: the front stands tallest)
    if (inWestWall && y > 96 && y < 122) top = Math.min(top, 14 + (y - 96) * 0.3);                        // (a breach in the west wall)
    if (!inFront && !inBack && Math.abs(((y - ny0) % 36) - 22) < 5 && z > 24 && z < 40 && top > 44) return dark;   // window slots
    return z < top ? wallMat(x, y, z, top) : -1;
  }, 0, 0, 0, W, D, 80);
  // the bell gable over the front: a stepped, curved top with three arched openings, two bells hanging
  const gx = (nx0 + nx1) / 2;
  m.fill((x, y, z) => {
    const dx = Math.abs(x - gx), top = 126 - Math.pow(dx / 32, 2) * 30;
    if (dx > 32 || z < 76 || z >= top) return -1;
    for (const [ox, oz, r] of [[-15, 92, 6], [15, 92, 6], [0, 108, 7]]) { const ddx = x - (gx + ox); if (Math.abs(ddx) < r && z > oz - 11 && (z < oz || Math.hypot(ddx, z - oz) < r)) return -1; }
    return z > top - 3 ? brick : plaster;
  }, nx0, ny1 - T + 2, 76, nx1, ny1 - 2, 126);
  for (const [ox, oz] of [[15, 85], [0, 101]]) { m.box(gx + ox - 6, ny1 - 7, oz + 6, gx + ox + 6, ny1 - 5, oz + 7, beam); m.fill((x, y, z) => (Math.hypot(x - (gx + ox), y - (ny1 - 6)) < 2 + (oz + 6 - z) * 0.45 && z >= oz - 2 && z < oz + 6 ? bell : -1), gx + ox - 6, ny1 - 10, oz - 2, gx + ox + 6, ny1 - 2, oz + 6); }
  // the cloister arcade on the east side: square piers and round arches, two fallen
  const ax = nx1 + 40;
  for (let k = 0; k < 5; k++) {
    const y0 = 56 + k * 26, fallen = k === 1 || k === 3;
    m.box(ax - 4, y0 - 4, 0, ax + 4, y0 + 4, fallen ? 10 : 34, k % 2 ? adobe : plaster);
    if (!fallen && k < 4) m.fill((x, y, z) => { const t = (y - y0) / 26, top = 34 + Math.sin(t * Math.PI) * 10; return z >= top - 2 && z < top + 6 ? plaster : -1; }, ax - 4, y0, 30, ax + 4, y0 + 26, 52);
  }
  m.box(nx1, 50, 0, ax + 4, 54, 22, plaster);   // (the cloister's north wall, low)
  // rubble: heaps inside, below the breach, under the fallen arches
  for (const [cx, cy, r] of [[70, 110, 14], [44, 104, 10], [ax + 6, 86, 9], [ax - 6, 140, 10], [100, 70, 8], [nx0 - 6, 112, 9]]) m.ell(cx, cy, 2, r, r * 0.7, 4 + r * 0.25, rub);
  return m;
}

// ---- standing stones ----------------------------------------------------------------------------------------
// one weathered megalith: a rough slab of grey stone (w x d at the foot, h tall) tapering a little and leaning,
// its faces pitted, lichen on the weather side, moss at the foot; a flat one (h small) is the altar or a fallen stone
export function standingStone(w = 16, d = 9, h = 48, seed = 1, lean = 0) {
  const W = Math.ceil(w + Math.abs(lean) * h + 6), m = new Vox(W, d + 6, h + 2);
  // (dark weathered granite: the first was the scree's pale grey and lost on it, 11-21)
  const st = m.mat({ ramp: R('#63666c', 7, 3), k: 3.4, shade: (x, y, z) => (hash(Math.round(x / 2), Math.round(z / 2) + Math.round(y / 2), seed) - 0.5) * 1.3 + (hash(Math.round(x / 6), Math.round(z / 5), seed + 1) - 0.5) * 1.0 - (z < h * 0.3 ? (1 - z / (h * 0.3)) * 1.2 : 0) + (z > h * 0.8 ? 0.5 : 0) });
  const lichen = m.mat({ ramp: R('#b8b878'), k: 3 }), moss = m.mat({ ramp: R('#5a7a34'), k: 3, flag: F_LEAF });
  const x0 = 3 + Math.max(0, -lean * h);
  m.fill((x, y, z) => {
    const t = z / h, cx = x0 + w / 2 + lean * z, hw = w / 2 * (1 - t * 0.25) - (t > 0.85 ? (t - 0.85) * 18 * hash(Math.round(x), 3, seed) : 0), hd = d / 2 * (1 - t * 0.2);
    const n = (hash(Math.round(x / 3), Math.round(z / 3), seed + 2) - 0.5) * 2.2;
    if (Math.abs(x - cx) > hw + n * 0.5 || Math.abs(y - (3 + d / 2)) > hd + n * 0.4 || z > h - Math.abs(x - cx) * 0.35 * hash(seed, 4, 7)) return -1;
    if (z < 4 && hash(Math.round(x), Math.round(y), seed + 3) > 0.4) return moss;
    if (hash(Math.round(x / 3), Math.round(z / 3) + Math.round(y / 3), seed + 4) > 0.8 && z > h * 0.25) return lichen;   // (patches of pale lichen up its faces)
    return st;
  });
  m.smooth = 1;
  return m;
}

// ---- the meadows' and the woods' missing pieces (the nature pass, 2026-11-21; concepts NS1-E, NS1-B) ---------------
// Built at the art pixel: one voxel here is 2 x 2 px in the world (statics.js draws them with the bake's ap2), so a
// stone is a stone and a bar a bar at the size the game shows. Sizes below are in those voxels.
const FIELDSTONE = R('#8e8e8a', 7, 3), LICHEN = R('#7f8a52', 5, 2);
// a stone's face in a dry wall: courses of uneven stones, each its own tone, dark in the joints between
const stoneOf = (x, z, seed, ch = 4) => { const c = Math.floor(z / ch), o = hash(c, 7, seed) * 7, L = 5 + Math.floor(hash(c, 9, seed) * 4), i = Math.floor((x + o) / L); return { c, i, edge: Math.floor((x + o) % L) === 0 || z % ch === 0 }; };   // (a stone 4 high and 5 to 8 long, a dark joint at its left and its foot)
// a length of dry-stone wall (NS1-E): no mortar, uneven cap stones, a stone fallen out here and there, lichen on top
export function dryStoneWall(len = 44, seed = 1) {
  const H = 12, m = new Vox(len, 5, H + 3);
  const st = m.mat({ ramp: FIELDSTONE, k: 4, shade: (x, y, z) => { const s = stoneOf(x, z, seed); return (hash(s.i, s.c, seed + 3) - 0.5) * 2.4 - (s.edge ? 1.8 : 0) + (z < 2 ? -0.6 : 0); } });
  const li = m.mat({ ramp: LICHEN, k: 2, shade: (x, y) => (hash(Math.round(x), Math.round(y), seed + 5) - 0.5) * 1.6 });
  for (let x = 0; x < len; x++) {
    const cs = Math.floor((x + hash(1, 2, seed) * 5) / 5), top = H - 2 + Math.round(hash(cs, 11, seed) * 2.4) - (Math.floor((x + hash(1, 2, seed) * 5) % 5) === 0 ? 1 : 0), end = Math.min(x, len - 1 - x);   // (cap stones five long, a notch between them)
    const h = Math.min(top, 3 + end * 3 + Math.round(hash(x, 13, seed) * 2));   // (its ends step down into the grass)
    if (hash(Math.floor(x / 3), 17, seed) < 0.06 && end > 4) { m.box(x, 0, 0, x + 1, 5, h - 3, st); continue; }   // (a gap where the cap has gone)
    m.box(x, 0, 0, x + 1, 5, h, st);
    if (hash(x, 19, seed) < 0.22 && end > 2) m.box(x, 1, h, x + 1, 4, h + 1, li);
  }
  for (let i = 0; i < 3; i++) { const x = 3 + hash(i, 23, seed) * (len - 6); if (hash(i, 29, seed) < 0.6) m.ell(x, 6.2, 0.8, 1.6, 1.2, 1.1, st); }   // (fallen stones at its foot)
  return m;
}
// a five-bar field gate between two posts (NS1-E), weathered wood, a diagonal brace
export function fieldGate(w = 26) {
  const m = new Vox(w, 4, 15), wood = m.mat({ ramp: R('#8a6a4a', 6, 3), k: 3, shade: (x, y, z) => (hash(Math.round(x / 3), Math.round(z), 41) - 0.5) * 1.2 }), post = m.mat({ ramp: R('#6a4e36', 6, 3), k: 3 });
  for (const x of [0, w - 3]) m.box(x, 0, 0, x + 3, 4, 14, post);
  for (const z of [2, 5, 8, 11]) m.box(3, 1, z, w - 3, 2, z + 1, wood);
  for (let x = 3; x < w - 3; x++) { const z = 2 + (x - 3) / (w - 6) * 9; m.box(x, 1, z, x + 1, 2, z + 1.4, wood); }
  for (const x of [5, w - 7]) m.box(x, 1, 2, x + 1, 2, 12, wood);
  return m;
}
// a stile over a fence (NS1-E): two posts, the top rail between them, a step plank through on each side
export function stile() {
  const m = new Vox(16, 14, 16), wood = m.mat({ ramp: R('#8a6a4a', 6, 3), k: 3, shade: (x, y, z) => (hash(Math.round(x / 2), Math.round(y / 2), 43) - 0.5) * 1.2 }), post = m.mat({ ramp: R('#6a4e36', 6, 3), k: 3 });
  for (const x of [1, 12]) m.box(x, 6, 0, x + 3, 9, 15, post);
  m.box(0, 7, 9, 16, 8, 10.4, wood); m.box(0, 7, 5, 16, 8, 6.2, wood);
  m.box(4, 1, 3, 12, 6.5, 4.2, wood); m.box(4, 8.5, 3, 12, 13, 4.2, wood);   // (the two steps)
  for (const [x, y] of [[5, 2], [10, 2], [5, 11], [10, 11]]) m.box(x, y, 0, x + 1, y + 1, 3, post);
  m.box(4, 5, 6.4, 12, 9.5, 7.6, wood);   // (the board across the top of the fence)
  return m;
}
// a rope swing (NS1-E): a bough reaching out, two ropes, a plank seat - stood beside an oak's trunk
export function ropeSwing(side = 1) {
  const m = new Vox(22, 5, 30), bark = m.mat({ ramp: MAT.woodDark, k: 3, shade: (x, y, z) => (hash(Math.round(x / 2), Math.round(z), 47) - 0.5) }), rope = m.mat({ ramp: R('#c8b07a', 5, 2), k: 2, flag: F_THIN | F_NOCAST }), seat = m.mat({ ramp: R('#9a7448', 6, 3), k: 3 });
  const X = (x) => (side > 0 ? x : 21 - x);
  for (let x = 0; x < 22; x++) { const z = 26 + Math.round(Math.sin(x * 0.22) * 1.6), r = x < 14 ? 2 : 1; m.box(X(x), 2 - (r > 1 ? 1 : 0), z - (r > 1 ? 1 : 0), X(x) + 1, 3 + (r > 1 ? 1 : 0), z + 1, bark); }
  for (const x of [12, 17]) for (let z = 7; z < 26; z++) m.set(X(x), 2, z, rope);
  m.box(Math.min(X(11), X(18)), 1, 6, Math.max(X(11), X(18)) + 1, 4, 7.2, seat);
  return m;
}
// stone ruins in the woods (NS1-B): what is left of a house - an L of wall with a doorway and a window's sill, its
// corner still standing tall, the rest down to a few courses, blocks fallen round it, ivy over the stone
// (k: its size - 1 the first drawing's, 58 x 40 voxels; in the world it is built at 1.4, a house's worth of wall)
export function woodRuins(seed = 1, k = 1) {
  const W = Math.round(58 * k), D = Math.round(40 * k), kh = 1 + (k - 1) * 0.6, m = new Vox(W, D, Math.round(30 * kh) + 2);
  const st = m.mat({ ramp: FIELDSTONE, k: 3.6, shade: (x, y, z) => { const s = stoneOf(x + y, z, seed + 50, 4); return (hash(s.i, s.c, seed + 53) - 0.5) * 2.2 - (s.edge ? 1.7 : 0) + (z < 2 ? -0.6 : 0) - (z < 4 && hash(Math.round(x / 2), Math.round(y / 2), seed + 59) > 0.5 ? 0.8 : 0); } });
  const ivy = m.mat({ ramp: MAT.leaf, k: 3, flag: F_LEAF, shade: (x, y, z) => (hash(Math.round(x), Math.round(y) + Math.round(z) * 7, seed + 57) - 0.5) * 2.4 });
  const li = m.mat({ ramp: LICHEN, k: 2 });
  // how high the wall still stands along its run (u: 0..1 from the back wall's left end round the corner to the side wall's end)
  const hAt = (u) => { const base = u < 0.18 ? 6 + u * 60 : u < 0.5 ? 24 - Math.abs(u - 0.34) * 40 : u < 0.62 ? 26 : 22 - (u - 0.62) * 46; return Math.max(3, Math.round((base + (hash(Math.floor(u * 40), 61, seed) - 0.5) * 5) * kh)); };
  const wall = (x, y, u) => {
    let h = hAt(u);
    const door = u > 0.2 && u < 0.3, win = u > 0.72 && u < 0.84;
    if (door) return;                                         // (the doorway: open to the ground)
    for (let z = 0; z < h; z++) { if (win && z >= 9 * kh && z < 17 * kh) continue; m.set(x, y, z, st); m.set(x, y + 1, z, st); m.set(x + (y === 6 ? 0 : 0), y + 2, z, st); }
    if (hash(x + y, 67, seed) < 0.3) m.set(x, y + 1, h, li);
    if (hash(Math.floor((x + y) / 5), 71, seed) < 0.45) for (let z = Math.max(0, h - 2 - Math.floor(hash(x, y, seed + 73) * 9)); z <= h; z++) if (hash(x * 3 + y, z, seed + 75) < 0.7) m.set(x, y + 3, z, ivy);   // (ivy hung down its face)
  };
  const bx0 = 6, bx1 = Math.round(46 * k), by = 6, sy1 = Math.round(32 * k), run = (bx1 - bx0) + (sy1 - by);
  for (let x = bx0; x <= bx1; x++) wall(x, by, (x - bx0) / run);
  for (let y = by; y <= sy1; y++) { const u = ((bx1 - bx0) + (y - by)) / run, h = hAt(u), win = u > 0.72 && u < 0.84; for (let z = 0; z < h; z++) { if (win && z >= 9 * kh && z < 17 * kh) continue; for (let k = 0; k < 3; k++) m.set(bx1 + k, y, z, st); } if (hash(y, 79, seed) < 0.4) for (let z = Math.max(0, h - 8); z <= h; z++) if (hash(y, z, seed + 81) < 0.6) m.set(bx1 + 3, y, z, ivy); }
  for (let i = 0; i < Math.round(9 * k * k); i++) {   // (fallen blocks, inside and out)
    const x = 4 + hash(i, 83, seed) * (W - 10), y = 10 + hash(i, 85, seed) * (D - 14), r = 1.4 + hash(i, 87, seed) * 1.6;
    m.box(x, y, 0, x + r * 2, y + r * 1.4, r * 1.3, st); if (hash(i, 89, seed) < 0.4) m.box(x, y, r * 1.3, x + r * 2, y + r, r * 1.3 + 1, li);
  }
  return m;
}

// ---- the concept sweep's pieces -----------------------------------------------------------------------
// The concept sweep of 2026-11-29 (docs/DEVLOG.md lists each piece's concepts): restBlock, bearBox, logBench,
// transformer, busGantry, headframe, kayakRack, carousel, duneFence. In this file: the bake is at its count of files.
const RC = (h, n = 6, k = 3) => ramp(h, n, k);


export function restBlock() {
  const W = 104, D = 52, m = new Vox(W, D + 8, 54);
  const stone = m.mat({ ramp: RC('#9a958a'), k: 3, shade: (x, y, z) => ((Math.round(x) + (Math.round(z / 4) % 2) * 5) % 10 === 0 || Math.round(z) % 4 === 0 ? -0.6 : 0) });
  const wood = m.mat({ ramp: RC('#8a5e3a'), k: 3, shade: (x) => (Math.round(x) % 5 === 0 ? -0.6 : 0) }), post = m.mat({ ramp: RC('#5a3c24'), k: 3 });
  const roof = m.mat({ ramp: RC('#3e6a4e'), k: 3, shade: (x) => (Math.round(x) % 6 === 0 ? -0.5 : 0) }), door = m.mat({ ramp: RC('#2a3440'), k: 2 });
  const sign = m.mat({ ramp: RC('#2a5aa0'), k: 3 }), white = m.mat({ ramp: RC('#f0eee6'), k: 3 }), glass = m.mat({ ramp: RC('#2a3444'), k: 2, flag: F_GLASS });
  const lamp = m.mat({ ramp: RC('#ffe0a0', 5, 3), k: 4, emi: [255, 214, 150, 220], flag: F_NOCAST });
  m.box(4, 0, 0, W - 4, D - 10, 10, stone); m.box(4, 0, 10, W - 4, D - 10, 30, wood);
  // the front (toward +y): two doors with their signs, a window between them over the vending alcove
  for (const [x, c] of [[16, sign], [W - 30, sign]]) { m.box(x, D - 10, 0, x + 14, D - 9, 26, door); m.box(x + 4, D - 9.5, 28, x + 10, D - 8.5, 34, c); m.box(x + 6, D - 9, 29.5, x + 8, D - 8, 32.5, white); }
  m.box(42, D - 10, 14, W - 42, D - 9, 26, glass);
  // the porch: posts, a lamp under the eave
  for (const x of [6, 36, W - 40, W - 10]) m.box(x, D - 8, 0, x + 3, D - 5, 30, post);
  m.box(W / 2 - 3, D - 9, 27, W / 2 + 3, D - 7, 29, lamp);
  // the roof: a low hip, a short eave over the doors
  for (let k = 0; k < 7; k++) m.box(k * 3.4, k * 2.6, 30 + k * 1.3, W - k * 3.4, D - 4 - k * 2.6, 31.5 + k * 1.3, roof);
  return m;
}
export function bearBox() {
  const m = new Vox(26, 16, 18);
  const st = m.mat({ ramp: RC('#6a4a34'), k: 3 }), lid = m.mat({ ramp: RC('#7a5a40'), k: 4 }), dk = m.mat({ ramp: MAT.metalDark, k: 2 });
  m.box(1, 1, 3, 25, 15, 15, st); m.box(0, 0, 15, 26, 16, 17, lid);
  for (const x of [2, 21]) m.box(x, 2, 0, x + 3, 14, 3, dk);
  m.box(11, 15, 8, 15, 16, 11, dk); m.box(1, 15, 12, 25, 15.6, 13, dk);
  return m;
}
export function logBench(len = 46) {
  const m = new Vox(len, 12, 12);
  const bark = m.mat({ ramp: RC('#5a3c26'), k: 3 }), cut = m.mat({ ramp: RC('#c8a070'), k: 3, shade: (x) => (Math.round(x) % 9 === 0 ? -0.5 : 0) });
  for (const x of [4, len - 9]) m.cyl('y', x + 2.5, 0, 3, 3.4, 2, 10, bark);
  m.fill((x, y, z) => { const d = Math.hypot(y - 6, (z - 6) * 1.2); return d < 5.2 && z >= 6 ? (z < 7.2 ? cut : bark) : -1; }, 0, 0, 5, len, 12, 12);
  m.box(0, 1, 6, len, 11, 7.6, cut);
  return m;
}
export function transformer() {
  const m = new Vox(40, 30, 50);
  const tank = m.mat({ ramp: RC('#8a9298'), k: 3 }), fin = m.mat({ ramp: RC('#727a80'), k: 3, shade: (x, y) => (Math.round(y) % 3 === 0 ? -0.8 : 0) });
  const por = m.mat({ ramp: RC('#b8683a'), k: 3, shade: (x, y, z) => (Math.round(z) % 3 === 0 ? -0.7 : 0) }), cap = m.mat({ ramp: RC('#d8dce0'), k: 4 }), pad = m.mat({ ramp: MAT.concrete, k: 2 });
  m.box(0, 0, 0, 40, 30, 3, pad);
  m.box(8, 6, 3, 32, 24, 28, tank);
  m.box(2, 8, 6, 8, 22, 24, fin); m.box(32, 8, 6, 38, 22, 24, fin);
  m.cyl('x', 0, 15, 34, 4.5, 10, 30, tank);
  for (const x of [12, 20, 28]) { m.cyl('z', x, 10, 0, 2.2, 28, 42, por); m.ell(x, 10, 43, 2.6, 2.6, 2, cap); }
  return m;
}
export function busGantry(w = 96) {
  const m = new Vox(w, 14, 86);
  const st = m.mat({ ramp: RC('#9aa2a8'), k: 3, flag: F_THIN }), por = m.mat({ ramp: RC('#b8683a'), k: 3, flag: F_THIN }), wire = m.mat({ ramp: MAT.metalDark, k: 2, flag: F_THIN });
  for (const x of [2, w - 6]) { m.box(x, 4, 0, x + 1.5, 5.5, 78, st); m.box(x + 2.5, 8.5, 0, x + 4, 10, 78, st); for (let z = 6; z < 76; z += 10) { m.box(x, 4, z, x + 4, 5.5, z + 1.2, st); m.box(x, 8.5, z + 5, x + 4, 10, z + 6.2, st); } }
  m.box(0, 5, 74, w, 9, 78, st); m.box(0, 5, 82, w, 9, 84, st);
  for (let x = 4; x < w - 4; x += 8) m.box(x, 6, 78, x + 1.2, 8, 82, st);
  for (const x of [w * 0.25, w * 0.5, w * 0.75]) { m.box(x - 1, 6, 60, x + 1, 8, 74, por); m.box(x - 0.6, 6.4, 20, x + 0.6, 7.6, 60, wire); }
  return m;
}
export function headframe(h = 112) {
  const m = new Vox(70, 56, h + 18);
  const tim = m.mat({ ramp: RC('#6a4a2e'), k: 3, shade: (x, y, z) => (Math.round(z) % 7 === 0 ? -0.5 : 0) }), iron = m.mat({ ramp: MAT.metalDark, k: 3 }), tin = m.mat({ ramp: RC('#8a7a6a'), k: 3, shade: (x) => (Math.round(x) % 4 === 0 ? -0.6 : 0) }), rust = m.mat({ ramp: RC('#8a4a2a'), k: 3 });
  const hole = m.mat({ ramp: RC('#14120f', 4, 1), k: 0 });
  // the shaft's collar and the four legs over it, braced
  m.box(22, 16, 0, 48, 40, 4, tim); m.box(26, 20, 4, 44, 36, 4.6, hole);
  for (const [x, y] of [[22, 16], [44, 16], [22, 36], [44, 36]]) m.box(x, y, 0, x + 4, y + 4, h, tim);
  for (let z = 18; z < h - 6; z += 22) { m.box(22, 16, z, 48, 19, z + 3, tim); m.box(22, 37, z, 48, 40, z + 3, tim); m.box(22, 16, z, 25, 40, z + 3, tim); m.box(45, 16, z, 48, 40, z + 3, tim); }
  // the back stays, leaning in from the hoist house's side
  for (const y of [18, 36]) for (let k = 0; k < h - 8; k++) m.box(4 + k * (20 / (h - 8)), y, k, 7 + k * (20 / (h - 8)), y + 3, k + 1.2, tim);
  // the sheave wheel and its deck, the rope down to the hoist house
  m.box(22, 24, h, 48, 27, h + 2, tim); m.box(22, 30, h, 48, 33, h + 2, tim);
  m.fill((x, y, z) => { const d = Math.hypot(x - 35, z - (h + 6)); return Math.abs(y - 28.5) < 1.3 && d < 11 ? (d > 8.6 || d < 2 || Math.abs(x - 35) < 0.9 || Math.abs(z - h - 6) < 0.9 ? iron : -1) : -1; }, 22, 26, h - 6, 48, 31, h + 18);
  for (let k = 0; k < 40; k++) m.box(8 + k * 0.5, 27.5, 20 + k * ((h - 12) / 40), 9 + k * 0.5, 28.5, 21 + k * ((h - 12) / 40), iron);
  // the hoist house: a tin shed, a rusted roof
  m.box(0, 20, 0, 16, 40, 16, tin); for (let k = 0; k < 6; k++) m.box(-0 + k * 0.2, 19 + k * 1.6, 16 + k, 16, 41 - k * 1.6, 17.2 + k, rust);
  return m;
}
export function kayakRack(v = 0) {
  const m = new Vox(64, 22, 34);
  const tim = m.mat({ ramp: RC('#7a5a3a'), k: 3 });
  const cols = [['#e04a2a', '#f0c030', '#2a8ac8', '#3aa860'], ['#f08a20', '#2a6ad0', '#e03a5a', '#e8e0c8'], ['#2aa0a0', '#e0502a', '#f0d040', '#7a4ac0']][v % 3].map((c) => m.mat({ ramp: RC(c), k: 4 }));
  const dk = m.mat({ ramp: RC('#22262c', 5, 2), k: 2 });
  for (const x of [8, 52]) { m.box(x, 3, 0, x + 3, 6, 30, tim); m.box(x, 16, 0, x + 3, 19, 30, tim); for (const z of [9, 22]) m.box(x, 3, z, x + 3, 19, z + 2, tim); }
  // four kayaks, two to a tier, each a long pointed hull on its side, its cockpit dark
  [[5, 11], [14, 11], [5, 24], [14, 24]].forEach(([y, z], k) => { m.fill((x, yy, zz) => { const t = Math.abs(x - 32) / 31; if (t >= 1) return -1; const r = 3.6 * Math.sqrt(1 - t * t * t); const d = Math.hypot((yy - y - 1.5) / 1.1, zz - z - 3); return d < r ? (Math.abs(x - 32) < 7 && zz > z + 4.2 ? dk : cols[k]) : -1; }, 1, y - 3, z, 63, y + 6, z + 8); });
  return m;
}
export function duneFence(len = 64, seed = 1) {
  const m = new Vox(len, 8, 26);
  const slat = m.mat({ ramp: RC('#d2c4a2'), k: 3 }), old = m.mat({ ramp: RC('#a8987a'), k: 3 });
  for (let x = 2; x < len - 2; x += 6) {
    const h = ((Math.imul(x + seed * 31, 2654435761) >>> 0) / 4294967296);
    if (h < 0.1) continue;   // (a slat gone)
    const top = 17 + h * 6 - Math.abs(x - len / 2) / len * 7, lean = (h - 0.5) * 3;
    for (let z = 0; z < top; z += 2) m.box(x + Math.round(lean * z / top), 3, z, x + 3 + Math.round(lean * z / top), 5, z + 2, h > 0.7 ? old : slat);
  }
  for (const z of [6, 14]) m.box(0, 3.4, z, len, 4, z + 0.8, old);
  return m;
}
export function carousel() {
  const S = 100, c = S / 2, m = new Vox(S, S, 78);
  const deck = m.mat({ ramp: RC('#8a6a48'), k: 3, shade: (x, y) => (Math.round(Math.atan2(y - c, x - c) * 12) % 2 === 0 ? -0.4 : 0) }), gold = m.mat({ ramp: RC('#d8b050'), k: 4, emi: [255, 214, 120, 50] });
  const red = m.mat({ ramp: RC('#c8343a'), k: 3 }), cream = m.mat({ ramp: RC('#f0e8d4'), k: 3 }), mirror = m.mat({ ramp: RC('#b8d0d8'), k: 4, flag: F_GLASS });
  const bulbs = m.mat({ ramp: RC('#ffd070', 5, 3), k: 4, emi: [255, 210, 110, 255], flag: F_NOCAST });
  const coats = ['#f4f0e8', '#8a5a34', '#2c2a2e', '#c8a070'].map((h) => m.mat({ ramp: RC(h), k: 3 })), saddle = m.mat({ ramp: RC('#2a6ac0'), k: 3 });
  m.cyl('z', c, c, 0, 46, 0, 4, deck); m.cyl('z', c, c, 0, 47, 3, 4.5, gold, 45);
  // the drum in the middle, mirrored panels between gold ribs
  m.fill((x, y, z) => { const d = Math.hypot(x - c, y - c); if (d > 10) return -1; return Math.round(Math.atan2(y - c, x - c) * 5) % 2 === 0 ? gold : mirror; }, c - 10, c - 10, 4, c + 10, c + 10, 50);
  // eight horses on their poles, up and down by turns
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4 + 0.2, x = c + Math.cos(a) * 33, y = c + Math.sin(a) * 33, up = k % 2 ? 6 : 0;
    m.box(x - 0.7, y - 0.7, 4, x + 0.7, y + 0.7, 50, gold);
    m.ell(x, y, 15 + up, 5.5, 2.6, 3.4, coats[k % 4]); m.ell(x + Math.cos(a + 1.57) * 5, y + Math.sin(a + 1.57) * 5, 19 + up, 2.2, 2, 3, coats[k % 4]);
    m.box(x - 1.6, y - 2.4, 17.5 + up, x + 1.6, y + 2.4, 19 + up, saddle);
  }
  // the canopy: a striped cone, a gold ball on top, bulbs round its rim
  m.fill((x, y, z) => { const d = Math.hypot(x - c, y - c), r = 48 - (z - 50) * 2.2; if (z < 50 || d > r) return -1; if (d < r - 2.4 && z < 50 + (48 - d) / 2.2 - 2.4) return -1; return Math.round(Math.atan2(y - c, x - c) * 16 / Math.PI) % 2 === 0 ? red : cream; }, 0, 0, 50, S, S, 73);
  m.cyl('z', c, c, 0, 48, 48, 50.5, gold, 45.5);
  for (let k = 0; k < 28; k++) { const a = k * Math.PI / 14; m.box(c + Math.cos(a) * 47.5 - 0.8, c + Math.sin(a) * 47.5 - 0.8, 46.5, c + Math.cos(a) * 47.5 + 0.8, c + Math.sin(a) * 47.5 + 0.8, 48.5, bulbs); }
  m.ell(c, c, 74, 3, 3, 3.5, gold);
  return m;
}

// ---- the farm yards (shared/world3-farmyards.js; the yard's tractor is the game's own vehicle, parked)
// a hay wagon: a plank bed on four small wheels, square bales stacked on it, the drawbar down at its front (+x)
export function hayWagon() {
  const m = new Vox(50, 24, 24);
  const wood = m.mat({ ramp: MAT.woodDark, k: 3 }), tyre = m.mat({ ramp: MAT.tyre, k: 2 }), hay = m.mat({ ramp: RC('#d8b860'), k: 3, shade: (x, y, z) => (hash(Math.round(x / 2), Math.round(z), 9) > 0.7 ? -0.7 : 0) }), band = m.mat({ ramp: RC('#8a6a30'), k: 2 });
  for (const x of [10, 36]) for (const [y0, y1] of [[1, 4], [20, 23]]) m.cyl('y', x, 0, 5, 5, y0, y1, tyre);
  m.box(2, 3, 8, 44, 21, 10, wood); m.box(44, 11, 6, 50, 13, 8, wood);
  for (let i = 0; i < 3; i++) { m.box(4 + i * 13, 4, 10, 15 + i * 13, 20, 17, hay); m.box(9 + i * 13, 4, 10, 10 + i * 13, 20, 17.4, band); }
  m.box(10, 5, 17, 21, 19, 23, hay); m.box(24, 5, 17, 35, 19, 23, hay);
  return m;
}
