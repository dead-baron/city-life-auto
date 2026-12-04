// Art v2 buildings: a footprint (w x d world px) raised H px, drawn in the game projection as its roof
// (top face) and its south face. Facades are painted per style:
//   brick     walk-up: cornice with dentils, stone lintels and sills, window boxes, a stone band over
//             the ground floor, a stoop door, fire escapes with potted plants
//   stucco / concrete / teal / peach  plain painted blocks
//   diner     cream walls, a red neon band along the top, booth windows with diners inside
//   shop      big lit windows with goods and a clerk at the counter, an open glass door, a striped
//             awning and a striped fascia band
// Roofs are flat membranes with a parapet (the rooftop kit is placed separately), or terracotta tile.
// With spec.roofMat a flat roof is a deck sunk below its parapet (the north parapet's inner face shows, the
// coping matches the walls): 'tar' | 'gravel' | 'membrane' | 'metal' (standing seams) | 'paver' | 'deck'
// (planks) | 'green' (a roof garden's paving: slabs, decking or brick, a gravel strip along the parapets - statics.js
// lays the beds on it) | 'sedum' (trays of it in a grid) | 'rubber', with seams, patches, drains and ponding stains.
//
// makeBuilding(spec) -> GBuf, with .ax/.ay = the footprint's south-west corner on the ground.
//   spec: { w, d, floors, style, seed, night 0..1, roof: 'flat'|'tile'|'terrace',
//           shop: { kind: 'mart'|'cafe'|'diner', awning: [colA, colB] | null, band: [colA, colB],
//                   door: 'left'|'right'|x, doorW, clerk, clerkShirt, people }, fireEscape: [x, w],
//           neon: { icon: 'cup'|'palm', col: [r,g,b], x, y }, trim: [r,g,b] (diner neon band),
//           blades: [{ text, x, v, col }] (vertical neon signs), plaques: [{ text, x, v, sx, bg, fg, lit }],
//           roofMat, lip (parapet height above the deck, px), rimW (parapet thickness), pads: [[x, y, w, h]]
//           (walkway pads on the deck), groundH (ground floor height; 0 = every floor is an upper floor,
//           for a volume standing on another's roof), glowOnly (lit windows keep their glass albedo and
//           carry their light in the emissive only, for bakes lit at every time of day) }
//   roofDeckZ(spec): the height of a flat roof's deck (where rooftop kit stands)
import { MAT, ramp as ramp0 } from './palette.js';
import { GBuf, hash, vnoise, bayer, step, F_GLASS, F_LEAF } from './gbuf.js';
import { drawText, textWidth } from './font.js';
import { layoutSign, paintBoard, paintLine, lineMask, palOf, legible, boardFor, picBitmap, glowOf } from './signfont.js';
import { DOOR_COLS } from '../../shared/doors.js';
import { dressFacade } from './facadedress.js';

const S_N = [0, 1, 0], UP = [0, 0, 1];
// ramp() is pure but not free, and the painters below call it per pixel: memoise the plain calls
const RAMPS = new Map();
function ramp(base, n = 6, k = Math.floor((n - 1) / 2), opt) {
  if (opt) return ramp0(base, n, k, opt);
  const key = (typeof base === 'string' ? base : base.join(',')) + ':' + n + ':' + k;
  let r = RAMPS.get(key);
  if (!r) { r = ramp0(base, n, k); if (RAMPS.size > 4000) RAMPS.clear(); RAMPS.set(key, r); }
  return r;
}
export const FLOOR = 56, SHOP_FLOOR = 64;
// (wave A1) a shop sign taller than the old 22 px band - two lines of 7 art px letters - raises the shop's ground floor
// by the difference, so the board sits between the windows and the floor above (signfont.js layoutSign)
export function signLift(spec) {
  const sh = spec.shop, sg = sh && sh.sign;
  if (!sg || !sg.text || spec.height || spec.groundH === 0) return 0;
  return Math.max(0, boardFor(sg, sg.w ?? spec.w - 8).h * 2 - 22);
}
// the height of a building's walls (its flat roof level), as makeBuilding lays it out
export function buildingH(spec) {
  if (spec.height) return spec.height;
  const floors = spec.floors || 1, gH = (spec.groundH ?? (spec.shop ? SHOP_FLOOR : FLOOR)) + signLift(spec), cornice = (spec.style || 'stucco') === 'brick' ? 10 : 6;
  return gH + (floors - 1) * FLOOR + cornice + (spec.parapet || 0);
}
export const roofDeckZ = (spec) => buildingH(spec) - (spec.roofMat && spec.roof !== 'tile' && !spec.pitch ? spec.lip ?? 6 : 0);

const setC = (G, x, y, c) => { if (!G.inside(x, y)) return; const j = (y * G.w + x) * 4; G.col[j] = c[0]; G.col[j + 1] = c[1]; G.col[j + 2] = c[2]; G.col[j + 3] = 255; };
const setN = (G, x, y, n) => { if (!G.inside(x, y)) return; const j = (y * G.w + x) * 4; G.nrm[j] = (n[0] * 0.5 + 0.5) * 255; G.nrm[j + 1] = (n[1] * 0.5 + 0.5) * 255; G.nrm[j + 2] = (n[2] * 0.5 + 0.5) * 255; G.nrm[j + 3] = 255; };
const glow = (G, x, y, e) => G.glow(x, y, e);

let WALLC = null;   // a custom wall ramp for the building being made (spec.wallColor)
let GLASSC = null;  // a glass tower's own tint (spec.glassTint: Lucky Mesa's gold towers; none: the city's blue glass)
let BRICKC = null;  // a brick building's own tone (spec.brickTone: brown, buff, cream, painted...; none: the red brick ramp)
let PANELS = false;    // spec.panels: the wall as pale precast panels (wallColor)
let GLOW_ONLY = false; // spec.glowOnly: lit windows keep their glass albedo and carry the light in the emissive
                       // map only (the game bakes a chunk once for every time of day; the Lighter scales emi)
// (big and mid: vnoise(u, v, 30, seed) and vnoise(u, v, 8, seed + 1) when the caller has them precomputed)
function wallColor(style, u, v, seed, x, y, big = vnoise(u, v, 30, seed), mid = vnoise(u, v, 8, seed + 1)) {
  const h = hash(u, v, seed);
  if (style === 'brick' || style === 'brickDark') {
    const R = BRICKC || (style === 'brick' ? MAT.brick : MAT.brickDark);
    const row = Math.floor(v / 4), off = (row & 1) * 4, col = Math.floor((u + off) / 8);
    const mortar = v % 4 === 0 || (u + off) % 8 === 0;
    if (mortar) return step(MAT.concrete, 0.3 + (mid - 0.5) * 0.2, x, y, 0.4);
    const b = hash(col, row, seed + 7);
    return step(R, 0.48 + (b - 0.5) * 0.4 + (big - 0.5) * 0.22 + (h > 0.93 ? 0.15 : 0) - (v < 8 ? 0.12 : 0), x, y, 0.5);
  }
  if (style === 'siding') {                                                   // painted wood siding, lit board edges
    const R = WALLC || MAT.stucco, b = v % 5;
    return step(R, 0.55 + (b === 4 ? 0.22 : b === 0 ? -0.3 : 0) + (big - 0.5) * 0.15 + (h > 0.97 ? -0.15 : 0), x, y, 0.4);
  }
  if (style === 'corrugated') {
    const R = WALLC || MAT.metal, r = u % 4;
    return step(R, 0.5 + (r === 0 ? 0.25 : r === 2 ? -0.22 : 0) + (big - 0.5) * 0.2 - (vnoise(u, v, 14, seed + 3) > 0.75 ? 0.2 : 0), x, y, 0.3);
  }
  if (style === 'stone') {
    const row = Math.floor(v / 7), off = (row & 1) * 9, col = Math.floor((u + off) / 18);
    if (v % 7 === 0 || (u + off) % 18 === 0) return step(MAT.stone, 0.22, x, y, 0.3);
    return step(WALLC || MAT.stone, 0.5 + (hash(col, row, seed) - 0.5) * 0.3 + (big - 0.5) * 0.15, x, y, 0.5);
  }
  if (style === 'glass') {
    const mull = u % 16 === 0 || v % 22 === 0;
    if (mull) return step(MAT.metalDark, 0.45, x, y, 0);
    return step(GLASSC || MAT.glass, 0.35 + ((u + (40 - v % 40)) % 40 < 8 ? 0.35 : 0) + (big - 0.5) * 0.2, x, y, 0.4);
  }
  if (PANELS) {   // (spec.panels: pale precast panels, clean, a joint every 48 px and at each floor - a hospital's wall)
    const R = WALLC || MAT.concrete, joint = u % 48 === 0 || v % FLOOR === 0;
    return step(R, joint ? 0.48 : 0.74 + (big - 0.5) * 0.08 - (h < 0.03 ? 0.06 : 0), x, y, 0.25);
  }
  const R = WALLC ? WALLC : style === 'diner' ? MAT.diner : style === 'purple' ? MAT.stuccoPurple : style === 'peach' ? MAT.stuccoPeach : style === 'teal' ? MAT.stuccoTeal : style === 'concrete' ? MAT.concrete : MAT.stucco;
  let t = 0.55 + (big - 0.5) * 0.22 + (mid - 0.5) * 0.12 + (h > 0.95 ? 0.1 : 0) - (h < 0.03 ? 0.12 : 0);
  if (v < 6) t -= 0.12 * (1 - v / 6);
  return step(R, t, x, y, 0.7);
}

const GLASS_WARM = ramp('#4a4038', 6, 3);     // glass with a warm room behind it (glowOnly mode)
// A lit window after dark (the shared kit's "lit rooms in windows"; 11-27, the running game at night: every lit sash a
// flat pale pane - the room's light was laid over the curtains, the blinds, the cat on the sill and the frame's own bar
// alike, and bloomed). ROOM_LOOK 'flat': that, as live. 'rooms': what is in the window shapes the light - the pane a
// calmer glow (ROOM.pane of it), cloth lets part by (curtains, blinds), a plant, a cat, a lamp's foot none (dark shapes
// against the room), the lamp's shade the brightest thing, paper on the glass a little. Three variants were shot for
// the owner 11-27 (A flat, B rooms at 0.4 of the live strength, C at 0.2); his pick of 11-28: B or C - B is in, the
// street as bright as it was.
let ROOM_LOOK = 'rooms';   // (the owner, 11-28 08:47: "For windows I think the B or C works fine" - B: ROOM below)
export function roomLook(v) { if (v === 'flat' || v === 'rooms') ROOM_LOOK = v; return ROOM_LOOK; }   // (set only by the tests and the variant shots)
export const ROOM = { pane: 0.4, cloth: 0.2, solid: 0, lamp: 1.5, paper: 0.14 };
// a sash window: frame, two panes with a reflection streak (or warm light when lit), a curtain
function sash(G, x0, y0, w, h, lit, seed, opt = {}) {
  const fr = opt.frame || MAT.metalDark, warm = !opt.sober && hash(x0, y0, seed) > 0.22;
  const curtain = hash(x0, y0, seed + 3), thing = hash(x0, y0, seed + 9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    if (!G.inside(X, Y)) continue;
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1, mid = y === (h >> 1);
    if (edge || mid) { setC(G, X, Y, step(fr, (x === 0 || y === 0) ? 0.2 : 0.55, X, Y, 0)); continue; }
    const streak = ((x + (h - y)) % 9) < 2;
    let c, e = null, ek = 1;   // (e: the room's light through this pixel; ek: how much of it what is in the window lets by)
    if (lit && GLOW_ONLY) {
      c = step(warm ? GLASS_WARM : MAT.glassDark, 0.34 + (streak ? 0.38 : 0) + (y < 3 ? 0.14 : 0), X, Y, 0.4);
      e = warm ? [255, 196, 118, 114 + (y / h) * 66] : [176, 212, 244, 114 + (y / h) * 66];
    } else if (lit) {
      c = step(warm ? ramp('#d8964e', 5, 2) : ramp('#5a8ec0', 5, 2), 0.45 + (y / h) * 0.35 + (streak ? 0.15 : 0), X, Y, 0.6);
      e = warm ? [255, 200, 120, 90 + (y / h) * 60] : [150, 210, 255, 90 + (y / h) * 60];
    } else c = step(MAT.glassDark, 0.3 + (streak ? 0.45 : 0) + (y < 3 ? 0.18 : 0), X, Y, 0.4);
    // curtains drawn to one side (or both: open in the middle)
    if (opt.sober) { if (thing < 0.4 && y < h * 0.4 && y % 3) { c = step(ramp('#e8e2d2', 5, 2), lit ? 0.8 : 0.5, X, Y, 0.3); ek = ROOM.cloth; } }   // (a hospital's: blinds or nothing)
    else if (curtain > 0.5 && (curtain > 0.93 ? x < 3 || x > w - 4 : curtain > 0.75 ? x < 3 : x > w - 4)) { c = step(curtain > 0.85 ? ramp('#c86a6a', 5, 2) : ramp('#e0d8c8', 5, 2), lit ? 0.75 : 0.45, X, Y, 0.3); ek = ROOM.cloth; if (e && ROOM_LOOK === 'rooms' && curtain > 0.85) e = [255, 150, 130, e[3]]; }
    // what's in the window (facadedress.js has the rest of the dressing): blinds half down, a plant, a cat on the sill,
    // a lamp, a flag or a poster stuck to the glass
    else if (thing < 0.14 && y < h * 0.45 && y % 3) { c = step(ramp('#e8e2d2', 5, 2), lit ? 0.8 : 0.5, X, Y, 0.3); ek = ROOM.cloth; }
    else if (thing < 0.24 && y > h - 7 && Math.abs(x - w / 2) < (y > h - 3 ? 2 : 3 + (x & 1))) { c = y > h - 3 ? MAT.terracotta[3] : MAT.leaf[2 + ((x + y) & 3)]; ek = ROOM.solid; }
    else if (thing < 0.31 && y > h - 7 && x > 1 && x < 7 && !(y === h - 7 && (x === 3 || x === 4)) && !(y < h - 4 && x > 5)) { c = [30, 26, 30]; ek = ROOM.solid; }
    else if (thing < 0.38 && x > w - 7 && x < w - 2 && (y > h - 4 || (y > h - 10 && y < h - 6))) { c = y > h - 4 ? [60, 50, 44] : [250, 220, 160]; ek = y > h - 4 ? ROOM.solid : ROOM.lamp; }
    else if (thing < 0.44 && y > 2 && y < 8 && x > 1 && x < 9) { c = thing < 0.41 ? [[200, 50, 50], [240, 240, 236], [50, 80, 160]][Math.floor((y - 3) / 2) % 3] : [226, 190, 80]; ek = ROOM.paper; }
    setC(G, X, Y, c);
    if (e) glow(G, X, Y, ROOM_LOOK === 'rooms' ? [e[0], e[1], e[2], Math.min(255, e[3] * (ek === 1 ? ROOM.pane : ek))] : e);
    G.flag[Y * G.w + X] |= F_GLASS;
  }
  // stone lintel and sill (they face up: the sill catches light)
  for (let x = -2; x < w + 2; x++) {
    if (!opt.noLintel) for (let k = 0; k < 3; k++) { setC(G, x0 + x, y0 - 3 + k, step(MAT.stone, 0.75 - k * 0.18, x0 + x, k, 0.3)); }
    setC(G, x0 + x, y0 + h, step(MAT.stone, 0.9, x0 + x, 0, 0)); setN(G, x0 + x, y0 + h, [0, 0.5, 0.86]);
    setC(G, x0 + x, y0 + h + 1, MAT.stone[1]);
  }
}
// a plain stone lintel over an opening (a three-light window's: one across all three)
function lintel(G, x0, y0, w) { for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) setC(G, x0 + x, y0 + k, step(MAT.stone, 0.75 - k * 0.18, x0 + x, k, 0.3)); }
// a round-headed window's arch over its sash: the fanlight (glass, lit with the room) under a ring of voussoirs - brick
// headers in a brick wall, stone in any other
function archHead(G, x0, y0, w, style, lit, night) {
  const r = w / 2, cx = x0 + r, R = style === 'brick' ? (BRICKC || MAT.brick) : MAT.stone;
  for (let y = -Math.ceil(r) - 3; y <= 0; y++) for (let x = -3; x < w + 3; x++) {
    const X = x0 + x, Y = y0 + y, d = Math.hypot(X + 0.5 - cx, y + 0.5);
    if (d > r + 2.6) continue;
    if (d > r) { setC(G, X, Y, step(R, 0.32 + (Math.floor(Math.atan2(y, X + 0.5 - cx) * 4) & 1 ? 0.18 : 0), X, Y, 0.3)); if (y < -r) setN(G, X, Y, [0, 0.45, 0.89]); continue; }
    if (d > r - 1.2 || y === 0) { setC(G, X, Y, MAT.metalDark[2]); continue; }
    const rib = Math.abs(X + 0.5 - cx) < 0.6;
    setC(G, X, Y, rib ? MAT.metalDark[2] : lit ? [236, 190, 120] : step(MAT.glassDark, 0.42 + ((X + y) % 6 < 2 ? 0.3 : 0), X, Y, 0.4));
    if (lit) G.glow(X, Y, [255, 200, 130, 90 + night * 60]);
    G.flag[Y * G.w + X] |= F_GLASS;
  }
}
// a factory loft's window: a steel frame of small panes, a hopper open now and then
function loftWin(G, x0, y0, w, h, lit, seed) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    if (!G.inside(X, Y)) continue;
    const bar = x === 0 || y === 0 || x === w - 1 || y === h - 1 || x % 8 === 0 || y % 7 === 0;
    if (bar) { setC(G, X, Y, step(MAT.metalDark, x === 0 || y === 0 ? 0.25 : 0.5, X, Y, 0)); continue; }
    const pane = hash(Math.floor(x / 8), Math.floor(y / 7), seed), streak = ((x + (h - y)) % 11) < 2;
    let c = lit ? step(ramp('#d8964e', 5, 2), 0.5 + (y / h) * 0.3, X, Y, 0.5) : step(MAT.glassDark, 0.28 + (streak ? 0.4 : 0) + (pane > 0.86 ? 0.25 : 0), X, Y, 0.4);
    if (!lit && pane < 0.06) c = [36, 32, 34];   // (a hopper tipped open)
    setC(G, X, Y, c);
    if (lit) G.glow(X, Y, [255, 196, 120, 100]);
    G.flag[Y * G.w + X] |= F_GLASS;
  }
  for (let x = -2; x < w + 2; x++) { setC(G, x0 + x, y0 + h, step(MAT.concrete, 0.8, x0 + x, 0, 0)); setC(G, x0 + x, y0 + h + 1, MAT.concrete[1]); }
}
// A ward window (spec.win 'ward': a hospital's or a clinic's upper floors - the owner, 11-22: "It looks like an apartment
// building from the outside"; the concept SC2-D): a wide three-light window in a slim pale metal frame with a transom,
// blinds part down in some lights, no stone lintel, no flower box, no curtain - and after dark the cool even light of
// a ward, calm enough that the frame still reads.
// (a ward's light [top of a light, its foot, through a blind] of 255: three channels high bloom to white at half a
// sash's strength - 78-104 was a row of white blobs in the running game at night, 11-28)
const WARD_GLOW = [14, 20, 8];
const WARD_GLASS = ramp('#3d5560', 6, 3), WARD_LIT = ramp('#c9dde2', 5, 2), WARD_FRAME = ramp('#d6dadc', 5, 2), WARD_BLIND = ramp('#eef0ea', 5, 2);
function wardWin(G, x0, y0, w, h, lit, seed) {
  const pw = (w - 1) / 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    if (!G.inside(X, Y)) continue;
    const pane = Math.min(2, Math.floor(x / pw)), px = x - Math.round(pane * pw);
    const bar = x === 0 || y === 0 || x >= w - 1 || y === h - 1 || px === 0 || y === 6;
    if (bar) { setC(G, X, Y, step(WARD_FRAME, x === 0 || y === 0 ? 0.35 : 0.7, X, Y, 0)); continue; }
    const drop = hash(pane, seed, 5) < 0.5 ? Math.round(h * (0.3 + hash(pane, seed, 6) * 0.4)) : 0, blind = y < drop && y % 2 === 1;
    const streak = ((x + (h - y)) % 11) < 2;
    let c;
    if (blind) c = step(WARD_BLIND, lit ? 0.8 : 0.5, X, Y, 0.2);
    else if (lit && !GLOW_ONLY) c = step(WARD_LIT, 0.5 + (y / h) * 0.3, X, Y, 0.4);
    else c = step(WARD_GLASS, 0.44 + (streak ? 0.32 : 0) + (y < 3 ? 0.1 : 0), X, Y, 0.4);
    setC(G, X, Y, c);
    if (lit) glow(G, X, Y, [190, 222, 236, blind ? WARD_GLOW[2] : WARD_GLOW[0] + (y / h) * (WARD_GLOW[1] - WARD_GLOW[0])]);
    G.flag[Y * G.w + X] |= F_GLASS;
  }
  for (let x = -1; x < w + 1; x++) { setC(G, x0 + x, y0 + h, step(WARD_FRAME, 0.85, x0 + x, 0, 0)); setN(G, x0 + x, y0 + h, [0, 0.5, 0.86]); }
}
// A glazed stair tower up a hospital's front (spec.stair { x, w }; SC2-D: the emblem stands on it): a strip of glass
// from over the ground floor to the parapet, landings showing as bars, softly lit after dark.
function stairTower(G, x0, w, fy, v0, v1, night, seed) {
  for (let v = v0; v < v1; v++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = fy(v);
    if (!G.inside(X, Y)) continue;
    const edge = x === 0 || x === w - 1 || v === v0 || v === v1 - 1, mull = x === (w >> 1), landing = (v - v0) % 20 === 19;
    if (edge || mull || landing) { setC(G, X, Y, step(WARD_FRAME, edge ? 0.4 : 0.62, X, Y, 0)); continue; }
    const streak = ((x + v) % 13) < 2, flight = ((v - v0) % 20) < 2 + (x * 16 / w) && ((v - v0) % 20) > (x * 16 / w) - 2;   // (the stair's flights behind the glass)
    setC(G, X, Y, flight ? step(WARD_FRAME, 0.3, X, Y, 0.2) : step(WARD_GLASS, 0.34 + (streak ? 0.36 : 0), X, Y, 0.4));
    if (night > 0 && !flight) glow(G, X, Y, [190, 222, 236, 16 + night * 16]);
    G.flag[Y * G.w + X] |= F_GLASS;
  }
}
// an oriel up the middle of the upper floors: a painted bay standing out from the wall - three windows a floor (its
// sides in shade), panels under them, its own cornice and a lead cap
function oriel(G, x0, w, fy, gH, floors, night, seed, style) {
  const Pn = style === 'brick' ? ramp(hash(seed, 3, 9) < 0.5 ? '#d8cfbc' : '#3a4a5a', 6, 3) : ramp(hash(seed, 3, 9) < 0.5 ? '#efe6d2' : '#5a6a52', 6, 3);
  const top = gH + (floors - 1) * FLOOR + 4, bot = gH + 6, side = Math.round(w * 0.2);
  for (let v = bot; v < top; v++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = fy(v), sh = x < side ? 0.3 : x >= w - side ? 0.18 : 0.62, e = x === side || x === w - side - 1;
    setC(G, X, Y, step(Pn, sh + (e ? 0.2 : 0), X, Y, 0.3));
    setN(G, X, Y, x < side ? [-0.6, 0, 0.8] : x >= w - side ? [0.6, 0, 0.8] : [0, 0, 1]);
  }
  for (let f = 1; f < floors; f++) {
    const base = gH + (f - 1) * FLOOR, wh = 28, py = fy(base + 12 + wh), lit = hash(f, 7, seed + 17) < night * 0.75;
    sash(G, x0 + side + 3, py, w - 2 * side - 6, wh, lit, seed + f * 11, { noLintel: true });
    for (const sx of [2, w - side + 1]) sash(G, x0 + sx, py + 2, side - 3, wh - 4, lit && hash(f, sx, seed) < 0.6, seed + f * 13 + sx, { noLintel: true });
    for (let x = 1; x < w - 1; x++) for (let k = 0; k < 2; k++) setC(G, x0 + x, fy(base + 8 - k * 4), step(Pn, 0.82 - k * 0.3, x0 + x, k, 0.2));   // the panel rails
  }
  // its cornice and the lead cap over it
  for (let x = -2; x < w + 2; x++) for (let k = 0; k < 6; k++) { setC(G, x0 + x, fy(top + k), k < 3 ? step(Pn, 0.9 - k * 0.15, x0 + x, k, 0.2) : step(MAT.metal, 0.4 + (k - 3) * 0.12, x0 + x, k, 0.2)); if (k >= 3) setN(G, x0 + x, fy(top + k), [0, 0.5, 0.86]); }
  // its shadow on the wall beside it (the light from the west: on the east side)
  for (let v = bot; v < top + 4; v++) for (let k = 0; k < 3; k++) { const X = x0 + w + k, Y = fy(v); if (!G.inside(X, Y)) continue; const j = (Y * G.w + X) * 4; G.col[j] *= 0.72 + k * 0.08; G.col[j + 1] *= 0.72 + k * 0.08; G.col[j + 2] *= 0.74 + k * 0.08; }
}
// the cornice's character (spec.cornice): 'bracket' corbels under the band, 'dentil' a row of teeth, 'step' a raised
// panel in the middle of the parapet (spec.date: the year on its datestone), 'plain' as it is
function corniceDress(G, spec, w, d, H, cornice, fy) {
  const k = spec.cornice, S = MAT.stone;
  if (k === 'bracket') for (let x = 6; x < w - 6; x += 16) for (let v = H - cornice - 7; v < H - cornice; v++) for (let q = 0; q < 4; q++) { const t = v - (H - cornice - 7); if (q < 4 - Math.floor((7 - t) / 3)) setC(G, x + q, fy(v), step(S, 0.7 - q * 0.12 - (q === 3 ? 0.2 : 0), x + q, v, 0.2)); }
  else if (k === 'dentil') for (let x = 2; x < w - 2; x++) for (let v = H - cornice - 4; v < H - cornice; v++) setC(G, x, fy(v), x % 6 < 3 ? step(S, 0.8, x, v, 0.2) : step(S, 0.35, x, v, 0.2));
  else if (k === 'step') {
    const sw = Math.max(40, Math.round(w * 0.32)), x0 = Math.round(w / 2 - sw / 2), sh = 12;
    for (let v = H; v < H + sh; v++) for (let x = x0; x < x0 + sw; x++) {
      const Y = fy(v), top = v >= H + sh - 3;
      const c = top ? step(S, v === H + sh - 1 ? 0.88 : 0.6, x, v, 0.2) : wallColor(spec.style || 'stucco', x, v, spec.seed || 1, x, Y);
      setC(G, x, Y, c); setN(G, x, Y, top ? [0, 0.45, 0.89] : [0, 0, 1]);
    }
    if (spec.date) { const t = String(spec.date).slice(0, 4), tw = textWidth(t, { sx: 1, gap: 1 }), px = Math.round(w / 2 - tw / 2) - 3; for (let y = 0; y < 9; y++) for (let x = 0; x < tw + 6; x++) setC(G, px + x, fy(H + 1) - y, (x === 0 || y === 0 || x === tw + 5 || y === 8) ? S[2] : S[4]); drawText((qx, qy) => setC(G, qx, qy, S[1]), t, px + 3, fy(H + 1) - 7, { sx: 1, gap: 1 }); }
  }
}
// scaffolding up the front (spec.scaffold: a building having its brickwork repointed - the skip and the van are the
// plan's props): steel standards and ledgers, a deck of boards at each lift, a brace, debris netting over the top lift
function scaffold(G, w, d, H, gH, floors, seed) {
  const yG = d + H, top = Math.min(H - 4, gH + (floors - 1) * FLOOR + 30), bays = Math.max(1, Math.round((w - 8) / 44)), bw = (w - 8) / bays;
  const tube = (X, Y, t) => setC(G, X, Y, step(MAT.metal, 0.35 + t * 0.4, X, Y, 0.2));
  for (let i = 0; i <= bays; i++) { const X = Math.round(4 + i * bw); for (let v = 0; v < top; v++) { tube(X, yG - v, 0.8); tube(X + 1, yG - v, 0.2); } }
  for (let lift = gH; lift < top; lift += FLOOR) {
    for (let x = 2; x < w - 2; x++) {
      tube(x, yG - lift - 30, 0.7);                                                                              // the guard rail
      for (let k = 0; k < 3; k++) setC(G, x, yG - lift + k, step(MAT.woodDark, 0.7 - k * 0.2 + (hash(Math.floor(x / 12), lift, seed) - 0.5) * 0.2, x, k, 0.3));   // the boards
      setC(G, x, yG - lift - 1, step(MAT.woodDark, 0.85, x, 0, 0)); setN(G, x, yG - lift - 1, [0, 0.6, 0.8]);
    }
  }
  // a brace across the first bay, the netting over the top lift
  for (let t = 0; t < 1; t += 1 / (bw * 2)) { const X = Math.round(4 + t * bw), Y = Math.round(yG - gH - t * FLOOR); tube(X, Y, 0.6); }
  const nt = Math.max(gH, top - FLOOR);
  for (let v = nt; v < top; v++) for (let x = 2; x < w - 2; x++) if ((x + v) % 3 !== 0) { const Y = yG - v, j = (Y * G.w + x) * 4; if (!G.inside(x, Y)) continue; G.col[j] = G.col[j] * 0.35 + 40; G.col[j + 1] = G.col[j + 1] * 0.35 + 92; G.col[j + 2] = G.col[j + 2] * 0.35 + 64; }
}
function windowBox(G, x0, y0, w, seed) {
  for (let x = -1; x <= w; x++) for (let k = 0; k < 6; k++) {
    const X = x0 + x, Y = y0 + k;
    if (k < 3) { const fl = hash(X, k, seed); if (fl > 0.3) setC(G, X, Y - 1, fl > 0.85 ? [226, 80, 110] : fl > 0.7 ? [240, 200, 70] : MAT.leaf[3 + (fl > 0.5 ? 1 : 0)]); }
    else setC(G, X, Y, step(MAT.woodDark, 0.55 - (k - 3) * 0.12, X, Y, 0.3));
  }
}
function balconyRail(G, x0, yb, len, seed) {
  for (let x = 0; x < len; x++) {
    for (let k = 0; k < 3; k++) setC(G, x0 + x, yb - k, k === 0 ? MAT.stone[1] : MAT.stone[k === 1 ? 3 : 4]);   // slab edge
    setC(G, x0 + x, yb - 12, MAT.metalDark[3]); setC(G, x0 + x, yb - 11, MAT.metalDark[1]);
    if (x % 3 === 0) for (let k = 3; k < 11; k++) setC(G, x0 + x, yb - k, MAT.metalDark[1]);
  }
  if (hash(x0, yb, seed) > 0.4) for (let k = 0; k < 18; k++) { const lx = x0 + 3 + Math.floor(hash(k, 1, seed) * (len - 6)), ly = yb - 4 - Math.floor(hash(k, 2, seed) * 9); setC(G, lx, ly, MAT.leaf[2 + (k % 4)]); }
}
function acBox(G, x0, y0) { for (let y = 0; y < 9; y++) for (let x = 0; x < 13; x++) setC(G, x0 + x, y0 + y, y === 0 ? MAT.metal[5] : x === 12 || y === 8 ? MAT.metal[1] : (y > 2 && x > 1 && x < 11 && y % 2 === 0) ? MAT.metal[2] : MAT.metal[3]); }

