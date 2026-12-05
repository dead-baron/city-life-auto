// The manhole covers on the city's streets: where the ground bake draws them (groundbake.js covers) and where the
// steam comes up from (weather.js) - one list, so steam only ever rises out of a cover you can see. Only in
// town (the city's districts: not the villages, the farms or the open country), on its streets (not the highways,
// the country roads, arterials out of town or dirt tracks) and never on a deck.
// Tiny on purpose (no art imports): the page's main code reads it for the steam (not with the art v2 renderer, which
// main.js only loads once the city is in), and the sewers under the city come up through some of these covers
// (shared/underground.js, on the server too). It lived in client/render/ until the sewers.
import { DISTRICTS } from './mapcore.js';
import { TILE, T } from './constants.js';

export const URBAN = new Set(['towers', 'commercial', 'civic', 'nightlife', 'redlight', 'industrial', 'factory', 'harbor', 'apartments', 'southside', 'oldtown', 'arts']);
const NO_COVERS = new Set(['dirt', 'rural', 'hwy']);
// (ground.js hh: the same hash, so the bake and the steam agree)
const hh = (x, y, s) => { let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function arcs(P) {
  if (P[0].s !== undefined) return;
  let s = 0; P[0].s = 0;
  for (let i = 1; i < P.length; i++) { s += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); P[i].s = s; }
}
function pointOn(P, s) {
  let lo = 0, hi = P.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (P[mid].s <= s) lo = mid; else hi = mid - 1; }
  const a = P[lo], c = P[Math.min(P.length - 1, lo + 1)], seg = (c.s - a.s) || 1, t = Math.max(0, Math.min(1, (s - a.s) / seg));
  const dx = c.x - a.x, dy = c.y - a.y, l = Math.hypot(dx, dy) || 1;
  return { x: a.x + dx * t, y: a.y + dy * t, tx: dx / l, ty: dy / l };
}
export function urbanAt(M, x, y) {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (!M.inside(tx, ty) || !M.dist) return false;
  const d = DISTRICTS[M.dist[M.idx(tx, ty)]];
  return !!(d && URBAN.has(d.style));
}
// The covers along one road: [{ x, y }] (world px, the cover's centre), worked out once per edge and seed. Every 300-500
// px along the stretch between its junctions, somewhere across the carriageway.
export function edgeCovers(M, e, seed) {
  const key = 'c' + seed;
  if (e._covers && e._covers.key === key) return e._covers.list;
  const list = [];
  if (e.lvl === 0 && !NO_COVERS.has(e.kind)) {
    const P = e.pts;
    arcs(P);
    const L = P[P.length - 1].s, na = M.nodes[e.a], nb = M.nodes[e.b];
    const t0 = ((na && na.trim && na.trim[e.id]) || 0) + 6, t1 = L - ((nb && nb.trim && nb.trim[e.id]) || 0) - 6;
    for (let s = t0 + 60 + hh(e.id, 1, seed) * 120; s < t1 - 30; s += 300 + hh(e.id, Math.floor(s), seed) * 200) {
      const p = pointOn(P, s), o = (hh(e.id, Math.floor(s) + 3, seed) - 0.5) * e.hw, x = p.x - p.ty * o, y = p.y + p.tx * o;
      if (urbanAt(M, x, y)) list.push({ x, y });
    }
  }
  Object.defineProperty(e, '_covers', { value: { key, list }, enumerable: false, writable: true, configurable: true });   // (not in the city's data)
  return list;
}
// every cover in a box (x0, y0)-(x1, y1)
export function coversIn(M, x0, y0, x1, y1, seed) {
  const out = [];
  for (const e of M.edges || []) {
    if (e.lvl !== 0 || NO_COVERS.has(e.kind)) continue;
    for (const c of edgeCovers(M, e, seed)) if (c.x >= x0 && c.x < x1 && c.y >= y0 && c.y < y1) out.push(c);
  }
  return out;
}
export const coverSeed = (M) => ((M.seed ?? 1337) | 0) & 0xffff;

// ---------------------------------------------------------------------------------------------------------------
// (here with the covers: both are runtime lists the art's bake paints on the ground - one light module, not two)
// Where aircraft set down: helipads, runways and airstrips, the planes' stands (the map's runtime data - computed from
// the built map, nothing added to the generator, so the world's hash is the same). shared/flight.js airfields caches
// it with the roof pads' heights; the art's bake (client/art2/game/statics.js addPads) paints the ground pads from it -
// so this stays light: constants and the map, nothing of flight's own.
//   computeAirfields(m, bldTop?) -> { pads: [{ x, y, kind, name, roof, alt, b }], strips: [{ name, x, y, w, h, a }],
//   aprons: [{ x, y, a, name }] } (px; strips' a: the way along them)

