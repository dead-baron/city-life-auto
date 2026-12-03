// Homes face south (the owner, 2026-11-29 09:39: "Yes I would say make everything south (or southeast or southwest)
// facing"; DECISIONS, World): the door of a home is on the wall you see. A plan that fronts a home on a street to its
// north (shared/world3-hand.js `face: 'N'`) still lays the building where it did - no building's or home's number moves -
// but the builder puts the door, the home's spot and its front on the south wall and marks the building `planN`. This
// pass, in the whole-world build's done hook before the door paths (world3-doorpaths.js lays the way from each door to
// the pavement), settles each of them against what was built round it afterwards:
//   - the door's step clear and a street in reach on foot: as built;
//   - the step built against (a neighbour's wall, water) or stood on (a back lane's dumpster, a lamp) but the south
//     wall clear elsewhere: the door slid along the wall to the nearest clear tile;
//   - the whole south wall against another building, or the ground south of it a closed pocket with no way on foot to a
//     street: RE-PLANNED (the owner, 12-01 06:40: "id say replan the 28 homes left north"). The building gives up its
//     southmost rows to a paved lane behind it (LANE3: three tiles of a deep building, two of a shallow one) - a row of
//     such homes shares one lane, open at the row's ends - and, where that lane is still shut in, two columns down one
//     side for a passage through to the street it stood on. The footprint shrinks; nothing is added, so no number moves.
//   - only if neither opens a way: turned back to the north street with its plain back (the lint's northHome).
//   - the step out in a back street's road with no pavement: the building gives its south row to one (KERB3, 12-01);
//   - the step a gap under GAP3.min tiles before the next row's building (the door out of sight beneath it): re-planned
//     with a lane as above (12-02, the owner: "a paved lane two or three tiles wide in front of the doors"; 'hid' counts them);
//   - the step on an alley's asphalt: left as it is - a door may open straight onto an alley (12-02);
//   homesSouth3(m, H3) -> { planned, alley, south, slid, kerb, lane, passage, north, list: [[building, 'slid' | 'kerb' | 'lane' | 'passage' | 'north', tx, ty]] }
import { TILE, T } from './constants.js';
import { doorBox, blockersOf } from './world3-doorsteps.js';
import { TIDY3 } from './world3-tidy.js';

const SHUT = new Set([T.BUILDING, T.WALL, T.WATER, T.DEEP]);
const STREET = new Set([T.ROAD, T.SIDEWALK, T.BRIDGE, T.LOT, T.DIRT]);   // (a car park and a country track are public ground joined to the roads)
export const REACH3 = 20000;   // (tiles of open ground looked over: a home facing a wide green is not shut in - 2,400 called nine of them closed)
export const LANE3 = { deep: 3, shallow: 2, deepFrom: 12, pass: 2, minW: 4 };
export const KERB3 = { minH: 5 };   // (a building at least this deep gives a row to a pavement before its door)
export const GAP3 = { min: 3 };   // (a door's open ground shorter than this before the next building: given a lane - 12-02)