export function makeBuilding(spec) {
  const { w, d } = spec, seed = spec.seed || 1, style = spec.style || 'stucco';
  WALLC = spec.wallColor ? ramp(spec.wallColor, 6, 3) : null;
  GLASSC = spec.glassTint ? ramp(spec.glassTint, 6, 3, { light: 0.65 }) : null;
  BRICKC = spec.brickTone ? ramp(spec.brickTone, 6, 3, { dark: 0.55 }) : null;
  GLOW_ONLY = !!spec.glowOnly;
  PANELS = !!spec.panels;
  const floors = spec.floors || 1, gH = (spec.groundH ?? (spec.shop ? SHOP_FLOOR : FLOOR)) + signLift(spec), cornice = style === 'brick' ? 10 : 6;
  const H = buildingH(spec);
  const G = new GBuf(w, d + H);
  G.ax = 0; G.ay = d + H;
  const night = spec.night || 0;
  // ---- roof
  if (spec.roofMat && spec.roof !== 'tile' && !spec.pitch) roofDeck(G, spec, w, d, H, seed, style);
  else if (spec.roof === 'tile') {
    for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
      const row = Math.floor(y / 5), cx = (x + (row & 1) * 3) % 7;
      G.put(x, y, step(MAT.terracotta, 0.62 - (y % 5) * 0.08 + (cx === 0 ? -0.25 : cx === 1 ? 0.1 : 0) + (vnoise(x, y, 9, seed) - 0.5) * 0.15, x, y, 0.4), [0, 0.35, 0.94], H, null, 0);
    }
  } else {
    for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
      const rimW = 4, rim = x < rimW || y < rimW || x >= w - rimW || y >= d - rimW;
      let c;
      if (rim) {
        const top = x === 0 || y === 0 || x === w - 1 || y === d - 1;
        const lit = (x < rimW || y < rimW) && !(x >= w - rimW || y >= d - rimW);
        c = step(MAT.stone, top ? 0.85 : lit ? 0.6 : 0.42, x, y, 0.3);
        G.put(x, y, c, UP, H, null, 0);
      } else {
        const g = vnoise(x, y, 18, seed + 4), hh = hash(x, y, seed + 2);
        let t = 0.55 + (g - 0.5) * 0.25 + (hh > 0.93 ? 0.15 : 0) - (hh < 0.05 ? 0.15 : 0);
        if (spec.roof === 'terrace') { const pl = x % 6; t = 0.55 + (hash(Math.floor(x / 6), Math.floor(y / 30), seed) - 0.5) * 0.25 + (pl === 0 ? -0.3 : 0); c = step(MAT.woodDock, t, x, y, 0.5); }
        else {
          if ((x - rimW) % 24 === 0 || (y - rimW) % 30 === 0) t -= 0.12;                  // membrane seams
          if (vnoise(x, y, 11, seed + 9) > 0.78) t -= 0.14;                                  // water stains
          c = step(MAT.roofTar, t, x, y, 0.7);
        }
        // the parapet shades the roof on its north and west sides
        if (x < rimW + 4 || y < rimW + 4) c = c.map((v) => v * 0.84);
        G.put(x, y, c, UP, H - 3, null, 0);
      }
    }
  }
  // ---- south face
  const NB = noiseField(w, H + 1, 30, 30, seed), NM = noiseField(w, H + 1, 8, 8, seed + 1);
  for (let r = 0; r < H; r++) for (let x = 0; x < w; x++) {
    const y = d + r, v = H - r;
    G.put(x, y, wallColor(style, x, v, seed, x, y, NB[v * w + x], NM[v * w + x]), S_N, v, null, 0);
    // office towers: some panes lit after dark (glowOnly: whole office floors lit, a few late panes elsewhere)
    if (style === 'glass' && night > 0 && v > gH && x % 16 && v % 22) {
      const fl = Math.floor(v / 22), pane = x >> 4, j = (y * G.w + x) * 4;
      if (GLOW_ONLY) {
        const on = hash(fl, 3, seed + 5) < night * 0.22 ? hash(pane, fl, seed + 6) < 0.7 : hash(pane, fl, seed + 7) < night * 0.07;
        if (on) { const k = v % 22 < 4 ? 0.8 : 1; G.col[j] = G.col[j] * 0.66 + 32 * k; G.col[j + 1] = G.col[j + 1] * 0.66 + 25 * k; G.col[j + 2] = G.col[j + 2] * 0.62 + 12 * k; G.glow(x, y, [255, 210, 148, 54 + night * 30]); }
      } else if (hash(pane, fl, seed + 5) < night * night * 0.45) { G.col[j] = 236; G.col[j + 1] = 206; G.col[j + 2] = 140; G.glow(x, y, [255, 214, 150, 70 + night * 60]); }
    }
  }
  const fy = (v) => d + H - v;                                      // facade height -> sprite row
  let shopAt = null;                                                // (the shopfront's sign band: painted over the grime)
  // cornice: a projecting band at the top (dentils on brick)
  for (let k = 0; k < cornice; k++) for (let x = 0; x < w; x++) {
    const v = H - k, Y = fy(v);
    let c;
    if (style === 'brick') { const BD = BRICKC ? [BRICKC[0], BRICKC[1], BRICKC[1], BRICKC[2]] : MAT.brickDark; c = k < 2 ? MAT.stone[k ? 2 : 4] : k < 4 ? BD[3] : (k < 7 && x % 4 < 2) ? MAT.stone[3] : BD[1]; }
    else if (style === 'diner') c = k < 2 ? MAT.chrome[3] : MAT.dinerRed[3 - (k > 3 ? 1 : 0)];
    else if (style === 'adobe') c = step(WALLC || MAT.stucco, 0.66 - k * 0.04 + (k < 2 ? 0.1 : 0), x, k, 0.4);   // (the parapet's rounded lip, in the wall's own render)
    else c = step(MAT.stone, 0.75 - k * 0.1, x, k, 0.3);
    setC(G, x, Y, c);
    if (k < 2) setN(G, x, Y, [0, 0.4, 0.92]);
  }
  if (spec.cornice) corniceDress(G, spec, w, d, H, cornice, fy);
  // the vigas: the roof beams' ends out through the wall under the parapet (an adobe's, spec.vigas)
  if (spec.vigas) for (let x = 9; x + 4 < w - 6; x += 18) for (let k = 0; k < 4; k++) for (let q = 0; q < 4; q++) { const Y = fy(H - cornice - (spec.parapet || 0) + 2 - k); setC(G, x + q, Y, step(MAT.woodDark, 0.62 - k * 0.1 - q * 0.07, x + q, k, 0.3)); }
  // diner neon band along the top of the facade
  if (spec.trim) for (let x = 1; x < w - 1; x++) for (const k of [cornice + 2, cornice + 4]) { const Y = fy(H - k); setC(G, x, Y, spec.trim.map((c) => Math.min(255, c * 0.7 + 80))); glow(G, x, Y, [...spec.trim, 120 + night * 135]); }
  // ---- upper floors. spec.win, the rhythm of the windows (World v3's handcrafted streets: no two neighbours alike):
  // 'even' (the default) evenly spaced sashes; 'pair' in pairs; 'triple' three-light windows; 'tall' taller and fewer;
  // 'arch' round-headed under brick arches; 'loft' wide steel-framed factory windows; 'bay' an oriel up the middle
  const WIN = spec.win || 'even';
  let bay = null;
  if (WIN === 'bay' && floors > 1 && w >= 110 && style !== 'glass') { const bw = w >= 220 ? 62 : 50; bay = [Math.round(w / 2 - bw / 2), bw]; }
  const WL = [];   // (the upper floors' windows, for the dressing: facadedress.js)
  for (let f = 1; f < floors && style !== 'glass' && !spec.motel; f++) {
    const base = gH + (f - 1) * FLOOR;
    let ww = style === 'brick' ? 18 : 16, wh = style === 'brick' ? 30 : 26, gap = style === 'brick' ? 20 : 22;
    if (WIN === 'tall') { wh += 6; gap += 12; } else if (WIN === 'loft') { ww = 38; wh = 32; gap = 14; } else if (WIN === 'arch') { wh -= 4; gap += 4; }
    const L = [];   // the floor's windows: [x, w]
    if (WIN === 'pair') {
      const pw = 2 * ww + 4, pg = 30, n = Math.max(1, Math.floor((w - 16 + pg) / (pw + pg))), x0 = Math.floor((w - (n * pw + (n - 1) * pg)) / 2);
      for (let i = 0; i < n; i++) { L.push([x0 + i * (pw + pg), ww]); L.push([x0 + i * (pw + pg) + ww + 4, ww]); }
    } else if (WIN === 'ward') {
      const tw = 46, tg = 12, n = Math.max(1, Math.floor((w - 16 + tg) / (tw + tg))), x0 = Math.floor((w - (n * tw + (n - 1) * tg)) / 2);
      for (let i = 0; i < n; i++) L.push([x0 + i * (tw + tg), tw]);
      wh = 24;
    } else if (WIN === 'triple') {
      const tw = 40, tg = 26, n = Math.max(1, Math.floor((w - 16 + tg) / (tw + tg))), x0 = Math.floor((w - (n * tw + (n - 1) * tg)) / 2);
      for (let i = 0; i < n; i++) L.push([x0 + i * (tw + tg), tw]);
    } else {
      const n = Math.max(1, Math.floor((w - 16) / (ww + gap))), x0 = Math.floor((w - (n * ww + (n - 1) * gap)) / 2);
      for (let i = 0; i < n; i++) L.push([x0 + i * (ww + gap), ww]);
    }
    if (WIN === 'ward' && L.length > 1) {   // (the row tied into one ribbon: a head and a sill line from the first light to the last)
      const xa = spec.stair ? Math.max(L[0][0], spec.stair.x + spec.stair.w + 6) : L[0][0], xb = L[L.length - 1][0] + L[L.length - 1][1], py = fy(base + 12 + wh);
      for (let x = xa - 2; x < xb + 2; x++) { setC(G, x, py - 1, step(WARD_FRAME, 0.3, x, 0, 0)); setC(G, x, py + wh, step(WARD_FRAME, 0.85, x, 0, 0)); setC(G, x, py + wh + 1, step(WARD_FRAME, 0.3, x, 1, 0)); }
    }
    L.forEach(([px, pw], i) => {
      if (bay && px + pw > bay[0] - 4 && px < bay[0] + bay[1] + 4) return;   // (the oriel takes the middle)
      if (spec.stair && WIN === 'ward' && px + pw > spec.stair.x - 4 && px < spec.stair.x + spec.stair.w + 4) return;   // (the stair tower's strip)
      const py = fy(base + 12 + wh);
      const lit = hash(i, f, seed + 13) < night * 0.75 + (night > 0 ? 0.08 : 0);
      if (spec.boarded && hash(i, f, seed + 41) < spec.boarded) { boards(G, px, py, pw, wh, seed + i * 5 + f); return; }
      WL.push([px, py, pw, wh, f]);
      if (WIN === 'loft') loftWin(G, px, py, pw, wh, lit, seed + f * 7 + i);
      else if (WIN === 'ward') { wardWin(G, px, py, pw, wh, lit, seed + f * 7 + i); return; }
      else if (WIN === 'triple') { for (let k = 0; k < 3; k++) sash(G, px + k * 13 + (k ? 1 : 0), py, 13 + (k === 1 ? 0 : 0), wh, lit, seed + f * 7 + i * 3 + k, { noLintel: k > 0 }); lintel(G, px - 2, py - 3, pw + 4); }
      else sash(G, px, py, pw, wh, lit, seed + f * 7 + i, WIN === 'arch' || style === 'adobe' ? { noLintel: true, ...(style === 'adobe' ? { frame: MAT.woodDark } : {}) } : spec.sober ? { sober: true } : undefined);
      if (style === 'adobe') for (let x = -2; x < pw + 2; x++) for (let k = 0; k < 3; k++) setC(G, px + x, py - 3 + k, step(MAT.woodDark, 0.6 - k * 0.15, px + x, k, 0.3));   // (a timber lintel)
      if (WIN === 'arch') archHead(G, px, py, pw, style, lit, night);
      if (spec.sober) return;   // (a hospital in a district's own stone or brick: its windows plain - no shutters, boxes or AC units)
      if (spec.shutters && WIN !== 'loft' && WIN !== 'triple') shutters(G, px, py, pw, wh, spec.shutters);
      if (spec.balconies) balconyRail(G, px - 6, py + wh + 3, pw + 12, seed + i * 3 + f);
      else if (WIN !== 'loft' && hash(i, f, seed + 21) > 0.62) windowBox(G, px, py + wh + 2, pw, seed + i);
      else if (hash(i, f, seed + 23) > 0.82) acBox(G, px + 1, py + wh - 8);
    });
  }
  if (bay) oriel(G, bay[0], bay[1], fy, gH, floors, night, seed, style);
  if (spec.stair && WIN === 'ward' && floors > 1 && style !== 'glass') stairTower(G, spec.stair.x, spec.stair.w, fy, gH + 4, H - cornice - (spec.parapet || 0) - 2, night, seed);
  // stone band over the ground floor
  if (style === 'brick' && floors > 1 && gH > 0) for (let k = 0; k < 4; k++) for (let x = 0; x < w; x++) setC(G, x, fy(gH + 2 - k), step(MAT.stone, 0.8 - k * 0.15, x, k, 0.3));
  // ---- ground floor
  if (spec.blank) { /* a plain wall: no doors or windows */ }
  else if (spec.motel) motelFront(G, w, gH, floors, spec, seed, night, fy);
  else if (spec.shop) shopAt = storefront(G, w, d, H, gH, spec, seed, night, fy);
  else if (spec.doors) {
    for (const dd of spec.doors) {
      const dh = dd.h || (dd.kind === 'garage' || dd.kind === 'roller' ? 48 : 46);
      if (dd.kind === 'garage' || dd.kind === 'roller') bigDoor(G, dd.x, fy(dh), dd.w, dh, dd.kind, dd.open, night);
      else if (dd.live) liveDoor(G, dd.x, fy(dh), dd.w || 18, dh, dd.live, night, dd.c | 0);
      else door(G, dd.x, fy(dh), dd.w || 18, dh, !!dd.open, night, seed);
    }
    for (const wx of spec.windows || []) {
      if (spec.boarded && hash(wx, 7, seed) < spec.boarded) { boards(G, wx, fy(42), 16, 24, seed + wx); continue; }
      if (WIN === 'ward') { wardWin(G, wx - 4, fy(44), 24, 28, hash(wx, 0, seed) < night * 0.85, seed + wx); continue; }   // (the lobby's glazing)
      sash(G, wx, fy(42), 16, 24, hash(wx, 0, seed) < night * 0.6, seed + wx);
      if (spec.shutters) shutters(G, wx, fy(42), 16, 24, spec.shutters);
    }
    if (spec.porchLight) for (const dd of spec.doors) if (dd.kind !== 'garage' && dd.kind !== 'roller') { const lx = dd.x + (dd.w || 18) + 3, ly = fy(36); for (let k = 0; k < 4; k++) for (let q = 0; q < 3; q++) { setC(G, lx + q, ly + k, k === 0 ? MAT.metalDark[1] : [250, 226, 160]); if (k) glow(G, lx + q, ly + k, [255, 210, 140, 120 + night * 135]); } }
  } else {
    const dx = Math.floor(w * 0.22);
    door(G, dx, fy(46), 18, 46, false, night, seed, true);
    for (let k = 0; k < 3; k++) for (let x = -3; x < 21; x++) setC(G, dx + x, fy(3 - k), step(MAT.stone, 0.7 - k * 0.15, x, k, 0.3));   // stoop
    sash(G, w - 34, fy(40), 16, 22, hash(0, 0, seed) < night * 0.6, seed + 3);
    sash(G, Math.floor(w * 0.52), fy(40), 16, 22, hash(1, 0, seed) < night * 0.6, seed + 4);
  }
  if (spec.grime) grime(G, w, d, H, spec.grime, seed);
  if (spec.fireEscape) fireEscape(G, spec.fireEscape, d + H, gH, floors, seed);
  if (spec.scaffold) scaffold(G, w, d, H, gH, floors, seed);
  if (spec.graffiti) for (let i = 0; i < spec.graffiti; i++) tag(G, Math.floor(hash(i, 1, seed + 61) * Math.max(1, w - 60)) + 4, d + H - 10 - Math.floor(hash(i, 2, seed + 61) * 18), seed + i * 17, spec.tagText && i === 0 ? spec.tagText : null);
  if (spec.ivy) ivy(G, w, d, H, spec.ivy, seed);
  if (spec.mural) mural(G, spec.mural, d + H, seed);
  if (spec.dress) dressFacade(G, spec, WL, w, d, H, gH, fy, seed);
  // the shop's sign over the dirt, the ivy and the tags: the words stay clean and whole (signfont.js)
  if (spec.portico) portico(G, spec.portico, d, H, cornice);
  for (const a of spec.arches || []) arch(G, a, d + H, night, seed);
  if (spec.rose) rose(G, spec.rose.x, d + H - spec.rose.v, spec.rose.r || 14, night);
  // (a blade sign or a neon cup stands inside the wall's width: one past its end was cut off at the building's edge -
  // the owner, 11-23 "the cafe's half neon sign", 12-02 "still cut off on this building")
  for (const bl of spec.blades || []) blade(G, { ...bl, x: Math.max(4, Math.min(w - 22, bl.x)) }, d + H, night, H);
  if (spec.picSign && !(spec.shop && spec.shop.sign && spec.shop.sign.moved)) picSign(G, spec.picSign, d + H, night);   // (a picture sign hung out over the shop)
  if (spec.cross) medSign(G, spec.cross.x, spec.cross.top && spec.stair && WIN === 'ward' && floors > 1 ? fy(H - cornice - (spec.parapet || 0) - 6) : d + H - spec.cross.v, spec.cross.s || 22, night, spec.cross.k);   // (top: at the head of the stair tower)
  if (spec.neon) neonIcon(G, Math.max(0, Math.min(w - 28, spec.neon.x ?? Math.floor(w / 2) - 14)), d - 6 + (spec.neon.y || 0), spec.neon.icon || 'cup', spec.neon.col, night);
  // (the boards with words last: never cut by a cross, a cup, a blade - textClipped)
  // (a plaque where the shop's sign goes: up clear of it while there's room, else none)
  // (a sign moved up onto what stands in front of it - a false front, a porte-cochere, a canopy: statics.js - is not
  // painted again on the wall behind)
  const sgn = shopAt && spec.shop.sign && spec.shop.sign.text && !spec.shop.sign.moved ? spec.shop.sign : null;
  const sbox = sgn ? signBox(sgn, sgn.x ?? 4, shopAt.winTop - 2, sgn.w ?? w - 8) : null;
  for (const pq of spec.plaques || []) {
    if (!sbox || !pq || !pq.text) { plaque(G, pq, d + H, night); continue; }
    const r = plaqueBox(pq, w), top = d + H - r[3], bot = d + H - r[1];
    if (!(r[0] < sbox.x + sbox.w && sbox.x < r[2] && top < sbox.y + sbox.h + 2 && sbox.y - 2 < bot)) { plaque(G, pq, d + H, night); continue; }
    const v = d + H - sbox.y + 4, up = { ...pq, v };
    if (v + (r[3] - r[1]) <= H - cornice - 2) plaque(G, up, d + H, night);
  }
  if (sgn) signBoard(G, sgn, sgn.x ?? 4, shopAt.winTop - 2, sgn.w ?? w - 8, night);
  if (!spec.pitch) return G;
  // (a roof raised over the face adds rows above it: an even number, so the face's letters stay on the art grid)
  let R = pitched(G, spec, w, d, H, seed);
  if ((R.ay - G.ay) & 1) R = padTop(R);
  if (G.signBox) R.signBox = { ...G.signBox, y: G.signBox.y + R.ay - G.ay };
  if (G.openBox) R.openBox = { ...G.openBox, y: G.openBox.y + R.ay - G.ay };
  return R;
}
function padTop(G) {
  const O = new GBuf(G.w, G.h + 1);
  O.ax = G.ax; O.ay = G.ay + 1;
  O.col.set(G.col, G.w * 4); O.nrm.set(G.nrm, G.w * 4); O.emi.set(G.emi, G.w * 4); O.z.set(G.z, G.w); O.flag.set(G.flag, G.w);
  return O;
}

