// Art v2 in the game: the WebGL2 world renderer (GPU engine). It composes the frame's G-buffer from
// static chunk textures and sprite atlases with a per-pixel depth test on height, lights it with the
// game-mode Lighter (lightgame.js) and presents it to the canvas at zoom * DPR with sharp sampling.
// Contract: docs/art-v2/GAME-RENDERER.md ("Frame", "Quality tiers").
//
// ---- Engine implementation notes ---------------------------------------------------------------------
// API (as specified, plus a few extras marked +):
//   Art2Engine.create(canvas, {quality 0..3, lowMem, profile+, moreChunks+ (slots past the tier's; < 0: fewer), halfLight+}) -> engine | null (no WebGL2 / MRT / limits)
//   setQuality(q)  resize(cssW, cssH, dpr)  onContextLost(cb)  stats()  dispose()
//   hasChunk(cx, cy) (true only for baked chunks)  uploadChunk(cx, cy, g)  setChunkFallback(cx, cy, src)
//   dropChunk(cx, cy)  chunkKeys() ('cx,cy' of every resident chunk, baked or fallback)
//   +hasFallback(cx, cy)  +reserveChunks(n) (at least n slots: the cap grows to fit the view, up to 32)
//   +chunkCap() (the slots it will keep now)
//   hasSprite(key)  uploadSprite(key, g) -> bool  uploadSpriteFromCanvas(key, canvas, ax, ay, opts) -> bool
//   +dropSprite(key)  +spriteInfo(key) -> {w, h, ax, ay} (read only)
//   - uploadChunk g.under (optional RGBA8, 768^2): the chunk before its buildings (rgb) + the local number of
//     the building on top (alpha), g.blds [[building index, ...]] per local number; beginFrame f.fades: a Map
//     building index -> 0..1 fades those whole buildings (smoothly, to a ghost: GHOST; < 0 a thin one, GHOST_THIN);
//     +f.clear (Float32Array 16): up to four clear spaces in them [x, y, radius, strength] round figures (whatever is
//     behind a fading part draws through it, the ghost laid over it: GHOST_FS).
//   beginFrame(f) -> bool  drawSprite(key, x, y, z0, o) -> bool  drawDecal(key, x, y, angle, alpha, +z0, +zt)
//   (drawDecal zt: px over its ground it also covers - a field's rows over the crop standing on it, farmart.js)
//   (drawSprite o.win: the world y of a building front's base line - the sprite is a figure seen through that front's
//   glass: a flat card 2 px behind the front, shown where the chunk's texel is glass (F_GLASS sinks GLASS_SINK px for the
//   depth test) and nowhere else on it; nothing of it under the base line. host.js _atWindow)
//   (drawSprite o.under: a height its depth test never goes past - a boat under a bridge, hidden by any deck over it
//   while the water round it never covers it; its own heights still light it)
//   addLight(L)  endFrame()
//   - uploadChunk / uploadSprite also take pre-packed planes {w, h, ax, ay, p0, p1, p2} (gbuf.js packGBuf,
//     e.g. packed in a worker); a plain GBuf is packed on the main thread (~10-15 ms per chunk).
//   - setChunkFallback is a no-op when the chunk is baked or already shows that same source object
//     (call it every frame until the bake lands; dropChunk first to force a refresh of a redrawn canvas).
//   - drawSprite returns false when the sprite is not resident (upload it, draw next frame) and snaps the
//     sprite to the art grid (whole art pixels of the world). o.alpha < 1 is an ordered-dither fade (a G-buffer
//     cannot blend), in whole art pixels.
//   - o.shadow === false stops the sprite casting a shadow; o.flash whitens it and adds glow; o.air marks it as
//     up in the air (birds: no mirror image in wet ground or water). o.xray: what hides it is outlined over the frame;
//     o.xrayTop (px over z0): only what stands taller than that hides it - a tank's hull under its own turret (a sprite
//     of its own) is not hidden by it (10-24).
//   - f.wet / f.flash / f.fog (optional) raise the preset's wet, lightning flash and fog; f.air (render/flora/wind.js
//     air: how far the air has carried things - the canopy's leaf clumps, the fog), f.bio (the sea's sparkle tonight:
//     render/atmos.js bioAt).
//   - onContextLost(cb): cb('lost') on loss, cb('restored') once rebuilt (every chunk and sprite must be
//     uploaded again: has* return false), cb('failed') if the rebuild fails.
//   - The WebGL2 context also asks for depth: false, stencil: false (the engine owns its depth buffer).
// Packing (gbuf.js packGBuf): three RGBA8 planes per texel, 12 bytes instead of 15:
//   A [albedo rgb, coverage]  B [z lo, z hi, flags, octahedral normal x]  C [emissive rgb premultiplied by
//   strength^(1/2.2), octahedral normal y]. Height and flags share one texel, so the shadow march does one
//   fetch per step. The frame's scene buffer uses the same three planes (+ a 16-bit depth buffer).
// Depth: gl_FragDepth = 1 - h / 4096 (16-bit depth) with LEQUAL, so taller is nearer and later draws win
//   ties. Ground texels (F_GROUND) sink 4 px for the test only, so feet at z0 = 0 stand on 3 px kerbs and
//   sidewalks (grass tufts taller than 4 px still cover feet). Decals test at 3.5 px over z0 (so only the
//   ground takes them) and blend into albedo only.
// Memory (GPU, RGBA8 everywhere): a chunk slot 1.69 MiB at ap 2 (+0.56 for its "under" layer, the building fades),
//   an atlas page 12 MiB, the frame ~21 B per scene texel (~27 MiB at 1280x720, ~52 at 1080p); slots and pages are
//   made on demand up to the tier's cap and reused (docs/art-v2/GAME-RENDERER.md has the sums).
// Sprite atlas: shelves on 1024 px pages, the least recently drawn evicted (hasSprite() false after), never this frame's.
// Frame: the camera snapped to whole texels, the scene the view plus margins (the sun's shadow reach, room on top for
//   reflections); endFrame: chunks -> decals -> sprites -> lights (culled, binned in 64 px tiles) -> lit -> bloom ->
//   god rays -> final -> present (nearest at whole scales, sharp bilinear above 1, a 4-tap area filter below 0.92;
//   presentMode overrides) -> x-ray silhouettes. See lightgame.js for the lighting.
// Cost: the lit pass is most of a frame (the sun march by day, the lights at night), final 15-35 % when wet or foggy.
// Pass camX/camY as the player's position rounded to the art grid (+ the look-ahead), so the player holds still; decals
//   on decks need z0; static lights from chunks are added each frame.
import { F_GROUND, F_LEAF, F_CHAR, F_WET, F_GLASS, packGBuf, octEncode, OCT_MID, downsample2, downsampleUnder, ART_PX, CHUNK_RUN } from '../gbuf.js';
import { LightGame, LIGHT_TIERS, MAX_LIGHTS, LIGHT_FLOATS, PRESETS_GAME, PRESET_DEFAULTS, blendPresets, glProgram, glTex, glFbo, TRI_VS, GLSL_COMMON } from './lightgame.js';
import { canopyReach } from './canopy.js';
export { PRESETS_GAME, PRESET_DEFAULTS, blendPresets, LIGHT_TIERS, ART_PX };

export const CHUNK_PX = 768;
export const ATLAS_PX = 1024;
// The pixel-art grid: every texture - chunks, sprites, decals - is drawn at 1 art pixel = ap world px (opts.artPx,
// default ART_PX = 2), on one grid anchored to the world (chunks start on it, sprites snap to it), while the
// scene, the depth test and the lighting stay per world px: chunky 16-bit pixels under smooth modern light.
// Chunk textures are CHUNK_PX / ap texels a side; a sprite record's w, h, ax, ay are art texels and r.ap its
// world px per texel. Anything uploaded at full resolution (a GBuf, or planes without .ap) is turned into art
// pixels on the way in (gbuf.js downsample2); the workers send art-resolution planes ({..., ap}).
// cache budgets per quality (GAME-RENDERER.md "Quality tiers"); lighting settings live in LIGHT_TIERS
// sway: how the vegetation moves with the wind (STATIC_FS uSway: 1 gust shading only, 3 leaning up to 2 texels,
// 4 up to 3)
// chunks: the chunk slots kept (2.25 MiB each at ap 2): the view's own plus room for the road ahead, baked before it
// comes into view (2026-10-08: more room on every tier, so what is coming is ready and waiting)
export const QUALITY = [
  { name: 'Low', chunks: 16, pages: 4, sway: 1 },
  { name: 'Medium', chunks: 20, pages: 6, sway: 3 },
  { name: 'High', chunks: 24, pages: 8, sway: 4 },
  { name: 'Ultra', chunks: 32, pages: 10, sway: 4 },
];
const HMAX = 4096, GSINK = 4, GLASS_SINK = 4, DECAL_H = 3.5, FL = 16, SKY_D = 240;   // (SKY_D: a bird on the wing counts this much higher - not through the rocks, 12-02)
const EMPTY = Object.freeze({});
const Z4 = new Float32Array(4), ONE = new Float32Array([1]), CLR = new Float32Array(4);
const CAM_OCT = octEncode(0, 0.55, 0.835);           // an upright card facing the camera
// (layer: 0 the city's chunks, 1 the subway's tunnel - art2/game/tunnel.js: the two kept apart, the city's resident under
// the tunnel while you ride, drawn whichever this frame's layer is)
export const CHUNK_HARD = 40;   // the most chunk slots ever held (the view's own reserved past the quality's count: _slot)
export const XF_MS = 320;   // a walk-in's swap: its pixel dissolve (uploadChunk xf, STATIC_FS uX)
const ckey = (cx, cy, layer = 0) => layer * 4294967296 + (cy + 32768) * 65536 + (cx + 32768);
const clampQ = (q) => Math.max(0, Math.min(3, Math.round(+q || 0)));
const ema = (a, v) => (a ? a * 0.9 + v * 0.1 : v);
const r16 = (v) => Math.ceil(Math.max(0, v) / 16) * 16;

