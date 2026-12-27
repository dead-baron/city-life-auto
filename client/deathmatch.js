// DEATHMATCH and TEAM DEATHMATCH (12-24; the owner's go of 12-23 23:09 - "death matches ... team death matches",
// docs/QUICKPLAY-PLAN.md): quick play's arena for six, on its own screen like the arcade's cabinets (main.js: the
// 'arcade' overlay; loaded by client/arcade.js OTHER - never with the page). The server plays the match
// (server/systems/deathmatch.js, shared/deathmatch.js) and sends it every tick, under the duel's own word; this draws
// it - the others and the bolts eased between two of the server's steps, your own figure a step ahead of it
// (movePlayer, from your stick as you move it) - and sends your stick, aim and trigger 20 times a second.
//   start({ id, send, close, sfx, mp }) / stop() / update(m)
// Controls, the duel's: move with W A S D / the arrows or the left stick; aim with the mouse or the right stick and
// fire with a click, Space or the right trigger. On a phone: drag on the left half to move; touch the right half to
// aim there and fire while you hold. With no aim of your own (keys only) you fire the way you last moved.
// The screens: the lobby (who is in, the count to the start), the match - with a line for each tag as it happens, who
// tagged whom - and the result with its board (again / leave).
import { fitScreen, shapeScreen } from './arcscreen.js';
import { text, panel, banner } from './arcart.js';
import { DM, DRAW, WALLS, SPAWNS, unpack, movePlayer } from '../shared/deathmatch.js';

export const TOP = 28, W = DM.W, H = DM.H + TOP;   // (the board over the arena)
const COL = ['#3ae0ff', '#ff4ad2', '#ffd23a', '#8aff6a', '#ff8a3a', '#b08aff'];
const DIM = ['#12606e', '#6e1c5c', '#6e5a12', '#2e6e22', '#6e3a12', '#4a3a7a'];
const SIDE = ['CYAN', 'MAGENTA'];
const FEED = { n: 4, s: 3.5 };   // (the feed: so many lines at the most, each this long)
export const BTN = { again: [W / 2 - 96, TOP + 208, 88, 16], leave: [W / 2 + 8, TOP + 208, 88, 16] };
const inBtn = (b, x, y) => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3];
let G = null;

