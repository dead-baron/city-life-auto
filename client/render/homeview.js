// Inside your home (H62; server/systems/homeinside.js walks you round, shared/homelayout.js has the plans): the rooms
// drawn on a canvas of their own instead of the city (main.js draws no city while S.homeIn) - with art v2 in the game's
// 3/4 view, the walls standing, the furniture voxel models and you as in the street (render/homeart2.js, H64); in the
// classic view the plan's flat sprites with the walls raised - the camera at the street's scale, framing the inside,
// you walking round it (predicted from your own inputs, as out in the street, so it answers at once), the thing in
// reach outlined, your cars in the garage, the windows showing the time of day, the night passing while you sleep.
// Loaded when you first go in (main.js 'home' message) - nothing of it is in the page until then.
import { layout, stepInside, useAt, TILE_IN, CAR_IN, JAY_CAB, VR_CAB } from '../../shared/homelayout.js';
import { decorate, targetOf, canPlace, pieceAt, PIECES } from '../../shared/homedecor.js';
import { HOME_IN } from '../../shared/rules.js';
import { TICK_HZ } from '../../shared/constants.js';
import { PAINTS, VEHICLES } from '../../shared/vehicles.js';
import { pedSprite, PED_BOX } from './sprites.js';
import { decodeLook, lookToApp } from '../../shared/lookcore.js';
import { sfx } from '../audio.js';
import * as burgview from './burgview.js';   // (somebody else's house in the night: server/systems/burglary.js)
import * as towerview from './towerview.js';   // (the tower job's floors: what the guards see, the beams, the prize - server/systems/tower.js)

const DT = 1 / TICK_HZ;
const looks = new Map();   // a friend's look by name (sent now and then)
const seen = new Map();    // a friend's last two spots by name: drawn between them (the server's 20 a second)
const appOf = (a) => { if (a && a.lk && a.t === undefined) { const L = decodeLook(a.lk); return L ? lookToApp(L, a.lk) : {}; } return a || {}; };
let cv = null, g = null, S = null, st = null, raf = 0, app = null, bake = null;
// art v2 (H64): render/homeart2.js - the rooms in the game's 3/4 view, the furniture as voxel models, you as in the
// street - loaded the first time you go in with art v2 on (its imports are the renderer's own, in the page by then)
let artMod = null, artP = null, art = null;
const raw = new Map();     // a friend's look as the server sends it (art v2's people adapt it themselves)
const folkLooks = new Map();   // (a bathhouse's bathers' and attendant's looks, by key: server/systems/bathhouse.js sendExtra)
// the street camera's scale (main.js baseZoom): CSS px per world px - you're your usual size in here
function streetZoom() {
  const long = Math.max(innerWidth, innerHeight), viewH = 660 * (1 + 0.3 * Math.max(0, Math.min(1, (long - 960) / 960)));
  return long / (viewH * 16 / 9) * ((S && S.camScale) || 1);
}

// the palettes by how well the place is furnished (0 a shack .. 3 a mansion)
const PAL = [
  { wood: ['#8a6a48', '#7f6142'], carpet: ['#6f6a5e', '#676256'], tile: ['#b9b6a8', '#aeab9c'], wall: '#4a4440', top: '#6a625a', cloth: '#5a7a5a', accent: '#a0583a', fab: '#6a6458', face: '#9a7a56' },
  { wood: ['#9a7350', '#8f6a48'], carpet: ['#7a5e52', '#71564a'], tile: ['#d2d0c4', '#c6c4b6'], wall: '#3e3a44', top: '#625c6a', cloth: '#3e6a8a', accent: '#c8873a', fab: '#5a6a7a', face: '#c8b48e' },
  { wood: ['#a87c52', '#9c724a'], carpet: ['#8a4a40', '#80443a'], tile: ['#e2e0d6', '#d6d4c8'], wall: '#36323a', top: '#5c5462', cloth: '#7a3a3a', accent: '#d9a84a', fab: '#3a5a4a', face: '#9ab08e' },
  { wood: ['#c8b89a', '#bfae8e'], carpet: ['#4a3a6a', '#443462'], tile: ['#f0eee8', '#e6e3da'], wall: '#2a2a30', top: '#5a5662', cloth: '#7a1d24', accent: '#f2c21b', fab: '#26303e', face: '#6a2e36' },
];

export function onMsg(state, m) {
  S = state;
  if (m.pre) { loadArt(); return; }   // (at your door: loaded ahead of going in - art v2's drawing too)
  if (m.off) { hide(); return; }
  if (m.bell) { ding(); return; }   // (H71: someone at your door rings the doorbell - heard inside)
  if (!st || st.id !== m.id || m.plan !== (st && st.plan)) st = { id: m.id, cars: [], name: '', garage: 0, sleepS: HOME_IN.sleepS, wakeH: HOME_IN.wakeH };
  Object.assign(st, m);
  st.pet = m.pet || null;   // (H71: your pet - its name, look and bed come now and then, where it is every time)
  st.suit = m.suit || null; st.folk = m.folk || null; st.tw = m.tw || null; st.bg = m.bg || null;   // (a bathhouse: your bathing suit, the bathers going through the routine)
  if (m.looks) for (const k in m.looks) folkLooks.set(k, m.looks[k]);
  if (m.pet && m.pet.art) st.petI = { n: m.pet.n, art: m.pet.art, bx: m.pet.bx, by: m.pet.by };
  if (!m.pet) st.petI = null;
  st.at = performance.now();
  const t = performance.now();
  for (const o of m.others || []) {
    if (o.app) { looks.set(o.n, appOf(o.app)); raw.set(o.n, o.app); }
    const q = seen.get(o.n), k = q ? Math.min(1, (t - q.t) / 50) : 1;
    seen.set(o.n, { x0: q ? q.x0 + (q.x1 - q.x0) * k : o.x, y0: q ? q.y0 + (q.y1 - q.y0) * k : o.y, x1: o.x, y1: o.y, t });
  }
  if (m.sleep && !st.sleepT0) { st.sleepT0 = performance.now(); st.sleepMin0 = m.min; }
  if (!m.sleep) st.sleepT0 = 0;
  const e = S.ents.get(S.myPedId);
  if (e && e.d && e.d.app) app = e.d.app;   // (your look - from the moment before you went in, while you're out of sight)
  show();
}

function show() {
  if (!cv) {
    cv = document.createElement('canvas');
    cv.id = 'home-cv';
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:pixelated;background:#07080b';
    const game = document.getElementById('game'), hud = document.getElementById('hud');
    game.insertBefore(cv, hud);
    g = cv.getContext('2d');
  }
  cv.style.display = '';
  if (!raf) raf = requestAnimationFrame(frame);
  // (H64) the city isn't drawn under the inside (main.js render: a phone's frame rate); no district card in here, and
  // the touch slots hold only ACT and the items (shared/controls.js TOUCH_STATES.home)
  S.homeIn = true;
  if (!document.getElementById('home-css')) {
    const css = document.createElement('style'); css.id = 'home-css';
    css.textContent = 'body.home-in #district{display:none!important}';
    document.head.appendChild(css);
  }
  document.body.classList.add('home-in');
  loadArt();
}
function loadArt() {
  if (S && S.art2 && !artMod && !artP) artP = import('./homeart2.js').then((m) => { artMod = m; }).catch((e) => console.warn('[home art]', e)).finally(() => { artP = null; });
}
function hide() {
  st = null;
  if (cv) cv.style.display = 'none';
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  if (S) S.homeIn = false;
  document.body.classList.remove('home-in');
  art = null;   // (its buffers - a few MB - let go: made again, a little a frame, the next time you're in)
}
export const inside = () => !!st;
// (H71) the doorbell: ding... dong
function ding() {
  sfx('doorbell', 1, { f: 1320 });
  setTimeout(() => sfx('doorbell', 1, { f: 990 }), 380);
}

// where you are: the server's spot, your inputs it hasn't seen yet replayed on it (the same steps it takes), between the
// last two steps by the time since
function predicted(L) {
  const s = { x: st.x, y: st.y, a: st.a, nc: (st.cars || []).length, pass: !!st.pass }, prev = { ...s };   // (nc: the parked cars are solid; pass: through a bathhouse's curtains)
  let mv = !!st.mv;
  if (!st.sleep && !st.shower && S.pending) {
    let sat = !!st.seat;   // (sat down: a nudge of the stick keeps you there, as the server has it - homeinside.js step)
    for (const q of S.pending) {
      if (q.seq <= st.ack) continue;
      if (sat) { if (Math.hypot(q.mx || 0, q.my || 0) < 0.4) continue; sat = false; }
      prev.x = s.x; prev.y = s.y; prev.a = s.a;
      mv = stepInside(L, s, q.mx || 0, q.my || 0, DT, HOME_IN.walk) || mv;
    }
  }
  const k = Math.min(1, (S.acc || 0) / DT);
  return { x: prev.x + (s.x - prev.x) * k, y: prev.y + (s.y - prev.y) * k, a: s.a, mv };
}

function frame(now) {
  raf = 0;
  if (!st || !cv) return;
  raf = requestAnimationFrame(frame);
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const L = decorate(layout(st.plan, st.tier), st.decor);   // (H67: your things placed, the paint, the floors)
  const v2 = !!S.art2 && !!artMod;
  const me = predicted(L);
  // the camera: the street's scale (you're your usual size), the whole place framed when it fits, else following you
  const k = streetZoom() * dpr, top = v2 ? artMod.HF - TILE_IN : 16;
  const vw = W / k, vh = H / k;
  const cx = L.w + 40 <= vw ? L.w / 2 : Math.max(vw / 2 - 20, Math.min(L.w - vw / 2 + 20, me.x));
  const cy = L.h + top + 60 <= vh ? (L.h - top) / 2 + 8 : Math.max(vh / 2 - top - 30, Math.min(L.h - vh / 2 + 40, me.y));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#07080b'; g.fillRect(0, 0, W, H);
  g.setTransform(k, 0, 0, k, Math.round(W / 2 - cx * k), Math.round(H / 2 - cy * k));
  g.imageSmoothingEnabled = false;
  const u = !st.sleep && !st.shower ? useAt(L, me.x, me.y, HOME_IN.reach) : null;
  if (!(v2 && drawArt(L, me, u, now))) {   // (the classic drawing while art v2's is still being made)
    if (!bake || bake.L !== L) bake = { L, cv: bakeRooms(L) };
    g.drawImage(bake.cv, -16, -24, L.w + 32, L.h + 40);
    windows(L, now);
    cars(L);
    petV1(now);
    if (u) {   // the thing in reach: outlined in a soft cyan glow (H77, the HO6 concept)
      g.save(); g.shadowColor = 'rgba(120,236,255,.9)'; g.shadowBlur = 6;
      g.strokeStyle = `rgba(150,240,255,${0.6 + 0.3 * Math.sin(now / 220)})`; g.lineWidth = 2;
      g.strokeRect(u.x + 1, u.y + 1, u.w - 2, u.h - 2); g.restore();
    }
    if (L.tower) towerview.under(g, L, st, now, folkAt);
  if (st.bg) burgview.under(g, L, st, now, folkAt);
    for (const o of st.others || []) friend(L, o, now);
    if (st.folk) folkV1(now);
    you(L, me, now);
    nightV1(L);
    fireFx(L, now);
    if (L.bath) bathFx(L, now);
    if (L.tower) towerview.over(g, L, st, now, me, folkAt);
  if (st.bg) burgview.over(g, L, st, now, me, folkAt);
  }
  if (st.doors && !(v2 && art && art.ready)) lobbyMarks(L, false, now);   // (H71: a lobby's door numbers, yours lit - art v2 draws them with the back wall, under the people)
  if (st.edit) editMarks(L, me, now);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (L.tower) towerview.screen(g, W, H, st, now);
  if (st.bg) burgview.screen(g, W, H, st, now);
  hudText(W, H, dpr, now);
}

