// Master's looks, drawn (shared/rules-looks.js FINISHES, TRAILS): a weapon in a finish, a vehicle in one, a trail behind
// someone on the move. Loaded the first time one is in view - by the page for a trail (game/host.js), by a sprite worker
// for a finish (game/worker.js) - so a page with no Master in sight pays nothing; in no budget of the page's, and not in
// the art's hash (no baked chunk has any of it).
//   arm(ITEMS, kind, n, draw)   draw() with the held item `kind` in finish n: its metal takes the finish, its grip goes
//                               to black lacquer - the same model, lit by the same light (items.js)
//   car(C, a, tint, render)     a vehicle's sprite: its compact model (game/actors.js) at heading a with the paint in the
//                               finish - the light runs over it as it turns
//   trail(host, F)              once a frame: sheds and draws the trails of the people in view
import { GBuf, F_NOCAST, ART_PX } from './gbuf.js';
import { PF } from '../../shared/constants.js';

const TAU = Math.PI * 2;
const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, sat = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
const mix = (a, b, k) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k));
// a ramp of n steps through the stops, dark to light
const steps = (S, n) => Array.from({ length: n }, (_, i) => { const t = (i / Math.max(1, n - 1)) * (S.length - 1), k = Math.min(S.length - 2, Math.floor(t)); return mix(S[k], S[k + 1], t - k); });
const hsl = (h, s, l) => { const f = (k) => { const q = (k + h * 12) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); }; return [f(0), f(8), f(4)]; };

const GOLD = [[66, 34, 10], [128, 78, 18], [196, 134, 34], [240, 190, 72], [255, 232, 150], [255, 250, 224]];
const RED = [[34, 4, 12], [86, 12, 24], [150, 24, 36], [206, 48, 46], [248, 112, 84], [255, 206, 170]];
const CHROME = [[26, 32, 44], [62, 74, 92], [118, 134, 154], [182, 196, 212], [232, 240, 248], [255, 255, 255]];
const RAMP = [null, GOLD, null, RED, CHROME];   // (2: the foil, no ramp of its own)
const LACQ = [[12, 10, 16], [26, 22, 32], [44, 38, 54], [74, 66, 90], [128, 118, 150]];
// a foil: every step of the light another colour, turned by `at` (0-1)
const foil = (n, at) => Array.from({ length: n }, (_, i) => { const t = i / Math.max(1, n - 1); return hsl((((0.74 + at - t * 0.62) % 1) + 1) % 1, 0.62 - t * 0.12, 0.2 + t * 0.7); });
const metalOf = (n, len, at = 0) => (n === 2 ? foil(len, at) : steps(RAMP[n] || GOLD, len));

// ---- a weapon in the hand ------------------------------------------------------------------------------------------------
const ARMS = new Map(), WHOLE = new Set(['bat', 'crowbar', 'nightstick', 'rocketLauncher']);   // (one piece, no metal to speak of: the lot of it but its grip)
export function armOf(ITEMS, kind, n) {
  const key = `${kind}|${n}`;
  let D = ARMS.get(key);
  if (D) return D;
  const src = ITEMS[kind];
  D = { ...src, parts: src.parts.map((p, i) => {
    const mid = p.m[p.m.length >> 1], metal = lum(mid) >= 52 && (WHOLE.has(kind) || sat(mid) < 46);
    // (a foil: each part of it a little further round the colours, so the gun reads as one sheet folded over it)
    return { ...p, m: metal ? metalOf(n, p.m.length, (i % 5) * 0.09) : p.e ? p.m : steps(LACQ, p.m.length) };
  }) };
  ARMS.set(key, D);
  return D;
}
export function arm(ITEMS, kind, n, draw) {
  const was = ITEMS[kind];
  if (!was) return draw();
  ITEMS[kind] = armOf(ITEMS, kind, n);
  try { return draw(); } finally { ITEMS[kind] = was; }
}

