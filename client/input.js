// Unified twin-stick input: keyboard + mouse, Xbox-standard gamepad and mobile touch all collapse
// into one action state { bits, mx, my, aim } (GDD §13).
//
//   move  : WASD / arrows · left stick · floating left thumb-stick   (analog: how far = how fast)
//   aim   : mouse cursor  · right stick · right thumb-stick          (independent of movement)
//   fire  : left click    · RT (R3 at the wheel: RT is the gas) · FIRE (a tap: where the stick aims, else at the
//           auto-target), or push the aim stick into its outer ring (with the FIRE ON toggle on)
//           (on a pad the stick-ring fire is a Settings option, off by default: shared/input.js padFires)
//   weapon: Tab / wheel   · tap RB / LB, hold RB for the weapon wheel (hold LB: the chat & emote radial) · the weapon plate (tap: next, hold: pick)
//
// Driving: keyboard W gas, S brake / reverse, A/D steer (Settings' Controls 2: WASD points the way); touch points the way.
import { IN, padFires, createTapHold, easeSteer, touchStick } from '../shared/input.js';

const keys = new Set();
const mouse = { x: 0, y: 0, down: false, rdown: false, clicked: false, movedAt: -1e9, wheel: 0 };
const touch = {
  lx: 0, ly: 0, rx: 0, ry: 0, rOn: false, firing: false, aimAt: -1e9, aim: 0,
  btn: new Set(), tapped: new Set(),
};
const pressedOnce = new Set();
const tappedKeys = new Set(); // keys pressed since the last sample (so quick taps are never missed)
let pad = null;
let numberPick = null;
// Tab: a tap takes out the next weapon (on its release), held it opens the weapon wheel (client/main.js) - as RB on a pad
export const TAB_HOLD_MS = 260;
let tabAt = 0, tabNext = false;
export const tabHeld = () => tabAt > 0 && performance.now() - tabAt >= TAB_HOLD_MS;
export const tabDown = () => !!tabAt;
export function cancelTabTap() { tabAt = tabAt && -1; tabNext = false; }
let walkToggle = false;
let kbSteer = 0, kbSteerAt = 0;

export const input = {
  device: 'keyboard', // 'keyboard' | 'gamepad' | 'touch' - drives button glyphs and help text
  activeAt: 0,
  usingTouch: false, usingPad: false, menuNav: 0, menuSelect: false, menuBack: false, padStart: false,
  onDevice: null,
};

// ---- player settings (per browser) ----------------------------------------------------------
export const settings = { kbDrive: 'car', padDrive: 'triggers', touchEdgeFire: true, padStickFire: false, vibrate: true };
try { Object.assign(settings, JSON.parse(localStorage.getItem('cla.settings') || '{}')); } catch { /* private mode */ }
export function saveSettings() { try { localStorage.setItem('cla.settings', JSON.stringify(settings)); } catch { /* ignore */ } }
// (task #301: the pad's stick-ring fire is off by default and now covers drive-bys too - and moving down Settings with a
// pad could switch it on unseen: everyone starts this build with it off, once; switched on again, it stays on)
if (settings.padFireV !== 2) { settings.padStickFire = false; settings.padFireV = 2; saveSettings(); }
// (car-style keyboard driving is the default now: everyone starts on it once; 'tank' was its old name)
if (settings.kbDriveV !== 2) { settings.kbDrive = 'car'; settings.kbDriveV = 2; saveSettings(); }
if (settings.kbDrive === 'tank') settings.kbDrive = 'car';

