// A casino's table games played at the table (the owner, 11-17: "They should be minigames played AT the table ... the
// cards are dealt onto the felt / the wheel spins and the ball drops, chips go down on the layout - and the other
// players and NPCs seated at the same table play their hands"; 12-02: "Lets build the real table games now before the
// beta"). Blackjack and roulette on their own screen, in the pool table's look (client/pool.js): the felt, the dealer's
// shoe, every seat at the table - the regulars sat there dealt in with you and playing theirs out - the cards flown out
// one at a time, the hole card turned, the wheel spun and the ball dropped into its pocket, your chips on the layout.
// The game is the server's (server/systems/casino.js: the deck, the odds, the money); this draws what it says and sends
// the menu's own choices back (its opts, by id) - the table's state comes with the menu as m.table (casino.js tableView).
//   start({ m, send(opt), close, sfx }) / update(m) / stop()
// Controls: the buttons along the bottom - tap or click them; on a keyboard or a pad the arrows (or A / D) pick one and
// Enter, Space or A presses it; H hit, S stand, D double, Enter deal; Esc / B goes back to the floor. On the roulette
// layout tap a number to make it yours.
import { fitScreen } from './arcscreen.js';
import { text, textW, panel, banner, shadow, hash } from './arcart.js';

const W = 256, H = 160, FLY = 0.2, STEP_GAP = 0.08;
const SHOE = { x: 218, y: 16 };
const CW = 12, CH = 16;   // a card, art pixels
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
// the suits, 5 x 5 (spade, heart, diamond, club)
const SUIT = ['0010001110111110010001110', '0101011111111110111000100', '0010001110111110111000100', '0111011111011100010001110'];
const RED = '#c8262b', INK = '#1a1a22', FELT = ['#0d4a2c', '#11593a', '#156a45'], RAIL = '#5a3218';
let G = null;

// ---- the cards ------------------------------------------------------------------------------------------------------
export function handValue(cards) {
  let v = 0, aces = 0;
  for (const c of cards) { if (c < 0) continue; const r = c % 13; if (r === 0) { aces++; v += 11; } else v += Math.min(10, r + 1); }
  while (v > 21 && aces) { v -= 10; aces--; }
  return v;
}
function drawCard(g, x, y, c, sq = 1) {
  x = Math.round(x); y = Math.round(y);
  const w = Math.max(1, Math.round(CW * sq)), ox = Math.round((CW - w) / 2);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + ox + 1, y + 1, w, CH);
  if (c < 0) {   // face down: the house's red back, a lattice
    g.fillStyle = '#f2ede0'; g.fillRect(x + ox, y, w, CH);
    g.fillStyle = '#9a1c22'; g.fillRect(x + ox + 1, y + 1, Math.max(0, w - 2), CH - 2);
    g.fillStyle = '#c8424a';
    for (let yy = 2; yy < CH - 2; yy += 2) for (let xx = 2 + (yy & 2 ? 1 : 0); xx < w - 2; xx += 2) g.fillRect(x + ox + xx, y + yy, 1, 1);
    return;
  }
  g.fillStyle = '#9a9488'; g.fillRect(x + ox, y, w, CH);
  g.fillStyle = '#fbf8ef'; g.fillRect(x + ox + 1, y + 1, Math.max(0, w - 2), CH - 2);
  if (sq < 0.6) return;
  const s = Math.floor(c / 13), r = c % 13, col = s === 1 || s === 2 ? RED : INK;
  text(g, RANKS[r], x + 2, y + 2, col, 1, 'l', false);
  const P = SUIT[s];
  for (let k = 0; k < 25; k++) if (P[k] === '1') { g.fillStyle = col; g.fillRect(x + 4 + (k % 5), y + 9 + Math.floor(k / 5), 1, 1); }
  if (r >= 10) { g.fillStyle = col === RED ? 'rgba(200,38,43,.18)' : 'rgba(26,26,34,.14)'; g.fillRect(x + 2, y + 8, CW - 4, 7); }   // (a court card's band)
}
function chips(g, x, y, amount) {   // a little stack of chips, the colour by the bet
  if (!amount) return;
  const n = Math.min(6, 1 + Math.floor(Math.log10(Math.max(1, amount)))), col = amount >= 1000 ? '#2a2a32' : amount >= 100 ? '#1f5fbf' : amount >= 25 ? '#2f9a3a' : '#c8262b';
  for (let k = 0; k < n; k++) {
    shadow(g, x, y - k * 2 + 1, 5, 2, 0.25);
    g.fillStyle = col; g.fillRect(x - 4, y - k * 2 - 1, 9, 3);
    g.fillStyle = '#f4f0e4'; g.fillRect(x - 2, y - k * 2 - 1, 1, 3); g.fillRect(x + 2, y - k * 2 - 1, 1, 3);
  }
}
const money = (n) => `$${Math.abs(n).toLocaleString('en-US')}`;