// ---- flat roof decks (spec.roofMat) ------------------------------------------------------------------
const DECK = { tar: ramp('#615c5c', 6, 3), gravel: ramp('#7c756c', 6, 3), membrane: ramp('#a29f99', 6, 3), metal: ramp('#7a838c', 6, 3),
  paver: ramp('#908376', 6, 3), deck: MAT.woodDock, green: ramp('#aca392', 6, 3), sedum: ramp('#4a4846', 6, 3), rubber: ramp('#4c494c', 6, 3), seats: ramp('#b02a2e', 6, 3), parking: ramp('#8c8984', 6, 3), adobe: ramp('#cbb595', 6, 3) };
// (a parking garage's top deck: the bays' paint, the parked cars' bodies, their glass - RS 13, 14-19, 20)
const BAYPAINT = ramp('#ecebe2', 5, 2), CARS = ['#c8342e', '#2a5aa8', '#ecebe6', '#34383f', '#a8acb4', '#2a7a4a'].map((c) => ramp(c, 6, 3)), CARGLASS = ramp('#2a3444', 5, 2);
const RUST = ramp('#8a5a3a', 6, 3), PAD = ramp('#b6b0a4', 6, 3);
const SEDUM = [ramp('#6e8e3a', 6, 3), ramp('#8e6c3a', 6, 3), ramp('#4a6e3c', 6, 3), ramp('#9a5c4c', 6, 3)];
const GPAVE = [ramp('#8e7258', 6, 3), ramp('#9a705c', 6, 3), ramp('#d870a0', 5, 2), ramp('#e8c848', 5, 2)];   // (a garden's decking, its clay pavers; sedum in flower)
// a stadium's stand (roofMat 'seats'): the club's seats (red, navy), the cantilever roof's sheeting and its white steel,
// the advertising boards along the front, the people sat here and there - skin, shirts - and the concrete of the steps
const STAND = [ramp('#b42a2e', 6, 3), ramp('#22345e', 6, 3), ramp('#c9ccd0', 6, 3), ramp('#eef0f0', 5, 2), ramp('#2a7a4a', 5, 2), ramp('#e8c040', 5, 2),
  ramp('#e2b48c', 5, 2), ramp('#8a5a3c', 5, 2), ramp('#c08a62', 5, 2), ramp('#3a6ab0', 5, 2), ramp('#ecebe6', 5, 2), ramp('#34363c', 5, 2), ramp('#b0aca4', 6, 3)];
