// The founder's Dead Baron look, drawn to his logo (the owner, 12-21: "make my dead Baron character that I'm able to
// switch to much more polished and on character with my dead Baron logo" - assets/deadbaron.png: a big cream skull in
// round goggles - a pink rim, violet lenses, a plum strap - a dark nose, a row of teeth, a ribcage with dark gaps, a peace
// sign, pale blue feathered wings). The figure is people.js's own (FOUNDER: its rig, its poses, its wings - every pose
// the game has); this is his pass over it at the game's size, in art pixels (one art pixel = 2 x 2 world px, the grid
// anchored to the feet):
//   BARON.dims(D)   a skull a third bigger on the same small frame, limbs as thin as bones, hands that show
//   BARON.post(cx)  cx: peoplepolish.js post()'s - the logo's colours for bone and feather; the skull shaded as one round
//                   shape with its face drawn round the head's own points, from every side; the ribs laid on the grid
//                   with a breastbone or a spine; the waist open but for the spine; the wings' feathers
// Loaded the first time his look is drawn (game/peds.js loadBaron; a bake worker: game/worker.js) and handed to the polish
// pass as POLISH.baron - nobody else's figure runs any of it, and it is in no budget of the page's. Not in the art's
// hash (tools/stamp-version.mjs: the bake never loads it).
import { CLOSE } from './people.js';

const { SA, CA } = CLOSE;
// the logo's palette
export const BONE = [[57, 33, 63], [105, 68, 105], [160, 120, 146], [207, 173, 168], [238, 212, 180], [255, 243, 213]];   // (dark to light)
export const RIM = [[198, 76, 130], [244, 118, 154], [255, 173, 196]], LENS = [[120, 40, 143], [172, 87, 198], [214, 150, 232]], GLINT = [255, 240, 248];
export const WING = [[38, 88, 120], [54, 125, 156], [99, 192, 218], [169, 233, 245]];   // (dark to light)
const STRAP = BONE[1], GAP = BONE[0];
const lum = (r, g, b) => (0.3 * r + 0.59 * g + 0.11 * b) / 255;
const HEADP = new Set(['head', 'jaw', 'nose', 'ear']), WINGP = new Set(['wing', 'wing2', 'wing3']), RIBP = new Set(['chest', 'shb']);
const rad = (a) => a * Math.PI / 180;