// ---- where everything sits ------------------------------------------------------------------------------------------
// the seats on the table's near arc, left to right; the dealer across it
export function seatPos(n, k) {
  const t = n > 1 ? k / (n - 1) : 0.5, a = Math.PI - 0.42 - (Math.PI - 0.84) * t;
  return { x: Math.round(128 + 100 * Math.cos(a)), y: Math.round(22 + 84 * Math.sin(a)) };
}
const DEALER = { x: 128, y: 22 };
const STEP_X = 10;   // (each card along from the last: its corner - rank and suit - left showing)
const handAt = (b, i, n) => ({ x: b.x - Math.round(((n - 1) * STEP_X + CW) / 2) + i * STEP_X, y: b.y - 6 + i * 1 });

// The order the cards come out in (blackjack): round the table a card each, the dealer's, round again, the dealer's
// face down; then yours drawn, the others' drawn seat by seat, the hole card turned, the dealer's drawn
export function dealOrder(T) {
  const seats = [];
  if (T.you && T.you.length) seats.push({ k: T.me, h: 'me', c: T.you });
  for (const o of T.others || []) seats.push({ k: o.k, h: `o${o.k}`, c: o.c });
  seats.sort((a, b) => a.k - b.k);
  const out = [], d = T.d || [];
  for (const r of [0, 1]) {
    for (const s of seats) if (s.c.length > r) out.push({ h: s.h, i: r, c: s.c[r] });
    if (d.length > r) out.push({ h: 'd', i: r, c: r === 1 ? -1 : d[0] });
  }
  for (const s of seats.filter((q) => q.h === 'me')) for (let i = 2; i < s.c.length; i++) out.push({ h: 'me', i, c: s.c[i] });
  for (const s of seats.filter((q) => q.h !== 'me')) for (let i = 2; i < s.c.length; i++) out.push({ h: s.h, i, c: s.c[i] });
  if (d.length > 1 && d[1] >= 0) out.push({ h: 'd', i: 1, c: d[1], flip: true });
  for (let i = 2; i < d.length; i++) out.push({ h: 'd', i, c: d[i] });
  return out;
}

// ---- the screen -----------------------------------------------------------------------------------------------------
export function start(o) {
  stop();
  const cv = document.getElementById('arc-cv'), g = cv.getContext('2d');
  cv.width = W; cv.height = H; cv.style.aspectRatio = `${W} / ${H}`;
  G = { o, cv, g, m: null, T: null, shown: new Map(), queue: [], fly: null, wait: 0, sel: 0, btns: [], h: -1, wheel: { a: 0, v: 0, ball: 0, bv: 0, land: -1, at: 0 }, last: performance.now(), msgT: 0, said: '' };
  G.onKey = (e) => {
    if (e.type !== 'keydown' || e.repeat || !G) return;
    const c = e.code, B = buttons();
    if (c === 'Escape') { leave(); return; }
    if (/Arrow(Left|Up)|KeyA|KeyW/.test(c)) G.sel = (G.sel + B.length - 1) % Math.max(1, B.length);
    else if (/Arrow(Right|Down)|KeyD$|KeyS$/.test(c) && !hot(c, B)) G.sel = (G.sel + 1) % Math.max(1, B.length);
    else if (c === 'Space' || c === 'Enter' || c === 'NumpadEnter') { const b = B[G.sel]; if (b) press(b); }
    else hot(c, B, true);
    e.preventDefault();
  };
  G.onPtr = (e) => {
    if (e.type !== 'pointerdown' || !G) return;
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
    const b = buttons().find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
    if (b) { press(b); return; }
    if (G.T && G.T.g === 'rou') { const n = layoutAt(x, y); if (n >= 0 && !spinning()) G.o.send(`cs:pick:${n}`); }
  };
  addEventListener('keydown', G.onKey);
  cv.addEventListener('pointerdown', G.onPtr);
  const tick = (now) => {
    if (!G) return;
    G.raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - G.last) / 1000); G.last = now;
    step(dt);
    draw();
  };
  G.raf = requestAnimationFrame(tick);
  if (o.m) update(o.m);
}
export function stop() {
  if (!G) return;
  cancelAnimationFrame(G.raf);
  removeEventListener('keydown', G.onKey);
  G.cv.removeEventListener('pointerdown', G.onPtr);
  G.cv.width = 256; G.cv.height = 224; G.cv.style.aspectRatio = '';
  if (!G.gone) G.o.send(G.m && G.m.opts.some((q) => q.id === 'cs:floor') ? 'cs:floor' : 'close');   // (Esc, ✕: back to the floor - a bar's table: away from it)
  G = null;
}
function leave() { if (G) G.o.close(); }
// the server moved on from the table (back to the floor's menu): closed without sending anything
export function release() { if (G) G.gone = true; }