// ---- shaders -------------------------------------------------------------------------------------------
const HDR = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
`;
const STATIC_VS = `#version 300 es
in vec2 c;
uniform vec4 uRect; uniform vec2 uScene;
void main(){ vec2 p = uRect.xy + c * uRect.zw; gl_Position = vec4(p / uScene * 2.0 - 1.0, 0.0, 1.0); }`;
// a chunk texel copied into the scene, depth from its height
// Fading buildings: a chunk's under layer holds the chunk before its buildings (rgb) and, in alpha, the local
// number of the building on top at each texel. uFade[k] (0..1, the host eases it in and out over ~0.2 s) fades
// building k toward the under layer where its picture covers ground outside its own footprint (uFoot[k], chunk
// texels) - the street and pavement behind it - while over its footprint it stays, so the inside isn't shown until
// you walk in. Not the whole of that at once (10-23): it goes semi-transparent - a ghost, GHOST of the street showing through (a tall thin one,
// uFade < 0: a mast's hut, a tree, GHOST_THIN, so it doesn't vanish by half) - and only round the people that matter
// (uClr[i]: world x, y of a figure's middle, its radius, strength - you, players near you) is it fully clear, the
// edge of that feathered. Its depth is the ground's, so whatever is behind it draws over it (the depth test never hides
// it under a ghost) and GHOST_FS lays the ghost back over them, lighter (SEE): a car half under it reads as one car.
// It casts no shadow once it's faded (F_NOCAST, dithered in): not over the street it shows, nor round you, nor on
// them. Well inside the clear space a texel also takes the ground's height and normal (dithered over CLR_SWAP_W).
// Swaying vegetation: leaf texels (F_LEAF) lean with the wind (uWind: strength, gustiness, direction) by whole texels,
// more the higher they stand - a crown over its trunk, grass by its tips - not as one wave over the screen (task #385):
// gusts come in patches (gustAt: two noise layers travelling with the wind, wind.js gd, uGust) and push and brighten
// what they cross; each stand (230 px) and each cluster of leaves (26 px) sways in its own time, on the flutter clock
// (wind.js ft, uFlut: whole turns over its 256 s). A texel takes the tallest leaf leaning onto it from up to uSway - 1
// texels either side; where one leans away and nothing takes its place, the texel beside it shows. uSway: 0 off, 1
// gust shading only (Low), 2-4 leaning. The noise is one texture (tN, windNoise: r over 16 texels and g over 32 for
// the gusts, so the 8192 px wrap never shows; b, a for what stays put), one fetch per value.
// see-through buildings (STATIC_FS): how much of the street shows through the ghost of one that hides you (a tall thin
// one's lighter, so it keeps its shape), the clear space round a figure - how much of its radius is the feathered edge,
// how much taller than wide it is; CLR_SWAP: past what share of the clear space a texel takes the ground's height,
// dithered over CLR_SWAP_W (10-24); SEE: how much of the ghost lies over what is behind it (GHOST_FS), next to over the street
// (11-25, the owner on the see-through streets: "we need the buildings to be totally transparent like as transparent as
// it is around my character. Maybe a little bit of gradient or dissolve around the edges" - GHOST 0.6 -> 0.94: all but
// clear; and along the edges of what fades - its picture's outline, the rim of its footprint - it dissolves in over
// EDGE_PX, from GHOST_EDGE: the building's shape stays readable as a soft rim, nothing lies over the street)
export const GHOST_EDGE = 0.5, EDGE_PX = 12;
// (11-28, the owner: "having the full outline of the building that is semitransparent doesn't look right yet. I'm
// thinking maybe a little bit of the outline but the outline should dissolve and not extend very high up" - the rim
// keeps to the building's foot: up the screen from its footprint's top it dissolves from RIM_LOW px and is gone by
// RIM_HIGH; from there the rest of the ghost clears too, nothing of it left BODY_HIGH px up. A thin one - a tree, a
// mast's hut - keeps its lighter ghost whole, as before.)
export const RIM_LOW = 8, RIM_HIGH = 44, BODY_HIGH = 110;
export const GHOST = 0.94, GHOST_THIN = 0.3, CLR_SOFT = 0.65, CLR_TALL = 1.3, CLR_SWAP = 0.3, CLR_SWAP_W = 0.55, SEE = 0.5;
// seeThrough: STATIC_FS's fade of a texel at world (x, y) outside its building's footprint, in JS (the tests): f the
// building's fade (uFade), C the clear spaces (uClr) -> 0..1. seenBehind: how much shows of a sprite there (GHOST_FS;
// 0 when it isn't fading: hidden, as behind anything solid)
export function seeThrough(f, x, y, C, edge = 0, up = 0) {   // (edge 0..1: how near the rim of what fades - fadeOf's e; up: px up the screen from its footprint's top)
  const sst3 = (e0, e1, v) => { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const rim = edge * (1 - sst3(RIM_LOW, RIM_HIGH, up)), body = GHOST - (GHOST - GHOST_EDGE) * rim;
  const gh = f < 0 ? GHOST_THIN : body + (1 - body) * sst3(RIM_HIGH, BODY_HIGH, up), a = Math.abs(f), sst2 = (e0, v) => { const t = Math.max(0, Math.min(1, (v - e0) / (1 - e0))); return t * t * (3 - 2 * t); };
  let cl = 0;
  for (let i = 0; i < 4; i++) if (C[i * 4 + 2] > 0) cl = Math.max(cl, (1 - sst2(1 - CLR_SOFT, Math.hypot((x - C[i * 4]) / C[i * 4 + 2], (y - C[i * 4 + 1]) / (C[i * 4 + 2] * CLR_TALL)))) * C[i * 4 + 3]);
  return a * (gh + (1 - gh) * cl);
}
export const seenBehind = (f, x, y, C) => (Math.abs(f) > 0.002 ? 1 - (1 - seeThrough(f, x, y, C)) * (1 - (1 - SEE) * Math.abs(f)) : 0);
const CLR0 = new Float32Array(16);
const PUSH0 = new Float32Array(32);   // (no one pushing: PUSH_N empty slots of 4)
const FLUT = (k) => (2 * Math.PI * k / 256).toFixed(6);   // (whole turns over wind.js FLUT_P)
const WN = 128;
const hash2 = (x, y) => { let h = (Math.imul(x >>> 0, 374761393) + Math.imul(y >>> 0, 668265263)) >>> 0; h = Math.imul((h ^ (h >>> 13)) >>> 0, 1274126177) >>> 0; return ((h ^ (h >>> 16)) & 16777215) / 16777216; };
let windNoiseData = null;
export function windNoise() {
  if (windNoiseData) return windNoiseData;
  const d = new Uint8Array(WN * WN * 4);
  for (let y = 0; y < WN; y++) for (let x = 0; x < WN; x++) {
    const o = (y * WN + x) * 4;
    d[o] = hash2(x & 15, (y & 15) + 1000) * 256; d[o + 1] = hash2((x & 31) + 2000, y & 31) * 256;
    d[o + 2] = hash2(x + 3000, y + 5000) * 256; d[o + 3] = hash2(x + 7000, y + 9000) * 256;
  }
  return (windNoiseData = d);
}
// (STATIC_FS wn in JS: channel c at lattice point (gx, gy))
function wn(gx, gy, c) {
  const d = windNoise(), ix = Math.floor(gx), iy = Math.floor(gy);
  let fx = gx - ix, fy = gy - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const v = (x, y) => d[((y & (WN - 1)) * WN + (x & (WN - 1))) * 4 + c] / 255;
  const a = v(ix, iy), b = v(ix + 1, iy), e = v(ix, iy + 1), f = v(ix + 1, iy + 1);
  return a + (b - a) * fx + (e + (f - e) * fx - a - (b - a) * fx) * fy;
}
const sst = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// swayAt: the same wind in JS (the tests): at world point (x, y), with the wind W [strength, gustiness, dx, dy], the
// gust patches' travel G (wind.js gd) and the flutter clock ft -> { g: the gust there 0..1, pw: the wind's push, pi:
// the idle sway } (STATIC_FS leans a leaf by (pw + pi) x how high it stands: leanOf)
export function swayAt(x, y, W, G, ft) {
  const s = W[0], g = sst(0.42, 0.78, wn((x - G[0]) / 512, (y - G[1]) / 512, 0)) * sst(0.3, 0.72, wn((x - G[2]) / 256, (y - G[3]) / 256, 1));
  const tp = wn(x / 230, y / 230, 2), tq = sst(0.2, 0.8, wn(x / 230, y / 230, 3)), cp = wn(x / 26 + 61.5, y / 26 + 61.5, 2), am = 0.4 + 1.2 * tq, f = (k) => 2 * Math.PI * k / 256;
  const pw = s * ((1 - W[1]) * 0.6 + W[1] * g * 1.4) * W[2] * (0.7 + 0.45 * am);
  const pi = ((Math.sin(ft * f(37) + tp * 12.6) * (1 - tq) + Math.sin(ft * f(59) + tp * 8.4 + 1.7) * tq) * 0.3 * am + Math.sin(ft * f(29) + tp * 6.3 + cp * 6.28) * 0.12 + Math.sin(ft * f(131) + cp * 25.1) * 0.06) * (0.6 + s);
  return { g, pw, pi };
}
// What leans in the wind, and how far (gbuf.js "What sways"): only foliage (F_LEAF) - never rock, wood or anything
// else. leanAmp: how far a leaf texel at height h (flags f) leans for a push of 1, in world px. Ground cover - grass
// and crops - and the plants growing on rock (F_ROCKLEAF) lean by their tips, at most the ground cover's TIP_AMP, and
// take a little of the idle sway (LOW_IDLE): a tuft on a cliff top sways as one on the ground does, whatever the
// height of the rock under it (task #425: it swung like the top of a tree that tall). Foliage on the ground leans
// more the higher it stands, so a crown sways over its trunk. leanOf: the whole art pixels a leaf texel leans (at
// most R). STATIC_FS's ampOf and leanOf are these, in GLSL, from the same numbers.
const LOW_SWAY = F_GROUND | F_WET;   // (foliage with either: ground cover, the plants on rock)
const SW = { tipH: 7, tipAmp: 1.6, crown0: 10, crownH: 70, crownMax: 1.4, crownAmp: 2.2, lowIdle: 0.4 };
export const PUSH_R = 2;   // (texels a push may lean ground cover by on every tier that sways: STATIC_FS)
// A push bends a bush too - foliage no taller than BUSH_H px that isn't ground cover, by BUSH_AMP at its tips (BUSH_TIP
// px up) - never a tree's crown (the owner, 11-13: a car through a bush, "have the bush get knocked down or ruffled")
export const BUSH = { h: 46, tip: 14, amp: 1.5 }, PUSH_N = 8;   // (PUSH_N: uPush's slots - 4 who's there, 4 where a car went through)
const glf = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
export function leanAmp(h, f) {
  if (!(f & F_LEAF)) return 0;
  return f & LOW_SWAY ? Math.min(1, Math.max(0, h / SW.tipH)) * SW.tipAmp : Math.min(SW.crownMax, Math.max(0, (h - SW.crown0) / SW.crownH)) * SW.crownAmp;
}
// how far a leaf texel at height h leans for a push of 1 (world px): ground cover as in the wind, a bush by its tips,
// a tree's crown never (STATIC_FS pushAmp)
export function pushAmp(h, f) {
  if (!(f & F_LEAF)) return 0;
  return f & LOW_SWAY ? leanAmp(h, f) : h < BUSH.h ? Math.min(1, Math.max(0, h / BUSH.tip)) * BUSH.amp : 0;
}
// pp: the push of someone in the grass or the bushes (STATIC_FS uPush: away from them - the crop parts round you)
export function leanOf(pw, pi, h, f, R, ap = ART_PX, pp = 0) {
  if (!(f & F_LEAF)) return 0;
  const lo = f & LOW_SWAY, k = lo ? SW.lowIdle : 1, v = Math.round(((pw + pi * k) * leanAmp(h, f) + pp * pushAmp(h, f)) / ap);   // (GLSL round: halves away from 0 - the same but at exact halves)
  return Math.max(-R, Math.min(R, v));
}
// a texel's fade (STATIC_FS, GHOST_FS): 0 if none, else how far to the under layer u; fa its building's, fc that x the
// clear part. Over its own footprint it stays (x0 > x1: the footprint is the ellipse in that box - a tree's foot); the
// clear space round each figure an upright ellipse, its outer ${CLR_SOFT * 100}% feathered
const FADE_GLSL = `uniform sampler2D t3; uniform float uFade[64]; uniform vec4 uFoot[64]; uniform vec4 uClr[4]; uniform vec2 uChunk;
float fadeOf(ivec2 src, out vec4 u, out float fa, out float fc){
  u = texelFetch(t3, src, 0); fa = 0.0; fc = 0.0;
  int k = int(u.a * 255.0 + 0.5);
  if (k <= 0 || k >= 64) return 0.0;
  float f = uFade[k], gh = ${GHOST};
  if (f < 0.0) { f = -f; gh = ${GHOST_THIN}; }
  vec4 fp = uFoot[k];
  vec2 sp = vec2(src * AP) + 0.5 * float(AP);
  if (f <= 0.002 || (fp.x <= fp.z ? sp.x >= fp.x && sp.x < fp.z && sp.y >= fp.y && sp.y < fp.w : length((sp - (fp.xy + fp.zw) * 0.5) / max((fp.xw - fp.zy) * 0.5, vec2(1.0))) < 1.0)) return 0.0;
  // (the rim: beside its own footprint, and where its picture ends - a neighbour texel EDGE_PX off is not its own)
  float e = fp.x <= fp.z ? 1.0 - smoothstep(0.0, ${EDGE_PX.toFixed(1)}, length(max(max(fp.xy - sp, sp - fp.zw), vec2(0.0)))) : 0.0;
  ivec2 tsz = textureSize(t3, 0) - 1; float out4 = 0.0;
  for (int i = 0; i < 8; i++) { ivec2 o = ivec2(i < 4 ? ${Math.round(EDGE_PX / 2)} : ${EDGE_PX}, 0) / AP; if ((i & 1) == 1) o = -o; if ((i & 2) == 2) o = o.yx; if (int(texelFetch(t3, clamp(src + o, ivec2(0), tsz), 0).a * 255.0 + 0.5) != k) out4 += i < 4 ? 0.2 : 0.1; }
  e = max(e, min(1.0, out4));
  // (the rim keeps to the foot: up the screen from the footprint's top it dissolves, then the rest of the ghost clears)
  float up = fp.x <= fp.z ? max(0.0, fp.y - sp.y) : 0.0;
  e *= 1.0 - smoothstep(${RIM_LOW.toFixed(1)}, ${RIM_HIGH.toFixed(1)}, up);
  if (gh > ${GHOST_EDGE}) { gh -= (gh - ${GHOST_EDGE}) * e; gh += (1.0 - gh) * smoothstep(${RIM_HIGH.toFixed(1)}, ${BODY_HIGH.toFixed(1)}, up); }
  vec2 wp = uChunk + sp;
  float cl = 0.0;
  for (int i = 0; i < 4; i++) { vec4 q = uClr[i]; if (q.z > 0.0) cl = max(cl, (1.0 - smoothstep(${(1 - CLR_SOFT).toFixed(2)}, 1.0, length((wp - q.xy) / vec2(q.z, q.z * ${CLR_TALL.toFixed(2)})))) * q.w); }
  fa = f; fc = f * cl;
  return f * (gh + (1.0 - gh) * cl);
}`;
// the ghost laid back over what drew over it (after the sprites, depth GREATER than the ground: only where something
// did), into albedo and emissive: a share SEE of what it is over the street (seenBehind)
const GHOST_FS = (AP) => HDR + `
#define AP ${AP}
uniform sampler2D t0, t2; uniform vec2 uOff;
layout(location=0) out vec4 o0; layout(location=2) out vec4 o2;
${FADE_GLSL}
void main(){
  ivec2 src = ivec2(gl_FragCoord.xy - uOff) / AP;
  vec4 a = texelFetch(t0, src, 0), u;
  if (a.a < 0.5) discard;
  float fa, fc, f = fadeOf(src, u, fa, fc), k = (1.0 - f) * (1.0 - ${(1 - SEE).toFixed(2)} * fa);
  if (f <= 0.0 || k < 0.004) discard;
  gl_FragDepth = 1.0;
  o0 = vec4(a.rgb, k); o2 = vec4(texelFetch(t2, src, 0).rgb, k);
}`;
const STATIC_FS = (AP) => HDR + `
#define AP ${AP}
#define CTX ${CHUNK_PX / AP}
uniform sampler2D t0, t1, t2, tN; uniform vec2 uOff; uniform float uFadeOn;
// (a walk-in's swap between the street's picture and the cut-away, 11-23: for XF_MS each art texel shows the old picture
// (p0..p2) or the new, by a 4x4 dither against uX - a pixel dissolve over the building's chunks alone, nothing else dims)
uniform sampler2D p0, p1, p2; uniform float uX;
bool XO;
vec4 F0(ivec2 p, int l){ return XO ? texelFetch(p0, p, l) : texelFetch(t0, p, l); }
vec4 F1(ivec2 p, int l){ return XO ? texelFetch(p1, p, l) : texelFetch(t1, p, l); }
vec4 F2(ivec2 p, int l){ return XO ? texelFetch(p2, p, l) : texelFetch(t2, p, l); }
uniform vec4 uWind, uGust, uPush[${PUSH_N}]; uniform float uFlut; uniform int uSway;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
${GLSL_COMMON}
${FADE_GLSL}
// smooth value noise at lattice point g in one fetch of the wind's noise (windNoise)
vec4 wn(vec2 g){ vec2 i = floor(g), f = g - i; return textureLod(tN, (i + 0.5 + f * f * (3.0 - 2.0 * f)) / ${WN}.0, 0.0); }
float gustAt(vec2 w){
  return smoothstep(0.42, 0.78, wn((w - uGust.xy) / 512.0).r) * smoothstep(0.3, 0.72, wn((w - uGust.zw) / 256.0).g);
}
// how far a leaf texel at height h leans for a push of 1 (world px): ground cover and the plants on rock at their
// tips, foliage more the higher it stands (leanAmp, leanOf)
float ampOf(float h, int f){ return (f & ${LOW_SWAY}) != 0 ? clamp(h / ${glf(SW.tipH)}, 0.0, 1.0) * ${glf(SW.tipAmp)} : clamp((h - ${glf(SW.crown0)}) / ${glf(SW.crownH)}, 0.0, ${glf(SW.crownMax)}) * ${glf(SW.crownAmp)}; }
float pushAmp(float h, int f){ return (f & ${LOW_SWAY}) != 0 ? ampOf(h, f) : h < ${glf(BUSH.h)} ? clamp(h / ${glf(BUSH.tip)}, 0.0, 1.0) * ${glf(BUSH.amp)} : 0.0; }
int leanOf(float pw, float pi, float pp, float h, int f, int R){
  bool lo = (f & ${LOW_SWAY}) != 0;
  return clamp(int(round(((pw + pi * (lo ? ${glf(SW.lowIdle)} : 1.0)) * ampOf(h, f) + pp * pushAmp(h, f)) / float(AP))), -R, R);
}
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy - uOff), t = q / AP, src = t;   // the chunk's world px, its art texel
  XO = uX >= 0.0 && bayer4(t) + 0.5 >= uX;   // (bayer4: -0.47..0.47, here 0..1)
  vec4 b = F1( t, 0);
  float gb = 0.0, gp = 0.0;   // (gp: how near someone pushing it aside - bent over, in their shade)
  if (uSway > 0) {
    vec2 w = uChunk + vec2(t * AP) + 0.5 * float(AP);
    int fl0 = flOf(b), R = (uSway - 1 + AP - 1) / AP;
    // (round someone pushing through it the cover leans as far as High's, whatever the tier - Medium's 2 px read as
    // nothing: PUSH_R texels there, the tier's own everywhere else)
    if (uSway > 1 && R < ${PUSH_R}) for (int i = 0; i < ${PUSH_N}; i++) { vec4 P = uPush[i]; if (P.z > 0.0 && length((w - P.xy) * vec2(1.0, 1.6)) < P.z) R = ${PUSH_R}; }
    bool any = (fl0 & ${F_LEAF}) != 0;
    for (int k = -3; k <= 3; k++) {
      if (any || k == 0 || abs(k) > R || t.x - k < 0 || t.x - k > CTX - 1) continue;
      any = (flOf(F1( ivec2(t.x - k, t.y), 0)) & ${F_LEAF}) != 0;
    }
    if (any) {
      float g = gustAt(w), s = uWind.x;
      gb = s * (0.3 + 0.7 * g) * smoothstep(0.15, 0.5, s);
      if (uSway > 1) {
        // a stand's phase, its rhythm (slow or quick) and how much it moves (230 px cells); a cluster's phase (26 px)
        vec4 st = wn(w / 230.0);
        float tp = st.b, tq = smoothstep(0.2, 0.8, st.a), cp = wn(w / 26.0 + 61.5).b, am = 0.4 + 1.2 * tq;
        float pw = s * ((1.0 - uWind.y) * 0.6 + uWind.y * g * 1.4) * uWind.z * (0.7 + 0.45 * am);
        float pi = ((sin(uFlut * ${FLUT(37)} + tp * 12.6) * (1.0 - tq) + sin(uFlut * ${FLUT(59)} + tp * 8.4 + 1.7) * tq) * 0.3 * am + sin(uFlut * ${FLUT(29)} + tp * 6.3 + cp * 6.28) * 0.12 + sin(uFlut * ${FLUT(131)} + cp * 25.1) * 0.06) * (0.6 + s);
        // (pushed aside round the people in it: uPush x, y, radius, strength - an upright ellipse)
        float pp = 0.0;
        for (int i = 0; i < ${PUSH_N}; i++) { vec4 P = uPush[i]; if (P.z > 0.0) { vec2 d = (w - P.xy) * vec2(1.0, 1.6); float l = length(d); if (l < P.z) { pp += sign(d.x) * P.w * (1.0 - l / P.z); gp = max(gp, 1.0 - l / P.z); } } }
        float h0 = zOf(b);
        int own = (fl0 & ${F_LEAF}) != 0 ? leanOf(pw, pi, pp, h0, fl0, R) : 0;
        float bestH = own == 0 ? h0 : -1.0;
        int bestK = own == 0 ? 0 : 99;
        for (int k = -3; k <= 3; k++) {
          if (k == 0 || abs(k) > R) continue;
          int sx = t.x - k;
          if (sx < 0 || sx > CTX - 1) continue;
          vec4 sb = F1( ivec2(sx, t.y), 0);
          int sf = flOf(sb);
          if ((sf & ${F_LEAF}) == 0) continue;
          float sh = zOf(sb);
          if (sh > bestH && leanOf(pw, pi, pp, sh, sf, R) == k) { bestH = sh; bestK = k; }
        }
        if (bestK == 99) {
          ivec2 s2 = ivec2(clamp(t.x - own, 0, CTX - 1), t.y);
          vec4 b2 = F1( s2, 0);
          if ((flOf(b2) & ${F_LEAF}) == 0) { src = s2; b = b2; }
        } else if (bestK != 0) { src = ivec2(t.x - bestK, t.y); b = F1( src, 0); }
      }
    }
  }
  vec4 a = F0( src, 0);
  if (a.a < 0.5) discard;
  vec4 c = F2( src, 0);
  float h = zOf(b);
  int fl = flOf(b);
  bool ground = (fl & ${F_GROUND}) != 0;
  if (gb > 0.0 && (fl & ${F_LEAF}) != 0) a.rgb *= 1.0 + gb * (ground ? 0.2 : 0.08);
  if (gp > 0.0 && ((fl & ${LOW_SWAY}) != 0 || h < ${glf(BUSH.h)}) && (fl & ${F_LEAF}) != 0) a.rgb *= 1.0 - 0.35 * smoothstep(0.0, 0.6, gp);   // (bent over into a hollow: ground cover and bushes)
  if (uFadeOn > 0.5) {
    vec4 u; float fa, fc, f = fadeOf(src, u, fa, fc);
    if (f > 0.0) {
      a.rgb = mix(a.rgb, u.rgb, f);
      c.rgb *= 1.0 - f;
      gl_FragDepth = 1.0;   // (the ground's: whatever is behind it draws over it, GHOST_FS the ghost back over that)
      o0 = vec4(a.rgb, 1.0); o1 = b; o2 = c;
      if (fa > 0.5 + bayer4(src) * 0.9) o1.b = float(fl | 4) / 255.0;   // (F_NOCAST, dithered in: a ghost casts no shadow on what it shows)
      if (fc > ${CLR_SWAP.toFixed(2)} + bayer4(src) * ${CLR_SWAP_W.toFixed(2)}) { o1 = vec4(0.0, 0.0, ${(F_GROUND | 8) / 255}, ${OCT_MID / 255}); o2.a = ${OCT_MID / 255}; }
      return;
    }
  }
  if (ground) h = max(h - ${GSINK.toFixed(1)}, 0.0);
  else if ((fl & ${F_GLASS}) != 0) h = max(h - ${GLASS_SINK.toFixed(1)}, 0.0);   // (glass, for the test only: what stands just behind a pane shows through it - o.win)
  gl_FragDepth = 1.0 - h * ${(1 / HMAX).toFixed(8)};
  o0 = vec4(a.rgb, a.a); o1 = b; o2 = c;
}`;
// instanced sprite quads: iDst (x, y, w, h in scene texels), iSrc (atlas x, y, layer, bits 1 flipX 2 no
// shadow), iPar (z0, alpha, flash, world px per atlas texel), iTint (r, g, b, 0)
const SPRITE_VS = `#version 300 es
in vec2 c; in vec4 iDst; in vec4 iSrc; in vec4 iPar; in vec4 iTint;
uniform vec2 uScene;
flat out vec4 vDst; flat out vec4 vSrc; flat out vec4 vPar; flat out vec4 vTint;
void main(){
  vDst = iDst; vSrc = iSrc; vPar = iPar; vTint = iTint;
  vec2 p = iDst.xy + c * iDst.zw;
  gl_Position = vec4(p / uScene * 2.0 - 1.0, 0.0, 1.0);
}`;
const SPRITE_FS = HDR + `
flat in vec4 vDst; flat in vec4 vSrc; flat in vec4 vPar; flat in vec4 vTint;
uniform sampler2DArray tA, tB, tC; uniform ivec2 org; uniform vec4 uCut[4];
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
${GLSL_COMMON}
void main(){
  int k = max(1, int(vPar.w + 0.5));
  ivec2 fq = ivec2(gl_FragCoord.xy), l = (fq - ivec2(vDst.xy)) / k;
  int bits = int(vSrc.w + 0.5);
  if ((bits & 1) != 0) l.x = int(vDst.z + 0.5) / k - 1 - l.x;
  ivec3 s = ivec3(int(vSrc.x + 0.5) + l.x, int(vSrc.y + 0.5) + l.y, int(vSrc.z + 0.5));
  vec4 a = texelFetch(tA, s, 0);
  if (a.a < 0.5) discard;
  if (vPar.y < 0.999 && vPar.y < bayer4((fq + org) / k) + 0.5) discard;   // (the fade dithers whole art pixels)
  vec4 b = texelFetch(tB, s, 0), c = texelFetch(tC, s, 0);
  float h = zOf(b) + vPar.x;
  int fl = flOf(b);
  if ((bits & 2) != 0) fl |= 4;
  if ((bits & 4) != 0) fl |= 128;   // up in the air (F_AIR): the wet-ground mirror skips it
  float hd = (fl & ${F_GROUND}) != 0 ? max(h - ${GSINK.toFixed(1)}, 0.0) : h;
  if ((bits & 128) != 0) {   // (o.win: a flat card 2 px behind a front whose base line is the scene row vTint.w - through its glass only)
    hd = vTint.w - float(fq.y);
    if (hd <= 0.0) discard;
    hd += vPar.x - 2.0; h = hd;
  } else if (vTint.w > 0.0) hd = min(hd, vTint.w);   // (o.under: a boat passing under a bridge - any deck over it hides it)
  int ci = (bits >> 4) & 7;
  if (ci > 0 && dot(uCut[ci - 1].xy, vec2(fq) + vec2(0.5, 0.5 + h)) > uCut[ci - 1].z) discard;   // (o.cut)
  if ((bits & 8) != 0) hd += ${SKY_D.toFixed(1)};
  gl_FragDepth = clamp(1.0 - hd * ${(1 / HMAX).toFixed(8)}, 0.0, 1.0);
  float H = clamp(floor(h + 0.5), 0.0, 65535.0), hi = floor(H / 256.0);
  float ox = (bits & 1) != 0 ? (254.0 - floor(b.a * 255.0 + 0.5)) / 255.0 : b.a;
  o0 = vec4(mix(a.rgb * vTint.rgb, vec3(1.0), vPar.z), 1.0);
  o1 = vec4((H - hi * 256.0) / 255.0, hi / 255.0, float(fl) / 255.0, ox);
  o2 = vec4(min(c.rgb + vec3(vPar.z * 0.85), vec3(1.0)), c.a);
}`;
// flat ground decals, rotated about their anchor: iA (anchor x, y, cos, sin), iSrc (atlas x, y, layer),
// iSz (w, h, ax, ay in atlas texels), iPar (alpha, z0, world px per texel, zt: px over the ground it also covers). A decal is sampled once per art pixel
// of the world's grid (at its centre), so even turned it lands in whole art pixels; the quad grows a texel each
// side so the art pixels its edge cuts are whole too.
const DECAL_VS = `#version 300 es
in vec2 c; in vec4 iA; in vec4 iSrc; in vec4 iSz; in vec4 iPar;
uniform vec2 uScene;
flat out vec4 vA; flat out vec4 vSrc; flat out vec4 vSz; flat out vec4 vPar;
void main(){
  vA = iA; vSrc = iSrc; vSz = iSz; vPar = iPar;
  vec2 lc = (c * (iSz.xy + 2.0) - iSz.zw - 1.0) * max(iPar.z, 1.0), p = iA.xy + vec2(lc.x * iA.z - lc.y * iA.w, lc.x * iA.w + lc.y * iA.z);
  gl_Position = vec4(p / uScene * 2.0 - 1.0, 0.0, 1.0);
}`;
const DECAL_FS = HDR + `
flat in vec4 vA; flat in vec4 vSrc; flat in vec4 vSz; flat in vec4 vPar;
uniform sampler2DArray tA; uniform ivec2 org;
layout(location=0) out vec4 o0;
void main(){
  int k = max(1, int(vPar.z + 0.5));
  ivec2 fq = ivec2(gl_FragCoord.xy);
  vec2 cen = vec2(fq - (fq + org) % k) + 0.5 * float(k);
  vec2 d = cen - vA.xy, lc = vec2(d.x * vA.z + d.y * vA.w, -d.x * vA.w + d.y * vA.z) / float(k) + vSz.zw;
  ivec2 l = ivec2(floor(lc));
  if (l.x < 0 || l.y < 0 || l.x >= int(vSz.x + 0.5) || l.y >= int(vSz.y + 0.5)) discard;
  vec4 a = texelFetch(tA, ivec3(int(vSrc.x + 0.5) + l.x, int(vSrc.y + 0.5) + l.y, int(vSrc.z + 0.5)), 0);
  if (a.a < 0.02) discard;
  gl_FragDepth = 1.0 - (${DECAL_H.toFixed(2)} + vPar.y + vPar.w) * ${(1 / HMAX).toFixed(8)};
  o0 = vec4(a.rgb, a.a * vPar.x);
}`;
// the lit scene to the canvas: nearest (integer scale), sharp bilinear (>= 1) or area (< 1), vignette
const PRESENT_FS = HDR + `
layout(location=0) out vec4 o;
uniform sampler2D tF; uniform vec2 uCanvas, uTex, uMax, uOff; uniform float uInvS, uS, uVign; uniform int uMode;
vec3 bil(vec2 t){ return texture(tF, clamp(t, vec2(0.5), uMax - 0.5) / uTex).rgb; }
void main(){
  vec2 pix = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y), t = pix * uInvS + uOff;
  vec3 c;
  if (uMode == 0) c = texelFetch(tF, ivec2(clamp(floor(t), vec2(0.0), uMax - 1.0)), 0).rgb;
  else if (uMode == 1) { vec2 base = floor(t - 0.5) + 0.5; c = bil(base + clamp((t - base - 0.5) * uS + 0.5, 0.0, 1.0)); }
  else { float d = 0.25 * uInvS; c = (bil(t + vec2(-d, -d)) + bil(t + vec2(d, -d)) + bil(t + vec2(-d, d)) + bil(t + vec2(d, d))) * 0.25; }
  vec2 sv = pix / uCanvas - 0.5;
  o = vec4(c * (1.0 - uVign * dot(sv, sv) * 1.6), 1.0);
}`;
// x-ray: the parts of a sprite hidden by something taller, drawn unlit over the presented frame - but never through
// vegetation (task #400): leaves, grass,
// crops, ferns and flowers (F_LEAF) hide you, and so does a twig, a stem or a berry among them (a texel with leaves
// taller than you VEG_D px out on two of its four sides). Buildings, walls, cars, trunks, rocks and posts still show
// you through them. vegHides is the same rule in JS (the tests).
export const VEG_D = 2;
export function vegHides(at, x, y, h0) {
  if (at(x, y)[0] & F_LEAF) return true;
  let n = 0;
  for (const [dx, dy] of [[VEG_D, 0], [-VEG_D, 0], [0, VEG_D], [0, -VEG_D]]) { const s = at(x + dx, y + dy); if ((s[0] & F_LEAF) && s[1] > h0 + 0.5) n++; }
  return n >= 2;
}
const XRAY_VS = `#version 300 es
in vec2 c; in vec4 iDst; in vec4 iSrc; in vec4 iPar; in vec4 iTint;
uniform vec2 uCanvas, uOff; uniform float uS;
flat out vec4 vDst; flat out vec4 vSrc; flat out vec4 vPar; flat out float vTop;
void main(){
  vDst = iDst; vSrc = iSrc; vPar = iPar; vTop = iTint.w;
  vec2 e = (iDst.xy + c * iDst.zw - uOff) * uS;
  gl_Position = vec4(e.x / uCanvas.x * 2.0 - 1.0, 1.0 - e.y / uCanvas.y * 2.0, 0.0, 1.0);
}`;
const XRAY_FS = HDR + `
flat in vec4 vDst; flat in vec4 vSrc; flat in vec4 vPar; flat in float vTop;
uniform sampler2DArray tA, tB; uniform sampler2D tS;
uniform vec2 uCanvas, uOff, uMax; uniform float uInvS; uniform vec4 uCol;
layout(location=0) out vec4 o;
${GLSL_COMMON}
ivec3 at(ivec2 l, int w, int bits){ if ((bits & 1) != 0) l.x = w - 1 - l.x; return ivec3(int(vSrc.x + 0.5) + l.x, int(vSrc.y + 0.5) + l.y, int(vSrc.z + 0.5)); }
float cov(ivec2 l, int w, int h, int bits){ return (l.x < 0 || l.y < 0 || l.x >= w || l.y >= h) ? 0.0 : texelFetch(tA, at(l, w, bits), 0).a; }
bool veg(ivec2 q, int f, float h0){
  if ((f & ${F_LEAF}) != 0) return true;
  int n = 0;
  for (int k = 0; k < 4; k++) {
    vec4 s = texelFetch(tS, clamp(q + ivec2(k < 2 ? ${VEG_D} - 2 * ${VEG_D} * k : 0, k < 2 ? 0 : ${VEG_D} - 2 * ${VEG_D} * (k - 2)), ivec2(0), ivec2(uMax) - 1), 0);
    if ((flOf(s) & ${F_LEAF}) != 0 && zOf(s) > h0 + 0.5) n++;
  }
  return n >= 2;
}
void main(){
  vec2 t = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) * uInvS + uOff;
  ivec2 tq = ivec2(floor(t));
  if (t.x < 0.0 || t.y < 0.0 || t.x >= uMax.x || t.y >= uMax.y) discard;
  int k = max(1, int(vPar.w + 0.5));
  ivec2 l = tq - ivec2(vDst.xy);
  if (l.x < 0 || l.y < 0) discard;
  l /= k;                                          // (the sprite's art texel)
  int w = int(vDst.z + 0.5) / k, h = int(vDst.w + 0.5) / k, bits = int(vSrc.w + 0.5);
  if (cov(l, w, h, bits) < 0.5) discard;
  vec4 sb = texelFetch(tS, tq, 0);
  float hs = zOf(sb), h0 = zOf(texelFetch(tB, at(l, w, bits), 0)) + vPar.x;
  if (hs <= h0 + 0.5 || (vTop > 0.0 && hs <= vPar.x + vTop) || (flOf(sb) & ${F_CHAR}) != 0 || veg(tq, flOf(sb), h0)) discard;   // (vTop: o.xrayTop; F_CHAR: nobody's outlined through a person - the owner, 11-14)
  float rim = (cov(l + ivec2(1, 0), w, h, bits) < 0.5 || cov(l - ivec2(1, 0), w, h, bits) < 0.5 || cov(l + ivec2(0, 1), w, h, bits) < 0.5 || cov(l - ivec2(0, 1), w, h, bits) < 0.5) ? 1.0 : 0.0;
  o = vec4(mix(uCol.rgb, vec3(1.0), rim * 0.45), min(1.0, uCol.a + rim * 0.35));
}`;

// ---- the engine ---------------------------------------------------------------------------------------
export class Art2Engine {
  // null when it can't run here; Art2Engine.lastWhy then says why (shown to the player)
  static create(canvas, opts = {}) {
    let gl = null;
    Art2Engine.lastWhy = '';
    try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance', depth: false, stencil: false }); } catch (e) { gl = null; Art2Engine.lastWhy = String((e && e.message) || e); }
    if (!gl) { Art2Engine.lastWhy ||= 'this browser has no WebGL2'; return null; }
    try {
      const need = [['MAX_DRAW_BUFFERS', 3], ['MAX_COLOR_ATTACHMENTS', 3], ['MAX_TEXTURE_SIZE', 2048], ['MAX_ARRAY_TEXTURE_LAYERS', 8], ['MAX_TEXTURE_IMAGE_UNITS', 8], ['MAX_UNIFORM_BLOCK_SIZE', MAX_LIGHTS * LIGHT_FLOATS * 4]];
      for (const [k, v] of need) { const have = gl.getParameter(gl[k]); if (have < v) { Art2Engine.lastWhy = `the graphics card reports ${k} ${have} (needs ${v})`; return null; } }
      return new Art2Engine(canvas, gl, opts);
    } catch (e) { Art2Engine.lastWhy = 'the graphics could not be set up: ' + String((e && e.message) || e).slice(0, 200); console.warn('Art2Engine: ' + (e && e.message)); return null; }
  }
  constructor(canvas, gl, opts) {
    this.cv = canvas; this.gl = gl;
    this.q = clampQ(opts.quality ?? 2); this.lowMem = !!opts.lowMem; this.profile = !!opts.profile; this.more = opts.moreChunks | 0; this.halfLight = !!opts.halfLight;
    this.glassSink = GLASS_SINK;
    this.ap = opts.artPx === 1 ? 1 : ART_PX; this.ctx = CHUNK_PX / this.ap;   // world px per art pixel; chunk texels a side
    this.dpr = 1; this.frameNo = 1; this.inFrame = false; this.lost = false; this.lostCb = null; this.disposed = false;
    // per-frame records, allocated once (grown only if a frame needs more)
    this.inst = new Float32Array(1024 * FL); this.nInst = 0;
    this.dec = new Float32Array(256 * FL); this.nDec = 0;
    this.xr = new Float32Array(8 * FL); this.nXr = 0;
    this.lrec = new Float32Array(256 * LIGHT_FLOATS); this.nLights = 0;
    this.lidx = new Int32Array(MAX_LIGHTS); this.lsc = new Float32Array(MAX_LIGHTS); this.ubo = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS);
    this.org = [0, 0]; this.view = [0, 0, 1, 1]; this.scr = [null, null, null]; this.px1 = new Uint8Array(4);
    this.times = {}; this.timesLast = {}; this.msGpu = 0; this.lightsUsed = 0; this.last = { sprites: 0, decals: 0, lights: 0, chunks: 0 };
    this.P = PRESETS_GAME.noon; this.camX = 0; this.camY = 0; this.zoom = 1; this.time = 0; this.wet = 0; this.flash = 0; this.fog = 0;
    this.ox = 0; this.oy = 0; this.SW = 1; this.SH = 1; this.pres = { s: 1, offX: 0, offY: 0 }; this.presentMode = null;
    this.LS = { A: null, B: null, C: null, w: 1, h: 1, preset: null, wet: 0, time: 0, flash: 0, fog: 0, nL: 0, ubo: null, org: this.org, view: this.view, out: null, mark: null };
    this._mark = (name) => this.markPass(name);
    this._onLost = (e) => { e.preventDefault(); this.lost = true; this.inFrame = false; if (this.lostCb) this.lostCb('lost'); };
    this._onRestored = () => {
      if (this.disposed) return;
      try { this._init(); this.lost = false; if (this.lostCb) this.lostCb('restored'); } catch (err) { this.lost = true; if (this.lostCb) this.lostCb('failed'); }
    };
    canvas.addEventListener('webglcontextlost', this._onLost, false);
    canvas.addEventListener('webglcontextrestored', this._onRestored, false);
    this._init();
  }
  // every GL resource (again after a context restore; everything uploaded before is gone)
  _init() {
    const gl = this.gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.DB3 = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]; this.DB1 = [gl.COLOR_ATTACHMENT0, gl.NONE, gl.NONE];
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const buf = (data, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; };
    this.vbTri = buf(new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.vbQuad = buf(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
    const vao = (vb) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return v; };
    this.vaoTri = vao(this.vbTri); this.vaoQuad = vao(this.vbQuad);
    this.ibSpr = buf(this.inst.byteLength, gl.DYNAMIC_DRAW); this.ibDec = buf(this.dec.byteLength, gl.DYNAMIC_DRAW); this.ibXr = buf(this.xr.byteLength, gl.DYNAMIC_DRAW);
    this.vaoSpr = this._instVao(this.ibSpr); this.vaoDec = this._instVao(this.ibDec); this.vaoXr = this._instVao(this.ibXr);
    this.uboBuf = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, this.uboBuf); gl.bufferData(gl.UNIFORM_BUFFER, this.ubo.byteLength, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    const IA = ['c', 'iDst', 'iSrc', 'iPar', 'iTint'];
    this.pStatic = glProgram(gl, STATIC_VS, STATIC_FS(this.ap), ['c'], { t0: 0, t1: 1, t2: 2, t3: 7, tN: 8, p0: 9, p1: 10, p2: 11 });
    this.pGhost = glProgram(gl, STATIC_VS, GHOST_FS(this.ap), ['c'], { t0: 0, t2: 2, t3: 7 }); this.DBG = [gl.COLOR_ATTACHMENT0, gl.NONE, gl.COLOR_ATTACHMENT2];
    // (the wind's noise for the swaying vegetation: unit 8, which nothing else uses)
    this.tWN = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tWN);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WN, WN, 0, gl.RGBA, gl.UNSIGNED_BYTE, windNoise());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindTexture(gl.TEXTURE_2D, null);
    try { this.pSprite = glProgram(gl, SPRITE_VS, SPRITE_FS, IA, { tA: 3, tB: 4, tC: 5 }); } catch (e) { console.warn('[art2] no sprite cut', e); this.pSprite = glProgram(gl, SPRITE_VS, SPRITE_FS.replace(/\n  if \(ci > 0[^\n]*/, ''), IA, { tA: 3, tB: 4, tC: 5 }); }   // (o.cut: a GPU that won't take it draws whole)
    this.pDecal = glProgram(gl, DECAL_VS, DECAL_FS, ['c', 'iA', 'iSrc', 'iSz', 'iPar'], { tA: 3 });
    this.pPresent = glProgram(gl, TRI_VS, PRESENT_FS, ['p'], { tF: 0 });
    this.pXray = glProgram(gl, XRAY_VS, XRAY_FS, IA, { tA: 3, tB: 4, tS: 6 });
    this.clouds = true; try { this.clouds = localStorage.getItem('cla.clouds') !== '0'; } catch { /* blocked: on */ }
    this.light = new LightGame(gl, this.vaoTri); this.light.ap = this.ap; this.light.halfX = this.halfLight; this.light.setTier(this.q); this.light.warm();
    this.tCan = null; this._upCanopy();
    this.slots = []; this.chunks = new Map();
    this.sprites = new Map(); this.atlas = null; this.pages = []; this._allocAtlas();
    this.cw = 0; this.ch = 0; this.tA = this.tB = this.tC = this.rbDepth = this.fbScene = this.fbOut = null;
    this.fbClear = gl.createFramebuffer();
    this.timer = this.profile ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.qFree = []; this.qPend = []; this.qCur = null;
  }
  _instVao(ib) {
    const gl = this.gl, v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbQuad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FL * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
    return v;
  }
  _chunksCap() { const c = this.lowMem ? Math.min(10, QUALITY[this.q].chunks) : Math.min(32, QUALITY[this.q].chunks + this.more); return Math.max(c, this.chunkMin || 0); }
  // (the view's own chunks, each frame: host.js - the city's and the tunnel's each under its own name, added up)
  reserveChunks(n, who = 'tun') { const R = this.reserves || (this.reserves = {}); R[who] = Math.max(0, n | 0); let t = 0; for (const k in R) t += R[k]; this.chunkMin = Math.min(CHUNK_HARD, t); }
  chunkCap() { return this._chunksCap(); }
  _pagesCap() { return this.lowMem || this.more < 0 ? Math.min(4, QUALITY[this.q].pages) : QUALITY[this.q].pages; }
  _allocAtlas() {
    const gl = this.gl, n = this._pagesCap();
    if (this.atlas) for (const t of this.atlas) gl.deleteTexture(t);
    this.atlas = [0, 1, 2].map(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, ATLAS_PX, ATLAS_PX, n);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    });
    this.pages = []; for (let i = 0; i < n; i++) this.pages.push({ i, y: 0, shelves: [], used: 0 });
    this.sprites.clear();
  }
  _scratch(n) {
    if (!this.scr[0] || this.scr[0].length < n) { const m = Math.max(n, 1 << 20); this.scr = [new Uint8Array(m), new Uint8Array(m), new Uint8Array(m)]; }
    return this.scr;
  }
  _pack(g) { const s = this._scratch(g.w * g.h * 4); return packGBuf(g, s[0], s[1], s[2]); }
  // scratch for cropped sprite uploads (separate from _scratch: the planes being cropped may live there)
  _cropScratch(n) {
    if (!this.cropScr || this.cropScr[0].length < n) { const m = Math.max(n, 1 << 18); this.cropScr = [new Uint8Array(m), new Uint8Array(m), new Uint8Array(m)]; }
    return this.cropScr;
  }

  // ---- the canopy (canopy.js canopyGrid: { data, w, h, x0, y0, cell, hc } or null) ---------------------------
  // the light's layer of tall crowns (lightgame.js canopyVis): one R8 texture, kept to upload again after a
  // context restore
  setCanopy(c) { this.canopy = c && c.data && c.w > 0 && c.h > 0 ? c : null; if (!this.lost) this._upCanopy(); }
  _upCanopy() {
    const gl = this.gl, c = this.canopy;
    if (this.tCan) { gl.deleteTexture(this.tCan); this.tCan = null; }
    if (!c || c.w > this.maxTex || c.h > this.maxTex) return;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, c.w, c.h, 0, gl.RED, gl.UNSIGNED_BYTE, c.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tCan = t;
  }
  // does any of the canopy's light fall on the view (canopy.js canopyReach: its shade, flecks and beams, swept away
  // from the sun)? the light skips it when not
  _canopyInView() {
    const c = this.canopy;
    if (!this.tCan || !c) return false;
    const r = canopyReach(c, this.P.sunDir || PRESET_DEFAULTS.sunDir, this._reach || (this._reach = [0, 0, 0, 0]));
    return this.ox + this.SW > r[0] && this.ox < r[2] && this.oy + this.SH > r[1] && this.oy < r[3];
  }

  // ---- quality, size, lifecycle -----------------------------------------------------------------------------
  setQuality(q) {
    q = clampQ(q);
    if (q === this.q || this.lost) { this.q = q; return; }
    const pages = this._pagesCap();
    this.q = q;
    this.light.setTier(q);
    this.light.warm();
    const cap = this._chunksCap(), gl = this.gl;
    while (this.slots.length > cap) {
      // free slots go first, then the least recently drawn
      let k = this.slots.findIndex((x) => x.key < 0);
      if (k < 0) { k = 0; for (let i = 1; i < this.slots.length; i++) if (this.slots[i].used < this.slots[k].used) k = i; }
      const s = this.slots[k];
      if (s.key >= 0) this.chunks.delete(s.key);
      for (const t of s.t) gl.deleteTexture(t);
      if (s.pt) { for (const t of s.pt) gl.deleteTexture(t); s.pt = null; }
      this.slots.splice(k, 1);
    }
    if (this._pagesCap() !== pages) this._allocAtlas();
  }
  resize(cssW, cssH, dpr = 1) {
    this.dpr = dpr > 0 ? dpr : 1;
    const w = Math.max(1, Math.round(cssW * this.dpr)), h = Math.max(1, Math.round(cssH * this.dpr));
    if (this.cv.width !== w) this.cv.width = w;
    if (this.cv.height !== h) this.cv.height = h;
  }
  onContextLost(cb) { this.lostCb = cb; }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cv.removeEventListener('webglcontextlost', this._onLost); this.cv.removeEventListener('webglcontextrestored', this._onRestored);
    const gl = this.gl;
    if (!gl.isContextLost()) {
      this._freeScene(); this.light.dispose();
      for (const s of this.slots) { for (const t of s.t) gl.deleteTexture(t); if (s.pt) for (const t of s.pt) gl.deleteTexture(t); }
      for (const t of this.atlas) gl.deleteTexture(t);
      if (this.tCan) gl.deleteTexture(this.tCan);
      if (this.tWN) gl.deleteTexture(this.tWN);
      for (const p of [this.pStatic, this.pSprite, this.pDecal, this.pPresent, this.pXray]) gl.deleteProgram(p.p);
      for (const b of [this.vbTri, this.vbQuad, this.ibSpr, this.ibDec, this.ibXr, this.uboBuf]) gl.deleteBuffer(b);
      for (const v of [this.vaoTri, this.vaoQuad, this.vaoSpr, this.vaoDec, this.vaoXr]) gl.deleteVertexArray(v);
      gl.deleteFramebuffer(this.fbClear);
      for (const q of this.qFree.concat(this.qPend)) gl.deleteQuery(q);
    }
    this.slots = []; this.chunks.clear(); this.sprites.clear(); this.lost = true;
  }

  // ---- static chunks ----------------------------------------------------------------------------------------
  hasChunk(cx, cy, layer = 0) { const s = this.chunks.get(ckey(cx, cy, layer)); return !!(s && s.real); }
  // a resident chunk the host still wants (the road ahead, not on screen yet): kept as if it had been drawn this
  // frame, so the least recently drawn - the chunks left behind - go first when a slot is needed
  keepChunk(cx, cy, layer = 0) { const s = this.chunks.get(ckey(cx, cy, layer)); if (s && s.used < this.frameNo) s.used = this.frameNo; }
  hasFallback(cx, cy) { const s = this.chunks.get(ckey(cx, cy)); return !!(s && !s.real); }
  chunkKeys() { const out = []; for (const s of this.chunks.values()) if (!s.layer) out.push(s.cx + ',' + s.cy); return out; }
  _slot(cx, cy, layer = 0) {
    const k = ckey(cx, cy, layer);
    let s = this.chunks.get(k);
    if (s) return s;
    for (const x of this.slots) if (x.key < 0) { s = x; break; }
    if (!s && this.slots.length < this._chunksCap()) {
      const gl = this.gl, T = this.ctx;
      s = { t: [glTex(gl, T, T), glTex(gl, T, T), glTex(gl, T, T)], key: -1, cx: 0, cy: 0, real: false, src: null, used: 0 };
      this.slots.push(s);
    }
    // (never a chunk drawn this frame or the last: the owner, 11-23 - "the art loads at first but then disappears ... while
    // you're in it". A view needing more chunks than the slots took one still on screen, which took another back. The
    // view's own are reserved (reserveChunks); past that a slot is added, up to CHUNK_HARD, before one in view goes)
    if (!s) { for (const x of this.slots) if (x.used < this.frameNo - 1 && (!s || x.used < s.used)) s = x; }
    if (!s && this.slots.length < CHUNK_HARD) {
      const gl = this.gl, T = this.ctx;
      s = { t: [glTex(gl, T, T), glTex(gl, T, T), glTex(gl, T, T)], key: -1, cx: 0, cy: 0, real: false, src: null, used: 0 };
      this.slots.push(s);
    }
    if (!s) { for (const x of this.slots) if (!s || x.used < s.used) s = x; }
    if (s.key >= 0) this.chunks.delete(s.key);
    s.key = k; s.cx = cx; s.cy = cy; s.layer = layer; s.real = false; s.src = null; s.used = this.frameNo - 1; s.xf = 0;   // (a slot taken over: no dissolve of another chunk's picture)
    this.chunks.set(k, s);
    return s;
  }
  _clearTex(t, r, g, b, a) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbClear);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.disable(gl.SCISSOR_TEST);
    CLR[0] = r; CLR[1] = g; CLR[2] = b; CLR[3] = a;
    gl.clearBufferfv(gl.COLOR, 0, CLR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // xf: a time (performance.now()) the swap dissolves from - the old picture kept for XF_MS (the walk-ins: host.js)
  uploadChunk(cx, cy, g, layer = 0, xf = 0) {
    if (this.lost || !g) return false;
    const gl = this.gl, had = this.chunks.get(ckey(cx, cy, layer)), s = this._slot(cx, cy, layer), T = this.ctx;
    if (xf && had === s && s.real) {   // (the old picture's three textures kept as they are; the new one into the spare three)
      if (!s.pt) s.pt = [glTex(gl, T, T), glTex(gl, T, T), glTex(gl, T, T)];
      for (let i = 0; i < 3; i++) { const o = s.t[i]; s.t[i] = s.pt[i]; s.pt[i] = o; }
      s.xf = xf;
    } else s.xf = 0;
    let pk = g.p0 ? g : this._pack(g), under = g.under || null;
    if ((g.ap || 1) < this.ap) {
      // full resolution (baked on this thread, or planes packed elsewhere): to art pixels here
      const d = downsample2({ w: g.w, h: g.h, ax: 0, ay: 0, p0: pk.p0, p1: pk.p1, p2: pk.p2 }, { run: CHUNK_RUN });
      if (under) under = under.length >= g.w * g.h * 4 ? downsampleUnder(under, g.w, g.h, d.pick) : null;
      pk = d;
    }
    const w = Math.min(pk.w, T), h = Math.min(pk.h, T);
    if (w < T || h < T) { this._clearTex(s.t[0], 0, 0, 0, 0); this._clearTex(s.t[1], 0, 0, 0, OCT_MID / 255); this._clearTex(s.t[2], 0, 0, 0, OCT_MID / 255); }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, pk.w);
    for (let i = 0; i < 3; i++) { gl.bindTexture(gl.TEXTURE_2D, s.t[i]); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, i === 0 ? pk.p0 : i === 1 ? pk.p1 : pk.p2); }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    s.bids = g.blds && g.blds.length ? g.blds.map((r) => r[0]) : null;
    // each building's footprint in the chunk's texels (a fading building keeps its own footprint covered, so the
    // inside stays hidden until you walk in; only what it hides of the street round it shows)
    if (s.bids) {
      const F4 = s.foot || (s.foot = new Float32Array(64 * 4)), ox = cx * CHUNK_PX, oy = cy * CHUNK_PX;
      F4.fill(0);
      g.blds.forEach((r, i) => { if (i < 63 && r.length >= 10 && isFinite(r[6])) { const j = (i + 1) * 4; F4[j] = r[6] - ox; F4[j + 1] = r[7] - oy; F4[j + 2] = r[8] - ox; F4[j + 3] = r[9] - oy; } });
    }
    if (under && s.bids && under.length >= T * T * 4) {
      if (!s.t[3]) s.t[3] = glTex(gl, T, T);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, pk.w);
      gl.bindTexture(gl.TEXTURE_2D, s.t[3]); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, under);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      s.under = true;
    } else s.under = false;
    s.real = true; s.src = null;
    return true;
  }
  // flags: what the flat stand-in is (F_GROUND; F_GROUND | F_WATER for open sea, which the light pass then rolls
  // with waves like the baked sea)
  setChunkFallback(cx, cy, source, flags = F_GROUND) {
    if (this.lost || !source) return false;
    const ex = this.chunks.get(ckey(cx, cy));
    if (ex && (ex.real || ex.src === source)) return true;
    const gl = this.gl, s = this._slot(cx, cy), T = this.ctx;
    let src = source;
    const sw = source.width || source.videoWidth || 0, sh = source.height || source.videoHeight || 0;
    if (sw !== T || sh !== T) {
      if (!this.scaleCv) { this.scaleCv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(T, T) : document.createElement('canvas'); this.scaleCv.width = this.scaleCv.height = T; this.scaleG = this.scaleCv.getContext('2d'); }
      this.scaleG.clearRect(0, 0, T, T); this.scaleG.imageSmoothingEnabled = false;
      this.scaleG.drawImage(source, 0, 0, T, T);
      src = this.scaleCv;
    }
    gl.bindTexture(gl.TEXTURE_2D, s.t[0]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    // flat ground: z 0, its flags (F_GROUND), the up normal, no glow
    this._clearTex(s.t[1], 0, 0, flags / 255, OCT_MID / 255); this._clearTex(s.t[2], 0, 0, 0, OCT_MID / 255);
    s.real = false; s.src = source; s.under = false; s.bids = null;
    return true;
  }
  // every chunk of a layer gone (the subway's, baked from a window the page has since moved on from)
  dropLayer(layer) { for (const s of [...this.chunks.values()]) if ((s.layer | 0) === layer) this.dropChunk(s.cx, s.cy, layer); }
  dropChunk(cx, cy, layer = 0) {
    const k = ckey(cx, cy, layer), s = this.chunks.get(k);
    if (!s) return;
    this.chunks.delete(k); s.key = -1; s.real = false; s.src = null; s.used = 0;
  }

  // ---- sprite atlas -----------------------------------------------------------------------------------------
  hasSprite(key) { return this.sprites.has(key); }
  spriteInfo(key) { return this.sprites.get(key) || null; }
  dropSprite(key) { const r = this.sprites.get(key); if (r) this._unlink(r); }
  _unlink(r) { const l = r.shelf.list, i = l.indexOf(r); if (i >= 0) l.splice(i, 1); this.sprites.delete(r.key); }
  _clearShelf(s) { this.evicted = (this.evicted || 0) + s.list.length; for (const r of s.list) this.sprites.delete(r.key); s.list.length = 0; s.x = 0; }
  // a w x h rectangle in the atlas: a shelf of similar height with room, a new shelf, or the least recently
  // drawn shelf (then page) that was not drawn this frame
  _place(w, h) {
    const f = this.frameNo, slack = Math.max(8, h >> 2);
    for (const pg of this.pages) for (const s of pg.shelves) if (s.h >= h && s.h <= h + slack && s.x + w <= ATLAS_PX) return this._take(s, w);
    const sh = (h + 3) & ~3;
    for (const pg of this.pages) if (pg.y + sh <= ATLAS_PX) { const s = { page: pg, y: pg.y, h: sh, x: 0, used: 0, list: [] }; pg.y += sh; pg.shelves.push(s); return this._take(s, w); }
    let best = null;
    for (const pg of this.pages) for (const s of pg.shelves) if (s.h >= h && s.used < f && (!best || s.used < best.used || (s.used === best.used && s.h < best.h))) best = s;
    if (best) { this._clearShelf(best); return this._take(best, w); }
    let bp = null;
    for (const pg of this.pages) if (pg.used < f && (!bp || pg.used < bp.used)) bp = pg;
    if (!bp) return null;
    for (const s of bp.shelves) this._clearShelf(s);
    bp.shelves.length = 0; bp.y = sh;
    const s = { page: bp, y: 0, h: sh, x: 0, used: 0, list: [] }; bp.shelves.push(s);
    return this._take(s, w);
  }
  _take(s, w) { const x = s.x; s.x += w; return { s, x }; }
  _rec(key, w, h) {
    let r = this.sprites.get(key);
    if (r && (r.w !== w || r.h !== h)) { this._unlink(r); r = null; }
    if (r) return r;
    const pl = this._place(w, h);
    if (!pl) return null;
    r = { key, layer: pl.s.page.i, x: pl.x, y: pl.s.y, w, h, ax: 0, ay: 0, ap: 1, shelf: pl.s, used: 0 };
    pl.s.list.push(r); this.sprites.set(key, r);
    // (a fresh upload counts as a use: what was just asked for ahead isn't the first thing pushed out)
    if (pl.s.used < this.frameNo) pl.s.used = this.frameNo;
    if (pl.s.page.used < this.frameNo) pl.s.page.used = this.frameNo;
    return r;
  }
  _subImage(r, plane, data) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas[plane]);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, r.x, r.y, r.layer, r.w, r.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }
  uploadSprite(key, g) {
    if (this.lost || !g) return false;
    if ((g.w | 0) <= 0 || (g.h | 0) <= 0) return false;
    let pk = g.p0 ? g : this._pack(g), ap = g.ap || 1;
    // at full resolution (made on this thread): to art pixels first
    if (ap < this.ap) { pk = downsample2({ w: g.w | 0, h: g.h | 0, ax: g.ax ?? 0, ay: g.ay ?? 0, p0: pk.p0, p1: pk.p1, p2: pk.p2 }); ap = this.ap; }
    const W0 = pk.w | 0, H0 = pk.h | 0;
    // crop to what is drawn (a voxel render is a square round its model): the atlas holds twice as much
    const A = pk.p0;
    let x0 = W0, y0 = H0, x1 = -1, y1 = -1;
    for (let y = 0, j = 3; y < H0; y++) {
      let rowAny = false;
      for (let x = 0; x < W0; x++, j += 4) if (A[j] > 127) { rowAny = true; if (x < x0) x0 = x; if (x > x1) x1 = x; }
      if (rowAny) { if (y < y0) y0 = y; y1 = y; }
    }
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w > ATLAS_PX || h > ATLAS_PX) return false;
    const r = this._rec(key, w, h);
    if (!r) return false;
    r.ax = (pk.ax ?? g.ax ?? 0) - x0; r.ay = (pk.ay ?? g.ay ?? 0) - y0; r.ap = ap;
    if (w === W0 && h === H0) { this._subImage(r, 0, pk.p0); this._subImage(r, 1, pk.p1); this._subImage(r, 2, pk.p2); return true; }
    // the cropped rectangle copied out on the CPU: a 3D upload with UNPACK_SKIP_ROWS is refused by browsers
    // (INVALID_OPERATION unless UNPACK_IMAGE_HEIGHT is set too), which left every sprite with empty top rows
    // (vehicles, animals, crates, trains, effects) resident but blank
    const n = w * h * 4, C = this._cropScratch(n);
    for (let i = 0; i < 3; i++) {
      const src = i === 0 ? pk.p0 : i === 1 ? pk.p1 : pk.p2, dst = C[i];
      for (let y = 0; y < h; y++) { const a = ((y0 + y) * W0 + x0) * 4; dst.set(src.subarray(a, a + w * 4), y * w * 4); }
      this._subImage(r, i, dst.subarray(0, n));
    }
    return true;
  }
  // a canvas as a sprite (1 texel = 1 world px: not on the art grid; the game no longer uses it): albedo from
  // the canvas, a normal facing the camera, z rising 1 px per row from the bottom row (opts.flat: lying on the
  // ground, z 0, normal up), opts.flags, opts.emissive 0..1 (glows with its own colour; reads the canvas back once)
  uploadSpriteFromCanvas(key, canvas, ax, ay, opts = EMPTY) {
    if (this.lost || !canvas) return false;
    const w = canvas.width | 0, h = canvas.height | 0;
    if (w <= 0 || h <= 0 || w > ATLAS_PX || h > ATLAS_PX) return false;
    const r = this._rec(key, w, h);
    if (!r) return false;
    r.ax = ax ?? w / 2; r.ay = ay ?? h; r.ap = 1;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas[0]);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, r.x, r.y, r.layer, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    const n4 = w * h * 4, S = this._scratch(n4), p1 = S[1].subarray(0, n4), p2 = S[2].subarray(0, n4);
    const flat = !!opts.flat, fl = (opts.flags | 0) & 255, ex = flat ? OCT_MID : CAM_OCT[0], ey = flat ? OCT_MID : CAM_OCT[1];
    let px = null, ek = 0;
    if (opts.emissive > 0 && canvas.getContext) { const c2 = canvas.getContext('2d'); if (c2) { px = c2.getImageData(0, 0, w, h).data; ek = Math.pow(Math.min(1, opts.emissive), 1 / 2.2); } }
    for (let y = 0, j = 0; y < h; y++) {
      const z = flat ? 0 : h - 1 - y;
      for (let x = 0; x < w; x++, j += 4) {
        p1[j] = z & 255; p1[j + 1] = z >> 8; p1[j + 2] = fl; p1[j + 3] = ex;
        if (px) { p2[j] = px[j] * ek; p2[j + 1] = px[j + 1] * ek; p2[j + 2] = px[j + 2] * ek; } else { p2[j] = 0; p2[j + 1] = 0; p2[j + 2] = 0; }
        p2[j + 3] = ey;
      }
    }
    this._subImage(r, 1, p1); this._subImage(r, 2, p2);
    return true;
  }

  // ---- the frame ----------------------------------------------------------------------------------------------
  // f: {camX, camY, zoom, viewW, viewH, time, preset, wet, quality, +flash, +fog}
  beginFrame(f) {
    this.tNow = performance.now();   // (the frame's time: a walk-in's dissolve the same step on every chunk of it)
    if (this.lost || this.disposed) return false;
    if (f.quality !== undefined && clampQ(f.quality) !== this.q) this.setQuality(f.quality);
    this.frameNo++; this.inFrame = true;
    this.nInst = 0; this.nDec = 0; this.nXr = 0; this.nLights = 0; this.nCuts = 0; this.cuts ||= new Float32Array(16);
    const P = f.preset || PRESETS_GAME.noon, T = LIGHT_TIERS[this.q];
    this.P = P; this.time = f.time || 0; this.wet = f.wet || 0; this.flash = f.flash || 0; this.fog = f.fog || 0;
    if (f.fades !== undefined) this.fades = f.fades;
    this.clr = f.clear || null;                                    // the clear spaces round figures in a see-through building (uClr)
    this.dry = f.dry || null;                                      // the room you're in, world px [x0, y0, x1, y1]: no rain on it (lightgame.js dryR)
    this.wind = f.wind || null;                                    // [strength, gustiness, dir x, dir y]
    this.push = f.push || null;                                    // who parts the grass (uPush: PUSH_N x [x, y, radius, strength])
    this.gd = f.gd || null; this.ft = f.ft || 0;                   // the gust patches' travel, the flutter clock (wind.js)
    this.air = f.air || null;                                      // how far the air has carried things (wind.js air)
    this.bio = f.bio || null;                                      // the sea's sparkle tonight: [strength, seed] (atmos.js bioAt)
    this.zoom = f.zoom > 0 ? f.zoom : 1; this.camX = +f.camX || 0; this.camY = +f.camY || 0;
    this.layer = f.layer | 0;                                      // (the chunks drawn: 0 the city's, 1 the subway's tunnel)
    // margins: the shadow reach on the side the sun is, room above for wet reflections, a little slack
    const sd = P.sunDir || PRESET_DEFAULTS.sunDir, sl = Math.hypot(sd[0], sd[1], sd[2]) || 1, sz = sd[2] / sl;
    const reach = sz > 0.02 ? Math.min(P.shadowLen ?? 0, T.contact ? 36 : T.reach) : 0;
    const dx = sd[0] / sl * reach, dy = (sd[1] / sl - sz) * reach;
    const mL = 8 + r16(-dx), mR = 8 + r16(dx), mB = 8 + r16(dy);
    let mT = 8 + r16(-dy);
    if (Math.max(P.wet ?? 0, this.wet) > 0 && T.refl) mT = Math.max(mT, 64);
    const hw = Math.ceil((f.viewW > 0 ? f.viewW : this.cv.width / (this.zoom * this.dpr)) / 2) + 2;
    const hh = Math.ceil((f.viewH > 0 ? f.viewH : this.cv.height / (this.zoom * this.dpr)) / 2) + 2;
    this.SW = Math.min(this.maxTex, 2 * hw + mL + mR); this.SH = Math.min(this.maxTex, 2 * hh + mT + mB);
    this.margins = [mL, mT, mR, mB]; // (+ the scene's margins round the view: the host bakes what they cover)
    this.ox = Math.floor(this.camX) - hw - mL; this.oy = Math.floor(this.camY) - hh - mT;
    this.view[0] = mL; this.view[1] = mT; this.view[2] = 2 * hw; this.view[3] = 2 * hh;
    this.org[0] = ((this.ox % 8192) + 8192) % 8192; this.org[1] = ((this.oy % 8192) + 8192) % 8192;
    return true;
  }
  // x, y: the world ground point of the sprite's anchor; z0: the ground height under it
  drawSprite(key, x, y, z0 = 0, o = EMPTY) {
    if (!this.inFrame) return false;
    const r = this.sprites.get(key);
    if (!r) return false;
    const alpha = o.alpha ?? 1;
    if (alpha <= 0) return true;
    // the top-left snapped to the art grid (whole art pixels of the world), so a sprite's pixels line up with
    // the ground's
    const k = r.ap, W = r.w * k, H = r.h * k;
    const dx = Math.round((x - (o.flipX ? r.w - r.ax : r.ax) * k) / k) * k - this.ox, dy = Math.round((y - z0 - r.ay * k) / k) * k - this.oy;   // (mirrored: about its anchor)
    if (dx >= this.SW || dy >= this.SH || dx + W <= 0 || dy + H <= 0) return true;
    const f = this.frameNo;
    r.used = f; r.shelf.used = f; this.pages[r.layer].used = f;
    if (this.nInst * FL >= this.inst.length) this.inst = this._grow(this.inst, this.ibSpr);
    const A = this.inst, b = this.nInst++ * FL, t = o.tint;
    A[b] = dx; A[b + 1] = dy; A[b + 2] = W; A[b + 3] = H;
    A[b + 4] = r.x; A[b + 5] = r.y; A[b + 6] = r.layer; A[b + 7] = (o.flipX ? 1 : 0) | (o.shadow === false ? 2 : 0) | (o.air ? 4 : 0) | (o.sky ? 8 : 0) | (o.cut ? this._cut(o.cut) << 4 : 0) | (o.win ? 128 : 0);
    A[b + 8] = z0; A[b + 9] = alpha; A[b + 10] = o.flash || 0; A[b + 11] = k;
    A[b + 12] = t ? t[0] : 1; A[b + 13] = t ? t[1] : 1; A[b + 14] = t ? t[2] : 1; A[b + 15] = o.win ? o.win - z0 - this.oy : o.under || 0;
    if (o.xray) {
      if (this.nXr * FL >= this.xr.length) this.xr = this._grow(this.xr, this.ibXr);
      const X = this.xr, xb = this.nXr++ * FL;
      for (let i = 0; i < FL; i++) X[xb + i] = A[b + i];
      X[xb + 15] = o.xrayTop || 0;   // (the x-ray's copy: its own parts drawn on their own stand this tall over z0)
    }
    return true;
  }
  // o.cut [nx, ny, px, py]: none of it past that ground line (4 a frame)
  _cut(q) {
    const C = this.cuts, d = q[0] * (q[2] - this.ox) + q[1] * (q[3] - this.oy);
    for (let i = 0; i < this.nCuts; i++) if (Math.abs(C[4 * i] - q[0]) + Math.abs(C[4 * i + 1] - q[1]) + Math.abs(C[4 * i + 2] - d) < 1e-3) return i + 1;
    if (this.nCuts >= 4) return 0;
    const i = this.nCuts++;
    C[4 * i] = q[0]; C[4 * i + 1] = q[1]; C[4 * i + 2] = d;
    return i + 1;
  }
  drawDecal(key, x, y, angle = 0, alpha = 1, z0 = 0, zt = 0) {
    if (!this.inFrame) return false;
    const r = this.sprites.get(key);
    if (!r) return false;
    if (alpha <= 0) return true;
    const ax = Math.round(x) - this.ox, ay = Math.round(y - z0) - this.oy, ext = (r.w + r.h + 2) * r.ap;
    if (ax - ext >= this.SW || ay - ext >= this.SH || ax + ext <= 0 || ay + ext <= 0) return true;
    const f = this.frameNo;
    r.used = f; r.shelf.used = f; this.pages[r.layer].used = f;
    if (this.nDec * FL >= this.dec.length) this.dec = this._grow(this.dec, this.ibDec);
    const D = this.dec, b = this.nDec++ * FL;
    D[b] = ax; D[b + 1] = ay; D[b + 2] = Math.cos(angle); D[b + 3] = Math.sin(angle);
    D[b + 4] = r.x; D[b + 5] = r.y; D[b + 6] = r.layer; D[b + 7] = 0;
    D[b + 8] = r.w; D[b + 9] = r.h; D[b + 10] = r.ax; D[b + 11] = r.ay;
    D[b + 12] = alpha; D[b + 13] = z0; D[b + 14] = r.ap; D[b + 15] = zt;
    return true;
  }
  // L: {x, y (world ground point), z (height), r (radius px), col [r,g,b] 0..1, k, cone?: {a, spread, len}}
  addLight(L) {
    if (!this.inFrame) return;
    if ((this.nLights + 1) * LIGHT_FLOATS > this.lrec.length) { const a = new Float32Array(this.lrec.length * 2); a.set(this.lrec); this.lrec = a; }
    const R = this.lrec, b = this.nLights++ * LIGHT_FLOATS, c = L.cone, col = L.col;
    R[b] = L.x; R[b + 1] = L.y; R[b + 2] = L.z || 0; R[b + 3] = c ? (c.len || L.r || 200) : (L.r || 100);
    R[b + 4] = col[0]; R[b + 5] = col[1]; R[b + 6] = col[2]; R[b + 7] = L.k ?? 1;
    if (c) { const sp = Math.max(0.05, c.spread || 0.4); R[b + 8] = Math.cos(c.a || 0); R[b + 9] = Math.sin(c.a || 0); R[b + 10] = Math.cos(sp); R[b + 11] = Math.cos(sp * 0.45); }
    else { R[b + 8] = 0; R[b + 9] = 0; R[b + 10] = -2; R[b + 11] = -2; }
  }
  _grow(arr, glBuf) {
    const a = new Float32Array(arr.length * 2); a.set(arr);
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, glBuf); gl.bufferData(gl.ARRAY_BUFFER, a.byteLength, gl.DYNAMIC_DRAW);
    return a;
  }
  endFrame() {
    if (!this.inFrame) return;
    this.inFrame = false;
    if (this.lost) return;
    const gl = this.gl, t0 = performance.now();
    this.tPrev = t0;
    if (this.profile) for (const k in this.timesLast) this.timesLast[k] = 0;
    this._tqBegin();
    this._ensureScene(this.SW, this.SH);
    this._passStatic(); this.markPass('static');
    this._passDecals(); this.markPass('decals');
    this._passSprites(); this.markPass('sprites');
    this._passGhost();
    const LS = this.LS;
    LS.A = this.tA; LS.B = this.tB; LS.C = this.tC; LS.w = this.SW; LS.h = this.SH; LS.preset = this.P;
    LS.wet = this.wet; LS.time = this.time; LS.flash = this.flash; LS.fog = this.fog; LS.dry = this.dry;
    LS.clouds = this.clouds;   // (cloud shadows: on unless the debug menu switched them off on this screen - lightgame.js CLOUD)
    const WO = LS.worg || (LS.worg = [0, 0]); WO[0] = this.ox; WO[1] = this.oy; LS.wind = this.wind; LS.air = this.air; LS.bio = this.bio;
    LS.can = this._canopyInView() ? this.canopy : null; LS.canTex = this.tCan;
    LS.nL = this._packLights(); LS.ubo = this.uboBuf; LS.out = this.fbOut; LS.mark = this.profile ? this._mark : null;
    this.light.bin(this.ubo, LS.nL, this.SW, this.SH, Math.max(this.P.wet ?? 0, this.wet) > 0);
    this.light.render(LS);
    this._passPresent(); this.markPass('present');
    this._passXray(); this.markPass('xray');
    this._tqEnd();
    this.last.sprites = this.nInst; this.last.decals = this.nDec; this.last.lights = this.nLights; this.cpuMs = ema(this.cpuMs, performance.now() - t0);
    if (this.profile) { let s = 0; for (const k in this.times) s += this.times[k]; this.msGpu = s; }
    else if (!this.timer) this.msGpu = this.cpuMs;
    gl.bindVertexArray(null);
  }
  // profiling (opts.profile): wait for the GPU after each pass and keep a running average per pass. A
  // 1-pixel readPixels is the sync point (gl.finish does not wait for Chrome's GPU process).
  markPass(name) {
    if (!this.profile) return;
    const gl = this.gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.px1);
    const t = performance.now();
    this.times[name] = ema(this.times[name], t - this.tPrev); this.timesLast[name] = t - this.tPrev;
    this.tPrev = t;
  }
  _tqBegin() {
    const ext = this.timer;
    if (!ext || this.qCur) return;
    const gl = this.gl, q = this.qFree.pop() || gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q); this.qCur = q;
  }
  _tqEnd() {
    const ext = this.timer;
    if (!ext || !this.qCur) return;
    const gl = this.gl;
    gl.endQuery(ext.TIME_ELAPSED_EXT); this.qPend.push(this.qCur); this.qCur = null;
    while (this.qPend.length) {
      const q = this.qPend[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT), disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      this.qPend.shift(); this.qFree.push(q);
      if (!disjoint) this.msGpu = ema(this.msGpu, ns / 1e6);
    }
  }
  _freeScene() {
    const gl = this.gl;
    for (const t of [this.tA, this.tB, this.tC]) if (t) gl.deleteTexture(t);
    if (this.rbDepth) gl.deleteRenderbuffer(this.rbDepth);
    if (this.fbScene) gl.deleteFramebuffer(this.fbScene);
    if (this.fbOut) gl.deleteFramebuffer(this.fbOut);
    this.tA = this.tB = this.tC = this.rbDepth = this.fbScene = this.fbOut = null; this.cw = this.ch = 0;
  }
  // the scene targets: grown in 128 px steps when a view needs more, never per frame - with a quarter to spare (the view
  // widens as you speed up: three growths on a drive's first seconds, a dozen textures each, made again: perf, 12-04)
  _ensureScene(w, h) {
    if (this.fbScene && w <= this.cw && h <= this.ch) return;
    const gl = this.gl;
    const cw = Math.min(this.maxTex, Math.max(this.cw, Math.ceil(w / 128) * 128)), ch = Math.min(this.maxTex, Math.max(this.ch, Math.ceil(h / 128) * 128));
    this._freeScene();
    this.tA = glTex(gl, cw, ch, true); this.tB = glTex(gl, cw, ch, false); this.tC = glTex(gl, cw, ch, true);
    this.rbDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rbDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, cw, ch);
    this.fbScene = glFbo(gl, [this.tA, this.tB, this.tC], this.rbDepth);
    this.fbOut = glFbo(gl, [this.tA]);
    this.cw = cw; this.ch = ch;
    this.light.ensure(cw, ch);
  }
  _passStatic() {
    const gl = this.gl, p = this.pStatic, u = p.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbScene); gl.viewport(0, 0, this.SW, this.SH);
    gl.drawBuffers(this.DB3);
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE);
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.clearBufferfv(gl.COLOR, 0, Z4); gl.clearBufferfv(gl.COLOR, 1, Z4); gl.clearBufferfv(gl.COLOR, 2, Z4); gl.clearBufferfv(gl.DEPTH, 0, ONE);
    gl.useProgram(p.p); gl.bindVertexArray(this.vaoQuad);
    gl.uniform2f(u.uScene, this.SW, this.SH);
    const W = this.wind, sway = W && this.swayOn !== false ? QUALITY[this.q].sway : 0; // (swayOn: Settings' "Wind sway")
    gl.uniform1i(u.uSway, sway);
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.tWN);
    if (sway) { const G = this.gd; gl.uniform4f(u.uWind, W[0], W[1], W[2], W[3]); gl.uniform4f(u.uGust, G ? G[0] : 0, G ? G[1] : 0, G ? G[2] : 0, G ? G[3] : 0); gl.uniform1f(u.uFlut, this.ft); gl.uniform4fv(u.uPush, this.push || PUSH0); }
    const fades = this.fades && this.fades.size ? this.fades : null, FA = this._fadeArr || (this._fadeArr = new Float32Array(64));
    const c0 = Math.floor(this.ox / CHUNK_PX), c1 = Math.floor((this.ox + this.SW - 1) / CHUNK_PX), r0 = Math.floor(this.oy / CHUNK_PX), r1 = Math.floor((this.oy + this.SH - 1) / CHUNK_PX);
    let n = 0;
    const GL = this.ghosts || (this.ghosts = []);
    GL.length = 0;
    for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
      const s = this.chunks.get(ckey(cx, cy, this.layer));
      if (!s) continue;
      s.used = this.frameNo;
      for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, s.t[i]); }
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, s.under && s.t[3] ? s.t[3] : s.t[0]);
      let on = 0;
      if (fades && s.under && s.t[3] && s.bids) {
        FA.fill(0);
        for (let i = 0; i < s.bids.length && i < 63; i++) { const f = fades.get(s.bids[i]); if (f) { FA[i + 1] = f; on = 1; } }
        if (on) { gl.uniform1fv(u.uFade, FA); gl.uniform4fv(u.uFoot, s.foot); gl.uniform4fv(u.uClr, this.clr || CLR0); (s.fa || (s.fa = new Float32Array(64))).set(FA); s.gx = cx; s.gy = cy; GL.push(s); }
      }
      gl.uniform1f(u.uFadeOn, on);
      const xk = s.xf ? ((this.tNow || performance.now()) - s.xf) / XF_MS : -1;
      if (xk >= 1) s.xf = 0;
      if (xk >= 0 && xk < 1 && s.pt) { for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE9 + i); gl.bindTexture(gl.TEXTURE_2D, s.pt[i]); } gl.uniform1f(u.uX, Math.max(0.001, xk)); } else gl.uniform1f(u.uX, -1);
      const x = cx * CHUNK_PX - this.ox, y = cy * CHUNK_PX - this.oy;
      gl.uniform4f(u.uRect, x, y, CHUNK_PX, CHUNK_PX); gl.uniform2f(u.uOff, x, y); gl.uniform2f(u.uChunk, cx * CHUNK_PX, cy * CHUNK_PX);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      n++;
    }
    this.last.chunks = n;
  }
  // the ghosts of the fading buildings back over whatever drew over them (GHOST_FS)
  _passGhost() {
    const GL = this.ghosts;
    if (!this.nInst || !GL || !GL.length) return;
    const gl = this.gl, p = this.pGhost, u = p.u;
    gl.drawBuffers(this.DBG); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false); gl.depthFunc(gl.GREATER);
    gl.useProgram(p.p); gl.bindVertexArray(this.vaoQuad);
    gl.uniform2f(u.uScene, this.SW, this.SH); gl.uniform4fv(u.uClr, this.clr || CLR0);
    for (const s of GL) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.t[0]); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, s.t[2]);
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, s.t[3]);
      gl.uniform1fv(u.uFade, s.fa); gl.uniform4fv(u.uFoot, s.foot);
      const x = s.gx * CHUNK_PX - this.ox, y = s.gy * CHUNK_PX - this.oy;
      gl.uniform4f(u.uRect, x, y, CHUNK_PX, CHUNK_PX); gl.uniform2f(u.uOff, x, y); gl.uniform2f(u.uChunk, s.gx * CHUNK_PX, s.gy * CHUNK_PX);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.drawBuffers(this.DB3);
  }
  _bindAtlas() { const gl = this.gl; for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas[i]); } }
  _passDecals() {
    if (!this.nDec) return;
    const gl = this.gl, p = this.pDecal;
    gl.drawBuffers(this.DB1);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(p.p); gl.bindVertexArray(this.vaoDec); this._bindAtlas();
    gl.uniform2f(p.u.uScene, this.SW, this.SH); gl.uniform2i(p.u.org, this.org[0], this.org[1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibDec); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dec, 0, this.nDec * FL);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nDec);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.drawBuffers(this.DB3);
  }
  _passSprites() {
    if (!this.nInst) return;
    const gl = this.gl, p = this.pSprite;
    gl.useProgram(p.p); gl.bindVertexArray(this.vaoSpr); this._bindAtlas();
    gl.uniform2f(p.u.uScene, this.SW, this.SH); gl.uniform2i(p.u.org, this.org[0], this.org[1]); gl.uniform4fv(p.u.uCut, this.cuts);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibSpr); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.inst, 0, this.nInst * FL);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nInst);
  }
  // cull the frame's lights to the scene, keep the best k * r up to the tier's count, scene coordinates
  _packLights() {
    const gl = this.gl, maxL = LIGHT_TIERS[this.q].maxL, R = this.lrec, idx = this.lidx, sc = this.lsc, U = this.ubo;
    const x0 = this.ox, y0 = this.oy, x1 = x0 + this.SW, y1 = y0 + this.SH;
    let m = 0;
    for (let i = 0; i < this.nLights; i++) {
      const b = i * LIGHT_FLOATS, x = R[b], y = R[b + 1], z = R[b + 2], r = R[b + 3];
      if (x + r < x0 || x - r > x1 || y + r + 30 + z * 1.4 < y0 || y - z - 2 * r > y1) continue;
      const s = R[b + 7] * r * (R[b + 10] > -1.5 ? 1.3 : 1);
      if (m === maxL && s <= sc[m - 1]) continue;
      let j = m < maxL ? m++ : m - 1;
      while (j > 0 && sc[j - 1] < s) { sc[j] = sc[j - 1]; idx[j] = idx[j - 1]; j--; }
      sc[j] = s; idx[j] = i;
    }
    for (let k = 0; k < m; k++) {
      const b = idx[k] * LIGHT_FLOATS, o = k * LIGHT_FLOATS;
      U[o] = R[b] - x0; U[o + 1] = R[b + 1] - y0;
      for (let i = 2; i < LIGHT_FLOATS; i++) U[o + i] = R[b + i];
    }
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.uboBuf);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, U, 0, Math.max(1, m) * LIGHT_FLOATS);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    this.lightsUsed = m;
    return m;
  }
  _passPresent() {
    const gl = this.gl, p = this.pPresent, u = p.u, W = this.cv.width, H = this.cv.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(p.p); gl.bindVertexArray(this.vaoTri);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tA);
    // nearest at about 1:1 and at whole scales (crisp, offset snapped to device px), sharp bilinear between
    // (even texel sizes, so no shimmer while scrolling), a 4-tap area filter when shrinking
    const s = this.zoom * this.dpr, near = (s >= 0.92 && s < 1.1) || (s >= 1.9 && Math.abs(s - Math.round(s)) < 0.02);
    const mode = this.presentMode ?? (near ? 0 : s >= 1 ? 1 : 2);
    let offX = this.camX - this.ox - W / (2 * s), offY = this.camY - this.oy - H / (2 * s);
    if (mode === 0) { offX = Math.round(offX * s) / s; offY = Math.round(offY * s) / s; }
    const pr = this.pres; pr.s = s; pr.offX = offX; pr.offY = offY;
    gl.uniform2f(u.uCanvas, W, H); gl.uniform2f(u.uTex, this.cw, this.ch); gl.uniform2f(u.uMax, this.SW, this.SH); gl.uniform2f(u.uOff, offX, offY);
    gl.uniform1f(u.uInvS, 1 / s); gl.uniform1f(u.uS, s); gl.uniform1f(u.uVign, this.P.vign ?? PRESET_DEFAULTS.vign); gl.uniform1i(u.uMode, mode);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  _passXray() {
    if (!this.nXr) return;
    const gl = this.gl, p = this.pXray, u = p.u, pr = this.pres;
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(p.p); gl.bindVertexArray(this.vaoXr); this._bindAtlas();
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.tB);
    gl.uniform2f(u.uCanvas, this.cv.width, this.cv.height); gl.uniform2f(u.uOff, pr.offX, pr.offY); gl.uniform1f(u.uS, pr.s); gl.uniform1f(u.uInvS, 1 / pr.s);
    gl.uniform2f(u.uMax, this.SW, this.SH); gl.uniform4f(u.uCol, 0.62, 0.8, 1.0, 0.5);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibXr); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.xr, 0, this.nXr * FL);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nXr);
    gl.disable(gl.BLEND);
  }

  // ---- numbers ------------------------------------------------------------------------------------------------
  stats() {
    let baked = 0, shelves = 0;
    for (const s of this.chunks.values()) if (s.real) baked++;
    for (const pg of this.pages) shelves += pg.shelves.length;
    const T2 = this.ctx * this.ctx;
    const bytes = this.slots.length * T2 * 12 + this.slots.filter((x) => x.t[3]).length * T2 * 4 + this.pages.length * ATLAS_PX * ATLAS_PX * 12 + this.cw * this.ch * 14 + (this.light ? this.light.bytes() : 0);
    return {
      chunks: this.chunks.size, baked, slots: this.slots.length, sprites: this.sprites.size, pages: this.pages.length, shelves, artPx: this.ap, evicted: this.evicted || 0,
      gpuMB: Math.round(bytes / 1048576 * 10) / 10, msGpuApprox: Math.round(this.msGpu * 100) / 100, lights: this.lightsUsed,
      lightsIn: this.last.lights, drawn: this.last.sprites, decals: this.last.decals, chunksDrawn: this.last.chunks, quality: this.q,
      scene: [this.SW, this.SH], capacity: [this.cw, this.ch], timer: this.profile ? 'sync' : this.timer ? 'ext' : 'cpu', passes: this.times,
    };
  }
}
