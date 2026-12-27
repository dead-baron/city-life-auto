// PLASMA DUEL (12-24; the owner, 12-23 23:09: "add lightsaber duels to it as well" - docs/QUICKPLAY-PLAN.md): quick
// play's blade duel on its own screen, like the arcade's cabinets (main.js: the 'arcade' overlay; loaded by
// client/arcade.js OTHER - never with the page). Each fighter's blade is the colour of the plasma blade they carry in
// the city (shared/items.js BLADE_COLORS). The server plays the duel (server/systems/deathmatch.js hosts it,
// shared/bladeduel.js) and sends it every tick under the duel's own word; this draws it - the other fighter eased
// between two of the server's steps, your own walking a step ahead of it - and sends your stick, where you face, and
// strike / guard / dash 20 times a second.
//   start({ id, send, close, sfx, mp }) / stop() / update(m)
// Controls, the city's own for a blade: move with W A S D / the arrows or the left stick; you face the mouse or the
// right stick - or, with neither, the other fighter; STRIKE is fire (click, the right trigger), GUARD is block (right
// click or Shift, the left trigger), DASH is the roll (Space, A). On a phone: drag on the left half to move; on the
// right half a tap strikes, a hold guards, a swipe dashes that way - and you face the other fighter.
// The screens: the lobby, the duel, the result (again / leave).
import { fitScreen, shapeScreen } from './arcscreen.js';
import { open as openPad, hintOf } from './vrpad.js';
import { text, panel, banner } from './arcart.js';
import { BD, DRAW, ST, ENDS, unpack, movePlayer } from '../shared/bladeduel.js';
import { BLADE_COLORS } from '../shared/items.js';

export const TOP = 26, W = BD.W, H = BD.H + TOP;
export const BTN = { again: [W / 2 - 92, TOP + 118, 86, 16], leave: [W / 2 + 6, TOP + 118, 86, 16] };
const inBtn = (b, x, y) => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3];
const TOUCH = { holdS: 0.2, swipePx: 22 };   // (the right half on a phone: held this long is a guard, moved this far a dash)
let G = null;

// ---- what the screen works out (no canvas in any of it: test/bladeduelscreen.test.js) ---------------------------------
export const colOf = (i) => BLADE_COLORS[i | 0] || BLADE_COLORS[0];
// where a fighter's blade points just now, and how long it is drawn: across the front in a guard, drawn back in the
// wind-up, sweeping through the arc, low in the recovery, hanging in a stagger
export function bladeAt(q) {
  const half = BD.arc / 2;
  if (q.st === ST.guard) return { a: q.a + Math.PI / 2, len: 13, guard: true };
  if (q.st === ST.wind) return { a: q.a - half - 0.5 * Math.min(1, 1 - q.ts / BD.windS + 0.4), len: 20 };
  if (q.st === ST.swing) return { a: q.a - half + BD.arc * (1 - Math.max(0, q.ts) / BD.swingS), len: BD.reach, sweep: true };
  if (q.st === ST.recover) return { a: q.a + half + 0.35, len: 17 };
  if (q.st === ST.stagger) return { a: q.a + 2.2, len: 13 };
  return { a: q.a + 0.5, len: 18 };
}
// the buttons as the server reads them: 1 the strike, 2 the guard, 4 the dash
export const bitsOf = (c) => (c.fire ? 1 : 0) | (c.guard ? 2 : 0) | (c.dash ? 4 : 0);
export const wonBy = (win, me) => win >= 0 && win !== DRAW && win === me;

