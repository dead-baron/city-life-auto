// The farm yards (the art check list's open row since 11-24: "whether fields now read as hand-made or want more - a
// track between fields, hay bales, a tractor: the farm's own pass, not started"; the owner, 11-29 20:57: go through the
// concepts and pull what the world lacks). Every farmstead was the same prefab on an island of bare earth in a meadow:
// a barn, a silo, the house, four bales, a trough - no way to it, nothing in the yard. The concepts' farmsteads have a
// tractor in the yard, a kitchen garden, a lane to the county road (the catalogue: "a red-barn farm with silos and
// tractor", "two farmsteads (house, red barn, silos, windmill, tractors)", "a red barn farmstead with silo, windmill
// and machine shed"). By rule, seeded by the farm's place so no two yards are alike:
//   - a farm track of bare earth, two tiles wide, from the yard to the nearest road - the fewest tiles over open
//     ground, never across a field, water, a fence or anything solid; the plants on it taken up;
//   - the farm's tractor parked before the barn - the game's own, a parking spot with its model (the owner, 11-30) -
//     and at some farms a hay wagon behind it;
//   - a kitchen garden of cabbage rows on the grass by the house, a woodpile at its wall, a wheelbarrow.
// Props, ground and parking spots only: no building is added, so no number moves. The wagon is a prop. For the whole-world build's done hook (shared/world3-world.js), after the concept pieces.
//   farmYards3(m, H3) -> { farms, tracks, trackTiles, far, tractors, wagons, gardens, piles, barrows, list, spots }
import { TILE, T } from './constants.js';
import { hash2 } from './rng.js';

export const FARM3 = {
  name: 'Farmstead', box: [10, 1, 3, 5],   // (the yard's box round the house: tiles west, north, east and south of it)
  yardMin: 12, track: 80, wide: 2, turn: 8,
  house: [11, 0], strip: [3.4, 5.9, 7.55], hitch: 2.45, wagonX: [1.6, 9.4],   // (the house's corner in the prefab; where the tractor's middle may stand on the open strip before the barn - from, to, its row - clear of the trough at 8; a wagon this far behind it, within the strip)
  model: 'tractor',   // (shared/vehicles.js: the Furrowmaster, 84 x 54 px)
  grass: 2, dirt: 1,   // (a lane's step over grass costs twice one along earth already bare: it takes an old track where one runs its way)
  wagon: 0.5, garden: 0.75, pile: 0.65, barrow: 0.55,
  tractorR: 40, wagonR: 14,
};