// the parapet's coping: stone on brick and stone, metal on glass and sheds, the wall's own colour on render
function coping(style) {
  if (style === 'glass' || style === 'corrugated') return MAT.metal;
  if (style === 'concrete') return MAT.concrete;
  if (style === 'brick' || style === 'brickDark' || style === 'stone') return MAT.stone;
  return WALLC || MAT.stucco;
}
// The deck sits `lip` px below the parapet's top: rows y + lip of the sprite. Painter's order: the deck, then the
// north parapet's inner face (it faces the camera), then the coping all round (it covers the strip of deck
// hidden behind the south parapet); the south face drawn after covers the rest.
// vnoise (gbuf.js) over a whole w x h grid at once (x scale sx, y scale sy): the cell corners are hashed once
export function noiseField(w, h, sx, sy, seed) {
  const F = new Float32Array(w * h), cw = Math.floor((w - 1) / sx) + 2, chh = Math.floor((h - 1) / sy) + 2, C = new Float32Array(cw * chh);
  for (let j = 0; j < chh; j++) for (let i = 0; i < cw; i++) C[j * cw + i] = hash(i, j, seed);
  for (let y = 0; y < h; y++) {
    const fy = y / sy, iy = Math.floor(fy); let ty = fy - iy; ty = ty * ty * (3 - 2 * ty);
    const r0 = iy * cw, r1 = r0 + cw;
    for (let x = 0; x < w; x++) {
      const fx = x / sx, ix = Math.floor(fx); let tx = fx - ix; tx = tx * tx * (3 - 2 * tx);
      const a = C[r0 + ix], b = C[r0 + ix + 1], c = C[r1 + ix], d = C[r1 + ix + 1];
      F[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return F;
}
function roofDeck(G, spec, w, d, H, seed, style) {
  const mat = spec.roofMat, L = Math.max(0, spec.lip ?? 6), rw = Math.max(2, spec.rimW ?? 4), zD = H - L, C = coping(style);
  const rn = (i, k) => hash(i, k, seed + 313), iw = w - 2 * rw, id = d - 2 * rw;
  if (iw > 0 && id > 0) {
    // per deck pixel: a shade (T) and which ramp (RI: 0 the material, 1 rust, 2 walkway pads, 3 gravel, 4-7 sedum, 8 decking,
    // 9 clay pavers, 10-11 sedum flowers, 12 membrane)
    const RS = [DECK[mat] || DECK.tar, RUST, PAD, DECK.gravel, SEDUM[0], SEDUM[1], SEDUM[2], SEDUM[3], ...GPAVE, DECK.membrane, BAYPAINT, ...CARS, CARGLASS, ...STAND], DI = [mat === 'gravel' || mat === 'paver' || mat === 'green' ? 0.3 : 0.5, 0.5, 0.5, 0.3, 0.6, 0.6, 0.6, 0.6, 0.5, 0.35, 0.3, 0.3, 0.5, 0.2, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.2, ...STAND.map(() => 0.15)];
    // (ZO: a deck pixel's height over the deck - the stand's rows stepping up from the pitch, its roof over the back rows)
    const T = new Float32Array(iw * id), RI = new Uint8Array(iw * id), ZO = mat === 'seats' ? new Int8Array(iw * id) : null, F = (sx, sy, s) => noiseField(w, d, sx, sy, s);
    const each = (fn) => { for (let v = 0, i = 0; v < id; v++) for (let u = 0; u < iw; u++, i++) fn(u, v, i, u + rw, v + rw); };
    switch (mat) {
      case 'gravel': { const A = F(4, 4, seed + 5), B = F(40, 40, seed); each((u, v, i, x, y) => { const j = y * w + x, h1 = hash(x, y, seed + 2); T[i] = 0.5 + (A[j] - 0.5) * 0.2 + (h1 > 0.86 ? 0.12 : h1 < 0.1 ? -0.12 : 0) + (B[j] - 0.5) * 0.12; }); break; }   // (calm: the art pixel shows the stones)
      case 'adobe': { const A = F(26, 26, seed + 6), B = F(7, 7, seed + 7); each((u, v, i, x, y) => { const j = y * w + x; T[i] = 0.6 + (A[j] - 0.5) * 0.12 + (B[j] - 0.5) * 0.05; }); break; }   // (an adobe's earthen roof: packed and smoothed, softly mottled)
      case 'membrane': { const A = F(30, 30, seed + 4); each((u, v, i, x, y) => { const h1 = hash(x, y, seed + 2), s = u % 46; T[i] = 0.56 + (A[y * w + x] - 0.5) * 0.12 + (h1 > 0.97 ? 0.08 : 0) + (s === 0 ? 0.12 : s === 1 ? -0.08 : 0); }); break; }
      case 'metal': {
        const A = F(26, 26, seed), B = F(10, 42, seed + 9);
        each((u, v, i, x, y) => { const r = u % 9, j = y * w + x; T[i] = 0.5 + (r === 0 ? 0.3 : r === 1 ? 0.14 : r === 8 ? -0.2 : 0) + (A[j] - 0.5) * 0.14 + (v % 120 === 0 ? -0.15 : 0); if (r > 1 && r < 8 && B[j] > 0.9 && hash(x, y, seed + 2) > 0.45) { RI[i] = 1; T[i] -= 0.12; } });
        break;
      }
      case 'paver': each((u, v, i) => { const px = u % 20, py = v % 20; T[i] = px === 0 || py === 0 ? 0.24 : 0.5 + (hash(Math.floor(u / 20), Math.floor(v / 20), seed) - 0.5) * 0.24 + (px === 1 || py === 1 ? 0.06 : 0); }); break;
      case 'deck': each((u, v, i) => { const pl = v % 6; T[i] = 0.55 + (hash(Math.floor(u / 48 + (Math.floor(v / 6) & 1) * 0.5), Math.floor(v / 6), seed) - 0.5) * 0.25 + (pl === 0 ? -0.3 : pl === 1 ? 0.08 : 0); }); break;
      case 'green': {                                                          // a roof garden's paving, a gravel strip along the parapets and its edging
        // (spec.gzone [x0, y0, x1, y1]: a big roof's garden is a terrace on part of it - the rest is membrane)
        const f = hash(seed, 3, 41), A = F(30, 30, seed + 4), Z = spec.gzone;
        each((u, v, i, x, y) => {
          const h1 = hash(x, y, seed + 2);
          if (Z && (x < Z[0] || y < Z[1] || x >= Z[2] || y >= Z[3])) { const s = u % 46; RI[i] = 12; T[i] = 0.56 + (A[y * w + x] - 0.5) * 0.12 + (h1 > 0.97 ? 0.08 : 0) + (s === 0 ? 0.12 : s === 1 ? -0.08 : 0); return; }
          const e = Z ? Math.min(u, v, iw - 1 - u, id - 1 - v, x - Z[0], y - Z[1], Z[2] - 1 - x, Z[3] - 1 - y) : Math.min(u, v, iw - 1 - u, id - 1 - v), p = u - 8, q = v - 8;
          if (e < 6) { RI[i] = 3; T[i] = 0.5 + (h1 > 0.8 ? 0.2 : h1 < 0.15 ? -0.2 : 0); return; }
          if (e < 8) { RI[i] = 2; T[i] = e === 6 ? 0.66 : 0.38; return; }
          if (f < 0.55) {                                                      // big slabs in a stretcher bond
            const row = Math.floor(q / 24), sx = p + (row & 1) * 12, a = sx % 24, b = q % 24;
            T[i] = a < 2 || b < 2 ? 0.2 : 0.55 + (hash(Math.floor(sx / 24), row, seed) - 0.5) * 0.22 + (a === 2 || b === 2 ? 0.08 : 0) + (A[y * w + x] - 0.5) * 0.1;
          } else if (f < 0.85) {                                               // decking, the butt joints staggered
            const b = Math.floor(q / 6), pl = q % 6, sx = p + (b & 3) * 37;
            RI[i] = 8; T[i] = 0.55 + (hash(Math.floor(sx / 54), b, seed) - 0.5) * 0.24 + (pl === 0 ? -0.3 : pl === 1 ? 0.08 : 0) + (sx % 54 === 0 ? -0.25 : 0);
          } else {                                                             // clay pavers in a basket weave
            const cx = Math.floor(p / 12), cy = Math.floor(q / 12), hz = (cx + cy) & 1, a = hz ? q % 12 : p % 12, b = hz ? p % 12 : q % 12;
            RI[i] = 9; T[i] = a % 4 === 0 || b === 0 ? 0.36 : 0.54 + (hash(cx * 3 + Math.floor(a / 4), cy, seed) - 0.5) * 0.16 + (A[y * w + x] - 0.5) * 0.12;
          }
        });
        break;
      }
      case 'sedum': {                                                          // a sedum roof: trays of it in a grid, a gravel margin, a path of pads
        const B = F(4, 4, seed + 7), alongX = iw >= id;
        each((u, v, i, x, y) => {
          const e = Math.min(u, v, iw - 1 - u, id - 1 - v), h1 = hash(x, y, seed + 2), pc = Math.abs(alongX ? v - (id >> 1) : u - (iw >> 1));
          if (e < 9) { RI[i] = 3; T[i] = 0.5 + (h1 > 0.8 ? 0.2 : h1 < 0.15 ? -0.2 : 0); return; }
          if (pc < 7) { const a = (alongX ? u : v) % 14; RI[i] = 2; T[i] = a > 11 || pc === 6 ? 0.22 : 0.55; return; }
          const p = u - 9, q = v - 9, tx = Math.floor(p / 26), ty = Math.floor(q / 26), a = p % 26, b = q % 26;
          if ((a < 2 || b < 2) && hash(x >> 1, y >> 1, seed + 12) > 0.3) { T[i] = a === 1 || b === 1 ? 0.48 : 0.26; return; }   // the trays' rims (the sedum spilling over them here and there)
          const th = hash(tx, ty, seed + 11), pv = vnoise(tx, ty, 3, seed + 3) + (th - 0.5) * 0.3;   // (greens mostly, ochre and red in patches across trays)
          RI[i] = pv < 0.5 ? 4 : pv < 0.66 ? 6 : pv < 0.8 ? 5 : 7; T[i] = 0.42 + (hash(x >> 1, y >> 1, seed + 6) - 0.5) * 0.34 + (B[y * w + x] - 0.5) * 0.2 - (a === 2 || b === 2 ? 0.14 : 0);
          if (th > 0.78 && hash(x >> 1, y >> 1, seed + 9) > 0.88) { RI[i] = 10 + ((tx + ty) & 1); T[i] = 0.6; }       // (in flower)
        });
        break;
      }
      case 'seats': {
        // A stadium's stand from above (spec.seatTo 'N' 'S' 'E' 'W': toward the pitch). The owner, 10-23: "Stadium seating
        // looks weird. Hard to tell what it is ... we should just have rows of seats with occasional NPCs sitting in them
        // ... The outside wall (facing us) is super thin too, maybe we have less seating areas so we can add some thickness
        // to the stadium structure. Or just put a stadium roof/cover over the seating areas but make it so you can still
        // see all of the field": from the pitch back - the advertising boards along the front wall, then the rows of
        // seats stepping up (each row: its concrete step, the seat pans, the seat backs, the riser's shadow; seats in the
        // club's red with navy bands, aisles of steps with yellow nosings every so often), a few people sat about (spec.crowd
        // scales how many: a quiet day's handful), the way-in tunnels (vomitories) half way up, and over the back third
        // the cantilever roof - pale sheeting on white steel ribs, its fascia casting a shadow on the rows below it - the
        // stand's thick back, never out over the pitch.
        const to = spec.seatTo || 'S', ax = to === 'E' || to === 'W', n = ax ? iw : id, along = ax ? id : iw, full = spec.crowd ?? 0.6;
        const S0 = 21, RED = S0, NAVY = S0 + 1, SHEET = S0 + 2, STEEL = S0 + 3, ADS = [S0 + 4, S0 + 5, S0 + 10, S0 + 1], SKIN = [S0 + 6, S0 + 7, S0 + 8], SHIRT = [S0 + 9, S0 + 10, S0, S0 + 5, S0 + 4, S0 + 11], CONC = S0 + 12;
        const FRONT = 8, ROOF = Math.round(n * 0.3), RP = 10, SP = 8, AISLE = 128, seatEnd = n - ROOF, rows = Math.floor((seatEnd - FRONT) / RP), vom = Math.floor(rows / 2);
        const sit = full * 0.18;   // (how many are sat: about a sixth of crowd's old "how full" - a quiet day's one seat in ten)
        each((u, v, i) => {
          const f = to === 'S' ? id - 1 - v : to === 'N' ? v : to === 'E' ? iw - 1 - u : u, a = ax ? v : u;
          ZO[i] = Math.round(-36 * (1 - Math.min(1, f / seatEnd)));                                     // (stepping up from the front)
          if (f < FRONT) {                                                                               // the front wall: its cap, the boards
            ZO[i] = -32;
            if (f < 2 || f === FRONT - 1) { RI[i] = CONC; T[i] = f === 0 ? 0.8 : 0.55; return; }
            const bd = Math.floor(a / 72), ba = a % 72;
            RI[i] = ADS[bd % 4]; T[i] = ba < 2 ? 0.2 : (f === 3 && ba % 9 < 6 && ba > 8 && ba < 64) ? 0.95 : 0.55;   // (a board, a line of its lettering)
            return;
          }
          if (f >= seatEnd) {                                                                            // the roof over the back rows
            const g = f - seatEnd;
            ZO[i] = 4;
            if (g < 3) { RI[i] = STEEL; T[i] = g === 0 ? 0.35 : 0.85; return; }          // (its fascia)
            if (a % 48 < 3) { RI[i] = STEEL; T[i] = a % 48 === 1 ? 0.9 : 0.6; return; }                   // (a rib)
            RI[i] = SHEET; T[i] = 0.56 + (g % 6 === 0 ? -0.14 : g % 6 === 1 ? 0.06 : 0) + (g < 10 ? -0.04 : 0);   // (the sheeting's corrugations, along the fascia)
            return;
          }
          const q = f - FRONT, row = Math.floor(q / RP), r = q % RP;
          const shade = seatEnd - f < 14 ? -0.18 * (1 - (seatEnd - f) / 14) : 0;                         // (under the roof's edge)
          if (row === vom && a % 400 > 180 && a % 400 < 228) { RI[i] = 20; T[i] = r < 2 ? 0.5 : 0.2; if (a % 400 < 183 || a % 400 > 225) { RI[i] = CONC; T[i] = 0.7; } return; }   // (a tunnel's mouth)
          if (a % AISLE < 8) { RI[i] = CONC; T[i] = (r < 1 ? 0.85 : r < 5 ? 0.6 : 0.45) + shade; if (r === 0) { RI[i] = S0 + 5; T[i] = 0.6; } return; }   // (the aisle's steps, their yellow nosings)
          if (r < 3) { RI[i] = CONC; T[i] = (r === 0 ? 0.3 : 0.62) + shade; return; }                   // the step in front of the row
          const sa = a % SP, seat = Math.floor(a / SP), col = row < 2 || row === vom + 1 || row === vom + 2 ? NAVY : RED;   // (navy bands: the front rows, the two over the tunnels)
          if (sa === SP - 1) { RI[i] = CONC; T[i] = 0.35 + shade; return; }                              // (between two seats)
          // somebody sat in this one: their shirt over the seat, their head above it (on screen: toward the back of a
          // stand facing the camera, toward the front of one facing away - seen from behind)
          const who = hash(seat, row, seed + 61);
          if (who < sit) {
            const k = (hash(seat, row, seed + 62) * 64) | 0, rr = to === 'N' ? 12 - r : r;
            if (rr >= 7 && sa > 0 && sa < SP - 2) { RI[i] = SKIN[k % 3]; T[i] = 0.55 + (rr === 9 ? -0.1 : 0.08) + shade; if (k % 7 === 0 && rr === 9) { RI[i] = SHIRT[(k >> 3) % 6]; T[i] = 0.5; } return; }   // (a head, some in a cap)
            if (rr >= 3 && rr < 7) { RI[i] = SHIRT[(k >> 2) % 6]; T[i] = 0.42 + (sa === 0 || sa === SP - 2 ? -0.1 : 0.06) + shade; return; }
          }
          RI[i] = col; T[i] = (r < 5 ? 0.6 : r < 8 ? 0.42 : 0.28) + (sa === 0 ? -0.08 : 0) + shade;     // the seat: its pan, its back, the riser's shadow
        });
        break;
      }
      case 'parking': {                                                        // a parking garage's top deck (Westport International's, Airport-A1): bays
        // in double rows across it, the drive aisles between, a car in most bays - its body, the windscreen and the back
        // window darker, the roof a shade lighter
        const A = F(30, 30, seed + 4), BW = 60, BD = 96, AI = 110, P = 2 * BD + AI, m0 = 14;
        each((u, v, i, x, y) => {
          T[i] = 0.52 + (A[y * w + x] - 0.5) * 0.12 + (hash(x, y, seed + 2) > 0.97 ? 0.06 : 0);
          if (u < m0 || v < m0 || u >= iw - m0 || v >= id - m0) return;
          const q = (v - m0) % P, row = Math.floor((v - m0) / P);
          if (q >= 2 * BD) { if (Math.abs(q - 2 * BD - AI / 2) < 1.5 && (u >> 4) % 2 === 0) { RI[i] = 13; T[i] = 0.5; } return; }   // (the aisle's dashed centre line)
          if (row * P + 2 * BD > id - 2 * m0) return;   // (no double row cut off at the far end)
          const half = q >= BD ? 1 : 0, bv = q - half * BD, bay = Math.floor((u - m0) / BW), bu = (u - m0) % BW;
          if (bu < 2 || (half === 0 && bv < 2) || (half === 1 && bv > BD - 3)) { RI[i] = 13; T[i] = 0.55; return; }   // (the bays' lines)
          const k = row * 2 + half;
          if (hash(bay, k, seed + 31) > 0.74 || bu < 9 || bu > BW - 8 || bv < 8 || bv > BD - 9) return;
          const n = half ? BD - 1 - bv : bv, r = Math.min(bu - 9, BW - 8 - bu);   // (n: from the nose, which faces the aisle)
          RI[i] = 14 + ((hash(bay, k, seed + 32) * 6) | 0);
          T[i] = 0.5 + (r < 2 ? -0.16 : 0) + (n > BD - 34 && n < BD - 22 ? 0.12 : 0);
          if ((n > BD - 46 && n < BD - 34 && r >= 2) || (n > BD - 22 && n < BD - 16 && r >= 2)) { RI[i] = 20; T[i] = 0.4; }   // (the windscreen, the back window)
        });
        break;
      }
      default: {                                                               // tar, rubber: lapped sheets, stains
        const A = F(22, 22, seed + 4), B = F(12, 12, seed + 9);
        each((u, v, i, x, y) => { const j = y * w + x, h1 = hash(x, y, seed + 2), s = v % 32; T[i] = 0.5 + (A[j] - 0.5) * 0.18 + (h1 > 0.96 ? 0.1 : h1 < 0.03 ? -0.1 : 0) + (s === 0 ? 0.13 : s === 1 ? -0.09 : 0) - (B[j] > 0.8 ? 0.08 : 0); });
      }
    }
    // patches of newer membrane, drains with ponding stains round them, walkway pads
    const np = mat === 'tar' || mat === 'rubber' || mat === 'membrane' ? Math.round(w * d / 15000) : 0;
    for (let k = 0; k < np; k++) {
      const pw = 16 + rn(k, 1) * 40 | 0, ph = 12 + rn(k, 2) * 30 | 0; if (iw - 12 - pw <= 0 || id - 12 - ph <= 0) continue;
      const pu = 6 + rn(k, 3) * (iw - 12 - pw) | 0, pv = 6 + rn(k, 4) * (id - 12 - ph) | 0;
      for (let v = pv; v < pv + ph; v++) for (let u = pu; u < pu + pw; u++) T[v * iw + u] += u === pu || v === pv ? 0.14 : -0.06;
    }
    const nd = mat === 'green' || mat === 'sedum' || mat === 'deck' || mat === 'seats' || iw < 40 || id < 40 ? 0 : 1 + Math.round(w * d / 40000);
    for (let k = 0; k < nd; k++) {
      const du = 12 + rn(k, 5) * (iw - 24) | 0, dv = 12 + rn(k, 6) * (id - 24) | 0;
      for (let v = Math.max(0, dv - 13); v <= Math.min(id - 1, dv + 13); v++) for (let u = Math.max(0, du - 13); u <= Math.min(iw - 1, du + 13); u++) { const dd = Math.sqrt((u - du) * (u - du) + (v - dv) * (v - dv)); if (dd < 14) T[v * iw + u] -= dd < 2.5 ? 0.45 : (1 - dd / 14) * 0.14; }
    }
    for (const [px, py, pw, ph] of spec.pads || []) for (let y = Math.max(rw, py); y < Math.min(d - rw, py + ph); y++) for (let x = Math.max(rw, px); x < Math.min(w - rw, px + pw); x++) {
      const i = (y - rw) * iw + x - rw, a = (x - px) % 14, b = (y - py) % 14; RI[i] = 2; T[i] = a > 11 || b > 11 ? 0.2 : 0.55 + (a === 0 || b === 0 ? 0.12 : 0);
    }
    for (let v = 0, i = 0; v < id; v++) for (let u = 0; u < iw; u++, i++) {
      const x = u + rw, y = v + rw, e = Math.min(v, u, iw - 1 - u), ri = RI[i];             // the parapets' inner shadow
      G.put(x, y + L, step(RS[ri], T[i] - (e < 6 && L > 0 ? (6 - e) * 0.03 : 0), x, y, DI[ri]), UP, zD + (ZO ? ZO[i] : 0), null, 0);
    }
  }
  for (let k = 0; k < L; k++) for (let x = rw; x < w - rw; x++) {
    let c = wallColor(style === 'glass' ? 'concrete' : style, x, L - k + 3, seed, x, rw + k);
    if (k === L - 1) c = c.map((q) => q * 0.72);
    G.put(x, rw + k, c, S_N, H - k, null, 0);
  }
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    if (x >= rw && y >= rw && x < w - rw && y < d - rw) continue;
    const outer = x === 0 || y === 0 || x === w - 1 || y === d - 1, inner = x === rw - 1 || y === rw - 1 || x === w - rw || y === d - rw;
    G.put(x, y, step(C, outer ? 0.86 : inner ? 0.42 : 0.66 + (hash(x >> 3, y >> 3, seed) - 0.5) * 0.1, x, y, 0.3), UP, H, null, 0);
  }
}

// A hip or gable roof over the walls. Each roof pixel stands q * k above the eaves (q = its distance
// in from the nearest eave), drawn north to south so nearer slopes cover farther ones; each face is
// shaded by which way it slopes, with shingle courses or barrel tiles running along it.
function pitched(G0, spec, w, d, H, seed) {
  if (spec.pitch === 'mansard') return mansard(G0, spec, w, d, H, seed);
  // (spec.pitch 'saw': a sawtooth - teeth across the width, each rising west to east to its glazed north light; the
  // front wall's top a row of triangles, a tall window in each: the Arts District's warehouses, WC239)
  const saw = spec.pitch === 'saw', TW = Math.max(24, spec.tooth || 64);
  const k = spec.slope ?? (saw ? 0.5 : 0.75), gable = spec.pitch === 'gable', ns = gable && spec.ridge === 'ns';
  const E = Math.ceil((saw ? TW - 1 : ns ? w / 2 : gable ? d / 2 : Math.min(w, d) / 2) * k) + 2;
  const G = new GBuf(w, G0.h + E);
  G.ax = 0; G.ay = G0.ay + E;
  G.blit(G0, 0, E);
  const R = spec.roofColor ? ramp(spec.roofColor, 6, 3) : spec.roof === 'tile' ? MAT.terracotta : MAT.roofShingle || ramp('#5a5c66', 6, 3);
  const tile = spec.roof === 'tile', glazed = spec.roof === 'glass';
  const FACE = { w: [-0.7, 0, 0.7], e: [0.7, 0, 0.7], n: [0, -0.7, 0.7], s: [0, 0.7, 0.7] };
  const LIT = { w: 0.68, n: 0.58, s: 0.5, e: 0.32 };
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const dW = x, dE = w - 1 - x, dN = y, dS = d - 1 - y;
    let q, f;
    if (saw) { q = x % TW; f = 'w'; }
    else if (ns) { q = Math.min(dW, dE); f = dW < dE ? 'w' : 'e'; }
    else if (gable) { q = Math.min(dN, dS); f = dN < dS ? 'n' : 's'; }
    else { q = Math.min(dW, dE, dN, dS); f = q === dS ? 's' : q === dN ? 'n' : q === dW ? 'w' : 'e'; }
    const z = q * k, row = Math.round(E + y - z);
    // courses run parallel to the eave: shingle tabs in staggered courses of 4, tiles as barrels across
    const along = f === 'n' || f === 's' ? x : y, course = Math.floor(q / 4);
    let t = LIT[f] + (vnoise(x, y, 13, seed) - 0.5) * 0.14;
    if (tile) {                                                                         // barrel tiles: courses, gaps, odd tiles, weathering
      const th = hash(Math.floor((along + (course & 1) * 3) / 6), course, seed + 5);
      t += (q % 4 === 0 ? -0.24 : q % 4 === 1 ? 0.06 : 0) + ((along + (course & 1) * 3) % 6 < 2 ? -0.18 : (along % 6 === 3 ? 0.1 : 0)) + (th - 0.5) * 0.14 + (th > 0.96 ? -0.22 : 0) - (vnoise(x, y, 7, seed + 11) > 0.72 ? 0.1 : 0);
    }
    else {
      const qc = q % 4, tab = Math.floor((along + (course & 1) * 4) / 8), th = hash(tab, course, seed);
      t += (qc === 0 ? -0.3 : qc === 1 ? 0.07 : 0) + ((along + (course & 1) * 4) % 8 === 0 && qc ? -0.16 : 0) + th * 0.16 - 0.08 + (th > 0.95 ? 0.14 : th < 0.04 ? -0.16 : 0);
    }
    const ridge = saw ? q >= TW - 2 : ns ? Math.abs(dW - dE) <= 1 : gable ? Math.abs(dN - dS) <= 1 : (Math.abs(dN - dS) <= 1 && q === Math.min(dN, dS)) || (q > 2 && Math.abs(Math.min(dW, dE) - Math.min(dN, dS)) < 0.6);
    if (ridge) t += 0.2;
    if (q < 2) t -= 0.14;                                                               // eave shadow line
    let c = step(R, t, x, row, 0.45), fl = 0;
    // a glazed roof (spec.roof 'glass': the glasshouses) - panes between white-grey iron ribs; the sawtooth's north lights
    if (glazed || (saw && q > TW * 0.7)) {
      const rib = glazed ? (along % 16 === 0 || q % 12 === 0 || ridge || q < 2) : (q === Math.ceil(TW * 0.7) + 1 || y % 18 === 0);
      c = rib ? step(ramp('#e4e6e0', 5, 2), 0.72 + (f === 'e' ? -0.22 : 0), x, row, 0) : step(ramp(glazed ? '#3e6e70' : '#7ab0b8', 6, 3), 0.3 + LIT[f] * 0.4 + (vnoise(x, y, 9, seed) - 0.5) * 0.2, x, row, 0.3);
      if (!rib) fl = F_GLASS;
    }
    // solar panels on the sunny slope, a skylight on another (spec.solar, spec.skylight)
    if (spec.solar && f === (ns ? 'w' : 's')) {
      const span = ns ? d : w, a0 = Math.round(span * 0.16), a1 = Math.round(span * 0.56), q0 = 4, q1 = Math.min(Math.round(E / k) - 6, 40);
      if (along >= a0 && along < a1 && q >= q0 && q < q1) { const fr = along === a0 || along === a1 - 1 || q === q0 || q === q1 - 1; c = fr ? MAT.metal[4] : (along - a0) % 7 === 0 || (q - q0) % 9 === 0 ? [74, 88, 112] : ((along + q) % 11 < 2 ? [70, 92, 136] : [38, 52, 86]); fl = F_GLASS; }
    }
    if (spec.skylight && f === (ns ? 'e' : 'n')) {
      const span = ns ? d : w, a0 = Math.round(span * 0.62), q0 = 6;
      if (along >= a0 && along < a0 + 14 && q >= q0 && q < q0 + 11) { const fr = along === a0 || along === a0 + 13 || q === q0 || q === q0 + 10; c = fr ? MAT.metalDark[3] : step(MAT.glass, 0.35 + ((along + q) % 6 < 2 ? 0.3 : 0), x, row, 0); fl = F_GLASS; }
    }
    for (let r = row; r <= row + (f === 's' ? 1 : 0); r++) G.put(x, r, c, FACE[f], H + z, null, fl);
  }
  // the sawtooth's end over the front wall: a triangle of wall to each tooth, a tall window in it
  if (saw) for (let x = 0; x < w; x++) {
    const lx = x % TW, top = Math.round(E + d - 1 - lx * k);
    for (let r = top + 1; r < E + d; r++) {
      const v = H + (E + d - r);
      let c = wallColor(spec.style || 'brick', x, v, seed, x, r);
      if (lx > TW * 0.42 && lx < TW * 0.82 && r > top + 3 && r < E + d - 3) c = (lx - Math.round(TW * 0.42)) % 6 === 0 ? MAT.metalDark[2] : MAT.glassDark[2];
      G.put(x, r, c, [0, 1, 0], v, null, 0);
    }
  }
  // the gable end over the front wall (ridge running north-south): a triangle of wall with a round vent
  if (ns) for (let x = 0; x < w; x++) {
    const top = Math.round(E + d - 1 - Math.min(x, w - 1 - x) * k);
    for (let r = top + 1; r < E + d; r++) {
      const v = H + (E + d - r);
      let c = wallColor(spec.style || 'stucco', x, v, seed, x, r);
      if (Math.hypot(x - w / 2, r - (E + d - (w / 2) * k * 0.45)) < 4) c = Math.hypot(x - w / 2, r - (E + d - (w / 2) * k * 0.45)) < 3 ? MAT.glassDark[2] : MAT.stone[4];
      G.put(x, r, c, [0, 1, 0], v, null, 0);
    }
  }
  // a chimney on some houses
  if (spec.chimney) { const cx = Math.floor(w * 0.7), cy = Math.floor(d * 0.35), q = Math.min(cx, w - cx, cy, d - cy) * k; for (let yy = 0; yy < 14; yy++) for (let xx = 0; xx < 8; xx++) G.put(cx + xx, Math.round(E + cy - q - 10 + yy), step(MAT.brick, xx < 2 ? 0.7 : 0.45, xx, yy, 0.3), [0, 1, 0], H + q + 10, null, 0); }
  return G;
}

// A mansard roof (World v3's Midtown, Garden Crescent: the owner's WC338/341 - cream terraces under slate mansards):
// steep slate slopes up from the eaves for spec.mans px (slope spec.slope, steep), then a flat top with a lead curb
// at the break; dormer windows set in the south slope every 30 px, each a little window in a white frame under its
// own cap. Drawn north to south like the hip roof, each face shaded by which way it slopes.
function mansard(G0, spec, w, d, H, seed) {
  const k = spec.slope ?? 1.6, M = Math.min(spec.mans || 14, Math.floor(Math.min(w, d) / 2) - 1);
  const E = Math.ceil(M * k) + 2, rows = Math.ceil(1 + k);
  const G = new GBuf(w, G0.h + E);
  G.ax = 0; G.ay = G0.ay + E;
  G.blit(G0, 0, E);
  const R = spec.roofColor ? ramp(spec.roofColor, 6, 3) : ramp('#4a5260', 6, 3), lead = ramp('#7a828a', 5, 3), frame = ramp('#ece6d8', 5, 2);
  const FACE = { w: [-0.85, 0, 0.5], e: [0.85, 0, 0.5], n: [0, -0.85, 0.5], s: [0, 0.85, 0.5], t: [0, 0.25, 0.97] };
  const LIT = { w: 0.66, n: 0.56, s: 0.5, e: 0.34, t: 0.6 };
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const dW = x, dE = w - 1 - x, dN = y, dS = d - 1 - y, q = Math.min(dW, dE, dN, dS);
    let f = q >= M ? 't' : q === dS ? 's' : q === dN ? 'n' : q === dW ? 'w' : 'e';
    const z = Math.min(q, M) * k, row = Math.round(E + y - z);
    let t = LIT[f] + (vnoise(x, y, 11, seed) - 0.5) * 0.12, c;
    if (f === 't') c = q <= M + 1 ? step(lead, 0.7, x, row, 0.3) : step(R, t + 0.06 + ((x >> 3) + (y >> 3)) % 2 * 0.03, x, row, 0.4);   // (the lead curb at the break, then the flat)
    else {
      // slates in courses up the slope, a dark line at the eave
      t += (q % 3 === 0 ? -0.16 : 0) + (((f === 's' || f === 'n' ? x : y) + (Math.floor(q / 3) & 1) * 3) % 6 === 0 ? -0.08 : 0) + (q < 1 ? -0.18 : 0);
      c = step(R, t, x, row, 0.45);
      // a dormer in the south slope: its white frame, the glass, a cap over it
      if (f === 's' && w >= 26 && q >= 2 && q < M - 1) {
        const a = (x - Math.floor((w % 30) / 2) + 30) % 30;
        if (a >= 9 && a < 21 && x > 3 && x < w - 4) {
          const edge = a === 9 || a === 20 || q === M - 2, glass = !edge && q >= 3 && q < M - 3;
          c = glass ? step(MAT.glassDark, 0.4 + (a === 14 ? 0.2 : 0), x, row, 0.2) : edge && q === M - 2 ? step(R, 0.3, x, row, 0.3) : step(frame, 0.7, x, row, 0.2);
          f = 's';
        }
      }
    }
    for (let r = row; r <= row + (f === 's' ? rows : 0); r++) G.put(x, r, c, FACE[f], H + z, null, 0);
  }
  if (spec.chimney) { for (const fx of [0.22, 0.78]) { const cx = Math.floor(w * fx), cy = Math.floor(d * 0.3), z = M * k; for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 7; xx++) G.put(cx + xx, Math.round(E + cy - z - 12 + yy), step(MAT.brick, xx < 2 ? 0.7 : 0.45, xx, yy, 0.3), [0, 1, 0], H + z + 12, null, 0); } }
  return G;
}

// garage door (panels) or roller shutter (slats); open shows the lit garage inside
function bigDoor(G, x0, y0, w, h, kind, open, night) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    if (x < 2 || x >= w - 2 || y < 2) { setC(G, X, Y, step(MAT.stone, x < 2 || y < 2 ? 0.7 : 0.45, X, Y, 0)); continue; }
    if (open && y > h * 0.25) {
      // a dim garage: shelves at the back, the rear of a parked car
      let c = step(ramp('#7a6a58', 5, 2), 0.2 + (y / h) * 0.35 + ((y - Math.round(h * 0.25)) % 7 === 0 && y < h * 0.6 ? 0.2 : 0), X, Y, 0.7);
      const cx = x - w / 2, cy = y - h * 0.62;
      if (Math.abs(cx) < w * 0.36 && cy > -h * 0.2 && cy < h * 0.32) { c = step(ramp('#6a6e78', 5, 2), 0.45 - cy / h, X, Y, 0.4); if (Math.abs(Math.abs(cx) - w * 0.28) < 3 && Math.abs(cy) < 2) c = [200, 40, 36]; if (cy < -h * 0.08) c = step(MAT.glassDark, 0.4, X, Y, 0.3); }
      setC(G, X, Y, c); G.glow(X, Y, [255, 196, 120, 6 + night * 40]); continue;
    }
    const c = kind === 'roller' ? step(MAT.metal, y % 3 === 0 ? 0.25 : 0.55, X, Y, 0.3) : step(ramp('#e2e0d8', 6, 3), (y % 10 === 0 || (x - 2) % Math.max(8, Math.floor(w / 4)) === 0) ? 0.3 : 0.6, X, Y, 0.3);
    setC(G, X, Y, c);
  }
}

