// The first-time experience on the page (the server decides it all: server/systems/ftue.js) - loaded the first time the
// server speaks of it (client/main.js), never with the page:
//   where to      the arrival stations' card: each station's name, region and one line, the default first; a pick goes
//                 back ({ t: 'intro', a: 'pick', stn }), Esc, B or Skip takes the default ({ a: 'skip' })
//   the arrival   a short staged scene on the station's own arrival line (shared/world3-arrivals.js): the train - this
//                 page's alone, drawn into the frame (main.js S.stageCars), never the server's - comes out of the first
//                 tunnel, slows into the platform and stops; a chime, the doors open and you step off (your own
//                 character hidden till then: S.hideMe); the station's card; then it pulls out into the far tunnel behind
//                 the question. Esc, B, a tap or Skip ends it ({ t: 'intro', a: 'skip' }); played to the end,
//                 { a: 'arrived' }. No line (the Guide's replay, a map without one): the card over a slow pan
//   the question  the server's menu on the conversation screen (client/hud.js openMenu) - nothing of its own here
//   the steps     one line in the prompt's style with the control's glyph for the device in hand (client/glyphs.js), up
//                 FTUE_LINE_S then fading (the owner's minimal HUD); the way itself is the job card's and the job's arrow
//   the end       the big moment (hud.js moment)
//   a tip         a first-time moment: one fading line and "More in your Guide" (the phone's Guide, at its section)
// ctx: { S, send, openOverlay, closeOverlay, topOverlay, sfx, hud(), openGuide(sec), setCam(fn|null) }
import { glyph } from './glyphs.js';
import { actWord, faceChip } from './touchicons.js';
import { input } from './input.js';
import { K } from '../shared/constants.js';
import { TRAIN_CARS, CONSIST, CAR_GAP } from '../shared/mapcore.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// a step's control as the device in hand shows it; on touch the action button's word is what the line offers (its verb:
// client/touchicons.js actWord) - TALK, CAST, SIGN...
const ctlGlyph = (ctl, text) => (ctl === 'action' && input.device === 'touch' ? faceChip('action', 'ACT', actWord(text)) : glyph(ctl));   // (on touch ACT says what it does: ENTER, TALK... - client/touchicons.js)
const LINE_S = 7;   // (shared/rules.js FTUE.lineS: kept here so the page doesn't load rules.js for one number)
let C = null, A = null, P = null, TR = null, lineSig = '', lineT = 0;
// the scene's clock: the page's, or a time pinned by a capture (S.arrClock: ?debug's tools hold a moment to photograph it)
const clock = () => (C && C.S.arrClock != null ? C.S.arrClock : performance.now());

export function init(ctx) {
  C = ctx;
  $('arrival').addEventListener('pointerdown', (e) => { if (A && !P && !e.target.closest('#arr-skip')) { e.preventDefault(); end(true); } });
  $('arr-skip').onclick = () => (P ? choose(null) : end(true));
  $('arr-pick').addEventListener('click', (e) => { const b = e.target.closest('[data-stn]'); if (b && P) choose(Number(b.dataset.stn)); });
  // a tip: a tap anywhere on it opens the phone's Guide at its section; its x puts it away (on touch it sits over the
  // move stick's zone while it's up - style.css #ftue-line.tip - and goes back under it as it fades)
  $('ftue-line').addEventListener('click', (e) => {
    const el = $('ftue-line');
    if (el.classList.contains('faded')) return;
    if (e.target.closest('.fl-x')) { hideLine(); return; }
    const sec = el.dataset.guide, app = el.dataset.app;
    if (sec && el.classList.contains('tip')) { C.openGuide(sec); hideLine(); }
    else if (app && el.classList.contains('tip') && C.openApp) { C.openApp(app); hideLine(); }
  });
}

