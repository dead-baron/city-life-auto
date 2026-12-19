// World v3's sewers as a network (the owner, 12-14 22:30: "an interconnected underground tunnel and sewer system as an
// alternative way to get around certain parts of the city ... a few simple connected tunnels that lead to different
// manhole covers or sewer entrances or even a runoff tunnel going out to the water ... maybe they connect to the
// caves"; 12-15: "Yes let's build the sewers"). It grows from the two routes the world already had (sewerplan.js
// baseRoutes: under the street by the underground station, round the streets with the most covers) and works by rule,
// so a changed map lays its own:
//   * the mains joined: the shortest way under covered streets from the station's route to every other;
//   * the outfall: the mains' nearest piece of open beach facing south - a culvert on from the nearest junction to a
//     stone headwall at the top of the sand (a prop, 'outfall': the page draws it; you walk in and out of its arch),
//     the stream running out to the water;
//   * a mine's drain: a town whose streets come within a walk of a mine with a cave gets a drain under its main
//     street, ending in a grate you squeeze through into that cave (and back: the cave's end is found from the cave
//     as it is carved - shared/caverns.js drainEnd).
// Signs on the walls at each junction say where a tunnel leads. All of it is the plan (m.sewers: sewerplan.js); the
// tunnels are carved from it by shared/underground.js, run by server/systems/underground.js, drawn by
// client/underground/view.js.
// Deterministic: plain arithmetic on the map as built; inside generateCity (withDeterministicMath).
import { TILE, T } from './constants.js';
import { DISTRICTS } from './mapcore.js';
import { streetGraph, baseRoutes, finishPlan, shortest, reach, routeAlong, nodesOf, fromNode, len, segDist, nearestOn } from './sewerplan.js';

export const SEWERS3 = {
  join: 22000,        // px: a route further than this under the streets from the station's stays on its own
  outfall: { reach: 16000, culvert: 1800, water: 8, half: 2, w: 112, h: 34, arch: 60 },   // (reach: under streets from the mains; culvert: on from the junction; water: tiles of it south; half: the beach each side, tiles)
  drain: { near: 3500, clear: 1750, most: 7000, covers: 3 },   // (near: a junction this close to the mine's mouth; clear: but this far to one side of it - the cave's own rock; most: px of street)
  sign: { along: 96, off: 36, every: 1700, slide: 32, tries: 12 },
  cells: { tunnel: 52, stream: 15, shaft: 26 },   // (px, as shared/underground.js carves them: SEWER_HW, STREAM_HW, a shaft's disc - test/world3sewers.test.js holds the two together)
  grate: { near: 2400, min: 140, clear: 260, apart: 1800, most: 8 },   // (an alley's grate: its middle within near px of a tunnel - the city's alleys run a block or two off the covered streets - and at least min off it, clear px from every cover, apart from the next grate; at most `most`)
};
const WATER = (t) => t === T.WATER || t === T.DEEP;
const up = (s) => String(s || '').toUpperCase();

