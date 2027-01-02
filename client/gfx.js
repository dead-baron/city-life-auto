// Graphics settings: what this device is, the preset that suits it, and every switch a player can
// fine-tune. One place decides; the renderer asks gfx.<option>.
//
// Presets
//   low     - flat ground art, basic lighting, no live vegetation (old phones, consoles in trouble)
//   medium  - lighting + bloom, baked procedural vegetation that doesn't move, light shadows
//   high    - live vegetation (sways in the wind, flattens under feet and wheels), golden-hour
//             glow through leaves and grass, every shadow, puddle reflections
//   ultra   - high, denser vegetation and sharper rendering (fast desktops)
// Changing any single option makes the preset "custom".
import { settings, saveSettings } from './input.js';
import { IS_CONSOLE, IS_XBOX, DEVICE_FORCED, CONSOLE_WHY } from './platform.js';

export const PRESETS = {
  low: { lighting: 0, flora: 'static', floraDensity: 0.5, wind: false, trample: false, sss: false, shadows: 1, reflections: false, weather: 0, particles: 0, resolution: 1, tiltShift: false },
  medium: { lighting: 1, flora: 'static', floraDensity: 0.75, wind: true, trample: false, sss: false, shadows: 2, reflections: true, weather: 1, particles: 1, resolution: 1, tiltShift: false },
  high: { lighting: 2, flora: 'live', floraDensity: 1, wind: true, trample: true, sss: true, shadows: 2, reflections: true, weather: 1, particles: 1, resolution: 1.5, tiltShift: false },
  ultra: { lighting: 2, flora: 'live', floraDensity: 1.5, wind: true, trample: true, sss: true, shadows: 2, reflections: true, weather: 1, particles: 1, resolution: 2, tiltShift: false },
};
export const PRESET_NAMES = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', custom: 'Custom' };

// The options as the settings menu shows them: [key, label, choices [value, label] or 'bool']
export const OPTIONS = [
  ['lighting', 'Lighting', [[0, 'Basic'], [1, 'Lights + bloom'], [2, 'Full (god rays, sun wash)']]],
  ['flora', 'Vegetation', [['off', 'Flat (fastest)'], ['static', 'Detailed, still'], ['live', 'Live (sways, reacts to you)']]],
  ['floraDensity', 'Vegetation density', [[0.5, 'Sparse'], [0.75, 'Medium'], [1, 'Full'], [1.5, 'Lush']]],
  ['wind', 'Wind sway', 'bool'],
  ['trample', 'Trampled grass and crops', 'bool'],
  ['sss', 'Golden-hour glow through leaves', 'bool'],
  ['shadows', 'Shadows', [[0, 'Off'], [1, 'Buildings only'], [2, 'Everything']]],
  ['reflections', 'Puddle reflections', 'bool'],
  ['weather', 'Rain and fog detail', [[0, 'Low'], [1, 'Full']]],
  ['particles', 'Particles (smoke, debris)', [[0, 'Fewer'], [1, 'Full']]],
  ['resolution', 'Render sharpness', [[0.75, 'Soft (fastest)'], [1, 'Standard'], [1.5, 'Sharp'], [2, 'Native (slowest)']]],
  ['tiltShift', 'Tilt-shift blur', 'bool'],
];

// ---- device detection ------------------------------------------------------------------------------
function gpuName() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); // give the context straight back
    c.width = c.height = 0;
    return String(name || '');
  } catch { return ''; }
}

