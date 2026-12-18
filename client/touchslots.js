// The touch controls by slots (UI-2). shared/controls.js says what each slot holds for what you're doing (TOUCH_STATES,
// touchSlots); this places them for the screen - a phone on its side or upright, a short screen, a tablet, the safe
// areas - and draws each with its icon and label. Every action has one button in index.html's #tbtns (client/input.js
// binds them, client/hud.js pulses the one the prompt names); a button shows only while a slot holds it.
// Loaded the first time the touch controls are used (client/main.js); test/hudpage.js places them the same way.
import { touchSlots, TOUCH_STATES, pickTarget, mountOf } from '../shared/touchcontrols.js';
import { HOSE_LEN } from '../shared/rules-page.js';
export { touchAim } from '../shared/touchcontrols.js';
import { setHose, faceOf, faceHtml } from './touchicons.js';   // (the faces: a symbol or a word - the hint strips draw the same)
export { iconOf } from './touchicons.js';

// where each slot sits, at a phone's 390 px short side: its centre in from the right and up from the bottom (inside the
// safe areas) and its size (the owner, 11-03: "cleaner, more consistent" - on tidy arcs round the aim stick, the way
// mobile shooters lay them out). The aim stick stays where and how big it was. Direction A (the owner's SNES pad,
// 11-12): FIRE and ACT 76, ROLL and the vehicle button 68 on a phone on its side - ROLL and the vehicle button a little
// further round the arc than before to make room - and upright 60 (the tight cluster has no room for 68 between ACT,
// FIRE and the context row: test/touchslots.test.js); the context slots C1 / C2, the switches U1-U4 52. On its side: FIRE
// and ACT on the inner arc round the stick, ROLL, the vehicle button, C1 and C2 on the outer one - its middle left out
// where it would cross the middle of the screen - the weapon card over the stick, and the switches (FIRE ON, COP CAR,
// LIGHT, ITEMS) in a row along the top of it, under the HUD's plate and buttons. Upright one tight cluster round the
// stick (the owner, 11-06: "the buttons on the bottom right are really spread out far, like the fire on and off button
// is really far away"): FIRE ON beside the stick under FIRE, ACT over the stick, ROLL between them, the weapon card, C1
// and C2 in a row above, the vehicle button and the switches in two short columns up the right edge (the left half is
// the move stick's, the middle the view's: nothing wider fits). Kept clear of each other, of the left 40%, of the middle
// (you) and inside the safe areas (test/touchslots.test.js, acticons.test.js; the HUD: test/hudlayout.test.js). wp, the
// weapon button (UI-6): the HUD's weapon plate as a card. The owner, 11-14 ("the act or look button overlaps the other
// button so it's a little too close together"): no two touch - 6 px clear between any two at every size, 12 round ACT
// (its pulse ring stands 5 px out); upright ROLL and BLOCK (C1) up the left of the cluster over FIRE, ACT over the stick
// clear of ROLL, C2 and the vehicle button over it, the weapon card and the switches above; on its side C1, C2 and the
// switches' row a little further apart (test/hudlayout.test.js).
export const GEO = {
  land: { stick: [88, 88, 132], fire: [196, 92, 64], act: [166, 172, 64], roll: [252, 40, 52], car: [282, 98, 52], c1: [204, 236, 48], c2: [144, 240, 48],
    wp: [70, 214, 76, 44], u4: [32, 300, 48], u3: [92, 300, 48], u2: [152, 300, 48], u1: [212, 300, 48] },
  // upright, the owner's pick of 11-27 (Option A of the portrait mockups: "corners and a right-hand arc"): the stick a
  // little up from the corner, an arc round its left and top - FIRE, BLOCK (C1), ROLL, the weapon card - ACT (and what
  // takes its place: GET IN, EXIT...) under FIRE, FIRE ON under the stick; the rarer ones (C2 - RELOAD, CLIMB -, the
  // vehicle button beside ACT, LIGHT, COP CAR) in one column up the right edge; BAG off the street (the hub's MENU has
  // it: u1 null). The prompt's one home just above the thumbs, chat and the emotes over the move stick on the left.
  port: { stick: [72, 124, 116], fire: [179, 128, 64], c1: [154, 190, 48], roll: [103, 224, 52], wp: [39, 227, 56, 48], act: [155, 55, 64], u4: [72, 32, 48],
    c2: [26, 284, 48], car: [26, 344, 52], u2: [26, 404, 48], u3: [26, 460, 48], u1: null },
};
export const CHAT_TOP = 174;   // (upright: the chat button's top over the move stick's rest - style.css #b-talk: max(84, the safe bottom + 66) + 174 px from the bottom)
export const MIN_TAP = 48;   // (the smallest a button gets: on a 360-px phone a 52 is 48 - the room the cluster has, the middle kept clear)
export const MIN_SW = 44;    // (the switches - ITEMS, LIGHT, COP CAR, FIRE ON - and the weapon card: the touch guideline's 44; on a 360-px phone a 48 is 44, so the cluster keeps its gaps as it scales down)
export const LONG_MS = 450;        // (a long press: the button's name in a tip)
export const NEAR_CAR_PX = 140;    // (how near a vehicle has to be for CAR to show on foot: a little past where you can get in)
// what each button is called in its tip (its slot's label otherwise)
export const BUTTON_NAME = { HIT: 'Hit', FIRE: 'Fire', ROLL: 'Dive roll', ACT: 'Act', 'GET IN': 'Get in', 'GET ON': 'Get on', EXIT: 'Get out', OFF: 'Get off', BLOCK: 'Block', RELOAD: 'Reload', ITEMS: 'Items',
  LIGHT: 'Light', 'COP CAR': 'Call a cruiser', 'FIRE ON': 'Auto-fire: on', 'FIRE OFF': 'Auto-fire: off', HORN: 'Horn', SIREN: 'Siren', BRAKE: 'Brake', STOP: 'Stop', GALLOP: 'Gallop', BOOST: 'Boost',
  CLIMB: 'Climb', DOWN: 'Descend', THROW: 'Throw', TRICK: 'Trick', OLLIE: 'Ollie', AIR: 'Air' };