export function buildSewers3(m, H3) {
  const out = { routes: 0, manholes: 0, px: 0, joined: 0, outfall: null, drains: 0 };
  if (!m.edges || !m.nodes) return out;
  const G = streetGraph(m), node = new Map(m.nodes.map((n) => [n.id, n]));
  const routes = baseRoutes(G), signs = [];
  if (!routes.length) { m.sewers = finishPlan(G, routes, signs); return out; }
  const used = new Set(routes.flatMap((r) => r.edges));
  const main = routes.find((r) => r.door) || routes[0];
  main.name = main.door ? main.door.name : streetName(G, main);
  const net = new Set(nodesOf(G, main));
  // a sign a little way along P (a tunnel's points, the way you'd walk): where that way leads. Asked for here, placed
  // once every tunnel is known (signAt: on a walkway's cell, clear of a stream and of a ladder's shaft)
  const wants = [];
  const sign = (P, t, along = SEWERS3.sign.along) => { if (t && P.length > 1) wants.push({ P, t: up(t), along }); };
  // a tunnel between two places: a plate at each end, and one each way every so often along it
  const plates = (P, ahead, back) => {
    let total = 0;
    for (let i = 1; i < P.length; i++) total += len(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
    const R = [...P].reverse();
    sign(P, ahead); sign(R, back);
    for (let s = SEWERS3.sign.every; s < total - SEWERS3.sign.every / 2; s += SEWERS3.sign.every) { sign(P, ahead, s); sign(R, back, total - s); }
  };
  // signs along a route toward a spot on it (the station's door, its junction with the mains, a drain's grate): every
  // so often either side of the spot, pointing at it (round a loop: the shorter way)
  const toward = (r, x, y, t) => {
    const P = r.pts, cum = [0], E = SEWERS3.sign.every;
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + len(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
    const total = cum[cum.length - 1], pr = nearestOn(P, x, y), at = cum[pr.i - 1] + len(pr.x - P[pr.i - 1].x, pr.y - P[pr.i - 1].y);
    const loop = P.length > 2 && len(P[0].x - P[P.length - 1].x, P[0].y - P[P.length - 1].y) < 1, R = [...P].reverse();
    for (let s = E / 2; s < total; s += E) {
      let d = s - at;   // (how far past the spot, the way P runs)
      if (loop) { if (d > total / 2) d -= total; else if (d < -total / 2) d += total; }
      if (Math.abs(d) < E / 2) continue;   // (by the spot itself: it is in sight)
      if (d > 0) sign(R, t, total - s); else sign(P, t, s);
    }
  };
  if (main.door) toward(main, main.door.x, main.door.y, main.name);
  // ---- the mains joined ------------------------------------------------------------------------------------------------
  for (const r of [...routes]) {
    if (r === main) continue;
    r.name = r.name || placeName(m, r);
    const goal = nodesOf(G, r), way = shortest(G, [...net], (n) => goal.has(n), used);
    if (!way || way.d > SEWERS3.join) { r.net = -1; continue; }   // (too far: its own tunnels, numbered below)
    const c = routeAlong(G, way.steps);
    c.name = r.name;
    routes.push(c);
    for (const id of c.edges) used.add(id);
    plates(c.pts, r.name, main.name);   // (toward that route's place, and back toward the station)
    { const J = node.get(way.end); if (J) toward(r, J.x, J.y, main.name); }   // (and along that route: the way back)
    for (const n of nodesOf(G, c)) net.add(n);
    for (const n of goal) net.add(n);
    out.joined++;
  }
  // ---- the outfall -------------------------------------------------------------------------------------------------------
  const site = outfallSite(m, G, node, net, used);
  if (site && H3 && H3.addProp) {
    const O = SEWERS3.outfall, way = site.way, c = way.steps.length ? routeAlong(G, way.steps) : { pts: [{ x: site.n.x, y: site.n.y }], manholes: [], edges: [] };
    // on from the junction under open ground: to above the mouth, then straight down to it
    c.pts.push({ x: site.x, y: site.y - 4 * TILE }, { x: site.x, y: site.y - 10 });
    c.out = { x: site.x, y: site.y - 44, mx: site.x, my: site.y + 20 };
    c.name = 'the outfall';
    routes.push(c);
    for (const id of c.edges) used.add(id);
    for (const n of nodesOf(G, c)) net.add(n);
    plates(c.pts, 'Outfall', main.name);
    // the headwall on the surface: a stone wall across the top of the sand, its arch facing the water; solid along
    // its length (you go in by its arch: server/systems/underground.js)
    const wx = site.x, wy = site.y - 11;
    if (H3.removeProps) H3.removeProps(m, (x, y) => Math.abs(x - wx) < O.w / 2 + 14 && y > wy - 30 && y < site.y + TILE + 8);
    H3.addProp(m, 'outfall', wx, wy, 0, { w: O.w, h: O.h, aw: O.arch });
    for (let x = -O.w / 2 + 10; x <= O.w / 2 - 10; x += 23) m.addSolidProp(Math.round(wx + x), wy, 11);
    out.outfall = { x: wx, y: site.y, tx: site.tx, ty: site.ty, culvert: Math.round(site.d) };
  }
  // ---- a mine's drain ------------------------------------------------------------------------------------------------------
  let nets = 1;
  for (const r of routes) if (r.net === -1) r.net = nets++;
  for (const q of m.natureSites || []) {
    if (q.kind !== 'mine' || q.cave === false) continue;
    const D = SEWERS3.drain;
    let best = null;
    for (const n of m.nodes) {
      if (!G.adj.has(n.id) || net.has(n.id)) continue;
      const d = len(n.x - q.x, n.y - q.y);
      if (d < D.near && Math.abs(n.x - q.x) >= D.clear && (!best || d < best.d)) best = { n, d };
    }
    if (!best) continue;
    // under the street that leads away from the mine, straight on while it carries on
    const steps = [];
    let at = best.n.id, dx = best.n.x - q.x, dy = best.n.y - q.y, total = 0;
    for (;;) {
      const l = len(dx, dy) || 1;
      let pick = null;
      for (const { e, to } of G.adj.get(at) || []) {
        if (used.has(e.id) || steps.some((s) => s.e === e)) continue;
        const P = fromNode(e, at), k = P[Math.min(P.length - 1, 3)], pl = len(k.x - P[0].x, k.y - P[0].y) || 1;
        const dot = ((k.x - P[0].x) * dx + (k.y - P[0].y) * dy) / (pl * l);
        if (dot > (steps.length ? 0.8 : 0.3) && (!pick || dot > pick.dot)) pick = { e, to, dot, P };
      }
      if (!pick || total + pick.e.len > D.most) break;
      steps.push({ from: at, e: pick.e, to: pick.to });
      total += pick.e.len;
      const P = pick.P, k = P.length - 1;
      dx = P[k].x - P[Math.max(0, k - 3)].x; dy = P[k].y - P[Math.max(0, k - 3)].y; at = pick.to;
    }
    if (!steps.length) continue;
    const c = routeAlong(G, steps);
    if (c.manholes.length < D.covers) continue;
    c.net = nets++;
    c.name = placeName(m, c) || q.name;
    c.cave = { x: Math.round(best.n.x), y: Math.round(best.n.y), mx: q.x, my: q.y, name: q.name || 'the mine' };
    routes.push(c);
    for (const id of c.edges) used.add(id);
    toward(c, c.cave.x, c.cave.y, c.cave.name);
    out.drains++;
  }
  // the alley grates (the owner, 12-14 22:30: "pop into a manhole or through a grate in an alley"; his word for this
  // world update, 12-18): an alley running near the network gets an iron grate in the middle of its paving and a
  // tunnel of its own on to the nearest one - a way in and out off the street. A grate is a cover of its own route ({ g: 1 }:
  // the ground bake draws a grate, not a lid; server/systems/underground.js says so); the closest alleys first.
  out.grates = alleyGrates(m, routes, sign);
  for (const q of wants) { const at = signAt(routes, q.P, q.along); if (at) signs.push({ x: at.x, y: at.y, a: at.a, t: q.t }); }
  m.sewers = finishPlan(G, routes, signs);
  out.routes = routes.length;
  for (const r of routes) { out.manholes += r.manholes.length; for (let i = 1; i < r.pts.length; i++) out.px += len(r.pts[i].x - r.pts[i - 1].x, r.pts[i].y - r.pts[i - 1].y); }
  out.px = Math.round(out.px);
  return out;
}

// the alley grates: { routes they reach, grates } (see buildSewers3)
function alleyGrates(m, routes, sign) {
  const A = SEWERS3.grate, cands = [], net = routes.slice();
  for (const e of m.edges || []) {
    if (e.kind !== 'alley' || e.lvl !== 0 || !e.pts || e.pts.length < 2) continue;
    const a = e.pts[0], b = e.pts[e.pts.length - 1], x = Math.round((a.x + b.x) / 2), y = Math.round((a.y + b.y) / 2);
    let best = null;
    for (const r of net) { const q = nearestOn(r.pts, x, y); if (!best || q.d < best.q.d) best = { r, q }; }
    if (!best || best.q.d < A.min || best.q.d > A.near) continue;
    if (net.some((r) => r.manholes.some((c) => len(c.x - x, c.y - y) < A.clear) || (r.out && len(r.out.mx - x, r.out.my - y) < A.apart) || (r.door && len(r.door.x - x, r.door.y - y) < A.apart))) continue;   // (and well away from the outfall and the station's door: one way in at a place)
    cands.push({ e, x, y, ...best });
  }
  cands.sort((p, q) => p.q.d - q.q.d || p.x - q.x || p.y - q.y);
  const took = [];
  for (const c of cands) {
    if (took.length >= A.most || took.some((t) => len(t.x - c.x, t.y - c.y) < A.apart)) continue;
    took.push(c);
    const pts = [{ x: c.x, y: c.y }, { x: Math.round(c.q.x), y: Math.round(c.q.y) }];
    routes.push({ pts, manholes: [{ x: c.x, y: c.y, e: c.e.id, g: 1 }], edges: [], net: c.r.net || 0, name: c.r.name, grate: 1 });
    sign([...pts].reverse(), 'TO THE ALLEY', 40);
  }
  return took.length;
}

// Where a sign goes: `along` px down P, to one side of the tunnel's middle, on a walkway - the cell it falls in is one
// the carving makes a walkway (its centre within the tunnel of some route, outside every stream, clear of a ladder's
// shaft); slid on down the tunnel, or to the other side, till it is. { x, y, a (the way P runs there) } or null.
function signAt(routes, P, along) {
  const C = SEWERS3.cells, S = SEWERS3.sign;
  const walkway = (x, y) => {
    const cx = (Math.floor(x / TILE) + 0.5) * TILE, cy = (Math.floor(y / TILE) + 0.5) * TILE;
    let near = Infinity;
    for (const r of routes) {
      for (let i = 1; i < r.pts.length; i++) near = Math.min(near, segDist(cx, cy, r.pts[i - 1].x, r.pts[i - 1].y, r.pts[i].x, r.pts[i].y).d);
      for (const c of r.manholes) if (len(cx - c.x, cy - c.y) <= C.shaft + 23) return false;   // (the shaft's own cells, and the walkway out to it)
      if (r.door && len(cx - r.door.x, cy - r.door.y) < 96) return false;
    }
    return near > C.stream && near <= C.tunnel;
  };
  for (let k = 0; k < S.tries; k++) {
    let left = along + k * S.slide, i = 1;
    for (; i < P.length - 1; i++) { const l = len(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); if (l >= left) break; left -= l; }
    const dx = P[i].x - P[i - 1].x, dy = P[i].y - P[i - 1].y, l = len(dx, dy) || 1;
    if (left > l) return null;   // (past the tunnel's end)
    for (const side of [1, -1]) {
      const x = Math.round(P[i - 1].x + dx / l * left - dy / l * S.off * side), y = Math.round(P[i - 1].y + dy / l * left + dx / l * S.off * side);
      if (walkway(x, y)) return { x, y, a: Math.round(Math.atan2(dy, dx) * 100) / 100 };
    }
  }
  return null;
}

// what a sign calls a route: its district's name (where most of its covers are), else its street's
function placeName(m, r) {
  const n = new Map();
  if (m.dist) for (const c of r.manholes) {
    const tx = Math.floor(c.x / TILE), ty = Math.floor(c.y / TILE), d = m.inside(tx, ty) ? DISTRICTS[m.dist[m.idx(tx, ty)]] : null;
    if (d && d.name) n.set(d.name, (n.get(d.name) || 0) + 1);
  }
  let best = null;
  for (const [k, v] of n) if (!best || v > best.v) best = { k, v };
  return best ? best.k : '';
}
function streetName(G, r) { const e = G.byId.get(r.edges[0]); return (e && e.name) || 'the mains'; }

// The outfall's place: a tile of sand with open water to the south of it, the shore running straight either side, land
// behind it for the headwall, nothing of a bridge or a pier near - the one that takes the least new tunnel (under
// streets from the network to a junction, then twice the culvert on from there, since nothing climbs out of a
// culvert). { tx, ty (the sand tile), x, y (px: the middle of the top of that tile - the foot of the headwall), n (the
// junction), d (the culvert, px), way (shortest's, from the network) }
export function outfallSite(m, G, node, net, used) {
  const O = SEWERS3.outfall, far = reach(G, [...net], used);
  const near = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [id, d] of far) {
    if (d > O.reach) continue;
    const n = node.get(id);
    if (!n) continue;
    near.push({ n, d });
    x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y);
  }
  if (!near.length) return null;
  const at = (tx, ty) => (m.inside(tx, ty) ? m.tiles[m.idx(tx, ty)] : T.DEEP);
  const land = (t) => !WATER(t) && t !== T.BRIDGE && t !== T.DOCK && t !== T.BUILDING && t !== T.ROAD && t !== T.WALL;
  const tx0 = Math.floor((x0 - O.culvert) / TILE), tx1 = Math.floor((x1 + O.culvert) / TILE), ty0 = Math.floor((y0 - O.culvert) / TILE), ty1 = Math.floor((y1 + O.culvert) / TILE);
  let best = null;
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    if (at(tx, ty) !== T.SAND || !WATER(at(tx, ty + 1))) continue;
    let ok = true;
    for (let k = 1; k <= O.water && ok; k++) if (!WATER(at(tx, ty + k))) ok = false;
    for (let dx = -O.half; dx <= O.half && ok; dx++) {
      if (at(tx + dx, ty) !== T.SAND || !WATER(at(tx + dx, ty + 1)) || !WATER(at(tx + dx, ty + 2))) ok = false;
      else if (!land(at(tx + dx, ty - 1)) || !land(at(tx + dx, ty - 2))) ok = false;
    }
    for (let dx = -O.half - 3; dx <= O.half + 3 && ok; dx++) for (let dy = -1; dy <= 4 && ok; dy++) { const t = at(tx + dx, ty + dy); if (t === T.BRIDGE || t === T.DOCK) ok = false; }
    if (!ok) continue;
    const x = (tx + 0.5) * TILE, y = ty * TILE;
    for (const { n, d } of near) {
      const c = len(n.x - x, n.y - (y - 4 * TILE));
      if (c > O.culvert || n.y > y - 3 * TILE) continue;   // (the junction up the shore from the mouth: the culvert runs down to it)
      const cost = d + c * 2;
      if (!best || cost < best.cost || (cost === best.cost && (ty < best.ty || (ty === best.ty && tx < best.tx)))) best = { tx, ty, x, y, n, d: c, cost };
    }
  }
  if (!best) return null;
  // (from the network's nearest junction, along streets no route has yet)
  const way = net.has(best.n.id) ? { d: 0, steps: [], end: best.n.id } : shortest(G, [...net], (n) => n === best.n.id, used);
  if (!way) return null;
  best.way = way;
  return best;
}
