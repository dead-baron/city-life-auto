// Art v2 in the game: the lighting half of the WebGL2 world renderer (engine.js). This is the Lighter of
// client/art2/light.js in game mode: the same lit / bloom / final look, run every frame on the packed
// G-buffer the engine composes from chunk textures and sprite atlases (three RGBA8 planes, gbuf.js
// packGBuf: A [albedo, coverage], B [z lo, z hi, flags, oct normal x], C [emissive, oct normal y]).
//   targets made once and reused; every pattern anchored to the world (org = scene origin mod 8192); point and cone
//   lights binned into 64 px tiles; tiered sun shadows (Ultra 3 x 110 steps .. Low a 4-tap contact shade); Low lights
//   at half size, composed per texel by height; wet ground (darker paving, light streaks, a mirror in the puddles),
//   open water mirroring in any weather; fog in drifting layers (SHAFT_FS); lightning, haze, grade; god rays.
//
// PRESETS_GAME: dawn morning noon afternoon golden dusk (alias blue) night rain storm fog indoor - plain
// uniform objects; light.js PRESETS entries work too (missing keys take PRESET_DEFAULTS).
// blendPresets(a, b, t, out) mixes two presets (numbers and colours) into out (start it as {}: its arrays
// are created once and reused, so blending every frame allocates nothing; out may be a or b).
import { F_GROUND, F_WATER, F_NOCAST, F_WET, F_LEAF, F_GLASS, F_AIR, F_THIN } from '../gbuf.js';

const BEAM_K = 0.9;   // how bright the canopy's beams are (lightgame render: x the sun's strength, more when it is low)
// ---- quality tiers (lighting side; the engine adds cache sizes) -----------------------------------------
// stepC/stepG: the march step grows as t += stepC + t * stepG, so `steps` steps reach `reach` px.
export const LIGHT_TIERS = [
  { name: 'low', rays: 0, steps: 0, stepC: 1, stepG: 0, contact: 1, bands: 0, maxL: 16, bloom: 0, refl: 0, reflStep: 4, shafts: 0, reach: 40, half: 1 },
  { name: 'medium', rays: 1, steps: 32, stepC: 1.5, stepG: 0.075, contact: 0, bands: 0, maxL: 32, bloom: 1, refl: 12, reflStep: 6, shafts: 0, reach: 200 },
  { name: 'high', rays: 1, steps: 64, stepC: 1.0, stepG: 0.04, contact: 0, bands: 1, maxL: 64, bloom: 2, refl: 20, reflStep: 4, shafts: 1, reach: 300 },
  { name: 'ultra', rays: 3, steps: 110, stepC: 0.8, stepG: 0.0187, contact: 0, bands: 1, maxL: 96, bloom: 2, refl: 32, reflStep: 3, shafts: 1, reach: 300 },
];
export const MAX_LIGHTS = 96;
// tiled light culling: the scene is cut into TILE px tiles; each tile lists (in a TILE_K byte row of an
// R8UI texture) how many lights reach it and their indices, so a pixel only loops over those
const TILE = 64, TILE_K = 32;
export const LIGHT_FLOATS = 12;     // one light in the uniform buffer: pos (x, y, z, r), col (r, g, b, k), cone

// ---- presets -----------------------------------------------------------------------------------------
// (bands: always 5, so blending a banded preset into one without bands only fades bandMix - a fractional band count
// would slide the bands about as the light changes; motes: how much of the view is growing ground, set by the host
// each frame - the dust in the low sun)
export const PRESET_DEFAULTS = {
  sunDir: [-0.5, -0.3, 0.8], sunCol: [0, 0, 0], ambSky: [0.3, 0.3, 0.32], ambGround: [0.25, 0.24, 0.24], shadowTint: [1, 1, 1],
  shadowLen: 0, bands: 5, bandMix: 0, wet: 0, emiK: 1, bloomThr: 0.7, leafGlow: 0, bloomK: 0.8,
  haze: 0, hazeCol: [0.5, 0.5, 0.55], vign: 0.5, sat: 1, contrast: 1, lift: [0, 0, 0], gain: [1, 1, 1], reflK: 0, lampsOn: 0,
  rain: 0, skyRefl: 0.35, fog: 0, fogCol: [0.7, 0.7, 0.75], fogH: 80, shafts: 0, flash: 0, flashCol: [0.75, 0.82, 1.0], motes: 0,
  cloud: 0,   // (how much of the sun a passing cloud's shadow takes: the day's presets below; none at night or indoors)
};
// Cloud shadows (the owner, 11-25, on the still: "I think the cloud looks okay let's try it out"): big soft shadows
// drifting over the land by day. size: world px across one cell of the noise they are cut from; speed: world px a
// second, along dir; lo, hi: the noise's levels between which a shadow comes in (higher: fewer, smaller clouds)
export const CLOUD = { size: 1500, speed: 9, dir: [0.94, 0.34], lo: 0.56, hi: 0.74 };
const mk = (o) => ({ ...PRESET_DEFAULTS, ...o });
export const PRESETS_GAME = {
  // before sunrise: the sky paling, no sun yet (a faint cold glow), the lamps still on, a breath of mist
  predawn: mk({ sunDir: [0.8, -0.3, 0.3], sunCol: [0.08, 0.07, 0.12], ambSky: [0.1, 0.105, 0.2], ambGround: [0.075, 0.07, 0.11], shadowTint: [0.9, 0.9, 1.1],
    emiK: 1.12, bloomThr: 0.56, bloomK: 1.15, haze: 0.06, hazeCol: [0.32, 0.26, 0.44], vign: 0.66, sat: 1.06, contrast: 1.08,
    lift: [0.01, 0.004, 0.03], gain: [1.05, 0.99, 0.99], reflK: 0.5, lampsOn: 1, skyRefl: 0.25, fog: 0.06, fogCol: [0.62, 0.56, 0.72], fogH: 70 }),
  // first light: a low rose-gold sun from the east-north-east, violet shade, a little mist
  dawn: mk({ cloud: 0.2, sunDir: [0.74, -0.34, 0.3], sunCol: [1.5, 1.08, 0.86], ambSky: [0.32, 0.33, 0.47], ambGround: [0.28, 0.24, 0.25], shadowTint: [0.84, 0.86, 1.12],
    shadowLen: 300, bands: 5, bandMix: 0.8, emiK: 0.8, bloomThr: 0.75, leafGlow: 0.45, bloomK: 0.8, haze: 0.06, hazeCol: [1.0, 0.76, 0.64], vign: 0.55,
    sat: 1.1, contrast: 1.08, lift: [0.02, 0.008, 0.03], gain: [1.04, 0.98, 0.95], lampsOn: 0.4, fog: 0.12, fogCol: [0.9, 0.8, 0.78], fogH: 70, shafts: 0.3 }),
  morning: mk({ cloud: 0.3, sunDir: [0.55, -0.36, 0.68], sunCol: [1.4, 1.3, 1.1], ambSky: [0.4, 0.47, 0.62], ambGround: [0.36, 0.34, 0.31], shadowTint: [0.84, 0.9, 1.12],
    shadowLen: 200, bands: 5, bandMix: 0.85, emiK: 0.3, bloomThr: 0.85, leafGlow: 0.2, bloomK: 0.45, haze: 0.04, hazeCol: [0.85, 0.9, 1.0], vign: 0.35,
    sat: 1.16, contrast: 1.08, lift: [0.005, 0.005, 0.01], gain: [1.02, 1.0, 0.95], shafts: 0.1 }),
  // R1-B: a neutral white key from high in the north-west, short shadows, sky-blue fill
  noon: mk({ cloud: 0.36, sunDir: [-0.42, -0.3, 0.86], sunCol: [1.3, 1.25, 1.12], ambSky: [0.46, 0.53, 0.68], ambGround: [0.44, 0.42, 0.38], shadowTint: [0.85, 0.9, 1.15],
    shadowLen: 120, bands: 5, bandMix: 0.85, emiK: 0.25, bloomThr: 0.9, leafGlow: 0.1, bloomK: 0.3, haze: 0.02, hazeCol: [0.8, 0.88, 1.0], vign: 0.25,
    sat: 1.2, contrast: 1.1, gain: [1.02, 1.01, 0.97] }),
  afternoon: mk({ cloud: 0.36, sunDir: [-0.62, -0.3, 0.7], sunCol: [1.42, 1.27, 0.98], ambSky: [0.38, 0.44, 0.6], ambGround: [0.4, 0.36, 0.3], shadowTint: [0.82, 0.88, 1.14],
    shadowLen: 200, bands: 5, bandMix: 0.85, emiK: 0.35, bloomThr: 0.85, leafGlow: 0.3, bloomK: 0.45, haze: 0.04, hazeCol: [0.95, 0.85, 0.7], vign: 0.35,
    sat: 1.18, contrast: 1.1, lift: [0.01, 0, 0.01], gain: [1.03, 0.99, 0.93], shafts: 0.1 }),
  // R1-A: a warm orange key low in the west-north-west, long deep warm shadows with a violet cast
  golden: mk({ cloud: 0.28, sunDir: [-0.72, -0.24, 0.46], sunCol: [1.85, 1.3, 0.66], ambSky: [0.22, 0.22, 0.34], ambGround: [0.28, 0.22, 0.2], shadowTint: [0.92, 0.88, 1.05],
    shadowLen: 300, bands: 5, bandMix: 0.8, emiK: 1.0, bloomThr: 0.75, leafGlow: 0.6, bloomK: 0.85, haze: 0.06, hazeCol: [1.0, 0.62, 0.32], vign: 0.55,
    sat: 1.15, contrast: 1.12, lift: [0.02, 0.005, 0.025], gain: [1.04, 0.95, 0.84], lampsOn: 0.6, shafts: 0.35 }),
  // the sun on the horizon: a deep orange-red key from the far west, the longest shadows, a violet-rose sky
  sunset: mk({ cloud: 0.18, sunDir: [-0.9, -0.2, 0.24], sunCol: [1.5, 0.74, 0.42], ambSky: [0.19, 0.16, 0.29], ambGround: [0.21, 0.15, 0.16], shadowTint: [0.95, 0.86, 1.08],
    shadowLen: 300, bandMix: 0.75, emiK: 1.02, bloomThr: 0.7, leafGlow: 0.55, bloomK: 0.95, haze: 0.07, hazeCol: [0.95, 0.42, 0.38], vign: 0.58,
    sat: 1.15, contrast: 1.1, lift: [0.02, 0, 0.03], gain: [1.05, 0.93, 0.88], wet: 0.1, reflK: 0.3, lampsOn: 0.85, skyRefl: 0.3, shafts: 0.3 }),
  // AT1-A blue hour: the sun just gone, a pink rim from the west, indigo shade, lamps and windows on
  dusk: mk({ sunDir: [-0.88, -0.22, 0.14], sunCol: [0.38, 0.2, 0.27], ambSky: [0.12, 0.125, 0.25], ambGround: [0.1, 0.08, 0.13], shadowTint: [0.9, 0.9, 1.1],
    shadowLen: 150, emiK: 1.08, bloomThr: 0.58, leafGlow: 0.25, bloomK: 1.05, haze: 0.04, hazeCol: [0.26, 0.2, 0.38], vign: 0.62,
    sat: 1.12, contrast: 1.08, lift: [0.008, 0, 0.026], gain: [1.06, 0.96, 0.98], wet: 0.2, reflK: 0.5, lampsOn: 1, skyRefl: 0.28 }),
  // AT2: a dark night - only a faint blue moonlight; the lamps' sodium pools, lit windows, neon and headlights
  // do the lighting (the host gives the player a faint pool of light to see by)
  night: mk({ sunDir: [-0.45, -0.25, 0.86], sunCol: [0.019, 0.026, 0.072], ambSky: [0.018, 0.024, 0.076], ambGround: [0.012, 0.014, 0.04], emiK: 1.25, bloomThr: 0.5,
    bloomK: 1.35, haze: 0.04, hazeCol: [0.04, 0.05, 0.14], vign: 0.72, sat: 1.24, contrast: 1.12, lift: [0.002, 0.003, 0.022], gain: [1.08, 0.99, 0.95], reflK: 0.7, lampsOn: 1, skyRefl: 0.2 }),
  // overcast daytime rain: flat grey-blue light, faint shadows, everything wet
  rain: mk({ cloud: 0.1, sunDir: [-0.45, -0.3, 0.84], sunCol: [0.42, 0.44, 0.5], ambSky: [0.44, 0.48, 0.58], ambGround: [0.3, 0.31, 0.35], shadowTint: [0.95, 0.97, 1.05],
    shadowLen: 60, emiK: 0.8, bloomThr: 0.7, bloomK: 0.7, haze: 0.05, hazeCol: [0.5, 0.55, 0.64], vign: 0.55, sat: 1.04, contrast: 1.1,
    lift: [0, 0.003, 0.012], gain: [0.98, 1.0, 1.03], wet: 1, reflK: 1.0, rain: 1, lampsOn: 0.6, skyRefl: 0.35, fog: 0.05, fogCol: [0.5, 0.54, 0.6], fogH: 90 }),
  // AT1-B: night storm, soaked streets mirroring every light; set .flash for lightning
  storm: mk({ sunDir: [-0.45, -0.25, 0.86], sunCol: [0.03, 0.034, 0.064], ambSky: [0.042, 0.05, 0.1], ambGround: [0.034, 0.038, 0.068], emiK: 1.1, bloomThr: 0.55,
    bloomK: 1.2, haze: 0.08, hazeCol: [0.12, 0.15, 0.3], vign: 0.7, sat: 1.12, contrast: 1.12, lift: [0, 0.005, 0.03], gain: [1.06, 1.0, 0.98],
    wet: 1, reflK: 1.3, rain: 1, lampsOn: 1, skyRefl: 0.3, flashCol: [0.7, 0.8, 1.15] }),
  // AT1-C: a soft rose fog lying in the streets in drifting banks, lamps glowing through it
  fog: mk({ sunDir: [-0.62, -0.3, 0.5], sunCol: [0.5, 0.4, 0.38], ambSky: [0.36, 0.32, 0.42], ambGround: [0.3, 0.26, 0.3], shadowTint: [0.95, 0.92, 1.06],
    shadowLen: 80, emiK: 1.0, bloomThr: 0.6, bloomK: 1.1, haze: 0.04, hazeCol: [0.72, 0.6, 0.66], vign: 0.55, sat: 1.02, contrast: 1.04,
    lift: [0.012, 0.008, 0.016], gain: [1.02, 0.97, 0.98], wet: 0.3, reflK: 0.5, lampsOn: 1, fog: 0.6, fogCol: [0.74, 0.64, 0.66], fogH: 70, skyRefl: 0.3 }),
  // ... after dark: the mist lies grey-blue and dim, the lamps glow in it (the host blends fog toward this by night)
  fogNight: mk({ sunDir: [-0.45, -0.25, 0.86], sunCol: [0.04, 0.045, 0.07], ambSky: [0.07, 0.07, 0.11], ambGround: [0.055, 0.055, 0.075], shadowTint: [1, 1, 1.05],
    emiK: 1.1, bloomThr: 0.52, bloomK: 1.3, haze: 0.06, hazeCol: [0.1, 0.1, 0.15], vign: 0.65, sat: 1.0, contrast: 1.04,
    lift: [0.012, 0.012, 0.02], gain: [1.02, 1.0, 1.0], wet: 0.3, reflK: 0.5, lampsOn: 1, fog: 0.6, fogCol: [0.42, 0.42, 0.5], fogH: 70, skyRefl: 0.25 }),
  // indoors and underground: no sun, a warm fill, the room's own lamps do the rest
  indoor: mk({ sunDir: [-0.4, -0.3, 0.86], ambSky: [0.3, 0.28, 0.27], ambGround: [0.22, 0.2, 0.2], emiK: 1.0, bloomThr: 0.62,
    bloomK: 0.9, haze: 0.03, hazeCol: [0.3, 0.24, 0.18], vign: 0.55, sat: 1.15, contrast: 1.1, lift: [0.01, 0, 0.02], gain: [1.06, 1.0, 0.94], lampsOn: 1 }),
};
PRESETS_GAME.blue = PRESETS_GAME.dusk;

