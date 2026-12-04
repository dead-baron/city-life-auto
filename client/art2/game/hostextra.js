// What the renderer (host.js) needs only now and then, loaded the first time it's needed - not before the first frame
// (the renderer's code budget: tools/perf.mjs; docs/WORLD-V3.md 8.12.1): World v3's window swap (reworld), the debug
// overlay's line (diag), the loading screen's look at the art (warmth, warmMe: client/warmup.js), the way out of a walk-in
// whose inside is on its way (exitHint) and the 2D stand-in for the engine (?art2stub, testing).
import { CHUNK } from './chunkgeom.js';
import { isPhone } from './pool.js';
import { canopyGrid } from './canopy.js';
import { worldData } from './host.js';
import { TILE } from '../../../shared/constants.js';

// World v3's window moved (client/main.js swapWorld, docs/WORLD-V3.md 8.12): the same renderer on the new window - the
// bake workers get it (each its own copy, as at the start), the grids worked out from the map are dropped; the chunks
// baked stay (a chunk is the same art in both windows: a window keeps a region round the player). host.js setMap has
// swapped the map in already; old is the window the workers had until now.
export function reworld(w, map, old, wid = 0) {
  const t = performance.now(), E = w.E, n = CHUNK / TILE;
  // A chunk baked against the old window while the player was outside it (a teleport) has its walls and open sea in
  // it - baked again, as is one within a chunk of the old window's edge; the rest is the same art in both windows. So
  // are the bakes for such chunks still on their way (the screen's, asked for once the camera had jumped: they come
  // back with the old version and are dropped), and the stand-ins drawn from the old window there (the sea's, where
  // the old window had no land: 8.9's open item 4 - they stayed up until a bake landed, 40 s and more).
  const outside = (k) => {
    const cx = k % 1000, cy = Math.floor(k / 1000), x0 = (cx - 1) * n, y0 = (cy - 1) * n, x1 = (cx + 2) * n - 1, y1 = (cy + 2) * n - 1;
    return !(old && old.inside && old.inside(x0, y0) && old.inside(x1, y1));
  };
  const bump = new Set();
  for (const k of w.chunkState.keys()) if (outside(k)) bump.add(k);
  for (const k of w.wantChunks.keys()) if (outside(k)) bump.add(k);
  for (const r of w.results.values()) if (outside(r.key)) bump.add(r.key);
  for (const k of bump) w.ver.set(k, (w.ver.get(k) || 0) + 1);
  for (const k of [...w.fallbacks]) {
    if (!outside(k)) continue;
    const cx = k % 1000, cy = Math.floor(k / 1000);
    w.phs.delete(k);
    if (E.hasFallback && E.hasFallback(cx, cy) && E.dropChunk) { E.dropChunk(cx, cy); w.fallbacks.delete(k); }
  }
  for (const k of [...w.phs.keys()]) if (outside(k)) w.phs.delete(k);
  w.seaK = null;
  if (E.setCanopy) { try { E.setCanopy(canopyGrid(map)); } catch (e) { console.warn('[art2] canopy', e); } }
  if (w.pool && w.pool.reworld) w.pool.reworld(worldData(map), wid);   // (wid: the workers have it from the city worker - only its number goes)
  w.workerMap = map;
  w.resync(false);
  w.t.reworld = performance.now() - t;
  w.n.reworld = (w.n.reworld || 0) + 1;
}

