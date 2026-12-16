// The HUD's information (UI-4, the overhaul the owner approved on 2026-10-24; his bar: "information should come and go
// as necessary but not linger and take up visual real estate"). Loaded with the HUD (client/hud.js starts it as the
// game opens), out of the page's first load. What it keeps:
//   - the vitals' numbers, and the status line in plain words: who you are (the faction chip), Samaritan, Criminal XP,
//     what's on your record, what's wearing off (the HUD shows only what's happening to you now - UI-8: the standing
//     numbers are in the phone's Skills);
//   - progressive disclosure: the stars only while you're wanted (and a few seconds after), the weapon plate small
//     with your fists out and nothing going on, gone on a phone when there's nothing to switch to;
//   - the job card under the minimap: the job, the call it's on, step N of M, the objective, how far, the time left -
//     big for a few seconds when a step comes in (or on a tap or a click), then a one-line chip; the pay when it's
//     done, then it goes;
//   - the vehicle chip: the name, the speed, the height in the air - only in a vehicle;
//   - the first-time hint strips (driving, flying, a horse, a boat, a board, the cinematic mode): the keys, the pad's
//     buttons or the touch slots' own names, at most HINT_TIMES times on this device for this character, then never
//     again - the Guide has it (the owner, 11-16: "they show up once or twice then don't need to keep going");
//   - on a keyboard or a pad, the prompt kept by you (below you on the screen); on touch it has its slot above the thumbs.
// hud.js calls me(me, prev) with each self record; main.js frame(f) each frame and hint(state) for the cinematic mode.
import { WEAPONS } from '../shared/items.js';
import { VEHICLE_BY_INDEX } from '../shared/vehicles.js';
import { KB, PAD, TOUCH } from '../shared/controls.js';
import { TOUCH_STATES } from '../shared/touchcontrols.js';
import { input } from './input.js';
import { icon, faceOf, faceChip } from './touchicons.js';
import { promptTile } from './glyphs.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
export const PX_PER_M = 32;   // (the world's scale: a tile, 32 px, a metre)
export const fmtDist = (px) => (px >= 1000 * PX_PER_M ? `${(px / 1000 / PX_PER_M).toFixed(1)} KM` : `${Math.max(1, Math.round(px / PX_PER_M / 10) * 10)} M`);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const JOB_BIG_MS = 5000;     // the card stays big this long when a step comes in or it's tapped, then folds to a chip
export const JOB_PAID_MS = 3500;    // the pay shows this long on the card
export const STARS_AFTER_MS = 8000; // the stars stay this long after the police stop looking
// The cap on every control hint of this kind (a device's glyph + what it does): shown at most this many times, then never
// again (the owner, 11-16). Counted per device (this page's storage, per character): the strips are the page's own, the
// server never sees them. test/hudinfo.test.js checks every strip goes through hintDue.
export const HINT_TIMES = 2;
export const HINT_MS = 7000;        // and stays up this long (or till you stop doing it)
export const STAM_REST_MS = 2500;   // stamina full this long and its row folds away (UI-9)