// a + (b - a) * t for every preset key, written into out (arrays inside out are reused)
export function blendPresets(a, b, t, out = {}) {
  for (const k in PRESET_DEFAULTS) {
    const x = a[k] ?? PRESET_DEFAULTS[k], y = b[k] ?? PRESET_DEFAULTS[k];
    if (typeof x === 'number') out[k] = x + (y - x) * t;
    else {
      let o = out[k];
      if (!o || o.length !== x.length) o = out[k] = new Array(x.length);
      for (let i = 0; i < x.length; i++) o[i] = x[i] + (y[i] - x[i]) * t;
    }
  }
  return out;
}
const pv = (P, k) => P[k] ?? PRESET_DEFAULTS[k];
const luma3 = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// A sun lower in the sky than its preset's lights the flat ground less (lambert): the preset's brightness on the
// ground is kept, up to half as much again, so golden hour stays golden with its long shadows instead of sinking
// into dusk an hour early. p: a blended preset (its own arrays), pz: the sine of the preset's own sun elevation,
// s: the sky's (the host moves the sun to where the clock puts it).
// w (0..1): how far the sun's own place leads the light (the host eases it in from the night preset's moon), the
// keeping eased in with it.
export function sunKeep(p, pz, s, w = 1) {
  if (!(s < pz) || !p.sunCol || !(w > 0)) return;
  const k = 1 + (Math.min(1.5, pz / Math.max(0.05, s)) - 1) * Math.min(1, w), c = p.sunCol;
  for (let i = 0; i < c.length; i++) c[i] *= k;
}

// How strong the god rays are for a preset P and the sun's height el (the sine of its elevation): shaftK the low
// sun's rays over sunlit ground (tiers with shafts), beamK the beams down through the redwood canopy (can: the canopy
// in view), moteK the dust drifting in the low sun over growing ground (P.motes: how much of the view is). Only for
// a low sun that is really shining - from just after sunrise until it is well up, and from late afternoon through
// golden hour - each eased in and out with the sun's height and strength, so nothing pops on or off as the light
// changes; rain and fog thin them. out: reused.
export function godRays(P, el, shafts, can, wet = 0, fog = 0, out = {}) {
  const sh = pv(P, 'shafts'), sunL = luma3(pv(P, 'sunCol')), risen = sstep(0.09, 0.2, el), nat = pv(P, 'motes');
  out.shaftK = shafts && sh > 0 ? sh * risen * (1 - sstep(0.4, 0.6, el)) * sstep(0.3, 1.1, sunL) : 0;
  out.beamK = can ? Math.min(1.6, sunL) * (0.45 + 0.55 * (1 - el)) * risen * (1 - sstep(0.44, 0.64, el)) * sstep(0.25, 0.9, sunL) * (pv(P, 'beams') ?? 1) * BEAM_K : 0;
  out.moteK = nat > 0 ? Math.min(1, nat) * risen * (1 - sstep(0.48, 0.7, el)) * sstep(0.35, 1.0, sunL) * (1 - Math.min(1, wet * 1.5)) * (1 - Math.min(1, fog * 1.2)) : 0;
  return out;
}
// What is drawn eases toward those over a few seconds (task #393): whatever the targets do - the canopy coming into view as you walk, the sun
// clearing the trees, rain or fog rolling in, arriving somewhere - the rays fade in and out with a time constant of
// RAY_TAU s (95% in about three times that). A step counts at most a quarter of a second (a hitch, a tab back).
export const RAY_TAU = 2.5;
export function easeRays(cur, tgt, dt) {
  const k = 1 - Math.exp(-Math.min(0.25, Math.max(0, dt || 0)) / RAY_TAU);
  cur.shaftK += (tgt.shaftK - cur.shaftK) * k; cur.beamK += (tgt.beamK - cur.beamK) * k; cur.moteK += (tgt.moteK - cur.moteK) * k;
  return cur;
}

// ---- GL helpers (shared with engine.js) ----------------------------------------------------------------
export function glProgram(gl, vs, fs, attribs = ['p'], samplers = null, blocks = null) {
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s) + '\n' + src.split('\n').slice(0, 4).join(' '));
    return s;
  };
  const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f);
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('link: ' + gl.getProgramInfoLog(p));
  gl.deleteShader(v); gl.deleteShader(f);
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i), loc = gl.getUniformLocation(p, info.name); if (loc) u[info.name.replace(/\[0\]$/, '')] = loc; }
  gl.useProgram(p);
  if (samplers) for (const k in samplers) if (u[k]) gl.uniform1i(u[k], samplers[k]);
  if (blocks) for (const k in blocks) { const bi = gl.getUniformBlockIndex(p, k); if (bi !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, bi, blocks[k]); }
  return { p, u };
}
export function glTex(gl, w, h, linear = false) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  const f = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
export function glFbo(gl, texs, depth = null) {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('framebuffer incomplete ' + st);
  return f;
}

// ---- shaders -------------------------------------------------------------------------------------------
export const TRI_VS = `#version 300 es
in vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

// decoders for the packed planes, world-anchored dither and hash
export const GLSL_COMMON = `
float zOf(vec4 b){ return floor(b.r * 255.0 + 0.5) + floor(b.g * 255.0 + 0.5) * 256.0; }
int flOf(vec4 b){ return int(b.b * 255.0 + 0.5); }
vec3 octDec(float ex, float ey){
  vec2 f = vec2(floor(ex * 255.0 + 0.5), floor(ey * 255.0 + 0.5)) / 127.0 - 1.0;
  vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}
float bayer4(ivec2 q){ int i = (q.y & 3) * 4 + (q.x & 3);
  int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return float(b[i]) / 16.0 - 0.5 + 1.0 / 32.0; }