export function start(o) {
  stop();
  const cv = document.getElementById('arc-cv'), g = cv.getContext('2d');
  shapeScreen(cv, W, H);
  G = { o, cv, g, st: 'wait', me: 0, names: [], bots: [], cols: [0, 1], line: '', win: -1, leftS: 0, leftAt: 0, A: null, B: null, at: 0, mine: null, c: null, keys: new Set(), aim: null, face: 0, fire: false, guard: false, dashQ: 0, tapQ: 0, swipe: null, touch: false, mv: { id: -1, x0: 0, y0: 0, x: 0, y: 0 }, am: { id: -1, x0: 0, y0: 0, at: 0, moved: false }, mouse: false, pad: null, padAgain: false, sentAt: 0, last: performance.now(), left: false, n: null, fx: [], raf: 0 };
  const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
  G.onKey = (e) => {
    if (e.repeat) return;
    const down = e.type === 'keydown';
    if (down) G.keys.add(e.code); else G.keys.delete(e.code);
    if (down) G.onPad = false;
    if (down && e.code === 'Space') G.dashQ = 2;
    if (down && (e.code === 'Enter' || e.code === 'KeyR') && G.st === 'over') G.o.send({ t: 'duel', a: 'again' });
  };
  G.onDown = (e) => {
    const p = pt(e);
    if (G.st === 'over') { if (inBtn(BTN.again, p.x, p.y)) G.o.send({ t: 'duel', a: 'again' }); else if (inBtn(BTN.leave, p.x, p.y)) G.o.close(); return; }
    if (e.pointerType === 'touch') { G.touch = true; return; }   // (the stick and the right half: vrpad.js)
    G.mouse = true; G.aim = p; if (e.button === 2) G.guard = true; else G.fire = true;
  };
  G.onMove = (e) => {
    const p = pt(e);
    if (e.pointerType === 'touch') return;
    G.mouse = true; G.aim = p;
  };
  G.onUp = (e) => {
    if (e.pointerType === 'touch') return;
    if (e.type === 'pointercancel') { G.fire = false; G.guard = false; } else if (e.button === 2) G.guard = false; else G.fire = false;
  };
  G.onMenu = (e) => e.preventDefault();   // (the right button is the guard, not a menu)
  addEventListener('keydown', G.onKey); addEventListener('keyup', G.onKey);
  cv.addEventListener('pointerdown', G.onDown); cv.addEventListener('pointermove', G.onMove); cv.addEventListener('contextmenu', G.onMenu); addEventListener('pointerup', G.onUp); addEventListener('pointercancel', G.onUp);
  const tick = (now) => {
    if (!G) return;
    G.raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - G.last) / 1000); G.last = now;
    frame(now, dt);
    if (G) draw(now);
  };
  // the right half of the window, read the blade's way (a tap the strike, held the guard, a swipe the dash)
  G.tp = openPad({ cv, W, H, live: () => !!G && G.st === 'play', right: 'zone', hint: 'Left thumb: move.  Right side - tap: strike, hold: guard, swipe: dash.', onRight: {
    down: (e) => { const p = pt(e); G.touch = true; G.am = { id: e.pointerId, x0: p.x, y0: p.y, at: performance.now(), moved: false }; },
    move: (e) => { const p = pt(e); if (!G.am.moved && Math.hypot(p.x - G.am.x0, p.y - G.am.y0) > TOUCH.swipePx) { G.am.moved = true; G.dashQ = 2; G.swipe = Math.atan2(p.y - G.am.y0, p.x - G.am.x0); } },   // (a swipe: the dash, that way)
    up: () => { if (!G.am.moved && performance.now() - G.am.at < TOUCH.holdS * 1000) G.tapQ = 2; G.am.id = -1; },   // (let go quickly, not moved: a strike)
  } });
  G.raf = requestAnimationFrame(tick);
  o.send({ t: 'duel', a: 'state' });
}
export function stop() {
  if (!G) return;
  cancelAnimationFrame(G.raf);
  removeEventListener('keydown', G.onKey); removeEventListener('keyup', G.onKey);
  G.cv.removeEventListener('pointerdown', G.onDown); G.cv.removeEventListener('pointermove', G.onMove); G.cv.removeEventListener('contextmenu', G.onMenu); removeEventListener('pointerup', G.onUp); removeEventListener('pointercancel', G.onUp);
  if (!G.left) G.o.send({ t: 'duel', a: 'leave' });
  shapeScreen(G.cv);
  G.tp.close();
  G = null;
}
// the server's word: where the duel stands (st, me, names, bots, cols, line, win, left) and, every tick, the duel (s)
export function update(m) {
  if (!G || !m) return;
  if (m.close) { G.left = true; G.o.close(); return; }
  if (m.st) {
    if (m.st !== G.st && m.st !== 'over') { G.mine = null; G.A = G.B = null; G.n = null; G.fx.length = 0; if (m.st === 'play' && G.o.sfx) G.o.sfx('ui'); }
    if (m.st === 'over' && G.st !== 'over' && G.o.sfx) G.o.sfx(wonBy(m.win ?? -1, m.me | 0) ? 'good' : 'bad');
    G.st = m.st; G.me = m.me | 0; G.names = m.names || G.names; G.bots = m.bots || G.bots; G.cols = m.cols || G.cols; G.line = m.line || ''; G.win = m.win ?? -1;
    G.leftS = +m.left || 0; G.leftAt = performance.now();
  }
  if (m.s) {
    G.A = G.B; G.B = unpack(m.s); G.at = performance.now();
    const D = G.B, q = D.p[G.me];
    // the blades met, a parry, a block, a touch: sparks where it happened, and its sound
    if (G.n) {
      const mid = { x: (D.p[0].x + D.p[1].x) / 2, y: (D.p[0].y + D.p[1].y) / 2 };
      for (const [k, snd] of [['clash', 'click'], ['parry', 'coin'], ['block', 'click']]) if (D.n[k] > G.n[k]) { G.fx.push({ k, at: G.at, x: mid.x, y: mid.y }); if (G.o.sfx) G.o.sfx(snd); }
      if (D.n.touch > G.n.touch) { const o = D.p[D.last ^ 1] || mid; G.fx.push({ k: 'touch', at: G.at, x: o.x, y: o.y, by: D.last }); if (G.o.sfx) G.o.sfx(D.last === G.me ? 'good' : 'bad'); }
      if (G.fx.length > 8) G.fx.splice(0, G.fx.length - 8);
    }
    G.n = { ...D.n };
    if (!q) return;
    if (!G.mine || D.rest > 0 || q.dashT > 0 || Math.hypot(G.mine.x - q.x, G.mine.y - q.y) > 20) G.mine = { x: q.x, y: q.y };   // (stopped, in a burst, or too far out: the server's place)
    else { G.mine.x += (q.x - G.mine.x) * 0.3; G.mine.y += (q.y - G.mine.y) * 0.3; }
  }
}

