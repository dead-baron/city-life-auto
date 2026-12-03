// World v3's handcrafted districts (the World v3 Handcraft Plan, 2026-10-17): districts laid out by hand instead of by
// the city's street grid and block filler. Each plan (shared/world3-midtown.js ...) says:
//   key, d (its district id), rect [x0, y0, x1, y1] (frame tiles: its area - the grid planner lays no street strictly
//   inside it, the block filler gets only what it leaves), streets() -> [{ name, kind, pts: [[x, y], ...] (tiles) }],
//   build(m, api, kit): every lot, prop and business laid before the generator looks for blocks (shared/map.js handApi:
//   handBuilding, addProp, roofOne...; kit: this module's composers, below).
// The generator side only (shared/world3-world.js wires it in): the page never imports this.
// Deterministic: integer data, hash2 / mulberry32 draws, no Math.random, no trigonometry.
import { TILE, T } from './constants.js';
import { DISTRICTS } from './mapcore.js';
import { hash2 } from './rng.js';
import { dropProps } from './world3-tidy.js';
import { MIDTOWN } from './world3-midtown.js';
import { NEON } from './world3-neon.js';
import { HARBOR } from './world3-harbor.js';
import { DOWNTOWN } from './world3-downtown.js';
import { CIVIC } from './world3-civic.js';
import { NORTHGATE } from './world3-northgate.js';
import { NORTHGATE2 } from './world3-northgate2.js';
import { WESTHILLS } from './world3-westhills.js';
import { WESTHILLS2 } from './world3-westhills2.js';
import { WESTPORT } from './world3-westport.js';
import { OLDQUARTER } from './world3-oldquarter.js';
import { SOUTHSIDE } from './world3-southside.js';
import { PORT } from './world3-port.js';
import { CEDARFALLS } from './world3-cedarfalls.js';
import { FALLSCENTER } from './world3-fallscenter.js';
import { SUNSETBEACH } from './world3-sunsetbeach.js';
import { LAKESIDE } from './world3-lakeside.js';
import { PINEHILLS } from './world3-pinehills.js';
import { CORALCAY } from './world3-coralcay.js';
import { PELICAN } from './world3-pelican.js';
import { GULLHARBOR } from './world3-gullharbor.js';
import { NORTHPOINT } from './world3-northpoint.js';
import { BLUFFS } from './world3-bluffs.js';
import { NORTHSHORE } from './world3-northshore.js';
import { OLDTOWN } from './world3-oldtown.js';
import { YARDS } from './world3-yards.js';
import { STADIUM } from './world3-stadium.js';
import { PINKMILE } from './world3-pinkmile.js';
import { ARTS } from './world3-arts.js';
import { BAYSIDE } from './world3-bayside.js';
import { AIRPORT } from './world3-airport.js';
import { STRIP } from './world3-strip.js';
import { addCellBlocks } from './cells.js';
import { TOWER3, TOWER_LANDMARKS } from './world3-towers.js';

// The cap on one building's footprint (the owner, 12-02 - giants "huge for no reason" covering the street: K.cutDown).
// w, h: the widest and deepest a building's front may be, in tiles; pass: a passage's width between the pieces; annex:
// the least depth a plain annex behind is built at. Only the stadium's stands and the airport keep their size (his
// word, 12-02: "Stadium + airport only"); o.keepBig on a lot keeps it whole (nothing uses it yet).
export const BIG3 = { w: 26, h: 20, long: 12, pass: 3, annex: 8, floors: TOWER3.cap };   // (floors: the towers' cap, the landmark towers aside)
let ADD_PROP = null;
const BIG_KEEP_KEYS = new Set(['grandstand', 'warehouse', 'industrial']), BIG_KEEP_DISTRICTS = new Set(['Westport International']);   // (the stands; and for now the freight sheds and works - low, in the yards: the bowling alley, the forklift yards and their docks are laid on them - 12-02)
function bigOver(o, d) {
  if ((o.w <= BIG3.w || o.key === 'strip' || o.h <= BIG3.long) && o.h <= BIG3.h) return false;   // (a long, shallow front - a strip, a terrace of shops - is a street's row, not a giant)
  if (BIG_KEEP_KEYS.has(o.key) || (DISTRICTS[d] && BIG_KEEP_DISTRICTS.has(DISTRICTS[d].name))) return false;
  return !o.roof || o.w * o.h > BIG3.w * BIG3.h;   // (a plain roofed filler is the generator's to split - map.js roofOne - unless it's a giant)
}

export const HAND_PLANS = [MIDTOWN, NEON, HARBOR, DOWNTOWN, CIVIC, NORTHGATE, NORTHGATE2, OLDTOWN, YARDS, STADIUM, PINKMILE, ARTS, BAYSIDE, WESTHILLS, WESTHILLS2, WESTPORT, OLDQUARTER, SOUTHSIDE, PORT, CEDARFALLS, FALLSCENTER, SUNSETBEACH, LAKESIDE, PINEHILLS, CORALCAY, PELICAN, GULLHARBOR, NORTHPOINT, BLUFFS, NORTHSHORE, AIRPORT, STRIP];
const M_IN = 2;   // (a street within this many tiles of a plan's edge is the edge's - the grid planner's)
// (a plan of several rects - Downtown's bands round its park - is in its area strictly inside any of them; p.rect is
// their bounding box: the kit's frame)
export const handPlanAt = (x, y) => HAND_PLANS.find((p) => (p.rects || [p.rect]).some((r) => x > r[0] + M_IN && y > r[1] + M_IN && x < r[2] - M_IN && y < r[3] - M_IN)) || null;
export const handDistricts = () => new Set(HAND_PLANS.map((p) => p.d));