float hash2(ivec2 p){ uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u; h = (h ^ (h >> 13u)) * 1274126177u; return float((h ^ (h >> 16u)) & 16777215u) / 16777216.0; }
// puddles on wet ground: patches on the world (w: px mod 8192; the lattice repeats over it, so the wrap never shows)
float pn(vec2 g, float per){ vec2 i = floor(g), f = g - i, a = mod(i, per), b = mod(i + 1.0, per); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(ivec2(a)), hash2(ivec2(b.x, a.y)), f.x), mix(hash2(ivec2(a.x, b.y)), hash2(ivec2(b)), f.x), f.y); }
float puddle(vec2 w){ return smoothstep(0.6, 0.7, pn(w / 64.0, 128.0) * 0.7 + pn(w / 16.0, 512.0) * 0.3); }
// how much a wet surface shines (linear albedo): paving and asphalt are grey; grass, earth, crops and brick are not
float hardOf(vec3 a){ float mx = max(a.r, max(a.g, a.b)); return 1.0 - smoothstep(0.2, 0.5, (mx - min(a.r, min(a.g, a.b))) / max(mx, 0.02)); }
`;

export const CAN_N = [180, 246];   // (the canopy's noise: lattice cells over 8192 and 4096 px, CANOPY_GLSL)
// The redwood canopy (canopy.js), shared by the light (LIT_DECL canopyVis: the sunflecks) and the god rays
// (SHAFT_FS: the beams), so the beams come down through the very gaps the flecks shine through. tCan: how thick
// the crowns are per cell of its box; canO: the box's world origin (px) and 1 / its size (px); canH: the layer's
// height (px), 0 when none is in view. canopyCover(c, d): at world point c of the layer, how much of the sun the
// leaf clumps there take (0..1: noise anchored to the world, drifting with the wind; 0 outside the crowns), d the
// crowns' thickness. canD: how far the air has carried the clumps (wind.js air, wrapped at its AIR_P, 8192 px) - the
// clumps' noise repeats over 8192 px (180 cells) and the finer octave, drifting back at half speed, over 4096 (246
// cells), so the wrap never shows. (It was the clock times the wind's speed now: task #388, the light racing.)
const CANOPY_GLSL = `
uniform sampler2D tCan; uniform vec4 canO; uniform float canH; uniform vec2 canD;
float cnoise(vec2 p, float per){
  vec2 i = floor(p), f = p - i, a = mod(i, per), b = mod(i + 1.0, per); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(ivec2(a)), hash2(ivec2(b.x, a.y)), f.x), mix(hash2(ivec2(a.x, b.y)), hash2(ivec2(b)), f.x), f.y);
}
float canopyCover(vec2 c, out float d){
  vec2 uv = (c - canO.xy) * canO.zw;
  d = 0.0;
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return 0.0;
  d = texture(tCan, uv).r;
  if (d < 0.01) return 0.0;
  float n = cnoise((c + canD) * ${CAN_N[0] / 8192}, ${CAN_N[0]}.0) * 0.62 + cnoise((c - canD * 0.5) * ${CAN_N[1] / 4096}, ${CAN_N[1]}.0) * 0.38;
  return smoothstep(n - 0.05, n + 0.05, d * 0.7 + 0.1);
}
`;

// AP: world px per art pixel (engine.js): the dithers, the water's waves and foam and the rain marks are worked
// out once per art pixel of the world (they are part of the pixel art); the light itself stays per world px
const HEAD = (T, AP = 1) => `#version 300 es
#define AP ${AP}
#define MAXL ${T.maxL}
#define RAYS ${T.rays}
#define STEPS ${Math.max(1, T.steps)}
#define STEPC ${T.stepC.toFixed(4)}
#define STEPG ${T.stepG.toFixed(4)}
#define THIN_D 10.0
#define WATER_REACH 22.0   // (open water: a caster at most this far above it - a hull, not a deck or a mast; sunVis)
#define WATER_TMAX 56.0    // (and the march over it this short)
#define CONTACT ${T.contact}
#define BANDS ${T.bands}
#define REFL ${T.refl}
#define REFLSTEP ${T.reflStep.toFixed(2)}
#define SHAFTS ${T.shafts}
precision highp float; precision highp int; precision highp sampler2D;
`;

// Shared by lit (full resolution) and lighth + compose (Low: the lights at half resolution).
const LIT_DECL = `
uniform sampler2D tA, tB, tC;
uniform ivec2 isize, org;
uniform vec3 sunDir, sunCol, ambSky, ambGround, shadowTint, flashCol;
uniform float shadowLen, bands, bandMix, wet, emiK, leafGlow, time, flash, rain, skyRefl;
uniform int nL;
uniform highp usampler2D tTiles;   // per ${TILE} px tile: count, then up to ${TILE_K - 1} light indices
uniform vec2 worg;                 // the world px of scene texel (0, 0): water and rain are anchored to the world
uniform vec4 dryR;                 // world px x0, y0, x1, y1: the room you're in - no rain on it, nothing wet (none: 0 wide)
uniform vec4 wind4;                // the wind: strength, gustiness, direction x, y (render/flora/wind.js)
uniform vec2 bio;                  // the sea's sparkle tonight: strength (0 most nights), the night's seed (atmos.js bioAt)
uniform vec3 cloud;                // cloud shadows: how much of the sun one takes (0: none), their drift (world px)
vec3 bioGlow = vec3(0.0);          // (waterSurf: the sparkle here, light of its own - added after the light)
struct Light { vec4 pos; vec4 col; vec4 cone; };
layout(std140) uniform Lights { Light L[MAXL]; };
${GLSL_COMMON}
float wnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(mix(hash2(c), hash2(c + ivec2(1, 0)), f.x), mix(hash2(c + ivec2(0, 1)), hash2(c + ivec2(1, 1)), f.x), f.y);
}
// wnoise and its slope (d/dx, d/dy)
vec3 wnoiseD(vec2 p){
  vec2 f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  ivec2 c = ivec2(floor(p));
  float a = hash2(c), b = hash2(c + ivec2(1, 0)), e = hash2(c + ivec2(0, 1)), k = a - b - e + hash2(c + ivec2(1, 1));
  return vec3(a + (b - a) * u.x + (e - a) * u.y + k * u.x * u.y, du.x * (b - a + k * u.y), du.y * (e - a + k * u.x));
}
${CANOPY_GLSL}
// The canopy far overhead: where the ray from P toward the sun meets it, the crowns' thickness there and their
// leaf clumps take the sun but for the gaps between - the sunflecks on the forest floor, the light on the trunks.
float canopyVis(vec3 P){
  float up = canH - P.z;
  if (up <= 0.0 || sunDir.z < 0.04) return 1.0;
  float d;
  return 1.0 - canopyCover(worg + P.xy + sunDir.xy * (up / sunDir.z), d) * 0.94;
}
// Water: the bake's word for each water pixel in the albedo's alpha (art2/water.js waterPx; F_NOCAST: inland).
// Running (128 + way * 4 + fast * 2 + clear): ripples and foam flecks travelling downstream. Still inland (192 + px
// from the shore, 216 + clear on a lake, 224 + clear on a pond: a mirror) and the sea (191 + px from the shore, 239 +
// clear, 255 open): little waves along the wind, glints; a lake laps at its shore; on the sea's shores a wave runs in,
// breaks and its swash runs up the sand. Over a clear bed the sun's caustics (the zero lines of warped sine waves)
// shift on it. Anchored to the world (w: world px); alb is linear; returns the glint.
float caustic(vec2 p, float t){
  p *= 0.085;
  vec2 q = p + vec2(sin(p.y * 1.7 + t * 0.9), sin(p.x * 1.5 - t * 0.8)) * 0.55;
  return 1.0 - smoothstep(0.06, 0.32, abs(sin(q.x * 2.2 + t * 0.6) + sin(q.y * 2.0 - t * 0.5) + sin((q.x + q.y) * 1.6 + t * 0.7)));
}
vec3 caustics(vec2 w, float t, float k, ivec2 wq){
  // (the water audit, 11-21: the net of light on a clear bed was drawn hard on or off, so as it drifted every line hopped
  // from pixel to pixel - a cove's whole floor crawling. It comes up and dies away across its edge now)
  return vec3(0.085, 0.105, 0.09) * (0.5 + k * 0.6) * smoothstep(0.26, 0.62, caustic(w, t) * k + (bayer4(wq) - 0.5) * 0.24);
}
// Open water, for the sun's shadows (sunVis WATER_REACH): the sea, a lake, a river, a creek - baked as ground | water
// (groundbake.js) - and a fall's sheet (water alone). Not a puddle (wet); and not a pool, a hot spring or a pond (inland
// water with a pond's word, 224..231 - water.js): small water among paving and lawns takes its trees' shadows like the
// ground round it. (The 11-23 rule tested "water and not ground", which only a fall's sheet is: the sea kept its long
// shadows - the Ferris wheel's across the bay at sunset, the stacks' and the boats', in the water pass's pictures of
// 11-24.)
bool openWater(int fl, float code){
  int c = int(code + 0.5);
  return (fl & ${F_WATER}) != 0 && (fl & ${F_WET}) == 0 && !((fl & ${F_NOCAST}) != 0 && c >= 224 && c < 232);
}
// a glint's colour: the sun's own, near white while it is high, gold and orange as it sets (the moon's: white)
vec3 glintCol(){
  float m = max(max(sunCol.r, sunCol.g), max(sunCol.b, 1e-3));
  return mix(vec3(1.0), sunCol / m, 0.85 * smoothstep(0.25, 0.7, m));
}
float waterSurf(inout vec3 alb, inout vec3 n, int fl, float code, vec2 w, ivec2 wq){
  float glint = 0.0, t = time;
  int cf = int(code + 0.5);
  bool still = (fl & ${F_WATER}) != 0 && (fl & ${F_WET}) == 0, inl = still && (fl & ${F_NOCAST}) != 0;
  vec3 H = normalize(sunDir + vec3(0.0, 0.5, 0.866));
  if (inl && cf >= 128 && cf < 192) {
    int c = cf - 128;
    float fa = float(c >> 2) * 0.3927, sp = (c & 2) != 0 ? 1.35 : 0.8;
    vec2 fd = vec2(cos(fa), sin(fa)), fn = vec2(-fd.y, fd.x);
    float al = dot(w, fd), ac = dot(w, fn);
    float p1 = al * 0.15 - t * 3.6 * sp + sin(ac * 0.06) * 1.6, p2 = al * 0.33 - t * 5.4 * sp + ac * 0.09 + 1.3;
    alb *= 1.0 + (sin(p1) * 0.65 + sin(p2) * 0.35) * 0.06;
    n = normalize(vec3(n.xy + fd * (cos(p1) * 0.22 + cos(p2) * 0.1), n.z));
    glint = step(0.7 + bayer4(wq) * 0.25, pow(max(dot(n, H), 0.0), 120.0)) * 0.5;
    float fo = wnoise(vec2(al * 0.09 - t * 2.4 * sp, ac * 0.18)) * 0.7 + wnoise(vec2(al * 0.16 - t * 3.8 * sp, ac * 0.3 + 7.0)) * 0.3;
    float thr = (c & 2) != 0 ? 0.8 : 0.86;
    if (fo > thr + bayer4(wq) * 0.08) alb = mix(alb, vec3(0.74, 0.84, 0.86), 0.2 + (fo - thr) * 1.4);
    if ((c & 1) != 0) alb += caustics(w - fd * (t * 14.0 * sp), t, 0.8, wq);
    return glint;
  }
  if (still) {
    vec2 d1 = normalize(wind4.zw + vec2(1e-3, 0.0)), e1 = vec2(-d1.y, d1.x);
    bool pond = inl && cf >= 224 && cf < 232;
    // the wind's ripples: noise (and its slope) across the wind, drifting down it - swells at fixed angles glinted in rows
    // of white dashes over a whole bay (the owner, 10-26: "still rapid lines on large bodies of water"; test/calmwater)
    float f = inl ? 1.75 : 1.0, A = inl ? (pond ? 0.025 + wind4.x * 0.04 : 0.05 + wind4.x * 0.14) : 0.1 + wind4.x * 0.3;
    vec2 q = vec2(dot(w, d1), dot(w, e1)) * f, r = vec2(q.x * 0.8 + q.y * 0.6, q.y * 0.8 - q.x * 0.6);
    vec3 n1 = wnoiseD(vec2(q.x * 0.11 - t * 0.35, q.y * 0.045 + 13.0)), n2 = wnoiseD(vec2(r.x * 0.23 - t * 0.6, r.y * 0.09 + 57.0));
    vec2 g = (d1 * (n1.y * 0.11 + (n2.y * 0.184 - n2.z * 0.054) * 0.5) + e1 * (n1.z * 0.045 + (n2.y * 0.138 + n2.z * 0.072) * 0.5)) * (A * (inl ? 9.0 : 20.0) * f);
    alb *= 1.0 + (n1.x + n2.x * 0.5 - 0.75) * (inl ? (0.024 + wind4.x * 0.04) * (pond ? 0.35 : 1.0) : 0.05 + wind4.x * 0.06);
    // (the water audit, 11-21 - the owner, 11-17: "water surface sparkle glistening rapidly". Measured with the art's
    // clock stepped a tenth of a second (tools/nature/waterwatch.sh): 2 to 4% of a bay's pixels jumped every tenth of
    // a second. The glints were single pixels under a needle-thin highlight on the ripples' slopes, so as the ripples
    // slid by, each tenth of a second lit another set - and which pixels might glint was drawn afresh three times a
    // second besides. A sparkle stands where it is now and breathes: one cell in fourteen can sparkle, each on its own
    // beat of four to ten seconds, lit a fifth of the time, coming up and dying away; they gather on the ripples'
    // crests (the broad field, which drifts slowly) and in the patches the sun finds)
    vec3 nw = normalize(vec3(n.xy + g, n.z));
    ivec2 gc = inl ? wq : ivec2(floor(w * 0.5));
    float gh = hash2(gc + ivec2(7, 7)), crest = n1.x * 0.6 + n2.x * 0.4;
    // (the water pass, 11-24: at golden hour and sunset the water was a flat dark sheet - the concepts' evening water
    // glitters, W1, BE5. With the sun low more cells sparkle, brighter, and - where the glint is added - in the sun's
    // own colour. The moon's light is too weak to count as a low sun: the night stays as it was.)
    float low = smoothstep(0.62, 0.3, sunDir.z) * smoothstep(0.25, 0.7, max(sunCol.r, sunCol.g));
    glint = step(0.93 - 0.08 * low, hash2(gc + ivec2(31, 57))) * smoothstep(0.8 - 0.25 * low, 1.0, 0.5 + 0.5 * sin(t * (0.6 + gh * 0.9) + gh * 40.0)) * smoothstep(0.42 - 0.1 * low, 0.7, crest) * (pond ? 0.22 : inl ? 0.4 : 0.5) * (1.0 + 0.6 * low);
    glint *= smoothstep(0.45, 0.55, wnoise(w * 0.0053 - d1 * (t * 0.03) + 7.0));
    float k = inl ? (cf >= 192 && cf < 216 ? 1.0 : cf >= 216 && cf < 232 ? float(cf - (pond ? 224 : 216)) / 7.0 : 0.0) : cf >= 239 && cf <= 254 ? float(cf - 239) / 15.0 : cf >= 191 && cf <= 238 ? 0.55 * (1.0 - float(cf - 191) / 47.0) : 0.0;
    if (k > 0.2) alb += caustics(w + d1 * (t * 1.8), t * 0.45, k * (pond ? 0.6 : 0.9), wq);   // (still water: the net drifts slowly)
    if (inl) {
      n = nw;
      float sd = cf >= 192 && cf < 216 ? float(cf - 192) : 99.0, lap = 2.2 + sin(t * 1.3 + dot(w, vec2(0.05, 0.07))) * 1.1;
      if (sd < lap) alb = mix(alb, vec3(0.8, 0.87, 0.87), sd < lap - 1.2 ? 0.42 : 0.22);
      return glint;
    }
  }
  int ci = int(code + 0.5);
  if (ci >= 143 && ci <= 238) {
    float sd = float(ci - 191);                                    // + out into the water, - up the beach
    float al = wnoise(w * vec2(0.012, 0.009));                      // along the shore: waves arrive at different times
    // (the water pass, 11-24 - the owner, 11-23: "fast straight streaks" on the water, "waves forming out of a straight
    // hard edge". A wave was one white line born whole on the last coded contour, 47 px out, and in at the shore 2.2 s
    // later: along a straight beach, a ruled streak racing in. Now it comes in over 3.8 s of a 9 s cycle; out there it is
    // a swell - a paler line that fades up from nothing as it leaves the band's edge - and it whitens only as it nears
    // the sand; its line wanders along the shore in scallops and runs in lengths with gaps, so no two stretches break
    // together. Concepts W2, E2, AQ1-A, BE5: lace at the water's edge, broken arcs behind it.)
    float cyc = t / 9.0 + al * 0.6, c = fract(cyc);                 // this stretch of shore's place in its wave cycle
    const float CB = 0.42;                                          // the wave is in at the sand at c = CB
    float reach = 10.0 + al * 10.0;
    float sc = (wnoise(w * 0.045 + 3.0) - 0.5) * 9.0 + (wnoise(w * 0.13 + 11.0) - 0.5) * 3.5;   // the scallops, px
    float run = (reach + sc * 0.35) * pow(sin(3.14159 * clamp((c - CB + 0.02) / (1.02 - CB), 0.0, 1.0)), 0.6); // the swash up the sand
    float front = 44.0 * (1.0 - c / CB) + sc * smoothstep(0.0, 14.0, sd);   // the wave coming in, until it breaks
    float foam = 0.0;
    if (sd >= 0.0) {
      float df = sd - front;
      if (c < CB && df > -1.5 && df < 10.0) {
        float len = smoothstep(0.36, 0.52, wnoise(w * vec2(0.021, 0.017) + floor(cyc) * 7.3));   // this wave's lengths of crest
        float near = smoothstep(19.0, 8.0, sd), far = smoothstep(46.0, 33.0, sd);                // white close in; nothing at the band's edge
        float body = df < 2.0 ? 1.0 : (1.0 - (df - 2.0) / 8.0) * 0.85;
        foam = body * near * (0.35 + 0.65 * len);
        if (df < 2.5) alb = mix(alb, vec3(0.42, 0.66, 0.7), 0.3 * far * (1.0 - near) * len);     // the swell before it breaks
      }
      if (sd < 2.0 + sin(t * 1.9 + al * 9.0)) foam = max(foam, 0.7);   // lapping at the water's edge
    } else {
      float ds = -sd;
      if (ds < run - 1.6) { alb = mix(alb, vec3(0.2, 0.5, 0.56), 0.45); n = vec3(0.0, 0.0, 1.0); }   // a thin sheet of clear water
      else if (ds < run + 0.8) foam = 1.0;
      else if (ds < reach) alb *= 0.88;                            // still wet from the last wave
    }
    if (foam > bayer4(wq) + 0.5) alb = mix(alb, vec3(0.86, 0.9, 0.93), 0.85);
    // the sea's sparkle, the nights it comes (task #392): on tonight's stretches of shore (a noise over the world,
    // shifted by the night) the breaking wave, the swash's front and - fainter - the lapping edge glow blue, plankton
    // lit by the churn, and the odd speck twinkles as it drifts and bobs in the water near the shore
    if (bio.x > 0.0) {
      float pk = smoothstep(0.56, 0.72, wnoise(w * vec2(0.0019, 0.0026) + bio.y * vec2(97.0, 61.0)));
      if (pk > 0.0) {
        vec2 sq = w * 0.25 + vec2(sin(t * 0.6 + w.y * 0.02) * 1.5, t * 0.9);
        float h = hash2(ivec2(floor(sq)) + ivec2(73, 19)), tw = 0.5 + 0.5 * sin(t * (1.5 + h * 4.0) + h * 50.0);
        float spk = sd > 0.0 ? step(0.95, h) * tw * tw * (1.0 - sd / 47.0) : 0.0;
        bioGlow = vec3(0.12, 0.62, 1.0) * (max(foam * (sd >= 0.0 && foam <= 0.7 ? 0.65 : 1.0), spk) * bio.x * pk);
      }
    }
  }
  return glint;
}
// Falling water (a waterfall's sheets: water that isn't ground): streaks running down it, brighter and darker,
// and white water breaking through them - on the screen's own rows, so it pours down the face.
// (12-01; the owner, 11-30: "the waterfalls are still pictures". The sheet did move - a faint shimmer of brightness over
// the model's own painted streaks, which stand still and carried all the contrast: measured in a running game, a seventh
// of a fall's pixels changed from frame to frame and it still read as a picture. Now the painted streaks are eased
// toward the water's own mid tone and the falling ones carry the contrast: broad curtains coming down, streaks in
// them, white water where they bunch.)
// (12-02; the owner from his phone: "They don't seem animated yet. There's a little movement over a static image." The
// streaks fell at 50-70 px/s - a slow drift on a drop - over a painted sheet still half the picture: now ~3x faster
// (curtains ~180 px/s, streaks ~200, the fine ones ~170), longer, the painted streaks three-quarters eased out and the
// falling ones carrying more contrast and more white water.)
void fallingWater(inout vec3 alb, vec2 w){
  float cur = wnoise(vec2(w.x * 0.11, w.y * 0.02 - time * 3.6));
  float st = wnoise(vec2(w.x * 0.45, w.y * 0.035 - time * 7.0)) * 0.55 + wnoise(vec2(w.x * 1.1 + 3.0, w.y * 0.07 - time * 12.0)) * 0.3 + cur * 0.15;
  float l = dot(alb, vec3(0.3, 0.59, 0.11));
  alb = mix(alb, vec3(0.52, 0.66, 0.74) * (0.6 + l * 0.6), 0.75);
  alb *= 0.5 + st * 0.85 + (cur - 0.5) * 0.3;
  if (st > 0.56) alb = mix(alb, vec3(0.9, 0.95, 0.98), clamp((st - 0.56) * 3.0, 0.0, 0.9));
}
// Rain on the world (not on the screen): rings spreading on water and puddles, small splashes on wet ground and
// on anything facing up (car roofs too). up: the normal's z. Returns light to add (display units).
// (the walk-in you're inside: dry - the owner, 11-29: "not have rain showing inside the building when you're inside")
bool inDry(vec2 w){ return w.x >= dryR.x && w.x < dryR.z && w.y >= dryR.y && w.y < dryR.w; }
float rainMarks(vec2 w, bool water, float up){
  if (rain <= 0.0 || up < 0.75 || inDry(w)) return 0.0;
  float cs = water ? 20.0 : 12.0, life = water ? 1.1 : 0.35, add = 0.0;
  vec2 cell = floor(w / cs), f = fract(w / cs), sgn = vec2(f.x < 0.5 ? -1.0 : 1.0, f.y < 0.5 ? -1.0 : 1.0);
  for (int k = 0; k < 4; k++) {
    vec2 c = cell + vec2(float(k & 1), float(k >> 1)) * sgn;
    ivec2 ic = ivec2(c);
    float u = time / life + hash2(ic + ivec2(911, 37)), slot = floor(u), age = u - slot;
    int si = int(slot);
    if (hash2(ic + ivec2(si * 13, si * 7)) > rain * (water ? 0.35 : 0.1)) continue;   // no drop here this time
    vec2 dv = w - (c + vec2(hash2(ic + ivec2(si, 3)), hash2(ic + ivec2(5, si)))) * cs;
    dv.y *= 1.8;                                                    // seen at an angle: rings are flattened
    float d = length(dv);
    if (water) add += step(abs(d - 1.0 - age * 7.0), 0.6) * (1.0 - age) * 0.35;
    else if (age < 0.5) add += step(d, 1.0) * 0.22 + step(abs(d - 2.0 - age * 3.0), 0.5) * (0.5 - age) * 0.3;
  }
  return add * rain;
}
// how much sun reaches P (1 .. 0): a march toward the sun through the height map, or (Low) a few taps
// reach: how far above P's own height a caster still counts; tmax: how far the march goes. Open water takes shadows only from what
// floats on it, close: a hull, a swimmer - not a bridge deck or a car on it far above, a mast, a leaping fish, which threw
// long shadows across it (the owner, 11-23; WATER_REACH / WATER_TMAX)
// a cloud's shadow at world point w (CLOUD): two octaves of a slow noise anchored to the world, drifting
float cloudN(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + ivec2(1, 0)), f.x), mix(hash2(i + ivec2(0, 1)), hash2(i + ivec2(1, 1)), f.x), f.y); }
float cloudVis(vec2 w){ vec2 p = (w + cloud.yz) / ${CLOUD.size.toFixed(1)};
  return 1.0 - cloud.x * smoothstep(${CLOUD.lo}, ${CLOUD.hi}, cloudN(p) * 0.65 + cloudN(p * 2.7 + 13.7) * 0.35); }
