// Art v2 live renderer: actors (docs/art-v2/GAME-RENDERER.md "Actors"). Pure, deterministic, worker-safe sprite
// providers for everything that moves - vehicles, boats, animals, crates, bags, balls, projectiles, trains, particles,
// critters, rides. A sprite is a trimmed G-buffer { w, h, ax, ay, col, nrm, z, emi, flag }, anchored at its ground
// point, z its true height. Headings: hi of N = hi * 2pi / N, 0 east, + toward south; dir8: 0 S .. 7 SE. Each kind has
// a key and a sprite function (SPRITES / KEYS: the workers' tables); vehState builds a vehicle's state from the wire.
import { GBuf, F_NOCAST, F_GLASS, hash, bayer, norm, cutGBuf } from '../gbuf.js';
import { Vox } from '../voxel.js';
import { ramp, MAT } from '../palette.js';
import { vehicleModel, vehicleAnchors, carPaint, patchHidden, prepareVox, roomBack, paintSheen, VEHICLE_DIMS, PEDAL, MOTO, CIVIL_X } from '../vehicles.js';
import { animalModel, renderUpright, ANIMALS } from '../animals.js';
import { birdModel, BIRDS } from '../birds.js';
import { FX, fxFrames, memo, muzzleFlash, tracer, wakeFrames } from '../fx.js';
import { CRITTERS, critterFrames as critterFrames0, shadowBlob, mirror, Pen, trim } from '../critters.js';
import { groundSprite as forageGround } from '../forage.js';
import { VEHICLE_BY_INDEX, PAINTS, unpackVehDamage, lineNo } from '../../../shared/vehicles.js';
const ART = {};   // (useArt: ferrisCab, hotAirBalloon, starfish; horseModel - loadArt)
export function useArt(o) { Object.assign(ART, o); }
// The newer art, loaded when first needed and out of the startup code (the renderer's and the bake workers'): the batch-4
// fleet's models (../fleet.js: they add themselves to vehicles.js) and the horse (../horse.js). Whoever draws with this
// module says how to load them (artFrom: the page's host.js, the workers from the URLs the pool sends them - pool.js);
// the page loads the fleet the first time one is seen (vehType), a worker waits for what a sprite needs (needsArt).
let LOAD = null, fleetP = null, horseP = null;
export function artFrom(o) { LOAD = o; }
const warn = (w) => (e) => { console.warn('[art2]', w, e); };
export const loadFleet = () => (fleetP ||= LOAD ? LOAD.fleet().catch(warn('fleet')) : null);
export const loadArt = () => Promise.all([loadFleet(), horseP ||= LOAD ? LOAD.horse().then((m) => useArt({ horseModel: m.horseModel }), warn('horse')) : null]);
export function needsArt(kind, a) {
  // (a number this realm has no vehicle for: one of the second lot's - shared/vehicles2.js, which the fleet brings with it:
  // the page learns that lot from its server's welcome, a worker is a realm of its own and learns it here, 12-16; a wake too)
  if (kind === 'vehicle' || kind === 'wake') { const d = a[0], D = vehDef(d); return !!LOAD && (d && d.tt ? !VEHICLE_DIMS.tankturret : (!VEHICLE_DIMS[D.id] || !VEHICLE_BY_INDEX[d && d.m]) && D.kind !== 'air'); }
  return kind === 'animal' && !ART.horseModel && !!LOAD && animalKind(a[0]).startsWith('horse');
}

const TAU = Math.PI * 2;

