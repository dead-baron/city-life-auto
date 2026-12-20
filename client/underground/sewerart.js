// The sewers' own art (the owner, 12-19: "make sure the sewer system has polished art and looks really good and
// atmospheric down there. There can be interesting things to find down there with details and dynamic design. There
// can be flowing water too."). client/underground/view.js draws the underground; this is what it draws the sewers with:
//   sewerCell   - a baked cell at the game's art pixel (2 px): brick walls of mixed bricks with moss and damp, the
//                 shadow they throw on the walkway, flagstones with joints, cracks and puddles, a kerb along the channel,
//                 the channel's dark water;
//   sewerKit    - worked out once from the layout (the same on every page: only its numbers): caged lamps along the
//                 walls (a few failing), drips, steam vents, glowing fungus, the things left down there - crates and
//                 barrels, a shopping cart, a camp with its barrel fire, a shrine of candles, an old arcade cabinet
//                 still lit, bones, a lost teddy, graffiti, valve wheels - what floats by, and the eyes in the water;
//   drawWater   - the water flowing: streaks and foam running down every channel, the lamps' light wavering on it,
//                 leaves, bottles, a rubber duck drifting;
//   drawThings  - all of the above that moves or stands; lights() cuts the dark round what glows; glows() adds its colour.
// Looks only: what's solid and where you can walk is shared/underground.js's, the server's.
import { C, cellAtPx } from '../../shared/underground.js';
import { TILE } from '../../shared/constants.js';

const HW = 52, SW = 15;   // (px: half the tunnel, half the channel - shared/underground.js SEWER_HW, STREAM_HW)
const hh = (x, y, s = 0) => { let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

// ---- a baked cell ---------------------------------------------------------------------------------------------------
const BRICK = ['#5a3527', '#6a4030', '#74483a', '#4f2f24', '#63453a'];
const FLAG = ['#4c4b46', '#55544d', '#504f49', '#5b5a52'];
// cell(tx, ty) -> the layout's cell there; returns true when it painted the cell
export function sewerCell(g, px, py, tx, ty, v, cell) {
  const rock = (dx, dy) => cell(tx + dx, ty + dy) === C.ROCK, water = (dx, dy) => cell(tx + dx, ty + dy) === C.STREAM;
  if (v === C.ROCK) {
    // a wall: courses of brick, each its own shade, a few dark with damp or green with moss; lit along the edge that faces in
    R(g, px, py, TILE, TILE, '#2a1a14');
    for (let r = 0; r < 4; r++) {
      const off = (r + ty * 4) % 2 ? 8 : 0;
      for (let b = -1; b < 3; b++) {
        const bx = px + b * 16 + off, x0 = Math.max(px, bx), x1 = Math.min(px + TILE, bx + 14);
        if (x1 <= x0) continue;
        const n = hh(tx * 4 + b + (off ? 1 : 0), ty * 4 + r, 3);
        R(g, x0, py + r * 8, x1 - x0, 6, n < 0.07 ? '#3d4a2c' : n < 0.14 ? '#3a241c' : BRICK[Math.floor(n * 97) % BRICK.length]);
        if (n > 0.6) R(g, x0, py + r * 8, x1 - x0, 2, 'rgba(255,220,190,.07)');
      }
    }
    if (hh(tx, ty, 21) < 0.16) { const sx = px + 4 + Math.floor(hh(tx, ty, 22) * 12) * 2; for (let k = 0; k < 14; k++) R(g, sx + (k % 3 === 2 ? 2 : 0), py + k * 2 + 2, 2, 2, 'rgba(20,30,18,.45)'); }   // (a streak of damp down it)
    if (!rock(0, 1)) { R(g, px, py + TILE - 6, TILE, 6, 'rgba(0,0,0,.42)'); R(g, px, py + TILE - 8, TILE, 2, 'rgba(0,0,0,.2)'); }   // (its foot in shadow)
    if (!rock(0, -1)) R(g, px, py, TILE, 2, 'rgba(255,225,190,.14)');
    if (!rock(1, 0)) R(g, px + TILE - 2, py, 2, TILE, 'rgba(0,0,0,.3)');
    if (!rock(-1, 0)) R(g, px, py, 2, TILE, 'rgba(255,225,190,.08)');
    return true;
  }
  if (v === C.WALK || v === C.SHAFT) {
    // the walkway: flagstones, two to a cell each way, their joints dark; grit, a crack, a puddle, slime by the water
    R(g, px, py, TILE, TILE, '#3a3935');
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const n = hh(tx * 2 + i, ty * 2 + j, 5), off = (ty * 2 + j) % 2 ? 0 : 0;
      R(g, px + i * 16 + off, py + j * 16, 14, 14, FLAG[Math.floor(n * 89) % FLAG.length]);
      R(g, px + i * 16, py + j * 16, 14, 2, 'rgba(255,255,240,.05)');
      if (n < 0.1) { R(g, px + i * 16 + 4, py + j * 16 + 4, 2, 6, '#33322e'); R(g, px + i * 16 + 6, py + j * 16 + 8, 4, 2, '#33322e'); }   // (a crack)
    }
    for (let k = 0; k < 3; k++) R(g, px + Math.floor(hh(tx, ty, 30 + k) * 15) * 2, py + Math.floor(hh(tx, ty, 40 + k) * 15) * 2, 2, 2, hh(tx, ty, k) < 0.5 ? '#33322e' : '#66645b');
    const p = hh(tx, ty, 9);
    if (p < 0.09) { g.fillStyle = 'rgba(30,44,52,.55)'; g.beginPath(); g.ellipse(px + 16, py + 16, 11, 6, 0, 0, 6.283); g.fill(); R(g, px + 10, py + 13, 6, 2, 'rgba(150,190,200,.22)'); }   // (a puddle)
    else if (p < 0.2) R(g, px + 4 + Math.floor(p * 60) * 2, py + 8, 12, 8, 'rgba(64,86,38,.32)');   // (slime)
    // the wall's shadow, and the kerb along the channel
    if (rock(0, -1)) { R(g, px, py, TILE, 8, 'rgba(0,0,0,.34)'); R(g, px, py + 8, TILE, 4, 'rgba(0,0,0,.14)'); }
    if (rock(-1, 0)) R(g, px, py, 6, TILE, 'rgba(0,0,0,.2)');
    if (rock(1, 0)) R(g, px + TILE - 4, py, 4, TILE, 'rgba(0,0,0,.14)');
    if (rock(0, 1)) R(g, px, py + TILE - 4, TILE, 4, 'rgba(0,0,0,.14)');
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (water(dx, dy)) {
      const x = dx > 0 ? px + TILE - 6 : px, y = dy > 0 ? py + TILE - 6 : py, w = dx ? 6 : TILE, h = dy ? 6 : TILE;
      R(g, x, y, w, h, '#6d6b62'); R(g, x, y, dx ? 2 : w, dy ? 2 : h, '#85837a');
      if (dx) for (let k = 0; k < TILE; k += 16) R(g, x, py + k, w, 2, '#4a4943'); else for (let k = 0; k < TILE; k += 16) R(g, px + k, y, 2, h, '#4a4943');
      if (hh(tx, ty, 61) < 0.3) R(g, dx ? x : px + 8, dy ? y : py + 10, dx ? w : 10, dy ? h : 8, 'rgba(58,84,36,.55)');   // (moss on it)
    }
    return true;
  }
  if (v === C.STREAM) {
    // the channel: dark green water, deeper down the middle, a line of scum under each kerb
    R(g, px, py, TILE, TILE, '#1c2a22');
    for (let k = 0; k < 5; k++) R(g, px + Math.floor(hh(tx, ty, 70 + k) * 14) * 2, py + Math.floor(hh(tx, ty, 80 + k) * 15) * 2, 4, 2, hh(tx, ty, 90 + k) < 0.5 ? '#16221c' : '#24362a');
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (!water(dx, dy)) {
      const x = dx > 0 ? px + TILE - 4 : px, y = dy > 0 ? py + TILE - 4 : py, w = dx ? 4 : TILE, h = dy ? 4 : TILE;
      R(g, x, y, w, h, 'rgba(0,0,0,.4)'); R(g, dx > 0 ? x + 2 : x, dy > 0 ? y + 2 : y, dx ? 2 : w, dy ? 2 : h, 'rgba(120,140,80,.22)');
    }
    return true;
  }
  return false;
}

