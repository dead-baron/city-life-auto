// The founder's Dead Baron: his own model, drawn to his logo (assets/deadbaron.png - a cream skull in round pink goggles
// with violet lenses and a plum strap, a dark nose, a row of teeth, a ribcage, a peace sign, pale blue feathered wings).
// The owner, 12-21 17:56: "much more polished and on character with my dead Baron logo"; 20:16: wings "more wing like
// and animated and glowing", "a flying animation and ability to fly"; 22:52: "it might need its own 3D model ... the
// skull should be more skull shaped, the body should look more like an actual skeleton. Right now it kind of looks like
// the standard player model with some skeleton like features painted over it"; the flapping "like actual flapping
// wings similar to the logo animation ... bigger and have a vfx"; the wings to "tuck away naturally or disappear when
// walking around"; "a unique emote of giving a peace sign like the logo does".
//
// people.js gives the rig - the joints of every pose the game has - and nothing else of him is its drawing:
//   strip(D)      the standard body's shapes shrunk to nothing, once the pose is solved (the polish pass's dress hook)
//   build(HX)     his skeleton, bone by bone on the rig's joints (HX: the hair hook's builders - his look carries a hair
//                 style of its own with no hair to it): a spine from the hips to the skull's base, a pelvis, a barrel of
//                 ribs, collarbones, long bones with a knob at each joint, hands, feet, a jaw under the cranium; and his
//                 wings when the pose has them
//   post(cx)      at the game's size, in art pixels (one = 2 x 2 world px, the grid anchored to the feet): the logo's
//                 colours; the skull shaded as one shape with its face laid round its own points - goggles, strap, nose,
//                 teeth along the jaw; the ribs' gaps, the breastbone or the spine; the feathers' edges
//   app / pose    his look for one pose and frame, and which pose the game draws him in now (game/peds.js, host.js)
// The wings are out in the air and for his emote, and nowhere else: they open as he leaves the ground and fold away as
// he lands. Their beat is the logo's (client/splash.js flap): a quick downstroke, a slower lift, the tips trailing each
// stroke. Every feather glows, and motes of light fall from them.
// Loaded the first time he is drawn (game/peds.js loadBaron; a bake worker: game/worker.js); nobody else's figure runs
// any of it; in no budget of the page's and not in the art's hash (the bake never loads it).
import { CLOSE, cloth, POSES, MORE_POSES } from './people.js';

