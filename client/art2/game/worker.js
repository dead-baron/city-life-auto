// Art v2 live renderer: a bake worker (docs/art-v2/GAME-RENDERER.md). It runs the pure recipes off the
// main thread - static-world chunks (chunkbake.js) and the sprites of moving things (actors.js, peds.js)
// - and caches what it makes.
//
// Protocol (pool.js): in  { id, op, args }   out { id, ok: true, result, ms } | { id, ok: false, error }
//   init       { M, lowMem }       WorldData (a structured clone of the client's CityMap); answers with
//                                  which providers loaded
//   init       + artPx (1 | 2): world px per art pixel - chunks and sprites go out at art resolution
//   bakeChunk  { cx, cy, opt }     -> { cx, cy, g, under, lights, gh, ms, ... }  (g: the engine's packed planes
//                                  {w,h,ax,ay,ap,p0,p1,p2} at art resolution; under: the art-resolution under
//                                  layer, or null when the chunk has no buildings); it pauses every few ms
//                                  (chunkbake.bakeSteps), so sprite jobs sent meanwhile run in between
//   sprite     { kind, key, a }    kind: ped (peds.pedSprite) or any actors.SPRITES kind (vehicle, animal, crate,
//                                  bag, ball, proj, train, fx, muzzle, tracer, critter; air, airRotor: art2/aircraft.js);
//                                  a: its arguments
//                                  -> { g } (the provider's G-buffer as art-resolution planes)
//   init       + cacheMB, sprMB, modelMB: what the caches may hold (pool.js cacheBudget: far less on a phone)
//   init       + artKey, keepCap, tidy: baked chunks are kept in the browser (chunkstore.js) under artKey (version.json's
//              hash of the art), at most keepCap of them; one worker (tidy) drops other builds' and the oldest
//   bakeChunk  + ck: the chunk's key in that store - served from it when it's there, kept once baked; what players
//              changed near it (props broken, campfires lit or put out: the patches below) is part of the key
//   prebakeChunk { cx, cy, opt, ck } -> { kept }: baked into the store only (host.js _prebake: the chunks round you and on
//              the roads ahead, while there is nothing more urgent) - nothing comes back but whether it is kept now;
//              { kept: true, had: true } when it was there already
//   peekChunk  { cx, cy, ck } -> the kept chunk as bakeChunk gives it, exact: true when it is just as the world is now
//              (exact: false: kept with other props broken - a stand-in until the bake), or { none: true }
//   init       { key } instead of M: the city this browser keeps (client/worldcache.js) - read here, in parallel with
//              the other workers, instead of copied over by the page; answers needWorld: true when it isn't there,
//              and waits for a 'world' { M } (everything sent meanwhile waits too)
//   init       + noWorld: the sprite lane (pool.js SPRITE_LANE, worker name 'art2-sprite'): no world, sprites only
//   init       + cdn, saveData: the art from the server (server/artcdn.js) - a chunk it has baked already is downloaded
//              instead of baked here (bakeChunk, prebakeChunk; not prebakeChunk with saveData: the phone's data saver)
//   stats      {}                  cache sizes, hit rates and timings
//   patch      { props, reset }    world changes, no answer: props [[index, broken {a} | null]] (reset: none broken first)
// Every result's typed arrays are transferred. A provider that throws answers with an error (the host
// falls back); the worker carries on. Running out of memory (an allocation that fails: a RangeError) empties
// every cache and tries the job once more before answering with the error (oom: true).
import { bareLoops } from './bareloops.js';   // (a window's loops with none of their points: their stations out - 11-29)
import { bakeSteps, loadProviders, SpriteCache, providers as chunkProviders } from './chunkbake.js';
import * as GB from '../gbuf.js';
import { packPlanes } from './chunkpack.js';
import { readWorld } from '../../worldcache.js';
import { getChunk, hasChunk, putChunk, putChunkZ, packChunk, unpackChunk, parseChunkFile, canKeep } from './chunkstore.js';
import { prevArt, tidyKeep, getRaw, prevKey } from './chunkcarry.js';
import { readBody, cdnFailed } from './chunkcarry.js';   // (a phone's downloads: read as they come, and what a failed one pauses)
import { BARRIER_PIECE } from '../../../shared/levels.js';

// A pause that lets the messages already waiting for this worker run first (a message to ourselves goes to the
// back of the queue): a bake pauses at each of its yields, so the sprite a thing on screen is waiting for is made
// within a few ms instead of after the whole bake (a second or more on a phone).
const chan = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null, waiting = [];
if (chan) chan.port1.onmessage = () => { const f = waiting.shift(); if (f) f(); };
const pause = () => new Promise((res) => { if (chan) { waiting.push(res); chan.port2.postMessage(0); } else setTimeout(res, 0); });

let M = null, statCache = null, sprCache = null, ART = 2;
const P = { actors: null, peds: null, errors: {} };
const stats = { chunks: 0, chunkMs: 0, sprites: 0, spriteMs: 0, errors: 0, shed: 0 };

async function loadActors() {
  const load = async (name, file) => {
    try { return await import(file); } catch (e) { P.errors[name] = String((e && e.message) || e); return null; }
  };
  [P.actors, P.peds] = await Promise.all([load('actors', './actors.js'), load('peds', './peds.js')]);
  // the art the rides and the tidepools' star are drawn with (the statics have these modules loaded anyway; the
  // page's renderer, which loads actors.js only for the sprite keys, never draws them: actors.js useArt)
  if (P.actors && P.actors.useArt) {
    const [pk, ru, wl] = await Promise.all([load('ferris', '../props-park.js'), load('balloon', '../props-rural.js'), load('star', '../props-wild.js')]);
    P.actors.useArt({ ferrisCab: pk && pk.ferrisCab, hotAirBalloon: ru && ru.hotAirBalloon, starfish: wl && wl.starfish });
  }
}
const AIR = { m: null, url: null };
const SPRITE_FN = {
  vehicle: () => P.actors && P.actors.vehicleSprite, animal: () => P.actors && P.actors.animalSprite,
  crate: () => P.actors && P.actors.crateSprite, bag: () => P.actors && P.actors.bagSprite, ball: () => P.actors && P.actors.ballSprite,
  proj: () => P.actors && P.actors.projSprite, train: () => P.actors && P.actors.trainCarSprite, fx: () => P.actors && P.actors.fxSprite,
  ped: () => P.peds && P.peds.pedSprite,
  prop: () => chunkProviders.statics && ((pi) => chunkProviders.statics.propSprite(M, pi)),   // (a felled tree as it stood: carryfx.js)
  air: () => AIR.m && AIR.m.bodySprite, airRotor: () => AIR.m && AIR.m.rotorSprite,   // (the aircraft and their rotors: art2/aircraft.js, loaded the first time)
};

