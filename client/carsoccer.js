// Car soccer as this page sees it (server/systems/carsoccer.js runs it; loaded with its first word - the server sends
// it to the players near an arena: main.js 'soc'). It keeps the page's own car's part of the physics in step (the banks
// and the boost: shared/carsoccer.js carStep, given to shared/physics.js setArena, with the boost and the kick-off hold
// from the server's word - `local`), predicts the giant ball between the server's words (its own physics, stepped
// every frame against the cars as drawn - your car's touch shows at once - and eased back onto the server's ball), and
// draws: the ball and its shadow (up the banks too), the goals' frames and nets, the boost pads lit or spent, the
// scoreboard and the clock, the kick-off's countdown, a goal (the scorer, the confetti; then
// kick-off puts everyone back - no replay: the owner, 11-17), full time; at the wheel your boost and an arrow to the ball when it's off the screen. Drawn over the world
// (main.js drawOverlays, either renderer), in the world's own coordinates; the HUD over the screen.
import { CARSOCCER as C } from '../shared/rules-games.js';
import { TEAMS, TEAM_COL, stepBall, carStep, local, groundZ, joinPad } from '../shared/carsoccer.js';
import { setArena } from '../shared/physics.js';
import { VEHICLE_BY_INDEX } from '../shared/vehicles.js';
import { K } from '../shared/constants.js';
import { sfx } from './audio.js';
import { input } from './input.js';
import { keyName } from './glyphs.js';

// ---- the art's pixels on this canvas (the finish-or-hide list's "SNES art pass for ball, pads, goals, scoreboard": all
// of it was smooth arcs and gradients over a pixel world). Everything below is whole art pixels - 2 px blocks on the
// art's grid, flat tones, a dark rim - as the rings on water and the boost flame are.
export const PX = 2;
const snap = (v) => Math.round(v / PX) * PX;
// a filled ellipse as rows of whole art pixels
export function pixEllipse(g, x, y, rx, ry) {
  const X = snap(x), Y = snap(y);
  for (let dy = -Math.round(ry / PX) * PX; dy < ry; dy += PX) { const k = 1 - ((dy + PX / 2) / ry) ** 2; if (k <= 0) continue; const hw = Math.round(rx * Math.sqrt(k) / PX) * PX; if (hw > 0) g.fillRect(X - hw, Y + dy, hw * 2, PX); }
}
// a ring of n blocks round an ellipse; open: every third left out, the gaps turning with turn
export function pixRing(g, x, y, rx, ry, n, open = false, turn = 0) {
  for (let k = 0; k < n; k++) { if (open && (k + Math.floor(turn)) % 3 === 0) continue; const a = k / n * 6.2832; g.fillRect(snap(x + Math.cos(a) * rx) - PX, snap(y + Math.sin(a) * ry) - PX, PX * 2, PX * 2); }
}
// the ball: a sphere in four flat tones lit from the north-west, a dark rim, its dark panels turning with the roll
export const BALL_TONES = ['#ffffff', '#dfe3e8', '#b4bac4', '#7c8490'], BALL_PANEL = '#2a3140', BALL_RIM = '#1c2028';
export function pixBall(g, x, cy, r, roll = 0) {
  const X0 = snap(x), Y0 = snap(cy), n = Math.max(2, Math.round(r / PX)), pts = [];
  for (let k = 0; k < 12; k++) { const u = k * 2.399 + roll, v = (k / 12) * 2 - 1 + 1 / 12, q = Math.sqrt(1 - v * v); pts.push([Math.cos(u) * q, v, Math.sin(u) * q]); }
  const rim = 1 - (n > 10 ? 2.2 : 1.3) / n, pr = n > 10 ? 0.075 : 0.1;   // (a small one - the gate's badge: a one-pixel rim)
  for (let j = -n; j < n; j++) {
    let run = null, i0 = 0;
    for (let i = -n; i <= n; i++) {
      const u = (i + 0.5) / n, v = (j + 0.5) / n, d2 = u * u + v * v;
      let c = null;
      if (i < n && d2 < 1) {
        if (d2 > rim * rim) c = BALL_RIM;
        else {
          const w = Math.sqrt(1 - d2);
          let pan = false; for (const p of pts) if (p[2] > -0.2 && (u - p[0]) ** 2 + (v - p[1]) ** 2 + (w - p[2]) ** 2 < pr) { pan = true; break; }
          const lam = -u * 0.5 - v * 0.6 + w * 0.62;
          c = pan ? BALL_PANEL : BALL_TONES[lam > 0.82 ? 0 : lam > 0.5 ? 1 : lam > 0.15 ? 2 : 3];
        }
      }
      if (c !== run) { if (run) { g.fillStyle = run; g.fillRect(X0 + i0 * PX, Y0 + j * PX, (i - i0) * PX, PX); } run = c; i0 = i; }
    }
  }
}