// the table from the server: what's new in it is played out
export function update(m) {
  if (!G || !m.table) return;
  const T = m.table, was = G.T;
  G.m = m; G.T = T;
  if (T.g === 'bj') {
    if (T.h !== G.h) { G.h = T.h; G.shown.clear(); G.queue.length = 0; G.fly = null; }   // (a new hand: the last swept away)
    const have = (s) => { const q = G.shown.get(`${s.h}:${s.i}`); return (q && (s.flip ? q.c === s.c : true)) || (G.fly && G.fly.s.h === s.h && G.fly.s.i === s.i && !s.flip); };
    G.queue = dealOrder(T).filter((s) => !have(s));
  } else if (T.g === 'th') {
    if (T.n !== G.h) { G.h = T.n; G.seen = new Map(); }   // (a new hand: the last swept away)
    G.seen ||= new Map();
    let k = 0;
    const now = performance.now() / 1000;
    T.board.forEach((c, i) => { const key = `b${i}:${c}`; if (!G.seen.has(key)) { G.seen.set(key, now + 0.18 * k++); } });
    T.seats.forEach((S, i) => S && S.cards.forEach((c, j) => { const key = `s${i}:${j}:${c}`; if (!G.seen.has(key)) G.seen.set(key, now + 0.06 * k++); }));
    G.turnAt = now; G.leftAt = T.left;
    if (T.turn === T.me && T.turn >= 0 && (!was || was.turn !== T.turn || was.n !== T.n)) G.o.sfx('click', 0.5);   // (your turn)
  } else if (T.g === 'rou' && T.h !== G.h) {
    const first = G.h < 0;
    G.h = T.h;
    if (!first && T.n >= 0) { const W2 = G.wheel; W2.v = 7 + Math.random() * 2; W2.bv = -11; W2.land = T.n; W2.at = 3.2; W2.ball = Math.random() * 6.28; G.o.sfx('click', 0.5); }
    else if (T.n >= 0) G.wheel.land = T.n;
  }
  if (m.sub !== G.said) { G.said = m.sub; G.msgT = 0; }
  if (was && was.g === 'bj' && T.g === 'bj' && was.live && !T.live) G.result = true;
  G.sel = Math.min(G.sel, Math.max(0, buttons().length - 1));
}

// ---- the choices: the menu's own, as buttons ------------------------------------------------------------------------
const LABEL = { 'cs:deal': 'DEAL', 'cs:hit': 'HIT', 'cs:stand': 'STAND', 'cs:double': 'DOUBLE', 'cs:stake': 'STAKE', 'cs:num': 'RANDOM #', 'cs:floor': 'FLOOR', close: 'LEAVE',
  'cs:rb:red': 'RED', 'cs:rb:black': 'BLACK', 'cs:rb:odd': 'ODD', 'cs:rb:even': 'EVEN', 'cs:rb:low': '1-18', 'cs:rb:high': '19-36', 'cs:rb:d1': '1-12', 'cs:rb:d2': '13-24', 'cs:rb:d3': '25-36', 'cs:rb:n': 'MY #' };
