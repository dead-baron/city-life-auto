// Art v2 game characters: turns the server's ped records into art2 people (client/art2/people.js) for the
// live renderer. Pure and worker-safe (no DOM), deterministic: the same appearance always gives the same
// figure, so sprites can be cached by pedKey anywhere.
//
//   adaptApp(app, ar, opt) -> art2 app      app: the server appearance { s, h, hc, t, tc, tc2, l, sh, ht, htc, b, bd,
//                                           bandana } (server entities.js); ar: the archetype (e.d.ar: 'player', an NPC
//                                           archetype, 'medic', ...).
//                                           The server's few fields are spread into C2/C3-style looks: the archetype picks
//                                           the outfit family (suits, hi-vis, uniforms, gang vests, fur coats...), and a
//                                           hash of the record picks the details (hair cut, bottoms, beard, glasses, bags).
//   pedKey(app, pose, dir8, frame, weapon, opt) -> string     the cache key for one sprite
//   pedSprite(app, pose, dir8, frame, weapon, opt) -> GBuf    {w, h, ax, ay, col, nrm, z, emi, flag}, cropped to the figure,
//                                           anchored at the feet (the ground point under the hips when seated, lying, rolling
//                                           or swimming); z = height above it per pixel; every pixel F_CHAR.
//     app: a server appearance (adapted on the fly, with opt.ar) or an adapted art2 app (cheaper: adapt once per ped)
//     pose: v1 pedPose names: idle, move0-3 (= walk0-3: walk, jog, run, sprint), punch, swing, aim, carry, handsup, fish,
//           kneel, roll, down, dead, swim, ride, sit, drive, plus pedal (a bicycle)
//     dir8: v1 order 0 S, 1 SW, 2 W, 3 NW, 4 N, 5 NE, 6 E, 7 SE (art2's own order is (8 - dir8) % 8)
//     frame: 0 .. PED_POSES[pose] - 1 (wraps); pedFrame(pose, v1Frame) converts the v1 frame counters
//     weapon: WEAPON_BY_INDEX index (drawn held: rest, aimed or swung per pose), or an items.js kind ('phone', 'medkit')
//     opt.bc: the plasma blade's colour (shared/items.js BLADE_COLORS; 0 / none: its own blue), opt.cut: a half of the body
//   weaponItem(w) -> items.js kind or null;  PED_POSES: frames per pose;  SEATS: seat heights of the seated poses
import { person, POSES, SEATS, UMBRELLA_HAND, UMBRELLA_LEN, FOUNDER, setPolish } from '../people.js';
import { ITEMS } from '../items.js';
import { hash, cutGBuf } from '../gbuf.js';
import { WEAPON_BY_INDEX, bladeColor, hexRgb } from '../../../shared/items.js';
import { decodeLook, lookArt } from '../../../shared/lookcore.js';   // (the core alone: shared/look.js adds what only the creator and the server use)
import { CLUBS } from '../../../shared/clubs.js';
import { DANCE_MOVES, danceFrame, danceDir } from '../../../shared/dance.js';
import { EMOTE_FPS } from '../dances.js';   // (the dance moves' poses: registered in people.js's POSES, out of the chunk bake's reach; the emotes': art2/poses.js)
import { litterApp, litterAt, LITTER } from '../litter.js';   // (the pose of someone on a paramedic's stretcher, and how they lie there: host.js)
export { litterApp, litterAt, LITTER };

// Dancing (task #394): the descriptor's dm (shared/dance.js) -> people.js's pose for the move; the frame each moment and
// the heading it's drawn at (the spin goes round) - host.js
export const DANCE_POSE = DANCE_MOVES.map((m) => 'd' + m);
const DANCE_SET = new Set(DANCE_POSE);
export const isDance = (pose) => DANCE_SET.has(pose);
export { danceFrame, danceDir };
// Emotes (the owner, 2026-11-13; server emote.js): the descriptor's em (shared/chatdefs.js EMOTES' id) -> its pose
// ('em' + the id). Their poses, the way in and out and the beats of a lasting pose are art2/poses.js's, loaded the first
// time someone near does one - they stand as they are till then. emoteAt(p, pose, now): true while p is drawn in an emote's
// pose (p._emQ, frame p._emF) - host.js
export const isEmote = (pose) => !!EMOTE_FPS[pose];
let morePoses = null, EM = null;
export const loadPoses = () => morePoses || (morePoses = import('../poses.js').then((m) => { Object.assign(PED_POSES, POSES); EM = m; }, (e) => { console.warn('[art2] poses', e); morePoses = null; }));
export const emoteAt = (p, pose, now) => !!EM && EM.emoteAt(p, pose, now);
export const emoteFrame = (pose, t, id) => (EM ? EM.emoteFrame(pose, t, id) : 0);

