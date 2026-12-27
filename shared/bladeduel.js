// PLASMA DUEL - quick play's blade duel (the owner, 12-23 23:09: "add lightsaber duels to it as well"; the game's own
// plasma blade, in each player's colour - docs/QUICKPLAY-PLAN.md). Two on a small open floor, blade against blade;
// first to BD.to touches. One simulation for the server, which plays it (server/systems/deathmatch.js hosts it beside
// the deathmatch), and the page, which predicts its own steps from it (client/bladeduel.js, loaded with the game).
// Not page start code and in neither hash.
//   Each fighter is a disc of R facing where they aim, moving at `speed` - slower while guarding or in a swing.
//   STRIKE  a wind-up (windS: the blade drawn back, there to be seen), then the blade sweeps the arc in front of them
//           (reach from the body's edge, arc wide) for swingS, then a recovery (recoverS). Committed from the wind-up:
//           no guard, no second strike, no dash until it is over; the facing is fixed while the blade sweeps.
//   GUARD   held, the blade across the front: a strike that comes from inside guardArc is stopped. It holds guardS at
//           the most and then must rest guardRestS - a guard can be waited out, or walked round.
//           A strike stopped within parryS of the guard going up is a PARRY: the striker is staggered (staggerS: no
//           strike, no guard, no dash, slow) and the guard is free at once - the opening for a riposte.
//           A later BLOCK only stops it: both are pushed apart, the striker recovers as after any swing, and the guard
//           is worn a little (blockWearS off what it has left).
//   DASH    a burst along the stick (or the facing with the stick at rest), dashS long at dashV, again after dashRestS:
//           the way out of a blade's reach, and the way in - a strike begun with the dash or in it is a LUNGE, the
//           blade drawn back while the burst carries you. No guard in a dash.
//   CLASH   blade against blade: a sweep that lands on someone whose own blade is already coming at the striker -
//           sweeping, or within meetS of its sweep - with the striker inside its arc and reach, meets it: neither is
//           touched - sparks, both thrown back clashPx and recovering clashS. So two who go at each other at the same
//           moment clash; a strike begun later than that is too late to save you.
//   A TOUCH a sweep that reaches the other's body unguarded: a point. Play stops restS - then both are back at their
//           ends, everything rested. First to `to`; at matchS whoever is ahead - level, a draw.
//   A match: { t, teams: false, p: [{ x, y, a, st, ts, score, team, tagged, by, guardAt, guardT, guardRest, dashRest,
//              dashT, dvx, dvy, done, want, dashHeld, safe, down }], rest, win, n: { clash, parry, block, touch }, last }
//   st: ST.free .. ST.dash; ts: s left of it. n: how many of each so far (the screen's sparks and sounds), last: who
//   touched last. win: -1 while it goes on; a seat; DRAW at time, level. stepMatch(M, [inp, inp], dt) with inp
//   { mx, my, aim, fire, guard, dash } - fire is the strike.
export const BD = {
  W: 300, H: 190, R: 7, speed: 92,
  reach: 26, arc: 1.9, windS: 0.2, swingS: 0.1, recoverS: 0.32,
  guardArc: 2.2, guardS: 0.8, guardRestS: 0.55, parryS: 0.16, staggerS: 0.7, blockWearS: 0.2, blockPx: 10,
  clashS: 0.3, clashPx: 16, meetS: 0.1,
  dashV: 250, dashS: 0.16, dashRestS: 1.1,
  restS: 1.3, to: 5, matchS: 120, seats: 2,
  slow: [1, 0.55, 0.3, 0.6, 0.45, 0.35, 0],   // (the stick's worth in each state, ST's order; a dash moves by itself)
};
export const DRAW = 99;
export const ST = { free: 0, wind: 1, swing: 2, recover: 3, guard: 4, stagger: 5, dash: 6 };
export const ENDS = [{ x: 62, y: BD.H / 2, a: 0 }, { x: BD.W - 62, y: BD.H / 2, a: Math.PI }];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fresh = (i) => ({ x: ENDS[i].x, y: ENDS[i].y, a: i ? Math.PI : 0, st: ST.free, ts: 0, score: 0, team: i, tagged: 0, by: -1, guardAt: -9, guardT: 0, guardRest: 0, dashRest: 0, dashT: 0, dvx: 0, dvy: 0, done: false, want: 0, dashHeld: false, safe: 0, down: 0 });
export function newMatch() {
  return { t: 0, teams: false, p: [fresh(0), fresh(1)], rest: 0, win: -1, n: { clash: 0, parry: 0, block: 0, touch: 0 }, last: -1 };
}
const settle = (q) => { q.x = clamp(q.x, BD.R, BD.W - BD.R); q.y = clamp(q.y, BD.R, BD.H - BD.R); };
// the two of them never stand in one place: pushed apart along the line between them
function apart(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy), min = BD.R * 2;
  if (d >= min) return;
  const ux = d > 1e-6 ? dx / d : 1, uy = d > 1e-6 ? dy / d : 0, k = (min - d) / 2;
  a.x -= ux * k; a.y -= uy * k; b.x += ux * k; b.y += uy * k;
  settle(a); settle(b);
}
// one fighter's step on the floor (the page predicts its own walking with this): the stick at its worth in their
// state - or, while a dash's burst lasts, the burst
export function movePlayer(q, mx, my, dt) {
  if (q.dashT > 0) { const k = Math.min(dt, q.dashT); q.x += q.dvx * k; q.y += q.dvy * k; q.dashT -= k; if (q.dashT < 1e-9) q.dashT = 0; settle(q); return; }
  const l = Math.sqrt(mx * mx + my * my), k = (l > 1 ? 1 / l : 1) * BD.speed * BD.slow[q.st] * dt;
  q.x += mx * k; q.y += my * k;
  settle(q);
}
const angTo = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d < 0 ? -d : d; };
// is b's body inside a's sweep: within the blade's reach of a's edge, and inside the arc a faces
export function inSweep(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy);
  if (d > BD.R + BD.reach + BD.R) return false;
  return d < 1e-6 || angTo(Math.atan2(dy, dx), a.a) <= BD.arc / 2;
}
// does g's guard face a: a inside the arc g faces
export const guards = (g, a) => g.st === ST.guard && angTo(Math.atan2(a.y - g.y, a.x - g.x), g.a) <= BD.guardArc / 2;
// is o's own blade on its way at s: drawn back or sweeping, with s where it will pass
export const meets = (o, s) => ((o.st === ST.wind && o.ts <= BD.meetS + 1e-9) || (o.st === ST.swing && !o.done)) && inSweep(o, s);
const push = (a, b, px) => {   // (both thrown px back from each other)
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
  a.x -= dx / d * px; a.y -= dy / d * px; b.x += dx / d * px; b.y += dy / d * px;
  settle(a); settle(b);
};
const toEnds = (M) => M.p.forEach((q, i) => Object.assign(q, { x: ENDS[i].x, y: ENDS[i].y, a: ENDS[i].a, st: ST.free, ts: 0, guardRest: 0, dashRest: 0, dashT: 0, guardT: 0, done: false, want: 0, dashHeld: false }));
// is a fighter free to begin something
export const ready = (q) => q.st === ST.free;

