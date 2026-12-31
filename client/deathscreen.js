// The knocked-out screen (task #403, reworked for UI-4 to the LandDeath mockup; hud.js loads it a few seconds into the
// game, so the page doesn't carry it). Its phases (deathPanel):
//   - 'scene': for DEATH_REVEAL_S only the title over where it happened, the camera pulling back (main.js), red at the
//     edges round it (U11);
//   - 'open': the map of the places to wake up beside the panel (upright: the map over it) - KNOCKED OUT (or WASTED),
//     how it happened (on a phone too), the choices while you're down (call for help, the ambulance or the rescue boat,
//     cancel the request), the places to wake up as numbered rows matching the numbered marks on the map (tap either),
//     WAKE UP HERE and the time till you wake on your own;
//   - 'bar': the back control (Esc, B on a pad, ▾ HIDE) - or WAKE UP HERE - folds it to a slim bar with the countdown, to
//     watch the scene; the same control, or a tap on the bar, opens it again.
// Waking up always comes when the timer runs out (shared/rules.js RESPAWN_SECONDS: "whatever you press"): WAKE UP HERE
// settles the place and folds the choices away. The choices take keys and pad buttons only while they show (main.js
// reads hud.deathRevealed): H / X call for help, J / Y the ambulance, C / LB cancel, the arrows / the D-pad the next
// place that way on the map, Enter / A wake up here. While the screen is up a timer redraws it four times a second.
import { DEATH_REVEAL_S } from '../shared/rules.js';
import { input } from './input.js';
import { keyName } from './glyphs.js';
import { icon as pix } from './touchicons.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const WAKE_ROWS = 5;   // the nearest few, drawn big on the map; the rest of the places listed (every hospital,
// clinic, first-aid post and home of yours in the world, nearest first - the owner, 11-03: "only seeing 5") scroll below them and show as smaller marks

// the phase for D { at: when you went down, fold } at now (ms): 'off' alive, 'scene', then 'open' or 'bar'
export function deathPanel(D, dead, now) {
  if (!dead) { D.at = 0; D.fold = false; D.fit = false; D.full = 0; return 'off'; }
  if (!D.at) D.at = now;
  return now - D.at < DEATH_REVEAL_S * 1000 ? 'scene' : D.fold ? 'bar' : 'open';
}
// the back control: folds the choices away, or opens them again - only once they're up (true if it did)
export function deathFold(D, now) {
  if (!D.at || now - D.at < DEATH_REVEAL_S * 1000) return false;
  D.fold = !D.fold;
  return true;
}
// the seconds left before you wake up: the server's count (me.respawnIn) run on from when that update came in
export function deathLeft(D, me, now) {
  if (D.me !== me) { D.me = me; D.meAt = now; }
  return Math.max(0, (me.respawnIn || 0) - (now - D.meAt) / 1000);
}
// what the screen offers for a self record: { title, cause, help: [[action, label, cls, disabled]], places: [the rows,
// nearest first, the picked one among them], wake } - the same flow down (revivable) and wasted
export function deathChoices(me, pick = null) {
  const dn = me.down, down = !!(dn && !dn.finished), opts = me.spawnOpts || [], at = me.deadAt || null;
  const far = (o) => (at && o.x !== undefined ? Math.hypot(o.x - at[0], o.y - at[1]) : 0);
  const chosenId = pick ?? me.spawnChoice;
  const law = (o) => (o.kind === 'police' ? 0 : 1);   // (an officer down: their stations are what is offered, so they lead the list - homes.js)
  const sorted = [...opts].sort((a, b) => law(a) - law(b) || far(a) - far(b));
  const places = sorted, ch = opts.find((o) => o.id === chosenId);
  const wet = dn && dn.wet, aw = wet ? 'rescue boat' : 'ambulance';
  const help = !down ? [] : [
    ['help', dn.help ? 'Call again' : 'Call for help', 'help', false],
    dn.amb ? ['ambx', `Cancel the ${aw}`, 'amb on', false] : ['amb', `${wet ? 'Rescue boat' : 'Ambulance'} $${dn.fee}${dn.ambUsed ? ' (used)' : ''}`, 'amb', !dn.canAmb],
    ...(dn.help ? [['cancel', 'Cancel request', 'cancel', false]] : []),
  ];
  return { title: down ? 'YOU\'RE DOWN' : 'WASTED', cause: me.deathCause || '', help, places: places.map((o) => ({ ...o, d: far(o) / 32, on: !!ch && o.id === ch.id })), chosen: ch || places[0] || null, wake: !!(ch || places.length), down, fee: dn ? dn.fee : 0, wet, canAmb: !!(dn && dn.canAmb) };
}
const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} KM` : `${Math.max(10, Math.round(m / 10) * 10)} M`);
const left = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.ceil(s)} S`);

