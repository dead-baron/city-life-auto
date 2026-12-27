// The VR games on a touch screen (the owner, 12-27: "These VR style games should have the same mobile controller scheme
// that the game itself has, at least the left joystick and right aim. And it should fit on the screen (I think it's a
// little cut off in portrait.)"). Before, a phone played them on the little screen itself - a drag on its left half,
// a touch on its right - under your own thumbs, and upright the frame was 8 px wider than the phone.
// Now, as in the game (client/input.js floatingStick / fixedStick): the LEFT half of the whole window is the move
// stick, put down where your thumb lands; the RIGHT half the aim stick - drag to aim, pushed out to its red ring it
// fires (the game's ring, without its FIRE ON switch: here there is nothing else to do with it). The screen makes room:
// upright it sits at the top with the sticks below, on its side it is narrowed to leave a thumb's width either side.
// A game that reads the right half its own way (the blade duel: tap, hold, swipe) asks for right: 'zone' and gets the
// touches. Nothing shows until a finger touches (or the page already knows it is a touch device).
//   open({ cv, W, H, live, right, onRight, hint }) -> { on, lOn, mx, my, rOn, aim, fire, close() }
// Loaded with the VR games (vrduel.js, deathmatch.js, bladeduel.js) - never with the page; its styles come with it.
const R = 56, FIRE_ON = 0.86, FIRE_OFF = 0.7;
const CSS = `
#arcade.vr-touch { touch-action: none; }
#arcade.vr-touch #arc-hint { text-align: center; line-height: 1.4; }
#arcade.vr-touch.vr-up { align-items: flex-start; box-sizing: border-box; padding-top: calc(env(safe-area-inset-top, 0px) + 60px); }
#arcade.vr-touch #arc-x { top: -52px; right: 0; }
#arcade.vr-touch.vr-side #arc-x { top: 0; right: -52px; }
.vr-stick { position: fixed; z-index: 2; width: 124px; height: 124px; margin: -62px 0 0 -62px; border-radius: var(--r3, 50%); box-shadow: inset 0 0 0 4px var(--stick-ring, rgba(244, 236, 216, .28)); opacity: .7; pointer-events: none; top: calc(100% - max(84px, calc(env(safe-area-inset-bottom, 0px) + 66px))); }
.vr-stick.on { opacity: 1; }
.vr-stick i { position: absolute; left: 50%; top: 50%; box-sizing: border-box; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: var(--r3, 50%); border: 2px solid var(--stick-edge, rgba(11, 16, 32, .5)); background: var(--stick-knob, rgba(244, 236, 216, .3)); }
#vr-l { left: calc(max(20px, env(safe-area-inset-left, 0px)) + 62px); }
#vr-r { left: calc(100% - max(20px, env(safe-area-inset-right, 0px)) - 62px); }
#vr-r u { position: absolute; inset: 6px; border-radius: var(--r3, 50%); border: 9px solid var(--danger-t, rgba(255, 107, 90, .22)); }
#vr-r.fire u { border-color: var(--danger, #ff6b5a); }
#vr-r.fire i { background: var(--pad-fire, #e8434b); }
`;

// The word in brackets on a button the screen draws, by what is in your hands: nothing on a touch screen (you tap it),
// the pad's button once a pad has been used, the key otherwise. G: the game's state (tp: its pad from open, onPad).
export const hintOf = (G, key, pad) => (G.tp && G.tp.on ? '' : G.onPad ? ` (${pad})` : ` (${key})`);

