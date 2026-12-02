// World v3's footbridges and the tiles they carry (the owner, 12-01, at Greenfield Pond's arched bridge: "Bridges dont
// look like the art matches the hitbox on it so it shows you walking through the bridge ... or you can walk out of the
// art area and you're still above the water but not actually on the bridge art"). A footbridge is a prop (an arched
// bridge, a garden's red one, a plank footbridge, a rope bridge) laid over bridge tiles; the tiles were whatever its
// maker set - two rows under a deck 26 px wide, three columns under a rope bridge, a staircase under a slanting one.
// Once the world is built this makes the two agree, for every one of them:
// - a bridge that runs straight along the tiles is drawn as wide as the rows it carries (p.w: client/art2/game/
//   statics.js draws it so; shared/fences.js footDeck);
// - a bridge tile near it that no part of its deck lies over is water again (you could stand there, beside the bridge);
// and the rest is the deck's own: its rails hold a walker on it (fences.js), its height lifts them onto it (the art's
// chunk heights: chunkbake.js deckHeights). The lint's row `bridgeArt` (tools/audit/worldrows.mjs) counts a bridge tile
// by a footbridge with no deck over it. Whole-world build only; arithmetic, sin and cos under the world's own maths.
import { TILE, T } from './constants.js';
import { footDeck } from './fences.js';

// reach: how far to each side of a deck's line its tiles are looked at (tiles); edge: a deck's edge in from its rows' (px)
export const FOOT_DECKS = { reach: 3, edge: 2 };

// does the tile (tx, ty) have any of the deck (its middle (x, y), half length hl, half width hw, along c, s) over it
function under(tx, ty, x, y, c, s, hl, hw) {
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) {
    const X = (tx + i / 4) * TILE - x, Y = (ty + j / 4) * TILE - y, u = X * c + Y * s, v = -X * s + Y * c;
    if (Math.abs(u) <= hl && Math.abs(v) <= hw) return true;
  }
  return false;
}
// the footbridges' tiles near each: [{ p, D, tiles: [[tx, ty, under] ...] }] (for the pass and the lint alike)
export function footDeckTiles(m) {
  const out = [];
  for (const p of m.props) {
    const D = p && footDeck(p);
    if (!D) continue;
    const c = Math.cos(D.a), s = Math.sin(D.a), hl = D.len / 2, R = FOOT_DECKS.reach * TILE, tiles = [];
    const ex = Math.abs(c) * hl + Math.abs(s) * R, ey = Math.abs(s) * hl + Math.abs(c) * R;
    for (let ty = Math.floor((p.y - ey) / TILE); ty <= Math.floor((p.y + ey) / TILE); ty++) for (let tx = Math.floor((p.x - ex) / TILE); tx <= Math.floor((p.x + ex) / TILE); tx++) {
      if (!m.inside(tx, ty) || m.tiles[m.idx(tx, ty)] !== T.BRIDGE) continue;
      const X = (tx + 0.5) * TILE - p.x, Y = (ty + 0.5) * TILE - p.y, u = X * c + Y * s, v = -X * s + Y * c;
      if (Math.abs(u) > hl + TILE / 2 || Math.abs(v) > R) continue;
      tiles.push([tx, ty, under(tx, ty, p.x, p.y, c, s, hl + TILE, D.half), v]);
    }
    out.push({ p, D, tiles });
  }
  return out;
}

export function footDecks3(m) {
  const out = { decks: 0, widened: 0, trimmed: 0 };
  // as wide as its rows: a bridge along the tiles (east-west or north-south), from the rows its tiles lie in
  for (const { p, D, tiles } of footDeckTiles(m)) {
    out.decks++;
    const c = Math.cos(D.a), s = Math.sin(D.a);
    if (p.t === 'ropebridge' || !tiles.length || (Math.abs(c) > 0.02 && Math.abs(s) > 0.02)) continue;
    // (the rows it lies in: out from its own line while each row is the next one over)
    const rows = [...new Set(tiles.map((t) => Math.round(t[3])))].sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
    let lo = 1e9, hi = -1e9;
    for (const v of rows) { if (lo > hi) { if (Math.abs(v) > TILE / 2 + 1) break; lo = v - TILE / 2; hi = v + TILE / 2; } else if (v < lo && lo - (v + TILE / 2) < 2) lo = v - TILE / 2; else if (v > hi && v - TILE / 2 - hi < 2) hi = v + TILE / 2; }
    if (lo > hi) continue;
    const w = Math.round(2 * Math.min(-lo, hi)) - 2 * FOOT_DECKS.edge;   // (about its own line: the narrower side decides)
    if (w > D.w + 4) { p.w = w; out.widened++; }
  }
  // a bridge tile by a footbridge with none of its deck over it: water again (once every deck has its width; a tile
  // two bridges share stays while either is over it)
  const keep = new Set(), near = new Set();
  for (const { tiles } of footDeckTiles(m)) for (const [tx, ty, u] of tiles) { const k = m.idx(tx, ty); near.add(k); if (u) keep.add(k); }
  // (never a road's bridge that happens to pass by: bridge tiles joined to a road tile are the road's)
  const W = m.w, roadish = (k0) => {
    const seen = new Set([k0]), q = [k0];
    while (q.length && seen.size < 600) {
      const k = q.pop(), x = k % W;
      for (const j of [x > 0 ? k - 1 : -1, x + 1 < W ? k + 1 : -1, k - W, k + W]) {
        if (j < 0 || j >= m.tiles.length || seen.has(j)) continue;
        if (m.tiles[j] === T.ROAD) return true;
        if (m.tiles[j] === T.BRIDGE) { seen.add(j); q.push(j); }
      }
    }
    return false;
  };
  for (const k of near) if (!keep.has(k) && !roadish(k)) { m.tiles[k] = T.WATER; out.trimmed++; }
  return out;
}