// Edge on Xbox drives a mouse cursor with the controller unless the page asks for the raw pad:
// both at once made the game flip between pad and mouse every frame (the top buttons blinked
// and the HUD kept re-laying itself out). Ask for the raw pad, and while the pad is in use, ignore
// mouse events for picking the device.
// how far out a stick (or the touch thumb) is pushed to sprint: only the keyboard has a run key (Shift)
export const FULL_STICK = 0.9;
import { IS_CONSOLE, DEVICE_FORCED } from './platform.js';
export { IS_CONSOLE };
try { if (typeof navigator !== 'undefined' && 'gamepadInputEmulation' in navigator) navigator.gamepadInputEmulation = 'gamepad'; } catch { /* read-only */ }
let padUsedAt = -1e9;
const padRecent = () => performance.now() - padUsedAt < (IS_CONSOLE ? 4000 : 1500);
export const deviceStats = { switches: 0 }; // for the diagnostics overlay

// src 'mouse': picked by a mouse move (on a console that is the pad-driven cursor, not a mouse)
function setDevice(d, src = '') {
  if (input.device === d) return;
  if (d !== 'gamepad' && input.device === 'gamepad' && padRecent()) return; // emulated mouse / keys from the pad
  // a console plays with the pad: never the touch controls, and its cursor doesn't make it a mouse
  if (IS_CONSOLE && input.device && (d === 'touch' || (d === 'keyboard' && src === 'mouse'))) return;
  deviceStats.switches++;
  input.device = d;
  input.usingTouch = d === 'touch';
  input.usingPad = d === 'gamepad';
  document.body.classList.toggle('touch', d === 'touch');
  document.body.classList.toggle('pad', d === 'gamepad');
  document.body.classList.toggle('kbm', d === 'keyboard');
  input.onDevice?.(d);
}

// Touch-first devices start in touch mode before the first tap, so the title screen already
// shows the on-screen controls instead of keyboard shortcuts.
// Consoles start (and stay) in pad mode; a device set by hand in Settings starts as that.
export function detectDevice() {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const fine = typeof matchMedia === 'function' && matchMedia('(any-pointer: fine)').matches;
  input.device = '';
  if (IS_CONSOLE) setDevice('gamepad');
  else if (DEVICE_FORCED === 'mobile' || (DEVICE_FORCED !== 'pc' && coarse && !fine)) setDevice('touch');
  else setDevice('keyboard');
  return input.device;
}

// A finger's tap on the city also comes as a mouse's - a move, a press, a click where it was, a moment later. Chrome says on
// each that a touch made it; Safari and Firefox say nothing, so there it is the time: a mouse that speaks within TAP_MS of a
// finger is the finger. (12-31, from the players' reports: "the interface switches to the desktop's on a tablet" - on an iPad
// every tap on open ground, or on a button that closed under the finger, put the stick and the buttons away and threw a punch.)
let touchedAt = -1e9;
const TAP_MS = 1200;
export const ofTouch = (e, now = performance.now()) => (e.sourceCapabilities ? !!e.sourceCapabilities.firesTouchEvents : now - touchedAt < TAP_MS);
export const touched = (now = performance.now()) => { touchedAt = now; };
export function canvasMouse(canvas) {
  canvas.addEventListener('mousemove', (e) => {
    const f = ofTouch(e);
    mouse.x = e.clientX; mouse.y = e.clientY; input.activeAt = performance.now();
    if (f) return;   // (where a finger was is known; it is no mouse moving)
    mouse.movedAt = input.activeAt; setDevice('keyboard', 'mouse');
  });
  canvas.addEventListener('mousedown', (e) => {
    if (ofTouch(e)) return;
    if (e.button === 0) { mouse.down = true; mouse.clicked = true; }
    if (e.button === 2) mouse.rdown = true;
    mouse.movedAt = performance.now();
  });
}

