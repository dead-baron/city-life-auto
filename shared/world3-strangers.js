// What the strangers have about them (server/systems/strangers.js: five people who want something): the marshal's stone behind
// Dusty Hollow's chapel, Margot's easel at Bluffs Overlook, Amos's chair and cooler out on Sunset Beach Pier. Each thing says
// whose it is (`who`), and the server stands them by it. For the whole-world build only, last of all (world3-world.js done):
// everything here is at the end of the list of things, and nothing else has its number changed. Integer tiles, nothing at load.
import { T, TILE } from './constants.js';

export function strangers3(m, H3) {
  const out = { placed: 0, missed: [] };
  if (!H3 || !H3.addProp || !m.landmarks) return out;
  const mark = (re) => (m.landmarks || []).find((l) => re.test(l.name || ''));
  // an open tile of the kind asked, nearest (cx, cy): nothing standing within `gap` px of its middle
  const spot = (cx, cy, on, R, gap) => {
    const X = Math.floor(cx / TILE), Y = Math.floor(cy / TILE), near = m.props.filter((p) => p && p.t !== 'painted' && Math.abs(p.x - cx) < (R + 3) * TILE && Math.abs(p.y - cy) < (R + 3) * TILE);
    let best = null;
    for (let y = Y - R; y <= Y + R; y++) for (let x = X - R; x <= X + R; x++) {
      const d = (x - X) * (x - X) + (y - Y) * (y - Y);
      if (d > R * R || (best && d >= best.d) || !m.inside(x, y) || !on.has(m.tiles[m.idx(x, y)]) || m.bld[m.idx(x, y)] >= 0) continue;
      const px = (x + 0.5) * TILE, py = (y + 0.5) * TILE;
      if (near.some((p) => Math.abs(p.x - px) < gap && Math.abs(p.y - py) < gap)) continue;
      best = { d, x: px, y: py };
    }
    return best;
  };
  const put = (what, q, L) => { if (!q) { out.missed.push(what); return; } for (const [t, dx, dy, r, more] of L) { H3.addProp(m, t, q.x + dx, q.y + dy, r, more); out.placed++; } };
  const chapel = m.buildings.find((b) => b && !b.gone && /^chapel \(aban/i.test(b.name || ''));
  put('the stone', chapel && spot((chapel.tx + chapel.tw / 2) * TILE, (chapel.ty + chapel.th + 1.5) * TILE, new Set([T.SAND, T.DIRT, T.DESERT, T.GRAVEL].filter((t) => t !== undefined)), 6, 26), [['headstone', 0, 0, 4, { v: 1, who: 'grave' }]]);
  const O = mark(/bluffs overlook/i);
  put('the easel', O && spot(O.x + O.w / 2, O.y + O.h / 2, new Set([T.PLAZA, T.SIDEWALK]), 12, 44), [['easel', 0, 0, 5, { v: 2, who: 'overlook' }]]);
  const P = mark(/sunset beach pier/i);
  put('the chair', P && spot(P.x + P.w / 2, P.y + P.h * 0.72, new Set([T.DOCK]), 14, 48), [['cooler', 0, 0, 5, { who: 'pier' }], ['chair', 26, 2, 6, { a: Math.PI / 2 }]]);
  return out;
}
