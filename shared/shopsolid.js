// A shop's fittings are solid where they're drawn (the owner, 11-29: "These aisles inside this store interior can be
// walked through by players and NPCs" - "Make the shelves solid"). shared/shoprooms.js lays a room's pieces by their
// footprint and keeps them off the door's lane and the strip along the counter, but a shelf is drawn standing up to its
// height north of that footprint (client/art2/shopart.js q.slab), and people are drawn over the room's fittings - so a
// row of shelves reads as one block, and anyone in the gap between two rows looked to be standing on the one in front.
// Solid is the block as drawn: its footprint and its height above it, kept off the counter's strip.
// And the shoppers walk up to it (his words: "it would be best if you saw NPCs walk up and interact with them sometimes
// like they're shopping"): browseSpots - the floor in front of a stocked face, facing it.
// Runtime only, no world data: the server (server/systems/activities.js) and the page (client/shopsolids.js) each add a
// room's fittings to their own map's fences (walls) the first time someone is near it (ensureShopSolids) - the whole
// city's would be ~23,000 walls, and a test world never needs them. shopRoom is passed in, so the page can load shoprooms.js
// lazily.
import { TILE, PED_RADIUS } from './constants.js';
import { fencesOf, FENCE_HALF } from './fences.js';

// the fittings that stand: goods, racks, machines, plants - not where people sit or play (chairs, sofas, benches, booths,
// tables and the pool and card tables have their own players) nor the little things on the floor (the wet-floor sign, a
// velvet rope's posts: a queue lines up along them)
export const SOLID_KINDS = new Set(['shelf', 'spinner', 'cooler', 'rack', 'roundrack', 'glasscase', 'crates', 'pile', 'bins', 'machine', 'plant', 'mannequin', 'mirror', 'ladder', 'lumber', 'paint', 'boards', 'gunrack', 'winerack', 'barrel', 'ice', 'carts', 'box', 'stove']);
// where a shopper browses: the fittings with goods on them
const GOODS = new Set(['shelf', 'spinner', 'cooler', 'rack', 'roundrack', 'glasscase', 'crates', 'bins', 'paint', 'lumber', 'boards', 'gunrack', 'winerack', 'barrel', 'ice', 'mannequin']);
export const SHOP_BODY = PED_RADIUS + FENCE_HALF;   // (how near a fitting's edge a person's middle gets, as the collision has it)

// R (shopRoom) -> [{ x0, y0, x1, y1, t, goods }] the fittings as they stand on the floor, drawn height included
export function solidRects(R) {
  const out = [];
  if (!R) return out;
  const strip = R.clear && R.clear[0] ? R.clear[0][3] : R.Ya;   // (the strip along the counter: its south edge)
  for (const p of R.pieces) {
    if (p.flat || !SOLID_KINDS.has(p.t)) continue;
    let top = p.y0 - (p.h || 0);
    // (never into the counter's strip: the till's queue and the clerk's customers stand there)
    if (p.y0 >= strip) top = Math.max(top, strip); else top = Math.max(top, R.Ya);
    out.push({ x0: p.x0, y0: top, x1: p.x1, y1: p.y1, t: p.t, goods: GOODS.has(p.t) });
  }
  return out;
}

const inRect = (x, y, r, m) => x > r.x0 - m && x < r.x1 + m && y > r.y0 - m && y < r.y1 + m;
// is (x, y) open floor for a person - inside the room, off every fitting (and off the door's lane: shoppers leave it clear)
export function openFloor(R, rects, x, y, lane = true) {
  if (x < R.X0 + SHOP_BODY + 2 || x > R.X1 - SHOP_BODY - 2 || y < R.Ya + SHOP_BODY || y > R.Yb - SHOP_BODY - 2) return false;
  if (lane && R.clear && R.clear[1] && inRect(x, y, { x0: R.clear[1][0], y0: R.clear[1][1], x1: R.clear[1][2], y1: R.clear[1][3] }, 0)) return false;
  return !rects.some((r) => inRect(x, y, r, SHOP_BODY + 1));
}
// a clear straight walk from a to b (no fitting in the way, a body's width round it)
export function clearWalk(rects, ax, ay, bx, by) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 6));
  for (let k = 1; k <= n; k++) {
    const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n;
    if (rects.some((r) => inRect(x, y, r, SHOP_BODY))) return false;
  }
  return true;
}