// crop a sprite to its visible pixels (+1 px), keeping the anchor
export function trimSprite(G, pad = 1) {
  const { w, h, col } = G;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (col[(y * w + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { const E = new GBuf(1, 1); E.ax = 0; E.ay = 0; if (G.ap) E.ap = G.ap; return E; }
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const S = new GBuf(x1 - x0 + 1, y1 - y0 + 1);
  for (let y = y0; y <= y1; y++) {
    const si = y * w + x0, di = (y - y0) * S.w, n = S.w;
    S.col.set(G.col.subarray(si * 4, (si + n) * 4), di * 4); S.nrm.set(G.nrm.subarray(si * 4, (si + n) * 4), di * 4);
    S.emi.set(G.emi.subarray(si * 4, (si + n) * 4), di * 4); S.z.set(G.z.subarray(si, si + n), di); S.flag.set(G.flag.subarray(si, si + n), di);
  }
  S.ax = (G.ax ?? 0) - x0; S.ay = (G.ay ?? 0) - y0;
  if (G.ap) S.ap = G.ap;
  return S;
}

// LRU caches of built models, by count or by bytes (building a model costs more than rendering a heading)
class LRU {
  constructor(n, maxBytes = 0) { this.n = n; this.max = maxBytes; this.bytes = 0; this.m = new Map(); }
  get(k, make) {
    let v = this.m.get(k);
    if (v) { this.m.delete(k); this.m.set(k, v); return v; }
    v = make(); this.m.set(k, v); this.bytes += v.bytes || 0;
    while (this.m.size > 1 && (this.m.size > this.n || (this.max && this.bytes > this.max))) { const k0 = this.m.keys().next().value; this.bytes -= this.m.get(k0).bytes || 0; this.m.delete(k0); }
    return v;
  }
  clear() { this.m.clear(); this.bytes = 0; }
}

// ---- compact voxel models ------------------------------------------------------------------------------------
// A built Vox costs 17 bytes a voxel (occupancy plus four Float32 maps: a sedan ~3.7 MB, a bus ~14 MB) and
// traffic needs dozens of them warm (a car asks for a new heading every time it turns), so the live game
// keeps each model packed into 6 bytes a voxel - occupancy, an Int8 normal, an occlusion byte and the
// material's shade baked per voxel - and renders that exactly as Vox.render does (voxel.js); the paint's
// heading-dependent sky sheen (vehicles.js paintSheen) is added at render time.
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
export function compactVox(m) {
  prepareVox(m, m.smooth ?? 1);
  const { w, d, h } = m, n = w * d * h, wd = w * d, v = m.v.slice(), N = new Int8Array(n * 3), AO = new Uint8Array(n), SH = new Int8Array(n);
  const vs = m.vs || 1;   // (world px a voxel: 2 for a model kept at half resolution, halveVox; its materials shade by world px)
  for (let i = 0; i < n; i++) {
    const mt = v[i];
    if (!mt) continue;
    const nx = m.nx[i], ny = m.ny[i], nz = m.nz[i];
    if (!nx && !ny && !nz) continue;                         // deep inside: never hit by a ray
    N[i * 3] = Math.round(nx * 127); N[i * 3 + 1] = Math.round(ny * 127); N[i * 3 + 2] = Math.round(nz * 127);
    AO[i] = Math.round(m.ao[i] * 255);
    const M = m.mats[mt], fn = M.shade && (M.shade.base || M.shade);
    if (fn) SH[i] = clampi(Math.round(fn(((i % w) + 0.5) * vs, ((((i / w) | 0) % d) + 0.5) * vs, ((i / wd) | 0) * vs, i) * 16), -127, 127);
  }
  roomBack(m);
  return { w, d, h, vs, v, N, AO, SH, mats: compactMats(m), sheen: (m.look && m.look.sheen) ?? 1, bytes: n * 6 + 256 };
}
const compactMats = (m) => m.mats.map((M) => M && { ramp: M.ramp, k: M.k, emi: M.emi, flag: M.flag, paint: !!(M.shade && M.shade.base) });
// A model at half resolution: each k x k x k block of m one voxel, k world px a voxel (out.vs). A block is solid when
// at least two of its voxels are (thin rails and masts stay, a stray voxel goes) and takes the material most of its
// voxels on the surface have (the inside never shows). m is built without its normals (vehicleModel dry); the result
// is prepared here.
export function halveVox(m, k = 2) {
  const W = Math.ceil(m.w / k), D = Math.ceil(m.d / k), H = Math.ceil(m.h / k), out = new Vox(W, D, H);
  out.mats = m.mats; out.look = m.look; out.anchors = m.anchors; out.vs = k; out.smooth = 2;
  const { w, d, h, v } = m, wd = w * d, cnt = new Uint16Array(m.mats.length), seen = [];
  const solid = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < w && y < d && z < h && v[z * wd + y * w + x] !== 0;
  for (let Z = 0; Z < H; Z++) for (let Y = 0; Y < D; Y++) for (let X = 0; X < W; X++) {
    let n = 0;
    seen.length = 0;
    for (let dz = 0; dz < k; dz++) for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
      const x = X * k + dx, y = Y * k + dy, z = Z * k + dz;
      if (x >= w || y >= d || z >= h) continue;
      const mt = v[z * wd + y * w + x];
      if (!mt) continue;
      n++;
      const surf = !solid(x + 1, y, z) || !solid(x - 1, y, z) || !solid(x, y + 1, z) || !solid(x, y - 1, z) || !solid(x, y, z + 1) || !solid(x, y, z - 1);
      if (!cnt[mt]) seen.push(mt);
      cnt[mt] += surf ? 8 : 1;
    }
    if (n >= 2) { let best = 0, bn = 0; for (const mt of seen) if (cnt[mt] > bn) { bn = cnt[mt]; best = mt; } out.v[(Z * D + Y) * W + X] = best; }
    for (const mt of seen) cnt[mt] = 0;
  }
  prepareVox(out, 2);
  patchHidden(out);
  // (the paint's shader reads its model's normals by voxel index: the full-size model's, which it was made for - so
  // that model takes these; its own coordinates are world px, which is what compactVox gives it)
  m.nx = out.nx; m.ny = out.ny; m.nz = out.nz; m.ao = out.ao;
  return out;
}
const NBUF = [0, 0, 0];
// opt.px: world px per art pixel (1, or the live game's 2): one ray per art pixel, so the model is drawn straight
// at the art pixel - its shading, dither and outline on the art grid (crisper than shrinking a full-size render);
// the anchor lands on an art pixel corner and G.ap says the size
// opt.lift: k - the body tilted along its length (a car up on a tow truck's wheel lift, server tow.js): each voxel raised
// k px for every px it is from the end left on the ground - k > 0 its nose up (the tail stays down), k < 0 its tail up.
// A shear, not a turn (it's a few degrees): the ray meets each layer where that layer has been lifted to.
export function renderCompact(C, heading = 0, opt = {}) {
  const { w, d, h, v, N, AO, SH, mats, sheen } = C, wd = w * d, S = opt.px || 1, vs = C.vs || 1, iv = 1 / vs;
  const kk = opt.lift || 0, p0 = -Math.sign(kk) * w * vs / 2, up = Math.abs(kk) * w * vs;   // (p0: the end on the ground, along the length)
  const R = Math.ceil(Math.hypot(w * vs, d * vs) / 2) + 2, ax = Math.ceil(R / S), ay = Math.ceil((R + h * vs + up) / S);
  const G = new GBuf(2 * ax, ay + Math.ceil((R + 2) / S));
  G.ax = ax; G.ay = ay; if (S > 1) G.ap = S;
  const c = Math.cos(heading), s = Math.sin(heading), dither = opt.dither ?? 0.5, fo = opt.flag || 0, brk = 5 + (S - 1) * 2;
  const depth = new Float32Array(G.w * G.h).fill(-1e9), sh0 = { w, d };
  for (let py = 0; py < G.h; py++) for (let px = 0; px < G.w; px++) {
    const X = (px - ax) * S + 0.5, sy = (py - ay) * S + 0.5;
    for (let Z = h - 1; Z >= 0; Z--) {
      // (a model at half resolution, vs 2: its layers and cells 2 world px apart - the ray in model voxels)
      const zw = (Z + 0.5) * vs;
      let Y = sy + zw, lift = 0;
      if (kk) { const u = (c * X + s * (sy + zw) - s * kk * p0) / (1 - s * kk); lift = kk * (u - p0); Y += lift; }   // (tilted: where along it the ray meets this layer, and how high that is)
      const mx = (c * X + s * Y) * iv + w / 2, my = (-s * X + c * Y) * iv + d / 2;
      if (mx < 0 || my < 0 || mx >= w || my >= d) continue;
      const vi = Z * wd + (my | 0) * w + (mx | 0), mt = v[vi];
      if (!mt) continue;
      const M = mats[mt];
      let nx = N[vi * 3] / 127, ny = N[vi * 3 + 1] / 127, nz = N[vi * 3 + 2] / 127;
      if (!nx && !ny && !nz) nz = 1;
      if (kk) { const tx = nx - kk * nz; nz += kk * nx; nx = tx; }   // (the faces tilt with it)
      const ao = AO[vi] / 255;
      let t;
      if (M.paint) t = Math.round(M.k + (nz >= 0.5 ? 0.55 : (ao - 0.75) * 1.1) + (nz > 0.7 ? 0.5 : 0) + SH[vi] / 16 + (nz >= 0.5 ? paintSheen(sh0, mx, my, c, s, sheen) : 0));
      else t = M.k + (ao - 0.75) * 2.2 + (nz > 0.7 ? 0.5 : 0) + SH[vi] / 16;
      t += bayer(px, py) * dither;
      const RM = M.ramp;
      NBUF[0] = c * nx - s * ny; NBUF[1] = s * nx + c * ny; NBUF[2] = nz;
      const zo = (vs > 1 ? zw - 0.5 : Z) + lift;
      G.put(px, py, RM[clampi(Math.round(t), 0, RM.length - 1)], NBUF, zo, M.emi, M.flag | fo);
      depth[py * G.w + px] = Y + zo;
      break;
    }
  }
  // dark lines along depth breaks and the outline, as in Vox.render
  for (let py = 1; py < G.h; py++) for (let px = 1; px < G.w - 1; px++) {
    const i = py * G.w + px, j = i * 4;
    if (!G.col[j + 3]) continue;
    const me = depth[i], up = depth[i - G.w], lf = depth[i - 1], rt = depth[i + 1];
    if ((up > -1e8 && up - me > brk) || (lf > -1e8 && lf - me > brk) || (rt > -1e8 && rt - me > brk)) { G.col[j] *= 0.62; G.col[j + 1] *= 0.6; G.col[j + 2] = G.col[j + 2] * 0.66 + 8; }
  }
  G.outline(0.42, true);
  return G;
}
// the art pixel the voxel things (vehicles, trains, animals, crates, bags, rockets) are drawn at: 1 world px, or
// the live game's 2 (worker.js sets it; the preview tools draw full size unless they ask)
let ART_PX = 1;
export function setArtPx(k) { ART_PX = k === 2 ? 2 : 1; }
export const artPx = () => ART_PX;
// model caches: vehicles by bytes (a compact sedan ~1.3 MB, a bus ~5 MB), trains by count
let MODEL_MB = 48;
const MODELS = new LRU(64, MODEL_MB * 1e6);
// lowMem (consoles, ?lowmem): a smaller model cache
export function setActorBudget(o = {}) {
  if (o.modelMB) { MODEL_MB = o.modelMB; MODELS.max = MODEL_MB * 1e6; } else if (o.lowMem) { MODELS.max = 16e6; }
  // (the animals' and the trains' models, caches of their own: 35 MB full - 12-30)
  if (o.lowMem || (o.modelMB && o.modelMB <= 12)) { ANIMAL_MODELS.max = 10e6; TRAIN_MODELS.max = 14e6; }
}
const wrapHi = (hi, N) => ((Math.round(hi) % N) + N) % N;

// ---- vehicles ---------------------------------------------------------------------------------------
export const VARIANTS = 8;
// civilian bodies take the spawn paint; liveried models keep their livery unless resprayed (tn >= 0);
// work trucks take a cab colour from a short fleet list
const CIVIL = new Set(['compact', 'sedan', 'sports', 'pickup', 'van', 'bike', 'speedboat', 'dinghy', 'jetski', 'suv', 'foodtruck', ...PEDAL, ...[...MOTO].filter((t) => t !== 'policebike' && t !== 'ratbike')]);
const WORK = new Set(['flatbed', 'boxtruck', 'dumptruck', 'mixer', 'tanker', 'garbage', 'towtruck']);
const CABS = ['#e6e2d8', '#e6e2d8', '#c0402c', '#2f5a9a', '#e0b030', '#3f7a46', '#e6e2d8', '#8a8e96', '#e6e2d8', '#2c2e36'];
export const vehDef = (d) => VEHICLE_BY_INDEX[d && d.m] || VEHICLE_BY_INDEX[1];
// the art2 model for a game model (every game model has its own art2 model of the same id)
export const vehType = (d) => {
  if (d && d.tt) { if (!VEHICLE_DIMS.tankturret) loadFleet(); return 'tankturret'; }
  const D = vehDef(d);
  if (VEHICLE_DIMS[D.id]) return D.id;
  if (D.look && VEHICLE_DIMS[D.look]) return D.look;   // (drawn as another model: the starter car as the Hatchback - shared/vehicles.js)
  loadFleet();
  return D.kind === 'boat' ? 'speedboat' : 'sedan';   // (until the fleet's in: a stand-in, keyed as itself)
};   // (tt: a tank's turret, drawn on its own - H58)
// st from the wire flags (shared/constants.js VF): the host may also pass its own object
// dmg: the damage stage 0-4 (task #402: scuffed, dented, crumpled, the engine dead - a door hanging; the burnt shell is
// the wreck) from the server's damage word dw (a vehicle record's parent field: shared/vehicles.js packVehDamage), with
// zones (the sides it was hit on), holes (bullet holes), off (parts gone or hanging) and cut (cut in two by a plasma
// blade: where along it). Without a word: the SMOKE flag is a crumpled front, hp (0..1) below 60% a dented one.
export function vehState(flags, sirenPhase = 1, hp = 1, dw = 0) {
  const D = unpackVehDamage(dw >>> 0);
  const dmg = D.stage ? Math.min(4, D.stage) : flags & 64 ? 3 : hp < 0.6 ? 2 : 0;
  return { lights: !!(flags & 1), siren: flags & (2 | 16384) ? sirenPhase : 0, brake: !!(flags & 4), rev: !!(flags & 8), wreck: !!(flags & 16), burn: !!(flags & 32), dmg, zones: D.zones, holes: D.holes, off: D.off, cut: D.cut, bloody: !!(flags & 512), tip: !!(flags & 4096) };   // (FLAT on a shopping cart: tipped over - server vehicles.js cartCrash)
}
// tow: on a tow truck's hook (the wire's extra byte: server tow.js) - 1 / 2 its nose up (half way, still being winched up /
// right up), -1 / -2 its tail up; the model's the same, it's drawn tilted (renderCompact opt.lift)
// (holes in steps of 0-3 and the zones only where they show: a few damage looks per model, cached like the other states)
function normSt(st = {}, t = '') {
  const s = { tip: t === 'cart' && !!st.tip, wreck: !!st.wreck, burn: !!st.burn, lights: !!st.lights, siren: st.siren === true ? 3 : st.siren | 0, brake: !!st.brake, rev: !!st.rev, bloody: !!st.bloody, dmg: st.dmg === true ? 3 : Math.max(0, Math.min(4, st.dmg | 0)), tow: Math.max(-2, Math.min(2, st.tow | 0)),
    zones: (st.zones | 0) & 15, holes: Math.min(3, Math.ceil((st.holes | 0) / 2)), off: (st.off | 0) & 63, cut: (st.cut | 0) & 255, half: st.half === 'a' || st.half === 'b' ? st.half : '', reel: t === 'combine' ? ((st.reel | 0) % 3 + 3) % 3 : t === 'forklift' ? (st.reel | 0) & 3 : 0 };
  if (!s.dmg) { s.zones = 0; s.off = 0; }
  if (s.dmg && !s.zones) s.zones = 1;
  if (!s.cut) s.half = '';
  if (s.wreck || s.burn) { s.lights = false; s.siren = 0; s.brake = false; s.rev = false; s.bloody = false; s.reel = 0; }
  if (s.wreck) { s.dmg = 0; s.zones = 0; s.holes = 0; s.off = 0; }   // (the burnt shell)
  return s;
}
// the tow truck's wheel lift: px the hooked end rises for every px along the body (right up; half that being winched up)
export const TOW_TILT = 0.11;
// st.tow from a vehicle's wire record (main.js keeps the extra byte: bits 0-1 the end up - 1 nose, 2 tail - bit 2 being winched)
export const towOf = (extra) => { const e = (extra | 0) & 3; return !e ? 0 : (e === 2 ? -1 : 1) * ((extra & 4) ? 1 : 2); };
const stKey = (s) => (s.tip ? 'P' : '') + (s.wreck ? 'W' : '') + (s.burn ? 'B' : '') + (s.lights ? 'L' : '') + (s.siren ? 'S' + s.siren : '') + (s.brake ? 'K' : '') + (s.rev ? 'R' : '') + (s.bloody ? 'X' : '') + (s.dmg ? 'D' + s.dmg + 'z' + s.zones + 'o' + s.off : '') + (s.holes ? 'H' + s.holes : '') + (s.half ? 'C' + s.cut + s.half : '') + (s.reel ? 'r' + s.reel : '') || '-';   // (reel: a combine's reel turning - a third of a bat a step)
// (a Master's finish: the tint 100 + its number, shared/rules-looks.js - built in the finish's own base paint, the finish
// put over it as it turns by art2/looks.js, which a worker loads the first time one is wanted: useLooks)
let LK = null;
export const useLooks = (m) => { LK = m; };
const tintPaint = (t) => carPaint(t > 100 ? ['#dca52b', '#c3c9df', '#8c1d2b', '#aab4c0'][t - 101] : PAINTS[t]);
function vehLook(d) {
  const t = vehType(d), tn = d.tn ?? -1, p = (((d.p ?? 0) % PAINTS.length) + PAINTS.length) % PAINTS.length;
  if (CIVIL.has(t) || CIVIL_X.has(t)) return { t, paint: tn >= 0 ? tintPaint(tn) : carPaint(PAINTS[p]), worn: vehDef(d).worn ? 1 : 0 };   // (worn: the starter cars - shared/vehicles.js)
  if (WORK.has(t)) return { t, cab: tn >= 0 ? tintPaint(tn) : p % 5 < 2 ? undefined : CABS[p % CABS.length] };   // 2 in 5 keep the model's own cab
  if (t === 'limo' && tn < 0) return (d.vr ?? 0) % 3 ? { t } : { t, paint: '#e8e6e0' };   // (a stretch: black, one in three white - never the spawn's paint)
  if (t === 'bus' && tn < 0) return { t, band: carPaint(PAINTS[p]), num: lineNo(d.vr ?? 0) };   // a bus wears its line's colour in a band (server transit.js)
  return tn >= 0 ? { t, paint: tintPaint(tn) } : { t };
}
// WRECK + BURN: the fresh wreck still burning (charred, embers glowing; the host adds the fire); WRECK: the
// burnt-out shell (a bicycle just buckles); BURN alone: on fire before it blows (hp < 15%)
// (the dents, parts and holes: o.damage - art2/vehicles.js applyDamage; a half of one cut in two: o.half)
const modelState = (t, s) => (s.wreck ? (PEDAL.has(t) ? 'wrecked' : s.burn ? 'smoulder' : 'burnt') : s.tip ? 'tipped' : s.burn ? 'burning' : 'clean');
export function vehicleKey(d, st, hi = 0, N = 32) {
  const k = vehLook(d), s = normSt(st, k.t);
  return `v|${k.t}${k.worn ? '~' : ''}${k.num ? '#' + k.num : ''}|${k.paint || k.cab || k.band || 'L'}|${(((d.vr ?? 0) % VARIANTS) + VARIANTS) % VARIANTS}|${stKey(s)}|${wrapHi(hi, N)}|${N}${s.tow ? '|T' + s.tow : ''}`;
}
// The biggest models are kept at half resolution in the live game, 2 world px a voxel - what it draws them at anyway
// (ART_PX 2). The car ferry at full size: 52 MB packed (a phone worker keeps 20 MB of models), ~150 MB while its normals
// are worked out, a second to build; halved, 6.5 MB.
const COARSE = { ferry: 2, waterbus: 2 };
// A vehicle with other lamps lit - its lights, its brakes, its reversing lamps, a siren's phase - is the same model with
// other glows: the lamps are materials, and only their glow changes. So a model wanted in a lamp state while another of
// its lamp states is kept takes that one's voxels, normals and baked shade as they are, and only its materials are made
// (vehicles.js vehicleModel matsOnly): a few ms, not the 50-200 of a build (12-05: 31 of a drive's 70 models - every
// car that braked). test/vehiclelamps.test.js: every model.
const SHAPES = new Map();   // a model's key without its lamps -> the key of the latest one kept with them
const noLamps = (s) => ({ ...s, lights: false, siren: 0, brake: false, rev: false });
const q0 = (t) => (ART_PX > 1 ? COARSE[t] : 0);
function vehModel(d, s) {
  const k = vehLook(d), vr = (((d.vr ?? 0) % VARIANTS) + VARIANTS) % VARIANTS, pre = `${k.t}${k.worn ? '~' : ''}${k.num ? '#' + k.num : ''}|${k.paint || k.cab || k.band || 'L'}|${vr}|`, key = pre + stKey(s);
  return MODELS.get(key, () => {
    const o = { paint: k.paint, cab: k.cab, band: k.band, worn: k.worn, num: k.num, variant: vr, lights: s.lights ? 1 : 0, brake: s.brake, reverse: s.rev, siren: s.siren || false, bloody: s.bloody, state: modelState(k.t, s), reel: s.reel,
      damage: s.dmg || s.holes ? { stage: s.dmg, zones: s.zones, holes: s.holes * 2, off: s.off } : null, half: s.half || null, cut: s.cut, cool: s.wreck };
    // (only an undamaged vehicle's: damage, fire and blood make their materials from the voxels they find)
    const plain = !q0(k.t) && !s.dmg && !s.holes && !s.wreck && !s.burn && !s.bloody && !s.half && !s.tip;
    const q = q0(k.t), shape = pre + stKey(noLamps(s)), sib = plain && SHAPES.get(shape), C0 = sib && sib !== key ? MODELS.m.get(sib) : null;
    if (plain) { if (SHAPES.size > 600) SHAPES.clear(); SHAPES.set(shape, key); }
    if (C0) { try { const mats = compactMats(vehicleModel(k.t, { ...o, matsOnly: true })); if (mats.length === C0.mats.length) return { ...C0, mats }; } catch { /* built in full, below */ } }
    return compactVox(q ? halveVox(vehicleModel(k.t, { ...o, dry: true }), q) : vehicleModel(k.t, { ...o, room: 1 }));
  });
}
// (for the test: a vehicle's packed model, by its state)
export const vehModelOf = (d, st) => vehModel(d, normSt(st, vehType(d)));
// the vehicle sprite at heading index hi of N (angle hi * 2pi / N, 0 east, + toward south); anchor = the
// vehicle's centre on the ground
export function vehicleSprite(d, st, hi = 0, N = 32) {
  const s = normSt(st, vehType(d)), C = vehModel(d, s), a = wrapHi(hi, N) * TAU / N;
  const draw = (M) => trimSprite(renderCompact(M, a, { dither: 0.35, px: ART_PX, lift: s.tow ? Math.sign(s.tow) * TOW_TILT * (Math.abs(s.tow) === 2 ? 1 : 0.5) : 0 }));
  return LK && d.tn > 100 ? LK.car(C, a, d.tn, draw) : draw(C);
}
// lamp and fitting positions in local coordinates at heading 0 (+x forward, +y right, z up, origin the
// centre on the ground): head / tail / brake / rev lamps [[x, y, z]], siren [[x, y, z, colour]] (0 red,
// 1 blue, 2 amber; phase 1 lights the red side, phase 2 the blue side), seat [x, y, z] (where a rider's
// hips go on bikes, jet skis and boats; the driver's seat in cars), exhaust, fire [[x, y, z]] (where the
// flames go when it burns), wake [x, y] (boats), bed (cargo floor height), L, W, H (art size), kind
const LIGHTS = new Map();
// a vehicle's length (px) for the page's lights: its dimensions' - its model's (test/art2.test.js) - without building the
// model there (vehicleLights does: 30-70 ms a kind, 11-06)
export function vehicleLength(d) { const D = VEHICLE_DIMS[vehType(d)]; return D ? D[0] : null; }
export function vehicleLights(d) {
  const t = vehType(d);
  let r = LIGHTS.get(t);
  if (r) return r;
  const A = vehicleAnchors(t), hx = A.L / 2, hy = A.W / 2;
  const loc = (p) => (p ? [p[0] - hx, p[1] - hy, p[2], ...p.slice(3)] : null);
  r = { L: A.L, W: A.W, H: A.H, kind: vehDef(d).kind, head: A.head.map(loc), tail: A.tail.map(loc), brake: A.tail.map(loc), rev: A.rev.map(loc), siren: A.siren.map(loc),
    seat: loc(A.seat), exhaust: loc(A.exhaust), fire: A.fire.map(loc), wake: A.wake ? [A.wake[0] - hx, A.wake[1] - hy] : null, bed: A.bed };
  LIGHTS.set(t, r);
  return r;
}

// ---- animals ------------------------------------------------------------------------------------------
// Pets and wild animals arrive as d.ar = 'pet:<kind>' (':y' young, ':L' a legend): server/systems/pets.js, wildlife.js.
// Poses and frames: idle 4, walk 4, run 4, sit 2, lie 2, graze 2, stalk 4, alert 1, rear 2, swim 2, float 2, climb 2,
// dead 1; birds peck 2, fly 4, dabble 2. dir8: 0 S, 1 SW ... 7 SE. The upright view: animals.js renderUpright.
const PET_ART = { dog_shepherd: 'shepherd', dog_golden: 'golden', dog_retriever: 'golden', dog_black: 'lab', dog_spaniel: 'spaniel', dog_pup: 'puppy', cat_black: 'catBlack', cat_grey: 'catTabby', cat_ginger: 'catGinger' };
export const ANIMAL_FRAMES = { idle: 4, walk: 4, run: 4, stride: 8, trot: 6, canter: 6, gallop: 6, sit: 2, lie: 2, graze: 2, alert: 1, stalk: 4, rear: 2, swim: 2, float: 2, climb: 2, dead: 1, peck: 2, fly: 4, cutA: 1, cutB: 1, hit: 1, limp: 4, down: 2, fall: 2, drink: 2, wade: 4, wadedrink: 2, strut: 2, swipe: 2, pounce: 2, crouch: 2, dive: 1, eatfish: 2, dabble: 2,
  // Nature-A2, the hunt: a heron's strike, its fish, poised over the water (w...: the same stood in the shallows); a
  // bird of prey soaring, stooping, carrying off its catch, in the water after a fish; a bear's salmon (a fox's mouse)
  // and its grab in the white water
  strike: 1, wstrike: 1, fishbill: 1, wfish: 1, poised: 1, wpoised: 1, wstand: 1, soar: 2, stoop: 1, carryfish: 2, carrygame: 2, plunge: 2, catch: 2, wadecatch: 2, wadeswipe: 2 };   // (strut, swipe: AN2; pounce, crouch: AN4)   // (hit, limp, down, fall: AN7; drink, wade: AN5)
const MOUSERS = new Set(['redfox', 'greyfox', 'coyote']);
const AIRP = new Set(['soar', 'stoop', 'carryfish', 'carrygame']), BIG_FLIERS = new Set(['heron', 'osprey', 'eagle']);   // (a catch in the jaws: a mouse; the others' is a fish)
// the bird poses of the hunt (birds.js birdModel options)
const BIRD_HUNT = { strike: { pose: 'strike' }, wstrike: { pose: 'strike', wade: 1 }, fishbill: { pose: 'fishbill' }, wfish: { pose: 'fishbill', wade: 1 }, poised: { pose: 'poised' }, wpoised: { pose: 'poised', wade: 1 }, wstand: { pose: 'stand', wade: 1 }, stoop: { pose: 'stoop' } };
export function animalKind(kind) {
  let k = String(kind ?? '');
  if (k.startsWith('pet:')) k = k.slice(4);
  const [base, v] = k.split(':');
  if (PET_ART[base]) return PET_ART[base];
  if (!ANIMALS[base] && !BIRDS[base]) return 'golden';
  if (base === 'horse' && v && /^[sc]\d$/.test(v)) return `horse:${v}`;   // (a horse's coat, saddled or not: animals.js - #325)
  return v === 'y' || v === 'L' || (v === 'f' && BIRDS[base]) ? `${base}:${v}` : base;   // (':f' a hen: the quail's plain brown hen)
}
// A ridden horse's gait by its speed (px/s): [pose, from px/s, strides per px] - the walk (four beats), the trot, the
// canter (the horse's own pace: shared/rules.js HORSE.canter of its top speed) and the gallop (spurred) - each kept until
// the speed is a little past the next's (no flicker at the edge); slower than the walk it stands. The legs' cycle runs
// by the ground it covers (host.js _horse): a stride a cycle.
export const HORSE_GAITS = [['stride', 6, 1 / 42], ['trot', 66, 1 / 78], ['canter', 172, 1 / 112], ['gallop', 300, 1 / 150]];
export function horseGait(sp, was = '') {
  const k = HORSE_GAITS.findIndex((q) => q[0] === was);
  let g = -1;
  for (let i = 0; i < HORSE_GAITS.length; i++) if (sp >= HORSE_GAITS[i][1] + (k < i ? 8 : -8)) g = i;   // (8 px/s past an edge to change up, below it to change down)
  return g < 0 ? null : { pose: HORSE_GAITS[g][0], rate: HORSE_GAITS[g][2] };
}
const animPose = (pose) => (ANIMAL_FRAMES[pose] ? pose : pose === 'move' ? 'walk' : 'idle');
const wrap8 = (d) => ((Math.round(d) % 8) + 8) % 8;
export function animalKey(kind, pose = 'idle', dir8 = 0, frame = 0) {
  const k = animalKind(kind), p = animPose(pose), n = ANIMAL_FRAMES[p];
  return `a|${k}|${p}|${wrap8(dir8)}|${(((frame | 0) % n) + n) % n}`;
}
export const isBird = (kind) => !!BIRDS[animalKind(kind).split(':')[0]];
// animal models stay full Vox (renderUpright reads them): ~17 bytes a voxel, a dog ~1.4 MB, a cow ~7 MB
const ANIMAL_MODELS = new LRU(24, 16e6);
export function animalSprite(kind, pose = 'idle', dir8 = 0, frame = 0) {
  const k = animalKind(kind), p = animPose(pose), n = ANIMAL_FRAMES[p], f = (((frame | 0) % n) + n) % n;
  const bird = !!BIRDS[k.split(':')[0]];
  let o;
  if (bird && BIRD_HUNT[p]) o = BIRD_HUNT[p];
  else if (bird && (p === 'soar' || p === 'carryfish' || p === 'carrygame' || p === 'plunge' || p === 'stalk' || p === 'wade')) o = p === 'stalk' ? { pose: 'stalk', gait: 'walk', phase: f / n } : p === 'wade' ? { gait: 'walk', phase: f / n, wade: 1 } : { pose: p === 'plunge' ? 'plunge' : 'soar', phase: f / n, carry: p === 'carryfish' ? 'fish' : p === 'carrygame' ? 'game' : null };
  else if (bird) o = p === 'walk' ? { phase: f / n, gait: 'walk' } : p === 'run' ? { phase: f / n, gait: 'run' } : p === 'fly' ? { pose: 'fly', phase: f / n } : p === 'graze' || p === 'peck' ? { pose: 'peck' } : p === 'swim' || p === 'float' ? { pose: 'swim' } : p === 'dead' || p === 'lie' || p === 'down' || p === 'fall' ? { pose: 'dead' } : p === 'alert' || p === 'hit' ? { pose: 'alert' } : p === 'limp' ? { phase: f / n, gait: 'walk' } : p === 'strut' ? { pose: 'strut', phase: f / n } : p === 'dive' ? { pose: 'swim' } : p === 'eatfish' ? { pose: 'peck' } : p === 'pounce' ? { phase: f / n, gait: 'run' } : p === 'drink' || p === 'wadedrink' ? { pose: 'peck' } : p === 'dabble' ? { pose: 'dabble', phase: f / n } : { pose: 'stand' };
  else o = p === 'walk' ? { phase: f / n, wag: f / n } : p === 'run' ? { phase: f / n, gait: 'run', pant: 1 } : p === 'sit' ? { pose: 'sit', wag: f * 0.25, pant: 1 }
    : p === 'lie' ? { pose: 'lie', wag: f * 0.2 } : p === 'graze' || p === 'peck' ? { pose: 'graze', wag: f * 0.25 } : p === 'stalk' ? { pose: 'stalk', phase: f / n }
      : p === 'alert' ? { pose: 'alert' } : p === 'rear' ? { pose: 'rear', wag: f * 0.3 } : p === 'swim' ? { pose: 'swim', phase: f / n } : p === 'float' ? { pose: 'float' }
        : p === 'climb' ? { pose: 'climb' } : p === 'dead' ? { pose: 'dead' } : p === 'fly' ? { gait: 'run', phase: f / n }
          : p === 'hit' ? { pose: 'hit' } : p === 'limp' ? { pose: 'limp', phase: f / n } : p === 'down' ? { pose: 'down', wag: f * 0.2 } : p === 'fall' ? { pose: 'fall', phase: f / n } : p === 'drink' ? { pose: 'drink', wag: f * 0.25 } : p === 'wade' ? { pose: 'wade', phase: f / n } : p === 'wadedrink' ? { pose: 'wadedrink', wag: f * 0.25 } : p === 'swipe' ? { pose: 'swipe', phase: f / n } : p === 'pounce' ? { pose: 'pounce', phase: f / n } : p === 'dive' ? { pose: 'dive' } : p === 'eatfish' ? { pose: 'eatfish', wag: f } : p === 'crouch' ? { pose: 'stalk', wag: f * 0.4 }
            : p === 'catch' || p === 'wadecatch' ? { pose: p, prey: MOUSERS.has(k.split(':')[0]) ? 'mouse' : 'fish', wag: f } : p === 'wadeswipe' ? { pose: 'wadeswipe', phase: f / n } : { wag: f * 0.22, pant: f >> 1 };
  // (cut in two by the plasma blade: the dead body's two halves, the edges seared)
  const cut = p === 'cutA' || p === 'cutB';
  if (cut) o = { pose: 'dead' };
  const mk = cut ? 'dead' : p;
  const hm = !bird && ART.horseModel && k.split(':')[0] === 'horse';   // (a horse: its own model, client/art2/horse.js)
  const m = ANIMAL_MODELS.get(`${k}|${mk}|${p === mk ? f : 0}`, () => { const mm = hm ? ART.horseModel(k, mk, p === mk ? f : 0, p === mk ? n : 1) : bird ? birdModel(k, o) : animalModel(k, o); mm.bytes = mm.w * mm.d * mm.h * 17; return mm; });
  // (a bird of prey up in the air, a heron in flight: seen more from above - the wings' full spread - than the people's
  // and the animals' character view on the ground)
  const air = bird && (AIRP.has(p) || (p === 'fly' && BIG_FLIERS.has(k.split(':')[0])));
  const G = trimSprite(renderUpright(m, Math.PI / 2 + wrap8(dir8) * Math.PI / 4, { px: ART_PX, ...(air ? { fy: 0.72 } : null) }));
  return cut ? cutGBuf(G, p === 'cutA' ? 'a' : 'b', 6) : G;
}

// ---- small objects --------------------------------------------------------------------------------------
// Crates (tier 1 wood, 2 steel, 3 iron vault, 4 carbon-gold, or the 'Produce Box', 'Explosives'), bags (0 dropped cash,
// 1 canvas duffel, 2 tactical backpack, 3 security case, 4 gold lockbox; 5-9 a dropped backpack, Common to
// Legendary), balls, rockets: small voxel
// models drawn in the world projection like the vehicles they ride on, at heading hi of N.
const RP = (h, n = 6, k) => ramp(h, n, k);
function objModel(w, d, h) { const m = new Vox(w, d, h); m.smooth = 1; return m; }
function crateModel(tier, label) {
  if (label === 'Firewood') {   // split logs stacked three and two, pale cut ends, roped round (server felling.js)
    const m = objModel(26, 22, 16), bark = m.mat({ ramp: RP('#5a3a22'), k: 3, shade: (x, y, z) => (hash(x >> 1, (y + z) | 0, 9) - 0.5) * 0.9 }), end = m.mat({ ramp: RP('#d0a066', 5, 3), k: 3 }), pith = m.mat({ ramp: RP('#9a6a3a'), k: 2 }), rope = m.mat({ ramp: RP('#c8b07a'), k: 3 });
    for (const [y, z] of [[5, 3.6], [11, 3.6], [17, 3.6], [8, 9.6], [14, 9.6]]) { m.cyl('x', 0, y, z, 3.4, 2, 24, bark); for (const x of [2, 23]) m.cyl('x', 0, y, z, 3.1, x, x + 1, end, 1.3, pith); }
    for (const x of [8, 16]) { m.box(x, 1, 0, x + 2, 2.2, 8, rope); m.box(x, 19.8, 0, x + 2, 21, 8, rope); m.box(x, 4, 12, x + 2, 18, 13.6, rope); }
    return m;
  }
  if (label === 'Pallet') {   // batch 8's work (server forklift.js, fishboat.js, rangerjob.js): a pallet of wrapped cartons
    const m = objModel(26, 24, 15), wood = m.mat({ ramp: RP('#b89060'), k: 3, shade: (x) => ((x | 0) % 5 === 0 ? -0.7 : 0) }), card = m.mat({ ramp: RP('#c09a64'), k: 3, shade: (x, y, z) => ((y | 0) % 11 === 0 || (z | 0) % 6 === 0 ? -0.9 : 0) }), tape = m.mat({ ramp: RP('#e8dcc0', 5, 3), k: 3 });
    m.fill((x, y, z) => (z < 1 ? ((y | 0) % 8 < 3 ? wood : -1) : z < 2.4 ? (x < 3 || x > 23 || Math.abs(x - 13) < 1.5 ? wood : -1) : z < 3.4 ? ((y | 0) % 4 < 3 ? wood : -1) : x > 1.5 && x < 24.5 && y > 1.5 && y < 22.5 ? (Math.abs(x - 13) < 0.8 && z > 13 ? tape : card) : -1));
    return m;
  }
  if (label === 'Fish Box') {   // a blue fish tray heaped with the catch on ice
    const m = objModel(24, 18, 11), blue = m.mat({ ramp: RP('#2a6ab0'), k: 3 }), ice = m.mat({ ramp: RP('#e4f0f4', 5, 3), k: 3 }), fish = m.mat({ ramp: RP('#a8b8c4', 6, 3), k: 3, shade: (x, y) => ((x + y * 2) % 7 < 1 ? -1.2 : 0.4) });
    m.fill((x, y, z) => { const e = Math.min(x - 1, 23 - x, y - 1, 17 - y); if (e < 0) return -1; if (e < 1.4 || z < 1.2) return blue; return z < 7 ? ice : z < 9.5 && (hash(x >> 1, y >> 1, 4) > 0.3) ? fish : -1; });
    return m;
  }
  if (label === 'Litter') {   // a burst bin bag, a can and a crushed cup
    const m = objModel(16, 14, 8), bag = m.mat({ ramp: RP('#2a2c30'), k: 2.4 }), can = m.mat({ ramp: RP('#c83030', 5, 3), k: 3 }), cup = m.mat({ ramp: RP('#f0ece0', 5, 3), k: 3 });
    m.ell(6, 7, 3.4, 5, 4.4, 3.4, bag); m.cyl('x', 0, 11, 1.4, 1.4, 10, 14.5, can); m.box(11, 1.5, 0, 14, 4.5, 2.4, cup);
    return m;
  }
  if (label === 'Produce Box') {
    const m = objModel(24, 20, 14), wood = m.mat({ ramp: RP('#b08048'), k: 3, shade: (x) => ((x | 0) % 7 === 0 ? -0.8 : 0) }), dark = m.mat({ ramp: RP('#6a4a2c'), k: 2 });
    const fruit = ['#c8302c', '#e88a2a', '#5e9a34', '#e8c840', '#a82848'].map((c) => m.mat({ ramp: RP(c, 5, 2), k: 2.6 }));
    m.fill((x, y, z) => { const e = Math.min(x - 2, 22 - x, y - 2, 18 - y); if (e < 0) return -1; if (e < 1.5) return z % 4 === 3 && x > 4 && x < 20 && y > 4 && y < 16 ? dark : wood; return z < 2 ? dark : -1; }, 0, 0, 0, 24, 20, 10);
    for (let i = 0; i < 26; i++) { const x = 5 + hash(i, 1, 7) * 14, y = 5 + hash(i, 2, 7) * 10, z = 6 + hash(i, 3, 7) * 3, r = 2 + hash(i, 4, 7) * 1.3; m.ell(x, y, z, r, r, r * 0.9, fruit[Math.floor(hash(i, 5, 7) * fruit.length)]); }
    m.fill(() => 0, 0, 0, 12, 24, 20, 14);
    return m;
  }
  if (label === 'Explosives') {
    // a crate of explosives (task #398): red-painted planks on dark battens, a black-and-yellow hazard band round the
    // top, an orange diamond with a black burst on the lid and on each long side
    const m = objModel(24, 20, 16), x0 = 2, x1 = 22, y0 = 2, y1 = 18, H = 13;
    const red = m.mat({ ramp: RP('#b8341e'), k: 3, shade: (x, y, z) => ((z | 0) % 4 === 0 ? -0.6 : (hash(x >> 2, y >> 2, 3) - 0.5) * 0.5) });
    const dark = m.mat({ ramp: RP('#5a1c12'), k: 2 }), yel = m.mat({ ramp: RP('#e8c020', 5, 3), k: 3 }), blk = m.mat({ ramp: RP('#1c1a18'), k: 1.5 }), org = m.mat({ ramp: RP('#f07818', 5, 3), k: 3 });
    m.fill((x, y, z) => {
      const ex = Math.min(x - x0, x1 - x), ey = Math.min(y - y0, y1 - y), ez = Math.min(z, H - z);
      if (ex < 0 || ey < 0 || ez < 0) return -1;
      if ((ex < 1.6) + (ey < 1.6) + (ez < 1.6) >= 2) return dark;
      const dl = Math.abs(x - 12) + Math.abs(y - 10), ds = Math.abs(x - 12) + Math.abs(z - 6.5);
      if (ez < 1 && z > H / 2 && dl < 6) return dl < 2.2 ? blk : org;
      if (ey < 1 && ds < 4.6) return ds < 1.7 ? blk : org;
      if (z > H - 4 && (ex < 1 || ey < 1)) return ((x + y + z) | 0) % 4 < 2 ? yel : blk;
      return red;
    });
    return m;
  }
  const t = Math.max(1, Math.min(4, tier | 0));
  if (t === 4) {
    // carbon-gold: a flat hard case in woven carbon, gold edges and corner caps, a gold latch (faint glow)
    const m = objModel(26, 22, 16);
    const carbon = m.mat({ ramp: RP('#2a2a32', 5, 2), k: 2, shade: (x, y, z) => (((x >> 1) + (y >> 1) + (z >> 1)) & 1 ? -0.7 : 0.5) });
    const gold = m.mat({ ramp: RP('#e0b040', 6, 3), k: 3, emi: [255, 214, 120, 60] }), goldD = m.mat({ ramp: RP('#b88a28', 5, 2), k: 2 });
    m.fill((x, y, z) => { const ex = Math.min(x - 2, 24 - x), ey = Math.min(y - 2, 20 - y), ez = Math.min(z, 13 - z); if (ex < 0 || ey < 0 || ez < 0) return -1; const edges = (ex < 1.2) + (ey < 1.2) + (ez < 1.2); return edges >= 2 ? gold : (ex < 3 && ey < 3) ? goldD : carbon; }, 0, 0, 0, 26, 22, 13);
    m.box(10, 19, 5, 16, 21, 9, gold); m.box(11, 21, 6, 15, 22, 8, goldD);
    return m;
  }
  const m = objModel(26, 26, 20), x0 = 3, x1 = 23, y0 = 3, y1 = 23, H = t === 1 ? 18 : 17;
  if (t === 1) {
    // wood: planks with seams, edge battens and a diagonal brace on every side, rope handles
    const plank = m.mat({ ramp: RP('#b0804a'), k: 3, shade: (x, y, z) => (hash(x >> 2, (y >> 2) + (z | 0) * 3, 5) - 0.5) * 0.8 }), batten = m.mat({ ramp: RP('#8a5c34'), k: 3 }), seam = m.mat({ ramp: RP('#5a3a22'), k: 2 }), rope = m.mat({ ramp: RP('#c8a874'), k: 3, shade: (x, y, z) => (((x + z) | 0) % 2 ? -0.6 : 0.3) });
    m.fill((x, y, z) => {
      const ex = Math.min(x - x0, x1 - x), ey = Math.min(y - y0, y1 - y), ez = Math.min(z, H - z);
      if (ex < 0 || ey < 0 || ez < 0) return -1;
      if ((ex < 2) + (ey < 2) + (ez < 2) >= 2) return batten;
      if (ey < 1) return Math.abs((x - x0) - z * (x1 - x0) / H) < 1.7 ? batten : (z | 0) % 5 === 0 ? seam : plank;
      if (ex < 1) return Math.abs((y - y0) - z * (y1 - y0) / H) < 1.7 ? batten : (z | 0) % 5 === 0 ? seam : plank;
      if (ez < 1 && z > H / 2) return (y | 0) % 5 === 0 ? seam : plank;
      return plank;
    });
    for (const [ya, yb] of [[1, 3], [23, 25]]) { m.box(9, ya, 9, 10, yb, 13, rope); m.box(16, ya, 9, 17, yb, 13, rope); m.box(9, ya === 1 ? 1 : 24, 12, 17, ya === 1 ? 2 : 25, 13, rope); }
    return m;
  }
  // steel (2) and iron vault (3): a metal box with framed edges, a handle slot or latches, rivets
  const body = t === 2 ? m.mat({ ramp: RP('#9aa4ae', 6, 3), k: 3, shade: (x, y, z) => ((x | 0) % 6 === 0 || (y | 0) % 6 === 0 ? -0.4 : 0) }) : m.mat({ ramp: RP('#5e6e3e'), k: 3 });
  const frame = t === 2 ? m.mat({ ramp: RP('#5a626c'), k: 2.6 }) : m.mat({ ramp: RP('#3e4a28'), k: 2.6 }), dark = m.mat({ ramp: RP('#26282e'), k: 1.5 }), rivet = m.mat({ ramp: MAT.chrome, k: 3 });
  const stencil = m.mat({ ramp: RP('#c8c090', 5, 2), k: 3 });
  m.fill((x, y, z) => {
    const ex = Math.min(x - x0, x1 - x), ey = Math.min(y - y0, y1 - y), ez = Math.min(z, H - z);
    if (ex < 0 || ey < 0 || ez < 0) return -1;
    const edges = (ex < 1.6) + (ey < 1.6) + (ez < 1.6);
    if (edges >= 2) return ex < 3 && ey < 3 && (ez < 3) ? rivet : frame;
    if (t === 3 && ez < 1 && z > H / 2 && Math.abs(y - 13) > 3 && (x | 0) % 9 === 4) return frame;
    return body;
  });
  for (const [ya, yb] of [[y0, y0 + 1], [y1 - 1, y1]]) {
    if (t === 2) m.fill((x, y, z) => (Math.abs(x - 13) < 3.5 && Math.abs(z - 11) < 1.2 ? dark : -1), 0, ya, 0, 26, yb, H);
    else { for (const lx of [6, 18]) m.box(lx, ya === y0 ? y0 - 1 : y1 - 1, H - 5, lx + 2, ya === y0 ? y0 + 1 : y1 + 1, H - 2, dark); m.fill((x, y, z) => (x > 7 && x < 19 && Math.abs(z - 6) < 0.7 ? stencil : -1), 0, ya, 0, 26, yb, H); }
  }
  if (t === 3) { for (const hy of [7, 18]) m.box(9, hy, H, 17, hy + 1, H + 1, dark); }
  if (t === 2) m.fill((x, y, z) => ((Math.abs(x - 13) === 6.5 || Math.abs(y - 13) === 6.5) && Math.abs(x - 13) <= 6.5 && Math.abs(y - 13) <= 6.5 ? frame : -1), 0, 0, H - 1, 26, 26, H);
  return m;
}
// Dropped backpacks (bag tiers 5-9 = rarity 1 Common .. 5 Legendary: shared/items.js PACK_TIERS): one upright pack
// that gets richer with the rarity - faded khaki canvas; a green trail pack with a bedroll and a bottle; a black
// tactical pack with webbing and blue piping that glows faintly; an armoured purple pack with glowing seams; the
// black-and-gold legendary pack with gold plates, glowing seams and a bright core. The glow of the rare ones is
// their emissive material here plus a light about them (host.js _lights).
const PACK_LOOK = [null,
  { body: '#a89a74', trim: '#7c6c4a', strap: '#5a4a34', pocket: '#958a66' },
  { body: '#3e6a3a', trim: '#86e070', strap: '#28361f', pocket: '#4b7b44', roll: '#c85a2c', bottle: '#5aa4cc' },
  { body: '#2c3038', trim: '#4aa0ff', strap: '#1b1e25', pocket: '#363b45', web: true, glow: [90, 170, 255, 90] },
  { body: '#2a2034', trim: '#c27aff', strap: '#19131f', pocket: '#3a2c48', plate: '#56446a', web: true, glow: [196, 120, 255, 170] },
  { body: '#2a2219', trim: '#ffc848', strap: '#3a2e1c', pocket: '#33291c', plate: '#dcae3c', glow: [255, 204, 96, 230], core: [255, 244, 200, 255] },
];
function packModel(r) {
  const L = PACK_LOOK[r], m = objModel(24, 20, 28);
  const body = m.mat({ ramp: RP(L.body, 6, 3), k: 3, shade: (x, y, z) => (hash(x | 0, (y | 0) + (z | 0) * 7, 11) > 0.93 ? -0.45 : 0) });
  const pocket = m.mat({ ramp: RP(L.pocket, 6, 3), k: 3 }), strap = m.mat({ ramp: RP(L.strap, 5, 2), k: 2 });
  const trim = m.mat({ ramp: RP(L.trim, 5, 3), k: 3, ...(L.glow ? { emi: L.glow } : null) });
  const metal = m.mat({ ramp: r === 5 ? RP('#f0c860', 6, 3) : MAT.metal, k: 3, ...(r === 5 ? { emi: [255, 214, 130, 70] } : null) });
  const X0 = 5, X1 = 19, Y0 = 6, Y1 = 14, ZT = 21, CX = 12;   // the main bag: 14 wide, 8 deep, 21 high, a domed lid
  const inBag = (x, y, z) => {
    if (x < X0 || x > X1 || y < Y0 || y > Y1 || z > ZT) return false;
    if (z > ZT - 6) { const u = (x - CX) / 7.2, w = (z - (ZT - 6)) / 6.2; if (u * u + w * w > 1) return false; }
    return !(z < 1 && (Math.min(x - X0, X1 - x) < 1 || Math.min(y - Y0, Y1 - y) < 1));
  };
  m.fill((x, y, z) => {
    if (!inBag(x, y, z)) return -1;
    const ex = Math.min(x - X0, X1 - x), ey = Math.min(y - Y0, Y1 - y);
    if (Math.abs(z - (ZT - 6.5)) < 0.6 && ey < 1) return trim;      // the lid's zip all round
    if (ex < 0.8 && ey < 0.8) return trim;                            // piping down the corners
    return body;
  }, 0, 0, 0, 24, 20, 28);
  // the front pocket (+y), its zip along the top; webbing rows on the tactical ones
  m.fill((x, y, z) => {
    const ex = Math.min(x - 7, 17 - x), ez = Math.min(z - 3, 12 - z);
    if (ex < 0 || ez < 0 || (ex < 1 && ez < 1)) return -1;
    if (Math.abs(z - 11.5) < 0.6) return trim;
    if (L.web && (z | 0) % 2 === 0 && z < 10.5 && ex > 0.8) return strap;
    return pocket;
  }, 7, 14, 3, 17, 16, 12);
  // side pockets, the shoulder straps and back panel (-y), a haul loop on top, a compression strap across the front
  m.box(3, 8, 2, 5, 13, 9, pocket); m.box(19, 8, 2, 21, 13, 9, pocket);
  m.box(4, 8, 8, 5, 13, 9, trim); m.box(19, 8, 8, 20, 13, 9, trim);
  for (const sx of [7, 15]) { m.box(sx, 4, 4, sx + 2, 6, 18, strap); m.box(sx, 5, 3, sx + 2, 6, 4, metal); }
  m.box(6, 5, 2, 18, 6, 19, strap);
  m.box(10, 9, ZT - 1, 14, 11, ZT + 1, strap);
  m.box(X0, 14, 13, X1 + 1, 15, 14, strap); m.box(11, 14, 12.5, 13, 16, 14.5, metal);
  if (r === 2) {
    // the trail pack: a bedroll strapped under the lid and a bottle in the side pocket
    const roll = m.mat({ ramp: RP(L.roll, 6, 3), k: 3, shade: (x) => (Math.abs(x - 7.5) < 0.6 || Math.abs(x - 16.5) < 0.6 ? -0.9 : 0) });
    m.cyl('x', 0, 10, ZT + 3.2, 3, 3, 21, roll);
    const bottle = m.mat({ ramp: RP(L.bottle, 5, 3), k: 3, gloss: 0.5 });
    m.cyl('z', 20.5, 10.5, 0, 1.6, 6, 13, bottle); m.cyl('z', 20.5, 10.5, 0, 1, 13, 14, metal);
  }
  if (r >= 4) {
    // armour plates over the front pocket and the sides, edged with the glowing trim
    const plate = m.mat({ ramp: RP(L.plate, 6, 3), k: 3, gloss: r === 5 ? 0.6 : 0.3, ...(r === 5 ? { shade: (x, y, z) => (((x + z) | 0) % 4 === 0 ? -0.6 : 0.15) } : null) });
    m.fill((x, y, z) => { const ex = Math.min(x - 8, 16 - x), ez = Math.min(z - 4, 11 - z); if (ex < 0 || ez < 0) return -1; return ex < 0.9 || ez < 0.9 ? trim : plate; }, 8, 16, 4, 16, 17, 11);
    m.box(2, 9, 3, 3, 12, 8, plate); m.box(21, 9, 3, 22, 12, 8, plate);
    m.fill((x, y, z) => (inBag(x, y, z) && z > ZT - 6 && Math.min(y - Y0, Y1 - y) < 1.5 ? plate : -1), 0, 0, ZT - 6, 24, 20, ZT + 1);   // a plated lid
    m.box(X0 + 1, 7, ZT - 2, X1 - 1, 13, ZT - 1, trim);
    if (r === 4) { m.box(17, 6, ZT - 3, 18, 7, ZT + 5, metal); m.box(16.5, 5.5, ZT + 5, 18.5, 7.5, ZT + 6, trim); }   // a stubby antenna
  }
  if (r === 5) {
    // the legendary core: a bright gem set in the front plate, in a gold ring
    const core = m.mat({ ramp: RP('#fff4d0', 5, 3), k: 4, emi: L.core, flag: F_NOCAST });
    m.cyl('y', 12, 0, 7.5, 2.6, 17, 18, metal); m.cyl('y', 12, 0, 7.5, 1.6, 17, 19, core);
    for (const sx of [7, 15]) m.box(sx, 4, 10, sx + 2, 5, 12, metal);
  }
  return m;
}
function bagModel(tier) {
  if ((tier | 0) > 4) return packModel(Math.min(5, (tier | 0) - 4));
  const t = Math.max(0, Math.min(4, tier | 0));
  if (t === 0) {
    // dropped cash: two banded bricks of notes and a loose note
    const m = objModel(18, 14, 6), note = m.mat({ ramp: RP('#5e9a4a', 5, 2), k: 2.6, shade: (x, y, z) => ((z | 0) % 2 ? -0.5 : 0.2) }), band = m.mat({ ramp: RP('#e8e0c8', 5, 2), k: 3 });
    m.box(2, 2, 0, 13, 7, 2, note); m.box(7, 2, 0, 9, 7, 2, band);
    m.box(4, 6, 2, 15, 11, 4, note); m.box(9, 6, 2, 11, 11, 4, band);
    m.box(12, 1, 0, 17, 4, 1, note);
    return m;
  }
  if (t === 1) {
    // canvas duffel: an olive roll with dark straps, handles and a zip
    const m = objModel(28, 18, 16), canvas = m.mat({ ramp: RP('#6e7040'), k: 3, shade: (x, y, z) => (hash(x | 0, (y | 0) + (z | 0) * 5, 3) > 0.9 ? -0.6 : 0) }), strap = m.mat({ ramp: RP('#3a3a2e'), k: 2 }), zip = m.mat({ ramp: MAT.metalDark, k: 2 });
    m.fill((x, y, z) => { if (x < 2 || x > 26) return -1; const end = Math.min(x - 2, 26 - x), r = 6.2 * (end < 2 ? 0.75 + end * 0.12 : 1); return (y - 9) ** 2 + ((z - 6.2) * 1.1) ** 2 < r * r ? ((x | 0) === 8 || (x | 0) === 19 ? strap : end < 1 ? strap : canvas) : -1; });
    m.box(4, 8.5, 12, 24, 9.5, 13, zip);
    for (const hx of [10, 17]) m.box(hx, 7, 12, hx + 1, 11, 15, strap); m.box(10, 7, 14, 18, 8, 15, strap); m.box(10, 10, 14, 18, 11, 15, strap);
    return m;
  }
  if (t === 2) {
    // tactical backpack: a dark upright pack, a front pocket with webbing, a top handle
    const m = objModel(18, 16, 20), pack = m.mat({ ramp: RP('#30323a'), k: 3 }), web = m.mat({ ramp: RP('#1e2026'), k: 2 }), buckle = m.mat({ ramp: MAT.metal, k: 3 });
    m.fill((x, y, z) => { const ex = Math.min(x - 3, 15 - x), ey = Math.min(y - 3, 12 - y), ez = Math.min(z, 16 - z); if (ex < 0 || ey < 0 || ez < 0) return -1; if (ez < 2 && ex < 2 && ey < 2 && (ez + ex + ey) < 2.5) return -1; return pack; });
    m.fill((x, y, z) => (x > 4.5 && x < 13.5 && z > 3 && z < 11 ? ((z | 0) % 3 === 0 ? web : pack) : -1), 0, 12, 0, 18, 14, 16);
    m.box(5, 13, 9, 7, 14, 11, buckle); m.box(11, 13, 9, 13, 14, 11, buckle);
    m.box(7, 7, 16, 11, 8, 18, web);
    return m;
  }
  if (t === 3) {
    // security case: a black ribbed hard case, silver latches, a handle on top
    const m = objModel(26, 20, 12), shell = m.mat({ ramp: RP('#2a2c32'), k: 3, shade: (x, y, z) => (z > 7 && (y | 0) % 4 === 0 ? -0.8 : 0) }), latch = m.mat({ ramp: MAT.chrome, k: 3 }), grip = m.mat({ ramp: RP('#1a1c20'), k: 2 });
    m.fill((x, y, z) => { const ex = Math.min(x - 2, 24 - x), ey = Math.min(y - 3, 17 - y), ez = Math.min(z, 9 - z); if (ex < 0 || ey < 0 || ez < 0) return -1; if (ex < 1.2 && ey < 1.2) return -1; return Math.abs(z - 4.5) < 0.6 ? grip : shell; });
    for (const lx of [7, 17]) m.box(lx, 16.5, 4, lx + 2, 18, 7, latch);
    m.box(10, 9, 9, 11, 11, 11, grip); m.box(15, 9, 9, 16, 11, 11, grip); m.box(10, 9, 11, 16, 11, 12, grip);
    return m;
  }
  // gold lockbox: banded gold, a dark lock plate, a faint shine
  const m = objModel(20, 16, 13), gold = m.mat({ ramp: RP('#e0b040', 6, 3), k: 3, emi: [255, 214, 120, 46] }), band = m.mat({ ramp: RP('#a8802a', 5, 2), k: 2.4 }), lock = m.mat({ ramp: RP('#2c2a30'), k: 2 });
  m.fill((x, y, z) => { const ex = Math.min(x - 3, 17 - x), ey = Math.min(y - 3, 13 - y), ez = Math.min(z, 10 - z); if (ex < 0 || ey < 0 || ez < 0) return -1; return Math.abs(z - 6.5) < 0.6 || Math.abs(x - 6) < 0.8 || Math.abs(x - 14) < 0.8 ? band : gold; });
  m.box(8.5, 12.5, 3, 11.5, 14, 7, lock);
  return m;
}
function rocketModel() {
  const m = objModel(24, 10, 22), cy = 5, cz = 14;
  const body = m.mat({ ramp: RP('#5e6638'), k: 3 }), nose = m.mat({ ramp: RP('#8a2a24'), k: 3 }), fin = m.mat({ ramp: MAT.metalDark, k: 2.4 });
  const flame = m.mat({ ramp: RP('#ffb040', 5, 3), k: 4, emi: [255, 170, 60, 255], flag: F_NOCAST });
  m.cyl('x', 0, cy, cz, 2.3, 5, 17, body);
  m.fill((x, y, z) => { const t = (x - 17) / 5; return t >= 0 && t <= 1 && Math.hypot(y - cy, z - cz) < 2.3 * (1 - t * 0.85) ? nose : -1; }, 17, 0, 0, 23, 10, 22);
  m.box(5, cy - 4.5, cz - 0.5, 8, cy + 4.5, cz + 0.5, fin); m.box(5, cy - 0.5, cz - 4.5, 8, cy + 0.5, cz + 4.5, fin);
  m.fill((x, y, z) => { const t = (5 - x) / 4; return t >= 0 && t <= 1 && Math.hypot(y - cy, z - cz) < 2 * (1 - t * 0.7) ? flame : -1; }, 0, 0, 0, 6, 10, 22);
  return m;
}
const OBJ_MODELS = new LRU(16);
const objRender = (key, make, hi, N) => { const m = OBJ_MODELS.get(key, () => { const mm = make(); patchHidden(mm); return mm; }); return trimSprite(m.render(wrapHi(hi, N) * TAU / N, { dither: 0.3, px: ART_PX })); };
const crateK = (tier, label) => (label === 'Produce Box' ? 'P' : label === 'Explosives' ? 'X' : label === 'Firewood' ? 'W' : label === 'Pallet' ? 'L' : label === 'Fish Box' ? 'F' : label === 'Litter' ? 'T' : Math.max(1, Math.min(4, tier | 0)));
export const crateKey = (tier, label = '', hi = 0, N = 16) => `c|${crateK(tier, label)}|${wrapHi(hi, N)}|${N}`;
export function crateSprite(tier, label = '', hi = 0, N = 16) { return objRender('crate' + crateK(tier, label), () => crateModel(tier, label), hi, N); }
export const bagKey = (tier, hi = 0, N = 16) => `g|${Math.max(0, Math.min(9, tier | 0))}|${wrapHi(hi, N)}|${N}`;
export function bagSprite(tier, hi = 0, N = 16) { const t = Math.max(0, Math.min(9, tier | 0)); return objRender('bag' + t, () => bagModel(t), hi, N); }
export const projKey = (w, hi = 0, N = 32) => `p|${w | 0}|${wrapHi(hi, N)}|${N}`;
// a projectile flying at its launch height (z ~14): the rocket (weapon 12; any weapon but the bow gets the rocket),
// its exhaust glowing; an arrow (the bow, weapon 24: a cedar shaft, a steel broadhead, red and white fletching).
// Anchor = the ground point under it.
// (weapon 30, the fire bow: a fire arrow - a black shaft and fletching, its head wrapped and burning)
// (weapon 29, the Boom Tester - the owner, 11-25: the shot "leaving flaming or glowing hands": a ball of fire, its tail behind it)
export function projSprite(w, hi = 0, N = 32) { return (w | 0) === 24 ? objRender('arrow', arrowModel, hi, N) : (w | 0) === 30 ? objRender('firearrow', fireArrowModel, hi, N) : (w | 0) === 29 ? objRender('fireball', fireballModel, hi, N) : objRender('rocket', rocketModel, hi, N); }
function fireballModel() {
  const m = objModel(24, 10, 22), cy = 5, cz = 14;
  const core = m.mat({ ramp: RP('#fff4c8', 4, 2), k: 4, emi: [255, 246, 214, 255], flag: F_NOCAST }), fire = m.mat({ ramp: RP('#ffc040', 5, 3), k: 4, emi: [255, 196, 70, 255], flag: F_NOCAST }), tail = m.mat({ ramp: RP('#ff7a28', 5, 3), k: 4, emi: [255, 120, 40, 220], flag: F_NOCAST });
  m.fill((x, y, z) => { const r = Math.hypot(x - 18, y - cy, z - cz); return r < 1.8 ? core : r < 3.6 ? fire : -1; }, 13, 0, 8, 23, 10, 20);
  m.fill((x, y, z) => { const t = (15 - x) / 13; if (t < 0 || t > 1) return -1; const r = Math.hypot(y - cy, z - cz); return r < 3 * (1 - t) && ((x + (y | 0) + (z | 0)) % 3 || t < 0.4) ? (t < 0.35 ? fire : tail) : -1; }, 2, 0, 8, 16, 10, 20);
  return m;
}
function fireArrowModel() {
  const m = objModel(30, 9, 20), cy = 4.5, cz = 14;
  const shaft = m.mat({ ramp: RP('#3a2a22'), k: 3 }), black = m.mat({ ramp: RP('#1e1c22'), k: 3 }), wrap = m.mat({ ramp: RP('#6a4a2a'), k: 3 });
  const flame = m.mat({ ramp: RP('#ffb040', 5, 3), k: 4, emi: [255, 160, 50, 255], flag: F_NOCAST });
  m.box(3, cy - 0.5, cz - 0.5, 24, cy + 0.5, cz + 0.5, shaft);
  m.box(22, cy - 1.1, cz - 1.1, 25, cy + 1.1, cz + 1.1, wrap);
  m.fill((x, y, z) => { const t = (x - 21) / 9, r = Math.hypot(y - cy, z - cz - t * 1.2); return t >= 0 && t <= 1 && r < 2.6 * (1 - t) + 0.4 ? flame : -1; }, 21, 0, 0, 30, 9, 20);
  for (const o of [1.8, -1.8]) m.fill((x, y, z) => { const t = (x - 3) / 5; if (t < 0 || t > 1) return -1; const r = 0.4 + 1.6 * Math.sin(t * Math.PI * 0.9); return Math.abs(z - cz) < 0.5 && (o > 0 ? y - cy : cy - y) > 0.4 && Math.abs(y - cy) < r ? black : -1; }, 3, 0, 0, 9, 9, 20);
  return m;
}
function arrowModel() {
  const m = objModel(30, 7, 18), cy = 3.5, cz = 14;
  const shaft = m.mat({ ramp: RP('#c8a46c'), k: 3 }), head = m.mat({ ramp: MAT.chrome, k: 3 }), red = m.mat({ ramp: RP('#c84a32'), k: 3 }), white = m.mat({ ramp: RP('#ece8e0', 5, 2), k: 3 });
  m.box(3, cy - 0.5, cz - 0.5, 25, cy + 0.5, cz + 0.5, shaft);
  m.fill((x, y, z) => { const t = (x - 25) / 4; return t >= 0 && t <= 1 && Math.abs(y - cy) < 1.8 * (1 - t) + 0.3 && Math.abs(z - cz) < 0.6 ? head : -1; }, 25, 0, 0, 30, 7, 18);
  for (const [o, mt] of [[1.8, red], [-1.8, red], [0, white]]) m.fill((x, y, z) => { const t = (x - 3) / 5; if (t < 0 || t > 1) return -1; const r = 0.4 + 1.6 * Math.sin(t * Math.PI * 0.9); return o ? (Math.abs(z - cz) < 0.5 && (o > 0 ? y - cy : cy - y) > 0.4 && Math.abs(y - cy) < r ? mt : -1) : (Math.abs(y - cy) < 0.5 && z - cz > 0.4 && z - cz < r ? mt : -1); }, 3, 0, 0, 9, 7, 18);
  return m;
}

// balls: a painted sphere (t 0 soccer, 1 volleyball, 2 a golf ball: small, white, dimpled), spin 0..3 turns the
// pattern as it rolls; anchor = the ground contact, z from 0 at the bottom to the top of the ball
const ICO = (() => { const p = (1 + Math.sqrt(5)) / 2, v = []; for (const a of [-1, 1]) for (const b of [-p, p]) { v.push(norm([0, a, b]), norm([a, b, 0]), norm([b, 0, a])); } return v; })();
export const ballKey = (t, spin = 0) => `b|${Math.max(0, Math.min(6, t | 0))}|${((spin % 4) + 4) % 4}`;
export function ballSprite(t = 0, spin = 0) {
  if ((t | 0) === 5) return grenadeBall(spin);
  if ((t | 0) === 6) return tennisBall(spin);
  if ((t | 0) === 2) return golfBall();
  if ((t | 0) === 3) return basketball(spin);
  if ((t | 0) === 4) return bowlingBall(spin);
  const r = 5.5, S = 15, G = new GBuf(S, S), cx = 7.5, cyy = S - 1.5 - r, rot = (((spin % 4) + 4) % 4) * Math.PI / 4 + 0.3;
  G.ax = 7; G.ay = S - 2;
  const W = RP('#ecebe6', 5, 2), K = RP('#2a2a30', 5, 2), Y = RP('#e8c84a', 5, 2), B = RP('#2f56b0', 5, 2), L = norm([-0.55, -0.62, 0.56]);
  const cr = Math.cos(rot), sr = Math.sin(rot);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5 - cx) / r, v = (y + 0.5 - cyy) / r, q = u * u + v * v;
    if (q > 1) continue;
    const w = Math.sqrt(1 - q), n = norm([u, (v + w) * 0.7071, (w - v) * 0.7071]);
    // the pattern turns with the spin (round the x axis), lit from the upper left
    const p = [n[0] * cr - n[2] * sr, n[1], n[0] * sr + n[2] * cr];
    const lit = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    let R = W, tt = 0.55 + lit * 0.35;
    if (t) { const ax = Math.abs(p[0]), ay = Math.abs(p[1]), az = Math.abs(p[2]); R = ax > ay && ax > az ? Y : ay > az ? W : B; if (Math.abs(ax - ay) < 0.06 || Math.abs(ay - az) < 0.06 || Math.abs(ax - az) < 0.06) tt -= 0.35; }
    else { let best = -2; for (const c of ICO) best = Math.max(best, c[0] * p[0] + c[1] * p[1] + c[2] * p[2]); if (best > 0.93) R = K; else if (best > 0.9) tt -= 0.3; }
    if (lit > 0.8 && q < 0.5) tt += 0.3;
    const col = R[Math.max(0, Math.min(R.length - 1, Math.round(tt * (R.length - 1) + bayer(x, y) * 0.4)))];
    G.put(x, y, col, n, r + n[2] * r, null, 0);
  }
  G.outline(0.45, false);
  return G;
}