const HOT = { KeyH: 'cs:hit', KeyS: 'cs:stand', KeyD: 'cs:double' }, HOT_TH = { KeyC: 'cs:th:c', KeyF: 'cs:th:fold', KeyR: 'cs:th:raise' };
const busy = () => !!(G && (G.queue.length || G.fly || spinning()));
function spinning() { return !!(G && G.T && G.T.g === 'rou' && G.wheel.at > 0); }
function buttons() {
  if (!G || !G.m) return [];
  const T = G.T, rou = T && T.g === 'rou', list = [];
  for (const q of G.m.opts) {
    const th = q.id.startsWith('cs:th:');
    if (!(q.id in LABEL) && !th) continue;
    if (busy() && q.id !== 'close' && q.id !== 'cs:floor') continue;   // (while the cards are going out or the wheel turns: wait)
    let t = th ? thLabel(q) : LABEL[q.id];
    if (q.id === 'cs:deal') t = `DEAL ${money(T.stake)}`;
    if (q.id === 'cs:stake') t = `STAKE ${money(T.stake)}`;
    if (q.id === 'cs:rb:n') t = `BET ON ${T.num}`;
    list.push({ id: q.id, t, dis: !!q.dis, box: rou && !!BOXES[q.id] });
  }
  // roulette: the outside bets are boxes on the layout itself, the rest along the bottom; blackjack: one row
  if (rou) for (const b of list) { const Z = BOXES[b.id]; if (Z) Object.assign(b, Z); }
  const rows = [];   // (as many rows as it takes, each fitted across)
  for (const b of list.filter((q) => q.w === undefined)) { const row = rows[rows.length - 1], w = textW(b.t) + 8; if (!row || row.reduce((n, q) => n + textW(q.t) + 11, 0) + w > W - 6) rows.push([b]); else row.push(b); }
  let y = H - 13 * rows.length - 2;
  for (const row of rows) {
    const w0 = row.reduce((s, b) => s + textW(b.t) + 8 + 3, -3);
    let x = Math.max(2, Math.round((W - w0) / 2));
    for (const b of row) { b.w = textW(b.t) + 8; b.h = 11; b.x = x; b.y = y; x += b.w + 3; }
    y += 13;
  }
  return [...rows.flat(), ...list.filter((b) => b.box)];   // (the bottom row first: what the arrows start on)
}
// hold'em's choices, short: the server's own words (Call $20, Raise to $80, All in ($400) ...)
function thLabel(q) {
  const id = q.id;
  if (id === 'cs:th:stand') return 'STAND UP';
  if (id === 'cs:th:sit') return `SIT DOWN ${String(q.label).match(/\$[\d,]+/) ? String(q.label).match(/\$[\d,]+/)[0] : ''}`.trim();
  return String(q.label).toUpperCase().replace(/\s*\(.*\)$/, (m) => (id === 'cs:th:allin' ? m.toUpperCase().replace(/[()]/g, '') : ''));
}
function hot(code, B, go = false) {
  const id = (G.T && G.T.g === 'th' ? HOT_TH : HOT)[code] || (code === 'Enter' ? 'cs:deal' : null), b = id && B.find((q) => q.id === id || q.id.startsWith(id));
  if (b && go) press(b);
  return !!b;
}
function press(b) {
  if (!G || b.dis) { if (G) G.o.sfx('bad', 0.3); return; }
  if (b.id === 'close' || b.id === 'cs:floor') { G.o.send(b.id); G.gone = true; G.o.close(); return; }
  G.o.sfx('click', 0.4);
  G.result = false;
  G.o.send(b.id);
}

// ---- time ------------------------------------------------------------------------------------------------------------
function step(dt) {
  G.msgT += dt;
  if (G.T && G.T.g === 'bj') {
    if (G.fly) {
      G.fly.t += dt / FLY;
      if (G.fly.t >= 1) { const s = G.fly.s; G.shown.set(`${s.h}:${s.i}`, { c: s.c, flipT: s.flip ? 0 : 1 }); G.fly = null; G.wait = STEP_GAP; G.o.sfx('click', 0.25); if (!G.queue.length && G.result) resultSound(); }
    } else if ((G.wait -= dt) <= 0 && G.queue.length) {
      const s = G.queue.shift();
      if (s.flip) { G.shown.set(`${s.h}:${s.i}`, { c: s.c, flipT: 0 }); G.wait = 0.3; G.o.sfx('click', 0.2); if (!G.queue.length && G.result) resultSound(); }
      else G.fly = { s, t: 0 };
    }
    for (const q of G.shown.values()) if (q.flipT < 1) q.flipT = Math.min(1, q.flipT + dt / 0.25);
  }
  if (G.T && G.T.g === 'rou') {
    const R = G.wheel;
    if (R.at > 0) {
      R.at -= dt; R.v *= Math.pow(0.55, dt); R.a += R.v * dt; R.bv *= Math.pow(0.5, dt); R.ball += R.bv * dt;
      if (R.at <= 0) { R.at = 0; G.o.sfx(G.T.win ? 'good' : 'bad', 0.5); }
    } else R.a += 0.3 * dt;
  }
}
function resultSound() {
  const T = G.T, b = T.back | 0;
  G.o.sfx(b > T.bet ? 'good' : b === T.bet ? 'click' : 'bad', 0.5);
}