// ---- what's down there, worked out once ---------------------------------------------------------------------------------
const THINGS = [['crates', 10], ['barrel', 9], ['bags', 8], ['cone', 5], ['cart', 4], ['bones', 4], ['papers', 7], ['valve', 8], ['graffiti', 9], ['teddy', 2], ['boots', 3], ['toolbox', 4], ['wetfloor', 2],
  ['fungus', 9], ['camp', 2.5], ['shrine', 2], ['arcade', 1], ['tv', 1.5], ['bike', 2], ['crown', 0.6]];
const TOTAL = THINGS.reduce((n, t) => n + t[1], 0);
const TAGS = ['RATS RULE', 'CLA', 'DOWN IS UP', 'NO EXIT', 'KEEP OUT', 'KING RAT', 'THIS WAY', 'HI MOM', 'GATOR?'];
export function sewerKit(L) {
  const K = { lamps: [], drips: [], vents: [], things: [], segs: [], floats: [], eyes: [] };
  const keep = [];   // (what's already there: the ladders, the grates, the pipes, the doors - nothing set on them)
  for (const r of L.routes || []) { for (const m of r.manholes) keep.push([m.x, m.y, 46]); if (r.door) keep.push([r.door.x, r.door.y, 70]); if (r.out) keep.push([r.out.x, r.out.y, 110]); if (r.cave) keep.push([r.cave.x, r.cave.y, 70]); }
  for (const q of L.grates || []) keep.push([q.x, q.y, 30]);
  for (const q of L.pipes || []) keep.push([q.x, q.y, 26]);
  const clear = (x, y, r = 0) => !keep.some((k) => Math.hypot(k[0] - x, k[1] - y) < k[2] + r);
  const walk = (x, y) => { const v = cellAtPx(L, x, y); return v === C.WALK; };
  (L.routes || []).forEach((r, ri) => {
    let along = 0, sinceLamp = 90, sinceThing = 60;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 4) continue;
      const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l, nx = -uy, ny = ux;
      K.segs.push({ ax: a.x, ay: a.y, ux, uy, nx, ny, l, s0: along, r: ri });
      for (let s = 20; s < l - 20; s += 40) {
        const x = a.x + ux * s, y = a.y + uy * s, n = hh(Math.round(x), Math.round(y), 101), side = hh(Math.round(x), Math.round(y), 102) < 0.5 ? 1 : -1;
        sinceLamp += 40; sinceThing += 40;
        if (sinceLamp >= 280) {
          const lx = x + nx * (HW - 4) * side, ly = y + ny * (HW - 4) * side;
          if (clear(lx, ly, 10) && cellAtPx(L, x + nx * (HW - 14) * side, y + ny * (HW - 14) * side) === C.WALK) { K.lamps.push({ x: lx, y: ly, nx: -nx * side, ny: -ny * side, cx: x, cy: y, bad: n < 0.22, dead: n > 0.93, ph: n * 100 }); keep.push([lx, ly, 34]); sinceLamp = 0; }
        }
        if (n > 0.3 && n < 0.52) { const o = (hh(Math.round(x), Math.round(y), 103) - 0.5) * 2 * (HW - 10); K.drips.push({ x: x + nx * o, y: y + ny * o, ph: n * 37, wet: Math.abs(o) < SW }); }
        if (n > 0.86 && n < 0.9) { const vx = x + nx * (HW - 8) * -side, vy = y + ny * (HW - 8) * -side; if (clear(vx, vy, 12)) K.vents.push({ x: vx, y: vy, nx: nx * side, ny: ny * side, ph: n * 50 }); }
        if (sinceThing >= 120 && hh(Math.round(x), Math.round(y), 104) < 0.55) {
          let pick = hh(Math.round(x), Math.round(y), 105) * TOTAL, kind = THINGS[0][0];
          for (const [k, w] of THINGS) { if (pick < w) { kind = k; break; } pick -= w; }
          const wallish = kind === 'valve' || kind === 'graffiti' || kind === 'fungus' || kind === 'arcade' || kind === 'tv';
          const off = wallish ? HW - 7 : kind === 'camp' || kind === 'shrine' || kind === 'cart' || kind === 'bike' ? HW - 16 : HW - 14 - hh(Math.round(x), Math.round(y), 106) * 12;
          const tx = Math.round(x + nx * off * side), ty = Math.round(y + ny * off * side);
          if (clear(tx, ty, 16) && walk(x + nx * (HW - 20) * side, y + ny * (HW - 20) * side)) {
            K.things.push({ k: kind, x: tx, y: ty, nx: -nx * side, ny: -ny * side, ux, uy, h: hh(tx, ty, 107), tag: TAGS[Math.floor(hh(tx, ty, 108) * TAGS.length)] });
            keep.push([tx, ty, 30]); sinceThing = 0;
          }
        }
      }
      along += l;
    }
    // what drifts down this channel, and - on a long one - the eyes in the water
    const n = Math.max(1, Math.floor(along / 520));
    for (let k = 0; k < n; k++) K.floats.push({ r: ri, s: hh(ri, k, 111) * along, o: (hh(ri, k, 112) - 0.5) * (SW * 2 - 10), kind: ['leaf', 'leaf', 'bottle', 'can', 'plank', 'duck', 'leaf', 'cup'][Math.floor(hh(ri, k, 113) * 8)], len: along, sp: 26 + hh(ri, k, 114) * 14 });
    if (along > 900 && hh(ri, 7, 115) < 0.6) K.eyes.push({ r: ri, s: (0.3 + hh(ri, 8, 116) * 0.4) * along, ph: hh(ri, 9, 117) * 20 });
  });
  K.lit = K.things.filter((t) => t.k === 'fungus' || t.k === 'camp' || t.k === 'shrine' || t.k === 'arcade' || t.k === 'tv');
  return K;
}
// a point s px along route r (the kit's segments)
function at(K, r, s) {
  for (const q of K.segs) if (q.r === r && s >= q.s0 && s <= q.s0 + q.l) return { x: q.ax + q.ux * (s - q.s0), y: q.ay + q.uy * (s - q.s0), q };
  return null;
}
const seen = (view, x, y, m = 80) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
const flick = (l, now) => (l.dead ? 0 : l.bad ? (hh(Math.floor(now * 11), l.ph | 0, 5) < 0.3 ? 0.15 : 0.7 + 0.3 * Math.sin(now * 23 + l.ph)) : 0.94 + 0.06 * Math.sin(now * 7 + l.ph));
const fire = (t, now) => 0.8 + 0.2 * Math.sin(now * 11 + t.h * 30) * Math.sin(now * 7.3 + t.h * 10);