// a G-buffer as a message: packed into the engine's three planes and turned into art pixels (chunkpack.js, the same
// packing the server's bake threads use) unless its provider drew it at that size already (g.ap: the voxel renders);
// a chunk's "under" layer goes with it
const PK = { p0: null, p1: null, p2: null };   // (full-size planes on their way to art pixels: kept, not made afresh)
function pack(g, transfer, under = null, run = 0) {
  const r = packPlanes(g, ART, under, run, PK);
  transfer.push(r.o.p0.buffer, r.o.p1.buffer, r.o.p2.buffer);
  if (r.u) transfer.push(r.u.buffer);
  return r;
}

// The modules start loading as soon as the worker does (the pool is made while the page builds the city), so they
// are in by the time the world arrives. The sprite lane (pool.js SPRITE_LANE: a worker of its own that only makes the
// people's sprites, never bakes, and holds no world) loads only the actors and the people.
const LANE = typeof self !== 'undefined' && /^art2-sprite/.test(self.name || '');
const MODS = Promise.all([LANE ? Promise.resolve({ ground: false, statics: false, errors: {} }) : loadProviders(), loadActors(), import('../../../shared/mapcore.js').catch((e) => { P.errors.map = String((e && e.message) || e); return null; })]);
MODS.catch(() => {});
let ready = null, worldIn = null, KEEP = null, PHONE = false;
const tidy = (art, cap) => (KEEP && KEEP.prevP ? KEEP.prevP : Promise.resolve(null)).then((prev) => tidyKeep(art, prev, cap));
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
async function init(args) {
  ART = args.artPx === 1 ? 1 : 2;
  KEEP = args.artKey && canKeep() ? { art: args.artKey, n: 0, q: Promise.resolve(), tidy: !!args.tidy, cap: args.keepCap || 80 } : null;
  CDN.base = KEEP && typeof args.cdn === 'string' && /^https?:\/\//.test(args.cdn) && typeof fetch === 'function' ? args.cdn : null;
  CDN.saveData = !!args.saveData;
  PHONE = !!args.phone; SHORT = !!args.short || !!args.lowMem;   // (short: a hand device that does not say it has 8 GB - pool.js shortHand)
  // (the build before's kept chunks stay, to be carried over when the server finds them unchanged: chunkcarry.js)
  if (KEEP) { KEEP.prev = null; KEEP.prevP = prevArt(KEEP.art).then((p) => { if (KEEP) KEEP.prev = p; return p; }); }
  if (KEEP && KEEP.tidy) setTimeout(() => tidy(KEEP.art, KEEP.cap), 4000);   // (once things have settled; and every so often after)
  const lowMem = !!args.lowMem;
  // (the pool says how much; without that: four workers a little less each)
  statCache = new SpriteCache((args.cacheMB || (lowMem ? 40 : (args.workers || 3) >= 4 ? 90 : 120)) * 1e6);
  sprCache = new SpriteCache((args.sprMB || (lowMem ? 8 : 32)) * 1e6);
  const t0 = performance.now();
  const [pc, , mapMod] = await MODS;
  const modsMs = performance.now() - t0;
  if (P.actors && P.actors.setArtPx) P.actors.setArtPx(ART);   // (voxel things render straight at the art pixel)
  if (P.actors && P.actors.setActorBudget) P.actors.setActorBudget(args.modelMB ? { modelMB: args.modelMB } : { lowMem });
  // (the newer art: loaded here when a sprite first wants it. By its own name, never through args: what these keep, they keep
  // for as long as the worker lives, and args holds the city - the first window stayed in every worker, 86 MB of it, 12-30)
  const { fleet, horse } = args.art || {};
  if (P.actors && P.actors.artFrom && args.art) P.actors.artFrom({ fleet: () => import(fleet), horse: () => import(horse) });
  AIR.url = (args.art && args.art.air) || null; AIR.polish = (args.art && args.art.polish) || null; AIR.baron = (args.art && args.art.baron) || null; AIR.looks = (args.art && args.art.looks) || null;   // (the aircraft's: the first time one's sprite is asked for)
  const t1 = performance.now();
  const m = args.M || (args.key ? await readWorld(args.key) : null), sent = !!args.M;
  args.M = null;
  return { mapMod, m, result: { ground: pc.ground, statics: pc.statics, actors: !!P.actors, peds: !!P.peds, errors: { ...pc.errors, ...P.errors }, modsMs, readMs: sent ? 0 : performance.now() - t1, needWorld: !m && !args.noWorld } };
}
// (a bake here without its art modules - one that failed to load in this worker: a network blip, the phone short of
// memory, a build changing under a page left open - would be the bare ground: no trees, bushes, buildings or props, shown
// and kept. The owner, 11-29: "this scene was covered in trees and bushes ... all of that just disappeared". Refused -
// what's on screen stays - and the pool replaces this worker with a new one that loads them again: pool.js. A chunk from
// the store or the server needs neither, so those still come.)
function noModules(id) {
  if (chunkProviders.statics && chunkProviders.ground) return false;
  stats.errors++;
  self.postMessage({ id, ok: false, error: `art modules not loaded: ${JSON.stringify(chunkProviders.errors).slice(0, 300)}`, respawn: true });
  return true;
}
// a bake, step by step: the messages waiting run between its steps (pause), and a cancel stops it (offCheck)
async function bakeOf(it, id) {
  baking++;
  try {
    let step = it.next();
    while (!step.done) { await pause(); offCheck(id); step = it.next(); }
    return step.value;
  } finally { baking--; clearTimeout(restT); restT = setTimeout(rest, 20000); }
}
// ---- the art from the server (server/artcdn.js) ---------------------------------------------------------------------
// The server bakes the world's chunks with this same code and keeps them: one it has is downloaded (about 250 KB, a
// fraction of the time a bake takes on a phone) and kept in the store like a bake. Only chunks as the map laid them out
// (nothing a player changed near them, not cut away round a building). A 404 is one the server hasn't baked yet - it's
// baked next there; here it's baked meanwhile and not asked for again for a while; a run of them (the server is still
// at it) pauses the asking. A failing network pauses it longer, and stops it for the session after a few failures; so
// do downloads that turn out slower than bakes here (a weak connection).
// (a land chunk is 300-650 KB, not the 250 KB first thought - tools/artsize.mjs, 11-06 - and a phone flying fast has six or
// eight on the way at once: 4 s cut good downloads off and paused the server's art; the slow check looks over more of them)
const CDN_TIMEOUT_MS = 9000, CDN_SOON_MS = 6000, CDN_SLOW_N = 12, CDN_SLOW_X = 3, CDN_SLOW_AGAIN_MS = 20000;
const CDN = { base: null, saveData: false, pauseUntil: 0, miss: new Map(), missRun: 0, fails: 0, offs: 0, off: false, n: 0, ms: 0, misses: 0, soon: 0, waited: 0, fetched: 0, stale: 0, slow: 0, got: 0, idbMs: 0, headMs: 0, bodyMs: 0, bytes: 0 };   // (got ... bytes: where a download's time went - the store, the wait for an answer, the body - and how much came: the page's report, 01-01)
// what a bake here takes, on average (none yet: a guess by device)
const bakeHereMs = () => { const n = stats.chunks - (stats.kept || 0); return n >= 2 ? (stats.bakeOnlyMs || 0) / n : PHONE ? 1600 : 600; };
// The server's chunk: { ...the chunk } (unpacked; kept in the store under ck), or null; { soon: ms } when the server is
// baking it and says when it should be ready (server/artcdn.js x-art-eta); { ...the chunk, stale: true } (plus soon,
// maybe) when what came is the previous build's chunk, sent while this build's is baked: a stand-in only, never kept.
// o.force: ask even inside its back-off (the retry after a 'soon'); o.keepOnly: only into the store, not unpacked
// ({ kept: true }); o.pre: a look ahead, which the server neither queues nor answers with a stand-in.
async function fromCdn(cx, cy, q, ck, o = null) {
  if (!CDN.base || CDN.off || !KEEP) return null;
  const cut = o && o.cut >= 0 ? o.cut : -1, now = performance.now(), mk = `${q}/${cx}/${cy}${cut >= 0 ? '/c' + cut : ''}`;   // (cut: a walk-in's cut-away - the server bakes those too)
  if (now < CDN.pauseUntil || (!(o && o.force) && (CDN.miss.get(mk) || 0) > now)) return null;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, run = o && o.run;
  if (run) { if (run.off) throw new Error(CANCELLED); run.ctl = ctl; }
  const why = { slow: false };
  let timer = 0;
  try {
    // (the build before's chunk kept here: the server says when this build's is the same - x-art-same, no body - and the
    // page carries it over: chunkcarry.js)
    const pk = prevKey(ck, KEEP.art, KEEP.prev), had = pk && (await hasChunk(pk)) ? KEEP.prev : null;
    // (the wait for the server's answer counts from here: the look in the store before it - up to 3 s on a phone whose store
    // is busy - was part of the nine seconds, and a download cut off for it)
    const tA = performance.now();
    timer = ctl ? setTimeout(() => ctl.abort(), CDN_TIMEOUT_MS) : 0;
    const qs = [o && o.pre ? 'pre=1' : '', had ? `had=${had}` : '', cut >= 0 ? `cut=${cut}` : '', cut >= 0 && o.ask ? 'ask=1' : ''].filter(Boolean).join('&');
    // (the network's priority: what the screen waits for first, the downloads ahead after it - fetch's priority hint, 12-04:
    // a phone's chunks on screen waited behind eight downloads ahead)
    const res = await fetch(`${CDN.base}${KEEP.art}/${q}/${ART}/${cx}/${cy}${qs ? '?' + qs : ''}`, { priority: o && o.pre ? 'low' : 'high', ...(ctl ? { signal: ctl.signal } : null) });
    const hdr = (k) => (res.headers && res.headers.get ? res.headers.get(k) : null), tB = performance.now();
    const eta = Number(hdr('x-art-eta')) || 0, soon = eta > 0 && eta < CDN_SOON_MS ? eta : 0;
    if (res.status !== 200) {
      CDN.misses++;
      if (CDN.miss.size > 2000) CDN.miss.clear();
      // being baked, and soon ready: ask again then (not a miss in a row - the server is keeping up)
      if (soon) { CDN.soon++; CDN.miss.set(mk, now + soon * 0.8); return { soon }; }
      // queued on the server, later (eta: it's coming - this page asked for it): ask again about then, and not a miss in
      // a row either - after a teleport the screen's asks all come back like this, and the 15 s pause they used to set
      // kept the chunks the server then baked from ever being asked for again (docs/WORLD-V3.md 8.12.1)
      if (eta > 0) { CDN.queued = (CDN.queued || 0) + 1; CDN.miss.set(mk, now + Math.min(30000, Math.max(1000, eta * 0.9))); return null; }
      CDN.miss.set(mk, now + (o && o.pre ? 12000 : 30000));
      if (!(o && o.pre) && !PHONE && ++CDN.missRun >= 6) { CDN.missRun = 0; CDN.pauseUntil = now + 15000; }   // (a phone asks on - each miss is remembered on its own: a pause made it bake everything)
      return null;
    }
    const stale = hdr('x-art-stale') === '1', mine = had && (hdr('x-art-same') === '1' || (stale && hdr('x-art-yours') === '1'));
    // (a phone reads it as it comes, with its own clock from here on: chunkcarry.js readBody)
    if (PHONE && !mine && ctl) { clearTimeout(timer); timer = 0; }
    const buf = mine ? null : await (PHONE ? readBody(res, ctl, tA, !!(o && o.pre), why) : res.arrayBuffer());
    const f = mine ? await getRaw(pk) : parseChunkFile(buf);
    { const tC = performance.now(); CDN.got++; CDN.headMs += tB - tA; CDN.idbMs += tA - now + (mine ? tC - tB : 0); if (buf) { CDN.bodyMs += tC - tB; CDN.bytes += buf.byteLength; } }
    if (mine && f && !stale) CDN.same = (CDN.same || 0) + 1;
    if (!f) return null;
    CDN.missRun = 0; CDN.fails = 0; CDN.offs = 0;
    if (stale) {   // (the previous build's: shown until this build's comes, never kept)
      CDN.stale++;
      if (soon) CDN.miss.set(mk, now + soon * 0.8);
      if (o && o.keepOnly) return null;
      const got = await unpackChunk(f.meta, f.z);
      if (!got) return null;
      got.stale = true; got.cdn = true; got.dlMs = performance.now() - now; if (soon) got.soon = soon;
      return got;
    }
    const got = o && o.keepOnly ? { kept: true } : await unpackChunk(f.meta, f.z);
    if (!got) return null;
    const ms = performance.now() - now;
    if (o && o.keepOnly) CDN.fetched++;
    else {
      CDN.n++; CDN.ms += ms;
      // (slower than a bake here, over a good few of each: the connection's the bottleneck - bake here a while, then
      // try again with a clean slate. Not on a phone: a download's time is its wait among the others in flight, not what
      // it costs - a bake there is the CPU that stutters the game and heats the phone; 3 minutes of baking it all here
      // was the owner's Pixel's stutter after a minute's drive, 12-04 - only failures pause the server's art there)
      if (!PHONE && CDN.n >= CDN_SLOW_N && stats.chunks - (stats.kept || 0) >= 4 && CDN.ms / CDN.n > CDN_SLOW_X * bakeHereMs()) { CDN.slow++; CDN.n = 0; CDN.ms = 0; CDN.pauseUntil = now + 180000; }
    }
    if (ck) KEEP.q = KEEP.q.then(() => putChunkZ(ck, f.meta, f.z)).then(() => { if (KEEP.tidy && ++KEEP.n % 12 === 0) return tidy(KEEP.art, KEEP.cap); return null; }).catch(() => {});
    got.dlMs = ms; got.cdn = true;
    return got;
  } catch (e) {
    if (run && run.off) throw new Error(CANCELLED);   // (called off by the page: not the network)
    // (the network failing - a timeout on a weak signal, a dropped connection: a pause, longer after a run of them;
    // only three runs without a single download in between switch it off for the session)
    // (a phone's first two in a row pause nothing: that one is asked again in a moment - chunkcarry.js cdnFailed, 01-01.
    // One that ran out of time with bytes still coming is not asked again for a while: the screen's is baked here)
    CDN.err = String((e && e.message) || e).slice(0, 160);
    if (why.slow) CDN.miss.set(mk, performance.now() + CDN_SLOW_AGAIN_MS);
    return cdnFailed(CDN, PHONE, why.slow, performance.now()) || why.slow ? null : { soon: 400 };
  } finally { if (timer) clearTimeout(timer); }
}