// ---- the server's messages: { t: 'ftue', a: 'pick' | 'arrive' | 'end' | 'tip' | 'line' | 'rank' | 'mark' } ------------------------------------------------
// A count at the top of the page (the owner, 12-27: "make the countdown more visible so it's clear you're waiting to
// join a quick play game"): the server sends its length once and the page counts it down; left 0 takes it away.
let CNT = null;
function count(m) {
  if (CNT) { clearInterval(CNT.t); CNT.el.remove(); CNT = null; }
  if (!(m.left > 0)) return;
  const el = document.createElement('div');
  el.id = 'count-card';
  el.innerHTML = '<b></b><span></span><small></small>';
  el.children[1].textContent = m.title || ''; el.children[2].textContent = m.sub || '';
  document.body.appendChild(el);
  const end = performance.now() + m.left * 1000;
  const tick = () => { const s = Math.max(0, Math.ceil((end - performance.now()) / 1000)); el.firstChild.textContent = s; if (s <= 0) count({ left: 0 }); };
  CNT = { el, t: setInterval(tick, 200) };
  tick();
}

export function onMsg(m) {
  if (m.a === 'pick') pick(m);
  else if (m.a === 'arrive') arrive(m);
  else if (m.a === 'end') { const h = C.hud(); if (h) h.moment(m.title, m.sub, 'good'); C.sfx && C.sfx('cash', 0.8); }
  else if (m.a === 'count') count(m);   // (a wait that counts down where you can see it: quick play's - server quickplay.js showCount)
  else if (m.a === 'rank') { const h = C.hud(); if (h) h.moment(m.title, m.sub, 'good'); C.sfx && C.sfx('good', 0.9); }   // (a career rank-up's title card: server careers.js rankUp)
  else if (m.a === 'tip' || m.a === 'line') tip(m);   // (line: not a first-time moment - the "What's next" line, once a session, opening its app: server whatsnext.js)
  else if (m.a === 'mark') { const w = { x: m.x, y: m.y, label: m.label }, h = C.hud(); C.S.waypoint = w; if (h) h.waypoint = w; }   // (just let me roam: the used lot as your waypoint)
}
// A first-time moment never shows over the down / death screen or the wake-up's "Loading the area..." veil (the owner's
// 11-06 screenshot: "Hurt? ... a bandage" over YOU'RE DOWN; the server holds them too: server/systems/ftue.js moment):
// one that comes then waits until you're up and the veil has gone; the hurt one is dropped if you went down meanwhile
// (and one on screen as you go down goes) - 'down' itself is about that screen and shows on it.
let held = null, heldT = 0;
const isDown = () => !!(C && C.S.me && C.S.me.dead);
const veiled = () => { const v = $('veil'); return !!(v && v.classList.contains('on')); };
function tip(m) {
  if (m.id === 'down' || (!isDown() && !veiled())) { held = null; showLine(m.ctl, m.text, m.sec, `tip:${m.id}`, m.app); return; }
  held = { m, down: isDown() };
  clearInterval(heldT); heldT = setInterval(heldTick, 500);
}
function heldTick() {
  if (!held) { clearInterval(heldT); return; }
  if (isDown()) { held.down = true; return; }
  if (veiled()) return;
  const { m, down } = held;
  held = null; clearInterval(heldT);
  if (!(down && m.id === 'hurt')) showLine(m.ctl, m.text, m.sec, `tip:${m.id}`, m.app);
}
// the self record: the step's line when the step changes; a tip on screen goes as you go down
export function onMe(me) {
  if (((me.dead && lineSig !== 'tip:down') || me.tips === 0) && lineSig.startsWith('tip:')) { hideLine(); lineSig = ''; }   // (down, or tips turned off in Settings)
  if (held && me.dead) held.down = true;
  const f = me.ftue;
  if (!A) C.S.hideMe = !!me.hid;   // (before its train a new character is in the world to nobody, its own page too: server/systems/ftue.js wait - me.hid)
  if (!f || f.st !== 'goal') { if (lineSig.startsWith('step:')) hideLine(); lineSig = f || lineSig.startsWith('tip:') ? lineSig : ''; return; }   // (a tip's sig kept: it goes as you go down)
  const sig = `step:${f.step}:${f.line}`;
  if (sig === lineSig) return;
  showLine(f.ctl, f.line, null, sig);
}

