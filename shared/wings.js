// The founder's wings: the numbers, and the step across the ground (server/systems/baronfly.js has the rest - taking
// off, the height over roofs, landing). Shared since 01-01: up there the page predicted nothing - the server stepped
// him and the camera followed its word of him - and the owner flew on mobile data, half a second from the server:
// every turn of his thumb came back late, and the whole view stood still whenever a snapshot did ("choppy and laggy").
// Now the page steps him too, with the same function, one step an input, as it does a walker and a car
// (client/main.js stepPred, reconcile; server/systems/players.js inputsOf): he turns as his thumb does, whatever the
// connection. Loaded by the page only when someone flies on them (main.js loadWings). Not the world's code: nothing
// that builds the map reads it.
//
// alt: how high he flies over open ground (px); clear: over a roof; climb / sink: px/s up and down, eased by lift;
// speed / fast: px/s across (a sprint on foot is 222) - fast after holdS s of steering flat out, over rampS more, or
// at once on Sprint; ease: how quickly he comes to a speed; top: the snapshot's 12 bits; windS: the take-off's crouch,
// his feet on the ground (half of the page's take-off: baron.js TAKEOFF_S)
import { IN } from './input.js';

export const FLY = { alt: 96, clear: 44, climb: 190, sink: 150, lift: 3.2, speed: 420, fast: 760, holdS: 1, rampS: 1.5, ease: 3.4, top: 0xfff, windS: 0.25 };

// the stick as the flight reads it: each way no further than 1, the two together no longer than 1 (into out: [mx, my])
export function wingStick(mx, my, out) {
  let x = Math.max(-1, Math.min(1, mx || 0)), y = Math.max(-1, Math.min(1, my || 0));
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  out[0] = x; out[1] = y;
  return out;
}

// One step across the ground. s: { x, y, a, vx, vy, run (s the stick has been held flat out), land (coming down: half
// the speed), wind (s of the take-off's crouch left: no way made) }; mx, my: the stick (wingStick); fast: Sprint held;
// fw, fh: the world's size in px (nothing up there stops him but its edge). false while he is still taking off.
export function wingMove(s, mx, my, fast, dt, fw, fh) {
  if (s.wind > 0) { s.wind -= dt; s.vx = 0; s.vy = 0; return false; }
  const F = FLY;
  s.run = Math.hypot(mx, my) > 0.9 ? s.run + dt : 0;
  const fk = fast ? 1 : Math.max(0, Math.min(1, (s.run - F.holdS) / F.rampS));
  const sp = s.land ? F.speed * 0.5 : F.speed + (F.fast - F.speed) * fk, k = 1 - Math.exp(-F.ease * dt);
  s.vx += (mx * sp - s.vx) * k; s.vy += (my * sp - s.vy) * k;
  const v = Math.hypot(s.vx, s.vy);
  if (v > 20) s.a = Math.atan2(s.vy, s.vx); else if (v < 2) { s.vx = 0; s.vy = 0; }
  s.x += s.vx * dt; s.y += s.vy * dt;
  s.x = Math.max(40, Math.min(fw - 40, s.x)); s.y = Math.max(40, Math.min(fh - 40, s.y));
  return true;
}

// ---- the page's own step of it (client/main.js reconcile, stepPred) -----------------------------------------------
// What the page steps from: the server's word of him in a snapshot (server/net.js: self, with the seconds the stick has
// been held in rdx, what is left of the take-off's crouch in rdy, coming down in stamina, and in rollT the steps the
// server has taken on a guess while his inputs were late - skip: that many of the inputs still on their way take no
// step of their own, there or here: baronfly.js move) and the buttons held at it.
export function wingState(self, prevBits) {
  return { x: self.x, y: self.y, a: self.a, vx: self.vx, vy: self.vy, run: self.rdx || 0, wind: self.rdy || 0, land: self.stamina > 0.5 ? 1 : 0, skip: Math.max(0, Math.round(self.rollT || 0)), prevBits: prevBits | 0, lz: 0 };
}
// One input's step, as the server applies one (baronfly.js input, move): the roll or action button brings him down, the
// roll button on the way down takes him up again - taken at its word here (where there is no room to land, the
// server's next snapshot says so) - then the step across the ground. inp: { bits, mx, my }.
const STK = [0, 0];
export function wingStep(q, inp, dt, fw, fh) {
  const pressed = inp.bits & ~q.prevBits;
  q.prevBits = inp.bits;
  if ((pressed & IN.DIVE) && q.land) q.land = 0; else if (pressed & (IN.DIVE | IN.ACTION)) q.land = 1;
  if (q.skip > 0) { q.skip--; return false; }
  wingStick(inp.mx, inp.my, STK);
  return wingMove(q, STK[0], STK[1], !!(inp.bits & IN.SPRINT), dt, fw, fh);
}