// ---- the water flowing ------------------------------------------------------------------------------------------------
export function drawWater(g, K, view, now) {
  for (const q of K.segs) {
    const mx = q.ax + q.ux * q.l / 2, my = q.ay + q.uy * q.l / 2;
    if (!seen(view, mx, my, q.l / 2 + 60)) continue;
    // streaks running with the flow: long pale ones down the middle, short quick ones by the kerbs
    const n = Math.ceil(q.l / 26);
    for (let k = 0; k < n; k++) {
      const h = hh(k, q.s0 | 0, 121), o = (hh(k, q.s0 | 0, 122) - 0.5) * (SW * 2 - 8), sp = 34 - Math.abs(o) * 0.9;
      const s = ((now * sp + h * q.l + k * 26) % q.l + q.l) % q.l, len = 6 + h * 10, x = q.ax + q.ux * s + q.nx * o, y = q.ay + q.uy * s + q.ny * o;
      if (!seen(view, x, y, 20)) continue;
      g.fillStyle = k % 5 === 0 ? 'rgba(210,225,190,.30)' : 'rgba(150,175,120,.20)';
      if (Math.abs(q.ux) > Math.abs(q.uy)) g.fillRect(Math.round(x), Math.round(y / 2) * 2, len * Math.sign(q.ux || 1), 2); else g.fillRect(Math.round(x / 2) * 2, Math.round(y), 2, len * Math.sign(q.uy || 1));
    }
    // a slow sheen sliding across
    for (let k = 0; k < n / 3; k++) {
      const s = ((now * 12 + k * 83) % q.l + q.l) % q.l, x = q.ax + q.ux * s, y = q.ay + q.uy * s;
      if (!seen(view, x, y, 20)) continue;
      g.fillStyle = 'rgba(90,130,110,.10)'; g.beginPath(); g.ellipse(x, y, 12, 5, Math.atan2(q.uy, q.ux), 0, 6.283); g.fill();
    }
  }
  // the lamps' light on the water: a wavering streak of gold across the channel below each
  for (const l of K.lamps) {
    if (!seen(view, l.cx, l.cy)) continue;
    const f = flick(l, now);
    if (f < 0.2) continue;
    for (let k = -3; k <= 3; k++) { const w = 4 + Math.sin(now * 3 + k * 1.4 + l.ph) * 2.5, x = l.cx - l.nx * k * 4, y = l.cy - l.ny * k * 4; g.fillStyle = `rgba(255,205,120,${0.22 * f * (1 - Math.abs(k) / 5)})`; g.fillRect(Math.round(x - (l.ny ? w : 2)), Math.round(y - (l.nx ? w : 2)), l.ny ? w * 2 : 4, l.nx ? w * 2 : 4); }
  }
  // what drifts by
  for (const f of K.floats) {
    const p = at(K, f.r, ((f.s + now * f.sp) % f.len + f.len) % f.len);
    if (!p) continue;
    const x = Math.round(p.x + p.q.nx * f.o), y = Math.round(p.y + p.q.ny * f.o + Math.sin(now * 2 + f.s) * 1.2);
    if (!seen(view, x, y, 20)) continue;
    g.fillStyle = 'rgba(200,220,200,.18)'; g.fillRect(x - 6, y + 3, 12, 1);   // (its ripple)
    if (f.kind === 'duck') { R(g, x - 4, y - 2, 8, 5, '#ffd23a'); R(g, x + 1, y - 6, 5, 5, '#ffd23a'); R(g, x + 6, y - 4, 2, 2, '#ff8a1e'); R(g, x + 3, y - 5, 1, 1, '#1a1408'); }
    else if (f.kind === 'bottle') { R(g, x - 5, y - 2, 8, 4, '#3f7a52'); R(g, x + 3, y - 1, 3, 2, '#3f7a52'); R(g, x - 4, y - 2, 5, 1, '#8fd0a0'); }
    else if (f.kind === 'can') { R(g, x - 3, y - 2, 6, 4, '#b8bcc6'); R(g, x - 3, y - 2, 6, 1, '#e8ecf2'); R(g, x - 1, y - 1, 2, 2, '#c8342a'); }
    else if (f.kind === 'plank') { R(g, x - 8, y - 2, 16, 4, '#6a4a2e'); R(g, x - 8, y - 2, 16, 1, '#8a6440'); }
    else if (f.kind === 'cup') { R(g, x - 3, y - 3, 6, 5, '#e8e2d0'); R(g, x - 3, y - 1, 6, 1, '#c8342a'); }
    else { R(g, x - 3, y - 1, 6, 3, '#7a6a2a'); R(g, x - 1, y - 2, 3, 1, '#9a8a3a'); }
  }
  // the eyes in the water: two glints, low; they sink when you come close
  for (const e of K.eyes) {
    const p = at(K, e.r, e.s);
    if (!p || !seen(view, p.x, p.y)) continue;
    const near = view.me ? Math.hypot(view.me.x - p.x, view.me.y - p.y) : 999, up = Math.max(0, Math.min(1, (near - 110) / 60)) * (Math.sin(now * 0.23 + e.ph) > -0.5 ? 1 : 0);
    if (up <= 0.05) { if (near < 200) { g.strokeStyle = 'rgba(190,215,190,.25)'; g.lineWidth = 1; const ph = (now * 0.8) % 1; g.beginPath(); g.ellipse(p.x, p.y, 6 + ph * 10, 3 + ph * 5, 0, 0, 6.283); g.stroke(); } continue; }
    const blink = (now + e.ph) % 4.3 < 0.15;
    g.globalAlpha = up;
    R(g, Math.round(p.x) - 9, Math.round(p.y) - 2, 18, 5, '#22301f'); R(g, Math.round(p.x) - 13, Math.round(p.y), 5, 3, '#22301f');
    if (!blink) { R(g, Math.round(p.x) - 6, Math.round(p.y) - 3, 3, 2, '#d8ff6a'); R(g, Math.round(p.x) + 3, Math.round(p.y) - 3, 3, 2, '#d8ff6a'); R(g, Math.round(p.x) - 5, Math.round(p.y) - 3, 1, 2, '#10160c'); R(g, Math.round(p.x) + 4, Math.round(p.y) - 3, 1, 2, '#10160c'); }
    g.globalAlpha = 1;
  }
}