export function initInput(canvas, hooks) {
  addEventListener('keydown', (e) => {
    input.activeAt = performance.now();   // (anything pressed, moved or touched: the HUD's calm by a campfire)
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.target && e.target.closest && e.target.closest('[data-cla-modal]')) return;   // (the age gate, the account panel: their keys are theirs - client/account.js)
    if (typeof e.key === 'string' && e.key.startsWith('Gamepad')) { e.preventDefault(); return; } // Xbox Edge mirrors the pad as keys
    const k = e.code;
    if (!keys.has(k)) { pressedOnce.add(k); tappedKeys.add(k); }
    keys.add(k);
    if (k === 'Tab' || k === 'Space' || k === 'KeyT' || k.startsWith('Arrow')) e.preventDefault();   // (T: chat - its letter mustn't land in the line it opens)
    if (/^Digit[1-9]$/.test(k)) numberPick = Number(k.slice(5)) - 1;
    if (k === 'Tab' && !e.repeat) tabAt = performance.now();
    if (k === 'KeyC') walkToggle = !walkToggle;
    hooks.onKey?.(k);
    setDevice('keyboard');
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Tab') { if (tabAt > 0 && performance.now() - tabAt < TAB_HOLD_MS) tabNext = true; tabAt = 0; }
    hooks.onKeyUp?.(e.code);
  });
  addEventListener('blur', () => { keys.clear(); mouse.down = false; mouse.rdown = false; });
  canvasMouse(canvas);
  addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; if (e.button === 2) mouse.rdown = false; });
  canvas.addEventListener('wheel', (e) => { mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('gamepadconnected', () => setDevice('gamepad'));
  initTouch(hooks);
}

// ---- touch: floating left stick, the aim stick with its fire ring, the slot buttons (client/touchslots.js places them) ----
function initTouch(hooks) {
  addEventListener('touchstart', () => { input.activeAt = performance.now(); touched(input.activeAt); setDevice('touch'); }, { passive: true, capture: true });
  for (const t of ['touchend', 'touchcancel']) addEventListener(t, () => touched(), { passive: true, capture: true });   // (the mouse a tap comes as follows the finger's lifting)
  floatingStick(document.getElementById('zone-l'), document.getElementById('stick-l'), (x, y) => { touch.lx = x; touch.ly = y; });
  const buzz = (n) => { if (settings.vibrate && navigator.vibrate) navigator.vibrate(n); };
  const stickR = document.getElementById('stick-r');
  fixedStick(stickR, (x, y, on) => {
    touch.rx = x; touch.ry = y; touch.rOn = on;
    const m = Math.hypot(x, y);
    if (on && m > 0.2) { touch.aim = Math.atan2(y, x); touch.aimAt = performance.now(); }
    const was = touch.firing;
    const st = touchStick(on ? m : 0, touch.firing, settings.touchEdgeFire);
    touch.firing = st.firing; touch.guard = st.guard;
    if (touch.firing && !was) buzz(12);
    stickR.classList.toggle('firing', touch.firing);
    stickR.classList.toggle('aiming', on && m > 0.2);
  });
  // the FIRE ON toggle (a utility slot, off the stick's ring): the ring fires or not (settings.touchEdgeFire)
  const ft = document.getElementById('firetog');
  input.showFireToggle = () => { const on = !!settings.touchEdgeFire, l = `FIRE ${on ? 'ON' : 'OFF'}`; ft.classList.toggle('lit', on); ft.setAttribute('aria-label', l); const t = ft.querySelector('.l'); if (t) t.textContent = l; };   // (an icon button since UI-8: lit when on; the words its name)
  input.showFireToggle();
  for (const b of document.querySelectorAll('#tbtns button[data-b]')) {
    const name = b.dataset.b;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (name === 'firetog') { settings.touchEdgeFire = !settings.touchEdgeFire; saveSettings(); input.showFireToggle(); buzz(10); return; }
      if (name === 'dev') { hooks.onDev?.(); return; }
      if (name === 'cruiser') { hooks.onCruiser?.(); return; }
      // ITEMS: a tap the bag (the hub's BAG tab), held the quick wheel (it stays open until you tap a slot)
      if (name === 'use') { b.classList.add('on'); clearTimeout(b.holdT); b.held = false; b.down = true; b.holdT = setTimeout(() => { if (!b.down) return; b.held = true; b.classList.remove('on'); buzz(15); hooks.onItems?.(); }, 380); return; }
      touch.btn.add(name); touch.tapped.add(name); b.classList.add('on');
      buzz(6);
    };
    const up = (e) => {
      e.preventDefault(); touch.btn.delete(name); b.classList.remove('on');
      if (name === 'use') { if (b.down && !b.held && e.type !== 'mouseleave' && e.type !== 'touchcancel') { buzz(6); hooks.onBag?.(); } b.down = false; clearTimeout(b.holdT); }
    };
    b.addEventListener('touchstart', down, { passive: false });
    b.addEventListener('touchend', up, { passive: false });
    b.addEventListener('touchcancel', up, { passive: false });
    b.addEventListener('mousedown', down);
    b.addEventListener('mouseup', up);
    b.addEventListener('mouseleave', up);
  }
}