float sunVis(vec3 P, ivec2 wq, float reach, float tmax){
  float sh = 1.0;
#if RAYS > 0
  float occSum = 0.0;
  vec3 side = normalize(vec3(-sunDir.y, sunDir.x, 0.0) + vec3(1e-4, 0.0, 0.0));
  float jit = (bayer4(wq) + 0.5) * STEPC;
  for (int ray = 0; ray < RAYS; ray++) {
    float rk = float(ray) - float(RAYS - 1) * 0.5;
    vec3 dir = normalize(sunDir + side * (rk * 0.035) + vec3(0.0, 0.0, rk * 0.02));
    float t = 1.5 + jit + float(ray) * 0.33, occ = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 R = P + dir * t;
      ivec2 s = ivec2(floor(R.x), floor(R.y - R.z));
      if (s.x < 0 || s.y < 0 || s.x >= isize.x || s.y >= isize.y || R.z > 700.0) break;
      vec4 b = texelFetch(tB, s, 0);
      float hz = zOf(b);
      if (hz > R.z + 1.5 && hz - R.z < 140.0 && hz - P.z < reach) {
        int f2 = flOf(b);
        // (a thin thing - a post, a person - only blocks rays that pass just behind its face)
        if ((f2 & ${F_NOCAST}) == 0 && ((f2 & ${F_THIN}) == 0 || hz - R.z < THIN_D)) { occ = max(occ, (f2 & ${F_LEAF}) != 0 ? 0.75 : 1.0); if (occ >= 1.0) break; }
      }
      t += STEPC + t * STEPG;
      if (t > min(shadowLen, tmax)) break;
    }
    occSum += occ;
  }
  sh = 1.0 - occSum / float(RAYS);