// { kind: 'console'|'phone'|'tablet'|'laptop'|'desktop', label, gpu, recommended: preset, why }
export function detectDevice() {
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width || innerWidth, screen.height || innerHeight);
  const mem = navigator.deviceMemory || 0;          // GB, Chrome/Edge only (capped at 8)
  const cores = navigator.hardwareConcurrency || 0;
  const gpu = gpuName();
  const g = gpu.toLowerCase();
  let kind;
  const pc = DEVICE_FORCED === 'pc', mobile = DEVICE_FORCED === 'mobile';
  if (IS_CONSOLE) kind = 'console';
  else if (!pc && (/iPhone|Android.+Mobile|Mobile Safari/i.test(ua) || (coarse && small < 520) || (mobile && small < 520))) kind = 'phone';
  else if (!pc && (/iPad|Android|Tablet/i.test(ua) || (touch && coarse) || mobile)) kind = 'tablet';
  else if (/intel|iris|uhd|hd graphics|mali|adreno|powervr|apple m1|apple gpu/i.test(g) || (cores && cores <= 4)) kind = 'laptop';
  else kind = 'desktop';
  const software = /swiftshader|llvmpipe|software|basic render/i.test(g);
  const bigGpu = /nvidia|geforce|rtx|gtx|radeon|amd|apple m[2-9]|apple m1 (pro|max|ultra)/i.test(g);
  let rec;
  if (software) rec = 'low';
  else if (kind === 'console') rec = 'medium';
  else if (kind === 'phone') rec = mem && mem <= 3 ? 'low' : 'medium';
  else if (kind === 'tablet') rec = mem && mem <= 3 ? 'low' : 'medium';
  else if (kind === 'laptop') rec = bigGpu ? 'high' : mem && mem <= 4 ? 'medium' : 'high';
  else rec = bigGpu && (!mem || mem >= 8) && cores >= 8 ? 'ultra' : 'high';
  const label = { console: IS_XBOX ? 'an Xbox' : 'a games console', phone: 'a phone', tablet: 'a tablet', laptop: 'a laptop / integrated graphics', desktop: 'a desktop computer' }[kind];
  const why = [label, gpu && !software ? gpu.replace(/ANGLE \(|\)$|Direct3D11 vs_5_0 ps_5_0, D3D11|, OpenGL.*$/g, '').trim() : software ? 'no graphics acceleration' : '', mem ? `${mem} GB memory` : '', cores ? `${cores} cores` : ''].filter(Boolean);
  return { kind, label, gpu, recommended: rec, why, consoleWhy: CONSOLE_WHY, forced: DEVICE_FORCED };
}

// ---- the live settings -----------------------------------------------------------------------------
let device = null;
export const gfx = { preset: 'high', ...PRESETS.high };

export function getDevice() { return device || (device = detectDevice()); }

// Has this player chosen (or accepted) graphics settings yet?
export function gfxChosen() { return !!settings.gfxPreset; }

export function applyPreset(name, save = true) {
  Object.assign(gfx, PRESETS[name] || PRESETS.medium, { preset: name });
  if (save) { settings.gfxPreset = name; settings.gfxOpts = null; syncLegacy(); saveSettings(); }
}
export function setOption(key, value) {
  gfx[key] = value; gfx.preset = 'custom';
  settings.gfxPreset = 'custom';
  settings.gfxOpts = Object.fromEntries(OPTIONS.map(([k]) => [k, gfx[k]]));
  syncLegacy(); saveSettings();
}
// keep the older single "gfx" quality number (and the tilt switch) in step for older code paths
function syncLegacy() { settings.gfx = gfx.lighting; settings.tiltShift = gfx.tiltShift; }

// Load from saved settings, or the device's recommendation (not saved until the player confirms).
export function initGfx() {
  const d = getDevice();
  if (settings.gfxPreset === 'custom' && settings.gfxOpts) Object.assign(gfx, PRESETS[d.recommended], settings.gfxOpts, { preset: 'custom' });
  else if (settings.gfxPreset && PRESETS[settings.gfxPreset]) applyPreset(settings.gfxPreset, false);
  else if (settings.gfx !== undefined) {
    // a player from before presets: carry their old choice over
    applyPreset(['low', 'medium', 'high'][settings.gfx] || d.recommended, false);
    if (settings.tiltShift === true) gfx.tiltShift = true;
  } else applyPreset(d.recommended, false);
  return gfx;
}
// ---- world renderer --------------------------------------------------------------------------------
// The world is drawn by the art v2 renderer (WebGL2, client/art2/game). Nothing falls back to the classic
// renderer any more (the user's call: no old art anywhere); only ?art=1 in the address still asks for it, for
// troubleshooting. (The old per-tab "fall back" flag is cleared: tabs that set it this morning stay new.)
export function worldArtWanted() {
  try { sessionStorage.removeItem('cla.art2off'); } catch { /* storage blocked */ }
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('art') : null;
  return q !== '1';
}

// The canvases' pixels per CSS px (main.js onResize): the setting's sharpness (consoles at most 1), never more than the
// screen has, nor past ~2.5 megapixels (a 4K TV says 2; phones say 3.5). A Pixel 7 Pro upright (412 x 892 CSS px, 3.5):
// Medium 1 (412 x 892), High 1.5, Ultra 2 - the 2.5 MP cap would be 2.6. The world's scene is lit at its own size (one
// texel a world px, engine.js) whatever this is: it only sets how finely the lit frame is put on the screen.
export function renderDpr(devDpr, cssW, cssH, res, consoleCap = false) {
  const cap = consoleCap ? Math.min(1, res) : res;
  return Math.max(0.5, Math.min(cap, devDpr || 1, Math.sqrt(2.5e6 / Math.max(1, cssW * cssH))));
}