// Props a player changed (broken, or a campfire lit or put out: index -> the prop) - those near a chunk are part of its
// key in the store, so it is only served as baked with the same changes. (A campfire's lit0: how the map laid it out,
// noted at the first change.)
const dirty = new Map();
const isDirty = (pr) => !!pr && (!!pr.broken || (pr.lit0 !== undefined && !!pr.lit !== !!pr.lit0));
function markDirty(i) { const pr = M && M.props[i]; if (isDirty(pr)) dirty.set(i, pr); else dirty.delete(i); }
function dirtySig(cx, cy) {
  // (what a prop changes reaches 320 px above it and a little round it: host.js propChanged - with room to spare)
  const X0 = cx * 768, Y0 = cy * 768, out = [];
  for (const [i, p] of dirty) if (p.x > X0 - 160 && p.x < X0 + 768 + 160 && p.y > Y0 - 80 && p.y < Y0 + 768 + 400) out.push(`${i}${p.broken ? 'b' + (p.broken.a || 0) + (p.broken.f ? 'f' : '') : ''}${p.lit0 !== undefined ? 'l' + (p.lit ? 1 : 0) : ''}`);
  // highway barrier pieces smashed through near it (the deck drawn open there: statics.js makeDeck)
  const L = M && M.levels;
  if (L && L.broken && L.broken.size) for (const k of L.broken.keys()) { const q = barrierPos(k); if (q && q[0] > X0 - 200 && q[0] < X0 + 968 && q[1] > Y0 - 160 && q[1] < Y0 + 1000) out.push('B' + k); }
  return out.sort().join(',');
}
// where a barrier piece ('<edge>:<side>:<piece>', shared/levels.js barrierKey) is along its edge
const barrierAt = new Map();
function barrierPos(k) {
  let q = barrierAt.get(k);
  if (q !== undefined) return q;
  const [ei, , pc] = k.split(':').map(Number), e = M && M.edges && M.edges[ei], sAt = (pc + 0.5) * BARRIER_PIECE;
  q = null;
  if (e && e.pts && e.pts.length > 1) {
    let acc = 0;
    for (let i = 1; i < e.pts.length && !q; i++) { const a = e.pts[i - 1], b = e.pts[i], l = Math.hypot(b.x - a.x, b.y - a.y); if (acc + l >= sAt || i === e.pts.length - 1) { const t = Math.max(0, Math.min(1, (sAt - acc) / (l || 1))); q = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]; } acc += l; }
  }
  barrierAt.set(k, q);
  return q;
}
// A window left behind is emptied once nothing is being baked against it (12-30): one thing that remembers it - statics.js
// keeps the last city it looked a sign up in - kept all 117 MB of it here until a bake against the new one, which with the
// server's art may never come.
let baking = 0, restT = 0, SHORT = false;
// Nothing baked here for a while (the server's art: weeks may go by): the working room of a bake, and on a phone the statics it
// kept, are let go (12-30: 39 MB and up to 40, in each worker, for good after one broken lamp post)
function rest() {
  if (baking) return;
  for (const m of [chunkProviders.ground, chunkProviders.statics]) if (m && m.letGo) m.letGo();
  if (SHORT && statCache) statCache.clear();
}
// (a device short of memory: at once, not 5 s on - the window coming in and the one left were both here for that long, 12-31)
function emptied(old) { setTimeout(() => { if (baking) emptied(old); else for (const k of Object.keys(old)) try { old[k] = undefined; } catch { /* a constant */ } }, SHORT ? 50 : 5000); }
// (what came with a window - its message, the one before it - is collected when something here next asks for memory, which with
// the server's art may be minutes: asked for now, as client/worldgen.js tidyUp does and for its reasons. Only where memory is
// short (01-01): on a phone with 8 GB it was five workers collecting at once at every window of a flight, for nothing)
const tidyUp = (n = 8) => SHORT && setTimeout(() => { try { new ArrayBuffer(16e6); } catch { /* none to be had */ } if (n > 1) tidyUp(n - 1); }, n < 8 ? 60 : 300);
// the world as this worker's own CityMap (its methods back: shared/map.js cityFromData)
function takeWorld(m, mapMod) {
  if (M && M !== m) emptied(M);
  tidyUp();
  M = bareLoops(m);
  dirty.clear();
  (M.props || []).forEach((pr, i) => { if (isDirty(pr)) dirty.set(i, pr); });
  try { if (mapMod && mapMod.cityFromData) mapMod.cityFromData(M); else if (mapMod) Object.setPrototypeOf(M, mapMod.CityMap.prototype); } catch (e) { P.errors.map = String((e && e.message) || e); }
}