const RES = 32;   // (m.reserve: a designed place's ground - a lane keeps off a found place's and a site's, and its own tiles are marked so)
export function farmYards3(m, H3) {
  const out = { farms: 0, tracks: 0, trackTiles: 0, far: 0, tractors: 0, wagons: 0, gardens: 0, piles: 0, barrows: 0, list: [] };
  if (!H3 || !H3.addProp || !H3.removeProps) return out;
  const W = m.w, H = m.h, inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const tile = (x, y) => (inside(x, y) ? m.tiles[y * W + x] : T.WALL);
  const hh = (x, y, k) => hash2(x, y, 7300 + k);
  // tiles a fence runs over (the pastures' rails are segments, not props): a track never crosses one
  const fenced = new Set();
  for (const f of m.fences || []) {
    const a = Array.isArray(f) ? f : [f.ax ?? f.x0, f.ay ?? f.y0, f.bx ?? f.x1, f.by ?? f.y1];
    if (!(a[0] >= 0) || !(a[2] >= 0)) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(a[2] - a[0], a[3] - a[1]) / 12));
    for (let i = 0; i <= n; i++) fenced.add(Math.floor((a[1] + (a[3] - a[1]) * i / n) / TILE) * W + Math.floor((a[0] + (a[2] - a[0]) * i / n) / TILE));
  }
  const solidAt = (px, py, r) => {
    const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!inside(tx + dx, ty + dy)) continue;
      for (const e of m.solidProps.get(m.idx(tx + dx, ty + dy)) || []) if (Math.hypot(e.x - px, e.y - py) < (e.r || 0) + r) return true;
    }
    return false;
  };
  const spots = [];   // (the tractors' parking spots: added to the map's at the end, after every spot there was)
  const P = [], clear = new Set(), mine = [];   // (the props to add; the tiles whose plants go; what this pass set down, in px)
  const taken = (px, py, r) => mine.some((q) => Math.hypot(q[0] - px, q[1] - py) < q[2] + r);
  const add = (t, px, py, r, ex) => { P.push([t, Math.round(px), Math.round(py), r, ex]); mine.push([px, py, Math.max(r, 10)]); };

  for (const b of m.buildings) {
    if (!b || b.gone || b.name !== FARM3.name) continue;
    const [bw, bn, be, bs] = FARM3.box, x0 = b.tx - bw, x1 = b.tx + b.tw + be, y0 = b.ty - bn, y1 = b.ty + b.th + bs;
    const yard = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (tile(x, y) === T.DIRT) yard.push([x, y]);
    if (yard.length < FARM3.yardMin) continue;
    out.farms++;
    const rec = { x: b.tx, y: b.ty, track: 0 };
    // the doors' steps (the house's, the barn's): nothing set down on them
    const steps = new Set();
    for (const o of m.buildings) if (o && !o.gone && o.door && o.tx <= x1 && o.tx + o.tw >= x0 && o.ty <= y1 && o.ty + o.th >= y0) for (let dy = 0; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) steps.add((o.door.ty + dy) * W + o.door.tx + dx);
    const openTile = (x, y) => { const t = tile(x, y); return (t === T.DIRT || t === T.GRASS) && !steps.has(y * W + x); };
    const spot = (cands, r, need = openTile) => {
      for (const [x, y] of cands) { const px = (x + 0.5) * TILE, py = (y + 0.5) * TILE; if (need(x, y) && !solidAt(px, py, r) && !taken(px, py, r)) return [x, y, px, py]; }
      return null;
    };

    // ---- the track: from the yard's edge to the nearest road, breadth first over open ground
    // (Dial's buckets over (tile, heading): a step costs 1, a turn FARM3.turn more, so the lane runs straight and bends
    // once or twice instead of stepping down the meadow like a stair)
    const yardSet = new Set(yard.map(([x, y]) => y * W + x));
    const DIRS = [[0, 1], [1, 0], [-1, 0], [0, -1]], best = new Map(), from = new Map(), buckets = [[]];
    for (const k of yardSet) for (let d = 0; d < 4; d++) { best.set(k * 4 + d, 0); buckets[0].push(k * 4 + d); }
    let end = -1;
    const maxCost = FARM3.track * FARM3.grass + 6 * FARM3.turn;
    for (let c = 0; c < buckets.length && c <= maxCost && end < 0; c++) {
      const B = buckets[c] || [];
      for (let bi = 0; bi < B.length && end < 0; bi++) {
        const st = B[bi]; if (best.get(st) !== c) continue;
        const k = Math.floor(st / 4), d0 = st % 4, x = k % W, y = (k - x) / W;
        for (let d = 0; d < 4; d++) {
          if (d + d0 === 3 && !yardSet.has(k)) continue;   // (never straight back)
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1], nk = ny * W + nx;
          if (!inside(nx, ny) || yardSet.has(nk)) continue;
          const t = m.tiles[nk];
          if (t === T.ROAD) { from.set(-1, st); end = st; break; }
          if ((t !== T.GRASS && t !== T.DIRT) || (t === T.GRASS && (m.reserve[nk] & RES)) || fenced.has(nk) || steps.has(nk) || (m.bld && m.bld[nk] >= 0) || (m.solidProps.get(m.idx(nx, ny)) || []).length) continue;
          const nc = c + (t === T.DIRT ? FARM3.dirt : FARM3.grass) + (d !== d0 && !yardSet.has(k) ? FARM3.turn : 0), ns = nk * 4 + d;
          if (nc > maxCost || (best.has(ns) && best.get(ns) <= nc)) continue;
          best.set(ns, nc); from.set(ns, st); (buckets[nc] ||= []).push(ns);
        }
      }
    }
    if (end >= 0) {
      const path = [];
      for (let st = end; st !== undefined && !yardSet.has(Math.floor(st / 4)); st = from.get(st)) path.push(Math.floor(st / 4));
      for (let i = 0; i < path.length; i++) {
        const k = path[i], x = k % W, y = (k - x) / W, nk = i ? path[i - 1] : k, vertical = Math.abs(nk - k) === W || (i === 0 && path.length > 1 && Math.abs(path[1] - k) === W);
        const lay = (X, Y) => { const K = Y * W + X; if (!inside(X, Y) || fenced.has(K) || (m.bld && m.bld[K] >= 0) || (m.solidProps.get(m.idx(X, Y)) || []).length) return; if (m.tiles[K] === T.GRASS) { if (m.reserve[K] & RES) return; m.tiles[K] = T.DIRT; m.reserve[K] |= RES; out.trackTiles++; rec.track++; } if (m.tiles[K] === T.DIRT) clear.add(K); };
        lay(x, y);
        if (FARM3.wide > 1) lay(vertical ? x + 1 : x, vertical ? y : y + 1);
      }
      out.tracks++;
    } else out.far++;

    // ---- the yard: a tractor, sometimes a wagon beside it
    // (the prefab's layout - prefab-data.js farmstead, statics.js's scene for it: the house is its solid, [11, 0, 17, 5]
    // of 19 x 10; the barn stands on tiles 2..9 x 1..6 with its door to the south, the bales along the bottom, the
    // trough at 8, 8.75, the house's own tree somewhere before the house. None of those are props: the open strip
    // before the barn's door is where a tractor is left)
    const px0 = b.tx - FARM3.house[0], py0 = b.ty - FARM3.house[1], [sx0, sx1, sy] = FARM3.strip;
    const dirtAt = (fx, fy) => tile(Math.floor(fx), Math.floor(fy)) === T.DIRT;
    const park = (fx, r) => { const X = px0 + fx, Y = py0 + sy; return dirtAt(X - r / TILE, Y) && dirtAt(X + r / TILE, Y) && !solidAt(X * TILE, Y * TILE, r) && !taken(X * TILE, Y * TILE, r) ? [X * TILE, Y * TILE] : null; };
    // (the owner, 11-30: "Have the yard hold the real tractor" - the game's own Furrowmaster, the one the field work
    // drives, parked there as any car is parked: a parking spot with its model, no bay painted. The server fills a
    // spot or not by its number, so some yards' tractor is out; it can be driven off like any parked vehicle)
    const fx = sx0 + hh(b.tx, b.ty, 2) * (sx1 - sx0), a = hh(b.tx, b.ty, 5) < 0.5 ? 0 : Math.PI, ts = park(fx, FARM3.tractorR);
    if (ts) {
      spots.push({ x: Math.round(ts[0]), y: Math.round(ts[1]), a, model: FARM3.model, bare: true });
      mine.push([ts[0], ts[1], FARM3.tractorR]);
      out.tractors++; rec.tractor = a ? 1 : 0;
      if (hh(b.tx, b.ty, 6) < FARM3.wagon) {
        const back = a ? 1 : -1, wx = fx + back * FARM3.hitch;
        const ws = wx >= FARM3.wagonX[0] && wx <= FARM3.wagonX[1] ? park(wx, FARM3.wagonR) : null;
        if (ws) { add('haywagon', ws[0], ws[1], FARM3.wagonR, { a }); out.wagons++; rec.wagon = 1; }
      }
    }
    // ---- by the house: a kitchen garden on the grass, a woodpile at the wall, a wheelbarrow
    if (hh(b.tx, b.ty, 7) < FARM3.garden) {
      const cands = [];
      for (const gx of [b.tx + b.tw + 1, b.tx + b.tw + 2, b.tx + 1, b.tx - 4, b.tx + b.tw + 3]) for (const gy of [b.ty + b.th - 2, b.ty, b.ty - 3, b.ty + b.th + 2]) cands.push([gx, gy]);
      const flip = hh(b.tx, b.ty, 8) < 0.5;
      for (const [gx, gy] of flip ? cands.slice().reverse() : cands) {
        let ok = true;
        for (let y = gy; y < gy + 2 && ok; y++) for (let x = gx; x < gx + 3 && ok; x++) ok = tile(x, y) === T.GRASS && !(m.bld && m.bld[y * W + x] >= 0) && !steps.has(y * W + x) && !fenced.has(y * W + x) && !clear.has(y * W + x) && !(m.solidProps.get(m.idx(x, y)) || []).length;
        if (!ok || taken((gx + 1.5) * TILE, (gy + 1) * TILE, 40)) continue;
        for (let y = gy; y < gy + 2; y++) for (let x = gx; x < gx + 3; x++) clear.add(y * W + x);
        add('kgarden', (gx + 1.5) * TILE, (gy + 1) * TILE, 0, { cols: 5, rows: 3 });
        mine[mine.length - 1][2] = 48;
        out.gardens++; rec.garden = 1;
        if (hh(b.tx, b.ty, 9) < FARM3.barrow) { const s = spot([[gx - 1, gy + 1], [gx + 3, gy + 1], [gx + 3, gy], [gx - 1, gy]], 8, (x, y) => tile(x, y) === T.GRASS || tile(x, y) === T.DIRT); if (s) { add('wheelbarrow', s[2], s[3], 5, null); out.barrows++; rec.barrow = 1; } }
        break;
      }
    }
    if (hh(b.tx, b.ty, 10) < FARM3.pile) {
      const east = hh(b.tx, b.ty, 11) < 0.5, wx = east ? b.tx + b.tw : b.tx - 1, s = spot([[wx, b.ty + b.th - 1], [wx, b.ty + b.th - 2], [east ? b.tx - 1 : b.tx + b.tw, b.ty + b.th - 1]], 10);
      if (s) { add('woodpile', s[0] === b.tx - 1 ? (s[0] + 0.72) * TILE : (s[0] + 0.28) * TILE, s[3], 8, null); out.piles++; rec.pile = 1; }
    }
    out.list.push(rec);
  }

  if (clear.size) H3.removeProps(m, (x, y) => clear.has(Math.floor(y / TILE) * W + Math.floor(x / TILE)));
  if (!m.handProps) Object.defineProperty(m, 'handProps', { value: new WeakSet(), enumerable: false, configurable: true });
  out.spots = spots;   // (the caller adds them to m.parking after the last pass that lays parking - world3-world.js: no other spot's number moves)
  for (const [t, x, y, r, ex] of P) { const q = H3.addProp(m, t, x, y, r, ex); if (q && typeof q === 'object') m.handProps.add(q); }
  return out;
}
