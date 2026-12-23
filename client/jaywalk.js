// JAYWALKER, a cabinet game of the city's own (12-23; DECISIONS "Arcade leftovers: more cabinet games", 11-07): get
// across - five lanes of traffic, the median, five tracks of the rail yard - to one of the five station doors on the far
// side. One hop a press. A car, a truck, a motorbike or a train is the end of that try; so is the clock (CLOCK s a
// crossing). All five doors filled is the next level: everything a little quicker. Three lives.
//   Scoring: ROW for each row nearer the doors than you have been this crossing, DOOR for a door and TIME for each
//   second left on the clock, ALL for the fifth door.
// On the arcade's screen (256 x 224, the old consoles' size), loaded through client/arcade.js the first time someone
// plays - today from the TV's console at home (server hometv.js; the score: server arcade.js onScore, capped by the
// server's own clock - HOME_TV.jaywalk).
//   start({ id, best, send, close, sfx }) - the title, then the game; at its end (or leaving) the score goes to the
//     server ({ t: 'arcade', id, score, secs })
//   stop() - the screen shut
// Controls: the arrows / W A S D, the d-pad or the stick; or tap (click) where you want to go - a hop that way. Any
// button starts; Esc / B leaves.
import { fitScreen } from './arcscreen.js';
import { text, led, banner } from './arcart.js';

export const W = 256, H = 224, STEP = 1 / 60;
export const CELL = 16, COLS = 16, TOP = 16, ROWS = 13, START = 12, MEDIAN = 6;
export const DOORS = [1, 4, 7, 10, 13];
export const PTS = { ROW: 10, DOOR: 50, TIME: 2, ALL: 500 };
const CLOCK = 30, HOP_S = 0.11, DEAD_S = 1.0, LIVES = 3;
// the traffic, a row each: its way, its pace (px/s), a vehicle's length and the gap to the next
export const LANES = [
  { row: 11, dir: 1, v: 28, len: 14, gap: 58, k: 'car' },
  { row: 10, dir: -1, v: 40, len: 14, gap: 74, k: 'car' },
  { row: 9, dir: 1, v: 33, len: 28, gap: 100, k: 'truck' },
  { row: 8, dir: -1, v: 62, len: 10, gap: 118, k: 'bike' },
  { row: 7, dir: 1, v: 46, len: 14, gap: 66, k: 'car' },
];
// the rail yard, a row each: a train every `every` s (its signal WARN s ahead of it), TRAIN_LEN long at TRAIN_V
export const TRACKS = [
  { row: 5, dir: 1, every: 5.5, ph: 1.0 }, { row: 4, dir: -1, every: 4.3, ph: 2.6 }, { row: 3, dir: 1, every: 6.1, ph: 0.4 },
  { row: 2, dir: -1, every: 3.9, ph: 1.9 }, { row: 1, dir: 1, every: 5.0, ph: 3.3 },
];
export const WARN = 1.1, TRAIN_V = 340, TRAIN_LEN = 190;
let G = null;

