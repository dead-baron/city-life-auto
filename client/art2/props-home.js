// Art v2 furniture for inside your own home (H64; the owner's HO2 sheet: beds, sofas, tables, kitchens, the bathroom,
// the TV, wardrobes, safes, shelves, plants): voxel models (voxel.js), one per piece of a home's plan
// (shared/homelayout.js), furnished by the home's price tier - 0 a trailer's worn odds and ends, 1 an apartment's, 2 a
// house's, 3 a mansion's. Only client/render/homeart2.js loads this (lazily, the first time you go inside with art v2
// on): it is in neither the page's code nor the chunk bake's.
//
// Each maker takes the piece's footprint (w along x, d along y, world px) and the tier and returns a Vox whose front
// faces +y (south, toward the camera); homeart2.js turns it to face the room (a couch toward the TV).
import { Vox } from './voxel.js';
import { MAT, ramp } from './palette.js';
import { F_GLASS, F_NOCAST, hash } from './gbuf.js';

const R = (h, n = 6, k) => ramp(h, n, k);
// the woods, fabrics and fittings by tier
export const LOOK = [
  { wood: '#7a5c40', dark: '#4e3a2a', fab: '#7a7464', cover: '#56607a', cover2: '#8a8a7a', sheet: '#d6d0bc', cab: '#d8d0b4', top: '#b4aa96', handle: '#9a9a96', metal: '#9a9e9e', fridge: '#e4e0d0', accent: '#a8743e' },
  { wood: '#8a6440', dark: '#5a3d2a', fab: '#3f6a4e', cover: '#3e5a8a', cover2: '#2e4a78', sheet: '#ecebe4', cab: '#3f6a52', top: '#dcd8cc', handle: '#c8b070', metal: '#a8aeb4', fridge: '#eceae4', accent: '#c87a3a' },
  { wood: '#a06c42', dark: '#5a3824', fab: '#b0562e', cover: '#3e6a3e', cover2: '#2e5a30', sheet: '#f2f0e8', cab: '#7a5434', top: '#e6e2d4', handle: '#d8b050', metal: '#b4bac2', fridge: '#d8dce0', accent: '#d8a040' },
  { wood: '#5e3426', dark: '#3a1e16', fab: '#2e4a3c', cover: '#8a1e2a', cover2: '#6a1420', sheet: '#f6f2e6', cab: '#efece4', top: '#f4f2ee', handle: '#e8c050', metal: '#c8ccd2', fridge: '#c4c8ce', accent: '#e8c050' },
];
const L4 = (t) => LOOK[Math.max(0, Math.min(3, t | 0))];
const grain = (k = 0.6) => (x, y, z) => (hash(Math.round(x / 3), Math.round(z), 11) > 0.8 ? -k : 0);

// ---- the bedroom ----------------------------------------------------------------------------------------------------
// a bed against the wall behind it (its head to the north): the frame, the mattress, two pillows, the covers turned
// down; a trailer's a bare mattress on a low frame, a mansion's a four-poster with gold trim
export function bed(w = 64, d = 64, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, tier >= 3 ? 56 : 30);
  const fr = m.mat({ ramp: R(P.wood), k: 3, shade: grain() }), mat = m.mat({ ramp: R(P.sheet), k: 3 }), pil = m.mat({ ramp: R('#f4f2ea'), k: 4 });
  const cov = m.mat({ ramp: R(P.cover), k: 3, shade: tier === 1 ? (x, y) => ((Math.round(x) % 8 < 2 || Math.round(y) % 8 < 2) ? -0.9 : 0) : tier >= 3 ? (x, y) => (hash(Math.round(x / 4), Math.round(y / 4), 3) > 0.7 ? 0.6 : 0) : (x, y) => (hash(Math.round(x / 6), Math.round(y / 6), 5) > 0.75 ? -0.5 : 0) });
  const trim = m.mat({ ramp: R(P.accent), k: 3 });
  const low = tier === 0 ? 4 : 8;
  if (tier > 0) m.box(1, 2, 0, w - 1, d - 1, low, fr);                      // the frame
  m.box(3, 4, low, w - 3, d - 3, low + 7, mat);                             // the mattress
  m.box(3, 18, low + 5, w - 3, d - 2, low + 9, cov);                        // the covers, down over the sides
  m.box(3, 18, low + 9, w - 3, 22, low + 10, mat);                          // turned down
  if (tier >= 2) m.box(3, d - 12, low + 9, w - 3, d - 4, low + 10, trim);   // a throw across the foot
  const pw = (w - 12) / 2;
  m.box(5, 6, low + 7, 5 + pw, 16, low + 11, pil); m.box(w - 5 - pw, 6, low + 7, w - 5, 16, low + 11, pil);
  if (tier > 0) { m.box(0, 0, 0, w, 3, tier >= 2 ? 28 : 22, fr); m.box(0, d - 3, 0, w, d, low + 6, fr); }   // the headboard and the foot
  if (tier >= 2) m.box(2, 0, tier >= 3 ? 24 : 26, w - 2, 3, tier >= 3 ? 26 : 28, trim);
  if (tier >= 3) for (const [x, y] of [[0, 0], [w - 3, 0], [0, d - 3], [w - 3, d - 3]]) { m.box(x, y, 0, x + 3, y + 3, 54, fr); m.box(x, y, 54, x + 3, y + 3, 56, trim); }
  if (tier >= 3) { m.box(0, 0, 52, w, 3, 54, fr); m.box(0, d - 3, 52, w, d, 54, fr); }
  return m;
}
// the wardrobe: tall, two (or three) doors, handles; a trailer's a steel locker
export function wardrobe(w = 64, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 62), n = w > 70 ? 3 : 2, dw = w / n;
  const b = m.mat({ ramp: R(tier === 0 ? '#6a7a6a' : P.wood), k: 3, shade: (x, y, z) => (y > d - 3 && (x % dw) < 2 ? -1.3 : tier === 0 && y > d - 3 && Math.floor(z / 2) % 2 === 0 && z > 44 && z < 54 ? -1 : tier > 0 ? grain(0.4)(x, y, z) : 0) });
  const h = m.mat({ ramp: R(P.handle), k: 4 }), top = m.mat({ ramp: R(P.dark), k: 3 });
  m.box(1, 8, 0, w - 1, d - 1, 58, b);
  m.box(0, 7, 56, w, d, 60, top);
  if (tier > 0) {   // (a plinth, each door's two panels sunk in it, a coping round the top)
    m.box(1, 8, 0, w - 1, d, 4, top);
    const sunk = m.mat({ ramp: R(P.wood), k: 2, shade: grain(0.4) });
    for (let i = 0; i < n; i++) for (const [z0, z1] of [[8, 24], [38, 52]]) m.box(i * dw + 6, d - 2, z0, (i + 1) * dw - 5, d - 1, z1, sunk);
    m.box(4, 11, 60, w - 4, d - 4, 61, m.mat({ ramp: R(P.wood), k: 3, shade: grain(0.6) }));
    if (tier >= 3) m.box(0, d - 1, 54, w, d, 56, m.mat({ ramp: R(P.accent), k: 3 }));
  }
  for (let i = 0; i < n; i++) { const cx = Math.round((i + (i % 2 ? 0.18 : 0.8)) * dw); m.box(cx, d - 1, 27, cx + 2, d, 36, h); }
  if (tier === 0) m.box(1, 8, 0, w - 1, d - 1, 3, top);
  return m;
}
// the safe: heavy steel, a dial and a handle on its door
export function safe(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 34);
  const b = m.mat({ ramp: R(tier >= 3 ? '#3a3e48' : '#5a606a'), k: 3, shade: (x, y, z) => (y > d - 4 && (Math.abs(x - 5) < 0.6 || Math.abs(x - (w - 5)) < 0.6 || Math.abs(z - 4) < 0.6 || Math.abs(z - 28) < 0.6) ? -1.2 : 0) });
  const dial = m.mat({ ramp: MAT.chrome || R('#c8ccd2'), k: 4 }), hd = m.mat({ ramp: R('#d8b050'), k: 4 });
  m.box(4, 8, 0, w - 4, d - 2, 32, b);
  m.cyl('y', w / 2 - 3, 0, 18, 4.2, d - 2, d, dial);
  m.box(w - 10, d - 2, 10, w - 8, d, 16, hd);
  return m;
}

// ---- the kitchen ---------------------------------------------------------------------------------------------------
// a run of counters along the wall: the hob and the oven first, then the sink, then worktop with this and that on it;
// the wall cupboards over it (a mansion's in white, a house's in wood, an apartment's green, a trailer's worn cream)
export function counter(w = 96, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 66), n = Math.max(1, Math.round(w / 32));
  // (12-30: door seams, sunk panels, handles, a hood over the hob and a plinth, each two px wide - they were one, and fell between the game's pixels)
  const cab = m.mat({ ramp: R(P.cab), k: 3, shade: (x, y, z) => { if (y < d - 2) return 0; const q = x % 16; return q < 2 || (z >= 20 && z < 22) ? (tier % 3 ? -2 : -1.3) : q >= 5 && q < 13 && z > 6 && z < 17 ? 1 : 0; } });
  const top = m.mat({ ramp: R(P.top), k: 4, shade: tier >= 3 ? (x, y) => (hash(Math.round(x / 2), Math.round(y / 2), 8) > 0.88 ? -0.8 : 0) : null });
  const ring = m.mat({ ramp: R('#2a2a30'), k: 2 }), hot = m.mat({ ramp: R('#e85a30', 5, 3), k: 3, emi: [255, 110, 50, 70] });
  const cab2 = m.mat({ ramp: R(tier === 0 ? '#d8d2c0' : '#b4bac2'), k: 3 }), oven = m.mat({ ramp: R('#2a2c34'), k: 2, flag: F_GLASS }), chrome = m.mat({ ramp: R('#c8ccd2'), k: 4 }), sinkM = m.mat({ ramp: R('#9aa4ac'), k: 2 });
  const up = m.mat({ ramp: R(P.cab), k: 3, shade: (x, y, z) => { if (y < 9) return 0; const q = x % 16; return q < 2 ? (tier % 3 ? -2 : -1.3) : q >= 5 && q < 13 && z > 47 && z < 61 ? 1 : 0; } }), hd = m.mat({ ramp: R(P.handle), k: 4 });
  m.box(0, 6, 0, w, d, 26, cab); m.box(0, 4, 26, w, d, 29, top);
  m.box(0, d - 1, 0, w, d, 4, ring); m.box(32, 0, 40, w, 10, 64, up);
  for (let x = 32; x < w; x += 16) { m.box(x + 12, 10, 42, x + 14, 11, 47, hd); if (x > 32 + 30 || w <= 64) m.box(x + 12, d - 1, 11, x + 14, d, 16, hd); }
  { const hood = m.mat({ ramp: R(tier === 0 ? '#b0a890' : '#aab2ba'), k: 3 }); m.box(3, 0, 40, 29, 12, 44, hood); m.box(3, 11, 41, 29, 12, 43, ring); m.box(8, 0, 44, 24, 8, 64, hood); m.box(8, 7, 44, 10, 8, 64, chrome); }
  if (tier >= 2) m.box(34, 9, 39, w - 2, 10, 40, m.mat({ ramp: R('#fff0c8', 5, 3), k: 4, emi: [255, 220, 150, 70] }));   // (a light under the cupboards)
  for (let i = 0; i < n; i++) {
    const x0 = i * 32;
    if (i === 0) {   // the hob over the oven
      for (const [dx, dy] of [[8, 11], [22, 11], [8, 22], [22, 22]]) m.cyl('z', x0 + dx, dy, 0, 4, 29, 30, ring, 2, tier >= 2 && dx === 8 && dy === 22 ? hot : ring);
      m.box(x0 + 2, d - 1, 4, x0 + 30, d, 26, cab2); m.box(x0 + 6, d - 1, 7, x0 + 26, d, 17, oven); m.box(x0 + 6, d - 1, 18, x0 + 26, d, 20, chrome); for (let k = 0; k < 4; k++) m.box(x0 + 6 + k * 6, d - 1, 22, x0 + 8 + k * 6, d, 24, ring);
    } else if (i === 1) {   // the sink and its tap
      m.box(x0 + 6, 9, 24, x0 + 26, 25, 29, sinkM); m.box(x0 + 8, 11, 25, x0 + 24, 23, 29, 0);
      m.box(x0 + 15, 5, 29, x0 + 17, 8, 36, chrome); m.box(x0 + 15, 7, 34, x0 + 17, 13, 36, chrome);
    } else if (tier >= 1) {   // a kettle, a board, a bowl of fruit
      const k = hash(i, tier, 4);
      if (k < 0.4) { const kt = m.mat({ ramp: R(tier >= 3 ? '#c8ccd2' : '#c8402e'), k: 3 }); m.cyl('z', x0 + 12, 16, 0, 4.5, 29, 37, kt); }
      else if (k < 0.75) { const bd = m.mat({ ramp: R('#b88a54'), k: 3 }); m.box(x0 + 6, 10, 29, x0 + 24, 22, 31, bd); }
      else { const fr = m.mat({ ramp: R('#e8a030'), k: 3 }), ap = m.mat({ ramp: R('#c83a30'), k: 3 }); m.cyl('z', x0 + 16, 16, 0, 6, 29, 32, top); m.ell(x0 + 14, 15, 33, 2.5, 2.5, 2.5, fr); m.ell(x0 + 18, 17, 33, 2.5, 2.5, 2.5, ap); }
    }
  }
  return m;
}
// the fridge: tall, two doors, handles; magnets on a cheap one, brushed steel on a mansion's
export function fridge(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 66), fr = d - 2;
  const b = m.mat({ ramp: R(P.fridge), k: 3 }), gap = m.mat({ ramp: R('#3a3e46'), k: 2 }), h = m.mat({ ramp: R(tier >= 2 ? '#7a828c' : '#b8bcc2'), k: tier >= 2 ? 2 : 4 }), foot = m.mat({ ramp: R('#2a2c32'), k: 2 });
  m.box(4, 6, 0, w - 4, fr - 1, 4, foot); m.box(4, 6, 4, w - 4, fr, 62, b);
  if (tier >= 2) {   // two tall doors over a drawer, water and ice in the left one
    m.box(4, fr - 1, 22, w - 4, fr, 24, gap); m.box(w / 2 - 1, fr - 1, 24, w / 2 + 1, fr, 62, gap);
    for (const x of [w / 2 - 4, w / 2 + 2]) m.box(x, fr, 32, x + 2, fr + 1, 52, h);
    m.box(8, fr, 16, w - 8, fr + 1, 18, h);
    m.box(6, fr - 1, 38, 11, fr, 50, gap); m.box(6, fr - 1, 46, 11, fr, 49, m.mat({ ramp: R('#6ad0e8'), k: 3, emi: [90, 200, 240, 60] }));
  } else {   // a freezer over it, the handles by the gap; the door's magnets, a list and a child's drawing under them
    m.box(4, fr - 1, 42, w - 4, fr, 44, gap);
    m.box(w - 10, fr, 46, w - 8, fr + 1, 56, h); m.box(w - 10, fr, 26, w - 8, fr + 1, 40, h);
    m.box(7, fr, 26, 13, fr + 1, 37, m.mat({ ramp: R('#f6f2e2'), k: 4, shade: (x, y, z) => (Math.floor(z / 2) % 2 ? 0 : -0.5) })); m.box(14, fr, 28, 19, fr + 1, 35, m.mat({ ramp: R('#8ac8e8'), k: 3, shade: (x, y, z) => (z < 31 ? 0 : 0.8) }));
    for (const [x, z, c] of [[8, 37, '#e04040'], [15, 35, '#e8c040'], [8, 50, '#40a0e0'], [13, 53, '#50c060']]) m.box(x, fr, z, x + 2, fr + 1, z + 2, m.mat({ ramp: R(c), k: 3 }));
    if (tier === 0) m.box(4, fr, 4, 9, fr + 1, 10, m.mat({ ramp: R('#a87048'), k: 3 }));   // (the rust at its foot)
  }
  m.box(7, 9, 62, w - 7, 13, 64, foot);   // (the coil behind)
  if (tier <= 1) { m.box(8, 16, 62, 18, 24, 66, m.mat({ ramp: R('#b8894e'), k: 3 })); }   // (a cereal box laid on top)
  return m;
}
// the dining table: chairs along both long sides, something on the table by the tier
export function table(w = 64, d = 64, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 34);
  const tp = m.mat({ ramp: R(tier >= 3 ? '#3a2a24' : P.wood), k: 3, shade: grain(0.4) }), leg = m.mat({ ramp: R(P.dark), k: 3 });
  const seat = m.mat({ ramp: R(tier >= 3 ? P.fab : P.wood), k: 3 }), ch = m.mat({ ramp: R(P.dark), k: 3 });
  const inset = 9;
  m.box(inset, inset, 21, w - inset, d - inset, 24, tp);
  for (const [x, y] of [[inset + 1, inset + 1], [w - inset - 3, inset + 1], [inset + 1, d - inset - 3], [w - inset - 3, d - inset - 3]]) m.box(x, y, 0, x + 2, y + 2, 21, leg);
  const nc = Math.max(1, Math.round((w - 2 * inset) / 22));
  for (let i = 0; i < nc; i++) {
    const cx = inset + (i + 0.5) * (w - 2 * inset) / nc;
    m.box(cx - 5, 1, 12, cx + 5, 9, 14, seat); m.box(cx - 5, 1, 14, cx + 5, 3, 30, ch);           // north side, its back to the wall
    m.box(cx - 5, d - 9, 12, cx + 5, d - 1, 14, seat); m.box(cx - 5, d - 3, 14, cx + 5, d - 1, 28, ch);   // south side
    for (const yy of [2, d - 3]) { m.box(cx - 5, yy, 0, cx - 4, yy + 1, 12, ch); m.box(cx + 4, yy, 0, cx + 5, yy + 1, 12, ch); }
  }
  if (tier >= 1) {
    const cx = w / 2, cy = d / 2;
    if (tier >= 2) { const run = m.mat({ ramp: R(tier >= 3 ? '#e8e0cc' : P.accent), k: 3 }); m.box(inset + 4, cy - 5, 24, w - inset - 4, cy + 5, 25, run); }
    const pot = m.mat({ ramp: R('#b8643a'), k: 3 }), lf = m.mat({ ramp: MAT.leaf, k: 4 });
    m.cyl('z', cx, cy, 0, 3, 24, 28, pot); m.ell(cx, cy, 31, 4, 4, 3.5, lf);
    if (tier >= 3) { const cd = m.mat({ ramp: R('#f4ecd0', 5, 3), k: 4, emi: [255, 200, 120, 160], flag: F_NOCAST }); m.box(cx - 14, cy - 1, 24, cx - 12, cy + 1, 31, cd); m.box(cx + 12, cy - 1, 24, cx + 14, cy + 1, 31, cd); }
  }
  return m;
}