// the debug overlay's line about the renderer (client/main.js, ?debug)
// What the loading screen waits on (client/warmup.js warmPlan): the chunks the view draws (scr: on screen; need: with the
// scene's margins) baked and up, the ring round them (ring: the rest being baked) up too, and last frame's sprites all
// made (miss: drawn with nothing exact); jump: ms since a teleport or respawn whose screen isn't drawn yet (-1: none)
export function warmth(w) {
  const E = w.E, need = w.needChunks, o = w.wo || (w.wo = {});
  let n = 0, have = 0, scr = 0, scrHave = 0, ring = 0, ringHave = 0;
  if (need) for (const k of need.keys()) {
    const cx = k % 1000, cy = Math.floor(k / 1000), h = E.hasChunk(cx, cy);
    n++; if (h) have++;
    if ((cx + 1) * CHUNK > w.vx0 && cx * CHUNK < w.vx1 && (cy + 1) * CHUNK > w.vy0 && cy * CHUNK < w.vy1) { scr++; if (h) scrHave++; }
  }
  for (const k of w.wantChunks.keys()) if (!need || !need.has(k)) { ring++; if (E.hasChunk(k % 1000, Math.floor(k / 1000))) ringHave++; }
  const J = w.jump;
  o.ok = !w.failed && !!w.pool && !!w.pool.ready && w.frameNo > 0; o.need = n; o.have = have; o.scr = scr; o.scrHave = scrHave; o.ring = ring; o.ringHave = ringHave;
  o.miss = w.miss; o.spr = w.sprOut + w.upQ.size; o.jump = J && !J.drawn && !J.over && J.frames >= 1 ? performance.now() - J.t0 : -1;
  // (the roads and ring ahead, downloaded: of the first AHEAD_WARM of _fetchAhead's list, how many are kept - warmPlan; 12-04)
  const pre = w.pre;
  let ah = 0, ahHave = 0;
  if (pre && pre.list && w.cdn && !w.cdnOff && !w.lowMem) for (const k of pre.list.slice(0, AHEAD_WARM)) { ah++; if (pre.kept.has(`${w.q}:${k}`) || E.hasChunk(k % 1000, Math.floor(k / 1000))) ahHave++; }
  o.ahead = ah; o.aheadHave = ahHave;
  return o;
}
export const AHEAD_WARM = 48;
// The performance readout's line on the art that isn't on screen yet (the owner, 11-29: the redwoods and the sea cave
// a screen of stand-ins for a minute and more on a phone, "baking 2 queued 0" - which leaves out where the others are):
// each chunk on screen without its art, by what it's waiting on - baking, queued for a worker, asked of the server,
// backed off after a failed bake (the longest wait left), landed and going up, or nothing asked yet.
export function waiting(w) {
  const E = w.E, need = w.needChunks, P = w.pool, out = { n: 0, bake: 0, queue: 0, server: 0, back: 0, backS: 0, landed: 0, none: 0 };
  if (!need) return out;
  const now = performance.now(), ks = [...(w.results ? w.results.values() : [])].map((r) => r.key);
  for (const k of need.keys()) {
    const cx = k % 1000, cy = Math.floor(k / 1000);
    if (!((cx + 1) * CHUNK > w.vx0 && cx * CHUNK < w.vx1 && (cy + 1) * CHUNK > w.vy0 && cy * CHUNK < w.vy1) || E.hasChunk(cx, cy)) continue;
    out.n++;
    const f = w.chunkFails && w.chunkFails.get(k), pre = `c${cx},${cy},`, ppre = `p${cx},${cy},`;
    let job = null;
    if (P && P.jobs) for (const [jk, j] of P.jobs) if (jk.startsWith(pre)) { job = j; break; }
    let peek = false;
    if (w.peeks) for (const [pk, st] of w.peeks) if (pk.startsWith(ppre) && st === 1) { peek = true; break; }
    if (ks.includes(k)) out.landed++;
    else if (job) { if (job.w) out.bake++; else out.queue++; }
    else if (peek) out.server++;
    else if (f && f.t > now) { out.back++; out.backS = Math.max(out.backS, (f.t - now) / 1000); }
    else out.none++;
  }
  return out;
}
// Behind the loading screen: your own figure standing, walking, jogging, running and sprinting every way, asked for (once
// per look and what's in hand, through the host's queue of asks ahead) so the first steps after it lifts are made already
export const WARM_POSES = ['idle', 'walk0', 'walk1', 'walk2', 'walk3'];
export function warmMe(w, A2, wpn, bo) {
  const k = w.warmK || (w.warmK = new WeakMap());
  if (k.get(A2) === wpn) return;
  k.set(A2, wpn);
  for (const pose of WARM_POSES) for (let d = 0; d < 8; d++) w._cycle(A2, pose, d, wpn, -2, bo, true);
}
export function diag(w) {
  const p = w.pool ? w.pool.stats() : null, t = w.t;
  return `q${w.q}${w.lowMem ? ' lowmem' : ''} chunks ${w.chunkState.size}+${w.fallbacks.size} placeholder (workers ${p ? p.workers + '/' + p.slots + (p.restarted ? ' restarted ' + p.restarted : '') : '-'}${w.n.revived ? ' new pool ' + w.n.revived : ''}, queue ${p ? p.queued : '-'}, run ${p ? p.running : '-'}, failing ${w.chunkFails.size}) bake avg ${(t.bakeN ? t.bakeSum / t.bakeN : 0).toFixed(0)} max ${t.bakeMax.toFixed(0)} ms (kept ${w.n.kept || 0}, ahead ${w.pre ? w.pre.done + '+' + w.pre.had : 0})${w.late ? ` late ${w.late.frames}/${w.late.of}` : ''}  sprites req ${w.n.sprReq} up ${w.n.sprUp} now ${w.n.sync} gen ${w.n.gen} out ${w.sprOut}  fades ${w.fades.size}  lights ${w.n.lights}  lost ${w.lost}  host ${t.frameMs.toFixed(1)} ms${w.lastErr ? '  err ' + w.lastErr.slice(0, 60) : ''}`;
}