// ---- the game, without a screen (a test plays it: test/jaywalk.test.js) ----------------------------------------------------
export function newGame() { return { t: 0, lives: LIVES, score: 0, level: 0, px: 8, py: START, far: START, doors: [false, false, false, false, false], clock: CLOCK, cd: 0, dead: 0, over: false, ev: '', hops: 0 }; }
const pace = (S) => Math.min(2.2, 1 + 0.12 * S.level);
// the vehicles of a lane at time t: [[x0, x1]] (px) - evenly spaced, round and round
export function carsOf(L, t, k = 1) {
  const per = L.len + L.gap, n = Math.ceil((W + L.len) / per) + 1, span = n * per, out = [];
  const base = L.dir * L.v * k * t + L.row * 37;
  for (let i = 0; i < n; i++) { const x = (((base + i * per) % span) + span) % span - L.len; out.push([x, x + L.len]); }
  return out;
}
// a track at time t: { warn (its signal is on), x0, x1 (the train, when one is on the row - else null) }
export function trainOf(T, t, k = 1) {
  const every = T.every / (1 + 0.08 * (k - 1) / 0.12), f = (((t + T.ph) % every) + every) % every;
  if (f < WARN) return { warn: true, x0: null, x1: null };
  const d = TRAIN_V * (f - WARN);
  if (d > W + TRAIN_LEN) return { warn: false, x0: null, x1: null };
  const x0 = T.dir > 0 ? d - TRAIN_LEN : W - d;
  return { warn: false, x0, x1: x0 + TRAIN_LEN };
}
// is the cell (col, row) under a vehicle at time t? (the walker's own width, a little in from the cell's edges)
export function hitAt(S, col, row, t = S.t) {
  const a = col * CELL + 4, b = col * CELL + CELL - 4, k = pace(S);
  const L = LANES.find((q) => q.row === row);
  if (L) return carsOf(L, t, k).some(([x0, x1]) => x1 > a && x0 < b);
  const T = TRACKS.find((q) => q.row === row);
  if (T) { const r = trainOf(T, t, k); return r.x0 !== null && r.x1 > a && r.x0 < b; }
  return false;
}
function die(S) { S.lives--; S.dead = DEAD_S; S.ev = 'hit'; }
function again(S) { S.px = 8; S.py = START; S.far = START; S.clock = CLOCK; S.cd = 0; }
// one step: hop = { dx, dy } (one of them +-1) or null
export function step(S, dt, hop = null) {
  S.ev = '';
  if (S.over) return;
  S.t += dt;
  if (S.dead > 0) {
    S.dead -= dt;
    if (S.dead <= 0) { S.dead = 0; if (S.lives <= 0) S.over = true; else again(S); }
    return;
  }
  S.clock -= dt; S.cd -= dt;
  if (S.clock <= 0) { die(S); return; }
  if (hop && S.cd <= 0 && (hop.dx || hop.dy)) {
    const nx = Math.max(0, Math.min(COLS - 1, S.px + (hop.dx | 0))), ny = Math.max(0, Math.min(START, S.py + (hop.dy | 0)));
    if (ny === 0) {   // the far side: a door, or the wall
      const d = DOORS.indexOf(nx);
      if (d >= 0 && !S.doors[d]) {
        S.doors[d] = true; S.score += PTS.ROW + PTS.DOOR + Math.floor(S.clock) * PTS.TIME; S.ev = 'door';
        if (S.doors.every(Boolean)) { S.score += PTS.ALL; S.level++; S.doors = [false, false, false, false, false]; S.ev = 'level'; }
        again(S);
        return;
      }
    } else if (nx !== S.px || ny !== S.py) {
      S.px = nx; S.py = ny; S.cd = HOP_S; S.hops++; S.ev = 'hop';
      if (ny < S.far) { S.far = ny; S.score += PTS.ROW; }
    }
  }
  if (hitAt(S, S.px, S.py)) die(S);
}

