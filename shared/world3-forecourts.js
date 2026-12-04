// World v3: planted forecourts (the craft pass, 11-28 - the owner, 11-14: "Big open spaces ... are way too big and open";
// D1's tower forecourts: planted beds, trees, benches along the kerb). plazaFill3 puts one island in the middle of a
// stretch of paving twenty tiles across; what it leaves is the band - Westport Center's towers stand in twelve and
// seventeen tiles of bare paving eighty tiles long, a fountain in the middle of each. This pass, after it, works by the
// same measure at a finer grain: paving with nothing within FORE.margin tiles - no wall, kerb, prop, door or place
// people gather - becomes beds: rectangles, the biggest that fits (no side over FORE.panel tiles), then the next
// FORE.cross tiles clear of it, so the paving stays a web of walks FORE.margin wide along every wall and kerb and
// FORE.cross wide between beds. (A first version cut the cross walks on a fixed grid of the world's tiles: where a
// grid line fell down the middle of a narrow stretch nothing was left to plant.) A panel is a lawn (trees, flowers), a paved grove
// (trees in planters) or a flower bed, by a draw fixed by where it lies; benches on the paving beside some, a lamp
// at a corner of some, people stood by a few. In the city's own districts only (FORE.styles) - not an old town's
// piazza, an airport's forecourt, a yard or a street of houses; nowhere near a forklift's yard (shared/loadbays.js
// lays its bay on the open ground). Deterministic: tile order and integer arithmetic; only the world build imports it.
import { T, TILE } from './constants.js';
import { DISTRICTS } from './mapcore.js';
import { occupied, distances } from './world3-plazafill.js';
import { signBlocker } from './world3-greens.js';

export const FORE = {
  margin: 3, panel: 12, cross: 3, min: 20, thin: 4, keep: 4, party: 8, yard: 40, chess: 7,
  styles: new Set(['towers', 'commercial', 'civic', 'apartments', 'arts', 'luxury', 'harbor', 'beach', 'nightlife', 'redlight', 'southside']),
  not: new Set(['Prison Island']),
  formal: new Set(['Civic Forum', 'Liberty Square']),   // (a hand plan's formal square, laid out on an axis: a bed by a draw on one side and not the other breaks it - seen in the Civic Forum; left to its own plan)
  lawn: 0.6, grove: 0.84,   // (a panel's draw: under lawn a lawn, under grove a paved grove, else a flower bed)
};
const TREES = {
  towers: ['streetPl', 'maple', 'streetPl', 'magnolia'], commercial: ['streetPl', 'maple', 'oak', 'streetPl'], civic: ['streetPl', 'magnolia', 'oak', 'cherry'],
  apartments: ['maple', 'birch', 'oak', 'cherry'], arts: ['cherry', 'maple', 'birch', 'magnolia'], luxury: ['magnolia', 'cherry', 'streetPl', 'magnolia'],
  southside: ['oak', 'maple', 'birch', 'oak'], nightlife: ['streetPl', 'maple', 'cherry', 'streetPl'], redlight: ['streetPl', 'maple', 'cherry', 'streetPl'],
};
const PALM = new Set(['beach', 'harbor', 'luxury']);
// a draw fixed by the tile (integer mixing: the same in every engine)
const h2 = (x, y, k) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k + 1, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

