// What there is to do down the sewers, drawn (their second part, 12-22): what lies about to pick up, the glint on what has
// something in it, the things only you are looking for, the round's valves, the Rat King's hall and his crown, Mags'
// fire. The server says what and where (the 'ug' message's sew: server/systems/sewerlife.js info); the people themselves
// are ugpeople.js's. view.js calls: under (before the people), over (after them), lights (the dark cut), glows.
import { hh } from '../../shared/sewerkit.js';

const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
// each at the art's pixel (2 px), about (0, 0) on the ground
const ART = {
  wallet(g) { R(g, -8, -4, 16, 10, '#4a2f1c'); R(g, -8, -4, 16, 2, '#7a5232'); R(g, 0, -2, 2, 8, '#2e1c10'); R(g, 2, 0, 4, 2, '#c8b070'); },
  notes(g) { R(g, -8, -2, 14, 8, '#3f7a4a'); R(g, -8, -2, 14, 2, '#6fb07a'); R(g, -4, 0, 4, 4, '#a8d8a8'); R(g, -4, -6, 12, 6, '#4f8a5a'); R(g, -4, -6, 12, 2, '#8acca0'); },
  coin(g) { R(g, -4, -4, 8, 8, '#c8901e'); R(g, -6, -2, 12, 4, '#c8901e'); R(g, -4, -4, 6, 2, '#ffe27a'); R(g, -2, -2, 4, 4, '#ffc83a'); },
  cell(g) { R(g, -8, -4, 6, 10, '#2a2c32'); R(g, -8, -4, 6, 4, '#c8762a'); R(g, 0, -4, 6, 10, '#2a2c32'); R(g, 0, -4, 6, 4, '#c8762a'); R(g, -6, -6, 2, 2, '#c8ccd4'); R(g, 2, -6, 2, 2, '#c8ccd4'); },
  stone(g) { R(g, -6, -2, 12, 8, '#b8c4d8'); R(g, -4, -8, 6, 8, '#dfe8f6'); R(g, 2, -4, 4, 6, '#8a9ab4'); R(g, -4, -8, 2, 6, '#ffffff'); },
  purse(g) { R(g, -8, -4, 16, 10, '#a83a5a'); R(g, -8, -4, 16, 2, '#d86a88'); R(g, -4, -10, 2, 6, '#6a2438'); R(g, 4, -10, 2, 6, '#6a2438'); R(g, -4, -10, 8, 2, '#6a2438'); R(g, 0, -2, 2, 4, '#ffd23a'); },
  ring(g) { R(g, -4, -2, 8, 2, '#ffd23a'); R(g, -6, 0, 2, 4, '#e0a828'); R(g, 4, 0, 2, 4, '#e0a828'); R(g, -4, 4, 8, 2, '#c8901e'); R(g, -2, -6, 4, 4, '#d8f4ff'); R(g, -2, -6, 2, 2, '#ffffff'); },
  harmonica(g) { R(g, -10, -2, 20, 8, '#8a929e'); R(g, -10, -2, 20, 2, '#e0e6ee'); for (let k = -8; k < 8; k += 4) R(g, k, 2, 2, 2, '#2a2c32'); },
  locket(g) { R(g, -8, -8, 2, 6, '#aab4c4'); R(g, 6, -8, 2, 6, '#aab4c4'); R(g, -6, -4, 4, 2, '#aab4c4'); R(g, 2, -4, 4, 2, '#aab4c4'); R(g, -4, -2, 8, 6, '#dfe6f0'); R(g, -2, 4, 4, 2, '#dfe6f0'); R(g, 0, 0, 2, 2, '#c8342a'); },
  keys(g) { R(g, -8, -4, 6, 6, '#e0a828'); R(g, -6, -2, 2, 2, '#2a2620'); R(g, -2, -2, 10, 2, '#e0a828'); R(g, 4, 0, 2, 4, '#e0a828'); R(g, 0, 2, 2, 6, '#aab4c4'); R(g, -4, 2, 4, 2, '#aab4c4'); },
  watch(g) { R(g, -6, -4, 12, 10, '#e0a828'); R(g, -4, -2, 8, 6, '#f4f0e0'); R(g, 0, -2, 2, 4, '#2a2620'); R(g, -2, -8, 4, 4, '#c8901e'); R(g, 2, -10, 8, 2, '#c8901e'); },
  glasses(g) { R(g, -10, -2, 8, 6, '#2a2c32'); R(g, 2, -2, 8, 6, '#2a2c32'); R(g, -8, 0, 4, 2, '#a8d0e0'); R(g, 4, 0, 4, 2, '#a8d0e0'); R(g, -2, -2, 4, 2, '#2a2c32'); },
  crown(g) { R(g, -10, 0, 20, 6, '#e0a828'); R(g, -10, 0, 20, 2, '#ffe27a'); for (const x of [-10, -2, 6]) R(g, x, -8, 4, 8, '#ffd23a'); R(g, -2, 2, 4, 2, '#c8342a'); R(g, -8, 2, 2, 2, '#4ac8ff'); R(g, 6, 2, 2, 2, '#4ac8ff'); },
};
const seen = (v, x, y, m = 60) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m;
// a four-pointed glint: up for a moment every couple of seconds
function glint(g, x, y, now, col = '#fff6d0', every = 2.2) {
  const t = (now + hh(x, y, 7) * every) % every;
  if (t > 0.5) return;
  const s = Math.round(Math.sin(t / 0.5 * Math.PI) * 3) * 2;
  R(g, x - s, y, s * 2 + 2, 2, col); R(g, x, y - s, 2, s * 2 + 2, col);
}
function thing(g, x, y, art, now, mine) {
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-10, 6, 20, 2);
  (ART[art] || ART.wallet)(g);
  g.restore();
  glint(g, x + 4, y - 8, now, mine ? '#ffe27a' : '#fff6d0', mine ? 1.3 : 2.2);
}