// ---- the living room -----------------------------------------------------------------------------------------------
// a couch (w its length): the back along y = 0, the seat facing +y, arms at the ends, cushions, a throw pillow or two
export function couch(w = 64, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 26);
  const f = m.mat({ ramp: R(P.fab), k: 3, shade: tier >= 3 ? (x, y, z) => ((Math.round(x) % 6 === 0 && Math.round(z) % 6 === 3) ? -1 : 0) : (x) => (Math.abs((x - 6) % ((w - 12) / Math.max(1, Math.round(w / 32)))) < 0.7 && x > 7 && x < w - 7 ? -0.9 : 0) });
  const pil = m.mat({ ramp: R(P.accent), k: 3 }), ft = m.mat({ ramp: R(P.dark), k: 2 });
  m.box(1, 4, 0, w - 1, d - 2, 2, ft);
  m.box(1, 3, 2, w - 1, d - 3, 12, f);           // the seat
  m.box(1, 3, 12, w - 1, 11, 24, f);             // the back
  m.box(0, 3, 2, 6, d - 3, 18, f); m.box(w - 6, 3, 2, w, d - 3, 18, f);   // the arms
  if (tier >= 1) { m.box(8, 10, 12, 16, 14, 20, pil); if (w > 40) m.box(w - 16, 10, 12, w - 8, 14, 20, pil); }
  if (tier === 0) { const th = m.mat({ ramp: R('#8a7a5a'), k: 3 }); m.box(w * 0.55, 6, 11, w - 6, d - 3, 13, th); }
  return m;
}
// a screen: off, dark glass with the window's gleam across it; on, a picture (sky, hills, somebody in front of them)
const screenMat = (m, on, glow, w) => m.mat({ ramp: R(on ? '#4a8ac8' : '#2a4a6a'), k: 2, emi: [120, 170, 255, 40 + on * glow], flag: F_NOCAST,
  shade: (x, y, z) => { if (!on) { const g = (x + z * 0.8) % 26; return g < 4 ? 1.6 : g < 8 && g >= 6 ? 0.9 : 0; } const u = x / w, hill = 25 + Math.sin(u * 9) * 3; return Math.hypot(u - 0.6, (z - 29) / w) < 0.09 ? 2.4 : z < hill ? -1 : 1; } });
export function armchair(w = 32, d = 32, tier = 1) { return couch(w, d, tier); }
// the TV: on a low unit, its screen toward the room (a box set in a trailer or an apartment, a flat screen in a house)
export function tv(w = 32, d = 32, tier = 1, on = 0) {
  const P = L4(tier), m = new Vox(w, d, 40);
  const unit = m.mat({ ramp: R(P.dark), k: 3 }), blk = m.mat({ ramp: R('#1e1e24'), k: 2 }), scr = screenMat(m, on, 120, w);
  m.box(1, 8, 0, w - 1, d - 2, 12, unit); m.box(3, d - 3, 3, w - 3, d - 2, 10, blk);
  { const silver = m.mat({ ramp: R('#8a929c'), k: 3 }), led = m.mat({ ramp: R('#50e080'), k: 3, emi: [90, 240, 140, 80] }); m.box(6, d - 3, 4, 18, d - 2, 8, silver); m.box(15, d - 2, 5, 17, d - 1, 7, led); if (w > 40) { m.box(w - 20, d - 3, 3, w - 6, d - 2, 10, unit); m.box(w - 14, d - 2, 6, w - 11, d - 1, 8, silver); } }   // (a player under it, a drawer)
  if (tier <= 1) { const cr = m.mat({ ramp: R(tier ? '#4a4a50' : '#6a5a48'), k: 3 }); m.box(6, 10, 12, w - 6, d - 6, 30, cr); m.box(8, d - 6, 14, w - 8, d - 5, 28, scr); }
  else { m.box(2, 14, 12, w - 2, 18, 34, blk); m.box(3, 18, 14, w - 3, 19, 33, scr); m.box(w / 2 - 3, 12, 12, w / 2 + 3, 16, 14, blk); }
  return m;
}
// a bookshelf: shelves of coloured spines
export function bookshelf(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 58);
  const fr = m.mat({ ramp: R(P.wood), k: 3 }), cols = ['#8a2a2a', '#2a5a8a', '#c8a050', '#3a6a3a', '#6a3a7a', '#d0d0c0', '#a85a2a'].map((c) => m.mat({ ramp: R(c), k: 3 }));
  m.box(2, 8, 0, w - 2, d - 6, 56, fr);
  for (let z = 4; z < 52; z += 13) {
    m.box(4, 10, z, w - 4, d - 6, z + 10, 0);
    for (let x = 4; x < w - 4; x += 3) { const hh = 6 + Math.floor(hash(x, z, 2) * 4); if (hash(x, z, 9) > 0.15) m.box(x, 11, z, x + 2, d - 7, z + hh, cols[Math.floor(hash(x, z, 5) * cols.length)]); }
  }
  return m;
}
// a plant in a pot: a cheap one small, a mansion's a tall palm
export function plant(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, tier >= 3 ? 50 : 36);
  const pot = m.mat({ ramp: R(tier >= 3 ? '#e8e4dc' : '#b8643a'), k: 3 }), lf = m.mat({ ramp: MAT.leaf, k: 4 }), lf2 = m.mat({ ramp: MAT.leafDark, k: 4 });
  const cx = w / 2, cy = d / 2 + 2;
  m.cyl('z', cx, cy, 0, 6, 0, 10, pot); m.cyl('z', cx, cy, 0, 7, 9, 11, pot);
  const top = tier >= 3 ? 44 : 30;
  for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 3 + (k % 3) * 2.5, z = 12 + (k / 9) * (top - 16); m.ell(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, z, 4.5, 4, 3.5, k % 2 ? lf : lf2); }
  m.ell(cx, cy, top - 2, 5, 5, 4, lf);
  m.smooth = 1;
  return m;
}
// the hall table: a narrow console, a lamp on it (lit at night), the keys in a dish
export function hallTable(w = 32, d = 32, tier = 1, on = 0) {
  const P = L4(tier), m = new Vox(w, d, 48);
  const t = m.mat({ ramp: R(P.wood), k: 3 }), lg = m.mat({ ramp: R(P.dark), k: 3 }), base = m.mat({ ramp: R(P.accent), k: 3 });
  const shade = m.mat({ ramp: R('#e8c890', 5, 3), k: 2, emi: [255, 196, 120, 20 + on * 90], flag: F_NOCAST }), dish = m.mat({ ramp: R('#c8ccd2'), k: 3 });
  m.box(2, 10, 24, w - 2, d - 6, 27, t);
  for (const x of [3, w - 5]) for (const y of [11, d - 8]) m.box(x, y, 0, x + 2, y + 2, 24, lg);
  m.box(4, 12, 10, w - 4, d - 8, 12, lg);
  m.cyl('z', 9, 18, 0, 2.5, 27, 38, base); m.cyl('z', 9, 18, 0, 6, 37, 46, shade);
  m.cyl('z', w - 9, 19, 0, 4, 27, 29, dish);
  return m;
}
// the garage's key board: a red tool chest with the keys on hooks on the board over it
export function keyBoard(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 62);
  const red = m.mat({ ramp: R('#b8342e'), k: 3, shade: (x, y, z) => (y > d - 3 && z % 8 < 2 ? -1.4 : 0) }), pb = m.mat({ ramp: R('#a88a5a'), k: 3, shade: (x, y, z) => (Math.floor(x / 2) % 3 === 0 && Math.floor(z / 2) % 3 === 0 ? -1 : 0) }), pull = m.mat({ ramp: R('#c8ccd2'), k: 4 }), blk = m.mat({ ramp: R('#22242a'), k: 2 });
  const key = m.mat({ ramp: R('#d8dce0'), k: 4 }), tags = ['#e8c040', '#40a0e0', '#e05050', '#50c060'].map((c) => m.mat({ ramp: R(c), k: 3 }));
  m.box(4, 12, 3, w - 4, d - 2, 30, red); for (let z = 4; z < 28; z += 8) m.box(8, d - 2, z, w - 8, d - 1, z + 2, pull);   // (drawers with their pulls, castors, tools left on its mat)
  for (const x of [5, w - 9]) m.box(x, d - 6, 0, x + 4, d - 2, 3, blk); m.box(6, 14, 30, w - 6, d - 4, 31, blk); m.box(9, 17, 31, 19, 19, 33, pull); m.box(12, 22, 31, 22, 24, 33, m.mat({ ramp: R('#e8b030'), k: 3 }));
  m.box(2, 0, 34, w - 2, 3, 60, pb);
  for (let k = 0; k < 4; k++) { const x = 6 + k * 6; m.box(x, 3, 50, x + 2, 5, 53, key); m.box(x, 3, 44, x + 2, 5, 50, key); m.box(x, 3, 41, x + 2, 4, 44, tags[k]); }
  void tier;
  return m;
}

// ---- the bathroom --------------------------------------------------------------------------------------------------
// the shower: its tray, the tiled back, the head; a curtain pulled back to one end in a cheap one, a glass panel along
// one side in a good one. Nothing across its front - the side the camera looks in from - so whoever is showering is seen
// (the owner, 12-02: "make sure the showers don't have shower walls blocking the view inside the shower"; the curtain
// half across the front and the good one's glass door hid them)
export function shower(w = 64, d = 32, tier = 1, seed = 0, look = 0, face = 's') {
  const P = L4(tier), m = new Vox(w, d, 64), low = face === 'n';   // (its back to you: a wall to the knee and glass over it, or all you see of it is a slab)
  const tray = m.mat({ ramp: R('#eef0f2'), k: 4, shade: (x, y) => (Math.floor(x / 2) % 3 === 0 && Math.floor(y / 2) % 3 === 0 ? -0.6 : 0) }), tile = m.mat({ ramp: R(tier >= 2 ? '#a8ccd8' : '#b8c4bc'), k: 3, shade: (x, y, z) => (x % 8 < 2 || z % 8 < 2 ? 0.9 : hash(Math.floor(x / 8), Math.floor(z / 8), 5) > 0.7 ? -0.5 : 0) });
  const chrome = m.mat({ ramp: R('#c8ccd2'), k: 4 }), drain = m.mat({ ramp: R('#6a727a'), k: 2 });
  m.box(1, 1, 0, w - 1, d - 1, 3, tray); m.box(1, 1, 3, w - 1, 4, low ? 22 : 60, tile);
  m.box(1, 1, low ? 22 : 60, w - 1, 4, low ? 24 : 62, tray);
  if (!low) { const niche = m.mat({ ramp: R('#4a6a78'), k: 2 }), bt = ['#e8c040', '#50b070', '#d86080'].map((c) => m.mat({ ramp: R(c), k: 3 })); m.box(5, 3, 26, 17, 4, 36, niche); bt.forEach((q, i) => m.box(6 + i * 4, 3, 26, 8 + i * 4, 5, 32 - (i % 2) * 2, q)); m.box(w / 2 - 1, 4, 24, w / 2 + 1, 5, 50, chrome); m.box(w / 2 - 4, 4, 22, w / 2 + 4, 6, 25, chrome); }
  m.box(w / 2 - 1, 4, 50, w / 2 + 1, 10, 52, chrome); m.box(w / 2 - 3, 8, 47, w / 2 + 3, 12, 50, chrome);
  m.box(w / 2 - 1, d / 2 - 1, 2, w / 2 + 1, d / 2 + 1, 3, drain);
  if (tier <= 1) {   // (the rail across the top; the curtain bunched at the left end, its folds)
    const cur = m.mat({ ramp: R(tier ? '#6aa0c8' : '#c8c8b0'), k: 3, shade: (x) => (Math.floor(x / 2) % 2 === 0 ? -0.8 : 0) });
    m.box(1, d - 3, 57, w - 1, d - 1, 59, chrome); m.box(1, d - 6, 8, Math.min(13, w * 0.3), d - 2, 57, cur);
  } else {   // (a glass panel down the right side, front to back, its chrome edge; the front open)
    const gl = m.mat({ ramp: R('#cfe6ee', 5, 3), k: 3, flag: F_GLASS | F_NOCAST });
    m.box(w - 3, 4, 3, w - 2, d - 1, 56, gl); m.box(w - 3, d - 2, 3, w - 1, d - 1, 58, chrome); m.box(w - 3, 4, 56, w - 1, d - 1, 58, chrome);
  }
  void P; void seed; void look;
  return m;
}
export function toilet(w = 32, d = 32) {
  const m = new Vox(w, d, 30);
  const c = m.mat({ ramp: R('#eef0f2'), k: 4 }), in_ = m.mat({ ramp: R('#b8c8d2'), k: 2 }), ch = m.mat({ ramp: R('#c8ccd2'), k: 4 });
  m.box(w / 2 - 8, 4, 10, w / 2 + 8, 11, 28, c); m.box(w / 2 - 9, 4, 27, w / 2 + 9, 12, 29, c);   // the cistern
  m.box(w / 2 - 4, 11, 0, w / 2 + 4, 22, 10, c);
  m.ell(w / 2, 20, 12, 7.5, 9, 4, c); m.ell(w / 2, 20, 14, 5, 6.5, 2.5, in_);
  m.box(w / 2 + 5, 11, 24, w / 2 + 8, 12, 25, ch);
  return m;
}
export function basin(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 34);
  const v = m.mat({ ramp: R(tier >= 2 ? P.wood : '#e4e2da'), k: 3, shade: (x, y) => (y > d - 3 && Math.abs(x - w / 2) < 0.6 ? -1 : 0) }), top = m.mat({ ramp: R('#eef0f2'), k: 4 }), ch = m.mat({ ramp: R('#c8ccd2'), k: 4 }), bowl = m.mat({ ramp: R('#b8c8d2'), k: 2 });
  m.box(3, 8, 0, w - 3, d - 3, 24, v); m.box(2, 6, 24, w - 2, d - 2, 27, top);
  m.ell(w / 2, 17, 26, 8, 6, 2, bowl);
  m.box(w / 2 - 1, 6, 27, w / 2 + 1, 9, 33, ch); m.box(w / 2 - 1, 8, 31, w / 2 + 1, 12, 33, ch);
  return m;
}

// ---- the furniture shop's pieces (H67: shared/homedecor.js; HO2 / HO4) ------------------------------------------------
// a bedside table: two drawers, a little lamp and a book on top (the lamp lit at night)
export function bedside(w = 32, d = 32, tier = 1, on = 0) {
  const P = L4(tier), m = new Vox(w, d, 40);
  const b = m.mat({ ramp: R(P.wood), k: 3, shade: (x, y, z) => (y > d - 9 && (Math.round(z) === 9 || Math.round(z) === 16) ? -1.2 : grain(0.3)(x, y, z)) });
  const knob = m.mat({ ramp: R(P.handle), k: 4 }), base = m.mat({ ramp: R(P.accent), k: 3 }), book = m.mat({ ramp: R('#3a5a8a'), k: 3 });
  const shade = m.mat({ ramp: R('#f0d8a0', 5, 3), k: 2, emi: [255, 200, 120, 20 + on * 110], flag: F_NOCAST });
  m.box(6, 9, 0, w - 6, d - 8, 22, b); m.box(5, 8, 22, w - 5, d - 7, 24, b);
  m.box(w / 2 - 1, d - 8, 12, w / 2 + 1, d - 7, 14, knob); m.box(w / 2 - 1, d - 8, 18, w / 2 + 1, d - 7, 20, knob);
  m.cyl('z', w / 2 - 4, 15, 0, 2, 24, 30, base); m.cyl('z', w / 2 - 4, 15, 0, 5, 30, 38, shade);
  m.box(w / 2 + 3, 13, 24, w / 2 + 10, 20, 26, book);
  return m;
}
// a floor lamp: a weighted base, the pole, a drum shade (lit at night)
export function lamp(w = 32, d = 32, tier = 1, on = 0) {
  const P = L4(tier), m = new Vox(w, d, 62);
  const pole = m.mat({ ramp: R(tier >= 2 ? '#c8a050' : '#3a3a40'), k: 4 }), base = m.mat({ ramp: R(P.dark), k: 3 });
  const shade = m.mat({ ramp: R(tier >= 3 ? '#f4ecd8' : '#e8d4a0', 5, 3), k: 2, emi: [255, 204, 130, 30 + on * 150], flag: F_NOCAST });
  m.cyl('z', w / 2, d / 2, 0, 6, 0, 3, base); m.cyl('z', w / 2, d / 2, 0, 1.2, 3, 50, pole);
  m.cyl('z', w / 2, d / 2, 0, 8, 46, 60, shade);
  return m;
}
// a TV on the wall: the flat screen hung on its bracket over nothing (you walk under it); a little shelf with a box under it
export function walltv(w = 32, d = 32, tier = 1, on = 0) {
  const m = new Vox(w, d, 46);
  const blk = m.mat({ ramp: R('#18181e'), k: 2 }), scr = screenMat(m, on, 130, w), sh = m.mat({ ramp: R(L4(tier).dark), k: 3 });
  m.box(1, 0, 22, w - 1, 3, 42, blk); m.box(2, 3, 23, w - 2, 4, 41, scr);
  m.box(4, 0, 12, w - 4, 6, 14, sh); m.box(9, 1, 14, w - 9, 5, 17, blk);
  return m;
}
// a painting on the wall, in a gilt or a plain frame: three landscapes (hills, the sky, a sun: green by day, at sunset,
// by night - the three it always came in), a portrait, an abstract, a ship at sea (12-16: its look is yours to change -
// shared/homedecor.js looks; one hung before then keeps the picture it had, by where it hangs: homeart2.js)
export function art(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 46), k = ((Math.trunc(look) % 6) + 6) % 6, cx = w / 2;
  const fr = m.mat({ ramp: R(tier >= 2 ? '#d8b050' : '#6a4a2a'), k: 3 });
  const C = [['#7ab0d8', '#5a8a4a', '#f8e8a0'], ['#e8a060', '#8a5a3a', '#f8e8a0'], ['#5a7ab0', '#3a5a4a', '#f8e8a0'], ['#6a4a3a', '#e8c0a0', '#2a2a40'], ['#f2f0e8', '#c8302c', '#2f5a9a'], ['#8ac0e0', '#2f5a8a', '#f2f0e8']][k].map((c) => m.mat({ ramp: R(c), k: 3 }));
  const ink = m.mat({ ramp: R('#3a2a24'), k: 3 }), gold = m.mat({ ramp: R('#e8c040'), k: 3 });
  m.box(4, 0, 20, w - 4, 2, 42, fr);
  m.fill((x, y, z) => {
    const u = x - cx, v = z - 31;
    if (k < 3) return z < 28 + 4 * Math.sin(x * 0.35 + k) ? C[1] : Math.hypot(x - (w - 11), z - 35) < 2.6 ? C[2] : C[0];
    if (k === 3) return Math.hypot(u, v - 2.5) < 3.4 ? C[1] : v < -1 && Math.abs(u) < 6.5 - (v + 9) * 0.25 ? C[2] : v > 4 && Math.hypot(u, v - 4) < 4.2 ? ink : C[0];   // a portrait: the face, the shoulders, the hair
    if (k === 4) return Math.hypot(u + 4, v - 3) < 4 ? C[1] : u > 0 && v < 2 && u < 8 && v > -7 ? C[2] : Math.abs(u - v) < 1 ? ink : Math.hypot(u - 5, v - 5) < 2 ? gold : C[0];   // an abstract: a red sun, a blue block, a black stroke
    return v < -3 + Math.sin(x * 0.9) * 0.8 ? C[1] : Math.abs(u) < 5 && v >= -3 && v < -1 ? ink : (u > -1 && u < 5 - (v + 1) * 0.7 && v >= -1 && v < 7) || (Math.abs(u + 0.5) < 0.6 && v >= -1 && v < 8) ? C[2] : C[0];   // a ship: the sea, her hull, the sail
  }, 6, 2, 22, w - 6, 3, 40);
  void on;
  return m;
}
// a washing machine: white, the round door's glass, the dial
export function washer(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 36);
  const b = m.mat({ ramp: R('#eceae4'), k: 4, shade: (x, y, z) => (y > d - 3 && Math.round(z) === 26 ? -0.9 : 0) }), gl = m.mat({ ramp: R('#5a7a8a'), k: 3, flag: F_GLASS }), rim = m.mat({ ramp: R('#b8bcc2'), k: 4 }), dial = m.mat({ ramp: R('#3a3e46'), k: 3 });
  m.box(4, 6, 0, w - 4, d - 2, 32, b);
  m.cyl('y', w / 2, d - 2, 13, 8, d - 2, d - 1, rim); m.cyl('y', w / 2, d - 2, 13, 6, d - 2, d, gl);
  m.box(w - 11, d - 2, 27, w - 7, d - 1, 30, dial); m.box(7, d - 2, 28, 15, d - 1, 30, dial);
  void tier;
  return m;
}
// a workbench: a thick wooden top on a steel frame, a vice, a pegboard of tools on the wall behind it
export function workbench(w = 64, d = 32, tier = 1) {
  const m = new Vox(w, d, 58);
  const top = m.mat({ ramp: R('#b08a5a'), k: 3, shade: grain(0.4) }), fr = m.mat({ ramp: R('#4a5a6a'), k: 3 }), pb = m.mat({ ramp: R('#a88a5a'), k: 3, shade: (x, y, z) => (Math.round(x) % 4 === 0 && Math.round(z) % 4 === 0 ? -1 : 0) });
  const tool = m.mat({ ramp: R('#c8ccd2'), k: 4 }), red = m.mat({ ramp: R('#b8342e'), k: 3 });
  m.box(2, 8, 20, w - 2, d - 2, 24, top);
  for (const x of [3, w - 6]) for (const y of [9, d - 5]) m.box(x, y, 0, x + 3, y + 3, 20, fr);
  m.box(4, 10, 6, w - 4, d - 4, 8, fr);
  m.box(w - 16, d - 6, 24, w - 6, d - 2, 29, fr); m.box(w - 13, d - 3, 26, w - 9, d, 27, tool);   // the vice
  m.box(2, 0, 28, w - 2, 3, 56, pb);
  for (let k = 0; k < 6; k++) { const x = 6 + k * ((w - 12) / 6); m.box(x, 3, 40, x + 2, 5, 52, k % 3 === 1 ? red : tool); }
  m.box(10, 12, 24, 22, 18, 27, red);   // a toolbox on the top
  void tier;
  return m;
}