export const PED_POSES = { ...POSES, move0: 6, move1: 6, move2: 6, move3: 6 };
export { SEATS };
const WEAPON_ITEM = {
  fists: null, bat: 'bat', knife: 'knife', crowbar: 'crowbar', sledge: 'sledgehammer', baton: 'nightstick', taser: 'taser', pistol: 'pistol', revolver: 'revolver',
  shotgun: 'shotgun', rifle: 'rifle', smg: 'smg', rocket: 'rocketLauncher', rod: 'fishingRod', service: 'pistol', prifle: 'rifle', psniper: 'sniper', passault: 'rifle',
  pshotgun: 'shotgun', spistol: 'silencedPistol', pepper: 'pepperSpray', spikes: 'spikeStrip', huntrifle: 'sniper',
  huntknife: 'huntKnife', bow: 'bow', varmint: 'varmintRifle', sword: 'sword', katana: 'katana', plasma: 'energyBlade',
  heavyflash: 'flashlight',   // (lights to carry #359: drawn as the flashlight until it has a model of its own)
  firebow: 'emberBow',
};
export function weaponItem(w) {
  if (w === null || w === undefined || w === '') return null;
  if (typeof w === 'string') return ITEMS[w] ? w : WEAPON_ITEM[w] ?? null;
  const W = WEAPON_BY_INDEX[w | 0];
  return W ? WEAPON_ITEM[W.id] ?? null : null;
}
// standing: breath in (1) / out (0), a glance aside (2, 3) every 13-22 s; each on their own clock from their id
const idleH = (id, k) => { let x = Math.imul((id | 0) ^ Math.imul(k, 0x9e3779b1), 2654435761); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296; };
export function idleFrame(id, t) {
  const s = Math.floor(t / (0.8 + idleH(id, 1) * 0.15) + idleH(id, 2) * 1000), gp = 16 + Math.floor(idleH(id, 3) * 8);
  if ((s % gp + gp) % gp < 2) return idleH(id, 10 + Math.floor(s / gp)) < 0.5 ? 2 : 3;
  const bp = idleH(id, 4) < 0.5 ? 5 : 6;
  return (s % bp + bp) % bp < 2 ? 1 : 0;
}
// v1 frame counters -> this module's frames: moves and carry run on the 0-7 stride phase, idle on a slow 0-7 clock,
// punch / swing on 0-3 (+4 for the other side)
export function pedFrame(pose, fr = 0) {
  fr |= 0;
  if (pose === 'idle') return (fr >> 2) & 1;
  if (pose.startsWith('move') || pose.startsWith('walk') || pose === 'carry' || pose === 'limp' || pose === 'aimw' || pose === 'guardw' || pose === 'cuffed' || pose.startsWith('escort')) return Math.floor(((fr % 8) + 8) % 8 * 6 / 8);
  if (STRIDES.has(pose)) return Math.floor(((fr % 8) + 8) % 8 * PED_POSES[pose] / 8);
  if (pose === 'punch' || pose === 'swing') return (fr >= 4 ? 3 : 0) + Math.min(2, Math.floor((fr & 3) * 3 / 4));
  const n = PED_POSES[pose] || 1;
  return ((fr % n) + n) % n;
}

