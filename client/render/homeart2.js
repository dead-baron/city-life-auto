// Inside your home in art v2 (H64; the owner's M1/M4/HO1-HO3 concepts): the plan (shared/homelayout.js) drawn in the
// game's own 3/4 view - the floors by room (wood, tiles, carpet, the garage's concrete, rugs by the price), the walls
// standing up with their south faces showing, the back (north) wall full height with its windows, pictures and lamps,
// the rest cut low so you see in (as the walk-in businesses are: client/art2/interior.js), the front door in the cut
// front wall, the garage's roller door; the furniture as voxel models (client/art2/props-home.js), and you, your
// friends and the cars in the garage drawn as in the street (art v2's people and cars, at the street's size) - all
// sorted by where they stand, so you walk behind the bed's foot and the cut walls. Lit on the CPU once per light (the
// day through the windows, the lamps and each room's light at night): no WebGL of its own. homeview.js loads this
// only with art v2 on - its imports (the renderer's people and cars) are in the page already by then.
import { levelOf, TOWER_FLOORS } from '../../shared/towerrooms.js';
import { GBuf, hash, vnoise, step, bayer, F_GLASS } from '../art2/gbuf.js';
import { ramp } from '../art2/palette.js';
import { MAKERS, LOOK, YARD_MAKERS, LIT, GLOW as PIECE_GLOW, NEON_RGB } from '../art2/props-home.js';
import { BATH_MAKERS, BATH_STYLE, bathFloor } from '../art2/props-bath.js';   // (a bathhouse's floor: its desk, lockers, wash stations, the bath - bathhouse.js)
import { TOWER_MAKERS, TOWER_WALL, outside as towerOutside } from '../art2/props-tower.js';   // (the tower job's floors: desks, racks, the case - tower.js)
import { pedSprite } from '../art2/game/peds.js';
import { vehicleSprite, animalSprite } from '../art2/game/actors.js';
import { TILE_IN, CAR_IN, WALL_IN } from '../../shared/homelayout.js';
import { VEHICLES } from '../../shared/vehicles.js';

const T = TILE_IN;
export const HF = 46, HC = 10;   // the walls' heights (world px): a lobby's back wall full, every other wall cut low (H77: a home's every wall - HO6)
export const YARD = 88;
// (11-07) an arcade's floor lit by its machines, whatever the hour (the AC1 concept: the dark hall, the glow off the
// screens, the lanes and the tables): per machine, its light's colour, height, and one to each tile of a run
const ARC_GLOW = { j: [[0.5, 0.75, 1.3], 40, 1], 7: [[1.3, 0.8, 0.35], 30, 1], 4: [[0.45, 0.75, 1.4], 30, 0], 5: [[1.2, 0.5, 1.0], 34, 1], 6: [[1.3, 0.6, 1.0], 40, 1], G: [[1.25, 1.0, 0.75], 40, 0], x: [[1.15, 1.0, 0.7], 60, 0] };
const HA = 100;   // (an arcade's back wall: over its machines, the neon signs on it)
// the neon on an arcade's back wall (art px, '#' a lit tube): a palm tree, a game pad, a lightning bolt, a star, a joystick
const NEON = [
  [[255, 90, 200], ['.....##.##....', '...##.##..##..', '..#...##....#.', '.....#.#......', '....#..#......', '.......#......', '.......#......', '......#.......', '..##########..', '....######....']],
  [[80, 220, 255], ['..##......##..', '.############.', '##..####..####', '#.#.####.#.#.#', '##..####..####', '.############.', '..###....###..']],
  [[255, 214, 60], ['....###', '...###.', '..###..', '.######', '...###.', '..###..', '.###...', '.##....']],
  [[140, 255, 120], ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '.##...##.', '##.....##']],
  [[255, 120, 60], ['..###..', '.#####.', '..###..', '...#...', '...#...', '.#####.', '#######']],
];
const UP = [0, 0, 1], SOUTH = [0, 1, 0];
const WALLISH = new Set(['#', '=', 'D', 'R', 'U', 'E']);   // (U a flat's door, E the lift: a lobby's back wall - H71)
const FLOORISH = new Set(['.', 'c', 't', 'g', '+', ':']);   // (: a bathhouse's floor open to the sky - the onsen's flagstones)

// the rooms: the plan's open tiles flooded between the walls (a doorway joins none), each with its kind
function rooms(L) {
  const id = new Int16Array(L.cols * L.rows).fill(-1), list = [];
  for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) {
    const ch = L.cell(x, y);
    if (WALLISH.has(ch) || ch === '+' || ch === 'X' || id[y * L.cols + x] >= 0) continue;   // (X: a bathhouse's curtained doorway, as a doorway)
    const r = { i: list.length, tiles: [], kind: 'living', x0: x, y0: y, x1: x, y1: y };
    const q = [[x, y]]; id[y * L.cols + x] = r.i;
    while (q.length) {
      const [cx, cy] = q.pop(); r.tiles.push([cx, cy]);
      r.x0 = Math.min(r.x0, cx); r.x1 = Math.max(r.x1, cx); r.y0 = Math.min(r.y0, cy); r.y1 = Math.max(r.y1, cy);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, c2 = L.cell(nx, ny);
        if (nx < 0 || ny < 0 || nx >= L.cols || ny >= L.rows || WALLISH.has(c2) || c2 === '+' || c2 === 'X' || id[ny * L.cols + nx] >= 0) continue;
        id[ny * L.cols + nx] = r.i; q.push([nx, ny]);
      }
    }
    const has = (s) => r.tiles.some(([tx, ty]) => s.includes(L.cell(tx, ty)));
    r.kind = has('g') ? 'garage' : has('B') ? 'bed' : has('HL') ? 'bath' : has('K') ? 'kitchen' : 'living';
    list.push(r);
  }
  // a doorway takes the room of a floor beside it
  for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) if (L.cell(x, y) === '+' || L.cell(x, y) === 'X') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * L.cols + x + dx; if (x + dx >= 0 && x + dx < L.cols && y + dy >= 0 && y + dy < L.rows && id[j] >= 0) { id[y * L.cols + x] = id[j]; break; } }
  }
  return { id, list, at: (x, y) => (x < 0 || y < 0 || x >= L.cols || y >= L.rows ? null : list[id[y * L.cols + x]] || null) };
}

// ---- the looks of the surfaces, by tier ------------------------------------------------------------------------------
const WOOD = ['#8c7458', '#9a6c44', '#a8784a', '#c49464'].map((c) => ramp(c, 6, 3));
const CARPET = ['#6e6a5c', '#5a6a86', '#7a4e48', '#4a3a5e'].map((c) => ramp(c, 6, 3));
const TILE = [['#c8c6b6', '#a8a696'], ['#dcdcd2', '#7a9ab0'], ['#e6e4da', '#c8d0d6'], ['#f2f0ea', '#dedad0']].map((p) => p.map((c) => ramp(c, 5, 2)));
const CONC = ramp('#8e8c88', 6, 3);
const ARCARP = ramp('#1e2250', 6, 3), ARCPAL = [[236, 72, 170], [72, 210, 236], [240, 206, 60], [120, 230, 110], [160, 110, 240]], ARCWALL = ramp('#2a1e44', 6, 3);
const RUNNER = ramp('#8a2e2a', 6, 3);   // (H71: a lobby's landing)
const PAPER = { living: ['#b8a888', '#c8b48e', '#d8c49a', '#3e4a5a'], bed: ['#a8a090', '#8aa0b4', '#9ab08e', '#6a2e36'], kitchen: ['#d0ccb8', '#e0dcc8', '#e8e4d4', '#e8e6de'], bath: ['#c8ccc4', '#d8e4ea', '#d8e4ea', '#e8eef0'] };
const OUTSIDE = ['#8a929a', '#8e4a3c', '#b8a07a', '#d8d0c0'];   // the front wall's outside: tin, brick, siding, stone
// (batch 4: no two homes of a kind alike) each home's own scheme by its id - 0 the plain one: the walls' paper tinted, the
// planks' wood and the siding's colour (a room painted by its owner keeps the paint: shared/homedecor.js)
const TINT = [null, [150, 176, 140], [196, 150, 156], [140, 166, 196], [204, 170, 112]], SIDING = ['#b8a07a', '#8aa0b4', '#c8c0a8', '#a8b89a', '#c89a8a'];
export const schemeOf = (id) => (id ? (Math.imul(id | 0, 2654435761) >>> 0) % TINT.length : 0);
const TINTED = new Map(), tinted = (hex, s, k) => { if (!TINT[s]) return hex; const key = hex + s + k; let c = TINTED.get(key); if (!c) { const b = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); TINTED.set(key, (c = b.map((v, i) => Math.round(v + (TINT[s][i] - v) * k)))); } return c; };
const CAP = ramp('#3a3440', 5, 2), RIM = ramp('#8a8070', 5, 2);