// every piece of a plan by its letter (shared/homelayout.js), and whether it faces the room or its own way; the shop's
// pieces by theirs (shared/homedecor.js PIECES: b bedside table, l floor lamp, v wall TV, a painting, w washer, k workbench)
// ---- an apartment block's lobby (H71; HO5) ----------------------------------------------------------------------------
// the mailboxes: a bank of little brass-fronted boxes on the back wall, one for each flat, a slot in each
export function mailboxes(w = 64, d = 32, tier = 1) {
  const m = new Vox(w, d, 44);
  const cab = m.mat({ ramp: R(tier >= 2 ? '#6a4a2e' : '#5a6068'), k: 3 }), door = m.mat({ ramp: R(tier >= 2 ? '#c8a050' : '#a8aeb4'), k: 3, shade: (x, y, z) => ((Math.round(z) % 9 < 1 || Math.round(x) % 10 < 1) ? -1 : 0) });
  const slot = m.mat({ ramp: R('#22262c'), k: 2 });
  m.box(2, 4, 8, w - 2, 14, 42, cab);
  m.box(4, 14, 10, w - 4, 15, 40, door);
  for (let z = 14; z < 40; z += 9) for (let x = 6; x < w - 8; x += 10) m.box(x, 15, z, x + 6, 16, z + 1, slot);
  return m;
}
// the stairs up: a flight of steps climbing away to the back wall, a handrail along its open side
export function stairs(w = 64, d = 64, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 58);
  const tread = m.mat({ ramp: R(tier >= 2 ? '#8a3a32' : '#8a8680'), k: 3, shade: (x, y) => (Math.round(y) % 8 < 1 ? -0.9 : 0) }), side = m.mat({ ramp: R(P.dark), k: 3 }), rail = m.mat({ ramp: R(P.wood), k: 3 });
  for (let i = 0; i < 8; i++) m.box(0, d - (i + 1) * 8, 0, w - 6, d - i * 8, (i + 1) * 6, tread);
  m.box(w - 6, 0, 0, w - 3, d, 10, side);
  for (let i = 0; i < 8; i++) m.box(w - 5, d - (i + 1) * 8, 10, w - 3, d - (i + 1) * 8 + 2, (i + 1) * 6 + 12, rail);
  m.box(w - 6, 0, 52, w - 2, d, 55, rail);
  return m;
}