// ---- the screen ------------------------------------------------------------------------------------------------------------
const yOf = (row) => TOP + row * CELL;
const CARS = ['#e05a4a', '#4a9ae0', '#e0c04a', '#6ac06a', '#c07ae0', '#e08a3a'];
export function start(o) {
  stop();
  const cv = document.getElementById('arc-cv'), g = cv.getContext('2d');
  cv.style.aspectRatio = '';
  G = { o, cv, g, S: newGame(), phase: 'title', t0: 0, keys: new Map(), tap: null, pressed: false, pad: { dir: '', at: 0, btn: false }, acc: 0, last: performance.now(), sent: false, best: o.best || 0, flash: 0 };
  G.onKey = (e) => { if (e.repeat) return; const down = e.type === 'keydown'; if (down) { G.keys.set(e.code, performance.now() - 1000); if (e.code !== 'Escape') G.pressed = true; } else G.keys.delete(e.code); };
  G.onPtr = (e) => { const r = cv.getBoundingClientRect(); G.pressed = true; G.tap = { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
  addEventListener('keydown', G.onKey); addEventListener('keyup', G.onKey);
  cv.addEventListener('pointerdown', G.onPtr);
  const tick = (now) => {
    if (!G) return;
    G.raf = requestAnimationFrame(tick);
    G.acc = Math.min(0.25, G.acc + (now - G.last) / 1000); G.last = now;
    const c = controls(now);
    while (G && G.acc >= STEP) { frame(c); G.acc -= STEP; c.press = false; c.hop = null; }
    if (G) draw(now);
  };
  G.raf = requestAnimationFrame(tick);
}
export function stop() {
  if (!G) return;
  cancelAnimationFrame(G.raf);
  removeEventListener('keydown', G.onKey); removeEventListener('keyup', G.onKey);
  G.cv.removeEventListener('pointerdown', G.onPtr);
  report();
  G = null;
}
function report() {
  if (G.sent) return;
  G.sent = true;
  G.o.send({ t: 'arcade', id: G.o.id, score: G.S.score, secs: G.t0 ? Math.round((performance.now() - G.t0) / 1000) : 0 });
}
const DIRS = { up: { dx: 0, dy: -1 }, down: { dx: 0, dy: 1 }, left: { dx: -1, dy: 0 }, right: { dx: 1, dy: 0 } };
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
// this frame's hop: a key pressed (held: again every 170 ms), the pad's stick or d-pad the same way, a tap - toward it
function controls(now) {
  let hop = null, btn = false;
  for (const [code, at] of G.keys) { const d = KEYS[code]; if (d && now - at >= 170) { G.keys.set(code, now); hop = DIRS[d]; } }
  for (const p of navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []) {
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0, B = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
    const d = B(12) || ay < -0.5 ? 'up' : B(13) || ay > 0.5 ? 'down' : B(14) || ax < -0.5 ? 'left' : B(15) || ax > 0.5 ? 'right' : '';
    if (d && (d !== G.pad.dir || now - G.pad.at >= 170)) { G.pad.at = now; hop = DIRS[d]; }
    G.pad.dir = d;
    if (B(0)) btn = true;
  }
  if (G.tap && G.phase === 'play') {
    const S = G.S, dx = G.tap.x - (S.px * CELL + CELL / 2), dy = G.tap.y - (yOf(S.py) + CELL / 2);
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) hop = Math.abs(dx) > Math.abs(dy) ? DIRS[dx < 0 ? 'left' : 'right'] : DIRS[dy < 0 ? 'up' : 'down'];
  }
  G.tap = null;
  const press = G.pressed || (btn && !G.pad.btn);
  G.pad.btn = btn; G.pressed = false;
  return { hop, press };
}
function frame(c) {
  if (G.phase === 'title') { if (c.press) { G.phase = 'play'; G.t0 = performance.now(); } return; }
  if (G.phase === 'over') { if (c.press && performance.now() - G.overAt > 900) G.o.close(); return; }
  const S = G.S;
  step(S, STEP, c.hop);
  if (S.ev === 'hit') { G.flash = performance.now(); if (G.o.sfx) G.o.sfx('bad', 0.5); }
  if ((S.ev === 'door' || S.ev === 'level') && G.o.sfx) G.o.sfx('good', S.ev === 'level' ? 0.7 : 0.4);
  if (S.over) { G.phase = 'over'; G.overAt = performance.now(); if (S.score > G.best) { G.best = S.score; G.newBest = true; } report(); }
}
const R = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
function walker(g, x, y, step, col = '#ffd9a8') {
  R(g, '#2a2f6a', x + 5, y + 6, 6, 5); R(g, col, x + 6, y + 2, 4, 4); R(g, '#5a3a1a', x + 6, y + 1, 4, 2);
  R(g, '#1c1c22', x + 5 + (step ? 1 : 0), y + 11, 2, 3); R(g, '#1c1c22', x + 9 - (step ? 1 : 0), y + 11, 2, 3);
}
function draw(now) {
  const g = G.g, S = G.S, k = Math.min(2.2, 1 + 0.12 * S.level);
  fitScreen(G.cv, g, W, H, true);
  R(g, '#0a0c14', 0, 0, W, H);
  // the far side: the station's wall and its five doors
  R(g, '#3a2c2a', 0, yOf(0), W, CELL); R(g, '#5a4038', 0, yOf(0), W, 3);
  DOORS.forEach((c, i) => { R(g, S.doors[i] ? '#ffd23a' : '#12161e', c * CELL + 2, yOf(0) + 4, 12, 12); if (S.doors[i]) walker(g, c * CELL, yOf(0) + 2, false); else R(g, '#2a3a52', c * CELL + 4, yOf(0) + 6, 8, 3); });
  // the rail yard: ballast, sleepers, the rails, each track's signal at the end its train comes from
  for (const T of TRACKS) {
    const y = yOf(T.row), tr = trainOf(T, S.t, k);
    R(g, '#2a2622', 0, y, W, CELL);
    for (let x = 2; x < W; x += 8) R(g, '#3a3028', x, y + 3, 3, 10);
    R(g, '#8a8f98', 0, y + 4, W, 1); R(g, '#8a8f98', 0, y + 11, W, 1);
    const sx = T.dir > 0 ? 1 : W - 5;
    R(g, '#15171c', sx, y + 5, 4, 6); R(g, tr.warn && Math.floor(now / 120) % 2 ? '#ff3a3a' : tr.x0 !== null ? '#ff3a3a' : '#3a1a1a', sx + 1, y + 6, 2, 2);
    if (tr.x0 !== null) {
      R(g, '#c8ccd4', tr.x0, y + 2, TRAIN_LEN, 12); R(g, '#3a6ab0', tr.x0, y + 9, TRAIN_LEN, 3); R(g, '#e8b23a', T.dir > 0 ? tr.x1 - 3 : tr.x0, y + 4, 3, 6);
      for (let x = 8; x < TRAIN_LEN - 8; x += 12) R(g, '#1c2a3a', tr.x0 + x, y + 4, 8, 4);
    }
  }
  // the median, the road and its lanes, the near pavement
  R(g, '#7a7f88', 0, yOf(MEDIAN), W, CELL); R(g, '#9aa0aa', 0, yOf(MEDIAN), W, 2);
  for (const L of LANES) {
    const y = yOf(L.row);
    R(g, '#24262c', 0, y, W, CELL);
    if (L.row > 7) for (let x = 4; x < W; x += 16) R(g, '#5a5d66', x, y, 8, 1);
    carsOf(L, S.t, k).forEach(([x0], i) => {
      const col = CARS[(i + L.row) % CARS.length];
      if (L.k === 'bike') { R(g, '#1c1c22', x0, y + 7, L.len, 3); R(g, col, x0 + 3, y + 4, 4, 4); }
      else if (L.k === 'truck') { R(g, '#d8d8d0', x0 + (L.dir > 0 ? 0 : 8), y + 2, 20, 12); R(g, col, x0 + (L.dir > 0 ? 20 : 0), y + 3, 8, 10); R(g, '#1c2a3a', x0 + (L.dir > 0 ? 24 : 1), y + 5, 3, 6); }
      else { R(g, col, x0, y + 3, L.len, 10); R(g, '#1c2a3a', x0 + (L.dir > 0 ? 8 : 2), y + 5, 4, 6); R(g, '#fff3b0', L.dir > 0 ? x0 + L.len - 1 : x0, y + 4, 1, 2); R(g, '#fff3b0', L.dir > 0 ? x0 + L.len - 1 : x0, y + 10, 1, 2); }
    });
  }
  R(g, '#7a7f88', 0, yOf(START), W, CELL); R(g, '#5a5f68', 0, yOf(START) + 14, W, 2);
  // you
  if (G.phase !== 'title') {
    if (S.dead > 0) { if (Math.floor(now / 80) % 2) R(g, '#ff5a5a', S.px * CELL + 3, yOf(S.py) + 9, 10, 4); }
    else if (!S.over) walker(g, S.px * CELL, yOf(S.py), S.hops % 2 === 1);
  }
  // the top line: the score, the lives, the clock
  led(g, S.score, 4, 3, '#7ae0ff', 10, 5);
  for (let i = 0; i < S.lives; i++) R(g, '#ffd9a8', W - 10 - i * 8, 5, 5, 7);
  text(g, `LEVEL ${S.level + 1}`, W / 2 - 34, 6, '#aab');
  R(g, '#1c2a3a', W / 2 + 8, 6, 60, 5); R(g, S.clock < 8 ? '#ff5a5a' : '#8aff6a', W / 2 + 8, 6, Math.max(0, Math.round(60 * S.clock / CLOCK)), 5);
  if (now - G.flash < 160) R(g, 'rgba(255,60,60,.18)', 0, TOP, W, H - TOP);
  if (G.phase === 'title') {
    R(g, 'rgba(6,8,14,.72)', 0, TOP, W, H - TOP);
    text(g, 'JAYWALKER', W / 2 + 2, 58, '#3a1a12', 4, 'c', false); text(g, 'JAYWALKER', W / 2, 56, '#ffd23a', 4, 'c', false);
    text(g, 'CROSS THE ROAD AND THE RAIL YARD', W / 2, 96, '#aab', 1, 'c');
    text(g, 'TO THE FIVE STATION DOORS', W / 2, 106, '#aab', 1, 'c');
    if (G.best) text(g, `BEST: ${G.best}`, W / 2, 122, '#ffd23a', 1, 'c');
    if (Math.floor(now / 500) % 2) text(g, 'PRESS START', W / 2, 142, '#fff', 2, 'c');
    text(g, 'ARROWS TO HOP - OR TAP WHERE TO GO', W / 2, 200, '#778', 1, 'c');
  } else if (G.phase === 'over') {
    banner(g, W, 92, G.newBest ? `A NEW BEST: ${S.score}` : `GAME OVER: ${S.score}`, G.newBest ? '#8aff6a' : '#ff8a5a');
    if (Math.floor(now / 500) % 2) text(g, 'PRESS TO LEAVE', W / 2, 118, '#fff', 1, 'c');
  }
}