// ---- what the screen works out (no canvas in any of it: test/deathmatchscreen.test.js) --------------------------------
// seat i's colour: its own, or its team's (seats turn about: shared/deathmatch.js newMatch)
export const hueOf = (teams, i, M) => (teams ? (M && M.p[i] ? M.p[i].team : i % 2) : i) % COL.length;
// the board's cells along the top: everyone for themselves, six in a row and the clock at the end; teams, a side at each
// end and the two totals between them
export function cells(teams, n = DM.seats) {
  const out = [];
  if (!teams) { const w = Math.floor((W - 48) / n); for (let i = 0; i < n; i++) out.push({ i, x: i * w, w }); return out; }
  const w = 64, side = [0, 0];
  for (let i = 0; i < n; i++) { const t = i % 2, k = side[t]++; out.push({ i, x: t ? W - w * (Math.ceil(n / 2) - k) + (n % 2 ? w : 0) : k * w, w }); }
  return out;
}
// the result's board: best first (points, then the fewer times tagged, then the seat)
export function ranked(M) {
  return M.p.map((q, i) => ({ i, score: q.score, tagged: q.tagged, team: q.team })).sort((a, b) => b.score - a.score || a.tagged - b.tagged || a.i - b.i);
}
// did this seat win (a draw: nobody)
export const wonBy = (M, teams, win, i) => win >= 0 && win !== DRAW && !!M && !!M.p[i] && (teams ? M.p[i].team === win : i === win);
// the result's headline
export function headline(M, teams, win, me) {
  if (win === DRAW) return ['A DRAW', '#aab'];
  const won = wonBy(M, teams, win, me);
  return [teams ? (won ? 'YOUR TEAM WINS' : 'YOUR TEAM LOSES') : won ? 'YOU WIN' : 'YOU LOSE', won ? '#8aff6a' : '#ff6a6a'];
}
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function start(o) {
  stop();
  const cv = document.getElementById('arc-cv'), g = cv.getContext('2d');
  shapeScreen(cv, W, H);
  G = { o, cv, g, st: 'wait', me: 0, names: [], bots: [], teams: 0, mode: 'dm', line: '', win: -1, leftS: 0, leftAt: 0, A: null, B: null, at: 0, mine: null, c: null, keys: new Set(), aim: null, face: 0, fire: false, mv: { id: -1, x0: 0, y0: 0, x: 0, y: 0 }, am: { id: -1 }, mouse: false, padAim: null, padAgain: false, sentAt: 0, last: performance.now(), left: false, myScore: 0, myTagged: 0, feed: [], raf: 0 };
  const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
  G.onKey = (e) => {
    if (e.repeat) return;
    const down = e.type === 'keydown';
    if (down) G.keys.add(e.code); else G.keys.delete(e.code);
    if (down && (e.code === 'Enter' || e.code === 'KeyR') && G.st === 'over') G.o.send({ t: 'duel', a: 'again' });
  };
  G.onDown = (e) => {
    const p = pt(e);
    if (G.st === 'over') { if (inBtn(BTN.again, p.x, p.y)) G.o.send({ t: 'duel', a: 'again' }); else if (inBtn(BTN.leave, p.x, p.y)) G.o.close(); return; }
    if (e.pointerType === 'touch') {
      if (p.x < W / 2 && G.mv.id < 0) G.mv = { id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y };
      else if (G.am.id < 0) { G.am = { id: e.pointerId }; G.aim = p; G.fire = true; }
    } else { G.mouse = true; G.aim = p; G.fire = true; }
  };
  G.onMove = (e) => {
    const p = pt(e);
    if (e.pointerType === 'touch') { if (e.pointerId === G.mv.id) { G.mv.x = p.x; G.mv.y = p.y; } else if (e.pointerId === G.am.id) G.aim = p; }
    else { G.mouse = true; G.aim = p; }
  };
  G.onUp = (e) => {
    if (e.pointerType === 'touch') { if (e.pointerId === G.mv.id) G.mv.id = -1; else if (e.pointerId === G.am.id) { G.am.id = -1; G.fire = false; } }
    else G.fire = false;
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
  G = null;
}
// the server's word: where the match stands (st, me, names, bots, teams, mode, line, win, left) and, every tick, the
// match itself (s)
export function update(m) {
  if (!G || !m) return;
  if (m.close) { G.left = true; G.o.close(); return; }
  if (m.st) {
    if (m.st !== G.st && m.st !== 'over') { G.mine = null; G.A = G.B = null; G.myScore = 0; G.myTagged = 0; G.feed.length = 0; if (m.st === 'play' && G.o.sfx) G.o.sfx('ui'); }   // (a lobby, or a new match: nothing of the last one)
    if (m.st === 'over' && G.st !== 'over' && G.o.sfx) G.o.sfx(wonBy(m.s ? unpack(m.s) : G.B, !!m.teams, m.win ?? -1, m.me | 0) ? 'good' : 'bad');
    G.st = m.st; G.me = m.me | 0; G.names = m.names || G.names; G.bots = m.bots || G.bots; G.teams = m.teams ? 1 : 0; G.mode = m.mode || G.mode; G.line = m.line || ''; G.win = m.win ?? -1;
    G.leftS = +m.left || 0; G.leftAt = performance.now();
  }
  if (m.s) {
    G.A = G.B; G.B = unpack(m.s); G.at = performance.now();
    if (G.A) G.B.p.forEach((p, i) => { const a = G.A.p[i]; if (a && p.tagged > a.tagged && p.by >= 0) { G.feed.push({ at: G.at, who: p.by, whom: i }); if (G.feed.length > FEED.n) G.feed.shift(); } });   // (a tag: a line of the feed)
    const q = G.B.p[G.me];
    if (!q) return;
    if (!G.mine || q.down > 0 || Math.hypot(G.mine.x - q.x, G.mine.y - q.y) > 24) G.mine = { x: q.x, y: q.y };   // (back at a spawn, or too far out: the server's place)
    else { G.mine.x += (q.x - G.mine.x) * 0.25; G.mine.y += (q.y - G.mine.y) * 0.25; }                          // (eased toward it, a step behind your stick)
    if (G.st === 'play' && G.o.sfx) { if (q.score > G.myScore) G.o.sfx('coin'); if (q.tagged > G.myTagged) G.o.sfx('bad'); }
    G.myScore = q.score; G.myTagged = q.tagged;
  }
}

// this frame's stick, aim and trigger -> your own step, and 20 times a second the word to the server
function controls() {
  const K = G.keys, has = (...c) => c.some((k) => K.has(k));
  let mx = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), my = (has('KeyS', 'ArrowDown') ? 1 : 0) - (has('KeyW', 'ArrowUp') ? 1 : 0);
  let fire = G.fire || has('Space'), aim = null, again = false;
  if (G.mv.id >= 0) { const dx = G.mv.x - G.mv.x0, dy = G.mv.y - G.mv.y0, l = Math.hypot(dx, dy); if (l > 3) { mx = dx / Math.max(l, 22); my = dy / Math.max(l, 22); } }
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes || [], dz = (v) => (Math.abs(v) > 0.22 ? v : 0);
    if (dz(ax[0] || 0) || dz(ax[1] || 0)) { mx = dz(ax[0] || 0); my = dz(ax[1] || 0); }
    if (Math.hypot(ax[2] || 0, ax[3] || 0) > 0.4) { aim = Math.atan2(ax[3], ax[2]); G.mouse = false; G.aim = null; }
    if ((p.buttons[7] && p.buttons[7].value > 0.3) || (p.buttons[0] && p.buttons[0].pressed)) fire = true;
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
  if (G.st === 'over') { if (c.again && !G.padAgain) G.o.send({ t: 'duel', a: 'again' }); G.padAgain = c.again; return; }   // (the pad's own "again": a press, not a hold)
  G.padAgain = c.again;
  if (G.st !== 'play' || !G.B) return;
  const q = G.B.p[G.me];
  if (G.mine && q && q.down <= 0) movePlayer(G.mine, c.mx, c.my, dt);
  G.c = c;
  if (now - G.sentAt >= 48) { G.sentAt = now; G.o.send({ t: 'duel', i: [Math.round(c.mx * 100), Math.round(c.my * 100), Math.round(c.aim * 1000), c.fire ? 1 : 0] }); }
}

