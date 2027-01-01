// The helipads of the highest homes (the owner, 12-26 11:42: "make sure there is a way to purchase helicopters and own
// them ... helicopter pads to a few of the highest tier homes"). Every mansion for sale - the Hilltop Mansion, and the
// finest villa of each rich district (world3-mansions.js) - gets a pad on its own lawn: paved, a light at each corner,
// the H painted on it (client/art2/game/statics.js addPads). What its owner keeps in the hangar comes out there
// (server/systems/hangar.js placesOf). A pilot's title home has had one since 12-28 (world3-titlehomes.js).
//
// WHERE: a clear square of the lawn, `clear` tiles across (the pad in its middle, room for the blades round it), nearest
// the front door but not on its step, on ground nearer this house than any other, nothing built or laid on it. A shrub
// or a flower bed there goes - painted over in place, its number kept (a prop's number is in the art's chunks); a tree
// means another spot. A mansion with no such lawn goes without (out.missed).
// m.homePads: [{ id (the home's, in m.homes), x, y (the pad's middle, px) }]. For the whole-world build only, after the
// title homes (world3-world.js done): everything it adds is at the end of its list. Integer tiles, nothing at load.
import { T, TILE } from './constants.js';

export const HOMEPADS = { pad: 4, clear: 6, R: 26, step: 5 };
const SMALL = new Set(['shrub_a', 'shrub_b', 'bush_a', 'bush_b', 'bush_c', 'flowers_a', 'flowers_big', 'boulder', 'log', 'ginger']);

export function homePads3(m, H3) {
  const out = { built: 0, missed: [], cleared: 0 };
  if (!H3 || !H3.addProp || m.homePads || !m.homes) return out;
  m.homePads = [];
  const { pad, clear, R, step } = HOMEPADS, edge = (clear - pad) / 2;
  const off = (b, x, y) => { const dx = Math.max(b.tx - x, 0, x - (b.tx + b.tw)), dy = Math.max(b.ty - y, 0, y - (b.ty + b.th)); return dx * dx + dy * dy; };
  for (const h of m.homes) {
    if (!h || h.kind !== 'mansion' || h.title || h.b == null) continue;
    const b = m.buildings[h.b], X = Math.floor(h.x / TILE), Y = Math.floor(h.y / TILE);
    if (!b) continue;
    const near = m.buildings.filter((q) => q && q !== b && Math.abs(q.tx - X) < 90 && Math.abs(q.ty - Y) < 90);
    const px0 = (X - R - clear) * TILE, px1 = (X + R + clear) * TILE, py0 = (Y - R - clear) * TILE, py1 = (Y + R + clear + 4) * TILE, by = [];
    for (let i = 0; i < m.props.length; i++) { const p = m.props[i]; if (p && p.t !== 'painted' && p.x >= px0 && p.x < px1 && p.y >= py0 && p.y < py1) by.push(i); }
    let best = null;
    for (let y = Y - R; y <= Y + R; y++) for (let x = X - R; x <= X + R; x++) {
      const mx = x + clear / 2, my = y + clear / 2, d = (mx - X - 0.5) * (mx - X - 0.5) + (my - Y - 0.5) * (my - Y - 0.5);
      if (d < step * step || d > R * R || (best && d >= best.d)) continue;
      if (my > Y && my < Y + 10 && Math.abs(mx - X - 0.5) < clear / 2 + 1.5) continue;   // (not square in front of the door)
      let ok = true;
      for (let ty = y; ty < y + clear && ok; ty++) for (let tx = x; tx < x + clear && ok; tx++) { const i = m.inside(tx, ty) ? m.idx(tx, ty) : -1; if (i < 0 || m.tiles[i] !== T.GRASS || !m.land[i] || m.bld[i] >= 0 || (m.deck && m.deck[i])) ok = false; }
      if (!ok || near.some((q) => off(q, mx, my) < off(b, mx, my))) continue;
      // (what stands on it or, tall, right before it: only what is small enough to go)
      const gone = [];
      for (const i of by) {
        const p = m.props[i], tx = p.x / TILE, ty = p.y / TILE;
        if (tx < x - 0.4 || tx > x + clear + 0.4 || ty < y - 0.4 || ty > y + clear + 3) continue;
        if (SMALL.has(p.t)) { if (ty <= y + clear + 0.4) gone.push(i); } else { ok = false; break; }
      }
      if (ok) best = { d, x, y, gone };
    }
    if (!best) { out.missed.push(h.name); continue; }
    for (const i of best.gone) {
      const p = m.props[i], e = m.propSolid && m.propSolid.get(i);
      if (e) { const own = m.solidProps.get(m.idx(Math.floor(e.x / TILE), Math.floor(e.y / TILE))), at = own ? own.indexOf(e) : -1; if (at >= 0) own.splice(at, 1); m.propSolid.delete(i); }
      m.props[i] = { t: 'painted', x: p.x, y: p.y }; out.cleared++;
    }
    const x0 = best.x + edge, y0 = best.y + edge;
    for (let ty = y0; ty < y0 + pad; ty++) for (let tx = x0; tx < x0 + pad; tx++) m.tiles[m.idx(tx, ty)] = T.PLAZA;
    for (const [cx, cy] of [[0, 0], [pad, 0], [0, pad], [pad, pad]]) H3.addProp(m, 'rwlight', (x0 + cx) * TILE, (y0 + cy) * TILE, 0);
    h.what ||= 'mansion with a helipad';   // (its listing's word)
    m.homePads.push({ id: h.id, x: (x0 + pad / 2) * TILE, y: (y0 + pad / 2) * TILE });
    out.built++;
  }
  return out;
}
