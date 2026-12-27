// The fencers of quick play's PLASMA DUEL (shared/bladeduel.js) - on the three kinds the police, the gangs and the
// deathmatch's bots fight by (shared/tactics.js kindOf; the owner, 12-23 23:09: "so that the bots we add to the quick
// play games are also dynamic and interesting and fun to play against"):
//   careful - a counter-fighter: keeps out of reach, answers half your strikes with a guard and dashes back out of
//             more, strikes into a recovery or a stagger, and only now and then lunges of its own accord
//   steady  - at the edge of reach: guards some, gets out of the way of some, strikes when you stand open
//   bold    - on top of you: lunges often, strikes whenever you stand open, would sooner dash out than guard, walks
//             round a guard
// Each sees what a player would - where you are and what your blade is doing (drawn back, sweeping, recovering,
// across your front) - but only `react` seconds after it happens, and decides once for each of your strikes what to do
// about it. None of it reads a stick or a button. How good one is is its `ease` (the deathmatch bots' ladder -
// shared/dmbots.js LADDER): above 1 a slower eye, fewer guards and ways out, a wider aim, and less of the attack - it
// waits longer before it goes in and strikes less readily at someone open.
// Pure: the match, the fencer's own memory and a random source in - a stick, an aim, strike / guard / dash out. Played
// on the server only: no page carries this.
import { BD, ST } from './bladeduel.js';
import { kindOf } from './tactics.js';

// react: s between what you do and its answer; keep: the distance it likes (px, centre to centre); press: strikes a
// second it begins while you stand open in its reach; parry / back: of your strikes, the share it guards and the share
// it gets out of the way of - a dash back if it has one, else a step (the rest it takes); idle: s of nothing happening
// before it goes in of its own accord - a lunge from the middle distance if it has its dash; round: does it walk
// round a guard
export const FENCER = {
  careful: { react: 0.135, keep: 62, press: 0.9, parry: 0.5, back: 0.3, idle: [2.0, 3.6], round: false },
  steady: { react: 0.15, keep: 50, press: 1.3, parry: 0.4, back: 0.35, idle: [1.2, 2.4], round: false },
  bold: { react: 0.17, keep: 40, press: 1.7, parry: 0.1, back: 0.5, idle: [0.5, 1.2], round: true },
  lungePx: 34,   // (a lunge is begun from no further than its reach and this)
  err: 0.14, reachPx: BD.R * 2 + BD.reach, calm: [0.15, 0.9], see: [0.5, 1.5],   // (see: an eye is not a clock - each strike is seen react times something in here after it begins)
};
// The fencers' ladder (the deathmatch bots' shape - shared/dmbots.js LADDER, easeOf, levelAfter): one against one, so a
// win and a loss move a player the same step - about half their duels won, whoever they are. Level 6 is the fencer of
// FENCER; a new player starts at 1, against one that sees late and seldom presses.
export const BLADE_LADDER = { start: 1, top: 8, win: 1, loss: 1, ease: [2.0, 1.7, 1.45, 1.3, 1.17, 1.07, 1.0, 0.92, 0.85] };
const HIST = 16;   // (steps of what the other did that it keeps: 0.8 s)
const between = (r, [a, b]) => a + r() * (b - a);
const angTo = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// a fencer's memory: who it is (seed: its kind comes of it, the same every time; ease: how far below the fencer of
// FENCER it plays), and what it has seen
export function newBot(seed, ease = 1) {
  return { kind: kindOf(seed), ease, hist: new Int8Array(HIST), hn: 0, lag: 3, was: ST.free, plan: 0, planFor: -1, strikes: 0, last: ST.free, goAt: -1, going: false, strafe: seed % 2 ? 1 : -1, strafeAt: 0, off: 0, offAt: 0, dodged: false, clashes: 0, calm: 0 };
}
const PLAN = { none: 0, guard: 1, back: 2 };

