// VR DUEL (12-23; DECISIONS "VR in-game: arcade machine duel"): the headset's view at an arcade's VR rig - a laser duel
// in a small neon arena, on its own screen like the arcade's cabinets (main.js: the 'arcade' overlay; loaded by
// client/arcade.js OTHER). The server plays the duel (server/systems/vrduel.js, shared/vrduel.js) and sends it every
// tick; this draws it - the other player and the bolts eased between two of the server's steps, your own figure a
// step ahead of it (movePlayer, from your stick as you move it) - and sends your stick, aim and trigger 20 times a second.
//   start({ id, best, send, close, sfx, mp }) / stop() / update(m)
// Controls: move with W A S D / the arrows or the left stick; aim with the mouse or the right stick and fire with a
// click, Space or the right trigger. On a phone: the game's own sticks (vrpad.js, 12-27) - the left half of the window
// the move stick, the right half the aim stick, pushed out to its ring it fires. With no aim of your own (keys only) you fire the way you last moved.
// The screens: waiting for a challenger (T or the button: the trainer), the duel, the result (again / leave).
import { fitScreen, shapeScreen } from './arcscreen.js';
import { open as openPad, hintOf } from './vrpad.js';
import { text, panel, banner } from './arcart.js';
import { DUEL, WALLS, SPAWN, unpack, movePlayer } from '../shared/vrduel.js';

const W = DUEL.W, H = DUEL.H + 24, TOP = 24;   // (the score bar over the arena)
const COL = ['#3ae0ff', '#ff4ad2'], DIM = ['#12606e', '#6e1c5c'];
let G = null;
const BTN = { cpu: [W / 2 - 62, TOP + 118, 124, 16], again: [W / 2 - 96, TOP + 122, 88, 16], leave: [W / 2 + 8, TOP + 122, 88, 16] };
const inBtn = (b, x, y) => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3];