// ---- a vehicle --------------------------------------------------------------------------------------------------------------
// The model is drawn once with its paint in a ramp of colours nothing else has (one a step of the light), then every
// pixel of paint is given its colour by the step it had, where it is on the body and which way the body faces: a foil's
// colours sweep over it from nose to tail and turn as it turns; gold and lacquer carry two bands of shine that slide.
const EDGE = [null, [44, 24, 10], [30, 24, 52], [26, 6, 14], [18, 22, 32]];
const TAG = (i) => [7, 3, 200 + i];   // (step i's stand-in; a paint has 5 to 9)
export function car(C, a, tint, render) {
  const n = tint - 100, at = a / TAU, L = Math.max(2, ...C.mats.map((M) => (M && M.paint ? M.ramp.length : 0)));
  const G = render({ ...C, mats: C.mats.map((M) => (M && M.paint ? { ...M, ramp: M.ramp.map((_, i) => TAG(i)) } : M)) });
  const ca = Math.cos(a), sa = Math.sin(a), k = G.ap || 1, col = G.col, R = n === 2 ? null : steps(RAMP[n] || GOLD, L + 3), top = L - 1;
  for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) {
    const o = (y * G.w + x) * 4;
    if (!col[o + 3] || col[o] > 9 || col[o + 1] > 6) continue;
    if (col[o] !== 7 || col[o + 1] !== 3 || col[o + 2] < 200) { if (col[o + 2] > 24) { const e = EDGE[n] || EDGE[1]; col[o] = e[0]; col[o + 1] = e[1]; col[o + 2] = e[2]; } continue; }   // (the outline and the seams: the paint's own shade, darkened)
    const i = col[o + 2] - 200, dx = (x - G.ax) * k, dy = (y - G.ay) * k, u = dx * ca + dy * sa * 1.2, v = dy * ca - dx * sa;   // (along the body, across it)
    let c;
    if (n === 2) { const t = i / top; c = hsl((((0.66 + at * 1.5 + u * 0.004 + v * 0.0032 - t * 0.16) % 1) + 1) % 1, 0.5 - t * 0.08, 0.24 + t * 0.6); }
    else { const b = (((u + v * 0.7) * 0.021 + at * 2) % 1 + 1) % 1; c = R[Math.min(R.length - 1, i + (b < 0.09 ? 3 : b < 0.15 ? 2 : b < 0.55 ? 1 : 0))]; }
    col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2];
  }
  return G;
}