const CSS = `
#d-panel { position: absolute; left: 50%; bottom: max(16px, env(safe-area-inset-bottom)); transform: translate(-50%, 14px); opacity: 0; z-index: 16; box-sizing: border-box;
  width: min(1000px, calc(100vw - 32px)); height: min(520px, calc(100vh - 32px)); display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(300px, 1fr); gap: var(--s3);
  transition: opacity .4s ease, transform .4s ease; color: var(--cream); font: 600 var(--fs-3) var(--ui); }
#death.reveal #d-panel { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
#d-panel > section { position: relative; min-height: 0; display: flex; flex-direction: column; background: var(--panel-bg); border: 2px solid var(--gold); border-radius: var(--r2); box-shadow: var(--shadow); overflow: hidden; }
#d-map canvas { flex: 1; min-height: 0; width: 100%; display: block; touch-action: none; cursor: crosshair; }
#d-map .dm-tip { position: absolute; left: var(--s3); bottom: var(--s2); font: 600 var(--fs-2) var(--ui); color: var(--cream); text-shadow: var(--halo-s); pointer-events: none; }
#d-side { padding: var(--s3) var(--s4); gap: var(--s2); }
#d-side h2 { margin: 0; display: flex; align-items: center; gap: var(--s3); font: 700 var(--fs-5) var(--pixel); letter-spacing: 2px; color: var(--gold); text-shadow: var(--lift); }
#d-ring { --k: 0; flex: none; display: grid; place-items: center; width: 64px; height: 64px; border-radius: var(--r3); background: conic-gradient(var(--gold) calc(var(--k) * 1turn), var(--navy3) 0); -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 7px), var(--ink) calc(100% - 7px)); mask: radial-gradient(farthest-side, transparent calc(100% - 7px), var(--ink) calc(100% - 7px)); }
#d-ringw { position: relative; flex: none; display: grid; place-items: center; width: 64px; height: 64px; }
#d-ringw > b { position: absolute; font: 700 var(--fs-3) var(--pixel); color: var(--cream); letter-spacing: 0; }
#d-help button { display: inline-flex; align-items: center; gap: var(--s2); }
#d-help .pi24, #d-rows .pi24 { width: 24px; height: 24px; }
#d-rows .ck { flex: none; width: 24px; }
#d-side h2 .d-x { margin-left: auto; }
#d-cause { margin: 0; color: var(--cream); font: 600 var(--fs-3) var(--ui); line-height: 1.25; }
#d-help { display: flex; flex-wrap: wrap; gap: 6px; }
#d-help:empty { display: none; }
#d-help button, .d-x { min-height: var(--tap); padding: 0 var(--s3); border-radius: var(--r2); border: 2px solid var(--gold-a); background: var(--navy); color: var(--cream); font: 700 var(--fs-2) var(--ui); cursor: pointer; touch-action: manipulation; }
#d-help .help { border-color: var(--danger); background: var(--danger-t); }
#d-help .amb.on { border-color: var(--cream); background: var(--navy3); }
#d-help button[aria-disabled=true] { opacity: .45; cursor: default; }
#d-help small { flex-basis: 100%; color: var(--dim); font-size: var(--fs-2); }
#d-note { margin: 0; min-height: 0; color: var(--cream); font: 600 var(--fs-2) var(--ui); line-height: 1.25; }
#d-note:empty { display: none; }
#d-note.bad, #d-note.warn { color: var(--danger); }
#d-note.good { color: var(--gold); }
#d-side i.k { font-style: normal; margin-left: 6px; padding: 0 var(--s1); border-radius: var(--r1); background: var(--cream); color: var(--ink); font: 700 var(--fs-1) var(--pixel); }
#d-side .d-lbl { font: 400 var(--fs-2) var(--pixel); letter-spacing: 1px; color: var(--gold); }
#d-rows { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
#d-rows button { display: flex; align-items: center; gap: 10px; min-height: var(--tap-l); padding: 0 var(--s3); border-radius: var(--r2); border: 2px solid var(--edge); background: var(--navy); color: var(--cream); font: 700 var(--fs-3) var(--ui); text-align: left; cursor: pointer; touch-action: manipulation; }
#d-rows button.on { border-color: var(--gold); background: var(--navy3); }
#d-rows .n { flex: none; display: grid; place-items: center; min-width: 26px; height: 26px; padding: 0 2px; border-radius: var(--r3); background: var(--danger); color: var(--ink); font: 700 var(--fs-2) var(--pixel); }
#d-rows button.on .n { background: var(--gold); }
#d-rows button.on { box-shadow: 0 0 0 2px var(--gold-a); }
#d-rows .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#d-rows .dd { flex: none; font: 400 var(--fs-2) var(--pixel); color: var(--dim); }
#d-go { display: flex; align-items: center; gap: var(--s3); }
#d-wake { flex: 1; min-height: 52px; border: 0; border-radius: var(--r2); background: var(--gold); color: var(--ink); box-shadow: 0 0 0 2px var(--ink), inset 0 -4px 0 var(--gold-d); font: 700 var(--fs-4) var(--pixel); letter-spacing: 2px; cursor: pointer; touch-action: manipulation; }
#d-wake:active { transform: scale(.97); }
#d-auto { flex: none; text-align: right; font: 400 var(--fs-2) var(--pixel); color: var(--dim); line-height: 1.3; }
#d-bar { display: none; }
#death.fold #d-panel { width: auto; height: auto; max-width: calc(100vw - 32px); display: block; cursor: pointer; }
#death.fold #d-panel > section { display: none; }
#death.fold #d-bar { display: flex; align-items: center; gap: var(--s3); min-height: var(--tap); padding: 0 var(--s4); background: var(--panel-bg); border: 2px solid var(--gold); border-radius: var(--r2); box-shadow: var(--shadow); font: 600 var(--fs-3) var(--ui); }
#d-bar b { font: 700 var(--fs-3) var(--pixel); letter-spacing: 2px; color: var(--danger); }
#d-bar .open { color: var(--gold); }
@media (max-height: 520px) { #d-panel { height: calc(100vh - 24px); bottom: 12px; width: calc(100vw - 24px); gap: var(--s2); } #d-side { padding: var(--s2) var(--s3); gap: 6px; } #d-side h2 { font-size: var(--fs-4); } #d-rows button { min-height: var(--tap); } #d-wake { min-height: var(--tap); font-size: var(--fs-3); } }
@media (max-aspect-ratio: 1/1) { #d-panel { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 38%) minmax(0, 1fr); top: max(12px, env(safe-area-inset-top)); bottom: max(12px, env(safe-area-inset-bottom)); height: auto; width: calc(100vw - 24px); } }
`;