// ---- the line: [glyph] words (· More in your Guide · x), then it fades ----------------------------------------------------
// (app: a phone app the line opens - the "What's next" line, once a session: server whatsnext.js)
function showLine(ctl, text, sec, sig, app = null) {
  const el = $('ftue-line');
  if (!el) return;
  lineSig = sig;
  // (a tip or the What's next line is a card - its head, what it says, OPEN or MORE and LATER, the close top right, 44 px;
  // a tip's control's glyph in front, an app's none: OPEN says it; a step's line one line, the control's glyph in front)
  const hm = (sec || app) && /^([^:]{2,16}):\s+(.+)$/.exec(text), head = hm ? hm[1] : sec ? 'TIP' : '', words = hm ? hm[2] : text;
  el.innerHTML = sec || app
    ? `${ctl && !app ? ctlGlyph(ctl, words) : ''}<div class="fl-body">${head ? `<small>${esc(head)}</small>` : ''}<span>${esc(words)}</span><div class="fl-acts"><button class="fl-more">${sec ? 'MORE IN YOUR GUIDE' : 'OPEN'}</button><button class="fl-x fl-later">LATER</button></div></div><button class="fl-x" aria-label="Dismiss">&times;</button>`
    : `${ctl ? ctlGlyph(ctl, text) : ''}<span>${esc(text)}</span>`;
  if (sec) el.dataset.guide = sec; else delete el.dataset.guide;
  if (app) el.dataset.app = app; else delete el.dataset.app;
  el.classList.remove('off', 'faded');
  el.classList.toggle('tip', !!(sec || app));
  void el.offsetWidth;
  el.classList.add('in');
  clearTimeout(lineT);
  lineT = setTimeout(() => { if (lineSig === sig) fadeLine(el); }, LINE_S * 1000);
}
// faded, then out of the low slot once the fade is done (style.css .6 s): kept there faded it pushed the prompt's card
// down onto the touch buttons (the owner's 11-14 screenshot, BLOCK on the card)
function fadeLine(el) { el.classList.add('faded'); lineT = setTimeout(() => { if (el.classList.contains('faded')) el.classList.add('off'); }, 700); }
function hideLine() { const el = $('ftue-line'); clearTimeout(lineT); if (el) fadeLine(el); }
// a new device in hand (a pad picked up): the line's glyph again
export function redraw() { const me = C.S.me; if (me && me.ftue && me.ftue.st === 'goal') { lineSig = ''; onMe(me); } }

// ---- where to: the arrival stations' card ---------------------------------------------------------------------------
// m: { title, sub, opts: [{ id, name, region, vibe, def }], s }
function pick(m) {
  if (A) end(false, true);
  P = { m };
  const el = $('arrival');
  el.classList.remove('open', 'leaving', 'lit', 'replay');
  el.classList.add('picking');
  $('arr-pick').innerHTML = `<small>${esc(m.title || 'Where to?')}</small><p>${esc(m.sub || '')}</p>` + m.opts.map((o) => `<button class="ap-opt${o.def ? ' def' : ''}" data-stn="${o.id}"><b>${esc(o.name)}</b><i>${esc(o.region)}${o.def ? ' &middot; suggested' : ''}</i>${o.vibe ? `<span>${esc(o.vibe)}</span>` : ''}</button>`).join('');
  $('arr-skip-g').innerHTML = input.device === 'touch' ? '' : glyph('back');
  if (C.topOverlay() !== 'arrival') C.openOverlay('arrival');
  else C.refocus && C.refocus();
  warm();
}
// while the card is up, and from there till the train rolls: the train's pictures asked for (each car, the four ways a
// line can run), far off the screen - so the train is drawn as it comes out of the tunnel, not a moment later (a
// phone's sprite bakes). The scene waits for them: roll, trainIn.
let W = null;
function warm() {
  if (C.S.stageCars) return;
  const S = C.S;
  if (!W) { W = []; for (let i = 0; i < 2; i++) for (let k = 0; k < 4; k++) W.push({ id: -9100 - i * 4 - k, kind: K.TRAIN, rx: 0, ry: 0, ra: k * Math.PI / 2, rz: 0, flags: 8, extra: 0, buf: [], d: { c: i, tr: -9, n: 1, l: -1 } }); }
  S.stageCars = (cars) => {
    if (!P && !(A && !A.t0 && A.line)) { if (S.stageCars && !TR) S.stageCars = null; return; }
    const x = (S.cam ? S.cam.x : 0) + 9000, y = S.cam ? S.cam.y : 0;
    for (const c of W) { c.rx = x; c.ry = y; cars.push(c); }
  };
}
// the train's pictures are in: each car's for the way this line runs (the art engine notes the picture it drew a car
// with - host.js _train: _v2k). The old renderer, a line at a slant: nothing to wait for.
function trainIn(L) {
  const w = C.S.art2, E = w && w.E;
  if (!W || !E || !E.hasSprite) return true;
  const ca = Math.cos(L.a), sa = Math.sin(L.a);
  return W.every((c) => Math.abs(Math.cos(c.ra) - ca) > 0.01 || Math.abs(Math.sin(c.ra) - sa) > 0.01 || (!!c._v2k && E.hasSprite(c._v2k)));
}
// a station picked (null: the default)
function choose(stn) {
  if (!P) return;
  P = null;
  $('arrival').classList.remove('picking');
  C.send(stn === null ? { t: 'intro', a: 'skip' } : { t: 'intro', a: 'pick', stn });
}