export function open(o = {}) {
  const host = document.getElementById('arcade'), hint = document.getElementById('arc-hint'), cv = o.cv;
  const P = { on: false, lOn: false, mx: 0, my: 0, rOn: false, aim: null, fire: false, close };
  if (!host || !cv) { P.close = () => {}; return P; }
  let style = null, L = null, Rr = null, hint0 = null, w0 = null;
  let lid = -1, lx = 0, ly = 0, rid = -1, rx = 0, ry = 0;
  const zone = o.right === 'zone';
  const mk = (id, html) => { const e = document.createElement('div'); e.id = id; e.className = 'vr-stick'; e.innerHTML = html; host.appendChild(e); return e; };
  const layout = () => {
    if (!P.on) return;
    const vw = innerWidth, vh = innerHeight, up = vh > vw, ar = o.W / o.H;
    host.classList.toggle('vr-up', up); host.classList.toggle('vr-side', !up);
    // upright: the phone's width less the frame, no taller than half the page; on its side: a stick's room either side
    const w = up ? Math.min(vw - 38, (vh * 0.5) * ar) : Math.min(vw - 2 * 164, (vh - 84) * ar);
    const cw = Math.max(160, Math.floor(w));
    cv.style.width = `${cw}px`;
    if (hint) hint.style.maxWidth = `${cw}px`;   // (a long hint wrapped under the screen: it made the frame wider than the phone)
  };
  const show = () => {
    if (P.on) return;
    P.on = true;
    style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    L = mk('vr-l', '<i></i>');
    if (!zone) Rr = mk('vr-r', '<u></u><i></i>');
    host.classList.add('vr-touch');
    w0 = cv.style.width;
    if (hint) { hint0 = hint.textContent; hint.textContent = o.hint || 'Left thumb: move.  Right stick: aim - push it out to fire.'; }
    layout();
  };
  const rest = (el) => { el.style.left = ''; el.style.top = ''; el.lastElementChild.style.transform = ''; el.classList.remove('on', 'fire'); };
  const place = (el, x, y) => { el.style.left = `${x}px`; el.style.top = `${y}px`; };
  const moveL = (e) => {
    let dx = e.clientX - lx, dy = e.clientY - ly;
    const d = Math.hypot(dx, dy);
    if (d > R) { lx += (dx / d) * (d - R); ly += (dy / d) * (d - R); dx = (dx / d) * R; dy = (dy / d) * R; place(L, lx, ly); }   // (the base dragged along: the stick never runs out)
    L.lastElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
    P.mx = dx / R; P.my = dy / R;
  };
  const moveR = (e) => {
    let dx = e.clientX - rx, dy = e.clientY - ry;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    Rr.lastElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(1, d / R);
    if (m > 0.2) P.aim = Math.atan2(dy, dx);
    P.fire = P.fire ? m > FIRE_OFF : m > FIRE_ON;
    Rr.classList.toggle('fire', P.fire);
  };
  const down = (e) => {
    if (e.pointerType !== 'touch') return;
    show();
    if (e.target && e.target.closest && e.target.closest('#arc-x')) return;
    if (o.live && !o.live()) return;   // (a screen with buttons on it: the game's own taps)
    e.preventDefault();
    if (e.clientX < innerWidth / 2) {
      if (lid >= 0) return;
      lid = e.pointerId; lx = e.clientX; ly = e.clientY; P.lOn = true;
      place(L, lx, ly); L.classList.add('on'); moveL(e);
    } else if (rid < 0) {
      rid = e.pointerId; P.rOn = true;
      if (zone) { o.onRight && o.onRight.down(e); return; }
      // a thumb put on the resting stick pushes it from its middle, as the game's; anywhere else, the stick comes to it
      const b = Rr.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      if (Math.hypot(e.clientX - cx, e.clientY - cy) <= b.width / 2) { rx = cx; ry = cy; } else { rx = e.clientX; ry = e.clientY; place(Rr, rx, ry); }
      Rr.classList.add('on'); moveR(e);
    }
  };
  const move = (e) => {
    if (e.pointerType !== 'touch') return;
    if (e.pointerId === lid) moveL(e);
    else if (e.pointerId === rid) { if (zone) o.onRight && o.onRight.move(e); else moveR(e); }
  };
  const up = (e) => {
    if (e.pointerType !== 'touch') return;
    if (e.pointerId === lid) { lid = -1; P.lOn = false; P.mx = P.my = 0; rest(L); }
    else if (e.pointerId === rid) { rid = -1; P.rOn = false; P.fire = false; if (zone) o.onRight && o.onRight.up(e); else rest(Rr); }
  };
  function close() {
    host.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('resize', layout);
    if (!P.on) return;
    P.on = false;
    host.classList.remove('vr-touch', 'vr-up', 'vr-side');
    if (L) L.remove(); if (Rr) Rr.remove(); if (style) style.remove();
    if (hint && hint0 !== null) { hint.textContent = hint0; hint.style.maxWidth = ''; }
    if (w0 !== null) cv.style.width = w0;
  }
  host.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('resize', layout);
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (document.body.classList.contains('touch') || coarse) show();
  return P;
}