// The plans' streets as the generator's lines (px), into the `lines` hook after the skeleton's roads.
const C = (v) => (v + 0.5) * TILE;
// (2026-10-19, the owner: "some streets have a sharp angle to the turn instead of a smooth curve") A street's bends
// rounded: each corner of more than ~15 degrees between straight pieces becomes a curve (a quadratic arc from a point
// back along the piece before to one along the piece after, the corner its control point), its radius by the street's
// width and no more than 45% of either piece (a chamfer under 10 tiles keeps its corners; a jog that short is rounded).
// Square roots and arithmetic only (the world must come out the same in every engine: shared/dmath.js). A street that
// ends on another's corner is moved onto its curve, and two that meet end to end at a bend share one (roundedStreets).
const ROUND_R = { minor: 7, st: 9, ave: 12, blvd: 16, rural: 10, dirt: 8 };
export function roundCorners(pts, kind) {
  if (pts.length < 3 || kind === 'alley') return pts.map((p) => p.slice());
  const R = ROUND_R[kind] || 8, out = [pts[0].slice()];
  for (let i = 1; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    const l1 = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)), l2 = Math.sqrt((cx - bx) * (cx - bx) + (cy - by) * (cy - by));
    if (l1 < 1e-6 || l2 < 1e-6) { out.push(pts[i].slice()); continue; }
    const ux = (bx - ax) / l1, uy = (by - ay) / l1, vx = (cx - bx) / l2, vy = (cy - by) / l2, dot = ux * vx + uy * vy;
    // (straight enough; or a short chamfer between two longer pieces - Skyview Loop's corners, both turning the same way:
    // already a corner cut, its neighbours' fences and lots laid round it. A short jog - turning one way then back, Old
    // Quarter's lanes - is rounded into an S)
    if (dot > 0.966) { out.push(pts[i].slice()); continue; }
    if (Math.min(l1, l2) < 10) {
      const cr = (p, q, r) => (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
      const here = cr(pts[i - 1], pts[i], pts[i + 1]);
      const other = l2 < 10 ? (i + 2 < pts.length ? cr(pts[i], pts[i + 1], pts[i + 2]) : 0) : (i >= 2 ? cr(pts[i - 2], pts[i - 1], pts[i]) : 0);
      if (here * other >= 0) { out.push(pts[i].slice()); continue; }
    }
    // (each piece shared by two corners gives each at most 45% of its length)
    const r = Math.min(R, 0.45 * l1, 0.45 * l2), n = dot > 0.85 ? 3 : dot > 0.4 ? 5 : 8;
    const p0x = bx - ux * r, p0y = by - uy * r, p2x = bx + vx * r, p2y = by + vy * r;
    for (let k = 0; k <= n; k++) {
      const t = k / n, a = (1 - t) * (1 - t), b2 = 2 * (1 - t) * t, c = t * t;
      out.push([Math.round((a * p0x + b2 * bx + c * p2x) * 100) / 100, Math.round((a * p0y + b2 * by + c * p2y) * 100) / 100]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}
// the point on a polyline nearest p
function nearestOn(P, [px, py]) {
  let best = P[0], bd = Infinity;
  for (let i = 0; i + 1 < P.length; i++) {
    const [ax, ay] = P[i], [bx, by] = P[i + 1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t, qy = ay + dy * t, d = (qx - px) * (qx - px) + (qy - py) * (qy - py);
    if (d < bd) { bd = d; best = [Math.round(qx * 100) / 100, Math.round(qy * 100) / 100]; }
  }
  return best;
}
// the distance from p to a polyline (squared)
function dist2To(P, [px, py]) {
  let bd = Infinity;
  for (let i = 0; i < P.length; i++) {
    const [ax, ay] = P[i];
    if (i + 1 >= P.length) { bd = Math.min(bd, (ax - px) * (ax - px) + (ay - py) * (ay - py)); continue; }
    const [bx, by] = P[i + 1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t - px, qy = ay + dy * t - py;
    bd = Math.min(bd, qx * qx + qy * qy);
  }
  return bd;
}
// Every plan's streets with their corners rounded; the streets that end on another's corner moved onto its curve; and
// two streets that meet end to end at a bend (2026-10-19, the owner's North Point picture: 1st Street turning into
// Waterside Road) given the curve between them, half of it each - unless anything else meets them there: a third of
// the plans' streets, or one of `others` (the grid's and the skeleton's lines, tiles), within the curve's reach.
export function roundedStreets(others = []) {
  const all = [];
  for (const P of HAND_PLANS) for (const s of P.streets()) all.push({ P, s, pts: s.sharp ? s.pts.map((p) => p.slice()) : roundCorners(s.pts, s.kind), moved: [false, false] });
  for (const a of all) for (const e of [0, a.s.pts.length - 1]) {
    const [px, py] = a.s.pts[e];
    for (const b of all) {
      if (b === a || b.pts.length === b.s.pts.length) continue;
      if (b.s.pts.some((v, i) => i > 0 && i < b.s.pts.length - 1 && (v[0] - px) * (v[0] - px) + (v[1] - py) * (v[1] - py) <= 2.25)) { a.pts[e === 0 ? 0 : a.pts.length - 1] = nearestOn(b.pts, [px, py]); a.moved[e === 0 ? 0 : 1] = true; break; }
    }
  }
  // the end-to-end bends
  const ends = (q) => [[q, 0], [q, 1]].filter(([x, j]) => !x.moved[j]);
  const endPt = (q, j) => q.s.pts[j === 0 ? 0 : q.s.pts.length - 1];
  for (const a of all) for (const [, ja] of ends(a)) {
    if (a.s.sharp || a.s.kind === 'alley' || a.moved[ja]) continue;
    const K = endPt(a, ja), close = (p) => (p[0] - K[0]) * (p[0] - K[0]) + (p[1] - K[1]) * (p[1] - K[1]) <= 2.25;
    const mates = [];
    for (const b of all) if (b !== a) for (const [, jb] of ends(b)) if (close(endPt(b, jb))) mates.push([b, jb]);
    if (mates.length !== 1) continue;
    const [b, jb] = mates[0];
    if (b.s.sharp || b.s.kind === 'alley') continue;
    const Ap = ja === 0 ? a.pts[1] : a.pts[a.pts.length - 2], Bn = jb === 0 ? b.pts[1] : b.pts[b.pts.length - 2];
    const l1 = Math.sqrt((K[0] - Ap[0]) * (K[0] - Ap[0]) + (K[1] - Ap[1]) * (K[1] - Ap[1])), l2 = Math.sqrt((Bn[0] - K[0]) * (Bn[0] - K[0]) + (Bn[1] - K[1]) * (Bn[1] - K[1]));
    if (l1 < 10 || l2 < 10) continue;
    const ux = (K[0] - Ap[0]) / l1, uy = (K[1] - Ap[1]) / l1, vx = (Bn[0] - K[0]) / l2, vy = (Bn[1] - K[1]) / l2, dot = ux * vx + uy * vy;
    if (dot > 0.966) continue;
    const r = Math.min(ROUND_R[a.s.kind] || 8, ROUND_R[b.s.kind] || 8, 0.45 * l1, 0.45 * l2), n = dot > 0.85 ? 4 : dot > 0.4 ? 6 : 8;
    // (anything else reaching the corner, within the curve's reach: a junction - Midtown's Bridge Avenue going on north
    // under the El - left square)
    const reach = (r + 1.5) * (r + 1.5);
    if (all.some((q) => q !== a && q !== b && dist2To(q.pts, K) <= reach) || others.some((P) => dist2To(P, K) <= reach)) continue;
    const p0 = [K[0] - ux * r, K[1] - uy * r], p2 = [K[0] + vx * r, K[1] + vy * r], arc = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, c0 = (1 - t) * (1 - t), c1 = 2 * (1 - t) * t, c2 = t * t;
      arc.push([Math.round((c0 * p0[0] + c1 * K[0] + c2 * p2[0]) * 100) / 100, Math.round((c0 * p0[1] + c1 * K[1] + c2 * p2[1]) * 100) / 100]);
    }
    const half = n / 2, toA = arc.slice(0, half + 1), toB = arc.slice(half);   // (a's half from its side to the middle; b's from the middle on)
    a.pts = ja === 0 ? [...toA.slice().reverse(), ...a.pts.slice(1)] : [...a.pts.slice(0, -1), ...toA];
    b.pts = jb === 0 ? [...toB, ...b.pts.slice(1)] : [...b.pts.slice(0, -1), ...toB.slice().reverse()];
    a.moved[ja] = b.moved[jb] = true;
    a.joined = b.joined = true;
  }
  return all;
}
export function handStreets(lines) {
  const out = { streets: 0, len: 0 };
  const others = lines.filter((l) => l.lvl === 0 || l.lvl === undefined).map((l) => l.pts.map((p) => [p.x / TILE - 0.5, p.y / TILE - 0.5]));
  const R = roundedStreets(others);
  out.joined = R.filter((q) => q.joined).map((q) => `${q.P.key}: ${q.s.name}`);
  for (const { P, s, pts } of R) {
    lines.push({ pts: pts.map(([x, y]) => ({ x: C(x), y: C(y) })), kind: s.kind, lvl: 0, name: s.name, city: true, hand: P.key, ...(s.park ? { park: s.park } : {}), ...(s.w ? { w: s.w } : {}), ...(s.median ? { median: s.median } : {}), ...(s.oneway ? { oneway: true } : {}), ...(s.culdesac ? { culdesac: true } : {}) });
    out.streets++;
    for (let i = 1; i < s.pts.length; i++) out.len += Math.round(Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]));
  }
  return out;
}

// Every plan built (the generator's `hand` hook: after the roads, the rail and the plazas are laid, before the blocks).
export function buildHand(m, api0) {
  ADD_PROP = api0.addProp;   // (for the giants' cut: handBuilding's passages, gardens and yards)
  const api = { ...api0, hash2, handBuilding };
  const out = {}, p0 = m.props.length;
  for (const P of HAND_PLANS) {
    const kit = makeKit(m, api, P), b0 = m.buildings.length;
    out[P.key] = P.build(m, api, kit);
    kit.seal();   // (what the plan left open in its area: paved or planted, so the block filler doesn't build over it)
    out[P.key].buildings = kit.count();
    out[P.key].d = P.d; out[P.key].rect = P.rect;   // (which district, where: client/devtp.js lists its places to teleport to)
    // its sights: the set pieces and the key businesses, each at its door (px) - the debug teleport's buttons (the page
    // holds only a window of the world's buildings: this list is the whole plan's)
    const sights = [], seen = new Set();
    for (let i = b0; i < m.buildings.length; i++) {
      const b = m.buildings[i];
      if (!b || !b.hand || !b.door || !b.name || seen.has(b.name) || !(SIGHT_KINDS.has(b.kind) || SIGHT_BIZ.has(b.business))) continue;
      seen.add(b.name);
      sights.push({ name: b.name, x: Math.round((b.door.tx + 0.5) * TILE), y: Math.round((b.door.ty + 0.5) * TILE) });
    }
    out[P.key].sights = sights;
  }
  // the hoops on the plans' basketball courts (shared/hoops.js courtHoops: shooting hoops, NPC pickup games): every hoop
  // a plan put up with the court painted under it - its post, the rim 17 px out over the court and 43 px up (as North
  // Point Courts'), its half court
  m.hoopCourts = handHoops(m, p0);
  // the coin telescopes the plans put up (server/systems/places.js: a dollar, and the view swings out): each looks out
  // the way the most water lies within 40 tiles of it, or out over the rooftops
  m.scopeSpots = handScopes(m, p0);
  return out;
}
// The late lots (K.building's o.late): each built now, at the ends of the lists - the buildings', the lots', the
// places'. The rule they keep (as the Employment Center, the used lots and Southside's lot shops do): a building's
// number seeds its look in the art (client/art2/game/statics.js rndOf(b.id)), names a home, a place, a saved spot - a
// front laid in the middle of the list moves every number after it, and fronts all over the city come out re-rolled
// (11-28: fourteen shophouses laid mid-list in Lantern Lane put a pawn shop's board behind a station's deck in Midtown
// and a shrub on a path in West Hills - the placement lint's nameCovered and plantOnPath). Whatever a pass in between
// stood on a lot's paving goes; a lot whose ground was taken in the meantime is dropped (counted: the test holds it 0).
const STEP_CLUTTER = /^(pallet|crate|bags|box|tires|planks|drum|cone|trash|dump)/;   // (what the clutter guard keeps off a doorstep whether solid or not: world3-clutter.js)
export function lateLots3(m, H3) {
  const lots = m.lateLots || [], out = { lots: lots.length, built: 0, dropped: 0, cleared: 0, first: m.buildings.length };
  delete m.lateLots;
  if (!lots.length) return out;
  const ok = [], gone = new Set();
  for (const o of lots) {
    let open = true;
    for (let ty = o.y; ty < o.y + o.h && open; ty++) for (let tx = o.x; tx < o.x + o.w; tx++) { const i = m.idx(tx, ty); if (!m.inside(tx, ty) || m.bld[i] >= 0 || (m.tiles[i] !== T.PLAZA && !(o.over && o.over.includes(m.tiles[i])))) { open = false; break; } }
    if (!open) { out.dropped++; continue; }
    ok.push(o);
    const x0 = o.x * TILE, y0 = o.y * TILE, x1 = (o.x + o.w) * TILE, y1 = (o.y + o.h) * TILE;
    for (const p of m.props) if (p && p.x >= x0 && p.x < x1 && p.y >= y0 && p.y < y1) gone.add(p);
    // (and a string of lights hung across where it now stands or along its front - the lint's signCovered: bulbs
    // strung over 24/7 Corner's car park lay across its sign)
    if (o.over) for (const p of m.props) {   // (a lot stood on ground laid for something else; a craft pass's own late fronts hang their lights on purpose)
      if (!p || p.t !== 'festoon' || gone.has(p)) continue;
      const n = Math.max(1, Math.ceil(Math.hypot(p.tx || 0, p.ty || 0) / 16));
      for (let k = 0; k <= n; k++) { const fx = p.x + (p.tx || 0) * k / n, fy = p.y + (p.ty || 0) * k / n; if (fx >= x0 - TILE && fx < x1 + TILE && fy >= y0 && fy < y1 + 3 * TILE) { gone.add(p); break; } }
    }
  }
  if (gone.size) dropProps(m, gone);
  out.cleared = gone.size;
  const doors = new Set();
  // (o.room: the lot is a place you walk into - its room, doorway and counter laid now, as the Employment Center's are
  // (world3-jobcenter.js). The owner, 11-29: rooms for Tiki Glow and the 24-7 store; the police headquarters has its)
  const rooms = [];
  for (const o0 of ok) { const { over, room, ...o } = o0; const b = handBuilding(m, o); out.built++; if (room && b) rooms.push(b); if (b && b.door) for (const dx of [0, 1]) if (m.inside(b.door.tx + dx, b.door.ty)) doors.add(m.idx(b.door.tx + dx, b.door.ty)); }
  // (and nothing solid left on a late front's doorstep - the clutter guard's rule, shared/world3-clutter.js: it ran
  // before these doors were there. 11-28: a paper-lantern post at a passage's mouth stood on a shophouse's)
  const block = new Set();
  m.props.forEach((p, i) => { if (!p) return; const e = m.propSolid && m.propSolid.get(i); if ((!e || e.off || !(e.r > 0)) && !STEP_CLUTTER.test(p.t)) return; const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE); if (m.inside(tx, ty) && doors.has(m.idx(tx, ty))) block.add(p); });
  if (block.size) dropProps(m, block);
  out.doorsCleared = block.size;
  out.rooms = 0; out.noRoom = [];
  for (const b of rooms) {
    const poi = m.pois.find((p) => p && p.b === b.id && p.kind !== 'home' && p.kind !== 'delivery');
    if (poi && H3 && H3.walkInRoom && H3.walkInRoom(m, b, [poi], [poi], true) && b.walkIn) { out.rooms++; if (poi.kind === 'police') { addCellBlocks(m, b); out.cells = (out.cells || 0) + 1; } }   // (a station's cells: the city's were laid before - shared/cells.js)
    else out.noRoom.push(b.name);
  }
  return out;
}
const SCOPE_DIRS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
const SCOPE_SAY = ['Clunk. The view swings out over the water to the far shore.', 'Clunk. Gulls wheel low over the water.', 'Clunk. The water glitters all the way out.'];
function handScopes(m, p0) {
  const out = [], wet = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && (m.tiles[y * m.w + x] === T.WATER || m.tiles[y * m.w + x] === T.DEEP);
  for (let i = p0; i < m.props.length; i++) {
    const p = m.props[i];
    if (!p || p.t !== 'scope') continue;
    const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    let best = null;
    for (const [dx, dy] of SCOPE_DIRS) {
      let n = 0, first = -1;
      for (let k = 2; k <= 40; k++) if (wet(tx + dx * k, ty + dy * k)) { n++; if (first < 0) first = k; }
      if (n > 4 && (!best || n > best.n)) best = { n, dx, dy, k: Math.min(40, first + Math.floor(n / 2)) };
    }
    const r = hash2(tx, ty, 977);
    const look = best ? { x: Math.round((tx + best.dx * best.k + 0.5) * TILE), y: Math.round((ty + best.dy * best.k + 0.5) * TILE) } : { x: Math.round(p.x), y: Math.round(p.y + 18 * TILE) };
    out.push({ x: Math.round(p.x), y: Math.round(p.y), look, say: best ? SCOPE_SAY[Math.floor(r * SCOPE_SAY.length) % SCOPE_SAY.length] : 'Clunk. The view swings out over the rooftops.' });
  }
  return out;
}
function handHoops(m, p0) {
  const courts = [], hoops = [];
  for (let i = p0; i < m.props.length; i++) { const p = m.props[i]; if (p && p.t === 'court' && p.k !== 'tennis' && p.w && p.d) courts.push(p); }
  for (let i = p0; i < m.props.length; i++) {
    const p = m.props[i];
    if (!p || p.t !== 'hoop') continue;
    const c = courts.find((q) => Math.abs(q.x - p.x) < 2 && p.y >= q.y - 4 && p.y - q.y < 3 * TILE);
    if (!c) continue;
    const x = Math.round(p.x), y = Math.round(p.y);
    hoops.push({ x, y, rim: { x, y: y + 17, z: 43 }, court: { x0: Math.round(c.x - c.w / 2), y0: Math.round(c.y), x1: Math.round(c.x + c.w / 2), y1: Math.round(c.y + c.d) } });
  }
  return hoops;
}
// (a building worth a teleport button: its lot's kind - the set pieces - or its business)
const SIGHT_KINDS = new Set(['theatre', 'construction', 'strip', 'dealer', 'repair', 'church', 'police', 'motorpool', 'club', 'clubeclipse', 'clubnova', 'arcade', 'hotel', 'bank', 'hospital', 'cinema', 'bowling', 'stadium', 'museum', 'market', 'lighthouse', 'warehouse']);
const SIGHT_BIZ = new Set(['police', 'bank', 'hospital', 'grocery', 'pharmacy', 'dealer', 'garage', 'gunshop', 'clothing', 'fishmarket', 'marina', 'warehouse']);