// ---- art v2: the rooms in the game's 3/4 view (render/homeart2.js), everything standing sorted by where it stands -----
const dir8Of = (a) => ((Math.round(a / (Math.PI / 4)) % 8) + 8 + 6) % 8;   // (v1 order: 0 S, 2 W, 4 N, 6 E)
function drawArt(L, me, u, now) {
  const ap = Math.max(1, Math.min(2, (S.art2 && S.art2.E && S.art2.E.ap) || 2));
  // (H71) a change of decor: the new drawing made from the old one - the yard, the walls and the floor kept unless their
  // paint or floor changed, the furniture's models kept - while the old one stays on screen until it's ready
  if (!art || art.ap !== ap || (art.L !== L && !(art.next && art.next.L === L))) {
    const same = !!art && art.ap === ap && (art.L.base || art.L) === (L.base || L);
    const nx = new artMod.HomeArt(L, ap, same ? art : null, st.id);   // (st.id: the home's own scheme - homeart2.js schemeOf)
    if (same && art.ready) art.next = nx; else art = nx;
  }
  if (art.next) { const nx = art.next; nx.relight(daylight()); if (nx.work(6)) { art = nx; } }
  art.relight(daylight());
  if (!art.work(art.ready ? 4 : 10)) return false;   // (made and lit a little at a time: never a stall on the way in)
  const f = art.floor, yd = art.yard;
  g.drawImage(yd.cv, yd.x, yd.y, yd.G.w * ap, yd.G.h * ap);
  g.drawImage(f.cv, 0, 0, f.G.w * ap, f.G.h * ap);
  if (L.tower) towerview.under(g, L, st, now, folkAt);
  if (st.bg) burgview.under(g, L, st, now, folkAt);
  const list = [];
  const pt = st.pet, pi = st.petI;
  if (pt && pi) {   // (H71) your pet: its bed on the floor, and it - art v2's own dog or cat, as in the street
    petBedDraw(pi.bx, pi.by);
    const pd = petAt(pt), po = pt.po === 'happy' ? 'idle' : pt.po, hop = pt.po === 'happy' ? Math.abs(Math.sin(now / 110)) * 5 : 0;
    list.push({ b: pd.y, pet: { x: pd.x, y: pd.y - hop, po, d8: dir8Of(pt.a), fr: Math.floor(now / (po === 'run' ? 70 : pt.po === 'happy' ? 60 : 150)) } });
  }
  for (const it of art.items) list.push({ b: it.base, it });
  (st.cars || []).forEach((c, i) => { const s = art.car(c, i); if (s) list.push({ b: s.base, car: s }); });
  // you, and anyone in here with you: art v2's people, at the street's size
  const tubs = L.pieces.filter((p) => (L.bath ? 'u@$!_y' : '%').includes(p.ch));   // (a bathhouse's baths, rock pools, plunge - and what you sit in: the sauna, the heated floor; a home's hot tub: homeups.js)
  const tubAt = (x, y, wet = true) => tubs.find((p) => (!wet || !'!_y'.includes(p.ch)) && x >= p.x - 4 && x < p.x + p.w + 4 && y >= p.y - 4 && y < p.y + p.h);
  const person = (look, x, y, a, mv, sl, sh, nm, si, sk) => {
    let pose = mv ? 'move1' : 'idle', fr = mv ? Math.floor(now / 110) % 6 : 0, d8 = dir8Of(a), b = y;
    if (si) { x = si[0]; y = si[1]; d8 = dir8Of(si[2]); pose = 'sit'; fr = 0; b = y + TILE_IN / 2 + 1; const q = L.bath && tubAt(x, y, false); if (q) b = Math.max(b, q.y + q.h + 0.5); }   // (sat on the couch, an armchair, the cinema's seats: in front of the seat's own base; in a bathhouse's sauna, on its heated floor: over it)
    const tub = sk ? tubAt(x, y) : null;
    if (tub) { pose = 'sit'; fr = 0; d8 = 0; b = tub.y + tub.h + 0.5; }   // (in a bathhouse's bath: drawn over the tub, the water over them - soak)
    if (Array.isArray(sh)) { x = sh[0]; y = sh[1] + 10; d8 = 4; pose = 'sit'; fr = 0; b = y + 4; }   // (on the stool at a bathhouse's wash station, facing its tiled wall)
    if (sl) { const bed = L.pieces.find((p) => p.ch === 'B'); if (bed) { x = bed.x + bed.w / 2 + (nm ? 14 : -6); y = bed.y + 26; b = bed.y + bed.h + 1; pose = 'down'; fr = 0; d8 = 4; } }
    if (sh && !Array.isArray(sh)) { const s2 = L.pieces.find((p) => p.ch === 'H'); if (s2) { x = s2.x + s2.w / 2; y = s2.y + s2.h / 2 + 4; b = s2.y + s2.h - 1; d8 = 0; } }
    const wade = !tub && !si && !sh && !sl && L.bath && tubs.some((q) => 'u@$'.includes(q.ch) && x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);   // (wading round the water: up to the waist - shared/homelayout.js WADE)
    list.push({ b, p: { look, x, y, pose, fr, d8, nm, sk: !!tub || wade, wade, sh: !!sh } });
  };
  for (const o of st.others || []) {
    const q = seen.get(o.n), kk = q ? Math.min(1, (performance.now() - q.t) / 50) : 1;
    const ok = o.sk === 1 && o.si;   // (2: sat in the steam, the sauna, on the heated floor - as on a bench)
    person(raw.get(o.n) || {}, ok ? o.si[0] : q ? q.x0 + (q.x1 - q.x0) * kk : o.x, ok ? o.si[1] : q ? q.y0 + (q.y1 - q.y0) * kk : o.y, o.a, o.mv, o.sl, false, o.n, ok ? 0 : o.si, o.sk);
  }
  for (const f of st.folk || []) { const at = folkAt(f); person(folkLooks.get(f[5]) || {}, ...at, f[2], f[3], f[4] === 'bed', f[4] === 'shower' ? at : 0, null, f[4] === 'sit' ? [at[0], at[1], f[2]] : null, f[4] === 'soak'); }   // (a bathhouse's bathers: on the stool, in the water, sat in the sauna or on the heated floor)
  if (st.clerk && folkLooks.has('clerk')) person(folkLooks.get('clerk'), st.clerk[0], st.clerk[1], Math.PI / 2, false);   // (and its attendant behind the desk)
  const soakMe = st.soak === 1 && st.seat;
  person(st.suit || app || {}, soakMe ? st.seat[0] : me.x, soakMe ? st.seat[1] : me.y, me.a, me.mv, st.sleep, st.shower, null, soakMe ? 0 : st.seat, soakMe ? 1 : 0);
  if (st.doors) list.push({ b: TILE_IN + 0.5, marks: 1 }, { b: 2 * TILE_IN + 0.5, mailflag: 1 });   // (H71: the lobby's door plates on the back wall's face, in front of it, behind anyone standing there; new mail's envelope over the mailboxes)
  list.sort((a, b) => a.b - b.b);
  const pulse = 0.7 + 0.3 * Math.sin(now / 220);   // (never faint: the thing in reach always shows)
  for (const e of list) {
    if (e.it) {
      const it = e.it;
      g.drawImage(it.cv, it.x, it.y, it.G.w * ap, it.G.h * ap);
      if (u && it.piece === u && it.ol) { g.globalAlpha = pulse; g.drawImage(it.ol, it.x - ap, it.y - ap, it.ol.width * ap, it.ol.height * ap); g.globalAlpha = 1; }
    } else if (e.marks) lobbyMarks(L, true, now);
    else if (e.mailflag) mailFlag(L, true, now);
    else if (e.car) g.drawImage(e.car.cv, e.car.x, e.car.y, e.car.w, e.car.h);
    else if (e.pet) {
      let c = null;
      try { c = art.pet(pi.art, e.pet.po, e.pet.d8, e.pet.fr, e.pet.x, e.pet.y); } catch (err) { if (!art.petErr) { art.petErr = 1; console.warn('[home art] pet', err); } }
      if (c) { g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(e.pet.x, e.b, 8, 3, 0, 0, 6.28); g.fill(); g.drawImage(c.cv, Math.round(e.pet.x - c.ax), Math.round(e.pet.y - c.ay), c.w, c.h); }
    } else {
      const p = e.p;
      let c = null;
      try { c = art.person(p.look, p.pose, p.d8, p.fr, p.x, p.y); } catch (err) { if (!art.pedErr) { art.pedErr = 1; console.warn('[home art] person', err); } }
      if (!c) continue;
      if (p.pose !== 'down' && !st.shower && !p.sk) { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(p.x, p.y, 9, 4, 0, 0, 6.28); g.fill(); }
      if (p.sk) soakIn(c, p.x, p.y, now, p.wade ? WADE_D : 14);   // (up to the chest in the bath: the body under the surface tinted with the water, ripples round it)
      else g.drawImage(c.cv, Math.round(p.x - c.ax), Math.round(p.y - c.ay));
      if (p.sh) drops(p.x, p.y - 30, now);   // (under the shower)
      if (p.nm) {
        g.font = '700 9px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(p.nm, p.x + 1, p.y - c.ay - 3);
        g.fillStyle = '#bfe3ff'; g.fillText(p.nm, p.x, p.y - c.ay - 4);
      }
    }
  }
  if (u && u.use === 'door') { g.save(); g.shadowColor = 'rgba(120,236,255,.9)'; g.shadowBlur = 6; g.strokeStyle = `rgba(150,240,255,${pulse})`; g.lineWidth = 2; g.strokeRect(u.x + 1, u.y - 12, u.w - 2, 24); g.restore(); }
  if (st.shower) for (let k = 0; k < 6; k++) {   // steam off the shower
    const t = (now / 1300 + k / 6) % 1;
    puff(me.x - 8 + ((k * 7) % 16) + Math.sin(now / 500 + k) * 3, me.y - 34 - t * 30, 9 + t * 12, 0.3 * Math.sin(t * Math.PI));
  }
  tvGlow(L, now);
  fireFx(L, now);
  if (L.bath) bathFx(L, now);
  if (L.tower) towerview.over(g, L, st, now, me, folkAt);
  if (st.bg) burgview.over(g, L, st, now, me, folkAt);
  return true;
}
// the classic view after dark: the place dimmed, warm light round the lamps, the bed, the table and the kitchen
function nightV1(L) {
  const d = daylight();
  if (d > 0.85) return;
  const k = 1 - d;
  g.fillStyle = `rgba(8,12,36,${0.5 * k})`; g.fillRect(-16, -24, L.w + 32, L.h + 40);
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const p of L.pieces) {
    if (!'ABVTKHlbvMZ;,-'.includes(p.ch)) continue;   // (M, Z: a lobby's lights by the mailboxes and the stairs - H71; 12-16: a wall lamp, a chandelier, the tree's lights)
    const x = p.x + p.w / 2, y = p.y + p.h / 2, r = p.ch === 'A' || p.ch === 'l' ? 80 : p.ch === 'V' || p.ch === 'v' ? 50 : 64;
    const grd = g.createRadialGradient(x, y, 4, x, y, r);
    grd.addColorStop(0, p.ch === 'V' || p.ch === 'v' ? `rgba(90,130,255,${0.16 * k})` : `rgba(255,180,100,${0.2 * k})`); grd.addColorStop(1, 'rgba(255,180,100,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();
}
// the TV on (server homeinside.js tv): its light flickering on the room, the picture changing - the scene's colour now
// and then (stronger after dark, over the baked light); off, dark
const TV_HUES = [[110, 150, 255], [255, 190, 120], [140, 255, 170], [255, 120, 160], [220, 230, 255]];
function tvGlow(L, now) {
  if (!st.tv) return;
  const d = daylight(), k = 0.45 + 0.55 * (1 - d);
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const tv of L.pieces) {
    if (tv.ch !== 'V' && tv.ch !== 'v') continue;
    const x = tv.x + tv.w / 2, y = tv.y + tv.h / 2, r = tv.w > 2 * TILE_IN ? 120 : 80, cut = Math.floor(now / 1700 + tv.x) % TV_HUES.length, [cr, cg, cb] = TV_HUES[cut];
    const grd = g.createRadialGradient(x, y, 4, x, y, r);
    grd.addColorStop(0, `rgba(${cr},${cg},${cb},${(0.16 + 0.06 * Math.sin(now / 130) + 0.05 * Math.sin(now / 47)) * k})`); grd.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();
}

// (the home upgrades - server homeups.js) a fire lit in the fireplace: flames dancing in the firebox, sparks going up, a
// warm flickering glow over the room; the hot tub's steam
function fireFx(L, now) {
  const fire = st.fire && L.pieces.filter((q) => q.ch === 'p'), tubs = L.pieces.filter((q) => q.ch === '%');
  if (tubs.length) {
    for (const q of tubs) for (let k = 0; k < 5; k++) { const t = (now / 2400 + k / 5) % 1; puff(q.x + q.w * (0.2 + 0.15 * k) + Math.sin(now / 1100 + k) * (3 + t * 6), q.y + q.h / 2 - t * 34, 7 * (0.7 + t * 1.3), 0.3 * Math.sin(t * Math.PI)); }
  }
  if (!fire || !fire.length) return;
  for (const q of fire) {
    const side = q.face === 'e' || q.face === 'w', cx = q.x + q.w / 2, cy = q.y + q.h / 2 + (side ? 0 : 4);
    g.save(); g.globalCompositeOperation = 'lighter';
    const d = daylight(), r = 150 + 12 * Math.sin(now / 90), grd = g.createRadialGradient(cx, cy, 6, cx, cy, r);
    grd.addColorStop(0, `rgba(255,150,60,${0.28 + 0.2 * (1 - d) + 0.05 * Math.sin(now / 53)})`); grd.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = grd; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    for (let k = 0; k < 7; k++) {   // the flames: tongues of fire, each flickering on its own
      const f = Math.sin(now / (70 + k * 13) + k * 1.7), fx = cx + (k - 3) * (side ? 1.2 : 3.2), fh = 7 + 5 * (0.5 + 0.5 * f);
      g.fillStyle = k % 3 === 0 ? 'rgba(255,230,150,.9)' : k % 3 === 1 ? 'rgba(255,160,50,.85)' : 'rgba(230,80,30,.8)';
      g.beginPath(); g.moveTo(fx - 2.5, cy); g.quadraticCurveTo(fx + f * 2, cy - fh * 0.6, fx + f, cy - fh); g.quadraticCurveTo(fx + 1 + f, cy - fh * 0.5, fx + 2.5, cy); g.fill();
    }
    for (let k = 0; k < 3; k++) { const t = (now / 900 + k / 3) % 1; g.fillStyle = `rgba(255,200,110,${1 - t})`; g.fillRect(cx - 4 + k * 4 + Math.sin(now / 200 + k) * 2, cy - 10 - t * 22, 1.5, 1.5); }
    g.restore();
  }
}

// ---- a bathhouse (server/systems/bathhouse.js): the bathers, the water, the steam, the curtains -------------------------
const folkSeen = new Map();   // (each bather's last two spots: drawn between them, as a friend is)
function folkAt(f) {
  const t = performance.now(), q = folkSeen.get(f[5].split(':')[1]);
  if (!q || Math.hypot(q.x1 - f[0], q.y1 - f[1]) > 0.5) folkSeen.set(f[5].split(':')[1], { x0: q ? q.x0 + (q.x1 - q.x0) * Math.min(1, (t - q.t) / 50) : f[0], y0: q ? q.y0 + (q.y1 - q.y0) * Math.min(1, (t - q.t) / 50) : f[1], x1: f[0], y1: f[1], t });
  const r = folkSeen.get(f[5].split(':')[1]), k = Math.min(1, (t - r.t) / 50);
  if (folkSeen.size > 64) folkSeen.clear();
  return [r.x0 + (r.x1 - r.x0) * k, r.y0 + (r.y1 - r.y0) * k];
}
// in the bath (art v2's view): the figure drawn, then everything under the water line tinted with the bath's water - deep
// and blue-green at the bottom, clearer up by the surface - a bright rim where the water meets the body, and two
// ripples spreading out from them (no box: only the body's own pixels take the water)
const soakCv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const WADE_D = 12;   // (standing in the water: the surface at the waist)
function soakIn(c, x, y, now, depth = 14) {
  const w = c.cv.width, h = c.cv.height, X = Math.round(x - c.ax), Y = Math.round(y - c.ay), line = Math.round(c.ay - depth);   // (the surface: a sitting body's chest, a standing one's waist)
  if (!soakCv || line <= 0 || line >= h) { g.drawImage(c.cv, X, Y); return; }
  if (soakCv.width < w || soakCv.height < h) { soakCv.width = Math.max(soakCv.width, w); soakCv.height = Math.max(soakCv.height, h); }
  const q = soakCv.getContext('2d');
  q.clearRect(0, 0, w, h); q.globalCompositeOperation = 'source-over'; q.drawImage(c.cv, 0, 0);
  q.globalCompositeOperation = 'source-atop';
  const gr = q.createLinearGradient(0, line, 0, h);
  gr.addColorStop(0, 'rgba(120,200,220,.55)'); gr.addColorStop(0.35, 'rgba(70,150,180,.8)'); gr.addColorStop(1, 'rgba(40,110,140,.95)');
  q.fillStyle = gr; q.fillRect(0, line, w, h - line);
  q.fillStyle = 'rgba(225,248,255,.8)'; q.fillRect(0, line, w, 1);   // (the rim: the surface against the skin)
  q.globalCompositeOperation = 'destination-out';   // (deeper down the body fades into the water)
  const fd = q.createLinearGradient(0, line + 4, 0, h);
  fd.addColorStop(0, 'rgba(0,0,0,0)'); fd.addColorStop(1, 'rgba(0,0,0,.85)');
  q.fillStyle = fd; q.fillRect(0, line + 4, w, h - line - 4);
  q.globalCompositeOperation = 'source-over';
  g.drawImage(soakCv, 0, 0, w, h, X, Y, w, h);
  const sy = Y + line + 0.5;
  for (let k = 0; k < 2; k++) {   // ripples, spreading and fading
    const t = (now / 1600 + k / 2 + x * 0.001) % 1;
    g.strokeStyle = `rgba(220,246,255,${0.45 * (1 - t)})`; g.lineWidth = 1;
    g.beginPath(); g.ellipse(x, sy, 7 + t * 12, 2 + t * 3, 0, 0, 6.28); g.stroke();
  }
  if (Math.sin(now / 260 + x) > 0.85) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(Math.round(x - 6 + ((now / 90) % 12)), Math.round(sy - 1), 1, 1); }   // (a glint)
}
// a soft round of steam: one blurred disc drawn once, scaled and faded where it's wanted
let puffCv = null;
function puff(x, y, r, a) {
  if (a <= 0.01) return;
  if (!puffCv) {
    puffCv = document.createElement('canvas'); puffCv.width = puffCv.height = 32;
    const q = puffCv.getContext('2d'), gr = q.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(250,252,255,1)'); gr.addColorStop(0.45, 'rgba(240,247,252,.55)'); gr.addColorStop(1, 'rgba(240,247,252,0)');
    q.fillStyle = gr; q.fillRect(0, 0, 32, 32);
  }
  g.globalAlpha = a; g.drawImage(puffCv, x - r, y - r * 0.8, r * 2, r * 1.6); g.globalAlpha = 1;
}
// in the bath (the classic view): the water's surface over the lower half, a ripple round them
function water(x, y, now) {
  g.fillStyle = 'rgba(96,172,206,.88)'; g.fillRect(Math.round(x - 13), Math.round(y - 15), 26, 17);
  g.fillStyle = 'rgba(200,236,248,.7)'; g.fillRect(Math.round(x - 13), Math.round(y - 15), 26, 1);
  g.strokeStyle = `rgba(220,244,255,${0.35 + 0.2 * Math.sin(now / 300 + x)})`; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y - 12, 14 + Math.sin(now / 400) * 2, 4, 0, 0, 6.28); g.stroke();
}
function drops(x, y, now) {
  g.fillStyle = 'rgba(200,232,250,.75)';
  for (let k = 0; k < 9; k++) { const t = ((now / 380) + k / 9) % 1; g.fillRect(Math.round(x - 8 + ((k * 37) % 17)), Math.round(y + t * 30), 1, 3); }
}
// the steam off the bath and the hot stones, rising and fading; the curtains (noren) in the locker rooms' doorways - drawn
// aside for you once you've paid
function bathFx(L, now) {
  for (const P of L.pieces) {
    if (!'u@y!'.includes(P.ch) || (P.ch === 'u' && L.bath === 'spa')) continue;   // (the steam off the hot water, the stones, a sauna - not the spa's pool)
    // soft wisps: a low haze lying on the water, puffs rising off it in slow drifting columns, swelling and thinning out
    const hot = P.ch === 'y' || P.ch === '!', n = Math.max(5, Math.round(P.w / 22)), rr = hot ? 8 : 10;
    for (let k = 0; k < Math.max(2, Math.round(P.w / 60)); k++) puff(P.x + (k + 0.5) / Math.max(2, Math.round(P.w / 60)) * P.w + Math.sin(now / 1700 + k * 2) * 8, P.y + P.h * 0.55, 22, 0.16 + 0.05 * Math.sin(now / 1100 + k));
    for (let k = 0; k < n; k++) {
      const sp = 3000 + ((k * 431) % 1400), t = ((now / sp) + k / n) % 1, col = ((k * 97) % 100) / 100;
      const x = P.x + 6 + col * (P.w - 12) + Math.sin(now / 1300 + k * 1.7) * (4 + t * 10), y = P.y + P.h * 0.5 - t * (hot ? 56 : 48);
      puff(x, y, rr * (0.7 + t * 1.3), 0.34 * Math.sin(t * Math.PI) * (1 - t * 0.35));
    }
  }
  for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
    if (L.cell(tx, ty) !== 'X') continue;
    const x = tx * TILE_IN, y = ty * TILE_IN, open = !!st.pass, east = tx > L.cols / 2;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 2, y - 22, TILE_IN - 4, 3);
    for (let k = 0; k < 3; k++) {   // three panels of indigo cloth, the house's crest in white (pushed aside when you've paid)
      const px = x + 3 + k * 9 + (open ? (k - 1) * 3 : 0), sw = Math.sin(now / 700 + k) * (open ? 2 : 0.6);
      g.fillStyle = east ? '#a8323a' : '#2a4a7a'; g.fillRect(Math.round(px + sw), y - 20, 8, 26);
      g.fillStyle = 'rgba(255,255,255,.85)'; if (k === 1) { g.fillRect(Math.round(px + sw + 2), y - 12, 4, 4); }
    }
  }
}
function folkV1(now) {
  for (const f of st.folk) {
    const [x, y] = folkAt(f), soak = f[4] === 'soak';
    const spr = pedSprite(appOf(folkLooks.get(f[5])), f[3] ? 'move1' : 'idle', f[3] ? Math.floor(now / 110) % 4 : 0, 0);
    g.save(); g.translate(x, y); g.rotate(f[2]); g.drawImage(spr, -PED_BOX / 2, -PED_BOX / 2, PED_BOX, PED_BOX); g.restore();
    if (soak) water(x, y + 10, now); else if (f[4] === 'shower') drops(x, y - 16, now);
  }
  if (st.clerk && folkLooks.has('clerk')) { const spr = pedSprite(appOf(folkLooks.get('clerk')), 'idle', 0, 0); g.save(); g.translate(st.clerk[0], st.clerk[1]); g.rotate(Math.PI / 2); g.drawImage(spr, -PED_BOX / 2, -PED_BOX / 2, PED_BOX, PED_BOX); g.restore(); }
}

