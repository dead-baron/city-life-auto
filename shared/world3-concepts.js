// Out of the owner's concepts, the pieces the world had none of (the concept sweep of 2026-11-29; the owner, 20:57:
// "make sure you're going through all of our concepts and pulling everything and anything you can to add to the
// world"). Laid on open ground beside what is already there - no road, lot or building moves:
//   - a highway rest area (WC143, WC144: "a rest-area loop: a car park and a separate truck lane with parked semis, a
//     toilet/visitor building with vending machines, a picnic pavilion ... a footpath"): off the shoulder of a
//     country highway - a verge between two mouths, the asphalt apron with its bays and the trucks' lane, the block
//     with its vending machines and the map board on a paved pad, the picnic shelter and tables on the grass beside it;
//   - at the forest campgrounds, the campfire circle (WC138, WC139: "an amphitheatre fire circle with log benches"):
//     a clearing, a fire ring, three arcs of split-log benches facing it, the notice board; and bear boxes by the
//     tents (WC138: "a site with tent, table, fire ring and bear box");
//   - a substation beside each wind farm and the solar farm (WC120: "a fenced substation feeds pylons"; WC121; WC088):
//     a fenced gravel compound, two transformers, two gantries, a hut;
//   - a headframe over the shaft at each mine (WC124: "an old timber headframe"; WC210, WC211);
//   - a rack of kayaks by every place that hires boats (WC093, WC185, WC106);
//   - a carousel on the paving or the pier's deck by each ferris wheel (WC209, WC269: "an amusement pier with a
//     ferris wheel, carousel and funhouse");
//   - sand fences along the back of the beaches where the grass begins (WC133, WC192) - not under the palms of a
//     tropical shore.
// (Not built: the sawmill's log pond of WC109 and WC218 - Timber Bend's mill stands in a town block with no open
// ground beside it.)
// For the whole-world build only (shared/world3-world.js's done hook, before the clutter and the tidy passes look the
// props over). Deterministic: arithmetic and integer hashes.
import { TILE, T } from './constants.js';