// ---- appearance ---------------------------------------------------------------------------------------------------
const isServer = (a) => a && typeof a === 'object' && a.top === undefined && (a.lk !== undefined || a.s !== undefined || a.t !== undefined || a.h !== undefined || a.tc !== undefined);
const rgbOf = (c) => { let s = String(c || '#888').replace('#', ''); if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2]; const n = parseInt(s, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lumOf = (c) => { const [r, g, b] = rgbOf(c); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
const blueish = (c) => { const [r, g, b] = rgbOf(c); return b > r + 25 && b > g; };
function seedOf(a, ar) {
  const s = [a.s, a.h, a.hc, a.t, a.tc, a.tc2, a.l, a.sh, a.ht, a.htc, a.b, a.bd, a.bandana ? 1 : 0, ar || ''].join('|');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const BODIES = [{ h: 0.96, w: 0.86, limb: 0.84 }, { h: 1, w: 1, limb: 1 }, { h: 1, w: 1.1, limb: 1.15, muscle: 0.6 }, { h: 1.04, w: 1.24, limb: 1.25, muscle: 1 }];
export function adaptApp(app, ar = null, opt = {}) {
  const a = app || {};
  ar = ar || a.ar || 'casual';
  if (typeof ar === 'string' && ar.startsWith('pet:')) return { pet: ar.slice(4), seed: 1 };
  // the founder's look (server net.js app.fd)
  if (a.fd) return (a.fd - 1) & 1 ? FOUNDER_W : FOUNDER;   // (fd - 1, bit 0: his wings out on the ground - server founder.js FD)
  // a player's look (shared/look.js): its code says it all
  if (a.lk) { const L = decodeLook(a.lk); if (L) return lookArt(L, { code: a.lk }); }
  const H = seedOf(a, ar), r = (k) => hash(H & 0xfffff, k, 131), pick = (arr, k) => arr[Math.floor(r(k) * arr.length) % arr.length];
  const t = a.t ?? 0, tc = a.tc || '#888888', tc2 = a.tc2 || '#dddddd', l = a.l || '#334455', sh = a.sh || '#222222';
  const fem = a.h === 2 || a.h === 5 || t === 5;
  const police = t === 6 && blueish(tc) && lumOf(tc) < 0.3, medic = ar === 'medic' || (t === 6 && lumOf(tc) > 0.8), sweeper = t === 6 && !police && !medic;
  const swat = ar === 'swat' || (t === 3 && lumOf(tc) < 0.1 && a.ht === 5), soldier = ar === 'soldier', agent = ar === 'agent';
  const out = { seed: H & 0xffff, skin: Math.max(0, Math.min(5, a.s ?? 1)), fem, ar };
  // ---- body: the server's build (frail .. brute), a gut on some brutes and seniors
  const bd = Math.max(0, Math.min(3, a.bd ?? 1));
  out.body = { ...BODIES[bd] };
  if (bd === 3 && r(1) < 0.45) { out.body.belly = 0.8; out.body.muscle = 0.3; }
  if (ar === 'senior' && r(2) < 0.3) out.body.belly = 0.6;
  if (ar === 'drunk' && r(2) < 0.4) out.body.belly = 0.7;
  // ---- hair: the server's six cuts spread over the art2 styles
  const hc = ar === 'senior' ? pick(['#cfcfcf', '#e8e8e8', '#a8a8a8'], 3) : a.hc || '#2a1a10';
  let style;
  if (a.h === 3) style = fem ? 'bun' : 'bald';
  else if (a.h === 4) style = ar === 'executive' || ar === 'cop' || ar === 'senior' || ar === 'medic' || agent || police ? 'slick' : 'mohawk';
  else if (a.h === 2) style = pick(['long', 'wavy', 'long', 'braids'], 4);
  else if (a.h === 5) style = pick(['bun', 'pony', 'bun'], 4);
  else if (fem) style = a.h === 1 ? 'pony' : 'bob';
  else if (a.h === 1) style = pick(['spiky', 'curly', 'afro', 'dreads', 'spiky'], 4);
  else style = ar === 'executive' ? pick(['slick', 'short'], 4) : pick(['short', 'spiky', 'buzz', 'short', 'curly', 'slick'], 4);
  if (ar === 'senior' && !fem) style = pick(['short', 'bald', 'slick'], 5);
  out.hair = { style, color: hc };
  if (!fem) {
    const bp = { construction: 0.55, drunk: 0.75, senior: 0.45, syndicate: 0.35, hustler: 0.4, casual: 0.25, player: 0.2 }[ar] ?? 0.12;
    if (r(6) < bp) out.beard = pick(ar === 'drunk' ? ['full', 'stubble'] : ['short', 'full', 'stubble'], 7);
  }
  // ---- top
  const top = { kind: 'tee', color: tc, color2: tc2 };
  if (t === 1) Object.assign(top, { kind: 'suit', color2: 'white', tie: tc2 });
  else if (t === 2) top.kind = 'hoodie';
  else if (t === 3) {
    if (swat) Object.assign(top, { kind: 'tactical', color: '#2a2c32' });
    else if (soldier) Object.assign(top, { kind: 'tactical', color: tc, color2: tc2, pattern: 'camo' });
    else if (ar === 'construction' || lumOf(tc) > 0.45) Object.assign(top, { kind: 'hivis', color2: pick(['charcoal', '#2a4a8a', '#4a4a52', 'navy'], 8) });
    else Object.assign(top, { kind: 'vest', color2: ar === 'syndicate' ? 'white' : pick(['white', 'charcoal', '#c8c0b0'], 8), pattern: 'quilt' });
  } else if (t === 4) top.kind = ar === 'drunk' ? pick(['coat', 'cardigan', 'flannel'], 9) : ar === 'casual' || ar === 'player' ? pick(['cardigan', 'jacket', 'flannel', 'cardigan'], 9) : 'cardigan';
  else if (t === 5) Object.assign(top, { kind: 'dress' });
  else if (t === 6) {
    if (police) Object.assign(top, { kind: 'uniform', color2: 'gold' });
    else if (medic) Object.assign(top, { kind: 'uniform', color2: tc2 });
    else Object.assign(top, { kind: 'hivis', color: tc, color2: tc2 });
  } else if (t === 7) Object.assign(top, { kind: 'fur' });
  else if (t === 0) {
    if (ar === 'athlete') top.kind = pick(['tee', 'tank', 'jersey', 'tee'], 10);
    else if (ar === 'casual' || ar === 'player') top.kind = pick(['tee', 'tee', 'polo', 'jersey', 'hawaiian', 'tee', 'tank', 'shirt'], 10);
  }
  if (top.kind === 'hawaiian') { top.pattern = 'floral'; top.color2 = pick(['#f0c040', '#e8e4dc', '#e2765e'], 11); }
  if (top.kind === 'flannel') top.color2 = 'white';
  if (top.kind === 'jacket') top.color2 = pick(['white', 'charcoal', '#c8b89a'], 11);
  out.top = top;
  // ---- bottoms
  const lb = lumOf(l), jeansy = blueish(l) && lb < 0.45;
  let bk = jeansy ? 'jeans' : 'pants';
  if (t === 5) bk = 'pants';
  else if (ar === 'athlete') bk = fem ? pick(['leggings', 'shorts'], 12) : pick(['shorts', 'shorts', 'track'], 12);
  else if (ar === 'casual' || ar === 'player') { const q = r(12); if (q < 0.14) bk = 'shorts'; else if (q < 0.28 && !jeansy) bk = 'cargo'; else if (q < 0.36 && fem) bk = 'skirt'; }
  else if (ar === 'syndicate' || ar === 'mugger') bk = 'track';
  else if (ar === 'construction') bk = jeansy ? 'jeans' : 'cargo';
  else if (swat || soldier) bk = 'cargo';
  out.bottom = { kind: bk, color: l };
  if (soldier) out.bottom.pattern = 'camo';
  if (bk === 'track') out.bottom.stripe = ar === 'syndicate' ? (a.htc && lumOf(a.htc) > 0.2 ? a.htc : '#c8262b') : pick(['white', '#c8262b', '#e8e8e8'], 13);
  if (bk === 'jeans' && (ar === 'drunk' || (ar === 'player' && r(14) < 0.2))) out.bottom.pattern = 'ripped';
  // ---- shoes
  const sl = lumOf(sh);
  out.shoes = sh;
  out.shoeKind = t === 5 ? 'heel' : swat || soldier || ar === 'construction' || sh === '#6b4a2a' ? 'boot' : sl > 0.6 || /^#c8262b/i.test(sh) ? 'sneaker' : ar === 'drunk' || (ar === 'mugger' && r(15) < 0.5) ? 'boot' : 'shoe';
  if (ar === 'athlete' || ar === 'syndicate') out.shoeKind = 'sneaker';
  // ---- headwear
  const ht = a.ht || 0, htc = a.htc || '#222222';
  if (ht === 1) out.hat = { kind: police ? 'police' : ar === 'mugger' && r(16) < 0.5 ? 'hood' : (ar === 'casual' || ar === 'player') && !fem && r(16) < 0.3 ? 'trucker' : 'cap', color: htc };
  else if (ht === 2) out.hat = { kind: 'hard', color: htc };
  else if (ht === 3) out.hat = { kind: fem ? 'sunhat' : pick(['fedora', 'bucket'], 17), color: htc };
  else if (ht === 4) out.hat = { kind: 'beanie', color: htc };
  else if (ht === 5) out.hat = { kind: 'helmet', color: htc };
  if (out.hat && out.hat.kind === 'hood') out.hat.color = tc;
  // ---- accessories
  if (a.b === 1) out.carry = 'briefcase';
  else if (a.b === 2) out.carry = 'purse';
  else if (a.b === 3) out.carry = 'toolbag';
  if (a.b === 4 || (ar === 'executive' && r(18) < 0.35) || (ar === 'socialite' && r(18) < 0.5) || (police && r(18) < 0.45) || (ar === 'hustler' && r(18) < 0.55)) out.glasses = 'sun';
  else if ((ar === 'senior' && r(18) < 0.6) || r(18) < 0.06) out.glasses = 'round';
  if (a.bandana) out.bandana = ar === 'syndicate' && a.htc && lumOf(a.htc) > 0.2 ? a.htc : '#c8262b';
  if (ar === 'mugger' && !out.bandana && r(19) < 0.22) { out.mask = true; if (out.hat && out.hat.kind !== 'hood') out.hat = { kind: 'beanie', color: '#1a1a1e' }; }
  if (ar === 'syndicate' || ar === 'hustler' || (ar === 'player' && t === 7)) out.chain = true;
  if ((ar === 'syndicate' && r(20) < 0.6) || (ar === 'construction' && r(20) < 0.25) || ((ar === 'casual' || ar === 'player') && r(20) < 0.08)) out.tattoo = true;
  if (ar === 'wanderer') {   // the hooded stranger (wanderer.js): a long weathered coat, the hood up, dark boots, nothing in his hands
    out.top = { kind: 'coat', color: '#3a3430', color2: '#2a2622' }; out.hat = { kind: 'hood', color: '#3a3430' };
    out.bottom = { kind: 'pants', color: '#2a2622' }; out.shoeKind = 'boot'; out.shoes = '#3a2a1e'; out.glasses = null; out.chain = false; out.tattoo = false;
  }
  if (swat) { out.gloves = '#1a1a1e'; out.hat = { kind: 'helmet', color: '#1e2024' }; }
  else if (soldier) { out.gloves = '#3a3a2a'; out.hat = { kind: 'helmet', color: a.htc || '#4f5a36' }; out.beard = undefined; }
  else if (agent) { out.glasses = 'sun'; out.carry = undefined; out.beard = undefined; }
  else if (medic) out.gloves = '#5a8ad8';
  else if (ar === 'construction' && r(21) < 0.5) out.gloves = '#c8a050';
  if (!out.carry && !swat && !police && !soldier && !agent) {
    const q = r(22);
    if (ar === 'casual' || ar === 'player') { if (q < 0.16 && ar === 'casual') out.carry = pick(['coffee', 'phone', 'shopping', 'bag', 'phone'], 23); else if (q < 0.34) out.back = 'backpack'; }
    else if (ar === 'athlete' && q < 0.3) out.carry = 'phone';
    else if (ar === 'senior' && q < 0.35) out.carry = 'cane';
    else if (ar === 'drunk' && q < 0.6) out.carry = 'bottle';
    else if (ar === 'executive' && q < 0.2) out.carry = 'coffee';
    else if (ar === 'socialite' && q < 0.4) out.carry = 'shopping';
  }
  // the country folk (server/entities.js): hikers with packs, campers in flannel and beanies, farmers in
  // flannel, jeans and work boots, desert nomads in a long coat, bandana and shades
  if (ar === 'hiker') {
    out.back = 'backpack'; out.shoeKind = 'boot'; out.carry = undefined;
    top.kind = pick(['tee', 'jacket', 'flannel', 'tee'], 30);
    out.bottom.kind = pick(['shorts', 'cargo', 'cargo'], 31);
    if (out.hat) out.hat.kind = pick(['bucket', 'cap', 'bucket'], 32);
  } else if (ar === 'camper') {
    out.shoeKind = 'boot';
    top.kind = pick(['flannel', 'hoodie', 'flannel', 'jacket'], 30);
    if (top.kind === 'flannel') top.color2 = 'white';
    if (top.kind === 'jacket') top.color2 = 'charcoal';
    if (r(31) < 0.35) out.carry = 'coffee';
  } else if (ar === 'farmer') {
    if (r(30) < 0.5) Object.assign(top, { kind: 'overalls', color: '#3a5a8a', color2: tc }); // bib overalls over the shirt
    else Object.assign(top, { kind: 'flannel', color2: 'white' });
    out.bottom.kind = top.kind === 'overalls' ? 'pants' : 'jeans'; if (top.kind === 'overalls') out.bottom.color = '#3a5a8a';
    out.shoeKind = 'boot';
    if (out.hat) out.hat.kind = fem ? 'sunhat' : pick(['cowboy', 'trucker', 'cowboy', 'cap'], 32);
    if (r(33) < 0.45) out.gloves = '#c8a050';
  } else if (ar === 'nomad') {
    top.kind = pick(['coat', 'vest'], 30); top.color2 = '#5a4a3a';
    out.bottom.kind = 'cargo'; out.shoeKind = 'boot'; out.glasses = 'sun';
    if (!out.bandana && r(34) < 0.6) out.bandana = '#8a3a2e';
    if (out.hat) out.hat.kind = fem ? 'sunhat' : pick(['cowboy', 'bucket'], 32);
  }
  // ---- a biker club's cut (NP4, task #366: server bikers.js sends app.club): the club's vest over its shirt, the patch on
  // the back (people.js, the club patch block), jeans and boots, ink, beards, shades, a bandana in the club colour
  if (a.club !== undefined && CLUBS[a.club]) {
    const C = CLUBS[a.club];
    out.top = { kind: 'vest', color: C.vest, color2: C.shirt, patch: a.club };
    out.bottom = { kind: 'jeans', color: a.club === 1 ? '#2e4a72' : '#23262e' };
    out.shoeKind = 'boot'; out.shoes = '#2a2018'; out.carry = undefined; out.back = undefined;
    out.tattoo = r(40) < 0.7; out.chain = r(41) < 0.45; out.glasses = r(42) < 0.5 ? 'sun' : null;
    if (!fem && r(43) < 0.65) out.beard = pick(['full', 'short', 'stubble', 'full'], 44);
    out.hat = r(45) < 0.3 ? { kind: 'beanie', color: '#1a1a1e' } : undefined;
    out.bandana = !out.hat && r(46) < 0.45 ? C.patch[0] : undefined;
  }
  // ---- end biker club cut
  if (out.back) out.backColor = pick(['navy', 'charcoal', '#8a3a2e', '#2e5a38', 'brown', 'black'], 24);
  return out;
}

// ---- keys and sprites --------------------------------------------------------------------------------------------------
const KEYS = new WeakMap(), FOUNDER_W = Object.freeze({ ...FOUNDER, wout: 1 });
function art2Key(A) {
  let k = KEYS.get(A);
  if (k) return k;
  if (A.founder) { k = 'F' + Object.keys(A).filter((f) => A[f] !== FOUNDER[f]).sort().map((f) => `;${f}=${JSON.stringify(A[f])}`).join(''); KEYS.set(A, k); return k; }
  if (A.lk) { k = 'L' + A.lk + (A.pp ? '+' + A.pp : '') + (A.back === 'moneybag' ? '$' : ''); KEYS.set(A, k); return k; }
  const parts = [];
  for (const f of ['seed', 'skin', 'fem', 'build', 'body', 'hair', 'beard', 'top', 'bottom', 'shoes', 'shoeKind', 'hat', 'glasses', 'mask', 'bandana', 'chain', 'carry', 'held', 'back', 'backColor', 'gloves', 'tattoo', 'pet']) {
    const v = A[f];
    if (v === undefined || v === null || v === false) continue;
    parts.push(f + ':' + (typeof v === 'object' ? Object.keys(v).sort().map((q) => q + '=' + v[q]).join(',') : v));
  }
  k = parts.join(';');
  KEYS.set(A, k);
  return k;
}
export function appKey(app, opt = {}) {
  if (app && app.fd) return (app.fd - 1) & 1 ? 'F;wout=1' : 'F';
  if (app && app.lk && app.top === undefined) return 'L' + app.lk;
  if (isServer(app)) return 'S' + [app.s, app.h, app.hc, app.t, app.tc, app.tc2, app.l, app.sh, app.ht, app.htc, app.b, app.bd, app.bandana ? 1 : 0, opt.ar || app.ar || ''].join(',');
  return art2Key(app || {});
}
const normPose = (p) => (p && p.startsWith('move') ? 'walk' + (p[4] || '0') : p || 'idle');
// lying flat straight up/down the screen reads as standing: drawn on the diagonal (the owner, 11-15)
const FLAT = new Set(['emfaceplant', 'emlie', 'emsleep', 'emrofl', 'empushups', 'downF', 'downB', 'deadF', 'deadS', 'dead']);
export const flatDir = (pose, dir8) => { const d = ((dir8 | 0) % 8 + 8) % 8; return (d & 3) === 0 && FLAT.has(pose) ? d + 1 : d; };
// (the staged polish pass, docs/characters/NOTES.md: '~' starts a polished sprite's key)
let PLM = null, PLON = false;
export const loadPolish = (url) => (PLM ? Promise.resolve() : import(url).then((m) => { PLM = m.POLISH; }));
export function usePolish(on) { PLON = !!on && !!PLM; setPolish(PLON ? PLM : null); }
// (the founder's Dead Baron look, drawn to his logo - art2/baron.js, the owner 12-21: loaded the first time he is to be
// drawn, and the polish pass runs it over his figure. baronIn: nothing more to wait for - a load that failed leaves him as he was)
let BRN = null, BRD = false;
export const loadBaron = (url) => (!PLM ? Promise.resolve() : BRN || (BRN = import(url).then((m) => { m.BARON.install(PLM, PED_POSES); PLM.baron = m.BARON; BRD = true; }, () => { BRD = true; })));
export const baronIn = () => !PLM || BRD;
// (his wings' beat and his flying are poses of his own: the pose and frame he is drawn in now - host.js _ped)
export const baronPose = (sky, pose, p, now, wpn, h) => (PLON && PLM.baron ? PLM.baron.pose(sky, pose, p, now, wpn, h) : null);
export const baronFx = (h, F) => PLM && PLM.baron && PLM.baron.trail(h, F);   // (his sparkles: host.js _particles)
// Blinking (the polish pass; the owner, 11-20: "natural ... not on a loop"): each person's own moments, from their id - time
// in slots of 0.9 s, a blink in about one slot in four at its own point in the slot (so 1 to 15 s apart, 3.7 on average),
// now and then a second one straight after. 1: the eyes are shut now; 2: they will be within the second (ask for the sprite).
const bh = (a, b) => { let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function blinkAt(id, now) {
  if (!PLON) return 0;
  const t = now / 0.9 + (id % 97) * 0.618, s0 = Math.floor(t);
  let r = 0;
  for (let s = s0 - 1; s <= s0 + 1; s++) {
    if (bh(id, s) > 0.24) continue;
    const dt = (t - s - bh(id, s + 7919) * 0.6) * 0.9;   // (seconds since this slot's blink began)
    if ((dt >= 0 && dt < 0.13) || (bh(id, s + 104729) < 0.15 && dt >= 0.3 && dt < 0.42)) return 1;
    if (dt < 0 && dt > -1) r = 2;
  }
  return r;
}
export const BLINKS = /^(idle|sit|sitx|sitlow|lean|phone)/;   // (the poses a blink shows in: standing and sitting still)
export function pedKey(app, pose, dir8, frame, weapon, opt = {}) {
  const pn = normPose(pose), n = PED_POSES[pn] || 1, k = weaponItem(weapon);
  return `${PLON ? '~' : ''}${appKey(app, opt)}|${pn}|${flatDir(pn, dir8)}|${(((frame | 0) % n) + n) % n}|${k || ''}${opt.bc && k === 'energyBlade' ? '|bc' + opt.bc : opt.wf && k ? '|wf' + opt.wf : ''}${opt.cut ? '|cut' + opt.cut : ''}${opt.bl ? '|bl' : ''}`;
}
// The plasma blade in another colour (the descriptor's bc): items.js draws it blue and glowing - the blade's pixels carry
// its glow [70, 150, 255], the white-hot core's [210, 235, 255] (people.js keeps an item pixel's glow as it is, and gives
// the outline round it the same glow, fainter) - so those pixels take the new colour, each as bright as it was. (Here, not
// in items.js: a change there would throw away every browser's baked chunks - tools/stamp-version.mjs ART_SKIP.)
const BLADE_E = 70 << 16 | 150 << 8 | 255, CORE_E = 210 << 16 | 235 << 8 | 255;
const lum = (r, g, b) => r * 0.3 + g * 0.59 + b * 0.11, BLADE_L = lum(60, 134, 255), CORE_L = lum(216, 236, 255);
function recolorBlade(G, bc) {
  const B = bladeColor(bc), cols = [hexRgb(B.c), hexRgb(B.core)], col = G.col, emi = G.emi;
  const glows = [cols[0].map((v) => v + (255 - v) * 0.12), cols[1]];
  for (let o = 0; o < col.length; o += 4) {
    if (!emi[o + 3]) continue;
    const e = emi[o] << 16 | emi[o + 1] << 8 | emi[o + 2], core = e === CORE_E ? 1 : 0;
    if (!core && e !== BLADE_E) continue;
    const T = cols[core], E = glows[core], t = lum(col[o], col[o + 1], col[o + 2]) / (core ? CORE_L : BLADE_L), w = Math.min(1, Math.max(0, t - 1));
    for (let c = 0; c < 3; c++) { col[o + c] = T[c] * Math.min(t, 1) + (255 - T[c]) * w; emi[o + c] = E[c]; }
  }
  return G;
}
// Where the canopy goes over someone holding an open umbrella (people.js 'umbrella': the right hand in front of the
// shoulder, the shaft straight up) at sprite heading dir8: out = [dx, dy, z], world px from the feet - the shaft's top
// in the figure's own (35 degree) projection, z its height; k < 1: that far out toward the shaft from over their head
// (the canopy's middle: it hangs over them, round the shaft's top - game/liveart.js umbrellaShape, task #433).
const UMB_CA = Math.cos(35 * Math.PI / 180), UMB_SA = Math.sin(35 * Math.PI / 180);
export function umbrellaTop(dir8, out = [0, 0, 0], k = 1) {
  const th = Math.PI / 2 + (dir8 | 0) * Math.PI / 4, s = Math.sin(th), c = Math.cos(th), [hx, hy] = UMBRELLA_HAND;
  const X = -s * hx + c * hy, Y = c * hx + s * hy, top = (UMBRELLA_HAND[2] + UMBRELLA_LEN) * UMB_CA;
  out[0] = X * k; out[1] = Y * k * UMB_SA - 2; out[2] = top;
  return out;
}
let LK = null;
export const useLooks = (m) => { LK = m; };
export function pedSprite(app, pose, dir8, frame, weapon, opt = {}) {
  const A = isServer(app) ? adaptApp(app, opt.ar || app.ar, opt) : app || {};
  const d = (8 - flatDir(normPose(pose), dir8)) % 8;
  const k = weaponItem(weapon);
  const draw = () => person(PLON && PLM.baron && A.founder ? PLM.baron.app(A, normPose(pose), frame | 0) : A, d, normPose(pose), frame | 0, k ? { held: k, tight: true, blink: opt.bl } : { tight: true, blink: opt.bl });
  const G = LK && opt.wf && k ? LK.arm(ITEMS, k, opt.wf, draw) : draw();   // (a Master's finish on what they hold: art2/looks.js)
  if (opt.bc && k === 'energyBlade') recolorBlade(G, opt.bc);
  return opt.cut ? cutGBuf(G, opt.cut, 7) : G;   // (cut in two by the plasma blade: one half, a little apart from the other, the edge seared)
}

// Sitting a while (a park bench; a cell's bench or toilet, sb 2: people.js 'sitx'): one way of sitting held 9-16 s, then
// another; now and then a breath or a glance - never the 2-frame sit's quick look up and down (the owner, 09:17: "just
// have you idling ... head in your hands or slouched or hunched over or looking up or looking bored"). A park bench
// leaves out the hunched-over and the head-in-the-hands ways.
const SIT_WAYS = [[0, 1, 4, 5], [0, 1, 2, 3, 4, 5]];
export function sitFrame(d, id, now) {
  const ways = SIT_WAYS[d && d.sb === 2 ? 1 : 0], span = 9 + (id % 8);
  const s = Math.floor((now + id * 3.7) / span), t = Math.floor((now + id * 1.3) / 2.2);
  return ways[((Math.imul(s + 1, 0x9e3779b1) >>> 7) + id) % ways.length] * 2 + ((Math.imul(t + 7, 0x85ebca6b) >>> 13) & 1);
}

// Sat at an activity's table (server activities.js gt 'sit': chess, the diners at a restaurant's tables, a picnic table):
// sat back most of the time and leaning in now and then - not the 2-frame sit's lean every step (the owner, 2026-10-17:
// "they just kind of lean back and forth at each other ... sitting at a table in a restaurant ... leaning back and forth
// repeatedly"). A chess player (d.cv: this game's clock * 2 + which side) thinks a long while, leans in to move a piece,
// sits back again - the two across the board in turn, a game's moves its own; a diner leans in to the plate for a bite
// every few seconds, each on their own time.
const CHESS_T = 22;   // s: a move each - one thinks while the other's turn runs
export function actSitFrame(d, id, now) {
  if (d && d.cv !== undefined && d.cv !== null) {
    const t = (((now + (d.cv >> 1) + ((d.cv & 1) ? CHESS_T / 2 : 0)) % CHESS_T) + CHESS_T) % CHESS_T;
    return t >= CHESS_T / 2 - 1.8 && t < CHESS_T / 2 ? 1 : 0;   // (the lean in: the last 1.8 s of a think)
  }
  const span = 6 + (id % 5), t = ((now + id * 2.3) % span + span) % span;
  return t < 1.3 ? 1 : 0;
}

// Bent over a pool table (gt 'cue': server activities.js, poolmatch.js): a slow practice stroke while the shot's lined up;
// the shot (e.cueAt, the page's clock when it came: client/poolview.js) the cue drawn back (2) and through (3), held
export function cueFrame(e, id) {
  const now = performance.now() / 1000, t = now - (e.cueAt ?? -9);
  if (t >= 0 && t < 0.15) return 2;
  if (t >= 0 && t < 0.75) return 3;
  return Math.floor(now * 1.6 + id * 0.37) % 3 === 1 ? 1 : 0;
}

// ---- the city's people (server personas.js): a persona's walk (the descriptor's gt) and prop (pp), a seat on a bench (sb)
const STRIDES = new Set(['hunch', 'strut', 'skate', 'blade', 'push']);
const PROP_CARRY = { cane: 'cane', trolley: 'trolley', cart: 'cart', leads: 'leads', guitar: 'guitar', call: 'call', phone: 'phone', board: 'board', surfboard: 'surfboard', map: 'map', paper: 'paper', stretcher: 'stretcher', stretcherPt: 'stretcherPt' , easel: 'easel', cooler: 'cooler', dice: 'dice', chess: 'chess', sponge: 'sponge', crate: 'crate', rifle: 'rifle', fence: 'fence', cueup: 'cueup', hail: 'hail', sax: 'sax', violin: 'violin', drums: 'drums', statue: 'statue' , binoculars: 'binoculars', poles: 'poles', radio: 'radio', basket: 'basket', kayak: 'kayak', tripod: 'tripod', tackle: 'tackle', campstove: 'campstove', climbkit: 'climbkit', rope: 'rope', broom: 'broom', letters: 'letters' };   // (easel, cooler, chess: people at their activities - server activities.js)   // (stretcher: the paramedics', ems.js)
// people at their activities (server activities.js): sat at a chess board (on a bench's height), on a picnic blanket
const ACT_POSES = { sit: 'sit', sitlow: 'sitlow', kneel: 'kneel', cue: 'cue', pushup: 'pushup', situp: 'situp' };   // (pushup, situp: working out - server workout.js)   // (cue: bent over the pool table, part 2)
// the same look with the prop in hand (keyed apart: art2Key)
export function withProp(A, pp) { return PROP_CARRY[pp] ? { ...A, pp, carry: PROP_CARRY[pp] } : A; }
// the pose a persona walks or stands in, for the pose the game picked (running for their life: the plain run)
export function personaPose(d, pose) {
  if (d.sb && pose === 'idle') return 'sitx';
  const g = d.gt;
  if (!g) return pose;
  if (g === 'dance' && d.dm !== undefined && pose === 'idle') return DANCE_POSE[d.dm] || g;   // (a move: dancing, task #394)
  // (11-25: the poses are asked for until THIS module has them - EM - not until the table is filled: the emote wheel's
  // portraits load poses.js on their own (client/portrait.js), which filled EMOTE_FPS and so stopped the load here; with
  // no EM every emote stood on its first frame - a faceplant only leaned, lying down and sleeping never lay down.)
  if (g === 'emote') { if (d.em && !EM) loadPoses(); return pose === 'idle' && EM && EMOTE_FPS['em' + d.em] ? 'em' + d.em : pose; }   // (an emote on the body: server emote.js)
  if (g === 'dance' || g === 'lean' || g === 'statue' || g === 'statuebow') return pose === 'idle' ? g : pose;   // (statue: a living statue on its crate - personas.js BUSKS)
  if (ACT_POSES[g]) return pose === 'idle' ? ACT_POSES[g] : pose;   // (at an activity, held while they stay: server activities.js)
  if (pose === 'walk0' || pose === 'walk1' || ((g === 'skate' || g === 'blade') && pose.startsWith('walk'))) return g;
  return pose;
}
