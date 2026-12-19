// Where the sewers run - worked out once, as the map is built, and kept on the map as plain numbers (m.sewers), so the
// server and every page carve the same tunnels (shared/underground.js) without working the streets out again. The
// generator's code, not the page's: the page reads m.sewers with the rest of the city.
//   m.sewers = { routes, names, signs }
//   a route: { pts: [{ x, y }] the tunnel's middle, under its streets;
//              manholes: [{ x, y, s }] the covers over it you climb through (s: its street - an index in names);
//              edges: its streets' ids; net: which network it belongs to (each network a region of its own underground);
//              link, door: the passage to a subway station and its service door;
//              out: { x, y, mx, my } an outfall - (x, y) the tunnel's end just inside the mouth, (mx, my) where you
//                stand outside it;
//              cave: { x, y, mx, my, name } a drain up into a mine's cave - (x, y) its grate down here, (mx, my) that
//                mine's mouth on the surface (which cave), name: the mine's }
//   names: the streets' names; signs: [{ x, y, a, t }] a plate on the tunnel's wall - t: where that way leads, a: the way
// planSewers(map) is the rule every map had before the network (12-15): a route under the street by each subway
// station that is underground, else under the longest streets with the most covers. World v3's network grows from
// those routes and is kept on its map: shared/world3-sewers.js. A map with no plan of its own (today's city, the
// tests') is given the rule's by the layout when it is first carved (shared/caverns.js registers it: the city's
// generator is page code at its budget, so the rule is not its to import).
import { edgeCovers, coverSeed } from './covers.js';

// (lengths by Math.sqrt of the squares: exact to the last bit in every engine - shared/underground.js)
export const len = (x, y) => Math.sqrt(x * x + y * y);
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const qx = ax + dx * t, qy = ay + dy * t;
  return { d: len(px - qx, py - qy), x: qx, y: qy, t };
}
export function nearestOn(P, x, y) {
  let best = null;
  for (let i = 1; i < P.length; i++) { const r = segDist(x, y, P[i - 1].x, P[i - 1].y, P[i].x, P[i].y); if (!best || r.d < best.d) best = { ...r, i }; }
  return best || { d: Infinity, x, y, i: 0 };
}

// ---- the streets with covers ------------------------------------------------------------------------------------------
// G: { map, seed, cov: edge id -> its covers, adj: node id -> [{ e, to }] (the streets with covers at that junction) }
export function streetGraph(map) {
  const seed = coverSeed(map), cov = new Map(), adj = new Map(), byId = new Map();
  for (const e of map.edges || []) {
    byId.set(e.id, e);
    if (e.lvl !== 0 || !e.pts || e.pts.length < 2) continue;
    const c = edgeCovers(map, e, seed);
    if (!c.length) continue;
    cov.set(e.id, c);
    for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) { let l = adj.get(a); if (!l) adj.set(a, l = []); l.push({ e, to: b }); }
  }
  return { map, seed, cov, adj, byId };
}
// an edge's points running away from node n
export const fromNode = (e, n) => (e.a === n ? e.pts.map((p) => ({ x: p.x, y: p.y })) : e.pts.map((p) => ({ x: p.x, y: p.y })).reverse());
// the street at node n that carries straight on from direction (dx, dy), not used yet
function straightOn(G, n, dx, dy, used) {
  let best = null;
  for (const { e } of G.adj.get(n) || []) {
    if (used.has(e.id)) continue;
    const P = fromNode(e, n), q = P[Math.min(P.length - 1, 3)], l = len(q.x - P[0].x, q.y - P[0].y) || 1;
    const dot = ((q.x - P[0].x) * dx + (q.y - P[0].y) * dy) / l;
    if (dot > 0.8 && (!best || dot > best.dot)) best = { e, dot };
  }
  return best && best.e;
}
// The shortest way under covered streets from any of srcs (node ids) to a node isGoal passes, never along a street in
// ban: { d, steps: [{ from, e, to }], end } or null. (A few hundred junctions: no heap; ties to the lower node id, so
// the same way comes out everywhere.)
export function shortest(G, srcs, isGoal, ban = null) {
  const dist = new Map(), prev = new Map(), done = new Set();
  for (const s of srcs) dist.set(s, 0);
  for (;;) {
    let u = null, du = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && (d < du || (d === du && k < u))) { u = k; du = d; }
    if (u === null) return null;
    done.add(u);
    if (du > 0 && isGoal(u)) { const steps = []; for (let x = u; prev.has(x); x = prev.get(x).from) steps.unshift(prev.get(x)); return { d: du, steps, end: u }; }
    for (const { e, to } of G.adj.get(u) || []) {
      if (ban && ban.has(e.id)) continue;
      const nd = du + e.len;
      if (nd < (dist.get(to) ?? Infinity)) { dist.set(to, nd); prev.set(to, { from: u, e, to }); }
    }
  }
}
// how far it is under covered streets from srcs to every junction they reach: node id -> px
export function reach(G, srcs, ban = null) {
  const dist = new Map(), done = new Set();
  for (const s of srcs) dist.set(s, 0);
  for (;;) {
    let u = null, du = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && (d < du || (d === du && k < u))) { u = k; du = d; }
    if (u === null) return dist;
    done.add(u);
    for (const { e, to } of G.adj.get(u) || []) { if (ban && ban.has(e.id)) continue; const nd = du + e.len; if (nd < (dist.get(to) ?? Infinity)) dist.set(to, nd); }
  }
}
const coversOf = (G, edges) => { const out = []; for (const e of edges) for (const c of G.cov.get(e.id) || []) out.push({ x: Math.round(c.x), y: Math.round(c.y), e: e.id }); return out; };
// a route along steps (shortest's): its points from the first junction on, its covers
export function routeAlong(G, steps) {
  let P = [];
  for (const s of steps) { const more = fromNode(s.e, s.from); P = P.length ? P.concat(more.slice(1)) : more; }
  const edges = steps.map((s) => s.e);
  return { pts: P, manholes: coversOf(G, edges), edges: edges.map((e) => e.id) };
}
export const nodesOf = (G, r) => { const s = new Set(); for (const id of r.edges) { const e = G.byId.get(id); s.add(e.a); s.add(e.b); } return s; };