// every slot's box ({ x, y, w, h }, px from the top left) on a W x H screen; safe: the insets { t, r, b, l }
export function slotGeometry(W, H, safe = {}) {
  const port = H > W, G = port ? GEO.port : GEO.land;
  const R = W - (safe.r || 0), B = H - (safe.b || 0), out = {};
  const s = Math.min(1.3, Math.max(0.86, (port ? R - (safe.l || 0) : B - (safe.t || 0)) / 390));   // (by the room inside the safe areas)
  for (const [k, v] of Object.entries(G)) {
    if (!v) continue;   // (not on this screen: upright BAG is the hub's)
    const [dx, dy, w, h = w] = v;
    const min = k[0] === 'u' || k === 'wp' ? MIN_SW : MIN_TAP, bw = Math.max(min, Math.round(w * s)), bh = Math.max(min, Math.round(h * s));
    out[k] = { x: Math.round(R - dx * s - bw / 2), y: Math.round(B - dy * s - bh / 2), w: bw, h: bh };
  }
  return out;
}


// the slots on the page: set(flags) each frame (cheap when nothing changed), placed again when the screen turns
// ctx (the game page's): { S, CTRL, WEAPONS, VEHICLE_BY_INDEX, PF } - for tick() and target()
export function makeSlots(root = document.getElementById('tbtns'), { win = window, ctx = null } = {}) {
  const btn = {};
  for (const b of root.querySelectorAll('[data-b]')) btn[b.dataset.b] = b;
  const wpe = document.getElementById('weapon');   // (the HUD's weapon plate is the weapon button: style.css places it by --sx/y/w/h)
  if (wpe) btn.nextw = wpe;
  const touchEl = root.closest('#touch') || root.parentElement;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const safe = () => { const c = getComputedStyle(probe); return { t: parseFloat(c.paddingTop) || 0, r: parseFloat(c.paddingRight) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0 }; };
  let sig = null, cur = null, geo = null;
  function layout() {
    const W = win.innerWidth, H = win.innerHeight;
    geo = slotGeometry(W, H, safe());
    // (how far in from the right the arc reaches: the job line keeps left of it - style.css)
    document.documentElement.style.setProperty('--arc-w', `${W - Math.min(...['stick', 'fire', 'roll', 'act', 'car', 'c1', 'c2'].map((k) => geo[k].x)) + 8}px`);
    // the prompt's slot (style.css #hud-low, UI-4): on its side left of the whole arc, its foot level with ROLL's top (--u-l:
    // the stars and the vehicle's readout keep left of the switches' row); upright
    // under you, left of the utility column
    const R = document.documentElement.style, X = (ks) => Math.min(...ks.map((k) => geo[k].x)), Y = (ks) => Math.min(...ks.map((k) => geo[k].y));
    // (upright, under you - the owner, 11-14: the card was under BLOCK, its words cut off: it sits in the clear space left
    // of the columns up the edge and its foot above every button under it - BLOCK, ROLL, FIRE - so nothing can push it onto
    // them; it grows up toward you, never down into the thumb's buttons)
    if (H > W) {
      // upright (Option A, 11-27): the prompt's card just above the thumbs - left of the column up the right edge, its foot
      // above the arc and the chat buttons over the move stick (style.css: their top CHAT_TOP px over the safe bottom);
      // the hint strip straight above it
      const r = X(['c2', 'car', 'u2', 'u3']) - 8;
      const foot = Math.min(...['fire', 'c1', 'roll', 'wp', 'act', 'stick'].map((k) => geo[k].y), H - Math.max(84, (safe().b || 0) + 66) - CHAT_TOP) - 10;
      R.setProperty('--lo-r', `${W - r}px`); R.setProperty('--lo-b', `${H - foot}px`); R.setProperty('--lo-c', `${W - r}px`);
    } else { R.setProperty('--lo-r', `${W - X(['roll', 'car', 'c1', 'c2', 'act']) + 8}px`); R.setProperty('--lo-b', `${H - Y(['roll']) + 6}px`); R.setProperty('--u-l', `${W - X(['u1', 'u2', 'u3', 'u4']) + 8}px`); R.setProperty('--lo-c', `${W - X(['c1', 'roll', 'car']) + 8}px`); }   // (--lo-c: the hint strip under it, left of C1, ROLL and the vehicle button)
    if (cur) place();
  }
  function place() {
    const shown = new Set();
    for (const [slot, { a, label: l0 }] of Object.entries(cur.slots)) {
      const b = btn[a], g = geo[slot];
      if (!b || !g) continue;   // (no box for it on this screen: upright BAG - the hub's MENU has it)
      const label = a === 'firetog' ? `FIRE ${b.classList.contains('lit') ? 'ON' : 'OFF'}` : l0;   // (on or off: client/input.js showFireToggle)
      shown.add(a);
      // (in the air CLIMB and DOWN: two discs in C2 and C1, an arrow each - one container for every button)
      b.dataset.slot = slot;
      const st = b.style;
      if (a === 'nextw') { for (const k of 'xywh') st.setProperty('--s' + k, g[k] + 'px'); b.dataset.lbl = label; continue; }
      st.left = `${g.x}px`; st.top = `${g.y}px`; st.width = `${g.w}px`; st.height = `${g.h}px`;
      if (a === 'stick') { b.dataset.lbl = label; continue; }   // (the stick keeps its ring and knob)
      const f = faceOf(a, label), fk = `${f.sym || f.word}|${f.sub || ''}|${g.w}`;   // (FIRE on foot by your fire engine: HOSE - tick; ACT: the prompt's verb - client/hud.js)
      if (b.dataset.lbl !== label || b.dataset.face !== fk) {
        b.dataset.lbl = label; b.dataset.face = fk;
        b.innerHTML = faceHtml(f, g.w);
      }
      b.classList.toggle('face', slot === 'fire' || slot === 'act' || slot === 'roll' || slot === 'car');   // (the four colored discs; the rest navy switches)
      b.setAttribute('aria-label', BUTTON_NAME[label] || label);
    }
    for (const [a, b] of Object.entries(btn)) if (!shown.has(a)) { delete b.dataset.slot; b.classList.remove('on'); }
  }
  function set(f) {
    let k = '';
    for (const key in f) if (f[key]) k += key + ',';
    if (k === sig) return cur;
    sig = k; cur = touchSlots(f);
    if (f.poff) for (const sl of Object.values(cur.slots)) if (sl.a === 'vehicle') sl.label = 'OFF';   // (off a train: the vehicle button, OFF - 12-17, "the exit button is missing from trains")
    if (!geo) layout(); else place();
    return cur;
  }
  // the controls dim while they're left alone (the view comes first), and come straight back at a touch
  let idleT = 0;
  const wake = () => { touchEl.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => touchEl.classList.add('idle'), 5000); };
  win.addEventListener('touchstart', wake, { passive: true, capture: true });
  win.addEventListener('resize', () => setTimeout(layout, 30));
  win.addEventListener('orientationchange', () => setTimeout(layout, 120));
  wake();
  // a long press on a button says its name (the owner, 11-03: no words on the buttons, but learnable): a small tip
  // over it after LONG_MS while the finger stays, gone as it lifts - the press itself does what it always did
  const tip = document.createElement('div');
  tip.id = 'tbtip'; tip.className = 'hidden'; tip.setAttribute('role', 'tooltip');
  touchEl.appendChild(tip);
  let tipT = 0;
  const tipOff = () => { clearTimeout(tipT); tip.classList.add('hidden'); };
  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button[data-slot]');
    if (!b) return;
    clearTimeout(tipT);
    tipT = setTimeout(() => {
      const r = b.getBoundingClientRect(), n = b.dataset.tip || '', w = b.textContent.trim();   // (tip: the prompt it does - client/hud.js)
      if (!n || n.toUpperCase() === w.toUpperCase()) return;   // (the owner, 11-13: no tip that says the button's own word again - BLOCK held, AUTO; held buttons aren't asking)
      tip.textContent = n; tip.classList.remove('hidden');
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(8, Math.min(win.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2))}px`;
      tip.style.top = `${Math.max(8, r.top - tip.offsetHeight - 8)}px`;
    }, LONG_MS);
  }, { passive: true });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(ev, tipOff, { passive: true });
  win.addEventListener('touchend', tipOff, { passive: true });
  // a vehicle near enough to get in (on foot CAR shows only then): looked for a few times a second
  let nearAt = 0, near = false, nearOn = false;
  function nearCar(S, pe, VEHICLE_BY_INDEX) {
    const now = performance.now();
    if (now - nearAt < 250) return near;
    nearAt = now; near = false;
    let best = NEAR_CAR_PX * NEAR_CAR_PX;
    const P = S.pred && S.pred.s ? S.pred.s : pe && pe.buf && pe.buf.length ? pe.buf[pe.buf.length - 1] : null;
    if (!P) return near;
    for (const e of S.ents.values()) {
      if (e.kind !== 2 || !e.buf || !e.buf.length) continue;   // (K.VEH: a car, a boat, a horse, a bike - where the server last had it)
      const q = e.buf[e.buf.length - 1], dx = q.x - P.x, dy = q.y - P.y;
      if (dx * dx + dy * dy < best) { best = dx * dx + dy * dy; near = true; nearOn = mountOf(e.d && VEHICLE_BY_INDEX[e.d.m]) === 'on'; }   // (the nearest: how you'd get on it - shared/touchcontrols.js mountOf)
    }
    return near;
  }
  // on foot on a Firefighter shift near your engine the fire button is the hose (server/systems/firefighter.js hose:
  // within its length it sprays, a little past that it says it doesn't reach - never your weapon); the job card has the
  // engine where the server last had it (phone.js jobTarget veh: [x, y, model], while you're out of it)
  function hoseNear(S, me, VEHICLE_BY_INDEX) {
    const j = me.job, v = j && j.k === 'Firefighter' && j.veh, P = S.pred && S.pred.s;
    if (!v || !P || me.carrying || me.dead || (VEHICLE_BY_INDEX[v[2]] || {}).id !== 'firetruck') return false;
    return Math.hypot(v[0] - P.x, v[1] - P.y) <= HOSE_LEN * 2;
  }
  // the page's flags for what you're doing (in a vehicle, flying, on a board: client/main.js), each frame
  function tick(inVeh, air, board) {
    const { S, CTRL, WEAPONS, VEHICLE_BY_INDEX } = ctx, me = S.me || {}, w = WEAPONS[me.weapon] || WEAPONS.fists, b = document.body.classList;
    const wq = btn.nextw ? btn.nextw.classList : b, cv = inVeh ? S.ents.get(S.ctrlId) : null, cd = cv && cv.d && VEHICLE_BY_INDEX[cv.d.m], pe = S.ents.get(S.myPedId), driver = S.ctrlKind === CTRL.DRIVER;
    const hose = setHose(!inVeh && !air && !board && hoseNear(S, me, VEHICLE_BY_INDEX));
    return set({ hose, custody: !me.dead && (!!me.fight || !!(me.custody && me.custody.s !== 'cell')), fight: !!me.fight, home: !!S.homeIn, fish: !!me.fishing, air, inVeh, driver, arena: !!(inVeh && S.soc && S.soc.st && S.soc.st.me), horse: !!(cd && cd.horse), boat: !!(cd && cd.kind === 'boat'), items: !!(me.inv && Object.values(me.inv).some((n) => n > 0)), surf: !!(me.surf && me.surf.st), swim: !!(pe && pe.swim && !inVeh), board, carrying: !!me.carrying,
      armed: w.type !== 'melee' && w.type !== 'tool', guard: !!w.guard, shoot: w.type === 'gun' || !!(cd && driver && (cd.missiles || cd.turret)), prompt: !!me.prompt, pact: !me.dead && b.contains('p-act'), siren: !!(cd && (cd.police || cd.siren)), light: b.contains('has-light'), call: b.contains('can-call'),
      wpn: !me.dead && !wq.contains('none') && (!inVeh || wq.contains('gun')), near: !inVeh && (nearCar(S, pe, VEHICLE_BY_INDEX) || b.contains('p-off')), poff: !inVeh && b.contains('p-off'), on: inVeh ? mountOf(cd) === 'on' : nearOn });   // (client/hudinfo.js: the plate's none and gun)
  }
  // FIRE's auto-target (a tap: touchAim): the nearest person ahead in reach - at the wheel all round; none with a crate,
  // by your golf ball, on a court or a lane, fishing or on a board (the swing keeps its own aim)
  function target(veh, w) {
    const { S, WEAPONS, PF } = ctx, me = S.me, P = S.pred, mp = S.ents.get(S.myPedId);
    if (!me || !P || me.dead || me.carrying || (me.golf && me.golf.near) || me.hoops || me.bowl || (P.mods && P.mods.board) || (mp && (mp.flags & PF.FISHING))) return null;
    const wd = w || WEAPONS.fists, reach = wd.type === 'melee' ? wd.range + 34 : Math.min(420, wd.range || 360);
    return pickTarget(P.s.x, P.s.y, veh ? null : P.s.a, S.ents.values(), reach, S.myPedId, me.crew && me.crew.ids);
  }
  return { set, tick, target, layout, get state() { return cur; }, get geo() { return geo; }, states: Object.keys(TOUCH_STATES) };
}