// A quick play match's screen (12-24, docs/QUICKPLAY-BUILD.md): its words ride this message - { t: 'soc', qp } - so that
// the page's start code learns nothing new, and its marks over the players are drawn through the page's one call to
// S.soc.draw (SoccerView.draw, below). client/matchhud.js, loaded with the first such word; the words are handed on in
// the order they came.
let hud = null, hudP = null;
export function onMsg(S, m) {
  if (!S.soc) S.soc = new SoccerView(S);
  if (m.qp) { (hudP ||= import('./matchhud.js')).then((mod) => { hud = mod; mod.onMsg(S, m.qp); }).catch((e) => { hudP = null; console.warn('[match]', e); }); return; }
  S.soc.msg(m);
}

class SoccerView {
  constructor(S) {
    this.S = S; this.st = null; this.ball = null; this.a = null; this.roll = 0; this.confetti = []; this.goalAt = -1; this.kickAt = -1; this.lastHit = 0;
    setArena(carStep);   // (from now on the page's own car feels the banks and the boost, as the server's does)
  }
  msg(m) {
    const S = this.S;
    if (m.off) { this.st = null; this.ball = null; local.bok = false; local.frz = false; return; }
    const a = S.map && S.map.arenas && S.map.arenas[m.a];
    if (!a) return;
    this.a = a;
    const st = this.st || (this.st = { sc: [0, 0], cars: [], ot: 0 }), now = performance.now() / 1000;
    const was = st.ph;
    for (const k of ['ph', 'tl', 'pads', 'me', 'sc', 'ot', 'cars', 'q', 'clock']) if (m[k] !== undefined) st[k] = m[k];
    if (!m.me) st.me = null;
    st.at = now;
    this.bo = m.bo || null; this.boAt = now;   // (the cars boosting: their flames - flames())
    if (st.ph === 'kick' && was !== 'kick') this.kickAt = now;
    if (m.goal && st.ph === 'goal' && was !== 'goal') { this.goalAt = now; st.goal = m.goal; st.rp = m.rp || []; this.burst(a, m.goal.team); }
    if (st.ph === 'play' && was === 'kick') sfx('racego', 0.8);
    if (m.b) {
      const [x, y, z, vx, vy, vz, spin] = m.b, lag = Math.min(0.25, (S.rtt || 100) / 2000);
      const srv = { x: x + vx * lag, y: y + vy * lag, z, vx, vy, vz, spin };
      const B = this.ball;
      if (!B || st.ph !== 'play' || Math.hypot(B.x - srv.x, B.y - srv.y) > 220) this.ball = srv;
      else { const k = 0.35; B.x += (srv.x - B.x) * k; B.y += (srv.y - B.y) * k; B.z += (srv.z - B.z) * k; B.vx += (vx - B.vx) * 0.5; B.vy += (vy - B.vy) * 0.5; B.vz += (vz - B.vz) * 0.5; B.spin = spin; }
    } else this.ball = null;
    local.frz = !!st.me && (st.ph === 'kick' || st.ph === 'over');
    local.bok = !!st.me && st.ph === 'play' && st.me.boost > 0;
  }
  // the cars as they're drawn (your own as the page predicts it), for the ball to meet
  cars() {
    const S = this.S, out = [], a = this.a;
    for (const e of S.ents.values()) {
      if (e.kind !== K.VEH || !e.d || e.rx === undefined || e.rx < a.x0 || e.rx > a.x1 || e.ry < a.y0 || e.ry > a.y1) continue;
      const def = VEHICLE_BY_INDEX[e.d.m];
      if (!def) continue;
      const mine = S.pred && S.pred.kind !== 'ped' && e.id === S.ctrlId;
      const vx = mine ? S.pred.s.vx : e._socx !== undefined ? (e.rx - e._socx) / Math.max(0.008, this.dt) : 0, vy = mine ? S.pred.s.vy : e._socy !== undefined ? (e.ry - e._socy) / Math.max(0.008, this.dt) : 0;
      e._socx = e.rx; e._socy = e.ry;
      out.push({ id: e.id, x: e.rx, y: e.ry, a: e.ra, vx, vy, L: def.L, W: def.W, mine });
    }
    return out;
  }
  draw(g, F, v2) {
    if (hud) hud.draw(g, F);   // (a quick play match: the marks over its players - client/matchhud.js)
    const st = this.st, a = this.a;
    if (!st || !a) return;
    const dt = Math.min(0.05, F.dt || 0.016), now = performance.now() / 1000;
    this.dt = dt;
    const view = F.view, onScreen = !view || !(a.x1 < view.x0 || a.x0 > view.x1 || a.y1 < view.y0 || a.y0 > view.y1);
    const B = this.ball;
    if (B && st.ph === 'play') {   // (the ball predicted: its own physics against the cars as drawn)
      const cars = this.cars();
      stepBall(B, a, dt, cars, (id) => { const c = cars.find((q) => q.id === id); if (c && c.mine && now - this.lastHit > 0.25) { this.lastHit = now; sfx('kick', 1); } });
      this.roll += Math.hypot(B.vx, B.vy) * dt / C.ball.r;
    }
    if (onScreen) { this.goals(g, a); this.pads(g, a, st, now); this.flames(g, st, now); }
    if ((st.ph === 'idle' || st.ph === 'lobby' || !st.ph) && !st.me) this.gate(g, a, st, now, view);
    if (B && onScreen) this.drawBall(g, a, B.x, B.y, B.z, this.roll, 1);   // (no goal replay: the owner, 11-17 - it confused; the ball stays in the net, then kick-off resets everyone)
    this.drawConfetti(g, dt);
    this.hud(g, F, st, now, v2);
  }
  // the goals: the frame (posts up the screen, the crossbar), the net behind in its team's colour, the line lit
  goals(g, a) {
    const H = 66;
    for (const [lx, back, t] of [[a.ix0, a.gx0, 0], [a.ix1, a.gx1, 1]]) {
      const col = TEAM_COL[t], x0 = snap(Math.min(lx, back)), x1 = snap(Math.max(lx, back)), y0 = snap(a.my0), y1 = snap(a.my1), X = snap(lx);
      g.save();
      g.globalAlpha = 0.28; g.fillStyle = col; g.fillRect(x0, y0 - H, x1 - x0, y1 - y0);
      // the net: a mesh of single art pixels, slack toward the back
      g.globalAlpha = 0.55; g.fillStyle = '#e8eef4';
      for (let y = y0; y <= y1; y += 8) for (let x = x0; x <= x1; x += 4) { const k = Math.abs(x - X) / Math.max(1, x1 - x0); g.fillRect(x, snap(y - H + H * 0.45 * k), PX, PX); }
      for (let x = x0; x <= x1; x += 8) for (let y = y0; y <= y1; y += 4) { const k = Math.abs(x - X) / Math.max(1, x1 - x0); g.fillRect(x, snap(y - H + H * 0.45 * k), PX, PX); }
      // the frame: two posts up the screen and the bar between their heads - white in a dark rim, the team's colour along the bar
      g.globalAlpha = 1;
      for (const [fx, fy, fw, fh] of [[X - 2, y0 - H, 4, H], [X - 2, y1 - H, 4, H], [X - 2, y0 - H, 4, y1 - y0]]) { g.fillStyle = BALL_RIM; g.fillRect(fx - PX, fy - PX, fw + PX * 2, fh + PX * 2); }
      for (const [fx, fy, fw, fh] of [[X - 2, y0 - H, 4, H], [X - 2, y1 - H, 4, H], [X - 2, y0 - H, 4, y1 - y0]]) { g.fillStyle = '#f4f6f8'; g.fillRect(fx, fy, fw, fh); }
      g.fillStyle = col; g.fillRect(X - 2, y0 - H + 4, PX, y1 - y0 - 8);
      g.globalAlpha = 0.6; g.fillRect(X - 2, y0, 4, y1 - y0);   // (the line, lit in the team's colour)
      g.restore();
    }
  }
  pads(g, a, st, now) {
    g.save();
    a.pads.forEach((p, i) => {
      const on = !!(st.pads & (1 << i)), r = p.big ? 26 : 14, pulse = 0.75 + 0.25 * Math.sin(now * 5 + i);
      g.globalAlpha = on ? 0.35 * pulse : 0.3;
      g.fillStyle = on ? (p.big ? '#ffaa28' : '#ffd65a') : '#3c3c3c';
      pixEllipse(g, p.x, p.y, r * 1.5, r * 1.05);
      g.globalAlpha = on ? 0.95 : 0.5; g.fillStyle = on ? '#ffd25a' : '#6a6a6a';
      pixRing(g, p.x, p.y, r, r * 0.7, p.big ? 28 : 16, on, now * 6 + i);
      if (on && p.big) {   // (a big pad's flame: three blocks stepping up, flickering)
        const up = Math.round(4 * pulse / PX) * PX, X = snap(p.x), Y = snap(p.y);
        g.globalAlpha = 0.9; g.fillStyle = '#ff8a2a'; g.fillRect(X - 6, Y - 6 - up, 12, 8);
        g.fillStyle = '#ffd25a'; g.fillRect(X - 4, Y - 10 - up, 8, 8); g.fillStyle = '#fff4c8'; g.fillRect(X - 2, Y - 12 - up, 4, 6);
      }
    });
    g.restore();
  }
  // the join pad by the gate (the owner, 11-06: "Can't figure out the rocket league arena... How do I get it to start"):
  // a lit ring on the street, its sign over it - CAR SOCCER / JOIN HERE - and, a lobby open, the count to kick-off
  gate(g, a, st, now, view) {
    const P = joinPad(a);
    if (view && (P.x + 160 < view.x0 || P.x - 160 > view.x1 || P.y + 160 < view.y0 || P.y - 200 > view.y1)) return;
    const pulse = 0.7 + 0.3 * Math.sin(now * 4), lob = st.ph === 'lobby';
    g.save();
    g.globalAlpha = (lob ? 0.3 : 0.18) * pulse; g.fillStyle = '#ff8a2a'; pixEllipse(g, P.x, P.y, P.r * 0.8, P.r * 0.55);
    g.globalAlpha = 1; g.fillStyle = '#ffb02a'; pixRing(g, P.x, P.y, P.r * 0.8, P.r * 0.55, 36, true, now * 5);
    // the ball on its post: the arena's own badge
    const by = P.y - 74, r = 16;
    g.fillStyle = BALL_RIM; g.fillRect(snap(P.x) - PX, snap(by), PX * 2, 74);
    g.fillStyle = '#ff8a2a'; pixEllipse(g, P.x, by, r + 4, r + 4);
    pixBall(g, P.x, by, r, now * 0.6);
    const line = lob ? `KICK-OFF IN ${Math.ceil(Math.max(0, (st.tl || 0) - (performance.now() / 1000 - st.at)))} S` : 'JOIN HERE';
    g.font = 'bold 13px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.max(g.measureText('CAR SOCCER').width, g.measureText(line).width) + 16, ty = by - r - 30;
    g.fillStyle = 'rgba(10,14,22,.85)'; g.fillRect(P.x - w / 2, ty - 13, w, 34);
    g.fillStyle = '#ff8a2a'; g.fillRect(P.x - w / 2, ty - 13, w, 3);
    g.fillStyle = '#fff'; g.fillText('CAR SOCCER', P.x, ty);
    g.fillStyle = lob ? '#ffd25a' : '#ffb02a'; g.font = 'bold 10px monospace'; g.fillText(line, P.x, ty + 13);
    g.restore();
  }
  // the boost flame (the owner, 11-17: "no boost flame"): out of the back of each car boosting this moment (the server's
  // word, m.bo - a car's own too), a jet of pixel fire on the art's 2 px grid - white at the nozzle, yellow, orange,
  // red at the tip - its length flickering, a few sparks thrown off behind
  flames(g, st, now) {
    if (st.ph !== 'play' || !this.bo || now - (this.boAt || 0) > 0.3) return;
    const S = this.S;
    g.save();
    for (const id of this.bo) {
      const e = S.ents.get(id), def = e && e.d && VEHICLE_BY_INDEX[e.d.m];
      if (!def || e.rx === undefined) continue;
      const ca = Math.cos(e.ra), sa = Math.sin(e.ra), bx = e.rx - ca * (def.L / 2 + 2), by = e.ry - sa * (def.L / 2 + 2);
      const len = 16 + 8 * Math.abs(Math.sin(now * 37 + id)) + 6 * Math.abs(Math.sin(now * 23 + id * 3));
      for (let d = 0; d < len; d += 2) {
        const k = d / len, w = Math.max(1, Math.round((1 - k * 0.8) * 4 + Math.sin(now * 50 + d) * 0.6));
        g.fillStyle = k < 0.15 ? '#fff6d8' : k < 0.4 ? '#ffd23a' : k < 0.75 ? '#ff8a1e' : '#d8361c';
        for (let j = -w; j <= w; j += 2) {
          const x = bx - ca * d - sa * j, y = by - sa * d + ca * j;
          g.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, 2, 2);
        }
      }
      for (let k = 0; k < 3; k++) {   // sparks
        const t = (now * 3 + k / 3 + id * 0.13) % 1, d = len + t * 18, j = Math.sin(id * 7 + k * 11 + Math.floor(now * 3)) * 8;
        g.fillStyle = t < 0.5 ? '#ffd23a' : '#ff8a1e';
        g.fillRect(Math.round((bx - ca * d - sa * j) / 2) * 2, Math.round((by - sa * d + ca * j) / 2) * 2, 2, 2);
      }
    }
    g.restore();
  }
  // the giant ball: its shadow on the ground (up a bank where it is), the sphere lit from the north-west, its panels
  // rolling the way it goes
  drawBall(g, a, x, y, z, roll, alpha) {
    const r = C.ball.r, zg = groundZ(a, x, y), cy = y - zg - z - r;
    g.save(); g.globalAlpha = alpha;
    const sh = Math.max(0.25, 1 - z / 400);
    g.globalAlpha = alpha * 0.35 * sh; g.fillStyle = '#000'; pixEllipse(g, x + 4, y - zg + 2, r * sh, r * 0.45 * sh);
    g.globalAlpha = alpha; pixBall(g, x, cy, r, roll);
    g.restore();
  }
  // a goal's replay: the ball's last seconds again, faint, its trail
  replay(g, a, st, now) {
    const rp = st.rp, k = Math.min(1, (now - this.goalAt) / (C.goalS * 0.8)), n = rp.length - 1, i = Math.min(n - 1, Math.floor(k * n)), f = k * n - i;
    const p = rp[i], q = rp[i + 1];
    g.save(); g.strokeStyle = 'rgba(255,240,180,.5)'; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath();
    for (let j = 0; j <= i; j++) { const o = rp[j]; if (j) g.lineTo(o[0], o[1] - o[2]); else g.moveTo(o[0], o[1] - o[2]); }
    g.stroke(); g.restore();
    this.drawBall(g, a, p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f, k * 12, 0.75);
  }
  burst(a, team) {
    const x = team ? a.ix0 : a.ix1;
    for (let k = 0; k < 90; k++) {
      const ang = Math.random() * 6.28, sp = 80 + Math.random() * 260;
      this.confetti.push({ x, y: a.cy + (Math.random() - 0.5) * a.gw, z: 30, vx: Math.cos(ang) * sp * (team ? 1 : -1) * 0.6 + (team ? 120 : -120), vy: Math.sin(ang) * sp, vz: 200 + Math.random() * 300, c: Math.random() < 0.5 ? TEAM_COL[team] : '#f4f0e0', t: 2 + Math.random() * 1.5 });
    }
  }
  drawConfetti(g, dt) {
    if (!this.confetti.length) return;
    for (const c of this.confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.vz -= 420 * dt; c.z = Math.max(0, c.z + c.vz * dt); c.vx *= 0.98; c.vy *= 0.98; c.t -= dt; g.fillStyle = c.c; g.fillRect(c.x, c.y - c.z, 4, 3); }
    this.confetti = this.confetti.filter((c) => c.t > 0);
  }
  // over the screen: the scoreboard and the clock, what's happening, your boost, the arrow to the ball
  hud(g, F, st, now, v2) {
    const S = this.S, dpr = S.worldTf ? S.worldTf[0] / (F.z || 1) : 1, W = innerWidth, H = innerHeight;
    g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mine = !!st.me, near = mine || st.ph !== 'idle';
    if (near) {
      const wide = W > 900, cw = wide ? 230 : 190, x0 = wide ? Math.max(W / 2 - cw / 2, 610) : W / 2 - cw / 2, y0 = wide ? 56 : 158;   // (clear of the prompt and the messages down the left, under the top buttons)
      g.fillStyle = '#05070b'; g.fillRect(x0 - 2, y0 - 2, cw + 4, 38); g.fillStyle = '#10141c'; g.fillRect(x0, y0, cw, 34);   // (a hard frame, flat: the UI's look C)
      g.fillStyle = TEAM_COL[0]; g.fillRect(x0, y0, 60, 34); g.fillStyle = TEAM_COL[1]; g.fillRect(x0 + cw - 60, y0, 60, 34);
      g.font = 'bold 22px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(String(st.sc[0]), x0 + 30, y0 + 18); g.fillText(String(st.sc[1]), x0 + cw - 30, y0 + 18);
      const tl = st.ph === 'play' ? Math.max(0, (st.tl || 0) - (now - st.at)) : st.ph === 'kick' || st.ph === 'goal' || st.ph === 'over' ? st.clock || 0 : C.matchS;
      g.font = 'bold 18px monospace'; g.fillStyle = st.ot ? '#ffd25a' : '#e8eef4';
      g.fillText(st.ot ? `+${fmt(tl)}` : fmt(tl), x0 + cw / 2, y0 + 18);
      g.font = 'bold 9px monospace'; g.fillStyle = 'rgba(255,255,255,.75)';
      g.fillText(TEAMS[0], x0 + 30, y0 + 42); g.fillText(st.ot ? 'OVERTIME' : 'CAR SOCCER', x0 + cw / 2, y0 + 42); g.fillText(TEAMS[1], x0 + cw - 30, y0 + 42);
      const big = (t, sub, col = '#fff') => { g.font = 'bold 54px monospace'; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(t, W / 2 + 3, H * 0.36 + 3); g.fillStyle = col; g.fillText(t, W / 2, H * 0.36); if (sub) { g.font = 'bold 16px monospace'; g.fillStyle = '#fff'; g.fillText(sub, W / 2, H * 0.36 + 40); } };
      const left = Math.max(0, (st.tl || 0) - (now - st.at));
      if (st.ph === 'lobby') { g.font = 'bold 14px monospace'; g.fillStyle = '#fff'; g.fillText(`Kick-off in ${Math.ceil(left)} s - ${st.q || 0} player${st.q === 1 ? '' : 's'} in`, x0 + cw / 2, y0 + 60); }
      else if (st.ph === 'kick' && mine) big(left > 0.2 ? String(Math.ceil(left)) : 'GO!', 'Hold BOOST to boost - the pads refill it');
      else if (st.ph === 'goal' && st.goal) big('GOAL!', `${st.goal.who} scores - back to kick-off`, TEAM_COL[st.goal.team]);
      else if (st.ph === 'over') { const w = st.sc[0] === st.sc[1] ? -1 : st.sc[0] > st.sc[1] ? 0 : 1; big('FULL TIME', w < 0 ? 'A tie' : `${TEAMS[w]} win`, w < 0 ? '#fff' : TEAM_COL[w]); }
    }
    if (mine) {   // your boost: a ring filling round its number, bottom right
      const cx = W > 700 ? W - 70 : 44, cy = W > 700 ? H - 150 : H * 0.5, r = 30, k = Math.max(0, Math.min(1, st.me.boost / 100));   // (bottom right; on a narrow screen the left edge, clear of the sticks)
      g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.arc(cx, cy, r, 0, 6.28); g.stroke();
      g.strokeStyle = k > 0.25 ? '#ffb02a' : '#e8503a'; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + k * 6.28); g.stroke();
      g.font = 'bold 16px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(Math.round(st.me.boost)), cx, cy);
      g.font = 'bold 8px monospace'; g.fillText('BOOST', cx, cy + r + 12);
      if (input.device !== 'touch') {   // (the key or the pad's button that boosts, by the ring; on touch the BOOST button: client/touchslots.js)
        const k = keyName('boost');
        g.font = 'bold 10px monospace'; const kw = g.measureText(k).width + 10;
        g.fillStyle = 'rgba(10,14,22,.8)'; g.fillRect(cx - kw / 2, cy + r + 19, kw, 15); g.strokeStyle = '#ffb02a'; g.lineWidth = 1; g.strokeRect(cx - kw / 2 + 0.5, cy + r + 19.5, kw - 1, 14);
        g.fillStyle = '#fff'; g.fillText(k, cx, cy + r + 27);
      }
      const B = this.ball, T = S.worldTf;
      if (B && T && st.ph === 'play') {   // the ball off the screen: an arrow at the edge toward it
        const sx = (B.x * T[0] + T[4]) / dpr, sy = ((B.y - B.z - C.ball.r) * T[3] + T[5]) / dpr;
        if (sx < 0 || sy < 0 || sx > W || sy > H) {
          const ax = Math.max(40, Math.min(W - 40, sx)), ay = Math.max(110, Math.min(H - 40, sy)), an = Math.atan2(sy - H / 2, sx - W / 2);
          g.translate(ax, ay); g.rotate(an); g.fillStyle = 'rgba(240,244,250,.9)'; g.beginPath(); g.moveTo(16, 0); g.lineTo(-8, -10); g.lineTo(-8, 10); g.closePath(); g.fill();
        }
      }
    }
    g.restore();
    if (S.worldTf) g.setTransform(...S.worldTf);
    void v2;
  }
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const _test = { SoccerView };