export function forecourts3(m, H3) {
  const out = { panels: 0, lawns: 0, groves: 0, beds: 0, tiles: 0, trees: 0, benches: 0, lamps: 0, knots: 0, by: {} };
  if (!H3 || !H3.addProp) return out;
  const W = m.w, H = m.h, N = W * H, occ = occupied(m);
  const tile = (px) => Math.floor(px / TILE);
  const box = (tx, ty, r, a) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (m.inside(tx + i, ty + j)) a[m.idx(tx + i, ty + j)] = 1; };
  // where people stand, sit, sell and dance is not empty paving
  for (const l of [m.hangSpots, m.vendorSpots, m.terraceSpots]) for (const q of l || []) if (q && m.inside(tile(q.x), tile(q.y))) occ[m.idx(tile(q.x), tile(q.y))] = 1;
  const keep = new Uint8Array(N);
  for (const p of m.pois || []) if (p && Number.isFinite(p.x)) box(tile(p.x), tile(p.y), FORE.keep, keep);
  for (const r of m.races || []) if (r && r.start) box(tile(r.start.x), tile(r.start.y), FORE.keep, keep);
  for (const q of m.partySpots || []) box(tile(q.x), tile(q.y), FORE.party, keep);
  const formal = new Uint8Array(N);   // (a formal square's own paving: no bench or lamp of a panel beside it lands there either - 12-04, Metro City Hall's lone lamp on the Civic Forum's north row)
  for (const h of Object.values(m.world3hand || {})) for (const pl of (h && h.places) || []) if (FORE.formal.has(pl.name)) for (let ty = pl.y0; ty <= pl.y1; ty++) for (let tx = pl.x0; tx <= pl.x1; tx++) if (m.inside(tx, ty)) keep[m.idx(tx, ty)] = formal[m.idx(tx, ty)] = 1;
  // (11-30: an opened-up block's alleys and lanes are ways through, paved from end to end - shared/world3-openblocks.js;
  // a lawn was laid in one of Downtown's: test/plainblocks.test.js)
  for (const a of m.openAlleys || []) for (let ty = a.y; ty < a.y + a.h; ty++) for (let tx = a.x; tx < a.x + a.w; tx++) if (m.inside(tx, ty)) keep[m.idx(tx, ty)] = 1;
  for (const q of m.props) if (q && q.t === 'forklift') box(tile(q.x), tile(q.y), FORE.yard, keep);
  for (const q of m.props) if (q && q.t === 'cafetable' && q.chess) box(tile(q.x), tile(q.y), FORE.chess, keep);   // (nothing tall over a chess table: a crown is drawn up the screen from its trunk - test/world3server.test.js)
  const sign = signBlocker(m);   // (no tree in front of a storefront's sign: world3-greens.js)
  const dist = distances(m, occ, FORE.margin + 2);
  const bed = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (m.tiles[i] !== T.PLAZA || dist[i] < FORE.margin || keep[i] || m.bld[i] >= 0 || (m.reserve[i] & ~16)) continue;
    const d = DISTRICTS[m.dist[i]];
    if (!d || !FORE.styles.has(d.style) || FORE.not.has(d.name)) continue;
    bed[i] = 1;
  }
  // the panels: each bed's tiles (4-connected), in tile order
  const seen = new Uint8Array(N), q = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (!bed[s] || seen[s]) continue;
    let qh = 0, qt = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    q[qt++] = s; seen[s] = 1;
    while (qh < qt) {
      const i = q[qh++], x = i % W, y = (i / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && bed[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; q[qt++] = i - 1; }
      if (x < W - 1 && bed[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; q[qt++] = i + 1; }
      if (y > 0 && bed[i - W] && !seen[i - W]) { seen[i - W] = 1; q[qt++] = i - W; }
      if (y < H - 1 && bed[i + W] && !seen[i + W]) { seen[i + W] = 1; q[qt++] = i + W; }
    }
    if (qt < FORE.min || x1 - x0 + 1 < FORE.thin || y1 - y0 + 1 < FORE.thin) continue;   // (a sliver stays paving)
    // a bed is a rectangle: the biggest that fits in the patch, then the biggest in what is left FORE.cross tiles clear of
    // it, and so on (the patch itself wraps round a fountain or a table as an L, an S, a U - seen in the first render)
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, left = new Uint8Array(cw * ch), comp = q.slice(0, qt);
    for (let k = 0; k < qt; k++) left[((comp[k] / W | 0) - y0) * cw + comp[k] % W - x0] = 1;
    for (;;) {
      let best = 0, R = null;
      find: for (let ry = 0; ry < ch; ry++) for (let rx = 0; rx < cw; rx++) {
        if (!left[ry * cw + rx]) continue;
        let wMax = Math.min(cw - rx, FORE.panel);
        for (let hh = 1; hh <= FORE.panel && ry + hh <= ch && wMax >= FORE.thin; hh++) {
          let w = 0; while (w < wMax && left[(ry + hh - 1) * cw + rx + w]) w++;
          wMax = w;
          if (wMax >= FORE.thin && hh >= FORE.thin && wMax * hh > best) { best = wMax * hh; R = [rx, ry, wMax, hh]; if (best === FORE.panel * FORE.panel) break find; }   // (a whole panel: none bigger - the first in tile order)
        }
      }
      if (!R || best < FORE.min) break;
      for (let yy = Math.max(0, R[1] - FORE.cross); yy < Math.min(ch, R[1] + R[3] + FORE.cross); yy++) for (let xx = Math.max(0, R[0] - FORE.cross); xx < Math.min(cw, R[0] + R[2] + FORE.cross); xx++) left[yy * cw + xx] = 0;
      panel(x0 + R[0], y0 + R[1], x0 + R[0] + R[2] - 1, y0 + R[1] + R[3] - 1, s);
    }
  }
  return out;

  function panel(x0, y0, x1, y1, s) {
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, qt = bw * bh;
    const fx = x0 + m.x0, fy = y0 + m.y0, d = DISTRICTS[m.dist[s]], st = d.style;
    const r = h2(fx, fy, 1), kind = r < FORE.lawn ? 'lawn' : r < FORE.grove ? 'grove' : 'bed';
    const inP = (x, y) => x >= x0 && y >= y0 && x <= x1 && y <= y1;
    if (kind !== 'grove') for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m.tiles[y * W + x] = T.GRASS;
    out.panels++; out[kind === 'lawn' ? 'lawns' : kind === 'grove' ? 'groves' : 'beds']++; out.tiles += qt;
    out.by[d.name] = (out.by[d.name] || 0) + 1;
    const put = (t, x, y, rad, ex) => { const px = Math.round((x + m.x0 + 0.5) * TILE), py = Math.round((y + m.y0 + 0.5) * TILE); if ((t === 'tree_a' || t === 'palm_a') && sign(px, py)) { out.signKept = (out.signKept || 0) + 1; return false; } H3.addProp(m, t, px, py, rad, ex ? { ...ex } : null); return true; };
    // the planting: a staggered lattice, a tile in from the panel's edge
    const step = kind === 'bed' ? 3 : 4, list = TREES[st] || TREES.commercial;
    for (let b = 0, y = y0 + 1; y <= y1 - (bh > 3 ? 1 : 0); y += step, b++) for (let a = 0, x = x0 + 1 + ((b & 1) ? step >> 1 : 0); x <= x1 - (bw > 3 ? 1 : 0); x += step, a++) {
      if (!inP(x, y)) continue;
      const u = h2(x + m.x0, y + m.y0, 2);
      if (kind === 'bed') { put(u < 0.5 ? 'flowers_big' : u < 0.8 ? 'flowers_a' : 'shrub_a', x, y, 0, null); if (u > 0.9 && inP(x + 1, y) && put('tree_a', x + 1, y, 10, { sp: list[Math.floor(u * 40) % list.length], k: 1.05 })) out.trees++; continue; }
      if (u < 0.82) {
        const ok = PALM.has(st) && u < 0.3 ? put('palm_a', x, y, 10, { sp: 'royal', k: 1.1 }) : put('tree_a', x, y, 10, { sp: list[Math.floor(u * 97) % list.length], k: 1 + ((Math.floor(u * 1000) % 20) / 100) });
        if (ok && kind === 'grove') put('planter_sq', x, y + 0.4, 0, null);
        if (ok) out.trees++;
      }
      if (kind === 'lawn') { const fxx = x + 2, v = h2(x + m.x0, y + m.y0, 3); if (v < 0.55 && inP(fxx, y) && inP(fxx, y + 1)) put(v < 0.3 ? 'flowers_big' : v < 0.42 ? 'shrub_a' : 'flowers_a', fxx, y + 0.3, 0, null); }
    }
    // beside it on the paving: a bench by the longer side's middle, a lamp at a corner, people now and then
    const pav = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m.tiles[y * W + x] === T.PLAZA && !occ[y * W + x] && !formal[y * W + x] && !inP(x, y);
    const v = h2(fx, fy, 4), mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
    if (v < 0.7) {
      const spots = bh >= bw ? [[x0 - 1, my, Math.PI / 2], [x1 + 1, my, -Math.PI / 2]] : [[mx, y1 + 1, 0], [mx, y0 - 1, 0]];
      const [bx, by, ba] = spots[v < 0.35 ? 0 : 1];
      if (pav(bx, by)) { put('bench_m', bx, by, 0, ba ? { a: ba } : null); occ[by * W + bx] = 1; out.benches++;
        if (h2(fx, fy, 5) < 0.3) { (m.hangSpots ||= []).push({ x: Math.round((bx + m.x0 + 0.5 + (bh >= bw ? (bx < x0 ? -1.2 : 1.2) : 0)) * TILE), y: Math.round((by + m.y0 + 0.5 + (bh >= bw ? 0 : by > y1 ? 1.2 : -1.2)) * TILE), n: 2 + Math.floor(h2(fx, fy, 6) * 2) }); out.knots++; } }
    }
    if (h2(fx, fy, 7) < 0.5) { const [lx, ly] = [[x1 + 1, y0 - 1], [x0 - 1, y1 + 1]][h2(fx, fy, 8) < 0.5 ? 0 : 1]; if (pav(lx, ly)) { put('plamp', lx, ly, 6, null); occ[ly * W + lx] = 1; out.lamps++; } }
  }
}