// a tennis ball (server tennis.js): small, fuzzy yellow-green, its white seam curling round as it spins
function tennisBall(spin = 0) {
  const r = 2.6, S = 8, G = new GBuf(S, S), cx = 4, cyy = S - 1 - r, rot = (((spin % 4) + 4) % 4) * Math.PI / 2;
  G.ax = 4; G.ay = S - 1;
  const Y = RP('#d4e436', 5, 2), W = RP('#f2f2ea', 4, 2), L = norm([-0.55, -0.62, 0.56]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5 - cx) / r, v = (y + 0.5 - cyy) / r, q = u * u + v * v;
    if (q > 1) continue;
    const w = Math.sqrt(1 - q), n = norm([u, (v + w) * 0.7071, (w - v) * 0.7071]), lit = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    const seam = Math.abs(Math.sin((u * Math.cos(rot) + v * Math.sin(rot)) * 3 + w * 2)) < 0.22;
    const R = seam ? W : Y, tt = 0.55 + lit * 0.35;
    G.put(x, y, R[Math.max(0, Math.min(R.length - 1, Math.round(tt * (R.length - 1) + bayer(x, y) * 0.4)))], n, r + n[2] * r, null, 0);
  }
  G.outline(0.4, false);
  return G;
}

// a grenade (server grenades.js): an olive egg in segments, the lever and the ring at its top - turning as it rolls
function grenadeBall(spin = 0) {
  const S = 11, G = new GBuf(S, S + 2), cx = 5.5, rx = 3.1, ry = 3.8, cyy = S + 1 - 1 - ry, rot = (((spin % 4) + 4) % 4) * Math.PI / 2;
  G.ax = 5; G.ay = S;
  const O = RP('#56663a', 5, 2), L = norm([-0.55, -0.62, 0.56]), cr = Math.cos(rot), sr = Math.sin(rot);
  for (let y = 0; y < S + 2; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cyy) / ry, q = u * u + v * v;
    if (q > 1) continue;
    const w = Math.sqrt(1 - q), n = norm([u, (v + w) * 0.7071, (w - v) * 0.7071]), lit = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    // the segments: a grid over the egg, turned as it rolls
    const pu = u * cr - w * sr, groove = Math.abs(((pu * 2 + 4) % 1) - 0.5) < 0.12 || Math.abs(((v * 2.2 + 4) % 1) - 0.5) < 0.1;
    let tt = 0.55 + lit * 0.35 - (groove ? 0.25 : 0);
    G.put(x, y, O[Math.max(0, Math.min(O.length - 1, Math.round(tt * (O.length - 1) + bayer(x, y) * 0.4)))], n, ry + n[2] * ry, null, 0);
  }
  const M = RP('#9aa0a8', 4, 2);   // the lever, the ring
  for (const [x, y] of [[5, 0], [6, 0], [6, 1], [7, 1], [7, 2], [4, 1], [5, 1]]) G.put(x, y, M[2], [0, 0, 1], 2 * ry + 1, null, 0);
  G.outline(0.45, false);
  return G;
}

