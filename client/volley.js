// VOLLEY, the TV's own game (the owner, 12-14: "Add some simple video game like a [Pong]-like game to the tv"): a paddle
// each side and a ball, a set against the TV - first to seven (HOME_TV.volley.to, sent with the credit). Your paddle on
// the left; the ball comes off a paddle steeper the nearer its end it was struck and a little quicker every time, so a
// rally builds; past a paddle is a point to the other side, and whoever lost it is served to. The TV's paddle is
// quick but not perfect: it reads the ball late and can't cover a steep one at full pace. On the arcade's screen
// (256 x 224, the old consoles' size), loaded through client/arcade.js the first time someone plays.
//   start({ id, to, best, send, close }) - the title, then the set; at its end (or leaving) the score goes to the server
//     ({ t: 'arcade', id, score, them, win, secs }: server arcade.js onScore - a win counted, nothing else: it's free)
//   stop() - the screen shut
// Controls: up / down (W, S, the arrows; the stick or the d-pad), or the mouse or a finger - the paddle follows it.
// Any button starts; Esc / B leaves.
import { fitScreen } from './arcscreen.js';
import { text, textW, led, banner } from './arcart.js';

export const W = 256, H = 224, STEP = 1 / 120;
const TOP = 18, BOT = H - 8, PW = 4, PH = 30, BALL = 4, PX = 12, CX = W - 12 - PW;
const SERVE = 118, FASTER = 1.055, MAX = 300, MY_SPEED = 190, CPU_SPEED = 128, STEEP = 0.95;   // (px/s; STEEP: the steepest a paddle sends it, radians)
let G = null;

// ---- the set, without a screen (a test plays it: test/hometv.test.js) --------------------------------------------------
export function newSet(to = 7) { return { to, me: 0, cpu: 0, py: (TOP + BOT) / 2, cy: (TOP + BOT) / 2, bx: W / 2, by: (TOP + BOT) / 2, vx: 0, vy: 0, wait: 1, toward: 1, rally: 0, aim: (TOP + BOT) / 2, seed: 7, over: false, hit: 0, point: 0 }; }
const rnd = (S) => { S.seed = (Math.imul(S.seed, 1103515245) + 12345) >>> 0; return (S.seed >>> 8) / 16777216; };
function serve(S) {
  const a = (rnd(S) - 0.5) * 0.7;
  S.bx = W / 2; S.by = TOP + 30 + rnd(S) * (BOT - TOP - 60); S.vx = Math.cos(a) * SERVE * S.toward; S.vy = Math.sin(a) * SERVE; S.rally = 0;
}
// off a paddle: steeper the nearer its end, a little quicker; dir: +1 from yours, -1 from the TV's
function strike(S, padY, dir) {
  const off = Math.max(-1, Math.min(1, (S.by - padY) / (PH / 2 + BALL / 2))), sp = Math.min(MAX, Math.hypot(S.vx, S.vy) * FASTER), a = off * STEEP;
  S.vx = Math.cos(a) * sp * dir; S.vy = Math.sin(a) * sp; S.rally++; S.hit = dir;
}
// the TV's paddle: it looks where the ball will be only once it's coming and past the middle of the way, with an eye
// that's a little off, and it can't run flat out for a steep one
export function cpuMove(S, dt) {
  if (S.vx > 0 && S.bx > W * 0.34) {
    const t = (CX - S.bx) / S.vx;
    let y = S.by + S.vy * t;
    const span = BOT - TOP - BALL;   // (the walls fold the path back)
    y = ((y - TOP - BALL / 2) % (2 * span) + 2 * span) % (2 * span); if (y > span) y = 2 * span - y;
    S.aim = y + TOP + BALL / 2 + (S.err || 0);
  } else if (S.vx <= 0) { S.aim = (TOP + BOT) / 2; S.err = (rnd(S) - 0.5) * (PH * 0.9 + Math.min(20, S.rally * 1.6)); }
  const d = S.aim - S.cy, v = CPU_SPEED * dt;
  S.cy += Math.abs(d) <= v ? d : Math.sign(d) * v;
  S.cy = Math.max(TOP + PH / 2, Math.min(BOT - PH / 2, S.cy));
}
// one step: `move` your paddle's pace (-1 .. 1), or `to` a height to go to (the mouse, a finger)
export function stepSet(S, dt, move = 0, to = null) {
  S.point = 0; S.hit = 0;
  if (S.over) return;
  if (to !== null) { const d = to - S.py, v = MY_SPEED * 1.6 * dt; S.py += Math.abs(d) <= v ? d : Math.sign(d) * v; } else S.py += move * MY_SPEED * dt;
  S.py = Math.max(TOP + PH / 2, Math.min(BOT - PH / 2, S.py));
  cpuMove(S, dt);
  if (S.wait > 0) { S.wait -= dt; if (S.wait <= 0) serve(S); return; }
  S.bx += S.vx * dt; S.by += S.vy * dt;
  if (S.by < TOP + BALL / 2) { S.by = 2 * (TOP + BALL / 2) - S.by; S.vy = Math.abs(S.vy); }
  if (S.by > BOT - BALL / 2) { S.by = 2 * (BOT - BALL / 2) - S.by; S.vy = -Math.abs(S.vy); }
  const reach = PH / 2 + BALL / 2;
  if (S.vx < 0 && S.bx - BALL / 2 <= PX + PW && S.bx - BALL / 2 >= PX - 6 && Math.abs(S.by - S.py) <= reach) { S.bx = PX + PW + BALL / 2; strike(S, S.py, 1); }
  else if (S.vx > 0 && S.bx + BALL / 2 >= CX && S.bx + BALL / 2 <= CX + PW + 6 && Math.abs(S.by - S.cy) <= reach) { S.bx = CX - BALL / 2; strike(S, S.cy, -1); }
  if (S.bx < -BALL) { S.cpu++; S.point = -1; S.toward = -1; S.wait = 1; S.vx = S.vy = 0; S.bx = W / 2; }
  else if (S.bx > W + BALL) { S.me++; S.point = 1; S.toward = 1; S.wait = 1; S.vx = S.vy = 0; S.bx = W / 2; }
  if (S.me >= S.to || S.cpu >= S.to) S.over = true;
}