// ---- the concept's new pieces (H77; the owner's HO6 "inside your home": the games room, the cinema, the kitchen island,
// the sectional, the bath) and the yard's (a patio set, a mower, a lawn chair, a raised bed) ----------------------------
// a pool table: green baize in a wooden rail on turned legs, the six pockets, a few balls and a cue across it
export function poolTable(w = 96, d = 64, tier = 3) {
  const P = L4(tier), m = new Vox(w, d, 30);
  const wood = m.mat({ ramp: R(P.wood), k: 3, shade: grain(0.4) }), felt = m.mat({ ramp: R('#2e7a46'), k: 3, shade: (x, y) => (hash(Math.round(x / 2), Math.round(y / 2), 7) > 0.85 ? -0.3 : 0) });
  const hole = m.mat({ ramp: R('#141414'), k: 2 }), cue = m.mat({ ramp: R('#d8b878'), k: 3 });
  const balls = ['#f4f0e4', '#e8c030', '#2a4ac8', '#c83a2a', '#6a2a8a', '#e87a2a', '#1e1e1e'].map((c) => m.mat({ ramp: R(c), k: 4 }));
  for (const [x, y] of [[6, 8], [w - 10, 8], [6, d - 12], [w - 10, d - 12]]) m.box(x, y, 0, x + 4, y + 4, 20, wood);
  m.box(3, 4, 18, w - 3, d - 4, 22, wood);
  m.box(4, 5, 22, w - 4, d - 5, 26, wood);
  m.box(8, 9, 24, w - 8, d - 9, 26, felt);
  for (const [x, y] of [[8, 9], [w / 2 - 2, 7], [w - 12, 9], [8, d - 13], [w / 2 - 2, d - 11], [w - 12, d - 13]]) m.box(x, y, 25, x + 4, y + 4, 27, hole);
  balls.forEach((b, i) => { const x = w * 0.62 + (i % 3) * 3.5 - (i > 2 ? 1.5 : 0), y = d / 2 - 4 + Math.floor(i / 3) * 3.5; m.ell(x, y, 27.5, 1.6, 1.6, 1.6, b); });
  m.ell(w * 0.3, d / 2, 27.5, 1.6, 1.6, 1.6, balls[0]);
  m.box(w * 0.08, d / 2 + 6, 26, w * 0.32, d / 2 + 7, 27, cue);
  return m;
}
// ---- an arcade's machines (the owner, 11-06: "not just the same arcade cabinet over and over... skeeball would have a
// skeeball machine, air hockey is an air hockey table"; the AC1 / AC2 / AC7 concepts) - each lit from within, so the
// dark hall glows (homeart2.js lights an arcade's floor by them). A run of cabinets, lanes or pinball machines is one
// piece: a machine to each 32 px of it.
const glow = (m, hex, a, k = 3) => m.mat({ ramp: R(hex, 5, 2), k, emi: [...hexRGB(hex), a], flag: F_NOCAST });
const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const TRIM = ['#c8263a', '#2a5ad8', '#e8b820', '#7a3ac8', '#1e9a6a', '#e8602a'];
// the upright video cabinets side by side (STARFALL: client/arcade.js): the side art in its colour, the marquee lit
// over the screen - the attract mode's waves of invaders in their rows, the ship below - the control deck's stick and
// buttons, the coin door's lit slots
// (12-23: every third of a run is a JAYWALKER machine - JAY, as shared/homelayout.js JAY_CAB has it for the server: a
// yellow marquee, and on the screen the station's dark front, two trains on their tracks, the kerb, three lanes of
// cars and the walker waiting to cross)
const JAY = (i) => i % 3 === 2;
export function arcade(w = 32, d = 32, tier = 3, on = 0) {
  const m = new Vox(w, d, 62), n = Math.max(1, Math.round(w / 32)), u = w / n;
  const blk = m.mat({ ramp: R('#16161c'), k: 2 }), deck = m.mat({ ramp: R('#2a2a34'), k: 3 }), cap = m.mat({ ramp: R('#3a3a46'), k: 3 });
  const bg = glow(m, '#0c1640', 60 + on * 60, 2), ship = glow(m, '#5ae0ff', 200), al = ['#ff5a8a', '#ffd23a', '#8aff6a'].map((c) => glow(m, c, 200));
  const coin = glow(m, '#ff8a2a', 160), stick = m.mat({ ramp: R('#e83a3a'), k: 3 });
  const road = glow(m, '#34343e', 60 + on * 60, 2), pave = glow(m, '#8c8c96', 110), train = glow(m, '#e6e8f2', 190);
  for (let i = 0; i < n; i++) {
    const x0 = i * u, vr = n >= 5 && i === n - 1, jay = !vr && JAY(i), tc = vr ? '#2c1658' : jay ? '#3c414c' : TRIM[(i * 5 + (seedOf(w) | 0)) % TRIM.length];   // (a JAYWALKER machine: asphalt grey, the yellow marquee; the last of a row of five or more the VR rig - homelayout.js VR_CAB: deep violet, a magenta marquee, the two duellists and a bolt between them on its screen)
    const side = m.mat({ ramp: R(tc), k: 3, shade: (x, y, z) => (Math.round(z / 6 + y / 9) % 3 === 0 ? 0.7 : 0) }), body = m.mat({ ramp: R(tc, 6, 4), k: 1 });
    const mq = glow(m, vr ? '#ff4ad2' : jay ? '#f2c21b' : tc, 120 + on * 100, 4);
    m.box(x0 + 3, 4, 0, x0 + 6, d - 3, 60, side); m.box(x0 + u - 6, 4, 0, x0 + u - 3, d - 3, 60, side);   // the side panels, their art
    m.box(x0 + 6, 6, 0, x0 + u - 6, 22, 60, body);                       // the cabinet
    m.box(x0 + 6, 22, 0, x0 + u - 6, d - 4, 24, body);                   // the lower front, out toward you
    m.box(x0 + 11, d - 5, 8, x0 + u - 11, d - 4, 16, blk); m.box(x0 + 13, d - 5, 10, x0 + 15, d - 3, 14, coin); m.box(x0 + u - 15, d - 5, 10, x0 + u - 13, d - 3, 14, coin);   // the coin door
    m.box(x0 + 5, 20, 24, x0 + u - 5, d - 2, 27, deck);                  // the control deck
    m.box(x0 + 10, d - 8, 27, x0 + 12, d - 6, 31, blk); m.ell(x0 + 11, d - 7, 32, 1.6, 1.6, 1.6, stick);   // the stick
    al.forEach((c, j) => m.box(x0 + 15 + j * 3, d - 8, 27, x0 + 17 + j * 3, d - 6, 28, c));   // the buttons
    m.box(x0 + 6, 20, 27, x0 + u - 6, 22, 48, blk);                      // the bezel
    for (let z = 29; z < 46; z++) for (let x = x0 + 8; x < x0 + u - 8; x++) {   // the screen: the attract mode
      const sx = x - x0 - 8, sz = 45 - z;
      let c = bg;
      if (sz >= 2 && sz < 9 && sz % 3 !== 1 && sx % 3 !== 2) c = al[Math.floor((sz - 2) / 3) % 3];
      if (sz === 14 && sx >= 6 && sx < 10) c = ship; if (sz === 13 && sx >= 7 && sx < 9) c = ship;
      if (c === bg && hash(sx, sz, i + 3) > 0.93) c = ship;   // (a star)
      if (vr) { c = bg; if (sz >= 7 && sz <= 9 && sx >= 1 && sx < 4) c = ship; else if (sz >= 7 && sz <= 9 && sx >= 12 && sx < 15) c = al[0]; else if (sz === 8 && sx >= 5 && sx < 11) c = train; else if (sz === 2 || sz === 14 || sx === 0 || sx === 15) c = road; }   // VR DUEL's
      if (jay) {   // JAYWALKER's attract mode
        c = sz <= 6 ? bg : sz === 7 || sz >= 14 ? pave : road;
        if ((sz === 3 && sx >= 2 && sx < 11) || (sz === 5 && sx >= 6 && sx < 15)) c = train;
        if (sz >= 8 && sz < 14 && !(sz & 1) && (sx + sz * 3) % 6 < 2) c = al[(sz >> 1) % 3];
        if (sz === 14 && sx >= 7 && sx < 9) c = ship;
      }
      m.set(x, 21, z, c);
    }
    m.box(x0 + 5, 18, 48, x0 + u - 5, 23, 57, mq);                       // the marquee, lit
    for (let x = x0 + 8; x < x0 + u - 8; x += 2) m.set(x, 22, 52, blk);  // (its lettering)
    m.box(x0 + 4, 4, 57, x0 + u - 4, 23, 61, cap);
  }
  void tier;
  return m;
}
const seedOf = (w) => Math.round(w / 32) * 7;
// skee-ball lanes side by side, rolled at from their foot (the south): the maple lane up to the hump, the lit rails,
// the rings at the back - 10, 20, 30, 40, 50, the 100 pockets in the corners - the score box lit over them, the balls
// waiting in the return
export function skeeBall(w = 32, d = 96, tier = 3) {
  const m = new Vox(w, d, 64), n = Math.max(1, Math.round(w / 32)), u = w / n;
  const maple = m.mat({ ramp: R('#d8a060'), k: 3, shade: (x, y) => (Math.round(y) % 12 === 0 ? -0.6 : hash(Math.round(x), Math.round(y / 4), 2) > 0.8 ? 0.4 : 0) });
  const wood = m.mat({ ramp: R('#b07a3a'), k: 3 }), ringM = m.mat({ ramp: R('#e8cc90'), k: 4 }), hole = m.mat({ ramp: R('#141012'), k: 1 }), net = m.mat({ ramp: R('#2a2a30'), k: 2, flag: F_NOCAST });
  const rail = m.mat({ ramp: R('#a8261e'), k: 3 }), amber = glow(m, '#ffb020', 170), red = glow(m, '#ff4a3a', 170, 3), ball = m.mat({ ramp: R('#8a4a1e'), k: 3 }), score = glow(m, '#ffd23a', 220, 4), box = m.mat({ ramp: R('#2a1418'), k: 2 });
  for (let i = 0; i < n; i++) {
    const x0 = i * u, cx = x0 + u / 2;
    m.box(x0 + 1, 30, 0, x0 + u - 1, d, 8, wood);                                   // the cabinet under the lane
    for (let y = 34; y < d - 6; y++) { const z = 8 + Math.round((d - 6 - y) * 0.06) + (y >= 34 && y < 40 ? 3 : 0); m.box(x0 + 5, y, 8, x0 + u - 5, y + 1, z + 1, maple); }   // the lane, rising to the hump
    for (let y = 30; y < d; y++) { const z = 14 + Math.round((d - y) * 0.12); m.box(x0 + 1, y, 0, x0 + 5, y + 1, z, rail); m.box(x0 + u - 5, y, 0, x0 + u - 1, y + 1, z, rail); if (y % 6 < 3) { m.set(x0 + 2, y, z, amber); m.set(x0 + u - 3, y, z, amber); } }   // the rails, their lights chasing
    for (let y = 6; y < 34; y++) {                                                 // the target: the rings on the slope up to the back
      const z = 12 + Math.round((34 - y) * 1.1);
      for (let x = x0 + 2; x < x0 + u - 2; x++) {
        const r = Math.hypot(x + 0.5 - cx, (y - 20) * 1.15);
        const c = r < 2.6 ? hole : r < 4 ? ringM : r < 5.2 ? hole : r < 7.6 ? ringM : r < 8.6 ? hole : r < 11 ? ringM : wood;
        m.box(x, y, 8, x + 1, y + 1, z, wood); m.set(x, y, z, c); m.set(x, y, z - 1, c);
      }
    }
    for (const sx of [x0 + 4, x0 + u - 5]) m.box(sx, 8, 40, sx + 2, 10, 42, hole);   // the 100 pockets
    m.box(x0 + 1, 0, 0, x0 + u - 1, 6, 62, box);                                   // the back, the score box over it
    m.box(x0 + 3, 5, 46, x0 + u - 3, 7, 58, score);
    for (let x = x0 + 5; x < x0 + u - 5; x += 3) m.box(x, 6, 49, x + 2, 8, 55, red);
    m.box(x0 + 1, 2, 34, x0 + 2, 34, 50, net); m.box(x0 + u - 2, 2, 34, x0 + u - 1, 34, 50, net);   // the side nets
    m.box(x0 + 5, d - 6, 6, x0 + u - 5, d, 11, box);                               // the ball return at the foot
    for (let k = 0; k < 3; k++) m.ell(x0 + 9 + k * 7, d - 3, 12, 2.6, 2.6, 2.6, ball);
  }
  void tier;
  return m;
}
// an air hockey table (AC7): the lit blue top with its air holes, the red centre line and circle, the goal slots in the
// ends, the chrome rails with their light strips, the starred apron, the two mallets and the puck, the score tower
export function airHockey(w = 96, d = 64, tier = 3) {
  const m = new Vox(w, d, 44), cx = w / 2, cy = d / 2;
  const apron = m.mat({ ramp: R('#1e2a6a'), k: 3, shade: (x, y, z) => (Math.abs(((Math.round(x) % 16) - 8)) + Math.abs(Math.round(z) - 12) < 3 ? 1.4 : 0) });
  const leg = m.mat({ ramp: R('#2a2a34'), k: 2 }), chrome = m.mat({ ramp: R('#c8d0dc'), k: 4 }), slot = m.mat({ ramp: R('#08080c'), k: 1 });
  const top = m.mat({ ramp: R('#3a86e8', 6, 3), k: 3, emi: [60, 130, 255, 50], shade: (x, y) => ((Math.round(x) % 5 === 2 && Math.round(y) % 5 === 2) ? -0.9 : 0) });
  const line = m.mat({ ramp: R('#e83040'), k: 3 }), blue = glow(m, '#40a0ff', 200), orange = glow(m, '#ff8030', 200);
  const malR = m.mat({ ramp: R('#e83a3a'), k: 3 }), malB = m.mat({ ramp: R('#2a6ae8'), k: 3 }), puck = m.mat({ ramp: R('#1e1e24'), k: 2 }), digit = glow(m, '#ff3a2a', 230);
  for (const [x, y] of [[8, 12], [w - 12, 12], [8, d - 14], [w - 12, d - 14]]) m.box(x, y, 0, x + 4, y + 4, 8, leg);
  m.box(4, 8, 8, w - 4, d - 4, 22, apron);
  m.box(6, 10, 22, w - 6, d - 6, 24, top);
  m.box(cx - 1, 10, 23, cx + 1, d - 6, 24, line);
  m.fill((x, y) => { const r = Math.hypot(x - cx, y - cy); return r > 8 && r < 9.6 ? line : -1; }, cx - 10, cy - 10, 23, cx + 10, cy + 10, 24);
  for (const ex of [6, w - 6]) m.fill((x, y) => { const r = Math.hypot(x - ex, y - cy); return r > 13 && r < 14.6 ? line : -1; }, ex - 15, cy - 15, 23, ex + 15, cy + 15, 24);
  m.box(4, 8, 22, w - 4, 10, 28, chrome); m.box(4, d - 6, 22, w - 4, d - 4, 28, chrome);   // the rails
  m.box(4, 10, 22, 6, d - 6, 28, chrome); m.box(w - 6, 10, 22, w - 4, d - 6, 28, chrome);
  m.box(4, cy - 8, 22, 6, cy + 8, 28, slot); m.box(w - 6, cy - 8, 22, w - 4, cy + 8, 28, slot);   // the goal slots
  for (let x = 8; x < w - 8; x++) { m.set(x, 9, 28, x < cx ? blue : orange); m.set(x, d - 5, 28, x < cx ? blue : orange); }
  m.cyl('z', 20, cy + 4, 0, 4.5, 24, 27, malB); m.cyl('z', 20, cy + 4, 0, 1.8, 27, 31, malB);
  m.cyl('z', w - 22, cy - 6, 0, 4.5, 24, 27, malR); m.cyl('z', w - 22, cy - 6, 0, 1.8, 27, 31, malR);
  m.cyl('z', cx + 9, cy + 3, 0, 2.6, 24, 25, puck);
  m.box(cx - 8, 2, 8, cx + 8, 8, 40, leg); m.box(cx - 6, 7, 32, cx - 1, 9, 38, digit); m.box(cx + 1, 7, 32, cx + 6, 9, 38, digit);   // the score tower
  void tier;
  return m;
}
// pinball machines side by side (NEON NIGHTS: client/pinball.js): on their legs, the playfield under its glass sloping
// up to the backbox - the bumpers, the slingshots, the flippers, the sunset over the skyline lit - the backbox's art
// glowing at the back, the plunger and the buttons at the front
export function pinball(w = 32, d = 64, tier = 3) {
  const m = new Vox(w, d, 64), n = Math.max(1, Math.round(w / 32)), u = w / n;
  const leg = m.mat({ ramp: R('#c8ccd4'), k: 4 }), field = glow(m, '#1a1a5a', 70, 2), sunA = glow(m, '#ff8a3a', 170), sunB = glow(m, '#ff4a8a', 170);
  const city = m.mat({ ramp: R('#14102a'), k: 2 }), bump = glow(m, '#ff3a4a', 190), bumpW = glow(m, '#f4f0e8', 160, 4), flip = glow(m, '#ffd23a', 150), lane = glow(m, '#3ae86a', 160), cyan = glow(m, '#3ad0ff', 170);
  const steel = m.mat({ ramp: R('#9aa0aa'), k: 3 });
  for (let i = 0; i < n; i++) {
    const x0 = i * u, tc = TRIM[(i * 3 + 1) % TRIM.length], body = m.mat({ ramp: R(tc), k: 2, shade: (x, y, z) => (Math.round(y / 5 + z / 3) % 4 === 0 ? 0.8 : 0) });
    for (const [x, y] of [[x0 + 5, 16], [x0 + u - 8, 16], [x0 + 5, d - 6], [x0 + u - 8, d - 6]]) m.box(x, y, 0, x + 3, y + 3, 22, leg);
    for (let y = 14; y < d - 2; y++) {                               // the cabinet, its playfield sloping up to the back
      const z = 24 + Math.round((d - 2 - y) * 0.12);
      m.box(x0 + 3, y, 18, x0 + u - 3, y + 1, z, body);
      for (let x = x0 + 5; x < x0 + u - 5; x++) {
        const fx = x - x0 - u / 2, fy = y - 14, L = d - 16;
        let c = field;
        if (fy < L * 0.36 && Math.hypot(fx, fy - L * 0.32) < 7) c = (fy + Math.round(fx)) % 4 < 2 ? sunA : sunB;   // the sunset
        if (fy > L * 0.22 && fy < L * 0.36 && hash(x, 1, 7) > 0.5 && fy > L * 0.36 - 2 - hash(x >> 1, 2, 9) * 6) c = city;
        for (const [bx, by] of [[-5, 0.46], [5, 0.46], [0, 0.56]]) { const r = Math.hypot(fx - bx, fy - L * by); if (r < 3.2) c = r < 1.8 ? bumpW : bump; }
        if (Math.abs(Math.abs(fx) - 9) < 1 && fy > L * 0.3 && fy < L * 0.8) c = lane;
        if (fy > L * 0.72 && fy < L * 0.86 && Math.abs(Math.abs(fx) - 7) < 1.2) c = cyan;   // the slingshots
        if (fy > L * 0.88 && fy < L * 0.93 && Math.abs(fx) > 1.5 && Math.abs(fx) < 7) c = flip;   // the flippers
        m.set(x, y, z, c);
      }
      m.set(x0 + 4, y, z, steel); m.set(x0 + u - 5, y, z, steel);
    }
    m.box(x0 + u - 7, d - 3, 18, x0 + u - 5, d, 22, steel);          // the plunger
    m.box(x0 + 2, 4, 18, x0 + u - 2, 16, 62, body);                  // the backbox, its art lit
    for (let z = 34; z < 60; z++) for (let x = x0 + 4; x < x0 + u - 4; x++) {
      const bx = x - x0 - u / 2, bz = z - 34;
      const c = Math.hypot(bx, bz - 13) < 7 ? (bz % 3 ? sunA : sunB) : bz < 9 ? (hash(x, 3, 4) > 0.4 && bz < 3 + hash(x >> 1, 4, 5) * 7 ? city : field) : bz > 21 ? cyan : field;
      m.set(x, 16, z, c);
    }
  }
  void tier;
  return m;
}
// claw machines (just for show): the cabinet, the glass case full of plush, the claw hanging over them, the lit top
export function clawMachine(w = 32, d = 32, tier = 3) {
  const m = new Vox(w, d, 62), n = Math.max(1, Math.round(w / 32)), u = w / n;
  const base = m.mat({ ramp: R('#d83a7a'), k: 3 }), frame = m.mat({ ramp: R('#e8e0f0'), k: 4 });
  const top = glow(m, '#ffd23a', 190), claw = m.mat({ ramp: R('#c8ccd4'), k: 4 }), toys = ['#f4a0c0', '#ffe070', '#8ae8ff', '#a8f08a', '#f4f0e8'].map((c) => m.mat({ ramp: R(c), k: 3 }));
  for (let i = 0; i < n; i++) {
    const x0 = i * u;
    m.box(x0 + 3, 4, 0, x0 + u - 3, d - 3, 22, base);
    for (let k = 0; k < 9; k++) m.ell(x0 + 8 + (k % 3) * 8, 10 + Math.floor(k / 3) * 6, 25 + (k % 2) * 2, 3.4, 3, 3.4, toys[(k + i) % 5]);
    for (const [x, y] of [[x0 + 3, 4], [x0 + u - 5, 4], [x0 + 3, d - 5], [x0 + u - 5, d - 5]]) m.box(x, y, 22, x + 2, y + 2, 52, frame);
    m.box(x0 + 3, d - 4, 22, x0 + u - 3, d - 3, 25, frame); m.box(x0 + 3, 4, 22, x0 + u - 3, 6, 52, base);   // (the glass: open to see in)
    m.box(x0 + 3, 4, 52, x0 + u - 3, d - 3, 60, top);
    m.box(x0 + u / 2 - 1, d / 2 - 1, 40, x0 + u / 2 + 1, d / 2 + 1, 52, claw); m.box(x0 + u / 2 - 3, d / 2 - 2, 37, x0 + u / 2 + 3, d / 2 + 2, 40, claw);
  }
  void tier;
  return m;
}
// an arcade's prize counter (shared/homelayout.js G; server arcade.js): the shelves of plush up the back wall lit along
// their edges, the counter in front - its glass case of prizes lit from inside, the ticket counter on it
export function prizeCounter(w = 96, d = 32, tier = 3) {
  const deep = d >= 56, m = new Vox(w, d, deep ? 62 : 40);
  const base = m.mat({ ramp: R('#3a2a4a'), k: 3 }), trim = glow(m, '#e85a9a', 90), shelf = m.mat({ ramp: R('#5a3a2a'), k: 3 });
  const gl = m.mat({ ramp: R('#cfe6ee', 5, 3), k: 3, flag: F_GLASS | F_NOCAST }), toys = ['#e85a9a', '#f2c21b', '#3ad0e8', '#7ae86a', '#f08a3a', '#f4f0e8', '#a87ae8'].map((c) => m.mat({ ramp: R(c), k: 3 }));
  const lit = glow(m, '#fff0c0', 120), reg = m.mat({ ramp: R('#2a2c34'), k: 2 }), regS = glow(m, '#5ae0ff', 180);
  const c0 = deep ? d - 30 : 2;   // (the counter's back)
  if (deep) {
    m.box(0, 0, 0, w, 10, 60, shelf);
    for (const z of [14, 30, 46]) { m.box(0, 0, z - 2, w, 14, z, shelf); for (let x = 2; x < w - 2; x++) m.set(x, 13, z - 1, lit); for (let x = 5, k = 0; x < w - 5; x += 8, k++) m.ell(x, 8, z + 4, 3.6, 3.2, 4 + (k % 2), toys[(k + z) % 7]); }
  }
  m.box(0, c0, 0, w, d, 8, base); m.box(0, c0, 8, 2, d, 24, base); m.box(w - 2, c0, 8, w, d, 24, base); m.box(0, c0, 8, w, c0 + 4, 24, base);
  for (let x = 4, i = 0; x < w - 6; x += 7, i++) { m.box(x, c0 + 8, 8, x + 4, c0 + 12, 12 + (i % 3) * 2, toys[i % 7]); m.box(x + 2, c0 + 18, 8, x + 5, c0 + 21, 11, toys[(i + 2) % 7]); }
  m.box(2, d - 1, 8, w - 2, d, 24, gl); m.box(2, c0 + 4, 24, w - 2, d, 25, gl); m.box(0, d - 1, 24, w, d, 26, trim); for (let x = 2; x < w - 2; x++) m.set(x, d - 2, 9, lit);
  m.box(w - 20, c0 + 6, 25, w - 8, c0 + 16, 34, reg); m.box(w - 18, c0 + 15, 30, w - 10, c0 + 16, 34, regS);   // the ticket counter
  void tier;
  return m;
}
// a row of cinema seats: deep red recliners, one to each 32 px, wide arms between them with cup holders
export function cinemaSeats(w = 128, d = 32, tier = 3) {
  const m = new Vox(w, d, 30);
  const red = m.mat({ ramp: R('#a01e26'), k: 3, shade: (x, y, z) => (Math.round(z) % 6 === 0 && y < 12 ? -0.6 : 0) }), arm = m.mat({ ramp: R('#2a1a1e'), k: 3 }), cup = m.mat({ ramp: R('#c8ccd2'), k: 4 });
  const n = Math.max(1, Math.round(w / 32)), sw = w / n, rows = Math.max(1, Math.round(d / 32));   // (two rows: the back one raised)
  for (let r = 0; r < rows; r++) {
    const y0 = r * 32, z0 = (rows - 1 - r) * 4;
    if (z0) m.box(0, y0, 0, w, y0 + 32, z0, arm);
    for (let i = 0; i < n; i++) {
      const x0 = i * sw;
      m.box(x0 + 4, y0 + 4, z0, x0 + sw - 4, y0 + 30, z0 + 12, red);         // the seat
      m.box(x0 + 4, y0 + 2, z0 + 12, x0 + sw - 4, y0 + 10, z0 + 28, red);     // the back
      m.box(x0 + 6, y0 + 26, z0 + 4, x0 + sw - 6, y0 + 31, z0 + 10, red);     // the footrest
    }
    for (let i = 0; i <= n; i++) { const x = Math.min(w - 4, Math.max(0, i * sw - 2)); m.box(x, y0 + 4, z0, x + 4, y0 + 28, z0 + 18, arm); m.cyl('z', x + 2, y0 + 24, 0, 1.4, z0 + 18, z0 + 19, cup); }
  }
  void tier;
  return m;
}
// a kitchen island: a marble top on a run of cupboards, the sink in it, three stools along its south side
export function island(w = 96, d = 64, tier = 3) {
  const P = L4(tier), m = new Vox(w, d, 40);
  const cab = m.mat({ ramp: R(P.cab), k: 3, shade: (x, y) => (y > d * 0.55 - 2 && Math.round(x) % 16 === 0 ? -0.9 : 0) }), top = m.mat({ ramp: R(tier >= 3 ? '#f2f0ec' : P.top), k: 4, shade: (x, y) => (Math.abs(Math.sin(x * 0.2 + y * 0.13)) < 0.05 ? -0.4 : 0) });
  const steel = m.mat({ ramp: MAT.chrome, k: 4 }), seat = m.mat({ ramp: R(P.fab), k: 3 }), leg = m.mat({ ramp: R(P.dark), k: 3 }), bowl = m.mat({ ramp: R('#d87a3a'), k: 3 });
  const dd = Math.round(d * 0.55);
  m.box(2, 4, 0, w - 2, dd - 2, 22, cab);
  m.box(0, 2, 22, w, dd + 2, 25, top);                         // the top, an overhang to sit at
  m.box(w * 0.2, 8, 24, w * 0.2 + 16, 16, 25, steel); m.box(w * 0.2 + 7, 6, 25, w * 0.2 + 9, 8, 32, steel);   // the sink, its tap
  m.ell(w * 0.7, dd / 2, 27, 6, 4, 2.5, bowl);
  const n = Math.max(2, Math.round(w / 32));
  for (let i = 0; i < n; i++) { const cx = (i + 0.5) * w / n; m.cyl('z', cx, dd + 9, 0, 1.4, 0, 14, leg); m.cyl('z', cx, dd + 9, 0, 5, 14, 17, seat); m.cyl('z', cx, dd + 9, 0, 4, 6, 7, leg); }
  return m;
}
// a sectional sofa: the long side along the back (w), a chaise down the east end toward you, cushions and pillows
export function sectional(w = 96, d = 64, tier = 2) {
  const P = L4(tier), m = new Vox(w, d, 26);
  const f = m.mat({ ramp: R(tier >= 3 ? '#e8e2d4' : P.fab), k: 3, shade: (x) => (Math.round(x) % 30 === 0 ? -0.8 : 0) }), pil = m.mat({ ramp: R(P.accent), k: 3 }), ft = m.mat({ ramp: R(P.dark), k: 2 });
  const sd = 30, cw = 30;
  m.box(1, 2, 0, w - 1, sd, 2, ft); m.box(w - cw, sd, 0, w - 1, d - 1, 2, ft);
  m.box(1, 2, 2, w - 1, sd - 1, 12, f); m.box(w - cw, sd - 1, 2, w - 1, d - 1, 12, f);   // the seats
  m.box(1, 2, 12, w - 1, 10, 24, f);                                                     // the back
  m.box(0, 2, 2, 6, sd - 1, 18, f); m.box(w - 6, 2, 2, w, d - 1, 18, f);                 // the arms
  m.box(8, 10, 12, 16, 14, 20, pil); m.box(w - cw - 8, 10, 12, w - cw, 14, 20, pil); m.box(w - 20, 10, 12, w - 12, 14, 20, pil);
  return m;
}
// a bathtub: enamel, rolled rim, the water in it, chrome taps at the head
export function bathtub(w = 64, d = 32, tier = 2) {
  const m = new Vox(w, d, 22);
  const en = m.mat({ ramp: R('#f2f2ee'), k: 4 }), wat = m.mat({ ramp: R('#9ac8de'), k: 3, flag: F_GLASS }), ch = m.mat({ ramp: MAT.chrome, k: 4 }), ft = m.mat({ ramp: R(tier >= 3 ? '#d8b050' : '#c8ccd2'), k: 4 });
  for (const [x, y] of [[4, 5], [w - 7, 5], [4, d - 8], [w - 7, d - 8]]) m.box(x, y, 0, x + 3, y + 3, 4, ft);
  m.box(2, 3, 4, w - 2, d - 3, 18, en);
  m.box(6, 7, 13, w - 6, d - 7, 18, 0);
  m.box(6, 7, 12, w - 6, d - 7, 13, wat);
  m.box(w - 6, d / 2 - 1, 16, w - 3, d / 2 + 1, 22, ch);
  return m;
}
// the yard's: a patio table under its umbrella, four chairs round it
export function patioSet(w = 64, d = 64, tier = 2) {
  const m = new Vox(w, d, 56);
  const fr = m.mat({ ramp: R(tier >= 3 ? '#e8e4dc' : '#4a4a50'), k: 3 }), top = m.mat({ ramp: R('#c8b89a'), k: 3 }), um = m.mat({ ramp: R(tier >= 3 ? '#f2eee4' : '#c84a3a'), k: 3, shade: (x, y) => (Math.round(Math.atan2(y - d / 2, x - w / 2) * 4) % 2 ? -0.5 : 0), flag: F_NOCAST });
  const cx = w / 2, cy = d / 2;
  m.cyl('z', cx, cy, 0, 11, 18, 20, top); m.cyl('z', cx, cy, 0, 1.5, 0, 50, fr);
  for (const [dx, dy] of [[-17, 0], [17, 0], [0, -17], [0, 17]]) { m.box(cx + dx - 5, cy + dy - 5, 9, cx + dx + 5, cy + dy + 5, 11, fr); for (const [ex, ey] of [[-4, -4], [3, -4], [-4, 3], [3, 3]]) m.box(cx + dx + ex, cy + dy + ey, 0, cx + dx + ex + 1, cy + dy + ey + 1, 9, fr); }
  m.ell(cx, cy, 48, 24, 24, 4, um);
  return m;
}
// a push mower, red, its handle back toward you
export function mower(w = 32, d = 32) {
  const m = new Vox(w, d, 22);
  const red = m.mat({ ramp: R('#c8342a'), k: 3 }), blk = m.mat({ ramp: R('#1e1e22'), k: 2 }), bar = m.mat({ ramp: MAT.chrome, k: 4 }), bag = m.mat({ ramp: R('#3a4a3a'), k: 3 });
  m.box(8, 4, 3, w - 8, 18, 9, red); m.cyl('z', w / 2, 11, 0, 3, 9, 12, blk);
  for (const [x, y] of [[7, 5], [w - 9, 5], [7, 16], [w - 9, 16]]) m.cyl('x', x + 1, y, 3, 3, x, x + 2, blk);
  m.box(10, 18, 4, w - 10, 24, 10, bag);
  for (const x of [9, w - 10]) m.box(x, 18, 9, x + 1, 30, 20, bar);
  m.box(9, 29, 19, w - 9, 30, 21, bar);
  return m;
}
// a lawn chair: a folding frame, its webbing in stripes
export function lawnChair(w = 32, d = 32) {
  const m = new Vox(w, d, 22);
  const fr = m.mat({ ramp: R('#c8ccd2'), k: 4 }), web = m.mat({ ramp: R('#3ab07a'), k: 3, shade: (x) => (Math.round(x) % 4 < 2 ? 0.6 : -0.3) });
  m.box(8, 8, 8, w - 8, d - 6, 10, web); m.box(8, 6, 10, w - 8, 9, 22, web);
  for (const x of [7, w - 8]) { m.box(x, 6, 0, x + 1, 7, 22, fr); m.box(x, d - 7, 0, x + 1, d - 6, 10, fr); m.box(x, 8, 10, x + 1, d - 6, 11, fr); }
  return m;
}
// a raised bed: a frame of boards full of soil and rows of greens (H61's plots stand here in the yard)
export function raisedBed(w = 64, d = 32, tier = 2, seed = 0) {
  const m = new Vox(w, d, 18);
  const bd = m.mat({ ramp: R('#8a5a34'), k: 3, shade: grain(0.4) }), soil = m.mat({ ramp: R('#4a3424'), k: 3 }), lf = m.mat({ ramp: MAT.leaf, k: 4 }), fl = m.mat({ ramp: R(['#e85a4a', '#e8c040', '#c870d8'][seed % 3]), k: 3 });
  m.box(1, 1, 0, w - 1, d - 1, 9, bd); m.box(4, 4, 6, w - 4, d - 4, 9, soil);
  for (let x = 9; x < w - 6; x += 9) for (let y = 9; y < d - 6; y += 9) { m.ell(x, y, 11, 3.5, 3.5, 3, lf); if (hash(x, y, seed) > 0.6) m.ell(x, y, 14, 1.5, 1.5, 1.5, fl); }
  void tier;
  return m;
}
export const YARD_MAKERS = { patio: patioSet, mower, chair: lawnChair, bed: raisedBed };