// Frames a second on a phone or tablet (the owner's Pixel 7 Pro, 12-04: its 120 Hz screen had the game drawing 120 a
// second - twice the work of 60 for the page and the GPU, the phone hot and throttling within a minute, the frames uneven
// whenever it fell behind): 60 at most there; the screen's own rate elsewhere. ?fps=N sets it anywhere (0: the screen's
// rate). frameDue: a frame's time has come - a 120 Hz screen's frames come every 8.3 ms, so 60 a second is every other one
// (a frame a little early still counts).
export const FPS_PHONE = 60;
export const fpsCap = (kind, qs = '') => { const m = /[?&]fps=(\d+)/.exec(qs); return m ? +m[1] : kind === 'phone' || kind === 'tablet' ? FPS_PHONE : 0; };
export const frameDue = (cap, now, last) => !cap || now - last >= 1000 / cap - 4;

// The lights at half size from the start (art2/game/lightgame.js halfX; engine.js halfLight): on a phone or a tablet. The
// world is lit at a texel a world pixel whatever the screen: a phone, zoomed out to see as much of the world as a
// computer does, lights 0.7 to 1.6 million texels a frame for a picture of 0.37 million pixels (the owner's Pixel 7 Pro,
// 12-04). At half size the lamps and the sun's shadows are worked out once an art pixel - a quarter of that work; each
// texel is still shaded on its own, so the lighting pass is a fifth less at best (a software chip, 12-05: 72 -> 56 ms),
// and the picture the same to the eye (test/halflight-gl.test.js). ?lights=full / ?lights=half anywhere, to compare.
export const lightHalf = (kind, qs = '') => { const m = /[?&]lights=(full|half)\b/.exec(qs); return m ? m[1] === 'half' : kind === 'phone' || kind === 'tablet'; };

// The frame governor's step (main.js govern, every 2 s in play; Settings' "smooth first" off: none). G: its state
// ({ scale, base, slow, fast, need, tried, rest, steps, fails, light, lightNo, upAt }); m: what the page measured -
// p75 (the time between the frames drawn in the last 2 s, the 75th percentile, ms), work (the page's own work in a frame
// over the same frames, ms), loading (art on screen still coming in, or the world's window just moved), canLight (the
// renderer can light at half size and doesn't yet), after ({ p75, n } of the frames since the last step, 0.4 s on - or
// null), now (ms). Returns what it changed: light (1: the lights at half size, 0: full - art2/game/lightgame.js halfX)
// and/or scale (the sharpness: main.js onResize).
// It acts only when the picture is what holds the frames back: frames slow while the page's own work is under half of
// their time and nothing is loading. Slow frames the page itself makes (a busy street's sprites, a window swap) are not
// helped by a smaller picture - on the owner's Pixel 7 Pro, 12-04, the sharpness was cut to 0.8 in the city for nothing:
// blur, and the frames no faster. Two such looks running: first the lights at half size, then the sharpness down a
// notch at a time - never below one pixel a CSS pixel (below that the picture is only stretched: the world is lit and
// drawn at a texel a world pixel whatever the sharpness). A step is judged on the frames drawn after it alone (the
// record before held the frames from before the step: a step that helped read as no help and was undone); one that
// didn't help is undone (the lights' not tried again) and the governor rests (a minute, twice as long each time). Fast
// looks (G.need of them: 6, twice as many each time a step back up didn't hold) bring the sharpness back up. Lights
// that helped stay at half size till the page reloads.
export const GOV_STEP = 0.85, GOV_SLOW_MS = 22, GOV_FAST_MS = 17.5, GOV_PAGE = 0.5, GOV_MIN_N = 24;
export const govFloor = (base) => Math.min(1, Math.max(0.6, 1 / (base || 1)));
export function governStep(G, m) {
  const out = {}, now = m.now;
  if (G.tried) {
    const t = G.tried, a = m.after;
    if ((!a || a.n < GOV_MIN_N) && now - t.at < 6000) return out;   // (too few frames since the step to judge it: next look)
    G.tried = null;
    if (!a || a.n < 8 || a.p75 > t.before * 0.92) {
      if (t.light) { G.light = 0; G.lightNo = true; out.light = 0; } else out.scale = G.scale = t.scale;
      G.fails++; G.rest = now + Math.min(600000, 60000 * 2 ** (G.fails - 1));
    }
    G.slow = G.fast = 0;
    return out;
  }
  if (now < G.rest) return out;
  const floor = govFloor(G.base), need = G.need || 6;
  const slow = m.p75 > GOV_SLOW_MS && !m.loading && m.work < m.p75 * GOV_PAGE;
  G.slow = slow ? G.slow + 1 : 0;
  G.fast = m.p75 < GOV_FAST_MS ? G.fast + 1 : 0;
  if (G.slow >= 2 && !G.light && !G.lightNo && m.canLight) { G.tried = { light: true, before: m.p75, at: now }; out.light = G.light = 1; G.slow = 0; G.steps++; }
  else if (G.slow >= 2 && G.scale > floor + 1e-3) {
    if (G.upAt && now - G.upAt < 30000) G.need = Math.min(48, need * 2);   // (the step back up didn't hold: slower to try it again)
    G.tried = { scale: G.scale, before: m.p75, at: now }; out.scale = G.scale = Math.max(floor, G.scale * GOV_STEP); G.slow = 0; G.steps++;
  } else if (G.fast >= need && G.scale < 1) { out.scale = G.scale = Math.min(1, G.scale / GOV_STEP); G.fast = 0; G.upAt = now; }
  return out;
}