// ---- the arrival --------------------------------------------------------------------------------------------------------
// m: { name, place, from: [x, y], to: [x, y], s (seconds), replay, line?: { x, y, a, len, in, out, stop, door }, stop,
// door, leave, gone (seconds: the train stopped, the doors open, it pulls out, and how long it takes to be gone) }
// The timeline (k: the share of s): with a line, the train in and stopped by `stop`, the chime, the doors open at `door`
// (you on the platform), the card, the bars away at 0.92, done at 1 - the train pulls out at `leave`, on its own after.
// Without one: the camera eases in from `from`, the card at 0.74, the same end.
function arrive(m) {
  if (A) end(false, true);
  P = null;
  const dur = Math.max(4, m.s || 12) * 1000;
  // (t0 0: not rolling yet. You were moved to the station a moment ago and the page may still be baking it behind
  // "Loading the area..." (client/warmup.js veilTick: S.art2.warming) - the scene's clock ran through that, the train came
  // and went unseen and the question came up over the loading screen (the owner, 12-01: "you should watch yourself roll
  // into the new user area on the train"). It rolls once the veil has been down a moment - m.load seconds at most.)
  A = { m, t0: 0, w0: clock(), clear: 0, dur, chimed: false, opened: false, line: m.line || null };
  A.iv = setInterval(() => { if (!A) return; if (!A.t0) roll(); else tick(Math.min(1, (clock() - A.t0) / A.dur)); }, 200);   // (its own clock too: the scene ends on time even when the frames stall)
  $('arr-name').textContent = m.name || '';
  $('arr-place').textContent = m.place || '';
  $('arr-led').textContent = `NEXT STOP · ${String(m.name || '').replace(/ Station$/, '').toUpperCase()}`;
  $('arr-skip-g').innerHTML = input.device === 'touch' ? '' : glyph('back');
  const el = $('arrival');
  el.classList.remove('open', 'leaving', 'lit', 'picking');
  el.classList.toggle('replay', !!m.replay);
  if (C.topOverlay() !== 'arrival') C.openOverlay('arrival');
  document.body.classList.add('arriving');   // (the touch buttons out of the picture: style.css)
  void el.offsetWidth;
  el.classList.add('lit');
  if (A.line) { C.S.hideMe = true; warm(); }   // (aboard: not standing on the platform while it loads; its train's pictures asked for till it rolls - no card came first where there is one station)
  const [fx, fy] = m.from, [tx, ty] = m.to, L = A.line;
  C.setCam(() => {
    if (!A) return null;
    if (!A.t0) roll();
    const now = clock(), t0 = A.t0 || now, dur = A.dur, k = Math.min(1, (now - t0) / dur);   // (waiting: the first frame's view - by the portal the train comes out of)
    tick(k);
    if (!A) return null;   // (that was its last frame: tick ended the scene - the camera is the player's again)
    // (where the camera would be without this scene - on you, main.js has just put it there: what the scene settles onto
    // and then leaves it to, so there is nothing to jump back from when it ends, wherever you have walked. The owner,
    // 12-11: "once you get off the train the camera should just be on you" - it looked after the train as it pulled out
    // and came back to you with the scene's end.)
    const px = C.S.cam ? C.S.cam.x : tx, py = C.S.cam ? C.S.cam.y : ty;
    if (!L || (A.t0 && !TR)) { const r = Math.min(1, k / 0.72), e = 1 - (1 - r) * (1 - r) * (1 - r); return r >= 1 ? null : [fx + (px - fx) * e, fy + (py - fy) * e]; }
    // on the line: by the first portal, then along with the front car, settling on the doors you step out of - and
    // from there the camera is yours
    const t = (now - t0) / 1000, f = TR ? trainFront(t) : L.in - 110, u = Math.max(L.in + 170, Math.min(L.door, f - 150)), ca = Math.cos(L.a), sa = Math.sin(L.a);   // (waiting to roll: where the scene opens, so that is what the page loads)
    const x = L.x + ca * u - sa * 30, y = L.y + sa * u + ca * 30, s = Math.min(1, Math.max(0, (t - m.stop) / 1.2)), e = s * s * (3 - 2 * s);
    if (TR && t >= TR.leave) C.S.camPull = null;   // (the train pulling out: the view comes back in on you)
    if (s >= 1 && A.opened) return null;
    return [x + (px - x) * e, y + (py - y) * e];
  });
}
// the scene starts: the station drawn (its art in and no loading veil for ROLL.clear ms, ROLL.min ms after the word came -
// the veil takes a frame or two to come up after the move) and the train's pictures in (at a busy stop on a page still
// making everyone's, the train rolled before it had any: it came out of the tunnel late, a car at a time, or was never
// seen at all - the owner, 12-11: "kind of appears in chunks"), or m.load seconds gone
const ROLL = { min: 700, clear: 350 };
function roll() {
  if (!A || A.t0) return;
  // (the art of what the scene opens on is in - every chunk on the screen baked, as the cinematic scenes wait for theirs:
  // client/director.js - and no loading veil)
  const now = clock(), w = C.S.art2, wm = w && w.warmth ? w.warmth() : null;
  if (w && (w.warming || (wm ? !(wm.ok && wm.scrHave >= wm.scr) : !!w.warmth && now - A.w0 < 4000))) A.clear = 0; else A.clear ||= now;   // (warmth() is null till its own module is in: a few seconds for that, no more)
  if (!((now - A.w0 >= ROLL.min && A.clear && now - A.clear >= ROLL.clear && (!A.line || trainIn(A.line))) || now - A.w0 >= (A.m.load ?? 45) * 1000)) return;
  A.t0 = now;
  if (A.line) train(A.m, A.t0);
  C.send({ t: 'intro', a: 'rolling' });
}
function tick(k) {
  const el = $('arrival');
  if (!A || !el || !A.t0) return;
  const m = A.m, t = k * A.dur / 1000, line = !!A.line;
  const chimeAt = line ? (m.stop || 6) + 0.3 : 0.7 * A.dur / 1000, openAt = line ? (m.door || 7.2) : 0.74 * A.dur / 1000;
  if (!A.chimed && t >= chimeAt) { A.chimed = true; C.sfx && C.sfx('good', 0.7); $('arr-led').textContent = `${String(m.name || '').replace(/ Station$/, '').toUpperCase()} · DOORS OPENING`; }
  if (!A.opened && t >= openAt) { A.opened = true; el.classList.add('open'); C.S.hideMe = false; }
  if (k >= 0.92 && !el.classList.contains('leaving')) el.classList.add('leaving');
  if (k >= 1) end(false);
}
// skipped (Esc, B, a tap, Skip), or played to the end: the overlay away, the server told; the train, if it's in, pulls
// out (still coming in: gone)
function end(skipped, quiet = false) {
  if (!A) return;
  clearInterval(A.iv);
  const t = A.t0 ? (clock() - A.t0) / 1000 : 0, m = A.m;
  A = null;
  C.setCam(null);
  C.S.hideMe = false;
  document.body.classList.remove('arriving');
  if (TR) { if (t < (m.stop || 6)) stopTrain(); else if (t < TR.leave) TR.leave = t; }
  // (out of the screens' stack wherever it is: the question's menu can be over it when the server moved on first - a slow
  // phone's arrival running past FTUE.arriveS - and left under it, it was the top again once that closed and the hub's
  // buttons opened nothing: tools/uishots.py, 11-24)
  C.closeOverlay('arrival');
  if (!quiet) C.send({ t: 'intro', a: skipped ? 'skip' : 'arrived' });
}
// main.js closeOverlay('arrival') - Esc or B backed out of it: a skip (the card: the default)
export function closed() { if (P) choose(null); else if (A) end(true); }
export const playing = () => !!A || !!P;