// A touch button with two uses: a tap (on release, held less than ms) and a hold (fires while still held). The
// button shows pressed while down; sliding off it cancels the tap.
export function tapHold(el, onTap, onHold, ms = 380) {
  let timer = 0, down = false, held = false;
  const buzz = (n) => { if (settings.vibrate && navigator.vibrate) navigator.vibrate(n); };
  const press = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (down) return;
    down = true; held = false; el.classList.add('on');
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; if (!down) return; held = true; el.classList.remove('on'); buzz(15); onHold?.(); }, ms);
  };
  const release = (e) => {
    if (e) e.preventDefault();
    if (!down) return;
    down = false; el.classList.remove('on'); clearTimeout(timer); timer = 0;
    if (!held) { buzz(6); onTap?.(); }
    held = false;
  };
  const cancel = () => { down = false; held = false; el.classList.remove('on'); clearTimeout(timer); timer = 0; };
  el.addEventListener('touchstart', press, { passive: false });
  el.addEventListener('touchend', release, { passive: false });
  el.addEventListener('touchcancel', cancel, { passive: false });
  el.addEventListener('mousedown', press);
  el.addEventListener('mouseup', release);
  el.addEventListener('mouseleave', cancel);
}

// Left stick appears wherever the thumb lands in the left zone (no hunting for a fixed pad).
function floatingStick(zone, el, cb) {
  const knob = el.querySelector('.knob');
  let id = null, cx = 0, cy = 0;
  const R = 58;
  const move = (t) => {
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { // drag the base along so the stick never "runs out"
      cx += (dx / d) * (d - R); cy += (dy / d) * (d - R);
      dx = (dx / d) * R; dy = (dy / d) * R;
      place();
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    cb(dx / R, dy / R);
  };
  const place = () => { el.style.left = `${cx}px`; el.style.top = `${cy}px`; };
  zone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (id !== null) return;
    const t = e.changedTouches[0];
    id = t.identifier; cx = t.clientX; cy = t.clientY;
    place(); el.classList.add('active');
    move(t);
  }, { passive: false });
  zone.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === id) move(t);
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) if (t.identifier === id) {
      id = null; knob.style.transform = ''; el.classList.remove('active'); el.style.left = ''; el.style.top = ''; cb(0, 0);
    }
  };
  zone.addEventListener('touchend', end);
  zone.addEventListener('touchcancel', end);
}

function fixedStick(el, cb) {
  const knob = el.querySelector('.knob');
  let id = null, cx = 0, cy = 0;
  const move = (t) => {
    const R = el.clientWidth / 2 - 6;
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    cb(dx / R, dy / R, true);
  };
  el.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    id = t.identifier;
    const r = el.getBoundingClientRect();
    cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    move(t);
  }, { passive: false });
  el.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === id) move(t);
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) if (t.identifier === id) { id = null; knob.style.transform = ''; cb(0, 0, false); }
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}

// ---- gamepad ---------------------------------------------------------------------------------
// radial dead zone keeps the analog magnitude smooth (walk <-> run) instead of per-axis snapping
function radial(x, y, d) {
  const m = Math.hypot(x, y);
  if (m < d) return [0, 0];
  const k = Math.min(1, (m - d) / (1 - d)) / m;
  return [x * k, y * k];
}
let padPrev = [];
let padAimUntil = 0, padAim = 0, stickNavY = 0, stickNavX = 0;
const bumpers = createTapHold(); // LB / RB: a tap steps through the weapons; held, RB the weapon wheel, LB the chat & emote radial (main.js)

function readPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  pad = null;
  for (const p of pads) if (p && p.connected) { pad = p; break; }
  if (!pad) return null;
  const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
  const v = (i) => (pad.buttons[i] ? pad.buttons[i].value : 0);
  const now = pad.buttons.map((x) => x.pressed);
  const edge = (i) => now[i] && !padPrev[i];
  // Standard mapping (Chrome, Edge, Safari, Firefox on Windows): sticks on axes 0-3, triggers are
  // analog buttons 6/7. Some browsers/OSes expose an Xbox pad without the standard mapping:
  // triggers become axes 2 and 5 (resting at -1) and the right stick moves to axes 3/4.
  const ax = pad.axes;
  let rxRaw = ax[2] || 0, ryRaw = ax[3] || 0, lt = v(6), rt = v(7);
  if (pad.mapping !== 'standard' && ax.length >= 6 && !(pad.buttons[7] && pad.buttons[7].value > 0)) {
    rxRaw = ax[3] || 0; ryRaw = ax[4] || 0;
    lt = Math.max(0, ((ax[2] ?? -1) + 1) / 2); rt = Math.max(0, ((ax[5] ?? -1) + 1) / 2);
  }
  const [lx, ly] = radial(ax[0] || 0, ax[1] || 0, 0.16);
  const [rx, ry] = radial(rxRaw, ryRaw, 0.22);
  const out = {
    lx, ly, rx, ry,
    a: b(0), bb: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), lt: lt > 0.06 ? lt : 0, rt: rt > 0.06 ? rt : 0, back: b(8), start: edge(9), l3: b(10), r3: b(11), r3Edge: edge(11),
    up: b(12), dUpEdge: edge(12), dDownEdge: edge(13), dLeftEdge: edge(14), dRightEdge: edge(15), aEdge: edge(0), bEdge: edge(1), xEdge: edge(2), yEdge: edge(3), viewEdge: edge(8),
  };
  // left stick also navigates menus (edge-triggered when it crosses 0.6)
  const sy = ly > 0.6 ? 1 : ly < -0.6 ? -1 : 0, sx = lx > 0.6 ? 1 : lx < -0.6 ? -1 : 0;
  out.stickNav = sy !== stickNavY ? sy : 0; out.stickLR = sx !== stickNavX ? sx : 0;
  stickNavY = sy; stickNavX = sx;
  if (now.some((x) => x) || Math.abs(lx) + Math.abs(ly) + Math.abs(rx) + Math.abs(ry) > 0) { padUsedAt = performance.now(); setDevice('gamepad'); }
  padPrev = now;
  return out;
}