// ---------------------------------------------------------------------------------------------------------------
// The kit: the composers a plan builds its blocks with. All in tiles; a row's front is its south edge.
export const FREE_T = new Set([T.GRASS]);
const CUT = 40, CUT_W = 3;   // tiles: the longest run of a row backing onto an alley without a way through; the passage's width
function makeKit(m, api, P) {
  const { handBuilding, addProp, hash2 } = api;
  const [X0, Y0, X1, Y1] = P.rect;
  const W = m.w;
  const used = new Uint8Array((X1 - X0) * (Y1 - Y0));   // tiles a lot or a dressed patch has taken
  const at = (x, y) => (x >= X0 && y >= Y0 && x < X1 && y < Y1 ? (y - Y0) * (X1 - X0) + (x - X0) : -1);
  // (a plan of several rects: its own ground is inside them - what lies between them in its bounding box, the Stadium
  // District's park, is left to the generator by landscape and seal)
  const mine = P.rects ? (x, y) => P.rects.some((r) => x >= r[0] && y >= r[1] && x < r[2] && y < r[3]) : () => true;
  let nb = 0;
  // a tile the plan may still build on: in its area, grass (not road, pavement, plaza, rail), not reserved, not taken
  const free = (x, y) => { const k = at(x, y); if (k < 0 || used[k]) return false; const i = y * W + x; return m.tiles[i] === T.GRASS && !m.reserve[i] && m.land[i] && !(m.river && m.river[i]); };
  const take = (x, y, w, h) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const k = at(xx, yy); if (k >= 0) used[k] = 1; } };
  const allFree = (x, y, w, h) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (!free(xx, yy)) return false; return true; };
  const rnd = (x, y, k) => hash2(x, y, 7000 + k);   // a draw fixed by where it is (so reworking one block moves nothing else)
  const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];
  const fill = (x, y, w, h, t) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const k = at(xx, yy); if (k < 0) continue; const i = yy * W + xx; if (m.tiles[i] === T.GRASS && !m.reserve[i]) { m.tiles[i] = t; used[k] = 1; } } };
  const prop = (t, x, y, solid = 0, extra = null) => addProp(m, t, x * TILE, y * TILE, solid, extra);
  // repaint open ground the plan has already taken (a lawn on a paved court): never a road, a building or a kept plaza
  const paint = (x, y, w, h, t) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const k = at(xx, yy); if (k < 0) continue; const i = yy * W + xx, c = m.tiles[i]; if ((c === T.GRASS || c === T.PLAZA || c === T.LOT) && !(m.reserve[i] & ~16) && m.bld[i] < 0) { m.tiles[i] = t; used[k] = 1; } } };

  // a band with a back alley along one side of it (an alley's asphalt - roadRank 1 - on most of the tiles just beyond
  // its north or south edge)
  const alleyBy = (x0, x1, y0, y1) => {
    const on = (x, y) => y >= 0 && y < m.h && x >= 0 && x < W && m.tiles[y * W + x] === T.ROAD && m.roadRank[y * W + x] === 1;
    for (const ys of [[y0 - 1, y0 - 2, y0 - 3], [y1 + 1, y1 + 2, y1 + 3]]) {
      let n = 0, k = 0;
      for (let x = x0; x < x1; x += 2, k++) if (ys.some((y) => on(x, y))) n++;
      if (k && n * 2 >= k) return true;
    }
    return false;
  };

  const K = {
    m, P, free, take, allFree, rnd, pick, fill, paint, prop,
    count: () => nb,
    // one building (map.js handBuilding) on free tiles; null if they aren't all free
    building(o) {
      // (a named lot refused - its ground not all free - is written down: a plan's place that never got built is
      // otherwise silent. The Old Quarter's redevelopment site was a lawn for that, one tile into Elm Street's
      // pavement; tools/placementlint.mjs `lotRefused` reads the list against what stands)
      // (o.over: ground types a late lot may stand on though its own plan has taken them - the lot or the sand it laid
      // just before. Five of the plans' places asked for a building on ground they had already taken and never got
      // one: Tiki Glow on its beach, 24/7 Corner on its car park, the sports ground's clubhouse, the port's gate huts)
      const over = o.late && o.over ? (() => { for (let yy = o.y; yy < o.y + o.h; yy++) for (let xx = o.x; xx < o.x + o.w; xx++) { if (at(xx, yy) < 0 || m.bld[yy * W + xx] >= 0 || !(free(xx, yy) || o.over.includes(m.tiles[yy * W + xx]))) return false; } return true; })() : false;
      if (!over && !allFree(o.x, o.y, o.w, o.h)) { if (o.name && o.whole) (m.lotsRefused ||= []).push({ d: P.d, name: o.name, x: o.x, y: o.y, w: o.w, h: o.h }); return null; }
      // (o.late: a front a craft pass adds to a district already laid - it is built at the very end of the build
      // (lateLots3, below), so no other building's, lot's or place's number moves. Until then its ground is paving
      // nothing else builds on; what comes back says where it will stand: { late, tx, ty, tw, th, name, lot })
      if (o.late) {
        const { late, ...lot } = o;
        if (!over) fill(o.x, o.y, o.w, o.h, T.PLAZA);
        nb++;
        (m.lateLots ||= []).push({ d: P.d, ...lot });
        return { late: true, tx: o.x, ty: o.y, tw: o.w, th: o.h, name: o.name || null, lot };
      }
      take(o.x, o.y, o.w, o.h);
      nb++;
      return handBuilding(m, { d: P.d, ...o });
    },
    // (lawn the plan may dress: free, or the shore band's grass landscape() keeps as lawn - not taken yet)
    lawn(x, y) { const k = at(x, y), i = y * W + x; return free(x, y) || (k >= 0 && !used[k] && m.tiles[i] === T.GRASS && (m.reserve[i] & 4) && m.land[i] && m.bld[i] < 0); },
    // the free extent of a column inside a band: [southmost free y, northmost free y] scanning north from yS (or null)
    column(x, y0, y1, mask = null) {
      const ok = mask ? (xx, yy) => free(xx, yy) && mask(xx, yy) : free;
      let s = -1;
      for (let y = y1; y >= y0; y--) if (ok(x, y)) { s = y; break; }
      if (s < 0) return null;
      let n = s;
      while (n - 1 >= y0 && ok(x, n - 1)) n--;
      return [s, n];
    },
    // A row of lots facing south along [x0, x1) inside the band [y0, y1] (tiles, inclusive): each lot from `next(x, room,
    // i)` -> { w, ...building options, depth } | { gap: w, kind: 'passage' | 'yard' | 'garden' | 'plaza' } | null (stop).
    // Each lot's front stands on the row's southmost free tile under all its columns (so it steps back along a
    // diagonal street: what's left in front is paved and planted), as deep as `depth` allows and the band is free.
    row(x0, x1, y0, y1, next, opt = {}) {
      const made = [], mk = opt.mask || null, col = (xx) => K.column(xx, y0, y1, mk);
      // (the owner, 2026-10-23: "really long empty alleyways that could be broken up with more side alleys connecting
      // them") a row backing onto a back alley gets a way through to it at least every CUT tiles: a passage paved from
      // its street to the alley (K.gap 'passage': the bins, a bike rack) where the row has no gap of its own by then
      const cut = opt.cut ?? (alleyBy(x0, x1, y0, y1) ? CUT : 0);
      let x = x0, i = 0, since = 0;
      while (x < x1) {
        // skip columns with nothing free in the band
        const c0 = col(x);
        if (!c0 || c0[0] - c0[1] + 1 < 4) { x++; since = 0; continue; }
        const room = (() => { let r = 0; while (x + r < x1 && col(x + r)) r++; return r; })();
        const L = cut && since >= cut && room >= CUT_W + 8 ? { gap: CUT_W, kind: 'passage' } : next(x, room, i++);
        if (!L) break;
        const w = Math.min(L.w || L.gap || 1, room);
        if (w < 1) break;
        since = L.gap ? 0 : since + w;
        // the lot's front: the northmost of its columns' southmost free tiles; its back: as deep as wanted and free
        let front = y1, back = y0;
        for (let xx = x; xx < x + w; xx++) { const c = col(xx); if (!c) { front = -1; break; } front = Math.min(front, c[0]); back = Math.max(back, c[1]); }
        if (front < 0) { x += w; continue; }
        const depth = Math.min(L.depth || 99, front - back + 1);
        // (opt.north: the lots stand against the band's north edge - a row facing a street to the north, its yards
        // behind it to the south, where the camera sees them: the caller dresses them)
        const y = opt.north ? back : front - depth + 1;
        // the strip in front where the lot stepped back from the street (a diagonal's wedges): paved, a planter now and then
        // (opt.noStep: the caller lays the fronts itself - a suburb's lawns down to a street that bends)
        if (!opt.north && !opt.noStep) for (let xx = x; xx < x + w; xx++) { const c = K.column(xx, front + 1, y1, mk); if (c) { fill(xx, front + 1, 1, c[0] - front, T.PLAZA); if (c[0] - front >= 2 && rnd(xx, front, 3) < 0.18) prop(pick(['planter_g', 'planter_sq', 'potted', 'bench_m', 'flowers_a'], rnd(xx, front, 4)), xx + 0.5, front + 1.5, 10); } }
        if (L.gap) { K.gap(L.kind || 'passage', x, y, w, depth, opt); made.push({ gap: L.kind, x, y, w, h: depth }); x += w; continue; }
        // (a lot too shallow, or not all free: paved - or opt.fallback's kind of gap, a suburb's lawn)
        if (depth < (L.minDepth || 6)) { K.gap(opt.fallback || 'plaza', x, y, w, depth, opt); x += w; continue; }
        const b = K.building({ ...L, x, y, w, h: depth });
        if (b) made.push(b); else K.gap(opt.fallback || 'plaza', x, y, w, depth, opt);
        x += w;
      }
      return made;
    },
    // A gap between buildings: a paved passage (to the alley behind: bins, a bike), a walled yard (pallets, a dumpster,
    // a gate), a pocket garden (a tree, benches, flowers, an iron fence), or plain paving
    gap(kind, x, y, w, h, opt = {}) {
      if (kind === 'passage') {
        fill(x, y, w, h, T.PLAZA);
        prop(pick(['dump_g', 'dump_b', 'bikerack', 'trashcan'], rnd(x, y, 11)), x + w / 2, y + 2, 12);
        if (h >= 8 && rnd(x, y, 12) < 0.5) prop('bags', x + w / 2, y + 4, 0);
        return;
      }
      if (kind === 'yard') {
        fill(x, y, w, h, T.LOT);
        // (a van or a car parked in a yard deep enough: server/systems/traffic.js parks one in m.parking now and then)
        if (w >= 4 && h >= 9) m.parking.push({ x: (x + w / 2) * TILE, y: (y + h * 0.4) * TILE, a: Math.PI / 2, drive: true });
        const pool = opt.rough ? ['pallet', 'tires', 'drum', 'dump_o', 'crates', 'bags'] : ['pallet_s', 'crates', 'dump_g', 'bikerack', 'planks'];
        for (let k = 0; k < Math.max(1, Math.floor((w * h) / 30)); k++) prop(pick(pool, rnd(x + k, y, 13)), x + 1 + rnd(x, y + k, 14) * Math.max(1, w - 2), y + 1 + rnd(x + k, y + k, 15) * Math.max(1, h - 4), 10);
        api.streetWall(m, x, y + h - 1, w, () => rnd(x, y, 16), w >= 5);
        return;
      }
      if (kind === 'park') {
        // a pocket park in the row: lawn either side of a paved path in from the street, two trees, benches, a chess
        // table (the old men's game: server/systems/activities.js 'chess'), flower beds, an iron fence along the
        // pavement with its gate, a lamp
        fill(x, y, w, h, T.GRASS);
        const mx = Math.floor(x + w / 2);
        fill(mx - 1, y + 2, 2, h - 2, T.PLAZA);
        fill(x + 1, y + 2, w - 2, 2, T.PLAZA);
        for (const tx of [x + 2.5, x + w - 2.5]) prop(pick(['tree_b', 'tree_a'], rnd(tx, y, 22)), tx, y + Math.min(h - 3, 6), 12, { sp: pick(['streetPl', 'maple', 'magnolia', 'cherry'], rnd(tx, y, 23)), k: 1.2 });
        prop('bench_m', mx - 2.6, y + h - 3.2, 0); prop('bench_m', mx + 2.4, y + h - 3.2, 0);
        // (at the head of the path, between the trees: just north of the west tree its crown was drawn over it - the
        // owner's 11-06 "chess table hidden behind a tree")
        prop('cafetable', mx, y + 3, 0, { chess: 1, seat: 25 }); prop('chair', mx - 0.8, y + 3.1, 0, { v: 1, a: 0 }); prop('chair', mx + 0.8, y + 3.1, 0, { v: 1, a: 3.1416 });   // (chess: server activities.js plays there)
        for (const fx of [x + 1.4, x + w - 1.6]) prop('flowers_big', fx, y + h - 1.6, 0);
        if (h >= 10) prop('flowers_a', mx, y + 1.2, 0);
        prop('fenceline', x + 0.2, y + h - 0.3, 0, { kind: 'iron', tx: (mx - 1.6 - x) * TILE, ty: 0 });
        prop('fenceline', mx + 1.6, y + h - 0.3, 0, { kind: 'iron', tx: (x + w - 0.2 - mx - 1.6) * TILE, ty: 0 });
        prop('lamp', mx + 1.8, y + h - 1.4, 0);
        prop('trashcan', mx - 1.9, y + h - 1.2, 0);
        return;
      }
      if (kind === 'court') {
        // a public court in the row (the neighbourhood's): the painted half court with its hoop at the back, chain-link
        // round it with the gate on the pavement, the bleachers down one side, a bench and a bin by the gate, two lamps
        fill(x, y, w, h, T.LOT);
        const cw = Math.min(w - 4, 14), mx = x + 1 + cw / 2;
        prop('court', mx, y + 0.5, 0, { w: cw * TILE, d: Math.max(6, h - 3.4) * TILE, c1: '#3a6a5a', c2: '#c8703a' });
        prop('hoop', mx, y + 1.1, 6);
        prop('chainfence', x + 0.2, y + 0.2, 0, { tx: 0, ty: Math.round((h - 0.5) * TILE) });
        prop('chainfence', x + w - 0.2, y + 0.2, 0, { tx: 0, ty: Math.round((h - 0.5) * TILE) });
        prop('chainfence', x + 0.2, y + 0.2, 0, { tx: Math.round((w - 0.4) * TILE), ty: 0 });
        prop('chainfence', x + 0.2, y + h - 0.3, 0, { tx: Math.round((w - 4.6) * TILE), ty: 0 });
        prop('bleachers', x + 1 + Math.min(4, (w - 6) / 2), y + h - 1.5, 10, { len: Math.min(128, Math.round((w - 6) * TILE / 2)), rows: 2 });
        prop('bench_m', x + w - 2.4, y + h - 1.4, 0); prop('trashcan', x + w - 0.9, y + h - 1.6, 0);
        prop('lamp', x + 0.9, y + 1.2, 0); prop('lamp', x + w - 0.9, y + 1.2, 0);
        // (where a pick-up game is played: a later activity's - map.courtSpots)
        (m.courtSpots ||= []).push({ x: Math.round(mx * TILE), y: Math.round((y + h / 2) * TILE), w: cw, h, name: opt.courtName || 'Court' });
        return;
      }
      if (kind === 'garden') {
        fill(x, y, w, h, T.GRASS);
        prop(pick(['tree_a', 'tree_b'], rnd(x, y, 17)), x + w / 2, y + Math.min(h - 3, 4), 12, { sp: pick(['street', 'maple', 'oak'], rnd(x, y, 18)), k: 1.15 });
        if (w >= 5) { prop('bench_m', x + 1.5, y + h - 2, 0); prop('flowers_a', x + w - 2, y + h - 2.5, 0); }
        else prop('flowers_a', x + w / 2, y + h - 2.5, 0);
        if (h >= 8) prop(pick(['shrub_a', 'bush_c', 'flowers_big'], rnd(x, y, 19)), x + 1.5, y + 2, 0);
        return;
      }
      fill(x, y, w, h, T.PLAZA);
      if (w >= 3 && h >= 3 && rnd(x, y, 20) < 0.5) prop(pick(['planter_g', 'potted', 'bench_m', 'planter_sq'], rnd(x, y, 21)), x + w / 2, y + h / 2, 8);
    },
    // Plant what the plan left open, before seal() would pave it (the owner, 2026-10-17: "a lot of big open pavilion
    // spaces"): lawn, its trees and shrubs on a jittered grid wherever the lawn is open all round them; the shore band's
    // grass in the plan's district kept as lawn too. opt.rect: only there; opt.tree(x, y, r) -> [prop, sp, k] or null
    // (what grows at a spot: palms by the water, plane trees by a street...); opt.bare: how much of the grid stays open.
    landscape(opt = {}) {
      const [lx0, ly0, lx1, ly1] = opt.rect || P.rect, mine2 = new Uint8Array((X1 - X0) * (Y1 - Y0));
      for (let y = Math.max(Y0, ly0); y < Math.min(Y1, ly1); y++) for (let x = Math.max(X0, lx0); x < Math.min(X1, lx1); x++) {
        const k = at(x, y), i = y * W + x;
        if (m.dist[i] !== P.d || !mine(x, y)) continue;
        if (free(x, y)) { used[k] = 1; mine2[k] = 1; }
        else if (!used[k] && m.tiles[i] === T.GRASS && (m.reserve[i] & 4) && m.land[i]) { m.reserve[i] |= 16; used[k] = 1; mine2[k] = 1; }
      }
      const lawn = (x, y) => { const k = at(x, y); return k >= 0 && m.tiles[y * W + x] === T.GRASS && m.bld[y * W + x] < 0; };
      const G = opt.grid || 6, bare = opt.bare ?? 0.3;
      for (let gy = ly0; gy < ly1; gy += G) for (let gx = lx0; gx < lx1; gx += G) {
        const x = gx + Math.floor(rnd(gx, gy, 801) * G), y = gy + Math.floor(rnd(gx, gy, 802) * G), k = at(x, y);
        if (k < 0 || !mine2[k]) continue;
        let ok = true;
        for (let dy = -2; dy <= 2 && ok; dy++) for (let dx = -2; dx <= 2; dx++) if (!lawn(x + dx, y + dy)) { ok = false; break; }
        if (!ok) continue;
        const r = rnd(x, y, 803);
        if (r < bare) continue;
        const pl = opt.tree ? opt.tree(x, y, r) : r < 0.85 ? [rnd(x, y, 804) < 0.5 ? 'tree_a' : 'tree_b', pick(['streetPl', 'maple', 'oak', 'magnolia', 'cherry'], rnd(x, y, 805)), 1.05 + rnd(x, y, 806) * 0.25] : [pick(['shrub_a', 'bush_c', 'flowers_big'], rnd(x, y, 807)), null, 1];
        if (!pl) continue;
        const [t, sp, kk] = pl;
        prop(t, x + 0.5, y + 0.5, t === 'tree_a' || t === 'tree_b' ? 12 : t === 'palm_a' ? 10 : 0, sp ? { sp, k: kk } : null);
      }
    },
    // Close the plan's area: every tile left open is paved (by a street) or planted, and reserved from the block filler.
    seal() {
      for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
        const k = at(x, y), i = y * W + x;
        // (the plan's own lawns and gardens kept from the block filler, which builds on any open grass it finds)
        if (used[k] && m.tiles[i] === T.GRASS) { m.reserve[i] |= 16; continue; }
        if (used[k] || m.tiles[i] !== T.GRASS || m.reserve[i] || !m.land[i]) continue;
        if (m.dist[i] !== P.d || !mine(x, y)) continue;
        // (by a pavement: paved; deeper in: a patch of green - a back garden, the inside of a block)
        let pave = false;
        for (let dy = -1; dy <= 1 && !pave; dy++) for (let dx = -1; dx <= 1; dx++) { const t = m.tiles[(y + dy) * W + x + dx]; if (t === T.SIDEWALK || t === T.PLAZA) { pave = true; break; } }
        m.tiles[i] = pave ? T.PLAZA : T.GRASS;
        m.reserve[i] |= 16;
      }
    },
  };
  return K;
}