// ---- your pet at home (H71: server/systems/homeinside.js walks it) --------------------------------------------------
let petD = null;
function petAt(pt) {   // (eased toward where the server has it: 20 steps a second)
  if (!petD || Math.hypot(pt.x - petD.x, pt.y - petD.y) > 60) petD = { x: pt.x, y: pt.y };
  petD.x += (pt.x - petD.x) * 0.3; petD.y += (pt.y - petD.y) * 0.3;
  return petD;
}
// its bed: a round cushion in a padded ring, dimmed after dark
function petBedDraw(x, y) {
  const k = 0.55 + 0.45 * daylight();
  g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x + 1, y + 4, 17, 10, 0, 0, 6.28); g.fill();
  g.fillStyle = `rgb(${Math.round(150 * k)},${Math.round(70 * k)},${Math.round(58 * k)})`; g.beginPath(); g.ellipse(x, y + 2, 16, 10, 0, 0, 6.28); g.fill();
  g.fillStyle = `rgb(${Math.round(222 * k)},${Math.round(200 * k)},${Math.round(160 * k)})`; g.beginPath(); g.ellipse(x, y + 3, 11, 6, 0, 0, 6.28); g.fill();
}
// the classic view's pet: a little top-down dog or cat, its tail going
function petV1(now) {
  const pt = st.pet, pi = st.petI;
  if (!pt || !pi) return;
  petBedDraw(pi.bx, pi.by);
  const pd = petAt(pt), cat = /^cat/.test(pi.art), col = /golden|ginger/.test(pi.art) ? '#c8903e' : /black/.test(pi.art) ? '#2a2a2e' : /grey/.test(pi.art) ? '#8a8a90' : '#9a6a3a';
  const hop = pt.po === 'happy' ? Math.abs(Math.sin(now / 110)) * 3 : 0, wag = Math.sin(now / (pt.po === 'happy' ? 50 : 160)) * 0.6;
  g.save(); g.translate(pd.x, pd.y - hop); g.rotate(pt.a);
  g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(1, 2 + hop, 10, 6, 0, 0, 6.28); g.fill();
  g.fillStyle = col;
  g.beginPath(); g.ellipse(-1, 0, pt.po === 'lie' ? 8 : 9, cat ? 4 : 5, 0, 0, 6.28); g.fill();   // the body
  g.beginPath(); g.arc(8, 0, cat ? 3.5 : 4, 0, 6.28); g.fill();                                     // the head
  g.fillRect(cat ? 9 : 10, -4, 2, 2); g.fillRect(cat ? 9 : 10, 2, 2, 2);                         // the ears
  g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(-9, 0); g.lineTo(-9 - Math.cos(wag) * (cat ? 8 : 6), Math.sin(wag) * (cat ? 8 : 6)); g.stroke();   // the tail
  g.restore();
}

