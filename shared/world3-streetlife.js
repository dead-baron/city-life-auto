// World v3: people outside the bars, the diners and the cafes of every district (the craft pass's "NPC life per
// district", 11-28). The hand plans of the Neon Strip and the Pink Mile lay a knot of friends by about half their
// bars' and food places' doors and a queue at a picture house (world3-craft.js frontLife); by the count the other
// districts' fronts had almost none - Midtown 76 such fronts and 3 knots, Old Town 13 and none, Bayside Heights 4 and
// none. This pass, late (the doors are where they will stay), does the same for every named front in the world that
// has no one stood within LIFE.near tiles: a knot on the pavement beside the door (LIFE.p of them, a draw fixed by
// where the building stands), a queue along a theatre's front. People only (m.hangSpots: server/systems/activities.js
// fills them round a player, by day now and then, at night nearly always); no tile and no prop changes.
// Deterministic: building order and integer arithmetic; only the world build imports it.
import { T, TILE } from './constants.js';
import { DISTRICTS } from './mapcore.js';

export const LIFE = { p: 0.5, near: 8, kinds: new Set(['bar', 'diner', 'cafe']) };
const h2 = (x, y, k) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k + 1, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

export function streetLife3(m) {
  const out = { fronts: 0, knots: 0, queues: 0, had: 0, by: {} };
  const spots = [];
  for (const l of [m.hangSpots, m.vendorSpots, m.terraceSpots, m.partySpots]) for (const q of l || []) if (q) spots.push([q.x / TILE, q.y / TILE]);
  const near = (x, y) => spots.some(([a, b]) => Math.abs(a - x) < LIFE.near && Math.abs(b - y) < LIFE.near);
  const paved = (x, y) => { const tx = Math.floor(x), ty = Math.floor(y); if (!m.inside(tx, ty)) return false; const t = m.tiles[m.idx(tx, ty)]; return t === T.PLAZA || t === T.SIDEWALK; };
  for (const b of m.buildings) {
    if (!b || !b.door || !b.name || b.door.ty !== b.ty + b.th || b.arch === 'club' || b.kind === 'club') continue;   // (its door on the street to its south; a club has its line and its bouncers: nightclubs.js)
    const kind = b.art && b.art.shop && b.art.shop.kind, theatre = b.arch === 'theatre';
    if (!theatre && !LIFE.kinds.has(kind)) continue;
    out.fronts++;
    const side = b.door.tx > b.tx + b.tw / 2 ? -1 : 1;
    const x = b.door.tx + 0.5 + side * (theatre ? 1.6 : 2.6), y = b.door.ty + (theatre ? 1 : 1.4);
    if (near(x, y)) { out.had++; continue; }
    if (!theatre && h2(b.tx, b.ty, 960) > LIFE.p) continue;
    if (!paved(x, y)) continue;
    (m.hangSpots ||= []).push({ x: Math.round(x * TILE), y: Math.round(y * TILE), n: theatre ? 6 : kind === 'bar' ? 4 : 3, ...(theatre ? { line: [Math.round(side * 0.75 * TILE), 0] } : {}) });
    spots.push([x, y]);
    if (theatre) out.queues++; else out.knots++;
    const d = DISTRICTS[m.dist[m.idx(b.tx, b.ty)]];
    if (d) out.by[d.name] = (out.by[d.name] || 0) + 1;
  }
  // (12-03) no knot stood out in a road - one a plan laid by a late front beside a street (the Golden Koi's) steps onto
  // the paving next to it, or goes: the server never fills a spot on a road (server/systems/activities.js walkable)
  const ok = (tx, ty) => { if (!m.inside(tx, ty)) return false; const t = m.tiles[m.idx(tx, ty)]; return t === T.PLAZA || t === T.SIDEWALK || t === T.DOCK || t === T.LOT || t === T.SAND || t === T.GRASS || t === T.DIRT; };
  for (let i = (m.hangSpots || []).length - 1; i >= 0; i--) {
    const s = m.hangSpots[i];
    if (!s) continue;
    const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE);
    if (ok(tx, ty)) continue;
    let to = null;
    for (let r = 1; r <= 3 && !to; r++) for (let dy = -r; dy <= r && !to; dy++) for (let dx = -r; dx <= r && !to; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && ok(tx + dx, ty + dy)) to = [dx, dy];
    if (to) { s.x += to[0] * TILE; s.y += to[1] * TILE; out.stepped = (out.stepped || 0) + 1; } else { m.hangSpots.splice(i, 1); out.dropped = (out.dropped || 0) + 1; }
  }
  return out;
}