export function homesSouth3(m, H3) {
  const out = { planned: 0, blocked: 0, alley: 0, south: 0, slid: 0, kerb: 0, hid: 0, lane: 0, passage: 0, north: 0, list: [] };
  const poiOf = new Map();
  for (const p of m.pois) if (p && p.kind === 'home') poiOf.set(p.home, p);
  const open = (tx, ty) => m.inside(tx, ty) && !SHUT.has(m.tiles[m.idx(tx, ty)]);
  const clear = (tx, ty) => open(tx, ty) && !blockersOf(m, doorBox({ steps: [[tx, ty]], dy: 1 })).some((e) => { const pr = e.pi >= 0 ? m.props[e.pi] : null; return !(pr && TIDY3.PLANT.test(pr.t)); });   // (a plant on a step is taken up by the door paths)
  // on foot from a step to a street: over open ground, four ways, at most REACH3 tiles looked at; `extra`: tiles to
  // count as open (a passage being tried)
  const reaches = (tx, ty, extra) => {
    const q = [tx, ty], seen = new Set([m.idx(tx, ty)]);
    for (let i = 0, n = 0; i < q.length && n < REACH3; i += 2, n++) {
      const x = q[i], y = q[i + 1];
      if (STREET.has(m.tiles[m.idx(x, y)]) && !(extra && extra.has(m.idx(x, y)))) return true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (!m.inside(X, Y)) continue; const j = m.idx(X, Y); if (seen.has(j) || !(open(X, Y) || (extra && extra.has(j)))) continue; seen.add(j); q.push(X, Y); }
    }
    return false;
  };
  const seat = (b, h, p, tx, ty) => { b.door = { tx, ty }; h.x = (tx + 0.5) * TILE; h.y = (ty + (ty < b.ty ? 0.3 : 0.7)) * TILE; if (p) { p.x = h.x; p.y = h.y; } };
  // a building gives up rows off its south and columns off its west / east: paved, its records and its art's own
  // measures moved with it (as an opened block's kept lot is - world3-openblocks.js)
  const trim = (b, s, w, e) => {
    const ox = b.tx, oy = b.ty, ow = b.tw, oh = b.th, nx = ox + w, nw = ow - w - e, nh = oh - s;
    for (let y = oy; y < oy + oh; y++) for (let x = ox; x < ox + ow; x++) if (x < nx || x >= nx + nw || y >= oy + nh) { const i = m.idx(x, y); m.tiles[i] = T.PLAZA; m.bld[i] = -1; (m.homeLanes ||= new Set()).add(i); }   // (m.homeLanes: for the open blocks' pass, which drops it - world3-world.js)
    if (H3 && H3.removeProps) H3.removeProps(m, (px, py) => { const x = Math.floor(px / TILE), y = Math.floor(py / TILE); return x >= ox && x < ox + ow && y >= oy && y < oy + oh && (x < nx || x >= nx + nw || y >= oy + nh); });
    b.tx = nx; b.tw = nw; b.th = nh;
    if (b.roof >= 0 && m.roofs[b.roof]) Object.assign(m.roofs[b.roof], { tx: nx, ty: oy, tw: nw, th: nh });
    if (b.prefab >= 0 && m.prefabs[b.prefab]) { const pf = m.prefabs[b.prefab]; m.prefabs[b.prefab] = { ...pf, tx: nx, tw: nw, ty: oy, th: nh + Math.max(0, pf.th - oh), solid: [0, 0, nw, nh] }; }
    if (w && b.art && b.art.spec) {
      const S = b.art.spec, dx = -w * TILE, W = nw * TILE;
      if (Array.isArray(S.windows)) S.windows = S.windows.map((q) => q + dx).filter((q) => q >= 6 && q + 16 <= W - 6);
      if (Array.isArray(S.doors)) S.doors = S.doors.map((q) => ({ ...q, x: q.x + dx })).filter((q) => q.x >= 0 && q.x + q.w <= W);
    }
  };
  const stuck = [], kerb = [];
  // (the open ground in front of a door, down its column, ending at another building within GAP3.min tiles)
  const gapBelow = (tx, y) => { let k = 0; while (k < 8 && m.inside(tx, y + k) && m.tiles[m.idx(tx, y + k)] !== T.BUILDING && m.tiles[m.idx(tx, y + k)] !== T.WALL) k++; return k; };
  const narrow = (tx, y) => { for (let k = 0; k < GAP3.min; k++) { if (!m.inside(tx, y + k)) return false; const t = m.tiles[m.idx(tx, y + k)]; if (t === T.BUILDING || t === T.WALL) return true; } return false; };
  for (const b of m.buildings) {
    if (!b || b.gone || !b.door || b.home === undefined) continue;
    // (a home that always faced south is settled the same way when its door is built against or opens onto a gap under
    // the next row - Arts District's lofts backing straight onto the gallery row, Midtown's flats over a one-tile gap: 30
    // doors you couldn't use or see, 12-02. "Each home or place you can enter should have a south ... door ... so its
    // clear how to get inside" - the owner, 12-02)
    if (!b.planN) { if (b.walkIn) continue; const sy = b.ty + b.th;   // (a flat over a shop you walk into: the shop's doorway is the door - re-planning its rows would wall it up)
      if (b.door.ty !== sy || !narrow(b.door.tx, sy) || (m.roadRank && m.roadRank[m.idx(b.door.tx, sy)] === 1)) continue; out.blocked++; }
    else out.planned++;
    const sy = b.ty + b.th, h = m.homes[b.home], p = poiOf.get(b.home);
    if (b.door.ty !== sy || !h) continue;
    // the door's column: where the plan had it if that step is clear - open ground, nothing solid standing on it or just
    // past it (a back lane's dumpster, a lamp, a drum: the plan's own, which the doorsteps pass leaves) - else the nearest
    // clear one along the wall, else the nearest open one
    const cols = [b.door.tx];
    for (let k = 1; k < b.tw; k++) for (const tx of [b.door.tx - k, b.door.tx + k]) if (tx >= b.tx && tx < b.tx + b.tw) cols.push(tx);
    const to = cols.find((tx) => clear(tx, sy)) ?? cols.find((tx) => open(tx, sy));
    if (to === undefined || !reaches(to, sy)) { stuck.push([b, h, p]); continue; }
    // a door straight onto an alley is fine as it stands - no pavement, no lane before it (the owner, 12-02: "its okay if
    // doors come out right into alleyways like they did before ... the doors can come right out to the alley instead of
    // needing a grass or sidewalk buffer"; the rule is for doors onto major streets)
    // (a narrow one: no more than three tiles of asphalt across - Quay Street's back lane is an alley's asphalt but as wide as
    // a street, and its row's doors got a pavement on his 12-01 note, "right on the street instead of having a sidewalk")
    const alleyW = (x, y) => { let n = 0; while (n < 6 && m.inside(x, y + n) && m.tiles[m.idx(x, y + n)] === T.ROAD) n++; return n; };
    const alley = m.roadRank && m.roadRank[m.idx(to, sy)] === 1 && alleyW(to, sy) <= 3;
    if (alley) { if (to === b.door.tx) out.south++; else { seat(b, h, p, to, sy); out.slid++; out.list.push([b.id, 'slid', to, sy]); } out.alley++; continue; }
    // the step out in the road - a back street with no pavement: the building gives its south row to one (KERB3)
    if (m.tiles[m.idx(to, sy)] === T.ROAD && b.th > KERB3.minH) { kerb.push([b, h, p, to]); continue; }
    // the step a narrow gap under the next row's building - the door there but out of sight beneath that building (the
    // owner, 12-02 06:26: "Give those rows a paved lane two or three tiles wide in front of the doors"): re-planned with a lane
    if (narrow(to, sy)) { stuck.push([b, h, p]); out.hid++; continue; }
    if (to === b.door.tx) { out.south++; continue; }
    seat(b, h, p, to, sy);
    out.slid++; out.list.push([b.id, 'slid', to, sy]);
  }
  // ---- a pavement for a door that opened onto a back street's road (the owner, 12-01 19:22: "these buildings entrances
  // are right on the street instead of having a sidewalk between the entrance of the building and the street") - 9
  for (const [b, h, p, to] of kerb) { trim(b, 1, 0, 0); seat(b, h, p, to, b.ty + b.th); out.kerb++; out.list.push([b.id, 'kerb', to, b.ty + b.th]); }
  // ---- the re-plan: a lane behind each stuck home, then a passage where a lane is still shut in
  for (const [b, h, p] of stuck) {
    // (enough that the door has GAP3.min tiles of open ground before the next building - 12-02 - while the building keeps
    // four rows)
    const tx = Math.max(b.tx, Math.min(b.tx + b.tw - 1, b.door.tx)), want = GAP3.min - gapBelow(tx, b.ty + b.th);
    const k = Math.min(b.th - 4, Math.max(b.th >= LANE3.deepFrom ? LANE3.deep : LANE3.shallow, want));
    trim(b, k, 0, 0);
    seat(b, h, p, Math.max(b.tx, Math.min(b.tx + b.tw - 1, b.door.tx)), b.ty + b.th);
  }
  const how = new Map(stuck.map(([b]) => [b.id, 'lane']));
  for (let again = true; again;) {
    again = false;
    for (const [b, h, p] of stuck) {
      if (how.get(b.id) === 'north' || reaches(b.door.tx, b.door.ty)) continue;
      // two columns down one side, from the lane to the street the plan fronted it on: the side that opens a way
      let cut = null;
      if (b.tw - LANE3.pass >= LANE3.minW) for (const west of [b.door.tx >= b.tx + b.tw / 2, b.door.tx < b.tx + b.tw / 2]) {
        const x0 = west ? b.tx : b.tx + b.tw - LANE3.pass, extra = new Set();
        for (let y = b.ty; y < b.ty + b.th; y++) for (let x = x0; x < x0 + LANE3.pass; x++) extra.add(m.idx(x, y));
        const dtx = Math.max(west ? b.tx + LANE3.pass : b.tx, Math.min(west ? b.tx + b.tw - 1 : b.tx + b.tw - 1 - LANE3.pass, b.door.tx));
        if (reaches(dtx, b.door.ty, extra)) { cut = [west, dtx]; break; }
      }
      if (cut) { trim(b, 0, cut[0] ? LANE3.pass : 0, cut[0] ? 0 : LANE3.pass); seat(b, h, p, cut[1], b.ty + b.th); how.set(b.id, 'passage'); again = true; }
      else how.set(b.id, 'north');
    }
    // (a passage cut for one home may open its neighbours' lane: those marked north are tried again)
    if (again) for (const [b] of stuck) if (how.get(b.id) === 'north') how.set(b.id, 'lane');
  }
  for (const [b, h, p] of stuck) {
    const w = how.get(b.id);
    if (w === 'north') { seat(b, h, p, b.door.tx, b.ty - 1); b.back = true; }   // (its lane stays: a yard behind it)
    out[w]++; out.list.push([b.id, w, b.door.tx, b.door.ty]);
  }
  return out;
}
