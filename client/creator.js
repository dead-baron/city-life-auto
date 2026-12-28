// The character creator (concept sheets CC1, CC7-CC10): loaded the first time it opens (main.js openCreator).
// Two screens in one overlay (#creator, built here):
//   'start' - a new player's first join (CC9): twelve starting looks and Random; under the one picked "Play as <name>"
//             and "Customize this character", and "New character" (a fresh one, in the creator);
//   'edit'  - the creator (CC1 / CC8 / CC7): Body, Face, Hair (and facial hair), Outfit (style chips, slot tabs, the
//             piece grid, main and trim colours, patterns, complete looks for the style), Extras (makeup, tattoos,
//             piercings, scars); My looks under the preview on every tab (CC10, the strip since 11-24: a + saves the
//             look on now under a name, a tap wears one, its ⋯ renames or deletes); Randomise, Undo, Done (wears it -
//             every way out does). A large preview turns through the eight directions with the idle animation.
//   'shop'  - a store's fitting room (ST4, task #364): the store's stock by slot and its complete outfits, tried on the
//             big preview; colours and patterns; Try on, Buy, Buy and wear (shared/wardrobe.js: stock and prices)
//   'barber'- the barbershop's or the salon's chair (ST3): Cut, Colour, Beard, Moustache, priced, then Confirm
// Mouse, touch and the pad: the d-pad / stick moves the focus to the nearest control that way, A presses it, left /
// right moves a slider, B is Done. The server checks every look (server/systems/looks.js): you wear what you own (the
// Outfit tab's Owned / All: CC1, CC7's padlocks), the body and face change at the mirror at home, the hair at a
// barber; a new player's first session is free.
import * as LK from '../shared/look.js';
import * as WD from '../shared/wardrobe.js';
import { NAME } from '../shared/names.js';
import { person, POSES } from './art2/people.js';
import { packGBuf, downsample2 } from './art2/gbuf.js';

let C = null;            // main.js's hooks { send, openOverlay, closeOverlay, topOverlay, sfx, toast }
let root = null;
let look = null, hist = [], mode = 'edit', tab = 'body';
let dir = 0, fr = 0, animT = 0, raf = 0;
// (U15, the owner 10-08: "preview idles, sitting and actions") the preview's pose - the ▶ button steps through them: what
// you'd look like walking, running, sitting, kneeling, with your hands up, throwing a punch, fishing
const PREV_POSES = [['idle', 'Standing', 520], ['walk1', 'Walking', 130], ['walk2', 'Running', 100], ['sit', 'Sitting', 600], ['kneel', 'Kneeling', 600], ['handsup', 'Hands up', 600], ['punch', 'A punch', 110], ['fish', 'Fishing', 400]];
let poseI = 0;
let state = { cur: null, picked: true, saved: [] };
let outStyle = '', outSlot = 'top', outBase = null, ctarget = 'c', hairLen = 'all';
let startPick = 0, startRandomSeed = 1, renaming = -1, mineMenu = -1, naming = false, focusEl = null, seedN = 1, wheelSel = 0;
let myName = null;   // (the starting screen's "Your name", as typed: sent with the look - the owner, 12-01: "a chance to create your character and name yourself")
let outView = 'owned', shop = null, shopTab = 'outfits', shopSel = 0, hairTab = 'cut', doneWarnAt = 0;
let jacketOff = null;   // the jacket taken off to see the top under it (the fitting room, the Outfit tab): the toggle puts it back
// The debug wardrobe (task #336, the owner 2026-10-10; opened as mode 'dev' from the debug menu, dev mode only): the
// creator with every piece in the game - the police's issued kit too - and every body, face and hair option, nothing
// locked; Done wears the look and Save keeps it, and either way its pieces go into your wardrobe (the dev command
// 'wardrobe': server/systems/looks.js devWardrobe, which the server takes only in dev mode). For testing, not release.
let devWear = false;
const devSend = (extra) => C.send({ t: 'dev', c: 'wardrobe', look: code(), ...extra });

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const code = (L = look) => LK.encodeLook(L);
const clone = (L) => LK.decodeLook(LK.encodeLook(L));
const newSeed = () => ((Date.now() & 0xfffff) * 4099 + (seedN++) * 7919) >>> 0;

// The starting look as U18 draws it: the row of round stages (the picked one lit from above, its name on a plate), the
// dashed "+ New character" card at its end, and under it the big gold-edged "Play as" and "Customize this character"
const SHIRT = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='-1 -1 14 13' shape-rendering='crispEdges'%3E%3Cpath d='M3 0h2v1h2V0h2l3 3-2 2-1-1v7H3V4L2 5 0 3z' fill='%23e8eef8' stroke='%23070b16' stroke-width='1'/%3E%3Cpath d='M5 1h2v1H5z' fill='%237f8db0'/%3E%3C/svg%3E")`;
const START_CSS = `#creator.cc-start .cc-left, #creator.cc-start .cc-foot, #creator.cc-start .cc-tabs { display: none; }
#creator.cc-start .cc-panel { height: auto; max-height: 100%; }
#creator.cc-start .cc-page { display: flex; flex-direction: column; gap: var(--s3); touch-action: auto; }
#creator .cc-stages { display: flex; gap: var(--s2); overflow-x: auto; overflow-y: hidden; padding: var(--s2) 6px 10px; scroll-snap-type: x proximity; background: var(--navy); border: 2px solid var(--gold-a); border-radius: var(--r2); }
#creator .cc-stage { position: relative; flex: 0 0 164px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: var(--s1); padding: var(--s4) var(--s1) var(--s2); min-height: 300px; background: var(--shade); border: 2px solid var(--line); border-radius: var(--r2); color: var(--dim); font: 600 var(--fs-1) var(--ui); cursor: pointer; scroll-snap-align: center; touch-action: manipulation; overflow: hidden; transition: border-color var(--t1) var(--ease), background var(--t1) var(--ease); }
#creator .cc-stage .cc-th { position: relative; width: 150px; height: 230px; border-radius: 0; }
#creator .cc-stage:not(.on) .cc-th { filter: brightness(.6) saturate(.8); }
/* a portrait not drawn yet: a silhouette (head and shoulders) that pulses until it's there - The Barista blank at 2 s
   on a slow machine (12-01) */
#creator .cc-th:not(.ok) { background: var(--shade); clip-path: polygon(40% 8%, 60% 8%, 66% 16%, 66% 30%, 60% 38%, 56% 40%, 56% 44%, 76% 50%, 84% 62%, 84% 100%, 16% 100%, 16% 62%, 24% 50%, 44% 44%, 44% 40%, 40% 38%, 34% 30%, 34% 16%); animation: cc-wait 1.1s steps(3) infinite alternate; }
@keyframes cc-wait { from { opacity: .45; } to { opacity: 1; } }
#creator .cc-stage.on { border-color: var(--gold); background: var(--pick), var(--shade); box-shadow: 0 0 0 2px var(--ink), 0 0 0 5px var(--gold-a); color: var(--cream); }
#creator .cc-stage.on::before { content: ''; position: absolute; left: 50%; top: -4px; width: 130%; height: 84%; transform: translateX(-50%); background: var(--gold-t); clip-path: polygon(40% 0, 60% 0, 100% 100%, 0 100%); pointer-events: none; }
#creator .cc-plate { position: relative; font: 700 var(--fs-2) var(--ui); color: var(--dim); white-space: nowrap; }
#creator .cc-stage.on .cc-plate { margin-top: -10px; padding: 2px 10px; background: var(--gold); border-radius: var(--r1); box-shadow: 0 0 0 2px var(--ink); color: var(--ink); }
#creator .cc-stage .cc-q { margin: auto 0; font: 700 var(--fs-6) var(--pixel); color: var(--gold); text-shadow: var(--lift); }
#creator .cc-new { position: sticky; right: 0; z-index: 1; justify-content: center; gap: 10px; border: 2px dashed var(--cream-a); background: var(--navy); box-shadow: -6px 0 0 var(--ink); color: var(--cream); font: 700 var(--fs-2) var(--ui); }
#creator .cc-new b { font: 700 var(--fs-6)/1 var(--pixel); color: var(--gold); text-shadow: var(--lift); }
#creator .cc-pick { display: flex; flex-direction: column; align-items: center; gap: var(--s2); }
#creator .cc-pick .cc-btn { width: min(520px, 100%); gap: 14px; }
#creator .cc-nm { display: flex; align-items: center; gap: var(--s2); width: min(520px, 100%); font: 700 var(--fs-2) var(--pixel); letter-spacing: 1px; color: var(--cream); }
#creator .cc-nm input { flex: 1; min-width: 0; min-height: var(--tap); padding: 0 var(--s2); font: 700 var(--fs-3) var(--ui); }
#creator .cc-pick .cc-big { min-height: 56px; font: 700 var(--fs-4) var(--pixel); letter-spacing: 2px; background: var(--gold); color: var(--ink); }
#creator .cc-tri { width: 0; height: 0; border-left: 17px solid var(--ink); border-top: 11px solid transparent; border-bottom: 11px solid transparent; }
#creator .cc-pick .cc-cust { font-size: var(--fs-3); }
#creator .cc-shirt { width: 26px; height: 24px; border: 2px solid var(--cream-a); border-radius: var(--r1); background: ${SHIRT} no-repeat 50% 50% / 18px 17px, var(--navy3); }
@media (max-height: 520px) {
  #creator .cc-stage { flex-basis: 104px; min-height: 0; padding: 6px 2px 5px; gap: 2px; }
  #creator .cc-stage .cc-th { width: 90px; height: 138px; }
  #creator .cc-stage .cc-sub { display: none; }
  #creator .cc-stage.on .cc-plate { padding: 2px 5px; margin-top: -6px; }
  #creator .cc-stage .cc-plate { max-width: 100%; font-size: var(--fs-1); white-space: normal; text-align: center; line-height: 1.05; }   /* (a phone on its side: "The Executive" cut to "he Executiv" - tools/uishots.py, 11-24) */
  #creator .cc-stage .cc-q, #creator .cc-new b { font-size: var(--fs-5); }
  #creator.cc-start .cc-note { display: none; }
  #creator .cc-pick { flex-direction: row; justify-content: center; }
  #creator .cc-pick .cc-big { min-height: var(--tap); font-size: var(--fs-3); gap: 10px; }
  #creator .cc-pick .cc-cust { font-size: var(--fs-2); gap: var(--s2); }
}
#creator .cc-count { display: inline-block; margin-right: 6px; padding: 0 6px; border-radius: var(--r1); background: var(--gold); color: var(--ink); font: 700 var(--fs-2) var(--pixel); letter-spacing: 1px; }
/* upright (UI-4): the looks two to a row, scrolling down - every one a swipe away, not one of twelve in a strip */
@media (max-aspect-ratio: 4/5) {
  #creator .cc-stages { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); overflow-x: hidden; overflow-y: auto; max-height: 56vh; scroll-snap-type: y proximity; }
  #creator .cc-stage { min-height: 0; padding: var(--s2) var(--s1); }
  #creator .cc-stage .cc-th { width: 110px; height: 168px; }
  #creator .cc-new { position: static; box-shadow: none; min-height: 120px; }
}`;