// ---- the screen ------------------------------------------------------------------------------------------------------
export function start(o) {
  stop();
  const cv = document.getElementById('arc-cv'), g = cv.getContext('2d');
  cv.style.aspectRatio = '';
  G = { o, cv, g, S: newSet(o.to || 7), phase: 'title', t0: 0, keys: new Set(), ptrY: null, pressed: false, padHeld: false, acc: 0, last: performance.now(), sent: false, flash: 0, wins: o.best || 0 };
  G.S.seed = (performance.now() * 1000) >>> 0 || 7;
  G.onKey = (e) => { if (e.repeat) return; const down = e.type === 'keydown'; if (down) G.keys.add(e.code); else G.keys.delete(e.code); if (down && e.code !== 'Escape') { G.pressed = true; G.ptrY = null; } };
  G.onPtr = (e) => {
    const r = cv.getBoundingClientRect();
    if (e.type === 'pointerdown') G.pressed = true;
    if (e.type === 'pointerup' || e.type === 'pointercancel') { if (e.pointerType !== 'mouse') G.ptrY = null; } else G.ptrY = (e.clientY - r.top) / r.height * H;
  };
  addEventListener('keydown', G.onKey); addEventListener('keyup', G.onKey);
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) cv.addEventListener(t, G.onPtr);
  const tick = (now) => {
    if (!G) return;
    G.raf = requestAnimationFrame(tick);
    G.acc = Math.min(0.25, G.acc + (now - G.last) / 1000); G.last = now;
    const c = controls();
    while (G && G.acc >= STEP) { step(c); G.acc -= STEP; c.press = false; }
    if (G) draw(now);
  };
  G.raf = requestAnimationFrame(tick);
}
export function stop() {
  if (!G) return;
  cancelAnimationFrame(G.raf);
  removeEventListener('keydown', G.onKey); removeEventListener('keyup', G.onKey);
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) G.cv.removeEventListener(t, G.onPtr);
  report();
  G = null;
}
function report() {
  if (G.sent) return;
  G.sent = true;
  const S = G.S;
  G.o.send({ t: 'arcade', id: G.o.id, score: S.me, them: S.cpu, win: S.over && S.me >= S.to ? 1 : 0, secs: G.t0 ? Math.round((performance.now() - G.t0) / 1000) : 0 });
}
function controls() {
  let my = 0, btn = false;
  if (G.keys.has('ArrowUp') || G.keys.has('KeyW')) my -= 1;
  if (G.keys.has('ArrowDown') || G.keys.has('KeyS')) my += 1;
  for (const p of navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []) {
    if (Math.abs(p.axes[1] || 0) > 0.25) { my = p.axes[1]; G.ptrY = null; }
    if (p.buttons[12] && p.buttons[12].pressed) { my = -1; G.ptrY = null; }
    if (p.buttons[13] && p.buttons[13].pressed) { my = 1; G.ptrY = null; }
    if (p.buttons[0] && p.buttons[0].pressed) btn = true;
  }
  const press = G.pressed || (btn && !G.padHeld);
  G.padHeld = btn; G.pressed = false;
  return { my, to: my ? null : G.ptrY, press };
}
function step(c) {
  if (G.phase === 'title') { if (c.press) { G.phase = 'play'; G.t0 = performance.now(); } return; }
  if (G.phase === 'over') { if (c.press && performance.now() - G.overAt > 700) G.o.close(); return; }
  const S = G.S;
  stepSet(S, STEP, c.my, c.to);
  if (S.point) G.flash = performance.now();
  if (S.over) { G.phase = 'over'; G.overAt = performance.now(); if (S.me >= S.to) G.wins++; report(); }
}
function draw(now) {
  const g = G.g, S = G.S;
  fitScreen(G.cv, g, W, H, true);
  g.fillStyle = '#060a12'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1c2a3a'; g.fillRect(0, TOP - 2, W, 2); g.fillRect(0, BOT, W, 2);
  for (let y = TOP + 3; y < BOT - 3; y += 10) g.fillRect(W / 2 - 1, y, 2, 5);
  led(g, S.me, W / 2 - 40, 3, '#7ae0ff', 11, 2); led(g, S.cpu, W / 2 + 22, 3, '#ff8a5a', 11, 2);
  text(g, 'YOU', 6, 6, '#7ae0ff'); text(g, 'THE TV', W - 6, 6, '#ff8a5a', 1, 'r');
  g.fillStyle = '#7ae0ff'; g.fillRect(PX, Math.round(S.py - PH / 2), PW, PH);
  g.fillStyle = '#ff8a5a'; g.fillRect(CX, Math.round(S.cy - PH / 2), PW, PH);
  if (G.phase !== 'title' && S.wait <= 0) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(S.bx - BALL / 2), Math.round(S.by - BALL / 2), BALL, BALL); }
  if (now - G.flash < 220) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, TOP, W, BOT - TOP); }
  if (G.phase === 'title') {
    text(g, 'VOLLEY', W / 2 + 2, 62, '#12324a', 4, 'c', false); text(g, 'VOLLEY', W / 2, 60, '#7ae0ff', 4, 'c', false);
    text(g, `FIRST TO ${S.to} TAKES THE SET`, W / 2, 100, '#aab', 1, 'c');
    if (G.wins) text(g, `SETS WON: ${G.wins}`, W / 2, 114, '#ffd23a', 1, 'c');
    if (Math.floor(now / 500) % 2) text(g, 'PRESS START', W / 2, 140, '#fff', 2, 'c');
    text(g, 'UP DOWN OR DRAG TO MOVE YOUR PADDLE', W / 2, 200, '#778', 1, 'c');
  } else if (G.phase === 'over') {
    banner(g, W, 90, S.me >= S.to ? `YOUR SET ${S.me}-${S.cpu}!` : `THE TV TAKES IT ${S.cpu}-${S.me}`, S.me >= S.to ? '#8aff6a' : '#ff8a5a');
    if (Math.floor(now / 500) % 2) text(g, 'PRESS TO LEAVE', W / 2, 116, '#fff', 1, 'c');
  } else if (S.wait > 0 && (S.me || S.cpu)) text(g, S.toward > 0 ? 'YOUR POINT' : 'THE TV\'S POINT', W / 2, 60, S.toward > 0 ? '#7ae0ff' : '#ff8a5a', 1, 'c');
  void textW;
}