export function stepMatch(M, inp, dt) {
  if (M.win >= 0) return M;
  M.t += dt;
  if (M.rest > 0) {   // (after a touch: a breath, then both at their ends)
    M.rest -= dt;
    if (M.rest <= 0) { M.rest = 0; toEnds(M); }
    return M;
  }
  for (let i = 0; i < 2; i++) {
    const q = M.p[i], I = inp[i] || {};
    if (q.guardRest > 0) q.guardRest = Math.max(0, q.guardRest - dt);
    if (q.dashRest > 0) q.dashRest = Math.max(0, q.dashRest - dt);
    if (q.want > 0) q.want = Math.max(0, q.want - dt);
    // the state's own clock
    if (q.st !== ST.free && q.st !== ST.guard) {
      q.ts -= dt;
      if (q.ts <= 1e-9) {
        if (q.st === ST.wind) { q.st = ST.swing; q.ts = BD.swingS; q.done = false; }
        else if (q.st === ST.swing) { q.st = ST.recover; q.ts = BD.recoverS; }
        else { q.st = ST.free; q.ts = 0; }
      }
    }
    if (q.st === ST.guard) {
      q.guardT += dt;
      if (!I.guard || q.guardT >= BD.guardS) { q.st = ST.free; q.guardRest = BD.guardRestS; q.guardT = 0; }
    }
    if (I.fire && q.st !== ST.free && q.st !== ST.dash) q.want = 0.15;   // (asked for in the middle of something: it begins when that is over, if soon)
    const dashNow = !!I.dash && !q.dashHeld;
    q.dashHeld = !!I.dash;
    if (q.st === ST.free && dashNow && q.dashRest <= 0) {
      const mx = +I.mx || 0, my = +I.my || 0, l = Math.sqrt(mx * mx + my * my), ax = Number.isFinite(I.aim) ? I.aim : q.a;
      const ux = l > 0.2 ? mx / l : Math.cos(ax), uy = l > 0.2 ? my / l : Math.sin(ax);
      q.st = ST.dash; q.ts = BD.dashS; q.dashT = BD.dashS; q.dvx = ux * BD.dashV; q.dvy = uy * BD.dashV; q.dashRest = BD.dashRestS;
    }
    if ((q.st === ST.free || q.st === ST.dash) && (I.fire || q.want > 0)) { q.st = ST.wind; q.ts = BD.windS; q.want = 0; }   // (in a dash: the lunge)
    else if (q.st === ST.free && I.guard && q.guardRest <= 0) { q.st = ST.guard; q.guardAt = M.t; q.guardT = 0; }
    if (Number.isFinite(I.aim) && q.st !== ST.swing && q.st !== ST.recover) q.a = I.aim;   // (the sweep is where it was aimed)
    movePlayer(q, clamp(+I.mx || 0, -1, 1), clamp(+I.my || 0, -1, 1), dt);
  }
  const a = M.p[0], b = M.p[1];
  apart(a, b);
  // the blades
  const ha = a.st === ST.swing && !a.done && inSweep(a, b), hb = b.st === ST.swing && !b.done && inSweep(b, a);
  if ((ha && meets(b, a)) || (hb && meets(a, b))) {
    M.n.clash++;
    for (const q of M.p) { q.done = true; q.st = ST.recover; q.ts = BD.clashS; q.want = 0; }
    push(a, b, BD.clashPx);
  } else if (ha || hb) {
    const i = ha ? 0 : 1, s = M.p[i], o = M.p[i ^ 1];
    s.done = true;
    if (guards(o, s)) {
      if (M.t - o.guardAt <= BD.parryS + 1e-9) { M.n.parry++; s.st = ST.stagger; s.ts = BD.staggerS; o.st = ST.free; o.ts = 0; o.guardT = 0; o.guardRest = 0; }
      else { M.n.block++; s.st = ST.recover; s.ts = BD.recoverS; o.guardT += BD.blockWearS; push(s, o, BD.blockPx); }
    } else {
      M.n.touch++; M.last = i;
      s.score++; o.tagged++; o.by = i;
      M.rest = BD.restS;
      if (s.score >= BD.to) M.win = i;
    }
  }
  if (M.win < 0 && M.t >= BD.matchS) M.win = a.score === b.score ? DRAW : a.score > b.score ? 0 : 1;
  return M;
}
// a side's points (the host's word for it: the deathmatch's has teams)
export const sideScore = (M, side) => M.p[side].score;