// ---- a 2D stand-in for the engine (?art2stub): the same API, painter's order, no lighting ---------------
export class StubEngine {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); this.chunks = new Map(); this.fb = new Map(); this.spr = new Map(); this.list = []; this.n = 0; }
  // (a G-buffer, or the packed planes the workers send - p0 is the albedo - at G.ap world px per texel)
  static toCanvas(G) { const c = document.createElement('canvas'); c.width = G.w; c.height = G.h; const src = G.col || G.p0, id = new ImageData(new Uint8ClampedArray(src.buffer, src.byteOffset, G.w * G.h * 4).slice(), G.w, G.h); c.getContext('2d').putImageData(id, 0, 0); c.ap = G.ap || 1; return c; }
  setQuality() {} onContextLost() {} dispose() { this.chunks.clear(); this.spr.clear(); }
  resize(w, h, dpr) { this.W = w; this.H = h; this.dpr = dpr; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); }
  hasChunk(cx, cy) { return this.chunks.has(cy * 1000 + cx); }
  uploadChunk(cx, cy, G) { this.chunks.set(cy * 1000 + cx, StubEngine.toCanvas(G)); }
  setChunkFallback(cx, cy, cv) { this.fb.set(cy * 1000 + cx, cv); }
  dropChunk(cx, cy) { this.chunks.delete(cy * 1000 + cx); this.fb.delete(cy * 1000 + cx); }
  chunkKeys() { return [...new Set([...this.chunks.keys(), ...this.fb.keys()])].map((k) => [k % 1000, Math.floor(k / 1000)]); }
  hasSprite(k) { return this.spr.has(k); }
  uploadSprite(k, G) { const c = StubEngine.toCanvas(G); c.ax = G.ax; c.ay = G.ay; this.spr.set(k, c); }
  uploadSpriteFromCanvas(k, cv, ax, ay) { cv.ax = ax; cv.ay = ay; this.spr.set(k, cv); }
  beginFrame(o) { this.f = o; this.list.length = 0; this.n = 0; }
  drawSprite(key, x, y, z0 = 0, o = {}) { this.list.push({ key, x, y, z0, a: o.alpha ?? 1 }); }
  drawDecal(key, x, y, ang, alpha) { this.list.push({ key, x, y, z0: -1, a: alpha, ang }); }
  addLight() { this.n++; }
  endFrame() {
    const { g, f } = this, z = f.zoom * this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#10141c'; g.fillRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(z, 0, 0, z, Math.round(this.cv.width / 2 - f.camX * z), Math.round(this.cv.height / 2 - f.camY * z));
    g.imageSmoothingEnabled = false;
    for (const [k, c] of this.fb) if (!this.chunks.has(k)) g.drawImage(c, (k % 1000) * CHUNK, Math.floor(k / 1000) * CHUNK, CHUNK, CHUNK);
    for (const [k, c] of this.chunks) g.drawImage(c, (k % 1000) * CHUNK, Math.floor(k / 1000) * CHUNK, c.width * c.ap, c.height * c.ap);
    this.list.sort((a, b) => a.y - b.y);
    for (const it of this.list) {
      const s = this.spr.get(it.key); if (!s) continue;
      g.globalAlpha = it.a;
      if (it.z0 < 0) { g.save(); g.translate(it.x, it.y); g.rotate(it.ang || 0); g.drawImage(s, -s.width / 2, -s.height / 2); g.restore(); }
      else { const ap = s.ap || 1; g.drawImage(s, Math.round(it.x - s.ax * ap), Math.round(it.y - it.z0 - s.ay * ap), s.width * ap, s.height * ap); }
      g.globalAlpha = 1;
    }
  }
  stats() { return { chunks: this.chunks.size, sprites: this.spr.size, lights: this.n, stub: true }; }
}