// a bowling ball (Pinwheel Lanes): deep blue with a swirl, glossy, its three finger holes turning with the spin
function bowlingBall(spin = 0) {
  const r = 3.7, S = 10, G = new GBuf(S, S), cx = 5, cyy = S - 1 - r, rot = (((spin % 4) + 4) % 4) * Math.PI / 2 + 0.4;
  G.ax = 5; G.ay = S - 1;
  const C = RP('#2846a8', 5, 2), SW = RP('#7a3cc0', 5, 2), HOLE = RP('#0c1020', 3, 1), L = norm([-0.55, -0.62, 0.56]), cr = Math.cos(rot), sr = Math.sin(rot);
  const holes = [[0.42, 0.62], [0.62, 0.38], [0.18, 0.2]];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5 - cx) / r, v = (y + 0.5 - cyy) / r, q = u * u + v * v;
    if (q > 1) continue;
    const w = Math.sqrt(1 - q), n = norm([u, (v + w) * 0.7071, (w - v) * 0.7071]);
    const pu = n[0] * cr - n[1] * sr, pv = n[0] * sr + n[1] * cr, lit = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    let R = Math.sin(pu * 5 + pv * 3) > 0.55 ? SW : C, tt = 0.45 + lit * 0.4;
    if (n[2] > 0.3 && holes.some(([a, b]) => Math.hypot(pu - a + 0.4, pv - b + 0.4) < 0.17)) { R = HOLE; tt = 0.3; }
    if (lit > 0.82 && q < 0.45) tt += 0.4;
    G.put(x, y, R[Math.max(0, Math.min(R.length - 1, Math.round(tt * (R.length - 1) + bayer(x, y) * 0.3)))], n, r + n[2] * r, null, 0);
  }
  G.outline(0.45, false);
  return G;
}
// a basketball: orange, its black seams turning with the spin
function basketball(spin = 0) {
  const r = 4.6, S = 12, G = new GBuf(S, S), cx = 6, cyy = S - 1 - r, rot = (((spin % 4) + 4) % 4) * Math.PI / 4;
  G.ax = 6; G.ay = S - 1;
  const O = RP('#e0702a', 5, 2), B = RP('#1e1a18', 4, 1), L = norm([-0.55, -0.62, 0.56]), cr = Math.cos(rot), sr = Math.sin(rot);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5 - cx) / r, v = (y + 0.5 - cyy) / r, q = u * u + v * v;
    if (q > 1) continue;
    const w = Math.sqrt(1 - q), n = norm([u, (v + w) * 0.7071, (w - v) * 0.7071]), lit = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    const px = n[0] * cr - n[2] * sr, pz = n[0] * sr + n[2] * cr, seam = Math.abs(px) < 0.12 || Math.abs(n[1]) < 0.1 || Math.abs(Math.abs(pz) - 0.7) < 0.1;
    const R = seam ? B : O, tt = 0.5 + lit * 0.38;
    G.put(x, y, R[Math.max(0, Math.min(R.length - 1, Math.round(tt * (R.length - 1))))], n, r + n[2] * r, null, 0);
  }
  G.outline(0.5, false);
  return G;
}
function golfBall() {
  const r = 2.6, S = 8, G = new GBuf(S, S), cx = 4, cyy = S - 1 - r;
  G.ax = 4; G.ay = S - 1;
  const W = RP('#f4f4f0', 5, 2), L = norm([-0.55, -0.62, 0.56]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5 - cx) / r, v = (y + 0.5 - cyy) / r, q = u * u + v * v;
    if (q > 1) continue;
    const w = Math.sqrt(1 - q), n = norm([u, (v + w) * 0.7071, (w - v) * 0.7071]), lit = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    const tt = 0.62 + lit * 0.32 - (((x + y) & 1) && q < 0.6 ? 0.06 : 0);   // (the dimples: a faint check)
    G.put(x, y, W[Math.max(0, Math.min(W.length - 1, Math.round(tt * (W.length - 1))))], n, r + n[2] * r, null, 0);
  }
  G.outline(0.5, false);
  return G;
}

