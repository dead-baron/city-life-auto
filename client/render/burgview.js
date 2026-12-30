// Somebody else's house in the night, as you see it (server/systems/burglary.js), over the rooms homeview.js draws: the boards
// that creak, what is still worth going through, whoever is asleep - or up, and then what they see, as a guard's in the tower
// (towerview.js cone); the noise you have made and how sure they are, over your head; the seconds left once they are awake.
// Drawn from st.bg, the server's word. under: on the floor, before the people; over: after them; screen: last of all.
import { cone, text, plate } from './towerview.js';

const T = 32;
export function under(g, L, st, now, folkAt) {
  const b = st.bg;
  if (!b) return;
  (b.b || []).forEach(([x, y], i) => {   // (a board proud of the rest, split along its grain)
    const px = x * T, py = y * T, on = b.o === i;
    g.fillStyle = on ? 'rgba(255,150,70,.42)' : 'rgba(255,214,140,.16)'; g.fillRect(px + 2, py + 9, T - 4, 14);
    g.strokeStyle = on ? 'rgba(255,170,90,.95)' : 'rgba(255,220,150,.5)'; g.lineWidth = 1; g.strokeRect(px + 2.5, py + 9.5, T - 5, 13);
    g.beginPath(); g.moveTo(px + 5, py + 16); g.lineTo(px + 13, py + 15); g.lineTo(px + 18, py + 18); g.lineTo(px + 27, py + 16); g.stroke();
  });
  if (b.u === 1) for (const f of st.folk || []) { const at = folkAt(f); cone(g, L, at[0], at[1], f[2], b.s > 0 ? [255, 160, 60] : [255, 226, 130], b.s > 0 ? 1.15 : 0.9); }
}
export function over(g, L, st, now, me, folkAt) {
  const b = st.bg;
  if (!b) return;
  for (const [x, y] of b.l || []) { const k = (Math.sin(now / 300 + x) + 1) / 2, r = 2 + k * 2.5; g.fillStyle = `rgba(255,236,170,${0.35 + 0.5 * k})`; g.fillRect(x - 0.5, y - 14 - r, 1.5, r * 2); g.fillRect(x - r, y - 14.5, r * 2, 1.5); }   // (a glint on what is left)
  const f = (st.folk || [])[0];
  if (f) {
    const at = folkAt(f);
    if (b.u === 0) for (let i = 0; i < 3; i++) { const t = (now / 1800 + i / 3) % 1; g.globalAlpha = Math.sin(t * Math.PI) * (b.n > 0.55 ? 0.3 : 0.9); text(g, b.n > 0.55 ? '?' : 'z', at[0] + 8 + t * 12, at[1] - 22 - t * 20, b.n > 0.55 ? '#ffc04a' : '#cfe2ff', 8 + i * 2); g.globalAlpha = 1; }
    else if (b.u === 2 || b.s > 0) text(g, b.u === 2 ? '!' : '?', at[0], at[1] - 52 + Math.sin(now / 90), b.u === 2 ? '#ff5a4a' : '#ffc04a', 17);
  }
  const v = b.u === 1 ? Math.max(b.s, 0) : b.n;   // (asleep: the noise; up: how sure they are of you)
  if (b.u < 2 && v > 0.02) { const y = me.y - 54, k = Math.min(1, v); plate(g, me.x, y, 34, 7); g.fillStyle = k > 0.75 ? '#ff4a3a' : k > 0.5 ? '#ff9a3a' : b.u ? '#ffe27a' : '#8fd0ff'; g.fillRect(me.x - 16, y - 2.5, 32 * k, 5); }
  if (b.r >= 0) text(g, String(b.r), me.x, me.y - 60, '#ff6a5a', 15);
}
export function screen(g, W, H, st, now) {
  if (!st.bg || st.bg.r < 0) return;
  const k = 0.16 + 0.12 * Math.sin(now / 170), G = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
  G.addColorStop(0, 'rgba(255,30,30,0)'); G.addColorStop(1, `rgba(255,30,30,${k})`); g.fillStyle = G; g.fillRect(0, 0, W, H);
}