export const CONCEPTS3 = {
  // rest areas: n of them at most, apart (tiles) at the least; len along the road x deep out from the asphalt (tiles);
  // end (tiles) kept from each end of a highway's edge, step (px) along it while looking; the districts' styles
  rest: { n: 2, apart: 260, len: 24, deep: 13, end: 40, step: 96, styles: ['rural', 'wild'] },
  // the campfire circle: its clearing's half axes (tiles), the benches' rows (tiles from the fire) and how many in
  // each; the landmark types that are campgrounds and the styles they are laid in (not a desert camp: no logs there)
  circle: { rx: 7, ry: 5.5, rows: [[2.3, 3], [3.5, 4], [4.7, 5]], types: ['camp'], styles: ['wild', 'rural', 'rocky', 'park'], boxes: 4 },
  // a substation: w x h tiles, looked for within `reach` tiles of a wind or solar farm's box
  sub: { w: 9, h: 7, reach: 14, types: ['wind', 'solar'] },
  // a headframe: looked for within `reach` tiles of a mine's portal
  head: { reach: 10 },
  // the sand fences: n to a beach at most, apart (tiles) at the least
  dune: { n: 7, apart: 6 },
};
const CAROUSEL_NEAR = 60;   // tiles: a ferris wheel with a carousel this near has its fair already
const SOFT = new Set([T.GRASS, T.DIRT, T.SAND]);
const PLANT = /^(tree|palm|shrub|bush|flowers|cactus|redwood|rk|rock|boulder|fern|log|rwlog|stump|gnawlog|grass|reed)/;
const hh = (a, b, s) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function conceptPieces3(m, H3) {
  const out = { rest: [], circles: [], bearBoxes: 0, substations: [], headframes: [], kayakRacks: [], duneFences: [], carousels: [] };
  if (!H3 || !H3.addProp || !H3.removeProps) return out;
  const W = m.w, HH = m.h, styles = m._distStyle || [];
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < HH;
  const at = (x, y) => (inside(x, y) ? m.tiles[y * W + x] : -1);
  const styleAt = (x, y) => (inside(x, y) ? styles[m.dist[y * W + x]] : null);
  // what stands that isn't growing or lying in the wild (a hut, a fence, a tent, a sign): its tile and the eight round it
  const made = new Set();
  for (const p of m.props || []) if (p && !PLANT.test(p.t)) { const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) made.add((ty + dy) * W + tx + dx); }
  // open ground: soft, on land, no building, no designed place's ground (reserve: a site, a yard, a trail, a track), nothing made on it
  const open0 = (x, y, hwy = false) => { if (!inside(x, y)) return false; const i = y * W + x; return SOFT.has(m.tiles[i]) && !!m.land[i] && !(m.bld && m.bld[i] >= 0) && !(m.reserve[i] & (2 | 8 | 16 | 32 | (hwy ? 0 : 1))) && !made.has(i); };
  const open = open0;
  // (a mine's own yard is a designed place's ground: there, soft ground with nothing made on it will do)
  const yard = (x, y) => { if (!inside(x, y)) return false; const i = y * W + x; return SOFT.has(m.tiles[i]) && !!m.land[i] && !(m.bld && m.bld[i] >= 0) && !made.has(i); };
  const P = [], clear = new Set();
  const add = (t, x, y, r = 0, ex = null) => P.push([t, Math.round(x), Math.round(y), r, ex]);
  const take = (x, y) => { if (!inside(x, y)) return; const i = y * W + x; clear.add(i); made.add(i); };
  // a w x h rectangle of open ground whose middle is nearest (cx, cy) within reach tiles and that `ok` allows: [x0, y0] or null
  const rectNear = (cx, cy, w, h, reach, ok = null, seed = 0, open = open0) => {
    let best = null, bs = Infinity;
    for (let y0 = Math.floor(cy - reach); y0 <= cy + reach - h; y0++) for (let x0 = Math.floor(cx - reach); x0 <= cx + reach - w; x0++) {
      const sc = Math.hypot(x0 + w / 2 - cx, y0 + h / 2 - cy) + hh(x0, y0, 7100 + seed) * 1.5;
      if (sc >= bs || (ok && !ok(x0, y0))) continue;
      let good = true;
      for (let y = y0 - 1; y <= y0 + h && good; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (!open(x, y)) { good = false; break; }
      if (good) { bs = sc; best = [x0, y0]; }
    }
    return best;
  };

  // ---- the highway rest areas ---------------------------------------------------------------------------------------
  {
    const Q = CONCEPTS3.rest, rail = new Set();
    for (const r of m.rails || (m.rail ? [m.rail] : [])) for (const p of r.pts || []) if (!p.under) { const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE); for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) rail.add((ty + dy) * W + tx + dx); }
    for (const e of m.edges || []) {
      if (out.rest.length >= Q.n) break;
      if (!e || e.kind !== 'hwy' || e.lvl || e.bridge || e.tunnel || !Array.isArray(e.pts) || e.pts.length < 2) continue;
      const pts = e.pts.map((p) => [p.x ?? p[0], p.y ?? p[1]]), S = [0];
      for (let k = 1; k < pts.length; k++) S.push(S[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const L = S[S.length - 1];
      let q = 1, done = false;
      for (let s = Q.end * TILE; s <= L - Q.end * TILE && !done; s += Q.step) {
        while (q < pts.length - 1 && S[q] < s) q++;
        const t = (s - S[q - 1]) / ((S[q] - S[q - 1]) || 1), x = pts[q - 1][0] + (pts[q][0] - pts[q - 1][0]) * t, y = pts[q - 1][1] + (pts[q][1] - pts[q - 1][1]) * t;
        const dx = pts[q][0] - pts[q - 1][0], dy = pts[q][1] - pts[q - 1][1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
        if (!Q.styles.includes(styleAt(Math.floor(x / TILE), Math.floor(y / TILE)))) continue;
        if (out.rest.some((p) => Math.hypot(p.x - x / TILE, p.y - y / TILE) < Q.apart)) continue;
        for (const sd of [1, -1]) {
          const nx = -uy * sd, ny = ux * sd, b0 = (e.hw || 40) / TILE + 0.6, hl = Q.len / 2;
          const tile = (a, b) => [Math.floor((x + (ux * a + nx * b) * TILE) / TILE), Math.floor((y + (uy * a + ny * b) * TILE) / TILE)];
          const px = (a, b) => [x + (ux * a + nx * b) * TILE, y + (uy * a + ny * b) * TILE];
          let ok = true;
          for (let a = -hl - 1.5; a <= hl + 1.5 && ok; a += 0.5) for (let b = b0; b <= b0 + Q.deep + 1.5; b += 0.5) { const [tx, ty] = tile(a, b); if (!open(tx, ty, true) || rail.has(ty * W + tx) || !Q.styles.includes(styleAt(tx, ty))) { ok = false; break; } }
          if (!ok) continue;
          // the ground: the verge between the two mouths, the apron, the pad under the block
          let lot = 0, pad = 0;
          for (let a = -hl; a <= hl; a += 0.5) for (let b = b0; b <= b0 + Q.deep; b += 0.5) {
            const [tx, ty] = tile(a, b), i = ty * W + tx;
            take(tx, ty);
            const d = b - b0;
            const t2 = d < 2 ? (Math.abs(a) > hl - 3.5 ? T.LOT : null) : d < 8.5 ? T.LOT : a >= -1 && d < 12.5 ? T.PLAZA : null;
            if (t2 === null || m.tiles[i] === t2) { m.reserve[i] |= 32; continue; }
            m.tiles[i] = t2; m.reserve[i] |= 4 | 32 | 128;
            if (t2 === T.LOT) lot++; else pad++;
          }
          for (let a = -hl - 1.5; a <= hl + 1.5; a += 0.5) for (let b = b0 - 0.5; b <= b0 + Q.deep + 1.5; b += 0.5) { const [tx, ty] = tile(a, b); take(tx, ty); }
          const ang = Math.atan2(ny, nx), along = Math.atan2(uy, ux);
          // the bays along the apron's far side, most with a car in; the trucks' lane by the verge
          m.parking ||= [];
          let cars = 0;
          for (let a = -hl + 2; a <= hl - 2; a += 2) if (hh(Math.round(x + a * 31), Math.round(y), 7101) < 0.5) { const [cx, cy] = px(a, b0 + 7.2); m.parking.push({ x: cx, y: cy, a: ang + Math.PI }); cars++; }
          for (const [a, model] of [[-5.5, 'semi'], [3.5, 'boxtruck']]) { const [cx, cy] = px(a, b0 + 3.4); m.parking.push({ x: cx, y: cy, a: along, model }); }
          // the block on its pad, the vending machines and the map board by its doors, bins, lamps; the shelter and tables
          { const [bx, by] = px(5.5, b0 + 10.6); add('restblock', bx, by, 26); }
          for (const [a, v] of [[0.2, 0], [1.2, 1]]) { const [vx, vy] = px(a, b0 + 9.2); add('vend_cola', vx, vy, 8, { c: v }); }
          { const [bx, by] = px(10.4, b0 + 9.2); add('mapboard', bx, by, 6); }
          for (const a of [-0.6, 10.9]) { const [bx, by] = px(a, b0 + 11.6); add('trashcan', bx, by, 5); }
          for (const a of [-hl + 1, 0, hl - 1]) { const [bx, by] = px(a, b0 + 8.9); add('lamp', bx, by, 5); }
          { const [bx, by] = px(-6.5, b0 + 10.8); add('pergola', bx, by, 0, { w: 152, d: 104, h: 58, dark: 1 }); add('picnic', bx - 26, by + 6, 8); add('picnic', bx + 30, by + 6, 8); }
          for (const a of [-10.5, -3]) { const [bx, by] = px(a, b0 + 11.2); add('picnic', bx, by, 8); }
          { const [bx, by] = px(-hl + 0.6, b0 + 9.6); add('trashcan', bx, by, 5); }
          const [mx, my] = px(0, b0 + Q.deep / 2);
          (m.natureSites ||= []).push({ kind: 'pulloff', rest: true, x: Math.round(mx), y: Math.round(my) });   // (rest: a highway's rest area, not the desert's gravel pull-off - redrock.js dresses only those)
          out.rest.push({ road: e.name || '', x: Math.round(mx / TILE), y: Math.round(my / TILE), side: sd, lot, pad, cars });
          done = true;
          break;
        }
      }
    }
  }

  // ---- the campgrounds: the campfire circle, the bear boxes -----------------------------------------------------------
  {
    const C = CONCEPTS3.circle;
    for (const L of m.landmarks || []) {
      if (!C.types.includes(L.type) || !Number.isFinite(L.x)) continue;
      const cx = (L.x + L.w / 2) / TILE, cy = (L.y + L.h / 2) / TILE, r = Math.max(L.w, L.h) / 2 / TILE;
      if (!C.styles.includes(styleAt(Math.floor(cx), Math.floor(cy)))) continue;
      const w = Math.ceil(C.rx * 2), h = Math.ceil(C.ry * 2);
      // (beside the camp, not in it: clear of the camp's own box)
      const bx0 = L.x / TILE, by0 = L.y / TILE, bx1 = (L.x + L.w) / TILE, by1 = (L.y + L.h) / TILE;
      const at0 = rectNear(cx, cy, w, h, Math.round(r + 16), (x0, y0) => x0 + w < bx0 || x0 > bx1 || y0 + h < by0 || y0 > by1, 1);
      if (at0) {
        const fx = at0[0] + w / 2, fy = at0[1] + C.ry * 0.7;
        for (let y = at0[1]; y < at0[1] + h; y++) for (let x = at0[0]; x < at0[0] + w; x++) {
          take(x, y);
          const u = (x + 0.5 - at0[0] - w / 2) / C.rx, v = (y + 0.5 - at0[1] - h / 2) / C.ry;
          if (u * u + v * v < 1 - hh(x, y, 7102) * 0.25) { m.tiles[y * W + x] = T.DIRT; m.reserve[y * W + x] |= 4 | 32; }
        }
        add('campfire', fx * TILE, fy * TILE, 0, { lit: hh(at0[0], at0[1], 7103) < 0.5 ? 1 : 0, rest: 1, big: 1 });
        // the benches: arcs on the fire's south side, each bench square to the fire
        let benches = 0;
        for (const [rr, n] of C.rows) for (let k = 0; k < n; k++) {
          const th = Math.PI * (0.16 + 0.68 * (n === 1 ? 0.5 : k / (n - 1))), bx = fx + Math.cos(th) * rr * 1.25, by = fy + Math.sin(th) * rr * 0.85;
          if (!inside(Math.floor(bx), Math.floor(by)) || at(Math.floor(bx), Math.floor(by)) !== T.DIRT) continue;
          add('logbench', bx * TILE, by * TILE, 6, { a: Math.round((th + Math.PI / 2) * 100) / 100, len: 44 });
          benches++;
        }
        add('mapboard', (at0[0] + 1.2) * TILE, (at0[1] + 1.4) * TILE, 6);
        add('woodpile', (fx + 2.2) * TILE, (fy - 1.4) * TILE, 8);
        out.circles.push({ name: L.name, x: Math.round(fx), y: Math.round(fy), benches });
      }
      // a bear box by a few of its tents
      let n = 0;
      for (const p of m.props || []) {
        if (n >= C.boxes) break;
        if (!p || p.t !== 'tent' || p.x < L.x - 4 * TILE || p.y < L.y - 4 * TILE || p.x > L.x + L.w + 4 * TILE || p.y > L.y + L.h + 4 * TILE) continue;
        for (const [dx, dy] of [[1.6, 0.6], [-1.6, 0.6], [0, 1.6]]) {
          const tx = Math.floor(p.x / TILE + dx), ty = Math.floor(p.y / TILE + dy), i = ty * W + tx;
          if (!inside(tx, ty) || !SOFT.has(m.tiles[i]) || (m.bld && m.bld[i] >= 0) || P.some((q) => Math.abs(q[1] - (p.x + dx * TILE)) < 40 && Math.abs(q[2] - (p.y + dy * TILE)) < 40)) continue;
          if ((m.props || []).some((q) => q && q !== p && !PLANT.test(q.t) && Math.abs(q.x - (p.x + dx * TILE)) < 22 && Math.abs(q.y - (p.y + dy * TILE)) < 22)) continue;
          add('bearbox', p.x + dx * TILE, p.y + dy * TILE, 8, { a: 0 });
          n++; out.bearBoxes++;
          break;
        }
      }
    }
  }

  // ---- a substation beside each wind farm and the solar farm ----------------------------------------------------------
  {
    const Q = CONCEPTS3.sub;
    for (const L of m.landmarks || []) {
      if (!Q.types.includes(L.type) || !Number.isFinite(L.x)) continue;
      const cx = (L.x + L.w / 2) / TILE, cy = (L.y + L.h / 2) / TILE, r = Math.max(L.w, L.h) / 2 / TILE;
      const at0 = rectNear(cx, cy + r * 0.2, Q.w, Q.h, Math.round(r + Q.reach), (x0, y0) => { const mx = x0 + Q.w / 2, my = y0 + Q.h / 2; return mx < L.x / TILE - 1 || mx > (L.x + L.w) / TILE + 1 || my < L.y / TILE - 1 || my > (L.y + L.h) / TILE + 1; }, 2);
      if (!at0) continue;
      const [x0, y0] = at0, desert = styleAt(x0, y0) === 'desert';
      for (let y = y0; y < y0 + Q.h; y++) for (let x = x0; x < x0 + Q.w; x++) { take(x, y); m.tiles[y * W + x] = desert ? T.SAND : T.DIRT; m.reserve[y * W + x] |= 4 | 32 | 128; }
      for (let y = y0 - 1; y <= y0 + Q.h; y++) for (let x = x0 - 1; x <= x0 + Q.w; x++) take(x, y);
      // the fence round it (a gap in its south side: the gate), the transformers on their pads, the gantries behind, the hut
      const X0 = (x0 + 0.3) * TILE, Y0 = (y0 + 0.3) * TILE, X1 = (x0 + Q.w - 0.3) * TILE, Y1 = (y0 + Q.h - 0.3) * TILE, gate = (x0 + Q.w - 2.6) * TILE;
      add('fenceline', X0, Y0, 0, { kind: 'chain', tx: X1 - X0, ty: 0 }); add('fenceline', X0, Y0, 0, { kind: 'chain', tx: 0, ty: Y1 - Y0 }); add('fenceline', X1, Y0, 0, { kind: 'chain', tx: 0, ty: Y1 - Y0 });
      add('fenceline', X0, Y1, 0, { kind: 'chain', tx: gate - X0, ty: 0 }); add('fenceline', gate + 56, Y1, 0, { kind: 'chain', tx: X1 - gate - 56, ty: 0 });
      for (const k of [0, 1]) { add('busgantry', (x0 + 2.4 + k * 3.4) * TILE, (y0 + 1.5) * TILE, 0, { w: 96 }); add('transformer', (x0 + 2.4 + k * 3.4) * TILE, (y0 + 3.6) * TILE, 16, { a: 0 }); }
      add('shed', (x0 + Q.w - 1.7) * TILE, (y0 + 2.2) * TILE, 14);
      add('plamp', (x0 + Q.w - 1.2) * TILE, (y0 + Q.h - 1.2) * TILE, 0);
      out.substations.push({ name: L.name, x: x0, y: y0 });
    }
  }

  // ---- a headframe at each mine --------------------------------------------------------------------------------------
  {
    const Q = CONCEPTS3.head;
    for (const p of (m.props || []).filter((q) => q && q.t === 'mineportal')) {
      const cx = p.x / TILE, cy = p.y / TILE;
      const at0 = rectNear(cx + 3, cy - 1, 3, 3, Q.reach, (x0, y0) => Math.hypot(x0 + 1.5 - cx, y0 + 1.5 - cy) > 2.6, 3, yard);
      if (!at0) continue;
      for (let y = at0[1] - 1; y <= at0[1] + 3; y++) for (let x = at0[0] - 1; x <= at0[0] + 3; x++) take(x, y);
      add('headframe', (at0[0] + 1.5) * TILE, (at0[1] + 2) * TILE, 18, { h: 112 });
      out.headframes.push({ x: at0[0], y: at0[1] });
    }
  }

  // ---- a rack of kayaks by every place that hires boats ----------------------------------------------------------------
  {
    const OKT = new Set([T.GRASS, T.DIRT, T.SAND, T.PLAZA, T.SIDEWALK]);
    // (not in a pier's line: no decking within four tiles north or south of it - seen 11-30, the racks stood at the
    // piers' feet, between the hut and its boats)
    const pierLine = (x, y) => { for (const dx of [-1, 0, 1]) for (let dy = -4; dy <= 4; dy++) if (inside(x + dx, y + dy) && m.tiles[(y + dy) * W + x + dx] === T.DOCK) return true; return false; };
    for (const q of m.pois || []) {
      if (!q || q.kind !== 'rental' || !Number.isFinite(q.x)) continue;
      const cx = q.x / TILE, cy = q.y / TILE;
      let best = null, bs = Infinity;
      for (let y = Math.floor(cy - 5); y <= cy + 5; y++) for (let x = Math.floor(cx - 5); x <= cx + 5; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d < 1.8 || d >= bs || !inside(x, y) || pierLine(x, y)) continue;
        let ok = true;
        for (const dx of [-1, 0, 1]) { const i = y * W + x + dx; if (!OKT.has(m.tiles[i]) || (m.bld && m.bld[i] >= 0) || made.has(i)) ok = false; }
        if (ok && !(m.pois || []).some((o) => o && Math.hypot(o.x / TILE - x - 0.5, o.y / TILE - y - 0.5) < 1.5)) { bs = d; best = [x, y]; }
      }
      if (!best) continue;
      add('kayakrack', (best[0] + 0.5) * TILE, (best[1] + 0.6) * TILE, 10, { v: Math.floor(hh(best[0], best[1], 7105) * 3) });
      for (const dx of [-1, 0, 1]) made.add(best[1] * W + best[0] + dx);
      out.kayakRacks.push({ at: q.label, x: best[0], y: best[1] });
    }
  }

  // ---- a carousel by each ferris wheel -------------------------------------------------------------------------------------
  {
    const FAIR = new Set([T.PLAZA, T.DOCK, T.SIDEWALK, T.SAND]);
    const have = (m.props || []).filter((p) => p && p.t === 'carousel');   // (a fair a plan laid with its own: the Neon Strip's Harbor Lights)
    for (const f of (m.props || []).filter((p) => p && p.t === 'ferris')) {
      const cx = f.x / TILE, cy = f.y / TILE;
      if (have.some((q) => Math.hypot(q.x - f.x, q.y - f.y) < CAROUSEL_NEAR * TILE)) continue;
      let best = null, bs = Infinity;
      for (let y0 = Math.floor(cy - 14); y0 <= cy + 10; y0++) for (let x0 = Math.floor(cx - 16); x0 <= cx + 12; x0++) {
        const d = Math.hypot(x0 + 2 - cx, y0 + 2 - cy);
        if (d < 6 || d >= bs) continue;
        let ok = true;
        for (let y = y0 - 1; y <= y0 + 4 && ok; y++) for (let x = x0 - 1; x <= x0 + 4; x++) { const i = y * W + x; if (!inside(x, y) || !FAIR.has(m.tiles[i]) || (m.bld && m.bld[i] >= 0) || made.has(i)) { ok = false; break; } }
        if (ok && !(m.pois || []).some((q) => q && Math.hypot(q.x / TILE - x0 - 2, q.y / TILE - y0 - 2.4) < 3.5)) { bs = d; best = [x0, y0]; }
      }
      if (!best) continue;
      for (let y = best[1] - 1; y <= best[1] + 4; y++) for (let x = best[0] - 1; x <= best[0] + 4; x++) made.add(y * W + x);
      add('carousel', (best[0] + 2) * TILE, (best[1] + 2.4) * TILE, 44);
      out.carousels.push({ x: best[0], y: best[1] });
    }
  }

  // ---- sand fences along the back of the wild beaches -------------------------------------------------------------------
  {
    const Q = CONCEPTS3.dune, HARD = new Set([T.SIDEWALK, T.PLAZA, T.ROAD, T.LOT, T.BUILDING, T.DOCK]);
    const palms = (m.props || []).filter((p) => p && /^palm/.test(p.t)).map((p) => [p.x / TILE, p.y / TILE]);
    for (const L of m.landmarks || []) {
      if (L.type !== 'beach' || !Number.isFinite(L.x)) continue;
      const x0 = Math.floor(L.x / TILE), y0 = Math.floor(L.y / TILE), x1 = Math.ceil((L.x + L.w) / TILE), y1 = Math.ceil((L.y + L.h) / TILE), put = [];
      for (let y = y0; y <= y1 && put.length < Q.n; y++) for (let x = x0; x <= x1 && put.length < Q.n; x++) {
        if (at(x, y) !== T.SAND || made.has(y * W + x) || hh(x, y, 7106) > 0.5) continue;
        // (sand with the grass right behind it, north or south: the back of the beach; nothing built within three tiles)
        const gn = at(x, y - 1) === T.GRASS, gs = at(x, y + 1) === T.GRASS;
        if (!gn && !gs) continue;
        if (at(x - 1, y) !== T.SAND || at(x + 1, y) !== T.SAND) continue;
        let hard = false;
        for (let dy = -3; dy <= 3 && !hard; dy++) for (let dx = -3; dx <= 3; dx++) if (HARD.has(at(x + dx, y + dy))) { hard = true; break; }
        if (hard || put.some(([px, py]) => Math.hypot(px - x, py - y) < Q.apart)) continue;
        if (palms.filter(([px, py]) => Math.abs(px - x) < 9 && Math.abs(py - y) < 9).length >= 2) continue;
        put.push([x, y]);
        add('dunefence', (x + 0.5) * TILE, (y + (gn ? 0.25 : 0.75)) * TILE, 0, { a: Math.round((hh(x, y, 7107) - 0.5) * 50) / 100 });
        made.add(y * W + x);
      }
      if (put.length) out.duneFences.push({ beach: L.name, n: put.length });
    }
  }

  if (clear.size) H3.removeProps(m, (x, y) => clear.has(Math.floor(y / TILE) * W + Math.floor(x / TILE)));
  // (marked the plans' own, as a handcrafted district's dressing is: the clutter pass leaves them)
  if (!m.handProps) Object.defineProperty(m, 'handProps', { value: new WeakSet(), enumerable: false, configurable: true });
  for (const [t, x, y, r, ex] of P) { const q = H3.addProp(m, t, x, y, r, ex); if (q && typeof q === 'object') m.handProps.add(q); }
  return out;
}