// ---------------------------------------------------------------------------------------------------------------
// One building placed whole (the generator's own lots are shared/map.js placePrefab's): its tiles, its lot record (the
// old renderer's), its business or home.
//   handBuilding(m, o): o = { x, y, w, h (tiles: the footprint), d (district; default the one under its middle), key
//   (the lot's kind as the old renderer knows it: 'apt1', 'conv', 'rest2'...; default 'apt1'), arch, art, name, back
//   (its front faces away from the camera: a plain back wall to the south), whole (drawn as one section), roof ('tar'...:
//   a plain roofed building with no lot of its own), door (tile x of its front door, on the south side), poi ({ kind,
//   label, fixed }: its business; label defaults to the name), home ({ kind: 'apartment' | 'house' | 'shack', price,
//   slots }: one home behind its door), signs (extra sign texts along its front: [{ x (tile), text }]) } -> the building
// A building planned too big (BIG3; the owner, 12-02 - "these types of giant buildings ... just huge for no reason and
// cover the entire street"; his rule since 11-03, "no huge plain buildings", and 11-14, "open up the blocks". Only the
// stadium's stands and the airport keep their size; the rest is cut "by what fits", his word): the place keeps a front
// no wider than BIG3.w and no deeper than BIG3.h on its street side, with its door, sign and business; a wide one's rest
// becomes neighbours of that size with a paved passage between each (a strip's shop units shared out among them); a
// deep one's back becomes ground that suits it - a hospital's garden (its helicopter's pad on the lawn: shared/flight.js
// airfields), a works', a warehouse's or a market's yard, behind anything else a plain annex past a passage (a garden if
// shallow). Every plan's building comes through here (the kit's, a late front's, the Harbor's raw ones). -> the place's
function handBuilding(m, o) {
  if (o.keepBig || !bigOver(o, o.d ?? m.dist[(o.y + (o.h >> 1)) * m.w + o.x + (o.w >> 1)])) return handBuilding1(m, o);
  const north = o.face === 'N', W0 = o.w, H0 = o.h, PASS = BIG3.pass, W = m.w;
  // (a strip of shops or a big-box store is long by nature - one low front along its car park: only its depth is cut)
  const n = o.key === 'strip' || o.h <= BIG3.long ? 1 : Math.max(1, Math.ceil((W0 + PASS) / (BIG3.w + PASS))), pw = Math.floor((W0 - (n - 1) * PASS) / n);
  const h = Math.min(H0, BIG3.h), y = north ? o.y : o.y + H0 - h, back = H0 - h, by = north ? o.y + h : o.y;
  const units = o.units || null, mid = n >> 1, OPEN = new Set([T.GRASS, T.PLAZA, T.LOT, T.SAND, T.DIRT]);
  const lay = (x0, y0, w, hh, t) => { for (let yy = y0; yy < y0 + hh; yy++) for (let xx = x0; xx < x0 + w; xx++) { const i = yy * W + xx; if (OPEN.has(m.tiles[i]) && m.bld[i] < 0) m.tiles[i] = t; } };
  const put = (t, x, yy, solid = 0) => { if (ADD_PROP) ADD_PROP(m, t, x * TILE, yy * TILE, solid); };
  const share = (k) => (units ? units.filter((_, i) => Math.floor(i * n / units.length) === k) : null);
  // (and no taller than the towers' cap of floors - a cut piece stands too small for the towers' split to lower it)
  const fl = o.art && o.art.spec && o.art.spec.floors > BIG3.floors && !TOWER_LANDMARKS.includes(o.name) ? BIG3.floors : null;
  if (fl) o = { ...o, art: { ...o.art, spec: { ...o.art.spec, floors: fl } }, ...(o.floors > fl ? { floors: fl } : null) };
  let main = null;
  for (let k = 0; k < n; k++) {
    const x = o.x + k * (pw + PASS), w = k === n - 1 ? o.x + W0 - x : pw, u = share(k);
    if (k > 0) { lay(x - PASS, y, PASS, h, T.PLAZA); put(k & 1 ? 'dump_g' : 'bikerack', x - PASS / 2, north ? y + h - 2 : y + 2, 12); }
    if (k === mid) {
      const door = o.door !== undefined && o.door !== null ? Math.max(x, Math.min(x + w - 1, o.door)) : o.door;
      const signs = (o.signs || []).filter((q) => q.x >= x && q.x < x + w);   // (its extra signs that stand on its own front)
      main = handBuilding1(m, { ...o, x, y, w, h, door, signs, ...(units ? { units: u.length ? u : units.slice(0, 1) } : null) });
      main.cut = { w: W0, h: H0 };
    } else handBuilding1(m, { d: o.d, x, y, w, h, key: u && u.length ? o.key || 'apt1' : 'apt1', look: o.look, floors: o.floors, face: o.face, art: o.art && o.art.spec ? { spec: { ...o.art.spec, plaques: [], blades: [], neon: undefined, cross: undefined, portico: undefined, picSign: undefined } } : undefined, poi: false, ...(u && u.length ? { units: u, name: o.name } : { door: null }) });
  }
  if (back > 0) {
    const kind = String(o.key || '') + ' ' + String((o.poi && o.poi.kind) || '');
    const garden = () => { lay(o.x, by, W0, back, T.GRASS); for (let tx = o.x + 3; tx < o.x + W0 - 2; tx += 7) for (let ty = by + 2; ty < by + back - 1; ty += 6) put('tree_a', tx, ty + 0.5, 10); put('bench_a', o.x + W0 / 2, north ? by + back - 1.5 : by + 1.5, 0); };
    if (/hospital|clinic|medical/.test(kind)) garden();
    else if (/warehouse|industrial|market|works|freight|storage|depot/.test(kind)) { lay(o.x, by, W0, back, T.LOT); (m.openYards ||= []).push({ x: o.x, y: by, w: W0, h: back, k: 'lot', cut: true });   // (a back lot the street dice games may use - world3-openblocks.js diceDown)
      for (let tx = o.x + 2; tx < o.x + W0 - 2; tx += 6) put(tx % 12 < 6 ? 'pallet' : 'crates', tx, by + back / 2, 12); }
    else if (back >= BIG3.annex + PASS) {
      const ay = north ? by + PASS : by, ah = back - PASS;
      lay(o.x, north ? by : by + ah, W0, PASS, T.PLAZA);
      for (let k = 0; k < n; k++) { const x = o.x + k * (pw + PASS), w = k === n - 1 ? o.x + W0 - x : pw; if (k > 0) lay(x - PASS, ay, PASS, ah, T.PLAZA); handBuilding1(m, { d: o.d, x, y: ay, w, h: ah, roof: 'tar', back: true, door: null, poi: false }); }
    } else garden();
  }
  (m.bigCut ||= []).push({ name: o.name || null, key: o.key || null, x: o.x, y: o.y, was: [W0, H0], now: [Math.min(W0, pw), h], parts: n });
  return main;
}
function handBuilding1(m, o) {
  const { x, y, w } = o, bid = m.buildings.length, front = o.front || 0, h = o.h - front;   // (front: a forecourt that much deep, the lot's own)
  const d = o.d ?? m.dist[(y + (h >> 1)) * m.w + x + (w >> 1)];
  const b = { id: bid, prefab: -1, tx: x, ty: y, tw: w, th: h, kind: o.roof ? 'roof' : o.key || 'apt1', name: o.name || 'Building', business: null, signs: [], hand: true };
  if (o.arch) b.arch = o.arch;
  if (o.art) b.art = o.art;
  if (o.back) b.back = true;
  if (o.whole) b.whole = true;
  if (o.look) b.handLook = o.look;
  if (o.trade) b.trade = o.trade;   // (what the shop is - books, records, laundry, diner: its walk-in, later)
  if (o.roof) { m.roofs.push({ tx: x, ty: y, tw: w, th: h, kind: o.roof, seed: Math.floor(hash2(x, y, 977) * 1e9), d, b: bid }); b.roof = m.roofs.length - 1; }
  else { b.prefab = m.prefabs.length; m.prefabs.push({ key: b.kind, tx: x, ty: y, tw: w, th: h + front, rot: 0, d, solid: [0, 0, w, h], hand: true }); }
  for (let ty = y + h; ty < y + h + front; ty++) for (let tx = x; tx < x + w; tx++) if (m.tileAt(tx, ty) === T.GRASS) m.set(tx, ty, T.PLAZA);
  m.buildings.push(b);
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) { m.set(tx, ty, T.BUILDING); m.bld[ty * m.w + tx] = bid; }
  // (face 'N': its front and door on the north side, onto a street there - drawn from the camera's side as its back)
  // (11-30, the owner: "make everything south (or southeast or southwest) facing" - homes too: a building that is only
  // a home has its door on the wall you see, whichever street its plan fronts it on. `planN` remembers the plan's side:
  // world3-homesouth.js slides the door along a south wall partly built against, and turns a home back north - with
  // its plain back - where the whole south wall stands against another building.)
  const homeOnly = !!o.home && !o.poi && !o.units, north = o.face === 'N' && !homeOnly;
  if (o.face === 'N' && homeOnly) b.planN = true;
  if (north) b.back = true;
  if ((o.back && !north) || o.door === null) return b;
  const dtx = Math.max(x, Math.min(x + w - 1, o.door ?? x + (w >> 1)));
  b.door = { tx: dtx, ty: north ? y - 1 : y + h };
  const px = (dtx + 0.5) * TILE, py = north ? (y - 0.7) * TILE : (y + h + 0.7) * TILE;
  if (o.units) {
    // a strip of shop units side by side (units: [[poi kind, label], ...]): a door, a sign and a business each, evenly
    // along its front (buildInteriors makes a walk-in unit of each walk-in kind)
    const n = o.units.length;
    o.units.forEach(([kind, label], k) => {
      const ux = Math.min(x + w - 1, x + Math.floor((k + 0.5) * w / n)), ux0 = (ux + 0.5) * TILE;
      m.pois.push({ id: m.pois.length, kind, label, x: ux0, y: py, r: 48, b: bid, fixed: true });
      b.signs.push({ x: ux0, y: (y + h - 0.6) * TILE, text: label });
    });
    b.business = o.units[0][0];
  }
  const addHome = (hx, hy) => {
    const H = o.home, dist = DISTRICTS[d], id = m.homes.length;
    const kind = H.kind || 'apartment', apt = kind === 'apartment', shack = kind === 'shack';
    const price = H.price ?? (shack ? 6000 : apt ? (dist.tier === 'lux' ? 30000 : dist.tier === 'low' || dist.tier === 'rough' ? 11000 : 15000) : (dist.turf ? 12000 : dist.tier === 'lux' ? 60000 : 25000));
    const home = { id, kind, name: H.name || `${dist.name} ${apt ? 'Apt' : shack ? 'Shack' : 'House'} #${id + 1}`, price, slots: H.slots ?? (apt ? 2 : shack ? 1 : 3), x: hx, y: hy, garage: H.garage || { x: (x + w * 0.5) * TILE, y: (y + h + 2.5) * TILE, a: 0 }, b: bid };
    m.homes.push(home);
    m.pois.push({ id: m.pois.length, kind: 'home', home: id, label: home.name, x: hx, y: hy, r: 40, b: bid });
    b.home = id;
  };
  if (o.units) { /* (the strip's units, above) */ } else if (o.poi) {
    const label = o.poi.label || b.name;
    b.business = o.poi.kind;
    const poi = { id: m.pois.length, kind: o.poi.kind, label, x: px, y: py, r: o.poi.kind === 'delivery' ? 40 : 48, b: bid, fixed: o.poi.fixed !== false };
    if (o.poi.walk) { poi.walk = true; poi.store = o.poi.store || (o.art && o.art.shop && o.art.shop.kind) || 'mart'; }   // (a shop you walk into: shared/map.js buildInteriors)
    if (o.poi.food) poi.food = true;
    if (o.poi.bath) poi.bath = o.poi.bath;   // (a bathhouse: its door onto its floor - server/systems/bathhouse.js; a word: its house's plan, homelayout.js 'bath' + it)
    if (o.poi.flagship) poi.flagship = true;   // (the Neon Strip's Pixel Arcade: the biggest floor - server/systems/arcade.js)   // (a food place's counter sells a plate as well as coffee: server/systems/economy.js)
    m.pois.push(poi);
    b.signs.push({ x: px, y: (y + h - 0.6) * TILE, text: label });
    // a precinct (sub: not the headquarters - the police spawn, the helipad stay at the first station the generator placed)
    if (o.poi.kind === 'police') { if (!o.poi.hq) poi.sub = true; m.pois.push({ id: m.pois.length, kind: 'evidence', label: 'Evidence Locker', x: (x + w - 1) * TILE, y: py, r: 56, b: bid }); }
    if (o.poi.kind === 'pharmacy' || o.poi.vend) { const vx = px + 56, vy = py + 12; if (vx < (x + w) * TILE - 8) { m.props.push({ t: 'vend_cola', x: vx, y: vy }); m.pois.push({ id: m.pois.length, kind: 'vending', label: 'Vending Machine', x: vx, y: vy + 18, r: 32 }); } }
    // a flat over the shop: its own door at the other end of the front (o.home with o.poi)
    if (o.home && !north && w >= 5) { const hx = dtx - x < w / 2 ? x + w - 1 : x; addHome((hx + 0.5) * TILE, py); }
  } else if (o.home) addHome(px, py);
  else if (o.poi !== false && o.name) m.pois.push({ id: m.pois.length, kind: 'delivery', label: b.name, x: px, y: py, r: 40, b: bid, fixed: true });
  for (const s of o.signs || []) b.signs.push({ x: (s.x + 0.5) * TILE, y: (y + h - 0.6) * TILE, text: s.text });
  return b;
}