// ---- the routes every map had before the network ------------------------------------------------------------------------
export function baseRoutes(G) {
  const map = G.map, used = new Set(), routes = [];
  const sts = ((map.rail && map.rail.stations) || []).map((s, si) => ({ s, si })).filter((q) => q.s.under);
  const build = (e, st) => {
    used.add(e.id);
    let P = e.pts.map((p) => ({ x: p.x, y: p.y }));
    const edges = [e];
    // on through the junction at each end, where the street carries straight on (a route under a few blocks)
    for (const end of ['b', 'a']) {
      const n = e[end], Q = end === 'b' ? P : [...P].reverse();
      const k = Q.length - 1, dx = Q[k].x - Q[Math.max(0, k - 3)].x, dy = Q[k].y - Q[Math.max(0, k - 3)].y, l = len(dx, dy) || 1;
      const nx = straightOn(G, n, dx / l, dy / l, used);
      if (!nx) continue;
      used.add(nx.id); edges.push(nx);
      const more = fromNode(nx, n).slice(1);
      P = end === 'b' ? P.concat(more) : more.reverse().concat(P);
    }
    const route = { pts: P, manholes: coversOf(G, edges), edges: edges.map((q) => q.id) };
    if (st) {
      // the passage to the station: from the nearest point under the street to beside the platform (the door)
      const pr = nearestOn(P, st.s.x, st.s.y), a = st.s.a || 0;
      let ox = -Math.sin(a), oy = Math.cos(a);
      if ((pr.x - st.s.x) * ox + (pr.y - st.s.y) * oy < 0) { ox = -ox; oy = -oy; }
      const door = { x: Math.round(st.s.x + ox * 84), y: Math.round(st.s.y + oy * 84), st: st.si, name: st.s.name, tx: Math.round(st.s.x), ty: Math.round(st.s.y), a };
      route.link = { x0: Math.round(pr.x), y0: Math.round(pr.y), x1: door.x, y1: door.y };
      route.door = door;
    }
    return route;
  };
  for (const st of sts) {
    if (routes.length >= 3) break;
    let best = null;
    for (const e of map.edges || []) {
      if (used.has(e.id)) continue;
      const n = (G.cov.get(e.id) || []).length;
      if (n < 2) continue;
      const pr = nearestOn(e.pts, st.s.x, st.s.y);
      if (pr.d > 1200) continue;
      const score = pr.d - n * 60;
      if (!best || score < best.score) best = { e, score };
    }
    if (best) routes.push(build(best.e, st));
  }
  // (a city without its subway: the longest streets with the most covers)
  if (routes.length < 2) {
    const n = (e) => (G.cov.get(e.id) || []).length;
    const cand = (map.edges || []).filter((e) => !used.has(e.id) && n(e) >= 3).sort((a, b) => n(b) - n(a) || a.id - b.id);
    for (const e of cand) { if (routes.length >= 2) break; if (!used.has(e.id)) routes.push(build(e, null)); }
  }
  return routes;
}

// ---- the plan as the map keeps it ---------------------------------------------------------------------------------------
// each manhole's street by name (names: the list; a cover's e, its street's id, becomes s, its name's place in it)
export function finishPlan(G, routes, signs = []) {
  const names = [], at = new Map();
  for (const r of routes) {
    r.net = r.net || 0;
    r.manholes = r.manholes.map((m) => {
      const e = G.byId.get(m.e), nm = (e && e.name) || '';
      if (!at.has(nm)) { at.set(nm, names.length); names.push(nm); }
      return m.g ? { x: m.x, y: m.y, s: at.get(nm), g: 1 } : { x: m.x, y: m.y, s: at.get(nm) };   // (g: an alley's grate, 12-18)
    });
  }
  return { routes, names, signs };
}
export function planSewers(map) {
  if (!map.edges) return { routes: [], names: [], signs: [] };
  const G = streetGraph(map);
  return finishPlan(G, baseRoutes(G));
}