// ---- the train ---------------------------------------------------------------------------------------------------------
// This page's own: three cars (shared/mapcore.js CONSIST) drawn as the server's trains are, along the arrival line (a
// straight run: { x, y } its start, a its heading, in / out the portals, stop the middle where it stops). Inside the
// hill a car isn't drawn (the hill over the portal hides the part of one coming out). Out past the far portal, gone.
const OFF = [];   // (each car's middle behind the front, px)
{ let o = 0; for (const k of CONSIST) { const L = TRAIN_CARS.find((c) => c.kind === k).L; OFF.push(o + L / 2); o += L + CAR_GAP; } }
const LEN = OFF[OFF.length - 1] + TRAIN_CARS.find((c) => c.kind === CONSIST[CONSIST.length - 1]).L / 2;
const HALF = CONSIST.map((k) => TRAIN_CARS.find((c) => c.kind === k).L / 2);   // (each car's half length)
const MOUTH = 24;   // (px of a car out of the portal before it is drawn: its nose clear of the hill's cover, so the cut below has its line)
function train(m, t0) {
  const L = m.line;
  TR = { L, t0, stop: m.stop || 6, leave: m.leave || 8.4, gone: m.gone || 4.6, f0: L.in - 110, f1: L.stop + LEN / 2, f2: L.len + LEN + 40, door: m.door || 7.2, cars: CONSIST.map((k, i) => ({ id: -9000 - i, kind: K.TRAIN, rx: L.x, ry: L.y, ra: L.a, rz: 0, flags: 8, extra: 0, buf: [], d: { c: TRAIN_CARS.findIndex((c) => c.kind === k), tr: -9, n: i + 1, l: -1 } })) };
  C.S.hideMe = true;
  C.S.camPull = innerHeight > innerWidth ? 1.55 : 1.15;   // (pulled back a little: the whole train in the picture - an upright phone most)
  C.S.stageCars = stage;
}
// where the front car's nose is, t seconds in: easing in to the stop, standing, then away
function trainFront(t) {
  if (!TR) return 0;
  if (t <= TR.stop) { const e = Math.max(0, t / TR.stop); return TR.f0 + (TR.f1 - TR.f0) * (1 - (1 - e) * (1 - e) * (1 - e)); }
  if (t <= TR.leave) return TR.f1;
  const e = (t - TR.leave) / TR.gone;
  return TR.f1 + (TR.f2 - TR.f1) * e * e;
}
function stage(cars) {
  if (!TR) return;
  const t = (clock() - TR.t0) / 1000, f = trainFront(t), L = TR.L, ca = Math.cos(L.a), sa = Math.sin(L.a);
  if (f >= TR.f2) { stopTrain(); return; }
  const doors = t >= TR.door - 0.6 && t < TR.leave ? 2 : 0;
  TR.cars.forEach((c, i) => {
    const s = f - OFF[i];
    // (inside a hill: not drawn. Part out of a portal: drawn, and the art engine cuts it at the mouth as it does the
    // server's trains - client/tunnels.js mouthCut, host.js _train - so a car comes out of the hill nose first. It was
    // drawn from its middle's passing the portal: half a car at a time, in chunks - the owner, 12-11)
    if (s + HALF[i] < L.in + MOUTH || s - HALF[i] > L.out - MOUTH) return;
    c.rx = L.x + ca * s; c.ry = L.y + sa * s; c.flags = 8 | doors;
    cars.push(c);
  });
}
function stopTrain() { TR = null; C.S.stageCars = null; C.S.camPull = null; }