// Build the action state for this tick.
// view: { selfScreen: {x,y}, inVehicle, driver, armed (gun equipped), lastAim }
export function sample(view) {
  let bits = 0, mx = 0, my = 0, aim = view.lastAim || 0;
  const k = (c) => keys.has(c) || tappedKeys.has(c);
  if (k('KeyW') || k('ArrowUp')) my -= 1;
  if (k('KeyS') || k('ArrowDown')) my += 1;
  if (k('KeyA') || k('ArrowLeft')) mx -= 1;
  if (k('KeyD') || k('ArrowRight')) mx += 1;
  // car-style: gas and wheel separate axes, the wheel eased
  const kbCar = view.inVehicle && settings.kbDrive !== 'direction' && input.device === 'keyboard';
  const tNow = performance.now(), sdt = Math.min(0.1, Math.max(0, (tNow - kbSteerAt) / 1000));
  kbSteerAt = tNow;
  kbSteer = kbCar ? easeSteer(kbSteer, mx, sdt) : 0;
  if (kbCar) { bits |= IN.TANK; mx = kbSteer; } else if (mx || my) {
    const l = Math.hypot(mx, my);
    const mag = (walkToggle || k('ControlLeft') || k('AltLeft')) && !view.inVehicle ? 0.55 : 1;
    mx = (mx / l) * mag; my = (my / l) * mag;
  }
  if (k('ShiftLeft') || k('ShiftRight')) bits |= IN.SPRINT;
  if (k('Space')) bits |= IN.DIVE;
  if (k('KeyE')) bits |= IN.ACTION;
  if (k('KeyF') || k('Enter')) bits |= IN.VEHICLE;
  if (k('KeyQ')) bits |= IN.THROW;
  if (k('KeyR')) bits |= IN.RELOAD;
  if (k('KeyH')) bits |= IN.HORN;
  if (k('KeyL')) bits |= IN.LIGHT; // flashlight on / off
  if (k('KeyG')) bits |= IN.DANCE; // dance (the next move each press: server dance.js)
  if (view.air) {   // at the controls of an aircraft (shared/flight.js): Space climbs, Shift descends
    bits &= ~(IN.DIVE | IN.SPRINT);
    if (k('Space')) bits |= IN.CLIMB;
    if (k('ShiftLeft') || k('ShiftRight')) bits |= IN.DESCEND;
  }
  if (tabNext) { bits |= IN.NEXTW; tabNext = false; }   // (a tap of Tab, let go: the next weapon)
  if (mouse.wheel > 0) bits |= IN.NEXTW;
  if (mouse.wheel < 0) bits |= IN.PREVW;
  mouse.wheel = 0;
  pressedOnce.clear();
  tappedKeys.clear();

  // mouse: the cursor is the aim, while the right button is held (the gun up, pointed at it) or as you fire; otherwise
  // you face where you walk, the gun down - as on a pad (the owner, 11-23: "you used to only hold up the weapon when you
  // were aiming ... hold right click"; it was twin-stick since 11-13, the gun up whenever the mouse had moved)
  if (input.device === 'keyboard' && view.selfScreen) {
    const cursorAim = Math.atan2(mouse.y - view.selfScreen.y, mouse.x - view.selfScreen.x);
    if (mouse.down || mouse.clicked || mouse.rdown) { aim = cursorAim; bits |= IN.AIMING; }
    if (mouse.down || mouse.clicked) bits |= IN.FIRE;
    if (mouse.rdown && !view.inVehicle) bits |= IN.BLOCK;
  }
  mouse.clicked = false;

  const p = readPad();
  input.menuNav = 0; input.menuLR = 0; input.menuSelect = false; input.menuBack = false; input.padStart = false; input.padCall = false; input.padPhone = false;
  // the bumpers' weapon wheel (client/main.js): wheelHold when a hold opens it, wheelHeld while it's held, wheelRelease
  // when that bumper is let go (each -1 LB, 1 RB or 0)
  const bump = p ? bumpers.step(p.lb, p.rb, performance.now()) : { tap: 0, hold: 0, release: 0 };
  input.wheelHold = bump.hold; input.wheelRelease = bump.release; input.wheelHeld = p ? bumpers.held : 0;
  input.padLB = bump.tap < 0 || bump.hold < 0;   // (LB pressed, a tap or held: the death screen's cancel)
  input.menuTab = bump.tap || 0;   // (a tap of LB / RB: a menu's previous / next page - the debug menu's categories)
  input.padAxes = p ? { lx: p.lx, ly: p.ly, rx: p.rx, ry: p.ry, lt: p.lt, rt: p.rt } : null; // the raw sticks and triggers (the city map zooms and pans with them)
  input.padX = !!(p && p.xEdge); input.padY = !!(p && p.yEdge); input.padRight = !!(p && p.dRightEdge); input.padView = !!(p && p.back); input.padViewEdge = !!(p && p.viewEdge);
  if (p) {
    if (p.dUpEdge) input.menuNav = -1;
    if (p.dDownEdge) input.menuNav = 1;
    if (p.stickNav) input.menuNav = p.stickNav;
    if (p.dLeftEdge) input.menuLR = -1;
    if (p.dRightEdge) input.menuLR = 1;
    if (p.stickLR) input.menuLR = p.stickLR;
    if (p.aEdge) input.menuSelect = true;
    if (p.bEdge) input.menuBack = true;
    if (p.start) input.padStart = true;
    if (p.dDownEdge) input.padCall = true;
    if (p.dLeftEdge) input.padPhone = true;
    const driving = view.driver && (settings.padDrive !== 'stick' || !!view.air);   // (flying: the stick points the way, RT / LT climb and descend, R3 fires)
    if (view.air) { mx = p.lx; my = p.ly; if (p.rt > 0.3) bits |= IN.CLIMB; if (p.lt > 0.3) bits |= IN.DESCEND; }
    else if (driving && (input.device === 'gamepad' || p.lx || p.rt || p.lt)) {
      // (only while the pad is what you're driving with: a pad left plugged in, untouched, zeroed the keyboard's gas
      // every frame - the owner, 12-02: "driving on the keyboard (pressing the arrow keys or WASD) doesnt drive the
      // vehicle anymore" after switching back and forth)
      // GTA1/2-style car controls: RT gas, LT brake / reverse, left stick steers, A handbrake.
      // The right stick aims drive-by fire and R3 (clicking it) shoots (padFires below).
      bits |= IN.TANK;
      mx = p.lx; my = -(p.rt - p.lt);
    } else if (Math.abs(p.lx) + Math.abs(p.ly) > 0) { mx = p.lx; my = p.ly; }
    if (p.a) bits |= IN.DIVE;
    if (p.bb) bits |= view.arena ? IN.SPRINT : IN.ACTION;   // (in a car soccer match B is the boost: shared/controls.js boost)
    if (p.x) bits |= IN.VEHICLE;
    if (p.y) bits |= IN.THROW;
    if (bump.tap < 0) bits |= IN.PREVW;
    if (bump.tap > 0) bits |= IN.NEXTW;
    if (p.r3Edge && !driving) bits |= IN.RELOAD; // (at the wheel R3 is the drive-by's trigger; an empty gun reloads itself)
    if (p.up) bits |= view.inVehicle ? IN.HORN : IN.LIGHT; // D-pad up: horn / siren in a vehicle, the flashlight on foot
    if (p.l3 && !view.inVehicle) bits |= IN.DANCE; // L3 (click the left stick): dance
    if (view.inVehicle) { if (!driving && !view.air && p.lt > 0.4) bits |= IN.DIVE; if (view.horse && (driving ? p.rt > 0.95 : Math.hypot(p.lx, p.ly) > FULL_STICK)) bits |= IN.SPRINT; } // stick-drive mode: LT = handbrake; on a horse RT all the way down (the stick all the way out, stick-driving) gallops
    else if (p.lt > 0.4) bits |= IN.BLOCK;
    else if (Math.hypot(p.lx, p.ly) > FULL_STICK) bits |= IN.SPRINT;  // no run button on a pad: the stick all the way out sprints
    const rmag = Math.hypot(p.rx, p.ry);
    if (rmag > 0.15) { padAim = Math.atan2(p.ry, p.rx); padAimUntil = performance.now() + 450; }
    if (performance.now() < padAimUntil) { aim = padAim; bits |= IN.AIMING; }
    // the right stick only aims: RT fires (R3 at the wheel), the stick's outer ring only with Settings' option
    if (padFires(p, driving, settings.padStickFire)) { bits |= IN.FIRE; if (!(bits & IN.AIMING) && view.armed) { bits |= IN.AIMING; aim = view.lastAim || 0; } }
  }

  if (input.device === 'touch') {
    if (Math.abs(touch.lx) + Math.abs(touch.ly) > 0.04) { mx = touch.lx; my = touch.ly; }
    const tb = touch.btn, tt = touch.tapped;
    // FIRE: a tap at the auto-target, a drag aims and fires while held; AIM the same without firing (shared/input.js)
    const held = touch.rOn && Math.hypot(touch.rx, touch.ry) > 0.2;
    const tf = { fire: tb.has('fire') || tt.has('fire'), stick: held ? touch.aim : null, ring: touch.firing, last: touch.aim, lastAt: touch.aimAt };
    const ta = touchAim ? touchAim(tf, view, performance.now()) : { bits: (tf.fire || tf.ring ? IN.FIRE : 0) | (held ? IN.AIMING : 0), aim: touch.aim };   // (till the touch controls' module is in)
    bits |= ta.bits; if (ta.bits & IN.AIMING) aim = ta.aim;
    if (((held && touch.guard) || tb.has('block')) && !view.inVehicle) bits |= IN.BLOCK;   // (the stick held short of its ring, or BLOCK: the guard; FIRE from it, a blow - server players.js)
    if ((!view.inVehicle || view.horse) && (Math.hypot(touch.lx, touch.ly) > FULL_STICK || tb.has('sprint'))) bits |= IN.SPRINT;
    else if (view.arena && tb.has('sprint')) bits |= IN.SPRINT;   // (car soccer: the BOOST button, held)  // (nor on touch: the thumb all the way out; on a horse GALLOP too)
    if (tb.has('dive') || tt.has('dive')) bits |= IN.DIVE;
    if (tb.has('action') || tt.has('action')) bits |= IN.ACTION;
    if (tb.has('vehicle') || tt.has('vehicle')) bits |= IN.VEHICLE;
    if (tb.has('throw') || tt.has('throw')) bits |= IN.THROW;
    if (tt.has('nextw')) bits |= IN.NEXTW;
    if (tt.has('reload')) bits |= IN.RELOAD;
    if (tb.has('horn') || tt.has('horn')) bits |= IN.HORN;
    if (tb.has('light') || tt.has('light')) bits |= IN.LIGHT;
    if (tb.has('climb')) bits |= IN.CLIMB;
    if (tb.has('descend')) bits |= IN.DESCEND;
    tt.clear();
  }
  const ml = Math.hypot(mx, my);
  if (ml > 1 && !(bits & IN.TANK)) { mx /= ml; my /= ml; } // tank: steer and gas are independent axes
  if (bits || mx || my) input.activeAt = performance.now();
  return { bits, mx, my, aim };
}