export function start(o) {
  stop();
  const cv = document.getElementById('arc-cv'), g = cv.getContext('2d');
  shapeScreen(cv, W, H);   // (its own shape: it was squeezed into the cabinets' - arcscreen.js)
  G = { o, cv, g, st: 'wait', me: 0, names: [null, null], line: '', win: -1, A: null, B: null, at: 0, mine: null, keys: new Set(), aim: null, face: 0, fire: false, mv: { id: -1, x0: 0, y0: 0, x: 0, y: 0 }, am: { id: -1 }, mouse: false, sentAt: 0, last: performance.now(), left: false };
  const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
  G.onKey = (e) => {
    if (e.repeat) return;
    const down = e.type === 'keydown';
    if (down) G.keys.add(e.code); else G.keys.delete(e.code);
    if (down) G.onPad = false;
    if (down && e.code === 'KeyT' && G.st === 'wait') G.o.send({ t: 'duel', a: 'cpu' });
    if (down && (e.code === 'Enter' || e.code === 'KeyR') && G.st === 'over') G.o.send({ t: 'duel', a: 'again' });
  };
  G.onDown = (e) => {
    const p = pt(e);
    if (G.st === 'wait' && inBtn(BTN.cpu, p.x, p.y)) { G.o.send({ t: 'duel', a: 'cpu' }); return; }
    if (G.st === 'over') { if (inBtn(BTN.again, p.x, p.y)) G.o.send({ t: 'duel', a: 'again' }); else if (inBtn(BTN.leave, p.x, p.y)) G.o.close(); return; }
    if (e.pointerType === 'touch') return;   // (the sticks: vrpad.js)
    G.mouse = true; G.onPad = false; G.aim = p; G.fire = true;
  };
  G.onMove = (e) => {
    const p = pt(e);
    if (e.pointerType === 'touch') return;
    G.mouse = true; G.aim = p;
  };
  G.onUp = (e) => {
    if (e.pointerType !== 'touch') G.fire = false;
  };
  addEventListener('keydown', G.onKey); addEventListener('keyup', G.onKey);
  cv.addEventListener('pointerdown', G.onDown); cv.addEventListener('pointermove', G.onMove); addEventListener('pointerup', G.onUp); addEventListener('pointercancel', G.onUp);
  const tick = (now) => {
    if (!G) return;
    G.raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - G.last) / 1000); G.last = now;
    frame(now, dt);
    if (G) draw(now);
  };
  G.tp = openPad({ cv, W, H, live: () => !!G && G.st === 'play' });
  G.raf = requestAnimationFrame(tick);
  o.send({ t: 'duel', a: 'state' });
}
export function stop() {
  if (!G) return;
  cancelAnimationFrame(G.raf);
  removeEventListener('keydown', G.onKey); removeEventListener('keyup', G.onKey);
  G.cv.removeEventListener('pointerdown', G.onDown); G.cv.removeEventListener('pointermove', G.onMove); removeEventListener('pointerup', G.onUp); removeEventListener('pointercancel', G.onUp);
  if (!G.left) G.o.send({ t: 'duel', a: 'leave' });
  shapeScreen(G.cv);
  G.tp.close();
  G = null;
}
// the server's word: where the duel stands (st, me, names, line, win) and, every tick, the duel itself (s)
export function update(m) {
  if (!G || !m) return;
  if (m.close) { G.left = true; G.o.close(); return; }
  if (m.st) {
    if (m.st === 'play' && G.st !== 'play') { G.mine = null; G.A = G.B = null; if (G.o.sfx) G.o.sfx('ui'); }
    G.st = m.st; G.me = m.me | 0; G.names = m.names || G.names; G.line = m.line || ''; G.win = m.win ?? -1;
  }
  if (m.s) {
    G.A = G.B; G.B = unpack(m.s); G.at = performance.now();
    const q = G.B.p[G.me];
    if (!G.mine || q.down > 0 || Math.hypot(G.mine.x - q.x, G.mine.y - q.y) > 24) G.mine = { x: q.x, y: q.y };   // (back at your end, or too far out: the server's place)
    else { G.mine.x += (q.x - G.mine.x) * 0.25; G.mine.y += (q.y - G.mine.y) * 0.25; }                          // (eased toward it, a step behind your stick)
  }
}

// this frame's stick, aim and trigger -> your own step, and 20 times a second the word to the server
function controls() {
  const K = G.keys, has = (...c) => c.some((k) => K.has(k));
  let mx = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), my = (has('KeyS', 'ArrowDown') ? 1 : 0) - (has('KeyW', 'ArrowUp') ? 1 : 0);
  let fire = G.fire || has('Space'), aim = null, again = false;
  const T = G.tp;
  if (T.lOn) { mx = T.mx; my = T.my; }
  if (T.rOn) { G.mouse = false; G.aim = null; if (T.aim !== null) aim = T.aim; if (T.fire) fire = true; }
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes || [], dz = (v) => (Math.abs(v) > 0.22 ? v : 0);
    if (dz(ax[0] || 0) || dz(ax[1] || 0) || Math.hypot(ax[2] || 0, ax[3] || 0) > 0.4 || (p.buttons || []).some((b) => b && b.pressed)) G.onPad = true;
    if (dz(ax[0] || 0) || dz(ax[1] || 0)) { mx = dz(ax[0] || 0); my = dz(ax[1] || 0); }
    if (Math.hypot(ax[2] || 0, ax[3] || 0) > 0.4) { aim = Math.atan2(ax[3], ax[2]); G.mouse = false; G.aim = null; }
    if ((p.buttons[7] && p.buttons[7].value > 0.3) || (p.buttons[0] && p.buttons[0].pressed)) fire = true;
    if (G.st === 'wait' && p.buttons[3] && p.buttons[3].pressed) G.o.send({ t: 'duel', a: 'cpu' });
    if (p.buttons[0] && p.buttons[0].pressed) again = true;
  }
  if (Math.hypot(mx, my) > 0.2) G.face = Math.atan2(my, mx);
  if (aim === null && G.aim && G.mine) aim = Math.atan2(G.aim.y - TOP - G.mine.y, G.aim.x - G.mine.x);
  if (aim === null) aim = G.padAim ?? G.face;
  G.padAim = aim;
  return { mx, my, aim, fire, again };
}
function frame(now, dt) {
  const c = controls();
  if (G.st === 'over' && c.again && !G.padAgain) G.o.send({ t: 'duel', a: 'again' });   // (the pad's own "again": a press, not a hold - there was none, 12-27)
  G.padAgain = c.again;
  if (G.st !== 'play' || !G.B) return;
  const q = G.B.p[G.me];
  if (G.mine && q.down <= 0) movePlayer(G.mine, c.mx, c.my, dt);
  G.c = c;
  if (now - G.sentAt >= 48) { G.sentAt = now; G.o.send({ t: 'duel', i: [Math.round(c.mx * 100), Math.round(c.my * 100), Math.round(c.aim * 1000), c.fire ? 1 : 0] }); }
}