export const BARON = {
  HEAD: 1.3, LIMB: 0.74,
  EYE_AZ: 28, EYE_Z: 0.5, NOSE_Z: 0.04, TEETH_Z: -0.3,   // (the face, on the skull: the lenses' bearing from straight ahead, and heights in the head's own)
  dims(D) {
    D.head = D.head.map((v) => v * this.HEAD);
    D.headUp = D.head[2] + 2.2;   // (a short neck of bone under the skull)
    for (const k of ['armR', 'foreR', 'thighR', 'shinR']) D[k] = D[k].map((v) => v * this.LIMB);
    D.fist *= 1.15;
  },
  post({ PID, CR, CG, CB, prims, w, h, AX, AY, fig }) {
    const gx = Math.round(AX) & 1, gy = Math.round(AY) & 1, n = prims.length;
    const part = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return ''; const k = PID[y * w + x]; return k >= 0 && k < n ? prims[k].part : ''; };
    // ---- 1. the logo's colours: bone by how light the renderer made it, the wings by theirs; then each art pixel one
    // tone where its four were two neighbouring ones
    const T = new Int8Array(w * h).fill(-1);
    for (let i = 0; i < w * h; i++) {
      const k = PID[i]; if (k < 0 || k >= n) continue;
      const p = prims[k].part, L = lum(CR[i], CG[i], CB[i]);
      T[i] = WINGP.has(p) ? 8 + (L > 0.8 ? 3 : L > 0.52 ? 2 : L > 0.34 ? 1 : 0) : L > 0.94 ? 5 : L > 0.7 ? 4 : L > 0.48 ? 3 : L > 0.3 ? 2 : L > 0.17 ? 1 : 0;
    }
    for (let by = gy - 2; by < h; by += 2) for (let bx = gx - 2; bx < w; bx += 2) {
      let lo = 99, hi = -1, s = 0, c = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = bx + i, y = by + j; if (x < 0 || y < 0 || x >= w || y >= h) continue; const t = T[y * w + x]; if (t < 0) continue; if (t < lo) lo = t; if (t > hi) hi = t; s += t; c++; }
      if (c < 2 || hi - lo !== 1) continue;
      const t = s * 2 >= (lo + hi) * c ? hi : lo;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = bx + i, y = by + j; if (x >= 0 && y >= 0 && x < w && y < h && T[y * w + x] >= 0) T[y * w + x] = t; }
    }
    for (let i = 0; i < w * h; i++) { const t = T[i]; if (t < 0) continue; const c = t >= 8 ? WING[t - 8] : BONE[t]; CR[i] = c[0]; CG[i] = c[1]; CB[i] = c[2]; }
    // one art pixel (its top-left world px at bx, by): painted where `on` holds for its world px - two of the four at least
    const cell = (bx, by, c, on) => {
      let m = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (on(part(bx + i, by + j))) m++;
      if (m < 2) return false;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (on(part(bx + i, by + j))) { const q = (by + j) * w + bx + i; CR[q] = c[0]; CG[q] = c[1]; CB[q] = c[2]; }
      return true;
    };
    const snapX = (x) => gx + 2 * Math.floor((x - gx) / 2), snapY = (y) => gy + 2 * Math.floor((y - gy) / 2);
    this.ribs(PID, prims, w, h, gx, gy, part, cell);
    if (fig.head >= 0) this.skull(prims[fig.head], w, h, AX, AY, gx, gy, part, cell, snapX, snapY);
    this.feathers(CR, CG, CB, w, h, gx, gy, part);
  },
  // ---- 2. the skull: one round shape lit from the upper left, then its face round the head's own points (l0 across,
  // l1 forward, l2 up: a direction from the head's middle, taken out to its surface)
  skull(hp, w, h, AX, AY, gx, gy, part, cell, snapX, snapY) {
    const { c, M, r } = hp, onHead = (p) => HEADP.has(p);
    const at = (l0, l1, l2) => {
      const q = 1 / (Math.hypot(l0, l1, l2) || 1); l0 *= q; l1 *= q; l2 *= q;
      const lx = l0 * r[0], ly = l1 * r[1], lz = l2 * r[2];
      const X = c[0] + M[0] * lx + M[1] * ly + M[2] * lz, Y = c[1] + M[3] * lx + M[4] * ly + M[5] * lz, Z = c[2] + M[6] * lx + M[7] * ly + M[8] * lz;
      const nx = M[0] * l0 / r[0] + M[1] * l1 / r[1] + M[2] * l2 / r[2], ny = M[3] * l0 / r[0] + M[4] * l1 / r[1] + M[5] * l2 / r[2], nz = M[6] * l0 / r[0] + M[7] * l1 / r[1] + M[8] * l2 / r[2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      return { x: AX + X, y: AY + Y * SA - Z * CA, fc: (ny * CA + nz * SA) / nl };   // (fc: how squarely it faces the camera)
    };
    // the round shape: the head's pixels' own box
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (onHead(part(x, y))) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return;
    const mx = (x0 + x1 + 1) / 2, my = (y0 + y1 + 1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
    for (let by = snapY(y0); by <= y1; by += 2) for (let bx = snapX(x0); bx <= x1; bx += 2) {
      const u = (bx + 1 - mx) / rx, v = (by + 1 - my) / ry, t = u * 0.62 + v * 0.7;
      cell(bx, by, BONE[t < -0.58 ? 5 : t < 0.6 ? 4 : t < 0.74 ? 3 : 2], onHead);
    }
    const E = this.EYE_Z, br = at(0, 1, E), bx0 = snapX(br.x), by0 = snapY(br.y);
    const put = (i, j, col) => cell(bx0 + 2 * i, by0 + 2 * j, col, onHead);
    const step = (q) => [Math.round((q.x - br.x) / 2), Math.round((q.y - br.y) / 2)];
    // the strap, round the back of the head at the lenses' height
    for (const s of [-1, 1]) for (let a = this.EYE_AZ + 18; a <= 180; a += 2) { const q = at(s * Math.sin(rad(a)), Math.cos(rad(a)), E); if (q.fc > 0.02) { const [i, j] = step(q); put(i, j, STRAP); } }
    // the lenses, the far one first: three art pixels across in a rim of five, narrower as the head turns one away
    const eyes = [-1, 1].map((s) => { const a = rad(this.EYE_AZ), q = at(s * Math.sin(a), Math.cos(a), E), q2 = at(s * Math.sin(a + 0.2), Math.cos(a + 0.2), E), q1 = at(s * Math.sin(a - 0.2), Math.cos(a - 0.2), E); return { q, wide: Math.abs(q2.x - q1.x) / (0.4 * r[0]) }; }).filter((e) => e.q.fc > 0.1 && e.wide > 0.16).sort((a, b) => a.wide - b.wide);
    let seen = 0;
    for (const e of eyes) {
      const [ci, cj] = step(e.q), kx = Math.min(1, e.wide / 0.62);
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const u = i / kx, d2 = u * u + j * j;
        if (d2 > 5.01) continue;
        const lens = d2 <= 2.01;
        put(ci + i, cj + j, lens ? (i === (kx < 0.6 ? 0 : -1) && j === -1 ? GLINT : i + j >= 1 ? LENS[0] : LENS[1]) : RIM[i + j <= -2 ? 2 : i + j >= 2 ? 0 : 1]);
      }
      seen++;
    }
    if (seen === 2) put(0, 0, RIM[1]);   // (the bridge between them)
    // the nose: a dark notch under the bridge; the teeth: a row under it, tooth and gap by turns from the middle one
    const nose = at(0, 1, this.NOSE_Z);
    if (nose.fc > 0.16) { const [i, j] = step(nose); put(i, j, GAP); }
    const row = [];
    for (let a = -48; a <= 48; a += 3) { const q = at(Math.sin(rad(a)), Math.cos(rad(a)), this.TEETH_Z); if (q.fc < 0.08) continue; const [i, j] = step(q), k = i + ',' + j; if (!row.some((t) => t.k === k)) row.push({ k, i, j, mid: a === 0 }); }
    const m = Math.max(0, row.findIndex((t) => t.mid)), flat = M[8] > 0.9 && row.length ? row[m].j : null;   // (a head held up: one straight row, not the curve the camera sees from above)
    const done = new Set();
    row.forEach((t, k) => { const j = flat ?? t.j; if (done.has(t.i + ',' + j)) return; done.add(t.i + ',' + j); put(t.i, j, (flat !== null ? t.i - row[m].i : k - m) & 1 ? BONE[1] : BONE[5]); });
  },
  // ---- 3. the ribs: every second art row of the chest a dark gap, but for its ends and the breastbone (the spine, from
  // behind) down its middle; the waist under them open but for the spine
  ribs(PID, prims, w, h, gx, gy, part, cell) {
    const onRib = (p) => RIBP.has(p);
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, wx0 = 1e9, wx1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = part(x, y);
      if (onRib(p)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      else if (p === 'waist') { if (x < wx0) wx0 = x; if (x > wx1) wx1 = x; }
    }
    if (x1 >= 0) {
      const bx0 = gx + 2 * Math.floor((x0 - gx) / 2), by0 = gy + 2 * Math.floor((y0 - gy) / 2), mid = gx + 2 * Math.floor(((x0 + x1) / 2 - gx) / 2), dark = x0 + (x1 - x0) * 0.72;
      for (let by = by0, j = 0; by <= y1; by += 2, j++) {
        let a = 1e9, b = -1;   // (this row's first and last art pixel of chest)
        for (let bx = bx0; bx <= x1; bx += 2) { let m = 0; for (let q = 0; q < 4; q++) if (onRib(part(bx + (q & 1), by + (q >> 1)))) m++; if (m >= 2) { if (bx < a) a = bx; if (bx > b) b = bx; } }
        for (let bx = a; bx <= b; bx += 2) cell(bx, by, (j & 1) && bx !== mid && bx > a && bx < b ? GAP : BONE[bx > dark ? 3 : 4], onRib);   // (rib, gap, rib, gap: the top row a rib)
      }
    }
    // the waist: only the spine's column is kept
    if (wx1 >= 0) {
      const sm = gx + 2 * Math.floor(((wx0 + wx1) / 2 - gx) / 2);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (part(x, y) === 'waist' && (x < sm || x > sm + 1)) PID[y * w + x] = -1;
    }
  },
  // ---- 4. the wings' feathers: a light edge along the top, the tips along the bottom parted by a darker pixel
  feathers(CR, CG, CB, w, h, gx, gy, part) {
    const isW = (p) => WINGP.has(p);
    for (let by = gy; by + 1 < h; by += 2) for (let bx = gx; bx + 1 < w; bx += 2) {
      if (!isW(part(bx, by)) || !isW(part(bx + 1, by + 1))) continue;
      const up = isW(part(bx, by - 2)), dn = isW(part(bx, by + 2)), col = (bx - gx) >> 1;
      const c = !up ? WING[3] : !dn ? WING[col & 1 ? 1 : 2] : null;
      if (!c) continue;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (isW(part(bx + i, by + j))) { const q = (by + j) * w + bx + i; CR[q] = c[0]; CG[q] = c[1]; CB[q] = c[2]; }
    }
  },
};