// the way across the room's open floor from a to b, round the fittings: [{ x, y }] turning points ending at b, or null.
// (a grid of 8 px over the room, 8-way; then cut to the corners a straight walk can't skip - shoppers go shelf to shelf)
export function floorPath(R, rects, ax, ay, bx, by) {
  if (clearWalk(rects, ax, ay, bx, by)) return [{ x: bx, y: by }];
  const C = 8, x0 = R.X0, y0 = R.Ya, W = Math.ceil((R.X1 - R.X0) / C), H = Math.ceil((R.Yb - R.Ya) / C);
  if (W <= 0 || H <= 0 || W * H > 40000) return null;
  const at = (x, y) => [Math.max(0, Math.min(W - 1, Math.floor((x - x0) / C))), Math.max(0, Math.min(H - 1, Math.floor((y - y0) / C)))];
  const open = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) open[j * W + i] = openFloor(R, rects, x0 + (i + 0.5) * C, y0 + (j + 0.5) * C, false) ? 1 : 0;
  const [si, sj] = at(ax, ay), [gi, gj] = at(bx, by), S = sj * W + si, G = gj * W + gi;
  open[S] = 1; open[G] = 1;
  const prev = new Int32Array(W * H).fill(-1), q = [S];
  prev[S] = S;
  for (let h = 0; h < q.length && prev[G] < 0; h++) {
    const c = q[h], ci = c % W, cj = (c - ci) / W;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ni = ci + di, nj = cj + dj;
      if ((!di && !dj) || ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const k = nj * W + ni;
      if (prev[k] >= 0 || !open[k] || (di && dj && (!open[cj * W + ni] || !open[nj * W + ci]))) continue;
      prev[k] = c; q.push(k);
    }
  }
  if (prev[G] < 0) return null;
  const cells = [];
  for (let c = G; c !== S; c = prev[c]) cells.unshift({ x: x0 + ((c % W) + 0.5) * C, y: y0 + (Math.floor(c / W) + 0.5) * C });
  cells[cells.length - 1] = { x: bx, y: by };
  // (only the corners: from where we stand, the furthest point a straight walk reaches, and on from there)
  const out = [];
  let fx = ax, fy = ay, k = 0;
  while (k < cells.length) {
    let far = k;
    for (let j = cells.length - 1; j > k; j--) if (clearWalk(rects, fx, fy, cells[j].x, cells[j].y)) { far = j; break; }
    out.push(cells[far]); fx = cells[far].x; fy = cells[far].y; k = far + 1;
  }
  return out;
}

// [{ x, y, a, low }] the floor in front of a stocked fitting's face, facing it: along its south face (its shelves'
// fronts, as drawn) and at its ends; low - a bottom shelf, crouched to (now and then)
export function browseSpots(R, rects) {
  const out = [];
  if (!R) return out;
  const gap = SHOP_BODY + 3;
  for (const r of rects) {
    if (!r.goods) continue;
    const w = r.x1 - r.x0, n = Math.max(1, Math.floor(w / 28));
    for (let k = 0; k < n; k++) {
      const x = r.x0 + (w * (k + 0.5)) / n, y = r.y1 + gap;
      if (openFloor(R, rects, x, y)) out.push({ x, y, a: -Math.PI / 2, low: (Math.floor(x) + Math.floor(y)) % 5 === 0 });
    }
    const my = (r.y0 + r.y1) / 2;
    // (its ends: off the door's lane too, a shopper by the shelf's end stands at the lane's edge - out of the way)
    if (r.y1 - r.y0 >= 20) for (const [x, a] of [[r.x0 - gap, 0], [r.x1 + gap, Math.PI]]) if (openFloor(R, rects, x, my, false)) out.push({ x, y: my, a, low: false });
  }
  return out;
}