// ---- the way out of a walk-in (host.js exitHint: main.js calls it each frame) ----------------------------------------
const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
// the words: where the nearest door is from you (null: no door)
export function exitWords(b, x, y) {
  let best = null, bd = Infinity;
  for (const u of b.walkIn.units) { const dx = (u.door.tx + u.door.w / 2) * TILE, dy = (u.door.ty + 0.5) * TILE, d = Math.hypot(dx - x, dy - y); if (d < bd) { bd = d; best = [dx, dy]; } }
  if (!best) return null;
  if (bd < 40) return 'The way out: here · the inside\'s on its way';
  const a = Math.atan2(best[1] - y, best[0] - x);
  return `The way out ${ARROWS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]} · the inside's on its way`;
}

export function exitHint(S, F, on, ready) {
  let el = typeof document !== 'undefined' ? document.getElementById('exithint') : null;
  const b = F.insideB, waiting = !!(on && b && b.walkIn && !ready(b));
  S.exitT = waiting ? S.exitT || F.now : 0;
  if (!waiting || F.now - S.exitT < 0.4) { if (el) el.classList.add('hidden'); return; }   // (from the store, it's there in a frame or two)
  const txt = exitWords(b, F.sp.x, F.sp.y);
  if (!txt || typeof document === 'undefined') return;
  if (!el) { el = document.createElement('div'); el.id = 'exithint'; document.getElementById('hud').appendChild(el); }
  if (el.textContent !== txt) el.textContent = txt;
  el.classList.remove('hidden');
}