// ---- the status line ---------------------------------------------------------------------------------------------
// [label, value, tone] chips; flag: what's happening to you now; stat: the standing numbers (the phone's Skills shows
// them - UI-8); the role chip first
export function statusChips(me) {
  const out = [];
  const role = me.faction === 'enforcer' ? `Police · ${me.rank || 'Officer'}` : { citizen: 'Citizen', criminal: 'Criminal', hunter: 'Bounty hunter' }[me.faction] || 'Citizen';
  out.push({ k: 'role', t: role, cls: me.faction || 'citizen' });
  if (me.faction === 'enforcer' && me.misconduct && me.misconduct.n) out.push({ k: 'flag', t: 'Misconduct', v: `${me.misconduct.n}/${me.misconduct.max}`, cls: me.misconduct.n >= me.misconduct.max ? 'bad' : 'warn' });
  out.push({ k: 'stat', t: 'Samaritan', v: String(me.sam | 0), cls: 'good' });
  out.push({ k: 'stat', t: 'Criminal XP', v: String(me.cexp | 0), cls: 'warn' });
  if (me.felonies > 0 && me.faction !== 'criminal') out.push({ k: 'stat', t: 'Record', v: `${me.felonies} ${me.felonies === 1 ? 'felony' : 'felonies'}`, cls: 'warn' });
  if (me.bleeding) out.push({ k: 'flag', t: 'Bleeding', cls: 'bad' });
  // (no chip for the police's memory of your peak wanted level - the owner, 11-03: it still works, server law.js, and
  // shows itself when a disguise is blown)
  if (me.bounty > 0) out.push({ k: 'flag', t: 'Bounty', v: money(me.bounty) + ' on you' + (me.btime ? ` · ${Math.max(1, Math.ceil(me.btime.left / 60))} min${me.btime.paused ? ' (paused)' : ''}` : ''), cls: 'bad', ck: money(me.bounty) });
  const B = me.buffs || {};
  for (const [k, n] of [['coffee', 'Coffee'], ['energy', 'Energy'], ['wine', 'Wine'], ['scent', 'Scent']]) if (B[k] > 0) out.push({ k: 'flag', t: n, v: `${Math.ceil(B[k])}s`, cls: 'good' });
  if (B.hearty > 0) out.push({ k: 'flag', t: 'Well fed', v: `${Math.ceil(B.hearty / 60)}m`, cls: 'good' });
  if (B.bath > 0) out.push({ k: 'flag', t: 'Refreshed', v: `${Math.ceil(B.bath / 60)}m`, cls: 'good' });   // (a soak, a hot spring, a film in a home theater)
  // (UI-9, the owner's minimal HUD: no "Light on" chip - the light in the world and its lit button say it - and no
  // "Ghost": that's your body left behind while you're offline, never seen by you playing)
  return out;
}
// The HUD's share of them (UI-9, the owner 2026-11-03: "remove unnecessary messages from lingering forever ... keep the
// UI minimal and clean"): only what's happening to you now - the flags, and who you are when it isn't a citizen. Each
// comes in as a chip in words when it starts or changes (a new bounty, another misconduct mark, going on duty), stays
// STATUS_MS, then folds to its icon alone; a tap or a click on the row brings the words back for a while. The standing
// numbers (Samaritan, Criminal XP, the record) aren't on the HUD at all: the phone's Skills has them.
export const STATUS_MS = 4500;
const CHIP_IC = { Misconduct: 'warn', Bleeding: 'blood', Bounty: 'bounties', Coffee: 'coffee', Energy: 'bolt', Wine: 'wine', Scent: 'fresh', 'Well fed': 'food', Refreshed: 'fresh' };
const ROLE_IC = { enforcer: 'police', criminal: 'mask', hunter: 'aim' };
export function hudChips(me) {
  return statusChips(me).filter((c) => c.k === 'flag' || (c.k === 'role' && c.cls !== 'citizen'))
    .map((c) => ({ ...c, ic: c.k === 'role' ? ROLE_IC[c.cls] || 'info' : CHIP_IC[c.t] || 'info', ck: c.k === 'role' ? c.t : c.t === 'Misconduct' ? `${c.t}|${c.v}` : `${c.t}|${c.ck || ''}` }));
}
// open: the words; folded: the icon alone (its words for a tooltip and a screen reader)
const chipHtml = (c, open = true) => open
  ? `<span class="hchip ${c.k} ${c.cls}">${c.ic ? icon(c.ic) : ''}${esc(c.t)}${c.v ? ` <b>${esc(c.v)}</b>` : ''}</span>`
  : `<span class="hchip pip ${c.k} ${c.cls}" role="img" title="${esc(c.t + (c.v ? ' ' + c.v : ''))}" aria-label="${esc(c.t + (c.v ? ' ' + c.v : ''))}">${icon(c.ic)}</span>`;