// this frame's stick, facing and buttons -> your own step, and 20 times a second the word to the server
function controls(now) {
  const K = G.keys, has = (...c) => c.some((k) => K.has(k));
  let mx = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), my = (has('KeyS', 'ArrowDown') ? 1 : 0) - (has('KeyW', 'ArrowUp') ? 1 : 0);
  let fire = G.fire || has('KeyJ'), guard = G.guard || has('ShiftLeft', 'ShiftRight', 'KeyK'), dash = false, aim = null, again = false;
  if (G.tp.lOn) { mx = G.tp.mx; my = G.tp.my; }
  if (G.am.id >= 0 && !G.am.moved && now - G.am.at >= TOUCH.holdS * 1000) guard = true;   // (the right half held: the guard)
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  let padDash = false;
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes || [], dz = (v) => (Math.abs(v) > 0.22 ? v : 0), B = p.buttons || [];
    if (dz(ax[0] || 0) || dz(ax[1] || 0) || Math.hypot(ax[2] || 0, ax[3] || 0) > 0.4 || (p.buttons || []).some((b) => b && b.pressed)) G.onPad = true;
    if (dz(ax[0] || 0) || dz(ax[1] || 0)) { mx = dz(ax[0] || 0); my = dz(ax[1] || 0); }
    if (Math.hypot(ax[2] || 0, ax[3] || 0) > 0.4) { aim = Math.atan2(ax[3], ax[2]); G.mouse = false; G.aim = null; }
    if (B[7] && B[7].value > 0.3) fire = true;
    if (B[6] && B[6].value > 0.3) guard = true;
    if (B[0] && B[0].pressed) { padDash = true; again = true; }
  }
  if (padDash && !G.pad) G.dashQ = 2;   // (a press, not a hold)
  G.pad = padDash;
  if (G.dashQ > 0) { dash = true; if (G.swipe !== null) { mx = Math.cos(G.swipe); my = Math.sin(G.swipe); } }
  if (G.tapQ > 0) fire = true;
  if (Math.hypot(mx, my) > 0.2) G.face = Math.atan2(my, mx);
  const D = G.B, o = D && D.p[G.me ^ 1], me = G.mine || (D && D.p[G.me]);
  if (aim === null && G.mouse && G.aim && me) aim = Math.atan2(G.aim.y - TOP - me.y, G.aim.x - me.x);
  if (aim === null && o && me) aim = Math.atan2(o.y - me.y, o.x - me.x);   // (no mouse, no stick: you face the other fighter)
  if (aim === null) aim = G.face;
  return { mx, my, aim, fire, guard, dash, again };
}
function frame(now, dt) {
  const c = controls(now);
  if (G.st === 'over') { if (c.again && !G.padAgain) G.o.send({ t: 'duel', a: 'again' }); G.padAgain = c.again; G.dashQ = 0; G.tapQ = 0; G.swipe = null; return; }
  G.padAgain = c.again;
  if (G.st !== 'play' || !G.B) { G.dashQ = 0; G.tapQ = 0; G.swipe = null; return; }
  const D = G.B, q = D.p[G.me];
  if (G.mine && q && D.rest <= 0 && q.dashT <= 0) { const w = { x: G.mine.x, y: G.mine.y, st: q.st, dashT: 0, dvx: 0, dvy: 0 }; movePlayer(w, c.mx, c.my, dt); G.mine.x = w.x; G.mine.y = w.y; }   // (your walk, at its worth in the state the server has you in)
  G.c = c;
  // a press - the dash, a tap's strike - is not lost between two of the server's steps: it is kept until two words have
  // carried it (the server takes a dash on its press, so twice told is still one dash)
  if (now - G.sentAt >= 48) {
    G.sentAt = now;
    G.o.send({ t: 'duel', i: [Math.round(c.mx * 100), Math.round(c.my * 100), Math.round(c.aim * 1000), bitsOf(c)] });
    if (G.dashQ > 0 && --G.dashQ === 0) G.swipe = null;
    if (G.tapQ > 0) G.tapQ--;
  }
}