function door(G, x0, y0, w, h, open, night, seed, gated = false) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    const frame = x < 2 || x >= w - 2 || y < 2;
    if (frame) { setC(G, X, Y, step(MAT.stone, x < 2 || y < 2 ? 0.75 : 0.45, X, Y, 0)); continue; }
    if (open) {
      const leaf = x < 6;
      if (leaf) setC(G, X, Y, step(MAT.glass, 0.5 - x * 0.05 + (y % 7 === 0 ? 0.3 : 0), X, Y, 0.3));
      else { setC(G, X, Y, step(ramp('#b88a52', 5, 2), 0.35 + (y / h) * 0.45, X, Y, 0.7)); glow(G, X, Y, [255, 196, 120, 20 + night * 90]); }
    } else if (gated) {
      const bar = x % 3 === 0 || y % 6 === 0;
      setC(G, X, Y, bar ? MAT.metalDark[1] : step(MAT.glassDark, 0.35 + (y < 6 ? 0.2 : 0), X, Y, 0.3));
      if (!bar && hash(X, Y, 3) < night * 0.6) glow(G, X, Y, [255, 190, 110, 80]);
    } else setC(G, X, Y, step(MAT.woodDark, (x === 4 || x === w - 5 || y === Math.round(h * 0.45)) ? 0.3 : 0.6, X, Y, 0.3));
  }
}

// (11-07, the owner: "The arcade exterior needs a clear door [to go] inside") an arcade's way in: glass double doors lit
// violet from the floor inside, their push bars; a pink neon tube round the doorway; over it a marquee box ringed with
// chasing bulbs, its arrows lit pointing in
function arcadeDoor(G, dx, y0, dw, night) {
  const top = y0 - 50, mid = dx + dw / 2, k = 0.45 + night * 0.55;
  for (let y = top + 2; y < y0 - 1; y++) for (let x = dx + 2; x < dx + dw - 2; x++) {
    const bar = Math.abs(x + 0.5 - mid) < 1.2 || y === top + 2 || (y === top + 26 && Math.abs(x + 0.5 - mid) > 3 && Math.abs(x + 0.5 - mid) < 9), t = (y - top) / 50;
    setC(G, x, y, bar ? step(MAT.metal, 0.6, x, y, 0) : [Math.round(120 + 60 * t), Math.round(80 + 40 * (1 - t)), 220]);
    if (!bar) glow(G, x, y, [170, 110, 255, Math.round(70 * k + 30)]);
    if (G.inside(x, y)) G.flag[y * G.w + x] |= F_GLASS;
  }
  for (let y = top - 2; y < y0; y++) for (const x of [dx - 3, dx + dw + 2]) { setC(G, x, y, [255, 120, 210]); glow(G, x, y, [255, 90, 200, 220]); }
  for (let x = dx - 3; x < dx + dw + 3; x++) { setC(G, x, top - 2, [255, 120, 210]); glow(G, x, top - 2, [255, 90, 200, 220]); }
  const m0 = top - 18, m1 = top - 4;   // the marquee
  for (let y = m0; y < m1; y++) for (let x = dx - 6; x < dx + dw + 6; x++) {
    const e = y === m0 || y === m1 - 1 || x === dx - 6 || x === dx + dw + 5, bulb = e && (x + y) % 3 === 0, cx = x + 0.5 - mid, cy = y - m0;
    const arrow = cy >= 3 && cy <= 9 && [-8, 0, 8].some((o) => Math.abs(Math.abs(cx - o) - (9 - cy) * 0.7) < 0.8 && Math.abs(cx - o) < 5);
    const c = bulb ? [255, 230, 120] : e ? [60, 40, 90] : arrow ? [90, 230, 255] : [26, 18, 44];
    setC(G, x, y, c);
    if (bulb || arrow) glow(G, x, y, bulb ? [255, 220, 110, 200] : [80, 220, 255, 210]);
  }
}

// A door that opens live (shared/doors.js: spec.shop.live / spec.doors[i].live 'slide' | 'hinge'), baked shut - the page
// draws it opening over this as someone comes up to it (client/art2/game/doorart.js, the same leaves): sliding glass in
// a steel frame, the shop dim behind it; or a painted door (DOOR_COLS[c]) with a glass light, a brass knob, a kick plate
export function liveDoor(G, x0, y0, w, h, style, night, c = 0) {
  const P = ramp(DOOR_COLS[c % DOOR_COLS.length], 5, 2), slide = style === 'slide', mid = w >> 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    if (x < 2 || x >= w - 2 || y < 2) { setC(G, X, Y, step(slide ? MAT.metal : MAT.stone, x < 2 || y < 2 ? 0.75 : 0.45, X, Y, 0)); continue; }
    if (slide) {
      const rail = y < 5 || y >= h - 3 || x < 4 || x >= w - 4 || Math.abs(x - mid + 0.5) < 1.5;
      if (rail) { setC(G, X, Y, step(MAT.metal, y < 5 ? 0.35 : Math.abs(x - mid + 0.5) < 0.6 ? 0.15 : 0.55, X, Y, 0)); continue; }
      // (shut: dark glass that shows the street's light on it, a pull bar either side of the meeting rails - not a lit
      // doorway: the owner, 12-03, "the doors on buildings look open" - its glow was 12 + 60 at night)
      const streak = ((x + (h - y)) % 17) < 3, back = y > h * 0.62 ? 0.42 : 0.24, bar = Math.abs(Math.abs(x - mid + 0.5) - 4) < 1 && y > h * 0.34 && y < h * 0.66;
      if (bar) { setC(G, X, Y, step(MAT.chrome, 0.7, X, Y, 0)); continue; }
      setC(G, X, Y, step(MAT.glass, back + (streak ? 0.28 : 0) - (y / h) * 0.1 - night * 0.12, X, Y, 0.3)); glow(G, X, Y, [255, 200, 130, 5 + night * 14]);
    } else {   // (a wide doorway: a pair, meeting in the middle - the hinges at the sides)
      const dbl = w >= 34, lx = dbl && x >= mid ? w - 1 - x : x, LW = dbl ? mid : w;
      if (dbl && Math.abs(x - mid + 0.5) < 1) { setC(G, X, Y, step(P, 0.1, X, Y, 0)); continue; }
      const pane = y >= 6 && y < Math.round(h * 0.46) && lx >= 5 && lx < LW - (dbl ? 3 : 5), knob = lx === LW - (dbl ? 3 : 6) && Math.abs(y - Math.round(h * 0.56)) < 1;
      if (pane) { setC(G, X, Y, step(MAT.glassDark, 0.4 + (y === 6 ? 0.3 : 0), X, Y, 0.3)); glow(G, X, Y, [255, 196, 120, 10 + night * 26]); continue; }   // (a lit pane, not a lit doorway: 18 + 80 before, 12-03)
      if (knob) { setC(G, X, Y, [214, 176, 80]); continue; }
      if (y >= h - 5) { setC(G, X, Y, step(MAT.metal, 0.5, X, Y, 0)); continue; }   // (the kick plate)
      const inset = (lx === 4 || lx === LW - 5) && y > h * 0.5 || y === Math.round(h * 0.5) || y === Math.round(h * 0.75) && lx > 3 && lx < LW - 4;
      setC(G, X, Y, step(P, inset ? 0.25 : lx === 2 || lx === 3 ? 0.35 : 0.6, X, Y, 0.3));
    }
  }
}

// ---- the windows by trade (11-26, the shared kit's audit #2) ----------------------------------------------------------
// The window a trade's shop shows: [the windows that suit it] - the first where the front's own (shop.kind) is none of
// them (statics.js sets shop.goods once the sign's trade is known: a pharmacy no longer shows a mart's shelves, a gun
// shop a pawnbroker's guitars, a clinic a row of bottles). A trade not here keeps its front's own window.
export const GOODS_OF = {
  pharmacy: ['pharmacy'], gunshop: ['gunshop'], hardware: ['hardware'], barber: ['barber'], sports: ['sports'], tackle: ['tackle'], bakery: ['bakery'],
  clinic: ['clinic'], hospital: ['clinic'], jeweller: ['jeweller'], marine: ['tackle', 'lobby'], laundromat: ['laundry'], books: ['books'], records: ['records'],
  florist: ['florist'], gallery: ['gallery'], salon: ['salon'], tattoo: ['salon'], liquor: ['liquor'], pawn: ['pawn'], arcade: ['arcade'],
  boutique: ['clothes'], outdoor: ['clothes', 'mart'], street: ['clothes', 'arcade'], surf: ['clothes'],
  // (food and drink: any of their three rooms, as the front was planned - a tiki bar's counter, a sports bar that sells coffee)
  cafe: ['cafe', 'diner', 'bar'], icecream: ['cafe', 'diner'], diner: ['diner', 'cafe', 'bar'], restaurant: ['diner', 'cafe', 'bar'], roadhouse: ['diner', 'bar'],
  bar: ['bar', 'diner'], tavern: ['bar', 'diner'], grocer: ['mart', 'diner', 'cafe'],
};
export const goodsOf = (trade, kind) => { const g = GOODS_OF[trade]; return !g || g.includes(kind) ? kind : g[0]; };
const AWNING_HIDES = 12;   // (the head of the glass an awning covers: these rooms are drawn in what shows under it)
let HOT = null;   // (a lit thing in a window - a cross, a pole, a stone under a spot: its own glow over the room's)
const TEAM = [[200, 50, 50], [40, 80, 170], [240, 190, 50], [40, 130, 80], [240, 120, 40], [90, 50, 130]];
const GEMS = [[200, 240, 255], [255, 150, 190], [120, 230, 160], [255, 226, 130], [150, 170, 255]];
// (x, y: the sprite's pixel; iy: down from the window's head, or from the awning's edge; H2: the height that shows - 39,
// 27 under an awning: each room fits both; a pane is 30 px between mullions)
const GOODS = {
  pharmacy(x, y, iy, H2, seed, night) {   // white shelves of small boxes, a green cross lit in the glass, the counter
    let c = step(ramp('#dcebe6', 5, 2), 0.62, x, y, 0.3);
    const sh = iy % 10, lx = (x - 4) % 60, ax = lx - 24, ay = iy - 3;
    if (iy >= H2 * 0.76) c = iy < H2 * 0.76 + 2 ? [60, 150, 140] : [238, 242, 240];
    else if (sh < 2) c = [176, 196, 194];
    else if (sh > 3 && (x & 3) < 3) { const g = hash(x >> 2, (iy / 10) | 0, seed + 21); c = g > 0.74 ? [86, 170, 160] : g > 0.6 ? [224, 96, 96] : g > 0.46 ? [110, 150, 214] : g > 0.36 ? [240, 214, 120] : [248, 248, 244]; }
    if (ax >= 0 && ax < 12 && ay >= 0 && ay < 12 && (ax >= 4 && ax < 8 || ay >= 4 && ay < 8)) { c = [70, 220, 124]; HOT = [60, 230, 120, 110 + night * 110]; }
    return c;
  },
  gunshop(x, y, iy, H2, seed) {   // long guns racked along the board, the pistols on felt in the glass counter
    let c = step(ramp('#8a8062', 5, 2), 0.5 + (iy / H2) * 0.1, x, y, 0.4);
    const top = Math.floor((H2 - 14) / 11) * 11;
    if (iy < top) {
      const row = Math.floor(iy / 11), ly = iy % 11, lx = (x - 4 + row * 15) % 40;
      if (ly >= 3 && ly < 5 && lx >= 13 && lx < 37) c = [28, 28, 34];                                           // the barrel
      else if (ly >= 3 && ly < 8 && lx >= 3 && lx < 13 && ly - 3 <= (13 - lx) * 0.6 + 1.5) c = ly < 5 ? [164, 104, 54] : [134, 82, 42];   // the stock
      else if (ly >= 5 && ly < 7 && lx >= 13 && lx < 23) c = lx < 17 ? [28, 28, 34] : [140, 86, 44];               // the guard, the fore-end
      else if (ly >= 8 && ly < 10 && (lx >= 24 && lx < 26 || lx >= 34 && lx < 36)) c = [196, 192, 178];          // the pegs under it
    } else if (iy < top + 2) c = MAT.chrome[3];
    else if (iy < top + 12) {
      const ly = iy - top - 2, lx = (x - 4) % 15;
      c = step(ramp('#4a8a62', 5, 2), 0.5, x, y, 0.2);
      if (ly >= 2 && ly < 4 && lx >= 3 && lx < 12) c = [26, 26, 30]; else if (ly >= 4 && ly < 8 && lx >= 3 && lx < 6) c = [112, 70, 38];
    } else c = step(ramp('#6a4a30', 5, 2), 0.5, x, y, 0.3);
    return c;
  },
  hardware(x, y, iy, H2, seed) {   // tools hung on the pegboard, tins of paint on the shelves under them
    let c = step(ramp('#b89a6a', 5, 2), 0.56, x, y, 0.3);
    const top = Math.floor(H2 * 0.54);
    if (iy < top) {
      const cell = Math.floor((x - 4) / 10), lx = (x - 4) % 10, g = hash(cell, 1, seed + 23), ly = iy - 3;
      if ((x & 3) === 0 && (iy & 3) === 0) c = [146, 118, 78];                                             // the board's holes
      if (ly >= 0 && ly < 15) {
        if (g > 0.72) { if (ly < 4 && lx >= 1 && lx < 9) c = [150, 156, 166]; else if (ly >= 4 && lx >= 4 && lx < 6) c = [156, 104, 56]; }                       // a hammer
        else if (g > 0.48) { if (ly < 5 && lx >= 2 && lx < 8) c = [206, 60, 50]; else if (ly >= 5 && lx >= 2 && lx < 8 - ((ly - 5) >> 1)) c = [196, 202, 206]; }   // a saw
        else if (g > 0.26) { if (ly < 4 ? (lx >= 2 && lx < 8 && !(ly < 2 && lx >= 4 && lx < 6)) : (lx >= 4 && lx < 6)) c = [172, 178, 186]; }                  // a wrench
        else if (g > 0.1) { const r = Math.hypot(lx - 4.5, ly - 7); if (r > 2 && r < 4.6) c = [238, 190, 50]; }                                             // a coil of cord
      }
    } else {
      const ly = (iy - top) % 10, row = Math.floor((iy - top) / 10), lx = (x - 4) % 8, g = hash(Math.floor((x - 4) / 8), row, seed + 25);
      if (ly < 2) c = MAT.metalDark[3];
      else if (lx >= 1 && lx < 7 && ly >= 3) c = ly === 3 ? [214, 218, 222] : ly >= 5 && ly < 8 ? [[204, 64, 54], [60, 110, 180], [240, 200, 70], [70, 150, 90], [240, 240, 234]][Math.floor(g * 5)] : [182, 188, 194];
      else c = step(ramp('#8a7450', 5, 2), 0.4, x, y, 0.3);
    }
    return c;
  },
  barber(x, y, iy, H2, seed, night) {   // round-topped mirrors in dark wood, red leather chairs on chrome, a check floor - and the pole in the glass
    let c = step(ramp('#e6dcc8', 5, 2), 0.6, x, y, 0.4);
    const pane = Math.floor((x - 4) / 30), lx = (x - 4) % 30, mx = lx - 14.5, mb = Math.floor(H2 * 0.48);
    const arch = (r, t) => iy >= t && iy < mb && Math.abs(mx) < r && (iy >= t + r || Math.hypot(mx, iy - t - r) < r);
    if (arch(9, 3)) c = arch(7, 5) && iy < mb - 2 ? step(ramp('#9ab4c4', 5, 2), 0.72 - iy / H2 * 0.5, x, y, 0.3) : [98, 62, 38];
    else if (iy >= mb && iy < mb + 2 && Math.abs(mx) < 11) c = [98, 62, 38];                                  // the shelf under it
    else if (iy >= H2 * 0.56 && iy < H2 * 0.8 && Math.abs(mx) < 6) c = iy < H2 * 0.62 ? [196, 52, 54] : [164, 38, 44];   // the chair's back and seat
    else if (iy >= H2 * 0.68 && iy < H2 * 0.74 && Math.abs(mx) < 9) c = MAT.chrome[3];                         // its arms
    else if (iy >= H2 * 0.8 && iy < H2 * 0.9 && (Math.abs(mx) < 1.5 || iy >= H2 * 0.86 && Math.abs(mx) < 5)) c = MAT.chrome[2];   // its foot
    if (iy >= H2 * 0.9) c = (((x >> 2) + (iy >> 2)) & 1) ? [34, 32, 34] : [232, 230, 224];
    if (pane % 3 === 1 && lx >= 24 && lx < 29 && iy >= 3 && iy < H2 * 0.72) {                                   // the pole: red, white and blue, capped in chrome
      const t = iy - 3, n = Math.floor(H2 * 0.72) - 3;
      if (t < 3 || t >= n - 3) c = MAT.chrome[3];
      else { const s = (lx + iy) % 9; c = s < 3 ? [220, 50, 54] : s < 6 ? [246, 246, 242] : [50, 84, 190]; HOT = [...c, 70 + night * 110]; }
    }
    return c;
  },
  sports(x, y, iy, H2, seed) {   // pennants along the top, a rail of team shirts, the balls on the shelf under them
    let c = step(ramp('#d6d2c6', 5, 2), 0.6, x, y, 0.4);
    const pen = H2 >= 34 ? 9 : 0, top = pen + 15;   // (no room for the pennants under an awning)
    if (iy < pen) { const lx = (x - 4) % 10, k = Math.floor((x - 4) / 10); if (iy >= 1 && Math.abs(lx - 4.5) < (9 - iy) * 0.55) c = TEAM[Math.floor(hash(k, 2, seed + 27) * 6)]; }
    else if (iy < top) {
      const lx = (x - 4) % 15, k = Math.floor((x - 4) / 15), ly = iy - pen - 1, col = TEAM[Math.floor(hash(k, 3, seed + 29) * 6)];
      if (ly < 1) c = MAT.chrome[2];
      else if (ly >= 2 && ly < 14 && (lx >= 3 && lx < 12 || ly < 6 && lx >= 1 && lx < 14) && !(ly < 4 && lx >= 6 && lx < 9)) c = ly >= 6 && ly < 11 && lx >= 6 && lx < 9 ? [246, 246, 240] : ly === 13 ? col.map((v) => v * 0.75) : col;
    } else {
      const ly = iy - top, lx = (x - 4) % 10, k = Math.floor((x - 4) / 10), g = hash(k, 4, seed + 31), r = Math.hypot(lx - 4.5, ly - 6.5);
      if (ly < 2) c = step(ramp('#8a6a48', 5, 2), 0.6, x, y, 0);
      else if (r < 4.4 && ly < 12) c = g > 0.62 ? (lx === 4 || lx === 5 || ly === 6 ? [130, 64, 30] : [230, 124, 50]) : g > 0.3 ? (((lx >> 1) + (ly >> 1)) % 3 === 0 ? [44, 44, 50] : [244, 244, 240]) : (ly === 6 || ly === 7 ? [240, 238, 230] : [150, 90, 52]);
      else if (ly >= 12) c = step(ramp('#8a6a48', 5, 2), 0.4, x, y, 0.2);
    }
    return c;
  },
  tackle(x, y, iy, H2, seed) {   // rods stood along the wall, a net hung up, floats and coolers under them
    let c = step(ramp('#6e8c8a', 5, 2), 0.46 + (iy / H2) * 0.14, x, y, 0.5);
    const pane = Math.floor((x - 4) / 30), lx = (x - 4) % 30, top = Math.floor(H2 * 0.6);
    if (iy < top) {
      if (pane % 3 === 2) { if (iy > 2 && lx > 3 && lx < 27 && ((lx + iy) % 6 < 2 || (lx - iy + 60) % 6 < 2)) c = [226, 218, 190]; }             // the net
      else { const rod = Math.floor(lx / 6), rx = lx % 6, t0 = 2 + Math.floor(hash(pane, rod, seed + 33) * 6); if (rx >= 2 && rx < 4 && iy >= t0) c = iy < t0 + 5 ? [206, 204, 196] : iy >= top - 9 && iy < top - 5 ? ((rod + pane) & 1 ? [210, 62, 50] : [60, 110, 176]) : [50, 40, 34]; }
    } else if (iy < top + 2) c = step(ramp('#8a6a48', 5, 2), 0.6, x, y, 0);
    else {
      const ly = iy - top - 2, cx = (x - 4) % 10, bx = (x - 4) % 20, k = Math.floor((x - 4) / 20);
      if (ly < 8) { if (Math.hypot(cx - 4.5, ly - 3.5) < 3.6) c = ly < 4 ? [224, 66, 48] : [246, 244, 238]; }                                           // the floats
      else if (bx >= 2 && bx < 18) c = k & 1 ? (ly < 10 ? [50, 96, 70] : [70, 130, 92]) : (ly < 10 ? [60, 112, 176] : [234, 240, 242]);                // a tackle box, a cooler
    }
    return c;
  },
  bakery(x, y, iy, H2, seed) {   // loaves on the racks, the cakes in the glass case
    let c = step(ramp('#a8744a', 5, 2), 0.5, x, y, 0.3);
    const top = Math.floor((H2 - 15) / 11) * 11;
    if (iy < top) {
      const sh = iy % 11, lx = (x - 4) % 10, g = hash(Math.floor((x - 4) / 10), (iy / 11) | 0, seed + 35), ex = (lx - 4.5) / 4.8, ey = (sh - 5) / 3.8;
      if (sh >= 9) c = [222, 180, 122];
      else if (g > 0.12 && ex * ex + ey * ey < 1) c = sh < 4 ? [250, 214, 140] : sh >= 7 ? [190, 124, 58] : ((lx === 3 || lx === 6) && sh < 6 ? [196, 130, 60] : [236, 184, 104]);
    } else if (iy < top + 2) c = MAT.chrome[3];
    else if (iy < top + 14) {
      const ly = iy - top - 2, lx = (x - 4) % 10, g = hash(Math.floor((x - 4) / 10), 7, seed + 37);
      c = [214, 228, 228];
      if (lx >= 1 && lx < 9 && ly >= 4 && ly < 11) c = ly < 7 ? (g > 0.62 ? [255, 250, 240] : g > 0.3 ? [244, 150, 172] : [104, 62, 40]) : [226, 174, 106];
      else if (lx >= 4 && lx < 6 && ly >= 2 && ly < 4 && g > 0.3) c = [216, 44, 58];
    } else c = step(ramp('#f0ece0', 5, 2), 0.6, x, y, 0.2);
    return c;
  },
  clinic(x, y, iy, H2, seed) {   // a waiting room: the strip lights, the desk, posters over a row of chairs, a plant
    let c = step(ramp('#dbe6ea', 5, 2), 0.62, x, y, 0.3);
    const pane = Math.floor((x - 4) / 30), lx = (x - 4) % 30;
    if (iy < 3) c = lx > 5 && lx < 25 ? [252, 252, 246] : [190, 200, 204];
    else if (iy >= H2 * 0.88) c = [196, 206, 210];
    else if (pane % 3 === 0) {
      const ax = lx - 10, ay = iy - 5;
      if (iy >= H2 * 0.56) c = iy < H2 * 0.56 + 2 ? [246, 248, 248] : [70, 130, 180];
      else if (ax >= -2 && ax < 12 && ay >= -1 && ay < 9) c = ax >= 0 && ax < 10 && ay >= 0 && ay < 8 && (ax >= 3 && ax < 7 || ay >= 2 && ay < 6) ? [60, 140, 196] : [248, 248, 244];
    } else {
      const cx = lx % 10, ly = iy - Math.floor(H2 * 0.58);
      if (ly >= 0 && ly < 12 && lx < 30) { if (cx >= 1 && cx < 9 && ly < 8) c = ly < 5 ? [76, 158, 166] : [56, 126, 136]; else if ((cx === 2 || cx === 7) && ly >= 8) c = [124, 132, 138]; }
      else if (pane % 3 === 1 && lx >= 6 && lx < 18 && iy >= 4 && iy < 14) c = iy < 8 ? [[224, 96, 96], [86, 170, 160], [240, 200, 90]][pane % 3] : ((iy & 3) === 0 && lx > 7 && lx < 16 ? [170, 176, 180] : [248, 248, 244]);
      if (pane % 3 === 2 && lx >= 20 && lx < 28) { if (iy >= H2 * 0.7 && iy < H2 * 0.88) c = [176, 104, 62]; else if (Math.hypot(lx - 24, iy - H2 * 0.56) < 6) c = (lx + iy) % 3 === 0 ? [50, 110, 64] : [78, 150, 88]; }
    }
    return c;
  },
  jeweller(x, y, iy, H2, seed, night) {   // dark velvet: necklaces on their busts, rings on the stands, the stones under the spots
    let c = step(ramp('#2c2540', 5, 2), 0.42 + (iy / H2) * 0.12, x, y, 0.5);
    const lx = (x - 4) % 15, k = Math.floor((x - 4) / 15), g = hash(k, 5, seed + 39), tall = H2 >= 34, top = tall ? 23 : 14, mx = lx - 7, ly = iy - (tall ? 5 : 1);
    const gem = () => { c = GEMS[Math.floor(hash(x >> 1, iy >> 1, seed + 41) * 5)]; HOT = [...c, 90 + night * 110]; };
    if (iy < 3) { if (lx >= 6 && lx < 9) { c = [255, 244, 210]; HOT = [255, 236, 190, 120 + night * 60]; } else c = [52, 48, 62]; }
    else if (iy < top) {
      if (g > 0.42 && tall) {
        if (ly >= 1 && ly < 15 && Math.abs(mx) < (ly < 4 ? 2 : Math.min(6, 2 + (ly - 4)))) { c = [238, 230, 216]; if (ly >= 5 && ly < 12 && Math.abs(Math.abs(mx) - (11 - ly) * 0.75) < 1) c = [246, 212, 96]; if (ly >= 11 && ly < 13 && Math.abs(mx) < 1.5) gem(); }
      } else if (ly >= 3 && ly < 15 && lx >= 2 && lx < 13) {
        const sx = (lx - 2) % 4, sy = (ly - 3) % 4;
        if (sy >= 2 && sx < 2) c = [246, 212, 96]; else if (sy < 2 && sx < 2) gem(); else c = [58, 50, 80];
      }
    } else if (iy < top + 2) c = [222, 186, 92];
    else if (iy < top + 12) { const sx = (x - 4) % 6, sy = (iy - top - 2) % 5; c = [40, 36, 60]; if (sx >= 2 && sx < 4 && sy >= 2 && sy < 4) gem(); }
    else c = step(ramp('#5a4230', 5, 2), 0.5, x, y, 0.3);
    return c;
  },
};
// every window storefront draws: the fourteen painted in it, these, and a mart's shelves for any other
export const WINDOWS = ['arcade', 'bar', 'lobby', 'liquor', 'pawn', 'diner', 'cafe', 'books', 'records', 'laundry', 'clothes', 'florist', 'gallery', 'salon', ...Object.keys(GOODS), 'mart'];