const lerp = (a, b, k) => a + (b - a) * k;
function draw(now) {
  const g = G.g;
  fitScreen(G.cv, g, W, H, true);
  g.fillStyle = '#05060f'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0c1030';
  for (let x = 0; x <= W; x += 20) g.fillRect(x, TOP, 1, DUEL.H);
  for (let y = 0; y <= DUEL.H; y += 20) g.fillRect(0, TOP + y, W, 1);
  g.fillStyle = '#7a4aff'; g.fillRect(0, TOP, W, 1); g.fillRect(0, H - 1, W, 1); g.fillRect(0, TOP, 1, DUEL.H); g.fillRect(W - 1, TOP, 1, DUEL.H);
  for (let i = 0; i < 2; i++) { g.fillStyle = DIM[i]; g.fillRect(Math.round(SPAWN[i].x - 9), Math.round(TOP + SPAWN[i].y - 9), 18, 18); g.fillStyle = '#05060f'; g.fillRect(Math.round(SPAWN[i].x - 7), Math.round(TOP + SPAWN[i].y - 7), 14, 14); }
  for (const [x0, y0, x1, y1] of WALLS) { g.fillStyle = '#2a1c6a'; g.fillRect(x0, TOP + y0, x1 - x0, y1 - y0); g.fillStyle = '#7a5aff'; g.fillRect(x0, TOP + y0, x1 - x0, 1); g.fillRect(x0, TOP + y0, 1, y1 - y0); g.fillStyle = '#160e3a'; g.fillRect(x0, TOP + y1 - 1, x1 - x0, 1); g.fillRect(x1 - 1, TOP + y0, 1, y1 - y0); }
  const D = G.B, A = G.A, k = D && A ? Math.min(1.5, (now - G.at) / 50) : 1;
  const sc = D ? D.p.map((q) => q.score) : [0, 0];
  // the score bar: your side on the left in your colour
  for (let i = 0; i < 2; i++) {
    const al = i ? 'r' : 'l', x = i ? W - 4 : 4, nm = String(G.names[i] || (i ? '...' : '')).toUpperCase().slice(0, 14);
    text(g, nm, x, 4, COL[i], 1, al); text(g, i === G.me ? 'YOU' : '', x, 13, '#889', 1, al);
    for (let n = 0; n < DUEL.to; n++) { g.fillStyle = n < sc[i] ? COL[i] : '#1c2040'; g.fillRect(i ? W / 2 + 8 + n * 7 : W / 2 - 13 - n * 7, 7, 5, 9); }
  }
  if (D) {
    const left = Math.max(0, Math.ceil(DUEL.matchS - D.t));
    text(g, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, W / 2, 16, left <= 20 ? '#ff6a6a' : '#667', 1, 'c');
    for (const b of D.bolts) {
      const x = b.x + b.vx * (k - 1) * 0.05, y = b.y + b.vy * (k - 1) * 0.05, l = Math.hypot(b.vx, b.vy) || 1;
      g.fillStyle = COL[b.by];
      for (let n = 0; n < 4; n++) g.fillRect(Math.round(x - b.vx / l * n * 1.6) - 1, Math.round(TOP + y - b.vy / l * n * 1.6) - 1, n ? 2 : 3, n ? 2 : 3);
    }
    for (let i = 0; i < 2; i++) {
      const q = D.p[i], a = A ? A.p[i] : q;
      if (q.down > 0) { if (Math.floor(now / 90) % 2) { g.fillStyle = DIM[i]; g.fillRect(Math.round(q.x) - 5, Math.round(TOP + q.y) - 1, 10, 2); g.fillRect(Math.round(q.x) - 1, Math.round(TOP + q.y) - 5, 2, 10); } continue; }
      const mine = i === G.me && G.mine, x = mine ? G.mine.x : a.down > 0 ? q.x : lerp(a.x, q.x, Math.min(1, k)), y = mine ? G.mine.y : a.down > 0 ? q.y : lerp(a.y, q.y, Math.min(1, k));
      const ang = mine && G.c ? G.c.aim : q.a, X = Math.round(x), Y = Math.round(TOP + y);
      if (q.safe > 0 && Math.floor(now / 110) % 2) continue;   // (just back: safe, blinking)
      g.fillStyle = DIM[i]; g.fillRect(X - 7, Y - 5, 14, 10); g.fillRect(X - 5, Y - 7, 10, 14);
      g.fillStyle = COL[i]; g.fillRect(X - 5, Y - 4, 10, 8); g.fillRect(X - 4, Y - 5, 8, 10);
      g.fillStyle = '#05060f'; g.fillRect(X - 2, Y - 2, 4, 4);
      g.fillStyle = '#fff';
      for (let n = 6; n <= 12; n += 2) g.fillRect(Math.round(x + Math.cos(ang) * n) - 1, Math.round(TOP + y + Math.sin(ang) * n) - 1, 2, 2);
    }
  }
  if (G.st === 'wait') {
    panel(g, W / 2 - 100, TOP + 52, 200, 92, '#7a4aff');
    text(g, 'VR DUEL', W / 2, TOP + 60, '#ff4ad2', 3, 'c', false);
    text(g, 'WAITING FOR A CHALLENGER', W / 2, TOP + 88, '#aab', 1, 'c');
    text(g, `FIRST TO ${DUEL.to} TAGS`, W / 2, TOP + 100, '#667', 1, 'c');
    const b = BTN.cpu; panel(g, b[0], b[1], b[2], b[3], '#3ae0ff'); text(g, `DUEL THE TRAINER${hintOf(G, 'T', 'Y')}`, W / 2, b[1] + 5, '#3ae0ff', 1, 'c');
  } else if (G.st === 'over') {
    panel(g, W / 2 - 104, TOP + 60, 208, 84, '#7a4aff');
    const won = G.win === G.me, draw2 = G.win > 1;
    text(g, draw2 ? 'A DRAW' : won ? 'YOU WIN' : 'YOU LOSE', W / 2, TOP + 70, draw2 ? '#aab' : won ? '#8aff6a' : '#ff6a6a', 3, 'c', false);
    text(g, String(G.line).toUpperCase().slice(0, 44), W / 2, TOP + 100, '#aab', 1, 'c');
    for (const [k2, s] of [['again', `AGAIN${hintOf(G, 'ENTER', 'A')}`], ['leave', `LEAVE${hintOf(G, 'ESC', 'B')}`]]) { const b = BTN[k2]; panel(g, b[0], b[1], b[2], b[3], '#3ae0ff'); text(g, s, b[0] + b[2] / 2, b[1] + 5, '#3ae0ff', 1, 'c'); }
  } else if (D && D.t < 1.6) banner(g, W, TOP + 90, 'FIGHT', '#ffd23a');
}
export const _test = { W, H, TOP, BTN, get G() { return G; } };