// ---- the server's art first (12-04) ------------------------------------------------------------------------------------
// The owner's Pixel 7 Pro, 12-04, driving: the chunks on screen stand-ins, queued behind bakes here - bake jobs that
// first look in the store and the server's (worker.js bakeChunk), so each held one of the four bake slots while it
// downloaded, and baked when the server's art was paused - four threads flat out, the phone hot, the game stuttering.
// With the server's art on, a chunk it has is never baked here: one the view needs comes with the look for it (host.js
// peeks, the downloads' lane) - its bake job waits until that look has answered; one round about or ahead goes into the
// store first (fetchChunk, the downloads' lane) and its bake job, once it's there, only reads it. Baked here: what players
// changed, a walk-in's cut-away, a preview's own bake, and what the server said it hasn't got (fa.missed).
// fromServer(w, now): the server's art usable now (not off, not paused a moment ago, the store on)
// (a phone keeps to the server's art through a worker's pause after a failed download: each chunk is asked again on its
// own - a pause had every chunk round you baked on the phone for 15 s, 12-04; only the server's art switched off stops it)
export function fromServer(w, now) { w.fNow = now; return !!(w.cdn && !w.cdnOff && w.artKey && !w.lowMem && w.pool && !(w.fa && !isPhone() && now - w.fa.pausedAt < 15)); }
// a chunk on screen not drawn yet: the downloads ahead wait (one at a time) until it's there (host.js _fetchAhead, 12-04)
export function screenShort(w) {
  const need = w.needChunks;
  if (need) for (const k of need.keys()) { const cx = k % 1000, cy = Math.floor(k / 1000); if ((cx + 1) * CHUNK > w.vx0 && cx * CHUNK < w.vx1 && (cy + 1) * CHUNK > w.vy0 && cy * CHUNK < w.vy1 && !w.E.hasChunk(cx, cy)) return true; }
  return false;
}
// cdnFirst(w, k, needed, prio): true while chunk k's bake job should wait - for the look the view's already making, or
// for its download into the store (asked for here, at the bake's priority)
export function cdnFirst(w, k, needed, prio) {
  const q = w.q, kk = `${q}:${k}`, fa = w.fa;
  if (fa && fa.missed && fa.missed.has(kk)) return false;   // (the server hasn't got it: baked here)
  const cx = k % 1000, cy = Math.floor(k / 1000);
  if (needed) { const ps = w.peeks && w.peeks.get(`p${cx},${cy},0,-1`); return ps === undefined || ps === 1; }   // (asked, or about to be: wait for the answer)
  if (w.pre && w.pre.kept.has(kk)) return false;   // (in the store: the bake job reads it)
  fetch1(w, k, prio);
  return true;
}
// a chunk of the server's into the store (worker.js fetchChunk), at priority prio - or that priority given to the one asked
export function fetch1(w, k, prio) {
  const P = w.pool, fa = w.fa || (w.fa = { out: new Set(), tried: new Map(), n: 0, got: 0, had: 0, miss: 0, pausedAt: -1e9 });
  const pre = w.pre || (w.pre = { list: [], at: -1e9, out: new Set(), kept: new Set(), cx: -99, cy: -99, n: 0, done: 0, had: 0 });
  const cx = k % 1000, cy = Math.floor(k / 1000), q = w.q, kk = `${q}:${k}`, jk = `f${cx},${cy},${q}`, now = w.fNow || 0;
  if (P.has(jk)) { P.request(jk, 'fetchChunk', null, prio, null); return; }
  if (fa.out.size >= (w.fetchN || 8) + (isPhone() ? 2 : 6) || now - (fa.tried.get(kk) ?? -1e9) < 3) return;
  fa.out.add(jk); fa.tried.set(kk, now);
  P.request(jk, 'fetchChunk', { cx, cy, q, ck: `q${q}|a${w.E.ap || 1}|u1|${cx},${cy}` }, prio, (r, err) => fetched(w, jk, kk, r, err));
}
// a download's answer (host.js _fetchAhead's too): in the store, or why not
export function fetched(w, jk, kk, r, err) {
  const fa = w.fa, pre = w.pre;
  fa.out.delete(jk);
  if (err || !r) return;
  if (r.off) { w.cdnOff = true; return; }
  if (r.kept) { pre.kept.add(kk); if (r.had) fa.had++; else fa.got++; return; }
  fa.miss++;
  if (r.paused) fa.pausedAt = w.fNow || 0;
  else if (!r.soon) { (fa.missed || (fa.missed = new Set())).add(kk); if (fa.missed.size > 4000) fa.missed.clear(); }
}
