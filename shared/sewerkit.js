// What is down the sewers, worked out once from the layout (12-19; out of client/underground/sewerart.js 12-22, so that
// the server knows the crates and the bags a page draws - they can be searched: server/systems/sewerlife.js): the lamps,
// drips and vents, the things left on the walkways, what floats by, the eyes in the water. Only numbers; the drawing is
// sewerart.js's. Where a thing is to be used, the server says its place to the page (the 'ug' message), so nothing
// rides on both working it out alike.
import { C, cellAtPx } from './underground.js';

const HW = 52, SW = 15;   // (px: half the tunnel, half the channel - shared/underground.js SEWER_HW, STREAM_HW)
export const hh = (x, y, s = 0) => { let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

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