export const statusHtml = (me, open = true) => hudChips(me).map((c) => chipHtml(c, open)).join('');
// which chips are open at a time: seen { t -> { ck, until } } (updated), openUntil: the row tapped open till then
export function statusOpen(chips, seen, now, openUntil = 0) {
  const live = new Set();
  for (const c of chips) {
    live.add(c.t);
    const s = seen.get(c.t);
    if (!s || s.ck !== c.ck) seen.set(c.t, { ck: c.ck, until: now + STATUS_MS });
  }
  for (const t of [...seen.keys()]) if (!live.has(t)) seen.delete(t);
  return chips.map((c) => now < seen.get(c.t).until || now < openUntil);
}

// ---- the job card ------------------------------------------------------------------------------------------------
// the card's words for the self record's job (server phone.js jobCardInfo): { head, obj, step }
export function jobWords(j) {
  if (!j) return null;
  let obj = String(j.text || '').replace(/^▶\s*/, '');
  if (j.k) obj = obj.replace(/^[A-Za-z&' -]{2,24}:\s+/, '');   // ("Taxi: cruising for a fare" under TAXI: "Cruising for a fare")
  obj = obj.charAt(0).toUpperCase() + obj.slice(1);
  const head = [j.k ? j.k.toUpperCase() : '', j.n ? `${String(j.u || 'Call').toUpperCase()} ${j.n}` : ''].filter(Boolean).join(' · ');
  return { head, obj, step: j.step ? `STEP ${j.step[0]} OF ${j.step[1]}` : '' };
}
// what makes a new step (the card comes up big and says so)
// the card's markup: o { big, done, dist ('640 M'), time ('SHIFT 9:58'), paid (the pay, $) }
export function jobHtml(j, o = {}) {
  const w = jobWords(j), paid = o.paid > 0 ? `<span class="jc-paid">${o.done ? 'DONE · ' : 'PAID '}+${money(o.paid)}</span>` : '';
  // (UI-9, the concepts UIC-11/12/14: the job's name over the objective, then the clock and how far, each with its icon)
  return o.big
    ? `<div class="jc-h"><span>${esc(w.head || 'THE JOB')}</span></div><div class="jc-o">${esc(o.done ? 'Job done' : w.obj)}</div>${o.dist || paid || o.time || w.step ? `<div class="jc-d">${o.time ? `<span class="jc-t">${icon('clock')}${o.time}</span>` : ''}${o.dist ? `<span class="jc-m">${icon('pin')}${o.dist}</span>` : ''}${paid || (w.step && !o.done ? `<span class="jc-s">${w.step}</span>` : '')}</div>` : ''}`
    : `<i class="jc-dot">${icon('job')}</i>${o.clock && o.time ? `<span class="jc-t">${o.time}</span>` : ''}<span class="jc-o">${esc(w.obj)}</span>${o.dist ? `<span class="jc-d">${o.dist}</span>` : ''}${paid}`;   // (a run against the clock: its clock on the chip too - Crazy Taxi)
}
export const jobKey = (j) => (j ? `${j.k || ''}|${j.n || 0}|${j.step ? j.step.join('/') : j.stage || ''}|${j.text || ''}` : '');

// ---- the hint strips ---------------------------------------------------------------------------------------------
// each state's: [action, what it does] - the action named as shared/controls.js names it; per device where it differs
export const HINTS = {
  foot: { all: [['move', 'move'], ['sprint', 'sprint'], ['dive', 'roll'], ['vehicle', 'get in'], ['nextw', 'next weapon']], touch: [['move', 'walk - all the way out runs'], ['dive', 'roll'], ['vehicle', 'get in']] },
  drive: { all: [['move', 'steer and drive'], ['dive', 'handbrake'], ['horn', 'horn'], ['vehicle', 'get out']], pad: [['steer', 'steer'], ['gas', 'gas'], ['brake', 'brake'], ['vehicle', 'get out']] },
  air: { all: [['move', 'fly'], ['climb', 'climb'], ['descend', 'down'], ['vehicle', 'get out once landed']] },
  horse: { all: [['move', 'ride'], ['sprint', 'gallop'], ['dive', 'stop'], ['vehicle', 'get off']] },
  boat: { all: [['move', 'steer'], ['dive', 'brake'], ['horn', 'horn'], ['vehicle', 'get off at a dock']], pad: [['steer', 'steer'], ['gas', 'gas'], ['brake', 'brake'], ['vehicle', 'get off']] },
  board: { all: [['move', 'push and steer'], ['dive', 'ollie'], ['trick', 'tricks'], ['vehicle', 'step off']] },
  cine: { kbm: [['F2', 'the HUD back'], ['F4', 'the camera panel'], ['F8', 'a picture'], ['ESC', 'back to you']], pad: [['Y', 'the camera panel'], ['X', 'a picture'], ['B', 'back to you']], touch: [['TAP', 'the camera bar'], ['✕', 'leave the cinematic mode']] },
};
export const HINT_STATES = Object.keys(HINTS);
const TOUCH_STATE_OF = { drive: 'drive', air: 'air', horse: 'horse', boat: 'boat', board: 'board' };   // (no swimming strip: the owner, 11-16)
// the strip for a state on a device ('kbm' | 'pad' | 'touch'): [[glyph, words, kind]] - kind 'key' | 'pad' | 'touch'
export function hintStrip(state, dev) {
  const H = HINTS[state];
  if (!H) return [];
  const kind = dev === 'pad' ? 'pad' : dev === 'touch' ? 'touch' : 'key';
  const list = H[dev] || H.all;
  if (!list) return [];
  if (state === 'cine') return list.map(([g, w]) => [g, w, kind]);
  const slots = TOUCH_STATES[TOUCH_STATE_OF[state]] || {};
  const touchName = (a) => { for (const k in slots) if (slots[k][0] === a) return slots[k][1]; return TOUCH[a] || a.toUpperCase(); };
  // (on touch the move stick goes without saying in a vehicle or on a board: the slots' own names, what each does)
  // (and a button that says its own words needs no words beside it: HORN horn, CLIMB climb - Direction A's words)
  let L = dev === 'touch' && ['drive', 'air', 'horse', 'boat', 'board'].includes(state) ? list.filter(([a]) => a !== 'move') : list;
  if (dev === 'touch') while (L.length > 2) { const i = L.findIndex(([a, w]) => touchName(a).toLowerCase() === w); if (i < 0) break; L = L.filter((_, k) => k !== i); }   // (two at least)
  return L.map(([a, w]) => [dev === 'pad' ? (PAD[a] || [a.toUpperCase()])[0] : dev === 'touch' ? (a === 'move' ? 'LEFT THUMB' : touchName(a)) : (KB[a] || a.toUpperCase()), w, kind, a]);   // (the action: on touch the chip is the button's own icon - UI-8)
}
// how many times each strip has shown, per character, on this device (localStorage - a convenience: none in a private
// window, and the strips just show again)
const HKEY = 'cla.hints';
export function hintCounts(store, pid) {
  try { const v = JSON.parse(store.getItem(HKEY) || '{}'); return (v && v[pid]) || {}; } catch { return {}; }
}
export function hintDue(store, pid, state, times = HINT_TIMES) { return HINTS[state] ? (hintCounts(store, pid)[state] || 0) < times : false; }
export function hintSeen(store, pid, state) {
  try {
    const v = JSON.parse(store.getItem(HKEY) || '{}') || {}, c = (v[pid] ||= {});
    c[state] = (c[state] || 0) + 1;
    store.setItem(HKEY, JSON.stringify(v));
  } catch { /* storage blocked */ }
}
// (on touch the chip is the button as it looks - its color, its symbol or its word (client/touchicons.js faceChip); the
// left thumb keeps its words. A key or a pad button its prompt tile, where the pack has one)
export const hintHtml = (list) => list.map(([g, w, k, a]) => k === 'touch' && a && a !== 'move'
  ? `<span class="hint">${faceChip(a, esc(g), faceOf(a, g))}${esc(w)}</span>`
  : `<span class="hint">${(k !== 'touch' && promptTile(g, k === 'pad')) || `<span class="${k === 'pad' ? 'g-pad g-sys' : k === 'touch' ? 'g-touch' : 'g-key'}">${esc(g)}</span>`}${esc(w)}</span>`).join('');
const dev = () => (input.device === 'gamepad' ? 'pad' : input.device === 'touch' ? 'touch' : 'kbm');
let store = null;
try { store = globalThis.localStorage || null; } catch { store = null; }
const memStore = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

// ---- the HUD's information ---------------------------------------------------------------------------------------
// H: the HUD (client/hud.js); ctx (main.js, once it's in): { pos() your place in the world, self() yours on the screen,
// pid(), openLog() }
export function createInfo(H) {
  const st = store || memStore();
  const I = { ctx: null, sig: '', chips: null, seen: new Map(), stOpen: 0, stNext: Infinity, stFullAt: 0, stRest: false, wantedAt: 0, job: { key: '', at: 0, bigUntil: 0, j: null, paid: 0, paidUntil: 0, left: 0, leftAt: 0, gone: false }, veh: { sig: '', at: 0, lx: 0, ly: 0, lt: 0, v: 0 }, hint: { state: '', until: 0 }, stN: -1, pr: { x: -1, y: -1 } };
  const stEl = $('status');
  if (stEl) stEl.addEventListener('click', () => { I.stOpen = performance.now() + STATUS_MS; drawStatus(performance.now()); });
  const jobEl = $('job');
  if (jobEl) {
    jobEl.setAttribute('role', 'button');
    // (a tap or a click on it: the phone's Jobs app, the job you're on at its top with Show on map and Quit job - the
    // owner, 11-06: "How do you quit a job you started?" - or the activity, Quit golf, Quit bowling...: 11-12; the card
    // done and showing its pay: folded away as before)
    jobEl.addEventListener('click', () => {
      const J = I.job;
      if (J.key && H.openJob) { H.openJob(); return; }
      J.bigUntil = jobEl.classList.contains('big') ? 0 : performance.now() + JOB_BIG_MS; drawJob(performance.now());
    });
  }

  function me(me, prev) {
    const now = performance.now();
    // the vitals' numbers
    const hn = $('hp-n'); if (hn) { const v = String(Math.max(0, Math.round(me.hp))); if (hn.textContent !== v) hn.textContent = v; }
    // the status line: in words when it starts or changes, then its icon alone (UI-9)
    I.chips = hudChips(me);
    drawStatus(now);
    // the stars: while wanted, and a few seconds after
    if (me.wanted > 0) I.wantedAt = now;
    const stars = $('stars');
    if (stars) { stars.classList.toggle('recent', !(me.wanted > 0) && I.wantedAt > 0 && now - I.wantedAt < STARS_AFTER_MS); }
    // the weapon plate: small with your fists out and nothing going on; on a phone gone with nothing to switch to
    const w = WEAPONS[me.weapon] || WEAPONS.fists, calm = me.weapon === 'fists' && !(me.wanted > 0) && !me.fight;
    const wp = $('weapon');
    if (wp) { wp.classList.toggle('compact', calm); wp.classList.toggle('none', calm && (me.weapons || []).length <= 1); wp.classList.toggle('gun', w.type === 'gun'); }
    // the job card: a new step comes up big; the pay on it once it's done
    const J = I.job, j = me.job && !me.dead ? me.job : null, key = jobKey(j);
    const paidNow = prev && me.cash > prev.cash && (key !== J.key || (J.key && !j)) ? me.cash - prev.cash : 0;
    if (paidNow > 0 && J.key) { J.paid = paidNow; J.paidUntil = now + JOB_PAID_MS; }
    if (paidNow > 0 && J.key && !j && H.moment) H.moment('JOB DONE', `+${money(paidNow)}`, 'good');   // (UIC-15: the job's done and paid)
    if (key !== J.key) {
      const was = J.key;
      J.key = key;
      if (j) { J.bigUntil = now + JOB_BIG_MS; J.at = now; J.isNew = !!was; }
    }
    if (j) { J.j = j; if (j.left !== undefined) { J.left = j.left; J.leftAt = now; } }
    else if (!(J.paidUntil > now)) J.j = null;
    drawJob(now);
  }

  function drawStatus(now) {
    const el = $('status');
    if (!el || !I.chips) return;
    const open = statusOpen(I.chips, I.seen, now, I.stOpen);
    // (a phone: one chip in words at a time - the newest; the row stays one line beside the minimap, clear of the middle)
    if (input.device === 'touch' && !(now < I.stOpen) && open.filter(Boolean).length > 1) {
      let k = -1; I.chips.forEach((c, i) => { if (open[i] && (k < 0 || I.seen.get(c.t).until >= I.seen.get(I.chips[k].t).until)) k = i; });
      open.forEach((o, i) => { open[i] = i === k; });
    }
    const html = I.chips.map((c, i) => chipHtml(c, open[i])).join('');
    I.stNext = Math.min(...I.chips.map((c, i) => (open[i] ? Math.max(I.seen.get(c.t).until, I.stOpen) : Infinity)));
    if (html === I.sig) return;
    I.sig = html; el.innerHTML = html;
    const folded = open.some((o) => !o);
    el.classList.toggle('folded', folded);
    el.classList.toggle('all', now < I.stOpen);   // (tapped open: every chip in words, wrapping if it must)
    el.setAttribute('aria-label', folded ? 'Your status: tap for the details' : 'Your status');
  }

  function drawJob(now) {
    const el = $('job'), J = I.job;
    if (!el) return;
    if (!J.key && !(J.paidUntil > now)) J.j = null;   // (done, and the pay's been shown)
    const j = J.j;
    if (!j) { if (!el.classList.contains('hidden')) { el.classList.add('hidden'); el.innerHTML = ''; el.dataset.sig = ''; } return; }
    const done = !J.key && J.paidUntil > now, big = done || now < J.bigUntil || now < J.paidUntil;
    const w = jobWords(j), ctx = I.ctx;
    let dist = '';
    if (!done && ctx && (j.x || j.y)) { const p = ctx.pos(); if (p) dist = fmtDist(Math.hypot(j.x - p.x, j.y - p.y)); }
    const left = J.left ? Math.max(0, J.left - (now - J.leftAt) / 1000) : 0;
    const run = j.s === 'clock', fl = run && j.fl !== undefined ? Math.max(0, j.fl - Math.floor((now - J.leftAt) / 1000)) : -1;
    const time = left > 0 && !done ? `${j.s === 'shift' && input.device !== 'touch' ? 'SHIFT ' : ''}${clock(left)}${fl >= 0 ? ` · FARE ${fl}s` : ''}` : '';
    const paid = J.paidUntil > now && J.paid > 0 ? J.paid : 0;
    const sig = `${big}|${w.head}|${w.obj}|${dist}|${time}|${paid}|${J.isNew && now - J.at < 1600}`;
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    el.classList.remove('hidden');
    el.classList.toggle('big', big); el.classList.toggle('chip', !big);
    el.classList.toggle('new', !!(J.isNew && now - J.at < 1600));
    el.classList.toggle('paid', !!paid);
    el.classList.toggle('hot', run && left > 0 && left < 10);
    el.setAttribute('aria-label', done ? 'The job: done' : 'The job: open it on your phone (Show on map, Quit job)');
    el.innerHTML = jobHtml(j, { big, done, dist, time, paid, clock: run });
  }

  // each frame: f { veh (the vehicle you're in, or null), driver, board, swim, cine, now, pred (S.pred), stam }
  function frame(f) {
    const now = f.now;
    // the stamina's number (its bar: main.js)
    const sn = $('st-n'); if (sn && f.stam !== undefined) { const v = Math.round(f.stam); if (v !== I.stN) { I.stN = v; sn.textContent = String(Math.max(0, v)); } }
    // stamina only when it matters (UI-9, the owner's minimal HUD): its row folds away once it's been full a moment (and
    // in a vehicle), back the moment you spend it
    if (f.stFull !== undefined) {
      if (!f.stFull) I.stFullAt = 0; else if (!I.stFullAt) I.stFullAt = now;
      const rest = !!I.stFullAt && now - I.stFullAt > STAM_REST_MS;
      if (rest !== I.stRest) { I.stRest = rest; $('vitals')?.classList.toggle('st-rest', rest); }
    }
    // the vehicle chip
    const V = I.veh, vc = $('vchip');
    if (vc) {
      const e = f.veh, def = e && e.d ? VEHICLE_BY_INDEX[e.d.m] : null;
      if (!def) { if (V.sig) { V.sig = ''; vc.classList.add('hidden'); } }
      else if (now - V.at > 200) {
        let sp = 0;
        if (f.driver && f.pred && f.pred.kind === 'veh') sp = Math.hypot(f.pred.s.vx, f.pred.s.vy);
        else { const dt = (now - V.lt) / 1000; if (V.lt && dt > 0) sp = Math.hypot((e.rx ?? e.x) - V.lx, (e.ry ?? e.y) - V.ly) / dt; V.lx = e.rx ?? e.x; V.ly = e.ry ?? e.y; V.lt = now; }
        V.v += (sp - V.v) * 0.5;
        V.at = now;
        const kmh = Math.round(V.v / PX_PER_M * 3.6), alt = def.kind === 'air' ? Math.round(Math.max(0, (f.driver && f.pred && f.pred.s.alt !== undefined ? f.pred.s.alt : e.ralt || 0)) / PX_PER_M) : null;
        const name = def.horse ? 'Horse' : def.name, hp = def.horse ? -1 : Math.round(Math.max(0, Math.min(1, e.hp ?? 1)) * 10);
        const sig = `${name}|${kmh}|${alt}|${hp}`;
        if (sig !== V.sig) {
          V.sig = sig;
          vc.innerHTML = `<b>${esc(name)}</b>${alt !== null ? `<span class="vc-alt">ALT ${alt} M</span>` : ''}<span class="vc-spd">${kmh} <small>KM/H</small></span>${hp >= 0 ? `<span class="vc-hp${hp <= 3 ? ' low' : ''}" title="Condition">${icon('repair')}<i style="--v:${hp / 10}"></i></span>` : ''}`;
          vc.classList.toggle('air', alt !== null);
          vc.classList.remove('hidden');
        }
      }
    }
    // a status chip's words fold to its icon when their time is up
    if (now >= I.stNext) drawStatus(now);
    // the job card: its distance and its clock run on; folds to a chip after a few seconds
    if (I.job.j && now - (I.job.drawn || 0) > 250) { I.job.drawn = now; drawJob(now); }
    // the hint strips: the first few times you're doing each
    const vd = f.veh && f.veh.d ? VEHICLE_BY_INDEX[f.veh.d.m] : null;
    const state = f.cine ? 'cine' : !f.veh ? (f.board ? 'board' : f.swim ? '' : input.device !== 'touch' && !f.dead ? 'foot' : '') : !f.driver || !vd ? '' : vd.kind === 'air' ? 'air' : vd.horse ? 'horse' : vd.kind === 'boat' ? 'boat' : 'drive';
    if (state !== I.hint.state) { I.hint.state = state; if (state) hint(state, now); else showStrip(null); }
    else if (I.hint.until && now > I.hint.until) showStrip(null);
    // (the prompt has one slot on every device since UI-9: bottom centre, over the hint line - the concepts UIC-11/12 -
    // clear of the middle of the screen; style.css #hud-low)
  }

  // a hint strip for a state, if it's due (the cinematic mode asks directly: client/director.js)
  function hint(state, now = performance.now()) {
    const pid = (I.ctx && I.ctx.pid && I.ctx.pid()) || 'me';
    if (!hintDue(st, pid, state)) { showStrip(null); return false; }
    hintSeen(st, pid, state);
    showStrip(hintStrip(state, dev()));
    I.hint.until = now + HINT_MS;
    return true;
  }
  function showStrip(list) {
    const el = $('hints');
    if (!el) return;
    if (!list || !list.length) { I.hint.until = 0; if (!el.classList.contains('off')) el.classList.add('off'); return; }
    el.innerHTML = hintHtml(list);
    el.classList.remove('off', 'hidden');
  }

  return { me, frame, hint, showStrip, drawJob, setCtx(c) { I.ctx = c; }, state: I };
}