// World v3's window (host.js setMap, docs/WORLD-V3.md 8.12): a chunk, with a chunk round it, not wholly inside the
// window this worker has is baked against the window's walls - shown for now (until the page's window comes round it and
// it's baked again), never kept in the store, where it would stand for the real art. The world's frame is the same
// open sea in every window: past it doesn't count. Today's world is never windowed (8.12.1).
function inWindow(cx, cy) {
  const F = M && M.frame;
  if (!F || M.x0 === undefined || (M.x0 <= 0 && M.y0 <= 0 && M.x0 + M.w >= F.w && M.y0 + M.h >= F.h)) return true;
  const n = 768 / 32, x0 = Math.max(0, (cx - 1) * n), y0 = Math.max(0, (cy - 1) * n), x1 = Math.min(F.w, (cx + 2) * n), y1 = Math.min(F.h, (cy + 2) * n);
  return x0 >= M.x0 && y0 >= M.y0 && x1 <= M.x0 + M.w && y1 <= M.y0 + M.h;
}

const WP = { port: null, got: new Map(), wait: new Map() };
function gotWindow(d) {
  if (!d || !d.wid) return;
  WP.got.set(d.wid, d.data);
  for (const k of WP.got.keys()) if (k < d.wid - 1) WP.got.delete(k);   // (the one before kept: a 'reworld' for it may still be on its way)
  const f = WP.wait.get(d.wid);
  if (f) { WP.wait.delete(d.wid); f(); }
}
// window number wid as the city worker sent it (null after 30 s: the old window stays, its bakes not kept - inWindow)
function windowNo(wid) {
  const take = () => { const m = WP.got.get(wid) || null; WP.got.delete(wid); return m; };
  if (WP.got.has(wid)) return Promise.resolve(take());
  return new Promise((res) => { const t = setTimeout(() => { WP.wait.delete(wid); res(null); }, 30000); WP.wait.set(wid, () => { clearTimeout(t); res(take()); }); });
}