// ---- trains -----------------------------------------------------------------------------------------------
// TRAIN_CARS in shared/map.js (by wire index): kept in step here so workers needn't load the map generator.
export const TRAIN_DIMS = [{ kind: 'loco', L: 196, W: 76, H: 66 }, { kind: 'coach', L: 212, W: 76, H: 64 }, { kind: 'mail', L: 188, W: 76, H: 60 }];
const COACH_SEATS = [-84, -60, -36, 36, 60, 84].flatMap((ox) => [[ox, -23], [ox, 23]]);
const LOCO_SEATS = [-84, -60, -36, 36].flatMap((ox) => [[ox, -23], [ox, 23]]); // the front car: seats behind the cab
const CAB_OX = 50;                                                              // ...whose bulkhead is this far forward of the middle
const MAIL_BOX = { ox: -58, oy: 0 };
// mode: 'roof' (the normal outside view) or 'in' (the cut-away interior of my own train), plus '-lit'
// (lights on: windows glow, the loco's headlights), '-empty' (the mail car's strongbox gone), '-doors'
const trainDef = (c) => (typeof c === 'object' && c ? { ...TRAIN_DIMS.find((d) => d.kind === c.kind) || TRAIN_DIMS[1], ...c } : TRAIN_DIMS[c | 0] || TRAIN_DIMS[1]);
const trainMode = (mode = 'roof') => { const s = String(mode); return (s.includes('in') && !s.includes('lit') ? 'in' : s.includes('in') ? 'in-lit' : s.includes('lit') ? 'roof-lit' : 'roof') + (s.includes('empty') ? '-empty' : '') + (s.includes('door') ? '-doors' : ''); };
function trainModel(def, mode) {
  const { kind, L, W } = def, H = def.H || 62, inside = mode.startsWith('in'), lit = mode.includes('lit'), empty = mode.includes('empty'), doors = mode.includes('doors');
  const m = new Vox(L, W, H + 7), cy = W / 2;
  m.smooth = 2;
  const mail = kind === 'mail', loco = kind === 'loco';
  // I3: silver commuter stock with a blue band under the windows; the mail car is a dark olive van
  const skin = mail ? RP('#56663e') : RP('#b4bcc6', 6, 3), Rk = (c, n = 6) => RP(c, n);
  const body = m.mat({ ramp: skin, k: 3, shade: (x, y, z, vi) => (Math.abs(m.ny[vi]) > 0.5 && z < 24 && (x | 0) % 3 === 0 ? -0.5 : 0) + (m.nz[vi] > 0.6 ? 0.3 : 0) });
  const roofM = m.mat({ ramp: Rk(mail ? '#4a5834' : '#8e96a2'), k: 3, shade: (x) => ((x | 0) % 20 === 0 ? -0.8 : 0) });
  const stripe = m.mat({ ramp: Rk(mail ? '#d8b040' : '#2f56b0'), k: 3 }), skirt = m.mat({ ramp: Rk('#34363e'), k: 2 }), dark = m.mat({ ramp: Rk('#26282e'), k: 1.6 });
  // windows show the lit inside: warm light, seat backs and the odd passenger; glowing when the lights are on
  // by day the glass is darker (tinted, a sky streak), the inside dimly warm; at night it all glows
  const inner = m.mat({ ramp: lit ? RP('#f0d8a0', 6, 3) : RP('#7a7468', 6, 3), k: lit ? 3.4 : 3, flag: F_GLASS, emi: lit ? [255, 214, 150, 210] : [255, 200, 130, 40], shade: (x, y, z) => (z > 38 ? 0.7 : 0) + (!lit && (x * 0.9 + z * 1.4) % 21 < 2.5 ? 1.6 : 0) });
  const seatWin = m.mat({ ramp: Rk(lit ? '#2a4a90' : '#263652'), k: 2.4, flag: F_GLASS, emi: lit ? [70, 110, 200, 60] : null });
  const head2 = m.mat({ ramp: Rk('#3a2e2a'), k: 2, flag: F_GLASS });
  const glass = m.mat({ ramp: RP('#28384c', 6, 2), k: 1.2, flag: F_GLASS, emi: lit ? [150, 170, 200, 22] : null, shade: (x, y, z) => ((x + z * 1.5) % 19 < 2 ? 1.6 : 0) });
  const doorM = m.mat({ ramp: Rk(mail ? '#3e4a2a' : '#9aa2ae'), k: 3 }), doorEdge = m.mat({ ramp: Rk('#e0b030'), k: 3 });
  const metal = m.mat({ ramp: MAT.metal, k: 3 }), grille = m.mat({ ramp: Rk('#3a3e46'), k: 2, shade: (x) => ((x | 0) % 2 ? -0.8 : 0.4) });
  const head = m.mat({ ramp: RP('#f6f0d8', 5, 3), k: 3, emi: lit ? [255, 244, 210, 255] : null });
  const floorM = m.mat({ ramp: Rk(mail ? '#6a5236' : '#3a4660'), k: 3, shade: (x, y) => (mail ? ((x | 0) % 6 === 0 ? -0.8 : 0) : Math.abs(y - cy) < 4 ? 0.8 : 0) });
  const seatM = m.mat({ ramp: Rk('#2a58b0'), k: 3 }), seatBack = m.mat({ ramp: Rk('#2048a0'), k: 2.6 });
  const noseL = loco ? 26 : 0, zr = H, cabX = loco ? L / 2 + CAB_OX : L; // the front car: cab ahead of cabX, seats behind
  // what a passenger window shows at (x, z): seat backs low, heads now and then, light above
  const winAt = (x, z) => { const bay = Math.floor(x / 13); if (z < 31) return (x | 0) % 13 < 9 ? seatWin : inner; if (z < 37 && hash(bay, 7, 3) > 0.55 && Math.abs((x % 13) - 6) < 2.2) return head2; return inner; };
  // body shell: rounded plan corners and roof; the loco's cab nose rounds down to a big windscreen
  m.fill((x, y, z) => {
    const ex = Math.min(x - 1, L - 1 - x), ey = Math.min(y - 2, W - 2 - y);
    if (ex < 0 || ey < 0 || z < 6) return -1;
    const nx = x - (L - 1 - noseL);
    if (loco && nx > 0) {
      // a rounded cab front: the plan narrows toward the nose, the roof curves down to the windscreen
      const u = nx / noseL, half = cy - 2 - Math.pow(u, 2.4) * 10, top = zr - Math.pow(u, 1.8) * 22;
      if (Math.abs(y - cy) > half || z > top) return -1;
      if (z > 30 && z > top - 2.4 && Math.abs(y - cy) < half - 3 && u > 0.25) return glass;      // the windscreen wraps over the nose
      if (z > 30 && z < top - 1 && Math.abs(y - cy) > half - 1.6 && u > 0.1 && u < 0.6) return glass; // cab side windows
      if (z > 15 && z < 19) return stripe;
      return z < 10 ? skirt : body;
    }
    const r = 6, rz = 7;
    if (ex < r && ey < r && (r - ex) ** 2 + (r - ey) ** 2 > r * r) return -1;
    if (zr - z < rz && ey < rz && (rz - ey) ** 2 + (rz - (zr - z)) ** 2 > rz * rz) return -1;
    if (z >= zr) return -1;
    const side = ey < 1.6, top = zr - z < 1.6;
    if (z < 10) return skirt;
    if (top) return roofM;
    if (!side && ex > 1.6) return body;
    if (z > 18 && z < 23) return stripe;
    // windows / doors / grilles by kind
    const mid = Math.abs(x - L / 2);
    if (side && mid < 12 && z < 46) return Math.abs(mid - 11) < 1 ? doorEdge : (z > 26 && z < 42 && Math.abs(mid - 5.5) < 4.5) ? (mail ? inner : winAt(x, z)) : doorM;
    if ((kind === 'coach' || (loco && x < cabX - 8)) && side && z > 25 && z < 43 && ex > 12 && (x | 0) % 26 > 4) return winAt(x, z);
    if (mail && side && z > 32 && z < 40 && (ex > 10 && ex < 26)) return inner;
    if (loco && side && z > 28 && z < 44 && x > cabX + 4 && x < L - noseL - 2) return glass;              // the cab's side windows
    if (loco && side && Math.abs(x - cabX) < 1 && z > 10) return dark;                                    // the bulkhead seam
    return body;
  }, 0, 0, 0, L, W, H + 2);
  // bogies and wheels, couplers, gangway bellows at the ends
  for (const bx of [0.17, 0.83].map((f) => f * L)) {
    m.box(bx - 14, 6, 0, bx + 14, W - 6, 7, dark);
    for (const wx of [bx - 8, bx + 8]) for (const [ya, yb] of [[4, 8], [W - 8, W - 4]]) m.cyl('y', wx, 0, 5, 5, ya, yb, metal, 2, dark);
  }
  m.box(0, cy - 14, 10, 2, cy + 14, H - 6, dark);
  m.box(L - 2, cy - 14, 10, L, cy + 14, loco ? 16 : H - 6, dark);
  if (loco) {
    // headlights low on the nose, a yellow warning panel, roof fans and the horn (its back end is a gangway)
    for (const sy of [-1, 1]) m.fill((x, y, z) => (m.get(x | 0, y | 0, z | 0) && !m.get((x | 0) + 1, y | 0, z | 0) ? head : -1), L - 8, cy + sy * 14 - 3, 12, L, cy + sy * 14 + 3, 17);
    m.fill((x, y, z) => (m.get(x | 0, y | 0, z | 0) && !m.get((x | 0) + 1, y | 0, z | 0) && Math.abs(y - cy) < 8 ? doorEdge : -1), L - 8, 0, 19, L, W, 27);
    if (!inside) for (const fx of [0.2, 0.33, 0.46]) m.cyl('z', fx * L, cy, 0, 9, zr - 1, zr + 2, grille);          // roof fans (the engine's under the floor)
    m.box(cabX + 4, cy - 3, zr - 1, cabX + 10, cy + 3, zr + 5, metal);                                                  // horn housing, on the cab roof
  } else if (!inside) {
    m.fill((x, y, z) => (m.get(x | 0, y | 0, z | 0) && Math.abs(y - cy) < 2 && x > 8 && x < L - 8 ? metal : -1), 0, 0, zr - 1, L, W, zr);
    for (const fx of [0.28, 0.72]) { m.box(fx * L - 14, cy - 12, zr - 1, fx * L + 14, cy + 12, zr + 4, metal); m.fill((x, y) => ((x | 0) % 3 === 0 ? grille : -1), fx * L - 12, cy - 10, zr + 3, fx * L + 12, cy + 10, zr + 4); }
  }
  // cut-away interior (my own train): no roof, walls down to the window sills, floor, seats or mail.
  // The front car opens up as far as its cab: the bulkhead (with the cab door) and the cab stay roofed.
  if (inside) {
    const wallZ = 22, x1 = cabX;
    m.fill((x, y, z) => (loco && x > x1 - 3 ? -1 : x - 1 > 2.5 && x1 - 1 - x > 2.5 && Math.min(y - 2, W - 2 - y) > 2.5 ? 0 : z > wallZ ? 0 : -1), 0, 0, 10, x1, W, m.h);
    m.box(4, 5, 9, x1 - (loco ? 3 : 4), W - 5, 10, floorM);
    if (loco) m.box(x1 - 3, cy - 7, 10, x1 - 2, cy + 7, 44, doorM); // the cab door, shut
    if (!mail) {
      for (const [ox, oy] of loco ? LOCO_SEATS : COACH_SEATS) { const sx = L / 2 + ox, sy = cy + oy; m.box(sx - 9, sy - 10, 10, sx + 9, sy + 10, 14, seatM); m.box(ox < 0 ? sx - 9 : sx + 6, sy - 10, 14, ox < 0 ? sx - 6 : sx + 9, sy + 10, 21, seatBack); }
      for (const ox of loco ? [-48, 0] : [-48, 0, 48]) m.box(L / 2 + ox - 0.5, cy - 0.5, 10, L / 2 + ox + 0.5, cy + 0.5, 34, metal);
    } else {
      const sack = m.mat({ ramp: Rk('#b89a6a'), k: 3 }), shelf = m.mat({ ramp: Rk('#5a4630'), k: 3 });
      for (const [sx, sy] of [[44, -26], [56, 24], [68, -14], [20, 26], [76, 10], [6, -26]]) m.ell(L / 2 + sx, cy + sy, 13, 8, 6, 4, sack);
      m.box(L - 14, 6, 10, L - 8, W - 6, 30, shelf);
      const bx = L / 2 + MAIL_BOX.ox, by = cy + MAIL_BOX.oy;
      if (!empty) { const steel = m.mat({ ramp: Rk('#4a5058'), k: 3 }), dial = m.mat({ ramp: Rk('#d8a828'), k: 3 }); m.box(bx - 13, by - 13, 10, bx + 13, by + 13, 26, steel); m.cyl('y', bx, 0, 18, 4, by + 12, by + 14, dial); }
      else m.box(bx - 13, by - 13, 10, bx + 13, by + 13, 10.5, dark);
    }
  }
  if (doors) for (const ys of [[0, 3], [W - 3, W]]) m.fill(() => 0, L / 2 - 10, ys[0], 10, L / 2 + 10, ys[1], 46);
  return m;
}
export const trainKey = (c, mode = 'roof', hi = 0, N = 32) => `t|${trainDef(c).kind}|${trainMode(mode)}|${wrapHi(hi, N)}|${N}`;
const TRAIN_MODELS = new LRU(3);
export function trainCarSprite(c, mode = 'roof', hi = 0, N = 32) {
  const def = trainDef(c), md = trainMode(mode), C = TRAIN_MODELS.get(def.kind + '|' + md, () => { const mm = trainModel(def, md); patchHidden(mm); return compactVox(mm); });
  return trimSprite(renderCompact(C, wrapHi(hi, N) * TAU / N, { dither: 0.3, px: ART_PX }));
}
// a car's lamps in local coordinates (+x the way it runs): the loco's headlights, window light points
export function trainLights(c) {
  const d = trainDef(c), hx = d.L / 2, hy = d.W / 2, win = [], x1 = d.kind === 'loco' ? CAB_OX - 10 : hx - 16;
  for (let x = -hx + 20; x < x1; x += 26) win.push([x, -hy, 34], [x, hy, 34]);
  return { L: d.L, W: d.W, H: d.H, head: d.kind === 'loco' ? [[hx - 3, -14, 14.5], [hx - 3, 14, 14.5]] : [], tail: [], windows: win };
}