// a record player on a low wooden cabinet: the platter and a record on it, the tone arm, the lid up behind (Vinyl & More)
export function turntable(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 30);
  const cab = m.mat({ ramp: R(P.wood), k: 3, shade: grain() }), deck = m.mat({ ramp: R('#2a2a30'), k: 3 }), rec = m.mat({ ramp: R('#141418'), k: 2, shade: (x, y) => (Math.round(Math.hypot(x - w / 2 + 2, y - d / 2 - 2)) % 2 ? -0.4 : 0) }), lab = m.mat({ ramp: R('#c83a2a'), k: 3 }), arm = m.mat({ ramp: R('#c8ccd2'), k: 4 }), lid = m.mat({ ramp: R('#8a9aa8'), k: 3, flag: F_GLASS });
  m.box(3, 8, 0, w - 3, d - 3, 16, cab); m.box(4, 9, 16, w - 4, d - 4, 19, deck);
  m.fill((x, y, z) => { const r = Math.hypot(x - w / 2 + 2, y - d / 2 - 2); return r < 2.4 ? lab : r < 9 ? rec : -1; }, 4, 9, 19, w - 4, d - 4, 20);
  m.box(w - 8, 11, 19, w - 6, 13, 22, arm); for (let k = 0; k < 8; k++) m.box(w - 8 - k, 13 + k * 0.6, 21, w - 7 - k, 14 + k * 0.6, 22, arm);
  m.box(4, 8, 19, w - 4, 10, 29, lid);
  void tier;
  return m;
}
// two crates of records side by side (a wooden one, a blue plastic one), the sleeves standing in them
export function recordCrates(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 22), wd = m.mat({ ramp: R('#a8743c'), k: 3, shade: grain() }), bl = m.mat({ ramp: R('#2f6ab0'), k: 3 });
  const sl = ['#c83a2a', '#e8c040', '#2a2a30', '#5aa0d0', '#e8e4dc', '#3a8a5a'].map((c) => m.mat({ ramp: R(c), k: 3 }));
  for (let k = 0; k < 2; k++) {
    const x0 = 2 + k * 14, c = k ? bl : wd;
    m.box(x0, 10, 0, x0 + 13, d - 4, 13, c); m.box(x0 + 1, 11, 2, x0 + 12, d - 5, 13, 0);
    for (let j = 0; j < 9; j++) m.box(x0 + 1, 12 + j * 2, 2, x0 + 12, 13 + j * 2, 17 - (j % 3), sl[(j + k * 2 + (j >> 1)) % sl.length]);
  }
  void tier;
  return m;
}
// ---- the home upgrades' pieces (server/systems/homeups.js; shared/homeups.js ROOMS) -------------------------------------
// the stairs between a home's floors (2 x 2 tiles): kind 1 a flight up to the back wall with its banister, 2 a stairwell
// down - a railed opening, the steps dropping away into the dark, 3 both: the flight up beside the way down
export function homeStairs(w = 64, d = 64, tier = 1, kind = 1) {
  const P = L4(tier), m = new Vox(w, d, 58);
  const tread = m.mat({ ramp: R(tier >= 2 ? '#8a5a3a' : '#8a8680'), k: 3, shade: (x, y) => (Math.round(y) % 8 < 1 ? -0.9 : 0) }), side = m.mat({ ramp: R(P.dark), k: 3 }), rail = m.mat({ ramp: R(P.wood), k: 3 });
  const deep = [0.25, 0.4, 0.55, 0.72].map((k) => m.mat({ ramp: R(tier >= 2 ? '#6a4a32' : '#6a6862'), k: 2, shade: () => -2.2 * (1 - k) })), hole = m.mat({ ramp: R('#141416'), k: 2 });
  const up = kind !== 2, down = kind >= 2, ux0 = kind === 3 ? w / 2 : 0;
  if (up) {
    for (let i = 0; i < 8; i++) m.box(ux0, d - (i + 1) * 8, 0, w - 6, d - i * 8, (i + 1) * 6, tread);
    m.box(w - 6, 0, 0, w - 3, d, 10, side);
    for (let i = 0; i < 8; i++) m.box(w - 5, d - (i + 1) * 8, 10, w - 3, d - (i + 1) * 8 + 2, (i + 1) * 6 + 12, rail);
    m.box(w - 6, 0, 52, w - 2, d, 55, rail);
  }
  if (down) {
    const x1 = kind === 3 ? w / 2 - 2 : w - 4;
    m.box(3, 3, 0, x1, d - 3, 1, hole);
    for (let i = 0; i < 4; i++) m.box(4, 6 + i * 12, 0, x1 - 1, 6 + i * 12 + 6, 1, deep[3 - i]);   // (the steps going down, darker the deeper)
    for (const x of [2, x1]) { m.box(x, 2, 0, x + 2, d - 2, 2, side); for (let y = 4; y < d - 2; y += 14) m.box(x, y, 2, x + 2, y + 2, 22, rail); m.box(x, 2, 22, x + 2, d - 2, 24, rail); }
    for (let x = 4; x < x1; x += 14) m.box(x, d - 4, 2, x + 2, d - 2, 22, rail);
    m.box(2, d - 4, 22, x1 + 2, d - 2, 24, rail);
  }
  return m;
}
// a fireplace against the wall: the surround (brick, then stone, then marble by the tier), the hearth before it, the
// dark firebox with logs laid in it, the mantelshelf with candlesticks and a clock (the flames: the page draws them lit)
export function fireplace(w = 64, d = 32, tier = 1) {
  const m = new Vox(w, d, 62);
  const sur = m.mat({ ramp: tier >= 3 ? R('#e8e4dc') : tier >= 2 ? R('#a8a294') : MAT.brick, k: 3, shade: tier >= 3 ? (x, y, z) => (hash(Math.round(x / 3), Math.round(z / 3), 4) > 0.82 ? -0.4 : 0) : (x, y, z) => ((Math.round(z) % 6 === 0 || (Math.round(x) + (Math.floor(z / 6) % 2) * 4) % 8 === 0) ? -1 : 0) });
  const hearth = m.mat({ ramp: R(tier >= 3 ? '#2a2a30' : '#7a7068'), k: 3 }), box = m.mat({ ramp: R('#1a1614'), k: 2 }), log = m.mat({ ramp: R('#6a4228'), k: 3, shade: grain(0.5) }), end = m.mat({ ramp: R('#d8b07a'), k: 3 });
  const mant = m.mat({ ramp: R(tier >= 2 ? '#5a3424' : '#7a5c40'), k: 3, shade: grain(0.4) }), brass = m.mat({ ramp: R('#d8b050'), k: 4 }), wax = m.mat({ ramp: R('#f2ecd8'), k: 3 });
  m.box(2, 2, 0, w - 2, d - 10, 50, sur);
  m.box(0, d - 10, 0, w, d, 3, hearth);
  m.box(14, d - 13, 3, w - 14, d - 10, 30, box); m.box(16, 4, 3, w - 16, d - 10, 28, box);
  for (const [z, dx] of [[4, 0], [8, 4]]) { m.cyl('x', 0, d - 16, z + 2, 2.5, 18 + dx, w - 18 - dx, log); m.box(18 + dx, d - 18, z, 19 + dx, d - 14, z + 4, end); }
  m.box(0, d - 14, 50, w, d - 8, 54, mant);
  for (const x of [8, w - 10]) { m.box(x, d - 12, 54, x + 2, d - 10, 56, brass); m.box(x + 0.5, d - 12, 56, x + 1.5, d - 11, 62, wax); }
  m.box(w / 2 - 4, d - 12, 54, w / 2 + 4, d - 9, 61, mant); m.box(w / 2 - 2, d - 9, 56, w / 2 + 2, d - 8, 60, wax);
  return m;
}
// a hot tub: a wooden-sided tub (white acrylic in a mansion's), the water in it, the seats round it, a step up
export function hotTub(w = 64, d = 64, tier = 2) {
  const m = new Vox(w, d, 24);
  const side = m.mat({ ramp: R(tier >= 3 ? '#e8e8e4' : '#8a5a34'), k: 3, shade: tier >= 3 ? null : (x, y) => (Math.round(x + y) % 6 === 0 ? -0.8 : 0) }), rim = m.mat({ ramp: R(tier >= 3 ? '#c8ccd2' : '#6a4228'), k: 3 });
  const water = m.mat({ ramp: R('#5ab4d8'), k: 3, flag: F_GLASS, shade: (x, y) => (hash(Math.round(x / 3), Math.round(y / 3), 9) > 0.86 ? 0.8 : 0) }), seat = m.mat({ ramp: R(tier >= 3 ? '#d8dcde' : '#9ac8d8'), k: 3 });
  m.box(2, 2, 0, w - 2, d - 2, 20, side); m.box(2, 2, 20, w - 2, d - 2, 22, rim);
  m.box(6, 6, 6, w - 6, d - 6, 22, 0);
  m.box(6, 6, 14, w - 6, d - 6, 15, water);
  for (const [x0, y0, x1, y1] of [[6, 6, w - 6, 12], [6, 6, 12, d - 6], [w - 12, 6, w - 6, d - 6]]) m.box(x0, y0, 6, x1, y1, 13, seat);
  m.box(w / 2 - 10, d - 2, 0, w / 2 + 10, d, 8, side);
  return m;
}
// a home bar: the counter, its brass foot rail and a row of bottles and glasses on it, two stools in front
export function homeBar(w = 64, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 46);
  const front = m.mat({ ramp: R(tier >= 3 ? '#2a1a16' : P.wood), k: 3, shade: (x) => (Math.round(x) % 8 === 0 ? -0.9 : 0) }), top = m.mat({ ramp: R(tier >= 2 ? '#e8e4dc' : P.top), k: 4 }), brass = m.mat({ ramp: R('#d8b050'), k: 4 });
  const seat = m.mat({ ramp: R(tier >= 2 ? '#7a1d24' : '#3a3a40'), k: 3 }), leg = m.mat({ ramp: MAT.chrome, k: 4 });
  const bott = ['#3a7a3a', '#7a3a2a', '#c8a040', '#2a4a7a', '#e8e4dc'].map((c) => m.mat({ ramp: R(c), k: 4, flag: F_GLASS }));
  m.box(1, 2, 0, w - 1, d - 12, 30, front); m.box(0, 1, 30, w, d - 10, 33, top);
  m.box(2, d - 13, 4, w - 2, d - 12, 6, brass);
  for (let k = 0; k < 6; k++) { const x = 6 + k * ((w - 12) / 6); m.box(x, 6, 33, x + 3, 9, 33 + (k % 2 ? 9 : 12), bott[k % bott.length]); }
  for (const x of [w * 0.28, w * 0.72]) { m.cyl('z', x, d - 5, 0, 1, 0, 18, leg); m.cyl('z', x, d - 5, 0, 5, 18, 21, seat); }
  return m;
}
// an exercise bike: its frame, the flywheel at the front, the saddle and the handlebars, a little screen
export function exBike(w = 32, d = 32, tier = 1) {
  // (12-30: seen from behind the saddle it was a post on a plate. A frame of its own: a wheel in a guard at the front, the pedals either side, bars that curve back, a saddle with its nose)
  const m = new Vox(w, d, 44), c = w / 2;
  const fr = m.mat({ ramp: R(tier >= 2 ? '#3a3c46' : '#5a6a7a'), k: 3 }), fly = m.mat({ ramp: MAT.chrome, k: 3 }), blk = m.mat({ ramp: R('#1c1c22'), k: 3 }), scr = m.mat({ ramp: R('#3ad0e8'), k: 3, emi: [90, 220, 255, 90] }), red = m.mat({ ramp: R('#d04030'), k: 3 }), mat = m.mat({ ramp: R('#2c2e36'), k: 2 });
  m.box(c - 12, 1, 0, c + 12, d - 1, 1, mat);
  m.box(c - 9, 4, 1, c + 9, 7, 4, fr); m.box(c - 9, d - 6, 1, c + 9, d - 3, 4, fr); m.box(c - 2, 6, 1, c + 2, d - 5, 4, fr);
  m.cyl('x', 0, 9, 13, 9, c - 3, c + 3, red); m.cyl('x', 0, 9, 13, 6, c - 4, c + 4, fly); m.cyl('x', 0, 9, 13, 2, c - 5, c + 5, blk);
  m.box(c - 2, 15, 8, c + 2, 19, 12, fr); m.box(c - 7, 16, 9, c + 7, 18, 11, fly); m.box(c - 10, 15, 6, c - 5, 20, 8, blk); m.box(c + 5, 15, 13, c + 10, 20, 15, blk);
  m.box(c - 1, 22, 4, c + 1, 24, 25, fly); m.box(c - 2, 22, 4, c + 2, 25, 16, fr);
  m.box(c - 5, 22, 25, c + 5, d - 3, 28, blk); m.box(c - 2, 17, 25, c + 2, 23, 28, blk);
  m.box(c - 2, 8, 18, c + 2, 11, 33, fr);
  m.box(c - 11, 8, 32, c + 11, 11, 35, fr); for (const x of [c - 11, c + 9]) m.box(x, 11, 32, x + 2, 18, 35, blk);
  m.box(c - 5, 7, 34, c + 5, 10, 42, blk); m.box(c - 4, 10, 36, c + 4, 11, 41, scr);
  return m;
}
// the storeroom's shelves: a steel rack, three shelves of boxes, blocks of stone and scrap
export function shelves(w = 64, d = 32, tier = 1) {
  const m = new Vox(w, d, 56);
  const st = m.mat({ ramp: R('#6a727a'), k: 3 }), box = m.mat({ ramp: R('#b08a5a'), k: 3, shade: (x, y, z) => (Math.round(z) % 8 === 0 ? -0.6 : 0) }), stone = m.mat({ ramp: R('#a8a294'), k: 3 }), scrap = m.mat({ ramp: R('#7a5a44'), k: 3, shade: (x, y, z) => (hash(Math.round(x), Math.round(z), 5) > 0.7 ? 0.7 : 0) });
  for (const x of [2, w - 4]) for (const y of [6, d - 4]) m.box(x, y, 0, x + 2, y + 2, 54, st);
  for (const z of [2, 20, 38]) m.box(2, 6, z, w - 2, d - 2, z + 2, st);
  for (let k = 0; k < 3; k++) { const z = 4 + k * 18; m.box(6, 9, z, 6 + 14, d - 5, z + 12, box); m.box(24, 10, z, 36, d - 5, z + 7, k === 1 ? scrap : stone); m.box(40, 9, z, w - 6, d - 5, z + (k === 2 ? 14 : 10), k ? box : stone); }
  void tier;
  return m;
}
// a woodpile: split logs stacked crosswise, their pale cut ends towards you
export function woodpile(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 30);
  const bark = m.mat({ ramp: R('#5a3a24'), k: 3, shade: grain(0.6) }), end = m.mat({ ramp: R('#d8b07a'), k: 3, shade: (x, y, z) => (Math.round(Math.hypot(x % 7 - 3.5, z % 7 - 3.5)) % 2 ? -0.4 : 0) });
  for (let row = 0; row < 4; row++) for (let k = 0; k < 4 - (row > 2 ? 1 : 0); k++) {
    const x = 3 + k * 7 + (row % 2) * 3, z = 3 + row * 6.5;
    if (x + 6 > w - 1) continue;
    m.cyl('y', x + 3, 0, z, 3.3, 6, d - 3, bark); m.cyl('y', x + 3, 0, z, 2.6, d - 3, d - 1, end);
  }
  void tier;
  return m;
}
// ---- 12-16: the decorations (the owner: "Decorations for interiors, finish interior decorations"; shared/homedecor.js PIECES) --
// Each takes (w, d, tier, on, look): on - lit, the lamps and screens at night; look - which of its looks (a placed piece's
// s). The ones on a wall are made against y = 0, the wall behind them, as the painting is.
const LK = (look, n) => ((Math.trunc(look) % n) + n) % n;
// a poster, pinned up unframed: a band's bolt, a film's sunset skyline, a holiday's palm and sun, a race's number, a
// mountain, a rocket
export function poster(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 46), k = LK(look, 6), cx = w / 2, z0 = 17, z1 = 43, zc = (z0 + z1) / 2;
  const C = [['#1e1e28', '#e8c040', '#c8302c'], ['#e88a3a', '#3a1e30', '#f8e0a0'], ['#5ab0d8', '#f0d890', '#2f7a4a'], ['#2f5a9a', '#f2f0ea', '#c8302c'], ['#8ab8d8', '#f2f0ea', '#4a5a6a'], ['#141a2e', '#e8e4dc', '#e8603a']][k].map((c) => m.mat({ ramp: R(c), k: 3 }));
  const edge = m.mat({ ramp: R('#f2f0e8'), k: 4 });
  m.fill((x, y, z) => {
    const u = x - cx, v = z - zc;
    if (k && (x < 8 || x > w - 8 || z < z0 + 1 || z > z1 - 1)) return edge;   // (its white margin: the band's bleeds off)
    if (k === 0) return Math.abs(u + v * 0.4 + (v > 0 ? 1.6 : -1.6)) < 2 && Math.abs(v) < 9 ? C[1] : z < z0 + 5 && Math.round(z) % 2 === 0 && Math.abs(u) < 7 ? C[2] : C[0];
    if (k === 1) return v < -5 + (Math.floor((u + 9) / 3) * 5 % 7) * 0.9 ? C[1] : Math.hypot(u, v - 1) < 5 ? C[2] : C[0];
    if (k === 2) return v < -7 ? C[1] : Math.abs(u + 3 - (v + 7) * 0.12) < 0.9 && v < 4 ? C[2] : Math.hypot(u + 2, (v - 5) * 1.6) < 4.5 && (Math.round(u + v) & 1) ? C[2] : Math.hypot(u - 5, v - 7) < 2.6 ? C[1] : C[0];
    if (k === 3) return Math.hypot(u, v) < 6 ? (Math.abs(u) < 1.2 && Math.abs(v) < 4 ? C[0] : C[1]) : Math.abs(u - v * 0.6) < 2 ? C[2] : C[0];
    if (k === 4) return v < -6 ? C[2] : v < 6 - Math.abs(u) * 1.3 ? (v > 2 - Math.abs(u) * 1.3 ? C[1] : C[2]) : C[0];
    return Math.abs(u) < 2.2 - Math.max(0, v - 4) * 0.5 && v > -5 && v < 9 ? C[1] : Math.abs(u) < 4 && v > -8 && v <= -5 ? C[2] : (Math.round(x * 3 + z * 7) % 11 === 0 ? C[1] : C[0]);
  }, 7, 0, z0, w - 7, 1, z1);
  void tier; void on;
  return m;
}
// a mirror on the wall: an arched glass in a frame (gilt in the dearer homes), the light across it
export function mirror(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 48), cx = w / 2;
  const fr = m.mat({ ramp: R(tier >= 2 ? '#d8b050' : '#6a4a2a'), k: 3 }), gl = m.mat({ ramp: R('#a8c4d4', 6), k: 4, gloss: 0.6, shade: (x, y, z) => (Math.abs((x - z * 0.7 + 60) % 11) < 1.4 ? 1.6 : 0) });
  const arch = (x, z, r) => z >= 18 && (z > 36 ? Math.hypot(x - cx, z - 36) : Math.abs(x - cx)) <= r;
  m.fill((x, y, z) => (arch(x, z, 9) ? fr : -1), 0, 0, 16, w, 3, 47);
  m.fill((x, y, z) => (arch(x, z, 7) && z >= 20 ? gl : -1), 0, 2, 16, w, 3, 47);
  return m;
}
// a clock on the wall: a round face, its four marks, the hands at ten past ten
export function wallClock(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 46), cx = w / 2, cz = 32;
  const rim = m.mat({ ramp: R(tier >= 3 ? '#d8b050' : tier >= 2 ? '#5a3824' : '#2a2a30'), k: 3 }), face = m.mat({ ramp: R('#f2eee0'), k: 4 }), hand = m.mat({ ramp: R('#1e1e24'), k: 2 }), red = m.mat({ ramp: R('#c8302c'), k: 3 });
  m.cyl('y', cx, 0, cz, 9, 0, 3, rim); m.cyl('y', cx, 0, cz, 7.2, 2, 3, face);
  for (const [dx, dz] of [[0, 6], [6, 0], [0, -6], [-6, 0]]) m.set(cx + dx, 2, cz + dz, hand);
  for (let k = 1; k < 5; k++) m.set(cx - k * 0.75, 2, cz + k * 0.9, hand);
  for (let k = 1; k < 6; k++) m.set(cx + k * 0.6, 2, cz + k * 0.95, hand);
  m.set(cx, 2, cz, red);
  return m;
}
// a shelf on two brackets: a cup, a few books, a little plant
export function wallShelf(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 46);
  const wd = m.mat({ ramp: R(P.wood), k: 3, shade: grain(0.4) }), gold = m.mat({ ramp: R('#e0b840'), k: 4, gloss: 0.5 }), pot = m.mat({ ramp: R('#b8643a'), k: 3 }), lf = m.mat({ ramp: MAT.leaf, k: 4 });
  const bk = ['#8a2a2a', '#2a5a8a', '#3a6a3a'].map((c) => m.mat({ ramp: R(c), k: 3 }));
  m.box(3, 0, 26, w - 3, 6, 28, wd); m.box(5, 0, 22, 7, 5, 26, wd); m.box(w - 7, 0, 22, w - 5, 5, 26, wd);
  m.box(8, 2, 28, 12, 5, 29, gold); m.box(9.5, 3, 29, 10.5, 4, 31, gold); m.cyl('z', 10, 3.5, 0, 2.6, 31, 35, gold);
  bk.forEach((b, i) => m.box(15 + i * 3, 1, 28, 17 + i * 3, 5, 34 + (i % 2) * 2, b));
  m.cyl('z', w - 8, 3, 0, 2, 28, 31, pot); m.ell(w - 8, 3, 33.5, 3, 2.5, 3, lf);
  return m;
}
// a stag's antlers on a wooden shield
export function antlers(w = 32, d = 32, tier = 1) {
  const m = new Vox(w, d, 48), cx = w / 2;
  const wd = m.mat({ ramp: R(L4(tier).wood), k: 3 }), bone = m.mat({ ramp: R('#e8dcc0'), k: 4 }), sk = m.mat({ ramp: R('#d8ccb0'), k: 3 });
  m.fill((x, y, z) => (Math.abs(x - cx) < 5.5 - Math.max(0, 24 - z) * 0.7 ? wd : -1), 0, 0, 18, w, 2, 31);
  m.ell(cx, 2.5, 27, 2.6, 1.5, 3, sk);
  const beam = (t, s) => [cx + s * (1.5 + t * 11), 28 + t * 15 - t * t * 4];
  for (const s of [-1, 1]) {
    for (let t = 0; t <= 1; t += 0.03) { const [x, z] = beam(t, s); m.box(x - 0.8, 1, z - 0.8, x + 0.8, 3, z + 0.8, bone); }
    for (const [t0, len] of [[0.3, 6], [0.55, 5], [0.8, 4]]) { const [bx, bz] = beam(t0, s); for (let k = 0; k < len; k++) m.box(bx - s * k * 0.3 - 0.7, 1, bz + k, bx - s * k * 0.3 + 0.7, 3, bz + k + 1, bone); }
  }
  return m;
}
// the one that did not get away, on its board: a trout, a bass, a pike
export function mountedFish(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 46), cx = w / 2, cz = 31, col = [['#4a8a9a', '#d8e0d0'], ['#b86a3a', '#f0d8b0'], ['#5a7a3a', '#e0e0b8']][LK(look, 3)];
  const wd = m.mat({ ramp: R(L4(tier).wood), k: 3 }), back = m.mat({ ramp: R(col[0]), k: 4, shade: (x, y, z) => (hash(Math.round(x), Math.round(z), 4) > 0.75 ? -0.7 : 0) }), belly = m.mat({ ramp: R(col[1]), k: 4 }), eye = m.mat({ ramp: R('#141418'), k: 2 });
  m.fill((x, y, z) => (((x - cx) / 12.5) ** 2 + ((z - cz) / 7.5) ** 2 <= 1 ? wd : -1), 0, 0, 20, w, 2, 42);
  m.fill((x, y, z) => { const u = (x - cx - 1) / 8, v = (z - cz) / 3.4; return u * u + v * v <= 1 ? (z > cz + 0.2 ? back : belly) : -1; }, 0, 2, 24, w, 4, 38);
  m.fill((x, y, z) => { const u = cx - 6 - x; return u >= 0 && u < 4.5 && Math.abs(z - cz) < 1 + u * 0.9 ? back : -1; }, 0, 2, 24, w, 3, 38);
  m.box(cx, 2, cz + 3, cx + 4, 3, cz + 5, back);
  m.set(cx + 6, 3, cz + 1, eye);
  void on;
  return m;
}
// a guitar hung by its neck: an acoustic, a red one, a black electric
export function wallGuitar(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 50), cx = w / 2, k = LK(look, 3);
  const body = m.mat({ ramp: R(['#c88a48', '#a83a2a', '#22222a'][k]), k: 4, gloss: 0.4 }), neck = m.mat({ ramp: R('#5a3824'), k: 3 }), hole = m.mat({ ramp: R(k === 2 ? '#e8e4dc' : '#1a1210'), k: 2 }), head = m.mat({ ramp: R(k === 2 ? '#e8e4dc' : '#3a2418'), k: 3 }), hook = m.mat({ ramp: R('#8a8e96'), k: 3 });
  m.fill((x, y, z) => (((x - cx) / 6.5) ** 2 + ((z - 19) / 5.5) ** 2 <= 1 || ((x - cx) / 5) ** 2 + ((z - 26.5) / 4.5) ** 2 <= 1 ? body : -1), 0, 0, 12, w, 2, 33);
  if (k === 2) m.box(cx - 2, 1, 17, cx + 2, 2, 24, hole); else m.fill((x, y, z) => (Math.hypot(x - cx, z - 23) < 1.9 ? hole : -1), 0, 1, 19, w, 2, 27);
  m.box(cx - 1, 0, 30, cx + 1, 2, 43, neck); m.box(cx - 2, 0, 43, cx + 2, 2, 47, head); m.box(cx - 3, 0, 44, cx + 3, 1, 45, hook);
  void tier; void on;
  return m;
}
// curtains over a window: a rod, the two drapes drawn back and tied - wine, blue, green, gold, cream
export function curtains(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 50);
  const cl = m.mat({ ramp: R(['#8a2a34', '#2f5a7a', '#5a7a4a', '#c8a050', '#e8e0d0'][LK(look, 5)]), k: 4, shade: (x) => (Math.round(x) % 3 === 0 ? -0.8 : 0) }), rod = m.mat({ ramp: R(tier >= 2 ? '#d8b050' : '#4a3a2a'), k: 3 }), tie = m.mat({ ramp: R('#e0c070'), k: 3 });
  m.box(0, 0, 45, w, 2, 47, rod);
  for (const s of [0, 1]) m.fill((x, y, z) => { const e = s ? w - 1 - x : x - 1, wd = 4.5 + Math.abs(z - 25) * 0.22; return e >= 0 && e < wd ? (Math.abs(z - 25) < 1 ? tie : cl) : -1; }, 0, 0, 9, w, 3, 45);
  void on;
  return m;
}
// a lamp on the wall: a little arm and its shade (lit at night)
export function sconce(w = 32, d = 32, tier = 1, on = 0) {
  const m = new Vox(w, d, 46), cx = w / 2;
  const br = m.mat({ ramp: R(tier >= 2 ? '#c8a050' : '#3a3a40'), k: 4 }), sh = m.mat({ ramp: R('#f0d8a0', 5, 3), k: 2, emi: [255, 200, 120, 30 + on * 160], flag: F_NOCAST });
  m.box(cx - 2, 0, 27, cx + 2, 1, 35, br); m.box(cx - 0.5, 1, 29, cx + 0.5, 4, 30, br); m.box(cx - 0.5, 3, 29, cx + 0.5, 4, 33, br);
  m.fill((x, y, z) => (Math.hypot(x - cx, y - 3.5) <= 2 + (39 - z) * 0.4 ? sh : -1), 0, 0, 33, w, 8, 39);
  return m;
}
// a neon sign, its tube bent to a shape: a heart, a star, a bolt, a note, a cocktail, a cactus (glowing; brighter at night)
export function neon(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 46), k = LK(look, 6), cx = w / 2, cz = 31;
  const c = NEON_RGB[k], tube = m.mat({ ramp: R(`#${c.map((q) => Math.round(q).toString(16).padStart(2, '0')).join('')}`, 4, 3), k: 2, emi: [...c, 110 + on * 140], flag: F_NOCAST });
  const tube2 = m.mat({ ramp: R('#f0f0f0', 4, 3), k: 2, emi: [k === 4 ? 120 : 255, 255, k === 4 ? 140 : 200, 90 + on * 140], flag: F_NOCAST });
  const heart = (u, v) => { const a = u / 8.5, b = (v + 1) / 8.5; return (a * a + b * b - 1) ** 3 - a * a * b * b * b < 0; };
  const star = (u, v) => { const r = Math.hypot(u, v), t = Math.atan2(u, v), q = ((t / (Math.PI * 2 / 5)) % 1 + 1) % 1; return r < 4 + 5.5 * Math.abs(q - 0.5) * 2; };
  const out = (f, u, v) => f(u, v) && !(f(u * 1.45, v * 1.45) && f(u * 1.45 + 0.01, v * 1.45));
  m.fill((x, y, z) => {
    const u = x - cx, v = z - cz;
    if (k === 0) return out(heart, u, v) ? tube : -1;
    if (k === 1) return out(star, u, v) ? tube : -1;
    if (k === 2) return Math.abs(u + v * 0.45 + (v > 0 ? 2.2 : -2.2)) < 1.1 && Math.abs(v) < 9 || (Math.abs(v) < 1 && Math.abs(u) < 3.4) ? tube : -1;
    if (k === 3) return Math.hypot(u + 3, (v + 6) * 1.2) < 3 || (Math.abs(u) < 0.9 && v > -6 && v < 8) || (v > 5 && v < 8 && u >= 0 && u < 5 - (8 - v) * 0.8) ? tube : -1;
    if (k === 4) return (v > 0 && v < 7 && Math.abs(Math.abs(u) - v * 0.95) < 1) || (Math.abs(v - 7) < 0.8 && Math.abs(u) < 7) || (Math.abs(u) < 0.8 && v <= 0 && v > -7) || (Math.abs(v + 7) < 0.8 && Math.abs(u) < 4) ? tube : Math.hypot(u - 2, v - 4) < 1.3 ? tube2 : -1;
    return (Math.abs(u) < 1.6 && v > -9 && v < 9) || (Math.abs(u + 4.5) < 1.2 && v > -1 && v < 5) || (Math.abs(v + 1) < 1.1 && u < 0 && u > -5) || (Math.abs(u - 4.5) < 1.2 && v > -4 && v < 3) || (Math.abs(v + 4) < 1.1 && u > 0 && u < 5) ? tube : -1;
  }, 4, 1, 19, w - 4, 2, 43);
  void tier;
  return m;
}
export const NEON_RGB = [[255, 70, 110], [255, 214, 70], [80, 190, 255], [90, 240, 220], [255, 120, 220], [110, 240, 110]];
// a chandelier, hung from the ceiling on its chain: a ring of lights on four arms (a mansion's dripping with crystal)
export function chandelier(w = 32, d = 32, tier = 1, on = 0) {
  const m = new Vox(w, d, 76), cx = w / 2, cy = d / 2;
  const br = m.mat({ ramp: R(tier >= 2 ? '#c8a050' : '#3a3a40'), k: 4, gloss: 0.4, flag: F_NOCAST }), bulb = m.mat({ ramp: R('#f8ecc0', 5, 3), k: 2, emi: [255, 214, 140, 70 + on * 180], flag: F_NOCAST }), cr = m.mat({ ramp: R('#d8ecf4'), k: 4, flag: F_GLASS | F_NOCAST });
  m.box(cx - 0.5, cy - 0.5, 64, cx + 0.5, cy + 0.5, 76, br);
  m.cyl('z', cx, cy, 0, 2.5, 61, 64, br);
  m.fill((x, y) => { const r = Math.hypot(x - cx, y - cy); return r <= 10.2 && r >= 8.2 ? br : -1; }, 0, 0, 57, w, d, 59);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; for (let t = 0; t < 9; t += 0.5) m.set(cx + Math.cos(a) * t, cy + Math.sin(a) * t, 58 + (9 - t) * 0.45, br); }
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, x = cx + Math.cos(a) * 9.2, y = cy + Math.sin(a) * 9.2; m.box(x - 1, y - 1, 59, x + 1, y + 1, 63, bulb); if (tier >= 3) m.box(x - 0.5, y - 0.5, 53, x + 0.5, y + 0.5, 57, cr); }
  if (tier >= 3) { m.box(cx - 1, cy - 1, 53, cx + 1, cy + 1, 61, cr); m.box(cx - 0.5, cy - 0.5, 50, cx + 0.5, cy + 0.5, 53, cr); }
  return m;
}
// flowers in a vase on a little round stand: white china, blue, terracotta, black
export function vase(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const P = L4(tier), m = new Vox(w, d, 44), cx = w / 2, cy = d / 2 + 1, k = LK(look, 4);
  const wd = m.mat({ ramp: R(P.wood), k: 3 }), cer = m.mat({ ramp: R(['#e8e4dc', '#3a6a9a', '#c8643a', '#2a2a30'][k]), k: 4, gloss: 0.5 }), st = m.mat({ ramp: MAT.leafDark, k: 3 });
  const fl = ['#e8404a', '#f0c840', '#e87aa8', '#f2f0ea', '#9a6ad0'].map((c) => m.mat({ ramp: R(c), k: 4 }));
  m.cyl('z', cx, cy, 0, 5, 0, 2, wd); m.cyl('z', cx, cy, 0, 1.5, 2, 16, wd); m.cyl('z', cx, cy, 0, 7, 16, 18, wd);
  m.fill((x, y, z) => { const r = Math.hypot(x - cx, y - cy), rr = z < 22 ? 3.6 : z < 25 ? 3.6 - (z - 22) * 0.6 : 2; return r <= rr ? cer : -1; }, 0, 0, 18, w, d, 27);
  for (let j = 0; j < 7; j++) { const a = j * 0.9 + k, r = 1 + (j % 3) * 2, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.8, top = 31 + (j % 4) * 2; m.box(x, y, 26, x + 1, y + 1, top, st); m.ell(x + 0.5, y + 0.5, top + 1, 2.2, 2.2, 1.8, fl[(j + k) % 5]); }
  m.smooth = 1;
  void on;
  return m;
}
// a statue on its plinth: a marble bust, a bronze twisting up, an urn
export function statue(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 54), cx = w / 2, cy = d / 2 + 1, k = LK(look, 3);
  const stone = m.mat({ ramp: R('#b8b4a8'), k: 3 }), body = m.mat({ ramp: R(k === 1 ? '#8a6a3a' : '#eceae2'), k: 5, gloss: k === 1 ? 0.5 : 0.2 }), gold = m.mat({ ramp: R('#d8b050'), k: 4 });
  m.box(cx - 7, cy - 7, 0, cx + 7, cy + 7, 3, stone); m.box(cx - 5, cy - 5, 3, cx + 5, cy + 5, 17, stone); m.box(cx - 6, cy - 6, 17, cx + 6, cy + 6, 19, stone);
  if (tier >= 3) m.box(cx - 4, cy + 5, 8, cx + 4, cy + 6, 12, gold);
  if (k === 0) { m.ell(cx, cy, 23, 6.5, 4, 4.5, body); m.cyl('z', cx, cy, 0, 2, 26, 30, body); m.ell(cx, cy, 33, 3.6, 3.8, 4.4, body); m.ell(cx, cy - 1, 35, 3.9, 3.4, 2.8, body); }
  else if (k === 1) { for (let z = 19; z < 47; z++) { const a = (z - 19) * 0.24, r = 4.6 - Math.abs(z - 33) * 0.14; m.ell(cx + Math.cos(a) * 2.6, cy + Math.sin(a) * 2.6, z, r, r, 1, body); } }
  else { m.cyl('z', cx, cy, 0, 4, 19, 21, body); m.fill((x, y, z) => { const r = Math.hypot(x - cx, y - cy), t = (z - 21) / 20, rr = t < 0.55 ? 2.4 + Math.sin(t / 0.55 * Math.PI) * 4 : 2.4 + (t - 0.55) * 4; return r <= rr ? body : -1; }, 0, 0, 21, w, d, 41); m.cyl('z', cx, cy, 0, 4.6, 41, 43, body); }
  m.smooth = 1;
  void on;
  return m;
}
// a globe on its wooden stand: the seas, the lands, the brass meridian over it
export function globe(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 44), cx = w / 2, cy = d / 2 + 1, cz = 28;
  const wd = m.mat({ ramp: R(P.wood), k: 3 }), sea = m.mat({ ramp: R('#3a78b0'), k: 4, gloss: 0.3 }), land = m.mat({ ramp: R('#6a9a4a'), k: 4 }), brass = m.mat({ ramp: R('#c8a050'), k: 4 });
  m.cyl('z', cx, cy, 0, 7, 0, 2, wd); m.cyl('z', cx, cy, 0, 1.5, 2, 19, wd);
  for (const [dx, dy] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) m.box(cx + dx - 1, cy + dy - 1, 0, cx + dx + 1, cy + dy + 1, 4, wd);
  m.fill((x, y, z) => { const dx = x - cx, dy = y - cy, dz = z - cz; if (Math.hypot(dx, dy, dz) > 8) return -1; const u = Math.atan2(dy, dx) * 2.2 + dz * 0.35, v = dz * 0.4; return Math.sin(u) * Math.cos(v * 1.3 + 1) + Math.sin(u * 2.3 + v) * 0.5 > 0.35 ? land : sea; }, 0, 0, 19, w, d, 38);
  m.fill((x, y, z) => { const r = Math.hypot(y - cy, z - cz); return Math.abs(x - cx) < 0.8 && r <= 9.7 && r >= 8.4 && y <= cy + 3 ? brass : -1; }, 0, 0, 17, w, d, 40);
  m.smooth = 1;
  return m;
}
// a grandfather clock: the base, the long case with its pendulum behind glass, the hood and its face
export function grandfatherClock(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 62), cx = w / 2, f = d - 6;
  const wd = m.mat({ ramp: R(P.wood), k: 3, shade: grain(0.4) }), dk = m.mat({ ramp: R(P.dark), k: 3 }), face = m.mat({ ramp: R('#f2eee0'), k: 4 }), hand = m.mat({ ramp: R('#1e1e24'), k: 2 }), gl = m.mat({ ramp: R('#2a2622'), k: 3 }), gold = m.mat({ ramp: R('#d8b050'), k: 4, gloss: 0.5 });
  m.box(cx - 8, 9, 0, cx + 8, f, 8, dk);
  m.box(cx - 6, 10, 8, cx + 6, f - 1, 40, wd);
  m.box(cx - 4, f - 2, 12, cx + 4, f - 1, 37, gl);
  m.box(cx - 0.5, f - 2, 18, cx + 0.5, f - 1, 36, gold); m.cyl('y', cx, 0, 16, 2.4, f - 2, f - 1, gold);
  m.box(cx - 8, 9, 40, cx + 8, f, 56, wd);
  m.cyl('y', cx, 0, 48, 6, f - 1, f, face);
  for (const [dx, dz] of [[0, 4], [4, 0], [0, -4], [-4, 0]]) m.set(cx + dx, f - 1, 48 + dz, hand);
  m.box(cx - 0.5, f - 1, 48, cx + 0.5, f, 52, hand); m.box(cx, f - 1, 47.5, cx + 3, f, 48.5, hand);
  m.fill((x, y, z) => (Math.abs(x - cx) <= 9 - (z - 56) * 1.6 ? dk : -1), 0, 9, 56, w, f, 61);
  return m;
}
// a fish tank on its cabinet (w its length): the water lit from its hood, sand, weed, the fish
export function aquarium(w = 64, d = 32, tier = 1, on = 0) {
  const P = L4(tier), m = new Vox(w, d, 40), f = d - 5;
  const cab = m.mat({ ramp: R(P.dark), k: 3 }), hood = m.mat({ ramp: R('#1e1e24'), k: 2 });
  const water = m.mat({ ramp: R('#3a8ab8', 6), k: 3, emi: [90, 190, 255, 50 + on * 110], flag: F_NOCAST }), sand = m.mat({ ramp: R('#d8c890'), k: 3 }), weed = m.mat({ ramp: R('#3a9a4a'), k: 3, emi: [80, 220, 120, 40 + on * 60], flag: F_NOCAST });
  const fish = [[240, 128, 48], [240, 208, 64], [232, 74, 106], [232, 232, 240]].map((c) => m.mat({ ramp: R(`#${c.map((q) => q.toString(16).padStart(2, '0')).join('')}`), k: 3, emi: [...c, 90 + on * 100], flag: F_NOCAST }));
  const top = m.mat({ ramp: R('#6ab8e0', 6), k: 3, emi: [120, 210, 255, 60 + on * 110], flag: F_NOCAST, shade: (x, y) => (hash(Math.round(x / 2), Math.round(y / 2), 8) > 0.82 ? 1.2 : 0) });
  m.box(3, 8, 0, w - 3, f + 1, 14, cab);
  m.box(4, 9, 14, w - 4, f, 33, water); m.box(4, 9, 14, w - 4, f, 16, sand); m.box(4, 9, 33, w - 4, f, 34, top);   // (the water's top, seen from above: the tank is open, a rim round it)
  m.fill((x, y) => (x < 5 || x >= w - 5 || y < 10 || y >= f - 1 ? hood : -1), 3, 8, 33, w - 3, f + 1, 35);
  m.box(w / 2 - 7, 8, 35, w / 2 + 7, 11, 37, hood);   // (its light, along the back)
  for (let x = 8; x < w - 8; x += 7) { const hh = 5 + Math.floor(hash(x, 3, 4) * 9); for (let z = 16; z < 16 + hh; z++) m.set(x + Math.round(Math.sin(z * 0.9 + x)), f - 1, z, weed); }
  for (let k = 0; k < Math.max(3, Math.round(w / 11)); k++) { const x = 8 + hash(k, 7, 2) * (w - 20), z = 19 + hash(k, 9, 5) * 12, c = fish[k % 4]; m.box(x, f - 1, z, x + 3, f, z + 2, c); m.set(x + (k % 2 ? 3 : -1), f - 1, z + 0.5, c); }
  return m;
}
// a Christmas tree: its tiers of green, the lights wound round it, a star on top, the presents under it
export function xmasTree(w = 32, d = 32, tier = 1, on = 0) {
  const m = new Vox(w, d, 58), cx = w / 2, cy = d / 2 + 1;
  const trunk = m.mat({ ramp: R('#5a3a24'), k: 3 }), gr = m.mat({ ramp: R('#2a6a3a'), k: 4 }), gr2 = m.mat({ ramp: R('#1e5230'), k: 4 });
  const star = m.mat({ ramp: R('#f8e070', 5, 3), k: 2, emi: [255, 230, 120, 90 + on * 160], flag: F_NOCAST });
  const li = [[255, 70, 60], [255, 210, 70], [70, 160, 255], [255, 120, 220]].map((c) => m.mat({ ramp: R('#f0f0f0'), k: 2, emi: [...c, 130 + on * 120], flag: F_NOCAST }));
  const gift = ['#c8302c', '#2f6ab0', '#e8c040'].map((c) => m.mat({ ramp: R(c), k: 3 })), rib = m.mat({ ramp: R('#f2f0ea'), k: 4 });
  const rad = (z) => { const layer = Math.floor((z - 6) / 14), t = (z - 6) % 14; return Math.max(1.2, (11 - layer * 2.6) * (1 - t / 17)); };
  m.cyl('z', cx, cy, 0, 2, 0, 8, trunk);
  for (let z = 6; z < 48; z++) m.cyl('z', cx, cy, 0, rad(z), z, z + 1, (z + Math.floor((z - 6) / 14)) % 3 ? gr : gr2);
  for (let k = 0; k < 22; k++) { const z = 8 + k * 1.8, a = k * 2.4; m.set(cx + Math.cos(a) * rad(z), cy + Math.sin(a) * rad(z), z, li[k % 4]); }
  m.box(cx - 2, cy - 0.5, 49, cx + 2, cy + 0.5, 52, star); m.box(cx - 0.5, cy - 0.5, 47, cx + 0.5, cy + 0.5, 55, star);
  m.box(cx - 12, cy + 4, 0, cx - 6, cy + 9, 5, gift[0]); m.box(cx - 9.5, cy + 4, 0, cx - 8.5, cy + 9, 5.5, rib);
  m.box(cx + 5, cy + 5, 0, cx + 11, cy + 10, 4, gift[1]); m.box(cx + 7.5, cy + 5, 0, cx + 8.5, cy + 10, 4.5, rib);
  m.box(cx - 3, cy + 8, 0, cx + 2, cy + 12, 3, gift[2]);
  void tier;
  return m;
}
// a low table for in front of the couch: magazines, a bowl of fruit (a mansion's a sheet of glass on brass)
export function coffeeTable(w = 32, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 18);
  const tp = tier >= 3 ? m.mat({ ramp: R('#b8d4dc'), k: 4, flag: F_GLASS }) : m.mat({ ramp: R(P.wood), k: 3, shade: grain(0.4) }), leg = m.mat({ ramp: R(tier >= 3 ? '#c8a050' : P.dark), k: 3 });
  const mag = ['#c8302c', '#2f6ab0'].map((c) => m.mat({ ramp: R(c), k: 3 })), bowl = m.mat({ ramp: R('#e8e4dc'), k: 4 }), fruit = m.mat({ ramp: R('#e8a030'), k: 4 });
  m.box(3, 7, 9, w - 3, d - 5, 11, tp);
  for (const [x, y] of [[4, 8], [w - 6, 8], [4, d - 8], [w - 6, d - 8]]) m.box(x, y, 0, x + 2, y + 2, 9, leg);
  m.box(6, 10, 11, 14, 17, 12, mag[0]); m.box(8, 12, 12, 16, 19, 13, mag[1]);
  m.cyl('z', w - 10, d / 2 + 1, 0, 4, 11, 13, bowl); m.ell(w - 10, d / 2 + 1, 14, 2.5, 2.5, 1.5, fruit);
  return m;
}
// a desk (w its length): the drawers, the monitor (lit at night) and its keyboard, papers, a mug; the chair tucked in
export function desk(w = 64, d = 32, tier = 1, on = 0) {
  const P = L4(tier), m = new Vox(w, d, 44);
  const tp = m.mat({ ramp: R(P.wood), k: 3, shade: grain(0.4) }), leg = m.mat({ ramp: R(P.dark), k: 3 }), blk = m.mat({ ramp: R('#1e1e24'), k: 2 }), scr = m.mat({ ramp: R('#2a4a6a'), k: 2, emi: [130, 190, 255, 50 + on * 130], flag: F_NOCAST });
  const key = m.mat({ ramp: R('#d8d8d0'), k: 3 }), seat = m.mat({ ramp: R(P.fab), k: 3 }), paper = m.mat({ ramp: R('#f2f0e8'), k: 4 }), mug = m.mat({ ramp: R('#c8302c'), k: 3 });
  m.box(2, 3, 20, w - 2, 19, 22, tp);
  m.box(3, 4, 0, 16, 18, 20, leg); m.box(w - 5, 4, 0, w - 3, 18, 20, leg);
  for (const z of [6, 13]) m.box(7, 18, z, 12, 19, z + 1, key);
  m.box(w / 2 - 9, 5, 24, w / 2 + 9, 7, 37, blk); m.box(w / 2 - 8, 7, 25, w / 2 + 8, 8, 36, scr); m.box(w / 2 - 2, 5, 22, w / 2 + 2, 9, 24, blk);
  m.box(w / 2 - 7, 12, 22, w / 2 + 7, 16, 23, key);
  m.box(w - 16, 8, 22, w - 9, 16, 23, paper); m.cyl('z', 9, 9, 0, 2, 22, 26, mug);
  m.box(w / 2 - 6, 21, 10, w / 2 + 6, 30, 13, seat); m.box(w / 2 - 6, 28, 13, w / 2 + 6, 30, 26, seat); m.box(w / 2 - 1, 24, 0, w / 2 + 1, 27, 10, leg); m.box(w / 2 - 5, 22, 0, w / 2 + 5, 29, 2, leg);
  return m;
}
// a dresser (w its length): three rows of drawers, a mirror at its back, a box and two bottles on it
export function dresser(w = 64, d = 32, tier = 1) {
  const P = L4(tier), m = new Vox(w, d, 44), f = d - 5;
  const b = m.mat({ ramp: R(P.wood), k: 3, shade: (x, y, z) => (y > f - 2 && (Math.round(z) % 7 === 1 || Math.abs(x - w / 2) < 0.6) ? -1.1 : grain(0.3)(x, y, z)) }), knob = m.mat({ ramp: R(P.handle), k: 4 });
  const fr = m.mat({ ramp: R(tier >= 2 ? '#d8b050' : P.dark), k: 3 }), gl = m.mat({ ramp: R('#a8c4d4', 6), k: 4, gloss: 0.6, shade: (x, y, z) => (Math.abs((x - z * 0.7 + 60) % 13) < 1.4 ? 1.6 : 0) }), box = m.mat({ ramp: R(P.accent), k: 3 }), bt = m.mat({ ramp: R('#7ab0d8'), k: 4 });
  m.box(3, 8, 0, w - 3, f, 22, b); m.box(2, 7, 22, w - 2, f + 1, 24, b);
  for (const z of [5, 12, 19]) for (const x of [w * 0.28, w * 0.72]) m.box(x - 1.5, f, z - 0.5, x + 1.5, f + 1, z + 0.5, knob);
  m.box(w / 2 - 11, 7, 24, w / 2 + 11, 9, 42, fr); m.box(w / 2 - 9, 9, 26, w / 2 + 9, 10, 40, gl);
  m.box(8, 13, 24, 15, 19, 27, box); m.cyl('z', w - 12, 16, 0, 1.6, 24, 29, bt); m.cyl('z', w - 17, 18, 0, 1.3, 24, 27, bt);
  return m;
}
// an upright piano (w its length) and its bench: the keys, the music on its desk, the pedals
export function piano(w = 64, d = 32, tier = 1) {
  const m = new Vox(w, d, 40);
  const body = m.mat({ ramp: R(tier >= 3 ? '#1a1a1e' : tier >= 2 ? '#3a2418' : '#5a3d2a'), k: 4, gloss: 0.5 }), wh = m.mat({ ramp: R('#f4f2ea'), k: 4, shade: (x) => (Math.round(x) % 2 === 0 ? -0.5 : 0) }), bl = m.mat({ ramp: R('#141418'), k: 2 });
  const seat = m.mat({ ramp: R('#6a1e24'), k: 3 }), gold = m.mat({ ramp: R('#d8b050'), k: 4 }), sheet = m.mat({ ramp: R('#f2f0e8'), k: 4 });
  m.box(3, 3, 0, w - 3, 15, 36, body);
  m.box(3, 15, 16, w - 3, 20, 19, body);
  m.box(5, 15, 19, w - 5, 20, 20, wh);
  for (let x = 6; x < w - 6; x += 2) if ((Math.floor(x / 2) % 7) % 3 !== 2) m.box(x, 15, 20, x + 1, 18, 21, bl);
  m.box(3, 18, 0, 5, 20, 16, body); m.box(w - 5, 18, 0, w - 3, 20, 16, body);
  m.box(w / 2 - 8, 15, 24, w / 2 + 8, 16, 32, sheet);
  m.box(w / 2 - 2, 15, 3, w / 2 - 1, 17, 4, gold); m.box(w / 2 + 1, 15, 3, w / 2 + 2, 17, 4, gold);
  m.box(w / 2 - 10, 23, 8, w / 2 + 10, 30, 11, seat);
  for (const [x, y] of [[w / 2 - 10, 23], [w / 2 + 8, 23], [w / 2 - 10, 28], [w / 2 + 8, 28]]) m.box(x, y, 0, x + 2, y + 2, 8, body);
  return m;
}
// a jukebox: the arched cabinet, its tubes of colour round the front (glowing; brighter at night), the records' window, the grille
export function jukebox(w = 32, d = 32, tier = 1, on = 0) {
  const m = new Vox(w, d, 46), cx = w / 2, f = d - 4;
  const body = m.mat({ ramp: R('#6a2a1e'), k: 3 }), chrome = m.mat({ ramp: R('#c8ccd2'), k: 5, gloss: 0.6 }), grille = m.mat({ ramp: R('#c8a050'), k: 3, shade: (x, y, z) => (Math.round(x + z) % 2 ? -1 : 0) });
  const tube = [[255, 90, 58], [255, 210, 58], [58, 208, 232]].map((c) => m.mat({ ramp: R(`#${c.map((q) => q.toString(16).padStart(2, '0')).join('')}`, 4, 3), k: 2, emi: [...c, 90 + on * 150], flag: F_NOCAST })), win = m.mat({ ramp: R('#3a3028'), k: 3, emi: [255, 220, 160, 40 + on * 90], flag: F_NOCAST });
  const arch = (x, z, r) => (z <= 30 ? Math.abs(x - cx) <= r : Math.hypot(x - cx, z - 30) <= r);
  m.fill((x, y, z) => (arch(x, z, 10) ? body : -1), 0, 8, 0, w, f, 42);
  m.fill((x, y, z) => { if (!arch(x, z, 10)) return -1; if (!arch(x, z, 8)) return z > 6 ? tube[Math.floor((z + Math.abs(x - cx)) / 5) % 3] : chrome; if (z > 24 && z < 34 && Math.abs(x - cx) < 6) return win; if (z > 5 && z < 20 && Math.abs(x - cx) < 6) return grille; if (Math.abs(z - 22) < 1) return chrome; return -1; }, 0, f - 1, 0, w, f, 42);
  void tier;
  return m;
}
// the trophy case (w its length; look: a bit for each thing in it - shared/rules-missions.js TROPHIES, server trophies.js): a
// cabinet with two glass shelves and a strip of light, five places to a shelf. Each thing is a little picture, 5 x 5, two
// voxels to a dot and three deep; an empty place shows its felt.
const CASE_COL = { g: '#f0c040', G: '#a87820', s: '#c8d0dc', S: '#7a8494', r: '#e03a3a', w: '#f6f4ee', k: '#23252c', b: '#3a7ae0', B: '#1f4a9a', t: '#d8b878', n: '#8a5a34', c: '#6ad0f0', o: '#ff9a30' };
const CASE_THINGS = [
  ['.....', '.ggg.', '.GGG.', 'ggggg', 'GGGGG'], ['.sss.', 'sSsSs', 'ssgss', 'sSsSs', '.sss.'], ['..r..', '..w..', 'r.k.b', 'w.w.w', 'r.k.b'], ['..c..', '.cBc.', '.cBc.', '.cBc.', '.cBc.'],
  ['..k..', '..ww.', '..www', 'kkkkk', '.kkk.'], ['.kkk.', 'wwrww', 'wrrrw', 'wwrww', 'wwwww'], ['bbbbb', 'bbgbb', 'bgggb', '.bgb.', '..b..'], ['nn..n', '.nnnn', '..s..', 'nnnn.', 'n..nn'],
  ['tttt.', '.tntt', '.ttrt', '.nttt', '.tttt'], ['n...n', 'nn.nn', '.n.n.', '.nnn.', '..n..'], ['.bbb.', 'bwwwb', 'bwwwb', '.bbb.', '.B.B.'], ['nwkwk', 'nkwkw', 'nwkwk', 'n....', 'n....'],
  ['.....', 'c.cc.', 'ccckc', 'c.BB.', '..G..'], ['.o...', '.oS..', '.sss.', '.sSs.', '.sss.'], ['bbbbb', 'bwwwb', 'bbbbb', '..S..', '..S..'],
  ['wwwww', 'wcrcw', 'wcwcw', 'wbwbw', 'wwwww'],   // (the shelves are full: these stand on top)
  ['..r..', '.ror.', '.ogo.', 'nnnnn', '.n.n.'], ['ggggg', 'ggwgg', '.ggg.', '..G..', '.nnn.'], ['.sSs.', '.SsS.', '.sSs.', '..k..', '..k..'],
];
export function trophyCase(w = 64, d = 32, tier = 1, on = 0, look = 0) {
  const P = L4(tier), m = new Vox(w, d, 68), f = d - 5, x0 = w / 2 - 31;
  const wd = m.mat({ ramp: R(P.dark), k: 3, shade: grain(0.4) }), felt = m.mat({ ramp: R('#4a2030'), k: 2, emi: [120, 60, 70, 24 + on * 30], flag: F_NOCAST }), shelf = m.mat({ ramp: R('#a8d8e0'), k: 4, emi: [150, 220, 230, 30 + on * 24], flag: F_NOCAST });
  const bulb = m.mat({ ramp: R('#fff0c0', 4, 3), k: 2, emi: [255, 236, 180, 120 + on * 130], flag: F_NOCAST }), brass = m.mat({ ramp: R('#c8a050'), k: 4 });
  const col = {}, of = (c) => (col[c] ??= m.mat({ ramp: R(CASE_COL[c]), k: 3, emi: [1, 3, 5].map((i) => parseInt(CASE_COL[c].slice(i, i + 2), 16)).concat(26 + on * 22), flag: F_NOCAST }));
  m.box(x0, 9, 0, x0 + 62, f, 54, wd); m.box(x0 - 1, 8, 0, x0 + 63, f + 1, 8, wd); m.box(x0 - 1, 8, 52, x0 + 63, f + 1, 55, wd);
  m.box(x0 + 2, f - 6, 10, x0 + 60, f, 50, 0); m.box(x0 + 2, f - 7, 10, x0 + 60, f - 6, 50, felt);
  m.box(x0 + 3, f - 5, 49, x0 + 59, f - 2, 50, bulb); m.box(x0 + 27, f, 4, x0 + 35, f + 1, 5, brass);
  for (const z of [23, 36]) m.box(x0 + 2, f - 6, z, x0 + 60, f - 1, z + 1, shelf);
  CASE_THINGS.forEach((rows, i) => {
    if (!((look >> i) & 1)) return;
    const sx = x0 + 3 + (i % 5) * 11.4 + (i > 14 ? 6 : 0), sz = [37, 24, 11, 55][Math.floor(i / 5)];
    rows.forEach((row, r) => { for (let c = 0; c < 5; c++) if (row[c] !== '.') m.box(Math.round(sx) + c * 2, f - 4, sz + (4 - r) * 2, Math.round(sx) + c * 2 + 2, f - 1, sz + (4 - r) * 2 + 2, of(row[c])); });
  });
  return m;
}
// the Arena's banner (look: shared/rules-arena.js bannerBits - a bit a mode badge, the Gladiator's tier in bits 5 and 6, the sixth badge in the next): deep red
// cloth on a brass pole, swallow-tailed, the title's two crossed blades, and a stud for each of the six badges - its own colour
// once it is won, a dark hole until then; the hem in the tier's metal
const BANNER_HEM = ['#7a4e2a', '#c0844a', '#c8d0dc', '#f0c040'], BANNER_STUD = ['#ff7a3a', '#5ad06a', '#b86af0', '#5ac8f8', '#f4d03a', '#2ee0c8'];
const BLADES = ['#.......#', '.#.....#.', '..#...#..', '...#.#...', '....#....', '.#.#.#.#.', '..#...#..', '.#.#.#.#.', '#.......#'];
export function arenaBanner(w = 32, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 48), cx = w / 2, z1 = 44, tr = (look >> 5) & 3;
  const cloth = m.mat({ ramp: R('#a02434'), k: 3, shade: (x) => Math.sin(x * 0.75) * 0.7 }), hem = m.mat({ ramp: R(BANNER_HEM[tr]), k: 4 }), brass = m.mat({ ramp: R('#c8a050'), k: 4 }), pale = m.mat({ ramp: R('#f2e6c8'), k: 4 }), hole = m.mat({ ramp: R('#4a1018'), k: 2 });
  const foot = (x) => 11 + Math.max(0, 7 - Math.abs(x + 0.5 - cx)) * 0.9;   // (the tail's notch)
  m.fill((x, y, z) => { const u = Math.abs(x + 0.5 - cx), f = foot(x); return u > 11 || z < f ? -1 : u > 9.6 || z < f + 1.6 ? hem : cloth; }, cx - 11, 0, 10, cx + 11, 2, z1);
  m.box(cx - 13, 0, z1, cx + 13, 3, z1 + 2, brass); for (const s of [-1, 1]) m.box(cx + s * 13 - 1, 0, z1 - 1, cx + s * 13 + 1, 3, z1 + 3, brass);
  BLADES.forEach((row, r) => { for (let c = 0; c < 9; c++) if (row[c] === '#') m.box(cx - 9 + c * 2, 2, 42 - r * 2 - 1, cx - 7 + c * 2, 3, 42 - r * 2 + 1, r > 4 ? brass : pale); });
  BANNER_STUD.forEach((hex, i) => {
    const own = (look >> (i < 5 ? i : i + 2)) & 1, q = own ? m.mat({ ramp: R(hex), k: 4, emi: [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).concat(40), flag: F_NOCAST }) : hole, x = cx - 9 + i * 3;
    m.box(x, 2, 19, x + 3, 3, 24, hole); m.box(x, 2, 20, x + 2, 4, 23, q);
  });
  void tier; void on;
  return m;
}
// the Medal board (the achievements': shared/rules-feats.js boardBits): walnut in a brass rim, a hook for each of the eleven
// sets with its own ribbon - nothing on it yet, then bronze, silver, gold. look: two bits a set
const RIBBON = ['#4f9fe0', '#e0a03a', '#e8503a', '#9a5ae0', '#3f6fd8', '#4fae5a', '#e87a92', '#35c0b8', '#d02a3e', '#b8a040', '#9aa2b8'];
export function medalBoard(w = 64, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 48), x0 = w / 2 - 29, x1 = w / 2 + 29, z0 = 12, z1 = 45;
  const wood = m.mat({ ramp: R('#5a3a26'), k: 4, shade: (x, y, z) => Math.sin(z * 0.9 + Math.sin(x * 0.2) * 1.4) * 0.5 }), brass = m.mat({ ramp: R('#c8a050'), k: 4 }), felt = m.mat({ ramp: R('#1f2a44'), k: 3 }), hook = m.mat({ ramp: R('#6a5a3a'), k: 3 });
  const disc = [null, ...['#c47a3a', '#d4dde8', '#f6c638'].map((c) => m.mat({ ramp: R(c), k: 5, emi: [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)).concat(70), flag: F_NOCAST }))];
  m.box(x0, 0, z0, x1, 2, z1, wood); m.box(x0 + 2, 1, z0 + 2, x1 - 2, 2, z1 - 2, felt);
  for (const z of [z0, z1 - 1]) m.box(x0, 1, z, x1, 3, z + 1, brass);
  for (const x of [x0, x1 - 1]) m.box(x, 1, z0, x + 1, 3, z1, brass);
  RIBBON.forEach((hex, i) => {
    const row = i < 6 ? 0 : 1, cx = Math.round(x0 + 7 + (i - row * 6) * 8.8 + row * 4.4), z = row ? 26 : 41, got = (look >> (i * 2)) & 3;
    m.box(cx - 1, 2, z - 1, cx + 1, 3, z, hook);
    if (!got) return;
    m.box(cx - 2, 2, z - 6, cx + 2, 3, z, m.mat({ ramp: R(hex), k: 4 }));
    m.fill((x, y, zz) => (Math.hypot(x + 0.5 - cx, zz + 0.5 - (z - 8)) < 3.7 ? disc[got] : -1), cx - 4, 2, z - 12, cx + 4, 4, z - 4);
  });
  void tier; void on;
  return m;
}
// the Title board (server/systems/trophies.js crestsOf; shared/homedecor.js `crests`): a crest for every title - its symbol at five dots
// a side, the finest this art shows - on its own dark plaque in the metal of the tier it is held at: bronze, silver, a pale sheen at
// Master; one not Skilled yet is only cut into the wood. In the order of rules-titles.js TITLES (test/homedecor.test.js)
export const CREST = {
  angler: '..... .##.# ##### .##.# .....',
  hunter: '#...# ##.## .###. .###. ..#..',
  driver: '.###. #.#.# ##### #.#.# .###.',
  pilot: '..... #.#.# ##### .###. ..#..',
  medic: '..#.. ..#.. ##### ..#.. ..#..',
  farmer: '..#.. #.#.# .###. #.#.# ..#..',
  treasure: '.###. ##### .###. ..#.. .....',
  racer: '#.#.# ##.#. #.#.# #.... #....',
  thief: '..... ##### #.#.# ##.## .....',
  bounty: '.###. #...# #.#.# #...# .###.',
  arena: '#...# .#.#. ..#.. .#.#. #...#',
  explorer: '..#.. .##.. ##### ..##. ..#..',
  contender: '##### ##### .###. ..#.. .###.',
  performer: '.#### .#..# .#..# ##.## ##.##',
};
const CREST_C = ['#4a3020', '#b8641e', '#b4c4d8', '#f088ff'];
export function titleBoard(w = 64, d = 32, tier = 1, on = 0, look = 0) {
  const m = new Vox(w, d, 56), x0 = w / 2 - 32, x1 = w / 2 + 32, z0 = 8, z1 = 50;
  const wood = m.mat({ ramp: R('#6a4630'), k: 4, shade: (x, y, z) => Math.sin(z * 0.8 + Math.sin(x * 0.17) * 1.6) * 0.5 }), rim = m.mat({ ramp: R('#c8a050'), k: 4 }), slab = m.mat({ ramp: R('#1c2438'), k: 3 });
  const metal = CREST_C.map((c, i) => m.mat(i ? { ramp: R(c), k: 5, emi: [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)).concat(i === 3 ? 60 : 30), flag: F_NOCAST } : { ramp: R(c), k: 2 }));
  m.box(x0, 0, z0, x1, 2, z1, wood);
  for (const z of [z0, z1 - 2]) m.box(x0, 1, z, x1, 3, z + 2, rim);
  for (const x of [x0, x1 - 2]) m.box(x, 1, z0, x + 2, 3, z1, rim);
  Object.values(CREST).forEach((q, i) => {
    const t = Math.floor(look / 4 ** i) & 3, row = Math.floor(i / 5), cx = x0 + 2 + (i % 5) * 12 + (row === 2 ? 6 : 0), top = z1 - 2 - row * 12;
    if (t) m.box(cx, 1, top - 12, cx + 12, 2, top, slab);
    q.split(' ').forEach((line, r) => { for (let c = 0; c < 5; c++) if (line[c] === '#') m.box(cx + 1 + c * 2, t ? 2 : 1, top - 3 - r * 2, cx + 3 + c * 2, t ? 3 : 2, top - 1 - r * 2, metal[t]); });
  });
  void tier; void on;
  return m;
}
// the photograph (the story's last chapter; shared/homedecor.js `photo`): three young men and a truck, 1987. look: how it
// ended - 1 a black ribbon over the corner (Deacon's), 2 the captain's red stamp, 3 a price tag from Rosa's
export function photograph(w = 32, d = 32, tier = 1, on = 0, look = 1) {
  const m = new Vox(w, d, 48), cx = w / 2, z0 = 16, z1 = 42;
  const M = (c, k = 4) => m.mat({ ramp: R(c), k }), frame = M('#3a2a20'), sky = M('#d8c69c', 5), road = M('#a08c64'), truck = M('#8a744c'), dark = M('#4a3826'), pale = M('#f6ecd0', 5), face = M('#eed6a8', 5);
  m.box(cx - 14, 0, z0, cx + 14, 2, z1, frame); m.box(cx - 12, 1, z0 + 2, cx + 12, 3, z1 - 2, sky); m.box(cx - 12, 1, z0 + 2, cx + 12, 3, z0 + 6, road); m.box(cx - 12, 1, z0 + 6, cx + 12, 3, z0 + 14, truck);
  // (three of them, the one in the middle in a pale suit and a head taller)
  for (const [x, h, c] of [[-10, 0, dark], [-2, 2, pale], [6, 0, dark]]) { m.box(cx + x, 2, z0 + 4, cx + x + 4, 4, z0 + 12 + h, c); m.box(cx + x, 2, z0 + 12 + h, cx + x + 4, 4, z0 + 16 + h, face); m.box(cx + x, 2, z0 + 16 + h, cx + x + 4, 4, z0 + 18 + h, dark); }
  if (look === 1) { const k = M('#101014'); for (let i = 0; i < 5; i++) m.box(cx + 4 + i * 2, 3, z1 - 2 * i - 2, cx + 8 + i * 2, 5, z1 - 2 * i + 2, k); }
  else if (look === 2) { const r = M('#d02a2a', 5); for (let i = 0; i < 9; i++) m.box(cx - 9 + i * 2, 4, z0 + 6 + i, cx - 7 + i * 2, 5, z0 + 10 + i, r); }
  else if (look === 3) { m.box(cx + 6, 3, z0 - 6, cx + 14, 5, z0 + 2, M('#f2d24a', 5)); m.box(cx + 8, 4, z0 - 3, cx + 12, 6, z0 - 1, dark); }
  void tier; void on;
  return m;
}
// which of them have a lit state (homeart2.js makes them again as the lights come on), and the light each throws into
// the room at night: [height, kind - a lamp's warm pool, a screen's cold one, a neon's own colour]
export const LIT = new Set([';', '~', ',', '<', '-', '>', '}', '"']);
export const GLOW = { ';': [34, 'lamp'], ',': [58, 'lamp'], '-': [40, 'lamp'], '<': [26, 'tv'], '>': [30, 'tv'], '~': [31, 'neon'], '}': [30, 'neon'], '"': [40, 'lamp'] };