// the walk-in rooms, bucketed by where they stand (once per map)
// (kept beside the map, not on it: the server cuts the map into the page's region files field by field - test/world3server)
const CELL = 1024, ROOMS = new WeakMap();
function roomIndex(m) {
  if (ROOMS.has(m)) return ROOMS.get(m);
  const cells = new Map();
  for (const b of m.buildings || []) if (b && b.walkIn && b.walkIn.south) for (const u of b.walkIn.units || []) {
    const cx = ((u.x0 + u.x1 + 1) / 2) * TILE, cy = ((b.walkIn.y0 + b.walkIn.y1 + 1) / 2) * TILE;
    const k = Math.floor(cx / CELL) * 65536 + Math.floor(cy / CELL);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push({ b, u, cx, cy, done: false, R: null, rects: null });
  }
  ROOMS.set(m, cells);
  return cells;
}
// every room within r of (x, y): its fittings made solid the first time (shopRoom: shared/shoprooms.js, passed in).
// -> how many rooms were made solid now
export function ensureShopSolids(m, x, y, r, shopRoom) {
  if (!m || !m.inside || !shopRoom) return 0;
  const cells = roomIndex(m);
  let n = 0;
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++) {
    const list = cells.get(i * 65536 + j);
    if (list) for (const q of list) {
      if (q.done || Math.hypot(q.cx - x, q.cy - y) > r + 600) continue;
      q.done = true;
      roomOf(m, q, shopRoom);
      for (const rect of q.rects) walls(m, rect);
      n++;
    }
  }
  return n;
}
// a fitting's four sides as walls - tall fences (shared/fences.js: the walk's own segment collision, on the server and
// the page alike - the people the server walks plan round them too, fenceCrossed). Round posts along its edge were tried
// first: walked into, the collision eased you along them post by post and round the end.
const TALL = 1;
function walls(m, r) {
  noteSolid(m, r);
  const F = fencesOf(m), h = FENCE_HALF, x0 = r.x0 + h, x1 = Math.max(x0, r.x1 - h), y0 = r.y0 + h, y1 = Math.max(y0, r.y1 - h);
  const sides = x1 - x0 < 1 ? [[x0, y0, x0, y1]] : y1 - y0 < 1 ? [[x0, y0, x1, y0]] : [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
  for (const [ax, ay, bx, by] of sides) {
    const id = F.segs.length;
    F.segs.push({ x0: ax, y0: ay, x1: bx, y1: by, k: TALL, src: -1e7 - id, shop: 1 });
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 12));
    let last = -1;
    for (let j = 0; j <= n; j++) {
      const tx = Math.floor((ax + (bx - ax) * j / n) / TILE), ty = Math.floor((ay + (by - ay) * j / n) / TILE);
      if (!m.inside(tx, ty)) continue;
      const k = m.idx(tx, ty);
      if (k === last) continue;
      last = k;
      let arr = F.grid.get(k);
      if (!arr) F.grid.set(k, (arr = []));
      if (arr[arr.length - 1] !== id) arr.push(id);
    }
  }
  if (F.mark.length < F.segs.length) { const mk = new Uint32Array(F.segs.length + 1024); mk.set(F.mark); F.mark = mk; }
}
// ---- a step never ends inside a fitting, nor crosses one ------------------------------------------------------------
// The players' reports of 12-17 to 12-21 ("stuck in the shelf", "trapped ... between all the rows of stuff", five of them
// in convenience stores): a dive roll is 15 px a tick and a fitting's wall holds a body 13 px off. The walk's collision
// (fences.js fenceCollide) pushes a body away from the nearest point of a wall AFTER its step, so a roll straight at a
// shelf from close by carried the body's middle across the wall's line and it was pushed out on the far side - into the
// fitting, or into the gap behind it, with walls all round (60 convenience stores, a roll at each fitting from 14 to 24
// px: 69 of 69 went through, 37 ended inside; a sprint, 11 px a tick, never). Here the fittings' rects are kept on a
// grid of tiles beside the map, and guardShops wraps the walk's collision: a body's middle never goes into a fitting's
// rect - a step that would is undone - and a body that is somehow in one already (a place saved before this, a move the
// server made) is put out at its nearest side. fences.js itself is untouched (it is in the world's hash).
const SOLIDS = new WeakMap();   // map -> Map(tile index -> [rect])
function noteSolid(m, r) {
  let g = SOLIDS.get(m);
  if (!g) SOLIDS.set(m, (g = new Map()));
  for (let ty = Math.floor(r.y0 / TILE) - 1; ty <= Math.floor(r.y1 / TILE) + 1; ty++) for (let tx = Math.floor(r.x0 / TILE) - 1; tx <= Math.floor(r.x1 / TILE) + 1; tx++) {
    if (!m.inside(tx, ty)) continue;
    const k = m.idx(tx, ty);
    let l = g.get(k);
    if (!l) g.set(k, (l = []));
    l.push(r);
  }
}
const inFit = (l, x, y) => { for (let i = 0; i < l.length; i++) { const r = l[i]; if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return r; } return null; };
// the fitting whose rect (x, y) is in, on a map whose shops have been made solid - else null
export function fittingAt(m, x, y) {
  const g = SOLIDS.get(m);
  if (!g) return null;
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (!m.inside(tx, ty)) return null;
  const l = g.get(m.idx(tx, ty));
  return l ? inFit(l, x, y) : null;
}
// a body squeezed into a fitting: its middle nearer a fitting's rect than the walk ever leaves it (11 px: the walls stand
// FENCE_HALF inside the rect and hold a body PED_RADIUS + FENCE_HALF off) - a roll's long step into a gap too narrow for it
const SQUEEZE = PED_RADIUS - 0.8;
const squeezed = (l, x, y) => { for (let i = 0; i < l.length; i++) { const r = l[i]; if (x > r.x0 - SQUEEZE && x < r.x1 + SQUEEZE && y > r.y0 - SQUEEZE && y < r.y1 + SQUEEZE) return true; } return false; };
const OUT = PED_RADIUS + FENCE_HALF + 0.5;   // (a body's middle, clear of a fitting's wall: the walls stand FENCE_HALF inside its rect)
// out of fitting r at its nearest side whose landing is in no other fitting: -> [x, y] or null
function putOut(l, r, x, y) {
  const c = [[r.x0 - OUT + FENCE_HALF, y, x - r.x0], [r.x1 + OUT - FENCE_HALF, y, r.x1 - x], [x, r.y0 - OUT + FENCE_HALF, y - r.y0], [x, r.y1 + OUT - FENCE_HALF, r.y1 - y]].sort((a, b) => a[2] - b[2]);
  for (const [px, py] of c) if (!inFit(l, px, py)) return [px, py];
  return null;
}
const STEP_MAX = 48;   // px: further than this since its last step and the body was moved, not walked
// F: the walk's fences (shared/fences.js FENCES, or the server's fencefast.js FAST_FENCES) -> the same, with the shops' guard
export function guardShops(F) {
  const LAST = new WeakMap();   // a walker's place after its last step (kept here: not a property every walker comes to carry)
  return {
    ...F,
    collide(s, inp, m, mods, swim) {
      F.collide(s, inp, m, mods, swim);
      const g = SOLIDS.get(m);
      if (!g) return;
      const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE);
      const l = m.inside(tx, ty) ? g.get(m.idx(tx, ty)) : null;
      if (!l) return;                                   // (no fitting within a tile: nothing to ask, nothing kept)
      let w = LAST.get(s);
      const walked = w && Math.abs(s.x - w.x) <= STEP_MAX && Math.abs(s.y - w.y) <= STEP_MAX;
      const was = walked ? inFit(l, w.x, w.y) : null;
      if (walked && !was) {
        // the step's own line, every 3 px: into a fitting anywhere along it, and the step is undone
        const dx = s.x - w.x, dy = s.y - w.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3));
        for (let k = 1; k <= n; k++) if (inFit(l, w.x + (dx * k) / n, w.y + (dy * k) / n)) { s.x = w.x; s.y = w.y; s.vx = 0; s.vy = 0; if (s.rollT > 0) s.rollT = 0; return; }
        // nor into a gap between fittings too narrow for a body (the walls on its two sides would hold it there)
        if (squeezed(l, s.x, s.y) && !squeezed(l, w.x, w.y)) { s.x = w.x; s.y = w.y; s.vx = 0; s.vy = 0; if (s.rollT > 0) s.rollT = 0; return; }
      } else {
        // in one already (or the first step seen here): out at its nearest side
        const r = inFit(l, s.x, s.y);
        if (r) { const to = putOut(l, r, s.x, s.y); if (to) { s.x = to[0]; s.y = to[1]; s.vx = 0; s.vy = 0; if (s.rollT > 0) s.rollT = 0; } }
      }
      if (!w) LAST.set(s, (w = { x: 0, y: 0 }));
      w.x = s.x; w.y = s.y;
    },
  };
}

