// Lost pets on the page (server/systems/pets.js targetFor; client/main.js drawEventArrows loads this the first time one
// is near): the posters drawn as props where they're put up - on a pole, a noticeboard or a wall over the pavement - and
// the area a pet you've read about was last seen in, a ring of light studs on the ground (render/groundmarks.js). World px, over the city.
//   poster  { x, y, w: 'dog' | 'puppy' | 'cat', a: its art ('dog_golden'...) }: a sheet up the pole, a red LOST band, the
//           pet's picture in its colours, the tear-off tabs; fluttering a little
//   petarea { x, y, r }
//   poster with w 'stand': a rescue stand's banner (server/systems/petlife.js marks, 12-23) - ADOPT between two poles,
//           bunting under it, high enough that nobody stood at the stand is behind it
import { studRing } from './render/groundmarks.js';
const FUR = { dog_golden: '#d9a441', dog_black: '#2b2b30', dog_spaniel: '#8a5a34', dog_pup: '#e8d6b0', cat_black: '#232326', cat_grey: '#8d9096', cat_ginger: '#e07a2c' };
const PAPER = '#f2ead2', EDGE = '#4a4234', RED = '#c8343a';

export function mark(g, ev, kind, z, now) {
  if (ev.k === 'poster') { if (ev.w === 'stand') stand(g, ev, now); else poster(g, ev, z, now); return; }
  studRing(g, ev.x, ev.y, ev.r, ev.r, kind.color, now, { wash: 0.07 + 0.03 * Math.sin(now * 3), alpha: 0.8 });   // (an event's area: studs round it, the faintest wash)
}

function poster(g, ev, z, now) {
  const W = 14, H = 18, up = 30;   // (its size; how far up the pole - px of screen above its foot)
  const fl = Math.sin(now * 2.1 + ev.x * 0.01) * 0.05;   // (the paper stirring)
  g.save();
  g.translate(ev.x, ev.y - up);
  g.rotate(fl);
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(-W / 2 + 1, -H / 2 + 1.5, W, H);   // (its shadow on the pole)
  g.fillStyle = PAPER; g.strokeStyle = EDGE; g.lineWidth = Math.max(0.5, 1 / z);
  g.fillRect(-W / 2, -H / 2, W, H); g.strokeRect(-W / 2, -H / 2, W, H);
  g.fillStyle = RED; g.fillRect(-W / 2 + 1, -H / 2 + 1, W - 2, 3.5);   // the LOST band, its letters a row of white
  g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) g.fillRect(-4.5 + i * 2.6, -H / 2 + 2, 1.6, 1.5);
  // the picture: the pet in its colours
  const fur = FUR[ev.a] || '#b08a5a', cat = ev.w === 'cat';
  g.fillStyle = '#d9cfb4'; g.fillRect(-W / 2 + 2, -H / 2 + 5.5, W - 4, 7);
  g.fillStyle = fur;
  g.beginPath(); g.ellipse(-0.5, -H / 2 + 10, 3.4, 1.9, 0, 0, 6.28); g.fill();   // body
  g.beginPath(); g.arc(3, -H / 2 + 8.2, 1.8, 0, 6.28); g.fill();                 // head
  g.beginPath();
  if (cat) { g.moveTo(1.8, -H / 2 + 7.4); g.lineTo(2.2, -H / 2 + 5.8); g.lineTo(3, -H / 2 + 7); g.moveTo(3.2, -H / 2 + 7); g.lineTo(4, -H / 2 + 5.8); g.lineTo(4.4, -H / 2 + 7.4); }
  else g.ellipse(1.6, -H / 2 + 8.6, 0.8, 1.4, 0.3, 0, 6.28);                       // (a cat's pointed ears, a dog's floppy one)
  g.fill();
  g.fillRect(-4.2, -H / 2 + 10.5, 0.9, 1.6); g.fillRect(1.6, -H / 2 + 10.5, 0.9, 1.6);   // legs
  g.strokeStyle = fur; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-3.8, -H / 2 + 9.6); g.lineTo(-5.2, cat ? -H / 2 + 7.2 : -H / 2 + 8.6); g.stroke();   // tail
  // the writing and the tear-off tabs with the number
  g.fillStyle = '#7a7060'; g.fillRect(-W / 2 + 2, H / 2 - 5, W - 4, 0.8);
  g.strokeStyle = '#9a917e'; g.lineWidth = 0.5; g.beginPath();
  for (let i = 1; i < 5; i++) { const x = -W / 2 + i * W / 5; g.moveTo(x, H / 2 - 3.2); g.lineTo(x, H / 2); }
  g.stroke();
  g.fillStyle = '#b9b3a2'; g.fillRect(-1, -H / 2 - 1.2, 2, 2);   // (the tape at the top)
  g.restore();
}