// what seat `me` does this step: { mx, my, aim, fire, guard, dash }. B: its memory; r(): a random 0-1; dt: the step
export function botInput(M, me, B, r, dt) {
  const q = M.p[me], o = M.p[me ^ 1], S = FENCER[B.kind], E = B.ease || 1, t = M.t;
  const out = { mx: 0, my: 0, aim: q.a, fire: false, guard: false, dash: false };
  if (M.rest > 0 || M.win >= 0) { B.hn = 0; B.plan = 0; B.going = false; B.goAt = -1; B.clashes = M.n.clash; return out; }
  // the blades met: a breath before it tries anything - each its own length, or two of them would clash for ever
  if (M.n.clash !== B.clashes) { B.clashes = M.n.clash; B.calm = t + BD.clashS + between(r, FENCER.calm); B.going = false; B.goAt = B.calm + between(r, S.idle) * 0.5; }
  // what it sees of the other: their state `react` ago
  B.hist[B.hn % HIST] = o.st; B.hn++;
  if (o.st === ST.wind && B.was !== ST.wind) B.lag = Math.min(HIST - 1, Math.max(0, Math.round(S.react * E * between(r, FENCER.see) / dt)));   // (how soon this strike is seen)
  B.was = o.st;
  const lag = B.lag, seen = B.hn > lag ? B.hist[(B.hn - 1 - lag) % HIST] : ST.free;
  if (seen === ST.wind && B.last !== ST.wind) B.strikes++;   // (a new strike of theirs: one decision about it)
  B.last = seen;
  const dx = o.x - q.x, dy = o.y - q.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  if (t >= B.offAt) { B.off = (r() * 2 - 1) * FENCER.err * E; B.offAt = t + 0.35 + r() * 0.3; }
  out.aim = Math.atan2(dy, dx) + B.off;
  if (t >= B.strafeAt) { B.strafe = r() < 0.5 ? 1 : -1; B.strafeAt = t + 0.6 + r() * 0.9; }
  const sx = -uy * B.strafe, sy = ux * B.strafe;
  if (B.goAt < 0) B.goAt = t + between(r, S.idle) * E;
  const reach = FENCER.reachPx, threat = (seen === ST.wind || seen === ST.swing) && d < reach + 26;
  if (threat) {
    // their blade is coming: decided once a strike - guard it, step back from it, or trade
    if (B.planFor !== B.strikes) {
      B.planFor = B.strikes;
      const k = r();
      B.plan = k < S.parry ? PLAN.guard : k < S.parry + S.back ? PLAN.back : PLAN.none;   // (whether it is in time is its eye's affair: the ease)
      B.dodged = false;
    }
    if (B.plan === PLAN.guard) out.guard = true;
    else if (B.plan === PLAN.back) { out.mx = -ux; out.my = -uy; if (!B.dodged && q.dashRest <= 0) { out.dash = true; B.dodged = true; } }   // (out of its reach: the dash if it is there to be used)
    B.going = false;
    return out;
  }
  B.plan = 0;
  // they are open - recovering from a swing, or staggered: in, and strike (not after a clash: it is recovering too)
  if ((seen === ST.recover && t >= B.calm) || seen === ST.stagger) {
    out.mx = ux; out.my = uy;
    if (d < reach + 4) out.fire = true;
    else if (d < reach + FENCER.lungePx && q.dashRest <= 0) { out.dash = true; out.fire = true; }   // (the lunge)
    B.goAt = t + between(r, S.idle) * E;
    return out;
  }
  // their guard is up: not into it - round it (the bold), or wait it out at the edge of reach
  if (seen === ST.guard) {
    const side = Math.abs(angTo(Math.atan2(-dy, -dx), o.a));
    if (S.round) {
      out.mx = sx * 0.9 + ux * (d > reach ? 0.5 : -0.1); out.my = sy * 0.9 + uy * (d > reach ? 0.5 : -0.1);
      if (side > BD.guardArc / 2 + 0.1 && d < reach + 5) out.fire = true;
    } else { const f = d > reach + 10 ? 0.6 : d < reach + 2 ? -0.6 : 0; out.mx = ux * f + sx * 0.5; out.my = uy * f + sy * 0.5; }
    return out;
  }
  // nothing doing: its distance, a little to the side - and, in reach with them open, a strike now and then; after long
  // enough of nothing, in it goes
  if (!B.going && t >= B.goAt) B.going = true;
  const keep = B.going ? reach - 4 : S.keep, f = d > keep + 5 ? 1 : d < keep - 5 ? -0.8 : 0;
  out.mx = ux * f + sx * (B.going ? 0.25 : 0.6); out.my = uy * f + sy * (B.going ? 0.25 : 0.6);
  if (t < B.calm) { const g = d < S.keep + 8 ? -0.7 : 0; out.mx = ux * g + sx * 0.6; out.my = uy * g + sy * 0.6; }   // (after a clash: off, and round)
  else if (d < reach + 2 && (B.going || r() < S.press / E * dt)) { out.fire = true; out.mx = ux; out.my = uy; B.going = false; B.goAt = t + between(r, S.idle) * E; }   // (in reach: a strike, stepping in with it)
  else if (B.going && d < reach + FENCER.lungePx && q.dashRest <= 0) { out.dash = true; out.fire = true; out.mx = ux; out.my = uy; B.going = false; B.goAt = t + between(r, S.idle) * E; }   // (from the middle distance: the lunge)
  const l = Math.hypot(out.mx, out.my);
  if (l > 1) { out.mx /= l; out.my /= l; }
  return out;
}