// ---- drawing ---------------------------------------------------------------------------------------------------------
function room(g) {
  g.fillStyle = '#120c14'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 4) for (let x = (y & 4) ? 2 : 0; x < W; x += 8) if (hash(x, y, 3) % 5 === 0) { g.fillStyle = '#1c1220'; g.fillRect(x, y, 2, 2); }
}
function felt(g, cy, rx, ry) {   // the table: a half-round of felt in its padded rail
  for (let y = 0; y <= ry + 6; y++) {
    const half = Math.round((rx + 6) * Math.sqrt(Math.max(0, 1 - (y / (ry + 6)) ** 2)));
    g.fillStyle = RAIL; g.fillRect(128 - half, cy + y, half * 2, 1);
  }
  for (let y = 0; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)));
    for (let x = -half; x < half; x += 1) { const k = (hash(x, y, 9) & 7) === 0 ? 2 : (x + y) % 9 === 0 ? 0 : 1; g.fillStyle = FELT[k]; g.fillRect(128 + x, cy + y, 1, 1); }
  }
  g.fillStyle = '#3e220f'; g.fillRect(128 - rx - 6, cy - 2, (rx + 6) * 2, 3);
}
function draw() {
  const g = G.g;
  fitScreen(G.cv, g, W, H, false);
  room(g);
  if (!G.T) { text(g, 'TAKING A SEAT...', W / 2, H / 2, '#fff', 1, 'c'); return; }
  if (G.T.g === 'bj') drawBJ(g); else if (G.T.g === 'th') drawTH(g); else drawRou(g);
  // the croupier's word: the server's line, under the title
  const sub = G.m && G.m.sub ? String(G.m.sub) : '';
  if (sub && !busy()) { const s = sub.length > 60 ? `${sub.slice(0, 58)}..` : sub; panel(g, 4, 2, textW(s) + 8, 11); text(g, s.toUpperCase(), 8, 5, '#f4e6b0'); }
  text(g, money((G.m.cash || 0)), W - 4, 4, '#9fe29a', 1, 'r');
  const bxs = buttons();
  for (const [i, b] of bxs.entries()) if (b.box) boxDraw(g, b, i === G.sel);
  if (G.T.g === 'rou' && G.T.bet && !spinning()) { const at = betSpot(G.T.bet, G.T.num); if (at) chips(g, at.x, at.y, G.T.stake); }   // (your chips where you bet last, on the layout)
  for (const [i, b] of buttons().entries()) {
    const on = i === G.sel;
    if (b.box) continue;   // (drawn on the layout, above)
    panel(g, b.x, b.y, b.w, b.h, on ? '#ffd24a' : '#c8a050', b.dis ? 'rgba(40,40,50,.85)' : on ? 'rgba(60,44,8,.95)' : 'rgba(8,10,24,.9)');
    text(g, b.t, b.x + 4, b.y + 3, b.dis ? '#777' : on ? '#ffe98a' : '#fff');
  }
}
function drawBJ(g) {
  const T = G.T, n = Math.max(T.n | 0, (T.me | 0) + 1, ...(T.others || []).map((o) => o.k + 1), 1);
  felt(g, 8, 118, 112);
  text(g, 'BLACKJACK PAYS 3 TO 2', 128, 52, '#e8d48a', 1, 'c', false);
  text(g, 'DEALER STANDS ON ALL 17S', 128, 60, '#bfae6a', 1, 'c', false);
  // the shoe and the chip rack
  g.fillStyle = '#2a1a10'; g.fillRect(SHOE.x - 8, SHOE.y - 6, 18, 14); g.fillStyle = '#9a1c22'; g.fillRect(SHOE.x - 6, SHOE.y - 4, 12, 9);
  for (let k = 0; k < 6; k++) { g.fillStyle = ['#c8262b', '#2f9a3a', '#1f5fbf', '#2a2a32', '#c8262b', '#2f9a3a'][k]; g.fillRect(30 + k * 6, 18, 5, 9); }
  // every seat: its cards, its value, its result; yours marked, your bet's chips in front
  const hands = [{ h: 'd', b: DEALER, c: T.d || [] }];
  for (let k = 0; k < n; k++) {
    const b = seatPos(n, k), mine = k === T.me, o = (T.others || []).find((q) => q.k === k);
    g.fillStyle = mine ? 'rgba(255,210,74,.25)' : 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(b.x, b.y + 14, 15, 5, 0, 0, 6.29); g.fill();
    if (mine) { text(g, 'YOU', b.x, b.y + 22, '#ffd24a', 1, 'c'); chips(g, b.x - 16, b.y + 13, T.live || T.you.length ? T.bet : 0); }
    if (mine && T.you) hands.push({ h: 'me', b, c: T.you, r: mine && !T.live && T.you.length ? myResult(T) : null });
    if (o) hands.push({ h: `o${k}`, b, c: o.c, r: o.r });
  }
  for (const H2 of hands) {
    const ks = [...G.shown.keys()].filter((q) => q.startsWith(`${H2.h}:`)).length;
    for (let i = 0; i < H2.c.length; i++) {
      const q = G.shown.get(`${H2.h}:${i}`);
      if (!q) continue;
      const p = handAt(H2.b, i, ks), f = q.flipT;
      drawCard(g, p.x, p.y, f < 0.5 ? -1 : q.c, f >= 1 ? 1 : Math.max(0.1, Math.abs(1 - 2 * f)));   // (turned over: narrowing to its edge and back)
    }
    const vis = [...Array(H2.c.length).keys()].map((i) => G.shown.get(`${H2.h}:${i}`)).filter(Boolean).map((q) => (q.flipT >= 0.5 ? q.c : -1));
    if (vis.length) {
      const v = handValue(vis), soft = vis.includes(-1);
      const done = !busy();
      const tag = done && H2.r ? (H2.r === 'bj' ? 'BLACKJACK' : H2.r) : v > 21 ? 'BUST' : vis.length === 2 && v === 21 && !soft ? 'BLACKJACK' : String(v) + (soft ? '+' : '');
      const col = /win|bj|BLACKJACK|WIN/i.test(tag) ? '#9fe29a' : /lose|bust|BUST|LOSE/i.test(tag) ? '#ff8a7a' : '#fff';
      const p = handAt(H2.b, 0, vis.length);
      text(g, String(tag).toUpperCase(), H2.b.x, H2.h === 'd' ? p.y + CH + 3 : p.y - 8, col, 1, 'c');
    }
  }
  // the card on its way from the shoe
  if (G.fly) {
    const s = G.fly.s, H2 = hands.find((q) => q.h === s.h);
    if (H2) { const ks = [...G.shown.keys()].filter((q) => q.startsWith(`${s.h}:`)).length + 1, to = handAt(H2.b, s.i, ks), t = G.fly.t, e = t * (2 - t);
      drawCard(g, SHOE.x + (to.x - SHOE.x) * e, SHOE.y + (to.y - SHOE.y) * e - Math.sin(t * Math.PI) * 6, s.c, 1); }
  }
  if (!busy() && !T.live && T.you && T.you.length) {
    const b = T.back | 0, d = b - T.bet;
    banner(g, W, 70, d > 0 ? `YOU WIN ${money(d)}` : b === T.bet && b ? 'PUSH - YOUR BET BACK' : `THE HOUSE TAKES ${money(T.bet)}`, d > 0 ? '#9fe29a' : b === T.bet ? '#fff' : '#ff8a7a');
  }
}
function myResult(T) { const b = T.back | 0; return b > T.bet ? (T.you.length === 2 && handValue(T.you) === 21 ? 'BLACKJACK' : 'WIN') : b === T.bet ? 'PUSH' : handValue(T.you) > 21 ? 'BUST' : 'LOSE'; }