// One notch down (after the browser ran out of graphics memory).
export function stepDown() {
  const order = ['ultra', 'high', 'medium', 'low'];
  const i = order.indexOf(gfx.preset);
  const next = i < 0 ? (gfx.lighting >= 2 ? 'medium' : 'low') : order[Math.min(order.length - 1, i + 1)];
  applyPreset(next);
  return next;
}

// ---- how far behind the newest snapshot the page draws (01-01) ---------------------------------------------------
// In ticks (main.js frame, onBinary). INTERP.base on a connection that keeps time - 110 ms. A frame with no newer
// snapshot to show is everyone else standing still and then jumping - and the whole view of someone carried (a train,
// the sky: nothing of that is predicted; the owner on the wings on mobile data, "choppy and laggy"): the delay is too
// short for this connection. It grows by INTERP.step then, to INTERP.max at most, and eases back by INTERP.ease a
// second while there is always one to show - so it settles where a snapshot is late about twice a minute.
// st: { d: the delay, out: none to show last frame }; none: this frame had no newer snapshot (and the page's own
// frame was not what was late: main.js).
export const INTERP = { base: 2.2, step: 0.7, max: 5, ease: 0.02 };
export function interpStep(st, none, dt) {
  if (none) { if (!st.out) st.d = Math.min(INTERP.max, st.d + INTERP.step); st.out = true; }
  else { st.out = false; if (st.d > INTERP.base) st.d = Math.max(INTERP.base, st.d - dt * INTERP.ease); }
  return st.d;
}

// ---- frames late at speed: the view pulls back less (01-01) -----------------------------------------------------
// The sharpness has a floor - a pixel a CSS pixel: a phone on Medium stands on it from the start, with nothing for the
// governor to give - and what the chip draws grows with how much of the world is in view: at speed the view pulls back
// by half as much again (main.js zoMax), 2.25 times the ground. The owner's Pixel on the wings over the redwoods:
// the chip 25 ms a frame, one frame in five to ten a refresh late, every look of the governor's "fine" (it asks for
// a quarter of them late: p75), and with the ground's stand-ins on screen it does not look at all. So the share of
// frames late is looked at too (lateShare: 1.4 times the usual frame, and more): LATE.on of them - or the governor's
// own line crossed, every frame slow alike - for LATE.looks looks running, the page's own work under half a frame and
// the sharpness at its floor: the pull-back's cap comes down (main.js: as it does while the art is late), to give the
// chip less ground. LATE.off or fewer late, and under that line, for three times as many looks: it is let back up.
export const LATE = { x: 1.4, on: 0.1, off: 0.05, looks: 2 };
// the share of these frame times (ms) that were late
export function lateShare(times) {
  const n = times.length;
  if (n < 8) return 0;
  const s = times.slice().sort((a, b) => a - b), lim = s[n >> 1] * LATE.x;
  let c = 0;
  for (const t of times) if (t > lim) c++;
  return c / n;
}
// L: { hot, cool, on } (kept between looks); m: { late (the share), p75, work, floor (the sharpness has nothing left) }
export function lateStep(L, m) {
  const hot = (m.late >= LATE.on || m.p75 > GOV_SLOW_MS) && m.floor && m.work < m.p75 * GOV_PAGE;
  L.hot = hot ? (L.hot || 0) + 1 : 0;
  L.cool = m.late <= LATE.off && m.p75 <= GOV_SLOW_MS ? (L.cool || 0) + 1 : 0;
  if (!L.on && L.hot >= LATE.looks) L.on = true;
  else if (L.on && L.cool >= LATE.looks * 3) L.on = false;
  return !!L.on;
}