async function handle(msg) {
  const { id, op, args } = msg;
  const t0 = performance.now();
  if (op === 'init') {
    const p = init(args);
    // (everything after waits for the world: sent with this, read from the browser's copy, or a 'world' to come)
    ready = p.then(({ m, mapMod }) => (m ? takeWorld(m, mapMod) : args.noWorld ? null : new Promise((res) => { worldIn = (w) => res(takeWorld(w, mapMod)); })));   // (noWorld: the sprite lane)
    const { result } = await p;
    self.postMessage({ id, ok: true, result, ms: performance.now() - t0 });
    return;
  }
  if (op === 'world') { if (worldIn) { const f = worldIn; worldIn = null; f(args.M); } return; }   // (the city, when it wasn't kept)
  // World v3's windows from the city worker itself (client/worldgen.js; pool.js linkWindows): its channel, then each window
  // by number - 'reworld' { wid } names the one to take, and everything after it waits for it (ready)
  if (op === 'windowPort') { WP.port = args.port; WP.port.onmessage = (e) => gotWindow(e.data); return; }
  if (op === 'reworld' && args.wid) {
    const before = ready || Promise.resolve();
    ready = before.then(() => windowNo(args.wid)).then(async (m) => { const mods = await MODS; if (m) takeWorld(m, mods[2]); barrierAt.clear(); });
    await ready;
    return;
  }
  if (op === 'reworld') { if (ready) await ready; const mods = await MODS; takeWorld(args.M, mods[2]); barrierAt.clear(); return; }   // (World v3's window moved: host.js setMap)
  if (op === 'bakeChunk' || op === 'prebakeChunk' || op === 'peekChunk' || op === 'fetchChunk') runOf(id);   // (so a cancel finds it)
  if (ready) await ready; // (jobs that arrive while the providers load wait for them)
  offCheck(id);
  if (op === 'patch') { // the world changed (props smashed or put back): no answer
    if (M && args.reset) { for (const pr of M.props || []) if (pr) delete pr.broken; for (const [i, pr] of dirty) { if (!isDirty(pr)) dirty.delete(i); } }
    if (M) for (const [i, br] of args.props || []) { const pr = M.props[i]; if (!pr) continue; if (br) pr.broken = br; else delete pr.broken; markDirty(i); }
    if (M) for (const [i, lit] of args.lit || []) { const pr = M.props[i]; if (!pr) continue; if (pr.lit0 === undefined) pr.lit0 = !!pr.lit; pr.lit = lit; markDirty(i); }   // (a campfire lit or put out)
    // highway barriers smashed through or put back ([key, on]; with reset, the whole list)
    if (M && M.levels && (args.barriers || args.reset)) {
      const L = M.levels;
      if (!L.broken || typeof L.broken.set !== 'function') L.broken = new Map();
      if (args.reset && args.barriers) L.broken.clear();
      for (const [k, on] of args.barriers || []) { if (on) L.broken.set(k, true); else L.broken.delete(k); }
    }
    return;
  }
  if (!M && op !== 'stats' && !(op === 'sprite' && args && args.kind !== 'prop')) throw new Error('worker not initialized');   // (the sprite lane: people, no world)
  if (op === 'peekChunk') {   // (a quick look in the store - or the server's: no baking)
    const { cx, cy, ck } = args;
    let got = null, exact = true;
    if (KEEP && ck) {
      const d = dirtySig(cx, cy), base = `${KEEP.art}|${ck}`;
      got = await getChunk(d ? `${base}|d${d}` : base);
      if (!got) { got = await getChunk(base, true); exact = false; }
      // the server's, as the map laid it out (kept under the plain key): exactly this chunk when nothing a player changed
      // is near it, else a stand-in that's right but for a few broken props until its own bake lands
      stats.peekN = (stats.peekN || 0) + 1; if (got) stats.peekHit = (stats.peekHit || 0) + 1;
      if (!got && args.q !== undefined) {   // (a walk-in's cut-away too, |c<id>: the server bakes them - 12-03)
        stats.peekCdn = (stats.peekCdn || 0) + 1;
        const cm = /\|c(\d+)$/.exec(ck);
        got = await fromCdn(cx, cy, args.q, base, { cut: cm ? +cm[1] : -1, run: RUN.get(id) });
        if (got && !got.g) got = null;   // (only 'soon': nothing to show yet)
        exact = !!got && !d && !got.stale;   // (the previous build's chunk: a stand-in until this build's lands)
      }
    }
    if (!got) { self.postMessage({ id, ok: true, result: { none: true }, ms: performance.now() - t0 }); return; }
    const transfer = [got.g.p0.buffer, got.g.p1.buffer, got.g.p2.buffer];
    if (got.under) transfer.push(got.under.buffer);
    if (got.gh) transfer.push(got.gh.buffer);
    stats.peeks = (stats.peeks || 0) + 1;
    self.postMessage({ id, ok: true, result: { cx, cy, ...got, exact, kept: true, errors: null }, ms: performance.now() - t0 }, transfer);
    return;
  }
  if (op === 'prebakeChunk') {   // (into the store only: host.js _prebake)
    const { cx, cy, opt } = args;
    if (!KEEP || !args.ck) { self.postMessage({ id, ok: true, result: { kept: false }, ms: 0 }); return; }
    const d0 = dirtySig(cx, cy), ck = `${KEEP.art}|${args.ck}${d0 ? '|d' + d0 : ''}`;
    if (await hasChunk(ck)) { self.postMessage({ id, ok: true, result: { kept: true, had: true }, ms: performance.now() - t0 }); return; }
    // (the server's, when it has it and the data saver is off: kept as it came)
    if (!d0 && !CDN.saveData) {   // (a walk-in's cut-away too: the server bakes them - host.js _precut; 12-03)
      const cut = opt && opt.cutaway >= 0 ? opt.cutaway : -1;
      let dl = await fromCdn(cx, cy, opt.quality, ck, { keepOnly: true, pre: true, cut, ask: true, run: RUN.get(id) });
      // (a cut-away the server has in less than a bake here takes: waited for - the door is near)
      if (dl && dl.soon && cut >= 0 && dl.soon < 0.85 * bakeHereMs()) { await sleep(dl.soon + 120); offCheck(id); dl = await fromCdn(cx, cy, opt.quality, ck, { keepOnly: true, pre: true, cut, ask: true, force: true, run: RUN.get(id) }); }
      if (dl && dl.soon && cut < 0) { self.postMessage({ id, ok: true, result: { kept: false, soon: true }, ms: performance.now() - t0 }); return; }   // (the server has it in a moment: no bake here)
      if (dl && dl.soon) dl = null;
      if (dl) { stats.prebaked = (stats.prebaked || 0) + 1; self.postMessage({ id, ok: true, result: { kept: true, cdn: true }, ms: performance.now() - t0 }); return; }
    }
    if (!inWindow(cx, cy)) { self.postMessage({ id, ok: true, result: { kept: false }, ms: performance.now() - t0 }); return; }   // (World v3: past the window's walls - the server's or a bake once the window is here)
    if (noModules(id)) return;
    const it = bakeSteps(M, cx, cy, { ...(opt || {}), artPx: ART, scratch: ART > 1 }, statCache, chunkProviders);
    const r = await bakeOf(it, id);
    let kept = false;
    if (!r.errors && dirtySig(cx, cy) === d0) {
      const { o: g, u: under } = pack(r.g, [], r.under && r.blds && r.blds.length ? r.under : null, GB.CHUNK_RUN);
      kept = await (KEEP.q = KEEP.q.then(() => putChunk(ck, packChunk({ cx, cy, g, under, blds: r.blds || [], lights: r.lights, gh: r.gh, live: r.live, n: r.n, items: r.items }))).catch(() => false));
      if (KEEP.tidy && ++KEEP.n % 12 === 0) tidy(KEEP.art, KEEP.cap).catch(() => {});
    }
    stats.prebaked = (stats.prebaked || 0) + 1; stats.prebakeMs = (stats.prebakeMs || 0) + performance.now() - t0;
    self.postMessage({ id, ok: true, result: { kept }, ms: performance.now() - t0 });
    return;
  }
  if (op === 'fetchChunk') {   // (the server's chunk into the store, nothing baked here: host.js _fetchAhead)
    const { cx, cy, q } = args;
    if (!KEEP || !args.ck || !CDN.base || CDN.off || CDN.saveData) { self.postMessage({ id, ok: true, result: { kept: false, off: true }, ms: 0 }); return; }
    if (dirtySig(cx, cy)) { self.postMessage({ id, ok: true, result: { kept: false }, ms: 0 }); return; }   // (players changed things near it: baked here)
    const ck = `${KEEP.art}|${args.ck}`;
    if (await hasChunk(ck)) { self.postMessage({ id, ok: true, result: { kept: true, had: true }, ms: performance.now() - t0 }); return; }
    const dl = await fromCdn(cx, cy, q, ck, { keepOnly: true, pre: true, cut: args.cut >= 0 ? args.cut : -1, run: RUN.get(id) });   // (cut: a walk-in's cut-away ahead - host.js _fetchAhead)
    self.postMessage({ id, ok: true, result: dl && !dl.soon ? { kept: true } : { kept: false, soon: !!(dl && dl.soon), paused: performance.now() < CDN.pauseUntil }, ms: performance.now() - t0 });
    return;
  }
  if (op === 'bakeChunk') {
    const { cx, cy, opt } = args;
    // (kept from an earlier bake of this build of the art: chunkstore.js)
    let ck = null, d0 = '';
    if (KEEP && args.ck) { d0 = dirtySig(cx, cy); ck = `${KEEP.art}|${args.ck}${d0 ? '|d' + d0 : ''}`; }
    if (ck) {
      const got = await getChunk(ck);
      if (got) {
        const transfer = [got.g.p0.buffer, got.g.p1.buffer, got.g.p2.buffer];
        if (got.under) transfer.push(got.under.buffer);
        if (got.gh) transfer.push(got.gh.buffer);
        stats.chunks++; stats.kept = (stats.kept || 0) + 1; stats.chunkMs += performance.now() - t0;
        self.postMessage({ id, ok: true, result: { cx, cy, ...got, made: 0, bake: { kept: performance.now() - t0 }, errors: null, kept: true }, ms: performance.now() - t0 }, transfer);
        return;
      }
      // the server's (as the map laid it out, not cut away)
      let dl = !d0 ? await fromCdn(cx, cy, opt.quality, ck, { cut: opt.cutaway >= 0 ? opt.cutaway : -1, run: RUN.get(id) }) : null;   // (a cut-away too: 12-03)
      // being baked on the server and ready sooner than a bake here would be (a phone: a second or more): wait for it
      // (the previous build's chunk, sent meanwhile, is the page's to show from a peek - a bake wants this build's)
      if (dl && dl.soon) {
        if (dl.soon < 0.85 * bakeHereMs()) { CDN.waited++; await sleep(dl.soon + 120); offCheck(id); dl = await fromCdn(cx, cy, opt.quality, ck, { force: true, cut: opt.cutaway >= 0 ? opt.cutaway : -1, run: RUN.get(id) }); }
      }
      if (dl && (dl.stale || !dl.g)) dl = null;
      if (dl) {
        const transfer = [dl.g.p0.buffer, dl.g.p1.buffer, dl.g.p2.buffer];
        if (dl.under) transfer.push(dl.under.buffer);
        if (dl.gh) transfer.push(dl.gh.buffer);
        stats.chunks++; stats.kept = (stats.kept || 0) + 1; stats.chunkMs += performance.now() - t0;
        self.postMessage({ id, ok: true, result: { cx, cy, ...dl, made: 0, bake: { cdn: dl.dlMs }, errors: null, kept: true, cdn: true }, ms: performance.now() - t0 }, transfer);
        return;
      }
    }
    if (noModules(id)) return;
    const tb = performance.now();
    const M0 = M;   // (the world it's baked against: a window may move meanwhile)
    const it = bakeSteps(M, cx, cy, { ...(opt || {}), artPx: ART, scratch: ART > 1 }, statCache, chunkProviders);
    const r = await bakeOf(it, id);
    const transfer = [];
    // (the under layer only matters where there are buildings to fade)
    const { o: g, u: under } = pack(r.g, transfer, r.under && r.blds && r.blds.length ? r.under : null, GB.CHUNK_RUN);
    transfer.push(r.gh.buffer);
    stats.chunks++; stats.chunkMs += performance.now() - t0; stats.bakeOnlyMs = (stats.bakeOnlyMs || 0) + performance.now() - tb;
    const result = { cx, cy, g, under, blds: r.blds || [], lights: r.lights, gh: r.gh, live: r.live, n: r.n, items: r.items, made: r.made, bake: r.ms, errors: r.errors };
    // (kept for next time: copied before the arrays go, compressed and stored after - one at a time)
    // (unless something changed there meanwhile, or it was baked against a window's walls: inWindow)
    const keep = ck && !r.errors && dirtySig(cx, cy) === d0 && M === M0 && inWindow(cx, cy) ? packChunk(result) : null;
    self.postMessage({ id, ok: true, result, ms: performance.now() - t0 }, transfer);
    if (keep) KEEP.q = KEEP.q.then(() => putChunk(ck, keep)).then(() => { if (KEEP.tidy && ++KEEP.n % 12 === 0) return tidy(KEEP.art, KEEP.cap); return null; }).catch(() => {});
    return;
  }
  if (op === 'sprite') {
    const { kind, key, a } = args;
    if (P.actors && P.actors.needsArt && P.actors.needsArt(kind, a)) await P.actors.loadArt();   // (the newer art, the first time it's wanted: actors.js artFrom)
    if ((kind === 'air' || kind === 'airRotor') && !AIR.m && AIR.url) AIR.m = await import(AIR.url);
    if (kind === 'ped' && P.peds && P.peds.loadPoses && /^em/.test(a[1]) && !P.peds.isEmote(a[1])) await P.peds.loadPoses();   // (the round-2 emotes' poses, the first time one's wanted here: art2/poses.js)
    if (kind === 'ped' && P.peds && P.peds.usePolish) { const pl = !!key && key[0] === '~'; if (pl && AIR.polish) await P.peds.loadPolish(AIR.polish); if (pl && key[1] === 'F' && AIR.baron && P.peds.loadBaron) await P.peds.loadBaron(AIR.baron); P.peds.usePolish(pl); }   // (the character polish pass, staged: peds.js)
    if (AIR.looks && (kind === 'ped' ? a[5] && a[5].wf : kind === 'vehicle' && a[0].tn > 100)) { const u = AIR.looks, m = await import(u); AIR.looks = null; if (P.peds) P.peds.useLooks(m); if (P.actors) P.actors.useLooks(m); }   // (a Master's finish, the first time one's wanted: art2/looks.js)
    const fn = kind === 'ped' ? P.peds && P.peds.pedSprite : (P.actors && P.actors.SPRITES && P.actors.SPRITES[kind]) || (SPRITE_FN[kind] && SPRITE_FN[kind]());
    if (!fn) throw new Error(`no provider for ${kind} sprites`);
    // (kept here only where the same sprite is asked for again: a prop's. A person's, a vehicle's or an animal's goes to
    // the page, which keeps it - in 1,500 of the game's own asks this cache had 0 hits, and held 10 MB a worker on a phone)
    const g = key && kind === 'prop' ? sprCache.get(key, () => fn(...a)) : fn(...a);
    if (!g || !g.w) throw new Error(`${kind} provider gave nothing`);
    const transfer = [];
    const out = pack(g, transfer).o;
    stats.sprites++; stats.spriteMs += performance.now() - t0;
    self.postMessage({ id, ok: true, result: { g: out }, ms: performance.now() - t0 }, transfer);
    return;
  }
  if (op === 'stats') {
    const c = (k) => (k ? { bytes: k.bytes, n: k.m.size, max: k.max, hits: k.hits, misses: k.misses } : null);
    self.postMessage({ id, ok: true, result: { ...stats, cdn: { n: CDN.n, same: CDN.same || 0, ms: Math.round(CDN.ms), misses: CDN.misses, fails: CDN.fails, failN: CDN.failN || 0, slowN: CDN.slowN || 0, pauses: CDN.pauses || 0, got: CDN.got, idbMs: Math.round(CDN.idbMs), headMs: Math.round(CDN.headMs), bodyMs: Math.round(CDN.bodyMs), bytes: CDN.bytes, off: CDN.off, on: !!CDN.base, err: CDN.err || '', soon: CDN.soon, waited: CDN.waited, fetched: CDN.fetched, stale: CDN.stale, slow: CDN.slow, paused: performance.now() < CDN.pauseUntil, queued: CDN.queued || 0 }, statBytes: statCache ? statCache.bytes : 0, statN: statCache ? statCache.m.size : 0, sprBytes: sprCache ? sprCache.bytes : 0, sprN: sprCache ? sprCache.m.size : 0, stat: c(statCache), spr: c(sprCache) }, ms: 0 });
    return;
  }
  throw new Error(`unknown op ${op}`);
}