// ---- effects ------------------------------------------------------------------------------------------------
// fxSprite(name, frame): a copy of a frame of any client/art2/fx.js effect (FX: 42 names - muzzle flashes,
// tracers, impacts, the explosion, fire, smoke, exhaust, skids, water, dust, glass, leaves, sparkles, blood,
// footprints, and the single particles p* and decals d* the pooled systems use). Frames that light their
// surroundings carry .light { x, y, z, r, k, col }; fxInfo(name) gives frames, fps, loop, decal, hold.
const copySprite = (S) => {
  const G = new GBuf(S.w, S.h);
  G.col.set(S.col); G.nrm.set(S.nrm); G.z.set(S.z); G.emi.set(S.emi); G.flag.set(S.flag);
  G.ax = S.ax; G.ay = S.ay;
  if (S.ap) G.ap = S.ap;   // (drawn at the art pixel already)
  if (S.light) G.light = { ...S.light };
  return G;
};
export const FX_NAMES = Object.keys(FX);
export function fxInfo(name) { const d = FX[name]; return d ? { frames: d.frames, fps: d.fps || 0, loop: !!d.loop, decal: !!d.decal, hold: d.hold || 0, particle: !!d.particle } : null; }
export const fxKey = (name, frame = 0) => `f|${name}|${frame | 0}`;
export function fxSprite(name, frame = 0) {
  const fr = fxFrames(FX[name] ? name : 'smokeLight'), f = ((frame | 0) % fr.length + fr.length) % fr.length;
  return copySprite(fr[f]);
}
// muzzle flashes and tracers pointed along heading hi of N (size 0 pistol, 1 SMG/revolver, 2 shotgun/rifle;
// tracer kind 'orange' | 'white'); anchors at the muzzle / the bullet head
export const muzzleKey = (size, hi, N = 16, frame = 0) => `m|${size | 0}|${wrapHi(hi, N)}|${N}|${frame | 0}`;
export function muzzleSprite(size = 0, hi = 0, N = 16, frame = 0) { const fr = memo(muzzleFlash, Math.max(0, Math.min(2, size | 0)), 1, wrapHi(hi, N) * TAU / N || 0); return copySprite(fr[Math.max(0, Math.min(fr.length - 1, frame | 0))]); }
export const tracerKey = (kind, hi, N = 16, frame = 0) => `r|${kind}|${wrapHi(hi, N)}|${N}|${frame | 0}`;
export function tracerSprite(kind = 'orange', hi = 0, N = 16, frame = 0) { const fr = memo(tracer, kind === 'white' ? 'white' : 'orange', 1, wrapHi(hi, N) * TAU / N || 0); return copySprite(fr[Math.max(0, Math.min(fr.length - 1, frame | 0))]); }
// a boat's wake (foam along the hull and a V trail behind) at heading hi of N, 4 looping frames; draw it at
// the boat's centre under the hull (it lies on the water)
// (foam is soft: 16 directions are plenty, so the heading is snapped to 16 whatever N is)
const wake16 = (hi, N) => wrapHi(Math.round(wrapHi(hi, N) * 16 / N), 16);
export const wakeKey = (d, hi, N = 32, frame = 0) => `w|${vehType(d)}|${wake16(hi, N)}|${(frame | 0) & 3}`;
export function wakeSprite(d, hi = 0, N = 32, frame = 0) { const L = vehicleLights(d), fr = memo(wakeFrames, L.L, L.W, wake16(hi, N) * TAU / 16); return trimSprite(fr[(frame | 0) & 3]); }
// the shot effect for a weapon index (shared/items.js WEAPON_BY_INDEX): muzzle size, tracer colour
export const SHOT_FX = { 6: [0, 'white'], 7: [0, 'orange'], 8: [1, 'orange'], 9: [2, 'orange'], 10: [2, 'orange'], 11: [1, 'orange'], 12: [2, 'orange'], 14: [0, 'orange'], 15: [2, 'orange'], 16: [2, 'white'], 17: [2, 'orange'], 18: [2, 'orange'], 19: [0, 'white'], 22: [2, 'white'], 25: [1, 'white'] };

