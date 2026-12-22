// World v3: nothing stands in a traffic lane (the road review, 2026-12-12: "off the alleys, 14 things stand in a lane -
// six forklifts on Central Avenue and Midtown Boulevard, benches and lamps on Sunset Bridge, the Harbor Footbridge and
// Midtown Station Road, a chain-link fence across Skyview Loop"; the owner, 12-21: "Sure let's fix those"). Every one of
// them was a handcrafted plan's own - the last pass (shared/world3-clutter.js) leaves a plan's dressing where the plan
// put it - and the trucks at Consolidated Freight's doors were parked in the boulevard's kerb lane.
//
// A lane here: the roadway (a ROAD tile that is not an alley's, a BRIDGE tile on the road net) of a ground-level road that
// is not an alley, between its two junctions' boxes, within LANE_HALF px of a lane's line (half the lane where the lane
// is narrower). A parking lane by the kerb (e.park: shared/world3-kerbs.js) is not one, nor a median.
//   laneIndex(m) -> at(x, y) -> null | { e (the edge), d (px from the nearest lane's line), lw (the lane's width) }
//   inLane(hit, tol) -> whether a hit is in the lane (tol: px from its line; default the lane's own half, LANE_HALF at most)
//   standsInLanes(m) -> [{ t, x, y, road, what }]   what stands in one: a solid or breakable prop, a seat, a fence's or a
//     railing's run (RUN_TOL px from the line: a railing along a narrow bridge's edge is not in its lane), a parking space
//     (the test's and the tool's count: none)
//   laneBays3(m) -> how many parking spaces were taken off the map's list (the whole-world build's done hook)
// Generator-only: the page and the server never load it. Deterministic: sqrt and arithmetic only.
import { TILE, T } from './constants.js';
import { laneOffset } from './roadcore.js';

export const LANE_HALF = 40, RUN_TOL = 20;
export const SEAT = /^(bench|pbench)/;
const RUNS = new Set(['rail', 'hedgerun', 'chainfence', 'yfence', 'fenceline']);   // (world3-clutter.js HAND_RUNS)

export function laneIndex(m) {
  const C = 256, grid = new Map();
  for (const e of m.edges || []) {
    if (!e || e.lvl !== 0 || e.kind === 'alley' || e.tunnel || !e.pts || e.pts.length < 2) continue;
    if (e.pts[0].s === undefined) { let s = 0; e.pts[0].s = 0; for (let i = 1; i < e.pts.length; i++) { s += Math.sqrt((e.pts[i].x - e.pts[i - 1].x) ** 2 + (e.pts[i].y - e.pts[i - 1].y) ** 2); e.pts[i].s = s; } }
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1], b = e.pts[i], r = e.hw + 8;
      for (let cy = Math.floor((Math.min(a.y, b.y) - r) / C); cy <= Math.floor((Math.max(a.y, b.y) + r) / C); cy++) for (let cx = Math.floor((Math.min(a.x, b.x) - r) / C); cx <= Math.floor((Math.max(a.x, b.x) + r) / C); cx++) {
        const k = cy * 100000 + cx; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(e, a, b);
      }
    }
  }
  const nodes = m.nodes || [];
  return (x, y) => {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (!m.inside(tx, ty)) return null;
    const i = m.idx(tx, ty), t = m.tiles[i];
    if (!((t === T.BRIDGE && m.roadRank[i] > 0) || (t === T.ROAD && m.roadRank[i] !== 1))) return null;   // (world3-clutter.js STREET)
    const l = grid.get(Math.floor(y / C) * 100000 + Math.floor(x / C));
    if (!l) return null;
    let best = null;
    for (let j = 0; j < l.length; j += 3) {
      const e = l[j], a = l[j + 1], b = l[j + 2], dx = b.x - a.x, dy = b.y - a.y, L = Math.sqrt(dx * dx + dy * dy) || 1, w = ((x - a.x) * dx + (y - a.y) * dy) / (L * L);
      if (w < 0 || w > 1) continue;
      const s = a.s + w * L, v = ((x - a.x) * -dy + (y - a.y) * dx) / L, na = nodes[e.a], nb = nodes[e.b];
      if (!(e.nl > 0) || !(e.len > 0) || s < ((na && na.trim && na.trim[e.id]) || 0) || s > e.len - ((nb && nb.trim && nb.trim[e.id]) || 0)) continue;
      const lw = e.oneway ? e.w / e.nl : (e.w / 2 - e.median / 2 - (e.park || 0)) / e.nl;
      for (let k = 0; k < e.nl; k++) for (const sg of e.oneway ? [1] : [1, -1]) {
        const d = Math.abs(v - sg * laneOffset(e, k));
        if (d < lw / 2 && (!best || d < best.d)) best = { e, d, lw };
      }
    }
    return best;
  };
}
export const inLane = (hit, tol = null) => !!hit && hit.d < (tol === null ? Math.min(hit.lw / 2, LANE_HALF) : tol);

// a run's points every 8 px (a fence, a railing, a hedge: from its foot along its tx / ty, or to its x1 / y1)
function runPts(p) {
  const bx = p.x1 !== undefined ? p.x1 : p.x + (p.tx || 0), by = p.y1 !== undefined ? p.y1 : p.y + (p.ty || 0);
  const L = Math.sqrt((bx - p.x) * (bx - p.x) + (by - p.y) * (by - p.y)), n = Math.max(1, Math.ceil(L / 8)), out = [];
  for (let j = 0; j <= n; j++) out.push([p.x + (bx - p.x) * j / n, p.y + (by - p.y) * j / n]);
  return out;
}

export function standsInLanes(m) {
  const at = laneIndex(m), solid = new Map(m.propSolid || []), out = [];
  (m.props || []).forEach((p, i) => {
    if (!p || p.t === 'painted') return;
    if (RUNS.has(p.t)) { for (const [x, y] of runPts(p)) { const h = at(x, y); if (inLane(h, RUN_TOL)) { out.push({ t: p.t, x: p.x, y: p.y, road: h.e.name || h.e.kind, what: 'run' }); break; } } return; }
    const e = solid.get(i);
    if (!((e && !e.off && e.r > 0) || SEAT.test(p.t))) return;
    const h = at(p.x, p.y);
    if (inLane(h)) out.push({ t: p.t, x: p.x, y: p.y, road: h.e.name || h.e.kind, what: 'prop' });
  });
  for (const sp of m.parking || []) { if (!sp) continue; const h = at(sp.x, sp.y); if (inLane(h)) out.push({ t: sp.model || 'car', x: sp.x, y: sp.y, road: h.e.name || h.e.kind, what: 'bay' }); }
  return out;
}

export function laneBays3(m) {
  if (!Array.isArray(m.parking)) return 0;
  const at = laneIndex(m), before = m.parking.length;
  m.parking = m.parking.filter((sp) => !sp || !inLane(at(sp.x, sp.y)));
  return before - m.parking.length;
}