// ---- an apartment block's lobby (H71): each flat's number over its door; yours lit, someone in with a light under it,
// one for sale with its sign
function lobbyMarks(L, v2, now) {
  if (!L.doors || !L.doors.length) return;
  const ny = v2 ? -8 : 9;
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const d of L.doors) {
    const s = st.doors[d.n - 1] | 0, x = d.x;
    if (s === 2) {   // yours: the lamp over the door on, its light on the landing
      const grd = g.createRadialGradient(x, 26, 2, x, 26, 46);
      grd.addColorStop(0, `rgba(255,206,120,${0.42 + 0.05 * Math.sin(now / 400)})`); grd.addColorStop(1, 'rgba(255,206,120,0)');
      g.fillStyle = grd; g.fillRect(x - 46, -20, 92, 92);
      g.fillStyle = '#ffe0a0'; g.fillRect(x - 3, ny - 10, 6, 3);
    }
    if (s === 3) { g.fillStyle = 'rgba(255,214,140,.8)'; g.fillRect(x - 9, 31, 18, 2); }   // someone's in: light under the door
    g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(x - 7, ny - 5, 14, 10);
    g.font = 'bold 8px monospace'; g.fillStyle = s === 2 ? '#ffd27a' : '#e8e2d0'; g.fillText(String(d.n), x, ny + 0.5);
    if (s === 0) { g.fillStyle = '#b8382a'; g.fillRect(x - 11, 17, 22, 7); g.fillStyle = '#fff'; g.font = 'bold 5px monospace'; g.fillText('FOR SALE', x, 20.8); }
  }
  g.restore();
  if (!v2) mailFlag(L, false, now);
}
// new mail in your box: an envelope over the mailboxes, bobbing (art v2: drawn after them - homeview drawArt)
function mailFlag(L, v2, now) {
  const mb = st.mail > 0 && L.pieces.find((q) => q.use === 'mail');
  g.save();
  if (mb) {
    const x = mb.x + mb.w / 2, y = (v2 ? 2 : 28) + Math.sin(now / 300) * 1.5;
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x - 8, y - 4, 17, 11);
    g.fillStyle = '#f4f0e4'; g.fillRect(x - 7, y - 5, 15, 10);
    g.strokeStyle = '#8a8070'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 7, y - 5); g.lineTo(x + 0.5, y + 1); g.lineTo(x + 8, y - 5); g.stroke();
    g.fillStyle = '#d83a2a'; g.beginPath(); g.arc(x + 8, y - 5, 3, 0, 6.28); g.fill();
  }
  g.restore();
}

