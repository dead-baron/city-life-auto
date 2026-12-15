// The TV at home, watched (the owner, 12-14: "home theatres can actually let you watch movies"): a film on a screen of
// its own over the room - the set in the dark, the film on it (client/cinema.js film: the Grand Theatre's and the
// drive-in's drawing, the title card first, THE END last), its light on the floor, and under it what's on. The server
// says which film and what the remote can step through - tonight's films and your own (server/systems/hometv.js;
// shared/hometv.js). Loaded through client/arcade.js the first time someone watches: the page's start code never sees it.
//   start({ id, film, films, len, send, close }) - film: the one chosen; films: the listing, in the remote's order
//   stop() - the screen shut: the server is told ({ t: 'arcade', id, score: films seen to the end, secs })
// Controls: left / right (A, D, the arrows, the stick or the d-pad; a tap on the screen's left or right third) - the
// film before, the film after; a film over, the next comes on. Esc / B / the X leaves.
import { fitScreen } from './arcscreen.js';
import { text, panel } from './arcart.js';
import { film } from './cinema.js';
import { filmById } from '../shared/hometv.js';

const W = 256, H = 224, SX = 17, SY = 16, SW = 222, SH = 120;   // (the screen in the set: 1.85 to 1, a cinema's)
let G = null;

export function start(o) {
  stop();
  const cv = document.getElementById('arc-cv'), g = cv.getContext('2d');
  const list = (o.films || []).filter((id) => filmById(id));
  if (!list.length) { o.close(); return; }
  cv.style.aspectRatio = '';
  G = { o, cv, g, list, k: Math.max(0, list.indexOf(o.film)), t0: performance.now(), began: performance.now(), seen: 0, len: o.len || 75, padHeld: 0 };
  G.onKey = (e) => { if (e.repeat) return; if (e.code === 'ArrowLeft' || e.code === 'KeyA') turn(-1); else if (e.code === 'ArrowRight' || e.code === 'KeyD') turn(1); };
  G.onPtr = (e) => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width; if (x < 0.3) turn(-1); else if (x > 0.7) turn(1); };
  addEventListener('keydown', G.onKey); cv.addEventListener('pointerdown', G.onPtr);
  const tick = (now) => { if (!G) return; G.raf = requestAnimationFrame(tick); frame(now); };
  G.raf = requestAnimationFrame(tick);
}
// the film before (-1) or after (1) in the listing, from its start
function turn(d) { if (G.list.length < 2 && d) { G.t0 = performance.now(); return; } G.k = (G.k + d + G.list.length) % G.list.length; G.t0 = performance.now(); }
export function stop() {
  if (!G) return;
  cancelAnimationFrame(G.raf);
  removeEventListener('keydown', G.onKey); G.cv.removeEventListener('pointerdown', G.onPtr);
  G.o.send({ t: 'arcade', id: G.o.id, score: G.seen, secs: Math.round((performance.now() - G.began) / 1000) });
  G = null;
}
// the pad's stick or d-pad, pushed over: one film each push
function pad() {
  let d = 0;
  for (const p of navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []) {
    if ((p.axes[0] || 0) < -0.5 || (p.buttons[14] && p.buttons[14].pressed)) d = -1;
    if ((p.axes[0] || 0) > 0.5 || (p.buttons[15] && p.buttons[15].pressed)) d = 1;
  }
  if (d && d !== G.padHeld) turn(d);
  G.padHeld = d;
}
// where a film stands t seconds in: its picture's time, and whether the listing moves on (a breath after THE END)
export const stageAt = (t, len) => ({ at: Math.min(t, len), next: t >= len + 1.5 });
function frame(now) {
  pad();
  let st = stageAt((now - G.t0) / 1000, G.len);
  if (st.next) { G.seen++; turn(1); st = stageAt(0, G.len); }
  const g = G.g, f = filmById(G.list[G.k]);
  fitScreen(G.cv, g, W, H);
  g.fillStyle = '#06070b'; g.fillRect(0, 0, W, H);
  // the set: its case, the film, the stand
  g.fillStyle = '#14161d'; g.fillRect(SX - 5, SY - 5, SW + 10, SH + 10);
  const light = film(g, SX, SY, SW, SH, st.at, f, G.len);
  g.fillStyle = '#14161d'; g.fillRect(W / 2 - 22, SY + SH + 5, 44, 5); g.fillRect(W / 2 - 40, SY + SH + 10, 80, 3);
  g.fillStyle = '#2a8a3a'; g.fillRect(SX + SW - 2, SY + SH + 1, 2, 2);   // (its little light)
  // the film's light on the floor in front of it
  const [r, gr, b] = light, fy = SY + SH + 13, G2 = g.createLinearGradient(0, fy, 0, fy + 34);
  G2.addColorStop(0, `rgba(${r | 0},${gr | 0},${b | 0},.30)`); G2.addColorStop(1, `rgba(${r | 0},${gr | 0},${b | 0},0)`);
  g.fillStyle = G2; g.beginPath(); g.moveTo(SX + 10, fy); g.lineTo(SX + SW - 10, fy); g.lineTo(W, fy + 34); g.lineTo(0, fy + 34); g.closePath(); g.fill();
  // what's on
  panel(g, 8, 178, W - 16, 38);
  text(g, f.title, W / 2, 183, '#ffd23a', 1, 'c');
  text(g, f.tag.replace(/[^A-Za-z0-9 .:!?$/-]/g, ' '), W / 2, 192, '#aab', 1, 'c');
  const left = Math.max(0, Math.ceil(G.len - st.at)), many = G.list.length > 1;
  text(g, `${many ? '< ' : ''}${G.k + 1} OF ${G.list.length}${many ? ' >' : ''}`, W / 2, 203, '#fff', 1, 'c');
  text(g, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, W - 14, 203, '#778', 1, 'r');
  if (many) text(g, 'LEFT RIGHT', 14, 203, '#778');
}
