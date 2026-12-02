// World v3's running water as one network (the water notes, 2026-12-01; the owner: "make sure ... that water runs
// correctly in the entire game"). shared/world3-waterbodies.js pointed each stroke of the sketch downhill by the relief
// at its own two ends, each on its own - and the relief is not cut by its rivers, so the strokes of one river disagreed:
// two creeks ran into each other head-on with no way on (below Mossy Ledge Falls; west of the forks at 1840,1208), a
// lake's outlet ran back into the lake while the river below it started from nothing (the Willow River), three rivers
// left one point with none arriving (the forks under Granite Steps), and the arms round an island ran against their
// river. This reads the channels as a network and points every one of them so the water goes somewhere - the way a
// map's rivers are drained over a height model that has pits in it (a flood from the outlets upward, lowest first):
// - what is known for sure stays: a channel that ends at the sea runs to it; a channel with one of the named falls on
//   it (world3-ledgefalls.js LEDGES3) keeps the way its relief says (the falls stand on that); a headwater with a free
//   end that drops runs as its relief says; a channel laid by hand keeps its line;
// - the water rises from the sea and from every junction whose way on is known, lowest junction first: each junction
//   it reaches drains to the one it was reached from - so every junction has a way on, over the lowest saddle where the
//   relief has no way down (a lake is a junction like any other: it drains);
// - a channel the flood did not need (an island's second arm, a link between two drained junctions) runs as its
//   relief says when it drops, else toward its end nearer the sea down the channels (downstream);
// - a lake that takes water in and gives none drains through its open channel to a junction nothing else feeds.
// What pointing cannot mend it says: a divide (a junction every channel leaves, the relief's own summit between two
// seas: a spring's pool there - waterBodies3 gives each channel leaving it a calm pocket, kind 3) and a sink (every
// channel arrives and nothing there is still or the sea). The marsh lies still (its braids are not pointed).
// Arithmetic and sqrt only; whole-world build only (waterBodies3 calls it once its channels and lakes are known).
import { LEDGES3 } from './world3-ledgefalls.js';

// join: an end this near another channel's line (tiles, or half that channel's width + 4) is on it; arc: two joins
// this near each other along a channel are one junction; fall: a named falls this near a channel's line is on it;
// drop: the relief drop (the relief's own units, as waterBodies3 uses them) that says which end of a headwater is its
// head; pool: a divide's pool - its radius as a share of the widest channel leaving, at least `min` tiles
export const NET = { join: 6, arc: 12, fall: 16, drop: 2, pool: 0.45, min: 4 };

const cum = (P) => { const S = [0]; for (let j = 1; j < P.length; j++) { const dx = P[j][0] - P[j - 1][0], dy = P[j][1] - P[j - 1][1]; S.push(S[j - 1] + Math.sqrt(dx * dx + dy * dy)); } return S; };
// the nearest point of the line P to (x, y): [distance, arc]
function nearOn(P, S, x, y) {
  let bd = 1e18, bs = 0;
  for (let j = 0; j < P.length - 1; j++) {
    const ax = P[j][0], ay = P[j][1], dx = P[j + 1][0] - ax, dy = P[j + 1][1] - ay, l2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)), ex = ax + dx * u - x, ey = ay + dy * u - y, d = ex * ex + ey * ey;
    if (d < bd) { bd = d; bs = S[j] + (S[j + 1] - S[j]) * u; }
  }
  return [Math.sqrt(bd), bs];
}