// ---- the rooms, baked once per plan --------------------------------------------------------------------------------
function bakeRooms(L) {
  const PX = 2, c = document.createElement('canvas');
  c.width = (L.w + 32) * PX; c.height = (L.h + 40) * PX;
  const b = c.getContext('2d');
  b.scale(PX, PX); b.translate(16, 24);
  const P = PAL[L.tier] || PAL[0], T = TILE_IN;
  const floorOf = (ch, Q = P) => (ch === 't' ? Q.tile : ch === 'c' ? Q.carpet : ch === 'g' ? ['#6c6d70', '#66676a'] : ch === ':' ? ['#8a8478', '#7a746a'] : Q.wood);
  // floors (under the furniture too: the floor next to it)
  for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
    let ch = L.cell(tx, ty);
    if (/[A-Z#=]/.test(ch)) { const n = [L.cell(tx - 1, ty), L.cell(tx + 1, ty), L.cell(tx, ty + 1), L.cell(tx, ty - 1)].find((q) => /[.ctg+]/.test(q)); if (!n || /[#=DRUE]/.test(ch)) continue; ch = n; }
    const lay = L.floorAt && L.floorAt(tx, ty);   // (H67: a new floor laid in the room)
    if (lay && ch !== '+') ch = lay[1];
    const f = lay ? floorOf.call(null, ch, PAL[lay[2]]) : floorOf(ch), x = tx * T, y = ty * T;
    if (ch === 't') { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { b.fillStyle = f[(i + j) & 1]; b.fillRect(x + i * 16, y + j * 16, 16, 16); } }
    else if (ch === 'g') { b.fillStyle = f[(tx + ty) & 1]; b.fillRect(x, y, T, T); b.fillStyle = 'rgba(0,0,0,.08)'; b.fillRect(x + ((tx * 7) % 20), y + ((ty * 11) % 22), 6, 4); }
    else { for (let j = 0; j < 4; j++) { b.fillStyle = f[(j + tx) & 1]; b.fillRect(x, y + j * 8, T, 8); } b.fillStyle = 'rgba(0,0,0,.12)'; b.fillRect(x + ((tx * 13 + ty * 5) % 24), y, 1, T); }
    if (ch === '+') { b.fillStyle = '#5a4630'; if (L.solid(tx, ty - 1)) b.fillRect(x + 13, y + 2, 6, T - 4); else b.fillRect(x + 2, y + 13, T - 4, 6); }   // (the threshold, along the wall it's in)
  }
  // (H77: the walls are thin lines - the rest of a wall tile is the floor of the room beside it)
  const flat = (tx, ty) => { let ch = L.cell(tx, ty); if (/[#=DRUE]/.test(ch) || tx < 0 || ty < 0 || tx >= L.cols || ty >= L.rows) return null; if (!/[.ctg+]/.test(ch)) ch = [L.cell(tx - 1, ty), L.cell(tx + 1, ty), L.cell(tx, ty + 1), L.cell(tx, ty - 1)].find((q) => /[.ctg]/.test(q)) || '.'; const lay = L.floorAt && L.floorAt(tx, ty); return (lay ? floorOf(lay[1], PAL[lay[2]]) : floorOf(ch === '+' ? '.' : ch))[0]; };
  for (const [i, wr] of L.walls.entries()) {
    if (!wr) continue;
    const tx = i % L.cols, ty = (i / L.cols) | 0, x = tx * T, y = ty * T, q = wr[0];
    const bx0 = Math.min(...wr.map((r) => r[0])), bx1 = Math.max(...wr.map((r) => r[2])), by0 = Math.min(...wr.map((r) => r[1])), by1 = Math.max(...wr.map((r) => r[3]));
    for (const [dx, dy, rx, ry, rw, rh] of [[-1, 0, 0, 0, bx0, T], [1, 0, bx1, 0, T - bx1, T], [0, -1, 0, 0, T, by0], [0, 1, 0, by1, T, T - by1]]) {
      const f = flat(tx + dx, ty + dy);
      if (f && rw > 0 && rh > 0) { b.fillStyle = f; b.fillRect(x + rx, y + ry, rw, rh); }
    }
    void q;
  }
  // the garage's bays: painted lines either side, an oil stain
  for (const bay of L.bays) {
    b.fillStyle = 'rgba(240,230,170,.55)'; b.fillRect(bay.x - 31, bay.y - 52, 2, 104); b.fillRect(bay.x + 29, bay.y - 52, 2, 104);
    b.fillStyle = 'rgba(0,0,0,.18)'; b.beginPath(); b.ellipse(bay.x + 4, bay.y + 8, 9, 6, 0.4, 0, 6.28); b.fill();
  }
  // a rug in the living room and the bedroom of a better place
  if (L.tier >= 1) for (const p of L.pieces) if (p.ch === 'C' || p.ch === 'B') {
    const r = p.ch === 'B' ? { x: p.x - 10, y: p.y + p.h - 18, w: p.w + 20, h: 30 } : p.w > p.h ? { x: p.x, y: p.y - 70, w: p.w + 30, h: 56 } : { x: p.x + p.w + 6, y: p.y, w: 70, h: p.h };
    b.fillStyle = P.cloth; b.fillRect(r.x, r.y, r.w, r.h);
    b.strokeStyle = P.accent; b.lineWidth = 2; b.strokeRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
  }
  // the furniture, its shadow
  for (const p of L.pieces) { b.fillStyle = 'rgba(0,0,0,.2)'; b.fillRect(p.x + 3, p.y + 4, p.w, p.h); piece(b, p, P, L); }
  // the walls standing up (H64; H77, the HO6 concept: thin dark lines with a lit top edge): each line's top raised by its
  // height, its face below where it ends going south (the outside along the front); the front door, the garage's door
  const wallish = (ch) => ch === '#' || ch === '=' || ch === 'D' || ch === 'R' || ch === 'U' || ch === 'E';   // (U a flat's door, E the lift: a lobby's - H71)
  const lobby = /^lobby/.test(L.key);
  for (const r of L.wallRects) {
    const { tx, ty, ch } = r, h = lobby && ty === 0 ? 16 : 6, last = ty === L.rows - 1;
    const ends = (r.y + r.h) % T !== 0 || !wallish(L.cell(tx, ty + 1)) || last;
    if (ends) {   // the face: the room's paint inside, the outside along the front, the door in it
      b.fillStyle = last ? (ch === 'R' ? '#9a9ca0' : ch === 'D' ? '#7a4a26' : '#7a6a5a') : (L.paintAt && L.paintAt(tx, ty)) || P.face; b.fillRect(r.x, r.y + r.h - h, r.w, h);
      if (ch === 'R') { b.fillStyle = '#7a7c80'; for (let j = 1; j < h; j += 2) b.fillRect(r.x, r.y + r.h - h + j, r.w, 1); }
      if (ch === 'D') { b.fillStyle = '#e0b040'; b.fillRect(r.x + r.w - 9, r.y + r.h - h + 2, 2, 2); }
      if (ch === 'U') { b.fillStyle = ['#6a5038', '#3e5a4a', '#7a3a2a', '#4a2a1c'][L.tier] || '#6a5038'; b.fillRect(r.x + 4, r.y + r.h - h + 1, r.w - 8, h - 1); b.fillStyle = '#e0b040'; b.fillRect(r.x + r.w - 9, r.y + r.h - h / 2, 2, 2); }   // (H71) a flat's door
      if (ch === 'E') { b.fillStyle = '#a8b0b8'; b.fillRect(r.x, r.y + r.h - h, r.w, h); }   // the lift
      b.fillStyle = 'rgba(0,0,0,.2)'; if (!last) b.fillRect(r.x, r.y + r.h, r.w, 4);
    }
    // the top: dark, its north edge lit; a window's glass, the door, the roller door
    const top = r.y - h;
    b.fillStyle = ch === '=' ? '#8ab8d8' : ch === 'D' ? '#6a3a20' : ch === 'R' ? '#8a8c90' : P.wall; b.fillRect(r.x, top, r.w, r.h);
    b.fillStyle = ch === '=' ? '#d8eef8' : P.top; b.fillRect(r.x, top, r.w, 2);
    if (r.h > r.w) { b.fillRect(r.x, top, 2, r.h); }
  }
  return c;
}

function piece(b, p, P, L) {
  const { x, y, w, h } = p;
  const box = (c, xx, yy, ww, hh) => { b.fillStyle = c; b.fillRect(xx, yy, ww, hh); };
  switch (p.ch) {
    case 'B': {   // the bed: the headboard against the wall above, pillows, the covers
      box('#5a3a22', x + 2, y + 2, w - 4, h - 4);
      box('#f2efe6', x + 5, y + 8, w - 10, h - 12);
      box('#ffffff', x + 7, y + 10, (w - 18) / 2, 12); box('#ffffff', x + w / 2 + 2, y + 10, (w - 18) / 2, 12);
      box(P.cloth, x + 5, y + 26, w - 10, h - 30);
      box('rgba(255,255,255,.18)', x + 5, y + 26, w - 10, 4);
      break;
    }
    case 'W': box('#6a4a2c', x + 2, y + 3, w - 4, h - 8); box('#5a3c22', x + w / 2 - 1, y + 4, 2, h - 10); box('#e0b040', x + w / 2 - 5, y + h / 2, 3, 6); box('#e0b040', x + w / 2 + 2, y + h / 2, 3, 6); break;
    case 'S': box('#5c636e', x + 4, y + 4, w - 8, h - 8); box('#7a828e', x + 6, y + 6, w - 12, 4); b.fillStyle = '#c8ccd2'; b.beginPath(); b.arc(x + w / 2, y + h / 2 + 2, 5, 0, 6.28); b.fill(); box('#2a2e36', x + w / 2 - 1, y + h / 2 - 2, 2, 5); break;
    case 'F': box('#e8ecef', x + 4, y + 2, w - 8, h - 6); box('#c4cad0', x + 4, y + h * 0.42, w - 8, 2); box('#8a9096', x + w - 10, y + 6, 2, 8); box('#8a9096', x + w - 10, y + h * 0.5, 2, 8); break;
    case 'H': {   // the shower: its tray, the glass, the head
      box('#dfe8ee', x + 2, y + 2, w - 4, h - 4);
      b.strokeStyle = '#9cc4dc'; b.lineWidth = 1; for (let k = 6; k < w - 4; k += 6) { b.beginPath(); b.moveTo(x + k, y + 4); b.lineTo(x + k, y + h - 4); b.stroke(); }
      box('rgba(160,210,240,.45)', x + 2, y + h - 6, w - 4, 4);
      box('#a8b0b8', x + w / 2 - 3, y + 4, 6, 4);
      b.fillStyle = '#7a8a96'; b.beginPath(); b.arc(x + w / 2, y + h / 2 + 4, 2.5, 0, 6.28); b.fill();
      break;
    }
    case 'A': box('#6a4a2c', x + 3, y + 8, w - 6, h - 14); box('#c8a050', x + 8, y + 12, 8, 5); b.fillStyle = '#f2e0a0'; b.beginPath(); b.arc(x + w - 9, y + 13, 4, 0, 6.28); b.fill(); break;   // keys in a dish, a lamp
    case 'Y': box('#5a4630', x + 4, y + 4, w - 8, h - 14); for (let k = 0; k < 3; k++) { box('#c8ccd2', x + 8 + k * 6, y + 8, 2, 6); box(PAINTS[(k * 3) % PAINTS.length], x + 7 + k * 6, y + 14, 4, 3); } break;
    case 'K': {   // the kitchen counter: the worktop, a hob or a sink along it
      box('#cfc8b8', x, y + 2, w, h - 6); box('#5a5450', x, y + h - 6, w, 3);
      for (let i = 0; i < p.tw; i++) {
        const xx = x + i * TILE_IN;
        if (i === 0) { b.strokeStyle = '#3a3a3e'; b.lineWidth = 2; for (const [dx, dy] of [[9, 9], [22, 9], [9, 20], [22, 20]]) { b.beginPath(); b.arc(xx + dx, y + dy, 4, 0, 6.28); b.stroke(); } }
        else if (i === 1) { box('#9aa4ac', xx + 6, y + 7, 20, 14); box('#7a848c', xx + 8, y + 9, 16, 10); }
        else box('#b8b0a0', xx + 4, y + 8, 10, 8);
      }
      break;
    }
    case 'T': box('#7a5432', x + 4, y + 4, w - 8, h - 8); box('rgba(255,255,255,.08)', x + 4, y + 4, w - 8, 3); for (const [dx, dy] of [[-2, 8], [w - 6, 8], [-2, h - 16], [w - 6, h - 16]]) box('#4a3220', x + dx, y + dy, 8, 8); box('#f2efe6', x + w / 2 - 5, y + h / 2 - 5, 10, 10); break;
    case 'C': { const ver = h > w; box(P.fab, x + 2, y + 2, w - 4, h - 4); for (let k = 0; k < Math.max(p.tw, p.th); k++) box('rgba(255,255,255,.1)', ver ? x + 10 : x + 4 + k * TILE_IN, ver ? y + 4 + k * TILE_IN : y + 10, ver ? w - 14 : TILE_IN - 8, ver ? TILE_IN - 8 : h - 14); box('rgba(0,0,0,.25)', x + 2, y + 2, ver ? 7 : w - 4, ver ? h - 4 : 7); break; }
    case 'V': box('#2a2a2e', x + 3, y + 10, w - 6, h - 16); box('#141418', x + 5, y + 4, w - 10, 6); break;
    case 'L': box('#eef0f2', x + 9, y + 3, 14, 8); b.fillStyle = '#eef0f2'; b.beginPath(); b.ellipse(x + 16, y + 20, 8, 10, 0, 0, 6.28); b.fill(); b.fillStyle = '#c8d4dc'; b.beginPath(); b.ellipse(x + 16, y + 21, 4, 6, 0, 0, 6.28); b.fill(); break;
    case 'N': box('#d8dcdf', x + 5, y + 3, w - 10, h - 12); b.fillStyle = '#b8c4cc'; b.beginPath(); b.ellipse(x + w / 2, y + 12, 8, 6, 0, 0, 6.28); b.fill(); box('#a8b0b8', x + w / 2 - 1, y + 3, 2, 5); break;
    case 'O': box(P.cloth, x + 4, y + 4, w - 8, h - 8); box('rgba(0,0,0,.25)', x + 4, y + 4, w - 8, 7); break;
    case 'Q': box('#5a3c22', x + 2, y + 2, w - 4, h - 4); for (let k = 0; k < 6; k++) box(['#8a2a2a', '#2a5a8a', '#c8a050', '#3a6a3a', '#6a3a7a', '#d0d0c0'][k], x + 4 + k * 4, y + 5, 3, h - 10); break;
    case 'P': box('#7a4a2a', x + 10, y + 16, 12, 12); b.fillStyle = '#2f7a2a'; b.beginPath(); b.arc(x + 16, y + 14, 10, 0, 6.28); b.fill(); b.fillStyle = '#4a9a3a'; b.beginPath(); b.arc(x + 13, y + 11, 5, 0, 6.28); b.fill(); break;
    // (H67) the shop's pieces: a bedside table, a floor lamp, a TV and a painting on the wall, a rug, a washer, a workbench
    case 'b': box('#6a4a2c', x + 6, y + 8, w - 12, h - 14); box('#c8a050', x + w / 2 - 1, y + h - 9, 3, 2); b.fillStyle = '#f2e0a0'; b.beginPath(); b.arc(x + 12, y + 13, 4, 0, 6.28); b.fill(); break;
    case 'l': b.fillStyle = '#3a3a40'; b.beginPath(); b.arc(x + 16, y + 20, 5, 0, 6.28); b.fill(); b.fillStyle = '#f2dca0'; b.beginPath(); b.arc(x + 16, y + 14, 8, 0, 6.28); b.fill(); box('rgba(0,0,0,.15)', x + 8, y + 14, 16, 2); break;
    case 'v': case 'a': {   // hung on the wall behind it
      const r = p.r || 0, ww = r & 1 ? 5 : w - 6, hh = r & 1 ? h - 6 : 5, xx = r === 1 ? x + w - 6 : r === 3 ? x + 1 : x + 3, yy = r === 0 ? y + 1 : y + 3;
      box(p.ch === 'v' ? '#18181e' : '#c8a050', xx, yy, ww, hh);
      box(p.ch === 'v' ? '#2a4a6a' : ['#7ab0d8', '#e8a060', '#5a8a4a'][(p.tx + p.ty) % 3], xx + 1, yy + 1, ww - 2, hh - 2);
      break;
    }
    case 'r': box(P.cloth, x + 3, y + 3, w - 6, h - 6); b.strokeStyle = P.accent; b.lineWidth = 2; b.strokeRect(x + 7, y + 7, w - 14, h - 14); break;
    case 'w': box('#eceae4', x + 4, y + 4, w - 8, h - 8); b.fillStyle = '#5a7a8a'; b.beginPath(); b.arc(x + 16, y + 18, 7, 0, 6.28); b.fill(); box('#3a3e46', x + 8, y + 6, 6, 2); break;
    case 'd': box('#5a3c22', x + 4, y + 10, w - 8, h - 14); box('#22222a', x + 6, y + 4, w - 12, 12); b.fillStyle = '#0e0e12'; b.beginPath(); b.arc(x + w / 2 - 2, y + 10, 5, 0, 6.28); b.fill(); box('#c83a2a', x + w / 2 - 3, y + 9, 2, 2); box('#c8ccd2', x + w - 10, y + 6, 2, 7); break;   // a record player on its cabinet
    case 'q': for (let k = 0; k < 2; k++) { box(k ? '#2f6ab0' : '#a8743c', x + 3 + k * 13, y + 8, 12, h - 12); for (let j = 0; j < 4; j++) box(['#c83a2a', '#e8c040', '#2a2a30', '#5aa0d0'][(j + k) % 4], x + 4 + k * 13 + j * 3, y + 6, 2, 8); } break;   // two crates of records
    case '^': {   // (the home upgrades - homeups.js) the stairs between the floors: a flight up, a railed stairwell down, or both
      const k = L.stairsKind || 'u', up = k !== 'd' && k !== 'down', down = k === 'd' || k === 'down' || k === 'ud', ux = k === 'ud' ? x + w / 2 : x;
      if (down) { const x1 = k === 'ud' ? x + w / 2 - 2 : x + w - 4; box('#141416', x + 3, y + 3, x1 - x - 3, h - 6); for (let i = 0; i < 4; i++) box(['#5a5650', '#4a4640', '#3a3632', '#2a2622'][i], x + 4, y + h - 10 - i * 12, x1 - x - 5, 6); box('#6a4a2c', x + 2, y + 2, 2, h - 4); box('#6a4a2c', x1, y + 2, 2, h - 4); box('#6a4a2c', x + 2, y + h - 4, x1 - x, 2); }
      if (up) { for (let i = 0; i < 8; i++) { box(i & 1 ? '#8a8680' : '#9a968e', ux + 2, y + h - (i + 1) * 8, x + w - ux - 10, 8); box('rgba(0,0,0,.18)', ux + 2, y + h - (i + 1) * 8, x + w - ux - 10, 1); } box('#5a3c22', x + w - 8, y, 4, h); }
      break;
    }
    case 'p': box('#8e4a3c', x + 2, y + 2, w - 4, h - 8); box('#1a1614', x + 14, y + 8, w - 28, h - 16); box('#6a4228', x + 18, y + h - 14, w - 36, 4); box('#7a7068', x, y + h - 8, w, 6); box('#5a3424', x, y + 2, w, 4); break;   // a fireplace: the brick surround, the firebox, its logs, the hearth
    case '%': box(L.tier >= 3 ? '#e8e8e4' : '#8a5a34', x + 2, y + 2, w - 4, h - 4); box('#9ac8d8', x + 6, y + 6, w - 12, h - 12); box('#5ab4d8', x + 12, y + 12, w - 24, h - 24); for (let k = 0; k < 4; k++) box('rgba(230,248,255,.6)', x + 14 + (k * 11) % (w - 30), y + 16 + (k * 7) % (h - 32), 4, 2); break;   // a hot tub
    case 'm': box('#5a3a24', x + 1, y + 6, w - 2, h - 14); box('#e8e4dc', x, y + 4, w, 5); for (let k = 0; k < 6; k++) box(['#3a7a3a', '#7a3a2a', '#c8a040', '#2a4a7a'][k % 4], x + 5 + k * ((w - 10) / 6), y + 5, 3, 3); for (const sx of [0.28, 0.72]) { b.fillStyle = '#7a1d24'; b.beginPath(); b.arc(x + w * sx, y + h - 4, 4, 0, 6.28); b.fill(); } break;   // a home bar, its stools
    case 'e': box('#5a6a7a', x + 10, y + 4, w - 20, h - 8); b.fillStyle = '#c8ccd2'; b.beginPath(); b.arc(x + w / 2, y + 9, 6, 0, 6.28); b.fill(); box('#1a1a1e', x + w / 2 - 4, y + h - 12, 8, 6); box('#c83a2a', x + w / 2 - 7, y + 5, 14, 2); break;   // an exercise bike
    case 'z': box('#6a727a', x + 2, y + 4, w - 4, h - 8); for (let k = 0; k < 3; k++) { box('#b08a5a', x + 5 + k * ((w - 10) / 3), y + 7, (w - 10) / 3 - 3, h - 14); box('rgba(0,0,0,.2)', x + 5 + k * ((w - 10) / 3), y + 7, (w - 10) / 3 - 3, 2); } break;   // storage shelves
    case '&': for (let r = 0; r < 3; r++) for (let k = 0; k < 3 - (r > 1 ? 1 : 0); k++) { b.fillStyle = '#5a3a24'; b.beginPath(); b.arc(x + 9 + k * 7 + (r % 2) * 3, y + h - 8 - r * 6, 3.4, 0, 6.28); b.fill(); b.fillStyle = '#d8b07a'; b.beginPath(); b.arc(x + 9 + k * 7 + (r % 2) * 3, y + h - 8 - r * 6, 2.2, 0, 6.28); b.fill(); } break;   // a woodpile, the logs' cut ends
    case 'k': box('#4a5a6a', x + 2, y + 6, w - 4, h - 10); box('#b08a5a', x + 3, y + 7, w - 6, h - 14); box('#b8342e', x + 10, y + 10, 12, 7); box('#c8ccd2', x + w - 14, y + h - 10, 8, 4); break;
    // (H71) a lobby's: the mailboxes on the back wall, the stairs climbing to it
    case 'M': box('#5a6068', x + 2, y + 2, w - 4, h - 12); for (let j = 0; j < 2; j++) for (let i = 0; i < Math.floor((w - 8) / 10); i++) { box('#a8aeb4', x + 5 + i * 10, y + 4 + j * 9, 8, 7); box('#22262c', x + 7 + i * 10, y + 6 + j * 9, 4, 1); } break;
    case 'Z': for (let k = 0; k < 8; k++) { box(k & 1 ? '#8a8680' : '#9a968e', x + 2, y + h - (k + 1) * 8, w - 10, 8); box('rgba(0,0,0,.18)', x + 2, y + h - (k + 1) * 8, w - 10, 1); } box('#5a3c22', x + w - 8, y, 4, h); break;
    // (H77, HO6) the concept's new pieces: a pool table, an arcade cabinet, cinema seats, a kitchen island, a sectional, a bath
    case 'x': box('#5a3a22', x + 3, y + 4, w - 6, h - 8); box('#2e7a46', x + 8, y + 9, w - 16, h - 18); for (const [dx, dy] of [[8, 9], [w / 2 - 2, 7], [w - 12, 9], [8, h - 13], [w / 2 - 2, h - 11], [w - 12, h - 13]]) box('#141414', x + dx, y + dy, 4, 4); box('#f4f0e4', x + w * 0.3, y + h / 2, 3, 3); box('#c83a2a', x + w * 0.62, y + h / 2 - 3, 3, 3); box('#e8c030', x + w * 0.66, y + h / 2 + 1, 3, 3); break;
    case 'G': box('#3a2a4a', x + 3, y + 2, w - 6, h - 4); box('#9ad8e8', x + 6, y + 5, w - 12, h - 10); for (let k = 0; k < Math.floor((h - 10) / 10); k++) for (let i = 0; i < 2; i++) box(['#e85a9a', '#f2c21b', '#3ad0e8', '#7ae86a'][(k + i) % 4], x + 8 + i * 9, y + 7 + k * 10, 6, 6); break;   // an arcade's prize counter, its prizes behind the glass
    case 'j': case '5': case '6': case '7': for (let i = 0; i < p.tw; i++) {   // (11-07) an arcade's machines side by side, a tile each: cabinets, pinball, claw machines, skee-ball lanes
      const xx = x + i * TILE_IN, c = ['#c8263a', '#2a5ad8', '#e8b820', '#7a3ac8'][(i + p.tx) % 4];
      if (p.ch === 'j') { const vr = VR_CAB(i, p.tw), jw = !vr && JAY_CAB(i); box(vr ? '#2c1658' : c, xx + 4, y + 4, 24, h - 8); box(vr ? '#0c1030' : jw ? '#34343e' : '#3ad0e8', xx + 9, y + 8, 14, 10); box(vr ? '#ff4ad2' : jw ? '#f2c21b' : '#e85a9a', xx + 8, y + 4, 16, 3); box('#141418', xx + 7, y + h - 10, 18, 4); if (jw) { box('#e6e8f2', xx + 10, y + 10, 9, 2); box('#e83a3a', xx + 16, y + 14, 4, 2); } if (vr) { box('#3ae0ff', xx + 10, y + 12, 3, 3); box('#ff4ad2', xx + 19, y + 12, 3, 3); box('#fff', xx + 14, y + 13, 4, 1); } }   // (12-23: every third a JAYWALKER machine - a yellow marquee, a train and a car on its screen)
      else if (p.ch === '5') { box(c, xx + 4, y + 2, 24, h - 4); box('#1a1a5a', xx + 7, y + 14, 18, h - 22); box('#ff8a3a', xx + 12, y + 18, 8, 6); box('#ffd23a', xx + 9, y + h - 14, 14, 2); }
      else if (p.ch === '6') { box('#d83a7a', xx + 3, y + 3, 26, h - 6); box('#bfe6ee', xx + 6, y + 6, 20, h - 14); box('#ffd23a', xx + 3, y + 3, 26, 3); }
      else { box('#a8261e', xx + 2, y + 2, 28, h - 4); box('#d8a060', xx + 7, y + 34, 18, h - 40); b.strokeStyle = '#e8cc90'; b.lineWidth = 2; b.beginPath(); b.arc(xx + 16, y + 20, 8, 0, 6.28); b.stroke(); box('#ffd23a', xx + 4, y + 2, 24, 5); }
    } break;
    case '4': box('#1e2a6a', x + 4, y + 8, w - 8, h - 14); box('#5aa0f0', x + 7, y + 11, w - 14, h - 20); box('#e83040', x + w / 2 - 1, y + 11, 2, h - 20); box('#e83a3a', x + w - 24, y + h / 2 - 4, 7, 7); box('#2a6ae8', x + 18, y + h / 2, 7, 7); break;   // an air hockey table
    case 'i': for (let j = 0; j < p.th; j++) for (let i = 0; i < p.tw; i++) { const xx = x + i * TILE_IN, yy = y + j * TILE_IN; box('#2a1a1e', xx + 1, yy + 4, TILE_IN - 2, TILE_IN - 6); box('#a01e26', xx + 5, yy + 4, TILE_IN - 10, TILE_IN - 8); box('#7a141a', xx + 5, yy + 4, TILE_IN - 10, 7); } break;
    case 'n': box(P.fab, x + 2, y + 2, w - 4, h * 0.55); box('#f2f0ec', x, y + 2, w, h * 0.55 - 2); box('#9aa4ac', x + w * 0.2, y + 8, 16, 8); for (let i = 0; i < Math.round(w / 32); i++) { b.fillStyle = '#3a2a24'; b.beginPath(); b.arc(x + (i + 0.5) * w / Math.round(w / 32), y + h * 0.55 + 9, 5, 0, 6.28); b.fill(); } break;
    case 's': box(P.fab, x + 1, y + 2, w - 2, 28); box(P.fab, x + w - 30, y + 2, 29, h - 4); box('rgba(0,0,0,.25)', x + 1, y + h - 8, w - 2, 6); box('rgba(255,255,255,.12)', x + 4, y + 10, w - 36, 16); break;
    case 'h': box('#f2f2ee', x + 2, y + 3, w - 4, h - 6); box('#9ac8de', x + 6, y + 7, w - 12, h - 14); box('#c8ccd2', x + w - 6, y + h / 2 - 1, 3, 3); break;
    // a bathhouse's (server/systems/bathhouse.js): the desk, the lockers, the bath, the hot stones, a bench, the towels
    case 'I': box('#7a5432', x + 2, y + 6, w - 4, h - 10); box('#c8a070', x, y + 4, w, 6); box('#d8b050', x + 18, y + 8, 6, 5); box('#3a3a40', x + w - 40, y + 8, 18, 10); break;
    case 'J': for (let k = 0; k < Math.max(p.tw, p.th) * 2; k++) { const v = h > w; box('#b8905a', v ? x + 3 : x + k * 16 + 1, v ? y + k * 16 + 1 : y + 3, v ? w - 6 : 14, v ? 14 : h - 6); box('#d8b050', v ? x + w / 2 - 2 : x + k * 16 + 6, v ? y + k * 16 + 6 : y + h / 2 - 2, 4, 3); } break;
    case 'u': box('#c8a070', x, y, w, h); box('#d8e6ea', x + 4, y + 4, w - 8, h - 8); box('#6ab4d0', x + 7, y + 7, w - 14, h - 14); for (let k = 0; k < w / 24; k++) box('rgba(220,244,255,.5)', x + 10 + k * 24, y + 12 + (k % 2) * 14, 10, 2); break;
    case '@': b.fillStyle = '#6a6460'; b.beginPath(); b.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 6.28); b.fill(); b.fillStyle = '#7ec8c0'; b.beginPath(); b.ellipse(x + w / 2, y + h / 2, w / 2 - 7, h / 2 - 6, 0, 0, 6.28); b.fill(); break;   // (nat5) an onsen's rock pool
    case '$': box('#5a7a9a', x, y, w, h); box('#8ad8f0', x + 5, y + 5, w - 10, h - 10); break;   // a cold plunge
    case '!': box('#8a5a34', x, y, w, h); box('#d8a870', x + 4, y + 4, w - 8, 22); box('#c8905a', x + 4, y + 26, w - 8, 16); box('#3a3a40', x + w - 34, y + h - 30, 24, 22); box('#ff7040', x + w - 31, y + h - 27, 18, 4); break;   // a sauna
    case '_': box('#d8b060', x, y, w, h); for (let k = 0; k < Math.floor(Math.max(w, h) / 36); k++) box(['#c8644a', '#4a7a9a', '#8a6aa8'][k % 3], h > w ? x + 6 : x + 6 + k * 36, h > w ? y + 6 + k * 36 : y + 6, h > w ? w - 12 : 28, h > w ? 28 : h - 12); break;   // a heated floor's mats, loungers
    case 'y': box('#4a3424', x + 4, y + 6, w - 8, h - 10); box('#e85a30', x + 8, y + 10, w - 16, h - 18); for (let k = 0; k < 10; k++) { b.fillStyle = ['#7a7470', '#5a5652', '#8e8680'][k % 3]; b.beginPath(); b.arc(x + 12 + (k * 13) % (w - 24), y + 14 + ((k * 7) % (h - 28)), 5, 0, 6.28); b.fill(); } break;
    case 'o': box('#5a3a24', x + 4, y + 6, w - 8, h - 10); for (let k = 0; k < 5; k++) box('#c8a070', w > h ? x + 2 : x + 4 + k * (w - 8) / 5, w > h ? y + 6 + k * (h - 10) / 5 : y + 2, w > h ? w - 4 : (w - 8) / 5 - 1, w > h ? (h - 10) / 5 - 1 : h - 4); break;
    case 'f': box('#5a3a24', x + 2, y + 4, w - 4, h - 8); for (let k = 0; k < Math.floor((w - 8) / 16); k++) box(k % 2 ? '#2a4a7a' : '#f2f0ea', x + 5 + k * 16, y + 7, 13, h - 14); break;
    default: {
      // (12-16) the decorations (shared/homedecor.js; their models: art2/props-home.js): on a wall, a bar of its colour
      // against it; standing, a box or a round of its colour - this view is what shows until the models are made
      const D = DECO_FLAT[p.ch];
      if (!D) { box('#6a6a6a', x + 2, y + 2, w - 4, h - 4); break; }
      if (p.wall) { const r = p.r || 0, ww = r & 1 ? 5 : w - 10, hh = r & 1 ? h - 10 : 5, xx = r === 1 ? x + w - 6 : r === 3 ? x + 1 : x + 5, yy = r === 0 ? y + 1 : y + 5; box('rgba(0,0,0,.35)', xx - 1, yy - 1, ww + 2, hh + 2); box(D[0], xx, yy, ww, hh); }
      else if (D[1]) { b.fillStyle = 'rgba(0,0,0,.3)'; b.beginPath(); b.arc(x + w / 2, y + h / 2 + 2, 10, 0, 6.28); b.fill(); b.fillStyle = D[0]; b.beginPath(); b.arc(x + w / 2, y + h / 2, 9, 0, 6.28); b.fill(); }
      else { box('rgba(0,0,0,.3)', x + 3, y + 6, w - 6, h - 10); box(D[0], x + 4, y + 5, w - 8, h - 12); box('rgba(255,255,255,.18)', x + 4, y + 5, w - 8, 4); }
    }
  }
  void L;
}
// a decoration's colour in this view, and whether it's a round thing (a vase, a globe, a tree, a chandelier)
const DECO_FLAT = { 2: ['#e8c040'], 0: ['#a8c4d4'], 1: ['#f2eee0'], 3: ['#8a6440'], 8: ['#e8dcc0'], 9: ['#4a8a9a'], '/': ['#c88a48'], '|': ['#8a2a34'], ';': ['#f0d8a0'], '~': ['#ff466e'], ',': ['#f8ecc0', 1],
  '*': ['#e8404a', 1], '?': ['#eceae2'], '(': ['#3a78b0', 1], ')': ['#8a6440'], '<': ['#3a8ab8'], '-': ['#2a6a3a', 1], ']': ['#a06c42'], '>': ['#a06c42'], '[': ['#8a6440'], '{': ['#3a2418'], '}': ['#6a2a1e'], '"': ['#c8a050'], '!': ['#a02434'] };

// ---- decorating (H67): where the piece in your hands would go - green where it fits, red where it can't - or the spot
// in front of you (and the piece of yours on it) outlined; the server says the same (shared/homedecor.js canPlace)
function editMarks(L, me, now) {
  const e = st.edit, base = L.base || L, T = TILE_IN;
  const t = targetOf(base, me.x, me.y, me.a, e.k, e.r);
  const pulse = 0.55 + 0.25 * Math.sin(now / 200);
  g.save();
  if (e.k) {
    const err = canPlace(base, st.decor, { k: e.k, tx: t.tx, ty: t.ty, r: e.r }, e.mv, [me]);
    g.fillStyle = err ? `rgba(230,60,50,${0.35 * pulse})` : `rgba(70,220,90,${0.35 * pulse})`;
    g.strokeStyle = err ? 'rgba(255,90,80,.95)' : 'rgba(110,255,130,.95)'; g.lineWidth = 1.5;
    for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) { g.fillRect((t.tx + i) * T + 1, (t.ty + j) * T + 1, T - 2, T - 2); g.strokeRect((t.tx + i) * T + 1.5, (t.ty + j) * T + 1.5, T - 3, T - 3); }
    // which way it faces: an arrow on its front edge
    const cx = (t.tx + t.w / 2) * T, cy = (t.ty + t.h / 2) * T, a = [Math.PI / 2, Math.PI, -Math.PI / 2, 0][e.r & 3];
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath();
    g.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12); g.lineTo(cx + Math.cos(a + 2.5) * 7, cy + Math.sin(a + 2.5) * 7); g.lineTo(cx + Math.cos(a - 2.5) * 7, cy + Math.sin(a - 2.5) * 7); g.fill();
    g.font = '700 9px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    g.fillStyle = 'rgba(0,0,0,.7)'; g.fillText(PIECES[e.k].name, cx + 1, t.ty * T - 2 + 1);
    g.fillStyle = '#fff'; g.fillText(PIECES[e.k].name, cx, t.ty * T - 2);
  } else {
    const i = pieceAt(st.decor, t.tx, t.ty), q = i >= 0 ? st.decor.it[i] : null;
    g.strokeStyle = `rgba(255,214,90,${pulse + 0.2})`; g.lineWidth = 2; g.setLineDash([4, 3]);
    if (q) { const p = L.pieces.find((o) => o.dec === i); if (p) g.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2); }
    else g.strokeRect(t.tx * T + 2, t.ty * T + 2, T - 4, T - 4);
  }
  g.restore();
}

