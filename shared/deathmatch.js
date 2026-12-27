// DEATHMATCH and TEAM DEATHMATCH - quick play's first games for more than two (the owner, 12-23 16:51: "death matches ...
// team death matches"; his go of 23:09; docs/QUICKPLAY-PLAN.md). VR DUEL's rules (shared/vrduel.js) on a bigger floor,
// for up to DM.seats: a laser tag. One simulation for the server, which plays it (server/systems/deathmatch.js, on
// quick play's frame), and the page, which predicts its own steps from it (client/deathmatch.js, loaded with the game).
// Not page start code and in neither hash.
//   The floor is W x H with WALLS (cover: boxes x0, y0, x1, y1 - the same turned half way round, so no end is the better
//   one). Each player is a disc of R: moves at `speed` (the stick, a unit vector at the most), aims where they like,
//   fires a bolt every fireS s. A bolt flies at boltV until a wall, the floor's edge or someone who is not on its side:
//   a tag is a point (to the one who fired, and their team), and the one tagged comes back respawnS s later at the
//   spawn furthest from everyone who is against them, safe for safeS s more - or until they fire.
//   Everyone for themselves: first to `to`. Teams (0 and 1, seats turn about): first team to teamTo; a team's bolts pass
//   its own. At matchS it is whoever is ahead - level, a draw.
//   A match: { t, teams, p: [{ x, y, a, cd, down, safe, score, team, tagged, by }], bolts: [{ x, y, vx, vy, by }], win }
//   (a player's by: the seat that tagged them last, -1 before anyone has - the screen's feed, and a bot's grudge)
//   win: -1 while it goes on; a seat (everyone for themselves) or a team; DRAW at time with the lead shared.
//   stepMatch(M, [inp, ...], dt) with inp { mx, my, aim, fire }.
export const DM = { W: 480, H: 320, R: 7, speed: 95, boltV: 300, fireS: 0.45, respawnS: 1.6, safeS: 1.2, matchS: 150, to: 12, teamTo: 20, seats: 6, bolts: 48 };
export const DRAW = 99;
// half of them, and each again turned half way round (480 - x, 320 - y)
const HALF = [[224, 140, 240, 180], [140, 70, 156, 130], [140, 190, 156, 250], [200, 60, 240, 72], [60, 150, 100, 170], [70, 40, 82, 90], [70, 230, 82, 280]];
export const WALLS = [...HALF, ...HALF.map(([x0, y0, x1, y1]) => [DM.W - x1, DM.H - y1, DM.W - x0, DM.H - y0])];
export const SPAWNS = [{ x: 24, y: 24 }, { x: 456, y: 296 }, { x: 456, y: 24 }, { x: 24, y: 296 }, { x: 240, y: 22 }, { x: 240, y: 298 }, { x: 22, y: 110 }, { x: 458, y: 210 }];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const toMid = (s) => Math.atan2(DM.H / 2 - s.y, DM.W / 2 - s.x);
const fresh = (s, team) => ({ x: s.x, y: s.y, a: toMid(s), cd: 0, down: 0, safe: 0, score: 0, team, tagged: 0, by: -1 });
// n players (2 .. DM.seats); teams: seats turn about, 0 1 0 1
export function newMatch(n, teams = false) {
  const N = clamp(n | 0, 2, DM.seats), M = { t: 0, teams: !!teams, p: [], bolts: [], win: -1 };
  for (let i = 0; i < N; i++) M.p.push(fresh(SPAWNS[i], teams ? i % 2 : i));
  return M;
}
export const against = (M, i, j) => i !== j && M.p[i].team !== M.p[j].team;
// a disc at (x, y) pushed out of the walls and kept on the floor
function settle(q) {
  const R = DM.R;
  for (let n = 0; n < 2; n++) for (const [x0, y0, x1, y1] of WALLS) {
    const cx = clamp(q.x, x0, x1), cy = clamp(q.y, y0, y1), dx = q.x - cx, dy = q.y - cy, d2 = dx * dx + dy * dy;
    if (d2 >= R * R) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (R - d) / d; q.x += dx * k; q.y += dy * k; }
    else { const l = q.x - x0, r = x1 - q.x, u = q.y - y0, w = y1 - q.y, m = Math.min(l, r, u, w); if (m === l) q.x = x0 - R; else if (m === r) q.x = x1 + R; else if (m === u) q.y = y0 - R; else q.y = y1 + R; }
  }
  q.x = clamp(q.x, R, DM.W - R); q.y = clamp(q.y, R, DM.H - R);
}
// one player's step on the floor (the page predicts its own with this)
export function movePlayer(q, mx, my, dt) {
  const l = Math.sqrt(mx * mx + my * my), k = l > 1 ? 1 / l : 1;
  q.x += mx * k * DM.speed * dt; q.y += my * k * DM.speed * dt;
  settle(q);
}
export const inWall = (x, y, pad = 0) => WALLS.some(([x0, y0, x1, y1]) => x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad);
// does the line from a to b pass through the box (the slab test: exact, and a few sums - a bot asks this of every wall
// for everyone it might see, every step)
function segBox(ax, ay, bx, by, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  if (dx === 0) { if (ax < x0 || ax > x1) return false; } else {
    let u = (x0 - ax) / dx, v = (x1 - ax) / dx;
    if (u > v) { const w = u; u = v; v = w; }
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  if (dy === 0) { if (ay < y0 || ay > y1) return false; } else {
    let u = (y0 - ay) / dy, v = (y1 - ay) / dy;
    if (u > v) { const w = u; u = v; v = w; }
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  return true;
}
// is the straight line from a to b clear of the walls - each grown by pad (a bot's eyes, and its way: pad a body's width)
export function clearLine(ax, ay, bx, by, pad = 0) {
  for (const W of WALLS) if (segBox(ax, ay, bx, by, W[0] - pad, W[1] - pad, W[2] + pad, W[3] + pad)) return false;
  return true;
}
// where someone tagged comes back: the spawn furthest from everyone up who is against them (the first of equals)
export function spawnFor(M, i) {
  let best = SPAWNS[i % SPAWNS.length], bd = -1;
  for (const s of SPAWNS) {
    let d = 1e9;
    for (let j = 0; j < M.p.length; j++) { const o = M.p[j]; if (j === i || o.down > 0) continue; const dd = Math.hypot(o.x - s.x, o.y - s.y) * (against(M, i, j) ? 1 : 3); if (dd < d) d = dd; }
    if (d > bd) { bd = d; best = s; }
  }
  return best;
}
// a side's points: a player's own, or their team's
export const sideScore = (M, side) => (M.teams ? M.p.reduce((s, q) => s + (q.team === side ? q.score : 0), 0) : M.p[side].score);
const sides = (M) => (M.teams ? [0, 1] : M.p.map((q, i) => i));
export function stepMatch(M, inp, dt) {
  if (M.win >= 0) return M;
  M.t += dt;
  for (let i = 0; i < M.p.length; i++) {
    const q = M.p[i], I = inp[i] || {};
    if (q.down > 0) {
      q.down -= dt;
      if (q.down <= 0) { const s = spawnFor(M, i); q.x = s.x; q.y = s.y; q.a = toMid(s); q.cd = 0; q.down = 0; q.safe = DM.safeS; }
      continue;
    }
    if (q.safe > 0) q.safe = Math.max(0, q.safe - dt);
    if (q.cd > 0) q.cd = Math.max(0, q.cd - dt);
    if (Number.isFinite(I.aim)) q.a = I.aim;
    movePlayer(q, clamp(+I.mx || 0, -1, 1), clamp(+I.my || 0, -1, 1), dt);
    if (I.fire && q.cd <= 0 && M.bolts.length < DM.bolts) {
      q.cd = DM.fireS; q.safe = 0;
      const c = Math.cos(q.a), s = Math.sin(q.a);
      M.bolts.push({ x: q.x + c * (DM.R + 2), y: q.y + s * (DM.R + 2), vx: c * DM.boltV, vy: s * DM.boltV, by: i });
    }
  }
  const hit2 = (DM.R + 1.5) * (DM.R + 1.5);
  for (let k = M.bolts.length - 1; k >= 0; k--) {
    const b = M.bolts[k], n = Math.max(1, Math.ceil(DM.boltV * dt / 3));
    let gone = false;
    for (let j = 0; j < n && !gone; j++) {
      b.x += b.vx * dt / n; b.y += b.vy * dt / n;
      if (b.x < 0 || b.y < 0 || b.x > DM.W || b.y > DM.H || inWall(b.x, b.y)) { gone = true; break; }
      for (let i = 0; i < M.p.length; i++) {
        const o = M.p[i];
        if (!against(M, b.by, i) || o.down > 0 || o.safe > 0) continue;
        if ((o.x - b.x) * (o.x - b.x) + (o.y - b.y) * (o.y - b.y) > hit2) continue;
        gone = true; o.down = DM.respawnS; o.tagged++; o.by = b.by; M.p[b.by].score++;
        const side = M.teams ? M.p[b.by].team : b.by;
        if (M.win < 0 && sideScore(M, side) >= (M.teams ? DM.teamTo : DM.to)) M.win = side;
        break;
      }
    }
    if (gone) M.bolts.splice(k, 1);
  }
  if (M.win < 0 && M.t >= DM.matchS) {
    const S = sides(M).map((s) => [sideScore(M, s), s]).sort((a, b) => b[0] - a[0]);
    M.win = S.length > 1 && S[0][0] === S[1][0] ? DRAW : S[0][1];
  }
  return M;
}
// the wire: a match as a short list of whole numbers (tenths of a px, thousandths of a radian, hundredths of a second):
// four for the match, PER a player, four a bolt
const PER = 9;
export function pack(M) {
  const o = [Math.round(M.t * 100), M.win, M.teams ? 1 : 0, M.p.length];
  for (const q of M.p) o.push(Math.round(q.x * 10), Math.round(q.y * 10), Math.round(q.a * 1000), Math.round(q.down * 100), Math.round(q.safe * 100), q.score, q.team, q.tagged, q.by);
  for (const b of M.bolts) o.push(Math.round(b.x * 10), Math.round(b.y * 10), Math.round(Math.atan2(b.vy, b.vx) * 1000), b.by);
  return o;
}
export function unpack(o) {
  const M = { t: o[0] / 100, win: o[1], teams: !!o[2], p: [], bolts: [] }, n = o[3];
  for (let i = 0; i < n; i++) { const k = 4 + i * PER; M.p.push({ x: o[k] / 10, y: o[k + 1] / 10, a: o[k + 2] / 1000, cd: 0, down: o[k + 3] / 100, safe: o[k + 4] / 100, score: o[k + 5], team: o[k + 6], tagged: o[k + 7], by: o[k + 8] }); }
  for (let k = 4 + n * PER; k + 3 < o.length; k += 4) { const a = o[k + 2] / 1000; M.bolts.push({ x: o[k] / 10, y: o[k + 1] / 10, vx: Math.cos(a) * DM.boltV, vy: Math.sin(a) * DM.boltV, by: o[k + 3] }); }
  return M;
}