// ---- a way out of a shop for someone wedged in it -------------------------------------------------------------------
// (a body pushed through a fitting before the guard could end up in a gap behind it with walls all round - not in any
// fitting, and with nowhere to walk: the Unstuck's search for open ground knows tiles and props, not a shop's fittings,
// and moved it 16 px along the same gap; so did waking up there after a restart. Reported 12-17 to 12-21.)
// The room (x, y) is in, of the rooms made solid: -> its entry { R, rects, ... } or null
function roomAt(m, x, y) {
  const cells = ROOMS.get(m);
  if (!cells) return null;
  for (let i = Math.floor((x - 600) / CELL); i <= Math.floor((x + 600) / CELL); i++) for (let j = Math.floor((y - 600) / CELL); j <= Math.floor((y + 600) / CELL); j++) {
    const list = cells.get(i * 65536 + j);
    if (list) for (const q of list) if (q.R && x > q.R.X0 && x < q.R.X1 && y > q.R.Ya && y < q.R.Yb) return q;
  }
  return null;
}
// the place just inside the door of the shop (x, y) is in - open floor in the door's lane - or null (not in a shop made
// solid). Where someone wedged among its fittings is put (server/systems/unstuck.js: its watch, and the player's own Unstuck).
export function shopDoor(m, x, y) {
  const q = roomAt(m, x, y);
  if (!q) return null;
  const R = q.R, lane = R.clear && R.clear[1];
  if (!lane) return null;
  const lx = (lane[0] + lane[2]) / 2;
  for (let ly = Math.min(R.Yb - SHOP_BODY - 3, lane[3] - 4); ly > Math.max(R.Ya, lane[1]); ly -= 6) if (openFloor(R, q.rects, lx, ly, false)) return { x: lx, y: ly };
  return null;
}

// a room's layout and fittings, worked out once (shared by the solids and the shoppers)
function roomOf(m, q, shopRoom) {
  if (!q.R) { q.R = shopRoom(q.b, q.u, TILE, m); q.rects = solidRects(q.R); }
  return q;
}
// the room a unit makes (for the server's shoppers): { R, rects, spots }
export function shopFloor(m, b, u, shopRoom) {
  const cells = roomIndex(m);
  for (const list of cells.values()) for (const q of list) if (q.b === b && q.u === u) {
    roomOf(m, q, shopRoom);
    if (!q.spots) q.spots = browseSpots(q.R, q.rects);
    return q;
  }
  return null;
}