export function under(g, sew, view, now) {
  if (!sew) return;
  for (const [x, y, art] of sew.d) if (seen(view, x, y)) thing(g, x, y, art, now, false);
  for (const [x, y] of sew.f) if (seen(view, x, y)) glint(g, x + 2, y - 12, now);
  for (const [x, y, art] of sew.q) if (seen(view, x, y)) thing(g, x, y, art, now, true);
  for (const [x, y, open] of sew.v) if (seen(view, x, y)) {   // the round's valves: a ring round the wheel, red to do, green done; steam while it is shut
    g.strokeStyle = open ? 'rgba(90,230,130,.9)' : `rgba(255,90,60,${0.6 + 0.4 * Math.sin(now * 6)})`; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y - 8, 15, 0, 6.283); g.stroke();
    if (!open) for (let k = 0; k < 5; k++) { const t = (now * 0.9 + k / 5) % 1; g.fillStyle = `rgba(225,232,236,${0.3 * (1 - t)})`; g.beginPath(); g.arc(x + (hh(k, x) - 0.5) * 26, y - 14 - t * 30, 3 + t * 8, 0, 6.283); g.fill(); }
  }
}
// their places: Mags' fire and her shelf of lost things, Voss' lamp on its stand and her gauge, the King's throne and
// his court. Drawn under the people, about where they stand (who: { sew: 'mags' ... , x, y, a })
export function home(g, who, x, y, now) {
  const f = 0.8 + 0.2 * Math.sin(now * 11) * Math.sin(now * 7.3);
  if (who === 'mags') {
    R(g, x - 40, y - 12, 14, 18, '#4a3a30'); R(g, x - 40, y - 12, 14, 2, '#6a5444'); R(g, x - 40, y - 2, 14, 2, '#2a201a');
    for (let k = 0; k < 5; k++) { const t = (now * 1.6 + k / 5) % 1; g.fillStyle = `rgba(255,${130 + t * 100},${30 + t * 40},${(1 - t) * 0.9})`; g.fillRect(Math.round(x - 37 + ((k * 5) % 9)), Math.round(y - 14 - t * 18), 4, 4); }
    R(g, x - 38, y - 14, 10, 4, `rgba(255,${180 + f * 40},80,.95)`);
    R(g, x + 22, y - 18, 24, 22, '#5a3d24'); R(g, x + 22, y - 18, 24, 2, '#8a6438'); R(g, x + 22, y - 8, 24, 2, '#3a2616');
    R(g, x + 24, y - 14, 4, 6, '#c8342a'); R(g, x + 30, y - 12, 4, 4, '#ffd23a'); R(g, x + 36, y - 16, 2, 8, '#8fd0a0'); R(g, x + 40, y - 12, 4, 4, '#4a8ad8'); R(g, x + 26, y - 4, 6, 4, '#b8bcc6'); R(g, x + 36, y - 4, 6, 6, '#d8a060');
  } else if (who === 'voss') {
    R(g, x + 26, y - 30, 2, 34, '#8a919e'); R(g, x + 20, y + 2, 14, 2, '#5e646e'); R(g, x + 20, y - 38, 14, 8, '#2a2c32'); R(g, x + 22, y - 36, 10, 4, '#fff6d8');
    R(g, x - 36, y - 6, 16, 10, '#b8322a'); R(g, x - 36, y - 6, 16, 2, '#d85a4a'); R(g, x - 32, y - 10, 8, 2, '#22282c');
    R(g, x - 34, y - 28, 14, 14, '#d8dce2'); R(g, x - 32, y - 26, 10, 10, '#f4f6f8'); const a = 2.4 + Math.sin(now * 5) * 0.25;
    for (let k = 0; k < 3; k++) R(g, Math.round(x - 28 + Math.cos(a) * k * 2), Math.round(y - 22 - Math.sin(a) * k * 2), 2, 2, '#c8342a');
  } else {
    R(g, x - 18, y - 34, 36, 36, '#4a3222'); R(g, x - 18, y - 34, 36, 2, '#7a5638'); R(g, x - 14, y - 30, 28, 24, '#7a2438'); R(g, x - 14, y - 30, 28, 2, '#a83a52');
    R(g, x - 22, y - 38, 6, 42, '#6a4a2e'); R(g, x + 16, y - 38, 6, 42, '#6a4a2e'); R(g, x - 22, y - 42, 6, 4, '#ffd23a'); R(g, x + 16, y - 42, 6, 4, '#ffd23a');
    for (const [cx, h] of [[-32, 8], [30, 6], [36, 10]]) { R(g, x + cx, y - h + 4, 4, h, '#e8e2d0'); R(g, x + cx + (Math.sin(now * 9 + cx) > 0.4 ? 2 : 0), y - h, 2, 4, '#ffd27a'); }
    for (let k = 0; k < 5; k++) {   // the court: rats sat up, looking at him
      const rx = Math.round(x - 44 + k * 21 + (k > 1 ? 6 : 0)), ry = Math.round(y + 14 + (k % 2) * 6), up = Math.sin(now * 1.7 + k * 2.1) > 0.3 ? 2 : 0;
      R(g, rx, ry - up, 8, 6 + up, '#5e564c'); R(g, rx + 2, ry - 4 - up, 4, 4, '#6e665a'); R(g, rx + (k < 2 ? 6 : 0), ry - 4 - up, 2, 2, '#c8908a'); R(g, rx + 8, ry + 4, 6, 2, '#a8787a');
    }
  }
}
// over the people: the crown on the King's head, once he has it back
export function over(g, sew, king) {
  if (!sew || !sew.k || !king) return;
  const x = Math.round(king.rx) - 8, y = Math.round(king.ry) - 52;
  R(g, x, y + 4, 16, 4, '#e0a828'); R(g, x, y, 4, 6, '#ffd23a'); R(g, x + 6, y - 2, 4, 6, '#ffd23a'); R(g, x + 12, y, 4, 6, '#ffd23a'); R(g, x + 6, y + 4, 4, 2, '#c8342a');
}
// the dark lifted: hole(x, y, r, strength, flat)
export function lights(sew, folk, hole, view, now) {
  const f = 0.8 + 0.2 * Math.sin(now * 11) * Math.sin(now * 7.3);
  for (const [w, x, y] of folk) if (seen(view, x, y, 200)) { if (w === 'mags') hole(x - 20, y - 10, 175, 0.9 * f, 0.6); else if (w === 'voss') hole(x + 14, y - 16, 190, 0.92, 0.65); else hole(x, y - 14, 165, 0.85 * (0.94 + 0.06 * f), 0.6); }
  if (!sew) return;
  for (const [x, y] of sew.d) if (seen(view, x, y)) hole(x, y, 30, 0.4, 0.6);
  for (const [x, y] of sew.q) if (seen(view, x, y)) hole(x, y, 46, 0.55, 0.6);
  for (const [x, y, open] of sew.v) if (!open && seen(view, x, y)) hole(x, y - 8, 60, 0.6, 0.6);
}
export function glows(g, sew, folk, view, now) {
  const halo = (x, y, r, col, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };
  const f = 0.8 + 0.2 * Math.sin(now * 11) * Math.sin(now * 7.3);
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [w, x, y] of folk) if (seen(view, x, y, 200)) { if (w === 'mags') halo(x - 33, y - 14, 150, '255,140,50', 0.28 * f); else if (w === 'voss') halo(x + 27, y - 34, 130, '225,238,255', 0.2); else halo(x, y - 10, 140, '255,190,90', 0.22); }
  if (sew) { for (const [x, y] of sew.q) if (seen(view, x, y)) halo(x, y, 34, '255,215,110', 0.22 + 0.08 * Math.sin(now * 3)); for (const [x, y, open] of sew.v) if (!open && seen(view, x, y)) halo(x, y - 8, 46, '255,90,60', 0.2); }
  g.restore();
}
export const ARTS = Object.keys(ART);