export function init(hooks) {
  C = hooks;
  root = document.createElement('div');
  root.id = 'creator';
  root.className = 'hidden overlay';
  root.innerHTML = `<div class="panel cc-panel">
    <div class="mhead"><h2 class="cc-title">CHARACTER</h2><button class="x" data-act="done" aria-label="Done">✕</button></div>
    <div class="cc-body">
      <div class="cc-left"><canvas class="cc-prev" width="168" height="216"></canvas>
        <div class="cc-turn"><button data-act="turn" data-v="1" aria-label="Turn left">⟲</button><button class="cc-zoom" data-act="zoom" aria-label="Zoom">🔍</button><button class="cc-zoom" data-act="pose" aria-label="Preview a pose">▶</button><button data-act="turn" data-v="-1" aria-label="Turn right">⟳</button></div><span class="cc-pname"></span><div class="cc-under"></div><div class="cc-mine" hidden></div></div>
      <div class="cc-right"><div class="cc-tabs"></div><div class="cc-page"></div></div>
    </div>
    <div class="cc-foot"></div>
  </div>`;
  const host = document.getElementById('game') || document.body;
  host.appendChild(root);
  const css = document.createElement('style'); css.textContent = START_CSS; document.head.appendChild(css);   // (the starting look's, U18: only here)
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !root.contains(b)) return;
    act(b.dataset.act, b.dataset.v, b);
  });
  // the height slider: the preview follows the drag (the page isn't rebuilt under the finger); one undo step a drag
  root.addEventListener('input', (e) => {
    if (e.target.dataset.act === 'myname') { myName = e.target.value; return; }
    if (e.target.dataset.act !== 'height') return;
    if (heightFrom === null) heightFrom = code();
    const L = clone(look); L.body.height = Number(e.target.value); look = LK.validLook(L) || look;
    drawPreview();
    const lab = e.target.closest('.cc-row')?.querySelector('.cc-lab b'); if (lab) lab.textContent = LK.HEIGHT_NAMES[look.body.height];
  });
  root.addEventListener('change', (e) => { if (e.target.dataset.act === 'height') { commitHeight(); renderPage(); } });
  // a drag across the preview turns it (a direction each 28 px)
  const pv = root.querySelector('.cc-prev');
  let dragX = null;
  pv.style.touchAction = 'pan-y';
  pv.addEventListener('pointerdown', (e) => { dragX = e.clientX; lastTouch = performance.now(); });
  pv.addEventListener('pointermove', (e) => {
    if (dragX === null) return;
    const d = e.clientX - dragX;
    if (Math.abs(d) >= 28) { dir = (dir + (d > 0 ? 1 : -1) + 8) % 8; dragX = e.clientX; lastTouch = performance.now(); drawPreview(); }
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) pv.addEventListener(ev, () => { dragX = null; });
  root.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT' && e.target.type === 'text' && e.key === 'Enter') { e.preventDefault(); act(e.target.dataset.enter || 'sv-save'); } });
}

// ---- opening and closing -------------------------------------------------------------------------------------------
export function open(m = 'edit', st = null) {
  if (st) state = st;
  devWear = m === 'dev';
  if (devWear) m = 'edit';
  mode = m; zoomSet = null; jacketOff = null;
  const cur = state.cur && LK.decodeLook(state.cur);
  look = cur || LK.starterFor(0);
  hist = []; renaming = -1; mineMenu = -1; naming = false; myName = null;
  if (mode === 'start') { startPick = 0; look = clone(LK.STARTERS[0].look); }
  if (mode === 'wheel') { wheelSel = Math.max(0, (state.saved || []).findIndex((s) => s.c === state.cur)); const s = (state.saved || [])[wheelSel]; if (s) look = LK.decodeLook(s.c) || look; }
  tab = 'body'; outBase = null; doneWarnAt = 0;
  outView = 'all';   // (everything shown, what isn't yours padlocked with its store - the owner, 11-17)
  if (mode === 'shop' || mode === 'barber') { shop = state.shop || shop; if (!shop) { mode = 'edit'; } }
  if (mode === 'shop') { shopSel = 0; const t = shopTabs(); shopTab = t.length ? t[0][0] : 'outfits'; }
  if (mode === 'barber') hairTab = 'cut';
  if (mode === 'edit') C.send({ t: 'look', a: 'get' });   // (fresh: what you own, and whether you're at home)
  if (C.topOverlay() !== 'creator') C.openOverlay('creator');
  render();
  setFocus(null);
  loop();
}
export function onState(st) {
  state = st;
  if (C.topOverlay() !== 'creator') return;
  if (mode === 'wheel') {   // (the list may have changed under the wheel: keep the pick in range and on show)
    const sv = state.saved || [];
    wheelSel = Math.min(wheelSel, Math.max(0, sv.length - 1));
    const L = sv[wheelSel] && LK.decodeLook(sv[wheelSel].c);
    if (L) look = L;
    render();
  } else if (mode === 'shop' || mode === 'barber') render();
  else if (mode === 'edit' && !(document.activeElement && document.activeElement.tagName === 'INPUT' && root.contains(document.activeElement))) renderPage();   // (what you own, whether you're at home)
}
// why Done didn't put the look on, said in the creator itself (on the title screen there's no HUD for a toast - the owner,
// 11-17: "character still doesn't change when you press done in the main menu")
function sayWhy(t) {
  const foot = root && root.querySelector('.cc-foot');
  if (!foot) return;
  let el = root.querySelector('.cc-why');
  if (!el) { el = document.createElement('div'); el.className = 'cc-why'; el.setAttribute('role', 'alert'); foot.parentNode.insertBefore(el, foot); }
  el.textContent = t;
  el.style.cssText = 'padding:var(--s2) var(--s3);margin:0 var(--s3);background:var(--panel-bg);color:var(--gold-hi);border:2px solid var(--gold);text-align:center';
}
function close(apply) {
  let sent = false;   // (a look put on by this close)
  { const w = root && root.querySelector('.cc-why'); if (w) w.remove(); }
  // (the name typed on the starting screen goes with the look; one the server won't have - taken, too short - it says so
  // in a toast and the name you were given stays: Settings changes it)
  if (apply && !devWear && myName !== null) { const n = myName.trim(); if (n.length >= NAME.min && C.name && n !== C.name()) C.send({ t: 'name', name: n }); }
  myName = null;
  if (mode === 'wheel' || mode === 'shop' || mode === 'barber') apply = false;   // (the wheel puts a look on with Apply; a store sells it)
  if (apply && look && devWear) devSend({});
  else if (apply && look) {
    // Done with locked pieces in the look (previewed from All - the owner, 11-17: "it should change things that you have
    // unlocked; stuff you haven't unlocked lets you preview, but it should be clear you can't go into the game with it"):
    // what's yours goes on, each locked piece is left off (the slot back to what you wore, if it's yours and fits, else
    // a basic), and the creator says which and where they're sold - Done again closes
    if (!state.free && !devWear) {
      const no = WD.unowned(state.own || [], look);
      if (no.length) {
        const cur = state.cur && LK.decodeLook(state.cur), base = look.body.base, L = clone(look);
        const keep = (it) => it && it.id && owned(it.id) && LK.PIECES[it.id] && LK.fits(LK.PIECES[it.id], base) ? it : null;
        const basic = (slot) => { const P = WD.BASICS.map((id) => LK.PIECES[id]).find((q) => q && q.slot === slot && LK.fits(q, base)); return P ? { id: P.i, c: P.c, t: P.t, p: P.d.p || 0 } : null; };
        for (const sl of LK.SLOTS) { const it = L.outfit[sl]; if (it && it.id && no.includes(it.id)) L.outfit[sl] = keep(cur && cur.outfit[sl]) || basic(sl); }
        if (L.outfit.set && !no.includes(L.outfit.set.id)) { /* (a set covers top and bottoms: kept as is) */ }
        else if (!L.outfit.top && !L.outfit.set) L.outfit.top = basic('top');
        if (!L.outfit.bottoms && !L.outfit.set) L.outfit.bottoms = basic('bottoms');
        look = L;
        const names = no.map((id) => LK.PIECES[id] && LK.PIECES[id].name).filter(Boolean), S0 = WD.STORES[WD.sellerOf(no[0])];
        if (!problem(look)) C.send({ t: 'look', a: 'set', c: code(), title: onTitle() ? 1 : 0 });
        render();
        sayWhy(`🔒 Not yours yet, left off: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}${S0 ? ` - ${S0.name} sells ${names.length > 1 ? 'them' : 'it'}` : ''}. Everything else is on.`);
        doneWarnAt = performance.now();
        return;
      }
    }
    const why = problem(look);
    if (!why) {
      sent = true;
      C.send({ t: 'look', a: 'set', c: code(), title: onTitle() ? 1 : 0 });
      // (Done wears it - nothing else to save; the owner, 11-15: a player could think "Add to Saved" was needed first)
      if (state.cur && code() !== state.cur && C.toast) C.toast('New look on. (The + under the picture keeps a copy to switch back to.)', 'good');
    }
    else if (performance.now() - doneWarnAt > 4000) { doneWarnAt = performance.now(); sayWhy(`${why} Done again: leave as you were.`); if (C.toast && !onTitle()) C.toast(`${why} (Done again: leave as you were.)`, 'warn'); return; }
  }
  // (left with no look chosen yet - the starting picker's x, Esc, a look it couldn't wear: you play as the look you
  // were given. A new character waits unseen for its train till its look is chosen - server/systems/ftue.js wait - so
  // leaving the picker has to choose: with nothing said the page was left looking at an empty platform. Not from the
  // title: PLAY asks again)
  if (!sent && !devWear && state && state.picked === false && state.cur && !onTitle()) C.send({ t: 'look', a: 'set', c: state.cur, title: 0 });
  cancelAnimationFrame(raf); raf = 0;
  if (C.topOverlay() === 'creator') C.closeOverlay('creator');
}
// why the look being edited can't be worn now (the server says the same: looks.js refusal); null: it can
const owned = (id) => !!state.free || devWear || WD.owns(state.own || [], id);
// the title screen's CHARACTER: the character creator - body, face and hair change freely there (the owner, 11-17: "customize
// your character and have it commit in the main menu"); clothes still from your wardrobe
const onTitle = () => { const t = document.getElementById('title'); return !!t && !t.classList.contains('hidden'); };
function problem(L) {
  const cur = !state.free && !devWear && state.cur && LK.decodeLook(state.cur);
  if (!cur) return null;
  const c = WD.changes(cur, L);
  if (onTitle()) { c.body = false; c.hair = false; }
  if (c.body && !state.home) return 'Your body, face, makeup and tattoos change at the mirror at home.';
  if (c.hair && !(state.home && cur.body.base !== L.body.base)) return 'Hair and facial hair change at a barbershop or a hair salon.';
  const no = WD.unowned(state.own || [], L);
  if (!no.length) return null;
  const S = WD.STORES[WD.sellerOf(no[0])];
  return `You don't own the ${LK.PIECES[no[0]].name} yet${S ? ` - ${S.name} sells it` : ''}.`;
}
const lockTag = (id) => { const S = WD.STORES[WD.sellerOf(id)]; return `<span class="cc-lock">🔒 ${S ? `${S.icon} ${esc(S.name)}` : ''}</span>`; };
export const isOpen = () => !!root && !root.classList.contains('hidden');