// ---- what changes: the windows' light, the cars, you ---------------------------------------------------------------
function daylight() {   // 0 night .. 1 day, from the game clock's minutes
  const m = st.sleepT0 ? sleepMinutes() : st.min || 720;
  const hr = m / 60;
  return hr < 5 || hr > 21 ? 0 : hr < 7 ? (hr - 5) / 2 : hr > 19 ? (21 - hr) / 2 : 1;
}
function sleepMinutes() {   // the clock running on from bedtime to the morning while you sleep
  const k = Math.min(1, (performance.now() - st.sleepT0) / (st.sleepS * 1000));
  let to = st.wakeH * 60;
  if (to < st.sleepMin0) to += 1440;
  return (st.sleepMin0 + (to - st.sleepMin0) * k * k) % 1440;
}
function windows(L, now) {
  const d = daylight(), T = TILE_IN;
  const glass = d > 0.5 ? `rgb(${150 + 60 * d},${200 + 30 * d},${235})` : d > 0 ? '#e09a5a' : '#1a2440';
  for (const r of L.wallRects) {   // (H77: the glass in the wall's thin line, raised with it)
    if (r.ch !== '=') continue;
    const { tx, ty } = r, x = tx * T, y = ty * T, h = /^lobby/.test(L.key) && ty === 0 ? 16 : 6;
    g.fillStyle = '#e8e4da'; g.fillRect(r.x, r.y - h, r.w, r.h);
    g.fillStyle = glass; g.fillRect(r.x + (r.w > r.h ? 0 : 2), r.y - h + (r.w > r.h ? 2 : 0), r.w - (r.w > r.h ? 0 : 4), r.h - (r.w > r.h ? 4 : 0));
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(r.x + 4, r.y - h + 3, 4, 2);
    if (ty === 0 && d > 0.2 && !L.solid(tx, ty + 1)) {   // the light falling in across the floor below it
      g.fillStyle = `rgba(255,236,180,${0.09 * d})`;
      g.beginPath(); g.moveTo(x + 2, y + T); g.lineTo(x + T - 2, y + T); g.lineTo(x + T + 8, y + T * 1.9); g.lineTo(x + 8, y + T * 1.9); g.closePath(); g.fill();
    }
  }
  void now;
}
function cars(L) {
  if (!st.cars) return;
  st.cars.forEach((c, i) => {
    const bay = L.bays[i], d = VEHICLES[c.m];
    if (!bay || !d) return;
    const len = Math.min(d.L, CAR_IN.l), wid = Math.min(d.W, CAR_IN.w);
    g.save(); g.translate(bay.x, bay.y);
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-wid / 2 + 3, -len / 2 + 4, wid, len);
    g.fillStyle = PAINTS[c.p % PAINTS.length]; g.fillRect(-wid / 2, -len / 2, wid, len);
    g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(-wid / 2, -len / 2, wid, 4);
    g.fillStyle = '#26303a'; g.fillRect(-wid / 2 + 5, len * 0.08, wid - 10, len * 0.16); g.fillRect(-wid / 2 + 6, -len * 0.3, wid - 12, len * 0.12);
    g.fillStyle = '#f2efc8'; g.fillRect(-wid / 2 + 3, len / 2 - 4, 8, 3); g.fillRect(wid / 2 - 11, len / 2 - 4, 8, 3);
    g.restore();
  });
}
function you(L, me, now) {
  let x = me.x, y = me.y, a = me.a, pose = me.mv ? 'move1' : 'idle', fr = me.mv ? Math.floor(now / 110) % 4 : 0;
  if (st.sleep) {   // in bed, under the covers
    const bed = L.pieces.find((p) => p.ch === 'B');
    if (bed) { x = bed.x + bed.w / 2; y = bed.y + 22; a = Math.PI / 2; pose = 'idle'; fr = 0; }
  }
  if (st.shower) { const sh = Array.isArray(st.shower) ? { x: st.shower[0] - 16, y: st.shower[1] - 16, w: 32, h: 32 } : L.pieces.find((p) => p.ch === 'H'); if (sh) { x = sh.x + sh.w / 2; y = sh.y + sh.h / 2; } }
  if (st.seat && st.soak) { x = st.seat[0]; y = st.seat[1]; }   // (a bathhouse: in the bath, by the stones)
  const spr = pedSprite((st.suit ? appOf(st.suit) : app) || {}, pose, fr, 0);
  g.save(); g.translate(x, y);
  if (!st.sleep) { g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(2, 3, 12, 8, 0, 0, 6.28); g.fill(); }
  g.rotate(a); g.imageSmoothingEnabled = false;
  g.drawImage(spr, -PED_BOX / 2, -PED_BOX / 2, PED_BOX, PED_BOX);
  g.restore();
  if (st.sleep) { const bed = L.pieces.find((p) => p.ch === 'B'); if (bed) { g.fillStyle = (PAL[L.tier] || PAL[0]).cloth; g.fillRect(bed.x + 5, bed.y + 30, bed.w - 10, bed.h - 34); } }
  if (st.shower) {   // steam
    g.fillStyle = 'rgba(235,245,255,.35)';
    for (let k = 0; k < 5; k++) { const t = (now / 900 + k / 5) % 1; g.beginPath(); g.arc(x - 10 + k * 5, y - 6 - t * 26, 5 + t * 8, 0, 6.28); g.fill(); }
  }
  if (st.seat && st.soak === 1) water(x, y + 10, now);
}
// a friend in there with you (server homeinside.js letIn): where the server last had them, their name over them
function friend(L, o, now) {
  const q = seen.get(o.n), k = q ? Math.min(1, (performance.now() - q.t) / 50) : 1;
  let x = q ? q.x0 + (q.x1 - q.x0) * k : o.x, y = q ? q.y0 + (q.y1 - q.y0) * k : o.y, a = o.a;
  if (o.sl) { const bed = L.pieces.find((p) => p.ch === 'B'); if (bed) { x = bed.x + bed.w / 2 + 14; y = bed.y + 22; a = Math.PI / 2; } }
  const spr = pedSprite(looks.get(o.n) || {}, o.mv ? 'move1' : 'idle', o.mv ? Math.floor(now / 110) % 4 : 0, 0);
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(2, 3, 12, 8, 0, 0, 6.28); g.fill();
  g.rotate(a); g.imageSmoothingEnabled = false;
  g.drawImage(spr, -PED_BOX / 2, -PED_BOX / 2, PED_BOX, PED_BOX);
  g.restore();
  g.font = '700 9px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(o.n, x + 1, y - 21);
  g.fillStyle = '#bfe3ff'; g.fillText(o.n, x, y - 22);
}
// the place's name, and the night passing while you sleep
function hudText(W, H, dpr, now) {
  const fs = Math.round(15 * dpr), ny = H - Math.round(30 * dpr);   // (the name along the bottom: the prompt and the buttons are up top)
  g.font = `700 ${fs}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const nm = st.bg ? '' : st.name || '';   // (somebody else's house: the button there says what's in reach, and has the place)
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(nm, W / 2 + 2, ny + 2);
  g.fillStyle = '#f2e6c8'; g.fillText(nm, W / 2, ny);
  if (st.sleepT0) {
    const k = Math.min(1, (performance.now() - st.sleepT0) / (st.sleepS * 1000));
    const dark = k < 0.15 ? k / 0.15 : k > 0.85 ? (1 - k) / 0.15 : 1;
    g.fillStyle = `rgba(4,6,14,${0.92 * dark})`; g.fillRect(0, 0, W, H);
    const m = sleepMinutes(), hh = Math.floor(m / 60), mm = Math.floor(m % 60);
    g.globalAlpha = dark;
    g.font = `700 ${Math.round(40 * dpr)}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textBaseline = 'middle';
    g.fillStyle = '#9fb7ff'; g.fillText(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, W / 2, H / 2);
    g.font = `700 ${Math.round(22 * dpr)}px "CLA Pixel", "Barlow Condensed", sans-serif`;
    g.fillText('z'.repeat(1 + (Math.floor(now / 500) % 3)), W / 2 + 80 * dpr, H / 2 - 40 * dpr);
    g.globalAlpha = 1;
  }
}