function storefront(G, w, d, H, gH, spec, seed, night, fy) {
  const shop = spec.shop, y0 = d + H, wk = shop.goods || shop.kind, aw = shop.awning ? AWNING_HIDES : 0;
  const winTop = fy(gH - signLift(spec) - 18), winBot = y0 - 7;
  const doorW = shop.doorW || (shop.kind === 'arcade' ? 30 : 22), doorX = shop.door === 'right' ? w - doorW - 10 : shop.door === 'left' ? 10 : (shop.door | 0);
  // (a flat over the shop - shop.flat { x, w, h, pier }: a pier of the building's own wall at that end of the front, the
  // flat's painted door in it; the shop's glass, its riser and its awning keep to the shop's side of it)
  const [p0, p1] = flatPier(shop, w), pier = (x) => x >= p0 && x < p1;
  // windows with the interior
  for (let y = winTop; y < winBot; y++) for (let x = 4; x < w - 4; x++) {
    if (x >= doorX - 2 && x < doorX + doorW + 2 || pier(x)) continue;
    const mull = (x - 4) % 30 === 0 || y === winTop || y === winBot - 1;
    if (mull) { setC(G, x, y, step(MAT.metalDark, y === winTop ? 0.25 : 0.55, x, y, 0)); continue; }
    const iy = y - winTop, H2 = winBot - winTop;
    let c, hot = null;
    if (wk === 'arcade') {                                                                   // arcade cabinets with glowing screens
      c = step(ramp('#3a2a5a', 5, 2), 0.3 + (iy / H2) * 0.3, x, y, 0.8);
      const cab = Math.floor((x - 4) / 16), lx = (x - 4) % 16;
      if (lx > 2 && lx < 13 && iy > H2 * 0.2) { const hue = [[255, 80, 200], [80, 220, 255], [255, 220, 80], [120, 255, 140]][cab % 4]; c = iy < H2 * 0.55 && lx > 4 && lx < 11 ? hue : [40, 30, 60]; if (iy < H2 * 0.55 && lx > 4 && lx < 11) glow(G, x, y, [...hue, 100 + night * 120]); }
    } else if (wk === 'bar') {                                                               // a dim bar: a pool table, bottles, warm lamps
      c = step(ramp('#6a4228', 5, 2), 0.3 + (iy / H2) * 0.3, x, y, 0.8);
      if (iy < 4 && (x % 30) < 8) c = [255, 210, 130];
      if (iy > H2 * 0.55 && iy < H2 * 0.8 && Math.abs(((x - 4) % 60) - 30) < 16) c = (Math.abs(((x - 4) % 60) - 30) > 13 || iy < H2 * 0.58 || iy > H2 * 0.77) ? [90, 56, 30] : [40, 120, 70];
      if (iy > H2 * 0.15 && iy < H2 * 0.4 && x % 3 === 0 && (x % 60) > 40) c = [[60, 130, 70], [150, 90, 40], [200, 200, 210]][x % 9 / 3 | 0];
    } else if (wk === 'lobby') {                                                                    // hotel lobby: marble, gold light
      c = step(ramp('#d8b07a', 5, 2), 0.5 + (iy / H2) * 0.3 + ((x >> 3) % 3 === 0 ? -0.1 : 0), x, y, 0.8);
      if (iy < 3) c = step(ramp('#f4e2b0', 5, 2), 0.8, x, y, 0);
      if (iy > 3 && iy < 9 && Math.abs(((x - 4) % 60) - 30) < 6 - (iy - 3)) c = [255, 236, 170];   // chandeliers
      if (iy > H2 * 0.7) c = step(ramp('#7a5236', 5, 2), 0.5, x, y, 0.4);                           // desk / floor
    } else if (wk === 'liquor') {                                                            // rows of bottles
      c = step(ramp('#6a5a4a', 5, 2), 0.35 + (iy / H2) * 0.3, x, y, 0.8);
      const shelf = iy % 11;
      if (shelf === 0) c = MAT.metal[3];
      else if (shelf > 2 && (x % 3) < 2) { const g = hash(x >> 1, (iy / 11) | 0, seed + 3); const B = g > 0.75 ? [60, 130, 70] : g > 0.5 ? [150, 90, 40] : g > 0.3 ? [210, 160, 60] : g > 0.15 ? [200, 210, 214] : [120, 40, 50]; c = shelf === 6 ? [230, 226, 210] : shelf < 4 ? B.map((v) => v * 0.7) : B; }
    } else if (wk === 'pawn') {                                                              // guitars, TVs, gold
      c = step(ramp('#7a6a58', 5, 2), 0.35 + (iy / H2) * 0.3, x, y, 0.8);
      const cell = Math.floor((x - 4) / 14), row = Math.floor(iy / 14), g = hash(cell, row, seed + 5), lx = (x - 4) % 14, ly = iy % 14;
      if (ly === 0) c = MAT.metalDark[3];
      else if (g > 0.66 && lx > 2 && lx < 12 && ly > 2 && ly < 11) { c = (lx === 3 || ly === 3 || lx === 11 || ly === 10) ? [40, 40, 46] : [70, 120, 170]; if (c[2] === 170) glow(G, x, y, [120, 180, 255, 60 + night * 80]); }
      else if (g > 0.4 && Math.abs(lx - 7) < (ly > 7 ? 4 : 2) && ly > 1) c = ly < 7 ? [96, 60, 36] : [176, 100, 44];
      else if (g < 0.15 && ly > 8 && (x + iy) % 3 === 0) c = [240, 206, 90];
    } else if (wk === 'diner' || wk === 'cafe') {
      c = step(ramp('#c08a50', 5, 2), 0.4 + (iy / H2) * 0.35, x, y, 0.8);
      if (iy > H2 * 0.62) c = step(MAT.dinerRed, 0.4 + (x % 16 < 2 ? -0.2 : 0), x, y, 0.4);            // booth seats
      if (iy > H2 * 0.55 && iy < H2 * 0.62) c = MAT.chrome[3];                                          // table tops
      if (iy < 4) c = step(ramp('#e8d8b0', 5, 2), 0.6, x, y, 0.3);                                     // pendant lamps
    } else if (wk === 'books') {                                                             // shelves of spines, a table of new ones
      c = step(ramp('#5a3e2a', 5, 2), 0.35, x, y, 0.6);
      const shelf = iy % 9;
      if (shelf === 0) c = step(ramp('#7a5434', 5, 2), 0.6, x, y, 0);
      else if (iy < H2 * 0.7 && shelf > 1) { const g = hash(x >> 1, (iy / 9) | 0, seed + 7); c = g > 0.12 ? [[150, 50, 44], [40, 70, 120], [60, 110, 70], [200, 180, 120], [110, 60, 90], [210, 120, 50]][Math.floor(g * 60) % 6].map((v) => v * (shelf < 3 ? 0.7 : 1)) : c; }
      else if (iy >= H2 * 0.78) c = (x >> 3) % 2 ? [226, 214, 190] : [120, 150, 180];
    } else if (wk === 'records') {                                                           // posters up top, the bins of sleeves below
      c = step(ramp('#3a3440', 5, 2), 0.35 + (iy / H2) * 0.2, x, y, 0.8);
      const px2 = Math.floor((x - 4) / 22);
      if (iy > 2 && iy < H2 * 0.42 && (x - 4) % 22 > 3 && (x - 4) % 22 < 19) { const g = hash(px2, 1, seed + 9); c = [[220, 70, 60], [240, 200, 70], [60, 160, 200], [230, 120, 180], [90, 200, 120]][Math.floor(g * 5)]; if (((x + iy) % 7) < 2) c = c.map((v) => v * 0.6); }
      else if (iy > H2 * 0.58 && iy < H2 * 0.85) { const g = hash(x >> 2, 3, seed + 11); c = (x % 4) === 0 ? [30, 26, 34] : [[200, 60, 50], [40, 40, 44], [230, 220, 200], [60, 110, 170], [220, 170, 60]][Math.floor(g * 5)]; }
      else if (iy >= H2 * 0.85) c = [120, 84, 52];
    } else if (wk === 'laundry') {                                                           // a row of washers, their round doors, dryers above
      c = step(ramp('#cfd6d8', 5, 2), 0.6, x, y, 0.5);
      const lx = (x - 4) % 20, row = iy < H2 * 0.48 ? 0 : 1, ly = row ? iy - H2 * 0.5 : iy - 2, cy = row ? H2 * 0.23 : H2 * 0.2;
      if (lx < 2) c = [150, 158, 164];
      else if (Math.hypot(lx - 10, ly - cy) < 6) c = Math.hypot(lx - 10, ly - cy) < 4.6 ? (row ? [70, 110, 150] : [60, 64, 72]) : [190, 196, 200];
      else c = row ? [236, 238, 236] : [214, 218, 220];
    } else if (wk === 'clothes') {                                                           // racks of clothes on hangers, a mannequin
      c = step(ramp('#e4dccc', 5, 2), 0.55 + (iy / H2) * 0.15, x, y, 0.6);
      if (iy === 5) c = MAT.chrome[2];
      else if (iy > 5 && iy < H2 * 0.75) { const g = hash(x >> 2, 5, seed + 13); if (g > 0.18) c = [[150, 40, 50], [40, 50, 90], [210, 200, 180], [60, 90, 70], [190, 140, 80], [30, 30, 36], [170, 120, 160]][Math.floor(g * 70) % 7].map((v) => v * (iy > H2 * 0.7 ? 0.8 : 1)); }
      if (Math.abs(((x - 4) % 90) - 70) < 4 && iy > 3) c = iy < 8 ? [230, 214, 196] : [240, 236, 228];
    } else if (wk === 'florist') {                                                           // buckets of flowers, greenery behind
      c = step(ramp('#4a7040', 5, 2), 0.35 + (iy / H2) * 0.25, x, y, 0.8);
      if (iy > H2 * 0.3 && iy < H2 * 0.8 && hash(x >> 1, iy >> 1, seed + 15) > 0.45) c = [[230, 70, 90], [250, 210, 70], [245, 245, 240], [200, 90, 200], [250, 140, 60]][Math.floor(hash(x >> 2, iy >> 2, seed + 16) * 5)];
      if (iy >= H2 * 0.8) c = ((x >> 3) & 1) ? [90, 90, 96] : [150, 110, 70];
    } else if (wk === 'gallery') {                                                           // white walls, canvases hung in a line under the track lights, a plinth
      c = step(ramp('#f2f0ea', 5, 2), 0.62 + (iy / H2) * 0.1, x, y, 0.3);
      const lx = (x - 4) % 46, cw2 = 16 + Math.floor(hash(Math.floor((x - 4) / 46), 2, seed + 17) * 14), g = hash(Math.floor((x - 4) / 46), 3, seed + 19);
      if (iy < 3) c = (x % 12) < 3 ? [255, 240, 200] : [60, 60, 66];                                 // the track and its spots
      else if (lx >= 8 && lx < 8 + cw2 && iy > H2 * 0.18 && iy < H2 * 0.62) {                          // a canvas: bold blocks of colour, a thin frame
        const fr = lx === 8 || lx === 7 + cw2 || iy < H2 * 0.18 + 1.5 || iy > H2 * 0.62 - 1.5;
        const P = [[220, 70, 60], [40, 90, 170], [240, 200, 70], [30, 30, 36], [90, 170, 140], [230, 130, 160]], k = Math.floor(g * 6);
        c = fr ? [40, 36, 34] : (lx - 8) < cw2 * (0.3 + g * 0.4) ? P[k] : (iy > H2 * 0.4 ? P[(k + 2) % 6] : P[(k + 4) % 6]);
      } else if (g > 0.6 && Math.abs(lx - 38) < 4 && iy > H2 * 0.55) c = iy < H2 * 0.7 ? [180, 90, 60] : [236, 234, 228];   // a sculpture on its plinth
      if (iy >= H2 * 0.88) c = step(ramp('#b8b0a4', 5, 2), 0.55, x, y, 0.2);                          // the polished floor
    } else if (wk === 'salon') {                                                             // mirrors along the back, the chairs in front of them
      c = step(ramp('#e8e2dc', 5, 2), 0.6, x, y, 0.4);
      const lx = (x - 4) % 30;
      if (lx > 6 && lx < 24 && iy > 3 && iy < H2 * 0.55) c = (lx > 8 && lx < 22 && iy > 5) ? step(ramp('#a8c0cc', 5, 2), 0.6 - iy / H2 * 0.4, x, y, 0.3) : [200, 170, 110];
      else if (lx > 9 && lx < 21 && iy > H2 * 0.6 && iy < H2 * 0.9) c = [40, 36, 40];
      else if (iy >= H2 * 0.9) c = (((x >> 2) + (iy >> 2)) & 1) ? [30, 30, 32] : [230, 230, 226];
    } else if (GOODS[wk]) { HOT = null; c = GOODS[wk](x, y, Math.max(0, iy - aw), H2 - aw, seed, night); hot = HOT; }
    else {
      c = step(ramp('#a88a64', 5, 2), 0.35 + (iy / H2) * 0.35, x, y, 0.8);
      const shelf = iy % 10;
      if (shelf === 0) c = MAT.metalDark[3];
      else if (shelf < 7) { const g = hash(x >> 1, (iy / 10) | 0, seed); c = g > 0.72 ? [204, 72, 64] : g > 0.52 ? [236, 200, 80] : g > 0.32 ? [76, 146, 204] : g > 0.16 ? [116, 180, 100] : [226, 224, 214]; }
    }
    if (((x + (winBot - y)) % 26) < 3) c = c.map((v) => Math.min(255, v + 36));
    setC(G, x, y, c);
    // lit from inside: the glow carries the room's own colours (warmed), so after dark the interior reads through the
    // glass - shelves, the counter, the booths - rather than one flat bright pane (2026-10-09, R1-C/E)
    glow(G, x, y, [Math.min(255, c[0] * 0.75 + 50), Math.min(255, c[1] * 0.7 + 36), Math.min(255, c[2] * 0.6 + 18), (22 + night * 74) * glowOf(c)]);   // (a pale room's light the least - a clinic's, a gallery's, a laundry's window was a white bar after dark that washed out the name over it: 11-28, St. Neon General)
    if (hot) glow(G, x, y, hot);
    G.flag[y * G.w + x] |= F_GLASS;
  }
  // security grille over the glass (bars), and a neon OPEN sign in the window
  if (shop.grille) for (let y = winTop; y < winBot; y++) for (let x = 4; x < w - 4; x++) {
    if (x >= doorX - 2 && x < doorX + doorW + 2 || pier(x)) continue;
    if ((x - 4) % 5 === 0 || (y - winTop) % 15 === 0) setC(G, x, y, step(MAT.metalDark, (x - 4) % 5 === 0 ? 0.55 : 0.75, x, y, 0));
  }
  // (no people painted in the glass - the owner, 11-26: "We shouldnt have just static humans in windows"; a mannequin
  // is goods. shop.people, shop.clerk and clerkShirt are still in the plans and draw nothing)
  const L = shop.openSign && OPEN_L(), oxAt = openSignX(shop, w);   // (only where it fits beside the door: a kiosk's cut it in half - 11-14)
  if (L && oxAt !== null) {   // a neon OPEN in the window
    const col = shop.openSign.col || [255, 60, 70];
    const ox = oxAt, oy = winTop + (shop.awning ? 15 : 4);   // (under an awning: below its scallops - it's painted after, over the window's head - 11-16, the charter office's OPEN cut in half)
    G.openBox = { x: ox, y: oy, w: L.w * 2, h: L.h * 2 };   // (where it went: the placement lint's signCovered)
    const P = { p: [20, 14, 26], i: col.map((v) => Math.min(255, Math.round(v * 0.5 + 128))), h: [70, 140, 255], f: [70, 140, 255], neon: true };
    paintBoard((x, y, c, e) => facePx(G, x, y, c, e), L, P, ox, oy, { lit: 'neon', night });
  }
  // stall riser under the windows
  for (let y = winBot; y < y0; y++) for (let x = 2; x < w - 2; x++) if (!(x >= doorX && x < doorX + doorW) && !pier(x)) setC(G, x, y, step(wk === 'diner' ? MAT.dinerRed : MAT.stone, 0.4 + (y === winBot ? 0.35 : 0), x, y, 0.4));
  if (shop.live) liveDoor(G, doorX, y0 - 50, doorW, 50, shop.live, night, shop.doorC | 0);
  else door(G, doorX, y0 - 50, doorW, 50, false, night, seed);   // (shut: one the page doesn't open live is never drawn standing open - 12-03; shop.open is the shop's hours, not its door)
  if (shop.kind === 'arcade') arcadeDoor(G, doorX, y0, doorW, night);
  if (shop.flat) flatDoor(G, shop.flat, y0, winTop, night, seed);
  // (the sign itself is painted by makeBuilding once the face is dressed: signBoard)
  // striped fascia band above the windows
  if (!(shop.sign && shop.sign.text) && shop.band) for (let y = winTop - 22; y < winTop - 2; y++) for (let x = 2; x < w - 2; x++) { const k = y - (winTop - 22); setC(G, x, y, k < 3 || k > 17 ? MAT.paintWhiteCar[k < 3 ? 4 : 2] : step(ramp(shop.band[Math.floor((k - 3) / 5) & 1], 5, 2), 0.6 - ((k - 3) % 5 === 4 ? 0.2 : 0), x, y, 0)); }
  // awning: sloped canvas strip, scalloped, in stripes
  if (shop.awning) {
    const [ca, cb] = shop.awning.map((h) => ramp(h, 6, 3));
    // its true height: it leaves the wall just above the windows and slopes down as it reaches out over
    // the pavement (so people under it are covered and it casts its shadow from the right height)
    const top = winTop - 2, depth = 13, vTop = y0 - top + 2;
    // (no awning over a cash machine set in the front - the owner, 11-22, N18: the cloth is open over it, shop.avoid's
    // 'atm' spans)
    const atms = (shop.avoid || []).filter((q) => q[2] === 'atm'), pierA = pier, pierB = (x) => pierA(x) || atms.some(([a, z]) => x >= a - 2 && x < z + 2);
    for (let y = 0; y < depth; y++) for (let x = 0; x < w; x++) {
      if (pierB(x)) continue;
      const Y = top + y, stripe = Math.floor(x / 6) % 2 === 1;
      G.put(x, Y, step(stripe ? cb : ca, 0.8 - y / depth * 0.4, x, Y, 0.5), [0, 0.6, 0.8], vTop - y * 0.3, null, 0);
    }
    for (let x = 0; x < w; x++) { if (pierB(x)) continue; const s = x % 6, len = s === 0 || s === 5 ? 1 : 3; const stripe = Math.floor(x / 6) % 2 === 1; for (let k = 0; k < len; k++) { const Y = top + depth + k; G.put(x, Y, step(stripe ? cb : ca, 0.3 - k * 0.06, x, Y, 0), [0, 1, 0.2], vTop - depth * 0.3 - k, null, 0); } }
  }
  return { winTop };
}
// A flat's own door at a shop front (shop.flat: shared/world3-flatdoors.js says which end, statics.js where along this
// front). flatPier: the wall kept for it - from the door's pier to that end of the front - as [x0, x1), or [0, 0).
export function flatPier(shop, w) {
  const f = shop && shop.flat;
  if (!f) return [0, 0];
  const pr = f.pier ?? 6;
  return f.x + f.w / 2 < w / 2 ? [0, f.x + f.w + pr] : [f.x - pr, w];
}
// does a shop's sign read the same on a board wNew px wide as on one wFull wide - the same face, lines and picture?
export function shopSignFits(sign, wFull, wNew) {
  const A = boardFor(sign, wFull), B = boardFor(sign, wNew);
  return !B.cut && A.face === B.face && A.icon === B.icon && A.h === B.h && A.lines.join('|') === B.lines.join('|');
}
// the door itself: painted, hinged (liveDoor: the page opens it), a stone lintel over it, a lit number plate beside
// its head on the shop's side, a stone step
function flatDoor(G, f, y0, winTop, night, seed) {
  const h = f.h || 46, top = y0 - h;
  liveDoor(G, f.x, top, f.w, h, 'hinge', night, f.c | 0);
  for (let k = 0; k < 3; k++) for (let x = f.x - 2; x < f.x + f.w + 2; x++) setC(G, x, top - 1 - k, step(MAT.stone, 0.85 - k * 0.2, x, k, 0.3));
  for (let x = f.x - 1; x < f.x + f.w + 1; x++) setC(G, x, y0 - 1, step(MAT.stone, 0.7, x, y0, 0.3));
  // a small lamp over the door: a brass shade, its glow after dark
  const lx = f.x + (f.w >> 1) - 2, ly = Math.max(winTop + 1, top - 9);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { setC(G, lx + x, ly + y, y === 0 ? [150, 118, 58] : [250, 226, 150]); if (y) glow(G, lx + x, ly + y, [255, 214, 130, 30 + night * 150]); }
}
const clampI = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v));
const OPEN_L = () => layoutSign('OPEN', 27, { face: 'civic', lines: 1 });
// Where a storefront's neon OPEN goes in its window (facade px from the front's west edge), or null: beside the door on
// its usual side when it fits there, else none; never behind a cash machine or a planter in front of the window
// (shop.avoid: statics.js frontAtms) - then the door's other side, or none (the owner, 11-16: "the open sign on this
// building is covered by this ATM"). statics.js addFrontage keeps its pots off it. -> x | null; openSignW: its width
export const openSignW = () => OPEN_L().w * 2;
export function openSignX(shop, w) {
  if (!shop || !shop.openSign) return null;
  const bw = openSignW(), doorW = shop.doorW || (shop.kind === 'arcade' ? 30 : 22), doorX = shop.door === 'right' ? w - doorW - 10 : shop.door === 'left' ? 10 : (shop.door | 0);
  const fitsAt = (x) => x >= 4 && x + bw <= w - 4, clearOf = (x) => !(shop.avoid || []).some(([a, z]) => x < z && a < x + bw);
  const sides = shop.door === 'right' ? [doorX - 6 - bw, doorX + doorW + 6] : [doorX + doorW + 6, doorX - 6 - bw];
  if (shop.openSign.x !== undefined) { const x = clampI(shop.openSign.x, 4, w - 4 - bw); return clearOf(x) ? x : null; }
  if (!fitsAt(sides[0])) return null;
  return clearOf(sides[0]) ? sides[0] : fitsAt(sides[1]) && clearOf(sides[1]) ? sides[1] : null;
}
// a sign's pixel on the face: its colour and its glow (or none: the wall's or the window's under it put out), and no
// longer glass for the lights
function facePx(G, x, y, c, e) {
  if (!G.inside(x, y)) return;
  const j = (y * G.w + x) * 4;
  G.col[j] = c[0]; G.col[j + 1] = c[1]; G.col[j + 2] = c[2]; G.col[j + 3] = 255;
  if (e) { G.emi[j] = e[0]; G.emi[j + 1] = e[1]; G.emi[j + 2] = e[2]; G.emi[j + 3] = e[3]; } else G.emi[j + 3] = 0;
  G.flag[y * G.w + x] &= ~F_GLASS;
}
// a sign's palette: its trade's (statics.js signStyle), or one made from a plain bg / fg pair with the ink made legible
export function paletteOf(sign) {
  if (sign.pal) return sign.pal;
  return legible(palOf([sign.bg || '#2c2c34', sign.fg || [240, 220, 150]]));
}

