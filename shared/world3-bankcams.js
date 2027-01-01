// The banks' street cameras (12-30). World v3's street cameras stand at the crossings of a big world and before a few
// shops of its rich districts: ten of its eleven banks had none near, so the bank job's quiet way was given away by
// people and officers only, and casing one had no camera to mark (server/systems/bankjob.js). Now two to a bank, on the
// pavement where they can be seen: one out before the front watching the door, one past the far end of the front or round
// the side. Each sees what it watches (the map's own line of sight), stands clear of doors, props and other cameras, and
// a bank that has cameras near already keeps those. Laid last of all (world3-world.js done): only at the end of
// m.cameras, so no other camera's number moves.
import { T, TILE } from './constants.js';

export const BANKCAMS = { each: 2, near: 420, r: 240, door: [3, 9], reach: 13, apart: 8, tight: { apart: 4, prop: 16, place: 26 } };   // px: a camera this near is the bank's already; what one sees; tiles: from the door; how far round the walk looks; between the two; tight: where a crowded front has no such spot, these instead (px from a prop, from a place's door)

export function bankCameras3(m) {
  const out = { banks: 0, added: 0, had: 0, short: [] };
  const paved = (tx, ty) => { const t = m.inside(tx, ty) ? m.tiles[m.idx(tx, ty)] : -1; return (t === T.SIDEWALK || t === T.PLAZA) && m.bld[m.idx(tx, ty)] < 0; };
  for (const b of m.buildings) {
    const wi = b && b.walkIn, u = wi && wi.units && wi.units.find((q) => q.kind === 'bank');
    if (!u || !u.door) continue;
    out.banks++;
    const s = wi.south ? 1 : -1, dx = (u.door.tx + u.door.w / 2) * TILE, dy = (wi.south ? u.door.ty + 1 : u.door.ty) * TILE + s * 20;
    const have = m.cameras.filter((c) => Math.hypot(c.x - dx, c.y - dy) <= BANKCAMS.near);
    out.had += have.length;
    if (have.length >= BANKCAMS.each) continue;
    // the pavement a person walks to from the door
    const X0 = Math.floor(dx / TILE), Y0 = Math.floor(dy / TILE), R = BANKCAMS.reach, seen = new Set([Y0 * 100000 + X0]), q = [[X0, Y0]], spots = [];
    for (let h = 0; h < q.length; h++) {
      const [x, y] = q[h];
      if (paved(x, y)) spots.push([x, y]);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const k = ny * 100000 + nx;
        if (seen.has(k) || Math.abs(nx - X0) > R || Math.abs(ny - Y0) > R || !m.inside(nx, ny) || m.bld[m.idx(nx, ny)] >= 0 || !m.isWalkable((nx + 0.5) * TILE, (ny + 0.5) * TILE)) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    const box = [dx - (R + 2) * TILE, dy - (R + 2) * TILE, dx + (R + 2) * TILE, dy + (R + 2) * TILE];
    const by = m.props.filter((p) => p && p.x > box[0] && p.x < box[2] && p.y > box[1] && p.y < box[3]), doors = m.pois.filter((p) => p && p.x > box[0] && p.x < box[2] && p.y > box[1] && p.y < box[3]);
    const clear = (x, y, tight) => by.every((p) => Math.hypot(p.x - x, p.y - y) > (tight ? BANKCAMS.tight.prop : 26)) && doors.every((p) => Math.hypot(p.x - x, p.y - y) > (tight ? BANKCAMS.tight.place : 40));
    const mine = have.slice();
    for (let n = mine.length; n < BANKCAMS.each; n++) {
      let best = null;
      for (const tight of [false, true]) if (!best) for (const [tx, ty] of spots) {
        const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE, d = Math.hypot(x - dx, y - dy) / TILE;
        if (d < BANKCAMS.door[0] || d * TILE > BANKCAMS.near - 8 || mine.some((c) => Math.hypot(c.x - x, c.y - y) < (tight ? BANKCAMS.tight.apart : BANKCAMS.apart) * TILE) || !clear(x, y, tight)) continue;
        const sees = d <= BANKCAMS.door[1] && m.los(x, y, dx, dy);
        if (n === 0 && !sees) continue;
        // (by the kerb: a road beside it; the first out before the door, the second as far round from the first as the walk goes)
        const kerb = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ax, ay]) => m.inside(tx + ax, ty + ay) && m.tiles[m.idx(tx + ax, ty + ay)] === T.ROAD);
        const score = (kerb ? 3 : 0) + (sees ? 2 : 0) + (n === 0 ? 4 - Math.abs(d - 5) * 0.6 : Math.min(6, Math.min(...mine.map((c) => Math.hypot(c.x - x, c.y - y))) / TILE / 3) - d * 0.1);
        if (!best || score > best.score + 1e-6) best = { score, x, y };
      }
      if (!best) { out.short.push(b.id ?? m.buildings.indexOf(b)); break; }
      const c = { id: m.cameras.length, x: best.x, y: best.y, r: BANKCAMS.r, sec: true };
      m.cameras.push(c); mine.push(c); out.added++;
    }
  }
  return out;
}