// ---- the things ---------------------------------------------------------------------------------------------------------
const DRAW = {
  crates(g, t) { R(g, -12, -10, 14, 14, '#6a4a2a'); R(g, -12, -10, 14, 2, '#8a6438'); R(g, -12, -4, 14, 2, '#4e3520'); R(g, -6, -10, 2, 14, '#4e3520'); R(g, 2, -6, 12, 12, '#5e4226'); R(g, 2, -6, 12, 2, '#7c5a34'); R(g, 7, -6, 2, 12, '#46301c'); if (t.h > 0.5) { R(g, -8, -20, 12, 10, '#74522e'); R(g, -8, -20, 12, 2, '#94703e'); } },
  barrel(g, t) { R(g, -7, -12, 14, 18, t.h < 0.5 ? '#3d5a6a' : '#6a3d2a'); R(g, -7, -12, 14, 2, t.h < 0.5 ? '#5a7a8a' : '#8a5a3a'); R(g, -7, -6, 14, 2, '#22282c'); R(g, -7, 2, 14, 2, '#22282c'); R(g, -5, -10, 2, 14, 'rgba(255,255,255,.12)'); if (t.h > 0.7) { R(g, 8, 0, 6, 6, '#2a3a1c'); R(g, 10, 4, 8, 2, 'rgba(110,150,60,.5)'); } },
  bags(g) { g.fillStyle = '#1e2024'; g.beginPath(); g.ellipse(-5, 0, 8, 7, 0, 0, 6.283); g.ellipse(6, 2, 7, 6, 0, 0, 6.283); g.ellipse(0, -7, 6, 5, 0, 0, 6.283); g.fill(); R(g, -7, -4, 3, 2, '#3a3e46'); R(g, 5, -1, 3, 2, '#3a3e46'); R(g, -1, -13, 2, 3, '#1e2024'); },
  cone(g, t) { if (t.h < 0.4) { g.save(); g.rotate(1.3); } R(g, -6, 4, 12, 3, '#c8501a'); R(g, -4, -2, 8, 6, '#ff7a2a'); R(g, -2, -8, 4, 6, '#ff7a2a'); R(g, -4, 0, 8, 2, '#f4f0e8'); if (t.h < 0.4) g.restore(); },
  cart(g) { R(g, -12, -12, 22, 2, '#aab0ba'); R(g, -12, -12, 2, 14, '#aab0ba'); R(g, 8, -12, 2, 14, '#aab0ba'); R(g, -12, 0, 22, 2, '#aab0ba'); for (let k = -8; k < 8; k += 4) R(g, k, -10, 1, 10, '#7a808c'); R(g, -10, -6, 18, 1, '#7a808c'); R(g, 10, -16, 6, 2, '#c8342a'); R(g, -10, 4, 4, 4, '#1a1a1e'); R(g, 6, 4, 4, 4, '#1a1a1e'); R(g, -8, -8, 6, 5, '#3f7a52'); R(g, 0, -9, 5, 6, '#c8a040'); },
  bones(g) { R(g, -9, -1, 12, 2, '#e8e2d0'); R(g, -10, -2, 2, 4, '#e8e2d0'); R(g, 2, -2, 2, 4, '#e8e2d0'); R(g, -2, 4, 10, 2, '#d8d2c0'); g.fillStyle = '#e8e2d0'; g.beginPath(); g.arc(8, -5, 5, 0, 6.283); g.fill(); R(g, 5, -6, 2, 2, '#1a1a1e'); R(g, 9, -6, 2, 2, '#1a1a1e'); R(g, 6, -1, 5, 2, '#e8e2d0'); },
  papers(g, t) { for (let k = 0; k < 4; k++) { const a = hh(k, t.x, 131) * 20 - 10, b = hh(k, t.y, 132) * 14 - 7; R(g, a, b, 8, 6, k % 2 ? '#d8d2c0' : '#c4beac'); R(g, a + 1, b + 2, 5, 1, '#8a8478'); } },
  valve(g, t, now) { R(g, -3, -4, 6, 14, '#5e6a5a'); g.save(); g.translate(0, -8); g.rotate(t.h * 3 + Math.sin(now * 0.4 + t.h * 9) * 0.03); g.strokeStyle = '#a83a2a'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 8, 0, 6.283); g.stroke(); R(g, -8, -1, 16, 2, '#a83a2a'); R(g, -1, -8, 2, 16, '#a83a2a'); R(g, -2, -2, 4, 4, '#d8d0c0'); g.restore(); },
  graffiti(g, t) { g.font = 'bold 10px monospace'; g.textAlign = 'center'; g.fillStyle = ['#ff5a8a', '#5ad8ff', '#ffe04a', '#8aff6a'][Math.floor(t.h * 4)]; g.globalAlpha = 0.8; g.fillText(t.tag, 0, 0); g.globalAlpha = 1; if (t.tag === 'THIS WAY') { R(g, -14, 4, 28, 2, g.fillStyle); R(g, 10, 2, 4, 6, g.fillStyle); } },
  teddy(g) { g.fillStyle = '#a8703a'; g.beginPath(); g.arc(0, 2, 6, 0, 6.283); g.arc(0, -6, 5, 0, 6.283); g.arc(-4, -10, 2, 0, 6.283); g.arc(4, -10, 2, 0, 6.283); g.fill(); R(g, -2, -7, 1, 1, '#1a1408'); R(g, 2, -7, 1, 1, '#1a1408'); R(g, -1, -5, 2, 2, '#e8c8a0'); R(g, -8, 0, 3, 3, '#a8703a'); },
  boots(g) { R(g, -8, -6, 5, 8, '#3a2a1c'); R(g, -8, 2, 8, 3, '#2a1e14'); R(g, 3, -4, 5, 8, '#3a2a1c'); R(g, 3, 4, 8, 3, '#2a1e14'); },
  toolbox(g) { R(g, -10, -4, 20, 9, '#b8322a'); R(g, -10, -4, 20, 2, '#d85a4a'); R(g, -4, -8, 8, 2, '#22282c'); R(g, -5, -8, 2, 4, '#22282c'); R(g, 3, -8, 2, 4, '#22282c'); R(g, -2, 0, 4, 2, '#d8c25a'); R(g, 12, 2, 10, 2, '#9aa4b4'); R(g, 20, 0, 3, 6, '#9aa4b4'); },
  wetfloor(g) { g.fillStyle = '#ffd21f'; g.beginPath(); g.moveTo(0, -16); g.lineTo(8, 6); g.lineTo(-8, 6); g.closePath(); g.fill(); R(g, -1, -9, 2, 7, '#1a1408'); R(g, -1, 0, 2, 2, '#1a1408'); R(g, -9, 6, 18, 2, '#c8a010'); },
  fungus(g, t, now) { for (let k = 0; k < 6; k++) { const a = hh(k, t.x, 141) * 26 - 13, b = hh(k, t.y, 142) * 14 - 7, s = 2 + Math.floor(hh(k, t.x, 143) * 3) * 2, p = 0.75 + 0.25 * Math.sin(now * 1.3 + k + t.h * 9); R(g, a + s / 2 - 1, b, 2, 5, '#c8e8d8'); g.fillStyle = `rgba(90,255,200,${p})`; g.fillRect(a, b - s / 2, s + 2, s / 2 + 1); g.fillStyle = `rgba(200,255,235,${p})`; g.fillRect(a + 1, b - s / 2, 2, 1); } },
  camp(g, t, now) {
    R(g, 8, -8, 26, 14, '#5a6a7a'); R(g, 8, -8, 26, 3, '#74889a'); R(g, 8, -8, 8, 14, '#d8d2c0'); R(g, 20, -4, 12, 8, '#7a3a3a');   // (a mattress, its pillow and blanket)
    R(g, -14, -10, 14, 16, '#4a3a30'); R(g, -14, -10, 14, 2, '#6a5444'); R(g, -14, -2, 14, 2, '#2a201a');   // (the barrel)
    const f = fire(t, now);
    for (let k = 0; k < 5; k++) { const ph = (now * 1.6 + k / 5) % 1; g.fillStyle = `rgba(255,${130 + ph * 100},${30 + ph * 40},${(1 - ph) * 0.9})`; g.fillRect(-11 + ((k * 5) % 9) + Math.sin(now * 6 + k) * 1.5, -12 - ph * 16, 4 - ph * 2, 5 - ph * 2); }
    R(g, -12, -13, 10, 3, `rgba(255,${180 + f * 40},80,.95)`);
    R(g, -22, 6, 6, 4, '#8a8478'); R(g, -30, 2, 5, 7, '#3f7a52');   // (a tin, a bottle)
  },
  shrine(g, t, now) {
    R(g, -12, -2, 24, 8, '#3a2a3a'); R(g, -12, -2, 24, 2, '#5a445a'); R(g, -5, -14, 10, 12, '#2a2030'); R(g, -3, -12, 6, 8, '#c8a040'); R(g, -1, -10, 2, 4, '#3a2a1a');
    for (const [cx, hgt] of [[-10, 6], [-7, 4], [7, 5], [10, 7], [0, 3]]) { R(g, cx - 1, -2 - hgt, 3, hgt, '#e8e2d0'); const fl = Math.sin(now * 9 + cx + t.h * 20); R(g, cx - 1 + (fl > 0.5 ? 1 : 0), -6 - hgt, 2, 4, '#ffd27a'); R(g, cx, -5 - hgt, 1, 2, '#fff6d8'); }
    R(g, -16, 4, 4, 3, '#c8342a'); R(g, 13, 5, 3, 2, '#ffd23a'); R(g, -3, 6, 5, 2, '#e8e2d0');   // (what's been left: a flower, a coin, a note)
  },
  arcade(g, t, now) {
    R(g, -10, -30, 20, 34, '#22203a'); R(g, -10, -30, 20, 2, '#4a4680'); R(g, -12, -34, 24, 6, '#c8342a'); R(g, -8, -26, 16, 12, '#0a0c18');
    const s = Math.floor(now * 3) % 4; R(g, -8, -26, 16, 12, ['#12305a', '#0e3a2a', '#3a1040', '#12305a'][s]); R(g, -6 + s * 3, -22, 3, 3, '#ffe04a'); R(g, 3 - s, -18, 2, 2, '#ff5a8a'); for (let k = 0; k < 6; k++) R(g, -8, -26 + k * 2, 16, 1, 'rgba(0,0,0,.25)');
    R(g, -8, -12, 16, 4, '#3a3660'); R(g, -5, -13, 2, 3, '#c8342a'); R(g, 2, -11, 2, 2, '#ffe04a'); R(g, 5, -11, 2, 2, '#5ad8ff'); R(g, -3, -4, 6, 5, '#14122a');
  },
  tv(g, t, now) {
    R(g, -12, -14, 24, 18, '#3a342c'); R(g, -12, -14, 24, 2, '#5a5244'); R(g, -9, -11, 15, 12, '#101418');
    for (let k = 0; k < 14; k++) R(g, -9 + Math.floor(hh(k, Math.floor(now * 14), 151) * 13), -11 + Math.floor(hh(k, Math.floor(now * 14), 152) * 11), 3, 1, 'rgba(220,230,240,.7)');
    R(g, 8, -10, 2, 2, '#c8a040'); R(g, 8, -6, 2, 2, '#c8a040'); R(g, -6, -20, 1, 6, '#8a919e'); R(g, 4, -22, 1, 8, '#8a919e');
  },
  bike(g) { g.strokeStyle = '#2a2a2e'; g.lineWidth = 2; g.beginPath(); g.arc(-10, 2, 7, 0, 6.283); g.stroke(); g.beginPath(); g.arc(10, 2, 7, 0, 6.283); g.stroke(); g.strokeStyle = '#a83a2a'; g.beginPath(); g.moveTo(-10, 2); g.lineTo(-2, -8); g.lineTo(8, -8); g.lineTo(10, 2); g.moveTo(-2, -8); g.lineTo(2, 2); g.lineTo(-10, 2); g.stroke(); R(g, -5, -12, 6, 2, '#1a1a1e'); R(g, 7, -12, 5, 2, '#8a919e'); R(g, -12, 8, 10, 2, 'rgba(100,60,30,.6)'); },
  crown(g, t, now) { R(g, -8, 0, 16, 4, '#8a6a2a'); R(g, -6, -4, 12, 5, '#ffd23a'); R(g, -6, -8, 2, 4, '#ffd23a'); R(g, -1, -9, 2, 5, '#ffd23a'); R(g, 4, -8, 2, 4, '#ffd23a'); R(g, -1, -2, 2, 2, '#c8342a'); if (Math.sin(now * 2.2 + t.h * 9) > 0.8) R(g, 4, -10, 2, 2, '#ffffff'); g.fillStyle = '#6a6258'; g.fillRect(-2, 6, 6, 3); g.fillRect(3, 5, 2, 2); },   // (the rat king's, on its little heap)
};