// A motel's front (spec.motel = { room: px per room, door: its doors' colour, stair: 'left' | 'right' - the end its stair
// climbs at; the Pink Mile's motels, World v3): every room a door, a window and the AC box under it, a lamp by the door,
// on both floors; the upper floor's open gallery - the slab's edge, the rail, its posts, the columns down between the
// rooms, its shade on the rooms under it - and the stair up to it at one end
function motelFront(G, w, gH, floors, spec, seed, night, fy) {
  const M = spec.motel, SB = 46, stairL = M.stair === 'left', x0 = stairL ? SB : 6, x1 = stairL ? w - 6 : w - SB;
  const n = Math.max(1, Math.round((x1 - x0) / (M.room || 96))), rw = (x1 - x0) / n, DC = ramp(M.door || '#2e8a8a', 5, 2);
  const darken = (x, Y, k) => { if (!G.inside(x, Y)) return; const j = (Y * G.w + x) * 4; G.col[j] *= k; G.col[j + 1] *= k; G.col[j + 2] *= k; };
  for (let f = 0; f < floors; f++) {
    const base = f === 0 ? 0 : gH + (f - 1) * FLOOR;
    for (let i = 0; i < n; i++) {
      const rx = Math.round(x0 + i * rw), dx = rx + 10, wx = rx + Math.round(rw * 0.5) - 2, top = fy(base + 44);
      for (let y = 0; y < 44; y++) for (let x = 0; x < 18; x++) { const X = dx + x, Y = top + y, fr = x < 2 || x >= 16 || y < 2; setC(G, X, Y, fr ? step(MAT.stone, 0.72, X, Y, 0) : step(DC, x === 4 || x === 13 || y === 20 ? 0.3 : 0.62, X, Y, 0.3)); }
      setC(G, dx + 13, top + 24, MAT.chrome ? MAT.chrome[4] : [220, 220, 210]);   // (the knob)
      const lit = hash(i, f, seed + 51) < night * 0.7 + (night > 0 ? 0.1 : 0);
      sash(G, wx, fy(base + 40), 28, 22, lit, seed + i * 3 + f * 17);
      if (rw >= 80) acBox(G, wx + 7, fy(base + 13));
      const lx = dx + 21, ly = fy(base + 38);
      for (let k = 0; k < 4; k++) for (let q = 0; q < 3; q++) { setC(G, lx + q, ly + k, k === 0 ? MAT.metalDark[1] : [250, 226, 160]); if (k) glow(G, lx + q, ly + k, [255, 210, 140, 110 + night * 135]); }
    }
  }
  for (let f = 1; f < floors; f++) {
    const yb = fy(gH + (f - 1) * FLOOR) + 1;   // (the slab's top row)
    for (let k = 1; k <= 12; k++) for (let x = 0; x < w; x++) darken(x, yb + 3 + k, 0.62 + 0.38 * (k / 12));   // (the gallery's shade)
    for (let x = 2; x < w - 2; x++) {
      for (let k = 0; k < 4; k++) setC(G, x, yb + k, step(MAT.stone, k === 0 ? 0.88 : 0.55 - k * 0.08, x, k, 0.3));
      setC(G, x, yb - 15, MAT.metal[4]); setC(G, x, yb - 14, MAT.metal[2]);
      if (x % 5 === 0) for (let k = 1; k < 14; k++) setC(G, x, yb - k, MAT.metal[2]);
    }
    // the columns under the slab, between the rooms
    for (let i = 0; i <= n; i++) { const cx = Math.round(x0 + i * rw) - 2; for (let Y = yb + 4; Y < fy(0); Y++) for (let q = 0; q < 4; q++) setC(G, cx + q, Y, step(MAT.stone, q === 0 ? 0.8 : 0.5, cx + q, Y, 0.2)); }
  }
  // the stair: from the pavement at the building's end up across its bay to the gallery
  if (floors > 1) {
    const yTop = fy(gH) + 1, yBot = fy(0), dir = stairL ? 1 : -1, xa = stairL ? 4 : w - 5, steps = Math.round(gH / 7);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, X = Math.round(xa + dir * t * (SB - 10)), Y = Math.round(yBot - t * (yBot - yTop));
      for (let q = -3; q <= 3; q++) setC(G, X + q, Y, step(MAT.stone, 0.8, X + q, Y, 0.2));   // (a tread)
      for (let k = 1; k < 3; k++) setC(G, X + dir * 3, Y + k, MAT.metalDark[1]);              // (its riser's shadow)
      for (let k = 12; k < 14; k++) setC(G, X, Y - k, MAT.metal[k === 12 ? 2 : 4]);            // (the handrail)
      if (s % 2 === 0) for (let k = 1; k < 12; k++) setC(G, X, Y - k, MAT.metal[2]);
    }
  }
}

function fireEscape(G, xs, yGround, gH, floors, seed) {
  const [x0, wdt] = xs;
  for (let f = 1; f < floors; f++) {
    const yb = yGround - (gH + (f - 1) * FLOOR) + 4;
    // platform with railing
    for (let x = 0; x < wdt; x++) {
      for (let k = 0; k < 3; k++) setC(G, x0 + x, yb - k, k === 0 ? MAT.metalDark[0] : x % 2 ? MAT.metalDark[1] : MAT.metalDark[2]);
      for (const k of [14, 15]) setC(G, x0 + x, yb - k, MAT.metalDark[k === 14 ? 1 : 3]);
      if (x % 4 === 0 || x === wdt - 1) for (let k = 3; k < 14; k++) setC(G, x0 + x, yb - k, MAT.metalDark[1]);
    }
    // potted plants on the platform
    for (let p = 0; p < 2; p++) if (hash(f, p, seed) > 0.35) { const px = x0 + 4 + p * (wdt - 14); for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) setC(G, px + x, yb - 3 - y, step(MAT.terracotta, 0.5 - x * 0.05, x, y, 0)); for (let k = 0; k < 14; k++) { const lx = px + 3 + Math.round((hash(k, f, seed + p) - 0.5) * 9), ly = yb - 8 - Math.floor(hash(f, k, seed + p) * 7); setC(G, lx, ly, MAT.leaf[3 + (k % 3)]); } }
    // stair to the floor below
    if (f > 1) for (let s = 0; s < FLOOR - 4; s++) { const X = x0 + 6 + Math.floor(s * (wdt - 14) / FLOOR), Y = yb + s - 1; setC(G, X, Y, MAT.metalDark[0]); setC(G, X + 1, Y, MAT.metalDark[2]); if (s % 4 === 0) { setC(G, X + 2, Y, MAT.metalDark[1]); setC(G, X + 3, Y, MAT.metalDark[1]); } }
    else for (let s = 0; s < 20; s++) setC(G, x0 + wdt - 6, yb + s, MAT.metalDark[s % 3 === 0 ? 0 : 1]);   // drop ladder
  }
  // laundry hanging off one railing
  const y = yGround - gH - 6;
  for (let k = 0; k < 10; k++) for (let x = 0; x < 7; x++) setC(G, x0 + wdt - 12 + x, y + k, ramp('#e8e4dc', 5, 2)[x === 6 ? 1 : 3]);
}

function neonIcon(G, x0, y0, icon, col, night) {
  const pts = [];
  if (icon === 'cup') {
    for (let x = 0; x <= 16; x++) { pts.push([x + 4, 12]); }
    for (let y = 12; y <= 22; y++) { const s = Math.round((y - 12) * 0.25); pts.push([4 + s, y], [20 - s, y]); }
    for (let x = 6; x <= 18; x++) pts.push([x, 23]);
    for (let a = -1.5; a <= 1.5; a += 0.3) pts.push([21 + Math.round(Math.cos(a) * 3), 16 + Math.round(Math.sin(a) * 3)]);
    for (let x = 0; x <= 24; x++) pts.push([x, 25]);
    for (const sx of [9, 15]) for (let y = 2; y < 10; y++) pts.push([sx + Math.round(Math.sin(y * 0.9) * 1.5), y]);
  } else if (icon === 'skull') {   // a bull skull (the Rusty Spur, task #366): horns sweeping up and out, the long face, two eyes
    for (let t = 0; t <= 1.0001; t += 0.08) { const hx = Math.round(9 * t), hy = Math.round(9 - 7 * t + 5 * t * t * -1 + 3 * t); pts.push([8 - hx, hy], [16 + hx, hy]); }
    for (let y = 8; y <= 24; y++) { const hw = Math.round(5 - (y - 8) * 0.19); pts.push([12 - hw, y], [12 + hw, y]); }
    for (let x = 7; x <= 17; x++) pts.push([x, 8]);
    for (let x = 10; x <= 14; x++) pts.push([x, 24]);
    for (const ex of [9, 15]) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) pts.push([ex - 1 + dx, 13 + dy]);
    pts.push([11, 21], [13, 21]);
  } else {
    for (let k = 0; k < 18; k++) pts.push([12 + Math.round(Math.sin(k / 6)), 22 - k]);
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 0.3], [1, 0.3], [0, -1.2]]) for (let k = 1; k < 9; k++) pts.push([12 + Math.round(dx * k), 4 + Math.round(dy * k * 0.6 + k * k * 0.06)]);
  }
  // dark backing plate
  for (let y = -2; y < 28; y++) for (let x = -2; x < 28; x++) if (G.inside(x0 + x, y0 + y) && hash(x, y, 1) < 0) setC(G, x0 + x, y0 + y, [30, 30, 40]);
  for (const [x, y] of pts) { const X = x0 + x, Y = y0 + y; setC(G, X, Y, col.map((v) => Math.min(255, v * 0.55 + 115))); glow(G, X, Y, [col[0], col[1], col[2], 170 + night * 85]); }
}

// ---- weathering, graffiti and signs -----------------------------------------------------------------
// plywood boards nailed over a window
function boards(G, x0, y0, w, h, seed) {
  for (let y = -1; y < h + 1; y++) for (let x = -1; x < w + 1; x++) {
    const X = x0 + x, Y = y0 + y, plank = Math.floor((y + 1) / 6), ly = (y + 1) % 6;
    let t = 0.55 + (hash(plank, 0, seed) - 0.5) * 0.3 + (vnoise(X, Y, 5, seed) - 0.5) * 0.15;
    if (ly === 0) t -= 0.3; if (ly === 1) t += 0.1;
    if ((x === 1 || x === w - 2) && ly === 3) t = 0.05;                    // nail heads
    setC(G, X, Y, step(ramp('#a8865a', 6, 3), t, X, Y, 0.4));
  }
}
function shutters(G, x0, y0, w, h, color) {
  const R = ramp(color, 5, 2);
  for (const sx of [x0 - 7, x0 + w + 1]) for (let y = 0; y < h; y++) for (let x = 0; x < 6; x++) {
    const edge = x === 0 || x === 5 || y === 0 || y === h - 1;
    setC(G, sx + x, y0 + y, step(R, edge ? 0.25 : y % 3 === 0 ? 0.35 : 0.65, sx + x, y, 0));
  }
}
// streaks of dirt washing down from the roof and sills, and a grimy base
function grime(G, w, d, H, k, seed) {
  for (let x = 0; x < w; x++) {
    const streak = vnoise(x, 0, 3, seed + 71) > 1 - k * 0.45 ? vnoise(x, 1, 7, seed + 72) * H * 0.7 : 0;
    for (let r = 0; r < H; r++) {
      const Y = d + r, j = (Y * G.w + x) * 4;
      if (!G.col[j + 3] || (G.flag[Y * G.w + x] & F_GLASS)) continue;
      let m = 1;
      if (r < streak) m -= (1 - r / streak) * 0.22 * k;
      if (r > H - 12) m -= ((r - (H - 12)) / 12) * 0.25 * k;
      if (vnoise(x, r, 6, seed + 73) > 0.8) m -= 0.1 * k;
      G.col[j] *= m; G.col[j + 1] *= m; G.col[j + 2] *= m * 1.02;
    }
  }
}
const SPRAY = [[156, 92, 210], [70, 180, 200], [226, 80, 84], [244, 236, 224], [244, 206, 70], [96, 206, 120], [240, 120, 180]];
// a graffiti piece: bubble letters (text) or a scribbled tag, with outline, highlight and drips
function tag(G, x0, yb, seed, text) {
  const W = 96, Hh = 34, M = new Uint8Array(W * Hh);
  const disc = (cx, cy, r) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (x >= 0 && y >= 0 && x < W && y < Hh && (x - cx) ** 2 + (y - cy) ** 2 <= r * r) M[y * W + x] = 1; };
  if (text) {
    const sx = Math.min(5, Math.floor((W - 8) / Math.max(1, text.length * 4)));
    drawText((px, py) => disc(px + 0.5, py + 0.5 + Math.sin(px * 0.3 + seed) * 1.5, sx * 0.62), text, 4, 4, { sx, sy: 5, gap: 1 });
  } else {
    let x = 6, y = 18;
    const n = 30 + Math.floor(hash(seed, 1, 3) * 30);
    for (let i = 0; i < n; i++) { const a = Math.sin(i * 0.7 + seed) * 1.9 + (hash(i, seed, 5) - 0.5) * 1.5; x += 2.2; y += Math.sin(a) * 3.2; y = Math.max(6, Math.min(Hh - 8, y)); disc(x, y, 2 + (i % 9 === 0 ? 1.5 : 0)); if (x > W - 10) break; }
  }
  const fill = SPRAY[Math.floor(hash(seed, 2, 7) * SPRAY.length)], line = [28, 22, 38], hi = fill.map((v) => Math.min(255, v + 70));
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < Hh && M[y * W + x];
  for (let y = -1; y < Hh + 6; y++) for (let x = -1; x <= W; x++) {
    const X = x0 + x, Y = yb - Hh + y;
    if (!G.inside(X, Y) || !G.col[(Y * G.w + X) * 4 + 3] || (G.flag[Y * G.w + X] & F_GLASS)) continue;
    let c = null;
    if (at(x, y)) c = !at(x - 1, y - 1) ? hi : step(ramp(fill, 5, 2), 0.7 - y / Hh * 0.35, X, Y, 0.5);
    else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) c = line;
    else if (y >= Hh - 6 && hash(x, 0, seed) > 0.86 && at(x, Hh - 8) && y < Hh - 6 + hash(x, 1, seed) * 10) c = fill;   // drips
    if (c) setC(G, X, Y, c);
  }
}
// ivy climbing from the pavement and trailing from the roofline
function ivy(G, w, d, H, k, seed) {
  const leaf = (X, Y) => { if (!G.inside(X, Y) || !G.col[(Y * G.w + X) * 4 + 3]) return; setC(G, X, Y, MAT.leaf[Math.min(6, 1 + Math.floor(hash(X, Y, seed) * 4))]); setN(G, X, Y, [0, 0.75, 0.66]); G.flag[Y * G.w + X] |= F_LEAF; };
  const n = Math.round(w / 60 * k * 3) + 1;
  for (let v = 0; v < n; v++) {
    let x = hash(v, 1, seed + 81) * w, y = d + H - 1;
    const up = H * (0.35 + hash(v, 2, seed + 81) * 0.6);
    for (let s = 0; s < up; s++) {
      x += (hash(s, v, seed + 82) - 0.5) * 1.6; y -= 1;
      for (let q = 0; q < 3; q++) if (hash(s, q, seed + v) > 0.45) leaf(Math.round(x + (hash(q, s, v) - 0.5) * 7), Math.round(y + (hash(s, q, 9) - 0.5) * 3));
    }
  }
  for (let x = 0; x < w; x++) if (vnoise(x, 0, 9, seed + 83) > 1 - k * 0.6) { const len = vnoise(x, 2, 4, seed + 84) * 26 * k; for (let r = 0; r < len; r++) if (hash(x, r, seed) > 0.25) leaf(x, d + 8 + r); }
}
// a painted mural: a sunset with palms (x, w on the facade, h tall, standing on the pavement)
function mural(G, m, yGround, seed) {
  const { x: x0, w, h } = m, k = m.kind || 'sunset';
  const cl = (c) => c.map((v) => Math.max(0, Math.min(255, v | 0)));
  // (MU1's kinds, invented: a sunset over palms, a breaking wave, big flowers, bold chevrons, a tiger, a night skyline,
  // koi in a pond - painted on the wall, edge to edge)
  const fl = [[230, 70, 90], [250, 190, 60], [240, 240, 236], [190, 90, 210], [250, 130, 50]], geo = [[226, 176, 60], [40, 140, 140], [230, 110, 90], [36, 50, 90], [240, 230, 210]];
  const blooms = [], fish = [], blds = [];
  if (k === 'flowers') for (let i = 0; i < Math.max(3, Math.floor(w / 46)); i++) blooms.push([12 + hash(i, 1, seed) * (w - 24), 12 + hash(i, 2, seed) * (h - 24), 9 + hash(i, 3, seed) * 9, fl[i % fl.length]]);
  if (k === 'koi') for (let i = 0; i < Math.max(2, Math.floor(w / 60)); i++) fish.push([20 + hash(i, 4, seed) * (w - 40), 14 + hash(i, 5, seed) * (h - 28), hash(i, 6, seed) * 6.28, i % 3]);
  if (k === 'skyline') for (let x = 0; x < w;) { const bw = 10 + Math.floor(hash(x, 7, seed) * 18); blds.push([x, bw, h * (0.3 + hash(x, 8, seed) * 0.45)]); x += bw + 1; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = yGround - h + y, t = y / h;
    let c;
    if (k === 'waves') {
      const v = y + Math.sin(x * 0.07 + seed) * h * 0.12 + Math.sin(x * 0.19) * 3, band = Math.floor(v / (h / 6)), f = (v % (h / 6)) / (h / 6);
      c = [[24, 50, 110], [30, 80, 150], [40, 110, 180], [60, 150, 200], [30, 80, 150], [20, 40, 90], [20, 40, 90]][Math.max(0, Math.min(6, band))];
      if (f < 0.14 && band > 0) c = [236, 242, 246];
      if (t < 0.18) c = [240, 220, 180];
    } else if (k === 'flowers') {
      c = (x + y) % 9 < 2 ? [40, 90, 60] : [30, 70, 50];
      for (const [bx, by, r, col] of blooms) { const dx = x - bx, dy = y - by, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); if (d < r * (0.62 + 0.38 * Math.abs(Math.cos(a * 2.5)))) c = d < r * 0.28 ? [250, 210, 60] : col.map((v) => v * (0.8 + 0.2 * (1 - d / r))); }
    } else if (k === 'geo') {
      const v = Math.floor((x + Math.abs((y % 40) - 20) * 1.4) / 18);
      c = geo[((v % 5) + 5) % 5];
      if (((x + Math.abs((y % 40) - 20) * 1.4) % 18) < 2) c = [30, 26, 34];
    } else if (k === 'tiger') {
      c = [232, 128, 40];
      const st = Math.sin(x * 0.23 + Math.sin(y * 0.11 + seed) * 2.2);
      if (st > 0.72 && Math.abs(x - w / 2) > w * 0.08) c = [26, 20, 22];
      if (Math.abs(x - w / 2) < w * 0.12 && t > 0.45) c = [244, 236, 220];
      for (const ex of [w / 2 - w * 0.13, w / 2 + w * 0.13]) { const d = Math.hypot((x - ex) / 1.6, y - h * 0.34); if (d < 5) c = d < 2.2 ? [20, 20, 20] : [200, 230, 70]; }
      if (Math.hypot(x - w / 2, (y - h * 0.62) * 1.4) < 4) c = [190, 80, 90];
    } else if (k === 'skyline') {
      c = [70 + t * 170, 50 + t * 80, 120 - t * 40];
      if (hash(x, y, seed) > 0.992 && t < 0.5) c = [250, 246, 220];
      if (Math.hypot(x - w * 0.78, y - h * 0.22) < 8) c = [250, 240, 200];
      for (const [bx, bw, bh] of blds) if (x >= bx && x < bx + bw && y > h - bh) c = (x - bx) % 4 === 1 && (y % 6) === 2 && hash(x, y, seed + 3) > 0.35 ? [250, 210, 110] : [40, 30, 62];
    } else if (k === 'koi') {
      c = [40, 120 + Math.sin((x + y) * 0.2) * 12, 130];
      if (Math.sin(Math.hypot(x - w * 0.3, y - h * 0.4) * 0.5) > 0.94) c = [90, 170, 170];
      if (Math.hypot(x - w * 0.82, y - h * 0.7) < 9 || Math.hypot(x - w * 0.12, y - h * 0.25) < 7) c = [60, 140, 60];
      for (const [fx, fy, a, v] of fish) { const dx = (x - fx) * Math.cos(a) + (y - fy) * Math.sin(a), dy = -(x - fx) * Math.sin(a) + (y - fy) * Math.cos(a); if ((dx / 11) ** 2 + (dy / 4.5) ** 2 < 1 || (dx < -9 && dx > -15 && Math.abs(dy) < (-9 - dx) * 0.8)) c = v === 1 || (v === 2 && dx > 2) ? [244, 240, 232] : [240, 110, 40]; }
    } else {
      c = t < 0.6 ? [255 - t * 120, 120 + t * 80, 140 - t * 60] : [70, 50 + t * 40, 110];
      const sun = Math.hypot(x - w * 0.6, y - h * 0.58);
      if (sun < h * 0.22 && t < 0.62) c = [255, 210 - sun, 90];
      if (t > 0.6 && t < 0.63) c = [255, 170, 90];
      for (const px of [w * 0.2, w * 0.82]) { if (Math.abs(x - px - (h - y) * 0.08) < 1.5 && t > 0.3) c = [30, 24, 40]; if (Math.abs(y - h * 0.3) < 4 - Math.abs(x - px) * 0.25 && Math.abs(x - px) < 14) c = [30, 24, 40]; }
    }
    if (m.text && t > 0.72) c = [44, 30, 70];
    setC(G, X, Y, cl(c));
  }
  if (m.text) drawText((px, py) => setC(G, px, py, [250, 236, 210]), m.text, x0 + 6, yGround - Math.round(h * 0.24), { sx: 2, sy: 2, gap: 1 });
}
// a shop's sign board (wave A1, signfont.js): the trade's face and palette (statics.js signStyle) or a plain bg / fg
// pair made legible, the icon's tile beside the words, one line or two - every letter whole art pixels; lit after dark
// by how the trade's sign is lit (a lightbox, lit letters, tubes, lamps on it). yBot: the row under the board.
function signBox(sign, x0, yBot, w) {   // (where signBoard puts it: { x, y, w, h })
  const L = boardFor(sign, w), y0 = Math.floor((yBot - L.h * 2) / 2) * 2;
  return paintBoard(() => {}, L, paletteOf(sign), Math.floor(x0 / 2) * 2, y0, { lit: false, night: 0 });
}
function signBoard(G, sign, x0, yBot, w, night) {
  const L = boardFor(sign, w), y0 = Math.floor((yBot - L.h * 2) / 2) * 2;
  const mode = sign.lit === false ? false : sign.glow || (sign.neon ? 'neon' : 'ink');
  const box = paintBoard((x, y, c, e) => facePx(G, x, y, c, e), L, paletteOf(sign), Math.floor(x0 / 2) * 2, y0, { lit: mode, night, bulbs: sign.bulbs });
  G.signBox = { ...box, lay: L };   // (where it went: test/signs.test.js reads it back through the bake)
  audit(G, 'sign', sign.text, box.x, box.y, box.x + box.w, box.y + box.h, true);
}

