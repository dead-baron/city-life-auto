// Art v2 in the game: the static world of a chunk as G-buffer sprites (docs/art-v2/GAME-RENDERER.md, "Statics"):
// the buildings (art2 makeBuilding by kind, prefab, district and wealth; their roofs, rooftop kits and gardens; a
// cut-away variant for walk-ins), the lots' dressing, every map.props kind (street furniture, lights, signs, trees and
// plants by biome and district: flora.js), signals, the decks, the rail's furniture and the set pieces.
//   staticItems(M, cx, cy, opt) -> [{ key, recipe, x, y, z0, ext: [left, up, right, down], b, pi, heads, xing }]:
//        every static whose screen rectangle can overlap chunk (cx, cy), sorted by ground y (opt.cutaway: a walk-in's
//        cut-away); makeStatic(recipe) -> GBuf (anchor = the ground point, z = height); staticLights(M, cx, cy).
// Deterministic: every choice is hashed from positions and indices; the index is built once per M (a WeakMap), the
// worker caches sprites by key.
import { GBuf, toppleGBuf, hash, mulberry32, bayer, vnoise, F_GROUND, F_WATER, F_NOCAST, F_WET, F_LEAF, F_GLASS, F_THIN } from '../gbuf.js';
import { MAT, ramp, LIGHT } from '../palette.js';
import { makeBuilding, buildingH, roofDeckZ, signLift, unstackSigns, plaqueBox, openSignX, openSignW, flatPier, shopSignFits, PICSIGN, goodsOf } from '../buildings.js';
import { signStyle, tradeOf, palOf, contrast, legible, layoutSign, boardFor, paintBoard, paintLine, lineMask, rgbOf, TRADES, PIC_OF, PICS, glowOf } from '../signfont.js';   // (wave A1: the sign faces, by trade)
import { dressPlan } from '../facadedress.js';
import { Vox } from '../voxel.js';
import * as P from '../props.js';
import * as D from '../props-district.js';
import * as K from '../props-kit.js';
import * as RD from '../props-road.js';
import * as U from '../props-rural.js';
import { computeAirfields } from '../../../shared/covers.js';
import * as TW from '../props-town.js';
import * as X from '../props-transit.js';
import * as WL from '../props-wild.js';
import * as DZ from '../props-desert.js';   // (the red rock desert's handcrafted places: shared/redrock.js)
import * as PK from '../props-park.js';
import * as GD from '../props-garden.js';
import * as BK from '../props-biker.js';   // (the Rusty Spur's burn barrel and pole sign: task #366)
import * as TN from '../props-towns.js';
import * as TP from '../props-tropic.js';   // (the nature showcase's tropics: shared/world3-tropic.js)
import { EL_Z, DECK_Z } from './chunkgeom.js';
import * as AL from '../alleyart.js';      // (the back alleys' dressing: shared/alleys.js says where)
import { alleyDressing, alleyBackOf, DECALS as ALLEY_DECALS } from '../../../shared/alleys.js';
import { nightFront, paintSigns, handNeon, picSize, picGlow } from '../neonsigns.js';   // (the night's big neon signs)
import { streetGrit } from '../streetgrit.js';              // (grit on the town's streets)
import * as WT from '../water.js';
import * as RK from '../props-redwoods.js';   // (the redwoods' kit: basalt columns, the column falls, the forest floor - shared/world3-redwoods.js)
import { critterFrames } from '../critters.js';
import * as FL from '../flora.js';
import * as RW from '../redwoods.js';
import { fernArt } from '../ferns.js';   // (the fern kit: nine kinds, planted by wetness and in drifts - fernKind)
import { boulder as rockLump, outcrop, rockSprite, seaStack, crystals, redStack } from '../terrain.js';
import { distSq } from '../scene.js';
import { SCENE_MASKS } from '../../../shared/interior-art.js';
import { groundPixel } from '../ground.js';
// the woods' trail blazes by the trail's number (shared/world3-trails.js WOODS3: blue, red, yellow, white)
const BLAZES = ['#2a62c8', '#c8342a', '#e8c030', '#f2f0e8'];
import { drawText, textWidth } from '../font.js';
import { T, TILE } from '../../../shared/constants.js';
import { foodLayout } from '../../../shared/foodrooms.js';
import { cliffOutline, cliffTiers, CLIFF_PAD } from '../../../shared/cliffshape.js';   // (a cliff face's outline: the world build's solid rock under it is the same)   // (IN8: the diner, the fast-food place, the restaurant)
import { shopRoom } from '../../../shared/shoprooms.js';   // (the shops fitted out by their trade)
import { unitDoor, DOOR_COLS } from '../../../shared/doors.js';   // (the doors that open live)
import { shopFloorPx, shopWallPx, drawShop, stockFloorPx, drawStock } from '../shopart.js';
import { casinoFloorPx, casinoWallPx, drawCasino, countingFloorPx, drawCounting } from '../casinoart.js';
import { casinoRoom } from '../../../shared/casinorooms.js';
import { DISTRICTS, terrainAt, railAt, RAIL_GAP, routeBoardAt, SEA_ISLES, wildBiome, crossingGate, CANYON } from '../../../shared/mapcore.js';
import { PREFABS } from '../../../shared/prefab-data.js';
import { festoonSag, FESTOON } from '../../../shared/festoon.js';   // (a run's slack: the world build's and the lint's look - the owner, 11-16)
import { FLATDOOR } from '../../../shared/world3-flatdoors.js';   // (a flat's own door at a shop front: the world build's and the lint's)
import { DECK_LIFT, BARRIER_PIECE } from '../../../shared/levels.js';

export const STATIC_CHUNK = 768;
const CH = 768, PI = Math.PI, TAU = PI * 2;
const NIGHT = 0.7;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hh = (x, y, s = 0) => hash(Math.floor(x), Math.floor(y), s);
const rndOf = (a, b = 0) => mulberry32((Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ 0x5bd1e995) >>> 0);
const pick = (arr, u) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(u * arr.length)))];
const qa = (a, n = 32) => (((Math.round((((a % TAU) + TAU) % TAU) / TAU * n) % n) + n) % n) * TAU / n;   // quantised heading
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const L01 = (h) => hexRgb(h).map((v) => v / 255);

// ================================================================================================
// G-buffer helpers
// ================================================================================================
// Composite src into dst with the depth rule: src's anchor goes to dst pixel (ax, ay) (where its ground point
// would be at height 0), raised dz; the nearer surface (larger Z) wins, ties go to src. Exported for the
// chunk baker and the preview.
export function zPut(dst, src, ax, ay, dz = 0, flagOr = 0) {
  const ox = Math.round(ax - src.ax), oy = Math.round(ay - src.ay - dz), dzi = Math.round(dz);
  const x0 = Math.max(0, -ox), y0 = Math.max(0, -oy), x1 = Math.min(src.w, dst.w - ox), y1 = Math.min(src.h, dst.h - oy);
  const sc = src.col, dc = dst.col, sn = src.nrm, dn = dst.nrm, se = src.emi, de = dst.emi, sz = src.z, dZ = dst.z, sf = src.flag, df = dst.flag;
  for (let y = y0; y < y1; y++) {
    let si = y * src.w + x0, di = (y + oy) * dst.w + x0 + ox;
    for (let x = x0; x < x1; x++, si++, di++) {
      const a = sc[si * 4 + 3];
      if (!a) continue;
      const z = sz[si] + dzi;
      if (dc[di * 4 + 3] && dZ[di] > z) continue;
      const s4 = si * 4, d4 = di * 4;
      if (a < 255) { const k = a / 255; dc[d4] = dc[d4] * (1 - k) + sc[s4] * k; dc[d4 + 1] = dc[d4 + 1] * (1 - k) + sc[s4 + 1] * k; dc[d4 + 2] = dc[d4 + 2] * (1 - k) + sc[s4 + 2] * k; continue; }
      dc[d4] = sc[s4]; dc[d4 + 1] = sc[s4 + 1]; dc[d4 + 2] = sc[s4 + 2]; dc[d4 + 3] = 255;
      dn[d4] = sn[s4]; dn[d4 + 1] = sn[s4 + 1]; dn[d4 + 2] = sn[s4 + 2]; dn[d4 + 3] = sn[s4 + 3];
      de[d4] = se[s4]; de[d4 + 1] = se[s4 + 1]; de[d4 + 2] = se[s4 + 2]; de[d4 + 3] = se[s4 + 3];
      dZ[di] = z; df[di] = sf[si] | flagOr;
    }
  }
}
// a copy of G with margins added round it (the anchor moves with the content)
function grow(G, l, t, r, b) {
  l = Math.max(0, Math.ceil(l)); t = Math.max(0, Math.ceil(t)); r = Math.max(0, Math.ceil(r)); b = Math.max(0, Math.ceil(b));
  l += l & 1; t += t & 1;   // (whole art pixels: what was on the art grid - a sign's letters - stays on it)
  if (!l && !t && !r && !b) return G;
  const O = new GBuf(G.w + l + r, G.h + t + b);
  O.ax = G.ax + l; O.ay = G.ay + t;
  for (let y = 0; y < G.h; y++) {
    const s = y * G.w, d = (y + t) * O.w + l;
    O.col.set(G.col.subarray(s * 4, (s + G.w) * 4), d * 4); O.nrm.set(G.nrm.subarray(s * 4, (s + G.w) * 4), d * 4); O.emi.set(G.emi.subarray(s * 4, (s + G.w) * 4), d * 4);
    O.z.set(G.z.subarray(s, s + G.w), d); O.flag.set(G.flag.subarray(s, s + G.w), d);
  }
  return O;
}
// lay sprites together into one: parts [[spr, dx, dy, dz]] with each anchor's offset from the result's anchor
// (ground plane, world px) and raise; depth-tested
function group(parts) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [s, dx, dy, dz = 0] of parts) { x0 = Math.min(x0, dx - s.ax); y0 = Math.min(y0, dy - dz - s.ay); x1 = Math.max(x1, dx - s.ax + s.w); y1 = Math.max(y1, dy - dz - s.ay + s.h); }
  // (the first part - a sign's board - keeps its rows and columns on the art grid: an even offset into the group)
  { const [s, dx, dy, dz = 0] = parts[0]; if (Math.round(dx - s.ax - x0) & 1) x0 -= 1; if (Math.round(dy - dz - s.ay - y0) & 1) y0 -= 1; }
  const G = new GBuf(Math.ceil(x1 - x0), Math.ceil(y1 - y0)); G.ax = Math.round(-x0); G.ay = Math.round(-y0);
  for (const [s, dx, dy, dz = 0] of parts) zPut(G, s, G.ax + dx, G.ay + dy, dz);
  return G;
}
const EMPTY = (() => { const G = new GBuf(1, 1); G.ax = 0; G.ay = 0; return G; })();

// a small memo for sub-sprites shared by many statics (rooftop kit, pumps, chairs)
const MEMO = new Map();
function memo(key, fn) {
  let s = MEMO.get(key);
  if (s) { MEMO.delete(key); MEMO.set(key, s); return s; }
  s = fn(); MEMO.set(key, s);
  if (MEMO.size > 220) MEMO.delete(MEMO.keys().next().value);
  return s;
}
// Vox.render (voxel.js) with the same output, faster: each pixel's ray only visits the heights where it is
// inside the model's footprint (long thin models - mast arms, fences, portals - are mostly empty)
function vrender(m, heading = 0, opt = {}) {
  m.prepare(opt.smooth ?? m.smooth ?? 1);
  const { w, d, h } = m, R = Math.ceil(Math.hypot(w, d) / 2) + 2, G = new GBuf(2 * R, 2 * R + h + 2);
  G.ax = R; G.ay = R + h;
  const c = Math.cos(heading), s = Math.sin(heading), depth = new Float32Array(G.w * G.h).fill(-1e9), dith = opt.dither ?? 0.5;
  // the Z interval where lo <= a + b * Z < hi
  const span = (a, b, lo, hi, z0, z1) => { if (Math.abs(b) < 1e-9) return a >= lo && a < hi ? [z0, z1] : null; let p = (lo - a) / b, q = (hi - a) / b; if (p > q) { const t = p; p = q; q = t; } return [Math.max(z0, p), Math.min(z1, q)]; };
  for (let py = 0; py < G.h; py++) for (let px = 0; px < G.w; px++) {
    const X = px - R + 0.5, sy = py - G.ay + 0.5;
    // mx = c X + s (sy + Z + .5) + w/2, my = -s X + c (sy + Z + .5) + d/2
    const ax = c * X + s * (sy + 0.5) + w / 2, ay = -s * X + c * (sy + 0.5) + d / 2;
    const i1 = span(ax, s, 0, w, 0, h - 1); if (!i1 || i1[0] > i1[1] + 1) continue;
    const i2 = span(ay, c, 0, d, i1[0], i1[1]); if (!i2 || i2[0] > i2[1] + 1) continue;
    const zTop = Math.min(h - 1, Math.ceil(i2[1]) + 1), zBot = Math.max(0, Math.floor(i2[0]) - 1);
    for (let Z = zTop; Z >= zBot; Z--) {
      const Y = sy + Z + 0.5, mx = c * X + s * Y + w / 2, my = -s * X + c * Y + d / 2;
      if (mx < 0 || my < 0 || mx >= w || my >= d) continue;
      const vi = m.idx(mx | 0, my | 0, Z), mt = m.v[vi];
      if (!mt) continue;
      const M = m.mats[mt];
      let nx = m.nx[vi], ny = m.ny[vi], nz = m.nz[vi];
      if (!nx && !ny && !nz) nz = 1;
      const wx = c * nx - s * ny, wy = s * nx + c * ny, R5 = M.ramp;
      let t = M.k + (m.ao[vi] - 0.75) * 2.2 + (nz > 0.7 ? 0.5 : 0) + (M.shade ? M.shade(mx, my, Z, vi) : 0);
      t += bayer(px, py) * dith;
      G.put(px, py, R5[Math.max(0, Math.min(R5.length - 1, Math.round(t)))], [wx, wy, nz], Z, M.emi, M.flag | (opt.flag || 0));
      depth[py * G.w + px] = Y + Z;
      break;
    }
  }
  if (opt.inner !== false) for (let py = 1; py < G.h; py++) for (let px = 1; px < G.w - 1; px++) {
    const i = py * G.w + px, j = i * 4;
    if (!G.col[j + 3]) continue;
    const me = depth[i], up = depth[i - G.w], lf = depth[i - 1], rt = depth[i + 1];
    if ((up > -1e8 && up - me > 5) || (lf > -1e8 && lf - me > 5) || (rt > -1e8 && rt - me > 5)) { G.col[j] *= 0.62; G.col[j + 1] *= 0.6; G.col[j + 2] = G.col[j + 2] * 0.66 + 8; }
  }
  if (opt.outline !== false) outline(G, 0.42);
  return G;
}
// GBuf.outline(dark, true) without its per-pixel allocations: each empty pixel next to the shape (left, right or
// below it; not under its bottom edge) takes a dark, violet-shifted copy of that neighbour
function outline(G, dark) {
  const { w, h, col, nrm, z, flag } = G, pairs = new Int32Array(w * h * 2);
  let n = 0;
  const solid = (k) => col[k * 4 + 3] === 255 && !(flag[k] & F_GROUND);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (col[i * 4 + 3]) continue;
    const s = x > 0 && solid(i - 1) ? i - 1 : x < w - 1 && solid(i + 1) ? i + 1 : y < h - 1 && solid(i + w) ? i + w : -1;
    if (s >= 0) { pairs[n++] = i; pairs[n++] = s; }
  }
  for (let k = 0; k < n; k += 2) {
    const d = pairs[k], s = pairs[k + 1], dj = d * 4, sj = s * 4;
    col[dj] = col[sj] * dark * 0.85 + 6; col[dj + 1] = col[sj + 1] * dark * 0.8 + 4; col[dj + 2] = col[sj + 2] * dark * 0.95 + 18; col[dj + 3] = 255;
    nrm[dj] = nrm[sj]; nrm[dj + 1] = nrm[sj + 1]; nrm[dj + 2] = nrm[sj + 2]; nrm[dj + 3] = nrm[sj + 3];
    z[d] = z[s]; flag[d] = flag[s] & ~F_GROUND;
  }
}
// render a Vox at a heading, with its anchor moved to model point (pvx, pvy) (default: the model centre)
function voxSprite(m, hd = 0, pv = null) {
  const G = vrender(m, hd);
  if (pv) {
    const u = pv[0] - m.w / 2, v = pv[1] - m.d / 2, c = Math.cos(hd), s = Math.sin(hd);
    G.ax += Math.round(c * u - s * v); G.ay += Math.round(s * u + c * v);
  }
  return G;
}

// ================================================================================================
// map access
// ================================================================================================
function ctxOf(M) {
  const W = M.w, H = M.h;
  const tile = (tx, ty) => (!M.inside(tx, ty) ? T.WALL : M.tiles[M.idx(tx, ty)]);
  const at = (x, y) => tile(Math.floor(x / TILE), Math.floor(y / TILE));
  const di = (x, y) => { const tx = clamp(Math.floor(x / TILE), M.x0, M.x0 + W - 1), ty = clamp(Math.floor(y / TILE), M.y0, M.y0 + H - 1); return M.dist[M.idx(tx, ty)]; };
  const dist = (x, y) => DISTRICTS[di(x, y)] || DISTRICTS[13];
  const zone = (x, y) => { const tx = clamp(Math.floor(x / TILE), M.x0, M.x0 + W - 1), ty = clamp(Math.floor(y / TILE), M.y0, M.y0 + H - 1); return M.zone[M.idx(tx, ty)]; };
  const biome = (x, y) => (M.terrainCls ? wildBiome(di(x, y), terrainAt(M.terrainCls.cls, M.terrainCls.cw, Math.floor(x / TILE), Math.floor(y / TILE))) : 1);
  const deckAt = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); return M.inside(tx, ty) && M.deck && M.deck[M.idx(tx, ty)]; };
  // direction (radians) from (x, y) to the nearest road tile within r tiles along the axes, or null
  const roadDir = (x, y, r = 3) => {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (let k = 1; k <= r; k++) for (const [dx, dy, a] of [[0, 1, PI / 2], [0, -1, -PI / 2], [1, 0, 0], [-1, 0, PI]]) { const t = tile(tx + dx * k, ty + dy * k); if (t === T.ROAD || t === T.BRIDGE) return a; }
    return null;
  };
  // the mast arm standing on each sigpole prop, found by position (map.signals[].pi goes stale when props are
  // re-indexed after the signals are built)
  const pk = (x, y) => Math.round(x) + ',' + Math.round(y), sigPole = new Map(), armed = new Set();
  M.props.forEach((p, i) => { if (p && p.t === 'sigpole') sigPole.set(pk(p.x, p.y), i); });
  for (const sg of M.signals || []) if (sg && !sg.wire && sigPole.has(pk(sg.x, sg.y))) armed.add(sigPole.get(pk(sg.x, sg.y)));
  const poleOf = (sg) => sigPole.get(pk(sg.x, sg.y)), poleAt = (x, y) => sigPole.get(pk(x, y)) ?? -1;
  return { M, W, H, tile, at, di, dist, zone, biome, deckAt, roadDir, armed, poleOf, poleAt };
}

// ================================================================================================
// the index: every static item of the map, bucketed by the chunks its screen rectangle touches
// ================================================================================================
const INDEX = new WeakMap();
export const dropIndex = (M) => INDEX.delete(M);   // (tools/tallblocks.mjs: the index again, after a change to STREET_CAP)
// The ground helipads - a hospital's yard, the police headquarters', the airports' (shared/flight.js airfields: worked out
// from the built map) - painted where the helicopter stands: the grey disc, its yellow ring, the H (the owner, 12-02:
// a helicopter "should be on its own landing pad", not parked in a hospital's car park with nothing to show for it)
function addPads(c, I) {
  for (const p of (c.M._airfields || computeAirfields(c.M)).pads) if (!p.roof) put(I, vitem('gpad:44', 'helipad', [44], Math.round(p.x), Math.round(p.y)));
  for (const p of c.M.homePads || []) put(I, vitem('gpad:44', 'helipad', [44], p.x, p.y));   // (a mansion's own, and a pilot's)
  for (const t of c.M.titleHomes || []) if (t.pad) put(I, vitem('gpad:44', 'helipad', [44], t.pad.x, t.pad.y));
}
export function staticIndex(M) {
  let I = INDEX.get(M);
  if (!I) {
    I = { cells: new Map(), lights: new Map(), byB: new Map(), garages: new Map(), fronts: [], n: 0, fl: [] };
    const c = ctxOf(M);
    I.c = c;
    addBuildings(c, I);
    addLots(c, I);
    addPads(c, I);
    addProps(c, I);
    addAlleys(c, I);
    addSignals(c, I);
    addDecks(c, I);
    addRail(c, I);
    addEl(c, I);
    addSetPieces(c, I);
    addNature(c, I);
    addCameras(c, I);
    addYards(c, I);
    addFrontage(c, I);
    addGreenery(c, I);
    coverFronts(c, I);
    I.fronts = null; I.garages = null;
    INDEX.set(M, I);
  }
  return I;
}
const ck = (cx, cy) => cy * 4096 + cx;
// register an item: { key, recipe, x, y, z0, ext: [L, U, R, D] } (+ extras)
function put(I, it) {
  it.z0 = it.z0 || 0;
  const e = it.ext, sx0 = it.x - e[0], sx1 = it.x + e[2], sy0 = it.y - it.z0 - e[1], sy1 = it.y - it.z0 + e[3];
  for (let cy = Math.floor(sy0 / CH); cy <= Math.floor(sy1 / CH); cy++) for (let cx = Math.floor(sx0 / CH); cx <= Math.floor(sx1 / CH); cx++) {
    const k = ck(cx, cy); let l = I.cells.get(k);
    if (!l) I.cells.set(k, (l = []));
    l.push(it);
  }
  if (it.b !== undefined) { let l = I.byB.get(it.b); if (!l) I.byB.set(it.b, (l = [])); l.push(it); }
  I.n++;
  return it;
}
// a light, filed under the chunk its ground point is in
function lightAt(I, x, y, z, r, col, k, kind = 'lamp', night = 1) {
  const key = ck(Math.floor(x / CH), Math.floor(y / CH));
  let l = I.lights.get(key);
  if (!l) I.lights.set(key, (l = []));
  l.push({ x: Math.round(x), y: Math.round(y), z: Math.round(z), r: Math.round(r), col, k, kind, night });
}

// A walk-in's cut-away, or the building as it stands if its fit-out can't be laid out: a fit-out that throws must not take
// the whole chunk's statics with it (staticItems throwing left the chunk bare ground - every building, prop and wall in
// it gone: the owner's 11-06 "only a floor and a few people" in The Violet Room)
let cutWarned = false;
function cutOf(it) {
  try { return it.cut(); } catch (e) {
    if (!cutWarned) { cutWarned = true; console.warn('[art2] a walk-in\'s cut-away failed - drawn roofed', it.key, (e && e.message) || e); }
    return it;
  }
}
// A prop outside the walk-in you're in whose crown is drawn over its open room - a palm at a casino's front, its crown
// over the floor by the door while you stand under it (11-27; the owner's 11-17 "nothing meant to be seen is hidden"):
// cut away with the roof while you're in (its foot outside the building, its top reaching more than ROOM_OVER px in over
// the room). Out in the street it's drawn as ever.
const ROOM_OVER = 12;
export function overRoom(M, bi, it) {
  if (bi === undefined || bi === null || it.pi === undefined || it.b === bi || !it.ext) return false;
  const B = M.buildings && M.buildings[bi];
  if (!B) return false;
  const bx0 = B.tx * TILE, bx1 = (B.tx + B.tw) * TILE, by0 = B.ty * TILE, by1 = (B.ty + B.th) * TILE;
  if (it.x > bx0 && it.x < bx1 && it.y > by0 && it.y < by1) return false;   // (standing in it: the fit-out's own)
  const [L, U, R] = it.ext, top = it.y - U, mid = it.y - U * 0.4;   // (the crown: the top of what's drawn down to near its middle)
  const ox = Math.min(it.x + R, bx1) - Math.max(it.x - L, bx0), oy = Math.min(mid, by1) - Math.max(top, by0);
  return ox > ROOM_OVER && oy > ROOM_OVER;
}
// The art's own planting (a bed along a front, a yard's tree, a palm on the sand - not the map's trees, which
// shared/world3-greens.js sightlines3 moves) never stands where its picture covers a place's door: the door's opening
// and the sign over it (16 to 56 px up its south face, 32 px wide - as tools/visaudit.mjs looks at it). The owner, 12-02:
// every place's door "so its clear how to get inside"; 19 doors were behind a bed, a hibiscus or a yard's oak.
const FRONTS = new WeakMap(), FC = 256;
function frontsOf(M) {
  let g = FRONTS.get(M);
  if (g) return g;
  g = new Map();
  for (const p of M.pois || []) {
    const b = p && p.b !== undefined ? M.buildings[p.b] : null;
    if (!b || p.x === undefined || p.y < (b.ty + b.th) * TILE - 4 || p.kind === 'atm' || p.kind === 'vending') continue;
    const Y = (b.ty + b.th) * TILE, k = Math.floor(p.x / FC) + ',' + Math.floor(Y / FC);
    let l = g.get(k); if (!l) g.set(k, (l = [])); l.push([p.x, Y]);
  }
  FRONTS.set(M, g);
  return g;
}
export function overFront(M, it) {
  if (!it.ext || !M.pois) return false;
  const [L, U, R] = it.ext, g = frontsOf(M), gx0 = Math.floor((it.x - L - 16) / FC), gx1 = Math.floor((it.x + R + 16) / FC), gy0 = Math.floor((it.y - U) / FC), gy1 = Math.floor(it.y / FC);
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
    const l = g.get(gx + ',' + gy);
    if (l) for (const [x, Y] of l) if (it.y > Y + 2 && it.x - L * 0.7 < x + 16 && it.x + R * 0.7 > x - 16 && it.y - U < Y - 24) return true;   // (its crown's middle part over the opening)
  }
  return false;
}
export function staticItems(M, cx, cy, opt = {}) {
  const I = staticIndex(M);
  const list = I.cells.get(ck(cx, cy)) || [], props = propItemsIn(I.c, I, ck(cx, cy));
  const out = [];
  for (const it of props ? list.concat(props) : list) {
    let o = it;
    if (it.pi !== undefined && M.props[it.pi] && M.props[it.pi].broken) o = brokenVariant(it, M.props[it.pi]);
    else if (it.wp && it.wp.some(([a, b]) => (M.props[a] && M.props[a].broken) || (M.props[b] && M.props[b].broken))) o = spanBroken(it, M);   // (a span wire's pole knocked over)
    else if (it.deck && M.levels && M.levels.broken && M.levels.broken.size) o = deckBroken(it, M.levels);
    else if (opt.cutaway !== undefined && opt.cutaway !== null && it.b === opt.cutaway && it.cut) o = cutOf(it);
    if (!o) continue;
    if (overRoom(M, opt.cutaway, o)) continue;
    if (o.pi === undefined && o.recipe && o.recipe.t === 'f' && overFront(M, o)) continue;
    out.push(o);
  }
  if (!opt.noCover) for (const it of coverItems(I.c, I, cx, cy)) out.push(it);
  out.sort((a, b) => (a.y - b.y) || (a.x - b.x));
  return out;
}
// A piece of the elevated deck with the barrier pieces smashed through in it (shared/levels.js L.broken: the worker
// learns them from the page, worker.js patch): the same deck, drawn with those stretches of parapet open and their
// broken stubs, until the road crew puts them back (makeDeck r.brk)
function deckBroken(it, L) {
  const { X0, Y0, X1, Y1, segs } = it.deck;
  let brk = null;
  for (const k of L.broken.keys()) {
    const [ed, , pc] = k.split(':').map(Number), sAt = (pc + 0.5) * BARRIER_PIECE;
    let sg = null;
    for (const i of segs) { const q = L.segs[i]; if (q && q.edge === ed && sAt >= (q.s0 || 0) - 1 && sAt <= (q.s0 || 0) + q.len + 1) { sg = q; break; } }
    if (!sg) continue;
    const px = sg.ax + sg.ux * (sAt - (sg.s0 || 0)), py = sg.ay + sg.uy * (sAt - (sg.s0 || 0));
    if (px > X0 - 140 && px < X1 + 140 && py > Y0 - 140 && py < Y1 + 140) (brk ||= []).push(k);
  }
  if (!brk) return it;
  brk.sort();
  return { ...it, key: `${it.key}:${brk.join(',')}`, recipe: { ...it.recipe, brk } };
}
export function staticLights(M, cx, cy) {
  const I = staticIndex(M);
  return (I.lights.get(ck(cx, cy)) || []).slice();
}

// ================================================================================================
// makeStatic: recipe -> sprite
// ================================================================================================
export function makeStatic(r) {
  switch (r.t) {
    case 'b': return makeBld(r);
    case 'cut': return makeCut(r);
    case 'v': { const m = voxModel(r.m, r.a || []); return m && typeof m.prepare !== 'function' && m.col ? m : voxSprite(m, r.hd || 0, r.pv || null); }   // (a few props come drawn already: the greenhouse's glass over its plants)
    case 'va': return artRock(voxSprite(artVox(r.m, r.a || []), r.hd || 0));   // (a voxel model built at the art pixel: one voxel 2 x 2 px - props-rural.js's meadow and woods pieces)
    case 'f': return makeFlora(r);
    case 'rw': return r.k === 'stump' ? RW.oldStump(11 + r.s * 7, 26) : r.k === 'rootcave' ? RW.rootCave(3 + r.s * 11) : RW.nurseLog(5 + r.s * 13, r.len || 200, 18, r.flip);   // (redwoods.js: an old stump, a fallen giant)
    case 'deck': return makeDeck(r);
    case 'el': return makeEl(r);
    case 'span': return makeSpan(r);
    case 'wire': return makeWire(r);
    case 'flat': return makeFlat(r);
    case 'grp': return group(r.parts.map(([q, dx, dy, dz]) => [makeStatic(q), dx, dy, dz || 0]));
    case 'sign': return makeSignBoard(r);
    case 'msign': return makeMotelSign(r);
    case 'debris': return makeDebris(r);
    case 'topple': { const G = makeStatic(r.of); return G ? toppleGBuf(G, r.a, r.shards ? { shards: SHARDS[r.shards], n: r.n || 36, seed: r.seed || 7 } : {}) : null; }   // (knocked over: brokenVariant)
    case 'rock': return makeRock(r);
    case 'rk': return rkSprite(r);
    case 'fall': return WT.waterfall({ art: WT.FALL_LOOK.v > 0, src: r.src || 0, kind: r.kind || 'ledge', width: r.w, drop: r.drop, seed: r.seed || 5, frame: 0, mist: r.mist, upper: r.upper, streams: r.streams, stone: r.stone, rock: r.rock });
    case 'sbridge': return makeStoneBridge(r);
    case 'curtain': return WL.waterfall(r.w || 18, r.h || 90, r.seed || 4);
    case 'festoon': return makeFestoon(r);
    case 'palmlights': return makePalmLights(r);
    case 'koi': { const G = new GBuf(24, 24); G.ax = 12; G.ay = 12; GD.koi(G, 12, 12, r.a || 0, r.v || 0, 9); return G; }
    case 'zen': return makeZen();
    case 'cliff': {
      // the outline: a squashed superellipse, ragged, its south side flattened where the adit is (the face) - the
      // shape the world build makes solid under it (shared/cliffshape.js: the rock drawn is the rock you can't walk into)
      const W = r.w, D = r.d, pad = CLIFF_PAD, poly = cliffOutline(W, D, r.s || 1).map(([x, y]) => [x + W / 2 + pad, y + D + 6]);
      // (a mountain crag - granite - is one cliff wall, the owner's pick of 11-25 07:19, "B": a sheer face CRAG_TALL
      // times the band's height, its top the grey of the rock behind it; the desert's sandstone and the coasts' basalt
      // keep their stepped pieces)
      const ss = r.st === 'sandstone', CV = isCrag(r), ch = cliffH(r);
      // (rg, 11-25: a rock that stands alone on flat ground - the sea cave's - is a headland of crags on a low apron,
      // no two masses one height, the tallest at the middle of its front where the way in is; its outline, so what is
      // solid, as before. It was one mass stepped in even rings: a drum. The owner that day, of rock drawn by code:
      // "not all so uniform and perfectly flat and round")
      if (r.rg) return rockSprite(W + pad * 2, D + 16, ch + 6, (Tr) => {
        const sd = r.s || 1, hq = (k) => hash(sd, k, 53), com = { style: r.st || 'granite', veg: { kind: 'grass', density: 0.07, band: 2 }, hang: { kind: 'moss', amount: 0.25 }, moss: 0.1, jag: 10, cols: r.st === 'basalt' ? { s: 15, v: 0.08, gap: 1.2 } : undefined };
        Tr.plateau({ poly }, { ...com, seed: sd, tiers: [[0, ch * 0.14]] });
        const mass = (x, y, rx, ry, hh, k) => Tr.plateau({ blob: { cx: x, cy: y, rx, ry, seed: sd + k * 17, wob: 0.3 } }, { ...com, seed: sd + k * 13, tiers: [[0, hh * (0.72 + hq(k + 40) * 0.16)], [Math.min(rx, ry) * (0.35 + hq(k + 41) * 0.25), hh]] });
        mass(W / 2 + pad, D + 6 - D * 0.3, W * 0.2, D * 0.27, ch, 0);
        for (let k = 1; k <= 5; k++) mass(pad + W * (0.13 + 0.74 * ((k - 0.5) / 5 + (hq(k) - 0.5) * 0.1)), 6 + D * (0.34 + hq(k + 10) * 0.36), W * (0.085 + hq(k + 20) * 0.05), D * (0.2 + hq(k + 30) * 0.08), ch * (0.5 + hq(k + 50) * 0.42), k);
        for (let k = 0; k < 9; k++) Tr.dome(pad + W * (0.08 + hq(k + 60) * 0.84), 6 + D * (0.62 + hq(k + 70) * 0.3), 5 + hq(k + 80) * 8, 4 + hq(k + 84) * 5, ch * 0.14 + 5 + hq(k + 88) * 10, { style: com.style, seed: sd + k });
      }, W / 2 + pad, D + 6, r.s || 1);
      return rockSprite(W + pad * 2, D + 16, ch + 6, (Tr) => Tr.plateau({ poly }, { style: ss ? 'sandstone' : r.st === 'basalt' ? 'basalt' : CV ? 'crag' : 'granite', tiers: CV ? [[0, ch * 0.88], [5, ch]] : cliffTiers(D, r.h), veg: ss ? { kind: 'sage', density: 0.05, band: 2 } : { kind: 'grass', density: CV ? 0.05 : 0.1, band: 2 }, hang: ss ? null : { kind: 'moss', amount: CV ? 0.2 : 0.35 }, moss: ss ? 0 : CV ? 0.05 : 0.14, seed: r.s || 1, jag: 10 }), W / 2 + pad, D + 6, r.s || 1);
    }
    case 'crystal': {
      const G = crystals(r.s || 1, r.size || 20, '#5ac8ff');
      for (let i = 3; i < G.emi.length; i += 4) G.emi[i] = G.emi[i] * 0.45;
      return G;
    }
    case 'rails': { // a straight north-south track: sleepers and two rails, flat on the ground
      const L = r.len || 200, G = new GBuf(28, L); G.ax = 14; G.ay = L / 2;
      const S = ramp('#5a3e2a', 6, 3), Rl = MAT.metal;
      for (let y = 0; y < L; y++) {
        if (y % 8 < 3) for (let x = 2; x < 26; x++) G.put(x, y, S[2 + (hash(x >> 2, y, 3) > 0.6 ? 1 : 0)], [0, 0, 1], 1, null, F_GROUND);
        for (const x of [6, 7, 20, 21]) G.put(x, y, Rl[x % 2 ? 4 : 2], [0, 0, 1], 2, null, F_GROUND);
      }
      return G;
    }
    case 'crail': {
      const L = r.len || 256, G = r.ew ? new GBuf(L, 8) : new GBuf(8, L);
      if (r.ew) { G.ax = L / 2; G.ay = 4; } else { G.ax = 4; G.ay = L / 2; }
      const C = ramp('#8e8c84', 6, 3), Rl = MAT.metal;
      for (let y = 0; y < L; y++) for (let x = 0; x < 8; x++) { const st = x === 3 || x === 4, c = st ? Rl[x === 3 ? 4 : 2] : C[2 + (hash(x, y >> 2, 7) > 0.7 ? 1 : 0)]; if (r.ew) G.put(y, x, c, [0, 0, 1], st ? 2 : 1, null, F_GROUND); else G.put(x, y, c, [0, 0, 1], st ? 2 : 1, null, F_GROUND); }
      return G;
    }
    case 'critter': { const fr = critterFrames(r.k); return (fr && fr[r.f || 0]) || EMPTY; }
    case 'lily': { const G = FL.lilyPads(r.s || 1, 7, 2); return G && G.render ? G.render(0) : G; }
    case 'steam': return GD.steam(r.w, r.h, r.s || 1);
    case 'court': return makeCourt(r);
    case 'skatepad': return makeSkatePad(r);
    case 'hbox': return GD.hedgeBox(r.w, r.d, r.h, { seed: r.s || 1, R: FL.FOL(r.c || '#3a7226'), flowers: r.fl ? ramp(r.fl, 6, 3, { light: 0.6 }) : null, fk: 0.1, ragged: 1 });
    case 'outcrop': { const w = r.w / 2, d = r.d / 2, h = r.h / 2; return artRock(outcrop(r.s + 7, w, d, h, r.style || 'granite', r.j ? { veg: { kind: 'shrub', density: 0.1, band: 1 }, hang: { kind: 'vine', amount: 0.4 }, moss: 0.18, wet: 3, tiers: [[0, h * 0.78], [Math.min(w, d) * 0.16, h]] } : DRY_ROCK.has(r.style || 'granite') ? { veg: { kind: 'dry', density: 0.025, band: 1 } } : { veg: { kind: 'grass', density: 0.035, band: 1 }, moss: 0.1 })); }   // (j: a jungle's black rock - vines down its faces, shrubs on its ledges: shared/world3-tropic.js)
    case 'towel': return makeTowel(r);
    case 'blanket': return makeBlanket(r);
    case 'stack': return artRock(seaStack(r.s || 1, (r.r || 26) / 2, (r.h || 150) / 2, 'basalt', { hang: { kind: 'kelp', amount: 0.14 }, veg: { kind: 'grass', density: 0.05, band: 1 } }));   // (11-25: less weed and turf - with more faces to hang on, the rock went under it)
    case 'sealrock': { const h = (r.h || 26) / 2; return artRock(outcrop(r.s || 3, (r.w || 120) / 2, (r.d || 70) / 2, h, 'basalt', { barnacles: 0.8, wet: 6, hang: { kind: 'kelp', amount: 0.6 }, tiers: [[0, h * 0.7], [4, h]] })); }
    case 'surf': return TP.surfBand(r.len, r.s, r.v, r.w);   // (the surf over a reef band, the white water at a falls' foot: shared/world3-tropic.js)
    case 'crit': return r.k === 'starfish' ? WL.starfish(r.col || '#d8583a', r.glow ? 6 : 5, r.s || 1, r.glow || 0) : r.k === 'urchin' ? WL.urchin(4, r.s || 1, r.col || '#3a2448') : WL.anemone(4, r.s || 1);
    case 'mesas': return makeMesas(r);
    case 'rstack': return artRock(redStack(r.s || 1, (r.w || 90) / 2, (r.d || 60) / 2, (r.h || 110) / 2, !!r.l));   // (the red rock's stacked towers: shared/redrock.js)
    case 'adecal': return AL.decal(r.k, r.v || 0);   // (the back alleys: puddles, oil, leaves, litter, cracks, weeds, drains)
    default: return EMPTY;
  }
}

// ================================================================================================
// buildings
// ================================================================================================
// map building kind -> archetype (the look); generic 'roof' buildings go by roof kind and district
const KIND_ARCH = {
  house1: 'house', house2: 'house', house3: 'house', house4: 'house', house5: 'house', house7: 'house', house8: 'house', house9: 'house', house6: 'villa',
  apt1: 'walkup', apt2: 'walkup', apt3: 'condo', apt4: 'condo', shanty1: 'shack', shanty2: 'shack', shanty3: 'shack', shack: 'shack', farmstead: 'farmhouse',
  tower1: 'office', tower2: 'glass', hotel: 'hotel', bank: 'bank', bank2: 'bank', hospital: 'hospital', police: 'police', police2: 'police', police3: 'police',
  fire: 'fire', school: 'school', church: 'church', theatre: 'theatre', club: 'club', clubnova: 'club', clubeclipse: 'club', arcade: 'arcade', tattoo: 'tattoo',
  conv: 'mart', quickstop: 'mart', liquor: 'liquor', market: 'mart', rest1: 'restaurant', rest2: 'cafe', diner: 'diner', redawning: 'cafe', greenbistro: 'cafe',
  gas: 'gas', fuel: 'gas', strip: 'strip', shops1: 'strip', shops2: 'strip', boutique: 'boutique', royale: 'boutique', vellori: 'boutique', monarch: 'boutique',
  diamond: 'boutique', crown: 'boutique', trail: 'outfitter', motors: 'showroom', dealer: 'showroom', warehouse: 'warehouse', industrial: 'factory', repair: 'garage',
  junkyard: 'yardoffice', construction: 'construction', pool: 'poolhouse', tackle2: 'bait', beachbar: 'beachbar', charter: 'charter', hangar: 'hangar',
  terminal: 'terminal', ranger: 'cabin', restrooms: 'block', hut: 'hut', office: 'siteoffice', snackbar: 'snackbar', grandstand: 'grandstand', pits: 'pits',
  lighthouse: 'lighthouse', den: 'den', mansion: 'mansion', civic: 'cityhall', shop: 'handshop', courthouse: 'court',
};
// names that are not worth a sign
const NOSIGN = new Set(['BUILDING', 'RESIDENCE', 'APARTMENTS', 'VILLA', 'SHACK', 'STOREFRONTS', 'HOMESTEAD', 'OFFICE TOWER', 'GLASS TOWER', 'WAREHOUSE', 'FACTORY', 'MOTOR POOL', 'HOTEL', 'TRANSMITTER HUT', 'CHAPEL', 'AUTO REPAIR', 'FARMSTEAD']);
// sign text: upper case, the font's characters only, at most n characters (cut at a word break when one is near)
const clean = (t, n = 22) => {
  t = String(t || '').toUpperCase().replace(/[/:]/g, '-').replace(/[^A-Z0-9 &'!$+.-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const dash = t.indexOf(' - ');   // (a name too long with a branch after a dash: the name alone - FIRST PIXEL BANK, not FIRST PIXEL BANK - OLD)
  if (dash >= 4 && dash <= n) return t.slice(0, dash);
  const cut = t.slice(0, n + 1), sp = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('-'));
  return (sp >= n * 0.5 ? cut.slice(0, sp) : t.slice(0, n)).replace(/[ &.-]+$/, '');
};
const signName = (b) => { const t = clean(b.name, 26); return t && !NOSIGN.has(t) ? t : null; };

const WALLS = {
  towers: ['#bdb6aa', '#a9a59c', '#c9c1b2', '#9c9a93', '#d2cab9', '#b4ab9c'], commercial: ['#c8b494', '#b8a888', '#d8c8a8', '#a89878', '#c8a888', '#d4c4a4', '#bfae92'],
  apartments: ['#c4ab8c', '#b89a7c', '#d0bca0', '#bca488'], oldtown: ['#d9a98a', '#d8b45a', '#e0c08a', '#c8a07a', '#d8c4a4', '#e2b896', '#c48a6a', '#d4a070'],
  southside: ['#a89e8c', '#9a9284', '#8e9a8a', '#a49484', '#b0a490'], nightlife: ['#3a2a4a', '#2a2c3a', '#4a2a3a', '#2e3a44', '#3a3040'],
  redlight: ['#4a2a44', '#5a2a3a', '#3a2a4a', '#5a3a4a'], luxury: ['#ece2d0', '#e8dcc6', '#f0e8da', '#e2d4bc', '#dccfb6'],
  beach: ['#8ec8c0', '#e8a0b4', '#f0d890', '#e8e0d0', '#a8d0e0', '#f0c0a0'], houses: ['#e6d9bf', '#d8c6a2', '#c8d4da', '#e8e1d2', '#d6b598', '#bfcfb4', '#cdc2ac', '#d8cfc0', '#c6c0b4'],
  civic: ['#d4c8b0', '#c8bca4', '#d8d0bc', '#cfc6b0'],
  // the Arts District: painted brick - oxblood, teal, mustard, terracotta, sage, chalk white, dusty plum
  arts: ['#a8483a', '#3e8a86', '#d8a83a', '#c86a48', '#8aa47a', '#e8e0cc', '#8a5a7a', '#b8584a'], industrial: ['#7a8a94', '#8a7a6a', '#6a7a6a', '#9a9a8e', '#7e848a', '#8a8478'], rural: ['#e4e0d4', '#d8ccb4', '#c8b8a0', '#e8dcc4'],
};
const ROOFC = ['#5e6270', '#585c68', '#6a5a50', '#4e5a66', '#6a6e78', '#5a4e4a', '#46505a', '#4a5a50', '#6a4e44'];
const TILEC = ['#94503a', '#8a4a3c', '#9c5a3a', '#7e4436', '#946446', '#8a5640'];
const SHUT = ['#3a4a5c', '#2e5a4a', '#56606a', '#6a3a34', '#2e4a6a', '#4a5a3a'];
// (the shop signs' colours: by trade - signfont.js TRADES, styleSign below - not a random deal of ten pairs any more)
const AWN = [['#2f7a5c', '#f0ece4'], ['#a8343a', '#f0ece4'], ['#2a3e7a', '#e8e4dc'], ['#c8503a', '#f0ece4'], ['#e0b040', '#f0ece4'], ['#2f6a4e', '#2f6a4e'],
  ['#a8343a', '#a8343a'], ['#3a3a44', '#e8e4dc'], ['#6a3a8a', '#f0ece4'], ['#2e6a8a', '#f0ece4'], ['#1e2a3a', '#1e2a3a']];
// a night row's words by what its street floor is (its upper-floor neon, its blade): a bar's, the arcade's, the liquor store's
const NIGHT_NEON = { bar: ['BAR', 'OPEN', 'LIVE', 'CLUB', 'DANCE', 'COCKTAILS', 'KARAOKE', 'POOL'], arcade: ['ARCADE', 'GAMES', 'PLAY', 'OPEN', 'HI-SCORE', 'PINBALL', 'OPEN', 'GAMES'], mart: ['LIQUOR', 'OPEN', 'BEER', 'WINE', 'OPEN', 'ICE', 'LOTTO', '24 HRS'] };
const NIGHT_BLADE = { bar: ['BAR', 'LIVE', 'JAZZ', 'LOUNGE', 'GIRLS', 'CLUB', 'BAR', 'JAZZ', 'LOUNGE'], arcade: ['ARCADE', 'GAMES', 'PLAY', 'ARCADE', 'GAMES', 'PLAY', 'OPEN', 'ARCADE', 'GAMES'], mart: ['LIQUOR', 'BEER', 'OPEN', 'LIQUOR', 'WINE', 'BEER', 'OPEN', 'LIQUOR', 'DELI'] };
const NEONC = [[255, 70, 220], [90, 230, 255], [255, 90, 190], [180, 110, 255], [255, 200, 80], [120, 255, 150], [255, 120, 60]];
// invented names for the shops that have none (generic words only, never brands)
const SHOPNAMES = {
  mart: ['CORNER MART', 'QUICK STOP', 'LUCKY MART', '24-7 MARKET', 'SPEEDY STOP', 'CITY DELI', 'FRESH MART', 'MINI MART', 'GOOD FOOD', 'DAILY GROCER'],
  cafe: ['GOOD DAYS', 'BEAN THERE', 'CAFE RETRO', 'DAILY GRIND', 'BREW HAVEN', 'SUNNY SIDE', 'THE COZY CUP', 'MORNING BELL', 'TEA HOUSE', 'BAKERY'],
  diner: ['CITY DINER', 'EAT DRINK', 'BLUE PLATE', 'STARLITE DINER', 'MOM & POP', 'ROUTE DINER'],
  rest: ['NOODLE HOUSE', 'HOT WOK', 'TACO LOCO', 'BURGER BARN', 'PIZZA EXPRESS', 'THE BRICK OVEN', 'GOLDEN DRAGON', 'MAMA ROSA', 'SUSHI BAR', 'GYRO KING'],
  bar: ['THE LAST CALL', 'NIGHT OWL', 'TAP ROOM', 'RUSTY NAIL', 'BLUE NOTE', 'THE ANCHOR', 'DIVE BAR', 'LOUNGE'],
  shop: ['PALM & CO', 'RIVERTON SUPPLY', 'THREADS', 'URBAN WEAR', 'BOOK NOOK', 'PIXEL TECH', 'HOME GOODS', 'FLORIST', 'HARDWARE', 'VINTAGE', 'RECORDS', 'BARBER', 'LAUNDROMAT', 'PHARMACY', 'SHOE REPAIR', 'OPTICIAN', 'GIFTS', 'TOYS & GAMES'],
  liquor: ['LIQUOR', 'BEER WINE SPIRITS', 'CORNER LIQUOR', 'SPIRITS & MORE'], pawn: ['PAWN', 'GOLD & PAWN', 'CASH 4 GOLD', 'SECOND CHANCE'],
  surf: ['SURF', 'SURF SHOP', 'BEACH GEAR', 'COCO BITES', 'ICE CREAM', 'SUNSET SNACKS'],
};
// the shop a strip unit (or a generic ground floor) holds: storefront interior kind and invented name pool
const UNIT = { convenience: ['mart', 'mart'], coffee: ['cafe', 'cafe'], clothing: ['lobby', 'shop'], barber: ['lobby', 'shop'], pharmacy: ['mart', 'shop'], pawn: ['pawn', 'pawn'], gunshop: ['pawn', 'shop'],
  sports: ['mart', 'shop'], hardware: ['mart', 'shop'], grocery: ['mart', 'mart'], fence: ['bar', 'bar'], club: ['bar', 'bar'], delivery: ['mart', 'shop'], fishmarket: ['mart', 'mart'], marina: ['mart', 'shop'], tackle: ['mart', 'shop'] };
const shopKindOf = (name) => { const n = (name || '').toUpperCase(); return /PIZZA|BURGER|WOK|TACO|DINER|FORK|FOOD|GRILL|NOODLE/.test(n) ? 'diner' : /COFFEE|CAFE|BEAN|BREW|BISTRO|BAKERY/.test(n) ? 'cafe' : /\bBAR\b|LOUNGE|\bPUB\b/.test(n) ? 'bar' : /PAWN/.test(n) ? 'pawn' : /LIQUOR|SPIRITS/.test(n) ? 'liquor' : /ARCADE/.test(n) ? 'arcade' : /BOUTIQUE|FASHION|THREAD|WEAR|COUTURE|BOOKS|TECH|FLORIST/.test(n) ? 'lobby' : 'mart'; };

function archOf(c, b) {
  const D = c.dist((b.tx + b.tw / 2) * TILE, (b.ty + b.th / 2) * TILE), st = D.style;
  const r = b.roof >= 0 ? c.M.roofs[b.roof] : null, rk = r ? r.kind : null;
  if (b.business === 'courthouse') return 'court';
  if (b.arch) return b.arch;
  if (b.look && LOOK_ARCH[b.look]) return LOOK_ARCH[b.look];   // (H40: World v3's towns' own buildings)
  if (b.kind === 'shop') { const n = (b.name || '').toUpperCase(); return /AUTO/.test(n) ? 'garage' : /FITNESS/.test(n) ? 'gym' : 'handshop'; }
  if (KIND_ARCH[b.kind]) return KIND_ARCH[b.kind];
  if (rk === 'glass') return st === 'towers' ? 'glass' : st === 'luxury' ? 'condo' : st === 'airport' ? 'terminal' : 'office';
  if (rk === 'metal') return st === 'southside' ? 'shed' : st === 'airport' ? 'hangar' : 'warehouse';
  if (rk === 'tile') return st === 'houses' || st === 'rural' ? 'house' : st === 'luxury' || st === 'beach' ? 'villa' : 'townhouse';
  if (st === 'arts') return ((b.id * 2654435761) >>> 0) % 5 < 3 ? 'oldrow' : 'walkup';   // (painted-brick rows and loft walk-ups, mixed)
  return { towers: 'office', commercial: 'mixed', apartments: 'walkup', oldtown: 'oldrow', southside: 'rough', nightlife: 'nightrow', redlight: 'nightrow', industrial: 'warehouse',
    factory: 'warehouse', harbor: 'warehouse', civic: 'civicblock', luxury: 'condo', beach: 'beachblock', houses: 'house', park: 'pavilion', airport: 'hangar', rural: 'house' }[st] || 'mixed';
}
// the archetypes that are many little buildings when the footprint is big (each part its own height)
const GENERIC = new Set(['mixed', 'walkup', 'oldrow', 'rough', 'nightrow', 'office', 'glass', 'condo', 'civicblock', 'beachblock', 'townhouse', 'house', 'villa', 'warehouse', 'shed']);

// split a building into sections: x into shop units (strips) or parts no wider than ~16 tiles, y into rows
// no deeper than ~16 tiles (only the south row has the street front)
function sectionsOf(c, b, A) {
  const rnd = rndOf(b.id, 77), xs = [], ys = [];
  const units = (b.walkIn && b.walkIn.units.length) ? b.walkIn.units.map((u) => ({ cx: (u.x0 + u.x1 + 1) / 2, kind: u.kind, door: u.door })) : null;
  if (A === 'strip' || (units && units.length > 1)) {
    // one section per business: walk-in units, else the sign positions, else the prefab's doors
    let cuts = [];
    if (units && units.length > 1) cuts = units.map((u) => u.cx);
    else if (b.signs && b.signs.length > 1) cuts = b.signs.map((s) => s.x / TILE);
    else if (b.prefab >= 0 && PREFABS[c.M.prefabs[b.prefab].key]) { const p = c.M.prefabs[b.prefab]; cuts = PREFABS[p.key].doors.map((f) => p.tx + f * p.tw); }
    cuts.sort((a, q) => a - q);
    let x = b.tx;
    for (let i = 0; i < cuts.length; i++) {
      const nx = i === cuts.length - 1 ? b.tx + b.tw : Math.round((cuts[i] + cuts[i + 1]) / 2);
      if (nx - x >= 2) xs.push([x, nx - x, i]);
      x = nx;
    }
    if (!xs.length) xs.push([b.tx, b.tw, 0]);
    else { const last = xs[xs.length - 1]; last[1] = b.tx + b.tw - last[0]; }
  } else if (A === 'house' && b.tw >= 10 && b.tw <= 18 && b.th <= 14) {
    // a house and its garage wing (lower, its own roof) on the side away from the front door
    const ww = clamp(Math.round(b.tw * 0.32), 3, 5), doorL = b.door ? b.door.tx < b.tx + b.tw / 2 : rnd() < 0.5;
    if (doorL) xs.push([b.tx, b.tw - ww, 0], [b.tx + b.tw - ww, ww, 1, 'wing']);
    else xs.push([b.tx, ww, 1, 'wing'], [b.tx + ww, b.tw - ww, 0]);
  } else if (b.lookW) xs.push([b.tx, b.lookW, 0]);
  else if (b.whole) xs.push([b.tx, b.tw, 0]);
  else if (b.tw > (GENERIC.has(A) ? 18 : 26)) {
    let x = b.tx, k = 0;
    while (x < b.tx + b.tw) { let w = GENERIC.has(A) ? 7 + Math.floor(rnd() * 7) : 16; if (b.tx + b.tw - x - w < 5) w = b.tx + b.tw - x; xs.push([x, w, k++]); x += w; }
  } else xs.push([b.tx, b.tw, 0]);
  if (b.th > 18 && GENERIC.has(A) && !b.whole) {
    let y = b.ty;
    while (y < b.ty + b.th) { let h = 9 + Math.floor(rnd() * 6); if (b.ty + b.th - y - h < 6) h = b.ty + b.th - y; ys.push([y, h]); y += h; }
  } else ys.push([b.ty, b.th]);
  // a drive-in bay cut into the front (the paint shops): the walls step back round it
  const bays = (c.M.bays || []).filter((q) => q.tx >= b.tx && q.tx + q.tw <= b.tx + b.tw && q.ty >= b.ty && q.ty + q.th === b.ty + b.th);
  for (const q of bays) for (const X of [q.tx, q.tx + q.tw]) {
    const i = xs.findIndex(([x, w]) => X > x && X < x + w);
    if (i >= 0) { const [x, w, ui, role] = xs[i]; xs.splice(i, 1, [x, X - x, ui, role], [X, x + w - X, 60 + xs.length, role]); }
  }
  const out = [];
  ys.forEach(([ty, th0], ri) => xs.forEach(([tx, tw, ui, role]) => {
    const bay = ri === ys.length - 1 ? bays.find((q) => q.tx <= tx && q.tx + q.tw >= tx + tw) : null, th = bay ? th0 - bay.th : th0;
    if (th <= 0) return;
    const sec = { tx, ty, tw, th, row: ri, rows: ys.length, k: ri * 31 + ui, unit: ui, south: ri === ys.length - 1, role: role || null, parts: xs.length, mid: tx <= b.tx + b.tw / 2 && tx + tw > b.tx + b.tw / 2, bay };
    if (sec.south) {
      // what's in front of it: a street front gets doors and shops; a wall behind another building stays plain
      let open = 0; for (let x = tx; x < tx + tw; x++) { const t = c.tile(x, ty + th); if (t !== T.BUILDING && t !== T.WALL && t !== T.WATER && t !== T.DEEP) open++; }
      // (b.back: a World v2 building whose front faces north, away from the camera: its south wall is a plain back)
      // (a walk-in turned round, its doorway on the north - shared/map.js walkInSouth: its south wall a back as well, no
      // shopfront and no door there to walk up to that doesn't open)
      const turned = !!b.walkIn && !b.walkIn.south;
      if (turned) sec.turned = true;
      sec.front = !b.back && !turned && (open >= tw * 0.5 || b.prefab >= 0 || !!b.hand || !!b.walkIn);
      if (units && !turned) { const u = units.find((q) => q.door && q.door.tx >= tx && q.door.tx < tx + tw); if (u) { sec.walk = u; sec.doorX = (u.door.tx - tx) * TILE + 4; sec.doorW = (u.door.w || 2) * TILE - 8; } }
      if (sec.doorX === undefined && b.door && b.door.tx >= tx && b.door.tx < tx + tw) sec.doorX = (b.door.tx - tx) * TILE + 7;
      if (b.signs && b.signs.length) { const s = b.signs.find((q) => q.x >= tx * TILE && q.x < (tx + tw) * TILE) || (xs.length === 1 ? b.signs[0] : null); if (s) sec.sign = clean(s.text, 26); }
      if (units && sec.walk) sec.ukind = sec.walk.kind;
    }
    out.push(sec);
  }));
  return out;
}

// the rooftop kit: [kind, x, y] (footprint centre, from the section's north-west corner); a kind ending in '@' is
// turned a quarter (its footprint swapped). KITS: [w, d, h] at heading 0
const KITS = { ac: [30, 22, 16], acs: [18, 14, 11], hvac: [44, 30, 22], vent: [10, 10, 12], pipe: [8, 8, 22], sky: [24, 18, 7], dish: [18, 14, 18], tank: [26, 26, 44],
  plant: [30, 12, 10], palm: [22, 22, 40], solar: [30, 20, 8], heli: [82, 82, 3], hut: [34, 26, 36], ant: [14, 14, 63], stack: [18, 18, 72], bill: [130, 12, 118],
  hatch: [16, 16, 9], chim: [12, 12, 39], line: [60, 4, 30], umb: [30, 30, 30], table: [14, 14, 12], lounge: [34, 14, 16], cool: [36, 36, 36], duct: [64, 10, 11],
  skyL: [24, 18, 7], string: [60, 4, 30], neon: [110, 6, 48], npic: [110, 6, 130], rpool: [96, 60, 10],
  // a roof garden's (gardenKit): 'bed|w|d|h|box|plant|v' a raised bed of any size (its height here: the tallest planting's top), 'tree|kind|box|v'
  bed: [48, 20, 44], tree: [24, 24, 78], perg: [44, 34, 36], bench: [32, 10, 14], shed: [30, 24, 40], butt: [12, 12, 17], comp: [18, 16, 13], lant: [6, 6, 16], dome: [190, 190, 174], gdome: [100, 100, 102], cdome: [94, 94, 97] };
// 'neon|TEXT|c' is a lit sign standing at the roof's front edge (c: its NEONC colour)
// a place's name short enough for a roof sign: 'the' and its trade's word dropped, whole words up to 14 letters
const doorName = (n) => { const w = String(n || 'OPEN').toUpperCase().replace(/[|]/g, ' ').replace(/\b(THE|CASINO|RESORT)\b/g, ' ').split(/\s+/).filter(Boolean); let o = ''; for (const x of w) { if ((o ? o.length + 1 : 0) + x.length > 14) break; o = o ? o + ' ' + x : x; } return o || (w[0] || 'OPEN').slice(0, 14); };
const kitBase = (k) => k.replace(/@$/, '').split('|')[0];
function kitModel(k) {
  switch (k) {
    case 'ac': return P.roofAC(true); case 'acs': return P.roofAC(false); case 'hvac': return P.hvacUnit(); case 'vent': return P.roofVent(); case 'pipe': return P.ventStack(22);
    case 'sky': return P.skylight(); case 'dish': return P.dish(); case 'tank': return P.waterTank(); case 'plant': return P.roofPlanter(30); case 'palm': return P.pottedPalm();
    case 'solar': return TW.solarPanel(30, 20); case 'heli': return U.helipad(40); case 'hut': return P.roofHut(34, 26, 30); case 'ant': return P.antennaMast(60); case 'stack': return P.smokeStack(70, 7);
    case 'hatch': return P.roofHatch(); case 'chim': return P.chimney(34); case 'line': return P.laundryLine(60); case 'umb': return P.umbrella('#f0ece4', '#2f7a5c'); case 'table': return P.cafeTable();
    case 'lounge': return D.lounger('#f0eee8'); case 'cool': return P.coolingTower(36, 30); case 'duct': return P.duct(64);
    case 'skyL': return P.skylight(1); case 'string': return P.stringLights(60, 1); case 'rpool': return roofPool();
    case 'perg': return GD.pergola(); case 'bench': return P.bench(); case 'shed': return GD.gardenShed(30, 24, 26, '#3a6a8a'); case 'butt': return GD.waterButt();
    case 'comp': return GD.compostBin(); case 'lant': return GD.gardenLantern(); case 'dome': return obsDome(180, 1); case 'gdome': return obsDome(90, 2); case 'cdome': return obsDome(84, 1);   // (cdome: a copper cupola - Midtown's flatiron)
    default: return P.roofVent();
  }
}
// (a roof garden's bed is painted for its roof alone - props-garden.js roofBed, about a millisecond - so it isn't kept)
const kitSprite = (k) => (kitBase(k) === 'bed' ? GD.roofBed(...k.split('|').slice(1).map((q, i) => (i === 3 || i === 4 ? q : +q))) : memo('kit:' + k, () => {
  if (kitBase(k) === 'neon') { const [, text, ci] = k.split('|'); return makeSignBoard({ t: 'sign', text, face: 'neon', bg: '#16141e', fg: NEONC[+ci % NEONC.length], lit: true, z: 22, posts: true }); }
  if (kitBase(k) === 'npic') return makeSignBoard({ t: 'sign', k: 'pic', pic: k.split('|')[1], z: 14 });   // ('npic|key': a picture sign on posts at the roof's edge - neonpics.js)
  if (kitBase(k) === 'tree') { const a = k.split('|'); return GD.roofTree(a[1], a[2], +a[3]); }
  return voxSprite(kitModel(kitBase(k)), k.endsWith('@') ? PI / 2 : 0);
}));
// Lay out a roof's kit: pieces stay clear of each other, of the parapets (margin m) and of `avoid` rects; rows of
// units get a walkway of pads along their south side (painted on the deck)
function layout(w, d, rnd, m, avoid = []) {
  const occ = avoid.map((q) => q.slice()), out = [], pads = [];
  const dims = (k, rot) => { const [a, b] = KITS[kitBase(k)]; return rot ? [b, a] : [a, b]; };
  const fits = (x, y, kw, kd, g = 5, mm = m) => x >= mm && y >= mm && x + kw <= w - mm && y + kd <= d - mm && !occ.some(([ox, oy, ow, od]) => x < ox + ow + g && x + kw + g > ox && y < oy + od + g && y + kd + g > oy);
  const add = (k, x, y, kw, kd, rot) => { occ.push([x, y, kw, kd]); out.push([rot ? k + '@' : k, Math.round(x + kw / 2), Math.round(y + kd / 2)]); };
  const L = {
    out, pads, fits, add,
    free(k, n, north = false, rotP = 0) {                 // anywhere (north: the back 55% of the roof)
      for (let t = 0, got = 0; t < n * 14 && got < n; t++) {
        const rot = rnd() < rotP, [kw, kd] = dims(k, rot), sx = w - 2 * m - kw, sy = north ? (d - 2 * m) * 0.55 - kd : d - 2 * m - kd;
        if (sx < 0 || sy < 0) continue;
        const x = m + rnd() * sx, y = m + rnd() * sy;
        if (fits(x, y, kw, kd)) { add(k, x, y, kw, kd, rot); got++; }
      }
      return L;
    },
    row(k, n, rot = false, gap = 6) {                      // a block of units in one or two rows, a walkway in front
      if (k === 'ac' && n > 3) n = 3; else if (k === 'acs' && n > 4) n = 4;   // (no long rows of identical units - the owner, 11-14)
      if (n <= 0) return L;
      const [kw, kd] = dims(k, rot), rows = n > 3 && rnd() < 0.5 ? 2 : 1, per = Math.ceil(n / rows), bw = per * kw + (per - 1) * gap, bd = rows * kd + (rows - 1) * gap;
      if (w - 2 * m - bw < 0 || d - 2 * m - bd - 16 < 0) return n > 1 ? L.row(k, n - 1, rot, gap) : L;
      for (let t = 0; t < 24; t++) {
        const x = m + rnd() * (w - 2 * m - bw), y = m + rnd() * (d - 2 * m - bd - 16);
        if (!fits(x, y, bw, bd + 14)) continue;
        for (let i = 0; i < n; i++) add(k, x + (i % per) * (kw + gap), y + Math.floor(i / per) * (kd + gap), kw, kd, rot);
        pads.push([Math.round(x) - 2, Math.round(y + bd + 3), Math.round(bw) + 4, 12]); occ.push([x, y + bd, bw, 14]);
        return L;
      }
      return n > 1 ? L.row(k, n - 1, rot, gap) : L;
    },
    edge(k, n) {
      const mm = Math.max(3, m - 5);
      for (let t = 0, got = 0; t < n * 10 && got < n; t++) {
        const side = Math.floor(rnd() * 3), rot = side > 0, [kw, kd] = dims(k, rot);
        if (w - 2 * mm - kw < 0 || d - 2 * mm - kd < 0) continue;
        const x = side === 1 ? mm : side === 2 ? w - mm - kw : mm + rnd() * (w - 2 * mm - kw), y = side === 0 ? mm : mm + rnd() * (d - 2 * mm - kd);
        if (fits(x, y, kw, kd, 4, mm)) { add(k, x, y, kw, kd, rot); got++; }
      }
      return L;
    },
    grid(k, nx, ny, gap = 3) {                             // panels in a block (solar arrays, skylight rows)
      const [kw, kd] = dims(k, false), bw = nx * kw + (nx - 1) * gap, bd = ny * kd + (ny - 1) * gap;
      if (w - 2 * m - bw < 0 || d - 2 * m - bd < 0) return nx > 1 ? L.grid(k, nx - 1, ny, gap) : L;
      for (let t = 0; t < 16; t++) {
        const x = m + rnd() * (w - 2 * m - bw), y = m + rnd() * (d - 2 * m - bd);
        if (!fits(x, y, bw, bd)) continue;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) add(k, x + i * (kw + gap), y + j * (kd + gap), kw, kd, false);
        return L;
      }
      return L;
    },
    front(k) {
      const [kw, kd] = dims(k, false), mm = Math.max(3, m - 4);
      for (let t = 0; t < 8; t++) { const x = mm + rnd() * (w - 2 * mm - kw), y = d - mm - kd - 2; if (w - 2 * mm - kw >= 0 && fits(x, y, kw, kd, 4, mm)) { add(k, x, y, kw, kd, false); return L; } }
      return L;
    },
    corner(k, rot = false) {                               // in a corner of the roof (stair huts, tanks)
      const [kw, kd] = dims(k, rot), cs = [[m, m], [w - m - kw, m], [m, d - m - kd - 12], [w - m - kw, d - m - kd - 12]];
      for (let t = 0; t < 4; t++) { const [x, y] = cs[(t + Math.floor(rnd() * 4)) % 4]; if (fits(x, y, kw, kd)) { add(k, x, y, kw, kd, rot); return L; } }
      return L;
    },
  };
  return L;
}
// the kit for a flat roof by archetype (counts grow with the roof's area): { kit, pads }
// plain: a plain building's roof (no sign, no hand look: map.js roofOne's) - a big one gets more on it (below)
// A roof's character (11-26, the shared kit's audit #3 - counted first: a row of AC units stood on 77% of the world's
// 5,462 flat roofs, on every strip and 93% of the walk-ups): 'row' the block of units with its walkway; 'few' one or
// two small ones, apart; 'none' no units - what else a roof of its kind carries (skylights, a washing line, planters,
// solar panels, pipes). Along a street the characters go by ROOF_CYCLE (roofRanks: no two neighbours share one); a big
// building with plant to house keeps its row for 'few' too.
export const ROOF_CYCLE = ['none', 'row', 'none', 'few', 'none', 'row', 'few'];
const PLANT_ROOFS = new Set(['glass', 'office', 'terminal', 'hotel', 'hospital', 'police', 'fire', 'school', 'bank', 'court', 'cityhall', 'civicblock', 'theatre']);
const HOME_ROOFS = new Set(['walkup', 'rough', 'oldrow', 'townhouse', 'mixed', 'condo', 'beachblock', 'villa']);
function kitFor(A, w, d, rnd, tier, spec, avoid = null, plain = false, how = null) {
  if (w < 64 || d < 56) return { kit: [], pads: [] };
  const area = w * d - (avoid ? avoid[2] * avoid[3] : 0), n = clamp(Math.round(area / 15000), 1, plain && area > 100000 ? 9 : 6), r = rnd, big = area > 40000, rough = tier === 'rough';
  const L = layout(w, d, r, (spec.rimW || 4) + 6, avoid ? [avoid] : []);
  const ch0 = how || ROOF_CYCLE[Math.floor(hh(spec.seed | 0, 91, 5) * ROOF_CYCLE.length)], ch = ch0 === 'few' && PLANT_ROOFS.has(A) ? 'row' : ch0;
  const units = (k, m, rot = false) => {
    if (ch === 'row') return L.row(k, m, rot);
    if (ch === 'few') return L.free('acs', m > 2 ? 2 : 1);
    const v = r();
    if (HOME_ROOFS.has(A)) { if (v < 0.3) L.free('sky', 1 + (m > 2 ? 1 : 0)); else if (v < 0.5) L.free('line', 1, false, 0.5); else if (v < 0.72) L.edge('plant', 2 + (m >> 1)); else if (v < 0.86) L.grid('solar', 2, 1); else L.free('pipe', 2); }
    else if (PLANT_ROOFS.has(A)) { if (v < 0.4) L.grid('skyL', 2, 1, 8); else if (v < 0.75) L.grid('solar', 2 + (m > 2 ? 1 : 0), 2); else L.free('cool', 1, true); }
    else { if (v < 0.4) L.free('sky', 1 + (m > 2 ? 1 : 0)); else if (v < 0.7) L.grid('solar', 2, 1 + (m > 3 ? 1 : 0)); else if (v < 0.85) L.free('skyL', 1); else L.free('pipe', 2); }
    return L;
  };
  // (a roof garden - spec.garden, World v3's handcrafted districts, or a 'green' roof: its beds and furniture go round
  // the roof's own kit, laid after it: gardenKit)
  switch (A) {
    case 'glass': case 'office': case 'hotel': case 'terminal':
      if (area > 200000 && A !== 'hotel' && r() < 0.3) L.free('heli', 1);   // (a helipad on a big roof only - not on every mid-rise office: the owner's 11-14 pass)
      L.corner('hut'); if (big && r() < 0.5) L.free('cool', 1 + (r() < 0.4 ? 1 : 0), true);
      units('ac', n + 1, r() < 0.3); if (big) L.row('hvac', 1 + (r() < 0.5 ? 1 : 0), true);
      if (r() < 0.35) L.free('ant', 1, true); if (r() < 0.4) L.free('dish', 1);
      L.free('vent', 2 + (n >> 1)); L.free('pipe', 2); if (r() < 0.5) L.free('skyL', 1 + (r() < 0.5 ? 1 : 0));
      if (A === 'hotel' && r() < 0.5) L.front(`neon|${clean(spec.signText || 'HOTEL', 10)}|${(spec.seed >> 3) % 7}`);
      if (A === 'hotel' && r() < 0.6) { L.edge('plant', 3); L.free('umb', 2); L.free('lounge', 2, false, 0.5); if (r() < 0.5) L.free('string', 1); }
      break;
    case 'hospital': L.free('heli', 1); L.row('hvac', 2); units('ac', n); L.corner('hut'); L.free('vent', 3); break;
    case 'police': case 'fire': L.free('ant', 1, true); L.free('dish', 2); units('ac', n); L.corner('hut'); L.free('vent', 2); break;
    case 'walkup': case 'rough':
      if (r() < 0.55) L.free('tank', 1, true); if (r() < 0.4) L.corner('hut'); else L.free('hatch', 1);
      L.edge('chim', 1 + (r() * 3 | 0)); units('acs', Math.max(1, n - 1)); L.free('vent', 2); L.free('pipe', 1 + (r() < 0.5 ? 1 : 0));
      if (rough || A === 'rough' || r() < 0.3) L.free('dish', 1 + (r() < 0.4 ? 1 : 0));
      if (r() < (A === 'rough' ? 0.55 : 0.35)) L.free('line', 1, false, 0.5);
      if (r() < 0.3) L.edge('plant', 2);
      break;
    case 'condo': case 'beachblock': case 'villa':
      L.edge('plant', 2 + (n >> 1)); L.free('palm', 1 + (n >> 2));
      if (r() < 0.6) { L.free('umb', 1 + (r() < 0.5 ? 1 : 0)); L.free('lounge', 2, false, 0.5); L.free('table', 1); if (r() < 0.35) L.free('string', 1); }
      units('acs', Math.max(1, n >> 1)); if (r() < 0.5) L.corner('hut'); if (r() < 0.4) L.free('skyL', 1);
      break;
    case 'oldrow': case 'townhouse':
      if (r() < 0.35) L.free('tank', 1, true); L.edge('chim', 1 + (r() * 2 | 0)); L.edge('plant', 1 + (r() < 0.5 ? 1 : 0)); units('acs', n); L.free('vent', 1);
      if (r() < 0.25) L.free('line', 1, false, 0.5); L.free('hatch', 1);
      break;
    case 'warehouse': case 'factory': case 'shed': case 'hangar': case 'pits':
      if (A === 'factory') L.free('stack', 1 + (r() < 0.5 ? 1 : 0), true);
      if (A === 'warehouse' || A === 'hangar') L.grid('sky', Math.max(1, Math.floor((w - 40) / 64)), d > 200 ? 2 : 1, 34);
      L.row('vent', Math.min(6, n + 2), false, 18); L.row('hvac', 1);
      if (A === 'factory') { if (r() < 0.5) L.free('tank', 1); L.free('duct', 1 + (r() < 0.5 ? 1 : 0), false, 0.5); }
      break;
    case 'school': L.grid('solar', 3, 2); units('ac', n); L.free('vent', 2); L.corner('hut'); break;
    case 'bank': case 'court': case 'cityhall': case 'civicblock': case 'theatre':
      L.row('hvac', 1); units('ac', n); if (r() < 0.5) L.free('skyL', 2); L.corner('hut'); L.free('vent', 2); if (r() < 0.5) L.edge('plant', 2);
      break;
    case 'nightrow': case 'club': case 'arcade': case 'tattoo':
      if (r() < 0.45) L.front(`neon|${pick(['BAR', 'LIVE', 'DANCE', 'COCKTAILS', 'CLUB', 'KARAOKE', 'LOUNGE', 'MOTEL'], r())}|${Math.floor(r() * 7)}`);
      units('ac', n); L.free('vent', 2);
      if (r() < 0.5) { L.free('umb', 2); L.free('table', 2); L.edge('plant', 2); L.free('string', 1 + (r() < 0.5 ? 1 : 0), false, 0.5); }
      if (r() < 0.5) L.free('dish', 1); L.free('hatch', 1);
      break;
    case 'garage': case 'yardoffice': case 'den': case 'block': case 'hut': case 'siteoffice': case 'poolhouse':
      units('acs', Math.min(2, n)); L.free('vent', 1 + (n >> 1)); if (rough && r() < 0.5) L.free('dish', 1);
      break;
    case 'grandstand': L.free('vent', 2); break;
    case 'house': case 'cottage':                          // a sun deck over the garage
      L.edge('plant', 2); L.free('umb', 1); L.free('table', 1); if (r() < 0.5) L.free('lounge', 1, false, 0.5);
      break;
    default:                                               // shops, mixed blocks and strips
      if (A === 'mixed' && w >= 150 && r() < 0.18) L.free('bill', 1, true);
      if (big && r() < 0.5) L.row('hvac', 1); units('ac', n, r() < 0.3); if (ch !== 'none') L.free('acs', n >> 1); L.free('vent', 1 + (n >> 1)); if (r() < 0.3) L.free('sky', 1);
      if (r() < 0.15) L.grid('solar', 2 + (r() * 3 | 0), 2); if (A === 'mixed' && r() < 0.2) L.free('tank', 1, true); L.free('hatch', 1); if (r() < 0.2) L.edge('plant', 2);
  }
  // (the owner, 2026-11-03: "Huge, plain buildings ... add nothing": a big plain roof is dressed as the buildings kit's
  // roofs are - the sheds' and works' solar arrays and plant, the blocks' water tower, skylight rows, more units)
  if (plain && area > 100000) {
    if (A === 'warehouse' || A === 'factory' || A === 'shed' || A === 'hangar') { L.grid('solar', 2 + (r() * 3 | 0), 2); L.row('hvac', 1, true); if (r() < 0.5) L.free('duct', 1, false, 0.5); }
    else { if (r() < 0.6) L.corner('tank'); L.grid('skyL', 2 + (r() < 0.5 ? 1 : 0), 1, 8); units('acs', 2); if (r() < 0.4) L.free('dish', 1); }
  }
  // (the owner, 11-14: a big roof that stays "one huge flat grey roof with a row of AC units" gets what else stands on a
  // city's roofs - two of a water tank, a stairwell hut, skylights, solar panels, a billboard, a terrace, a dish; the
  // works' and sheds' their solar arrays, skylights and ducts)
  if (area > 150000 && !spec.garden && spec.roofMat !== 'green') {
    const works = A === 'warehouse' || A === 'factory' || A === 'shed' || A === 'hangar' || A === 'pits';
    const V = works ? ['solar', 'skyL', 'duct', 'solar'] : A === 'block' || A === 'garage' ? ['solar', 'hut', 'tank', 'solar'] : ['tank', 'hut', 'skyL', 'solar', 'bill', 'terrace', 'dish', 'tank'];   // (a car park's top deck: no terrace)
    const a = Math.floor(r() * V.length), b = (a + 1 + Math.floor(r() * (V.length - 1))) % V.length;
    for (const v of V[a] === V[b] ? [V[a]] : [V[a], V[b]]) {
      if (v === 'tank' || v === 'hut') L.corner(v);
      else if (v === 'skyL') L.grid('skyL', 2 + (r() < 0.5 ? 1 : 0), 1 + (d > 260 ? 1 : 0), 8);
      else if (v === 'solar') L.grid('solar', 2 + (r() * 3 | 0), 2);
      else if (v === 'duct') L.free('duct', 1, false, 0.5);
      else if (v === 'bill' && w >= 150) L.free('bill', 1, true);
      else if (v === 'terrace') { L.free('umb', 2); L.free('table', 2); L.free('string', 1, false, 0.5); }
      else if (v === 'dish') L.free('dish', 1);
    }
  }
  if (spec.garden || spec.roofMat === 'green') gardenKit(L, A, w, d, spec);
  return { kit: L.out, pads: L.pads };
}
// A roof garden (the owner, 10-17: "clearly a rooftop garden", not a patch of lawn): raised beds (props-garden.js
// roofBed) round the roof's kit in one of a few plans (beds along the parapets, allotment rows, a framed court, a grid),
// what grows by the garden's theme, then the furniture where there's room; scaled to the roof, seeded by the building.
const G_BOX = { brick: ['brick', 'timber', 'corten', 'sleeper', 'grey'], stone: ['stone', 'timber', 'concrete', 'sage'], glass: ['concrete', 'corten', 'char', 'timber'], concrete: ['concrete', 'char', 'corten', 'timber'] };
const G_BOXES = ['timber', 'grey', 'sage', 'sleeper', 'corten', 'concrete', 'char', 'brick'];
const G_THEME = {
  flower: [['fl', 6], ['shrub', 2], ['lav', 1.5], ['grass', 1.2], ['ball', 0.7], ['box', 0.4]],
  kitchen: [['veg', 6], ['tall', 2.5], ['herb', 2], ['straw', 1.2], ['sun', 0.6], ['fl', 1]],
  formal: [['box', 2.4], ['ball', 2.4], ['lav', 2], ['fl', 1.6], ['shrub', 0.8]],
  mixed: [['fl', 3.5], ['veg', 2], ['herb', 1.6], ['shrub', 1.6], ['lav', 1], ['grass', 1], ['tall', 0.8], ['straw', 0.5]],
};
const G_TREES = ['olive', 'maple', 'bamboo', 'bay', 'birch'];
const wpk = (list, u) => { let t = list.reduce((a, q) => a + q[1], 0) * u; for (const q of list) if ((t -= q[1]) < 0) return q[0]; return list[list.length - 1][0]; };
function gardenKit(L, A, w, d, spec) {
  const r = rndOf(spec.seed | 0, 4243), mm = (spec.rimW || 4) + 2;
  if (w - 2 * mm < 44 || d - 2 * mm < 36) return;
  // (a huge roof's garden is a terrace on the front part of it, spec.gzone: buildings.js paves that and leaves the rest
  // of the roof membrane round its plant)
  let x0 = mm, y0 = mm, x1 = w - mm, y1 = d - mm;
  if ((x1 - x0) * (y1 - y0) > 200000) {
    const zw = Math.max(380, Math.round((x1 - x0) * (0.55 + r() * 0.15))), zh = Math.max(300, Math.round((y1 - y0) * (0.55 + r() * 0.15)));
    if (x1 - x0 > zw) { x0 = Math.round(x0 + r() * (x1 - x0 - zw)); x1 = x0 + zw; }
    if (y1 - y0 > zh) y0 = y1 - zh;
    spec.gzone = [x0 - 10, y0 - 10, x1 + 10, y1 + 10];
  }
  const iw = x1 - x0, ih = y1 - y0, area = iw * ih, small = area < 22000 || iw < 96 || ih < 80, big = area > 70000, sc = clamp(Math.sqrt(area) / 240, 1, 1.5);
  const home = A === 'hotel' || A === 'condo' || A === 'beachblock' || A === 'villa', civic = A === 'glass' || A === 'office' || A === 'terminal' || A === 'bank' || A === 'court' || A === 'cityhall' || A === 'civicblock' || A === 'theatre';
  const theme = pick(home ? ['flower', 'formal', 'mixed', 'flower'] : civic ? ['formal', 'flower', 'mixed'] : ['mixed', 'kitchen', 'flower', 'mixed', 'kitchen', 'formal'], r());
  const boxes = G_BOX[spec.style] || G_BOXES, box = pick(boxes, r()), bh = (theme === 'kitchen' ? 12 : 8) + 2 * Math.floor(r() * 2), even = (v) => Math.round(v / 2) * 2;
  const bd = even((16 + 2 * Math.floor(r() * 4)) * sc), path = even((14 + 2 * Math.floor(r() * 3)) * sc), maxL = even((56 + 8 * Math.floor(r() * 6)) * sc);
  const pal = [Math.floor(r() * 6), Math.floor(r() * 6)];
  let last = null, nBeds = 0, kitchen = false;
  const plantOf = (len, north, vert) => {
    let p = null;
    for (let k = 0; k < 4 && (!p || p === last); k++) p = wpk(G_THEME[theme], r());
    if (len < 28 && (p === 'veg' || p === 'tall' || p === 'sun')) p = theme === 'kitchen' ? 'herb' : 'shrub';     // (a short bed: something that fills it)
    if ((p === 'sun' || p === 'tall') && (vert || (!north && r() < 0.6))) p = theme === 'kitchen' ? 'veg' : 'grass';   // (the tall ones at the back, in rows across the view)
    last = p; if (p === 'veg' || p === 'tall' || p === 'herb' || p === 'straw') kitchen = true;
    return p === 'fl' ? 'fl' + pal[r() < 0.7 ? 0 : 1] : p;
  };
  const bed = (x, y, bw, bdd, north) => { if (nBeds >= 40) return; L.add(`bed|${bw}|${bdd}|${bh}|${box}|${plantOf(Math.max(bw, bdd), north, bdd > bw)}|${Math.floor(r() * 8)}`, x, y, bw, bdd, false); nBeds++; };
  // a run of beds from (x, y), len long along x (hz) or y, dep deep: split round whatever stands in its way, and into
  // beds of up to maxL with a gap to step through between them
  const run = (x, y, len, dep, hz, north = false) => {
    x = Math.round(x); y = Math.round(y); len = Math.floor(len / 2) * 2;
    if (len < 20 || dep < 12) return;
    const st = 4, n = Math.floor(len / st), ok = [];
    for (let i = 0; i < n; i++) ok.push(hz ? L.fits(x + i * st, y, st, dep, 3, mm) : L.fits(x, y + i * st, dep, st, 3, mm));
    for (let i = 0; i < n;) {
      if (!ok[i]) { i++; continue; }
      let j = i; while (j < n && ok[j]) j++;
      const a0 = i * st, span = (j - i) * st;
      if (span >= 20) {
        const k = Math.max(1, Math.ceil((span + 6) / (maxL + 6))), bl = Math.floor((span - (k - 1) * 6) / k / 2) * 2;
        for (let q = 0; q < k; q++) { const a = a0 + q * (bl + 6); if (hz) bed(x + a, y, bl, dep, north); else bed(x, y + a, dep, bl, north); }
      }
      i = j;
    }
  };
  // a free spot in the garden for something kw x kd (south: its front half first), or null
  const spot = (kw, kd, south = false, g = 4) => {
    for (let t = 0; t < 40 && iw >= kw && ih >= kd; t++) {
      const x = Math.round(x0 + r() * (iw - kw)), y = Math.round(south && t < 26 ? y0 + ih * 0.35 + r() * (ih * 0.65 - kd) : y0 + r() * (ih - kd));
      if (L.fits(x, y, kw, kd, g, mm)) return [x, y];
    }
    return null;
  };
  const put = (k, kw, kd, south, g) => { const p = spot(kw, kd, south, g); if (p) L.add(k, p[0], p[1], kw, kd, false); return p; };
  const tree = (x, y) => { if (L.fits(x, y, 24, 24, 3, mm)) { L.add(`tree|${pick(G_TREES, r())}|${box === 'brick' || box === 'stone' ? box : pick(['concrete', 'corten', box], r())}|${Math.floor(r() * 6)}`, x, y, 24, 24, false); return true; } return false; };
  // island beds over a rect with paths round them (now and then a tree among them)
  const islands = (ax0, ay0, ax1, ay1) => {
    const bw = even(Math.min(maxL, (40 + r() * 40) * sc)), bdd = bd + 2 * Math.floor(r() * 4), nx = Math.floor((ax1 - ax0 + path) / (bw + path)), ny = Math.floor((ay1 - ay0 + path) / (bdd + path));
    if (nx < 1 || ny < 1) return;
    const gx = Math.round(ax0 + (ax1 - ax0 - (nx * bw + (nx - 1) * path)) / 2), gy = Math.round(ay0 + (ay1 - ay0 - (ny * bdd + (ny - 1) * path)) / 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const u = r(), x = gx + i * (bw + path), y = gy + j * (bdd + path);
      if (u < 0.1 && bdd >= 24) tree(x + (bw >> 1) - 12, y); else if (u < 0.88) run(x, y, bw, bdd, true, j === 0);
    }
  };
  // small trees in big planters first, in the corners (the beds then run between them)
  const nt = small ? (r() < 0.45 ? 1 : 0) : 1 + (r() < 0.55 ? 1 : 0) + (big && r() < 0.5 ? 1 : 0);
  const cs = [[x0 + 4, y0], [x1 - 28, y0], [x0 + 4, y1 - 24], [x1 - 28, y1 - 24]];   // (a little in: a crown spreads past its planter)
  for (let i = 0, k = Math.floor(r() * 4), got = 0; i < 4 && got < nt; i++) if (tree(...cs[(k + i * (r() < 0.5 ? 1 : 3)) % 4])) got++;
  // the beds, by the plan
  const plan = small ? 'edge' : wpk([['edge', 3], ['rows', theme === 'kitchen' ? 4 : 1.2], ['court', 2], ['grid', 1.8]], r()), seatH = small ? 0 : even(44 * sc);
  if (plan === 'edge') {
    run(x0, y0, iw, bd, true, true);
    const sideL = ih - bd - 6 - (r() < 0.6 ? seatH : 0), south = !small && r() < 0.4;
    if (r() < 0.85) run(x0, y0 + bd + 6, sideL, bd, false);                                            // the west
    if (r() < 0.85) run(x1 - bd, y0 + bd + 6, sideL * (0.5 + r() * 0.5), bd, false);                    // the east
    if (south) run(x0 + bd + 10, y1 - bd, iw - 2 * bd - 20, bd, true);                                 // behind the south parapet: its plants over it
    // the middle: island beds where there's room for them and a path round them, else now and then one
    const ix0 = x0 + bd + path, ix1 = x1 - bd - path, iy0 = y0 + bd + path, iy1 = y1 - (south ? bd : 0) - path - seatH;
    if (ix1 - ix0 >= 60 && iy1 - iy0 >= bd + 10) islands(ix0, iy0, ix1, iy1);
    else if (!small && r() < 0.5) run(x0 + iw * 0.3, y0 + ih * 0.42, iw * 0.4, bd, true);
  } else if (plan === 'rows') {
    const split = iw > 170, ns = ih > iw * 1.6 && r() < 0.6;
    if (ns) { for (let x = x0; x + bd <= x1; x += bd + path) run(x, y0, ih - seatH, bd, false, true); }
    else for (let y = y0, j = 0; y + bd <= y1 - seatH; y += bd + path, j++) {
      if (split) { run(x0, y, iw / 2 - path / 2, bd, true, j === 0); run(x0 + iw / 2 + path / 2, y, iw / 2 - path / 2, bd, true, j === 0); }
      else run(x0, y, iw, bd, true, j === 0);
    }
  } else if (plan === 'court') {
    run(x0, y0, iw, bd, true, true);
    const cw = Math.min(iw, ih - bd - 12) * (0.62 + r() * 0.2), qx = Math.round(x0 + (iw - cw) / 2), qy = Math.round(y0 + bd + 12 + (ih - bd - 12 - cw) / 2), half = cw / 2 - 8;
    run(qx, qy, half, bd, true); run(qx + cw / 2 + 8, qy, half, bd, true);
    run(qx, qy + cw - bd, half, bd, true); run(qx + cw / 2 + 8, qy + cw - bd, half, bd, true);
    run(qx, qy + bd + 6, cw - 2 * bd - 12, bd, false); run(qx + cw - bd, qy + bd + 6, cw - 2 * bd - 12, bd, false);
    if (!tree(Math.round(qx + cw / 2 - 12), Math.round(qy + cw / 2 - 12))) { const p = put('umb', 30, 30); if (p) L.out.push(['table', p[0] + 15, p[1] + 15]); }   // the middle: a tree, or a table
    if (qx - x0 >= bd + path) { run(x0, y0 + bd + 6, ih - bd - 6 - seatH, bd, false); run(x1 - bd, y0 + bd + 6, ih - bd - 6 - seatH, bd, false); }   // (room either side: beds along them)
  } else {
    const sz = bd + even((10 + 2 * Math.floor(r() * 4)) * sc), nx = Math.max(1, Math.floor((iw + path) / (sz + path))), ny = Math.max(1, Math.floor((ih - seatH + path) / (sz + path)));
    const gx = Math.round(x0 + (iw - (nx * sz + (nx - 1) * path)) / 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) run(gx + i * (sz + path), y0 + j * (sz + path), sz, sz, true, j === 0);
  }
  // somewhere to sit (a big garden: two places): a pergola over a table, or a table under an umbrella; a bench; loungers
  // on a hotel's or a condo's
  let seat = null;
  for (let k = 0, n = big && area > 110000 ? 2 : 1; k < n; k++) {
    let p = null;
    if (!small && big && r() < 0.35) { p = put('perg', 44, 34, true); if (p) L.out.push(['table', p[0] + 22, p[1] + 17]); }
    if (!p && r() < 0.8) { p = put('umb', 30, 30, true); if (p) L.out.push(['table', p[0] + 15, p[1] + 15]); }
    seat = seat || p;
  }
  if (r() < (seat ? 0.45 : 0.9)) put('bench', 32, 10, false);
  if (home && r() < 0.6) put('lounge', 34, 14, true);
  // a kitchen garden's shed, water butt and compost bin
  if (kitchen && !small && r() < 0.6) put('shed', 30, 24, false);
  if (kitchen && r() < 0.7) put('butt', 12, 12, false, 2);
  if (kitchen && !small && r() < 0.45) put('comp', 18, 16, false);
  // after dark: festoon lights over the seats, or lanterns along the beds
  if (seat && r() < 0.55) put('string', 60, 4, true, 2);
  else if (nBeds > 2 && r() < 0.5) for (let i = 0, n = 2 + Math.floor(r() * 2); i < n; i++) put('lant', 6, 6, false, 2);
}
// the roof deck's material, parapet height and thickness by archetype (spec.roofMat, lip, rimW)
const GARDENS = new Set(['mixed', 'walkup', 'oldrow', 'office', 'glass', 'condo', 'civicblock', 'nightrow', 'hotel']);
function roofOf(A, D, rnd, spec) {
  if (spec.roofMat) return;
  const r = rnd(), rough = D.tier === 'rough';
  let m, lip = 8, rw = 4;
  switch (A) {
    case 'glass': case 'office': case 'terminal': case 'hotel': m = r < 0.5 ? 'gravel' : r < 0.85 ? 'membrane' : A !== 'hotel' && r < 0.93 ? 'sedum' : 'green'; lip = 10; rw = 5; break;
    case 'condo': case 'beachblock': m = r < 0.4 ? 'paver' : r < 0.6 ? 'deck' : r < 0.75 ? 'green' : 'membrane'; lip = 10; break;
    case 'walkup': case 'rough': m = rough || A === 'rough' ? (r < 0.5 ? 'rubber' : 'tar') : r < 0.7 ? 'tar' : 'gravel'; lip = 10 + (rnd() * 4 | 0); break;
    case 'oldrow': case 'townhouse': m = r < 0.6 ? 'tar' : 'gravel'; lip = 10; break;
    case 'warehouse': case 'factory': case 'shed': case 'hangar': case 'pits': case 'grandstand': m = spec.style === 'corrugated' || r < 0.5 ? 'metal' : 'membrane'; lip = 3; rw = 3; break;
    case 'garage': case 'yardoffice': case 'den': case 'block': case 'hut': case 'siteoffice': case 'poolhouse': case 'shack': m = r < 0.5 ? 'tar' : 'gravel'; lip = 5; rw = 3; break;
    case 'hospital': case 'school': case 'police': case 'fire': m = r < 0.6 ? 'membrane' : 'gravel'; lip = 8; rw = 5; break;
    case 'bank': case 'court': case 'cityhall': case 'civicblock': case 'theatre': m = r < 0.6 ? 'gravel' : r < 0.8 ? 'membrane' : r < 0.9 ? 'sedum' : 'green'; lip = 10; rw = 5; break;
    case 'nightrow': case 'club': case 'arcade': case 'tattoo': m = r < 0.6 ? 'tar' : 'rubber'; break;
    default: m = r < 0.4 ? 'gravel' : r < 0.8 ? 'tar' : 'membrane';
  }
  if (rough && m === 'tar') m = 'rubber';
  Object.assign(spec, { roofMat: m, lip, rimW: rw });
}
// a roof garden's deck: the garden's paving ('green': buildings.js roofDeck), on a garden the plan put on tar, rubber or
// membrane too; a 'green' roof too small for a garden, or one whose kit is set (bare: no garden laid on it), is sedum
function gardenRoof(spec, w, d, bare = false) {
  if (spec.roofMat === 'green' && (bare || w < 64 || d < 56)) spec.roofMat = 'sedum';
  else if (spec.garden && (spec.roofMat === 'tar' || spec.roofMat === 'rubber' || spec.roofMat === 'membrane' || spec.roofMat === 'gravel')) spec.roofMat = 'green';
}
// a setback: a smaller volume standing on the roof (offices step back, walk-ups have a taller rear, condos a
// penthouse), with windows on every floor and its own roof
const UPPER = { glass: 0.85, office: 0.75, hotel: 0.6, condo: 0.55, terminal: 0.5, hospital: 0.6, walkup: 0.35, mixed: 0.35, oldrow: 0.25, nightrow: 0.3, civicblock: 0.5,
  beachblock: 0.4, bank: 0.3, court: 0.4, cityhall: 0.5, school: 0.3, police: 0.4, theatre: 0.3 };
function upperOf(A, D, rnd, spec, w, d) {
  const p = UPPER[A] || 0;
  if (!p || w < 150 || d < 150 || rnd() >= p) return null;
  const rw = spec.rimW || 4, inS = 34 + Math.round(rnd() * Math.min(80, d * 0.3)), inN = rnd() < 0.4 ? 0 : rw + 6 + Math.round(rnd() * 20);
  const inW = rnd() < 0.5 ? Math.round(rnd() * w * 0.3) + rw + 6 : rw + 6, inE = rnd() < 0.5 ? Math.round(rnd() * w * 0.3) + rw + 6 : rw + 6;
  const uw = w - inW - inE, ud = d - inS - inN;
  if (uw < 90 || ud < 70) return null;
  const tall = A === 'glass' || A === 'office' || A === 'hotel' || A === 'condo' || A === 'terminal' || A === 'hospital';
  const fl = tall ? 1 + Math.floor(rnd() * (D.style === 'towers' ? 5 : 3)) : 1 + (rnd() < 0.3 ? 1 : 0);
  const us = { w: uw, d: ud, seed: spec.seed + 17, glowOnly: true, night: NIGHT, floors: fl + 1, groundH: 0, blank: true, style: spec.style, wallColor: spec.wallColor, parapet: 4,
    balconies: !!spec.balconies && rnd() < 0.5, shutters: spec.shutters || null, roof: 'flat', ...(spec.med ? { win: spec.win, panels: spec.panels, sober: spec.sober, med: 1 } : null) };   // (a hospital's upper block: its wards too)
  roofOf(A, D, rnd, us); gardenRoof(us, uw, ud);
  return { spec: us, x: inW, y: inN };
}
// a hand look's setback (b.art.up: shared/world3-towers.js - a split tower's crown): insets w, e, n, s (tiles) and floors
function upperArt(u, A, D, rnd, spec, w, d) {
  const inW = u.w * TILE, inN = u.n * TILE, uw = w - inW - u.e * TILE, ud = d - inN - u.s * TILE;
  if (uw < 90 || ud < 70) return null;
  const us = { w: uw, d: ud, seed: spec.seed + 17, glowOnly: true, night: NIGHT, floors: u.floors + 1, groundH: 0, blank: true, style: spec.style, wallColor: spec.wallColor, ...(spec.brickTone ? { brickTone: spec.brickTone } : {}), win: spec.win, ...(spec.med ? { panels: spec.panels, sober: spec.sober, med: 1 } : null), parapet: 6, roof: 'flat' };
  roofOf(A, D, rnd, us);
  return { spec: us, x: inW, y: inN };
}
const winXs = (w, avoid = [], gap = 36, m = 10) => { const out = []; for (let x = m; x + 16 <= w - m; x += gap) if (!avoid.some(([a, b]) => x + 16 > a - 5 && x < b + 5)) out.push(x); return out; };

// the small towns' wood looks (World v3, 8.13.1): by district - Timber Bend, Willow Crossing, Sandpiper Bay and
// Northshore's beach towns - for the generic archetypes (the town's houses, shop rows and blocks)
const TOWN_OF = { 57: 'log', 58: 'farm', 59: 'beach', 54: 'beach' };
const TOWN_ARCH = new Set(['mixed', 'oldrow', 'townhouse', 'beachblock', 'villa', 'house', 'handshop', 'rough', 'walkup']);
const TOWN_LOOK = {
  log: { walls: ['#6e4a30', '#7a5436', '#5e4030', '#8a6440', '#6a5a44'], roofs: ['#3e4448', '#4a3a30', '#5a4a3a'], two: 0.3, hip: 0.2 },
  farm: { walls: ['#e8e4d8', '#f0ecdc', '#d8c8a0', '#c84a3a', '#e0d8c0'], roofs: ['#5a5c64', '#6a4a3a', '#7a7c84'], two: 0.35, hip: 0.3 },
  beach: { walls: ['#9ac8d0', '#e8d8b0', '#f0c8b0', '#b8d8b8', '#f4f0e4', '#d0b8d8'], roofs: ['#6a5040', '#8a8c90', '#5a6a7a'], two: 0.25, hip: 0.5 },
};
// (H40, 8.13.2) the towns' own buildings, by the look the world build gave each (shared/world3-towns.js townModels:
// b.look): the archetype it is drawn from, then townLook's wood - a shopfront's false front over its porch (the porch,
// the antlers, the yards' logs and silos, the steeple and the dock are m.townKit's models: townKit below); the cabins'
// dark logs, the farmhouses' white clapboard; the clinic, the sheriff and the motel one storey of clapboard under a
// gable; the church white with a slate roof; the sawmill's open shed, the elevator's tall head house, the co-op's
// barn-red shed
const LOOK_ARCH = { cabin: 'cabin', farmhouse: 'farmhouse', cottage: 'house', stilts: 'house', clinic: 'hospital', sheriff: 'police', motel: 'hotel', sawmill: 'shed', elevator: 'factory', coop: 'shed', church: 'church' };
const FLATS = new Set(['shopfront', 'beachshop', 'lodgerow', 'surfrow', 'feedrow']);
function townLook(spec, b, s, TL, rnd, w, pitched) {
  const L = b.look, wood = (c) => Object.assign(spec, { style: 'siding', wallColor: c, balconies: false, ivy: 0, graffiti: 0, grime: 0.1, fireEscape: false, boarded: 0 });
  const gable = (c, slope = 0.4) => { Object.assign(spec, { pitch: 'gable', ridge: 'ew', roof: 'shingle', roofColor: c, slope }); delete spec.parapet; return true; };
  const label = (re, t) => { for (const p of spec.plaques || []) if (re.test(p.text)) p.text = t; };
  if (FLATS.has(L)) {
    wood(L === 'lodgerow' && s.unit === 0 ? '#4e3424' : b.lookC || pick(TL.walls, rnd()));
    spec.floors = 1; delete spec.height;
    return gable(pick(TL.roofs, rnd()), 0.3);
  }
  switch (L) {
    case 'cabin': wood(pick(['#6e4a30', '#7a5436', '#5e4030', '#8a6440'], rnd())); spec.roofColor = pick(['#3e6a5a', '#4a3a30', '#3e4448'], rnd()); return pitched;
    case 'farmhouse': wood(pick(['#f0ecdc', '#ece8dc', '#f4f0e4'], rnd())); spec.roofColor = pick(['#5a5e6a', '#6a4a3a', '#4a4e58'], rnd()); return pitched;
    case 'clinic': wood('#eeeae0'); spec.floors = 1; label(/HOSPITAL/, 'CLINIC'); return gable('#6a7280');
    case 'sheriff': wood('#c8a878'); spec.floors = 1; label(/POLICE/, 'SHERIFF'); return gable('#4a3a30');
    case 'motel': wood('#e8dcc0'); spec.floors = 1; return gable('#7a4a3a', 0.32);
    case 'church': Object.assign(spec, { style: 'siding', wallColor: '#f2f0ea', roof: 'shingle', roofColor: '#4a4e58' }); return true;
    case 'sawmill': wood('#7a6248'); Object.assign(spec, { height: 76, roof: 'metal', windows: [], doors: [{ x: 8, w: w - 16, kind: 'roller', open: true, h: 62 }] }); return false;
    case 'elevator': Object.assign(spec, { style: 'corrugated', wallColor: '#b8b4aa', height: 176, roof: 'metal', windows: [], doors: [{ x: Math.round(w / 2 - 26), w: 52, kind: 'roller', open: true, h: 56 }] }); return false;
    case 'coop': wood('#a8402e'); Object.assign(spec, { height: 70 }); return gable('#7a7c84', 0.32);
  }
  return pitched;
}
// (H40) what stands round the towns' buildings and along Sandpiper Bay's boardwalk and pier (m.townKit)
const TKIT = { porch: 'tPorch', antlers: 'tAntlers', logs: 'tLogs', loader: 'tLoader', saw: 'tSaw', silos: 'tSilos', steeple: 'tSteeple', dock: 'tDock', sacks: 'tSacks', boards: 'tBoards', shelter: 'tShelter', rail: 'pierRail', bench: 'bench', lamp: 'lampPost' };
function townKit(c, I, list) {
  const M = c.M;
  for (const k of list) {
    const m = TKIT[k.k];
    if (!m) continue;
    const hd = qa(k.a || 0, k.k === 'rail' ? 32 : 4), K = k.k;
    const a = K === 'porch' ? [k.len || 160, k.z || 0, k.ff || 0, k.c || '#7a5436', k.open ? 1 : 0] : K === 'logs' || K === 'saw' || K === 'dock' || K === 'rail' ? [k.len || 160] : K === 'silos' ? [k.n || 4, k.len || 360] : K === 'boards' ? [k.n || 5] : K === 'lamp' ? ['cast', 1] : [];
    put(I, vitem(`tk:${m}:${a.join(',')}:${hd.toFixed(3)}`, m, a, k.x, k.y, hd, null, K === 'antlers' ? { z0: k.z || 50 } : null));
    if (K === 'lamp') lightAt(I, k.x, k.y, 80, 130, [1, 0.85, 0.6], 1.2, 'lamp');
    if (K === 'porch' && k.ff) falseFrontSigns(M, I, k);
  }
}
// What stands in front of a front over its names (the placement lint's nameCovered; the owner, 11-14: "a building's own
// name band or blade sign vs a canopy ... in front of it - fix the class"): a canopy or a porte-cochere on the map, out
// over the pavement before a building. A plaque on the wall under its roof's line is lifted clear above it (unstackSigns
// after, so it stays clear of the others); the shop's sign, which sits on the shopfront, goes up onto the cover itself -
// a porte-cochere's name standing on its roof's front edge, as the casinos' have it - and the one behind is marked moved.
const COVERS = new Set(['porte', 'canopy']);
// the name up on a cover's front edge: the shop's sign in its own face and colours, standing z px up at x, y (the
// cover's front edge), at most mw px wide; the one on the wall behind is marked moved (buildings.js doesn't paint it)
function coverSign(I, sg, x, y, mw0, z) {
  sg.moved = 'cover';
  const mw = Math.round(mw0), key = `cvs:${sg.text}:${sg.face || 'civic'}:${sg.pal ? [sg.pal.p, sg.pal.i].join('/') : ''}:${mw}:${z}`;
  put(I, { key, recipe: { t: 'sign', text: sg.text, face: sg.face || 'civic', pal: sg.pal || null, lit: sg.lit !== false, z, maxW: mw }, x: Math.round(x), y: Math.round(y), ext: [Math.ceil(mw / 2) + 4, z + 60, Math.ceil(mw / 2) + 4, 6] });
}
function coverFronts(c, I) {
  const M = c.M;
  for (const p of M.props) {
    if (!p || !COVERS.has(p.t)) continue;
    const w = p.w || (p.t === 'porte' ? 300 : 150), d = p.d || (p.t === 'porte' ? 96 : 80), h = (p.h || (p.t === 'porte' ? 58 : 52)) + (p.t === 'porte' ? 12 : 10);
    const tx = Math.floor(p.x / TILE);
    let items = null;
    for (let ty = Math.floor((p.y - d / 2 - 8) / TILE), k = 0; k < 5 && !items; k++, ty--) if (M.inside(tx, ty) && (M.tiles[M.idx(tx, ty)] === T.BUILDING || M.tiles[M.idx(tx, ty)] === T.FLOOR)) items = I.byB.get(M.bld[M.idx(tx, ty)]);   // (a walk-in's room is FLOOR)   // (the building it stands before: up to a few tiles back)
    if (!items) continue;
    for (const it of items) {
      const sp = it.recipe && it.recipe.spec;
      if (!sp || !sp.w || it.x > p.x + w / 2 || it.x + sp.w < p.x - w / 2) continue;
      const back = p.y - d / 2 - it.y;   // (its back edge in front of the wall's foot)
      if (back < -4 || back > 120) continue;
      const vTop = h - back + 2, x0 = p.x - w / 2 - it.x, x1 = p.x + w / 2 - it.x;   // (how far up the wall its roof reaches, on screen)
      let moved = false;
      for (const q of sp.plaques || []) { if (!q || !q.text || q.v === undefined || q.v >= vTop) continue; const r = plaqueBox(q, sp.w); if (r[2] > x0 && r[0] < x1) { q.v = vTop + 2; moved = true; } }
      if (moved) unstackSigns(sp);
      const sg = sp.shop && sp.shop.sign;
      if (sg && sg.text && !sg.moved && vTop > 34 && p.x > it.x + 8 && p.x < it.x + sp.w - 8) {   // (its roof up over the sign's foot: the name onto its front edge)
        coverSign(I, sg, p.x, p.y + d / 2 + 1, Math.min(w - 24, 300), h + 2);
      }
    }
  }
}
// A shopfront's false front stands over its porch, up in front of the wall where its sign is (the placement lint's
// nameCovered: every town shop's name hidden behind its own boards - the owner, 11-14, "fix the class"): each shop's sign
// goes up on the boards instead, over its own stretch of them, in its own face and colours; the one on the wall behind is
// marked moved. (The porch's boards rise 40..ff px up its back edge, 14 px in front of its ground point's 17 behind.)
function falseFrontSigns(M, I, k) {
  const len = k.len || 160, tx = Math.floor(k.x / TILE), ty = Math.floor((k.y - 34) / TILE);
  if (!M.inside(tx, ty)) return;
  const bi = M.bld[M.idx(tx, ty)], items = bi >= 0 ? I.byB.get(bi) : null;
  if (!items) return;
  for (const it of items) {
    const sp = it.recipe && it.recipe.spec, sg = sp && sp.shop && sp.shop.sign;
    if (!sg || !sg.text || sg.moved) continue;
    const a = Math.max(it.x, k.x - len / 2 + 4), b = Math.min(it.x + sp.w, k.x + len / 2 - 4);
    if (b - a < 48) continue;
    sg.moved = 'ff';
    const z = Math.round((k.ff || 104) * 0.62) + 12, mw = Math.round(b - a - 10), key = `ffs:${sg.text}:${sg.face || 'civic'}:${sg.pal ? [sg.pal.p, sg.pal.i].join('/') : ''}:${mw}:${z}`;
    put(I, { key, recipe: { t: 'sign', text: sg.text, face: sg.face || 'civic', pal: sg.pal || null, lit: sg.lit !== false, z, maxW: mw }, x: Math.round((a + b) / 2), y: Math.round(k.y) + 1, ext: [Math.ceil(mw / 2) + 4, z + 60, Math.ceil(mw / 2) + 4, 6] });
  }
}

// ---- the signs' faces and colours by trade (wave A1; signfont.js) ---------------------------------------------------
// the POIs standing in each building (by the building's record)
let PB_M = null, PB = null;
export function letGo() { PB_M = PB = null; }   // (a window left behind was kept by this alone: worker.js, 12-30)
// (World v3's window: the lists keep the world's indexes, so the places outside it are holes - every page bake of a
// shop's sign threw here and fell back without the statics, and was never kept: baked again each time it came in view)
function poisOf(M, b) {
  if (PB_M !== M) { PB_M = M; PB = new Map(); for (const p of M.pois || []) { const q = p && p.b !== undefined ? M.buildings[p.b] : null; if (!q) continue; let l = PB.get(q); if (!l) PB.set(q, (l = [])); l.push(p); } }
  return PB.get(b) || [];
}
// a shop sign's trade: its own business (the walk-in unit's POI, else the POI named like the sign, else the building's
// only shop) - its name's words, its kind, its store - then the window's kind and the archetype
function signTrade(c, b, A, s, spec) {
  const sg = spec.shop.sign, u = s.walk, ps = poisOf(c.M, b).filter((p) => p.kind !== 'home' && p.kind !== 'atm');
  let p = u && u.poi !== undefined ? ps.find((q) => q.id === u.poi) : null;
  if (!p) p = ps.find((q) => clean(q.label, 30) === sg.text) || (ps.length === 1 ? ps[0] : null);
  // (the whole name's words, where the board had room for only part of it - 11-26: OVERTIME SPORTS GR, a grill, read as a
  // sports shop - but not its branch after a dash: a district's name is no trade)
  const whole = [p && p.label, b.name].map((t) => clean(t, 99).split(' - ')[0]).find((t) => t.length > sg.text.length && t.startsWith(sg.text));
  return spec.shop.trade || tradeOf({ name: whole || sg.text, kind: p ? p.kind : u ? u.kind : null, store: (p && p.store) || (u && u.trade) || null, shop: spec.shop.kind, A });
}
// the red light over a hospital's doors [reach px, strength] (the owner, 11-22: the front "glows so hard that it washes
// out whatever the name/text is" - it was 140 px at 1.2)
const HOSP_SIGN_LIGHT = [100, 0.55];
// how a trade's board throws its light: [strength, z above its foot]
const SIGN_LIGHT = { neon: 1.2, panel: 0.8, ink: 0.6, flood: 0.5 };
// a shop sign styled by its trade: the face, a sibling palette by the building (two clinics differ, neighbours differ),
// the icon; a hand-planned front (b.art) keeps its own panel colour, its ink made legible; and its light on the pavement
function styleSign(spec, c, b, A, s, named, lights, hand) {
  const sg = spec.shop.sign, trade = signTrade(c, b, A, s, spec), st = signStyle(trade, (b.id * 7 + s.k) | 0), T = TRADES[st.trade];
  let pal = st.pal;
  if (hand && sg.bg) {
    if (T.face === 'neon') pal = palOf({ p: '#16141e', i: rgbOf(sg.fg || st.pal.h), neon: true }, T);
    else {
      pal = palOf([sg.bg, st.pal.i], T);
      if (contrast(pal.i, pal.p) < 4.5) pal.i = rgbOf(sg.fg || [250, 248, 240]);
      legible(pal);
      pal.t = T.tile ? T.tile.map(rgbOf) : [pal.p, pal.i];
    }
  }
  Object.assign(sg, { trade: st.trade, face: st.face, pal, icon: st.icon, glow: sg.lit === false ? undefined : st.lit, bulbs: st.bulbs });
  // (the window is the trade's: buildings.js GOODS_OF - 11-26, a pharmacy showed a mart's shelves, a gun shop a pawnbroker's guitars)
  { const g = goodsOf(st.trade, spec.shop.kind); if (g !== spec.shop.kind) spec.shop.goods = g; }
  delete sg.bg; delete sg.fg;
  const col = pal.neon ? pal.h : st.lit === 'panel' && contrast(pal.p, [0, 0, 0]) > 8 ? pal.p : pal.i;
  lights.push([spec.w / 2, 10, 60 + signLift(spec), 90, col.map((v) => 0.4 + (v / 255) * 0.6), (SIGN_LIGHT[st.lit] || 0.5) * (pal.neon ? 1 : glowOf(col)), 'sign']);   // (a pale face throws less: its own light washed its words out)
}
// a plaque that says what the front's sign already says: the same name, or a word of it (POLICE on GULL HARBOR POLICE)
const nameKey = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
export function sameName(a, b) {
  const p = nameKey(a), q = nameKey(b);
  return !!p && !!q && (p === q || (p.length >= 5 && (' ' + q + ' ').includes(' ' + p + ' ')) || (q.length >= 5 && (' ' + p + ' ').includes(' ' + q + ' ')));
}
// One name per front (11-12: OLD TOWN INFIRMARY twice; 11-15: Canvas Savings Bank, FreshHub Grocery along its sections,
// BANK over the FIRST PIXEL BANK board - the lint's nameTwice): the shop's sign, the portico's lettering (when it fits),
// the plaques - a later board saying a name again goes; a one-word portico (BANK) that's a word of a board's name too;
// a portico off its front's edge has no letters. The middle section of a face first.
const porticoFits = (p) => !!(p && p.text) && Math.min(lineMask(p.text, 'serif').w, lineMask(p.text, 'civic').w) * 2 <= p.w - 8;
const oneWord = (t) => !nameKey(t).includes(' '), wordOf = (w, t) => (' ' + nameKey(t) + ' ').includes(' ' + nameKey(w) + ' ');
export function frontNames(spec) {
  const L = spec.shop && spec.shop.sign && spec.shop.sign.text ? [{ t: spec.shop.sign.text, k: 'sign' }] : [];
  if (porticoFits(spec.portico)) L.push({ t: spec.portico.text, k: 'portico' });
  for (const pq of spec.plaques || []) if (pq && pq.text) L.push({ t: pq.text, k: 'plaque' });
  return L;
}
function names(L) {
  const said = [], dup = (t) => said.some((q) => sameName(q, t));
  const face = L.flatMap(({ spec: s }) => [s.shop && s.shop.sign && s.shop.sign.text, ...(s.plaques || []).map((q) => q && q.text)]).filter(Boolean);
  for (const { spec: s, lights } of L) {
    if (s.portico && s.portico.text && !(s.portico.x >= 0 && s.portico.x + s.portico.w <= s.w)) s.portico = { ...s.portico, text: null };
    const sg = s.shop && s.shop.sign;
    if (sg && sg.text) { if (dup(sg.text)) { delete s.shop.sign; if (lights) for (let j = lights.length - 1; j >= 0; j--) if (lights[j][6] === 'sign') lights.splice(j, 1); } else said.push(sg.text); }
    const pt = porticoFits(s.portico) && s.portico.text;
    if (pt) { if (dup(pt) || (oneWord(pt) && face.some((t) => wordOf(pt, t)))) s.portico = { ...s.portico, text: null }; else said.push(pt); }
    if (s.plaques) s.plaques = s.plaques.filter((q) => !q || !q.text || (!dup(q.text) && said.push(q.text)));
  }
}
export function oneName(spec) { names([{ spec }]); return spec; }
// list: a building's sections [{ s, spec, lights }] -> list, one name along each face
export function oneNameAcross(list) {
  const faces = new Map();
  for (const e of list) { if (!e.spec || e.s.vox || e.s.frame) continue; const k = e.s.ty + e.s.th; let l = faces.get(k); if (!l) faces.set(k, (l = [])); l.push(e); }
  for (const L of faces.values()) if (L.length > 1) names([...L.filter((e) => e.s.mid), ...L.filter((e) => !e.s.mid)]);
  return list;
}
// a plaque styled: its trade's face and palette when it has one (a clinic's white and green, the fire station's red), its
// own colours made legible otherwise, in the small face
function stylePlaque(pq, A, seed) {
  if (pq.pal || pq.face === 'neon') return;
  const trade = pq.trade !== undefined && pq.trade !== null ? pq.trade : null;
  if (trade && TRADES[trade]) { const st = signStyle(trade, seed); pq.face = pq.face || st.face; pq.pal = st.pal; pq.glow = st.lit; return; }
  const P = legible(palOf([pq.bg || '#f4f2ea', pq.fg || [40, 36, 32]]));
  pq.pal = P; pq.face = pq.face || 'civic';
}

// the makeBuilding spec, rooftop kit and lights of one section. lights: [dx, dy, z, r, col, k, kind] from the
// section's south-west corner (dy south of the front wall)
// The cash machines set into the fronts (map.js wallAtm: an 'atmw' 5 px out from the wall's foot) and the planters stood
// against them, by the row of the wall's foot -> a front's [x0, x1] spans of them (facade px from its section's west
// edge, the thing's width and a margin)
const ATM_ROWS = new WeakMap(), PLANTER_REACH = 44;
export function frontAtms(M, tx, footTy, tw) {
  let I = ATM_ROWS.get(M);
  if (!I) {
    I = new Map();
    const add = (row, x, hw, k) => { let l = I.get(row); if (!l) I.set(row, (l = [])); l.push([x, hw, k]); };
    for (const p of M.props || []) {
      if (!p) continue;
      if (p.t === 'atmw' && p.inside === undefined) add(Math.floor((p.y - 5) / TILE), p.x, 21, 'atm');
      // (and a flower box or a potted shrub stood in front - plantFor: a planter on the paving - within PLANTER_REACH px
      // of the wall's foot, tall enough to reach the window: the OPEN not behind it either)
      else if (POTTED.test(p.t) || /^planter_/.test(p.t)) for (let ty = Math.floor((p.y - PLANTER_REACH) / TILE); ty <= Math.floor(p.y / TILE); ty++) if (p.y >= ty * TILE) add(ty, p.x, 26, 'planter');
    }
    ATM_ROWS.set(M, I);
  }
  const out = [], X0 = tx * TILE, X1 = (tx + tw) * TILE;
  for (const [x, hw, k] of I.get(footTy) || []) if (x > X0 - hw && x < X1 + hw) out.push([Math.round(x - X0 - hw), Math.round(x - X0 + hw), k]);   // ([x0, x1, 'atm' | 'planter']: buildings.js storefront opens the awning over a machine)
  return out;
}
// The tall street furniture standing before a front (the map's props: a phone box, a lamp post, a power pole; a filling
// station's pumps, for the canopy over them): by the row of the wall's foot -> [[x0, x1, top]...], its span in facade px
// from the section's west edge and how far up the wall it reaches on screen (its height less how far out it stands).
// open / board: the wall heights of the foot of a window's OPEN and of the shop's board; least: the shortest board kept.
export const FRONT_TALL = { open: 24, board: 48, least: 56, kinds: { phonebox: [11, 60, 10], lamp: [3, 90, 0], plamp: [3, 90, 0], upole: [4, 116, 0] }, pump: [55, 66, -25] };   // (a kind: half its width, its height, half its depth - a box's top is drawn that much further up the wall)
const TALL_ROWS = new WeakMap();
export function frontTall(M, tx, footTy, tw) {
  let I = TALL_ROWS.get(M);
  if (!I) {
    I = new Map();
    const add = (x, hw, H, y) => { for (let ty = Math.floor((y - H) / TILE); ty <= Math.floor(y / TILE); ty++) { let l = I.get(ty); if (!l) I.set(ty, (l = [])); l.push([x, hw, H, y]); } };
    for (const p of M.props || []) { const K = p && !p.wall && p.inside === undefined ? FRONT_TALL.kinds[p.t] : null; if (K) add(p.x, K[0], K[1] + K[2], p.y); }
    for (const p of M.pumps || []) add(p.x, FRONT_TALL.pump[0], FRONT_TALL.pump[1], p.y + FRONT_TALL.pump[2]);
    TALL_ROWS.set(M, I);
  }
  const out = [], X0 = tx * TILE, X1 = (tx + tw) * TILE, foot = footTy * TILE;
  for (const [x, hw, H, y] of I.get(footTy) || []) {
    const top = H - (y - foot);
    if (y >= foot - 4 && top > 0 && x > X0 - hw && x < X1 + hw) out.push([Math.round(x - X0 - hw), Math.round(x - X0 + hw), Math.round(top)]);
  }
  return out;
}
// the widest stretch of [a, b] clear of the held spans: [x0, x1], or null
export function clearStretch(held, a, b) {
  const H = held.map(([x0, x1]) => [Math.max(a, x0), Math.min(b, x1)]).filter(([x0, x1]) => x1 > x0).sort((p, q) => p[0] - q[0]);
  let best = null, at = a;
  for (const [x0, x1] of [...H, [b, b]]) { if (x0 - at > (best ? best[1] - best[0] : 0)) best = [at, x0]; at = Math.max(at, x1); }
  return best;
}
function specOf(c, b, A, s, D) {
  const rnd = rndOf(b.id * 31 + s.k, 911), w = s.tw * TILE, d = s.th * TILE, seed = ((b.id * 7919 + s.k * 131) >>> 0) % 100000 + 7;
  const st = D.style, tier = D.tier, rough = tier === 'rough', low = tier === 'low' || tier === 'red';
  const lights = [], WARM = LIGHT.warmWindow;
  const wall = (pal) => pick(WALLS[pal] || WALLS.commercial, rnd());
  const named = s.sign || signName(b);
  const front = s.south && s.front;
  const doorX = clamp(s.doorX ?? Math.round(w * (0.3 + rnd() * 0.4)) - 9, 6, Math.max(6, w - 30));
  const spec = { w, d, seed, glowOnly: true, night: NIGHT, roof: 'flat' };
  let kit = null, pitched = false;
  const shopName = (pool) => named || pick(SHOPNAMES[pool] || SHOPNAMES.shop, rnd());
  // a storefront on the ground floor: kind (storefront interior), sign text, awning (null = band/sign only); the sign's
  // face and colours come from its trade (styleSign, once the front is settled)
  const shop = (kind, text, o = {}) => {
    if (!o.sc) rnd();   // (the old random colour deal's draw, kept: the front's other choices - awning, roof, kit - stay as they were)
    const sh = { kind, door: s.doorX !== undefined ? doorX : rnd() < 0.5 ? 'left' : 'right', open: true, people: o.people ?? (rnd() < 0.6 ? 1 + (rnd() * 3 | 0) : 0), clerkShirt: o.shirt };
    if (s.doorW) sh.doorW = s.doorW;
    if (text) sh.sign = { text: clean(text, 30), lit: true };
    if (o.awning !== null && (o.awning || rnd() < 0.55)) sh.awning = o.awning || pick(AWN, rnd());
    if (!sh.sign && !sh.awning) sh.band = pick(AWN, rnd());
    if (o.grille) sh.grille = true;
    if (o.openSign) sh.openSign = { col: [255, 60, 70] };
    const av = s.south ? frontAtms(c.M, s.tx, s.ty + s.th, s.tw) : null;
    if (av && av.length) sh.avoid = av;   // (a cash machine set in this front: the window's OPEN sign not behind it)
    spec.shop = sh;
    const dx = typeof sh.door === 'number' ? sh.door + (sh.doorW || 22) / 2 : sh.door === 'left' ? 21 : w - 21;
    shopSpill(lights, w, dx);
  };
  const plainDoors = (o = {}) => {
    const dw = o.dw || 22;
    spec.doors = [{ x: doorX, w: dw, kind: 'door', open: o.open ?? rnd() < 0.25 }];
    spec.windows = winXs(w, [[doorX, doorX + dw]], o.gap || 36);
    spec.porchLight = o.porch ?? true;
    if (spec.porchLight) lights.push([doorX + dw + 4, 8, 34, 56, [1, 0.8, 0.5], 0.8, 'window']);
  };
  const upperLights = (floors, cool = 0.15) => {
    if (floors < 2) return;
    const n = w > 220 ? 2 : 1;
    for (let i = 0; i < n; i++) lights.push([w * (n === 1 ? 0.5 : i ? 0.75 : 0.25), 8, 40 + floors * 18, 70 + floors * 16, rnd() < cool ? LIGHT.coolWindow : WARM, 0.32 + floors * 0.05, 'window']);
  };
  // a vertical blade sign at one end of the facade (on the upper floors)
  const blade = (text, col, v) => { const x = rnd() < 0.5 ? 10 : w - 32; if (w < 90) return; (spec.blades ||= []).push({ text, x, v, col }); lights.push([x + 11, 10, v + 40, 130, col.map((q) => q / 255), 1.3, 'neon']); };
  const neon = (text, col, v) => { const t = clean(text, 20); (spec.plaques ||= []).push({ text: t, cx: w / 2, v, bg: '#1c1a28', fg: col, lit: true, face: 'neon' }); lights.push([w / 2, 14, v + 8, 150, col.map((q) => q / 255), 1.6, 'neon']); };
  switch (A) {
    case 'house': case 'cottage': {
      // the choices a house's parts share come from the building; the garage wing is one storey under its own roof
      const br = rndOf(b.id, 912), tile = st === 'beach' || st === 'luxury' || st === 'oldtown' || br() < 0.22, style = tile ? 'stucco' : br() < 0.6 ? 'siding' : 'stucco';
      const wc = pick(WALLS[st === 'beach' ? 'beach' : 'houses'], br()), rc = tile ? pick(TILEC, br()) : pick(ROOFC, br()), sh = br() < 0.45 ? pick(SHUT, br()) : null, two = br() < (st === 'luxury' ? 0.7 : 0.4);
      if (s.role === 'wing') {
        const gw = clamp(w - 24, 48, 112);
        spec.doors = front ? [{ x: Math.round((w - gw) / 2), w: gw, kind: 'garage', open: rnd() < 0.3 }] : [];
        Object.assign(spec, { floors: 1, style, wallColor: wc, roof: tile ? 'tile' : 'shingle', roofColor: rc, blank: !front, porchLight: front, windows: [] });
        if (rnd() < 0.3 && !tile) { spec.roof = 'flat'; spec.roofMat = 'deck'; spec.lip = 6; spec.rimW = 3; s.deck = true; } else { Object.assign(spec, { pitch: 'gable', ridge: rnd() < 0.6 ? 'ns' : 'ew', slope: 0.42 }); pitched = true; }
        break;
      }
      const solo = s.parts === 1, gw = solo && w >= 220 && d >= 96 && rnd() < 0.75 ? 56 : 0, gx = doorX < w / 2 ? w - gw - 12 : 12;
      spec.doors = [{ x: doorX, w: 18, kind: 'door', open: rnd() < 0.15 }];
      if (gw) spec.doors.push({ x: gx, w: gw, kind: 'garage', open: rnd() < 0.3 });
      Object.assign(spec, { floors: two && w >= 150 ? 2 : 1, style, wallColor: wc, pitch: br() < 0.62 ? 'hip' : 'gable', roof: tile ? 'tile' : 'shingle', roofColor: rc, slope: 0.48 + br() * 0.2,
        chimney: !tile && br() < 0.45, windows: winXs(w, spec.doors.map((q) => [q.x, q.x + q.w]), 38), porchLight: true, shutters: sh, solar: !tile && rnd() < 0.25, skylight: rnd() < 0.3 });
      if (spec.pitch === 'gable' && rnd() < 0.5) spec.ridge = 'ns';
      pitched = true; s.garage = gw ? [gx, gw] : null;
      lights.push([doorX + 22, 8, 34, 60, [1, 0.8, 0.5], 0.9, 'window']); upperLights(spec.floors, 0.1);
      break;
    }
    case 'villa': case 'mansion': {
      const fl = A === 'mansion' ? 3 : 2;
      const dw = A === 'mansion' ? 36 : 30;
      spec.doors = [{ x: clamp(Math.round(w / 2 - dw / 2), 6, w - dw - 6), w: dw, kind: 'door', open: true }];
      Object.assign(spec, { floors: fl, style: A === 'mansion' ? 'stone' : 'stucco', wallColor: A === 'mansion' ? '#dccfb6' : wall('luxury'), pitch: 'hip', roof: 'tile', roofColor: pick(TILEC, rnd()), slope: 0.45,
        balconies: true, shutters: pick(['#3a5a6a', '#2e4a5a', '#5a6a5a'], rnd()), windows: winXs(w, [[spec.doors[0].x, spec.doors[0].x + dw]], 40), porchLight: true });
      if (A === 'mansion' && w >= 260) spec.portico = { x: Math.round(w / 2 - 70), w: 140, cols: 4 };
      pitched = true;
      lights.push([w / 2, 10, 40, 90, [1, 0.82, 0.55], 1.1, 'window']); upperLights(fl, 0.1);
      break;
    }
    case 'farmhouse': {
      Object.assign(spec, { floors: 2, style: 'siding', wallColor: '#e4e0d4', pitch: 'gable', ridge: 'ns', slope: 0.6, roof: 'shingle', roofColor: '#5a5e6a', chimney: true, shutters: '#3a4a5a' });
      plainDoors({ dw: 18, open: true }); pitched = true; upperLights(2, 0);
      break;
    }
    case 'cabin': {
      Object.assign(spec, { style: 'siding', wallColor: '#7a5a40', pitch: 'gable', slope: 0.5, roof: 'shingle', roofColor: '#3e6a5a', chimney: true });
      plainDoors({ dw: 18, open: true });
      if (named) spec.plaques = [{ text: clean(named.replace(/^.*RANGER/, 'RANGER'), 16), x: 6, v: 46, bg: '#2e5a3e', fg: [240, 236, 214], face: 'serif' }];
      pitched = true; break;
    }
    case 'shack': {
      Object.assign(spec, { style: rnd() < 0.6 ? 'corrugated' : 'siding', wallColor: pick(['#8a7a6a', '#7a8a8a', '#9a8a70', '#6a7a7a', '#8a6a5a'], rnd()), height: 46 + (rnd() * 12 | 0), roof: 'metal',
        boarded: 0.5, grime: 0.8, graffiti: rough && rnd() < 0.5 ? 1 : 0 });
      plainDoors({ dw: 18, porch: false });
      break;
    }
    case 'walkup': case 'rough': {
      const fl = A === 'rough' ? 1 + Math.floor(rnd() * 3) : st === 'apartments' ? 3 + Math.floor(rnd() * 3) : st === 'southside' ? 2 + Math.floor(rnd() * 2) : 3 + Math.floor(rnd() * 2);
      const style = rnd() < 0.6 ? 'brick' : rnd() < 0.55 ? 'brickDark' : pick(['stucco', 'peach', 'concrete'], rnd());
      Object.assign(spec, { floors: fl, style, wallColor: wall(st === 'southside' ? 'southside' : st === 'arts' ? 'arts' : 'apartments'), parapet: 6 + (rnd() * 4 | 0),
        grime: rough ? 0.8 : low ? 0.45 : 0.18, graffiti: rough ? 1 + (rnd() < 0.5 ? 1 : 0) : low && rnd() < 0.3 ? 1 : 0, tagText: rough && rnd() < 0.5 ? pick(['SOUTH', 'RATS', 'VIBE', 'KING', 'ZONE', 'REBEL', 'OMEN', 'CREW'], rnd()) : null,
        boarded: rough ? 0.22 : 0, ivy: (st === 'oldtown' || st === 'apartments') && rnd() < 0.3 ? 0.4 : 0 });
      if (fl >= 2 && w >= 130 && rnd() < 0.55) spec.fireEscape = [clamp(Math.round(w * (0.5 + rnd() * 0.25)) - 25, 8, w - 60), 50];
      else if (fl >= 3 && rnd() < 0.25) spec.balconies = true;
      if (front && (A === 'rough' || st === 'commercial' || st === 'southside' || rnd() < 0.3)) {
        const k = A === 'rough' ? pick(['liquor', 'pawn', 'mart', 'mart', 'bar'], rnd()) : pick(['mart', 'cafe', 'mart', 'liquor', 'pawn'], rnd());
        shop(k, shopName(k === 'mart' ? 'mart' : k === 'cafe' ? 'cafe' : k === 'bar' ? 'bar' : k), { grille: rough && rnd() < 0.6, openSign: rough || rnd() < 0.3, awning: rough && rnd() < 0.6 ? null : undefined });
      } else if (front) plainDoors({ dw: 22 });
      else spec.blank = true;
      upperLights(fl);
      break;
    }
    case 'condo': case 'beachblock': {
      const fl = A === 'beachblock' ? 2 + Math.floor(rnd() * 2) : st === 'luxury' ? 3 + Math.floor(rnd() * 3) : 4 + Math.floor(rnd() * 3);
      Object.assign(spec, { floors: fl, style: rnd() < 0.7 ? 'stucco' : 'concrete', wallColor: wall(A === 'beachblock' ? 'beach' : st === 'luxury' ? 'luxury' : 'commercial'), balconies: true, parapet: 6 });
      if (front && A === 'beachblock') shop(pick(['cafe', 'mart', 'diner'], rnd()), shopName('surf'), {});
      else if (front) shop('lobby', named, { awning: null, people: 1 });
      else spec.blank = true;
      upperLights(fl, 0.2);
      break;
    }
    case 'office': case 'glass': case 'terminal': {
      const fl = A === 'terminal' ? 3 : A === 'glass' ? (st === 'towers' ? 7 + Math.floor(rnd() * 5) : 5 + Math.floor(rnd() * 3)) : (st === 'towers' ? 5 + Math.floor(rnd() * 5) : 3 + Math.floor(rnd() * 3));
      Object.assign(spec, { floors: fl, style: A === 'office' ? (rnd() < 0.55 ? 'concrete' : 'stone') : 'glass', wallColor: wall('towers'), parapet: 4 + (rnd() * 6 | 0) });
      if (front) shop('lobby', s.mid ? (A === 'terminal' ? named || 'TERMINAL' : named) : null, { awning: null, people: 2, sc: ['#232838', [236, 214, 150]] });
      else spec.blank = true;
      upperLights(fl, 0.35);
      break;
    }
    case 'hotel': {
      const fl = 5 + Math.floor(rnd() * 4);
      Object.assign(spec, { floors: fl, style: rnd() < 0.5 ? 'stone' : 'stucco', wallColor: wall('luxury'), balconies: rnd() < 0.5, parapet: 8 });
      shop('lobby', s.mid ? named || 'HOTEL' : null, { awning: null, people: 3, sc: ['#232838', [236, 214, 150]] });
      spec.signText = /HOTEL|INN|MOTEL/.test(named || '') ? (named.match(/HOTEL|INN|MOTEL/) || ['HOTEL'])[0] : 'HOTEL';
      if (/CASINO/i.test(named || b.name || '') || poisOf(c.M, b).some((p) => p.casino || p.kind === 'casino')) spec.signText = 'CASINO';   // (Lucky Mesa's old casinos: their blade says so)
      if (s.mid && (st === 'nightlife' || st === 'redlight' || st === 'beach' || rnd() < 0.3)) blade(spec.signText, st === 'nightlife' || st === 'redlight' ? pick(NEONC, rnd()) : [255, 210, 120], 90);
      upperLights(fl, 0.1);
      break;
    }
    case 'mixed': case 'oldrow': case 'townhouse': case 'nightrow': case 'civicblock': case 'pavilion': case 'handshop': {
      const town = A === 'oldrow' || A === 'townhouse';
      const fl = A === 'pavilion' ? 1 : A === 'civicblock' ? 2 + Math.floor(rnd() * 2) : A === 'nightrow' ? 2 + Math.floor(rnd() * 2) : town ? 2 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 3);
      const style = A === 'nightrow' ? pick(['brickDark', 'stucco', 'stucco', 'brick'], rnd()) : A === 'civicblock' ? pick(['stone', 'concrete'], rnd()) : town ? pick(['peach', 'stucco', 'stucco', 'brick'], rnd()) : pick(['stucco', 'brick', 'concrete', 'stucco', 'brickDark'], rnd());
      Object.assign(spec, { floors: fl, style, wallColor: wall(A === 'nightrow' ? (st === 'redlight' ? 'redlight' : 'nightlife') : A === 'civicblock' ? 'civic' : st === 'arts' ? 'arts' : town ? 'oldtown' : 'commercial'), parapet: 6 + (rnd() * 6 | 0) });
      if (st === 'arts' && !front && rnd() < 0.3) spec.graffiti = 1;   // (street art on the side walls)
      if (town) { if (rnd() < 0.6) spec.shutters = pick(SHUT, rnd()); if (fl >= 2 && rnd() < 0.4) spec.balconies = true; if (rnd() < 0.3) spec.ivy = 0.35; if (A === 'townhouse' && s.th <= 10 && s.tw <= 14) { Object.assign(spec, { pitch: rnd() < 0.6 ? 'hip' : 'gable', roof: 'tile', roofColor: pick(TILEC, rnd()), slope: 0.42 }); pitched = true; } }
      if (low) { spec.grime = 0.35; if (rnd() < 0.3) spec.graffiti = 1; }
      if (front && A !== 'civicblock') {
        if (A === 'nightrow') {
          const k = pick(['bar', 'bar', 'arcade', 'mart'], rnd()); shop(k, shopName(k === 'arcade' ? 'bar' : k === 'mart' ? 'liquor' : 'bar'), { awning: rnd() < 0.4 ? ['#2a1e3a', '#2a1e3a'] : null, people: 3 });
          if (rnd() < 0.7) neon(pick(NIGHT_NEON[k], rnd()), pick(NEONC, rnd()), (fl - 1) * 56 + 30);
          // (the blade says what's on the street floor - the owner, 11-14: a HOTEL blade over a paint shop - a bar's, the
          // arcade's, the liquor store's own words; one draw as before)
          if (fl >= 2 && rnd() < 0.65) blade(pick(NIGHT_BLADE[k], rnd()), pick(NEONC, rnd()), 74);
        }
        else { const k = A === 'handshop' ? shopKindOf(b.name) : town ? pick(['cafe', 'cafe', 'mart', 'diner', 'lobby'], rnd()) : pick(['mart', 'cafe', 'lobby', 'diner', 'mart', 'pawn'], rnd()); shop(k, A === 'handshop' ? (named || shopName('shop')) : shopName(k === 'lobby' ? 'shop' : k === 'diner' ? 'rest' : k)); }
      } else if (front) plainDoors({ dw: A === 'civicblock' ? 30 : 22 });
      else spec.blank = true;
      upperLights(fl);
      break;
    }
    case 'mart': case 'liquor': case 'gas': case 'outfitter': case 'bait': case 'charter': {
      const fl = A === 'mart' && st !== 'commercial' && rnd() < 0.4 ? 2 : 1;
      Object.assign(spec, { floors: fl, style: A === 'bait' || A === 'charter' ? 'siding' : pick(['stucco', 'concrete', 'brick'], rnd()), wallColor: A === 'bait' || A === 'charter' ? pick(['#9aaab4', '#e8e4dc', '#8ab0c0'], rnd()) : wall(st === 'southside' ? 'southside' : 'commercial'), parapet: 8 });
      if (A === 'bait') { spec.pitch = 'gable'; spec.slope = 0.45; spec.roof = 'shingle'; spec.roofColor = '#5a6a7a'; pitched = true; }
      const k = A === 'liquor' ? 'liquor' : 'mart';
      shop(k, named || (A === 'liquor' ? 'LIQUOR' : A === 'gas' ? 'FUEL & FOOD' : shopName('mart')), { grille: rough, openSign: true, awning: A === 'gas' ? null : undefined, sc: A === 'gas' ? ['#d8343a', [250, 246, 236]] : undefined });
      if (A === 'gas' && !spec.shop.sign) spec.shop.band = ['#d8343a', '#f0ece4'];
      upperLights(fl);
      break;
    }
    case 'cafe': case 'restaurant': case 'diner': case 'snackbar': case 'beachbar': {
      if (A === 'diner' || A === 'snackbar') { Object.assign(spec, { style: 'diner', trim: [255, 70, 90], neon: { icon: 'cup', col: [255, 240, 220], x: clamp(Math.round(w / 2) - 14, 4, w - 32), y: -6 } }); shop('diner', named || 'DINER', { awning: null, people: 4 }); lights.push([w / 2, 10, 60, 130, [1, 0.35, 0.45], 1.2, 'neon']); break; }
      if (A === 'beachbar') { Object.assign(spec, { style: 'siding', wallColor: pick(['#8a6a4a', '#5a8a8a', '#7a5a3a'], rnd()), pitch: 'hip', roof: 'shingle', roofColor: '#6a5040', slope: 0.45 }); pitched = true; shop('diner', named || 'BEACH BAR', { awning: null, people: 4 }); break; }
      const fl = rnd() < 0.5 ? 2 : 1;
      Object.assign(spec, { floors: fl, style: pick(['stucco', 'brick', 'peach', 'stucco'], rnd()), wallColor: wall(st === 'oldtown' ? 'oldtown' : 'commercial'), parapet: 8, shutters: fl > 1 && rnd() < 0.4 ? pick(SHUT, rnd()) : null });
      const aw = b.kind === 'redawning' ? ['#a8343a', '#a8343a'] : b.kind === 'greenbistro' ? ['#2f6a4e', '#f0ece4'] : undefined;
      shop(A === 'restaurant' ? (rnd() < 0.5 ? 'diner' : 'cafe') : 'cafe', named || shopName(A === 'restaurant' ? 'rest' : 'cafe'), { awning: aw, people: 3 });
      upperLights(fl);
      break;
    }
    case 'strip': case 'gym': {
      const k = A === 'gym' ? 'lobby' : s.ukind ? (UNIT[s.ukind] || UNIT.delivery)[0] : shopKindOf(s.sign || b.name);
      Object.assign(spec, { floors: 1, style: pick(['stucco', 'brick', 'concrete', 'stucco'], rnd()), wallColor: wall(st === 'oldtown' ? 'oldtown' : 'commercial'), parapet: 10 });
      shop(k, s.sign || (A === 'gym' ? 'FITNESS' : named) || shopName(s.ukind ? (UNIT[s.ukind] || UNIT.delivery)[1] : 'shop'), { people: 2 });
      break;
    }
    case 'boutique': case 'showroom': {
      const fl = A === 'showroom' ? 1 + (rnd() < 0.4 ? 1 : 0) : 2 + (rnd() < 0.4 ? 1 : 0);
      Object.assign(spec, { floors: fl, style: A === 'showroom' ? 'glass' : rnd() < 0.5 ? 'stone' : 'stucco', wallColor: wall('luxury'), parapet: 8, balconies: A === 'boutique' && fl > 1 && rnd() < 0.4 });
      shop('lobby', named || 'BOUTIQUE', { awning: A === 'boutique' && rnd() < 0.5 ? ['#1e2a3a', '#e8e0cc'] : null, sc: ['#1c1c24', [236, 206, 120]], people: 2 });
      upperLights(fl, 0.2);
      break;
    }
    case 'club': case 'arcade': case 'tattoo': {
      Object.assign(spec, { floors: 2, style: rnd() < 0.5 ? 'brickDark' : 'stucco', wallColor: wall(st === 'redlight' ? 'redlight' : 'nightlife'), parapet: 8, grime: 0.3 });
      const col = pick(NEONC, rnd());
      shop(A === 'arcade' ? 'arcade' : 'bar', null, { awning: rnd() < 0.5 ? ['#2a1e3a', '#2a1e3a'] : null, people: A === 'club' ? 4 : 2 });
      neon(named || (A === 'arcade' ? 'ARCADE' : A === 'tattoo' ? 'TATTOO' : 'CLUB'), col, 72);
      if (A === 'club' && rnd() < 0.6) blade(pick(['CLUB', 'DANCE', 'LIVE', 'OPEN'], rnd()), pick(NEONC, rnd()), 70);
      break;
    }
    case 'theatre': {
      Object.assign(spec, { floors: 3, style: 'stone', wallColor: '#b89a7a', parapet: 10 });
      shop('lobby', null, { awning: null, people: 3 });
      if (!(b.art && b.art.portal === 4)) neon(named || 'THEATER', [255, 210, 120], 96);   // (a marquee over the doors carries the name: casinoPortal 4)
      (spec.plaques ||= []).push({ text: 'TONIGHT', cx: w / 2, v: 128, bg: '#2a1e1a', fg: [255, 236, 190], lit: true, face: 'marquee', bulbs: true });
      // (a sign names what is behind it - 11-25: every theatre wore CINEMA and one has screens. CINEMA over the building
      // shared/cinema.js made the cinema; a cabaret says so, a playhouse SHOWS, a supper club's building LIVE)
      blade(theatreBlade(c.M, b, named, poisOf(c.M, b).some((p) => p.kind === 'club')), [255, 200, 90], 70);
      break;
    }
    case 'bank': case 'court': case 'cityhall': {
      const fl = A === 'bank' ? 2 + (rnd() < 0.5 ? 1 : 0) : 2;
      Object.assign(spec, { floors: fl, style: 'stone', wallColor: pick(['#d4c8b0', '#c8bca4', '#dcd2bc'], rnd()), parapet: 8 });
      const pw = clamp(Math.round(w * 0.46), 90, 160);
      const museum = /MUSEUM/i.test(b.name || '');
      // (a bank's own name cut in its portico when it fits there - Serif Caps, else Civic Sans - else BANK, the name on a
      // plaque beside the columns)
      const own = A === 'bank' && named && !museum ? clean(named, 26) : null, fitsP = own && w >= 140 && Math.min(lineMask(own, 'serif').w, lineMask(own, 'civic').w) * 2 <= pw - 8;
      if (w >= 140) spec.portico = { x: Math.round(w / 2 - pw / 2), w: pw, cols: 4, text: A === 'court' ? 'COURTHOUSE' : A === 'cityhall' ? 'CITY HALL' : museum ? 'MUSEUM' : fitsP ? own : 'BANK' };
      spec.doors = [{ x: s.walk && s.doorX !== undefined ? clamp(Math.round(s.doorX + ((s.doorW || 56) - 28) / 2), 6, w - 34) : Math.round(w / 2 - 14), w: 28, kind: 'door', h: 50, open: A === 'bank' }];   // (a walk-in's: at its doorway)
      spec.windows = winXs(w, [[w / 2 - pw / 2, w / 2 + pw / 2]], 30);
      const side = w >= 140 ? Math.round((w - pw) / 2) - 10 : w - 12;
      if (A === 'bank' && named && w >= 120 && !fitsP && side >= 64) spec.plaques = [{ text: clean(museum ? 'MUSEUM OF ART' : named, 26), x: 6, v: 70, maxW: side, bg: museum ? '#5a1e24' : '#2a3a2a', fg: [236, 214, 150], lit: true, trade: museum ? 'civic' : 'bank' }];
      if (museum) spec.doors[0].open = true;
      lights.push([w / 2, 12, 40, 110, [1, 0.85, 0.6], 1, 'window']);
      upperLights(fl, 0);
      break;
    }
    case 'hospital': case 'police': case 'fire': case 'school': {
      const fl = A === 'hospital' ? 3 + (rnd() < 0.5 ? 1 : 0) : A === 'school' ? 2 + (rnd() < 0.5 ? 1 : 0) : 2;
      Object.assign(spec, { floors: fl, style: A === 'hospital' ? 'concrete' : A === 'police' ? pick(['concrete', 'brick'], rnd()) : 'brick', wallColor: A === 'hospital' ? '#e4e2da' : '#c8c4bc', parapet: 6 });
      if (A === 'fire') {
        const n = clamp(Math.floor((w - 60) / 70), 1, 3), dws = [];
        for (let i = 0; i < n; i++) dws.push({ x: 14 + i * 70, w: 58, kind: 'garage', open: i === 0, h: 54 });
        spec.doors = [...dws, { x: w - 30, w: 18, kind: 'door' }];
        spec.windows = [];
        spec.plaques = [{ text: clean(named || 'FIRE STATION', 26), x: 10, v: 64, lit: true, trade: 'fire' }];
      } else {
        // (a walk-in's glass doors where its doorway really is - shared/map.js buildInteriors; else in the middle)
        const wk = s.walk && s.doorX !== undefined, dx0 = wk ? clamp(s.doorX - 3, 6, w - 60) : Math.round(w / 2 - 25), dw0 = wk ? (s.doorW || 56) + 6 : 50;
        const blind = !!b.walkIn && !wk;   // (a walk-in drawn in sections: only the one with the doorway has doors)
        spec.doors = blind ? [] : [{ x: dx0, w: dw0, kind: 'door', open: true, h: 48 }];
        spec.windows = winXs(w, blind ? [] : [[dx0, dx0 + dw0]], 30);
        // (a clinic or a hospital says its own name - Northgate Clinic, the owner's 11-03 example - in Civic Sans on a lit
        // white panel: green for a clinic, red for a hospital; the police and schools theirs)
        const med = A === 'hospital' && named && /CLINIC|INFIRMARY|MEDICAL|HEALTH|HOSPITAL/.test(named) ? named : null;
        const txt = A === 'hospital' ? med || 'HOSPITAL' : A === 'police' ? 'POLICE' : clean(named || 'SCHOOL', 26);
        spec.plaques = blind ? [] : [{ text: txt, cx: w / 2, v: 66, lit: true, trade: A === 'hospital' ? tradeOf({ name: txt, kind: 'hospital' }) : A }];   // (one name plaque: on the section with the doors, not on each)
        // (EMERGENCY over the doors, clear of the ambulance bay's canopy - its roof reaches 54 px up the wall; the name
        // above it, unstackSigns lifting it clear: the owner, 11-14, Westside Clinic's name half behind it)
        // (a hospital's front, not an apartment block's - the owner, 11-22; the concept SC2-D: ward windows in bands up
        // the front and, where there is room beside the doors, a glazed stair tower with the emblem on it)
        if (A === 'hospital') { spec.win = 'ward'; spec.panels = true; }
        const stair = A === 'hospital' && !blind && fl > 1 && w >= 170 && dx0 > 46;
        if (stair) spec.stair = { x: 8, w: 26 };
        if (A === 'hospital' && !blind) { spec.plaques.push({ text: 'EMERGENCY', cx: dx0 + dw0 / 2, v: 58, bg: '#c8343a', fg: [250, 246, 240], lit: true, face: 'civic' }); spec.cross = { x: stair ? 10 : 14, v: 80, top: stair, s: 22, k: /CLINIC|INFIRMARY/i.test(b.name || named || '') ? 'clinic' : 'hospital' }; lights.push([w / 2, 14, 40, HOSP_SIGN_LIGHT[0], [1, 0.5, 0.5], HOSP_SIGN_LIGHT[1], 'sign']); }   // (the sign: a clinic's white cross on green, a hospital's red H)
        if (A === 'police') lights.push([w / 2, 14, 60, 120, [0.4, 0.6, 1], 1, 'sign']);
      }
      lights.push([w / 2, 12, 34, 110, [1, 0.9, 0.75], A === 'hospital' ? 0.55 : 1, 'window']); upperLights(fl, A === 'hospital' ? 0.18 : 0.4);   // (a hospital's pale panels under the same lights washed white)
      break;
    }
    case 'church': {
      Object.assign(spec, { floors: 2, style: 'stone', wallColor: '#a8a49a', pitch: 'gable', ridge: 'ns', slope: 0.7, roof: 'tile', blank: true });
      const cx = Math.round(w / 2);
      spec.arches = [{ x: cx - 20, w: 40, h: 62, kind: 'door' }];
      if (w >= 150) spec.arches.push({ x: Math.round(w * 0.14), w: 18, h: 52, v: 36, kind: 'lancet' }, { x: Math.round(w * 0.86) - 18, w: 18, h: 52, v: 36, kind: 'lancet' });
      spec.rose = { x: cx, v: 92, r: 14 }; pitched = true;
      lights.push([cx, 12, 40, 100, [1, 0.8, 0.5], 0.9, 'window']);
      break;
    }
    case 'warehouse': case 'factory': case 'shed': case 'hangar': case 'pits': case 'garage': case 'yardoffice': case 'den': case 'block': case 'hut': case 'siteoffice': case 'poolhouse': case 'grandstand': {
      const H = { warehouse: 84 + (rnd() * 30 | 0), factory: 104 + (rnd() * 34 | 0), shed: 52 + (rnd() * 12 | 0), hangar: 128 + (rnd() * 24 | 0), pits: 58, garage: 66, yardoffice: 50, den: 60, block: 48, hut: 44, siteoffice: 52, poolhouse: 54, grandstand: 92 }[A];
      const style = A === 'factory' ? pick(['concrete', 'brick'], rnd()) : A === 'garage' || A === 'block' || A === 'den' || A === 'poolhouse' || A === 'grandstand' ? (A === 'poolhouse' ? 'stucco' : 'concrete') : A === 'siteoffice' ? 'siding' : 'corrugated';
      Object.assign(spec, { height: H, style, wallColor: A === 'poolhouse' ? '#e8e4dc' : A === 'siteoffice' ? '#d8ccb0' : wall('industrial'), roof: style === 'corrugated' || A === 'factory' || A === 'grandstand' ? 'metal' : 'flat', grime: A === 'poolhouse' ? 0 : rough || A === 'den' ? 0.75 : 0.4 });
      const doors = [];
      if (A === 'hangar') doors.push({ x: Math.round(w * 0.18), w: Math.round(w * 0.64), kind: 'roller', open: rnd() < 0.5, h: Math.min(H - 20, 96) });
      else if (A === 'pits') for (let x = 10; x + 52 <= w - 10; x += 62) doors.push({ x, w: 52, kind: 'roller', open: rnd() < 0.5 });
      else if (A === 'garage') { for (let x = 10, i = 0; x + 56 <= w - 30 && i < 3; x += 66, i++) doors.push({ x, w: 56, kind: 'garage', open: rnd() < 0.6 }); doors.push({ x: w - 26, w: 18, kind: 'door' }); }
      else if (A === 'warehouse' || A === 'factory' || A === 'shed') { const n = clamp(Math.floor(w / 110), 1, 3); for (let i = 0; i < n; i++) doors.push({ x: Math.round((i + 0.5) * w / n - 26), w: 52, kind: 'roller', open: rnd() < 0.3, h: Math.min(H - 16, 56) }); if (w > 90) doors.push({ x: Math.max(4, Math.round(w / n / 2) - 52), w: 18, kind: 'door' }); }
      else doors.push({ x: doorX, w: 18, kind: 'door', open: A === 'poolhouse' });
      if (A === 'block') doors.push({ x: clamp(doorX + 40, 6, w - 24), w: 18, kind: 'door' });
      spec.doors = doors.filter((q) => q.x >= 2 && q.x + q.w <= w - 2);
      spec.windows = A === 'warehouse' || A === 'hangar' || A === 'pits' || A === 'grandstand' ? [] : winXs(w, spec.doors.map((q) => [q.x, q.x + q.w]), 40);
      const label = A === 'block' ? 'RESTROOMS' : A === 'pits' ? 'PITS' : A === 'garage' ? (named || 'AUTO REPAIR') : A === 'poolhouse' ? (named || 'POOL') : A === 'grandstand' ? named : A === 'den' ? null : named;
      if (label) { const t = clean(label, 26); spec.plaques = [{ text: t, cx: w / 2, v: Math.max(30, Math.min(H - 30, A === 'garage' ? 54 : 58)), bg: A === 'garage' ? '#2a4a7a' : A === 'grandstand' ? '#2a3e8a' : '#3a3e46', fg: [240, 236, 220], lit: A === 'garage' || A === 'grandstand', trade: A === 'garage' ? 'auto' : null }]; }
      if (A === 'den') { spec.graffiti = 2; spec.tagText = 'NO TRESPASSING'; }
      if (A === 'grandstand') s.stands = true;
      if (doors.length) lights.push([w / 2, 10, 50, 90, [1, 0.85, 0.65], 0.7, 'window']);
      break;
    }
    case 'construction': s.frame = true; break;
    case 'lighthouse': s.vox = true; break;
    default: { Object.assign(spec, { floors: 2, style: 'stucco', wallColor: wall('commercial') }); if (front) plainDoors(); else spec.blank = true; }
  }
  // (a building the map sets the storeys of - an opened-up block's: shared/world3-openblocks.js, each its own height)
  if (b.fl && spec.floors && !b.art && !pitched) { spec.floors = clamp(spec.floors, b.fl[0], b.fl[1]); const H = buildingH(spec); for (let j = lights.length - 1; j >= 0; j--) if (lights[j][2] > H) lights.splice(j, 1); }
  // a bank branch moved into a shop unit: stone front, a marble lobby behind the glass, a green and gold sign
  if (spec.shop && spec.shop.sign && /\bBANK\b/.test(spec.shop.sign.text)) {
    Object.assign(spec, { style: 'stone', wallColor: pick(['#d4c8b0', '#c8bca4', '#dcd2bc'], rnd()), grime: 0, graffiti: 0, tagText: null, boarded: 0 });
    Object.assign(spec.shop, { kind: 'lobby', awning: null, band: null, grille: false, openSign: null, people: 2, trade: 'bank' });
  }
  // ---- the small towns (World v3, docs/WORLD-V3.md 8.13.1, districts 57-59 and Northshore's beach towns, 54): wood
  // siding of one or two storeys instead of the city's brick and stucco - the logging town's dark timber, the farm
  // town's white and cream clapboard, the beach town's pastel boards; a house or a small shop under a shingled pitched
  // roof, a wider shopfront flat-roofed behind its false front, nothing tall
  const TL = TOWN_LOOK[TOWN_OF[D.id]];
  if (TL && TOWN_ARCH.has(A) && !s.frame && !s.vox && !b.art) {
    Object.assign(spec, { style: 'siding', wallColor: pick(TL.walls, rnd()), floors: Math.min(Math.max(1, spec.floors || 1), rnd() < TL.two ? 2 : 1), balconies: false, ivy: 0, graffiti: 0, grime: 0.12, fireEscape: false, boarded: 0 });
    if (!pitched && s.tw <= 16 && s.th <= 16 && (!spec.shop || rnd() < 0.4)) { Object.assign(spec, { pitch: rnd() < TL.hip ? 'hip' : 'gable', roof: 'shingle', roofColor: pick(TL.roofs, rnd()), slope: 0.42 }); pitched = true; }
    else if (!pitched) spec.parapet = 10;   // (the false front)
  } else if (TL && (A === 'hotel' || A === 'hospital' || A === 'police' || A === 'civicblock' || A === 'office')) spec.floors = Math.min(spec.floors || 2, 2);   // (the motel, the clinic, the sheriff: two storeys at most)
  if (b.look && !b.art && !s.frame && !s.vox) pitched = townLook(spec, b, s, TL || TOWN_LOOK.log, rnd, w, pitched);   // (H40: the towns' own buildings)
  if (s.bay) {
    delete spec.shop; delete spec.portico; delete spec.arches; delete spec.blades; delete spec.signText;   // (a paint shop's bay: no HOTEL blade over it from the building's archetype - the owner, 11-14)
    for (let j = lights.length - 1; j >= 0; j--) if (lights[j][6] === 'neon') lights.splice(j, 1);
    Object.assign(spec, { blank: false, windows: [], doors: [{ x: 6, w: w - 12, kind: 'roller', open: true, h: 62 }], plaques: [{ text: 'PAINT', cx: w / 2, v: 66, bg: '#2a3a6a', fg: [250, 236, 200], lit: true, face: 'block' }] });
    lights.push([w / 2, 6, 40, 110, [1, 0.88, 0.7], 1.1, 'window']);
  }
  // ---- the back alleys (shared/alleys.js; concepts AL1-A..H): a plain back wall fronting an alley gets a back door
  // with a bare bulb over it, grime and tags by the district's grit, a drainpipe, a vent, AC and meter boxes, a fire escape
  if (s.south && !front && spec.blank && !b.art && !pitched && !s.frame && !s.vox) {
    const ax0 = s.tx * TILE, bk = alleyBackOf(c.M, b.id, ax0, ax0 + w);
    if (bk) alleyWall(spec, bk, ax0, w, lights);
  }
  // ---- the night's neon (neonsigns.js; R1-C/E, D8, B7): big signs on the nightlife strips' fronts and on clubs, bars
  // and arcades anywhere, a tube along the cornice, their colour on the pavement
  if (spec.shop && spec.shop.sign && !b.art) styleSign(spec, c, b, A, s, named, lights, false);
  if (front && spec.shop && !b.art && !pitched && !s.frame && !s.vox) nightFront(spec, { w, st, A, kind: spec.shop.kind, name: named, lights, rnd: rndOf(b.id * 31 + s.k, 977) });
  // a building whose look the map sets (the hero corner, map.js buildHeroCorner): its spec, shopfront and roof kit
  const ART = b.art || null;
  if (ART) {
    const had = !!spec.shop;
    if (ART.spec) Object.assign(spec, ART.spec);
    if (ART.noShop) {
      delete spec.shop;
      // (a hand plan's front with no shopfront that is a walk-in - the Northgate Clinic, WC072: glass doors at its
      // doorway, not the plain door a front with no doors gets a fifth of the way along)
      if (s.walk && s.doorX !== undefined && !s.turned) {
        const dx0 = clamp(s.doorX - 3, 6, w - 60), dw0 = (s.doorW || 56) + 6;
        spec.doors = [{ x: dx0, w: dw0, kind: 'door', open: true, h: 48 }];
        spec.windows = winXs(w, [[dx0, dx0 + dw0]], 30);
      }
    } else if (ART.shop) {
      spec.shop = { ...(spec.shop || {}), ...ART.shop };
      if (s.walk && s.doorX !== undefined) { spec.shop.door = doorX; if (s.doorW) spec.shop.doorW = s.doorW; }
      if (ART.shop.sign === null) delete spec.shop.sign;
      if (!had) shopSpill(lights, w, spec.shop.door === 'left' ? 21 : w - 21);
      if (spec.shop.sign && spec.shop.sign.text) styleSign(spec, c, b, A, s, named, lights, true);
    }
    if (ART.lights) lights.push(...ART.lights);
    // (a hand-planned front's own neon - the Neon Strip's: its name, a picture sign, a blade sign, the cornice tube)
    if (spec.shop && spec.shop.sign && spec.shop.sign.text && !spec.shop.sign.face) styleSign(spec, c, b, A, s, named, lights, false);
    if (ART.neon && s.south && !s.turned) handNeon(spec, { door: spec.shop && spec.shop.door, ...ART.neon }, { w, lights, rnd: rndOf(b.id * 31 + s.k, 979) });
  }
  // (a hospital whatever its district's hand plan says - the three big ones are hand-planned, and came out with an
  // apartment row's tall sashes, awnings, washing lines and posters: ward windows; in a district's own stone or brick
  // - the Old Town Infirmary - its sashes kept but plain, no stair tower of glass)
  if (A === 'hospital' && !s.frame && !s.vox) {
    if (spec.style === 'stone' || spec.style === 'brick' || spec.style === 'brickDark' || spec.style === 'adobe') spec.sober = true;
    else { spec.win = 'ward'; spec.panels = true; }
    delete spec.shutters; delete spec.balconies; delete spec.fireEscape; delete spec.ivy;
    spec.med = 1;   // (the lint's hospitalFront reads it)
  }
  // (a police station the same: 11-29, the headquarters - hand-planned stone, five storeys - came out with window boxes,
  // AC units, blinds half down and washing: an apartment block with POLICE over its door)
  if (A === 'police' && !s.frame && !s.vox) { spec.sober = true; delete spec.shutters; delete spec.balconies; delete spec.fireEscape; delete spec.ivy; }
  // (a walk-in turned round, its doorway on the north - sectionsOf: its south wall a plain back, no shopfront and no
  // door on it that looks like the way in, whatever its trade or its hand plan draws there)
  // (a flat over the shop: its own door in a pier at the end of the front - shared/world3-flatdoors.js says where along
  // the building; here along this section's front, and the window's OPEN sign kept off it)
  if (spec.shop && spec.shop.flat) {
    const fx = b.tx * TILE + spec.shop.flat.x - s.tx * TILE;
    if (s.south && fx >= 4 && fx + FLATDOOR.w <= w - 4) {
      spec.shop.flat = { x: fx, w: FLATDOOR.w, h: FLATDOOR.h, pier: FLATDOOR.pier };
      spec.shop.avoid = [...(spec.shop.avoid || []), flatPier(spec.shop, w)];
    } else delete spec.shop.flat;
  }
  // (what stands tall on the pavement before this front - a phone box, a lamp, a pole, a forecourt's canopy: the
  // window's OPEN not behind it, and the shop's board over the clear stretch of the front - beside the flat's door too -
  // where its words read on the shorter board as they stand; the lint's signCovered)
  if (spec.shop && s.south) {
    const sh = spec.shop, sg = sh.sign, tall = frontTall(c.M, s.tx, s.ty + s.th, s.tw);
    const low = tall.filter((q) => q[2] > FRONT_TALL.open).map((q) => [q[0], q[1]]);
    if (low.length) sh.avoid = [...(sh.avoid || []), ...low];
    const held = tall.filter((q) => q[2] > FRONT_TALL.board).map((q) => [q[0] - 2, q[1] + 2]);
    if (sh.flat) held.push(flatPier(sh, w));
    if (held.length && sg && sg.text && sg.x === undefined && sg.w === undefined) {
      const g = clearStretch(held, 4, w - 4);
      if (g && g[1] - g[0] < w - 8 && g[1] - g[0] >= FRONT_TALL.least && shopSignFits(sg, w - 8, g[1] - g[0] - 4)) sh.sign = { ...sg, x: g[0] + 2, w: g[1] - g[0] - 4 };
    }
  }
  if (s.turned) { delete spec.shop; delete spec.portico; Object.assign(spec, { blank: true, doors: [], plaques: [] }); }
  // (one name on a front: a hand plan's shop sign says the building's name, so the trade's own name plaque - a clinic's,
  // a police station's, painted over the door - goes; the owner, 11-12: "OLD TOWN INFIRMARY" twice, one under the other)
  oneName(spec);
  if (spec.plaques) for (const pq of spec.plaques) stylePlaque(pq, A, (b.id * 7 + s.k) | 0);
  unstackSigns(spec);   // (no board over another on the front: buildings.js)
  const capped = streetCap(c, b, s, spec, pitched, lights);
  // (a picture sign hung out over some shops - the owner, 11-26, of report-92: "not every shop in the world needs the
  // sign, but it looks good when some do": one front in PIC_SIGNS.one of those it suits - a trade with a picture, two
  // floors or more for the wall to hang it on, wide enough, no blade sign or big neon name already there - at the end
  // of the front away from the door, clear of a fire escape, a little over the name board; chosen last, once the building's height is settled)
  if (spec.shop && s.south && !s.frame && !s.vox && !pitched && !s.turned) {
    const sh = spec.shop, sg = sh.sign, pk = sg && sg.text ? PIC_OF[sg.trade] || PIC_OF[sh.kind] : null, P = PIC_SIGNS, side = PICSIGN.s * 2;
    if (pk && PICS[pk] && (spec.floors || 1) >= 2 && w >= P.minW && !(spec.blades && spec.blades.length) && !spec.neonSigns && !spec.neon && hh(b.id, s.k, 733) < 1 / P.one) {
      const v = 48 + signLift(spec) + 22 + P.gap, doorLeft = typeof sh.door === 'number' ? sh.door < w / 2 : sh.door === 'left';
      const fe = spec.fireEscape ? [spec.fireEscape[0] - 6, spec.fireEscape[0] + 56] : null, clear = (x) => !fe || x + side + 4 <= fe[0] || x - 4 >= fe[1];
      const x = [doorLeft ? w - side - P.edge : P.edge, doorLeft ? P.edge : w - side - P.edge].find(clear);
      if (x !== undefined && v + side + PICSIGN.hang * 2 + 6 <= buildingH(spec) - 8) spec.picSign = { pic: pk, x, v };
    }
  }
  let up = null;
  if (!pitched && !s.frame && !s.vox) {
    roofOf(A, D, rnd, spec);
    // (a big roof is a roof garden now and then - the owner, 11-14: roofs that stay big get variety; by the building, not
    // the random stream, so nothing else on it moves)
    if (!spec.garden && !(ART && ART.kit) && !b.lookW && !rough && w * d > 150000 && GARDENS.has(A) && hh(b.id, s.k, 9781) < 0.22) spec.garden = true;
    gardenRoof(spec, w, d, !!(ART && ART.kit) || !!b.lookW);
    up = ART ? (ART.up ? upperArt(ART.up, A, D, rnd, spec, w, d) : null) : b.look || b.fl ? null : upperOf(A, D, rnd, spec, w, d);
    if (up && (capped || upBlocks(c, b, s, roofDeckZ(spec) + buildingH(up.spec)))) up = null;   // (lowered over the street, or its setback storeys would cover it: none on top - streetCap)
    const K = ART && ART.kit ? { kit: ART.kit.map(([k, x, y]) => [k, x, y < 0 ? d + y : y]).filter(([k, x, y]) => KITS[kitBase(k)] && x < w && y < d), pads: [] } : b.lookW ? { kit: [], pads: [] } : kitFor(A, w, d, rnd, tier, spec, up ? [up.x, up.y, up.spec.w, up.spec.d] : null, b.kind === 'roof' && !b.art && !b.hero && !(b.signs && b.signs.length), s.rr === undefined ? null : ROOF_CYCLE[s.rr]);   // (H40: no city rooftop kit on the mill's shed or the elevator's head house)
    kit = K.kit; if (K.pads.length) spec.pads = K.pads;
    // (a walk-in that opens on its north side, the side this camera doesn't see - the Strip's resorts south of the
    // boulevard, Old Downtown's casinos on the south of the covered street: a lit sign with its name at the roof's north
    // edge over its doorway, so the way in reads from the street it faces - the owner, 11-23: "Keep, make doors read")
    if (b.walkIn && !b.walkIn.south && s.row === 0) for (const u of b.walkIn.units || []) {
      if (!u.door || u.door.tx < s.tx || u.door.tx >= s.tx + s.tw) continue;
      const q = c.M.pois && c.M.pois[u.poi], x = Math.max(62, Math.min(w - 62, (u.door.tx - s.tx + (u.door.w || 2) / 2) * TILE));
      kit = kit.filter(([k, kx, ky]) => !(Math.abs(kx - x) < 90 && ky < 40));
      kit.push([`neon|${doorName(q ? q.label : u.kind)}|${(b.id + u.poi) % 7}`, Math.round(x), 8]);
    }
    if (up) { const KU = kitFor(A, up.spec.w, up.spec.d, rnd, tier, up.spec); up.kit = KU.kit; if (KU.pads.length) up.spec.pads = KU.pads; }
    // the lit kit lights its roof: festoons, neon signs, skylights
    const zD = roofDeckZ(spec), kl = (list, ox, oy, z) => { for (const [k, rx, ry] of list) { const b = kitBase(k), X = ox + rx, Y = oy + ry - d;
      if (b === 'string') lights.push([X, Y, z + 26, 110, [1, 0.76, 0.42], 1.1, 'lamp']);
      else if (b === 'neon') lights.push([X, Y + 6, z + 40, 160, NEONC[+k.split('|')[2] % NEONC.length].map((q) => q / 255), 1.4, 'neon']);
      else if (b === 'npic') lights.push([X, Y + 6, z + 60, 220, picGlow(k.split('|')[1]).map((q) => q / 255), 1.4, 'neon']);
      else if (b === 'skyL') lights.push([X, Y, z + 8, 56, [1, 0.84, 0.6], 0.45, 'window']);
      else if (b === 'rpool') lights.push([X, Y, z + 6, 90, [0.35, 0.85, 1], 1.2, 'window']);
      else if (b === 'perg') lights.push([X, Y, z + 26, 96, [1, 0.76, 0.42], 1, 'lamp']);
      else if (b === 'lant') lights.push([X, Y, z + 13, 44, [1, 0.78, 0.48], 0.7, 'lamp']); } };
    kl(kit, 0, 0, zD);
    if (up) kl(up.kit, up.x, up.y, zD + roofDeckZ(up.spec));
  }
  if (b.low) { spec.floors = 1; delete spec.height; if (spec.pitch) spec.slope = Math.min(spec.slope || 0.5, 0.26); for (let j = lights.length - 1; j >= 0; j--) if (lights[j][2] > 60) lights.splice(j, 1); }   // (just south of a platform: one storey under a shallow roof, a hand-built one's too - shared/world3-rail.js lowByPlatforms)
  return { spec, kit: kit || [], lights, pitched, up };
}

// ---- no tall plain blocks over the street (the owner, 11-12: "there are still a lot of tall buildings that don't really
// add anything to the game, it just blocks views of the street behind it ... tall huge buildings that don't need to be there
// and just block views we should adjust"). The camera draws a building up over the ground north of it, its wall's height
// deep: a section of a building with no reason to stand tall - no walk-in, no trade but deliveries, no place of its own
// (a station, a casino, a hospital: the POIs), not a landmark tower (shared/world3-towers.js TOWER_LANDMARKS), a split
// tower's own slim tower, a hand-planned set piece (its own roof kit, neon, lights), a named hand-placed building with its
// name on its front, or the hero corner - comes down a storey
// at a time (to STREET_CAP.minFl at the least) while its wall covers more than `rows` rows of street, pavement, plaza or
// car park north of it across its front (a street and its pavements: a mid-rise of four or five storeys still stands) and
// more than `tiles` of them in all. tools/tallblocks.mjs surveys it (test/plainblocks.test.js).
export const STREET_CAP = { rows: 10, tiles: 72, minFl: 2, on: true, half: 0.5, lane: 5, laneFl: 1 };
// and, the owner 11-23 ("buildings covering streets, sidewalks and alleys - again"): the wall reaches over at most
// `half` of the street in front of it (streetDepth: its rows of street, pavement, plaza or car park north, the middle
// column's) - the far half always shows; over a lane (`lane` rows or fewer) it comes down to `laneFl` storeys. An alley
// (3 rows or fewer) is left to the see-through fade: any second storey covers it.
export function streetDepth(c, tx, ty, tw) {
  const D = [];
  for (let x = tx; x < tx + tw; x++) { let d = 0; while (d < 40 && STREET_T.has(c.tile(x, ty - 1 - d))) d++; D.push(d); }
  D.sort((a, b) => a - b);
  return D[D.length >> 1];
}
// the rows a wall H px high may reach over a street D rows deep, and the storeys it may come down to there
export const reachOK = (H, D) => D < 4 || Math.ceil(H / TILE) <= Math.max(D <= STREET_CAP.lane ? 2 : 4, Math.floor(STREET_CAP.half * D));
export const floorsMin = (D) => (D >= 4 && D <= STREET_CAP.lane ? STREET_CAP.laneFl : STREET_CAP.minFl);
export const STREET_T = new Set([T.ROAD, T.SIDEWALK, T.PLAZA, T.LOT]);
// the street tiles a wall H px high over the section (tx, ty, tw) hides: the rows north of it its height reaches
export function streetUnder(c, tx, ty, tw, H) {
  let n = 0;
  for (let y = ty - Math.ceil(H / TILE); y < ty; y++) for (let x = tx; x < tx + tw; x++) if (STREET_T.has(c.tile(x, y))) n++;
  return n;
}
export const blocks = (hidden, tw) => hidden > STREET_CAP.tiles && hidden > STREET_CAP.rows * tw;
// the buildings with a reason of their own to stand tall (once per map)
export function purposeful(c) {
  if (c._purpose) return c._purpose;
  const P = new Set(), M = c.M;
  for (const p of M.pois || []) if (p && p.b !== undefined && p.kind !== 'delivery' && p.kind !== 'home') P.add(p.b);
  M.buildings.forEach((b, i) => { if (b && (b.walkIn || b.hero || b.landmark || (b.business && b.business !== 'delivery') || (b.towerPart && b.towerPart.role === 'tower') || (b.art && (b.art.kit || b.art.neon || (b.art.lights && b.art.lights.length))) || (b.hand && b.name && b.signs && b.signs.length && !b.towerPart))) P.add(i); });
  return (c._purpose = P);
}
function streetCap(c, b, s, spec, pitched, lights) {
  if (!STREET_CAP.on || s.frame || s.vox || purposeful(c).has(b.id)) return false;   // (a pitched roof: the reach rule only - 11-23)
  const D = streetDepth(c, s.tx, s.ty, s.tw), minFl = floorsMin(D), low = 64 + (minFl - 1) * FLOOR_PX;
  const over = () => { const H = buildingH(spec); return (!pitched && blocks(streetUnder(c, s.tx, s.ty, s.tw, H), s.tw)) || !reachOK(H, D); };
  if (spec.height ? spec.height <= low : (spec.floors || 1) <= minFl) return false;
  if (!over()) return false;
  if (spec.height) { while (spec.height - FLOOR_PX >= low && over()) { spec.height -= FLOOR_PX; if (spec.floors > minFl) spec.floors--; } }
  else while (spec.floors > minFl && over()) spec.floors--;
  const H = buildingH(spec);
  for (let j = lights.length - 1; j >= 0; j--) if (lights[j][2] > H) lights.splice(j, 1);   // (the windows' light on the storeys gone)
  return true;
}
const FLOOR_PX = 56;
// a setback's storeys on top (statics.js upperOf, a hand plan's art.up) that would take the wall's reach over the street
// past the cap: left off
function upBlocks(c, b, s, H) {
  return STREET_CAP.on && !purposeful(c).has(b.id) && (blocks(streetUnder(c, s.tx, s.ty, s.tw, H), s.tw) || !reachOK(H, streetDepth(c, s.tx, s.ty, s.tw)));
}

// ================================================================================================
// the back alleys (shared/alleys.js says what goes where; alleyart.js draws it; concepts AL1-A..H)
// ================================================================================================
// a back wall on an alley (bk: the building's back, x0 / w: this section's): the back door and its bulb, grime, tags,
// the wall's pipe and boxes (spec.alley, painted by alleyart.js dressWall), a fire escape up a tall one
function alleyWall(spec, bk, x0, w, lights) {
  const inX = (x) => (x !== null && x !== undefined && x >= x0 + 6 && x < x0 + w - 6 ? Math.round(x - x0) : null);
  const door = inX(bk.door);
  if (door !== null) {
    const dx = clamp(door - 10, 4, Math.max(4, w - 24));
    spec.blank = false;
    spec.doors = [{ x: dx, w: 20, kind: 'door', open: false }];
    spec.windows = bk.g < 0.7 && w >= 150 ? winXs(w, [[dx - 30, dx + 50]], 70).slice(0, 2) : [];
    spec.porchLight = false;   // (the bare bulb over the door instead: alleyart.js dressWall)
    lights.push([dx + 10, 12, 50, 150, [1, 0.56, 0.22], 2, 'window']);   // the bare bulb's amber pool on the asphalt
  }
  spec.grime = Math.max(spec.grime || 0, 0.12 + 0.6 * bk.g);
  if (bk.tags) { spec.graffiti = Math.max(spec.graffiti || 0, bk.tags); spec.tagText = spec.tagText || bk.tag; }
  const al = { pipe: inX(bk.pipe), vent: inX(bk.vent), ac: (bk.ac || []).map(inX).filter((x) => x !== null), meter: inX(bk.meter), rust: bk.g > 0.75, bulb: door !== null ? clamp(door - 10, 4, Math.max(4, w - 24)) + 9 : null };
  if (al.pipe !== null || al.vent !== null || al.ac.length || al.meter !== null || al.bulb !== null) spec.alley = al;
  if (bk.fire && (spec.floors || 1) >= 3 && w >= 140 && !spec.fireEscape && !spec.balconies) spec.fireEscape = [door !== null && door < w / 2 ? w - 66 : 12, 50];
}
// what stands and lies along the alleys (all of it decoration: nothing solid, nothing in map.props); the steam from
// the vents rises in the weather layer (client/render/weather.js, shared/alleys.js alleyVentsIn)
const ALLEY_BINS = ['#3a6a3a', '#2f4a7a', '#4a4e56', '#2a2c30', '#6a4a2a', '#3a6a3a'];
function addAlleys(c, I) {
  const D = alleyDressing(c.M);
  for (const it of D.items) {
    const { k, x, y } = it, v = it.v || 0;
    if (ALLEY_DECALS.has(k)) { const [w, h] = AL.decalSize(k); put(I, { key: `ad:${k}:${v}`, recipe: { t: 'adecal', k, v }, x, y, ext: [w / 2 + 2, h / 2 + 16, w / 2 + 2, h / 2 + 2] }); continue; }
    const hd = qa(Math.atan2(it.nx, -it.ny), 4);
    let m = 'alley', a = [k, v];
    if (k === 'bin') { m = 'wheelieBin'; a = [ALLEY_BINS[v % ALLEY_BINS.length]]; }
    else if (k === 'bags') { m = 'trashBags'; a = [2 + (v % 3), v + 1]; }
    else if (k === 'pallet') { m = 'pallets'; a = [v + 1, 1 + (v % 3)]; }
    else if (k === 'crates') { m = 'crates'; a = [v % 2]; }
    else if (k === 'tires') { m = 'tires'; a = [2 + (v % 3)]; }
    else if (k === 'drum') { m = 'oilDrum'; a = [pick(['#3a5a8a', '#4a6a3a', '#8a3a2a'], v / 6), v % 2]; }
    else if (k === 'burn') { m = 'burnBarrel'; a = [1]; lightAt(I, x, y, 30, 170, LIGHT.fire, 2.4, 'fire', 0); }
    put(I, vitem(`al:${m}:${a.join(',')}:${hd.toFixed(2)}`, m, a, x, y, hd));
  }
  for (const f of D.fences) fenceLine(I, 'chain', f.x0, f.y0, f.x1, f.y1);
  // and grit on the town's streets: drains, leaves and litter in the gutters, oil, cracks and patches, weeds (streetgrit.js)
  for (const it of streetGrit(c.M)) { const [w, h] = AL.decalSize(it.k); put(I, { key: `ad:${it.k}:${it.v}`, recipe: { t: 'adecal', k: it.k, v: it.v }, x: it.x, y: it.y, ext: [w / 2 + 2, h / 2 + 16, w / 2 + 2, h / 2 + 2] }); }
}

// A sign standing on a roof is seen whole or it isn't there (the owner, 11-22, N23: "These signs on the top of these
// buildings are cut off through the roof"; the placement lint's roofSignCut). The bake's rule is that the higher surface
// wins, so a billboard at the back of a roof with a stair hut or a tank in front of it, on a roof that is pitched, or
// behind a taller building, showed as a strip of board standing out of whatever hid its foot. Once every building's
// spec and roof kit are known, each roof sign whose board's foot would be hidden - by its own roof's pitch, by its
// building's upper block, by a taller piece of its own roof's kit in front of it, by the big neon name on its own
// front, or by another building in front -
// is taken off (and a neon's glow with it). Along a line of sight the nearer surface is the higher one: a volume
// [x0, x1] x [yn, yf] of height H hides a point at ground row Yg and height hz when it reaches south of the point and
// max(yn - Yg, 0) + hz <= H.
export const ROOF_SIGN = { bill: { hw: 60, foot: 30 }, neon: { hw: 55, foot: 22 }, npic: { hw: 55, foot: 14 }, hide: 3, lap: 4 };
export const hidesAt = (V, xa, xb, Yg, hz) => Math.min(xb, V[1]) - Math.max(xa, V[0]) >= ROOF_SIGN.lap && V[3] > Yg + 1 && Math.max(V[2] - Yg, 0) + hz + ROOF_SIGN.hide <= V[4];
export function clearRoofSigns(all) {
  const vols = [];
  for (const B of all) for (const q of B.built) {
    const { s, spec, up } = q;
    if (s.vox) continue;
    const x0 = s.tx * TILE, yn = s.ty * TILE, w = s.tw * TILE, d = s.th * TILE;
    vols.push([x0, x0 + w, yn, yn + d, s.frame ? (3 + (B.b.id % 3)) * 56 : buildingH(spec), q, 0]);
    if (up && !s.frame) vols.push([x0 + up.x, x0 + up.x + up.spec.w, yn + up.y, yn + up.y + up.spec.d, roofDeckZ(spec) + buildingH(up.spec), q, 1]);
    // (the big neon names on its front, which rise over the roof's line - neonsigns.js: a board on the front wall's plane)
    if (!s.frame) for (const ns of spec.neonSigns || []) if (ns && ns.w && ns.h && ns.x !== undefined && ns.v !== undefined) vols.push([x0 + ns.x, x0 + ns.x + ns.w, yn + d - 1, yn + d, ns.v + ns.h, q, 2]);
  }
  let cut = 0, seen = 0;
  for (const B of all) for (const q of B.built) {
    const { s, spec, up, lights } = q;
    if (s.vox || s.frame) continue;
    const x0 = s.tx * TILE, yn = s.ty * TILE, d = s.th * TILE, zD = roofDeckZ(spec);
    const decks = [[q.kit, 0, 0, zD, spec, 0]];
    if (up) decks.push([up.kit, up.x, up.y, zD + roofDeckZ(up.spec), up.spec, 1]);
    for (const [kit, ox, oy, z, sp, isUp] of decks) {
      if (!kit) continue;
      for (let i = kit.length - 1; i >= 0; i--) {
        const [k, rx, ry] = kit[i], K = ROOF_SIGN[kitBase(k)];
        if (!K || !K.hw) continue;
        seen++;
        const X = x0 + ox + rx, Yg = yn + oy + ry, xa = X - K.hw, xb = X + K.hw, hz = z + K.foot;
        let hid = !!sp.pitch;
        // the pieces of its own roof in front of it (their boxes about their ground points, turned ones the other way round)
        for (let j = 0; j < kit.length && !hid; j++) {
          if (j === i) continue;
          const [k2, rx2, ry2] = kit[j], D2 = KITS[kitBase(k2)];
          if (!D2) continue;
          const rot = k2.endsWith('@'), kw = rot ? D2[1] : D2[0], kd = rot ? D2[0] : D2[1];
          hid = hidesAt([x0 + ox + rx2 - kw / 2, x0 + ox + rx2 + kw / 2, yn + oy + ry2 - kd / 2, yn + oy + ry2 + kd / 2, z + D2[2]], xa, xb, Yg, hz);
        }
        for (let j = 0; j < vols.length && !hid; j++) { const V = vols[j]; if (V[5] === q && V[6] === isUp) continue; hid = hidesAt(V, xa, xb, Yg, hz); }
        if (!hid) continue;
        kit.splice(i, 1);
        cut++;
        const lx = ox + rx, ly = oy + ry - d + 6;
        if (lights) for (let j = lights.length - 1; j >= 0; j--) if (lights[j][6] === 'neon' && lights[j][0] === lx && lights[j][1] === ly) lights.splice(j, 1);
      }
    }
  }
  return { seen, cut };
}

// Roofs side by side along a street (11-26: of 2,391 pairs of neighbours 171 had the same deck and the same kinds of kit
// on it). NEIGHBOUR: two sections of different buildings are neighbours when their south edges are on one row of tiles
// and no more than `gap` tiles lie between them.
export const ROOF_NEIGHBOUR = { gap: 1 };
export const roofRuns = (list) => {   // (list: [{ tx, ty, tw, th, ... }] -> runs of neighbours, west to east)
  const rows = new Map(), runs = [];
  for (const q of list) { const y = q.ty + q.th; let l = rows.get(y); if (!l) rows.set(y, (l = [])); l.push(q); }
  for (const l of rows.values()) {
    l.sort((a, b) => a.tx - b.tx || (a.k | 0) - (b.k | 0));
    let run = null;
    for (const q of l) { const p = run && run[run.length - 1]; if (p && q.tx >= p.tx + p.tw && q.tx - (p.tx + p.tw) <= ROOF_NEIGHBOUR.gap) run.push(q); else runs.push((run = [q])); }
  }
  return runs;
};
// each section's place in ROOF_CYCLE: neighbours take the cycle's next, a run starts where its place says
function roofRanks(all) {
  const N = ROOF_CYCLE.length;
  for (const run of roofRuns(all.flatMap((q) => q.secs))) { const a = Math.floor(hh(run[0].tx, run[0].ty + run[0].th, 311) * N); run.forEach((s, i) => { s.rr = (a + i) % N; }); }
}
// a roof as its neighbours see it: its deck, the kinds of kit on it, and whether units stand in a row
export const roofLook = (mat, kit) => {
  const ks = new Set(), ys = new Map(); let row = false;
  for (const [k, , y] of kit || []) { const b = kitBase(k); ks.add(b); if (b === 'ac' || b === 'acs') { const t = Math.round(y / 6), n = (ys.get(t) || 0) + 1; ys.set(t, n); if (n > 1) row = true; } }
  return `${mat}|${row ? 'row' : '-'}|${[...ks].sort().join(',')}`;
};
// a deck beside one that looks the same takes another common deck of its kind (a garden's deck, a shed's metal, a
// stand's seats stay): [the decks that may be swapped among themselves]
const DECK_SWAP = [['gravel', 'tar', 'membrane'], ['rubber', 'tar'], ['paver', 'deck', 'membrane']];
function varyDecks(all) {
  const secs = [];
  for (const { b, bi, A, built } of all) for (const r of built) {
    const s = r.s, sp = r.spec;
    if (sp.pitch || s.vox || s.frame || s.tw * TILE < 64 || s.th * TILE < 56) continue;
    secs.push({ bi, A, k: s.k, tx: s.tx, ty: s.ty, tw: s.tw, th: s.th, r, own: !!sp.garden });
  }
  let swapped = 0;
  for (const run of roofRuns(secs)) for (let i = 1; i < run.length; i++) {
    const p = run[i - 1], q = run[i], sp = q.r.spec;
    if (p.bi === q.bi || q.own || roofLook(p.r.spec.roofMat, p.r.kit) !== roofLook(sp.roofMat, q.r.kit)) continue;
    const set = DECK_SWAP.find((l) => l.includes(sp.roofMat)), nx = run[i + 1];
    const to = set && set.find((m) => m !== sp.roofMat && !(nx && nx.bi !== q.bi && roofLook(nx.r.spec.roofMat, nx.r.kit) === roofLook(m, q.r.kit)));
    if (to) { sp.roofMat = to; swapped++; }
  }
  return { swapped, list: secs.map((q) => [q.bi, q.tx, q.ty, q.tw, q.th, roofLook(q.r.spec.roofMat, q.r.kit), q.A]) };
}

// An ATM no wall takes (the placement lint's atmStray reads this too): a machine not in a room, with no building's wall
// behind all three of its back's points. ATM_BOOTH.south: how far south of the machine's spot its booth is drawn (the
// booth is 12 px deeper than the piece of wall it replaces: its front stays where that one's was - many stand at a kerb).
export const ATM_BOOTH = { south: -6 };
export function atmOnItsOwn(M, p) {
  if (p.inside !== undefined) return false;
  const wall = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); if (!M.inside(tx, ty)) return false; const t = M.tiles[M.idx(tx, ty)]; return t === T.BUILDING || t === T.WALL; };
  return ![-12, 0, 12].every((dx) => wall(p.x + dx, p.y - 13));
}

function addBuildings(c, I) {
  const M = c.M, all = [];
  M.buildings.forEach((b, bi) => {
    if (!b || b.gone || b.kind === 'motorpool') return;
    const A = archOf(c, b);
    const D = c.dist((b.tx + b.tw / 2) * TILE, (b.ty + b.th / 2) * TILE);
    all.push({ b, bi, A, D, secs: sectionsOf(c, b, A) });
  });
  roofRanks(all);   // (before any roof is dressed: each section's place along its street - kitFor's character)
  for (const q of all) q.built = oneNameAcross(q.secs.map((s) => ({ s, ...specOf(c, q.b, q.A, s, q.D) })));   // (one name along a front, however many sections it's drawn in)
  I.roofSigns = clearRoofSigns(all);   // (once every building's height is known: no sign on a roof with its foot hidden)
  I.roofs = varyDecks(all);   // (then: no two neighbours' decks and kit alike)
  for (const { b, bi, A, D, built } of all) {
    for (const { s, spec, kit, lights, up } of built) {
      const x0 = s.tx * TILE, y1 = (s.ty + s.th) * TILE, w = s.tw * TILE, d = s.th * TILE;
      if (!s.vox && !s.frame && s.south) dressPlan(spec, { id: b.id, k: s.k, st: D.style, tier: D.tier, A, H: buildingH(spec), w, walkIn: !!s.walk, plain: D.walls === 'plain' });   // (the facade's dressing by the district: facadedress.js)
      if (D.walls === 'plain' && A !== 'den') { spec.graffiti = 0; spec.tagText = null; }   // (no tags in a district of plain walls, on a wall of any kind: facadedress.js `quaint`)
      let it;
      if (s.vox) {   // the lighthouse: a voxel tower on its rock
        it = { key: 'lh', recipe: { t: 'v', m: 'lighthouse', a: [170, 1] }, x: x0 + w / 2, y: y1 - d / 2, ext: [46, 250, 46, 46] };
        lightAt(I, x0 + w / 2, y1 - d / 2, 170, 360, [1, 0.92, 0.7], 2.2, 'lamp', 1);
      } else if (s.frame) {
        const fl = 3 + (b.id % 3);
        it = { key: `fr:${w}:${d}:${fl}:${b.id % 7}`, recipe: { t: 'b', frame: true, w, d, floors: fl, seed: b.id }, x: x0, y: y1, ext: [0, d + fl * 56 + 120, w, 4] };
      } else {
        const H = buildingH(spec), E = spec.pitch === 'mansard' ? Math.ceil(Math.min(spec.mans || 14, Math.min(w, d) / 2) * (spec.slope ?? 1.6)) + 18 : spec.pitch ? Math.ceil((spec.pitch === 'gable' && spec.ridge === 'ns' ? w / 2 : spec.pitch === 'gable' ? d / 2 : Math.min(w, d) / 2) * (spec.slope ?? 0.75)) + 18 : 0;
        const zD = roofDeckZ(spec), kTop = (list, z) => list.reduce((m, [k]) => Math.max(m, z + KITS[kitBase(k)][2] + 24), 0);
        let top = Math.max(H + E, kTop(kit, zD));
        if (up) { const zU = zD + roofDeckZ(up.spec); top = Math.max(top, zD + buildingH(up.spec) + 4, kTop(up.kit, zU)); }
        const key = `b:${bi}:${s.k}`;
        it = { key, recipe: { t: 'b', spec, kit, up, stands: !!s.stands }, x: x0, y: y1, ext: [2, d + top + 4, w + 2, 4] };
        // inside a walk-in building its room is cut away - no roof, the walls cut low - and only that: the rest of a
        // deep footprint behind it (its back rooms: shared/map.js roomDepth) keeps its roof, as does a part of the
        // building with no room in it, so you see into the room you're in and nothing else
        if (b.walkIn) {
          const sec = s, bld = b, base = it;
          it.cut = () => {
            if (base._cut === undefined) { const r = cutRecipe(c, bld, sec, spec, base.recipe); base._cut = r ? { ...base, door: null, key: 'cut:' + base.key, recipe: r, ext: [2, r.back ? base.ext[1] + 12 : d + Math.min(buildingH(spec), 120) + 12, w + 2, 4] } : null; }
            return base._cut || base;
          };
        }
      }
      if (!s.vox && !s.frame) { const dr = liveDoors(spec, s, bi, x0, y1, w, A); if (dr) it.door = dr; }   // (the doors that open live: doorart.js)
      it.b = bi; it.fp = [x0, y1 - d, x0 + w, y1];   // (fp: the section's footprint; a fading building keeps it covered)
      put(I, it);
      for (const [dx, dy, z, r, col, k, kind] of lights) lightAt(I, x0 + dx, y1 + dy, z, r, col, k, kind, 1);
      // garage doors (the yard keeps their driveways clear), shopfronts (dressed later)
      for (const q of spec.doors || []) if (q.kind === 'garage' && s.south) { let l = I.garages.get(bi); if (!l) I.garages.set(bi, (l = [])); l.push([x0 + q.x - 10, x0 + q.x + q.w + 10]); }
      if (spec.shop && s.south && !s.vox && !s.frame) { const sh = spec.shop, dw = sh.doorW || 22, dx = typeof sh.door === 'number' ? sh.door : sh.door === 'right' ? w - dw - 10 : 10; const ox = openSignX(sh, w); I.fronts.push({ x0, y1, w, dx, dw, kind: sh.kind, A, st: D.style, b: bi, open: ox === null ? null : [ox, ox + openSignW()], board: !!(sh.sign && sh.sign.text) }); }
    }
  }
}

// The doors on a street front that open live (shared/doors.js; the owner's notes 2, p16): its shop's door or its own,
// baked shut (buildings.js liveDoor), and their records for the page - [x, y (the wall's foot), w, h (inside the frame),
// 1 sliding | 0 hinged, the paint, the building] (client/art2/game/doorart.js draws them opening). Sliding glass by the
// trade (a walk-in's kind, or the front's look); the civic halls by theirs. Not inside a walk-in seen cut away.
const CIVIC_SLIDE = new Set(['bank', 'hospital', 'police']);
function liveDoors(spec, s, bi, x0, y1, w, A) {
  if (!s.south || spec.blank || spec.motel) return null;
  const out = [], u = s.walk || null, c = (bi * 7 + s.k * 3) % DOOR_COLS.length;
  if (spec.shop) {
    const sh = spec.shop, dw = sh.doorW || 22, dx = typeof sh.door === 'number' ? sh.door : sh.door === 'right' ? w - dw - 10 : 10;
    if (dw < 12) return null;
    sh.live = unitDoor(u, sh.kind); sh.doorC = c;
    out.push([x0 + dx + 2, y1, dw - 4, 48, sh.live === 'slide' ? 1 : 0, c, bi]);
    if (sh.flat) { sh.flat.c = (c + 3) % DOOR_COLS.length; out.push([x0 + sh.flat.x + 2, y1, sh.flat.w - 4, sh.flat.h - 2, 0, sh.flat.c, bi]); }   // (the flat's own door beside the shop's: hinged, another paint)
  } else for (const q of spec.doors || []) {
    if (q.kind !== 'door' || (q.w || 18) < 12) continue;
    q.live = u ? unitDoor(u) : CIVIC_SLIDE.has(A) ? 'slide' : 'hinge'; q.c = c;
    out.push([x0 + q.x + 2, y1, (q.w || 18) - 4, (q.h || 46) - 2, q.live === 'slide' ? 1 : 0, c, bi]);
  }
  return out.length ? out : null;
}

// ---- the building sprite: makeBuilding plus the rooftop kit, or an unfinished frame -------------------------
function makeBld(r) {
  if (r.frame) return makeFrame(r);
  let G = makeBuilding(r.spec);
  if (r.spec.alley) AL.dressWall(G, r.spec);   // (a back wall on an alley: its pipe, vent, AC and meter boxes)
  if (r.spec.neonSigns) paintSigns(G, r.spec);   // (the big neon signs: neonsigns.js)
  if (r.stands) standsOn(G, r.spec);
  // what stands on the roof: [sprite, x, y (its ground point from the section's north-west corner), z, kind]
  const d = r.spec.d, zD = roofDeckZ(r.spec), layers = [];
  if (r.up) {
    const u = r.up, zU = zD + roofDeckZ(u.spec);
    layers.push([makeBuilding(u.spec), u.x, u.y + u.spec.d, zD, 'up']);
    for (const [k, rx, ry] of u.kit || []) layers.push([kitSprite(k), u.x + rx, u.y + ry, zU, k]);
  }
  for (const [k, rx, ry] of r.kit || []) layers.push([kitSprite(k), rx, ry, zD, k]);
  if (!layers.length) return G;
  let top = 0;
  for (const [s, , ry, z, k] of layers) top = Math.max(top, -(G.ay - d + ry - z - (k === 'bill' ? 128 : s.ay)));
  G = grow(G, 0, top, 0, 0);
  for (const [s, rx, ry, z, k] of layers) { if (k === 'bill') billboardOnRoof(G, rx, G.ay - d + ry, z, r.spec.seed); else zPut(G, s, G.ax + rx, G.ay - d + ry, z); }
  return G;
}
// a billboard standing on the roof: two posts and an advert face (invented ads only)
const ADS = [['A BRIGHTER', 'METRO CITY', '#2a3a7a', 'sun'], ['GOOD PEOPLE', 'BETTER DAYS', '#2a6a8a', 'palm'], ['FLY WESTPORT', 'INTERNATIONAL', '#3a6ab0', 'plane'], ['FRESH COLA', 'ICE COLD', '#b82a30', 'bottle'],
  ['SUNSET BEACH', 'GET AWAY', '#e07a3a', 'sun'], ['NOODLE HOUSE', 'OPEN LATE', '#c8343a', 'bowl'], ['DRIVE SAFE', 'ARRIVE ALIVE', '#2a5a3a', 'car'], ['BEAN MACHINE', 'COFFEE', '#4a3020', 'cup'],
  ['CEDAR ISLE', 'COME VISIT', '#3a7a4a', 'palm'], ['NEON NIGHTS', 'THE STRIP', '#5a2a7a', 'star']];
function adFace(w, h, ad, seed) {
  const [l1, l2, bg, icon] = ad, G = new GBuf(w, h), R = ramp(bg, 5, 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2, t = y / h;
    let c = edge ? MAT.metalDark[2] : (icon === 'sun' && t > 0.45 ? [255 - t * 100, 130 + t * 30, 80] : R[t < 0.5 ? 2 : 1]);
    if (!edge && icon === 'sun' && Math.hypot(x - w * 0.8, y - h * 0.55) < h * 0.2) c = [255, 214, 110];
    if (!edge && icon === 'palm' && Math.abs(x - w * 0.82 - (h - y) * 0.08) < 1.5 && y > h * 0.3) c = [30, 24, 40];
    if (!edge && icon === 'palm' && Math.abs(y - h * 0.3) < 4 - Math.abs(x - w * 0.82) * 0.25 && Math.abs(x - w * 0.82) < 14) c = [30, 34, 40];
    if (!edge && icon === 'bottle' && Math.abs(x - w * 0.84) < (y < h * 0.4 ? 2 : 5) && y > h * 0.2 && y < h * 0.85) c = [240, 236, 228];
    if (!edge && icon === 'cup' && Math.abs(x - w * 0.84) < 7 - (y - h * 0.45) * 0.1 && y > h * 0.45 && y < h * 0.8) c = [240, 236, 228];
    if (!edge && icon === 'star' && Math.hypot(x - w * 0.84, y - h * 0.5) < 9 && (Math.round(Math.atan2(y - h * 0.5, x - w * 0.84) * 5 / PI) & 1)) c = [255, 210, 90];
    G.put(x, y, c, [0, 1, 0.1], 0, edge ? null : [...c, 26], 0);
  }
  drawText((px, py, k) => G.put(px, py, k ? [20, 16, 24] : [250, 244, 228], [0, 1, 0.1], 0, k ? null : [255, 250, 230, 60], 0), l1, 6, Math.round(h * 0.18), { sx: 2, sy: 2, gap: 1, shadow: true });
  drawText((px, py, k) => G.put(px, py, k ? [20, 16, 24] : [255, 226, 140], [0, 1, 0.1], 0, k ? null : [255, 220, 140, 60], 0), l2, 6, Math.round(h * 0.55), { sx: 2, sy: 2, gap: 1, shadow: true });
  return G;
}
export const ROOF_BILL = { w: 120, h: 44, lift: 30 };   // (a roof billboard's face and how far its posts lift it off the deck)
function billboardOnRoof(G, rx, ay, H, seed) {
  const ad = ADS[seed % ADS.length], { w: fw, h: fh, lift } = ROOF_BILL;
  const frame = memo('bbframe:roof', () => voxSprite(TW.billboardFrame(fw, fh, lift)));
  zPut(G, frame, rx, ay, H);
  zPut(G, upright(adFace(fw, fh, ad, seed), lift), rx, ay + 2, H);
}
// The signs standing on a building's roof, as makeBld draws them (the placement lint's roofSignCut and the layout's
// own check): [{ k, s (the sign's own sprite: a billboard's face; a neon or picture sign on its posts), rx, ry (its
// ground point from the section's north-west corner), z (the deck it stands on), foot (the height its board starts
// at, over its posts) }]. Its pixel (sx, sy) lands in the building's sprite G at (G.ax + rx - s.ax + sx,
// G.ay - spec.d + ry - s.ay - z + sy), at height s.z + z.
export function roofSigns(r) {
  const out = [], zD = roofDeckZ(r.spec);
  const add = (k, rx, ry, z) => {
    const kb = kitBase(k);
    if (kb === 'bill') out.push({ k, s: upright(adFace(ROOF_BILL.w, ROOF_BILL.h, ADS[r.spec.seed % ADS.length], r.spec.seed), ROOF_BILL.lift), rx, ry: ry + 2, z, foot: ROOF_BILL.lift });
    else if (kb === 'neon' || kb === 'npic') out.push({ k, s: kitSprite(k), rx, ry, z, foot: kb === 'neon' ? 22 : 14 });
  };
  if (r.up) { const zU = zD + roofDeckZ(r.up.spec); for (const [k, rx, ry] of r.up.kit || []) add(k, r.up.x + rx, r.up.y + ry, zU); }
  for (const [k, rx, ry] of r.kit || []) add(k, rx, ry, zD);
  return out;
}
// stand a flat face upright: each row's height is its height above the ground point (plus lift), anchor at the
// bottom middle of where it would meet the ground
function upright(F, lift = 0) {
  for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) F.z[y * F.w + x] = lift + F.h - y;
  F.ax = Math.round(F.w / 2); F.ay = F.h + lift;
  return F;
}
// grandstand seating painted over a facade: rows of seats stepping up with aisles, a roof edge on top
// (the club's seats as the stands' decks have them - client/art2/buildings.js roofMat 'seats' - red, the front rows navy, a
// few people sat about: a head over a shirt)
function standsOn(G, spec) {
  const { w, d } = spec, H = buildingH(spec), RED = [180, 42, 46], NAVY = [34, 52, 94], SKIN = [[226, 180, 140], [138, 90, 60], [192, 138, 98]], SHIRT = [[58, 106, 176], [236, 235, 230], [180, 42, 46], [232, 192, 64], [42, 122, 74]];
  for (let v = 14; v < H - 10; v++) for (let x = 4; x < w - 4; x++) {
    const Y = d + H - v, row = Math.floor((v - 14) / 6), ly = (v - 14) % 6, aisle = x % 96 < 6, seat = x >> 3, sx = x & 7;
    let c;
    if (aisle) c = MAT.concrete[ly < 2 ? 2 : 3];
    else if (ly < 2 || sx === 7) c = MAT.concrete[1 + (ly & 1)];
    else if (hash(seat, row, 61) < 0.14 && sx > 0 && sx < 6) { const k = (hash(seat, row, 62) * 64) | 0; c = ly >= 4 ? SKIN[k % 3] : SHIRT[(k >> 2) % 5]; }   // (somebody sat there: their head over their shirt)
    else c = (row < 2 ? NAVY : RED).map((q) => q * (ly === 2 ? 1.15 : 0.9));
    const j = (Y * G.w + x) * 4; if (!G.inside(x, Y)) continue;
    G.col[j] = Math.min(255, c[0]); G.col[j + 1] = Math.min(255, c[1]); G.col[j + 2] = Math.min(255, c[2]);
  }
}
// a building going up: floor slabs on columns, open dark floors, rebar on top, scaffolding up one side
function makeFrame(r) {
  const { w, d, floors, seed } = r, FH = 56, H = floors * FH, G = new GBuf(w, d + H + 30); G.ax = 0; G.ay = d + H + 30;
  const CON = ramp('#a8a49c', 6, 3), DARK = ramp('#4a4844', 5, 2), STEEL = ramp('#c87830', 5, 2), NET = ramp('#3a8a5a', 5, 2), y1 = G.ay;
  const put = (x, Y, c, n, z, f = 0) => { if (!G.inside(x, Y)) return; const i = Y * G.w + x; if (G.col[i * 4 + 3] && G.z[i] > z) return; G.put(x, Y, c, n, z, null, f); };
  // the top slab (fresh concrete, formwork joints, puddles) and the facade: slabs at each floor, columns every
  // 48 px, dark floor plates between
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const j = x % 48 === 0 || y % 40 === 0, wet = hash(x >> 4, y >> 4, seed + 3) > 0.9 && hash(x >> 2, y >> 2, seed) > 0.3;
    put(x, y1 - d - H + y, step2(CON, (j ? 0.38 : 0.52) + (hash(x >> 4, y >> 4, seed) - 0.5) * 0.08 - (wet ? 0.16 : 0), x, y), [0, 0, 1], H);
  }
  for (let v = 0; v < H; v++) for (let x = 0; x < w; x++) {
    const slab = v % FH > FH - 7, col = x % 48 < 6 || x > w - 7;
    put(x, y1 - v, slab ? step2(CON, 0.62 - (v % FH === FH - 1 ? -0.15 : 0), x, v) : col ? step2(CON, 0.45, x, v) : step2(DARK, 0.3 + (v % FH) / FH * 0.3, x, v), [0, 1, 0], v);
  }
  // rebar sticking up from the columns on the top slab
  for (let x = 2; x < w - 4; x += 48) for (let y = 4; y < d - 4; y += 40) for (const [ox, oy] of [[0, 0], [3, 0], [0, 3], [3, 3]]) for (let k = 0; k < 9; k++) put(x + ox, y1 - d - H + y + oy - k, STEEL[k > 6 ? 3 : 1], [0, 1, 0], H + k);
  // scaffolding with a green safety net over the west third of the facade
  const sw = Math.round(w * 0.38);
  for (let v = 0; v < H + 8; v++) for (let x = 0; x < sw; x++) {
    const pipe = x % 24 === 0 || v % 28 === 0, net = (x + v) % 3 !== 0;
    if (pipe) put(x, y1 - v - 6, MAT.metal[v % 28 === 0 ? 4 : 3], [0, 1, 0], v + 6);
    else if (net && v > 6) put(x, y1 - v - 6, step2(NET, 0.4 + ((x * 3 + v) % 7) / 20, x, v), [0, 1, 0], v + 6, F_NOCAST);
  }
  return G;
}
const step2 = (R, t, x, y) => R[clamp(Math.round(t * (R.length - 1) + (((x & 3) * 4 + (y & 3)) % 5 - 2) * 0.12), 0, R.length - 1)];

// ================================================================================================
// voxel models: recipe { t: 'v', m: name, a: [args], hd, pv: [x, y] (anchor = that model point) }
// ================================================================================================
function voxModel(m, a) {
  switch (m) {
    case 'elPier': return RD.elPier(a[0], a[1]); case 'elStairs': return RD.elStairs(a[0], a[1], a[2] ?? 1); case 'stationBridge': return RD.stationBridge(a[0], a[1], a[2] ?? 1);
    case 'hydrant': return P.hydrant(); case 'bin': return P.bin(a[0] ?? true); case 'wireBin': return P.wireBin(); case 'newsBox': return P.newsBox(a[0]);
    case 'bench': return P.bench(); case 'bollard': return P.bollard(a[0] || 12); case 'acUnit': return P.acUnit(); case 'steamVent': return RD.steamVent(); case 'handTruck': return RD.handTruck(a[0] || 2); case 'planter': return P.planter(a[0] ?? true);
    case 'pottedPalm': return P.pottedPalm(); case 'umbrella': return P.umbrella(a[0], a[1]); case 'dumpster': return dumpster(a[0]); case 'gatePier': return gatePier(); case 'crate': return P.crate(a[0] || 1);
    case 'hotdogCart': return P.hotdogCart(a[0] || 0); case 'armLamp': return P.armLamp(a[0], a[1], a[2]); case 'streetLamp': return P.streetLamp(a[0]);
    case 'lampPost': return P.lampPost(a[0], a[1]); case 'bannerLamp': return D.bannerLamp(a[0], a[1]); case 'twinLamp': return K.twinLamp(a[0]); case 'wallLamp': return RD.wallLamp(a[0], a[1]);
    case 'busShelter': return D.busShelter(a[0], a[1]); case 'phoneBooth': return K.phoneBooth(a[0]); case 'atmWall': return K.atmWall(a[0]); case 'atmBooth': return K.atmBooth(a[0], a[1] || undefined); case 'vending': return K.vendingMachine(a[0], a[1]);
    case 'mailbox': return D.mailbox(a[0]); case 'wheelieBin': return D.wheelieBin(a[0]); case 'tires': return D.tires(a[0] || 3); case 'trashBags': return trashBags(a[0] || 3, a[1] || 1);
    case 'pallets': return pallets(a[0] || 1, a[1] || 1); case 'oilDrum': return D.oilDrum(a[0], a[1]); case 'cableSpool': return K.cableSpool(); case 'bikeRack': return X.bikeRack(a[0] || 3);
    case 'cone': return X.cone(); case 'planterBox': return D.planterBox(a[0], a[1], a[2] ?? true); case 'fountain': return D.fountain(a[0], a[1], a[2] ?? true); case 'flowerBed': return P.flowerBed(a[0]);
    case 'helipad': return U.helipad(a[0] || 40);
    case 'powerPole': return D.powerPole(a[0], a[1]); case 'tent': return U.tent(a[0]); case 'domeTent': return K.domeTent(a[0], a[1]); case 'campfire': return U.campfire(a[0]);
    case 'burnBarrel': return BK.burnBarrel(a[0] ?? 1); case 'skullSign': return BK.skullSign(a[0] ?? 1);
    case 'picnic': return U.picnicTable(); case 'pumpJack': return U.pumpJack(a[0]); case 'turbine': return U.windTurbine(a[0], a[1], a[2]); case 'flare': return U.flareStack(a[0]);
    case 'tank': return X.storageTank(a[0], a[1], a[2]); case 'cellTower': return K.cellTower(a[0]); case 'screen': return K.outdoorScreen(a[0], a[1]); case 'solar': return TW.solarPanel(a[0], a[1]);
    case 'runwayLight': return RD.runwayLight(a[0]); case 'viewer': return D.viewer(); case 'wheelbarrow': return U.wheelbarrow(); case 'airliner': return RD.airliner(a[0], a[1], a[2], a[3] || 0);
    case 'lighthouse': return WL.lighthouse(a[0], a[1]); case 'pillar': return RD.pillar(a[0], a[1], a[2]); case 'canopy': return U.fuelCanopy(a[0], a[1], a[2], a[3]); case 'entryCanopy': return U.entryCanopy(a[0], a[1], a[2], a[3], a[4]); case 'fuelPump': return U.fuelPump(a[0], a[1]);
    case 'platformCanopy': return RD.platformCanopy(a[0], a[1], a[2]); case 'stationEntrance': return RD.stationEntrance(a[0], a[1]); case 'stationHouse': return RD.stationHouse(a[0], a[1]); case 'lifeguardTower': return RD.lifeguardTower(); case 'crossingSignal': return RD.crossingSignal(a[0], a[1]);
    case 'subwayKiosk': return RD.subwayKiosk(a[0], a[1]);   // (SU5-B: a subway stop's street entrance on its kiosk's footprint)
    case 'tPorch': return TN.porch(a[0], a[1], a[2], a[3], a[4]); case 'tAntlers': return TN.antlers(); case 'tLogs': return TN.logStack(a[0]); case 'tLoader': return TN.logLoader();   // (H40: World v3's towns' own models, props-towns.js)
    case 'tSaw': return TN.sawLine(a[0]); case 'tSilos': return TN.silos(a[0], a[1]); case 'tSteeple': return TN.steeple(); case 'tDock': return TN.loadingDock(a[0]);
    case 'tSacks': return TN.feedSacks(); case 'tBoards': return TN.boardRack(a[0]); case 'tShelter': return TN.pierShelter();
    case 'erCanopy': return RD.erCanopy(a[0]);   // (IN1-B: the hospital's ambulance bay)
    case 'controlTower': return RD.controlTower(a[0], a[1]); case 'jetBridge': return RD.jetBridge(a[0], a[1]); case 'bagCart': return RD.baggageCart(a[0]); case 'beltLoader': return RD.beltLoader(); case 'aircraftTug': return RD.aircraftTug(); case 'approachBar': return RD.approachLightBar(a[0]);   // (Westport International's apron: shared/world3-airport.js)
    case 'fence': return D.fence(a[0], a[1], a[2] || {}); case 'fenceKind': return K.fenceKind(a[0], a[1]); case 'gatePillar': return D.gatePillar(a[0], a[1]);
    case 'compoundWall': return TW.compoundWall(a[0], a[1], a[2]); case 'guardTower': return TW.guardTower(a[0], a[1]); case 'hedge': return P.hedge(a[0], a[1]); case 'volleyNet': return P.volleyNet(a[0]);
    case 'soccerGoal': return PK.soccerGoal(a[0], a[1], a[2]); case 'terrace': return U.terrace(a[0], a[1], a[2], a[3]); case 'hayBale': return U.hayBale(a[0]); case 'scarecrow': return U.scarecrow();
    case 'windmill': return U.windmill(a[0]); case 'waterTower': return U.waterTower(a[0]); case 'lightPlane': return U.lightPlane(a[0]); case 'windsock': return U.windsock(a[0]); case 'vineRow': return U.vineRow(a[0] || 160, a[1] || 1, a[2] || 0, a[3] || 0); case 'winery': return U.winery(a[0] ?? 0.6); case 'wineBarrels': return U.wineBarrels(); case 'gateArch': return U.gateArch(a[0] || 90); case 'hotAirBalloon': return U.hotAirBalloon(a[0] || 0, a[1] ?? 1); case 'balloonLaid': return U.balloonLaid(a[0] || 0); case 'inflationFan': return U.inflationFan(); case 'missionRuins': return U.missionRuins(); case 'standingStone': return U.standingStone(a[0], a[1], a[2], a[3], a[4]); case 'piling': return P.piling(a[0]); case 'mooring': return X.mooringBollard(); case 'lounger': return D.lounger(a[0]);
    case 'hammock': return TW.hammock(a[0]); case 'boulder': return D.boulder(a[0], a[1], a[2]); case 'statue': return PK.statue(); case 'flagpole': return U.flagpole(a[0], a[1]); case 'jersey': return K.jerseyBarrier(a[0], a[1]);
    case 'forklift': return X.forklift(a[0], a[1]); case 'container': return X.container(a[0], a[1]); case 'boxcar': return X.boxcar(a[0]); case 'tankcar': return X.tankCar(a[0]); case 'clockPost': return RD.clockPost(); case 'routeBoard': return X.routeBoard(); case 'stopPole': return X.stopPole(a[0]); case 'gazebo': return PK.gazebo(); case 'archBridge': return PK.archBridge(a[0] || 120, a[1] || 26, a[2] || 16); case 'parkSign': return PK.parkSign(a[0]);
    case 'beachChair': return PK.beachChair(a[0]); case 'lifeguard': return P.lifeguardTower(); case 'cafeTable': return P.cafeTable(); case 'chalkboard': return P.chalkboard(); case 'topiary': return D.topiary(a[0], a[1]);
    case 'hayWagon': return U.hayWagon();
    case 'trough': return U.trough(); case 'stocktank': return U.stockTank(a[0] || 26); case 'cattleGrid': return U.cattleGrid(a[0] || 64, a[1] || 28); case 'woodpile': return U.woodpile(); case 'propane': return U.propaneTank(); case 'barrierArm': return U.barrierArm(a[0], a[1]); case 'gantryCrane': return X.gantryCrane(a[0], a[1], a[2]);
    case 'cabana': return D.cabana(a[0] || 0); case 'skySpan': return D.skySpan(a[0] || 150); case 'skyTower': return D.skyTower(a[0] || 144); case 'porte': return D.porte(a[0] || 300, a[1] || 96, a[2] || 58, a[3] || 0);
    case 'timberPergola': return D.timberPergola(a[0] || 380, a[1] || 96, a[2] || 60); case 'bannerPole': return D.bannerPole(a[0] || 0);
    case 'dome': return obsDome(a[0] || 90); case 'marquee': return marquee(); case 'arcRib': return arcRib(a[0], a[1]); case 'roofPool': return roofPool(); case 'cportal': return casinoPortal(a[0] || 0, a[1] || PORTAL.w);
    case 'restBlock': return U.restBlock(); case 'bearBox': return U.bearBox(); case 'logBench': return U.logBench(a[0] || 46); case 'transformer': return U.transformer(); case 'busGantry': return U.busGantry(a[0] || 96); case 'headframe': return U.headframe(a[0] || 112); case 'kayakRack': return U.kayakRack(a[0] || 0); case 'carousel': return U.carousel(); case 'duneFence': return U.duneFence(a[0] || 64, a[1] || 1); case 'speaker': return speakerPost(); case 'portal': return portal(a[0] || 100); case 'boreMound': return boreMound(a[0] || 160, a[1] || 1, a[2] ?? 1, a[3] || 0, a[4] || 0); case 'wheelStop': return wheelStop();
    case 'gravel': return gravelPile(a[0] || 1); case 'rubble': return rubblePile(a[0] || 1); case 'trashPile': return trashPile(a[0] || 1); case 'pipes': return pipeStack(a[0] || 1); case 'lumber': return lumberStack(a[0] || 1, a[1] || 0);
    case 'crates': return crateStack(a[0] || 1); case 'signal': return signalModel(a[0], a[1] || []); case 'spanPole': return spanPole(); case 'silo': return silo(a[0] || 90); case 'craneTower': return towerCrane(a[0] || 200, a[1] || 120);
    case 'bbframe': return TW.billboardFrame(a[0] || 132, a[1] || 54, a[2] || 36); case 'cctv': return P.cctvPole(a[0] || 64);
    case 'creekRail': return creekRail(a[0] || 200);
    case 'stsCrane': return X.stsCrane(a[0]); case 'cstack': return X.containerStack(a[0]); case 'straddle': return X.straddleCarrier(); case 'shipSection': return X.shipSection(a[0], a[1]); case 'floodMast': return X.floodMast(a[0], a[1]);   // (World v3's container port)
    case 'roadSign': return U.roadSign(a[0] || 'arrow'); case 'fingerPost': return U.fingerPost(); case 'stand': return RD.produceStand(40);
    case 'minePortal': return WL.minePortal(80, 70); case 'mineCart': return WL.mineCart(true); case 'mBarrel': return WL.barrel('#8a5a34');
    case 'chest': return WL.chest(); case 'pickaxe': return WL.pickaxe();
    case 'greenhouse': return GD.greenhouse(150, 80, 40, 30, 0.6, 1); case 'gStatue': return GD.gardenStatue(); case 'sculpt': return GD.sculpture(a[0] || 0); case 'easel': return GD.easel(a[0] || 0); case 'artStand': return GD.artStand(a[0] || 0); case 'stoneLantern': return GD.stoneLantern(a[0] ?? 0.6);
    case 'redBridge': return GD.redBridge(a[0] || 110, 26, 16); case 'beehive': return GD.beehive(['#e0b850', '#d8a848', '#e8c060'][a[0] || 0], (a[0] || 0) + 3);
    case 'raisedBed': return GD.raisedBed(60, 26, 9, (a[0] || 0) + 1); case 'gShed': return GD.gardenShed(52, 38, 32, '#3a6a8a'); case 'ladder': return GD.orchardLadder(46);
    case 'fruitCrate': return GD.fruitCrate('#c8302a', 2);
    case 'beaverDam': return GD.beaverDam(a[0] || 130, 26, 14, 0.6, 3); case 'lodge': return GD.beaverLodge(28, 22, 2);
    case 'boardwalk': return GD.boardwalk(a[0] || 160, a[1] || 34, 8, 'ns', a[2], a[3]); case 'birdHide': return GD.birdHide(); case 'trailBlaze': return GD.trailBlaze(a[0]); case 'logSteps': return GD.logSteps(a[0] || 60); case 'logBridge': return GD.logBridge(a[0] || 140); case 'stickBridge': return GD.stickBridge(a[0] || 140, a[1] || 0); case 'ropeBridge': return GD.ropeBridge(a[0] || 240, a[1] || 44); case 'drinkFountain': return GD.drinkFountain(); case 'cairn': return GD.cairn(a[0] || 0, a[1] || 0); case 'stoneHut': return GD.stoneHut(); case 'mountainSpring': return GD.mountainSpring(); case 'tabletop': return GD.tabletop(a[0], a[1], a[2], a[3]); case 'berm': return GD.berm(a[0], a[1], a[2]); case 'tapeLine': return GD.tapeLine(a[0]); case 'startGate': return GD.startGate(a[0]); case 'timingTower': return GD.timingTower(); case 'floodMast': return GD.floodMast(a[0] || 220); case 'mxTrailer': return GD.mxTrailer(a[0] || 0); case 'rootPlate': return GD.rootPlate(); case 'viewPlatform': return GD.viewPlatform(a[0] || 160, a[1] || 160); case 'pier': return GD.fishingPier(a[0] || 120, a[1] || 30, 10, 0.7);
    case 'cliffWall': return WT.cliffWall(a[0] || 160, a[1] || 70, a[2] || 56, a[3] || 1, a[4] || 0, a[5] || 0, a[6] || 0); case 'canoe': return WT.canoe(0, a[0] || '#b83a2e', null, { vox: true }); case 'caveMouth': return WT.caveMouth(a[0] || 96, a[1] || 72, a[2] || 0, a[3] || 0); case 'caveArch': return WT.caveArch(a[0] || 84, a[1] || 64); case 'rowboatS': return WT.rowboatProp(a[0] || '#3f6a7a'); case 'yacht': return P.yacht(); case 'sailboat': return RD.sailboat(a[0] || 120, a[1] !== 0, a[2] || '#f0eee8'); case 'poolHouse': return PK.poolHouse(a[0], a[1]); case 'hotTub': return PK.hotTub(a[0]); case 'divingBoard': return PK.divingBoard(a[0]); case 'laneRope': return PK.laneRope(a[0]); case 'swimRaft': return PK.swimRaft(); case 'swimBuoy': return PK.swimBuoy(a[0] || 0); case 'crashPad': return PK.crashPad(a[0] || 0); case 'ropeCoil': return PK.ropeCoil(); case 'weir': return PK.weir(a[0] || 320); case 'culvert': return PK.culvert(a[0], a[1], a[2]); case 'roadCulvert': return WT.culvert(a[0], a[1], a[2], a[3]); case 'basketHoop': return PK.basketHoop(); case 'tennisNet': return D.tennisNet(a[0] || 100); case 'skateQuarter': return PK.skateQuarter(a[0] || 128); case 'skateLedge': return PK.skateLedge(a[0] || 96, 20, 14, a[1] || 0); case 'skateRail': return PK.skateRail(a[0] || 96); case 'skateKicker': return PK.skateKicker(); case 'skatePyramid': return PK.skatePyramid(); case 'graffitiWall': return PK.graffitiWall(a[0] || 256, 40, a[1] || 1); case 'boombox': return PK.boombox(); case 'bleachers': return PK.bleachers(a[0], a[1]); case 'bathPavilion': return GD.bathPavilion(a[0] ?? 0.6); case 'onsenLodge': return GD.onsenLodge(a[0] ?? 0.6); case 'waterSlide': return PK.waterSlide(a[0], a[1], a[2], a[3], a[4]); case 'ringFloat': return PK.ringFloat(a[0]); case 'pierRail': return PK.pierRail(a[0] || 192); case 'baitShack': return PK.baitShack(a[0] ?? 0.5); case 'lifeRing': return PK.lifeRingPost(); case 'fishTable': return PK.fishTable(); case 'rodHolder': return PK.rodHolder(); case 'ferrisWheel': return PK.ferrisWheel(a[0] ?? 0.6, a[1] ?? 1); case 'marketStall': return PK.marketStall(a[0] || 0, a[1] || '#c8343a'); case 'clubhouse': return PK.clubhouse(a[0] ?? 0.6); case 'golfCart': return PK.golfCart(a[0] || '#f0eee8'); case 'golfPin': return PK.golfPin(a[0] ?? true); case 'slideTower': return PK.slideTower(a[0], a[1], a[2]); case 'bambooFence': return GD.bambooFence(a[0] || 80, a[1] || 30); case 'boathouse': return WL.boathouse(a[0] ?? 1); case 'kayakShack': return WL.kayakShack(); case 'swan': return GD.swan(); case 'duck': return PK.duck(a[0] ?? true);
    case 'beachBar': return WL.beachBar(a[0] ?? 0.5); case 'beachShower': return WL.beachShower(a[0] ?? 1); case 'showerHut': return WL.showerHut(); case 'driftShade': return WL.driftShade(a[0] || 70, a[1] || 50); case 'cliffStairs': return WL.cliffStairs(a[0] || 120, a[1] || 80, a[2] || 28, a[3]);
    case 'logCabin': return WL.logCabin(a[0] || 96, a[1] || 60, a[2] ?? 0.6); case 'lookout': return WL.lookoutTower(a[0] || 110, a[1] ?? 0.6);
    case 'chair': return U.campChair(['#2e6a3e', '#2f5a9a', '#b8402e', '#d89a2a'][a[0] || 0]); case 'cooler': return PK.cooler(['#2f6ab0', '#c8342e', '#e8e4dc'][a[0] || 0]);
    case 'surfboard': return P.surfboard(['#e8a040', '#2f8ac8', '#e85a7a'][a[0] || 0]); case 'tiki': return tikiTorch(); case 'post': return woodPost(a[0] || 46); case 'delineator': return delineatorPost();
    case 'cottage': return WL.cottage(a[0] || 84, a[1] || 54, a[2] ?? 0.5, a[3] || 0); case 'seal': return WL.seal(a[0] || 0, ['#8a8a92', '#6e6e78', '#9a9088'][a[1] || 0]); case 'beacon': return WL.beacon(a[0] || 0, a[1] || 46, a[2] ?? 1); case 'headstone': return WL.headstone(a[0] || 0); case 'fishboat': return WL.fishboat(a[0] || 0); case 'netRack': return WL.netRack(a[0] || 60); case 'lobsterPots': return WL.lobsterPots(a[0] || 0); case 'gull': return WL.gull(false);
    case 'crab': return WL.crab(); case 'blowhole': return WL.blowhole(a[0] || 64, a[1] || 48); case 'seaArch': return WL.seaArch(a[0] || 150, a[1] || 56, a[2] || 96, a[3] || 3, a[4] || 0); case 'driftwood': return WL.driftwood(a[0] || 50, a[1] || 1); case 'shipwreck': return WL.shipwreck(a[0] || 220, a[1] || 64, a[2] || 40);
    case 'thatchBar': return TP.thatchBar(a[0] ?? 0.5); case 'stiltHut': return TP.stiltHut(a[0] || 64, a[1] || 52, a[2] || 22, a[3] || 0); case 'macaw': return TP.macaw(a[0] || 0, !!a[1]); case 'seaTurtle': return TP.seaTurtle(a[0] || 1); case 'snorkeler': return TP.snorkeler(a[0] || 0); case 'mangrove': return TP.mangrove(a[0] || 1, a[1] || 1, a[2] || 0); case 'redGinger': return TP.redGinger(a[0] || 1);
    case 'footbridge': return WT.footbridge(a[0] || 140, a[1] || 26, a[2] || 8);
    case 'mapBoard': return U.mapBoard();
    case 'lantern': return WL.lantern(a[0] || 'post', a[1] ?? 1);
    case 'fallenLog': return GD.fallenLog(a[0] || 110, a[1] || 11, a[2] || 1, a[3] ? { moss: 0.45, mossCol: '#4a7028', stubs: 2 } : { moss: 0.1, stubs: 2, bark: '#8a5a3a' });
    case 'cabbages': return K.cabbages(a[0] || 3, a[1] || 3); case 'cornRow': return U.cornField(120, 60, (a[0] || 0) + 1); case 'wheatRow': return K.wheatPatch(120, 50, (a[0] || 0) + 1); case 'ropeLine': return TW.ropeLine(a[0] || 60);
    case 'gnawStump': return GD.gnawedStump(a[0] || 0, a[1] || 1); case 'gnawLog': return GD.gnawedLog(a[0] || 90, a[1] || 2); case 'hideRack': return GD.hideRack(a[0] || 0);
    case 'alley': return AL.model(a[0], a[1] || 0);
    case 'ranchGate': return DZ.ranchGate(a[0] || 120, a[1] || 90); case 'ramada': return DZ.ramada(a[0] || 120, a[1] || 80, a[2] || 56); case 'redCairn': return DZ.redCairn(a[0] || 4, a[1] || 1); case 'hoodoo': return DZ.hoodoo(a[0] || 80, a[1] || 1); case 'tinShack': return DZ.tinShack(a[0] || 1); case 'rustPickup': return DZ.rustPickup(a[0] || 1); case 'hawkShadow': return DZ.hawkShadow(a[0] || 54); case 'groundShadow': return DZ.groundShadow(a[0] || 200, a[1] || 70);
    case 'roadrunner': return WL.roadrunner(); case 'lizard': return WL.lizard(a[0] || '#b8a070'); case 'deadTree': return WL.deadTree(a[0] || 1, a[1] || 70);
    default: return EMPTY_VOX();
  }
}
const EMPTY_VOX = () => new Vox(1, 1, 1);
// model sizes [w, d, h] for each name (used for the chunk extents without building the model)
function vdim(m, a) {
  switch (m) {
    case 'elPier': return [18, (a[1] || 300) + 26, (a[0] || 128) - 18]; case 'elStairs': return [(a[0] || 150) + 20, 44, (a[1] || 128) + 40]; case 'stationBridge': return [a[0] || 280, 36, (a[1] || 88) + 30];
    case 'ranchGate': return [(a[0] || 120) + (a[1] || 90) * 2 + 12, 30, 84]; case 'ramada': return [(a[0] || 120) + 8, (a[1] || 80) + 8, (a[2] || 56) + 14]; case 'redCairn': return [16, 16, 6 + (a[0] || 4) * 5]; case 'hoodoo': return [DZ.HOODOO.w, DZ.HOODOO.d, (a[0] || 80) * 2 + 12]; case 'tinShack': return [146, 101, 101]; case 'rustPickup': return [94, 42, 44]; case 'hawkShadow': return [(a[0] || 54) + 4, (a[0] || 54) * 0.6 + 4, 2]; case 'groundShadow': return [(a[0] || 200) + 2, (a[1] || 70) + 2, 2];
    case 'roadrunner': return [30, 8, 22]; case 'lizard': return [34, 14, 6]; case 'deadTree': return [(a[1] || 70) + 10, 10, (a[1] || 70) + 8];
    case 'gnawStump': return [30, 30, a[0] ? 64 : 26]; case 'gnawLog': return [(a[0] || 90) + 14, 26, 16]; case 'hideRack': return [40, 16, 44];
    case 'alley': return AL.dim(a[0]);
    case 'hydrant': return [10, 10, 16]; case 'bin': case 'wireBin': case 'wheelieBin': return [12, 12, 20]; case 'newsBox': return [10, 9, 18]; case 'bench': return [32, 10, 14];
    case 'bollard': return [6, 6, a[0] || 12]; case 'acUnit': return [18, 14, 12]; case 'steamVent': return [18, 14, 60]; case 'handTruck': return [14, 12, 34]; case 'planter': return [24, 14, 22]; case 'pottedPalm': return [22, 22, 40]; case 'umbrella': return [30, 30, 30];
    case 'dumpster': return [32, 18, 20]; case 'gatePier': return [12, 12, 46]; case 'crate': return [14, 14, 13]; case 'hotdogCart': return [40, 24, 56]; case 'armLamp': return [a[0] + 12, 10, 102]; case 'streetLamp': return [14, 14, 94];
    case 'lampPost': return a[0] === 'cast' || a[0] === 'iron' ? [12, 12, 84] : [30, 12, 106]; case 'bannerLamp': return [22, 12, 90]; case 'twinLamp': return [46, 12, 98]; case 'wallLamp': return [8, 12, (a[1] || 46) + 4];
    case 'busShelter': return [(a[0] || 64) + 14, 22, 64]; case 'phoneBooth': return [20, 20, 60]; case 'atmWall': return [36, 12, 52]; case 'atmBooth': return [40, 24, 62]; case 'vending': return [24, 16, 46]; case 'mailbox': return [12, 8, 20];
    case 'tires': return [18, 18, 16]; case 'trashBags': return [30, 24, 16]; case 'pallets': return [28, 24, 6 + 6 * (a[1] || 1)]; case 'oilDrum': return [12, 12, 18]; case 'cableSpool': return [24, 18, 26];
    case 'bikeRack': return [40, 10, 14]; case 'cone': return [10, 10, 16]; case 'planterBox': return [a[0] || 34, a[1] || 34, 26]; case 'fountain': return [(a[0] || 30) * 2 + 2, (a[0] || 30) * 2 + 2, 56];
    case 'helipad': return [(a[0] || 40) * 2 + 2, (a[0] || 40) * 2 + 2, 3];
    case 'flowerBed': return [a[0] || 30, 12, 10]; case 'powerPole': return [(a[1] || 16) * 2 + 4, 10, (a[0] || 120) + 4]; case 'tent': return [40, 34, 28]; case 'domeTent': return [36, 30, 22];
    case 'burnBarrel': return [16, 16, 34]; case 'skullSign': return [36, 8, 86];
    case 'campfire': return [28, 28, 26]; case 'picnic': return [44, 36, 18]; case 'pumpJack': return [70, 20, 60]; case 'turbine': return [((a[1] || 80) * 2) + 8, 24, (a[0] || 260) + (a[1] || 80) + 6];
    case 'flare': return [14, 14, 90]; case 'tank': return [(a[0] || 44) * 2 + 4, (a[0] || 44) * 2 + 4, (a[1] || 120) + 26]; case 'cellTower': return [30, 30, (a[0] || 150) + 6]; case 'screen': return [(a[0] || 120) + 16, 12, (a[1] || 56) + 26];
    case 'solar': return [a[0] || 30, a[1] || 20, 8]; case 'runwayLight': return [4, 4, 6]; case 'viewer': return [14, 10, 40]; case 'wheelbarrow': return [30, 14, 14]; case 'airliner': return [a[0] || 460, a[1] || 420, 140];
    case 'lighthouse': return [48, 48, (a[0] || 140) + 36]; case 'pillar': return [(a[1] || 30) + 4, a[2] || 90, a[0] || 90]; case 'canopy': return [a[0] || 150, a[1] || 80, (a[2] || 52) + 10]; case 'entryCanopy': return [a[0] || 96, a[1] || 34, (a[2] || 46) + 6]; case 'fuelPump': return [12, 10, 34];
    case 'jetBridge': return [a[0] || 180, 34, 62]; case 'bagCart': return [36, 24, 26]; case 'beltLoader': return [80, 26, 46]; case 'aircraftTug': return [56, 34, 22]; case 'approachBar': return [8, (a[0] || 5) * 10, 16];
    case 'platformCanopy': return [a[0] || 200, a[1] || 40, 62]; case 'stationEntrance': return [70, 44, 54]; case 'stationHouse': return [a[1] || 140, 92, 74]; case 'lifeguardTower': return [46, 70, 66]; case 'crossingSignal': return [24, 8, 70]; case 'controlTower': return [70, 70, (a[0] || 220) + 50];
    case 'subwayKiosk': return [128, 96, 64]; case 'erCanopy': return [120, 62, 60]; case 'routeBoard': return [46, 8, 52];
    case 'tPorch': return [a[0] || 160, 34 + (a[1] ? 14 : 0), Math.max((a[1] || 0) + 56, (a[2] || 0) + 14)]; case 'tAntlers': return [36, 6, 26]; case 'tLogs': return [a[0] || 160, 42, 34]; case 'tLoader': return [84, 46, 52];
    case 'tSaw': return [40, a[0] || 112, 48]; case 'tSilos': { const n = a[0] || 4, s = a[1] || 360, r = Math.min(48, Math.floor(s / n / 2) - 2); return [s, r * 2 + 4, 150 + Math.ceil(r * 0.45) + 14]; }
    case 'tSteeple': return [44, 44, 214]; case 'tDock': return [a[0] || 240, 40, 30]; case 'tSacks': return [34, 28, 26]; case 'tBoards': return [(a[0] || 5) * 10 + 8, 16, 64]; case 'tShelter': return [84, 64, 62];
    case 'fence': return [a[1] || 60, 6, ({ picket: 16, wood: 30, chain: 32, iron: 28, stone: 12 }[a[0]] || 20) + 6]; case 'fenceKind': return [a[1] || 60, 6, 26]; case 'gatePillar': return [14, 14, (a[1] || 36) + 16];
    case 'compoundWall': return [a[0] || 80, 10, (a[1] || 40) + 8]; case 'guardTower': return [40, 40, (a[0] || 70) + 40]; case 'hedge': return [a[0] || 40, 10, (a[1] || 12) + 3]; case 'volleyNet': return [a[0] || 70, 4, 26];
    case 'soccerGoal': return [a[2] || 18, a[0] || 60, a[1] || 32]; case 'terrace': return [a[0] || 300, a[1] || 60, a[2] || 40]; case 'hayBale': return [24, 16, 16]; case 'scarecrow': return [30, 8, 56];
    case 'windmill': return [40, 40, (a[0] || 120) + 26]; case 'waterTower': return [40, 40, (a[0] || 90) + 40]; case 'lightPlane': return [86, 112, 39]; case 'windsock': return a[0] ? [6, 6, 48] : [30, 6, 48]; case 'vineRow': return [a[0] || 160, 20, 34]; case 'winery': return [276, 132, 146]; case 'wineBarrels': return [22, 30, 26]; case 'gateArch': return [a[0] || 90, 8, 66]; case 'hotAirBalloon': return [154, 154, 266]; case 'balloonLaid': return [130, 46, 8]; case 'inflationFan': return [30, 26, 26]; case 'missionRuins': return [236, 196, 132]; case 'standingStone': return [Math.ceil((a[0] || 16) + Math.abs(a[4] || 0) * (a[2] || 48) + 6), (a[1] || 9) + 6, (a[2] || 48) + 2]; case 'piling': return [8, 8, a[0] || 20]; case 'mooring': return [14, 14, 16]; case 'lounger': return [34, 14, 16];
    case 'hammock': return [a[0] || 40, 10, 22]; case 'boulder': return [Math.ceil((a[1] || 22) * 1.2) + 4, Math.ceil((a[1] || 22) * 1.2) + 4, Math.ceil((a[1] || 22) * 0.9) + 2]; case 'statue': return [24, 24, 84];
    case 'flagpole': return [46, 8, (a[0] || 110) + 4]; case 'jersey': return [a[0] || 48, 14, 18]; case 'forklift': return [46, 26, 50]; case 'container': return [a[1] || 130, 54, 58]; case 'boxcar': return [230, 58, 74]; case 'tankcar': return [210, 58, 74]; case 'clockPost': return [16, 10, 64];
    case 'stopPole': return [14, 8, 60]; case 'gazebo': return [74, 74, 86]; case 'archBridge': return [a[0] || 120, a[1] || 26, (a[2] || 16) + 22]; case 'parkSign': return [26, 6, 30]; case 'beachChair': return [26, 14, 16]; case 'lifeguard': return [34, 30, 46]; case 'cafeTable': return [14, 14, 12]; case 'chalkboard': return [12, 8, 18];
    case 'hayWagon': return [50, 24, 24];
    case 'topiary': return [16, 16, a[0] === 'cone' || a[0] === 'spiral' ? 46 : 30]; case 'trough': return [36, 16, 12]; case 'stocktank': return [(a[0] || 26) * 2 + 6, (a[0] || 26) * 2 + 6, 19]; case 'cattleGrid': return [a[0] || 64, a[1] || 28, 3]; case 'woodpile': return [30, 12, 16]; case 'propane': return [60, 24, 30]; case 'barrierArm': return [a[0] || 70, 10, 30];
    case 'cabana': return [44, 40, 50]; case 'skySpan': return [64, a[0] || 150, 46]; case 'skyTower': return [60, 60, (a[0] || 144) + 4]; case 'porte': return [a[0] || 300, a[1] || 96, (a[2] || 58) + 16];
    case 'timberPergola': return [a[0] || 380, a[1] || 96, (a[2] || 60) + 14]; case 'bannerPole': return [32, 8, 100];
    case 'gantryCrane': return [70, a[0] || 170, (a[1] || 200) + 6]; case 'dome': return [(a[0] || 90) + 10, (a[0] || 90) + 10, (a[0] || 90) * 0.8 + 30]; case 'marquee': return [84, 10, 80]; case 'arcRib': return [a[0] || 160, 8, 106]; case 'roofPool': return [96, 60, 10]; case 'cportal': return [a[1] || PORTAL.w, PORTAL.d, a[0] === 4 ? 132 : 100];
    case 'restBlock': return [104, 60, 54]; case 'bearBox': return [26, 16, 18]; case 'logBench': return [a[0] || 46, 12, 12]; case 'transformer': return [40, 30, 50]; case 'busGantry': return [a[0] || 96, 14, 86]; case 'headframe': return [70, 56, (a[0] || 112) + 18]; case 'kayakRack': return [64, 22, 34]; case 'carousel': return [100, 100, 78]; case 'duneFence': return [a[0] || 64, 8, 26]; case 'speaker': return [10, 10, 22];
    case 'portal': return [74, Math.min(a[0] || 100, 84) + 4, 48]; case 'boreMound': return [Math.max(96, a[0] || 160) + MOUND_ART.back + MOUND_ART.skew * Math.abs(a[2] ?? 1) + 3, MOUND_ART.w + (a[4] || 0), MOUND_ART.h + 12]; case 'wheelStop': return [26, 6, 4]; case 'gravel': case 'rubble': return [40, 32, 14]; case 'trashPile': return [38, 28, 16]; case 'pipes': return [48, 24, 16];
    case 'fallenLog': return [(a[0] || 110) + 4, (a[1] || 11) * 2 + 6, (a[1] || 11) * 2 + 10];
    case 'creekRail': return [a[0] || 200, 10, 26]; case 'footbridge': return [a[0] || 140, a[1] || 26, (a[2] || 8) + 22];
    case 'roadSign': return a[0] === 'curve' ? [18, 4, 44] : [50, 4, 52]; case 'fingerPost': return [30, 6, 44]; case 'stand': return [44, 18, 24];
    case 'minePortal': return [80, 22, 78]; case 'mineCart': return [32, 22, 26]; case 'mBarrel': return [14, 14, 18]; case 'chest': return [26, 16, 18]; case 'pickaxe': return [10, 6, 34];
    case 'greenhouse': return [150, 80, 76]; case 'gStatue': return [30, 30, 82]; case 'sculpt': return [36, 36, 92]; case 'easel': return [18, 12, 34]; case 'artStand': return [52, 16, 44]; case 'stoneLantern': return [22, 22, 44]; case 'redBridge': return [a[0] || 110, 26, 40];
    case 'beehive': return [18, 16, 26]; case 'raisedBed': return [60, 26, 9]; case 'gShed': return [52, 38, 46]; case 'ladder': return [14, 18, 48]; case 'fruitCrate': return [18, 14, 14];
    case 'beaverDam': return [a[0] || 130, 26, 22]; case 'lodge': return [60, 48, 28]; case 'boardwalk': return [a[0] || 160, a[1] || 34, 32]; case 'birdHide': return [64, 52, 66]; case 'trailBlaze': return [8, 8, 40]; case 'logSteps': return [30, (a[0] || 60) + 4, 10]; case 'logBridge': return [a[0] || 140, 30, 36]; case 'stickBridge': return [a[0] || 140, 30, 12]; case 'ropeBridge': return [a[0] || 240, a[1] || 44, 44]; case 'drinkFountain': return [14, 14, 32]; case 'cairn': return a[1] ? [29, 29, 58] : [20, 20, 30]; case 'stoneHut': return [136, 92, 92]; case 'mountainSpring': return [36, 22, 28]; case 'tabletop': return [a[0] || 416, a[1] || 112, (a[2] || 30) + 4]; case 'berm': return [a[0] || 64, 30, (a[1] || 18) + 2]; case 'tapeLine': return [a[0] || 128, 4, 22]; case 'startGate': return [a[0] || 120, 14, 30]; case 'timingTower': return [52, 52, 130]; case 'floodMast': return [36, 14, (a[0] || 220) + 18]; case 'mxTrailer': return [154, 46, 54]; case 'rootPlate': return [84, 40, 74]; case 'viewPlatform': return [a[0] || 160, a[1] || 160, 32]; case 'pier': return [a[0] || 120, a[1] || 30, 54];
    case 'cliffWall': return [a[0] || 160, a[2] || 56, (a[1] || 70) + 12]; case 'canoe': return [64, 16, 12]; case 'caveMouth': return [a[0] || 96, a[3] || 46, (a[1] || 72) + 8]; case 'caveArch': return [a[0] || 84, 10, (a[1] || 64) + 4]; case 'rowboatS': return [64, 28, 12]; case 'yacht': return [110, 40, 30]; case 'sailboat': return [a[0] || 120, 40, 150]; case 'poolHouse': return [a[0] || 288, (a[1] || 60) + 16, 62]; case 'hotTub': return [(a[0] || 30) * 2 + 4, (a[0] || 30) * 2 + 4, 26]; case 'divingBoard': return [(a[0] || 56) + 18, 16, 30]; case 'laneRope': return [a[0] || 400, 4, 3]; case 'swimRaft': return [64, 64, 14]; case 'swimBuoy': return [10, 10, 6]; case 'crashPad': return [44, 30, 12]; case 'ropeCoil': return [26, 22, 6]; case 'weir': return [a[0] || 320, 30, 14]; case 'culvert': return [a[0] || 150, 22, (a[1] || 34) + 4]; case 'roadCulvert': return [a[0], a[1] + 18, a[2] + 14]; case 'basketHoop': return [36, 30, 64]; case 'tennisNet': return [6, a[0] || 100, 14]; case 'skateQuarter': return [a[0] || 128, 48, 34]; case 'skateLedge': return [a[0] || 96, 20, 15]; case 'skateRail': return [a[0] || 96, 8, 15]; case 'skateKicker': return [40, 34, 14]; case 'skatePyramid': return [120, 80, 17]; case 'graffitiWall': return [a[0] || 256, 10, 42]; case 'boombox': return [16, 6, 12]; case 'bleachers': return [a[0] || 120, (a[1] || 4) * 10 + 8, (a[1] || 4) * 8 + 22]; case 'bathPavilion': return [84, 62, 68]; case 'onsenLodge': return [256, 156, 86]; case 'ringFloat': return [22, 22, 6]; case 'pierRail': return [a[0] || 192, 6, 26]; case 'baitShack': return [120, 76, 66]; case 'lifeRing': return [14, 8, 34]; case 'fishTable': return [34, 16, 26]; case 'rodHolder': return [22, 30, 48]; case 'ferrisWheel': return [224, 44, 262]; case 'marketStall': return [60, 34, 46]; case 'clubhouse': return [252, 144, 100]; case 'golfCart': return [34, 20, 26]; case 'golfPin': return [14, 4, 36]; case 'waterSlide': return [Math.ceil(Math.abs(a[0] || 0) + 112), (a[1] || 240) + 18, (a[2] || 84) + 20]; case 'slideTower': return [(a[0] || 96) + 30, (a[1] || 56) + 8, (a[2] || 84) + 36]; case 'bambooFence': return [a[0] || 80, 6, (a[1] || 30) + 2]; case 'boathouse': return [62, 68, 64]; case 'kayakShack': return [WL.KSHACK.w + 6, WL.KSHACK.d + 14, WL.KSHACK.H + 20]; case 'swan': return [22, 12, 20]; case 'duck': return [12, 8, 10];
    case 'beachBar': return [108, 84, 64]; case 'beachShower': return [40, 34, 64]; case 'showerHut': return [80, 50, 60]; case 'driftShade': return [(a[0] || 70) + 8, (a[1] || 50) + 8, 52]; case 'cliffStairs': return [(a[2] || 28) + 6, (a[0] || 120) + 4, (a[1] || 80) + 26];
    case 'logCabin': return [(a[0] || 96) + 8, (a[1] || 60) + 18, 72]; case 'lookout': return [68, 68, (a[0] || 110) + 46];
    case 'chair': return [12, 12, 20]; case 'cooler': return [16, 10, 12]; case 'surfboard': return [8, 4, 34]; case 'tiki': return [8, 8, 48]; case 'post': return [6, 6, (a[0] || 46) + 2]; case 'delineator': return [4, 4, 28];
    case 'cottage': return [(a[0] || 84) + 4, (a[1] || 54) + 6, 64]; case 'seal': return [46, 22, 18]; case 'beacon': return [24, 24, (a[1] || 46) + 14]; case 'headstone': return [14, 8, 20]; case 'fishboat': return [80, 28, 40]; case 'netRack': return [a[0] || 60, 6, 34]; case 'lobsterPots': return [18, 13, ((a[0] || 0) % 2 + 2) * 8 + 6]; case 'gull': return [16, 8, 14]; case 'crab': return [16, 14, 6]; case 'blowhole': return [a[0] || 64, a[1] || 48, 18]; case 'seaArch': return [a[0] || 150, a[1] || 56, (a[2] || 96) + 6]; case 'shipwreck': return [(a[0] || 220) + 8, (a[1] || 64) + 30, (a[2] || 40) + 40]; case 'driftwood': return [a[0] || 50, 16, 10];
    case 'thatchBar': return [124, 94, 80]; case 'stiltHut': return [(a[0] || 64) + 20, (a[1] || 52) + 22, (a[2] || 22) + 74]; case 'macaw': return a[1] ? [30, 30, 22] : [12, 10, 22]; case 'seaTurtle': return [34, 30, 7]; case 'snorkeler': return [46, 18, 9]; case 'mangrove': return [Math.round(64 * (a[1] || 1)), Math.round(64 * (a[1] || 1)), Math.round(60 * (a[1] || 1))]; case 'redGinger': return [30, 24, 40];
    case 'mapBoard': return [40, 12, 50]; case 'lantern': return [12, 12, 40];
    case 'lumber': return [60, 24, 18]; case 'crates': return [32, 28, 30]; case 'cctv': return [22, 8, (a[0] || 64) + 2]; case 'signal': return [(a[0] || 70) + 10, 14, 92]; case 'spanPole': return [8, 8, SPAN_Z + 6]; case 'bbframe': return [a[0] || 132, 10, (a[1] || 54) + (a[2] || 36) + 6]; case 'cabbages': return [(a[0] || 3) * 18, (a[1] || 3) * 18, 14]; case 'cornRow': return [120, 60, 36]; case 'wheatRow': return [120, 50, 22]; case 'ropeLine': return [a[0] || 60, 6, 20]; case 'silo': return [44, 44, (a[0] || 90) + 22]; case 'craneTower': return [(a[1] || 120) + 40, 30, (a[0] || 200) + 16];
    case 'stsCrane': return [470, 140, 320]; case 'cstack': return [160, 256, 234]; case 'straddle': return [64, 96, 128]; case 'shipSection': return [a[0] === 0 ? 320 : 256, 220, 240]; case 'floodMast': return [30, 12, (a[0] || 140) + 8];
    default: return [24, 24, 24];
  }
}
// an item for a voxel model at (x, y): heading hd, anchored at model point pv (default the centre)
function vitem(key, m, a, x, y, hd = 0, pv = null, extra = null) {
  const [w, d, h] = vdim(m, a), R = Math.ceil(Math.hypot(w, d) / 2) + 2;
  const off = pv ? Math.hypot(pv[0] - w / 2, pv[1] - d / 2) : 0;
  const it = { key, recipe: { t: 'v', m, a, hd, pv }, x, y, ext: [R + off + 2, R + h + off + 4, R + off + 2, R + off + 4] };
  if (extra) Object.assign(it, extra);
  return it;
}

// ---- small custom models ---------------------------------------------------------------------------------
// a stone gate pier: dressed blocks, a moulded cap and an urn on top (the owner's WC433: Crescent Gardens' gate)
function gatePier() {
  const m = new Vox(12, 12, 46), R = (h) => ramp(h, 6, 3);
  const st = m.mat({ ramp: R('#cfc8b8'), k: 3, shade: (x, y, z) => ((z | 0) % 6 === 0 ? -0.6 : 0) }), cap = m.mat({ ramp: R('#e2dccf'), k: 3 }), urn = m.mat({ ramp: R('#bdb4a2'), k: 2.6 });
  m.box(1, 1, 0, 11, 11, 32, st); m.box(0, 0, 32, 12, 12, 35, cap);
  m.box(4, 4, 35, 8, 8, 37, urn);
  m.fill((x, y, z) => { const r = z < 41 ? 2 + (z - 37) * 0.7 : 4.8 - (z - 41) * 0.9, d = Math.hypot(x + 0.5 - 6, y + 0.5 - 6); return d < r ? urn : -1; }, 0, 0, 37, 12, 12, 45);
  return m;
}
function dumpster(col = '#2f6a54') {
  const m = new Vox(32, 18, 20), R = (h) => ramp(h, 6, 3);
  const g = m.mat({ ramp: R(col), k: 3, shade: (x, y, z) => (Math.round(x) % 8 === 0 ? -0.6 : 0) }), lid = m.mat({ ramp: R('#2a2e30'), k: 3 }), w = m.mat({ ramp: MAT.tyre, k: 2 });
  m.box(1, 1, 2, 31, 17, 16, g); for (const x of [4, 26]) m.cyl('y', x, 0, 2, 2, 1, 17, w);
  // (12-30: two lids with a gap and ribs, one not quite shut, the pockets a truck lifts it by, a pale label)
  const rb = m.mat({ ramp: R('#3a4044'), k: 3, shade: (x) => (Math.floor(x / 2) % 3 === 0 ? -1 : 0.3) }), pk = m.mat({ ramp: R('#16181c'), k: 2 }), lb = m.mat({ ramp: R('#e4e0d4'), k: 3 });
  m.box(0, 0, 16, 32, 18, 17, lid); m.box(0, 0, 17, 15, 18, 18, rb); m.box(17, 0, 17, 32, 18, 19, rb); m.box(0, 0, 17, 32, 2, 19, pk);
  for (const x of [0, 30]) m.box(x, 4, 8, x + 2, 14, 11, pk); m.box(12, 17, 8, 20, 18, 13, lb); m.box(13, 17, 10, 19, 18, 11, pk); m.box(1, 17, 14, 31, 18, 16, g);
  return m;
}
function trashBags(n = 3, seed = 1) {
  const m = new Vox(30, 24, 16), cols = ['#2a2a30', '#3a3a44', '#2e3a2e', '#2a2a30'];
  for (let i = 0; i < n; i++) { const r = mulberry32(seed * 31 + i); const mt = m.mat({ ramp: ramp(cols[i % 4], 6, 3), k: 3 }); m.ell(8 + r() * 14, 7 + r() * 10, 6, 6 + r() * 2, 5 + r() * 2, 5 + r() * 3, mt); }
  return m;
}
function pallets(seed = 1, n = 1) {
  const m = new Vox(28, 24, 6 + 6 * n), w = m.mat({ ramp: ramp('#a8865a', 6, 3), k: 3, shade: (x) => (Math.round(x) % 5 === 0 ? -0.8 : 0) });
  for (let i = 0; i < n; i++) { const z = i * 6; m.box(1, 2, z, 27, 22, z + 1, w); for (const y of [2, 11, 20]) m.box(1, y, z + 1, 27, y + 2, z + 4, w); m.box(1, 2, z + 4, 27, 22, z + 5, w); }
  return m;
}
function gravelPile(seed = 1) {
  const m = new Vox(40, 32, 14), mats = ['#9c968a', '#8a847a', '#b0aa9e', '#7a746a'].map((c) => m.mat({ ramp: ramp(c, 6, 3), k: 3 }));
  m.fill((x, y, z) => { const d = Math.hypot((x - 20) / 18, (y - 16) / 13); return d < 1 && z < 12 * (1 - d) ** 1.2 + 1 ? mats[Math.floor(hash(x | 0, (y | 0) + z * 7, seed) * 4)] : -1; });
  return m;
}
function rubblePile(seed = 1) {
  const m = new Vox(40, 32, 14), mats = ['#9a8a7a', '#8e4a3c', '#b8b2a6', '#6a645a'].map((c) => m.mat({ ramp: ramp(c, 6, 3), k: 3 }));
  m.fill((x, y, z) => { const d = Math.hypot((x - 20) / 17, (y - 16) / 13), b = hash(Math.floor(x / 4), Math.floor(y / 4), seed); return d < 1 && z < (9 + b * 5) * (1 - d * 0.8) ? mats[Math.floor(b * 4)] : -1; });
  return m;
}
function trashPile(seed = 1) {
  const m = new Vox(38, 28, 16), mats = ['#2a2a30', '#c8b896', '#8a6a4a', '#3a5a3a', '#d8d4cc', '#5a4a6a'].map((c) => m.mat({ ramp: ramp(c, 6, 3), k: 3 }));
  m.fill((x, y, z) => { const d = Math.hypot((x - 19) / 17, (y - 14) / 12), b = hash(Math.floor(x / 3), Math.floor(y / 3), seed + Math.floor(z / 4)); return d < 1 && z < (8 + b * 7) * (1 - d * 0.7) ? mats[Math.floor(b * 6)] : -1; });
  return m;
}
function pipeStack(seed = 1) {
  const m = new Vox(48, 24, 16), p = m.mat({ ramp: ramp(seed % 2 ? '#8a5a3a' : '#7a8a94', 6, 3), k: 3 }), hole = m.mat({ ramp: ramp('#2a2a30', 5, 2), k: 1 });
  for (const [y, z] of [[5, 4], [12, 4], [19, 4], [8.5, 10.5], [15.5, 10.5]]) m.cyl('x', 0, y, z, 3.5, 1, 47, p, 2, hole);
  return m;
}
function lumberStack(seed = 1, planks = 0) {
  const m = new Vox(60, 24, 18), w = m.mat({ ramp: ramp(planks ? '#b89a6a' : '#c8a070', 6, 3), k: 3, shade: (x, y, z) => (Math.round(z) % 4 === 0 || Math.round(y) % 6 === 0 ? -0.7 : 0) }), s = m.mat({ ramp: MAT.woodDark, k: 2 });
  for (const x of [6, 30, 52]) m.box(x, 2, 0, x + 3, 22, 3, s);
  m.box(1, 2, 3, 59, 22, 11 + (seed % 3) * 2, w);
  return m;
}
function crateStack(seed = 1) {
  const m = new Vox(32, 28, 30), cols = ['#a0703c', '#8a6a42', '#b08048'];
  const c = (i) => m.mat({ ramp: ramp(cols[i % 3], 6, 3), k: 3, shade: (x, y, z) => (Math.round(z) % 7 === 0 || Math.round(x) % 7 === 0 ? -0.6 : 0) });
  m.box(1, 1, 0, 15, 15, 14, c(0)); m.box(16, 3, 0, 30, 17, 14, c(1)); m.box(8, 12, 0, 22, 26, 14, c(2)); if (seed % 2) m.box(4, 4, 14, 18, 18, 28, c(1));
  return m;
}
// a raked gravel garden: an oval of pale gravel raked in rings round three stones (the gardens, concept N6)
function makeZen() {
  const w = 128, h = 84, G = new GBuf(w, h + 30); G.ax = w / 2; G.ay = h / 2 + 30;
  const stones = [[-28, -6, 9], [18, 4, 12], [36, -14, 6]];
  GD.rakedGravel(G, (x, y) => ((x - w / 2) / (w / 2 - 2)) ** 2 + ((y - G.ay) / (h / 2 - 2)) ** 2 <= 1, stones.map(([dx, dy, r]) => [w / 2 + dx, G.ay + dy, r]), { seed: 5 });
  for (const [dx, dy, r] of stones) zPut(G, rockLump(dx + 40, r * 2, 'granite', { moss: 0.3 }), w / 2 + dx, G.ay + dy, 0);
  return G;
}
// a tiki torch: a bamboo pole, a woven cup and a flame (the beach bonfire, concept N11)
function tikiTorch() {
  const m = new Vox(8, 8, 48), bam = m.mat({ ramp: ramp('#b8945a', 6, 3), k: 3, flag: F_THIN, shade: (x, y, z) => (Math.round(z) % 9 === 0 ? -0.9 : 0) });
  const cup = m.mat({ ramp: ramp('#7a5a34', 6, 3), k: 3, flag: F_THIN }), fl = m.mat({ ramp: ramp('#f8a030', 5, 3), k: 4, emi: [255, 150, 50, 255], flag: F_NOCAST });
  m.box(3, 3, 0, 5, 5, 38, bam); m.box(2, 2, 37, 6, 6, 42, cup);
  m.fill((x, y, z) => (Math.hypot(x - 4, y - 4) < 2.2 - (z - 42) * 0.3 ? fl : -1), 1, 1, 42, 7, 7, 48);
  return m;
}
// a desert road's delineator (world3-roadside.js): a white post, a red reflector near its top
function delineatorPost() { const m = new Vox(4, 4, 28), w = m.mat({ ramp: ramp('#ecebe6', 6, 3), k: 3, flag: F_THIN }), r = m.mat({ ramp: ramp('#d02a1e', 5, 2), k: 2, emi: [255, 60, 40, 60] }); m.box(0.5, 0.5, 0, 3.5, 3.5, 27, w); m.box(0.5, 0.5, 19, 3.5, 3.5, 24, r); return m; }
function woodPost(h = 46) { const m = new Vox(6, 6, h + 2), w = m.mat({ ramp: ramp('#7a5434', 6, 3), k: 3, flag: F_THIN }); m.box(1, 1, 0, 5, 5, h, w); m.box(0, 0, h - 2, 6, 6, h, w); return m; }
// lights strung between two points h px up (tx, ty: the far end, px) - the owner, 11-16: "more like bistro lights than
// Christmas lights ... like the red lanterns in the concepts ... a little slack in the line". r.k: 0 bistro bulbs, 1 red
// paper lanterns (concept WC422), 2 a bare cable; r.s: the sag at the middle (px: shared/festoon.js festoonSag, 8-12% of
// the span); r.e: what each end is made fast to - bit 0 / 1 a post of its own at the near / far end (an iron pole from
// the ground up past the line, a finial on top, the line's hook), bit 2 / 3 a bracket on a wall there (anything else -
// a tree, a lamp post, a stall's frame - is drawn by itself). The slack is drawn in the view: the line drops on screen
// as it sags, and a run going up the screen (whose drop would fall along itself) bows a little to one side instead.
const WASH = [[220, 70, 70], [70, 120, 200], [240, 236, 226], [240, 200, 70], [90, 170, 110], [200, 110, 180]];   // (the cloth on a washing line: facadedress.js's between the windows)
function makeFestoon(r) {
  const { tx, ty, h } = r, k = r.k || 0, e = r.e || 0, len = Math.hypot(tx, ty) || 1;
  const sag = r.s ?? Math.round(len * 0.1), bow = Math.round(sag * 0.9 * Math.abs(ty) / len) * (r.b ? -1 : 1), bw = Math.abs(bow);
  const G = new GBuf(Math.abs(tx) + 28 + bw * 2, Math.abs(ty) + h + 34); G.ax = Math.max(0, -tx) + 14 + bw; G.ay = Math.max(0, -ty) + h + 20;
  const P = (x, y, z, c, em = null) => { const px = Math.round(G.ax + x), py = Math.round(G.ay + y - z); if (G.inside(px, py)) G.put(px, py, c, [0, 0.3, 0.95], z, em, F_NOCAST); };
  // a point along the line (t 0..1): where it hangs
  const at = (t) => { const u = 4 * t * (1 - t); return [tx * t + bow * u, ty * t, h - sag * u]; };
  // the posts and the brackets
  for (const [bit, x, y] of [[1, 0, 0], [2, tx, ty]]) {
    if (e & bit) {
      for (let z = 0; z <= h + 4; z++) { P(x, y, z, [38, 40, 46]); P(x + 1, y, z, z % 13 === 0 ? [56, 58, 66] : [70, 74, 84]); }
      P(x - 1, y, 1, [34, 34, 40]); P(x + 2, y, 1, [34, 34, 40]); P(x - 1, y, 0, [30, 30, 36]); P(x + 2, y, 0, [30, 30, 36]);
      P(x, y, h + 5, [92, 96, 106]); P(x + 1, y, h + 5, [110, 114, 124]); P(x, y, h + 6, [120, 124, 132]);   // (the finial)
      P(x - 1, y, h, [60, 62, 70]); P(x + 2, y, h, [60, 62, 70]);   // (the hook the line hangs from)
    }
    if (e & (bit << 2)) for (let i = 0; i < 4; i++) { P(x + (i - 1), y, h + 3, [58, 60, 68]); P(x, y, h + i, [70, 72, 80]); P(x + 1, y, h + i, [52, 54, 60]); }
  }
  // the line: a dark wire (a bare cable a shade heavier)
  const wcol = k === 2 ? [26, 24, 30] : [32, 28, 28], N = Math.ceil(len * 1.4 + sag * 2) + 2;
  for (let i = 0; i <= N; i++) {
    const [X, Y, Z] = at(i / N), px = Math.round(G.ax + X), py = Math.round(G.ay + Y - Z);
    if (!G.inside(px, py)) continue;
    const q = py * G.w + px;
    if (G.col[q * 4 + 3] && G.z[q] > Z + 2) continue;
    G.put(px, py, wcol, [0, 0.3, 0.95], Z, null, F_NOCAST);
  }
  if (k === 2) return G;
  if (k === 3) {
    // washing on the line (D4's courtyard between the walk-ups): shirts, a sheet, trousers, towels pegged along it -
    // what hangs where fixed by the run, a gap left here and there
    const n3 = Math.max(2, Math.round(len / 13)), peg = [176, 146, 96], sd = Math.abs(tx) * 7 + Math.abs(ty) * 13 + h;
    const dk = (c, f = 0.72) => [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f)];
    for (let i = 1; i < n3; i++) {
      const [X, Y, Z] = at(i / n3), x = Math.round(X), y = Math.round(Y), z = Math.round(Z) - 1, hq = hash(i, sd, 17);
      if (hq < 0.16) continue;
      const col = WASH[Math.floor(hash(i, sd, 5) * WASH.length) % WASH.length], kind = hq < 0.44 ? 0 : hq < 0.62 ? 1 : hq < 0.82 ? 2 : 3;
      if (kind === 0) {          // a shirt: the body, the sleeves out at its shoulders
        for (let r = 0; r < 8; r++) for (let dx = -3; dx <= 3; dx++) P(x + dx, y, z - r, r === 7 ? dk(col) : dx === 3 ? dk(col, 0.86) : col);
        for (let r = 0; r < 3; r++) for (const dx of [-5, -4, 4, 5]) P(x + dx, y, z - r - (Math.abs(dx) === 5 ? 1 : 0), dk(col, 0.86));
        P(x - 3, y, z + 1, peg); P(x + 3, y, z + 1, peg);
      } else if (kind === 1) {   // a sheet: wide and pale, a fold down it
        const c = hash(i, sd, 9) < 0.6 ? [238, 234, 224] : [214, 226, 236];
        for (let r = 0; r < 11; r++) for (let dx = -5; dx <= 5; dx++) P(x + dx, y, z - r, r === 10 ? dk(c, 0.8) : dx === 1 || dx === -3 ? dk(c, 0.92) : c);
        P(x - 5, y, z + 1, peg); P(x, y, z + 1, peg); P(x + 5, y, z + 1, peg);
      } else if (kind === 2) {   // trousers by the waist: two legs
        const c = hash(i, sd, 11) < 0.6 ? [70, 100, 160] : [60, 60, 70];
        for (let dx = -3; dx <= 3; dx++) { P(x + dx, y, z, c); P(x + dx, y, z - 1, c); }
        for (let r = 2; r < 10; r++) for (const dx of [-3, -2, -1, 1, 2, 3]) P(x + dx, y, z - r, r === 9 ? dk(c) : Math.abs(dx) === 1 ? dk(c, 0.86) : c);
        P(x - 3, y, z + 1, peg); P(x + 3, y, z + 1, peg);
      } else {                   // a towel: two stripes across it
        for (let r = 0; r < 9; r++) for (let dx = -2; dx <= 2; dx++) P(x + dx, y, z - r, r === 2 || r === 6 ? [240, 236, 226] : r === 8 ? dk(col) : col);
        P(x - 2, y, z + 1, peg); P(x + 2, y, z + 1, peg);
      }
    }
    return G;
  }
  const gap = k === 1 ? FESTOON.LANTERN_GAP : FESTOON.BULB_GAP, n = Math.max(2, Math.round(len / gap));
  for (let i = 1; i < n; i++) {
    const [X, Y, Z] = at(i / n), x = Math.round(X), y = Math.round(Y), z = Math.round(Z);
    if (k === 1) {
      // a red paper lantern (WC422): a short cord, a black-rimmed gold cap, the round red body 11 wide and 12 tall with
      // darker ribs across it and its sides in shade, a gold cap under it and a short red tassel - lit within after dark
      const red = [204, 36, 30], shade = [146, 22, 24], rib = [120, 16, 20], lite = [236, 78, 50], gold = [216, 164, 58], blk = [34, 26, 22];
      const glow = (a, c = [255, 92, 44]) => [c[0], c[1], c[2], a];
      P(x, y, z - 1, blk); P(x, y, z - 2, blk);
      for (let dx = -2; dx <= 2; dx++) P(x + dx, y, z - 3, blk);
      for (let dx = -3; dx <= 3; dx++) P(x + dx, y, z - 4, gold, [255, 180, 80, 60]);
      const W = [3, 4, 5, 5, 5, 5, 5, 5, 5, 5, 4, 3];
      for (let row = 0; row < W.length; row++) {
        const zz = z - 5 - row, hw = W[row];
        for (let dx = -hw; dx <= hw; dx++) {
          const edge = Math.abs(dx) >= hw - (row > 1 && row < 10 ? 0 : 0), ribbed = row === 3 || row === 6 || row === 9, core = Math.abs(dx) <= 2 && row >= 3 && row <= 8;
          const c = ribbed ? rib : edge ? shade : (dx === -3 || dx === -2) && row > 0 && row < 6 ? lite : red;
          P(x + dx, y, zz, c, core && !ribbed ? glow(255, [255, 150, 70]) : glow(edge || ribbed ? 140 : 225));
        }
      }
      for (let dx = -3; dx <= 3; dx++) P(x + dx, y, z - 17, gold, [255, 180, 80, 60]);
      for (let dx = -2; dx <= 2; dx++) P(x + dx, y, z - 18, blk);
      P(x, y, z - 19, [200, 44, 34]); P(x, y, z - 20, [176, 34, 30]); P(x - 1, y, z - 21, [150, 28, 26]); P(x + 1, y, z - 21, [150, 28, 26]);   // (the tassel)
    } else {
      // a bistro bulb: a dark socket on the wire, a round glass bulb 4 wide and 5 tall hanging under it, warm cream glass by
      // day with an amber rim and a pale highlight, a warm glow after dark
      const glass = [246, 228, 176], hi = [255, 250, 230], tip = [186, 146, 84], sock = [26, 24, 24];   // (warm glass with an amber rim: reads on pale paving by day)
      const glow = (a) => [255, 198, 116, a];
      P(x, y, z - 1, sock); P(x + 1, y, z - 1, sock); P(x, y, z - 2, sock); P(x + 1, y, z - 2, sock);
      for (let r = 0; r < 4; r++) for (let dx = -1; dx <= 2; dx++) { const ed = dx === -1 || dx === 2; P(x + dx, y, z - 3 - r, r < 2 && dx === 0 ? hi : ed ? tip : glass, glow(ed ? 180 : 255)); }
      P(x, y, z - 7, tip, glow(200)); P(x + 1, y, z - 7, tip, glow(200));
    }
  }
  return G;
}
// Fairy lights wound up a palm's trunk (SC4-B, the owner 11-14: "the lights don't act like lanterns, they just look like
// random lights strung around" - a light belongs to something): a fine wire spiralling from a hand's height up to the
// crownshaft, warm bulbs along it every few px, only the turns on the camera's side (the trunk hides the rest). Drawn
// over the palm (the item sits 1 px south of it); h: the trunk's height, w: the spiral's half width (px)
function makePalmLights(r) {
  const h = r.h, w = r.w, G = new GBuf(w * 2 + 22, h + 16); G.ax = w + 11; G.ay = h + 8;
  const P = (x, y, z, c, em) => { const px = Math.round(G.ax + x), py = Math.round(G.ay - 1 + y - z); if (G.inside(px, py)) G.put(px, py, c, [0, 0.3, 0.95], z, em, F_NOCAST); };
  const cols = [[255, 214, 140], [255, 190, 110], [255, 232, 170]];
  const bulb = (X, Y, z, i) => { const c = cols[i % 3], e = [c[0], c[1], c[2], 255]; P(X, Y, z, c, e); P(X + 1, Y, z, c, e); P(X, Y, z + 1, c, e); P(X + 1, Y, z + 1, c, e); };
  let n = 0;
  for (let z = 8; z < h; z += 0.5) {
    const ph = (z / 7) * TAU, cx = Math.cos(ph), sy = Math.sin(ph), wz = w * (1 - (z / h) * 0.2);
    if (sy < -0.1) continue;   // (behind the trunk)
    const X = cx * wz - 0.5, Y = sy * wz * 0.4 + 0.5;
    P(X, Y, z, [44, 40, 36], null);
    if (Math.round(z * 2) % 5 === 0) bulb(X, Y, z, n++);
  }
  // (strands looped round the crownshaft's foot: a ring of bulbs under the fronds)
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU, sy = Math.sin(a); if (sy < -0.2) continue; bulb(Math.cos(a) * (w + 5) - 0.5, sy * (w + 5) * 0.4 + 0.5, h + 1 - (k % 2), k); }
  return G;
}
// a beach towel laid on the sand
function makeTowel(r) {
  const w = 18, h = 34, G = new GBuf(w, h); G.ax = w / 2; G.ay = h / 2;
  const a = [[216, 70, 60], [60, 120, 200], [240, 190, 60], [60, 160, 110]][(r.v || 0) % 4], b = [244, 240, 228];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) G.put(x, y, Math.floor(y / 5) % 2 ? a : b, [0, 0, 1], 1, null, F_GROUND);
  return G;
}
// a picnic blanket: red (or blue) gingham with a fringe, flat on the grass
function makeBlanket(r) {
  const w = 44, h = 34, G = new GBuf(w, h); G.ax = w / 2; G.ay = h / 2;
  const c = [[200, 50, 50], [50, 90, 170]][(r.v || 0) % 2], white = [244, 240, 230], mid = c.map((v, k) => Math.round((v + white[k]) / 2));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fringe = x < 2 || x >= w - 2;
    if (fringe && (y % 2)) continue;
    const a = Math.floor(x / 5) % 2, b = Math.floor(y / 5) % 2;
    G.put(x, y, fringe ? white : a && b ? c : a || b ? mid : white, [0, 0, 1], 1, null, F_GROUND);
  }
  return G;
}
// the skate spot's slab (Midtown, by the El): smooth troweled concrete in saw-cut squares, scuffed with wheel and wax
// marks, a crack or two, an old oil stain - flat on the ground, anchored at its north edge's middle like a court
function makeSkatePad(r) {
  const w = r.w, d = r.d, G = new GBuf(w, d); G.ax = Math.round(w / 2); G.ay = 0;
  const C = ramp('#b4b0a6', 7, 3);
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    let t = 0.55 + (vnoise(x, y, 40, 81) - 0.5) * 0.16 + (hash(x >> 1, y >> 1, 82) - 0.5) * 0.06;
    if (x % 96 < 2 || y % 96 < 2) t -= 0.28;                                                              // the joints
    if (Math.abs(Math.sin(x * 0.05 + y * 0.013 + vnoise(x, y, 18, 83) * 5)) < 0.05 && hash(x >> 4, y >> 4, 84) > 0.55) t -= 0.12;   // wheel marks
    if (Math.abs(Math.sin((x * 0.09 - y * 0.05) + vnoise(x, y, 27, 85) * 6)) < 0.025 && hash(x >> 3, y >> 3, 86) > 0.7) t -= 0.3;   // cracks
    if (vnoise(x, y, 60, 87) > 0.8) t -= 0.14;                                                             // a stain
    G.put(x, y, C[Math.max(0, Math.min(C.length - 1, Math.round(t * (C.length - 1) + bayer(x, y) * 0.6)))], [0, 0, 1], 0, null, F_GROUND);
  }
  return G;
}
function makeCourt(r) {
  if (r.k === 'tennis') return makeTennisCourt(r);
  if (r.k === 'carpet') return makeCarpet(r);
  const w = r.w, d = r.d, G = new GBuf(w, d); G.ax = Math.round(w / 2); G.ay = 0;
  const BLUE = ramp(r.c1 || '#3a5a8a', 6, 3), RED = ramp(r.c2 || '#9a3a32', 6, 3), WHITE = ramp('#ecebe4', 5, 3), cx = w / 2;
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const dx = x + 0.5 - cx, keyW = w * 0.2, inKey = Math.abs(dx) < keyW && y < d * 0.42;
    let R = inKey ? RED : BLUE, t = 0.5 + (hash(x >> 2, y >> 2, 71) - 0.5) * 0.18 + (hash(x, y, 72) > 0.93 ? -0.18 : 0);
    // worn patches and cracks
    if (vnoise(x, y, 23, 73) > 0.72) t -= 0.12;
    const crack = Math.abs(Math.sin((x * 0.11 + y * 0.07) + vnoise(x, y, 31, 74) * 6)) < 0.03 && hash(x >> 3, y >> 3, 75) > 0.6;
    if (crack) t -= 0.3;
    // the lines (2 px wide)
    const L = 2, onLine =
      x < L || x >= w - L || y < L || y >= d - L ||                                                  // sidelines, baseline, half-court
      (Math.abs(Math.abs(dx) - keyW) < L / 2 + 0.5 && y < d * 0.42) || (Math.abs(y - d * 0.42) < L / 2 + 0.5 && Math.abs(dx) < keyW) ||   // the key
      Math.abs(Math.hypot(dx, y - d * 0.42) - keyW * 0.95) < L / 2 + 0.3 && y > d * 0.42 ||        // the free-throw circle
      (Math.abs(Math.hypot(dx, (y - 6) * 1.0) - w * 0.42) < L / 2 + 0.3 && y > 6) ||                 // the three-point arc
      Math.abs(Math.hypot(dx, y - d) - w * 0.15) < L / 2 + 0.3;                                       // the centre circle (half of it)
    if (onLine) { R = WHITE; t = 0.62 + (hash(x, y, 76) - 0.5) * 0.2 - (hash(x >> 1, y >> 1, 77) > 0.85 ? 0.25 : 0); }
    G.put(x, y, R[Math.max(0, Math.min(R.length - 1, Math.round(t * (R.length - 1) + bayer(x, y) * 0.6)))], [0, 0, 1], 0, null, F_GROUND);
  }
  return G;
}
// A tennis court (Greenfield Park's two: WC418 and WC424): the run-off round it (c2: its own colour, or the court's), the
// doubles and singles lines, the service boxes, the surface in long streaks and scuffed along the baselines
function makeTennisCourt(r) {
  const w = r.w, d = r.d, G = new GBuf(w, d); G.ax = Math.round(w / 2); G.ay = 0;
  const C = ramp(r.c1 || '#b8603a', 6, 3), C2 = r.c2 ? ramp(r.c2, 6, 3) : C, WHITE = ramp('#f0ece2', 5, 3), cx = w / 2, mx = Math.round(w * 0.1), my = Math.round(d * 0.08);
  const sx = (w - 2 * mx) * 0.125, sv = (d - 2 * my) * 0.269, L = 2;
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const ix = x - mx, iy = y - my, cw = w - 2 * mx, chh = d - 2 * my, inside = ix >= 0 && iy >= 0 && ix < cw && iy < chh, dn = Math.abs(y + 0.5 - d / 2);
    let t = 0.52 + (vnoise(x * 0.25, y * 3, 9, 81) - 0.5) * 0.16 + (hash(x, y, 82) - 0.5) * 0.08;
    if (inside && (iy < 6 || iy > chh - 6) && Math.abs(ix - cw / 2) < cw * 0.3) t -= 0.1 * vnoise(x, y, 5, 83);   // (scuffed behind the baselines)
    const onLine = inside && (ix < L || ix >= cw - L || iy < L || iy >= chh - L || Math.abs(ix - sx) < L / 2 + 0.5 || Math.abs(ix - (cw - sx)) < L / 2 + 0.5 ||
      (Math.abs(dn - sv) < L / 2 + 0.5 && ix > sx && ix < cw - sx) || (Math.abs(x + 0.5 - cx) < L / 2 + 0.3 && dn < sv));
    const R = onLine ? WHITE : inside ? C : C2;
    if (onLine) t = 0.6 + (hash(x, y, 84) - 0.5) * 0.16;
    G.put(x, y, R[Math.max(0, Math.min(R.length - 1, Math.round(t * (R.length - 1) + bayer(x, y) * 0.6)))], [0, 0, 1], 0, null, F_GROUND);
  }
  return G;
}
function makeStoneBridge(r) {
  const m = WT.stoneBridge(r.len, r.roadW, r.faceH, 2, { seed: 23, under: true });
  const G = vrender(m, r.hd || 0), fh = r.faceH;
  for (let i = 0; i < G.w * G.h; i++) {
    if (!G.col[i * 4 + 3]) continue;
    const z = G.z[i];
    if (z >= fh - 2 && z < fh + 1 && G.nrm[i * 4 + 2] > 230) { G.col[i * 4 + 3] = 0; continue; }   // the deck's top: gone
    G.z[i] = Math.max(0, z - fh);
  }
  G.ay -= fh;   // (the anchor: the road's centre line)
  return G;
}
// a creek bridge's rail: a stone kerb with timber posts and two rails (Redwood Creek, concepts N1-C/D)
function creekRail(len = 200) {
  const m = new Vox(len, 10, 26), st = m.mat({ ramp: ramp('#8e877a', 6, 3), k: 3, shade: (x, y, z) => ((Math.round(x) % 14 === 0 || Math.round(z) === 5) ? -0.8 : 0) + (hash(Math.round(x / 3), Math.round(z), 11) - 0.5) * 0.6 });
  const moss = m.mat({ ramp: ramp('#5a7a34', 6, 3), k: 3, flag: F_LEAF }), wd = m.mat({ ramp: ramp('#7a5434', 6, 3), k: 3, shade: (x) => (hash(Math.round(x), 2, 7) - 0.5) * 0.6 });
  m.box(0, 1, 0, len, 9, 10, st);
  for (let x = 2; x < len; x += 9) if (hash(x, 3, 5) > 0.55) m.box(x, 1, 9, x + 3 + hash(x, 4, 5) * 4, 9, 11, moss);
  for (let x = 6; x < len - 2; x += 30) m.box(x, 3, 10, x + 4, 7, 26, wd);
  m.box(2, 4, 17, len - 2, 6, 19, wd); m.box(2, 4, 23, len - 2, 6, 25, wd);
  return m;
}
function wheelStop() { const m = new Vox(26, 6, 4), c = m.mat({ ramp: ramp('#c8c4ba', 6, 3), k: 3 }), y = m.mat({ ramp: ramp('#e0b030', 6, 3), k: 3 }); m.box(1, 1, 0, 25, 5, 3, c); m.box(4, 1, 3, 8, 5, 4, y); m.box(18, 1, 3, 22, 5, 4, y); return m; }
function speakerPost() { const m = new Vox(10, 10, 22), p = m.mat({ ramp: MAT.metalDark, k: 2, flag: F_THIN }), b = m.mat({ ramp: ramp('#5a5e66', 6, 3), k: 3, flag: F_THIN }); m.box(4, 4, 0, 6, 6, 16, p); m.box(1, 3, 13, 9, 7, 21, b); return m; }
// The Neon Strip's pieces carried from `neon2` (the owner, 11-30; WC421): the covered arcade's rib - an arch over the walk
// with a neon tube along it (v: cyan or pink); set every two tiles it reads as a lit vault and leaves the walk in view -
// and a hotel's rooftop pool, lit turquoise.
function arcRib(w = 160, v = 0) {
  const m = new Vox(w, 8, 106), st = m.mat({ ramp: ramp('#26222e', 6, 3), k: 3 }), tube = m.mat({ ramp: ramp(v ? '#ff60c8' : '#60e0ff', 5, 2), k: 4, emi: v ? [255, 90, 210, 255] : [90, 230, 255, 255], flag: F_NOCAST });
  const glass = m.mat({ ramp: ramp('#6a7ab8', 5, 2), k: 2, flag: F_GLASS, emi: v ? [255, 120, 220, 60] : [120, 220, 255, 60] });
  for (const x0 of [0, w - 6]) m.box(x0, 1, 0, x0 + 6, 7, 66, st);
  for (let x = 0; x < w; x++) { const q = (x + 0.5 - w / 2) / (w / 2), z = 64 + Math.round(38 * Math.sqrt(Math.max(0, 1 - q * q))); m.box(x, 2, z - 5, x + 1, 7, z, st); m.box(x, 1, z - 3, x + 1, 2, z - 1, tube); if (Math.abs(q) < 0.8) m.box(x, 4, z, x + 1, 6, z + 2, glass); }
  return m;
}
function roofPool() {
  const m = new Vox(96, 60, 10), rim = m.mat({ ramp: ramp('#e6e0d4', 6, 3), k: 3 }), tile = m.mat({ ramp: ramp('#2a8ab8', 5, 3), k: 3 });
  const wat = m.mat({ ramp: ramp('#38c0d8', 5, 3), k: 3, emi: [70, 220, 255, 70], flag: F_WATER | F_NOCAST, shade: (x, y) => (hash(Math.round(x / 3), Math.round(y / 2), 7) > 0.86 ? 1.5 : 0) });
  m.fill((x, y, z) => (x < 4 || y < 4 || x >= 92 || y >= 56 ? (z < 8 ? rim : -1) : z < 5 ? tile : z < 7 ? wat : -1), 0, 0, 0, 96, 60, 8);
  return m;
}
// The video billboard (WC421's giant screen): a palm-beach sunset - the sky from violet to orange, a striped sun on the
// sea, its light down the water, two palms black against it - lit from within, on legs. A still (the bake's).
function vidFace(w, h) {
  const F = new GBuf(w, h), aw = w >> 1, ah = h >> 1, hz = Math.round(ah * 0.62), sx = aw / 2, sr = Math.round(ah * 0.3);
  const mix = (a, b, t) => a.map((q, i) => Math.round(q + (b[i] - q) * t));
  const art = (x, y) => {
    if (x < 2 || y < 2 || x >= aw - 2 || y >= ah - 2) return [[24, 22, 30], 0];
    const t = y / hz, sky = t < 0.5 ? mix([52, 18, 98], [214, 58, 160], t * 2) : mix([214, 58, 160], [255, 150, 70], (t - 0.5) * 2);
    for (const [px, lean, sd] of [[aw * 0.16, 0.22, 1], [aw * 0.86, -0.18, -1]]) {   // (the palms: a leaning trunk and its fronds, left and right)
      const ty = y - ah * 0.22, tx = px + lean * (ah - y), hx = px + lean * ah * 0.76;
      if (y > ah * 0.24 && Math.abs(x - tx) < 1.3 + (y / ah) * 1.2) return [[22, 10, 34], 120];
      for (let k = 0; k < 6; k++) { const a = -2.9 + k * 0.62 + sd * 0.1, d = Math.hypot(x - hx, ty), ax = Math.cos(a), ay = Math.sin(a) * 0.55 + d * 0.012, u = (x - hx) * ax + ty * ay; if (u > 0 && u < ah * 0.26 && Math.abs((x - hx) * ay - ty * ax) < 1.1 + u * 0.05) return [[22, 10, 34], 120]; }
    }
    const ds = Math.hypot(x - sx, y - hz);
    if (y < hz) { if (ds < sr && !(y > hz - sr * 0.55 && (hz - y) % 4 < 1)) return [mix([255, 236, 120], [255, 90, 140], (y - (hz - sr)) / sr), 230]; return [sky, 170]; }
    const ref = Math.abs(x - sx) < sr * (1 - (y - hz) / (ah - hz) * 0.4) && (y + (x >> 2)) % 3 === 0;
    return [ref ? [255, 170, 120] : mix([70, 30, 110], [24, 16, 60], (y - hz) / (ah - hz)), ref ? 210 : 120];
  };
  for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) { const [c, e] = art(x, y); for (let q = 0; q < 4; q++) F.put(x * 2 + (q & 1), y * 2 + (q >> 1), c, [0, 1, 0.1], 0, e ? [c[0], c[1], c[2], e] : null, 0); }
  return F;
}
function makeVid(r) {
  const w = r.w || 320, h = r.h || 150, z = r.z || 0, S = upright(vidFace(w, h), z);
  const leg = memo('vidleg:' + z, () => { const m = new Vox(6, 6, z + 4), p = m.mat({ ramp: MAT.metalDark, k: 2 }); m.box(1, 1, 0, 5, 5, z + 4, p); return voxSprite(m); });
  return group([[S, 0, 0, 0], [leg, -Math.round(w * 0.3), -1, 0], [leg, Math.round(w * 0.3), -1, 0]]);
}
function marquee() {
  const m = new Vox(84, 10, 80), p = m.mat({ ramp: ramp('#2a2c34', 6, 3), k: 3 }), face = m.mat({ ramp: ramp('#e8e0c8', 6, 3), k: 4, emi: [255, 236, 190, 160], shade: (x, y, z) => ((Math.round(x) % 6 < 4 && z > 50 && z < 54) || (Math.round(x) % 5 < 3 && z > 40 && z < 44) ? -3 : 0) });
  const bulbs = m.mat({ ramp: ramp('#ffd070', 5, 3), k: 4, emi: [255, 210, 110, 255], flag: F_NOCAST });
  for (const x of [10, 72]) m.box(x, 4, 0, x + 3, 7, 70, p);
  m.box(2, 3, 34, 82, 8, 64, face); for (let x = 2; x < 82; x += 4) { m.box(x, 2, 64, x + 2, 3, 66, bulbs); m.box(x, 2, 32, x + 2, 3, 34, bulbs); }
  m.box(0, 3, 64, 84, 9, 70, p);
  return m;
}
// A casino's entrance (the owner, 11-29: "The entrance to these casino resorts should just look like fancy entrances";
// concept WC216: a lit portal standing out from each resort's south face, a red carpet out from its doors). The
// entrance is one piece - it stands where a hotel's cloth canopy stood (hotelFronts leaves that out for a building
// with art.portal), open between its columns so the doors show through, the resort's name on its fascia (the prop's
// p.name: coverSign). W wide, a tile deep. style 0: the palace's - paired cream columns, a gold-corniced entablature,
// a sunburst arch over it; 1: the pavilion's - gold posts, a red tiled roof in tiers, lanterns at its eaves; 2: the
// glass towers' - two pylons, a dark fascia between lines of light, a fan of glass over it; 3: the adobe lodge's;
// 4: a picture house's marquee (The Grand Theater's).
export const GUARD_POLE = [17.5, -28.5];   // a lifeguard tower's flag pole, from its middle (props-road.js lifeguardTower: 46 x 70, the pole at 40.5, 6.5)
export const PORTAL = { d: 30, fascia: 47, w: 176, min: 120, max: 208 };
function casinoPortal(style = 0, W = PORTAL.w) {
  const D = PORTAL.d, FZ = PORTAL.fascia, m = new Vox(W, D, style === 4 ? 132 : 100), c = W / 2;
  const stone = m.mat({ ramp: ramp('#ece0c4', 6, 3), k: 3 }), gold = m.mat({ ramp: ramp('#d8b050', 6, 3), k: 4, emi: [255, 214, 120, 70] });
  const bulbs = m.mat({ ramp: ramp('#ffd070', 5, 3), k: 4, emi: [255, 210, 110, 255], flag: F_NOCAST });
  const glow = m.mat({ ramp: ramp('#fff0c8', 5, 3), k: 4, emi: [255, 232, 170, 210], flag: F_NOCAST });
  if (style === 0) {
    // two pairs of columns on gold bases, gold capitals
    for (const x of [3, 15, W - 23, W - 11]) for (const y of [3, D - 11]) { m.box(x + 1, y + 1, 4, x + 7, y + 7, FZ - 5, stone); m.box(x, y, 0, x + 8, y + 8, 4, gold); m.box(x, y, FZ - 5, x + 8, y + 8, FZ - 1, gold); }
    // the entablature (the name on its face), gold cornices under and over it
    m.box(0, 0, FZ - 1, W, D, FZ + 1, gold); m.box(1, 1, FZ + 1, W - 1, D, FZ + 15, stone); m.box(0, 0, FZ + 15, W, D, FZ + 18, gold);
    // the arch over it: a sunburst in gold and cream under a gold rim, its key a gold ball
    const r = Math.min(W * 0.32, 54), top = FZ + 18;
    m.fill((x, y, z) => { const dx = (x - c) / r, dz = (z - top) / (r * 0.62), q = dx * dx + dz * dz; if (q >= 1 || y < D - 12) return -1; if (q > 0.8) return gold; return Math.round(Math.atan2(dz, dx) * 9 / Math.PI) % 2 ? gold : stone; }, 0, D - 12, top, W, D, Math.min(99, Math.ceil(top + r * 0.62) + 1));
    m.ell(c, D - 6, Math.min(96, top + r * 0.62 + 2), 3.5, 3.5, 3.5, gold);
    for (const x of [6, W - 6]) m.ell(x, D - 6, top + 4, 3.5, 3.5, 4.5, gold);
    for (let x = 4; x < W - 3; x += 5) m.box(x, D - 1, FZ + 15, x + 2, D, FZ + 17, bulbs);
    m.box(26, 4, FZ - 2, W - 26, D - 4, FZ - 1, glow);
  } else if (style === 1) {
    const red = m.mat({ ramp: ramp('#b02a2e', 6, 3), k: 3, shade: (x) => (Math.round(x) % 6 === 0 ? -0.45 : 0) }), lac = m.mat({ ramp: ramp('#7a1c22', 6, 3), k: 3 });
    for (const x of [4, 22, W - 26, W - 8]) for (const y of [4, D - 9]) { m.box(x, y, 0, x + 4, y + 4, FZ - 1, gold); m.box(x - 1, y - 1, 0, x + 5, y + 5, 3, lac); }
    // the beam (the name on its face), then the roof in three tiers, each eave turned up at its ends
    m.box(0, 0, FZ - 1, W, D, FZ + 1, gold); m.box(2, 2, FZ + 1, W - 2, D, FZ + 15, lac); m.box(0, 0, FZ + 15, W, D, FZ + 17, gold);
    for (let k = 0; k < 3; k++) { const in0 = k * W * 0.14, z0 = FZ + 17 + k * 12, dk = D - k * 5; for (let j = 0; j < 9; j++) m.box(in0 - 5 + j * 2.6, 0, z0 + j, W - in0 + 5 - j * 2.6, dk - j * 1.7, z0 + j + 1.4, red); m.box(in0 - 6, dk - 1.5, z0 - 1, W - in0 + 6, dk + 0.5, z0 + 0.8, gold); for (const x of [in0 - 6, W - in0 + 3]) m.box(x, dk - 3, z0, x + 3, dk + 0.5, z0 + 5, gold); }
    m.ell(c, D - 8, FZ + 17 + 3 * 11 + 6, 3.5, 3.5, 5, gold);
    // lanterns under the lowest eave
    for (const x of [8, W * 0.3, W * 0.7, W - 10]) { m.box(x, D - 1, FZ - 10, x + 2, D, FZ - 2, lac); m.box(x - 1, D - 2, FZ - 9, x + 3, D, FZ - 4, bulbs); }
    m.box(28, 4, FZ - 2, W - 28, D - 4, FZ - 1, glow);
  } else if (style === 4) {
    // a picture house's marquee (WC238, WC323): a canopy on two posts, the name between rows of bulbs, a fin
    const red = m.mat({ ramp: ramp('#cc3a3e', 6, 3), k: 4 }), white = m.mat({ ramp: ramp('#f2eee2', 6, 3), k: 3 });
    for (const x of [4, W - 8]) m.box(x, D - 6, 0, x + 4, D - 2, FZ - 1, gold);
    m.box(0, 0, FZ - 1, W, D, FZ + 1, gold); m.box(1, 1, FZ + 1, W - 1, D, FZ + 15, red); m.box(0, 0, FZ + 15, W, D, FZ + 17, gold);
    m.box(3, 3, FZ + 17, W - 3, D - 3, FZ + 18, m.mat({ ramp: ramp('#3a2c30', 6, 3), k: 3 }));
    for (let x = 3; x < W - 2; x += 4) { m.box(x, D - 1, FZ - 1, x + 2, D, FZ + 1, bulbs); m.box(x, D - 1, FZ + 15.5, x + 2, D, FZ + 17.5, bulbs); }
    m.box(6, 3, FZ - 2, W - 6, D - 3, FZ - 1, glow);
    const FIN = [[FZ + 18, FZ + 46, 14], [FZ + 46, FZ + 66, 10], [FZ + 66, FZ + 78, 6]];
    for (const [z0, z1, hw] of FIN) {
      m.box(c - hw, D - 8, z0, c + hw, D, z1, red); m.box(c - hw, D - 8, z1 - 2, c + hw, D, z1, gold);
      for (const sg of [-1, 1]) m.box(c + sg * hw - (sg > 0 ? 2 : 0), D - 8, z0, c + sg * hw + (sg < 0 ? 2 : 0), D, z1, gold);
      m.box(c - 1, D - 1, z0 + 2, c + 1, D, z1 - 3, white);
      for (let z = z0 + 3; z < z1 - 3; z += 5) for (const sg of [-1, 1]) m.box(c + sg * (hw - 1) - 0.8, D - 0.5, z, c + sg * (hw - 1) + 0.8, D + 0.5, z + 1.6, bulbs);
    }
    m.ell(c, D - 4, FZ + 81, 3.4, 3.4, 3.4, gold);
  } else if (style === 3) {
    // the adobe lodge's: two thick piers of plaster, a timber lintel between them (the name on it), the vigas' ends
    // over it, a mission gable with a lantern in its niche
    const adobe = m.mat({ ramp: ramp('#e6d2b0', 6, 3), k: 2 }), wood = m.mat({ ramp: ramp('#6a4a2e', 6, 3), k: 3, shade: (x, y, z) => (Math.round(z) % 5 === 0 ? -0.4 : 0) }), tile = m.mat({ ramp: ramp('#2a8a8a', 6, 3), k: 4 });
    for (const x0 of [0, W - 24]) { m.fill((x, y, z) => { const e = Math.min(x - x0, x0 + 24 - x), top = FZ + 22 - (e < 4 ? (4 - e) * 1.5 : 0); return z < top ? adobe : -1; }, x0, 4, 0, x0 + 24, D, FZ + 24); m.box(x0 + 8, D - 1, 14, x0 + 16, D, 22, tile); m.box(x0 + 10, D - 0.5, FZ - 14, x0 + 14, D + 0, FZ - 6, bulbs); }
    m.box(22, 2, FZ - 1, W - 22, D, FZ + 15, wood);
    for (let x = 28; x < W - 26; x += 9) m.cyl('y', x, 0, FZ + 19.5, 2.4, D - 6, D, wood);
    m.box(22, 6, FZ + 15, W - 22, D - 2, FZ + 17, adobe);
    const r = c - 34, top = FZ + 22;
    m.fill((x, y, z) => { const t = Math.abs(x - c) / r; if (t >= 1 || y < D - 9 || y > D - 2) return -1; const h = 20 * (1 - t * t * t) + (t < 0.3 ? 5 : 0); if (z - top >= h) return -1; return Math.abs(x - c) < 5 && z - top > 6 && z - top < 17 ? (z - top > 9 && z - top < 14 && Math.abs(x - c) < 2.5 ? bulbs : wood) : adobe; }, 0, D - 9, top - 5, W, D, top + 27);
    m.box(22, 6, FZ + 17, W - 22, D - 2, FZ + 22, adobe);
    m.box(28, 4, FZ - 2, W - 28, D - 4, FZ - 1, glow);
  } else {
    const dark = m.mat({ ramp: ramp('#20242e', 6, 3), k: 3 }), steel = m.mat({ ramp: ramp('#c8d0d8', 6, 3), k: 4 }), glass = m.mat({ ramp: ramp('#a8d0e0', 6, 3), k: 4, flag: F_GLASS });
    const lit = m.mat({ ramp: ramp('#d0f4ff', 5, 3), k: 4, emi: [150, 230, 255, 255], flag: F_NOCAST });
    // the pylons either side: dark glass, a line of light up each face
    for (const x of [2, W - 12]) { m.box(x, D - 12, 0, x + 10, D - 2, 90, dark); m.box(x + 4, D - 2, 4, x + 6, D - 1, 88, lit); m.box(x - 1, D - 13, 90, x + 11, D - 1, 93, steel); m.box(x + 2, D - 10, 93, x + 8, D - 4, 96, lit); }
    // the canopy: a dark fascia (the name on it) between lines of light, a lit soffit
    m.box(12, 0, FZ - 1, W - 12, D, FZ + 1, lit); m.box(12, 1, FZ + 1, W - 12, D, FZ + 15, dark); m.box(12, 0, FZ + 15, W - 12, D, FZ + 17, lit);
    m.box(16, 3, FZ - 2, W - 16, D - 3, FZ - 1, glow);
    // over it a fan of glass between steel ribs, a line of light along its rim
    const r = c - 14, top = FZ + 17, rz = Math.min(30, r * 0.4);
    m.fill((x, y, z) => { const dx = (x - c) / r, dz = (z - top) / rz, q = dx * dx + dz * dz; if (q >= 1 || y < D - 8) return -1; if (q > 0.86) return lit; return Math.abs(Math.round(Math.atan2(dz, dx) * 14 / Math.PI) - Math.atan2(dz, dx) * 14 / Math.PI) < 0.12 ? steel : glass; }, 0, D - 8, top, W, D, Math.ceil(top + rz) + 1);
  }
  return m;
}
// the red carpet out from a casino's doors (a flat piece of the ground: statics 'court', k 'carpet'): deep red, a gold
// line inside each edge
function makeCarpet(r) {
  const w = r.w, d = r.d, G = new GBuf(w, d); G.ax = Math.round(w / 2); G.ay = 0;
  const RED = ramp(r.c1 || '#9a1e2a', 6, 3), GOLD = ramp('#d8b050', 5, 3);
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const edge = Math.min(x, w - 1 - x), line = edge >= 3 && edge <= 4;
    const R = line ? GOLD : RED, t = line ? 0.6 : 0.5 + (hash(x >> 1, y >> 1, 171) - 0.5) * 0.14 - (edge < 2 ? 0.16 : 0);
    G.put(x, y, R[Math.max(0, Math.min(R.length - 1, Math.round(t * (R.length - 1) + bayer(x, y) * 0.5)))], [0, 0, 1], 0, null, F_GROUND);
  }
  return G;
}
// (civ: a civic dome on a roof - 1 copper green on a colonnaded drum, 2 glass - with its lantern; the Civic Center's
// city hall and library: rooftop kits 'dome', 'gdome'; 'cdome' the flatiron's copper cupola)
function obsDome(r = 90, civ = 0) {
  const m = new Vox(r + 10, r + 10, Math.round(r * 0.8) + 30), c = (r + 10) / 2, ang = (x, y) => Math.atan2(y - c, x - c);
  const wall = m.mat({ ramp: ramp(civ ? '#e2dac6' : '#d8d4cc', 6, 3), k: 3, ...(civ ? { shade: (x, y, z) => (z > 4 && z < 24 && Math.round(ang(x, y) * 13) % 2 === 0 ? -0.9 : 0) } : null) });
  const dome = m.mat({ ramp: ramp(civ === 1 ? '#5f9a84' : civ === 2 ? '#9ab8c4' : '#c8ccd4', 6, 3), k: 4, shade: (x, y) => (Math.round(ang(x, y) * 10) % 4 === 0 ? -0.5 : 0) }), slit = m.mat({ ramp: ramp('#2a2c34', 5, 2), k: 1 });
  m.cyl('z', c, c, 0, r / 2, 0, 28, wall);
  m.fill((x, y, z) => { const dd = Math.hypot(x - c, y - c, (z - 28) * 1.1); if (dd > r / 2 || z < 28) return -1; return !civ && Math.abs(x - c) < 5 && y > c ? slit : dome; }, 0, 0, 28, r + 10, r + 10, Math.round(r * 0.8) + 30);
  if (civ) { const t = Math.round(28 + r / 2.2) - 3, lr = Math.max(4, Math.round(r * 0.07)); m.cyl('z', c, c, 0, lr, t, t + 14, wall); m.ell(c, c, t + 15, lr + 1, lr + 1, 5, dome); }
  return m;
}
function portal(w = 100) {
  w = Math.min(w, 84);
  const m = new Vox(74, w + 4, 48), c = m.mat({ ramp: ramp('#8e8c84', 6, 3), k: 3, shade: (x, y, z) => (Math.round(z) % 10 === 0 ? -0.5 : 0) }), cap = m.mat({ ramp: ramp('#a9a9a2', 6, 3), k: 4 });
  const hole = m.mat({ ramp: ramp('#0c0d10', 4, 1), k: 0 }), haz = m.mat({ ramp: ramp('#ffd400', 5, 2), k: 3 });
  // retaining walls along the cutting, then the headwall with its black mouth
  m.box(0, 0, 0, 60, 8, 14, c); m.box(0, w - 4, 0, 60, w + 4, 14, c);
  m.box(60, 0, 0, 74, w + 4, 42, c); m.box(58, 0, 42, 74, w + 4, 46, cap);
  m.fill((x, y, z) => (y > 18 && y < w - 14 && z < 34 && x >= 60 ? (z > 31 && Math.round(y) % 8 < 4 ? haz : hole) : -1), 60, 0, 0, 74, w + 4, 34);
  return m;
}
// The hill over an arrival line's short bore, with its portal (the owner, 12-01: "some placeholder art isn't done yet,
// like these tunnel entry points on the train"): the page drew it over the picture as flat grey bands, a dark wedge for
// the mouth and a line for a headwall (client/tunnels.js). A grassed hill, len long from its back (x 0, `back` px past
// the bore's blind end) to the portal, w wide: a flat top of rough turf, steep banks worn to earth and rock in places,
// boulders and bushes along them. The portal: seen from above and the south, a wall square across an east-west line
// shows only its top - so the hill's end is cut on the skew across the mouth (`skew` px further back on its south side,
// turned over `slant` px either side of the line: side 1 when the
// model's +y is the world's south, -1 when it is turned about, 0 no skew - a mouth that faces south already), and the
// stone headwall on that slant faces you: coursed stone under a cap that steps down with the hill, the bore a dark
// round arch in it with a ring of paler stones and a keystone, the bore itself hollow and black behind it, a lamp on
// the wall either side.
export const MOUND_ART = { w: 208, h: 50, back: 24, wall: 6, mouth: 27, arch: 38, skew: 76, slant: 46, deep: 64, lampY: 38, lampZ: 30 };
export const moundFace = (y, side, L, tw = 0) => L - MOUND_ART.skew * Math.abs(side) * Math.max(0, Math.min(1, (side * (y - (MOUND_ART.w + tw) / 2) + MOUND_ART.slant + tw / 2) / (2 * MOUND_ART.slant + tw)));   // (the headwall's line across the model: square to the line either side, on the slant across the mouth)
// tw: a double line's two bores side by side, tw apart (the main line's hills - shared/world3-stations.js mouthHills)
function boreMound(len = 160, seed = 1, side = 1, style = 0, tw = 0) {
  const A = MOUND_ART, W = A.w + tw, cy = W / 2, H = A.h, L = Math.max(96, len) + A.back + A.skew * Math.abs(side), xb = Math.min(cy * 0.7, L * 0.4);
  const m = new Vox(L + 3, W, H + 12), R = (h) => ramp(h, 6, 3), xf = (y) => moundFace(y, side, L, tw), bc = (y) => (tw ? cy + (y < cy ? -tw / 2 : tw / 2) : cy);
  // (its skin is the country it stands in - statics.js mounds: turf; the desert's sand, wind-rippled, over red rock with
  // sage on it; a beach's pale sand with dune grass)
  const turf = style
    ? m.mat({ ramp: ramp(style === 1 ? '#d6b072' : '#dccfa4', 6, 3, { dark: 0.5, light: 0.4, shift: 0.2 }), k: 2, shade: (x, y) => Math.sin((x * 0.5 + y + vnoise(x / 19, y / 19, seed + 3) * 14) * 0.55) * 0.7 + (vnoise(x / 13, y / 13, seed + 4) - 0.5) * 1.2 })
    : m.mat({ ramp: ramp('#5a9230', 6, 3, { dark: 0.6, light: 0.4, shift: 0.3 }), k: 2, shade: (x, y) => (vnoise(x / 11, y / 11, seed + 3) - 0.5) * 2.2 + (hash(Math.round(x / 2), Math.round(y / 2), seed + 5) > 0.8 ? 0.9 : hash(Math.round(x / 2), Math.round(y / 2), seed + 6) > 0.86 ? -0.9 : 0) });
  const earth = m.mat({ ramp: R(style === 1 ? '#b8743e' : style === 2 ? '#bfae84' : '#7d6b48'), k: 2, shade: (x, y, z) => (hash(Math.round(x / 2), Math.round(z / 2), seed + 7) - 0.5) * 1.1 + (style === 1 && Math.round(z) % 9 === 0 ? -0.8 : 0) });
  const rock = m.mat({ ramp: R(style === 1 ? '#a85a34' : '#8c8a82'), k: 3, shade: (x, y, z) => (hash(Math.round(x / 3), Math.round(z / 3), seed + 9) - 0.5) * 0.9 });
  const leaf = m.mat({ ramp: style === 1 ? R('#8a9a78') : style === 2 ? R('#a8b070') : MAT.leaf, k: 3, flag: F_LEAF });
  const stone = m.mat({ ramp: R('#a39d8e'), k: 3, shade: (x, y, z) => { const c = Math.floor(z / 7); return (z - c * 7 < 1 ? -1 : 0) + (Math.round(y + (c & 1) * 8) % 16 === 0 ? -0.8 : 0) + (hash(Math.floor((y + (c & 1) * 8) / 16), c, seed + 11) - 0.5) * 0.8; } });
  const pale = m.mat({ ramp: R('#d2cbb9'), k: 3, shade: (x, y, z) => (Math.round(Math.atan2(z, y - cy) * 7) % 2 === 0 ? -0.6 : 0) });
  const cap = m.mat({ ramp: R('#c4bdac'), k: 3, shade: (x, y) => (Math.round(y) % 12 === 0 ? -0.6 : 0) });
  const dark = m.mat({ ramp: ramp('#07080a', 4, 1), k: 0, flag: F_NOCAST });
  const iron = m.mat({ ramp: R('#2c2e34'), k: 2 }), glow = m.mat({ ramp: ramp('#ffd98a', 4, 1), k: 0 });
  // the hill: a flat top, its banks rounding down steeply; its back squared off round
  const off = (x, y) => (x < xb ? Math.cbrt(Math.pow(Math.abs(x - xb) / xb, 3) + Math.pow(Math.abs(y - cy) / cy, 3)) : Math.abs(y - cy) / cy);   // (0 on its crest line, 1 at its foot)
  const top = (x, y) => {
    const dd = off(x, y) + (vnoise(x / 17, y / 17, seed + 13) - 0.5) * 0.06;
    if (dd >= 1) return 0;
    const u = dd < 0.46 ? 0 : (dd - 0.46) / 0.54;
    return H * Math.sqrt(1 - u * u) * (1 - 0.1 * u) + (vnoise(x / 6, y / 6, seed + 15) - 0.5) * 2.2;
  };
  // the bore: hollow behind the face, a round arch across
  const archZ = (y) => { const u = Math.abs(y - bc(y)) / A.mouth; return u >= 1 ? -1 : A.arch - 12 + 12 * Math.sqrt(1 - u * u); };
  const inBore = (x, y, z, g = 0) => { const c = bc(y); return x >= xf(c) - A.deep - g && Math.abs(y - c) < A.mouth + g && z < (archZ(c + (y - c) * A.mouth / (A.mouth + g)) + g); };
  const wallTop = (y) => Math.min(H + 4, Math.max(12, Math.ceil((top(xf(y) - A.wall - 2, y) + 4) / 7) * 7));
  m.fill((x, y, z) => {
    const f = xf(y);
    if (x >= f) return -1;
    if (inBore(x, y, z)) return z < 1.5 || x < xf(bc(y)) - A.deep + 2 ? dark : -1;        // (its floor and its far end: black)
    if (x >= f - A.wall) {                                                 // the headwall
      const wt = wallTop(y);
      if (z >= wt + 2) return -1;
      if (z >= wt) return cap;
      if (inBore(x, y, z, 5)) return Math.abs(y - bc(y)) < 3.5 && z > A.arch - 2 ? cap : pale;   // (the arch's ring, its keystone)
      return stone;
    }
    const t = top(x, y);
    if (z >= t) return -1;
    if (inBore(x, y, z, 3)) return dark;                                   // (the bore's lining)
    const dd = off(x, y);
    if (z < t - 3) return dd > 0.74 && vnoise(x / 6, (y + z) / 6, seed + 17) > 0.7 ? earth : turf;   // (a steep bank shows what is under its skin: turf, but for the worn places)
    if (dd > 0.74 && vnoise(x / 6, (y + z) / 6, seed + 17) > 0.7) return dd > 0.84 && vnoise(x / 5, z / 5, seed + 19) > 0.55 ? rock : earth;   // (its banks worn through to earth and rock in places)
    return turf;
  }, 0, 0, 0, L, W, H + 8);
  // boulders and bushes along its banks
  for (let k = 0; k < 12; k++) {
    const sd = k % 3 === 2 ? -1 : 1, y = cy + sd * cy * (0.64 + hash(k, 3, seed + 21) * 0.28), x1 = xf(y) - A.wall - 12, x = xb * 0.5 + hash(k, 1, seed + 21) * Math.max(8, x1 - xb * 0.5), z = Math.max(0, top(x, y)), r = 4 + hash(k, 4, seed + 21) * 5;
    if (k % 4 === 0) m.ell(x, y, z + r * 0.3, r * 1.2, r, r * 0.8, rock); else m.ell(x, y, z + r * 0.6, r * 1.3, r * 1.1, r * 0.9, leaf);
  }
  // a lamp on the wall either side of the mouth
  for (const sd of [-1, 1]) { const y = cy + sd * (A.lampY + tw / 2), f = Math.round(xf(y)); m.box(f, y - 2, A.lampZ, f + 2, y + 2, A.lampZ + 5, glow); m.box(f, y - 2.5, A.lampZ + 5, f + 3, y + 2.5, A.lampZ + 6, iron); }
  m.smooth = 1;
  return m;
}
function silo(h = 90) {
  const m = new Vox(44, 44, h + 22), s = m.mat({ ramp: ramp('#b8bcc0', 6, 3), k: 3, shade: (x, y, z) => (Math.round(z) % 8 === 0 ? -0.5 : 0) }), cap = m.mat({ ramp: ramp('#9aa0a6', 6, 3), k: 4 });
  m.cyl('z', 22, 22, 0, 19, 0, h, s); m.fill((x, y, z) => (Math.hypot(x - 22, y - 22) < 19 - (z - h) * 0.9 ? cap : -1), 0, 0, h, 44, 44, h + 22);
  return m;
}
function towerCrane(h = 200, jib = 120) {
  const m = new Vox(jib + 40, 30, h + 16), y = m.mat({ ramp: ramp('#e0b030', 6, 3), k: 3 }), cw = m.mat({ ramp: ramp('#8a8a86', 6, 3), k: 3 }), cab = m.mat({ ramp: ramp('#e8e4dc', 6, 3), k: 3 });
  const bx = 30;
  for (let z = 0; z < h; z++) for (const [x, yy] of [[bx - 5, 10], [bx + 4, 10], [bx - 5, 19], [bx + 4, 19]]) m.box(x, yy, z, x + 2, yy + 2, z + 1, y);
  for (let z = 0; z < h; z += 10) { m.box(bx - 5, 10, z, bx + 6, 11, z + 1, y); m.box(bx - 5, 20, z + 5, bx + 6, 21, z + 6, y); }
  m.box(2, 12, h, jib + 38, 18, h + 4, y); m.box(2, 11, h - 2, 26, 19, h, cw); m.box(bx - 6, 9, h - 10, bx + 7, 21, h, cab);
  m.box(bx - 1, 14, h + 4, bx + 2, 16, h + 15, y);
  return m;
}
// a mast-arm signal: pole at model (6, 7), arm along +x (length L) at z 82, a head on the pole and one housing
// per head distance in `heads` hanging from the arm; lenses unlit (the live signal colours are the host's)
function signalModel(L = 70, heads = []) {
  const m = new Vox(L + 10, 14, 92), R = (h) => ramp(h, 6, 3);
  const pole = m.mat({ ramp: MAT.metalDark, k: 2, flag: F_THIN }), box = m.mat({ ramp: R('#2c2c30'), k: 2, flag: F_THIN }), back = m.mat({ ramp: R('#d8b030'), k: 3, flag: F_THIN });
  const lens = ['#7a2a26', '#7a6420', '#246a3a'].map((c) => m.mat({ ramp: ramp(c, 5, 2), k: 1, flag: F_NOCAST }));
  m.cyl('z', 6, 7, 0, 3, 0, 4, pole); m.cyl('z', 6, 7, 0, 2, 4, 86, pole); m.box(6, 6, 82, L + 6, 8, 85, pole);
  const hd = (hx, z0) => { m.box(hx, 4, z0, hx + 7, 11, z0 + 22, box); m.box(hx - 1, 3, z0 - 1, hx + 8, 4, z0 + 23, back); for (let i = 0; i < 3; i++) m.box(hx + 2, 10, z0 + 16 - i * 7, hx + 5, 12, z0 + 20 - i * 7, lens[i]); };
  hd(10, 44);
  for (const d of heads) hd(clamp(Math.round(d) + 3, 14, L), 60);
  return m;
}

// ================================================================================================
// trees and plants: recipe { t: 'f', sp: species, s: seed, k: scale }
// ================================================================================================
// species: [maker(seed), sprite half-width, height at scale 1]
const LEAF_GOLD = [[220, 170, 50], [196, 132, 40], [232, 196, 80]];
// A giant's top, a mix of three by its shape number (the owner, 11-25 03:20: "a mix of all three (A and both J column
// and J ragged)"): the tapering spire, a column under a round top, a column under a ragged one.
export const RW_TOP = [{}, { taper: 0, top: 'dome' }, { taper: 0, top: 'ragged' }], redwoodTop = (s) => RW_TOP[s % 3];
const giantOf = (H, hw, o) => (s) => RW.giantRedwoodArt(s, H, hw, { ...o, ...redwoodTop(s) });
const HIGH_CROWN = { low: 0.76, crown: 0.5 };   // (a giant's boughs from three quarters of the way up, and fewer)
const SPECIES = {
  street: [(s) => FL.streetTree(s, 'grate'), 46, 128], streetPl: [(s) => FL.streetTree(s, 'planter'), 46, 128], ginkgo: [FL.ginkgo, 40, 124], redMaple: [FL.redMaple, 44, 122],
  young: [FL.youngTree, 26, 114], flowerTree: [FL.flowerTree, 42, 124], magnolia: [FL.magnoliaTree, 44, 118], cherry: [FL.cherryTree, 42, 118], maple: [FL.mapleGreen, 48, 106],
  mapleAutumn: [FL.mapleAutumn, 48, 104], oak: [FL.bigOak, 66, 124], birch: [FL.birchClump, 48, 110], aspen: [FL.aspenGrove, 48, 112], willow: [FL.weepingWillow, 44, 106],
  apple: [FL.appleTree, 40, 92], orange: [FL.orangeTree, 40, 90], olive: [FL.oliveTree, 48, 94], cypress: [FL.italianCypress, 18, 108],
  fir: [FL.douglasFir, 38, 134], cedar: [FL.westernRedCedar, 38, 138], pondPine: [FL.ponderosaPine, 32, 138], pine: [FL.ponderosaPine, 32, 138],   /* ('pine': Pine Hills' and the Lakeside course's - drawn as nothing till 2026-10-21) */ spruce: [FL.blueSpruce, 34, 122], redwood: [(s) => RW.giantRedwoodArt(s, 380, 17, { flare: 0.45, crown: 1, low: 0.3, cone: 1 }), 110, 405],
  mtnPine: [FL.mountainPine, 36, 150], mtnFir: [FL.mountainFir, 40, 157], whitePine: [FL.whitebarkPine, 58, 114], larch: [FL.goldenLarch, 38, 154],
  mesquite: [FL.mesquite, 52, 116], paloVerde: [FL.paloVerde, 54, 115], joshua: [FL.joshuaTree, 52, 101], deadSnag: [FL.deadSnag, 38, 77],
  coconut: [FL.coconutPalm, 76, 151], cocoUp: [FL.cityCoconut, 76, 151], royal: [FL.royalPalm, 56, 150], leaning: [FL.leaningPalm, 110, 133], fanSkirt: [FL.fanPalmSkirt, 52, 126], date: [FL.datePalm, 40, 92], desertFan: [FL.desertFanPalm, 38, 78],
  smallPalm: [FL.smallFanPalm, 36, 76], coastCypress: [FL.coastalCypress, 90, 98], banana: [FL.banana, 60, 99],
  // Highland Woods' old-growth coast redwoods (redwoods.js; the map's 'redwood' props, by size) and its floor
  giantL: [giantOf(720, 70), 250, 770, 92], giant: [giantOf(620, 54), 210, 660, 76], giantS: [giantOf(520, 40), 175, 562],
  giantLH: [giantOf(720, 70, HIGH_CROWN), 250, 770, 92], giantH: [giantOf(620, 54, HIGH_CROWN), 210, 660, 76], giantSH: [giantOf(520, 40, HIGH_CROWN), 175, 562],   // (the same giants, their crowns carried high: over a trail, a creek, a road - crownOver)
  // (11-25, NS1-A's hollow trunk: the same giants with a fire hollow burnt into the foot, toward the viewer - a redwood
  // prop's `hollow`, shared/world3-redwoods.js hollowGiants3; redwoods.js had drawn the scar since the first giants and
  // no tree carried it)
  giantLF: [giantOf(720, 70, { scar: 1 }), 250, 770, 92], giantF: [giantOf(620, 54, { scar: 1 }), 210, 660, 76],
  giantLHF: [giantOf(720, 70, { ...HIGH_CROWN, scar: 1 }), 250, 770, 92], giantHF: [giantOf(620, 54, { ...HIGH_CROWN, scar: 1 }), 210, 660, 76],
  redwoodB: [(s) => RW.giantRedwoodArt(s, 380, 17, { flare: 0.45, crown: 1, low: 0.48, cone: 1 }), 110, 405], redwoodC: [(s) => RW.giantRedwoodArt(s, 380, 20, { flare: 0.5, crown: 0.85, low: 0.62, cone: 1 }), 110, 405],   // (11-21: the common redwood's two higher crowns - redwoodAt picks among the three by where the tree stands)
  redwood2: [(s) => RW.giantRedwoodArt(s, 340, 16, { flare: 0.45, crown: 1, low: 0.3, cone: 1 }), 112, 365], redwood2H: [(s) => RW.giantRedwoodArt(s, 340, 18, { flare: 0.5, crown: 0.85, low: 0.62, cone: 1 }), 116, 365], sorrel: [(s) => RW.sorrel(s, 44), 26, 10],
  gate: [(s) => RW.giantRedwoodArt(s, 760, 78, { tunnel: { w: 46, h: 60 } }), 270, 815],   // (Giant's Gate, the drive-through: shared/world3-drivetree.js)
  fernR: [(s) => RW.swordFernArt(s, 78 + (s % 3) * 8), 52, 64],
  // the fern kit (ferns.js; [maker, half width, height, room below the foot]): which grows where - fernKind
  fSword: [(s) => fernArt('sword', s), 56, 44], fSwordS: [(s) => fernArt('swordS', s), 40, 34], fLady: [(s) => fernArt('lady', s), 62, 90], fMaiden: [(s) => fernArt('maidenhair', s), 64, 62],
  fBracken: [(s) => fernArt('bracken', s), 72, 86], fGold: [(s) => fernArt('brackenGold', s), 72, 86], fDeer: [(s) => fernArt('deer', s), 42, 54], fChain: [(s) => fernArt('chain', s), 84, 90, 42],
  fFiddle: [(s) => fernArt('fiddle', s), 40, 58], fClump: [(s) => fernArt('clump', s), 88, 60, 46], fLicorice: [(s) => fernArt('licorice', s), 48, 34],   // (fLicorice: the fern of logs and mossy rocks - beside them only)
  // shrubs, bushes and flowers
  hedge: [FL.hedge, 38, 51], topBall: [FL.topiaryBall, 20, 57], topCone: [FL.topiaryCone, 17, 66], rose: [FL.roseBush, 24, 41], hydrangea: [FL.hydrangea, 27, 41], lavender: [FL.lavender, 28, 45],
  tulips: [FL.tulipPlanter, 26, 41], daffodils: [FL.daffodilPlanter, 27, 41], boxStone: [(s) => FL.flowerBox(s, 'stone'), 34, 41], boxIron: [(s) => FL.flowerBox(s, 'iron'), 33, 38], pampas: [FL.pampasGrass, 56, 89],
  fern: [FL.swordFern, 38, 40], bracken: [FL.deadBracken, 36, 38], salal: [FL.salal, 33, 44], huckle: [FL.huckleberry, 32, 43], berry: [FL.wildBerry, 30, 45], foxglove: [FL.foxglove, 30, 63],
  creosote: [FL.creosote, 39, 56], sage: [FL.sagebrush, 34, 48], brittle: [FL.brittlebush, 35, 48], bursage: [FL.whiteBursage, 35, 44], dPoppies: [FL.desertPoppies, 35, 30], dFlowers: [FL.desertFlowers, 36, 48],
  dryGrass: [FL.dryGrass, 28, 38], tumble: [FL.tumbleweed, 18, 32], agave: [FL.agave, 29, 39], yucca: [FL.yucca, 33, 62], pear: [FL.pricklyPear, 46, 57], barrel: [FL.barrelCacti, 23, 36], cholla: [FL.cholla, 36, 52],
  ocotillo: [FL.ocotillo, 36, 93], saguaroBig: [(s) => FL.saguaro(s, 128), 34, 140], saguaroMid: [FL.saguaroMid, 18, 80], saguaroSmall: [FL.saguaroSmall, 12, 52],
  hibiscus: [FL.hibiscus, 41, 58], bougain: [FL.bougainvillea, 41, 74], monstera: [FL.monstera, 35, 58], elephant: [FL.elephantEar, 33, 51], bird: [FL.birdOfParadise, 45, 83],
  duneGrass: [FL.duneGrass, 48, 61], beachGrass: [FL.beachGrass, 46, 45], icePlant: [FL.icePlant, 56, 33], flHedge: [FL.floweringHedge, 62, 55], poppies: [FL.poppies, 33, 45], lupines: [FL.lupines, 31, 64],
  daisies: [FL.daisies, 35, 37], tallGrass: [FL.tallGrass, 51, 57], cattails: [FL.cattails, 27, 69], knees: [FL.cypressKnees, 35, 50], reeds: [FL.reeds, 26, 70], juniper: [FL.juniperMat, 63, 53], twisted: [FL.twistedShrub, 56, 73],
  berryShrub: [FL.berryShrub, 40, 56], aLupine: [FL.alpineLupine, 31, 60], paintbrush: [FL.paintbrush, 31, 51], heather: [FL.heather, 31, 36], aDaisies: [FL.alpineDaisies, 31, 33],
  weed: [FL.weedTuft, 31, 36], dryTuft: [(s) => FL.dryGrass(s, 0.6), 34, 31],
  sunflowers: [FL.sunflowers, 35, 69], wildflowers: [(s) => FL.wildflowerDrift(s), 40, 41],
  // the forest floor and the meadows' small things, drawn for the kit sheets (E3b, E3e, E3f) and never planted till the
  // nature kit pass (2026-11-21, the owner: "pulling everything we can from the concepts to create a really full kit")
  stones: [FL.looseStones, 36, 20], stonesRed: [(s) => FL.looseStones(s, '#b8603a'), 36, 20], stonesDark: [(s) => FL.looseStones(s, '#5a5a60'), 36, 20], toadstools: [FL.toadstools, 30, 20],   // (at a rock's foot, by a rotting log: coverItems)
  trillium: [FL.trillium, 40, 28], twigs: [FL.fallenBranches, 45, 23], cones: [FL.pineCones, 23, 17], litter: [(s) => FL.leafLitter(s), 34, 16], sapling: [FL.sapling, 15, 30],
  columbine: [FL.columbine, 32, 46], buttercups: [FL.buttercups, 32, 27], clover: [FL.clover, 34, 30], strawberries: [FL.strawberries, 33, 27], rushes: [FL.rushes, 30, 60],
};
// Every plant is made at the art pixel (flora.js floraArt: the maker run at half size, a pixel of it an art pixel) - the
// owner's nature kit pass, 2026-11-21 - but the redwoods' own (redwoods.js: at the art pixel already).
const OWN_ART_FLORA = new Set(['redwood', 'redwoodB', 'redwoodC', 'giantLH', 'giantH', 'giantSH', 'redwood2', 'redwood2H', 'giantL', 'giant', 'giantS', 'gate', 'sorrel', 'fernR', 'fSword', 'fSwordS', 'fLady', 'fMaiden', 'fBracken', 'fGold', 'fDeer', 'fChain', 'fFiddle', 'fClump', 'fLicorice']);
export const floraHalf = (sp, k = 1) => (SPECIES[sp] || [null, 30])[1] * k;   // (a plant's own half-width in world px - tools/placementlint.mjs; floraExt is its item's room, a size roomier)
export const FLORA_SPECIES = Object.keys(SPECIES), floraExt = (sp, k = 1) => { const S = SPECIES[sp] || [null, 30, 60]; return [Math.ceil(S[1] * k * 1.2) + 10, Math.ceil(S[2] * k * 1.16) + 16, Math.ceil(S[1] * k * 1.2) + 10, Math.max(30, S[3] || 0)]; };   // (every species; the room an item claims for its picture - a fifth over the species' size: each shape has its own build, flora.js VARY)
const BASED = new Set(['street', 'streetPl', 'flowerTree', 'young', 'ginkgo', 'cherry', 'magnolia', 'redMaple']);   // drawn with a grate or planter
function makeFlora(r) {
  const sp = SPECIES[r.sp];
  if (!sp) return EMPTY;
  const k = r.k || 1, mk = () => (r.bare ? FL.floraBare(() => sp[0](r.s)) : sp[0](r.s));
  if (!OWN_ART_FLORA.has(r.sp)) return FL.leafLight(FL.floraArt(k, mk, r.c || 0));   // (made at the art pixel: flora.js floraArt)
  let G = k !== 1 && FL.floraScale ? FL.floraScale(k, mk) : mk();
  if (G && G.render) G = G.render(0);
  return FL.leafLight(G);
}
// the colour of a stand's flowers or berries (flora.js tc): one colour over a drift some nine tiles across - a slanted
// grid, so the drifts' edges don't run with the streets - with one plant in five a stray of another
function tintAt(sp, x, y) {
  const n = FL.FLORA_TINTS[sp] || 0;
  if (n < 2) return 0;
  const h = hh(x, y, 73);
  return Math.floor((h < 0.2 ? h * 5 : hash(Math.floor((x + y * 0.37) / 300), Math.floor((y - x * 0.37) / 300), 71 + sp.length)) * n) % n;
}
function fitem(key, sp, seed, x, y, k = 1, extra = null, bare = false) {
  const S = SPECIES[sp] || [null, 30, 60];
  if (bare && BASED.has(sp)) key += ':n'; else bare = false;
  const c = tintAt(sp, x, y);
  if (c) key += ':c' + c;
  const it = { key, recipe: bare ? { t: 'f', sp, s: seed, k, bare: 1 } : c ? { t: 'f', sp, s: seed, k, c } : { t: 'f', sp, s: seed, k }, x, y, ext: floraExt(sp, k) };
  if (extra) Object.assign(it, extra);
  return it;
}
// the species for a planted prop by where it stands: biome (terrain class), district style and zone
const WILDS = new Set(['wild', 'rural', 'desert', 'airport', 'water', 'rocky']);
// A palm in town stands up (a coconut or a leaning palm in a median, a row, a plaza, a garden: cocoUp); only out in the
// wild, on the sand or right by the sea does one lean and curve as the wind grew it (the owner, 10-23)
// A shrub or a flower on the pavement or a plaza grows in a planter (the owner, 10-23: "full flowers and bushes coming out
// of the sidewalk doesn't look right"): a topiary in its pot, a flower box, a planter of tulips or daffodils - at the rough
// end of town, a tuft of grass up through the cracks instead.
const PLANTERS = new Set(['tulips', 'daffodils', 'boxStone', 'boxIron', 'topBall', 'topCone', 'hedge', 'flHedge']);
const POTTED = /^(shrub_|bush_|flowers_)/, DRYBED = /^(agave|yucca|pear|barrel|cholla|ocotillo|saguaro|creosote|sage|brittle|bursage|dryGrass|dFlowers|dPoppies)/;   // (the desert towns' gravel beds: the Strip's agave and cactus)
// The common redwood's crown by where it stands (the owner, 11-21 15:39: "use C for areas it's covering the paths but
// in other areas a combo of A or B"): a tree whose crown would hang over a trail, a clearing or a hand-made place, a
// creek, a road or a bridge - anything of those in the band up the screen from its foot, where its lower boughs
// draw - carries its crown in its top third (C: redwoodC); deeper in the wood a mix of the three by place.
const REDWOOD_OPEN = new Set([T.WATER, T.DEEP, T.ROAD, T.BRIDGE, T.DOCK, T.SIDEWALK, T.PLAZA, T.LOT]);
// whether a crown drawn from d0 to d1 tiles up the screen from (x, y), hw tiles to each side, would hang over any of those
function crownOver(c, x, y, d0, d1, hw) {
  const M = c.M, tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  for (let dy = -d1; dy <= -d0; dy++) for (let dx = -hw; dx <= hw; dx++) {
    if (!M.inside(tx + dx, ty + dy)) continue;
    const i = M.idx(tx + dx, ty + dy);
    if ((M.reserve[i] & 32) || REDWOOD_OPEN.has(M.tiles[i])) return true;
  }
  return false;
}
function redwoodAt(c, x, y, sp) {
  if (sp !== 'redwood') return sp;
  if (crownOver(c, x, y, -1, 12, 3)) return 'redwoodC';
  const h = hh(x, y, 47);
  return h < 0.4 ? 'redwood' : h < 0.8 ? 'redwoodB' : 'redwoodC';
}
// Shaped planting belongs to developed ground (the owner, 11-29: "rectangular beds belong to developed ground
// (forecourts, plazas, gardens); in wild or natural ground plants grow in loose clumps" - his picture: a meadow of trees
// by a sidewalk with square beds dropped in it). FORMAL_BEDS: the species drawn as a box, a planter or a clipped
// shape. naturalGround(M, x, y): soft ground with no building, paving or car park within BED_NEAR tiles (a pavement
// alone doesn't make a verge a garden). There a shaped species becomes a loose one - wild flowers, a bush, tall grass -
// unless the map itself named the species (p.sp: a plan's own garden).
export const FORMAL_BEDS = new Set(['boxStone', 'boxIron', 'tulips', 'daffodils', 'flHedge', 'hedge', 'topBall', 'topCone']), BED_NEAR = 3;
const SOFT_T = new Set([T.GRASS, T.DIRT, T.SAND, T.FIELD]), MADE_T = new Set([T.BUILDING, T.PLAZA, T.LOT, T.FLOOR, T.COUNTER]);
export function naturalGround(M, x, y) {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (!M.inside(tx, ty) || !SOFT_T.has(M.tiles[M.idx(tx, ty)])) return false;
  for (let j = -BED_NEAR; j <= BED_NEAR; j++) for (let i = -BED_NEAR; i <= BED_NEAR; i++) if (M.inside(tx + i, ty + j) && MADE_T.has(M.tiles[M.idx(tx + i, ty + j)])) return false;
  return true;
}
const LOOSE_FL = ['poppies', 'daisies', 'lupines', 'wildflowers'], LOOSE_SH = ['berryShrub', 'tallGrass', 'rose', 'hydrangea', 'pampas'];
export const plantSpecies = (M, p) => { const r = plantFor(staticIndex(M).c, p); return r ? r[0] : null; };   // (tools/placementlint.mjs bedInWild)
function plantFor(c, p) {
  const r = plantFor1(c, p);
  if (r && !p.sp && FORMAL_BEDS.has(r[0]) && naturalGround(c.M, p.x, p.y)) return [pick(p.t.startsWith('flowers') ? LOOSE_FL : LOOSE_SH, hh(p.x, p.y, 53)), r[1]];
  return r;
}
function plantFor1(c, p) {
  const r = plantFor0(c, p);
  if (r && (r[0] === 'coconut' || r[0] === 'leaning') && !palmMayLean(c, p)) return ['cocoUp', r[1]];
  if (r && POTTED.test(p.t) && !PLANTERS.has(r[0]) && !DRYBED.test(r[0])) {
    const tile = c.at(p.x, p.y);
    const D = c.dist(p.x, p.y);
    if ((tile === T.SIDEWALK || tile === T.PLAZA) && !WILDS.has(D.style)) {   // (a farmyard's lavender stays lavender)
      if (D.tier === 'rough' || D.tier === 'low' || D.tier === 'industrial') return ['weed', 1];   // (the rough end of town: grass come up through the cracks)
      return [pick(p.t.startsWith('flowers') ? ['tulips', 'daffodils', 'boxStone', 'boxIron'] : ['topBall', 'topCone', 'boxStone', 'boxIron'], hh(p.x, p.y, 47)), 1];
    }
  }
  return r;
}
function palmMayLean(c, p) {
  const tile = c.at(p.x, p.y);
  if (tile === T.SAND) return true;
  if (tile !== T.GRASS && tile !== T.DIRT) return false;
  if (WILDS.has(c.dist(p.x, p.y).style)) return true;
  const ds = c.M.distSea ? c.M.distSea[c.M.idx(Math.floor(p.x / TILE), Math.floor(p.y / TILE))] : 99;
  return ds < 16;   // (quarter tiles: within four tiles of the sea - the beach's own palms)
}
function plantFor0(c, p) {
  if (p.sp) return [p.sp, p.k ?? 1.3];   // (the species set by the map: the hero corner's trees)
  const D = c.dist(p.x, p.y), st = D.style, bio = c.biome(p.x, p.y), u = hh(p.x, p.y, 41), u2 = hh(p.y, p.x, 43), t = p.t;
  const di = c.di(p.x, p.y), tile = c.at(p.x, p.y), wild = WILDS.has(st);
  // the terrain classes only mean something out of town: in the city the district decides
  const desert = st === 'desert' || di === 41 || (wild && bio === 3 && !SEA_ISLES.has(di)), mountain = di === 33 || (wild && bio === 4), sand = tile === T.SAND || (wild && bio === 5), forest = wild && bio === 2;
  const coastal = st === 'beach' || di === 14 || di === 43 || di === 44 || di === 45 || (c.M.distSea && c.M.distSea[c.M.idx(Math.floor(p.x / TILE), Math.floor(p.y / TILE))] < 24);
  const paved = tile === T.SIDEWALK || tile === T.PLAZA;
  if (t === 'tree_a' || t === 'tree_b') {
    if (desert) return [pick(['mesquite', 'paloVerde', 'joshua', 'joshua', 'deadSnag', 'mesquite'], u), 1.15];
    if (mountain && (p.g ?? -1) < 0) return [pick(['mtnPine', 'mtnFir', 'whitePine', 'mtnFir', 'mtnPine', 'larch', 'mtnFir', 'mtnPine', 'whitePine', 'mtnPine'], u), 1.4]; // (no snowy species: no snow biome for now)
    // (p.g: the stand the map put it in - one kind of tree over a wide area: 0 conifers, 1 mixed, 2 broadleaf,
    // 3 birch and aspen)
    const g = p.g ?? -1;
    if (di === 29 && wild && forest) return g === 2 ? [pick(['maple', 'oak', 'maple'], u), 1.4 + u2 * 0.2] : g === 3 ? [pick(['birch', 'aspen'], u), 1.35] : [redwoodAt(c, p.x, p.y, pick(['redwood', 'redwood', 'cedar', 'redwood', 'fir'], u)), u < 0.45 ? 1.1 : 1.4];
    if (wild && forest) {
      if (g === 0) return [pick(['fir', 'cedar', 'pondPine', 'fir', 'spruce'], u), 1.45 + u2 * 0.3];
      if (g === 2) return [pick(['oak', 'maple', 'oak', 'mapleAutumn', 'maple'], u), 1.4 + u2 * 0.25];
      if (g === 3) return [pick(['birch', 'aspen', 'birch'], u), 1.35 + u2 * 0.2];
      return [pick(['fir', 'cedar', 'pondPine', 'fir', 'oak', 'birch', 'aspen', 'spruce'], u), 1.45 + u2 * 0.3];
    }
    if (mountain) return g === 3 ? ['aspen', 1.3] : g === 2 ? [pick(['larch', 'whitePine'], u), 1.4] : [pick(['mtnPine', 'mtnFir', 'whitePine', 'mtnFir', 'mtnPine'], u), 1.4];
    if (sand || (coastal && wild)) return [pick(['coconut', 'leaning', 'coastCypress'], u), 1.25];
    if (wild) {
      const wet = c.M.distRiver && c.M.distRiver[c.M.idx(Math.floor(p.x / TILE), Math.floor(p.y / TILE))] < 20;
      if (wet && g >= 2) return [pick(['willow', 'willow', 'birch'], u), 1.35];
      return g === 0 ? [pick(['pondPine', 'cedar'], u), 1.4] : g === 3 ? [pick(['birch', 'aspen', 'apple'], u), 1.3] : [pick(['oak', 'maple', 'oak', 'apple'], u), 1.35 + u2 * 0.25];
    }
    if (st === 'park') return [pick(c.M.lake && c.M.lake[c.M.idx(Math.floor(p.x / TILE), Math.floor(p.y / TILE))] ? ['willow'] : ['oak', 'maple', 'oak', 'willow', 'cherry', 'mapleAutumn', 'redMaple'], u), 1.4 + u2 * 0.2];
    if (st === 'beach' || coastal) return [pick(['coconut', 'royal', 'leaning', 'fanSkirt'], u), 1.25];
    if (st === 'luxury') return [t === 'tree_a' ? pick(['royal', 'royal', 'cypress', 'olive', 'magnolia'], u) : pick(['magnolia', 'flowerTree', 'cypress', 'olive'], u), 1.3];
    if (di === 57) return [pick(['fir', 'cedar', 'spruce', 'fir', 'maple'], u), 1.35];
    if (di === 58) return [pick(['oak', 'maple', 'apple', 'oak'], u), 1.3];
    if (st === 'oldtown') return [pick(['cherry', 'olive', 'cypress', 'magnolia', 'flowerTree', 'street'], u), 1.3];
    if (st === 'arts') return [pick(['ginkgo', 'street', 'cherry', 'ginkgo', 'magnolia'], u), 1.3];
    if (st === 'houses' || st === 'rural') return [pick(t === 'tree_a' ? ['oak', 'maple', 'birch', 'mapleAutumn', 'flowerTree', 'apple'] : ['cherry', 'magnolia', 'maple', 'oak', 'redMaple'], u), 1.35];
    if (st === 'southside' || st === 'industrial' || st === 'factory' || st === 'harbor') return [pick(['young', 'maple', 'young', 'street', 'deadSnag'], u), 1.25];
    if (st === 'nightlife' || st === 'redlight') return [pick(['royal', 'street', 'ginkgo', 'coconut'], u), 1.3];
    return [paved ? pick(t === 'tree_a' ? ['street', 'street', 'ginkgo', 'young', 'redMaple'] : ['street', 'flowerTree', 'magnolia', 'ginkgo'], u) : pick(['streetPl', 'maple', 'flowerTree', 'oak'], u), 1.3];
  }
  if (t.startsWith('palm')) {
    if (desert) return [t === 'palm_s' ? 'desertFan' : pick(['date', 'desertFan', 'date'], u), 1.4];
    if (t === 'palm_s') return [pick(['smallPalm', 'smallPalm', 'banana', 'bird'], u), 1];
    if (t === 'palm_d') return [pick(['fanSkirt', 'date', 'fanSkirt'], u), 1.2];
    if (t === 'palm_c') return ['leaning', 1.3];
    return [t === 'palm_b' ? 'royal' : pick(['coconut', 'coconut', 'leaning'], u), 1.3 + u2 * 0.25];
  }
  if (t === 'cactus') return [pick(['saguaroBig', 'saguaroMid', 'pear', 'barrel', 'cholla', 'ocotillo', 'saguaroSmall', 'agave', 'yucca'], u), 1];
  if (t === 'shrub_a' || t === 'shrub_b' || t === 'bush_a' || t === 'bush_b' || t === 'bush_c') {
    const a = t === 'shrub_a' || t === 'bush_a';
    if (desert) return [pick(a ? ['creosote', 'sage', 'brittle', 'agave', 'yucca'] : ['bursage', 'dryGrass', 'tumble', 'sage', 'pear'], u), 1];
    if (mountain) return [pick(a ? ['juniper', 'twisted', 'heather', 'berryShrub'] : ['berryShrub', 'juniper', 'heather', 'twisted'], u), 1];
    if (wild && forest) return [pick(a ? ['salal', 'huckle', 'fern', 'berry', 'fern'] : ['fern', 'bracken', 'salal', 'foxglove', 'berry'], u), 1.1];
    if (sand || st === 'beach' || coastal) return [pick(a ? ['hibiscus', 'bougain', 'duneGrass', 'monstera'] : ['beachGrass', 'icePlant', 'duneGrass', 'elephant'], u), 1];
    if (wild) return [pick(a ? ['berryShrub', 'tallGrass', 'salal', 'berry'] : ['tallGrass', 'pampas', 'berry', 'fern'], u), 1.1];
    if (st === 'luxury') return [pick(a ? ['topBall', 'topCone', 'hydrangea', 'rose'] : ['topBall', 'lavender', 'rose', 'flHedge'], u), 1];
    if (st === 'houses') return [pick(a ? ['rose', 'hydrangea', 'lavender', 'topBall', 'flHedge'] : ['hydrangea', 'rose', 'berryShrub', 'lavender'], u), 1.05];
    if (st === 'park') return [pick(['hydrangea', 'rose', 'flHedge', 'pampas', 'lavender', 'berryShrub'], u), 1.1];
    if (st === 'southside' || st === 'industrial' || st === 'harbor' || st === 'factory') return [pick(['tallGrass', 'dryGrass', 'berryShrub', 'pampas'], u), 1];
    if (t === 'bush_b') return [pick(['monstera', 'elephant', 'hibiscus'], u), 1];
    return [pick(a ? ['topBall', 'hydrangea', 'rose', 'flHedge', 'lavender'] : ['flHedge', 'topBall', 'rose', 'lavender'], u), 1];
  }
  if (t === 'flowers_a' || t === 'flowers_big') {
    if (desert) return [pick(['dFlowers', 'dPoppies', 'dFlowers'], u), 1];
    if (mountain) return [pick(['aLupine', 'paintbrush', 'aDaisies', 'heather'], u), 1];
    if (wild) return [pick(['poppies', 'lupines', 'daisies', 'wildflowers', 'sunflowers'], u), 1];
    if (t === 'flowers_big') return [pick(['boxStone', 'bougain', 'rose', 'sunflowers', 'boxIron'], u), 1];
    return [pick(paved ? ['tulips', 'daffodils', 'boxStone', 'boxIron'] : ['poppies', 'daisies', 'lupines', 'tulips', 'lavender'], u), 1];
  }
  return null;
}
const LIT_PALMS = { royal: 86 };   // (an upright palm's trunk up to its crownshaft, px at k 1: makePalmLights)
const PLANTS = new Set(['tree_a', 'tree_b', 'palm_a', 'palm_b', 'palm_c', 'palm_d', 'palm_s', 'shrub_a', 'shrub_b', 'bush_a', 'bush_b', 'bush_c', 'flowers_a', 'flowers_big', 'cactus', 'redwood']);
// The giant redwoods fade like buildings when you're behind or under them (chunkbake.js composites them with the
// buildings, each with a fade id, TREE_FADE + its prop index; the host eases the ones round you out and back): only
// their foot - a trunk's width round its base - stays. RW_R: the trunk's half width by species. Only a tree whose
// trunk (or the sprays just round it) covers you fades - fbox, narrower than the picture - not every crown nearby.
export const TREE_FADE = 1e6;
const RW_R = { giantL: 70, giant: 54, giantS: 40, redwood2: 16, gate: 78 };
// the room a redwood's picture takes round its foot (left, up, right, down - px): test/redwood-art.test.js
export const redwoodRoom = (art) => { const A = SPECIES[art]; return [A[1], A[2], A[1], A[3] || 60]; };
// Which of a species' pictures the plant at (x, y) is, laid out so the same one never stands close by (the owner,
// 11-21: "the same tree used multiple times near each other" - picked by chance, two trees in three had their twin
// within five tiles). A lattice over 32 px cells: cell (ix, iy) takes (ix + a * iy) mod m, a chosen for each m so the
// nearest cells with the same number lie as far apart as m allows (about sqrt(m) cells). A pure function of the
// place, so the server's bake and every page's agree. A wild tree's number also sets its size (three sizes: 3 x the
// shapes to share out). test/undergrowth.test.js counts the twins over the built world.
const LAT_A = new Map();
function latA(m) {
  let a = LAT_A.get(m);
  if (a) return a;
  let bd = 0;
  for (let t = 1; t < m; t++) {
    let d = 1e9;
    for (let dy = -m; dy <= m; dy++) for (let dx = -m; dx <= m; dx++) if ((dx || dy) && (((dx + t * dy) % m) + m) % m === 0) d = Math.min(d, dx * dx + dy * dy);
    if (d > bd) { bd = d; a = t; }
  }
  LAT_A.set(m, a || 1);
  return a || 1;
}
const shapeAt = (sp, x, y, m) => (((Math.floor(x / 32) + latA(m) * Math.floor(y / 32) + sp.length * 5) % m) + m) % m;
const NV5 = new Set(['street', 'streetPl', 'coconut', 'cocoUp', 'royal', 'mesquite', 'paloVerde', 'joshua', 'larch', 'whitePine', 'mapleAutumn', 'coastCypress', 'leaning']), NV12 = new Set(['oak', 'fir', 'cedar', 'maple', 'pondPine', 'pine', 'spruce', 'birch', 'aspen', 'mtnPine', 'mtnFir', 'fern', 'fernR', 'sorrel', 'salal', 'huckle', 'tallGrass', 'daisies']), NV = (sp) => (NV12.has(sp) ? 12 : NV5.has(sp) ? 8 : 6);   // (how many shapes of a species the world draws - doubled 2026-11-21, the owner: "a lot of variety throughout the world in nature"; a plant made at the art pixel is a quarter of the pixels to make and to keep)

// ================================================================================================
// props
// ================================================================================================
// a lit shopfront's light on the pavement: from the door, and on a wide front from along its windows too
// (out on the pavement, so it lights the street in front more than its own glass: the interior shows through it -
// buildings.js storefront lights the interior itself)
function shopSpill(lights, w, dx) {
  if (w < 200) { lights.push([dx, 34, 22, 150, [1, 0.76, 0.46], 1.3, 'window']); return; }
  for (const x of [w * 0.28, w * 0.72]) lights.push([x, 36, 22, 160, [1, 0.76, 0.46], 1.2, 'window']);
}
// (2026-10-09: the amber of the R1 night concepts, more saturated against the deeper blue night)
const LAMP_LIGHT = { cobra: [1, 0.86, 0.64], green: [1, 0.78, 0.5], sodium: [1, 0.6, 0.26], cast: [1, 0.72, 0.4], iron: [1, 0.56, 0.22], banner: [1, 0.76, 0.46], twin: [1, 0.82, 0.6] };
function lampStyle(c, p) {
  if (p.style) return p.style;   // (set by the map: the hero corner's black iron lamps)
  const st = c.dist(p.x, p.y).style;
  if (st === 'oldtown' || st === 'civic' || st === 'park' || st === 'luxury' || st === 'arts') return 'cast';
  if (st === 'towers') return 'banner';
  if (st === 'nightlife' || st === 'redlight' || st === 'beach') return 'twin';
  if (st === 'southside' || st === 'industrial' || st === 'harbor' || st === 'factory' || st === 'rural' || WILDS.has(st)) return 'sodium';
  if (st === 'commercial' || st === 'apartments') return 'green';
  return 'cobra';
}
export function theatreBlade(M, b, named, club = false) {
  if (M.cinema && M.cinema.b === b.id) return 'CINEMA';
  if (club || /CLUB/i.test(named || b.name || '')) return 'LIVE';   // (a supper club in a theatre's building)
  return /CABARET/i.test(named || b.name || '') ? 'CABARET' : 'SHOWS';   // (a playhouse: tools/placementlint.mjs BLADE_WORDS.theatre)
}
function propItems(c, p, pi, I) {
  const t = p.t, x = p.x, y = p.y, u = hh(x, y, 7), seed = Math.floor(hh(x, y, 9) * 6);
  const V = (key, m, a, hd = 0, pv = null, extra = null) => put(I, vitem(key, m, a, x, y, hd, pv, { pi, ...(p.lift ? { z0: p.lift } : null), ...(extra || {}) }));   // (p.lift: stands on something raised, a pier's deck)
  if (t === 'redwood') {
    const sp = SPECIES[p.sp] ? p.sp : 'giant', S = SPECIES[sp], v = shapeAt(sp, x, y, NV(sp)), tr = RW_R[sp] || 20, rr = tr * 1.35, fw = tr * 1.5 + 24;
    // (the owner, 11-21 15:39: a giant whose boughs would hang over a trail, a clearing, a creek or a road carries them high)
    const art0 = SPECIES[sp + 'H'] && crownOver(c, x, y, Math.floor(S[2] * (sp === 'redwood2' ? 0.2 : 0.4) / TILE), Math.ceil(S[2] / TILE), Math.ceil(S[1] * 0.55 / TILE)) ? sp + 'H' : sp;
    const art = p.hollow && SPECIES[art0 + 'F'] ? art0 + 'F' : art0;
    put(I, { key: `f:${art}:${v}:1`, recipe: { t: 'f', sp: art, s: 1000 + v * 37 + sp.length * 7, k: 1 }, x, y, ext: redwoodRoom(art), fbox: [fw, S[2], fw, 60], pi, fade: 1, b: TREE_FADE + pi, fp: [x + rr, y - rr * 0.5, x - rr, y + rr * 0.5] });   // (x0 > x1: an ellipse, engine.js STATIC_FS)
    return;
  }
  if (t === 'rk') { rkItem(I, p, pi); return; }
  if (PLANTS.has(t)) {
    const r = plantFor(c, p);
    if (!r) return;
    const [sp, k0] = r, n = NV(sp), sized = (t === 'tree_a' || t === 'tree_b') && WILDS.has(c.dist(x, y).style);   // (a tree of the wilds: smaller, as it was, bigger - by its number)
    const j = shapeAt(sp, x, y, sized ? n * 3 : n), v = j % n, k = Math.round((k0 + (sized ? (Math.floor(j / n) - 1) * 0.2 : 0)) * 5) / 5, tl = c.at(x, y);
    put(I, fitem(`f:${sp}:${v}:${k}`, sp, 1000 + v * 37 + sp.length * 7, x, y, k, { pi }, tl !== T.SIDEWALK && tl !== T.PLAZA));
    // (p.lit: fairy lights wound up an upright palm's trunk - the nightlife districts' boulevards, SC4-B)
    const LH = p.lit && LIT_PALMS[sp];
    if (LH) { const h = Math.round(LH * k), w = Math.max(4, Math.round(4 * Math.pow(k, 0.8))); put(I, { key: `plit:${h}:${w}`, recipe: { t: 'palmlights', h, w }, x, y: y + 1, ext: [w + 12, h + 12, w + 12, 8], pi }); lightAt(I, x, y + 4, Math.round(h * 0.5), 130, [1, 0.8, 0.5], 1.4, 'window'); }
    return;
  }
  switch (t) {
    case 'fuelpump': V('pump', 'fuelPump', [pick(['#c8342e', '#2f6ab0', '#2f8a5a'], hh(x >> 9, y >> 9, 3)), 1]); return;   // (a filling station's pump: drawn as a prop, so its wreck is too - brokenVariant)
    case 'lamp': case 'plamp': {
      if (p.wall) { V(`wl:${qa(p.a ?? 0, 8).toFixed(2)}`, 'wallLamp', [1, 46], qa((p.a ?? 0) - PI / 2, 8)); const hx = x + Math.cos(p.a ?? 0) * 8, hy = y + Math.sin(p.a ?? 0) * 8; lightAt(I, hx, hy, 44, 140, [1, 0.85, 0.6], 2.2, 'lamp'); return; }
      // (a plaza lamp's head points at p.hx, p.hy. A plan that lays one with no head point - every hand plan's does -
      // gets a street lamp's: with none, the angle was NaN, and in a district whose lamps have arms - the Harbor,
      // Midtown, Southside - the lamp gave no light at all. Seen 11-29 in a running game: Ferry Plaza dark)
      const headed = t === 'plamp' && Number.isFinite(p.hx) && Number.isFinite(p.hy);
      const style = lampStyle(c, p), a = headed ? Math.atan2(p.hy - y, p.hx - x) : (p.a ?? -PI / 2);
      if (style === 'cast' || style === 'iron' || style === 'banner') {
        const post = style !== 'banner', m = post ? 'lampPost' : 'bannerLamp', args = post ? [style, 1] : [1, pick(['#2a3e7a', '#7a2a3a', '#2a5a4a'], hh(x >> 8, y >> 8, 5))];
        V(`lp:${style}:${args[1]}`, m, args, 0, style === 'banner' ? [6, 6] : null);
        lightAt(I, x, y + 2, post ? 76 : 84, style === 'iron' ? 175 : 200, LAMP_LIGHT[style], style === 'iron' ? 6 : 3.4, 'lamp');   // (iron: the hero corner's deep amber pools, crisp edged)
        return;
      }
      if (style === 'twin') { const h = qa(a + PI / 2, 8); V(`lp:twin:${h.toFixed(2)}`, 'twinLamp', [1], h); lightAt(I, x, y + 2, 92, 220, LAMP_LIGHT.twin, 3.6, 'lamp'); return; }
      const arm = headed ? clamp(Math.round(Math.hypot(p.hx - x, p.hy - y) / 4) * 4, 16, 40) : 28, hd = qa(a, 32);
      V(`lp:${style}:${arm}:${hd.toFixed(3)}`, 'armLamp', [arm, 1, style], hd, [3.5, 5]);
      lightAt(I, x + Math.cos(a) * (arm + 4), y + Math.sin(a) * (arm + 4), 90, 220, LAMP_LIGHT[style], 3.6, 'lamp');
      return;
    }
    case 'sigpole': if (p.span) V('spp', 'spanPole', []); else if (!c.armed.has(pi)) V(`sgp:${qa(p.a || 0, 16).toFixed(2)}`, 'signal', [60, [48]], qa(p.a || 0, 16), [6, 7]); return;   // (span: a span wire's pole, task #431)
    case 'hydrant': V('hyd', 'hydrant', []); return;
    case 'trashcan': V(`bin:${seed & 1}`, seed & 1 ? 'bin' : 'wireBin', [true]); return;
    case 'dump_g': case 'dump_b': case 'dump_o': { const col = { dump_g: '#2f6a54', dump_b: '#2f4a7a', dump_o: '#b8682a' }[t], hd = c.roadDir(x, y) !== null ? qa(c.roadDir(x, y) - PI / 2, 4) : 0; V(`dmp:${t}:${hd.toFixed(2)}`, 'dumpster', [col], hd); return; }
    case 'tires': V(`tir:${seed % 3}`, 'tires', [2 + seed % 3]); return;
    case 'mailbox': V(`mb:${seed % 3}`, 'mailbox', [pick(['#2c3a66', '#3a3a40', '#8a2a2e'], seed / 6)]); return;
    case 'bench_a': case 'bench_b': case 'bench_m': case 'pbench': { const rd = p.a !== undefined ? null : c.roadDir(x, y, 3), hd = p.a !== undefined ? qa(p.a, 4) : rd !== null ? qa(rd - PI / 2, 4) : qa(Math.floor(u * 4) * PI / 2, 4);   // (p.a: set by a designed place, facing its path)
      V(`bn:${hd.toFixed(2)}`, 'bench', [], hd); return;
    }
    case 'bags': V(`bags:${seed % 3}`, 'trashBags', [2 + seed % 3, seed]); return;
    case 'phonebox': V('phone', 'phoneBooth', [1]); lightAt(I, x, y + 4, 48, 70, [0.85, 1, 0.85], 0.9, 'sign'); return;
    case 'atmw': {
      // (one no wall takes stands in a booth of its own - the owner, 11-22: "Booth works for atms": its open front where
      // the machine's face was, toward whoever uses it)
      if (atmOnItsOwn(c.M, p)) { put(I, vitem('atmb', 'atmBooth', [1], x, y + ATM_BOOTH.south, 0, null, { pi, ...(p.lift ? { z0: p.lift } : null) })); lightAt(I, x, y + 14, 40, 76, [0.6, 0.8, 1], 1, 'sign'); return; }
      V('atm', 'atmWall', [1]); lightAt(I, x, y + 8, 32, 60, [0.5, 0.8, 1], 0.9, 'sign'); return;
    }
    case 'trashpile': V(`tp:${seed % 3}`, 'trashPile', [seed % 3]); return;
    case 'mosaic': put(I, { key: `mos:${seed % 3}`, recipe: { t: 'flat', k: 'mosaic', w: 56, h: 44, s: seed % 3 }, x, y, ext: [30, 26, 30, 26], pi }); return;
    case 'patio': { const pw = Math.round((p.w || 96) / 2) * 2, ph = Math.round((p.h || 64) / 2) * 2, pk = p.k || 'flag'; put(I, { key: `pat:${pk}:${pw}:${ph}:${seed % 3}`, recipe: { t: 'flat', k: 'patio', pk, w: pw, h: ph, s: seed % 3 }, x, y, ext: [pw / 2 + 2, ph / 2 + 2, pw / 2 + 2, ph / 2 + 2], pi }); return; }
    case 'pallet': case 'pallet_b': case 'pallet_s': V(`pal:${t}:${seed % 2}`, 'pallets', [seed, t === 'pallet_s' ? 1 : t === 'pallet_b' ? 3 : 2], qa(u * TAU, 4)); return;
    case 'drum': V(`drm:${seed % 3}`, 'oilDrum', [pick(['#3a5a8a', '#4a6a3a', '#8a3a2a'], seed / 6), seed % 2]); return;
    case 'planter_g': V('plg', 'planter', [true]); return;
    case 'planter_sq': V('plsq', 'planterBox', [30, 30, true]); return;
    case 'planter_fl': V('plfl', 'planterBox', [44, 22, true]); return;
    case 'potted': V('pot', 'pottedPalm', []); return;
    case 'umbrella_y': case 'umbrella_b': case 'umbrella_r': case 'umbrella_g': { const col = { umbrella_y: '#e8c040', umbrella_b: '#2f6ab0', umbrella_r: '#c8343a', umbrella_g: '#2f7a5c' }[t]; V(`umb:${t}`, 'umbrella', ['#f0ece4', col]); return; }
    case 'rubble': V(`rub:${seed % 3}`, 'rubble', [seed % 3]); return;
    case 'gravel': V(`grv:${seed % 3}`, 'gravel', [seed % 3]); return;
    case 'acunit': V('acu', 'acUnit', []); return;
    case 'steamvent': V(`stv:${qa(u * TAU, 4).toFixed(2)}`, 'steamVent', [], qa(u * TAU, 4)); return;
    case 'handtruck': V(`htr:${1 + seed % 2}:${qa(u * TAU, 4).toFixed(2)}`, 'handTruck', [1 + seed % 2], qa(u * TAU, 4)); return;
    case 'news_a': case 'news_b': case 'news_c': V(`nws:${t}`, 'newsBox', [{ news_a: '#c8343a', news_b: '#2f5aa8', news_c: '#e8c040' }[t]]); return;
    case 'busstop': V(`bus:${p.face === 'N' ? 1 : 0}`, 'busShelter', [72, 1], p.face === 'N' ? PI : 0); lightAt(I, x, y + (p.face === 'N' ? -6 : 6), 40, 90, [0.85, 0.92, 1], 1.1, 'sign'); return;
    case 'bollard': V('bol', 'bollard', [12]); return;
    case 'spool': V('spl', 'cableSpool', []); return;
    case 'bikerack': V('bkr', 'bikeRack', [3]); return;
    case 'crates': V(`crt:${seed % 2}`, 'crates', [seed % 2]); return;
    // World v3's container port (shared/map.js buildContainerPort): the stacks, the quay's gantry cranes (anchored between
    // their legs, the boom out over the water; warning lights on top, floodlights under the boom), the ship's sections,
    // straddle carriers, light masts, the gate's barrier, the yard's fence and the cranes' rails
    case 'cstack': V(`cst:${(p.v || 0) % 6}`, 'cstack', [(p.v || 0) % 6]); return;
    case 'gcrane': {
      const hd = qa(p.a || 0, 8), bx = -Math.cos(hd), by = -Math.sin(hd);
      V(`gcr:${p.k ? 1 : 0}:${hd.toFixed(2)}`, 'stsCrane', [p.k ? 1 : 0], hd, [351, 70]); lightAt(I, x, y, 322, 80, [1, 0.15, 0.1], 1.2, 'sign', 1); lightAt(I, x + bx * 290, y + by * 290, 220, 260, [1, 0.92, 0.75], 2.4, 'lamp'); return;
    }
    case 'cship': { const hd = p.a === undefined ? PI / 2 : qa(p.a, 8); V(`csh:${p.v || 0}:${(p.c || 0) % 4}${hd === PI / 2 ? '' : ':' + hd.toFixed(2)}`, 'shipSection', [p.v || 0, (p.c || 0) % 4], hd); if (p.v === 2) lightAt(I, x, y - 40, 200, 160, [1, 0.85, 0.6], 1.4, 'window'); return; }
    case 'straddle': V('strd', 'straddle', []); return;
    case 'ymast': V('ymast', 'floodMast', [150, 1]); lightAt(I, x, y, 150, 300, [1, 0.9, 0.7], 2.6, 'lamp'); return;
    case 'ygate': V(`ygt:${p.a ? 1 : 0}`, 'barrierArm', [90, false], p.a || 0); return;
    case 'yfence': fenceLine(I, 'chain', x, y, p.x1, p.y1, {}, '', pi); return;
    case 'crail': { if (p.gap3) return; const L = p.len || 256; put(I, p.ew ? { key: `crail:${L}:ew`, recipe: { t: 'crail', len: L, ew: 1 }, x, y, ext: [L / 2 + 10, 10, L / 2 + 10, 10], pi } : { key: `crail:${L}`, recipe: { t: 'crail', len: L }, x, y, ext: [10, L / 2 + 10, 10, L / 2 + 10], pi }); return; }   // (p.ew: along an east-west quay)
    case 'foodcart': V('fc', 'hotdogCart', [1]); lightAt(I, x, y + 6, 40, 70, [1, 0.8, 0.5], 0.8, 'sign'); return;
    case 'tent': { const col = ['#e07b20', '#3f8a3a', '#2f6fc8', '#c8b88a'][p.v || 0]; V(`tent:${p.v || 0}`, 'tent', [col]); return; }   // (v 3: a hunting camp's canvas wall tent)
    case 'campfire': V(`cf:${p.lit ? 1 : 0}`, 'campfire', [p.lit ? 1 : 0]); if (p.lit) lightAt(I, x, y, 14, p.big ? 220 : 150, LIGHT.fire, p.big ? 3 : 2.2, 'fire', 0); return;
    case 'picnic': V('pic', 'picnic', [], qa(u * PI, 2)); return;
    // the Rusty Spur (task #366): the burn barrel always burning, the bull skull sign lit up after dark
    case 'burnbarrel': V('bbl:1', 'burnBarrel', [1]); lightAt(I, x, y, 30, 170, LIGHT.fire, 2.4, 'fire', 0); return;
    case 'skullsign': V('sks:1', 'skullSign', [1]); lightAt(I, x, y + 6, 66, 150, [1, 0.36, 0.2], 1.6, 'neon'); return;
    case 'picboard': { const [pw, ph] = picSize(p.pic || 'lucy', 2), z = p.z || 40; put(I, { key: `pb:${p.pic}:${z}`, recipe: { t: 'sign', k: 'pic', pic: p.pic || 'lucy', z, col: p.col || null }, x, y, ext: [pw / 2 + 10, ph + z + 20, pw / 2 + 10, 10], pi }); lightAt(I, x, y + 10, z + ph / 2, 260, (p.col || [255, 80, 200]).map((q) => q / 255), 2.2, 'neon'); return; }
    case 'billboard': put(I, { key: `bb:${(p.ad || 0) % ADS.length}`, recipe: { t: 'grp', parts: [[{ t: 'v', m: 'bbframe', a: [] }, 0, 0, 0], [{ t: 'sign', k: 'ad', ad: (p.ad || 0) % ADS.length, w: 132, h: 54, z: 36 }, 0, 2, 0]] }, x, y, ext: [82, 170, 82, 76], pi }); lightAt(I, x, y + 8, 110, 140, [1, 0.96, 0.85], 1.2, 'sign'); return;
    case 'pipes': V(`pip:${seed % 2}`, 'pipes', [seed % 2], qa(u * PI, 2)); return;
    case 'lumber': case 'planks': V(`lum:${t}:${seed % 3}`, 'lumber', [seed % 3, t === 'planks' ? 1 : 0], qa(u * PI, 2)); return;
    case 'pumpjack': V(`pj:${Math.floor((p.ph || 0) * 4)}`, 'pumpJack', [Math.floor((p.ph || 0) * 4) / 4]); return;
    case 'fountain': V('fnt:0', 'fountain', [30, 2, false], 0, null, { fnt: [x, y, p.lift || 0] }); return;   // (the stone and still water: its water moves live - liveart.js)
    case 'cone': V('cone', 'cone', []); return;
    case 'turbine': V(`trb:${Math.floor((p.ph || 0) * 6)}`, 'turbine', [230, 70, (p.ph || 0) * TAU]); lightAt(I, x, y, 236, 60, [1, 0.15, 0.1], 1.2, 'sign', 1); return;
    case 'vend_cola': { const c = (p.c || 0) % 5, col = ['#c8242a', '#2a6ad8', '#e8e6e0', '#22a05a', '#e89a20'][c]; V(c ? `vend:${c}` : 'vend', 'vending', [col, 1]); lightAt(I, x, y + 6, 30, 60, [[1, 0.6, 0.55], [0.55, 0.75, 1], [0.95, 0.95, 1], [0.55, 1, 0.7], [1, 0.8, 0.5]][c], 0.9, 'sign'); return; }   // (p.c: the Neon Strip's machines in their colours)
    case 'wheelbarrow': V('whb', 'wheelbarrow', [], qa(u * TAU, 4)); return;
    case 'plane': V(`pln:${qa(p.a ?? -PI / 2, 8).toFixed(2)}`, 'airliner', [300, 270, pick(['#c83a30', '#2a5aa8', '#2a8a6a'], u)], qa(p.a ?? -PI / 2, 8)); return;
    case 'radiotower': V('rt', 'cellTower', [190]); lightAt(I, x, y, 196, 70, [1, 0.15, 0.1], 1.4, 'sign', 1); return;
    case 'otank': V(`otk:${p.r || 46}:${p.h || 96}`, 'tank', [p.r || 46, p.h || 96, p.c || '#a8acb0']); return;   // (p.r, p.h: a fuel farm's big tanks)
    // the airport's apron (shared/world3-airport.js): the jet bridges, the ground crews' kit, the approach lights, the tower
    case 'jetbridge': V(`jb:${p.len || 180}:${qa(p.a || 0, 8).toFixed(2)}`, 'jetBridge', [p.len || 180, 1], qa(p.a || 0, 8)); lightAt(I, x, y, 44, 90, [1, 0.85, 0.6], 0.9, 'window'); return;
    case 'bagcart': { const col = ['#5a6a7a', '#3a5a8a', '#5a6a5a'][(p.c || 0) % 3]; V(`bgc:${col}:${qa(p.a || 0, 4).toFixed(2)}`, 'bagCart', [col], qa(p.a || 0, 4)); return; }
    case 'beltloader': V(`blt:${qa(p.a || 0, 8).toFixed(2)}`, 'beltLoader', [], qa(p.a || 0, 8)); return;
    case 'tug': V(`tug:${qa(p.a || 0, 4).toFixed(2)}`, 'aircraftTug', [], qa(p.a || 0, 4)); return;
    case 'appbar': V(`apb:${p.n || 4}`, 'approachBar', [p.n || 4], qa(p.a ?? PI / 2, 4)); lightAt(I, x, y, 14, 60, [1, 0.9, 0.67], 1.2, 'lamp', 1); return;
    case 'ctower': V(`ctw:h${p.h || 220}`, 'controlTower', [p.h || 220, 1]); lightAt(I, x, y, (p.h || 220) + 20, 160, [1, 0.88, 0.6], 1.6, 'window'); return;
    case 'lplane': { const c = ['#c83a30', '#2a5aa8', '#2a8a6a', '#e8a030'][(p.c || 0) % 4], hd = qa(p.a || 0, 8); V(`lpl:${c}:${hd.toFixed(2)}`, 'lightPlane', [c], hd); return; }
    case 'windsock': {   // (12-01, the owner, 11-30: "The windsock doesn't move" - all 12 were baked still: the pole is baked bare where it stood, the sock fills and swings with the wind like the flags - liveart.js FLAGS.sock)
      const a = qa(p.a || 0, 8), wx = x - Math.cos(a) * 12, wy = y - Math.sin(a) * 12;
      put(I, vitem('wskp', 'windsock', [1], wx, wy, 0, [3, 3], { pi, ...(p.lift ? { z0: p.lift } : null), flag: ['sock', wx, wy, p.lift || 0] }));
      return;
    }
    case 'watertower': V(`wtw:${p.h || 90}`, 'waterTower', [p.h || 90]); return;
    case 'propane': V(`prp:${qa(p.a || 0, 4).toFixed(2)}`, 'propane', [], qa(p.a || 0, 4)); return;
    case 'scope': V('scp', 'viewer', []); return;
    case 'dome': V('dome', 'dome', [150]); lightAt(I, x, y + 40, 40, 120, [1, 0.85, 0.6], 1, 'window'); return;
    case 'flare': V('flr', 'flare', [1]); lightAt(I, x, y, 92, 200, LIGHT.fire, 2.4, 'fire', 0); return;
    case 'dscreen': V('dsc', 'screen', [200, 100]); lightAt(I, x, y + 10, 60, 180, [0.7, 0.8, 1], 1.4, 'sign'); return;
    // (Lucky Mesa's Strip, shared/world3-strip.js: a poolside cabana, the skybridge's span lifted p.z and its towers, a
    // porte-cochere - k 1 a casino's marquee - the adobe resort's pergola, a banner pole on the median)
    case 'cabana': V(`cab:${(p.v || 0) % 4}`, 'cabana', [(p.v || 0) % 4]); lightAt(I, x, y, 34, 60, [1, 0.8, 0.5], 0.8, 'lamp'); return;
    case 'skybridge': { const len = Math.round((p.len || 150) / 2) * 2, z = p.z || 96; V(`sksp:${len}`, 'skySpan', [len], 0, null, { z0: z }); lightAt(I, x, y, z + 30, 130, [1, 0.84, 0.6], 1.1, 'window'); return; }
    case 'sbtower': { const h = p.h || 144; V(`sktw:${h}`, 'skyTower', [h]); lightAt(I, x, y + 20, 40, 120, [1, 0.86, 0.62], 1.2, 'window'); return; }
    case 'porte': { const w = Math.round((p.w || 300) / 8) * 8, d = Math.round((p.d || 96) / 8) * 8, h = p.h || 58, k = p.k ? 1 : 0; V(`porte:${w}:${d}:${h}:${k}`, 'porte', [w, d, h, k]); lightAt(I, x, y, h - 6, 150, k ? [1, 0.45, 0.85] : [1, 0.85, 0.6], k ? 2 : 1.4, k ? 'neon' : 'lamp'); return; }
    case 'pergola': { const w = Math.round((p.w || 380) / 8) * 8, d = Math.round((p.d || 96) / 8) * 8, h = p.h || 60; V(`tperg:${w}:${d}:${h}`, 'timberPergola', [w, d, h]); if (!p.dark) lightAt(I, x, y, h - 14, 140, [1, 0.76, 0.45], 1.3, 'lamp'); return; }   // (p.dark: a desert pull-off's shade ramada, no lamp)
    case 'bannerpole': V(`bpole:${(p.v || 0) % 2}`, 'bannerPole', [(p.v || 0) % 2]); lightAt(I, x, y, 92, 100, [1, 0.86, 0.62], 1.2, 'lamp'); return;
    case 'marquee': V('mrq', 'marquee', []); lightAt(I, x, y + 6, 50, 110, [1, 0.84, 0.5], 1.6, 'neon'); return;
    // (the concept sweep's pieces, props-rural.js: a rest area's block, a campground's bear box and log benches, a
    // substation's transformers and gantries, a mine's headframe)
    case 'restblock': V('restblk', 'restBlock', []); lightAt(I, x, y + 22, 30, 130, [1, 0.84, 0.6], 1.2, 'lamp'); return;
    case 'bearbox': V(`bbox:${qa(p.a || 0, 4).toFixed(2)}`, 'bearBox', [], qa(p.a || 0, 4)); return;
    case 'logbench': { const len = Math.round((p.len || 46) / 4) * 4; V(`lbench:${len}:${qa(p.a || 0, 16).toFixed(2)}`, 'logBench', [len], qa(p.a || 0, 16)); return; }
    case 'transformer': V(`xfmr:${qa(p.a || 0, 4).toFixed(2)}`, 'transformer', [], qa(p.a || 0, 4)); return;
    case 'busgantry': { const w = Math.round((p.w || 96) / 8) * 8; V(`bgan:${w}`, 'busGantry', [w]); return; }
    case 'headframe': V(`hframe:${p.h || 112}`, 'headframe', [p.h || 112]); return;
    case 'arcrib': { const w = Math.round((p.w || 160) / 8) * 8, v = (p.v || 0) % 2; V(`arib:${w}:${v}`, 'arcRib', [w, v]); lightAt(I, x, y + 4, 80, 120, v ? [1, 0.4, 0.85] : [0.4, 0.85, 1], 1.4, 'neon'); return; }
    case 'vidboard': { const w = p.w || 320, h = p.h || 150, z = p.z || 40; put(I, { key: `vid:${w}:${h}:${z}`, recipe: { t: 'sign', k: 'vid', w, h, z }, x, y, ext: [w / 2 + 10, h + z + 20, w / 2 + 10, 10], pi }); lightAt(I, x, y + 12, z + h / 2, w * 1.1, [1, 0.5, 0.72], 2.2, 'neon'); return; }
    case 'carousel': V('crsl', 'carousel', []); lightAt(I, x, y, 44, 170, [1, 0.82, 0.5], 1.8, 'neon'); return;
    case 'kayakrack': V(`kyr:${(p.v || 0) % 3}`, 'kayakRack', [(p.v || 0) % 3]); return;
    case 'dunefence': { const sd = 1 + (seed % 4); V(`dfn:${sd}:${qa(p.a || 0, 16).toFixed(2)}`, 'duneFence', [64, sd], qa(p.a || 0, 16)); return; }
    case 'cportal': {   // (a casino's entrance portal: casinoPortal; its name on the fascia)
      const v = (p.v || 0) % 5, w = clamp(Math.round((p.w || PORTAL.w) / 8) * 8, PORTAL.min, PORTAL.max);
      V(`cptl:${v}:${w}`, 'cportal', [v, w]);
      if (p.name) coverSign(I, { text: String(p.name).slice(0, 18), face: 'civic', lit: true }, x, y + PORTAL.d / 2 + 1, w - 36, PORTAL.fascia + 2);
      lightAt(I, x, y + 10, 34, v === 4 ? 132 : 110, v === 2 ? [0.6, 0.9, 1] : [1, 0.84, 0.5], v === 4 ? 1.6 : 1.15, 'neon');
      return;
    }
    case 'dspeaker': V('spk', 'speaker', []); return;
    case 'upole': {
      const h = 116, hd = p.wx !== undefined ? qa(Math.atan2(p.wy - y, p.wx - x) + PI / 2, 32) : qa(u * PI, 8);
      if (p.wx !== undefined) {
        const dx = Math.round(p.wx - x), dy = Math.round(p.wy - y);
        put(I, { key: `up:${dx}:${dy}:${hd.toFixed(3)}`, recipe: { t: 'wire', h, arm: 14, hd, to: [dx, dy] }, x, y, ext: [Math.max(0, -dx) + 44, h + 44 + Math.max(0, -dy), Math.max(0, dx) + 44, Math.max(0, dy) + 44], pi });
      } else V(`up:${hd.toFixed(3)}`, 'powerPole', [h, 14], hd);
      return;
    }
    case 'solar': V('sol', 'solar', [56, 26]); return;
    case 'rwlight': { const col = { w: '#f0eee0', g: '#3ae070', r: '#e83a30', b: '#3a6ae8' }[p.c] || '#f0eee0'; V(`rw:${p.c}`, 'runwayLight', [col]); lightAt(I, x, y, 6, 50, L01(col), 1.1, 'lamp', 1); return; }
    case 'boulder': {
      const bio = c.biome(x, y), st = c.dist(x, y).style, size = p.s || [20, 26, 34][Math.floor(hh(x, y, 17) * 3)]; // (p.s: an outcrop)
      if (!WILDS.has(st) && !p.rock) { V(`bld:${size}:${seed % 5}`, 'boulder', [seed % 5 + 1, size - 4, pick(['#8a8478', '#7a7068', '#9a9488'], seed / 6)]); return; }
      const isle = SEA_ISLES.has(c.di(x, y)), style = p.style || (isle ? 'basalt' : bio === 3 || st === 'desert' ? 'sandstone' : bio === 5 ? 'basalt' : 'granite'), moss = p.moss || bio === 2 ? 1 : 0, barn = p.barn ? 1 : 0;
      put(I, { key: `rk:${style}:${size}:${seed % ROCK_SEEDS}:${moss}:${barn}`, recipe: { t: 'rock', style, size, s: seed % ROCK_SEEDS, moss: moss ? 0.5 : 0, barn }, x, y, ext: [size * 1.4 + 16, size * 1.8 + 24, size * 1.4 + 16, size + 14], pi });
      return;
    }
    case 'mapboard': V('mapb', 'mapBoard', []); return;
    case 'roadsign': { const k = p.k || 'arrow', hd = qa((p.a || 0) + PI / 2, 8); V(`rsign:${k}:${hd.toFixed(2)}`, 'roadSign', [k], hd); return; }
    case 'fingerpost': V('fpost', 'fingerPost', [], qa(u * PI, 4)); return;
    case 'stand': V('pstand', 'stand', []); return;
    case 'cliff': put(I, { key: `cliff:${p.w}:${p.d}:${p.h}:${p.s || 1}${p.st ? ':' + p.st : ''}${p.relief ? ':r' : ''}${p.rough ? ':g' : ''}`, recipe: { t: 'cliff', w: p.w, d: p.d, h: p.h, s: p.s || 1, st: p.st, ...(p.relief && { rl: 1 }), ...(p.rough && { rg: 1 }) }, x, y, ext: [p.w / 2 + 20, p.d + cliffH({ w: p.w, h: p.h, st: p.st, rl: p.relief }) + 30, p.w / 2 + 20, 20], pi }); return;
    case 'mineportal': V('mport', 'minePortal', []); lightAt(I, x, y + 6, 30, 90, [1, 0.75, 0.4], 0.8, 'lamp'); return;
    case 'minecart': V('mcart', 'mineCart', [], PI / 2); return;
    case 'barrel': V('mbarrel', 'mBarrel', []); return;
    case 'chest': V('mchest', 'chest', [], 0.3); return;
    case 'pickaxe': V('mpick', 'pickaxe', [], 0.6); return;
    case 'crystal': put(I, { key: `crys:${p.size || 20}`, recipe: { t: 'crystal', size: p.size || 20, s: Math.round(x) % 5 }, x, y, ext: [40, 50, 40, 12], pi }); lightAt(I, x, y, 14, 70, [0.4, 0.8, 1], 0.6, 'neon'); return;
    case 'rails': put(I, { key: `rails:${p.len || 200}`, recipe: { t: 'rails', len: p.len || 200 }, x, y, ext: [20, (p.len || 200) / 2 + 10, 20, (p.len || 200) / 2 + 10], pi }); return;
    case 'gatepier': V('gpier', 'gatePier', []); return;   // (a stone gate pier with its urn: Crescent Gardens' gate, WC433)
    case 'greenhouse': V('ghouse', 'greenhouse', []); lightAt(I, x, y, 30, 160, [1, 0.88, 0.62], 1.2, 'window'); return;
    case 'statue': V('gstat', 'gStatue', []); return;
    case 'sculpt': V(`sculpt:${(p.v || 0) % 3}`, 'sculpt', [(p.v || 0) % 3]); return;   // (the museum's forecourt: shared/world3-arts.js)
    case 'easel': V(`easel:${(p.v || 0) % GD.EASEL_PICS}`, 'easel', [(p.v || 0) % GD.EASEL_PICS]); return;   // (the artists on Museum Square: shared/world3-arts.js)
    case 'artstand': V(`artstand:${(p.v || 0) % GD.EASEL_PICS}`, 'artStand', [(p.v || 0) % GD.EASEL_PICS]); return;   // (and their stands: three pictures under an awning)
    case 'gazebo': V('gazebo', 'gazebo', []); lightAt(I, x, y - 10, 60, 120, [1, 0.86, 0.6], 1.0, 'window'); return;
    // (a footbridge's deck is somewhere to stand - the owner, 12-01: "it shows you walking through the bridge ... or you
    // can walk out of the art area and you're still above the water": `deck` [length, width, heading, shape, height, more]
    // is its walking surface, which chunkbake.js deckHeights puts in the chunk's ground heights so people are lifted
    // onto it; p.w: as wide as the tiles it carries - shared/world3-footdecks.js)
    case 'archbridge': { const len = p.len || 120, w = p.w || 26, hd = qa(p.a || 0, 4); V(`abr:${len}:${w}:${hd.toFixed(2)}`, 'archBridge', [len, w, 16], hd, null, { foot: [len, w - 4, hd, 1, 16, 2] }); return; }
    case 'parksign': V('psign', 'parkSign', []); return;
    case 'blanket': put(I, { key: `blanket:${p.v || 0}`, recipe: { t: 'blanket', v: p.v || 0 }, x, y, ext: [24, 20, 24, 20], pi }); return;
    case 'stonelantern': V('slant', 'stoneLantern', [0.7]); lightAt(I, x, y + 2, 24, 80, [1, 0.8, 0.5], 1.1, 'lamp'); return;
    case 'redbridge': { const len = p.len || 110, w = p.w || 24; V(`rbr:${len}:${w}`, 'redBridge', [len, w], 0, null, { foot: [len, w - 6, 0, 1, 18, 1.5] }); return; }
    case 'beehive': V(`bhive:${p.v || 0}`, 'beehive', [p.v || 0]); return;
    case 'raisedbed': V(`rbed:${p.v || 0}`, 'raisedBed', [p.v || 0]); return;
    case 'shed': V('gshed', 'gShed', []); return;
    case 'ladder': V('oladder', 'ladder', [], 0.5); return;
    case 'fruitcrate': V('fcrate', 'fruitCrate', []); return;
    case 'scarecrow': V('scare', 'scarecrow', []); return;
    case 'fallsmall': { const w = p.w || 16, h = p.h || 30; put(I, { key: `curt:${w}:${h}`, recipe: { t: 'curtain', w, h, seed: 7 }, x, y, ext: [w + 24, h + 30, w + 24, 30], pi }); return; }
    case 'steam': { const w = p.w || 80, h = p.h || 50, s = p.s || 1; put(I, { key: `steam:${w}:${h}:${s}`, recipe: { t: 'steam', w, h, s }, x, y, ext: [w / 2 + 14, h + 20, w / 2 + 14, 8], pi }); return; }
    case 'court': { const w = p.w || 256, d = p.d || 240; put(I, { key: `court:${w}:${d}:${p.c1 || ''}:${p.c2 || ''}:${p.k || ''}`, recipe: { t: 'court', w, d, c1: p.c1, c2: p.c2, k: p.k }, x, y, ext: [w / 2 + 2, 2, w / 2 + 2, d + 2], pi }); return; }
    case 'flagpole': {   // (a flag or a banner on its pole - the squares', the forecourts': the pole baked bare where it stood, 20 px west of the prop's spot, its cloth flying live in the wind - liveart.js flagOf; the owner, 11-29: "Flags move with the wind")
      const h = p.h || 110;
      put(I, vitem(`flagp:${h}`, 'flagpole', [h, null], x - 20, y, 0, [3, 4], { pi, flag: [`${p.c || 'stars'}@${h}`, x - 20, y, 0] }));
      return;
    }
    case 'canopy': V(`can:${p.w || 150}:${p.d || 80}`, 'canopy', [p.w || 150, p.d || 80, p.h || 52, 1]); lightAt(I, x, y, 40, 120, [1, 0.9, 0.75], 1.2, 'lamp'); return;
    case 'tnet': V(`tnet:${p.len || 100}:${qa(p.a || 0, 4).toFixed(2)}`, 'tennisNet', [p.len || 100], qa(p.a || 0, 4)); return;
    case 'hoop': V('bhoop', 'basketHoop', [], 0, [18, 4]); return;
    case 'skatepad': { const w = p.w || 640, d = p.d || 480; put(I, { key: `spad:${w}:${d}`, recipe: { t: 'skatepad', w, d }, x, y, ext: [w / 2 + 2, 2, w / 2 + 2, d + 2], pi }); return; }
    case 'qpipe': V(`qp:${p.w || 128}`, 'skateQuarter', [p.w || 128]); return;
    case 'ledge': V(`sl:${p.w || 96}:${p.v || 0}`, 'skateLedge', [p.w || 96, p.v || 0]); return;
    case 'flatbar': V(`fb:${p.w || 96}`, 'skateRail', [p.w || 96]); return;
    case 'kicker': V('kick', 'skateKicker', []); return;
    case 'pyramid': V('pyr', 'skatePyramid', []); return;
    case 'gwall': V(`gw:${p.len || 256}:${p.v || 1}`, 'graffitiWall', [p.len || 256, p.v || 1]); return;
    case 'boombox': V('bbox', 'boombox', []); return;
    case 'aboard': V('chalk', 'chalkboard', []); return;   // (a terrace's menu board: shared/world3-craft.js)
    case 'bleachers': { const len = Math.round((p.len || 120) / 8) * 8, rows = p.rows || 4; V(`blch:${len}:${rows}`, 'bleachers', [len, rows]); return; }
    case 'cliffwall': { const len = Math.round((p.len || 160) / 8) * 8, h = p.h || 70, dp = p.d || 60, sd = p.s || 1, gr = p.stone === 'granite' ? 1 : 0, jn = p.join || 0; put(I, vitem(`cliffw:${len}:${h}:${sd}:${dp}${gr ? ':g' : ''}${jn ? ':j' + jn : ''}`, 'cliffWall', gr || jn ? [len, h, dp, sd, 0, gr, jn] : [len, h, dp, sd], x, y, 0, null, { pi })); return; }
    case 'coastfall': { const w = p.w || 28, drop = p.drop || 66, sd = p.s || 11; putFall(c, I, { key: `fall:c:${w}:${drop}:${sd}${p.kind && p.kind !== 'cliff' ? ':' + p.kind : ''}${p.stone ? ':' + p.stone : ''}`, recipe: { t: 'fall', kind: p.kind || 'cliff', w, drop, seed: sd, mist: p.mist ?? 0.7, ...(p.stone ? { stone: p.stone } : {}) }, x, y, ext: [w / 2 + 80, drop + 130, w / 2 + 80, 50], pi }); lightAt(I, x, y + 10, 12, 130, [0.75, 0.9, 1], 0.5, 'sign', 0); return; }
    case 'wslide': {
      const dx = Math.round(p.dx || 0), len = Math.round(p.len || 240), z0 = p.z || 84, kind = p.kind || 'flume', col = p.c || '#d8342e', wig = 34;
      const x0 = 22 + (dx < 0 ? Math.abs(dx) : 0) + wig;
      V(`wsl:${dx}:${len}:${z0}:${kind}:${col}`, 'waterSlide', [dx, len, z0, kind, col], 0, [x0, 4]);
      return;
    }
    case 'ringfloat': { const col = ['#f06a9a', '#e8c030', '#2fb0d8', '#f08a30'][(p.v || 0) % 4]; V(`rfl:${col}`, 'ringFloat', [col]); return; }
    case 'stower': V('stwr', 'slideTower', [96, 56, 84]); lightAt(I, x, y, 90, 160, [1, 0.9, 0.7], 1.2, 'lamp'); return;
    case 'motelsign': { const text = String(p.text || 'MOTEL').toUpperCase().slice(0, 14), word = String(p.word || 'MOTEL').toUpperCase().slice(0, 7), z = p.z || 60, ci = (p.col || 0) % NEONC.length; put(I, { key: `msign:${text}:${word}:${ci}:${z}`, recipe: { t: 'msign', text, word, ci, z }, x, y, ext: [70, z + 170, 70, 10], pi }); lightAt(I, x, y + 4, z + 70, 220, NEONC[ci].map((q) => q / 255), 2.4, 'neon'); return; }
    // (filed under every chunk its board crosses - a long name drawn past 90 px was cut off at the next chunk's edge: the
    // river run's RIVER RUN - PU; p.wood: a trail sign - planks on posts, its words cut in, never lit: the wilds')
    case 'textsign': { const text = String(p.text || 'SIGN').slice(0, 24), z = p.z || 40, hw = Math.max(90, signHalfW(text) + 10);
      if (p.wood) { put(I, { key: `wsign:${text}:${z}`, recipe: { t: 'sign', text, wood: 1, z, posts: true }, x, y, ext: [hw, z + 50, hw, 10], pi }); return; }
      put(I, { key: `tsign:${text}:${p.bg || ''}:${z}`, recipe: { t: 'sign', text, sx: p.sx || 2, bg: p.bg || '#1a4a8a', fg: p.fg || [255, 226, 90], lit: 1, z, posts: true }, x, y, ext: [hw, z + 40, hw, 10], pi }); lightAt(I, x, y + 4, z, 90, [1, 0.9, 0.6], 0.9, 'sign'); return; }
    case 'bathpav': V('bpav', 'bathPavilion', [0.6]); lightAt(I, x, y + 26, 22, 120, [1, 0.78, 0.46], 1.5, 'lamp'); return;
    case 'onsenlodge': V('olodge', 'onsenLodge', [0.6]); lightAt(I, x, y + 70, 30, 190, [1, 0.76, 0.44], 1.6, 'window'); return;   // (nat5: the onsen at Granite Hot Springs - naturesites.js hotSprings)
    case 'bamboo': { const len = Math.round((p.len || 80) / 8) * 8, hd = qa(p.a || 0, 4); V(`bmb:${len}:${hd.toFixed(2)}`, 'bambooFence', [len, 30], hd); return; }
    case 'koi': return;   // (11-24: no picture standing on the pond - the koi are live ones, waterlife.js koiPond)
    case 'gravelgarden': put(I, { key: 'zen', recipe: { t: 'zen' }, x, y, ext: [70, 50, 70, 50], pi }); return;
    case 'beaverdam': V(`bdam:${p.len || 130}`, 'beaverDam', [p.len || 130]); return;
    case 'gnawstump': V(`gstump:${p.v || 0}`, 'gnawStump', [p.v || 0, 1 + (seed % 5)]); return;   // (the beavers' work round a pond)
    case 'gnawlog': { const len = Math.round((p.len || 90) / 10) * 10, hd = qa(p.a || 0, 8); V(`glog:${len}:${hd.toFixed(2)}`, 'gnawLog', [len, 2], hd); return; }
    case 'hiderack': V(`hrack:${(p.v || 0) % 3}`, 'hideRack', [(p.v || 0) % 3]); return;   // (a hunting camp, a trapper's cabin)
    case 'lodge': V('lodge', 'lodge', []); return;
    case 'boardwalk': { const len = Math.round((p.len || 160) / 8) * 8, w = p.w || 34, hd = p.a !== undefined ? qa(p.a, 32) : PI / 2; V(`bwalk:${len}:${w}:${hd.toFixed(3)}${p.cut ? `:${p.cut}:${p.gaps || ''}` : ''}`, 'boardwalk', p.cut ? [len, w, p.cut, p.gaps || null] : [len, w], hd); return; }
    // (the nature program, 2026-10-20: Highland Woods' trail furniture - shared/world3-trails.js)
    case 'blaze': { const c = BLAZES[p.c || 0] || BLAZES[0]; V(`blz:${c}`, 'trailBlaze', [c]); return; }
    case 'logsteps': { const w = Math.round((p.w || 60) / 4) * 4, hd = qa(p.a || 0, 16); V(`lsteps:${w}:${hd.toFixed(3)}`, 'logSteps', [w], hd); return; }
    case 'logbridge': { const len = Math.max(64, Math.round((p.len || 140) / 8) * 8), hd = qa(p.a || 0, 32); if (p.k === 'sticks') V(`sbr:${len}:${hd.toFixed(3)}:${seed % 3}`, 'stickBridge', [len, seed % 3], hd); else V(`lbr:${len}:${hd.toFixed(3)}`, 'logBridge', [len], hd); return; }   // (k 'sticks': a makeshift bridge of poles - shared/world3-creeks.js)
    case 'ropebridge': { const len = Math.max(96, Math.round((p.len || 240) / 8) * 8), hd = qa(p.a || 0, 32); V(`rbr:${len}:${hd.toFixed(3)}`, 'ropeBridge', [len, 44], hd, null, { foot: [len, 36, hd, 2, 14, Math.min(8, len / 40)] }); return; }
    case 'drinkfount': V('dfnt', 'drinkFountain', []); return;
    case 'cairn': { const v = (p.v || 0) % 3, b = p.big ? 1 : 0; V(`cairn:${v}:${b}`, 'cairn', [v, b]); return; }   // (Granite Peaks: shared/world3-peaks.js)
    case 'stonehut': V('shut', 'stoneHut', []); lightAt(I, x - 36, y - 2, 34, 110, [1, 0.78, 0.48], 0.9, 'window'); lightAt(I, x + 36, y - 2, 34, 110, [1, 0.78, 0.48], 0.9, 'window'); return;
    case 'mtspring': V('mspring', 'mountainSpring', []); return;
    // (the nature program, 2026-10-20, Nature-C1: the Red Rock MX Park - shared/world3-dirt.js)
    case 'tabletop': { const len = Math.round((p.len || 416) / 8) * 8, w = Math.round((p.w || 112) / 4) * 4, h = p.h || 30, rp = p.ramp || 128, hd = qa(p.a || 0, 16); V(`ttop:${len}:${w}:${h}:${rp}:${hd.toFixed(3)}`, 'tabletop', [len, w, h, rp], hd); return; }
    case 'berm': { const h = Math.round((p.h || 18) / 2) * 2, sd = p.side > 0 ? 1 : -1, hd = qa(p.a || 0, 32); V(`berm:${p.len || 64}:${h}:${sd}:${hd.toFixed(3)}`, 'berm', [p.len || 64, h, sd], hd); return; }
    case 'tapeline': { const hd = qa(p.a || 0, 16); V(`tape:${p.len || 128}:${hd.toFixed(3)}`, 'tapeLine', [p.len || 128], hd); return; }
    case 'startgate': { const hd = qa((p.a || 0) + PI / 2, 16); V(`sgate:${p.w || 120}:${hd.toFixed(3)}`, 'startGate', [p.w || 120], hd); return; }
    case 'timingtower': V('ttower', 'timingTower', [], 0, null, { flag: ['check', x, y, 0] }); lightAt(I, x, y, 90, 140, [1, 0.85, 0.55], 1.1, 'window'); return;
    case 'floodmast': V(`flood:${p.h || 220}`, 'floodMast', [p.h || 220]); lightAt(I, x, y, (p.h || 220) + 6, 520, [1, 0.96, 0.86], 2.4, 'lamp'); return;
    case 'rootplate': { const hd = qa(seed * 0.7, 8); V(`rootp:${hd.toFixed(2)}`, 'rootPlate', [], hd); return; }   // (the Highland Enduro's upturned root plate)
    case 'mxtrailer': { const hd = qa(p.a || 0, 4); V(`mxtr:${p.c || 0}:${hd.toFixed(2)}`, 'mxTrailer', [p.c || 0], hd); return; }
    case 'birdhide': { const hd = qa(p.a || 0, 32); V(`bhide:${hd.toFixed(3)}`, 'birdHide', [], hd); return; }   // (Nature-C3: the marsh's bird hide on its piles)
    case 'viewdeck': { const len = Math.round((p.len || 160) / 8) * 8, w = Math.round((p.w || 160) / 8) * 8, hd = qa(p.a || 0, 4); V(`vdeck:${len}:${w}:${hd.toFixed(2)}`, 'viewPlatform', [len, w], hd); return; }   // (Nature-C3: the marsh's viewing platform)
    case 'pier': { const len = p.len || 120, w = p.w || 30, hd = qa(p.a || 0, 4); V(`pier:${len}:${w}:${hd.toFixed(2)}`, 'pier', [len, w], hd); lightAt(I, x + Math.cos(hd) * (len / 2 - 10), y + Math.sin(hd) * (len / 2 - 10), 40, 110, [1, 0.8, 0.5], 1.4, 'lamp'); return; }
    case 'pierrail': { if (p.gap3) return; const len = Math.max(24, Math.round((p.len || 192) / 24) * 24), hd = qa(p.a || 0, 32); V(`prail:${len}:${hd.toFixed(3)}`, 'pierRail', [len], hd, null, { z0: p.z ?? 4 }); return; }
    case 'baitshack': V('bshack', 'baitShack', [0.6], 0, null, { z0: p.z ?? 4 }); lightAt(I, x - 4, y + 26, 24, 110, [1, 0.8, 0.5], 1.4, 'window'); return;
    case 'lifering': V(`lring:${qa(p.a || 0, 4).toFixed(2)}`, 'lifeRing', [], qa(p.a || 0, 4), null, { z0: p.z ?? 4 }); return;
    case 'vinerow': { const len = Math.max(40, Math.round((p.len || 160) / 8) * 8), v = (p.v || 0) % 4; V(`vine:${len}:${v}:${p.kind || 0}:${p.autumn || 0}`, 'vineRow', [len, v + 1, p.kind || 0, p.autumn || 0], qa(p.a || 0, 4)); return; }
    case 'winery': V('winery', 'winery', [0.6]); for (const dx of [-106, -68, -30, 30, 68, 106]) lightAt(I, x + dx, y + 62, 22, 90, [1, 0.78, 0.5], 1.1, 'window'); lightAt(I, x, y + 70, 40, 120, [1, 0.8, 0.55], 1.4, 'lamp'); return;
    case 'barrels': V(`wbar:${qa(p.a || 0, 4).toFixed(2)}`, 'wineBarrels', [], qa(p.a || 0, 4)); return;
    case 'gatearch': { const w = Math.round((p.w || 90) / 4) * 4; V(`garch:${w}:${qa(p.a || 0, 4).toFixed(2)}`, 'gateArch', [w], qa(p.a || 0, 4)); return; }
    case 'clubhouse': V('clubhouse', 'clubhouse', [0.6]); for (const dx of [-90, -42, 42, 90]) lightAt(I, x + dx, y + 64, 24, 90, [1, 0.8, 0.55], 1.1, 'window'); lightAt(I, x, y + 76, 28, 120, [1, 0.85, 0.6], 1.6, 'lamp'); return;
    case 'golfcart': V(`gcart:${qa(p.a || 0, 8).toFixed(2)}:${p.v || 0}`, 'golfCart', [['#f0eee8', '#e8dcc0', '#d8e4e8'][(p.v || 0) % 3]], qa(p.a || 0, 8)); return;
    case 'golfflag': V('golfpin:0', 'golfPin', [false], 0, [2, 2], { flag: ['golf', x, y, p.lift || 0] }); return;   // (the bare pin: its flag flies live - liveart.js)
    case 'balloon': { const pal = (p.v || 0) % 4, up = p.up || 0; V(`balloon:${pal}`, 'hotAirBalloon', [pal, 1], 0, null, up ? { z0: up } : null); lightAt(I, x, y, up + 44, 90, [1, 0.75, 0.45], 1.2, 'lamp', 0); return; }
    case 'balloonlaid': V(`blaid:${(p.v || 0) % 4}:${qa(p.a || 0, 8).toFixed(2)}`, 'balloonLaid', [(p.v || 0) % 4], qa(p.a || 0, 8)); return;
    case 'fan': V(`ifan:${qa(p.a || 0, 8).toFixed(2)}`, 'inflationFan', [], qa(p.a || 0, 8)); return;
    case 'mission': V('mission', 'missionRuins', []); return;
    case 'forklift': V(`fk:${qa(p.a || 0, 4).toFixed(2)}`, 'forklift', ['#e0b030', true], qa(p.a || 0, 4)); return;
    case 'silo': V(`silo:${p.h || 90}`, 'silo', [p.h || 90]); return;
    case 'gantryCrane': { const hd = qa(p.a || 0, 2); V(`gtc:${p.span || 170}:${hd.toFixed(2)}`, 'gantryCrane', [p.span || 170, p.h || 200], hd); return; }
    case 'boxcar': case 'tankcar': { const box = t === 'boxcar', col = (box ? ['#7a3a2e', '#8a5a2a', '#4a5a6a', '#5a4a3a'] : ['#3a3c44', '#2a2c30', '#9a9ea4'])[(p.c || 0) % (box ? 4 : 3)], hd = qa(p.a || 0, 4); V(`${t}:${col}:${hd.toFixed(2)}`, t, [col], hd); return; }   // (freight wagons standing on a siding: The Yards)
    case 'container': { const col = ['#a8402e', '#2f5a8a', '#3a7a4a', '#c8a040', '#6a3a8a'][(p.c || 0) % 5], hd = qa(p.a || 0, 4); V(`cont:${col}:${hd.toFixed(2)}`, 'container', [col, 130], hd); return; }
    case 'boxoffice': V('cont:office', 'container', ['#c8a040', 110]); lightAt(I, x, y + 30, 24, 80, [1, 0.85, 0.6], 0.9, 'window'); return;
    case 'storedplane': { const col = ['#c83a30', '#2a5aa8', '#2a8a6a', '#e8a030', '#7a3a8a'][(p.c || 0) % 5], st = (p.v || 0) % 6 + 1, hd = qa(p.a || 0, 16); V(`spl:${col}:${st}:${hd.toFixed(2)}`, 'airliner', [300, 270, col, st], hd); return; }
    case 'mstall': { const k = (p.v || 0) % 4, col = ['#c8343a', '#2f7a5c', '#2f6ab0', '#e8a030'][(p.c || 0) % 4], hd = qa(p.a || 0, 4); V(`mstall:${k}:${col}:${hd.toFixed(2)}`, 'marketStall', [k, col], hd); lightAt(I, x, y, 34, 110, [1, 0.78, 0.48], 1.1, 'lamp'); return; }   // (the bulb under its canopy, after dark)
    case 'seaarch': { const dry = c.dist(x, y).style === 'desert' || c.biome(x, y) === 3 ? 1 : 0; V(`sarch:${p.w || 150}:${qa(p.a || 0, 8).toFixed(2)}${dry ? ':d' : ''}`, 'seaArch', [p.w || 150, p.d || 56, p.h || 96, 3, dry], qa(p.a || 0, 8)); return; }   // (an arch in the desert is red sandstone, bare - 11-25: the one by the lookout was the sea's grey rock with turf on top)
    // the woods' and the meadows' found pieces (concepts NS1-B, NS1-E; shared/world3-wayside.js places them - their solid
    // parts are the world's own circles): models built at the art pixel (recipe 'va', props-rural.js)
    case 'ruins': { const sd = (p.v || 0) % 3 + 1; put(I, { key: `va:ruins:${sd}`, recipe: { t: 'va', m: 'ruins', a: [sd, RUINS_K] }, x, y, ext: [90, 140, 90, 64], pi }); return; }
    case 'drywall': { const len = Math.max(12, Math.min(64, Math.round((p.len || 88) / 2))), sd = (p.v || 0) % 6 + 1; put(I, { key: `va:dw:${len}:${sd}`, recipe: { t: 'va', m: 'dryWall', a: [len, sd] }, x, y, ext: [len + 8, 44, len + 8, 16], pi }); return; }
    case 'fgate': put(I, { key: 'va:fgate', recipe: { t: 'va', m: 'fieldGate', a: [26] }, x, y, ext: [34, 44, 34, 12], pi }); return;
    case 'stile': put(I, { key: 'va:stile', recipe: { t: 'va', m: 'stile' }, x, y, ext: [24, 50, 24, 22], pi }); return;
    case 'rswing': { const sd = p.side < 0 ? -1 : 1; put(I, { key: `va:swing:${sd}`, recipe: { t: 'va', m: 'swing', a: [sd] }, x, y, ext: [30, 74, 30, 12], pi }); return; }
    // (a stone that stands - taller than a headstone - is drawn MSTONE_UP times its height and a little broader: a megalith
    // over a walker's head, not a post at their shoulder. A fallen one, an altar, a headstone: as laid.)
    case 'mstone': { const up = (p.h || 48) > 20, w = Math.round((p.w || 16) * (up ? 1.2 : 1)), d = p.d || 9, h = Math.round((p.h || 48) * (up ? MSTONE_UP : 1)), sd = (p.v || 0) % 8 + 1, ln = Math.round((p.lean || 0) * 20) / 20; V(`mst:${w}:${d}:${h}:${sd}:${ln}:${qa(p.a || 0, 8).toFixed(2)}`, 'standingStone', [w, d, h, sd, ln], qa(p.a || 0, 8)); return; }
    case 'ferris': V('ferris:0', 'ferrisWheel', [0.7, 0], 0, null, { z0: p.z ?? 4 }); for (const [z, r, c] of [[140, 260, [1, 0.45, 0.85]], [240, 170, [0.5, 0.8, 1]], [50, 170, [1, 0.8, 0.5]]]) lightAt(I, x, y + 2, z, r, c, 1.3, 'neon');   // (lit after dark: the craft pass)
    case 'rods': V(`rods:${qa(p.a || 0, 4).toFixed(2)}`, 'rodHolder', [], qa(p.a || 0, 4), null, { z0: p.z ?? 4 }); return;
    case 'fishtable': V(`ftbl:${qa(p.a || 0, 4).toFixed(2)}`, 'fishTable', [], qa(p.a || 0, 4), null, { z0: p.z ?? 4 }); return;
    case 'creekrail': { if (p.gap3) return; const len = Math.max(40, Math.round((p.len || 120) / 8) * 8), hd = qa(p.a || 0, 32); V(`crail:${len}:${hd.toFixed(3)}`, 'creekRail', [len], hd, null, p.z ? { z0: p.z } : null); return; }
    case 'poolhouse': { const w = p.w || 288, d = p.d || 60; V(`phs:${w}:${d}`, 'poolHouse', [w, d]); lightAt(I, x - w * 0.18 + 11, y + d / 2 + 14, 30, 120, [1, 0.86, 0.62], 1.4, 'window'); lightAt(I, x + w * 0.1, y + d / 2 + 14, 30, 110, [1, 0.86, 0.62], 1.1, 'window'); return; }
    case 'hottub': V(`htub:${p.r || 30}`, 'hotTub', [p.r || 30]); lightAt(I, x, y, 4, 70, [0.55, 0.9, 1], 0.9, 'sign', 0); return;
    case 'diveboard': { const len = p.len || 56, hd = qa(p.a || 0, 4); V(`dvb:${len}:${hd.toFixed(2)}`, 'divingBoard', [len], hd); return; }
    case 'lanerope': { const len = Math.round((p.len || 400) / 8) * 8, hd = qa(p.a || 0, 4); V(`lrope:${len}:${hd.toFixed(2)}`, 'laneRope', [len], hd); return; }
    case 'lounger': { const col = ['#f0eee8', '#2f6ab0', '#e8604a', '#3a9a7a'][(p.v || 0) % 4], hd = qa(p.a || 0, 4); V(`lng:${col}:${hd.toFixed(2)}`, 'lounger', [col], hd); return; }
    case 'swimraft': V('sraft', 'swimRaft', []); return;
    case 'crashpad': V(`cpad:${(p.v || 0) % 4}:${qa(p.a || 0, 8).toFixed(2)}`, 'crashPad', [(p.v || 0) % 4], qa(p.a || 0, 8)); return;   // (Eagle Crag: shared/world3-tarn.js)
    case 'ropecoil': V('rcoil', 'ropeCoil', []); return;
    case 'weir': { const len = Math.round((p.len || 320) / 16) * 16; V(`weir:${len}:${qa(p.a || 0, 32).toFixed(3)}`, 'weir', [len], qa(p.a || 0, 32)); return; }   // (the Long Reach's weir: shared/world3-water.js)
    case 'swimbuoy': V(`sbuoy:${p.v ? 1 : 0}`, 'swimBuoy', [p.v ? 1 : 0]); return;   // (Kestrel Beach: shared/world3-kestrel.js)
    case 'lguard': V(`lgt:${qa(p.a || 0, 4).toFixed(2)}`, 'lifeguard', [], qa(p.a || 0, 4)); return;
    case 'hammock': V(`ham:${p.len || 60}:${qa(p.a || 0, 4).toFixed(2)}`, 'hammock', [p.len || 60], qa(p.a || 0, 4)); return;   // (slung between two palms: World v3's Coral Cay)
    case 'cafetable': V('ctab', 'cafeTable', []); return;
    // (kinds placed in the world that had no case here and were drawn as the fallback crate - the placement lint's
    // crateProp, 12-04: a bar's chalkboard on the pavement, Midtown's news boxes, a vending machine, a formal garden's
    // topiaries, a ghost town's junk, a ferry pier's bollards, a plaza's bin)
    case 'chalkboard': V('chalk', 'chalkboard', []); return;
    case 'newsBox': { const col = ['#2f5aa8', '#c8342e', '#e0b030', '#2f8a5a'][seed % 4]; V(`nbox:${col}`, 'newsBox', [col]); return; }
    case 'vending': { const col = ['#c8242a', '#2f6ab0', '#2f8a5a'][(p.c ?? seed) % 3]; V(`vmac:${col}`, 'vending', [col, 1]); lightAt(I, x, y + 6, 30, 60, [0.9, 0.95, 1], 0.8, 'sign'); return; }
    case 'topiary': { const k = ['ball', 'cone', 'spiral'][seed % 3]; V(`topi:${k}`, 'topiary', [k]); return; }
    case 'debris': V(`trash:${seed % 3 + 1}`, 'trashPile', [seed % 3 + 1]); return;
    case 'mooring': V('bollard', 'mooring', []); return;
    case 'bin': V('bin:1', 'bin', [true]); return;
    case 'chainfence': fenceLine(I, 'chain', x, y, x + (p.tx || 0), y + (p.ty || 0), p.barbed ? { barbed: true } : {}, '', pi); return;   // (p.barbed: an airside's fence)
    case 'fenceline': fenceLine(I, p.kind || 'iron', x, y, x + (p.tx || 0), y + (p.ty || 0), {}, '', pi); return;   // (a hand plan's fence: picket, wood, chain, iron, stone)
    case 'hedgerun': fenceLine(I, 'hedge', x, y, x + (p.tx || 0), y + (p.ty || 0), { h: p.h || 16 }, '', pi); return;
    case 'boathouse': V('bhouse', 'boathouse', [1]); lightAt(I, x, y + 36, 30, 100, [1, 0.8, 0.5], 1.3, 'lamp'); return;
    case 'kayakshack': V('kshack', 'kayakShack', []); lightAt(I, x - 2, y + 18, 18, 80, [1, 0.8, 0.5], 1.1, 'lamp'); return;   // (a river put-in's kayak hire: shared/world3-riverrun.js)
    case 'culvert': { const len = p.len || 96, w = p.w || 64, hd = qa(p.a || 0, 32); V(`rculv:${len}:${w}:${hd.toFixed(3)}`, 'roadCulvert', [len, w, 16, 12], hd); return; }   // (a county road's canal crossing, the lane over it: world3-countyroad.js)
    case 'fbridge': { const len = p.len || 140, w = p.w || 30, hd = qa(p.a || 0, 16); V(`fbr:${len}:${w}:${hd.toFixed(2)}`, 'footbridge', [len, w, 6], hd, null, { foot: [len, w - 6, hd, 0, 6, 0] }); return; }
    case 'cavemouth': { const w = Math.round((p.w || 96) / 4) * 4, h = Math.round((p.h || 72) / 4) * 4, st = p.style === 'sea' ? 1 : 0, dp = p.deep || 0; if (p.arch) { V(`carch:${w}:${h}`, 'caveArch', [w, h]); return; } V(`cmouth:${w}:${h}:${st}${dp ? ':' + dp : ''}`, 'caveMouth', dp ? [w, h, st, dp] : [w, h, st]); return; }   // (Nature-B2: the Redwood Caverns' ways in - shared/world3-caves.js)
    case 'outfall': { const w = Math.round((p.w || 112) / 4) * 4, h = p.h || 34, aw = p.aw || 60; V(`outf:${w}:${h}:${aw}`, 'culvert', [w, h, aw]); return; }   // (the storm drain's outfall on the beach: a stone headwall, its arch to the water - shared/world3-sewers.js)
    case 'rowboat': V(`rowb:${qa(p.a || 0, 8).toFixed(2)}`, 'rowboatS', ['#3f6a7a'], qa(p.a || 0, 8)); return;
    case 'canoe': { const col = ['#b83a2e', '#2f6a8a', '#d8c8a0'][p.c || 0]; V(`canoe:${p.c || 0}:${qa(p.a || 0, 8).toFixed(2)}`, 'canoe', [col], qa(p.a || 0, 8)); return; }
    // a moored yacht, a sailboat at its berth or up on its cradle in a boat yard (World v3's Harbor: shared/world3-harbor.js)
    case 'yacht': { const hd = qa(p.a || 0, 8); V(`yacht:${hd.toFixed(2)}`, 'yacht', [], hd); return; }
    case 'sailboat': { const hd = qa(p.a || 0, 8), len = p.len || 120, sail = p.sail === 0 ? 0 : 1, c = (p.c || 0) % 3, col = ['#f0eee8', '#e4e6ea', '#2a3a5a'][c]; V(`sail:${len}:${sail}:${c}:${hd.toFixed(2)}`, 'sailboat', [len, sail, col], hd); return; }
    case 'swan': V(`swan:${qa(p.a || 0, 8).toFixed(2)}`, 'swan', [], qa(p.a || 0, 8)); return;
    case 'duck': V(`duck:${qa(p.a || 0, 8).toFixed(2)}`, 'duck', [true], qa(p.a || 0, 8)); return;
    case 'heron': put(I, { key: 'heron:0', recipe: { t: 'critter', k: 'heron', f: 0 }, x, y, ext: [24, 44, 24, 10], pi }); return;
    case 'lily': put(I, { key: `lily:${p.v || 0}`, recipe: { t: 'lily', s: (p.v || 0) + 1 }, x, y, ext: [50, 30, 50, 30], pi }); return;
    case 'beachbar': V('bbar', 'beachBar', [0.6]); lightAt(I, x, y + 30, 30, 110, [1, 0.8, 0.5], 1.2, 'window'); return;
    case 'shower': V('bshow', 'beachShower', [1]); return;
    case 'showerhut': V('shut', 'showerHut', []); return;   // (nat5: a campground's shower block - world3-showers.js)
    case 'driftshade': V(`dshade:${p.w || 70}:${p.d || 50}`, 'driftShade', [p.w || 70, p.d || 50]); return;
    case 'stairs': V(`cstairs:${p.len || 120}:${p.h || 80}:${p.k || ''}`, 'cliffStairs', [p.len || 120, p.h || 80, p.w || 28, p.k === 'stone' ? 1 : 0], 0, [((p.w || 28) + 6) / 2, (p.len || 120) + 2]); return;
    case 'logcabin': V('lcab', 'logCabin', [96, 60, 0.6]); lightAt(I, x, y + 8, 22, 120, [1, 0.78, 0.46], 1.4, 'window'); return;
    case 'lookout': { const h = p.h || 110; V(h === 110 ? 'lkout' : `lkout:${h}`, 'lookout', [h, 0.6]); lightAt(I, x, y, h + 20, 140, [1, 0.82, 0.5], 1.2, 'window'); return; }   // (p.h: a taller tower - the woods' fire lookout over the redwoods)
    case 'outcrop': put(I, { key: `oc:${p.style || 'granite'}:${p.w || 80}:${p.d || 50}:${p.h || 46}:${(p.s || 1) % ROCK_SEEDS}${p.j ? ':j' : ''}`, recipe: { t: 'outcrop', style: p.style || 'granite', w: p.w || 80, d: p.d || 50, h: p.h || 46, s: (p.s || 1) % ROCK_SEEDS, j: p.j ? 1 : 0 }, x, y, ext: [(p.w || 80) / 2 + 16, (p.h || 46) + (p.d || 50) / 2 + 20, (p.w || 80) / 2 + 16, (p.d || 50) / 2 + 16], pi }); return;
    case 'rail': fenceLine(I, 'rail', x, y, x + (p.tx || 0), y + (p.ty || 0), {}, '', pi); return;
    case 'chair': V(`chr:${p.v || 0}:${qa(p.a || 0, 8).toFixed(2)}`, 'chair', [p.v || 0], qa(p.a || 0, 8)); return;
    case 'cooler': V(`col:${p.v || 0}`, 'cooler', [p.v || 0], qa(u * TAU, 4)); return;
    case 'woodpile': V('wpile', 'woodpile', [], qa(u * PI, 2)); return;
    case 'surfboard': V(`surf:${p.v || 0}`, 'surfboard', [p.v || 0], qa(0.3 + u, 8)); return;
    case 'towel': put(I, { key: `towel:${p.v || 0}`, recipe: { t: 'towel', v: p.v || 0 }, x, y, ext: [12, 20, 12, 20], pi }); return;
    case 'torch': V('tiki', 'tiki', []); lightAt(I, x, y, 46, 120, LIGHT.fire, 1.6, 'fire', 0); return;
    case 'post': V(`post:${p.h || 46}`, 'post', [p.h || 46]); return;
    case 'delineator': V('dlin', 'delineator', []); return;   // (a desert road's: world3-roadside.js)
    case 'windmill': V(`wmill:${p.h || 120}`, 'windmill', [p.h || 120]); return;
    case 'cropstrip': V(`crop:${p.k}:${seed % 3}`, p.k === 'corn' ? 'cornRow' : 'wheatRow', [seed % 3]); return;   // (a field's edge standing tall: world3-countyroad.js)
    // (the red rock desert's handcrafted places - shared/redrock.js)
    case 'rgate': V(`rgate:${p.w || 120}:${p.wing || 90}:${qa(p.a || 0, 4).toFixed(2)}`, 'ranchGate', [p.w || 120, p.wing || 90], qa(p.a || 0, 4)); return;
    case 'ramada': V(`ramada:${p.w || 120}:${p.d || 80}`, 'ramada', [p.w || 120, p.d || 80, 56]); return;
    case 'rcairn': V(`rcairn:${p.k || 4}:${(p.v || 0) % 3}`, 'redCairn', [p.k || 4, (p.v || 0) % 3 + 1]); return;
    case 'tinshack': V(`tshack:${(p.s || 0) % 3}`, 'tinShack', [(p.s || 0) % 3 + 1]); return;   // (the desert's found places: props-desert.js, world3-wayside.js)
    case 'rustpickup': { const hd = qa(p.a || 0, 16); V(`rpick:${hd.toFixed(2)}`, 'rustPickup', [1], hd); return; }
    case 'hoodoo': { const h = Math.max(30, Math.min(120, Math.round((p.h || 80) / 6) * 6)); V(`hoodoo:${h}:${(p.s || 0) % 12}`, 'hoodoo', [h, (p.s || 0) % 12 + 1]); return; }   // (a banded column under its cap: props-desert.js)
    case 'hawkshadow': V('hawksh', 'hawkShadow', [54]); return;
    case 'gshadow': V(`gsh:${p.w || 200}:${p.h || 70}`, 'groundShadow', [p.w || 200, p.h || 70]); return;
    case 'roadrunner': V(`rrun:${qa(p.a || 0, 8).toFixed(2)}`, 'roadrunner', [], qa(p.a || 0, 8)); return;
    case 'lizard': V(`liz:${qa(p.a || 0, 8).toFixed(2)}`, 'lizard', [], qa(p.a || 0, 8)); return;
    case 'deadtree': V(`dtree:${(p.v || 0) % 3}`, 'deadTree', [(p.v || 0) % 3 + 1, 66]); return;
    case 'rstack': { const w = Math.round((p.w || 90) / 20) * 20, d = Math.round((p.d || 60) / 20) * 20, h = Math.round((p.h || 110) / 20) * 20, s = Math.abs(p.s || 1) % 4;   // (sizes in 20s, four seeds: few sprites to bake)
      const l = p.l ? 1 : 0; put(I, { key: `rst:${w}:${d}:${h}:${s}:${l}`, recipe: { t: 'rstack', w, d, h, s: s + 1, l }, x, y, ext: [w / 2 + 24, h + d / 2 + 24, w / 2 + 24, d / 2 + 24], pi }); return; }   // (a desert road's: world3-roadside.js)
    case 'trough': V('trough', 'trough', []); return;
    case 'stocktank': V(`stk:${p.r || 26}`, 'stocktank', [p.r || 26]); return;   // (the desert's stock tanks: world3-stocktanks.js)
    case 'cattlegrid': V(`cgrid:${qa(p.a || 0, 4).toFixed(2)}`, 'cattleGrid', [64, 28], qa(p.a || 0, 4)); return;   // (a ranch track's, at the road: world3-stocktanks.js)
    case 'hayBale': V('hay:1', 'hayBale', [true], qa(u * PI, 2)); return;
    // (the farm yards: shared/world3-farmyards.js)
    case 'haywagon': V('hwag', 'hayWagon', [], qa(p.a || 0, 4)); return;
    case 'kgarden': V(`kgd:${p.cols || 3}:${p.rows || 2}`, 'cabbages', [p.cols || 3, p.rows || 2]); return;
    case 'festoon': {
      // (shared/world3-festoons.js: the world build made both ends fast and gave the run its slack; the art hangs it so)
      const tx = p.tx || 0, ty = p.ty || 0, h = p.h || 40, k = p.k === 'lantern' ? 1 : p.k === 'cable' ? 2 : p.k === 'wash' ? 3 : 0, en = p.ends || [], e = (en[0] === 'pole' ? 1 : 0) | (en[1] === 'pole' ? 2 : 0) | (en[0] === 'wall' ? 4 : 0) | (en[1] === 'wall' ? 8 : 0);
      const s = festoonSag(p), b = (Math.round(p.x) + Math.round(p.y)) & 1, bw = Math.ceil(s * 0.9 * Math.abs(ty) / (Math.hypot(tx, ty) || 1)) + 2;
      put(I, { key: `fest:${tx}:${ty}:${h}:${k}:${e}:${s}:${bw > 2 ? b : 0}`, recipe: { t: 'festoon', tx, ty, h, k, e, s, b: bw > 2 ? b : 0 }, x, y, ext: [Math.max(0, -tx) + 18 + bw, h + Math.max(0, -ty) + 24, Math.max(0, tx) + 18 + bw, Math.max(0, ty) + 16], pi });
      // the night glow: warm pools along the line where it hangs (red-orange under lanterns), one to three by its length
      const len = Math.hypot(tx, ty), nl = k >= 2 ? 0 : len < 110 ? 1 : len < 200 ? 2 : 3;   // (a bare cable and a washing line light nothing)
      for (let q = 1; q <= nl; q++) { const t = q / (nl + 1); lightAt(I, x + tx * t, y + ty * t, h - s * 4 * t * (1 - t) - 4, k ? 100 : 92, k ? [1, 0.42, 0.28] : [1, 0.78, 0.48], k ? 1.15 : 0.95, 'window'); }
      return;
    }
    case 'cottage': V(`cot:${p.w || 84}:${p.d || 54}:${p.log ? 1 : 0}`, 'cottage', [p.w || 84, p.d || 54, 0.6, p.log ? 1 : 0]); lightAt(I, x, y + 6, 22, 110, [1, 0.8, 0.5], 1.4, 'window'); return;   // (p.log: the hunting lodge's log cabin)
    case 'beacon': { const v = (p.v || 0) % 2; V(`beacon:${v}`, 'beacon', [v, 46, 1]); lightAt(I, x, y, 52, 70, v ? [0.45, 1, 0.55] : [1, 0.4, 0.3], 1.2, 'lamp'); return; }   // (a harbour mouth's light: red to port, green to starboard)
    case 'headstone': V(`hstone:${(p.v || 0) % 4}`, 'headstone', [(p.v || 0) % 4]); return;
    case 'fishboat': { const c = (p.c || 0) % 3, hd = qa(p.a || 0, 8); V(`fboat:${c}:${hd.toFixed(2)}`, 'fishboat', [c], hd); return; }
    case 'netrack': V(`nrack:${p.len || 60}`, 'netRack', [p.len || 60]); return;
    case 'lobsterpots': V(`lpots:${(p.v || 0) % 6}`, 'lobsterPots', [(p.v || 0) % 6]); return;
    case 'seal': { const coat = Math.floor(hh(x, y, 21) * 3); V(`seal:${p.pose || 0}:${coat}:${qa(p.a || 0, 8).toFixed(2)}`, 'seal', [p.pose || 0, coat], qa(p.a || 0, 8), null, { z0: p.z || 0 }); return; }
    case 'gull': V(`gull:${qa(p.a || 0, 8).toFixed(2)}`, 'gull', [], qa(p.a || 0, 8), null, { z0: p.z || 0 }); return;
    case 'crab': V(`crab:${qa(p.a || 0, 8).toFixed(2)}`, 'crab', [], qa(p.a || 0, 8)); return;
    // (the tropics, shared/world3-tropic.js: the thatched bar, a stilt hut, macaws up in the palms (p.z), a turtle and a
    // snorkeler in the shallows, the mangroves, red ginger)
    case 'tbar': V('tbar', 'thatchBar', [0.6]); lightAt(I, x, y + 30, 34, 120, [1, 0.8, 0.5], 1.3, 'window'); return;
    case 'stilthut': { const k = p.tin ? 1 : 0, lf = p.lift || 22; V(`shut:${lf}:${k}`, 'stiltHut', [84, 60, lf, k]); lightAt(I, x, y + 10, lf + 16, 70, [1, 0.8, 0.5], 0.8, 'window'); return; }
    case 'macaw': V(`mcw:${p.k ? 1 : 0}:${p.fly ? 1 : 0}:${qa(p.a || 0, 8).toFixed(2)}`, 'macaw', [p.k ? 1 : 0, p.fly ? 1 : 0], qa(p.a || 0, 8), null, { z0: p.z || 0 }); return;
    case 'turtle': V(`trtl:${qa(p.a || 0, 8).toFixed(2)}`, 'seaTurtle', [1], qa(p.a || 0, 8)); return;
    case 'snorkeler': V(`snkl:${(p.k || 0) % 3}:${qa(p.a || 0, 8).toFixed(2)}`, 'snorkeler', [(p.k || 0) % 3], qa(p.a || 0, 8)); return;
    case 'mangrove': { const sz = p.j ? (p.k >= 1.2 ? 1.6 : 1.35) : p.k >= 1.2 ? 1.3 : 1, j = p.j ? 1 : 0; V(`mgr:${(p.s || 1) % 3}:${sz}:${j}`, 'mangrove', [(p.s || 1) % 3 + 1, sz, j]); return; }   // (j: the jungle's broad-leaved tree)
    case 'ginger': V(`gngr:${(p.s || 1) % 2}`, 'redGinger', [(p.s || 1) % 2 + 1]); return;
    case 'surf': { const len = Math.round((p.len || 160) / 16) * 16, v = p.v ? 1 : 0, w = p.w || 14, sd = (p.s || 1) % 4; put(I, { key: `surf:${len}:${v}:${w}:${sd}`, recipe: { t: 'surf', len, v, w, s: sd }, x, y, ext: v ? [w + 6, len / 2 + 2, w + 6, len / 2 + 2] : [len / 2 + 2, w + 6, len / 2 + 2, w + 6], pi }); return; }
    case 'hedgebox': {
      const w = p.w || 32, d = p.d || 32, h = p.h || 34, fl = p.fl || null;
      put(I, { key: `hbox:${w}:${d}:${h}:${fl || ''}:${seed % 4}`, recipe: { t: 'hbox', w, d, h, s: seed % 4 + 1, fl }, x, y, ext: [w / 2 + 6, d + h + 10, w / 2 + 6, 6], pi });
      return;
    }
    case 'wreck': { const hd = qa(p.a || 0, 16); V(`wreck:${hd.toFixed(2)}`, 'shipwreck', [220, 64, 40], hd); return; }
    case 'driftwood': V(`dw:${p.len || 50}:${qa(p.a || 0, 8).toFixed(2)}`, 'driftwood', [p.len || 50, 1], qa(p.a || 0, 8)); return;
    case 'starfish': case 'urchin': case 'anemone': {
      const v = p.v || 0, col = t === 'starfish' ? ['#d8583a', '#e8a040', '#c84a8a', '#d8583a'][v] : t === 'urchin' ? ['#3a2448', '#5a2a5a', '#3a2448', '#2a3a5a'][v] : null;
      // one starfish in five is a glowing star (concept N8-C): golden, lit from within, a soft pool of light round it
      const glow = t === 'starfish' && hh(x, y, 61) < 0.2;
      put(I, { key: `crit:${t}:${v}${glow ? ':g' : ''}`, recipe: glow ? { t: 'crit', k: t, col: '#f0c040', s: v + 1, glow: 1 } : { t: 'crit', k: t, col, s: v + 1 }, x, y, ext: [12, 12, 12, 12], pi });
      if (glow) lightAt(I, x, y, 3, 64, [1, 0.82, 0.4], 1.3, 'sign');
      return;
    }
    case 'seastack': put(I, { key: `stack:${p.s || 1}:${p.r || 26}:${p.h || 150}`, recipe: { t: 'stack', s: p.s || 1, r: p.r || 26, h: p.h || 150 }, x, y, ext: [(p.r || 26) * 2.3 + 10, (p.h || 150) + 40, (p.r || 26) * 2.3 + 10, (p.r || 26) * 1.7 + 20], pi }); return;
    case 'blowhole': V(`blow:${p.w || 64}:${p.d || 48}`, 'blowhole', [p.w || 64, p.d || 48]); return;   // (the coasts by hand: shared/world3-coast.js)
    case 'sealrock': put(I, { key: `srock:${p.w || 120}:${p.d || 70}`, recipe: { t: 'sealrock', w: p.w || 120, d: p.d || 70, h: 26, s: 3 }, x, y, ext: [(p.w || 120) / 2 + 16, 80, (p.w || 120) / 2 + 16, (p.d || 70) / 2 + 20], pi }); return;
    case 'lantern': V('lant', 'lantern', ['post', 1]); lightAt(I, x, y, 30, 110, [1, 0.78, 0.46], 1.4, 'lamp'); return;
    case 'log': { // a fallen log at the edge of a grove (mossy in the woods)
      // (p.wild: the woods' deadfall, shared/world3-deadfall.js - a fallen forest tree, longer and thicker than a seat by a
      // fire: at a seat's size it was lost in the undergrowth, seen 11-25)
      const len = clamp(Math.round((p.len || 110) / 20) * 20, 80, p.wild ? 220 : 160), hd = qa(p.a || 0, 8), mossy = p.moss || c.biome(x, y) === 2 ? 1 : 0, rad = p.wild ? 15 : 11;
      V(`log:${len}:${hd.toFixed(2)}:${mossy}:${seed % 2}${p.wild ? ':w' : ''}`, 'fallenLog', [len, rad, 1 + (seed % 2), mossy], hd);
      return;
    }
    case 'rootcave': { const v = (p.s || 0) % RW.ROOTCAVE.kinds; put(I, { key: `rootcave:${v}`, recipe: { t: 'rw', k: 'rootcave', s: v }, x, y, ext: [130, 220, 130, 40], pi }); return; }   // (NS1-A: the upturned root mass of a fallen giant, a dark way in - shared/world3-redwoods.js rootCaves3)
    case 'rwstump': { const v = seed % 3; put(I, { key: `rwstump:${v}`, recipe: { t: 'rw', k: 'stump', s: v }, x, y, ext: [40, 50, 40, 30], pi }); return; }   // (an old-growth stump: the heart of a fairy ring)
    case 'rwlog': { const len = clamp(Math.round((p.len || 200) / 24) * 24, 120, 320), v = seed % 2; put(I, { key: `rwlog:${len}:${v}:${p.flip ? 1 : 0}`, recipe: { t: 'rw', k: 'log', s: v, len, flip: p.flip ? 1 : 0 }, x, y, ext: [len / 2 + 40, 80, len / 2 + 40, 20], pi }); return; }   // (a fallen giant)
    case 'cart': case 'stall': case 'produce_a': case 'produce_b': V(`stl:${seed % 3}`, 'umbrella', ['#f0ece4', pick(['#c8343a', '#2f7a5c', '#e8c040'], seed / 6)]); return;
    default: V(`misc:${t}`, 'crate', [1]);
  }
}
// The props are many (every tree is one), so their items are not kept: the index only remembers which props show
// in each chunk (I.propCells), and staticItems makes their items again when that chunk is baked. Their lights are
// kept (small, and needed with or without a bake).
function addProps(c, I) {
  const J = { cells: new Map(), lights: I.lights, byB: new Map(), n: 0 };
  I.propCells = new Map();
  c.M.props.forEach((p, pi) => {
    if (!p || p.t === 'painted') return;
    propItems(c, p, pi, J);
    for (const k of J.cells.keys()) { let l = I.propCells.get(k); if (!l) I.propCells.set(k, (l = [])); l.push(pi); }
    I.n += J.n; J.cells.clear(); J.n = 0;
  });
}
// the items of the props showing in chunk key k (their lights go nowhere: the index has them)
function propItemsIn(c, I, k) {
  const pis = I.propCells.get(k);
  if (!pis) return null;
  const J = { cells: new Map(), lights: new Map(), byB: new Map(), n: 0 }, M = c.M;
  for (const pi of pis) { const p = M.props[pi]; if (p) propItems(c, p, pi, J); }
  return J.cells.get(k) || null;
}
// the art keys a prop is drawn with (tools/placementlint.mjs crateProp: never the fallback crate, `misc:` - 12-04)
export function propKeys(M, pi) {
  const I = staticIndex(M), p = M.props[pi], J = { cells: new Map(), lights: new Map(), byB: new Map(), n: 0 }, out = [];
  if (p) propItems(I.c, p, pi, J);
  for (const l of J.cells.values()) for (const it of l) if (it.pi === pi) out.push(it.key);
  return out;
}
// a prop as it stood, whatever's happened to it since (the page's falling tree: render/carryfx.js)
export function propSprite(M, pi) {
  const I = staticIndex(M), p = M.props[pi], J = { cells: new Map(), lights: new Map(), byB: new Map(), n: 0 };
  if (p) propItems(I.c, p, pi, J);
  for (const l of J.cells.values()) for (const it of l) if (it.pi === pi && it.recipe) return makeStatic(it.recipe);
  return null;
}
// what a smashed prop leaves: a fallen post, a stump, glass and bits (it.pi's prop has .broken)
// What's left lying when a car knocks a thing over (the owner, 11-23: "a visible reaction not just disappear"): the thing
// itself on its side the way it was hit (toppleGBuf), with its pieces round it - glass from a shelter or a phone box,
// soil from a planter, planks from a bench; a tree, a lamp or a pole keeps its own fallen look below
const SHARDS = {
  glass: [[200, 226, 244], [168, 208, 236], [236, 244, 250]], soil: [[92, 64, 40], [70, 50, 32], [60, 110, 50]],
  wood: [[122, 82, 48], [168, 116, 68], [90, 58, 30]], metal: [[120, 124, 132], [80, 84, 92], [200, 60, 50]], paper: [[242, 240, 230], [232, 228, 212], [200, 60, 50]],
};
const SHARD_OF = (t) => (/busstop|phonebox|shelter|vend|atm/.test(t) ? 'glass' : /planter|potted|flowers|produce/.test(t) ? 'soil'
  : /bench|picnic|pallet|crate|lumber|planks|fenceline|cart|rail/.test(t) ? 'wood' : /news|mail|bags|trash/.test(t) ? 'paper' : 'metal');
function brokenVariant(it, p) {
  const a0 = p.broken && p.broken.a !== undefined ? p.broken.a : 0;
  const kind0 = p.broken && p.broken.f ? 'stump' : p.t === 'lamp' || p.t === 'plamp' ? 'pole' : p.t === 'sigpole' ? 'sigpole' : p.t === 'fuelpump' ? 'pump' : PLANTS.has(p.t) ? 'tree' : 'bits';
  if (kind0 === 'bits' && it.recipe && it.recipe.t !== 'topple') {
    const q = qa(a0, 16), e = it.ext || [40, 40, 40, 40], R = Math.max(e[0], e[1], e[2], e[3]) + 60, sh = SHARD_OF(p.t);
    return { key: `tpl:${it.key}:${q.toFixed(2)}:${sh}`, recipe: { t: 'topple', of: it.recipe, a: q, shards: sh, seed: (it.x * 7 + it.y * 13) % 97 | 0 }, x: it.x, y: it.y, z0: 0, ext: [R, R, R, R], pi: it.pi };
  }
  const a = a0, kind = p.broken && p.broken.f ? 'stump' : p.t === 'lamp' || p.t === 'plamp' ? 'pole' : p.t === 'sigpole' ? 'sigpole' : p.t === 'fuelpump' ? 'pump' : PLANTS.has(p.t) ? 'tree' : 'bits';
  const q = qa(a, 16);
  return { key: `deb:${kind}:${q.toFixed(2)}:${p.t}`, recipe: { t: 'debris', kind, a: q, prop: p.t }, x: it.x, y: it.y, z0: 0, ext: kind === 'tree' ? [98, 84, 98, 84] : [68, 58, 68, 58], pi: it.pi };
}
function makeDebris(r) {
  const big = r.kind === 'tree', G = new GBuf(big ? 190 : 130, big ? 160 : 110); G.ax = big ? 95 : 65; G.ay = big ? 80 : 55;   // (a felled tree lies its whole length)
  const c = Math.cos(r.a), s = Math.sin(r.a), put1 = (x, y, col, z = 1, f = F_GROUND) => { const X = Math.round(G.ax + x), Y = Math.round(G.ay + y - z); if (G.inside(X, Y)) G.put(X, Y, col, [0, 0.2, 1], z, null, f); };
  const DK = ramp('#3a3e48', 5, 2), WD = ramp('#6a4a30', 5, 2), GL = ramp('#9fd3ff', 4, 2);
  if (r.kind === 'pole' || r.kind === 'sigpole') {
    for (let k = 0; k < 52; k++) for (let w = -2; w <= 2; w++) put1(c * k - s * w, s * k + c * w, DK[w === -2 ? 3 : w === 2 ? 0 : 2], 2 + (w < 0 ? 1 : 0), 0);
    for (let k = 0; k < 12; k++) for (let w = -5; w <= 5; w++) put1(c * (50 + k) - s * w, s * (50 + k) + c * w, r.kind === 'sigpole' ? [20, 22, 26] : DK[1], 4, 0);
    for (let i = 0; i < 26; i++) put1(c * 56 + (hash(i, 1, 7) - 0.5) * 30, s * 56 + (hash(i, 2, 7) - 0.5) * 24, GL[hash(i, 3, 7) * 4 | 0], 1);
    for (let w = -4; w <= 4; w++) for (let v = -4; v <= 4; v++) if (w * w + v * v < 18) put1(w, v, DK[1], 3, 0);
  } else if (r.kind === 'pump') {   // (a pump blown up: its charred base on a scorch, the housing torn open, bits thrown about)
    const CH = ramp('#2a2624', 5, 2), SC = ramp('#1c1a1a', 4, 2), MT = ramp('#6a6460', 5, 2);
    for (let w = -30; w <= 30; w++) for (let v = -22; v <= 22; v++) { const d = Math.hypot(w, v * 1.35); if (d < 30 && hash(w + 40, v + 40, 17) < 0.85 - d / 45) put1(w, v, SC[hash(w, v, 19) * 4 | 0], 0, 0); }
    for (let w = -8; w <= 8; w++) for (let v = -5; v <= 5; v++) put1(w, v, CH[Math.abs(w) > 6 || Math.abs(v) > 4 ? 1 : 3], 4 + (hash(w + 9, v + 9, 23) * 6 | 0), 0);
    for (let k = 0; k < 14; k++) for (let w = -2; w <= 2; w++) put1(c * k - s * w + 6, s * k + c * w, MT[w < 0 ? 3 : 1], 3 + (k < 4 ? 6 : 1), 0);
    for (let i = 0; i < 34; i++) { const d = 12 + hash(i, 1, 29) * 30, an = r.a + (hash(i, 2, 29) - 0.5) * 3; put1(Math.cos(an) * d, Math.sin(an) * d, (hash(i, 3, 29) < 0.5 ? MT : CH)[1 + (hash(i, 4, 29) * 3 | 0)], 1, 0); }
  } else if (r.kind === 'stump') {
    const R = r.prop === 'redwood' ? 15 : 7, TOP = ramp('#c89a64', 5, 2), BK = r.prop === 'redwood' ? ramp('#7a3a24', 5, 2) : WD;
    for (let w = -R - 1; w <= R + 1; w++) for (let v = -R - 1; v <= R + 1; v++) { const d = Math.hypot(w, v * 1.25); if (d > R + 0.6) continue; const rim = d > R - 1.6; put1(w, v, rim ? BK[w < 0 ? 3 : 1] : TOP[(Math.round(d * 0.9) & 1) ? 2 : 3], rim ? 5 : 6, 0); }
    for (let i = 0; i < 70; i++) { const d = R + 2 + hash(i, 1, 13) * 22, e = (hash(i, 2, 13) - 0.5) * 2.2; put1(Math.cos(r.a + e) * d, Math.sin(r.a + e) * d * 0.8, TOP[1 + (hash(i, 3, 13) * 3 | 0)], 1, 0); }
  } else if (r.kind === 'tree') {
    // (11-30, the smash art: a felled tree was a stick in a dust of green dots) The stump where it stood, the trunk
    // lying the way it fell - tapering, its bark lit along the top - and its crown at the end: clumps of leaves lit
    // from the north-west and dark underneath, torn leaves round it; a palm's head a fan of fronds.
    const palm = /^palm/.test(r.prop || ''), LF = ramp(palm ? '#5f9a3c' : '#4f8f3a', 6, 3), BK = ramp(palm ? '#8a6a48' : '#6a4a30', 5, 2), TOP = ramp('#c89a64', 5, 2);
    // (the same pass: a flattened bush, a flower bed and a cactus fell as a tree too - a sixty-pixel trunk out of a
    // shrub) Each plant family lies as itself: a bush pressed flat with its twigs snapped, a bed's stems and petals
    // trodden into its soil, a cactus's ribbed column on its side.
    const fam = /^(shrub|bush)/.test(r.prop || '') ? 'bush' : /^flowers/.test(r.prop || '') ? 'bed' : r.prop === 'cactus' ? 'cactus' : '';
    if (fam === 'bush') {
      const cl = [];
      for (let i = 0; i < 7; i++) { const u = 4 + hash(i, 1, 21) * 18, v = (hash(i, 2, 21) - 0.5) * 20; cl.push([c * u - s * v, s * u + c * v, 4 + hash(i, 3, 21) * 3]); }
      cl.sort((a, b) => a[1] - b[1]);
      for (const [x, y, rr] of cl) for (let v = -rr; v <= rr; v++) for (let w = -rr; w <= rr; w++) { const d = Math.hypot(w, v * 1.4) / rr; if (d <= 1) put1(x + w, y + v, LF[d > 0.8 ? 0 : (-w - v) / rr > 0.3 ? 3 : (-w - v) / rr > -0.4 ? 2 : 1], 1 + Math.round((1 - d) * 2), F_LEAF); }
      for (let i = 0; i < 7; i++) { const an = r.a + (hash(i, 4, 21) - 0.5) * 2.2, l = 6 + hash(i, 5, 21) * 9; for (let k = 0; k < l; k++) put1(Math.cos(an) * k, Math.sin(an) * k, BK[k & 1 ? 3 : 1], 3, 0); }
      for (let i = 0; i < 26; i++) { const d = hash(i, 6, 21) * 34, an = r.a + (hash(i, 7, 21) - 0.5) * 2.6; put1(Math.cos(an) * d, Math.sin(an) * d, LF[1 + (hash(i, 8, 21) * 3 | 0)], 1, 0); }
      return G;
    }
    if (fam === 'bed') {
      const SOIL = ramp('#5c4028', 4, 2), PET = [[226, 70, 76], [244, 206, 72], [240, 236, 226], [232, 132, 178], [150, 110, 214]];
      for (let v = -9; v <= 9; v++) for (let w = -13; w <= 13; w++) if (w * w / 169 + v * v / 81 < 1 - hash(w, v, 31) * 0.3) put1(w, v, SOIL[1 + ((w * 3 + v * 5) & 1)], 0);
      for (let i = 0; i < 16; i++) { const x = (hash(i, 1, 31) - 0.5) * 22, y = (hash(i, 2, 31) - 0.5) * 14, an = r.a + (hash(i, 3, 31) - 0.5) * 0.9, l = 4 + hash(i, 4, 31) * 5; for (let k = 0; k < l; k++) put1(x + Math.cos(an) * k, y + Math.sin(an) * k, LF[2 + (k & 1)], 1, 0); const col = PET[hash(i, 5, 31) * 5 | 0], hx = x + Math.cos(an) * l, hy = y + Math.sin(an) * l; put1(hx, hy, col, 2); put1(hx + 1, hy, col, 2); put1(hx, hy + 1, col.map((q) => Math.round(q * 0.72)), 1); }
      for (let i = 0; i < 22; i++) { const d = 8 + hash(i, 6, 31) * 24, an = r.a + (hash(i, 7, 31) - 0.5) * 2.4; put1(Math.cos(an) * d, Math.sin(an) * d * 0.8, PET[hash(i, 8, 31) * 5 | 0], 0); }
      return G;
    }
    if (fam === 'cactus') {
      const CG = ramp('#4f8a52', 6, 3), FLESH = ramp('#a8c88a', 4, 2);
      for (let w = -4; w <= 4; w++) for (let v = -3; v <= 3; v++) { const d = w * w + v * v * 1.5; if (d < 17) put1(w, v, d < 7 ? FLESH[2 + ((w + v) & 1)] : CG[w < 0 ? 4 : 2], d < 7 ? 3 : 2, 0); }
      const col = (x0, y0, an, l, hw) => { const ca = Math.cos(an), sa = Math.sin(an); for (let k = 0; k <= l; k++) { const h = k > l - hw ? Math.max(1, l - k + 1) : hw; for (let w = -h; w <= h; w++) put1(x0 + ca * k - sa * w, y0 + sa * k + ca * w, CG[w === -h ? 5 : w === h ? 1 : (w + h) & 1 ? 3 : 4], 3 + (h - Math.abs(w)), 0); } };
      col(c * 9, s * 9, r.a, 34, 4);
      col(c * 24 - s * 4, s * 24 + c * 4, r.a + 1.1, 12, 2); col(c * 30 + s * 4, s * 30 - c * 4, r.a - 1.2, 9, 2);
      for (let i = 0; i < 18; i++) { const d = hash(i, 1, 41) * 44, e = (hash(i, 2, 41) - 0.5) * 30; put1(c * d - s * e, s * d + c * e, hash(i, 3, 41) < 0.4 ? FLESH[2] : CG[2 + (hash(i, 4, 41) * 3 | 0)], 1, 0); }
      return G;
    }
    for (let w = -5; w <= 5; w++) for (let v = -4; v <= 4; v++) { const d = w * w + v * v * 1.4; if (d < 26) put1(w, v, d < 9 ? TOP[2 + ((w + v) & 1)] : BK[w < 0 ? 3 : 1], d < 9 ? 5 : 4, 0); }
    const TL = palm ? 58 : 42;
    for (let k = 8; k < TL; k++) { const hw = palm ? 2 : Math.max(1, Math.round(3.4 - k / TL * 2)); for (let w = -hw; w <= hw; w++) put1(c * k - s * w, s * k + c * w, BK[w === -hw ? 4 : w === hw ? 0 : k % 6 === 0 ? 1 : 2], 3 + (hw - Math.abs(w)), 0); }
    if (palm) {
      for (let f = 0; f < 9; f++) {
        const fa = r.a + (f - 4) * 0.36, fl = 24 + hash(f, 1, 13) * 8, fc = Math.cos(fa), fs = Math.sin(fa);
        for (let k = 0; k < fl; k++) { const hw = Math.round(2.4 * Math.sin(Math.PI * (k + 2) / (fl + 2))); for (let w = -hw; w <= hw; w++) put1(c * TL + fc * k - fs * w, s * TL + fs * k + fc * w, LF[w === 0 ? 5 : w < 0 ? 4 : 2], 2 + (w === 0 ? 1 : 0), F_LEAF); }
      }
      for (let w = -3; w <= 3; w++) for (let v = -3; v <= 3; v++) if (w * w + v * v < 10) put1(c * TL + w, s * TL + v, BK[w < 0 ? 3 : 1], 5, 0);   // (the head's boss)
    } else {
      const x0 = c * (TL + 12), y0 = s * (TL + 12), clumps = [];
      for (let i = 0; i < 12; i++) { const u = (hash(i, 1, 9) - 0.5) * 40, v = (hash(i, 2, 9) - 0.5) * 28; clumps.push([x0 + c * u - s * v, y0 + s * u + c * v, 6 + hash(i, 3, 9) * 4]); }
      clumps.sort((a, b) => a[1] - b[1]);
      for (const [x, y, rr] of clumps) for (let v = -rr; v <= rr; v++) for (let w = -rr; w <= rr; w++) {
        const d = Math.hypot(w, v * 1.3) / rr; if (d > 1) continue;
        const lit = (-w - v * 1.2) / rr;
        put1(x + w, y + v, LF[d > 0.84 ? 1 : lit > 0.5 ? 5 : lit > 0.05 ? 4 : lit > -0.5 ? 3 : 2], 3 + Math.round((1 - d) * 5), F_LEAF);
      }
      for (let i = 0; i < 30; i++) { const d = TL - 10 + hash(i, 5, 9) * 50, e = (hash(i, 6, 9) - 0.5) * 58; put1(c * d - s * e, s * d + c * e, LF[2 + (hash(i, 7, 9) * 3 | 0)], 1); put1(c * d - s * e + 1, s * d + c * e, LF[2], 1); }
    }
  } else {
    // (11-30: it was forty coloured dashes) A low heap of what the thing was made of - chunky pieces with a lit top and a
    // dark side, thrown the way it was hit, a scuff on the ground under them.
    const SH = SHARDS[SHARD_OF(r.prop || '')] || SHARDS.metal;
    for (let i = 0; i < 40; i++) { const d = hash(i, 1, 11) * 18, an = hash(i, 2, 11) * 6.2832; put1(Math.cos(an) * d, Math.sin(an) * d * 0.7, [96, 92, 92], 0); }
    for (let i = 0; i < 16; i++) {
      const d = 3 + hash(i, 3, 11) * 20, an = r.a + (hash(i, 4, 11) - 0.5) * 3.2, x = Math.cos(an) * d, y = Math.sin(an) * d * 0.8, w = 2 + (hash(i, 5, 11) * 3 | 0), h = 1 + (hash(i, 6, 11) * 2 | 0), col = SH[i % 3];
      for (let v = 0; v <= h; v++) for (let u = 0; u < w; u++) put1(x + u, y + v, v === 0 ? col.map((q) => Math.min(255, q + 28)) : v === h ? col.map((q) => Math.round(q * 0.6)) : col, 1 + (h - v), 0);
    }
  }
  return G;
}
// (the nature kit, 11-21: a rock shaped at the art pixel - half the size, each pixel laid over 2 x 2 by the bake - like
// the plants: shaped in world px its grain, moss and outline were halved to speckle)
// Where a fall's water comes from (the owner, 11-21 14:34: "one body of water flowing into the waterfall into another body
// of water"): the river or lake on the ground above its lip (src 1: the fall draws none of its own up there, water.js),
// or nothing - then a spring out of the rock (src 2). Read off the map where the fall stands; a resort's or a garden's
// built fall (stone 'sand') keeps its own pool.
function putFall(c, I, it) {
  const r = it.recipe, wet = (x, y) => { const t = c.at(x, y); return t === T.WATER || t === T.DEEP; };
  if (r.stone !== 'sand') {
    const yy = it.y - 8 - (r.drop || 60), open = wet(it.x, yy - 14) && wet(it.x, yy - 40);
    r.src = open ? 1 : 2; it.key += open ? ':o' : ':s';
  }
  put(I, it);
}
export const MSTONE_UP = 1.5;
export const RUINS_K = 1.4;   // (the woods' ruins: how much bigger than their first drawing - shared/world3-wayside.js lays their solid walls to this)
// the models built at the art pixel (recipe 'va'): the nature pass's missing pieces, placed with the world batch
function artVox(m, a) {
  switch (m) {
    case 'dryWall': return U.dryStoneWall(a[0] || 44, a[1] || 1);
    case 'fieldGate': return U.fieldGate(a[0] || 26);
    case 'stile': return U.stile();
    case 'swing': return U.ropeSwing(a[0] ?? 1);
    case 'ruins': return U.woodRuins(a[0] || 1, a[1] || 1);
    default: return U.dryStoneWall(20, 1);
  }
}
const artRock = (G) => { G.ax *= 2; G.ay *= 2; G.ap2 = 2; return G; };
// (the desert's stone grows dry tufts, thin, and no moss - 11-25: every outcrop wore the same green turf on each ledge)
const DRY_ROCK = new Set(['sandstone', 'redrock']);
// how many pictures a wild boulder or an outcrop of one size and stone draws on (11-25: 4 -> 8; with terrain.js
// BOULDER.kinds / OUTCROP.kinds builds a field of rocks is not one rock repeated - test/rockart.test.js)
export const ROCK_SEEDS = 8;
function makeRock(r) {
  const z = r.size * 0.5;
  return artRock(r.style === 'sandstone' && r.size > 28 ? outcrop(r.s + 3, z * 1.6, z * 1.1, z * 0.9, 'sandstone', {})
    : rockLump(r.s * 7 + r.size, z, r.style, { moss: (r.moss || 0) * 0.8, barnacles: r.barn ? 0.85 : 0, hang: r.barn ? { kind: 'kelp', amount: 0.5 } : undefined }));
}

// ================================================================================================
// signals: mast arms (static) with the head positions for the host's live lamps
// ================================================================================================
function addSignals(c, I) {
  for (const sg of c.M.signals || []) {
    if (!sg) continue;
    if (sg.wire) { spanItem(c, I, sg); continue; }
    const L = Math.hypot(sg.hx - sg.x, sg.hy - sg.y), a = Math.atan2(sg.hy - sg.y, sg.hx - sg.x);
    const Lq = clamp(Math.round(L / 4) * 4, 24, 240), hd = qa(a, 64), ux = Math.cos(hd), uy = Math.sin(hd);
    const ds = (sg.hs || [[sg.hx, sg.hy]]).map(([hx, hy]) => clamp(Math.round(((hx - sg.x) * ux + (hy - sg.y) * uy) / 4) * 4, 12, Lq - 4));
    const heads = [{ x: sg.x + ux * 7.5, y: sg.y + uy * 7.5, z: 55, node: sg.node, edge: sg.edge, pole: true }, ...ds.map((dd) => ({ x: Math.round(sg.x + ux * (dd + 0.5)), y: Math.round(sg.y + uy * (dd + 0.5)), z: 71, node: sg.node, edge: sg.edge }))];
    put(I, vitem(`sg:${Lq}:${hd.toFixed(3)}:${ds.join(',')}`, 'signal', [Lq, ds], sg.x, sg.y, hd, [6, 7], { pi: c.poleOf(sg), heads }));
  }
}
// A span-wire junction (shared/map.js spanSignal; task #431): the wires straight across the streets, pole top to pole
// top, and the heads hanging from them over the incoming lanes, their lenses to the traffic coming in. The poles are
// props ('sigpole' with span: spanPole, drawn as street furniture); one knocked over takes its wires and their heads
// down (spanBroken). The heads carry their lenses' places for the host's lit lamps (chunkbake.js signalLenses) and
// their wire's two poles (pi, pi2: no lit lamp once either is down).
const SPAN_Z = 84, SPAN_SAG = 3, SPAN_HEAD = 30, SPAN_LENS = [19, 12, 5];
const spanZ = (w, dx, dy) => { const ex = w[2] - w[0], ey = w[3] - w[1], t = clamp(((dx - w[0]) * ex + (dy - w[1]) * ey) / (ex * ex + ey * ey || 1), 0, 1); return Math.round(SPAN_Z - SPAN_SAG * 4 * t * (1 - t)); };
function spanItem(c, I, sg) {
  const P = sg.poles || [], X = Math.round(sg.x), Y = Math.round(sg.y), recipe = { t: 'span', wires: [], heads: [] }, heads = [];
  const wp = (sg.wires || []).map(([a, b]) => { recipe.wires.push([P[a][0] - X, P[a][1] - Y, P[b][0] - X, P[b][1] - Y]); return [c.poleAt(P[a][0], P[a][1]), c.poleAt(P[b][0], P[b][1])]; });
  for (const h of sg.heads || []) {
    const dx = h.x - X, dy = h.y - Y, a = +qa(h.a || 0, 16).toFixed(3), nx = Math.cos(a), ny = Math.sin(a), z = spanZ(recipe.wires[h.w], dx, dy) - SPAN_HEAD;
    recipe.heads.push([dx, dy, a, h.w]);
    heads.push({ x: h.x, y: h.y, z: z + SPAN_LENS[1], node: sg.node, edge: h.edge, pi: wp[h.w][0], pi2: wp[h.w][1], nx, ny, lenses: SPAN_LENS.map((lz) => [h.x + nx * 5, h.y + ny * 5, z + lz]) });
  }
  const [x0, y0, x1, y1] = spanBox(recipe.wires);
  put(I, { key: `span:${sg.node}:${X}`, recipe, x: X, y: Y, ext: [10 - x0, SPAN_Z + 14 - y0, x1 + 10, y1 + 10], heads, wp });
}
function spanBox(wires) { let x0 = 0, y0 = 0, x1 = 0, y1 = 0; for (const w of wires) { x0 = Math.min(x0, w[0], w[2]); x1 = Math.max(x1, w[0], w[2]); y0 = Math.min(y0, w[1], w[3]); y1 = Math.max(y1, w[1], w[3]); } return [x0, y0, x1, y1]; }
// the junction with a pole down: the wires still up between standing poles (none: nothing)
function spanBroken(it, M) {
  const up = (i) => !(M.props[i] && M.props[i].broken), keep = it.wp.map(([a, b]) => up(a) && up(b)), to = [];
  if (!keep.some(Boolean)) return null;
  const wires = it.recipe.wires.filter((w, k) => keep[k] && to.push([k, to.length]));
  const at = new Map(to), heads = [], live = [];
  it.recipe.heads.forEach((h, j) => { if (keep[h[3]]) { heads.push([h[0], h[1], h[2], at.get(h[3])]); live.push(it.heads[j]); } });
  return { ...it, key: `${it.key}:${keep.map(Number).join('')}`, recipe: { t: 'span', wires, heads }, heads: live };
}
// a span pole: a dark steel post with a base flange and a cap, the wires tied on just under it
function spanPole() { const m = new Vox(8, 8, SPAN_Z + 6), p = m.mat({ ramp: MAT.metalDark, k: 2, flag: F_THIN }); m.cyl('z', 4, 4, 0, 3, 0, 5, p); m.cyl('z', 4, 4, 0, 2, 5, SPAN_Z + 3, p); m.cyl('z', 4, 4, 0, 2.6, SPAN_Z + 3, SPAN_Z + 5, p); return m; }
// a head hanging from a span wire (the mast arms' heads' housing, backplate and lenses: signalModel), its lenses
// facing a; anchor: under its middle, the hanger's top SPAN_HEAD up
const spanHead = (a) => memo('sph:' + a, () => {
  const m = new Vox(9, 9, SPAN_HEAD + 1), box = m.mat({ ramp: ramp('#2c2c30', 6, 3), k: 2, flag: F_THIN }), back = m.mat({ ramp: ramp('#d8b030', 6, 3), k: 3, flag: F_THIN });
  m.box(1, 1, 1, 8, 8, 23, box); m.box(0, 0, 0, 9, 1, 24, back); m.box(4, 4, 23, 6, 6, SPAN_HEAD + 1, box);
  ['#7a2a26', '#7a6420', '#246a3a'].forEach((q, i) => m.box(3, 8, SPAN_LENS[i] - 2, 6, 9, SPAN_LENS[i] + 2, m.mat({ ramp: ramp(q, 5, 2), k: 1, flag: F_NOCAST })));
  return voxSprite(m, a - PI / 2);
});
function makeSpan(r) {
  const [x0, y0, x1, y1] = spanBox(r.wires), G = new GBuf(x1 - x0 + 24, y1 - y0 + SPAN_Z + 24);
  G.ax = 12 - x0; G.ay = SPAN_Z + 12 - y0;
  for (const [dx, dy, a, w] of r.heads) zPut(G, spanHead(a), G.ax + dx, G.ay + dy, spanZ(r.wires[w], dx, dy) - SPAN_HEAD);
  for (const w of r.wires) wireLine(G, w[0], w[1], SPAN_Z, w[2], w[3], SPAN_Z, SPAN_SAG, [30, 32, 38], true);
  return G;
}
// a sagging wire between two points (ground offsets from G's anchor, heights z0 and z1); grid: a whole art pixel
// tall, on the art grid's rows (G drawn at an even row: chunkbake.js), so it comes through the bake's 2 x 2 pick
// solid instead of in dashes
function wireLine(G, x0, y0, z0, x1, y1, z1, sag, col, grid = false) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0 - (z1 - z0)) * 1.4) + 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n, X = x0 + (x1 - x0) * t, Y = y0 + (y1 - y0) * t, Z = z0 + (z1 - z0) * t - sag * 4 * t * (1 - t);
    for (let j = 0; j <= (grid ? 1 : 0); j++) {
      const px = Math.round(G.ax + X), py = (grid ? Math.round(G.ay + Y - Z) & ~1 : Math.round(G.ay + Y - Z)) + j;
      if (!G.inside(px, py)) continue;
      const k = py * G.w + px;
      if (G.col[k * 4 + 3] && G.z[k] > Z + 2) continue;
      G.put(px, py, col, [0, 0.3, 0.95], Z, null, F_NOCAST);
    }
  }
}
// a utility pole and the four wires back to the previous pole in the line
function makeWire(r) {
  const pole = memo(`upole:${r.h}:${r.arm}:${r.hd}`, () => voxSprite(D.powerPole(r.h, r.arm), r.hd));
  if (!r.to) return pole;
  const [tx, ty] = r.to, c = Math.cos(r.hd), s = Math.sin(r.hd);
  const G = new GBuf(Math.abs(tx) + 80, Math.abs(ty) + r.h + 80); G.ax = Math.max(0, -tx) + 40; G.ay = Math.max(0, -ty) + r.h + 40;
  zPut(G, pole, G.ax, G.ay, 0);
  for (const o of [-r.arm, -6, 6, r.arm]) wireLine(G, o * c, o * s, r.h - 1, tx + o * c, ty + o * s, r.h - 1, 9 + Math.abs(o) * 0.1, [30, 30, 36]);
  return G;
}

// ================================================================================================
// flat things laid on the ground (z ~ 0..2): pools, mosaics, driveways; and upright sign faces
// ================================================================================================
function makeFlat(r) {
  const { w, h } = r, G = new GBuf(w, h); G.ax = Math.round(w / 2); G.ay = Math.round(h / 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c, z = 0, f = F_GROUND | F_WET, n = [0, 0, 1];
    if (r.k === 'pool') {
      const e = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (e < 4) { c = step2(MAT.stone, e < 1 ? 0.45 : 0.75 - e * 0.05, x, y); z = 2; }
      else if (e < 6) { c = MAT.concrete[2]; z = 1; }
      // (still inland water - F_NOCAST - the chunk bake gives it a pond's word, POOL_WORD: it was read as open sea, the
      // sea's waves and glints along the wind over a pool five tiles long - the owner, 10-16, "Mansion pool shimmers in
      // rapid Z shapes")
      else { const p = groundPixel('pool', x + r.s * 31, y, r.s + 3); c = p.c; f = F_WATER | F_GROUND | F_NOCAST; }
      if (r.s % 2 && x > w - 14 && x < w - 8 && y > 8 && y < 16) { c = MAT.chrome[3]; z = 6; f = 0; }   // the ladder
    } else if (r.k === 'mosaic') {
      const dx = x - w / 2, dy = (y - h / 2) * 1.25, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
      if (d > w / 2) continue;
      const ring = Math.floor(d / 6), pet = Math.floor((ang + PI) / (TAU / 8));
      c = d > w / 2 - 3 ? MAT.stone[2] : [[200, 90, 60], [230, 200, 120], [70, 120, 170], [236, 232, 222]][(ring + (ring % 2 ? pet : 0) + r.s) % 4].map((q) => q * (0.85 + hash(x >> 1, y >> 1, 5) * 0.2));
    } else if (r.k === 'patio') {
      const e = Math.min(x, y, w - 1 - x, h - 1 - y), hh = hash(x >> 1, y >> 1, r.s + 77);
      if (r.pk === 'deck') { const b = Math.floor(y / 6), seam = y % 6 === 5 || (x + b * 23) % 47 === 0; c = step2(MAT.woodDock, (seam ? 0.25 : 0.58) + (hash(b, Math.floor((x + b * 23) / 47), r.s) - 0.5) * 0.25 + (e < 2 ? -0.18 : 0), x, y); z = 1; }
      else if (r.pk === 'brick') { const row = Math.floor(y / 4), off = (row & 1) * 4, seam = y % 4 === 3 || (x + off) % 8 === 7; c = seam ? [118, 104, 94] : [[150, 78, 58], [164, 92, 66], [138, 70, 54], [172, 112, 80]][Math.floor(hash(Math.floor((x + off) / 8), row, r.s) * 4)].map((q) => q * (0.92 + hh * 0.12)); if (e < 2) c = MAT.stone[2]; }
      else { const cx = Math.floor((x + (Math.floor(y / 11) & 1) * 7) / 14), cy = Math.floor(y / 11), seam = y % 11 === 10 || (x + (cy & 1) * 7) % 14 === 13; c = seam ? [92, 96, 90] : step2(MAT.stone, 0.42 + hash(cx, cy, r.s + 5) * 0.32, x, y); if (seam && hh > 0.7) c = [70, 96, 52]; }
    } else if (r.k === 'drive') { const p = groundPixel('driveway', x + r.s * 13, y, 4); c = p.c; }
    else if (r.k === 'path') { const p = groundPixel('paver', x, y, 5); c = p.c; }
    else if (r.k === 'tennis') { const p = groundPixel('courtGreen', x, y, 5); c = p.c; if (x % 60 < 2 || y === 4 || y === h - 5) c = [236, 236, 228]; }
    else continue;
    G.put(x, y, c, n, z, null, f);
  }
  return G;
}
// upright boards: billboard adverts, station name boards, price signs
function makeSignBoard(r) {
  if (r.k === 'ad') return upright(adFace(r.w, r.h, ADS[r.ad % ADS.length], r.ad), r.z || 0);
  if (r.k === 'vid') return makeVid(r);
  if (r.k === 'pic') {
    const [pw, ph] = picSize(r.pic, 2), w = pw + 8, h = ph + 8, F = new GBuf(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) F.put(x, y, (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) ? MAT.metalDark[2] : [14, 12, 22], [0, 1, 0.1], 0, null, 0);
    F.ax = 4; F.ay = h - 4;
    paintSigns(F, { neonSigns: [{ pic: r.pic, x: 0, v: 0, s: 2, col: r.col || [255, 80, 200] }] });
    const S = upright(F, r.z || 0);
    const pole = memo('signpost:' + (r.z || 0), () => { const m = new Vox(4, 4, (r.z || 0) + 2), p = m.mat({ ramp: MAT.metalDark, k: 2 }); m.box(1, 1, 0, 3, 3, (r.z || 0) + 2, p); return voxSprite(m); });
    return group([[S, 0, 0, 0], [pole, -Math.round(w * 0.3), -1, 0], [pole, Math.round(w * 0.3), -1, 0]]);
  }
  if (r.wood) return makeWoodSign(r);
  // (wave A1: a board in a sign face at the art pixel - Civic Sans on its panel, or Neon Tube - as wide as its words)
  const t = clean(r.text, 24), fk = r.face || 'civic', neonF = fk === 'neon', fg = rgbOf(r.fg || [236, 240, 248]);
  const P = r.pal ? { ...r.pal } : neonF ? palOf({ p: '#16141e', i: fg, neon: true }) : palOf([r.bg || '#1c2a44', fg]);   // (r.pal: a shop sign's own palette - the towns' false fronts)
  if (!neonF && !r.pal) legible(P);
  const L1 = r.maxW && L0w(t, fk) + 4 > r.maxW / 2 ? layoutSign(t, Math.floor(r.maxW / 2), { face: fk, lines: 2 }) : layoutSign(t, Math.max(L0w(t, fk) + 4, r.w ? Math.floor(r.w / 2) : 0), { face: fk, lines: 1 });   // (r.maxW: as wide as that at most, on two lines if it must)
  // (a neon board: a dark row between its lit rim and the tubes' halo, above and below - the owner, 11-16: the Gaff Hook's
  // rooftop BAR read "Uar", the capital's top tube run into the rim; NEON_PAD)
  const L = neonF ? { ...L1, h: L1.h + 2 * NEON_PAD } : L1;
  const w = L.w * 2, h = L.h * 2, F = new GBuf(w, h);
  paintBoard((x, y, c, e) => F.put(x, y, c, [0, 1, 0.1], 0, e, 0), L, P, 0, 0, { lit: r.lit ? (neonF ? 'neon' : 'panel') : false, night: 0.7 });
  const S = upright(F, r.z || 0);
  if (r.posts) { const pole = memo('signpost:' + (r.z || 0), () => { const m = new Vox(4, 4, (r.z || 0) + 2), p = m.mat({ ramp: MAT.metalDark, k: 2 }); m.box(1, 1, 0, 3, 3, (r.z || 0) + 2, p); return voxSprite(m); }); return group([[S, 0, 0, 0], [pole, -Math.round(w * 0.35), -1, 0], [pole, Math.round(w * 0.35), -1, 0]]); }
  return S;
}

const L0w = (t, fk) => layoutSign(t, 200, { face: fk, lines: 1 }).cw;
export const NEON_PAD = 1;   // (art px clear between a neon board's rim and its words' halo, top and bottom: makeSignBoard)
// half a text sign's board, world px (as makeSignBoard lays it out)
function signHalfW(text) { const t = clean(text, 24), L0 = layoutSign(t, 200, { face: 'civic', lines: 1 }); return layoutSign(t, L0.cw + 4, { face: 'civic', lines: 1 }).w; }
// A trail sign (the owner, 2026-11-13: "it should just be a more appropriate wooden sign" - the wilds' signs): weathered
// planks laid across, their seams and grain, a dark frame, the words cut in and painted cream; two square posts rising
// past the board's top, a little roof of a cap board over it. Nothing lit.
const WOOD_PLANK = [[118, 82, 50], [106, 72, 44], [128, 90, 56], [98, 66, 40]];
function makeWoodSign(r) {
  const t = clean(r.text, 24), P = palOf(['#76502e', [240, 226, 184], [52, 34, 22]]);
  const L0 = layoutSign(t, 200, { face: 'civic', lines: 1 }), L = layoutSign(t, L0.cw + 6, { face: 'civic', lines: 1 });
  const w = L.w * 2, h = (L.h + 2) * 2, F = new GBuf(w, h);
  const plank = (ax, ay) => {
    const row = Math.floor(ay / 4), seam = ay % 4 === 0, c = WOOD_PLANK[row % WOOD_PLANK.length];
    const g = hash(Math.floor((ax + row * 7) / 3), row, 71) - 0.5, knot = hash(ax, ay, 73) > 0.985;
    return seam ? c.map((q) => Math.round(q * 0.62)) : knot ? c.map((q) => Math.round(q * 0.7)) : c.map((q) => Math.round(Math.min(255, q * (1 + g * 0.16))));
  };
  // (the board one art row taller than the words', the words a row down: room for the top plank's seam)
  paintBoard((x, y, c, e) => { void e; const ax = x >> 1, ay = (y >> 1) + 1; F.put(x, y + 2, c === P.p || (ay === 2 && c !== P.i && c !== P.o && c !== P.f) ? plank(ax, ay) : c === P.f ? [58, 38, 24] : c, [0, 1, 0.1], 0, null, 0); }, L, P, 0, 0, { lit: false });
  for (let x = 0; x < w; x++) for (const y of [0, 1]) F.put(x, y, [58, 38, 24], [0, 1, 0.1], 0, null, 0);
  for (let x = 2; x < w - 2; x++) for (const y of [2, 3]) F.put(x, y, plank(x >> 1, 4), [0, 1, 0.1], 0, null, 0);
  const S = upright(F, r.z || 0), z = r.z || 0, top = z + h + 6;
  const post = memo('wsignpost:' + top, () => { const m = new Vox(6, 6, top), p = m.mat({ ramp: MAT.woodDark, k: 3, shade: (x, y, zz) => (Math.round(zz) % 9 === 0 ? -0.7 : 0) }); m.box(1, 1, 0, 5, 5, top - 2, p); m.box(0.5, 0.5, top - 2, 5.5, 5.5, top, p); return voxSprite(m); });
  return group([[S, 0, 0, 0], [post, -Math.round(w / 2) + 4, -1, 0], [post, Math.round(w / 2) - 4, -1, 0]]);
}

// A motel's tall sign (the Pink Mile's, WC423): on one pole, its name lit along the top, the word (MOTEL) stacked letter
// over letter down a board below in its neon colour, an arrow of bulbs pointing in at the drive, VACANCY lit at the
// foot, a star on top
function makeMotelSign(r) {
  const col = NEONC[r.ci || 0], hot = (c) => c.map((q) => Math.min(255, q * 0.62 + 96)), dim = col.map((q) => Math.round(q * 0.28 + 12));
  // (wave A1: the name and VACANCY in Neon Tube at the art pixel - 7 art px letters, a halo round each tube)
  const name = r.text, word = r.word, NM = lineMask(name, 'neon'), VM = lineMask('VACANCY', 'civic'), tw = NM.w * 2, pw = tw + 12, cw = 36, ch = word.length * 24 + 12, vw = VM.w * 2 + 8;
  const W = (Math.max(pw, cw + 42, vw + 8) + 2 + 1) & ~1, Hs = 12 + 26 + ch + 22, cx = Math.round(W / 4 - 5) * 2, F = new GBuf(W, Hs);
  const P = (x, y, c, e = 0) => { if (x >= 0 && y >= 0 && x < W && y < Hs) F.put(x, y, c, [0, 1, 0.1], 0, e ? [c[0], c[1], c[2], e] : null, 0); };
  const panel = (x0, y0, w, h, bg, tube) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = x === 0 || y === 0 || x === w - 1 || y === h - 1, e2 = x === 2 || y === 2 || x === w - 3 || y === h - 3; P(x0 + x, y0 + y, e ? MAT.metalDark[2] : e2 && tube ? hot(tube) : bg, e2 && tube ? 170 : 0); } };
  // the star
  for (let y = 0; y < 11; y++) for (let x = -5; x <= 5; x++) { const dy = Math.abs(y - 5); if ((Math.abs(x) < 1 && dy <= 5) || (dy < 1 && Math.abs(x) <= 5) || Math.abs(x) + dy <= 2) P(cx + x, y, [255, 230, 140], 200); }
  // the name along the top
  const nx = Math.round(W / 4 - pw / 4) * 2;
  panel(nx, 12, pw, 26, [26, 20, 32], col);
  paintLine((px, py, c, e) => P(px, py, c, e ? e[3] : 0), name, 'neon', nx + 6, 16, { 1: hot(col), 4: col.map((q) => Math.round(q * 0.55 + 20)) }, { 1: [...col, 200], 4: [...col, 120] });
  // the word down the board
  const by = 38;
  panel(cx - 18, by, cw, ch, dim, col);
  for (let i = 0; i < word.length; i++) { const lw = textWidth(word[i], { sx: 4, gap: 1 }); drawText((px, py) => P(px, py, [255, 246, 236], 200), word[i], cx - Math.round(lw / 4) * 2, by + 6 + i * 24, { sx: 4, sy: 4, gap: 1 }); }
  // the arrow of bulbs: down the board's side and out to the drive, its head
  const ax = cx + 23, ay1 = by + ch - 6;
  for (let y = by + 4; y <= ay1; y += 3) P(ax, y, (y >> 1) % 3 ? [255, 214, 110] : [255, 250, 220], 190);
  for (let x = ax; x <= ax + 14; x += 3) P(x, ay1, [255, 214, 110], 190);
  for (let k = 0; k < 5; k++) { P(ax + 16 - k, ay1 - k, [255, 230, 140], 200); P(ax + 16 - k, ay1 + k, [255, 230, 140], 200); }
  // VACANCY at the foot
  const vy = by + ch + 2;
  const vx = cx - Math.round(vw / 4) * 2;
  panel(vx, vy, vw, 18, [24, 10, 14], null);
  paintLine((px, py, c) => P(px, py, c, 200), 'VACANCY', 'civic', vx + 4, vy + 2, { 1: [255, 110, 120] });
  const S = upright(F, r.z || 0);
  const pole = memo('msignpole:' + (r.z || 0), () => { const m = new Vox(6, 6, (r.z || 0) + 40), p = m.mat({ ramp: MAT.metalDark, k: 2 }); m.box(1, 1, 0, 5, 5, (r.z || 0) + 40, p); return voxSprite(m); });
  return group([[S, 0, 0, 0], [pole, cx - Math.round(W / 2), -1, 0]]);
}

// ================================================================================================
// the elevated highway: deck pieces per chunk (true heights), pillars, median lamps
// ================================================================================================
const CONC = ramp('#b8b2a6', 6, 3, { dark: 0.5, light: 0.4, shift: 0.15 });
function addDecks(c, I) {
  const M = c.M, L = M.levels;
  if (!L || !L.segs || !L.segs.length) return;
  const cells = new Map(), TM = DECK_LIFT + 24;
  L.segs.forEach((s, i) => {
    const pad = s.hw + 6, x0 = Math.min(s.ax, s.bx) - pad, x1 = Math.max(s.ax, s.bx) + pad, y0 = Math.min(s.ay, s.by) - pad, y1 = Math.max(s.ay, s.by) + pad;
    for (let cy = Math.floor(y0 / CH); cy <= Math.floor(y1 / CH); cy++) for (let cx = Math.floor(x0 / CH); cx <= Math.floor(x1 / CH); cx++) {
      const k = ck(cx, cy); let e = cells.get(k);
      if (!e) cells.set(k, (e = { cx, cy, list: [], bx0: 1e9, by0: 1e9, bx1: -1e9, by1: -1e9 }));
      e.list.push(i); e.bx0 = Math.min(e.bx0, x0); e.by0 = Math.min(e.by0, y0); e.bx1 = Math.max(e.bx1, x1); e.by1 = Math.max(e.by1, y1);
    }
  });
  for (const e of cells.values()) {
    const X0 = Math.max(e.cx * CH, Math.floor(e.bx0)), Y0 = Math.max(e.cy * CH, Math.floor(e.by0)), X1 = Math.min((e.cx + 1) * CH, Math.ceil(e.bx1)), Y1 = Math.min((e.cy + 1) * CH, Math.ceil(e.by1));
    if (X1 <= X0 || Y1 <= Y0) continue;
    const segs = e.list.map((i) => { const s = L.segs[i], ed = M.edges[s.edge] || {}; return [s.ax, s.ay, s.bx, s.by, s.hw, s.za, s.zb, s.ramp ? 1 : 0, ed.nl || 1, ed.median || 0, s.s0 || 0, ed.oneway ? 1 : 0, s.edge]; });
    // (deck: what staticItems needs to draw the barrier pieces smashed through here open - deckBroken)
    put(I, { key: `dk:${e.cx}:${e.cy}`, recipe: { t: 'deck', x0: X0, y0: Y0, w: X1 - X0, h: Y1 - Y0, T: TM, segs }, x: X0, y: Y0, z0: 0, ext: [0, TM, X1 - X0, Y1 - Y0], deck: { X0, Y0, X1, Y1, segs: e.list }, ...(DECK_SEE && { fade: 1, b: DECK_FADE + ((e.cx & 511) * 512 + (e.cy & 511)) % 499999, fy: Y1, fp: [X0, Y1 - 2, X1, Y1] }) });
  }
  // pillars: short piers under the deck's edges, turned with the deck
  const near = (x, y) => { let best = null, bd = 1e9; for (const s of L.segs) { if (!s || s.ramp) continue; let t = (x - s.ax) * s.ux + (y - s.ay) * s.uy; t = clamp(t, 0, s.len); const d = Math.hypot(x - s.ax - s.ux * t, y - s.ay - s.uy * t); if (d < bd) { bd = d; best = s; } } return best; };
  for (const p of M.pillars || []) { if (!p) continue; const s = near(p.x, p.y), hd = s ? qa(Math.atan2(s.uy, s.ux), 16) : 0; put(I, vitem(`pil:${hd.toFixed(2)}`, 'pillar', [DECK_LIFT - 8, 22, 34], p.x, p.y, hd)); }
  // lamps on the ring's median barrier, every ~300 px
  for (const ed of M.edges) {
    if (ed.lvl !== 1 || !ed.median) continue;
    for (let sAt = 150; sAt < ed.len - 60; sAt += 300) {
      const q = ptAt(ed.pts, sAt), hd = qa(q.a + PI / 2, 16);
      put(I, vitem(`dl:${hd.toFixed(2)}`, 'twinLamp', [1], q.x, q.y, hd, null, { z0: DECK_LIFT + 10 }));
      lightAt(I, q.x, q.y, DECK_LIFT + 100, 240, LAMP_LIGHT.twin, 3.4, 'lamp');
    }
  }
}
// a point and direction at arc length s along a polyline of {x, y, s}
function ptAt(pts, s) {
  let i = 1; while (i < pts.length - 1 && pts[i].s < s) i++;
  const a = pts[i - 1], b = pts[i], L = (b.s - a.s) || 1, t = clamp((s - a.s) / L, 0, 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: Math.atan2(b.y - a.y, b.x - a.x) };
}
const RAMP_GROUND = 3, RAMP_WALL = 10;   // (px: a ramp on the ground is the ground's road; its walls rise from here)
const FOOT_Z = 44, FOOT_C = [0.58, 0.64, 0.67];   // (a ramp's foot: up to this height its asphalt is the street's, darker by these, easing to the deck's)
function makeDeck(r) {
  const LIFT = DECK_LIFT, PAR = 8, PH = 8, { x0, y0, w, h } = r, TM = r.T, G = new GBuf(w, h + TM); G.ax = 0; G.ay = TM;
  const BRK = r.brk && r.brk.length ? new Set(r.brk) : null;   // (smashed barrier pieces: '<edge>:<side>:<piece>')
  const S = r.segs.map(([ax, ay, bx, by, hw, za, zb, ramp_, nl, med, s0, ow, edge]) => { const len = Math.hypot(bx - ax, by - ay) || 1; return { ax, ay, len, ux: (bx - ax) / len, uy: (by - ay) / len, hw, za, zb, ramp: ramp_, nl, med, s0, ow, edge }; });
  let bz = 0, bs = null, bd = 0, bu = 0, bt = 0, cand = S;
  // candidate segments per 32 px block (most blocks touch one or two)
  const BW = Math.ceil(w / 32), BH = Math.ceil((h + 1) / 32), blocks = [];
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
    const X = x0 + bx * 32 + 16, Y = y0 + by * 32 + 16;
    blocks.push(S.filter((s) => { let t = (X - s.ax) * s.ux + (Y - s.ay) * s.uy; t = t < 0 ? 0 : t > s.len ? s.len : t; return Math.hypot(X - s.ax - s.ux * t, Y - s.ay - s.uy * t) <= s.hw + 24; }));
  }
  const asph = asphaltTex();
  // (a segment's surface height runs on past its ends along its own slope: round the bend where the next piece of a
  // sloping ramp takes over, the two meet at the same height instead of stepping - no rings across the ramp)
  const zOf = (s, tt) => Math.max(0, (s.za + (s.zb - s.za) * tt / s.len) * LIFT);
  // (a segment's rounded end only fills where no other segment's running surface is - the outside of a bend, a dead
  // end: where a deck's end lay over the ramp carrying on from it, its rim drew a ring of parapet across the road -
  // World v3 step 1, the highway circle)
  const at = (X, Y) => {
    bs = null;
    let body = false;
    for (const s of cand) { const tt = (X - s.ax) * s.ux + (Y - s.ay) * s.uy; if (tt >= 0 && tt <= s.len && Math.abs((X - s.ax) * s.uy - (Y - s.ay) * s.ux) <= s.hw) { body = true; break; } }
    for (const s of cand) {
      const tt = (X - s.ax) * s.ux + (Y - s.ay) * s.uy, t = tt < 0 ? 0 : tt > s.len ? s.len : tt;
      if (body && t !== tt) continue;
      const dx = X - s.ax - s.ux * t, dy = Y - s.ay - s.uy * t, d = Math.sqrt(dx * dx + dy * dy);
      if (d > s.hw) continue;
      const z = zOf(s, tt);
      // (level with each other, the road a ramp joins is the road and the ramp what widens it: a ramp runs in to its
      // node on the road's own centre line, and nearer its middle it took the road's pixels with it - its edge lines
      // drawn across the highway's lanes, the lane dashes gone for the width of it, at every merge and every exit.
      // The road review of 12-12.)
      const level = bs && Math.abs(z - bz) <= 0.6;
      if (!bs || z > bz + 0.6 || (level && ((bs.ramp && !s.ramp) || (bs.ramp === s.ramp && d / s.hw < bd / bs.hw)))) { bz = z; bs = s; bd = d; bu = s.ux * dy - s.uy * dx; bt = t; }
    }
    return bs;
  };
  // inside another segment's running surface (a ramp joining, or the next piece of the same road past this one's
  // rounded end): no parapet there
  const open = (X, Y, z, me) => { for (const s of cand) { if (s === me) continue; const tt = (X - s.ax) * s.ux + (Y - s.ay) * s.uy, t = tt < 0 ? 0 : tt > s.len ? s.len : tt; const d = Math.hypot(X - s.ax - s.ux * t, Y - s.ay - s.uy * t), zz = zOf(s, tt); if (d < s.hw - PAR && Math.abs(zz - z) < 7) return true; } return false; };
  // across a ramp's mouth: just beyond the road's edge on this side is another segment's running surface at its
  // height - the edge line there is dotted, as across a merge or an exit (lat: the pixel's signed distance off s's line)
  const mouth = (X, Y, s, lat, z) => { const k = (lat < 0 ? -1 : 1) * (s.hw - Math.abs(lat) + 10); return open(X - s.uy * k, Y + s.ux * k, z, s); };
  // per pixel: top height (-1 none), surface height, what it is (1 road, 2 parapet, 3 median barrier), colour
  const W = w, H2 = h + 1, top = new Float32Array(W * H2).fill(-1), surf = new Float32Array(W * H2), kind = new Uint8Array(W * H2), rampF = new Uint8Array(W * H2);
  const pc = new Uint8Array(W * H2 * 3), pf = new Uint8Array(W * H2);  // (each pixel's colour and flags, for the slope fill)
  const NUP = [0, 0, 1], NS = [0, 1, 0], AC = [0, 0, 0], FC = [0, 0, 0];             // shared (G.put copies them)
  for (let yy = 0; yy < H2; yy++) for (let xx = 0; xx < W; xx++) {
    const X = x0 + xx, Y = y0 + yy;
    cand = blocks[(yy >> 5) * BW + (xx >> 5)];
    if (!cand.length || !at(X + 0.5, Y + 0.5)) continue;
    const i = yy * W + xx, s = bs, au = Math.abs(bu);
    // a ramp still on the ground is the street's own road (groundbake draws it, joined into the junction it meets):
    // the deck starts where the ramp leaves the ground, and its walls only once it is up past a kerb's height (a low
    // wall at the foot read as the ramp running over the street instead of joining it)
    if (s.ramp && bz <= RAMP_GROUND) continue;
    let k = 1, zz = bz, smashed = false;
    if (bd > s.hw - PAR && !open(X + 0.5, Y + 0.5, bz, s) && !(s.ramp && bz < RAMP_WALL)) {
      // a smashed piece (levels.js barrierKey: side +1 right of the edge's direction): open, a few jagged stubs left
      if (BRK && BRK.has(`${s.edge}:${bu > 0 ? 1 : -1}:${Math.floor((s.s0 + bt) / BARRIER_PIECE)}`)) {
        smashed = true;
        const st = hash(X >> 1, Y >> 1, 61);
        if (bd > s.hw - 2.5 && st > 0.82) { k = 2; zz = bz + 1 + Math.floor(st * 40) % 4; }
      } else { k = 2; zz = bz + PH; }
    }
    else if (s.med && au < s.med / 2) { k = 3; zz = bz + PH + 2; }
    top[i] = zz; surf[i] = bz; kind[i] = k; rampF[i] = s.ramp;
    if (yy >= h) continue;
    let c, f = 0;
    const n = NUP;
    if (k === 2) c = smashed ? step2(CONC, 0.3 + hash(X, Y, 62) * 0.25, X, Y) : step2(CONC, bd > s.hw - 1.5 ? 0.35 : 0.68, X, Y);
    else if (smashed && hash(X >> 1, Y >> 1, 63) > 0.7) c = step2(CONC, 0.32 + hash(X, Y, 64) * 0.3, X, Y);   // (concrete grit where it stood)
    else if (k === 3) c = step2(CONC, au > s.med / 2 - 1.5 ? 0.4 : 0.74, X, Y);
    else {
      const ai = ((Y & 255) * 256 + (X & 255)) * 3; AC[0] = asph[ai]; AC[1] = asph[ai + 1]; AC[2] = asph[ai + 2]; c = AC; f = F_GROUND | F_WET;
      // (a ramp comes up off the street in the street's own dark asphalt and pales to the deck's as it rises: where it
      // left the ground it changed colour at a line across it - the road review of 12-12)
      if (s.ramp && bz < FOOT_Z) { const q = (bz - RAMP_GROUND) / (FOOT_Z - RAMP_GROUND), e2 = q <= 0 ? 0 : q * q * (3 - 2 * q); for (let j = 0; j < 3; j++) AC[j] *= FOOT_C[j] + (1 - FOOT_C[j]) * e2; }
      const sA = s.s0 + bt, dash = sA % 48 < 26, inner = s.hw - PAR;
      const paint = (R) => { c = step2(R, 0.62, X, Y); };
      if (s.med) {
        const lw = (s.hw - s.med / 2) / Math.max(1, s.nl);
        if (Math.abs(au - s.med / 2 - 5) < 1.4) paint(MAT.paintYellow);
        else if (Math.abs(au - (inner - 6)) < 1.3) { if (sA % 20 < 9 || !mouth(X + 0.5, Y + 0.5, s, bu, bz)) paint(MAT.paintWhite); }
        else for (let q = 1; q < s.nl; q++) if (Math.abs(au - s.med / 2 - q * lw) < 1.3 && dash) paint(MAT.paintWhite);
      } else if (Math.abs(au - (inner - 4)) < 1.2) paint(MAT.paintWhite);
      else if (!s.ow && au < 3 && Math.abs(au - 2) < 1) paint(MAT.paintYellow);
      if (hash(X >> 3, Y >> 3, 17) > 0.97 && c === AC) { AC[0] *= 0.86; AC[1] *= 0.86; AC[2] *= 0.86; }
    }
    zw(G, xx, yy + TM - Math.round(zz), c, n, zz, f);
    pc[i * 3] = c[0]; pc[i * 3 + 1] = c[1]; pc[i * 3 + 2] = c[2]; pf[i] = f;
  }
  // a ramp sloping down toward the south spreads over more screen rows than it has rows of road: the rows between
  // one row and the next take the upper one's colour (or the ground under the ramp shows through in stripes)
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < W; xx++) {
    const i = yy * W + xx, tz = top[i], nz = top[i + W];
    if (tz < 0 || nz < 0 || tz - nz > 2.5) continue;               // (nothing below, or a real step: its face is drawn next)
    const r0 = yy + TM - Math.round(tz), r1 = yy + 1 + TM - Math.round(nz);
    if (r1 <= r0 + 1) continue;
    FC[0] = pc[i * 3]; FC[1] = pc[i * 3 + 1]; FC[2] = pc[i * 3 + 2];
    for (let r = r0 + 1; r < r1; r++) zw(G, xx, r, FC, NUP, tz - (r - r0) * 0.5, pf[i]);
  }
  // south faces: where the next row south is lower (or no deck), the deck's edge (and parapet) drops; a ramp's
  // embankment wall goes down to the ground, the elevated deck shows its slab edge only (it stands on pillars)
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < W; xx++) {
    const i = yy * W + xx, tz = top[i];
    if (tz < 0) continue;
    const below = top[i + W], bzz = below < 0 ? 0 : below;
    if (below >= tz - (rampF[i] ? 2.5 : 1)) continue;                       // (ramp pieces meet a hair apart)
    const slab = rampF[i] ? tz : (tz - surf[i]) + 10, depth = Math.min(tz - bzz, slab);
    for (let k = 1; k <= depth; k++) {
      const v = tz - k, row = yy + TM - Math.round(tz) + k;
      zw(G, xx, row, step2(CONC, 0.4 - (k / Math.max(8, depth)) * 0.18 + (k <= 2 ? 0.22 : 0) + (((x0 + xx) % 40) === 0 ? -0.15 : 0), xx, row), NS, v, 0);
    }
  }
  return G;
}
// a 256 px tile of art2 asphalt for the decks
let ASPH = null;
function asphaltTex() {
  if (ASPH) return ASPH;
  ASPH = new Uint8Array(256 * 256 * 3);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const c = groundPixel('asphalt', x, y, 7).c, i = (y * 256 + x) * 3; ASPH[i] = c[0]; ASPH[i + 1] = c[1]; ASPH[i + 2] = c[2]; }
  return ASPH;
}
// write a pixel if it is nearer than what's there
function zw(G, x, y, c, n, z, f, e = null) {
  if (x < 0 || y < 0 || x >= G.w || y >= G.h) return;
  const i = y * G.w + x;
  if (G.col[i * 4 + 3] && G.z[i] > z) return;
  G.put(x, y, c, n, z, e, f);
}

// ================================================================================================
// railway: stations, portals, crossings
// ================================================================================================
function addRail(c, I) {
  // (World v3's main line is a list of loops, M.rails: what two loops share - a platform, a tunnel mouth, a crossing's
  // signals at the same spot - is put once)
  const seen = new Set(), once = (x, y, k = '') => { const key = `${Math.round(x / 16)},${Math.round(y / 16)}${k}`; if (seen.has(key)) return false; seen.add(key); return true; };
  for (const R of c.M.rails || [c.M.rail]) addRailLoop(c, I, R, c.M.rails ? once : () => true);
  for (const R of c.M.arrivals || []) addRailLoop(c, I, R, once, true);   // (World v3's arrival lines - shared/world3-arrivals.js: the platform's furniture and name board; their portals are the tunnels' - client/tunnels.js)
  // (an arrival line's bores: each a grassed hill with a stone portal at its open end - boreMound; the page's own
  // drawing of them, flat bands over the picture, is left off for these: client/tunnels.js, t.baked)
  for (const t of c.M.tunnels || []) {
    if (!t.baked) continue;
    const mo = t.mouths.find((q) => !q.blind);
    if (!mo) continue;
    // (the model's +x out of the mouth; its headwall on the skew so it faces south - MOUND_ART: which of its sides is
    // the world's south, none when the mouth itself looks south or north)
    const hd = qa(Math.atan2(mo.oy, mo.ox), 32), len = Math.round(t.len / 8) * 8, A = MOUND_ART, ch = Math.cos(hd), sh = Math.sin(hd), side = Math.abs(ch) < 0.35 ? 0 : ch > 0 ? 1 : -1;
    const tw = t.twin || 0, W = A.w + tw;   // (a double line's two bores in one hill: the main line's - world3-stations.js mouthHills)
    const L = Math.max(96, len) + A.back + A.skew * Math.abs(side), px = L - A.skew * Math.abs(side);
    // (the pivot: the headwall's far corner, on the bore's own mouth line - the hill stands out past it on its north
    // side, so the bore's rock, laid square to the line, is all under it)
    const at = (xm, ym) => [mo.x + ch * (xm - px) - sh * (ym - W / 2), mo.y + sh * (xm - px) + ch * (ym - W / 2)];
    // (its skin: the ground it stands in - sand beside it: the desert's, or a beach's)
    let sand = 0, all = 0;
    for (const sd of [-1, 1]) for (let u = -40; u >= -(len + 24); u -= 32) { const tl = c.at(mo.x + ch * u - sh * sd * (W / 2 + 24), mo.y + sh * u + ch * sd * (W / 2 + 24)); all++; if (tl === T.SAND) sand++; }
    const style = sand * 2 > all ? (c.dist(mo.x, mo.y).style === 'desert' ? 1 : 2) : 0;
    put(I, vitem(`bmound:${len}:${t.id % 4}:${side}:${style}:${tw}:${hd.toFixed(3)}`, 'boreMound', [len, 1 + t.id % 4, side, style, tw], mo.x, mo.y, hd, [px, W / 2]));
    for (const sd of [-1, 1]) { const y = W / 2 + sd * (A.lampY + tw / 2), [lx, ly] = at(moundFace(y, side, L, tw) + 6, y); lightAt(I, lx, ly, A.lampZ, 110, [1, 0.84, 0.55], 1.6, 'lamp'); }
  }
  if (c.M.railXings) crossingSignals(I, c.M.railXings);   // (every loop's crossings, once each)
  if (c.M.railHubs) railHubs(I, c.M.railHubs);
  for (const t of c.M.lifeguards || []) put(I, vitem('lgt', 'lifeguardTower', [], t.x, t.y, 0, null, { flag: ['guard', t.x + GUARD_POLE[0], t.y + GUARD_POLE[1], 0] }));   // (H35: World v3's beach towns, shared/world3-beach.js)
  if (c.M.townKit) townKit(c, I, c.M.townKit);
}
// (H33) World v3's stations, one per name: the station building on its forecourt (the map point), lit, with the station's
// name over its door, and a footbridge over the tracks between each pair of platforms that face each other.
const STATION_TURNS = 64;
function railHubs(I, hubs) {
  for (const h of hubs) {
    if (h.el) continue;   // (the El's station: addEl)
    // (H35) the station house: its platform-side canopy toward the tracks, its doors and clock gable on the street side
    // (its turn, the canopies', the benches' and the footbridges' match the track's to within 3 degrees - STATION_TURNS:
    // the owner, 10-16, "Stations at an angle look awkward": at 16 turns a station's canopies stood 11 degrees off its track)
    const hd = qa(h.a - PI / 2, STATION_TURNS), ox = Math.cos(h.a) * 18, oy = Math.sin(h.a) * 18;
    put(I, vitem(`sth:${hd.toFixed(3)}`, 'stationHouse', [1, 140], h.x + ox, h.y + oy, hd));
    lightAt(I, h.x + Math.cos(h.a) * 70, h.y + Math.sin(h.a) * 70, 60, 140, [1, 0.85, 0.6], 1.5, 'sign');
    lightAt(I, h.x - Math.cos(h.a) * 20, h.y - Math.sin(h.a) * 20, 70, 150, [1, 0.94, 0.8], 1.3, 'lamp');
    // (its name board on the side the camera sees, just south of the house: north of it - at the doors on a street side to
    // the north - the house stood over it, the owner's 11-06 "station with the sign hidden"; along the house, clear of the
    // footbridge's flights coming down by it)
    const hy = h.y + oy + 46 * Math.abs(Math.sin(h.a)) + 70 * Math.abs(Math.cos(h.a)) + 16, fl = [];
    for (const f of h.bridges || []) for (const e of f.ends || [{ fx: f.x, fy: f.y, tx: f.x, ty: f.y }]) fl.push(e);
    const clear = (x, y) => { let d = 1e9; for (const e of fl) { const dx = e.tx - e.fx, dy = e.ty - e.fy, t = clamp(((x - e.fx) * dx + (y - e.fy) * dy) / (dx * dx + dy * dy || 1), 0, 1); d = Math.min(d, Math.hypot(e.fx + dx * t - x, e.fy + dy * t - y)); } return d; };
    let hb = null;
    for (const k of [0, 1, -1]) { const x = h.x + ox + Math.sin(h.a) * k * 112, y = hy - Math.cos(h.a) * k * 112, d = clear(x, y); if (!hb || d > hb.d) hb = { x, y, d }; if (d > 100) break; }
    // (and at doors on the street side to the south it stands on its posts in front of them; on the platforms' side, up over
    // their canopies' roofs)
    const hz = Math.sin(h.a) > 0.3 ? 26 : 64;
    put(I, { key: `stb:${h.name}:${hz}`, recipe: { t: 'sign', text: h.name.replace(/ Station$/, ''), sx: 1, bg: '#1c2a44', lit: true, z: hz, posts: true }, x: Math.round(hb.x), y: Math.round(hb.y), ext: [80, hz + 34, 80, 12] });
    for (const f of h.bridges || []) {
      const fh = qa(f.a, STATION_TURNS);
      if (!f.ends) { put(I, vitem(`fbr:${f.len}:${fh.toFixed(3)}`, 'footbridge', [f.len, 30, 6], f.x, f.y, fh)); continue; }
      // (up over the tracks, a flight from each platform: world3-rail.js stationFootbridges)
      const Z = Math.round(f.z * DECK_Z), L = Math.round(Math.hypot(f.ends[0].tx - f.ends[0].fx, f.ends[0].ty - f.ends[0].fy));
      put(I, vitem(`sbr:${f.len}:${Z}:${fh.toFixed(3)}`, 'stationBridge', [f.len, Z, 1], f.x, f.y, fh));
      for (const e of f.ends) { const eh = qa(e.a, STATION_TURNS); put(I, vitem(`els:${L}:${Z}:${eh.toFixed(3)}`, 'elStairs', [L, Z, 1], e.fx + Math.cos(e.a) * (L / 2 + 10), e.fy + Math.sin(e.a) * (L / 2 + 10), eh)); }
      lightAt(I, f.x, f.y, Z + 26, 140, [1, 0.92, 0.75], 1.3, 'lamp', 1);
    }
  }
}
// on a station footbridge's flight (or its landing)?
const FLIGHTS = new WeakMap();
function onFlight(M, p) {
  let F = FLIGHTS.get(M);
  if (!F) { F = []; for (const h of M.railHubs || []) for (const f of h.bridges || []) for (const e of f.ends || []) F.push(e); FLIGHTS.set(M, F); }
  for (const e of F) {
    const dx = e.tx - e.fx, dy = e.ty - e.fy, l2 = dx * dx + dy * dy || 1, t = Math.max(-0.1, Math.min(1.3, ((p.x - e.fx) * dx + (p.y - e.fy) * dy) / l2));
    if (Math.hypot(e.fx + dx * t - p.x, e.fy + dy * t - p.y) < 34) return true;
  }
  return false;
}
function addRailLoop(c, I, R, once, arrival = false) {
  if (!R || !R.pts) return;
  for (const st of R.stations || []) {
    if (!once(st.x, st.y, st.side)) continue;
    if (st.el) continue;   // (up on the El: its stairs and platforms are addEl's)
    if (st.under) {
      const k = st.kiosk;
      if (k) {
        const lx = (x) => (k.flip ? k.x0 + k.w - x : k.x0 + x);
        put(I, vitem('sk:' + (k.flip ? 1 : 0), 'subwayKiosk', [1, k.flip ? 1 : 0], k.x0 + 64, k.y0 + 48, 0));
        for (const x of [8, 120]) lightAt(I, lx(x), k.y0 + 16, 54, 110, [1, 0.86, 0.6], 1.6, 'lamp');
        lightAt(I, lx(64), k.y0 + 20, 34, 70, [0.7, 0.85, 1], 1.1, 'sign');
        lightAt(I, lx(104), k.y0 + 62, 6, 60, [1, 0.85, 0.6], 1.2, 'sign');
        continue;
      }
      const p = st.platform;
      if (!p) continue;
      put(I, vitem('ent', 'stationEntrance', [1, '#f28c28'], p.x, p.y, 0));
      lightAt(I, p.x, p.y + 10, 50, 120, [1, 0.85, 0.6], 1.4, 'sign');
      continue;
    }
    const L = st.half || 112, sd = st.side;
    // (a window of the world holds only its own stretch of each loop: a station off it has nothing here - railAt's gap)
    const at = (d, off) => { const q = railAt(R, st.s + d); return { x: q.x - Math.sin(q.a) * sd * off, y: q.y + Math.cos(q.a) * sd * off, a: q.a, gap: q.gap }; };
    const ok = (p) => { if (p.gap) return false; const t = c.at(p.x, p.y); return t !== T.ROAD && t !== T.BUILDING && t !== T.WALL && t !== T.BRIDGE && !onFlight(c.M, p); };
    const cl = Math.round(L * 0.7 / 8) * 8;
    for (const f of [-0.42, 0.42]) { const p = at(f * L, 80); if (!ok(p)) continue; const hd = qa(p.a, STATION_TURNS); put(I, vitem(`pcan:${cl}:${hd.toFixed(3)}`, 'platformCanopy', [cl, 40, 1], p.x, p.y, hd)); lightAt(I, p.x, p.y, 52, 160, [1, 0.94, 0.8], 1.5, 'lamp'); }
    for (const f of [-0.85, -0.12, 0.12, 0.85]) { const p = at(f * L, 62); if (!ok(p)) continue; const n = Math.atan2(Math.cos(p.a) * sd, -Math.sin(p.a) * sd); put(I, vitem(`bn:${qa(n + PI / 2, STATION_TURNS).toFixed(3)}`, 'bench', [], p.x, p.y, qa(n + PI / 2, STATION_TURNS))); }
    for (const f of [-0.96, -0.6, 0.6, 0.96]) { const p = at(f * L, 98); if (!ok(p)) continue; put(I, vitem('lp:cast:1', 'lampPost', ['cast', 1], p.x, p.y)); lightAt(I, p.x, p.y + 2, 76, 180, LAMP_LIGHT.cast, 3, 'lamp'); }
    const rb = arrival ? null : routeBoardAt(R, st, c.at);   // (where the trains go: server/systems/trains.js reads it out; an arrival line has no timetable)
    if (rb) { put(I, vitem('rboard', 'routeBoard', [], rb.x, rb.y, 0)); lightAt(I, rb.x, rb.y - 4, 30, 60, [0.75, 0.85, 1], 0.9, 'sign'); }
    // the name board by the platform's outer edge (the owner's 11-06: at the track's edge it was hidden - under the canopy's
    // roof on a platform south of its track, behind a train standing at one north of it): on its posts at the front of a
    // platform south of the track, up over the canopy's roof at the back of one north of it (tools/visaudit.mjs)
    const mid = at(0, 100), bz = Math.cos(mid.a) * sd > 0 ? 26 : 64;
    if (ok(mid) && Math.abs(Math.cos(mid.a)) > 0.6) put(I, { key: `stb:${st.name}:${bz}`, recipe: { t: 'sign', text: st.name.replace(/ Station$/, ''), sx: 1, bg: '#1c2a44', lit: true, z: bz, posts: true }, x: mid.x, y: mid.y, ext: [80, bz + 34, 80, 12] });
  }
  // tunnel mouths where the line goes under (not where a hill over the mouth brings its own portal: mouthHills)
  if (arrival) return;
  const pts = R.pts, n = pts.length, hills = (c.M.tunnels || []).filter((t) => t && t.main && t.baked).map((t) => [t.mouths[0], (t.hw || 40) + 24]);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    if (!!p.under === !!q.under || p.elevated || q.elevated || Math.hypot(q.x - p.x, q.y - p.y) > RAIL_GAP || !once(p.x, p.y, 'p')) continue;   // (the El's top: no mouth; nor across a window's edge)
    if (hills.some(([mo, r]) => Math.hypot(mo.x - p.x, mo.y - p.y) < r)) continue;
    // (turned to the track's own heading - 32 steps left it up to 5.6 degrees off - and its mouth on the track's line: the
    // model is 88 across, its middle 44 - 52 was the middle of the 104 it was once - 12-04, the owner's 11-25 note)
    const a = Math.atan2(q.y - p.y, q.x - p.x) + (p.under ? PI : 0), hd = qa(a, 256);
    put(I, vitem(`ptl:${hd.toFixed(3)}`, 'portal', [100], p.x, p.y, hd, [67, 44]));
  }
  // level crossings: the signal posts (the barrier arms are live: items carry `xing`)
  if (!c.M.railXings) crossingSignals(I, R.crossings || []);
}
function crossingSignals(I, list) {
  for (const x of list) {
    const ta = x.a ?? 0, ux = Math.cos(ta), uy = Math.sin(ta), nx = -uy, ny = ux, off = (x.hw || 80) + 24, out = x.arm ? x.arm - 20 : 46;
    for (const sg of [-1, 1]) {
      let px = x.x + ux * sg * off + nx * sg * out, py = x.y + uy * sg * off + ny * sg * 46, hd = qa(ta + (sg < 0 ? PI : 0), 16);
      // (World v3's crossings know their road: the signal beside its gate's pivot, across the road - mapcore.js crossingGate)
      if (x.ra !== undefined) { const g = crossingGate(x, sg); px = g.px - g.dx * 18 - g.ux * sg * 20; py = g.py - g.dy * 18 - g.uy * sg * 20; hd = qa(Math.atan2(-g.dy, -g.dx), 16); }
      put(I, vitem(`xs:${hd.toFixed(2)}`, 'crossingSignal', [0, 0], px, py, hd, [12, 4], { xing: { x: x.x, y: x.y, a: ta, hw: x.hw, side: sg } }));
      lightAt(I, px, py, 40, 60, [1, 0.2, 0.15], 0.6, 'sign', 1);
    }
  }
}

// ================================================================================================
// the El (World v3's main line over Midtown's Trestle Street, the owner's RW1/RW2; shared/world3-rail.js elFurniture
// lays M.el): the deck in pieces along x - its two tracks on the steel plate between riveted girders, walkways at the
// edges - up on steel bents; the inclines at either end on concrete retaining walls down to the portals; at a station
// the platforms out over the pavements under their canopies, the stair towers down to the street
// ================================================================================================
// (how tall a cliff piece is drawn: a granite crag's wall along a band of the relief - rl, solid rock behind it - half
// as tall again; a face placed by hand stands alone, with ground you can walk north of it, and keeps the height and the
// steps its solid shape was cut to: shared/cliffshape.js, test/cliffs.test.js)
export const CRAG_TALL = 1.5, isCrag = (r) => !!r.rl && r.st !== 'sandstone' && r.st !== 'basalt', cliffH = (r) => (isCrag(r) ? Math.round(r.h * (r.w >= 160 ? CRAG_TALL : r.w >= 96 ? (1 + CRAG_TALL) / 2 : 1)) : r.h);   // (a short run keeps its height: half as tall again it stood like a pillar)
const EL_PIECE = 128, EL_HW = 104, EL_STA_HW = 168, EL_STA_LEN = 400;
// What stands over the street on legs fades as a building does when you are on the ground under or beside it (the
// owner, 11-25: "see under elevated platforms like this railroad bridge ... highways ... like we do behind
// buildings"): the El's deck pieces and the highway decks get fade ids between the buildings' and the trees' (host.js
// EL_FADE), a foot line along their south edge (fy), and no footprint to speak of - a deck's picture lies north of
// the ground it stands over. The bents and piers stay.
export const EL_FADE = 4e5, DECK_FADE = 5e5;
// OFF for now (the owner, 11-25 09:03, of the picture under a highway deck: "The highway/bridge transparency not sure
// that's right yet, maybe we leave that alone for now"): the pieces carry no fade ids, so the El and the decks are
// drawn as they always were. The rule and its test stay (host.js _fades, test/alleyfade.test.js) for when he says.
export const DECK_SEE = false;
function addEl(c, I) {
  const E = c.M.el;
  if (!E) return;
  const yc = E.y, Z = EL_Z;
  // the stations' stretches of deck (wider: the platforms)
  const sta = [];
  for (const R of c.M.rails || []) for (const st of R.stations || []) if (st.el && !sta.some((q) => Math.abs(q - st.x) < 200)) sta.push(st.x);
  const atSta = (x) => sta.some((sx) => Math.abs(x - sx) < EL_STA_LEN);
  // the inclines: up from each portal (west: x0 -> x1, east: x3 -> x2)
  for (const [a, b] of [[E.x0, E.x1], [E.x3, E.x2]]) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    for (let x = lo; x < hi; x += EL_PIECE) {
      const len = Math.min(EL_PIECE, hi - x), za = Math.round(Z * Math.abs(x - a) / (hi - lo)), zb = Math.round(Z * Math.abs(x + len - a) / (hi - lo));
      const r = { t: 'el', len, hw: EL_HW, za, zb, ramp: 1 };
      put(I, { key: `el:r:${len}:${za}:${zb}`, recipe: r, x, y: yc + EL_HW, ext: [0, 2 * EL_HW + Math.max(za, zb) + 24, len, 4], ...(DECK_SEE && Math.min(za, zb) >= 48 ? { fade: 1, b: EL_FADE + Math.round(x / EL_PIECE) % 99999, fp: [x, yc + EL_HW - 2, x + len, yc + EL_HW] } : null) });   // (the incline fades once it is head high)
    }
  }
  // the deck at full height
  for (let x = E.x1; x < E.x2; x += EL_PIECE) {
    const len = Math.min(EL_PIECE, E.x2 - x), st = atSta(x + len / 2), hw = st ? EL_STA_HW : EL_HW;
    const r = { t: 'el', len, hw, za: Z, zb: Z, ramp: 0, st: st ? 1 : 0, s: (x / EL_PIECE) % 4 };
    put(I, { key: `el:d:${len}:${hw}:${r.st}:${r.s}`, recipe: r, x, y: yc + hw, ext: [0, 2 * hw + Z + 24, len, 4], ...(DECK_SEE && { fade: 1, b: EL_FADE + Math.round(x / EL_PIECE) % 99999, fp: [x, yc + hw - 2, x + len, yc + hw] }) });
    // the deck's lamps every other piece (and over the platforms)
    if (st || (x / EL_PIECE) % 3 === 0) lightAt(I, x + len / 2, yc + (st ? 120 : 0), Z + 40, st ? 220 : 160, [1, 0.88, 0.66], st ? 1.7 : 1.1, 'lamp', 1);
  }
  // the steel bents under it
  for (const px of E.piers || []) put(I, vitem(`elp:${Z}:${E.span}`, 'elPier', [Z, E.span], px, E.py ?? yc, 0));
  // a station: canopies over the platforms, the name boards, the stair towers
  for (const sx of sta) {
    for (const side of [-1, 1]) {
      const py = yc + side * 136;
      for (const dx of [-200, 0, 200]) put(I, vitem('pcan:192:0.00', 'platformCanopy', [192, 40, 1], sx + dx, py, 0, null, { z0: Z }));
      // (its name board by the platform's outer edge: under the canopy's roof it was half hidden - south, on its posts in
      // front of the canopy; north, up over the canopy's roof behind it)
      const bz = side > 0 ? 26 : 64;
      put(I, { key: `elsign:MIDTOWN:${bz}`, recipe: { t: 'sign', text: 'MIDTOWN', sx: 1, bg: '#1c4a8a', lit: true, z: bz, posts: true }, x: sx - 160, y: yc + side * 162, z0: Z, ext: [80, bz + 34 + Z, 80, 12] });
      lightAt(I, sx, py, Z + 52, 200, [1, 0.94, 0.8], 1.6, 'lamp', 1);
    }
  }
  // the route boards up on the platforms (shared/mapcore.js routeBoardAt: server/systems/trains.js reads them out)
  const boards = [];
  for (const R of c.M.rails || []) for (const st of R.stations || []) {
    const b = st.el && st.deck ? routeBoardAt(R, st, c.at) : null;
    if (!b || boards.some((q) => Math.hypot(q.x - b.x, q.y - b.y) < 60)) continue;
    boards.push(b);
    put(I, vitem('rboard', 'routeBoard', [], b.x, b.y, 0, null, { z0: Z })); lightAt(I, b.x, b.y - 4, Z + 30, 60, [0.75, 0.85, 1], 0.9, 'sign', 1);
  }
  for (const s of E.stairs || []) {
    // (the flight rises away from the foot along x: dir +1 east, -1 west - the model rises along +x, turned for -1)
    const len = 150, hd = s.dir > 0 ? 0 : PI;
    put(I, vitem(`els:${len}:${Z}:${s.dir}`, 'elStairs', [len, Z, 1], s.x + s.dir * (len / 2 + 10), s.y, hd));
    lightAt(I, s.x + s.dir * (len + 6), s.y, Z + 30, 120, [1, 0.92, 0.75], 1.4, 'lamp', 1);
    lightAt(I, s.x, s.y, 54, 90, [0.6, 0.75, 1], 1.2, 'sign', 1);
  }
}
// One piece of the El, EL_PIECE px along x (painted, not voxels: a long low thing): top surface at za..zb (the deck,
// or an incline's slope), the south face below its front edge - the deck's plate girder, an incline's retaining wall
// down to the ground; anchor at its south-west corner on the ground.
const ELC = { steel: ramp('#3e5a54', 6, 3), steelDk: ramp('#2a3c38', 6, 3), plate: ramp('#5e6462', 6, 3), tie: ramp('#5a4232', 6, 3), rail: ramp('#a8a8a4', 5, 3),
  ballast: ramp('#6e6a64', 6, 3), conc: ramp('#b4aea2', 6, 3), plat: ramp('#c4beb2', 6, 3), edge: ramp('#e0b83a', 5, 3) };
function makeEl(r) {
  const { len, hw, za, zb } = r, zt = Math.max(za, zb), GIR = 26;
  const H = 2 * hw + zt + 12, G = new GBuf(len, H);
  G.ax = 0; G.ay = H;   // (pixel (i, j): world x + i, screen row = the front edge - H + j)
  const N_UP = [0, 0, 1], N_S = [0, 1, 0];
  const zAt = (i) => za + (zb - za) * (i / Math.max(1, len - 1));
  for (let i = 0; i < len; i++) {
    const zz = Math.round(zAt(i));
    // the south face: the incline's wall from the ground, the deck's girder (GIR deep) below its top
    const fz0 = r.ramp ? 0 : zz - GIR;
    for (let h = Math.max(0, fz0); h <= zz; h++) {
      const j = H - 1 - h;   // (the front edge at world y = anchor: screen row H - 1 at height 0)
      let c;
      if (r.ramp) { const pan = (i % 64 === 0) || (h % 32 === 0 && h > 0); c = step2(ELC.conc, pan ? 0.32 : 0.52 + (hash(i >> 2, h >> 2, 91) - 0.5) * 0.12 - (h < 6 ? 0.1 : 0), i, h); }
      else { const stiff = i % 32 < 3, flange = zz - h < 3 || h - fz0 < 3, rivet = (i % 8 === 4 && (zz - h === 5 || h - fz0 === 5)); c = step2(ELC.steel, flange ? 0.72 : stiff ? 0.62 : rivet ? 0.8 : 0.45 + (hash(i >> 3, h >> 2, 92) - 0.5) * 0.08, i, h); }
      G.put(i, j, c, N_S, h, null, 0);
    }
    // the top: across the deck, north (u = -hw) to south (u = hw)
    for (let u = -hw; u < hw; u++) {
      const j = H - 1 - (hw - u) - zz;   // (world y = front - (hw - u); screen row = that - zz)
      if (j < 0) continue;
      const au = Math.abs(u);
      let c, z = zz;
      if (r.st && au > 112) {   // a platform out over the pavement, its yellow edge by the track
        c = au < 120 ? step2(ELC.edge, 0.6, i, u) : step2(ELC.plat, 0.5 + (((i >> 4) + (u >> 4)) & 1 ? 0.05 : -0.05), i, u);
        if (au > hw - 4) { c = step2(ELC.steelDk, 0.5, i, u); z = zz + 10; }
        z += 2;
      } else if (au > hw - 8) {   // the walkway's railing at the edge
        c = step2(ELC.steelDk, au > hw - 3 ? 0.62 : 0.4, i, u); z = zz + (au > hw - 3 ? 10 : 2);
      } else {
        // which track (centres at u = -48 and 48) and where on it
        const tu = u < 0 ? u + 48 : u - 48, at = Math.abs(tu);
        if (at <= 30) {
          const tie = (i + 4) % 14 < 6 && at < 28, railP = Math.abs(at - 14) < 1.5;
          if (railP) { c = step2(ELC.rail, at < 14 ? 0.82 : 0.6, i, u); z = zz + 3; }
          else if (tie) c = step2(ELC.tie, 0.5 + (hash(i >> 3, u, 93) - 0.5) * 0.2, i, u);
          else c = step2(r.ramp ? ELC.ballast : ELC.plate, 0.4 + hash(i, u, 94) * 0.15, i, u);
        } else c = step2(r.ramp ? ELC.ballast : ELC.plate, 0.52 + (au < 12 ? -0.06 : 0) + hash(i >> 1, u >> 1, 95) * 0.1 - ((i % 48) < 2 ? 0.12 : 0), i, u);
      }
      G.put(i, j, c, N_UP, z, null, 0);
    }
  }
  return G;
}

// ================================================================================================
// set pieces: pumps under their canopies, venues, gates, motor pools, the Rock, airports, quarry, islands...
// ================================================================================================
function fenceLine(I, kind, x0, y0, x1, y1, opt = {}, keyX = '', pi = undefined) {   // (pi: the fence prop's - its pieces knocked flat with it: brokenVariant)
  const ns = Math.abs(x1 - x0) < Math.abs(y1 - y0), len = Math.hypot(x1 - x0, y1 - y0);
  const fl = I.fl;   // (the index's own lines - the alleys', the set pieces', the farms': addGreenery keeps the undergrowth out of their tiles; a prop's line it reads from the prop)
  for (let s = 0; s < len - 4; s += 80) {
    const l = Math.round(Math.min(80, len - s)), t = (s + l / 2) / len, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    if (fl) { if (ns) fl.push(x, y - l / 2, x, y + l / 2); else fl.push(x - l / 2, y, x + l / 2, y); }   // (each piece as it stands: a slanted line is laid in steps)
    const P = pi !== undefined ? { pi } : null;
    if (kind === 'wall') put(I, vitem(`cw:${l}`, 'compoundWall', [l, 40, true], x, y, ns ? PI / 2 : 0, null, P));
    else if (kind === 'hedge') put(I, vitem(`hg:${l}:${ns ? 1 : 0}`, 'hedge', [l, opt.h || 14], x, y, ns ? PI / 2 : 0, null, P));
    else if (kind === 'rail') put(I, vitem(`fk:rail:${l}:${ns ? 1 : 0}`, 'fenceKind', ['rail', l], x, y, ns ? PI / 2 : 0, null, P));
    else put(I, vitem(`fn:${kind}:${l}:${ns ? 1 : 0}:${opt.barbed ? 1 : 0}${keyX}`, 'fence', [kind, l, opt], x, y, ns ? PI / 2 : 0, null, P));
  }
}
function addSetPieces(c, I) {
  const M = c.M;
  // fuel pumps, and a canopy over each group of them
  const pumps = (M.pumps || []).slice(), used = new Set(), asProp = new Set();
  for (const p of M.props) if (p && p.t === 'fuelpump') asProp.add(p.x + ',' + p.y);   // (a pump that's a prop: drawn with the props - propItems)
  pumps.forEach((p, i) => {
    if (!asProp.has(p.x + ',' + p.y)) put(I, vitem('pump', 'fuelPump', [pick(['#c8342e', '#2f6ab0', '#2f8a5a'], hh(p.x >> 9, p.y >> 9, 3)), 1], p.x, p.y, 0));
    if (used.has(i)) return;
    const grp = pumps.map((q, j) => [q, j]).filter(([q]) => Math.abs(q.x - p.x) < 260 && Math.abs(q.y - p.y) < 160);
    grp.forEach(([, j]) => used.add(j));
    const xs = grp.map(([q]) => q.x), ys = grp.map(([q]) => q.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w = Math.round(Math.max(...xs) - Math.min(...xs) + 110), d = Math.round(Math.max(...ys) - Math.min(...ys) + 70);
    put(I, vitem(`fcan:${w}:${d}`, 'canopy', [w, d, 56, 1], cx, cy + 10, 0));
    lightAt(I, cx, cy + 10, 50, 170, [1, 0.97, 0.9], 2, 'lamp');
  });
  // venues: beach volleyball nets, football goals
  for (const v of M.venues || []) {
    const r = v.rect;
    if (v.kind === 'volley') put(I, vitem(`vnet:${r.h - 40}`, 'volleyNet', [Math.min(200, r.h - 40)], v.netX, r.y + r.h / 2, PI / 2));
    else if (v.kind === 'soccer') { const gw = v.goalW || 160; put(I, vitem(`goal:${gw}:0`, 'soccerGoal', [gw * 0.6, 30, 18], r.x + 12, r.y + r.h / 2, 0)); put(I, vitem(`goal:${gw}:1`, 'soccerGoal', [gw * 0.6, 30, 18], r.x + r.w - 12, r.y + r.h / 2, PI)); }
  }
  // sliding gates: the pillars at each end (the gate itself moves: live)
  for (const g of M.gates || []) {
    if (g.club) continue;
    for (const sg of [-1, 1]) put(I, vitem('gp:1', 'gatePillar', [1, 40], g.x + sg * (g.w / 2 + 8), g.y));
  }
  // police motor pools: chain-link round the lot, a gap for the gate
  for (const mp of M.motorPools || []) {
    const x0 = mp.tx * TILE, y0 = mp.ty * TILE, x1 = (mp.tx + mp.tw) * TILE, y1 = (mp.ty + mp.th) * TILE, gate = mp.gate;
    fenceLine(I, 'chain', x0, y0 + 2, x0, y1 - 2, { barbed: true }); fenceLine(I, 'chain', x1, y0 + 2, x1, y1 - 2, { barbed: true });
    for (const yy of [y0 + 2, y1 - 2]) {
      const isGate = gate && Math.abs(gate.y - yy) < 48;
      if (isGate) { fenceLine(I, 'chain', x0, yy, gate.x - gate.w / 2 - 16, yy, { barbed: true }); fenceLine(I, 'chain', gate.x + gate.w / 2 + 16, yy, x1, yy, { barbed: true }); }
      else fenceLine(I, 'chain', x0, yy, x1, yy, { barbed: true });
    }
  }
  // Smuggler's Rock: the compound wall with guard towers
  if (M.rock && M.rock.compound) {
    const cp = M.rock.compound, x0 = cp.tx * TILE + 8, y0 = cp.ty * TILE + 8, x1 = (cp.tx + cp.tw) * TILE - 8, y1 = (cp.ty + cp.th) * TILE - 8;
    const gate = (M.gates || []).find((g) => g.rule === 'gang');
    // (each side whole but the one the gate is in - World v3's desert compound's faces its track, the Rock's its dock:
    // a gap there, the gate's bars in it)
    const side = (ax, ay, bx, by) => {
      const h = ay === by, at = gate && (h ? !gate.vertical && Math.abs(gate.y - ay) < 80 : gate.vertical && Math.abs(gate.x - ax) < 80);
      if (!at) { fenceLine(I, 'wall', ax, ay, bx, by); return; }
      if (h) { fenceLine(I, 'wall', ax, ay, gate.x - gate.w / 2 - 18, ay); fenceLine(I, 'wall', gate.x + gate.w / 2 + 18, ay, bx, by); }
      else { fenceLine(I, 'wall', ax, ay, ax, gate.y - gate.w / 2 - 18); fenceLine(I, 'wall', ax, gate.y + gate.w / 2 + 18, bx, by); }
    };
    side(x0, y0, x1, y0); side(x0, y0, x0, y1); side(x1, y0, x1, y1); side(x0, y1, x1, y1);
    for (const [x, y] of [[x0 + 24, y0 + 24], [x1 - 24, y1 - 24]]) { put(I, vitem('gtw', 'guardTower', [70, 1], x, y)); lightAt(I, x, y, 100, 220, [1, 0.95, 0.8], 1.8, 'lamp'); }
  }
  // airports: a control tower by each terminal (or hangar)
  for (const ap of M.airports || []) {
    if (ap.tower) continue;
    const box = [ap.runway.x - 1200, ap.runway.y - 600, ap.runway.x + ap.runway.w + 1600, ap.runway.y + ap.runway.h + 600];
    const bl = M.buildings.filter((b) => b && !b.gone && (b.kind === 'terminal' || b.kind === 'hangar') && b.tx * TILE > box[0] && b.tx * TILE < box[2] && b.ty * TILE > box[1] && b.ty * TILE < box[3]);
    const b = bl.find((q) => q.kind === 'terminal') || bl[0];
    if (!b) continue;
    for (const [x, y] of [[(b.tx + b.tw) * TILE + 90, (b.ty + b.th) * TILE - 30], [b.tx * TILE - 90, (b.ty + b.th) * TILE - 30], [(b.tx + b.tw / 2) * TILE, (b.ty + b.th) * TILE + 120]]) {
      const t = c.at(x, y); if (t === T.BUILDING || t === T.ROAD || t === T.WATER || t === T.DEEP || t === T.WALL) continue;
      const big = b.kind === 'terminal';
      put(I, vitem(`ctw:${big ? 1 : 0}`, 'controlTower', [big ? 210 : 120, 1], x, y)); lightAt(I, x, y, big ? 240 : 150, 160, [1, 0.88, 0.6], 1.6, 'window'); break;
    }
  }
  // the quarry: benches stepping down into the pit (shown as terrace walls round its north side)
  for (const q of M.quarries || []) {
    const steps = 3;
    // each bench in 256 px pieces (one model per bench height, reused along it)
    for (let k = 0; k < steps; k++) {
      const w = Math.round(q.w * (0.9 - k * 0.18)), x0 = q.x + q.w / 2 - w / 2, y = q.y + 50 + k * 70;
      for (let s0 = 0; s0 < w - 8; s0 += 256) { const pw = Math.min(256, w - s0); put(I, vitem(`ter:${pw}:${k}`, 'terrace', [pw, 54, 50 - k * 12, 3 + k], Math.round(x0 + s0 + pw / 2), y, 0)); }
    }
    put(I, vitem('crane:q', 'craneTower', [180, 110], q.x + q.w - 120, q.y + q.h - 60, PI));
  }
  // painted places (the concept paintings in v1): Paradise Cay, the golf club, Red Rock Canyon
  for (const pt of M.paintings || []) {
    const rnd = rndOf(pt.x, pt.y);
    const tilesIn = (pred) => { const out = []; for (let ty = Math.floor(pt.y / TILE); ty < Math.ceil((pt.y + pt.h) / TILE); ty++) for (let tx = Math.floor(pt.x / TILE); tx < Math.ceil((pt.x + pt.w) / TILE); tx++) if (pred(c.tile(tx, ty))) out.push([tx, ty]); return out; };
    if (pt.key === 'cay') {
      const walls = tilesIn((t) => t === T.WALL || t === T.BUILDING);
      if (walls.length) {
        const xs = walls.map((q) => q[0]), ys = walls.map((q) => q[1]), tx = Math.min(...xs), ty = Math.min(...ys), tw = Math.max(...xs) - tx + 1, th = Math.max(...ys) - ty + 1;
        const spec = { w: tw * TILE, d: th * TILE, seed: 162, glowOnly: true, night: NIGHT, style: 'siding', wallColor: '#7a5a3a', pitch: 'hip', roof: 'shingle', roofColor: '#6a6e78', slope: 0.45, doors: [{ x: Math.round(tw * TILE / 2) - 9, w: 18, kind: 'door', open: true }], windows: [12, tw * TILE - 34], porchLight: true };
        put(I, { key: 'cay:cabin', recipe: { t: 'b', spec, kit: [] }, x: tx * TILE, y: (ty + th) * TILE, ext: [2, th * TILE + 200, tw * TILE + 2, 4] });
        lightAt(I, (tx + tw / 2) * TILE, (ty + th) * TILE + 10, 30, 90, [1, 0.8, 0.5], 1.2, 'window');
        put(I, vitem('hammock', 'hammock', [40], (tx + tw + 2) * TILE, (ty + th + 1) * TILE));
        put(I, vitem('cf:1', 'campfire', [1], (tx - 2) * TILE, (ty + th + 2) * TILE)); lightAt(I, (tx - 2) * TILE, (ty + th + 2) * TILE, 14, 140, LIGHT.fire, 2, 'fire', 0);
      }
      const sand = tilesIn((t) => t === T.SAND || t === T.GRASS);
      for (let k = 0; k < Math.min(40, sand.length / 12); k++) { const [tx, ty] = sand[Math.floor(rnd() * sand.length)]; const sp = rnd() < 0.7 ? 'coconut' : 'leaning'; put(I, fitem(`f:${sp}:${k % 5}:1.3`, sp, 1000 + (k % 5) * 37 + sp.length * 7, (tx + 0.5) * TILE, (ty + 0.5) * TILE, 1.3)); }
      for (const [tx, ty] of tilesIn((t) => t === T.DOCK).filter((q, i) => i % 3 === 0)) put(I, vitem('pile:22', 'piling', [22], tx * TILE + 2, ty * TILE + 2));
    } else if (pt.key === 'golf' && !M.golf) {
      const grass = tilesIn((t) => t === T.GRASS);
      for (let k = 0; k < Math.min(70, grass.length / 30); k++) { const [tx, ty] = grass[Math.floor(rnd() * grass.length)]; const sp = pick(['oak', 'maple', 'cypress', 'oak', 'birch'], rnd()); put(I, fitem(`f:${sp}:${k % 3}:1.3`, sp, 1000 + (k % 3) * 37 + sp.length * 7, (tx + 0.5) * TILE, (ty + 0.5) * TILE, 1.3)); }
      for (let k = 0; k < 5; k++) { const [tx, ty] = grass[Math.floor(rnd() * grass.length)]; put(I, vitem('flag:golf', 'flagpole', [40, '#d8343a'], (tx + 0.5) * TILE, (ty + 0.5) * TILE)); }
    } else if (pt.key === 'canyon') {
      const open = tilesIn((t) => t === T.DIRT || t === T.GRASS), onTr = (tx, ty) => (M.tracks || []).some((r) => r.pts.some(([a, b]) => Math.abs(a - (tx + 0.5) * TILE) < 48 && Math.abs(b - (ty + 0.5) * TILE) < 48));   // (the floor: not the wash's gravel, not the track - the scene's own props are shared/redrock.js's)
      // the mesas, buttes and the arch: the painting's solid tiles raised as stepped sandstone (one big sprite)
      put(I, { key: 'mesas:canyon', recipe: { t: 'mesas', mask: 'canyon', seed: 41 }, x: pt.x, y: pt.y + pt.h, ext: [0, pt.h + MESA_MAXH * 2 + 8, pt.w, 6] });
      for (let k = 0; k < Math.min(10, open.length / 80); k++) { const [tx, ty] = open[Math.floor(rnd() * open.length)]; if (onTr(tx, ty)) continue; const big = rnd() < 0.4; put(I, { key: `can:${k % 6}:${big ? 1 : 0}`, recipe: { t: 'rock', style: 'sandstone', size: big ? 52 : 32, s: k % 6 }, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, ext: [110, 120, 110, 60] }); }
      // desert scrub between the rocks
      for (let k = 0; k < Math.min(70, open.length / 10); k++) { const [tx, ty] = open[Math.floor(rnd() * open.length)]; if (onTr(tx, ty)) continue; flora1(I, pick(['creosote', 'sage', 'bursage', 'dryGrass', 'brittle', 'creosote', 'barrel', 'agave', 'ocotillo', 'yucca', 'tumble', 'cholla', 'dFlowers'], rnd()), 1, Math.round((tx + rnd()) * TILE), Math.round((ty + rnd()) * TILE)); }
    }
  }
  // marina slips: mooring piles either side of each berth
  for (const m of M.marina || []) {
    if (!m) continue;
    const nx = Math.cos((m.a || 0) + PI / 2), ny = Math.sin((m.a || 0) + PI / 2);
    for (const sg of [-1, 1]) put(I, vitem('pile:20', 'piling', [20], m.x + nx * sg * 34 + Math.cos(m.a || 0) * 40, m.y + ny * sg * 34 + Math.sin(m.a || 0) * 40));
  }
  // boathouses (the roof over the berth fades in v1 when a boat is inside: live) and home garages
  for (const bh of M.boathouses || []) {
    const spec = { w: bh.tw * TILE, d: bh.th * TILE, seed: 300 + bh.home, glowOnly: true, night: NIGHT, style: 'siding', wallColor: pick(['#8a6a4a', '#7a8a94', '#a8a090'], hh(bh.tx, bh.ty, 2)), pitch: 'gable', ridge: bh.dy === 0 ? 'ns' : 'ew', slope: 0.5, roof: 'shingle', roofColor: '#5a5e66', blank: bh.dy !== 1, doors: bh.dy === 1 ? [{ x: 8, w: bh.tw * TILE - 16, kind: 'garage', open: true }] : [] };
    put(I, { key: `bh:${bh.home}`, recipe: { t: 'b', spec, kit: [] }, x: bh.tx * TILE, y: (bh.ty + bh.th) * TILE, ext: [2, bh.th * TILE + 120, bh.tw * TILE + 2, 4] });
  }
  for (const gq of M.garages || []) {
    if (M.bld[M.idx(gq.tx, gq.ty)] >= 0) continue;
    const spec = { w: gq.tw * TILE, d: gq.th * TILE, seed: 400 + gq.home, glowOnly: true, night: NIGHT, style: 'stucco', wallColor: '#e2d4bc', pitch: 'hip', roof: 'tile', slope: 0.45, blank: !gq.south, doors: gq.south ? [{ x: 10, w: gq.tw * TILE - 20, kind: 'garage' }] : [] };
    put(I, { key: `gar:${gq.home}`, recipe: { t: 'b', spec, kit: [] }, x: gq.tx * TILE, y: (gq.ty + gq.th) * TILE, ext: [2, gq.th * TILE + 120, gq.tw * TILE + 2, 4] });
  }
  // the mansion's pool, hedges and fountain
  for (const ms of M.mansions || []) {
    if (ms.pool) { const p = ms.pool, w = Math.round(p.tw * TILE), h = Math.round(p.th * TILE); put(I, { key: `pool:${w}:${h}:1`, recipe: { t: 'flat', k: 'pool', w, h, s: 1 }, x: (p.tx + p.tw / 2) * TILE, y: (p.ty + p.th / 2) * TILE, ext: [w / 2 + 2, h / 2 + 4, w / 2 + 2, h / 2 + 2] }); for (let k = 0; k < 3; k++) put(I, vitem('loung', 'lounger', ['#f0eee8'], (p.tx + p.tw + 0.8) * TILE, (p.ty + 1 + k * 1.3) * TILE, PI / 2)); }
    const l = ms.lot; if (l) { fenceLine(I, 'hedge', l.tx * TILE + 8, l.ty * TILE + 8, (l.tx + l.tw) * TILE - 8, l.ty * TILE + 8, { h: 16 }); fenceLine(I, 'hedge', l.tx * TILE + 8, l.ty * TILE + 8, l.tx * TILE + 8, (l.ty + l.th) * TILE - 8, { h: 16 }); fenceLine(I, 'hedge', (l.tx + l.tw) * TILE - 8, l.ty * TILE + 8, (l.tx + l.tw) * TILE - 8, (l.ty + l.th) * TILE - 8, { h: 16 }); }
  }
  // wheel stops at the head of every marked parking bay (not a spot with no bay painted: a golf cart's on the cart path,
  // the compound's cars on its yard)
  for (const p of M.parking || []) {
    if (!p || p.drive || p.sparse || p.bare) continue;
    const a = p.a || 0;
    put(I, vitem(`ws:${qa(a + PI / 2, 4).toFixed(2)}`, 'wheelStop', [], p.x + Math.cos(a) * 54, p.y + Math.sin(a) * 54, qa(a + PI / 2, 4)));
  }
  // the forklift yards' loading bays (shared/loadbays.js m.loadBays - the paint's the ground's: groundbake.js loadBays):
  // the LOADING BAY sign at one end of the slots, lit, and a floodlight on its arm at the other leaning over them
  for (const lb of M.loadBays || []) {
    const B = lb.bay, sg = B.sign;
    put(I, { key: 'tsign:LOADING BAY:#e8c22a:44:k', recipe: { t: 'sign', text: 'LOADING BAY', sx: 2, bg: '#e8c22a', fg: [26, 24, 20], lit: 1, z: 44, posts: true }, x: sg.x, y: sg.y, ext: [90, 84, 90, 10] });
    lightAt(I, sg.x, sg.y + 4, 44, 90, [1, 0.9, 0.6], 0.9, 'sign');
    for (const l of B.lamps) {
      const a = Math.atan2(B.y - l.y, B.x - l.x), hd = qa(a, 32), arm = 36;
      put(I, vitem(`lp:cobra:${arm}:${hd.toFixed(3)}`, 'armLamp', [arm, 1, 'cobra'], l.x, l.y, hd, [3.5, 5]));
      lightAt(I, l.x + Math.cos(a) * (arm + 4), l.y + Math.sin(a) * (arm + 4), 90, 240, LAMP_LIGHT.cobra, 3.8, 'lamp');
    }
  }
  // brick walls along the street between buildings
  for (const bw of M.brickWalls || []) {
    if (!bw) continue;
    const D = c.dist((bw.tx + 0.5) * TILE, (bw.ty + 0.5) * TILE), rough = D.tier === 'rough' || D.tier === 'low', w = bw.tw * TILE;
    const spec = { w, d: 12, seed: 500 + (bw.tx % 7), glowOnly: true, night: NIGHT, style: D.style === 'oldtown' ? 'stone' : 'brick', height: 38, blank: true, graffiti: rough && w >= 96 && D.style !== 'oldtown' ? 1 : 0, grime: rough ? 0.6 : 0.2, roof: 'flat' };
    put(I, { key: `bw:${w}:${bw.tx % 7}:${rough ? 1 : 0}:${D.style === 'oldtown' ? 'o' : ''}`, recipe: { t: 'b', spec, kit: [] }, x: bw.tx * TILE, y: (bw.ty + 1) * TILE - 8, ext: [2, 60, w + 2, 4] });
  }
  // farm fields: the crops are the ground's (groundbake.js: wheat that sways, corn, furrows, vegetable rows, hay
  // by field); rail fences round them, a scarecrow, hay bales by the gate
  // (only on the land: a river or a road that cuts a field's box breaks its fence; the scarecrow and the bales stand in
  // the field, never in the water - and World v3's fields carry their fence's runs over open ground, never across a
  // road, a pavement or the track, and whether the bales and the scarecrow have room: shared/world3-clutter.js)
  const dryAt = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); if (!M.inside(tx, ty)) return false; const t = M.tiles[M.idx(tx, ty)]; return t !== T.WATER && t !== T.DEEP && t !== T.ROAD && t !== T.BRIDGE; };
  (M.fields || []).forEach((f) => {
    const y0 = f.y - 10, x1 = f.x + f.w + 10;
    if (f.fence) for (const [a, b] of f.fence) fenceLine(I, 'rail', a, y0, b, y0);
    else {
      let a = null;
      for (let x = f.x - 10; ; x += 16) {
        const ok = x <= x1 && dryAt(x, y0);
        if (ok && a === null) a = x;
        else if (!ok && a !== null) { const b = Math.min(x1, x - 16); if (b - a >= 48) fenceLine(I, 'rail', a, y0, b, y0); a = null; }
        if (x > x1) break;
      }
    }
    if (f.crow !== 0 && dryAt(f.x + f.w * 0.5, f.y + f.h * 0.4)) put(I, vitem('scare', 'scarecrow', [], f.x + f.w * 0.5, f.y + f.h * 0.4));
    if (f.bales !== 0) for (let k = 0; k < 3; k++) if (dryAt(f.x + 30 + k * 34, f.y + f.h + 26)) put(I, vitem('hay:1', 'hayBale', [true], f.x + 30 + k * 34, f.y + f.h + 26));
  });
}

// ================================================================================================
// raised terrain for a masked scene place (Red Rock Canyon, concepts N4, N4-B, N4-C): the mask's solid tiles
// become stepped sandstone mesas and buttes (terrain.js), with a natural arch between two of them. Made at the
// art pixel (half size: 1 px here = 2 world px) as one sprite and composited at 2x (chunkbake ap2).
// ================================================================================================
const MESA_MAXH = 124;   // (half px)
// (Red Rock Canyon by hand, 2026-10-31: its shapes, tiers and arch - shared/mapcore.js CANYON; the upper tiers broken into
// columns, the concept's stacked towers)
const MESAS = { canyon: CANYON };
function makeMesas(r) {
  const mk = SCENE_MASKS[r.mask], spec = MESAS[r.mask];
  if (!mk || !spec) return EMPTY;
  const S = 2, TS = TILE / S, W = mk.w * TS, D = mk.h * TS;
  const VEG = { kind: 'sage', density: 0.007, band: 3, inner: 0.0015, size: 2, bloom: true };
  const G = rockSprite(W, D, MESA_MAXH, (T) => {
    spec.shapes.forEach((sh, k) => T.plateau({ poly: sh.poly.map(([x, y]) => [x * TS, y * TS]) }, { style: 'sandstone', tiers: sh.tiers, cols: { s: 30, v: 0.16, gap: 1.7 }, slab: 44, veg: VEG, seed: (r.seed || 41) + k * 7, jag: 10, block: 11 }));
    const a = spec.arch;
    if (a) T.arch(a.path.map(([x, y]) => [x * TS, y * TS]), a.width, a.h, a.thick, { style: 'sandstone', veg: { kind: 'sage', density: 0.05, band: 3, inner: 0.01, size: 2, bloom: true }, seed: (r.seed || 41) + 99 });
  }, 0, D, r.seed || 41);
  G.ax *= S; G.ay *= S; G.ap2 = S;
  return G;
}

// ================================================================================================
// designed nature places (shared/naturesites.js): what stands on the map's tiles there
// ================================================================================================
// the redwoods' kit (client/art2/props-redwoods.js; shared/world3-redwoods.js lays it): p.k 'cols' a run of basalt
// columns (anchored at its front's foot), 'fall' a curtain fall off a lip of them (at its foot), 'fungi', 'puddle',
// 'stone' a stepping stone, 'mist' and 'ray' soft sprites
function rkSprite(r) {
  const a = r.a;
  switch (r.k) {
    case 'cols': return voxSprite(RK.basaltCols(a[0], a[1], a[2], a[3], { wet: a[4], fall: a[5] }), 0, [a[0] / 2, a[1]]);
    case 'fall': return RK.columnFall({ w: a[0], drop: a[1], side: a[2], seed: a[3], log: a[4] });
    case 'fungi': return voxSprite(RK.fungi(a[0], a[1]));
    case 'puddle': return voxSprite(RK.puddle(a[0], a[1], a[2]));
    case 'stone': return voxSprite(WT.steppingStone(a[0], a[1]));
    case 'mist': return RK.mist(a[0], a[1], a[2]);
    case 'foam': return RK.foam(a[0], a[1], a[2]);
    case 'ray': return RK.ray(a[0], a[1], a[2]);
  }
  return EMPTY;
}
function rkItem(I, p, pi) {
  const x = p.x, y = p.y, k = p.k, q8 = (v, d) => Math.max(8, Math.round((v || d) / 8) * 8);
  if (k === 'cols') { const len = q8(p.len, 160), d = q8(p.d, 60), h = Math.round((p.h || 90) / 6) * 6, s = (p.s || 1) % 64, wet = p.wet || 0, fl = p.fall || 0; put(I, { key: `rkc:${len}:${d}:${h}:${s}:${wet}:${fl}`, recipe: { t: 'rk', k, a: [len, d, h, s, wet, fl] }, x, y, ext: [len / 2 + 6, h + d + 24, len / 2 + 6, 12], pi }); return; }
  if (k === 'fall') { const w = q8(p.w, 110), dr = q8(p.drop, 104), sd = q8(p.side, 70), s = (p.s || 7) % 64, lg = p.log === 0 ? 0 : 1; put(I, { key: `rkf:${w}:${dr}:${sd}:${s}:${lg}`, recipe: { t: 'rk', k, a: [w, dr, sd, s, lg] }, x, y, ext: [w / 2 + sd + 80, dr + 140, w / 2 + sd + 80, 80], pi }); lightAt(I, x, y + 10, 12, 150, [0.75, 0.9, 1], 0.5, 'sign', 0); return; }
  if (k === 'fungi') { const v = p.v || 'agaric', s = (p.s || 1) % 4; put(I, { key: `rku:${v}:${s}`, recipe: { t: 'rk', k, a: [v, s] }, x, y, ext: [18, 34, 18, 18], pi }); if (v === 'glow') lightAt(I, x, y, 4, 46, [0.35, 0.75, 1], 0.9, 'sign'); return; }
  if (k === 'puddle') { const w = q8(p.w, 40), d = q8(p.d, 24), s = (p.s || 1) % 4; put(I, { key: `rkp:${w}:${d}:${s}`, recipe: { t: 'rk', k, a: [w, d, s] }, x, y, ext: [w / 2 + 16, d + 16, w / 2 + 16, d / 2 + 16], pi }); return; }
  if (k === 'stone') { const r = Math.max(6, Math.min(16, Math.round(p.r || 10))), s = (p.s || 1) % 8; put(I, { key: `rks:${r}:${s}`, recipe: { t: 'rk', k, a: [s + 1, r] }, x, y, ext: [r * 2 + 12, r * 2 + 20, r * 2 + 12, r * 2 + 12], pi }); return; }
  if (k === 'mist') { const w = q8(p.w, 200), d = q8(p.d, 80), s = (p.s || 1) % 4; put(I, { key: `rkm:${w}:${d}:${s}`, recipe: { t: 'rk', k, a: [w, d, s] }, x, y, ext: [w / 2 + 4, d / 2 + 70, w / 2 + 4, d / 2 + 4], pi }); return; }
  if (k === 'foam') { const w = q8(p.w, 64), d = q8(p.d, 40), s = (p.s || 1) % 4; put(I, { key: `rkw:${w}:${d}:${s}`, recipe: { t: 'rk', k, a: [w, d, s] }, x, y, ext: [w / 2 + 4, d / 2 + 10, w / 2 + 4, d / 2 + 4], pi }); return; }
  if (k === 'ray') { const w = q8(p.w, 70), h = q8(p.h, 260), s = (p.s || 1) % 4; put(I, { key: `rkr:${w}:${h}:${s}`, recipe: { t: 'rk', k, a: [w, h, s] }, x, y, ext: [w + h * 0.6 + 8, h + 8, w + 8, 12], pi }); }
}
// the nature sites' falls as drawn (2026-10-21, the falls chain): at least this wide and this high (px), the mist
const LEDGE_TALL = 1.5;
const FALLS_LOOK = { tarn: { w: 30, drop: 12, mist: 0.1, rock: 10 }, creek: { drop: 56, mist: 0.5, rock: 56 } };
// a falls' gorge walls (notes 2: the cliffs "embedded into the environment"): each drawn on toward the falls till it
// meets the falls' own rock (a falls hw px either side of x), its end by the water dark and wet
function fallWalls(I, list, x, hw) {
  for (const cw of list || []) {
    const left = cw.x < x, near = left ? cw.x + cw.len / 2 : cw.x - cw.len / 2, gap = left ? x - hw - near : near - (x + hw), ext = gap > 0 && gap < 140 ? Math.round((gap + 12) / 8) * 8 : 0;
    const len = cw.len + ext, cx = cw.x + (left ? ext / 2 : -ext / 2), wet = left ? 1 : -1;
    put(I, vitem(`cliffw:${len}:${cw.h}:${cw.seed}:${wet}`, 'cliffWall', [len, cw.h, 60, cw.seed, wet], Math.round(cx), cw.y, 0));
  }
}
function addNature(c, I) {
  for (const s of c.M.natureSites || []) {
    if (s.kind === 'oasis') {   // the spring down the cliff into the pool
      const f = s.spring;
      if (f.red) putFall(c, I, { key: `fall:o:${f.w}:${f.h}`, recipe: { t: 'fall', kind: 'twoTier', w: f.w, drop: f.h, seed: 21, mist: 0.4, stone: 'red' }, x: f.x, y: f.y + 8, ext: [f.w / 2 + 60, f.h + 100, f.w / 2 + 60, 50] });   // (Red Rock Canyon by hand: the spring down the red rock in two tiers)
      else put(I, { key: `curt:${f.w}:${f.h}`, recipe: { t: 'curtain', w: f.w, h: f.h, seed: 4 }, x: f.x, y: f.y, ext: [f.w + 20, f.h + 30, f.w + 20, 30] });
      lightAt(I, f.x, f.y + 10, 8, 90, [0.8, 0.95, 1], 0.4, 'sign', 0);
      continue;
    }
    if (s.kind === 'rainforest') {   // the falls in the jungle: over a mossy basalt ledge into the pool
      const f = s.falls;
      putFall(c, I, { key: `fall:r:${f.w}:${f.drop}`, recipe: { t: 'fall', kind: 'ledge', w: f.w, drop: f.drop, seed: 13, mist: 0.6 }, x: f.x, y: f.y + 8, ext: [f.w / 2 + 60, f.drop + 100, f.w / 2 + 60, 50] });
      continue;
    }
    if (s.kind === 'ledgefall') {
      // (notes 2: not one ruled row - each piece a little forward or back of the next, a little higher or lower)
      for (const g0 of s.segs) { const g = { ...g0, d: Math.round(g0.d * LEDGE_TALL) };   // (the nature pass, 11-21: drawn half as tall again - at their true drop the river's ledge falls read as low weirs)
        if (g.dry) { const len = Math.round((g.w + 34) / 8) * 8, h = g.d + 6; put(I, vitem(`cliffw:${len}:${h}:${g.s}:44`, 'cliffWall', [len, h, 44, g.s, 0], g.x, g.y - 12, 0)); continue; }   // (a dry stretch of the lip: a bluff of rock the water parts round)
        const j = (Math.imul(g.x | 0, 0x9e3779b1) >>> 0) / 4294967296, d = g.d + (Math.floor(j * 3) - 1) * 4; putFall(c, I, { key: `fall:l:${g.k}:${g.w}:${d}:${g.s}:${s.stone || ''}`, recipe: { t: 'fall', kind: g.k, w: g.w, drop: d, seed: g.s, mist: 0.5, upper: g.up, streams: g.st, stone: s.stone }, x: g.x, y: g.y + 8 + Math.round(((j * 7) % 1 - 0.5) * 14), ext: [g.w / 2 + 60, d + 120, g.w / 2 + 60, 40] }); }
      continue;
    }
    if (s.kind === 'tarn') {   // the tarn spilling over its granite ledge
      // (the owner, 11-21 19:18: "I dont know if that size body of water needs that big of a waterfall going into that
      // small of a stream so maybe it just needs a tiny little stream waterfall") The tarn and its stream lie at one
      // level, so a tall fall there stood on flat ground. It drains over a low granite sill now: a spill a step high
      // between boulders, the stream starting at its foot. (The boulders stand where the world's own solid line is.)
      const f = s.falls, T3 = FALLS_LOOK.tarn;
      putFall(c, I, { key: `fall:t:spill:${T3.w}:${T3.drop}`, recipe: { t: 'fall', kind: 'ledge', w: T3.w, drop: T3.drop, seed: 9, mist: T3.mist, rock: T3.rock, stone: 'granite' }, x: f.x, y: f.y + 8, ext: [T3.w / 2 + T3.rock + 24, T3.drop + 60, T3.w / 2 + T3.rock + 24, 40] });
      for (const [dx, dy, size, sd] of [[-40, -6, 22, 1], [-62, 0, 28, 2], [-88, -4, 18, 3], [42, -4, 26, 0], [66, 2, 20, 1], [90, -5, 24, 2]]) put(I, { key: `rk:granite:${size}:${sd}:0:0`, recipe: { t: 'rock', style: 'granite', size, s: sd, moss: 0, barn: 0 }, x: f.x + dx, y: f.y + 6 + dy, ext: [size * 1.4 + 16, size * 1.8 + 24, size * 1.4 + 16, size + 14] });
      continue;
    }
    if (s.kind === 'river') {
      const f = s.falls;
      fallWalls(I, s.cliffs, f.x, f.w / 2 + 36);
      putFall(c, I, { key: `fall:w:${f.w}:${f.drop}`, recipe: { t: 'fall', kind: 'twoTier', w: f.w, drop: f.drop, seed: 17, mist: 0.8, upper: [[-64, -34], [-26, 6], [14, 38], [46, 64]], streams: [[-62, -40], [-30, -6], [4, 28], [38, 62]] }, x: Math.round(f.x), y: Math.round(f.y), ext: [f.w / 2 + 80, f.drop + 120, f.w / 2 + 80, 60] });
      lightAt(I, f.x, f.y + 10, 12, 140, [0.75, 0.9, 1], 0.5, 'sign', 0);
      const b = s.bridge, len = Math.round(b.half * 2 + 20);
      put(I, { key: `sbr:${len}:${b.roadHw}:${qa(b.a, 64).toFixed(3)}`, recipe: { t: 'sbridge', len, roadW: b.roadHw * 2, faceH: 46, hd: qa(b.a, 64) }, x: Math.round(b.x), y: Math.round(b.y), ext: [len / 2 + 30, b.roadHw + 60, len / 2 + 30, b.roadHw + 90] });
      if (s.barn) {
        const { tx, ty, tw, th } = s.barn;
        const spec = { w: tw * TILE, d: th * TILE, seed: 777, glowOnly: true, night: NIGHT, style: 'siding', wallColor: '#a8342e', pitch: 'gable', ridge: 'ns', slope: 0.62, roof: 'shingle', roofColor: '#6a6a70', doors: [{ x: Math.round(tw * TILE / 2) - 36, w: 72, kind: 'garage', open: true, h: 64 }], windows: [16, tw * TILE - 34] };
        put(I, { key: 'wr:barn', recipe: { t: 'b', spec, kit: [] }, x: tx * TILE, y: (ty + th) * TILE, ext: [2, th * TILE + 200, tw * TILE + 2, 4] });
      }
      continue;
    }
    if (s.kind === 'towncreek') {
      const f = s.falls;
      putFall(c, I, { key: `fall:t:${f.w}:${f.drop}`, recipe: { t: 'fall', w: f.w, drop: f.drop, seed: 9, mist: 0.3 }, x: Math.round(f.x), y: Math.round(f.y + 8), ext: [f.w / 2 + 60, f.drop + 90, f.w / 2 + 60, 40] });
      lightAt(I, f.x, f.y + 16, 8, 100, [0.75, 0.9, 1], 0.4, 'sign', 0);
      // the culvert's headwalls on the road's two edges: the arch faces down the creek (south) on the downstream side,
      // up it on the upstream side (its plain back to the road)
      const b = s.bridge, nx = -Math.sin(b.a), ny = Math.cos(b.a), hd = qa(b.a, 64), len = Math.round(b.half * 2 + 10);
      for (const sd of [-1, 1]) put(I, vitem(`culv:${len}:${(sd > 0 ? hd : hd + PI).toFixed(3)}`, 'culvert', [len, 34, 62], Math.round(b.x + nx * sd * (b.roadHw + 10)), Math.round(b.y + ny * sd * (b.roadHw + 10)), sd > 0 ? hd : qa(b.a + PI, 64)));
      continue;
    }
    if (s.kind !== 'creek') continue;
    // where the creek runs under the road: a culvert's headwall on each edge, its arch facing the water (12-02: it ended
    // at a plain rail by the road - "it wants a culvert"), as a town creek's
    const b = s.bridge, nx = -Math.sin(b.a), ny = Math.cos(b.a), hd = qa(b.a, 64), len = Math.round(b.half * 2 + 10);
    for (const sd of [-1, 1]) put(I, vitem(`culv:${len}:${(sd > 0 ? hd : hd + PI).toFixed(3)}`, 'culvert', [len, 34, 62], Math.round(b.x + nx * sd * (b.roadHw + 10)), Math.round(b.y + ny * sd * (b.roadHw + 10)), sd > 0 ? hd : qa(b.a + PI, 64)));
    // the gorge's basalt walls either side of the falls
    // the falls: water over a ledge of layered rock, facing south, its foot on the pool's north shore - its walls in the
    // same rock, the gorge's walls drawn on to meet them
    const f = s.falls, fd = Math.max(f.drop, FALLS_LOOK.creek.drop), fr = FALLS_LOOK.creek.rock;   // (2026-10-21: the creek's fall over its ledge, a little higher)
    if (!s.bowl) fallWalls(I, s.gorge, f.x, f.w / 2 + fr);   // (s.bowl: the falls and its walls are the redwoods' kit's props - shared/world3-redwoods.js)
    if (!s.bowl) putFall(c, I, { key: `fall:${f.w}:${fd}:${fr}`, recipe: { t: 'fall', w: f.w, drop: fd, seed: 5, mist: FALLS_LOOK.creek.mist, rock: fr }, x: Math.round(f.x), y: Math.round(f.y + 10), ext: [f.w / 2 + fr + 24, fd + 90, f.w / 2 + fr + 24, 40] });
    if (!s.bowl) lightAt(I, f.x, f.y + 20, 10, 120, [0.75, 0.9, 1], 0.5, 'sign', 0);   // (the white water catches the light)
    // the footbridge across the creek below the pool
    const fb = s.footbridge, fh = qa(fb.a, 16);
    put(I, vitem(`fbr:${fb.len}:${fh.toFixed(2)}`, 'footbridge', [fb.len, 30, 6], Math.round(fb.x), Math.round(fb.y), fh));
  }
}

// ================================================================================================
// lot dressing for the painted-lot prefabs: what stood in the v1 paintings round the buildings
// ================================================================================================
// a forklift yard's (m.loadBays) pallets' row, bay or the way between in the box x, y, w, h (px)?
function bayIn(M, x, y, w, h) {
  const inBox = (px, py, m = 48) => px > x - m && px < x + w + m && py > y - m && py < y + h + m;
  return (M.loadBays || []).some((b) => inBox(b.pick.x, b.pick.y, 160) || inBox(b.bay.x, b.bay.y, 160) || b.route.some(([tx, ty]) => inBox((tx + 0.5) * TILE, (ty + 0.5) * TILE)));
}
export const PIC_SIGNS = { one: 3, minW: 128, edge: 12, gap: 8 };   // (one front in three of those a picture sign suits; the narrowest front; in from the front's end; over the board)
// a front's sign that is no name of its own: only the words any such place carries (a motel's OFFICE, a town's HOTEL,
// an airport's DEPARTURES - ARRIVALS)
const NAMELESS = new Set(['OFFICE', 'HOTEL', 'MOTEL', 'INN', 'LOBBY', 'DEPARTURES', 'ARRIVALS', 'RECEPTION']);
export const ownNameless = (t) => String(t || '').toUpperCase().split(/[^A-Z0-9']+/).filter(Boolean).every((w) => NAMELESS.has(w));
export const HOTEL_CANOPY = { w: 96, d: 34, h: 46, low: 38, max: 300, pad: 52 };   // (its least width, depth and height; the widest a long name may make it; the name's board and a margin over its words)
function addLots(c, I) {
  const M = c.M;
  M.prefabs.forEach((p, pi) => {
    const pf = PREFABS[p.key];
    if (!pf || p.hero) return;   // (the hero corner dresses itself)
    const x0 = p.tx * TILE, y0 = p.ty * TILE, w = p.tw * TILE, h = p.th * TILE, [sx0, sy0, sx1, sy1] = p.solid || pf.solid, bx0 = x0 + sx0 * TILE, bx1 = x0 + sx1 * TILE, by1 = y0 + sy1 * TILE;   // (a World v2 lot carries its own solid)
    const D = c.dist(x0 + w / 2, y0 + h / 2), rnd = rndOf(pi, 333), front = y0 + h - by1;   // px of lot in front (south) of the building
    const tree = (x, y) => { const pr = plantFor(c, { t: 'tree_a', x, y }); if (pr) flora1(I, pr[0], Math.round(pr[1] * 5) / 5, Math.round(x), Math.round(y)); };
    const key = p.key;
    if (/^house/.test(key)) {
      // a front fence or hedge with a gap at the path, a mailbox, a tree in the yard, beds by the house
      const bl = M.buildings.find((b) => b && b.prefab === pi), fy = y0 + h - 6, gapX = bx0 + (bl?.door?.tx - p.tx - sx0 + 0.5 || (sx1 - sx0) / 2) * TILE;
      const kind = D.style === 'luxury' ? 'iron' : rnd() < 0.5 ? 'picket' : 'hedge';
      if (front >= 64) {
        // (open at the path to the door and across every driveway: the garage doors' (addBuildings), the home's own
        // parking spot, the painted lot's car spots - the fence never runs across where a car comes out)
        const gaps = [[gapX - 26, gapX + 26]];
        for (const [a, b] of (bl && I.garages.get(bl.id)) || []) gaps.push([a - 8, b + 8]);
        const hm = bl && bl.home !== undefined ? M.homes[bl.home] : null;
        if (hm && hm.garage && hm.garage.x > x0 && hm.garage.x < x0 + w) gaps.push([hm.garage.x - 44, hm.garage.x + 44]);
        for (const [fx] of pf.cars || []) gaps.push([x0 + fx * w - 40, x0 + fx * w + 40]);
        gaps.sort((a, b) => a[0] - b[0]);
        let gx0 = x0 + 8;
        const run = (a, b) => { if (b - a < 24) return; if (kind === 'hedge') fenceLine(I, 'hedge', a, fy, b, fy, { h: 12 }); else fenceLine(I, kind, a, fy, b, fy); };
        for (const [a, b] of gaps) { run(gx0, Math.min(a, x0 + w - 8)); gx0 = Math.max(gx0, b); }
        run(gx0, x0 + w - 8);
        put(I, vitem(`mb:${pi % 3}`, 'mailbox', [pick(['#2c3a66', '#3a3a40', '#8a2a2e'], rnd())], gapX + 34, fy + 2));
        tree(x0 + (rnd() < 0.5 ? 40 : w - 40), by1 + front * 0.55);
      }
      if (key === 'house6' || (D.style === 'luxury' && rnd() < 0.5)) { const pw = 120, ph = 64; put(I, { key: `pool:${pw}:${ph}:${pi % 2}`, recipe: { t: 'flat', k: 'pool', w: pw, h: ph, s: pi % 2 }, x: x0 + w - 90, y: y0 + 60, ext: [62, 36, 62, 34] }); }
      return;
    }
    if (key === 'gas' || key === 'fuel') { put(I, { key: 'gas:price', recipe: { t: 'sign', text: 'FUEL 3.29', sx: 1, bg: '#d8343a', lit: true, z: 40, posts: true }, x: x0 + 40, y: y0 + h - 20, ext: [40, 70, 40, 10] }); return; }
    if (key === 'construction') {
      put(I, vitem('crane:c', 'craneTower', [230, 140], bx0 - 40, by1 - 30, 0));
      for (const [t, dx, dy] of [['lumber', 30, h - 40], ['pipes', 80, h - 30], ['pallets', 40, h - 90], ['cone', 120, h - 16], ['cone', 140, h - 16]]) put(I, vitem(`cons:${t}`, t === 'pallets' ? 'pallets' : t, t === 'pallets' ? [2, 3] : t === 'lumber' ? [1, 0] : [1], x0 + dx, y0 + dy, 0));
      fenceLine(I, 'chain', x0 + 4, y0 + h - 4, x0 + w - 4, y0 + h - 4);
      return;
    }
    if (key === 'church') { for (const dx of [24, w - 24]) put(I, fitem(`f:cypress:${dx > w / 2 ? 1 : 0}:1.2`, 'cypress', 1000 + (dx > w / 2 ? 1 : 0) * 37 + 49, x0 + dx, y0 + h - 30, 1.2)); fenceLine(I, 'iron', x0 + 8, y0 + h - 6, x0 + w / 2 - 30, y0 + h - 6); fenceLine(I, 'iron', x0 + w / 2 + 30, y0 + h - 6, x0 + w - 8, y0 + h - 6); return; }
    if (key === 'hospital') {   // (IN1-B: the entrance canopy, over the glass doors)
      const hb = M.buildings.find((q) => q && q.prefab === pi && q.walkIn), hu = hb && hb.walkIn.south ? hb.walkIn.units[0] : null;
      const hdx = hu ? (hu.door.tx + (hu.door.w || 2) / 2) * TILE : hb && hb.door && hb.door.ty >= hb.ty + hb.th - 1 ? (hb.door.tx + (hb.door.w || 1) / 2) * TILE : null;
      const lampUnder = (e) => M.props.some((p) => p && (p.t === 'lamp' || /^(tree|palm)/.test(p.t)) && Math.abs(p.x - e) < 70 && p.y > by1 - 6 && p.y < by1 + 68);
      // (a hand plan's own canopy over the doors already - St. Neon General's: this one is the ambulance bay's, at the end
      // away from the doors, clear of the street lamps along the front)
      const own = hdx !== null && M.props.some((p) => p && p.t === 'canopy' && Math.abs(p.x - hdx) < 120 && p.y > by1 - 8 && p.y < by1 + 6 * TILE);
      let ex;
      if (hdx !== null && !own) {
        // over the doors (the owner, 10-23: "Hospital entrances not lining up with overhang"): its 120 px over the 64 px
        // doorway, slid up to 20 px either way to stand clear of a street lamp or a tree there, else right over them
        ex = hdx;
        for (const d of [0, 8, -8, 16, -16, 20, -20]) if (!lampUnder(hdx + d)) { ex = hdx + d; break; }
      } else {
        ex = hdx === null || w < 360 ? x0 + w / 2 : hdx > x0 + w / 2 ? x0 + 96 : x0 + w - 96;
        if (lampUnder(ex)) for (let k = 1, dir = ex < x0 + w / 2 ? 1 : -1; k <= 30; k++) { const e2 = ex + dir * k * 8; if (!lampUnder(e2) && (hdx === null || Math.abs(e2 - hdx) > 100)) { ex = e2; break; } }
      }
      put(I, vitem('hcan:er', 'erCanopy', [1], ex, by1 + 30, 0)); lightAt(I, ex, by1 + 34, 46, 130, [1, 0.92, 0.82], 1.4, 'lamp'); return;
    }
    if (key === 'pool') {
      const pw = w - 5 * TILE - 40, ph = h - 70;
      if (pw > 60) { put(I, { key: `pool:${pw}:${ph}:0`, recipe: { t: 'flat', k: 'pool', w: pw, h: ph, s: 0 }, x: x0 + 5 * TILE + 20 + pw / 2, y: y0 + 30 + ph / 2, ext: [pw / 2 + 2, ph / 2 + 4, pw / 2 + 2, ph / 2 + 2] }); for (let k = 0; k < 4; k++) put(I, vitem('loung', 'lounger', ['#f0eee8'], x0 + 5 * TILE + 40 + k * 44, y0 + h - 18, 0)); }
      fenceLine(I, 'chain', x0 + 4, y0 + 4, x0 + w - 4, y0 + 4);
      return;
    }
    if (key === 'farmstead') {
      const barn = { w: 7 * TILE, d: 5 * TILE, seed: 134 + pi, glowOnly: true, night: NIGHT, style: 'siding', wallColor: '#a8342e', pitch: 'gable', ridge: 'ns', slope: 0.6, roof: 'shingle', roofColor: '#6a6a70', doors: [{ x: 60, w: 104, kind: 'garage', open: true, h: 64 }], windows: [16] };
      put(I, { key: `barn:${pi}`, recipe: { t: 'b', spec: barn, kit: [] }, x: x0 + 2 * TILE, y: y0 + 6 * TILE, ext: [2, 5 * TILE + 200, 7 * TILE + 2, 4] });
      put(I, vitem('silo', 'silo', [110], x0 + 9.5 * TILE, y0 + 3 * TILE));
      for (let k = 0; k < 4; k++) put(I, vitem('hay:1', 'hayBale', [true], x0 + 40 + k * 30, y0 + h - 24));
      put(I, vitem('trough', 'trough', [], x0 + 8 * TILE, y0 + h - 40));
      return;
    }
    if (key === 'junkyard') {
      for (let k = 0; k < 8; k++) put(I, vitem(`tir:${k % 3}`, 'tires', [2 + k % 3], x0 + 150 + rnd() * (w - 190), y0 + 40 + rnd() * (h - 80)));
      for (let k = 0; k < 5; k++) put(I, vitem(`drm:${k % 3}`, 'oilDrum', [['#3a5a8a', '#4a6a3a', '#8a3a2a'][k % 3], k % 2], x0 + 150 + rnd() * (w - 190), y0 + 40 + rnd() * (h - 80)));   // (drums, not heaps of garbage)
      fenceLine(I, 'chain', x0 + 4, y0 + 4, x0 + w - 4, y0 + 4, { barbed: true });
      return;
    }
    if (key === 'beachbar' || key === 'rest1' || key === 'rest2' || key === 'redawning' || key === 'greenbistro' || key === 'diner') {
      if (front < 40) return;
      for (let k = 0; k < Math.min(4, Math.floor(w / 110)); k++) { const x = x0 + 50 + k * 110, y = by1 + Math.min(front - 20, 30); put(I, vitem('ctab', 'cafeTable', [], x, y)); put(I, vitem(`umb:${key}`, 'umbrella', ['#f0ece4', key === 'redawning' ? '#a8343a' : key === 'greenbistro' ? '#2f6a4e' : '#2f7a5c'], x, y - 2)); }
      return;
    }
    if (key === 'club' || key === 'clubnova' || key === 'clubeclipse') { if (front >= 40) put(I, vitem('rope', 'ropeLine', [80], x0 + w / 2 - 60, by1 + 26)); return; }
    if (key === 'industrial' || key === 'warehouse' || key === 'repair') {
      if (front < 64 || bayIn(M, x0, by1, w, front)) return;   // (a forklift yard's pallets, bay or the way between on it: kept clear - shared/loadbays.js)
      for (let k = 0; k < 3; k++) put(I, vitem(`pal:p:${k % 2}`, 'pallets', [k, 1 + k % 3], x0 + 40 + rnd() * (w - 80), by1 + 20 + rnd() * (front - 40)));
      if (rnd() < 0.6) put(I, vitem('fork', 'forklift', ['#e0b030', true], x0 + w * 0.7, by1 + front / 2, qa(rnd() * TAU, 8)));
      if (key === 'industrial' && rnd() < 0.7) put(I, vitem(`cont:${pi % 3}`, 'container', [pick(['#a8402e', '#2f5a8a', '#3a7a4a'], rnd()), 130], x0 + 90, by1 + front / 2, 0));
      return;
    }
    if (key === 'tower1' || key === 'tower2' || key === 'hotel' || key === 'bank' || key === 'bank2' || key === 'police' || key === 'police2' || key === 'police3') {
      if (/police/.test(key)) put(I, vitem('flagp', 'flagpole', [110, null], x0 + 30, y0 + h - 14, 0, [3, 4], { flag: ['stars', x0 + 30, y0 + h - 14, 0] }));   // (the bare pole: its flag flies live, in the wind - liveart.js)
      if (/police/.test(key) && front >= 24) {   // (IN2-B: planters and a cast-iron lamp either side of the glass doors)
        const b = M.buildings.find((q) => q && q.prefab === pi && q.walkIn), u = b && b.walkIn.south ? b.walkIn.units[0] : null;
        if (u) {
          const dx = (u.door.tx + (u.door.w || 2) / 2) * TILE, dy = (u.door.ty + 1) * TILE;
          for (const sd of [-1, 1]) {
            put(I, vitem('plt:1', 'planter', [true], dx + sd * 54, dy + 10, 0));
            put(I, vitem('lp:cast:1', 'lampPost', ['cast', 1], dx + sd * 86, dy + 12)); lightAt(I, dx + sd * 86, dy + 14, 76, 150, LAMP_LIGHT.cast, 2.4, 'lamp');
          }
        }
      }
      if (key === 'hotel') {
        // its entrance canopy, in cloth (props-rural.js entryCanopy), standing before the hotel's own board: the name goes
        // up on the canopy's front edge, as a casino's on its porte-cochere (coverFronts), and the canopy is as wide as
        // the name needs, within the front (the lint's signCovered: 50 hotels' and motel offices' names behind a slab)
        const cx = x0 + w / 2, cy = by1 + 20, HC = HOTEL_CANOPY, bi = M.buildings.findIndex((q) => q && q.prefab === pi);
        const its = (bi >= 0 && I.byB.get(bi)) || [];
        const it = its.filter((q) => q.recipe && q.recipe.spec && q.recipe.spec.shop && cx > q.x + 8 && cx < q.x + q.recipe.spec.w - 8).sort((a, q) => q.y - a.y)[0];
        const sh = it ? it.recipe.spec.shop : null, sg = sh && sh.sign && sh.sign.text && !sh.sign.moved ? sh.sign : null;
        // (a casino with an entrance portal of its own - casinoPortal, the plan's art.portal: no cloth canopy, and its
        // name is on the portal's fascia, not on a board behind it)
        if (bi >= 0 && M.buildings[bi].art && M.buildings[bi].art.portal !== undefined) { if (sg) sg.moved = 'cover'; return; }
        // (the owner, 11-26 09:00: "it's okay some signs are on the canopies, don't want it to be all the canopies though" -
        // a hotel with a name of its own carries it on its canopy; an OFFICE, a plain HOTEL, an airport's DEPARTURES keep
        // the board on the wall over a plain canopy, low enough to stand under it)
        const own = sg && !ownNameless(sg.text);
        const cw = own ? clamp(boardFor(sg, HC.max - 24).cw * 2 + HC.pad, HC.w, Math.max(HC.w, Math.min(HC.max, it.recipe.spec.w - 16))) : HC.w;
        const col = sh && sh.awning ? sh.awning[0] : U.ENTRY_COLS[(bi < 0 ? pi : bi) % U.ENTRY_COLS.length], ch = own ? HC.h : HC.low;
        put(I, vitem(`hcan:h:${cw}:${ch}:${col}`, 'entryCanopy', [cw, HC.d, ch, col, 1], cx, cy, 0));
        if (own) coverSign(I, sg, cx, cy + HC.d / 2 + 1, cw - 24, HC.h + 6 + 2);
        lightAt(I, cx, cy, 42, 140, [1, 0.85, 0.6], 1.6, 'lamp');
      }
    }
  });
}

// ================================================================================================
// greenery the map does not place. Houses get beds along their front walls (clear of doors and driveways) and a
// tree in a deep front yard; the wilds get undergrowth, scrub and wild flowers by terrain, the woods more trees
// away from every path; parks get flower beds. All of it is decoration: the map's own props are what collide,
// so trees only stand where nobody walks and the rest is low enough to walk through.
// ================================================================================================
const YARD = { houses: ['rose', 'hydrangea', 'lavender', 'topBall', 'hydrangea', 'boxStone'], luxury: ['topBall', 'topCone', 'lavender', 'rose', 'topBall'], beach: ['hibiscus', 'bougain', 'bird', 'monstera'],
  rural: ['berryShrub', 'rose', 'lupines', 'hydrangea'], desert: ['agave', 'yucca', 'barrel', 'pear'], southside: ['tallGrass', 'dryGrass', 'berryShrub', 'rose'], oldtown: ['lavender', 'rose', 'boxIron', 'hydrangea'], arts: ['lavender', 'boxIron', 'rose', 'pampas'] };
const HOUSEY = new Set(['house', 'villa', 'farmhouse', 'cabin', 'cottage', 'mansion']);
const COVER = { cv: 1 };   // (marks what the greenery grows by rule, not a hand's or the map's placing: test/undergrowth.test.js)
function flora1(I, sp, k, x, y, bare = true) { const v = shapeAt(sp, x, y, NV(sp)); put(I, fitem(`f:${sp}:${v}:${k}`, sp, 1000 + v * 37 + sp.length * 7, x, y, k, null, bare)); }
function addYards(c, I) {
  c.M.buildings.forEach((b, bi) => {
    if (!b || b.gone || !HOUSEY.has(archOf(c, b))) return;
    const D = c.dist((b.tx + b.tw / 2) * TILE, (b.ty + b.th / 2) * TILE), pool = YARD[D.style] || YARD[WILDS.has(D.style) ? 'rural' : 'houses'], rnd = rndOf(bi, 515);
    const y1 = (b.ty + b.th) * TILE, doorX = b.door ? (b.door.tx + (b.door.w || 1) / 2) * TILE : -1e9, gar = (I.garages.get(bi) || []).slice();
    // (the lawn only, the plant's spread and all: never the drive's or the path's paving, nor where the car stands - the
    // owner, 11-14: shrubs and tall grass growing over a house's front path)
    const hm = b.home !== undefined ? c.M.homes[b.home] : null;
    if (hm && hm.garage && hm.garage.y > y1 - 8 && hm.garage.y < y1 + 8 * TILE) gar.push([hm.garage.x - 44, hm.garage.x + 44]);
    for (const sp of c.M.parking || []) if (sp && sp.drive && sp.x > b.tx * TILE - 40 && sp.x < (b.tx + b.tw) * TILE + 40 && sp.y > y1 - 8 && sp.y < y1 + 8 * TILE) gar.push([sp.x - 44, sp.x + 44]);
    const soft = (x, y) => { const t = c.at(x, y); return t === T.GRASS || t === T.DIRT; };
    const yardAt = (x, y, hw = 14) => soft(x, y) && soft(x - hw, y) && soft(x + hw, y) && soft(x, y + 8);
    for (let x = b.tx * TILE + 18; x < (b.tx + b.tw) * TILE - 14; x += 24 + rnd() * 18) {
      if (!yardAt(x, y1 + 10) || Math.abs(x - doorX) < 46 || gar.some(([a, q]) => x > a - 16 && x < q + 16) || rnd() < 0.2) continue;   // (46: a bed's spread clear of the door step)
      flora1(I, pick(pool, rnd()), 1, Math.round(x), y1 + 11);
    }
    // a tree in a deep front yard (not on the path or the drive)
    let deep = 0;
    for (let k = 0; k < 6 && yardAt((b.tx + b.tw / 2) * TILE, y1 + k * TILE + 16); k++) deep++;
    if (deep >= 4 && rnd() < 0.75) {
      for (let t = 0; t < 4; t++) {
        const x = (b.tx + 1 + rnd() * (b.tw - 2)) * TILE, y = y1 + (2 + rnd() * (deep - 3)) * TILE;
        if (Math.abs(x - doorX) < 70 || gar.some(([a, q]) => x > a - 40 && x < q + 40) || !yardAt(x, y, 40)) continue;
        const pr = plantFor(c, { t: 'tree_a', x, y }); if (pr) flora1(I, pr[0], Math.round(pr[1] * 5) / 5, Math.round(x), Math.round(y));
        break;
      }
    }
  });
}
// the security cameras (map.cameras): a pole on the pavement (moved off the road to the nearest kerb), looking at
// the spot it watches or along the street
function addCameras(c, I) {
  const ok = (t) => t === T.SIDEWALK || t === T.PLAZA || t === T.GRASS || t === T.LOT || t === T.DIRT;
  for (const cam of c.M.cameras || []) {
    if (!cam) continue;
    let x = cam.x, y = cam.y;
    if (!ok(c.at(x, y))) {
      let best = null;
      for (let r = 1; r <= 5 && !best; r++) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const X = x + dx * r * TILE, Y = y + dy * r * TILE; if (ok(c.at(X, Y))) { best = [X, Y]; break; } }
      if (!best) continue;
      [x, y] = best;
    }
    const far = Math.hypot(cam.x - x, cam.y - y) > 8, rd = c.roadDir(x, y, 4), hd = qa(far ? Math.atan2(cam.y - y, cam.x - x) : rd !== null ? rd : hh(x, y, 5) * TAU, 8);
    put(I, vitem(`cam:${hd.toFixed(2)}`, 'cctv', [64], Math.round(x), Math.round(y), hd, [3, 4]));
  }
}
// shopfronts: pots either side of the door, a sandwich board, tables out front of cafes where the pavement is wide
const POTS = { luxury: ['topBall', 'topCone'], towers: ['topCone', 'topBall'], oldtown: ['boxIron', 'lavender'], arts: ['boxIron', 'pot', 'lavender'], beach: ['pot', 'hibiscus'], nightlife: ['pot', 'topBall'], redlight: ['pot'], commercial: ['plg', 'boxStone', 'topBall'] };
export const CONE_AT_BOARD = 18;   // (a topiary cone in its box by a shop's door stands 64 px tall and a board's foot is 48 px up the wall: 18 px out from the wall where there's a board - 11 elsewhere, as the other pots - its tip stays under the words)
function addFrontage(c, I) {
  for (const f of I.fronts) {
    const { x0, y1, w, dx, dw, kind, st } = f, rnd = rndOf(x0, y1 + 7);
    const paved = (x, dy = 12) => { const t = c.at(x, y1 + dy); return t === T.SIDEWALK || t === T.PLAZA; };
    if (st === 'southside' || st === 'industrial' || st === 'harbor' || st === 'factory') continue;
    const pool = POTS[st] || POTS.commercial;
    for (const px of [x0 + dx - 13, x0 + dx + dw + 13]) {
      if (px < x0 + 8 || px > x0 + w - 8 || !paved(px) || rnd() < 0.3) continue;
      if (f.open && px + 18 > x0 + f.open[0] && px - 18 < x0 + f.open[1]) continue;   // (not in front of the window's OPEN - 11-16)
      const k = pick(pool, rnd());
      if (k === 'pot') put(I, vitem('pot', 'pottedPalm', [], Math.round(px), y1 + 12));
      else if (k === 'plg') put(I, vitem('plg', 'planter', [true], Math.round(px), y1 + 9));
      else flora1(I, k, 1, Math.round(px), y1 + (k === 'topCone' && f.board ? CONE_AT_BOARD : 11));   // (a cone's tip under the shop's board, not over its words: the lint's signCovered)
    }
    const bx = x0 + dx + dw + 34;
    if ((kind === 'cafe' || kind === 'diner' || kind === 'bar' || kind === 'mart') && bx < x0 + w - 10 && paved(bx, 16) && rnd() < 0.55) put(I, vitem('chalk', 'chalkboard', [], Math.round(bx), y1 + 16));
    if ((kind === 'cafe' || kind === 'diner') && paved(x0 + w / 2, 30) && paved(x0 + w / 2, 76)) {
      for (let k = 0, n = Math.min(3, Math.floor(w / 90)); k < n; k++) {
        const tx = Math.round(x0 + 40 + k * ((w - 80) / Math.max(1, n - 1 || 1))); if (Math.abs(tx - (x0 + dx + dw / 2)) < 30) continue;
        put(I, vitem('ctab', 'cafeTable', [], tx, y1 + 34));
        if (rnd() < 0.5) put(I, vitem(`umb:${kind}`, 'umbrella', ['#f0ece4', kind === 'diner' ? '#c8343a' : '#2f7a5c'], tx, y1 + 33));
      }
    }
  }
}
// Parks keep a few flower beds in the index; the wilds' ground cover is made per chunk (coverItems, below).
const FENCE_RUN = new Set(['yfence', 'chainfence', 'fenceline', 'hedgerun', 'rail']);   // (the props fenceLine lays as a run: addProp)
function addGreenery(c, I) {
  const M = c.M, W = c.W, H = c.H;
  // tiles next to a map prop (rocks, set pieces, furniture; not the trees and plants - ferns grow under trees):
  // the ground cover leaves room round them
  // (the nature kit, 11-21; concepts NR1-A, NS1-B: a rock never stands alone on bare ground) a wild boulder and a fallen
  // log keep only their own tiles clear: the undergrowth comes up to them, and the tiles beside them are `near` - loose
  // stones at a rock's foot (1), ferns and mushrooms along a log (2): coverItems
  const taken = new Uint8Array(W * H), near = new Uint8Array(W * H);
  const mark = (tx, ty, nat) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = tx + dx, y = ty + dy; if (!M.inside(x, y)) continue; const i = M.idx(x, y); if (nat && (dx || dy)) { if (!near[i]) near[i] = nat; } else taken[i] = 1; } };
  for (const p of M.props) {
    if (!p || PLANTS.has(p.t)) continue;
    const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    if (p.t === 'log') { const l = Math.min(160, p.len || 110) / 2, ux = Math.cos(p.a || 0), uy = Math.sin(p.a || 0); for (let d = -l; d <= l; d += 16) mark(Math.floor((p.x + ux * d) / TILE), Math.floor((p.y + uy * d) / TILE), 2); continue; }
    mark(tx, ty, p.t === 'boulder' && (p.s || 0) <= 34 && (p.rock || WILDS.has(c.dist(p.x, p.y).style)) ? 1 : 0);
  }
  I.near = near;
  // (the owner, 11-21: plants "through fences") a fence, wall or hedge is a line, not a prop at a point: the tiles it
  // crosses, end to end (every one is laid by fenceLine) - no bed, drift or tuft stands in them
  // ... and the map's own fence props (made when their chunk is baked, not here): the same pieces, from the prop
  const fl = I.fl || [];
  for (const p of M.props) {
    if (!p || !FENCE_RUN.has(p.t)) continue;
    const x1 = p.t === 'yfence' ? p.x1 : p.x + (p.tx || 0), y1 = p.t === 'yfence' ? p.y1 : p.y + (p.ty || 0), ns = Math.abs(x1 - p.x) < Math.abs(y1 - p.y), len = Math.hypot(x1 - p.x, y1 - p.y);
    for (let q = 0; q < len - 4; q += 80) { const l = Math.round(Math.min(80, len - q)), t = (q + l / 2) / len, x = p.x + (x1 - p.x) * t, y = p.y + (y1 - p.y) * t; if (ns) fl.push(x, y - l / 2, x, y + l / 2); else fl.push(x - l / 2, y, x + l / 2, y); }
  }
  for (let k = 0; k < fl.length; k += 4) {
    const dx = fl[k + 2] - fl[k], dy = fl[k + 3] - fl[k + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 12));
    for (let j = 0; j <= n; j++) { const x = Math.floor((fl[k] + dx * j / n) / TILE), y = Math.floor((fl[k + 1] + dy * j / n) / TILE); if (M.inside(x, y)) taken[M.idx(x, y)] = 1; }
  }
  I.fl = null;
  I.taken = taken;
  for (let ty = (M.y0 + 1) | 1; ty < M.y0 + H - 1; ty += 2) for (let tx = (M.x0 + 1) | 1; tx < M.x0 + W - 1; tx += 2) {   // (odd tiles, as on the whole map)
    const i = M.idx(tx, ty);
    if (M.tiles[i] !== T.GRASS || taken[i] || (M.reserve && M.reserve[i])) continue;
    if ((DISTRICTS[M.dist[i]] || {}).style !== 'park') continue;
    const h = hash(tx, ty, 7001);
    if (h >= 0.05 || !coverClear(c, tx, ty, 1)) continue;
    const x = Math.round((tx + 0.5 + (hash(tx, ty, 7005) - 0.5) * 1.6) * TILE), y = Math.round((ty + 0.5 + (hash(tx, ty, 7007) - 0.5) * 1.6) * TILE);
    const li = M.inside(Math.floor(x / TILE), Math.floor(y / TILE)) ? M.idx(Math.floor(x / TILE), Math.floor(y / TILE)) : i;
    if (taken[li]) continue;   // (it lands up to most of a tile off its own: not onto a fence's tile or a prop's)
    const sp = pick(['hydrangea', 'rose', 'lavender', 'flHedge', 'tulips', 'daisies', 'berryShrub'], hash(tx, ty, 7003)), v = shapeAt(sp, x, y, NV(sp));
    put(I, fitem(`f:${sp}:${v}:1`, sp, 1000 + v * 37 + sp.length * 7, x, y, 1, COVER, true));
  }
}
const COVER_HARD = new Set([T.ROAD, T.BRIDGE, T.BUILDING, T.WALL, T.SIDEWALK, T.PLAZA, T.LOT, T.FIELD, T.DOCK, T.WATER, T.DEEP, T.FLOOR, T.COUNTER]);
function coverClear(c, tx, ty, r, dirt = false) {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const t = c.tile(tx + dx, ty + dy); if (COVER_HARD.has(t) || (dirt && t === T.DIRT)) return false; }
  return true;
}
// the same next to fresh water: reeds may stand at the water's edge (nothing hard round them, water allowed)
function coverClearWet(c, tx, ty) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const t = c.tile(tx + dx, ty + dy); if (t !== T.WATER && t !== T.DEEP && COVER_HARD.has(t)) return false; }
  return true;
}

// ================================================================================================
// ground cover: what carpets the wild between the map's trees and rocks - fern beds under the woods, drifts of
// one wild flower at a time in the meadows, scrub and dry grass in the desert, heather and alpine flowers on the
// mountains, dune grass behind the beaches, reeds and cattails along the lakes and rivers. A forest floor is
// thousands of plants, so none of it is kept in the index: each chunk makes what stands on it when it is baked
// (deterministic per tile, so neighbouring chunks agree). All of it is walk-through decoration, clear of every
// road, path and building; the map's own props are what collide.
// ================================================================================================
const NAT_SP = {
  // [species, weight] by the patch a tile falls in
  forest: [['fern', 6], ['fern', 6], ['salal', 5], ['huckle', 2], ['berry', 1], ['bracken', 1], ['foxglove', 1], ['sapling', 2], ['trillium', 1], ['twigs', 1], ['cones', 1], ['litter', 1], ['strawberries', 1]],
  redwood: [['fernR', 12], ['salal', 1], ['huckle', 1], ['bracken', 1], ['foxglove', 1], ['trillium', 2], ['twigs', 1], ['sapling', 1]],
  meadowA: [['lupines', 1]], meadowB: [['poppies', 3], ['tallGrass', 1]], meadowC: [['lupines', 1], ['berryShrub', 1]], meadowD: [['poppies', 1], ['lupines', 1], ['tallGrass', 1]],
  meadowE: [['daisies', 3], ['buttercups', 2], ['clover', 1]], meadowF: [['clover', 3], ['buttercups', 1], ['strawberries', 1], ['tallGrass', 1]],
  meadowGrass: [['tallGrass', 5], ['berryShrub', 1], ['pampas', 1], ['clover', 1]],
  desert: [['creosote', 4], ['bursage', 3], ['brittle', 2], ['dryGrass', 3], ['sage', 2], ['tumble', 1]],
  desertBloom: [['brittle', 3], ['dPoppies', 2], ['dFlowers', 1]],
  desertBank: [['rushes', 3], ['tallGrass', 3], ['reeds', 2], ['dryGrass', 2], ['pampas', 1]],
  desertCacti: [['barrel', 2], ['pear', 2], ['agave', 2], ['cholla', 1], ['saguaroSmall', 1], ['yucca', 1]],
  alpine: [['heather', 4], ['juniper', 1], ['aDaisies', 3], ['aLupine', 2], ['paintbrush', 1], ['twisted', 1], ['columbine', 2], ['buttercups', 1]],
  dune: [['duneGrass', 4], ['beachGrass', 3], ['icePlant', 1]],
  shore: [['reeds', 3], ['cattails', 3], ['tallGrass', 1], ['rushes', 2]],
  jungle: [['fern', 5], ['monstera', 4], ['elephant', 3], ['bird', 2], ['hibiscus', 1], ['fern', 3], ['salal', 1]],
};
const TOWN_COVER = {
  houses: [['wildflowers', 2], ['daisies', 2], ['tallGrass', 2], ['lupines', 1], ['berryShrub', 1]],
  luxury: [['lavender', 2], ['hydrangea', 2], ['rose', 1], ['daisies', 2], ['pampas', 1]],
  beach: [['beachGrass', 3], ['duneGrass', 2], ['icePlant', 2], ['hibiscus', 1], ['bougain', 1]],
  apartments: [['tallGrass', 3], ['daisies', 2], ['dryGrass', 1]],
  oldtown: [['lavender', 2], ['poppies', 2], ['daisies', 2]],
};
// (u is a clumping draw - a value noise mixed with a hash - bunched round the middle, so the list's middle won: the
// desert's brittlebush, 2 of 15 by weight, four times as often as creosote's 4. Evened out through the draw's own
// spread, measured: Q16 its sixteenths - the owner's 11-25 note, "the desert scrub leans to one plant")
const Q16 = [0.007, 0.229, 0.29, 0.335, 0.373, 0.407, 0.439, 0.47, 0.5, 0.53, 0.561, 0.593, 0.627, 0.664, 0.709, 0.77, 0.988];
const evenU = (u) => { if (u <= Q16[0]) return 0; for (let k = 1; k < 17; k++) if (u <= Q16[k]) return (k - 1 + (u - Q16[k - 1]) / (Q16[k] - Q16[k - 1])) / 16; return 0.999; };
const pickW = (list, u) => { let t = 0; for (const e of list) t += e[1]; let a = evenU(u) * t; for (const e of list) { a -= e[1]; if (a < 0) return e[0]; } return list[list.length - 1][0]; };
// Which fern grows where (the owner, 11-24 18:00: "a lot of variety of ferns"; 11-25 03:05: "go easy on the gold
// bracken and use it sparingly and in places that would make sense logically, and sometimes in little clusters but
// mostly just good detail to add in sparingly among the other green fern"). A bed is mostly one kind (drift: a slow
// noise), by how wet the ground is: at a bank the lady fern and maidenhair, near water lady and the giant chain fern,
// on the ordinary floor sword and deer fern with an old tussock or a clutch of fiddleheads now and then, in a sunlit
// gap bracken - and there only, the gold: a small cluster where `gold` runs high, a stray frond in twenty-five.
// q: { base, wet 0|1|2, dry, redwood, drift 0..1, gold 0..1, u 0..1 } -> a species name.
export const FERN_BASE = new Set(['fern', 'fernR', 'bracken']), FERN_GOLD = { cluster: 0.84, in: 0.7, stray: 0.04 };
export function fernKind(q) {
  const u = q.u, sword = q.redwood ? 'fernR' : 'fSword';
  if (q.wet === 2) return u < 0.45 ? 'fLady' : u < 0.75 ? 'fMaiden' : u < 0.9 ? 'fDeer' : 'fSwordS';
  if (q.wet === 1) return q.drift < 0.5 ? (u < 0.6 ? 'fLady' : u < 0.85 ? sword : 'fDeer') : (u < 0.5 ? 'fChain' : u < 0.75 ? 'fLady' : sword);
  if (q.dry) {
    if (q.gold > FERN_GOLD.cluster) return u < FERN_GOLD.in ? 'fGold' : 'fBracken';
    return u < FERN_GOLD.stray ? 'fGold' : u < 0.72 ? 'fBracken' : 'fSwordS';
  }
  if (q.base === 'bracken') return 'fBracken';
  if (q.drift < 0.3) return u < 0.65 ? 'fDeer' : u < 0.9 ? sword : 'fFiddle';
  if (q.drift < 0.75) return u < 0.6 ? sword : u < 0.8 ? 'fSwordS' : u < 0.88 ? 'fClump' : u < 0.94 ? 'fFiddle' : 'fLady';
  return u < 0.4 ? 'fLady' : u < 0.75 ? sword : u < 0.9 ? 'fChain' : 'fDeer';
}
function fernAt(c, tx, ty, x, y, base) {
  const M = c.M, wat = (r) => { for (let k = 0; k < 8; k++) { const X = tx + Math.round(Math.cos(k * 0.785) * r), Y = ty + Math.round(Math.sin(k * 0.785) * r); if (M.inside(X, Y) && M.tiles[M.idx(X, Y)] === T.WATER) return true; } return false; };
  const wet = wat(1) || wat(2) ? 2 : wat(4) || wat(6) ? 1 : 0, di = c.di(x, y);
  return fernKind({ base, wet, dry: !wet && vnoise(x, y, 90, 7107) < 0.32, redwood: di === 29 || di === 47, drift: vnoise(x, y, 130, 7211), gold: vnoise(x, y, 44, 7213), u: hash(tx, ty, 7215) });
}
// what a wild tile grows, or null: [species, scale]
const inWashBed = (list, x, y) => { let best = 0; for (const e of list) { if (x < e.bb[0] || x > e.bb[2] || y < e.bb[1] || y > e.bb[3]) continue; const P = e.pts, r2 = e.hw * e.hw * 0.7, b2 = e.bank ? e.hw * e.hw * e.bank * e.bank : 0; for (let k = 1; k < P.length; k++) { const ax = P[k - 1][0], ay = P[k - 1][1], dx = P[k][0] - ax, dy = P[k][1] - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)), qx = x - ax - dx * t, qy = y - ay - dy * t, q = qx * qx + qy * qy; if (q < r2) return 2; if (q < b2) best = 1; } } return best; };   // (2 in a wash's bed, 1 on its banks)
// The desert's small plants (concepts NA1-C, NS1-C, SC3-F: dry scrub, a cactus here and there, bloom a rare patch -
// brittlebush's yellow first). 11-25: a bloom patch was 22.8% of the desert and 39% of its small plants were flower
// beds; now a patch is `zone` of a slow noise and `share` of its tiles carry a plant.
export const DESERT_BLOOM = { zone: 0.84, share: 0.2 };
export const desertCover = (pa, pb, h, h2) => (pa > DESERT_BLOOM.zone && h < DESERT_BLOOM.share ? [pickW(NAT_SP.desertBloom, h2), 1] : pb > 0.7 && h < 0.08 ? [pickW(NAT_SP.desertCacti, h2), 1] : h < 0.1 + pb * 0.08 ? [pickW(NAT_SP.desert, h2), 1] : null);
function coverAt(c, tx, ty, x, y) {
  const M = c.M, i = M.idx(tx, ty), t = M.tiles[i];
  if (t !== T.GRASS && t !== T.DIRT && t !== T.SAND) return null;
  if ((M.reserve[i] & 192) === 192) return null;   // (a tidepool shelf's bare basalt: shared/world3-coast.js)
  const wb = M.washes ? inWashBed(M.washes, x, y) : 0;
  if (wb === 2 || (wb === 1 && hash(tx, ty, 7191) > 0.3)) return null;   // (a dry wash's gravel bed: bare; its sandy banks: a few plants - shared/naturesites.js wash)
  if (M.reserve[i] & 64) {   // the jungle floor (Coral Cay): dense big leaves, a few gaps
    const h = hash(tx, ty, 7121);
    return h < 0.8 ? [pickW(NAT_SP.jungle, vnoise(x, y, 50, 7123) * 0.7 + hash(tx, ty, 7125) * 0.3), 1 + (h < 0.2 ? 0.2 : 0)] : null;
  }
  const dry = M.dist[i] === 50 || (DISTRICTS[M.dist[i]] || {}).isl === 'Red Rock Desert' || ((M.reserve[i] & 128) && [[5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, b]) => M.inside(tx + a, ty + b) && M.dist[M.idx(tx + a, ty + b)] === 50));   // (the desert, its towns, and a river's bank beside it - the bank's tiles are the water's district)
  if (M.reserve[i] & 128) {
    const h = hash(tx, ty, 7141), pb = vnoise(x, y, 80, 7143), pa = vnoise(x, y, 160, 7147), h2 = vnoise(x, y, 60, 7145) * 0.7 + hash(tx, ty, 7149) * 0.3;
    if (t === T.SAND) return h < 0.07 && !(M.distSea && M.distSea[i] < 16 && !dry) ? [pickW(dry ? NAT_SP.desert : NAT_SP.shore, h2), 1] : null;   // (a few on the gravel bars; the desert's dry washes, tracks and the ghost town's street: desert scrub - reeds stood in Dusty Hollow's street)
    const d = M.distRiver ? M.distRiver[i] : 99;
    if (d > 0 && d <= 6) return pb > 0.3 && h < 0.85 ? [pickW(NAT_SP.shore, h2), 1 + (h < 0.3 ? 0.15 : 0)] : null;
    if (dry) return h < 0.3 ? [pickW(NAT_SP.desertBank, h2), 1] : null;   // (a desert river's green strip: rushes and grasses, no meadow flowers)
    if (pa > 0.6 && h < 0.34) return [pickW([NAT_SP.meadowA, NAT_SP.meadowB, NAT_SP.meadowD, NAT_SP.meadowE][Math.floor(vnoise(x, y, 400, 7151) * 4) % 4], h2), 1];
    return h < 0.14 ? [pickW(NAT_SP.meadowGrass, h2), 1] : null;
  }
  const st = (DISTRICTS[M.dist[i]] || {}).style;
  if (TOWN_COVER[st] && t === T.GRASS) {   // the open grass in town: light drifts of what grows there
    const pa = vnoise(x, y, 150, 7131), h = hash(tx, ty, 7133);
    return pa > 0.62 && h < 0.3 ? [pickW(TOWN_COVER[st], vnoise(x, y, 60, 7135) * 0.7 + hash(tx, ty, 7137) * 0.3), 1] : null;
  }
  if (!WILDS.has(st) || st === 'airport') return null;
  const bio = c.biome(x, y), h = hash(tx, ty, 7101), h2 = vnoise(x, y, 70, 7103) * 0.75 + hash(tx, ty, 7103) * 0.25; // (h2: clumps of one plant)
  if (bio === 9) return null;   // (World v3's snowfields: nothing grows on them)
  const pa = vnoise(x, y, 170, 7105), pb = vnoise(x, y, 90, 7107);   // patches: big drifts, smaller clumps
  // water's edge: reeds and cattails in clumps along lakes and rivers (not the sea)
  const nearFresh = (M.distRiver && M.distRiver[i] > 0 && M.distRiver[i] <= 8) || (M.lake && (M.lake[M.idx(tx - 1, ty)] || M.lake[M.idx(tx + 1, ty)] || M.lake[M.idx(tx, ty - 1)] || M.lake[M.idx(tx, ty + 1)]));
  if (nearFresh && t !== T.SAND) return pb > 0.42 && h < 0.75 ? [pickW(NAT_SP.shore, h2), 1] : null;
  if (t === T.SAND && dry) return h < 0.04 ? [pickW(NAT_SP.desert, h2), 1] : null;   // (World v3's desert sand sheets: sparse dry scrub, no dune grass)
  if (t === T.SAND || bio === 5) {
    const back = M.distSea ? M.distSea[i] : 99;   // (quarter tiles) dune grass only behind the wet sand
    return back > 14 && pa > 0.45 && h < 0.35 ? [pickW(NAT_SP.dune, h2), 1] : null;
  }
  if (bio === 2 && (c.di(x, y) === 29 || c.di(x, y) === 47)) {
    const fp = vnoise(x, y, 150, 7163) * 0.7 + vnoise(x, y, 46, 7165) * 0.3;
    if (fp > 0.48 && h < 0.4) return [pickW(NAT_SP.redwood, h2), 1];
    if (vnoise(x, y, 120, 7161) > 0.55 && h < 0.62) return ['sorrel', 1];
    return h < 0.05 ? [pickW(NAT_SP.redwood, h2), 1] : null;
  }
  if (bio === 2) {
    if (pb < 0.25 && h < 0.8) return null;                              // (sunlit gaps)
    if (h > 0.72) return null;
    return [pickW(c.di(x, y) === 29 ? NAT_SP.redwood : NAT_SP.forest, h2), 1 + (hash(tx, ty, 7109) > 0.6 ? 0.2 : 0)];
  }
  if ((bio === 3 && !SEA_ISLES.has(M.dist[i])) || st === 'desert') {
    return desertCover(pa, pb, h, h2);
  }
  if (bio === 4) return pb > 0.5 && h < 0.2 ? [pickW(NAT_SP.alpine, h2), 1] : h < 0.03 ? [pickW(NAT_SP.alpine, h2), 1] : null;
  // meadows: a drift of one flower, tall grass between, plain grass most of the way
  if (pa > 0.62 && h < 0.32) return [pickW([NAT_SP.meadowA, NAT_SP.meadowB, NAT_SP.meadowC, NAT_SP.meadowD, NAT_SP.meadowE, NAT_SP.meadowF][Math.floor(vnoise(x, y, 400, 7111) * 6) % 6], h2), 1];
  if (pb > 0.66 && h < 0.22) return [pickW(NAT_SP.meadowGrass, h2), 1];
  return h < 0.015 ? [pickW(NAT_SP.meadowGrass, h2), 1] : null;
}
// every cover plant whose picture can touch chunk (cx, cy): ground points from a little above it (shadows,
// leaves) to a plant's height below it, a plant's half width either side
// the ground cover keeps off the railway's bed (the owner, 10-16: "plants and trees on train tracks"): the tiles by a
// ground-level track, further on its south side (a plant's sprite stands up north of its foot, over the ballast)
const RAILCLEAR = new WeakMap();
function railClear(M) {
  let s = RAILCLEAR.get(M);
  if (s) return s;
  s = new Set();
  for (const R of (M.rails || (M.rail ? [M.rail] : [])).concat(M.arrivals || [])) {
    const P = R && R.pts, n = P ? P.length : 0;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n];
      if (a.under || b.under || (a.ez && b.ez)) continue;
      const L = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 16));
      if (L > 400) continue;   // (the loop's closing jump, if it isn't closed)
      for (let k = 0; k <= L; k++) {
        const x = a.x + (b.x - a.x) * k / L, y = a.y + (b.y - a.y) * k / L;
        for (let ty = Math.floor((y - 72) / TILE); ty <= Math.floor((y + 110) / TILE); ty++) for (let tx = Math.floor((x - 72) / TILE); tx <= Math.floor((x + 72) / TILE); tx++) if (M.inside(tx, ty)) s.add(M.idx(tx, ty));
      }
    }
  }
  RAILCLEAR.set(M, s);
  return s;
}
// ...and off the dirt roads' beds (the owner, 10-23: "Dirt trails getting a lot of vegetation growing on it ... fully stacked
// with bushes and trees ... isn't right"): a ground-level dirt road's bed (2) grows nothing; its edges (1) a tuft of grass
// now and then - an old track's weeds, not its scrub. The dirt roads of the map's road graph and its off-road tracks.
// the farmed strips: World v3's orchards and lavender and sunflower rows (m.orchards), the nature sites' orchard and
// vineyard (their landmarks)
export function farmRects(M) {
  const F = M._farm;
  if (F && F.o === M.orchards && F.l === M.landmarks) return F.out;
  const out = (M.orchards || []).slice();
  for (const l of M.landmarks || []) if (l && (l.type === 'orchard' || l.type === 'vineyard')) out.push({ x: l.x, y: l.y, w: l.w, h: l.h, k: l.type });
  Object.defineProperty(M, '_farm', { value: { o: M.orchards, l: M.landmarks, out }, enumerable: false, configurable: true, writable: true });
  return out;
}
const TRACKCLEAR = new WeakMap();
function trackClear(M) {
  let s = TRACKCLEAR.get(M);
  if (s) return s;
  s = new Map();
  const lay = (P, hw) => {
    for (let k = 1; k < P.length; k++) {
      const ax = P[k - 1][0], ay = P[k - 1][1], bx = P[k][0], by = P[k][1], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 8));
      if (L > 4000) continue;
      for (let j = 0; j <= n; j++) {
        const x = ax + (bx - ax) * j / n, y = ay + (by - ay) * j / n, r = Math.ceil((hw + 10) / TILE);
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const tx = Math.floor(x / TILE) + dx, ty = Math.floor(y / TILE) + dy;
          if (!M.inside(tx, ty)) continue;
          const d = Math.hypot((tx + 0.5) * TILE - x, (ty + 0.5) * TILE - y), v = d < hw - 6 ? 2 : d < hw + 10 ? 1 : 0;
          if (!v) continue;
          const i = M.idx(tx, ty);
          if ((s.get(i) || 0) < v) s.set(i, v);
        }
      }
    }
  };
  for (const e of M.edges || []) if (e && e.kind === 'dirt' && !e.lvl && !e.tunnel && e.pts && e.pts.length > 1) lay(e.pts.map((q) => [q.x, q.y]), e.hw || 32);
  for (const r of M.tracks || []) if (r && r.pts && r.pts.length > 1) lay(r.pts, r.hw || 24);
  TRACKCLEAR.set(M, s);
  return s;
}
// (the owner, 11-06: nothing meant to be seen behind a tree) the tiles in front of what is - a door on a front, an ATM, a
// standing sign, a chess table, a bus stop: up to 8 tiles south of it (a big oak's crown), a crown's width either side - grow nothing tall
// (shared/world3-greens.js sightlines3 moves the map's own trees; tools/visaudit.mjs measures it)
const SIGHT = new WeakMap();
function sightTiles(M) {
  let s = SIGHT.get(M);
  if (s) return s;
  s = new Set();
  const mark = (x, y, hw) => { for (let ty = Math.floor(y / TILE); ty <= Math.floor(y / TILE) + 8; ty++) for (let tx = Math.floor((x - hw - 112) / TILE); tx <= Math.floor((x + hw + 112) / TILE); tx++) if (M.inside(tx, ty)) s.add(M.idx(tx, ty)); };
  for (const p of M.pois || []) { const b = p && p.b !== undefined ? M.buildings[p.b] : null; if (b && p.y >= (b.ty + b.th) * TILE - 4) mark(p.x, (b.ty + b.th) * TILE, 16); else if (p) mark(p.x, p.y, 8); }
  for (const p of M.props) if (p && (p.t === 'textsign' || p.chess || p.t === 'busstop' || p.t === 'mapboard' || p.t === 'campfire')) mark(p.x, p.y, p.t === 'textsign' ? 60 : 16);
  SIGHT.set(M, s);
  return s;
}
// (the owner, 11-14: nothing growing on a home's door step) the tiles at the foot of each home's door, and either side
const STEPS = new WeakMap();
function stepTiles(M) {
  let s = STEPS.get(M);
  if (s) return s;
  s = new Set();
  for (const h of M.homes || []) { const b = h ? M.buildings[h.b] : null; if (!b || !b.door) continue; for (let k = -1; k <= (b.door.w || 1); k++) for (const dy of [0, 1]) if (M.inside(b.door.tx + k, b.door.ty + dy)) s.add(M.idx(b.door.tx + k, b.door.ty + dy)); }
  STEPS.set(M, s);
  return s;
}
const NEAR_T = new Set([T.GRASS, T.DIRT, T.SAND]);
function coverItems(c, I, cx, cy) {
  const out = [], W = c.W, H = c.H, taken = I.taken, near = I.near, rails = railClear(c.M), trk = trackClear(c.M), sight = sightTiles(c.M), steps = stepTiles(c.M);
  // (World v3's orchards and the lavender and sunflower rows, the nature sites' orchard and vineyard: farmed - no wild
  // flowers or scrub among the rows, a tuft of grass now and then just outside them: shared/world3-biomes.js m.orchards)
  const X0 = cx * CH - 120, Y0 = cy * CH - 80, X1 = (cx + 1) * CH + 120, Y1 = (cy + 1) * CH + 140;
  const orch = farmRects(c.M).filter((r) => r.x < X1 && r.x + r.w > X0 && r.y < Y1 && r.y + r.h > Y0);
  const tx0 = Math.max(c.M.x0 + 1, Math.floor((cx * CH - 80) / TILE)), tx1 = Math.min(c.M.x0 + W - 2, Math.floor(((cx + 1) * CH + 80) / TILE));
  const ty0 = Math.max(c.M.y0 + 1, Math.floor((cy * CH - 40) / TILE)), ty1 = Math.min(c.M.y0 + H - 2, Math.floor(((cy + 1) * CH + 110) / TILE));
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const i = c.M.idx(tx, ty);
    const res = c.M.reserve ? c.M.reserve[i] : 0, lush = res & 128;   // (128: a river's lush banks - reeds right to the water)
    if ((taken && taken[i]) || (res & ~64 && !lush) || (res & 16) || rails.has(i) || steps.has(i)) continue;
    const tk = trk.get(i) || 0;
    if (tk === 2) continue;
    // (anywhere in its tile: no rows - and in it: rounded up to the next tile's edge, a plant stood in the tile beside,
    // a pasture rail's: test/undergrowth.test.js, 11-24)
    const x = Math.min(Math.round((tx + hash(tx, ty, 7005)) * TILE), (tx + 1) * TILE - 1), y = Math.min(Math.round((ty + hash(tx, ty, 7007)) * TILE), (ty + 1) * TILE - 1);
    let weed = tk === 1;
    if (orch.length) {
      const o = orch.find((q) => x >= q.x - 16 && x < q.x + q.w + 16 && y >= q.y - 16 && y < q.y + q.h + 16);
      if (o) { if (orch.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h)) continue; weed = true; }   // (among the rows nothing; along the strip's edge a tuft now and then)
    }
    let r = coverAt(c, tx, ty, x, y);
    const nr = near ? near[i] : 0;
    if (nr && !r && NEAR_T.has(c.M.tiles[i])) {   // (bare ground beside a rock or a log: its stones, its ferns and mushrooms)
      const hn = hash(tx, ty, 7191), bio = c.biome(x, y);
      if (nr === 1) { if (hn < 0.6) r = [SEA_ISLES.has(c.di(x, y)) || bio === 5 ? 'stonesDark' : bio === 3 || c.dist(x, y).style === 'desert' ? 'stonesRed' : 'stones', 1]; }
      else if (hn < 0.5 && bio !== 3) r = [hn < 0.22 ? 'toadstools' : bio === 2 && hn < 0.4 ? 'fLicorice' : 'fern', 1];   // (in the woods the licorice fern: it grows on and by logs and mossy rock)
    }
    if (!r || !(lush ? coverClearWet(c, tx, ty) : coverClear(c, tx, ty, 1))) continue;
    if (weed) {
      if (hash(tx, ty, 7177) > 0.3) continue;
      r = [/^(creosote|bursage|brittle|dryGrass|sage|tumble|dFlowers|dPoppies|barrel|pear|agave|cholla|saguaroSmall|yucca|heather|juniper|twisted|aDaisies|aLupine|paintbrush)$/.test(r[0]) ? 'dryTuft' : 'weed', 1];
    }
    if (FERN_BASE.has(r[0]) && c.biome(x, y) === 2) r = [fernAt(c, tx, ty, x, y, r[0]), 1];   // (the fern kit, by wetness and in drifts)
    const [sp, k] = r, v = shapeAt(sp, x, y, NV(sp));
    if (sight.has(i) && (SPECIES[sp] ? SPECIES[sp][2] : 0) * k > 80) continue;
    if ((SPECIES[sp] ? SPECIES[sp][1] : 0) * k > 50 && TOWN_COVER[(DISTRICTS[c.M.dist[i]] || {}).style] && !coverClear(c, tx, ty, 2)) continue;   // (a wide drift in town: two tiles clear of a path or a drive, not one - its spread reaches over - the owner, 11-14)
    out.push(fitem(`f:${sp}:${v}:${k}`, sp, 1000 + v * 37 + sp.length * 7, x, y, k, COVER));
  }
  return out;
}

// ================================================================================================
// walk-in interiors, cut away: no roof, walls cut low (the back wall stays), the shop floor, counters, shelves
// ================================================================================================
const FLOORK = { convenience: 'tileWhite', pharmacy: 'tileWhite', grocery: 'tileWhite', coffee: 'woodFloor', clothing: 'woodFloor', barber: 'checker', sports: 'rubber', hardware: 'platform', gunshop: 'platform',
  pawn: 'woodFloor', club: 'checker', fence: 'checker', hospital: 'tileWhite', reception: 'tileWhite', bank: 'stoneTile', courthouse: 'stoneTile', fishmarket: 'tileGreen', tackle: 'woodFloor', police: 'platform',
  roadhouse: 'woodFloor', laundry: 'tileWhite', records: 'checker', books: 'woodFloor', clothes: 'woodFloor', florist: 'tileGreen', salon: 'checker' };
// A section of a walk-in building cut away round its room, or null for one with no room in it (a section of a deep
// footprint wholly behind the room, a closed shop along the row): that stays as it stands, roofed. base: the section's
// own building recipe - a room in front of the building's back rooms (shared/map.js roomDepth) has them drawn as they
// stand behind its back wall (r.back, makeCut), their roof and what's on it.
function cutRecipe(c, b, s, spec, base) {
  const W = s.tw * TILE, Dd = s.th * TILE, wi = b.walkIn, units = [];
  if (wi.y0 > s.ty + s.th - 1 || wi.y1 < s.ty) return null;
  for (const u of wi.units) {
    const ux0 = Math.max(u.x0, s.tx), ux1 = Math.min(u.x1, s.tx + s.tw - 1);
    if (ux1 < ux0) continue;
    const blk = u.cells !== undefined && c.M.cellBlocks ? c.M.cellBlocks[u.cells] : null, ox = s.tx * TILE, oy = s.ty * TILE;   // (a police station's cells: shared/cells.js)
    const cells = blk ? { bars: blk.bars.map((q) => [q[0] - ox, q[1] - oy, q[2] - ox, q[3] - oy]), cells: blk.cells.map((q) => ({ door: [q.door.x - ox, q.door.y - oy], bench: [q.bench.x - ox, q.bench.y - oy], toilet: [q.toilet.x - ox, q.toilet.y - oy] })), dir: blk.south ? 1 : -1, back: (blk.south ? blk.y0 : blk.y1) - oy } : null;
    const bw = u.kind === 'bowling' && c.M.bowling ? c.M.bowling : null;   // (Pinwheel Lanes: shared/bowling.js lays the lanes out)
    const bowl = bw ? { lanes: bw.lanes.map((L) => ({ ax: L.ax - ox, foul: L.foulY - oy, back: L.backEdge - oy, dir: L.dir, len: L.len, k: L.k || 1, w: L.w || 44, ap: L.appr || 2 * TILE })), ca: (u.x1 - (bw.big ? 6 : 3) - s.tx) * TILE, cb: (u.x1 - s.tx) * TILE, kit: bw.kit ? bw.kit.map((q) => ({ t: q.t, b: [q.b[0] - ox, q.b[1] - oy, q.b[2] - ox, q.b[3] - oy] })) : null } : null;
    const cm = u.kind === 'cinema' && c.M.cinema ? c.M.cinema : null;   // (The Grand Theater: shared/cinema.js lays the screens out)
    const cine = cm ? { rooms: cm.rooms.map((R) => ({ x0: R.x0 - ox, x1: R.x1 - ox, y0: R.y0 - oy, y1: R.y1 - oy, back: R.backEdge - oy, dir: R.dir, seats: R.seats.map((q) => [q.x - ox, q.y - oy, q.row]), sx0: R.screen.x0 - ox, sx1: R.screen.x1 - ox, sh: R.screen.h, lift: R.screen.lift })), cc: (cm.cc - s.tx) * TILE, wall: (cm.wallRow - s.ty) * TILE, tw: (cm.tierWalls || []).map((y) => (y - s.ty) * TILE), ca: (cm.ca - s.tx) * TILE, cb: (cm.cb + 1 - s.tx) * TILE, dir: cm.south ? 1 : -1 } : null;
    const fl = u.kind === 'coffee' ? foodLayout(b, u, TILE) : null, food = fl ? { L: fl, ox, oy } : null;   // (IN8: a food place's fit-out, shared/foodrooms.js)
    const cr = u.casino ? casinoRoom(b, u, TILE) : null, cs = cr ? { R: cr, ox, oy } : null;
    const sr = !fl && !blk && !cr && !LOBBY[u.kind] ? shopRoom(b, u, TILE, c.M) : null, shop = sr ? { R: sr, ox, oy } : null;   // (a shop by its trade: shared/shoprooms.js)
    units.push({ x0: (ux0 - s.tx) * TILE, x1: (ux1 - s.tx + 1) * TILE, fx0: (u.x0 - s.tx) * TILE, fx1: (u.x1 - s.tx + 1) * TILE, cy: (u.counterRow - s.ty) * TILE, kind: u.kind, dx: (u.door.tx - s.tx) * TILE, dw: (u.door.w || 2) * TILE, cells, bowl, cine, food, shop, cs, trade: u.trade || null });
  }
  if (!units.length) return null;
  // the parts of the room no shop has: the shops' stock (shopart.js drawStock) - or, where the gang is in the building, the Counting
  // Room (casinoart.js) - each three tiles across at least, this section's share of it
  const bare = [];
  if (wi.south) for (let x = wi.x0, U = [...wi.units].sort((p, q) => p.x0 - q.x0), k = 0; ; k++) {
    const e = k < U.length ? U[k].x0 : wi.x1 + 1;
    if (e - x >= 3) { const a = Math.max(x, s.tx), z = Math.min(e, s.tx + s.tw); if (z > a) bare.push([(a - s.tx) * TILE, (z - s.tx) * TILE, x < a || a === wi.x0 ? 0 : 1, z < e || z === wi.x1 + 1 ? 0 : 1]); }
    if (k >= U.length) break;
    x = Math.max(x, U[k].x1 + 1);
  }
  const gang = bare.length === 1 && bare[0][1] - bare[0][0] >= 4 * TILE && c.M.pois.some((q) => q && q.kind === 'gang' && q.b === b.id) ? 1 : 0;
  const inY0 = (wi.y0 - s.ty) * TILE, inY1 = (wi.y1 - s.ty + 1) * TILE;
  // the back rooms behind the room's back wall, when they're in this section (the camera looks over them into the room
  // in front - a room with its door on the north side has them in front of it, cut low with the rest): the building's
  // own recipe, without the rooftop kit standing over the room (it would be cut in two)
  let back = null;
  if (wi.south && wi.y0 - 1 > b.ty && inY0 > 0 && base && base.t === 'b' && !base.frame) {
    const behind = (k, y) => { const q = KITS[kitBase(k)], kd = q ? (k.endsWith('@') ? q[0] : q[1]) : 0; return y + kd / 2 < inY0 - 4; };
    const up = base.up && base.up.y < inY0 ? { ...base.up, kit: (base.up.kit || []).filter(([k, , y]) => behind(k, base.up.y + y)) } : null;
    back = { ...base, kit: (base.kit || []).filter(([k, , y]) => behind(k, y)), up };
  }
  // (ew / ee: the section has the building's west / east wall - a big walk-in is drawn in sections, open to each other;
  // a room starting on the line where a section behind it starts is drawn a pixel in from it, its back wall in front of
  // that section's own south wall so it shows over it)
  // (north: the room's doorway is in its north wall - shared/map.js walkInSouth turned it round, or a hand plan faces a
  // street there - so that wall is drawn as its front, the glass and the doorways, and the south wall as its back, cut
  // low and shut: makeCut)
  return { t: 'cut', w: W, d: Dd, H: Math.min(buildingH(spec), 120), Hb: buildingH(spec), wall: spec.style || 'stucco', wallColor: spec.wallColor || null, seed: spec.seed, units, inY0: inY0 === 0 ? 1 : inY0, inY1, back, ew: s.tx <= b.tx, ee: s.tx + s.tw >= b.tx + b.tw, ...(wi.south ? null : { north: true }), ...(bare.length ? { bare, ox: s.tx * TILE, oy: s.ty * TILE, ...(gang ? { gang } : null) } : null) };
}
function makeCut(r) {
  const { w, d } = r, CUT = 18, BY = r.inY0;
  // the back rooms (r.back): the building as it stands behind the room's back wall; the wall's face goes up to their roof
  const O = r.back ? makeBld(r.back) : null, oy = O ? O.ay - d : 0, fh = O ? new Int32Array(w).fill(r.Hb || r.H) : null;
  if (O) {
    const top = new Int32Array(w).fill(-1);
    for (let row = 0; row < O.h; row++) for (let x = 0; x < Math.min(w, O.w); x++) {
      const i = row * O.w + x, Y = row - oy + O.z[i];
      if (O.col[i * 4 + 3] && Y >= BY - 3 && Y < BY && O.z[i] > top[x]) top[x] = O.z[i];
    }
    for (let x = 0; x < w; x++) if (top[x] >= 0) fh[x] = top[x];
  }
  let H = r.H;
  if (fh) for (let x = 0; x < w; x++) H = Math.max(H, fh[x]);
  const G = new GBuf(w, Math.max(d + H + 8, O ? O.ay : 0)); G.ax = 0; G.ay = G.h;
  if (O) {
    const dy = G.ay - O.ay;
    for (let row = 0; row < O.h; row++) for (let x = 0; x < Math.min(w, O.w); x++) {
      const i = row * O.w + x, j = i * 4;
      if (!O.col[j + 3] || row - oy + O.z[i] >= BY) continue;
      const di = (row + dy) * G.w + x, dj = di * 4;
      for (let k = 0; k < 4; k++) { G.col[dj + k] = O.col[j + k]; G.nrm[dj + k] = O.nrm[j + k]; G.emi[dj + k] = O.emi[j + k]; }
      G.z[di] = O.z[i]; G.flag[di] = O.flag[i];
    }
  }
  const WR = r.wall === 'brick' ? MAT.brick : r.wall === 'brickDark' ? MAT.brickDark : ramp(r.wallColor || '#d8cfc0', 6, 3), CAP = ramp('#8a8680', 5, 2);
  const gy = (Y, z) => G.ay - d + Y - z;   // sprite row of ground point Y (from the section's north edge) at height z
  const wallAt = (u, v) => (r.wall === 'brick' || r.wall === 'brickDark') ? ((v % 4 === 0 || (u + (Math.floor(v / 4) & 1) * 4) % 8 === 0) ? MAT.concrete[2] : WR[3 - ((hash(u >> 3, v >> 2, r.seed) * 2) | 0)]) : WR[3 + (hash(u >> 2, v >> 2, r.seed) > 0.85 ? -1 : 0)];
  const px = (x, Y, z, c, n, f = 0, e = null) => zw(G, x, gy(Y, z), c, n, z, f, e);
  // floor
  for (const u of r.units) {
    if (u.bowl) { bowlingFloor(u, r, px); continue; }
    if (u.cine) { cinemaFloor(u, r, px); continue; }
    const fk = FLOORK[u.trade] || FLOORK[u.kind] || 'woodFloor', lob = LOBBY[u.kind], fo = u.food ? FOOD_FLOOR[u.food.L.style] : null, sh = u.shop && u.shop.R.floor ? u.shop : null;
    if (u.cs) { const C = u.cs; for (let Y = r.inY0; Y < r.inY1; Y++) for (let x = u.x0; x < u.x1; x++) px(x, Y, 0, casinoFloorPx(C.R, x + C.ox, Y + C.oy), [0, 0, 1], F_GROUND); continue; }
    for (let Y = r.inY0; Y < r.inY1; Y++) for (let x = u.x0; x < u.x1; x++) px(x, Y, 0, fo ? fo(x, Y, u.food) : sh ? shopFloorPx(sh.R, x + sh.ox, Y + sh.oy) : lob ? lob.floor(x + r.seed, Y) : groundPixel(fk, x + r.seed, Y, 3).c, [0, 0, 1], F_GROUND);
  }
  // the back wall: full height (up to the back rooms' roof, the building's own wall above the shop's), its face toward
  // the camera, its top a cap (over the back rooms: their roof). A room with its doorway on the north (r.north) has its
  // front there instead: that wall is the shop's glass front seen from inside, open at the doorways under a lintel, and
  // the south wall (below) is its back, cut low and shut (the owner's 2026-11-03 report: Yards Urgent Care drawn with its
  // storefront and doorway gap on the south and its back-wall fittings on the north, its real doorway on the north)
  const inDoor = (x) => r.units.some((u) => x >= u.dx && x < u.dx + u.dw), FRAME = [96, 104, 114], DOORH = 52, GTOP = 56;
  const gx0 = r.ew === false ? 0 : 32, gx1 = r.ee === false ? w : w - 32;   // (the front between the building's side walls)
  for (let x = 0; x < w; x++) {
    const lu = r.units.find((u) => (LOBBY[u.kind] || u.food || u.cs || (u.shop && u.shop.R.wall)) && x >= u.x0 && x < u.x1);   // (IN1-B / IN2-B: the lobby's own wall; IN8: a food place's; a shop's)
    const hx = fh ? fh[x] : H;
    const own = (v) => (v >= r.H ? wallAt(x, v) : lu ? (lu.food ? FOOD_WALL[lu.food.L.style](x, v) : lu.cs ? casinoWallPx(lu.cs.R, x + lu.cs.ox, v) : lu.shop ? shopWallPx(lu.shop.R, x + lu.shop.ox, v) : LOBBY[lu.kind].wall(x, v)) : wallAt(x, v));
    if (r.north && x >= gx0 && x < gx1) {
      const door = inDoor(x), jamb = !door && (inDoor(x - 1) || inDoor(x + 1) || inDoor(x - 2) || inDoor(x + 2)), mul = (x - 32) % 40 < 2;
      for (let v = door ? DOORH : 0; v < hx; v++) {
        const c = door ? (v < DOORH + 3 ? FRAME : own(v)) : jamb && v < DOORH + 3 ? FRAME : v >= CUT && v < GTOP ? (mul || v === CUT || v === GTOP - 1 ? FRAME : [138 + ((v - CUT) >> 1), 178 + ((v - CUT) >> 2), 204]) : own(v);
        px(x, BY, v, c, [0, 1, 0]);
      }
    } else for (let v = 0; v < hx; v++) px(x, BY, v, own(v), [0, 1, 0]);
    if (!O) for (let Y = 0; Y < r.inY0; Y++) px(x, Y, H, CAP[Y === 0 ? 4 : 2], [0, 0, 1]);
  }
  // side walls and unit dividers cut low (caps), the front wall cut low with the doorways open (a room with its doorway
  // on the north: its back wall, shut)
  const capRun = (xa, xb, Ya, Yb) => { for (let Y = Ya; Y < Yb; Y++) for (let x = xa; x < xb; x++) px(x, Y, CUT, CAP[x === xa || x === xb - 1 ? 3 : 2], [0, 0, 1]); for (let x = xa; x < xb; x++) for (let v = 0; v < CUT; v++) px(x, Yb, v, wallAt(x + 400, v), [0, 1, 0]); };
  if (r.ew !== false) capRun(0, 32, r.inY0, d);
  if (r.ee !== false) capRun(w - 32, w, r.inY0, d);
  for (let i = 1; i < r.units.length; i++) { const x = r.units[i].x0 - 4; capRun(x, x + 8, r.inY0, r.inY1); }
  for (let x = gx0; x < gx1; x++) {
    if (!r.north && inDoor(x)) continue;
    const glass = !r.north && r.units.some((u) => u.kind === 'hospital' && x >= u.x0 && x < u.x1), mul = (x - 32) % 40 < 2;   // (IN1-B: the hospital's glass front)
    for (let Y = r.inY1; Y < d; Y++) px(x, Y, CUT, glass ? (mul || Y === r.inY1 || Y === d - 1 ? [112, 120, 130] : [150, 186, 204]) : CAP[2], [0, 0, 1]);
    for (let v = 0; v < CUT; v++) px(x, d, v, glass ? (mul || v < 3 || v > CUT - 3 ? [96, 104, 114] : [128 + v * 3, 172 + v * 2, 196]) : wallAt(x + 800, v), [0, 1, 0]);
  }
  for (const [a, e, wa, we] of r.bare || []) {   // (its floor, a low wall to the shop on either side with a doorway near the front, what stands in it)
    const m0 = r.inY1 - 78, m1 = r.inY1 - 34;
    for (let Y = r.inY0; Y < r.inY1; Y++) for (let x = a; x < e; x++) px(x, Y, 0, r.gang ? countingFloorPx(x, Y) : stockFloorPx(x + r.ox, Y + r.oy, r.seed), [0, 0, 1], F_GROUND);
    for (const x of [wa ? a : -1, we ? e : -1]) if (x >= 0) { capRun(x - 4, x + 4, r.inY0, Math.max(r.inY0 + 8, m0)); if (m0 > r.inY0 + 8) capRun(x - 4, x + 4, m1, r.inY1); }
    if (r.gang) drawCounting(px, a + 4, e, r.inY0, r.inY1); else drawStock(px, a + (wa ? 4 : 0), e - (we ? 4 : 0), r.inY0, r.inY1, r.ox, r.oy, r.seed);
  }
  // counters, back shelves with goods, a clerk's till
  for (const u of r.units) {
    if (LOBBY[u.kind]) { lobbyRoom(u, r, px); if (u.cells) cellRoom(u.cells, px); continue; }   // (IN1-B hospital / IN2-B police: their own desk and dressing)
    if (u.bowl) { bowlingRoom(u, r, px); continue; }
    if (u.cine) { cinemaRoom(u, r, px); continue; }   // (IN14: the screens, the seats, the poster wall, the popcorn counter)
    if (u.food) { foodRoom(u, r, px); continue; }
    if (u.cs) { drawCasino(u.cs.R, u, r, px, u.cs.ox, u.cs.oy); continue; }
    if (u.shop) { drawShop(u.shop.R, u, r, px, u.shop.ox, u.shop.oy); if (u.kind === 'roadhouse') roadhouseRoom(u, r, px); continue; }   // (shared/shoprooms.js, client/art2/shopart.js)
    const CT = u.kind === 'coffee' || u.kind === 'club' || u.kind === 'fence' || u.kind === 'roadhouse' ? ramp('#6a4a30', 6, 3) : ramp('#d8d4cc', 6, 3), TOPC = u.kind === 'club' ? ramp('#2a2a34', 5, 2) : u.kind === 'roadhouse' ? ramp('#4a3020', 5, 2) : ramp('#a8aab0', 5, 2);
    const ca = u.x0 > u.fx0 ? u.x0 : u.x0 + 6, cb = u.x1 < u.fx1 ? u.x1 : u.x1 - (u.fx1 - u.fx0 > 128 ? 34 : 6);   // (the counter runs on across a section's open side)
    for (let Y = u.cy + 6; Y < u.cy + 26; Y++) for (let x = ca; x < cb; x++) px(x, Y, 22, TOPC[Y === u.cy + 6 ? 4 : 2], [0, 0, 1]);
    for (let x = ca; x < cb; x++) for (let v = 0; v < 22; v++) px(x, u.cy + 26, v, CT[v > 18 ? 4 : 2 + ((x >> 3) & 1)], [0, 1, 0]);
    if (u.cells) { cellRoom(u.cells, px); continue; }   // (the cells along the back: no shelves)
    if (u.trade && TRADE_ROOM[u.trade] && !r.north) { TRADE_ROOM[u.trade](u, r, px); continue; }   // (fitted out from a back wall on the north)
    const goods = [[204, 72, 64], [236, 200, 80], [76, 146, 204], [116, 180, 100], [226, 224, 214], [170, 100, 200]];
    if (r.north) {
      // the back wall is the south one, nearest the camera: the shelves along it low, so the clerk behind the counter
      // stays in view - none where the counter stands a step from that wall
      const Yf = r.inY1 - 2;
      if (Yf - 10 < u.cy + 2 * TILE) continue;
      for (let x = u.x0 + 4; x < u.x1 - 4; x++) for (let v = 0; v < 28; v++) { const sh = v % 13; px(x, Yf, v, sh < 2 ? MAT.metalDark[2] : goods[Math.floor(hash(x >> 1, v / 13 | 0, r.seed + u.x0) * goods.length)], [0, 1, 0]); }
      for (let Y = Yf - 10; Y < Yf; Y++) for (let x = u.x0 + 4; x < u.x1 - 4; x++) px(x, Y, 28, MAT.metalDark[3], [0, 0, 1]);
      if (u.kind === 'roadhouse') roadhouseRoom(u, r, px);
      continue;
    }
    for (let x = u.x0 + 4; x < u.x1 - 4; x++) for (let v = 0; v < 52; v++) { const sh = v % 13; px(x, r.inY0 + 10, v, sh < 2 ? MAT.metalDark[2] : goods[Math.floor(hash(x >> 1, v / 13 | 0, r.seed + u.x0) * goods.length)], [0, 1, 0]); }
    for (let Y = r.inY0; Y < r.inY0 + 10; Y++) for (let x = u.x0 + 4; x < u.x1 - 4; x++) px(x, Y, 52, MAT.metalDark[3], [0, 0, 1]);
    if (u.kind === 'roadhouse') roadhouseRoom(u, r, px);
  }
  return G;
}
// ---- the hand plans' walk-in shops by trade (World v3's Midtown: the laundromat, the bookshop, the record shop, the
// boutiques, the florist, the salons): the back wall's fittings behind the counter, and what stands out front along the
// side walls, low, so the way from the door to the counter stays open
const TRADE_ROOM = {};
{
  const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const slabOf = (px) => (x0, x1, Y0, Y1, z, top, side) => {
    x0 = Math.round(x0); x1 = Math.round(x1); Y0 = Math.round(Y0); Y1 = Math.round(Y1);
    for (let Y = Y0; Y < Y1; Y++) for (let x = x0; x < x1; x++) px(x, Y, z, top(x, Y), [0, 0, 1]);
    for (let x = x0; x < x1; x++) for (let v = 0; v < z; v++) px(x, Y1, v, side(x, v), [0, 1, 0]);
  };
  const flat = (c) => () => c, back = (u, r, px, f, h = 56) => { for (let x = u.x0 + 4; x < u.x1 - 4; x++) for (let v = 0; v < h; v++) px(x, r.inY0 + 10, v, f(x - u.x0, v), [0, 1, 0]); for (let Y = r.inY0; Y < r.inY0 + 10; Y++) for (let x = u.x0 + 4; x < u.x1 - 4; x++) px(x, Y, h, MAT.metalDark[3], [0, 0, 1]); };
  const sides = (u, r, n, f) => { const Ya = u.cy + 44, Yb = r.inY1 - 30; for (let k = 0; k < n; k++) { const Y = Ya + k * ((Yb - Ya) / Math.max(1, n)); if (Y + 28 > Yb) break; f(u.x0 + 8, Y, -1); f(u.x1 - 8, Y, 1); } };
  const SPINE = ['#8a2a2a', '#2a5a8a', '#c8a050', '#3a6a3a', '#6a3a7a', '#d0d0c0', '#a85a2a', '#2a2a30'].map(rgb), SLEEVE = ['#c83a2a', '#e8c040', '#2a2a30', '#5aa0d0', '#e8e4dc', '#3a8a5a', '#d86aa0'].map(rgb);
  const WOOD = rgb('#6a4a2c'), WOODL = rgb('#8a6440'), WHITE = rgb('#e8eae8'), STEEL = rgb('#9aa0a8'), DARK = rgb('#2a2a30'), GLASS = rgb('#5a7a8a');
  TRADE_ROOM.laundry = (u, r, px) => {
    back(u, r, px, (x, v) => { const lx = x % 26, ly = v % 26; return lx < 2 || ly < 2 ? STEEL : Math.hypot(lx - 13, ly - 13) < 8 ? (Math.hypot(lx - 13, ly - 13) < 6 ? GLASS : STEEL) : WHITE; }, 52);
    const slab = slabOf(px);
    sides(u, r, 4, (x, Y, s) => { const x0 = s < 0 ? x : x - 26; slab(x0, x0 + 26, Y, Y + 24, 26, (xx, YY) => (Math.hypot(xx - x0 - 13, YY - Y - 12) < 8 ? GLASS : WHITE), flat(WHITE)); });
    const mx = (u.x0 + u.x1) / 2, my = (u.cy + r.inY1) / 2 + 10;
    if (u.x1 - u.x0 > 140) slab(mx - 30, mx + 30, my - 10, my + 10, 22, flat(WOODL), flat(WOOD));
  };
  TRADE_ROOM.books = (u, r, px) => {
    back(u, r, px, (x, v) => (v % 13 < 2 ? WOOD : SPINE[Math.floor(hash(x >> 1, v / 13 | 0, 7) * SPINE.length)]), 60);
    const slab = slabOf(px);
    sides(u, r, 3, (x, Y, s) => { const x0 = s < 0 ? x : x - 18; slab(x0, x0 + 18, Y, Y + 40, 30, (xx, YY) => (YY % 4 < 1 ? WOOD : SPINE[Math.floor(hash(xx, YY >> 2, 9) * SPINE.length)]), flat(WOOD)); });
    const mx = (u.x0 + u.x1) / 2, my = (u.cy + r.inY1) / 2 + 12;
    if (u.x1 - u.x0 > 140) slab(mx - 26, mx + 26, my - 12, my + 12, 20, (xx, YY) => ((xx >> 3) + (YY >> 3)) & 1 ? SPINE[(xx >> 3) % SPINE.length] : WOODL, flat(WOOD));
  };
  TRADE_ROOM.records = (u, r, px) => {
    back(u, r, px, (x, v) => (v > 34 ? (x % 24 < 20 ? SLEEVE[Math.floor(x / 24) % SLEEVE.length] : DARK) : v % 9 < 1 ? WOOD : SLEEVE[Math.floor(hash(x >> 1, v / 9 | 0, 3) * SLEEVE.length)]), 58);
    const slab = slabOf(px);
    sides(u, r, 3, (x, Y, s) => { const x0 = s < 0 ? x : x - 30; slab(x0, x0 + 30, Y, Y + 26, 20, (xx, YY) => ((YY - Y) % 3 === 0 ? DARK : SLEEVE[Math.floor(hash(xx >> 2, YY, 5) * SLEEVE.length)]), flat(WOOD)); });
  };
  TRADE_ROOM.clothes = (u, r, px) => {   // a rail of clothes along the back wall; racks down the sides
    back(u, r, px, (x, v) => (v === 46 ? STEEL : v > 12 && v < 46 ? SLEEVE[Math.floor(hash(x >> 2, 1, 11) * SLEEVE.length)] : rgb('#e4dccc')), 50);
    const slab = slabOf(px);
    sides(u, r, 3, (x, Y, s) => { const x0 = s < 0 ? x : x - 12; slab(x0, x0 + 12, Y, Y + 40, 34, (xx, YY) => SLEEVE[Math.floor(hash(xx, YY >> 2, 13) * SLEEVE.length)], (xx, v) => (v < 6 ? STEEL : SLEEVE[Math.floor(hash(xx >> 2, 2, 13) * SLEEVE.length)])); });
  };
  TRADE_ROOM.florist = (u, r, px) => {
    back(u, r, px, (x, v) => (x % 40 < 2 || v < 2 ? STEEL : v > 10 && hash(x >> 1, v >> 1, 15) > 0.5 ? SLEEVE[Math.floor(hash(x >> 2, v >> 2, 16) * 5)] : rgb('#5a8a5a')), 54);
    const slab = slabOf(px);
    sides(u, r, 4, (x, Y, s) => { const x0 = s < 0 ? x : x - 22; slab(x0, x0 + 22, Y, Y + 22, 16, (xx, YY) => (hash(xx >> 1, YY >> 1, 17) > 0.4 ? SLEEVE[Math.floor(hash(xx >> 2, YY >> 2, 18) * 5)] : rgb('#3a7a3a')), flat(rgb('#5a5a62'))); });
  };
  TRADE_ROOM.salon = (u, r, px) => {   // mirrors and shelves of bottles along the back; the chairs down one side
    back(u, r, px, (x, v) => { const lx = x % 40; return lx > 6 && lx < 34 && v > 14 && v < 50 ? rgb('#a8c0cc') : v === 10 ? WOOD : v < 10 && (x % 4) < 2 ? SLEEVE[(x >> 2) % SLEEVE.length] : rgb('#e8e2dc'); }, 56);
    const slab = slabOf(px);
    sides(u, r, 3, (x, Y, s) => { if (s > 0) return; slab(x, x + 20, Y, Y + 20, 16, flat(DARK), flat(DARK)); slab(x + 2, x + 18, Y - 6, Y, 30, flat(DARK), flat(DARK)); });
  };
}
// ---- Pinwheel Lanes (IN14; shared/bowling.js): eight maple lanes with their gutters and capping, the pin decks and the
// dark pits along the back wall, the arrows and dots, the foul line and the approach; the rest a navy carpet with
// coloured flecks. Pins and balls move: client/bowling.js draws them.
const bowlRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function bowlingFloor(u, r, px) {
  const hexRGB = bowlRGB, B = u.bowl, maple = ['#e4ba7c', '#dcb070', '#e8c288', '#d4a666'].map(hexRGB), deck = ['#f0d09a', '#ecc890'].map(hexRGB), app = ['#ead0a0', '#e2c490'].map(hexRGB);
  const gut = hexRGB('#34363e'), gutLip = hexRGB('#5a5c66'), cap = hexRGB('#cfd0d6'), pit = hexRGB('#0c0c10'), foul = hexRGB('#8a1c1c'), arrow = hexRGB('#5a3418');
  const C0 = hexRGB('#1e2a52'), C1 = hexRGB('#25335f'), FL = [[230, 80, 120], [80, 200, 230], [240, 200, 80]].map((c) => c);
  for (let Y = r.inY0; Y < r.inY1; Y++) for (let x = u.x0; x < u.x1; x++) {
    let c = null;
    for (const L of B.lanes) {   // (11-07: a big alley's lanes drawn k times the size - measured here in lane units)
      if (x < L.ax || x >= L.ax + L.w) continue;
      const k = L.k, lx = Math.floor((x - L.ax) / k), v = Math.floor((L.foul - Y) * L.dir / k);   // (down the lane from the foul line)
      const end = (L.foul - L.back) * L.dir / k;
      if (v >= 0 && v < end) {
        if (lx < 2 || lx >= 42) c = cap;
        else if (lx < 7 || lx >= 37) c = lx === 2 || lx === 41 ? gutLip : gut;
        else if (v > end - 10) c = pit;
        else if (v > L.len - 8) c = deck[lx & 1];
        else c = maple[(lx + ((v >> 5) & 1) + (k > 1 && (x - L.ax) % k === 0 ? 1 : 0)) & 3];
        if (c !== cap && c !== gut && c !== gutLip && c !== pit) {
          const b = lx - 7;
          if (b % 5 === 2 && b > 1 && b < 29 && Math.abs(v - (L.len * 0.3 + 10 - Math.abs(b - 15) * 0.7)) < 2) c = arrow;   // (the arrows, a chevron)
          if (Math.abs(v - 14) < 1 && b % 5 === 2 && b > 1 && b < 29) c = arrow;   // (the dots)
        }
        if (v < 1.5 && lx >= 7 && lx < 37) c = foul;
      } else if (v < 0 && (L.foul - Y) * L.dir >= -L.ap) {
        c = lx < 2 || lx >= 42 ? cap : app[(lx >> 1) & 1];
        if (v > -1.5) c = foul;
        if ((v === -20 || v === -36) && lx % 5 === 2 && lx > 6 && lx < 38) c = arrow;   // (the approach dots)
      }
    }
    if (!c) { const h = hash(x >> 1, Y >> 1, 1410); c = h > 0.985 ? FL[(h * 1000 | 0) % 3] : ((x >> 3) + (Y >> 3)) & 1 ? C0 : C1; }
    px(x, Y, 0, c, [0, 0, 1], F_GROUND);
  }
}
function bowlingRoom(u, r, px0_) {
  const px = (x, Y, z, c, n) => px0_(Math.round(x), Math.round(Y), z, c, n);
  const B = u.bowl, slab = (x0, x1, Y0, Y1, z, top, side) => {
    x0 = Math.round(x0); x1 = Math.round(x1); Y0 = Math.round(Y0); Y1 = Math.round(Y1);
    for (let Y = Y0; Y < Y1; Y++) for (let x = x0; x < x1; x++) px(x, Y, z, top[Y === Y0 || x === x0 || x === x1 - 1 ? 4 : 2], [0, 0, 1]);
    for (let x = x0; x < x1; x++) for (let v = 0; v < z; v++) px(x, Y1, v, side[v > z - 3 ? 3 : 1], [0, 1, 0]);
  };
  const metal = ramp('#4a4c56', 5, 2), wood = ramp('#6a4630', 6, 3), red = ramp('#b02a2a', 5, 2), counterTop = ramp('#2a2c38', 5, 2), screen = ramp('#1a2448', 5, 2);
  const BALLC = [[200, 40, 40], [40, 150, 70], [40, 80, 200], [130, 60, 190], [230, 160, 40]];
  B.lanes.forEach((L, i) => {
    // the masking unit and the scoreboard over each lane, on the back wall: a dark panel, the screen lit with the frames
    const Yw = Math.min(L.back, L.back + L.dir) + 1, K = L.k, v0 = K > 1 ? 22 : 26, v1 = K > 1 ? 90 : 52, sw = L.w - 6 * K, sh = v1 - v0;
    for (let x = L.ax + 3 * K; x < L.ax + L.w - 3 * K; x++) for (let v = v0; v < v1; v++) {
      const sx = x - L.ax - 3 * K, sv = v - v0, edge = sx === 0 || sx === sw - 1 || sv === 0 || sv === sh - 1;
      const lit = !edge && sv > 3 && sv < sh - 4 && sx > 2 && sx < sw - 3;
      const bar = lit && (sv % 6 < 3) && ((sx + i * 3) % 11 < 7);
      px(x, Yw, v, edge ? [20, 20, 26] : bar ? [[90, 200, 255], [255, 120, 80], [120, 255, 140], [255, 220, 90]][(i + (sv / 6 | 0)) & 3] : lit ? screen[1] : [34, 36, 44], [0, 1, 0]);
    }
    for (let x = L.ax + 7 * K; x < L.ax + L.w - 7 * K; x++) for (let v = 0; v < 12 * K; v++) px(x, Yw, v, [16, 16, 20], [0, 1, 0]);   // (the dark pit's mouth)
    // a ball return between each pair of lanes, at the back of the approach, a few balls on it
    if (i % 2 === 1 && !B.kit) {
      const xm = (L.dir > 0 ? L.ax : L.ax + 44) - 4, Ya = L.foul + L.dir * 34, Yb = L.foul + L.dir * 58;
      slab(xm, xm + 8, Math.min(Ya, Yb), Math.max(Ya, Yb), 9, metal, metal);
      for (let k = 0; k < 3; k++) { const c = BALLC[(i + k) % BALLC.length], by = Math.min(Ya, Yb) + 4 + k * 6; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) px(xm + 4 + dx, by + dy, 11 + (dx * dx + dy * dy < 2 ? 1 : 0), dx < 0 && dy < 0 ? c.map((q) => Math.min(255, q + 60)) : c, [0, 0, 1]); }
    }
  });
  // (11-07, IN14) a big alley's room filled out: its kit (shared/bowling.js alleyKit) - the returns with their balls, the
  // scoring consoles lit, the curved settees round their tables, the snack bar's counter, menu and stools, the tables and
  // chairs, the arcade cabinets, the plants
  if (B.kit) for (const q of B.kit) {
    const [x0, y0, x1, y1] = q.b, w = x1 - x0, mx = (x0 + x1) / 2;
    if (q.t === 'return') { slab(x0, x1, y0, y1, 12, metal, metal); slab(x0 + 3, x1 - 3, y0, y0 + 10, 22, metal, metal); for (let k = 0; k < 4; k++) { const c = BALLC[k % BALLC.length], by = y0 + 14 + k * 8; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dy * dy <= 10) px(mx + dx, by + dy, 13 + (dx * dx + dy * dy < 3 ? 1 : 0), dx < 0 && dy < 0 ? c.map((v) => Math.min(255, v + 70)) : c, [0, 0, 1]); } }
    else if (q.t === 'console') { slab(x0, x1, y0, y1, 16, counterTop, metal); for (let xx = x0 + 2; xx < x1 - 2; xx++) for (let yy = y0 + 2; yy < y1 - 6; yy++) px(xx, yy, 17, [[90, 200, 255], [120, 255, 140]][(xx + yy) % 5 ? 0 : 1], [0, 0, 1]); }
    else if (q.t === 'settee') { slab(x0, x1, y0, y1, 10, red, red); if (w > 40) slab(x0, x1, y1 - 6, y1, 20, red, red); }
    else if (q.t === 'table') { slab(x0, x1, y0, y1, 16, wood, wood); px(mx, (y0 + y1) / 2, 17, [240, 220, 160], [0, 0, 1]); }
    else if (q.t === 'chair' || q.t === 'stool') slab(x0, x1, y0, y1, q.t === 'stool' ? 12 : 10, q.t === 'stool' ? red : wood, metal);
    else if (q.t === 'snack') {
      slab(x0, x1, y0, y1, 22, counterTop, wood);
      for (let xx = x0 + 6; xx < x1 - 6; xx += 22) { slab(xx, xx + 10, y0 + 4, y0 + 12, 30, metal, metal); for (let v = 30; v < 34; v++) px(xx + 5, y0 + 8, v, [240, 200, 80], [0, 0, 1]); }   // (the popcorn, the drinks' taps)
      for (let xx = x0 + 4; xx < x1 - 4; xx++) for (let v = 40; v < 58; v++) px(xx, Math.min(y0, y1) - 2, v, v > 54 || v < 42 ? [30, 22, 18] : [[255, 214, 90], [255, 120, 80], [120, 220, 255]][((xx - x0) / 40 | 0) % 3], [0, 1, 0]);   // (the menu boards lit over it)
    } else if (q.t === 'cabinet') { slab(x0, x1, y0, y1, 34, metal, [[30, 20, 60], [40, 26, 80], [50, 34, 96], [60, 40, 110], [70, 46, 130]]); for (let yy = y0 + 4; yy < y1 - 4; yy++) for (let zz = 26; zz < 33; zz++) px(x0 + 1, yy, zz, [[60, 220, 255], [120, 255, 140], [255, 220, 90]][((yy >> 2) + zz) % 3], [-1, 0, 0]); }
    else if (q.t === 'plant') { slab(x0 + 5, x1 - 5, y0 + 6, y1 - 2, 10, wood, wood); slab(x0, x1, y0, y1 - 6, 26, ramp('#3e7a3a', 5, 2), ramp('#2e5a2a', 5, 2)); }
  }
  // the settees behind the approach (the west half, clear of the door), little tables between
  const L0 = B.lanes[0], dir = L0.dir, Ys = L0.foul + dir * (2 * TILE + 6);
  const xs0 = u.x0 + 8, xs1 = B.kit ? xs0 : Math.min(u.dx - 12, u.x1 - 8);
  for (let x = xs0; x + 34 <= xs1; x += 46) {
    slab(x, x + 34, Math.min(Ys, Ys + dir * 10), Math.max(Ys, Ys + dir * 10), 10, red, red);
    slab(x, x + 34, Math.min(Ys + dir * 10, Ys + dir * 14), Math.max(Ys + dir * 10, Ys + dir * 14), 18, red, red);
    if (x + 44 <= xs1) slab(x + 36, x + 44, Math.min(Ys, Ys + dir * 8), Math.max(Ys, Ys + dir * 8), 14, wood, wood);
  }
  // the shoe counter by the door: a dark top, a wood front, shoes in pairs on it; the cubbies behind on the side wall
  const cy = u.cy;
  slab(B.ca + 2, B.cb - 2, cy + 6, cy + 26, 22, counterTop, wood);
  for (let k = 0; k < 4; k++) { const c = [[200, 40, 40], [40, 80, 200], [230, 230, 230], [40, 150, 70]][k], x = B.ca + 10 + k * 18; for (const o of [0, 4]) for (let dy = 0; dy < 6; dy++) for (let dx = 0; dx < 3; dx++) px(x + o + dx, cy + 12 + dy, 23, dy === 0 ? [240, 240, 240] : c, [0, 0, 1]); }
  // the arcade machines along the front, west of the door: tall cabinets, their screens and marquees lit
  const Ya = r.inY1 - 14;
  for (let k = 0; k < (B.kit ? 0 : 2); k++) {
    const x = u.x0 + 10 + k * 22;
    if (x + 16 > u.dx - 8) break;
    slab(x, x + 16, Ya - 8, Ya, 34, metal, [[30, 20, 60], [40, 26, 80], [50, 34, 96], [60, 40, 110], [70, 46, 130]]);
    for (let xx = x + 2; xx < x + 14; xx++) for (let v = 18; v < 30; v++) px(xx, Ya, v, v > 26 ? [255, 90, 200] : [[60, 220, 255], [120, 255, 140], [255, 220, 90]][((xx >> 2) + (v >> 2) + k) % 3], [0, 1, 0]);
  }
}

// ---- The Grand Theatre (IN14; shared/cinema.js): the screen rooms' dark carpet, the lobby and the corridor's red one with
// gold flecks; the screens on the back wall between curtains, the stepped rows of red seats, the walls between with the
// poster wall on the lobby side, the popcorn and ticket counter. The film and the dark: client/cinema.js.
function cinemaFloor(u, r, px) {
  const K = u.cine, RED = [[120, 22, 34], [104, 18, 30]], GOLD = [214, 168, 72], DK = [[34, 30, 40], [40, 34, 46]];
  // (11-25: the cinema's inside is a box at the door of a bigger building. What is cut open beside it is not floor: the
  // dark of shut back rooms - it showed as a grey tiled floor you could not walk on)
  for (let Y = r.inY0; Y < r.inY1; Y++) for (let x = 0; x < r.w; x++) if (x < u.x0 || x >= u.x1) px(x, Y, 0, BACKROOM[hash(x >> 3, Y >> 3, 1419) > 0.5 ? 1 : 0], [0, 0, 1], F_GROUND);
  for (let Y = r.inY0; Y < r.inY1; Y++) for (let x = u.x0; x < u.x1; x++) {
    const R = K.rooms.find((q) => x >= q.x0 && x < q.x1 && Y >= q.y0 && Y < q.y1);
    let c;
    if (R) { const step = Math.floor(((Y - R.back) * R.dir) / TILE); c = DK[(step + ((x >> 2) & 1)) & 1]; }
    else { const h = hash(x >> 2, Y >> 2, 1414); c = h > 0.97 || ((x + Y) % 24 === 0 && (x - Y) % 24 === 0) ? GOLD : RED[((x >> 3) + (Y >> 3)) & 1]; }
    px(x, Y, 0, c, [0, 0, 1], F_GROUND);
  }
}
function cinemaRoom(u, r, px0_) {
  const px = (x, Y, z, c, n) => px0_(Math.round(x), Math.round(Y), z, c, n);
  const K = u.cine, slab = (x0, x1, Ya, Yb, z, top, side) => {
    const Y0 = Math.round(Math.min(Ya, Yb)), Y1 = Math.round(Math.max(Ya, Yb));
    for (let Y = Y0; Y < Y1; Y++) for (let x = Math.round(x0); x < Math.round(x1); x++) px(x, Y, z, top[Y === Y0 || x === Math.round(x0) || x === Math.round(x1) - 1 ? 4 : 2], [0, 0, 1]);
    for (let x = Math.round(x0); x < Math.round(x1); x++) for (let v = 0; v < z; v++) px(x, Y1, v, side[v > z - 3 ? 3 : 1], [0, 1, 0]);
  };
  const seat = ramp('#b8222e', 5, 2), wallC = ramp('#5a2a30', 5, 2), riser = ramp('#2a2430', 5, 2), wood = ramp('#5a3624', 6, 3), top = ramp('#2a2228', 5, 2), curtain = ramp('#7a1420', 5, 2);
  const d = K.dir;
  for (const R of K.rooms) {
    // the screen on the back wall, curtains either side
    const Yw = Math.min(R.back, R.back + d) + 1;
    for (let x = R.sx0 - 6; x < R.sx1 + 6; x++) for (let v = R.lift - 3; v < R.lift + R.sh + 3; v++) {
      const inS = x >= R.sx0 && x < R.sx1 && v >= R.lift && v < R.lift + R.sh;
      px(x, Yw, v, inS ? [176 + ((v >> 3) & 1) * 6, 184, 196] : x < R.sx0 || x >= R.sx1 ? curtain[1 + ((x >> 1) & 1)] : [18, 16, 22], [0, 1, 0]);
    }
    // the stepped rows: a riser under each, a red seat with its back to the room's door
    for (const [sx, sy, row] of R.seats) {
      const z = 3 + row * 3;
      slab(sx - 7, sx + 7, sy - d * 4, sy + d * 2, z, riser, riser);
      slab(sx - 6, sx + 6, sy - d * 3, sy + d * 2, z + 5, seat, seat);
      slab(sx - 6, sx + 6, sy + d * 2, sy + d * 5, z + 12, seat, seat);
    }
  }
  // the corridor's walls and the wall across the rooms' fronts (the corridor's mouth open)
  // (each room's own wall on the hall's side, its door in its walkway row; with four screens the wall between the two
  // pairs, the hall through it - the near pair's screens hang on its other face)
  for (const R of K.rooms) { if (R.x0 < K.cc && R.x1 > K.cc + TILE) continue; const x = R.x0 < K.cc ? K.cc - TILE : K.cc + TILE; slab(x + 4, x + TILE - 4, d > 0 ? R.y0 : R.y0 + TILE, d > 0 ? R.y1 - TILE : R.y1, 22, wallC, wallC); }   // (one auditorium across the width since 12-02: no hall walls)
  for (const wy of K.tw || []) { slab(u.x0, K.cc, wy + 6, wy + TILE - 2, 30, wallC, wallC); slab(K.cc + TILE, u.x1, wy + 6, wy + TILE - 2, 30, wallC, wallC); }
  slab(u.x0, K.cc, K.wall + 6, K.wall + TILE - 2, 30, wallC, wallC);
  slab(K.cc + TILE, u.x1, K.wall + 6, K.wall + TILE - 2, 30, wallC, wallC);
  // the poster wall on its lobby side: invented films as plain shapes in lit frames
  const PO = [['#1a1440', '#ff4ab0', '#5ad8ff'], ['#14243a', '#ffd27a', '#e8f0ff'], ['#120a20', '#ff8a3a', '#a0ffd0'], ['#3a1428', '#ff7a8a', '#ffe4c0'], ['#202428', '#e8e2d0', '#c03030']].map((q) => q.map(bowlRGB));
  const Yf = K.wall + TILE - 2;
  for (let k = 0, x = u.x0 + 8; x + 18 <= K.cc - 4; k++, x += 28) {
    const [bg, a, b] = PO[k % PO.length];
    for (let xx = 0; xx < 18; xx++) for (let v = 4; v < 28; v++) {
      const fx = xx - 9, fv = v - 15, frame = xx < 1 || xx > 16 || v < 5 || v > 26;
      px(x + xx, Yf + 1, v, frame ? [214, 178, 90] : (k % 2 ? fx * fx + (fv - 2) * (fv - 2) < 22 : Math.abs(fx) < 5 - Math.abs(fv - 3) / 2) ? a : v > 22 && xx > 3 && xx < 14 ? b : bg, [0, 1, 0]);
    }
  }
  // (...and on the counter's side of the hall's mouth, above the clerk)
  for (let k = 0, x = K.cc + TILE + 10; x + 18 <= u.x1 - 6; k++, x += 28) {
    const [bg, a, b] = PO[(k + 2) % PO.length];
    for (let xx = 0; xx < 18; xx++) for (let v = 4; v < 28; v++) {
      const fx = xx - 9, fv = v - 15, frame = xx < 1 || xx > 16 || v < 5 || v > 26;
      px(x + xx, Yf + 1, v, frame ? [214, 178, 90] : (k % 2 ? Math.abs(fx) < 5 - Math.abs(fv - 3) / 2 : fx * fx + (fv - 2) * (fv - 2) < 22) ? a : v > 22 && xx > 3 && xx < 14 ? b : bg, [0, 1, 0]);
    }
  }
  // the counter: a dark top, a wood front; the popcorn machine glowing gold on it, the till
  const cy = u.cy;
  slab(K.ca + 2, K.cb - 2, cy + 6, cy + 26, 22, top, wood);
  slab(K.ca + 8, K.ca + 26, cy + 8, cy + 18, 40, ramp('#c8b060', 5, 2), [[150, 120, 40], [255, 226, 120], [250, 216, 100], [240, 200, 80], [255, 240, 170]]);
  slab(K.cb - 24, K.cb - 12, cy + 10, cy + 18, 28, ramp('#3a3c44', 5, 2), ramp('#3a3c44', 5, 2));
  // the lobby's own things (IN14; 11-25), where it has the room - LOBBY_FIT rows past the counter: the queue's posts and
  // red ropes in front of the counter, two benches along the wall across from it, a plant either side of the hall's
  // mouth. Drawn only: low things you walk round by eye.
  const rows = Math.abs((d > 0 ? r.inY1 : r.inY0) - (cy + (d > 0 ? TILE : 0))) / TILE;
  if (rows >= CINE_LOBBY.fit) {
    const brass = ramp('#c8a040', 5, 2), rope = [[150, 20, 34], [176, 28, 44]], bench = ramp('#6a2a30', 5, 2), pot = ramp('#8a5a3a', 5, 2), leaf = ramp('#3a7a3a', 5, 2);
    const qy = cy + d * (TILE + 14) + (d > 0 ? 0 : TILE);   // (a row and a half out from the counter)
    for (const [xa, xb] of [[K.ca + 6, K.ca + 6 + CINE_LOBBY.run], [K.cb - 6 - CINE_LOBBY.run, K.cb - 6]]) {
      for (const x of [xa, xb]) { slab(x - 2, x + 2, qy - 2, qy + 2, 2, brass, brass); for (let v = 2; v < 15; v++) px(x, qy + 2, v, brass[v > 12 ? 4 : 2], [0, 1, 0]); slab(x - 1, x + 2, qy - 1, qy + 2, 16, brass, brass); }
      for (let x = xa + 2; x < xb - 1; x++) { const t = (x - xa) / (xb - xa), sag = Math.round(4 * 4 * t * (1 - t)); px(x, qy + 1, 14 - sag, [232, 84, 104], [0, 1, 0]); px(x, qy + 1, 13 - sag, rope[x & 1], [0, 1, 0]); px(x, qy + 1, 12 - sag, [52, 8, 16], [0, 1, 0]); }   // (velvet: a lit top, a dark underside - red on the red carpet did not show)
    }
    const bx0 = u.x0 + 10, by = cy + d * 6 + (d > 0 ? 0 : TILE - 12);
    for (let k = 0; k < 2 && bx0 + k * 60 + 44 < K.cc - TILE - 8; k++) { const x = bx0 + k * 60; slab(x, x + 44, by, by + 12, 9, bench, bench); slab(x, x + 44, d > 0 ? by : by + 9, d > 0 ? by + 3 : by + 12, 17, bench, bench); }
    const py = K.wall + (d > 0 ? TILE + 6 : -12);
    for (const x of [K.cc - TILE - 14, K.cc + 2 * TILE + 4]) { if (x < u.x0 + 4 || x + 10 > u.x1 - 4) continue; slab(x, x + 10, py, py + 8, 8, pot, pot); for (let v = 8; v < 24; v++) for (let xx = -3 - (v < 18 ? 2 : 0); xx < 13 + (v < 18 ? 2 : 0); xx++) if (hash(x + xx, v, 1417) > 0.35) px(x + xx, py + 8, v, leaf[1 + ((xx + v) & 3) % 4], [0, 1, 0]); }
  }
}
const BACKROOM = [[26, 23, 28], [30, 26, 32]];
// (the lobby's dressing: rows of lobby past the counter it needs, a rope's run in px - test/cinema.test.js)
export const CINE_LOBBY = { fit: 3, run: 44 };
// ---- a police station's cells (task #362; shared/cells.js lays them out): bare concrete floors, steel bars along the front
// and between the cells (rails top and middle), a door frame with its lock box in each front, a steel bench along the back
// wall and a steel toilet in the corner
function cellRoom(k, px0_) {
  const px = (x, Y, z, c, n) => px0_(Math.round(x), Math.round(Y), z, c, n);
  const BAR = ramp('#3a3c44', 5, 2), STEEL = ramp('#8a8e96', 5, 2), BOWL = ramp('#c8ccd2', 5, 3), CON = ramp('#86827c', 5, 2), H = 36;
  const slab = (x0, x1, Ya, Yb, z, top, side) => {
    const Y0 = Math.min(Ya, Yb), Y1 = Math.max(Ya, Yb);
    for (let Y = Y0; Y < Y1; Y++) for (let x = x0; x < x1; x++) px(x, Y, z, top[Y === Y0 || x === x0 || x === x1 - 1 ? 4 : 2], [0, 0, 1]);
    for (let x = x0; x < x1; x++) for (let v = 0; v < z; v++) px(x, Y1, v, side[v > z - 3 ? 3 : 1], [0, 1, 0]);
  };
  // the floors: concrete, a drain in the middle
  for (const q of k.bars) if (q[1] === q[3]) {
    const Y0 = Math.min(k.back, q[1]), Y1 = Math.max(k.back, q[1]);
    for (let Y = Y0; Y < Y1; Y++) for (let x = q[0]; x < q[2]; x++) { const h = hash(x >> 3, Y >> 3, 911); px(x, Y, 0, CON[(x - q[0]) % 32 === 0 || (Y - Y0) % 32 === 0 ? 1 : h < 0.12 ? 1 : h > 0.9 ? 3 : 2], [0, 0, 1]); }
  }
  for (const c of k.cells) {
    const [bx, by] = c.bench, [tx, ty] = c.toilet, d = k.dir;
    slab(bx - 30, bx + 30, k.back + d * 3, k.back + d * 15, 9, STEEL, STEEL);              // the bench
    slab(tx - 7, tx + 7, k.back + d * 1, k.back + d * 5, 17, BOWL, BOWL);                  // the toilet's tank
    slab(tx - 6, tx + 6, k.back + d * 5, k.back + d * 17, 9, BOWL, BOWL);                  // its bowl
    for (let Y = Math.min(ty - 2, ty + 4); Y < Math.max(ty - 2, ty + 4); Y++) for (let x = tx - 3; x < tx + 3; x++) px(x, Y, 10, [70, 90, 104], [0, 0, 1]);
    for (let x = c.door[0] - 2; x < c.door[0] + 2; x++) for (let Y = by + d * 26; Y !== by + d * 30; Y += d) px(x, Y, 0, CON[0], [0, 0, 1]);   // (the drain)
  }
  // the bars: a post every 5 px, rails at the top and the middle
  for (const q of k.bars) {
    const horiz = q[1] === q[3], n = horiz ? q[2] - q[0] : q[3] - q[1];
    for (let i = 0; i <= n; i++) {
      const x = horiz ? q[0] + i : q[0], Y = horiz ? q[1] : q[1] + i;
      if (i % 5 === 0) for (let v = 0; v < H; v++) px(x, Y, v, BAR[v > H - 4 ? 4 : (i / 5) & 1 ? 2 : 3], horiz ? [0, 1, 0] : [1, 0, 0]);
      for (const v of [H - 2, H - 1, 18]) px(x, Y, v, BAR[v === 18 ? 2 : 3], [0, 0, 1]);
    }
  }
  // the doors: a heavier frame either side, the lock box
  for (const c of k.cells) {
    const [dx, dy] = c.door;
    for (const s of [-17, -16, 16, 17]) for (let v = 0; v < H + 2; v++) px(dx + s, dy, v, BAR[s < 0 ? 1 : 3], [0, 1, 0]);
    for (let x = dx + 10; x < dx + 15; x++) for (let v = 14; v < 22; v++) px(x, dy, v, v === 14 || v === 21 ? [60, 58, 50] : [150, 140, 96], [0, 1, 0]);
  }
}
// ---- the hospital's and the police station's lobbies, built to IN1-B and IN2-B (the owner's picks, 2026-10-10): the
// floor and the back wall in their own materials, the desk, and the fittings - all art over the server's layout (the
// counter row, the doorway, the cells stay where shared/map.js and shared/cells.js put them)
const LOBBY = {
  hospital: {
    floor: (x, Y) => {
      if ((x & 15) === 0 || (Y & 15) === 0) return [198, 202, 206];
      const b = 226 + ((hash(x >> 4, Y >> 4, 77) * 7) | 0), s = Math.max(0, Math.cos((x * 0.7 + Y) / 38) - 0.55) * 22;
      return [Math.min(255, b + s), Math.min(255, b + 2 + s), Math.min(255, b + 3 + s)];
    },
    wall: (x, v) => (v < 3 ? [92, 106, 128] : v >= 18 && v < 23 ? [58, 106, 168] : v === 17 || v === 23 ? [206, 214, 222] : (x % 8 === 0 || v % 8 === 0) ? [204, 208, 210] : [234 + ((hash(x >> 3, v >> 3, 78) * 5) | 0), 236, 234]),
  },
  police: {     // pale stone tile in the lobby; grey block walls round the cells
    floor: (x, Y) => {
      if ((x & 15) === 0 || (Y & 15) === 0) return [164, 156, 140];
      const b = (hash(x >> 4, Y >> 4, 79) * 12) | 0;
      return [192 + b, 184 + b, 166 + b];
    },
    wall: (x, v) => (v < 3 ? [70, 72, 78] : (v % 8 === 0 || (x + ((v >> 3) & 1) * 8) % 16 === 0) ? [116, 116, 114] : [150 + ((hash(x >> 4, v >> 3, 80) * 8) | 0), 150, 146]),
  },
};
function lobbyRoom(u, r, px0_) {
  const px = (x, Y, z, c, n) => px0_(Math.round(x), Math.round(Y), z, c, n);
  // (a room with its doorway on the north - r.north: the lobby laid out as for a door on the south and turned round,
  // north for south - MY, what lies on the floor through pxF, a block's front face still the one toward the camera -
  // the waiting area between the doors and the desk, the desk's staff side and the fittings along the back wall, the
  // south one; cy: the counter row as it would be with the door on the south)
  const N = !!r.north, MY = (Y) => (N ? r.inY0 + r.inY1 - Y : Y), pxF = (x, Y, z, c, n) => px(x, MY(Y), z, c, n);
  const cy = N ? r.inY0 + r.inY1 - u.cy - TILE : u.cy;
  const slab = (x0, x1, Y0, Y1, z, top, side, z0 = 0) => {
    x0 = Math.round(x0); x1 = Math.round(x1); Y0 = Math.round(Y0); Y1 = Math.round(Y1);
    if (N) { const a = MY(Y1), b = MY(Y0); Y0 = a; Y1 = b; }
    for (let Y = Y0; Y < Y1; Y++) for (let x = x0; x < x1; x++) px(x, Y, z, top[Y === Y0 || x === x0 || x === x1 - 1 ? 4 : 2], [0, 0, 1]);
    for (let x = x0; x < x1; x++) for (let v = z0; v < z; v++) px(x, Y1, v, side[v > z - 3 ? 3 : 1 + ((x - x0) % 6 === 0 ? 0 : 1)], [0, 1, 0]);
  };
  const onWall = (x0, x1, v0, v1, f) => { for (let x = Math.round(x0); x < Math.round(x1); x++) for (let v = v0; v < v1; v++) { const c = f(x - Math.round(x0), v - v0, x1 - x0, v1 - v0); if (c) px(x, r.inY0, v, c, [0, 1, 0]); } };   // (only on a back wall to the north)
  const plant = (x, Y, big = 1) => {   // a terracotta pot, a leafy top
    slab(x - 5 * big, x + 5 * big, Y - 4, Y + 4, 9, ramp('#b0603c', 5, 2), ramp('#9a5030', 5, 2));
    for (let k = 0; k < 140 * big; k++) { const a = hash(k, x, 81) * 6.283, d = Math.sqrt(hash(k, Y, 82)) * 8 * big, z = 9 + hash(k, 3, 83) * 15 * big * (1 - d / (10 * big)); pxF(x + Math.cos(a) * d, Y - 2 + Math.sin(a) * d * 0.6, Math.round(z), [[52, 120, 58], [78, 156, 70], [40, 96, 48], [100, 176, 84]][k & 3], [Math.cos(a) * 0.5, -0.4, 0.75]); }
  };
  const chairs = (x0, n, Y, col = '#3a62a8') => {   // a row of linked waiting chairs facing the desk (backs to the door)
    const seat = ramp(col, 5, 2), back = ramp(col, 5, 1), leg = ramp('#7a7e86', 5, 2);
    for (let i = 0; i < n; i++) { const x = x0 + i * 13; slab(x, x + 11, Y, Y + 10, 9, seat, leg); slab(x, x + 11, Y + 10, Y + 13, 19, back, back, 9); }
    slab(x0 - 2, x0 + n * 13, Y + 4, Y + 6, 5, leg, leg);
  };
  const cooler = (x, Y) => { slab(x, x + 10, Y, Y + 8, 22, ramp('#e2e4e6', 5, 3), ramp('#c8ccd2', 5, 3)); for (let v = 22; v < 31; v++) for (let xx = x + 2; xx < x + 8; xx++) pxF(xx, Y + 4, v, v > 28 ? [60, 110, 190] : [110, 170, 230], [0, 1, 0]); };
  const mat = (cx, Y, w = 40, h = 14) => { for (let yy = Y; yy < Y + h; yy++) for (let x = cx - w / 2; x < cx + w / 2; x++) pxF(x, yy, 1, (x + yy) % 3 ? [58, 66, 80] : [70, 78, 92], [0, 0, 1]); };
  // laid out over the whole unit (a big one is drawn in sections: each draws its share, the rest falls off its edges)
  const X0 = u.fx0, X1u = u.fx1, W = X1u - X0, dc = u.dx + u.dw / 2, gapR = X1u - (W > 128 ? 34 : 6), fy = r.inY1;
  const lo = X0 + 6;
  if (u.kind === 'hospital') {
    // the back wall: the vending machine and the water cooler, the red double doors to the back, the pharmacy window
    // with its shelves under a green cross, the lifts (a back wall to the south: the vending machine, the cooler, the
    // pharmacy's cabinet and the plants)
    const at = (f) => X0 + Math.round(W * f);
    if (!N) {
      onWall(at(0.47) - 24, at(0.47) + 24, 0, 58, (x, v, w) => (x < 2 || x >= w - 2 || v >= 54 ? [118, 122, 130] : Math.abs(x - w / 2) < 1 ? [90, 30, 30] : v > 36 && v < 46 && (x % 23 > 6 && x % 23 < 17) ? [160, 196, 214] : v > 22 && v < 25 ? [214, 214, 218] : [196 - (v & 1) * 6, 52, 48]));
      onWall(at(0.47) - 8, at(0.47) + 8, 60, 66, (x, v) => (v === 0 || v === 5 ? [40, 44, 40] : [64, 200, 110]));
      onWall(at(0.68) - 30, at(0.68) + 30, 14, 50, (x, v, w, h) => (x < 2 || x >= w - 2 || v < 2 || v >= h - 2 ? [120, 128, 136] : v % 11 < 2 ? [150, 156, 162] : [[204, 72, 64], [236, 200, 80], [76, 146, 204], [116, 180, 100], [236, 234, 228], [170, 120, 200]][(hash(x >> 1, v / 11 | 0, 84) * 6) | 0]));
      onWall(at(0.68) - 5, at(0.68) + 5, 54, 64, (x, v) => ((x > 2 && x < 7) || (v > 2 && v < 7) ? [50, 170, 90] : [236, 240, 236]));
      slab(at(0.68) - 32, at(0.68) + 32, r.inY0, r.inY0 + 8, 14, ramp('#e8e6e0', 5, 3), ramp('#b8bcc4', 5, 2));
      for (const f of [0.86, 0.94]) if (at(f) + 18 < X1u - 8) {
        onWall(at(f) - 15, at(f) + 15, 0, 56, (x, v, w) => (x < 2 || x >= w - 2 || v >= 52 ? [104, 110, 118] : Math.abs(x - w / 2) < 1 ? [120, 124, 132] : [176 + (x % 5 === 0 ? 8 : 0), 182, 190]));
        onWall(at(f) - 3, at(f) + 3, 58, 61, () => [255, 190, 90]);
      }
    } else {
      // (the back wall the south one, nearest the camera: nothing tall on it - the pharmacy's shelves a low cabinet
      // along it, its goods along the front, its green cross standing on top)
      const ax = at(0.68), Yb = r.inY1;
      slab(ax - 32, ax + 32, r.inY0, r.inY0 + 10, 26, ramp('#e8e6e0', 5, 3), ramp('#b8bcc4', 5, 2));
      for (let x = ax - 30; x < ax + 30; x++) for (let v = 4; v < 23; v++) px(x, Yb, v, v % 9 < 2 ? [150, 156, 162] : [[204, 72, 64], [236, 200, 80], [76, 146, 204], [116, 180, 100], [236, 234, 228], [170, 120, 200]][(hash(x >> 1, v / 9 | 0, 84) * 6) | 0], [0, 1, 0]);
      for (let x = ax - 5; x < ax + 5; x++) for (let v = 27; v < 37; v++) { const X = x - (ax - 5), V = v - 27; px(x, Yb - 5, v, (X > 2 && X < 7) || (V > 2 && V < 7) ? [50, 170, 90] : [236, 240, 236], [0, 1, 0]); }
    }
    const vx = at(0.12), cx2 = at(0.2);
    slab(vx, vx + 20, r.inY0, r.inY0 + 12, 46, ramp('#2a2e38', 5, 2), ramp('#3a3e4a', 5, 2));
    for (let x = vx + 3; x < vx + 15; x++) for (let v = 16; v < 42; v++) px(x, N ? r.inY1 : r.inY0 + 12, v, v % 7 < 1 ? [40, 44, 52] : [[230, 80, 70], [240, 200, 80], [90, 170, 230], [120, 200, 110]][((x >> 2) + (v / 7 | 0)) & 3], [0, 1, 0]);
    cooler(cx2, r.inY0 + 2);
    plant(X0 + 16, r.inY0 + 14, 1.3); plant(at(0.36), r.inY0 + 12, 1.1); plant(X1u - 16, r.inY0 + 14, 1.3);
    // the desk: a long white top over a wood front with a blue stripe, its middle curving out toward the lobby
    const mid = (lo + gapR) / 2, half = (gapR - lo) / 2, bulge = (x) => Math.round(Math.max(0, Math.cos(Math.min(1, Math.abs(x - mid) / (half * 0.55)) * Math.PI / 2)) * 7);
    const TOP = ramp('#ecebe6', 5, 3), WOOD = ramp('#a07650', 6, 3);
    for (let x = lo; x < gapR; x++) {
      const yf = cy + 26 + bulge(x), fY = N ? MY(cy + 6) : yf;
      for (let Y = cy + 6; Y < yf; Y++) pxF(x, Y, 22, TOP[Y === cy + 6 || Y === yf - 1 ? 4 : 2], [0, 0, 1]);
      for (let v = 0; v < 22; v++) px(x, fY, v, v > 19 ? TOP[3] : v > 13 && v < 16 ? [58, 106, 168] : v < 2 ? [70, 52, 40] : (x - lo) % 32 === 0 ? WOOD[1] : WOOD[v > 8 ? 3 : 2], [0, 1, 0]);
    }
    for (const f of [0.38, 0.6]) { const x = lo + (gapR - lo) * f; slab(x, x + 9, cy + 9, cy + 12, 32, ramp('#2a2e36', 5, 2), ramp('#3a4a62', 5, 2), 22); }
    for (let k = 0; k < 6; k++) pxF(lo + 20 + k * 3, cy + 14, 23, [244, 244, 240], [0, 0, 1]);
    plant(lo + (gapR - lo) * 0.22, cy + 14, 0.7);
    // the waiting area: rows of blue chairs either side of the aisle from the doors, plants, mats at the door and the desk
    const Ya = cy + 70, Yb = fy - 44;
    for (let Y = Yb - 13, row = 0; Y >= Ya && row < 3; Y -= 46, row++) for (const side of [-1, 1]) {
      const room = side < 0 ? dc - 48 - (X0 + 40) : X1u - 40 - (dc + 48), n = Math.max(0, Math.min(5, Math.floor(room / 13)));
      if (n >= 2) for (let g = 0; g < (room > 190 ? 2 : 1); g++) chairs(side < 0 ? dc - 48 - n * 13 - g * (n * 13 + 30) : dc + 48 + g * (n * 13 + 30), n, Y);
    }
    plant(dc - 36, fy - 30, 1.1); plant(dc + 36, fy - 30, 1.1); plant(X1u - 22, fy - 32, 1.3); plant(X0 + 22, fy - 32, 1.3);
    // (batch 4) the exam bays out past the chairs where there's room: a bed with its sheet and pillow, the curtain drawn
    // half round it on its rail
    for (const side of [-1, 1]) {
      const room = side < 0 ? dc - 48 - (X0 + 40) : X1u - 40 - (dc + 48), n = Math.max(0, Math.min(5, Math.floor(room / 13))), g = room > 190 ? 2 : 1;
      const free = room - (n >= 2 ? n * 13 * g + 30 * (g - 1) : 0) + 26;
      for (let k = 0; k < Math.min(2, Math.floor((free - 8) / 32)); k++) {
        const bx = side < 0 ? X0 + 16 + k * 32 : X1u - 38 - k * 32, Y0 = cy + 78, Y1 = Math.min(Y0 + 38, fy - 50);
        if (Y1 - Y0 < 30) break;
        slab(bx, bx + 22, Y0, Y1, 10, ramp('#9aa0a8', 5, 2), ramp('#7a808a', 5, 2));
        slab(bx + 1, bx + 21, Y0 + 1, Y1 - 1, 12, ramp('#f0f2f2', 5, 3), ramp('#d8dcdc', 5, 2), 10);
        slab(bx + 1, bx + 21, Y0 + 14, Y1 - 1, 13, ramp('#b8d4dc', 5, 3), ramp('#98b8c4', 5, 2), 10);
        slab(bx + 4, bx + 18, Y0 + 2, Y0 + 8, 15, ramp('#ffffff', 5, 3), ramp('#e0e0dc', 5, 2), 12);
        const cx = side < 0 ? bx + 26 : bx - 4;
        for (let Y = Y0 - 2; Y < Y1 + 2; Y++) { pxF(cx, Y, 44, [200, 204, 210], [0, 0, 1]); if (Y < Y0 + (Y1 - Y0) * 0.7) for (let v = 8; v < 43; v++) pxF(cx, Y, v, (Y + (v >> 2)) % 5 ? [150, 196, 176] : [120, 170, 150], [side, 0, 0]); }
      }
    }
    mat(dc, fy - 44, 44, 16); mat(mid, cy + 44, 50, 12);
    return;
  }
  // police: the front desk in wood with the officer's computer, the flag beside it; the clock, the notice board and the
  // shield on the wall above the cells; blue chairs either side of the doors, a water cooler, plants; the armory cage
  // in the officers' corner at the east end of the cells, rifles racked on its back wall, vests and ammo cases
  const TOP = ramp('#8a6040', 5, 3), FRONT = ramp('#6a4a32', 6, 3);
  for (let x = lo; x < gapR; x++) {
    for (let Y = cy + 6; Y < cy + 26; Y++) pxF(x, Y, 22, TOP[Y === cy + 6 || Y === cy + 25 ? 4 : 2], [0, 0, 1]);
    for (let v = 0; v < 22; v++) px(x, N ? MY(cy + 6) : cy + 26, v, v > 19 ? TOP[4] : v < 2 ? [40, 30, 24] : (x - lo) % 24 === 0 ? FRONT[1] : FRONT[2 + (v > 10 ? 1 : 0)], [0, 1, 0]);
  }
  const mx = (lo + gapR) / 2;
  slab(mx - 4, mx + 6, cy + 9, cy + 12, 32, ramp('#22262e', 5, 2), ramp('#3a4a66', 5, 2), 22);
  slab(mx + 12, mx + 22, cy + 12, cy + 18, 25, ramp('#d8d6d0', 5, 3), ramp('#b8b6b0', 5, 2), 22);
  for (let k = 0; k < 5; k++) pxF(mx - 20 + k * 3, cy + 15, 23, [240, 238, 230], [0, 0, 1]);
  plant(lo + 18, cy + 14, 0.6);
  // the flag on its stand, past the desk's west end
  const fx = Math.max(X0 + 14, lo - 2), fY = cy + 40;
  for (let v = 0; v < 52; v++) pxF(fx, fY, v, v > 49 ? [230, 200, 90] : [200, 176, 96], [1, 0, 0]);
  slab(fx - 3, fx + 4, fY - 2, fY + 2, 2, ramp('#c8a860', 5, 3), ramp('#a88840', 5, 2));
  for (let x = fx + 1; x < fx + 17; x++) for (let v = 30; v < 48; v++) pxF(x, fY, v, x < fx + 8 && v > 39 ? ((x + v) % 3 ? [40, 60, 140] : [230, 230, 236]) : ((v >> 1) & 1) ? [200, 40, 44] : [236, 234, 228], [0, 1, 0]);
  // the wall above the cells: the notice board, the clock, the shield
  const k = u.cells, wx = (f) => X0 + Math.round(W * f);
  if ((!k && !N) || (k && k.dir > 0)) {
    onWall(wx(0.3) - 26, wx(0.3) + 26, 42, 62, (x, v, w, h) => (x < 2 || x >= w - 2 || v < 2 || v >= h - 2 ? [96, 70, 44] : (hash(x >> 3, v >> 2, 85) > 0.55 ? [[240, 238, 228], [250, 236, 160], [200, 222, 240]][(x >> 3) % 3] : [176, 130, 86])));
    onWall(wx(0.52) - 7, wx(0.52) + 7, 46, 60, (x, v) => { const d = Math.hypot(x - 6.5, v - 6.5); return d > 7 ? null : d > 5.6 ? [40, 40, 44] : (Math.abs(x - 6.5) < 0.8 && v >= 6 && v < 11) || (Math.abs(v - 6.5) < 0.8 && x >= 6 && x < 10) ? [30, 30, 34] : [240, 240, 232]; });
    onWall(wx(0.7) - 7, wx(0.7) + 7, 44, 62, (x, v) => { const e = Math.abs(x - 6.5), top = v > 9 ? e < 6.5 : e < 6.5 - (9 - v) * 0.7; return !top ? null : e > 5 || v > 15 || v < 3 ? [214, 176, 70] : [40, 66, 140]; });
  }
  // the armory: the officers' corner east of the last cell - a mesh cage along the cells' bar line, a rack of rifles,
  // vests and green ammo cases inside
  if (k && k.dir > 0 && k.bars.length) {
    const ex = Math.max(...k.bars.map((q) => Math.max(q[0], q[2]))), X1 = X1u - 8, yb = (k.bars.find((q) => q[1] === q[3]) || k.bars[0])[1];
    if (X1 - ex > 40) {
      onWall(ex + 6, X1 - 4, 8, 46, (x, v, w) => (v === 0 || v === 37 || v === 18 ? [70, 62, 52] : x % 7 === 3 && v > 2 && v < 17 ? [40, 40, 44] : x % 7 === 3 && v > 19 && v < 36 ? [44, 44, 48] : x % 7 === 4 && (v < 8 || (v > 20 && v < 26)) ? [110, 76, 44] : null));
      for (let x = ex + 8; x < X1 - 12; x += 16) slab(x, x + 12, r.inY0 + 2, r.inY0 + 10, 9, ramp('#5a6a44', 5, 2), ramp('#4a5a38', 5, 2));
      for (let x = ex + 10; x < X1 - 10; x += 22) onWall(x, x + 10, 24, 40, (xx, v) => (v > 12 && (xx < 3 || xx > 6) ? null : [30, 40, 62]));
      for (let x = ex + 2; x < X1; x++) {
        const post = (x - ex) % 24 === 2, door = x > X1 - 30 && x < X1 - 8;
        for (let v = 0; v < 40; v++) if (post || v === 39 || v === 38 || (!door && (x + v) % 4 === 0) || (door && (x === X1 - 29 || x === X1 - 9 || v === 20))) px(x, yb, v, post || v > 37 ? [90, 94, 100] : [140, 146, 152], [0, 1, 0]);
      }
    }
  }
  // the lobby: chairs either side of the doors along the front wall, the water cooler, plants, the mat
  const Ya = cy + 76, Yb = fy - 44;
  for (let Y = Yb - 13, row = 0; Y >= Ya && row < 2; Y -= 50, row++) for (const side of [-1, 1]) {
    const room = side < 0 ? dc - 44 - (X0 + 44) : X1u - 44 - (dc + 44), n = Math.max(0, Math.min(4, Math.floor(room / 13)));
    if (n >= 2) for (let g = 0; g < Math.min(3, Math.floor((room + 30) / (n * 13 + 30))); g++) chairs(side < 0 ? dc - 44 - n * 13 - g * (n * 13 + 30) : dc + 44 + g * (n * 13 + 30), n, Y);
  }
  // (12-30: the officers' side was bare floor from the cells to the desk, the lobby bare to the walls) an officer's desk with
  // its screen and chair, the filing cabinets and a map table along the back of the front desk where there's depth; a
  // bench down either side wall, the WANTED posters on an easel by the desk, a machine for coffee
  const barY = k && k.bars.length ? Math.max(...k.bars.map((q) => Math.max(q[1], q[3]))) : r.inY0 + 10, deep = cy - barY;
  if (!N && deep >= 34) {
    const by = barY + 6, wood = ramp('#7a5a3e', 5, 2), steel = ramp('#8a9098', 5, 2);
    // (each between two cell doors, never before one; the cabinets in the place nearest the middle)
    const drs = k ? k.cells.map((c) => c.door[0]).sort((p, q) => p - q) : [], gaps = [];
    for (let i = 0, g0 = X0 + 12; i <= drs.length; i++) { const g1 = i < drs.length ? drs[i] - 18 : X1u - (k ? 104 : 12); if (g1 - g0 >= 44) gaps.push(Math.round((g0 + g1) / 2)); g0 = (drs[i] || 0) + 18; }
    const mid = gaps.reduce((b, g) => (Math.abs(g - wx(0.5)) < Math.abs(b - wx(0.5)) ? g : b), gaps[0]);
    for (const g of gaps) {
      if (g === mid && gaps.length > 1) continue;
      const x = g - 20;
      slab(x, x + 40, by, by + 16, 17, wood, ramp('#5e4430', 5, 2));
      slab(x + 8, x + 20, by + 3, by + 6, 29, ramp('#22262e', 5, 2), ramp('#3a4a66', 5, 3), 17); slab(x + 26, x + 34, by + 5, by + 12, 18, ramp('#f0eee4', 5, 3), ramp('#d8d6cc', 5, 2), 17); slab(x + 2, x + 6, by + 9, by + 13, 21, ramp('#c8503a', 5, 2), ramp('#a83e2c', 5, 2), 17);
      if (deep >= 48) { slab(x + 10, x + 22, by + 19, by + 28, 11, ramp('#2a3550', 5, 2), ramp('#1e2638', 5, 2)); slab(x + 10, x + 22, by + 28, by + 31, 22, ramp('#2a3550', 5, 3), ramp('#2a3550', 5, 2), 9); }
    }
    if (gaps.length > 1) for (let i = 0; i < 4; i++) { const x = mid - 28 + i * 14; slab(x, x + 13, by - 2, by + 8, 30, steel, ramp('#767c86', 5, 2)); for (const v of [7, 16, 25]) for (let xx = x + 4; xx < x + 9; xx++) px(xx, by + 8, v, [50, 54, 60], [0, 1, 0]); }
  }
  if (!N && fy - cy >= 96) {
    const wood = ramp('#9a744c', 5, 3), wd = ramp('#74542f', 5, 2), y0 = cy + 58, y1 = fy - 46;
    if (y1 - y0 >= 24) for (const side of [-1, 1]) { const x = side < 0 ? X0 + 4 : X1u - 18, back = side < 0 ? x : x + 11; slab(x, x + 14, y0, y1, 10, wood, wd); slab(back, back + 3, y0, y1, 21, wood, wd, 10); }
    // the posters, on their easel west of the desk's middle
    const ex = Math.round(lo + (gapR - lo) * 0.24), ey = cy + 44;
    for (const q of [2, 26]) slab(ex + q, ex + q + 3, ey, ey + 2, 14, wd, wd);
    slab(ex, ex + 31, ey - 1, ey + 2, 42, wd, wd, 12);
    for (let x = 0; x < 31; x++) for (let v = 14; v < 41; v++) { const cx = (x - 2) % 14, cv = v - 15, face = Math.hypot(cx - 6, (cv - 13) * 0.9) < 3.6; if (x < 2 || x > 28 || cx < 0 || cx > 11) continue; px(ex + x, ey + 2, v, cv > 19 && cv < 24 ? (cx % 3 ? [170, 40, 36] : [236, 224, 190]) : face ? [[214, 170, 130], [150, 104, 74]][x > 15 ? 1 : 0] : cv > 5 && cv < 9 && cx > 2 && cx < 10 ? [60, 60, 70] : cv < 4 && cx > 1 && cx < 10 && cv % 2 ? [90, 80, 60] : [236, 224, 190], [0, 1, 0]); }
    // the coffee machine at the desk's open end
    if (gapR < X1u - 24) { const mx1 = X1u - 26; slab(mx1, mx1 + 18, cy + 8, cy + 20, 44, ramp('#3a4250', 5, 3), ramp('#2c333f', 5, 2)); for (let x = mx1 + 3; x < mx1 + 15; x++) for (let v = 20; v < 40; v++) px(x, cy + 20, v, v > 30 ? [196, 120, 60] : v < 23 ? [20, 22, 28] : [66, 76, 92], [0, 1, 0]); }
  }
  cooler(X0 + 12, fy - 80); plant(X0 + 22, fy - 32, 1.3); plant(X1u - 22, fy - 32, 1.3); plant(dc - 34, fy - 30, 1); plant(dc + 34, fy - 30, 1);
  mat(dc, fy - 44, 44, 16);
}
// ---- the food places (IN8, the owner's concept: docs/art-v2/targets/IN8_diner-fast-food-restaurant.png), laid out by
// shared/foodrooms.js: the diner's checker floor, red booths along the side wall, the stools along the counter, the
// jukebox; the fast-food place's queue lane up to the till, the drinks machine, small tables; the restaurant's dark
// planks, tables with cloths and candles, the host stand inside the door and the runner to it. Behind the counter of
// each: quarry tile, the kitchen line along the back wall (the grill, the fryers, the stove) and above it the menu boards
// (plain shapes) or the pass with plates under the heat lamps.
const FOOD_V = [['#c43a3c', [44, 44, 50]], ['#2a8a8a', [170, 40, 44]], ['#3a62b0', [40, 110, 110]]];   // (a diner's booths and its checkers' dark squares, by foodLayout's v)
const FOOD_FLOOR = {
  diner: (x, Y, F) => (Y + F.oy < F.L.cy ? quarry(x + F.ox, Y + F.oy) : ((((x + F.ox) / 12) | 0) + (((Y + F.oy) / 12) | 0)) & 1 ? FOOD_V[F.L.v || 0][1] : [230, 228, 220]),
  fastfood: (x, Y, F) => { const wx = x + F.ox, wy = Y + F.oy; if (wy < F.L.cy) return quarry(wx, wy); if ((wx & 15) === 0 || (wy & 15) === 0) return [200, 192, 176]; const b = (hash(wx >> 4, wy >> 4, 88) * 8) | 0; return [232 + b, 226 + b, 210 + b]; },
  restaurant: (x, Y, F) => {
    const wx = x + F.ox, wy = Y + F.oy, L = F.L;
    if (wy < L.cy) return quarry(wx, wy);
    if (L.host && Math.abs(wx - L.dc) < 14 && wy > L.host.y0 && wy < L.Yb) return Math.abs(wx - L.dc) > 11 ? [196, 150, 70] : [140, 32, 38];   // (the runner from the door)
    const pl = (wy / 8) | 0, seam = (wx + pl * 37) % 64 === 0, n = (hash(pl, (wx + pl * 37) >> 6, 89) * 14) | 0;
    return wy % 8 === 0 || seam ? [62, 40, 28] : [96 + n, 62 + (n >> 1), 42];
  },
};
function quarry(x, y) { return (x & 15) === 0 || (y & 15) === 0 ? [112, 60, 50] : [158 + ((hash(x >> 4, y >> 4, 87) * 10) | 0), 74, 58]; }
const FOOD_WALL = {
  diner: (x, v) => (v < 3 ? [60, 50, 46] : v < 18 ? (v % 6 === 0 ? [150, 30, 34] : [196, 44, 48]) : v < 20 || (v > 43 && v < 46) ? [214, 218, 224] : [238, 228, 206]),
  fastfood: (x, v) => (v < 3 ? [70, 60, 56] : v < 21 ? ((((x / 6) | 0) + ((v / 6) | 0)) & 1 ? [214, 44, 40] : [244, 240, 232]) : v > 29 && v < 34 ? [244, 196, 40] : [242, 238, 230]),
  restaurant: (x, v) => (v < 3 ? [40, 28, 20] : v < 24 ? (x % 16 === 0 || v === 3 || v === 23 ? [70, 44, 30] : [100, 64, 42]) : v < 26 ? [176, 136, 70] : (x % 6 === 0 ? [40, 66, 54] : [48, 78, 62])),
};
function foodRoom(u, r, px0_) {
  const px = (x, Y, z, c, n) => px0_(Math.round(x), Math.round(Y), z, c, n);
  const slab = (x0, x1, Y0, Y1, z, top, side, z0 = 0) => {
    x0 = Math.round(x0); x1 = Math.round(x1); Y0 = Math.round(Y0); Y1 = Math.round(Y1);
    for (let Y = Y0; Y < Y1; Y++) for (let x = x0; x < x1; x++) px(x, Y, z, top[Y === Y0 || x === x0 || x === x1 - 1 ? 4 : 2], [0, 0, 1]);
    for (let x = x0; x < x1; x++) for (let v = z0; v < z; v++) px(x, Y1, v, side[v > z - 3 ? 3 : 1 + ((x - x0) % 6 === 0 ? 0 : 1)], [0, 1, 0]);
  };
  const onWall = (x0, x1, v0, v1, f) => { for (let x = Math.round(x0); x < Math.round(x1); x++) for (let v = v0; v < v1; v++) { const c = f(x - Math.round(x0), v - v0, x1 - x0, v1 - v0); if (c) px(x, r.inY0, v, c, [0, 1, 0]); } };
  const dot = (x, Y, z, c, s = 2) => { for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) px(x + dx, Y + dy, z, c, [0, 0, 1]); };
  const plant = (x, Y, big = 1) => {
    slab(x - 5 * big, x + 5 * big, Y - 4, Y + 4, 9, ramp('#b0603c', 5, 2), ramp('#9a5030', 5, 2));
    for (let k = 0; k < 120 * big; k++) { const a = hash(k, x, 81) * 6.283, d = Math.sqrt(hash(k, Y, 82)) * 8 * big, z = 9 + hash(k, 3, 83) * 14 * big * (1 - d / (10 * big)); px(x + Math.cos(a) * d, Y - 2 + Math.sin(a) * d * 0.6, Math.round(z), [[52, 120, 58], [78, 156, 70], [40, 96, 48], [100, 176, 84]][k & 3], [Math.cos(a) * 0.5, -0.4, 0.75]); }
  };
  const F = u.food, L = F.L, st = L.style, X = (wx) => wx - F.ox, Yl = (wy) => wy - F.oy, cy = u.cy;
  const STEEL = ramp('#b8bcc2', 5, 3), DARK = ramp('#34363c', 5, 2), RED = ramp(FOOD_V[L.v || 0][0], 5, 2), CHROME = ramp('#d4d8de', 5, 3), WOOD = ramp('#5a3a26', 6, 3), CLOTH = ramp('#f2f0ea', 5, 3);
  // the kitchen along the back wall: a steel line, and on it the grill (diner), the fryers (fast food), the stove (restaurant)
  const kx0 = Math.max(u.x0 + 4, X(L.X0) + 4), kx1 = Math.min(u.x1 - 4, X(L.X1) - 4), ky = r.inY0;
  if (Yl(L.cy) - ky >= 24) {
    slab(kx0, kx1, ky, ky + 10, 22, STEEL, STEEL);
    const gx = X(L.X0) + 10;
    if (st === 'diner') { for (let x = gx; x < gx + 30; x++) for (let Y = ky + 2; Y < ky + 9; Y++) px(x, Y, 23, (x + Y) % 5 === 0 ? [236, 120, 40] : [50, 48, 50], [0, 0, 1]); for (const k of [0, 1, 2]) dot(gx + 4 + k * 9, ky + 4, 24, [200, 150, 90], 3); }
    else if (st === 'fastfood') { for (const k of [0, 1]) { const x = gx + k * 16; slab(x, x + 13, ky + 1, ky + 9, 23, DARK, DARK, 22); for (let xx = x + 2; xx < x + 11; xx++) for (let Y = ky + 2; Y < ky + 8; Y++) px(xx, Y, 24, (xx + Y) & 1 ? [228, 186, 70] : [196, 150, 50], [0, 0, 1]); } }
    else { for (const k of [0, 1, 2, 3]) { const x = gx + (k & 1) * 12, Y = ky + 1 + (k >> 1) * 4; dot(x, Y, 23, [30, 30, 34], 4); } slab(gx + 2, gx + 9, ky + 2, ky + 6, 30, ramp('#8a8e96', 5, 3), ramp('#6a6e76', 5, 2), 23); }
    // the pass / the menu boards on the wall above
    if (st === 'fastfood') {
      const n = Math.max(1, Math.min(3, Math.floor((kx1 - kx0) / 46))), bw = Math.floor((kx1 - kx0 - 6 * (n + 1)) / n);
      for (let i = 0; i < n; i++) { const x0 = kx0 + 6 + i * (bw + 6); onWall(x0, x0 + bw, 38, 60, (x, v, w, h) => (x < 1 || x >= w - 1 || v < 1 || v >= h - 1 ? [30, 30, 34] : v > h - 8 && x % 9 < 5 ? [244, 200, 60] : v > 6 && v < 13 && x % 14 > 2 && x % 14 < 12 ? [[226, 150, 60], [210, 60, 50], [240, 220, 120]][((x / 14) | 0) % 3] : v > 2 && v < 5 && x % 10 < 7 ? [236, 232, 220] : [46, 44, 52])); }
    } else {
      onWall(kx0 + 40, kx1 - 4, 34, 37, () => [176, 180, 188]);
      for (let x = kx0 + 46; x < kx1 - 10; x += 14) { onWall(x, x + 6, 44, 46, () => [255, 170, 80]); dot(x + 1, ky + 3, 37, [244, 242, 236], 3); }
      if (st === 'diner') onWall(kx0 + 6, kx0 + 30, 40, 58, (x, v, w, h) => (x < 1 || x >= w - 1 || v < 1 || v >= h - 1 ? [60, 40, 30] : v % 4 === 1 && x > 2 && x < w - 3 && (x % 8 < 5) ? [240, 236, 220] : [40, 44, 40]));   // (the specials board)
      else onWall(kx0 + 6, kx0 + 28, 36, 52, (x, v, w, h) => (x < 2 || x >= w - 2 || v < 2 || v >= h - 2 ? [190, 150, 70] : v < h / 2 ? [90, 130, 160] : [70, 110, 70]));   // (a picture in a gold frame)
    }
  }
  // the counter: the diner's white top over a red front with a chrome strip; fast food's white over red with a yellow
  // band; the restaurant's dark wood with a brass rail
  const ca = u.x0 > u.fx0 ? u.x0 : u.x0 + 6, cb = u.x1 < u.fx1 ? u.x1 : u.x1 - (u.fx1 - u.fx0 > 128 ? 34 : 6);
  const TOP = st === 'restaurant' ? ramp('#6a4630', 5, 3) : ramp('#eeece4', 5, 3);
  for (let x = ca; x < cb; x++) {
    for (let Y = cy + 6; Y < cy + 26; Y++) px(x, Y, 22, TOP[Y === cy + 6 || Y === cy + 25 ? 4 : 2], [0, 0, 1]);
    for (let v = 0; v < 22; v++) {
      const c = v < 2 ? [40, 32, 28] : st === 'diner' ? (v > 18 || v === 9 || v === 10 ? CHROME[3] : (x - ca) % 20 === 0 ? RED[1] : RED[2]) : st === 'fastfood' ? (v > 19 ? CHROME[2] : v > 13 && v < 17 ? [244, 196, 40] : RED[2]) : (v === 4 ? [200, 160, 80] : v > 19 ? WOOD[4] : (x - ca) % 24 === 0 ? WOOD[1] : WOOD[2 + (v > 10 ? 1 : 0)]);
      px(x, cy + 26, v, c, [0, 1, 0]);
    }
  }
  const tx = X(L.tillX);
  slab(tx - 6, tx + 6, cy + 9, cy + 16, 29, DARK, ramp('#4a4e58', 5, 2), 22); dot(tx - 3, cy + 10, 30, [120, 220, 140], 3);   // (the till)
  if (st === 'diner') { const px1 = Math.min(cb - 24, tx + 26); slab(px1, px1 + 18, cy + 9, cy + 20, 32, ramp('#d8eef4', 5, 3), ramp('#c0dae2', 5, 3), 22); for (const k of [0, 1, 2]) dot(px1 + 3 + k * 5, cy + 13, 26, [214, 150, 80], 3); }   // (the pie case)
  else if (st === 'fastfood') { for (const k of [-1, 1]) { const x = tx + k * 22; if (x > ca + 8 && x < cb - 16) slab(x, x + 14, cy + 10, cy + 20, 23, ramp('#c8343a', 5, 2), ramp('#a82a30', 5, 2), 22); } }   // (the trays)
  else for (let x = ca + 10; x < cb - 10; x += 22) dot(x, cy + 12, 23, [244, 242, 236], 4);   // (plates at the pass)
  // the floor
  for (const B of L.booths) {
    const x0 = X(B.x0), x1 = X(B.x1), y0 = Yl(B.y0), y1 = Yl(B.y1);
    slab(x0, x1, y0, y0 + 4, 22, RED, RED); slab(x0, x1, y0 + 4, y0 + 10, 11, RED, RED);
    slab(x0 + 2, x1 - 2, y0 + 11, y1 - 11, 17, ramp('#eceae2', 5, 3), CHROME);
    dot(x0 + 6, y0 + 15, 18, [200, 40, 40]); dot(x0 + 10, y0 + 15, 18, [236, 200, 50]);
    slab(x0, x1, y1 - 10, y1 - 4, 11, RED, RED); slab(x0, x1, y1 - 4, y1, 22, RED, RED);
  }
  for (const S of L.stools) { const x = X(S.x), Y = Yl(S.y); for (let v = 0; v < 12; v++) px(x, Y + 2, v, CHROME[2], [1, 0, 0]); for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dy * dy <= 10) px(x + dx, Y + dy, 13, dx + dy < -2 ? [230, 90, 90] : RED[2], [0, 0, 1]); }
  if (L.pool) { const P = L.pool, x0 = X(P.x0), Y0 = Yl(P.y0), FE = ramp('#2f7a4a', 5, 2); slab(x0, x0 + 100, Y0, Y0 + 52, 20, WOOD, WOOD); for (let Y = Y0 + 5; Y < Y0 + 47; Y++) for (let x = x0 + 5; x < x0 + 95; x++) px(x, Y, 21, FE[(x + Y) % 9 === 0 ? 1 : 2], [0, 0, 1]); for (const [qx, qy] of [[4, 4], [94, 4], [4, 46], [94, 46], [49, 3], [49, 47]]) dot(x0 + qx, Y0 + qy, 22, [16, 16, 18], 2); }
  if (L.jukebox) { const J = L.jukebox, x0 = X(J.x0), x1 = X(J.x1); slab(x0, x1, Yl(J.y0), Yl(J.y1), 30, WOOD, WOOD); for (let x = x0 + 3; x < x1 - 3; x++) for (let v = 8; v < 26; v++) px(x, Yl(J.y1), v, [[255, 120, 60], [255, 210, 80], [90, 200, 255], [255, 90, 200]][((v >> 2) + (x >> 3)) & 3], [0, 1, 0]); }
  if (L.queue) {
    const Q = L.queue;
    for (const qx of [Q.x0, Q.x1]) {
      for (let y = Q.y0; y <= Q.y1; y += 16) for (let v = 0; v < 15; v++) px(X(qx), Yl(y), v, CHROME[v > 12 ? 4 : 2], [1, 0, 0]);
      for (let y = Q.y0; y <= Q.y1; y++) for (const v of [11, 12]) px(X(qx), Yl(y), v, [30, 60, 150], [0, 0, 1]);
    }
  }
  if (L.drinks) { const D2 = L.drinks, x0 = X(D2.x0), x1 = X(D2.x1); slab(x0, x1, Yl(D2.y0), Yl(D2.y1), 30, ramp('#d8dce2', 5, 3), ramp('#2a2c34', 5, 2)); for (let x = x0 + 2; x < x1 - 2; x++) for (let v = 12; v < 27; v++) px(x, Yl(D2.y1), v, v < 16 ? (x % 4 === 0 ? [200, 200, 210] : [40, 40, 46]) : [[200, 40, 50], [60, 150, 220], [240, 190, 40], [80, 180, 90]][((x - x0) / 4 | 0) & 3], [0, 1, 0]); }
  for (const T2 of L.tables) {
    const x0 = X(T2.x0), x1 = X(T2.x1), y0 = Yl(T2.y0), y1 = Yl(T2.y1);
    if (T2.cloth) {
      for (const [cx, k] of [[x0 - 9, -1], [x1 + 2, 1]]) { slab(cx, cx + 7, y0 + 6, y1 - 6, 9, WOOD, WOOD); slab(k < 0 ? cx : cx + 5, k < 0 ? cx + 2 : cx + 7, y0 + 5, y1 - 5, 19, WOOD, WOOD, 9); }
      slab(x0, x1, y0, y1, 17, CLOTH, CLOTH);
      dot((x0 + x1) / 2 - 1, (y0 + y1) / 2 - 1, 19, [255, 214, 120]); dot(x0 + 3, (y0 + y1) / 2 - 2, 18, [250, 250, 246], 4); dot(x1 - 7, (y0 + y1) / 2 - 2, 18, [250, 250, 246], 4);
    } else {          // a small table, a red chair and a yellow one
      for (const [cx, c] of [[x0 - 9, '#c8343a'], [x1 + 2, '#e8b830']]) { const R2 = ramp(c, 5, 2); slab(cx, cx + 7, y0 + 3, y1 - 3, 9, R2, R2); slab(cx < x0 ? cx : cx + 5, cx < x0 ? cx + 2 : cx + 7, y0 + 2, y1 - 2, 17, R2, R2, 9); }
      slab(x0, x1, y0, y1, 15, ramp('#f0ece0', 5, 3), CHROME);
      dot(x0 + 4, y0 + 5, 16, [200, 50, 40], 3); dot(x1 - 7, y0 + 7, 16, [236, 200, 60], 3);
    }
  }
  if (L.host) { const H2 = L.host, x0 = X(H2.x0), x1 = X(H2.x1); slab(x0, x1, Yl(H2.y0), Yl(H2.y1), 26, WOOD, WOOD); dot(x0 + 4, Yl(H2.y0) + 2, 27, [240, 236, 220], 4); dot(x1 - 3, Yl(H2.y0) + 1, 31, [255, 200, 100], 2); }
  if (st === 'restaurant') { plant(X(L.X0) + 12, Yl(L.Yb) - 12, 1); plant(X(L.X1) - 12, Yl(L.Yb) - 12, 1); }
  else if (st === 'fastfood' && L.Yb - L.Ya > 90) plant(L.side < 0 ? X(L.X1) - 12 : X(L.X0) + 12, Yl(L.Yb) - 12, 0.9);
  // the mat inside the door
  for (let Y = Yl(L.Yb) - 12; Y < Yl(L.Yb); Y++) for (let x = X(L.dc) - 16; x < X(L.dc) + 16; x++) px(x, Y, 1, (x + Y) % 3 ? [58, 52, 50] : [70, 62, 58], [0, 0, 1]);
}
// ---- the Rusty Spur's bar room (MC4, task #366): along the floor in front of the bar, left to right - the booths by the
// wall, the jukebox, the pool table, the arm-wrestling table with its two stools, and the card room behind a low partition
function roadhouseRoom(u, r, px0_) {
  const px = (x, Y, z, c, n) => px0_(Math.round(x), Math.round(Y), z, c, n);   // (whole pixels)
  const slab = (x0, x1, Y0, Y1, z, top, side) => {
    x0 = Math.round(x0); x1 = Math.round(x1); Y0 = Math.round(Y0); Y1 = Math.round(Y1);   // a block: its top at height z, its front face down to the floor
    for (let Y = Y0; Y < Y1; Y++) for (let x = x0; x < x1; x++) px(x, Y, z, top[Y === Y0 || x === x0 || x === x1 - 1 ? 4 : 2], [0, 0, 1]);
    for (let x = x0; x < x1; x++) for (let v = 0; v < z; v++) px(x, Y1, v, side[v > z - 3 ? 3 : 1], [0, 1, 0]);
  };
  const wood = ramp('#5a3a24', 6, 3), felt = ramp('#2f7a4a', 5, 2), leather = ramp('#7a2a26', 5, 2), baize = ramp('#2a5a3a', 5, 2), chrome = ramp('#c8c8cc', 5, 3);
  const Ya = u.cy + 44, Yb = r.inY1 - 6, mid = (Ya + Yb) / 2, x0 = u.x0 + 36, W = u.x1 - u.x0 - 72;
  if (Yb - Ya < 60 || W < 300) return;
  // booths: a table between two high-backed red benches
  for (const by of [Ya, mid + 6]) { slab(x0, x0 + 30, by, by + 8, 14, leather, leather); slab(x0, x0 + 30, by + 10, by + 26, 18, wood, wood); slab(x0, x0 + 30, by + 28, by + 36, 14, leather, leather); }
  // the jukebox: a rounded cabinet, its window lit in bands
  const jx = x0 + 52;
  slab(jx, jx + 22, Ya, Ya + 14, 34, wood, wood);
  for (let x = jx + 3; x < jx + 19; x++) for (let v = 10; v < 30; v++) px(x, Ya + 14, v, [[255, 120, 60], [255, 210, 80], [90, 200, 255], [255, 90, 200]][((v >> 2) + (x >> 3)) & 3], [0, 1, 0]);
  // the pool table: green felt in a wooden rim on legs - its balls drawn live over it, where they lie and rolling
  // (client/poolview.js: the game on it, the NPCs' or a player's - server/systems/pooltables.js)
  const px0 = x0 + W * 0.3, py0 = mid - 22;
  slab(px0, px0 + 100, py0, py0 + 52, 20, wood, wood);
  for (let Y = py0 + 5; Y < py0 + 47; Y++) for (let x = px0 + 5; x < px0 + 95; x++) px(x, Y, 21, felt[(x + Y) % 9 === 0 ? 1 : 2], [0, 0, 1]);
  // the arm-wrestling table: a small stout table, a stool either side
  const ax = x0 + W * 0.62;
  slab(ax, ax + 26, mid - 12, mid + 12, 22, wood, wood);
  for (const sx of [ax - 14, ax + 32]) slab(sx, sx + 10, mid - 4, mid + 6, 13, chrome, wood);
  // the card room: a low partition, a round baize table, chairs round it
  const cx0 = x0 + W * 0.8;
  for (let Y = Ya - 8; Y < Yb; Y++) px(cx0 - 6, Y, 30, wood[3], [0, 0, 1]);
  for (let v = 0; v < 30; v++) px(cx0 - 6, Yb, v, wood[1], [0, 1, 0]);
  slab(cx0 + 10, cx0 + 62, mid - 18, mid + 18, 18, baize, wood);
  for (const [sx, sy] of [[cx0 + 2, mid - 6], [cx0 + 66, mid - 6], [cx0 + 30, mid - 32], [cx0 + 30, mid + 22]]) slab(sx, sx + 10, sy, sy + 10, 12, wood, wood);
}