// ---- roulette ----------------------------------------------------------------------------------------------------------
// the wheel's pockets in their order round it (the single-zero wheel); red numbers
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const colOfN = (n) => (n === 0 ? '#1f8a3a' : REDS.has(n) ? '#b8222a' : '#16161c');
const WC = { x: 56, y: 62, r: 44 };
// the layout: 0 then three rows of twelve, right of the wheel
const LX = 112, LY = 24, LW = 11, LH = 14;
export function layoutAt(x, y) {
  if (x >= LX - 12 && x < LX && y >= LY && y < LY + LH * 3) return 0;
  const c = Math.floor((x - LX) / LW), r = Math.floor((y - LY) / LH);
  if (c < 0 || c > 11 || r < 0 || r > 2) return -1;
  return c * 3 + (3 - r);
}
function drawRou(g) {
  const T = G.T, R = G.wheel;
  // the wheel: its pockets round the rim, turning; the ball round the other way, settling into the pocket it landed in
  const step = (Math.PI * 2) / 37;
  g.fillStyle = '#3e220f'; g.beginPath(); g.arc(WC.x, WC.y, WC.r + 4, 0, 6.29); g.fill();
  for (let i = 0; i < 37; i++) {
    const a0 = R.a + i * step;
    g.fillStyle = colOfN(WHEEL[i]); g.beginPath(); g.moveTo(WC.x, WC.y); g.arc(WC.x, WC.y, WC.r, a0, a0 + step + 0.01); g.closePath(); g.fill();
  }
  g.fillStyle = '#5a3218'; g.beginPath(); g.arc(WC.x, WC.y, WC.r - 12, 0, 6.29); g.fill();
  g.fillStyle = '#c8a050'; g.beginPath(); g.arc(WC.x, WC.y, 6, 0, 6.29); g.fill();
  for (let k = 0; k < 4; k++) { const a = R.a * 1.0 + k * Math.PI / 2; g.fillStyle = '#e8c868'; g.fillRect(Math.round(WC.x + Math.cos(a) * 14) - 1, Math.round(WC.y + Math.sin(a) * 14) - 1, 3, 3); }
  for (let i = 0; i < 37; i += 2) { const a = R.a + (i + 0.5) * step; text(g, String(WHEEL[i]), Math.round(WC.x + Math.cos(a) * (WC.r - 6)), Math.round(WC.y + Math.sin(a) * (WC.r - 6)) - 2, '#f4f0e4', 1, 'c', false); }   // (every other pocket's number: room for the digits)
  if (R.land >= 0) {
    const li = WHEEL.indexOf(R.land), settle = R.at > 0 ? Math.min(1, Math.max(0, 1 - (R.at - 0.6) / 2.6)) : 1;
    const ab = R.at > 0 ? R.ball * (1 - settle) + (R.a + (li + 0.5) * step) * settle : R.a + (li + 0.5) * step, rb = WC.r - 4 + (1 - settle) * 3;
    g.fillStyle = '#ffffff'; g.fillRect(Math.round(WC.x + Math.cos(ab) * rb) - 1, Math.round(WC.y + Math.sin(ab) * rb) - 1, 3, 3);
  }
  // the layout
  for (let r = 0; r < 3; r++) for (let c = 0; c < 12; c++) {
    const n = c * 3 + (3 - r), x = LX + c * LW, y = LY + r * LH, mine = n === T.num, hit = R.at <= 0 && n === T.n;
    g.fillStyle = FELT[1]; g.fillRect(x, y, LW, LH);
    g.fillStyle = colOfN(n); g.fillRect(x + 1, y + 1, LW - 2, LH - 2);
    if (hit) { g.fillStyle = 'rgba(255,240,160,.55)'; g.fillRect(x + 1, y + 1, LW - 2, LH - 2); }
    text(g, String(n), x + LW / 2, y + 5, '#f4f0e4', 1, 'c', false);
    if (mine) { g.strokeStyle = '#ffd24a'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, LW - 1, LH - 1); }
  }
  g.fillStyle = colOfN(0); g.fillRect(LX - 12, LY, 11, LH * 3);
  if (T.num === 0) { g.strokeStyle = '#ffd24a'; g.strokeRect(LX - 11.5, LY + 0.5, 10, LH * 3 - 1); }
  text(g, '0', LX - 6, LY + LH * 1.5 - 2, '#f4f0e4', 1, 'c', false);
  text(g, 'TAP A NUMBER TO MAKE IT YOURS', LX + 6 * LW, LY + LH * 3 + 30, '#bfae6a', 1, 'c', false);
  text(g, `${money(T.stake)} A BET`, LX + 6 * LW, LY + LH * 3 + 38, '#e8d48a', 1, 'c', false);
  if (R.land >= 0 && R.at <= 0) { g.fillStyle = colOfN(R.land); g.beginPath(); g.arc(WC.x, WC.y, 9, 0, 6.29); g.fill(); text(g, String(R.land), WC.x, WC.y - 2, '#fff', 1, 'c'); }   // (the ball's pocket, in the hub)
  if (R.at <= 0 && T.n >= 0 && G.h > 0) banner(g, W, 112, `${T.n} ${T.n === 0 ? 'GREEN' : REDS.has(T.n) ? 'RED' : 'BLACK'} - ${T.win ? 'YOU WIN' : 'THE HOUSE TAKES IT'}`, T.win ? '#9fe29a' : '#ff8a7a');
}
function betSpot(k, num) {
  if (k === 'n') { const c = num === 0 ? -1 : Math.floor((num - 1) / 3), r = num === 0 ? 1 : 2 - ((num - 1) % 3); return { x: c < 0 ? LX - 6 : LX + c * LW + LW / 2, y: LY + r * LH + LH - 2 }; }
  const Z = BOXES[`cs:rb:${k}`];
  return Z ? { x: Z.x + Z.w / 2, y: Z.y + Z.h - 2 } : null;
}
// the outside bets' boxes on the felt under the numbers: the dozens, then the even-money bets (as a real layout)
const BOXES = {};
['d1', 'd2', 'd3'].forEach((k, i) => { BOXES[`cs:rb:${k}`] = { x: LX + i * 4 * LW, y: LY + LH * 3 + 1, w: 4 * LW, h: 11 }; });
['low', 'even', 'red', 'black', 'odd', 'high'].forEach((k, i) => { BOXES[`cs:rb:${k}`] = { x: LX + i * 2 * LW, y: LY + LH * 3 + 13, w: 2 * LW, h: 11 }; });
function boxDraw(g, b, on) {
  g.fillStyle = FELT[1]; g.fillRect(b.x, b.y, b.w, b.h);
  const red = b.id === 'cs:rb:red', black = b.id === 'cs:rb:black';
  g.fillStyle = red ? '#b8222a' : black ? '#16161c' : FELT[2]; g.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
  if (!red && !black) text(g, b.t, b.x + b.w / 2, b.y + 3, b.dis ? '#777' : '#f4f0e4', 1, 'c', false);
  if (on) { g.strokeStyle = '#ffd24a'; g.lineWidth = 1; g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1); }
}