function floorPx(kind, tier, wx, wy, x, y, sc = 0) {
  if (kind === 't') {
    const P = TILE[tier], s = 16, gx = wx % s, gy = wy % s;
    if (gx < 1 || gy < 1) return step(ramp('#8a8a84', 5, 2), 0.45, x, y, 0.2);
    const ch = ((Math.floor(wx / s) + Math.floor(wy / s)) & 1) && tier <= 1;
    let t = 0.55 + (hash(Math.floor(wx / s), Math.floor(wy / s), 3) - 0.5) * 0.18 + (gx < 3 && gy < 3 ? 0.15 : 0);
    if (tier >= 3 && Math.abs(Math.sin((wx + wy * 0.6) * 0.09 + vnoise(wx, wy, 14, 2) * 4)) < 0.06) t -= 0.25;   // the marble's veins
    return step(P[ch ? 1 : 0], t, x, y, 0.4);
  }
  if (kind === 'u') { const e = Math.min(wy - 36, 156 - wy); return step(RUNNER, e < 8 ? (e < 2 ? 0.25 : 0.62) : 0.45 + (vnoise(wx, wy, 6, 4) - 0.5) * 0.2 + ((Math.floor(wx / 8) + Math.floor(wy / 8)) & 1 ? 0.06 : 0), x, y, 0.5); }   // (H71: a lobby's runner, its border)
  if (kind === 'a') {   // (11-07) an arcade's carpet (AC1): deep navy, neon squiggles, rings, dots and zig-zags scattered on it
    const cx = Math.floor(wx / 14), cy = Math.floor(wy / 14), h = hash(cx, cy, 31), u = wx - cx * 14 - 7, v = wy - cy * 14 - 7;
    if (h > 0.62) {
      const k = Math.floor(h * 997) % 4, r = Math.hypot(u, v), on = k === 0 ? r > 2.5 && r < 4.2 : k === 1 ? r < 1.8 : k === 2 ? Math.abs(v - Math.round(Math.sin(u * 0.9) * 2.2)) < 1 && Math.abs(u) < 5 : Math.abs(v - (Math.abs(((u + 8) % 4) - 2) - 1)) < 1 && Math.abs(u) < 5;
      if (on) return ARCPAL[Math.floor(h * 131) % ARCPAL.length];
    }
    return step(ARCARP, 0.42 + (vnoise(wx, wy, 8, 4) - 0.5) * 0.25 + (hash(wx >> 1, wy >> 1, 9) - 0.5) * 0.15, x, y, 0.6);
  }
  if (kind === 'c') return step(CARPET[tier], 0.5 + (vnoise(wx, wy, 6, 4) - 0.5) * 0.3 + (hash(wx, wy, 7) - 0.5) * 0.12, x, y, 0.6);
  if (kind === 'g') {
    let t = 0.52 + (vnoise(wx, wy, 26, 5) - 0.5) * 0.22 + (hash(wx >> 1, wy >> 1, 6) - 0.5) * 0.08;
    if (wx % 96 < 1 || wy % 96 < 1) t -= 0.2;   // the slab's joints
    return step(CONC, t, x, y, 0.5);
  }
  // wood: planks east-west, staggered joints, grain; a trailer's scuffed
  const row = Math.floor(wy / 8), off = Math.floor(hash(row, 1, 9) * 64), lx = (wx + off) % 64;
  const Wd = WOOD[tier < 3 && sc ? (tier + sc) % 3 : tier];
  if (wy % 8 < 1) return Wd[1];
  let t = 0.52 + (hash(Math.floor((wx + off) / 64), row, 2) - 0.5) * 0.3 + (vnoise(wx * 0.3, wy * 3, 10, 3) - 0.5) * 0.18;
  if (lx < 1) t -= 0.3;
  if (tier === 0 && vnoise(wx, wy, 18, 8) > 0.7) t -= 0.15;
  return step(Wd, t, x, y, 0.5);
}
// a rug: its field, a border, a medallion, the fringe at the ends. kind (12-16, the shop's other rugs - shared/homedecor.js):
// 'roundrug' a round one, 'runner' a long one for a hall (its medallions in a row), 'bearskin' a hide - the body, the
// head to the north, four paws; look: its colours (a rug you put down: yours to change; else by the home's price)
const RUG_C = [['#8a6a4a', '#6a4a30', '#c8a070'], ['#3e5a8a', '#2a3a5a', '#d8c890'], ['#7a2e2a', '#4a1e1e', '#d8b060'], ['#7a1d24', '#2a1a3a', '#e8c050']];
function rug(G, ap, rx, ry, rw, rh, tier, seed, kind = '', look = -1) {
  const C = RUG_C[look >= 0 ? look % 4 : tier].map((c) => ramp(c, 5, 2));
  if (kind === 'bearskin') {
    const F = ramp('#5a3a22', 5, 2), D = ramp('#3a2414', 5, 2), S = ramp('#8a6a48', 5, 2), cx = rw / 2, cy = rh * 0.56;
    const parts = [[cx, cy, rw * 0.3, rh * 0.36], [cx, rh * 0.15, rw * 0.15, rh * 0.13], [cx - rw * 0.34, rh * 0.3, rw * 0.11, rh * 0.15], [cx + rw * 0.34, rh * 0.3, rw * 0.11, rh * 0.15], [cx - rw * 0.34, rh * 0.86, rw * 0.11, rh * 0.13], [cx + rw * 0.34, rh * 0.86, rw * 0.11, rh * 0.13]];
    for (let y = Math.floor(ry / ap); y < Math.ceil((ry + rh) / ap); y++) for (let x = Math.floor(rx / ap); x < Math.ceil((rx + rw) / ap); x++) {
      const u = x * ap - rx, v = y * ap - ry;
      let q = 9;
      for (const [px, py, a, b] of parts) q = Math.min(q, Math.hypot((u - px) / a, (v - py) / b));
      // (the legs join the body: a band from each paw to it)
      for (const [px, py] of parts.slice(2)) { const t = Math.max(0, Math.min(1, ((u - px) * (cx - px) + (v - py) * (cy - py)) / ((cx - px) ** 2 + (cy - py) ** 2))); q = Math.min(q, Math.hypot(u - px - t * (cx - px), v - py - t * (cy - py)) / (rw * 0.085)); }
      if (q > 1) continue;
      const ear = Math.hypot(Math.abs(u - cx) - rw * 0.1, v - rh * 0.06) < rw * 0.045, snout = Math.hypot(u - cx, v - rh * 0.1) < rw * 0.055;
      G.put(x, y, step(ear || q > 0.86 ? D : snout ? S : F, 0.5 + (hash(Math.floor(u / 2), Math.floor(v / 2), seed) - 0.5) * 0.35, x, y, 0.5), UP, 0);
    }
    return;
  }
  const round = kind === 'roundrug', along = rh > rw * 1.6 ? 'v' : rw > rh * 1.6 ? 'h' : '';
  for (let y = Math.floor(ry / ap); y < Math.ceil((ry + rh) / ap); y++) for (let x = Math.floor(rx / ap); x < Math.ceil((rx + rw) / ap); x++) {
    const u = x * ap - rx, v = y * ap - ry;
    let e = Math.min(u, v, rw - u, rh - v);
    if (round) { const rr = Math.hypot((u - rw / 2) / (rw / 2), (v - rh / 2) / (rh / 2)); if (rr > 1) continue; e = (1 - rr) * Math.min(rw, rh) / 2; }
    if (e < 0) continue;
    let c;
    if (!round && (along === 'v' ? (v < 3 || v > rh - 3) && (x & 1) : (u < 3 || u > rw - 3) && (y & 1))) c = ramp('#e8e0c8', 4, 2)[2];   // the fringe (a runner's: at its two ends)
    else if (e < 4) c = step(C[1], 0.45, x, y, 0.3);
    else if (e < 7) c = step(C[2], 0.5 + ((Math.floor(u / 4) + Math.floor(v / 4)) & 1 ? 0.15 : -0.1), x, y, 0.3);
    else {
      // the medallion: one in the middle - a runner's, one every stretch of its length
      const per = along ? Math.max(rw, rh) / Math.max(1, Math.round(Math.max(rw, rh) / 40)) : 0;
      const mu = along === 'h' ? ((u % per) - per / 2) / per * 0.5 : (u - rw / 2) / rw, mv = along === 'v' ? ((v % per) - per / 2) / per * 0.5 : (v - rh / 2) / rh;
      const m = round ? Math.hypot(mu, mv) * 1.3 : Math.abs(mu) + Math.abs(mv);
      c = step(m < 0.18 ? C[2] : C[0], 0.45 + (hash(Math.floor(u / 3), Math.floor(v / 3), seed) - 0.5) * 0.25 + (m < 0.22 && m > 0.16 ? -0.3 : 0), x, y, 0.4);
    }
    G.put(x, y, c, UP, 0);
  }
}

