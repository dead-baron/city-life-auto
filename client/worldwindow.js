// The page's window of the world (World v3, docs/WORLD-V3.md 8.12): the 3 x 3 regions round the player (regionpack.js
// regionsNear), kept by the city worker (client/worldgen.js) and moved as the player crosses a region's border:
//   - within `near` tiles of the border, the regions the next window would bring in are fetched early;
//   - `past` tiles beyond it (no back and forth along a border), want() says which window, assemble() builds it
//     (regionpack.js assembleCity, opts.window), the page swaps it in (client/main.js) and calls moved();
//   - a player outside the window altogether (a teleport, a respawn) moves it at once.
// Today's world is 3 x 3 regions: its window is the whole map. Kept: the most recently used `keep` region files as they
// came (gzipped, 35-260 KB at v3; client/regionstore.js in the browser). Each is checked against the index's signature
// as it's assembled: one that doesn't match is dropped (here and in the store) and fetched again past every cache; if
// that one doesn't match either, the window isn't assembled and the error says so.
import { assembleCity, regionsNear, regionXYOf, windowRect, regionMatches, readPack } from '../shared/regionpack.js';

const OFFS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((k, i) => k === b[i]);

export class WindowKeeper {
  // frame: the index's [W, H, R, nx, ny]; fetchRegion(key, fresh) -> the file's bytes as kept (fresh: past every cache);
  // open(kept) -> its raw bytes; sigs: the index's signatures (null: nothing checked); forget(key): drop a kept file
  constructor({ frame, fetchRegion, open = async (b) => b, sigs = null, forget = null, near = 96, past = 16, keep = 24 }) {
    this.frame = frame; this.fetchRegion = fetchRegion; this.open = open; this.sigs = sigs; this.forget = forget; this.refused = [];
    this.near = near; this.past = past; this.keep = Math.max(9, keep);
    this.cache = new Map();   // key -> Promise of its bytes (in the order they were last used)
    this.pending = new Set();
    this.keys = null; this.rect = null; this.home = null;
  }
  // the window round a tile: { keys, rect, home } (home: the region it's centred on)
  windowFor(tx, ty) {
    const keys = regionsNear(this.frame, tx, ty);
    return { keys, rect: windowRect(this.frame, keys), home: regionXYOf(this.frame, tx, ty) };
  }
  get(k, fresh = false) {
    let p = fresh ? null : this.cache.get(k);
    if (p) { this.cache.delete(k); this.cache.set(k, p); return p; }
    this.cache.delete(k);
    p = Promise.resolve().then(() => this.fetchRegion(k, fresh));
    this.cache.set(k, p);
    this.pending.add(p);
    p.then(() => this.pending.delete(p), () => { this.pending.delete(p); if (this.cache.get(k) === p) this.cache.delete(k); });
    this.trim();
    return p;
  }
  prefetch(keys) { for (const k of keys) if (!this.cache.has(k)) this.get(k).catch(() => {}); }
  // (the oldest dropped, never the window's own)
  trim() {
    for (const k of this.cache.keys()) {
      if (this.cache.size <= this.keep) break;
      if (!this.keys || !this.keys.includes(k)) this.cache.delete(k);
    }
  }
  idle() { return Promise.allSettled([...this.pending]); }
  // the first window: round (tx, ty)
  async start(tx, ty) {
    const w = this.windowFor(tx, ty);
    await Promise.all(w.keys.map((k) => this.get(k)));
    this.moved(w);
    return w;
  }
  // the player is at tile (tx, ty): null (the window stays; what may come next is fetched early), or the window to move to
  want(tx, ty) {
    if (!this.rect || !Number.isFinite(tx) || !Number.isFinite(ty)) return null;
    const [x0, y0, w, h] = this.rect, R = this.frame[2];
    const outside = tx < x0 || ty < y0 || tx >= x0 + w || ty >= y0 + h;
    const hx0 = this.home[0] * R, hy0 = this.home[1] * R, hx1 = hx0 + R - 1, hy1 = hy0 + R - 1;
    const d = Math.max(hx0 - tx, tx - hx1, hy0 - ty, ty - hy1, 0);
    if (outside || d >= this.past) {
      const nw = this.windowFor(tx, ty);
      if (same(nw.keys, this.keys)) { this.home = nw.home; return null; }   // (at the frame's edge, or today's world: the same window)
      this.prefetch(nw.keys);
      return nw;
    }
    if (Math.min(tx - hx0, hx1 - tx, ty - hy0, hy1 - ty) < this.near) {
      for (const [dx, dy] of OFFS) { const nw = this.windowFor(tx + dx * this.near, ty + dy * this.near); if (!same(nw.keys, this.keys)) this.prefetch(nw.keys); }
    }
    return null;
  }
  // the plain city of a window (shared/regionpack.js assembleCity's form, with x0, y0, w, h and frame)
  async assemble(indexBytes, win) {
    const files = await Promise.all(win.keys.map((k) => this.region(k)));
    return assembleCity(indexBytes, files, { window: win.rect });
  }
  // a region's raw bytes, checked against its signature (fetched again once if they don't match)
  async region(k) {
    for (let again = false; ; again = true) {
      let raw = null;
      try { raw = await this.open(await this.get(k, again)); } catch { raw = null; }
      if (raw && regionMatches(this.sigs, k, raw)) return raw;
      this.cache.delete(k); this.refused.push(k);
      if (this.forget) { try { await this.forget(k); } catch { /* best effort */ } }
      if (again) throw new Error(`the region ${k} isn't the server's (${raw ? 'its signature differs' : 'a bad file'}), fetched again too`);
    }
  }
  moved(win) { this.keys = win.keys.slice(); this.rect = win.rect.slice(); this.home = win.home ? win.home.slice() : regionXYOf(this.frame, win.rect[0] + win.rect[2] / 2, win.rect[1] + win.rect[3] / 2); this.trim(); }
}