// (the lint's ear on the lettering: tools/textaudit.mjs, textClipped)
let TAP = null;
export const tapText = (f) => { TAP = f; };
const audit = (...a) => TAP && TAP(...a);
// a classical portico on the facade: columns standing proud of a shaded recess, an entablature with an
// inscription and a pediment above (p: { x, w, cols, text })
function portico(G, p, d, H, cornice) {
  // (over what's behind it, a lit window's glow too: BAN K at First Pixel Bank, 11-15)
  const setC = (G2, x, y, c) => facePx(G2, x, y, c, null);
  const yG = d + H, top = H - cornice, entH = p.text ? 20 : 16, pedH = Math.min(30, Math.floor(p.w * 0.16)), ent0 = top - pedH - entH;
  const S = ramp('#d8cfbc', 6, 3);
  // recess behind the columns
  for (let v = 4; v < ent0; v++) for (let x = p.x + 4; x < p.x + p.w - 4; x++) { const Y = yG - v, j = (Y * G.w + x) * 4; if (G.inside(x, Y)) { G.col[j] *= 0.62; G.col[j + 1] *= 0.6; G.col[j + 2] *= 0.66; } }
  const n = p.cols || 4, cw = 12, gap = (p.w - 8 - n * cw) / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const cx = p.x + 4 + i * (cw + gap);
    for (let v = 0; v < ent0; v++) for (let x = 0; x < cw; x++) {
      const u = (x + 0.5) / cw * 2 - 1, cap = v > ent0 - 6, base = v < 6, fl = (x % 3 === 1) && !cap && !base;
      const w = cap || base ? 1 : 0.86;
      if (Math.abs(u) > w + (cap || base ? 0.2 : 0)) continue;
      setC(G, cx + x, yG - v, step(S, 0.66 - u * 0.36 + (cap ? 0.15 : 0) - (fl ? 0.12 : 0), cx + x, v, 0.4));
      setN(G, cx + x, yG - v, [u * 0.8, 0.6, 0]);
    }
  }
  // entablature with lettering
  for (let v = ent0; v < ent0 + entH; v++) for (let x = p.x; x < p.x + p.w; x++) setC(G, x, yG - v, step(S, v === ent0 || v === ent0 + entH - 1 ? 0.35 : 0.62, x, v, 0.3));
  // the inscription cut in Serif Caps (dark in the stone, a lit lip under each stroke); Civic Sans when it's long; none
  // when even that won't fit
  if (p.text) {
    const fk = lineMask(p.text, 'serif').w * 2 <= p.w - 8 ? 'serif' : lineMask(p.text, 'civic').w * 2 <= p.w - 8 ? 'civic' : null;
    if (fk) { const M = lineMask(p.text, fk), tx = p.x + Math.floor((p.w - M.w * 2) / 2), ty = yG - ent0 - entH + Math.floor((entH - M.h * 2) / 2); paintLine((x, y, c) => setC(G, x, y, c), p.text, fk, tx, ty, { 1: S[0], 5: S[5] }); audit(G, 'portico', p.text, tx, ty, tx + M.w * 2, ty + M.h * 2); }
  }
  // pediment
  for (let v = ent0 + entH; v < top; v++) { const t = (v - ent0 - entH) / pedH, half = (p.w / 2) * (1 - t); for (let x = Math.round(p.x + p.w / 2 - half); x < p.x + p.w / 2 + half; x++) { const edge = x < p.x + p.w / 2 - half + 3 || x > p.x + p.w / 2 + half - 3 || v === ent0 + entH; setC(G, x, yG - v, step(S, edge ? 0.75 : 0.45, x, v, 0.3)); } }
}
// a plaque or lettered panel on the wall (p: { text, x | cx (its left, or its centre), v (its foot above the pavement),
// face, pal | bg + fg, icon, glow, lit }): a small board in its face (Civic Sans at one art px by default; the neon
// plaques in Neon Tube) as wide as its words, on two lines when the wall is narrow
function plaqueLayout(p, W) {
  const fk = p.face || (p.bg === '#1c1a28' ? 'neon' : 'civic'), maxA = Math.floor(Math.min(W - 8, p.maxW || 1e9) / 2), opt = { face: fk, icon: p.icon || null, lines: p.lines || 2 };
  const L0 = layoutSign(p.text, maxA, opt), tight = Math.min(maxA, L0.cw + 4 + (L0.icon ? 10 : 0)), L = layoutSign(p.text, Math.max(tight, p.w ? Math.floor(p.w / 2) : 0), opt);
  const bw = L.w * 2, cx = p.cx ?? (p.x + (p.w || bw) / 2), x0 = Math.floor(clampI(p.cx === undefined && !p.w ? p.x : Math.round(cx - bw / 2), 4, W - 4 - bw) / 2) * 2;
  return { fk, L, x0, bw };
}
function plaque(G, p, yG, night) {
  const { fk, L, x0 } = plaqueLayout(p, G.w), y0 = Math.floor((yG - p.v - L.h * 2) / 2) * 2;
  const P = p.pal || (fk === 'neon' ? neonPal(p.fg || [255, 80, 200]) : paletteOf({ bg: p.bg || '#f4f2ea', fg: p.fg || [40, 36, 32] }));
  const box = paintBoard((x, y, c, e) => facePx(G, x, y, c, e), L, P, x0, y0, { lit: p.lit ? p.glow || (fk === 'neon' ? 'neon' : 'panel') : false, night, bulbs: p.bulbs });
  if (box) audit(G, 'plaque', p.text, box.x, box.y, box.x + box.w, box.y + box.h, !!p.lit);
}
// Where a facade's lettered boards stand on it, in its own px: [x0, v0, x1, v1] (v up from the pavement) - a plaque's
// board (plaque above) and a blade sign (blade below; H the wall's height: the letters it has room for)
export function plaqueBox(p, W) { const { L, x0, bw } = plaqueLayout(p, W); return [x0, p.v, x0 + bw, p.v + L.h * 2]; }
export function bladeBox(b, H = 999) {
  const n = Math.min(String(b.text || '').length, 8, Math.max(0, Math.floor((H - b.v - 10) / 16)));
  return n ? [Math.floor(b.x / 2) * 2 - 4, b.v, Math.floor(b.x / 2) * 2 + 22, b.v + (n * 8 + 5) * 2] : null;
}
// No board over another on one front (the owner, 11-14: Westside Clinic's name half hidden behind its EMERGENCY sign):
// a plaque that overlaps one lower down stands clear above it (4 px between); a blade sign over a plaque goes to the
// other end of the wall, or down when neither end is clear. spec: a makeBuilding spec, changed in place.
export function unstackSigns(spec) {
  const P = (spec.plaques || []).filter((p) => p && p.text && p.v !== undefined).sort((a, b) => a.v - b.v), W = spec.w, gap = 4;
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const done = [];
  for (const p of P) {
    for (let k = 0; k < 8; k++) {
      const r = plaqueBox(p, W), under = done.find((q) => hit(r, [q[0], q[1], q[2], q[3] + gap]));
      if (!under) break;
      p.v = under[3] + gap;
    }
    done.push(plaqueBox(p, W));
  }
  if (!spec.blades || !done.length) return spec;
  const H = buildingH(spec);
  spec.blades = spec.blades.filter((b) => {
    const clear = (bb) => !bb || !done.some((q) => hit(bb, q));
    if (clear(bladeBox(b, H))) return true;
    const other = { ...b, x: b.x < W / 2 ? W - 32 : 10 };
    if (W >= 90 && clear(bladeBox(other, H))) { b.x = other.x; return true; }
    return false;
  });
  return spec;
}
const neonPal = (h) => ({ p: [22, 18, 30], i: h.map((q) => Math.min(255, Math.round(q * 0.35 + 170))), h, f: [40, 34, 48], neon: true, t: [[22, 18, 30], h, h, [10, 8, 14]] });
// a vertical blade sign: letters stacked top to bottom (Civic Sans, 7 art px tall, 8 apart) in a dark frame with a lit
// tube round it, on two brackets; or painted (b.paint: by day, its own colours, no tube). b: { text, x, v (its foot
// above the pavement), col: [r,g,b] }. As many letters as the wall has room for above it.
function blade(G, b, yG, night, H = 999) {
  const room = Math.floor((H - b.v - 10) / 16);
  const t = String(b.text || '').toUpperCase().slice(0, Math.max(0, Math.min(8, room)));
  if (!t) return;
  const wA = 11, hA = t.length * 8 + 5, x0 = Math.floor(b.x / 2) * 2, y0 = Math.floor((yG - b.v - hA * 2) / 2) * 2, col = b.col || [255, 80, 200];   // (bladeBox: where it stands)
  const bg = b.paint ? ramp(b.bg || '#2a3a5a', 5, 2) : null, fg = b.fg || [240, 232, 210];
  for (let k = 0; k < 2; k++) for (let x = -4; x < 2; x++) for (let q = 0; q < 2; q++) setC(G, x0 + x, y0 + 16 + q + k * (hA * 2 - 36), MAT.metalDark[1]);   // brackets
  const hot = col.map((v) => Math.min(255, Math.round(v * 0.45 + 140)));
  for (let y = 0; y < hA; y++) for (let x = 0; x < wA; x++) {
    const e = x === 0 || y === 0 || x === wA - 1 || y === hA - 1, e2 = !b.paint && (x === 1 || y === 1 || x === wA - 2 || y === hA - 2);
    const c = e ? MAT.metalDark[2] : b.paint ? (x === 1 || y === 1 ? bg[3] : bg[2]) : e2 ? hot : [24, 20, 32];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) facePx(G, x0 + x * 2 + i, y0 + y * 2 + j, c, e2 ? [...col, 150 + Math.round(night * 40)] : null);
  }
  for (let n = 0; n < t.length; n++) {
    const M = lineMask(t[n], 'civic'), lx = x0 + 2 * Math.floor((wA - M.w) / 2), ly = y0 + 2 * (3 + n * 8);
    paintLine((x, y, c, e) => facePx(G, x, y, c, e), t[n], 'civic', lx, ly, { 1: b.paint ? fg : hot }, b.paint ? {} : { 1: [...col, 170 + Math.round(night * 30)] });
  }
}

// A picture sign hung out over a shop (the owner, 11-26, of report-92: "a combination of A and B is good, not every shop
// in the world needs the sign, but it looks good when some do"; signfont.js PICS, statics.js says which fronts): an
// iron bar off the wall, two hangers, a square board in the picture's ground with a gold line inside its frame, the
// trade's picture on it at the art pixel. ps: { pic, x (the board's left, facade px), v (its foot's height) }. Lit a
// little after dark, as a painted sign under a street's light is.
export const PICSIGN = { s: 18, hang: 2 };   // (the board's side and its hangers' length, art px)
export function picSignBox(ps) { const x0 = Math.floor(ps.x / 2) * 2; return [x0 - 2, ps.v, x0 + PICSIGN.s * 2 + 2, ps.v + (PICSIGN.s + PICSIGN.hang) * 2]; }
function picSign(G, ps, yG, night) {
  const B = picBitmap(ps.pic);
  if (!B) return;
  const S = PICSIGN.s, x0 = Math.floor(ps.x / 2) * 2, y0 = Math.floor((yG - ps.v - S * 2) / 2) * 2, ink = MAT.metalDark[2], gold = [226, 189, 87];
  const cell = (ax, ay, c, e) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) facePx(G, x0 + ax * 2 + i, y0 + ay * 2 + j, c, e); };
  for (let ax = -1; ax <= S; ax++) cell(ax, -PICSIGN.hang, MAT.metalDark[1], null);                     // the bar
  for (const ax of [3, S - 4]) for (let ay = -PICSIGN.hang + 1; ay < 0; ay++) cell(ax, ay, MAT.metalDark[1], null);   // the hangers
  const glowOf = (c) => [c[0], c[1], c[2], 26 + Math.round(night * 64)];
  for (let ay = 0; ay < S; ay++) for (let ax = 0; ax < S; ax++) {
    const edge = ax === 0 || ay === 0 || ax === S - 1 || ay === S - 1, line = ax === 1 || ay === 1 || ax === S - 2 || ay === S - 2;
    const px = !edge && !line ? B.rows[ay - 2] && B.rows[ay - 2][ax - 2] : null, c = edge ? ink : line ? gold : px || B.ground;
    cell(ax, ay, c, edge ? null : glowOf(c));
  }
}

// the medical sign (the owner, 2026-10-18: never the red cross, a protected emblem): a hospital's red letter H on a white
// panel; a clinic's white cross on a green one (k 'clinic'), the pharmacy sign of the Midtown concepts
function medSign(G, x0, y0, s, night, k = 'hospital') {
  const clinic = k === 'clinic';
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const a = s * 0.24, b = s * 0.76, t = s * 0.17, c = s / 2, inner = y > s * 0.18 && y < s * 0.82;
    const h = clinic ? (Math.abs(x + 0.5 - c) < s * 0.13 || Math.abs(y + 0.5 - c) < s * 0.13) && Math.abs(x + 0.5 - c) < s * 0.36 && Math.abs(y + 0.5 - c) < s * 0.36
      : inner && ((x + 0.5 > a && x + 0.5 < a + t) || (x + 0.5 > b - t && x + 0.5 < b) || (x + 0.5 >= a && x + 0.5 <= b && Math.abs(y + 0.5 - c) < t * 0.55));
    const col = clinic ? (h ? [246, 246, 240] : [34, 128, 84]) : h ? [212, 40, 44] : [244, 242, 236];
    setC(G, x0 + x, y0 + y, col); G.glow(x0 + x, y0 + y, [...col, (30 + night * 120) * glowOf(col)]);   // (its white the least: signfont.js glowOf)
  }
}

// an arched opening on the facade: a door (wood double leaves), a lancet window (stained glass) or a
// plain round-headed window. a: { x, w, h, v (sill height), kind: 'door'|'lancet'|'window' }
function arch(G, a, yG, night, seed) {
  const r = a.w / 2, v0 = a.v || 0;
  for (let v = v0; v < v0 + a.h; v++) for (let x = 0; x < a.w; x++) {
    const top = v0 + a.h - r, dx = x + 0.5 - r, inside = v < top || Math.hypot(dx, (v - top) * (a.kind === 'lancet' ? 0.75 : 1)) < r - (a.kind === 'lancet' ? Math.abs(dx) * 0.2 : 0);
    if (!inside) continue;
    const X = a.x + x, Y = yG - v, edge = Math.abs(dx) > r - 2 || (v >= top && Math.hypot(dx, v - top) > r - 2.2);
    let c;
    if (edge) c = step(MAT.stone, 0.75 - (dx > 0 ? 0.25 : 0), X, Y, 0.3);
    else if (a.kind === 'door') { c = step(MAT.woodDark, 0.5 + (Math.abs(dx) < 1 ? -0.35 : 0) + ((v - v0) % 12 === 0 ? -0.2 : 0), X, Y, 0.4); if (Math.abs(dx) < 4 && Math.abs(v - v0 - a.h * 0.45) < 1) c = [200, 160, 70]; }
    else if (a.kind === 'lancet') { const cell = hash(Math.floor(x / 3), Math.floor((v - v0) / 4), seed); c = (x % 3 === 0 || (v - v0) % 4 === 0) ? [40, 34, 44] : cell > 0.7 ? [200, 60, 60] : cell > 0.45 ? [60, 100, 190] : cell > 0.25 ? [230, 190, 70] : [80, 150, 90]; G.glow(X, Y, [...c, 30 + night * 140]); }
    else { c = step(MAT.glassDark, 0.35 + ((x + v) % 7 < 2 ? 0.3 : 0), X, Y, 0.4); if (hash(a.x, v0, seed) < night * 0.7) { c = [236, 190, 120]; G.glow(X, Y, [255, 200, 130, 120]); } }
    setC(G, X, Y, c);
  }
}
// a rose window: concentric tracery round a hub, stained glass between
function rose(G, cx, cy, r, night) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y); if (d > r) continue;
    const a = Math.atan2(y, x), petal = Math.round(a / (Math.PI / 6)), dp = Math.abs(a - petal * Math.PI / 6) * d;
    let c;
    if (d > r - 2.2) c = step(MAT.stone, 0.75 - (x > 0 ? 0.2 : 0), x, y, 0.3);
    else if (d < 3 || dp < 0.9 || Math.abs(d - r * 0.55) < 0.8) c = [52, 44, 54];
    else { c = (petal & 1) ? (d > r * 0.55 ? [70, 110, 200] : [220, 70, 70]) : (d > r * 0.55 ? [230, 190, 80] : [90, 160, 110]); G.glow(cx + x, cy + y, [...c, 40 + night * 150]); }
    setC(G, cx + x, cy + y, c);
  }
}