export function takeNumberPick() { const n = numberPick; numberPick = null; return n; }
export function mouseScreen() { return mouse; }
// touch aiming (the stick, FIRE's auto-target: shared/touchcontrols.js touchAim), handed over when the touch controls load
let touchAim = null;
export function setTouchAim(fn) { touchAim = fn; }
export function touchAimState() { return { on: touch.rOn, firing: touch.firing, aim: touch.aim, recent: performance.now() - touch.aimAt < 1200 }; }
// on-screen elements other than #tbtns (e.g. tapping the weapon box) can press a touch action
export function virtualTap(name) { touch.tapped.add(name); }

// Title screen / menus before the game loop is running: read only the pad's menu edges.
export function pollPadForMenus() {
  input.menuNav = 0; input.menuLR = 0; input.menuSelect = false; input.menuBack = false; input.padStart = false;
  const p = readPad();
  input.padX = !!(p && p.xEdge); input.padY = !!(p && p.yEdge);
  if (!p) return false;
  if (p.dUpEdge) input.menuNav = -1;
  if (p.dDownEdge) input.menuNav = 1;
  if (p.stickNav) input.menuNav = p.stickNav;
  if (p.dLeftEdge) input.menuLR = -1;
  if (p.dRightEdge) input.menuLR = 1;
  if (p.stickLR) input.menuLR = p.stickLR;
  if (p.aEdge) input.menuSelect = true;
  if (p.bEdge) input.menuBack = true;
  if (p.start) input.padStart = true;
  return true;
}
