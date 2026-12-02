// Cars smashing street furniture - shared so the driver's client predicts the exact same
// momentum loss the server applies (otherwise every lamp post you clip causes a correction,
// which reads as the car jittering).
import { BREAKABLE, HEAVY_PROPS, FENCE_PROPS } from './mapcore.js';
import { PROP_SIZES } from './prefab-data.js';
import { circleVsObb, obbBounds } from './math.js';
import { TILE } from './constants.js';

export const SMASH_MIN_SPEED = 55;
// The plants a vehicle can knock down (BREAKABLE): a car or a truck flattens them; a bike, a board or a horse doesn't (the
// owner, 11-29: riding a bicycle into Granite Peaks' woods, "it had full vegetation and then it all disappeared ... It was
// trees and bushes that went" - every one the bike touched went down): a tree, a palm or anything heavy (a lamp post, a
// hydrant) stops it like a wall, a bush or a flower bed it rides through and leaves standing (smashProps).
// (Kept here, not in mapcore.js or physics.js: those are in the world's hash - a change there rebuilds the world.)
export const PLANT_PROPS = new Set(['tree_a', 'tree_b', 'palm_a', 'palm_b', 'palm_c', 'palm_d', 'palm_s', 'shrub_a', 'shrub_b', 'bush_a', 'bush_b', 'bush_c', 'flowers_a', 'flowers_big', 'cactus']);
export const lightRide = (def) => !!(def && (def.pedal || def.horse));   // (pedal power - bikes, boards, carts - and hooves)
export const GEYSER_S = 12;       // a smashed hydrant sprays this long
export const GEYSER_R = 70;       // cars inside this radius are dragged by the spray
export const isHydrant = (t) => t === 'hydrant' || t === 'hydrant_y';

// The spray slows any car driving through it (shared so the driver predicts it).
export function geyserDrag(s, geysers, dt, applies = () => true) {
  for (const q of geysers) {
    if (!applies(q)) continue;
    const dx = s.x - q.x, dy = s.y - q.y;
    if (dx * dx + dy * dy <= GEYSER_R * GEYSER_R) { s.vx *= 1 - 2 * dt; s.vy *= 1 - 2 * dt; }
  }
}

export function breakGrid(map) {
  if (map.breakGrid) return map.breakGrid;
  const g = new Map();
  map.props.forEach((p, i) => {
    if (!BREAKABLE.has(p.t) || FENCE_PROPS.has(p.t)) return;   // (fences: fences.js)
    const k = map.idx(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
    (g.get(k) || g.set(k, []).get(k)).push(i);
  });
  map.breakGrid = g;
  return g;
}

export function propRadius(map, i) {
  const p = map.props[i];
  const e = map.propSolid.get(i);
  if (e) return e.r + 2;
  const s = PROP_SIZES[p.t] || [24, 24];
  return Math.max(6, Math.min(16, Math.max(s[0], s[1]) * 0.3));
}

// One vehicle state s ({x,y,a,vx,vy}) against the props. isBroken(i) / onBreak(i, heavy, speed)
// are supplied by the caller (server world vs client prediction). Applies the momentum loss.
// returns how hard a bike or a horse went into a tree it can't knock down (px/s into it; 0: none) - props.js smashFor
export function smashProps(map, s, def, isBroken, onBreak) {
  if (def.kind === 'boat' || def.kind === 'air' || (s.lz || 0) > 0.3) return; // up on the highway: the street furniture is below (an aircraft: never - it flies over it, its own collisions are flight.js's)
  const sp = Math.abs(s.vx) + Math.abs(s.vy);
  if (sp < SMASH_MIN_SPEED) return;
  const g = breakGrid(map), light = lightRide(def);
  let hit = 0;   // (the hardest a bike or a horse went into a tree: its speed into it - the return value)
  const bb = obbBounds(s.x, s.y, s.a, def.L / 2, def.W / 2);
  const t0x = Math.floor((bb.minX - 16) / TILE), t1x = Math.floor((bb.maxX + 16) / TILE);
  const t0y = Math.floor((bb.minY - 16) / TILE), t1y = Math.floor((bb.maxY + 16) / TILE);
  for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) {
    const list = g.get(map.idx(tx, ty));
    if (!list) continue;
    for (const i of list) {
      if (isBroken(i)) continue;
      const p = map.props[i];
      const h = circleVsObb(p.x, p.y, propRadius(map, i), s.x, s.y, s.a, def.L / 2, def.W / 2);
      if (!h) continue;
      if (light && HEAVY_PROPS.has(p.t)) {   // (a bike or a horse into a tree: stopped by it, as by a wall - physics.js lets anything at speed through a breakable)
        const so = map.propSolid && map.propSolid.get(i);
        if (so && so.off) continue;   // (already lying flat - a car took it down: ridden over)
        s.x -= h.nx * (h.depth + 0.01); s.y -= h.ny * (h.depth + 0.01);
        const vn = -(s.vx * h.nx + s.vy * h.ny);
        if (vn < 0) { s.vx += 1.25 * vn * h.nx; s.vy += 1.25 * vn * h.ny; hit = Math.max(hit, -vn); }
        continue;
      }
      if (light && PLANT_PROPS.has(p.t)) continue;   // (a bush, flowers: ridden through, left standing)
      const heavy = HEAVY_PROPS.has(p.t);
      const cur = Math.abs(s.vx) + Math.abs(s.vy);
      const f = heavy ? Math.max(0.55, 1 - 70 / Math.max(80, cur)) : 0.95;
      onBreak(i, heavy, cur);
      s.vx *= f; s.vy *= f;
    }
  }
  return hit;
}