export const PAD_R = 72;   // px - a helipad's radius (flight.js FLY.PAD_R)
const PAD_OK = new Set([T.PLAZA, T.LOT, T.GRASS, T.SIDEWALK, T.DIRT, T.SAND, T.FIELD]);
// a hospital's yard pad: never on the pavement (the audit's heliOffPad: "clear of the pavement"), looked for a little
// further out (HOSP_PAD_R)
const PAD_YARD = new Set([T.PLAZA, T.LOT, T.GRASS, T.DIRT, T.SAND, T.FIELD]), PAD_GREEN = new Set([T.PLAZA, T.GRASS, T.DIRT, T.FIELD]), HOSP_PAD_R = 900;
export const POST_PAD_R = 12 * TILE;   // (a post out in the wild: its pad beside it, or none)
// a place you wake up at (m.hospitals' h): its map point and its building
export function hospitalAt(m, h) {
  const poi = (m.pois || [])[h.id];
  return { poi, b: poi && poi.b !== undefined && poi.b >= 0 ? m.buildings[poi.b] : m.buildingAtPx ? m.buildingAtPx(h.x, h.y - 60) : null };
}
// whether it has a helipad of its own on the ground: 'big' a hospital's own building (kind 'hospital', whatever it's
// called), 'wild' a post out in the wild with a building of its own (a ranger or first-aid station: poi.own), else null
// (a clinic in a town's storefront: its roof pad only; a post that's only a lifeguard tower - 12-04)
export function padKind(m, h) {
  const { poi, b } = hospitalAt(m, h);
  return !b ? null : b.kind === 'hospital' ? 'big' : poi && poi.own ? 'wild' : null;
}
function clearPad(m, x, y, r, avoid, ok = PAD_OK) {
  if (avoid) for (const a of avoid) if (x + r > a.x && x - r < a.x + a.w && y + r > a.y && y - r < a.y + a.h) return false;   // (never on a runway)
  const t0x = Math.floor((x - r) / TILE), t1x = Math.floor((x + r) / TILE), t0y = Math.floor((y - r) / TILE), t1y = Math.floor((y + r) / TILE);
  for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) {
    if (!m.inside(tx, ty) || !ok.has(m.tileAt(tx, ty))) return false;
    const props = m.solidProps.size ? m.solidProps.get(m.idx(tx, ty)) : null;
    if (props && props.some((p) => !p.off)) return false;
  }
  return true;
}
// the nearest clear spot (a circle r px across nothing solid, no road, no water) within maxR px of (x, y), or null
export function findPadSpot(m, x, y, r = PAD_R, maxR = 640, avoid = null, ok = PAD_OK) {
  if (clearPad(m, x, y, r, avoid, ok)) return { x, y };
  for (let d = TILE; d <= maxR; d += TILE) {
    const n = Math.max(8, Math.round(d / 12));
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2, px = Math.round(x + Math.cos(ang) * d), py = Math.round(y + Math.sin(ang) * d);
      if (clearPad(m, px, py, r, avoid, ok)) return { x: px, y: py };
    }
  }
  return null;
}
// a Search & Rescue HQ's helipad: this far (px) from its place (the HQ's door; shared/world3-sarhq.js lays it there)
export const SAR_PAD = [0, 7 * TILE];
// (World v3: worked out once on the whole world as it's built - shared/map.js buildCity keeps it on the map, m.airPads -
// so the page, holding only a window of the world, paints the pads where the server lands its helicopters: a spot looked
// for in a window came out wherever that window's edge let it, and the window's lists have holes)
export function computeAirfields(m, bldTop = null) {
  const A = m.airPads || airPads(m);
  const roofAlt = (p) => { const b = bldTop && m.buildings && m.buildings[p.b]; return b ? bldTop(m, b) : 0; };
  return { pads: A.pads.map((p) => (p.roof ? { ...p, alt: roofAlt(p) } : { ...p })), strips: A.strips.map((s) => ({ ...s })), aprons: A.aprons.map((a) => ({ ...a })) };
}
export function airPads(m) {
  const pads = [], strips = [], aprons = [];
  for (const A of m.airports || []) {
    const r = A.runway, along = r.h >= r.w;
    strips.push({ name: A.name, x: r.x, y: r.y, w: r.w, h: r.h, a: along ? -Math.PI / 2 : 0 });
    if (A.taxi) strips.push({ name: `${A.name} taxiway`, x: A.taxi.x, y: A.taxi.y, w: A.taxi.w, h: A.taxi.h, a: along ? -Math.PI / 2 : 0, taxi: true });
  }
  for (const s of m.natureSites || []) {
    if (s.kind !== 'airstrip') continue;
    if (s.strip) strips.push({ name: s.name, ...s.strip, a: s.strip.w >= s.strip.h ? 0 : -Math.PI / 2, duster: !!s.duster });   // (World v3b's strips: their own rectangle and heading - world3-airstrips.js)
    else strips.push({ name: s.name, x: s.x - 6 * TILE, y: s.y, w: 12 * TILE, h: 40 * TILE, a: -Math.PI / 2, approx: true });
  }
  for (const A of m.airports || []) {
    // the planes' stands on the apron (beside the parked prop planes, the airport's own)
    for (const pl of A.planes || []) { const sp = findPadSpot(m, pl.x, pl.y + 150, 70, 400, strips); if (sp) aprons.push({ x: sp.x, y: sp.y, a: -Math.PI / 2, name: A.name }); }
    // a helipad by the terminal, off the apron's side
    const t = A.taxi, sp = findPadSpot(m, t.x + t.w + 260, t.y + 200, PAD_R, 700, strips);
    if (sp) pads.push({ x: sp.x, y: sp.y, kind: 'airport', name: `${A.name} helipad`, roof: false, alt: 0 });
  }
  for (const s of m.natureSites || []) {
    if (s.kind !== 'airstrip' || !s.plane) continue;
    const sp = findPadSpot(m, s.plane.x + 120, s.plane.y, 70, 400, strips);
    if (sp) aprons.push({ x: sp.x, y: sp.y, a: -Math.PI / 2, name: s.name, ...(s.duster ? { duster: true } : null) });
  }
  // the Search & Rescue HQs (World v3: shared/world3-sarhq.js) - the pad on the apron in front of the door
  for (const p of m.pois || []) if (p && p.kind === 'sar') pads.push({ x: p.x + SAR_PAD[0], y: p.y + SAR_PAD[1], kind: 'sar', name: p.label, roof: false, alt: 0 });
  // the police headquarters (the first station) - a pad in its yard
  const pd = (m.pois || []).find((p) => p && p.kind === 'police' && !p.sub) || (m.pois || []).find((p) => p && p.kind === 'police');
  if (pd) { const sp = findPadSpot(m, pd.x, pd.y + 120, PAD_R, 700); if (sp) pads.push({ x: sp.x, y: sp.y, kind: 'police', name: `${pd.label || 'Police HQ'} helipad`, roof: false, alt: 0 }); }
  // the hospitals: a pad on the roof (the next wave lands rescues there) and one in the yard
  for (const h of m.hospitals || []) {
    const { b } = hospitalAt(m, h);
    if (b) pads.push({ x: (b.tx + b.tw / 2) * TILE, y: (b.ty + b.th / 2) * TILE, kind: 'hospital', name: `${h.name} roof pad`, roof: true, alt: 0, b: b.id });
    // (its own ground: a lawn or paving clear of the car park's bays and the cars parked there - the owner, 12-02: "this
    // helicopter should not be parked in the parking lot outside this hospital like this. it should be on its own landing
    // pad"; the art paints the pad where it is - client/art2/game/statics.js addPads. A car park only if nothing else is near)
    // Only a hospital's own building (kind 'hospital', whatever it's called) has grounds for one, and a post out in the
    // wild (a ranger or first-aid station of its own: poi.own) one beside it; a clinic in a town's storefront keeps its
    // roof pad, a post that's only a lifeguard tower none (the owner, 12-04: a painted pad on the lawn by Tiki Point, next
    // to a first-aid post - "What happened here?"; 31 painted -> 18)
    const pk = padKind(m, h);
    if (!pk) continue;
    const R = pk === 'big' ? HOSP_PAD_R : POST_PAD_R;
    const near = (q, r) => Math.abs(q.x - h.x) < R + r && Math.abs(q.y - h.y) < R + r;
    const keepOff = [...(m.stalls || []).filter((q) => q && near(q, 200)).map((q) => ({ x: q.x - 24, y: q.y - 24, w: q.w + 48, h: q.h + 48 })),
      ...(m.parking || []).filter((q) => q && near(q, 200)).map((q) => ({ x: q.x - 90, y: q.y - 90, w: 180, h: 180 }))];
    const sp = findPadSpot(m, h.x, h.y + 80, PAD_R, R, keepOff, PAD_GREEN) || findPadSpot(m, h.x, h.y + 80, PAD_R, R, keepOff, PAD_YARD) || findPadSpot(m, h.x, h.y + 80, PAD_R, R, null, PAD_YARD);
    if (sp) pads.push({ x: sp.x, y: sp.y, kind: 'hospital', name: `${h.name} helipad`, roof: false, alt: 0 });
  }
  return { pads, strips, aprons };
}