export const MAKERS = { '^': homeStairs, p: fireplace, '%': hotTub, m: homeBar, e: exBike, z: shelves, '&': woodpile, M: mailboxes, d: turntable, q: recordCrates, Z: stairs, B: bed, W: wardrobe, S: safe, F: fridge, H: shower, A: hallTable, Y: keyBoard, K: counter, T: table, C: couch, V: tv, L: toilet, N: basin, O: armchair, Q: bookshelf, P: plant, b: bedside, l: lamp, v: walltv, a: art, w: washer, k: workbench, x: poolTable, j: arcade, G: prizeCounter, 7: skeeBall, 4: airHockey, 5: pinball, 6: clawMachine, i: cinemaSeats, n: island, s: sectional, h: bathtub,
  2: poster, 0: mirror, 1: wallClock, 3: wallShelf, 8: antlers, 9: mountedFish, '/': wallGuitar, '|': curtains, ';': sconce, '~': neon, ',': chandelier,
  '*': vase, '?': statue, '(': globe, ')': grandfatherClock, '<': aquarium, '-': xmasTree, ']': coffeeTable, '>': desk, '[': dresser, '{': piano, '}': jukebox, '"': trophyCase, '!': arenaBanner, '$': medalBoard, '`': titleBoard, '_': photograph };