// ---- building the scene ---------------------------------------------------------------------------------------------
export class HomeArt {
  // Built a little at a time (work(ms) each frame: a phone never stalls on the way in - homeview.js draws the classic
  // view until it's ready), then lit the same way for each step of the day
  // (H71) prev: the drawing of the same home before a change of decor - its yard, walls, floor and furniture models are
  // kept where the change didn't touch them (a piece placed, moved or turned: only the furniture and the floor's shadows
  // and rugs are made again; the paint: the walls; a new floor: the floor), so a change is a moment, not seconds
  constructor(L, ap = 2, prev = null, id = 0) {
    this.L = L; this.ap = ap; this.tier = L.tier; this.arc = /^arcade/.test(L.key); this.sc = schemeOf(id); this.R = prev && prev.R && (prev.L.base || prev.L) === (L.base || L) ? prev.R : rooms(L);
    this.items = []; this.lamps = []; this.windows = []; this.floor = null;
    this.envKey = ''; this.people = new Map(); this.cars = new Map(); this.figs = new Map();
    this.prev = prev; this.models = new Map();
    this.ready = false; this.job = this.build(); this.lightJob = null;
  }
  *build() {
    const P = this.prev, same = !!P && P.ap === this.ap && (P.L.base || P.L) === (this.L.base || this.L) && !P.job;
    this.prev = null;
    const d = this.L.decor || {}, d0 = (same && P.L.decor) || {}, eq = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
    if (same) { this.models = P.models; this.figs = P.figs; this.yard = { G: P.yard.G, x: P.yard.x, y: P.yard.y }; } else this.buildYard();
    yield;
    if (same && P.floorBase && eq(d.floor, d0.floor)) this.floorBase = P.floorBase;
    yield* this.buildFloor();
    if (same && P.wallItems && eq(d.wall, d0.wall)) {
      this.wallItems = P.wallItems;
      for (const it of P.wallItems) this.items.push({ G: it.G, x: it.x, y: it.y, base: it.base, wall: it.wall });
      this.lamps.push(...P.lamps.filter((l) => l.kind === 'sconce'));
    } else yield* this.buildWalls();
    yield* this.buildFurniture();
  }
  // (H71) your pet's lit sprite: art v2's own dog or cat (as in the street), shaded where it stands
  pet(art, pose, d8, fr, x, y) {
    const key = `pet|${art}|${pose}|${d8}|${fr}`, pk = `${key}|${Math.round(x / 16)}|${Math.round(y / 16)}`;
    let c = this.people.get(pk);
    if (!c) {
      if (this.people.size > 160) this.people.clear();
      let G = this.figs.get(key);
      if (!G) { if (this.figs.size > 120) this.figs.clear(); G = animalSprite('pet:' + art, pose, d8, fr); this.figs.set(key, G); }
      const s = G.ap || 1;
      c = { cv: this.shade(G, x - G.ax * s, y - G.ay * s, s, this.E), ax: G.ax * s, ay: G.ay * s, w: G.w * s, h: G.h * s };
      this.people.set(pk, c);
    }
    return c;
  }
  // do the building and the lighting for up to ms; ready once it's all built and lit
  work(ms) {
    const t = performance.now();
    while (performance.now() - t < ms) {
      const j = this.job || this.lightJob;
      if (!j) break;
      if (j.next().done) { if (this.job) this.job = null; else this.lightJob = null; }
    }
    this.ready = !this.job && !!(this.floor && this.floor.cv && this.yard.cv) && this.items.every((it) => it.cv);
    return this.ready;
  }
  floorKind(tx, ty) {
    const f = this.L.floorAt && this.L.floorAt(tx, ty);   // (H67: a new floor laid in the room - shared/homedecor.js)
    if (f) return f[1] === '.' ? '.' : f[1];
    const ch = this.L.cell(tx, ty);
    if (ch === 'c' && /^lobby/.test(this.L.key)) return 'u';   // (H71: a lobby's landing - the red runner)
    if (ch === 'c' && this.arc) return 'a';   // (an arcade's carpet: floorPx)
    if (ch === 't' || ch === 'g' || ch === 'c' || ch === ':') return ch;
    const r = this.R.at(tx, ty);
    if (r && r.kind === 'garage') return 'g';
    if (r && (r.kind === 'bath')) return 't';
    if (r && r.kind === 'bed' && this.tier >= 2 && !r.tiles.some(([x, y]) => L4K(this.L, x, y))) return 'c';   // (a bedroom carpeted - not a great room with the kitchen in it)
    return '.';
  }
  // the ground round the place (H77, the HO6 concept: a home cut away in its lot): a lawn - mown in stripes round a good
  // house - with the path from the front door and the drive from the garage, flower beds along the front; a house's
  // white picket fence across the front and a wooden one round the back, its patio; a trailer's deck by its door and a
  // fenced patch of grass; a mansion's stone terrace behind it, a hedge along the front and the sea off its east side;
  // a yard of paving round an apartment (the furniture out there - the patio set, the mower, the raised beds, the lawn
  // chairs - is buildFurniture's: yardThings)
  buildYard() {
    const L = this.L, ap = this.ap, M = YARD, G = new GBuf(Math.ceil((L.w + 2 * M) / ap), Math.ceil((L.h + 2 * M) / ap));
    const key = L.key, paved = /^(apartment|studio|penthouse|lobby|arcade|bath)/.test(key), house = key === 'house', trailer = key === 'trailer', mansion = key === 'mansion';
    const grass = ramp(['#7a8a3e', '#6a9236', '#5e9a34', '#4e9a3a'][this.tier], 6, 3), pave = ramp('#b8b0a0', 6, 3), conc = ramp('#9c9a94', 6, 3);
    const stone = ramp('#d8ceb8', 6, 3), plank = ramp('#9a6c44', 6, 3), board = ramp('#7a5034', 6, 3), white = ramp('#eeeae0', 5, 2), soil = ramp('#5a3e2a', 5, 2);
    const hedge = ramp('#3e6a2e', 6, 3), sea = ramp('#2e6a9a', 6, 3), rock = ramp('#7a7068', 6, 3), roof = ramp(['#6a5a4a', '#5a4a44', '#4a4a52', '#3a3e48'][this.tier] || '#5a4a44', 6, 3);
    const E = T - WALL_IN, H = L.h, W = L.w, front = H - E;
    let r0 = L.cols, r1 = -1;
    for (let tx = 0; tx < L.cols; tx++) if (L.cell(tx, L.rows - 1) === 'R') { r0 = Math.min(r0, tx); r1 = Math.max(r1, tx); }
    const dx0 = r0 * T, dx1 = (r1 + 1) * T, door = L.door;
    for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) {
      const wx = x * ap - M, wy = y * ap - M;
      if (wx >= E && wy >= E && wx < W - E && wy < front) continue;   // (the floor's)
      if (L.tower) { G.put(x, y, towerOutside(levelOf(L.tower), wx, wy, W, H, E, x, y), UP, 0); continue; }   // (no lawn thirty floors up)
      if (key === 'upper') {   // (a floor upstairs - the home upgrades: the roofs round it, shingles in rows, the gutter's line)
        const e = Math.min(wx + M, wy + M, W + M - wx, H + M - wy);
        G.put(x, y, step(roof, 0.5 + ((Math.floor(wy / 8) + (Math.floor((wx + (Math.floor(wy / 8) & 1) * 6) / 12))) & 1 ? 0.08 : -0.06) + (wy % 8 < 1 ? -0.35 : 0) + (e < 6 ? -0.3 : 0) + (hash(wx >> 2, wy >> 2, 3) - 0.5) * 0.15, x, y, 0.4), UP, 0);
        continue;
      }
      if (key === 'cellar') {   // (the basement: packed earth and the footings' stone round it)
        const e = Math.min(Math.abs(wx - E / 2), Math.abs(wy - E / 2), Math.abs(W - E / 2 - wx), Math.abs(H - E / 2 - wy));
        G.put(x, y, e < 14 ? step(rock, 0.45 + (hash(wx >> 3, wy >> 2, 6) - 0.5) * 0.5 + (wx % 16 < 1 || wy % 8 < 1 ? -0.3 : 0), x, y, 0.4) : step(soil, 0.35 + (vnoise(wx, wy, 10, 4) - 0.5) * 0.3 + (hash(x, y, 7) - 0.5) * 0.2, x, y, 0.5), UP, 0);
        continue;
      }
      const pathX = door && Math.abs(wx - door.x) < 16, path = pathX && wy >= front, drive = r1 >= 0 && wy >= front && wx >= dx0 && wx < dx1;
      const gr = () => step(grass, 0.5 + (vnoise(wx, wy, 14, 2) - 0.5) * 0.3 + (hash(x, y, 5) - 0.5) * 0.25 + (this.tier >= 2 && !paved ? ((Math.floor((wx + 400) / 24) & 1) ? 0.07 : -0.05) : 0), x, y, 0.6);
      const pavers = (P, s = 16) => step(P, 0.55 + ((((wx % s) + s) % s < 1 || (((wy % s) + s) % s) < 1) ? -0.3 : (hash(Math.floor(wx / s), Math.floor(wy / s), 3) - 0.5) * 0.2), x, y, 0.3);
      let c;
      if (mansion && wx >= W + M - 30) {   // the sea off the east side, the rocks along its edge
        const e = wx - (W + M - 30) + Math.sin(wy * 0.08) * 4;
        c = e < 8 ? step(rock, 0.45 + (hash(wx >> 2, wy >> 2, 6) - 0.5) * 0.6, x, y, 0.4) : step(sea, 0.5 + Math.sin(wy * 0.2 + wx * 0.1) * 0.12 + (hash(wx >> 1, wy >> 1, 2) > 0.94 ? 0.5 : 0), x, y, 0.4);
      } else if (drive) c = step(conc, 0.5 + (vnoise(wx, wy, 20, 7) - 0.5) * 0.2 + (wy % 48 < 1 ? -0.2 : 0), x, y, 0.4);
      else if (paved) c = pavers(pave);
      else if (mansion && wy < E) c = pavers(stone, 24);   // the terrace behind it
      else if (mansion && wy >= front && wy < front + 30) c = pavers(stone, 24);   // the forecourt
      else if (mansion && wy >= H + M - 14) c = step(hedge, 0.5 + (vnoise(wx, wy, 6, 3) - 0.5) * 0.6 + (wy >= H + M - 4 ? -0.3 : 0), x, y, 0.5);   // the hedge along the front
      else if (trailer && wy >= front && wy < front + 30 && door && Math.abs(wx - door.x) < 34) c = step(plank, 0.55 + (wx % 8 < 1 ? -0.35 : 0) + (hash(Math.floor(wx / 8), 1, 4) - 0.5) * 0.2, x, y, 0.3);   // the deck
      else if (path) c = pavers(pave);
      else if (house && wy >= H + M - 16 && wy < H + M - 8 && !pathX) {   // the picket fence across the front
        const u = ((wx % 6) + 6) % 6;
        c = wy === H + M - 12 || wy === H + M - 13 ? step(white, 0.5, x, y, 0.2) : u < 3 ? step(white, wy < H + M - 14 ? 0.8 : 0.55, x, y, 0.2) : gr();
      } else if (house && wy >= H + M - 8 && wy < H + M - 6 && !pathX) c = step(grass, 0.1, x, y, 0.3);   // its shadow
      else if ((house || trailer) && (wy < -M + 10 || wx < -M + 8 || wx >= W + M - 8) && !(wy >= H + M - 16)) {   // a wooden fence round the back and the sides
        const along = wy < -M + 10 ? wx : wy;
        c = step(board, 0.5 + (((along % 10) + 10) % 10 < 1 ? -0.4 : 0) + (wy < -M + 3 || wx < -M + 2 || wx >= W + M - 2 ? 0.25 : 0), x, y, 0.3);
      } else if (house && wx >= 6 && wx < 128 && wy >= -M + 16 && wy < -4) c = pavers(stone);   // the patio behind it
      else if (this.tier >= 1 && wy >= front && wy < front + 14 && !path && !(trailer && door && Math.abs(wx - door.x) < 34)) {   // a flower bed along the front
        c = step(soil, 0.5 + (hash(wx >> 1, wy >> 1, 4) - 0.5) * 0.4, x, y, 0.3);
        if (hash(wx >> 2, wy >> 2, 8) > 0.55) c = hash(wx >> 2, wy >> 2, 2) > 0.5 ? step(hedge, 0.6, x, y, 0.3) : [[220, 70, 80], [240, 200, 70], [180, 120, 220], [240, 240, 230]][Math.floor(hash(wx >> 2, 1, 9) * 4)];
      } else c = gr();
      G.put(x, y, c, UP, 0);
    }
    this.yard = { G, x: -M, y: -M };
  }
  // (H77) the yard's furniture: where it stands round each kind of home - [kind, x, y, w, d] (px; y the back of it); the
  // raised beds at the back, where a home's garden plots are on its lot (H61: server/systems/gardening.js)
  yardThings() {
    const L = this.L, W = L.w, H = L.h, M = YARD, k = L.key;
    if (k === 'house') return [['patio', 30, -M + 14, 64, 56], ['mower', 160, -M + 26, 32, 32], ['bed', W - 220, -M + 22, 64, 32], ['bed', W - 140, -M + 22, 64, 32]];
    if (k === 'trailer') return [['chair', W - 60, -M + 22, 32, 32]];   // (a shack has no garden plots: H61)
    if (k === 'mansion') return [['patio', 120, -M + 10, 64, 56], ['chair', 260, -M + 24, 32, 32], ['chair', 300, -M + 24, 32, 32], ['bed', W - 330, -M + 22, 64, 32], ['bed', W - 250, -M + 22, 64, 32], ['chair', W - 150, -M + 24, 32, 32]];
    void H;
    return [];
  }
  *buildFloor() {
    const L = this.L, ap = this.ap;
    const G = this.floorBase ? cloneG(this.floorBase) : new GBuf(Math.ceil(L.w / ap), Math.ceil(L.h / ap));   // (H71: the bare floor kept from before a change of decor)
    if (!this.floorBase) {
      for (let y = 0; y < G.h; y++) {
        for (let x = 0; x < G.w; x++) {
          const wx = x * ap, wy = y * ap;
          let tx = Math.floor(wx / T), ty = Math.floor(wy / T);
          if (WALLISH.has(L.cell(tx, ty))) {   // (H77: a thin wall - the rest of its tile is the floor of the room beside it, or outside)
            const o = this.besideWall(tx, ty, wx - tx * T, wy - ty * T);
            if (!o) continue;
            tx = o[0]; ty = o[1];
          }
          const f = this.L.floorAt && this.L.floorAt(tx, ty);
          const fk = this.floorKind(tx, ty);
          G.put(x, y, (L.bath && bathFloor(L.bath, fk, wx, wy, x, y)) || floorPx(fk, f ? f[2] : this.tier, wx, wy, x, y, f ? 0 : this.sc), UP, 0);
        }
        if (y % 24 === 23) yield;
      }
      // a threshold across each doorway, along the wall it's in
      const sill = ramp(this.tier >= 2 ? '#c8b89a' : '#6a5038', 4, 2);
      for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
        if (L.cell(tx, ty) !== '+') continue;
        const across = WALLISH.has(L.cell(tx - 1, ty)) || WALLISH.has(L.cell(tx + 1, ty));   // (in a wall running east-west)
        for (let y = Math.floor(ty * T / ap); y < (ty + 1) * T / ap; y++) for (let x = Math.floor(tx * T / ap); x < (tx + 1) * T / ap; x++) {
          const u = x * ap - tx * T, v = y * ap - ty * T, k = across ? v : u;
          if (k >= 11 && k < 21) G.put(x, y, step(sill, k === 11 || k === 20 ? 0.2 : 0.6, x, y, 0.3), UP, 0);
        }
      }
      this.floorBase = cloneG(G);
    }
    // a soft shadow along the foot of every wall's face (the walls stand up - H77: their thin lines)
    const WM = this.wallMask();
    for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) {
      if (WM.on(x, y)) continue;
      let k = 1; while (k <= 4 && !WM.on(x, y - k)) k++;
      if (k > 4) continue;
      const j = (y * G.w + x) * 4, m = 0.55 + k * 0.08;
      G.col[j] *= m; G.col[j + 1] *= m; G.col[j + 2] *= m;
    }
    // a soft shadow under each piece of furniture, a little to the south-east (the light's from the windows behind)
    for (const p0 of L.pieces) {
      if (p0.flat || p0.wall || p0.hang) continue;   // (H67: a rug, a picture or a TV on the wall; 12-16: a chandelier overhead)
      const p = p0.ch === 'P' ? { x: p0.x + 8, y: p0.y + 12, w: p0.w - 16, h: p0.h - 14 } : p0;   // (a plant's pot: a small one)
      for (let y = Math.floor((p.y + 3) / ap); y < (p.y + p.h + 5) / ap; y++) for (let x = Math.floor((p.x + 2) / ap); x < (p.x + p.w + 4) / ap; x++) {
        if (!G.inside(x, y)) continue;
        const j = (y * G.w + x) * 4, e = Math.min(x * ap - p.x - 2, y * ap - p.y - 3, p.x + p.w + 4 - x * ap, p.y + p.h + 5 - y * ap), m = e < 3 ? 0.84 : 0.7;
        G.col[j] *= m; G.col[j + 1] *= m; G.col[j + 2] *= m;
      }
    }
    // the garage's bays painted on the floor, and an oil stain
    for (const b of L.bays) for (let y = Math.floor((b.y - 56) / ap); y < (b.y + 56) / ap; y++) for (const ex of [b.x - CAR_IN.w / 2 - 6, b.x + CAR_IN.w / 2 + 4]) for (let k = 0; k < 2; k += ap) G.put(Math.floor((ex + k) / ap), y, ramp('#e8d890', 4, 2)[1], UP, 0);
    // rugs, by the price: in front of the couch, by the bed, under the table; the mat inside the front door
    const t = this.tier;
    if (t >= 1) for (const p of L.pieces) {
      let r = null;
      if (p.ch === 'C') r = p.w > p.h ? { x: p.x - 4, y: p.y - 60, w: p.w + 16, h: 52 } : this.L.solid(p.tx - 1, p.ty) ? { x: p.x + p.w + 6, y: p.y + 4, w: 64, h: p.h - 8 } : { x: p.x - 70, y: p.y + 4, w: 64, h: p.h - 8 };
      else if (p.ch === 'B') r = { x: p.x - 8, y: p.y + 12, w: p.w + 16, h: p.h + 10 };
      else if (p.ch === 'T' && t >= 2) r = { x: p.x - 6, y: p.y - 6, w: p.w + 12, h: p.h + 12 };
      if (r) rug(G, ap, r.x, r.y, r.w, r.h, t, p.tx * 7 + p.ty);
    }
    if (L.door && this.arc) {   // (an arcade's way out: a lit mat inside the door, a green EXIT glow over it)
      for (let y = Math.floor((L.door.y - T / 2 - 22) / ap); y < (L.door.y - T / 2 - 2) / ap; y++) for (let x = Math.floor((L.door.x - 26) / ap); x < (L.door.x + 26) / ap; x++) {
        const e = Math.min(x * ap - L.door.x + 26, L.door.x + 26 - x * ap, y * ap - L.door.y + T / 2 + 22, L.door.y - T / 2 - 2 - y * ap);
        G.put(x, y, e < 3 ? [90, 255, 140] : step(ramp('#2a2a34', 4, 2), 0.5 + ((x + y) & 1 ? 0.1 : 0), x, y, 0.3), UP, 0, e < 3 ? [90, 255, 140, 200] : null);
      }
      this.lamps.push({ x: L.door.x, y: L.door.y - T / 2 - 6, z: 30, kind: 'neon', c: [0.4, 1.3, 0.6] });
    } else if (L.door) rug(G, ap, L.door.x - 20, L.door.y - T / 2 - 18, 40, 16, Math.min(1, t), 5);
    for (const p of L.pieces) if (p.flat) rug(G, ap, p.x + 3, p.y + 3, p.w - 6, p.h - 6, Math.max(1, t), p.tx * 5 + p.ty * 3 + p.dec, p.k, p.s === undefined ? -1 : p.s);   // (H67: the rugs you've put down; 12-16: their kinds and looks)
    this.floor = { G, x: 0, y: 0 };
  }
  // (H77) which tile's floor shows at (u, v) in wall tile tx, ty, beside its thin line: the room on that side (null: outside)
  besideWall(tx, ty, u, v) {
    const L = this.L, W = WALL_IN, m0 = (T - W) / 2;
    const bx = tx === 0 ? T - W : tx === L.cols - 1 ? 0 : m0, by = ty === 0 ? T - W : ty === L.rows - 1 ? 0 : m0;
    const sx = u < bx ? -1 : u >= bx + W ? 1 : 0, sy = v < by ? -1 : v >= by + W ? 1 : 0;
    const ok = (x, y) => x >= 0 && y >= 0 && x < L.cols && y < L.rows && !WALLISH.has(L.cell(x, y));
    for (const [dx, dy] of [[sx, 0], [0, sy], [sx, sy]]) if ((dx || dy) && ok(tx + dx, ty + dy)) return [tx + dx, ty + dy];
    return null;
  }
  // (H77) the walls' lines as a mask at the drawing's grain
  wallMask() {
    if (this.WM) return this.WM;
    const L = this.L, ap = this.ap, MW = Math.ceil(L.w / ap), MH = Math.ceil(L.h / ap), m = new Uint8Array(MW * MH);
    for (const r of L.wallRects) for (let y = Math.floor(r.y / ap); y < Math.ceil((r.y + r.h) / ap); y++) for (let x = Math.floor(r.x / ap); x < Math.ceil((r.x + r.w) / ap); x++) m[y * MW + x] = 1;
    this.WM = { MW, MH, on: (x, y) => x >= 0 && y >= 0 && x < MW && y < MH && m[y * MW + x] === 1 };
    return this.WM;
  }
  // the walls (H77, the HO6 concept: thin dark lines with a lit top edge, cut low so you see in - a lobby's back wall
  // still full height with the flats' doors in it): a sprite for each row's lines that end at the same foot (sorted by
  // where they stand), the line's top and, where it ends going south, its face
  *buildWalls() {
    const L = this.L, ap = this.ap, t = this.tier, n0 = this.items.length, last = L.rows - 1, lobby = /^lobby/.test(L.key);
    const WM = this.wallMask(), groups = new Map();
    for (const r of L.wallRects) { const k = r.ty + '|' + (r.y + r.h); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    const dr = ramp(t >= 3 ? '#4a2a1c' : t >= 2 ? '#7a3a2a' : '#6a5038', 5, 2), steel = ramp('#a8acb2', 5, 2);
    for (const rs of groups.values()) {
      const ty = rs[0].ty, h = this.arc && ty === 0 ? HA : lobby && ty === 0 ? HF : HC, hp = Math.round(h / ap);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const r of rs) { x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x + r.w); y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y + r.h); }
      const gx0 = Math.floor(x0 / ap), gy0 = Math.floor(y0 / ap), gx1 = Math.ceil(x1 / ap), gy1 = Math.ceil(y1 / ap);
      const G = new GBuf(gx1 - gx0, gy1 - gy0 + hp), wx0 = gx0 * ap, wy0 = (gy0 - hp) * ap;
      for (const r of rs) for (let my = Math.floor(r.y / ap); my < Math.ceil((r.y + r.h) / ap); my++) for (let mx = Math.floor(r.x / ap); mx < Math.ceil((r.x + r.w) / ap); mx++) {
        const x = mx - gx0, wx = mx * ap, ctx = Math.floor(wx / T), ch = r.ch;
        if (!WM.on(mx, my + 1)) for (let k = 1; k <= hp; k++) {   // the face, south, where the line ends
          const y = my + 1 - gy0 + hp - k, v = (k - 1) * ap;
          let c;
          if (ch === 'D') c = step(dr, 0.45 + (v >= 4 && v < 6 && (wx - r.x) % 16 > 10 ? 0.5 : 0), x, y, 0.3);   // (the front door, its handle)
          else c = this.facePx(ch, ctx, ty, wx, v, h, x, y);
          G.put(x, y, c, SOUTH, v);
          if (ch === '=' && this.inGlass(ctx, ty, wx, v)) G.flag[y * G.w + x] |= F_GLASS;
        }
        // the top: a dark line, its edges lit (the north and west brighter); a window's glass, the front door, the roller door
        const y = my - gy0, nN = WM.on(mx, my - 1), nS = WM.on(mx, my + 1), nW = WM.on(mx - 1, my), nE = WM.on(mx + 1, my);
        let c, glass = false;
        if (ch === '=' && nN && nS) { c = [150, 196, 226]; glass = true; }
        else if (ch === 'D' && nN && nS) c = step(dr, 0.5 + ((wx - r.x) % 16 < 2 ? -0.3 : 0), x, y, 0.3);
        else if (ch === 'R' && nN && nS) c = step(steel, 0.55 + (mx % 2 ? -0.2 : 0), x, y, 0.2);
        else if (!nN || !nW) c = step(RIM, 0.78, x, y, 0.2);
        else if (!nS || !nE) c = step(RIM, 0.3, x, y, 0.2);
        else c = step(CAP, 0.42 + (hash(mx >> 1, my >> 1, 4) - 0.5) * 0.1, x, y, 0.3);
        G.put(x, y, c, UP, h);
        if (glass) G.flag[y * G.w + x] |= F_GLASS;
      }
      if (lobby && ty === 0 && t >= 1) this.decorateBack(G, wx0, wy0, Math.floor(x0 / T), Math.floor((x1 - 1) / T), h);
      if (this.arc && ty === 0) this.neonBack(G, wx0, wy0, Math.floor(x0 / T), Math.floor((x1 - 1) / T));
      this.items.push({ G, x: wx0, y: wy0, base: y1 + (ty === last ? 1 : 0), wall: true });
      yield;
    }
    this.wallItems = this.items.slice(n0);   // (H71: kept for the next drawing after a change of decor)
  }
  inGlass(tx, ty, wx, v) { const u = wx - tx * T; return v >= 14 && v < 38 && u >= (L4ch(this.L, tx - 1, ty) ? 0 : 4) && u < (L4ch(this.L, tx + 1, ty) ? T : T - 4); }
  facePx(ch, tx, ty, wx, v, h, x, y) {
    const L = this.L, t = this.tier, last = L.rows - 1;
    if (this.arc && ty === 0) return v >= h - 7 && v < h - 5 ? [255, 90, 200] : step(ARCWALL, 0.5 + (wx % 16 < 1 ? -0.3 : 0) + (v < 4 ? -0.2 : 0) + (vnoise(wx, v, 10, 3) - 0.5) * 0.12, x, y, 0.4);   // (an arcade's back wall: dark panels, the pink tube along its top)
    if (ty === last) {   // the outside of the front wall (the roller door in it)
      if (ch === 'R') return step(ramp('#a8acb2', 5, 2), 0.5 + (v % 3 === 0 ? -0.35 : 0.1), x, y, 0.2);
      const kind = L.key === 'trailer' ? 0 : L.key === 'apartment' || /^lobby/.test(L.key) ? 1 : L.key === 'mansion' ? 3 : 2;
      return step(ramp(kind === 2 ? SIDING[this.sc] : OUTSIDE[kind], 5, 2), 0.5 + (kind === 0 ? (wx % 6 < 1 ? -0.3 : 0) : kind === 1 ? ((v % 4 === 0 || (wx + (Math.floor(v / 4) & 1) * 4) % 9 === 0) ? -0.35 : 0) : kind === 2 ? (v % 4 === 0 ? -0.25 : 0) : (v % 7 === 0 || wx % 14 === 0 ? -0.2 : 0)), x, y, 0.3);
    }
    const u = wx - tx * T;
    if (ch === 'U' || ch === 'E') {   // (H71) a flat's door along a lobby's landing, its brass number plate; the lift's steel doors
      const lt = L.cell(tx - 1, ty) === ch, rt = L.cell(tx + 1, ty) === ch;
      if (ch === 'E') {
        if (!lt && v >= 38 && v < 42 && u >= T - 6) return [240, 190, 80];   // (the floor lamp over it)
        if (v < 37 && (u >= 3 || lt) && (u < T - 3 || rt)) return step(ramp('#a8b0b8', 5, 2), 0.6 + ((u === T - 1 && rt) || (u === 0 && lt) ? -0.6 : 0) + (u % 7 === 0 ? -0.1 : 0), x, y, 0.2);
        if (v < 39) return step(ramp('#5a6068', 4, 2), 0.5, x, y, 0.2);
      } else {
        const dr = ramp(t >= 3 ? '#4a2a1c' : t >= 2 ? '#7a3a2a' : t >= 1 ? '#3e5a4a' : '#6a5038', 5, 2);
        if (v < 35 && u >= 5 && u < T - 5) return step(dr, 0.5 + ((v === 18 || u === 9 || u === T - 10) ? -0.25 : 0) + (u === T - 9 && v >= 15 && v < 18 ? 0.7 : 0) + (v >= 28 && v < 32 && u >= 13 && u < 19 ? 0.6 : 0), x, y, 0.3);
        if (v < 37 && u >= 3 && u < T - 3) return step(ramp(t >= 2 ? '#f0ece0' : '#5a4636', 4, 2), 0.55, x, y, 0.2);
      }
    }
    if ((u < 3 && L.cell(tx - 1, ty) === '+') || (u >= T - 3 && L.cell(tx + 1, ty) === '+')) return step(ramp(t >= 2 ? '#f0ece0' : LOOK[t].wood, 4, 2), u === 1 || u === T - 2 ? 0.75 : 0.4, x, y, 0.2);   // a doorway's casing
    if (v < 3) return step(ramp(t >= 2 ? '#f0ece0' : '#5a4636', 4, 2), 0.5, x, y, 0.2);   // the skirting
    const r = this.R.at(tx, ty + 1) || this.R.at(tx, ty + 2);
    const kind = r ? r.kind : 'living';
    if (ch === '=') {
      if (this.inGlass(tx, ty, wx, v)) return [120, 160, 200];   // (the sky's colour comes with the light: relight)
      const frame = v >= 12 && v < 40 && u >= 2 && u < T - 2;
      if (frame) return step(ramp(t >= 2 ? '#f0ece4' : '#a08a6a', 4, 2), v < 14 ? 0.3 : 0.6, x, y, 0.2);
      if (t >= 1 && v >= 12 && v < 44 && (u < 4 || u >= T - 4) && !L4ch(L, tx + (u < 4 ? -1 : 1), ty)) return step(ramp(LOOK[t].cover, 5, 2), 0.5 + (wx % 3 === 0 ? -0.2 : 0), x, y, 0.3);   // the curtains
    }
    const paint = L.paintAt && L.paintAt(tx, ty);   // (H67: the room's walls painted - shared/homedecor.js)
    if (paint) return step(ramp(paint, 6, 3), 0.55 + (t >= 1 && (wx % 10 < 1) ? -0.06 : 0) + (vnoise(wx, v, 12, 3) - 0.5) * 0.08, x, y, 0.4);
    if (kind === 'garage') return step(ramp('#9a9a96', 6, 3), 0.55 + (v % 8 === 0 || (wx + (Math.floor(v / 8) & 1) * 8) % 16 === 0 ? -0.25 : 0), x, y, 0.3);
    if (L.tower) return step(ramp(TOWER_FLOORS[L.tower - 1].wall || TOWER_WALL[levelOf(L.tower) - 1], 6, 3), 0.5 + (wx % 32 < 1 ? -0.3 : v % 24 === 0 ? -0.18 : 0) + (vnoise(wx, v, 12, 3) - 0.5) * 0.08, x, y, 0.4);   // (big plain panels, a joint between them)
    if (L.key === 'trailer' || L.bath) return step(ramp(L.bath ? (BATH_STYLE[L.bath] || BATH_STYLE.sento).wall : '#9a7a56', 6, 3), 0.5 + (wx % 8 < 1 ? -0.3 : 0) + (hash(wx >> 3, 1, 3) - 0.5) * 0.2, x, y, 0.4);   // wood panelling (a bathhouse's: its house's walls - props-bath.js BATH_STYLE)
    const base = tinted(PAPER[kind][t] || PAPER.living[t], this.sc, kind === 'kitchen' || kind === 'bath' ? 0.2 : 0.4);
    if (kind === 'bath' || kind === 'kitchen') return step(ramp(base, 5, 2), 0.55 + (wx % 8 < 1 || v % 8 === 0 ? -0.25 : 0), x, y, 0.3);
    if (t >= 2 && v < h * 0.4 && h > HC) return step(ramp(LOOK[t].wood, 5, 2), 0.5 + (v === Math.floor(h * 0.4) - 1 ? 0.3 : wx % 12 < 1 ? -0.2 : 0), x, y, 0.3);   // the wainscot
    return step(ramp(base, 6, 3), 0.55 + (t >= 1 && (wx % 10 < 1) ? -0.08 : 0) + (vnoise(wx, v, 12, 3) - 0.5) * 0.1, x, y, 0.4);
  }
  decorateBack(G, wx0, wy0, tx0, tx1, h) {
    const L = this.L, ap = this.ap, t = this.tier;
    for (let tx = tx0; tx <= tx1; tx++) {
      const ch = L.cell(tx, 0), below = L.cell(tx, 1);
      if (ch !== '#' || !FLOORISH.has(below) || hash(tx, t, 21) > 0.45) continue;
      if (L4ch(L, tx - 1, 0) || L4ch(L, tx + 1, 0)) continue;
      // a picture in a frame
      const pw = 18, ph = 14, u0 = tx * T + 7, v0 = 18;
      const sc = ramp(['#4a7aa8', '#c87a4a', '#5a8a5a'][Math.floor(hash(tx, 3, 5) * 3)], 5, 2);
      for (let v = v0; v < v0 + ph; v++) for (let u = u0; u < u0 + pw; u++) {
        const x = Math.floor((u - wx0) / ap), y = Math.floor(((1) * T - v - wy0) / ap);
        const fr = u < u0 + 2 || u >= u0 + pw - 2 || v < v0 + 2 || v >= v0 + ph - 2;
        G.put(x, y, fr ? step(ramp(t >= 3 ? '#d8b050' : '#6a4a2a', 4, 2), 0.5, x, y, 0.2) : step(sc, (v - v0) / ph * 0.8 + 0.1, x, y, 0.5), SOUTH, v);
      }
      if (t >= 2 && hash(tx, 9, 2) > 0.5) {   // a wall lamp beside it
        this.lamps.push({ x: tx * T + 29, y: T + 2, z: 36, kind: 'sconce' });
        for (let v = 30; v < 40; v++) for (let uu = tx * T + 27; uu < tx * T + 32; uu++) {
          const x = Math.floor((uu - wx0) / ap), y = Math.floor((T - v - wy0) / ap), lit = v >= 33;
          G.put(x, y, lit ? [250, 226, 170] : [176, 140, 70], SOUTH, v, lit ? [255, 214, 140, 200] : null);
        }
      }
    }
    void h;
  }
  // (11-07) an arcade's back wall: its neon - the AC1 concept's palm, game pad, bolt - over the machines, every few tiles
  neonBack(G, wx0, wy0, tx0, tx1) {
    const ap = this.ap;
    for (let tx = tx0 + 2, k = 0; tx <= tx1 - 2; tx += 5, k++) {
      const [c, rows] = NEON[(k + this.L.cols) % NEON.length], u0 = tx * T + 2, v0 = HA - 10;
      rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') { const x = Math.floor((u0 + i * ap - wx0) / ap), v = v0 - j * ap, y = Math.floor((T - v - wy0) / ap); G.put(x, y, c.map((q) => Math.min(255, q + 40)), SOUTH, v, [...c, 230]); } });
      this.lamps.push({ x: u0 + 14, y: T + 6, z: v0 - 8, kind: 'neon', c: c.map((q) => q / 200) });
    }
  }
  // the furniture: each piece a voxel model turned to face the room
  *buildFurniture() {
    const L = this.L, ap = this.ap;
    const wall = (x, y) => WALLISH.has(L.cell(x, y));
    for (const p of L.pieces) {
      const make = (L.tower && TOWER_MAKERS[p.ch]) || (L.bath && ((BATH_STYLE[L.bath] || BATH_STYLE.sento).makers[p.ch] || BATH_MAKERS[p.ch])) || MAKERS[p.ch];
      if (!make) continue;
      if (p.flat) continue;   // (H67: a rug - drawn on the floor)
      let face = 's';
      if (p.face) face = p.face;   // (H67: the shop's pieces face the way you turned them)
      else if (p.ch === 'Z' || p.ch === 'M' || p.ch === '^' || (L.tower && p.w >= p.h) || (L.bath && '!_$@u'.includes(p.ch)) || (this.arc && 'j7456G'.includes(p.ch))) face = 's';   // (an arcade's machines: played from the south - shared/homelayout.js PLANS.arcade)   // (a bathhouse's baths, pools, sauna, heated floor: drawn facing the camera)   // (^: a home's stairs between its floors - homeups.js)   // (H71: a lobby's stairs climb away to the back wall; the mailboxes on it)
      else if (p.ch === 'C' || p.ch === 'O') face = p.h > p.w ? (wall(p.tx - 1, p.ty) ? 'e' : 'w') : wall(p.tx, p.ty + p.th) ? 'n' : 's';
      else if (p.ch === 'V') { const c = L.pieces.find((q) => q.ch === 'C'); face = c ? (c.y + c.h <= p.y && Math.abs(c.x + c.w / 2 - p.x - p.w / 2) < p.y - c.y ? 'n' : 's') : wall(p.tx, p.ty + p.th) ? 'n' : 's'; }   // (the couch north of it: it faces north - it measured that the wrong way round, so a set against the south wall faced the wall: the owner, 10-16, "A TV faces the wall"; no couch: away from the wall it stands against)   // (seen from the side a set is a sliver: it faces the camera unless the couch is north of it)
      else if (p.ch !== 'T' && p.ch !== 'P' && p.ch !== 'B') face = wall(p.tx, p.ty - 1) ? 's' : wall(p.tx, p.ty + p.th) ? 'n' : wall(p.tx - 1, p.ty) ? 'e' : wall(p.tx + p.tw, p.ty) ? 'w' : 's';
      const side = face === 'e' || face === 'w', mw = side ? p.h : p.w, md = side ? p.w : p.h;
      const head = { s: 0, n: Math.PI, e: -Math.PI / 2, w: Math.PI / 2 }[face];
      // (12-16) a piece's look - the one its owner chose (p.s: shared/homedecor.js looks); a painting hung before then: by where it hangs, as it was
      const look = p.s !== undefined ? p.s : p.ch === 'a' ? (p.tx * 3 + p.ty + p.dec) % 3 : 0;
      const seed = L.bath ? p.tx * 7 + p.ty : p.ch === '^' ? ({ u: 1, up: 1, d: 2, down: 2, ud: 3 }[L.stairsKind] || 1) : 0, mk = `${p.ch}|${mw}|${md}|${this.tier}|${seed}|${look}|${face}`;
      let G = this.models.get(mk);   // (H71: a model made once - a change of decor makes only the new pieces)
      if (!G) { G = make(mw, md, this.tier, seed, look, face).render(head, { px: ap, dither: 0.35 }); this.models.set(mk, G); }
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const it = { G, x: cx - G.ax * ap, y: cy - G.ay * ap, base: p.y + p.h, piece: p };
      if ('VAblvj'.includes(p.ch) || LIT.has(p.ch)) it.remake = (on) => make(mw, md, this.tier, on, look).render(head, { px: ap, dither: 0.35 });
      if (PIECE_GLOW[p.ch] && !L.bath) { const [gz, gk] = PIECE_GLOW[p.ch]; this.lamps.push({ x: cx, y: cy, z: gz, kind: gk, c: gk === 'neon' ? (p.ch === '~' ? NEON_RGB[((look % 6) + 6) % 6] : [255, 170, 70]).map((q) => q / 200) : undefined }); }   // (12-16: the decorations that light the room)
      if (p.wall) { it.base = p.face === 's' ? p.y + 2 : p.y + p.h; }   // (H67: hung on the wall: sorted with the wall behind it)
      if (p.ch === 'l') this.lamps.push({ x: cx, y: cy, z: 54, kind: 'lamp' });
      if (p.ch === 'b') this.lamps.push({ x: cx - 4, y: cy - 1, z: 34, kind: 'lamp' });
      if (p.ch === 'v') this.lamps.push({ x: cx, y: cy, z: 30, kind: 'tv' });
      this.items.push(it);
      if (p.ch === 'A') this.lamps.push({ x: p.x + 9, y: p.y + 18, z: 44, kind: 'lamp' });
      if (p.ch === 'V') this.lamps.push({ x: cx, y: cy, z: 24, kind: 'tv' });
      if (p.ch === 'j' && !this.arc) this.lamps.push({ x: cx, y: cy + 8, z: 36, kind: 'tv' });   // (H77: an arcade cabinet's screen)
      if (this.arc && ARC_GLOW[p.ch]) { const [c, z, n] = ARC_GLOW[p.ch], k = n ? Math.max(1, Math.round(p.w / T)) : 1; for (let i = 0; i < k; i++) this.lamps.push({ x: p.x + (i + 0.5) * p.w / k, y: p.y + p.h - (p.ch === 'G' ? 12 : 4), z, kind: 'neon', c }); }   // (an arcade's machines light the floor in front of them)
      if (L.bath && (p.ch === 'y' || p.ch === '!')) this.lamps.push({ x: cx, y: cy, z: 20, kind: 'lamp' });   // (the hot stones' glow, a sauna's stove)
      if (L.bath && (p.ch === 'u' || p.ch === '@')) for (let k = 0; k < Math.max(2, Math.round(p.w / 96)); k++) this.lamps.push({ x: p.x + (k + 0.5) * p.w / Math.max(2, Math.round(p.w / 96)), y: p.y - 8, z: 60, kind: 'lamp' });   // (the paper lanterns over the bath, the stone lanterns round a rock pool)
      yield;
    }
    for (const [k, x, y, w, d] of this.yardThings()) {   // (H77) out in the yard
      const mk = `yard|${k}|${w}|${d}|${this.tier}|${x}`;
      let G = this.models.get(mk);
      if (!G) { G = YARD_MAKERS[k](w, d, this.tier, Math.abs(x) % 3).render(0, { px: ap, dither: 0.35 }); this.models.set(mk, G); }
      this.items.push({ G, x: x + w / 2 - G.ax * ap, y: y + d / 2 - G.ay * ap, base: y + d });
    }
  }

  // ---- the light --------------------------------------------------------------------------------------------------
  // d: daylight 0 night .. 1 day. The day comes in through the windows; at night each room's light and the lamps are on.
  env(d) {
    if (this.arc) return this.arcEnv();
    const L = this.L, night = 1 - d, dusk = Math.max(0, 1 - Math.abs(d - 0.5) * 3);
    const amb = [0.2 + 0.58 * d + 0.08 * dusk, 0.21 + 0.53 * d, 0.3 + 0.42 * d - 0.06 * dusk];
    const lights = [];
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) if (L.cell(tx, ty) === '=' && !L4ch(L, tx - 1, ty) && !L4ch(L, tx, ty - 1)) {
      // (H77: a window in any outside wall - the light comes in on the room's side of it)
      let n = 1, down = 0; if (L.cell(tx + 1, ty) === '=') { while (L.cell(tx + n, ty) === '=') n++; } else while (L.cell(tx, ty + down + 1) === '=') down++;
      const x = tx === 0 ? T + 6 : tx === L.cols - 1 ? tx * T - 6 : (tx + n / 2) * T, y = ty === 0 ? T + 6 : ty === L.rows - 1 ? ty * T - 6 : (ty + (down + 1) / 2) * T;
      if (d > 0.05) lights.push({ x, y, z: 30, r: 150 + (n + down) * 20, c: dusk > 0.3 ? [1.1, 0.7, 0.4] : [0.95, 0.92, 0.82], k: 0.75 * d });
      else lights.push({ x, y, z: 30, r: 90, c: [0.35, 0.45, 0.8], k: 0.25 });   // (the moon and the city's glow)
    }
    if (night > 0.25) {
      for (const r of this.R.list) {
        const w = (r.x1 - r.x0 + 1) * T, h = (r.y1 - r.y0 + 1) * T;
        lights.push({ x: (r.x0 + r.x1 + 1) / 2 * T, y: (r.y0 + r.y1 + 1) / 2 * T, z: 70, r: Math.max(w, h) * 0.8 + 70, c: r.kind === 'garage' || r.kind === 'bath' ? [0.95, 0.97, 1.0] : [1.2, 0.86, 0.54], k: 1.0 * night });
      }
      for (const l of this.lamps) if (l.kind !== 'tv') lights.push({ x: l.x, y: l.y, z: l.z, r: l.kind === 'lamp' ? 110 : 80, c: l.kind === 'neon' && l.c ? l.c : [1.25, 0.85, 0.5], k: (l.kind === 'neon' ? 0.7 : 0.9) * night });   // (a neon sign's own colour: 12-16)
    }
    for (const l of this.lamps) if (l.kind === 'tv' && night > 0.25) lights.push({ x: l.x, y: l.y + 10, z: l.z, r: 90, c: [0.45, 0.6, 1.1], k: 0.45 * night });
    if (/^lobby/.test(L.key) && night > 0.25) for (let tx = 2; tx < L.cols - 1; tx += 4) lights.push({ x: (tx + 0.5) * T, y: 2.5 * T, z: 64, r: 150, c: [1.2, 0.88, 0.58], k: 0.75 * night });   // (H71: a lobby's ceiling lights along the hall and the landing)
    for (const l of lights) l.r2 = l.r * l.r;
    const sky = d > 0.6 ? [150 + 60 * d, 196 + 30 * d, 238] : d > 0.05 ? [236, 150 + 40 * d, 90 + 60 * d] : [26, 36, 70];
    return { d, amb, lights, sky, emiK: 0.35 + 0.9 * night, on: night > 0.25 ? 1 : 0 };
  }
  // (11-07) an arcade's light, the same day and night: a dim violet hall, a soft pool from each light over the aisles,
  // the machines' glow strongest
  arcEnv() {
    const L = this.L, lights = [];
    for (let ty = 2; ty < L.rows - 1; ty += 4) for (let tx = 3; tx < L.cols - 1; tx += 6) lights.push({ x: (tx + 0.5) * T, y: (ty + 0.5) * T, z: 90, r: 170, c: [0.8, 0.62, 0.95], k: 0.55 });
    for (const l of this.lamps) if (l.kind === 'neon') lights.push({ x: l.x, y: l.y, z: l.z, r: 88, c: l.c, k: 0.75 });
    for (const l of lights) l.r2 = l.r * l.r;
    return { d: 0, amb: [0.42, 0.38, 0.56], lights, sky: [26, 36, 70], emiK: 1.15, on: 1 };
  }
  // light a buffer whose top-left is at world (ox, oy) into a canvas
  shade(G, ox, oy, ap, E, cv, sky = false) {
    const w = G.w, h = G.h;
    if (!cv) cv = document.createElement('canvas');
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d'), id = g.createImageData(w, h), o = id.data, col = G.col, nrm = G.nrm, emi = G.emi, zz = G.z, fl = G.flag, Ls = E.lights;
    for (let i = 0, n = w * h; i < n; i++) {
      const j = i * 4;
      if (!col[j + 3]) continue;
      const px = i % w, py = (i / w) | 0;
      let nx = 0, ny = 0, nz = 1;
      if (nrm[j + 3]) { nx = nrm[j] / 127.5 - 1; ny = nrm[j + 1] / 127.5 - 1; nz = nrm[j + 2] / 127.5 - 1; }
      const Z = zz[i], X = ox + (px + 0.5) * ap, Y = oy + (py + 0.5) * ap + Z;
      const a = 0.66 + 0.34 * (nz * 0.5 + 0.5) + ny * 0.06;
      let r = E.amb[0] * a, gg = E.amb[1] * a, b = E.amb[2] * a;
      for (let k = 0; k < Ls.length; k++) {
        const Lk = Ls[k], dx = Lk.x - X, dy = Lk.y - Y, dz = Lk.z - Z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= Lk.r2) continue;
        const dd = Math.sqrt(d2) || 1, f = 1 - dd / Lk.r, ndl = (nx * dx + ny * dy + nz * dz) / dd;
        const q = f * f * (0.3 + 0.7 * Math.max(0, ndl)) * Lk.k;
        r += Lk.c[0] * q; gg += Lk.c[1] * q; b += Lk.c[2] * q;
      }
      // light in a few bands, dithered: the hand-shaded look of the street
      const lum = (r + gg + b) / 3, band = Math.max(0.12, Math.round(lum * 6 + bayer(px, py) * 0.7) / 6), s = band / Math.max(0.05, lum);
      r *= s; gg *= s; b *= s;
      let cr = col[j] * r, cg = col[j + 1] * gg, cb = col[j + 2] * b;
      if (sky && (fl[i] & F_GLASS)) { const k2 = 0.75; cr = cr * (1 - k2) + E.sky[0] * k2; cg = cg * (1 - k2) + E.sky[1] * k2; cb = cb * (1 - k2) + E.sky[2] * k2; if (E.d < 0.05 && hash(px, py, 3) > 0.93) { cr = 250; cg = 210; cb = 120; } }
      if (emi[j + 3]) { const e = (emi[j + 3] / 255) * E.emiK; cr += emi[j] * e; cg += emi[j + 1] * e; cb += emi[j + 2] * e; }
      o[j] = cr; o[j + 1] = cg; o[j + 2] = cb; o[j + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    return cv;
  }
  // light everything again for a new light (the time of day in eight steps)
  relight(d) {
    if (this.job) return;   // (still building)
    const q = Math.round(d * 8) / 8, key = String(q);
    if (key === this.envKey) return;
    this.envKey = key; this.E = this.env(q);
    this.people.clear(); this.cars.clear();
    this.lightJob = this.lightAll(this.E);
  }
  *lightAll(E) {   // (piece by piece: until it's done the rest keep the light they had)
    const ap = this.ap;
    const cv = this.shade(this.floor.G, 0, 0, ap, E, this.floor.cv2);
    this.floor.cv2 = this.floor.cv; this.floor.cv = cv;   // (two canvases: the one on screen is never half lit)
    yield;
    const yv = this.shade(this.yard.G, this.yard.x, this.yard.y, ap, { ...E, lights: [] }, this.yard.cv2);   // (outdoors: the sky's light only)
    this.yard.cv2 = this.yard.cv; this.yard.cv = yv;
    yield;
    for (const it of this.items) {
      if (it.remake && it.on !== E.on) { it.on = E.on; it.G = it.remake(E.on); }
      const c = this.shade(it.G, it.x, it.y, ap, E, it.cv2, !!it.wall);
      it.cv2 = it.cv; it.cv = c;
      if (it.piece && it.piece.use && !it.ol) it.ol = outline(it.G, null);
      else if (it.remake && it.piece && it.piece.use) it.ol = outline(it.G, it.ol);
      yield;
    }
  }

  // ---- what moves: you and your friends, the cars in the garage ---------------------------------------------------
  // a person's lit sprite: the street's own figure (art v2's people), shaded where they stand
  person(app, pose, dir8, frame, x, y) {
    const key = `${JSON.stringify(app)}|${pose}|${dir8}|${frame}`, pk = `${key}|${Math.round(x / 16)}|${Math.round(y / 16)}`;
    let c = this.people.get(pk);
    if (!c) {
      if (this.people.size > 160) this.people.clear();
      let G = this.figs.get(key);   // (the figure made once - a few ms - and shaded again only where it stands)
      if (!G) { if (this.figs.size > 120) this.figs.clear(); G = pedSprite(app, pose, dir8, frame, 0, { ar: 'player' }); this.figs.set(key, G); }
      c = { cv: this.shade(G, x - G.ax, y - G.ay, 1, this.E), ax: G.ax, ay: G.ay };
      this.people.set(pk, c);
    }
    return c;
  }
  car(c, i) {
    const k = `${c.m}|${c.p}|${c.v}|${i}`;
    let s = this.cars.get(k);
    if (!s) {
      const def = VEHICLES[c.m], b = this.L.bays[i];
      if (!def || !b) return null;
      const G = vehicleSprite({ m: def.i, p: c.p, vr: c.v }, {}, 24, 32), sap = G.ap || 1;
      s = { cv: this.shade(G, b.x - G.ax * sap, b.y - G.ay * sap, sap, this.E), x: b.x - G.ax * sap, y: b.y - G.ay * sap, w: G.w * sap, h: G.h * sap, base: b.y + CAR_IN.l / 2 };
      this.cars.set(k, s);
    }
    return s;
  }
}
// (H71) a copy of a buffer (the bare floor, kept to lay the next decor's shadows and rugs on)
function cloneG(G) {
  const C = new GBuf(G.w, G.h);
  C.col.set(G.col); C.nrm.set(G.nrm); C.z.set(G.z); C.emi.set(G.emi); C.flag.set(G.flag);
  return C;
}
const L4ch = (L, tx, ty) => L.cell(tx, ty) === '=';
const L4K = (L, tx, ty) => L.cell(tx, ty) === 'K' || L.cell(tx, ty) === 'T';
// a ring round a sprite's shape, for the thing in reach (drawn pulsing over it) - H77, the HO6 concept: a soft cyan glow,
// bright against the shape and fading out a pixel beyond (the canvas is a pixel bigger all round: drawn at -ap, -ap)
export const GLOW = [120, 236, 255];
function outline(G, cv) {
  const w = G.w + 2, h = G.h + 2;
  if (!cv) cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), id = g.createImageData(w, h), o = id.data;
  const on = (x, y) => x >= 0 && y >= 0 && x < G.w && y < G.h && G.col[(y * G.w + x) * 4 + 3] > 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = (y * w + x) * 4;
    if (on(x - 1, y - 1)) {   // (just inside the edge: a faint cyan wash)
      if (!on(x - 2, y - 1) || !on(x, y - 1) || !on(x - 1, y - 2) || !on(x - 1, y)) { o[j] = GLOW[0]; o[j + 1] = GLOW[1]; o[j + 2] = GLOW[2]; o[j + 3] = 110; }
      continue;
    }
    if (on(x - 2, y - 1) || on(x, y - 1) || on(x - 1, y - 2) || on(x - 1, y)) { o[j] = 200; o[j + 1] = 250; o[j + 2] = 255; o[j + 3] = 255; }
    else if (on(x - 2, y - 2) || on(x, y) || on(x, y - 2) || on(x - 2, y)) { o[j] = GLOW[0]; o[j + 1] = GLOW[1]; o[j + 2] = GLOW[2]; o[j + 3] = 150; }
  }
  g.putImageData(id, 0, 0);
  return cv;
}