let wired = false, timer = 0;
function build(H) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const p = document.createElement('div');
  p.id = 'd-panel';
  p.innerHTML = '<section id="d-map"><canvas></canvas><span class="dm-tip">Tap a marker or a row to choose</span></section>'
    + '<section id="d-side"><h2><span id="d-ringw"><i id="d-ring"></i><b id="d-ring-t"></b></span><span id="d-tag">YOU\'RE DOWN</span><button class="d-x" type="button" id="d-hide"></button></h2><p id="d-cause"></p><div id="d-help"></div><p id="d-note" aria-live="polite"></p><span class="d-lbl">RESPAWN AT</span><div id="d-rows"></div>'
    + '<div id="d-go"><button id="d-wake" type="button">RESPAWN HERE</button><span id="d-auto"></span></div></section>'
    + '<div id="d-bar"><b id="d-bar-t"></b><span id="d-bar-l"></span><span class="open" id="d-bar-o"></span></div>';
  $('death').appendChild(p);
  p.addEventListener('click', (e) => {
    if (H.dp.fold) { back(H); return; }
    if (e.target.closest('#d-hide')) { back(H); return; }
    if (e.target.closest('#d-wake')) { wake(H); return; }
    const r = e.target.closest('#d-rows [data-id]');
    if (r) { const o = (H.me.spawnOpts || []).find((q) => q.id === r.dataset.id); if (o) pick(H, o); return; }
    const hb = e.target.closest('#d-help [data-a]');
    if (hb) H.onDown?.(hb.dataset.a);   // (a greyed-out choice too: the answer says why it can't - the note under them)
  });
  mapInput(H, p.querySelector('canvas'));
}

