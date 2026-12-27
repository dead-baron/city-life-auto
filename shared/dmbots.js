// The bots of quick play's deathmatch (shared/deathmatch.js) - on the three kinds the police and the gangs fight by
// (shared/tactics.js kindOf; the owner, 12-23 23:09: "so that the bots we add to the quick play games are also dynamic
// and interesting and fun to play against"):
//   careful - fights from cover: a place by a wall out of your sight, a step out to fire, and back; gives ground when
//             rushed
//   steady  - keeps a middling distance and moves side to side as it fires
//   bold    - comes straight for you and circles close in; never backs off
// Each sees what a player would (a line clear of the walls), needs a moment before its first shot, leads a moving
// target and misses by its own error, turns its aim no faster than a hand does, and side-steps a bolt coming at it -
// some more readily than others. None of it reads what a player is about to do: only where they are and were.
// Who it goes for, of those in its sight: the nearest - but it holds a grudge a while against whoever tagged it last
// (a bold one most, a careful one hardly), whoever leads draws a little more of everyone's fire, and someone just
// back and still safe is left for last (a bolt would pass them).
// How good they are is a ladder (LADDER, easeOf): a bot of level 6 is the bot described by BOT; below it the same bot
// with a slower hand and a wider miss, that side-steps less (its `ease`: react and err times it, dodge divided by it).
// A player's level goes up a step with a win and down half a step with a loss, so that against bots a person wins
// about one match of six-for-themselves in three, whoever they are - measured with stand-ins for a new, a fair and a
// good player (DEVLOG 12-24): at one fixed level the new one won 1 in 100 and the good one 3 in 10.
// Pure: the match, the bot's own memory and a random source in - a stick, an aim and a trigger out. Played on the
// server only (server/systems/deathmatch.js): no page carries this.
import { DM, WALLS, SPAWNS, inWall, clearLine, against } from './deathmatch.js';
import { kindOf } from './tactics.js';

// react: s of seeing someone before the first shot; err: the aim's error (radians, either way); turn: radians a second;
// dodge: the share of bolts coming at it that it side-steps; lead: how much of the target's motion it allows for;
// near / far: the distance it likes to fight at (px); grudge: how much nearer than they are the one who tagged it last
// counts, for grudgeS after it is back (1: no grudge)
// hunt: the same for whoever leads (everyone for themselves, from huntFrom tags); safePx: someone still safe counts
// this much further off
export const BOT = {
  careful: { react: 0.34, err: 0.065, turn: 7, dodge: 0.75, lead: 0.9, near: 130, far: 200, grudge: 0.9 },
  steady: { react: 0.28, err: 0.09, turn: 8, dodge: 0.45, lead: 0.8, near: 100, far: 150, grudge: 0.65 },
  bold: { react: 0.2, err: 0.085, turn: 9.5, dodge: 0.45, lead: 0.75, near: 36, far: 72, grudge: 0.45 },
  memS: 3, repathS: 0.4, duckS: [0.5, 0.9], peekS: [1.0, 1.7], strafeS: [0.7, 1.5], rushPx: 78, pad: DM.R + 2,
  grudgeS: 9, hunt: 0.85, huntFrom: 4, safePx: 400,
};
// the ladder: a level 0 .. top (halves too); start: a new player's; win / loss: what a result moves it by; ease: the
// bots' ease at each whole level (between two: in proportion)
export const LADDER = { start: 1, top: 8, win: 1, loss: 0.5, ease: [2.4, 2.0, 1.7, 1.45, 1.25, 1.1, 1.0, 0.9, 0.82] };
// (L: the ladder - this one, or another game's of the same shape: the blade duel's, shared/bladebots.js)
export function easeOf(lv, L = LADDER) {
  const v = Math.max(0, Math.min(L.top, Number.isFinite(lv) ? lv : L.start)), i = Math.min(L.top - 1, Math.floor(v));
  return L.ease[i] + (L.ease[i + 1] - L.ease[i]) * (v - i);
}
// a level after a result (won: true / false; null: a draw - as it was)
export const levelAfter = (lv, won, L = LADDER) => Math.max(0, Math.min(L.top, (Number.isFinite(lv) ? lv : L.start) + (won === null ? 0 : won ? L.win : -L.loss)));
const CELL = 16, COLS = Math.ceil(DM.W / CELL), ROWS = Math.ceil(DM.H / CELL);
let BLOCKED = null, HIDES = null;
// the floor as cells a disc can stand in, and the places beside the walls to hide at
function lay() {
  BLOCKED = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const x = c * CELL + CELL / 2, y = r * CELL + CELL / 2; if (inWall(x, y, BOT.pad) || x < DM.R || y < DM.R || x > DM.W - DM.R || y > DM.H - DM.R) BLOCKED[r * COLS + c] = 1; }
  HIDES = [];
  const g = DM.R + 5, ok = (x, y) => x > g && y > g && x < DM.W - g && y < DM.H - g && !inWall(x, y, DM.R + 1);
  for (const [x0, y0, x1, y1] of WALLS) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (const [x, y] of [[x0 - g, cy], [x1 + g, cy], [cx, y0 - g], [cx, y1 + g], [x0 - g, y0 + 6], [x0 - g, y1 - 6], [x1 + g, y0 + 6], [x1 + g, y1 - 6], [x0 + 6, y0 - g], [x1 - 6, y0 - g], [x0 + 6, y1 + g], [x1 - 6, y1 + g]]) if (ok(x, y)) HIDES.push({ x, y });
  }
}
const cellOf = (x, y) => Math.min(ROWS - 1, Math.max(0, Math.floor(y / CELL))) * COLS + Math.min(COLS - 1, Math.max(0, Math.floor(x / CELL)));
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const prev = new Int16Array(COLS * ROWS), queue = new Int16Array(COLS * ROWS);
// the way from (ax, ay) to (bx, by) over the cells: the points to walk through, or null
export function wayTo(ax, ay, bx, by) {
  if (!BLOCKED) lay();
  let s = cellOf(ax, ay), g = cellOf(bx, by);
  const free = (cell) => { if (!BLOCKED[cell]) return cell; const c0 = cell % COLS, r0 = (cell - c0) / COLS; for (let d = 1; d < 4; d++) for (const [dc, dr] of N8) { const c = c0 + dc * d, r = r0 + dr * d; if (c >= 0 && r >= 0 && c < COLS && r < ROWS && !BLOCKED[r * COLS + c]) return r * COLS + c; } return -1; };
  s = free(s); g = free(g);
  if (s < 0 || g < 0) return null;
  prev.fill(-1); prev[s] = s;
  let h = 0, t = 0;
  queue[t++] = s;
  while (h < t && prev[g] < 0) {
    const cell = queue[h++], c0 = cell % COLS, r0 = (cell - c0) / COLS;
    for (const [dc, dr] of N8) {
      const c = c0 + dc, r = r0 + dr;
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
      const n = r * COLS + c;
      if (prev[n] >= 0 || BLOCKED[n] || (dc && dr && (BLOCKED[r0 * COLS + c] || BLOCKED[r * COLS + c0]))) continue;   // (no cutting a corner)
      prev[n] = cell; queue[t++] = n;
    }
  }
  if (prev[g] < 0) return null;
  const out = [];
  for (let cell = g; cell !== s; cell = prev[cell]) out.push({ x: (cell % COLS) * CELL + CELL / 2, y: Math.floor(cell / COLS) * CELL + CELL / 2 });
  return out.reverse();
}
const turnTo = (a, b, most) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + (d > most ? most : d < -most ? -most : d); };
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
const between = (r, [a, b]) => a + r() * (b - a);

