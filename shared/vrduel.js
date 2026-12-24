// VR DUEL (12-23; DECISIONS "VR in-game: arcade machine duel", 11-03): two players in headsets at an arcade's VR rig, a
// laser duel in a small neon arena - one simulation for the server, which plays it (server/systems/vrduel.js), and
// the page, which predicts its own steps from it (client/vrduel.js). Not page start code and in neither hash.
//   The arena is W x H with WALLS (cover: boxes x0, y0, x1, y1 - the same from either end). Each player is a disc of
//   R: moves at `speed` (the stick, a unit vector at the most), aims where they like, fires a bolt every fireS s. A
//   bolt flies at boltV until a wall, the arena's edge or the other player: a tag is a point, and the one tagged
//   comes back at their own end after respawnS s, safe for safeS s more. First to `to` - or ahead when matchS runs out.
//   A duel: { t, p: [{ x, y, a, cd, down, safe, score }, x2], bolts: [{ x, y, vx, vy, by }], win } - win -1 while it
//   goes on, 2 a draw at time. stepDuel(D, [inp, inp], dt) with inp { mx, my, aim, fire }.
export const DUEL = { W: 320, H: 200, R: 7, speed: 95, boltV: 300, fireS: 0.45, to: 5, respawnS: 1.2, safeS: 1.0, matchS: 180, bolts: 12 };
export const WALLS = [[150, 76, 170, 124], [84, 24, 96, 72], [84, 128, 96, 176], [224, 24, 236, 72], [224, 128, 236, 176], [120, 0, 132, 20], [188, 180, 200, 200], [120, 180, 132, 200], [188, 0, 200, 20]];
export const SPAWN = [{ x: 26, y: 100, a: 0 }, { x: 294, y: 100, a: 3.14159265 }];
const fresh = (i) => ({ x: SPAWN[i].x, y: SPAWN[i].y, a: SPAWN[i].a, cd: 0, down: 0, safe: 0, score: 0 });
export const newDuel = () => ({ t: 0, p: [fresh(0), fresh(1)], bolts: [], win: -1 });
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// a disc at (x, y) pushed out of the walls and kept in the arena
function settle(q) {
  const R = DUEL.R;
  for (let n = 0; n < 2; n++) for (const [x0, y0, x1, y1] of WALLS) {
    const cx = clamp(q.x, x0, x1), cy = clamp(q.y, y0, y1), dx = q.x - cx, dy = q.y - cy, d2 = dx * dx + dy * dy;
    if (d2 >= R * R) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (R - d) / d; q.x += dx * k; q.y += dy * k; }
    else { const l = q.x - x0, r = x1 - q.x, u = q.y - y0, w = y1 - q.y, m = Math.min(l, r, u, w); if (m === l) q.x = x0 - R; else if (m === r) q.x = x1 + R; else if (m === u) q.y = y0 - R; else q.y = y1 + R; }
  }
  q.x = clamp(q.x, R, DUEL.W - R); q.y = clamp(q.y, R, DUEL.H - R);
}
// one player's step on the floor (the page predicts its own with this)
export function movePlayer(q, mx, my, dt) {
  const l = Math.sqrt(mx * mx + my * my), k = l > 1 ? 1 / l : 1;
  q.x += mx * k * DUEL.speed * dt; q.y += my * k * DUEL.speed * dt;
  settle(q);
}
const inWall = (x, y) => WALLS.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
// is the straight line from a to b clear of the walls (the trainer's eyes; the tests)
export function clearLine(ax, ay, bx, by) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 3);
  for (let i = 1; i < n; i++) if (inWall(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false;
  return true;
}
export function stepDuel(D, inp, dt) {
  if (D.win >= 0) return D;
  D.t += dt;
  for (let i = 0; i < 2; i++) {
    const q = D.p[i], I = inp[i] || {};
    if (q.down > 0) { q.down -= dt; if (q.down <= 0) { const s = q.score; Object.assign(q, fresh(i)); q.score = s; q.safe = DUEL.safeS; } continue; }
    if (q.safe > 0) q.safe = Math.max(0, q.safe - dt);
    if (q.cd > 0) q.cd = Math.max(0, q.cd - dt);
    if (Number.isFinite(I.aim)) q.a = I.aim;
    movePlayer(q, clamp(+I.mx || 0, -1, 1), clamp(+I.my || 0, -1, 1), dt);
    if (I.fire && q.cd <= 0 && D.bolts.length < DUEL.bolts) {
      q.cd = DUEL.fireS; q.safe = 0;
      const c = Math.cos(q.a), s = Math.sin(q.a);
      D.bolts.push({ x: q.x + c * (DUEL.R + 2), y: q.y + s * (DUEL.R + 2), vx: c * DUEL.boltV, vy: s * DUEL.boltV, by: i });
    }
  }
  for (let k = D.bolts.length - 1; k >= 0; k--) {
    const b = D.bolts[k], n = Math.max(1, Math.ceil(DUEL.boltV * dt / 3));
    let gone = false;
    for (let j = 0; j < n && !gone; j++) {
      b.x += b.vx * dt / n; b.y += b.vy * dt / n;
      if (b.x < 0 || b.y < 0 || b.x > DUEL.W || b.y > DUEL.H || inWall(b.x, b.y)) { gone = true; break; }
      const o = D.p[b.by ^ 1];
      if (o.down <= 0 && o.safe <= 0 && (o.x - b.x) * (o.x - b.x) + (o.y - b.y) * (o.y - b.y) <= (DUEL.R + 1.5) * (DUEL.R + 1.5)) {
        gone = true; o.down = DUEL.respawnS; D.p[b.by].score++;
        if (D.p[b.by].score >= DUEL.to) D.win = b.by;
      }
    }
    if (gone) D.bolts.splice(k, 1);
  }
  if (D.win < 0 && D.t >= DUEL.matchS) D.win = D.p[0].score === D.p[1].score ? 2 : D.p[0].score > D.p[1].score ? 0 : 1;
  return D;
}
// the wire: a duel as a short list of whole numbers (tenths of a px, thousandths of a radian, hundredths of a second)
export function pack(D) {
  const o = [Math.round(D.t * 100), D.win];
  for (const q of D.p) o.push(Math.round(q.x * 10), Math.round(q.y * 10), Math.round(q.a * 1000), Math.round(q.down * 100), Math.round(q.safe * 100), q.score);
  for (const b of D.bolts) o.push(Math.round(b.x * 10), Math.round(b.y * 10), Math.round(Math.atan2(b.vy, b.vx) * 1000), b.by);
  return o;
}
export function unpack(o) {
  const D = { t: o[0] / 100, win: o[1], p: [], bolts: [] };
  for (let i = 0; i < 2; i++) { const k = 2 + i * 6; D.p.push({ x: o[k] / 10, y: o[k + 1] / 10, a: o[k + 2] / 1000, cd: 0, down: o[k + 3] / 100, safe: o[k + 4] / 100, score: o[k + 5] }); }
  for (let k = 14; k + 3 < o.length; k += 4) { const a = o[k + 2] / 1000; D.bolts.push({ x: o[k] / 10, y: o[k + 1] / 10, vx: Math.cos(a) * DUEL.boltV, vy: Math.sin(a) * DUEL.boltV, by: o[k + 3] }); }
  return D;
}
// the trainer (the machine's own duellist): toward a place to shoot from, a shot when the line is clear - k its aim's
// error in radians, r() a random 0-1
export function trainer(D, me, r, k = 0.22) {
  const q = D.p[me], o = D.p[me ^ 1];
  if (q.down > 0) return { mx: 0, my: 0, aim: q.a, fire: false };
  const see = o.down <= 0 && clearLine(q.x, q.y, o.x, o.y), aim = Math.atan2(o.y - q.y, o.x - q.x);
  const ph = D.t * 0.9 + me * 2, tx = see ? q.x + Math.cos(aim + 1.5708) * 30 * Math.sin(ph) : DUEL.W / 2 + Math.cos(ph) * 70, ty = see ? q.y + Math.sin(aim + 1.5708) * 30 * Math.sin(ph) : DUEL.H / 2 + Math.sin(ph * 1.3) * 70;
  const dx = tx - q.x, dy = ty - q.y, l = Math.hypot(dx, dy) || 1;
  return { mx: dx / l * 0.8, my: dy / l * 0.8, aim: aim + (r() - 0.5) * 2 * k, fire: see && r() < 0.5 };
}