// a note for the open panel (hud.js toast while it's up): shown under the choices for a few seconds
export function note(H, text, tone = 'info') { H.dp.note = { text: String(text), tone, until: performance.now() + 6000 }; if (H.me) draw(H, H.me); }

// H: the HUD (client/hud.js): H.dp the panel's state, H.spawnPick a spot picked here and not yet echoed by the server
export function draw(H, me) {
  const d = $('death'), now = performance.now(), ph = deathPanel(H.dp, !!me.dead, now);
  H.deathRevealed = ph === 'open';
  if (ph !== 'off' && !timer) { timer = setInterval(() => { if (H.me) draw(H, H.me); }, 250); timer.unref?.(); }
  else if (ph === 'off' && timer) { clearInterval(timer); timer = 0; }
  if (ph === 'off') { d.classList.add('hidden'); d.classList.remove('reveal', 'fold'); H.spawnPick = null; H.dp.me = null; H.dp.woke = false; return; }
  if (!wired) { wired = true; build(H); }
  d.classList.remove('hidden'); d.classList.toggle('reveal', ph !== 'scene'); d.classList.toggle('fold', ph === 'bar');
  const opts = me.spawnOpts || [];
  // (a spot picked here shows at once; the server's echo of it clears the pick)
  if (H.spawnPick === me.spawnChoice || !opts.some((o) => o.id === H.spawnPick)) H.spawnPick = null;
  const C = deathChoices(me, H.spawnPick);
  if ($('d-title').textContent !== C.title) $('d-title').textContent = $('d-tag').textContent = C.title;
  if ($('d-cause').textContent !== C.cause) $('d-cause').textContent = C.cause;
  const kb = input.device === 'keyboard', pad = input.device === 'gamepad';
  const k = (key, padBtn) => (kb ? ` <i class="k">${key}</i>` : pad ? ` <i class="k">${padBtn}</i>` : '');
  const bk = kb || pad ? ` <i class="k">${keyName('back')}</i>` : '';
  const hideH = `▾ HIDE${bk}`;
  if ($('d-hide').innerHTML !== hideH) $('d-hide').innerHTML = hideH;
  // the choices while you're down (the same order as ever: call for help, the ambulance, cancel)
  const keys = { help: ['H', 'X'], amb: ['J', 'Y'], ambx: ['J', 'Y'], cancel: ['C', 'LB'] };
  const hsig = C.help.map((b) => b.join()).join('|') + input.device;
  const hb = $('d-help');
  if (hb.dataset.sig !== hsig) {
    hb.dataset.sig = hsig;
    hb.innerHTML = C.help.map(([a, l, cls, dis]) => `<button type="button" class="${cls}" data-a="${a}"${dis ? ' aria-disabled="true"' : ''}>${pix(a === 'help' ? 'medkit' : a === 'cancel' ? 'close' : C.wet ? 'boat' : 'hospital')}${esc(l)}${k(...keys[a])}</button>`).join('')
      + (C.down && !C.canAmb && !me.down.amb && !me.down.ambUsed ? `<small>(${C.wet ? 'a rescue boat' : 'an ambulance'} needs $${C.fee} in the bank)</small>` : '');
  }
  // what happened to a choice (the server's answer: on its way, can't reach you, not enough in the bank) - the HUD's
  // notes sit under this panel, so it says it here; while the ambulance is driving over, how far off it is
  const N = H.dp.note, dn0 = me.down;
  let nt = N && N.until > now ? N.text : '', nk = N && N.until > now ? N.tone : '';
  if (!nt && C.down && dn0.amb && me.deadAt) { const m = Math.hypot(dn0.amb.x - me.deadAt[0], dn0.amb.y - me.deadAt[1]) / 32; nt = `${C.wet ? 'Rescue boat' : 'Ambulance'} on its way - ${km(m).toLowerCase()} off. Anyone nearby can still help you up first.`; nk = 'good'; }
  const ne = $('d-note');
  if (ne.textContent !== nt) ne.textContent = nt;
  if (ne.className !== nk) ne.className = nk;
  // the places to wake up: numbered rows, the same numbers on the map
  const rows = $('d-rows'), rsig = C.places.map((o) => o.id + (o.on ? '*' : '')).join();
  if (rows.dataset.sig !== rsig) {
    rows.dataset.sig = rsig;
    rows.innerHTML = C.places.map((o, i) => `<button type="button" data-id="${esc(o.id)}" class="${o.on ? 'on' : ''}">${o.kind === 'home' || o.kind === 'police' ? pix(o.kind === 'home' ? 'home' : 'star') : `<span class="n">${i + 1}</span>`}<span class="nm">${esc(o.label)}</span>${me.deadAt && o.x !== undefined ? `<span class="dd">${km(o.d)}</span>` : ''}<span class="ck">${o.on ? pix('check') : ''}</span></button>`).join('');
    requestAnimationFrame(() => rows.querySelector('.on')?.scrollIntoView({ block: 'nearest' }));
  }
  const rem = deathLeft(H.dp, me, now), dn = me.down;
  // the ring by the title (UIC-15): the time till you wake on your own, running down
  if (!H.dp.full || rem > H.dp.full) H.dp.full = Math.max(1, rem);
  $('d-ring').style.setProperty('--k', String(Math.max(0, Math.min(1, rem / H.dp.full))));
  const rs = Math.ceil(rem), rt = `${Math.floor(rs / 60)}:${String(rs % 60).padStart(2, '0')}`;
  if ($('d-ring-t').textContent !== rt) $('d-ring-t').textContent = rt;
  const auto = C.down && dn.held ? 'HELP IS HERE<br>HOLD ON' : rem > 0 ? (C.down && dn.help ? `HELP COMING<br>AUTO IN ${left(rem)}` : `AUTO IN<br>${left(rem)}`) : 'WAKING...';
  if ($('d-auto').innerHTML !== auto) $('d-auto').innerHTML = auto;
  const wk = H.dp.woke ? `✓ RESPAWNING HERE${kb ? ' <i class="k">ENTER</i>' : pad ? ' <i class="k">A</i>' : ''}` : `RESPAWN HERE${kb ? ' <i class="k">ENTER</i>' : pad ? ' <i class="k">A</i>' : ''}`;
  if ($('d-wake').innerHTML !== wk) $('d-wake').innerHTML = wk;
  $('d-wake').disabled = !C.wake;
  // the bar, folded
  $('d-bar-t').textContent = C.title;
  const bl = C.down && dn.held ? 'Help is here - hold on' : C.chosen ? `Waking up at ${C.chosen.label} in ${left(rem).toLowerCase()}` : `Waking up in ${left(rem).toLowerCase()}`;
  if ($('d-bar-l').textContent !== bl) $('d-bar-l').textContent = bl;
  const bo = kb || pad ? `▴ the choices${bk}` : '▴ tap for the choices';
  if ($('d-bar-o').innerHTML !== bo) $('d-bar-o').innerHTML = bo;
  spawnMap(H, me, C, ph === 'open');
}
// the back control (Esc, B, ▾ HIDE, a tap on the bar): fold or open the choices; false before they're up
export function back(H) {
  if (!deathFold(H.dp, performance.now())) return false;
  if (H.me) draw(H, H.me);
  return true;
}
// WAKE UP HERE (Enter, A, the button): the place settled - you wake there when the timer's out - and the choices folded
// away to watch
export function wake(H) {
  const me = H.me;
  if (!me || !me.dead || !H.deathRevealed) return false;
  const C = deathChoices(me, H.spawnPick);
  if (C.chosen) { H.spawnPick = C.chosen.id; H.onRespawn?.(C.chosen.id); }
  H.dp.woke = true;
  if (!H.dp.fold) deathFold(H.dp, performance.now());
  draw(H, me);
  return true;
}
// the next (1) or the previous (-1) place to wake up - with the map up, the next one that way on it (ax: 'h' the
// arrows left and right, 'v' up and down)
export function step(H, s, ax) {
  const me = H.me, opts = (me && me.spawnOpts) || [];
  if (!opts.length || !H.deathRevealed) return;
  const C = deathChoices(me, H.spawnPick), list = C.places.length ? C.places : opts;
  const i = Math.max(0, list.findIndex((o) => o.on));
  let o = list[(i + s + list.length) % list.length];
  const c = list[i];
  if (SM.wm && ax && c && c.x !== undefined) {
    let best = null, bs = Infinity;
    for (const q of list) {
      if (q.id === c.id || q.x === undefined) continue;
      const dx = q.x - c.x, dy = q.y - c.y, along = (ax === 'h' ? dx : dy) * s, side = Math.abs(ax === 'h' ? dy : dx);
      if (along <= 0) continue;
      const sc = along + side * 2;
      if (sc < bs) { bs = sc; best = q; }
    }
    if (best) o = best;
  }
  pick(H, opts.find((q) => q.id === o.id) || o);
}
function pick(H, o) {
  H.spawnPick = o.id; H.onRespawn?.(o.id); H.dp.woke = false;
  if (SM.wm && o.x !== undefined) SM.keepInView(o);
  draw(H, H.me);
}