// ch: the channels ({ k, w, pts } - pts downstream as the relief said); q: { hAt(p) the relief there, seaNear(p, r),
// stillNear(p, r) lake or pond water by it }. Turns the channels' pts round in place where the network says so; returns
// { turned: [channel indices], div: [[x, y, r] ...] the divides' pools, sinks: [[x, y] ...], nodes, locked }
export function waterNet3(ch, q) {
  const n = ch.length, S = ch.map((c) => cum(c.pts)), L = S.map((s) => s[s.length - 1]);
  // the items: every channel's two ends (2i, 2i + 1), and a join on a channel's line where another's end meets it
  const items = [], par = [];
  const add = (c, s, end) => { items.push({ c, s, end }); par.push(par.length); return par.length - 1; };
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[Math.max(a, b)] = Math.min(a, b); };
  for (let i = 0; i < n; i++) { add(i, 0, 0); add(i, L[i], 1); }
  for (let i = 0; i < n; i++) for (let e = 0; e < 2; e++) {
    const p = ch[i].pts[e ? ch[i].pts.length - 1 : 0];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const tol = Math.max(NET.join, ch[j].w / 2 + 4), [d, s] = nearOn(ch[j].pts, S[j], p[0], p[1]);
      if (d > tol) continue;
      if (s <= tol) join(2 * i + e, 2 * j);
      else if (s >= L[j] - tol) join(2 * i + e, 2 * j + 1);
      else join(2 * i + e, add(j, s, -1));
    }
  }
  // joins near each other along one channel are one junction; a lake laid as a wide piece is one body of water
  for (let a = 2 * n; a < items.length; a++) for (let b = a + 1; b < items.length; b++) if (items[a].c === items[b].c && Math.abs(items[a].s - items[b].s) <= NET.arc) join(a, b);
  for (let a = 0; a < items.length; a++) if (ch[items[a].c].k === 'lake') join(a, 2 * items[a].c);
  // the junctions
  const nodes = new Map();
  const node = (a) => { const r = find(a); let N = nodes.get(r); if (!N) nodes.set(r, (N = { id: r, ends: [], thru: false, sea: false, still: false, x: 0, y: 0, k: 0 })); return N; };
  const at = (c, s) => { const P = ch[c].pts, Sc = S[c]; let j = 0; while (j < P.length - 2 && Sc[j + 1] < s) j++; const u = (s - Sc[j]) / (Sc[j + 1] - Sc[j] || 1); return [P[j][0] + (P[j + 1][0] - P[j][0]) * u, P[j][1] + (P[j + 1][1] - P[j][1]) * u]; };
  items.forEach((it, a) => {
    const N = node(a), c = ch[it.c], p = at(it.c, it.s);
    N.x += p[0]; N.y += p[1]; N.k++;
    if (c.k === 'lake') { N.still = true; return; }
    if (c.k === 'marsh') { N.sea = true; return; }   // (the marsh lies still at the sea's level: water that reaches it has arrived)
    if (it.end < 0) { N.thru = true; return; }
    N.ends.push([it.c, it.end]);
    const r = (c.w >> 1) + 6;
    if (q.seaNear(p, r)) N.sea = true;
    if (q.stillNear(p, r)) N.still = true;
  });
  for (const N of nodes.values()) { N.x /= N.k; N.y /= N.k; }
  // a channel's junctions in order down its line, and the pieces between them
  const along = ch.map(() => []);
  items.forEach((it, a) => { if (ch[it.c].k !== 'lake' && ch[it.c].k !== 'marsh') along[it.c].push([it.s, find(a)]); });
  for (const A of along) A.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // which way each runs: 1 as it lies, -1 turned round, 0 not known yet
  const dir = new Array(n).fill(0), why = new Array(n).fill('');
  const set = (i, d, w) => { if (!dir[i]) { dir[i] = d; why[i] = w; } };
  const N0 = (i) => node(2 * i), N1 = (i) => node(2 * i + 1);
  const free = (N) => !N.thru && !N.sea && !N.still && N.ends.length === 1;
  for (let i = 0; i < n; i++) {
    const c = ch[i];
    if (c.k === 'lake' || c.k === 'marsh') { dir[i] = 1; why[i] = c.k; continue; }
    if (c.hand) { set(i, 1, 'hand'); continue; }
    if (N0(i) === N1(i)) { set(i, 1, 'loop'); continue; }
    for (const F of LEDGES3) if (nearOn(c.pts, S[i], F.near[0], F.near[1])[0] <= NET.fall + c.w / 2) set(i, 1, 'falls');
    const a = N0(i), b = N1(i);
    if (b.sea && !a.sea) set(i, 1, 'sea'); else if (a.sea && !b.sea) set(i, -1, 'sea');
    if ((free(a) || free(b)) && q.hAt(c.pts[0]) - q.hAt(c.pts[c.pts.length - 1]) >= NET.drop) set(i, 1, 'head');
    if (free(a) && free(b)) set(i, 1, 'alone');
  }
  const locked = dir.filter((d, i) => d && ch[i].k !== 'lake' && ch[i].k !== 'marsh').length;
  // the junctions' heights (a lake's: its lowest end), and the pieces of channel between them
  for (const N of nodes.values()) N.h = N.still ? 1e9 : q.hAt([N.x, N.y]);
  items.forEach((it, a) => { const N = node(a); if (N.still) N.h = Math.min(N.h, q.hAt(at(it.c, it.s))); });
  const edges = new Map();   // junction -> [[the next junction, channel, 1 when the next one lies up the channel's line, else -1] ...]
  const link = (u, v, c, d) => { let a = edges.get(u); if (!a) edges.set(u, (a = [])); a.push([v, c, d]); };
  along.forEach((A, i) => { for (let k = 0; k + 1 < A.length; k++) { const u = A[k][1], v = A[k + 1][1]; if (u !== v) { link(v, u, i, 1); link(u, v, i, -1); } } });
  // the flood: from the sea and from every junction whose way on is known already, the lowest first (ties: the one
  // found first)
  const H = new Map(), order = new Map(), Q = [];
  let tick = 0;
  const thru = new Map();   // (a junction on a channel's line: that channel runs on through it)
  along.forEach((A, i) => { for (let k = 1; k + 1 < A.length; k++) { let a = thru.get(A[k][1]); if (!a) thru.set(A[k][1], (a = [])); a.push(i); } });
  const hasWayOn = (N) => N.ends.some(([c, e]) => dir[c] && (dir[c] > 0) === (e === 0)) || (thru.get(N.id) || []).some((c) => dir[c]);
  for (const N of nodes.values()) if (N.sea || hasWayOn(N)) Q.push([N.sea ? -1 : N.h, tick++, N.id, -1, 0]);
  const done = new Set();
  while (Q.length) {
    let bi = 0; for (let k = 1; k < Q.length; k++) if (Q[k][0] < Q[bi][0] || (Q[k][0] === Q[bi][0] && Q[k][1] < Q[bi][1])) bi = k;
    const [hv, , v, c, d] = Q.splice(bi, 1)[0];
    if (done.has(v)) continue;
    if (c >= 0) { if (dir[c] && dir[c] !== d) continue; set(c, d, 'way on'); }   // (the channel it was reached by runs down to where it was reached from)
    done.add(v); order.set(v, order.size); H.set(v, hv);
    for (const [u, c2, d2] of edges.get(v) || []) { if (done.has(u) || (dir[c2] && dir[c2] !== d2)) continue; Q.push([Math.max(hv, nodes.get(u).h), tick++, u, c2, d2]); }
  }
  // what the flood did not need: as the relief says when it drops, else toward the end nearer the sea down the channels
  // as pointed (an island's arm runs with its river)
  const D = new Map();
  {
    const up = new Map(), P = [];
    along.forEach((A, i) => { if (!dir[i]) return; for (let k = 0; k + 1 < A.length; k++) { const a = A[k][1], b = A[k + 1][1], l = A[k + 1][0] - A[k][0], lo = dir[i] > 0 ? b : a, hi = dir[i] > 0 ? a : b; if (a === b) continue; let e = up.get(lo); if (!e) up.set(lo, (e = [])); e.push([hi, l]); } });
    for (const N of nodes.values()) if (N.sea) { D.set(N.id, 0); P.push(N.id); }
    while (P.length) {
      let bi = 0; for (let k = 1; k < P.length; k++) if (D.get(P[k]) < D.get(P[bi])) bi = k;
      const v = P.splice(bi, 1)[0], dv = D.get(v);
      for (const [u, l] of up.get(v) || []) if (!D.has(u) || D.get(u) > dv + l) { D.set(u, dv + l); if (!P.includes(u)) P.push(u); }
    }
  }
  for (let i = 0; i < n; i++) {
    if (dir[i]) continue;
    const c = ch[i], A = N0(i).id, B = N1(i).id, a = D.get(A), b = D.get(B), known = a !== undefined && b !== undefined && a !== b;
    // (an arm: both its ends on one other channel's line; the marsh is flat - its relief says nothing)
    const arm = along.some((L2, j) => j !== i && L2.some((e) => e[1] === A) && L2.some((e) => e[1] === B));
    if ((arm || c.k === 'marsh') && known) set(i, b < a ? 1 : -1, 'downstream');
    else if (q.hAt(c.pts[0]) - q.hAt(c.pts[c.pts.length - 1]) >= NET.drop || !known) set(i, 1, 'relief');
    else set(i, b < a ? 1 : -1, 'downstream');
  }
  // a lake that only takes water in drains through its open channel to a junction nothing feeds
  const flows = (N) => { let ins = 0, outs = 0; for (const [c, e] of N.ends) { if ((dir[c] > 0) === (e === 1)) ins++; else outs++; } return [ins, outs]; };
  for (const N of nodes.values()) {
    if (N.thru || N.sea || N.still || N.ends.length < 2 || flows(N)[0]) continue;
    for (const [c, e] of N.ends) {
      const U = e === 0 ? N1(c) : N0(c);
      if (why[c] === 'relief' && U.still && !U.sea && flows(U)[0] > 0 && flows(U)[1] === 1) { dir[c] = -dir[c]; why[c] = 'lake drains'; break; }
    }
  }
  // turned round where the network says so
  const turned = [];
  for (let i = 0; i < n; i++) if (dir[i] < 0) { ch[i].pts.reverse(); ch[i].net = 1; turned.push(i); }   // (net: 1 - pointed by the network, against its own two ends' relief)
  // what pointing cannot mend: the divides (a pool) and the sinks
  const div = [], sinks = [];
  const r1 = (v) => Math.round(v * 10) / 10;
  for (const N of nodes.values()) {
    if (N.thru || N.sea || N.still) continue;
    const [ins, outs] = flows(N);
    let w = 0; for (const [c] of N.ends) w = Math.max(w, ch[c].w);
    if (!ins && N.ends.length > 1) div.push([r1(N.x), r1(N.y), r1(Math.max(NET.min, w * NET.pool)), N.ends.map(([c]) => c)]);
    else if (!outs) sinks.push([r1(N.x), r1(N.y)]);
  }
  return { turned, div, sinks, nodes: nodes.size, locked, why };
}