const lerp = (a, b, k) => a + (b - a) * k;
const nameOf = (i, n = 14) => String(G.names[i] || '').toUpperCase().slice(0, n);
function floor(g) {
  g.fillStyle = '#07060f'; g.fillRect(0, TOP, W, BD.H);
  g.fillStyle = '#12102a';
  for (let x = 0; x <= W; x += 20) g.fillRect(x, TOP, 1, BD.H);
  for (let y = 0; y <= BD.H; y += 19) g.fillRect(0, TOP + y, W, 1);
  g.fillStyle = '#1c1840'; g.fillRect(W / 2, TOP, 1, BD.H);
  g.fillStyle = '#5a48c8'; g.fillRect(0, TOP, W, 1); g.fillRect(0, H - 1, W, 1); g.fillRect(0, TOP, 1, BD.H); g.fillRect(W - 1, TOP, 1, BD.H);
  for (let i = 0; i < 2; i++) { g.fillStyle = '#231e52'; g.fillRect(Math.round(ENDS[i].x - 9), Math.round(TOP + ENDS[i].y - 9), 18, 18); g.fillStyle = '#07060f'; g.fillRect(Math.round(ENDS[i].x - 7), Math.round(TOP + ENDS[i].y - 7), 14, 14); }
}
function board(g, D) {
  g.fillStyle = '#0a0918'; g.fillRect(0, 0, W, TOP);
  for (let i = 0; i < 2; i++) {
    const C = colOf(G.cols[i]), al = i ? 'r' : 'l', x = i ? W - 4 : 4, sc = D ? D.p[i].score : 0;
    text(g, nameOf(i) || (i ? '...' : ''), x, 4, C.c, 1, al);
    text(g, i === G.me ? 'YOU' : G.bots[i] ? 'BOT' : '', x, 14, i === G.me ? '#fff' : '#556', 1, al);
    for (let n = 0; n < BD.to; n++) { g.fillStyle = n < sc ? C.c : '#1c1a36'; g.fillRect(i ? W / 2 + 10 + n * 8 : W / 2 - 16 - n * 8, 6, 6, 10); if (n < sc) { g.fillStyle = C.core; g.fillRect((i ? W / 2 + 10 + n * 8 : W / 2 - 16 - n * 8) + 2, 8, 2, 6); } }
  }
  const left = D ? Math.max(0, Math.ceil(BD.matchS - D.t)) : BD.matchS;
  text(g, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, W / 2, 18, left <= 20 ? '#ff6a6a' : '#667', 1, 'c');
}
// a blade: a line of its colour with a white-hot middle, from the body's edge along angle a
function blade(g, x, y, a, len, C, thick = 2) {
  const c = Math.cos(a), s = Math.sin(a);
  g.fillStyle = C.c;
  for (let n = BD.R - 1; n <= BD.R + len; n += 1.5) g.fillRect(Math.round(x + c * n) - thick / 2, Math.round(y + s * n) - thick / 2, thick + 1, thick + 1);
  g.fillStyle = C.core;
  for (let n = BD.R + 1; n <= BD.R + len - 1; n += 2) g.fillRect(Math.round(x + c * n), Math.round(y + s * n), 1, 1);
}
function fighters(g, now) {
  const D = G.B, A = G.A, k = A ? Math.min(1.5, (now - G.at) / 50) : 1;
  for (let i = 0; i < 2; i++) {
    const q = D.p[i], a = A ? A.p[i] : q, C = colOf(G.cols[i]);
    const mine = i === G.me && G.mine && D.rest <= 0, x = mine ? G.mine.x : lerp(a.x, q.x, Math.min(1, k)), y = mine ? G.mine.y : lerp(a.y, q.y, Math.min(1, k));
    const X = Math.round(x), Y = Math.round(TOP + y), stag = q.st === ST.stagger;
    if (q.dashT > 0 || q.st === ST.dash) { g.fillStyle = 'rgba(255,255,255,.14)'; for (let n = 1; n <= 3; n++) g.fillRect(Math.round(x - (q.x - a.x) * n * 0.9) - 5, Math.round(TOP + y - (q.y - a.y) * n * 0.9) - 5, 10, 10); }   // (the burst's trail)
    g.fillStyle = stag && Math.floor(now / 80) % 2 ? '#3a3a4a' : '#20203a'; g.fillRect(X - 7, Y - 5, 14, 10); g.fillRect(X - 5, Y - 7, 10, 14);
    g.fillStyle = stag ? '#8a8aa0' : '#c8cce0'; g.fillRect(X - 5, Y - 4, 10, 8); g.fillRect(X - 4, Y - 5, 8, 10);
    g.fillStyle = C.c; g.fillRect(X - 2, Y - 2, 4, 4);
    const b = bladeAt(q);
    if (b.sweep) { for (let n = 1; n <= 3; n++) { g.fillStyle = `rgba(255,255,255,${0.28 - n * 0.07})`; const aa = b.a - n * 0.28, c = Math.cos(aa), s = Math.sin(aa); for (let r = BD.R + 4; r <= BD.R + b.len; r += 3) g.fillRect(Math.round(x + c * r) - 1, Math.round(TOP + y + s * r) - 1, 3, 3); } }   // (the sweep's wake)
    if (b.guard) { blade(g, x - Math.cos(b.a) * 6 + Math.cos(q.a) * 9, TOP + y - Math.sin(b.a) * 6 + Math.sin(q.a) * 9, b.a, b.len, C, 3); blade(g, x + Math.cos(b.a) * 6 + Math.cos(q.a) * 9, TOP + y + Math.sin(b.a) * 6 + Math.sin(q.a) * 9, b.a + Math.PI, b.len, C, 3); }   // (across the front)
    else blade(g, x, TOP + y, b.a, b.len, C);
    if (i === G.me) { g.fillStyle = '#fff'; g.fillRect(X - 2, Y - 13, 5, 1); g.fillRect(X - 1, Y - 12, 3, 1); g.fillRect(X, Y - 11, 1, 1); }
    // what they have left: the guard's time while it is up, the dash coming back
    if (i === G.me) {
      if (q.st === ST.guard) { g.fillStyle = '#334'; g.fillRect(X - 8, Y + 11, 16, 2); g.fillStyle = C.c; g.fillRect(X - 8, Y + 11, Math.round(16 * Math.max(0, 1 - q.guardT / BD.guardS)), 2); }
      else if (q.dashRest > 0) { g.fillStyle = '#334'; g.fillRect(X - 8, Y + 11, 16, 2); g.fillStyle = '#889'; g.fillRect(X - 8, Y + 11, Math.round(16 * (1 - q.dashRest / BD.dashRestS)), 2); }
    }
  }
}
function sparks(g, now) {
  for (const f of G.fx) {
    const age = (now - f.at) / 1000;
    if (age > 0.45) continue;
    const n = f.k === 'touch' ? 14 : f.k === 'parry' ? 12 : 8, r = 4 + age * (f.k === 'touch' ? 60 : 44);
    for (let i = 0; i < n; i++) {
      const a = i * 2.399 + (f.at % 7), d = r * (0.5 + ((i * 37) % 10) / 20);
      g.fillStyle = f.k === 'touch' ? colOf(G.cols[f.by | 0]).c : i % 2 ? '#fff' : f.k === 'parry' ? '#ffd23a' : '#bfe6ff';
      g.fillRect(Math.round(f.x + Math.cos(a) * d), Math.round(TOP + f.y + Math.sin(a) * d), age < 0.2 ? 2 : 1, age < 0.2 ? 2 : 1);
    }
  }
}
function lobby(g, now) {
  const left = Math.max(0, Math.ceil(G.leftS - (now - G.leftAt) / 1000));
  panel(g, W / 2 - 120, TOP + 34, 240, 124, '#5a48c8');
  text(g, 'PLASMA DUEL', W / 2, TOP + 44, colOf(G.cols[G.me]).c, 3, 'c', false);
  text(g, left > 0 ? `STARTS IN ${left}` : 'STARTING', W / 2, TOP + 68, '#ffd23a', 2, 'c');
  text(g, `BLADE AGAINST BLADE - FIRST TO ${BD.to} TOUCHES`, W / 2, TOP + 86, '#aab', 1, 'c');
  for (let i = 0; i < 2; i++) { const nm = nameOf(i, 18), C = colOf(G.cols[i]); g.fillStyle = nm ? C.c : '#334'; g.fillRect(W / 2 - 100, TOP + 100 + i * 11, 5, 5); text(g, nm ? nm + (i === G.me ? ' - YOU' : '') : 'A FENCER, IF NOBODY COMES', W / 2 - 91, TOP + 100 + i * 11, nm ? (i === G.me ? '#fff' : C.c) : '#556', 1); }
  text(g, 'STRIKE - GUARD - DASH. A GUARD RAISED JUST IN TIME', W / 2, TOP + 128, '#667', 1, 'c');
  text(g, 'IS A PARRY: THEY STAGGER, YOU STRIKE', W / 2, TOP + 138, '#667', 1, 'c');
}
function result(g) {
  panel(g, W / 2 - 104, TOP + 52, 208, 90, '#5a48c8');
  const dr = G.win === DRAW, won = wonBy(G.win, G.me);
  text(g, dr ? 'A DRAW' : won ? 'YOU WIN' : 'YOU LOSE', W / 2, TOP + 62, dr ? '#aab' : won ? '#8aff6a' : '#ff6a6a', 3, 'c', false);
  text(g, String(G.line).toUpperCase().slice(0, 46), W / 2, TOP + 92, '#aab', 1, 'c');
  for (const [k2, s] of [['again', `AGAIN${hintOf(G, 'ENTER', 'A')}`], ['leave', `LEAVE${hintOf(G, 'ESC', 'B')}`]]) { const b = BTN[k2]; panel(g, b[0], b[1], b[2], b[3], '#3ae0ff'); text(g, s, b[0] + b[2] / 2, b[1] + 5, '#3ae0ff', 1, 'c'); }
}
function draw(now) {
  const g = G.g;
  fitScreen(G.cv, g, W, H, true);
  floor(g);
  const D = G.B;
  board(g, D);
  if (D) { fighters(g, now); sparks(g, now); }
  if (G.st === 'wait') lobby(g, now);
  else if (G.st === 'over') result(g);
  else if (D) {
    if (D.rest > 0 && D.n.touch > 0) banner(g, W, TOP + 30, D.last === G.me ? 'A TOUCH - YOURS' : `A TOUCH - ${nameOf(D.last, 12)}`, D.last === G.me ? '#8aff6a' : '#ff6a6a');
    else if (D.t < 2.4) { banner(g, W, TOP + 30, 'EN GARDE', '#ffd23a'); if (G.line) banner(g, W, TOP + 46, String(G.line).toUpperCase().slice(0, 60), '#aab'); }
    const q = D.p[G.me];
    if (q && q.st === ST.stagger) text(g, 'PARRIED', Math.round(G.mine ? G.mine.x : q.x), TOP + Math.round(G.mine ? G.mine.y : q.y) - 22, '#ffd23a', 1, 'c');
    if (!(G.touch || G.tp.on)) text(g, G.onPad ? 'STRIKE: RT   GUARD: LT   DASH: A' : 'STRIKE: CLICK   GUARD: RIGHT CLICK / SHIFT   DASH: SPACE', W / 2, H - 9, '#3a3a5a', 1, 'c', false);   // (a touch screen: the line under the screen says it - vrpad.js)
  }
}
export const _test = { frame, draw, get G() { return G; } };
