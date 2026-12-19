// The police station's armory, as you stand at its cage to check out a department weapon (server/systems/station.js
// toArmory / checkout; the menu beside it is the server's). Drawn in the game's own pixels - a room 320 art pixels
// across, blown up by whole steps so every pixel stays square and sharp: the cinder-block wall under two caged lamps,
// the department's long guns on their rack and the service pistols on their board, each with its plate, the hook
// empty and marked OUT for what you've checked out; vests on their pegs, ammo crates, the sign-out counter, the cage
// door to the motor pool with its light. (12-18, a player: "the still image it shows up when you get cop weapons out
// of the cop weapons vault is sloppy" - it was a small painting blown up.) Loaded the first time you walk in
// (client/interiors.js).
import { drawText, textWidth } from './art2/font.js';
import { POLICE_ARMORY } from '../shared/rules-page.js';

const RW = 320, RH = 180;
let buf = null, b = null;
const surface = () => {
  if (!buf) { buf = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(RW, RH) : Object.assign(document.createElement('canvas'), { width: RW, height: RH }); b = buf.getContext('2d'); }
  return b;
};
const R = (x, y, w, h, c) => { b.fillStyle = c; b.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
const hash = (n) => { n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const say = (text, x, y, c, shadow = '#0a0b0e') => {
  drawText((px, py, pass) => { b.fillStyle = pass ? shadow : c; b.fillRect(px, py, 1, 1); }, text, Math.round(x), Math.round(y), { shadow: !!shadow });
};
const sayMid = (text, cx, y, c, shadow) => say(text, cx - Math.floor(textWidth(text) / 2), y, c, shadow);

// ---- the guns, side on, muzzle to the right: built from parts so each is crisp at one art pixel ----------------------
const STEEL = { k: '#121418', d: '#23272f', m: '#3a404c', h: '#6a7486', s: '#9aa4b4' };
const WOOD = { d: '#4a2c18', m: '#6e4426', h: '#93613a' };
const POLY = { d: '#1a1c20', m: '#2c3038', h: '#4a5060' };
// a part: a box with a lit top edge and a dark bottom edge
function part(x, y, w, h, P) { R(x, y, w, h, P.m); R(x, y, w, 1, P.h); if (h > 2) R(x, y + h - 1, w, 1, P.d); }
const GUNS = {
  // the service pistol: slide, frame, the grip raked back, the trigger guard
  service(x, y) {
    part(x + 2, y, 15, 3, STEEL); R(x + 16, y + 1, 1, 1, STEEL.k);               // (the slide, its muzzle)
    part(x + 3, y + 3, 12, 2, POLY);                                          // (the frame)
    for (let k = 0; k < 7; k++) R(x + 3 - Math.floor(k / 3), y + 5 + k, 5, 1, k ? POLY.m : POLY.h);
    R(x + 8, y + 5, 4, 1, POLY.d); R(x + 11, y + 5, 1, 3, POLY.d); R(x + 8, y + 7, 4, 1, POLY.d);   // (the trigger guard)
    R(x + 9, y + 5, 1, 2, STEEL.h);                                           // (the trigger)
    for (let k = 0; k < 3; k++) R(x + 5 + k * 3, y + 1, 1, 1, STEEL.d);        // (the slide's grooves)
    return [19, 12];
  },
  // the patrol rifle: fixed stock, receiver, carry sight, handguard, barrel and front sight, a straight magazine
  prifle(x, y) {
    part(x, y + 2, 11, 5, POLY); R(x, y + 7, 4, 1, POLY.d);                   // (the stock)
    part(x + 11, y + 2, 13, 4, STEEL);                                        // (the receiver)
    R(x + 15, y, 6, 2, STEEL.m); R(x + 15, y, 6, 1, STEEL.h);                 // (the carry sight)
    part(x + 24, y + 2, 12, 4, POLY); for (let k = 0; k < 4; k++) R(x + 26 + k * 3, y + 3, 1, 2, POLY.d);   // (the handguard, its vents)
    R(x + 36, y + 3, 9, 1, STEEL.k); R(x + 36, y + 4, 9, 1, STEEL.d); R(x + 33, y - 1, 2, 3, STEEL.m);      // (the barrel, the front sight)
    part(x + 18, y + 6, 4, 6, STEEL);                                         // (the magazine)
    for (let k = 0; k < 4; k++) R(x + 13 - Math.floor(k / 2), y + 6 + k, 3, 1, POLY.m);   // (the grip)
    R(x + 15, y + 6, 1, 2, STEEL.h);
    return [45, 13];
  },
  // the marksman rifle: a long wooden stock with its grip cut, the bolt, a scope with its bells, a long barrel
  psniper(x, y) {
    part(x, y + 3, 16, 5, WOOD); R(x + 9, y + 8, 6, 2, WOOD.m); R(x + 9, y + 9, 6, 1, WOOD.d); R(x + 6, y + 6, 3, 2, WOOD.d);
    part(x + 16, y + 3, 12, 4, WOOD); part(x + 18, y + 2, 9, 3, STEEL);       // (the fore-end, the action)
    R(x + 22, y + 5, 1, 2, STEEL.k); R(x + 21, y + 6, 1, 1, STEEL.h);         // (the bolt's knob)
    R(x + 28, y + 3, 20, 1, STEEL.k); R(x + 28, y + 4, 20, 1, STEEL.d);       // (the barrel)
    part(x + 15, y - 2, 15, 3, STEEL); part(x + 13, y - 3, 3, 5, STEEL); part(x + 29, y - 3, 4, 5, STEEL);   // (the scope)
    R(x + 31, y - 2, 1, 3, '#6ab4ff'); R(x + 21, y + 1, 2, 1, STEEL.k); R(x + 24, y + 1, 2, 1, STEEL.k);    // (its glass, its rings)
    return [48, 13];
  },
  // the semi-auto assault rifle: a skeleton stock, the rail with its red dot, the handguard, a curved magazine
  passault(x, y) {
    R(x, y + 2, 2, 6, POLY.m); R(x, y + 2, 9, 1, POLY.h); R(x, y + 7, 9, 1, POLY.d); R(x + 2, y + 4, 7, 1, POLY.m);   // (the stock's frame)
    part(x + 9, y + 2, 13, 4, POLY);                                          // (the receiver)
    R(x + 9, y + 1, 26, 1, STEEL.d); for (let k = 0; k < 13; k++) R(x + 9 + k * 2, y + 1, 1, 1, STEEL.m);   // (the rail)
    part(x + 13, y - 2, 6, 3, POLY); R(x + 17, y - 1, 1, 1, '#ff3b30');       // (the red-dot sight)
    part(x + 22, y + 2, 13, 4, POLY); for (let k = 0; k < 3; k++) R(x + 24 + k * 4, y + 4, 2, 1, POLY.d);
    R(x + 35, y + 3, 7, 1, STEEL.k); R(x + 35, y + 4, 7, 1, STEEL.d); R(x + 41, y + 2, 2, 4, STEEL.m);     // (the barrel, the muzzle brake)
    for (let k = 0; k < 7; k++) R(x + 16 + Math.floor(k * 0.6), y + 6 + k, 4, 1, k === 6 ? STEEL.d : STEEL.m);   // (the curved magazine)
    for (let k = 0; k < 4; k++) R(x + 11 - Math.floor(k / 2), y + 6 + k, 3, 1, POLY.m);
    return [43, 13];
  },
  // the shotgun: a wooden stock, the receiver, the barrel over its tube, the pump
  pshotgun(x, y) {
    part(x, y + 2, 13, 5, WOOD); R(x, y + 7, 5, 1, WOOD.d); R(x + 9, y + 6, 4, 3, WOOD.m);   // (the stock, its grip)
    part(x + 13, y + 1, 11, 5, STEEL);                                        // (the receiver)
    R(x + 24, y + 2, 22, 2, STEEL.k); R(x + 24, y + 2, 22, 1, STEEL.m);       // (the barrel)
    R(x + 24, y + 4, 16, 2, STEEL.d);                                         // (the tube)
    part(x + 27, y + 3, 9, 4, WOOD); for (let k = 0; k < 4; k++) R(x + 28 + k * 2, y + 4, 1, 2, WOOD.d);   // (the pump)
    R(x + 45, y + 1, 1, 1, STEEL.s);                                          // (the bead)
    R(x + 17, y + 6, 1, 2, STEEL.h);
    return [46, 12];
  },
};
const PLATE = { service: 'SERVICE PISTOL', prifle: 'PATROL RIFLE', psniper: 'MARKSMAN', passault: 'ASSAULT RIFLE', pshotgun: 'SHOTGUN' };

// ---- the room -------------------------------------------------------------------------------------------------------
function wall(t) {
  R(0, 0, RW, RH, '#3b3a3a');
  // cinder blocks, staggered, each a shade of its own
  for (let row = 0; row < 18; row++) {
    const y = 10 + row * 8, off = row % 2 ? 8 : 0;
    for (let x = -off; x < RW; x += 16) { const v = hash(row * 97 + x * 13); R(x, y, 15, 7, v > 0.66 ? '#4a4847' : v > 0.33 ? '#45433f' : '#4f4c48'); R(x, y, 15, 1, '#5a5652'); }
  }
  R(0, 0, RW, 10, '#1b1c20'); R(0, 9, RW, 1, '#2c2d32');                              // (the ceiling's edge)
  for (const lx of [84, 236]) {
    R(lx - 9, 10, 18, 4, '#2a2c32'); R(lx - 8, 14, 16, 2, '#ffe9a8'); R(lx - 8, 16, 16, 1, '#d8b060');   // (a caged lamp)
    for (let k = 0; k < 4; k++) R(lx - 7 + k * 4, 13, 1, 4, '#16171b');
    const fl = 0.95 + 0.05 * Math.sin(t * 9 + lx);
    for (let k = 0; k < 9; k++) { b.globalAlpha = (0.075 - k * 0.007) * fl; b.fillStyle = '#ffd98a'; b.beginPath(); b.moveTo(lx - 8 - k * 2, 17); b.lineTo(lx + 8 + k * 2, 17); b.lineTo(lx + 40 + k * 6, 150); b.lineTo(lx - 40 - k * 6, 150); b.fill(); }
    b.globalAlpha = 1;
  }
}
function floor() {
  R(0, 148, RW, 32, '#4e4d4a'); R(0, 148, RW, 1, '#2a2a2c');
  for (let k = 0; k < 40; k++) R(hash(k) * RW, 150 + hash(k * 3) * 28, 2 + (k % 3), 1, '#585652');
  for (let x = 0; x < RW; x += 12) { R(x, 174, 6, 2, '#d8b020'); R(x + 6, 174, 6, 2, '#1e1e20'); }   // (the line you wait behind)
}
// a gun drawn once at one art pixel on a scratch canvas, then set on the board at two (chunky like the wall's blocks)
const cut = new Map();
function gunPic(id, chalk) {
  const key = id + (chalk ? ':o' : '');
  if (cut.has(key)) return cut.get(key);
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(52, 18) : Object.assign(document.createElement('canvas'), { width: 52, height: 18 });
  const keep = b; b = c.getContext('2d'); GUNS[id](2, 5); b = keep;
  if (chalk) {
    // checked out: only its outline, in chalk, where it hangs
    const g = c.getContext('2d'), d = g.getImageData(0, 0, 52, 18), on = (i, j) => i >= 0 && j >= 0 && i < 52 && j < 18 && d.data[(j * 52 + i) * 4 + 3] > 0;
    const edge = [];
    for (let j = 0; j < 18; j++) for (let i = 0; i < 52; i++) if (!on(i, j) && (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1))) edge.push(i, j);
    g.clearRect(0, 0, 52, 18); g.fillStyle = '#b8bcc6';
    for (let k = 0; k < edge.length; k += 2) g.fillRect(edge[k], edge[k + 1], 1, 1);
  }
  const w = { service: 21, prifle: 47, psniper: 50, passault: 45, pshotgun: 48 }[id];
  cut.set(key, { c, w });
  return cut.get(key);
}
function hang(id, x, y, out) {
  const p = gunPic(id, out);
  b.imageSmoothingEnabled = false;
  b.drawImage(p.c, 0, 2, 52, 16, x, y, 104, 32);   // (rows 2-17 of the cut: the gun and nothing round it)
  if (!out) { R(x + 10, y + 14, 2, 4, '#8a919e'); R(x + p.w * 2 - 30, y + 14, 2, 4, '#8a919e'); }   // (the pegs it rests on)
}
function board(x, y, w, h) {
  R(x - 3, y - 3, w + 6, h + 6, '#1d2026'); R(x - 3, y - 3, w + 6, 1, '#4a505c');
  R(x, y, w, h, '#2e333c');
  for (let py = y + 3; py < y + h; py += 5) for (let px = x + 3; px < x + w; px += 5) R(px, py, 1, 1, '#22262d');   // (pegboard)
}
function plate(text, x, y, out) {
  const pw = textWidth(text) + 6;
  R(x, y, pw, 7, out ? '#2a2d34' : '#c9a227'); R(x, y + 7, pw, 1, out ? '#1a1c22' : '#7a6214');
  say(text, x + 3, y + 1, out ? '#6a707c' : '#1a1408', null);
  return pw;
}
// the long guns on their rack, one to a row, each with its plate; out ones a chalk line and a green OUT
function rack(x, y, w, h, ids, have) {
  board(x, y, w, h);
  const rowH = Math.floor(h / ids.length);
  ids.forEach((id, k) => {
    const gy = y + k * rowH, out = have.has(id);
    hang(id, x + 4, gy + Math.floor((rowH - 32) / 2), out);
    if (k) R(x + 2, gy, w - 4, 1, '#262a32');
    const px = x + w - 62, py = gy + Math.floor(rowH / 2) - 4;
    plate(PLATE[id] || id.toUpperCase(), px, py, out);
    if (out) { R(px, py - 10, 17, 8, '#1b6a2e'); say('OUT', px + 3, py - 9, '#d8ffe0', null); }
  });
}
function pistolBoard(x, y, have) {
  board(x, y, 50, 74);
  const out = have.has('service');
  hang('service', x + 3, y + 4, out);
  hang('service', x + 3, y + 30, false);
  if (out) { R(x + 32, y + 4, 17, 8, '#1b6a2e'); say('OUT', x + 35, y + 5, '#d8ffe0', null); }
  plate('SIDEARMS', x + 2, y + 62, false);
}
function vests(x, y) {
  for (let k = 0; k < 2; k++) {
    const vx = x + k * 22;
    R(vx + 8, y - 3, 2, 3, '#8a919e');                                                  // (the peg)
    R(vx, y, 18, 28, '#1f2a44'); R(vx + 5, y, 8, 4, '#3b3a3a');                         // (the vest, its neck)
    R(vx, y, 18, 1, '#33446a'); R(vx + 2, y + 9, 14, 1, '#16203a'); R(vx + 2, y + 16, 14, 1, '#16203a');
    R(vx + 3, y + 11, 4, 4, '#2a3858'); R(vx + 11, y + 11, 4, 4, '#2a3858');            // (pouches)
    R(vx + 3, y + 20, 12, 7, '#d8d8de'); say('PD', vx + 6, y + 21, '#1f2a44', null);
  }
}
function crates(x, y) {
  for (const [cx, cy] of [[x, y + 14], [x + 34, y + 14], [x + 17, y]]) {
    R(cx, cy, 32, 14, '#4a5a2a'); R(cx, cy, 32, 1, '#6a7a3a'); R(cx, cy + 13, 32, 1, '#2f3a1a');
    R(cx + 2, cy + 3, 2, 8, '#2f3a1a'); R(cx + 28, cy + 3, 2, 8, '#2f3a1a');
    say('AMMO', cx + 9, cy + 5, '#d8c870', null);
  }
}
function counter(t) {
  R(60, 154, 200, 18, '#5a5f6a'); R(60, 154, 200, 2, '#8a919e'); R(60, 171, 200, 1, '#2a2d34');
  R(74, 150, 24, 5, '#e8e2d0'); R(75, 151, 10, 3, '#c8c0a8'); R(87, 151, 10, 1, '#8a8478'); R(87, 153, 8, 1, '#8a8478');   // (the sign-out book)
  R(100, 149, 1, 6, '#2a2d34'); R(112, 148, 9, 7, '#20232a'); R(113, 149, 3, 2, Math.floor(t * 2) % 2 ? '#30ff60' : '#107a30');   // (the radio)
  R(226, 147, 16, 8, '#2a2d34'); R(227, 148, 14, 5, '#7fd0ff');                       // (the terminal)
  sayMid('SIGN OUT HERE', 160, 161, '#e8e2d0');
}
function cage(t) {
  // the chain-link of the cage the armory sits behind, down its left side
  b.globalAlpha = 0.5;
  for (let x = 0; x < 14; x += 3) R(x, 12, 1, 138, '#7a808c');
  for (let y = 12; y < 150; y += 3) for (let x = 0; x < 14; x += 6) R(x + ((y / 3) % 2) * 3, y, 2, 1, '#9aa4b4');
  b.globalAlpha = 1;
  R(14, 12, 2, 138, '#5a5f6a');
  const lit = Math.floor(t * 2) % 2; R(4, 20, 6, 4, lit ? '#30ff60' : '#107a30');   // (the cage lock's light)
}
function sign() {
  R(108, 14, 104, 11, '#c9a227'); R(108, 14, 104, 1, '#e8c850'); R(108, 24, 104, 1, '#7a6214');
  sayMid('DEPARTMENT ARMORY', 160, 17, '#1a1408', null);
}

// draws the armory into the screen's room box (x, y, w, h); me: the player's state from the server (weapons, weapon)
export function drawArmory(g, x, y, w, h, me, t) {
  surface();
  const have = new Set(me && me.weapons ? me.weapons.map((q) => q.id) : []);
  wall(t); floor(); cage(t); sign();
  rack(24, 30, 172, 124, POLICE_ARMORY.filter((id) => id !== 'service'), have);
  pistolBoard(206, 32, have);
  vests(268, 34);
  crates(206, 114);
  counter(t);
  // the light falling off to the edges
  const vg = b.createRadialGradient(RW / 2, RH * 0.45, RH * 0.35, RW / 2, RH * 0.45, RW * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
  b.fillStyle = vg; b.fillRect(0, 0, RW, RH);
  // onto the screen at whole steps, centred in the room box
  const fit = Math.min(w / RW, h / RH), s = fit >= 2 ? Math.floor(fit) : fit;   // (whole steps from two up; a phone's room box takes what fits)
  const dw = Math.round(RW * s), dh = Math.round(RH * s), dx = Math.round(x + (w - dw) / 2), dy = Math.round(y + (h - dh) / 2);
  g.fillStyle = '#0c0d11'; g.fillRect(dx - 4, dy - 4, dw + 8, dh + 8);
  g.imageSmoothingEnabled = s < 1;
  g.drawImage(buf, 0, 0, RW, RH, dx, dy, dw, dh);
  g.imageSmoothingEnabled = true;
  return { x: dx, y: dy, w: dw, h: dh };
}
// (for tests: every department weapon has its drawing and its plate)
export const drawn = () => ({ guns: Object.keys(GUNS), plates: Object.keys(PLATE) });