// How the v1 pooled particles and decals (client/render/fx.js) map onto art2 frames, so the existing FX
// state can drive the new renderer unchanged. FX_FOR_V1[particle type] = { name, frames }: every particle set
// is ordered by age, so frame = floor(age / life * frames) (v1ParticleFrame does that); v1ParticleFx picks the
// exact set (dark smoke or light steam by the v1 colour, paper or leaves); .decal[type] and .event[name] map
// decals and server events, and v1DecalFx / v1DecalFrame pick a decal's set and variant.
const V1_PART = { 1: { name: 'pBlood', frames: 3 }, 2: { name: 'pSmoke', frames: 8 }, 3: { name: 'pFlame', frames: 8 }, 4: { name: 'pSpark', frames: 3 }, 5: { name: 'pWater', frames: 3 }, 6: { name: 'pWater', frames: 3 }, 8: { name: 'pPaper', frames: 4 }, 9: { name: 'pRubble', frames: 4 }, 11: { name: 'explosion', frames: 10 } };   // (11: an explosion's fireball - render/boom.js)
export const FX_FOR_V1 = {
  ...V1_PART,
  particle: V1_PART,
  decal: { 1: { name: 'bloodSplat', frames: 3 }, 2: { name: 'footprints', frames: 6 }, 3: { name: 'dScorch', frames: 3 }, 4: { name: 'dSkid', frames: 8 }, 7: { name: 'dCrush', frames: 16 }, 5: { name: 'dBloodPool', frames: 3, oil: 'dOil' }, 6: { name: 'dLitter', frames: 6 } },
  // events (main.js onEvent) -> one-shot effects
  event: { shot: 'muzzleSmall', explode: 'explosion', spark: 'impactSpark', taser: 'sparkleBlue', splash: 'waterSplash', sinkboom: 'waterSplash', crash: 'impactSpark', glass: 'glassShatter', poof: 'dustPuff', loot: 'sparkle', cash: 'sparkle', deposit: 'sparkle', revive: 'sparkleBlue', blood: 'bloodSpray', geyser: 'waterSplash', pop: 'impactDirt', knockdown: 'dustPuff', hit: 'impactSpark' },
};
// the leading number of a v1 'rgba(n,' colour (allocation-free)
const rgbaLead = (c) => { let n = 0; if (typeof c !== 'string') return 128; for (let i = 5; i < c.length; i++) { const k = c.charCodeAt(i) - 48; if (k < 0 || k > 9) break; n = n * 10 + k; } return n; };
// (a combine's chaff and straw: render/farmart.js spawns them in these colours)
export const CHAFF_RGBA = 'rgba(212,190,136,', STRAW_HEX = '#e2c97a';
export function v1ParticleFx(p) {
  if (p.type === 2) return p.color === CHAFF_RGBA ? 'pChaff' : rgbaLead(p.color) < 100 ? 'pSmokeDark' : 'pSteam';
  if (p.type === 8) {
    if (p.color === STRAW_HEX) return 'pStraw';
    const c = typeof p.color === 'string' && p.color[0] === '#' && p.color.length >= 7 ? p.color : '#e8e4d8', r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    return g > r + 12 && g > b + 12 ? 'pLeaf' : r > g + 30 && g > b ? 'pLeafAutumn' : 'pPaper';
  }
  return (V1_PART[p.type] || V1_PART[4]).name;
}
export function v1ParticleFrame(p) {
  const d = V1_PART[p.type] || V1_PART[4], age = p.max ? 1 - Math.max(0, Math.min(1, p.life / p.max)) : 0;
  if (p.type === 8) return Math.floor(Math.abs(p.ph || 0) * 2) & 3;                  // paper flutters through its 4 frames
  return Math.min(d.frames - 1, Math.floor(age * d.frames));
}
// a pool (decal 5) is oil when its colour is a dark grey rather than a red
const greyish = (c) => { if (typeof c !== 'string' || c[0] !== '#' || c.length < 7) return false; const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16); return r < 0x60 && Math.abs(r - g) < 0x20; };
export function v1DecalFx(d) { return d.type === 5 && greyish(d.color) ? 'dOil' : (FX_FOR_V1.decal[d.type] || FX_FOR_V1.decal[6]).name; }
export function v1DecalFrame(d) {
  const s = d.size || 1;
  switch (d.type) {
    case 1: return s > 7 ? 0 : s > 4 ? 1 : 2;
    case 2: return ((d.alpha ?? 1) > 0.66 ? 0 : (d.alpha ?? 1) > 0.33 ? 2 : 4) + ((Math.floor(d.x + d.y) & 1));
    case 3: return s > 30 ? 2 : s > 14 ? 1 : 0;
    case 4: { const a = (((d.a || 0) % Math.PI) + Math.PI) % Math.PI; return Math.round(a / Math.PI * 8) & 7; }
    case 5: return s > 11 ? 2 : s > 6 ? 1 : 0;
    case 6: return Math.floor(hash(Math.floor(d.x), Math.floor(d.y), 3) * 6);
    default: return 0;
  }
}