// ---- the map of the places to wake up (client/worldmap.js, loaded with the screen) ------------------------------
const SM = { wm: null, loading: null, places: [], hits: [], at: null, fitted: false, keepInView: () => {} };
function spawnMap(H, me, C, show) {
  if (!show && SM.wm) return;   // (fetched as you go down, while the scene plays: ready when the choices come up)
  const c = $('d-panel').querySelector('canvas');
  if (!SM.wm) {
    SM.loading ||= import('./worldmap.js').then((M) => { SM.wm = M.createWorldMap(H.map); SM.fitted = false; if (H.me) draw(H, H.me); }).catch((e) => { SM.loading = null; console.warn('[deathscreen] the map', e); });
    return;
  }
  if (SM.wm.map !== H.map) { SM.wm = null; SM.loading = null; return; }
  SM.places = C.places; SM.at = me.deadAt || null; SM.chosen = C.chosen; SM.amb = (C.down && me.down.amb) || null; SM.wet = C.wet;
  if (!SM.fitted) SM.fitted = fit(H, c);
  render(H, c);
}
function mapInput(H, c) {
  // (the pointer in the canvas's own pixels, from its box on screen: on a desktop the panel is scaled with CSS zoom
  // (style.css --zk), and offsetX/Y there didn't match where the marks are drawn - a click never found its place)
  const xy = (e) => { const r = c.getBoundingClientRect(), kx = r.width ? c.clientWidth / r.width : 1, ky = r.height ? c.clientHeight / r.height : 1; return [(e.clientX - r.left) * kx, (e.clientY - r.top) * ky]; };
  const pts = new Map();
  let drag = 0, pinch = 0;
  c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, xy(e)); drag = 0; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  c.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p || !SM.wm) return;
    if (pts.size === 2) {
      pts.set(e.pointerId, xy(e));
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 0 && d > 0) SM.wm.zoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, c.clientWidth, c.clientHeight);
      pinch = d; drag = 99; render(H, c); return;
    }
    const [ex, ey] = xy(e), dx = ex - p[0], dy = ey - p[1];
    drag += Math.abs(dx) + Math.abs(dy);
    if (drag > 6) { SM.wm.pan(dx, dy); render(H, c); }
    pts.set(e.pointerId, xy(e));
  });
  const up = (e) => {
    const was = pts.has(e.pointerId), n = pts.size;
    pts.delete(e.pointerId);
    if (!was || n > 1 || drag > 6 || e.type === 'pointercancel') return;
    const [ex, ey] = xy(e);
    let best = null, bd = 30;   // a tap: the mark under it (or nearest it, within reach)
    for (const [x, y, o] of SM.hits) { const d = Math.hypot(x - ex, y - ey); if (d < bd) { bd = d; best = o; } }
    if (best) pick(H, (H.me.spawnOpts || []).find((q) => q.id === best.id) || best);
  };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); if (SM.wm) { const [wx, wy] = xy(e); SM.wm.zoom(e.deltaY < 0 ? 1.25 : 0.8, wx, wy, c.clientWidth, c.clientHeight); render(H, c); } }, { passive: false });
  // a picked spot off the map's edge (zoomed in): the view moves to it
  SM.keepInView = (o) => {
    const wm = SM.wm, [ox, oy] = wm.origin, sc = wm.scale, x = (o.x - ox) * sc, y = (o.y - oy) * sc;
    if (x < 20 || y < 20 || x > c.clientWidth - 20 || y > c.clientHeight - 20) wm.center(o.x, o.y);
  };
}
// the view at first: where you went down and the places listed in sight
function fit(H, c) {
  const wm = SM.wm, cw = c.clientWidth, ch = c.clientHeight, at = SM.at;
  if (!cw || !ch) return false;
  const pts = [];
  if (at) pts.push(at);
  for (const o of SM.places.slice(0, 3)) if (o.x !== undefined) pts.push([o.x, o.y]);
  if (SM.chosen && SM.chosen.x !== undefined) pts.push([SM.chosen.x, SM.chosen.y]);
  if (!pts.length) return true;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  wm.view.z = 1;
  wm.draw(c, { me: null, mini: H.mini }, 0, 0, 0, { cats: new Set() });   // (works out the fit for this size)
  const need = Math.max((x1 - x0 + 2400) * wm.fit / cw, (y1 - y0 + 2400) * wm.fit / ch);
  wm.view.z = Math.max(1, Math.min(6, 1 / need));
  wm.center((x0 + x1) / 2, (y0 + y1) / 2);
  return true;
}
function render(H, c) {
  const wm = SM.wm;
  if (!wm || !c.clientWidth) return;
  const at = SM.at;
  // the ground, the railway, the district names - no places' icons: only the numbered places to wake up
  // (the district names keep clear of the numbered places and of where you fell - the owner, 11-22)
  const avoid = SM.places.map((o, i) => [o.x, o.y, (o.on ? 18 : i < WAKE_ROWS ? 15 : 11) + 3]).filter((a) => a[0] !== undefined);
  if (at) avoid.push([at[0], at[1], 12]);
  wm.draw(c, { me: null, mini: H.mini }, -1e6, -1e6, 0, { cats: new Set(), avoid });
  const g = c.getContext('2d'), [ox, oy] = wm.origin, sc = wm.scale;
  const P = (x, y) => [(x - ox) * sc, (y - oy) * sc];
  const css = getComputedStyle(document.documentElement), col = (k) => css.getPropertyValue(k).trim();
  const ink = col('--ink'), gold = col('--gold'), danger = col('--danger'), cream = col('--cream'), medic = col('--pocket-green');   // (medic: the clinics' green - a white cross on it, 4.8:1)
  g.font = '700 14px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fellAt = null;
  if (at) {   // where you fell: a red ring (its name after the places, clear of them)
    const [x, y] = P(at[0], at[1]);
    g.strokeStyle = danger; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 9, 0, 6.28); g.stroke();
    fellAt = [x, y];
  }
  SM.hits = [];
  g.font = '700 14px "CLA Pixel", "Barlow Condensed", sans-serif';
  // the far ones first and smaller, so the nearest few (and the picked one) sit on top
  const order = SM.places.map((o, i) => [o, i]).reverse();
  for (const [o, i] of order) {
    if (o.x === undefined) continue;
    const [x, y] = P(o.x, o.y), on = o.on, big = i < WAKE_ROWS || on, r = on ? 18 : big ? 15 : 11;
    if (x < -20 || y < -20 || x > c.clientWidth + 20 || y > c.clientHeight + 20) continue;
    g.font = big ? '700 14px "CLA Pixel", "Barlow Condensed", sans-serif' : '700 11px "CLA Pixel", "Barlow Condensed", sans-serif';
    if (on) { g.fillStyle = 'rgba(226,189,87,.3)'; g.beginPath(); g.arc(x, y, r + 7, 0, 6.28); g.fill(); }
    g.fillStyle = on ? gold : danger; g.strokeStyle = ink; g.lineWidth = 2.5;
    g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); g.stroke();
    g.fillStyle = ink; g.fillText(o.kind === 'home' ? '⌂' : o.kind === 'police' ? '★' : String(i + 1), x, y + 1);
    SM.hits.unshift([x, y, o]);
  }
  if (fellAt) {   // "You fell here": over its ring, or the first side of it no numbered place covers (the owner, 11-22: its words under the "1")
    const [x, y] = fellAt, t = 'You fell here', w = g.measureText(t).width / 2 + 4, h = 9;
    const hit = (cx, cy) => SM.hits.some(([px, py]) => Math.abs(px - cx) < w + 16 && Math.abs(py - cy) < h + 16);
    const spots = [[x, y - 22], [x, y + 24], [x + w + 14, y], [x - w - 14, y], [x, y - 44], [x, y + 46]];
    const [tx, ty] = spots.find(([sx, sy]) => !hit(sx, sy)) || spots[0];
    g.font = '700 14px "CLA Pixel", "Barlow Condensed", sans-serif'; g.fillStyle = ink; g.fillText(t, tx + 1, ty + 1); g.fillStyle = cream; g.fillText(t, tx, ty);
  }
  if (SM.amb) {   // the ambulance (or rescue boat) you called, driving over: a white cross on a green disc (never a red cross - the owner's rule, 10-18), its name under it
    const [x, y] = P(SM.amb.x, SM.amb.y), r = 11;
    g.fillStyle = medic; g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); g.stroke();
    g.fillStyle = cream; g.fillRect(x - 2, y - 7, 4, 14); g.fillRect(x - 7, y - 2, 14, 4);
    const t = SM.wet ? 'Rescue boat' : 'Ambulance';
    g.font = '700 13px "CLA Pixel", "Barlow Condensed", sans-serif'; g.fillStyle = ink; g.fillText(t, x + 1, y + r + 11); g.fillStyle = cream; g.fillText(t, x, y + r + 10);
  }
}