// The fields of a window that are the same in every window of the world (perf, 11-06): those its index holds whole - not a
// layer, not a regional list's (or one holding one), not one an index ref ties to such a field, nor the window's own
// place and size - plus the whole world's places, the districts' middles and the picture. The page keeps its own copy of
// these from the window before (client/worldgen.js sends a moved window without them: the world's roads, rail, nodes and
// network were most of the 0.3 s - more on a phone - its message took to read at every region's border). Here, not in
// shared/regionpack.js: that file is part of World v3's hash (a change there is a new world for every server and browser).
export function windowSteady(indexBytes) {
  const { d: X } = readPack(indexBytes);
  const layers = new Set(X.layers.map(([k]) => k)), out = new Set(['places', 'mids', 'picture']);
  const no = new Set(['x0', 'y0', 'w', 'h', 'frame', 'seed']);   // (seed: the page checks a window against its city by it, first)
  for (const f of Object.keys(X.regional)) no.add(f.split('.')[0]);
  // (a ref between two fields: both go, or both stay - what one points at in the other stays the same object)
  for (let more = true; more;) {
    more = false;
    for (const [p, h] of X.refs) { const a = String(p[0]), b = String(h[0]); if (no.has(a) !== no.has(b)) { no.add(a); no.add(b); more = true; } }
  }
  for (const k of X.order) if (!layers.has(k) && !no.has(k) && k in X.root) out.add(k);
  return [...out];
}
export const windowRefs = (indexBytes) => readPack(indexBytes).d.refs;

// A moved window goes to the page in parts (perf, 12-04): a message is read all at once on the page's thread, and a city
// window's lists are 13 MB of objects (~85 ms on a fast computer). The heavy lists first, each with the lists a ref ties
// to them (shared stays shared), each rail line's points alone, the rest and the layers last (client/boot.js mergeWindow).
export const HEAVY = ['rails', 'solidProps', 'buildings', 'propSolid'];
export function splitWindow(page, refs, heavy = HEAVY) {
  const ks = Object.keys(page), up = new Map(ks.map((k) => [k, k]));
  const top = (k) => { while (up.has(k) && up.get(k) !== k) k = up.get(k); return k; };
  for (const [p, h] of refs || []) { const a = top(String(p[0])), b = top(String(h[0])); if (a !== b && up.has(a) && up.has(b)) up.set(a, b); }
  const parts = [], out = new Set();
  for (const f of heavy) {
    const g = f in page && !out.has(f) ? ks.filter((k) => top(k) === top(f)) : [];
    if (!g.length || g.some((k) => ArrayBuffer.isView(page[k]))) continue;   // (a layer in it: it stays with the layers)
    const d = {};
    for (const k of g) { d[k] = page[k]; out.add(k); }
    parts.push(d);
    if (Array.isArray(d.rails)) d.rails.forEach((r, i) => { if (r && Array.isArray(r.pts) && r.pts.length) { parts.push({ railPts: i, pts: r.pts }); r.pts = []; } });
  }
  const rest = {};
  for (const k of ks) if (!out.has(k)) rest[k] = page[k];
  return { parts, rest };
}