const { SA, CA } = CLOSE;
// the logo's palette
export const BONE = [[57, 33, 63], [105, 68, 105], [160, 120, 146], [207, 173, 168], [238, 212, 180], [255, 243, 213]];   // (dark to light)
export const RIM = [[198, 76, 130], [244, 118, 154], [255, 173, 196]], LENS = [[120, 40, 143], [172, 87, 198], [214, 150, 232]], GLINT = [255, 240, 248];
export const WING = [[38, 88, 120], [54, 125, 156], [99, 192, 218], [169, 233, 245]];   // (dark to light)
const STRAP = BONE[1], GAP = BONE[0];
const lum = (r, g, b) => (0.3 * r + 0.59 * g + 0.11 * b) / 255;
const HEADP = new Set(['head', 'jaw', 'nose', 'ear']), WINGP = new Set(['wing', 'wing2', 'wing3', 'mote']), SHAFT = new Set(['ua', 'fa', 'th', 'sh', 'spine', 'clav', 'finger']);
const rad = (a) => a * Math.PI / 180, TAU = Math.PI * 2;
// (people.js's own frames: x right, y forward, z up; a matrix's columns are a part's axes)
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const mm = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };
const rX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; };   // (pitch forward)
const rY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };   // (roll right)
const rZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; };   // (yaw right)
const hash = (a, b) => { let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---- the wingbeat: the logo's (client/splash.js flap) - a quick, strong downstroke (38% of the beat) and a slower
// lift, each eased in and out; the tips trail the stroke, bent up while the wings drive down and down while they lift.
// beat(u) -> [how far up, 1 the top of the stroke .. 0 the bottom; the tips' bend, + up]
export const DOWN = 0.38, BEAT_S = 0.44;
const smooth = (v) => v * v * (3 - 2 * v);
export function beat(u) {
  u = ((u % 1) + 1) % 1;
  if (u < DOWN) { const k = u / DOWN; return [1 - smooth(k), Math.sin(Math.PI * k)]; }
  const k = (u - DOWN) / (1 - DOWN);
  return [smooth(k), -0.7 * Math.sin(Math.PI * k)];
}
// His poses' frames. In the air: bhover (upright), bfly (stretched out) - a beat each; bopen: the wings opening as he
// leaves the ground; bfold: standing, folding them away; bpeace: his emote - the wings out behind him and the peace sign
// up (3 frames in, then a beat of 5); bidle: standing, no wings.
const FRAMES = { bidle: 4, bhover: 8, bfly: 8, bopen: 4, bfold: 4, bpeace: 8 };
// How the wings are held: top / bot: the leading edge's angle at the top and bottom of the beat (rad up from level);
// bend: how far the outer wing trails; back: swept back; len: the leading edge (world px); open: 1 the feathers fanned.
const AIRW = { top: 0.66, bot: -0.36, bend: 0.34, back: 0.14, len: 27, open: 1 };
const FLYW = { top: 0.52, bot: -0.32, bend: 0.3, back: 0.3, len: 27, open: 1 };
const SHOW = { top: 0.44, bot: 0.2, bend: 0.18, back: 0.22, len: 24, open: 0.95 };
const GROW = [0.26, 0.52, 0.78, 1];
function held(pose, f) {
  const of = (W, u, g = 1, flash = 0) => { const [a, b] = beat(u); return { up: W.bot + (W.top - W.bot) * a + (1 - g) * 0.5, bend: b * W.bend * g, back: W.back + (1 - g) * 0.55, len: W.len * (0.35 + 0.65 * g), open: W.open * (0.3 + 0.7 * g), u, g, flash }; };
  if (pose === 'bhover') return of(AIRW, f / 8);
  if (pose === 'bfly') return of(FLYW, f / 8);
  if (pose === 'bopen') return of(AIRW, 0.9, GROW[f], 1 - f / 4);
  if (pose === 'bfold') return of(SHOW, 0.9, GROW[3 - f] * 0.9, 0);
  if (pose === 'bpeace') return f < 3 ? of(SHOW, 0.9, GROW[f + 1], 1 - f / 3) : of(SHOW, (f - 3) / 5);
  return null;   // (on the ground: tucked away)
}
const BONE_M = cloth('#eed4b4'), FEATHER = cloth('#63c0da'), COVERT = cloth('#a9e9f5'), GLOW = [110, 222, 255];
const boneM = () => BONE_M;
const LINE = [34, 44, 78];   // (the line between a bone and a feather behind it)
const INK = [0.13, 62, 0.07, 42];   // (the outline round him - peoplepolish.js ol: a dark plum line, lighter on the lit side)
export const WING_LIGHT = [0.3, 0.8, 1];   // (the light they throw on the ground at night: host.js _lights)

export const BARON = {
  HEAD: 1.3,
  // the face, on the cranium: the lenses' bearing from straight ahead and their height, the nose's height
  EYE_AZ: 28, EYE_Z: 0.42, NOSE_Z: -0.18,
  // the game's sprite code brings it in (game/peds.js loadBaron): his build comes in by the hair's way, and his poses
  // join the game's
  install(POLISH, PED_POSES) {
    POLISH.hairLN.baron = [9, 9, 9, 9, 9];
    Object.assign(POSES, FRAMES); if (PED_POSES) Object.assign(PED_POSES, FRAMES);
    // standing: a breath, and now and then a look aside
    MORE_POSES.bidle = (D, P, f) => { if (f === 1) P.breath = 1; else if (f === 2) P.headYaw = 0.45; };
    // in the air, upright: the legs hang, one knee a little up, the hands out from the sides; he rides the beat, highest
    // as the downstroke ends
    const hover = (D, P, u) => {
      const b = -Math.cos(TAU * (u - DOWN));
      P.pel = [0, 0, D.pelZ + 1 + b * 1.1]; P.lean = -0.04; P.acc = false;
      P.fL = [-D.hipX * 0.7, -1.6, D.ank + 1.2]; P.fR = [D.hipX * 0.8, 1.4, D.ank + 4.2]; P.toeL = P.toeR = 0.9;
      P.hands = (S) => { P.hL = add(S.shL, mv(S.SP, [-6.2, 1.2, -6.6 + b * 0.5])); P.hR = add(S.shR, mv(S.SP, [6.2, 1.2, -6.6 + b * 0.5])); P.openL = P.openR = 1; };
    };
    MORE_POSES.bhover = (D, P, f) => hover(D, P, f / 8);
    MORE_POSES.bopen = (D, P) => hover(D, P, 0.9);
    // flying: stretched out face down, a fist out ahead, the other arm along the side, the legs trailing
    MORE_POSES.bfly = (D, P, f) => {
      const b = -Math.cos(TAU * (f / 8 - DOWN));
      P.acc = false; P.headPitch = -0.95; P.lean = 0;
      P.fL = [-D.hipX * 0.8, -1.2 + b * 0.3, D.ank]; P.fR = [D.hipX * 0.8, -0.6 - b * 0.3, D.ank]; P.toeL = P.toeR = 0.9;
      P.hands = (S) => { P.hR = add(S.shR, [-0.9, 3.0, 15.0]); P.hL = add(S.shL, [-1.2, -1.6, -12.4]); P.elR = [1, 0, -0.2]; P.elL = [-1, 0, -0.2]; };
      P.root = rX(1.2);
    };
    MORE_POSES.bfold = () => {};
    // his emote (the logo's own pose): the right hand up beside the skull, two fingers out, rocking a little; the head
    // tipped to that side; the other hand on the hip
    MORE_POSES.bpeace = (D, P, f) => {
      const k = f < 3 ? (f + 1) / 3 : 1, w = f < 3 ? 0 : Math.sin(TAU * (f - 3) / 5);
      P.tilt = 0.06 * k; P.headYaw = 0.12 * k; P.breath = 0.5 + 0.5 * w;
      P.hands = (S) => {
        P.hR = add(S.shR, mv(S.SP, [4.4 + 2.4 * k + w * 0.9, 4.6, -6 + 20 * k + Math.abs(w) * 0.6])); P.elR = [1, 0.9, -0.4];
        P.hL = add(S.hipL, mv(S.SP, [-3.4, 1.0, 2.4])); P.elL = [-1, -0.5, 0];
      };
    };
  },
  // his look for one pose and frame: the game's FOUNDER with his own build in place of people.js's wings
  apps: new Map(),
  app(A, pose, f) {
    const n = FRAMES[pose]; if (n) f = ((f % n) + n) % n;
    const k = pose + '|' + f;
    let B = this.apps.get(k);
    if (!B || B.of !== A) {
      // (no hat, no mask: under one the hair's way in is shut - people.js hairPrims - and his bones come in by it)
      B = { ...A, wings: null, hat: null, mask: null, hair: { style: 'baron', color: A.hair && A.hair.color }, of: A, wing: held(pose, f), peace: pose === 'bpeace' ? (f < 3 ? (f + 1) / 3 : 1) : 0, air: pose === 'bhover' || pose === 'bfly' || pose === 'bopen' };
      if (this.apps.size > 600) this.apps.clear();
      this.apps.set(k, B);
    }
    return B;
  },
  // The pose and frame he is drawn in now (game/host.js _ped, by game/peds.js baronPose). In the air: the wings open
  // (bopen), then he hovers, or flies stretched out once he is going somewhere, the frames the beat's. His emote
  // (server chat.js: the ped's em 'peace'): bpeace. Standing with empty hands: bidle - and for a moment after the wings
  // were out, bfold. host: the renderer - the wings' light joins its list for the frame (boomL).
  pose(sky, pose, p, now, wpn, host) {
    const emo = !sky && p.d && p.d.gt === 'emote' && p.d.em === 'peace', out = sky ? 1 : emo ? 2 : 0;
    if (out !== (p._bo | 0)) { p._bo = out; p._b0 = now; }
    const t = now - (p._b0 || 0);
    if (out && host && host.boomL) { const L = host.boomL[host.nBoomL] || (host.boomL[host.nBoomL] = [0, 0, 0, 0, 0, 0]); L[0] = p.rx; L[1] = p.ry; L[2] = (p.rsky || p.sky || 0) + 30; L[3] = 170; L[4] = 0.85; L[5] = WING_LIGHT; host.nBoomL++; }
    if (sky) {
      const dt = now - (p._bt || 0);
      if (dt > 0.08 || dt < 0) { if (dt > 0 && dt < 0.5) p._bv = Math.hypot(p.rx - p._bx, p.ry - p._by) / dt; p._bx = p.rx; p._by = p.ry; p._bt = now; }
      p._bf = (p._bv || 0) > (p._bf ? 50 : 110);
      if (t < 0.3) return ['bopen', Math.min(3, Math.floor(t / 0.075))];
      const f = Math.floor((now / BEAT_S) * 8) % 8;
      return [p._bf ? 'bfly' : 'bhover', f];
    }
    if (emo) return ['bpeace', t < 0.27 ? Math.floor(t / 0.09) : 3 + Math.floor((t - 0.27) * 9) % 5];
    if (pose !== 'idle' || wpn) return null;
    if (p._b0 && t < 0.3) return ['bfold', Math.min(3, Math.floor(t / 0.075))];
    const s = Math.floor(now * 1.1 + (p.id % 13) * 0.37);
    return ['bidle', s % 9 === 4 ? 2 : s & 1];
  },
  // ---- the standard body, shrunk away (peoplepolish.js dress: after the pose is solved, before a shape is made)
  strip(D) {
    for (const k of ['pelR', 'waistR', 'chestR', 'foot']) D[k] = [0.04, 0.04, 0.04];
    for (const k of ['armR', 'foreR', 'thighR', 'shinR']) D[k] = [0.04, 0.04];
    D.fist = 0.04; D.neckR = 0.04; D.shBar = 0.04;
  },
  dims(D, A) {
    D.baron = A;
    const h = D.head.map((v) => v * this.HEAD);
    D.head = [h[0], h[1] * 1.02, h[2] * 0.86];   // (the cranium: wider than it is tall)
    D.headUp = D.head[2] + 5.2;                  // (a neck of bone under it, and room for the jaw)
    D.jawW = 0.5;
    D.shX *= 1.24; D.hipX *= 1.5;   // (a skeleton's frame: the shoulders and hips stand out from the ribs and the spine, with air between)
  },
  // ---- his skeleton (and his wings), bone by bone on the rig's joints
  build(HX) {
    const { E, C, S, D, GR } = HX, A = D.baron, SP = S.SP, PF = S.PF, HD = S.HD, hr = D.head;
    if (!A) return true;
    // the spine: hips to the skull's base
    const base = add(S.head, mv(HD, [0, -0.1 * hr[1], -0.82 * hr[2]]));
    for (const [a, b] of [[S.pel, S.waist], [S.waist, S.chest], [S.chest, S.neck], [S.neck, base]]) C(a, b, 1.35, 1.3, GR.TORSO, 'spine', boneM);
    // the pelvis: a wing of bone each side, tipped out
    for (const s of [-1, 1]) E(add(S.pel, mv(PF, [s * 3.5, 0, -0.5])), mm(PF, rY(s * 0.5)), [3.3, 1.9, 2.1], GR.TORSO, 'pel', boneM);
    // the ribs: a barrel, narrower at the top, ending well above the hips - the spine alone between (post lays the gaps)
    this.ribP = E(add(S.chest, mv(SP, [0, 0.4, 1.5])), SP, [7.3, 4.7, 4.9], GR.TORSO, 'chest', boneM);
    E(add(S.chest, mv(SP, [0, 0.3, 4.9])), SP, [5.3, 3.8, 2.3], GR.TORSO, 'chest', boneM);
    // collarbones, and the long bones with a knob at each joint
    const top = add(S.neck, mv(SP, [0, 1.7, -1.4]));
    for (const [s, sh, el, ha, g] of [[-1, S.shL, S.elL, S.haL, GR.ARML], [1, S.shR, S.elR, S.haR, GR.ARMR]]) {
      C(top, sh, 1.05, 1.15, GR.TORSO, 'clav', boneM);
      E(sh, SP, [2.0, 2.0, 2.0], g, 'joint', boneM);
      C(sh, el, 1.1, 1.05, g, 'ua', boneM); E(el, SP, [1.75, 1.75, 1.75], g, 'joint', boneM);
      const v = s > 0 && A.peace > 0.6;   // (his emote: the hand held up, two fingers out - big enough to read)
      C(el, ha, 1.05, 1.0, g, 'fa', boneM); E(ha, SP, v ? [2.4, 2.1, 2.5] : [1.9, 1.9, 2.1], g, 'hand', boneM);
      if (v) for (const t of [-1, 1]) C(add(ha, mv(SP, [t * 2.0, 0, 1.6])), add(ha, mv(SP, [t * 3.4, 0.4, 10])), 1.2, 1.1, g, 'finger', boneM);
    }
    for (const [hip, kn, an, g] of [[S.hipL, S.knL, S.anL, GR.LEGL], [S.hipR, S.knR, S.anR, GR.LEGR]]) {
      E(hip, SP, [1.8, 1.8, 1.8], g, 'joint', boneM); C(hip, kn, 1.15, 1.05, g, 'th', boneM); E(kn, SP, [1.95, 1.95, 1.95], g, 'joint', boneM);
      C(kn, an, 1.05, 1.0, g, 'sh', boneM); E(an, SP, [1.6, 1.6, 1.6], g, 'joint', boneM);
      // the foot: forward along the ground - in the air, on down the shin's own line
      const d = sub(an, kn), l = Math.hypot(d[0], d[1], d[2]) || 1, toe = A.air ? [d[0] / l * 3.6, d[1] / l * 3.6, d[2] / l * 3.6] : mv(PF, [0, 3.8, -1.5]);
      C(an, add(an, toe), 1.4, 1.05, g, 'foot', boneM);
    }
    // the jaw, under the cranium and narrower: the skull's own outline
    this.jawP = E(add(S.head, mv(HD, [0, 0.4 * hr[1], -0.92 * hr[2]])), HD, [0.54 * hr[0], 0.5 * hr[1], 0.4 * hr[2]], GR.HEAD, 'jaw', boneM);
    if (A.wing) this.wings(HX, A.wing);
    return true;
  },
  // ---- the wings: a leading edge rising from the shoulder blade, bent at its elbow (45% out); long feathers fanned
  // under it - hanging near the back, pointing out at the tip - and two rows of short pale ones over their roots; every
  // feather glows, most at its tip; motes of light come off the tips and fall
  wings({ E, C, S, GR }, w) {
    const L = w.len, EL = 0.45, hot = (w.flash || 0) * 110;
    const feather = (R, lo, hi) => (Q) => { const t = (Q.l0 + 1) / 2; Q.e = [GLOW[0], GLOW[1], GLOW[2], Math.min(250, (t > 0.82 ? hi : lo + (hi * 0.6 - lo) * t) + hot)]; if (Math.abs(Q.l2) > 0.72) Q.k -= 0.22; else if (t > 0.6) Q.k += 0.12; return R; };
    const mote = (k) => (Q) => { Q.e = [205, 246, 255, 120 + 125 * k]; Q.k += 0.5; return COVERT; };
    for (const s of [-1, 1]) {
      const root = add(S.chest, mv(S.SP, [s * 2.6, -4.9, 4.4]));
      const F = mm(S.SP, mm(rZ(s * w.back), rY(-s * w.up)));
      const at = (u, v, y = 0) => add(root, mv(F, [s * u, y, v]));
      const arch = (t) => [L * t, L * 0.27 * Math.sin(Math.PI * 0.85 * Math.pow(t, 0.85))];
      const el = arch(EL), cb = Math.cos(w.bend), sb = Math.sin(w.bend);
      // (past the elbow the wing turns by the bend: a point, and a feather's own slant)
      const edge = (t) => { const p = arch(t); if (t <= EL) return p; const x = p[0] - el[0], y = p[1] - el[1]; return [el[0] + x * cb - y * sb, el[1] + x * sb + y * cb]; };
      const turn = (t) => (t > EL ? w.bend : 0);
      for (let i = 0; i < 5; i++) { const a = edge(i / 5), b = edge((i + 1) / 5); C(at(a[0], a[1]), at(b[0], b[1]), 2.2 - i * 0.22, 2.0 - i * 0.22, GR.ACC, 'wing3', feather(COVERT, 30, 70)); }
      const quill = (t, psi, len, wid, thick, part, R, lo, hi) => {
        const e = edge(t), a = psi + turn(t), c = [e[0] + Math.sin(a) * len / 2, e[1] - Math.cos(a) * len / 2];
        E(at(c[0], c[1]), mm(F, rY(Math.PI / 2 - s * a)), [len / 2, thick, wid], GR.ACC, part, feather(R, lo, hi));
        return [e[0] + Math.sin(a) * len, e[1] - Math.cos(a) * len];   // (its tip)
      };
      const tips = [];
      for (let i = 0; i < 10; i++) {   // the long feathers
        const t = 0.08 + 0.92 * i / 9;
        tips.push(quill(t, rad(5 + (58 * Math.pow(t, 1.2) - 5) * w.open), L * (0.56 + 0.34 * Math.sin(Math.PI * Math.min(1, t * 1.12))), 2.3 - t * 0.5, 1.5, i & 1 ? 'wing2' : 'wing', FEATHER, 25, 200));
      }
      for (let i = 0; i < 6; i++) { const t = 0.05 + 0.78 * i / 5; quill(t, rad(4 + 50 * t * w.open), L * (0.3 + 0.1 * t), 2.0, 2.0, 'wing3', COVERT, 30, 80); }   // the short ones over their roots
      for (let i = 0; i < 4; i++) { const t = 0.12 + 0.6 * i / 3; quill(t, rad(4 + 44 * t * w.open), L * 0.16, 1.7, 2.5, 'wing3', COVERT, 40, 90); }      // and the down along the edge
      // motes: each leaves a feather's tip and falls, fading - a dozen ages a beat, so they stream; a burst as the wings open
      const n = w.flash > 0 ? 7 : 4, fr = Math.round(w.u * 8);
      for (let i = 0; i < n; i++) {
        const age = ((fr / 8 + i / n + hash(i, s + 3) * 0.3) % 1 + 1) % 1, tip = tips[3 + Math.floor(hash(i * 7 + (s > 0 ? 1 : 0), 11 + Math.floor(fr / 8 + i / n)) * 7)];
        if (age > 0.85 || w.g < 0.5) continue;
        E(add(at(tip[0] + (hash(i, 5) - 0.5) * 3, tip[1], -1.2), [0, 0, -age * 13]), S.SP, [1.2, 1.2, 1.2], GR.ACC, 'mote', mote(1 - age));
      }
    }
  },
  post({ PID, CR, CG, CB, prims, w, h, AX, AY, fig }, PL) {
    if (PL && !PL.olB) { PL.olB = PL.ol; PL.ol = INK; }   // (his outline: the logo's dark line, for this figure - the polish pass puts its own back as the next one starts)
    const gx = Math.round(AX) & 1, gy = Math.round(AY) & 1, n = prims.length;
    const part = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return ''; const k = PID[y * w + x]; return k >= 0 && k < n ? prims[k].part : ''; };
    // ---- what is left of the standard figure: its ears and nose, off the skull's own outline
    const hp = fig.head >= 0 ? prims[fig.head] : null;
    if (hp) {
      const hx = AX + hp.c[0], hy = AY + hp.c[1] * SA - hp.c[2] * CA, rx = Math.max(hp.r[0], hp.r[1]) + 0.5, ry = Math.hypot(hp.r[1] * SA, hp.r[2] * CA) + 0.5;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = part(x, y); if (p === 'ear' || p === 'nose') PID[y * w + x] = ((x - hx) / rx) ** 2 + ((y - hy) / ry) ** 2 > 1 ? -1 : fig.head; }
    }
    this.thin(PID, prims, w, h, gx, gy, n);
    // ---- 1. the logo's colours: bone by how light the renderer made it, the wings by theirs; then each art pixel one
    // tone where its four were two neighbouring ones
    const T = new Int8Array(w * h).fill(-1);
    for (let i = 0; i < w * h; i++) {
      const k = PID[i]; if (k < 0 || k >= n) continue;
      const p = prims[k].part, L = lum(CR[i], CG[i], CB[i]);
      T[i] = p === 'mote' ? 12 : WINGP.has(p) ? 8 + Math.max(0, (L > 0.8 ? 3 : L > 0.52 ? 2 : L > 0.34 ? 1 : 0) - (p === 'wing2' ? 1 : 0)) : L > 0.86 ? 5 : L > 0.62 ? 4 : L > 0.44 ? 3 : L > 0.28 ? 2 : L > 0.16 ? 1 : 0;   // (every second feather a tone down: they part)
    }
    for (let by = gy - 2; by < h; by += 2) for (let bx = gx - 2; bx < w; bx += 2) {
      let lo = 99, hi = -1, s = 0, c = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = bx + i, y = by + j; if (x < 0 || y < 0 || x >= w || y >= h) continue; const t = T[y * w + x]; if (t < 0) continue; if (t < lo) lo = t; if (t > hi) hi = t; s += t; c++; }
      if (c < 2 || hi - lo !== 1) continue;
      const t = s * 2 >= (lo + hi) * c ? hi : lo;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = bx + i, y = by + j; if (x >= 0 && y >= 0 && x < w && y < h && T[y * w + x] >= 0) T[y * w + x] = t; }
    }
    for (let i = 0; i < w * h; i++) { const t = T[i]; if (t < 0) continue; const c = t === 12 ? GLINT : t >= 8 ? WING[t - 8] : BONE[t]; CR[i] = c[0]; CG[i] = c[1]; CB[i] = c[2]; }
    // one art pixel (its top-left world px at bx, by): painted where `on` holds for its world px - two of the four at least
    const cell = (bx, by, c, on) => {
      let m = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (on(part(bx + i, by + j))) m++;
      if (m < 2) return false;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (on(part(bx + i, by + j))) { const q = (by + j) * w + bx + i; CR[q] = c[0]; CG[q] = c[1]; CB[q] = c[2]; }
      return true;
    };
    const snapX = (x) => gx + 2 * Math.floor((x - gx) / 2), snapY = (y) => gy + 2 * Math.floor((y - gy) / 2);
    this.ribs(w, h, gx, gy, part, cell);
    if (hp) this.skull(hp, w, h, AX, AY, part, cell, snapX, snapY);
    this.feathers(CR, CG, CB, w, h, gx, gy, part);
    // ---- 5. the logo's line between him and his wings: a feather's art pixel beside a bone's is drawn dark, so a hand
    // held up before a wing - two fingers out - reads against it
    const kind = (bx, by) => { let b = 0, f = 0; for (let q = 0; q < 4; q++) { const p = part(bx + (q & 1), by + (q >> 1)); if (!p) continue; if (WINGP.has(p)) f++; else b++; } return b >= 2 && b >= f ? 1 : f >= 2 ? 2 : 0; };
    // (a bone's art pixel is all bone: where a thin one shares it with the feather behind, the feather's part takes the bone's tone)
    for (let by = gy; by + 1 < h; by += 2) for (let bx = gx; bx + 1 < w; bx += 2) {
      if (kind(bx, by) !== 1) continue;
      let c = -1;
      for (let q = 0; q < 4 && c < 0; q++) { const p = part(bx + (q & 1), by + (q >> 1)); if (p && !WINGP.has(p)) c = (by + (q >> 1)) * w + bx + (q & 1); }
      for (let q = 0; q < 4; q++) { const x = bx + (q & 1), y = by + (q >> 1); if (WINGP.has(part(x, y))) { const i = y * w + x; CR[i] = CR[c]; CG[i] = CG[c]; CB[i] = CB[c]; } }
    }
    const ink = [];
    for (let by = gy; by + 1 < h; by += 2) for (let bx = gx; bx + 1 < w; bx += 2) if (kind(bx, by) === 2 && (kind(bx - 2, by) === 1 || kind(bx + 2, by) === 1 || kind(bx, by - 2) === 1 || kind(bx, by + 2) === 1)) ink.push(bx, by);
    for (let i = 0; i < ink.length; i += 2) cell(ink[i], ink[i + 1], LINE, (p) => WINGP.has(p));
    this.ribP = this.jawP = null;
  },
  // ---- a long bone's shaft is one art pixel wide: where it fell across two (the grid's luck), the fuller one is kept -
  // so a shaft is a line and the knob at each joint stands out from it. Across a row for a bone that stands, down a
  // column for one that lies.
  thin(PID, prims, w, h, gx, gy, n) {
    const cw = Math.ceil((w - gx) / 2) + 1, ch = Math.ceil((h - gy) / 2) + 1, P = new Array(cw * ch).fill(''), N = new Uint8Array(cw * ch);
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      let c = 0, sp = '', all = 0;
      // (a feather behind is no part of him: it neither thickens a bone nor stands beside one)
      for (let q = 0; q < 4; q++) { const x = gx + cx * 2 + (q & 1), y = gy + cy * 2 + (q >> 1); if (x >= w || y >= h) continue; const k = PID[y * w + x]; if (k < 0 || (k < n && WINGP.has(prims[k].part))) continue; all++; if (k < n && SHAFT.has(prims[k].part)) { c++; sp = prims[k].part; } }
      if (c >= 2 && c === all) { P[cy * cw + cx] = sp; N[cy * cw + cx] = c; }
    }
    const bone = (i) => { const k = PID[i]; return k >= 0 && !(k < n && WINGP.has(prims[k].part)); };
    const drop = (cx, cy) => { for (let q = 0; q < 4; q++) { const x = gx + cx * 2 + (q & 1), y = gy + cy * 2 + (q >> 1); if (x < w && y < h && bone(y * w + x)) PID[y * w + x] = -1; } P[cy * cw + cx] = ''; };
    const at = (cx, cy) => (cx >= 0 && cy >= 0 && cx < cw && cy < ch ? P[cy * cw + cx] : '');
    const full = (cx, cy) => { if (cx < 0 || cy < 0 || cx >= cw || cy >= ch) return false; for (let q = 0; q < 4; q++) { const x = gx + cx * 2 + (q & 1), y = gy + cy * 2 + (q >> 1); if (x < w && y < h && bone(y * w + x)) return true; } return false; };
    // (the one kept carries on under the bone over it - or beside the one before it - so the line never breaks: a
    // figure's art pixels hang together edge to edge, and what does not is dropped further on, people.js)
    const less = (a, b) => N[a] < N[b];
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx + 1 < cw; cx++) {   // (two across, nothing either side: a standing shaft)
      const a = at(cx, cy); if (!a || at(cx + 1, cy) !== a || full(cx - 1, cy) || full(cx + 2, cy)) continue;
      const uL = full(cx, cy - 1), uR = full(cx + 1, cy - 1);
      if (uL !== uR) drop(uL ? cx + 1 : cx, cy);
      else if (uL || !(full(cx - 1, cy - 1) || full(cx + 2, cy - 1))) { if (less(cy * cw + cx, cy * cw + cx + 1)) drop(cx, cy); else drop(cx + 1, cy); }
    }
    for (let cx = 0; cx < cw; cx++) for (let cy = 0; cy + 1 < ch; cy++) {   // (two down, nothing over or under, and it runs on sideways: a lying one)
      const a = at(cx, cy); if (!a || at(cx, cy + 1) !== a || full(cx, cy - 1) || full(cx, cy + 2) || !(at(cx - 1, cy) === a || at(cx + 1, cy) === a || at(cx - 1, cy + 1) === a || at(cx + 1, cy + 1) === a)) continue;
      const lT = full(cx - 1, cy), lB = full(cx - 1, cy + 1);
      if (lT !== lB) drop(cx, lT ? cy + 1 : cy);
      else if (lT || !(full(cx - 1, cy - 1) || full(cx - 1, cy + 2))) { if (less(cy * cw + cx, (cy + 1) * cw + cx)) drop(cx, cy); else drop(cx, cy + 1); }
    }
  },
  // ---- 2. the skull: one shape lit from the upper left - the cranium and the jaw under it - then its face: the goggles
  // and their strap round the cranium's own points, the nose under them, the teeth along the jaw's upper edge
  skull(hp, w, h, AX, AY, part, cell, snapX, snapY) {
    const onHead = (p) => HEADP.has(p);
    // a point on a round part's surface (l0 across, l1 forward, l2 up: a direction from its middle), on the screen, and
    // how squarely it faces the camera
    const on = ({ c, M, r }) => (l0, l1, l2) => {
      const q = 1 / (Math.hypot(l0, l1, l2) || 1); l0 *= q; l1 *= q; l2 *= q;
      const lx = l0 * r[0], ly = l1 * r[1], lz = l2 * r[2];
      const X = c[0] + M[0] * lx + M[1] * ly + M[2] * lz, Y = c[1] + M[3] * lx + M[4] * ly + M[5] * lz, Z = c[2] + M[6] * lx + M[7] * ly + M[8] * lz;
      const nx = M[0] * l0 / r[0] + M[1] * l1 / r[1] + M[2] * l2 / r[2], ny = M[3] * l0 / r[0] + M[4] * l1 / r[1] + M[5] * l2 / r[2], nz = M[6] * l0 / r[0] + M[7] * l1 / r[1] + M[8] * l2 / r[2];
      return { x: AX + X, y: AY + Y * SA - Z * CA, fc: (ny * CA + nz * SA) / (Math.hypot(nx, ny, nz) || 1) };
    };
    const at = on(hp), M = hp.M, r = hp.r;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (onHead(part(x, y))) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return;
    const mx = (x0 + x1 + 1) / 2, my = (y0 + y1 + 1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
    for (let by = snapY(y0); by <= y1; by += 2) for (let bx = snapX(x0); bx <= x1; bx += 2) {
      const u = (bx + 1 - mx) / rx, v = (by + 1 - my) / ry, t = u * 0.62 + v * 0.7;
      cell(bx, by, BONE[t < -0.58 ? 5 : t < 0.56 ? 4 : t < 0.74 ? 3 : 2], onHead);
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
        put(ci + i, cj + j, d2 <= 2.01 ? (i === (kx < 0.6 ? 0 : -1) && j === -1 ? GLINT : i + j >= 1 ? LENS[0] : LENS[1]) : RIM[i + j <= -2 ? 2 : i + j >= 2 ? 0 : 1]);
      }
      seen++;
    }
    if (seen === 2) put(0, 0, RIM[1]);   // (the bridge between them)
    // the nose: a dark notch under the bridge
    const nose = at(0, 1, this.NOSE_Z);
    if (nose.fc > 0.16) { const [i, j] = step(nose); put(i, j, GAP); }
    // the teeth: along the jaw's upper front edge, tooth and gap by turns from the middle one; a head held up: one
    // straight row, not the curve the camera sees from above; and the jaw's underside a tone down
    const jp = this.jawP;
    if (!jp) return;
    const jat = on(jp), row = [];
    for (let a = -62; a <= 62; a += 3) { const q = jat(Math.sin(rad(a)), Math.cos(rad(a)), 0.5); if (q.fc < 0.06) continue; const [i, j] = step(q), k = i + ',' + j; if (!row.some((t) => t.k === k)) row.push({ k, i, j, mid: a === 0 }); }
    if (!row.length) return;
    const m = Math.max(0, row.findIndex((t) => t.mid)), flat = M[8] > 0.9 ? row[m].j : null, done = new Set();
    row.forEach((t, k) => { const j = flat ?? t.j; if (done.has(t.i + ',' + j)) return; done.add(t.i + ',' + j); put(t.i, j, (flat !== null ? t.i - row[m].i : k - m) & 1 ? BONE[1] : BONE[5]); });
    if (flat !== null) for (const t of row) for (let d = 1; d <= 3; d++) cell(bx0 + 2 * t.i, by0 + 2 * (flat + d), BONE[3], (p) => p === 'jaw');
  },
  // ---- 3. the ribs: every second art row of the barrel a dark gap, but for its ends and the breastbone (the spine,
  // from behind) down its middle; from the front the arch under the breastbone open
  ribs(w, h, gx, gy, part, cell) {
    const onRib = (p) => p === 'chest', rp = this.ribP;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (onRib(part(x, y))) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return;
    const front = rp && rp.M[4] > 0.3 && rp.M[8] > 0.6;   // (facing the camera, and upright)
    const bx0 = gx + 2 * Math.floor((x0 - gx) / 2), by0 = gy + 2 * Math.floor((y0 - gy) / 2), mid = gx + 2 * Math.floor(((x0 + x1) / 2 - gx) / 2), dark = x0 + (x1 - x0) * 0.74, rows = Math.floor((y1 - by0) / 2) + 1;
    for (let by = by0, j = 0; by <= y1; by += 2, j++) {
      let a = 1e9, b = -1;   // (this row's first and last art pixel of rib)
      for (let bx = bx0; bx <= x1; bx += 2) { let m = 0; for (let q = 0; q < 4; q++) if (onRib(part(bx + (q & 1), by + (q >> 1)))) m++; if (m >= 2) { if (bx < a) a = bx; if (bx > b) b = bx; } }
      const arch = front && j >= rows - 2 ? (j === rows - 1 ? 4 : 2) : 0;   // (the last two rows: the open arch, wider at the bottom)
      for (let bx = a; bx <= b; bx += 2) {
        const gap = arch ? Math.abs(bx - mid) <= arch : (j & 1) === 1 && bx !== mid && bx > a && bx < b;   // (rib, gap, rib, gap: the top row a rib)
        cell(bx, by, gap ? GAP : BONE[bx > dark ? 3 : 4], onRib);
      }
    }
  },
  // ---- 4. the wings' feathers: a light edge along the top, the tips along the bottom parted by a darker pixel
  feathers(CR, CG, CB, w, h, gx, gy, part) {
    const isW = (p) => p === 'wing' || p === 'wing2' || p === 'wing3';
    for (let by = gy; by + 1 < h; by += 2) for (let bx = gx; bx + 1 < w; bx += 2) {
      if (!isW(part(bx, by)) || !isW(part(bx + 1, by + 1))) continue;
      const up = isW(part(bx, by - 2)), dn = isW(part(bx, by + 2)), col = (bx - gx) >> 1;
      const c = !up ? WING[3] : !dn ? WING[col & 1 ? 1 : 2] : null;
      if (!c) continue;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (isW(part(bx + i, by + j))) { const q = (by + j) * w + bx + i; CR[q] = c[0]; CG[q] = c[1]; CB[q] = c[2]; }
    }
  },
};