// ---- Texas hold'em ------------------------------------------------------------------------------------------------------
// the six seats round an oval table, yours at the bottom; the board and the pot in the middle
const OV = { x: 128, y: 66, rx: 96, ry: 40 };
export function thSeat(n, i, me) {
  const k = ((i - Math.max(0, me) + n) % n), a = Math.PI / 2 + (k / n) * Math.PI * 2;
  return { x: Math.round(OV.x + Math.cos(a) * (OV.rx + 4)), y: Math.round(OV.y + Math.sin(a) * (OV.ry + 4)) };
}
function drawTH(g) {
  const T = G.T, n = T.seats.length, now = performance.now() / 1000;
  // the table: an oval of felt in its padded rail
  for (let y = -OV.ry - 6; y <= OV.ry + 6; y++) { const h = Math.round((OV.rx + 6) * Math.sqrt(Math.max(0, 1 - (y / (OV.ry + 6)) ** 2))); g.fillStyle = RAIL; g.fillRect(OV.x - h, OV.y + y, h * 2, 1); }
  for (let y = -OV.ry; y <= OV.ry; y++) { const h = Math.round(OV.rx * Math.sqrt(Math.max(0, 1 - (y / OV.ry) ** 2))); for (let x = -h; x < h; x++) { g.fillStyle = FELT[(hash(x, y, 9) & 7) === 0 ? 2 : 1]; g.fillRect(OV.x + x, OV.y + y, 1, 1); } }
  // the board: five places, the cards turned in as they come
  for (let i = 0; i < 5; i++) {
    const x = OV.x - 34 + i * 14, y = OV.y - 12, c = T.board[i];
    if (c === undefined) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y, CW, CH); continue; }
    const t0 = G.seen && G.seen.get(`b${i}:${c}`), f = t0 === undefined ? 1 : Math.max(0, Math.min(1, (now - t0) / 0.25));
    if (f > 0) drawCard(g, x, y, f < 0.5 ? -1 : c, f >= 1 ? 1 : Math.max(0.1, Math.abs(1 - 2 * f)));
  }
  if (T.pot) { const t = `POT ${money(T.pot)}`; chips(g, OV.x - textW(t) / 2 - 8, OV.y + 10, T.pot); text(g, t, OV.x, OV.y + 7, '#ffe98a', 1, 'c'); }
  // every seat
  T.seats.forEach((S, i) => {
    const P = thSeat(n, i, T.me), mine = i === T.me, turn = i === T.turn;
    if (!S) { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(P.x, P.y, 12, 5, 0, 0, 6.29); g.fill(); return; }
    const dim = S.folded ? 0.45 : 1;
    g.globalAlpha = dim;
    // (its cards turned in toward the middle of the table, its bet nearer still - as at a real table)
    // (the head and foot of the table: turned in toward the middle; the sides: on the far side of the name, the bet
    // toward the middle - so two seats on one side keep apart)
    const mid = Math.abs(P.x - OV.x) < 20, cx = mid ? P.x : P.x, cy = mid ? P.y + (OV.y - P.y) * 0.5 : P.y < OV.y ? P.y - 11 : P.y + 27;
    S.cards.forEach((c, j) => {
      const t0 = G.seen && G.seen.get(`s${i}:${j}:${c}`), f = t0 === undefined ? 1 : Math.max(0, Math.min(1, (now - t0) / 0.2));
      if (f > 0) drawCard(g, cx - 13 + j * 13, cy - 8, c, 1);
    });
    g.globalAlpha = 1;
    const name = String(S.name).toUpperCase().slice(0, 10);
    panel(g, P.x - 24, P.y - 2, 48, 18, turn ? '#ffd24a' : mine ? '#c8a050' : '#5a4a30', turn ? 'rgba(60,44,8,.95)' : 'rgba(8,10,24,.9)');
    text(g, name, P.x, P.y + 1, mine ? '#ffd24a' : '#fff', 1, 'c');
    text(g, S.folded ? 'FOLDED' : S.allin ? 'ALL IN' : money(S.stack), P.x, P.y + 9, S.folded ? '#888' : S.allin ? '#ff8a7a' : '#9fe29a', 1, 'c');
    if (turn && T.left > 0) {   // (how long they have: a bar under the name running down)
      const left = Math.max(0, G.leftAt - (now - G.turnAt)), w = Math.round(44 * Math.min(1, left / T.turnS));
      g.fillStyle = left < 6 ? '#ff6a5a' : '#ffd24a'; g.fillRect(P.x - 22, P.y + 17, w, 2);
    }
    if (S.bet) {   // (beside its cards at the head and foot of the table; toward the middle at the sides)
      const bx = mid ? Math.round(cx) + 26 : Math.round(P.x + (OV.x - P.x) * 0.42), by = mid ? Math.round(cy) + 2 : P.y + 8;
      chips(g, bx, by, S.bet); text(g, money(S.bet), bx, by + 3, '#f4f0e4', 1, 'c');
    }
    if (i === T.btn) { g.fillStyle = '#f4f0e4'; g.beginPath(); g.arc(P.x + 28, P.y - 4, 4, 0, 6.29); g.fill(); text(g, 'D', P.x + 28, P.y - 6, INK, 1, 'c', false); }
  });
  if (T.me < 0) banner(g, W, OV.y + 18, `BUY IN FOR ${money(T.buyIn)} - YOUR CHIPS COME BACK AS CASH`, '#fff');
  else if (T.done && T.line) banner(g, W, OV.y + 18, String(T.line).toUpperCase().slice(0, 50), '#9fe29a');
}