// ---- ambient critters ------------------------------------------------------------------------------------------
// The birds and small life the client simulates (pigeons, gulls, sparrows, butterflies...): frames from
// client/art2/critters.js (pigeon: 0 on the ground, 1 take-off, 2-4 flying; seagull: 4 glide frames).
// left = mirrored (facing west). critterInfo(kind) -> frames, fps, flight altitude, shadow radius.
export const CRITTER_NAMES = Object.keys(CRITTERS);
export const critterKey = (kind, frame = 0, left = false) => `k|${kind}|${frame | 0}|${left ? 1 : 0}`;
// ---- the small live ones at the game's art pixel ----------------------------------------------------------------------
// critters.js paints them with a 1 px ink line; halved to the 2 px art pixel a pigeon came out nearly all line. So
// (the owner, 11-21) a block holding any of the bird shows the bird, a block of line alone stays line. (Here, not in
// critters.js: that file is in the chunks' bake.)
const TIDY = new Set(['pigeon', 'seagull', 'bee', 'frog', 'squirrel', 'heron']);   // (not the dragonfly: its wings' dark veins are the picture; the sparrow, the butterflies and the rabbit are their own pictures, below)
function tidyDown(g) {
  const W = g.w, H = g.h, C = g.col, mx = Math.round(g.ax || 0) & 1, my = Math.round(g.ay || 0) & 1;
  const w = (W + mx + 1) >> 1, h = (H + my + 1) >> 1, on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && C[(y * W + x) * 4 + 3] >= 128;
  // the painted ink: the outermost ring, where it is dark
  const ink = new Uint8Array(W * H);
  let ring = 0, dark = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y) || (on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1))) continue;
    const j = (y * W + x) * 4; ring++;
    if (C[j] * 0.3 + C[j + 1] * 0.5 + C[j + 2] * 0.2 < 80) { ink[y * W + x] = 1; dark++; }
  }
  if (dark <= ring * 0.5) return null;   // (painted without a line - the butterflies' wings: as the game halves it)
  const G = new GBuf(w, h);
  G.ax = (Math.round(g.ax || 0) + mx) >> 1; G.ay = (Math.round(g.ay || 0) + my) >> 1; G.ap = 2;
  const T = [0, 0, 0, 0];
  for (let by = 0; by < h; by++) for (let bx = 0; bx < w; bx++) {
    let n = 0, all = 0, r = 0, gg = 0, b = 0, ik = -1;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const x = 2 * bx - mx + dx, y = 2 * by - my + dy;
      if (!on(x, y)) continue;
      all++;
      if (ink[y * W + x]) { ik = y * W + x; continue; }
      const j = (y * W + x) * 4; T[n++] = y * W + x; r += C[j]; gg += C[j + 1]; b += C[j + 2];
    }
    if (all < 2) continue;
    if (!n) T[n++] = ik;   // (only the line there: the line stays - the shape keeps its size)
    else { r /= n; gg /= n; b /= n; }
    // (a lone bright texel - an eye, a bill - is the block's; otherwise the one nearest the mean)
    let best = T[0], bd = 1e9, sat = -1, sx = -1, ns = 0;
    for (let q = 0; q < n; q++) {
      const j = T[q] * 4, d = Math.abs(C[j] - r) + Math.abs(C[j + 1] - gg) + Math.abs(C[j + 2] - b);
      if (d < bd) { bd = d; best = T[q]; }
      const mxc = Math.max(C[j], C[j + 1], C[j + 2]), mnc = Math.min(C[j], C[j + 1], C[j + 2]), s2 = mxc > 90 ? (mxc - mnc) / mxc : 0;
      if (s2 > 0.55) { ns++; if (s2 > sat) { sat = s2; sx = T[q]; } }
    }
    if (ns === 1 && n > 1) best = sx;
    const j = best * 4, o = by * G.w + bx, oj = o * 4;
    for (let q = 0; q < 4; q++) { G.col[oj + q] = C[j + q]; G.nrm[oj + q] = g.nrm[j + q]; G.emi[oj + q] = g.emi[j + q]; }
    if (C[j + 3] >= 128 && !g.emi[j + 3]) G.col[oj + 3] = C[j + 3] > 200 ? 255 : C[j + 3];
    G.z[o] = g.z[best]; G.flag[o] = g.flag[best];
  }
  return G;
}
// the sparrow alone is its own picture at the art pixel (the owner: "the sparrow looks better after"): on the ground,
// then three wingbeats; all face east
const CP = { o: [42, 38, 52], N: [156, 108, 72], D: [94, 64, 46], c: [228, 210, 178], K: [72, 62, 58], i: [30, 30, 40] };
const BFLY2 = [['wk...kw|kOO.OOk|kOoboOk|.kobok.|.kObOk.|..k.k..', 6], ['.k...k.|.kO.Ok.|.kobok.|..kbk..|..obo..', 6], ['..k.k..|..kbk..|..obo..|...b...', 5], ['.w...w.|.kO.Ok.|.kObOk.|..obo..|..kbk..', 6]];
const CART = { sparrow: [3, [['...ooo.|.ooNNiK|oDNcco.|.occo..|..o.o..', 5], ['..oD...|..Dooo.|.ooNNiK|oDNcco.|.ooo...', 5], ['...ooo.|.oDDNiK|oDNcco.|.ooo...', 4], ['...ooo.|.ooNNiK|oDNcco.|.oDDo..|..Do...', 3]]],
  // the butterflies from above (the owner, 11-21: "monarch could look better"): open, rising, closed, falling - black-edged
  // wings with their pale tip spots, the body between; O light, o main, k edge, w spot, b body
  monarch: [3, BFLY2, { O: [252, 168, 64], o: [226, 104, 30], k: [40, 26, 34], w: [244, 236, 220], b: [30, 22, 28] }],
  blueWing: [3, BFLY2, { O: [176, 214, 255], o: [96, 150, 230], k: [30, 38, 76], w: [236, 244, 255], b: [26, 30, 52] }],
  sulphur: [3, BFLY2, { O: [255, 226, 110], o: [236, 176, 34], k: [44, 30, 30], w: [255, 246, 200], b: [36, 26, 28] }],
  // the rabbit, facing east (the owner, 11-21: "the pink in its ears back and look a little better"): sitting up, the
  // leap, stretched out in the air, landing - a frame's third number is its own anchor column
  rabbit: [5, [['....oo...|...opo...|...opoo..|..oBLLLeo|WoBBBLLLo|.oBBBBcc.|.oDDoDco.', 7], ['.....oo...|....opo...|....opooo.|...oBLLLeo|..oBBBLLL.|WoBBBBcc..|.oDDocc...|oD........', 8],
    ['....oo......|.....opooo..|..oooBBLLLeo|WoBBBBBLLLL.|.oDBBBBccoL.|oD.oooo...o.', 8, 6], ['.....oo..|....opo..|WoooopLo.|.oBBBLLeo|.oBBBBLLo|..oDBBcc.|...oD.co.', 7, 4]],
    { o: [62, 42, 44], B: [162, 122, 82], L: [200, 164, 120], D: [118, 86, 60], c: [238, 222, 198], W: [252, 248, 240], p: [230, 150, 148], e: [26, 22, 28] }] };
// a landed gull (12-03): 4 standing, wings folded, 5 pecking, 6 a step - here, so the chunks' art stays the same
function gullGround() {
  const G = ramp('#eceef0', 5, 3, { dark: 0.38 }), W = ramp('#a6b0be', 5, 2, { light: 0.55 }), Y = ramp('#eab83a', 4, 2), out = [];
  for (let f = 4; f < 7; f++) {
    const p = new Pen(30, 26, 15, 23), pk = f === 5, st = f === 6, h = pk ? [19.6, 17.8] : [18.4, 12.8], t = pk ? 0.18 : -0.07;
    for (const [l, e] of st ? [[13.4, 11.8], [15, 16.4]] : [[13.4, 13.2], [15, 15.1]]) { p.line([l, 18], [e, 21.6], Y[1]); p.dot(e + 1, 21.6, Y[1]); }
    p.poly([[11, 14.6], [6.2, pk ? 12.6 : 13.4], [6.4, 15.4], [11, 16.8]], W, { k: 0.5, pat: (u) => (u < 7.8 ? -0.5 : 0) });
    p.ell(14, 16, 4.8, 2.6, G, { a: t, k: 0.62, pat: (u, v) => (v > 0.4 ? -0.15 : 0) });
    p.ell(13.4, 15.1, 3.9, 1.7, W, { a: t, k: 0.5 });
    p.cap([16.8, 15.4], h, 1.5, 1.4, G, { k: 0.62 }); p.ell(h[0], h[1], 1.9, 1.7, G, { k: 0.7 }); p.dot(h[0] + 0.6, h[1] - 0.5, [38, 34, 44]);
    p.line([h[0] + 1.6, h[1] + 0.4], [h[0] + 3.8, h[1] + (pk ? 1.6 : 0.8)], Y[2]); p.dot(h[0] + 3.4, h[1] + (pk ? 1.8 : 1.1), Y[1]);
    out.push(trim(p.done({ flag: 0 }), 0));
  }
  return out;
}
const EXTRA = { seagull: { n: 3, make: gullGround, ground: [4, 5, 6], takeoff: 1, air: [0, 3] } };
const XCACHE = new Map();
export function critterFrames(kind, left = false) {
  const x = EXTRA[kind];
  if (!x) return critterFrames0(kind, left);
  const key = kind + (left ? '<' : '>');
  let fr = XCACHE.get(key);
  if (!fr) { const more = left ? critterFrames(kind).slice(-x.n).map(mirror) : x.make(); fr = critterFrames0(kind, left).concat(more); XCACHE.set(key, fr); }
  return fr;
}
const ACACHE = new Map();
export function critterArt(kind, left) {
  const key = kind + (left ? '<' : '>');
  let fr = ACACHE.get(key);
  if (fr !== undefined) return fr;
  const D = CART[kind], old = critterFrames(kind);
  if (D) {
    const flagOf = (f) => { const g = old[f % old.length]; for (let i = 0; i < g.w * g.h; i++) if (g.col[i * 4 + 3]) return g.flag[i]; return 0; };
    fr = D[1].map(([art, ay, axf], f) => {
      const rows = art.split('|'), w = Math.max(...rows.map((r) => r.length)), G = new GBuf(w, rows.length), flag = flagOf(f);
      G.ax = axf ?? D[0]; G.ay = ay;
      // (each pixel faces the camera and a little up: the tones are in the picture; z its height over the anchor, in world px)
      rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const c = (D[2] || CP)[r[x]]; if (c) G.put(x, y, c, [0, 0.55, 0.83], Math.max(0, (ay - y) * 2), null, flag); } });
      const M = left ? mirror(G) : G;
      M.ap = 2;
      return M;
    });
  } else if (TIDY.has(kind)) { fr = critterFrames(kind, !!left).map(tidyDown); if (fr.some((g) => !g)) fr = null; }
  else fr = null;   // (the leaves, the motes, the rings on the water: as painted, halved by the game)
  ACACHE.set(key, fr);
  return fr;
}
export function critterSprite(kind, frame = 0, left = false) {
  const k = CRITTERS[kind] ? kind : 'pigeon';
  const fr = (ART_PX === 2 && critterArt(k, !!left)) || critterFrames(k, !!left);
  return copySprite(fr[((frame | 0) % fr.length + fr.length) % fr.length]);
}
export function critterInfo(kind) { const d = CRITTERS[kind], x = EXTRA[kind]; return d ? { frames: d.frames + (x ? x.n : 0), fps: d.fps, fly: !!d.fly, alt: d.alt || null, shadow: d.shadow || 0, ground: (x && x.ground) || d.ground || null, air: (x && x.air) || d.air || null, takeoff: x ? x.takeoff : d.takeoff } : null; }
export function critterShadow(r = 3) { return copySprite(shadowBlob(r)); }

// drop the cached voxel models (a worker under memory pressure; sprites already made stay valid)
// ---- rides ----------------------------------------------------------------------------------------------------
// The Ferris wheel's gondolas go round (the static wheel is baked without them) and a flight's balloon crosses the
// sky: both drawn as the static wheel and the field's balloons draw them. A balloon is a big model (154 x 154 x 266
// voxels): made once for its sprite and not kept.
export const rideKey = (kind, v = 0) => `R|${kind === 'balloon' ? 'b' : 'c'}|${(v | 0) & 3}`;
export function rideSprite(kind, v = 0) {
  const c = (v | 0) & 3;
  if (kind === 'balloon') return trimSprite(ART.hotAirBalloon(c, 1).render(0, { dither: 0.3, px: ART_PX }));
  return objRender('cab' + c, () => ART.ferrisCab(c), 0, 1);
}

// ---- foraging (shared/foraging.js) ----------------------------------------------------------------------------------
// What you can pick where it grows (the host draws it while the spot isn't picked bare): the mushrooms as the forage
// art draws them on the forest floor, on a log or at a stump (client/art2/forage.js groundSprite), and the tidepools'
// golden sea star, lit from within. v: one of four looks.
export const forageKey = (art, v = 0) => `F|${art}|${(v | 0) & 3}`;
export function forageSprite(art, v = 0) { return art === 'star' ? ART.starfish('#f0c040', 6, 1 + ((v | 0) & 3), 1) : forageGround(art, (v | 0) & 3); }

export function clearActorCaches() { for (const c of [MODELS, ANIMAL_MODELS, OBJ_MODELS, TRAIN_MODELS]) c.clear(); LIGHTS.clear(); SHAPES.clear(); }

// ---- one table for the workers: sprite(kind, args) and its cache key --------------------------------------------
export const SPRITES = { vehicle: vehicleSprite, animal: animalSprite, crate: crateSprite, bag: bagSprite, ball: ballSprite, proj: projSprite, train: trainCarSprite, fx: fxSprite, muzzle: muzzleSprite, tracer: tracerSprite, wake: wakeSprite, critter: critterSprite, ride: rideSprite, forage: forageSprite };
export const KEYS = { vehicle: vehicleKey, animal: animalKey, crate: crateKey, bag: bagKey, ball: ballKey, proj: projKey, train: trainKey, fx: fxKey, muzzle: muzzleKey, tracer: tracerKey, wake: wakeKey, critter: critterKey, ride: rideKey, forage: forageKey };
