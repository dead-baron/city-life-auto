// City Life Auto browser client: a "dumb window" that sends input vectors, predicts only
// the local character/vehicle with the shared physics, interpolates everyone else from
// authoritative snapshots, and renders the 16-bit city on a single canvas.
import { TILE, CHUNK_PX, DT, K, T, PF, VF, WEATHER, gameClock, PED_RADIUS, DAY_LOOP_S, SKY_LIFT } from '../shared/constants.js';
import { cityFromData, WATER_T, TRAIN_CARS, mapSignature, FENCE_PROPS } from '../shared/mapcore.js';   // (the map's runtime: the generator, shared/map.js, loads only when the page builds the city - loadGenerator)
import { coverHides, underCover } from '../shared/tunnels.js';
import { signalFor } from '../shared/signals.js';
import { pedStep, vehStep, driveInput, setFences, wadeBand, WB } from '../shared/physics.js';
import { rampFoot, rampBack } from '../shared/onramp.js';
import { smashProps, geyserDrag, isHydrant, GEYSER_S } from '../shared/smash.js';
import { decodeSnapshot, encodeInput, MSG_SNAPSHOT, CTRL } from '../shared/protocol.js';
import { IN, quantizeAngle, quantizeAxis, dequantizeAxis, dequantizeAngle } from '../shared/input.js';
import { VEHICLES, VEHICLE_BY_INDEX, vehicleWord } from '../shared/vehicles.js';
import { WEAPONS, WEAPON_BY_INDEX, BLADE_COLORS, hexRgb as bladeRgb, ITEMS } from '../shared/items.js';
import { loadout } from '../shared/loadout.js';
import { edgeInfo, clampCam, EDGE_SLOW } from '../shared/border.js';
import { raceShown } from '../shared/hidden.js';
import { lerp, lerpAngle, localToWorld, circleVsObb } from '../shared/math.js';
import { serverUrl, TOKEN_KEY } from './config.js';
import { createWheel, createWeaponPicker, createWeaponWheel } from './inventory.js';
import { initInput, sample, input, takeNumberPick, tabHeld, tabDown, cancelTabTap, settings, saveSettings, detectDevice, touchAimState, virtualTap, setTouchAim, tapHold, pollPadForMenus, mouseScreen, IS_CONSOLE, deviceStats } from './input.js';
import { GroundCache, drawOverheadProp, debrisColors, lampHead, interiorArt, drawShopDoor } from './render/tiles.js';
import { PROP_SIZES } from '../shared/prefab-data.js';
import { atlas, loadAtlas, loadGlowSheets, loadInteriorArt, drawVehicle, drawVehicleShadow, drawVehicleWreck, drawCrate, drawBag, pedSprite, PED_BOX, vehicleSide } from './render/sprites.js';
import { FX, windowMuzzle, drawLeans, afloatUnder, trailSteps, WATER_RING, waterRing } from './render/fx.js';
import { Booms } from './render/boom.js';          // explosions, run over, onto the hood (tasks #363, #361)
import { Campfires } from './render/campfx.js';     // the campfires' embers, flares and glow (task #360)
import { HUD, fitLine } from './hud.js';
import { AreaTracker } from './areaname.js';   // (the title card's place name: water keeps it)
import { Flock } from './birds.js';   // (the pigeons and gulls: in from off screen)
import { createMapWaypoints, ROLE_ICON, ROLE_NAME } from './mapwaypoints.js';
import { createRouter } from './route.js';
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
import { drawInterior } from './interiors.js';
import { EVENT_KINDS } from '../shared/worldevents.js';
// The first-time experience: the server runs it (server/systems/ftue.js); its page side, client/ftue.js, loads the
// first time the server speaks of it - never with the page.
let FT = null, ftP = null;
const loadFtue = () => (ftP ||= import('./ftue.js').then((m) => {
  m.init({ S, send: (o) => send(o), openOverlay: (id) => openOverlay(id), closeOverlay: (id) => closeOverlay(id), topOverlay: () => topOverlay(), sfx: (n, v) => sfx(n, v), hud: () => S.hud, openGuide: (sec) => { S.guideSec = sec; openHub('phone', 'guide'); }, openApp: (k) => openHub('phone', k), setCam: (fn) => { S.camOver = fn; }, refocus: () => { ovFocus = startFocus(); focusOverlay(); } });
  FT = m;
  return m;
}).catch((e) => { ftP = null; console.warn('[ftue]', e); throw e; }));
import { initAudio, preloadAudio, sfx, soundEvent, soundFrame, soundSettingsUi, soundStatus, soundOn, hushFor } from './audio.js';
let drawStarView = null;   // (the observatory's eyepiece view, client/stargaze.js: loaded the first time you look through it)
import { noteServerBuild, myBuild, onVisible, retryDelay, waitForView, holdFrame, PROBE_MS } from './update.js';
import { drawCrossing, drawBoardingCue, drawTunnel, portalCovers, drawOnStairs } from './render/trains.js';
import { NPC_CRITICAL, AIR_UP } from '../shared/rules-page.js';
import { bonusOf } from '../shared/skills.js';
import { cleanName } from '../shared/names.js';   // (Settings: your name - the server checks it too)
import { ferrisSite, ferrisCab, balloonSite, balloonRoutes, balloonAt, slideSite, slideRider } from '../shared/rides.js';
import { charSprite, dir8, baseDir, CW, FOOT_Y } from './render/chars.js';
import { bodySprite, loadBodies, lyingSprite, LW, LH } from './render/body.js';
import { ANIMAL_ART } from '../shared/animal-art.js';
import { APOSE } from '../shared/fauna.js';
import { BuildingLayer } from './render/buildings.js';
import { Highway, liftOf, levelKey } from './render/highway.js';
import { underDeck } from '../shared/levels.js';
import { skyAt, lampLevel, neonLevel, hash as hashAt } from './render/atmos.js';
import { Lighting, LIGHT } from './render/lighting.js';
import { Weather } from './render/weather.js';
import { thunderVol } from './render/lightning.js';
import { drawBuildingShadows, drawPropShadows, drawContactShade, drawSpriteShadows } from './render/shadows.js';
import { registerNewProps } from './render/newprops.js';
import { LOW_MEM, TIGHT, canvasStats, setDeviceKind } from './platform.js';
import { Flora, FLORA_PROPS, wind } from './render/flora/index.js';
import { gfx, initGfx, applyPreset, setOption, stepDown, gfxChosen, getDevice, PRESET_NAMES, OPTIONS, worldArtWanted, renderDpr, fpsCap, governStep, govFloor, frameDue, lightHalf, INTERP, interpStep, lateShare, lateStep } from './gfx.js';
initGfx();
import { registerCountryProps, COUNTRY_TALL, GROW as COUNTRY_GROW, drawWires, drawCountryEmissive, countryLightY } from './render/country.js';
import { lightOf, GLOW_COLS } from '../shared/lights.js';   // lights to carry (#359): each light's beam, reach and colour
import { holdForArt, veilTick, FADE_MS } from './warmup.js';
import { createTitle, paintSky, offSummaryHtml } from './titlescreen.js';   // (the title's loading state, its tips, your card, who's online: UI-10)   // (the art made ready behind the title after PLAY, and behind a fade after a jump)

const $ = (id) => document.getElementById(id);
const canvas = $('view');
// World art (Settings, or ?art=2 / ?art=1): the art v2 renderer draws the world on #world (WebGL2)
// under this canvas, which then carries only the overlays - so it needs an alpha channel, and that is
// fixed when the context is made: the choice applies per page load.
const ART2_WANTED = worldArtWanted();
let v1ArtP = null; // the classic art, once something asked for it (ensureV1Art)
const g = canvas.getContext('2d', { alpha: ART2_WANTED });

const VIEW_H = 660;           // world px visible vertically in 16:9 landscape

const S = {
  ws: null, token: null, pid: null, welcomed: false, playing: false, dev: false, reconnectIn: 1000,
  map: null, ground: null, hud: null, fx: new FX(),
  // the classic renderer's highway deck (render/highway.js): made the first time something draws it, not for every city
  _hw: null, get highway() { return this._hw || (this._hw = this.map ? new Highway(this.map) : null); },
  ents: new Map(), latestTick: 0, renderTick: 0, interp: { d: INTERP.base, out: false }, loopTime: 60, weather: 0,   // (interp: others drawn ~110 ms in the past, more on a connection that needs it - gfx.js interpStep)
  ctrlKind: 0, ctrlId: 0, me: null, seq: 0, pending: [], pred: null, acc: 0, lastAim: 0,
  cam: { x: 4400, y: 2200, zoom: 1, shake: 0 }, smooth: { x: 0, y: 0 }, geysers: [], flashes: [], camAlert: new Map(), spikes: new Map(),
  rtt: 0, bigmap: false, rain: [], fps: 0,
  confirmedBreaks: new Set(), predBreaks: new Map(), // street furniture smashed: server-confirmed / predicted
  bayOpen: {}, bayAnim: {}, // paint-shop shutters
  garageOpen: {}, garageAnim: {}, // home garage doors
  gateOpen: {}, gateAnim: {}, // police motor pool gates
  clubLive: null,             // nightclubs with the music on, by gate (the 'club' event)
  forageGone: new Set(),      // foraging spots picked bare (map.forage indices; server/systems/foraging.js)
  xing: [], xingAnim: [], // level crossings: { d: gates down, b: [arm broken, arm broken] }
};
S.boom = new Booms(S); S.camp = new Campfires(S); S.onCrackle = (x, y, v) => S.camp.crackle(x, y, v);
// lights to carry and felling trees (#358, #359): the lights on the ground (S.glights: 'glight'), each light's kind for the
// renderer (S.lightOf), and the toppling trees and the lights' little sprites (render/carryfx.js, loaded when the page is up)
S.lightOf = lightOf; S.glights = new Map(); S.carry = null;
import('./render/carryfx.js').then((m) => { S.carry = new m.CarryFx(S); }).catch((e) => console.warn('[carryfx]', e));
const STILL = { still: true };
import('./render/groundmarks.js').then((m) => { S.gm = m; }).catch((e) => console.warn('[groundmarks]', e));   // (the ground markers' light studs: S.gm)
import('./music/stage.js').then((m) => { S.mus = new m.Stage(S, send); }).catch((e) => console.warn('[music]', e));
import('./leisure/stage.js').then((m) => { S.fun = new m.Leisure(S); }).catch((e) => console.warn('[leisure]', e));   // (fireworks, campfires of your own, grapes for the ducks)
S.fx.resolve = (id) => { const e = S.ents.get(id); return e && e.rx !== undefined ? e : null; }; // speech bubbles follow their speaker
if (/[?&]debug\b/.test(location.search)) window.__S = S; // playtest inspection hook
// the sound's code and the title's music fetched while the title shows, so the first tap plays it at once (audio.js)
setTimeout(preloadAudio, 1500);
// (and the screens, for the captures: UI-10)
if (/[?&]debug\b/.test(location.search)) setTimeout(() => { window.__UI = { openHub, hubBack, closeHub, openSignIn, exitToTitle, phone: () => phone, openOverlay, closeOverlay, topOverlay, loggedOff }; }, 0);
// (the character polish pass, staged - the debug menu's switch: the title's portrait and the creator draw with it too; docs/characters/NOTES.md)
try { if (localStorage.getItem('cla.polish') !== '0') window.CLA_POLISH = Promise.all([import('./art2/people.js'), import('./art2/peoplepolish.js')]).then(([p, m]) => p.setPolish(m.POLISH)).catch(() => {}); } catch { /* blocked */ }
try { if (localStorage.getItem('cla.perfhud') === '1') import('./perfhud.js').then((m) => m.show(S, true)).catch(() => {}); } catch { /* blocked */ }   // (the debug menu's performance readout, left on)
const afloat = (e) => e.swim || (e.kind === K.VEH && !!e.d && (VEHICLE_BY_INDEX[e.d.m] || {}).kind === 'boat');
S.fx.water = (x, y) => { const t = S.map ? S.map.tileAtPx(x, y) : -1; return WATER_T[t] === 1 ? 1 : t === T.BRIDGE && afloatUnder(S.ents.values(), x, y, afloat) ? 2 : 0; };   // (render/fx.js: 2 under a deck)

// ---- the load timeline -------------------------------------------------------------------------------------
// How long each step of getting into the city took on this device, in ms since the page started loading: the
// boot check (boot.js), the code, the server's welcome, the city built from the seed, the renderer and its bake
// workers, the first art, and the whole screen drawn. The diagnostics overlay shows it, the server is told once
// per page (the debug menu lists the latest devices), and tools/perf reads it from window.CLA.load.
const LOAD = { at: {}, ms: {}, sent: false };
function loadMark(k) { if (LOAD.at[k] === undefined) LOAD.at[k] = Math.round(performance.now()); }
function loadSpan(k, ms) { LOAD.ms[k] = Math.round(ms); }
// "boot 0.4 · code 1.2 · welcome 1.9 · city 11.0 (city 9.1) · ..." in seconds, in the order they happened
function loadLine() {
  const s = (ms) => (ms / 1000).toFixed(1);
  const at = Object.entries(LOAD.at).sort((a, b) => a[1] - b[1]).map(([k, v]) => `${k} ${s(v)}`).join(' · ');
  const ms = Object.entries(LOAD.ms).map(([k, v]) => `${k} ${s(v)}`).join(', ');
  return `${at}${ms ? `  (took ${ms})` : ''} s${LOAD.city ? `  city ${LOAD.city === 'cache' ? 'read back' : LOAD.city === 'built' ? 'built in a worker' : 'built on the page'}` : ''}`;
}
{ const b = window.CLA_BOOT; if (b) { LOAD.at.boot = Math.round(b.done); if (b.fetched) LOAD.ms.update = Math.round(b.done - b.start); } }
loadMark('code');

try { S.token = localStorage.getItem(TOKEN_KEY); } catch { S.token = null; }

// The launch foundation's page code - accounts and the first-launch gate, chat, Google Analytics, the error reporter
// (client/account.js, chat.js, analytics.js, errors.js) - loaded once the page is up, never in its first load. launchCall
// hands it what happens: the server's messages for it, play pressed, in the city, a perf report, an error, the chat key.
let launchP = null;
function launchHello() {   // (in the hello: this browser's device marker, and whether the age gate was confirmed here)
  let dm = null, age17 = false;
  try {
    dm = localStorage.getItem('cla.dm');
    if (!dm || !/^[a-f0-9]{32}$/.test(dm)) { const b = new Uint8Array(16); crypto.getRandomValues(b); dm = [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('cla.dm', dm); }
    age17 = !!(JSON.parse(localStorage.getItem('cla.gate') || 'null') || {}).age17;
  } catch { /* storage blocked */ }
  let tz = null; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* no Intl */ }
  return { dm, age17, restore: !!S.restore, tz, dk: getDevice().kind };   // (tz, dk: the owner's console - the country when the address can't say, the device kind)
}
function launchCall(k, a) {
  if (S.practice) return;
  launchP ||= Promise.all([import('./account.js'), import('./analytics.js'), import('./chat.js'), import('./errors.js')]).then(([acc, an, ch, er]) => {
    const ga = an.createAnalytics({ win: window, doc: document, send });
    const toast = (t, tone) => { if (S.hud) S.hud.toast(t, tone); };
    // (chat: the bubbles over heads, the feed under the notes, the sheet - T, the HUD's chat button - the phone's
    // Messages app and Settings > Chat; while its line has the keys, the game's input rests: S.chatUp)
    const chat = ch.createChat({
      send, canvas, toast, screenOf: (eid) => { const e = S.ents.get(eid); return e && e.rx !== undefined ? worldToScreen({ x: e.rx, y: e.ry }) : null; },
      headOf: (eid) => { const e = S.ents.get(eid); if (!e || e.rx === undefined) return null; const q = worldToScreen({ x: e.rx, y: e.ry - (e.rz ? liftOf(e.rz) : 0) - ((e.d && e.d.gt === 'emote' && EM_HEAD[e.d.em]) || SKULL_HEAD) }); if (q && e.d && e.d.pl && e.d.n && e.id !== S.myPedId) q.y -= e.d.np && e.d.np.t ? 26 : 15; return q; },   // (over another player's name tag, which hangs just over the head: drawWorldLabels)   // (the top of the head: the balloons, the bubbles)
      moreEmotes: () => { if (S.playing && !topOverlay()) openHub('phone', 'emotes'); },
      device: () => input.device, playing: () => !!(S.playing && S.welcomed && !S.practice),
      focus: (on) => { S.chatUp = !!on; }, dot: (on) => { S.chatDot = on; $('b-chat').classList.toggle('dot', on); $('b-talk').classList.toggle('dot', on); },
      openApp: () => openHub('phone', 'msgs'),
    });
    er.init({ send: (m) => { if (!S.ws || S.ws.readyState !== 1) return false; send(m); return true; }, build: () => myBuild().v, note: errNote, analytics: ga });
    // (noGate: the title shows the age gate itself, in its own slot, before the first PLAY - withGate)
    acc.boot({ send, toast, again: () => { if (S.refused) playGo(); else location.reload(); }, serverUrl, analytics: ga, noGate: true, token: () => S.token, setToken: (t) => { S.token = t; try { localStorage.setItem(TOKEN_KEY, t); } catch { /* private mode */ } } });
    S.launch = { acc, ga, chat, er };
    acc.launchInfo().then((i) => { S.devOpen = !!(i && i.devOpen); S.photosOn = !!(i && i.photos); syncDebugUi(); discordLinks(i && i.discord); supportLinks(i && i.support); }).catch(() => {});
    // the title's slots (UI-10): SIGN IN opens the account panel in the sign-in screen, the gate shows in the gate's -
    // with no sign-in provider switched on (today), the panel still has the transfer code and the name
    setAccountUi({
      signIn: (el, close) => { el.innerHTML = ''; acc.openPanel({ into: el }).then((p) => { if (p) p.onback = close; }).catch((e) => { console.warn('[account]', e); el.textContent = 'The account panel didn\'t load - try again.'; }); },
      gate: (el, done) => { el.innerHTML = ''; acc.showGate(done, { into: el }); },
      gateNeeded: () => acc.gateNeeded(),
      chat: (el) => chat.settings(el),
      legal: (el) => acc.legal(el), news: (el) => acc.newsBox(el),
    });
    return S.launch;
  });
  launchP.then((L) => {
    if (k === 'msg') {
      // (a new session's account state: GA's ids again - the server forgets them with a session - and any errors queued
      // while offline go now)
      if (a.t === 'acct' || a.t === 'admin' || a.t === 'agegate') { if (a.t === 'acct' && !a.a) { L.ga.setId(a.ga); L.ga.resend(); L.er.flush(); S.role = a.role || null; syncDebugUi(); } L.acc.onMessage(a); } else L.chat.onMessage(a);
    } else if (k === 'play') { L.ga.event('play_click'); send({ t: 'ftue', s: 'title_play' }); }
    else if (k === 'world') { L.ga.event('in_world'); send({ t: 'ftue', s: 'in_world' }); }
    else if (k === 'perf') L.ga.perf(a);
    else if (k === 'error') L.er.report(a.where, a.e);
    else if (k === 'chat') { if (!topOverlay()) L.chat.open(a); }
    else if (k === 'chatbtn') { if (!topOverlay()) L.chat.toggle(); }
    else if (k === 'emotes') { if (!topOverlay()) L.chat.emotes(); }
    else if (k === 'app') { if (topOverlay() === 'phone' && phone.screen === 'msgs') L.chat.renderApp(a.el, a.api); }
    else if (k === 'emoteapp') { if (topOverlay() === 'phone' && phone.screen === 'emotes') L.chat.emoteApp(a.el, a.api); }
    else if (k === 'account') openSignIn();
  }).catch((e) => { launchP = null; console.warn('[launch]', e); });
}
if (document.readyState === 'complete') setTimeout(() => launchCall('boot'), 300); else addEventListener('load', () => setTimeout(() => launchCall('boot'), 300), { once: true });
// The gate, the account panel or a sign-in choice up (client/account.js): the pad drives it, and the title underneath is
// left alone (A used to press PLAY under the gate). True while one is up.
function launchPad() {
  const Ch = S.launch && S.launch.chat;
  if (Ch && Ch.padActive()) { Ch.pad({ nav: input.menuNav, lr: input.menuLR, select: input.menuSelect, back: input.menuBack, x: input.padX, y: input.padY, start: input.padStart }); return true; }   // (a pad's keys: client/padkeys.js)
  const A = S.launch && S.launch.acc;
  if (A && A.padActive()) { A.pad({ nav: input.menuNav, lr: input.menuLR, select: input.menuSelect || input.padStart, back: input.menuBack }); return true; }
  return !!document.querySelector('[data-cla-modal]');   // (up before its module's ready: the title still waits)
}
// Refused at the door (server/launch.js login, admin.js kick): no reconnecting on these - the reason stays on the title,
// and PLAY tries again. 4009 kicked, 4010 banned, 4011 the age gate, 4012 moved to another device, 4013 too many new
// guests from this network, 4014 signed out on this device (the token goes: PLAY plays as a new guest), 4017 a deleted
// account (RESTORE brings it back: the hello's restore - server/launch.js login).
const REFUSED = new Set([4009, 4010, 4011, 4012, 4013, 4014, 4017, 4018]);   // (4018: the city's full and so is the line - server/line.js)
// The city's full: our place in the line at the door, kept up to date; the welcome comes when it's our turn. Cancel: out
// of the line (PLAY joins it again).
function inLine(m) {
  const st = $('t-status');
  st.textContent = `The city's full - you're #${m.pos} in line`;
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = 'Cancel'; b.className = 't-restore';
  b.onclick = () => { const w = S.ws; S.refusedWhy = 'You left the line.'; refusedAtDoor(4018); try { w && w.close(); } catch { /* closed */ } };
  st.append(' ', b);
}
// why the title came back mid-game (12-17): told at the next welcome - /stats titleWhy
function titleWhy(c) { if (!S.playing && !S.lostAt) return; try { sessionStorage.setItem('cla.why', `${c}${document.hidden ? '-bg' : ''}`); } catch { } }
function refusedAtDoor(code) {
  titleWhy(`door${code}`);
  clearTimeout(S.reconnectT); resumeMark(0);
  S.ws = null; S.welcomed = false; S.refused = code;
  reconnecting(false);
  if (code === 4014) { S.token = null; try { localStorage.removeItem(TOKEN_KEY); } catch { /* blocked */ } }
  $('title').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('t-resume').classList.add('hidden');
  $('play').disabled = false;
  const why = (code !== 4011 && S.refusedWhy) || ({ 4009: 'You were kicked.', 4010: 'This account is banned.', 4011: 'Confirm you\'re 13 or older first.', 4012: 'This character moved to another device.', 4013: 'Too many new characters from your network this hour.', 4014: 'You were signed out on this device.' })[code];
  $('t-status').textContent = `${why} ${code === 4010 || code === 4017 ? '' : 'Press PLAY to try again.'}`.trim();
  if (code === 4017) {   // (Delete account's grace days: RESTORE - the same connection, asking for the account back)
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = 'RESTORE'; b.className = 't-restore';
    b.onclick = () => { S.restore = true; playGo(); };
    $('t-status').append(' ', b);
  }
  S.playing = false;
}

// ---------------------------------------------------------------------------
// Networking
// Offline practice transport: a Web Worker running the server simulation locally,
// exposed with the same interface as a WebSocket.
class WorkerSocket {
  constructor() {
    this.readyState = 0;
    this.binaryType = 'arraybuffer';
    this.w = new Worker(new URL('./practice-worker.js', import.meta.url), { type: 'module' });
    this.w.onmessage = (e) => {
      if (e.data === '{"t":"ready"}') { this.readyState = 1; this.onopen && this.onopen(); return; }
      if (e.data && e.data.city) { this.city = e.data.city; this.cityMs = e.data.ms; return; }   // (the city it built, before the welcome: practiceWorld)
      this.onmessage && this.onmessage({ data: e.data });
    };
    this.w.onerror = (e) => { console.error('practice worker error', e.message || e); $('t-status').textContent = 'Offline practice failed to start: ' + (e.message || 'unknown error'); };
  }
  send(d) { if (d instanceof ArrayBuffer) this.w.postMessage(d, [d]); else this.w.postMessage(d); }
  close() { this.readyState = 3; this.w.terminate(); }
}

function startPractice() {
  S.practice = true;
  if (S.ws) { const old = S.ws; S.ws = null; try { old.close(); } catch { /* closing */ } }
  // The online city goes: practice plays its worker's city and never goes back online (a reload does). boot.js's city
  // worker stops - it would go on downloading World v3's window, or building today's city alongside the practice
  // worker's build (on a phone, twice the time and the memory) - and what it got isn't taken (holdForCity, cityIn).
  const job = window.CLA_WORLD;
  if (job) { job.taken = true; job.map = null; job.promise.then((b) => { b.city = null; }, () => {}); try { job.worker.terminate(); } catch { /* gone */ } }
  clearInterval(S.winTimer);
  S.welcomed = false;
  $('t-status').textContent = 'Starting offline practice city on this device...';
  const ws = new WorkerSocket();
  S.ws = ws;
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: null }));
  ws.onmessage = (ev) => { if (holding(ws, ev.data)) return; if (typeof ev.data !== 'string') onBinary(ev.data); else { let m; try { m = JSON.parse(ev.data); } catch { return; } onText(m); } };
  S.playing = true; // jump straight in once the local city says welcome
}

function connect() {
  if (S.practice) return;
  const url = serverUrl();
  // only announce the first attempt: rewriting the status on every retry made the title screen jump
  if (!S.connectFailed) $('t-status').textContent = 'Connecting...';
  S.refusedWhy = null;   // (a reason belongs to the connection it came on: none yet on this one)
  let ws;
  try { ws = new WebSocket(url); } catch (e) { scheduleReconnect('Bad server address'); return; }
  ws.binaryType = 'arraybuffer';
  S.ws = ws;
  ws.onopen = () => { loadMark('socket'); S.reconnectIn = 1000; S.connectFailed = false; S.updatingUntil = 0; ws.send(JSON.stringify({ t: 'hello', token: S.token, cb: myBuild().v, cbt: myBuild().at, ...launchHello() })); }; // cb / cbt: this page's build (client/update.js)
  ws.onmessage = (ev) => {
    S.lastMsgAt = performance.now();   // (the probe after coming back into view: update.js onVisible)
    if (typeof ev.data === 'string' && ev.data.startsWith('{"t":"spawnat"')) { spawnAt(ev.data); return; }   // (never held: the city waits for it)
    if (typeof ev.data === 'string' && ev.data.startsWith('{"t":"welcome"')) setTimeout(() => spawnAt(null), 2000);   // (a server that doesn't say: not waited for longer)
    if (holding(ws, ev.data)) return;
    if (typeof ev.data !== 'string') { onBinary(ev.data); return; }
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    onText(m);
  };
  ws.onclose = (ev) => { if (S.ws !== ws) return; if (ev && ev.code === 4006) { idleOut(); return; } if (ev && REFUSED.has(ev.code)) { refusedAtDoor(ev.code); return; } if (ev && ev.code === 4016) { loggedOff(S.offSummary); return; } if (ev && ev.code === 4000) { takenOver(); return; } scheduleReconnect('Connection lost'); };
  ws.onerror = () => {};
}

// A connection lost mid-game keeps you in the game (the owner, 2026-10-15: "tabbing out of the game for a second on mobile
// boots you out"): a small "Reconnecting..." over the city and straight back in when the server answers; only after a
// minute of trying does it go back to the title screen.
const RECONNECT_IN_GAME_MS = 60000;
// Disconnected for being idle 10 minutes (server players.js idleCheck: close 4006): back to the title, no reconnecting on
// its own - its PLAY button says RECONNECT and reloads the page into the game
// logged off (LOG OFF: the server's 'done', then the socket closed with 4016): final - no reconnecting; the title with the
// session's summary, PLAY connects again (playGo: S.refused)
function loggedOff(sum) {
  if (S.refused === 4016) return;
  stopLogoff(); closeHub(); resumeMark(0);
  S.ws = null; S.welcomed = false; S.playing = false; S.refused = 4016; S.offSummary = null;
  clearTimeout(S.reconnectT);
  reconnecting(false);
  $('title').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('t-resume').classList.add('hidden');
  $('t-status').textContent = '';
  $('t-off').innerHTML = offSummaryHtml(sum || {});
  $('t-off').classList.remove('hidden');
  $('play').disabled = false;
}
function idleOut() {
  titleWhy('idle');
  S.idledOut = true; resumeMark(0);
  S.welcomed = false; S.ws = null; S.playing = false;
  clearTimeout(S.reconnectT);
  reconnecting(false);
  $('title').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('t-resume').classList.add('hidden');
  $('t-status').textContent = 'You were idle for 10 minutes, so you were disconnected. Your progress is saved.';
  const b = $('play');
  b.disabled = false; b.textContent = 'RECONNECT';
  b.onclick = () => { resumeMark(1); location.reload(); };
}
// Another tab or device took this character over (server players.js: the newest connection wins, the old one closes with
// 4000). This page stops here - no retrying, which took the character back every few seconds while the other was played
// (the owner, 11-15) - and PLAY HERE takes it over in turn. connectFailed off: coming back into view doesn't either.
function takenOver() {
  titleWhy('taken');
  clearTimeout(S.reconnectT); resumeMark(0);
  S.ws = null; S.welcomed = false; S.connectFailed = false; S.refusedWhy = null; S.lostAt = 0;
  reconnecting(false);
  $('title').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('t-resume').classList.add('hidden');
  $('play').disabled = true;
  $('t-status').textContent = 'Playing in another tab or on another device.';
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = 'PLAY HERE'; b.className = 't-restore';
  b.onclick = () => { b.remove(); $('t-status').textContent = 'Connecting...'; S.reconnectIn = 1000; connect(); };
  $('t-status').append(' ', b);
}
function scheduleReconnect(why, toTitle = false) {
  if (S.practice) return;
  S.welcomed = false;
  S.ws = null;
  S.connectFailed = true;
  if (S.playing && S.everConnected && !S.lostAt) S.lostAt = performance.now();
  const updating = (S.updatingUntil || 0) > performance.now();   // (the server said it was restarting for an update: it's a few minutes, not lost)
  if (!toTitle && S.playing && S.everConnected && (updating || performance.now() - S.lostAt < RECONNECT_IN_GAME_MS)) reconnecting(true, updating);
  else {
    if (S.playing && S.everConnected) titleWhy(updating ? 'updating' : toTitle ? 'lost-told' : 'lost');
    reconnecting(false);
    $('title').classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('t-resume').classList.add('hidden');
    $('play').disabled = true;
    $('t-status').textContent = updating ? 'The server is updating to a new version - back in a few minutes. Your progress is saved; you\'ll go straight back in.'
      : S.everConnected
      ? `${why}. Retrying in ${Math.round(S.reconnectIn / 1000)}s... (if you were mid-fight you have 30s before your ghost drops loot)`
      : `The online city isn't reachable right now - it may be updating (a few minutes). Retrying every few seconds.${PRACTICE_ON ? ' Try PRACTICE OFFLINE below.' : ''}`;
  }
  clearTimeout(S.reconnectT);
  // (out of view: waits to be looked at - update.js waitForView)
  if (waitForView(S, document.hidden)) { S.reconnectIn = Math.min(15000, S.reconnectIn * 1.6); return; }
  S.reconnectT = setTimeout(connect, retryDelay(S.reconnectIn, document.hidden, performance.now() - (S.visibleAt ?? -1e9)));
  S.reconnectIn = Math.min(15000, S.reconnectIn * 1.6);
}
function reconnecting(on, updating = false) {
  let el = document.getElementById('reconn');
  if (!on) { if (el) el.classList.add('hidden'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'reconn'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = updating ? 'Server updating - back in a few minutes...' : 'Reconnecting...';
  el.classList.remove('hidden');
}
// The page going into the background (a phone switching apps, another tab): the server is told it's away - it sends
// nothing meanwhile and the character stands idle (server/systems/players.js setAway) - and back, that it's here again; a
// connection lost meanwhile is made again at once rather than when the retry timer says. A page the phone threw away in
// the background and reloads comes back into the game, not to the title (resumeWanted, onText welcome).
const RESUME_KEY = 'cla.resume', RESUME_MS = 10 * 60000;
// (k 1: put away or its picture lost, good for RESUME_MS; -1: seen in the game just now - frameBody, every 2 s once 20 s
// in, so a page that keeps dying on the way in stays at the title - good for a minute: any reload comes back into the
// game, 12-07; 0: left on purpose)
const resumeMark = (k) => { try { if (k) sessionStorage.setItem(RESUME_KEY, String(k * Date.now())); else sessionStorage.removeItem(RESUME_KEY); } catch { /* storage blocked */ } };
document.addEventListener('visibilitychange', () => {
  if (S.practice) return;
  upMark(!document.hidden);
  if (document.hidden) {
    if (S.playing) resumeMark(1);
    send({ t: 'away', on: true });
    return;
  }
  resumeMark(0);
  S.visibleAt = performance.now();
  send({ t: 'away', on: false });
  const act = onVisible(S);
  if (act === 'connect') { clearTimeout(S.reconnectT); S.reconnectIn = 1000; connect(); }
  else if (act === 'probe') {   // (a socket the phone's sleep killed can still say it's open: answered, or made again)
    const ws = S.ws;
    send({ t: 'ping', ts: performance.now() });
    setTimeout(() => { if (S.ws === ws && !((S.lastMsgAt || 0) >= S.visibleAt)) { S.ws = null; try { ws.close(); } catch { /* gone */ } scheduleReconnect('Connection lost'); } }, PROBE_MS);
  }
});
addEventListener('pagehide', () => { try { sessionStorage.setItem(LEFT_KEY, Date.now()); } catch { /* storage blocked */ } if (!S.practice) send({ t: 'away', on: true }); });   // (iOS: sometimes the only word before it's suspended)
// THE DEVICE SHUT THE PAGE (12-29: a tablet loaded the game fifteen times in an hour, and not one reason was counted). A page
// that leaves - a reload, another address - has its word on the way out (pagehide, above); one the device closes, short of
// memory, has none. So a stamp of play with no such word since is a page that was shut: told to the server as any other
// reason is (/stats titleWhy: killed-<the graphics>-<minutes up>m; killed-load on its way in or at the title; killed-bg while it was put
// away) - and the second in ten minutes in plain sight, the graphics go a step down before anything is drawn. How many in
// sight, lately. (UP_KEY: this page is up and in sight, since when)
const LEFT_KEY = 'cla.left', UP_KEY = 'cla.up', KILLS_KEY = 'cla.kills', KILL_MS = 10 * 60000;
const upMark = (on) => { try { if (on) sessionStorage.setItem(UP_KEY, Date.now()); else sessionStorage.removeItem(UP_KEY); } catch { /* storage blocked */ } };
function deviceShut() {
  try {
    const num = (k) => Number(sessionStorage.getItem(k)) || 0, t = num(RESUME_KEY), up = num(UP_KEY), left = num(LEFT_KEY), now = Date.now(), ran = num('cla.ran');   // (ran: the page before this one was on the lighter way - platform.js TIGHT)
    sessionStorage.setItem('cla.ran', TIGHT ? 1 : 0);
    sessionStorage.removeItem(LEFT_KEY); upMark(!document.hidden);
    if ((!t && !up) || left + 3000 >= Math.max(Math.abs(t), up)) return 0;   // (a page on its way out says it is hidden just after its last word)
    if (t > 0) { sessionStorage.setItem('cla.why', 'killed-bg'); return 0; }
    const L = JSON.parse(sessionStorage.getItem(KILLS_KEY) || '[]').filter((k) => now - k < KILL_MS);
    L.push(now);
    sessionStorage.setItem(KILLS_KEY, JSON.stringify(L));
    const min = t && up ? [1, 3, 5, 10, 20, 40].find((m) => -t - up <= m * 60000) || 60 : 0;   // (how long it had been up, minutes at most: a page shut as it starts is short at its peak, one shut later has grown - 12-30)
    sessionStorage.setItem('cla.why', `killed-${t ? gfx.preset : 'load'}${ran ? '-tight' : ''}${min ? `-${min}m` : ''}`);
    return ran ? Math.max(2, L.length) : L.length;   // (shut on the lighter way too, half an hour after the last or not: the graphics' turn - 12-31)
  } catch { return 0; }
}
S.shut = deviceShut();
const shutFrom = gfx.preset;
if (S.shut > 1) stepDown();
function resumeWanted() {
  let t = 0;
  try { t = Number(sessionStorage.getItem(RESUME_KEY)) || 0; sessionStorage.removeItem(RESUME_KEY); } catch { /* storage blocked */ }
  return t > 0 ? Date.now() - t < RESUME_MS : t < 0 && Date.now() + t < 60000;
}

function send(obj) { if (S.ws && S.ws.readyState === 1) S.ws.send(typeof obj === 'string' || obj instanceof ArrayBuffer ? obj : JSON.stringify(obj)); }
// ---- looks (shared/look.js, loaded lazily): a player's look travels as its code alone ({ lk }) and becomes the
// old-style appearance here; the character creator (client/creator.js) loads the first time it opens
let LOOKS = null, creatorP = null;
const lookWait = [];
import('../shared/look.js').then((m) => { LOOKS = m; for (const d of lookWait.splice(0)) lookApp(d); }).catch((e) => console.warn('[looks]', e));
function lookApp(d) { if (!LOOKS) { lookWait.push(d); return; } const L = LOOKS.decodeLook(d.app.lk); if (L) { const fd = d.app.fd; d.app = LOOKS.lookToApp(L, d.app.lk); if (fd) d.app.fd = 1; } }   // (fd: the founder's look over it - client/art2/game/peds.js)
function openCreator(mode) {
  creatorP ||= Promise.resolve(window.CLA_POLISH).then(() => import('./creator.js')).then((m) => { m.init({ send, openOverlay, closeOverlay, topOverlay, sfx, toast: (t, k) => S.hud && S.hud.toast(t, k), zoom: () => baseZoom(), name: () => S.me && S.me.name }); S.creator = m; return m; });   // (zoom: the game's CSS px per world px - the creator draws you a little bigger than that)
  creatorP.then((m) => m.open(mode, S.looks)).catch((e) => console.warn('[creator]', e));
}

function onText(m) {
  switch (m.t) {
    case 'welcome':
      loadMark('welcome');
      for (const k in m.vx || {}) { const v = m.vx[k]; v.id = k; VEHICLES[k] ||= v; VEHICLE_BY_INDEX[v.i] ||= v; }   // (the cars this page's first load has none of: shared/vehicles2.js, from the server)
      try { const c = sessionStorage.getItem('cla.why'); if (c) { sessionStorage.removeItem('cla.why'); send({ t: 'titlewhy', c }); } } catch { }
      if (m.practice) practiceWorld(m);   // (offline practice: its worker's city - never the server's world, so not worldChanged's)
      else if (worldChanged(m)) break;   // (the server runs another world than the one this page asked its city worker for)
      else if (holdForCity(m)) break;   // (the city is still being built: this and what follows wait for it)
      try { localStorage.setItem('cla.seed', String(m.seed >>> 0)); } catch { /* storage blocked */ }
      S.welcomed = true; S.restore = false; S.pid = m.pid; S.dev = !!m.dev; syncDebugUi();
      S.day = Number(m.day) || 0; S.snapLoop = undefined;   // (the day: the server's count of the loop's turns; onBinary counts on)
      if (!m.practice) S.everConnected = true;
      if (m.token && !m.practice) { S.token = m.token; try { localStorage.setItem(TOKEN_KEY, m.token); } catch { /* private mode */ } }
      document.body.classList.toggle('practice', !!m.practice);
      if (S.spec && S.spec.on) { if (S.map.seed !== (m.seed >>> 0)) exitSpectate(); else send({ t: 'dev', c: 'spectate', on: true }); } // back in after a reconnect
      if ((!S.map || S.map.seed !== (m.seed >>> 0)) && !cityIn(m.seed) && holdForGenerator(m)) break;   // (the page builds it: the generator first)
      if (!S.map || S.map.seed !== (m.seed >>> 0)) setupWorld(m.seed);
      if (m.sig && !S.win && (S.mapFrom === 'cache' || S.mapFrom === 'served') && m.sig !== mapSignature(S.map)) { if (holdForGenerator(m)) break; console.warn(`[city] the ${S.mapFrom === 'served' ? 'downloaded' : 'kept'} city is not the server's: building it again`); forgetCity(); setupWorld(m.seed, true); }
      S.updating = noteServerBuild(m.build, m.built); // the server runs a newer build: this page reloads into it (client/update.js)
      if (m.sig && !S.win && m.sig !== mapSignature(S.map)) {   // (World v3's window: a part of the world - its regions' own signatures are part 8 item 5, still to do)
        // the server runs a newer world than this page: reload into it (client/update.js does the rest) - unless both
        // are the same build, when a reload would build the same different world again (it used to, every 30 s, on
        // iPhones: shared/dmath.js): then play on, and tell the server so it shows up in its log
        if (!(m.build && String(m.build) === myBuild().v)) { if (S.updating) $('play').disabled = true; else outdatedBuild(m.sig); return; }
        if (!S.mismatchSaid) { S.mismatchSaid = true; console.warn('[map] this browser built a different city from the same build', mapSignature(S.map), 'vs', m.sig); send({ t: 'diag', what: `map signature ${mapSignature(S.map)} vs server ${m.sig} (${navigator.userAgent})` }); }
      }
      if (m.sig && S.win && S.win.sig && m.sig !== S.win.sig && windowNotServers(m)) return;   // (World v3's window: the index's world signature; each region's is checked as it's assembled - client/worldwindow.js)
      S.ents.clear(); S.pred = null; S.pending = [];
      // (a new session starts out in the street: the rooms of a home this page showed before go - the server sends them
      // again if you're still in there, or back in after logging off at home; the owner, 10-16: "Reconnecting inside a
      // home leaves you stuck" - the page kept showing the rooms while the server had you out by the door)
      if (S.homeP) S.homeP.then((mod) => mod.onMsg(S, { off: 1 })).catch(() => {});
      for (const p of S.map.props) if (p && p.broken) { delete p.broken; const se = S.map.propSolid.get(S.map.props.indexOf(p)); if (se) se.off = false; }
      if (S.map.downFences) S.map.downFences.clear();
      S.confirmedBreaks.clear(); S.predBreaks.clear();
      S.bayOpen = {}; for (const i of m.bays || []) S.bayOpen[i] = false;
      S.gateOpen = {}; S.gateAnim = {}; for (const gt of S.map.gates || []) for (const pr of gt.props) if (pr) pr.off = false;
      for (const i of m.gates || []) setGate(i, true);
      S.clubLive = m.clubs ? Object.fromEntries(m.clubs.map((i) => [i, true])) : null;
      S.forageGone = new Set(m.forage || []);
      S.map.props.forEach((p, i) => { if (p && p.lit0 !== undefined && !!p.lit !== p.lit0) setFire(i, p.lit0, false); });
      for (const [i, lit] of m.fires || []) setFire(i, lit, false);
      for (const i of m.broken || []) { S.confirmedBreaks.add(i); setPropBroken(i, 0, false); }
      for (let k = 0; k + 1 < (m.felled || []).length; k += 2) setFelled(m.felled[k], m.felled[k + 1], true);   // ([index, angle code, ...])
      S.logs0 = m.logs;   // (the felled trunks lying there: render/carryfx.js)
      S.glights.clear(); for (const r of m.glights || []) setGlight({ id: r[0], k: r[1], x: r[2], y: r[3], c: r[4], s: r[5], dark: r[6] });
      if (S.map.levels) { S.map.levels.broken = new Map(); for (const k of m.barriers || []) S.map.levels.broken.set(k, true); }
      if (S.art2) S.art2.resync(); // (back in after a reconnect: the art v2 bakes follow the server's broken props and barriers)
      S.xing = m.xing || []; S.xingAnim = S.xing.map((x) => (x.d ? 1 : 0));
      S.tt = { l: m.tt || [], at: performance.now() / 1000 };
      S.rides = new Map(); for (const r of m.rides || []) rideOn(r);   // (the balloons already up, the riders on the wheel)
      S.portals = portalCovers(S.map);
      S.ground.clear();
      $('t-status').textContent = m.practice ? 'Offline practice city ready' : S.updating ? 'Updating to the latest version...' : '';   // (signed in: your card says who - UI-10)
      $('play').disabled = false;
      S.lostAt = 0; reconnecting(false);
      if (!S.playing && !m.practice && !S.updating && resumeWanted()) S.playing = true;   // (put away mid-game and reloaded since: back in)
      if (S.playing) startPlaying();
      if ((S.shut > 1 || (S.shut && TIGHT)) && S.hud) { const lighter = gfx.preset !== shutFrom; S.hud.toast(`Your device closed the game, short of memory. ${TIGHT ? `It keeps to less of it now${lighter ? ', with lighter graphics (Settings)' : ''}.` : lighter ? 'Lighter graphics now - Settings has them.' : ''} Closing other apps and tabs helps too.`, 'warn'); S.shut = 0; }
      setupDev();
      sendView();
      if (!S.playing) requestPlayers();   // (who's online, on the title)
      break;
    case 'sp': for (const d of m.e) { const e = ent(d.id, d.k); if (d.app && d.app.lk && d.app.t === undefined) lookApp(d); e.d = d; } break;
    case 'stash': S.stash = m; bag.refresh(); if (m.open && S.playing) { if (S.hud && S.hud.menuOpen) S.hud.closeMenu(); if (topOverlay() !== 'inv') openHub('bag'); } break;   // (your stash, opened at one of its doors: server/systems/stash.js - the Inventory shows it)
    case 'looks': S.looks = m; if (S.creator) S.creator.onState(m); bag.refresh(); if (m.open) openCreator(m.open); else if (!m.picked && S.playing && topOverlay() !== 'creator') openCreator('start'); break;   // (a new player picks a starting look first; the home's wardrobe opens the wheel or the mirror)
    case 'ds': for (const id of m.ids) S.ents.delete(id); break;
    case 'ev': for (const ev of m.l) onEvent(ev); break;
    case 'fish': fishGo(m); break;   // (a catch landed: its card)
    case 'me':
      S.me = m; if (m.pedId) S.myPedId = m.pedId; S.hud && S.hud.setMe(m);
      nextDot(m.nx);   // (the "What's next" cards changed: a dot on the phone)
      if (FT) FT.onMe(m); else if (m.ftue) loadFtue().then((f) => f.onMe(S.me)).catch(() => {});   // (the first goal's step line: client/ftue.js)
      if (m.sk) loadSkate();   // (on a board: riding it and its tricks - client/skate.js)
      if (m.fishing) loadFish();   // (a line out: client/fishing.js)
      S.ugLayer = m.ug || 0;   // (under the ground: the physics steps you through its own map, the underground view draws)
      syncTaxiDest();
      if (m.ride && !(S.rides && S.rides.has(m.ride.id))) rideOn(m.ride);   // (back in mid-ride)
      bag.refresh(); wheel.refresh(); wpick.refresh(); wwheel.refresh();
      if (m.dead) { wheel.close(); wpick.close(); wwheel.close(); if (inHub()) closeHub(); if (topOverlay() === 'jobcard') closeOverlay('jobcard'); }
      if (!!m.devMode !== !!S.devMode) { S.devMode = !!m.devMode; setupDev(); if (topOverlay() === 'devpw' && S.devMode) closeOverlay('devpw'); requestPlayers(); if (S.devMode && S.openDevOnEnter) { S.openDevOnEnter = false; openOverlay('dev'); } }
      { const g = document.getElementById('dev-god'); if (g) g.classList.toggle('on', !!m.god); }
      break;
    case 'menu': if (m.table || S.cardsOpen) { cardTable(m); break; } S.hud.openMenu(m); if (m.ad) adsFor(m.ad); break;   // (a counter, a shop, someone to talk to - and the first-time experience's question: m.ask; the job computer's ad: client/ads.js)
    case 'ftue': loadFtue().then((f) => f.onMsg(m)).catch(() => {}); break;   // the first-time experience: the arrival, the first goal's end, a first-time moment (client/ftue.js)
    case 'look': S.look = { x: m.x, y: m.y, t0: performance.now(), dur: (m.s || 6) * 1000, px: null, py: null }; break;   // (a telescope: the view swings out there a while)
    case 'stars': S.stars = { what: m.what, seed: m.seed | 0, dur: m.s || 9, t0: performance.now(), px: null, py: null }; if (!drawStarView) import('./stargaze.js').then((mod) => { drawStarView = mod.drawStarView; }).catch((e) => console.warn('[stargaze]', e)); break;   // (the observatory: the night sky through the eyepiece)
    case 'ug': S.ugLayer = m.ug || 0; S.ugVeins = m.veins || []; S.ugVeinsAt = performance.now(); S.ugChests = m.chests || []; S.ugFind = m.find || null; S.ugSew = m.sew; break;   // down the sewers / in the cave (1 / 2), and the ore veins' state (server/systems/underground.js)
    case 'garden': case 'fields': S[m.t] = m.t === 'garden' ? m.g : m.f; if (!S.farmArt && !S.farmP) S.farmP = import('./render/farmart.js').then((mod) => { S.farmArt = new mod.FarmArt(S); }).catch((e) => { S.farmP = null; console.warn('[farm]', e); }); break;   // (the garden plots and the fields' rows near you: gardening.js, farming.js)
    case 'mine': S.mineRing = m.dur ? { t0: performance.now(), dur: m.dur * 1000, x: m.x, y: m.y } : null; break;   // swinging a pickaxe at a vein: the progress ring
    case 'pong': S.rtt = performance.now() - m.ts; break;
    case 'cinef': if (DIR) DIR.follow(m); break;   // (the cinematic mode's follow scenes: whom the camera's on)
    case 'dscene': dirScene(m); break;
    case 'views': if (DIR) DIR.views(m); else cine(null).then(() => { if (DIR) DIR.views(m); }); break;   // (the owner's saved views: client/director.js, server/systems/views.js)   // (the scene director's scene: the camera on its script - client/director.js, server/systems/director.js)
    case 'board': phone.on('Board', m); if (JC && (m.ok || m.err)) JC.jobTaken(m, jcCtx); break;
    case 'crazyend': loadJobCard().then((J) => { if (S.playing) J.showRunCard(m, jcCtx); }).catch((e) => console.warn('[jobcard]', e)); break;   // Crazy Taxi's run over: its summary (client/jobcard.js)
    case 'jobcard': loadJobCard().then((J) => { if (S.playing && !(S.me && S.me.dead)) J.showJobCard(m, jcCtx); }).catch((e) => console.warn('[jobcard]', e)); break;   // Act at a job's place: its card (client/jobcard.js)
    case 'feed': phone.on('Feed', m); break;
    case 'skills': phone.on('Skills', m); break;   // the Skills app (server skills.js)
    case 'titles': phone.on('Titles', m); break;
    case 'feats': phone.on('Feats', m); break;
    case 'missions': phone.on('Missions', m); break;
    case 'fishlog': phone.on('FishLog', m); break;   // the Fish log app (server fishing.js logInfo)
    case 'next': phone.on('Next', m); break;   // the "What's next" app (server whatsnext.js; client/whatsnext.js)
    case 'crew': phone.on('Crew', m); S.crewMsg = m; if (hubMod && topOverlay() === 'players') hubMod.people(); break;   // the Crew app and the People tab (server crews.js)
    case 'arcade':   // a credit at an arcade's cabinet (server arcade.js): the game on its own screen, loaded the first time (client/arcade.js)
      if (m.close) { if (topOverlay() === 'arcade') closeOverlay('arcade'); break; }   // (quit from the server - activityquit.js: the score so far goes in as Esc's does)
      if ((m.game === 'jam' || m.game === 'rhythm') && inHub()) closeHub();   // (an instrument out of the Inventory: the pad and your character in view - the owner, 11-16)
      openOverlay('arcade');
      $('arc-hint').textContent = input.device === 'touch' ? 'Tap ✕ to leave' : 'Esc / B to leave';
      (m.game === 'race' ? import('./racebook.js') : m.game === 'rhythm' || m.game === 'jam' ? import('./music/play.js') : m.game === 'pool' ? import('./pool.js') : m.game === 'skee' ? import('./skeeball.js') : m.game === 'hockey' ? import('./airhockey.js') : m.game === 'pinball' ? import('./pinball.js') : m.game === 'chess' ? import('./leisure/chess.js') : import('./arcade.js')).then((mod) => { S.arcadeMod = mod; if (topOverlay() === 'arcade') mod.start({ ...m, send, close: () => closeOverlay('arcade'), sfx }); else send(m.game === 'chess' ? { t: 'chess', a: 'leave' } : m.mp ? { t: 'pool', a: 'leave' } : { t: 'arcade', id: m.id, score: 0, secs: 0 }); }).catch((e) => { console.warn('[arcade]', e); closeOverlay('arcade'); });
      break;
    case 'pool': case 'chess': case 'hockey': case 'duel': if (m.close) { if (topOverlay() === 'arcade') closeOverlay('arcade'); } else if (S.arcadeMod && S.arcadeMod.update && topOverlay() === 'arcade') S.arcadeMod.update(m); break;   // the park's chess board (server chess.js; client/leisure/chess.js)
    case 'racebook': if (S.arcadeMod && S.arcadeMod.update && topOverlay() === 'arcade') S.arcadeMod.update(m); break;   // the race book's screen: where the race is (server racebook.js)
    case 'bounties': phone.on('Bounties', m); break;
    case 'homes': phone.on('Homes', m); break;   // the real-estate app (H65)
    case 'transit': S.transit = m; if (S.hud) S.hud.transit = m; phone.on('Transit', m); if (S.bigmap) mapwp.refreshLegend(); break;
    case 'logoff': onLogoff(m); break;   // (the pause list's LOG OFF: the server's count - UI-10)
    case 'plist': S.plist = m; if (S.hud) S.hud.plist = m.l; renderPlayers(); if (S.bigmap) mapwp.refreshPlayers(); renderDevPlayers(); break;
    case 'kicked': if (m.restart) { S.updatingUntil = performance.now() + (m.back || 300) * 1000; break; }   // (the server restarting for an update: keep reconnecting through it - scheduleReconnect)
      S.hud && S.hud.toast(m.reason, 'bad'); $('t-status').textContent = m.reason; S.refusedWhy = m.reason; break;
    case 'full': $('t-status').textContent = `City is full (${m.max} players). Retrying soon...`; break;
    case 'line': inLine(m); break;   // the city's full: waiting at the door, in at our turn (server/line.js)
    case 'build': noteServerBuild(m.v, m.at); break; // a new build went live: update this page (client/update.js)
    case 'wiped': freshDone(m.keep); break;   // Start fresh: the character is gone (server players.js wipeAccount)
    case 'acctdeleted': S.ws = null; location.replace(location.pathname + location.search); break;   // (Delete account: back to the title, which says it's deleted and offers RESTORE - refusedAtDoor 4017)
    case 'home': (S.homeP ||= import('./render/homeview.js')).then((mod) => mod.onMsg(S, m)).catch((e) => console.warn('[home]', e)); break;   // inside your home: its rooms (H62: server/systems/homeinside.js)
    case 'soc': (S.socP ||= import('./carsoccer.js')).then((mod) => mod.onMsg(S, m)).catch((e) => { S.socP = null; console.warn('[soc]', e); }); break;   // car soccer at an arena near you (server carsoccer.js)
    case 'fires': S.fires = m; fireJob(); break;
    case 'chat': case 'emote': case 'chatstate': case 'chatsay': case 'modres': case 'contacts': case 'inbox': case 'acct': case 'admin': case 'agegate': launchCall('msg', m); break;   // (the launch foundation: client/chat.js, account.js)   // the fires on the ground near you: grass, a dumpster, a kitchen (H68: firefighter.js)
    default: break;
  }
}

// A casino's blackjack or roulette played at its table, on its own screen (client/cardtable.js; server casino.js
// tableView): the menu's choices as its buttons. A menu without a table (back to the floor): the screen closed, that menu.
function cardTable(m) {
  const mod = S.arcadeMod && S.arcadeMod.release ? S.arcadeMod : null;
  if (!m.table) { S.cardsOpen = false; if (mod) mod.release(); if (topOverlay() === 'arcade') closeOverlay('arcade'); S.hud.openMenu(m); return; }
  S.cardsM = m;
  if (S.cardsOpen && mod && topOverlay() === 'arcade') { mod.update(m); return; }
  S.cardsOpen = true; if (S.hud.menuOpen) S.hud.closeMenu();
  openOverlay('arcade'); $('arc-hint').textContent = input.device === 'touch' ? 'Tap ✕ to leave the table' : 'Esc / B to leave the table';
  import('./cardtable.js').then((c) => { S.arcadeMod = c; if (topOverlay() === 'arcade') c.start({ m: S.cardsM, send: (opt) => send({ t: 'menu', poi: m.poi, opt }), close: () => closeOverlay('arcade'), sfx }); })
    .catch((e) => { console.warn('[cards]', e); S.cardsOpen = false; closeOverlay('arcade'); S.hud.openMenu(m); });
}

function ent(id, kind) {
  let e = S.ents.get(id);
  if (!e) { e = { id, kind, d: null, buf: [], walk: 0, rx: 0, ry: 0, ra: 0, flags: 0, hp: 1, parent: 0, extra: 0, lx: null, ly: null }; S.ents.set(id, e); }
  return e;
}

function onBinary(buf) {
  const dv = new DataView(buf);
  if (dv.getUint8(0) !== MSG_SNAPSHOT) return;
  const s = decodeSnapshot(dv);
  if (s.tick <= S.latestTick && S.latestTick - s.tick < 1000) return;
  S.latestTick = s.tick;
  if (Math.abs(S.renderTick - (s.tick - S.interp.d)) > 8) S.renderTick = s.tick - S.interp.d;
  // the clock turning past 06:00 (or set back past it): a new day, as the server counts them (world.js day)
  if (S.snapLoop !== undefined && s.loopTime < S.snapLoop - DAY_LOOP_S / 2) S.day = (S.day || 0) + 1;
  S.snapLoop = s.loopTime;
  S.loopTime = s.loopTime;
  if (s.weather !== S.weather) { S.weather = s.weather; }
  for (const it of s.ents) {
    const e = ent(it.id, it.kind);
    const lastS = e.buf[e.buf.length - 1];
    // static entities are only refreshed at 1 Hz: re-anchor so motion resumes smoothly
    if (lastS && s.tick - lastS.t > 2) e.buf.push({ t: s.tick - 1, x: lastS.x, y: lastS.y, a: lastS.a, z: lastS.z });
    e.buf.push({ t: s.tick, x: it.x, y: it.y, a: it.a, z: it.lz });
    if (e.buf.length > 5) e.buf.shift();
    e.flags = it.flags; e.hp = it.hp; e.parent = it.parent;
    if (it.kind === K.PED) { const pb = it.parent, was = !!e.burn; e.burn = pb >= 0x80000000; e.char = (pb & 0x40000000) !== 0; if (pb >= 0x40000000) e.parent = pb & 0x3fffffff; if (e.parent & 0x20000000) { e.sky = e.parent & 0xfff; e.chute = (e.parent & 0x10000000) !== 0; e.parent = 0; e.buf[e.buf.length - 1].k = e.sky; } else if (e.sky) { e.sky = 0; e.chute = false; } /* (falling from an aircraft: how high, the canopy - server skydive.js skyWord) */ if (e.burn !== was && e.seen !== undefined) e[e.burn ? 'burnOn' : 'burnOff'] = S.loopClock; e.extra = it.extra & 31; e.blink = (it.extra >> 5) & 3; const b7 = (it.extra & 128) !== 0, iv = (it.flags & PF.INVEH) !== 0; e.swim = b7 && !iv; e.back = b7 && iv; } // weapon | blink | in water (in a vehicle: a back seat)
    else e.extra = it.extra;
    e.seen = s.tick;
  }
  // anything the server stopped mentioning for 4 s is gone (a missed despawn would otherwise
  // leave a frozen ghost - e.g. a nameplate lying in the street)
  if (s.tick % 20 === 0) for (const [id, e] of S.ents) if (s.tick - (e.seen ?? s.tick) > 80 && id !== S.ctrlId && id !== S.myPedId) S.ents.delete(id);
  reconcile(s);
}

// ---------------------------------------------------------------------------
// Client-side prediction for the local character / driven vehicle
function pedModsFrom(flags, speedMul) {
  const sk = (S.me && S.me.skl) || [];   // (the skills' levels: a longer sprint, a faster stroke - shared/skills.js)
  return { canMove: !!(flags & 1), canSprint: !!(flags & 2), speedMul, regenMul: flags & 4 ? 2.2 : 1, staminaMax: (flags & 8 ? 140 : 100) * (1 + bonusOf(sk[1])), swimMul: 1 + bonusOf(sk[2]), tumble: !!(flags & 16), air: !!(flags & 32), board: !!(flags & 64), wet: !!(flags & 128), canSwim: true, analog: true };
}

function reconcile(s) {
  S.pending = S.pending.filter((p) => p.seq > s.ack);
  if (S.fish) S.fish.reconcile(s); else if (s.self && s.self.k && s.self.k[0] >= 1 && !(s.selfFlags & 64)) loadFish();   // (your line: predicted - client/fishing.js)
  // (on the wings - carried, flag 1: the server steps him an input a step, and so does the page once shared/wings.js is in)
  const wings = s.ctrlKind === CTRL.RIDER && !!(s.selfFlags & 1);
  if (wings && !S.wings) loadWings();
  const kind = s.ctrlKind === CTRL.PED ? 'ped' : s.ctrlKind === CTRL.DRIVER ? 'veh' : wings && S.wings ? 'fly' : null;
  if (!kind) { S.pred = null; S.ctrlKind = s.ctrlKind; S.ctrlId = s.ctrlId; if ((s.ctrlKind === CTRL.NONE || s.ctrlKind === CTRL.RIDER) && s.ctrlId) S.myPedId = s.ctrlId; return; }
  const switched = !S.pred || S.pred.kind !== kind || S.ctrlId !== s.ctrlId;
  S.ctrlKind = s.ctrlKind; S.ctrlId = s.ctrlId;
  if (kind !== 'veh') S.myPedId = s.ctrlId;
  // Where the character is drawn right now (interpolated between the last two steps). The new
  // prediction must keep drawing from the same spot, or every snapshot makes it hop.
  const alpha = Math.min(1, S.acc / DT);
  const drawn = (P) => { const pr = P.prev || P.s; return { x: lerp(pr.x, P.s.x, alpha), y: lerp(pr.y, P.s.y, alpha), a: lerpAngle(pr.a, P.s.a, alpha) }; };
  const old = S.pred && !switched ? drawn(S.pred) : null;
  let st;
  if (kind === 'ped') {
    st = { x: s.self.x, y: s.self.y, a: s.self.a, vx: s.self.vx, vy: s.self.vy, stamina: s.self.stamina, rollT: s.self.rollT, rdx: s.self.rdx, rdy: s.self.rdy, hop: s.selfFlags & 64 ? 0 : s.self.av, prevBits: s.prevBits, under: !!(S.ents.get(s.ctrlId) || {}).swim, lz: s.self.lz, ug: S.ugLayer || 0 };
    if ((s.selfFlags & 64) && S.skate) S.skate.boardIn(st, s.self);   // (on a skateboard: its kick, grind, manual and air - shared/board.js boardOut)
    S.pred = { kind, s: st, mods: pedModsFrom(s.selfFlags, s.self.speedMul), prev: null };
  } else if (kind === 'fly') {   // (net.js: how long the stick has been held, the take-off's crouch left, coming down)
    st = S.wings.wingState(s.self, s.prevBits);
    S.pred = { kind, s: st, prev: null };
  } else {
    const e = S.ents.get(s.ctrlId);
    const def = e && e.d ? VEHICLE_BY_INDEX[e.d.m] : null;
    if (!def) { S.pred = null; return; }
    if (def.kind === 'air' && !S.airMod) { S.pred = null; loadAir(); return; }   // (flying: predicted once render/aircraft.js is in)
    st = { x: s.self.x, y: s.self.y, a: s.self.a, vx: s.self.vx, vy: s.self.vy, av: s.self.av, rev: !!(s.selfFlags & 32), lz: s.self.lz, slip: s.self.stamina, spin: s.self.rollT, launch: s.self.rdx, flat: !!(e.flags & VF.FLAT), dead: !!(e.flags & VF.DEAD), stalled: def.kind !== 'air' && !!(e.flags & VF.STALL), ug: S.ugLayer || 0 };
    S.pred = { kind, s: st, def, prev: null };
    if (def.kind === 'air') { Object.assign(st, { alt: s.self.rdy, vz: s.self.stamina, spool: s.self.rollT, bank: s.self.rdx, slip: 0, spin: 0, launch: 0 }); S.pred.air = true; }
    else if (def.horse) { const r = s.self.rdy; st.blown = r < -0.5; st.stam = st.blown ? -1 - r : r; }
    else if (def.paddle) st.pph = s.self.rdy || 0;   // (a kayak's strokes: where in a pair - net.js)   // (a horse's wind, as the server has it: server/net.js)   // (net.js: an aircraft's climb rate, spool, bank and altitude in those slots)
  }
  // replay unacknowledged inputs; keep the state before the last one as `prev` so the render
  // interpolation continues exactly as fixedStep would have left it
  // (a guess is not taken twice: the server took s.owed steps on his last input while his own were late, and as many of
  // those still on their way give their buttons and take no step - there and here. Never the last of them: only a
  // backlog pays - server/systems/players.js inputsOf)
  const paid = Math.min(s.owed | 0, S.pending.length - 1);
  for (let i = 0; i < S.pending.length; i++) { if (i === S.pending.length - 1) S.pred.prev = { ...S.pred.s }; stepPred(S.pending[i], i < paid); }
  if (!S.pending.length) S.pred.prev = { ...S.pred.s };
  if (old && !switched) {
    const now = drawn(S.pred);
    const ex = old.x - now.x, ey = old.y - now.y;
    if (ex * ex + ey * ey < 140 * 140) { S.smooth.x += ex; S.smooth.y += ey; } else { S.smooth.x = 0; S.smooth.y = 0; }
    // heading corrections are eased too (snapping the car's angle reads as jitter)
    let ea = old.a - now.a;
    while (ea > Math.PI) ea -= Math.PI * 2;
    while (ea < -Math.PI) ea += Math.PI * 2;
    S.smooth.a = Math.abs(ea) < 0.6 ? (S.smooth.a || 0) + ea : 0;
  } else { S.smooth.x = 0; S.smooth.y = 0; S.smooth.a = 0; }
}

// A train is solid, standing at a platform or moving (the server pushes people out of its cars): predict that too, so
// walking into the side of one holds you there instead of jittering back.
function pushOutOfTrains(s) {
  if ((s.lz || 0) > 0.3) return;
  for (const e of S.ents.values()) {
    if (e.kind !== K.TRAIN || (e.flags & 33) || !e.d || !e.buf.length) continue;   // (subway cars run underground; El cars - 32 - overhead)
    const def = TRAIN_CARS[e.d.c] || TRAIN_CARS[1], b = e.buf[e.buf.length - 1];   // (where the server last had it)
    if (Math.abs(b.x - s.x) > def.L / 2 + 40 || Math.abs(b.y - s.y) > def.L / 2 + 40) continue;
    const h = circleVsObb(s.x, s.y, PED_RADIUS, b.x, b.y, b.a, def.L / 2, def.W / 2);
    if (h) { s.x += h.nx * h.depth; s.y += h.ny * h.depth; }
  }
}
function stepPred(inp, paid) {
  const P = S.pred;
  if (!P || (paid && P.kind !== 'fly')) return;   // (paid: a late input whose step the server took on a guess - reconcile; the wings' buttons are still read)
  if (P.kind === 'ped') { pedStep(P.s, inp, DT, S.map, P.mods); pushOutOfTrains(P.s); }
  else if (P.kind === 'fly') { const fr = S.map.frame; S.wings.wingStep(P.s, inp, DT, fr ? fr.w * TILE : Infinity, fr ? fr.h * TILE : Infinity, !!paid); }   // (on the wings, as the server steps it: shared/wings.js)
  else if (P.air) S.airMod.predict(P.s, inp, DT, S.map, P.def, !P.s.dead);   // (flying: shared/flight.js)
  else {
    const lb = rampFoot(S.map, P.s);   // (shared/onramp.js: as the server steps it)
    try { vehStep(P.s, driveInput(P.s, inp, P.def), DT, S.map, P.def, { rain: S.weather === WEATHER.RAIN }); } finally { if (lb) rampBack(S.map, lb); }
    // predict smashing street furniture exactly like the server does (same momentum loss), so
    // clipping a lamp post doesn't cause a correction. A break predicted during an input that
    // is being replayed counts as not-yet-happened, so the replay re-applies it.
    smashProps(S.map, P.s, P.def,
      (i) => S.confirmedBreaks.has(i) || (S.predBreaks.has(i) && S.predBreaks.get(i).seq < inp.seq),
      (i) => {
        if (!S.predBreaks.has(i) || S.predBreaks.get(i).seq >= inp.seq) S.predBreaks.set(i, { seq: inp.seq, at: performance.now() });
        const pr = S.map.props[i];
        if (isHydrant(pr.t) && !S.geysers.some((g) => Math.hypot(g.x - pr.x, g.y - pr.y) < 4)) S.geysers.push({ x: pr.x, y: pr.y, until: performance.now() + GEYSER_S * 1000, seq: inp.seq });
        else if (isHydrant(pr.t)) { const g = S.geysers.find((q) => Math.hypot(q.x - pr.x, q.y - pr.y) < 4); if (g.seq !== undefined && g.seq > inp.seq) g.seq = inp.seq; }
        if (!pr.broken) setPropBroken(i, P.s.a, true);
      });
    // hydrant spray drags the car (a geyser predicted during a later input doesn't apply yet)
    if (S.geysers.length) geyserDrag(P.s, S.geysers, DT, (g) => g.seq === undefined || g.seq <= inp.seq);
  }
}

function fixedStep() {
  if (!S.welcomed) return;
  const selfScreen = worldToScreen(selfPos());
  const wcur = S.me ? WEAPONS[S.me.weapon] : null;
  const armed = !!(wcur && wcur.type !== 'melee' && wcur.type !== 'tool' && !(S.me && S.me.carrying));
  const inVehicle = S.ctrlKind === CTRL.DRIVER || S.ctrlKind === CTRL.PASSENGER, ce = S.ents.get(S.ctrlId);
  let inp = sample({ selfScreen, inVehicle, driver: S.ctrlKind === CTRL.DRIVER, lastAim: S.lastAim, armed, face: S.pred ? S.pred.s.a : ce && ce.ra !== undefined ? ce.ra : S.lastAim, target: () => (S.slots ? S.slots.target(inVehicle, wcur) : null), air: S.ctrlKind === CTRL.DRIVER && !!airDefOf(S.ents.get(S.ctrlId)), horse: S.ctrlKind === CTRL.DRIVER && !!(S.pred && S.pred.def && S.pred.def.horse), arena: S.ctrlKind === CTRL.DRIVER && !!(S.soc && S.soc.st && S.soc.st.me) });   // (horse: on one - the stick all the way out gallops, #325)
  const inOverlay = overlayPad() || launchPad();
  const spec = !!(S.spec && S.spec.on);
  if (DIR && !inOverlay) DIR.pad(input.padAxes, dtFix);
  if (input.menuBack && !inOverlay && S.launch && S.launch.chat.isOpen) S.launch.chat.close();   // (B: the chat sheet away, as Esc and its ✕)
  if (input.menuBack && !inOverlay && S.launch && S.launch.chat.emotesUp) S.launch.chat.closeEmotes();   // (and the emote picker)
  if (input.menuBack && !inOverlay && wpick.open) wpick.close();   // (and the weapon picker)
  if (spec && !inOverlay) { S.spec.pad(input.padAxes); if (input.menuBack) exitSpectate(); if (input.padX) specSave(); if (input.padY) specPanel(); }
  if (spec) { /* the free camera has the pad */ } else if (!inOverlay && input.padStart && S.playing) openHub('pause');
  if (!inOverlay && !S.playing) titlePad();
  const ch = !!(DIR && DIR.holds()), padUI = !spec && !ch && !inOverlay && S.playing && !S.hud.menuOpen && !S.bigmap, up = padUI && !(S.me && S.me.dead);   // (down, the D-pad picks where to wake up)
  if (up && input.padCall && !chooseAct() && S.me && S.me.cruiser) callCruiser();   // (D-pad down: the next thing to do here, else the cop car)
  if (up && input.padPhone) openHub('phone');
  // the bag (D-pad →) and the quick wheel (hold View, point with the right stick, let go)
  if (padUI && input.padRight) toggleBag();
  if (!spec && !ch && input.padView && !S.padViewHeld && canWheel() && !wheel.open && !wwheel.open) { wheel.show(); S.wheelAt = performance.now(); S.padWheel = true; }
  if (wheel.open && S.padWheel && input.padAxes) wheel.point(input.padAxes.rx * 100, input.padAxes.ry * 100);
  if (!input.padView && S.padViewHeld && wheel.open && S.padWheel) { S.padWheel = false; wheel.release(performance.now() - (S.wheelAt || 0) < 250); }
  S.padViewHeld = input.padView;
  // the weapon wheel (hold RB; a tap of RB / LB just takes out the next / previous one: input.js): point a stick, let go.
  // Hold LB: the quick radial - quick lines and emotes, Type, More (client/emotes.js; chat round 2, 11-13)
  const rad = S.launch && !S.practice ? S.launch.chat.radial : null;
  if (!spec && !ch && input.wheelHold < 0 && canWheel() && !wheel.open && !wpick.open && rad) rad.open();
  else if (!spec && !ch && input.wheelHold > 0 && canWheel() && !wheel.open && !wpick.open) wwheel.show();
  if (rad && rad.isOpen) { if (input.wheelRelease < 0) rad.release(); else if (input.wheelHeld >= 0 || !canWheel()) rad.close(); else if (input.padAxes) rad.point(input.padAxes.lx, input.padAxes.ly, input.padAxes.rx, input.padAxes.ry); }
  // the keyboard's: hold Tab (a tap is the next weapon - input.js), point with the mouse, let go
  if (!spec && !ch && !S.kbWheel && tabHeld() && canWheel() && !wheel.open && !wpick.open && !wwheel.open && wwheel.show()) { S.kbWheel = true; cancelTabTap(); }
  if (S.kbWheel) {
    if (!wwheel.open) S.kbWheel = false;
    else if (!canWheel()) { wwheel.close(); S.kbWheel = false; }
    else { const ms = mouseScreen(); wwheel.point({ lx: 0, ly: 0, rx: (ms.x - innerWidth / 2) / 90, ry: (ms.y - innerHeight / 2) / 90 }); if (!tabDown()) { wwheel.pick(); S.kbWheel = false; } }
  } else if (wwheel.open) { if (input.wheelRelease) wwheel.pick(); else if (!input.wheelHeld || !canWheel()) wwheel.close(); else wwheel.point(input.padAxes); }
  const menuUp = !S.playing || S.hud.menuOpen || S.bigmap || S.chatUp || (S.launch && S.launch.chat.isOpen && input.device === 'touch') || inOverlay || wheel.open || wpick.open || wwheel.open || (S.launch && S.launch.chat.radial.isOpen) || spec || !!(DIR && DIR.holds());   // (DIR: the cinematic mode's free camera has the keys)
  // the button that closed a menu (B / Esc / Enter...) is still held when the menu goes away -
  // ignore the action buttons until they're released, or B would instantly reopen the shop menu
  if (S.menuWasUp && !menuUp) S.suppressBits = IN.ACTION | IN.DIVE | IN.VEHICLE | IN.FIRE | IN.THROW | IN.USE;
  S.menuWasUp = menuUp;
  if (menuUp || performance.now() < (S.inputMuteUntil || 0)) inp = { bits: 0, mx: 0, my: 0, aim: inp.aim };
  if (S.suppressBits) { const held = inp.bits & S.suppressBits; inp.bits &= ~S.suppressBits; S.suppressBits &= held; }
  if (inp.bits & IN.AIMING) { S.lastAim = inp.aim; S.lastAimAt = performance.now(); S.lastFire = !!(inp.bits & IN.FIRE); }
  if (S.meters) S.meters.step(inp); else if (S.me && (S.me.golf || S.me.hoops || S.me.bowl || (S.me.custody && S.me.custody.k))) loadMeters();   // (the swing's meter, counted as the server counts it; the back seat's door)
  S.seq++;
  const mxq = quantizeAxis(inp.mx), myq = quantizeAxis(inp.my), aq = quantizeAngle(inp.aim);
  send(encodeInput(S.seq, inp.bits, mxq, myq, aq));
  const dq = { seq: S.seq, bits: inp.bits, mx: dequantizeAxis(mxq), my: dequantizeAxis(myq), aim: dequantizeAngle(aq) };
  S.pending.push(dq);
  if (S.pending.length > 60) S.pending.shift();
  if (S.pred) { S.pred.prev = { ...S.pred.s }; stepPred(dq); }
  if (S.fish) S.fish.step(dq);
  // predict our own melee swing so punches animate the instant you click
  if ((dq.bits & IN.FIRE) && S.pred && S.pred.kind === 'ped' && !(S.pred.mods && S.pred.mods.board) && S.me && !S.me.carrying && !S.me.dead && !(S.me.golf && S.me.golf.near) && !S.me.hoops && !(S.me.bowl && S.me.bowl.ball) && !S.me.fight) {   // (by your golf ball it's a swing of the club; held down by an officer, the struggle's grunts instead)
    const w = WEAPONS[S.me.weapon];
    if (w && w.type === 'melee' && S.loopClock >= (S.localSwingReady || 0)) {
      const e = S.ents.get(S.ctrlId);
      if (e) { e.swingAt = S.loopClock; e.swingSide = (e.swingSide || 0) ^ 1; e.localSwing = S.loopClock; }
      S.localSwingReady = S.loopClock + w.cd;
      if (w.plasma && e) plasmaSwing(e); else sfx('swing', 1);
    }
  }
  // menu navigation by gamepad / number keys
  if (inOverlay) { /* overlay consumed the pad */ } else if (S.hud.menuOpen) {
    if (input.menuNav) S.hud.navMenu(input.menuNav); else if (input.menuTab || input.menuLR) S.hud.stepTab(input.menuTab || input.menuLR);
    if (input.menuSelect) S.hud.choose(S.hud.menuFocus);
    if (input.menuBack) S.hud.closeMenu();
  } else if (S.me && S.me.dead && !spec) deathPad();
  else if (inCell() && !spec && (input.padY || input.menuSelect)) payBail();
  const n = takeNumberPick();
  if (n !== null && !spec) {
    if (S.hud.menuOpen) S.hud.pickMenu(n);
    else if (topOverlay() === 'inv') { if (bagMod) bagMod.numberKey(n); }
    else if (!topOverlay()) quickKey(n);
  }
}

// ---------------------------------------------------------------------------
// Events from the server
// A campfire lit or put out (server campfires.js): the prop and every renderer's copy of it follow; lit0 keeps how the map
// laid it out, for a reconnect
function setFire(i, lit, withFx) {
  const p = S.map.props[i];
  if (!p || p.t !== 'campfire') return;
  if (p.lit0 === undefined) p.lit0 = !!p.lit;
  if (!!p.lit === !!lit) return;
  p.lit = lit ? 1 : 0;
  S.ground.invalidateAt(p.x, p.y);
  if (S.art2) S.art2.propChanged(i);
  if (!withFx) return;
  const fx = S.fx, v = distVol(p.x, p.y);
  if (lit) { fx.sparks(p.x, p.y - 4, 8); fx.ring(p.x, p.y, 18, 'rgba(255,170,70,', 0.4); sfx('ignite', v); }
  else { for (let k = 0; k < 6; k++) fx.smoke(p.x + (Math.random() - 0.5) * 16, p.y - 4 + (Math.random() - 0.5) * 8, false); sfx('douse', v); }
}
// Felling trees (#358: server felling.js): a felled tree is a broken prop with .f - its stump is baked where it stood
// (art2 statics.js 'stump'), its trunk no longer in the way; 'treeup' puts it back
function setFelled(i, q, on) {
  const p = S.map.props[i];
  if (!p) return;
  if (on) { if (p.broken && p.broken.f) return; p.broken = { a: +((q / 64) * 6.2832).toFixed(2), f: 1 }; }
  else { if (!p.broken || !p.broken.f) return; delete p.broken; }
  const se = S.map.propSolid.get(i);
  if (se) se.off = !!on;
  S.ground.invalidateAt(p.x, p.y);
  if (S.art2) S.art2.propChanged(i);
}
// Lights on the ground (#359: server lights.js 'glight'): a flare, a glow stick (its colour), a lantern (dark when flat)
function setGlight(ev) {
  if (ev.off) { S.glights.delete(ev.id); return; }
  S.glights.set(ev.id, { id: ev.id, k: ev.k, x: ev.x, y: ev.y, dark: !!ev.dark, col: ev.k === 7 ? GLOW_COLS[ev.c | 0] || GLOW_COLS[0] : null });
}
function setPropBroken(i, a, withFx) {
  const p = S.map.props[i];
  if (!p || p.broken) return;
  p.broken = { a };
  const se = S.map.propSolid.get(i);
  if (se) se.off = true;
  if (FENCE_PROPS.has(p.t)) (S.map.downFences ??= new Set()).add(i);
  S.ground.invalidateAt(p.x, p.y);
  if (S.art2) S.art2.propChanged(i);
  if (!withFx) return;
  smashFx(p, i, a);
}

// What a smashed thing does: the object itself goes flying (a piece of its own sprite, spinning),
// and what it's made of / holds spills out - water from a hydrant, mail from a mailbox, rubbish
// from a bin, planks from a bench, glass from a bus shelter, papers from a news box.
const BOARD = ['#e8e8e8', '#c8262b', '#2f5fc8', '#e8b923'];
const PAPER = ['#f2f0e6', '#e8e4d4', '#ffffff', '#d8dce8'];
const MAIL = ['#f4f1e4', '#e6dcc0', '#ffffff', '#c8d8f0', '#f0d0b0'];
const TRASH = ['#5a4a32', '#7a6a4a', '#3f5a2e', '#c8c2b4', '#8a2a24', '#2f3a5a', '#e8d070', '#9a9a9a'];
const GLASS = ['#d8ecff', '#b8d8f0', '#ffffff', '#9ec4e0'];
const WOODC = ['#7a5230', '#a87444', '#5a3a1e', '#8a6038'];
function smashFx(p, i, a) {
  const fx = S.fx, now = S.loopClock, t = p.t;
  const vol = distVol(p.x, p.y);
  const v1 = atlas.ready && !!atlas.frames && !S.art2; // (pieces of the classic sprites fly only in the classic view)
  const fr = v1 ? atlas.frames['prop_' + t] : null;
  const sz = PROP_SIZES[t] || [24, 24];
  const throwIt = (scale = 1, spin = 9, up = 220) => {
    if (!fr) return;
    const sp = 140 + Math.random() * 120;
    const aa = a + (Math.random() - 0.5) * 0.7;
    fx.chunk(atlas.imgs[fr.a], fr.x, fr.y, fr.w, fr.h, sz[0] * scale, sz[1] * scale, p.x, p.y, Math.cos(aa) * sp, Math.sin(aa) * sp, up, (Math.random() < 0.5 ? -1 : 1) * spin, 7);
  };
  // pieces: the sprite cut into quarters, scattered
  const shatter = (n = 4, speed = 160) => {
    if (!fr) return;
    for (let k = 0; k < n; k++) {
      const qx = k % 2, qy = (k >> 1) % 2;
      const aa = a + (Math.random() - 0.5) * 2.2, sp = speed * (0.5 + Math.random());
      fx.chunk(atlas.imgs[fr.a], fr.x + qx * fr.w / 2, fr.y + qy * fr.h / 2, fr.w / 2, fr.h / 2, sz[0] / 2, sz[1] / 2, p.x + (qx - 0.5) * sz[0] / 2, p.y + (qy - 0.5) * sz[1] / 2, Math.cos(aa) * sp, Math.sin(aa) * sp, 120 + Math.random() * 160, (Math.random() - 0.5) * 18, 5 + Math.random() * 3);
    }
  };
  const bits = (n, colors, speed = 180, up = 90, size = 2.5) => {
    for (let k = 0; k < n; k++) {
      const aa = a + (Math.random() - 0.5) * 2.4, sp = speed * (0.3 + Math.random());
      fx.spawn(4, p.x, p.y, Math.cos(aa) * sp, Math.sin(aa) * sp, 0.6 + Math.random() * 0.6, size * (0.6 + Math.random() * 0.8), colors[k % colors.length], 0, up * (0.5 + Math.random()));
    }
  };
  if (isHydrant(t)) {
    throwIt(1, 14, 320); // the hydrant pops off its stand and tumbles away
    fx.splash(p.x, p.y, 30);
    for (let k = 0; k < 24; k++) { const aa = Math.random() * 6.283, sp = 60 + Math.random() * 200; fx.spawn(6, p.x, p.y, Math.cos(aa) * sp, Math.sin(aa) * sp, 0.8 + Math.random() * 0.6, 3 + Math.random() * 3, Math.random() < 0.5 ? '#ffffff' : '#9fd4ff', 4, 220 + Math.random() * 160); }
    // most of the time the gushing water pools across the street (the same for everyone)
    if (hashAt(i, 77) < 0.7) S.wx.addPool(p.x + Math.cos(a) * 30, p.y + Math.sin(a) * 18, 70 + hashAt(i, 78) * 60, now);
    sfx('clang', vol); sfx('gush', vol);
  } else if (t === 'mailbox') {
    throwIt(1, 10, 260);
    fx.flutter(p.x, p.y, 30, MAIL, Math.random, 200, 200);
    bits(6, ['#2350c8', '#1b3a8a', '#c8262b'], 160);
    sfx('clang', vol); sfx('paper', vol);
  } else if (t.startsWith('news')) {
    throwIt(1, 8, 200);
    fx.flutter(p.x, p.y, 24, PAPER, Math.random, 180, 170);
    sfx('paper', vol); sfx('hit', vol);
  } else if (t === 'trashcan' || t === 'bags' || t.startsWith('dump')) {
    const big = t.startsWith('dump');
    if (big) shatter(4, 120); else throwIt(1, 10, 220);
    fx.flutter(p.x, p.y, big ? 18 : 10, PAPER.concat(['#c8c2b4']), Math.random, 150, 140);
    bits(big ? 34 : 18, TRASH, big ? 220 : 170, 110, 3);
    fx.litter(p.x + Math.cos(a) * 20, p.y + Math.sin(a) * 14, big ? 40 : 20, TRASH, big ? 70 : 42, now);
    for (let k = 0; k < (big ? 4 : 2); k++) fx.smoke(p.x, p.y, false); // a puff of dust and stink
    sfx(big ? 'clang' : 'hit', vol); sfx('paper', vol * 0.6);
  } else if (t === 'billboard') {
    const bf = v1 ? atlas.frames['prop_billboard' + (p.ad || 0)] : null;
    if (bf) for (let k = 0; k < 6; k++) { const qx = k % 3, qy = (k / 3) | 0, aa = a + (Math.random() - 0.5) * 2; fx.chunk(atlas.imgs[bf.a], bf.x + qx * bf.w / 3, bf.y + qy * bf.h / 2, bf.w / 3, bf.h / 2, 44, 42, p.x + (qx - 1) * 44, p.y - 30 + qy * 30, Math.cos(aa) * 120, Math.sin(aa) * 120, 200, (Math.random() - 0.5) * 10, 7); }
    fx.flutter(p.x, p.y - 30, 20, BOARD, Math.random, 180, 240);
    fx.sparks(p.x, p.y - 30, 12);
    sfx('crash', vol); sfx('clang', vol);
  } else if (t === 'tent') {
    throwIt(1, 6, 160);
    fx.flutter(p.x, p.y, 10, [['#e07b20', '#f29a3e'], ['#3f8a3a', '#5fae52'], ['#2f6fc8', '#4f8fe8']][(p.v || 0) % 3].concat(['#e8e4d4']), Math.random, 120, 120);   // (% 3: the camps' newer tents have more colours - a page error)
    sfx('hit', vol);
  } else if (t === 'upole') {
    fx.sparks(p.x, p.y - 46, 22);
    bits(8, ['#6a4a2e', '#8a6440', '#d8dce4'], 160, 140, 3);
    sfx('crash', vol * 0.8); sfx('clang', vol);
  } else if (t === 'dspeaker' || t === 'scope') {
    throwIt(1, 10, 220);
    bits(6, ['#7a7e86', '#2a2c33', '#2f9a8a'], 150, 100, 2);
    sfx('clang', vol * 0.8);
  } else if (t === 'phonebox') {
    throwIt(1, 8, 200);
    bits(26, GLASS, 200, 120, 2);
    bits(8, ['#c8262b', '#a01c20'], 180, 110, 3);
    fx.litter(p.x, p.y + 4, 18, GLASS, 30, now);
    sfx('glass', vol); sfx('clang', vol * 0.6);
  } else if (t === 'crates') {
    shatter(4, 170);
    bits(22, WOODC, 220, 130, 3.4);
    fx.litter(p.x, p.y, 12, WOODC, 34, now);
    sfx('crash', vol * 0.7);
  } else if (t === 'acunit') {
    throwIt(1, 10, 200);
    bits(10, ['#a6a9ae', '#7a7e86', '#2a2c33'], 180, 100, 2.5);
    fx.sparks(p.x, p.y, 8);
    sfx('clang', vol);
  } else if (t === 'trashpile') {
    fx.flutter(p.x, p.y, 12, PAPER.concat(['#c8c2b4']), Math.random, 150, 140);
    bits(30, TRASH, 200, 110, 3);
    fx.litter(p.x, p.y, 34, TRASH, 56, now);
    sfx('hit', vol); sfx('paper', vol * 0.6);
  } else if (t === 'busstop') {
    shatter(4, 170);
    bits(40, GLASS, 240, 140, 2.2);
    fx.litter(p.x, p.y + 6, 36, GLASS, 46, now);
    fx.flutter(p.x, p.y, 6, ['#f2c21b', '#ffffff', '#2f5fc8'], Math.random, 120, 140); // the timetable and the poster
    sfx('glass', vol * 1.2); sfx('crash', vol * 0.6);
  } else if (t.startsWith('bench') || t === 'pbench' || t === 'picnic' || t.startsWith('pallet') || t === 'lumber' || t === 'planks' || t === 'cart' || t.startsWith('foodcart')) {
    shatter(4, 180);
    bits(20, WOODC, 220, 120, 3.4);
    fx.litter(p.x, p.y, 10, WOODC, 36, now);
    sfx('crash', vol * 0.7);
  } else if (t.startsWith('vend') || t === 'atm') {
    shatter(4, 120);
    bits(24, GLASS, 200, 110, 2);
    bits(14, ['#c8262b', '#2f9a5a', '#e8d070', '#2350c8'], 200, 120, 3); // cans and snacks
    fx.sparks(p.x, p.y, 10);
    sfx('glass', vol); sfx('clang', vol);
  } else if (t === 'drum') {
    throwIt(1, 16, 260);
    fx.decal(5, p.x + Math.cos(a) * 18, p.y + Math.sin(a) * 12, a, 18, '#1a1a1e', now, 0.7); // an oil slick
    sfx('clang', vol);
  } else if (t === 'cone' || t === 'barrier' || t === 'tires' || t === 'spool') {
    throwIt(1, 12, 240);
    sfx('thud', vol);
  } else if (t.startsWith('umbrella')) {
    throwIt(1, 6, 300);
    sfx('hit', vol);
  } else {
    const c = debrisColors(t);
    for (let k = 0; k < 14; k++) {
      const aa = a + (Math.random() - 0.5) * 1.8, sp = 60 + Math.random() * 180;
      fx.spawn(4, p.x, p.y, Math.cos(aa) * sp, Math.sin(aa) * sp, 0.5 + Math.random() * 0.4, 2 + Math.random() * 2.5, c[k % 3], 0, 60 + Math.random() * 90);
    }
    if (t.startsWith('tree') || t.startsWith('palm') || t.startsWith('shrub') || t.startsWith('bush') || t.startsWith('flower') || t.startsWith('planter') || t === 'potted') {
      fx.flutter(p.x, p.y, 18, ['#3f7f2c', '#5fa03a', '#2f6a24', '#7aa848'], Math.random, 120, 120);
    }
    if (t.startsWith('planter') || t === 'potted') fx.litter(p.x, p.y, 14, ['#5a3a1e', '#6a4a2a', '#3f7f2c'], 26, now); // soil
    sfx('hit', vol * 1.3);
  }
}

function distVol(x, y) { const d = Math.hypot(x - S.cam.x, y - S.cam.y); return Math.max(0, 1 - d / 1100); }
// The plasma blade through the air: its hum, and an arc round the one swinging it, as far as it reaches - in the blade's
// colour (blue, or what its owner picked: the descriptor's bc, shared/items.js BLADE_COLORS)
const PLASMA_I = WEAPONS.plasma.i;
const BLADE_FX = BLADE_COLORS.map((b, i) => { const [r, g, bl] = bladeRgb(b.c).map((v) => Math.round(v + (255 - v) * 0.3)); return { rgba: i ? `rgba(${r},${g},${bl},` : 'rgba(120,190,255,', light: bladeRgb(b.c), core: bladeRgb(b.core) }; });
const bladeFx = (id) => { const e = id ? S.ents.get(id) : null; return BLADE_FX[(e && e.d && e.d.bc) | 0] || BLADE_FX[0]; };
function plasmaSwing(a) {
  S.fx.slash(a.rx, a.ry, a.ra || 0, 34, (BLADE_FX[(a.d && a.d.bc) | 0] || BLADE_FX[0]).rgba, 0.2, 4, true);
  sfx('hum', distVol(a.rx, a.ry));
}

const GROCERY = ['#d83a2a', '#3a7ad0', '#f0d040', '#f08a2a', '#e8e8e0', '#5ab04a'];   // (cans, cartons, fruit)
function onEvent(ev) {
  soundEvent(ev, S);   // its sound, placed where it happened (client/sound/events.js): the sfx calls below then stay quiet
  if (S.mus) S.mus.ev(ev);
  if (S.fun) S.fun.ev(ev);
  const now = S.loopClock;
  const fx = S.fx;
  switch (ev.e) {
    case 'toast': if (!S.hud) break; S.hud.toast(ev.text, ev.tone, ev.short);   // (a note that comes in before the HUD is up - while the city loads - is dropped, not an error)
      if (ev.tone === 'bad') sfx('bad'); else if (ev.tone === 'good') sfx('cash', 0.6); else if (ev.tone === 'warn') sfx('alert', 0.7); break;
    case 'shot': {
      const w = WEAPON_BY_INDEX[ev.w];
      if (w && w.type === 'boomtest') {   // (the Boom Tester - the owner, 11-25: "a punching animation, the shot leaving flaming or glowing hands": a punch thrown, the hand flaring - art2 host.js _boomHands; no gun's flash or tracer)
        const sh = ev.id ? S.ents.get(ev.id) : null;
        if (sh) { sh.swingAt = S.loopClock; sh.swingSide = (sh.swingSide || 0) ^ 1; }
        S.flashes.push({ x: ev.x1, y: ev.y1, z: 24, t: 0.12, r: 150 });
        sfx('swing', distVol(ev.x1, ev.y1) * 0.7);
        break;
      }
      // the flash and the tracer start at the gun as it's drawn: your own character runs ahead of where the server had
      // it (prediction) and everyone else a little behind (interpolation), so the server's muzzle point trailed behind a
      // running shooter (the owner, 2026-10-09). The flash stays on the gun for its few frames (collectLights).
      const sh = ev.id ? S.ents.get(ev.id) : null, still = ev.x2 === ev.x1 && ev.y2 === ev.y1;
      const a = still ? (sh && sh.ra !== undefined ? sh.ra : 0) : Math.atan2(ev.y2 - ev.y1, ev.x2 - ev.x1);
      // (at the barrel's end as the aiming pose draws it - the owner, 11-23: "coming from the middle of my character":
      // MUZZLE [reach along the aim, height] by how it's held, measured off the people renderer's aim pose)
      const mz = MUZZLE[w && LONG_GUN.has(w.id) ? 'long' : w && (w.type === 'rocket' || w.type === 'flame') ? 'tube' : 'hand'];
      const off = mz[0], follow = !!(sh && sh.rx !== undefined && Math.hypot(sh.rx - ev.x1, sh.ry - ev.y1) < 260);
      // (from a car: out of its window as the car's drawn, not at the shooter lagging behind it - render/fx.js windowMuzzle)
      const car = follow && sh.parent ? S.ents.get(sh.parent) : null, cd = car && car.kind === K.VEH && car.d && car.rx !== undefined ? VEHICLE_BY_INDEX[car.d.m] : null;
      const win = cd && cd.kind !== 'bike' && cd.kind !== 'air' && !cd.crew && !cd.horse ? { car: car.id, def: cd, back: !!sh.back, aim: a } : null;
      const m = win && windowMuzzle(car.rx, car.ry, car.ra, cd.L, cd.W, a, win.back);
      const x1 = m ? m.x : follow ? sh.rx + Math.cos(a) * off : ev.x1, y1 = m ? m.y : follow ? sh.ry + Math.sin(a) * off : ev.y1;
      fx.tracer(x1, y1, ev.x2, ev.y2);
      if (win) { win.until = S.loopClock + 0.45; (S.leans ||= []).push(win); }   // (the arm and the gun out of the window: drawLeans)
      if (w && w.silenced) { sfx('swing', distVol(ev.x1, ev.y1) * 0.5); break; } // a suppressed cough, no muzzle flash
      S.flashes.push({ x: x1, y: y1, z: win ? 18 : mz[1], t: 0.065, a, r: 170, id: follow && !win ? ev.id : 0, off, win });
      fx.spawn(4, x1, y1, 0, 0, 0.05, 6, '#fff3b0');
      sfx(w && (w.id === 'shotgun' || w.id === 'rifle' || w.id === 'rocket' || w.id === 'psniper' || w.id === 'pshotgun' || w.id === 'huntrifle') ? 'heavy' : 'shot', distVol(ev.x1, ev.y1));
      break;
    }
    case 'blood': if (ev.g) fx.bulletHit(ev.x, ev.y, ev.a, now); else fx.blood(ev.x, ev.y, ev.a, ev.n, now); sfx('hit', distVol(ev.x, ev.y)); break;
    case 'guard': { const e = S.ents.get(ev.id); if (e) { e.guardAt = S.loopClock; e.guardT = ev.t; } break; }   // (pedPose: the guard)
    case 'pick': {   // a pickaxe on rock (server/systems/underground.js): the swing, sparks and chips (the underground view draws its own)
      const e = S.ents.get(ev.id); if (e) e.pickAt = S.loopClock;   // (pedPose: the swing)
      if (S.ugView) S.ugView.onEvent(ev);
      if (!S.ugLayer) for (let k = 0; k < (ev.done ? 10 : 5); k++) { const a = Math.random() * 6.283, sp = 40 + Math.random() * 90; fx.spawn(4, ev.x, ev.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.3, 3, k % 2 ? '#ffe9a0' : '#9a9080'); }
      break;
    }
    case 'bats': case 'dust': case 'rockfall': if (S.ugView) S.ugView.onEvent(ev); break;   // (the cave: the underground view)
    case 'drip': fx.drip(ev.x, ev.y, now); break; // a bleeding person's trail
    case 'death': {
      const e = S.ents.get(ev.id);
      if (e && ev.k) { e.deadK = ev.k; e.deathAt = S.loopClock; }   // (pedLook plays the fall: to the knees, spun round, slumping)
      if (ev.k === 'halved') {   // the plasma blade: cut in two, the wound seared shut - a scorch, smoke and sparks, no pool of blood
        fx.decal(3, ev.x, ev.y, Math.random() * 6.28, 9, '#111', now, 0.55);
        fx.sparks(ev.x, ev.y, 10); for (let k = 0; k < 4; k++) fx.smoke(ev.x, ev.y, false);
        fx.ring(ev.x, ev.y, 22, 'rgba(255,170,90,', 0.35);
        if (e) e.smokeUntil = S.loopClock + 5;
      } else if (!ev.nb) fx.decal(5, ev.x - Math.cos(ev.a) * 4, ev.y - Math.sin(ev.a) * 4, ev.a, 14, '#6a0a10', now, 0.9);   // (nb: taken by a hunter in the wilds - no blood: server wildlife.js the hunt)
      break;
    }
    // blades (server combat.js melee): a killing blow that's a finisher - a stab (a deep thrust) or a slash (a long cut
    // across) - with a heavier hit, more blood and the camera's kick; the plasma blade sears where it cuts (sparks and a
    // hiss, no blood) and now and then turns a bullet aside
    case 'finisher': {
      const a = S.ents.get(ev.id), v = S.ents.get(ev.t), near = distVol(ev.x, ev.y);
      if (v) { v.hitAt = S.loopClock; v.hitA = ev.a; }
      fx.blood(ev.x, ev.y, ev.a, ev.k === 'stab' ? 10 : 14, now);
      if (ev.k === 'slash') fx.slash(a ? a.rx : ev.x - Math.cos(ev.a) * 18, a ? a.ry : ev.y - Math.sin(ev.a) * 18, ev.a, 26, 'rgba(255,255,255,', 0.24, 3);
      else fx.ring(ev.x, ev.y, 12, 'rgba(200,24,32,', 0.25);
      sfx(ev.k === 'stab' ? 'stab' : 'slash', near * 1.3);
      if (ev.id === S.myPedId || ev.t === S.myPedId) S.cam.shake = Math.max(S.cam.shake, 6);
      else if (near > 0.85) S.cam.shake = Math.max(S.cam.shake, 3);
      break;
    }
    case 'sizzle': fx.sparks(ev.x, ev.y, 7); fx.smoke(ev.x, ev.y, false); fx.ring(ev.x, ev.y, 14, bladeFx(ev.id).rgba, 0.25); sfx('sear', distVol(ev.x, ev.y)); break;   // (id: the one with the blade)
    case 'deflect': { const c = bladeFx(ev.id).rgba; fx.sparks(ev.x, ev.y, 9); for (let k = 0; k < 3; k++) fx.slash(ev.x, ev.y, ev.a + k * 2.1, 13 + k, c, 0.14 + k * 0.05, 2, true); if (ev.g != null) fx.tracer(ev.x, ev.y, ev.x + Math.cos(ev.g) * 110, ev.y + Math.sin(ev.g) * 110); sfx('zing', distVol(ev.x, ev.y)); break; }
    case 'block': fx.sparks(ev.x + Math.cos(ev.a) * 9, ev.y + Math.sin(ev.a) * 9, ev.w ? 6 : 1); fx.slash(ev.x, ev.y, ev.a, 12, ev.w === 28 ? bladeFx(ev.id).rgba : 'rgba(255,255,255,', 0.14, 2, ev.w === 28); sfx('hit', distVol(ev.x, ev.y) * 0.6); break;
    case 'react': { // a hit: the stagger (and the hit flash) - a shove on the heels, or forward from behind
      const e = S.ents.get(ev.id);
      if (e) { e.reactAt = S.loopClock; e.reactD = ev.d; e.reactA = ev.a; e.hitAt = S.loopClock; e.hitA = ev.a; e.barUntil = S.loopClock + 4; }
      if (ev.id === S.myPedId) S.cam.shake = Math.max(S.cam.shake, 3);
      break;
    }
    case 'crash': fx.sparks(ev.x, ev.y, 4 + Math.round(ev.p * 8)); sfx('crash', distVol(ev.x, ev.y) * (0.4 + ev.p)); if (distVol(ev.x, ev.y) > 0.8) S.cam.shake = Math.max(S.cam.shake, ev.p * 6); break;
    case 'explode': S.boom.explode(ev, now, distVol(ev.x, ev.y)); sfx('explode', distVol(ev.x, ev.y)); break;   // (render/boom.js: the layered blast from its seed)
    case 'tankfire': { for (let k = 0; k < 7; k++) fx.fire(ev.x + Math.cos(ev.a) * k * 4, ev.y + Math.sin(ev.a) * k * 4); for (let k = 0; k < 4; k++) fx.smoke(ev.x, ev.y, false); fx.ring(ev.x, ev.y, 26, 'rgba(255,210,120,'); S.flashes.push({ x: ev.x, y: ev.y, t: 0.12, a: ev.a, r: 300 }); fx.tracer(ev.x, ev.y, ev.x + Math.cos(ev.a) * 90, ev.y + Math.sin(ev.a) * 90); break; }   // (the tank's cannon: H58; the muzzle flash lights the ground and the shell streaks off - MV1)
    case 'wreckland': S.boom.land(ev, now); break;   // a wreck blown up into the air comes down
    case 'vcut': case 'vpart': case 'arrowdrop': case 'netted': S.boom.vdmg(ev, now); break;   // (a vehicle cut in two, a part off it: render/vehdmg.js)
    case 'runover': {   // under a car (server carhits.js): lying face down or on the back a few seconds; the car jolts
      const e = S.ents.get(ev.id);
      if (e) { e.runAt = now; e.runK = ev.k; e.runD = ev.d; }
      S.boom.bump(ev.v, now);
      if (settings.gore !== false) fx.decal(5, ev.x, ev.y, Math.random() * 6.28, 9, '#6a0a10', now, 0.85);
      if (ev.id === S.myPedId) S.cam.shake = Math.max(S.cam.shake, 8);
      break;
    }
    case 'hood': S.boom.hood(ev, now); if (ev.id === S.myPedId) S.cam.shake = Math.max(S.cam.shake, 6); break;   // up onto a car's hood
    case 'hoodoff': S.boom.hoodOff(ev); break;
    case 'spark': fx.sparks(ev.x, ev.y, 3); break;
    case 'taser': fx.tracer(ev.x1, ev.y1, ev.x2, ev.y2, 'rgba(120,200,255,'); fx.sparks(ev.x2, ev.y2, 4); sfx('taser', distVol(ev.x1, ev.y1)); break;
    case 'spray': // pepper spray: an orange mist cone
      for (let k = 0; k < 18; k++) { const aa = ev.a + (Math.random() - 0.5) * 0.8, sp = 120 + Math.random() * 160; fx.spawn(5, ev.x, ev.y, Math.cos(aa) * sp, Math.sin(aa) * sp, 0.45 + Math.random() * 0.25, 2 + Math.random() * 2, k & 1 ? 'rgba(255,150,60,.75)' : 'rgba(255,205,120,.7)', 9); }
      sfx('spray', distVol(ev.x, ev.y)); break;
    case 'spikes': S.spikes.set(ev.id, { x: ev.x, y: ev.y, a: ev.a, half: ev.half, until: performance.now() + ev.left * 1000 }); break;
    case 'spikesgone': S.spikes.delete(ev.id); break;
    // a bank's vault (server/systems/heist.js; drawn by client/vault.js): its state, the drill's sparks, the door opening
    case 'vault': (S.vaults ||= new Map()).set(ev.id, { st: ev.st, k: ev.k || 0, j: ev.j, left: ev.left, at: performance.now(), op: (S.vaults.get(ev.id) || {}).op || (ev.st === 'open' ? performance.now() - 5000 : 0) }); break;
    case 'vaultgone': if (S.vaults) S.vaults.delete(ev.id); break;
    case 'vaultopen': (S.vaults ||= new Map()).set(ev.id, { st: 'open', at: performance.now(), op: performance.now() }); fx.sparks(ev.x, ev.y - 21, 10); fx.smoke(ev.x, ev.y - 18, true); S.cam.shake = Math.max(S.cam.shake, 3 * distVol(ev.x, ev.y)); break;
    case 'drill': fx.sparks(ev.x - 3, ev.y - 21, 3); break;
    case 'drilljam': fx.smoke(ev.x - 13, ev.y - 21, true); break;
    case 'pop': fx.sparks(ev.x, ev.y, 6); fx.smoke(ev.x, ev.y, false); sfx('pop', distVol(ev.x, ev.y)); break;
    case 'swing': {
      const a = S.ents.get(ev.id), mine = !!(a && a.localSwing && S.loopClock - a.localSwing < 0.6);
      if (a && !mine) { a.swingAt = S.loopClock; a.swingSide = ev.side || 0; }
      if (mine) break;   // (your own swing played the moment you pressed)
      if (a && a.extra === PLASMA_I) plasmaSwing(a);   // (the plasma blade hums through the air, a blue arc behind it)
      else if (ev.id !== S.myPedId) sfx('swing', distVol(ev.x, ev.y));
      break;
    }
    case 'hop': { const e = S.ents.get(ev.id); if (e) e.hopAt = S.loopClock; break; }
    case 'collapse': { const e = S.ents.get(ev.id); if (e) { if (ev.k === 's') { e.reactAt = S.loopClock; e.reactD = ev.d; e.reactA = ev.a; } else { e.runAt = now; e.runK = 'F'; e.runD = ev.d; } } break; }   // (over a fence: shared/fences.js; pedLook lifts them)
    case 'fling': { const e = S.ents.get(ev.id); if (e) { e.flingAt = S.loopClock; e.flingDur = ev.d; e.flingK = ev.k; e.flingLanded = false; } break; }
    case 'bang': { const e = S.ents.get(ev.id); if (e) { e.bangAt = S.loopClock; e.bangK = ev.k; } break; }   // (fight in a cell: the bars rattled, a fist on the wall - server cells.js; the clang or thud: sound/events.js)
    case 'knockdown': {
      fx.ring(ev.x, ev.y, 30, 'rgba(255,230,120,', 0.4);
      fx.floatText(ev.x, ev.y - 26, ev.k === 'R' ? 'TRIPPED!' : 'KNOCKDOWN!', '#ffd36b');
      // a tackle (server police.js): flat on the face (taken from behind) or on the back, pushing up at the end - the
      // run-over poses; a trip is the tumble (down and still sliding: pedLook's roll)
      const ke = ev.k ? S.ents.get(ev.id) : null;
      if (ke && (ev.k === 'F' || ev.k === 'B')) { ke.runAt = now; ke.runK = ev.k; ke.runD = ev.d || 1.5; }
      else if (ke && ev.k === 'R') ke.tripUntil = now + (ev.d || 0.5);
      sfx('hit', distVol(ev.x, ev.y) * 1.5);
      if (distVol(ev.x, ev.y) > 0.8) S.cam.shake = Math.max(S.cam.shake, 6);
      break;
    }
    case 'hit': {
      const v = S.ents.get(ev.id);
      if (v) { v.hitAt = S.loopClock; v.hitA = ev.a; v.barUntil = S.loopClock + 4; }
      fx.impact(ev.x, ev.y, ev.a);
      sfx('hit', distVol(ev.x, ev.y) * 1.2);
      if (ev.id === S.myPedId) S.cam.shake = Math.max(S.cam.shake, 5);
      else if (distVol(ev.x, ev.y) > 0.9) S.cam.shake = Math.max(S.cam.shake, 2);
      break;
    }
    case 'foot': fx.decal(2, ev.x, ev.y, ev.a, 1, '#7a0d12', now, ev.f !== undefined ? 0.25 + 0.55 * ev.f : 0.8); break; // tracked prints fade as the soles dry
    case 'garagedoor': S.garageOpen[ev.home] = performance.now() + 2600; break;
    case 'baydoor': S.bayOpen[ev.i] = ev.open; sfx('door', 0.8); break;
    case 'gate': setGate(ev.i, ev.open); break;
    case 'club': (S.clubLive ||= {})[ev.i] = !!ev.on; break;
    case 'forage': if (ev.up) S.forageGone.delete(ev.i); else S.forageGone.add(ev.i); break;
    case 'xing': S.xing[ev.i] = { d: ev.d, b: ev.b }; break;
    case 'tt': S.tt = { l: ev.l, at: performance.now() / 1000 }; break; // station clocks
    case 'bt': S.bt = { l: ev.l, c: ev.c, at: performance.now() / 1000 }; break; // the bus shelters' boards
    case 'gatebreak': fx.sparks(ev.x, ev.y, 6); for (let k = 0; k < 6; k++) fx.spawn(4, ev.x, ev.y, Math.cos(ev.a + (Math.random() - 0.5)) * 160, Math.sin(ev.a + (Math.random() - 0.5)) * 160, 0.5, 3, k % 2 ? '#f4f4f4' : '#c8262b'); sfx('crash', distVol(ev.x, ev.y) * 0.6); break;
    case 'trainhorn': { const d = Math.hypot(ev.x - S.cam.x, ev.y - S.cam.y); sfx(ev.s === 2 ? 'trainhorn' : 'trainhornshort', Math.max(0, 1 - d / 2400)); break; }
    case 'kick': sfx('thud', distVol(ev.x, ev.y) * 0.6); break;
    case 'toss': sfx('swing', distVol(ev.x, ev.y) * 0.7); break;   // (a grenade thrown: server grenades.js)
    case 'thwock': sfx('thwack', distVol(ev.x, ev.y) * 0.6); break;   // (tennis: the racket on the ball - server tennis.js)
    case 'bounce': sfx('thud', distVol(ev.x, ev.y) * 0.25); break;
    case 'swish': { const e = S.ents.get(ev.id); if (e) { e.swingAt = S.loopClock; e.swingSide = (e.swingSide || 0) ^ 1; } sfx('swing', distVol(e ? e.rx : 0, e ? e.ry : 0) * 0.5); break; }
    case 'flame': {   // the flamethrower's jet (server combat.js flame): a cone of fire out of the nozzle, the roar
      const sh = ev.id ? S.ents.get(ev.id) : null, x0 = sh && sh.rx !== undefined ? sh.rx : ev.x, y0 = sh && sh.ry !== undefined ? sh.ry : ev.y;
      const FR = WEAPONS.flamer.range;   // (the jet reaches as far as it burns: items.js flamer range)
      for (let k = 0; k < 9; k++) { const aa = ev.a + (Math.random() - 0.5) * 0.5, sp = 380 + Math.random() * 160, d = 14; fx.spawn(3, x0 + Math.cos(ev.a) * d, y0 + Math.sin(ev.a) * d, Math.cos(aa) * sp, Math.sin(aa) * sp, (FR / sp) * (0.75 + Math.random() * 0.3), 3 + Math.random() * 4, Math.random() < 0.5 ? '#ff9a1a' : '#ffd23a', 18); }
      if (sh) S.flashes.push({ x: x0 + Math.cos(ev.a) * 30, y: y0 + Math.sin(ev.a) * 30, t: 0.1, a: ev.a, r: FR, id: ev.id, off: 30 });
      sfx('burner', distVol(ev.x, ev.y) * 0.5);
      break;
    }
    case 'clink': sfx('thud', distVol(ev.x, ev.y) * 0.3); break;   // (...bouncing)
    case 'golfhit': sfx(ev.k ? 'golfhit' : 'putt', distVol(ev.x, ev.y)); break;   // (golf: server/systems/golf.js)
    case 'golfcup': sfx('golfcup', distVol(ev.x, ev.y)); break;
    case 'golfsplash': sfx('splash', distVol(ev.x, ev.y)); break;
    case 'hoop': sfx(ev.in ? (ev.sw ? 'swish' : 'hoopin') : 'clank', distVol(ev.x, ev.y)); break;   // (shooting hoops: server/systems/hoops.js)
    case 'bowl': case 'bowlset': case 'bowlx': case 'bowlroll': if (S.bowlView) S.bowlView.event(ev); break;
    case 'cfl': case 'cdl': casinoEv(ev); break;   // (a casino's floor, a bar's card table: what's dealt - server/systems/casinofloor.js; drawn by client/casinoview.js)
    case 'ptab': case 'pshot': poolEv(ev); break;   // (a pool table near: its balls, a shot - server/systems/pooltables.js; drawn by client/poolview.js)   // (Pinwheel Lanes: server/systems/bowling.js; drawn by client/bowling.js)
    case 'ride': rideOn(ev); if (ev.k === 'balloon') { const L = balloonSite(S.map); if (L) sfx('burner', distVol(L.launch.x, L.launch.y)); } break;   // a ride under way: the wheel's cab you're in, a balloon going up
    case 'rideend': if (S.rides) S.rides.delete(ev.id); break;
    case 'bells': { const d = Math.hypot(ev.x - S.cam.x, ev.y - S.cam.y), v = Math.max(0, 1 - d / 2600); for (let k = 0; k < (ev.n || 3); k++) setTimeout(() => sfx('churchbell', v * (k % 2 ? 0.85 : 1)), k * 1150); break; }   // (the mission's bells carry a long way)
    case 'alarm': sfx('alert', distVol(ev.x, ev.y)); S.alarms = (S.alarms || []).concat([{ x: ev.x, y: ev.y, until: performance.now() + 20000 }]); break;
    case 'goal': sfx('cash', 1); S.cam.shake = Math.max(S.cam.shake, 3); break;
    case 'teams': { S.venueTeams ??= {}; S.venueTeams[ev.v] = ev.t; S.pedTeam = new Map(); for (const t of Object.values(S.venueTeams)) t.forEach((ids, k) => { for (const id of ids) S.pedTeam.set(id, k); }); break; }
    case 'raceGo': S.fx.ring(ev.x, ev.y, 60, 'rgba(255,220,80,'); sfx('cash', 1); break;
    case 'checkpoint': S.fx.ring(ev.x, ev.y, 40, 'rgba(120,255,160,'); sfx('cash', 0.6); break;
    case 'barrier': { // a highway barrier smashed through: the stretch opens up (the deck rebaked without it: art2
      // barrierChanged) and its concrete goes flying out over the edge and down into the street below
      for (const k of ev.k) S.map.levels.broken.set(k, true);
      if (S.art2) S.art2.barrierChanged(ev.k, true);
      fx.sparks(ev.x, ev.y, 14);
      for (let k = 0; k < 28; k++) {
        const a = ev.a + (Math.random() - 0.5) * 1.9, sp = 120 + Math.random() * 360;
        const o = fx.spawn(9, ev.x + Math.cos(ev.a + 1.57) * (Math.random() - 0.5) * 70, ev.y + Math.sin(ev.a + 1.57) * (Math.random() - 0.5) * 70, Math.cos(a) * sp, Math.sin(a) * sp, 1.4 + Math.random() * 0.6, 3 + Math.random() * 3, k % 4 ? '#b4b0a6' : '#7d7a72', 0, 60 + Math.random() * 220);
        o.z = 285;   // (from up on the deck: art2 draws v1 heights at 0.3 - DECK_LIFT 88 px)
      }
      for (let k = 0; k < 6; k++) fx.smoke(ev.x + (Math.random() - 0.5) * 40, ev.y + (Math.random() - 0.5) * 40, false);
      sfx('crash', distVol(ev.x, ev.y)); sfx('glass', distVol(ev.x, ev.y) * 0.5); S.cam.shake = Math.max(S.cam.shake, 9 * distVol(ev.x, ev.y));
      break;
    }
    case 'barrierfix': for (const k of ev.k) S.map.levels.broken.delete(k); if (S.art2) S.art2.barrierChanged(ev.k, false); break;
    case 'glight': setGlight(ev); break;
    case 'treefall': { setFelled(ev.i, ev.q, true); const p = S.map.props[ev.i]; if (S.carry && p) S.carry.fall(ev.x, ev.y, ev.q / 64 * 6.2832, ev.s, p.t.startsWith('palm'), ev.i); break; }
    case 'treecrash': { const p = S.map.props[ev.i]; if (S.carry && p && p.broken) S.carry.crash(ev.x, ev.y, p.broken.a, ev.s); break; }
    case 'treeup': setFelled(ev.i, 0, false); break;
    case 'logcut': if (S.carry) S.carry.cut(ev); break;
    case 'propbreak': S.confirmedBreaks.add(ev.i); S.predBreaks.delete(ev.i); setPropBroken(ev.i, ev.a, true); break;
    case 'fire': setFire(ev.i, ev.lit, true); break;
    case 'propfix': {
      const p = S.map.props[ev.i];
      S.confirmedBreaks.delete(ev.i); S.predBreaks.delete(ev.i);
      if (p) { delete p.broken; if (S.map.downFences) S.map.downFences.delete(ev.i); const se = S.map.propSolid.get(ev.i); if (se) se.off = false; S.ground.invalidateAt(p.x, p.y); if (S.art2) S.art2.propChanged(ev.i); }
      break;
    }
    case 'geyser': { const g = S.geysers.find((q) => Math.hypot(q.x - ev.x, q.y - ev.y) < 4); if (g) delete g.seq; else S.geysers.push({ x: ev.x, y: ev.y, until: performance.now() + ev.d * 1000 }); fx.splash(ev.x, ev.y, 14); break; }
    case 'splash': fx.splash(ev.x, ev.y, ev.n || 10); sfx('splash', distVol(ev.x, ev.y)); break;
    case 'sinkboom': fx.splash(ev.x, ev.y, 44); fx.ring(ev.x, ev.y, 60, 'rgba(220,240,255,', 1.2); fx.ring(ev.x, ev.y, 36, 'rgba(255,190,90,', 0.5); for (let i = 0; i < 14; i++) fx.smoke(ev.x + (Math.random() - 0.5) * 50, ev.y + (Math.random() - 0.5) * 50, false); sfx('explode', distVol(ev.x, ev.y) * 0.45); S.cam.shake = Math.max(S.cam.shake, 6 * distVol(ev.x, ev.y)); break;
    case 'thud': sfx('thud', distVol(ev.x, ev.y)); break;
    case 'skbank': case 'skbail': if (S.skate) S.skate.onEvent(ev, fx); break;   // (a skate combo banked, or lost: client/skate.js)
    case 'ollie': { const e = S.ents.get(ev.id); if (e) { e._oa = now; e._od = ev.d || 0.55; e._oh = ev.h ?? 15; e._oh0 = ev.h0 || 0; } break; }   // (an air on a board: how long, how high - server skate.js)
    case 'bail': break;   // thrown off a skateboard: the board itself skids off on the server (skate.js slide) - no stand-in here (the owner, 11-17)
    case 'door': sfx('door', distVol(ev.x, ev.y)); break;
    case 'deposit': fx.ring(ev.x, ev.y - 20, 26, 'rgba(61,220,132,'); sfx('cash', distVol(ev.x, ev.y)); fx.floatText(ev.x, ev.y - 40, `Banked $${ev.n}`, '#3ddc84'); break;
    case 'loot': case 'cash': fx.ring(ev.x, ev.y, 20, 'rgba(120,255,160,'); sfx('cash', distVol(ev.x, ev.y)); if (ev.n) fx.floatText(ev.x, ev.y - 18, `+$${ev.n}`, '#7fe07f'); break;
    case 'pflash': S.flashes.push({ x: ev.x + Math.cos(ev.a || 0) * 8, y: ev.y + Math.sin(ev.a || 0) * 8 - 4, t: 0.09, r: 80, kind: 'photo' }); sfx('shutter', distVol(ev.x, ev.y) * 0.6); break;   // (someone taking photos with their phone: server npc.js spectacle)
    case 'camera': S.camAlert.set(ev.id, performance.now() + 2500); sfx('camera', distVol(S.map.cameras[ev.id].x, S.map.cameras[ev.id].y)); break;
    case 'revive': fx.ring(ev.x, ev.y, 30, 'rgba(120,255,160,', 3); fx.floatText(ev.x, ev.y - 20, '+', '#3ddc84'); break;
    case 'poof': case 'fade':
      if (ev.k === 'plasma') {   // the hooded stranger, gone in a flash of blue light (server wanderer.js)
        fx.ring(ev.x, ev.y, 44, 'rgba(120,180,255,', 0.6); fx.ring(ev.x, ev.y, 20, 'rgba(230,245,255,', 0.3); fx.sparks(ev.x, ev.y, 12);
        S.flashes.push({ x: ev.x, y: ev.y, t: 0.35, r: 260, kind: 'plasma' });
        sfx('hum', distVol(ev.x, ev.y) * 1.5); sfx('zing', distVol(ev.x, ev.y));
      } else if (ev.x !== undefined) fx.ring(ev.x, ev.y, 24, 'rgba(255,255,255,');
      break;
    case 'scream': fx.floatText(ev.x, ev.y - 18, 'AAAAH!', '#fff'); break;
    case 'ctip': fx.floatText(ev.x, ev.y - 34, String(ev.n || ''), '#ffd21f'); break;   // (Crazy Taxi's tips and calls: server crazytaxi.js)
    case 'cartcrash': for (let k = 0; k < 5 + (ev.n | 0) * 4; k++) { const a = Math.random() * 6.283, sp = 50 + Math.random() * 110; fx.spawn(4, ev.x, ev.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.7 + Math.random() * 0.5, 3 + Math.random() * 2, GROCERY[k % 6], 0, 120 + Math.random() * 120); } fx.litter(ev.x, ev.y, 7, GROCERY, 34, S.loopClock); break;   // (a cart's crash: the shopping flies - CC01)
    case 'shw': fx.splash(ev.x, ev.y + 8, 12); break;   // (an outdoor shower turned on: server/systems/showers.js)
    case 'douse': fx.splash(ev.x, ev.y, 14); for (let k = 0; k < 9; k++) fx.spawn(2, ev.x + (Math.random() - 0.5) * 18, ev.y - 4, (Math.random() - 0.5) * 30, -20 - Math.random() * 20, 1.2 + Math.random(), 6 + Math.random() * 5, 'rgba(232,238,244,', 14); break;   // (into the water on fire: a burst of steam - burning.js)
    case 'say': if (DIR && DIR.noSay()) break; fx.say(ev.id, ev.x, ev.y, ev.text); if (!ev.q) sfx('alert', distVol(ev.x, ev.y) * 0.5); break;   // (the camera's Speech bubbles off: none - client/director.js)
    case 'yelp': fx.floatText(ev.x, ev.y - 18, 'WHOA!', '#ffd36b'); break;
    case 'thanks': fx.floatText(ev.x, ev.y - 18, 'Thank you!', '#3ddc84'); break;
    case 'cast': case 'nibble': case 'bite': case 'hook': case 'flost': case 'catch': fishGo(ev); break;   // (fishing: client/fishing.js)
    case 'heal': fx.ring(ev.x, ev.y, 26, 'rgba(120,255,160,'); break;
    // the hunt (combat.js arrows, wildlife.js): a bow loosed, an arrow striking home or into the ground, an animal's
    // roar as it charges, its swipe landing, birds bursting up
    case 'loose': sfx('twang', distVol(ev.x, ev.y)); break;
    case 'arrowhit': sfx('thwack', distVol(ev.x, ev.y)); if (ev.f) for (let k = 0; k < 6; k++) fx.fire(ev.x, ev.y); break;
    case 'arrowstick': sfx('thwack', distVol(ev.x, ev.y) * 0.5); if (ev.wall) fx.sparks(ev.x, ev.y, 2); if (ev.f) for (let k = 0; k < 6; k++) fx.fire(ev.x, ev.y); break;
    case 'roar': sfx(ev.k === 'cougar' || ev.k === 'bobcat' ? 'screech' : ev.k === 'goose' ? 'honk' : 'growl', distVol(ev.x, ev.y)); if (distVol(ev.x, ev.y) > 0.75 && (ev.k === 'grizzly' || ev.k === 'moose')) S.cam.shake = Math.max(S.cam.shake, 3); break;
    case 'maul': { const t = S.ents.get(ev.t); if (t) { t.hitAt = S.loopClock; t.hitA = ev.a; t.barUntil = S.loopClock + 4; } sfx('hit', distVol(ev.x, ev.y) * 1.4); if (ev.t === S.myPedId) S.cam.shake = Math.max(S.cam.shake, 8); break; }
    case 'hose': (S.hoses ||= new Map()).set(ev.id, { ...ev, at: performance.now() }); fireJob(); break;   // a firefighter's hose (H68)
    case 'flush': sfx('flutter', distVol(ev.x, ev.y)); fx.flutter(ev.x, ev.y, 5, ['#8a6a4a', '#c8b48a', '#4a3a2a'], Math.random, 70, 70); break;
    default: break;
  }
}

// ---------------------------------------------------------------------------
// World setup / UI wiring
// This page is an older build than the server's (it was updated while you played). Reload into the
// new one. GitHub Pages can lag the game server by a minute or two: if the reload still brings the
// old build, say so and try again shortly instead of reloading in a loop.
function outdatedBuild(sig) {
  titleWhy('build');
  // say so on the title screen too (it used to sit on "Connecting..." while the versions differed)
  $('t-status').textContent = 'The server and this page are on different versions (an update is rolling out) - retrying shortly...';
  $('play').disabled = true;
  let tried = null;
  try { tried = sessionStorage.getItem('cla.reloadFor'); } catch { tried = null; }
  try { localStorage.removeItem('cla.build'); } catch { /* storage blocked */ }
  if (tried !== sig) {
    try { sessionStorage.setItem('cla.reloadFor', sig); } catch { /* storage blocked */ }
    if (S.hud) S.hud.toast('The game was just updated - loading the new version...', 'info');
    setTimeout(() => location.reload(), 600);
    return;
  }
  if (S.hud) S.hud.toast('A new version is still rolling out - retrying in 30 seconds...', 'warn');
  try { sessionStorage.removeItem('cla.reloadFor'); } catch { /* storage blocked */ }
  setTimeout(() => { try { sessionStorage.setItem('cla.reloadFor', sig); } catch { /* blocked */ } location.reload(); }, 30000);
}

// ---- the city from client/worldgen.js ------------------------------------------------------------------------
// boot.js starts building the city in a worker while the page loads (or reads back the copy this browser kept: client/
// worldcache.js). When the server's welcome comes first, it and every message after it wait here (holding) and run in
// order once the city is in. A different seed, or no worker, and the page builds the city itself, as before.
function holdForCity(m) {
  const job = window.CLA_WORLD, seed = m.seed >>> 0;
  if (!job || job.taken || job.failed || job.map || job.seed !== seed || (S.map && S.map.seed === seed)) return false;
  if (!S.hold || S.holdWs !== S.ws) { S.hold = []; S.holdWs = S.ws; }
  S.hold.push(m);
  $('t-status').textContent = 'Building the city...';
  $('play').disabled = true;
  if (!job.waiting) {
    job.waiting = true;
    job.promise.then((b) => { job.map = cityFromData(b.city); b.city = null; }, (e) => { console.warn('[city] the worker could not build it - building it here', e); job.failed = true; })
      .then(() => { if (S.practice) return; if (job.failed && m.world === 'v3') $('t-status').textContent = 'The World v3 city could not be downloaded from the game server - reload to try again.'; else releaseHeld(); });   // (the server runs World v3's city: never built here - the page would build today's)
  }
  return true;
}
// The world the server runs - welcome.world 'v3' when it runs World v3 (CLA_WORLD=v3: server/world3.js, never live) -
// isn't the one boot.js asked the city worker for (it reads 'cla.world' back): remember it and load the page again.
function worldChanged(m) {
  if (/[?&]world=v3\b/.test(location.search)) return false;   // (?world=v3: asked for from the start - a playtest, no reload)
  const want = m.world === 'v3' ? 'v3' : 'today';
  // what boot.js built: told before ('cla.world'), or version.json's live world (BOOT.v3)
  const boot = window.CLA_BOOT;
  let asked;
  try { asked = boot && 'v3' in boot ? (boot.v3 ? 'v3' : 'today') : localStorage.getItem('cla.world') === 'v3' ? 'v3' : 'today'; } catch { asked = 'today'; }
  try { if (localStorage.getItem('cla.world') !== want) localStorage.setItem('cla.world', want); } catch {
    // (no storage - a private window, storage blocked: the address says it instead)
    if (want === asked) return false;
    if (want !== 'v3') return false;
    location.search = (location.search ? location.search + '&' : '?') + 'world=v3';
    return true;
  }
  if (want === asked) return false;
  location.reload();
  return true;
}
// Offline practice's city (client/practice-worker.js): today's world, built by the practice worker and handed over with
// its first message (WorkerSocket). The page plays that one unless it has that very city already (today's, from the
// server or this browser: the same signature) - never World v3's window round the player, which has the same seed but
// is another world. Its welcome isn't the server's, so worldChanged doesn't hear of it: until 2026-10-18 it did, noted
// 'today', and loaded the page again - practice never got into the city once World v3 was live.
function practiceWorld(m) {
  const data = S.ws && S.ws.city;
  if (!data) return;   // (taken: a welcome again)
  S.ws.city = null;
  if (S.map && !S.win && S.map.seed === (m.seed >>> 0) && mapSignature(S.map) === m.sig) return;
  S.win = null;   // (the window isn't moved in practice: startPractice stopped the city worker)
  setupWorld(m.seed, false, cityFromData(data));
}
// the city from the worker is in, for this seed
function cityIn(seed) { const job = window.CLA_WORLD; return !!(job && job.map && job.seed === (seed >>> 0)); }
// The generator (shared/map.js, with the concept picture and the nature sites) isn't in the page's code: it loads only
// when the page must build the city itself (?cityonpage, no worker, the worker failing, a kept or downloaded city that
// isn't the server's). The welcome and what follows wait for it, as for the worker's city (releaseHeld).
let GEN = null, genP = null;   // (GEN: the module; false: it didn't load)
function loadGenerator() {
  return (genP ||= import('../shared/map.js').then((g) => { GEN = g; return g; }, (e) => { GEN = false; console.warn('[city] the city generator did not load', e); return null; }));
}
function holdForGenerator(m) {
  if (GEN !== null) return false;
  if (!S.hold || S.holdWs !== S.ws) { S.hold = []; S.holdWs = S.ws; }
  S.hold.push(m);
  $('t-status').textContent = 'Building the city...';
  $('play').disabled = true;
  loadGenerator().then(releaseHeld);
  return true;
}
// Where the server started the character (server/session.js spawnat): the city worker still choosing its first window of
// World v3 takes it (client/worldgen.js fetchWindow's where) - a first visit, or a fresh start after an update
function spawnAt(d) {
  let m = null; try { m = d && JSON.parse(d); } catch { m = null; }
  const job = window.CLA_WORLD, ok = !!m && Number.isFinite(m.x) && Number.isFinite(m.y);
  if (!job || !job.worker || job.map || job.taken || job.failed || (!ok && job.told)) return;
  job.told = true;
  try { job.worker.postMessage({ where0: ok ? [Math.floor(m.x / TILE), Math.floor(m.y / TILE)] : null }); } catch { /* gone */ }
}
function holding(ws, d) {
  if (!S.hold || S.holdWs !== ws) return false;
  S.hold.push(d);
  return true;
}
function releaseHeld() {
  const q = S.hold, ws = S.holdWs;
  S.hold = null; S.holdWs = null;
  if (!q || ws !== S.ws) return;   // (the connection was lost meanwhile: the next welcome takes the city)
  for (const d of q) {
    if (typeof d === 'string') { let m; try { m = JSON.parse(d); } catch { continue; } onText(m); }
    else if (d instanceof ArrayBuffer) onBinary(d);
    else onText(d);
  }
}
function forgetCity() { import('./worldcache.js').then((c) => c.dropWorld()).catch(() => {}); }

function setupWorld(seed, here = false, given = null) {
  let t = performance.now();
  const job = window.CLA_WORLD;
  if (given) { S.map = given; S.mapFrom = 'practice'; loadSpan('city', S.ws.cityMs || 0); }   // (offline practice's: practiceWorld)
  else if (!here && job && job.map && job.seed === (seed >>> 0)) {
    // built (or read back from this browser's copy) by client/worldgen.js while the page loaded
    S.map = job.map; job.map = null; job.taken = true; S.mapFrom = job.from;
    if ((S.mapFrom === 'cache' || S.mapFrom === 'served') && !job.win) { delete S.map._sig; mapSignature(S.map); }   // (its fingerprint worked out from what was read or downloaded: server/worldcdn.js)
    loadSpan('city', job.ms);
  } else {
    if (!GEN) throw new Error('the city generator did not load');   // (loaded first: holdForGenerator)
    S.map = GEN.generateCity(seed); S.mapFrom = 'page';
    loadSpan('city', performance.now() - t);
  }
  loadMark('city'); LOAD.city = S.mapFrom; t = performance.now();
  S.flora = new Flora(S.map); S.flora.configure(gfx); if (atlas.ready) S.flora.registerAtlas(atlas); // procedural vegetation (render/flora): before the ground is baked
  S.ground = new GroundCache(S.map, LOW_MEM ? 12 : 24); // (consoles give the browser little graphics memory)
  S.wx = new Weather(S.map);
  S.poleAt = null;
  S.wx.onThunder = (d, k) => sfx('thunder', thunderVol(d, k), { d, k });   // (d m off, k how strong: render/lightning.js)
  S.light ||= new Lighting();
  S._hw = null;
  S.buildings = new BuildingLayer(S.map, S.ground);
  S.spec = newSpectator(S.map);   // (the free camera: made the first time it's used - client/spectator.js loads then)
  S.hud = new HUD(S.map, (poi, opt) => { if (opt.startsWith('ad:')) watchAd(opt.slice(3)); else send({ t: 'menu', poi, opt }); }, (m) => { if (m && m.ask) send({ t: 'menu', poi: m.poi, opt: 'close' }); });   // (a question closed unanswered - the first-time experience's: server/systems/ftue.js)
  S.hud.setInfoCtx({ pos: selfPos, self: () => worldToScreen(selfPos()), pid: () => S.pid }); S.hud.openLog = () => openHub('phone', 'log'); S.hud.openJob = () => { if (S.playing) openHub('phone', S.me && S.me.job && S.me.job.ms ? 'missions' : 'jobs'); };   // (client/hudinfo.js; a note cut short: the Log; the job card tapped: the phone's Jobs, the job you're on at the top with Quit job)
  S.hud.onRespawn = (choice) => send({ t: 'respawn', choice });
  S.router = createRouter(S.map);   // the GPS route to your waypoint (client/route.js)
  import('../shared/fences.js').then((F) => { S.fence = F; setFences(F.FENCES); }).catch(() => {});   // (the fences: held off them, the hop - predicted like the server)
  S.hud.onDown = (a) => downAct(a);
  loadSpan('setup', performance.now() - t);
  startArt2(S.map);
  if (!here && job && job.win && S.mapFrom === 'served') keepWindow(job);   // (World v3's window: it moves with the player)
}

// ---- World v3's window (docs/WORLD-V3.md 8.12) -----------------------------------------------------------------
// The page holds the 3 x 3 regions round the player, not the whole world: the city worker (client/worldgen.js,
// client/worldwindow.js) is told where the player is a few times a second, fetches the regions coming in as they near
// a region's border and hands over the next window once they're past it; the page swaps it in here. What the page
// changed on the window's items (broken props, lit fires, open gates, smashed barriers) goes over to the new one.
function keepWindow(job) {
  S.win = job.win;
  console.info(`[world] the window ${job.win.keys.join(' ')}: ${job.win.kept || 0} files from this browser, ${job.win.fetched || 0} downloaded`);
  job.onWindow = (m) => {
    if (m.windowError) { console.warn('[world] the next window:', m.windowError); if (S.hud && S.winErr !== m.windowError) { S.winErr = m.windowError; S.hud.toast('The world around you didn\'t load (trying again): ' + m.windowError, 'warn'); } return; }
    if (!S.map || !m.data || (m.data.seed >>> 0) !== S.map.seed) return;
    // (the fields every window has the same come from the window before: client/worldgen.js, client/worldwindow.js windowSteady)
    if (m.data.steady) {
      const st = m.data.steady;
      delete m.data.steady;
      if (st.some((k) => !(k in S.map))) { console.warn('[world] the window came without fields this page has not got: asked for in full'); try { job.worker.postMessage({ full: 1 }); } catch { /* gone */ } return; }
      for (const k of st) m.data[k] = k === 'terrainCls' ? { ...S.map[k] } : S.map[k];   // (its lookup is made afresh for this window - mapcore.js: handed over, it read the first window's tiles, and kept that window for good; 12-30)
    }
    const t = performance.now(), parts = {};
    swapWorld(cityFromData(m.data), m.wid || 0, parts);
    S.win = m.win;
    const ws = S.winStat || (S.winStat = { n: 0, ms: 0 }); ws.n++; ws.ms = performance.now() - t; ws.parts = parts;   // (the perf readout: client/perfhud.js)
    console.info(`[world] the window moved to ${m.win.rect.join(', ')} (${m.win.keys.join(' ')}): assembled in ${m.ms.toFixed(0)} ms, swapped in ${(performance.now() - t).toFixed(0)} ms (${Object.entries(parts).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')})`);
  };
  let saved = 0;
  clearInterval(S.winTimer);
  S.winTimer = setInterval(() => {
    if (!S.welcomed || !S.map || !S.win) return;
    const me = selfPos(), eye = (DIR && DIR.eye()) || (S.watch ? { x: S.cam.x, y: S.cam.y } : null) || me;   // (the cinematic mode's camera off you, or an admin watching someone: the window goes with it)
    if (!me || !Number.isFinite(me.x)) return;
    const at = [Math.floor(me.x / TILE), Math.floor(me.y / TILE)];
    try { job.worker.postMessage({ where: [Math.floor(eye.x / TILE), Math.floor(eye.y / TILE)] }); } catch { /* gone */ }
    if (performance.now() - saved > 5000) { saved = performance.now(); try { localStorage.setItem('cla.at3', JSON.stringify(at)); } catch { /* blocked */ } }
  }, 300);
}
// the index the city worker read (kept in this browser or downloaded) is another world's than the server's: the kept
// files go; a newer build reloads into it, the same build reloads once (then plays on and tells the server)
function windowNotServers(m) {
  console.warn('[world] the world\'s files are not the server\'s world:', S.win.sig, 'vs', m.sig);
  const drop = import('./regionstore.js').then((r) => r.dropRegions()).catch(() => {});
  try { sessionStorage.setItem('cla.fresh3', '1'); } catch { /* blocked */ }   // (the next load: nothing kept or cached - boot.js)
  if (!(m.build && String(m.build) === myBuild().v)) { if (S.updating) $('play').disabled = true; else outdatedBuild(m.sig); return true; }
  let tried = null;
  try { tried = sessionStorage.getItem('cla.reload3'); sessionStorage.setItem('cla.reload3', m.sig); } catch { /* blocked */ }
  if (tried !== m.sig) { titleWhy('worldsig'); drop.then(() => location.reload()); return true; }
  send({ t: 'diag', what: `world v3 index signature ${S.win.sig} vs server ${m.sig}` });
  return false;
}
function swapWorld(m, wid = 0, T = {}) {   // (wid: the bake workers have this window from the city worker already - pool.js linkWindows; T: ms by step)
  let t = performance.now();
  S.swapAt = t;   // (the frames round a swap say nothing of the picture's cost: govern)
  const mk = (k) => { const n = performance.now(); T[k] = n - t; t = n; };
  const old = S.map;
  old.props.forEach((p, i) => { const q = m.props[i]; if (!q) return; if (p.broken) q.broken = p.broken; if (p.lit0 !== undefined) { q.lit0 = p.lit0; q.lit = p.lit; } });
  for (const [k, se] of old.propSolid) { const e = m.propSolid.get(k); if (e && se.off) e.off = true; }
  if (old.levels && m.levels && old.levels.broken) m.levels.broken = old.levels.broken;
  (old.gates || []).forEach((gt, i) => { const g2 = m.gates && m.gates[i]; if (g2) gt.props.forEach((pr, j) => { if (pr && g2.props[j]) g2.props[j].off = pr.off; }); });
  S.map = m; mk('carry');
  S.flora = new Flora(m); S.flora.configure(gfx); if (atlas.ready) S.flora.registerAtlas(atlas); mk('flora');
  S.ground = new GroundCache(m, LOW_MEM ? 12 : 24); mk('ground');
  S.wx.map = m; S.wx.sites.clear(); S.wx.vents.clear();
  S.poleAt = null; S._hw = null;
  S.buildings = new BuildingLayer(m, S.ground); mk('buildings');
  if (!(S.spec && S.spec.on)) S.spec = newSpectator(m);
  S.hud.setMap(m); mk('hud');
  S.router = createRouter(m); mk('router');
  if (S.art2 && S.art2.setMap) S.art2.setMap(m, wid); else startArt2(m);
  mk('art');
  for (const i of S.confirmedBreaks) setPropBroken(i, 0, false);   // (the server's broken props the old window didn't hold)
  mk('breaks');
}

// ---- the classic (v1) art ------------------------------------------------------------------------------
// The sprite atlas, the hand-drawn prop sheets and the body sheets: ~250 MB of pictures once decoded. The
// new renderer draws none of it, so it loads only when something still needs it - the classic renderer
// (no WebGL2, ?art=1, or the graphics lost for good), the subway tunnel, the city tour, the spectator map.
function ensureV1Art() {
  if (v1ArtP) return v1ArtP;
  loadBodies('assets/');
  v1ArtP = loadAtlas('assets/', gfx.lighting >= 2).then(() => {
    if (!atlas.ready || !atlas.frames) return;
    registerNewProps(); registerCountryProps();
    if (S.flora) S.flora.registerAtlas(atlas);
    if (S.ground) S.ground.clear(); // (chunks drawn before the art arrived are drawn again with it)
  }).catch((e) => console.warn('[v1 art]', e));
  return v1ArtP;
}
// The classic renderer draws the frame only with ?art=1, or while you ride the subway (the tunnel view
// is still classic art). While the new renderer starts (or restarts) the world stays dark instead.
// The tunnel view needs only the people's body sheets (the dark, the walls, the lamps and the cars are drawn by hand): not
// the ~250 MB sprite atlas, which on a phone stalled the page for seconds as the main line went under a town (the owner,
// 2026-10-15). Meanwhile the new renderer keeps fetching and baking the way ahead (S.art2.stream), so the town is there
// when the train comes up.
function v1Draws(F) {
  const on = !ART2_WANTED || !!F.sub;
  if (on) { if (ART2_WANTED) loadBodies('assets/'); else ensureV1Art(); }
  if (F.sub && S.art2 && S.art2.ready && S.art2.stream) S.art2.stream(F);
  return on;
}

// ---- the art v2 world renderer (client/art2/game/host.js) --------------------------------------------
// Loaded only when wanted and built per city. Until it is ready, while riding the subway (the tunnel
// view) and for good if it fails, the v1 renderer draws the frame (the overlay canvas takes a whole v1
// frame just as well).
const worldCv = $('world');
let world2Shown = false;
// The art from the server (server/artcdn.js): the game server bakes the world's chunks and the bake workers download them
// (worker.js) - online only (the offline practice has no server), and not with ?artcdn=0
function artCdnBase() {
  if (S.practice || /[?&]artcdn=0\b/.test(location.search)) return null;
  try { const u = new URL(serverUrl()); return `${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}/art/`; } catch { return null; }
}
function showWorld2(on) { if (on === world2Shown || !worldCv) return; world2Shown = on; worldCv.classList.toggle('hidden', !on); }
// (under the city: the new renderer draws the subway's tunnel too once its code is in - art2/game/tunnel.js - the classic
// tunnel view till then)
function art2Draws(F) { const on = !!(S.art2 && S.art2.ready && (!F.sub || (S.art2.tunnelReady && S.art2.tunnelReady()))); showWorld2(on); return on; }
async function startArt2(map) {
  if (!ART2_WANTED || !worldCv) return;
  if (S.art2) { S.art2.dispose(); S.art2 = null; showWorld2(false); }
  const token = (S.art2Token = (S.art2Token || 0) + 1);
  let mod;
  try { mod = await import('./art2/game/host.js'); } catch (e) { art2Failed('the renderer could not load: ' + ((e && e.message) || e)); return; }
  S.art2Off = null;
  if (token !== S.art2Token || S.map !== map) return; // a newer city arrived meanwhile
  // what the renderer borrows from here: how people look and pose, body heights, seats, the birds
  const api = { pedLook, pedPose, fishFrame, vehLift, selfPos, walkInAt, umbrellaSprite, birds, PED_BUILD_SCALE, CSCALE, SEAT_BIKE, RIDER_H, UMBRELLA_COLORS };
  let w = null;
  // (a city read back from this browser's copy is read by the bake workers themselves: no copy sent from here)
  const worldKey = S.mapFrom === 'cache' && window.CLA_WORLD ? window.CLA_WORLD.key : null;
  // (offline practice: no chunks kept or read back - its city is today's world, CLA_ART_KEY the online world's art: World v3's)
  try { w = await mod.World2.create({ S, map, canvas: worldCv, gfx, lowMem: LOW_MEM, halfLight: lightHalfDevice(), api, onFail: art2Failed, worldKey, cityWorker: () => (S.win && window.CLA_WORLD && window.CLA_WORLD.worker) || null, artKey: (!S.practice && window.CLA_ART_KEY) || null, artCdn: artCdnBase() }); } catch (e) { console.error('[art2]', e); w = null; }
  if (token !== S.art2Token || S.map !== map) { if (w) w.dispose(); return; }
  if (!w) { art2Failed(mod.World2.lastWhy || 'WebGL2 is not available'); return; }
  S.art2 = w; S.art2At = performance.now();
  loadMark('renderer');
  w.onLoad = (k, ms) => { loadMark(k); if (ms !== undefined) loadSpan(k, ms); };   // (workers, art, screen)
  for (const [k, ms] of w.loadQ || []) w.onLoad(k, ms);
  const el = $('art2-err'); if (el) el.classList.add('hidden');
  w.resize(W, H, DPR);
}
// Out past the map's edge (shared/border.js): a pulsing arrow at your feet pointing the shortest way back - amber
// while you're only warned, red once the sea is holding you back - and the banner over the screen.
const EDGE_I = { d: 0, nx: 0, ny: 0 };
function drawEdgeArrow(sp, e, now) {
  const a = Math.atan2(e.ny, e.nx), pulse = 0.5 + 0.5 * Math.sin(now * 6), r = 44 + pulse * 7, hold = e.d > EDGE_SLOW;
  g.save();
  g.translate(sp.x + e.nx * r, sp.y + e.ny * r - 8); g.rotate(a);
  g.globalAlpha = 0.7 + 0.3 * pulse;
  g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.65)'; g.fillStyle = hold ? '#ff5a4a' : '#ffd36b';
  for (const off of [0, -13]) {
    g.beginPath(); g.moveTo(16 + off, 0); g.lineTo(-6 + off, -13); g.lineTo(-1 + off, 0); g.lineTo(-6 + off, 13); g.closePath();
    g.stroke(); g.fill();
    g.globalAlpha *= 0.6;
  }
  g.restore();
}
let edgeWarnState = -1;
function edgeWarn(k) {
  if (k === edgeWarnState) return;
  edgeWarnState = k;
  const el = $('edgewarn');
  if (!el) return;
  el.classList.toggle('hidden', !k); el.classList.toggle('hold', k === 2);
  el.innerHTML = k === 2 ? 'TURN BACK<small>The open sea won\'t let you go any further</small>' : k === 1 ? 'LEAVING CITY WATERS<small>Turn back - follow the arrow</small>' : '';
  if (k) fitLine(el);   // (one line: client/hud.js)
}

// With the art v2 world the overlay canvas also carries what v1 draws as marks inside its world pass:
// tracers, rings and floating text, flying debris, price tags, team rings, the glow round valuable
// crates (world transform set).
function drawArt2Marks(F) {
  const fx = S.fx, now = F.now;
  g.save();
  g.lineWidth = 2;
  for (const t of fx.tracers) { g.strokeStyle = t.color + (1 - t.t / 0.08).toFixed(2) + ')'; g.beginPath(); g.moveTo(t.x1, t.y1); g.lineTo(t.x2, t.y2); g.stroke(); }
  for (const r of fx.rings) { const k = r.t / r.max; if (r.color === WATER_RING) { waterRing(g, r.x, r.y, r.r * (0.3 + k), 1 - k, (r.x | 0) ^ (r.y | 0)); continue; } g.strokeStyle = r.color + (1 - k).toFixed(2) + ')'; g.lineWidth = 3; g.beginPath(); g.arc(r.x, r.y, r.r * (0.3 + k), 0, 6.28); g.stroke(); }
  fx.drawArcs(g);   // (blade streaks)
  for (const c of fx.chunks) {
    if (!c.on || !c.img) continue;
    const fade = c.life > c.rest ? Math.max(0, 1 - (c.life - c.rest) / 1.5) : 1;
    g.globalAlpha = fade; g.save(); g.translate(c.x, c.y - c.z * 0.6); g.rotate(c.a); g.drawImage(c.img, c.sx, c.sy, c.sw, c.sh, -c.w / 2, -c.h / 2, c.w, c.h); g.restore();
  }
  g.globalAlpha = 1;
  fx.drawTexts(g);
  for (const v of F.vehs) if (v.d.fs) {
    const txt = `$${v.d.fs.toLocaleString()}`;
    g.font = '700 12px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center';
    const w = g.measureText(txt).width + 10;
    g.fillStyle = '#fff8d0'; g.fillRect(v.rx - w / 2, v.ry - 9, w, 18);
    g.strokeStyle = '#c8262b'; g.lineWidth = 2; g.strokeRect(v.rx - w / 2, v.ry - 9, w, 18);
    g.fillStyle = '#c8262b'; g.fillText(txt, v.rx, v.ry + 4);
  }
  // (a team's ring at each player's feet, a rare crate's ring: light studs on the ground - render/groundmarks.js)
  if (S.pedTeam && S.gm) for (const p of F.peds) { const team = S.pedTeam.get(p.id); if (team === undefined) continue; S.gm.studRing(g, p.rx, p.ry + 4, 14, 9, team === 0 ? '#ff3b3b' : '#3b8bff', now, STILL); }
  if (S.gm) for (const c of F.crates) if (c.d.t >= 3 && (c.flags & 3) === 0) S.gm.studRing(g, c.rx, c.ry, 19, 13, c.d.t === 4 ? '#ffd36b' : '#c07aff', now + c.id, null);
  g.restore();
}
// The new renderer couldn't start or stopped (no WebGL2, the graphics memory lost again and again, its
// workers failing). There is no classic renderer to fall back to any more: say why, and start it again (a
// few times, then a panel with the reason and a Try again button).
let art2Retries = 0;
function art2Failed(why) {
  console.warn('[art2] stopped:', why);
  if (S.art2) { try { S.art2.dispose(); } catch { /* already gone */ } S.art2 = null; }
  S.art2Off = why;
  showWorld2(false);
  if (S.art2At && performance.now() - S.art2At > 120000) art2Retries = 0; // (it had been running fine)
  if (art2Retries < 3) {
    art2Retries++;
    if (S.hud) S.hud.toast(`The graphics stopped (${why}) - restarting them...`, 'warn');
    setTimeout(() => { if (S.map && !S.art2) startArt2(S.map); }, 1500 * art2Retries);
    return;
  }
  let el = $('art2-err');
  if (!el) { el = document.createElement('div'); el.id = 'art2-err'; el.className = 'art2-err'; document.body.appendChild(el); }
  el.innerHTML = '<b>The graphics can\'t run here</b><p></p><button type="button">Try again</button>';
  el.querySelector('p').textContent = why;
  el.querySelector('button').onclick = () => { el.classList.add('hidden'); art2Retries = 0; if (S.map && !S.art2) startArt2(S.map); };
  el.classList.remove('hidden');
}

function startPlaying() {
  launchCall('play');
  initAudio();
  if (input.device === 'touch' && settings.autoFullscreen !== false) toggleFullscreen(true, true);
  // the first time in on this page: the title stays up until the art round you is ready (client/warmup.js, capped)
  if (!S.warmedIn && ART2_WANTED && !S.practice) {
    S.warmedIn = true; S.playing = false;
    const t = performance.now();
    holdForArt(S, $, () => { loadMark('warm'); loadSpan('warm', performance.now() - t); enterCity(); }, () => !!S.art2Off && !S.art2);
    return;
  }
  enterCity();
}
function enterCity() {
  if (!S.playing) launchCall('world');
  S.playing = true;
  send({ t: 'intro', a: 'here' });   // (in the world: the first-time experience starts now, not behind the title - server/systems/ftue.js)
  warmBag();
  // (the loading screen's one fade out at the end - client/warmup.js holdForArt: hidden once it's over)
  const tl = $('title');
  if (tl.classList.contains('t-out')) setTimeout(() => { tl.classList.add('hidden'); tl.classList.remove('t-out'); }, FADE_MS);
  else tl.classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (S.me) S.hud.setMe(S.me);
  if (S.looks && !S.looks.picked && topOverlay() !== 'creator') openCreator('start');
}

// Open the debug menu straight away, switching Dev Debug Mode on first if it's off (no password while the team
// and friends are testing; if the server asks for one after all, its prompt opens).
// Who sees the debug entry points (the HUD's button, Settings > Help's row, the ` key / pad): the owner and admins,
// anyone already in Dev Debug Mode (or on a private dev server), and everyone only while the server's open dev mode is
// on (CLA_DEV_OPEN, /launch.json devOpen) - other players never see them (pre-beta quick wins).
function debugOk() { return !!(S.dev || S.devMode || S.devOpen || S.role === 'owner' || S.role === 'admin'); }
function syncDebugUi() { document.body.classList.toggle('dbg-ok', debugOk()); }
function openDebug() {
  if (!debugOk()) return;
  if (S.dev || S.devMode) { if (topOverlay() !== 'dev') openOverlay('dev'); return; }
  if (!S.welcomed) return;
  S.openDevOnEnter = true;
  send({ t: 'devmode', pw: '' });
  setTimeout(() => { S.openDevOnEnter = false; }, 15000);   // (no password prompt - the owner, 11-14; refused, the server says so: devmode.js)
}
// the debug menu's sound line (client/audio.js soundStatus): on, off, loading, asleep or unavailable, and why
setInterval(() => { const el = document.getElementById('dev-sound'); if (el && el.offsetParent) el.textContent = soundStatus(); }, 1000);
// The debug menu: built by client/devmenu.js (with its sections, the give panels and the teleport map), loaded the
// first time it's on - the page itself only shows or hides its button.
let devMenu = null, devMenuP = null;
function setupDev() {
  syncDebugUi();
  const on = S.dev || S.devMode;
  if (!on) { $('dev').classList.add('hidden'); $('dev-btn').classList.add('hidden'); if (topOverlay() === 'dev') closeOverlay('dev'); return; }
  devMenuP ||= import('./devmenu.js').then((m) => { m.init({ S, $, send, closeOverlay, topOverlay, requestPlayers, enterSpectate, openCreator, freshPress, openMap }); devMenu = m; }).catch((e) => { devMenuP = null; console.warn('[dev]', e); });
  devMenuP.then(() => { if (devMenu && (S.dev || S.devMode)) devMenu.setupDev(); });
}
function renderDevPlayers() { if (devMenu) devMenu.renderDevPlayers(); }
// Players online (options menu). Devs get teleport / fetch / grant buttons on each row.
function renderPlayers() {
  const el = $('pl-list');
  if (!el) return;
  const ps = (S.plist && S.plist.l) || [];
  if (topOverlay() !== 'players') return;
  $('pl-sub').textContent = S.practice ? 'Offline practice - just you in this city.' : `${ps.length} in the city right now.`;
  el.innerHTML = '';
  for (const q of ps) {
    const row = document.createElement('div'); row.className = 'pl-row';
    row.innerHTML = `<span class="pl-ic">${q.me ? '★' : ROLE_ICON[q.r] || '•'}</span><span class="pl-nm">${esc(q.n)}${q.me ? ' (you)' : ''}${q.dm && !q.fo ? ' <i>dev</i>' : ''}<small>${q.fo ? '<b style="color:var(--gold)">♛ Founder</b> · ' : ''}${q.gu ? 'Guest · ' : ''}${esc(ROLE_NAME[q.r] || '')}${q.w ? ' ' + '★'.repeat(q.w) : ''}${q.d ? ' · ' + esc(q.d) : ''}${q.dead ? ' · down' : ''}</small></span>`;
    if (S.plist.dev && !q.me && q.id) for (const [c, label] of [['goto', 'Go to'], ['bring', 'Bring'], ...(q.dm ? [] : [['grant', 'Give dev']])]) {
      const b = document.createElement('button'); b.className = 'pl-btn'; b.textContent = label;
      b.onclick = () => { send({ t: 'dev', c, pid: q.id }); if (c !== 'grant') closeHub(); setTimeout(requestPlayers, 300); };
      row.appendChild(b);
    }
    el.appendChild(row);
  }
}
function requestPlayers() { if (S.welcomed) send({ t: 'plist' }); }
function requestTransit() { if (S.welcomed) send({ t: 'phone', a: 'transit' }); }   // the bus lines and where their buses are
// while you have a taxi, the server is told your waypoint (where the driver takes you; a new one re-routes the cab)
function syncTaxiDest() {
  if (!(S.me && S.me.taxi)) { S.taxiSent = null; return; }
  const w = S.waypoint, k = w ? `${Math.round(w.x)},${Math.round(w.y)}` : '-';
  if (k === S.taxiSent) return;
  S.taxiSent = k;
  send({ t: 'phone', a: 'taxi', op: 'dest', x: w ? w.x : null, y: w ? w.y : null, label: w ? w.label : '' });
}
// keep the lists fresh while one is on screen
setInterval(() => {
  if (S.playing && overlays.some((o) => o === 'players' || o === 'bigmap' || o === 'dev')) requestPlayers();
  if (S.playing && S.bigmap) requestTransit();
}, 2500);
function submitDevPw() {
  const pw = $('devpw-in').value;
  if (!pw) return;
  send({ t: 'devmode', pw });
  $('devpw-in').value = '';
}
$('devpw-go').onclick = submitDevPw;
$('devpw-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitDevPw(); } else if (e.key === 'Escape') closeOverlay('devpw'); });

// Offline practice is paused (the owner, 2026-10-20: "Let's pause on developing the offline mode for now, we can just
// disable until we come up with a plan"): it plays the old city, not World v3 (client/practice-worker.js), so the title
// screen doesn't offer it. PRACTICE_ON brings the button and its note back; the worker and its test are kept as they are.
const PRACTICE_ON = false;
if (!PRACTICE_ON) { $('practice').classList.add('hidden'); $('t-practice').classList.add('hidden'); }
const practiceGo = () => { if (!PRACTICE_ON) return; initAudio(); if (input.device === 'touch' && settings.autoFullscreen !== false) toggleFullscreen(true, true); startPractice(); };
const playGo = () => { if (S.refused) { $('t-off').classList.add('hidden'); S.refused = 0; S.refusedWhy = null; S.reconnectIn = 1000; $('t-status').textContent = 'Connecting...'; connect(); return; } startPlaying(); if (S.dev && S.hud) S.hud.toast('Dev mode: press ` (backtick) for the playtest panel.', 'info'); };
$('practice').onclick = firstPlay(practiceGo);
$('play').onclick = firstPlay(playGo);

// ---- the title screen (UI-10, UIC-08): the loading state, the tips, your card, who's online (client/titlescreen.js) ----
paintSky($('hub'));   // (the skyline under the pause list's logo and the phone's home)
createTitle({ $, S, warming: () => $('t-buttons').classList.contains('t-wait'), idle: () => !!S.idledOut, players: () => (S.welcomed && S.plist && S.plist.l ? S.plist.l.length : null) });
setInterval(() => { if (S.welcomed && !S.playing && !$('title').classList.contains('hidden')) requestPlayers(); }, 15000);   // (who's online, while the title shows)
$('t-char').onclick = () => { if (S.welcomed && S.looks) openCreator('edit'); };   // (CHARACTER: the creator over the title)
$('t-signin').onclick = () => openSignIn();
$('s-signin').onclick = () => openSignIn();

// ---- the sign-in panel and the first-launch gate: slots for the launch work (client/account.js) ----------------------
// The launch code hands its screens over with setAccountUi({ signIn(el, close), gate(el, done), gateNeeded() }):
//   signIn(el, close)  fills the SIGN IN panel's body (#signin-body: Guest / email and password / Google / Discord / passkey);
//   gate(el, done)     fills the first-launch gate (#gate-body: the 13+ confirmation and the analytics choice) and calls
//                      done() once it's answered; gateNeeded() says whether it's still to be answered in this browser;
//   chat(el), legal(el), news(el) fill Settings > Chat (#s-chatbox: the channel toggles), Settings > Legal (#s-legalbox:
//                      the terms and the privacy policy open) and Settings > Account's game news by email (#s-newsbox).
// Opened from your card on the title (SIGN IN) and from Settings > Account; the gate comes before the first PLAY. Until
// the launch code is there, the panel says sign-in is coming soon and there's no gate.
let accountUi = null;
function setAccountUi(ui) {
  accountUi = ui || null;
  if (accountUi && accountUi.chat) accountUi.chat($('s-chatbox'));     // (Settings > Chat: the channel toggles)
  if (accountUi && accountUi.legal) accountUi.legal($('s-legalbox'));  // (Settings > Legal: the terms, the privacy policy, the notice)
  if (accountUi && accountUi.news) accountUi.news($('s-newsbox'));     // (Settings > Account: game news by email)
}
function openSignIn() {
  const body = $('signin-body');
  if (topOverlay() !== 'signin') openOverlay('signin');
  const as = S.launch && S.launch.acc && S.launch.acc.accountState && S.launch.acc.accountState();
  $('signin-h').textContent = as && !as.guest ? 'ACCOUNT' : 'SIGN IN';   // (signed in: the panel is your account's - sign out, switch)
  if (accountUi && accountUi.signIn) { accountUi.signIn(body, () => closeOverlay('signin')); ovFocus = startFocus(); focusOverlay(); return; }
  // (the sign-in code is still on its way - a SIGN IN pressed in the title's first seconds: "Loading...", then the
  // panel itself; it said sign-in was coming soon, every way greyed out - the launch list's "Loading..." fix)
  if (!S.practice) {
    body.innerHTML = '<p class="msub">Loading...</p>';
    launchCall('boot');
    const P = launchP;
    if (P) P.then(() => { if (topOverlay() === 'signin' && accountUi && accountUi.signIn) openSignIn(); });
    if (P) P.then(() => { if (topOverlay() === 'signin' && !(accountUi && accountUi.signIn)) body.innerHTML = SIGNIN_DOWN; }, () => { if (topOverlay() === 'signin') body.innerHTML = SIGNIN_DOWN; });
    else body.innerHTML = SIGNIN_DOWN;
    ovFocus = startFocus(); focusOverlay();
    return;
  }
  body.innerHTML = SIGNIN_DOWN;
  ovFocus = startFocus(); focusOverlay();
}
const SIGNIN_DOWN = '<p class="msub">Sign-in can\'t be reached just now - try again in a moment. Your character is saved in this browser meanwhile (Settings › Account has a transfer code to move it to another device).</p>';
// before the first PLAY in this browser: the gate, if the launch code says it's needed (else straight on)
function withGate(go) {
  if (!accountUi && !S.practice) { launchCall('boot'); if (launchP) { launchP.then(() => withGate(go), () => go()); return; } }   // (the launch code still loading: the gate waits for it)
  if (!(accountUi && accountUi.gate && accountUi.gateNeeded && accountUi.gateNeeded())) { go(); return; }
  openOverlay('gate');
  accountUi.gate($('gate-body'), () => { closeOverlay('gate'); go(); });
}
for (const b of document.querySelectorAll('.overlay [data-back]')) b.onclick = () => closeOverlay(b.closest('.overlay').id);

initInput(canvas, {
  onKey(k) {
    if (document.querySelector('[data-cla-modal]')) return;   // (the age gate, a sign-in question, the account panel: the keys are theirs, not the title's - Enter used to press PLAY under the gate)
    if (k === 'F2' || k === 'F4' || k === 'F8') { cine(k); return; }   // (the cinematic mode: client/director.js)
    if (DIR && !topOverlay() && DIR.key(k, true)) return;
    if (S.spec && S.spec.on && !topOverlay() && specKey(k)) return;
    if (topOverlay() === 'creator' && S.creator && S.creator.key(k)) return;
    if (topOverlay() === 'dev' && S.devNav && S.devNav.key(k)) return;   // (the debug menu's own keys: client/devmenu.js)
    if (k === 'KeyT' && S.playing && !topOverlay() && !S.practice) { launchCall('chat'); return; }   // (T: talk - client/chat.js)
    if (k === 'Escape' && S.launch && S.launch.chat.isOpen && !topOverlay()) { S.launch.chat.close(); return; }   // (the chat sheet up, its line not in use: Esc closes it)
    if (inCell() && !topOverlay() && (k === 'KeyB' || k === 'Enter')) { payBail(); return; }
    if (k === 'Escape' && S.launch && S.launch.chat.emotesUp) { S.launch.chat.closeEmotes(); return; }   // (the emote picker up: Esc closes it)
    if (k === 'KeyB' && S.playing && !topOverlay() && !S.practice && !(S.me && S.me.dead)) { launchCall('emotes'); return; }   // (B: the emotes - client/emotes.js)
    const deathUp = S.playing && S.me && S.me.dead && !topOverlay();   // (the choices only take keys once they're showing)
    if (deathUp && k === 'Escape' && !S.hud.menuOpen && S.hud.deathBack()) return;   // (folds them away to watch, and back)
    if (deathUp && !(S.hud && S.hud.deathRevealed)) { if (['KeyH', 'KeyJ', 'KeyC', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(k)) return; }
    else if (deathUp && S.me.down && !S.me.down.finished) {
      if (k === 'KeyH') { downAct('help'); return; }
      if (k === 'KeyJ') { downAct(S.me.down.amb ? 'ambx' : 'amb'); return; }
      if (k === 'KeyC' && S.me.down.help) { downAct('cancel'); return; }
    }
    if (deathUp && k === 'Enter' && S.hud.deathWake()) return;   // (WAKE UP HERE)
    if (deathUp && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(k)) { S.hud.stepSpawn(['ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(k) ? -1 : 1, /Up|Down|W|S/.test(k) ? 'v' : 'h'); return; }
    if (k === 'Escape' && HUB_IDS.includes(topOverlay())) { hubBack(); return; }   // (the hub: one step back - an app, a detail, the pause list, the game)
    if (k === 'Tab' && S.playing && HUB_IDS.includes(topOverlay())) { hubStep(1); return; }   // (the hub: the next screen)
    if (topOverlay() === 'bigmap' && S.hud) { // zoom the city map: + / - (and C to find yourself)
      if (k === 'Equal' || k === 'NumpadAdd') { S.hud.zoomMap(1.5); return; }
      if (k === 'Minus' || k === 'NumpadSubtract') { S.hud.zoomMap(1 / 1.5); return; }
      if (k === 'KeyC') { const me = selfPos(); S.hud.centerMap(me.x, me.y); return; }
    }
    // menus with the keyboard: W/S or arrows move, Enter / Space / E selects, A/D or arrows change a setting
    if (topOverlay() && menuKey(k)) return;
    if (!topOverlay() && S.hud && S.hud.menuOpen) {
      if (k === 'ArrowUp' || k === 'KeyW') { S.hud.navMenu(-1); return; }
      if (k === 'ArrowDown' || k === 'KeyS') { S.hud.navMenu(1); return; }
      if ((k === 'ArrowLeft' || k === 'KeyA' || k === 'ArrowRight' || k === 'KeyD') && S.hud.stepTab(k === 'ArrowLeft' || k === 'KeyA' ? -1 : 1)) return;
      if (k === 'Enter' || k === 'Space') { S.hud.choose(S.hud.menuFocus); return; }
    }
    if (topOverlay() === 'arcade' && k !== 'Escape') return;   // (at a cabinet or the pool table: its keys are the game's - client/arcade.js, pool.js)
    if (k === 'KeyI' && S.playing) { toggleBag(); return; }
    if (k === 'KeyX' && canWheel() && !wheel.open) {
      wheel.show(); S.wheelAt = performance.now();
      // start from where the mouse already is (after that the wheel itself tracks the pointer)
      const ms = mouseScreen(); if (performance.now() - (ms.movedAt || 0) < 4000) wheel.point(ms.x - innerWidth / 2, ms.y - innerHeight / 2);
      return;
    }
    if (k === 'Escape' && wheel.open) { wheel.close(); return; }
    if (k === 'Escape' && wpick.open) { wpick.close(); return; }   // (the weapon picker: its ✕, Esc and B)
    if (k === 'KeyP' && S.playing && (!topOverlay() || HUB_IDS.includes(topOverlay()))) { hubToggle('phone'); return; }
    if (k === 'Escape') { if (topOverlay()) { if (topOverlay() !== 'gate') closeOverlay(); } else if (S.hud?.menuOpen) S.hud.closeMenu(); else if (S.bigmap) toggleMap(false); else if (S.playing) openHub('pause'); }
    if (k === 'KeyM' && S.playing && (!topOverlay() || HUB_IDS.includes(topOverlay()))) hubToggle('map');
    if (k === 'KeyV' && S.playing && !topOverlay()) callCruiser();
    if (k === 'KeyZ' && S.playing && !topOverlay() && !S.hud.menuOpen) chooseAct();
    if (k === 'Backquote' && S.playing) { if (topOverlay() === 'dev') closeOverlay('dev'); else openDebug(); }
    if (k === 'Enter' && !S.playing && S.welcomed) $('play').click();
  },
  onKeyUp(k) { if (DIR) DIR.key(k, false); if (S.spec) S.spec.key(k, false); if (k === 'KeyX' && wheel.open) wheel.release(performance.now() - (S.wheelAt || 0) < 250); },
  onItems() { if (S.spec && S.spec.on) return; if (canWheel()) { if (wheel.open) wheel.close(); else wheel.show(true); } },
  onBag() { if (S.playing) toggleBag(); },   // (touch: a tap of ITEMS - the hub's bag; held, the quick wheel)
  onWeaponPick() { openWeaponPick(); },
  onDev() { if (!S.playing) return; if (topOverlay() === 'dev') closeOverlay('dev'); else openDebug(); },
  onMap() { if (S.playing) hubToggle('map'); },
  onCruiser() { if (S.playing) callCruiser(); },
  onPhone() { if (S.playing) hubToggle('phone'); },
  onSettings() { openOverlay('settings'); },
  onFullscreen() { toggleFullscreen(); },
});
input.onDevice = () => setTimeout(() => { onResize(); if (S.hud && S.me) { $('helpbox').dataset.sig = ''; S.hud.setMe(S.me); } if (FT) FT.redraw(); }, 0);   // (and the first goal's line: client/ftue.js)
detectDevice();

// Downed: call for help, the ambulance, give up waiting.
function downAct(a) {
  const dn = S.me && S.me.down;
  if (!dn || dn.finished) return;
  S.hud.downAsked = performance.now();   // (the answer shows on the death panel: hud.js toast)
  if (a === 'amb' && !dn.canAmb) { S.hud.toast(dn.ambUsed ? 'One ambulance per time you go down.' : `An ambulance needs $${dn.fee} in your bank.`, 'warn'); return; }
  sfx('click', 0.8);
  send({ t: 'down', a });
}

// In a cell (server custody.js): pay the bail and walk out now (or wait it out)
const inCell = () => !!(S.playing && S.me && S.me.custody && S.me.custody.s === 'cell' && !S.me.dead);
function payBail() {
  if (!inCell()) return;
  if (!S.me.custody.can) { S.hud.toast(`The bail is $${S.me.custody.bail} - you don't have it. Wait it out.`, 'warn'); return; }
  sfx('click', 0.8);
  send({ t: 'bail' });
}
$('j-bail').onclick = () => payBail();

// Death screen with a pad: B folds the choices away and back; while they show X calls for help (again), Y the
// ambulance (or cancels it), LB cancels the request, the D-pad / stick picks where to wake up
function deathPad() {
  if (input.menuBack && S.hud.deathBack()) return;
  if (!(S.hud && S.hud.deathRevealed)) return;
  const dn = S.me && S.me.down;
  if (dn && !dn.finished) {
    if (input.padX) downAct('help');
    if (input.padY) downAct(dn.amb ? 'ambx' : 'amb');
    if (input.padLB && dn.help) downAct('cancel');
  }
  const step = input.menuNav || input.menuLR;
  if (step) S.hud.stepSpawn(step, input.menuNav ? 'v' : 'h');
  if (input.menuSelect) S.hud.deathWake();   // (A: WAKE UP HERE)
}

// ---- the bag + quick wheel ----------------------------------------------------------------------
// the bag: the hub's BAG tab (client/bag.js), loaded the first time it opens
let bagMod = null, bagP = null;
// (the Inventory's code fetched a while after you're in, when the page is quiet - its frame stood empty a moment the first
// time it opened while bag.js came down: the UI pass, 11-23. Only fetched: made when it opens)
let bagWarm = false;
function warmBag() {
  if (bagWarm) return;
  bagWarm = true;
  const go = () => { import('./bag.js').catch(() => { bagWarm = false; }); };
  setTimeout(() => (typeof requestIdleCallback === 'function' ? requestIdleCallback(go, { timeout: 8000 }) : go()), 12000);
}
const bag = {
  show() {
    (bagP ||= import('./bag.js').then((m) => (bagMod = m.createBag({ el: $('inv'), send: (o) => send(o), me: () => S.me, refocus: () => { if (topOverlay() === 'inv') focusOverlay(); }, stash: () => S.stash, leave: () => { if (topOverlay() === 'inv') closeHub(); },
      looks: () => S.looks, look: () => { const e = S.me && S.ents.get(S.me.pedId); return (e && e.d && e.d.app && e.d.app.lk) || (S.looks && S.looks.cur) || null; },
      pp: () => { const e = S.me && S.ents.get(S.me.pedId); return (e && e.d && e.d.pp) || null; },
      stamina: () => (S.pred && S.pred.kind === 'ped' ? [S.pred.s.stamina, (S.pred.mods && S.pred.mods.staminaMax) || 100] : null),
      close: () => closeHub() }))))
      .then((b) => { if (topOverlay() === 'inv') b.show(); }).catch((e) => { bagP = null; console.warn('[bag]', e); });
  },
  hide() { if (bagMod) bagMod.hide(); },
  refresh() { if (bagMod) bagMod.refresh(); },
  back() { return !!bagMod && bagMod.back(); },
};
const wheel = createWheel({ el: $('wheel'), send: (o) => send(o), me: () => S.me });
// the weapon picker (touch: hold the weapon plate): every weapon you carry, tap one to take it out
const wpick = createWeaponPicker({ el: $('wpick'), send: (o) => send(o), me: () => S.me });
// the weapon wheel (a pad: hold RB, point a stick, let go): every weapon you carry round a circle
const wwheel = createWeaponWheel({ el: $('wwheel'), send: (o) => send(o), me: () => S.me });
function openWeaponPick() { if (wpick.open) { wpick.close(); return; } if (canWheel() && S.me.weapons && S.me.weapons.length > 1) { if (wheel.open) wheel.close(); wpick.show(); } }
function canWheel() { return S.playing && S.me && !S.me.dead && !(S.spec && S.spec.on) && !topOverlay() && !(S.hud && S.hud.menuOpen) && !S.bigmap; }
// the quick keys (the Inventory's quick bar): 1-4 your weapon slots - Gun 1, Gun 2, Melee, Thrown (shared/loadout.js; the
// one in your hands again puts it away), 5-8 the four things to use, 9 your fists
function quickKey(n) {
  const m = S.me;
  if (!m || m.dead || !S.playing) return;
  if (n < 4) { const id = loadout((m.weapons || []).map((w) => w.id))[n]; if (id) send({ t: 'weapon', id: m.weapon === id ? 'fists' : id }); else if (S.hud) S.hud.toast(`Nothing in slot ${n + 1} - your Inventory shows your weapons.`, 'info'); return; }
  if (n < 8) {
    const id = (m.quick || [])[n - 4];
    if (id && ((m.inv || {})[id] || 0) > 0) send({ t: 'inv', a: 'use', id });
    else if (S.hud) S.hud.toast(id && ITEMS[id] ? `No ${ITEMS[id].name} left.` : `Quick bar slot ${n + 1} is empty - put a thing on it in your Inventory.`, 'info');
    return;
  }
  if (m.weapon !== 'fists') send({ t: 'weapon', id: 'fists' });
}
function toggleBag() {
  if (topOverlay() === 'inv') { closeHub(); return; }
  if (!S.playing || !S.me || S.me.dead) return;
  openHub('bag');
}
// a sticky (touch) wheel: tap off the slots to put it away; with the mouse it follows the pointer
$('wheel').addEventListener('pointerdown', (e) => { if (e.target === $('wheel')) wheel.close(); });
$('wheel').addEventListener('pointermove', (e) => { if (wheel.open && e.pointerType === 'mouse') wheel.point(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2); });
// every pop-up panel (bag, players, settings...) closes when you tap the dark space around it
for (const ov of document.querySelectorAll('.overlay')) {
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov && topOverlay() === ov.id) closeOverlay(ov.id); });
}

// ---- the cinematic mode (client/director.js, loaded the first time: F2 a clean screen, F4 its panel, F8 a picture) -
let DIR = null, dirP = null;
const dtFix = 1 / 60;
function dirScene(m) {
  if (DIR) { DIR.script(m); return; }
  if (m.off) return;
  cine(null).then(() => { if (DIR) DIR.script(m); });
}
function cine(k) {
  return (dirP ||= import('./director.js').then((m) => { DIR = m.makeDirector(S, { input, $, send, selfPos, size: () => [W, H], toast: (t, c) => S.hud.toast(t, c), grab: (fn) => { S.cineGrab = fn; }, photo: () => ({ on: !!S.photosOn, token: S.token, base: S.launch ? S.launch.acc.httpBase() : null }) }); }).catch((e) => { dirP = null; console.warn('[director]', e); }))
    .then(() => { if (DIR && k) DIR.key(k, true); });
}
// ---- spectator (debug menu): a free camera over the whole city ----------------------------------
// Your character stays where it is (made invincible on the server); the camera flies anywhere. The
// city's art is drawn from what this browser already generates, so it never asks the server for
// more - people and vehicles show only where the server is already sending them (round you).
// the furthest out the spectator shows the new renderer's art: the chunks a view that size needs must fit its
// memory (about 28 of 768 px, 16 on a console); further out it shows the flat map
function specArtMinZoom() {
  for (const z of [0.4, 0.5, 0.6, 0.75, 0.9, 1.1]) if ((W / z / 768 + 2) * (H / z / 768 + 2) <= (LOW_MEM ? 16 : 28)) return z;
  return 1.3;
}
// the free camera's code (client/spectator.js) loads the first time it's used: a dev's tool, not the page's
let SPECM = null, specP = null;
function newSpectator(m) { return SPECM && m ? SPECM.createSpectator({ map: m, players: () => (S.plist && S.plist.l) || [], mobile: input.device === 'touch' }) : null; }
function enterSpectate() {
  if (!S.spec && S.map && S.playing) { (specP ||= import('./spectator.js').then((m) => { SPECM = m; }).catch((e) => { specP = null; console.warn('[spectator]', e); })).then(() => { if (SPECM && !S.spec && S.map) { S.spec = newSpectator(S.map); enterSpectate(); } }); return; }
  if (!S.spec || !S.playing) return;
  if (topOverlay()) closeOverlay(topOverlay());
  if (S.bigmap) toggleMap(false);
  if (S.hud && S.hud.menuOpen) S.hud.closeMenu();
  wheel.close();
  const me = selfPos();
  S.spec.enter(me.x, me.y);
  send({ t: 'dev', c: 'spectate', on: true });
  document.body.classList.add('spectating');
  $('spec-pad').classList.remove('hidden');
  buildSpecPanel();
  $('spec').classList.remove('hidden', 'min');
  S.specPlistAt = 0;
}
function exitSpectate() {
  if (!S.spec || !S.spec.on) return;
  S.spec.exit();
  send({ t: 'dev', c: 'spectate', on: false });
  document.body.classList.remove('spectating');
  $('spec-pad').classList.add('hidden');
  $('spec').classList.add('hidden');
  specPointers.clear();
  S.suppressBits = IN.ACTION | IN.DIVE | IN.VEHICLE | IN.FIRE | IN.THROW | IN.USE;
}
// keys while spectating: movement / zoom go to the camera; Esc leaves, H hides the panel,
// C finds you, P saves a screenshot. Returns true when the key was used.
function specKey(k) {
  if (k === 'Escape') { exitSpectate(); return true; }
  if (k === 'KeyH') { specPanel(); return true; }
  if (k === 'KeyC') { const me = selfPos(); S.spec.center(me.x, me.y); return true; }
  if (k === 'KeyP') { specSave(); return true; }
  if (k === 'Backquote') return false; // the debug menu still opens over it
  S.spec.key(k, true);
  return true;
}
function specPanel() {
  const el = $('spec');
  if (!el.classList.contains('hidden') && !el.classList.contains('min')) el.classList.add(input.device === 'touch' ? 'min' : 'hidden');
  else el.classList.remove('hidden', 'min');
}
function specName(ext, scale = 1) {
  const t = S.spec.viewTiles(W, H);
  const d = S.map.districtAt(S.spec.state.x, S.spec.state.y);
  const mode = S.spec.state.layers.schematic ? 'schematic' : 'art';
  const slug = (d && d.name ? d.name : 'city').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `cla_${slug}_${mode}_tiles-x${t.x0}-${t.x1}_y${t.y0}-${t.y1}${scale > 1 ? `_${scale}x` : ''}.${ext}`;
}
function downloadCanvas(cv, name) {
  cv.toBlob((blob) => {
    if (!blob) { S.hud.toast('Could not make the image (too big for this browser).', 'warn'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    S.hud.toast(`Saved ${name}`, 'good');
  }, 'image/png');
}
// the screen as it is (what you see, at screen resolution): the new renderer's picture is taken right after
// the next frame draws it (render: S.specGrab), the flat view straight away
function specSave() {
  if (!S.spec || !S.spec.on) return;
  sfx('click', 0.8);
  if (S.specArt) { S.specGrab = (cv) => downloadCanvas(cv, specName('png')); return; }
  S.spec.render(g, W, H, DPR, 0, S.loopClock);
  downloadCanvas(canvas, specName('png'));
}
// the same view again with up to 4x the detail (tiles baked finer, over a few frames)
async function specHiRes(btn) {
  if (!S.spec || !S.spec.on || S.specBusy) return;
  if (S.specArt) { S.hud.toast('Hi-res pictures come from the schematic view - saving the art view as you see it.', 'info'); specSave(); return; }
  const k = S.spec.snapshotScale(W, H);
  if (k <= 1) { S.hud.toast('This close in the screen already shows full detail - saving it as it is.', 'info'); specSave(); return; }
  S.specBusy = true;
  const was = btn.textContent;
  btn.textContent = `Rendering ${k}x…`;
  try {
    const cv = await S.spec.snapshot(W, H, k, (f) => { btn.textContent = `Rendering ${Math.round(f * 100)}%`; });
    if (cv) downloadCanvas(cv, specName('png', k));
  } finally { S.specBusy = false; btn.textContent = was; }
}
function buildSpecPanel() {
  const el = $('spec');
  if (el.dataset.built) { syncSpecPanel(); return; }
  el.dataset.built = '1';
  const touch = input.device === 'touch', pad = input.device === 'gamepad';
  el.innerHTML = `<button class="sp-mini">🎥 Spectator ▾</button><h2>🎥 SPECTATOR</h2><div class="sp-read"></div>
    <div class="sp-layers"></div>
    <div class="sp-btns"><button class="sp-me">⌖ Find me</button><button class="sp-png">📸 Save PNG</button><button class="sp-hi">🖼 Hi-res PNG</button><button class="sp-hide">▴ Hide panel</button><button class="sp-exit" style="grid-column: span 2">✕ Exit spectator</button></div>
    <div class="sp-legend hidden"><b>Schematic key</b><div class="sp-key">${SPECM.SCHEMATIC_KEY.map(([c, n]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</div><p class="sp-hint">Black outlines: buildings. White dashes: painted lots (one concept image each).</p></div>
    <p class="sp-hint">${touch ? 'Drag to fly, pinch to zoom.' : pad ? 'Left stick flies, RT / LT zoom, X saves a PNG, Y hides this panel, B exits.' : 'WASD / arrows fly (Shift faster), E / Q or wheel zoom, drag to pan. C finds you, P saves a PNG, H hides this panel, Esc exits.'} The file name carries the tile coordinates on screen, so a drawing over it can be matched back to the map.</p>`;
  const lay = el.querySelector('.sp-layers');
  for (const [id, label] of SPECM.SPEC_LAYERS) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" data-l="${id}"> ${label}`;
    l.querySelector('input').onchange = (e) => { S.spec.setLayer(id, e.target.checked); syncSpecPanel(); };
    lay.appendChild(l);
  }
  el.querySelector('.sp-mini').onclick = () => el.classList.remove('min');
  el.querySelector('.sp-me').onclick = () => { const me = selfPos(); S.spec.center(me.x, me.y); };
  el.querySelector('.sp-png').onclick = () => specSave();
  el.querySelector('.sp-hi').onclick = (e) => specHiRes(e.currentTarget);
  el.querySelector('.sp-hide').onclick = () => el.classList.add('min');
  el.querySelector('.sp-exit').onclick = () => exitSpectate();
  syncSpecPanel();
}
function syncSpecPanel() {
  const el = $('spec'), L = S.spec.state.layers;
  for (const i of el.querySelectorAll('.sp-layers input')) i.checked = !!L[i.dataset.l];
  el.querySelector('.sp-legend').classList.toggle('hidden', !L.schematic);
}
// once a frame while spectating: the readout, and who's where (every few seconds)
function specTick() {
  const now = performance.now();
  if (now - (S.specPlistAt || 0) > 3000) { S.specPlistAt = now; requestPlayers(); }
  if (now - (S.specReadAt || 0) < 250) return;
  S.specReadAt = now;
  const st = S.spec.state, t = S.spec.viewTiles(W, H);
  const d = S.map.districtAt(st.x, st.y);
  const n = S.spec.loading();
  const r = $('spec').querySelector('.sp-read');
  if (r) r.innerHTML = `${d ? d.name : ''} · zoom ${(st.z * 100).toFixed(st.z < 0.1 ? 1 : 0)}% · ${S.specArt ? 'art' : st.layers.schematic ? 'schematic' : 'flat map (zoom in for the art)'}${n ? ` · loading ${n}` : ''}<small>tiles x ${t.x0}-${t.x1}, y ${t.y0}-${t.y1}</small>`;
}
// mouse wheel, drag, and two-finger pinch on the spectator layer
const specPointers = new Map();
let specPinch = null;
$('spec-pad').addEventListener('wheel', (e) => { e.preventDefault(); if (S.spec && S.spec.on) S.spec.zoomBy(Math.pow(1.0015, -e.deltaY), e.clientX, e.clientY, W, H); }, { passive: false });
$('spec-pad').addEventListener('pointerdown', (e) => {
  if (!S.spec || !S.spec.on) return;
  try { $('spec-pad').setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  specPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  $('spec-pad').classList.add('drag');
  specPinch = null;
});
$('spec-pad').addEventListener('pointermove', (e) => {
  const p = specPointers.get(e.pointerId);
  if (!p || !S.spec || !S.spec.on) return;
  if (specPointers.size === 1) { S.spec.pan(e.clientX - p.x, e.clientY - p.y); p.x = e.clientX; p.y = e.clientY; return; }
  p.x = e.clientX; p.y = e.clientY;
  const [a, b] = [...specPointers.values()];
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  if (specPinch) {
    S.spec.pan(mx - specPinch.mx, my - specPinch.my);
    S.spec.zoomBy(d / specPinch.d, mx, my, W, H);
  }
  specPinch = { mx, my, d };
});
const specUp = (e) => {
  specPointers.delete(e.pointerId);
  specPinch = null;
  if (!specPointers.size) $('spec-pad').classList.remove('drag');
};
$('spec-pad').addEventListener('pointerup', specUp);
$('spec-pad').addEventListener('pointercancel', specUp);
addEventListener('blur', () => { if (S.spec) S.spec.clearKeys(); });

// ---- phone + waypoints ---------------------------------------------------------------------------
// the phone's apps (client/phone.js) load the first time it opens - kept out of the page's first load; what the server
// sends for them meanwhile (the transit lines, a job board) is kept and handed over then
const phoneCtx = {
  map: () => S.map, pos: () => selfPos(), isCop: () => !!(S.me && S.me.faction === 'enforcer'), send: (o) => send(o),
  me: () => S.me,   // (the Skills app's standing: Samaritan, Criminal XP, your record - off the HUD since UI-8)
  setWaypoint: (w) => { S.waypoint = w; if (S.hud) S.hud.waypoint = w; },
  waypoint: () => S.waypoint,
  toast: (t, tone) => S.hud && S.hud.toast(t, tone),
  refocus: () => { if (topOverlay() === 'phone') { ovFocus = startFocus(); focusOverlay(); } },   // (not another screen's focus: the phone renders while closed too)
  close: () => closeHub(),
  job: () => S.me && S.me.job,
  showOnMap: (x, y) => { openHub('map'); if (S.hud) S.hud.centerMap(x, y); },
  cine: () => { closeHub(); cine('F4'); },
  canCruiser: () => !!(S.me && S.me.cruiser),
  cruiser: () => { closeHub(); callCruiser(); },
  title: (t) => { $('ph-clock').textContent = t; if (topOverlay() === 'phone') $('hub-title').textContent = t.toUpperCase(); },
  guideSec: () => { const s = S.guideSec; S.guideSec = null; return s; },
  nextDot: () => S.nxSig !== undefined && S.nxSig !== S.nxSeen,
  // the Messages app (client/chat.js renderApp, loaded with the launch code): unread messages, its own back step
  msgsDot: () => !!S.chatDot,
  chatApp: (el) => { if (S.practice) { el.innerHTML = '<p class="ph-empty">No messages offline.</p>'; return; } if (!S.launch) el.innerHTML = '<p class="ph-empty">Loading…</p>'; launchCall('app', { el, api: { refocus: (start) => { if (topOverlay() === 'phone') { if (start) ovFocus = startFocus(); focusOverlay(); } }, title: (t) => phoneCtx.title(t) } }); },
  chatBack: () => !!(S.launch && S.launch.chat.appBack()),
  // the Emotes screen (client/emotes.js renderApp, with the launch code): one tap emotes and puts the phone away
  emoteApp: (el) => { if (S.practice) { el.innerHTML = '<p class="ph-empty">No emotes offline.</p>'; return; } if (!S.launch) el.innerHTML = '<p class="ph-empty">Loading…</p>'; launchCall('emoteapp', { el, api: { refocus: () => { if (topOverlay() === 'phone') { ovFocus = startFocus(); focusOverlay(); } }, close: () => closeHub() } }); },
  bug: () => bugApi(),   // (Report a bug: client/bugreport.js)
  nextSeen: () => { S.nxSeen = S.nxSig; try { localStorage.setItem('cla.nxSeen', String(S.nxSig)); } catch { /* (no storage: the dot comes back next session) */ } nextDot(S.nxSig); },   // (a first-time tip's "More in your Guide": its section - client/ftue.js)
};
// Report a bug (the phone's app, the pause list's and Settings' rows: client/bugreport.js) - what the page knows that goes
// with it; the server adds who and where. Cancel steps back to where it came from; Done puts the menu away.
function bugApi() {
  return {
    grab: (fn) => { S.bugGrab = fn; }, token: () => S.token, base: () => (S.launch ? S.launch.acc.httpBase() : null), discord: () => S.discord || '',
    page: () => ({ build: myBuild().v, fps: S.fps, preset: gfx.preset, input: input.device, w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1, area: ($('district') || {}).textContent || '', online: !!(S.ws && S.ws.readyState === 1), errors: S.launch ? S.launch.er.recent() : [] }),
    back: () => { if (hubFromPause && S.playing) openHub('pause'); else phone.back(); }, close: () => closeHub(), refocus: phoneCtx.refocus,
  };
}
// The player Discord (/launch.json discord - server/config.js CLA_DISCORD_INVITE): the title's DISCORD and Settings' Join
// our Discord, only when it's set; a new tab
// the job computer's rewarded ad (client/ads.js, only when the server's ads are on - never on a portal): its module and
// Google's script loaded when the computer first offers one; pressed, the ad asked for right then (the server pays)
let adsMod = null, adsLoading = null;
function adsFor(cfg) {
  if (adsMod) { adsMod.load(cfg); return; }
  adsLoading ||= import('./ads.js').then((A) => { adsMod = A.createAds({ win: window, doc: document, send, toast: (t, tone) => { if (S.hud) S.hud.toast(t, tone); }, sound: soundOn, hush: hushFor }); return adsMod; }).catch((e) => { adsLoading = null; console.warn('[ads]', e); });
  adsLoading.then((a) => { if (a) a.load(cfg); });
}
function watchAd(tk) {
  if (!adsMod || !adsMod.state.added) { if (S.hud) S.hud.toast('Ads aren\'t available right now.', 'warn'); return; }
  adsMod.reward(tk);
}
function discordLinks(url) {
  if (!/^https:\/\/(discord\.gg|(www\.)?discord\.com\/invite)\//.test(url || '')) return;
  S.discord = url;
  for (const id of ['t-discord', 's-discord']) { const b = $(id); if (b) { b.classList.remove('hidden'); b.onclick = () => window.open(url, '_blank', 'noopener'); } }
}
// The Ko-fi page (/launch.json support - server/config.js CLA_SUPPORT_URL, the owner 11-16): the title's SUPPORT and
// Settings' Support the game, only when it's set; a new tab, tagged so the analytics can tell where the visit came from
function supportLinks(url) {
  if (!/^https:\/\/ko-fi\.com\/\w{2,40}$/.test(url || '')) return;
  for (const [id, from] of [['t-support', 'title'], ['s-support', 'settings']]) {
    const b = $(id); if (!b) continue;
    b.classList.remove('hidden'); b.onclick = () => window.open(`${url}?utm_source=game&utm_medium=${from}&utm_campaign=support`, '_blank', 'noopener');
  }
}
// The "What's next" cards' signature (the self record's nx: server whatsnext.js) - new cards since you last looked: a dot
// on the phone's button (the owner's minimal HUD: a dot, nothing more). What you last saw is kept across a reload.
function nextDot(sig) {
  if (S.nxSeen === undefined) { let v = null; try { v = localStorage.getItem('cla.nxSeen'); } catch { v = null; } S.nxSeen = v === null ? null : Number(v); }
  S.nxSig = sig;
  const on = sig !== undefined && sig !== S.nxSeen && !(topOverlay() === 'phone' && phone.screen === 'next');
  $('b-phone').classList.toggle('dot', on);
}
let phoneMod = null, phoneP = null;
const phoneQ = new Map();
const loadPhone = () => (phoneP ||= import('./phone.js').then((mod) => {
  phoneMod = mod.createPhone(phoneCtx);
  for (const [k, m] of phoneQ) try { phoneMod['on' + k](m); } catch (e) { console.warn('[phone]', k, e); }
  phoneQ.clear();
  return phoneMod;
}).catch((e) => { phoneP = null; phoneMod = null; $('ph-screen').innerHTML = '<p class="ph-empty">The phone didn\'t load - try again.</p>'; throw e; }));   // (a failed load: tried again next time it opens)
const phone = {
  get screen() { return phoneMod ? phoneMod.screen : 'home'; },
  back() { return phoneMod ? phoneMod.back() : false; },
  open() { if (!phoneMod) $('ph-screen').innerHTML = '<p class="ph-empty">Loading…</p>'; loadPhone().then((m) => { if (topOverlay() === 'phone') m.open(); }).catch((e) => console.warn('[phone]', e)); },
  openApp(s) { if (!phoneMod) $('ph-screen').innerHTML = '<p class="ph-empty">Loading…</p>'; loadPhone().then((m) => { if (topOverlay() === 'phone') m.openApp(s); }).catch((e) => console.warn('[phone]', e)); },
  on(k, m) { if (phoneMod) phoneMod['on' + k](m); else if (!m.ok && !m.err) phoneQ.set(k, m); },   // (a job's take or a refusal isn't news by the time it opens)
};
const mapwp = createMapWaypoints({
  map: () => S.map, pos: () => selfPos(),
  setWaypoint: (w) => { S.waypoint = w; if (S.hud) S.hud.waypoint = w; if (w) S.hud.toast(`Waypoint set: ${w.label}`, 'info'); },
  waypoint: () => S.waypoint,
  refocus: () => { ovFocus = startFocus(); focusOverlay(); },
  setFilter: (list) => { if (S.hud) S.hud.mapFilter = list; },
  myHomes: () => (S.me && S.me.homes) || [],
  players: () => (S.plist && S.plist.l) || [],
  transit: () => S.transit,
  police: () => !!(S.me && S.me.faction === 'enforcer'),
  zoom: (k) => S.hud && S.hud.zoomMap(k),
  findMe: () => mapFindMe(),
  markHere: () => mapMarkCentre(),
  device: () => input.device,
  job: () => S.me && S.me.job,
  center: (x, y) => S.hud && S.hud.centerMap(x, y),
});
// ---- the hub (UI-3; UI-10 after UIC-07): the pause list first - RESUME, MAP, PHONE, INVENTORY, PEOPLE, SETTINGS, LOG OFF,
// LEAVE GAME - opened by Esc, Start and the HUD's MENU; P / M / I (D-pad left / right, the HUD's PHONE and MAP) open a
// screen straight away. Every screen has the same head: back and its name top left (Esc, B), close top right. Back
// steps out of an app or a detail first, then to the pause list if that's where you came from, else to the game. Each
// screen is one of the overlays (one at a time) in the hub's frame (index.html #hub); the game runs on behind it.
const HUB_TABS = { pause: 'pause', map: 'bigmap', phone: 'phone', bag: 'inv', people: 'players', settings: 'settings' };
const HUB_IDS = Object.values(HUB_TABS);
const STEP_TABS = ['map', 'phone', 'bag', 'people', 'settings'];   // (LB / RB, Tab: the screens in the pause list's order)
const inHub = () => overlays.some((o) => HUB_IDS.includes(o));
let hubTab = 'pause', hubFromPause = false, hubP = null, hubMod = null;
function openHub(tab = 'pause', app, fromPause = false) {
  if (!HUB_TABS[tab]) tab = 'pause';
  const id = HUB_TABS[tab], top = topOverlay();
  if (tab !== 'settings' && (!S.playing || !S.map)) return;
  if (top && !HUB_IDS.includes(top) && top !== 'jobcard') return;   // (the creator, the debug menu, a cabinet: theirs first)
  if (top === 'jobcard') closeOverlay('jobcard');
  if (S.hud && S.hud.menuOpen) S.hud.closeMenu();
  if (wheel.open) wheel.close();
  if (wpick.open) wpick.close();
  if (top !== id) sfx('click', 0.5);
  if (S.launch && S.launch.chat.isOpen) S.launch.chat.close();   // (the chat sheet gives way to the hub)
  if (S.launch && S.launch.chat.emotesUp) S.launch.chat.closeEmotes();   // (and the emote picker)
  if (tab === 'pause') hubFromPause = false;
  else if (fromPause || top === 'pause') hubFromPause = true;
  else if (!top || !HUB_IDS.includes(top)) hubFromPause = false;   // (straight in from the game: back goes back to it)
  for (const ov of [...overlays]) if (HUB_IDS.includes(ov) && ov !== id) closeOverlay(ov);
  hubTab = tab;
  if (tab === 'map') toggleMap(true);
  else {
    if (topOverlay() !== id) openOverlay(id);
    if (tab === 'phone') { if (app) phone.openApp(app); else phone.open(); }
  }
  syncHub();
}
function closeHub() { stopLogoff(true); for (const ov of [...overlays].reverse()) if (HUB_IDS.includes(ov)) closeOverlay(ov); }
// back, one step: out of an app or a thing's details first, then to the pause list (if you came from it), then the game
function hubBack() {
  const top = topOverlay();
  if (top === 'inv' && bag.back()) return;
  if (top === 'phone' && phone.screen !== 'home') { phone.back(); return; }
  if (top === 'bigmap' && mapwp.inGroup) { mapwp.back(); return; }
  if (top !== 'pause' && hubFromPause && S.playing) { openHub('pause'); return; }
  closeHub();
}
// a screen's key or button: that screen, or the hub away if it's the one showing
function hubToggle(tab) { if (topOverlay() === HUB_TABS[tab]) closeHub(); else openHub(tab); }
function hubStep(d) { const i = STEP_TABS.indexOf(hubTab), n = STEP_TABS.length; openHub(STEP_TABS[i < 0 ? (d > 0 ? 0 : n - 1) : (i + d + n) % n], null, hubFromPause); }
// the frame shows while a screen is in the stack (an install help or a password box may sit over it); on the title
// screen Settings shows on its own. Its name in the head (an app's, in the phone), and #hub[data-tab] shapes the frame
const HUB_NAMES = { pause: 'PAUSED', map: 'MAP', phone: 'HOME', bag: 'INVENTORY', people: 'PEOPLE', settings: 'SETTINGS' };
function syncHub() {
  const id = [...overlays].reverse().find((o) => HUB_IDS.includes(o));
  $('hub').classList.toggle('hidden', !id);
  if (!id) return;
  const tab = Object.keys(HUB_TABS).find((k) => HUB_TABS[k] === id);
  $('hub').classList.toggle('solo', !S.playing);
  $('hub').dataset.tab = tab;
  if (tab !== 'phone' || phone.screen === 'home' || !phoneMod) $('hub-title').textContent = HUB_NAMES[tab];   // (in an app the phone names it: phoneCtx.title)
  if (tab === 'phone') phoneClock();
  if (tab === 'pause') syncLogoff();
}
// the phone's status bar: the city's time, as on the HUD's clock
function phoneClock() { const t = $('rc-time'); $('ph-time').textContent = t ? t.textContent : ''; }
setInterval(() => { if (topOverlay() === 'phone') phoneClock(); }, 1000);
// the pause list's rows
const PAUSE_GO = {
  resume: () => closeHub(),
  map: () => openHub('map', null, true), phone: () => openHub('phone', null, true), bag: () => openHub('bag', null, true),
  people: () => openHub('people', null, true), settings: () => openHub('settings', null, true),
  bug: () => openHub('phone', 'bug', true),   // (REPORT A BUG: the phone's form - client/bugreport.js)
  quick: () => { closeHub(); send({ t: 'phone', a: 'quick' }); },
  logoff: () => logOff(), dev: () => { closeHub(); openDebug(); },
  leave: () => { sfx('click', 0.8); exitToTitle(); },
};
for (const b of $('pause').querySelectorAll('[data-p]')) b.onclick = () => PAUSE_GO[b.dataset.p]();
// LOG OFF (UI-10): the safe way out. The server counts 10 s while you stand still - moving, a hit or being wanted call
// it off; inside a property you own it's at once - and answers { t: 'logoff', s: 'start' | 'cancel' | 'done', left, why }.
// A server that doesn't know it yet says nothing: after LOGOFF_WAIT_MS the row does what it did before - leave to the
// title (your body stays in the city a while, as when you close the tab). Pressed again while counting: called off.
const LOGOFF_WAIT_MS = 1500;
let logoff = null;   // { st: 'ask' | 'count', end, t }
function logOff() {
  if (logoff) { if (logoff.st === 'count') send({ t: 'logoff', a: 'cancel' }); stopLogoff(); return; }
  sfx('click', 0.8);
  logoff = { st: 'ask', t: setTimeout(() => { if (logoff && logoff.st === 'ask') { stopLogoff(); exitToTitle(); } }, LOGOFF_WAIT_MS) };
  send({ t: 'logoff' });
  syncLogoff();
}
function stopLogoff(tell = false) {
  if (!logoff) return;
  if (tell && logoff.st === 'count') send({ t: 'logoff', a: 'cancel' });
  clearTimeout(logoff.t); logoff = null; syncLogoff();
}
function onLogoff(m) {
  if (m.s === 'start') { if (logoff) clearTimeout(logoff.t); logoff = { st: 'count', end: performance.now() + (Number(m.left) || 10) * 1000 }; if (m.left === 0) { stopLogoff(); exitToTitle(); return; } }
  else if (m.s === 'cancel') { stopLogoff(); if (S.hud) S.hud.toast(m.why || 'Logging off was called off.', 'warn'); }
  else if (m.s === 'done') { S.offSummary = m; stopLogoff(); setTimeout(() => { if (S.offSummary === m) loggedOff(m); }, 3000); return; }   // (the socket closes with 4016 next: loggedOff - or, if it doesn't, the summary anyway)
  syncLogoff();
}
function syncLogoff() {
  const row = $('pz-logoff'), note = $('pz-off-note');
  row.classList.toggle('counting', !!logoff);
  const left = logoff && logoff.st === 'count' ? Math.max(0, Math.ceil((logoff.end - performance.now()) / 1000)) : 0;
  note.textContent = !logoff ? (S.me && S.me.offNow ? 'at once here - your own home' : 'safe: stand still 10 s') : logoff.st === 'ask' ? 'asking...' : `${left} s - stand still · again to stop`;
  row.style.setProperty('--off', logoff && logoff.st === 'count' ? String(1 - left / 10) : '0');
}
setInterval(() => { if (logoff && logoff.st === 'count') syncLogoff(); }, 250);
const hubCtx = {
  $, S, input, send, toast: (t, tone) => S.hud && S.hud.toast(t, tone), setWaypoint: phoneCtx.setWaypoint,
  closeOverlay: () => closeHub(), topOverlay, refocus: () => { if (inHub()) { ovFocus = startFocus(); focusOverlay(); } },
  unstuck: () => send({ t: 'unstuck' }), surrender, cine: () => cine('F4'), fullscreen: () => toggleFullscreen(), exitToTitle, openDebug: () => { sfx('click', 0.8); openDebug(); },
  leaveDev: () => { sfx('click', 0.8); send({ t: 'devmode', leave: true }); }, openInstall: () => openInstall(), openCreator: () => openCreator('edit'), crew: () => S.crewMsg,
  bugReport: () => openHub('phone', 'bug', hubFromPause),
};
const loadHub = () => (hubP ||= import('./hub.js').then((m) => (hubMod = m.createHub(hubCtx))).catch((e) => { hubP = null; throw e; }));
$('hub-back').onclick = () => hubBack();
$('hub-close').onclick = () => closeHub();
$('pz-close').onclick = () => closeHub();   // (the pause list's own close: it hides the hub's bar)
$('hub').addEventListener('pointerdown', (e) => { if (e.target === $('hub')) closeHub(); });   // (a desktop's big panel: a click round it closes it)
// Surrender (the hub's Settings > Help): press twice - dying (or, wanted, turning yourself in) isn't done by accident
function surrender(b) {
  const t = b.querySelector('.t') || b;
  if (b.dataset.armed && performance.now() - Number(b.dataset.armed) < 4000) { delete b.dataset.armed; t.textContent = 'Surrender'; closeHub(); send({ t: 'surrender' }); }
  else { b.dataset.armed = String(performance.now()); t.textContent = S.me && S.me.wanted > 0 ? 'Press again: turn yourself in (a fine)' : 'Press again: give up and respawn'; }
}
function exitToTitle() { stopLogoff(); closeHub(); S.playing = false; send({ t: 'intro', a: 'away' }); resumeMark(0); $('title').classList.remove('hidden'); $('hud').classList.add('hidden'); if (S.welcomed && !S.practice) $('play').disabled = false; $('t-resume').classList.toggle('hidden', !S.welcomed); titleFocus = 0; }
// the job card at a job's place (client/jobcard.js, with the first card)
let JC = null, jcP = null;
const loadJobCard = () => (jcP ||= import('./jobcard.js').then((m) => (JC = m)).catch((e) => { jcP = null; throw e; }));
const jcCtx = { send: (o) => send(o), openOverlay: (id) => openOverlay(id), closeOverlay: (id) => closeOverlay(id), topOverlay, setWaypoint: (w) => phoneCtx.setWaypoint(w) };
// arrive at a phone waypoint -> it clears itself
// a predicted smash the server never confirmed (rare: it decided we missed) is put back
function expirePredictedBreaks() {
  if (!S.predBreaks.size) return;
  const now = performance.now();
  for (const [i, b] of S.predBreaks) {
    if (now - b.at < 2000) continue;
    S.predBreaks.delete(i);
    if (S.confirmedBreaks.has(i)) continue;
    const p = S.map.props[i];
    if (p && p.broken) { delete p.broken; const se = S.map.propSolid.get(i); if (se) se.off = false; S.ground.invalidateAt(p.x, p.y); if (S.art2) S.art2.propChanged(i); }
  }
}
function checkWaypoint() {
  if (!S.waypoint || !S.playing) return;
  const p = selfPos();
  if (Math.hypot(p.x - S.waypoint.x, p.y - S.waypoint.y) < 140) { S.hud.toast(`Arrived: ${S.waypoint.label}`, 'good'); S.waypoint = null; S.hud.waypoint = null; }
}

// The title's PLAY (and practice): a new player plays on the device's pick (the title's graphics row shows it and changes
// it), kept silently. (The old city tour asked here first; the first-time experience now happens in the city:
// server/systems/ftue.js, client/ftue.js)
function firstPlay(go0) {
  return () => withGate(() => { if (!gfxChosen()) applyPreset(gfx.preset === 'custom' ? getDevice().recommended : gfx.preset); go0(); });
}

// ---- graphics: the first-run choice and the settings section ------------------------------------
// (the owner, 2026-10-11: "I would just have the graphics settings below the play button in the main menu so you see what
// graphics you're on and you can change if you want there") - the title's row under Play: the preset you're on, changed
// right there (Custom: every effect, in Settings). A new player isn't asked at Join: the device's pick is kept silently.
// (U18: a segmented control - a check on the one you're on, "recommended" under the device's pick; Custom opens Settings)
function syncTitleGfx() {
  const s = $('t-gfxseg'), d = getDevice();
  if (!s.children.length) {
    for (const k of ['low', 'medium', 'high', 'ultra', 'custom']) {
      const b = document.createElement('button'); b.dataset.p = k; b.setAttribute('role', 'radio');
      b.innerHTML = `<i>✓</i>${PRESET_NAMES[k]}${k === d.recommended ? '<small>recommended</small>' : ''}`;
      b.onclick = () => { if (k === 'custom') openOverlay('settings'); else { applyPreset(k); onGfxChange(); } };
      s.appendChild(b);
    }
  }
  for (const b of s.children) { const on = b.dataset.p === gfx.preset; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
  $('t-gfxwhy').textContent = gfxChosen() ? '' : `picked for ${d.label}`;
}
syncTitleGfx();
// rebuild what depends on the graphics settings
function onGfxChange() {
  onResize();
  if (S.ground) S.ground.clear();         // baked ground art changes with the vegetation setting
  if (S.flora) S.flora.configure(gfx);
  if (gfx.lighting >= 2 && v1ArtP) loadGlowSheets();
  syncGfxPanel();
}
function buildGfxPanel() {
  const box = $('s-gfxbox');
  if (box.dataset.built) return;
  box.dataset.built = '1';
  const d = getDevice();
  box.innerHTML = `<h3>GRAPHICS</h3><p class="gfx-dev">${d.forced ? 'Set to' : 'Detected'} ${d.label}${d.consoleWhy && !d.forced ? ` (${d.consoleWhy})` : ''}${d.gpu ? ' · ' + d.why.slice(1, 2).join('') : ''} - recommended: ${PRESET_NAMES[d.recommended]}</p><p class="gfx-dev" id="s-renderer"></p>`;
  const row = (label, el, sub) => { const l = document.createElement('label'); l.className = 'srow' + (sub ? ' sub' : ''); const sp = document.createElement('span'); sp.textContent = label; l.append(sp, el); box.appendChild(l); };
  // what this device is, if the guess was wrong (consoles get the pad controls and the memory-light caches)
  const dv = document.createElement('select'); dv.id = 's-device';
  for (const [v, t] of [['', 'Detect automatically'], ['console', 'Xbox / games console'], ['pc', 'Computer'], ['mobile', 'Phone or tablet']]) { const o = document.createElement('option'); o.value = v; o.textContent = t; dv.appendChild(o); }
  dv.value = d.forced || '';
  dv.onchange = () => { setDeviceKind(dv.value || null); S.hud?.toast('Restarting to apply the device setting...', 'info'); setTimeout(() => location.reload(), 600); };
  row('This device', dv);
  const ps = document.createElement('select'); ps.id = 's-preset';
  for (const k of ['low', 'medium', 'high', 'ultra', 'custom']) { const o = document.createElement('option'); o.value = k; o.textContent = PRESET_NAMES[k] + (k === d.recommended ? ' (recommended)' : ''); ps.appendChild(o); }
  ps.onchange = () => { if (ps.value !== 'custom') { applyPreset(ps.value); onGfxChange(); } };
  row('Preset', ps);
  for (const [key, label, choices] of OPTIONS) {
    let el;
    if (choices === 'bool') { el = document.createElement('input'); el.type = 'checkbox'; el.onchange = () => { setOption(key, el.checked); onGfxChange(); }; }
    else {
      el = document.createElement('select');
      for (const [v, t] of choices) { const o = document.createElement('option'); o.value = String(v); o.textContent = t; el.appendChild(o); }
      el.onchange = () => { const v = choices.find(([x]) => String(x) === el.value)[0]; setOption(key, v); onGfxChange(); };
    }
    el.dataset.g = key;
    row(label, el, true);
  }
}
function syncGfxPanel() {
  syncTitleGfx();
  buildGfxPanel();
  $('s-preset').value = gfx.preset;
  const rr = $('s-renderer');
  if (rr) rr.textContent = S.art2 ? `World graphics: new renderer, ${['Low', 'Medium', 'High', 'Ultra'][S.art2.eq] || ''} detail${LOW_MEM ? ', low-memory mode' : ''}` : ART2_WANTED ? (S.art2Off ? `World graphics: basic (${S.art2Off})` : 'World graphics: new renderer starting...') : 'World graphics: basic (?art=1 in the address)';
  for (const el of $('s-gfxbox').querySelectorAll('[data-g]')) {
    const v = gfx[el.dataset.g];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
  }
}
// back to the game you left (the city kept running while you were on the title screen)
$('t-resume').onclick = () => {
  if (!S.welcomed) { $('t-resume').classList.add('hidden'); return; }
  $('t-resume').classList.add('hidden');
  $('title').classList.add('hidden'); $('hud').classList.remove('hidden');
  S.playing = true;
  S.inputMuteUntil = performance.now() + 300;
};

// ---- fullscreen, landscape tip, settings ------------------------------------------------------
const fsSupported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
// auto: on its own as play starts (where it can't - an iPhone - nothing is said; the tip is for a tap on the button)
function toggleFullscreen(force, auto = false) {
  const want = force ?? !isFullscreen();
  if (!fsSupported) {
    if (!auto) S.hud?.toast('This browser can\'t go fullscreen from a page. On iPhone: Share → Add to Home Screen, then open City Life Auto from your home screen.', 'info');
    return;
  }
  const el = document.documentElement;
  if (want && !isFullscreen()) {
    const req = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen();
    Promise.resolve(req).then(followRotation).catch(() => {});
  } else if (!want && isFullscreen()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
}
$('t-fs').onclick = () => toggleFullscreen();
// Settings > Graphics: a plain switch that shows whether you're in fullscreen now (F11 and Esc move it too; the owner, 11-17)
$('s-fsnow').onchange = (e) => { toggleFullscreen(e.target.checked); setTimeout(() => { $('s-fsnow').checked = isFullscreen(); }, 600); };   // (refused: the switch goes back)
$('s-fsnow').checked = isFullscreen();
// the HUD's row: MENU (the hub on its last tab), PHONE, MAP - each closes the hub when it's on that tab
$('b-map').onclick = () => { if (S.playing) hubToggle('map'); };
$('b-phone').onclick = () => { if (S.playing) hubToggle('phone'); };
$('b-chat').onclick = () => { if (S.playing && !S.practice) launchCall('chatbtn'); };   // (chat: client/chat.js - the sheet, or away again)
$('b-bag').onclick = () => { if (S.playing) toggleBag(); };   // (the bag on the HUD's row, I - pre-beta quick wins)
$('b-emo').onclick = () => { if (S.playing && !S.practice) launchCall('emotes'); };   // (the emotes beside it on a desktop: the picker, as B - client/emotes.js)
// the thumb's chat button (touch): a tap the sheet; the emote button beside it: a tap the emote picker (client/emotes.js)
$('b-talk').onclick = () => { if (S.playing && !S.practice) launchCall('chatbtn'); };
$('b-emote').onclick = () => { if (S.playing && !S.practice) launchCall('emotes'); };
for (const id of ['b-talk', 'b-emote']) $(id).addEventListener('pointerdown', (e) => e.stopPropagation());   // (not the move stick's touch)
$('b-dev').onclick = () => { if (!S.playing) return; sfx('click', 0.6); if (topOverlay() === 'dev') closeOverlay('dev'); else openDebug(); };
$('b-menu').onclick = () => { if (!S.playing) return; if (inHub()) closeHub(); else openHub('pause'); };
$('ph-back').onclick = () => phone.back();
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { document.body.classList.toggle('fs', isFullscreen()); $('s-fsnow').checked = isFullscreen(); if (isFullscreen()) followRotation(); setTimeout(onResize, 50); });   // (older iPad Safari: the prefixed one)

// Let the phone rotate freely, even in fullscreen and in the installed app. 'any' follows the
// rotation sensor and overrides an older landscape-only install (Android only refreshes an installed
// app's settings after a day or so). Browsers that refuse orientation locking just ignore this.
function followRotation() {
  const o = screen.orientation;
  if (!o || !o.lock) return;
  o.lock('any').catch(() => { try { o.unlock(); } catch { /* not allowed here */ } });
}
if (matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches) followRotation();

// ---- installable app (PWA): its own manifest id + scope /city-life-auto/, so it installs
// separately from the other deadbaron.com games -----------------------------------------------
const standalone = matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
document.body.classList.toggle('installed', standalone);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // main.js is imported by boot.js, often after the load event already fired
  const reg = () => navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  if (document.readyState === 'complete') reg(); else addEventListener('load', reg);
}
// Install flow. Chrome only fires beforeinstallprompt when it thinks the app isn't installed, and
// after an uninstall it can keep that belief for a while (stale WebAPK record, old service worker).
// So the install button is always there outside the app: it uses the native prompt when Chrome
// offers one, otherwise it opens a help sheet with the manual steps plus a "Repair install" that
// wipes only this game's service worker + caches (never the other deadbaron.com games).
let installEvt = null;
let relatedInstalled = false;
if (!standalone) $('t-install').classList.remove('hidden');
if (!standalone && navigator.getInstalledRelatedApps) {
  navigator.getInstalledRelatedApps().then((apps) => { relatedInstalled = apps.some((a) => a.platform === 'webapp'); }).catch(() => {});
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; relatedInstalled = false; if (!standalone) $('t-install').classList.remove('hidden'); });
addEventListener('appinstalled', () => { installEvt = null; relatedInstalled = true; closeOverlay('install'); S.hud?.toast('City Life Auto is installed - open it from your home screen.', 'good'); });

function openInstall() {
  if (installEvt && !relatedInstalled) { nativeInstall(); return; }
  $('i-sub').textContent = relatedInstalled
    ? 'Your browser reports City Life Auto as already installed - open it from your home screen / app list.'
    : 'Your browser didn’t offer its install prompt, so here are the steps.';
  // (the steps and Repair install: client/installhelp.js, loaded the first time - the sheet opens once it's here)
  installHelp().then((m) => {
    $('i-body').innerHTML = m.installSteps() + m.stuckSteps();
    $('i-go').classList.toggle('hidden', !installEvt);
    if (topOverlay() !== 'install') openOverlay('install');
  }).catch((e) => console.warn('[install]', e));
}
let installP = null;
const installHelp = () => (installP ||= import('./installhelp.js').catch((e) => { installP = null; throw e; }));
function repairInstall() { installHelp().then((m) => m.repairInstall()).catch((e) => console.warn('[install]', e)); }
async function nativeInstall() {
  const evt = installEvt;
  if (!evt) return;
  installEvt = null;
  evt.prompt();
  try { await evt.userChoice; } catch { /* dismissed */ }
  closeOverlay('install');
}
// ---- Start fresh (task #413): Settings (under Repair install) and the debug menu, pressed twice - the first press arms
// it, with a warning, for a few seconds; the second asks the server to delete this character for good (only ever your own:
// server players.js wipeAccount), then this browser forgets everything it kept for the game (the cla.* keys - never
// another game's on the same site; the kept city and art stay, they're only caches) and reloads as a brand-new player:
// the title, the graphics choice, the character creator.
const FRESH_ARM_MS = 5000;
function freshPress(b, say) {
  if (!(performance.now() - Number(b.dataset.armed || -1e9) < FRESH_ARM_MS)) {
    b.dataset.label ||= b.textContent; b.dataset.armed = String(performance.now()); b.classList.add('armed');
    b.textContent = '⚠ Press again to erase your character for good';
    say('This deletes your character for good: your money and bank, homes, cars, clothes, weapons, record - everything. It can\'t be undone. Press again within 5 seconds to go ahead.');
    clearTimeout(b.freshT); b.freshT = setTimeout(() => { freshDisarm(b); say(''); }, FRESH_ARM_MS);
    return;
  }
  freshDisarm(b);
  if (S.practice) { say('Start fresh erases your online character: reload the page to leave offline practice first.'); return; }
  if (!S.welcomed || !S.ws) { say('Not connected to the city right now - try again once it says Signed in.'); return; }
  say('Erasing your character...');
  S.wipeSay = say;
  send({ t: 'wipe' });
  clearTimeout(S.wipeT); S.wipeT = setTimeout(() => { if (S.wipeSay) { S.wipeSay = null; say('The city didn\'t answer - nothing was erased. Try again.'); } }, 8000);
}
function freshDisarm(b) { delete b.dataset.armed; b.classList.remove('armed'); if (b.dataset.label) b.textContent = b.dataset.label; clearTimeout(b.freshT); }
// the server erased the character ({ t: 'wiped' }): no reconnecting with the old token - forget it all and start over
// keep: the account outlived its character (server players.js wipeAccount) - the page keeps its token for it
function freshDone(keep) {
  S.wipeSay = null; clearTimeout(S.wipeT);
  const ws = S.ws; S.ws = null; S.token = null; S.welcomed = false;
  try { if (ws) ws.close(); } catch { /* closing */ }
  for (const k of ['localStorage', 'sessionStorage']) {
    try { const st = window[k]; for (const key of Object.keys(st)) if (key.startsWith('cla.') && !(keep && (key === 'cla.gate' || key === 'cla.dm'))) st.removeItem(key); } catch { /* storage blocked */ }
  }
  if (typeof keep === 'string') { try { localStorage.setItem(TOKEN_KEY, keep); } catch { /* storage blocked */ } }
  location.replace(location.pathname + location.search);
}
$('s-fresh').onclick = () => freshPress($('s-fresh'), (t) => { $('s-fresh-msg').textContent = t; });
$('t-install').onclick = openInstall;
$('s-install').onclick = openInstall;
$('i-go').onclick = nativeInstall;
$('s-repair').onclick = repairInstall;
$('i-repair').onclick = repairInstall;
if (standalone) $('s-install').classList.add('hidden');
// drop the one-off ?fresh= marker so it doesn't stick to bookmarks
if (new URLSearchParams(location.search).has('fresh')) { const u = new URL(location.href); u.searchParams.delete('fresh'); history.replaceState(null, '', u.href); }


// ---- overlays: pause menu, settings, controls, dev panel - all navigable with a gamepad --------
// Start (or Esc) opens the pause menu; D-pad / left stick moves, A selects, left/right changes a
// setting, B goes back. Mouse and touch just click.
const overlays = [];
let ovFocus = 0;
function topOverlay() { return overlays[overlays.length - 1] || null; }
function openOverlay(id) {
  if (topOverlay() === id) return;
  if (id === 'settings') { syncSettings(); syncAccount(); }
  if (id === 'players' || id === 'bigmap' || id === 'dev') requestPlayers();
  if (id === 'bigmap') requestTransit();
  if (id === 'players' && S.welcomed) send({ t: 'phone', a: 'crew' });   // (the People tab: your crew)
  overlays.push(id);
  $(id).classList.remove('hidden');
  syncHub();
  if (id === 'settings' || id === 'players') loadHub().then((h) => { if (topOverlay() !== id) return; if (id === 'settings') h.settings(); else { h.people(); renderPlayers(); } }).catch((e) => console.warn('[hub]', e));
  if (id === 'inv') bag.show();
  if (id === 'dev') $('dev').classList.add('as-overlay');
  if (id === 'bigmap') S.bigmap = true;
  if (id === 'phone' && S.welcomed) send({ t: 'phone', a: 'out', on: true });   // (your phone in your hand for everyone: server phone.js)
  ovFocus = startFocus(); focusOverlay();
  if (id === 'dev' && S.devNav) S.devNav.opened();   // (its home page, laid out for what you hold: client/devmenu.js)
}
function startFocus() { return 0; }   // (a screen's first line; the hub's head is the mouse's and the finger's - Esc and B are back)
function closeOverlay(id = topOverlay()) {
  if (!id) return;
  const i = overlays.lastIndexOf(id);
  if (i >= 0) overlays.splice(i, 1);
  $(id).classList.add('hidden');
  if (id === 'inv') bag.hide();
  if (id === 'signin' && S.launch) S.launch.acc.closePanel();   // (client/account.js: its panel and its pad off with the screen)
  if (id === 'dev') $('dev').classList.remove('as-overlay');
  if (id === 'arrival' && FT) FT.closed();   // (Esc or B out of the arrival: skipped - client/ftue.js)
  if (id === 'arcade' && S.arcadeMod) S.arcadeMod.stop();   // (the cabinet left: the score so far goes in)
  if (id === 'settings' && S.afterSettings) { const g2 = S.afterSettings; S.afterSettings = null; settings.gfxPreset ||= gfx.preset; setTimeout(g2, 0); }
  if (id === 'bigmap') { S.bigmap = false; if (S.hud) S.hud.mapFilter = null; }
  if (id === 'phone' && S.welcomed) send({ t: 'phone', a: 'out', on: false });
  syncHub();
  S.inputMuteUntil = performance.now() + 300; // the A press that closed the menu shouldn't roll you
  ovFocus = 0; focusOverlay();
}
function focusables() {
  const id = topOverlay();
  if (!id) return [];
  return [...$(id).querySelectorAll('button, select, input, textarea')].filter((el) => !el.disabled && el.offsetParent !== null && !el.classList.contains('x'));
}
function menuKey(k) {
  const f = focusables();
  if (!f.length) return false;
  const el = f[(ovFocus + f.length) % f.length];
  if (k === 'ArrowUp' || k === 'KeyW') { ovFocus--; focusOverlay(); return true; }
  if (k === 'ArrowDown' || k === 'KeyS') { ovFocus++; focusOverlay(); return true; }
  if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'KeyA' || k === 'KeyD') {
    const d = k === 'ArrowLeft' || k === 'KeyA' ? -1 : 1;
    if (el.tagName === 'SELECT') { el.selectedIndex = (el.selectedIndex + d + el.options.length) % el.options.length; el.dispatchEvent(new Event('change')); return true; }
    if (el.type === 'checkbox') { el.checked = d > 0; el.dispatchEvent(new Event('change')); return true; }
    if (el.type === 'range') { el.value = String(Number(el.value) + d * (Number(el.step) || 5)); el.dispatchEvent(new Event('input')); return true; }   // (the volume sliders)
    const j = padStep(f, el, d, 0);
    if (j >= 0) { ovFocus = j; focusOverlay(); return true; }
    return false;
  }
  if (k === 'Enter' || k === 'Space' || k === 'KeyE') {
    if (el.tagName === 'SELECT') { el.selectedIndex = (el.selectedIndex + 1) % el.options.length; el.dispatchEvent(new Event('change')); }
    else if (el.type === 'checkbox') { el.checked = !el.checked; el.dispatchEvent(new Event('change')); }
    else el.click();
    return true;
  }
  return false;
}
// the button nearest `el` going (dx, dy) among `f` (its index; -1 if none that way)
function padStep(f, el, dx, dy) {
  const r0 = el.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
  let best = -1, bs = Infinity;
  f.forEach((q, i) => {
    if (q === el) return;
    const r = q.getBoundingClientRect(), ex = r.left + r.width / 2, ey = r.top + r.height / 2, along = dx ? (ex - cx) * dx : (ey - cy) * dy;
    if (along <= 4 || !r.width) return;
    const ov = dx ? r.bottom > r0.top + 3 && r.top < r0.bottom - 3 : r.right > r0.left + 3 && r.left < r0.right - 3;
    const sc = along + (dx ? Math.abs(ey - cy) : Math.abs(ex - cx)) * (ov ? 0.3 : 2.5) + (ov ? 0 : 60);
    if (sc < bs) { bs = sc; best = i; }
  });
  return best;
}
function focusOverlay() {
  document.querySelectorAll('.pfocus').forEach((el) => el.classList.remove('pfocus'));
  const f = focusables();
  if (!f.length) return;
  ovFocus = (ovFocus + f.length) % f.length;
  const el = f[ovFocus];
  if (input.device === 'touch') return;   // (a finger needs no focus ring: it would read as the picked tab)
  (el.closest('.srow') || el).classList.add('pfocus');
  el.scrollIntoView({ block: 'nearest' });
}
function overlayPad() {
  if (!topOverlay()) return false;
  if (S.launch && (S.launch.chat.padActive() || ((topOverlay() === 'signin' || topOverlay() === 'gate') && S.launch.acc.padActive()))) return false;   // (a pad's keys, the account panel or the gate: launchPad)
  if (topOverlay() === 'creator' && S.creator) return S.creator.pad(input);
  if (topOverlay() === 'dev' && S.devNav) return S.devNav.pad(input);   // (the debug menu moves between its buttons as they sit: client/devmenu.js)
  const f = focusables();
  const el = f[ovFocus];
  if (HUB_IDS.includes(topOverlay()) && input.menuTab && S.playing) { hubStep(input.menuTab); return true; }   // (LB / RB: the hub's screens)
  if (HUB_IDS.includes(topOverlay()) && input.menuBack) { hubBack(); return true; }   // (B: one step back, as Esc and the head's back)
  if (topOverlay() === 'inv' && bagMod && bagMod.pad(input)) return true;   // (the Inventory: LT / RT its tabs, X equip or wear, Y drop - client/bag.js)
  if (topOverlay() === 'gate' && input.menuBack) return true;   // (the first-launch gate is answered, not backed out of)
  if (topOverlay() === 'bigmap' && input.padY) { mapMarkCentre(); return true; }
  if (topOverlay() === 'bigmap' && input.menuLR && el && (el.classList.contains('bm-catname') || el.classList.contains('bm-chip'))) { const id = el.dataset.group || el.dataset.toggle; mapwp.toggle(id); return true; }
  // up and down, left and right: to the nearest button that way as they sit (a grid of apps, a row of tabs); up or
  // down past the end wraps round the list; a choice box or a tick box takes left and right for itself
  const ownLR = el && (el.tagName === 'SELECT' || el.type === 'checkbox');
  if (input.menuNav || (input.menuLR && !ownLR)) {
    const k = el ? padStep(f, el, input.menuNav ? 0 : input.menuLR, input.menuNav) : -1;
    if (k >= 0) ovFocus = k; else if (input.menuNav) ovFocus = el ? (input.menuNav > 0 ? 0 : f.length - 1) : ovFocus + input.menuNav;
    focusOverlay();
  }
  if (el && input.menuLR) {
    if (el.tagName === 'SELECT') { el.selectedIndex = (el.selectedIndex + input.menuLR + el.options.length) % el.options.length; el.dispatchEvent(new Event('change')); }
    else if (el.type === 'checkbox') { el.checked = input.menuLR > 0; el.dispatchEvent(new Event('change')); }
  }
  if (el && input.menuSelect) {
    if (el.tagName === 'SELECT') { el.selectedIndex = (el.selectedIndex + 1) % el.options.length; el.dispatchEvent(new Event('change')); }
    else if (el.type === 'checkbox') { el.checked = !el.checked; el.dispatchEvent(new Event('change')); }
    else el.click();
  }
  if (input.menuBack) closeOverlay();
  if (input.padStart) { stopLogoff(true); while (topOverlay() && topOverlay() !== 'gate') closeOverlay(); }
  return true;
}
// Title screen with a gamepad: D-pad / stick between the buttons, A (or Start) to press.
let titleFocus = -1;
function titlePad() {
  if ($('title').classList.contains('hidden')) return;
  const btns = [...document.querySelectorAll('#title button')].filter((b) => !b.disabled && b.offsetParent !== null);
  if (!btns.length) return;
  if (titleFocus < 0) {
    if (input.device !== 'gamepad') return;
    titleFocus = 0; markTitle(btns); return; // highlight PLAY as soon as a pad is in use
  }
  if (input.menuNav || input.menuLR) titleFocus = (titleFocus + (input.menuNav || input.menuLR) + btns.length) % btns.length;
  titleFocus = Math.min(titleFocus, btns.length - 1);
  markTitle(btns);
  if (input.menuSelect || input.padStart) btns[titleFocus].click();
}
function markTitle(btns) {
  document.querySelectorAll('#title .pfocus').forEach((b) => b.classList.remove('pfocus'));
  btns[Math.max(0, titleFocus)].classList.add('pfocus');
}

function syncSettings() {
  $('s-kbdrive').value = settings.kbDrive;
  $('s-paddrive').value = settings.padDrive || 'triggers';
  $('s-edgefire').checked = settings.touchEdgeFire;
  $('s-padfire').checked = settings.padStickFire;
  $('s-blade').value = String((S.me && S.me.blade) | 0); $('s-blade').disabled = !S.welcomed;   // (kept with your character: the server's)
  $('s-safety').checked = !!(S.me && S.me.safety); $('s-safety').disabled = !S.welcomed;   // (Safety mode: the server's too - server/systems/safety.js)
  $('s-vibrate').checked = settings.vibrate;
  $('s-shopmarks').checked = settings.shopMarks !== false;
  $('s-tips').checked = !(S.me && S.me.tips === 0); $('s-tips').disabled = !S.welcomed;   // (First-time tips: the server's - server/systems/ftue.js)
  $('s-autofs').checked = settings.autoFullscreen !== false;
  syncGfxPanel();
  $('s-diag').checked = diag.on;
  $('s-smooth').checked = settings.smooth !== false;
  soundSettingsUi($('s-soundbox'));
}
// Account transfer: the login token is the account. Copy it here, paste it on another device;
// the one it replaces is kept so a wrong paste can be undone.
const PREV_TOKEN_KEY = TOKEN_KEY + '.prev';
const codeMsg = (t) => { $('s-code-msg').textContent = t; };
function syncAccount() {
  $('s-name-in').value = (S.me && S.me.name) || ''; $('s-name-msg').textContent = '';
  let prev = null;
  try { prev = localStorage.getItem(PREV_TOKEN_KEY); } catch { prev = null; }
  $('s-code-back').classList.toggle('hidden', !prev || prev === S.token);
  codeMsg('');
}
$('s-code-copy').onclick = async () => {
  if (!S.token) { codeMsg('Play online once first - your character gets its code then.'); return; }
  try { await navigator.clipboard.writeText(S.token); codeMsg('Copied. Paste it into Settings on your other device. Keep it private: whoever has it plays as you.'); }
  catch { $('s-code-in').value = S.token; $('s-code-in').select(); codeMsg('Copy the code from the box above (it\'s selected). Keep it private.'); }
};
function switchAccount(token, note) {
  try { if (S.token && S.token !== token) localStorage.setItem(PREV_TOKEN_KEY, S.token); localStorage.setItem(TOKEN_KEY, token); }
  catch { codeMsg('This browser blocks storage, so the code cannot be saved here.'); return; }
  codeMsg(note);
  setTimeout(() => location.reload(), 700);
}
$('s-code-use').onclick = () => {
  const t = $('s-code-in').value.trim();
  if (!/^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/.test(t)) { codeMsg('That doesn\'t look like a transfer code.'); return; }
  if (t === S.token) { codeMsg('That\'s the character you\'re already playing.'); return; }
  switchAccount(t, 'Switching character...');
};
// your name (the server checks it again, keeps it unique and says how it went: players.js rename)
$('s-name-use').onclick = () => {
  const st = S.launch && S.launch.acc && S.launch.acc.accountState ? S.launch.acc.accountState() : null;
  const r = cleanName($('s-name-in').value, { owner: !!(st && st.role === 'owner') });
  if (r.err) { $('s-name-msg').textContent = r.err; return; }
  if (!S.playing) { $('s-name-msg').textContent = 'Play online first - then you can change it here.'; return; }
  send({ t: 'name', name: r.name });
  $('s-name-msg').textContent = `Asked for ${r.name}...`;
};
$('s-code-back').onclick = () => {
  let prev = null;
  try { prev = localStorage.getItem(PREV_TOKEN_KEY); } catch { prev = null; }
  if (prev) switchAccount(prev, 'Going back to your previous character...');
};

// the hints along the bottom: [glyph, what it does] - 'pad:A' a pad button, 'key:M' a key, else a word
function footHints(list) {
  return list.map(([k, what]) => {
    const g = k.startsWith('pad:') ? `<span class="g-pad pad-${k.slice(4).toLowerCase()}">${k.slice(4)}</span>` : k.startsWith('key:') ? `<span class="g-key">${k.slice(4)}</span>` : `<b>${k}</b>`;
    return `<span class="hint">${g} ${what}</span>`;
  }).join('');
}
for (const x of document.querySelectorAll('.overlay [data-close]')) x.onclick = () => closeOverlay(x.closest('.overlay').id);
$('arc-x').onclick = () => { if (topOverlay() === 'arcade') closeOverlay('arcade'); };   // (the mini-games' way out on touch: index.html #arc-x)
$('devpw').addEventListener('click', (e) => { if (e.target.id === 'devpw') closeOverlay('devpw'); });
$('s-kbdrive').onchange = (e) => { settings.kbDrive = e.target.value; saveSettings(); };
$('s-paddrive').onchange = (e) => { settings.padDrive = e.target.value; saveSettings(); };
$('s-edgefire').onchange = (e) => { settings.touchEdgeFire = e.target.checked; saveSettings(); input.showFireToggle?.(); };
$('s-padfire').onchange = (e) => { settings.padStickFire = e.target.checked; saveSettings(); };
// the plasma blade's colour (task #411): kept with your character, so it's the server's to keep (server looks.js setBlade)
$('s-blade').innerHTML = BLADE_COLORS.map((b, i) => `<option value="${i}">${b.name}${i ? '' : ' (its own)'}</option>`).join('');
$('s-blade').onchange = (e) => { if (S.welcomed) send({ t: 'look', a: 'blade', c: Number(e.target.value) }); };
$('s-safety').onchange = (e) => { if (S.welcomed) send({ t: 'safety', on: e.target.checked }); };
$('s-vibrate').onchange = (e) => { settings.vibrate = e.target.checked; saveSettings(); };
$('s-shopmarks').onchange = (e) => { settings.shopMarks = e.target.checked; saveSettings(); };
$('s-tips').onchange = (e) => { if (S.welcomed) send({ t: 'intro', a: 'tipset', on: e.target.checked }); };
$('s-autofs').onchange = (e) => { settings.autoFullscreen = e.target.checked; saveSettings(); };
$('s-diag').onchange = (e) => { settings.diag = e.target.checked; diag.on = e.target.checked; saveSettings(); if (!diag.on && diag.el) { diag.el.remove(); diag.el = null; } };
$('s-smooth').onchange = (e) => { settings.smooth = e.target.checked; saveSettings(); if (!settings.smooth && GOV.scale !== 1) { GOV.scale = 1; onResize(); } };
// graphics: high on desktops, medium on phones and tablets unless chosen
function gfxQuality() { return gfx.lighting; }
$('t-settings').onclick = () => openOverlay('settings');

const openMap = () => toggleMap(true);   // (the debug menu's teleport: "Anywhere: the world map")
function toggleMap(on) {
  $('bm-tp').classList.add('hidden');
  if (on) {
    if (topOverlay() !== 'bigmap') openOverlay('bigmap');
    $('bigmap-hint').innerHTML = footHints(input.device === 'touch' ? [['Pinch', 'zoom'], ['Drag', 'look around'], ['Tap', 'set a waypoint']]
      : input.device === 'gamepad' ? [['pad:A', 'Select'], ['pad:B', 'Back'], ['pad:Y', 'Set waypoint'], ['RT / LT', 'Zoom'], ['R stick', 'Look around']]
        : [['Click', 'set a waypoint'], ['Wheel', 'zoom'], ['Drag', 'look around'], ['key:C', 'find me'], ['key:M', 'close']]);
    // the map's own module, the first time (client/worldmap.js: kept out of the page's first load)
    if (S.hud && !S.hud.worldmap) {
      import('./worldmap.js').then((M) => { if (S.hud && !S.hud.worldmap) { S.hud.worldmap = M.createWorldMap(S.map); const me = selfPos(); S.hud.centerMap(me.x, me.y); } }).catch((e) => console.warn('[map]', e));
    }
    if (S.hud && S.hud.mapView) { S.hud.resetMap(); const me = selfPos(); S.hud.centerMap(me.x, me.y); }
    mapwp.open();
  } else if (overlays.includes('bigmap')) closeOverlay('bigmap');
}
// the zoom and find-me buttons on the map
for (const b of document.querySelectorAll('.bm-zoom [data-z]')) b.onclick = () => { const z = b.dataset.z; if (z === 'me') mapFindMe(); else if (S.hud) S.hud.zoomMap(z === '+' ? 1.6 : 1 / 1.6); };
function mapFindMe() { if (!S.hud || !S.hud.mapView) return; const me = selfPos(); if (S.hud.mapView.z < 2.5) S.hud.zoomMap(3 / S.hud.mapView.z); S.hud.centerMap(me.x, me.y); }
// a waypoint where the cross in the middle of the map is (a pad's Y, the panel's Set Waypoint): snapped to a place there
function mapMarkCentre() {
  const wm = S.hud && S.hud.worldmap, c = $('bigmap-c');
  if (!wm) return;
  markAt(c.clientWidth / 2, c.clientHeight / 2);
}
function markAt(sx, sy) {
  const wm = S.hud.worldmap;
  const hit = wm.hitAt(sx, sy), [x, y] = wm.toWorld(sx, sy);
  const label = hit ? hit.label || 'Marked spot' : 'Marked spot';
  S.waypoint = { x: hit ? hit.x : x, y: hit ? hit.y : y, label }; S.hud.waypoint = S.waypoint;
  S.hud.toast(`Waypoint set: ${label}`, 'info');
  sfx('click', 0.6);
  mapwp.refresh();
  $('bm-tp').classList.toggle('hidden', !S.dev);   // (debug: anywhere on the whole world's map - the owner, 10-16: "Teleport anywhere: a real map")
}
// (debug) to the waypoint just set on the map: the server finds the ground there (dev.js tp, snap)
$('bm-tp').onclick = () => { if (!S.dev || !S.waypoint) return; send({ t: 'dev', c: 'tp', x: Math.round(S.waypoint.x), y: Math.round(S.waypoint.y), snap: true }); $('bm-tp').classList.add('hidden'); toggleMap(false); };
// Zoom and look around the map: mouse wheel / pinch zooms about the pointer, dragging pans, the
// + / - / ⌖ buttons (and + - C keys, LT / RT and the right stick on a pad) do the same.
const mapPtrs = new Map();
let mapDrag = null, mapDragged = false;
const mapPos = (e) => { const r = $('bigmap-c').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
$('bigmap-c').addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = mapPos(e); S.hud && S.hud.zoomMap(Math.pow(1.0015, -e.deltaY), x, y); }, { passive: false });
$('bigmap-c').addEventListener('pointerdown', (e) => {
  try { $('bigmap-c').setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer tracks */ }
  mapPtrs.set(e.pointerId, mapPos(e));
  if (mapPtrs.size === 1) { mapDrag = mapPos(e); mapDragged = false; }
});
$('bigmap-c').addEventListener('pointermove', (e) => {
  if (!mapPtrs.has(e.pointerId) || !S.hud) return;
  const prev = mapPtrs.get(e.pointerId), cur = mapPos(e);
  if (mapPtrs.size >= 2) { // pinch: zoom about the middle of the two fingers, and pan with it
    const [a, b] = [...mapPtrs.entries()].map(([id, p]) => (id === e.pointerId ? cur : p));
    const [o] = [...mapPtrs.entries()].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    const d0 = Math.hypot(prev[0] - o[0], prev[1] - o[1]), d1 = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (d0 > 10) S.hud.zoomMap(d1 / d0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    S.hud.panMap((cur[0] - prev[0]) / 2, (cur[1] - prev[1]) / 2);
    mapDragged = true;
  } else if (mapDrag) {
    if (Math.hypot(cur[0] - mapDrag[0], cur[1] - mapDrag[1]) > 6) mapDragged = true;
    if (mapDragged) S.hud.panMap(cur[0] - prev[0], cur[1] - prev[1]);
  }
  mapPtrs.set(e.pointerId, cur);
});
const mapUp = (e) => { mapPtrs.delete(e.pointerId); if (!mapPtrs.size) mapDrag = null; };
$('bigmap-c').addEventListener('pointerup', mapUp);
$('bigmap-c').addEventListener('pointercancel', mapUp);
// on a pad: RT zooms in, LT out, the right stick looks around
function padMapLook(dt) {
  const a = input.padAxes;
  if (!a || !S.hud || !S.hud.mapView) return;
  if (a.rt || a.lt) S.hud.zoomMap(Math.pow(2.2, (a.rt - a.lt) * dt));
  if (a.rx || a.ry) S.hud.panMap(-a.rx * 700 * dt, -a.ry * 700 * dt);
}
$('bigmap-c').onclick = (e) => {
  if (mapDragged) { mapDragged = false; return; } // that was a drag or a pinch, not a tap
  if (!S.hud || !S.hud.worldmap) return;
  const r = $('bigmap-c').getBoundingClientRect();
  markAt(e.clientX - r.left, e.clientY - r.top);   // (on a place's icon: that place, by name)
};
$('radar').onclick = () => { if (S.playing) toggleMap(true); };
// on touch the weapon box is a button too: a tap takes out the next weapon, holding it opens the picker
{ const wb = $('weapon'); const tap = () => { if (S.playing) virtualTap('nextw'); }; tapHold(wb, tap, () => { if (S.playing) openWeaponPick(); }); }
// the weapon plate's quick weapons (UI-9, the HUD concepts UIC-11/12): a click takes that one out (its number key does too)
{ const q = $('qbar'); if (q) q.addEventListener('pointerup', (e) => { const b = e.target.closest('.qb[data-i]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const id = S.me && S.me.quick && S.me.quick[+b.dataset.i]; if (S.playing && id && (S.me.inv[id] || 0) > 0) send({ t: 'inv', a: 'use', id }); }); }   // (N7: the quick bar - client/hud.js quickBar)
{ const q = $('w-quick'); const pick = (e) => { const b = e.target.closest('.wq'); if (!b) return; e.preventDefault(); e.stopPropagation(); if (S.playing && S.me) send({ t: 'weapon', id: b.dataset.w }); };
  q.addEventListener('mousedown', pick); q.addEventListener('touchstart', pick, { passive: false }); q.addEventListener('mouseup', (e) => e.stopPropagation()); q.addEventListener('touchend', (e) => e.stopPropagation()); }
$('radar').addEventListener('touchstart', (e) => { e.preventDefault(); if (S.playing) toggleMap(true); }, { passive: false });

// ---------------------------------------------------------------------------
// Rendering
let W = 0, H = 0, DPR = 1;
// (the frame record and the sharpness governor: see "smooth first" below - declared here, onResize reads GOV)
const FR = { t: new Float32Array(240), at: new Float64Array(240), w: new Float32Array(240), n: 0, cur: -1 };   // (each frame drawn: the time since the one before, when, and the page's own work in it - ms)
const GOV = { scale: 1, base: 1, next: 0, slow: 0, fast: 0, need: 6, tried: null, rest: 0, steps: 0, fails: 0, light: 0, lightNo: false, upAt: 0, L: { hot: 0, cool: 0, on: false } };   // (L: frames late with nothing left to give - gfx.js lateStep)
// a desktop's screens scale with the window (style.css --zk: zoom on the panels): 1.25 at 768 px tall, 1.6 at 1080
function uiScale(w, h) { return Math.round(Math.min(1.6, Math.max(1, Math.min(h / 615, w / 1090))) * 20) / 20; }
function onResize() {
  document.documentElement.style.setProperty('--zk', String(uiScale(innerWidth, innerHeight)));
  // A 4K TV reports a pixel ratio of 2, which made a console draw every pass at 3840x2160 until
  // its graphics memory ran out. Lower settings and consoles draw at fewer pixels (the art is
  // pixel art: it barely shows), and nothing ever renders more than ~2.5 megapixels.
  const base = renderDpr(window.devicePixelRatio || 1, innerWidth, innerHeight, gfx.resolution, IS_CONSOLE);
  DPR = Math.max(0.5, base * GOV.scale);   // (eased off while the frame rate can't keep up: govern below)
  GOV.base = base;
  const nw = innerWidth, nh = innerHeight;
  if (nw === W && nh === H && canvas.width === Math.round(W * DPR)) return;
  W = nw; H = nh;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  if (S.art2) S.art2.resize(W, H, DPR);
  document.body.classList.toggle('portrait', H > W);
  edgeWarnState = -1;   // (the warning fitted to the new width)
  sendView();
}
// Tell the server how much world this screen shows at rest, so it spawns things just out of
// sight and sends them before they scroll into view.
function sendView() {
  if (!W || !H) return;
  const z = baseZoom();
  send({ t: 'view', hw: Math.round(W / 2 / z), hh: Math.round(H / 2 / z) });
}
addEventListener('resize', onResize);

// ---- graphics memory lost ------------------------------------------------------------------------
// When the browser runs out of graphics memory (consoles and old phones mostly) it throws away the
// canvases: everything we drew and cached goes blank. Rather than limp on with a blank or
// half-drawn screen, step the graphics setting down one notch and reload (the server keeps your
// place; you're straight back in).
// (12-07, the owner's sister's iPhone "keeps kicking her out": a phone takes a page's graphics away in the background,
// which is no shortage of memory - no lighter graphics for that, and either way the reload comes back into the game
// (RESUME_KEY), not to the title; three in two minutes and it stops reloading)
function graphicsLost(why) {
  if (S.gfxLost) return;
  S.gfxLost = true;
  diag.lost++;
  const q = gfx.preset, away = document.hidden || performance.now() - (S.visibleAt ?? -1e9) < 5000, now = Date.now();
  let n = 1;
  try { const w = JSON.parse(sessionStorage.getItem('cla.gfxLost') || 'null'); if (w && now - w.at < 120000) n += w.n || 1; } catch { /* blocked */ }
  reportError('gfxlost', `${why}${away ? ' away' : ''} ${q} ${n}`);   // (the console's list says whose and how often)
  if (n > 3) { if (S.hud) S.hud.toast('The graphics keep being lost - close other apps and reload the page.', 'warn'); return; }
  if (!away) stepDown();
  try { sessionStorage.setItem('cla.gfxLost', JSON.stringify({ why, q, at: now, n, away })); } catch { /* blocked */ }
  if (S.playing) resumeMark(1);
  titleWhy(`gfx-${why}`);
  if (S.hud) S.hud.toast(away ? 'Getting the picture back...' : 'Graphics memory ran out - reloading with lighter graphics...', 'warn');
  setTimeout(() => location.reload(), away ? 300 : 1200);
}
canvas.addEventListener('contextlost', (e) => { e.preventDefault(); graphicsLost('contextlost'); });
setInterval(() => { if (typeof g.isContextLost === 'function' && g.isContextLost()) graphicsLost('watchdog'); }, 2000);
try {
  const was = JSON.parse(sessionStorage.getItem('cla.gfxLost') || 'null');
  if (was && !was.away && !was.told && Date.now() - was.at < 60000) { was.told = 1; sessionStorage.setItem('cla.gfxLost', JSON.stringify(was)); setTimeout(() => S.hud && S.hud.toast(`Graphics were lowered to ${PRESET_NAMES[gfx.preset]} after the screen lost its graphics memory (Settings to change).`, 'info'), 4000); }
} catch { /* blocked */ }

// ---- smooth first: when the picture is what holds the frames back (gfx.js governStep: slow frames while the page's own
// work is under half of their time and no art is loading) the lights go to half size, then the render size steps down
// 15% at a time (never below a pixel a CSS pixel), and back up when there's room; a step that doesn't help is undone and
// waits a minute before trying again (two, four... ten). Settings → "Keep it smooth" turns it off.
function frameRecord(dtMs, nowMs) { const i = FR.n++ % 240; FR.t[i] = dtMs; FR.at[i] = nowMs; FR.w[i] = 0; FR.cur = i; }
// the lights at half size (art2/game/lightgame.js halfX) or not: the governor's step (gfx.js governStep). A phone's or a
// tablet's are at half size from the start (lightHalfDevice below; the renderer is made that way: engine.js halfLight)
function lightHalfDevice() { return lightHalf(getDevice().kind, location.search); }
function govLight(on) { const L = S.art2 && S.art2.E && S.art2.E.light; if (L) L.halfX = !!on || lightHalfDevice(); S.govLight = on ? 1 : 0; }
function framePct(p, last = 240) {   // the p-th percentile of the last frames (ms)
  const n = Math.min(FR.n, 240, last), a = [];
  for (let i = 0; i < n; i++) a.push(FR.t[(FR.n - 1 - i) % 240]);
  a.sort((x, y) => x - y);
  return n ? a[Math.min(n - 1, Math.floor(n * p))] : 0;
}
// the frames drawn since sinceMs (the last 240 at most): how many, the p-th percentile of the time between them and of
// the page's own work in each (ms)
function framesSince(p, sinceMs) {
  const N = Math.min(FR.n, 240), a = [], w = [];
  for (let i = 0; i < N; i++) { const j = (FR.n - 1 - i) % 240; if (FR.at[j] < sinceMs) break; a.push(FR.t[j]); w.push(FR.w[j]); }
  const n = a.length, at = (v) => (n ? v.sort((x, y) => x - y)[Math.min(n - 1, Math.floor(n * p))] : 0);
  const late = lateShare(a);   // (before the sorts below)
  return { n, p75: at(a), work: at(w), late };
}
function govern(nowMs) {
  if (nowMs < GOV.next) return;
  GOV.next = nowMs + 2000;
  if (!S.playing || !S.art2 || !S.art2.ready || document.hidden || settings.smooth === false || LOAD.at.screen === undefined || nowMs - LOAD.at.screen < 6000) { GOV.slow = GOV.fast = 0; GOV.L.hot = 0; return; }
  const L = S.art2.E && S.art2.E.light;
  if (GOV.light && !(L && L.halfX)) GOV.light = S.govLight = 0;   // (a new renderer: full lights)
  const now2 = framesSince(0.75, nowMs - 2000), tr = GOV.tried;
  // (frames late, the sharpness at its floor: the view pulls back less at speed - prepFrame, zoMax)
  lateStep(GOV.L, { late: now2.late, p75: now2.p75, work: now2.work, floor: !tr && GOV.scale <= govFloor(GOV.base) + 1e-3 && nowMs - (S.swapAt || -1e9) > 4000 });
  const r = governStep(GOV, { now: nowMs, p75: now2.p75, work: now2.work, canLight: !!L && !(L.T && L.T.half) && !L.halfX,
    loading: !!(S.art2.late && S.art2.late.miss) || nowMs - (S.swapAt || -1e9) < 4000, after: tr ? framesSince(0.75, tr.at + 400) : null });
  if (r.light !== undefined) govLight(r.light);
  if (r.scale !== undefined) onResize();
  // (still slow, and nothing left to give: lighter graphics offered, once a page - client/slowask.js)
  if (S.slowAsked) return;
  const bad = now2.n >= 6 && now2.p75 > 42 && gfx.preset in { ultra: 1, high: 1, medium: 1 } && !(S.art2.late && S.art2.late.miss) && !(topOverlay && topOverlay());
  GOV.bad = bad ? (GOV.bad || 0) + 1 : 0;
  if (GOV.bad >= 10) { GOV.bad = 5; import('./slowask.js').then((m) => { if (m.ask({ preset: gfx.preset, p75: now2.p75, names: PRESET_NAMES, set: (k) => { applyPreset(k); onGfxChange(); }, toast: (t, k) => S.hud && S.hud.toast(t, k) })) S.slowAsked = true; }, () => {}); }
}

// ---- how this device did: one report a page ----------------------------------------------------------------------
// Twenty seconds after the screen was first fully drawn (or two minutes in, if it never was): the load timeline, the
// frame rate, the sharpness it settled on, and what the device is - sent to the server, which keeps the latest and
// lists them at /perf (server/perfreports.js), so how phones and tablets out there do can be read off one page.
function perfReport(nowMs) {
  // (what it sends: client/diag.js perfPayload - loaded when it's time, kept out of the page's first load)
  const ctx = () => ({ S, LOAD, W, H, DPR, GOV, gfx, getDevice, framePct });
  if (LOAD.sent && !LOAD.sent2 && S.art2 && LOAD.at.screen !== undefined && nowMs - LOAD.at.screen > 240000) {
    // four minutes into play, a second report: how well the art kept up as they went round, what was baked ahead
    LOAD.sent2 = true;
    import('./diag.js').then((m) => send({ t: 'perf', r: m.perfPayload(ctx(), 'play') }), () => {});
    return;
  }
  if (LOAD.sent || !S.welcomed || S.practice) return;
  const at = LOAD.at.screen;
  if (at === undefined ? nowMs < 120000 : nowMs - at < 20000) return;
  LOAD.sent = true;
  import('./diag.js').then((m) => { const r = m.perfPayload(ctx(), 'load'); send({ t: 'perf', r }); launchCall('perf', r); m.watch(ctx, send); }, () => {});   // (watch: a rough stretch of play from here on is reported too - 01-01)
}

// ---- diagnostics overlay (?diag, or Settings) -----------------------------------------------------
// Everything worth knowing when it runs badly on some device: frame rate and where the frame
// goes, the render size, memory, the controller, how often the input device flips. Made for
// reading off a TV or a phone screenshot.
const diag = { on: /[?&]diag\b/.test(location.search) || settings.diag === true, lost: 0, el: null, last: 0, frames: [], long: 0, sw0: 0, swAt: performance.now() };
let diagMod = null;
function diagFrame(dtMs) {
  if (!diag.on) return;
  diag.frames.push(dtMs); if (diag.frames.length > 120) diag.frames.shift();
  if (dtMs > 50) diag.long++;
  const now = performance.now();
  if (now - diag.last < 500) return;
  diag.last = now;
  /* (the overlay's text: client/diag.js, loaded the first time it's on) */
  if (!diagMod) { diagMod = 1; import('./diag.js').then((m) => { diagMod = m; }, () => { diagMod = null; }); return; }
  if (diagMod !== 1) diagMod.diagDraw(diag, { S, W, H, DPR, GOV, canvas, input, deviceStats, canvasStats, loadLine, CHUNK_PX, ART2_WANTED, IS_CONSOLE, now, gfx, framePct, LOW_MEM });
}
// rotating a phone in fullscreen doesn't always fire 'resize' right away: catch every signal
addEventListener('orientationchange', () => { onResize(); setTimeout(onResize, 120); setTimeout(onResize, 400); });
screen.orientation?.addEventListener?.('change', () => { onResize(); setTimeout(onResize, 120); });
window.visualViewport?.addEventListener('resize', onResize);
onResize();

function baseZoom() {
  // GDD §13: fixed 16:9 landscape scaling; portrait keeps the same pixel scale and simply
  // shows a narrow vertical strip instead of zooming in.
  // Big screens (desktop full screen) show more of the city instead of blowing the characters
  // up: up to ~30% more world on a 1080p+ monitor, the phone view stays as it was.
  const long = Math.max(W, H);
  const viewH = VIEW_H * (1 + 0.3 * Math.max(0, Math.min(1, (long - 960) / 960)));
  return long / (viewH * 16 / 9) * (S.camScale || 1); // (S.camScale: a closer camera, for trying framings)
}

// ---- more than one thing the action button could do here: on to the next (client/hud.js others; server players.js choose) ----
function chooseAct() {
  if (!S.me || S.me.dead || !S.me.pmo) return false;
  send({ t: 'act', n: 1 }); sfx('click', 0.5);
  return true;
}
$('helpmore').addEventListener('click', (e) => { e.preventDefault(); chooseAct(); });
// ---- personal police cruiser: radio dispatch, then an arrow leads you to it ------------------
function callCruiser() {
  const c = S.me && S.me.cruiser;
  if (!c) return;
  if (c.s === 'none' && c.cd > 0) { S.hud.toast(`Dispatch can send a new cruiser in ${c.cd}s.`, 'warn'); return; }
  send({ t: 'cruiser' });
}
// World events: a pixel highlight marks each one where it is (no arrow off screen: the owner, 11-17); the radar blip
// shows the ones further away.
const evSeen = new Map();
const EV_NEAR = [90, 320], EV_NEAR_A = 0.3;   // the highlight: faded to EV_NEAR_A within EV_NEAR[0] world px of you, full from EV_NEAR[1]
// Where an event's highlight goes: round the person it's about, where they are now (ev.e; a fight: both, ev.e2), framing
// a standing figure (feet to head, SKULL_HEAD) - or, for a place (a robbed store, a crate), a square on the spot.
// -> { x, cy (the frame's middle), rx, ry (its half sizes), y (the feet, for the distance) } | null
function evFrame(ev) {
  const at = (id) => { const e = id && S.ents.get(id); return e && e.rx !== undefined && !(e.flags & PF.INVEH) ? e : null; };
  const a = at(ev.e), b = at(ev.e2);
  if (a || b) {
    const xs = [a, b].filter(Boolean), x0 = Math.min(...xs.map((q) => q.rx)), x1 = Math.max(...xs.map((q) => q.rx)), y0 = Math.min(...xs.map((q) => q.ry)), y1 = Math.max(...xs.map((q) => q.ry));
    const x = (x0 + x1) / 2, foot = (y0 + y1) / 2;
    return { x, y: foot, cy: (y0 - SKULL_HEAD + y1) / 2, rx: (x1 - x0) / 2 + 14, ry: (y1 - y0 + SKULL_HEAD) / 2 + 6 };
  }
  if (ev.e) return null;   // (about someone the page doesn't have in view yet: nothing over an empty spot)
  return { x: ev.x, y: ev.y, cy: ev.y, rx: 14, ry: 14 };
}
let lostArt = 0;
function drawEventArrows(g, list, z, now) {
  const tNow = performance.now() / 1000;
  const live = new Set();
  let slot = 0;
  for (const ev of list) {
    const kind = EVENT_KINDS[ev.k];
    if (!kind) continue;
    live.add(ev.id);
    if (!evSeen.has(ev.id)) evSeen.set(ev.id, tNow);
    const age = tNow - evSeen.get(ev.id);
    const alpha = 1;   // (the highlight stays while the event lasts: it's only seen when it's on screen)
    void age;
    if (ev.k === 'poster' || ev.r) {
      if (lostArt && lostArt !== 1) lostArt.mark(g, ev, kind, z, now); else if (!lostArt) { lostArt = 1; import('./lostposter.js').then((m) => { lostArt = m; }, () => { lostArt = 0; }); }
      if (ev.k === 'poster') continue;
    }
    if (ev.w) {   // a lost pet's owner: "Lost my dog!" over them (server/systems/pets.js targetFor)
      // (U17: a speech bubble - the navy plate, a light edge, its tail down to them - with a paw at its left)
      const o = S.ents.get(ev.e), on = o && o.rx !== undefined, t = `Lost my ${ev.w}!`, oy = (on ? o.ry : ev.y) - 50 - 24 / z + Math.sin(now * 4) * 2 / z, ox = on ? o.rx : ev.x, u = 1 / z;   // (clear above the head: drawWorldLabels)
      g.font = `700 ${13 * u}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      const tw = g.measureText(t).width + 34 * u, bx = ox - tw / 2;
      tagPlate(ox, oy, tw, u);
      g.fillStyle = '#ffb43c'; g.beginPath(); g.ellipse(bx + 14 * u, oy + 3 * u, 4.2 * u, 3.4 * u, 0, 0, 6.28);   // (the paw: its pad and four toes)
      for (const [px, py] of [[-5.2, -1.6], [-2, -5.2], [2, -5.2], [5.2, -1.6]]) { g.moveTo(bx + (14 + px + 1.7) * u, oy + py * u); g.arc(bx + (14 + px) * u, oy + py * u, 1.7 * u, 0, 6.28); }
      g.fill();
      g.fillStyle = '#fff'; g.fillText(t, bx + 25 * u, oy + u); g.textAlign = 'center';
    }
    // (the owner, 11-17: no arrow pointing off screen - you see an event when it's on screen; there it gets an
    // SNES-style highlight: four pixel corner brackets in its colour and a small bobbing chevron. 11-22: "it still covers
    // up the NPC a lot ... more subtle ... easier to see when you're further away ... once you start getting closer to it
    // maybe it is a little faded away"; "the indicator will just show over nothing sometimes" - so: on the person it's
    // about (ev.e, and a fight's second, ev.e2) where they are now, the brackets framing the figure, not over it; full
    // strength from afar, fading to EV_NEAR_A as you walk up, the chevron gone up close)
    const f = evFrame(ev);
    if (!f) continue;
    const me = S.ents.get(S.myPedId), dist = me && me.rx !== undefined ? Math.hypot(me.rx - f.x, me.ry - f.y) : 1e9;
    const near = Math.max(0, Math.min(1, (dist - EV_NEAR[0]) / (EV_NEAR[1] - EV_NEAR[0])));   // 0 up close .. 1 far
    g.save();
    g.globalAlpha = alpha * (EV_NEAR_A + (1 - EV_NEAR_A) * near);
    const u = 1 / Math.max(z, 0.5), st = Math.floor(now * 3) % 2, RX = f.rx + st * 2, RY = f.ry + st * 2, L = 5 * u, w = 2 * u;
    const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    g.fillStyle = 'rgba(0,0,0,.7)';
    for (const [sx, sy] of pts) {
      const cx = f.x + sx * RX, cy = f.cy + sy * RY;
      g.fillRect(cx - (sx > 0 ? L : 0) - u, cy - (sy > 0 ? w : 0) - u, L + 2 * u, w + 2 * u);
      g.fillRect(cx - (sx > 0 ? w : 0) - u, cy - (sy > 0 ? L : 0) - u, w + 2 * u, L + 2 * u);
    }
    g.fillStyle = kind.color;
    for (const [sx, sy] of pts) {
      const cx = f.x + sx * RX, cy = f.cy + sy * RY;
      g.fillRect(cx - (sx > 0 ? L : 0), cy - (sy > 0 ? w : 0), L, w);
      g.fillRect(cx - (sx > 0 ? w : 0), cy - (sy > 0 ? L : 0), w, L);
    }
    if (near > 0.35) {   // the chevron over it, from afar only
      const cy0 = f.cy - RY - (8 + st * 2) * u;
      g.globalAlpha *= Math.min(1, (near - 0.35) / 0.3);
      g.beginPath(); g.moveTo(f.x - 4 * u, cy0 - 3 * u); g.lineTo(f.x + 4 * u, cy0 - 3 * u); g.lineTo(f.x, cy0 + 2 * u); g.closePath();
      g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2 * u; g.stroke(); g.fill();
    }
    g.restore();
    slot++;
  }
  // remember dismissed arrows for a while, so walking out of range and back doesn't re-nag
  for (const [id, t0] of evSeen) if (!live.has(id) && tNow - t0 > 600) evSeen.delete(id);
}

// Officers see a small red/blue chevron over criminals they can see; it turns into a pulsing
// "cuff" ring once the suspect is on the ground (walk up and press interact).
function drawSuspectMarks(g, ids, z, now) {
  for (const id of ids) {
    const e = S.ents.get(id);
    if (!e || e.rx === undefined || (e.flags & PF.INVEH)) continue;
    const down = e.flags & (PF.DOWN | PF.STUN | PF.DEAD);
    const y = e.ry - SKULL_HEAD - 7 / z;   // (over the head at any zoom, not on the chest: the owner, 11-22 - overhead marks cover the person)
    g.save();
    if (down) {
      if (S.gm) S.gm.studRing(g, e.rx, e.ry, 18, 12, '#7ab0ff', now * 1.6, null);   // (on the ground round them: walk up and cuff)
    } else {
      g.globalAlpha = 0.7;
      g.fillStyle = (now * 2 | 0) % 2 ? '#ff4a4a' : '#5b8cff';
      g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1.2 / z;
      g.beginPath(); g.moveTo(e.rx, y + 5 / z); g.lineTo(e.rx - 4.5 / z, y - 1 / z); g.lineTo(e.rx + 4.5 / z, y - 1 / z); g.closePath(); g.fill(); g.stroke();
    }
    g.restore();
  }
}
function selfPos() {
  const P = S.pred;
  if (P) {
    const a = Math.min(1, S.acc / DT);
    const pr = P.prev || P.s;
    return { x: lerp(pr.x, P.s.x, a) + S.smooth.x, y: lerp(pr.y, P.s.y, a) + S.smooth.y, a: lerpAngle(pr.a, P.s.a, a) + (S.smooth.a || 0), z: lerp(pr.lz || 0, P.s.lz || 0, a) };
  }
  const e = S.ents.get(S.ctrlId);
  if (e) return { x: e.rx, y: e.ry, a: e.ra, z: e.rz || 0 };
  return { x: S.cam.x, y: S.cam.y, a: 0, z: 0 };
}

// ---- flying (shared/flight.js): the aircraft's module loads the first time one is near or you take its controls ----
function airDefOf(e) { const d = e && e.kind === K.VEH && e.d ? VEHICLE_BY_INDEX[e.d.m] : null; return d && d.kind === 'air' ? d : null; }
// the wings' step across the ground (shared/wings.js): loaded the first time the server says you are on them
function loadWings() {
  if (S.wings || S.wingsP) return;
  S.wingsP = import('../shared/wings.js').then((m) => { S.wings = m; }).catch((e) => console.warn('[wings]', e)).finally(() => { S.wingsP = null; });
}
function loadAir() {
  if (S.airMod || S.airP) return;
  S.airP = import('./render/aircraft.js').then((m) => { S.airMod = m; }).catch((e) => console.warn('[aircraft]', e)).finally(() => { S.airP = null; });
}

function worldToScreen(p) {
  if (!p) return null;
  return { x: (p.x - S.cam.x) * S.cam.zoom + W / 2, y: (p.y - S.cam.y) * S.cam.zoom + H / 2 };
}

function interp(e, rt) {
  const b = e.buf;
  if (!b.length) return;
  let i = b.length - 1;
  while (i > 0 && b[i - 1].t > rt) i--;
  const s1 = b[i], s0 = i > 0 ? b[i - 1] : s1;
  let x, y, a, z, h;
  if (s0 === s1 || s1.t === s0.t) { x = s1.x; y = s1.y; a = s1.a; z = s1.z || 0; h = s1.k || 0; }
  else {
    const k = Math.max(0, Math.min(1, (rt - s0.t) / (s1.t - s0.t)));
    x = lerp(s0.x, s1.x, k); y = lerp(s0.y, s1.y, k); a = lerpAngle(s0.a, s1.a, k); z = lerp(s0.z || 0, s1.z || 0, k); h = s1.k ? lerp(s0.k || s1.k, s1.k, k) : 0;
  }
  e.rz = z;
  e.rsky = e.sky ? h : 0;   // (falling from an aircraft: how high, smoothly between snapshots)
  if (e.lx !== null) e.walk += Math.hypot(x - e.lx, y - e.ly);
  e.lx = x; e.ly = y;
  e.rx = x; e.ry = y; e.ra = a;
}

// Skateboarding on the page (client/skate.js: the board's step and its tricks for the prediction, how riders look, the
// combo and the score on the screen): loaded once, when a board's in sight or someone rides one
function loadFish() {
  if (S.fish || S.fishAsk) return;
  S.fishAsk = 1;
  import('./fishing.js').then((k) => { S.fish = new k.FishView(S); S.fish.drain(); }).catch((e) => { S.fishAsk = 0; console.warn('[fish]', e); });
}
function fishGo(x) { (S.fishQ ||= []).push(x); if (S.fish) S.fish.drain(); else loadFish(); }
function loadSkate() {
  if (S.skate || S.skateAsk) return;
  S.skateAsk = 1;
  import('./skate.js').then((k) => { S.skate = new k.SkateView(S); }).catch((e) => { S.skateAsk = 0; console.warn('[skate]', e); });
}
// a skateboard on its own, seen from above (the deck along x, the wheels at each end): flying off after a bail, lying about
let BOARD_IMG = null;
function boardImg() {
  if (BOARD_IMG || typeof document === 'undefined') return BOARD_IMG;
  const c = document.createElement('canvas'); c.width = 22; c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = '#e8e4d8'; for (const x of [3, 16]) { g.fillRect(x, 0, 3, 2); g.fillRect(x, 6, 3, 2); }   // (the wheels)
  g.fillStyle = '#3a2e2a'; g.fillRect(1, 2, 20, 4); g.fillRect(0, 3, 22, 2);
  g.fillStyle = '#2a9aa8'; g.fillRect(2, 3, 18, 2); g.fillStyle = '#c8402e'; g.fillRect(9, 3, 4, 2);
  return (BOARD_IMG = c);
}
const SWING_TIME = 0.3, BANG_S = 0.42;
// One of n ways, held a while and then another (in a cell: at the bars - looking out, the head down, along the corridor):
// each person on their own clock, `span` seconds or a little more each
function heldWay(id, now, span, n) { const s = Math.floor((now + id * 2.3) / (span + (id % 5))); return ((Math.imul(s + 1, 0x9e3779b1) >>> 9) + id) % n; }
// the FISHING bit on these means kneeling (a medic at someone hurt, an officer holding someone down), not fishing
const KNEELERS = new Set(['medic', 'cop', 'swat', 'agent', 'soldier', 'rescue']);
// The fishing pose's frame (the owner, 11-16: "the fishing pole has a line that goes out and a line that drops straight
// down"): a player's line is drawn by client/fishing.js from the rod's tip to the bobber, so a player is drawn with no
// hanging line - the rod held back while the cast charges (frame 1), out over the water once the line's cast (2). An NPC
// angler, whose line nobody else draws, keeps the pose's own line hanging into the water (0: art2/people.js 'fish').
function fishFrame(e) {
  if (!e.d || !e.d.pl) return 0;
  return S.fish && S.fish.lineOut(e.id) ? 2 : 1;
}
function pedPose(e) {
  const f = e.flags;
  if (f & PF.DEAD) return 'dead';
  if ((f & PF.DOWN) && (f & PF.ROLL)) return 'crawl'; // (down + rolling: dragging themselves along on the stomach)
  if (f & (PF.DOWN | PF.STUN)) return 'down';
  if (f & PF.ROLL) return 'roll';
  if (f & PF.FISHING) return e.d && KNEELERS.has(e.d.ar) ? 'kneel' : 'fish';
  if (e.d && e.d.cf) return 'cuffed';   // (hands cuffed behind the back: server custody.js)
  if (e.d && e.d.es) return e.d.es === 2 ? 'escortL' : 'escortR';   // (an officer walking a prisoner to the car, a hand on their arm: custody.js)
  if (e.d && e.d.hu) return 'handsup';   // (hands up: a held-up clerk, someone backing off from trouble - server react.js)
  if (e.d && e.d.cr && !(f & PF.MOVING)) return 'kneel';   // (crouched behind a car or a wall - react.js hide)
  if (f & PF.CARRY) return 'carry';
  if (e.d && e.d.st && !(f & PF.MOVING)) return 'sitlow';   // sitting by a campfire (server campfires.js)
  if (e.bangAt !== undefined && S.loopClock - e.bangAt < BANG_S && !(f & PF.MOVING)) return e.bangK === 2 ? 'thump' : 'bang';   // (fight in a cell: rattling the bars, a fist on the wall)
  if (e.d && e.d.hb && !(f & PF.MOVING)) return 'bars';   // in a cell, both hands on the bars, the arms straight out (server cells.js)
  if (e.pickAt !== undefined && S.loopClock - e.pickAt < 0.42) return 'swing';   // mining: the pickaxe coming down on the rock (server underground.js 'pick')
  const w = WEAPON_BY_INDEX[e.extra];
  const meleeW = w && w.type === 'melee', thrown = !!w && w.type === 'boomtest';   // (the Boom Tester: its shot thrown from the hands, as a punch - the 'shot' event sets swingAt)
  // a punch or a swing thrown from the guard shows as the blow, then the guard again (server players.js GUARD.strikeS)
  if ((meleeW || thrown) && e.swingAt !== undefined && S.loopClock - e.swingAt < SWING_TIME) return e.extra === 0 || thrown ? 'punch' : 'swing';
  if (S.loopClock - e.guardAt < e.guardT) return 'guard';   // guarding (the 'guard' event: server combat.js, players.js)
  if (f & PF.ATTACK) {
    if (!meleeW) return 'aim';
  }
  if (f & PF.AIM) return 'aim';
  if (e.as > 14 || ((f & PF.MOVING) && e.as === undefined)) return 'move';
  return 'idle';
}

let last = performance.now(), fpsAcc = 0, fpsN = 0, pingAt = 0, liveN = 0;
// A frame that throws doesn't end the game (DEVLOG 10-15): the next frame is always asked for; the error goes to the
// server (reportError).
// (a phone's or a tablet's frames: 60 a second at most - gfx.js fpsCap. Not 30 when it can't hold 60: that read as choppy
// in the city, 12-04 - the sharpness steps down instead, as before)
const FPS = { base: -1, cap: 0, last: 0 };
function frame(nowMs) {
  if (FPS.base < 0) FPS.base = FPS.cap = fpsCap(getDevice().kind, location.search);
  if (frameDue(FPS.cap, nowMs, FPS.last)) {
    FPS.last = S.drawnAt = nowMs; S.fpsCap = FPS.cap; FR.cur = -1;
    const t0 = performance.now();
    try { frameBody(nowMs); } catch (e) { reportError('frame', e); }
    const wk = performance.now() - t0;
    if (FR.cur >= 0) FR.w[FR.cur] = wk;
    if (!S.probing) S.frameWork = (S.frameWork || wk) * 0.95 + wk * 0.05;   // (the page's own work in a frame, all of it: the readout's "page"; S.probing: the readout's frames with a wait in them - perfhud.js - are not the game's)
  }
  if (!CAP) requestAnimationFrame(frame);
}
// The capture (tools/capture.mjs; ?capture in the address): no frames of its own - the driver steps them, each at its
// own time (window.__capFrame(ms): 60 a second of the page's clock, Playwright's), and waits while the art is still
// coming in for what's on screen (__capBusy) before it takes the picture
const CAP = /[?&]capture\b/.test(location.search);
if (CAP) {
  window.__capFrame = (ms) => { try { frameBody(ms); } catch (e) { reportError('frame', e); } };
  window.__capBusy = () => { const w = S.art2; if (!w) return 'noart'; const o = w.warmth(); if (!o) return 'warmth'; if (!o.ok) return 'notok'; if (o.scrHave < o.scr) return `chunks ${o.scrHave}/${o.scr}`; if (o.spr > 0) return `sprites ${o.spr}`; return ''; };
}
let shopSol = null, shopSolP = null;   // (client/shopsolids.js, loaded on the first frame in the world)
function frameBody(nowMs) {
  diagFrame(nowMs - last);
  if (nowMs - last < 250 && !S.probing) frameRecord(nowMs - last, nowMs);   // (not the gap after the tab was hidden, nor the readout's measuring frames)
  govern(nowMs); perfReport(nowMs);
  const dt = Math.min(0.1, (nowMs - last) / 1000);
  last = nowMs;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 1) { S.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  if (S.welcomed && S.map) {
    S.acc += dt;
    let steps = 0;
    while (S.acc >= DT && steps < 4) { fixedStep(); S.acc -= DT; steps++; }
    if (steps >= 4) S.acc = 0;
    S.renderTick += dt * 20;
    const target = S.latestTick - S.interp.d;
    S.renderTick += (target - S.renderTick) * Math.min(1, dt * 2);
    const none = S.renderTick > S.latestTick;   // (no newer snapshot to show: it stands still - and the delay grows, unless this frame itself was the late one)
    if (none) S.renderTick = S.latestTick;
    interpStep(S.interp, none && dt < 0.05 && S.playing && !document.hidden, dt);
    S.loopTime += dt;
    S.loopClock = (S.loopClock || 0) + dt;
    // corrections decay over ~150 ms in a car (smoother), ~100 ms on foot (snappier)
    const k = Math.exp(-(S.pred && S.pred.kind === 'veh' ? 7 : 10) * dt);
    S.smooth.x *= k; S.smooth.y *= k; S.smooth.a = (S.smooth.a || 0) * k;
    if (nowMs - pingAt > 2000) { pingAt = nowMs; send({ t: 'ping', ts: performance.now() }); if (S.playing && !S.practice && ++liveN > 9) resumeMark(-1); }
    if (shopSol) shopSol.shopSolidsTick(S, nowMs); else shopSolP ||= import('./shopsolids.js').then((m) => { shopSol = m; }).catch(() => {});   // (the shops' fittings solid round you)
    render(dt);
    tickInterior();
    checkWaypoint();
    expirePredictedBreaks();
  } else {
    if (!holdFrame(S)) { g.fillStyle = '#0b0d14'; g.fillRect(0, 0, canvas.width, canvas.height); }   // (getting back in: the last frame stays)
    // title screen before the city connects: the pad still drives the menus
    if (pollPadForMenus() && !overlayPad() && !launchPad()) titlePad();
  }
}
// What went wrong in this page, once each (message and where): to the server (server/perfreports.js addClientError, listed
// at /clienterrors) with a short note of what the player was doing; a broken frame says so once on screen.
const ERR_SEEN = new Set();
function errNote() {
  try {
    const me = S.ents.get(S.myPedId), car = me && me.parent ? S.ents.get(me.parent) : null, def = car && car.d && car.kind === K.VEH ? VEHICLE_BY_INDEX[car.d.m] : null;
    return `${S.practice ? 'practice' : 'online'} · ${def ? 'in a ' + def.name : car && car.kind === K.TRAIN ? 'on a train' : 'on foot'} · renderer ${S.art2 ? (S.art2.ready ? 'v2' : 'v2 starting') : S.art2Off ? 'basic (' + S.art2Off + ')' : 'none'} · ${Math.round(S.cam ? S.cam.x : 0)},${Math.round(S.cam ? S.cam.y : 0)}`;
  } catch { return ''; }
}
function reportError(where, e) {
  const msg = String((e && e.message) || e || 'unknown').slice(0, 300), key = where + '|' + msg;
  if (ERR_SEEN.has(key) || ERR_SEEN.size > 40) return;
  ERR_SEEN.add(key);
  console.error(`[${where}]`, e);
  if (!S.practice) { launchCall('error', { where, e }); if (where === 'frame' && S.hud) S.hud.toast('Something went wrong drawing the game. It was reported; the game carries on.', 'warn'); return; }   // (client/errors.js: queued while offline)
  try { send({ t: 'cerr', where, msg, stack: String((e && e.stack) || '').slice(0, 1500), build: myBuild().v, ua: navigator.userAgent.slice(0, 160), ctx: errNote() }); } catch { /* not connected */ }
  if (where === 'frame' && S.hud) S.hud.toast('Something went wrong drawing the game. It was reported; the game carries on.', 'warn');
}
addEventListener('error', (ev) => reportError('page', ev.error || ev.message));
addEventListener('unhandledrejection', (ev) => { const r = ev.reason; if (r && /^(NotAllowedError|AbortError)$/.test(r.name || '')) return; reportError('promise', r); });   // (not a sound the browser won't start yet, nor a fetch called off)

// ---- the frame ------------------------------------------------------------------------------------------
// A frame is four steps: prepFrame(dt) (interpolation, prediction, the camera, the sky: the frame packet F), tickVisuals(F)
// (particles, sounds, doors, birds, fades, lights - whichever renderer draws), the world (drawWorldV1 or the art v2
// renderer, S.art2), drawOverlays(F) (the sharp, unlit bits on top: aim line, name tags, markers, the HUD).
function render(dt) {
  const F = prepFrame(dt);
  if (!F) return;
  tickVisuals(F);
  F.mark('visuals');
  const v2 = !F.ug && !S.homeIn && art2Draws(F);
  S.v2Drew = v2 && !S.homeIn && !F.ug;
  if (S.homeIn) showWorld2(false);   // (inside your home: render/homeview.js draws it all - not the city under it too)
  else if (F.ug) drawUnderground(F);
  else if (v2) S.art2.frame(F);
  else if (v1Draws(F)) drawWorldV1(F);
  else { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#10141c'; g.fillRect(0, 0, canvas.width, canvas.height); }
  veilTick(S, v2);   // (a teleport or a respawn: dark until what's on screen is baked - client/warmup.js)
  if (S.art2 && S.art2.exitHint) S.art2.exitHint(F, v2);   // (the way out of a walk-in while its inside is on its way: art2/game/host.js exitHint)
  if (F.spec) { // spectating close in: the new renderer's picture, the spectator's names / grid / players on top
    S.spec.overlay(g, W, H, DPR);
    specTick();
    if (S.specGrab && v2) {
      const done = S.specGrab; S.specGrab = null;
      const cv = document.createElement('canvas'); cv.width = canvas.width; cv.height = canvas.height;
      const c2 = cv.getContext('2d'); c2.drawImage(worldCv, 0, 0, cv.width, cv.height); c2.drawImage(canvas, 0, 0);
      done(cv);
    }
    return;
  }
  // into the subway's tunnel or back out: the light eases over it (the owner's 10-07 note: "light easing in and out")
  if (!!F.sub !== !!S.subWas) { S.subWas = !!F.sub; S.subFadeAt = performance.now(); }
  drawOverlays(F, v2);
  F.mark('overlays');   // (the HUD, the radar, the name tags: in the perf readout's page ms too)
  const fk = 1 - (performance.now() - (S.subFadeAt ?? -1e9)) / 600;
  if (fk > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = `rgba(0,0,0,${(fk * 0.9).toFixed(3)})`; g.fillRect(0, 0, canvas.width, canvas.height); }
  if (S.bugGrab) { const f = S.bugGrab; S.bugGrab = null; f(world2Shown ? [worldCv, canvas] : [canvas]); }   // (a bug report's screenshot: the frame as drawn, before the browser clears it - client/bugreport.js)
}

// ---- under the ground: the sewers and the cave (client/underground/view.js, loaded the first time you go down) ------------
function drawUnderground(F) {
  showWorld2(false);
  if (S.ugView && S.ugView.map === S.map) { S.ugView.draw(g, F, W, H, DPR); return; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#030304'; g.fillRect(0, 0, canvas.width, canvas.height);
  if (S.ugViewP) return;
  S.ugViewP = import('./underground/view.js').then((mod) => { S.ugView = mod.createUgView(S, { carriedLights, drawPed, pedLook }); S.ugMod = mod; }).catch((e) => console.warn('[underground]', e)).finally(() => { S.ugViewP = null; });
}
// the ore veins up at the quarry and the mine's outcrops (their state: S.ugVeins), and the ring round you while you mine
function drawVeinsTop(F) {
  if (!S.ugMod || F.ug) return;
  const view = F.view, L = S.ugMod.layout(S.map), now = F.now, st = new Map((S.ugVeins || []).map((q) => [q[0], q]));
  for (const v of L.veins) {
    if (v.ug) continue;
    const q = st.get(v.i), at = v.alts[q ? q[1] : 0] || v.alts[0];
    if (at.x < view.x0 - 40 || at.x > view.x1 + 40 || at.y < view.y0 - 40 || at.y > view.y1 + 40) continue;
    if (q && q[2] > 0 && (performance.now() - (S.ugVeinsAt || 0)) / 1000 < q[2]) continue;
    S.ugMod.drawVein(g, v.ore, at.x, at.y, now, v.i);
  }
}
function drawMineRing(F) {
  const R = S.mineRing;
  if (!R) return;
  const k = (performance.now() - R.t0) / R.dur;
  if (k > 1.2) { S.mineRing = null; return; }
  const sp = F.sp;
  g.save();
  g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.arc(sp.x, sp.y - 34, 13, 0, 6.283); g.stroke();
  g.lineWidth = 3; g.strokeStyle = '#ffd36b'; g.beginPath(); g.arc(sp.x, sp.y - 34, 13, -Math.PI / 2, -Math.PI / 2 + Math.min(1, k) * 6.283); g.stroke();
  g.restore();
}
// (the quarry's veins: the module that draws them loads once you're near one - the view's little sibling)
function nearVeins(sp) {
  if (S.ugMod || S.ugViewP || !S.map || !S.map.quarries || !S.map.quarries[0]) return;
  const near = (x, y) => Math.abs(sp.x - x) < 2500 && Math.abs(sp.y - y) < 2500;   // (every pit and mine: World v3 has two of each)
  if (S.map.quarries.some((q) => near(q.x + q.w / 2, q.y + q.h / 2)) || (S.map.natureSites || []).some((n) => (n.kind === 'mine' || n.kind === 'cavemouth') && near(n.x, n.y))) S.ugViewP = import('./underground/view.js').then((mod) => { S.ugMod = mod; if (!S.ugView) S.ugView = mod.createUgView(S, { carriedLights, drawPed, pedLook }); }).catch(() => {}).finally(() => { S.ugViewP = null; });
}

// (the tunnels' art: its module loads once one is near - shared/tunnels.js has where they are)
function tunnelsTop(F) {
  const L = S.map && S.map.tunnels;
  if (!L || !L.length || F.sub) return;
  if (S.tunMod) { S.tunMod.drawTunnels(g, F, S.map); return; }
  if (S.tunP || !L.some((t) => Math.abs((t.box[0] + t.box[2]) / 2 - F.sp.x) < 3000 && Math.abs((t.box[1] + t.box[3]) / 2 - F.sp.y) < 3000)) return;
  S.tunP = import('./tunnels.js').then((mod) => { S.tunMod = mod; }).catch((e) => console.warn('[tunnels]', e)).finally(() => { S.tunP = null; });
}

// the trailer hitched to the rig you're driving (its extra bit 3: server/net.js) dragged along on your fifth wheel as you
// see it, the way the server does (rigs.js: the rear axle stays put, it swings to point at the fifth wheel), eased
// toward the server's angle; the crates on it with it
function glueTrailer(sp) {
  const hd = S.pred.def.hitch, hx = sp.x + Math.cos(sp.a) * hd, hy = sp.y + Math.sin(sp.a) * hd, me = S.ents.get(S.ctrlId);
  if (!me || me.srx === undefined) return;
  const sx = me.srx + Math.cos(me.sra) * hd, sy = me.sry + Math.sin(me.sra) * hd;   // (the fifth wheel where the server has it: yours is the trailer on it)
  for (const e of S.ents.values()) {
    if (e.kind !== K.VEH || !(e.extra & 8) || !e.d) continue;
    const td = VEHICLE_BY_INDEX[e.d.m];
    if (!td || !td.trailer || Math.hypot(e.rx + Math.cos(e.ra) * td.hitch - sx, e.ry + Math.sin(e.ra) * td.hitch - sy) > 60) continue;
    let a = e.ga;
    if (a === undefined || Math.abs(Math.atan2(Math.sin(a - e.ra), Math.cos(a - e.ra))) > 1.2) a = e.ra;   // (new, or far off the server's: the server's)
    else { const rx = e.gx + Math.cos(a) * td.axle, ry = e.gy + Math.sin(a) * td.axle; if (Math.hypot(hx - rx, hy - ry) > 1) a = Math.atan2(hy - ry, hx - rx); }
    a += Math.atan2(Math.sin(e.ra - a), Math.cos(e.ra - a)) * 0.08;
    const rel = Math.atan2(Math.sin(a - sp.a), Math.cos(a - sp.a));
    if (Math.abs(rel) > 1.75) a = sp.a + Math.sign(rel) * 1.75;
    e.ga = a; e.gx = hx - Math.cos(a) * td.hitch; e.gy = hy - Math.sin(a) * td.hitch;
    e.rx = e.gx; e.ry = e.gy; e.ra = a; e.rz = sp.z;
    for (const c of S.ents.values()) if (c.kind === K.CRATE && c.parent === e.id && (c.flags & 3) === 2) { const sl = td.slots[c.extra]; if (sl) { const [x, y] = localToWorld(e.rx, e.ry, e.ra, sl[0], sl[1]); c.rx = x; c.ry = y; c.ra = e.ra; c.rz = sp.z; } }
  }
}
function prepFrame(dt) {
  const fx = S.fx;
  const now = S.loopClock;
  for (const e of S.ents.values()) interp(e, S.renderTick);
  // own entity follows prediction
  const sp = selfPos();
  if (S.pred) { const e = S.ents.get(S.ctrlId); if (e) { e.srx = e.rx; e.sry = e.ry; e.sra = e.ra; e.rx = sp.x; e.ry = sp.y; e.ra = sp.a; e.rz = sp.z; if (S.pred.air) { const pr = S.pred.prev || S.pred.s, k = Math.min(1, S.acc / DT); e.ralt = lerp(pr.alt || 0, S.pred.s.alt || 0, k); e.rbank = S.pred.s.bank || 0; } } }
  // things riding on my driven vehicle (passengers, loaded crates) follow the prediction too
  if (S.pred && S.pred.kind === 'veh') {
    for (const e of S.ents.values()) {
      if (e.kind === K.CRATE && e.parent === S.ctrlId && (e.flags & 3) === 2) {
        const sl = S.pred.def.slots[e.extra];
        if (sl) { const [x, y] = localToWorld(sp.x, sp.y, sp.a, sl[0], sl[1]); e.rx = x; e.ry = y; e.ra = sp.a; e.rz = sp.z; }
      }
    }
    if (S.pred.def.hitch && !S.pred.def.trailer) glueTrailer(sp);   // (driving a big rig: its trailer on the fifth wheel - server rigs.js)
  }
  // walk-cycle phase from how far each ped actually moved on screen this frame: continuous
  // across walk <-> run (stride length eases with speed), so the loop never jumps
  for (const e of S.ents.values()) { // train cars: how far each moved this frame (riders walk relative to it)
    if (e.kind !== K.TRAIN) continue;
    e.fdx = e.px === undefined ? 0 : e.rx - e.px; e.fdy = e.py === undefined ? 0 : e.ry - e.py; e.px = e.rx; e.py = e.ry;
  }
  for (const e of S.ents.values()) {
    if (e.kind !== K.PED) continue;
    if (e.ax === undefined) { e.ax = e.rx; e.ay = e.ry; e.as = 0; e.phase = 0; continue; }
    const car = e.parent ? S.ents.get(e.parent) : null;
    if (car && car.kind === K.TRAIN) { e.ax += car.fdx || 0; e.ay += car.fdy || 0; }
    let d = Math.hypot(e.rx - e.ax, e.ry - e.ay);
    if (d > 60) d = 0; // teleport / respawn
    e.ax = e.rx; e.ay = e.ry;
    const v = d / Math.max(dt, 1e-3);
    e.as += (v - e.as) * (1 - Math.exp(-(v > e.as ? 12 : 7) * dt));
    const blend = Math.max(0, Math.min(1, (e.as - 70) / 110));
    e.phase = (e.phase + d / (4.6 + blend * 2.4)) % 8;
  }
  // spectating: close in, the new renderer draws the spectator's camera (below); further out than it can hold
  // in memory (or in the schematic view), the spectator's flat map
  S.specArt = false;
  if (S.spec && S.spec.on) {
    const st = S.spec.state;
    if (!S.art2 || st.layers.schematic || st.z < specArtMinZoom()) { showWorld2(false); S.spec.render(g, W, H, DPR, dt, now); specTick(); return null; }
    S.specArt = true;
    S.spec.move(dt, W, H);
  }
  // camera
  let speed = 0;
  if (S.pred && S.pred.kind !== 'ped') speed = Math.hypot(S.pred.s.vx, S.pred.s.vy);   // (driving, or on the wings: your own speed as the page steps it)
  else if (S.ctrlKind === CTRL.PASSENGER || S.ctrlKind === CTRL.RIDER) { const e = S.ents.get(S.ctrlId); if (e && e.buf.length > 1) { const b = e.buf; speed = Math.hypot(b[b.length - 1].x - b[b.length - 2].x, b[b.length - 1].y - b[b.length - 2].y) * 20; } }
  // riding a train: its speed from how fast you're carried along (smoothed) - the camera pulls back at full speed and
  // comes back in as it slows into a station (the owner, 10-16: "Zoom out at full speed on a train, back in at stations")
  if (S.me && S.me.train) {
    const L = S.trainCam || (S.trainCam = { x: sp.x, y: sp.y, v: 0 }), d = Math.hypot(sp.x - L.x, sp.y - L.y) / Math.max(dt, 1e-3);
    L.v += (Math.min(900, d > 2000 ? 0 : d) - L.v) * (1 - Math.exp(-2 * dt)); L.x = sp.x; L.y = sp.y;   // (a jump - boarding, a teleport - isn't speed)
    speed = Math.max(speed, S.me.train.at ? 0 : L.v);
  } else S.trainCam = null;
  // down: like a movie camera, it slowly pulls back from your body (never wider than the server sends)
  const downFor = S.me && S.me.dead ? (S.downFor = (S.downFor || 0) + dt) : (S.downFor = 0);
  const pull = downFor ? 1 + (DOWN_PULL - 1) * Math.min(1, downFor / 9) * (0.5 - 0.5 * Math.cos(Math.min(1, downFor / 9) * Math.PI)) : 1;
  // the pull-back at speed (up to 1.5x): while the art can't keep up with it (a chunk on screen still a stand-in at
  // speed: a phone's bakes), it eases off - down to 1.25x - and comes back slowly once the art keeps up again
  if (S.art2 && speed > 300 && (GOV.L.on || (S.art2.lateNow && S.art2.lateNow()))) S.zoMax = Math.max(GOV.L.on ? 0.1 : 0.25, (S.zoMax ?? 0.5) - 0.12 * dt);   // (GOV.L.on: the chip behind with nothing else to give - gfx.js lateStep)
  else if ((S.zoMax ?? 0.5) < 0.5) S.zoMax = Math.min(0.5, S.zoMax + 0.015 * dt);
  const myAir = S.airMod && (S.ctrlKind === CTRL.DRIVER || S.ctrlKind === CTRL.PASSENGER) ? S.ents.get(S.ctrlId) : null;
  // flying: the higher, the more you see - instead of the pull-back at speed, not on top of it (both made 3.4x), and no
  // wider than the art keeps up with: a phone, a tablet or a console 1.45x at most, and while chunks on screen are still
  // stand-ins it eases in like the speed's (the owner, 2026-10-11: "it definitely struggles on mobile and loading art")
  const airCap = /phone|tablet|console/.test(getDevice().kind) ? 1.45 : 2;
  if (myAir && S.art2 && S.art2.lateNow && S.art2.lateNow()) S.airMax = Math.max(1.1, Math.min(airCap, S.airMax ?? airCap) - 0.2 * dt);
  else S.airMax = Math.min(airCap, (S.airMax ?? airCap) + 0.02 * dt);
  // (falling from an aircraft - server skydive.js: the camera pulls back and follows you down as it does an aircraft)
  const fallH = S.ctrlKind === CTRL.RIDER ? (S.ents.get(S.myPedId)?.rsky || 0) : 0;
  const flying = !!(myAir && airDefOf(myAir)), airPull = flying ? Math.min(S.airMax, S.airMod.zoomOut(myAir.ralt ?? (myAir.extra | 0) * 4)) : fallH > 0 ? Math.min(S.airMax, 1 + Math.min(1.3, fallH / 650)) : 1;
  const spdPull = 1 + Math.min(S.zoMax ?? 0.5, speed / 1300);   // (flying, the speed's pull-back is held to the same cap: a helicopter flat out is 1.5x of it)
  const targetZoom = baseZoom() / Math.max(pull, S.me && S.me.ride ? (S.me.ride.k === 'slide' ? SLIDE_PULL : RIDE_PULL) : 1, flying ? Math.min(S.airMax, spdPull) : spdPull, airPull, S.dinView ? S.dinView.pull : 1, S.camPull || 1) * (DIR ? DIR.zoomK : 1);
  S.cam.zoom += (targetZoom - S.cam.zoom) * (1 - Math.exp(-(downFor ? 0.8 : 2.5) * dt));
  if (DIR && DIR.snapZoom) { S.cam.zoom = targetZoom; DIR.snapZoom = false; }   // (a scene's cut: the new shot's zoom at once - client/director.js)
  S.cam.tz = targetZoom; // (the new renderer bakes ahead for the wider view it is zooming out to)
  // look-ahead follows the (smoothed) velocity, not the raw heading, so small steering wobbles
  // and server corrections don't shake the camera
  let lvx = 0, lvy = 0;
  if (S.pred && S.pred.kind === 'veh') { lvx = S.pred.s.vx; lvy = S.pred.s.vy; }
  const lk = 1 - Math.exp(-3 * dt);
  S.camLead = S.camLead || { x: 0, y: 0 };
  S.camLead.x += (Math.max(-560, Math.min(560, lvx)) * 0.25 - S.camLead.x) * lk;
  S.camLead.y += (Math.max(-560, Math.min(560, lvy)) * 0.25 - S.camLead.y) * lk;
  const tx = sp.x + S.camLead.x, ty = sp.y + S.camLead.y - (myAir && airDefOf(myAir) && S.art2 && S.art2.ready && S.airMod.camLift ? S.airMod.camLift(myAir.ralt ?? (myAir.extra | 0) * 4) : fallH > 0 && S.art2 && S.art2.ready ? fallH * SKY_LIFT * 0.66 : 0);   // (art v2 draws an aircraft up by its height: the camera all the way up to it - render/aircraft.js camLift)
  // The camera is locked to the (already smoothed) character + a smoothed look-ahead: a
  // chasing camera with a frame-time-dependent lag made the car slide around on screen when
  // frame times vary (phones). Teleports / respawns still snap.
  S.cam.x = tx; S.cam.y = ty;
  if (S.look) {   // looking through a telescope: ease out to the view and back; walking off ends it
    const L = S.look, t = performance.now() - L.t0;
    if (L.px === null) { L.px = sp.x; L.py = sp.y; }
    if (t > L.dur || Math.hypot(sp.x - L.px, sp.y - L.py) > 24) S.look = null;
    else { const e = Math.min(1, t / 900, (L.dur - t) / 900), k = e * e * (3 - 2 * e); S.cam.x = tx + (L.x - tx) * k; S.cam.y = ty + (L.y - ty) * k; }
  }
  if (S.camOver) { const oc = S.camOver(performance.now()); if (oc) { S.cam.x = oc[0]; S.cam.y = oc[1]; } }   // (the arrival's staged ride in along the line: client/ftue.js)
  if (S.dinView) { const dc = S.dinView.cam(tx, ty); if (dc) { S.cam.x = dc[0]; S.cam.y = dc[1]; } }   // (watching at the drive-in: the screen and your stall)
  if (S.cineView) { const cc = S.cineView.cam(tx, ty); if (cc) { S.cam.x = cc[0]; S.cam.y = cc[1]; } }   // (sat in the cinema: the screen and your seat - client/cinema.js)
  if (S.rides && S.rides.size) {   // rides: forget the ones long over (the end can be missed: a rider gone), point my camera
    const nowS = performance.now() / 1000;
    for (const [id, R] of S.rides) if (nowS - R.at > R.d + 4) S.rides.delete(id);
    const rc = rideCam(tx, ty);
    if (rc) { S.cam.x = rc[0]; S.cam.y = rc[1]; }
    // up in my balloon: the burner roars now and then (the pilot keeping her up)
    const mine = S.me && S.me.ride && S.me.ride.k === 'balloon' ? S.rides.get(S.me.ride.id) : null;
    if (mine) { const t = nowS - mine.at; if (t > (mine.burn ?? 9) && t < mine.d - 14) { sfx('burner', 0.6); mine.burn = t + 11 + Math.random() * 8; } }
  }
  // a game on its own screen (the pool table, chess, air hockey, a cabinet: the 'arcade' overlay): the camera holds where
  // it was when the screen opened - at the pool table you're walked round it as you aim, and the world drifted behind
  // the screen (the owner's Rusty Spur notes, 11-17: "freeze the camera while the pool game is open")
  if (overlays.includes('arcade')) { S.camHold ||= { x: S.cam.x, y: S.cam.y }; S.cam.x = S.camHold.x; S.cam.y = S.camHold.y; } else S.camHold = null;
  // keep the camera over the world: the sea runs on past the map's edge as far as you can go (shared/border.js),
  // so it follows you out there; never past where nothing can go (the world's frame: the map's m.frame, a window's too)
  if (S.map) clampCam(S.cam, S.map.frame);
  if (S.watch) watchCam();   // (an admin watching a player: the camera on them - client/adminpanel.js, server admin.js watch)
  if (S.specArt) { const st = S.spec.state; S.cam.x = st.x; S.cam.y = st.y; S.cam.zoom = st.z; S.cam.shake = 0; } // (the spectator's camera)
  else if (DIR) DIR.cam(S.cam, dt, tx, ty);   // (the cinematic mode's: smooth, free, on someone, the tour - client/director.js)
  S.cam.shake *= Math.exp(-6 * dt);
  const shx = (Math.random() - 0.5) * S.cam.shake, shy = (Math.random() - 0.5) * S.cam.shake;

  const z = S.cam.zoom;
  const halfW = W / 2 / z, halfH = H / 2 / z;
  const view = { x0: S.cam.x - halfW - 64, x1: S.cam.x + halfW + 64, y0: S.cam.y - halfH - 64, y1: S.cam.y + halfH + 64 };
  const LT = DIR && DIR.lt !== null ? DIR.lt : S.loopTime;   // (the cinematic mode's time of day, on this screen only)
  const clock = gameClock(LT);
  const rain = DIR && DIR.wx ? DIR.wx === 'rain' : S.weather === WEATHER.RAIN;
  // the sky: time of day, how long it's been raining, fog, lightning (render/atmos.js)
  S.rainK = (S.rainK || 0) + ((rain ? 1 : 0) - (S.rainK || 0)) * (1 - Math.exp(-dt / 8));
  // (the storm's lightning: the shared clock counting the days and your view - render/lightning.js)
  const wst = S.wxSt || (S.wxSt = {});
  wst.lt = (S.day || 0) * DAY_LOOP_S + LT; wst.x = S.cam.x; wst.y = S.cam.y; wst.w = W / z; wst.h = H / z;
  S.wx.update(dt, rain, now, wst);
  wind.update((S.day || 0) * DAY_LOOP_S + LT, S.rainK || 0, dt);   // (the clock counting the days; dt: the air moves on - the canopy's drift, the gusts)
  const sky = skyAt((S.day || 0) * DAY_LOOP_S + LT, clock.minutes, S.rainK);
  if (DIR) DIR.sky(sky);   // (the clock counting the days: some mornings and nights are foggy)
  if (S.wx.flash > 0) { const f = S.wx.flash * (0.5 + 0.4 * sky.night); sky.amb = sky.amb.map((v) => v + (1 - v) * f); }
  const quality = gfxQuality();
  S.fx.thin = !gfx.particles;
  const pf = S.perf ??= {}; let pt = performance.now();
  const pm = S.perfMax ??= {}, mark = (k) => { const n = performance.now(), d = n - pt; pf[k] = (pf[k] || 0) * 0.9 + d * 0.1; if (d > (pm[k] || 0)) pm[k] = d; pt = n; };   // (pm: the worst lately - the perf readout)
  S.light.begin(sky, S.cam, z, quality); // (the light records: collectLights fills them for either renderer)
  if (S.fogForce) sky.fog = S.fogForce;
  S.sky = sky;
  // snap the world offset to whole device pixels: pixel-art ground and sprites then round the
  // same way every frame instead of shimmering by a pixel against each other
  const offX = Math.round(DPR * (W / 2 - S.cam.x * z + shx)), offY = Math.round(DPR * (H / 2 - S.cam.y * z + shy));
  S.worldTf = [DPR * z, 0, 0, DPR * z, offX, offY];
  S.viewRect = view;
  const cx0 = Math.floor(view.x0 / CHUNK_PX), cx1 = Math.floor(view.x1 / CHUNK_PX), cy0 = Math.floor(view.y0 / CHUNK_PX), cy1 = Math.floor(view.y1 / CHUNK_PX);
  S.chunkView = [cx0, cx1, cy0, cy1];
  // the train I'm riding (if any)
  const meEnt = S.ents.get(S.myPedId);
  const myCar = S.ctrlKind === CTRL.RIDER && meEnt && meEnt.parent ? S.ents.get(meEnt.parent) : null;
  const myTrain = myCar && myCar.kind === K.TRAIN && myCar.d ? myCar.d.tr : -1;
  S.rideTrain = myTrain >= 0;   // (the art ahead follows the line: art2/game/host.js _prebakeList)
  const ug = S.ugLayer || 0;   // down the sewers or in the cave (shared/underground.js): the underground view draws the frame
  const sub = !!ug || !!(myCar && myCar.kind === K.TRAIN && (myCar.flags & 1)); // riding through the subway: only the tunnel
  // who is on screen, by kind
  // (an aircraft: drawn up the screen by its height - on screen when any of it, from its shadow on the ground to it, is)
  const upOf = (e) => (e.kind === K.VEH && S.airMod && S.airMod.liftOf && airDefOf(e) ? S.airMod.liftOf(e.ralt ?? (e.extra | 0) * 4) : 0);
  const vis = (e) => e.rx > view.x0 - 160 && e.rx < view.x1 + 160 && e.ry > view.y0 - 160 && e.ry - upOf(e) < view.y1 + 160;
  const peds = [], vehs = [], crates = [], bags = [], projs = [], balls = [], cars = [], riders = [];
  for (const e of S.ents.values()) {
    if (!vis(e) || !e.d) continue;
    if (((DIR && DIR.hideMe) || S.hideMe) && e === meEnt) continue;
    if (DIR && e !== meEnt && e !== myCar && DIR.hidden(e)) continue;   // (the camera's Show toggles: other players, people on foot, traffic - client/director.js)   // (the cinematic mode: your own character out of the picture; the arrival's, still on its train - client/ftue.js)
    if (S.map.cover && e !== meEnt && e !== myCar && coverHides(S.map, sp.x, sp.y, e.rx, e.ry) && !(e.kind === K.TRAIN && S.tunMod && S.tunMod.mouthCut(S.map, sp.x, sp.y, e.rx, e.ry, e.ra || 0))) continue;   // under a tunnel's hill you aren't under (shared/tunnels.js)
    if (e.kind === K.PED && e.parent) { const c = S.ents.get(e.parent); if (c && c.kind === K.TRAIN) { if (c.d && c.d.tr === myTrain) riders.push(e); continue; } } // riders of other trains are under the roof
    if (e.kind === K.TRAIN) cars.push(e);
    else if (e.kind === K.PED) peds.push(e);
    else if (e.kind === K.VEH) vehs.push(e);
    else if (e.kind === K.CRATE) crates.push(e);
    else if (e.kind === K.BAG) bags.push(e);
    else if (e.kind === K.PROJ) projs.push(e);
    else if (e.kind === K.BALL) balls.push(e);
  }
  if (S.stageCars) S.stageCars(cars, sp);   // (the arrival's train, this page's alone: client/ftue.js)
  // at the water's level: swimmers and boats (drawn under bridge decks)
  const swimmers = peds.filter((p) => !(p.flags & PF.INVEH) && p.swim);
  const boats = vehs.filter((v) => VEHICLE_BY_INDEX[v.d.m] && VEHICLE_BY_INDEX[v.d.m].kind === 'boat');
  const air = vehs.filter((v) => airDefOf(v));   // (aircraft: drawn over everything - drawOverlays, render/aircraft.js)
  return {
    dt, now, nowMs: performance.now(), fx, sp: S.specArt ? { x: S.cam.x, y: S.cam.y, a: 0, z: 0 } : sp, z, shx, shy, view, clock, rain, sky, quality, mark, spec: S.specArt,
    chunkView: S.chunkView, meEnt, myCar, myTrain, sub, ug,
    peds, vehs, crates, bags, projs, balls, cars, riders, swimmers, boats, air,
    insideB: null, roofArt: [], bl: [], bA: [], refl: [],
  };
}

// The visual simulation of the frame (see render): everything here runs whichever renderer draws.
function tickVisuals(F) {
  const { dt, now, view, sky, sub, fx } = F;
  S.boom.tick(F); if (!sub) S.camp.tick(F);   // (explosions' layers, wrecks in the air, hood riders; campfire embers)
  // walk-in shops: inside one, its roof fades away and the floor plan shows
  if (!sub && !F.spec) { const ra = DIR ? DIR.roofAt() : null; F.insideB = interiorTick(ra === false ? null : ra || F.sp, F.roofArt); }   // (a shot's camera inside a bar: its roof off; any other shot: every roof on - client/director.js)
  // grass, crops and bushes: trampled underfoot and flattened by wheels; trees shaken by cars (render/flora)
  if (!sub && S.flora) { S.flora.sky = sky; S.flora.update(dt, now, S.lastPeds || [], S.lastVehs || [], fx, sky); }
  // vehicles lean and sink, smoke, burn, skid, leave wakes, sound sirens; people bleed, spark, splash, land
  for (const v of F.vehs) vehVisual(v, now, dt);
  for (const p of F.peds) pedVisual(p, now);
  for (const p of F.riders) pedVisual(p, now);
  trainsTick(F.cars, F.riders);
  // buildings in view: see-through while they hide you, faded while you're inside
  if (!sub) buildingFades(F);
  // lights of the frame (for the light map, the puddles and the rain; lamps warm up, flashes die away)
  S.liteDt = dt;
  F.refl = sub ? NO_REFL : collectLights(sky, view, F.vehs, F.peds, dt, S.v2Drew === true);   // (S.v2Drew: art v2 drew the last frame - render)
  // the wet street: rain rings on open water, splashes through puddles, manhole steam, tyre spray
  if (!sub) {
    if (F.rain) S.wx.rainOnWater(view, dt);
    S.wx.splashes(F.peds.concat(F.vehs), fx, (v) => sfx('splash', v * 0.4), now);
    S.wx.steam(view, fx, dt, now, sky);
  }
  if (F.rain || S.wx.wet > 0.2) tyreSpray(F.vehs, dt);
  // rockets trail fire and smoke, fire arrows (30) burn, hunting arrows (24) don't; smashed hydrants gush
  for (const pr of F.projs) { const w = pr.d && pr.d.w; if (w === 24) continue; if (w === 30) { fx.fire(pr.rx + Math.cos(pr.ra) * 8, pr.ry + Math.sin(pr.ra) * 8); continue; } const up = S.art2 && S.art2.ready ? (pr.extra | 0) * 2.64 : 0; fx.fire(pr.rx - Math.cos(pr.ra) * 10, pr.ry - Math.sin(pr.ra) * 10 - up); fx.smoke(pr.rx, pr.ry - up, false); }   // (up: a missile's trail at its height in art v2)
  S.geysers = S.geysers.filter((gy) => gy.until > F.nowMs);
  for (const gy of S.geysers) fx.geyser(gy.x, gy.y);
  // street furniture that moves (none of it down in the subway)
  if (!sub) {
    doorsTick(view, F.peds, dt);
    baysTick(view, dt);
    garagesTick(view, dt);
    boathousesTick(view, dt, F.vehs);
    spikesTick(F.nowMs);
    gatesTick(view, dt);
    crossingsTick(view, dt);
    signalsTick(view);
    birdsTick(dt, view, F.vehs, F.peds);
  }
  S.lastPeds = F.peds; S.lastVehs = F.vehs;
  for (const v of F.vehs) { const d = VEHICLE_BY_INDEX[v.d.m]; if (d) { v._L = d.L; v._W = d.W; if (d.board) loadSkate(); } }   // (a board lying about: its riding ready - client/skate.js)
  S.trainCars = F.cars;
  fx.update(dt);
  soundFrame(F, S);   // engines, footsteps, the ambience, the places' music (client/sound/)
}

// The buildings in view this frame, with how see-through each is drawn: x-rayed while it hides you,
// faded while you're inside it.
function buildingFades(F) {
  const bl = S.buildings.inView(F.view), bA = [];
  S.bFade ??= new Map();
  for (const it of bl) {
    const inFade = (S.roofFade && S.roofFade[it.b.id]) || 0;
    const xray = !inFade && S.buildings.hides(it, F.sp.x, F.sp.y, 6) ? 1 : 0;
    const cur = S.bFade.get(it.b.id) || 0;
    const k = cur + (xray - cur) * (1 - Math.exp(-8 * F.dt));
    S.bFade.set(it.b.id, k);
    bA.push(Math.max(0.08, 1 - inFade * 0.92 - k * 0.6));
  }
  F.bl = bl; F.bA = bA;
}

// The v1 world: Canvas2D, painter's order, its own light map and post passes.
function drawWorldV1(F) {
  const { fx, now, dt, z, view, sky, sub, rain, quality, mark, sp, peds, vehs, crates, bags, projs, balls, cars, riders, swimmers, boats, myTrain, refl } = F;
  const [cx0, cx1, cy0, cy1] = F.chunkView;
  S.light.resize(W, H);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = '#10141c'; g.fillRect(0, 0, W, H);
  // crisp nearest-neighbour pixels at gameplay zoom; filtered only when zoomed out (fast driving)
  // so minified art doesn't shimmer
  g.imageSmoothingEnabled = z < 0.92;
  g.setTransform(...S.worldTf);

  // past the map's edge: open sea (shared/border.js)
  const WF = S.map.frame;   // (the world's frame: its edge, the ground chunks' grid)
  if (!sub && (view.x0 < 0 || view.y0 < 0 || view.x1 > WF.w * TILE || view.y1 > WF.h * TILE)) { g.fillStyle = '#1d5a86'; g.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0); }
  // ground chunks (none in the tunnel: its dark covers the whole view - baking the classic ground there was a phone's
  // whole frame, the owner's 2026-10-15 ride under Lucky Mesa)
  if (!sub) {
    for (let cy = Math.max(0, cy0); cy <= Math.min(Math.ceil(WF.h * TILE / CHUNK_PX) - 1, cy1); cy++)
      for (let cx = Math.max(0, cx0); cx <= Math.min(Math.ceil(WF.w * TILE / CHUNK_PX) - 1, cx1); cx++)
        g.drawImage(S.ground.get(cx, cy), cx * CHUNK_PX, cy * CHUNK_PX, CHUNK_PX + 0.5, CHUNK_PX + 0.5);
  }
  g.imageSmoothingEnabled = true;

  // animated water glints
  if (!sub) {
    drawWaterGlints(view, now);
    S.ground.shores.animate(g, view, now);
    const wetK = Math.max(S.rainK, S.wx.wet * 0.8);
    if (wetK > 0.01) { g.fillStyle = `rgba(30,50,80,${(0.17 * wetK).toFixed(3)})`; g.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0); }
  }
  mark('ground');
  if (!sub) S.wx.drawWaterSheen(g, view, sky, now);
  if (sub) { drawTunnel(g, S.map, view, now, S.platMod ? S.platMod.drawPlatforms : null); if (!S.platMod && !S.platP) S.platP = import('./render/tunnelplat.js').then((m) => { S.platMod = m; }).catch((e) => { console.warn('[platforms]', e); setTimeout(() => { S.platP = null; }, 30e3); }); }   // (the underground stations' platforms: render/tunnelplat.js)
  else fx.drawDecals(g, view, now, rain);
  // grass, crops, bushes and flower beds: sway, part round people, lie flat where cars went (render/flora)
  if (!sub && S.flora) {
    S.flora.drawLive(g, view, S.ground, sky);
    mark('flora');
  }
  if (!sub && S.farmArt) S.farmArt.drawV1(g, view, now);   // (the garden plots near you, the fields' rows: render/farmart.js)
  // the elevated highway: its shadow and the ramps' feet lie on the ground
  // (none of it down in the subway: the classic highway isn't even built for the tunnel view - it threw on World v3's
  // window, every frame, before the trains were drawn: the owner's 10-16 / 10-22 "this is what I see on the subway")
  const HW = sub ? null : S.highway, hv = HW ? HW.visible(view) : { slabs: [], pillars: [] };
  if (HW) { HW.drawShadows(g, hv.slabs, sky); HW.drawLow(g, hv.slabs); }
  // the sun's shadows: buildings (from just off screen too), trees and palms
  if (!sub && sky.sun > 0.05 && gfx.shadows > 0) {
    const reach = 90 * Math.min(3.2, sky.shadowLen);
    const near = S.buildings.inView({ x0: view.x0 - reach, y0: view.y0 - reach, x1: view.x1 + reach, y1: view.y1 + reach });
    drawContactShade(g, near, sky);
    drawBuildingShadows(g, near, sky);
    // every prop throws its own silhouette (render/shadows.js); the few drawn in code without a
    // sprite (lamp posts, poles) keep the soft blot
    castList.length = 0;
    if (gfx.shadows >= 2) {
    const blots = [];
    const seen = new Set();
    const addCast = (p) => {
      if (p.broken || seen.has(p)) return;
      seen.add(p);
      const t = p.t;
      if (NO_CAST.has(t)) return;
      if (S.flora && FLORA_PROPS.has(t)) { castList.push(S.flora.castFor(p)); return; }
      const fr = atlas.ready ? atlas.frames['prop_' + (t === 'billboard' ? 'billboard' + (p.ad || 0) : t === 'tent' ? 'tent' + (p.v || 0) : t)] : null;
      if (!fr) { if (TALL_SHADOW[t]) blots.push(p); return; }
      const grow = COUNTRY_GROW[t];
      if (COUNTRY_TALL[t]) { const s0 = PROP_SIZES[t], k = t === 'pumpjack' || t === 'otank' ? 1 : grow || 1, w = s0[0] * k, h = s0[1] * k; castList.push({ img: atlas.imgs[fr.a], fr, x: p.x, base: p.y + 4, w, h }); return; }
      const s = PROP_SIZES[t] || [24, 24];
      castList.push({ img: atlas.imgs[fr.a], fr, x: p.x, base: p.y + s[1] / 2 - 2, w: s[0], h: s[1] });
    };
    for (let cy = Math.max(0, cy0 - 1); cy <= cy1 + 1; cy++) for (let cx = Math.max(0, cx0 - 1); cx <= cx1 + 1; cx++) {
      for (const p of S.ground.overhead(cx, cy)) addCast(p);
      for (const p of S.ground.lowProps.get(cy * 1000 + cx) || []) addCast(p);
    }
    drawSpriteShadows(g, castList, sky);
    drawPropShadows(g, blots, sky, (p) => TALL_SHADOW[p.t]);
    }
  }
  // inside a walk-in shop: its floor plan, under the fading roof
  for (const id of F.roofArt) { const bb = S.map.buildings[id]; g.drawImage(interiorArt(S.map, bb), bb.tx * TILE, bb.ty * TILE); }
  mark('shadows');
  // the puddles (they catch the frame's lights) and the ripples on them
  if (!sub) {
    S.wx.drawPuddles(g, view, sky, gfx.reflections ? refl : [], rain, now, dt, quality);
    S.wx.drawRipples(g);
  }
  mark('lights+puddles');
  if (rain || S.wx.wet > 0.2) drawWetReflections(view, vehs, sky.night, now, dt);

  for (const b of bags) { g.save(); g.translate(b.rx, b.ry); g.rotate(b.ra); drawBag(g, b.d.t, now); g.restore(); }
  for (const c of crates) if ((c.flags & 3) === 0) drawCrateEnt(c, now);
  // water level first: swimmers, then boats - and the bridge decks drawn back over them, so
  // anything passing under a bridge really is under it
  const inWater = (e) => WATER_T[S.map.tileAtPx(e.rx, e.ry)] === 1 || S.map.tileAtPx(e.rx, e.ry) === T.BRIDGE;
  for (const p of swimmers) drawPed(p, now);
  for (const v of boats) drawVehicleEnt(v, now, dt);
  for (const v of boats) if (inWater(v)) coverWithBridge(v.rx, v.ry, 80);
  for (const p of swimmers) coverWithBridge(p.rx, p.ry, 20);
  // downed / dead peds lie on the ground under everything that stands
  const up = (e) => (e.rz || 0) > 0.01;
  for (const p of peds) if ((p.flags & (PF.DEAD | PF.DOWN | PF.STUN)) && !swimmers.includes(p) && !up(p)) drawPed(p, now);
  drawTrains(cars, riders, myTrain, sub, now);
  for (const b of balls) drawBall(b);
  // 3/4 view: buildings, vehicles, people, carried crates, trees and lamp posts drawn in order of
  // where they stand (north first), so whatever is behind a building is hidden by it
  const items = [];
  S.light.setRoofs(F.bl);
  for (let i = 0; i < F.bl.length; i++) items.push({ y: F.bl[i].y1, b: F.bl[i], a: F.bA[i] });
  for (const v of vehs) if (!boats.includes(v)) items.push({ y: levelKey(v.ry, v.rz || 0), v, z: v.rz || 0 });
  for (const p of peds) if (!swimmers.includes(p) && (up(p) || !(p.flags & (PF.DEAD | PF.DOWN | PF.STUN)))) items.push({ y: levelKey(p.ry, p.rz || 0) - ((p.flags & (PF.DEAD | PF.DOWN | PF.STUN)) ? 0.4 : 0), p, z: p.rz || 0 });
  for (const c of crates) if ((c.flags & 3) === 2) { const par = S.ents.get(c.parent); const pz = par ? par.rz || 0 : 0; items.push({ y: levelKey(par ? par.ry : c.ry, pz) + 0.5, c, z: pz }); }
  if (HW) HW.items(hv.slabs, hv.pillars, items);
  for (const c of crates) if ((c.flags & 3) === 1) items.push({ y: c.ry + 1, c });
  const poles = [];
  if (!sub) for (let cy = Math.max(0, cy0); cy <= cy1 + 1; cy++) for (let cx = Math.max(0, cx0); cx <= cx1; cx++)
    for (const p of S.ground.overhead(cx, cy)) {
      const tall = COUNTRY_TALL[p.t] || p.tall || 0; // masts, turbines, the port's cranes... stand up from their base: keep them while any of them shows
      if (p.x > view.x0 - 40 - tall * 0.5 && p.x < view.x1 + 40 + tall * 0.5 && p.y > view.y0 - 40 && p.y < view.y1 + 90 + tall) {
        items.push({ y: p.y + 8, o: p });
        if (p.t === 'upole') poles.push(p);
      }
    }
  items.sort((a, b) => a.y - b.y);
  const nightLit = F.clock.dark > 0.3;
  if (S.flora) S.flora.beginFrame();
  for (const it of items) {
    const lift = it.z ? liftOf(it.z) : 0;
    if (lift) { g.save(); g.translate(0, -lift); }
    if (it.b) S.buildings.draw(g, it.b, it.a);
    else if (it.slab) HW.drawSlab(g, it.slab);
    else if (it.pillar) HW.drawPillar(g, it.pillar);
    else if (it.v) drawVehicleEnt(it.v, now, dt);
    else if (it.p) { if (!drawOnStairs(g, S.map, it.p, () => drawPed(it.p, now))) drawPed(it.p, now); }
    else if (it.c) drawCrateEnt(it.c, now);
    else if (it.o) drawOverheadProp(g, it.o, it.o.t === 'lamp' ? (it.o._lv || 0) > 0.5 : nightLit);
    if (lift) g.restore();
  }
  // wading through tall grass and crops: the stalks in front of your legs drawn over them
  if (S.flora && !sub) S.flora.drawFront(g, peds.filter((p) => !(p.flags & (PF.INVEH | PF.DEAD | PF.DOWN))));
  // the wires strung between the utility poles, over everything at ground level
  if (poles.length) {
    if (!S.poleAt) { S.poleAt = new Map(); for (const p of S.map.props) if (p && p.t === 'upole') S.poleAt.set(`${Math.round(p.x)},${Math.round(p.y)}`, p); }
    drawWires(g, poles, (x, y) => S.poleAt.get(`${Math.round(x)},${Math.round(y)}`));
  }
  // your own boat stays readable under a bridge: a faint outline through the deck
  if (S.pred && S.pred.kind === 'veh') { const me = S.ents.get(S.ctrlId); const d = me && me.d ? VEHICLE_BY_INDEX[me.d.m] : null; if (d && d.kind === 'boat' && underBridge(me.rx, me.ry, d.L / 2)) outlineVehicle(me, d); }
  else if (S.pred) { const me = S.ents.get(S.ctrlId); if (me && me.swim && S.map.tileAtPx(me.rx, me.ry) === T.BRIDGE) { g.save(); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(me.rx, me.ry, 13, 0, 6.28); g.stroke(); g.restore(); } }
  // ...and so do you, walking or driving under the elevated highway
  if (S.pred && S.pred.kind !== 'fly') {
    const me = S.ents.get(S.ctrlId);
    if (me && (me.rz || 0) < 0.3 && underDeck(S.map, me.rx, me.ry)) {
      const d = S.pred.kind === 'veh' && me.d ? VEHICLE_BY_INDEX[me.d.m] : null;
      if (d) outlineVehicle(me, d);
      else { g.save(); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(me.rx, me.ry, 13, 0, 6.28); g.stroke(); g.restore(); }
    }
  }
  if (!sub) coverWalkIns(view);
  for (const pr of projs) {
    g.save(); g.translate(pr.rx, pr.ry); g.rotate(pr.ra);
    if (pr.d && (pr.d.w === 24 || pr.d.w === 30)) { const f = pr.d.w === 30; g.fillStyle = f ? '#3a2a22' : '#c8a46c'; g.fillRect(-11, -1, 22, 2); g.fillStyle = f ? '#ffb040' : '#d8dde2'; g.fillRect(10, -2, 3, 4); g.fillStyle = f ? '#1c1c20' : '#c84a32'; g.fillRect(-11, -3, 5, 6); }   // an arrow (30: a fire arrow)
    else { g.fillStyle = '#4a5a2a'; g.fillRect(-8, -3, 16, 6); g.fillStyle = '#c8262b'; g.fillRect(6, -3, 3, 6); }
    g.restore();
  }

  if (!sub) { // (none of it down in the subway)
    drawBays(view);
    drawGarageDoors(view);
    drawBoathouseRoofs(view);
    drawSpikes(view);
    drawAtmMarks(view, now);
    drawGates(view);
    drawCrossings(view, now);
    { const nt = !!(F.clock && F.clock.dark > 0.3); drawStationClocks(view, now, nt); drawBusBoards(view, now, nt); }
    drawTrainSigns(F);
    drawSkyShadows(F, false);
    drawBuoys(view, now);
    drawSignals(view);
    drawBirds();
  }
  if (S.flora && !sub) S.flora.leavesFrame(g, view, dt, false);
  fx.drawParticles(g);
  if (!sub) S.boom.drawWheels(g, F);   // (burning wheels)

  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (sub) drawSubwayLights(F.myCar, z, dt);
  mark('world');
  if (!sub) {
    S.wx.drawFog(g, sky, S.cam, z, W, H, DPR, now);
    mark('fog');
    S.light.applyLightMap(g, DPR);
    mark('lightmap');
    if (sky.night > 0.05) drawNightGlow(sky.night, peds, vehs);
    g.setTransform(...S.worldTf);
    S.fx.drawEmissive(g);
    if (gfx.reflections) S.wx.drawGlints(g, reflSrc, gfxQuality(), sky.night);
    // lit signs keep their colours at night: drawn again over the darkened scene
    if (selfLit.length) { g.globalAlpha = Math.min(0.85, sky.night); for (const p of selfLit) drawOverheadProp(g, p, true); g.globalAlpha = 1; }
    if (countryLit.length) { g.globalAlpha = Math.min(1, sky.night * 1.3); for (const p of countryLit) drawCountryEmissive(g, p, sky.night); g.globalAlpha = 1; }
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    mark('neon');
    S.light.applyGlows(g, DPR);
    mark('glows');
  }
  if (rain && !sub && !underCover(S.map, sp.x, sp.y)) drawRain(dt, sky, F.insideB);   // (none in a tunnel)
  mark('rain');
  if (!sub) S.light.post(g, DPR, now, gfx.tiltShift === true);
  mark('post');
  void sp;
}

// What stays sharp and unlit over the world: the aim line, name tags and markers; then the HUD bits.
// With the art v2 world (v2) this canvas is a transparent layer over it: cleared, then the rain
// streaks and the markers v1 draws inside its world pass go on it here.
function drawOverlays(F, v2) {
  const { sp, now, z } = F;
  if (v2) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (F.rain && !F.sub && !underCover(S.map, sp.x, sp.y)) drawRain(F.dt, F.sky, F.insideB);   // (none in a tunnel)
    g.setTransform(...S.worldTf);
  }
  const clean = !!(DIR && DIR.clean);   // (the cinematic mode's clean screen: no marks, labels, sights or HUD bits)
  if (v2 && !F.sub) {   // (none of the city's marks down in the subway's tunnel)
    if (!clean) drawAtmMarks(F.view, now);
    if (!clean && settings.shopMarks !== false && S.art2.shopMarks) { if (S.storeIcons) S.art2.shopMarks(g, F, S.storeIcons.drawBadge, S.storeIcons.STORE_ICON); else S.storeIconsP ||= import('./storeicons.js').then((m) => { S.storeIcons = m; }).catch(() => { S.storeIconsP = null; }); }   // (the store icons over doors near you: art2/game/host.js, client/storeicons.js)
    { const nt = !!(F.clock && F.clock.dark > 0.3); drawStationClocks(F.view, now, nt); drawBusBoards(F.view, now, nt); }   // (the departure boards: pixel signs standing in the world - render/busboard.js)
    drawTrainSigns(F);
    drawSkyShadows(F, true);
    drawBuoys(F.view, now);
    if (!clean) drawArt2Marks(F);
    S.camp.draw(g, F); S.boom.draw(g, F, W, H, DPR);   // (the campfires' haze; the fireballs, plumes, shockwaves, the flash)
    if (S.carry) S.carry.draw(g, F);   // (a felled tree toppling; flares, glow sticks and lanterns on the ground)
    if (S.flies) S.flies.draw(g, F, gfx);   // (the fireflies after dark: render/fireflies.js, loaded the first night - never on Low)
    else if (gfx.particles && F.sky && F.sky.night > 0.3 && !S.fliesAsk) { S.fliesAsk = 1; import('./render/fireflies.js').then((m) => { S.flies = new m.Fireflies(S); }).catch((e) => console.warn('[fireflies]', e)); }
  }
  g.setTransform(...S.worldTf);
  if (S.carry && !F.sub) S.carry.over(g, F);   // (both views: a tree falling, the trunks lying, the police dogs' leads)
  if (S.mus && !F.sub) S.mus.draw(g, F);
  if (S.fun && !F.sub) S.fun.draw(g, F);
  if (S.leans && !F.sub) drawLeans(g, S, S.loopClock);   // (shooting out of a car's window: the arm and the gun - render/fx.js)
  if (F.air.length) { if (S.airMod) S.airMod.drawAir(g, F, S, F.dt, v2); else loadAir(); }   // (helicopters and planes, their shadows: render/aircraft.js)
  else if (S.airMod && !F.sub) S.airMod.drawAir(g, F, S, F.dt, v2);   // (a rescue call's flare; the helipads' H only while you fly)
  else if (S.me && S.me.job && (S.me.job.flare || S.me.job.area)) loadAir();   // (a rescue's smoke flare: drawn there too - loaded once a call's out)
  if (S.fireMod && !F.sub) S.fireMod.draw(g, F, S);   // (the fires on the ground, the hoses: render/firejob.js)
  drawBowling(F);
  if (S.poolView && !F.sub) S.poolView.draw(g, F, { walkInAt });
  if (S.casView && !F.sub) S.casView.draw(g, F, { walkInAt });   // (the wheels, the cards, the reels: client/casinoview.js)   // (the balls on the pool tables: client/poolview.js)
  drawCinema(F);
  drawDriveIn(F, v2);
  drawVault(F);
  if (S.soc) S.soc.draw(g, F, v2);   // (car soccer: the ball, the goals, the pads, the score - client/carsoccer.js)
  // aim sight for sticks / touch (the mouse has its own cursor)
  if (!clean && input.device !== 'keyboard' && S.playing && S.me && !S.me.dead && performance.now() - (S.lastAimAt || 0) < 250) {
    const ta = touchAimState();
    const fire = S.lastFire || ta.firing;
    const a = S.lastAim, x0 = sp.x + Math.cos(a) * 22, y0 = sp.y + Math.sin(a) * 22;
    g.save();
    g.strokeStyle = fire ? 'rgba(255,70,60,.85)' : 'rgba(255,255,255,.55)';
    g.lineWidth = 2; g.setLineDash([6, 6]); g.lineDashOffset = -now * 40;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(sp.x + Math.cos(a) * 190, sp.y + Math.sin(a) * 190); g.stroke();
    g.setLineDash([]);
    g.beginPath(); g.arc(sp.x + Math.cos(a) * 190, sp.y + Math.sin(a) * 190, fire ? 7 : 5, 0, 6.28); g.stroke();
    g.restore();
  }

  // the ore veins at the quarry and the mine (once you're near: client/underground/view.js), the ring while you mine
  nearVeins(sp); drawVeinsTop(F); drawMineRing(F);
  if (S.skate && S.pred && S.pred.kind === 'ped' && S.pred.mods && S.pred.mods.board) S.skate.drawWorld(g, sp, S.pred.s);   // (the balance on a rail or in a manual)
  if (S.fish) S.fish.drawWorld(g);   // (the lines out, your cast's meter)
  tunnelsTop(F);   // the hills over the tunnels, their portals, the inside of the one you're in (client/tunnels.js)
  // name tags + public flares + rumor marker
  { const lab = DIR ? DIR.labels() : null;   // (the camera's Show: name tags, the marks over heads - client/director.js)
    if (!lab) { if (!clean) drawWorldLabels(F.peds, F.vehs, now, z); }
    else if (!clean || lab.tags || lab.marks) drawWorldLabels(F.peds, F.vehs, now, z, { tags: lab.tags, marks: lab.marks, rest: !clean }); }
  if (!clean && S.me && S.me.job && S.me.job.veh && F.view) drawJobTruck(S.me.job.veh, F.view, now, z, F.vehs);
  else if (!clean && S.me && S.me.car && F.view && !(DIR && DIR.hideMe)) drawMyCar(S.me.car, F.view, now, z, F.vehs);   // (your starter car, parked: server starter.js marker)
  if (!clean && S.me && S.me.job && F.view) { if (S.jobWay) S.jobWay.drawJobWay(g, S, F.view, sp, now, z); else if (!S.jobWayAsk) { S.jobWayAsk = 1; import('./jobway.js').then((m) => { S.jobWay = m; }).catch(() => { S.jobWayAsk = 0; }); } }   // (the job's arrow at the screen's edge, its search circle: client/jobway.js)
  // out past the map's edge: the arrow home at your feet, and the warning (shared/border.js)
  const edge = S.playing && S.me && !S.me.dead ? edgeInfo(sp.x, sp.y, EDGE_I, S.map && S.map.frame) : null;
  if (edge && edge.d > 0 && !clean) drawEdgeArrow(sp, edge, now);
  edgeWarn(edge && edge.d > 0 ? (edge.d > EDGE_SLOW ? 2 : 1) : 0);

  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.stars) {   // at the observatory's eyepiece: the night sky a few seconds (walking off ends it)
    const st = S.stars, t = (performance.now() - st.t0) / 1000;
    if (st.px === null) { st.px = sp.x; st.py = sp.y; }
    if (t > st.dur || Math.hypot(sp.x - st.px, sp.y - st.py) > 24) S.stars = null;
    else if (drawStarView) drawStarView(g, canvas.width / DPR, canvas.height / DPR, st, t);
  }

  // HUD bits
  if (clean) { if (S.hud.info) S.hud.info.frame({ now: performance.now(), cine: true }); if (S.cineGrab) { const fn = S.cineGrab; S.cineGrab = null; fn(canvas, worldCv); } return; }   // (the cinematic hint strip: client/hudinfo.js)   // (the cinematic mode's clean screen: none - and its picture, taken now)
  if (S.skate && S.me && S.me.sk) S.skate.drawHud(g, W, H, S.me.sk, now);
  // (on a surfboard: this ride's points, the last one's, your best - server surf.js; on a horse: its wind, the hire's
  // clock - server horses.js: client/ridehud.js, loaded the first time)
  if (S.me && (S.me.surf || S.me.horse)) {
    if (S.rideHud) { if (S.me.surf) S.rideHud.drawSurfHud(g, W, H, S, S.me.surf, now); if (S.me.horse) S.rideHud.drawHorseHud(g, W, H, S, S.me.horse, now); }
    else if (!S.rideHudAsk) { S.rideHudAsk = 1; import('./ridehud.js').then((m) => { S.rideHud = m; }).catch((e) => { S.rideHudAsk = 0; console.warn('[ridehud]', e); }); }
  }
  if (S.fish) S.fish.drawHud(g, W, H);   // (the fight, the prompts, the catch card)   // (on a skateboard: the combo, the score, the special meter, a session)
  // (where you are: the water doesn't change it - a river, a lake, the sea near land keep the name - client/areaname.js)
  { const me = F.meEnt, cv = S.ctrlKind === CTRL.DRIVER || S.ctrlKind === CTRL.PASSENGER ? S.ents.get(S.ctrlId) : null, cd = cv && cv.d && VEHICLE_BY_INDEX[cv.d.m];
    const area = (S.area ||= new AreaTracker()).update(S.map, sp.x, sp.y, performance.now() / 1000, { train: !!(F.myCar && F.myCar.kind === K.TRAIN), afloat: !!(me && me.swim) || !!(cd && cd.kind === 'boat') || !!(S.me && S.me.bus && S.me.bus.k === 'ferry') });
    if (area) { S.district = area.name; S.hud.showDistrict(area.name, area.isl); } }
  S.hud.setClock(S.loopTime, S.weather);
  { const mp = S.ents.get(S.myPedId); S.hud.calm(!!(S.playing && mp && mp.d && mp.d.st && S.me && !S.me.dead), performance.now(), !!(S.homeIn && input.device === 'touch')); }   // (#375; at home on a phone, the prompt fades when you're still)
  // the GPS route to your waypoint (else your job's) along the roads, on the radar and the map (client/route.js; worked
  // out again only when you stray from it or the waypoint changes)
  if (S.router) { const dv = S.ctrlKind === CTRL.DRIVER || S.ctrlKind === CTRL.PASSENGER, to = S.waypoint || (S.jobWay && S.jobWay.routeTo(S, dv)); S.hud.route = to && S.playing && S.me && !S.me.dead ? S.router.update(sp, to, dv) : null; }
  S.hud.drawRadar(sp.x, sp.y, sp.a);
  {
    const showTouch = input.device === 'touch' && S.playing;
    if (showTouch !== S.uiTouch) { S.uiTouch = showTouch; $('touch').classList.toggle('hidden', !showTouch); }
    const inVeh = S.ctrlKind === CTRL.DRIVER || S.ctrlKind === CTRL.PASSENGER;
    if (inVeh !== S.uiInVeh) { S.uiInVeh = inVeh; document.body.classList.toggle('in-veh', inVeh); }
    const onBoard = !inVeh && !!(S.pred && S.pred.kind === 'ped' && S.pred.mods && S.pred.mods.board);   // (riding a skateboard: the dive button ollies, the CAR button steps off)
    if (onBoard !== S.uiOnBoard) { S.uiOnBoard = onBoard; document.body.classList.toggle('on-board', onBoard); }
    const inAir = S.ctrlKind === CTRL.DRIVER && !!airDefOf(S.ents.get(S.ctrlId));   // (at the controls of an aircraft: the ▲ / ▼ buttons)
    if (inAir !== S.uiInAir) { S.uiInAir = inAir; document.body.classList.toggle('in-air', inAir); }
    const dead = !!(S.me && S.me.dead);
    if (dead !== S.uiDead) { S.uiDead = dead; document.body.classList.toggle('dead', dead); }
    // the touch slots: what each holds for what you're doing (shared/controls.js; client/touchslots.js, loaded the first time)
    if (input.device === 'touch') { if (S.slots) S.slots.tick(inVeh, inAir, onBoard); else if (!S.slotsAsk) { S.slotsAsk = 1; import('./touchslots.js').then((m) => { S.slots = m.makeSlots(undefined, { ctx: { S, CTRL, WEAPONS, VEHICLE_BY_INDEX, PF } }); setTouchAim(m.touchAim); }).catch((e) => { S.slotsAsk = 0; console.warn('[touchslots]', e); }); } }
    if (S.pred && S.pred.kind === 'ped') { const st = Math.round(S.pred.s.stamina); if (st !== S.uiSt) { S.uiSt = st; const sp = Math.min(100, st / ((S.pred.mods && S.pred.mods.staminaMax) || 100) * 100); S.uiStFull = sp >= 99.5; $('st-fill').style.width = sp + '%'; } }
    // the vitals' numbers, the vehicle chip, the job card's clock, the hint strips, the prompt by you (client/hudinfo.js)
    if (S.hud.info) { const pe = S.ents.get(S.myPedId); S.hud.info.frame({ now: performance.now(), veh: inVeh ? S.ents.get(S.ctrlId) : null, driver: S.ctrlKind === CTRL.DRIVER, board: onBoard, swim: !!(pe && pe.swim && !inVeh), cine: !!(DIR && DIR.clean), pred: S.pred, stam: S.uiSt, stFull: inVeh || S.uiStFull !== false, dead: !!(S.me && S.me.dead) }); }
  }
  if (S.bigmap) { padMapLook(Math.min(0.05, F.dt || 0.016)); S.hud.drawBigMap(sp.x, sp.y, sp.a, { cats: mapwp.cats, route: S.hud.route, cross: input.device === 'gamepad' }); }
  if ((F.nowMs | 0) % 500 < 20) S.hud.setNet(`${S.practice ? 'OFFLINE PRACTICE · ' : ''}${S.fps} fps · ${Math.round(S.rtt)} ms · ${S.ents.size} ents`);
}

// Urban wildlife (GDD §10): client-side pigeons/gulls that fly in from off screen, land, and scatter from cars and
// runners (client/birds.js; the art v2 renderer draws flock.list too - host.js)
const flock = new Flock();
const birds = flock.list;
function birdsTick(dt, view, vehs, peds) { flock.tick(dt, view, S.cam, S.map, vehs, peds); }
function drawBirds() {
  for (let i = birds.length - 1; i >= 0; i--) {
    const b = birds[i];
    if (b.fly) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(b.x - 3 + b.z * 0.25, b.y + 2 + b.z * 0.15, 6, 3); }   // (its shadow, away on the ground)
    g.save(); g.translate(b.x, b.y - b.z * 0.6); g.rotate(b.a);
    const s = b.fly ? 1.4 : 1;
    g.fillStyle = b.gull ? '#f2f2f2' : '#8a8f9a';
    g.beginPath(); g.ellipse(0, 0, 4 * s, 2.6 * s, 0, 0, 6.28); g.fill();
    if (b.fly) { const w = Math.sin(b.fly * 30) * 5; g.fillRect(-2, -2.5 - 4 - w * 0.4, 4, 4 + w * 0.4); g.fillRect(-2, 2.5, 4, 4 + w * 0.4); }
    g.fillStyle = b.gull ? '#ffc23d' : '#3a3f4a'; g.beginPath(); g.arc(3.5 * s, Math.sin(b.peck * 6) * 0.6, 1.6 * s, 0, 6.28); g.fill();
    g.restore();
  }
}

function drawWaterGlints(view, now) {
  g.fillStyle = 'rgba(255,255,255,.35)';
  const t0 = Math.floor(view.x0 / TILE), t1 = Math.floor(view.x1 / TILE), u0 = Math.floor(view.y0 / TILE), u1 = Math.floor(view.y1 / TILE);
  for (let ty = u0; ty <= u1; ty += 2) for (let tx = t0; tx <= t1; tx += 2) {
    const t = S.map.tileAt(tx, ty);
    if (t !== 6 && t !== 7) continue;
    const ph = (now * 0.8 + ((tx * 7 + ty * 13) % 10) / 10) % 1;
    if (ph > 0.5) continue;
    g.fillRect(tx * TILE + ((tx * 11) % 24), ty * TILE + ((ty * 5) % 24) + ph * 6, 6, 1.5);
  }
}

function drawCrateEnt(c, now) {
  let lift = (c.flags & 3) === 0 ? c.hp * 64 : (c.flags & 3) === 1 ? 26 : 0;
  if ((c.flags & 3) === 2) { const par = S.ents.get(c.parent); const pd = par && par.d ? VEHICLE_BY_INDEX[par.d.m] : null; if (pd) lift = vehLift(pd) / 0.6 + 4 + c.hp * 64; } // on the bed: up with the body (a forklift's forks: up with them)
  g.save();
  if (lift > 1) { g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(c.rx + 3, c.ry + 3, 13, 10, 0, 0, 6.28); g.fill(); }
  g.translate(c.rx, c.ry - lift * 0.6);
  g.rotate(c.ra);
  const sc = (c.flags & 3) === 0 ? 1 + lift / 120 : 1;
  g.scale(sc, sc);
  drawCrate(g, c.d.t, c.d.l, now);
  g.restore();
  if (c.d.t >= 3 && (c.flags & 3) === 0) {
    g.save(); g.globalAlpha = 0.5 + 0.3 * Math.sin(now * 4);
    g.strokeStyle = c.d.t === 4 ? '#ffd36b' : '#c07aff'; g.lineWidth = 2;
    g.beginPath(); g.arc(c.rx, c.ry, 18, 0, 6.28); g.stroke(); g.restore();
  }
}

const SEAT_BIKE = [[2, 0], [-12, 0]];
const RIDER_H = 28; // art rows from the top of the head down to the hips
// A rider astride a bike or jet ski: the upper body of the drawn character, facing the way the
// vehicle points, sat on the saddle (legs hidden by the bodywork).
function drawRider(p, v, def, seat) {
  const [x, y0] = localToWorld(v.rx, v.ry, v.ra, seat[0], seat[1]);
  const d8 = dir8(v.ra);
  const body = bodySprite(p.d.app, d8, 'idle', 0, 0);
  const lift = vehLift(def) + 2;
  if (body) {
    const sc = CSCALE * 0.92;
    g.save(); g.translate(x, y0 - lift); g.scale(sc, sc);
    g.imageSmoothingEnabled = false;
    g.drawImage(body, 0, 0, CW, RIDER_H, -CW / 2, -RIDER_H + 4, CW, RIDER_H);
    g.imageSmoothingEnabled = true;
    g.restore();
    return;
  }
  const spr = pedSprite(p.d.app, 'idle', 0, 0);
  g.save(); g.translate(x, y0 - lift); g.rotate(v.ra); g.drawImage(spr, -PED_BOX / 2 * 0.9, -PED_BOX / 2 * 0.9, PED_BOX * 0.9, PED_BOX * 0.9); g.restore();
}
const PED_SCALE = 1.18; // characters a touch smaller than before (was 1.35) - purely visual, physics radius unchanged
const PED_BUILD_SCALE = [0.92, 1, 1.07, 1.16]; // frail, average, tough, brute
// Home garage doors: roll up when your car pulls up to a garage you own (or when the server says
// a car was just parked / taken out).
function garagesTick(view, dt) {
  const mine = new Set(((S.me && S.me.homes) || []).map((h) => h.id));
  const myCar = S.pred && S.pred.kind === 'veh' ? S.pred.s : null;
  for (const gr of S.map.garages || []) {
    const h = S.map.homes[gr.home];
    if (!h || !h.garageDoor) continue;
    const d = h.garageDoor;
    if (d.x < view.x0 - 100 || d.x > view.x1 + 100 || d.y < view.y0 - 100 || d.y > view.y1 + 100) continue;
    const near = myCar && mine.has(gr.home) && Math.hypot(myCar.x - h.garage.x, myCar.y - h.garage.y) < 170;
    const want = near || (S.garageOpen[gr.home] || 0) > performance.now() ? 1 : 0;
    S.garageAnim[gr.home] = (S.garageAnim[gr.home] || 0) + (want - (S.garageAnim[gr.home] || 0)) * (1 - Math.exp(-4 * dt));
  }
}
function drawGarageDoors(view) {
  for (const gr of S.map.garages || []) {
    const h = S.map.homes[gr.home];
    if (!h || !h.garageDoor) continue;
    const d = h.garageDoor;
    if (d.x < view.x0 - 100 || d.x > view.x1 + 100 || d.y < view.y0 - 100 || d.y > view.y1 + 100) continue;
    const k = S.garageAnim[gr.home] || 0;
    const x = d.x - d.w / 2 + 3, w = d.w - 6, depth = 22;
    const y0 = gr.south ? d.y - depth : d.y;
    // dark interior shows as the door lifts
    g.fillStyle = '#16171b'; g.fillRect(x, y0, w, depth);
    // the door: corrugated panel, shrinking toward the top as it rolls up
    const dh = depth * (1 - k);
    const dy = gr.south ? d.y - depth : d.y + (depth - dh);
    g.fillStyle = '#c9c5bb'; g.fillRect(x, gr.south ? dy : dy, w, dh);
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let yy = 0; yy < dh; yy += 4) g.fillRect(x, (gr.south ? dy : dy) + yy, w, 1);
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.5; g.strokeRect(x, y0, w, depth);
  }
}

// Boathouse roofs over the waterfront homes' slips: a gabled tin roof that turns see-through
// while a boat (or anybody) is underneath, so you can see what's moored there.
function boathousesTick(view, dt, vehs) {
  S.bhFade ??= [];
  const list = S.map.boathouses || [];
  for (let i = 0; i < list.length; i++) {
    const bh = list[i];
    const x = bh.tx * TILE - 6, y = bh.ty * TILE - 6, w = bh.tw * TILE + 12, h = bh.th * TILE + 12;
    if (x > view.x1 || x + w < view.x0 || y > view.y1 || y + h < view.y0) continue;
    let under = false;
    for (const v of vehs) if (v.rx > x - 20 && v.rx < x + w + 20 && v.ry > y - 20 && v.ry < y + h + 20) { under = true; break; }
    const me = S.ents.get(S.ctrlId);
    if (me && me.rx > x - 30 && me.rx < x + w + 30 && me.ry > y - 30 && me.ry < y + h + 30) under = true;
    const cur = S.bhFade[i] || 0;
    S.bhFade[i] = cur + ((under ? 1 : 0) - cur) * (1 - Math.exp(-6 * dt));
  }
}
function drawBoathouseRoofs(view) {
  S.bhFade ??= [];
  const list = S.map.boathouses || [];
  for (let i = 0; i < list.length; i++) {
    const bh = list[i];
    const x = bh.tx * TILE - 6, y = bh.ty * TILE - 6, w = bh.tw * TILE + 12, h = bh.th * TILE + 12;
    if (x > view.x1 || x + w < view.x0 || y > view.y1 || y + h < view.y0) continue;
    const k = S.bhFade[i] || 0;
    g.save();
    g.globalAlpha = 1 - k * 0.72;
    const along = bh.dx !== 0;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 6, y + 8, w, h);
    // two pitches either side of the ridge, corrugated
    const lit = '#9aa3a8', dark = '#737c82';
    if (along) {
      g.fillStyle = lit; g.fillRect(x, y, w, h / 2);
      g.fillStyle = dark; g.fillRect(x, y + h / 2, w, h / 2);
      g.fillStyle = 'rgba(0,0,0,.14)'; for (let k2 = x + 3; k2 < x + w; k2 += 6) g.fillRect(k2, y, 2, h);
      g.fillStyle = '#c4ccd0'; g.fillRect(x, y + h / 2 - 1.5, w, 3);
    } else {
      g.fillStyle = lit; g.fillRect(x, y, w / 2, h);
      g.fillStyle = dark; g.fillRect(x + w / 2, y, w / 2, h);
      g.fillStyle = 'rgba(0,0,0,.14)'; for (let k2 = y + 3; k2 < y + h; k2 += 6) g.fillRect(x, k2, w, 2);
      g.fillStyle = '#c4ccd0'; g.fillRect(x + w / 2 - 1.5, y, 3, h);
    }
    g.strokeStyle = 'rgba(30,34,38,.7)'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    g.restore();
  }
}

// Paint-shop shutters: roll down over the bay (and the car in it) while it's being sprayed.
function baysTick(view, dt) {
  for (let i = 0; i < (S.map.bays || []).length; i++) {
    const b = S.map.bays[i];
    const x = b.tx * TILE, y = b.ty * TILE, w = b.tw * TILE, h = b.th * TILE;
    if (x > view.x1 || x + w < view.x0 || y > view.y1 || y + h < view.y0) continue;
    const want = S.bayOpen[i] === false ? 1 : 0;
    S.bayAnim[i] = (S.bayAnim[i] || 0) + (want - (S.bayAnim[i] || 0)) * (1 - Math.exp(-5 * dt));
  }
}
function drawBays(view) {
  for (let i = 0; i < (S.map.bays || []).length; i++) {
    const b = S.map.bays[i];
    const x = b.tx * TILE, y = b.ty * TILE, w = b.tw * TILE, h = b.th * TILE;
    if (x > view.x1 || x + w < view.x0 || y > view.y1 || y + h < view.y0) continue;
    const k = S.bayAnim[i] || 0;
    // shutter rolled up at the entrance
    const fy = b.south ? y + h : y;
    g.fillStyle = '#6b6f78'; g.fillRect(x - 2, b.south ? fy - 5 : fy, w + 4, 5);
    if (k < 0.01) continue;
    // closed (or closing): corrugated shutter + roof over the whole bay
    const ch = h * k;
    const cy = b.south ? y : y + h - ch;
    g.fillStyle = '#7a7f88'; g.fillRect(x - 2, cy, w + 4, ch);
    g.fillStyle = 'rgba(0,0,0,.25)';
    for (let yy = cy + 3; yy < cy + ch; yy += 6) g.fillRect(x - 2, yy, w + 4, 2);
    g.fillStyle = '#ffd400'; g.font = '700 12px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center';
    if (k > 0.7) g.fillText('SPRAY & GO', x + w / 2, cy + ch / 2 + 4);
  }
}

// Soccer ball / volleyball: shadow on the ground, the ball lifted by its height.
function drawBall(b) {
  const z = (b.extra || 0) * 2;
  if (b.d.t === 6) { // a tennis ball (server tennis.js): small, yellow-green, its shadow below it
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(b.rx + z * 0.15, b.ry + z * 0.25 + 1, 2.4, 1.4, 0, 0, 6.28); g.fill();
    g.fillStyle = '#d8e83a'; g.beginPath(); g.arc(b.rx, b.ry - z - 2, 2.2, 0, 6.28); g.fill();
    return;
  }
  if (b.d.t === 5) { // a grenade (server grenades.js): small, olive, its shadow below it
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(b.rx + z * 0.15, b.ry + z * 0.25 + 1, 3, 1.6, 0, 0, 6.28); g.fill();
    g.fillStyle = '#4c5a2c'; g.beginPath(); g.ellipse(b.rx, b.ry - z - 3, 2.6, 3.2, 0, 0, 6.28); g.fill(); g.strokeStyle = '#1e2410'; g.lineWidth = 0.7; g.stroke();
    g.fillStyle = '#9aa0a6'; g.fillRect(b.rx - 1, b.ry - z - 7, 2, 1.6);
    return;
  }
  if (b.d.t === 4) { // a bowling ball (Pinwheel Lanes): small and glossy
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(b.rx + 0.5, b.ry + 0.6, 3.8, 1.8, 0, 0, 6.28); g.fill();
    g.fillStyle = '#23409a'; g.beginPath(); g.arc(b.rx, b.ry - 3.4, 3.6, 0, 6.28); g.fill(); g.strokeStyle = '#0c1430'; g.lineWidth = 0.6; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(b.rx - 1.2, b.ry - 4.6, 0.9, 0, 6.28); g.fill();
    return;
  }
  if (b.d.t === 3) { // a basketball
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(b.rx + z * 0.15, b.ry + z * 0.25 + 1, 4.6, 2.6, 0, 0, 6.28); g.fill();
    g.fillStyle = '#e0702a'; g.beginPath(); g.arc(b.rx, b.ry - z - 4.6, 4.6, 0, 6.28); g.fill(); g.strokeStyle = '#1e1a18'; g.lineWidth = 1; g.stroke();
    return;
  }
  if (b.d.t === 2) { // a golf ball: small and white, its shadow below it
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(b.rx + z * 0.15, b.ry + z * 0.25 + 1, 2.6, 1.6, 0, 0, 6.28); g.fill();
    g.fillStyle = '#f6f6f2'; g.beginPath(); g.arc(b.rx, b.ry - z - 2, 2.6, 0, 6.28); g.fill(); g.strokeStyle = '#3a3f48'; g.lineWidth = 0.8; g.stroke();
    return;
  }
  const volley = b.d.t === 1;
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(b.rx + z * 0.15, b.ry + z * 0.25 + 4, 7 - Math.min(3, z / 40), 4, 0, 0, 6.28); g.fill();
  const y = b.ry - z;
  g.fillStyle = volley ? '#f7e27a' : '#f8f8f8'; g.beginPath(); g.arc(b.rx, y, 7, 0, 6.28); g.fill();
  g.strokeStyle = '#1b2333'; g.lineWidth = 1.5; g.stroke();
  g.save(); g.translate(b.rx, y); g.rotate(b.ra || 0);
  if (volley) { g.strokeStyle = '#2350c8'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 4, 0.5, 2.6); g.stroke(); g.beginPath(); g.arc(0, 0, 4, 3.6, 5.7); g.stroke(); }
  else { g.fillStyle = '#1b1d22'; g.beginPath(); for (let k = 0; k < 5; k++) { const a = k * 1.2566; g.lineTo(Math.cos(a) * 2.6, Math.sin(a) * 2.6); } g.fill(); for (let k = 0; k < 5; k++) { const a = k * 1.2566 + 0.63; g.beginPath(); g.arc(Math.cos(a) * 6, Math.sin(a) * 6, 1.6, 0, 6.28); g.fill(); } }
  g.restore();
}

// Walk-in buildings. Inside one, its floor plan shows under a faded roof; from outside, the roof
// is drawn back over anyone in there, and the sliding doors open as people come and go.
function walkInAt(x, y) {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  const t = S.map.tileAt(tx, ty);
  if (t !== T.FLOOR && t !== T.COUNTER) return null;
  const b = S.map.buildings[S.map.bld[S.map.idx(tx, ty)]];   // (m.idx: the map is a window onto World v3's - ty * w + tx found nobody inside a shop away from the window's corner, the owner's Copper Gulch Clinic, 2026-10-15)
  return b && b.walkIn ? b : null;
}
// The walk-in you're standing in (riding the subway under a shop doesn't open it), easing every
// walk-in's roof fade; `art` gets the ones whose floor plan shows this frame.
function interiorTick(sp, art) {
  // (a balloon over a shop doesn't open it, nor a train under it; cuffed - custody.js walks you - it does)
  const cuffed = S.ctrlKind === CTRL.RIDER && !!S.ents.get(S.myPedId)?.d?.cf;
  const b = sp && S.playing && (S.ctrlKind !== CTRL.RIDER || cuffed) && !(S.me && S.me.ride) && !(S.pred && S.pred.air) ? walkInAt(sp.x, sp.y) : null;   // (nor a helicopter down on its roof: H59; sp null: a shot's camera keeps every roof on)
  S.roofFade ??= {};
  if (b) S.roofFade[b.id] ||= 0.01;
  for (const k in S.roofFade) {   // (every roof that is off, not the map's list: 12-27, one left the list and stayed off)
    const want = b && b.id === +k ? 1 : 0, cur = S.roofFade[k];
    if (!want && cur < 0.01) { delete S.roofFade[k]; continue; }
    S.roofFade[k] = cur + (want - cur) * 0.15;
    art.push(+k); // its floor plan is drawn: the lifted building above it fades out
  }
  return b;
}
// shop sliding doors open as people come and go
function doorsTick(view, peds, dt) {
  S.doorAnim ??= {};
  for (const id of S.map.walkIns || []) {
    const b = S.map.buildings[id];
    if (!b || !b.walkIn) continue;   // (World v3's window: a building it doesn't hold)
    const x0 = b.tx * TILE, y0 = b.ty * TILE, x1 = x0 + b.tw * TILE, y1 = y0 + b.th * TILE;
    if (x1 < view.x0 || x0 > view.x1 || y1 < view.y0 || y0 > view.y1) continue;
    for (let i = 0; i < b.walkIn.units.length; i++) {
      const u = b.walkIn.units[i];
      const dx = (u.door.tx + u.door.w / 2) * TILE, dy = (u.door.ty + 0.5) * TILE;
      const near = peds.some((p) => !(p.flags & PF.INVEH) && Math.hypot(p.rx - dx, p.ry - dy) < 56);
      const key = id * 16 + i;
      S.doorAnim[key] = (S.doorAnim[key] || 0) + ((near ? 1 : 0) - (S.doorAnim[key] || 0)) * (1 - Math.exp(-9 * dt));
    }
  }
}
function coverWalkIns(view) {
  for (const id of S.map.walkIns || []) {
    const b = S.map.buildings[id];
    if (!b || !b.walkIn) continue;   // (World v3's window: a building it doesn't hold)
    const x0 = b.tx * TILE, y0 = b.ty * TILE, x1 = x0 + b.tw * TILE, y1 = y0 + b.th * TILE;
    if (x1 < view.x0 || x0 > view.x1 || y1 < view.y0 || y0 > view.y1) continue;
    for (let i = 0; i < b.walkIn.units.length; i++) drawShopDoor(g, b.walkIn.units[i], b.walkIn.south, S.doorAnim[id * 16 + i] || 0);
  }
}

// Inside a police station: the lobby / armory art covers the city view while the menu is used.
let intShown = null, intDrawnAt = 0;
const DOWN_PULL = 1.42; // (server/view.js DOWN_ZOOM_OUT keeps a little more in view than this)
function tickInterior() {
  const kind = S.playing && S.me && !S.me.dead ? S.me.interior : null;
  const el = $('interior');
  if (kind !== intShown) {
    intShown = kind;
    el.classList.toggle('hidden', !kind);
    intDrawnAt = 0;
    if (kind) { $('int-open').textContent = kind === 'armory' ? '▲ Armory' : '▲ Front desk'; loadInteriorArt('assets/'); }
    $('int-open').style.display = kind === 'jail' ? 'none' : '';   // (a cell: the jail panel instead - hud.js)
  }
  if (!kind) return;
  const now = performance.now();
  if (now - intDrawnAt < 250) return;
  intDrawnAt = now;
  const cv = $('int-cv');
  const w = Math.round(innerWidth), h = Math.round(innerHeight);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const meEnt = S.ents.get(S.myPedId);
  drawInterior(cv, kind, meEnt && meEnt.d ? meEnt.d.app : {}, now / 1000, S.me);
  $('int-open').classList.toggle('hidden', !!(S.hud && S.hud.menuOpen));
}
$('int-open').onclick = () => send({ t: 'interior' });

// Race marks: the start float or flag, the numbered gate buoys - pixel art (client/render/racemarks.js, loaded the first
// time one is in view)
function drawBuoys(view, now) {
  const races = S.map.races && S.map.races.filter(raceShown);
  if (!races || !races.length) return;
  if (S.raceMarks) { S.raceMarks.drawRaceMarks(g, races, view, now); return; }
  const near = (p) => p.x > view.x0 - 200 && p.x < view.x1 + 200 && p.y > view.y0 - 200 && p.y < view.y1 + 200;
  if (races.some((r) => near(r.start) || r.cps.some(near))) S.raceMarksP ||= import('./render/racemarks.js').then((m) => { S.raceMarks = m; }).catch(() => { S.raceMarksP = null; });
}

// Sliding gates (motor pools, the Syndicate compound): steel panels that roll aside.
function gatesTick(view, dt) {
  const list = S.map.gates || [];
  for (let i = 0; i < list.length; i++) {
    const gt = list[i];
    if (Math.abs(gt.x - (view.x0 + view.x1) / 2) > (view.x1 - view.x0) / 2 + 250 || Math.abs(gt.y - (view.y0 + view.y1) / 2) > (view.y1 - view.y0) / 2 + 250) continue;
    const want = S.gateOpen[i] ? 1 : 0;
    S.gateAnim[i] = (S.gateAnim[i] ?? want) + (want - (S.gateAnim[i] ?? want)) * (1 - Math.exp(-4 * dt));
  }
}
function drawGates(view) {
  const list = S.map.gates || [];
  for (let i = 0; i < list.length; i++) {
    const gt = list[i];
    if (Math.abs(gt.x - (view.x0 + view.x1) / 2) > (view.x1 - view.x0) / 2 + 250 || Math.abs(gt.y - (view.y0 + view.y1) / 2) > (view.y1 - view.y0) / 2 + 250) continue;
    const k = S.gateAnim[i] ?? (S.gateOpen[i] ? 1 : 0);
    if (gt.club) { drawClubShutter(gt, k); continue; }
    g.save();
    g.translate(gt.x, gt.y);
    if (gt.vertical) g.rotate(Math.PI / 2);
    const x0 = -gt.w / 2;
    const gx = x0 + gt.w * k * 0.92; // slides toward one post
    const police = gt.rule === 'police';
    g.save();
    g.beginPath(); g.rect(x0, -10, gt.w, 20); g.clip();
    g.fillStyle = police ? '#d8dce4' : '#5a5048'; g.fillRect(gx, -5, gt.w, 10);
    g.fillStyle = police ? '#1d3a8a' : '#c8262b'; for (let px = gx + 6; px < gx + gt.w - 4; px += 24) g.fillRect(px, -4, 10, 8);
    g.fillStyle = '#2a2c31'; g.fillRect(gx, -6, 4, 12);
    g.restore();
    g.fillStyle = '#2a2c31'; g.fillRect(x0 - 8, -8, 8, 16); g.fillRect(-x0, -8, 8, 16);
    if (k > 0.05 && k < 0.95) { g.fillStyle = Math.floor(S.loopClock * 6) % 2 ? '#ffb000' : '#5a3a00'; g.beginPath(); g.arc(-x0 + 6, -10, 4, 0, 6.28); g.fill(); }
    g.restore();
  }
}
// A club's roller shutter: rolls up into its box over the door at dusk, down again at dawn;
// "CLOSED - OPENS AT DUSK" while it's down.
function drawClubShutter(gt, k) {
  const w = gt.w, x0 = gt.x - w / 2, y0 = gt.y - 12;
  const h = 24 * (1 - k);
  g.save();
  g.fillStyle = '#3a3d44'; g.fillRect(x0 - 2, y0 - 6, w + 4, 6); // the shutter box
  if (h > 1) {
    g.fillStyle = '#8a8d94'; g.fillRect(x0, y0, w, h);
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let yy = 2; yy < h; yy += 3) g.fillRect(x0, y0 + yy, w, 1);
    if (k < 0.2) { g.fillStyle = '#ff4fd8'; g.font = '700 7px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('OPENS AT DUSK', gt.x, gt.y); }
  }
  g.restore();
}

// Trains: couplings, then the cars (lit interiors for the train you're riding, roofs for the
// rest), the people aboard yours, and the ground drawn back over anything that has already slid
// into a tunnel mouth.
function drawTrains(cars, riders, myTrain, sub, now) {
  if (!cars.length && !riders.length) return;
  const byId = new Map(cars.map((c) => [c.id, c])), TC = S.carsMod;   // (the cars themselves: render/traincars.js, loaded with the first train)
  if (!TC && cars.length && !S.carsP) S.carsP = import('./render/traincars.js').then((m) => { S.carsMod = m; }).catch((e) => { console.warn('[traincars]', e); setTimeout(() => { S.carsP = null; }, 30e3); });   /* (failed: tried again in a while, not every frame) */
  if (TC) for (const c of cars) { const ahead = c.parent ? byId.get(c.parent) : null; if (ahead) TC.drawCoupling(g, ahead, c); }
  if (TC) for (const c of cars) TC.drawTrainCar(g, c, c.d.tr === myTrain, now);
  for (const p of riders) { g.save(); g.translate(p.rx, p.ry); g.scale(0.8, 0.8); g.translate(-p.rx, -p.ry); drawPed(p, now); g.restore(); } // a touch smaller, so two fit abreast
  if (!sub) for (const pc of S.portals || []) {
    if (!cars.some((c) => c.rx > pc.x0 - 120 && c.rx < pc.x1 + 120 && c.ry > pc.y0 - 120 && c.ry < pc.y1 + 120)) continue;
    coverGround(pc.x0, pc.y0, pc.x1, pc.y1);
  }
}
// the rumble of a moving train
function trainsTick(cars, riders) {
  if (!cars.length && !riders.length) return;
  for (const c of cars) {
    if (c.d.c !== 0) continue;
    const moving = c.buf.length > 1 && Math.hypot(c.buf[c.buf.length - 1].x - c.buf[c.buf.length - 2].x, c.buf[c.buf.length - 1].y - c.buf[c.buf.length - 2].y) > 4;
    if (moving) sfx('rumble', distVol(c.rx, c.ry) * 0.6);
  }
}

// Redraw a rectangle of the baked ground on top of whatever is there.
function coverGround(x0, y0, x1, y1) {
  for (let cy = Math.floor(y0 / CHUNK_PX); cy <= Math.floor((y1 - 1) / CHUNK_PX); cy++)
    for (let cx = Math.floor(x0 / CHUNK_PX); cx <= Math.floor((x1 - 1) / CHUNK_PX); cx++) {
      const bx = cx * CHUNK_PX, by = cy * CHUNK_PX;
      const sx = Math.max(x0, bx), sy = Math.max(y0, by), ex = Math.min(x1, bx + CHUNK_PX), ey = Math.min(y1, by + CHUNK_PX);
      if (ex <= sx || ey <= sy) continue;
      g.drawImage(S.ground.get(cx, cy), sx - bx, sy - by, ex - sx, ey - sy, sx, sy, ex - sx, ey - sy);
    }
}

// Level crossings: gate arms swing down when the server says a train is coming; the bell rings.
function crossingsTick(view, dt) {
  const xs = (S.map.rail && S.map.rail.crossings) || [];
  xs.forEach((c, i) => {
    const st = S.xing[i] || { d: 0, b: [0, 0] };
    const a = S.xingAnim[i] ?? 0;
    S.xingAnim[i] = a + ((st.d ? 1 : 0) - a) * (1 - Math.exp(-3.5 * dt));
    if (c.x < view.x0 - 260 || c.x > view.x1 + 260 || c.y < view.y0 - 260 || c.y > view.y1 + 260) return;
    if (st.d) sfx('bell', distVol(c.x, c.y) * 0.7);
  });
}
function drawCrossings(view, now) {
  const xs = (S.map.rail && S.map.rail.crossings) || [];
  xs.forEach((c, i) => {
    const st = S.xing[i] || { d: 0, b: [0, 0] };
    if (c.x < view.x0 - 260 || c.x > view.x1 + 260 || c.y < view.y0 - 260 || c.y > view.y1 + 260) return;
    drawCrossing(g, c, S.xingAnim[i] ?? 0, st.b || [0, 0], !!st.d, now);
  });
}

// Each platform's countdown to the next train (the server sends the timetable every second;
// the boards tick down smoothly in between).
// Someone falling from an aircraft (server skydive.js): their shadow on the ground (render/skyfall.js, loaded the first
// time someone's up there)
function drawSkyShadows(F, v2) {
  if (!F.peds.some((e) => e.sky)) return;
  if (S.skyMod) S.skyMod.drawSkyShadows(g, F, v2);
  else if (!S.skyP) S.skyP = import('./render/skyfall.js').then((m) => { S.skyMod = m; }).catch((e) => { console.warn('[skyfall]', e); setTimeout(() => { S.skyP = null; }, 30e3); });   /* (failed: tried again in a while, not every frame) */
}
// the front cars' signs near you: where each train stops next (render/trains.js drawTrainSign) - not your own train's
// (the bar at the top says), nor the subway's under the street or the El's up overhead
function drawTrainSigns(F) {
  if (!S.playing || F.sub || F.insideB || !F.sp || !F.cars.length) return;
  const M = S.signMod;
  if (!M) { if (!S.signP) S.signP = import('./render/trainsign.js').then((m) => { S.signMod = m; }).catch((e) => { console.warn('[trainsign]', e); setTimeout(() => { S.signP = null; }, 30e3); });   /* (failed: tried again in a while, not every frame) */ return; }
  const { near, far } = M.TRAIN_SIGN;
  for (const e of F.cars) {
    if (e.d.n !== 0 || (e.flags & 33) || e.d.tr === F.myTrain) continue;
    const d = Math.hypot(e.rx - F.sp.x, e.ry - F.sp.y), k = d < near ? 1 : 1 - (d - near) / (far - near);
    if (k > 0.02) M.drawTrainSign(g, e, S.map, F.now, k);
  }
}
// the bus shelters' arrival boards (client/render/busboard.js, loaded once the server sends them)
const busMod = () => { if (!S.busMod && !S.busP) S.busP = import('./render/busboard.js').then((m) => { S.busMod = m; }).catch(() => setTimeout(() => { S.busP = null; }, 30e3)); return S.busMod; };
function drawBusBoards(view, now, night) {
  if (!S.bt || !S.map || !busMod()) return;
  S.busMod.drawBusBoards(g, S.map, S.bt, view, now, night);
}
function drawStationClocks(view, now, night) {
  const tt = S.tt || { l: [], at: 0 }, R = S.map.rails, by = new Map();
  const since = performance.now() / 1000 - tt.at;
  // (World v3: every loop's platforms, tt.l a list per loop; a platform two loops share shows the sooner train)
  (R || [S.map.rail]).forEach((rail, ri) => rail && rail.pts && rail.pts.length && rail.stations.forEach((st, i) => {   // (a loop with none of its points in the window yet - a far teleport's swap: nothing to hang its clocks on)
    const cx = st.under ? st.platform.x : st.x, cy = st.under ? st.platform.y : st.y;
    if (cx < view.x0 - 600 || cx > view.x1 + 600 || cy < view.y0 - 600 || cy > view.y1 + 600) return;
    const v = R ? (tt.l[ri] || [])[i] : tt.l[i];
    const secs = v === undefined || v < 0 ? -1 : v === 0 ? 0 : Math.max(0.01, v - since), k = `${Math.round(cx / 8)},${Math.round(cy / 8)}`, o = by.get(k);
    if (!o || (secs >= 0 && (o.secs < 0 || secs < o.secs))) by.set(k, { rail, st, secs });
  }));
  for (const { rail, st, secs } of by.values()) {
    if (secs === 0 && S.ctrlKind !== CTRL.RIDER) drawBoardingCue(g, rail, st, now, S.gm); // a train is in: the platform lights up
    if (busMod()) S.busMod.drawStationClock(g, rail, st, secs, now, night);   // (the board: render/busboard.js, loaded with the first in view)
  }
}

// ---- golf, hoops, the bowling alley's power: the swing meters (client/meters.js, loaded once you're at a ball, a hoop
// or a lane - the server: golf.js, hoops.js, bowling.js) ------------------------------------------------------------
function loadMeters() {
  if (S.meters || S.metersAsk) return;
  S.metersAsk = 1;
  import('./meters.js').then((m) => { S.meters = m.makeMeters(S, { worldToScreen, selfPos }); }).catch((e) => { S.metersAsk = 0; console.warn('[meters]', e); });
}
// Pinwheel Lanes (client/bowling.js, loaded near the alley): the pins on the lanes, your power meter and the score card
function drawBowling(F) {
  const A = S.map && S.map.bowling;
  if (!A || !F.sp) return;
  if (S.bowlView) { S.bowlView.draw(g, F, { walkInAt, DPR, W, H }); g.setTransform(...S.worldTf); }
  else if (!S.bowlAsk && Math.hypot(F.sp.x - A.counter.x, F.sp.y - A.counter.y) < 1600) { S.bowlAsk = 1; import('./bowling.js').then((m) => { S.bowlView = new m.BowlingView(S); }).catch((e) => console.warn('[bowling]', e)); }
}
function casinoEv(ev) {
  if (S.casView) { S.casView.event(ev); return; }
  (S.casQ ||= []).push(ev);
  if (!S.casAsk) { S.casAsk = 1; import('./casinoview.js').then((m) => { S.casView = new m.CasinoView(S); for (const e of S.casQ) S.casView.event(e); S.casQ = null; }).catch((e) => { S.casAsk = 0; console.warn('[casino]', e); }); }
}
function poolEv(ev) {
  if (S.poolView) { S.poolView.event(ev); return; }
  (S.poolQ ||= []).push(ev);
  if (!S.poolAsk) { S.poolAsk = 1; import('./poolview.js').then((m) => { S.poolView = new m.PoolView(S); for (const e of S.poolQ) S.poolView.event(e); S.poolQ = null; }).catch((e) => { S.poolAsk = 0; console.warn('[pool]', e); }); }
}
// a bank's vault door (client/vault.js, loaded the first time you walk into a bank): shut, the drill on it, or open
function drawVault(F) {
  const b = F.sp && walkInAt(F.sp.x, F.sp.y);
  if (!b || !b.walkIn.units.some((u) => u.kind === 'bank')) return;
  if (S.vaultMod) { S.vaultMod.draw(g, b, S); g.setTransform(...S.worldTf); }
  else if (!S.vaultAsk) { S.vaultAsk = 1; import('./vault.js').then((m) => { S.vaultMod = m; }).catch((e) => { S.vaultAsk = 0; console.warn('[vault]', e); }); }
}
const fireJob = () => (S.fireP ||= import('./render/firejob.js').then((m) => { S.fireMod = m; }).catch((e) => { S.fireP = null; console.warn('[fire]', e); }));
// The Grand Theatre (client/cinema.js, loaded near it): the screen rooms dark, the film on the screen and its light
function drawCinema(F) {
  const C = S.map && S.map.cinema;
  if (!C || !F.sp) return;
  if (S.cineView) { S.cineView.draw(g, F, { walkInAt }); g.setTransform(...S.worldTf); }
  else if (!S.cineAsk && Math.hypot(F.sp.x - C.counter.x, F.sp.y - C.counter.y) < 1600) { S.cineAsk = 1; import('./cinema.js').then((m) => { S.cineView = new m.CinemaView(S); }).catch((e) => console.warn('[cinema]', e)); }
}
// The Starlite Drive-In (client/drivein.js, loaded near it or once you're told what's on): the film on the big screen,
// its light over the lot and its score, the camera while you watch
function drawDriveIn(F, v2) {
  if (S.dinView) { S.dinView.draw(g, F, v2); g.setTransform(...S.worldTf); return; }
  if (S.dinAsk || !S.map || !F.sp) return;
  if (S.dinMap !== S.map) { S.dinMap = S.map; S.dinAt = (S.map.landmarks || []).find((q) => q && q.type === 'drivein') || null; }
  const L = S.dinAt;
  if ((S.me && S.me.din) || (L && Math.hypot(F.sp.x - (L.x + L.w / 2), F.sp.y - (L.y + L.h / 2)) < 2600)) {
    S.dinAsk = 1;
    import('./drivein.js').then((m) => { S.dinView = new m.DriveInView(S); }).catch((e) => { S.dinAsk = 0; console.warn('[drivein]', e); });
  }
}
// ---- rides (shared/rides.js; the server: server/systems/rides.js) -------------------------------------------------
// What's under way, by id: the kind, the cab, the route and the balloon's colours or the slide and the slider's looks,
// and when it started on this page's clock (the server says how far in it is). The renderer draws them (art2 host.js
// _rides); a rider's camera opens out and follows the cab round, the balloon across the country or you up the slide
// tower and down (rideCam).
function rideOn(r) {
  if (!S.rides) S.rides = new Map();
  S.rides.set(r.id, { id: r.id, ped: r.ped, k: r.k, d: r.d, cab: r.cab, r: r.r, pal: r.pal, sl: r.sl, app: r.app, ar: r.ar, at: performance.now() / 1000 - (r.el || 0) });
}
// how far a rider's camera pulls back (server/view.js RIDE_ZOOM_OUT keeps a little more in view); a slide is short
const RIDE_PULL = 1.42, SLIDE_PULL = 1.12;
const rideTmp = {};
// where the camera looks on my ride, eased in from where I stood and back at the end ([x, y, k] or null)
function rideCam(tx, ty) {
  const mine = S.me && S.me.ride, R = mine && S.rides ? S.rides.get(mine.id) : null;
  if (!R) return null;
  const t = performance.now() / 1000 - R.at, ease = R.k === 'slide' ? 0.6 : 1.4, e = Math.max(0, Math.min(1, t / ease, (R.d - t) / ease)), k = e * e * (3 - 2 * e);
  let x, y;
  if (R.k === 'ferris') {
    const w = ferrisSite(S.map);
    if (!w) return null;
    const c = ferrisCab(w, R.cab, S.loopTime || 0, rideTmp);
    x = w.x + (c.x - w.x) * 0.5; y = w.y - c.z * 0.75 - 20;   // (up with the cab: at the top the view is out over the bay)
  } else if (R.k === 'slide') {
    const site = slideSite(S.map);
    if (!site) return null;
    slideRider(site, R.sl, Math.max(0, Math.min(t, R.d)), rideTmp);
    x = rideTmp.x; y = rideTmp.y - rideTmp.z * 0.8;           // (on you, up the stair and down the slide)
  } else {
    const route = balloonRoutes(S.map)[R.r];
    if (!route) return null;
    balloonAt(route, Math.max(0, Math.min(t, R.d)), R.d, rideTmp);
    x = rideTmp.x; y = rideTmp.y - rideTmp.z * 0.55;          // (the basket a little above the middle, the country all round)
  }
  return [tx + (x - tx) * k, ty + (y - ty) * k, k];
}

function setGate(i, open) {
  S.gateOpen[i] = open;
  const gt = S.map.gates && S.map.gates[i];
  if (gt) for (const pr of gt.props) if (pr) pr.off = !!open;
}

// Re-draw the baked bridge-deck tiles around a point (over a boat / swimmer beneath them).
function coverWithBridge(x, y, r) {
  const t0x = Math.floor((x - r) / TILE), t1x = Math.floor((x + r) / TILE), t0y = Math.floor((y - r) / TILE), t1y = Math.floor((y + r) / TILE);
  for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) {
    if (S.map.tileAt(tx, ty) !== T.BRIDGE) continue;
    const cx = Math.floor(tx * TILE / CHUNK_PX), cy = Math.floor(ty * TILE / CHUNK_PX);
    const ch = S.ground.get(cx, cy);
    g.drawImage(ch, tx * TILE - cx * CHUNK_PX, ty * TILE - cy * CHUNK_PX, TILE, TILE, tx * TILE, ty * TILE, TILE, TILE);
  }
}
function underBridge(x, y, r) {
  for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (S.map.tileAtPx(x + dx, y + dy) === T.BRIDGE) return true;
  return false;
}
function outlineVehicle(v, def) {
  g.save(); g.translate(v.rx, v.ry); g.rotate(v.ra);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.setLineDash([6, 5]);
  g.strokeRect(-def.L / 2, -def.W / 2, def.L, def.W);
  g.restore();
}

function driverBlinks(v) { for (const p of S.ents.values()) if (p.kind === K.PED && p.parent === v.id && p.blink) return true; return false; }
// A vehicle's visual state for the frame and what it throws off (once a frame, whichever renderer
// draws it): sinking in the water, leaning on corners, smoke, fire, skid marks, a boat's wake, the
// siren and the horn.
const vehSpeed = (v) => (v.buf.length > 1 ? Math.hypot(v.buf[v.buf.length - 1].x - v.buf[v.buf.length - 2].x, v.buf[v.buf.length - 1].y - v.buf[v.buf.length - 2].y) * 20 : 0);
// (an aircraft only when it's down on the water - not every frame it flies over it at any height: the splashes and rings
// under a helicopter at 31 m, the owner 11-06 - and a floatplane never; v._up: up in the air, no puddle splashes either)
// (a land vehicle only deeper than it can ford: shallower it splashes or wades through - shared/physics.js wade; v._wade the band)
const vehSinking = (v, def) => def.kind !== 'boat' && !(v._up = def.kind === 'air' && (def.floats || (v.ralt ?? (v.extra | 0) * 4) > AIR_UP)) && WATER_T[S.map.tileAtPx(v.rx, v.ry)] === 1 && (def.kind === 'air' || def.horse || (v._wade = wadeBand(S.map, v.rx, v.ry, def)) === WB.DEEP);
const TRAIL = [];   // (trailSteps' points: reused every call)
function vehVisual(v, now, dt) {
  const def = VEHICLE_BY_INDEX[v.d.m];
  if (!def) return;
  const f = v.flags;
  // a land vehicle in the water is sinking: it settles, darkens and fades, bubbling
  const sinking = vehSinking(v, def);
  v.sinkT = sinking ? (v.sinkT || 0) + dt : 0;
  if (sinking && Math.random() < 0.5) S.fx.splash(v.rx + (Math.random() - 0.5) * def.L * 0.6, v.ry + (Math.random() - 0.5) * def.W * 0.6, 1);
  // splashing or wading through the shallows: spray off the wheels, more the faster it goes (none standing still)
  else if (!sinking && v._wade && def.kind !== 'boat' && def.kind !== 'air' && WATER_T[S.map.tileAtPx(v.rx, v.ry)] === 1) { const sp = vehSpeed(v); if (sp > 20 && Math.random() < Math.min(0.9, sp / 300)) for (const sg of [-1, 1]) { const [x, y] = localToWorld(v.rx, v.ry, v.ra, (Math.random() - 0.5) * def.L * 0.7, sg * def.W * 0.5); S.fx.splash(x, y, 1); } }
  else v._wade = 0;
  // leaning out on corners (from how fast it turns at speed)
  const prevA = v.leanA ?? v.ra;
  let dA = v.ra - prevA; while (dA > Math.PI) dA -= Math.PI * 2; while (dA < -Math.PI) dA += Math.PI * 2;
  v.leanA = v.ra;
  const spd = vehSpeed(v);
  const latT = Math.max(-1, Math.min(1, (dA / Math.max(dt, 1e-3)) * spd / 900));
  v.lean = (v.lean || 0) + (latT - (v.lean || 0)) * (1 - Math.exp(-6 * dt));
  // particles: smoke, fire, drift, boat wake, siren audio
  const fwdX = Math.cos(v.ra), fwdY = Math.sin(v.ra);
  if ((f & VF.SMOKE) && Math.random() < ((f & VF.DEAD) ? 0.75 : 0.3)) S.fx.smoke(v.rx + fwdX * def.L * 0.35, v.ry + fwdY * def.L * 0.35, !!(f & (VF.WRECK | VF.DEAD))); // (a dying engine pours black smoke)
  if ((f & VF.BURN) && Math.random() < 0.7) S.fx.fire(v.rx + fwdX * def.L * 0.2, v.ry + fwdY * def.L * 0.2);
  if (def.spray && (((v.parent >>> 0) >>> 24) & 64)) {   // (the crop duster spraying - server dusting.js: the damage word's top byte, bit 6; the searchlight's is bit 7)
    for (let k = 0; k < 2; k++) {
      const [x, y] = localToWorld(v.rx, v.ry, v.ra, -def.L * 0.15 - Math.random() * 40, (Math.random() - 0.5) * (def.span || def.W) * 0.9);
      const q = S.fx.spawn(2, x, y, -fwdX * 40 + (Math.random() - 0.5) * 24, -fwdY * 40 + (Math.random() - 0.5) * 24, 1.6 + Math.random() * 0.8, 8 + Math.random() * 6, 'rgba(226,238,214,', 18);
      q.veil = 0.75;
    }
  }
  if (f & VF.DRIFT && def.kind !== 'boat' && def.kind !== 'air') {   // (an aircraft leaves no tyre marks: the server never flags one either)
    for (const sgn of [-1, 1]) {
      const [x, y] = localToWorld(v.rx, v.ry, v.ra, -def.L * 0.35, sgn * def.W * 0.38);
      S.fx.decal(4, x, y, v.ra, 1, '#111', S.loopClock, 0.5);
    }
    if (Math.random() < 0.4) S.fx.smoke(v.rx - fwdX * def.L * 0.4, v.ry - fwdY * def.L * 0.4, false);
  }
  if (def.tracks && spd > 8 && !(f & VF.WRECK) && (v.treadD = (v.treadD || 0) + spd * dt) > 9) {   // the tank's tread marks (MV1): a cleat across each track, and the diesel's exhaust (two decals every 9 px: the pool's 700 last a long drive)
    v.treadD = 0;
    for (const o of [-0.39, 0.39]) { const [x, y] = localToWorld(v.rx, v.ry, v.ra, -def.L * 0.4, o * def.W); S.fx.decal(4, x, y, v.ra + 1.571, 1, '#2b251d', S.loopClock, 0.4); }
    if (Math.random() < 0.3) S.fx.smoke(v.rx - fwdX * def.L * 0.5, v.ry - fwdY * def.L * 0.5, true);
  }
  // (art v2) the crop flattened under the wheels: a swath under each rear wheel every 12 px it rolls through a field -
  // laid along the way it came, so a slow frame (a phone at 20 fps, a car at speed) leaves no gaps in the track
  if (S.art2 && def.kind !== 'boat' && def.kind !== 'air' && !(f & VF.WRECK) && !(v.rz > 0.05)) {
    const P = trailSteps(v, v.rx, v.ry, 12, 400, TRAIL);
    for (let i = 0; i < P.length; i += 2) for (const sgn of [-1, 1]) { const [x, y] = localToWorld(P[i], P[i + 1], v.ra, -def.L * 0.3, sgn * def.W * 0.36); if (S.map.tileAtPx(x, y) === T.FIELD) S.fx.crush(x, y, v.ra, 0, S.loopClock, 1); }
  }
  if (def.kind === 'boat' && v.buf.length > 1) {
    const b = v.buf; const sp = Math.hypot(b[b.length - 1].x - b[b.length - 2].x, b[b.length - 1].y - b[b.length - 2].y);
    if (sp > 2 && Math.random() < 0.8) S.fx.spawn(5, v.rx - fwdX * def.L * 0.5, v.ry - fwdY * def.L * 0.5, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, 0.7, 3, '#e8f6ff');
  }
  // (the engines, sirens, horns and tyres: client/sound/vehicles.js, from soundFrame)
  void now;
}
// the tank in the classic view (H58: server tank.js): the tracks (their treads running as it moves), the hull, and the
// turret turned to its angle from the hull (the damage word's top byte), the gun reaching out
function drawTank(v, def, wreck) {
  const L = def.L, W = def.W, tw = 18, ph = (((v.rx * Math.cos(v.ra) + v.ry * Math.sin(v.ra)) % 6) + 6) % 6;
  g.fillStyle = '#1c1d19'; g.fillRect(-L / 2, -W / 2, L, tw); g.fillRect(-L / 2, W / 2 - tw, L, tw);
  g.fillStyle = '#3c3d35'; for (let x = -L / 2 + ph; x < L / 2 - 2; x += 6) { g.fillRect(x, -W / 2, 2, tw); g.fillRect(x, W / 2 - tw, 2, tw); }
  g.fillStyle = wreck ? '#2b2b27' : '#5a6440'; g.fillRect(-L / 2 + 4, -W / 2 + tw - 3, L - 8, W - 2 * tw + 6);
  g.fillStyle = wreck ? '#232320' : '#4b5434'; g.fillRect(L / 2 - 26, -W / 2 + tw, 18, W - 2 * tw); g.fillRect(-L / 2 + 8, -12, 30, 24);
  g.save(); g.translate(-8, 0); g.rotate(((v.parent >>> 24) & 255) / 256 * Math.PI * 2);
  g.fillStyle = wreck ? '#1d1d1b' : '#2f3424'; g.fillRect(26, -3, 60, 6); g.fillRect(80, -4.5, 8, 9);
  g.fillStyle = wreck ? '#262623' : '#66713f'; g.beginPath(); g.ellipse(-2, 0, 32, 26, 0, 0, 6.28); g.fill();
  g.fillStyle = wreck ? '#1f1f1c' : '#454c2e'; g.beginPath(); g.arc(-10, -9, 7, 0, 6.28); g.fill();
  g.restore();
}
function drawVehicleEnt(v, now, dt) {
  const def = VEHICLE_BY_INDEX[v.d.m];
  if (!def || def.kind === 'air') return;   // (aircraft: over everything - render/aircraft.js)
  if (def.horse) { drawHorseV1(v, now, def); return; }   // (a horse: the animal and its rider - #325)
  if (def.board) { const im = boardImg(); if (im) { g.save(); g.translate(v.rx, v.ry); g.rotate(v.ra); g.drawImage(im, -13, -5, 26, 10); g.restore(); } return; }   // (a skateboard lying on the ground)
  const f = v.flags;
  // a land vehicle in the water is sinking: it settles, darkens and fades, bubbling (vehVisual)
  const sinking = vehSinking(v, def);
  const sk = Math.min(1, (v.sinkT || 0) / 3);
  // 2.5D lift: side walls (the darkened outline stacked up the screen), the top view raised on
  // them, leaning out on corners and nosing down under braking
  const lift = sinking || def.tracks ? 0 : vehLift(def);
  const spd = vehSpeed(v);
  const leanPx = def.kind === 'boat' ? 0 : -(v.lean || 0) * (def.kind === 'bike' ? 2.5 : 1.6), dip = (f & VF.BRAKE) && spd > 60 ? 1 : 0;
  g.save();
  g.translate(v.rx, v.ry);
  if (sinking) { g.globalAlpha = 1 - 0.75 * sk; g.scale(1 - 0.18 * sk, 1 - 0.18 * sk); }
  if (v.blinkUntil > now || driverBlinks(v)) g.globalAlpha *= Math.floor(now * 10) % 2 ? 0.25 : 1; // pulling out of a garage
  if (def.kind !== 'boat' && !sinking) {
    // the shadow falls away from the sun (in the world, not turning with the car), longer when it's low
    const sk = gfx.shadows >= 2 ? S.sky : null, sl = sk ? 3 + 7 * Math.min(1.6, sk.shadowLen) * sk.sun : 4;
    const ox = sk ? sk.sunDir.x * sl : 3, oy = sk ? sk.sunDir.y * sl : 4;
    g.save(); g.translate(ox, oy); g.rotate(v.ra); drawVehicleShadow(g, v.d, def, true); g.restore();
  }
  if (lift > 0) {
    const side = vehicleSide(v.d, def, !!(f & VF.WRECK));
    const sw = side.width / 2, sh = side.height / 2;
    for (let k = 0; k < lift; k += 1.5) {
      g.save(); g.translate(-Math.sin(v.ra) * leanPx * (k / lift), -k); vehTurn(g, v, def);
      g.drawImage(side, -sw / 2, -sh / 2, sw, sh);
      g.restore();
    }
  }
  g.translate(-Math.sin(v.ra) * leanPx + Math.cos(v.ra) * dip, -lift + Math.sin(v.ra) * dip);
  vehTurn(g, v, def);
  if (def.tracks) drawTank(v, def, !!(f & VF.WRECK)); else if ((def.id === 'tractor' || def.id === 'combine') && S.farmArt) S.farmArt.drawTractor(g, def, v.d.p | 0, !!(f & VF.WRECK)); else if (f & VF.WRECK) drawVehicleWreck(g, v.d, def); else drawVehicle(g, v.d, def, f);   // (the tractor: render/farmart.js)
  if (v.parent) S.boom.vdmgDraw(g, v, def);   // (its damage: render/vehdmg.js)
  const L = def.L, Wd = def.W;
  if (f & VF.BLOODY) { g.fillStyle = 'rgba(120,10,16,.85)'; for (let k = 0; k < 5; k++) { const h = ((v.id * 13 + k * 7) % 17) / 17; g.beginPath(); g.arc(L * 0.3 + h * L * 0.15, -Wd * 0.3 + ((k * 0.37 + h) % 1) * Wd * 0.6, 2 + h * 3, 0, 6.28); g.fill(); } }
  if (f & VF.BRAKE) { g.fillStyle = 'rgba(255,40,40,.9)'; g.fillRect(-L / 2 - 1, -Wd / 2 + 4, 3, 6); g.fillRect(-L / 2 - 1, Wd / 2 - 10, 3, 6); }
  if (f & VF.REVERSE) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(-L / 2 - 1, -Wd / 2 + 10, 2, 4); g.fillRect(-L / 2 - 1, Wd / 2 - 14, 2, 4); }
  if (f & (VF.SIREN | VF.BEACON)) {
    const ph = Math.floor(now * 6) % 2;
    const bike = def.kind === 'bike', bx = bike ? -L / 2 + 8 : -2, by = bike ? 4 : 6, br = bike ? 3.5 : 6;
    g.globalAlpha = 0.9;
    g.fillStyle = ph ? '#ff2a2a' : '#2a6aff'; g.beginPath(); g.arc(bx, -by, br, 0, 6.28); g.fill();
    g.fillStyle = ph ? '#2a6aff' : '#ff2a2a'; g.beginPath(); g.arc(bx, by, br, 0, 6.28); g.fill();
    g.globalAlpha = 1;
  }
  g.restore();
  if (v.d.fs) { // dealership price tag on the windscreen
    const txt = `$${v.d.fs.toLocaleString()}`;
    g.font = '700 12px "CLA Pixel", "Barlow Condensed", sans-serif'; g.textAlign = 'center';
    const w = g.measureText(txt).width + 10;
    g.fillStyle = '#fff8d0'; g.fillRect(v.rx - w / 2, v.ry - 9, w, 18);
    g.strokeStyle = '#c8262b'; g.lineWidth = 2; g.strokeRect(v.rx - w / 2, v.ry - 9, w, 18);
    g.fillStyle = '#c8262b'; g.fillText(txt, v.rx, v.ry + 4);
    g.font = '700 8px "CLA Pixel", "Barlow Condensed", sans-serif'; g.fillStyle = '#1b2333'; g.fillText('FOR SALE', v.rx, v.ry - 12);
  }
  // riders on bikes and jet skis sit in the open: driver up front, a passenger behind; in an open boat at its seats
  // (def.crew: the driver's, the one beside it, then the back seats in turn - task #420)
  if (def.kind === 'bike' || def.crew) {
    const seats = def.crew || SEAT_BIKE; let nb = 0;   // (a shopping cart: its crew - the driver behind it, one in the basket)
    for (const p of S.ents.values()) if (p.kind === K.PED && p.parent === v.id && p.d && !(p.flags & PF.DEAD)) { const pass = (p.flags & PF.PASSENGER) !== 0; drawRider(p, v, def, !pass && def.seat !== undefined ? [def.seat, 0] : seats[p.back ? Math.min(seats.length - 1, 2 + nb++) : pass ? 1 : 0]); }
  }
  void dt;
}

// A horse in the classic view (#325; art v2 draws its own: host.js _horse): the farm animal's sprite, walking or running by
// its speed, and whoever's on it up on its back
const HORSE_V1 = { d: { ar: 'pet:horse' }, as: 0, rx: 0, ry: 0, ra: 0, extra: 0, flags: 0, id: 0, stillSince: undefined };
function drawHorseV1(v, now, def) {
  const H = HORSE_V1;
  H.as = vehSpeed(v); H.rx = v.rx; H.ry = v.ry; H.ra = v.ra; H.id = v.id; H.stillSince = now;
  drawAnimal(H, now);
  for (const p of S.ents.values()) if (p.kind === K.PED && p.parent === v.id && p.d && !(p.flags & PF.DEAD)) drawRider(p, v, def, (p.flags & PF.PASSENGER) !== 0 ? [-14, 0] : [def.seat ?? 2, 0]);
}

// a vehicle's turn on the canvas; on a tow truck's lift (its extra byte: server/net.js) tilted, the hooked end up
const TOW_TILT_V1 = 0.11;   // (as art v2: actors.js TOW_TILT)
function vehTurn(g, v, def) {
  const tw = (v.extra | 0) & 3;
  if (!tw) { g.rotate(v.ra); return; }
  const k = TOW_TILT_V1 * (v.extra & 4 ? 0.5 : 1), kk = tw === 2 ? -k : k, c = Math.cos(v.ra), s = Math.sin(v.ra);
  g.transform(c, s - kk, -s, c, 0, -k * def.L / 2);
}

// how high a vehicle's body stands (world px of visible side wall)
const LIFT = { bus: 12, flatbed: 9, trailer: 20, swat: 10, armored: 10, ambulance: 9, van: 9, pickup: 8, sports: 5, bike: 3, policebike: 3, horse: 20, forklift: -2.4 };   // (a horse: a crate rides up behind the saddle)
function vehLift(def) { return def.kind === 'boat' ? 3 : LIFT[def.id] ?? 7; }

// rings on the water around a swimmer, plus a little splash while they paddle
function drawSwimRipples(p, now) {
  g.save();
  g.strokeStyle = 'rgba(220,240,255,.55)'; g.lineWidth = 1.5;
  for (let k = 0; k < 2; k++) {
    const ph = (now * 0.9 + k * 0.5 + p.id * 0.13) % 1;
    g.globalAlpha = 1 - ph;
    g.beginPath(); g.ellipse(p.rx, p.ry, 12 + ph * 16, 9 + ph * 12, 0, 0, 6.28); g.stroke();
  }
  g.globalAlpha = 0.35; g.fillStyle = '#0c3a66';
  g.beginPath(); g.ellipse(p.rx, p.ry + 2, 13, 10, 0, 0, 6.28); g.fill();
  g.restore();
}

// A lost pet: the drawn dog or cat. Top-down art turns to face where it's going; the 3/4 art
// faces the camera and mirrors left / right. A little bob while it trots.
function drawAnimal(p, now) {
  const key = p.d.ar.slice(4).split(':')[0], art = ANIMAL_ART[key];   // (a wild one's ':y' young / ':L' legend: drawn as its kind)
  const sp = p.as || 0;
  // walking / running frames by speed; a pet that has stood still a moment sits down (p.stillSince: pedVisual)
  if (p.stillSince === undefined) p.stillSince = now;
  g.save();
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(p.rx + 2, p.ry + 4, 13, 6, 0, 0, 6.28); g.fill();
  if (!art || !atlas.animals) { g.fillStyle = '#a0703a'; g.beginPath(); g.ellipse(p.rx, p.ry, 12, 7, p.ra, 0, 6.28); g.fill(); g.restore(); return; }
  const f = art.f;
  // back with its owner (APOSE.happy): no sitting, little hops
  const happy = (p.extra & 31) === APOSE.happy && !(p.flags & (PF.DEAD | PF.DOWN));
  const hk = (now * 2.4 + p.id * 0.37) % 1, hop = happy && hk < 0.55 ? Math.sin(Math.PI * hk / 0.55) * (sp > 12 ? 2.5 : 7) : 0;
  const r = !f ? art.r : sp > 70 ? f.run[Math.floor(now * 14 + p.id) % 4] : sp > 12 ? f.walk[Math.floor(now * 8 + p.id) % 4] : happy ? f.walk[Math.floor(now * 10 + p.id) % 4] : now - p.stillSince > 1.2 ? f.sit : f.idle;
  const [sx, sy, sw, sh] = r, pad = art.pad || 0;
  g.imageSmoothingEnabled = false;
  if (art.view === 'top') {
    g.translate(p.rx, p.ry - hop); g.rotate(p.ra);
    const k = 0.9; g.drawImage(atlas.animals, sx, sy, sw, sh, -sw * k / 2, -sh * k / 2, sw * k, sh * k);
  } else {
    const k = 0.75, flip = Math.cos(p.ra) < -0.2;
    g.translate(p.rx, p.ry + 4 - hop); if (flip) g.scale(-1, 1);
    g.drawImage(atlas.animals, sx, sy, sw, sh, -sw * k / 2, -(sh - pad) * k, sw * k, sh * k);
  }
  g.imageSmoothingEnabled = true;
  g.restore();
}

// How a person looks this frame (pure; kept on the entity, no allocation): the pose (pedPose, plus
// being thrown from a vehicle and tumbling along), its animation frame, the move speed level, the hit
// flash, swimming. pedVisual, drawPed and the art v2 renderer all read it.
function pedLook(p, now) {
  const f = p.flags;
  let pose = pedPose(p);
  // thrown from a vehicle: airborne arc, then a roll / faceplant / slide on the back
  const flT = p.flingAt !== undefined ? now - p.flingAt : 99;
  const flying = flT < (p.flingDur || 0);
  const flK = p.flingK;
  const flRecent = flT < (p.flingDur || 0) + 3;
  if (flying) pose = flK === 'roll' ? 'roll' : 'down';
  else if (pose === 'down' && !(f & PF.DEAD) && (p.as || 0) > 70 && !(flRecent && flK !== 'roll')) pose = 'roll'; // tumbling along
  // how they lie: the dead as they fell (the death event: face down, on the back, on the side - else as their last
  // throw landed); the knocked down on the face or the back after a faceplant or a slide, pushing up to get up
  const tL = flT - (p.flingDur || 0);
  // cut down by a blade (the death event's k): a beat or two standing or on the knees before they lie still, turning
  // as they go if they were spun round (the turn stays with the body)
  let seqFr = -1, turn = 0;
  if (pose === 'dead') {
    const k = p.deadK, seq = DEATH_SEQ[k], dT = p.deathAt !== undefined ? now - p.deathAt : 99;
    if (DEATH_TURN[k]) { const sp = DEATH_TURN[k], u = Math.min(1, dT / sp[1]); turn = sp[0] * (p.id & 1 ? 1 : -1) * (1 - (1 - u) * (1 - u)); }
    const step = seq && !flying ? seq.find((s) => dT < s[0]) : null;
    if (step) { pose = step[1]; seqFr = step[2]; }
    else pose = DEAD_POSE[k || (flRecent && FLING_LIE[flK]) || DEAD_BY_ID[p.id % 3]] || 'dead';
  } else if (pose === 'down' && !flying && !(f & PF.STUN) && flRecent && (flK === 'face' || flK === 'slide')) pose = flK === 'face' ? 'downF' : 'downB';
  else if (pose === 'down' && p.d && p.d.cf) pose = 'downF';   // (cuffed and held face down)
  // fighting off an officer who's on them (server struggle.js): face down, thrashing - arms and knees going (the crawl,
  // fast), heaving up on the hands at each punch they throw (the attack flag)
  const fight = !!(p.d && p.d.sg) && (f & PF.DOWN) && !(f & PF.DEAD) && !flying;
  if (fight) pose = (f & PF.ATTACK) ? 'downF' : 'crawl';
  const run = p.runAt !== undefined && now - p.runAt < p.runD && !flying && !(f & PF.DEAD);   // run over (task #361): lying there
  if (run && pose === 'down') pose = p.runK === 'F' ? 'downF' : 'downB';
  else if (pose === 'down' && p.tripUntil > now && !(f & PF.DEAD)) pose = 'roll';   // tripped by an officer's tackle: a tumble, and up
  if (p.hoodV && !(f & PF.DEAD)) pose = 'hood';   // up on a car's hood, clinging on (render/boom.js)
  // on fire (server burning.js; the owner's FI1): catching, the arms flail a moment; down and moving, rolling it out;
  // just put out and still down, pushing up to get up (the burn bit's on / off times: the record's decoding)
  let fire = 0;
  if (!(f & PF.DEAD) && !flying) {
    if (p.burn && (f & PF.DOWN) && (p.as || 0) > 25) pose = 'roll';
    else if (p.burn && pose === 'idle' && now - (p.burnOn ?? -9) < 1.3) { pose = 'stagger'; fire = 1; }
    else if (!p.burn && (f & PF.DOWN) && now - (p.burnOff ?? -9) < 1.2) { pose = 'downF'; fire = 2; }
  }
  // a hit: a stagger back on the heels (or forward, hit from behind); hurt and walking: a limp
  const rT = p.reactAt !== undefined ? now - p.reactAt : 99, stag = seqFr < 0 && rT < (p.reactD || 0) && STAGGER_FROM.has(pose);
  if (stag) pose = 'stagger';
  else if (pose === 'move' && (f & PF.BLEED) && !(f & PF.SPRINT) && (p.as || 0) < 175) pose = 'limp';
  else if (pose === 'aim' && (p.as || 0) > 14) pose = 'aimw';   // walking while aiming: the legs stride, the gun stays up
  else if (pose === 'guard' && (p.as || 0) > 14) pose = 'guardw';   // walking in the guard: the legs stride, the guard stays up
  let fr = pose === 'move' || pose === 'carry' || pose === 'limp' || pose === 'aimw' || pose === 'guardw' || pose === 'cuffed' || pose === 'escortR' || pose === 'escortL' ? Math.floor(p.phase || 0) % 8 : pose === 'roll' ? Math.floor(now * 12) % 4 : pose === 'idle' ? Math.floor(now * 1.5 + p.id) % 8 : pose === 'down' && (f & PF.STUN) ? 1
    : pose === 'stagger' ? (Math.cos((p.reactA || 0) - (p.ra || 0)) > 0.2 ? 2 : 0) + (rT > p.reactD * 0.45 ? 1 : 0)
      : pose === 'crawl' ? Math.floor(now * 3.2 + p.id) % 4 : (pose === 'downF' || pose === 'downB') && tL > 0.55 ? 1 : pose === 'sitlow' ? Math.floor(now * 0.22 + p.id * 0.37) % 2
        : pose === 'bars' ? heldWay(p.id, now, 6, 4) : pose === 'bang' || pose === 'thump' ? (now - p.bangAt < 0.14 ? 0 : 1) : 0;
  if (pose === 'punch' || pose === 'swing') fr = Math.min(3, Math.floor(((now - p.swingAt) / SWING_TIME) * 4)) + (p.swingSide ? 4 : 0);
  if (seqFr >= 0) fr = seqFr;
  if (pose === 'downF' && p.d && p.d.cf) fr = 0;   // (held flat, not pushing up)
  if (pose === 'fish') fr = fishFrame(p);   // (one line: the rod's own hanging line only on an NPC angler)
  if (fight) fr = pose === 'crawl' ? Math.floor(now * 9 + p.id) % 4 : 1;
  if (run && (pose === 'downF' || pose === 'downB')) fr = now - p.runAt > p.runD - 0.8 ? 1 : 0;   // (flat, then pushing up)
  if (fire) fr = fire === 1 ? Math.floor(now * 7 + p.id) % 4 : 1;   // (flailing; pushing up)
  // on a skateboard (the descriptor's bd: server skate.js): the kick, rolling, an air, the tricks - client/skate.js look
  // (loaded the first time anyone's seen on a board; rolling till it's in)
  let lift = 0;
  if (p.d && p.d.bd && !(f & (PF.DEAD | PF.DOWN | PF.STUN | PF.INVEH)) && !flying) {
    if (!S.skate) { loadSkate(); pose = 'skatec'; fr = 0; }
    else { const me = p.id === S.myPedId && S.pred && S.pred.kind === 'ped' && S.pred.mods && S.pred.mods.board ? S.pred.s : null, sk = S.skate.look(p, f, now, me); pose = sk.pose; fr = sk.fr; lift = sk.lift; }
  } else { p._oa = undefined; p._ks = undefined; }
  // on a surfboard (the descriptor's sf: server surf.js): lying on it paddling, up on a wave, up off its lip (4: tumbling in
  // the white water - swimming)
  const sf = p.d && p.d.sf <= 3 && !(f & (PF.DEAD | PF.DOWN | PF.INVEH)) && !flying ? p.d.sf : 0;
  if (sf) {
    pose = sf === 1 ? 'surfpad' : sf === 2 ? 'surf' : 'surfair';
    fr = sf === 1 ? ((p.as || 0) > 20 ? Math.floor(now * 2.4 + p.id * 0.3) % 2 : 0) : sf === 2 ? Math.floor(now * 0.9 + p.id * 0.17) % 2 : 0;
    lift = sf === 3 ? 14 : 0;
  }
  if (S.skate && !flying && !(f & PF.INVEH) && !p.swim) lift = Math.max(lift, S.skate.rampAt(p.rx ?? p.x, p.ry ?? p.y));   // (up on a skate ramp: on its surface - client/skate.js)
  // hopping a fence (shared/fences.js): a crouch, then up and over - yours as predicted, the others' from the event
  const hl = S.fence && !flying ? (p.id === S.myPedId && S.pred && S.pred.kind === 'ped' ? S.pred.s.hop : S.fence.FENCE_HOP.s - S.loopClock + (p.hopAt ?? -9)) : 0;
  if (hl > 0) { const h = S.fence.hopLift(hl); lift = Math.max(lift, h); pose = h ? 'move' : 'kneel'; fr = h ? 2 : 0; }
  const L = p._look || (p._look = {});
  L.lift = lift; L.board = !!(p.d && p.d.bd) && SKATE_POSES.has(pose); L.surf = sf;
  L.pose = pose; L.fr = fr; L.flT = flT; L.flying = flying; L.flK = flK; L.flRecent = flRecent; L.turn = turn;
  L.lvl = (p.as || 0) < 62 ? 0 : p.as < 112 ? 1 : p.as < 165 ? 2 : 3;
  L.hitK = p.hitAt !== undefined ? Math.max(0, 1 - (now - p.hitAt) / 0.22) : 0;
  L.swimming = !(f & PF.INVEH) && !!p.swim && !sf;
  L.upright = UPRIGHT.has(pose) && !flying;
  return L;
}
// What a person throws off this frame (once a frame, whichever renderer draws them): the thud and dust
// of landing after being thrown, splashes while swimming, blood drips while bleeding, stun sparks; a
// pet that has stood still a moment sits down.
function pedVisual(p, now) {
  const f = p.flags;
  if (f & PF.INVEH) return;
  if (p.smokeUntil && now < p.smokeUntil && Math.random() < 0.05) S.fx.smoke(p.rx + (Math.random() - 0.5) * 12, p.ry + (Math.random() - 0.5) * 6, false);   // (cut in two by the plasma blade: the seared halves smoke a while)
  if (p.d && p.d.ar && p.d.ar.startsWith('pet:')) { if ((p.as || 0) > 12 || p.stillSince === undefined || (p.extra & 31) === APOSE.happy) p.stillSince = now; return; }   // (happy: it doesn't sit)
  if (p.blink === 3) return; // inside a home
  // (art v2) the crop parts round someone walking through a field, pushed down a moment behind them (host.js: back up in seconds)
  if (S.art2 && !(f & PF.DEAD)) {
    const lx = p._crx, ly = p._cry, P = trailSteps(p, p.rx, p.ry, 10, 200, TRAIL), a = Math.atan2(p.ry - ly, p.rx - lx);
    for (let i = 0; i < P.length; i += 2) if (S.map.tileAtPx(P[i], P[i + 1]) === T.FIELD) S.fx.crush(P[i], P[i + 1] + 2, a, 1, S.loopClock, 0.55);
  }
  const L = pedLook(p, now);
  if (!L.flying && L.flRecent && !p.flingLanded && p.flingAt !== undefined) { p.flingLanded = true; S.fx.smoke(p.rx, p.ry, false); S.fx.smoke(p.rx + 6, p.ry + 4, false); sfx('thud', distVol(p.rx, p.ry)); }
  if (L.swimming && (p.as || 0) > 30 && Math.random() < 0.12 && S.map.tileAtPx(p.rx, p.ry) !== T.BRIDGE) S.fx.splash(p.rx, p.ry, 2);
  // lying still (the drawn body on the ground) doesn't drip; standing, the sparks fly round the head
  const lying = !L.upright && LYING.has(L.pose) && !L.flying && !L.swimming && (!!S.art2 || !!lyingSprite(p.d.app, L.pose.startsWith('dead') ? 1 : 0));
  if (!lying && (f & PF.BLEED) && Math.random() < 0.08) S.fx.spawn(1, p.rx, p.ry, 0, 0, 0.3, 2, '#9a0f14');
  if (p.burn || p.burnOff !== undefined || p.char) burnFx(p, !!L.upright && !lying, now, L);
  if (f & PF.STUN && Math.random() < 0.3) S.fx.spawn(4, p.rx + (Math.random() - 0.5) * 14, p.ry - (L.upright ? 20 : 0) + (Math.random() - 0.5) * 14, 0, 0, 0.15, 2, '#9fdcff');
}
// on fire (server burning.js): flames licking up the body (thrown up from the feet: their height, not a step up the
// screen, so art v2's depth keeps them in front of the body; along it, lying down) and dark smoke rising - the pooled
// particles, which both renderers draw (and art v2 lights). The owner's FI1: catching, they climb from the legs up;
// running, they stream out behind with the smoke; rolling, smaller each turn; lying, a low smoulder under more smoke;
// in the rain, steam hissing off. Put out: wisps of smoke a few seconds (singed); burned to death: the body smokes on.
function burnFx(p, up, now, L) {
  const fx = S.fx, r = Math.random, f = p.flags;
  if (!p.burn) {
    const t = now - p.burnOff;
    if (p.char && (f & PF.DEAD) ? r() < 0.08 : t < 7 && r() < 0.14 * (1 - t / 7)) fx.spawn(2, p.rx + (r() - 0.5) * 8, p.ry - (up ? 24 : 4), (r() - 0.5) * 6, -12, 1.5 + r(), 3 + r() * 2, 'rgba(150,150,150,', 7);
    return;
  }
  const grow = Math.min(1, 0.2 + (now - (p.burnOn ?? -9)) / 1.2), roll = L.pose === 'roll', lie = !up && !roll;
  if (roll) { if (!(now - (p.rollSeen ?? -9) < 0.5)) p.rollOn = now; p.rollSeen = now; }
  const k = grow * (roll ? Math.max(0.3, 1 - (now - p.rollOn) / 2.6) : lie ? (f & PF.DEAD ? 0.45 : 0.6) : 1);
  const sp = up && (p.as || 0) > 60 ? Math.min(p.as, 260) * 0.45 : 0, bx = -Math.cos(p.ra || 0) * sp, by = -Math.sin(p.ra || 0) * sp, w = up ? 8 : 18;
  for (let n = k > 0.7 ? 2 : 1; n--;) if (r() < 0.1 + 0.85 * k) fx.spawn(3, p.rx + (r() - 0.5) * w, p.ry + 2 + (r() - 0.5) * (up ? 4 : 8), (r() - 0.5) * 16 + bx, (r() - 0.5) * 6 + by, 0.28 + r() * 0.3, (5 + r() * 5) * (0.55 + 0.45 * k), r() < 0.35 ? '#ff6a14' : r() < 0.6 ? '#ff9a1a' : '#ffd23a', -7, up ? 60 + r() * 150 * grow : 40 + r() * 70 * k).z = up ? r() * 120 * grow : 0;   // (from anywhere up the body, as high as it has climbed)
  if (r() < (lie ? 0.4 : 0.25 + sp / 600)) fx.smoke(p.rx + bx * 0.5, p.ry - (up ? 46 : 10) + by * 0.5, true);
  if (S.weather === WEATHER.RAIN && r() < 0.18) fx.spawn(2, p.rx + (r() - 0.5) * 12, p.ry - (up ? 20 : 4), (r() - 0.5) * 10, -16, 0.8 + r() * 0.6, 4 + r() * 3, 'rgba(225,232,240,', 10);   // (the rain hissing off it)
}
function drawPed(p, now) {
  const f = p.flags;
  if (f & PF.INVEH) return;
  if (p.d && p.d.ar && p.d.ar.startsWith('pet:')) { drawAnimal(p, now); return; }
  if (p.blink === 3) return; // inside a home
  const { pose: pose0, fr, lvl, hitK, flT, flying, flK, flRecent, swimming, turn } = pedLook(p, now);
  const pose = V1_POSE[pose0] || pose0;
  if (swimming) drawSwimRipples(p, now);
  const team = S.pedTeam && S.pedTeam.get(p.id);
  if (team !== undefined) { g.strokeStyle = team === 0 ? '#ff3b3b' : '#3b8bff'; g.lineWidth = 3; g.beginPath(); g.ellipse(p.rx, p.ry + 4, 13, 8, 0, 0, 6.28); g.stroke(); }
  // standing people: the 3/4-view character, upright on screen, facing one of 8 directions
  if (UPRIGHT.has(pose) && !flying) { drawUpright(p, pose === 'move' ? 'move' + lvl : pose, fr, hitK, swimming, now); return; }
  // lying still on the ground (down or dead, not tumbling or flying): the drawn body from the
  // animation sheet, lying along the way they faced
  if ((pose === 'down' || pose === 'dead') && !flying && !swimming) {
    const ly = lyingSprite(p.d.app, pose === 'dead' ? 1 : 0);
    if (ly) {
      g.save();
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(p.rx + 2, p.ry + 3, 24, 10, p.ra + turn, 0, 6.28); g.fill();
      g.translate(p.rx, p.ry); g.rotate(p.ra + turn + Math.PI);
      const sc = 1.25;
      g.imageSmoothingEnabled = false;
      if (f & PF.GHOST) g.globalAlpha = 0.45;
      if (p.char && (f & PF.DEAD)) g.filter = 'brightness(0.3)';   // (burned to death: blackened - FI1)
      g.drawImage(ly, -LW * sc / 2, -LH * sc / 2, LW * sc, LH * sc);
      if (hitK > 0.4) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = hitK - 0.4; g.drawImage(ly, -LW * sc / 2, -LH * sc / 2, LW * sc, LH * sc); g.globalCompositeOperation = 'source-over'; }
      g.imageSmoothingEnabled = true;
      g.restore();
      return;
    }
  }
  // diving, tumbling or thrown through the air: the drawn body, tucked up and turning over
  const tuck = !swimming ? lyingSprite(p.d.app, pose === 'dead' ? 1 : 0) : null;
  const spr = tuck ? null : pedSprite(p.d.app, pose === 'move' ? 'move' + lvl : pose, fr, p.extra, p.extra === PLASMA_I ? p.d.bc | 0 : 0);
  g.save();
  if (swimming) g.globalAlpha = f & PF.DEAD ? 0.5 : 0.72; // body under the surface, head above
  let lift = 0, spin = 0, grow = 1;
  if (tuck && pose === 'roll' && !flying) spin = (now * 15 + p.id) % (Math.PI * 2); // rolling along the ground
  if (flying) {
    const k = flT / p.flingDur, h = Math.sin(Math.PI * k);
    lift = h * 20; grow = 1 + 0.4 * h;
    spin = flK === 'roll' ? k * Math.PI * 3 : flK === 'slide' ? k * Math.PI : 0;
    // shadow stays on the ground while the body flies
    g.save(); g.globalAlpha = 0.35 * (1 - 0.5 * h); g.fillStyle = '#000';
    g.beginPath(); g.ellipse(p.rx + h * 6, p.ry + h * 10, 11 * (1 - 0.3 * h), 7 * (1 - 0.3 * h), 0, 0, 6.28); g.fill(); g.restore();
  } else if (flRecent && flK === 'slide' && (f & PF.DOWN)) spin = Math.PI; // landed on the back
  // a critically hurt NPC limps: the body lurches to one side on every other step
  const limp = p.d && !p.d.pl && p.hp < NPC_CRITICAL && pose === 'move' && !(f & PF.DEAD) ? Math.sin((p.phase || 0) * Math.PI / 4) : 0;
  g.translate(p.rx + (hitK ? Math.cos(p.hitA) * 5 * hitK : 0), p.ry - lift + (hitK ? Math.sin(p.hitA) * 5 * hitK : 0));
  g.rotate(p.ra + turn + spin + (hitK ? 0.25 * hitK : 0) + limp * 0.28);
  if (limp) g.translate(0, Math.max(0, limp) * 2.5);
  if (grow !== 1) g.scale(grow, grow);
  if (pose === 'punch' && (fr & 3) === 2) { g.translate(3, 0); }
  if (f & PF.GHOST) g.globalAlpha = 0.45 + 0.2 * Math.sin(now * 8);
  if (p.blink) g.globalAlpha *= Math.floor(now * (p.blink === 1 ? 3 : 10)) % 2 ? 0.18 : 1; // going indoors (slow, then fast) / spawn protection
  const bs = PED_BUILD_SCALE[p.d.app && p.d.app.bd !== undefined ? p.d.app.bd : 1] || 1;
  g.imageSmoothingEnabled = false; // crisp pixel-art characters
  if (tuck) {
    // the lying-down body, squeezed into a ball for a roll, stretched out flat when flung
    g.rotate(Math.PI);
    const sq = pose === 'roll' ? 0.58 : 1;
    g.scale(1.15 * bs * sq, 1.15 * bs);
    g.drawImage(tuck, -LW / 2, -LH / 2, LW, LH);
    if (hitK > 0.4) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = (hitK - 0.4); g.drawImage(tuck, -LW / 2, -LH / 2, LW, LH); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  } else {
    g.scale(PED_SCALE * bs, PED_SCALE * bs);
    g.drawImage(spr, -PED_BOX / 2, -PED_BOX / 2, PED_BOX, PED_BOX);
    if (hitK > 0.4) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = (hitK - 0.4); g.drawImage(spr, -PED_BOX / 2, -PED_BOX / 2, PED_BOX, PED_BOX); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  }
  g.imageSmoothingEnabled = true;
  if (pose === 'fish') { g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(24, -6); g.lineTo(44, 0); g.stroke(); }
  g.restore();
  if (f & PF.UMBRELLA) { const u = umbrellaSprite(p.id % UMBRELLA_COLORS.length); g.drawImage(u, p.rx - 18, p.ry - 20, 35, 35); }
}

// Upright 3/4 character: feet on the ground point, mirrored for the east-facing directions.
const SKATE_POSES = new Set(['skate', 'skatec', 'skateair', 'skflip', 'skshove', 'sktre', 'skgrab', 'skgrind', 'skmanual']);   // (on a skateboard: client/art2/people.js)
const UPRIGHT = new Set([...SKATE_POSES, 'surf', 'surfair', 'idle', 'move', 'punch', 'swing', 'aim', 'aimw', 'carry', 'fish', 'kneel', 'stagger', 'limp', 'sitlow', 'cuffed', 'handsup', 'escortR', 'escortL', 'bars', 'bang', 'thump', 'guard', 'guardw']);
const LYING = new Set(['down', 'dead', 'deadF', 'deadS', 'downF', 'downB', 'crawl', 'hood']); // flat on the ground (art2 people.js poses)
const STAGGER_FROM = new Set(['idle', 'move', 'aim', 'aimw', 'punch', 'swing', 'carry']);
const DEAD_POSE = { face: 'deadF', back: 'dead', side: 'deadS', knees: 'deadF', stab: 'deadF', slump: 'dead', spin: 'deadS', slash: 'deadS', halved: 'dead' }, FLING_LIE = { face: 'face', slide: 'back', roll: 'side' }, DEAD_BY_ID = ['back', 'face', 'side'];
// How the cut down go down (server reactions.js died): [until s after the death, pose, frame] - knocked back then
// sinking to the knees and forward onto the face; doubled over a stab, to the knees, face down; rocked back, sagging
// onto the back; spun round (DEATH_TURN: [radians, over s]) or turned by a slash, onto the side
const DEATH_SEQ = { knees: [[0.22, 'stagger', 0], [0.95, 'kneel', 1]], stab: [[0.3, 'stagger', 2], [0.85, 'kneel', 1]], slump: [[0.35, 'stagger', 0], [0.6, 'stagger', 1]], spin: [[0.55, 'stagger', 0]], slash: [[0.4, 'stagger', 0]] };
const DEATH_TURN = { spin: [4.4, 0.55], slash: [2.2, 0.4] };
// the old renderer's sprites for the poses it doesn't have (the subway view)
const V1_POSE = { surfpad: 'idle', surf: 'idle', surfair: 'idle', skate: 'move', skatec: 'idle', skateair: 'idle', skflip: 'idle', skshove: 'idle', sktre: 'idle', skgrab: 'idle', skgrind: 'idle', skmanual: 'idle', stagger: 'idle', limp: 'move', aimw: 'aim', crawl: 'down', downF: 'down', downB: 'down', deadF: 'dead', deadS: 'dead', cuffed: 'move', handsup: 'carry', hood: 'down', escortR: 'move', escortL: 'move', bars: 'carry', bang: 'carry', thump: 'punch', guard: 'aim', guardw: 'aim' };
const CSCALE = 1.32; // world px per character art px
function drawUpright(p, pose, fr, hitK, swimming, now) {
  const f = p.flags;
  const d8 = dir8(p.ra + ((p._look && p._look.turn) || 0));   // (spun round as they go down: pedLook's turn)
  // concept-art body (all 8 directions drawn); the procedural painter until it has loaded
  const kneel = pose === 'kneel' || pose === 'sitlow' || pose === 'idle' && /^(sit|kne|cue)/.test(p.d.gt);   // (sitting by a fire: drawn low like a kneel here)
  if (kneel) { pose = 'carry'; fr = 0; } // reaching both hands down to the patient
  if (pose === 'idle' && p.d.gt === 'dance') { const k = Math.floor(now * 3.4 + p.id * 0.37) & 3; pose = k & 1 ? 'carry' : 'idle'; fr = k * 2; }   // (dancing, task #394: here the arms out on the beat)
  const body = bodySprite(p.d.app, d8, pose, fr, p.extra);
  const [d, mirror0] = baseDir(d8);
  const mirror = body ? false : mirror0;
  const spr = body || charSprite(p.d.app, d, pose, fr, p.extra);
  const bs = PED_BUILD_SCALE[p.d.app && p.d.app.bd !== undefined ? p.d.app.bd : 1] || 1;
  const sc = CSCALE * (0.92 + 0.08 * bs) ;
  const limp = p.d && !p.d.pl && p.hp < NPC_CRITICAL && pose.startsWith('move') && !(f & PF.DEAD) ? Math.sin((p.phase || 0) * Math.PI / 4) : 0;
  const fx = p.rx + (hitK ? Math.cos(p.hitA) * 4 * hitK : 0), fy = p.ry + 6 + (hitK ? Math.sin(p.hitA) * 3 * hitK : 0);
  g.save();
  if (!swimming) { // contact shadow, and the body's shadow thrown away from the sun
    const sk = S.sky;
    if (sk && sk.sun > 0.05 && gfx.shadows >= 2 && !S.ugLayer) {   // (no sun under the ground)
      const L = Math.max(0.35, Math.min(1.7, sk.shadowLen * 0.75)) * 30 * bs, dx = sk.sunDir.x, dy = Math.max(0.28, sk.sunDir.y);
      const n = Math.hypot(dx, dy);
      g.fillStyle = `rgba(12,15,34,${(0.36 * sk.sun).toFixed(3)})`;
      g.beginPath(); g.ellipse(fx + dx / n * L * 0.5, fy - 1 + dy / n * L * 0.5, L * 0.55, 5 * bs, Math.atan2(dy, dx), 0, 6.28); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,.24)'; g.beginPath(); g.ellipse(fx + 1, fy - 1, 9 * bs, 4, 0, 0, 6.28); g.fill();
  }
  if (f & PF.GHOST) g.globalAlpha = 0.45 + 0.2 * Math.sin(now * 8);
  if (p.blink) g.globalAlpha *= Math.floor(now * (p.blink === 1 ? 3 : 10)) % 2 ? 0.18 : 1;
  g.translate(fx, fy);
  if (limp) g.rotate(limp * 0.12);
  g.scale(mirror ? -sc * bs : sc * bs, sc);
  g.imageSmoothingEnabled = false;
  if (swimming) { // only head and shoulders above the water
    g.globalAlpha *= f & PF.DEAD ? 0.5 : 0.9;
    g.drawImage(spr, 0, 0, CW, 26, -CW / 2, -FOOT_Y + 12, CW, 26);
  } else if (kneel) { // down on one knee: the body sinks, the shins fold under (hidden by the thigh line)
    g.drawImage(spr, 0, 0, CW, 34, -CW / 2, -FOOT_Y + 10, CW, 34);
  } else g.drawImage(spr, -CW / 2, -FOOT_Y);
  if (hitK > 0.4) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = hitK - 0.4; g.drawImage(spr, -CW / 2, -FOOT_Y); g.globalCompositeOperation = 'source-over'; }
  g.imageSmoothingEnabled = true;
  g.restore();
  if (p.d.pp || p.d.gt) S.act ? S.act.draw(g, p, now) : S.actP ||= import('./render/actprops.js').then((m) => S.act = m);   // (activities.js)
  if (pose === 'fish') { const a = p.ra; g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(p.rx + Math.cos(a) * 20, p.ry - 14 + Math.sin(a) * 10); g.lineTo(p.rx + Math.cos(a) * 46, p.ry + Math.sin(a) * 30); g.stroke(); }
  if (f & PF.UMBRELLA) { const u = umbrellaSprite(p.id % UMBRELLA_COLORS.length); g.drawImage(u, p.rx - 20, p.ry - 62, 40, 40); }
}

// Traffic signals on mast arms: a pole on the near-right corner of every approach with an arm
// reaching right across the incoming lanes and a 3-lamp head over each lane, facing the drivers. Cameras sit on poles.
const SIG_COL = { G: '#3ddc84', Y: '#ffc23d', R: '#ff3b3b' };
// Every signal head in view and the colour it shows (next frame's light sources: collectLights runs first).
function signalsTick(view) {
  S.sigHeads = [];
  for (const sg of S.map.signals || []) {
    if (!sg || sg.x < view.x0 - 260 || sg.x > view.x1 + 260 || sg.y < view.y0 - 260 || sg.y > view.y1 + 260) continue;
    const n = S.map.nodes[sg.node];
    if (sg.wire) { for (const h of sg.heads) S.sigHeads.push({ x: h.x, y: h.y, c: SIG_COL[signalFor(n, h.edge, S.loopTime)] }); continue; }
    const pr = S.map.props[sg.pi];
    if (pr && pr.broken) continue; // knocked over
    const st = signalFor(n, sg.edge, S.loopTime);
    for (const [x, y] of sg.hs || [[sg.hx, sg.hy]]) S.sigHeads.push({ x, y, c: SIG_COL[st] });
  }
}
function drawSignals(view) {
  for (const sg of S.map.signals || []) {
    if (!sg || sg.x < view.x0 - 260 || sg.x > view.x1 + 260 || sg.y < view.y0 - 260 || sg.y > view.y1 + 260) continue;
    const n = S.map.nodes[sg.node];
    if (sg.wire) { drawSpanWire(sg, n); continue; }
    {
      const pr = S.map.props[sg.pi];
      if (pr && pr.broken) continue; // knocked over: it lies in the road (baked into the ground)
      const id = sg.edge;
      const st = signalFor(n, id, S.loopTime);
      const px = sg.x, py = sg.y, hx = sg.hx, hy = sg.hy;
      const rx = (px - hx) / (Math.hypot(px - hx, py - hy) || 1), ry = (py - hy) / (Math.hypot(px - hx, py - hy) || 1);
      g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 4; g.beginPath(); g.moveTo(px + 4, py + 4); g.lineTo(hx + 4, hy + 4); g.stroke();
      g.strokeStyle = '#2a2d35'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(px, py); g.lineTo(hx, hy); g.stroke();
      g.strokeStyle = '#4c5260'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, py - 1); g.lineTo(hx, hy - 1); g.stroke();
      g.fillStyle = '#30343e'; g.beginPath(); g.arc(px, py, 5, 0, 6.28); g.fill();
      g.fillStyle = '#555b68'; g.beginPath(); g.arc(px - 1, py - 1, 2, 0, 6.28); g.fill();
      // a head over every incoming lane: three lamps in a row across the arm, facing the drivers
      for (const [x, y] of sg.hs || [[hx, hy]]) {
        g.save(); g.translate(x, y); g.rotate(Math.atan2(ry, rx));
        g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-12, -1, 28, 10);
        g.fillStyle = '#14161b'; g.fillRect(-14, -5, 28, 10);
        g.fillStyle = '#e8b923'; g.fillRect(-14, -5, 28, 1.5);
        ['R', 'Y', 'G'].forEach((c, k) => {
          const on = st === c;
          g.fillStyle = on ? SIG_COL[c] : 'rgba(80,80,80,.9)';
          g.beginPath(); g.arc(-8 + k * 8, 0.5, 3, 0, 6.28); g.fill();
          if (on) { g.fillStyle = SIG_COL[c] + '55'; g.beginPath(); g.arc(-8 + k * 8, 0.5, 6, 0, 6.28); g.fill(); }
        });
        g.restore();
      }
    }
  }
  const nowMs = performance.now();
  for (const c of S.map.cameras) {
    if (!c || c.x < view.x0 - 60 || c.x > view.x1 + 60 || c.y < view.y0 - 60 || c.y > view.y1 + 60) continue;
    const alert = (S.camAlert.get(c.id) || 0) > nowMs;
    if (c.toll) { drawTollGantry(c, alert, nowMs); continue; }
    // pole on the corner, short arm reaching toward the junction, camera housing at the end
    const a = 3 * Math.PI / 4, ex = c.x + Math.cos(a) * 24, ey = c.y + Math.sin(a) * 24;
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 4; g.beginPath(); g.moveTo(c.x + 4, c.y + 4); g.lineTo(ex + 4, ey + 4); g.stroke();
    g.strokeStyle = '#2a2d35'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(ex, ey); g.stroke();
    g.fillStyle = '#30343e'; g.beginPath(); g.arc(c.x, c.y, 5.5, 0, 6.28); g.fill();
    g.fillStyle = '#f2c21b'; g.beginPath(); g.arc(c.x, c.y, 2.2, 0, 6.28); g.fill();
    g.save(); g.translate(ex, ey); g.rotate(a);
    g.fillStyle = '#d8dce4'; g.fillRect(-6, -5, 16, 10); g.fillStyle = '#9aa0aa'; g.fillRect(-6, 3, 16, 2);
    g.fillStyle = '#1a1c22'; g.fillRect(10, -3.5, 4, 7);
    g.restore();
    const on = alert ? Math.floor(nowMs / 120) % 2 : Math.floor(nowMs / 900) % 2;
    if (on) { g.fillStyle = alert ? '#ff2a2a' : '#3b8aff'; g.beginPath(); g.arc(ex, ey, 2.5, 0, 6.28); g.fill(); }
    if (alert) { g.fillStyle = 'rgba(255,40,40,.12)'; g.beginPath(); g.arc(c.x, c.y, c.r * 0.6, 0, 6.28); g.fill(); }
  }
}

// Riding the subway: the tunnel lamps sweep past the windows - warm bands of light run back
// along the carriage, one per lamp, faster the faster the train goes, with a faint flicker.
const SUB_LAMP_GAP = 150; // world px between tunnel lamps (render/trains.js drawTunnel)
let subBand = null;
function drawSubwayLights(car, z, dt) {
  const prev = S.subPrev;
  S.subPrev = { x: car.rx, y: car.ry, id: car.id };
  if (!prev || prev.id !== car.id || dt <= 0) return;
  const v = Math.min(900, Math.hypot(car.rx - prev.x, car.ry - prev.y) / dt);
  S.subSpeed = (S.subSpeed || 0) + (v - (S.subSpeed || 0)) * Math.min(1, dt * 4);
  const spd = S.subSpeed;
  S.subPhase = ((S.subPhase || 0) + (spd * dt) / SUB_LAMP_GAP) % 1;
  const k = Math.min(1, spd / 260); // 0 standing at a platform .. 1 at speed
  const ux = Math.cos(car.ra), uy = Math.sin(car.ra);
  const cxs = W / 2, cys = H / 2, gap = SUB_LAMP_GAP * z, reach = Math.hypot(W, H);
  if (!subBand) { // one soft band, drawn once and stretched across the screen for every lamp
    subBand = document.createElement('canvas'); subBand.width = 64; subBand.height = 4;
    const bg = subBand.getContext('2d');
    const gr = bg.createLinearGradient(0, 0, 64, 0);
    gr.addColorStop(0, 'rgba(255,205,130,0)'); gr.addColorStop(0.5, 'rgba(255,205,130,1)'); gr.addColorStop(1, 'rgba(255,205,130,0)');
    bg.fillStyle = gr; bg.fillRect(0, 0, 64, 4);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.07 + 0.17 * k;
  const w = gap * 0.32, ang = Math.atan2(uy, ux);
  for (let i = -Math.ceil(reach / gap) - 1; i <= Math.ceil(reach / gap) + 1; i++) {
    const d = (i - S.subPhase) * gap; // bands drift backwards along the train
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.translate(cxs + ux * d, cys + uy * d); g.rotate(ang);
    g.drawImage(subBand, -w, -reach, w * 2, reach * 2);
  }
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.globalAlpha = 1;
  // the whole carriage brightens a touch each time a lamp goes by
  const pulse = Math.pow(Math.max(0, Math.cos(S.subPhase * Math.PI * 2)), 6) * 0.08 * k + (Math.random() < 0.02 * k ? 0.04 : 0);
  if (pulse > 0.002) { g.fillStyle = `rgba(255,220,160,${pulse.toFixed(3)})`; g.fillRect(0, 0, W, H); }
  g.restore();
}

// A subtle green $ hovering over every cash machine (brighter when you have cash on you and are
// close), and a big bouncing one with a light beam over the ATM the phone sent you to.
function drawAtmMarks(view, now) {
  const me = selfPos();
  const cash = S.me && S.me.cash > 0;
  const wp = S.waypoint && S.waypoint.atm ? S.waypoint : null;
  for (const a of S.map.atms || []) {
    if (!a || a.x < view.x0 - 60 || a.x > view.x1 + 60 || a.y < view.y0 - 80 || a.y > view.y1 + 60) continue;
    const target = wp && Math.abs(wp.x - a.x) < 1 && Math.abs(wp.y - a.y) < 1;
    const near = Math.hypot(a.x - me.x, a.y - me.y) < 420;
    const bob = Math.sin(now * 2.6 + a.x * 0.01) * (target ? 6 : 2.5);
    const r = target ? 15 : 8;
    const y = a.y - (target ? 112 : 88) + bob; // above the machine (the POI is where you stand, in front of it)
    g.save();
    g.globalAlpha = target ? 1 : cash && near ? 0.9 : 0.5;
    if (target) {
      const beam = g.createLinearGradient(0, y, 0, a.y);
      beam.addColorStop(0, 'rgba(61,220,132,.0)'); beam.addColorStop(1, 'rgba(61,220,132,.35)');
      g.fillStyle = beam; g.fillRect(a.x - 9, y, 18, a.y - y);
    }
    g.fillStyle = 'rgba(61,220,132,.25)'; g.beginPath(); g.arc(a.x, y, r + 5, 0, 6.28); g.fill();
    g.fillStyle = '#17803f'; g.beginPath(); g.arc(a.x, y, r, 0, 6.28); g.fill();
    g.strokeStyle = '#7ff0a8'; g.lineWidth = target ? 2.5 : 1.5; g.stroke();
    g.fillStyle = '#eafff1'; g.font = `700 ${target ? 20 : 12}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('$', a.x, y + 1);
    g.restore();
  }
}

// Spike strips lying across the road: a black band of steel teeth, yellow tips at the ends.
function spikesTick(nowMs) { for (const [id, s] of S.spikes) if (nowMs > s.until) S.spikes.delete(id); }
function drawSpikes(view) {
  const nowMs = performance.now();
  for (const s of S.spikes.values()) {
    if (nowMs > s.until) continue;
    if (s.x < view.x0 - 100 || s.x > view.x1 + 100 || s.y < view.y0 - 100 || s.y > view.y1 + 100) continue;
    g.save(); g.translate(s.x, s.y); g.rotate(s.a);
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-s.half + 2, -3, s.half * 2, 9);
    g.fillStyle = '#1c1e24'; g.fillRect(-s.half, -4, s.half * 2, 8);
    g.fillStyle = '#d8dde2';
    for (let x = -s.half + 4; x < s.half - 2; x += 7) { g.beginPath(); g.moveTo(x, -4); g.lineTo(x + 3, -8); g.lineTo(x + 6, -4); g.fill(); g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 3, 8); g.lineTo(x + 6, 4); g.fill(); }
    g.fillStyle = '#f2c21b'; g.fillRect(-s.half - 3, -5, 4, 10); g.fillRect(s.half - 1, -5, 4, 10);
    g.restore();
  }
}

// Bridge toll camera: a steel gantry spanning the road with a camera over each direction.
function drawTollGantry(c, alert, nowMs) {
  const nx = -Math.sin(c.a), ny = Math.cos(c.a), ux = Math.cos(c.a), uy = Math.sin(c.a);
  const r = c.hw + 14;
  const ax = c.x - nx * r, ay = c.y - ny * r, bx = c.x + nx * r, by = c.y + ny * r;
  g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 7; g.beginPath(); g.moveTo(ax + 6, ay + 8); g.lineTo(bx + 6, by + 8); g.stroke();
  g.strokeStyle = '#3a3f4a'; g.lineWidth = 6; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  g.strokeStyle = '#6a7180'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(ax, ay - 2); g.lineTo(bx, by - 2); g.stroke();
  for (const [px, py] of [[ax, ay], [bx, by]]) { g.fillStyle = '#2a2d35'; g.fillRect(px - 5, py - 5, 10, 10); g.fillStyle = '#f2c21b'; g.fillRect(px - 2, py - 2, 4, 4); }
  const on = alert ? Math.floor(nowMs / 120) % 2 : Math.floor(nowMs / 900) % 2;
  for (const s of [-0.45, 0.45]) {
    const hx = c.x + nx * c.hw * s, hy = c.y + ny * c.hw * s, dir = s < 0 ? 1 : -1;
    g.save(); g.translate(hx, hy); g.rotate(c.a + (dir < 0 ? Math.PI : 0));
    g.fillStyle = '#d8dce4'; g.fillRect(-4, -5, 14, 10); g.fillStyle = '#9aa0aa'; g.fillRect(-4, 3, 14, 2);
    g.fillStyle = '#1a1c22'; g.fillRect(10, -3.5, 4, 7);
    g.restore();
    if (on) { g.fillStyle = alert ? '#ff2a2a' : '#3b8aff'; g.beginPath(); g.arc(hx + ux * dir * 12, hy + uy * dir * 12, 2.5, 0, 6.28); g.fill(); }
  }
}

// Span-wire signals (shared/map.js spanSignal): a cable straight across each street from corner pole to corner
// pole, a head hanging from it over each incoming lane, facing the traffic coming in.
function drawSpanWire(sg, n) {
  for (const [a, b] of sg.wires) for (const [d, c, w] of [[6, 'rgba(0,0,0,.22)', 2], [0, '#1b1d22', 1.6]]) {   // (its shadow on the road, then the cable)
    g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(sg.poles[a][0] + d, sg.poles[a][1] + d * 1.3); g.lineTo(sg.poles[b][0] + d, sg.poles[b][1] + d * 1.3); g.stroke();
  }
  for (const [x, y] of sg.poles) { g.fillStyle = '#30343e'; g.beginPath(); g.arc(x, y, 3.5, 0, 6.28); g.fill(); }
  for (const h of sg.heads) {
    const st = signalFor(n, h.edge, S.loopTime);
    // a box hanging from the cable, its lit lamp facing the drivers coming in
    g.save(); g.translate(h.x, h.y); g.rotate(h.a + Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-10, -3, 24, 10);
    g.fillStyle = '#14161b'; g.fillRect(-12, -5, 24, 10);
    g.fillStyle = '#e8b923'; g.fillRect(-12, 3.5, 24, 1.5);
    ['R', 'Y', 'G'].forEach((c, k) => {
      const on = st === c;
      g.fillStyle = on ? SIG_COL[c] : 'rgba(80,80,80,.9)';
      g.beginPath(); g.arc(-7 + k * 7, -0.5, 2.6, 0, 6.28); g.fill();
      if (on) { g.fillStyle = SIG_COL[c] + '55'; g.beginPath(); g.arc(-7 + k * 7, -0.5, 5.5, 0, 6.28); g.fill(); }
    });
    g.restore();
  }
}

// The golden skull over a player with a bounty on their head (server/systems/bounties.js; descriptor bt), for everyone
// to see - the target too. A little pixel skull, made once and drawn crisp at any zoom, with a slow gold glow.
const SKULL = ['...#####...', '.#########.', '###########', '###########', '##...#...##', '##...#...##', '###########', '.####.####.', '..#######..', '..#.#.#.#..', '..#######..'];
let skullImg = null;
const TAG_S = 3, FIGHT_GAP_S = 6;   // BRUTE / TOUGH over a brawler: the first TAG_S s of a fight (a pause of FIGHT_GAP_S starts a new one)
const SKULL_HEAD = window.CLA_POLISH ? 50 : 46;   // (the polish pass's people stand two art pixels taller: line 115)  // world px from a standing person's feet to the top of their head (art v2 people)
const EM_HEAD = { sit: 30, crouch: 30, kneel: 36, lie: 14, sleep: 16, faceplant: 12, pushups: 16 };   // (the same, sat, crouched, knelt or lying: an emote's pose - client/art2/poses.js)
function skullSprite() {
  if (skullImg) return skullImg;
  const n = SKULL.length, c = document.createElement('canvas');
  c.width = n + 2; c.height = n + 2;
  const k = c.getContext('2d'), on = (x, y) => SKULL[y] && SKULL[y][x] === '#';
  k.fillStyle = '#2a1600';   // the outline (and, inside, the eyes, the nose and between the teeth)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) k.fillRect(x, y, 3, 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!on(x, y)) continue;
    k.fillStyle = !on(x - 1, y - 1) || !on(x, y - 1) ? '#ffe795' : !on(x + 1, y + 1) || !on(x, y + 1) ? '#c47f12' : '#f4b929';
    k.fillRect(x + 1, y + 1, 1, 1);
  }
  return (skullImg = c);
}
function drawSkull(x, y, z, now) {
  const s = 26 / z, bob = Math.sin(now * 2.4) * 2 / z;
  const glow = g.createRadialGradient(x, y + bob, 0, x, y + bob, s);
  glow.addColorStop(0, `rgba(255,205,70,${0.32 + 0.14 * Math.sin(now * 3.1)})`); glow.addColorStop(1, 'rgba(255,205,70,0)');
  g.fillStyle = glow; g.fillRect(x - s, y + bob - s, s * 2, s * 2);
  const sm = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.drawImage(skullSprite(), x - s / 2, y + bob - s / 2, s, s);
  g.imageSmoothingEnabled = sm;
}

// The job's company truck, until you're in it (server phone.jobTarget veh; the owner, 2026-10-11): a pulsing ring on it
// and, off screen, an arrow at the screen's edge pointing to it.
// U17's label plate over something in the world (the lost pet's owner, the job's truck): navy, a light edge, its tail
// down to x; centred on (x, cy), tw wide, u = 1 / zoom
function tagPlate(x, cy, tw, u) {
  const bx = x - tw / 2, by = cy - 11 * u, bb = by + 22 * u;
  g.fillStyle = '#0d162d'; g.strokeStyle = '#070b16'; g.lineWidth = 5 * u;
  g.beginPath(); g.rect(bx, by, tw, 22 * u); g.moveTo(x - 6 * u, bb); g.lineTo(x, bb + 7 * u); g.lineTo(x + 6 * u, bb); g.stroke(); g.fill();
  g.strokeStyle = '#c9d6ee'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(x - 6 * u, bb); g.lineTo(bx, bb); g.lineTo(bx, by); g.lineTo(bx + tw, by); g.lineTo(bx + tw, bb); g.lineTo(x + 6 * u, bb); g.lineTo(x, bb + 6 * u); g.closePath(); g.stroke();
}
// (U17: two dashed ellipses round it, turned with it, and a "YOUR TRUCK" plate above - "YOUR HELICOPTER", "YOUR CAB"...: the
// vehicle's word, from the one in view or the model the server sends with the mark)
function drawJobTruck([x, y, m3, tag], view, now, z, vehs) {   // (tag: the server's own plate - the hustle's car to take: server ftue.js)
  const col = '#45b8ff', m = 64 + 30 / z, x0 = view.x0 + m, x1 = view.x1 - m, y0 = view.y0 + m, y1 = view.y1 - m, u = 1 / z;
  let v = null;
  for (const q of vehs || []) if (Math.abs(q.rx - x) < 60 && Math.abs(q.ry - y) < 60) { v = q; break; }
  const def = v ? VEHICLE_BY_INDEX[v.d.m] : VEHICLE_BY_INDEX[m3] || null, L = def ? def.L : 150, W = def ? def.W : 60, ra = v ? v.ra : 0;
  const plate = tag || `YOUR ${vehicleWord(def).toUpperCase()}`;   // (by what it is: your helicopter, your cab - shared/vehicles.js)
  if (v) { x = v.rx; y = v.ry; }
  g.save();
  // (its ring: light studs round it on the ground, a white light chasing - render/groundmarks.js)
  const ra1 = L / 2 + 22, rb1 = W / 2 + 24, hh = Math.sqrt((ra1 * Math.sin(ra)) ** 2 + (rb1 * Math.cos(ra)) ** 2);
  if (S.gm) S.gm.studRing(g, x, y, ra1, rb1, col, now, { rot: ra });
  g.font = `700 ${13 * u}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ty = y - hh - 26 * u;
  tagPlate(x, ty, g.measureText(plate).width + 20 * u, u);
  g.fillStyle = '#fff'; g.fillText(plate, x, ty + u);
  if (x < x0 || x > x1 || y < y0 || y > y1) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, dx = x - cx, dy = y - cy, k = Math.min((x1 - cx) / (Math.abs(dx) || 1e-6), (y1 - cy) / (Math.abs(dy) || 1e-6)), s = 18 / z;
    g.translate(cx + dx * k, cy + dy * k); g.rotate(Math.atan2(dy, dx)); g.globalAlpha = 0.8 + 0.2 * Math.sin(now * 6);
    g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 2 / z;
    g.beginPath(); g.moveTo(s, 0); g.lineTo(-s * 0.8, -s * 0.85); g.lineTo(-s * 0.35, 0); g.lineTo(-s * 0.8, s * 0.85); g.closePath(); g.fill(); g.stroke();
  }
  g.restore();
}
// Your starter car, parked and empty while you're on foot (me.car: [x, y, model, full]): until you've first driven it,
// the job truck's rings, plate and edge arrow; after, a small "YOUR CAR" plate when it's within about a screen of you
function drawMyCar(c, view, now, z, vehs) {
  if (c[3]) { drawJobTruck(c, view, now, z, vehs); return; }
  let [x, y] = c, v = null;
  for (const q of vehs || []) if (Math.abs(q.rx - x) < 60 && Math.abs(q.ry - y) < 60) { v = q; break; }
  if (v) { x = v.rx; y = v.ry; }
  const cx = (view.x0 + view.x1) / 2, cy = (view.y0 + view.y1) / 2, far = Math.max(view.x1 - view.x0, view.y1 - view.y0);
  if (Math.hypot(x - cx, y - cy) > far) return;
  const u = 1 / z, def = v ? VEHICLE_BY_INDEX[v.d.m] : VEHICLE_BY_INDEX[c[2]] || null, plate = `YOUR ${vehicleWord(def).toUpperCase()}`;
  g.save(); g.globalAlpha = 0.9;
  g.font = `700 ${11 * u}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ty = y - (def ? Math.max(def.L, def.W) / 2 : 60) - 18 * u;
  tagPlate(x, ty, g.measureText(plate).width + 16 * u, u);
  g.fillStyle = '#fff'; g.fillText(plate, x, ty + u);
  g.restore();
}
// watching a player (the admin panel): the camera on them - their vehicle when they're in one; gone a few seconds (they left,
// the server stopped it), back to you
function watchCam() {
  const W = S.watch, e = S.ents.get(W.eid);
  if (!e || e.rx === undefined) { if (performance.now() - W.at > 5000) { S.watch = null; S.hud.toast('Stopped watching - they left the city.', 'info'); } return; }
  W.at = performance.now();
  let x = e.rx, y = e.ry - (e.rz ? liftOf(e.rz) : 0);
  if (e.flags & PF.INVEH) { let bd = 90 * 90; for (const v of S.ents.values()) { if (v.kind !== K.VEH || v.rx === undefined) continue; const d = (v.rx - e.rx) ** 2 + (v.ry - e.ry) ** 2; if (d < bd) { bd = d; x = v.rx; y = v.ry; } } }
  S.cam.x = x; S.cam.y = y;
}
// A player in a vehicle: the name tag over the vehicle they're in (the nearest one under them) - an aircraft drawn up
// by its height carries it up there, over its nose (the owner, 11-12: "BETA Claw16" on the grass under a helicopter)
function tagY(p, vehs, py, z) {
  let v = null, bd = 90 * 90;
  for (const e of vehs) { if (e.rx === undefined) continue; const d = (e.rx - p.rx) ** 2 + (e.ry - p.ry) ** 2; if (d < bd) { bd = d; v = e; } }
  if (!v) return py;
  const def = v.d ? VEHICLE_BY_INDEX[v.d.m] : null, air = airDefOf(v);
  const up = air && S.airMod && S.airMod.camLift && S.art2 && S.art2.ready ? S.airMod.camLift(v.ralt ?? (v.extra | 0) * 4) : 0;
  return v.ry - (v.rz ? liftOf(v.rz) : 0) - up - (def ? Math.max(def.L, def.W) / 2 : 0) + 26 / z - 14 / z;
}
// a guest's shade of a name color: three quarters of the way to the grey (#rgb or #rrggbb; anything else as it is)
const dimMemo = new Map();
function dimHex(c) {
  let d = dimMemo.get(c);
  if (d) return d;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c || '');
  if (!m) return c;
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  d = '#' + [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.7 + 0x80 * 0.3 * 0.9).toString(16).padStart(2, '0')).join('');
  dimMemo.set(c, d);
  return d;
}
// the founder's mark (the owner's account: server net.js fo): a small gold pixel crown, centred on (x, y), with a dark edge
const CROWN = ['1.1.1', '11111', '11111', '.111.'];
let NM;   // client/namemarks.js: a title's symbol by its plate (np.s), loaded when the first comes into view
function founderMark(x, y, z) {
  const u = 1.5 / z, w = 5 * u, h = 4 * u, x0 = x - w / 2, y0 = y - h / 2;
  g.fillStyle = 'rgba(8,10,20,.92)';
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) if (CROWN[j][i] === '1') g.fillRect(x0 + (i - 1) * u, y0 + (j - 1) * u, 3 * u, 3 * u);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) if (CROWN[j][i] === '1') { g.fillStyle = j === 0 ? '#fff2b0' : j === 3 ? '#c89220' : '#ffcc33'; g.fillRect(x0 + i * u, y0 + j * u, u, u); }
}
const MARK_GAP = 6;   // screen px between the head's top and the foot of the "!" over a reported suspect
function drawWorldLabels(peds, vehs, now, z, only = null) {   // (only: the camera's { tags, marks, rest } - what of it's drawn)
  const fs = 12 / z;
  g.textAlign = 'center';
  g.font = `700 ${fs}px "CLA Pixel", "Barlow Condensed", sans-serif`;
  for (const p of peds) {
    if (p.flags & PF.INVEH && !p.d.pl) continue;
    let py = p.ry - (p.rz ? liftOf(p.rz) : 0); // drawn up on the deck when on the highway
    if (p.flags & PF.INVEH) py = tagY(p, vehs, py, z);
    // (every overhead label hangs from the top of the head at any zoom - the owner, 11-22: names, BRUTE / TOUGH and the
    // brawl bar sat over the face and chest. hd: the head's top; tagged: a player whose name shows - the marks over it go higher)
    const hd = p.flags & PF.INVEH ? py - 22 / z : py - SKULL_HEAD - (p.d.app?.fd ? 6 : 0),   // (in a vehicle: tagY's spot over it, the name where it was; fd: the Dead Baron's bigger skull, art2/baron.js)
      tagged = p.d.pl && p.d.n && p.id !== S.myPedId, tagUp = tagged ? (p.d.np && p.d.np.t ? 26 : 15) / z : 0;
    // (clear above the head at any zoom: the head's top is ~46 world px up; then a gap and half the skull, in screen px)
    if ((!only || only.marks) && p.d.bt && p.blink !== 3 && !(p.flags & PF.DEAD) && !(S.launch && S.launch.chat.balloonOn(p.id))) drawSkull(p.rx, hd - tagUp - ((p.flags & PF.FLARE) ? 46 : 16) / z, z, now);
    if ((!only || only.marks) && p.flags & PF.FLARE) {
      // GDD §6: 3-second public red exclamation flare above a reported suspect
      // (its foot clear above the head whatever the baseline was left at - the owner, 11-23: "slightly above the player model
      // instead of over the player"; MARK_GAP screen px, the bob only ever upward)
      const bob = -Math.abs(Math.sin(now * 10)) * 3 / z, bl = g.textBaseline, y = hd - tagUp - MARK_GAP / z + bob;
      g.textBaseline = 'bottom';
      g.fillStyle = '#000'; g.font = `700 ${30 / z}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.fillText('!', p.rx + 1.5 / z, y + 1.5 / z);
      g.fillStyle = Math.floor(now * 8) % 2 ? '#ff2020' : '#ff7070'; g.fillText('!', p.rx, y);
      g.font = `700 ${fs}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textBaseline = bl;
    }
    if ((!only || only.rest) && !p.d.pl && p.barUntil && S.loopClock < p.barUntil && p.hp < 0.999 && !(p.flags & PF.DEAD)) {
      // health bar over whoever you're brawling with, just over the head; tough/brute builds get a tag so you can size them
      // up - over the bar, and only for the first seconds of a fight (TAG_S; the owner, 11-22: "I dont think it needs to stay
      // on for long"): a fight that stops for FIGHT_GAP_S and starts again shows it again
      const y = hd - 9 / z, bd = p.d.app ? p.d.app.bd : 1;
      g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(p.rx - 16 / z, y, 32 / z, 5 / z);
      g.fillStyle = p.hp < 0.3 ? '#ff4d5e' : '#7fe07f'; g.fillRect(p.rx - 15 / z, y + 1 / z, 30 / z * p.hp, 3 / z);
      if (!p.tagAt || S.loopClock - (p.tagSeen || 0) > FIGHT_GAP_S) p.tagAt = S.loopClock;
      p.tagSeen = S.loopClock;
      const ta = Math.min(1, (TAG_S - (S.loopClock - p.tagAt)) / 0.5);
      if (bd >= 2 && ta > 0) { g.globalAlpha = ta; g.fillStyle = bd === 3 ? '#ff9a3a' : '#ffd36b'; g.font = `700 ${11 / z}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.fillText(bd === 3 ? 'BRUTE' : 'TOUGH', p.rx, y - 3 / z); g.font = `700 ${fs}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.globalAlpha = 1; }
    }
    if ((!only || only.tags) && p.d.pl && p.d.n && p.id !== S.myPedId) {
      const y = hd - 4 / z;   // (the name's foot just over the head at any zoom - the owner, 11-22: "slightly above the player so it doesn't cover the player's character"; SKULL_HEAD carries the polish pass's taller people)
      const np = p.d.np, nm = np && np.k ? `[${np.k}] ${p.d.n}` : p.d.n;   // (their name color, title plate and crew tag: server cosmetics.js)
      const gu = p.d.gu;   // (a guest: the name a soft grey, the role and title colors a dimmer shade, a faint shadow and no edge; members bright, with a dark edge all round - told apart by lightness and the edge, no word: the owner, 11-16)
      if (gu) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillText(nm, p.rx + 1 / z, y + 1 / z); }
      else { g.lineJoin = 'round'; g.lineWidth = 3 / z; g.strokeStyle = 'rgba(8,10,20,.92)'; g.strokeText(nm, p.rx, y); }
      if (p.d.fo) founderMark(p.rx - g.measureText(nm).width / 2 - 7 / z, y - 4.5 / z, z);   // (the founder's gold crown by his name, for everyone: server net.js fo)
      g.fillStyle = S.me && S.me.crew && S.me.crew.ids.includes(p.id) ? (gu ? '#5fb879' : '#7dffa0') : p.flags & PF.BADGE ? (gu ? '#5c82b8' : '#7ab0ff') : np && np.c ? (gu ? dimHex(np.c) : np.c) : gu ? '#a3a8b0' : '#fff'; g.fillText(nm, p.rx, y);   // (your crew's: green - crews.js)
      if (np && np.t) { const t = np.t.toUpperCase(); g.font = `700 ${9 / z}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(t, p.rx + 1 / z, y - 10 / z); g.fillStyle = gu ? dimHex(np.g ? '#ffcc33' : '#d8dee9') : np.g ? '#ffcc33' : '#d8dee9'; g.fillText(t, p.rx, y - 11 / z); if (np.s) { if (NM) NM.title(g, np, p.rx - g.measureText(t).width / 2, y - 15 / z, z, performance.now() / 1e3); else if (NM === undefined) { NM = null; import('./namemarks.js').then((m) => { NM = m; }); } } g.font = `700 ${fs}px "CLA Pixel", "Barlow Condensed", sans-serif`; }
      if (p.hp < 0.999 && !(p.flags & PF.DEAD)) { g.fillStyle = '#000'; g.fillRect(p.rx - 14 / z, y + 3 / z, 28 / z, 3 / z); g.fillStyle = '#ff4d5e'; g.fillRect(p.rx - 14 / z, y + 3 / z, 28 / z * p.hp, 3 / z); }
    }
  }
  if (only && !only.rest) return;
  const me = S.me;
  if (me && me.rumor) {
    const r = me.rumor;
    if (S.gm) S.gm.studRing(g, r.x, r.y, r.r, r.r, r.t === 4 ? '#ffd36b' : '#c07aff', now, { alpha: 0.6 + 0.15 * Math.sin(now * 3) });   // (a rumor's area: studs round it)
  }
  if (me && me.suspects && me.suspects.length) drawSuspectMarks(g, me.suspects, z, now);
  if (me && me.happen) drawEventArrows(g, me.happen, z, now);
  if (S.waypoint) { // subtle diamond on the spot itself
    const w = S.waypoint, bob = Math.sin(now * 3) * 3;
    g.save(); g.globalAlpha = 0.85; g.fillStyle = '#4fd6ff'; g.strokeStyle = '#000'; g.lineWidth = 2 / z;
    g.beginPath(); g.moveTo(w.x, w.y - 30 + bob); g.lineTo(w.x + 8, w.y - 20 + bob); g.lineTo(w.x, w.y - 10 + bob); g.lineTo(w.x - 8, w.y - 20 + bob); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  if (S.meters) { S.meters.drawGolf(g, z, now); S.meters.drawHoops(g, z); }   // (your golf ball's aim and meter, the hoop's: client/meters.js)
  if (me && me.job) {
    // (above what it marks - j.h, the height of a hoop's backboard - never over it; j.fade: shown a moment, then gone,
    // till the target moves - the owner, 11-23: the arrow over the hoop hid where you were shooting)
    const j = me.job, key = `${Math.round(j.x)},${Math.round(j.y)}`, t = performance.now() / 1000;
    if (S.jobMarkKey !== key) { S.jobMarkKey = key; S.jobMarkAt = t; }
    const a = j.fade ? jobMarkAlpha(t - S.jobMarkAt) : 1;
    if (a > 0) {
      g.save(); g.globalAlpha = a;
      g.fillStyle = '#ffd400'; g.strokeStyle = '#000'; g.lineWidth = 2 / z;
      const bob = Math.sin(now * 4) * 5, y = j.y - (j.h || 0);
      g.beginPath(); g.moveTo(j.x, y - 20 + bob); g.lineTo(j.x - 10, y - 40 + bob); g.lineTo(j.x + 10, y - 40 + bob); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
  }
  void vehs;
}

// where a shot's flash and tracer start: [px along the aim from the shooter, px up] - a pistol held out at arm's length,
// a long gun at the shoulder, a tube on it (client/art2/people.js aimPose, measured: the barrel's end 23-25 px out,
// 22-31 up)
const MUZZLE = { hand: [24, 28], long: [27, 23], tube: [26, 27] };
const LONG_GUN = new Set(['shotgun', 'rifle', 'smg', 'prifle', 'psniper', 'passault', 'pshotgun', 'huntrifle', 'varmint', 'arifle']);
// a fading job marker's strength JOB_MARK[0] s after it showed: full, then gone over JOB_MARK[1] s
const JOB_MARK = [2.5, 1];
function jobMarkAlpha(s) { return s <= JOB_MARK[0] ? 1 : Math.max(0, 1 - (s - JOB_MARK[0]) / JOB_MARK[1]); }

// ---- lighting: every light source of the frame into the light map and the bloom pass -----------
// (render/lighting.js does the compositing). Also returns the light sources the puddles and the rain
// pick up, in world px.
const reflSrc = [], selfLit = [], countryLit = [], NO_REFL = [];
const NOOP = () => {}, NO_LIGHT = { add: NOOP, glow: NOOP, cone: NOOP, beam: NOOP };   // (collectLights lite: art v2 lights the world itself)
// the lights wet ground and the rain catch (reflSrc): pooled records, filled afresh each frame - a night in the rain made
// a few hundred new objects a frame here (11-06: the page's garbage, its collector's pauses)
const REFL_POOL = [];
function refl(x, y, c, a) { const r = REFL_POOL[reflSrc.length] || (REFL_POOL[reflSrc.length] = { x: 0, y: 0, c: null, a: 0 }); r.x = x; r.y = y; r.c = c; r.a = a; reflSrc.push(r); }
// shadow sizes (height, footprint) of the tall country props
// props that lie flat (or draw their own) and cast nothing
const NO_CAST = new Set(['gravel', 'rubble', 'flowerbed', 'mosaic', 'rwlight', 'painted', 'plamp', 'sigpole', 'atmw', 'plane', 'solar', 'subway_l', 'subway_r', 'roof_ac', 'roof_heli', 'roof_tanks', 'roof_sky', 'roof_access']);
const castList = [];
const RW_COL = { w: LIGHT.head, g: LIGHT.green, r: LIGHT.red, b: LIGHT.blue };
const TALL_SHADOW = { lamp: { h: 34, r: 3 }, turbine: { h: 120, r: 7 }, radiotower: { h: 110, r: 9 }, upole: { h: 36, r: 3 }, flare: { h: 50, r: 4 }, dome: { h: 60, r: 60 }, dscreen: { h: 50, r: 70 }, marquee: { h: 30, r: 26 }, pumpjack: { h: 30, r: 40 }, otank: { h: 60, r: 46 } };
// The lights people carry: police on foot carry flashlights after dark; a player's shines whenever it's switched on (d.fl
// in the spawn descriptor - they buy one and switch it on): a soft beam by day, the full cone at night. L: the light
// records (cone, beam, add, glow). Down the sewers and in the cave the underground view calls this with its own records
// (night 1): every carried light that goes through here lights the dark down there too.
// (the kind of light, shared/lights.js: a headlamp's or a flashlight's cone, a lantern's round glow - its reach and colour)
const lightRGB = new Map();
const rgbOf = (LD) => { let c = lightRGB.get(LD); if (!c) { c = LD.col.map((v) => Math.round(v * 255)); lightRGB.set(LD, c); } return c; };
function carriedLights(L, peds, night, haze) {
  for (const p of peds) {
    if ((p.flags & (PF.INVEH | PF.DEAD | PF.DOWN)) || p.swim || p.blink === 3) continue;
    const LD = p.d && p.d.fl ? lightOf(p.d.fl) : null, cop = night > 0.35 && !!(p.flags & PF.BADGE);
    if (!LD && !cop) continue;
    if (LD && LD.beam === 'glow') {   // a lantern held up: warm and round
      const c = rgbOf(LD);
      if (night > 0.05) L.add(p.rx, p.ry - 8, LD.range, c, Math.min(1.1, 0.6 * LD.k) * night);
      L.glow(p.rx, p.ry - 12, 12, c, 0.5 * Math.max(night, 0.2));
      continue;
    }
    const a = p.ra, x = p.rx + Math.cos(a) * 8, y = p.ry - 10 + Math.sin(a) * 8;
    const len = LD ? LD.range : 200, wide = LD ? Math.round(62 * (LD.spread || 0.32) / 0.32) : 62, c = LD ? rgbOf(LD) : LIGHT.white;
    if (night > 0.05) L.cone(x, y, a, len, wide, c, 0.85 * night);
    L.beam(x, y, a, len * 0.7, 40, c, LD ? 0.16 * (1 - night) + 0.06 * haze * night : 0.045 * haze * night);
  }
}
// A map's list (lamps, pois) by 512 px cell, the items' indices - made once per map (a World v3 window: once per swap) -
// and the cells round a view (margin m px)
const GRID_CELL = 512, GRIDS = new WeakMap();
function gridOf(m, key) {
  let per = GRIDS.get(m);
  if (!per) GRIDS.set(m, (per = {}));
  if (per[key]) return per[key];
  const g = (per[key] = new Map()), list = m[key] || [];
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
    const k = Math.floor(o.y / GRID_CELL) * 4096 + Math.floor(o.x / GRID_CELL);
    let a = g.get(k);
    if (!a) g.set(k, (a = []));
    a.push(i);
  }
  return g;
}
function forCells(g, view, m, fn) {
  const gx0 = Math.floor((view.x0 - m) / GRID_CELL), gx1 = Math.floor((view.x1 + m) / GRID_CELL), gy0 = Math.floor((view.y0 - m) / GRID_CELL), gy1 = Math.floor((view.y1 + m) / GRID_CELL);
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) { const a = g.get(gy * 4096 + gx); if (a) for (let j = 0; j < a.length; j++) fn(a[j]); }
}
// lite: art v2 drew the last frame - it lights the world itself (art2/game/host.js _lights) and reads from here only the
// lamps' levels (_lv), the flashes kept on their guns and the lights the rain's streaks catch (reflSrc: the lamps, the
// signals, the vehicles' lamps and sirens): the classic records go to NO_LIGHT and the rest is skipped - the windows,
// the shop doors, the props, the country's lights, the lit signs (the biggest garbage of a night drive in the rain after
// the renderer's, drivebench --alloc: P2)
// (lite: only the country's fires' smoke - its embers are the art's; the camp fire's and the flare stack's light the art's too)
function liteCountry() {
  const [cx0, cx1, cy0, cy1] = S.chunkView, view = S.viewRect, dt = S.liteDt || 0.016;
  for (let cy = Math.max(0, cy0); cy <= cy1 + 2; cy++) for (let cx = Math.max(0, cx0 - 1); cx <= cx1 + 1; cx++) for (const p of S.ground.fires(cx, cy)) {
    if (p.broken || (p.t !== 'campfire' && p.t !== 'flare')) continue;
    if (p.x < view.x0 - 260 || p.x > view.x1 + 260 || p.y < view.y0 - 260 || p.y > view.y1 + 260) continue;
    if (p.t === 'campfire') { if (p.lit && Math.random() < dt * 1.6) S.fx.smoke(p.x + (Math.random() - 0.5) * 4, p.y - 16, false); }
    else if (Math.random() < dt * 2) S.fx.smoke(p.x, countryLightY(p, 0.96) - 14, true);
  }
}
function collectLights(sky, view, vehs, peds, dt, lite = false) {
  selfLit.length = 0; countryLit.length = 0;
  const L = lite ? NO_LIGHT : S.light;
  const night = sky.night, t = S.loopTime;
  const haze = 1 + sky.fog.k * 1.4 + S.rainK * 0.7;
  reflSrc.length = 0;
  { let n = 0; for (const f of S.flashes) if ((f.t -= dt) > 0) S.flashes[n++] = f; S.flashes.length = n; }   // (in place: no new array a frame)
  for (const f of S.flashes) if (f.id) { const e = S.ents.get(f.id); if (e && e.rx !== undefined) { f.x = e.rx + Math.cos(f.a) * f.off; f.y = e.ry + Math.sin(f.a) * f.off; } }   // (on the gun as it moves)
    else if (f.win) { const c = S.ents.get(f.win.car); if (c && c.rx !== undefined) { const m = windowMuzzle(c.rx, c.ry, c.ra, f.win.def.L, f.win.def.W, f.a, f.win.back); f.x = m.x; f.y = m.y; } }   // (on the car's window)
  const inV = (x, y, m) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
  // street lamps: they come on one by one at dusk, a few flicker or are out (render/atmos.js) - only those round the view,
  // through a grid (a World v3 window holds thousands: every one of them looked at every frame was a phone's 11-06 night
  // drive); by day they're all out, once (_lv: the renderers' lamp levels - art2/game/host.js too)
  const lamps = S.map.lamps;
  if (night <= 0.05) { if (S.lampsOn !== false) { S.lampsOn = false; for (const l of lamps) if (l) l._lv = 0; } }
  else S.lampsOn = true;
  if (night > 0.05) forCells(gridOf(S.map, 'lamps'), view, 400, (i) => {
    const l = lamps[i];
    if (!l) return;   // (World v3's window: a lamp it doesn't hold)
    if (l.broken) { l._lv = 0; return; }
    if (!inV(l.x, l.y, 220)) return;
    const lv = lampLevel(i, t, night, l);
    l._lv = lv;
    if (lv <= 0) return;
    const h = lampHead(l);
    L.add(h.x, h.y, 190, LIGHT.sodium, 1.05 * lv);
    L.glow(h.x, h.y, 22, LIGHT.warm, 0.6 * lv);                 // the bulb
    L.glow(h.x, h.y, 130, LIGHT.sodium, 0.1 * lv * haze);       // light hanging in the air round it
    refl(h.x, h.y, LIGHT.sodium, 0.9 * lv);
  });
  if (night > 0.05 && !lite) {
    // lit windows and shop fronts throw light out onto the pavement
    for (const it of S.buildings.inView(view)) {
      const b = it.b;
      if (b.kind === 'motorpool' || (S.roofFade && (S.roofFade[b.id] || 0) > 0.3)) continue;
      if (hashA(b.id, 5) > (it.flat ? 0.9 : 0.72)) continue; // some are dark
      const k = night * (0.35 + 0.35 * hashA(b.id, 6));
      for (let x = it.x0 + 48; x < it.x1 - 16; x += 110) {
        L.add(x, it.y1 + 18, 85, LIGHT.window, k);
        L.glow(x, it.y1 + 6, 42, LIGHT.window, 0.05 * k * haze);
      }
    }
    // shop doors, ATMs and screens (round the view: the grid)
    const pois = S.map.pois;
    forCells(gridOf(S.map, 'pois'), view, 120, (i) => {
      const p = pois[i];
      if (!p || !inV(p.x, p.y, 120)) return;
      if (p.kind === 'atm') { L.add(p.x, p.y - 24, 60, LIGHT.cyan, 0.6 * night); L.glow(p.x, p.y - 26, 10, LIGHT.cyan, 0.55 * night); return; }
      if (p.kind === 'home' || p.kind === 'evidence' || p.kind === 'reception' || p.kind === 'race') return;   // (a race's start: out on the track or the water)
      L.add(p.x, p.y - 8, 120, LIGHT.warm, 0.55 * night);
      refl(p.x, p.y, LIGHT.warm, 0.4 * night);
    });
    const [cx0, cx1, cy0, cy1] = S.chunkView;
    for (let cy = Math.max(0, cy0); cy <= cy1; cy++) for (let cx = Math.max(0, cx0); cx <= cx1; cx++) {
      for (const p of S.ground.lowProps.get(cy * 1000 + cx) || []) {
        if (p.broken) continue;
        if (p.t === 'busstop') { L.add(p.x + 28, p.y, 70, LIGHT.white, 0.5 * night); L.glow(p.x + 28, p.y - 6, 18, LIGHT.warm, 0.25 * night); continue; }
        if (p.t === 'rwlight') { const c = RW_COL[p.c] || LIGHT.white; L.add(p.x, p.y, 34, c, 0.7 * night); L.glow(p.x, p.y, 7, c, 0.9 * night); L.glow(p.x, p.y, 20, c, 0.12 * night * haze); continue; }
        if (!p.t.startsWith('vend')) continue;
        const c = p.t === 'vend_cola' ? LIGHT.red : LIGHT.white;
        L.add(p.x, p.y, 55, c, 0.55 * night); L.glow(p.x, p.y - 6, 14, c, 0.4 * night);
      }
    }
  }
  // out in the country: camp fires and the flare stack burn day and night; beacons, the drive-in's
  // screen and marquee and the observatory light up after dark
  if (lite) liteCountry();
  else {
    const [cx0, cx1, cy0, cy1] = S.chunkView;
    for (let cy = Math.max(0, cy0); cy <= cy1 + 2; cy++) for (let cx = Math.max(0, cx0 - 1); cx <= cx1 + 1; cx++) for (const p of S.ground.overhead(cx, cy)) {
      if (p.broken || !COUNTRY_TALL[p.t] || p.t === 'upole' || p.t === 'pumpjack' || p.t === 'otank') continue;
      if (!inV(p.x, p.y, 260)) continue;
      const fl = 0.8 + 0.2 * Math.sin(S.loopClock * 17 + p.x) * Math.sin(S.loopClock * 7.3 + p.y);
      if (p.t === 'campfire') {
        if (!p.lit) continue;
        L.add(p.x, p.y - 8, 170, LIGHT.fire, (0.35 + 0.8 * night) * fl);
        L.glow(p.x, p.y - 10, 26, LIGHT.fire, (0.15 + 0.4 * night) * fl);
        refl(p.x, p.y - 8, LIGHT.fire, 0.7 * night);
        if (Math.random() < dt * 1.6) S.fx.smoke(p.x + (Math.random() - 0.5) * 4, p.y - 16, false);
        if (night > 0.05) countryLit.push(p);
      } else if (p.t === 'flare') {
        const fy = countryLightY(p, 0.96);
        L.add(p.x, fy + 10, 280, LIGHT.fire, (0.4 + 0.9 * night) * fl);
        L.glow(p.x, fy, 46, LIGHT.fire, (0.2 + 0.4 * night) * fl);
        if (Math.random() < dt * 2) S.fx.smoke(p.x, fy - 14, true);
        if (night > 0.05) countryLit.push(p);
      } else if (night > 0.05) {
        countryLit.push(p);
        if (p.t === 'dscreen') { const sy = countryLightY(p, 0.65); L.add(p.x, sy + 120, 340, LIGHT.white, 0.75 * night); L.glow(p.x, sy, 160, LIGHT.white, 0.06 * night * haze); refl(p.x, sy + 120, LIGHT.white, 0.6 * night); }
        else if (p.t === 'marquee') { L.add(p.x, p.y - 50, 110, LIGHT.warm, 0.8 * night); L.glow(p.x, p.y - 56, 40, LIGHT.amber, 0.12 * night * haze); }
        else if (p.t === 'dome') { L.add(p.x, p.y - 30, 160, LIGHT.window, 0.5 * night); }
        else if (p.t === 'radiotower' || p.t === 'turbine') L.glow(p.x, countryLightY(p, 0.95), 30, LIGHT.red, 0.12 * night * haze);
      }
    }
  }
  // billboards (lit from above) and bus shelters are tall props: they live in the overhead lists
  if (night > 0.05 && !lite) {
    const [cx0, cx1, cy0, cy1] = S.chunkView;
    for (let cy = Math.max(0, cy0); cy <= cy1 + 1; cy++) for (let cx = Math.max(0, cx0); cx <= cx1; cx++) for (const p of S.ground.overhead(cx, cy)) {
      if (p.broken) continue;
      if (p.t === 'billboard' || p.t === 'busstop') selfLit.push(p);
      if (p.t === 'billboard') { const y = p.y - 26; L.add(p.x, y, 110, LIGHT.white, 0.8 * night); L.glow(p.x, y - 6, 60, LIGHT.white, 0.08 * night * haze); refl(p.x, y, LIGHT.white, 0.6 * night); }
      else if (p.t === 'busstop') { L.add(p.x + 26, p.y - 4, 75, LIGHT.white, 0.6 * night); L.glow(p.x + 26, p.y - 10, 16, LIGHT.warm, 0.3 * night); }
      else if (p.t === 'phonebox') { L.add(p.x, p.y, 45, LIGHT.warm, 0.5 * night); }
    }
  }
  // traffic signals (last frame's heads: signalsTick runs later in the frame)
  for (const h of S.sigHeads || []) {
    const c = h.rgb || (h.rgb = hexRgb(h.c));
    if (night > 0.05) { L.add(h.x, h.y, 56, c, 0.75 * night); refl(h.x, h.y, c, 0.8 * night); }
    L.glow(h.x, h.y, 9, c, 0.25 + 0.6 * night);
    L.glow(h.x, h.y, 34, c, (0.04 + 0.1 * night) * haze);
  }
  // vehicles: headlight beams, tail lights, sirens, fires
  for (const v of vehs) {
    const def = VEHICLE_BY_INDEX[v.d.m];
    if (!def) continue;
    if (def.kind === 'air' && v._spot && ((v.parent >>> 24) & 128)) L.add(v._spot.x, v._spot.y, 170, LIGHT.white, 1);   // (the police unit's searchlight: render/aircraft.js spotOf)
    const lift = v.rz ? liftOf(v.rz) : 0, vy = v.ry - lift;
    const c = Math.cos(v.ra), sn = Math.sin(v.ra), hl = def.L / 2, hw = def.W / 2;
    if (v.flags & VF.LIGHTS) {
      const fx = v.rx + c * hl, fy = vy + sn * hl;
      L.cone(fx, fy, v.ra, 340, 100, LIGHT.head, 1);
      L.add(v.rx, vy, def.L * 0.9, LIGHT.head, 0.22);
      L.beam(fx, fy, v.ra, 260, 64, LIGHT.head, 0.07 * haze);
      for (let sd = -1; sd <= 1; sd += 2) {
        const px = fx - sn * hw * 0.62 * sd, py = fy + c * hw * 0.62 * sd;
        L.glow(px, py, 9, LIGHT.white, 0.85);
        const tx = v.rx - c * hl - sn * hw * 0.62 * sd, ty = vy - sn * hl + c * hw * 0.62 * sd;
        const br = v.flags & VF.BRAKE;
        L.add(tx, ty, br ? 60 : 36, LIGHT.red, br ? 0.85 : 0.45);
        L.glow(tx, ty, br ? 12 : 7, LIGHT.red, br ? 0.9 : 0.55);
      }
      refl(fx, fy, LIGHT.head, 0.9);
    } else if (v.flags & VF.BRAKE) {
      for (let sd = -1; sd <= 1; sd += 2) { const tx = v.rx - c * hl - sn * hw * 0.62 * sd, ty = vy - sn * hl + c * hw * 0.62 * sd; L.glow(tx, ty, 8, LIGHT.red, 0.5); }
    }
    if (v.flags & (VF.SIREN | VF.BEACON)) {
      const ph = Math.floor(S.loopClock * 6) % 2, col = ph ? LIGHT.red : LIGHT.blue;
      L.add(v.rx, vy, 260, col, 0.9);
      L.glow(v.rx, vy, 70, col, 0.35 + 0.15 * night);
      refl(v.rx, vy, col, 0.9);
    }
    if (v.flags & VF.BURN) {
      const f = 0.75 + 0.25 * Math.sin(S.loopClock * 23 + v.id);
      L.add(v.rx, vy, 200, LIGHT.fire, 1.1 * f);
      L.glow(v.rx, vy, 70, LIGHT.fire, 0.3 * f);
    }
  }
  if (lite) return reflSrc;
  // trains: lit carriages, the locomotive's headlight down the line
  for (const c of S.trainCars || []) {
    if (!(c.flags & 8)) continue;
    const def = TRAIN_CARS[c.d.c];
    L.add(c.rx, c.ry, def.L * 0.75, LIGHT.window, 0.6);
    if (c.d.c === 0) { const x = c.rx + Math.cos(c.ra) * def.L / 2, y = c.ry + Math.sin(c.ra) * def.L / 2; L.cone(x, y, c.ra, 460, 100, LIGHT.head, 1); L.beam(x, y, c.ra, 380, 70, LIGHT.head, 0.08 * haze); }
  }
  carriedLights(L, peds, night, haze);
  // the plasma blade gives off its own light in the hand (blue, or the colour its owner picked)
  for (const p of peds) {
    if (p.extra !== PLASMA_I || (p.flags & (PF.INVEH | PF.DEAD)) || p.blink === 3) continue;
    const x = p.rx + Math.cos(p.ra) * 10, y = p.ry - 12 + Math.sin(p.ra) * 10, bc = (p.d && p.d.bc) | 0;
    L.add(x, y, 90, bc ? BLADE_FX[bc].light : LIGHT.blue, 0.3 + 0.6 * night);
    L.glow(x, y, 20, bc ? BLADE_FX[bc].core : LIGHT.cyan, 0.25 + 0.3 * night);
  }
  if (night > 0.35) {
    const sp = selfPos();
    L.add(sp.x, sp.y - (sp.z ? liftOf(sp.z) : 0), 100, LIGHT.moon, 0.22 * night); // enough to see yourself by
  }
  // gunfire and explosions light everything round them
  for (const f of S.flashes) {
    if (f.kind === 'boom') {
      const e = Math.min(1.6, f.t * 3.2) * (0.8 + 0.2 * Math.sin(S.loopClock * 40));
      L.add(f.x, f.y, f.r * 1.3, LIGHT.fire, e);
      L.glow(f.x, f.y, f.r * 0.55, LIGHT.fire, 0.45 * Math.min(1, e));
      L.glow(f.x, f.y, f.r * 0.22, LIGHT.flash, 0.7 * Math.min(1, e));
    } else if (f.kind === 'plasma') {   // (a flash of blue light: the hooded stranger gone)
      const e = Math.min(1.5, f.t * 5);
      L.add(f.x, f.y, f.r, LIGHT.blue, e);
      L.glow(f.x, f.y, f.r * 0.25, LIGHT.cyan, 0.7 * Math.min(1, e));
    } else {
      const e = Math.min(1.4, f.t * 22);
      L.add(f.x, f.y, f.r || 150, LIGHT.flash, e);
      if (f.a !== undefined) L.beam(f.x, f.y, f.a, 64, 20, LIGHT.flash, 0.9 * Math.min(1, e));
      L.glow(f.x, f.y, 26, LIGHT.flash, 0.8 * Math.min(1, e));
    }
  }
  // anything burning lights its surroundings
  let fires = 0;
  for (const o of S.fx.p) {
    if (!o.on || o.type !== 3 || fires > 26) continue;
    if (!inV(o.x, o.y, 60)) continue;
    fires++;
    L.add(o.x, o.y, 70, LIGHT.fire, 0.35);
  }
  return reflSrc;
}
const hexRgb = (h) => { const n = parseInt(h.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hashA = (a, b) => hashAt(a, b);

// ---- night: lit windows, neon and lobby light from the per-lot emissive layer ------------------
// The lit windows / neon of every lot after dark. Drawn into its own layer first, with the people
// and cars standing in front of it cut out, so the glow lights the street but doesn't wash over
// someone walking past a shopfront.
let glowCv = null, gg2 = null;
function drawNightGlow(dark, peds, vehs) {
  if (!S.worldTf || !S.viewRect) return;
  // (at half resolution: it's light, not detail, and it's bloomed anyway)
  const cw = Math.ceil(g.canvas.width / 2), ch = Math.ceil(g.canvas.height / 2);
  if (!glowCv || glowCv.width !== cw || glowCv.height !== ch) { glowCv = document.createElement('canvas'); glowCv.width = cw; glowCv.height = ch; gg2 = glowCv.getContext('2d'); }
  gg2.setTransform(1, 0, 0, 1, 0, 0);
  gg2.clearRect(0, 0, cw, ch);
  const wt = S.worldTf;
  gg2.setTransform(wt[0] / 2, 0, 0, wt[3] / 2, wt[4] / 2, wt[5] / 2);
  gg2.globalCompositeOperation = 'source-over';
  gg2.imageSmoothingEnabled = true;
  let any = false;
  const t = S.loopTime;
  for (const it of S.buildings.inView(S.viewRect)) {
    if (S.roofFade && (S.roofFade[it.b.id] || 0) > 0.3) continue; // (not over a building you're inside)
    // neon in the rough parts of town misbehaves now and then (render/atmos.js)
    const tier = it.d && it.d.tier;
    gg2.globalAlpha = neonLevel(it.b.id, t, tier === 'low' || tier === 'rough');
    S.buildings.drawGlow(gg2, it); any = true;
  }
  gg2.globalAlpha = 1;
  if (!any) return;
  gg2.globalCompositeOperation = 'destination-out';
  gg2.fillStyle = '#000';
  for (const p of peds || []) {
    if (p.flags & PF.INVEH) continue;
    gg2.beginPath(); gg2.ellipse(p.rx, p.ry - 18, 11, 26, 0, 0, 6.28); gg2.fill(); // an upright figure
  }
  for (const v of vehs || []) {
    const def = v.d ? VEHICLE_BY_INDEX[v.d.m] : null;
    if (!def) continue;
    gg2.save(); gg2.translate(v.rx, v.ry); gg2.rotate(v.ra); gg2.fillRect(-def.L / 2, -def.W / 2, def.L, def.W); gg2.restore();
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(1, dark * 0.8);
  g.imageSmoothingEnabled = true;
  g.drawImage(glowCv, 0, 0, g.canvas.width, g.canvas.height);
  g.restore();
  // ...and the neon blooms into the air round it
  S.light.bloom(g, glowCv, Math.min(1, dark));
}

// ---- rain: broken light streaks reflected in wet asphalt (head/tail lights, lamps, shopfronts) ------
function reflect(x, y, len, w, rgb, a) {
  for (let k = 0, n = Math.max(3, len / 5 | 0); k < n; k++) {
    const t = k / n, j = Math.sin(x * 0.7 + y * 1.3 + k * 2.1 + S.loopClock * 9) * 0.5 + 0.5;
    const ww = w * (1 - t * 0.7) * (0.55 + 0.45 * j);
    g.fillStyle = `rgba(${rgb},${(a * (1 - t) * (0.6 + 0.4 * j)).toFixed(3)})`;
    g.fillRect(x - ww / 2 + (j - 0.5) * 3, y + k * 5, ww, 3);
  }
}
function drawWetReflections(view, vehs, dark, now, dt) {
  const k = 0.35 + 0.65 * dark;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const v of vehs) {
    const def = VEHICLE_BY_INDEX[v.d.m];
    if (!def || def.kind === 'boat') continue;
    const c = Math.cos(v.ra), sn = Math.sin(v.ra), L = def.L / 2 - 3, Wd = def.W / 2 - 6;
    const lit = v.flags & VF.LIGHTS, brake = v.flags & VF.BRAKE;
    for (const side of [-1, 1]) {
      const hx = v.rx + c * L - sn * Wd * side, hy = v.ry + sn * L + c * Wd * side;
      const tx = v.rx - c * L - sn * Wd * side, ty = v.ry - sn * L + c * Wd * side;
      if (lit) reflect(hx, hy + 4, 70, 9, '255,226,150', 0.42 * k);
      reflect(tx, ty + 4, brake ? 60 : 38, 7, '255,40,40', (brake ? 0.55 : 0.3) * k);
    }
    if (v.flags & (VF.SIREN | VF.BEACON)) reflect(v.rx, v.ry + 8, 60, 14, Math.floor(S.loopClock * 6) % 2 ? '255,40,40' : '60,110,255', 0.45 * k);
  }
  if (dark > 0.05) {
    for (const l of S.map.lamps) if (l && !l.broken && (l._lv || 0) > 0.05 && l.x > view.x0 && l.x < view.x1 && l.y > view.y0 - 40 && l.y < view.y1) { const h = lampHead(l); reflect(h.x, h.y + 10, 60, 11, '255,200,110', 0.4 * dark * l._lv); }
    for (const h of S.sigHeads || []) if (h.rgb) reflect(h.x, h.y + 8, 46, 7, h.rgb.join(','), 0.45 * dark);
    for (const p of S.map.pois) if (p && p.x > view.x0 && p.x < view.x1 && p.y > view.y0 - 40 && p.y < view.y1) reflect(p.x, p.y + 6, 50, 26, '255,190,100', 0.22 * dark);
  }
  g.restore();
  void now; void dt;
}
// wet roads: moving cars throw spray off their back wheels
function tyreSpray(vehs, dt) {
  for (const v of vehs) {
    const def = VEHICLE_BY_INDEX[v.d.m];
    if (!def || def.kind === 'boat') continue;
    const c = Math.cos(v.ra), sn = Math.sin(v.ra), L = def.L / 2 - 3, Wd = def.W / 2 - 6;
    const sp = v._lx !== undefined ? Math.hypot(v.rx - v._lx, v.ry - v._ly) / Math.max(dt, 1e-3) : 0;
    v._lx = v.rx; v._ly = v.ry;
    if (sp > 140 && Math.random() < 0.7) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const tx = v.rx - c * L - sn * Wd * side, ty = v.ry - sn * L + c * Wd * side;
      S.fx.spawn(5, tx, ty, -c * sp * 0.25 + (Math.random() - 0.5) * 40, -sn * sp * 0.25 + (Math.random() - 0.5) * 40, 0.35, 2, '#cfe6ff', 0, 30);
    }
  }
}

// ---- umbrellas (pixel-art canopy, cached per colour) -------------------------------------------
const UMBRELLA_COLORS = ['#2f5fc8', '#c8262b', '#2b2b33', '#2f9a5a', '#e8b923', '#7a3ac8'];
const umbrellaCache = [];
function umbrellaSprite(i) {
  if (umbrellaCache[i]) return umbrellaCache[i];
  const N = 20, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const u = cv.getContext('2d');
  const base = UMBRELLA_COLORS[i];
  const n = parseInt(base.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255];
  const tone = (f) => `rgb(${rgb.map((q) => Math.max(0, Math.min(255, Math.round(f > 0 ? q + (255 - q) * f : q * (1 + f))))).join(',')})`;
  const cx = 9.5, cy = 9.5, R = 8.6;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
    // octagonal canopy edge
    const ang = Math.atan2(dy, dx), oct = R * Math.cos(Math.PI / 8) / Math.cos(((ang % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4) - Math.PI / 8);
    if (d > oct + 0.4) continue;
    const panel = Math.floor(((ang + Math.PI) / (Math.PI / 4)) + 0.5) % 2;
    const light = -(dx * 0.6 + dy * 0.8) / R;
    let f = panel ? -0.12 : 0.06;
    f += light * 0.3;
    if (d > oct - 1.1) f = -0.55; // rim
    u.fillStyle = tone(f); u.fillRect(x, y, 1, 1);
  }
  // ribs + tip
  u.fillStyle = tone(-0.45);
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + Math.PI / 8; for (let r = 2; r < R - 1; r++) u.fillRect(Math.round(cx + Math.cos(a) * r - 0.5), Math.round(cy + Math.sin(a) * r - 0.5), 1, 1); }
  u.fillStyle = '#ddd'; u.fillRect(9, 9, 2, 2);
  u.fillStyle = 'rgba(255,255,255,.35)'; u.fillRect(5, 5, 3, 1); u.fillRect(5, 6, 1, 2);
  umbrellaCache[i] = cv;
  return cv;
}

// inside: the walk-in you're in (F.insideB) - no rain over its room (the owner, 11-29: "it would be good to not have rain
// showing inside the building when you're inside"): the room's floor and the back wall standing up from it, cut out
function drawRain(dt, sky, inside = null) {
  // the lights the streaks catch, in screen px
  const ls = [];
  for (const r of reflSrc) {
    if (ls.length >= 28) break;
    const s2 = worldToScreen(r);
    if (s2.x < -150 || s2.y < -150 || s2.x > W + 150 || s2.y > H + 150) continue;
    ls.push({ x: s2.x, y: s2.y, r: 150 * S.cam.zoom, c: r.c, a: r.a });
  }
  // (the new renderer splashes the drops on the world itself - rings on water, splashes on the ground and on car
  // roofs - so the screen-space bursts, which travelled with the camera, are only drawn for the classic renderer)
  const B = inside && inside.walkIn && inside.tw ? inside : null;   // (its footprint, walls and all; two tiles up for the back wall)
  const a = B && worldToScreen({ x: B.tx * TILE, y: (B.ty - 2) * TILE }), b = B && worldToScreen({ x: (B.tx + B.tw) * TILE, y: (B.ty + B.th) * TILE });
  if (a) { g.save(); g.beginPath(); g.rect(-10, -10, W + 20, H + 20); g.rect(a.x, a.y, b.x - a.x, b.y - a.y); g.clip('evenodd'); }
  S.wx.drawRain(g, W, H, dt, ls, sky, gfx.weather ? gfxQuality() : 0, 0.1 + 0.5 * wind.strength * -wind.dx, !(S.art2 && S.art2.ready));
  if (a) g.restore();
}

// ---------------------------------------------------------------------------
// The new renderer needs none of the classic art, so the game starts straight away; the classic
// renderer waits for its art first.
// (the bake workers are made now, so their code loads while the city is built: art2/game/pool.js warmPool)
if (ART2_WANTED && worldCv) import('./art2/game/pool.js').then((P) => P.warmPool({ lowMem: LOW_MEM, artPx: /[?&]artpx=1\b/.test(location.search) ? 1 : 2 })).catch(() => {});
if (ART2_WANTED) { connect(); if (!CAP) requestAnimationFrame(frame); }
else ensureV1Art().finally(() => { connect(); if (!CAP) requestAnimationFrame(frame); });

// expose for automated playtests / debugging in the console
window.CLA = { S, send, WEAPONS, load: LOAD, setAccountUi, hub: openHub, unhub: closeHub, spectate: (on = true) => (on ? enterSpectate() : exitSpectate()), smash: (i, a = 0) => setPropBroken(i, a, true), wind: (v) => { wind.force = v === undefined || v === null ? null : v; return wind.name; } };