#elif CONTACT
  float occ = 0.0;
  for (int i = 1; i <= 4; i++) {
    float t = float(i * i) * 2.0 + 1.0;
    vec3 R = P + sunDir * t;
    ivec2 s = ivec2(floor(R.x), floor(R.y - R.z));
    if (s.x < 0 || s.y < 0 || s.x >= isize.x || s.y >= isize.y) break;
    vec4 b = texelFetch(tB, s, 0);
    float hz = zOf(b);
    int f2 = flOf(b);
    if (hz > R.z + 1.5 && hz - R.z < ((f2 & ${F_THIN}) != 0 ? THIN_D : 140.0) && hz - P.z < reach && (f2 & ${F_NOCAST}) == 0) occ = max(occ, 1.0 - float(i - 1) * 0.2);
  }
  sh = 1.0 - occ * 0.8;
#endif
  if (canH > 0.0 && sh > 0.0) sh *= canopyVis(P);
  return cloud.x > 0.0 && sh > 0.0 ? sh * cloudVis(worg + P.xy) : sh;
}
// the point and cone lights of this pixel's tile reaching P; on wet ground (wg) also the wobbling
// streak each light leaves below its foot
void pointLights(vec3 P, vec3 n, ivec2 q, bool wg, inout vec3 light, inout vec3 refl){
  float wy = floor((P.y + float(org.y)) / float(AP)) * float(AP);
  ivec2 tile = q / ${TILE};
  int tb = tile.x * ${TILE_K}, cnt = min(nL, int(texelFetch(tTiles, ivec2(tb, tile.y), 0).r));
  for (int j = 0; j < ${TILE_K - 1}; j++) {
    if (j >= cnt) break;
    int i = int(texelFetch(tTiles, ivec2(tb + 1 + j, tile.y), 0).r);
    vec4 lp = L[i].pos;
    vec3 v = lp.xyz - P;
    float r = lp.w, d2 = dot(v, v);
    if (d2 < r * r) {
      float d = sqrt(d2) + 1e-3;
      float a = 1.0 - d / r; a *= a;
      vec4 cn = L[i].cone;
      float nd = dot(n, v / d), w;
      if (cn.z > -1.5) {
        // a beam: soft edges across and at the lamp; low beams still light the road they graze, but
        // nothing that faces away from them
        vec2 vh = -v.xy; float dh = length(vh) + 1e-3;
        a *= smoothstep(cn.z, cn.w, dot(vh, cn.xy) / dh) * smoothstep(3.0, 18.0, dh);
        w = clamp((nd + 0.2) * 2.0, 0.0, 1.0) * (0.55 + 0.45 * max(nd, 0.0));
      } else w = max(nd, 0.0) * 0.8 + 0.2;
      light += L[i].col.rgb * (L[i].col.a * a * w);
    }
    if (wg) {
      float dx = P.x - lp.x, dy = P.y - lp.y, len = 30.0 + lp.z * 1.4;
      if (dy > -4.0 && dy < len) {
        float wob = sin(wy * 0.3927 + r * 0.37) * 1.2 + sin(wy * 1.5708) * 0.6;
        float wdt = 2.0 + max(dy, 0.0) * 0.05 + r * 0.012, ac = (dx - wob) / wdt;
        float across = exp(-ac * ac);
        if (across > 0.02) {
          float along = 1.0 - clamp(dy / len, 0.0, 1.0); along *= along;
          float dash = 0.55 + 0.45 * step(0.35, fract(wy * 0.25 + r * 0.13));
          refl += L[i].col.rgb * (L[i].col.a * across * along * dash * 0.22);
        }
      }
    }
  }
}
// ambient + sun (shadow sh) for normal n, then the surface: albedo, wet, glow, glass, rain; returns the
// display colour (filmic curve, gamma) and, in alpha, sunlit ground for the god rays
vec4 shade(vec3 alb, vec3 n, int fl, float sh, vec3 plight, vec3 refl, vec3 emi, ivec2 wq){
  bool ground = (fl & ${F_GROUND}) != 0, wg = ground && wet > 0.0;
  float lam = max(dot(n, sunDir), 0.0), direct = lam * sh;
#if BANDS
  if (bands > 0.5) { float qd = floor(direct * bands + 0.5 + bayer4(wq) * 0.6) / bands; direct = mix(direct, clamp(qd, 0.0, 1.0), bandMix); }
#endif
  vec3 amb = mix(ambGround, ambSky, n.z * 0.5 + 0.5);
  amb = mix(amb, amb * shadowTint, (1.0 - sh) * step(0.01, lam));
  vec3 light = amb + sunCol * direct + plight * ((fl & ${F_GLASS}) != 0 ? 0.35 : 1.0);
  if ((fl & ${F_LEAF}) != 0) light += sunCol * leafGlow * pow(max(dot(n.xy, sunDir.xy), 0.0), 2.0) * sh;
  if (flash > 0.0) light += flashCol * (flash * (0.35 + 0.65 * max(n.z, 0.0)));
  vec3 col = alb;
  // wet (10-24): paving darkens and shines, most in its puddles;
  // grass, earth and crops darken a little and deepen in colour, with no grey sheen over them
  float hd = (fl & ${F_LEAF}) != 0 ? 0.0 : hardOf(alb), pd = puddle(vec2(org) + gl_FragCoord.xy) * hd;
  if (wg && (fl & ${F_WATER}) == 0) { float l = dot(col, vec3(0.3, 0.59, 0.11)); col = mix(vec3(l), col, 1.0 + wet * 0.3 * (1.0 - hd)) * mix(1.0, mix(0.84, 0.66 - pd * 0.12, hd), wet); }
  vec3 lit = col * light;
  if ((fl & ${F_GLASS}) != 0) lit += ambSky * 0.12;
  if (wet > 0.0 && (fl & ${F_WET | F_GROUND}) != 0 && !inDry(vec2(wq) * float(AP))) {
    lit += ambSky * (skyRefl * wet * (0.25 + 0.75 * max(n.z, 0.0)) * 0.5 * (0.08 + hd * 0.4 + pd * 0.45));
    if (rain > 0.0 && hash2(wq + ivec2(0, int(time * 12.0) * 7919)) > 1.0 - 0.0015 * rain) lit += vec3(0.55, 0.6, 0.75) * rain;
  }
  lit += pow(emi, vec3(2.2)) * emiK + refl * (wet * (0.25 + 0.75 * hd));
  vec3 m = lit / (1.0 + lit * 0.18);
  return vec4(pow(m, vec3(1.0 / 2.2)), ground ? sh * step(0.01, lam) : 0.0);
}
`;

// lit: albedo x (ambient + sun with cast shadows + point and cone lights) + glow + wet streaks, per texel
const LIT_FS = `
layout(location=0) out vec4 o0;
${LIT_DECL}
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 A = texelFetch(tA, q, 0);
  if (A.a < 0.01) { o0 = vec4(0.0); return; }
  vec4 B = texelFetch(tB, q, 0), C = texelFetch(tC, q, 0);
  vec3 n = octDec(B.a, C.a);
  float Z = zOf(B);
  int fl = flOf(B);
  ivec2 wq = (q + org) / AP;                                       // the art pixel of the world
  vec3 P = vec3(float(q.x) + 0.5, float(q.y) + 0.5 + Z, Z);
  bool openW = openWater(fl, A.a * 255.0);
  float sh = dot(n, sunDir) > 0.0 && sunDir.z > 0.02 && shadowLen > 0.0 ? sunVis(P, wq, openW ? WATER_REACH : 140.0, openW ? WATER_TMAX : 1e4) : 1.0;
  vec3 plight = vec3(0.0), refl = vec3(0.0);
  pointLights(P, n, q, (fl & ${F_GROUND}) != 0 && wet > 0.0, plight, refl);
  vec3 alb = pow(A.rgb, vec3(2.2));
  vec2 w = (floor((worg + vec2(q)) / float(AP)) + 0.5) * float(AP);   // (its centre, world px)
  float gl = (fl & ${F_GROUND}) != 0 ? waterSurf(alb, n, fl, A.a * 255.0, w, wq) : 0.0;
  if ((fl & ${F_WATER}) != 0 && (fl & ${F_GROUND}) == 0) fallingWater(alb, w);
  o0 = shade(alb, n, fl, sh, plight, refl, C.rgb, wq);
  float gk = gl * clamp(max(sunCol.r, sunCol.g) * 0.8, 0.0, 1.0) * sh, rm = rainMarks(w, (fl & ${F_WATER}) != 0, n.z);
  if (gk + rm > 0.0 || bioGlow.b > 0.0) o0.rgb = min(o0.rgb + glintCol() * gk + vec3(rm) + bioGlow, vec3(1.0));
}`;

// Low: the lights at half resolution. lighth lights the top-left texel of each 2 x 2 block: rgb = point
// lights (sqrt of /8), a = sun visibility; second target rgb = wet streaks (sqrt of /4), a = its height.
const LIGHTH_FS = `
layout(location=0) out vec4 oL; layout(location=1) out vec4 oR;
${LIT_DECL}
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy) * 2;
  vec4 B = texelFetch(tB, q, 0), C = texelFetch(tC, q, 0);
  vec3 n = octDec(B.a, C.a);
  float Z = zOf(B);
  int fl = flOf(B);
  vec3 P = vec3(float(q.x) + 0.5, float(q.y) + 0.5 + Z, Z);
  bool openW = openWater(fl, texelFetch(tA, q, 0).a * 255.0);
  float sh = sunDir.z > 0.02 && shadowLen > 0.0 ? sunVis(P, (q + org) / AP, openW ? WATER_REACH : 140.0, openW ? WATER_TMAX : 1e4) : 1.0;
  vec3 plight = vec3(0.0), refl = vec3(0.0);
  pointLights(P, n, q, (fl & ${F_GROUND}) != 0 && wet > 0.0, plight, refl);
  oL = vec4(sqrt(clamp(plight * 0.125, 0.0, 1.0)), sh);
  oR = vec4(sqrt(clamp(refl * 0.25, 0.0, 1.0)), clamp(Z / 1020.0, 0.0, 1.0));
}`;
// compose: every texel with its own albedo, normal (sun shading) and glow, and the half-resolution light
// of the neighbouring block whose height matches its own (so lamp light does not bleed over roof edges)
const COMPOSE_FS = `
layout(location=0) out vec4 o0;
uniform sampler2D tLH, tRH;
uniform ivec2 hsize;
${LIT_DECL}
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 A = texelFetch(tA, q, 0);
  if (A.a < 0.01) { o0 = vec4(0.0); return; }
  vec4 B = texelFetch(tB, q, 0), C = texelFetch(tC, q, 0);
  vec3 n = octDec(B.a, C.a);
  float Z = zOf(B);
  int fl = flOf(B);
  ivec2 h = q / 2, pick = h;
  vec4 R = texelFetch(tRH, h, 0);
  float best = abs(R.a * 1020.0 - Z);
  if (best > 4.0) {
    ivec2 o = ivec2((q.x & 1) * 2 - 1, (q.y & 1) * 2 - 1), hm = hsize - 1;
    ivec2 c1 = clamp(h + ivec2(o.x, 0), ivec2(0), hm), c2 = clamp(h + ivec2(0, o.y), ivec2(0), hm), c3 = clamp(h + o, ivec2(0), hm);
    vec4 R1 = texelFetch(tRH, c1, 0), R2 = texelFetch(tRH, c2, 0), R3 = texelFetch(tRH, c3, 0);
    float d1 = abs(R1.a * 1020.0 - Z), d2 = abs(R2.a * 1020.0 - Z), d3 = abs(R3.a * 1020.0 - Z);
    if (d1 < best) { best = d1; pick = c1; R = R1; }
    if (d2 < best) { best = d2; pick = c2; R = R2; }
    if (d3 < best) { best = d3; pick = c3; R = R3; }
  }
  vec4 LH = texelFetch(tLH, pick, 0);
  vec3 alb = pow(A.rgb, vec3(2.2));
  vec2 w = (floor((worg + vec2(q)) / float(AP)) + 0.5) * float(AP);
  ivec2 wq = (q + org) / AP;
  float gl = (fl & ${F_GROUND}) != 0 ? waterSurf(alb, n, fl, A.a * 255.0, w, wq) : 0.0;
  if ((fl & ${F_WATER}) != 0 && (fl & ${F_GROUND}) == 0) fallingWater(alb, w);
  o0 = shade(alb, n, fl, LH.a, LH.rgb * LH.rgb * 8.0, R.rgb * R.rgb * 4.0, C.rgb, wq);
  float gk = gl * clamp(max(sunCol.r, sunCol.g) * 0.8, 0.0, 1.0) * LH.a, rm = rainMarks(w, (fl & ${F_WATER}) != 0, n.z);
  if (gk + rm > 0.0 || bioGlow.b > 0.0) o0.rgb = min(o0.rgb + glintCol() * gk + vec3(rm) + bioGlow, vec3(1.0));
}`;

// bloom source at half size: glow + whatever is brighter than the threshold
const EXTRACT_FS = `#version 300 es
precision highp float; precision highp sampler2D;
layout(location=0) out vec4 o;
uniform sampler2D tLit, tC; uniform vec2 fullTex, maxUV; uniform float bloomThr, emiK;
void main(){
  vec2 uv = min(gl_FragCoord.xy * 2.0 / fullTex, maxUV);
  vec3 lit = texture(tLit, uv).rgb, e = texture(tC, uv).rgb;
  vec3 glow = pow(e, vec3(2.2)) * emiK;
  o = vec4(pow(glow, vec3(1.0 / 2.2)) + max(lit - bloomThr, 0.0) * 0.6, 1.0);
}`;

// separable 5-tap gaussian (light.js); scale = source px per target px (2 when downsampling)
const BLUR_FS = `#version 300 es
precision highp float; precision highp sampler2D;
layout(location=0) out vec4 o;
uniform sampler2D src; uniform vec2 srcTex, dir, maxUV; uniform float scale;
void main(){
  vec2 uv = gl_FragCoord.xy * scale / srcTex, d = dir / srcTex;
  vec4 s = texture(src, min(uv, maxUV)) * 0.227;
  s += texture(src, min(uv + d * 1.385, maxUV)) * 0.316; s += texture(src, min(uv - d * 1.385, maxUV)) * 0.316;
  s += texture(src, min(uv + d * 3.231, maxUV)) * 0.070; s += texture(src, min(uv - d * 3.231, maxUV)) * 0.070;
  o = s;
}`;

// god rays and the fog at quarter size. r: sunlit ground smeared toward the sun over shade (High, Ultra, a low sun).
// g: the canopy's beams - up the air over this pixel, the share of points whose way to the sun is through a gap in the
// crowns. b, a: the fog's two layers on the world, drifting with the air (fogD: wind.js air; task #387): b the low
// banks (~24 px up) with clear ground between, billowing at their edges, thicker over water and in the woods; a the
// wisps aloft (~72 px), thin streaks in patches drifting twice as fast. The noise repeats over 8192 px (as the origin).
const SHAFT_FS = (T) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define SMEAR ${T.shafts}
#define BEAMN ${T.rays > 1 ? 14 : T.rays > 0 ? 11 : 8}
#define FOGQ ${T.half ? 1 : 2}
layout(location=0) out vec4 o;
uniform sampler2D tLit, tB; uniform vec2 fullTex, maxUV, sdir; uniform float slen, smear, fogOn; uniform ivec2 org;
uniform vec3 sunDir; uniform vec2 worg; uniform vec4 fogD;
${GLSL_COMMON}
${CANOPY_GLSL}
// value noise repeating over P px, per cells across it (whole numbers, x and y)
float pnz(vec2 w, vec2 per, float P){
  vec2 g = w * per / P, i = floor(g), f = g - i, a = mod(i, per), b = mod(i + 1.0, per); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(ivec2(a)), hash2(ivec2(b.x, a.y)), f.x), mix(hash2(ivec2(a.x, b.y)), hash2(ivec2(b)), f.x), f.y);
}
void main(){
  vec2 p = gl_FragCoord.xy * 4.0;
  float j = hash2(ivec2(gl_FragCoord.xy) + org / 4), acc = 0.0, beam = 0.0;
#if SMEAR
  if (smear > 0.0) {
    float ws = 0.0;
    for (int i = 0; i < 24; i++) {
      float t = (float(i) + j) / 24.0, w = 1.0 - t * 0.7;
      acc += texture(tLit, min((p + sdir * (t * slen)) / fullTex, maxUV)).a * w; ws += w;
    }
    float here = texture(tLit, min(p / fullTex, maxUV)).a;
    acc = acc / ws * (1.0 - 0.8 * here);
  }
#endif
  if (canH > 0.0 && sunDir.z > 0.04) {
    vec2 q = min(p, fullTex * maxUV);
    float z0 = zOf(texelFetch(tB, ivec2(q), 0)), z1 = canH;
    if (z1 > z0 + 4.0) {
      for (int i = 0; i < BEAMN; i++) {
        float z = mix(z0, z1, (float(i) + j) / float(BEAMN)), d;
        vec2 a = worg + vec2(q.x, q.y + z);                              // the air at height z over this pixel
        float cov = canopyCover(a + sunDir.xy * ((canH - z) / sunDir.z), d);
        beam += (1.0 - cov) * smoothstep(0.08, 0.45, d);                 // (through a gap, not round the edge)
      }
      beam *= (z1 - z0) / (float(BEAMN) * canH);
    }
  }
  float lo = 0.0, hi = 0.0;
  if (fogOn > 0.0) {
    vec2 w = p + vec2(org), d = w + vec2(0.0, 24.0) - fogD.xy, h = w + vec2(0.0, 72.0) - fogD.zw;
    float puff = pnz(w + vec2(0.0, 24.0) - mod(fogD.xy * 0.5, 4096.0), vec2(32.0, 40.0), 4096.0);   // (cells 128 x 102 px)
#if FOGQ > 1
    puff = puff * 0.72 + pnz(d + vec2(311.0, 97.0), vec2(128.0, 160.0), 8192.0) * 0.28;              // (64 x 51)
#endif
    // (the banks' edges pushed about by the puffs: billows, not round blobs)
    lo = smoothstep(0.42, 0.74, pnz(d + (puff - 0.5) * vec2(200.0, 110.0), vec2(16.0, 24.0), 8192.0) * 0.66 + puff * 0.34);   // (banks 512 x 341)
    int f = flOf(texelFetch(tB, ivec2(min(p, fullTex * maxUV)), 0));
    lo = min(1.0, lo * ((f & ${F_WATER}) != 0 ? 1.4 : (f & ${F_LEAF}) != 0 ? 1.2 : 1.0));
    // the wisps: thin streaks along the ridges of a stretched noise, bent by a slow one, only in patches
    float m = pnz(h + vec2(4096.0, 2048.0), vec2(8.0, 16.0), 8192.0), s = pnz(h + vec2(0.0, (m - 0.5) * 150.0), vec2(32.0, 192.0), 8192.0);   // (patches 1024 x 512, streaks 256 x 43)
    hi = smoothstep(0.66, 0.95, 1.0 - abs(s * 2.0 - 1.0)) * smoothstep(0.38, 0.7, m);
  }
  o = vec4(acc, beam, lo, hi);
}`;