// ---- the look being edited ----------------------------------------------------------------------------------------------
function setL(fn, record = true) {
  const before = code();
  const L = clone(look);
  fn(L);
  const v = LK.validLook(L);
  if (!v) return;
  if (code(v) === before) return;
  if (record) { hist.push(before); if (hist.length > 60) hist.shift(); }
  look = v;
  if (look.outfit.jacket) jacketOff = null;   // (a jacket on again - this one or another: nothing left to put back)
  if (mode === 'start') { mode = 'edit'; }
  drawPreview();
  renderPage();
}
let heightFrom = null;
function commitHeight() { if (heightFrom !== null && heightFrom !== code()) { hist.push(heightFrom); } heightFrom = null; }

// ---- figures: the preview and the thumbnails, in the game's own pixels -----------------------------------------------------
// The owner, 2026-10-09: "let's have you editing the player with what you look like in the actual game" (06:52); "it
// should be zoomed out to about that size you would see in game maybe a little closer" (07:10). So every figure here is
// the game's own sprite: the figure cast at 1 px per world px (people.js, as art2/game/peds.js asks for it), turned into
// art pixels (2 x 2 world px) by the downsample the game's bake uses (gbuf.js downsample2), and drawn at a whole number
// of screen pixels per art pixel: the preview two and a half times as big as in the game (the magnifier doubles it), a
// figure's thumbnail at 3 CSS px per art pixel, a head's at up to 5. Nothing is drawn finer than the game draws it.
const ART = new Map();      // code -> art app (a few dozen at most)
function art(L) {
  const k = code(L);
  let A = ART.get(k);
  if (!A) { A = LK.lookArt(L, { code: k }); ART.set(k, A); if (ART.size > 200) ART.delete(ART.keys().next().value); }
  return A;
}
const dpr = () => Math.max(1, Math.min(4, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
// a look's sprite as the game draws it (region 'head': the head and shoulders only), on a canvas one pixel an art pixel;
// each kept (bounded), so a turn or the idle's second frame is a blit after the first time
const SPR = new Map();
function sprite(L, d = 0, f = 0, region = null, pose = 'idle') {
  const k = code(L) + '|' + d + '|' + f + '|' + (region || '') + '|' + pose;
  let S = SPR.get(k);
  if (S) { SPR.delete(k); SPR.set(k, S); return S; }
  let D = null;
  try { D = downsample2(packGBuf(person(art(L), d, pose, f, region ? { tight: true, region } : { tight: true }))); } catch (e) { console.warn('[creator] figure', e); }
  const cv = document.createElement('canvas');
  cv.width = D && D.w ? D.w : 1; cv.height = D && D.h ? D.h : 1;
  if (D && D.w && D.h) { const c2 = cv.getContext('2d'), id = c2.createImageData(D.w, D.h); id.data.set(D.p0.subarray(0, D.w * D.h * 4)); c2.putImageData(id, 0, 0); }
  S = { cv, w: cv.width, h: cv.height, ax: D ? D.ax : 0, ay: D ? D.ay : 0 };
  SPR.set(k, S);
  if (SPR.size > 400) SPR.delete(SPR.keys().next().value);
  return S;
}
// CC1's plinth under the figure, in art pixels (s screen px each) round (cx, top): a round stone top lit from the front
// left, its rim a step darker, a dark outline; the figure's shadow on it
const STONE = { top: '#5d6272', lit: '#737889', rim: '#41444f', rimDk: '#33353e', line: '#1d1f27', shade: 'rgba(12,14,24,.45)' };
function plinth(c2, cx, top, s, wArt) {
  const rx = wArt / 2, ry = Math.max(3, Math.round(wArt * 0.24)), rim = Math.max(2, Math.round(wArt * 0.12)), n = Math.ceil(rx) + 1;
  const at = (i, j, col) => { c2.fillStyle = col; c2.fillRect(cx + i * s, top + j * s, s, s); };
  const inTop = (i, j) => { const u = (i + 0.5) / rx, v = (j + 0.5) / ry; return u * u + v * v <= 1; };
  const inAll = (i, j) => inTop(i, j) || (Math.abs(i + 0.5) <= rx && j >= 0 && inTop(i, Math.max(-ry, j - rim)));
  for (let j = -ry - 1; j <= ry + rim + 1; j++) for (let i = -n; i < n; i++) {
    if (inAll(i, j)) {
      if (inTop(i, j)) at(i, j, !inTop(i, j - 1) || (!inTop(i - 1, j) && i < 0) ? STONE.lit : STONE.top);
      else at(i, j, i > rx * 0.35 || j >= ry + rim - 1 ? STONE.rimDk : STONE.rim);
    } else if (inAll(i - 1, j) || inAll(i + 1, j) || inAll(i, j - 1) || inAll(i, j + 1)) at(i, j, STONE.line);
  }
  // the shadow under the feet (the sun's from the front left, as in the game)
  const sx = Math.max(3, Math.round(wArt * 0.2)), sy = Math.max(1, Math.round(ry * 0.4));
  c2.fillStyle = STONE.shade;
  for (let j = -sy; j <= sy; j++) for (let i = -sx; i < sx + 2; i++) { const u = (i - 1 + 0.5) / sx, v = (j + 0.5) / sy; if (u * u + v * v <= 1) c2.fillRect(cx + i * s, top + j * s, s, s); }
}
// a canvas's backing store sized to its box on screen, in device pixels (returns the device pixel ratio)
function fitCanvas(cv, cssW, cssH) {
  const r = dpr(), w = Math.max(1, Math.round((cv.clientWidth || cssW || 1) * r)), h = Math.max(1, Math.round((cv.clientHeight || cssH || 1) * r));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  return r;
}
// the preview's stage, from the canvas alone (W x H device px; game: the game's screen px per art px; r: the device
// pixel ratio; z: the magnifier): s, the art pixel's size - the game's x 2.5 in whole device px, as big as lets a tall
// figure (STAGE.figH art px, a hat included) and the stone fit - the stone's centre (cx, feet), and where the figure's
// anchor goes at its own scale fs (the magnifier: twice s, the face near the top, the stone where it was)
export const STAGE = { art: 26, figH: 28, feet: 0.8, head: 25 };   // the stone's width and the tall figure, in art px; the stone's centre down the canvas; the anchor to the top of the head
export function stageLayout(W, H, game, r, z) {
  let s = Math.max(1, Math.round(game * 2.5 * r));
  while (s > 1 && (STAGE.figH * s > H * 0.66 || STAGE.art * s > W * 0.92)) s--;
  const cx = Math.round(W / 2), feet = Math.round(H * STAGE.feet);
  if (!z) return { s, cx, feet, fs: s, fy: feet };
  let fs = s * 2;
  while (fs > s && STAGE.head * fs > H * 0.95) fs--;
  return { s, cx, feet, fs, fy: Math.round(H * 0.08) + STAGE.head * fs };
}
// the magnifier (CC1's button between the arrows): the figure as in the game, a little closer (0), or twice that on the
// head and shoulders (1). The Face and Hair tabs and the barber's chair open on it.
let zoomSet = null;
const zoomed = () => (zoomSet !== null ? zoomSet : (mode === 'edit' && (tab === 'face' || tab === 'hair')) || mode === 'barber');
function drawPreview() {
  if (!root) return;
  const cv = root.querySelector('.cc-prev'), z = zoomed();
  // (zoomed in on the Face and Hair tabs and in the barber's chair, the hat comes off, so the face and the cut show)
  const L = z && look.outfit.hat && (tab === 'face' || tab === 'hair' || mode === 'barber') ? (() => { const V = clone(look); V.outfit.hat = null; return V; })() : look;
  const P = PREV_POSES[poseI] || PREV_POSES[0], S = sprite(L, dir, fr, null, P[0]), r = fitCanvas(cv, 168, 216), W = cv.width, H = cv.height, c2 = cv.getContext('2d');
  c2.imageSmoothingEnabled = false;
  c2.clearRect(0, 0, W, H);
  // the spotlight from above (CC1)
  const g = c2.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(255,236,180,0)'); g.addColorStop(0.55, 'rgba(255,236,180,.07)'); g.addColorStop(1, 'rgba(255,236,180,.13)');
  c2.fillStyle = g; c2.beginPath(); c2.moveTo(W * 0.42, 0); c2.lineTo(W * 0.58, 0); c2.lineTo(W * 0.88, H * 0.86); c2.lineTo(W * 0.12, H * 0.86); c2.closePath(); c2.fill();
  // the stage stands still (the owner, 11-14 18:56: "the stage should be stationary and the character centered on the
  // stage"): its place, its size and the art pixel's size come from the canvas alone (stageLayout), never from the
  // figure - a turn, a pose, a hat, a bag or the fishing rod doesn't move or resize it - and the figure stands on its
  // centre by the rig's own anchor (the point between the feet; seated, the ground under the hips: people.js), not by
  // its picture's box. The magnifier is the camera closing in on the face, which keeps its spot whatever the hat.
  const game = Math.max(0.4, C && C.zoom ? C.zoom() : 1) * 2, G = stageLayout(W, H, game, r, z);
  plinth(c2, G.cx, G.feet, G.s, STAGE.art);
  c2.drawImage(S.cv, 0, 0, S.w, S.h, G.cx - S.ax * G.fs, G.fy - S.ay * G.fs, S.w * G.fs, S.h * G.fs);
  cv.classList.toggle('close', z);
  const zb = root.querySelector('[data-act="zoom"]'); if (zb) zb.classList.toggle('on', z);
  const pn = root.querySelector('.cc-pname');
  if (pn) pn.textContent = mode === 'start' ? (startPick < LK.STARTERS.length ? LK.STARTERS[startPick].name : 'Random') : mode === 'wheel' ? ((state.saved || [])[wheelSel] || {}).n || '' : ['Front', 'Front right', 'Right', 'Back right', 'Back', 'Back left', 'Left', 'Front left'][dir] + (poseI ? ` · ${P[1]}` : '');
  // (the starting look's "Play as" / "Customize this character" sit under its row of stages: renderPage, U18)
  const un = root.querySelector('.cc-under');
  if (un && un.innerHTML) un.innerHTML = '';
}
// the idle: breathing (two frames), and now and then a look round (a turn to one side and back) while nothing changes
let lastTouch = 0, glance = 0;
function loop() {
  cancelAnimationFrame(raf);
  const step = (t) => {
    if (!isOpen()) { raf = 0; return; }
    const P = PREV_POSES[poseI] || PREV_POSES[0];
    if (t - animT > P[2]) {
      animT = t; fr = (fr + 1) % (POSES[P[0]] || 2);
      if (!poseI && t - lastTouch > 6000 && mode !== 'wheel') { glance = (glance + 1) % 12; if (glance === 8) dir = (dir + 1) % 8; else if (glance === 10) dir = (dir + 7) % 8; }
      drawPreview();
    }
    pumpThumbs();
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
// thumbnails: cast a few each frame (about 6 ms' worth, the ones on screen first), cached (bounded); until then the
// card shows a soft placeholder. In the game's pixels too: a figure at 3 CSS px per art pixel on its shadow, a head (the
// hair, hats, glasses, facial hair) and a face at the most that fits, up to 6 and 8.
const SIZES = { full: [80, 110, 3, null], mini: [40, 75, 2, null], head: [60, 66, 6, 'head'], face: [64, 44, 8, 'face'], stage: [150, 230, 5, null], stageon: [150, 230, 5, null] };   // CSS w, h, art px (CSS px, at most), region (stage: on its round stone stage, U18 - stageon: the picked one's, ringed in gold)
// (a figure keeps its 3 px however tall its hair or wide its hat: one a little too big for its tile is cut at the edge, never
// shrunk, so every tile shows the figures at the same size)
const THUMB = new Map(), want = [];
function thumbFor(L, crop) {
  const r = dpr(), k = code(L) + crop + r;
  let cv = THUMB.get(k);
  if (cv) { THUMB.delete(k); THUMB.set(k, cv); return cv; }
  const [tw, tht, px, region] = SIZES[crop] || SIZES.full;
  cv = document.createElement('canvas');
  cv.width = Math.round(tw * r); cv.height = Math.round(tht * r);
  const S = sprite(L, 0, 0, region), c2 = cv.getContext('2d'), W = cv.width, H = cv.height;
  c2.imageSmoothingEnabled = false;
  const stg = crop === 'stage' || crop === 'stageon', foot = region ? 0 : Math.round(H * (stg ? 0.2 : 0.1));
  let s = Math.max(1, Math.round(px * r));
  while (s > 1 && (S.w * s > W * (region ? 1 : 1.25) || S.h * s > (H - foot) * (region ? 1 : 1.12))) s--;
  if (!region) {
    // the figure's shadow, in art pixels
    const fy = H - foot, sx = Math.max(3, Math.round(S.w * 0.38)), cx = Math.round(W / 2);
    c2.fillStyle = 'rgba(0,0,0,.34)';
    if (stg) {
      const wa = STAGE.art, rx = wa / 2, ry = Math.max(3, Math.round(wa * 0.24));
      plinth(c2, cx, fy, s, wa);
      if (crop === 'stageon') {   // (a gold ring round its top, in art pixels)
        c2.fillStyle = '#ffd34a';
        for (let j = -ry; j < ry; j++) for (let i = -Math.ceil(rx); i < Math.ceil(rx); i++) { const u = (i + 0.5) / rx, v = (j + 0.5) / ry, d = u * u + v * v; if (d <= 1 && d > 0.6) c2.fillRect(cx + i * s, fy + j * s, s, s); }
      }
    }
    else for (let j = -1; j <= 1; j++) for (let i = -sx; i < sx; i++) { const u = (i + 0.5) / sx, v = j / 1.5; if (u * u + v * v <= 1) c2.fillRect(cx + i * s, fy + j * s, s, s); }
    c2.drawImage(S.cv, 0, 0, S.w, S.h, cx - S.ax * s, fy - S.ay * s, S.w * s, S.h * s);
  } else c2.drawImage(S.cv, 0, 0, S.w, S.h, Math.round((W - S.w * s) / 2), region === 'head' ? H - S.h * s : Math.round((H - S.h * s) / 2), S.w * s, S.h * s);
  THUMB.set(k, cv);
  if (THUMB.size > 320) THUMB.delete(THUMB.keys().next().value);
  return cv;
}
function pumpThumbs() {
  const t0 = performance.now(), page = root && root.querySelector('.cc-page'), pr = page && page.getBoundingClientRect();
  // the thumbnails in view (or nearly) first, in page order
  if (pr && want.length > 1) {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.bottom > pr.top - 60 && r.top < pr.bottom + 60; };
    const a = [], b = [];
    for (const q of want) (vis(q[0]) ? a : b).push(q);
    if (a.length && a.length < want.length) { want.length = 0; want.push(...a, ...b); }
  }
  while (want.length && performance.now() - t0 < 6) {
    const [el, L, crop] = want.shift();
    if (!el.isConnected) continue;
    const cv = thumbFor(L, crop), c2 = el.getContext('2d');
    el.width = cv.width; el.height = cv.height;
    c2.drawImage(cv, 0, 0);
    el.classList.add('ok');
  }
  if (want.length) soon();
}
// ...and between frames too (a message comes back before the next frame), so a slow frame behind the overlay doesn't
// hold them up
let soonCh = null, soonOn = false;
function soon() {
  if (soonOn || typeof MessageChannel === 'undefined') return;
  if (!soonCh) { soonCh = new MessageChannel(); soonCh.port1.onmessage = () => { soonOn = false; if (isOpen()) pumpThumbs(); }; }
  soonOn = true;
  soonCh.port2.postMessage(0);
}
const TH = [];   // looks for the thumbnails on this page: <canvas data-th="i">
const th = (L, crop = 'full') => { TH.push([L, crop]); return `<canvas class="cc-th ${crop === 'full' ? '' : crop}" data-th="${TH.length - 1}"></canvas>`; };

// ---- the screens ----------------------------------------------------------------------------------------------------------
const TABS = [['body', 'Body'], ['face', 'Face'], ['hair', 'Hair'], ['outfit', 'Outfit'], ['extras', 'Extras']];   // (saved looks: the My looks strip under the preview - mine())
function render() {
  root.querySelector('.cc-title').textContent = mode === 'start' ? 'CHOOSE YOUR STARTING LOOK' : mode === 'wheel' ? 'QUICK CHANGE' : (mode === 'shop' || mode === 'barber') && shop ? shop.name.toUpperCase() : devWear ? '🐞 DEBUG WARDROBE' : 'CHARACTER CREATOR';
  root.classList.toggle('cc-start', mode === 'start');
  root.classList.toggle('cc-wheelmode', mode === 'wheel');
  root.querySelector('.cc-tabs').innerHTML = mode === 'shop' ? shopTabs().map(([k, n]) => `<button class="cc-tab ${k === shopTab ? 'on' : ''}" data-act="sh-tab" data-v="${k}">${n}</button>`).join('')
    : mode === 'barber' ? hairTabs().map(([k, n]) => `<button class="cc-tab ${k === hairTab ? 'on' : ''}" data-act="hb-tab" data-v="${k}">${n}</button>`).join('')
    : mode !== 'edit' ? '' : TABS.map(([k, n]) => `<button class="cc-tab ${k === tab ? 'on' : ''}" data-act="tab" data-v="${k}">${n}</button>`).join('');
  renderFoot();
  drawPreview();
  renderPage();
}
function renderFoot() {
  const money = () => `<span class="cc-money">Cash $${(state.cash || 0).toLocaleString()} · Bank $${(state.bank || 0).toLocaleString()}`;
  let h;
  if (mode === 'start') h = '';   // (play as / customize under the row, New character at its end: renderPage)
  else if (mode === 'wheel') h = `<button class="cc-btn" data-act="close">Close</button><button class="cc-btn" data-act="mirror">The mirror</button><button class="cc-btn gold" data-act="wh-apply" ${(state.saved || []).length ? '' : 'disabled'}>Apply</button>`;
  else if (mode === 'shop') {
    const total = basket().reduce((t, id) => t + WD.priceAt(shop.store, id), 0), changed = code() !== state.cur;
    h = `${money()}${total ? ` · <b>Total $${total.toLocaleString()}</b>` : ''}</span><button class="cc-btn" data-act="close">Close</button><button class="cc-btn" data-act="sh-reset" ${changed ? '' : 'disabled'}>Start over</button><button class="cc-btn" data-act="sh-try" ${shopSel ? '' : 'disabled'}>Try on</button>`
      + `<button class="cc-btn green" data-act="sh-buy" ${total ? '' : 'disabled'}>Buy</button><button class="cc-btn gold" data-act="sh-wear" ${changed ? '' : 'disabled'}>${total ? 'Buy and wear' : 'Wear'}</button>`;
  } else if (mode === 'barber') {
    const cost = hairBill();
    h = `${money()}${cost && cost.total ? ` · <b>Total $${cost.total}</b>` : ''}</span><button class="cc-btn" data-act="close">Back</button><button class="cc-btn gold" data-act="hb-ok" ${cost && cost.total ? '' : 'disabled'}>Confirm</button>`;
  } else h = `<button class="cc-btn" data-act="random">🎲 ${RANDOM_LABEL[tab] || 'Random'}</button><button class="cc-btn" data-act="undo" ${hist.length ? '' : 'disabled'}>Undo</button><button class="cc-btn gold" data-act="done">Done</button>`;
  root.querySelector('.cc-foot').innerHTML = h;
}

const RANDOM_LABEL = { body: 'Random body', face: 'Random face', hair: 'Random hair', outfit: 'Random outfit', extras: 'Random extras', saved: 'Random look' };

// ---- the fitting room (ST4) and the barber's chair (ST3) ---------------------------------------------------------------------
const SHOP_TABS = [['outfits', 'Outfits'], ['top', 'Tops'], ['jacket', 'Jackets'], ['bottoms', 'Bottoms'], ['set', 'Dresses & sets'], ['shoes', 'Shoes'], ['hat', 'Hats'], ['acc', 'Accessories']];
const ACC = ['glasses', 'jewel', 'bag'], PATTERNED = new Set(['top', 'jacket', 'bottoms', 'set']);
const inTab = (id, k) => (k === 'acc' ? ACC.includes(LK.PIECES[id].slot) : LK.PIECES[id].slot === k);
function shopTabs() { const ids = shop ? WD.stock(shop.store) : []; return SHOP_TABS.filter(([k]) => (k === 'outfits' ? outfitsHere().length > 0 : ids.some((id) => inTab(id, k)))); }
let outfitMemo = null;
function outfitsHere() {
  if (!shop || !look) return [];
  const k = shop.store + look.body.base;
  if (!outfitMemo || outfitMemo.k !== k) outfitMemo = { k, l: WD.storeOutfits(shop.store, look.body.base, 10) };
  return outfitMemo.l;
}
// what Buy pays for: the pieces tried on that aren't yours yet (all of them from this store)
const basket = (L = look) => (shop ? WD.lookPieces(L).filter((id) => !WD.owns(state.own || [], id) && WD.stocks(shop.store, id)) : []);
// a piece on, in the store's colours (a dress or set instead of the top and bottoms; a top or bottoms instead of it)
function shopDress(V, id) {
  const P = LK.PIECES[id];
  V.outfit[P.slot] = { id, c: P.c, t: P.t, p: P.d.p || 0 };
  if (P.slot === 'set') { V.outfit.top = null; V.outfit.bottoms = null; }
  if ((P.slot === 'top' || P.slot === 'bottoms') && V.outfit.set) {
    V.outfit.set = null;
    if (!V.outfit.top) V.outfit.top = LK.item('Plain tee');
    if (!V.outfit.bottoms) V.outfit.bottoms = LK.item('Jeans');
  }
}
const hairTabs = () => (shop ? WD.HAIR_TABS[shop.kind] || WD.HAIR_TABS.barber : []).filter(([k]) => look.body.base === 'm' || (k !== 'beard' && k !== 'moustache'));
const hairBill = () => { const cur = state.cur && LK.decodeLook(state.cur); return cur && shop ? WD.hairCost(shop.kind, cur, look) : null; };
const chip = (actn, v, label, on, extra = '') => `<button class="cc-chip ${on ? 'on' : ''}" data-act="${actn}" data-v="${v}" ${extra}>${label}</button>`;
const sw = (actn, v, hex, on, title) => `<button class="cc-sw ${on ? 'on' : ''}" data-act="${actn}" data-v="${v}" style="background:${hex}" title="${esc(title)}" aria-label="${esc(title)}"></button>`;
const row = (label, inner) => `<div class="cc-row"><div class="cc-lab">${label}</div><div class="cc-opts">${inner}</div></div>`;
const variant = (fn) => { const L = clone(look); fn(L); return LK.validLook(L); };
// the outer layer on or off (the owner, 2026-10-09: "you should be able to enable or disable the outer layer like a jacket so
// you can see the top you're buying and walk out of the shop without your jacket")
const layerRow = () => (look.outfit.jacket || jacketOff ? row('Layers', chip('jacket', look.outfit.jacket ? 'off' : 'on', look.outfit.jacket ? `🧥 Take off the ${esc(LK.PIECES[look.outfit.jacket.id].name.toLowerCase())}` : `🧥 Put the ${esc(LK.PIECES[jacketOff.id].name.toLowerCase())} back on`, !look.outfit.jacket)) : '');

// My looks (the owner and Claude, 11-17 23:09 - PREBETA-LIST C): your saved looks as small portraits right under the
// preview on every tab - a tap wears one, its ⋯ renames or deletes it - and a + at the end that saves the look on now
// (named in place). Browsing is the strip, saving the +; there's no Saved tab or "Add to Saved" any more.
function mine() {
  const el = root.querySelector('.cc-mine');
  if (!el) return;
  el.hidden = mode !== 'edit';
  if (el.hidden) { el.innerHTML = ''; return; }
  const sv = state.saved || [], full = sv.length >= SAVED_MAX;
  const tile = (s, i) => {
    const SL = LK.decodeLook(s.c), on = s.c === code();
    if (renaming === i) return `<div class="cc-mt on edit">${SL ? th(SL, 'mini') : ''}<input class="cc-name" type="text" maxlength="20" value="${esc(s.n)}" data-enter="sv-ok" aria-label="Name" autocomplete="off"><button class="cc-btn" data-act="sv-ok" data-v="${i}">OK</button></div>`;
    return `<div class="cc-mt${on ? ' on' : ''}"><button class="cc-mtb" data-act="sv-apply" data-v="${i}" title="Wear: ${esc(s.n)}">${SL ? th(SL, 'mini') : ''}<span>${esc(s.n)}</span></button>`
      + `<button class="cc-mtm${mineMenu === i ? ' on' : ''}" data-act="mn-menu" data-v="${i}" aria-label="Rename or delete ${esc(s.n)}">⋯</button></div>`;
  };
  const plus = naming ? `<div class="cc-mt add edit"><input class="cc-name" type="text" maxlength="20" placeholder="Name it" data-enter="sv-save" aria-label="A name for this look" autocomplete="off"><button class="cc-btn gold" data-act="sv-save">Save</button></div>`
    : full ? '' : `<button class="cc-mt add" data-act="mn-add" title="Save the look on now"><b>+</b><span>${sv.length ? 'Save' : 'Save looks here'}</span></button>`;
  // (its ⋯: a row under the strip - a menu inside the scrolling strip was cut off by it)
  const mm = sv[mineMenu] ? `<div class="cc-mtx"><span>${esc(sv[mineMenu].n)}</span><button class="cc-btn" data-act="sv-ren" data-v="${mineMenu}">Rename</button><button class="cc-btn" data-act="sv-del" data-v="${mineMenu}">Delete</button></div>` : '';
  el.innerHTML = `<div class="cc-mh">MY LOOKS <small>${sv.length}/${SAVED_MAX}</small></div><div class="cc-ms">${sv.map(tile).join('')}${plus}</div>${mm}`;
}
const SAVED_MAX = 12;
function renderPage() {
  if (!root) return;
  if (mode === 'edit' && !TABS.some((t) => t[0] === tab)) tab = 'body';   // (the Saved tab went: My looks)
  TH.length = 0;
  const pg = root.querySelector('.cc-page');
  const ub = root.querySelector('[data-act="undo"]');
  if (ub) ub.disabled = !hist.length;
  if (mode === 'shop' || mode === 'barber') renderFoot();   // (the total follows what's tried on)
  let h = '';
  const L = look, B = L.body;
  // (outside the first session: the body, face and extras change at the mirror at home, the hair at a barber)
  const here = (what) => `<p class="cc-note cc-info">${what}</p>`;
  const lockedHere = mode === 'edit' && !state.free && !devWear && !onTitle() && ((tab === 'hair') || (!state.home && (tab === 'body' || tab === 'face' || tab === 'extras')));
  if (mode === 'shop') {
    const S = WD.STORES[shop.store] || {}, own = state.own || [];
    h = `<p class="cc-note">${esc(S.line || '')}. Everything you buy goes to your wardrobe.</p>` + layerRow();
    if (shopTab === 'outfits') {
      h += `<div class="cc-grid">` + outfitsHere().map((o, i) => {
        const price = Object.values(o).reduce((t, it) => t + (it && !WD.owns(own, it.id) ? WD.priceAt(shop.store, it.id) : 0), 0);
        return `<button class="cc-card sm" data-act="sh-outfit" data-v="${i}">${th(WD.dressIn(look, o))}<span class="cc-price">${price ? '$' + price : '✓ yours'}</span></button>`;
      }).join('') + '</div>';
    } else {
      const ids = WD.stock(shop.store).filter((id) => inTab(id, shopTab));
      h += `<div class="cc-grid">` + ids.map((id) => {
        const P = LK.PIECES[id], cur = look.outfit[P.slot], on = !!cur && cur.id === id, mine = WD.owns(own, id), crop = P.slot === 'hat' || P.slot === 'glasses' ? 'head' : 'full';
        const V = variant((X) => { shopDress(X, id); if (P.slot === 'top' || P.slot === 'set') X.outfit.jacket = null; });
        return `<button class="cc-card sm ${on ? 'on' : ''} ${mine ? 'owned' : ''}" data-act="sh-piece" data-v="${id}">${th(V, crop)}<span>${esc(P.name)}</span><span class="cc-price">${mine ? '✓ yours' : '$' + WD.priceAt(shop.store, id)}</span></button>`;
      }).join('') + '</div>';
      const P = LK.PIECES[shopSel], it = P && look.outfit[P.slot];
      if (it && it.id === shopSel) {
        h += row(`Color: ${esc(P.name)}`, chip('ctarget', 'c', 'Main', ctarget === 'c') + chip('ctarget', 't', 'Trim', ctarget === 't')) + `<div class="cc-opts sw">${LK.CLOTH.map(([hx, n], i) => sw('sh-colour', i, hx, it[ctarget] === i, n)).join('')}</div>`;
        if (PATTERNED.has(P.slot)) h += row('Pattern', LK.PATTERNS.map((pp, i) => (i < LK.PASS_PATTERNS || passOn() ? chip('sh-pattern', i, pp === 'tiedye' ? 'Tie-dye' : pp[0].toUpperCase() + pp.slice(1), it.p === i) : '')).join(''));
        if (LK.canZip(P) && passOn()) h += row('Front', chip('sh-zip', 0, 'Open', !LK.isZipped(it)) + chip('sh-zip', 1, LK.canZip(P) === 2 ? 'Buttoned' : 'Zipped', !!LK.isZipped(it)));   // (a jacket open or done up: lookcore.js canZip)
      }
    }
  } else if (mode === 'barber') {
    const cur = LK.decodeLook(state.cur) || look, k = shop.kind;
    const price = (what, same) => `<span class="cc-price">${same ? 'yours' : '$' + WD.hairPrice(k, what)}</span>`;
    const heads = (list, what) => `<div class="cc-grid">${list.map(([n, i, fn, on, same]) => `<button class="cc-card hd ${on ? 'on' : ''}" data-act="${what}" data-v="${i}">${th(variant(fn), 'head')}<span>${esc(n)}</span>${price(hairTab, same)}</button>`).join('')}</div>`;
    if (hairTab === 'cut') h = heads(LK.HAIR_STYLES.map((s, i) => [s, i]).filter(([s]) => s[1].includes(B.base) && hairShown(s)).map(([s, i]) => [s[0], i, (V) => { V.hair.style = i; V.outfit.hat = null; V.outfit.glasses = null; }, L.hair.style === i, cur.hair.style === i]), 'hb-style');
    else if (hairTab === 'colour') h = row(`Color <b>${WD.hairPrice(k, 'colour') ? '$' + WD.hairPrice(k, 'colour') : ''}</b>`, LK.HAIR_COLORS.map(([hx, n], i) => sw('hb-col', i, hx, L.hair.color === i, n)).join(''));
    else h = heads((hairTab === 'beard' ? WD.BEARDS : WD.MOUSTACHES).filter((i) => !i || !passOn() || L.hair.facial === i || !LK.FACIAL_RETIRED.includes(LK.FACIAL_HAIR[i][1])).map((i) => [i ? LK.FACIAL_HAIR[i][0] : 'Clean shaven', i, (V) => { V.hair.facial = i; V.outfit.glasses = null; }, L.hair.facial === i, cur.hair.facial === i]), 'hb-fac');
    h = `<p class="cc-note">${k === 'salon' ? 'Cuts and color' : 'Cuts, color, beards and mustaches'}: see it on you, then Confirm to pay.</p>` + h;
  } else if (mode === 'start') {
    // (U18: the looks standing on round stages side by side, the picked one under a spotlight with its name on a plate,
    // "+ New character" at the end of the row; under it "Play as <name>" and "Customize this character")
    const n = LK.STARTERS.length, rnd = startPick === n, nm = rnd ? 'this one' : esc(LK.STARTERS[startPick].name);
    h = `<p class="cc-note"><b class="cc-count">${n} LOOKS + RANDOM</b> Pick who you'll be. You can change it later: CHARACTER on the title screen, or in the city the mirror at home.</p><div class="cc-stages">`
      + LK.STARTERS.map((s, i) => `<button class="cc-stage ${i === startPick ? 'on' : ''}" data-act="start" data-v="${i}">${th(s.look, i === startPick ? 'stageon' : 'stage')}<span class="cc-plate">${esc(s.name)}</span><small class="cc-sub">${esc(s.sub || '')}</small></button>`).join('')
      + `<button class="cc-stage ${rnd ? 'on' : ''}" data-act="start" data-v="random">${rnd ? th(look, 'stageon') : '<span class="cc-q">?</span>'}<span class="cc-plate">Random</span><small class="cc-sub">Surprise me</small></button>`
      + `<button class="cc-stage cc-new" data-act="new-char"><b>+</b><span>New character</span></button></div>`
      + `<div class="cc-pick"><label class="cc-nm"><span>YOUR NAME</span><input class="cc-name" type="text" maxlength="${NAME.max}" value="${esc(myName ?? ((C.name && C.name()) || ''))}" placeholder="Your name" data-act="myname" data-enter="play-as" aria-label="Your name" autocomplete="off" spellcheck="false"></label><button class="cc-btn gold cc-big" data-act="play-as"><i class="cc-tri"></i>Play as ${nm}</button><button class="cc-btn cc-cust" data-act="make-yours"><i class="cc-shirt"></i>Customize this character</button></div>`;
  } else if (mode === 'wheel') {
    const sv = state.saved || [], n = sv.length;
    h = n ? `<div class="cc-ring">` + sv.map((s, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2, SL = LK.decodeLook(s.c);
      return `<button class="cc-rb ${i === wheelSel ? 'on' : ''}" data-act="wh-pick" data-v="${i}" style="left:${(50 + Math.cos(a) * 39).toFixed(1)}%;top:${(50 + Math.sin(a) * 39).toFixed(1)}%">${SL ? th(SL, 'head') : ''}<span>${esc(s.n)}</span></button>`;
    }).join('') + `<div class="cc-rc"><button class="cc-btn" data-act="wh-step" data-v="-1" aria-label="Previous">◀</button><span>${esc(sv[wheelSel] ? sv[wheelSel].n : '')}</span><button class="cc-btn" data-act="wh-step" data-v="1" aria-label="Next">▶</button></div></div>`
      : `<p class="cc-note">No saved looks yet. Open the mirror, dress up, and save the look under a name (Work, Night out, Beach...).</p>`;
    h += `<p class="cc-note cc-info">A fresh look at home lowers your public wanted level.</p>`;
  } else if (tab === 'body') {
    h = row('Base', chip('base', 'm', 'Men', B.base === 'm') + chip('base', 'f', 'Women', B.base === 'f'))
      + row('Build', `<div class="cc-grid">${LK.BUILDS.map((b, i) => (b.pp && !passOn() && B.build !== i) || (b.b && b.b !== B.base) ? '' : `<button class="cc-card sm ${B.build === i ? 'on' : ''}" data-act="build" data-v="${i}">${th(variant((V) => { V.body.build = i; }))}<span>${b.name}</span></button>`).join('')}</div>`)
      + row(`Height <b>${LK.HEIGHT_NAMES[B.height]}</b>`, `<input class="cc-range" type="range" min="0" max="${LK.HEIGHTS.length - 1}" step="1" value="${B.height}" data-act="height" aria-label="Height">`)
      + row('Skin tone', LK.SKIN_ORDER.map((i) => sw('skin', i, LK.SKIN_TONES[i], B.skin === i, `Skin tone ${i + 1}`)).join(''))
      + row('Age', LK.AGES.map((a, i) => chip('age', i, a, B.age === i)).join(''))
      + (passOn() ? row('Posture', chip('stoop', 0, 'Upright', !B.stoop) + chip('stoop', 1, 'Stooped', !!B.stoop)) : '')
      // (pass 3: body freckles, vitiligo, a prosthetic arm or leg - the polish pass draws them: offered while it is on)
      + (passOn() ? row('Skin marks', chip('bmark', 1, 'Body freckles', B.marks & 1) + chip('bmark', 2, 'Vitiligo', B.marks & 2)) + row('Prosthetic', LK.LIMBS.map((n, i) => chip('limb', i, n, (B.limb | 0) === i)).join('')) : '');
  } else if (tab === 'face') {
    const F = L.face, o = LK.FACE_OPTS;
    // each option a close-up of your own face wearing it (CC8)
    const fr2 = (k, label) => row(label, `<div class="cc-grid fc">${o[k].map((n, i) => `<button class="cc-card fc ${F[k] === i ? 'on' : ''}" data-act="face" data-v="${k}:${i}">${th(variant((V) => { V.face[k] = i; V.outfit.glasses = null; V.outfit.hat = null; }), 'face')}<span>${n}</span></button>`).join('')}</div>`);
    h = row('Face shape', `<div class="cc-grid">${o.shape.map((n, i) => `<button class="cc-card hd ${F.shape === i ? 'on' : ''}" data-act="face" data-v="shape:${i}">${th(variant((V) => { V.face.shape = i; V.outfit.hat = null; V.outfit.glasses = null; }), 'head')}<span>${n}</span></button>`).join('')}</div>`)
      + fr2('eyes', 'Eyes')
      + row('Eye color', LK.EYE_COLORS.map(([hx, n], i) => sw('face', `eyeColor:${i}`, hx, F.eyeColor === i, n)).join(''))
      + fr2('brows', 'Brows') + fr2('nose', 'Nose') + fr2('lips', 'Lips')
      + row('Marks', `<div class="cc-grid fc">${[['freckles', 'Freckles'], ['mole', 'Beauty mark'], ['dimples', 'Dimples']].map(([k, n]) => `<button class="cc-card fc ${F[k] ? 'on' : ''}" data-act="ftog" data-v="${k}">${th(variant((V) => { V.face[k] = 1; V.outfit.glasses = null; V.outfit.hat = null; }), 'face')}<span>${F[k] ? '✓ ' : ''}${n}</span></button>`).join('')}</div>`);
  } else if (tab === 'hair') {
    const LEN = { bald: 's', buzz: 's', short: 's', slick: 's', spiky: 's', curly: 's', undercut: 's', fade: 's', cornrows: 's', pixie: 's', curtains: 's', mohawk: 's', sides: 's', sidepart: 's', quiff: 's' };
    const lenOf = (st) => LEN[st] ? 'short' : ['long', 'wavy', 'braids', 'dreads', 'boxbraids', 'curlylong', 'braid', 'halfup'].includes(st) ? 'long' : 'medium';
    const styles = LK.HAIR_STYLES.map((s, i) => [s, i]).filter(([s]) => s[1].includes(B.base) && hairShown(s) && (hairLen === 'all' || lenOf(s[2]) === hairLen));
    h = row('Hair length', ['all', 'short', 'medium', 'long'].map((k) => chip('hlen', k, k[0].toUpperCase() + k.slice(1), hairLen === k)).join(''))
      + row('Hairstyle', `<div class="cc-grid">${styles.map(([s, i]) => `<button class="cc-card hd ${L.hair.style === i ? 'on' : ''}" data-act="hair" data-v="${i}">${th(variant((V) => { V.hair.style = i; V.outfit.hat = null; V.outfit.glasses = null; }), 'head')}<span>${esc(s[0])}</span></button>`).join('')}</div>`)
      + row('Hair color', LK.HAIR_COLORS.map(([hx, n], i) => sw('hcol', i, hx, L.hair.color === i, n)).join(''))
      + (passOn() ? row('Dyed tips', chip('htip', 0, 'None', !L.hair.tip) + LK.HAIR_COLORS.map(([hx, n], i) => sw('htip', i + 1, hx, L.hair.tip === i + 1, n)).join('')) : '')
      + (B.base === 'm' ? row('Facial hair', `<div class="cc-grid">${LK.FACIAL_HAIR.map(([n, k], i) => passOn() && L.hair.facial !== i && LK.FACIAL_RETIRED.includes(k) ? '' : `<button class="cc-card hd ${L.hair.facial === i ? 'on' : ''}" data-act="facial" data-v="${i}">${th(variant((V) => { V.hair.facial = i; V.outfit.glasses = null; }), 'head')}<span>${n}</span></button>`).join('')}</div>`) : '')
      + (B.base === 'm' && passOn() && L.hair.facial ? row('Beard color', chip('bcol', 0, 'Same as hair', !L.hair.bcol) + LK.HAIR_COLORS.map(([hx, n], i) => sw('bcol', i + 1, hx, L.hair.bcol === i + 1, n)).join('')) : '');
  } else if (tab === 'outfit') {
    const base = outBase || B.base;
    const slotItem = L.outfit[outSlot];
    const pieces = LK.PIECES.filter((p) => p && p.slot === outSlot && (devWear || !p.d.issued) && (!p.d.pp || passOn()) && (!p.d.gift || devWear || owned(p.i)) && (base === 'all' || LK.fits(p, base)) && (!outStyle || p.tags.includes(outStyle)) && (outView === 'all' || owned(p.i)));
    // each tile: you wearing it (a top or a set without the jacket over it; hats, glasses and masks as a close-up)
    const crop = outSlot === 'hat' || outSlot === 'glasses' ? 'head' : 'full';
    const dress = (V, id) => { V.outfit[outSlot] = id; if (outSlot === 'set' && id) { V.outfit.top = null; V.outfit.bottoms = null; } if ((outSlot === 'top' || outSlot === 'set') && id) V.outfit.jacket = null; if (outSlot === 'socks' || outSlot === 'under') { V.outfit.set = V.outfit.bottoms = null; if (outSlot === 'under') V.outfit.top = V.outfit.jacket = null; } if (outSlot === 'hair' || crop === 'head') V.outfit.glasses = outSlot === 'glasses' ? id : V.outfit.glasses; };
    const none = outSlot !== 'shoes' ? `<button class="cc-card sm ${!slotItem ? 'on' : ''}" data-act="piece" data-v="0">${th(variant((V) => dress(V, null)), crop)}<span>${outSlot === 'under' ? 'Basic' : 'None'}</span></button>` : '';   // (underwear: no piece picked is the plain basics; 'Nothing on' is a piece)
    const tiles = pieces.map((p) => { const mine = slotItem && slotItem.id === p.i, lk = owned(p.i) ? '' : lockTag(p.i); return `<button class="cc-card sm ${mine ? 'on' : ''} ${lk ? 'locked' : ''}" data-act="piece" data-v="${p.i}">${th(variant((V) => dress(V, { id: p.i, c: mine ? slotItem.c : p.c, t: mine ? slotItem.t : p.t, p: mine ? slotItem.p : p.d.p || 0 })), crop)}<span>${esc(p.name)}</span>${lk}</button>`; }).join('');
    const strip = completeLooks().map((V, i) => `<button class="cc-card sm" data-act="complete" data-v="${i}">${th(V)}</button>`).join('');
    // Owned / All (CC1): what's in your wardrobe, or the whole catalogue - the rest padlocked, with the store that sells it
    h = (devWear ? `<p class="cc-note cc-info">🐞 Debug wardrobe: every piece in the game (the police's issued kit too). Done wears the look, Save keeps it - either way its pieces go into your wardrobe. Testing only.</p>`
      : state.free ? `<p class="cc-note cc-info">Your first look is on the house: whatever you leave wearing is yours to keep.</p>`
      : row('Wardrobe', chip('oview', 'owned', 'Owned', outView === 'owned') + chip('oview', 'all', 'All', outView === 'all')) + (outView === 'all' ? `<p class="cc-note cc-info">🔒 Try anything on; what isn't yours yet is sold at the store shown.</p>` : ''))
      + layerRow()
      + row('Style', chip('style', '', 'All', !outStyle) + LK.STYLES.map(([k, n]) => chip('style', k, n, outStyle === k)).join(''))
      + row('Show', chip('obase', 'f', "Women's", base === 'f') + chip('obase', 'm', "Men's", base === 'm') + chip('obase', 'all', 'All', base === 'all'))
      + `<div class="cc-slots">${LK.SLOTS.map((s) => `<button class="cc-tab sm ${s === outSlot ? 'on' : ''}" data-act="slot" data-v="${s}">${LK.SLOT_NAMES[s]}</button>`).join('')}</div>`
      + `<div class="cc-grid">${none}${tiles || '<p class="cc-note">Nothing in this style for this slot.</p>'}</div>`
      + (slotItem ? row('Color', chip('ctarget', 'c', 'Main', ctarget === 'c') + chip('ctarget', 't', 'Trim', ctarget === 't'))
        + `<div class="cc-opts sw">${LK.CLOTH.map(([hx, n], i) => sw('colour', i, hx, slotItem[ctarget] === i, n)).join('')}</div>`
        + row('Pattern', LK.PATTERNS.map((p, i) => (i < LK.PASS_PATTERNS || passOn() ? chip('pattern', i, p === 'tiedye' ? 'Tie-dye' : p[0].toUpperCase() + p.slice(1), slotItem.p === i) : '')).join(''))
        + (LK.canZip(LK.PIECES[slotItem.id]) && passOn() ? row('Front', chip('zip', 0, 'Open', !LK.isZipped(slotItem)) + chip('zip', 1, LK.canZip(LK.PIECES[slotItem.id]) === 2 ? 'Buttoned' : 'Zipped', !!LK.isZipped(slotItem))) : '') : '')
      + row(`Complete looks${outStyle ? ': ' + LK.STYLES.find((s) => s[0] === outStyle)[1] : ''}`, `<div class="cc-grid">${strip}</div>`);
  } else if (tab === 'extras') {
    const E = L.extras;
    h = row('Makeup', LK.MAKEUP.map((n, i) => chip('makeup', i, n, E.makeup === i)).join(''))
      + (E.makeup ? row('Makeup color', LK.MAKEUP_COLORS.map(([hx, n], i) => sw('mcol', i, hx, E.makeupColor === i, n)).join('')) : '')
      + row('Tattoos', LK.TATTOO_AREAS.map(([, n], i) => chip('tat', i, n, !!(E.tattoos & (1 << i)))).join(''))
      + row('Piercings', LK.PIERCINGS.map(([, n], i) => chip('pierce', i, n, !!(E.piercings & (1 << i)))).join(''))
      + row('Scars', LK.SCARS.map((n, i) => chip('scar', i, n, E.scar === i)).join(''));
  }
  if (lockedHere) h = here(tab === 'hair' ? '✂ Try any style here: cuts, color and beards are done at a barbershop or a hair salon.' : '🪞 Try anything here: these change at the mirror at home.') + h;
  const row0 = pg.querySelector('.cc-stages'), sl = row0 ? row0.scrollLeft : -1, stp = row0 ? row0.scrollTop : 0;
  pg.innerHTML = h;
  // (the row keeps its place; opened, the picked one is brought into view. Not called `row`: that shadowed the row()
  // helper for the whole function, so every page that builds rows - Customize's tabs, the shops - threw before it drew)
  const stages = pg.querySelector('.cc-stages');
  if (stages) { if (sl >= 0) { stages.scrollLeft = sl; stages.scrollTop = stp; } else { const on = stages.querySelector('.on'); if (on) { stages.scrollLeft = on.offsetLeft - (stages.clientWidth - on.offsetWidth) / 2; stages.scrollTop = on.offsetTop - (stages.clientHeight - on.offsetHeight) / 2; } } }
  want.length = 0;
  mine();
  for (const el of root.querySelectorAll('.cc-page canvas[data-th], .cc-mine canvas[data-th]')) { const [TL, crop] = TH[Number(el.dataset.th)], Z = SIZES[crop] || SIZES.full; el.width = Math.round(Z[0] * dpr()); el.height = Math.round(Z[1] * dpr()); want.push([el, TL, crop]); }
  pumpThumbs();
  if (renaming >= 0 || naming) { const inp = root.querySelector('.cc-mine input'); if (inp) inp.focus(); }
  if (renaming >= 0 || naming || mineMenu >= 0) { const m = root.querySelector('.cc-mtx, .cc-mine .edit'); if (m && m.scrollIntoView) m.scrollIntoView({ block: 'nearest' }); }   // (a short screen: what you're doing in view)
  refocus();
}
// a random outfit made only of what you can wear (the owner, 11-17: "don't show complete outfits the player doesn't own
// the things for"): each locked piece of the random one swapped for an owned piece of the same slot that fits - in its
// style if one is - an optional slot left empty if there's none; free players and the dev's wear: anything
// the polish pass's hairstyles (lookcore.js HAIR_STYLES' fourth field) are offered only while the pass is switched on:
// off, each would draw as the style it's built on
const passOn = () => { try { return localStorage.getItem('cla.polish') !== '0'; } catch { return false; } };   // (on unless switched off - the owner, 11-22; storage blocked: off, as main.js line 115)   // (pieces only the pass draws - d.pp - likewise)
function hairShown(s) { try { return !s[3] || localStorage.getItem('cla.polish') !== '0'; } catch { return !s[3]; } }
function wearable(R, base, seed) {
  if (state.free || devWear) return R.outfit;
  const O = { ...R.outfit };
  let r = (seed >>> 0) || 1;
  const rnd = () => { r = (r * 1103515245 + 12345) >>> 0; return r / 4294967296; };
  for (const sl of LK.SLOTS) {
    const it = O[sl];
    if (!it || !it.id || owned(it.id)) continue;
    const P0 = LK.PIECES[it.id], pool = LK.PIECES.filter((q) => q && q.slot === sl && owned(q.i) && !q.d.issued && LK.fits(q, base));
    const same = pool.filter((q) => P0 && q.tags.some((t) => P0.tags.includes(t))), L = same.length ? same : pool;
    const Q = L.length ? L[Math.floor(rnd() * L.length) % L.length] : null;
    O[sl] = Q ? { id: Q.i, c: Q.c, t: Q.t, p: Q.d.p || 0 } : null;
  }
  if (!O.set && !O.top) { const Q = LK.PIECES.find((q) => q && q.slot === 'top' && owned(q.i) && LK.fits(q, base)); O.top = Q ? { id: Q.i, c: Q.c, t: Q.t, p: 0 } : null; }
  if (!O.set && !O.bottoms) { const Q = LK.PIECES.find((q) => q && q.slot === 'bottoms' && owned(q.i) && LK.fits(q, base)); O.bottoms = Q ? { id: Q.i, c: Q.c, t: Q.t, p: 0 } : null; }
  return O;
}
function completeLooks() {
  const base = look.body.base, st = outStyle || null, out = [];
  let h = 7; for (const ch of String(outStyle || 'all')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  for (let i = 0; i < 6; i++) {
    const R = LK.randomLook(h + i * 977, base, st || LK.STYLES[(h + i) % LK.STYLES.length][0]);
    const O = wearable(R, base, h + i * 977);
    out.push(variant((V) => { V.outfit = O; }));
  }
  return out;
}

// ---- actions ----------------------------------------------------------------------------------------------------------------
function act(a, v, el) {
  if (C.sfx) C.sfx('click', 0.5);
  lastTouch = performance.now();
  switch (a) {
    case 'tab': { tab = v; renaming = -1; zoomSet = null; render(); const pg = root.querySelector('.cc-page'); pg.classList.remove('tabin'); void pg.offsetWidth; pg.classList.add('tabin'); pg.scrollTop = 0; return; }
    case 'turn': dir = (dir + Number(v) + 8) % 8; drawPreview(); return;
    case 'zoom': zoomSet = !zoomed(); drawPreview(); return;
    case 'pose': poseI = (poseI + 1) % PREV_POSES.length; fr = 0; drawPreview(); return;   // (U15: the next pose in the preview)
    case 'jacket':
      if (look.outfit.jacket) { jacketOff = look.outfit.jacket; setL((L) => { L.outfit.jacket = null; }); }
      else if (jacketOff) { const j = jacketOff; jacketOff = null; setL((L) => { L.outfit.jacket = j; }); }
      renderPage(); return;
    case 'done': close(true); return;
    case 'close': close(false); return;
    case 'mirror': mode = 'edit'; tab = 'body'; render(); return;
    case 'wh-pick': if (wheelSel === Number(v)) { act('wh-apply'); return; } wheelSel = Number(v); wheelShow(); return;
    case 'wh-step': { const n = (state.saved || []).length; if (n) { wheelSel = (wheelSel + Number(v) + n) % n; wheelShow(); } return; }
    case 'wh-apply': {
      const s = (state.saved || [])[wheelSel];
      if (!s) return;
      C.send({ t: 'look', a: 'set', c: s.c });
      if (C.toast) C.toast(`Wearing: ${s.n}`, 'good');
      close(false);
      return;
    }
    case 'play-as': close(true); return;
    case 'make-yours': mode = 'edit'; tab = 'body'; render(); return;
    case 'new-char': startPick = LK.STARTERS.length; look = LK.randomLook(newSeed()); mode = 'edit'; tab = 'body'; render(); return;   // (a fresh someone, in the creator)
    case 'start': {
      if (v === 'random') { startPick = LK.STARTERS.length; startRandomSeed = newSeed(); look = LK.randomLook(startRandomSeed); }
      else { startPick = Number(v); look = clone(LK.STARTERS[startPick].look); }
      drawPreview(); renderPage(); return;
    }
    case 'undo': if (hist.length) { look = LK.decodeLook(hist.pop()); drawPreview(); render(); } return;
    case 'random': {   // (each tab randomises its own part: the body, the face, the hair, the outfit, the extras)
      const s = newSeed();
      if (tab === 'outfit') { const R = LK.randomLook(s, look.body.base, outStyle || null), O = wearable(R, look.body.base, s); setL((L) => { L.outfit = O; }); }
      else if (tab === 'body') { const R = LK.randomLook(s, look.body.base); setL((L) => { L.body = { ...R.body, base: L.body.base }; }); }
      else if (tab === 'face') { const R = LK.randomLook(s, look.body.base); setL((L) => { L.face = R.face; }); }
      else if (tab === 'hair') { const R = LK.randomLook(s, look.body.base); setL((L) => { L.hair = R.hair; if (L.body.base === 'f') L.hair.facial = 0; }); }
      else if (tab === 'extras') { const R = LK.randomLook(s, look.body.base); setL((L) => { L.extras = R.extras; }); }
      else { const R = LK.randomLook(s, look.body.base); R.outfit = wearable(R, look.body.base, s); setL((L) => { Object.assign(L, R); }); }
      render(); return;
    }
    case 'save': case 'mn-add': naming = true; renaming = -1; mineMenu = -1; renderPage(); return;
    case 'mn-menu': mineMenu = mineMenu === Number(v) ? -1 : Number(v); renaming = -1; renderPage(); return;
    case 'base': setL((L) => { const R = LK.randomLook(newSeed(), v); if (L.body.base !== v) { L.body.base = v; L.hair = R.hair; if (v === 'f') L.hair.facial = 0; } }); return;
    case 'build': setL((L) => { L.body.build = Number(v); }); return;
    case 'skin': setL((L) => { L.body.skin = Number(v); }); return;
    case 'age': setL((L) => { L.body.age = Number(v); }); return;
    case 'bmark': setL((L) => { L.body.marks ^= Number(v); }); return;
    case 'limb': setL((L) => { L.body.limb = Number(v); }); return;
    case 'face': { const [k, n] = v.split(':'); setL((L) => { L.face[k] = Number(n); }); return; }
    case 'ftog': setL((L) => { L.face[v] = L.face[v] ? 0 : 1; }); return;
    case 'rface': { const R = LK.randomLook(newSeed(), look.body.base); setL((L) => { L.face = R.face; }); return; }
    case 'hlen': hairLen = v; renderPage(); return;
    case 'hair': setL((L) => { L.hair.style = Number(v); }); return;
    case 'hcol': setL((L) => { L.hair.color = Number(v); }); return;
    case 'htip': setL((L) => { L.hair.tip = Number(v); }); return;
    case 'bcol': setL((L) => { L.hair.bcol = Number(v); }); return;
    case 'stoop': setL((L) => { L.body.stoop = Number(v); }); return;
    case 'facial': setL((L) => { L.hair.facial = Number(v); }); return;
    case 'makeup': setL((L) => { L.extras.makeup = Number(v); }); return;
    case 'mcol': setL((L) => { L.extras.makeupColor = Number(v); }); return;
    case 'tat': setL((L) => { L.extras.tattoos ^= 1 << Number(v); }); return;
    case 'pierce': setL((L) => { L.extras.piercings ^= 1 << Number(v); }); return;
    case 'scar': setL((L) => { L.extras.scar = Number(v); }); return;
    case 'oview': outView = v; renderPage(); return;
    // the fitting room
    case 'sh-tab': shopTab = v; render(); return;
    case 'sh-piece': { shopSel = Number(v); const P = LK.PIECES[shopSel], cur = P && look.outfit[P.slot]; if (P && !(cur && cur.id === shopSel)) setL((L2) => shopDress(L2, shopSel)); else renderPage(); return; }
    case 'sh-outfit': { const o = outfitsHere()[Number(v)]; if (o) setL((L2) => { L2.outfit = WD.dressIn(L2, o).outfit; }); return; }
    case 'sh-colour': case 'sh-pattern': setL((L2) => { const P = LK.PIECES[shopSel], it = P && L2.outfit[P.slot]; if (it && it.id === shopSel) { if (a === 'sh-colour') it[ctarget] = Number(v); else it.p = Number(v); } }); return;
    case 'sh-try': if (shopSel) setL((L2) => shopDress(L2, shopSel)); return;
    case 'sh-reset': { const L2 = state.cur && LK.decodeLook(state.cur); if (L2) { hist.push(code()); look = L2; drawPreview(); renderPage(); } return; }
    case 'sh-buy': { const ids = basket(); if (ids.length) C.send({ t: 'look', a: 'buy', poi: shop.poi, ids }); return; }
    case 'sh-wear': C.send({ t: 'look', a: 'buy', poi: shop.poi, ids: basket(), wear: code() }); return;
    // the barber's chair
    case 'hb-tab': hairTab = v; render(); return;
    case 'hb-style': setL((L2) => { L2.hair.style = Number(v); }); return;
    case 'hb-col': setL((L2) => { L2.hair.color = Number(v); }); return;
    case 'hb-fac': setL((L2) => { L2.hair.facial = Number(v); }); return;
    case 'hb-ok': C.send({ t: 'look', a: 'cut', poi: shop.poi, c: code() }); close(false); return;
    case 'style': outStyle = v; renderPage(); return;
    case 'obase': outBase = v; renderPage(); return;
    case 'slot': outSlot = v; renderPage(); return;
    case 'ctarget': ctarget = v; renderPage(); return;
    case 'piece': {
      const id = Number(v), P = LK.PIECES[id];
      setL((L) => {
        const cur = L.outfit[outSlot];
        if (!P) { L.outfit[outSlot] = null; return; }
        // (the colors its tile shows - the piece's own; the owner, 11-17: "you see a red shirt, choose it and a white shirt is
        // equipped". The same piece picked again keeps the colors you gave it)
        L.outfit[outSlot] = cur && cur.id === id ? { ...cur } : { id, c: P.c, t: P.t, p: P.d.p || 0 };
        if (outSlot === 'set') { L.outfit.top = null; L.outfit.bottoms = null; }
        if ((outSlot === 'top' || outSlot === 'bottoms') && L.outfit.set) { const S2 = L.outfit.set; L.outfit.set = null; if (outSlot === 'top' && !L.outfit.bottoms) L.outfit.bottoms = LK.item('Jeans'); if (outSlot === 'bottoms' && !L.outfit.top) L.outfit.top = { ...LK.item('Plain tee'), c: S2.c }; }
      });
      return;
    }
    case 'colour': setL((L) => { const it = L.outfit[outSlot]; if (it) it[ctarget] = Number(v); }); return;
    case 'pattern': setL((L) => { const it = L.outfit[outSlot]; if (it) it.p = Number(v); }); return;
    case 'zip': setL((L) => { LK.setZipped(L.outfit[outSlot], Number(v)); }); return;
    case 'sh-zip': setL((L2) => { const P = LK.PIECES[shopSel], it = P && L2.outfit[P.slot]; if (it && it.id === shopSel) LK.setZipped(it, Number(v)); }); return;
    case 'complete': { const V = completeLooks()[Number(v)]; if (V) setL((L) => { L.outfit = V.outfit; }); return; }
    case 'sv-name': { const i = root.querySelector('.cc-name'); if (i) { i.value = v; i.focus(); } return; }
    case 'sv-save': {
      const i = root.querySelector('.cc-mine .cc-name'), n = i ? i.value.trim() : '';
      if (!n) { if (i) i.focus(); if (C.toast) C.toast('Give the look a name first.', 'warn'); return; }
      const no = state.free || devWear ? [] : WD.unowned(state.own || [], look);   // (try on anything; keep only what you own)
      if (no.length) { const S = WD.STORES[WD.sellerOf(no[0])]; if (C.toast) C.toast(`You don't own the ${LK.PIECES[no[0]].name} yet${S ? ` - ${S.name} sells it` : ''}.`, 'warn'); return; }
      if (devWear) devSend({ n }); else C.send({ t: 'look', a: 'save', n, c: code() });
      naming = false; renderPage();
      return;
    }
    case 'sv-apply': {
      const s = (state.saved || [])[Number(v)], L = s && LK.decodeLook(s.c);
      if (!L) return;
      hist.push(code()); look = L; drawPreview(); renderPage();
      if (devWear) devSend({}); else C.send({ t: 'look', a: 'set', c: s.c });
      if (C.toast) C.toast(`Wearing: ${s.n}`, 'good');
      return;
    }
    case 'sv-ren': renaming = Number(v); mineMenu = -1; naming = false; renderPage(); return;
    case 'sv-ok': {
      const i = root.querySelector('.cc-mine input');
      if (i && renaming >= 0) C.send({ t: 'look', a: 'ren', i: renaming, n: i.value.trim() });
      renaming = -1; renderPage(); return;
    }
    case 'sv-del': {
      if (el && el.dataset.armed && performance.now() - Number(el.dataset.armed) < 3000) { C.send({ t: 'look', a: 'del', i: Number(v) }); return; }
      if (el) { el.dataset.armed = String(performance.now()); el.textContent = 'Sure?'; }
      return;
    }
    default:
  }
}

function wheelShow() {
  const s = (state.saved || [])[wheelSel], L = s && LK.decodeLook(s.c);
  if (L) look = L;
  drawPreview();
  renderPage();
}

// ---- the pad and the keyboard: spatial focus -------------------------------------------------------------------------------
function focusables() { return [...root.querySelectorAll('button, input')].filter((b) => !b.disabled && b.offsetParent !== null); }
function setFocus(el) {
  root.querySelectorAll('.pfocus').forEach((x) => x.classList.remove('pfocus'));
  focusEl = el;
  if (!el) return;
  el.classList.add('pfocus');
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function refocus() {
  if (!focusEl || !focusEl.isConnected) {
    const key = focusEl && focusEl.dataset ? `[data-act="${focusEl.dataset.act}"]${focusEl.dataset.v !== undefined ? `[data-v="${focusEl.dataset.v}"]` : ''}` : null;
    const again = key && root.querySelector(key);
    if (again) setFocus(again); else if (focusEl) setFocus(null);
  } else setFocus(focusEl);
}
function move(dx, dy) {
  const f = focusables();
  if (!f.length) return;
  if (!focusEl || !focusEl.isConnected) { setFocus(f.find((b) => b.closest('.cc-page')) || f[0]); return; }
  const r0 = focusEl.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
  let best = null, bd = Infinity;
  for (const b of f) {
    if (b === focusEl) continue;
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ddx = x - cx, ddy = y - cy;
    const along = dx ? ddx * dx : ddy * dy, across = dx ? Math.abs(ddy) : Math.abs(ddx);
    if (along <= 2) continue;
    const d = along + across * 2.5;
    if (d < bd) { bd = d; best = b; }
  }
  if (best) setFocus(best);
}
function press() {
  if (!focusEl || !focusEl.isConnected) return;
  if (focusEl.tagName === 'INPUT' && focusEl.type === 'text') { focusEl.focus(); focusEl.click(); return; }   // (the caret - and, for a pad, its keys: client/chat.js keysFor hears the click)
  if (focusEl.tagName === 'INPUT') return;
  focusEl.click();
}
function slide(d) {
  if (focusEl && focusEl.tagName === 'INPUT' && focusEl.type === 'range') {
    const v = Math.max(Number(focusEl.min), Math.min(Number(focusEl.max), Number(focusEl.value) + d));
    if (v !== Number(focusEl.value)) { hist.push(code()); focusEl.value = String(v); setL((L) => { L.body.height = v; }, false); }
    return true;
  }
  return false;
}
// a pad frame (main.js overlayPad): true when it was ours
export function pad(input) {
  if (!isOpen()) return false;
  if (mode === 'wheel') {
    const d = input.menuLR || input.menuNav;
    if (d) act('wh-step', String(d));
    if (input.menuSelect) act('wh-apply');
    if (input.menuBack || input.padStart) close(false);
    return true;
  }
  if (input.menuNav) move(0, input.menuNav);
  if (input.menuLR && !slide(input.menuLR)) move(input.menuLR, 0);
  if (input.menuSelect) press();
  if (input.menuBack) { if (renaming >= 0) { renaming = -1; renderPage(); } else close(true); }
  if (input.padStart) close(true);
  return true;
}
// a key (main.js onKey): true when it was ours
export function key(k) {
  if (!isOpen()) return false;
  if (mode === 'wheel') {
    if (k === 'ArrowLeft' || k === 'KeyA' || k === 'ArrowUp' || k === 'KeyW') act('wh-step', '-1');
    else if (k === 'ArrowRight' || k === 'KeyD' || k === 'ArrowDown' || k === 'KeyS') act('wh-step', '1');
    else if (k === 'Enter' || k === 'Space' || k === 'KeyE') act('wh-apply');
    else if (k === 'Escape') close(false);
    return true;
  }
  if (k === 'ArrowUp' || k === 'KeyW') { move(0, -1); return true; }
  if (k === 'ArrowDown' || k === 'KeyS') { move(0, 1); return true; }
  if (k === 'ArrowLeft' || k === 'KeyA') { if (!slide(-1)) move(-1, 0); return true; }
  if (k === 'ArrowRight' || k === 'KeyD') { if (!slide(1)) move(1, 0); return true; }
  if (k === 'Enter' || k === 'Space' || k === 'KeyE') { press(); return true; }
  if (k === 'Escape') { close(true); return true; }
  if (k === 'KeyQ') { dir = (dir + 1) % 8; drawPreview(); return true; }
  return true;   // (nothing else reaches the game while the creator is open)
}