// A rescue stand's banner: (ev.x, ev.y) the ground between its poles. Everything at the art's pixel (2 px).
const LET = { A: '010101111101101', D: '110101101101110', O: '111101101101111', P: '111101111100100', T: '111010010010010' };
const FLAGS = ['#f2c14e', '#e8645a', '#f6f4ea', '#6cc0e0'];
function stand(g, ev, now) {
  const W = 52, TOP = 60, H = 16, x = Math.round(ev.x), y = Math.round(ev.y);
  const R = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(x + a, y + b, w, h); };
  g.save();
  for (const s of [-1, 1]) {   // the poles, their feet, a little shadow
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + s * W + 2, y + 1, 6, 2.5, 0, 0, 6.283); g.fill();
    R(s * W - 1, -TOP - 2, 2, TOP + 2, '#6a7078'); R(s * W - 1, -TOP - 2, 1, TOP + 2, '#8e959e'); R(s * W - 3, -2, 6, 2, '#4a4f56'); R(s * W - 2, -TOP - 4, 4, 2, '#f2c14e');
  }
  const sway = 0;   // (12-23, his rule of 11-29: a banner hangs still where there's no wind to read - it bobbed a pixel, its flags fluttered)
  R(-W + 1, -TOP + sway + 1, W * 2 - 2, H, 'rgba(0,0,0,.18)');   // (the cloth's shadow on itself, a pixel down)
  R(-W + 1, -TOP + sway, W * 2 - 2, H, '#2fa39a'); R(-W + 1, -TOP + sway, W * 2 - 2, 2, '#57c4ba'); R(-W + 1, -TOP + sway + H - 2, W * 2 - 2, 2, '#1f7c75');
  // ADOPT, a paw either side
  let lx = -19;
  for (const ch of 'ADOPT') { const L = LET[ch]; for (let i = 0; i < 15; i++) if (L[i] === '1') R(lx + (i % 3) * 2, -TOP + sway + 3 + Math.floor(i / 3) * 2, 2, 2, '#f6f4ea'); lx += 8; }
  for (const s of [-1, 1]) { const px = s * 34 - 3; R(px, -TOP + sway + 8, 6, 4, '#f2c14e'); R(px - 1, -TOP + sway + 5, 2, 2, '#f2c14e'); R(px + 2, -TOP + sway + 3, 2, 2, '#f2c14e'); R(px + 5, -TOP + sway + 5, 2, 2, '#f2c14e'); }
  // the bunting under it, sagging to the middle
  for (let i = 0; i < 12; i++) {
    const u = (i + 0.5) / 12, fx = Math.round(-W + 4 + u * (W * 2 - 12)), fy = -TOP + H + sway + Math.round(Math.sin(u * Math.PI) * 5);
    g.fillStyle = FLAGS[i % 4]; g.fillRect(x + fx, y + fy, 6, 2); g.fillRect(x + fx + 1, y + fy + 2, 4, 2); g.fillRect(x + fx + 2, y + fy + 4, 2, 2);
  }
  g.restore();
}
