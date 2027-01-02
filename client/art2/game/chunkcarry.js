// Kept chunks carried over a new build of the art (2026-11-04). A deploy that changes the bake's code or the world gets a
// new art hash (tools/stamp-version.mjs), and every kept chunk was thrown away (chunkstore.js tidy) - though most come
// out of the new code byte for byte the same (8 such deploys from 10-28 to 11-04). Now the store keeps the build
// before's chunks too, and when the server has baked this build's chunk and found it the same as the build before's
// (server/artcdn.js same), it says so in place of the bytes: the page copies its kept one under the new key - no
// download (about 600 KB), no bake. Never on a guess: only the server's comparison of the bytes carries a chunk over.
// (Its own module: chunkstore.js is part of the art hash - a change there throws everyone's kept chunks away.)
const DB = 'cla-art', STORE = 'chunks', WAIT_MS = 3000;
const timeout = (p, ms, v) => Promise.race([p, new Promise((res) => setTimeout(() => res(v), ms))]);
const req = (r) => new Promise((res) => { r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
const can = () => typeof indexedDB !== 'undefined';
let dbP = null;
function openDb() {
  if (dbP) return dbP;
  dbP = timeout(new Promise((res) => {
    let rq;
    try { rq = indexedDB.open(DB, 1); } catch { res(null); return; }
    rq.onupgradeneeded = () => { try { rq.result.createObjectStore(STORE).createIndex('at', 'at'); } catch { /* there already */ } };
    rq.onsuccess = () => { const db = rq.result; db.onversionchange = () => { try { db.close(); } catch { /* closed */ } dbP = null; }; res(db); };
    rq.onerror = () => res(null);
    rq.onblocked = () => res(null);
  }), WAIT_MS, null).then((db) => { if (!db) dbP = null; return db; });
  return dbP;
}
const artOf = (k) => { const s = String(k), i = s.indexOf('|'); return i < 0 ? s : s.slice(0, i); };

// the build of the art kept beside this one: the one most chunks are kept under (null: none)
export function prevOf(keys, art) {
  const n = new Map();
  for (const k of keys) { const a = artOf(k); if (a !== art) n.set(a, (n.get(a) || 0) + 1); }
  let best = null, bn = 0;
  for (const [a, c] of n) if (c > bn) { best = a; bn = c; }
  return best;
}
export async function prevArt(art) {
  if (!can()) return null;
  try { const db = await openDb(); if (!db) return null; return prevOf((await timeout(req(db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys()), WAIT_MS, null)) || [], art); } catch { return null; }
}
// a kept chunk as it is stored ({ meta, z }), or null
export async function getRaw(key) {
  if (!can()) return null;
  try { const db = await openDb(); if (!db) return null; const v = await timeout(req(db.transaction(STORE, 'readonly').objectStore(STORE).get(key)), WAIT_MS, null); return v && v.meta && v.z ? { meta: v.meta, z: v.z } : null; } catch { return null; }
}
// which kept keys go: other builds' but the one before (keep), then the oldest beyond cap - the build before's first
export function toDrop(keys, art, keep, cap, oldestFirst = keys) {
  const mine = (k) => artOf(k) === art, prev = (k) => keep && artOf(k) === keep;
  const out = keys.filter((k) => !mine(k) && !prev(k));
  let over = keys.length - out.length - cap;
  for (const pass of [prev, mine]) for (const k of oldestFirst) { if (over <= 0) break; if (pass(k)) { out.push(k); over--; } }
  return out;
}
// chunkstore.js tidy, keeping the build before's chunks (the cap counts both)
export async function tidyKeep(art, keep, cap) {
  if (!can()) return;
  try {
    const db = await openDb();
    if (!db) return;
    const st = () => db.transaction(STORE, 'readwrite').objectStore(STORE);
    const keys = (await timeout(req(st().getAllKeys()), WAIT_MS, null)) || [];
    const old = keys.length > cap ? (await timeout(req(st().index('at').getAllKeys()), WAIT_MS, null)) || keys : keys;
    const drop = toDrop(keys, art, keep, cap, old);
    if (drop.length) { const s = st(); for (const k of drop) s.delete(k); }
  } catch { /* best effort */ }
}
// this build's key for a chunk -> the build before's (null: no build before kept)
export const prevKey = (ck, art, prev) => (prev && ck && ck.startsWith(`${art}|`) ? `${prev}|${ck.slice(art.length + 1)}` : null);

// ---- the server's chunk on its way, on a phone (01-01) ------------------------------------------------------------
// A phone never bakes through a pause of the server's art (hostextra.js fromServer): one failed download - a moment
// without signal - paused a worker's for 20 s, and the ground it was to bring stayed a blur that long (the owner's Pixel,
// flying, 01-01: "server PAUSED", 0 of 6 on screen). And a download cut off at 9 s, all of it, was thrown away nearly
// done on a slow connection. So there:
//  - the body is read as it comes (readBody): a download ahead of the player has WAIT.ahead in all, one the screen
//    waits for WAIT.head - and WAIT.more besides when more than half is here by then; WAIT.stall with no byte at all
//    is the connection gone. why.slow says it ran out of time with bytes still coming;
//  - the first two failures in a row pause nothing (cdnFailed: false - the worker asks that one again); the third
//    pauses as every failure did, the sixth for two minutes, three such runs switch the server's art off;
//  - out of time is never a failure there (01-01, the afternoon: he was on mobile data - a slow connection is not a
//    dead one, and a pause on a phone is no ground at all): that piece is not asked for again for a while (the
//    worker's miss mark: the screen's is baked on the phone, or waits while it is carried fast), and nothing pauses.
// A computer: as ever (a pause at each, the fourth for two minutes) - it bakes through one.
export const WAIT = { head: 9000, more: 6000, ahead: 25000, stall: 6000 };
export async function readBody(res, ctl, t0, ahead, why, { now = () => performance.now(), later = setTimeout, never = clearTimeout } = {}) {
  const rd = ctl && res.body && res.body.getReader ? res.body.getReader() : null;
  if (!rd) return res.arrayBuffer();
  const len = Number(res.headers && res.headers.get && res.headers.get('content-length')) || 0, parts = [];
  let got = 0, at = now(), end = t0 + (ahead ? WAIT.ahead : WAIT.head), more = false, timer = 0;
  const tick = () => {
    const t = now();
    if (t - at >= WAIT.stall) { ctl.abort(); return; }
    if (t >= end) { if (!ahead && !more && len && got * 2 >= len) { more = true; end = t + WAIT.more; } else { why.slow = true; ctl.abort(); return; } }
    timer = later(tick, Math.max(5, Math.min(at + WAIT.stall, end) - t));
  };
  timer = later(tick, Math.max(5, Math.min(at + WAIT.stall, end) - at));
  try {
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; at = now(); }
  } finally { never(timer); }
  const out = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
}
// a download that failed, or ran out of time (slow): counted, and the server's art paused or not (true: paused)
export function cdnFailed(CDN, phone, slow, now) {
  if (slow) CDN.slowN = (CDN.slowN || 0) + 1; else CDN.failN = (CDN.failN || 0) + 1;
  if (slow && phone) return false;
  const run = ++CDN.fails;
  if (phone && run < 3) return false;
  CDN.pauseUntil = now + 20000; CDN.pauses = (CDN.pauses || 0) + 1;
  if (run >= (phone ? 6 : 4)) { CDN.fails = 0; CDN.pauseUntil = now + 120000; if (++CDN.offs >= 3) CDN.off = true; }
  return true;
}