// ---- a trail -----------------------------------------------------------------------------------------------------------------
// A pool of motes, nothing made while they fly: one for every `per` px someone covers on foot, shed at their heels and
// left where they fell - drifting, rising or sinking, twinkling from a flare to a point. At most `most` people shed at
// once (the nearest: the page's list is in view already), and Settings' "fewer particles" halves them.
export const TR = { n: 160, per: 13, life: 0.55, more: 0.65, from: 45, most: 8, drift: 12 };
const COL = [null,
  { c: [[255, 214, 92], [255, 236, 160], [226, 156, 44]], up: -9 },
  { c: [[150, 206, 255], [255, 176, 226], [170, 255, 216], [206, 176, 255]], up: 5 },
  { c: [[255, 120, 40], [255, 74, 40], [255, 190, 90]], up: 26 },
  { c: [[255, 84, 112], [255, 208, 64], [72, 208, 255], [128, 232, 112], [206, 124, 255]], up: -16 },   // (confetti: coming down)
];
const SHAPE = [
  [[0, 0, 2], [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-2, 0, 0], [2, 0, 0], [0, -2, 0], [0, 2, 0]],   // a flare
  [[0, 0, 2], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0]],                                                   // a glint
  [[0, 0, 1]],                                                                                                    // a point
];
const KEYS = COL.map((C, t) => C && C.c.map((_, k) => SHAPE.map((__, f) => `lkmote|${t}|${k}|${f}`)));
export function mote(t, k, f) {
  const G = new GBuf(5, 5), col = COL[t].c[k], up = [0, 0, 1];
  G.ap = ART_PX; G.ax = 2; G.ay = 2;
  for (const [x, y, w] of SHAPE[f]) { const c = w === 2 ? [255, 250, 236] : w ? col : mix(col, [0, 0, 0], 0.35); G.put(2 + x, 2 + y, c, up, 1, [c[0], c[1], c[2], w === 2 ? 250 : w ? 220 : 120], F_NOCAST); }
  return G;
}
const MAKE = COL.map((C, t) => C && C.c.map((_, k) => SHAPE.map((__, f) => () => mote(t, k, f))));
const OFF = PF.DEAD | PF.DOWN | PF.STUN | PF.INVEH | PF.GHOST | PF.KNEEL;   // (no trail: on the ground, in a vehicle, out of a match and unseen, at a line or beside someone)
let P = null, pi = 0;
const WHO = new Map();   // a person's id -> where they were { x, y, acc, at }
export function trail(host, F, rand = Math.random) {
  const dt = Math.min(0.1, Math.max(0, F.dt || 0.016)), now = F.now;
  let n = 0;
  for (const p of F.peds || []) {
    const t = p.d && p.d.tr;
    if (!t || !COL[t] || n >= TR.most) continue;
    n++;
    let w = WHO.get(p.id);
    if (!w) WHO.set(p.id, (w = { x: p.rx, y: p.ry, acc: 0, at: now }));
    const dx = p.rx - w.x, dy = p.ry - w.y, d = Math.hypot(dx, dy), gone = now - w.at > 0.4 || d > 90;   // (back in view, or moved there: no line across the street)
    w.x = p.rx; w.y = p.ry; w.at = now;
    if (gone || (p.flags & OFF) || d < TR.from * dt) continue;
    if (!P) P = Array.from({ length: TR.n }, () => ({ on: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, k: 0, s: 0 }));
    w.acc = Math.min(6, w.acc + (d / TR.per) * (F.fx && F.fx.thin ? 0.5 : 1));
    for (; w.acc >= 1; w.acc--) {
      const o = P[pi = (pi + 1) % TR.n], u = rand(), ux = dx / d, uy = dy / d, side = (rand() - 0.5) * 13;
      o.on = t; o.x = p.rx - dx * u - ux * 9 - uy * side; o.y = p.ry - dy * u - uy * 9 + ux * side * 0.7; o.z = (p.rz || 0) + 3 + rand() * 20;
      o.vx = (rand() - 0.5) * TR.drift - ux * 8; o.vy = (rand() - 0.5) * TR.drift - uy * 8; o.vz = COL[t].up * (0.6 + rand() * 0.8);
      o.max = o.life = TR.life + rand() * TR.more; o.k = Math.floor(rand() * COL[t].c.length); o.s = Math.floor(rand() * 8);
    }
  }
  if (WHO.size > 64) for (const [id, w] of WHO) if (now - w.at > 2) WHO.delete(id);
  if (!P) return 0;
  const E = host && !F.sub && host.E, o_ = E && host.opts;
  if (o_) { o_.alpha = 1; o_.flash = 0; o_.xray = false; o_.shadow = false; o_.tint = null; o_.flipX = false; o_.air = true; }
  let lit = 0;
  for (const q of P) {
    if (!q.on) continue;
    q.life -= dt;
    if (q.life <= 0) { q.on = 0; continue; }
    q.x += q.vx * dt; q.y += q.vy * dt; q.z = Math.max(1, q.z + q.vz * dt);
    lit++;
    const u = 1 - q.life / q.max, b = (Math.floor(now * 11) + q.s) & 3;
    if (!E || (u > 0.72 && b === 0)) continue;   // (a blink as it goes)
    const f = u < 0.12 ? 0 : u < 0.6 ? (b === 0 ? 0 : 1) : 2, key = host._conv(KEYS[q.on][q.k][f], MAKE[q.on][q.k][f], true);
    if (key) { E.drawSprite(key, q.x, q.y, q.z, o_); if (host.n) host.n.drawn++; }
  }
  if (o_) { o_.air = false; o_.shadow = true; }
  return lit;
}
export const _test = { reset() { P = null; pi = 0; WHO.clear(); }, motes: () => P || [] };
