// The founder's Dead Baron look, drawn to his logo (the owner, 12-21: "make my dead Baron character that I'm able to
// switch to much more polished and on character with my dead Baron logo" - assets/deadbaron.png: a big cream skull in
// round goggles - a pink rim, violet lenses, a plum strap - a dark nose, a row of teeth, a ribcage with dark gaps, a peace
// sign, pale blue feathered wings). The figure is people.js's own (FOUNDER: its rig and every pose the game has); this
// is his pass over it at the game's size, in art pixels (one art pixel = 2 x 2 world px, the grid anchored to the feet):
//   BARON.dims(D)   a skull a third bigger on the same small frame, limbs as thin as bones, hands that show
//   BARON.post(cx)  cx: peoplepolish.js post()'s - the logo's colours for bone and feather; the skull shaded as one round
//                   shape with its face drawn round the head's own points, from every side; the ribs laid on the grid
//                   with a breastbone or a spine; the waist open but for the spine; the wings' feathers
//   BARON.wings(HX) his wings (20:16: "more wing like and animated and glowing"), in place of people.js's own pair:
//                   built through the hair's hook (install) from the figure's own shapes - app(pose, frame) is his look
//                   with them held as the pose holds them (HELD); and his poses in the air (bhover, bfly), which the
//                   game picks by pose(): he flies (server/systems/baronfly.js)
// Loaded the first time his look is drawn (game/peds.js loadBaron; a bake worker: game/worker.js) and handed to the polish
// pass as POLISH.baron - nobody else's figure runs any of it, and it is in no budget of the page's. Not in the art's
// hash (tools/stamp-version.mjs: the bake never loads it).
import { CLOSE, cloth, POSES, MORE_POSES } from './people.js';

const { SA, CA } = CLOSE;
// the logo's palette
export const BONE = [[57, 33, 63], [105, 68, 105], [160, 120, 146], [207, 173, 168], [238, 212, 180], [255, 243, 213]];   // (dark to light)
export const RIM = [[198, 76, 130], [244, 118, 154], [255, 173, 196]], LENS = [[120, 40, 143], [172, 87, 198], [214, 150, 232]], GLINT = [255, 240, 248];
export const WING = [[38, 88, 120], [54, 125, 156], [99, 192, 218], [169, 233, 245]];   // (dark to light)
const STRAP = BONE[1], GAP = BONE[0];
const lum = (r, g, b) => (0.3 * r + 0.59 * g + 0.11 * b) / 255;
const HEADP = new Set(['head', 'jaw', 'nose', 'ear']), WINGP = new Set(['wing', 'wing2', 'wing3']), RIBP = new Set(['chest', 'shb']);
const rad = (a) => a * Math.PI / 180;
// (people.js's own frames: x right, y forward, z up; a matrix's columns are a part's axes)
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const mm = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };
const rX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; };   // (pitch forward)
const rY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };   // (roll right)
const rZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; };   // (yaw right)
const TAU = Math.PI * 2;
// The wings (the owner, 12-21 20:16: "more wing like and animated and glowing"): how they are held in each pose -
// up: the angle the wing's leading edge is raised to (0 level, the beat round it: amp, at frame / n of a beat);
// back: swept back by this much; open: 1 the feathers fanned wide, less folded; len: the leading edge's length (world px).
// His own poses' frames are the beat's (FRAMES).
const FRAMES = { bidle: 4, bhover: 6, bfly: 6 };
const HELD = {
  rest: { up: 0.55, amp: 0, n: 1, back: 0.6, open: 0.62, len: 18 },
  bidle: { up: 0.55, amp: 0.1, n: 4, back: 0.6, open: 0.62, len: 18 },
  walk: { up: 0.5, amp: 0.15, n: 6, back: 0.6, open: 0.66, len: 18 },
  bhover: { up: 0.14, amp: 0.5, n: 6, back: 0.2, open: 1, len: 23 },
  bfly: { up: 0.1, amp: 0.36, n: 6, back: 0.32, open: 1, len: 23 },
  flat: { up: 0.2, amp: 0, n: 1, back: 0.35, open: 0.8, len: 18 },
};
const FLAT = /^(dead|down|emlie|emsleep|emfaceplant|swim)/;
const FEATHER = cloth('#63c0da'), COVERT = cloth('#a9e9f5'), GLOW = [110, 222, 255];