// the wire: whole numbers - eight for the match, PER a fighter (tenths of a px, thousandths of a radian, hundredths
// of a second)
const PER = 11;
export function pack(M) {
  const o = [Math.round(M.t * 100), M.win, Math.round(M.rest * 100), M.last, M.n.clash, M.n.parry, M.n.block, M.n.touch];
  for (const q of M.p) o.push(Math.round(q.x * 10), Math.round(q.y * 10), Math.round(q.a * 1000), q.st, Math.round(q.ts * 100), q.score, Math.round(q.guardT * 100), Math.round(q.guardRest * 100), Math.round(q.dashRest * 100), q.tagged, Math.round(q.dashT * 100));
  return o;
}
export function unpack(o) {
  const M = { t: o[0] / 100, teams: false, win: o[1], rest: o[2] / 100, last: o[3], n: { clash: o[4], parry: o[5], block: o[6], touch: o[7] }, p: [] };
  for (let i = 0; i < 2; i++) {
    const k = 8 + i * PER;
    M.p.push({ x: o[k] / 10, y: o[k + 1] / 10, a: o[k + 2] / 1000, st: o[k + 3], ts: o[k + 4] / 100, score: o[k + 5], guardT: o[k + 6] / 100, guardRest: o[k + 7] / 100, dashRest: o[k + 8] / 100, tagged: o[k + 9], dashT: o[k + 10] / 100, team: i, by: -1, guardAt: -9, dvx: 0, dvy: 0, done: false, want: 0, dashHeld: false, safe: 0, down: 0 });
  }
  return M;
}