// final: wet reflections, god rays, fog, bloom, lightning, haze, grade
const FINAL_FS = `
layout(location=0) out vec4 o;
uniform sampler2D tLit, tB, tBH, tBQ, tSh;
uniform vec2 halfTex, quarterTex, maxUVh, maxUVq;
uniform ivec2 org;
uniform vec4 view;
uniform float wet, reflK, bloomK, haze, sat, contrast, time, fog, fogH, flash, shaftK, beamK, moteK, useBH, useBQ;
uniform vec3 hazeCol, lift, gain, fogCol, flashCol, shaftCol;
${GLSL_COMMON}
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 L0 = texelFetch(tLit, q, 0);
  vec3 c = L0.rgb;
  vec4 b = texelFetch(tB, q, 0);
  int fl = flOf(b); float Z = zOf(b);
#if REFL > 0
  // wet ground mirrors what stands on it: the mirrored view ray from this ground texel climbs t px while
  // it moves 2t rows up the screen; the first standing texel at least that tall is what it sees (so a
  // lamp's image hangs below its foot, a car's below the car), softened by the bloom, rippled by rain.
  // Open water mirrors what stands in and beside it in any weather.
  float rk = (fl & ${F_WATER}) != 0 ? max(wet * reflK, 0.5) : wet * reflK * hardOf(pow(c, vec3(2.2))) * (0.2 + 0.8 * puddle(vec2(q + org)));   // (a mirror in the puddles; grass and earth hardly)
  if (rk > 0.0 && (fl & ${F_GROUND}) != 0) {
    float wy = float((q.y + org.y) / AP * AP);
    float wob = (sin(wy * 0.7854 + time * 3.14159) * 0.6 + sin(wy * 1.5708) * 0.4) * ((fl & ${F_WATER}) != 0 ? 1.6 : 1.0);
    for (int k = 1; k <= REFL; k++) {
      float t = float(k) * REFLSTEP;
      ivec2 sq = ivec2(int(float(q.x) + wob * t * 0.06), q.y - int(2.0 * t));
      if (sq.y < 0) break;
      vec4 sb = texelFetch(tB, sq, 0);
      if (zOf(sb) + 0.5 < t + Z || (flOf(sb) & ${F_GROUND | F_AIR}) != 0) continue;   // (birds in the air leave no image)
      vec2 hu = (vec2(sq) + 0.5) * 0.5 / halfTex;
      vec3 bb = texelFetch(tLit, sq, 0).rgb * 0.42 + (useBH > 0.5 ? texture(tBH, min(hu, maxUVh)).rgb : texture(tBQ, min(hu * halfTex / (2.0 * quarterTex), maxUVq)).rgb) * 1.1;
      c += bb * ((1.0 - t / (float(REFL) * REFLSTEP + 8.0)) * rk);
      break;
    }
  }
#endif
  if (shaftK > 0.0 || beamK > 0.0) {
    vec2 sv = texture(tSh, min(gl_FragCoord.xy * 0.25 / quarterTex, maxUVq)).rg;
    float bm = clamp(sv.g * 4.5, 0.0, 1.0);                          // (the beams stand out of the haze between)
    c += (sv.r * shaftK + (bm * bm * 0.6 + bm * 0.15) * beamK) * shaftCol;
    // dust in the beams: specks drifting down through the light, glinting now and then (2 px, on the world)
    if (sv.g > 0.03) {
      vec2 wp = vec2(q + org) + vec2(sin(time * 0.23) * 9.0 + time * 1.5, -time * 6.0);
      vec2 m = mod(wp, 12.0);
      float hh = hash2(ivec2(floor(wp / 12.0)) + ivec2(71, 13));
      if (hh > 0.9 && m.x < 2.0 && m.y < 2.0) c += shaftCol * (sv.g * beamK * 5.0 * max(0.0, 0.4 + 0.6 * sin(time * (1.3 + hh * 4.0) + hh * 60.0)));
    }
  }
  // dust on the air in the low sun over growing ground (woods, meadows, parks): a few one-pixel specks drifting on
  // the breeze and glinting now and then, seen only where the sunlight reaches the ground (the lit alpha)
  if (moteK > 0.0 && L0.a > 0.0) {
    vec2 wp = vec2(q + org) / float(AP) + vec2(time * 2.2 + sin(time * 0.29) * 5.0, sin(time * 0.17) * 3.0 - time * 0.9);
    vec2 cell = floor(wp / 9.0), m = wp - cell * 9.0;
    ivec2 ci = ivec2(cell);
    float hh = hash2(ci + ivec2(37, 11));
    if (hh > 0.955) {
      vec2 at = vec2(hash2(ci + ivec2(3, 59)), hash2(ci + ivec2(83, 7))) * 7.0;
      float sz = hh > 0.99 ? 2.0 : 1.0;
      if (m.x >= at.x && m.x < at.x + sz && m.y >= at.y && m.y < at.y + sz) {
        float tw = 0.5 + 0.5 * sin(time * (0.7 + hh * 9.0) + hh * 80.0);
        c += shaftCol * (moteK * L0.a * (0.18 + 0.5 * tw * tw));
      }
    }
  }
  if (fog > 0.0) {
    // the fog's layers (SHAFT_FS b, a: soft at a quarter of the size) over what stands here: the low fog hugs the
    // ground and thins up to fogH, the wisps float at about 72 px - a roof or a treetop above them stands clear -
    // over the faintest veil; clear ground between the banks. Lights glow in it (wide bloom).
    // (10-24, the owner: the map washed grey) thinner round you, thicker and darker toward the view's edges (e)
    vec2 fv = texture(tSh, min(gl_FragCoord.xy * 0.25 / quarterTex, maxUVq)).ba, sv = (gl_FragCoord.xy - view.xy) / max(view.zw, vec2(1.0)) - 0.5;
    float low = exp(-Z / fogH), e = smoothstep(0.12, 0.62, length(sv * vec2(1.0, 1.3)));
    float f = clamp(fog * (low * (0.05 + fv.x * 0.6) + fv.y * 0.28 * smoothstep(110.0, 50.0, Z)) * (0.5 + 0.8 * e), 0.0, 0.78);
    vec3 lit = useBQ > 0.5 ? texture(tBQ, min(gl_FragCoord.xy * 0.25 / quarterTex, maxUVq)).rgb * 1.1 : vec3(0.0);
    c = mix(c, (fogCol + lit) * (1.0 - 0.3 * e), f);
  }
  vec3 bl = vec3(0.0);
  if (useBH > 0.5) bl += texture(tBH, min(gl_FragCoord.xy * 0.5 / halfTex, maxUVh)).rgb * 0.6;
  if (useBQ > 0.5) bl += texture(tBQ, min(gl_FragCoord.xy * 0.25 / quarterTex, maxUVq)).rgb * 0.8;
  c += bl * (bloomK * (1.0 + fog * 0.8));
  if (flash > 0.0) c += flashCol * (flash * 0.1);
  float sy = clamp((gl_FragCoord.y - view.y) / max(view.w, 1.0), 0.0, 1.0);
  c = mix(c, hazeCol, haze * (0.65 + 0.35 * (1.0 - sy)));
  c = c * gain + lift;
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(l), c, sat);
  c = (c - 0.5) * contrast + 0.5;
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// ---- the lighting passes ------------------------------------------------------------------------------
export class LightGame {
  // gl: the engine's context; tri: a VAO holding the full-screen triangle at attribute 0
  constructor(gl, tri) {
    this.gl = gl; this.tri = tri;
    this.progs = new Map(); this.ti = 2; this.T = LIGHT_TIERS[2]; this.ap = 1;   // (ap: set by the engine before the first program)
    this.cw = 0; this.ch = 0; this.texs = []; this.fbos = [];
    this.sd = new Float32Array(3); this.rays = {};
    // (a texel of nothing for the canopy's unit when there's no canopy in view: never a texture being drawn to)
    this.tNone = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tNone);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  setTier(i) { this.ti = Math.max(0, Math.min(3, i | 0)); this.T = LIGHT_TIERS[this.ti]; }
  prog(name) {
    const key = name + this.ti;
    let p = this.progs.get(key);
    if (p) return p;
    const gl = this.gl, H = HEAD(this.T, this.ap);
    if (name === 'lit') p = glProgram(gl, TRI_VS, H + LIT_FS, ['p'], { tA: 0, tB: 1, tC: 2, tTiles: 3, tCan: 6 }, { Lights: 0 });
    else if (name === 'lighth') p = glProgram(gl, TRI_VS, H + LIGHTH_FS, ['p'], { tA: 0, tB: 1, tC: 2, tTiles: 3, tCan: 6 }, { Lights: 0 });
    else if (name === 'compose') p = glProgram(gl, TRI_VS, H + COMPOSE_FS, ['p'], { tA: 0, tB: 1, tC: 2, tTiles: 3, tLH: 4, tRH: 5, tCan: 6 }, { Lights: 0 });
    else if (name === 'final') p = glProgram(gl, TRI_VS, H + FINAL_FS, ['p'], { tLit: 0, tB: 1, tBH: 2, tBQ: 3, tSh: 4 });
    else if (name === 'extract') p = glProgram(gl, TRI_VS, EXTRACT_FS, ['p'], { tLit: 0, tC: 1 });
    else if (name === 'blur') p = glProgram(gl, TRI_VS, BLUR_FS, ['p'], { src: 0 });
    else p = glProgram(gl, TRI_VS, SHAFT_FS(this.T), ['p'], { tLit: 0, tB: 1, tCan: 6 });
    this.progs.set(key, p);
    return p;
  }
  // compile the current tier's programs now (avoids a hitch on the first frame)
  warm() { for (const n of this.T.half ? ['lighth', 'compose', 'blur', 'shaft', 'final'] : ['lit', 'extract', 'blur', 'shaft', 'final']) this.prog(n); }
  // targets for a scene capacity of cw x ch texels (kept until a bigger one is needed)
  ensure(cw, ch) {
    if (cw === this.cw && ch === this.ch) return;
    this.free();
    const gl = this.gl;
    this.cw = cw; this.ch = ch;
    this.hw = Math.ceil(cw / 2); this.hh = Math.ceil(ch / 2); this.qw = Math.ceil(cw / 4); this.qh = Math.ceil(ch / 4);
    this.tLit = glTex(gl, cw, ch, true);
    this.tHA = glTex(gl, this.hw, this.hh, true); this.tHB = glTex(gl, this.hw, this.hh, true);
    this.tQA = glTex(gl, this.qw, this.qh, true); this.tQB = glTex(gl, this.qw, this.qh, true);
    this.tSA = glTex(gl, this.qw, this.qh, true); this.tSB = glTex(gl, this.qw, this.qh, true);
    this.texs = [this.tLit, this.tHA, this.tHB, this.tQA, this.tQB, this.tSA, this.tSB];
    [this.fLit, this.fHA, this.fHB, this.fQA, this.fQB, this.fSA, this.fSB] = this.fbos = this.texs.map((t) => glFbo(gl, [t]));
    this.fHAB = glFbo(gl, [this.tHA, this.tHB]); this.fbos.push(this.fHAB);
    this.tx = Math.ceil(cw / TILE); this.ty = Math.ceil(ch / TILE);
    this.tTiles = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tTiles);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, this.tx * TILE_K, this.ty);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.tileData = new Uint8Array(this.tx * TILE_K * this.ty);
  }
  bytes() { return (this.cw * this.ch + 2 * this.hw * this.hh + 4 * this.qw * this.qh) * 4 + (this.tileData ? this.tileData.length : 0); }
  free() {
    const gl = this.gl;
    for (const t of this.texs) gl.deleteTexture(t);
    for (const f of this.fbos) gl.deleteFramebuffer(f);
    if (this.tTiles) gl.deleteTexture(this.tTiles);
    this.texs = []; this.fbos = []; this.tTiles = null; this.tileData = null; this.cw = this.ch = 0;
  }
  // bin the frame's lights (U: the packed uniform buffer, scene coordinates, best first) into tiles of a
  // w x h scene; a light covers the screen rows its sphere can reach (and its wet streak below it)
  bin(U, m, w, h, wet) {
    const tx = Math.ceil(w / TILE), ty = Math.ceil(h / TILE), D = this.tileData, stride = this.tx * TILE_K;
    for (let y = 0; y < ty; y++) for (let x = 0, i = y * stride; x < tx; x++, i += TILE_K) D[i] = 0;
    for (let k = 0; k < m; k++) {
      const o = k * LIGHT_FLOATS, lx = U[o], ly = U[o + 1], lz = U[o + 2], r = U[o + 3];
      let x0 = lx - r, x1 = lx + r, y0 = ly - lz - 2 * r, y1 = ly + r;
      if (wet) { const len = 30 + lz * 1.4, hw = 8 + len * 0.15 + r * 0.04; x0 = Math.min(x0, lx - hw); x1 = Math.max(x1, lx + hw); y0 = Math.min(y0, ly - 4); y1 = Math.max(y1, ly + len); }
      const a = Math.max(0, Math.floor(x0 / TILE)), b = Math.min(tx - 1, Math.floor(x1 / TILE)), c = Math.max(0, Math.floor(y0 / TILE)), d = Math.min(ty - 1, Math.floor(y1 / TILE));
      for (let yy = c; yy <= d; yy++) for (let xx = a, i = yy * stride + a * TILE_K; xx <= b; xx++, i += TILE_K) { const n = D[i]; if (n < TILE_K - 1) { D[i + 1 + n] = k; D[i] = n + 1; } }
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tTiles);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, stride, ty, gl.RED_INTEGER, gl.UNSIGNED_BYTE, D);
  }
  dispose() { this.free(); for (const p of this.progs.values()) this.gl.deleteProgram(p.p); this.progs.clear(); if (this.tNone) this.gl.deleteTexture(this.tNone); this.tNone = null; }
  bind(unit, t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }
  blur(src, srcW, srcH, usedW, usedH, fbo, w, h, dx, dy, scale) {
    const gl = this.gl, p = this.prog('blur');
    gl.useProgram(p.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h);
    this.bind(0, src);
    gl.uniform2f(p.u.srcTex, srcW, srcH); gl.uniform2f(p.u.maxUV, (usedW - 0.5) / srcW, (usedH - 0.5) / srcH);
    gl.uniform2f(p.u.dir, dx, dy); gl.uniform1f(p.u.scale, scale);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  litUniforms(u, S, P, w, h, wet, flash) {
    const gl = this.gl;
    gl.uniform2i(u.isize, w, h); gl.uniform2i(u.org, S.org[0], S.org[1]);
    gl.uniform3fv(u.sunDir, this.sd); gl.uniform3fv(u.sunCol, pv(P, 'sunCol')); gl.uniform3fv(u.ambSky, pv(P, 'ambSky')); gl.uniform3fv(u.ambGround, pv(P, 'ambGround'));
    gl.uniform3fv(u.shadowTint, pv(P, 'shadowTint')); gl.uniform3fv(u.flashCol, pv(P, 'flashCol'));
    gl.uniform1f(u.shadowLen, Math.min(pv(P, 'shadowLen'), this.T.reach)); gl.uniform1f(u.bands, pv(P, 'bands')); gl.uniform1f(u.bandMix, pv(P, 'bandMix'));
    gl.uniform1f(u.wet, wet); gl.uniform1f(u.emiK, pv(P, 'emiK')); gl.uniform1f(u.leafGlow, pv(P, 'leafGlow')); gl.uniform1f(u.time, S.time % 4096);
    gl.uniform1f(u.flash, flash); gl.uniform1f(u.rain, pv(P, 'rain') * Math.min(1, wet * 1.5)); gl.uniform1f(u.skyRefl, pv(P, 'skyRefl'));
    gl.uniform1i(u.nL, S.nL);
    if (u.worg) gl.uniform2f(u.worg, S.worg ? S.worg[0] : 0, S.worg ? S.worg[1] : 0);
    if (u.dryR) { const d = S.dry; gl.uniform4f(u.dryR, d ? d[0] : 0, d ? d[1] : 0, d ? d[2] : 0, d ? d[3] : 0); }
    if (u.wind4) { const W = S.wind; gl.uniform4f(u.wind4, W ? W[0] : 0.1, W ? W[1] : 0.3, W ? W[2] : 1, W ? W[3] : 0); }
    if (u.bio) gl.uniform2f(u.bio, S.bio ? S.bio[0] : 0, S.bio ? S.bio[1] : 0);
    if (u.cloud) { const d = (S.time * CLOUD.speed) % 1048576; gl.uniform3f(u.cloud, S.clouds === false ? 0 : pv(P, 'cloud'), d * CLOUD.dir[0], d * CLOUD.dir[1]); }
    this.canUniforms(u, S.can, S.air);
  }
  canUniforms(u, c, air) {
    const gl = this.gl;
    if (u.canH) gl.uniform1f(u.canH, c ? c.hc : 0);
    if (u.canO && c) gl.uniform4f(u.canO, c.x0, c.y0, 1 / (c.w * c.cell), 1 / (c.h * c.cell));
    if (u.canD) gl.uniform2f(u.canD, air ? air[0] : 0, air ? air[1] : 0);
  }
  // S: { A, B, C: scene textures; w, h: used size; preset; wet; time; flash; nL; ubo; org: [x, y] (origin
  //      mod 8192); view: [x, y, w, h] (the visible rectangle in scene texels); out: framebuffer for the
  //      final image (w x h); mark(name): optional timing hook }
  render(S) {
    const gl = this.gl, T = this.T, P = S.preset, w = S.w, h = S.h, cw = this.cw, ch = this.ch;
    gl.bindVertexArray(this.tri);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    // ---- lit: per texel, or (Low) lights at half size then composed per texel
    const sd = pv(P, 'sunDir'), sl = Math.hypot(sd[0], sd[1], sd[2]) || 1, SD = this.sd;
    SD[0] = sd[0] / sl; SD[1] = sd[1] / sl; SD[2] = sd[2] / sl;
    const wet = Math.max(pv(P, 'wet'), S.wet || 0), flash = Math.max(pv(P, 'flash'), S.flash || 0), fog = Math.max(pv(P, 'fog'), S.fog || 0);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), qw = Math.ceil(w / 4), qh = Math.ceil(h / 4);
    this.bind(0, S.A); this.bind(1, S.B); this.bind(2, S.C); this.bind(3, this.tTiles); this.bind(6, S.can && S.canTex ? S.canTex : this.tNone);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, S.ubo);
    let p, u;
    if (T.half) {
      p = this.prog('lighth');
      gl.useProgram(p.p); this.litUniforms(p.u, S, P, w, h, wet, flash);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fHAB); gl.viewport(0, 0, hw, hh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      p = this.prog('compose');
      gl.useProgram(p.p); this.litUniforms(p.u, S, P, w, h, wet, flash); gl.uniform2i(p.u.hsize, hw, hh);
      this.bind(4, this.tHA); this.bind(5, this.tHB);
    } else { p = this.prog('lit'); gl.useProgram(p.p); this.litUniforms(p.u, S, P, w, h, wet, flash); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fLit); gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (S.mark) S.mark('lit');
    // ---- bloom: extract at half size, blur at half (full) and quarter size
    const bloomK = T.bloom ? pv(P, 'bloomK') : 0;
    let useBH = 0, useBQ = 0;
    if (bloomK > 0 || T.refl) {
      p = this.prog('extract'); u = p.u;
      gl.useProgram(p.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fHA); gl.viewport(0, 0, hw, hh);
      this.bind(0, this.tLit); this.bind(1, S.C);
      gl.uniform2f(u.fullTex, cw, ch); gl.uniform2f(u.maxUV, (w - 0.5) / cw, (h - 0.5) / ch);
      gl.uniform1f(u.bloomThr, pv(P, 'bloomThr')); gl.uniform1f(u.emiK, pv(P, 'emiK'));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (T.bloom >= 2) {
        this.blur(this.tHA, this.hw, this.hh, hw, hh, this.fHB, hw, hh, 1, 0, 1);
        this.blur(this.tHB, this.hw, this.hh, hw, hh, this.fHA, hw, hh, 0, 1, 1);
        useBH = 1;
      }
      this.blur(this.tHA, this.hw, this.hh, hw, hh, this.fQB, qw, qh, 1, 0, 2);
      this.blur(this.tQB, this.qw, this.qh, qw, qh, this.fQA, qw, qh, 0, 1, 1);
      this.blur(this.tQA, this.qw, this.qh, qw, qh, this.fQB, qw, qh, 1, 0, 1);
      this.blur(this.tQB, this.qw, this.qh, qw, qh, this.fQA, qw, qh, 0, 1, 1);
      useBQ = 1;
      if (S.mark) S.mark('bloom');
    }
    // ---- god rays: the low sun's over sunlit ground (High, Ultra) and, on every tier, the beams coming down
    // through the redwood canopy. Only when the sun is low and really shining - from just after sunrise until it is
    // well up, and again from late afternoon through golden hour - each eased in and out with the sun's height and
    // strength, and over a few seconds (easeRays), so they never pop on or off. They come from where the sun is now
    // (SD: its place moves with the clock). Dust drifts in the low sun over growing ground.
    const can = !!(S.can && S.canTex), R = easeRays(this.raysE || (this.raysE = { shaftK: 0, beamK: 0, moteK: 0 }), godRays(P, SD[2], T.shafts, can, wet, fog, this.rays), this.raysT === undefined ? 0 : S.time - this.raysT);
    this.raysT = S.time;
    // (what is too faint to see isn't drawn: under 1/255 at full sun)
    const shaftK = T.shafts && R.shaftK > 0.002 ? R.shaftK : 0, beamK = can && R.beamK > 0.002 ? R.beamK : 0, moteK = R.moteK > 0.002 ? R.moteK : 0, sc = pv(P, 'sunCol');
    // the fog's layers come from the same pass (SHAFT_FS b, a), drifting with the air (wind.js air) and twice that
    const fogK = fog > 0.004 ? fog : 0;
    if (shaftK > 0 || beamK > 0 || fogK > 0) {
      const ux = SD[0], uy = SD[1] - SD[2], ul = Math.hypot(ux, uy) || 1;
      p = this.prog('shaft'); u = p.u;
      gl.useProgram(p.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fSA); gl.viewport(0, 0, qw, qh);
      this.bind(0, this.tLit); this.bind(1, S.B); this.bind(6, S.can && S.canTex ? S.canTex : this.tNone);
      gl.uniform2f(u.fullTex, cw, ch); gl.uniform2f(u.maxUV, (w - 0.5) / cw, (h - 0.5) / ch);
      gl.uniform2f(u.sdir, -ux / ul, -uy / ul); gl.uniform1f(u.slen, Math.min(480, 200 / SD[2] * ul)); gl.uniform2i(u.org, S.org[0], S.org[1]);
      if (u.smear) gl.uniform1f(u.smear, shaftK > 0 ? 1 : 0);
      if (u.sunDir) gl.uniform3fv(u.sunDir, SD);
      if (u.worg) gl.uniform2f(u.worg, S.worg ? S.worg[0] : 0, S.worg ? S.worg[1] : 0);
      this.canUniforms(u, beamK > 0 ? S.can : null, S.air);
      const A = S.air, ax = A ? A[0] : 0, ay = A ? A[1] : 0;
      gl.uniform1f(u.fogOn, fogK > 0 ? 1 : 0); gl.uniform4f(u.fogD, ax, ay, (ax * 2) % 8192, (ay * 2) % 8192);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.blur(this.tSA, this.qw, this.qh, qw, qh, this.fSB, qw, qh, 1, 0, 1);
      this.blur(this.tSB, this.qw, this.qh, qw, qh, this.fSA, qw, qh, 0, 1, 1);
      if (S.mark) S.mark('shafts');
    }
    // ---- final
    p = this.prog('final'); u = p.u;
    gl.useProgram(p.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.out); gl.viewport(0, 0, w, h);
    this.bind(0, this.tLit); this.bind(1, S.B); this.bind(2, this.tHA); this.bind(3, this.tQA); this.bind(4, this.tSA);
    gl.uniform2f(u.halfTex, this.hw, this.hh); gl.uniform2f(u.quarterTex, this.qw, this.qh);
    gl.uniform2f(u.maxUVh, (hw - 0.5) / this.hw, (hh - 0.5) / this.hh); gl.uniform2f(u.maxUVq, (qw - 0.5) / this.qw, (qh - 0.5) / this.qh);
    gl.uniform2i(u.org, S.org[0], S.org[1]); gl.uniform4f(u.view, S.view[0], S.view[1], S.view[2], S.view[3]);
    gl.uniform1f(u.wet, wet); gl.uniform1f(u.reflK, pv(P, 'reflK')); gl.uniform1f(u.bloomK, bloomK); gl.uniform1f(u.haze, pv(P, 'haze'));
    gl.uniform1f(u.sat, pv(P, 'sat')); gl.uniform1f(u.contrast, pv(P, 'contrast')); gl.uniform1f(u.time, S.time % 4096);
    gl.uniform1f(u.fog, fogK); gl.uniform1f(u.fogH, pv(P, 'fogH')); gl.uniform1f(u.flash, flash); gl.uniform1f(u.shaftK, shaftK); gl.uniform1f(u.beamK, beamK); gl.uniform1f(u.moteK, moteK);
    gl.uniform1f(u.useBH, useBH); gl.uniform1f(u.useBQ, useBQ);
    gl.uniform3fv(u.hazeCol, pv(P, 'hazeCol')); gl.uniform3fv(u.lift, pv(P, 'lift')); gl.uniform3fv(u.gain, pv(P, 'gain'));
    // the fog is lit by the sky: by day the preset's colour, after dark a dim haze (the lamps' glow in it comes
    // from the bloom), so a misty night stays a night instead of turning grey
    const sm = Math.max(sc[0], sc[1], sc[2], 1e-3), fc = pv(P, 'fogCol'), as = pv(P, 'ambSky');
    const fk = Math.min(1, (luma3(as) + luma3(sc) * Math.max(0, SD[2]) * 0.5) * 2.4);
    gl.uniform3f(u.fogCol, fc[0] * fk, fc[1] * fk, fc[2] * fk); gl.uniform3fv(u.flashCol, pv(P, 'flashCol'));
    gl.uniform3f(u.shaftCol, sc[0] / sm * 0.55, sc[1] / sm * 0.55, sc[2] / sm * 0.55);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (S.mark) S.mark('final');
  }
}
