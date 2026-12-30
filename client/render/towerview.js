// The tower job's floors as you see them (server/systems/tower.js; shared/towerrooms.js), over the rooms homeview.js draws: what each
// guard and camera sees, a cone of light on the floor that stops at what stands in the way; the beams, lit or not; the breakers, how
// long each stays off; the numbers read; the prize in its case, or in your hands; how sure they are of you, over your head; the
// alarm. Drawn from st.tw (the server's word, twenty times a second) with the guards' own spots (st.folk). under: on the floor,
// before the people; over: after them. Loaded with homeview.js - only once you go in somewhere.
import { TOWER_FLOORS, KEYS, sees } from '../../shared/towerrooms.js';
import { TOWER } from '../../shared/rules-missions.js';

const T = 32, TAU = Math.PI * 2;
const COL = [[255, 226, 130], [255, 160, 60], [255, 70, 60]];   // (on his round; something there; after somebody)
export function cone(g, L, x, y, a, c, k) {
  const n = 18, R = TOWER.see; g.beginPath(); g.moveTo(x, y);
  for (let i = 0; i <= n; i++) {
    const t = a - TOWER.half + (TOWER.half * 2 * i) / n, cx = Math.cos(t), cy = Math.sin(t);
    let d = 10; while (d < R && sees(L, x + cx * (d - 10), y + cy * (d - 10), x + cx * d, y + cy * d)) d += 10;
    g.lineTo(x + cx * d, y + cy * d);
  }
  g.closePath();
  const G = g.createRadialGradient(x, y, 4, x, y, R); G.addColorStop(0, `rgba(${c},${0.42 * k})`); G.addColorStop(0.65, `rgba(${c},${0.24 * k})`); G.addColorStop(1, `rgba(${c},0)`);
  g.fillStyle = G; g.fill(); g.strokeStyle = `rgba(${c},${0.3 * k})`; g.lineWidth = 1; g.stroke();
}
export function under(g, L, st, now, folkAt) {
  const w = st.tw, F = TOWER_FLOORS[L.tower - 1];
  if (!w || !F) return;
  (st.folk || []).forEach((f, i) => { const at = folkAt(f), s = w.g[i] || 0; cone(g, L, at[0], at[1], f[2], COL[s], s ? 1.15 : 1); });
  for (const c of w.c || []) cone(g, L, c[0], c[1], c[2], c[3] ? COL[1] : [150, 210, 255], 1);
  F.beams.forEach((B, i) => { const [x0, y0, x1, y1] = B.b.map((v) => v * T), on = w.b[i]; g.strokeStyle = on ? 'rgba(255,60,60,.22)' : 'rgba(255,90,90,.10)'; g.lineWidth = on ? 10 : 2; if (!on) g.setLineDash([3, 7]); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]); });
}
export const text = (g, s, x, y, c, px = 9) => { g.font = `700 ${px}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(0,0,0,.75)'; g.fillText(s, x + 1, y + 1); g.fillStyle = c; g.fillText(s, x, y); };
export const plate = (g, x, y, w, h, c = 'rgba(12,16,28,.86)') => { g.fillStyle = c; g.fillRect(x - w / 2, y - h / 2, w, h); };
// what stands in the case, by whose tower it is (w.a): the family's egg, the bank's stone, the Syndicate's book, the prototype
function prize(g, x, y, r, now, a) {
  if (a === 1) return stone(g, x, y, r, now);
  const k = (Math.sin(now / 260) + 1) / 2;
  g.save();
  if (a === 0) {
    g.shadowColor = 'rgba(255,200,90,.9)'; g.shadowBlur = 8; g.fillStyle = '#d89a28'; g.beginPath(); g.ellipse(x, y, r * 0.78, r * 1.05, 0, 0, TAU); g.fill(); g.shadowBlur = 0;
    g.fillStyle = '#ffd878'; g.beginPath(); g.ellipse(x - r * 0.2, y - r * 0.3, r * 0.4, r * 0.55, 0, 0, TAU); g.fill();
    g.strokeStyle = '#8a4a1c'; g.lineWidth = 1; g.beginPath(); for (let i = -3; i <= 3; i++) g.lineTo(x + i * r * 0.24, y + r * 0.2 + (i % 2 ? -1.6 : 1.6)); g.stroke();
  } else if (a === 2) {
    g.shadowColor = 'rgba(255,80,90,.8)'; g.shadowBlur = 8; g.fillStyle = '#17141c'; g.fillRect(x - r * 0.8, y - r, r * 1.6, r * 2); g.shadowBlur = 0;
    g.fillStyle = '#e8e0cc'; g.fillRect(x + r * 0.8 - 2, y - r + 1.5, 1.5, r * 2 - 3); g.strokeStyle = '#c8a050'; g.lineWidth = 1; g.strokeRect(x - r * 0.8 + 1.5, y - r + 1.5, r * 1.6 - 4.5, r * 2 - 3); g.fillStyle = '#b02838'; g.fillRect(x - 1.5, y + r - 1, 3, 4);
  } else {
    g.shadowColor = 'rgba(90,240,255,.95)'; g.shadowBlur = 9; g.fillStyle = '#1c2a34'; g.fillRect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7); g.shadowBlur = 0;
    g.strokeStyle = `rgba(120,245,255,${0.6 + 0.4 * k})`; g.lineWidth = 1.5; g.strokeRect(x - r * 0.85 + 1, y - r * 0.85 + 1, r * 1.7 - 2, r * 1.7 - 2); g.fillStyle = `rgba(150,250,255,${0.55 + 0.45 * k})`; g.fillRect(x - 2, y - 2, 4, 4);
  }
  g.restore();
}
// a cut stone, r px across half
function stone(g, x, y, r, now) {
  const p = [[0, -r], [r * 0.8, -r * 0.35], [r * 0.6, r * 0.55], [0, r], [-r * 0.6, r * 0.55], [-r * 0.8, -r * 0.35]];
  g.save(); g.shadowColor = 'rgba(90,170,255,.9)'; g.shadowBlur = 8; g.fillStyle = '#2e6fe0'; g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(x + a, y + b) : g.moveTo(x + a, y + b))); g.closePath(); g.fill(); g.restore();
  g.fillStyle = '#8fc4ff'; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.8, y - r * 0.35); g.lineTo(x, y - r * 0.1); g.lineTo(x - r * 0.8, y - r * 0.35); g.closePath(); g.fill();
  g.fillStyle = '#1c4aa8'; g.beginPath(); g.moveTo(x, y + r); g.lineTo(x + r * 0.6, y + r * 0.55); g.lineTo(x, y - r * 0.1); g.closePath(); g.fill();
  const k = (Math.sin(now / 260) + 1) / 2; g.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * k})`; const s = 1 + k * 1.5; g.fillRect(x - r * 0.35 - s / 2, y - r * 0.5 - 3, s, 6); g.fillRect(x - r * 0.35 - 3, y - r * 0.5 - s / 2, 6, s);
}
export function over(g, L, st, now, me, folkAt) {
  const w = st.tw, F = TOWER_FLOORS[L.tower - 1];
  if (!w || !F) return;
  for (const c of w.c || []) { g.save(); g.translate(c[0], c[1] - 22); g.rotate(c[2]); g.fillStyle = '#20242c'; g.fillRect(-6, -4, 13, 8); g.fillStyle = '#8a92a0'; g.fillRect(-6, -4, 13, 2); g.fillStyle = c[3] ? '#ff4a3a' : '#7ad8ff'; g.fillRect(6, -2, 3, 4); g.restore(); }
  F.beams.forEach((B, i) => {   // (waist high: a lit line and its glow, the two posts it runs between)
    const [x0, y0, x1, y1] = B.b.map((v) => v * T), on = w.b[i], z = 13;
    for (const [x, y] of [[x0, y0], [x1, y1]]) { g.fillStyle = '#2a2e36'; g.fillRect(x - 2, y - z - 5, 4, z + 5); g.fillStyle = on ? '#ff5a4a' : '#5a3030'; g.fillRect(x - 2, y - z - 5, 4, 3); }
    if (!on) return;
    g.save(); g.shadowColor = 'rgba(255,40,40,.9)'; g.shadowBlur = 7; g.strokeStyle = `rgba(255,${80 + 40 * Math.sin(now / 90)},80,.95)`; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0 - z); g.lineTo(x1, y1 - z); g.stroke(); g.restore();
  });
  F.breakers.forEach((q, i) => { const side = q[0] < L.cols / 2 ? -1 : 1, x = (q[0] + 0.5) * T + side * 15, y = (q[1] + 0.5) * T - 20, left = w.p[i] || 0; plate(g, x, y, 13, 20, '#2a3038'); g.fillStyle = '#c8a020'; g.fillRect(x - 6.5, y - 10, 13, 2); g.fillStyle = left > 0 ? '#ff5a4a' : '#5aff8a'; g.fillRect(x - 2, y - 6, 4, 4); g.fillStyle = '#d8dce4'; g.fillRect(x - 1.5, left > 0 ? y + 2 : y - 1, 3, 6); if (left > 0) text(g, `${Math.ceil(left)}`, x - side * 14, y, left < 3 ? '#ff6a5a' : '#ffffff', 11); });
  F.notes.forEach((q, i) => { const x = (q[0] + 0.5) * T, y = (q[1] + 0.5) * T - 12, read = (w.n || []).includes(i); g.fillStyle = read ? '#8a8a80' : '#fff6c0'; g.fillRect(x - 5, y - 4, 10, 8); if (read) return; g.fillStyle = '#a89a50'; for (let k = 0; k < 3; k++) g.fillRect(x - 3, y - 2 + k * 2, 6, 0.8); const b = Math.sin(now / 240) * 2; text(g, '!', x, y - 16 + b, '#ffe27a', 12); });
  // the lab's posts, a color and its letter each, lit once pressed; the screen on its stand: the order, while it is up
  (F.keys || []).forEach((q, i) => {
    const x = (q[0] + 0.5) * T, y = (q[1] + 0.5) * T, lit = (w.q || []).includes(i), c = KEYS[i][1];
    g.fillStyle = '#2a3038'; g.fillRect(x - 6, y - 22, 12, 26); g.fillStyle = '#4a525e'; g.fillRect(x - 6, y - 22, 12, 2);
    g.fillStyle = '#12161c'; g.beginPath(); g.arc(x, y - 28, 10, 0, TAU); g.fill();
    g.save(); g.shadowColor = c; g.shadowBlur = lit ? 18 : 5; g.fillStyle = c; g.beginPath(); g.arc(x, y - 28, 8, 0, TAU); g.fill(); g.restore();
    if (lit) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y - 28, 9, 0, TAU); g.stroke(); } else { g.fillStyle = 'rgba(10,14,20,.38)'; g.beginPath(); g.arc(x, y - 28, 8, 0, TAU); g.fill(); }
    text(g, KEYS[i][0][0].toUpperCase(), x, y - 27.5, '#fff', 11);
  });
  if (F.screen) {
    const x = (F.screen[0] + 0.5) * T, y = (F.screen[1] + 0.5) * T - 32; g.fillStyle = '#2a3038'; g.fillRect(x - 2, y + 9, 4, 22); plate(g, x, y, 76, 22, '#10161e'); g.strokeStyle = '#5aa8ff'; g.lineWidth = 1; g.strokeRect(x - 38, y - 11, 76, 22);
    if (w.o) w.o.forEach((k, i) => { const X = x - 27 + i * 18; g.fillStyle = KEYS[k][1]; g.beginPath(); g.arc(X, y, 6.5, 0, TAU); g.fill(); text(g, KEYS[k][0][0].toUpperCase(), X, y + 0.5, '#fff', 9); });
    else text(g, 'ORDER ?', x, y, `rgba(150,210,255,${0.8 + 0.2 * Math.sin(now / 300)})`, 11);
  }
  const P = L.pieces.find((p) => p.ch === 'G');
  if (P && !w.z) prize(g, P.x + P.w / 2, P.y + P.h / 2 - 28 + Math.sin(now / 500) * 1.2, 7, now, w.a);
  (st.folk || []).forEach((f, i) => { const s = w.g[i], at = folkAt(f); if (s) text(g, s === 2 ? '!' : '?', at[0], at[1] - 52 + Math.sin(now / 90) * (s === 2 ? 1.5 : 0.5), s === 2 ? '#ff5a4a' : '#ffc04a', 17); });
  if (w.z === 2) prize(g, me.x, me.y - 56, 6, now, w.a);
  if (w.s > 0) {   // how sure they are of you
    const y = me.y - (w.z === 2 ? 72 : 54), k = Math.min(1, w.s); plate(g, me.x, y, 34, 7); g.fillStyle = k >= 1 ? '#ff4a3a' : k > 0.55 ? '#ff9a3a' : '#ffe27a'; g.fillRect(me.x - 16, y - 2.5, 32 * k, 5);
  }
}
// the whole screen, after everything (CSS px): the alarm's red edge
export function screen(g, W, H, st, now) {
  const w = st.tw;
  if (!w || w.r < 0) return;
  const k = 0.16 + 0.12 * Math.sin(now / 170), G = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7); G.addColorStop(0, 'rgba(255,30,30,0)'); G.addColorStop(1, `rgba(255,30,30,${k})`); g.fillStyle = G; g.fillRect(0, 0, W, H);
}