export function drawThings(g, K, view, now) {
  for (const t of K.things) {
    if (!seen(view, t.x, t.y)) continue;
    g.save(); g.translate(t.x, t.y);
    g.fillStyle = 'rgba(0,0,0,.28)'; if (t.k !== 'graffiti' && t.k !== 'fungus' && t.k !== 'papers') { g.beginPath(); g.ellipse(0, 7, 13, 4, 0, 0, 6.283); g.fill(); }
    DRAW[t.k](g, t, now);
    g.restore();
  }
  for (const l of K.lamps) {   // a caged lamp on the wall
    if (!seen(view, l.x, l.y)) continue;
    const f = flick(l, now), x = Math.round(l.x), y = Math.round(l.y);
    R(g, x - 5, y - 5, 10, 10, '#2a2c32'); R(g, x - 3, y - 3, 6, 6, f > 0.2 ? `rgba(255,${210 + f * 30},${140 + f * 40},1)` : '#4a4638');
    R(g, x - 5, y - 1, 10, 1, '#16171b'); R(g, x - 1, y - 5, 1, 10, '#16171b');
    R(g, x - 1 - l.nx * 8, y - 1 - l.ny * 8, 3, 3, '#5e6a5a');   // (its conduit into the wall)
  }
  for (const d of K.drips) {   // a drop off the vault: it falls, it rings
    if (!seen(view, d.x, d.y, 30)) continue;
    const ph = (now * 0.55 + d.ph) % 1;
    if (ph < 0.25) { const u = ph / 0.25; R(g, Math.round(d.x), Math.round(d.y - 26 * (1 - u * u)), 2, 3, 'rgba(170,205,215,.8)'); }
    else if (ph < 0.6) { const u = (ph - 0.25) / 0.35; g.strokeStyle = `rgba(${d.wet ? '190,215,190' : '150,185,200'},${0.5 * (1 - u)})`; g.lineWidth = 1; g.beginPath(); g.ellipse(d.x, d.y, 2 + u * 9, 1 + u * 4.5, 0, 0, 6.283); g.stroke(); }
  }
  for (const v of K.vents) {   // a steam pipe leaking: puffs that swell and thin
    if (!seen(view, v.x, v.y)) continue;
    R(g, Math.round(v.x) - 4, Math.round(v.y) - 4, 8, 8, '#5e6a5a'); R(g, Math.round(v.x) - 2, Math.round(v.y) - 2, 4, 4, '#1b1f1a');
    const on = (now * 0.13 + v.ph) % 1 < 0.6;
    if (on) for (let k = 0; k < 6; k++) { const ph = (now * 0.7 + k / 6 + v.ph) % 1; g.fillStyle = `rgba(215,222,225,${0.2 * (1 - ph)})`; g.beginPath(); g.arc(v.x + v.nx * ph * 34 + Math.sin(now * 2 + k) * 3, v.y + v.ny * ph * 34 - ph * 10, 3 + ph * 9, 0, 6.283); g.fill(); }
  }
}
// the dark cut round what's lit (hole(x, y, r, strength, flat) - view.js darkness)
export function lights(K, hole, view, now) {
  for (const l of K.lamps) if (seen(view, l.x, l.y, 180)) { const f = flick(l, now); if (f > 0.05) hole(l.x + l.nx * 18, l.y + l.ny * 18, 150, 0.82 * f, 0.62); }
  for (const t of K.lit) {
    if (!seen(view, t.x, t.y, 180)) continue;
    if (t.k === 'fungus') hole(t.x, t.y, 70, 0.5 * (0.9 + 0.1 * Math.sin(now * 1.3 + t.h * 9)), 0.7);
    else if (t.k === 'camp') hole(t.x - 7, t.y - 10, 165, 0.9 * fire(t, now), 0.6);
    else if (t.k === 'shrine') hole(t.x, t.y - 6, 95, 0.75 * (0.92 + 0.08 * Math.sin(now * 9 + t.h * 20)), 0.6);
    else if (t.k === 'arcade') hole(t.x, t.y - 16, 100, 0.7, 0.6);
    else hole(t.x, t.y - 6, 80, 0.5 + 0.15 * hh(Math.floor(now * 14), 3, 161), 0.6);
  }
}
// their own colour over the dark
export function glows(g, K, view, now) {
  const halo = (x, y, r, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.45, `rgba(${col},${a * 0.35})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const l of K.lamps) if (seen(view, l.x, l.y, 160)) { const f = flick(l, now); if (f > 0.05) halo(l.x + l.nx * 14, l.y + l.ny * 14, 100, '255,190,110', 0.22 * f); }
  for (const t of K.lit) {
    if (!seen(view, t.x, t.y, 170)) continue;
    if (t.k === 'fungus') halo(t.x, t.y, 60, '60,230,190', 0.3 * (0.85 + 0.15 * Math.sin(now * 1.3 + t.h * 9)));
    else if (t.k === 'camp') halo(t.x - 7, t.y - 12, 150, '255,140,50', 0.3 * fire(t, now));
    else if (t.k === 'shrine') halo(t.x, t.y - 8, 80, '255,200,120', 0.24);
    else if (t.k === 'arcade') halo(t.x, t.y - 20, 90, ['80,140,255', '80,255,170', '220,90,255', '80,140,255'][Math.floor(now * 3) % 4], 0.22);
    else halo(t.x, t.y - 6, 70, '190,210,235', 0.16 + 0.06 * hh(Math.floor(now * 14), 5, 162));
  }
  g.restore();
}