// out of memory: an allocation that failed (typed arrays are where a phone runs out), or a stack blown by it
const isOOM = (e) => e instanceof RangeError || /allocation failed|out of memory/i.test(String((e && e.message) || e));
// empty every cache to get memory back (they fill again as things are drawn)
function shed() {
  if (statCache) statCache.clear();
  if (sprCache) sprCache.clear();
  try { if (P.actors && P.actors.clearActorCaches) P.actors.clearActorCaches(); } catch { /* best effort */ }
  stats.shed++;
}

// Jobs the page called off while they ran (pool.js cancel, 12-04: after a teleport the old place's bakes and downloads
// held every worker's chunk slot for seconds, the new place's chunks queued behind them): a bake stops at its next pause,
// a download is aborted (not a network failure) - the job answers 'cancelled' at once.
const RUN = new Map(), CANCELLED = 'cancelled';
const runOf = (id) => { let r = RUN.get(id); if (!r) RUN.set(id, (r = { off: false, ctl: null })); return r; };
const offCheck = (id) => { const r = RUN.get(id); if (r && r.off) throw new Error(CANCELLED); };
self.onmessage = (e) => {
  const msg = e.data;
  if (msg && msg.op === 'cancel') { const r = RUN.get(msg.args.id); if (r) { r.off = true; if (r.ctl) try { r.ctl.abort(); } catch { /* done */ } } return; }
  handle(msg).finally(() => { if (msg && msg.id) RUN.delete(msg.id); }).catch((err) => {
    if (String((err && err.message) || err) === CANCELLED) { self.postMessage({ id: msg.id, ok: false, error: CANCELLED }); return; }
    if (!isOOM(err) || !msg || (msg.op !== 'bakeChunk' && msg.op !== 'sprite')) throw err;
    shed();
    return handle(msg); // once more, with the memory the caches held
  }).catch((err) => {
    stats.errors++;
    self.postMessage({ id: msg && msg.id, ok: false, error: String((err && err.stack) || err), oom: isOOM(err) });
  });
};