const lerp = (a, b, k) => a + (b - a) * k;
const nameOf = (i, n = 12) => String(G.names[i] || '').toUpperCase().slice(0, n);
function board(g, D) {
  const T = !!G.teams, n = D ? D.p.length : DM.seats;
  g.fillStyle = '#080a1c'; g.fillRect(0, 0, W, TOP);
  for (const c of cells(T, n)) {
    const q = D && D.p[c.i], h = hueOf(T, c.i, D), me = c.i === G.me, down = !!q && q.down > 0;
    g.fillStyle = me ? COL[h] : DIM[h]; g.fillRect(c.x + 1, 0, c.w - 2, 2);
    text(g, nameOf(c.i, Math.floor((c.w - 6) / 4)) || '...', c.x + 3, 5, down ? DIM[h] : COL[h], 1);
    const sw = text(g, String(q ? q.score : 0), c.x + 3, 14, down ? DIM[h] : me ? '#fff' : COL[h], 2);
    text(g, me ? 'YOU' : G.bots[c.i] ? 'BOT' : '', c.x + 3 + sw + 5, 19, me ? '#fff' : '#556', 1);   // (beside its own score, not the next cell's)
  }
  const left = D ? Math.max(0, Math.ceil(DM.matchS - D.t)) : DM.matchS, hot = !!D && left <= 20;
  if (T) {
    const s = [0, 0];
    if (D) for (const q of D.p) s[q.team] += q.score;
    text(g, String(s[0]), W / 2 - 8, 4, COL[0], 2, 'r'); text(g, '-', W / 2, 7, '#667', 1, 'c'); text(g, String(s[1]), W / 2 + 8, 4, COL[1], 2);
    text(g, clock(left), W / 2, 19, hot ? '#ff6a6a' : '#889', 1, 'c');
  } else {
    text(g, clock(left), W - 24, 5, hot ? '#ff6a6a' : '#aab', 2, 'c');
    text(g, `TO ${DM.to}`, W - 24, 19, '#556', 1, 'c');
  }
}
function arena(g) {
  g.fillStyle = '#05060f'; g.fillRect(0, TOP, W, DM.H);
  g.fillStyle = '#0c1030';
  for (let x = 0; x <= W; x += 20) g.fillRect(x, TOP, 1, DM.H);
  for (let y = 0; y <= DM.H; y += 20) g.fillRect(0, TOP + y, W, 1);
  g.fillStyle = '#7a4aff'; g.fillRect(0, TOP, W, 1); g.fillRect(0, H - 1, W, 1); g.fillRect(0, TOP, 1, DM.H); g.fillRect(W - 1, TOP, 1, DM.H);
  for (const s of SPAWNS) { g.fillStyle = '#1c2450'; g.fillRect(Math.round(s.x - 8), Math.round(TOP + s.y - 8), 16, 16); g.fillStyle = '#05060f'; g.fillRect(Math.round(s.x - 6), Math.round(TOP + s.y - 6), 12, 12); }
  for (const [x0, y0, x1, y1] of WALLS) { g.fillStyle = '#2a1c6a'; g.fillRect(x0, TOP + y0, x1 - x0, y1 - y0); g.fillStyle = '#7a5aff'; g.fillRect(x0, TOP + y0, x1 - x0, 1); g.fillRect(x0, TOP + y0, 1, y1 - y0); g.fillStyle = '#160e3a'; g.fillRect(x0, TOP + y1 - 1, x1 - x0, 1); g.fillRect(x1 - 1, TOP + y0, 1, y1 - y0); }
}
function figures(g, now) {
  const D = G.B, A = G.A, T = !!G.teams, k = A ? Math.min(1.5, (now - G.at) / 50) : 1;
  for (const b of D.bolts) {
    const x = b.x + b.vx * (k - 1) * 0.05, y = b.y + b.vy * (k - 1) * 0.05, l = Math.hypot(b.vx, b.vy) || 1;
    g.fillStyle = COL[hueOf(T, b.by, D)];
    for (let n = 0; n < 4; n++) g.fillRect(Math.round(x - b.vx / l * n * 1.6) - 1, Math.round(TOP + y - b.vy / l * n * 1.6) - 1, n ? 2 : 3, n ? 2 : 3);
  }
  for (let i = 0; i < D.p.length; i++) {
    const q = D.p[i], a = A && A.p[i] ? A.p[i] : q, h = hueOf(T, i, D);
    if (q.down > 0) { if (Math.floor(now / 90) % 2) { g.fillStyle = DIM[h]; g.fillRect(Math.round(q.x) - 5, Math.round(TOP + q.y) - 1, 10, 2); g.fillRect(Math.round(q.x) - 1, Math.round(TOP + q.y) - 5, 2, 10); } continue; }
    const mine = i === G.me && G.mine, x = mine ? G.mine.x : a.down > 0 ? q.x : lerp(a.x, q.x, Math.min(1, k)), y = mine ? G.mine.y : a.down > 0 ? q.y : lerp(a.y, q.y, Math.min(1, k));
    const ang = mine && G.c ? G.c.aim : q.a, X = Math.round(x), Y = Math.round(TOP + y);
    if (q.safe > 0 && Math.floor(now / 110) % 2) continue;   // (just back: safe, blinking)
    g.fillStyle = DIM[h]; g.fillRect(X - 7, Y - 5, 14, 10); g.fillRect(X - 5, Y - 7, 10, 14);
    g.fillStyle = COL[h]; g.fillRect(X - 5, Y - 4, 10, 8); g.fillRect(X - 4, Y - 5, 8, 10);
    g.fillStyle = '#05060f'; g.fillRect(X - 2, Y - 2, 4, 4);
    g.fillStyle = '#fff';
    for (let n = 6; n <= 12; n += 2) g.fillRect(Math.round(x + Math.cos(ang) * n) - 1, Math.round(TOP + y + Math.sin(ang) * n) - 1, 2, 2);
    if (mine) { g.fillRect(X - 2, Y - 13, 5, 1); g.fillRect(X - 1, Y - 12, 3, 1); g.fillRect(X, Y - 11, 1, 1); }   // (the mark over your own)
  }
}
// who tagged whom, the last few, a moment each - in the floor's top corner
function feed(g, now) {
  const T = !!G.teams, D = G.B;
  let y = TOP + 5;
  for (const f of G.feed) {
    if (now - f.at > FEED.s * 1000) continue;
    let x = 42;
    for (const [s, c] of [[f.who === G.me ? 'YOU' : nameOf(f.who, 10), f.who === G.me ? '#fff' : COL[hueOf(T, f.who, D)]], ['TAGGED', '#667'], [f.whom === G.me ? 'YOU' : nameOf(f.whom, 10), f.whom === G.me ? '#fff' : COL[hueOf(T, f.whom, D)]]]) x += text(g, s, x, y, c, 1) + 5;
    y += 8;
  }
}
function lobby(g, now) {
  const T = !!G.teams, left = Math.max(0, Math.ceil(G.leftS - (now - G.leftAt) / 1000));
  panel(g, W / 2 - 124, TOP + 56, 248, 150, '#7a4aff');
  text(g, T ? 'TEAM DEATHMATCH' : 'DEATHMATCH', W / 2, TOP + 66, '#ff4ad2', T ? 2 : 3, 'c', false);
  text(g, left > 0 ? `STARTS IN ${left}` : 'STARTING', W / 2, TOP + 92, '#ffd23a', 2, 'c');
  text(g, T ? `${DM.seats / 2} A SIDE - FIRST TEAM TO ${DM.teamTo} TAGS` : `EVERYONE FOR THEMSELVES - FIRST TO ${DM.to} TAGS`, W / 2, TOP + 112, '#aab', 1, 'c');
  for (let i = 0; i < DM.seats; i++) {
    const col = T ? i % 2 : i < DM.seats / 2 ? 0 : 1, row = T ? Math.floor(i / 2) : i % (DM.seats / 2), x = W / 2 - 108 + col * 112, y = TOP + 130 + row * 12, h = hueOf(T, i, null), nm = nameOf(i, 20);
    g.fillStyle = nm ? COL[h] : DIM[h]; g.fillRect(x, y, 5, 5);
    text(g, nm ? nm + (i === G.me ? ' - YOU' : '') : 'A BOT, IF NOBODY COMES', x + 9, y, nm ? (i === G.me ? '#fff' : COL[h]) : '#556', 1);
  }
  text(g, 'TAGGED, YOU ARE BACK IN A MOMENT - SAFE UNTIL YOU FIRE', W / 2, TOP + 176, '#667', 1, 'c');
  text(g, 'WHOEVER GOES IN NOW TAKES A SEAT', W / 2, TOP + 188, '#667', 1, 'c');
}
function result(g) {
  const D = G.B, T = !!G.teams;
  panel(g, W / 2 - 130, TOP + 40, 260, 192, '#7a4aff');
  const [head, hc] = headline(D, T, G.win, G.me);
  text(g, head, W / 2, TOP + 50, hc, T ? 2 : 3, 'c', false);
  text(g, String(G.line).toUpperCase().slice(0, 60), W / 2, TOP + 74, '#aab', 1, 'c');
  text(g, 'TAGS', W / 2 + 62, TOP + 88, '#556', 1, 'r'); text(g, 'TAGGED', W / 2 + 112, TOP + 88, '#556', 1, 'r');
  if (D) ranked(D).forEach((r, n) => {
    const y = TOP + 99 + n * 12, h = hueOf(T, r.i, D), me = r.i === G.me;
    if (me) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(W / 2 - 118, y - 3, 236, 11); }
    text(g, `${n + 1}`, W / 2 - 112, y, '#667', 1);
    g.fillStyle = COL[h]; g.fillRect(W / 2 - 100, y, 5, 5);
    text(g, nameOf(r.i, 16) + (me ? ' - YOU' : G.bots[r.i] ? ' - BOT' : ''), W / 2 - 91, y, me ? '#fff' : COL[h], 1);
    text(g, String(r.score), W / 2 + 62, y, '#fff', 1, 'r'); text(g, String(r.tagged), W / 2 + 112, y, '#889', 1, 'r');
  });
  for (const [k2, s] of [['again', 'AGAIN (ENTER)'], ['leave', 'LEAVE (ESC)']]) { const b = BTN[k2]; panel(g, b[0], b[1], b[2], b[3], '#3ae0ff'); text(g, s, b[0] + b[2] / 2, b[1] + 5, '#3ae0ff', 1, 'c'); }
}
function draw(now) {
  const g = G.g;
  fitScreen(G.cv, g, W, H, true);
  arena(g);
  const D = G.B;
  board(g, D);
  if (D && D.p.length) figures(g, now);
  if (D && G.st === 'play') feed(g, now);
  if (G.st === 'wait') lobby(g, now);
  else if (G.st === 'over') result(g);
  else if (D) {
    const q = D.p[G.me];
    if (D.t < 2.2) { banner(g, W, TOP + 142, G.teams ? `YOU ARE ${SIDE[q ? q.team : 0]} - GO` : 'GO', '#ffd23a'); if (G.line) banner(g, W, TOP + 158, String(G.line).toUpperCase().slice(0, 70), '#aab'); }   // (and the game's line: the score to reach, the bots' level)
    else if (q && q.down > 0) banner(g, W, TOP + 150, `TAGGED - BACK IN ${Math.max(0.1, q.down).toFixed(1)}`, '#ff6a6a');
  }
}
export const _test = { COL, DIM, frame, draw, get G() { return G; } };