export const BARON = {
  HEAD: 1.3, LIMB: 0.74,
  EYE_AZ: 28, EYE_Z: 0.5, NOSE_Z: 0.04, TEETH_Z: -0.3,   // (the face, on the skull: the lenses' bearing from straight ahead, and heights in the head's own)
  // the game's sprite code brings it in (game/peds.js loadBaron): his wings come in by the hair's way - a style of his
  // own with no hair to it - and his poses join the game's
  install(POLISH, PED_POSES) {
    POLISH.hairLN.baron = [9, 9, 9, 9, 9];
    Object.assign(POSES, FRAMES); if (PED_POSES) Object.assign(PED_POSES, FRAMES);
    const stand = (P) => { P.hands = (S) => { P.hR = add(S.shR, mv(S.SP, [7.6, 1.6, 8.0])); P.elR = [1, 0, -0.6]; P.peace = 1; }; };
    MORE_POSES.bidle = (D, P) => stand(P);   // (standing, the peace sign up: people.js's idle of his - the wings alone move)
    // in the air, upright: the legs hang, one knee a little up, the hands out from the sides; the body rides the beat
    MORE_POSES.bhover = (D, P, f) => {
      const b = Math.sin(TAU * (f / 6 - 0.2));
      P.pel = [0, 0, D.pelZ + 1 + b * 0.9]; P.lean = -0.04; P.acc = false;
      P.fL = [-D.hipX * 0.7, -1.6, D.ank + 1.2]; P.fR = [D.hipX * 0.8, 1.4, D.ank + 4.2]; P.toeL = P.toeR = 0.9;
      P.hands = (S) => { P.hL = add(S.shL, mv(S.SP, [-6.2, 1.2, -6.4 + b * 0.5])); P.hR = add(S.shR, mv(S.SP, [6.2, 1.2, -6.4 + b * 0.5])); P.openL = P.openR = 1; };
    };
    // flying: stretched out face down, a fist out ahead, the other arm along the side, the legs trailing
    MORE_POSES.bfly = (D, P, f) => {
      const b = Math.sin(TAU * (f / 6 - 0.2));
      P.acc = false; P.headPitch = -0.95; P.lean = 0;
      P.fL = [-D.hipX * 0.8, -1.2 + b * 0.3, D.ank]; P.fR = [D.hipX * 0.8, -0.6 - b * 0.3, D.ank]; P.toeL = P.toeR = 0.9;
      P.hands = (S) => { P.hR = add(S.shR, [-0.9, 3.0, 15.0]); P.hL = add(S.shL, [-1.2, -1.6, -12.4]); P.elR = [1, 0, -0.2]; P.elL = [-1, 0, -0.2]; };
      P.root = rX(1.2);
    };
  },
  // his look for one pose and frame: the game's FOUNDER with these wings in place of people.js's own
  app(A, pose, f) {
    const k = pose + '|' + f;
    let B = this.apps.get(k);
    if (!B || B.of !== A) {
      const H = HELD[pose] || (/^(walk|move|carry|cuffed)/.test(pose) ? HELD.walk : FLAT.test(pose) ? HELD.flat : HELD.rest);
      B = { ...A, wings: null, hair: { style: 'baron', color: A.hair && A.hair.color }, of: A, wing: { ...H, up: H.up + H.amp * Math.sin(TAU * f / H.n), ph: f / H.n } };
      if (this.apps.size > 400) this.apps.clear();
      this.apps.set(k, B);
    }
    return B;
  },
  apps: new Map(),
  // the pose and frame he is drawn in now (game/host.js _ped, by game/peds.js baronPose): in the air his own two - hovering,
  // or stretched out once he is going somewhere - their frames the wings' beat; standing with empty hands, the beat too
  pose(sky, pose, p, now, wpn) {
    if (sky) {
      const dt = now - (p._bt || 0);
      if (dt > 0.08 || dt < 0) { if (dt > 0 && dt < 0.5) p._bv = Math.hypot(p.rx - p._bx, p.ry - p._by) / dt; p._bx = p.rx; p._by = p.ry; p._bt = now; }
      p._bf = (p._bv || 0) > (p._bf ? 50 : 110);
      return p._bf ? ['bfly', Math.floor(now * 11) % 6] : ['bhover', Math.floor(now * 8) % 6];
    }
    return pose === 'idle' && !wpn ? ['bidle', Math.floor(now * 3) % 4] : null;
  },
  // ---- the wings: a leading edge rising from the shoulder blade, a row of long feathers fanned under it - near the
  // back hanging down, at the tip pointing out - and a row of short pale ones over their roots; every feather glows,
  // more toward its tip. Shapes of people.js's own kind (HX: the hair's builders), so they turn, hide and shade with him.
  wings({ E, C, S, D, GR }) {
    const w = D.baron && D.baron.wing;
    if (!w) return true;
    const L = w.len, lag = Math.cos(TAU * (w.ph || 0)) * (w.amp || 0);   // (the tip trails the beat)
    const feather = (R, lo, hi) => (Q) => { const t = (Q.l0 + 1) / 2; Q.e = [GLOW[0], GLOW[1], GLOW[2], t > 0.82 ? hi : lo + (hi * 0.6 - lo) * t]; if (Math.abs(Q.l2) > 0.72) Q.k -= 0.22; else if (t > 0.6) Q.k += 0.12; return R; };
    for (const s of [-1, 1]) {
      const root = add(S.chest, mv(S.SP, [s * D.chestR[0] * 0.4, -(D.chestR[1] + 1.2), 4.2]));
      const F = mm(S.SP, mm(rZ(s * w.back), rY(-s * w.up)));
      const at = (u, v) => add(root, mv(F, [s * u, 0, v]));
      const edge = (t) => [L * t, L * 0.3 * Math.sin(Math.PI * 0.85 * Math.pow(t, 0.85)) - lag * L * 0.5 * t * t];
      // the leading edge
      for (let i = 0; i < 4; i++) { const a = edge(i / 4), b = edge((i + 1) / 4); C(at(a[0], a[1]), at(b[0], b[1]), 2.0 - i * 0.2, 1.8 - i * 0.2, GR.ACC, 'wing3', feather(COVERT, 30, 70)); }
      // the long feathers
      const N = 8;
      for (let i = 0; i < N; i++) {
        const t = 0.1 + 0.9 * i / (N - 1), e = edge(t), psi = rad(6 + (54 * Math.pow(t, 1.25) - 6) * w.open) + lag * t, len = L * (0.58 + 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
        const Ff = mm(F, rY(Math.PI / 2 - s * psi)), c = [e[0] + Math.sin(psi) * len / 2, e[1] - Math.cos(psi) * len / 2];
        E(at(c[0], c[1]), Ff, [len / 2, 1.5, 2.3 - t * 0.5], GR.ACC, i & 1 ? 'wing2' : 'wing', feather(FEATHER, 25, 200));
      }
      // the short ones over their roots
      for (let i = 0; i < 5; i++) {
        const t = 0.06 + 0.72 * i / 4, e = edge(t), psi = rad(4 + (48 * t) * w.open), len = L * (0.3 + 0.1 * t);
        const Ff = mm(F, rY(Math.PI / 2 - s * psi)), c = [e[0] + Math.sin(psi) * len / 2, e[1] - Math.cos(psi) * len / 2];
        E(at(c[0], c[1]), Ff, [len / 2, 2.0, 2.0], GR.ACC, 'wing3', feather(COVERT, 30, 70));
      }
    }
    return true;
  },
  dims(D, A) {
    D.baron = A;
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
      T[i] = WINGP.has(p) ? 8 + Math.max(0, (L > 0.8 ? 3 : L > 0.52 ? 2 : L > 0.34 ? 1 : 0) - (p === 'wing2' ? 1 : 0)) : L > 0.94 ? 5 : L > 0.7 ? 4 : L > 0.48 ? 3 : L > 0.3 ? 2 : L > 0.17 ? 1 : 0;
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