// a bot's memory: who it is (seed: any whole number - its kind comes of it, the same every time; ease: how far below
// the bot of BOT it plays - easeOf), and what it knows
export function newBot(seed, ease = 1) {
  const kind = kindOf(seed);
  return { kind, ease, tgt: -1, seenAt: -9, sawAt: -9, lx: 0, ly: 0, tvx: 0, tvy: 0, px: 0, py: 0, pt: -1, aim: null, off: 0, offAt: 0, strafe: seed % 2 ? 1 : -1, strafeAt: 0, way: null, wayAt: -9, wgx: 0, wgy: 0, cover: null, coverAt: -9, phase: 0, phaseAt: 0, dodge: 0, dodgeX: 0, dodgeY: 0, seenBolts: new WeakSet(), roamX: DM.W / 2, roamY: DM.H / 2, roamAt: -9, grudge: -1, grudgeTo: -9 };
}
// steer for (gx, gy): straight if the way is clear, else along the cells (asked again every repathS)
function steer(B, q, gx, gy, t, k = 1) {
  const dx = gx - q.x, dy = gy - q.y, d = Math.hypot(dx, dy);
  if (d < 3) return [0, 0];
  if (clearLine(q.x, q.y, gx, gy, BOT.pad)) { B.way = null; return [dx / d * k, dy / d * k]; }
  if (!B.way || t - B.wayAt > BOT.repathS || Math.hypot(B.wgx - gx, B.wgy - gy) > 24) { B.way = wayTo(q.x, q.y, gx, gy); B.wayAt = t; B.wgx = gx; B.wgy = gy; }
  const W = B.way;
  if (!W || !W.length) return [dx / d * k, dy / d * k];
  // the furthest point of the way that can be walked straight at
  let to = W[0];
  for (let i = Math.min(W.length - 1, 7); i > 0; i--) if (clearLine(q.x, q.y, W[i].x, W[i].y, BOT.pad)) { to = W[i]; break; }
  if (Math.hypot(to.x - q.x, to.y - q.y) < 5 && W.length > 1) { W.shift(); to = W[0]; }
  const ex = to.x - q.x, ey = to.y - q.y, e = Math.hypot(ex, ey) || 1;
  return [ex / e * k, ey / e * k];
}
// a place out of the target's sight to fight from, near enough, and the step out of it from which they can be seen
const cand = [];
function pickCover(q, o) {
  if (!HIDES) lay();
  cand.length = 0;
  for (const h of HIDES) {
    const dt = Math.hypot(h.x - o.x, h.y - o.y);
    if (dt < 70 || clearLine(h.x, h.y, o.x, o.y)) continue;   // (too near them, or they can see it: no cover)
    cand.push([Math.hypot(h.x - q.x, h.y - q.y) + Math.abs(dt - 165) * 0.6, h]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < cand.length && i < 6; i++) {   // (the best few: the first with a step out that sees them)
    const h = cand[i][1];
    for (const rr of [18, 30]) for (let k = 0; k < 8; k++) {
      const dg = N8[k][0] && N8[k][1] ? 0.7 : 1, x = h.x + N8[k][0] * rr * dg, y = h.y + N8[k][1] * rr * dg;
      if (x < DM.R || y < DM.R || x > DM.W - DM.R || y > DM.H - DM.R || inWall(x, y, DM.R + 1) || !clearLine(x, y, o.x, o.y) || !clearLine(h.x, h.y, x, y, DM.R)) continue;
      return { hx: h.x, hy: h.y, px: x, py: y };
    }
  }
  return null;
}

// what seat `me` does this step: { mx, my, aim, fire }. B: its memory (newBot); r(): a random 0-1; dt: the step
export function botInput(M, me, B, r, dt) {
  const q = M.p[me], S = BOT[B.kind], t = M.t, E = B.ease || 1;
  if (q.down > 0) { B.tgt = -1; B.cover = null; B.way = null; B.aim = null; B.grudge = q.by; B.grudgeTo = t + q.down + BOT.grudgeS; return { mx: 0, my: 0, aim: q.a, fire: false }; }
  if (B.aim === null) B.aim = q.a;
  // who it goes for, of those it can see: the nearest - the one it has a grudge against and whoever leads counting as
  // nearer than they are, someone still safe as further; one seen a moment ago is still known of
  let tgt = -1, td = 1e9, tw = 1e9, top = -1;
  if (!M.teams) { let best = BOT.huntFrom - 1; for (let j = 0; j < M.p.length; j++) if (M.p[j].score > best) { best = M.p[j].score; top = j; } }
  for (let j = 0; j < M.p.length; j++) {
    const o = M.p[j];
    if (!against(M, me, j) || o.down > 0) continue;
    const d = Math.hypot(o.x - q.x, o.y - q.y);
    let w = d;
    if (j === B.grudge && t < B.grudgeTo) w *= S.grudge;
    if (j === top) w *= BOT.hunt;
    if (j === B.tgt) w *= 0.9;   // (the one it is on already: no turning from one to another and back between two as near)
    if (o.safe > 0.25) w += BOT.safePx;
    if (w < tw && clearLine(q.x, q.y, o.x, o.y)) { tw = w; td = d; tgt = j; }
  }
  if (tgt >= 0) {
    const o = M.p[tgt];
    if (B.tgt !== tgt || t - B.sawAt > 0.25) { B.seenAt = t; B.tvx = 0; B.tvy = 0; B.pt = -1; }   // (someone new, or back in sight: the moment to react starts)
    if (B.pt >= 0 && t > B.pt) { const k = Math.min(1, (t - B.pt) * 6); B.tvx += ((o.x - B.px) / (t - B.pt) - B.tvx) * k; B.tvy += ((o.y - B.py) / (t - B.pt) - B.tvy) * k; }
    B.px = o.x; B.py = o.y; B.pt = t;
    B.tgt = tgt; B.sawAt = t; B.lx = o.x; B.ly = o.y;
  } else if (B.tgt >= 0 && (t - B.sawAt > BOT.memS || M.p[B.tgt].down > 0)) { B.tgt = -1; B.cover = null; }
  const see = tgt >= 0, o = see ? M.p[tgt] : null, know = B.tgt >= 0, ox = see ? o.x : B.lx, oy = see ? o.y : B.ly;
  // ---- the feet --------------------------------------------------------------------------------------------------------
  let mx = 0, my = 0;
  const d = know ? Math.hypot(ox - q.x, oy - q.y) || 1 : 0, ux = know ? (ox - q.x) / d : 0, uy = know ? (oy - q.y) / d : 0;
  if (see && t >= B.strafeAt) { B.strafe = r() < 0.5 ? 1 : -1; B.strafeAt = t + between(r, BOT.strafeS); }
  const sx = -uy * B.strafe, sy = ux * B.strafe;
  if (know && B.kind === 'careful') {
    // rushed: back off, still firing; else from cover - at the hiding place a moment, a step out to fire, and back -
    // while they are in sight or were a moment ago
    if (see && d < BOT.rushPx) { B.cover = null; mx = -ux * 0.9 + sx * 0.4; my = -uy * 0.9 + sy * 0.4; }
    else {
      const C0 = B.cover, shown = !!C0 && clearLine(C0.hx, C0.hy, ox, oy);
      if (!C0 || (shown && t - B.coverAt > 0.5) || t - B.coverAt > 6) { B.cover = pickCover(q, { x: ox, y: oy }); B.coverAt = t; B.phase = 0; B.phaseAt = t + between(r, BOT.duckS); }
      const C = B.cover;
      if (C) {
        if (t >= B.phaseAt) { B.phase ^= 1; B.phaseAt = t + between(r, B.phase ? BOT.peekS : BOT.duckS); }
        [mx, my] = B.phase ? steer(B, q, C.px, C.py, t) : steer(B, q, C.hx, C.hy, t);
      } else if (see) { const f = d > S.far ? 0.7 : d < S.near ? -0.7 : 0; mx = ux * f + sx * 0.8; my = uy * f + sy * 0.8; }   // (nowhere to hide from them: at a distance, side to side)
      else [mx, my] = steer(B, q, ox, oy, t, 0.8);
    }
  } else if (see) {
    // (steady: a middling distance, side to side; bold: straight in, and round them close to)
    const f = d > S.far ? 1 : d < S.near ? -0.6 : 0, side = B.kind === 'bold' ? (d < S.far ? 1 : 0.6) : 0.85;   // (a bold one weaves on its way in)
    mx = ux * f + sx * side; my = uy * f + sy * side;
  } else if (know) [mx, my] = steer(B, q, ox, oy, t, B.kind === 'bold' ? 1 : 0.85);   // (lost sight of them: after where they were)
  else {
    // nobody about: across the floor, from one place to another
    if (t >= B.roamAt || Math.hypot(B.roamX - q.x, B.roamY - q.y) < 20) { const sp = SPAWNS[Math.floor(r() * SPAWNS.length)]; B.roamX = (sp.x + DM.W / 2) / 2 + (r() - 0.5) * 80; B.roamY = (sp.y + DM.H / 2) / 2 + (r() - 0.5) * 60; B.roamAt = t + 4 + r() * 3; }
    [mx, my] = steer(B, q, B.roamX, B.roamY, t, 0.85);
  }
  // a bolt coming at it: a step out of its way - if this one is seen in time (each bolt: one roll)
  if (t >= B.dodge) for (const b of M.bolts) {
    if (!against(M, me, b.by) || B.seenBolts.has(b)) continue;
    const rx = q.x - b.x, ry = q.y - b.y, tc = (rx * b.vx + ry * b.vy) / (DM.boltV * DM.boltV);
    if (tc <= 0.03 || tc > 0.5) continue;
    const cx = b.x + b.vx * tc - q.x, cy = b.y + b.vy * tc - q.y;
    if (cx * cx + cy * cy > (DM.R + 9) * (DM.R + 9)) continue;
    B.seenBolts.add(b);
    if (r() >= S.dodge / E) continue;
    const side = (rx * b.vy - ry * b.vx) > 0 ? -1 : 1;   // (the side of its line they are already on)
    B.dodgeX = -b.vy / DM.boltV * side; B.dodgeY = b.vx / DM.boltV * side; B.dodge = t + 0.28;
    break;
  }
  if (t < B.dodge) { mx = B.dodgeX; my = B.dodgeY; }
  const l = Math.hypot(mx, my);
  if (l > 1) { mx /= l; my /= l; }
  // ---- the hands -------------------------------------------------------------------------------------------------------
  let fire = false;
  if (see) {
    const fly = td / DM.boltV, ax = o.x + B.tvx * fly * S.lead, ay = o.y + B.tvy * fly * S.lead;
    if (t >= B.offAt) { B.off = (r() * 2 - 1) * S.err * E; B.offAt = t + 0.3 + r() * 0.25; }
    const want = Math.atan2(ay - q.y, ax - q.x);
    B.aim = turnTo(B.aim, want + B.off, S.turn * dt);
    fire = t - B.seenAt >= S.react * E && angDiff(B.aim, want) < S.err * E + 0.05 && clearLine(q.x, q.y, o.x, o.y);
  } else if (mx || my) B.aim = turnTo(B.aim, Math.atan2(B.tgt >= 0 ? B.ly - q.y : my, B.tgt >= 0 ? B.lx - q.x : mx), S.turn * 0.6 * dt);
  return { mx, my, aim: B.aim, fire };
}
