// Art v2 in the game: the ground of one world chunk (docs/art-v2/GAME-RENDERER.md, "Ground: groundbake.js").
//
//   bakeGround(M, cx, cy, opt) -> GBuf 768 x 768, ax = ay = 0, covering world X [cx*768, +768) and screen Y
//   (= world Y at z 0) [cy*768, +768); groundSteps(...) is the same as a generator that yields between its
//   phases (a worker answers other jobs in between). M is the CityMap from shared/map.js generateCity() or its structured
//   clone (fields are read directly, no methods). opt: { quality 0..3, seed (default M.seed), deckZ (bridge
//   deck height, default 6) }. Pure, deterministic (no Math.random), worker safe; the scratch buffers are
//   allocated once per worker (about 22 MB) and reused, the result's typed arrays are fresh (transferable).
//   Quality: 0 materials, markings and water only (flat grass); 1 + dense turf, manholes, drains, arrows and
//   half the strewn cover; 2 full cover; 3 half again more cover. All tiers cost about the same (~250 ms CPU).
//   bakeSwatches(names, opt) -> GBuf: the materials laid out like the E1 sheet (a preview: tools/art2).
//   groundHeight(M, x, y, deckZ) -> px: the baked surface height under a moving thing (its z0 on pavements,
//   piers and bridge decks: sidewalks are z 3 per the contract, so feet would otherwise be depth-clipped).
//   Development: opt.profile adds G.prof (ms per phase), opt.debug adds G.debug (the window's material map).
//
// How a chunk is made (all in a window 48 px wider than the chunk on every side, so neighbourhood work - kerbs,
// shore distances, decorations that spill over - agrees across chunk borders):
//   1. tiles   per-tile facts for the window: type, district (style, wealth, walk / plaza / road textures),
//              biome (terrainCls), zone, sea / river / lake, water depth (deep tiles, distance to land), the
//              land's material (lawn, park, clover, meadow, pasture, forest floor, dry grass, alpine, dirt,
//              desert with hardpan, red rock, scree, beach, shingle, rock shore, dunes, crops, quarry, golf...)
//   2. vectors the ground-level roads of M.edges as distance fields (owning edge, along s, across v): asphalt
//              (hw), sidewalks (city kinds, 2 - 2.6 tiles like the tile raster), gravel shoulders (county
//              roads), cul-de-sac bulbs, rounded kerb returns at every junction corner (fillets), ramp gores,
//              bridge decks over water, the ground part of ramps (gravel under their lifted part); driveways
//              (M.homes garages), gas station aprons and pump islands (M.pumps); the railway (ballast,
//              sleepers, rails, level-crossing panels, trestle decks over water) and station platforms
//   3. classes per pixel: soft ground blends organically between tiles (domain-warped lookups), coastlines
//              and lawn / paving edges are smoothed (blurred tile fields, thresholded), hard ground stays square
//   4. shores  a chamfer distance to the land / water boundary: foam, wet sand, clear shallows, quay walls
//   5. paint   every material from ground.js GSHADE (E1 sheet) and the water from water.js waterPx, with normals for
//              relief; heights: sidewalks and plazas z 3, docks 4, kerb faces 3..1, bridge decks up to deckZ,
//              platforms 6, crops 2-5, rails 3, parapets, bollards and pilings up to deckZ + 9
//   6. roads   lane lines from laneOffset, double yellow, dashes, edge lines, concrete or planted medians, stop
//              lines, zebras (herringbone brick crosswalks in rich districts) from zebraCrossings, arrows, gore
//              chevrons, parking stalls with oil stains (M.parking), courts and pitches (M.venues), runway and
//              taxiway marks, race-track kerbs, wear by district wealth (tyre tracks, hairline and alligator
//              cracks, patches, potholes, gutter puddles), gutter grime, manholes, drains, red kerbs at hydrants
//   7. decor   by quality: dense E1-style turf on lawns, parks and meadows; leaves and tree pits under trees
//              (M.props), litter by wealth, weeds, pebbles, shells, starfish, seaweed, cones, twigs, mushrooms;
//              upright cover (z 1-14): flowers, seed heads, ferns, reeds, dune grass, dry tufts, scrub, lilies
// Flags: ground F_GROUND | F_WET (rain darkens it), water F_GROUND | F_WATER, puddles F_GROUND | F_WATER | F_WET;
// cover and crops add F_LEAF (mown turf also F_NOCAST: self-shaded, it casts no shadow).
import { GBuf, F_GROUND, F_WATER, F_WET, F_LEAF, F_NOCAST } from '../gbuf.js';
import { MAT, ramp } from '../palette.js';
import { GSHADE, GS, gsReset, coverSprite, turfGround, turfFlat, cloverAt, hh, vnc, worley, shadeStep as sd } from '../ground.js';
import { edgeCovers } from '../../../shared/covers.js';
import { WATER, waterTiles, waterPx, waterAt, waterOff, WK } from '../water.js';
import { T, TILE } from '../../../shared/constants.js';
import { DISTRICTS, WILD_STYLES, terrainAt, railAt, wildBiome, deckOnDry, reliefMetres } from '../../../shared/mapcore.js';
import { Z } from '../../../shared/layoutcore.js';
import { laneOffset, zebraCrossings, edgeZ } from '../../../shared/roadcore.js';
import { drawText } from '../font.js';

export const CHUNK = 768;
// the desert's towns (Lucky Mesa, Copper Gulch): no watered lawns - their grass dry, their beds and medians earth
const DRY_D = new Set(DISTRICTS.filter((d) => d.isl === 'Red Rock Desert' && !WILD_STYLES.has(d.style)).map((d) => d.id));
const PAD = 48, WN = CHUNK + PAD * 2, WA = WN * WN, TP = 4, TN = WN / TILE + TP * 2 + 1;
const DECK_LIFT = 88;                                  // shared/levels.js: px per deck level (ramp heights)
const DECK_FACE = 13, DECK_SHADE = 9;                  // a bridge's face over the water (slab and girders), the shade under it
// A bridge stands on piers (the owner, 11-25: a bridge over open water read as a causeway - "it should be a bridge
// that things can go under ... a passable channel underneath for boats and swimmers and fish and animals"): every
// PIER.gap px along it a pier's nose shows `out` px beyond the deck's edge either side, `len` px long, and under an
// east-west deck's face a pier's column stands down into the shade. No painted foam round them: the water moves.
export const PIER = { gap: 192, len: 20, out: 7, z: 2 };
export const pierNose = (along, r) => { const pm = ((along % PIER.gap) + PIER.gap) % PIER.gap; return pm < PIER.len && r >= 1 && r <= PIER.out; };
const DECK_LEE = 30;                                    // the shade east of a deck that runs north-south (the light is from the north-west)
const CITY = new Set(['ave', 'blvd', 'st', 'minor', 'drive', 'front', 'art']);
// the boardwalks' leg tiles (m.walkways: shared/world3-marsh.js), as a set kept on the map (not sent)
const walkways = (M) => M._walkways || Object.defineProperty(M, '_walkways', { value: new Set(M.walkways), enumerable: false, configurable: true })._walkways;
const NO_WALK = new Set(['rural', 'desert', 'wild', 'rocky', 'water']);   // (the districts the map lays no pavement in: shared/roads.js SIDEWALK_CLASS)
// whether the pavement's band may be drawn on this tile: not out in the country; on a beach district's coast road only
// beside its pavement (shared/map.js rasterRoads lays it through the towns only)
function paved(b, ti) {
  const st = DISTRICTS[b.td[ti]].style;
  if (NO_WALK.has(st)) return false;
  if (st !== 'beach') return true;
  for (let n = 0; n < 8; n++) if (b.tt[ti + NB8[n]] === T.SIDEWALK) return true;
  return false;
}
const TREES = new Set(['tree_a', 'tree_b']), PALMS = new Set(['palm_a', 'palm_b', 'palm_c', 'palm_d', 'palm_s']);

// ---- materials ---------------------------------------------------------------------------------------------
// id -> [GSHADE name, kind]; kind: 0 soft land, 1 hard ground, 2 water, 3 road-like (asphalt / dirt: kerb faces
// land on these), 4 raised paving (z 3)
const MATS = [];
const M_ = {};
function mat(name, shader, kind) { M_[name] = MATS.length; MATS.push([shader, kind]); }
mat('NONE', 'foundation', 1);
mat('LAWN', 'grassLawn', 0); mat('PARK', 'grassPark', 0); mat('MEADOW', 'grassMeadow', 0); mat('DRYGRASS', 'grassDry', 0);
mat('ALPINE', 'grassAlpine', 0); mat('FOREST', 'forestFloor', 0); mat('FORESTDIRT', 'forestDirt', 0); mat('PASTURE', 'pasture', 0);
mat('GOLF', 'grassGolf', 0); mat('GREEN', 'grassGreen', 0); mat('CLOVER', 'grassClover', 0); mat('DIRT', 'dirtPebbly', 0); mat('DESERT', 'desertGround', 0);
mat('CRACKED', 'earthCracked', 0); mat('REDROCK', 'redRock', 0); mat('SCREE', 'scree', 0); mat('GRAVEL', 'gravelGrey', 0);
mat('MUD', 'mudRuts', 0); mat('BEACH', 'sandBeach', 0); mat('DUNE', 'sandDune', 0); mat('QUARRY', 'quarryRock', 0);
mat('UNDERDECK', 'underDeck', 0); mat('WETSAND', 'sandWet', 0); mat('ROCKSHORE', 'rockShore', 0); mat('SHINGLE', 'pebbleBeach', 0); mat('WASH', 'washGravel', 0); mat('RUT', 'dirtRut', 0); mat('TRACKD', 'dirtTrack', 0);
mat('WHEAT', 'cropWheat', 1); mat('CORN', 'cropCorn', 1); mat('CORNV', 'cropCornV', 1); mat('VEG', 'cropVeg', 1);
mat('HAY', 'cropHay', 1); mat('PLOW', 'soilPlowed', 1); mat('PLOWV', 'soilPlowedV', 1);
mat('ROAD', 'asphaltFresh', 3); mat('ROADOLD', 'asphaltOld', 3); mat('DIRTROAD', 'dirtPebbly', 3); mat('SHOULDER', 'gravelGrey', 3);
mat('LOT', 'lotAsphalt', 3); mat('YARD', 'yardSlab', 3); mat('APRON', 'apron', 3); mat('GRAVLOT', 'gravelGrey', 3);
mat('TRACK', 'asphaltFresh', 3); mat('RUNWAY', 'asphaltOld', 3); mat('GORE', 'asphaltFresh', 3); mat('DECK', 'asphaltOld', 3); mat('DECKF', 'asphaltFresh', 3);
mat('WALKC', 'slabConcrete', 4); mat('WALKCR', 'slabCracked', 4); mat('WALKS', 'slabStone', 4); mat('WALKB', 'brickRun', 4); mat('WALKO', 'cobbleSett', 4);
mat('PLAZAC', 'slabPlaza', 4); mat('PLAZAS', 'slabStone', 4); mat('PLAZAB', 'brickHerring', 4); mat('PLAZAO', 'cobbleSett', 4); mat('PLAZAT', 'paverTan', 4);
mat('DRIVE', 'slabDrive', 4); mat('APRONG', 'apron', 3); mat('ISLAND', 'slabConcrete', 4); mat('PATH', 'pathGravel', 4); mat('BOARD', 'boardwalk', 4); mat('BOARDV', 'boardwalkV', 4); mat('DOCK', 'planks', 4); mat('DOCKX', 'planksX', 4); mat('DECKWALK', 'slabConcrete', 4);
mat('FOUND', 'foundation', 1); mat('WALL', 'foundation', 1); mat('CRAG', 'crag', 0);   // (kind 0, as the soft ground: its border with the ground round it wanders through the warp, not the tiles' steps) mat('FLOOR', 'floorTile', 1); mat('FLOORW', 'floorWood', 1); mat('COUNTER', 'counterTop', 1);
mat('BALLAST', 'ballastStone', 1); mat('PLATFORM', 'slabPlaza', 1); mat('RAILDECK', 'planksX', 1);
mat('SEA', '', 2); mat('RIVER', '', 2); mat('LAKE', '', 2); mat('POND', '', 2); mat('POOL', '', 2); mat('SPRING', '', 2);
mat('SNOW', 'snowfield', 0);   // (World v3's summits: terrain class 9, shared/world3-biomes.js)
mat('GRANITE', 'granite', 0);   // (the summits' open rock, walked on: the ground above the old snow line and a summit's knob - ground.js granite)
mat('ORCHARD', 'orchardGrass', 0);   // (World v3's orchards: m.orchards - mown between the rows)
mat('STUB', 'cropStubble', 1); mat('STUBV', 'cropStubbleV', 1);   // (a wheat field's harvested part: m.fields[f].cut - world3-countyroad.js)
mat('FLAGS', 'flagstone', 4);   // (the hot springs' paths: granite flagstones - Granite Hot Springs, the owner 11-14)
mat('BASALT', 'basaltShelf', 0);   // (a tidepool shelf's dark basalt, 11-25 - added last: the others' numbers as they were)
const NM = MATS.length;
const KIND = new Uint8Array(NM), SHADER = [];
for (let i = 0; i < NM; i++) { KIND[i] = MATS[i][1]; SHADER[i] = GSHADE[MATS[i][0]] || null; }
// interior floors come from the older ground kinds
SHADER[M_.FLOOR] = (x, y, s) => interior('tileWhite', x, y, s); SHADER[M_.FLOORW] = (x, y, s) => interior('woodFloor', x, y, s);
const TURFPAL = new Int8Array(NM).fill(-1), TURFCLOV = new Float32Array(NM);
TURFPAL[M_.LAWN] = 0; TURFPAL[M_.PARK] = 1; TURFPAL[M_.CLOVER] = 1; TURFPAL[M_.MEADOW] = 2; TURFPAL[M_.PASTURE] = 2; TURFPAL[M_.DRYGRASS] = 3; TURFPAL[M_.ALPINE] = 4; TURFPAL[M_.FOREST] = 2;
TURFPAL[M_.ORCHARD] = 1;
TURFCLOV[M_.PARK] = 0.12; TURFCLOV[M_.CLOVER] = 0.55; TURFCLOV[M_.PASTURE] = 0.15; TURFCLOV[M_.LAWN] = 0.05;
const WALKS = { concrete: M_.WALKC, slate: M_.WALKS, brick: M_.WALKB }, PLAZAS = { concrete: M_.PLAZAC, slate: M_.PLAZAS, brick: M_.PLAZAB };
// the opened-up blocks' alleys and lanes as a set of tiles (ty * 65536 + tx), once per map; null when there are none (a
// window's lists have holes where their regions aren't loaded: shared/regionpack.js REGIONAL)
const LANES = new WeakMap();
function openLanes(M) {
  if (!M.openAlleys || !M.openAlleys.length) return null;
  let S = LANES.get(M);
  if (!S) {
    S = new Set();
    for (const a of M.openAlleys) if (a) for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) S.add(y * 65536 + x);
    for (const a of M.openYards || []) if (a && a.k === 'lot') for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) S.add(-1 - (y * 65536 + x));   // (the back lots, negative)
    LANES.set(M, S);
  }
  return S;
}
const isWater = (m) => KIND[m] === 2, isSoft = (m) => KIND[m] === 0, roadLike = (m) => KIND[m] === 3, raised = (m) => KIND[m] === 4;
// land whose edge against the water is smoothed (soft ground, paving, lots - not roads, buildings or piers)
const SMOOTH = new Uint8Array(NM);
for (let m = 0; m < NM; m++) SMOOTH[m] = (KIND[m] === 0 || KIND[m] === 4 || KIND[m] === 3) && m !== M_.ROAD && m !== M_.ROADOLD && m !== M_.DIRTROAD && m !== M_.DOCK && m !== M_.DOCKX && m !== M_.DECK && m !== M_.DECKF && m !== M_.DECKWALK && m !== M_.GORE ? 1 : 0;
const WSTYLE = new Set(WILD_STYLES);
// district wealth -> road wear (0 clean .. 1 broken), litter, weeds
const WEAR = { lux: 0.05, neon: 0.3, mid: 0.3, red: 0.5, suburb: 0.22, low: 0.55, rough: 0.9, industrial: 0.65, rural: 0.5, wild: 0.45 };
const LITTER = { lux: 0.1, neon: 0.7, mid: 0.4, red: 0.8, suburb: 0.15, low: 0.6, rough: 1, industrial: 0.7, rural: 0.2, wild: 0.05 };

// ---- per-worker scratch (allocated once; a worker bakes one chunk at a time) ----------------------------------
let B = null;
function scratch() {
  if (B) return B;
  B = {
    mat: new Uint8Array(WA), zb: new Uint8Array(WA), aux: new Uint8Array(WA), sub: new Uint8Array(WA),
    rE: new Int16Array(WA), rD: new Float32Array(WA), rS: new Float32Array(WA), rV: new Float32Array(WA),
    lS: new Float32Array(WA), lV: new Float32Array(WA), dist: new Uint16Array(WA), ex: new Uint8Array(WA),
    lS2: new Float32Array(WA), lV2: new Float32Array(WA),   // (H33: a second track through a pixel - a switch, a diamond)
    tt: new Uint8Array(TN * TN), td: new Uint8Array(TN * TN), tb: new Uint8Array(TN * TN), tz: new Uint8Array(TN * TN), tm: new Uint8Array(TN * TN),
    tf: new Float32Array(TN * TN), tw: new Uint8Array(TN * TN), tsand: new Uint8Array(TN * TN), tdeck: new Uint8Array(TN * TN),
    tres: new Uint8Array(TN * TN), tbld: new Int16Array(TN * TN), tsf: new Float32Array(TN * TN), tso: new Int8Array(TN * TN),
    tfl: new Uint8Array(TN * TN), twear: new Float32Array(TN * TN),
    tsh: new Float32Array(TN * TN),   // (World v3 8.22: the hillshade of each tile, from M.relief)
    wcode: new Uint8Array(CHUNK * CHUNK),   // (each water pixel's word for the light pass: water.js waterPx)
    wx: new Float32Array((WN / 4 + 2) * (WN / 4 + 2)), wy: new Float32Array((WN / 4 + 2) * (WN / 4 + 2)),
  };
  return B;
}
let SG = null;
// (39 MB of it: let go once nothing has been baked for a while - worker.js; the next bake makes it afresh. 12-30)
export function letGo() { B = SG = null; }
function scratchG() {
  if (!SG) SG = new GBuf(CHUNK, CHUNK);
  else { SG.col.fill(0); SG.nrm.fill(0); SG.z.fill(0); SG.emi.fill(0); SG.flag.fill(0); }
  return SG;
}
// aux bits
const A_FILLET = 1, A_BULB = 2, A_GORE = 4, A_CHEV = 8, A_RAIL = 16, A_UNDER = 32, A_XING = 64, A_PLAT = 128;

// ---- the baker -------------------------------------------------------------------------------------------------
export function bakeGround(M, cx, cy, opt = {}) {
  const it = groundSteps(M, cx, cy, opt);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}
// The same bake one phase at a time: a generator that yields between phases and returns the GBuf, so a worker
// can answer other jobs (sprites for things on screen) in between (worker.js). Only one bake at a time per
// worker: the phases share the worker's scratch buffers.
export function* groundSteps(M, cx, cy, opt = {}) {
  const b = scratch();
  const q = opt.quality ?? 2, seed = ((opt.seed ?? M.seed ?? 1337) | 0) & 0xffff;
  const X0 = cx * CHUNK, Y0 = cy * CHUNK, WX0 = X0 - PAD, WY0 = Y0 - PAD;
  const TX0 = Math.floor(WX0 / TILE) - TP, TY0 = Math.floor(WY0 / TILE) - TP;
  // ap 2: the live game draws the chunk at 1 art pixel = 2 world px - the paint (lane lines, zebras, stop lines,
  // arrows, stalls, court lines, wear) is decided once per art pixel so it comes out in whole art pixels
  const C = { M, b, q, seed, X0, Y0, WX0, WY0, TX0, TY0, deckZ: opt.deckZ ?? 6, E: [], ap: opt.artPx === 2 ? 2 : 1, later: !!opt.reliefLater };
  // (the wrecks on the water's bed in reach of this chunk: client/art2/water.js wreckPx)
  C.wk = (M.wrecks || []).filter((w) => w.x + w.len > WX0 - 40 && w.x - w.len < WX0 + WN + 40 && w.y + w.len > WY0 - 40 && w.y - w.len < WY0 + WN + 40);
  // (opt.scratch: a bake worker's - the G-buffer is used up before the next bake, so one is kept and cleared rather than
  // a fresh 9 MB every chunk)
  const G = opt.scratch ? scratchG() : new GBuf(CHUNK, CHUNK); G.ax = 0; G.ay = 0;
  const prof = opt.profile ? {} : null;
  C.prof = prof;
  for (const [name, f] of [['tiles', tileFacts], ['roads', roadField], ['rail', railField], ['classify', classify], ['shore', shoreDistance], ['paint', paint], ['markings', markings], ['edges', edges], ['talus', talus], ['decor', decor], ['surf', surf], ['relief', relief]]) {
    const t0 = prof ? performance.now() : 0;
    f(C, G);
    if (prof) prof[name] = Math.round(performance.now() - t0);
    yield name;
  }
  if (prof) G.prof = prof;
  if (opt.debug) G.debug = { mat: b.mat.slice(), rE: b.rE.slice(), rD: b.rD.slice(), aux: b.aux.slice(), names: Object.keys(M_), E: C.E.map((e) => e.id), PAD, WN };
  return G;
}

// The height of the baked ground surface at world (x, y), for the engine's z0 of things standing there (the
// depth test would otherwise clip the feet of a person on a z 3 sidewalk): pavements, plazas and promenades 3,
// piers 4, bridge decks deckZ, everything else 0. Tile resolution: the baked kerb lines are smooth, so within a
// few px of a kerb this can be off by the kerb's 3 px, and station platforms (baked at 6, along the track)
// report their tiles' 3.
export function groundHeight(M, x, y, deckZ = 6) {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (!M.inside(tx, ty)) return 0;
  const t = M.tiles[M.idx(tx, ty)];
  return t === T.SIDEWALK || t === T.PLAZA ? 3 : t === T.DOCK ? 4 : t === T.BRIDGE ? deckZ : 0;
}

// A preview of the world materials laid out like the E1 sheet, through the same paint, edge and decoration code
// as the chunks: names are material keys (MATERIALS) or [upper, lower] pairs split across the cell along a wavy
// line (['BEACH', 'SEA'] gives the waterline). opt: { cols (5), quality (2), seed }. Returns a 768 x 768 GBuf.
export const MATERIALS = M_;
export const E1_SWATCHES = ['LAWN', 'CLOVER', 'MEADOW', 'FOREST', 'MUD', 'GRAVEL', 'DIRT', 'PLOW', 'DUNE', 'REDROCK', 'CRACKED', 'BEACH', ['WETSAND', 'SEA'], ['ROCKSHORE', 'RIVER'], 'WALKO', 'WALKB', 'PLAZAB', 'WALKC', 'WALKCR', 'ROAD'];
export function bakeSwatches(names = E1_SWATCHES, opt = {}) {
  const b = scratch(), cols = opt.cols ?? 5, rows = Math.ceil(names.length / cols), seed = ((opt.seed ?? 1337) | 0) & 0xffff;
  const C = { M: { props: [], nodes: [], edges: [], parking: [], venues: [], airports: [] }, b, q: opt.quality ?? 2, seed, X0: 0, Y0: 0, WX0: -PAD, WY0: -PAD, TX0: Math.floor(-PAD / TILE) - TP, TY0: Math.floor(-PAD / TILE) - TP, deckZ: 6, E: [] };
  b.rE.fill(-1); b.aux.fill(0); b.ex.fill(0); b.zb.fill(0); b.td.fill(1); b.tsand.fill(1); b.tw.fill(0);
  const cw = CHUNK / cols, ch = CHUNK / rows, gap = 5;
  for (let py = 0; py < WN; py++) for (let px = 0; px < WN; px++) {
    const x = px - PAD, y = py - PAD, i = py * WN + px, c = Math.floor(x / cw), r = Math.floor(y / ch), lx = x - c * cw, ly = y - r * ch;
    let m = M_.NONE;
    if (x >= 0 && y >= 0 && x < CHUNK && y < CHUNK && lx >= gap && ly >= gap && lx < cw - gap && ly < ch - gap && r * cols + c < names.length) {
      const n = names[r * cols + c];
      m = Array.isArray(n) ? M_[ly < ch * 0.48 + Math.sin(x * 0.06) * 9 + (vnc(x, y, 13, seed) - 0.5) * 10 ? n[0] : n[1]] : M_[n];
    }
    b.mat[i] = m; b.zb[i] = raised(m) ? 3 : 0;
  }
  const G = new GBuf(CHUNK, CHUNK); G.ax = 0; G.ay = 0;
  waterOff(); shoreDistance(C); paint(C, G); edges(C, G); decor(C, G);
  return G;
}

// ---- 1. tiles ----------------------------------------------------------------------------------------------------
// what grows in field f: the server's farm work reports the same crop (shared/fieldcrop.js fieldKind - kept here, not
// imported, so the bake workers load no more files; test/harvestart.test.js holds the two to one rule)
const FIELD_KINDS = ['WHEAT', 'CORN', 'PLOW', 'VEG', 'HAY', 'WHEAT', 'CORN'];
export const fieldKindAt = (f, seed) => FIELD_KINDS[Math.floor(hh(f, 0, seed + 9) * FIELD_KINDS.length)];
function tileFacts(C) {
  const { M, b, TX0, TY0, seed } = C;
  const { cls, cw } = M.terrainCls;
  const dryV = (M.countyRoads || []).map((q) => q.dry).filter(Boolean), fields = M.fields || [], tops = (M.natureSites || []).filter((q) => q.kind === 'summit' && q.knob && Math.abs(q.x - (TX0 + TN / 2) * TILE) < (TN / 2 + SUMMIT_R) * TILE && Math.abs(q.y - (TY0 + TN / 2) * TILE) < (TN / 2 + SUMMIT_R) * TILE).map((q) => ({ x: q.x, y: q.y, sx: q.knob.shelf[0] + 1.6, sy: q.knob.shelf[1] + 1.6, rw: q.knob.ramp + 1.6, ft: q.knob.foot + 1 })), paint = M.paintings || [], quarries = M.quarries || [], races = M.raceways || [], airports = M.airports || [];
  // a golf course laid out by the map (M.golf): greens and tees, the striped fairways, the rough round them
  const golf = M.golf || null, golfAt = (X, Y) => {
    if (!golf) return M_.GOLF;
    for (const g of golf.greens) if (Math.hypot(X - g.x, Y - g.y) < g.r) return M_.GREEN;
    for (const t of golf.tees) if (inRect(t, X, Y)) return M_.GREEN;
    for (const f of golf.fairways) for (let k = 1; k < f.pts.length; k++) { const [ax, ay] = f.pts[k - 1], [bx, by] = f.pts[k], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / l2)); if (Math.hypot(X - ax - dx * t, Y - ay - dy * t) < f.hw) return M_.GOLF; }
    return M_.PASTURE;
  };
  const plazaMemo = new Map();              // (bigPlaza's, for this bake)
  const parks = M.parkGrounds || [];        // designed town parks (Lakeview Park): lawn and gravel paths whatever the district, the plaza paved
  const pools = M.pools || [];              // swimming pools (the Stadium Lido): tiled pool water, a pale concrete deck
  const springs = M.springs || [];          // hot spring pools: milky blue-green mineral water (ellipses)
  const lanes = openLanes(M);                // the opened-up blocks' alleys and lanes (shared/world3-openblocks.js): cracked concrete, not a square's paving
  // the desert's waters (shared/world3-tinajas.js): a tinaja's bowl of bare slickrock round its water, a seep's ring of
  // cracked mud - out to its ring, ragged
  const tinas = (M.tinajas || []).filter((e) => e.x + e.r * 1.3 + e.ring + 64 >= TX0 * TILE && e.x - e.r * 1.3 - e.ring - 64 <= (TX0 + TN) * TILE && e.y + e.r * 1.3 + e.ring + 64 >= TY0 * TILE && e.y - e.r * 1.3 - e.ring - 64 <= (TY0 + TN) * TILE);
  C.tina = tinas;   // (drawn per pixel by classify: tinaPx)
  // the desert's dry washes (shared/redrock.js, concepts N4 / SC3-F): a braided bed of pale gravel, bars of the desert
  // between its channels, cracked mud where water stood - per pixel along each one's line
  C.wash = (M.washes || []).filter((e) => e.bb[2] >= TX0 * TILE - 64 && e.bb[0] <= (TX0 + TN) * TILE + 64 && e.bb[3] >= TY0 * TILE - 64 && e.bb[1] <= (TY0 + TN) * TILE + 64);
  const mazes = M.mazes || [];              // hedge mazes: the walls' tiles are lawn under the hedges, the paths gravel
  const tracks = (M.tracks || []).filter((r) => r.bb[2] >= TX0 * TILE - 64 && r.bb[0] <= (TX0 + TN) * TILE + 64 && r.bb[3] >= TY0 * TILE - 64 && r.bb[1] <= (TY0 + TN) * TILE + 64);   // dirt tracks off-road (Red Rock Canyon)
  C.chalk = dirtStarts(M).filter((q) => q.x1 > C.X0 - 8 && q.x0 < C.X0 + CHUNK + 8 && q.y1 > C.Y0 - 8 && q.y0 < C.Y0 + CHUNK + 8);   // (a dirt oval's chalked start line and grid: edges)
  C.ruts = tracks.filter((r) => r.ruts || r.ride);   // (a two-rut track's ruts, and the off-road rides - the Red Rock Trail, the Highland Enduro - drawn per pixel: rutPx)
  // (World v3 8.22, H50: the desert's tables - their tops' cap rock, the talus at their feet - and Red Rock Canyon's floor
  // as the desert round it, its rock at its walls; a map with relief only: today's bakes as before)
  // (the ground under a rock of dark stone is dark: round the sea cave's basalt the crags' pale granite slabs showed as a rim, 11-25)
  const darkRock = propsNear(C, 340).filter((p) => p.t === 'cliff' && (p.st === 'basalt' || p.st === 'lava'));
  const tabs = M.relief && M.tables ? M.tables.filter((t) => t.x + t.rx + 18 >= TX0 && t.x - t.rx - 18 <= TX0 + TN && t.y + t.ry + 18 >= TY0 && t.y - t.ry - 18 <= TY0 + TN) : null;
  const tabMat = (tx, ty, base) => {
    let e = 99, s = 0;
    for (const t of tabs) { const v = tableEdge(t, tx, ty); if (v < e) { e = v; s = t.s; } }
    if (e <= 0) return rvn(tx, ty, 9, 7311 + s) > 0.48 ? M_.REDROCK : M_.CRACKED;   // (the cap rock: bare rock, hardpan between)
    if (e > 3 && e < 14 && rhash(tx, ty, 7312 + s) < 0.85 - (e - 3) / 11) return M_.REDROCK;   // (the talus: loose rock, thinning outward)
    return base;
  };
  // (the canyon: its rock at its walls and spilling a few tiles past them, inside its box and out - no hard edge)
  const cyn = M.relief ? paint.find((p) => p.key === 'canyon') : null;
  const nearCanyon = (X, Y) => cyn && X >= cyn.x - 7 * TILE && Y >= cyn.y - 7 * TILE && X < cyn.x + cyn.w + 7 * TILE && Y < cyn.y + cyn.h + 7 * TILE;
  const canyonRock = (tx, ty, base) => {
    let d = 9;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const x = tx + dx, y = ty + dy, a = Math.max(Math.abs(dx), Math.abs(dy)); if (a < d && M.inside(x, y) && M.tiles[M.idx(x, y)] === T.WALL && inRect(cyn, x * TILE + 16, y * TILE + 16)) d = a; }
    return d <= 1 || (d <= 6 && rhash(tx, ty, 7313) < 0.85 - d / 7) ? M_.REDROCK : base;
  };
  // (World v3's orchards and the lavender and sunflower rows, the nature sites' orchard and vineyard: farmed ground -
  // shared/world3-biomes.js m.orchards; a vineyard's rows run along x as the lavender's do)
  const orch = farmRects(M).filter((r) => r.x + r.w >= TX0 * TILE && r.x <= (TX0 + TN) * TILE && r.y + r.h >= TY0 * TILE && r.y <= (TY0 + TN) * TILE);
  const farmed = (X, Y) => { for (const r of orch) if (inRect(r, X, Y)) return r.k === 'orchard' ? M_.ORCHARD : M_.PLOW; return -1; };   // (the rows run along x: world3-biomes.js)
  const onTrack = (X, Y) => tracks.some((r) => { if (r.px || r.ride) return false; if (X < r.bb[0] || X > r.bb[2] || Y < r.bb[1] || Y > r.bb[3]) return false; for (let k = 1; k < r.pts.length; k++) { const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / l2)); if (Math.hypot(X - ax - dx * t, Y - ay - dy * t) < r.hw) return true; } return false; });
  for (let j = 0; j < TN; j++) { const ty = TY0 + j, row = M.row(ty), rowIn = ty >= M.y0 && ty < M.y0 + M.h; for (let i = 0; i < TN; i++) {
    const tx = TX0 + i, k = j * TN + i;
    if (!rowIn || tx < M.x0 || tx >= M.x0 + M.w) { b.tt[k] = T.DEEP; b.td[k] = 13; b.tb[k] = 0; b.tz[k] = 0; b.tw[k] = 1; b.tdeck[k] = 0; b.tres[k] = 0; b.tbld[k] = -1; b.tm[k] = M_.SEA; continue; }
    const g = row + M.col(tx), t = M.tiles[g];
    b.tt[k] = t; b.td[k] = M.dist[g]; b.tz[k] = M.zone[g]; b.tdeck[k] = M.deck[g]; b.tres[k] = M.reserve[g]; b.tbld[k] = M.bld[g];
    b.tb[k] = M.land[g] ? wildBiome(M.dist[g], terrainAt(cls, cw, tx, ty)) : 0;
    const lip = t === T.WALL && (b.tres[k] & 96) === 96;   // (a ledge fall's lip: the river over it - shared/world3-ledgefalls.js)
    b.tw[k] = t === T.WATER || t === T.DEEP || t === T.BRIDGE || (t === T.DOCK && !deckOnDry(M, tx, ty)) || lip ? 1 : 0;   // (a pier's planks over the sand: dry - no sliver of sea along them, mapcore.js deckOnDry)
    // water kind / land material
    const X = tx * TILE + 16, Y = ty * TILE + 16, D = DISTRICTS[b.td[k]] || DISTRICTS[13], st = D.style, wild = WSTYLE.has(st), bio = b.tb[k];
    let m;
    if ((t === T.WATER || t === T.DEEP) && pools.length && inPools(pools, X, Y)) m = M_.POOL;
    else if ((t === T.WATER || t === T.DEEP) && springs.length && springs.some((e) => ((X - e.x) / e.rx) ** 2 + ((Y - e.y) / e.ry) ** 2 < 1.6)) m = M_.SPRING;
    else if (t === T.WATER || t === T.DEEP || t === T.BRIDGE || lip) m = M.lake[g] === 2 ? M_.POND : M.lake[g] ? M_.LAKE : !M.land[g] ? (M.river[g] ? M_.RIVER : M_.SEA) : M_.POND;
    else if (t === T.DOCK && M.walkways && walkways(M).has(g)) m = !M.land[g] ? (M.lake[g] === 2 ? M_.POND : M.lake[g] ? M_.LAKE : M.river[g] ? M_.RIVER : M_.POND) : M_.MEADOW;   // (under a boardwalk's legs: the marsh, its model's planks over it - shared/world3-marsh.js)
    else if (t === T.DOCK) m = runAxis(M, tx, ty, T.DOCK) ? M_.DOCK : M_.DOCKX;
    else if ((t === T.GRASS || t === T.DIRT) && orch.length && farmed(X, Y) >= 0) m = farmed(X, Y);
    else if (t === T.GRASS) {
      if (b.tdeck[k]) m = M_.UNDERDECK;
      else if (dryV.length && dryV.some((r) => X >= r[0] && X < r[2] && Y >= r[1] && Y < r[3]) && vnc(X, Y, 90, seed + 143) > 0.22) m = M_.DRYGRASS;   // (a county road's late-summer verges: world3-countyroad.js)
      else if (b.tres[k] & 128) m = M_.PASTURE;                 // (a river's lush banks, even in dry country: Willow River)
      else if (inRects(paint, X, Y, 'golf')) m = golfAt(X, Y);
      else if (inRects(parks, X, Y)) m = hh(tx >> 3, ty >> 3, seed + 5) > 0.75 ? M_.CLOVER : M_.PARK;
      else if (!wild && DRY_D.has(b.td[k])) m = M_.DRYGRASS;   // (a desert town's - Lucky Mesa's, Copper Gulch's: no watered lawns, the desert's dry grass)
      else if (!wild) m = (b.tres[k] & 64) ? M_.FOREST : (b.tres[k] & 32) ? M_.MEADOW : st === 'park' ? (hh(tx >> 3, ty >> 3, seed + 5) > 0.75 ? M_.CLOVER : M_.PARK) : (D.tier === 'rough' || D.tier === 'industrial') && !(b.tres[k] & 16) ? M_.DRYGRASS : st === 'beach' ? M_.MEADOW : M_.LAWN;   // (32: a designed nature place in town - meadow, not lawn; 16: a hand plan's kept lawn - kept green even in a rough or industrial district, the Harbor's)
      else if (st === 'rural' || st === 'airport') m = bio === 2 ? M_.FOREST : bio === 3 ? M_.DRYGRASS : st === 'airport' ? M_.LAWN : M_.PASTURE;
      else if (st === 'desert') m = tabs && tabs.length ? tabMat(tx, ty, M_.DRYGRASS) : M_.DRYGRASS;
      else m = bio === 2 ? M_.FOREST : bio === 4 ? (b.tz[k] === Z.EAST ? M_.DRYGRASS : M_.ALPINE) : bio === 3 ? M_.DRYGRASS : bio === 5 ? M_.MEADOW : M_.MEADOW;
    } else if (t === T.DIRT) {
      if (mazes.length && inRects(mazes, X, Y)) m = M_.PATH;   // (a maze's paths: gravel)
      else if (tracks.length && onTrack(X, Y)) m = M_.DIRT;     // (a dirt track across the desert or the canyon)
      else if (inRects(quarries, X, Y)) m = M_.QUARRY;
      else if (inRects(paint, X, Y, 'canyon')) m = M.relief ? canyonRock(tx, ty, M_.DESERT) : M_.REDROCK;
      else if (b.tdeck[k]) m = M_.UNDERDECK;
      else if (b.tres[k] & 2) m = M_.GRAVEL;
      else if (!wild && DRY_D.has(b.td[k])) m = tabs && tabs.length ? tabMat(tx, ty, M_.DESERT) : M_.DESERT;   // (a desert town's beds and yards: the desert's sand and gravel - the Strip's gardens)
      else if (!wild) m = (D.tier === 'industrial' || D.tier === 'rough') ? M_.GRAVEL : M_.DIRT;
      else if (tops.length && tops.some((q) => { const dx = (X - q.x) / TILE, dy = (Y - q.y) / TILE; return (dx / q.sx) ** 2 + (dy / q.sy) ** 2 < 1 || (Math.abs(dx) < q.rw && dy > 0 && dy < q.ft); })) m = M_.GRANITE;   // (a summit's knob: its shelf and the way up)
      else if (bio === 9) m = vnc(tx, ty, 9, 9101) > 0.58 && !tops.some((q) => (X - q.x) ** 2 + (Y - q.y) ** 2 < (TILE * 17) ** 2) ? M_.GRANITE : M_.SCREE;   // (the summits: bare granite and scree, no snow - the owner, 10-16; natural slabs, not the quarry's cut ones - 11-25)
      else if (bio === 3 || st === 'desert') m = nearCanyon(X, Y) ? canyonRock(tx, ty, M_.DESERT) : tabs && tabs.length ? tabMat(tx, ty, M_.DESERT) : M_.DESERT;
      else if (bio === 4) m = b.tz[k] === Z.EAST && st !== 'rural' ? M_.REDROCK : st === 'rural' ? M_.DIRT : M_.SCREE;
      else if (bio === 2) m = (b.tres[k] & 32) ? M_.DIRT : M_.FORESTDIRT;   // (32: a designed place's trails and clearings - packed earth, paler than the duff round them)
      else m = M_.DIRT;
    } else if (t === T.SAND) {
      // wild coasts by their land: rock shores below mountains, shingle under the forests, sand elsewhere
      if ((b.tres[k] & 192) === 192) m = M_.BASALT;             // (a tidepool shelf's basalt: shared/world3-coast.js - 11-25: it was the rocky shore's pale rounded cobbles)
      else if (b.tres[k] & 128) m = M_.SHINGLE;                 // (a river's gravel bars)
      else if ((b.tres[k] & 36) === 36) m = M_.BEACH;            // (a designed beach - the cove's sand - whatever the coast round it)
      else if (inRects(paint, X, Y, 'canyon')) m = M_.SHINGLE;    // (a dry wash's gravel and cobbles)
      else if ((bio === 4 || (bio === 2 && wild)) && WSTYLE.has(st) && st !== 'beach') m = bio === 4 ? (vnc(X, Y, 211, seed + 3) > 0.35 ? M_.ROCKSHORE : M_.SHINGLE) : (vnc(X, Y, 173, seed + 5) > 0.5 ? M_.SHINGLE : M_.BEACH);
      else m = (bio === 3 || st === 'desert') && M.distSea[g] > 24 ? M_.DUNE : M_.BEACH;
    }
    else if (t === T.FIELD) {
      const f = fields.findIndex((r) => X >= r.x && X < r.x + r.w && Y >= r.y && Y < r.y + r.h);
      const fk = f >= 0 ? fieldKindAt(f, seed) : FIELD_KINDS[Math.floor(hh(tx >> 3, ty >> 3, seed + 9) * FIELD_KINDS.length)];
      const long = f >= 0 && fields[f].w > fields[f].h;
      m = fk === 'CORN' ? (long ? M_.CORN : M_.CORNV) : fk === 'PLOW' ? (long ? M_.PLOW : M_.PLOWV) : M_[fk];
      const cut = f >= 0 && fields[f].cut;
      const wob = cut ? (vnc(X, Y, 37, seed + 141) - 0.5) * 56 : 0;   // (the cut's edge wavering: where the combine has got to)
      if (cut && X >= cut[0] + (cut[0] > fields[f].x ? wob : 0) && X < cut[2] && Y >= cut[1] + (cut[1] > fields[f].y ? wob : 0) && Y < cut[3]) m = long ? M_.STUB : M_.STUBV;
    } else if (t === T.SIDEWALK) m = walkOf(D);
    else if (t === T.PLAZA) {
      if (pools.length && pools.some((r) => r.deck && inRect(r.deck, X, Y))) m = M_.PLAZAC;
      else if (springs.length && springs.some((e) => Math.abs(X - e.x) < 26 * TILE && Math.abs(Y - e.y) < 18 * TILE)) m = M_.FLAGS;   // (the hot springs' stone steps and paths, the onsen's: flagstones)
      else if ((b.tres[k] & 4) && (st === 'beach' || st === 'park')) m = runAxis(M, tx, ty, T.PLAZA) ? M_.BOARDV : M_.BOARD;
      else if (lanes && lanes.has(ty * 65536 + tx)) m = M_.WALKCR;
      else if (inRects(parks, X, Y) && !parks.some((r) => inRect(r.plaza, X, Y))) m = M_.PATH;
      else if (st === 'oldtown') m = M_.PLAZAO;
      else if (st === 'park') m = M_.PATH;
      else m = D.plaza === 'brick' && bigPlaza(M, tx, ty, plazaMemo) ? M_.PLAZAT : PLAZAS[D.plaza] ?? M_.PLAZAC;   // (brick for the small areas)
    } else if (t === T.LOT) {
      if (lanes && lanes.has(-1 - (ty * 65536 + tx))) m = M_.YARD;   // (an opened-up block's back lot: a service yard's slabs)
      else if (inRects(races, X, Y)) m = M_.TRACK;
      else if (airports.some((a) => inRect(a.runway, X, Y))) m = M_.RUNWAY;
      else if (airports.some((a) => inRect(a.taxi, X, Y))) m = M_.LOT;
      else if (st === 'airport') m = airports.some((a) => a.aprons && inRect(a.box, X, Y) && !a.aprons.some((r) => inRect(r, X, Y))) ? M_.LOT : M_.APRON;   // (a handcrafted airport's car parks and yards: asphalt - its aprons listed, shared/world3-airport.js)
      else if (D.tier === 'industrial') m = M_.YARD;
      else if (st === 'rural' || wild) m = M_.GRAVLOT;
      else if (b.tres[k] & 1) m = M_.GRAVLOT;
      else m = M_.LOT;
    } else if (t === T.ROAD) m = D.road === 'asphalt_worn' ? M_.ROADOLD : M_.ROAD;
    else if (t === T.BUILDING) { const bi = b.tbld[k], bd = bi >= 0 ? M.buildings[bi] : null; m = bd && bd.kind === 'lighthouse' ? M_.PLAZAO : M_.FOUND; }   // (a lighthouse is its voxel tower alone: the rest of its footprint showed as the dark foundation - a flat gridded square round it. Cobbles, as round a light on its rock)
    else if (t === T.WALL && mazes.length && inRects(mazes, X, Y)) m = M_.LAWN;
    // rock: out in the wilds (and a designed place's: 32) bare rock, granite slabs (red rock in the desert) - not the
    // building's foundation the city's walls stand on. Most rock has its cliff face drawn over it (a sprite on its
    // south edge); the rest - a band's top, its sides, a crag with no drop to the south - showed as plain ground you
    // walked into (the owner, 2026-10-21)
    else if (t === T.WALL) { const r = b.tres[k]; m = inRects(paint, X, Y, 'canyon') ? M_.REDROCK : (r & 32) || (!r && WILD_STYLES.has(st) && st !== 'airport') ? (st === 'desert' && !(r & ~32) ? M_.REDROCK : darkRock.some((p) => Math.abs(X - p.x) < p.w / 2 + 24 && Y > p.y - p.d - (p.h || 0) - 40 && Y < p.y + 24) ? M_.BASALT : M_.CRAG) : M_.WALL; }   // (World v3 8.22: a desert table's cliff band, red rock)   // (32: a designed place's rock - cliffs, escarpments - natural rubble round their sprites)
    else if (t === T.FLOOR) { const bi = b.tbld[k], bd = bi >= 0 ? M.buildings[bi] : null; m = bd && /house|apt|home|shack|mansion|farm/.test(bd.kind) ? M_.FLOORW : M_.FLOOR; }
    else if (t === T.COUNTER) m = M_.COUNTER;
    else m = M_.FOUND;
    b.tm[k] = m;
  } }
  // blurred wetness (rounds the coast's tile steps), deep-water fraction, sandy shores
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    const k = j * TN + i;
    if (i === 0 || j === 0 || i === TN - 1 || j === TN - 1) { b.tf[k] = b.tw[k]; continue; }
    b.tf[k] = b.tw[k] * 0.5 + (b.tw[k - 1] + b.tw[k + 1] + b.tw[k - TN] + b.tw[k + TN]) * 0.1 + (b.tw[k - TN - 1] + b.tw[k - TN + 1] + b.tw[k + TN - 1] + b.tw[k + TN + 1]) * 0.025;
    let s = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const kk = k + dj * TN + di; if (kk >= 0 && kk < TN * TN && (b.tm[kk] === M_.BEACH || b.tm[kk] === M_.DUNE)) s = 1; }
    let hard = 0;
    for (const kk of [k - 1, k + 1, k - TN, k + TN, k - TN - 1, k - TN + 1, k + TN - 1, k + TN + 1]) if (!b.tw[kk] && KIND[b.tm[kk]] !== 0) hard = 1;
    b.tsand[k] = s ? 1 : hard ? 2 : 0;
  }
  // lawn against paving: a blurred softness per tile (soft 1, paving 0), so diagonal edges come out smooth
  for (let k = 0; k < TN * TN; k++) { const m = b.tm[k]; b.tso[k] = b.tw[k] ? -1 : isSoft(m) ? 1 : ((KIND[m] === 4 && m !== M_.DOCK && m !== M_.DOCKX) || (KIND[m] === 3 && m !== M_.ROAD && m !== M_.ROADOLD)) ? 0 : -1; }
  for (let j = 1; j < TN - 1; j++) for (let i = 1; i < TN - 1; i++) {
    const k = j * TN + i, v = (kk) => (b.tso[kk] < 0 ? b.tso[k] : b.tso[kk]);
    b.tsf[k] = b.tso[k] < 0 ? -1 : v(k) * 0.5 + (v(k - 1) + v(k + 1) + v(k - TN) + v(k + TN)) * 0.1 + (v(k - TN - 1) + v(k - TN + 1) + v(k + TN - 1) + v(k + TN + 1)) * 0.025;
  }
  // which per-pixel blends a tile needs (bilinear cells are indexed by their top-left tile): 1 coast, 2 lawn vs
  // paving, 4 the soft-border warp; and the road wear of each tile's district
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    const k = j * TN + i;
    b.twear[k] = WEAR[(DISTRICTS[b.td[k]] || DISTRICTS[1]).tier] ?? 0.3;
    if (i === TN - 1 || j === TN - 1 || i === 0 || j === 0) { b.tfl[k] = 0; continue; }
    const c = [k, k + 1, k + TN, k + TN + 1];
    let f = 0;
    const w0 = b.tf[k];
    if (w0 !== 0 && w0 !== 1 || c.some((kk) => b.tf[kk] !== w0)) f |= 1;
    if (c.every((kk) => b.tsf[kk] >= 0) && c.some((kk) => b.tso[kk] !== b.tso[k])) f |= 2;
    if (isSoft(b.tm[k])) for (const kk of [k - 1, k + 1, k - TN, k + TN, k - TN - 1, k - TN + 1, k + TN - 1, k + TN + 1]) if (isSoft(b.tm[kk]) && b.tm[kk] !== b.tm[k] && !b.tw[kk]) { f |= 4; break; }
    b.tfl[k] = f;
  }
  // the warp of soft ground borders: a coarse grid of offsets (bilinear per pixel)
  const GW = WN / 4 + 2;
  for (let j = 0; j < GW; j++) for (let i = 0; i < GW; i++) {
    const X = C.WX0 + i * 4, Y = C.WY0 + j * 4;
    b.wx[j * GW + i] = (vnc(X, Y, 23, seed + 31) - 0.5) * 26 + (vnc(X, Y, 7, seed + 33) - 0.5) * 7;
    b.wy[j * GW + i] = (vnc(X, Y, 23, seed + 37) - 0.5) * 26 + (vnc(X, Y, 7, seed + 39) - 0.5) * 7;
  }
  // the water: which water each wet tile is, how far from land, which way it runs (water.js waterTiles)
  waterTiles(C, WMATS, TN);
}
const WMATS = { SEA: M_.SEA, LAKE: M_.LAKE, POND: M_.POND, RIVER: M_.RIVER };
// a tinaja's slickrock (red rock), a seep's damp mud: the material at (X, Y) round one of the desert's waters, or -1
export function tinaPx(list, X, Y, seed) {
  for (const e of list) {
    const dx = X - e.x, dy = Y - e.y, d2 = dx * dx + dy * dy, far = e.r * 1.3 + e.ring * 1.3;
    if (d2 > far * far) continue;
    const lim = e.r * 1.1 + e.ring * (0.7 + 0.6 * vnc(X, Y, 34, seed + 77)) + (vnc(X, Y, 9, seed + 79) - 0.5) * 8;
    if (d2 < lim * lim) return e.k ? M_.CRACKED : M_.REDROCK;   // (a seep's ring: the desert's cracked mud, SC3-F - the marsh's dark mud with its blue puddles read as a stain)
  }
  return -1;
}
// A desert pool's own outline (11-25, the water's edges: a seep two tiles across came out as a square with eased
// corners, a tile's shape): water past the pool's rim - its radius lobed by the angle, never a circle - is drawn as
// the ring's ground. The material, or -1 (not one of these pools' water, or inside its rim).
export const TINA_RIM = { at: 0.98, lobe: 0.1, reach: 1.7 };
export function tinaTrim(list, X, Y, seed) {
  for (const e of list) {
    if (!e.r) continue;
    const dx = X - e.x, dy = Y - e.y, d2 = dx * dx + dy * dy, far = e.r * TINA_RIM.reach;
    if (d2 > far * far) continue;
    const a = Math.atan2(dy, dx), ph = ((e.x * 7 + e.y * 13) % 628) / 100;
    const rim = e.r * (TINA_RIM.at + TINA_RIM.lobe * (Math.sin(a * 2 + ph) * 0.6 + Math.sin(a * 3 + ph * 1.7) * 0.4)) + (vnc(X, Y, 9, seed + 81) - 0.5) * 5;
    return d2 > rim * rim ? (e.k ? M_.CRACKED : M_.REDROCK) : -1;
  }
  return -1;
}
// a two-rut track's ruts (shared/naturesites.js: the canyon's, the trailhead's): two lines either side of its middle
// (0 off it, 1 the track, 2 a rut; a track drawn per pixel - r.px - is all its own, else only its ruts on its dirt tiles).
// A track of its own (11-24, DEVLOG "Fields with edges ..."): two worn ruts and a crown between (one rut for a
// narrow ride), ragged shoulders; over its last TRACK_FADE px it narrows and thins to nothing.
export const TRACK_FADE = 96, SINGLE_HW = 26;
const DRYTRACK = new Uint8Array(MATS.length);
for (const k of ['DESERT', 'DUNE', 'REDROCK', 'CRACKED', 'BEACH', 'SCREE', 'WASH', 'SHINGLE', 'QUARRY', 'GRANITE', 'TRACKD']) DRYTRACK[M_[k]] = 1;
function rutPx(list, X, Y, seed, onDirt) {
  for (const r of list) {
    const own = r.px || r.ride;
    if (!own && !onDirt) continue;
    if (X < r.bb[0] || X > r.bb[2] || Y < r.bb[1] || Y > r.bb[3]) continue;
    const P = r.pts, hw = r.hw, n = P.length;
    let d2 = 1e12, end = 1e9;   // (end: px along it from the nearer end, where that is on its first or last stretch)
    for (let k = 1; k < n; k++) {
      const ax = P[k - 1][0], ay = P[k - 1][1], dx = P[k][0] - ax, dy = P[k][1] - ay;
      if ((X < ax - hw && X < ax + dx - hw) || (X > ax + hw && X > ax + dx + hw) || (Y < ay - hw && Y < ay + dy - hw) || (Y > ay + hw && Y > ay + dy + hw)) continue;
      const l2 = dx * dx + dy * dy || 1, tr = ((X - ax) * dx + (Y - ay) * dy) / l2, t = Math.max(0, Math.min(1, tr)), qx = X - ax - dx * t, qy = Y - ay - dy * t, q = qx * qx + qy * qy;
      if (q < d2) { d2 = q; end = k === 1 ? tr * Math.sqrt(l2) : k === n - 1 ? (1 - tr) * Math.sqrt(l2) : 1e9; if (n === 2) end = Math.min(tr, 1 - tr) * Math.sqrt(l2); }
    }
    if (!own) { if (d2 < hw * hw && Math.abs(Math.sqrt(d2) - hw * 0.4) < 3 + vnc(X, Y, 11, seed + 89) * 1.6) return 2; continue; }
    if (end <= 0) continue;                                     // (past its end: no round cap)
    const f = end >= TRACK_FADE ? 1 : end / TRACK_FADE, lim = hw * (0.8 + 0.35 * vnc(X, Y, 23, seed + 91)) * (0.45 + 0.55 * f);
    if (d2 >= lim * lim) continue;
    // (a ride no wider than a bike's - the enduro's single track - has one rut down its middle)
    const d = Math.sqrt(d2), single = r.ride && hw <= SINGLE_HW, rut = single ? 0 : hw * 0.4, rw = (single ? 4.6 : 3.4) + vnc(X, Y, 11, seed + 89) * 2, worn = vnc(X, Y, 17, seed + 93);
    if (Math.abs(d - rut) < rw && worn < 0.25 + 0.75 * f + 0.2) return f < 1 && worn > f + 0.15 ? 0 : 2;   // (the ruts, breaking up as they start)
    if (d < rut) return worn > 0.72 - 0.1 * f ? 1 : 0;           // (the crown: the ground's own, worn through here and there)
    const u = (d - rut) / Math.max(1, lim - rut);                // (the shoulder: 0 by the rut .. 1 its edge)
    return worn * f > 0.2 + 0.55 * u ? 1 : 0;
  }
  return 0;
}
export function washPx(list, X, Y, seed) {
  for (const e of list) {
    if (X < e.bb[0] || X > e.bb[2] || Y < e.bb[1] || Y > e.bb[3]) continue;
    const P = e.pts, hw = e.hw, reach = hw * (e.bank || 1) * 1.25;
    let d2 = 1e12;
    for (let k = 1; k < P.length; k++) {
      const ax = P[k - 1][0], ay = P[k - 1][1], bx = P[k][0], by = P[k][1];
      if ((X < ax - reach && X < bx - reach) || (X > ax + reach && X > bx + reach) || (Y < ay - reach && Y < by - reach) || (Y > ay + reach && Y > by + reach)) continue;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / l2)), qx = X - ax - dx * t, qy = Y - ay - dy * t, q = qx * qx + qy * qy;
      if (q < d2) d2 = q;
    }
    const u = Math.sqrt(d2) / (hw * (0.8 + 0.4 * vnc(X, Y, 61, seed + 81))) + (vnc(X, Y, 9, seed + 83) - 0.5) * 0.16;
    if (u > 1) { if (e.bank && u < e.bank) return M_.DESERT; continue; }   // (its banks: the desert's sand, whatever rock or hardpan round it)
    if (e.mud !== 0 && u < 0.7 && vnc(X, Y, 57, seed + 85) > 0.7) return M_.CRACKED;   // (where the water stood last: cracked mud)
    if (u > 0.3 && vnc(X + Y * 0.4, Y - X * 0.3, 34, seed + 87) > 0.68) return e.bank ? M_.DESERT : -1;    // (a bar of the desert between the braids)
    return M_.WASH;
  }
  return -1;
}
// true when a run of this tile type through (tx, ty) is longer along x than along y
function runAxis(M, tx, ty, t) {
  let h = 0, v = 0;
  for (let d = 1; d < 12 && M.tiles[M.idx(tx + d, ty)] === t; d++) h++;
  for (let d = 1; d < 12 && M.tiles[M.idx(tx - d, ty)] === t; d++) h++;
  for (let d = 1; d < 12 && M.tiles[M.idx(tx, ty + d)] === t; d++) v++;
  for (let d = 1; d < 12 && M.tiles[M.idx(tx, ty - d)] === t; d++) v++;
  return h >= v;
}
// A big plaza is not paved in brick (the owner, 11-23: "the big brick plazas too busy (that brick for small areas)" -
// by the data 82 of the brick districts' 489 plaza areas are over 150 tiles and hold 82% of their brick: the Neon
// Strip's is 4,725 tiles of herringbone). bigPlaza: is the paved area this plaza tile belongs to (its 4-joined plaza
// tiles, whatever the district) over BIG_PLAZA tiles? The same answer from every chunk; `memo` is one bake's.
export const BIG_PLAZA = 150, PLAZA_NEAR = 10;   // (ten: the Harbor promenade's pieces lie nine tiles apart across a quay's steps)
// (the area a plaza tile belongs to: [over BIG_PLAZA tiles?, its tiles - as far as the search went]; the answer kept
// in `memo` under a key of its own, apart from bigPlaza's)
function plazaArea(M, tx, ty, memo) {
  const key = (x, y) => y * 65536 + x, k0 = key(tx, ty);
  const q = [tx, ty], seen = new Set([k0]);
  for (let i = 0; i < q.length && seen.size <= BIG_PLAZA; i += 2) {
    const x = q[i], y = q[i + 1];
    for (let d = 0; d < 4; d++) { const nx = x + (d === 0) - (d === 1), ny = y + (d === 2) - (d === 3), k = key(nx, ny); if (seen.has(k) || !M.inside(nx, ny) || M.tiles[M.idx(nx, ny)] !== T.PLAZA) continue; seen.add(k); q.push(nx, ny); }
  }
  const big = seen.size > BIG_PLAZA;
  for (const k of seen) memo.set(-1 - k, big);
  return [big, seen];
}
// (11-28, seen on the Harbor's promenade: a small paved piece beside a big one - a few tiles cut off it by a quay's
// concrete steps, a path up to it - kept its herringbone and the place came out a patchwork of two pavings. A small
// area within PLAZA_NEAR tiles of a big one is part of the same place and takes its paving)
export function bigPlaza(M, tx, ty, memo) {
  const k0 = ty * 65536 + tx, had = memo.get(k0);
  if (had !== undefined) return had;
  const [own, seen] = plazaArea(M, tx, ty, memo);
  let big = own;
  if (!big) {
    const R = PLAZA_NEAR;
    near: for (const k of seen) {
      const x = k % 65536, y = (k - x) / 65536;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const nx = x + dx, ny = y + dy, nk = ny * 65536 + nx;
        if (seen.has(nk) || !M.inside(nx, ny) || M.tiles[M.idx(nx, ny)] !== T.PLAZA) continue;
        const was = memo.get(-1 - nk);
        if (was !== undefined ? was : plazaArea(M, nx, ny, memo)[0]) { big = true; break near; }
      }
    }
  }
  for (const k of seen) memo.set(k, big);   // (all of it one area: big - or, searched to its end, small)
  return big;
}
// the pavement of a district: concrete slabs (cracked where poor), stone in rich districts, cobbles in the old town,
// pale herringbone pavers by the beach, red brick on the strips
function walkOf(D) {
  if (D.style === 'oldtown') return M_.WALKO;
  if (D.style === 'beach') return M_.PLAZAB;
  if (D.walk === 'concrete') return D.tier === 'rough' || D.tier === 'low' || D.tier === 'industrial' ? M_.WALKCR : M_.WALKC;
  return WALKS[D.walk] ?? M_.WALKC;
}
// the farmed strips (as statics.js farmRects: kept on the map, not sent)
function farmRects(M) {
  const F = M._farm;
  if (F && F.o === M.orchards && F.l === M.landmarks) return F.out;
  const out = (M.orchards || []).slice();
  for (const l of M.landmarks || []) if (l && (l.type === 'orchard' || l.type === 'vineyard')) out.push({ x: l.x, y: l.y, w: l.w, h: l.h, k: l.type });
  Object.defineProperty(M, '_farm', { value: { o: M.orchards, l: M.landmarks, out }, enumerable: false, configurable: true, writable: true });
  return out;
}
const inRect = (r, X, Y) => r && X >= r.x && X < r.x + r.w && Y >= r.y && Y < r.y + r.h;
export const SUMMIT_R = 12;   // (tiles round a summit's cairn a chunk looks for its knob - shared/world3-peaks.js PEAKS3.knob: the shelf and the way up are granite)
const inRects = (list, X, Y, key) => list.some((r) => (!key || r.key === key) && inRect(r, X, Y));

// ---- 2. roads as distance fields ------------------------------------------------------------------------------
// A fork (the owner, 11-25: "What is up with this double yellow lane merge on this street?"): where a road leaves a
// junction at a sharp angle to another, its centre line lies inside the other's pavement for a way, and both roads'
// double yellows ran side by side into the junction. The road that carries straight on through the junction keeps
// its lines; the one joining it starts its own where its middle comes out of the other's pavement.
export const FORK = { cos: 0.5, pad: 10, max: 480 };   // (under 60 degrees apart; px past the other's kerb; at most)
export function forkTrim(M, e, n) {
  if (!n || !n.edges || n.edges.length < 3 || !n.dirs) return 0;
  const ids = n.edges.filter((id) => M.edges[id] && n.dirs[id] !== undefined), my = n.dirs[e.id];
  if (my === undefined) return 0;
  // how straight a road carries on: the most nearly opposite of the others (1: dead straight through)
  const thru = (id) => Math.max(...ids.filter((o) => o !== id).map((o) => -Math.cos(n.dirs[o] - n.dirs[id])));
  let trim = 0;
  for (const o of ids) {
    if (o === e.id) continue;
    const c = Math.cos(n.dirs[o] - my);
    if (c < FORK.cos) continue;
    const a = thru(e.id), b = thru(o);
    if (a > b + 1e-6 || (Math.abs(a - b) <= 1e-6 && e.id < o)) continue;   // (this one carries on: its lines stay)
    trim = Math.max(trim, Math.min(M.edges[o].hw / Math.sqrt(Math.max(0.02, 1 - c * c)) + FORK.pad, FORK.max));
  }
  return trim;
}
function edgeInfo(M, e) {
  if (e._gb) return e._gb;
  const P = e.pts;
  if (P[0].s === undefined) { let s = 0; P[0].s = 0; for (let i = 1; i < P.length; i++) { s += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); P[i].s = s; } }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of P) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
  const aligned = P.every((p, i) => i === 0 || Math.abs(p.x - P[i - 1].x) < 1 || Math.abs(p.y - P[i - 1].y) < 1);
  // the pavement: the width the map gave this road (shared/map.js edgeWalk: 112 / 96 / 64 px by district class),
  // a little wider on curves where the tile raster steps out past the smooth kerb line
  const city = CITY.has(e.kind), walk = city ? (e.walk ?? 2 * TILE) + (aligned ? 0 : 0.6 * TILE) : e.kind === 'rural' ? 18 : 0;
  const L = P[P.length - 1].s, na = M.nodes[e.a], nb = M.nodes[e.b];
  const t0 = Math.max(((na && na.trim[e.id]) || 0) + 6, forkTrim(M, e, na)), t1 = L - Math.max(((nb && nb.trim[e.id]) || 0) + 6, forkTrim(M, e, nb));
  const linked = na && nb && na.edges.length >= 3 && nb.edges.length >= 3 && t1 - t0 < 138 && e.kind !== 'hwy';
  // bridge spans: where the centre line runs over water, with a short run onto each bank
  const wet = [];
  if (e.lvl === 0) {
    let s0 = -1;
    for (let s = 0; s <= L + 8; s += 8) {
      const p = pointOn(P, Math.min(s, L)), tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
      const t = M.inside(tx, ty) ? M.tiles[M.idx(tx, ty)] : T.DEEP;
      const w = s <= L && (t === T.BRIDGE || t === T.WATER || t === T.DEEP);
      if (w && s0 < 0) s0 = s;
      if (!w && s0 >= 0) { wet.push([Math.max(0, s0 - 26), Math.min(L, s + 18)]); s0 = -1; }
    }
  }
  // (the road review, 12-12, under the East Island Link at 3955-4010, 2513: "lane dashes of uneven length between the two
  // junctions, and its median in short pieces") flush: a ground stretch of highway between two junctions that ramps join -
  // the road below an interchange's deck - has no kerbed median: its two yellow lines on the asphalt, nothing standing
  // out from under the deck in stubs
  const feet = (n) => !!n && n.edges.some((id) => M.edges[id] && M.edges[id].kind === 'ramp');
  const flush = e.kind === 'hwy' && e.lvl === 0 && feet(na) && feet(nb);
  e._gb = { bb: [x0, y0, x1, y1], aligned, city, walk, R: e.hw + walk + (city ? 20 : 4), L, t0, t1, linked, wet, flush, sp: simplify(P, 0.3) };
  return e._gb;
}
// Douglas-Peucker: the polyline with points dropped while it stays within tol px of the original (the distance
// field is rasterised from it: far fewer, longer segments on the curves); keeps each point's arc length s
function simplify(P, tol) {
  const n = P.length, keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, c] = stack.pop();
    const ax = P[a].x, ay = P[a].y, dx = P[c].x - ax, dy = P[c].y - ay, L = Math.hypot(dx, dy) || 1e-9;
    let best = -1, bd = tol;
    for (let k = a + 1; k < c; k++) { const d = Math.abs((P[k].x - ax) * dy - (P[k].y - ay) * dx) / L; if (d > bd) { bd = d; best = k; } }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, c]); }
  }
  const out = [];
  for (let k = 0; k < n; k++) if (keep[k]) out.push(P[k]);
  return out;
}
function pointOn(P, s) {
  let lo = 0, hi = P.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (P[mid].s <= s) lo = mid; else hi = mid - 1; }
  const a = P[lo], c = P[Math.min(P.length - 1, lo + 1)], seg = (c.s - a.s) || 1, t = Math.max(0, Math.min(1, (s - a.s) / seg));
  const dx = c.x - a.x, dy = c.y - a.y, l = Math.hypot(dx, dy) || 1;
  return { x: a.x + dx * t, y: a.y + dy * t, tx: dx / l, ty: dy / l };
}
function roadField(C) {
  const { M, b, WX0, WY0 } = C;
  b.rE.fill(-1); b.rD.fill(1e9); b.aux.fill(0);
  const X1 = WX0 + WN, Y1 = WY0 + WN;
  const list = M.edges.filter((e) => e.lvl === 0).concat(M.edges.filter((e) => e.lvl === 'ramp'));
  for (const e of list) {
    const I = edgeInfo(M, e), [x0, y0, x1, y1] = I.bb, R = I.R;
    if (x1 + R < WX0 || x0 - R > X1 || y1 + R < WY0 || y0 - R > Y1) continue;
    const k = C.E.length, ramp = e.lvl === 'ramp';
    C.E.push(e);
    const P = I.sp, hw = e.hw;
    // (its square end - n.square, shared/world3-roads.js squareEnds3: no asphalt past the line square across it there, the distance
    // to its edge a box's, not the round end's)
    let SQ = null;
    for (const id of [e.a, e.b]) { const nd = M.nodes[id], q = nd && nd.square; if (q && q.e === e.id) (SQ ||= []).push({ x: nd.x, y: nd.y, nx: q.nx, ny: q.ny, cap: q.cap }); }
    for (let n = 0; n + 1 < P.length; n++) {
      const a = P[n], c = P[n + 1], sx = c.x - a.x, sy = c.y - a.y, L2 = sx * sx + sy * sy || 1e-6, sl = Math.sqrt(L2), nx = -sy / sl, ny = sx / sl;
      const bx0 = Math.max(0, Math.floor(Math.min(a.x, c.x) - R - WX0)), bx1 = Math.min(WN - 1, Math.ceil(Math.max(a.x, c.x) + R - WX0));
      const by0 = Math.max(0, Math.floor(Math.min(a.y, c.y) - R - WY0)), by1 = Math.min(WN - 1, Math.ceil(Math.max(a.y, c.y) + R - WY0));
      if (bx0 > bx1 || by0 > by1) continue;
      for (let py = by0; py <= by1; py++) {
        const Y = WY0 + py + 0.5 - a.y;
        for (let px = bx0, i = py * WN + bx0; px <= bx1; px++, i++) {
          const X = WX0 + px + 0.5 - a.x;
          let t = (X * sx + Y * sy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = X - sx * t, dy = Y - sy * t, d = Math.sqrt(dx * dx + dy * dy);
          let val = d - hw;
          if (SQ) for (const q of SQ) { const past = (WX0 + px + 0.5 - q.x) * q.nx + (WY0 + py + 0.5 - q.y) * q.ny; if (past > 0) val = Math.max(Math.abs(X * nx + Y * ny) - hw, past - q.cap); }
          if (val >= b.rD[i] || val + hw >= R) continue;
          // a ramp is road only while it is still on the ground; under its lifted part lies plain ground
          if (ramp && edgeZ(e, e.a, a.s + t * sl) * DECK_LIFT > 3) { if (val < 0 && b.rD[i] >= 0) b.aux[i] |= A_UNDER; continue; }
          b.rD[i] = val; b.rE[i] = k; b.rS[i] = a.s + t * sl; b.rV[i] = X * nx + Y * ny;
        }
      }
    }
  }
  const T0 = C.prof ? performance.now() : 0;
  culdesacs(C); const T1 = C.prof ? performance.now() : 0;
  fillets(C); const T2 = C.prof ? performance.now() : 0;
  gores(C); const T3 = C.prof ? performance.now() : 0;
  lots(C);
  if (C.prof) Object.assign(C.prof, { r_cds: Math.round(T1 - T0), r_fil: Math.round(T2 - T1), r_gore: Math.round(T3 - T2), r_lots: Math.round(performance.now() - T3) });
}
// driveways from each house's garage spot down to the street, and gas station aprons with pump islands
const EX_DRIVE = 1, EX_APRON = 2, EX_ISLAND = 4;
function lots(C) {
  const { M, b, WX0, WY0 } = C;
  b.ex.fill(0);
  const near = (x, y, r) => x > WX0 - r && x < WX0 + WN + r && y > WY0 - r && y < WY0 + WN + r;
  const fill = (x0, y0, x1, y1, bit, test) => {
    for (let py = Math.max(0, Math.floor(y0 - WY0)); py <= Math.min(WN - 1, Math.ceil(y1 - WY0)); py++)
      for (let px = Math.max(0, Math.floor(x0 - WX0)); px <= Math.min(WN - 1, Math.ceil(x1 - WX0)); px++) { const i = py * WN + px; if (!test || test(i, WX0 + px, WY0 + py)) b.ex[i] |= bit; }
  };
  const tileAt = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); return !M.inside(tx, ty) ? T.WALL : M.tiles[M.idx(tx, ty)]; };
  for (const h of M.homes || []) {
    const g = h.garage;
    if (!g || /apart|apt/.test(h.kind) || !near(g.x, g.y, 400)) continue;
    const dx = Math.round(Math.cos(g.a)), dy = Math.round(Math.sin(g.a));
    if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
    // from the building's face to the first road tile ahead
    let back = 0; while (back < 160 && tileAt(g.x - dx * back, g.y - dy * back) !== T.BUILDING) back += 8;
    let fwd = 0; while (fwd < 360 && tileAt(g.x + dx * fwd, g.y + dy * fwd) !== T.ROAD) fwd += 8;
    if (fwd >= 360) continue;
    const ax = g.x - dx * Math.min(back, 150), ay = g.y - dy * Math.min(back, 150), bx = g.x + dx * (fwd + 4), by = g.y + dy * (fwd + 4), hw = 34;
    fill(Math.min(ax, bx) - (dy ? hw : 0), Math.min(ay, by) - (dx ? hw : 0), Math.max(ax, bx) + (dy ? hw : 0), Math.max(ay, by) + (dx ? hw : 0), EX_DRIVE, (i, x, y) => { const t = tileAt(x, y); return t === T.GRASS || t === T.SIDEWALK || t === T.DIRT || t === T.PLAZA; });
  }
  for (const p of M.pumps || []) {
    if (!near(p.x, p.y, 200)) continue;
    fill(p.x - 64, p.y - 92, p.x + 64, p.y + 44, EX_APRON, (i, x, y) => { const t = tileAt(x, y); return t === T.GRASS || t === T.SIDEWALK || t === T.LOT || t === T.PLAZA || t === T.DIRT; });
    fill(p.x - 22, p.y - 9, p.x + 22, p.y + 9, EX_ISLAND, null);
  }
}
// cul-de-sac turning circles: an asphalt disk and its pavement ring
function culdesacs(C) {
  const { M, b, WX0, WY0 } = C;
  for (const n of M.nodes) {
    if (!n.culdesac || n.lvl !== 0 || !n.bulb) continue;
    const r = n.bulb, R = r + 2.6 * TILE;
    if (n.x + R < WX0 || n.x - R > WX0 + WN || n.y + R < WY0 || n.y - R > WY0 + WN) continue;
    const e = M.edges[n.edges[0]];
    let k = C.E.indexOf(e);
    if (k < 0) { edgeInfo(M, e); k = C.E.length; C.E.push(e); }
    for (let py = Math.max(0, Math.floor(n.y - R - WY0)); py <= Math.min(WN - 1, Math.ceil(n.y + R - WY0)); py++)
      for (let px = Math.max(0, Math.floor(n.x - R - WX0)); px <= Math.min(WN - 1, Math.ceil(n.x + R - WX0)); px++) {
        const d = Math.hypot(WX0 + px + 0.5 - n.x, WY0 + py + 0.5 - n.y), val = d - r, i = py * WN + px;
        if (d > R) continue;
        if (val < b.rD[i]) { b.rD[i] = val; b.rE[i] = k; b.rS[i] = e.a === n.id ? 0 : edgeInfo(M, e).L; b.rV[i] = 0; }
        if (val < 0) b.aux[i] |= A_BULB;
      }
  }
}
// rounded kerb returns: at every ground junction, the corner between two neighbouring roads gets a quarter
// round of asphalt (radius by class), so the kerb sweeps round the block corner instead of meeting square
function fillets(C) {
  const { M, b, WX0, WY0 } = C;
  for (const n of M.nodes) {
    if (n.lvl !== 0 || n.edges.length < 2) continue;
    if (n.x < WX0 - 400 || n.x > WX0 + WN + 400 || n.y < WY0 - 400 || n.y > WY0 + WN + 400) continue;
    const ids = n.edges.filter((id) => M.edges[id].lvl === 0).sort((p, q) => n.dirs[p] - n.dirs[q]);
    if (ids.length < 2) continue;
    for (let a = 0; a < ids.length; a++) {
      const e1 = M.edges[ids[a]], e2 = M.edges[ids[(a + 1) % ids.length]];
      if (e1 === e2) continue;
      let th = n.dirs[e2.id] - n.dirs[e1.id]; if (a === ids.length - 1) th += Math.PI * 2;
      if (th < 0.35 || th > 2.75) continue;
      if (e1.kind === 'dirt' || e2.kind === 'dirt') continue;   // (a dirt track meets a road square: no wedge of asphalt into it - World v3 step 1)
      const kind = (e) => (e.kind === 'alley' ? 14 : e.kind === 'dirt' ? 18 : CITY.has(e.kind) ? 44 : 30);
      const r = Math.min(Math.min(kind(e1), kind(e2)), 46 * Math.tan(th / 2));   // acute corners get tight returns (no slivers)
      const a1 = n.dirs[e1.id], a2 = n.dirs[e2.id], u1 = [Math.cos(a1), Math.sin(a1)], u2 = [Math.cos(a2), Math.sin(a2)];
      // the kerb lines on the sides facing each other
      let n1 = [-u1[1], u1[0]]; if (n1[0] * u2[0] + n1[1] * u2[1] < 0) n1 = [-n1[0], -n1[1]];
      let n2 = [-u2[1], u2[0]]; if (n2[0] * u1[0] + n2[1] * u1[1] < 0) n2 = [-n2[0], -n2[1]];
      const p1 = [n.x + n1[0] * e1.hw, n.y + n1[1] * e1.hw], p2 = [n.x + n2[0] * e2.hw, n.y + n2[1] * e2.hw];
      const den = u1[0] * u2[1] - u1[1] * u2[0];
      if (Math.abs(den) < 0.05) continue;
      const t1 = ((p2[0] - p1[0]) * u2[1] - (p2[1] - p1[1]) * u2[0]) / den, Cx = p1[0] + u1[0] * t1, Cy = p1[1] + u1[1] * t1;
      const half = th / 2, tl = r / Math.tan(half), bis = [u1[0] + u2[0], u1[1] + u2[1]], bl = Math.hypot(bis[0], bis[1]) || 1;
      const Ox = Cx + bis[0] / bl * r / Math.sin(half), Oy = Cy + bis[1] / bl * r / Math.sin(half);
      const T1 = [Cx + u1[0] * tl, Cy + u1[1] * tl], T2 = [Cx + u2[0] * tl, Cy + u2[1] * tl];
      const kE = C.E.indexOf(e1.hw >= e2.hw ? e1 : e2);
      if (kE < 0) continue;
      const xs = [Cx, T1[0], T2[0], Ox], ys = [Cy, T1[1], T2[1], Oy];
      const bx0 = Math.max(0, Math.floor(Math.min(...xs) - WX0)), bx1 = Math.min(WN - 1, Math.ceil(Math.max(...xs) - WX0));
      const by0 = Math.max(0, Math.floor(Math.min(...ys) - WY0)), by1 = Math.min(WN - 1, Math.ceil(Math.max(...ys) - WY0));
      for (let py = by0; py <= by1; py++) for (let px = bx0; px <= bx1; px++) {
        const X = WX0 + px + 0.5, Y = WY0 + py + 0.5, i = py * WN + px;
        if (b.rD[i] < 0) continue;
        // inside the corner wedge (beyond both kerb lines), within the tangent points, outside the circle
        const q1 = (X - p1[0]) * n1[0] + (Y - p1[1]) * n1[1], q2 = (X - p2[0]) * n2[0] + (Y - p2[1]) * n2[1];
        if (q1 < 0 || q2 < 0) continue;
        const along1 = (X - Cx) * u1[0] + (Y - Cy) * u1[1], along2 = (X - Cx) * u2[0] + (Y - Cy) * u2[1];
        if (along1 > tl + 0.5 || along2 > tl + 0.5) continue;
        const dO = Math.hypot(X - Ox, Y - Oy);
        if (dO <= r) continue;
        b.rD[i] = -0.5; b.rE[i] = kE; b.rS[i] = -1; b.rV[i] = 1e4; b.aux[i] |= A_FILLET;
      }
    }
  }
}
// ramp gores: the strip between a slip ramp and the frontage road is road, chevron-hatched between the lanes
function gores(C) {
  const { M, b, WX0, WY0 } = C;
  for (const gr of M.gores || []) {
    const P = gr.pts, n = P.length;
    if (n < 3) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of P) { x0 = Math.min(x0, p.x, p.qx); y0 = Math.min(y0, p.y, p.qy); x1 = Math.max(x1, p.x, p.qx); y1 = Math.max(y1, p.y, p.qy); }
    const pad = gr.hw + gr.rhw;
    if (x1 + pad < WX0 || x0 - pad > WX0 + WN || y1 + pad < WY0 || y0 - pad > WY0 + WN) continue;
    const side = P.map((p) => { const dx = p.x - p.qx, dy = p.y - p.qy, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; });
    const roadEdge = P.map((p, i) => [p.qx + side[i][0] * (gr.rhw - 2), p.qy + side[i][1] * (gr.rhw - 2)]);
    const rampNear = P.map((p, i) => [p.x - side[i][0] * gr.hw, p.y - side[i][1] * gr.hw]);
    const rampFar = P.map((p, i) => [p.x + side[i][0] * (gr.hw + 1), p.y + side[i][1] * (gr.hw + 1)]);
    const outer = roadEdge.concat(rampFar.slice().reverse()), inner = roadEdge.concat(rampNear.slice().reverse());
    const k = C.E.indexOf(M.edges[gr.road]);
    scanFill(outer, WX0, WY0, (i) => {
      b.aux[i] |= A_GORE;
      if (b.rD[i] >= 0) { b.rD[i] = -0.5; if (k >= 0) { b.rE[i] = k; b.rV[i] = 1e4; b.rS[i] = -1; } }
    });
    scanFill(inner, WX0, WY0, (i) => { b.aux[i] |= A_CHEV; });
    C.gores = C.gores || [];
    C.gores.push({ roadEdge, rampNear, P });
  }
}
// fill a polygon ([x, y] world points) over the window, row by row (even-odd spans); fn(window index)
const XS = new Float64Array(1024);
function scanFill(poly, WX0, WY0, fn) {
  let y0 = 1e9, y1 = -1e9;
  for (const p of poly) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const n = poly.length;
  for (let py = Math.max(0, Math.floor(y0 - WY0)); py <= Math.min(WN - 1, Math.ceil(y1 - WY0)); py++) {
    const y = WY0 + py + 0.5;
    let c = 0;
    for (let a = 0, z = n - 1; a < n; z = a++) {
      const ya = poly[a][1], yz = poly[z][1];
      if ((ya > y) !== (yz > y) && c < XS.length) XS[c++] = poly[a][0] + (y - ya) / (yz - ya) * (poly[z][0] - poly[a][0]);
    }
    const xs = XS.subarray(0, c).sort();
    for (let q = 0; q + 1 < c; q += 2) {
      for (let px = Math.max(0, Math.ceil(xs[q] - WX0 - 0.5)); px <= Math.min(WN - 1, Math.floor(xs[q + 1] - WX0 - 0.5)); px++) fn(py * WN + px);
    }
  }
}
function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}

// ---- 2b. the railway --------------------------------------------------------------------------------------------
const RAIL_HB = 30;                                    // half width of the ballast bed
function railField(C) {
  const { M, b, WX0, WY0 } = C;
  b.lS.fill(0); b.lV.fill(1e9); b.lV2.fill(1e9);
  C.railBridge = [];
  // (World v3's main line is a list of loops, M.rails: two loops on the same track draw it once - a later one takes a
  // pixel only where it is clearly the nearer track - so the sleepers keep one loop's spacing)
  const list = (M.rails || [M.rail]).concat(M.arrivals || []);   // (and World v3's arrival lines: shared/world3-arrivals.js)
  for (let li = 0; li < list.length; li++) railLoop(C, list[li], li ? 6 : 0);
}
function railLoop(C, R, bias) {
  const { b, WX0, WY0 } = C;
  if (!R || !R.pts) return;
  const P = R.pts, n = P.length, X1 = WX0 + WN, Y1 = WY0 + WN, rr = RAIL_HB + PIER.out + 3;
  for (let i = 0; i < n; i++) {
    const a = P[i], c = P[(i + 1) % n];
    if (a.under || c.under) continue;
    if (Math.max(a.x, c.x) + rr < WX0 || Math.min(a.x, c.x) - rr > X1 || Math.max(a.y, c.y) + rr < WY0 || Math.min(a.y, c.y) - rr > Y1) continue;
    const sx = c.x - a.x, sy = c.y - a.y, L2 = sx * sx + sy * sy || 1e-6, sl = Math.sqrt(L2), nx = -sy / sl, ny = sx / sl, s0 = a.s;
    const bridge = !!(a.bridge || c.bridge) ? 1 : 0;
    // (square at a tunnel's mouth: the bed stops at the last open point, not a round end on into the street over the bore)
    const t0 = P[(i - 1 + n) % n].under ? 0 : -Infinity, t1 = P[(i + 2) % n].under ? 1 : Infinity;
    for (let py = Math.max(0, Math.floor(Math.min(a.y, c.y) - rr - WY0)); py <= Math.min(WN - 1, Math.ceil(Math.max(a.y, c.y) + rr - WY0)); py++) {
      const Y = WY0 + py + 0.5 - a.y;
      for (let px = Math.max(0, Math.floor(Math.min(a.x, c.x) - rr - WX0)); px <= Math.min(WN - 1, Math.ceil(Math.max(a.x, c.x) + rr - WX0)); px++) {
        const X = WX0 + px + 0.5 - a.x, i2 = py * WN + px;
        let t = (X * sx + Y * sy) / L2; if (t < t0 || t > t1) continue; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = X - sx * t, dy = Y - sy * t, d = Math.sqrt(dx * dx + dy * dy);
        if (d > RAIL_HB) {   // (a bridge's piers stand out past its girders: where along it, kept without making it track - railTrack)
          if (bridge && d <= RAIL_HB + PIER.out && !(b.aux[i2] & A_RAIL) && Math.abs(b.lV[i2]) > d) { b.lV[i2] = X * nx + Y * ny; b.lS[i2] = s0 + t * sl; }
          continue;
        }
        // (H33) the nearer track takes the pixel; another track through it (not the same one: a turnout's, a diamond's)
        // is kept as the second, so both tracks' rails are drawn there - the points, the frog, the crossing
        const cur = b.aux[i2] & A_RAIL ? Math.abs(b.lV[i2]) : 1e9;
        if (d >= cur - bias) { if (Math.abs(d - cur) > 3 && d < Math.abs(b.lV2[i2])) { b.lV2[i2] = X * nx + Y * ny; b.lS2[i2] = s0 + t * sl; } continue; }
        if (cur <= RAIL_HB && cur - d > 3) { b.lV2[i2] = b.lV[i2]; b.lS2[i2] = b.lS[i2]; }
        b.lV[i2] = X * nx + Y * ny; b.lS[i2] = s0 + t * sl;
        b.aux[i2] |= A_RAIL; C.hasRail = 1;
        if (bridge) b.sub[i2] = 1; else b.sub[i2] = 0;
      }
    }
  }
  // (level crossings need no list: track over a road surface becomes a crossing panel in classify())
  // station platforms (open-air): a band beside the track, inner..outer px from its centre, rasterised piece by
  // piece along the line (every pixel of each quad is tested, so the band has no holes)
  for (const st of R.stations || []) {
    if (st.under) continue;
    const half = st.half || 112, inner = st.inner || 40, outer = st.outer || 104, sdn = st.side || 1;
    if (st.x + half + 140 < WX0 || st.x - half - 140 > X1 || st.y + half + 140 < WY0 || st.y - half - 140 > Y1) continue;
    for (let s0 = -half; s0 < half; s0 += 16) {
      const s1 = Math.min(half, s0 + 16), p = railAt(R, st.s + s0), q = railAt(R, st.s + s1);
      const ux = q.x - p.x, uy = q.y - p.y, L = Math.hypot(ux, uy) || 1, tx = ux / L, ty = uy / L, nx = -ty * sdn, ny = tx * sdn;
      const xs = [p.x + nx * inner, p.x + nx * outer, q.x + nx * inner, q.x + nx * outer], ys = [p.y + ny * inner, p.y + ny * outer, q.y + ny * inner, q.y + ny * outer];
      for (let py = Math.max(0, Math.floor(Math.min(...ys) - WY0)); py <= Math.min(WN - 1, Math.ceil(Math.max(...ys) - WY0)); py++)
        for (let px = Math.max(0, Math.floor(Math.min(...xs) - WX0)); px <= Math.min(WN - 1, Math.ceil(Math.max(...xs) - WX0)); px++) {
          const dx = WX0 + px + 0.5 - p.x, dy = WY0 + py + 0.5 - p.y, u = dx * tx + dy * ty, o = dx * nx + dy * ny;
          if (u < 0 || u > L + 0.5 || o < inner || o > outer) continue;
          const i = py * WN + px;
          b.aux[i] |= A_PLAT; C.hasPlat = 1;
          const al = s0 + half + u, e = Math.min(al, 2 * half - al);
          b.lS[i] = al; b.lV[i] = 2000 + (o - inner) + 1000 * Math.min(9, Math.max(0, Math.floor(e / 4)));   // along; from the edge (+2000); to an end (1000s, 4 px)
        }
    }
  }
}

// A field's edge (11-24; DEVLOG "Fields with edges"): round every field a ragged verge of grass, then the headland
// of turned earth, then the crop - not a ruled line. Its own stubble against its standing crop is no edge.
export const FIELD_EDGE = { verge: 6, head: 17 };
const CROP = new Uint8Array(MATS.length), STUBBLE = new Uint8Array(MATS.length);
for (const k of ['WHEAT', 'CORN', 'CORNV', 'VEG', 'HAY', 'PLOW', 'PLOWV', 'STUB', 'STUBV']) CROP[M_[k]] = 1;
STUBBLE[M_.STUB] = 1; STUBBLE[M_.STUBV] = 1;
function fieldEdge(b, ti, X, Y, m, seed) {
  const own = b.tm[ti];
  if (own !== m) return isSoft(own) ? own : M_.DRYGRASS;   // (a crop keeps to its own tiles)
  const lx = X - Math.floor(X / TILE) * TILE + 0.5, ly = Y - Math.floor(Y / TILE) * TILE + 0.5, rx = TILE - lx, ry = TILE - ly;
  let d = 99, other = -1;
  for (let n = 0; n < 8; n++) {
    const dx = n === 0 || n === 4 || n === 6 ? -1 : n === 1 || n === 5 || n === 7 ? 1 : 0, dy = n === 2 || n === 4 || n === 5 ? -1 : n === 3 || n === 6 || n === 7 ? 1 : 0;
    const mm = b.tm[ti + dx + dy * TN];
    if (mm === m || (CROP[mm] && (STUBBLE[mm] || STUBBLE[m]))) continue;
    const ex = dx < 0 ? lx : dx > 0 ? rx : 0, ey = dy < 0 ? ly : dy > 0 ? ry : 0, q = dx && dy ? Math.sqrt(ex * ex + ey * ey) : ex + ey;
    if (q < d) { d = q; other = mm; }
  }
  if (other < 0) return -1;
  const e = d + (vnc(X, Y, 29, seed + 171) - 0.5) * 11 + (vnc(X, Y, 9, seed + 173) - 0.5) * 5;
  if (e < FIELD_EDGE.verge) return isSoft(other) ? other : M_.DRYGRASS;
  return e < FIELD_EDGE.head ? M_.DIRT : -1;
}

// A country car park's edge (11-24): within LOT_EDGE px of soft ground the gravel gives way to it, raggedly.
export const LOT_EDGE = 9;
function lotEdge(b, ti, X, Y, seed) {
  const lx = X - Math.floor(X / TILE) * TILE + 0.5, ly = Y - Math.floor(Y / TILE) * TILE + 0.5, rx = TILE - lx, ry = TILE - ly;
  let d = 99, other = -1;
  for (let n = 0; n < 8; n++) {
    const dx = n === 0 || n === 4 || n === 6 ? -1 : n === 1 || n === 5 || n === 7 ? 1 : 0, dy = n === 2 || n === 4 || n === 5 ? -1 : n === 3 || n === 6 || n === 7 ? 1 : 0;
    const kk = ti + dx + dy * TN, mm = b.tm[kk];
    if (!isSoft(mm) || b.tw[kk]) continue;
    const ex = dx < 0 ? lx : dx > 0 ? rx : 0, ey = dy < 0 ? ly : dy > 0 ? ry : 0, q = dx && dy ? Math.sqrt(ex * ex + ey * ey) : ex + ey;
    if (q < d) { d = q; other = mm; }
  }
  if (other < 0) return -1;
  return d + (vnc(X, Y, 27, seed + 181) - 0.5) * 14 + (vnc(X, Y, 8, seed + 183) - 0.5) * 6 < LOT_EDGE ? other : -1;
}

// A wild bank's kind along the shore (11-24, not one brown line): 0 an earth lip, 1 grown over to the water,
// 2 shingle, 3 a bar of dirt. Designed ground keeps 0. test/groundedges.test.js
const WILD_BANK = new Set([M_.MEADOW, M_.DRYGRASS, M_.ALPINE, M_.FOREST, M_.FORESTDIRT, M_.PASTURE, M_.DIRT]);
const BANK_IN = 13;
const tongue = (X, Y, seed) => vnc(X, Y, 10, seed + 215) * 0.85 + hh(X >> 1, Y >> 1, seed + 216) * 0.15;
const beachW = (X, Y, seed) => 7 + vnc(X, Y, 23, seed + 213) * 22;   // (px: a shingle or sand bank's width, wandering)
export function bankKind(m, X, Y, seed) {
  if (!WILD_BANK.has(m)) return 0;
  const v = vnc(X, Y, 190, seed + 211) + (hh(X >> 2, Y >> 2, seed + 212) - 0.5) * 0.006;
  return v < 0.44 ? 1 : v < 0.55 ? 0 : v < 0.67 ? 2 : 3;
}
// Reeds in the shallows, how thick (0 none): beds across still water; a running creek's banks only; its pool clear
export function reedAt(k, fv, pk, depth, d, reedy) {
  if (depth >= (k === WK.MARSH ? 0.9 : 0.45)) return 0;
  const still = k === WK.POND || k === WK.LAKE || k === WK.MARSH || fv < 0.2, bed = reedy > 0.55, e = d < 5;
  if (pk > 0.05) return e ? 0.1 : 0;
  if (!still && !e) return bed && d < 12 ? 0.3 : 0;
  return e || bed ? (bed ? 0.42 : 0.1) : 0;
}
export const EDGE_TEST = { fieldEdge, lotEdge, rutPx, TN, reedAt, WK, bankKind, M_ };   // (for test/groundedges.test.js)

// ---- 3. classes ------------------------------------------------------------------------------------------------
function classify(C) {
  const { M, b, seed, WX0, WY0, TX0, TY0 } = C;
  const GW = WN / 4 + 2;
  for (let py = 0; py < WN; py++) {
    const Y = WY0 + py, tj = Math.floor(Y / TILE) - TY0, fy = Y / TILE - 0.5 - TY0, j0 = Math.floor(fy), vy = fy - j0, gy = py >> 2, gfy = (py & 3) / 4;
    for (let px = 0; px < WN; px++) {
      const X = WX0 + px, i = py * WN + px, ti = tj * TN + Math.floor(X / TILE) - TX0;
      const t = b.tt[ti];
      let m = b.tm[ti];
      const fx = X / TILE - 0.5 - TX0, i0 = Math.floor(fx), vx = fx - i0, k00 = j0 * TN + i0, fl = b.tfl[k00];
      // --- coastline: smoothed tile wetness, thresholded with a little noise
      if (fl & 1) {
        const wv = (b.tf[k00] * (1 - vx) + b.tf[k00 + 1] * vx) * (1 - vy) + (b.tf[k00 + TN] * (1 - vx) + b.tf[k00 + TN + 1] * vx) * vy;
        if (wv > 0.04 && wv < 0.96) {
          const nz = b.tsand[ti] === 2 && !isSoft(m) ? 0 : (vnc(X, Y, 13, seed + 1) - 0.5) * 0.18 + (vnc(X, Y, 5, seed + 2) - 0.5) * 0.07, v = wv + nz;
          if (SMOOTH[m] && v > 0.5) {                     // the water invades the shore: the wettest corner's water
            const best = corner(b, k00, 1);
            if (best >= 0) m = isWater(b.tm[best]) ? b.tm[best] : M_.SEA;
          } else if (isWater(m) && v < 0.5) {              // the land rounds off into the water's corner
            const best = corner(b, k00, 0);
            if (best >= 0 && SMOOTH[b.tm[best]]) m = b.tm[best];
          }
        }
      }
      if (C.tina && C.tina.length && isWater(m)) { const q = tinaTrim(C.tina, X, Y, seed); if (q >= 0) m = q; }   // (a desert pool's own lobed rim)
      // --- lawn against paving: threshold the blurred softness
      if (fl & 2 && (isSoft(m) || b.tso[ti] === 0) && t !== T.WATER && t !== T.DEEP) {
        const sv = (b.tsf[k00] * (1 - vx) + b.tsf[k00 + 1] * vx) * (1 - vy) + (b.tsf[k00 + TN] * (1 - vx) + b.tsf[k00 + TN + 1] * vx) * vy;
        const want = sv > 0.5 ? 1 : 0;
        if ((want === 1) !== isSoft(m)) { const best = softCorner(b, k00, want); if (best >= 0) m = b.tm[best]; }
      }
      // --- soft ground borders: look up the tile through a smooth warp
      if (b.tfl[ti] & 4 && isSoft(m) && t !== T.WATER && t !== T.DEEP) {
        const gi = gy * GW + (px >> 2), gfx = (px & 3) / 4;
        const ox = (b.wx[gi] * (1 - gfx) + b.wx[gi + 1] * gfx) * (1 - gfy) + (b.wx[gi + GW] * (1 - gfx) + b.wx[gi + GW + 1] * gfx) * gfy;
        const oy = (b.wy[gi] * (1 - gfx) + b.wy[gi + 1] * gfx) * (1 - gfy) + (b.wy[gi + GW] * (1 - gfx) + b.wy[gi + GW + 1] * gfx) * gfy;
        // (the nature pass, 11-21: the warped lookup alone left a border that runs on the slant as a staircase of tile
        // corners - a beach's sand against its grass in saw-teeth. The ground here is whichever soft ground weighs most
        // among the four tiles round the (warped) point, each by how near its centre is: on a slant the border runs
        // straight through between the centres, and the warp makes it wander)
        const fx = (X + ox) / TILE - 0.5 - TX0, fy = (Y + oy) / TILE - 0.5 - TY0, i0 = Math.floor(fx), j0 = Math.floor(fy), ax = fx - i0, ay = fy - j0;
        let m0 = -1, w0 = 0, m1 = -1, w1 = 0, m2 = -1, w2 = 0, m3 = -1, w3 = 0;
        for (let q = 0; q < 4; q++) {
          const ii = i0 + (q & 1), jj = j0 + (q >> 1);
          if (ii < 0 || jj < 0 || ii >= TN || jj >= TN) continue;
          const kk = jj * TN + ii, mm = b.tm[kk];
          if (!isSoft(mm) || b.tw[kk]) continue;
          const w = ((q & 1) ? ax : 1 - ax) * ((q >> 1) ? ay : 1 - ay);
          if (m0 === mm || m0 < 0) { m0 = mm; w0 += w; } else if (m1 === mm || m1 < 0) { m1 = mm; w1 += w; } else if (m2 === mm || m2 < 0) { m2 = mm; w2 += w; } else { m3 = mm; w3 += w; }
        }
        if (m0 >= 0) { let mb = m0, wb = w0; if (w1 > wb) { mb = m1; wb = w1; } if (w2 > wb) { mb = m2; wb = w2; } if (w3 > wb) { mb = m3; } m = mb; }
      }
      // --- the desert's waters (shared/world3-tinajas.js): a tinaja's bowl of slickrock, a seep's ring of cracked mud -
      // round the water out to a ragged edge, per pixel (a tile's step would show as a square)
      if (C.tina && C.tina.length && isSoft(m) && (t === T.DIRT || t === T.SAND || t === T.GRASS)) { const q = tinaPx(C.tina, X, Y, seed); if (q >= 0) m = q; }
      if (C.wash && C.wash.length && isSoft(m) && (t === T.DIRT || t === T.SAND || t === T.GRASS) && m !== M_.DIRT) { const q = washPx(C.wash, X, Y, seed); if (q >= 0) m = q; }
      if (C.ruts && C.ruts.length && isSoft(m) && (t === T.DIRT || t === T.SAND || t === T.GRASS)) { const q = rutPx(C.ruts, X, Y, seed, m === M_.DIRT); if (q) m = q === 2 ? M_.RUT : DRYTRACK[m] ? M_.TRACKD : M_.DIRT; }   // (worn ground: pale on sand and rock, dark earth in the woods and the grass)
      // --- a field's edge (fieldEdge): a grass verge and the headland the tractor turns on, ragged
      if (CROP[m]) { const q = fieldEdge(b, ti, X, Y, m, seed); if (q >= 0) m = q; }
      // --- a country car park's edge (lotEdge): its gravel thins out into the ground beside it
      else if (m === M_.GRAVLOT && b.tm[ti] === m) { const q = lotEdge(b, ti, X, Y, seed); if (q >= 0) m = q; }
      // --- vectors: roads, sidewalks, shoulders, bridge decks
      const a = b.aux[i];
      let z = 0;
      const k = b.rE[i];
      if (k >= 0) {
        const e = C.E[k], I = e._gb, val = b.rD[i];
        const s = b.rS[i], wetSpan = I.wet.length && inSpans(I.wet, s);
        // (a road tile's corner past the carriageway where the road has no pavement: the ground beside, its verge as on the
        // soft tiles - not asphalt stepping along a slant between gravel, 11-25's "saw-toothed edge")
        if (val >= 0 && (m === M_.ROAD || m === M_.ROADOLD) && (!I.city || NO_WALK.has(DISTRICTS[b.td[ti]].style))) for (let n = 0; n < 8; n++) { const kk = ti + NB8[n]; if (isSoft(b.tm[kk]) && !b.tw[kk]) { m = b.tm[kk]; break; } }
        if (val < 0) {
          if (e.kind === 'dirt' && !(a & (A_FILLET | A_BULB))) m = M_.DIRTROAD;
          else if (wetSpan && !(a & A_FILLET)) { m = DISTRICTS[b.td[ti]].road === 'asphalt_worn' ? M_.DECK : M_.DECKF; z = deckRamp(C, I.wet, s); }
          else m = DISTRICTS[b.td[ti]].road === 'asphalt_worn' ? M_.ROADOLD : M_.ROAD;
          if (e.kind === 'dirt' && (a & A_FILLET)) m = M_.DIRTROAD;
        } else if (I.city && (val < I.walk || (t === T.SIDEWALK && val < I.walk + 18)) && (t === T.SIDEWALK || paved(b, ti))) {   // (a 112 px pavement fills its 4th tile row; none out in the country, where the map laid none - a road on its way through a town has its pavement there only)
          if (wetSpan) { if (Math.abs(b.rV[i]) < e.hw + 14) { m = M_.DECKWALK; z = deckRamp(C, I.wet, s) + 3; } }
          else if (t !== T.BUILDING && t !== T.WALL && t !== T.FLOOR && t !== T.COUNTER && t !== T.DOCK && !isWater(m)) {
            m = walkOf(DISTRICTS[b.td[ti]]);
          }
        } else if (I.city && val < 12 && isSoft(m) && NO_WALK.has(DISTRICTS[b.td[ti]].style)) m = M_.SHOULDER;   // (out in the country: a gravel verge, as a county road's)
        else if (e.kind === 'rural' && val < I.walk && isSoft(m)) m = M_.SHOULDER;
        else if (e.kind === 'rural' && val < I.walk + 34 && (m === M_.DIRT || m === M_.MUD) && t === T.DIRT) {
          for (let n = 0; n < 8; n++) { const kk = ti + NB8[n]; const mm = b.tm[kk]; if (isSoft(mm) && mm !== M_.DIRT && mm !== M_.MUD && b.tt[kk] !== T.DIRT) { m = mm; break; } }
        }
        else if (t === T.SIDEWALK && I.city && val < I.walk + 40) {
          for (let n = 0; n < 4; n++) { const kk = ti + NB8[n]; if (isSoft(b.tm[kk]) && !b.tw[kk]) { m = b.tm[kk]; break; } }
        }
      } else if (a & A_UNDER) m = M_.GRAVEL;
      if (a & A_GORE && !(k >= 0 && b.rD[i] < 0)) m = M_.GORE;
      const ex = b.ex[i];
      if (ex && !(k >= 0 && b.rD[i] < 0)) { if (ex & EX_ISLAND) m = M_.ISLAND; else if (ex & EX_APRON) m = M_.APRONG; else if (ex & EX_DRIVE && !isWater(m)) m = M_.DRIVE; }
      // --- the railway over whatever it crosses
      if (a & A_PLAT && !roadLike(m) && !isWater(m)) { m = M_.PLATFORM; z = 6; }
      else if (a & A_RAIL) {
        if (roadLike(m) && m !== M_.SHOULDER) b.aux[i] |= A_XING;
        else if (b.sub[i] || isWater(m) || m === M_.DECK || m === M_.DECKF) { m = M_.RAILDECK; z = C.deckZ; }
        else { m = M_.BALLAST; z = 1; }
      }
      if (raised(m) && !z) z = m === M_.DOCK || m === M_.DOCKX ? 4 : 3;
      b.mat[i] = m; b.zb[i] = z;
    }
  }
}
// the wettest (wet 1) or driest (wet 0) of the four corners of a bilinear cell, among wet / dry tiles
function corner(b, k, wet) {
  let best = -1, bw = wet ? -1 : 2;
  for (let n = 0; n < 4; n++) {
    const kk = k + (n & 1) + (n >> 1) * TN;
    if (wet ? b.tw[kk] && b.tf[kk] > bw : !b.tw[kk] && b.tf[kk] < bw) { bw = b.tf[kk]; best = kk; }
  }
  return best;
}
function softCorner(b, k, want) {
  let best = -1, bv = want ? -1 : 2;
  for (let n = 0; n < 4; n++) { const kk = k + (n & 1) + (n >> 1) * TN; if (b.tso[kk] === want && (want ? b.tsf[kk] > bv : b.tsf[kk] < bv)) { bv = b.tsf[kk]; best = kk; } }
  return best;
}
const NB8 = [-1, 1, -TN, TN, -2, 2, -2 * TN, 2 * TN];
const inSpans = (sp, s) => { for (const [a, c] of sp) if (s >= a && s <= c) return true; return false; };
// a bridge deck rises from the abutment over its first px
function deckRamp(C, sp, s) { for (const [a, c] of sp) if (s >= a && s <= c) return Math.max(0, Math.min(C.deckZ, Math.round(Math.min(s - a, c - s) / 4))); return 0; }

// ---- 4. distance to the shore (chamfer 10 / 14 over the window) --------------------------------------------------
// dist: tenths of a px from each pixel to the nearest land / water boundary (water side and land side alike);
// piers and bridge decks count as water here (they stand over it). Capped: only the first 47 px are used.
const WATERISH = new Uint8Array(256);
function shoreDistance(C) {
  const { b } = C, D = b.dist, Mt = b.mat;
  for (let m = 0; m < NM; m++) WATERISH[m] = isWater(m) || m === M_.DOCK || m === M_.DOCKX || m === M_.DECK || m === M_.DECKF || m === M_.DECKWALK || m === M_.RAILDECK ? 1 : 0;
  const mask = b.wmask || (b.wmask = new Uint8Array(WA));
  let nw = 0;
  // (12-01; the owner, 11-30, Sandpiper's boardwalk: "water creeping up on the docks" - a pale wet fringe along a pier's
  // planks where they lie on dry sand: every dock pixel counted as water here. A dock tile on dry ground - the tile
  // mask's own rule, mapcore.js deckOnDry - is land: 3,549 of 12,242 dock tiles.)
  const { WX0, WY0, TX0, TY0 } = C, dry = b.tw && WX0 !== undefined;
  for (let i = 0; i < WA; i++) {
    const m = Mt[i]; let w = WATERISH[m];
    if (w && dry && (m === M_.DOCK || m === M_.DOCKX)) w = b.tw[(Math.floor((WY0 + ((i / WN) | 0)) / TILE) - TY0) * TN + Math.floor((WX0 + i % WN) / TILE) - TX0];
    mask[i] = w; nw += w;
  }
  if (nw === 0 || nw === WA) { D.fill(65535); return; }
  for (let py = 0; py < WN; py++) {
    const r = py * WN;
    for (let px = 0; px < WN; px++) {
      const i = r + px, w = mask[i];
      D[i] = (px > 0 && mask[i - 1] !== w) || (px < WN - 1 && mask[i + 1] !== w) || (py > 0 && mask[i - WN] !== w) || (py < WN - 1 && mask[i + WN] !== w) ? 5 : 65535;
    }
  }
  for (let py = 1; py < WN; py++) {
    const r = py * WN;
    for (let px = 1; px < WN - 1; px++) {
      const i = r + px; let v = D[i];
      const a = D[i - 1] + 10, b2 = D[i - WN] + 10, c = D[i - WN - 1] + 14, d = D[i - WN + 1] + 14;
      if (a < v) v = a; if (b2 < v) v = b2; if (c < v) v = c; if (d < v) v = d;
      D[i] = v;
    }
  }
  for (let py = WN - 2; py >= 0; py--) {
    const r = py * WN;
    for (let px = WN - 2; px >= 1; px--) {
      const i = r + px; let v = D[i];
      const a = D[i + 1] + 10, b2 = D[i + WN] + 10, c = D[i + WN + 1] + 14, d = D[i + WN - 1] + 14;
      if (a < v) v = a; if (b2 < v) v = b2; if (c < v) v = c; if (d < v) v = d;
      D[i] = v;
    }
  }
}

// ---- 4b. surf: how far each texel is from the shoreline, kept in the albedo's alpha for the engine's lighting
// (it draws the waves breaking toward the shore and the swash running up the beach and back from it):
// 191 + px out into the sea or a lake (to 47), 191 - px up a beach (to 30), 255 elsewhere. The alpha is still
// coverage (above a half: drawn), so nothing else changes. Runs last, over the decorations too.
const SURF_LAND = new Uint8Array(NM);
for (const k of ['BEACH', 'WETSAND', 'SHINGLE', 'DUNE', 'ROCKSHORE', 'BASALT']) SURF_LAND[M_[k]] = 1;
// A river's water (M.flow: which way it runs, sixteenths of a turn) takes 239 + that instead: the lighting runs its
// ripples and foam downstream.
function surf(C, G) {
  const { b } = C, col = G.col, fl = G.flag;
  for (let y = 0; y < CHUNK; y++) {
    const r = (y + PAD) * WN + PAD;
    for (let x = 0; x < CHUNK; x++) {
      const gi = y * CHUNK + x, f = fl[gi];
      if ((f & F_WATER) && (f & F_GROUND) && !(f & F_WET)) { const c = b.wcode[gi]; if (c) col[gi * 4 + 3] = c; continue; }   // (the water's word: water.js waterPx)
      const dd = b.dist[r + x], m = b.mat[r + x];
      if (dd >= 470 || !(f & F_GROUND)) continue;
      const d = Math.round(dd / 10);
      if (SURF_LAND[m] && d <= 30) col[gi * 4 + 3] = 191 - d;
    }
  }
}

// ---- 5. paint --------------------------------------------------------------------------------------------------
const NUP = 255, NMID = 128;
function putN(G, gi, nx, ny) { const j = gi * 4, l = 1 / Math.sqrt(nx * nx + ny * ny + 1); G.nrm[j] = (nx * l * 0.5 + 0.5) * 255; G.nrm[j + 1] = (ny * l * 0.5 + 0.5) * 255; G.nrm[j + 2] = (l * 0.5 + 0.5) * 255; G.nrm[j + 3] = 255; }
function paint(C, G) {
  const { b, seed, WX0, WY0, TX0, TY0 } = C, col = G.col, nrm = G.nrm, zz = G.z, fl = G.flag, emi = G.emi;
  for (let y = 0; y < CHUNK; y++) {
    const py = y + PAD, Y = WY0 + py, fy = Y / TILE - 0.5 - TY0, j0 = Math.floor(fy), vy = fy - j0;
    for (let x = 0; x < CHUNK; x++) {
      const px = x + PAD, X = WX0 + px, i = py * WN + px, gi = y * CHUNK + x, j = gi * 4, m = b.mat[i];
      let c, nx = 0, ny = 0, f = F_GROUND | F_WET, z = b.zb[i];
      if (KIND[m] === 2) {
        const d = Math.min(47, b.dist[i] / 10);
        const fx = X / TILE - 0.5 - TX0, i0 = Math.floor(fx), vx = fx - i0, k00 = j0 * TN + i0;
        const ti = (Math.floor(Y / TILE) - TY0) * TN + Math.floor(X / TILE) - TX0;
        if (m === M_.POOL || m === M_.SPRING) {
          const r = m === M_.POOL ? poolPx(C.M.pools, X, Y, d, seed) : springPx(X, Y, d, seed);
          // (11-24: still inland water with its word, as a pool sprite is - not open sea; a spring's glow dim)
          c = r.c; nx = r.nx; ny = r.ny; f = F_GROUND | F_WATER | F_NOCAST; b.wcode[gi] = m === M_.POOL ? 230 : 224;
          if (r.e) { const sp = m !== M_.POOL && r.e < 30; emi[j] = sp ? 60 : 255; emi[j + 1] = sp ? 92 : 246; emi[j + 2] = sp ? 84 : 222; emi[j + 3] = sp ? 1 : r.e; }
        } else {
          const r = waterPx(C, X, Y, d, ti, k00, vx, vy, TN, m === M_.SEA ? WK.SEA : m === M_.LAKE ? WK.LAKE : m === M_.POND ? WK.POND : WK.RIVER);
          c = r.c; nx = r.nx; ny = r.ny;
          if (r.solid) { f = F_GROUND | F_WET; z += r.z; b.wcode[gi] = 0; }   // (a boulder standing in the water)
          else { f = r.inl ? F_GROUND | F_WATER | F_NOCAST : F_GROUND | F_WATER; b.wcode[gi] = r.code; }
        }
      } else if (TURFPAL[m] >= 0 && m !== M_.DRYGRASS && m !== M_.ALPINE && m !== M_.FOREST) {
        c = C.q >= 1 ? turfGround(TURFPAL[m], X, Y, seed, TURFCLOV[m]) : turfFlat(TURFPAL[m], X, Y, seed);
      } else {
        gsReset();
        c = SHADER[m](X, Y, seed);
        nx = GS.nx; ny = GS.ny;
        if (GS.h) { z += GS.h; if (m >= M_.WHEAT && m <= M_.HAY) f = F_GROUND | F_WET | F_LEAF; }
        if (GS.water) f = F_GROUND | F_WATER | F_WET;
      }
      col[j] = c[0]; col[j + 1] = c[1]; col[j + 2] = c[2]; col[j + 3] = 255;
      if (nx || ny) putN(G, gi, nx, ny); else { nrm[j] = NMID; nrm[j + 1] = NMID; nrm[j + 2] = NUP; nrm[j + 3] = 255; }
      zz[gi] = z; fl[gi] = f;
    }
  }
}
export const LEDGE = { step: 4, slope: 0.12, rib: 0.4, soft: 0.45, dark: 0.45, shade: 0.64 };   // (dark: a ledge's face on a slope already in shade is no darker than this of the rock's own colour - the two together went to a third, near black, on the high mountains' steepest ground; shade: the darkest a slope turned from the light is shaded - was 0.55: half the scree on the steepest ground came out under 50 of 255)   // (metres of height between a crag's ledges; the slope, m a tile, under which rock lies flat)
// 9. the land's relief (World v3 8.22: shared/world3-relief.js, M.relief - metres per tile, dithered): the ground
// shaded by its slope under a light from the north-west, a touch lighter the higher it stands; per tile from a 4 x 4
// box of heights either side (the box undoes the dithering), bilinear per pixel; the water left as it is
function relief(C, G) {
  if (C.later) return;   // (the chunk bake shades the whole chunk after its statics: shadeRelief)
  reliefOn(C, G, null);
}
// The hillshade over a whole baked chunk (H50): the ground and everything standing on it - the canopy, the orchards'
// rows, the crops, the rocks - so the hills read under the trees (client/art2/game/chunkbake.js calls it after the
// statics, the ground bake told to leave it: opt.reliefLater); `under` (the chunk before its buildings) shaded alike
export function shadeRelief(M, cx, cy, G, under) {
  if (!M.relief) return;
  const X0 = cx * CHUNK, Y0 = cy * CHUNK, WX0 = X0 - PAD, WY0 = Y0 - PAD;
  reliefOn({ M, b: scratch(), WX0, WY0, TX0: Math.floor(WX0 / TILE) - TP, TY0: Math.floor(WY0 / TILE) - TP }, G, under);
}
function reliefOn(C, G, under) {
  const { M, b, TX0, TY0, WY0, WX0 } = C, R = M.relief;
  if (!R) return;
  const zb = (tx, ty) => { let s = 0; for (let dy = -2; dy < 2; dy++) for (let dx = -2; dx < 2; dx++) { const x = tx + dx, y = ty + dy; if (M.inside(x, y)) s += R[M.row(y) + M.col(x)]; } return reliefMetres(s / 16); };
  const sh = b.tsh, zt = b.tzt || (b.tzt = new Float32Array(TN * TN)), gt = b.tgt || (b.tgt = new Float32Array(TN * TN * 2));   // (the heights and slopes the rock's ledges are drawn from)
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    const tx = TX0 + i, ty = TY0 + j, h = zb(tx, ty);
    { zt[j * TN + i] = h; gt[(j * TN + i) * 2] = (zb(tx + 2, ty) - zb(tx - 2, ty)) / 4; gt[(j * TN + i) * 2 + 1] = (zb(tx, ty + 2) - zb(tx, ty - 2)) / 4; }
    const gx = (zb(tx + 3, ty) - zb(tx - 3, ty)) / 6, gy = (zb(tx, ty + 3) - zb(tx, ty - 3)) / 6;
    const k = (0.42 * gx + 0.5 * gy + 0.76) / Math.sqrt(gx * gx + gy * gy + 1) / 0.76;
    sh[j * TN + i] = Math.max(LEDGE.shade, Math.min(1.3, 1 + (k - 1) * 1.4 + (h - 30) * 0.0007));
  }
  const col = G.col, fl = G.flag;
  for (let y = 0; y < CHUNK; y++) {
    const fy = (WY0 + y + PAD) / TILE - 0.5 - TY0, j0 = Math.floor(fy), vy = fy - j0;
    for (let x = 0; x < CHUNK; x++) {
      const gi = y * CHUNK + x;
      if (fl[gi] & F_WATER) continue;
      const fx = (WX0 + x + PAD) / TILE - 0.5 - TX0, i0 = Math.floor(fx), vx = fx - i0, k0 = j0 * TN + i0;
      let k = (sh[k0] * (1 - vx) + sh[k0 + 1] * vx) * (1 - vy) + (sh[k0 + TN] * (1 - vx) + sh[k0 + TN + 1] * vx) * vy;
      const mt = b.mat[(y + PAD) * WN + x + PAD];
      if (mt === M_.CRAG || mt === M_.SCREE || mt === M_.GRANITE) {
        // rock rises in benches (the owner's pick "B", 11-25): at every LEDGE.step metres of the land's height a ledge - its
        // face where the ground falls toward you, a light lip above it; the benches follow the land's own contours. The
        // mountains' open ground (scree) shows them too where it is steep (LEDGE.rib), fainter (LEDGE.soft): a slope reads
        // as a slope, and nothing there looks like a wall you cannot climb
        const bl = (A, o) => (A[k0 * 2 + o] * (1 - vx) + A[(k0 + 1) * 2 + o] * vx) * (1 - vy) + (A[(k0 + TN) * 2 + o] * (1 - vx) + A[(k0 + TN + 1) * 2 + o] * vx) * vy;
        const X = WX0 + x + PAD, Y = WY0 + y + PAD, hgt = (zt[k0] * (1 - vx) + zt[k0 + 1] * vx) * (1 - vy) + (zt[k0 + TN] * (1 - vx) + zt[k0 + TN + 1] * vx) * vy + (vnc(X, Y, 46, 7811) - 0.5) * 2.6 + (vnc(X, Y, 13, 7813) - 0.5) * 0.9;
        const gx = bl(gt, 0), gy = bl(gt, 1), sl = Math.sqrt(gx * gx + gy * gy);
        const rk = mt === M_.CRAG ? 1 : LEDGE.soft;
        if (sl > (rk === 1 ? LEDGE.slope : LEDGE.rib)) { const STEP = LEDGE.step, f = hgt / STEP, fr = f - Math.floor(f), sp = STEP / sl * TILE, px = fr * sp, south = -gy / sl;   // (px: how far up from the ledge's foot, along the slope)
          const face = Math.min(26, sp * 0.4) * Math.max(0.25, south);
          if (px < face) k = Math.max(LEDGE.dark, k * (1 - (1 - (south > 0 ? 0.62 + 0.12 * (px / face) - (hh(X, 0, 7815) > 0.7 ? 0.05 : 0) : 0.86)) * rk)); else if (px < face + 3) k *= 1 + 0.2 * rk; }
      }
      if (k > 0.995 && k < 1.005) continue;
      const j = gi * 4;
      col[j] = Math.min(255, col[j] * k); col[j + 1] = Math.min(255, col[j + 1] * k); col[j + 2] = Math.min(255, col[j + 2] * k * (k < 1 ? 1.04 : 1));
      if (under) { under[j] = Math.min(255, under[j] * k); under[j + 1] = Math.min(255, under[j + 1] * k); under[j + 2] = Math.min(255, under[j + 2] * k * (k < 1 ? 1.04 : 1)); }
    }
  }
}
// shared/world3-relief.js's table rim (tableEdge) and its noise, copied: how far outside a table's rim a tile lies
const rhash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
function rvn(x, y, sc, s) {
  const fx = x / sc, fy = y / sc, ix = Math.floor(fx), iy = Math.floor(fy), u0 = fx - ix, v0 = fy - iy, u = u0 * u0 * (3 - 2 * u0), v = v0 * v0 * (3 - 2 * v0);
  const a = rhash(ix, iy, s), b = rhash(ix + 1, iy, s), c = rhash(ix, iy + 1, s), d = rhash(ix + 1, iy + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
export function tableEdge(t, x, y) {
  const ax = (x - t.x) / t.rx, ay = (y - t.y) / t.ry, a2 = ax * ax, b2 = ay * ay;
  return ((0.45 * Math.sqrt(a2 + b2) + 0.55 * Math.sqrt(Math.sqrt(a2 * a2 + b2 * b2))) * (1 + 0.2 * (rvn(x, y, 21, 7301 + t.s) - 0.5) + 0.12 * (rvn(x, y, 48, 7303 + t.s) - 0.5) + 0.06 * (rvn(x, y, 7, 7302 + t.s) - 0.5)) - 1) * Math.min(t.rx, t.ry);
}
// pool water: a tiled floor seen through clear turquoise water - grout lines, a dark band of waterline tiles round
// the edge, lane lines with T-ends on the floor along the pool (pool.lanes lanes along its long side), the deep end
// (pool.deep) darker; a fine bright ripple lattice over it all
const POOLW = ramp('#62c8dc', 6, 3), POOLD = ramp('#2a88b8', 6, 3), POOLL = ramp('#1e3e8a', 4, 2), POOLE = ramp('#1e5a96', 4, 2), PWP = { c: null, nx: 0, ny: 0, e: 0 };
const BASIN = ramp('#2e5258', 6, 3), BASINE = ramp('#8a8478', 4, 2);   // (a basin's still water over dark stone - a fountain's, a reflecting pool's: p.basin)
// a pool is a rect ({x, y, w, h}) or a ring (a lazy river: {ring: {cx, cy, rx, ry, hw}}, round an ellipse)
const inRing = (g, X, Y, pad = 0) => Math.abs(Math.hypot((X - g.cx) / g.rx, (Y - g.cy) / g.ry) - 1) * Math.min(g.rx, g.ry) < g.hw + pad;
const inPool = (r, X, Y) => (r.ring ? inRing(r.ring, X, Y, 16) : inRect(r, X, Y));
const inPools = (list, X, Y) => list.some((r) => inPool(r, X, Y));
function poolPx(pools, X, Y, d, seed) {
  PWP.e = 0;
  const p = pools.find((r) => inPool(r, X, Y)) || pools[0], deep = p.deep && inRect(p.deep, X, Y);
  if (p.ring) {   // the lazy river: clear water over a tiled channel, no lanes
    const big = vnc(X, Y, 23, seed + 3), fine = vnc(X, Y, 5, seed + 5), w = worley(X * 1.1, Y + big * 4, 9, seed + 9, 0.85), lat = w.d2 - w.d1 < 0.55;
    let t = 0.55 + (big - 0.5) * 0.12 + (lat ? 0.2 : 0);
    if (((X % 8) === 0 || (Y % 8) === 0) && !lat) t -= 0.12;
    PWP.c = d < 2.2 ? sd(POOLE, 0.5 + (fine - 0.5) * 0.3, X, Y, 0.6) : sd(POOLW, t, X, Y, 0.6);
    if (lat && hh(X, Y, seed) > 0.97) PWP.e = 110;
    PWP.nx = (fine - 0.5) * 0.06; PWP.ny = (big - 0.5) * 0.08;
    return PWP;
  }
  const along = p.w >= p.h, u = along ? X - p.x : Y - p.y, v = along ? Y - p.y : X - p.x, L = along ? p.w : p.h, Wd = along ? p.h : p.w;
  const big = vnc(X, Y, 23, seed + 3), fine = vnc(X, Y, 5, seed + 5);
  if (p.basin) {   // still dark water, the sky's light on it in slow swells, a stone lip at the edge
    const sw = Math.sin((X + Y * 0.6) * 0.045 + big * 3);
    PWP.c = d < 1.6 ? sd(BASINE, 0.55 + (fine - 0.5) * 0.3, X, Y, 0.6) : sd(BASIN, 0.42 + (big - 0.5) * 0.14 + (sw > 0.85 ? 0.16 : 0), X, Y, 0.6);
    PWP.nx = (fine - 0.5) * 0.04; PWP.ny = sw * 0.03;
    return PWP;
  }
  let t = (deep ? 0.42 : 0.6) + (big - 0.5) * 0.12 + (fine - 0.5) * 0.06;
  const w = worley(X * 1.1, Y + big * 4, 9, seed + 9, 0.85), lat = w.d2 - w.d1 < 0.55;
  if (lat) t += 0.2;
  let R = deep ? POOLD : POOLW;
  if (((X % 8) === 0 || (Y % 8) === 0) && !lat) t -= 0.12;                          // the grout
  if (d < 2.2) { R = POOLE; t = 0.5 + (fine - 0.5) * 0.3; }                          // the waterline tiles
  else if (!deep && p.lanes > 1) {                                                  // the lane lines on the floor
    const lw = Wd / p.lanes, k = Math.floor(v / lw), cv = (k + 0.5) * lw;
    if (Math.abs(v - cv) < 2.2 && u > 22 && u < L - 22) { R = POOLL; t = 0.55 + (lat ? 0.2 : 0); }
    else if (Math.abs(v - cv) < 7 && ((u > 20 && u < 24.5) || (u > L - 24.5 && u < L - 20))) { R = POOLL; t = 0.55; }
  }
  PWP.c = sd(R, t, X, Y, 0.6);
  if (lat && hh(X, Y, seed) > 0.97) PWP.e = 110;
  PWP.nx = (fine - 0.5) * 0.06; PWP.ny = (big - 0.5) * 0.08;
  return PWP;
}
// hot spring water: milky blue-green over pale mineral rock, a crust of white mineral at the edge, slow swirls of
// lighter water and rising bubbles that glint
// (the owner, 11-14: warmer water - a milky jade going to a sulphur-gold tint over the vents; the rim a pale mineral
// crust, then wet dark stone)
const SPRW = ramp('#62c2a8', 6, 3), SPRV = ramp('#84c8a0', 5, 2), SPRE = ramp('#dcd8c0', 5, 2), SPRR = ramp('#5a5650', 5, 2), SPP = { c: null, nx: 0, ny: 0, e: 0 };
function springPx(X, Y, d, seed) {
  SPP.e = 0;
  const big = vnc(X, Y, 19, seed + 41), fine = vnc(X, Y, 4, seed + 43), sw = vnc(X + big * 12, Y - big * 9, 9, seed + 45);
  let t = 0.5 + (big - 0.5) * 0.22 + (sw > 0.62 ? 0.16 : sw < 0.3 ? -0.08 : 0) + (fine - 0.5) * 0.05 - Math.min(1, d / 30) * 0.12;
  let R = sw > 0.8 && d > 6 ? SPRV : SPRW;                                          // (over a vent: warmer, yellower)
  if (d > 3.4) SPP.e = 20;                                                            // (lit low and warm from within after dark: the onsen's pools)
  if (d < 1.2) { R = SPRR; t = 0.5 + (fine - 0.5) * 0.5; }                           // wet dark stone at the very edge
  else if (d < 3.4) { R = SPRE; t = 0.55 + (fine - 0.5) * 0.4 - (d < 2 ? 0.1 : 0); }   // the mineral crust at the rim
  else if (hh(X >> 1, Y >> 1, seed + 47) > 0.996) { t = 0.9; SPP.e = 60; }         // bubbles
  SPP.c = sd(R, t, X, Y, 0.6);
  SPP.nx = (fine - 0.5) * 0.05; SPP.ny = (big - 0.5) * 0.06;
  return SPP;
}
function interior(kind, x, y, s) {                        // the indoor floors (shop tiles, wooden floors)
  if (kind === 'tileWhite') { const S = 12, lx = x % S, ly = y % S; let t = 0.6 + (hh(Math.floor(x / S), Math.floor(y / S), s + 3) - 0.5) * 0.12; if (lx === 0 || ly === 0) t -= 0.28; else if (lx === 1 || ly === 1) t += 0.08; return sd(TILEW, t, x, y, 0.4); }
  const row = Math.floor(y / 6), off = (row * 37) % 60, lx = (x + off) % 60;
  let t = 0.55 + (hh(Math.floor((x + off) / 60), row, s + 9) - 0.5) * 0.25; if (y % 6 === 0 || lx === 0) t -= 0.25;
  return sd(MAT.woodDock, t, x, y, 0.4);
}
const TILEW = MAT.concrete;

// ---- 6. road markings, wear and street furniture on the ground -------------------------------------------------------
const WHITE = MAT.paintWhite, YELLOW = ramp('#d6c24e', 4, 2, { dark: 0.4 });
function setC(G, gi, c) { const j = gi * 4; G.col[j] = c[0]; G.col[j + 1] = c[1]; G.col[j + 2] = c[2]; }
function darken(G, gi, k) { k = k < 0 ? 0 : k > 1 ? 1 : k; const j = gi * 4; G.col[j] *= k; G.col[j + 1] *= k; G.col[j + 2] *= k * 1.03; }
// Whether a dashed line (on px of paint, off px of gap) is painted s px along a road whose marked stretch - between its
// two junctions' boxes - is t0..t1. A short stretch (under SHORT_DASH): whole dashes only, the row centred in it - a dash
// cut off at each box read as dashes of uneven length (the road review, 12-12, under the East Island Link). A long one
// keeps its dashes where they were laid, by the distance along the road.
const SHORT_DASH = 24 * TILE;
export function dashAt(s, t0, t1, on, off) {
  const per = on + off, span = t1 - t0;
  if (span >= SHORT_DASH) return (((s % per) + per) % per) < on;
  const nd = Math.floor((span + off) / per), u = s - t0 - (span - (nd * per - off)) / 2;
  return u >= 0 && u < nd * per - off && u % per < on;
}
function lineSpec(e) {
  const L = [], hw = e.hw, k = e.kind;
  const add = (o, w, colr, on = 0, off = 0, a = 1) => L.push([o, w / 2, colr, on, off, a]);
  if (k === 'ave' || k === 'blvd') {
    if (e.median > 30) for (const sg of [1, -1]) add(sg * (e.median / 2 + 4), 2, 0, 0, 0, 0.7);   // (a wide planted median: a white edge line along its kerb)
    else { add(4, 2.5, 1); add(-4, 2.5, 1); }
    for (const sg of [1, -1]) { for (let n = 0; n < e.nl - 1; n++) add(sg * (laneOffset(e, n) + laneOffset(e, n + 1)) / 2, 2.5, 0, 22, 26); add(sg * (hw - 9), 2, 0, 0, 0, 0.75); }
  } else if (k === 'front') { add(0, 2.5, 0, 22, 26); for (const sg of [1, -1]) add(sg * (hw - 9), 2, 0, 0, 0, 0.75); }
  else if ((k === 'st' || k === 'drive') && e.park) { if (!e.oneway) add(0, 2.5, 1, 20, 20); for (const sg of [1, -1]) { add(sg * (hw - e.park), 2, 0, 0, 0, 0.7); add(sg * (hw - e.park / 2 - 1), e.park - 4, 0, 3, 147, 0.6); } }   // (a parking lane by each kerb: its line, the bays' ticks)
  else if (k === 'st' || k === 'drive') { add(0, 2.5, 1, 20, 20); for (const sg of [1, -1]) add(sg * (hw - 8), 2, 0, 0, 0, 0.55); }
  else if (k === 'minor') add(0, 2, 0, 14, 20, 0.8);
  else if (k === 'rural') { add(0, 2, 1, 24, 30, 0.85); for (const sg of [1, -1]) add(sg * (hw - 6), 1.6, 0, 0, 0, 0.5); }
  else if (k === 'art') { add(3, 2.5, 1); add(-3, 2.5, 1); for (const sg of [1, -1]) add(sg * (hw - 9), 2, 0, 0, 0, 0.75); }
  else if (k === 'hwy') {
    for (const sg of [1, -1]) {
      add(sg * (e.median / 2 - 2), 2.5, 1);
      for (let n = 0; n + 1 < e.nl; n++) add(sg * (laneOffset(e, n) + laneOffset(e, n + 1)) / 2, 3, 0, 26, 30);
      add(sg * (hw - 9), 2.5, 0, 0, 0, 0.85);
    }
  } else if (k === 'ramp') for (const sg of [1, -1]) add(sg * (hw - 7), 2, 0, 0, 0, 0.8);
  return L;
}
function markings(C, G) {
  const { M, b, seed, WX0, WY0, TX0, TY0, q } = C, A2 = C.ap === 2;
  for (const e of C.E) { if (!e._gb.lines) { const L = lineSpec(e); e._gb.lines = Float32Array.from(L.flat()); } }
  for (let y = 0; y < CHUNK; y++) {
    const py = y + PAD, rpy = (A2 ? y & ~1 : y) + PAD, Y = WY0 + rpy;
    for (let x = 0; x < CHUNK; x++) {
      const px = x + PAD, i = py * WN + px, m = b.mat[i];
      if (m !== M_.ROAD && m !== M_.ROADOLD && m !== M_.DECK && m !== M_.DECKF && m !== M_.GORE && m !== M_.DIRTROAD) continue;
      // (the paint of the art pixel this px is in: read at its top-left px - A2 - for all four of its px)
      const rpx = (A2 ? x & ~1 : x) + PAD, ri = rpy * WN + rpx;
      const X = WX0 + rpx, gi = y * CHUNK + x, k = b.rE[ri], a = b.aux[ri];
      let wear = b.twear[(Math.floor(Y / TILE) - TY0) * TN + Math.floor(X / TILE) - TX0];
      if (a & A_CHEV) { chevron(C, G, gi, X, Y); continue; }
      if (k < 0) continue;
      const e = C.E[k], I = e._gb, s = b.rS[ri], v = b.rV[ri];
      if (e.kind === 'hwy' || e.kind === 'ramp') wear = Math.min(wear, 0.12);
      if (e.kind === 'hwy' && !I.flush && Math.abs(v) < e.median / 2 - 4 && s > I.t0 - 6 && s < I.t1 + 6) {     // the concrete median
        const av = Math.abs(v), edge = av > e.median / 2 - 6;
        setC(G, gi, sd(MEDIAN, edge ? 0.3 : 0.55 + (hh(X >> 2, Y, C.seed) - 0.5) * 0.12, X, Y, 0.3)); G.z[gi] = (m === M_.DECK || m === M_.DECKF ? G.z[gi] : 0) + (edge ? 2 : 4); putN(G, gi, 0, edge ? 0.8 : 0);   // (on a bridge: up on its deck - at 4 it was under it, a swimmer seen through it)
        continue;
      }
      if (e.kind === 'blvd' && Math.abs(v) < Math.max(6, e.median / 2 - 1) && s > I.t0 && s < I.t1) {   // a planted median (as wide as the boulevard's: World v3's Midtown Boulevard, 3 tiles)
        const av = Math.abs(v), mh = Math.max(6, e.median / 2 - 1);
        const kerb = av > mh - 1.5 - (mh > 12 ? 1.5 : 0), tq = Math.floor(X / TILE), tr = Math.floor(Y / TILE);
        const dry = !kerb && C.M.inside(tq, tr) && DRY_D.has(C.M.dist[C.M.idx(tq, tr)]);   // (a desert town's median - Lucky Mesa's Strip: pebbled earth round its palms and agaves, no lawn)
        setC(G, gi, kerb ? sd(MAT.curb, 0.7, X, Y, 0.3) : dry ? GSHADE.dirtPebbly(X, Y, C.seed) : GSHADE.grassPark(X, Y, C.seed)); G.z[gi] = av > mh - 3 ? 3 : 2;
        continue;
      }
      if (m === M_.DIRTROAD) {                                    // wheel ruts and the grassy hump between them
        const av = Math.abs(v);
        if (av > 14 && av < 30) { darken(G, gi, av > 18 && av < 26 ? 0.8 : 0.9); if (hh(X, Y, seed) > 0.97) setC(G, gi, sd(MAT.soil, 0.3, X, Y, 0)); }
        else if (av < 7 && vnc(X, Y, 9, seed + 3) > 0.45 && e.kind === 'dirt') { const c = GSHADE.grassMeadow(X, Y, seed); setC(G, gi, c); }
        continue;
      }
      // the desert's roads (the owner, 10-16: "desert roads look like old desert roads"): sun-cracked, the highway too,
      // and the sand blown in over the asphalt's edges in drifts (the ghost town's street half buried)
      const dst = DISTRICTS[b.td[(Math.floor(Y / TILE) - TY0) * TN + Math.floor(X / TILE) - TX0]];
      if (dst && dst.style === 'desert' && e.kind !== 'ramp' && !e.lvl && m !== M_.DECK && m !== M_.DECKF) {
        if (e.kind === 'hwy') wear = 0.3;
        if (s >= 0 && v < 9e3) { const edge = e.hw - Math.abs(v); if (edge < 18 && vnc(X, Y, 29, seed + 93) * 20 > edge + 3) { setC(G, gi, GSHADE.desertGround(X, Y, seed)); continue; } }
      }
      if (a & (A_FILLET | A_BULB) || s < 0 || v > 9e3) { roadWear(C, G, gi, X, Y, wear, 0, 0, e); continue; }
      roadWear(C, G, gi, X, Y, wear, s, v, e);
      // lane lines (not in the junction boxes, nor on short links between two junctions)
      if (s >= I.t0 && s <= I.t1 && !I.linked && Math.abs(v) < e.hw) {
        const Ls = I.lines;
        for (let n = 0; n < Ls.length; n += 6) {
          const o = Ls[n], h = Ls[n + 1], on = Ls[n + 3], off = Ls[n + 4], al = Ls[n + 5], dv = v - o;
          if (dv > h || dv < -h) continue;
          if (on && !dashAt(s, I.t0, I.t1, on, off)) continue;
          if (e.kind === 'blvd' && o < 6 && o > -6) continue;
          if (hh(X, Y, seed + 41) > 0.97 - wear * 0.3 || (al < 0.8 && Math.abs(dv) > h - 0.5 && hh(X, Y, seed + 45) > al)) continue;   // worn paint
          setC(G, gi, sd(Ls[n + 2] ? YELLOW : WHITE, 0.55 + (hh(X, Y, seed + 43) - 0.5) * 0.3, X, Y, 0));
        }
      }
      // tyre tracks: two darker bands per lane, polished by traffic
      if (s >= I.t0 && s <= I.t1 && e.kind !== 'alley') {
        const lw = e.oneway ? e.w / e.nl : (e.w / 2 - e.median / 2) / e.nl, av = Math.abs(v) - (e.oneway ? -e.w / 2 : e.median / 2), lo = ((av % lw) + lw) % lw;
        if (Math.abs(lo - lw * 0.3) < 5 || Math.abs(lo - lw * 0.7) < 5) darken(G, gi, 0.94);
        else if (Math.abs(lo - lw * 0.5) < 3 && vnc(X, Y, 7, seed + 51) > 0.7) darken(G, gi, 0.82);   // oil drips mid-lane
      }
      if (e.kind === 'alley') { const av = Math.abs(v); if (av < 2) darken(G, gi, 0.75); else if (av > e.hw - 7) darken(G, gi, 0.82 + (e.hw - av) * 0.02); }
    }
  }
  stopLines(C, G);
  rampFeet(C, G);
  crossings(C, G);
  parking(C, G); venues(C, G); runways(C, G); loadBays(C, G);       // (at every quality: they matter for play)
  if (q >= 1) { arrows(C, G); covers(C, G); }
  if (C.hasRail) railTrack(C, G);
  if (C.hasPlat) platforms(C, G);
}
// broken asphalt by wealth: alligator cracking, patches of newer asphalt, potholes, fine cracks
function roadWear(C, G, gi, X, Y, wear, s, v, e) {
  const sd0 = C.seed;
  if (e && e._gb.city && s > 0) {                                  // grime collects in the gutter along the kerb
    const av = Math.abs(v);
    if (av > e.hw - 7 && av <= e.hw + 1) darken(G, gi, 0.86 + (e.hw - av) * 0.015 + (hh(X, Y, sd0 + 77) - 0.5) * 0.05);
  }
  if (wear < 0.12) return;
  if (wear >= 0.2) {                                               // long hairline cracks
    const w = worley(X * 0.7 + 0.5, Y * 0.7 + 0.5, 29, sd0 + 79, 0.95);
    if (w.d2 - w.d1 < 0.42 && vnc(X, Y, 61, sd0 + 81) > 0.82 - wear * 0.35) { darken(G, gi, 0.72); return; }
  }
  if (vnc(X, Y, 53, sd0 + 61) > 1.1 - wear * 0.45) {
    const w = worley(X + 0.5, Y + 0.5, 7, sd0 + 63, 0.9);
    if (w.d2 - w.d1 < 0.7) { darken(G, gi, 0.6); return; }
  }
  if (e && s > 0 && e.kind !== 'hwy' && e.kind !== 'ramp') {      // patches of newer asphalt, cut square along the lane
    const seg = Math.floor(s / 70), lane = Math.floor((v + 400) / 40), ph = hh(seg + e.id * 977, lane, sd0 + 65);
    if (ph < wear * 0.16) {
      const ls = s - seg * 70, lv = v + 400 - lane * 40, a0 = 6 + hh(seg, lane, sd0 + 66) * 14, a1 = 50 + hh(seg, lane, sd0 + 67) * 18, w0 = 2 + hh(seg, lane, sd0 + 68) * 8, w1 = 30 + hh(seg, lane, sd0 + 69) * 9;
      if (ls > a0 && ls < a1 && lv > w0 && lv < w1) { const rim = ls < a0 + 1.2 || ls > a1 - 1.2 || lv < w0 + 1.2 || lv > w1 - 1.2; darken(G, gi, rim ? 0.7 : 0.88); return; }
    }
  }
  if (wear > 0.5 && e && s > 0 && Math.abs(v) > e.hw - 26 && vnc(X, Y, 19, sd0 + 71) > 1.2 - wear * 0.45) {   // a puddle in the gutter
    setC(G, gi, sd(PUDDLE, 0.3 + (vnc(X, Y, 5, sd0 + 73) - 0.5) * 0.4, X, Y, 0.4)); G.flag[gi] = F_GROUND | F_WATER | F_WET; return;
  }
  if (wear > 0.6) {                                               // potholes
    const w = worley(X + 0.5, Y + 0.5, 61, sd0 + 67, 0.9);
    const r = 4 + w.h * 7;
    if (w.h > 1.35 - wear * 0.45 && w.d1 < r) { const t = w.d1 / r; if (t > 0.75) darken(G, gi, 0.8); else { setC(G, gi, sd(POTHOLE, 0.25 + (w.dy > 0 ? 0.35 : 0) - t * 0.2, X, Y, 0.4)); G.flag[gi] |= F_WATER; } }
  }
}
const POTHOLE = MAT.asphalt, MEDIAN = MAT.stone, PUDDLE = ramp('#3a4a5c', 5, 2, { dark: 0.5, light: 0.45 });
function chevron(C, G, gi, X, Y) {
  // diagonal white bars within the gore
  if (((X + Y) % 22 + 22) % 22 < 4 && hh(X, Y, C.seed) > 0.08) setC(G, gi, sd(WHITE, 0.6, X, Y, 0));
}
// visit the chunk pixels inside a rotated rectangle: centre (x, y), unit direction (ux, uy) of its u axis, half
// extents hu (along u) and hv (across, v positive to the right of u); fn(gi, u, v, gx, gy, i) (i: window index)
// (ap 2: u, v at the centre of each px's art pixel and gx, gy its top-left - one decision per art pixel)
function rect(C, x, y, ux, uy, hu, hv, fn) {
  const ex = Math.abs(ux) * hu + Math.abs(uy) * hv, ey = Math.abs(uy) * hu + Math.abs(ux) * hv, A2 = C.ap === 2;
  let x0 = Math.max(0, Math.floor(x - ex - C.X0)), x1 = Math.min(CHUNK - 1, Math.ceil(x + ex - C.X0));
  let y0 = Math.max(0, Math.floor(y - ey - C.Y0)), y1 = Math.min(CHUNK - 1, Math.ceil(y + ey - C.Y0));
  if (A2) { x0 &= ~1; y0 &= ~1; x1 = Math.min(CHUNK - 1, x1 | 1); y1 = Math.min(CHUNK - 1, y1 | 1); }
  for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
    const qx = A2 ? gx & ~1 : gx, qy = A2 ? gy & ~1 : gy, h = A2 ? 1 : 0.5;
    const dx = qx + C.X0 + h - x, dy = qy + C.Y0 + h - y, u = dx * ux + dy * uy, v = dy * ux - dx * uy;
    if (u < -hu || u > hu || v < -hv || v > hv) continue;
    fn(gy * CHUNK + gx, u, v, qx, qy, (gy + PAD) * WN + gx + PAD);
  }
}
function plot(C, G, X, Y, fn) {
  let x = Math.floor(X - C.X0), y = Math.floor(Y - C.Y0);
  if (C.ap === 2) {   // (the whole art pixel)
    x &= ~1; y &= ~1;
    for (let k = 0; k < 4; k++) { const xx = x + (k & 1), yy = y + (k >> 1); if (xx >= 0 && yy >= 0 && xx < CHUNK && yy < CHUNK) fn(yy * CHUNK + xx, x, y); }
    return;
  }
  if (x >= 0 && y >= 0 && x < CHUNK && y < CHUNK) fn(y * CHUNK + x, x, y);
}
// stop lines on the approaches to signalled junctions (across the lanes arriving at the junction)
function stopLines(C, G) {
  const { M, b } = C;
  for (const e of C.E) {
    if (e.lvl !== 0 || e.kind === 'alley' || e.kind === 'minor' || e.kind === 'dirt' || e.kind === 'hwy') continue;
    for (const end of [e.a, e.b]) {
      const n = M.nodes[end];
      if (!n || n.lvl !== 0 || !n.light || n.edges.length < 3) continue;
      const t = n.trim[e.id] || 0, atA = end === e.a;
      if (t < 8 || (e.oneway && atA) || e._gb.linked) continue;
      const s = atA ? t + 48 : e._gb.L - t - 48;
      if (s < 0 || s > e._gb.L) continue;
      const p = pointOn(e.pts, s);
      const v0 = e.oneway || atA ? -e.hw + 6 : 2, v1 = e.oneway || !atA ? e.hw - 6 : -2, vc = (v0 + v1) / 2;
      rect(C, p.x - p.ty * vc, p.y + p.tx * vc, p.tx, p.ty, 2.5, (v1 - v0) / 2, (gi, u, v, gx, gy, i) => { if (roadLike(b.mat[i])) setC(G, gi, sd(WHITE, 0.62, gx, gy, 0)); });
    }
  }
}
// an exit ramp's foot: a stop line across it where it reaches its junction on the ground (the road review of 12-12:
// the ramps ran into their junctions with nothing across them). One-way, a to b: the foot is its b end.
function rampFeet(C, G) {
  const { M, b } = C;
  for (const e of C.E) {
    if (e.kind !== 'ramp' || !e.oneway || e.zb) continue;
    const n = M.nodes[e.b];
    if (!n || n.lvl !== 0 || n.merge || n.edges.length < 3) continue;
    const t = n.trim[e.id] || 0, s = e._gb.L - t + 3;   // (just inside the junction's box: the ground there whatever height the ramp's own foot is drawn at)
    if (t < 8 || s < 0) continue;
    const p = pointOn(e.pts, s);
    rect(C, p.x, p.y, p.tx, p.ty, 2.5, e.hw - 9, (gi, u, v, gx, gy, i) => { if (roadLike(b.mat[i])) setC(G, gi, sd(WHITE, 0.62, gx, gy, 0)); });
  }
}
// zebra crossings (or herringbone brick crosswalks with white edges in rich districts)
function crossings(C, G) {
  const { M, b, seed } = C;
  const xs = zebraCrossings(M);
  for (const xc of xs.values()) {
    if (Math.abs(xc.x - C.X0 - CHUNK / 2) > CHUNK / 2 + xc.hw + 40 || Math.abs(xc.y - C.Y0 - CHUNK / 2) > CHUNK / 2 + xc.hw + 40) continue;
    const HL = 24, HW = xc.hw + 3, ti = M.idx(Math.floor(xc.x / TILE), Math.floor(xc.y / TILE)), lux = (DISTRICTS[M.dist[ti]] || DISTRICTS[1]).tier === 'lux';
    rect(C, xc.x, xc.y, Math.cos(xc.a), Math.sin(xc.a), HL, HW, (gi, u, w, gx, gy, i) => {
      const m = b.mat[i];
      if (m !== M_.ROAD && m !== M_.ROADOLD) return;
      const X = gx + C.X0, Y = gy + C.Y0;
      if (Math.abs(w) < xc.ref) { setC(G, gi, GSHADE.slabConcrete(X, Y, seed)); G.z[gi] = 2; return; }   // (across a planted median: a paved refuge)
      if (lux) { if (Math.abs(Math.abs(u) - HL + 1.5) < 1.5) setC(G, gi, sd(WHITE, 0.6, X, Y, 0)); else setC(G, gi, GSHADE.brickHerring(X, Y, seed)); return; }
      const st = ((w + HW) % 14 + 14) % 14;
      if (st < 8 && hh(X, Y, seed + 5) > 0.05 && (vnc(X, Y, 9, seed + 7) > 0.08 || hh(X, Y, seed + 9) > 0.5)) setC(G, gi, sd(WHITE, 0.6 + (st < 1 ? 0.12 : st > 6 ? -0.1 : 0), X, Y, 0));
    });
  }
}
// direction arrows on one-way frontage roads
function arrows(C, G) {
  const { b } = C;
  for (const e of C.E) {
    if (!(e.kind === 'front' && e.oneway)) continue;
    const I = e._gb;
    for (let s = I.t0 + 140; s < I.t1 - 60; s += 420) {
      const p = pointOn(e.pts, s);
      for (let ln = 0; ln < e.nl; ln++) {
        const o = laneOffset(e, ln);
        rect(C, p.x - p.ty * o, p.y + p.tx * o, p.tx, p.ty, 18, 10, (gi, u, w, gx, gy, i) => {
          if ((u < 4 && Math.abs(w) < 3) || (u >= 4 && Math.abs(w) < (18 - u) * 0.72)) if (roadLike(b.mat[i])) setC(G, gi, sd(WHITE, 0.6, gx, gy, 0));
        });
      }
    }
  }
}
// manholes on the town's streets (covers.js: the same list the steam rises from), drains at the kerb near each end of a
// block
function covers(C, G) {
  const { M, b, seed } = C;
  for (const e of C.E) {
    if (e.lvl !== 0 || e.kind === 'dirt' || e.kind === 'rural' || e.kind === 'hwy') continue;
    const I = e._gb;
    for (const cv of edgeCovers(M, e, seed)) {
      rect(C, cv.x, cv.y, 1, 0, 7, 7, (gi, x, y, gx, gy, i) => {
        const d = Math.hypot(x, y);
        if (d > 6.8 || !roadLike(b.mat[i])) return;
        let t = d > 5.6 ? 0.08 : ((Math.round(x) + Math.round(y)) & 3) === 0 ? 0.55 : 0.32;
        if (d > 4.4 && d <= 5.6) t = 0.62;
        setC(G, gi, sd(MAT.metalDark, t + (x + y < 0 ? 0.08 : 0), gx, gy, 0.3));
      });
    }
    if (!I.city) continue;
    for (const s of [I.t0 + 62, I.t1 - 62]) for (const sg of [1, -1]) {
      if (s < 0 || s > I.L) continue;
      const p = pointOn(e.pts, s), o = sg * (e.hw - 5);
      rect(C, p.x - p.ty * o, p.y + p.tx * o, p.tx, p.ty, 7, 2.5, (gi, u, w, gx, gy, i) => {
        if (!roadLike(b.mat[i])) return;
        setC(G, gi, Math.abs(w) > 1.8 || Math.abs(u) > 6 ? MAT.metalDark[3] : (Math.floor(u + 7) & 1) ? MAT.metalDark[0] : MAT.metalDark[2]);
      });
    }
  }
  // the alleys' iron grates over the sewers (the plan's covers marked g - shared/world3-sewers.js alleyGrates, 12-18):
  // a frame, its bars across, the dark between them
  const R = M.sewers && M.sewers.routes;
  if (R) for (const r of R) for (const g of r.manholes) if (g.g) rect(C, g.x, g.y, 1, 0, 9, 6, (gi, u, w, gx, gy) => {
    const frame = Math.abs(u) > 7 || Math.abs(w) > 4;
    setC(G, gi, frame ? sd(MAT.metalDark, 0.72, gx, gy, 0.2) : (Math.floor((u + 9) / 2) & 1) ? sd(MAT.metalDark, 0.5, gx, gy, 0.2) : MAT.metalDark[0]);   // (the rim light, the bars, the dark below)
  });
}
function propsNear(C, pad) {
  if (C._props && C._props.pad >= pad) return C._props.list;
  const X0 = C.X0 - pad, Y0 = C.Y0 - pad, X1 = C.X0 + CHUNK + pad, Y1 = C.Y0 + CHUNK + pad;
  const list = (C.M.props || []).filter((p) => p.x >= X0 && p.x < X1 && p.y >= Y0 && p.y < Y1);
  C._props = { pad, list };
  return list;
}
// parking stalls: white lines either side of each spot, an oil stain where the engine sits
function parking(C, G) {
  const { M, b, seed } = C;
  for (const sp of M.parking || []) {
    if (!sp || sp.bare || sp.x < C.X0 - 80 || sp.x > C.X0 + CHUNK + 80 || sp.y < C.Y0 - 80 || sp.y > C.Y0 + CHUNK + 80) continue;   // (bare: no bay painted - a salvage yard's cars)
    const HL = 52, HW = 31;
    rect(C, sp.x, sp.y, Math.cos(sp.a), Math.sin(sp.a), HL, HW, (gi, u, w, gx, gy, i) => {
      if (!roadLike(b.mat[i])) return;
      const X = gx + C.X0, Y = gy + C.Y0;
      if (Math.abs(Math.abs(w) - HW + 1) < 1.1 && u > -HL + 6) { if (hh(X, Y, seed + 3) > 0.1) setC(G, gi, sd(WHITE, 0.58, X, Y, 0)); }
      else if (Math.hypot(u - 22, w * 1.4) < 12 && vnc(X, Y, 4, seed + 71) > 0.45) darken(G, gi, 0.82);
    });
  }
}
// The forklift yards' loading bays (shared/loadbays.js m.loadBays): each slot's white lines and its number, a yellow
// line along the open front, hazard stripes (yellow and black) along the back and the ends, LOADING BAY across the
// apron in front; at the pallets' row a yellow corner mark at each pallet's place. Painted in the bay's own frame: u
// along its slots, v the way the forks go in (its back at +d / 2), the words read from the apron.
const BAYY = ramp('#e8c22a', 4, 2, { dark: 0.4 }), BAYK = ramp('#24221e', 4, 2);
function loadBays(C, G) {
  const { M, seed } = C;
  for (const lb of M.loadBays || []) {
    const B = lb.bay, P = lb.pick;
    if (Math.abs(B.x - C.X0 - CHUNK / 2) < CHUNK / 2 + 200 && Math.abs(B.y - C.Y0 - CHUNK / 2) < CHUNK / 2 + 200) paintBay(C, G, B, seed);
    if (Math.abs(P.x - C.X0 - CHUNK / 2) < CHUNK / 2 + 200 && Math.abs(P.y - C.Y0 - CHUNK / 2) < CHUNK / 2 + 200) paintPick(C, G, P, seed);
  }
}
const wet = (C, X, Y) => { const t = C.M.tileAt(Math.floor(X / TILE), Math.floor(Y / TILE)); return t === T.WATER || t === T.DEEP; };
function paintBay(C, G, B, seed) {
  const hw = B.w / 2, hd = B.d / 2, ends = hw + 10, sw = B.w / (B.slots ? B.slots.length : 3);
  // (the rect's u along fx, fy - the way in - and v across: rect() takes its u axis as (ux, uy))
  rect(C, B.x, B.y, B.fx, B.fy, hd + 4, ends, (gi, a, b, gx, gy) => {
    const X = gx + C.X0, Y = gy + C.Y0;
    if (wet(C, X, Y)) return;
    const v = a, u = b;   // (v: the way in; u: along the slots - rect's v is to the right of the way in, the reader's right)
    const worn = hh(X, Y, seed + 61) < 0.06;
    if (v > hd - 8 || Math.abs(u) > hw) { if (!worn) setC(G, gi, ((Math.floor((u + v) / 6) & 1) ? sd(BAYK, 0.45, X, Y, 0) : sd(BAYY, 0.6, X, Y, 0))); return; }   // (hazard stripes: the back and the ends)
    if (v < -hd + 3) { if (!worn) setC(G, gi, sd(BAYY, 0.6, X, Y, 0)); return; }   // (the open front's yellow line)
    const k = (u + hw) / sw, du = Math.abs(k - Math.round(k)) * sw;
    if (du < 1.6 && Math.round(k) > 0 && Math.round(k) < B.slots.length) { if (!worn) setC(G, gi, sd(WHITE, 0.62, X, Y, 0)); return; }   // (the slots' white lines)
  });
  // the slots' numbers on the apron in front of each, LOADING BAY across the apron beyond - upright as the camera sees
  // them (along +x, or reading up the screen for a bay whose slots run north-south)
  const R = B.ay ? [0, -1] : [1, 0], U = [R[1], -R[0]];   // (the words' run, and their up)
  const word = (text, s, cu, cv, col) => {   // (centred on the bay's u = cu along its slots, v = cv the way in)
    const tw = text.length * 4 * s - s, th = 5 * s;
    const cx = B.x + B.ax * cu + B.fx * cv, cy = B.y + B.ay * cu + B.fy * cv;   // (the words' middle)
    drawText((px, py) => {
      const tr = px - tw / 2, tu = th / 2 - py;
      const X = cx + R[0] * tr + U[0] * tu, Y = cy + R[1] * tr + U[1] * tu;
      if (!wet(C, X, Y) && hh(Math.floor(X), Math.floor(Y), seed + 63) > 0.05) plot(C, G, X, Y, (gi, x, y) => setC(G, gi, sd(col, 0.62, x, y, 0)));
    }, text, 0, 0, { sx: s, sy: s, gap: 1 });
  };
  const along = (q) => (q.x - B.x) * B.ax + (q.y - B.y) * B.ay;
  const R0 = R.slice(); R[0] = 1; R[1] = 0; U[0] = 0; U[1] = -1;   // (a slot's number: upright whichever way the bay faces)
  B.slots.forEach((q, i) => word(String(i + 1), 4, along(q), -hd - 14, WHITE));   // (numbered as the server numbers them: the slots' order)
  R[0] = R0[0]; R[1] = R0[1]; U[0] = R[1]; U[1] = -R[0];
  // (LOADING BAY: across the apron for a bay facing north or south; for one facing east or west the apron's too shallow
  // for it across - it runs along the bay's front instead, reading up the screen)
  word('LOADING BAY', 3, 0, -hd - 40, BAYY);
}
function paintPick(C, G, P, seed) {
  for (const q of P.pallets) {
    rect(C, q.x, q.y, P.fx, P.fy, 25, 25, (gi, a, b, gx, gy) => {
      const X = gx + C.X0, Y = gy + C.Y0, A = Math.abs(a), Bb = Math.abs(b);
      if (wet(C, X, Y) || hh(X, Y, seed + 67) < 0.06) return;
      if ((A > 22 && Bb > 12) || (Bb > 22 && A > 12)) setC(G, gi, sd(BAYY, 0.6, X, Y, 0));   // (an L at each corner)
    });
  }
}
// sports courts and pitches laid on the ground; car soccer's arenas (shared/carsoccer.js): turf, banks, goals, lines
const TURF = ramp('#3f8f3c', 5, 2), BANKC = ramp('#a8a49a', 5, 2), BOXC = [ramp('#c8641e', 5, 2), ramp('#2a64c8', 5, 2)];
function venues(C, G) {
  const { M, b } = C, ar = M.arenas || [];
  for (const a of ar) rect(C, (a.gx0 + a.gx1) / 2, (a.iy0 + a.iy1) / 2, 1, 0, (a.gx1 - a.gx0) / 2, (a.iy1 - a.iy0) / 2, (gi, u, w, gx, gy) => {
    const X = gx + C.X0, Y = gy + C.Y0, mouth = Y > a.my0 && Y < a.my1;
    if (X < a.ix0 || X > a.ix1) { if (mouth) setC(G, gi, sd(BOXC[X > a.cx ? 1 : 0], 0.5 + (((X >> 3) + (Y >> 3)) & 1 ? 0.12 : 0), X, Y, 0)); return; }
    const dx = mouth ? 0 : Math.max(a.fx0 - X, X - a.fx1, 0), dy = Math.max(a.fy0 - Y, Y - a.fy1, 0), up = Math.min(1, Math.hypot(dx, dy) / (a.fx0 - a.ix0));
    setC(G, gi, up ? sd(BANKC, 0.8 - up * 0.5 + ((Y + X * 0.3) % 48 < 3 ? -0.15 : 0), X, Y, 0) : sd(TURF, ((X - a.fx0) % 128 < 64 ? 0.58 : 0.42) + (hh(X >> 2, Y >> 2, 7) - 0.5) * 0.12, X, Y));
  });
  for (const v of [...(M.venues || []), ...ar.map((a) => ({ kind: 'soccer', rect: { x: a.fx0, y: a.fy0, w: a.fx1 - a.fx0, h: a.fy1 - a.fy0 } }))]) {
    const r = v.rect;
    if (r.x > C.X0 + CHUNK || r.x + r.w < C.X0 || r.y > C.Y0 + CHUNK || r.y + r.h < C.Y0) continue;
    const pitch = v.kind === 'soccer', lc = pitch ? WHITE : MAT.woodDark;
    const line = (X, Y) => plot(C, G, X, Y, (gi, x, y) => setC(G, gi, sd(lc, pitch ? 0.68 : 0.5, x, y, 0)));
    for (let X = r.x; X <= r.x + r.w; X += 0.5) for (const Y of [r.y, r.y + 1, r.y + r.h - 1, r.y + r.h]) line(X, Y);
    for (let Y = r.y; Y <= r.y + r.h; Y += 0.5) for (const X of [r.x, r.x + 1, r.x + r.w - 1, r.x + r.w]) line(X, Y);
    if (pitch) {
      for (let Y = r.y; Y <= r.y + r.h; Y += 0.5) line(r.x + r.w / 2, Y);
      for (let a = 0; a < 6.283; a += 0.01) line(r.x + r.w / 2 + Math.cos(a) * r.h * 0.18, r.y + r.h / 2 + Math.sin(a) * r.h * 0.18);
      const bw = Math.min(r.w * 0.12, 90), bh = r.h * 0.5;
      for (const sx of [0, 1]) { const x0 = sx ? r.x + r.w - bw : r.x; for (let X = x0; X <= x0 + bw; X += 0.5) { line(X, r.y + (r.h - bh) / 2); line(X, r.y + (r.h + bh) / 2); } for (let Y = r.y + (r.h - bh) / 2; Y <= r.y + (r.h + bh) / 2; Y += 0.5) line(sx ? x0 : x0 + bw, Y); }
    } else for (let Y = r.y; Y <= r.y + r.h; Y += 0.5) line(v.netX ?? r.x + r.w / 2, Y);
  }
}
// airport runways: edge lines, a dashed centre line, threshold bars; taxiways get a yellow centre line
function runways(C, G) {
  const { M } = C;
  for (const ap of M.airports || []) {
    const r = ap.runway, tx = ap.taxi;
    if (r && !(r.x > C.X0 + CHUNK || r.x + r.w < C.X0 || r.y > C.Y0 + CHUNK || r.y + r.h < C.Y0)) {
      const vert = r.h > r.w, len = vert ? r.h : r.w, wid = vert ? r.w : r.h;
      for (let a = 0; a < len; a += 1) for (let w = 0; w < wid; w += 1) {
        const X = vert ? r.x + w : r.x + a, Y = vert ? r.y + a : r.y + w;
        const edge = w > 10 && w < 14 || (w > wid - 14 && w < wid - 10), centre = Math.abs(w - wid / 2) < 2 && (a % 90) < 50 && a > 200 && a < len - 200;
        const thr = (a < 120 || a > len - 120) && (a % 120 > 30 && a % 120 < 110) && ((w - 30) % 26 + 26) % 26 < 14 && w > 30 && w < wid - 30;
        if (edge || centre || thr) plot(C, G, X, Y, (gi, x, y) => setC(G, gi, sd(WHITE, 0.62, x, y, 0)));
        else if (hh(X >> 2, Y >> 2, 5) > 0.97 && ((a % 300) < 30)) plot(C, G, X, Y, (gi) => darken(G, gi, 0.85));    // tyre marks
      }
    }
    // a handcrafted airport's runway numbers (a north-south runway: 36 at its south end, read coming in from the south;
    // 18 at the north end, upside down to the camera) and its stands' lead-in lines, stop bars and names (ap.stands)
    if (ap.hand && r && r.h > r.w && !(r.x > C.X0 + CHUNK || r.x + r.w < C.X0 || r.y > C.Y0 + CHUNK || r.y + r.h < C.Y0)) {
      const paint = (X, Y) => plot(C, G, X, Y, (gi, x, y) => { if (hh(X, Y, 23) > 0.06) setC(G, gi, sd(WHITE, 0.62, x, y, 0)); });
      const cx = r.x + r.w / 2, TW = 2 * 64 - 16;
      drawText((px, py) => paint(px, py), '36', cx - TW / 2, r.y + r.h - 290, { sx: 16, sy: 24, gap: 1 });
      const ny = r.y + 170, ncy = ny + 60;
      drawText((px, py) => paint(2 * cx - px, 2 * ncy - py), '18', cx - TW / 2, ny, { sx: 16, sy: 24, gap: 1 });
    }
    const yel = (X, Y) => plot(C, G, X, Y, (gi, x, y) => setC(G, gi, sd(YELLOW, 0.6, x, y, 0)));
    for (const [x0, y0, x1] of ap.lanes || []) if (!(y0 < C.Y0 - 4 || y0 > C.Y0 + CHUNK + 4 || x1 < C.X0 || x0 > C.X0 + CHUNK)) for (let X = Math.max(x0, C.X0 - 2); X <= Math.min(x1, C.X0 + CHUNK + 2); X++) for (let w = -1; w <= 1; w++) yel(X, y0 + w);   // (the apron's taxi lane)
    for (const st of ap.stands || []) {
      const t0 = st.to !== undefined ? -Math.abs(st.to - st.y) : -14 * TILE;   // (the lead-in line from the taxi lane)
      if (st.x < C.X0 - 600 || st.x > C.X0 + CHUNK + 600 || Math.max(st.y, st.y + t0) < C.Y0 - 600 || Math.min(st.y, st.y + t0) > C.Y0 + CHUNK + 600) continue;
      const dy = st.a > 0 ? 1 : -1;
      for (let t = t0; t <= 4.4 * TILE; t++) for (let w = -1; w <= 1; w++) yel(st.x + w, st.y + dy * t);
      for (let X = st.x - 40; X <= st.x + 40; X++) for (let k = 0; k < 4; k++) yel(X, st.y + dy * (4.4 * TILE + k));
      if (st.n) drawText((px, py) => yel(px, py), st.n, st.x + 24, st.y + dy * 2.4 * TILE - 20, { sx: 6, sy: 8, gap: 1 });
    }
    if (tx && !(tx.x > C.X0 + CHUNK || tx.x + tx.w < C.X0 || tx.y > C.Y0 + CHUNK || tx.y + tx.h < C.Y0)) {
      const vert = tx.h > tx.w;
      for (let a = 0; a < (vert ? tx.h : tx.w); a++) for (let w = -1; w <= 1; w++) plot(C, G, vert ? tx.x + tx.w / 2 + w : tx.x + a, vert ? tx.y + a : tx.y + tx.h / 2 + w, (gi, x, y) => setC(G, gi, sd(YELLOW, 0.6, x, y, 0)));
    }
  }
}
// the railway: sleepers on ballast, two rails; level-crossing panels with the rails let in; trestle decks over water
const SLEEPER = MAT.woodDark;
function railTrack(C, G) {
  const { b, seed } = C;
  for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
    const i = (y + PAD) * WN + x + PAD;
    if (!(b.aux[i] & A_RAIL)) {   // a rail bridge's pier: its rounded nose out in the water past the girders, every PIER.gap px
      const v = b.lV[i], o = Math.abs(v) - RAIL_HB, pm = ((b.lS[i] % PIER.gap) + PIER.gap) % PIER.gap, e = Math.abs(pm - PIER.len / 2) / (PIER.len / 2);
      if (o > 0 && o <= PIER.out * Math.sqrt(Math.max(0, 1 - e * e)) && isWater(b.mat[i]) && pm < PIER.len) {
        const gi = y * CHUNK + x, X = x + C.X0, Y = y + C.Y0;
        setC(G, gi, sd(MAT.concrete, (v < 0 ? 0.55 : 0.32) - o * 0.03 + (pm < 2 ? 0.12 : pm > PIER.len - 3 ? -0.12 : 0), X, Y, 0.3)); putN(G, gi, 0, 1); G.z[gi] = PIER.z; G.flag[gi] = F_GROUND | F_WET;
      }
      continue;
    }
    const gi = y * CHUNK + x, s = b.lS[i], v = b.lV[i], av = Math.abs(v), X = x + C.X0, Y = y + C.Y0, m = b.mat[i];
    const xing = b.aux[i] & A_XING, deck = m === M_.RAILDECK;
    if (xing) {                                                  // a rubber-and-concrete crossing panel
      if (av < 23) { const lx = ((s % 24) + 24) % 24; setC(G, gi, sd(PANEL, lx < 1 ? 0.1 : 0.45 + (hh(X, Y, seed) - 0.5) * 0.2, X, Y, 0.4)); }
    } else if (deck) {   // a through plate-girder bridge (the owner, 11-17: "doesn't read as a bridge"): ties on two stringers
      // over the water, a grated walk either side, the riveted girders standing up along its edges
      if (av > RAIL_HB) continue;
      const lx = ((s % 18) + 18) % 18;
      if (av > 23) {   // the girder: its flange (a rivet every 6 px), its web stepping down outward, a stiffener every 24 px
        const fl = av < 25.5, st = ((s % 24) + 24) % 24 < 3;
        setC(G, gi, fl ? sd(MAT.metal, ((s % 6) + 6) % 6 < 1 ? 0.8 : 0.5, X, Y, 0.3) : sd(MAT.paintGreen, av > 29 ? 0.04 : (st ? 0.4 : 0.22) - (av - 25.5) * 0.03, X, Y, 0.3));
        G.z[gi] = C.deckZ + (fl ? 10 : Math.max(2, 10 - (av - 25.5) * 2)); continue;
      }
      if (av > 18) { setC(G, gi, sd(MAT.metalDark, av < 19 || ((s % 4) + 4) % 4 < 1 ? 0.18 : 0.42, X, Y, 0.3)); G.z[gi] = C.deckZ + 1; }   // the walk's grating
      else if (lx < 11) setC(G, gi, sd(SLEEPER, 0.5 + (hh(Math.floor(s / 18), 1, seed) - 0.5) * 0.3 + (lx === 0 ? 0.15 : 0) - (av > 16 ? 0.12 : 0), X, Y, 0.4));   // a tie
      else if (Math.abs(av - 12) < 3.5) setC(G, gi, sd(MAT.metalDark, 0.28, X, Y, 0.3));   // a stringer under the rail
      else { setC(G, gi, sd(MAT.waterDeep, 0.1, X, Y, 0.3)); G.z[gi] = 0; }   // the water far below, between the ties
    } else if (av < 22) {                                        // sleepers
      const lx = ((s % 18) + 18) % 18;
      if (lx < 10 && av < 21) { setC(G, gi, sd(SLEEPER, 0.42 + (lx === 0 ? 0.18 : 0) + (hh(Math.floor(s / 18), 3, seed) - 0.5) * 0.25 - (av > 19 ? 0.1 : 0), X, Y, 0.4)); G.z[gi] = 2; }
    } else if (av > 26) darken(G, gi, 0.88);                     // the ballast shoulder falls away
    // the rails (both cases): 2 px of steel with a bright running surface, a dark base
    const ra = Math.abs(av - 12);
    if (ra < 1.6) { setC(G, gi, ra < 0.6 ? MAT.chrome[4] : v > 0 === av > 12 ? MAT.metal[3] : MAT.metalDark[1]); G.z[gi] = (deck ? C.deckZ : 0) + 3; G.flag[gi] = F_GROUND | F_WET; }
    else if (ra < 2.6 && !xing) setC(G, gi, MAT.metalDark[0]);
    railSecond(C, G, i, gi, X, Y, av, ra, xing, deck);
  }
}
// (H33) Where a second track runs through the pixel (World v3's loops at a turnout or a diamond): its sleepers where this
// track has none, its rails over everything - so a switch shows its points and its frog, and a diamond its crossing.
function railSecond(C, G, i, gi, X, Y, av, ra, xing, deck) {
  const b = C.b, v2 = b.lV2[i], av2 = Math.abs(v2);
  if (av2 > RAIL_HB) return;
  if (!xing && !deck && av >= 21 && av2 < 21) { const lx = ((b.lS2[i] % 18) + 18) % 18; if (lx < 10) { setC(G, gi, sd(SLEEPER, 0.42 + (lx === 0 ? 0.18 : 0), X, Y, 0.4)); G.z[gi] = 2; } }
  const rb = Math.abs(av2 - 12);
  if (rb < 1.6) { setC(G, gi, rb < 0.6 ? MAT.chrome[4] : v2 > 0 === av2 > 12 ? MAT.metal[3] : MAT.metalDark[1]); G.z[gi] = (deck ? C.deckZ : 0) + 3; G.flag[gi] = F_GROUND | F_WET; }
  else if (rb < 2.6 && ra >= 1.6 && !xing) setC(G, gi, MAT.metalDark[0]);
}
const PANEL = MAT.asphaltWorn;
// station platforms: paving, a pale coping at the track edge, the yellow line, tactile studs; a face down to the track;
// a ramp each end
const PLAT_RAMP = 24;
function platforms(C, G) {
  const { b, seed } = C;
  for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
    const i = (y + PAD) * WN + x + PAD;
    if (b.mat[i] !== M_.PLATFORM) continue;
    const gi = y * CHUNK + x, v = b.lV[i] - 2000, o = v % 1000, e = Math.floor(v / 1000) * 4, X = x + C.X0, Y = y + C.Y0;
    // (each end a ramp, ribbed, a white line at its head - 11-23: "checker floor cut at both ends")
    if (e < PLAT_RAMP) { setC(G, gi, sd(MAT.curb, (e < 4 ? 0.6 : 0.74) + ((Math.floor(b.lS[i] / 3) & 1) ? 0.08 : 0), X, Y, 0.25)); continue; }
    if (e < PLAT_RAMP + 4) { setC(G, gi, sd(WHITE, 0.85, X, Y, 0.2)); continue; }
    if (o < 5) setC(G, gi, sd(MAT.curb, 0.85 - (o < 1.5 ? 0.25 : 0), X, Y, 0.3));
    else if (o < 9) setC(G, gi, sd(YELLOW, 0.6, X, Y, 0.3));
    else if (o < 15 && ((Math.floor(b.lS[i] / 4) + (y & 1)) & 1) && (x & 1)) setC(G, gi, sd(YELLOW, 0.45, X, Y, 0.3));
  }
}

// ---- 7. edges: kerbs and their faces, quay walls, pier faces, wet sand, banks, lawn edges, deck parapets -----------
function edges(C, G) {
  const { b, seed } = C;
  const M = b.mat, Z = b.zb;
  const hyd = propsNear(C, 40).filter((p) => p.t === 'hydrant');
  // bollards on the quays: every so often along a paved edge over the water (the window margin too, so a bollard
  // on a chunk border comes out whole in both chunks)
  for (let y = -4; y < CHUNK + 4; y++) for (let x = -4; x < CHUNK + 4; x++) {
    const i = (y + PAD) * WN + x + PAD, X = x + C.X0, Y = y + C.Y0;
    if (KIND[M[i]] !== 4 || M[i] === M_.DOCK || M[i] === M_.DOCKX || ((X * 7 + Y * 13) % 151) !== 0) continue;
    if (!(isWater(M[i + 3 * WN]) || isWater(M[i - 3 * WN]) || isWater(M[i + 3]) || isWater(M[i - 3])) || isWater(M[i + WN]) || isWater(M[i - WN]) || isWater(M[i + 1]) || isWater(M[i - 1])) continue;
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) {
      const d = u * u + v * v; if (d > 9) continue;
      const gx = x + u, gy = y + v; if (gx < 0 || gy < 0 || gx >= CHUNK || gy >= CHUNK) continue;
      const gi = gy * CHUNK + gx; setC(G, gi, d > 6 ? MAT.metalDark[0] : u + v < -1 ? MAT.metalDark[4] : MAT.metalDark[2]); G.z[gi] = Z[i] + (d > 6 ? 3 : 6); putN(G, gi, u * 0.25, v * 0.25);
    }
  }
  for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
    const py = y + PAD, px = x + PAD, i = py * WN + px, gi = y * CHUNK + x, m = M[i], X = x + C.X0, Y = y + C.Y0;
    const k = KIND[m];
    if (k === 4) {
      if (m === M_.DECKWALK) {                                  // the walkway on a bridge: a parapet on its outer edge
        const e = C.E[b.rE[i]], av = e ? Math.abs(b.rV[i]) - e.hw : 0;
        if (av > 10) { setC(G, gi, av > 12.5 ? MAT.metalDark[1] : sd(MAT.concrete, 0.82, X, Y, 0.3)); G.z[gi] = Z[i] + (av > 12.5 ? 9 : 5); continue; }
      }
      if (m === M_.DOCK || m === M_.DOCKX) {                    // pilings along the pier's edges
        const along = m === M_.DOCK ? Y : X;
        if (b.dist[i] < 40 && ((along % 44) + 44) % 44 < 3) { setC(G, gi, sd(MAT.woodDark, 0.2 + (((along % 44) + 44) % 44 === 0 ? 0.25 : 0), X, Y, 0.3)); G.z[gi] = 8; }
        continue;
      }
      if (m === M_.PATH) {                                      // a path's edge: compacted, grass creeping in
        let soft = 0;
        for (let r = 1; r <= 2 && !soft; r++) if (isSoft(M[i - r]) || isSoft(M[i + r]) || isSoft(M[i - r * WN]) || isSoft(M[i + r * WN])) soft = r;
        if (soft) { if (hh(X, Y, seed + 3) > 0.6) setC(G, gi, GSHADE.grassPark(X, Y, seed)); else darken(G, gi, 0.84); }
        continue;
      }
      // a paved surface: kerb stones where it meets a road or the water
      let near = 0;
      for (let r = 1; r <= 3 && !near; r++) if (low(M[i - r]) || low(M[i + r]) || low(M[i - r * WN]) || low(M[i + r * WN])) near = r;
      if (near && m !== M_.DOCK && m !== M_.DOCKX && m !== M_.BOARD && m !== M_.BOARDV) {
        const wetSide = isWater(M[i - near]) || isWater(M[i + near]) || isWater(M[i - near * WN]) || isWater(M[i + near * WN]);
        let R = wetSide ? MAT.concrete : MAT.curb;
        if (!wetSide) for (const h of hyd) if (Math.abs(h.x - X) < 24 && Math.abs(h.y - Y) < 24) { R = MAT.kerbRed; break; }
        setC(G, gi, sd(R, near === 1 ? 0.5 : near === 2 ? 0.88 : 0.74 + (hh(X >> 3, Y >> 3, seed) - 0.5) * 0.12, X, Y, 0.3));
      }
      // a square's paving meets the pavement's on a course of edging stones (the owner, 11-23 and 11-29: "the sidewalk
      // tiles don't join the plaza's" - Depot Square's big pavers met the pavement's small slabs on a hard line): the
      // square's last TRIM px are a band of long stones, a joint either side of it, where the two are different stone
      else if (TRIM_OF.has(m)) {
        let r = 0, dir = 0;
        for (let q = 1; q <= TRIM && !r; q++) for (let d = 0; d < 4 && !r; d++) { const o = M[i + (d === 0 ? -q : d === 1 ? q : d === 2 ? -q * WN : q * WN)]; if (TRIM_TO.has(o) && MATS[o][0] !== MATS[m][0]) { r = q; dir = d; } }
        if (r) { const along = dir < 2 ? Y : X, joint = r === 1 || r === TRIM || ((along % 22) + 22) % 22 === 0; setC(G, gi, sd(TRIM_R, joint ? 0.2 : 0.5 + (hh(Math.floor(along / 22), dir < 2 ? X >> 3 : Y >> 3, seed + 5) - 0.5) * 0.1, X, Y, 0.25)); }
      }
    } else if (k === 3 || k === 2) {
      const dw = k === 2 ? b.dist[i] / 10 : 9;
      if (dw < BANK_IN) {   // (a soft bank going under)
        let lm = 0;
        for (const o of [-BANK_IN * WN, BANK_IN * WN, -BANK_IN, BANK_IN]) if (WILD_BANK.has(M[i + o])) { lm = M[i + o]; break; }
        const bk = lm ? bankKind(lm, X, Y, seed) : 0;
        if (bk && tongue(X, Y, seed) < 0.9 - dw / BANK_IN) {
          const c = bk === 2 ? GSHADE.washGravel(X, Y, seed) : bk === 3 ? GSHADE.sandWet(X, Y, seed) : SHADER[lm](X, Y, seed), j = gi * 4;
          G.col[j] = (G.col[j] + c[0] * 0.8) >> 1; G.col[j + 1] = (G.col[j + 1] + c[1] * 0.85) >> 1; G.col[j + 2] = (G.col[j + 2] + c[2] * 0.9) >> 1;
        }
      }
      // the face of a raised edge just north of this pixel, facing the camera: kerbs over roads, quay walls, pier
      // and deck sides and earth banks over the water (scan up through this pixel's own kind of low ground)
      let open = k === 2;   // (open water straight north of it: the lee of a bridge running north-south is looked for below)
      for (let r = 1; r <= DECK_FACE + DECK_SHADE; r++) {
        if (py - r < 0) break;
        const up = M[i - r * WN];
        if (k === 2 ? isWater(up) : roadLike(up)) continue;
        open = false;
        const deck = up === M_.DECK || up === M_.DECKF || up === M_.RAILDECK || up === M_.DECKWALK, dock = up === M_.DOCK || up === M_.DOCKX;
        const bank = k === 2 && isSoft(up) && up !== M_.BEACH && up !== M_.DUNE && up !== M_.WETSAND;
        const quay = k === 2 && !isSoft(up) && !deck && !dock;
        if (!quay && !deck && !dock && !bank && KIND[up] !== 4 && up !== M_.PLATFORM) break;
        if (bank && bankKind(up, X, Y - r, seed)) break;   // (no earth face where the bank is grown over, shingle or sand)
        // a bridge over the water shows the thickness of its deck (the slab and the girders under it) and darkens the
        // water in its lee: boats pass under it (host.js draws a boat part-way under a deck beneath it)
        const span = deck && k === 2 && Z[i - r * WN] >= C.deckZ - 1;
        const H = quay ? 12 : dock ? 6 : bank ? 3 : up === M_.PLATFORM ? 6 : span ? DECK_FACE : Z[i - r * WN];
        if (span && r > H) {
          if (pierNose(X, 1)) { setC(G, gi, sd(MAT.concrete, 0.2 - (r - H) * 0.012 + (((X % PIER.gap) + PIER.gap) % PIER.gap < 2 ? 0.1 : 0), X, Y, 0.3)); putN(G, gi, 0, 2.2); G.z[gi] = PIER.z; G.flag[gi] = F_GROUND | F_WET; break; }   // (a pier's column under the deck)
          darken(G, gi, 0.62 + (r - H) / DECK_SHADE * 0.3); break;
        }
        if (r > H) break;
        if (span) {
          const girder = r > DECK_FACE - 5, rib = (X % 48) < 3;
          setC(G, gi, girder ? sd(MAT.metalDark, rib ? 0.5 : 0.22 + (r - DECK_FACE + 5) * 0.03, X, Y, 0.3) : sd(MAT.concrete, r <= 2 ? 0.5 : 0.34 - r * 0.02, X, Y, 0.3));
          putN(G, gi, 0, 2.2); G.z[gi] = Math.max(0, C.deckZ + DECK_FACE - 6 - r + 1); G.flag[gi] = F_GROUND | F_WET;
          break;
        }
        let c;
        if (dock) c = sd(MAT.woodDark, 0.38 - r * 0.05 + ((X % 24) < 3 ? -0.2 : 0), X, Y, 0.3);
        else if (bank) c = sd(MAT.soil, 0.28 - r * 0.06 + hh(X, r, seed) * 0.1, X, Y, 0.4);
        else if (quay) c = r >= H - 2 ? sd(MAT.leafDark, 0.2 + hh(X, r, seed) * 0.2, X, Y, 0.3) : sd(MAT.concrete, 0.36 - r / H * 0.16 + (vnc(X, Y, 6, seed) - 0.5) * 0.12 + (X % 40 === 0 ? -0.12 : 0), X, Y, 0.4);
        else if (deck) c = sd(MAT.concrete, 0.3 - r * 0.03, X, Y, 0.3);
        else c = sd(MAT.curb, 0.24 - (r - 1) * 0.06, X, Y, 0.3);
        if (quay && (X + 7) % 210 < 9) c = ((X + 7) % 210) % 7 < 2 || r % 3 === 0 ? MAT.metalDark[r % 3 === 0 ? 3 : 2] : c;   // ladders
        setC(G, gi, c); putN(G, gi, 0, 2.2); G.z[gi] = Math.max(0, H - r + 1); G.flag[gi] = F_GROUND | F_WET;
        break;
      }
      // (the owner, 2026-10-11: "Bridge shadow is bugged heading north") - a bridge running north-south shows no face to
      // the camera, and only water lay north of the water beside it, so it cast no shadow at all: the light is from the
      // north-west, so the water in its lee - just east of the deck - is darkened like the strip under an east-west one
      if (open) for (let r = 1; r <= DECK_LEE; r++) {
        const lf = M[i - r];
        if (isWater(lf)) continue;
        if ((lf === M_.DECK || lf === M_.DECKF || lf === M_.RAILDECK || lf === M_.DECKWALK) && Z[i - r] >= C.deckZ - 1) darken(G, gi, 0.46 + (r / DECK_LEE) * (r / DECK_LEE) * 0.5);   // (the lee: deep by the deck, easing out)
        break;
      }
      // (a pier's nose beyond the edge of a deck that runs north-south: either side of it)
      if (k === 2 && pierNose(Y, 1)) for (const sg of [-1, 1]) for (let r = 1; r <= PIER.out; r++) {
        const nb = M[i + sg * r];
        if (isWater(nb)) continue;
        if ((nb === M_.DECK || nb === M_.DECKF) && Z[i + sg * r] >= C.deckZ - 1) { const pm = ((Y % PIER.gap) + PIER.gap) % PIER.gap; setC(G, gi, sd(MAT.concrete, (sg < 0 ? 0.3 : 0.5) - r * 0.03 + (pm < 2 ? 0.14 : pm > PIER.len - 3 ? -0.12 : 0), X, Y, 0.3)); putN(G, gi, 0, 1); G.z[gi] = PIER.z; G.flag[gi] = F_GROUND | F_WET; }
        break;
      }
      if (m === M_.TRACK) {                                     // red-and-white kerbs along a race track's edges; the chequered start line
        const sl = (C.M.raceways || []).find((r) => r.start && X >= r.start.x && X < r.start.x + r.start.w && Y >= r.start.y && Y < r.start.y + r.start.h);
        if (sl) setC(G, gi, ((Math.floor((X - sl.start.x) / 8) + Math.floor((Y - sl.start.y) / 8)) & 1) ? MAT.metalDark[0] : sd(MAT.paintWhite, 0.8, X, Y, 0.3));
        let edge = 0;
        for (let r = 1; r <= 7 && !edge; r++) if (M[i - r] !== M_.TRACK || M[i + r] !== M_.TRACK || M[i - r * WN] !== M_.TRACK || M[i + r * WN] !== M_.TRACK) edge = r;
        if (edge) { setC(G, gi, ((Math.floor(X / 14) + Math.floor(Y / 14)) & 1) ? sd(MAT.kerbRed, 0.6, X, Y, 0.3) : sd(MAT.paintWhite, 0.7, X, Y, 0.3)); G.z[gi] = Z[i] + 1; }
      }
      if (m === M_.DECK || m === M_.DECKF) {                    // expansion joints across a bridge deck, parapets along it
        const e = C.E[b.rE[i]];
        if (e) {
          const av = Math.abs(b.rV[i]);
          if (av > e.hw - 5 && !(e._gb.city)) { setC(G, gi, av > e.hw - 1.5 ? MAT.metalDark[1] : sd(MAT.concrete, 0.8, X, Y, 0.3)); G.z[gi] = Z[i] + (av > e.hw - 1.5 ? 9 : 5); }
          else if (av < e.hw && ((b.rS[i] % 64) + 64) % 64 < 1.5) setC(G, gi, MAT.metalDark[2]);
        }
      }
    } else if (k === 0) {
      // (a dirt oval's start - the finish-or-hide list's "the grid": chalk on the earth, a chequered line across the track
      // and the grid's boxes behind it, worn where the wheels spin)
      if (C.chalk && C.chalk.length && C.M.tileAtPx(X, Y) === T.DIRT) { const q = chalkAt(C.chalk, X, Y); if (q && rhash(X >> 1, Y >> 1, 7421) > (q === 1 ? 0.12 : 0.26)) setC(G, gi, sd(MAT.paintWhite, q === 1 ? 0.72 : 0.6, X, Y, 0.3)); }
      // soft ground meeting water: wet sand, a muddy lip, damp grass; elsewhere a damp edge against paving
      const d = b.dist[i] / 10;
      if (d < 30) {
        if (m === M_.BEACH || m === M_.DUNE) { if (d < 7 + vnc(X, Y, 9, seed) * 5) setC(G, gi, GSHADE.sandWet(X, Y, seed)); }
        else if (m === M_.ROCKSHORE || m === M_.SHINGLE || m === M_.BASALT) { if (d < 6) darken(G, gi, 0.72 + d * 0.04); }
        else {
          const bk = bankKind(m, X, Y, seed);
          if (bk === 1) { if (tongue(X, Y, seed) < 0.82 - d * 0.085) { darken(G, gi, 0.72); G.col[gi * 4 + 2] += 14; } }   // (damp)
          else if (bk) { if (d < beachW(X, Y, seed)) { setC(G, gi, bk === 2 ? GSHADE.washGravel(X, Y, seed) : d < 3 ? GSHADE.sandWet(X, Y, seed) : GSHADE.dirtPebbly(X, Y, seed)); if (d < 2) darken(G, gi, 0.84); } }
          else if (d < 3) setC(G, gi, sd(MAT.soil, 0.3 + d * 0.15 + hh(X, Y, seed) * 0.15, X, Y, 0.6));
          else if (d < 6) darken(G, gi, 0.8 + d * 0.025);
        }
      } else if (KIND[M[i - WN]] === 4 || KIND[M[i - 1]] === 4 || KIND[M[i + 1]] === 4 || KIND[M[i + WN]] === 4) darken(G, gi, 0.8);
    }
  }
}
const low = (m) => KIND[m] === 3 || KIND[m] === 2;
// (the edging course where a square meets a pavement: `edges`)
// A dirt raceway's start (M.raceways: dirt, start - the line's rect across the track): its chalk. The line's chequer,
// and GRIDBOX.n boxes behind it in two staggered files - each the front bar and the two sides of a car's place, open
// at the back. Which side is behind: away from the race's first gate (M.races, the 'wheels' race that starts there).
// dirtStarts(M) -> [{ x0, y0, x1, y1, line, boxes: [[x0, y0, x1, y1, front x]] }]; chalkAt -> 0 none, 1 the line, 2 a box
export const GRIDBOX = { n: 6, step: 60, lanes: [0.28, 0.72], len: 46, wid: 30, gap: 34, bar: 4, sq: 8 };
const STARTS = new WeakMap();
export function dirtStarts(M) {
  let L = STARTS.get(M);
  if (L) return L;
  L = [];
  for (const r of M.raceways || []) {
    const st = r.start;
    if (!r.dirt || !st || !(st.w < st.h)) continue;   // (a line across a west-east straight; no other lies in the world)
    const race = (M.races || []).find((q) => q && q.kind === 'wheels' && q.cps && q.cps.length && Math.abs(q.start.x - st.x) < 400 && Math.abs(q.start.y - (st.y + st.h / 2)) < 400);
    const side = race && race.cps[0].x > st.x ? -1 : 1, G = GRIDBOX, boxes = [];
    for (let k = 0; k < G.n; k++) {
      const fx = side > 0 ? st.x + st.w + G.gap + k * G.step : st.x - G.gap - k * G.step, cy = Math.round(st.y + st.h * G.lanes[k % 2]);
      boxes.push([Math.min(fx, fx + side * G.len), cy - G.wid / 2, Math.max(fx, fx + side * G.len), cy + G.wid / 2, fx]);
    }
    const xs = boxes.flatMap((b) => [b[0], b[2]]).concat([st.x, st.x + st.w]);
    L.push({ x0: Math.min(...xs), y0: st.y, x1: Math.max(...xs), y1: st.y + st.h, line: st, boxes, side });
  }
  STARTS.set(M, L);
  return L;
}
export function chalkAt(L, X, Y) {
  for (const q of L) {
    if (X < q.x0 || X >= q.x1 || Y < q.y0 || Y >= q.y1) continue;
    const s = q.line, G = GRIDBOX;
    if (X >= s.x && X < s.x + s.w && Y >= s.y && Y < s.y + s.h) return ((Math.floor((X - s.x) / G.sq) + Math.floor((Y - s.y) / G.sq)) & 1) ? 1 : 0;
    for (const b of q.boxes) {
      if (X < b[0] || X >= b[2] || Y < b[1] || Y >= b[3]) continue;
      if (Math.abs(X - b[4]) < G.bar || (q.side > 0 ? X - b[0] < G.bar : b[2] - X <= G.bar) || Y - b[1] < G.bar || b[3] - Y <= G.bar) return Math.abs(X - (q.side > 0 ? b[2] : b[0])) < G.bar && !(Y - b[1] < G.bar || b[3] - Y <= G.bar) ? 0 : 2;
    }
  }
  return 0;
}
export const TRIM = 8;
const TRIM_R = ramp('#9ea2ac', 6, 3, { dark: 0.45 });   // (a cool grey granite, a shade under both pavings)
const TRIM_OF = new Set([M_.PLAZAC, M_.PLAZAS, M_.PLAZAB, M_.PLAZAO, M_.PLAZAT]), TRIM_TO = new Set([M_.WALKC, M_.WALKCR, M_.WALKS, M_.WALKB, M_.WALKO]);
// ---- 8. decorations ------------------------------------------------------------------------------------------------
// stamp a cover sprite with its root at world (X, Y): each pixel is kept only where it stands at least as high
// as what is already there (the depth rule, so overlaps come out the same in every chunk)
// (at the art pixel where the chunk is: ground.js coverSprite. Not the dense turf: a lawn of blades one art pixel wide,
// each with its sunlit tip, came out as yellow static in the game - halved and averaged by the bake it is the soft
// mottled grass it was)
const cover = (C, kind, v) => coverSprite(kind, v, C.ap === 2 && kind !== 'turf');
function stamp(C, G, spr, X, Y, z0 = 0, fl = 0) {
  if (spr.ap2) {   // (made at the art pixel: its root on the art grid, each of its pixels a 2 x 2 block)
    const rx = Math.round(X / 2) * 2 - C.X0 - spr.ax * 2, ry = Math.round(Y / 2) * 2 - C.Y0 - spr.ay * 2;
    for (let y = 0; y < spr.h; y++) for (let x = 0; x < spr.w; x++) {
      const si = y * spr.w + x; if (!spr.col[si * 4 + 3]) continue;
      const z = spr.z[si] + z0, sj = si * 4;
      for (let v = 0; v < 2; v++) {
        const gy = ry + y * 2 + v; if (gy < 0 || gy >= CHUNK) continue;
        for (let u = 0; u < 2; u++) {
          const gx = rx + x * 2 + u; if (gx < 0 || gx >= CHUNK) continue;
          const gi = gy * CHUNK + gx, j = gi * 4;
          if (z < G.z[gi]) continue;
          G.col[j] = spr.col[sj]; G.col[j + 1] = spr.col[sj + 1]; G.col[j + 2] = spr.col[sj + 2];
          G.nrm[j] = spr.nrm[sj]; G.nrm[j + 1] = spr.nrm[sj + 1]; G.nrm[j + 2] = spr.nrm[sj + 2];
          G.z[gi] = z; G.flag[gi] = spr.flag[si] | F_GROUND | F_WET | fl;
        }
      }
    }
    return;
  }
  const ox = Math.round(X) - C.X0 - spr.ax, oy = Math.round(Y) - C.Y0 - spr.ay;
  for (let y = 0; y < spr.h; y++) {
    const gy = oy + y; if (gy < 0 || gy >= CHUNK) continue;
    for (let x = 0; x < spr.w; x++) {
      const si = y * spr.w + x; if (!spr.col[si * 4 + 3]) continue;
      const gx = ox + x; if (gx < 0 || gx >= CHUNK) continue;
      const gi = gy * CHUNK + gx, z = spr.z[si] + z0;
      if (z < G.z[gi]) continue;
      const sj = si * 4, j = gi * 4;
      G.col[j] = spr.col[sj]; G.col[j + 1] = spr.col[sj + 1]; G.col[j + 2] = spr.col[sj + 2];
      G.nrm[j] = spr.nrm[sj]; G.nrm[j + 1] = spr.nrm[sj + 1]; G.nrm[j + 2] = spr.nrm[sj + 2];
      G.z[gi] = z;
      G.flag[gi] = spr.flag[si] | F_GROUND | F_WET | fl;       // (cover is ground: rain wets it, nothing mirrors it)
    }
  }
}
// a lily pad floats a sliver above the water's ground (ground sinks GSINK = 4 px for the engine's depth test): just
// enough that the fish, drawn as decals on the water just above it (client/art2/game/waterlife.js FISH_Z), pass under
// the pads instead of over them; F_NOCAST: no shadow of that height on the water
export const LILY_Z = 5;
// what is strewn on each material: [cover kind, variants, per-cell chance]; cells of CELL px
const CELL = 6;
const COVER = {};
const cov = (names, list) => { for (const n of names.split(' ')) COVER[M_[n]] = list; };
cov('LAWN', [['flower', 1, 0.003], ['leaf', 5, 0.004]]);
cov('PARK CLOVER', [['flower', 7, 0.012], ['leaf', 5, 0.005]]);
cov('GOLF', [['tuft', 6, 0.01]]);
cov('MEADOW', [['seed', 4, 0.12], ['flower', 7, 0.1], ['tuftTall', 8, 0.06]]);
cov('PASTURE', [['flower', 7, 0.02], ['clod', 3, 0.01], ['tuftTall', 8, 0.04]]);
cov('DRYGRASS', [['tuftDry', 8, 0.2], ['pebble', 6, 0.03], ['seed', 4, 0.03], ['weed', 4, 0.03]]);
cov('ALPINE', [['tuftAlp', 6, 0.25], ['rock', 6, 0.03], ['flower', 7, 0.015], ['pebble', 6, 0.03]]);
cov('FOREST', [['fern', 6, 0.14], ['cone', 4, 0.05], ['twig', 6, 0.08], ['leaf', 5, 0.04], ['mushroom', 4, 0.008], ['rock', 3, 0.01]]);
cov('FORESTDIRT', [['twig', 6, 0.05], ['cone', 4, 0.03], ['fern', 6, 0.02], ['pebble', 6, 0.03]]);
cov('DIRT', [['pebble', 6, 0.04], ['tuftDry', 8, 0.025], ['twig', 6, 0.01], ['weed', 4, 0.01]]);
cov('MUD', [['pebble', 6, 0.03], ['tuft', 6, 0.02]]);
cov('DESERT', [['pebble', 6, 0.05], ['tuftDry', 8, 0.035], ['scrub', 6, 0.012], ['redStone', 5, 0.012]]);
cov('CRACKED', [['tuftDry', 8, 0.02], ['pebble', 6, 0.03]]);
cov('REDROCK', [['redStone', 6, 0.06], ['tuftDry', 8, 0.05], ['scrub', 6, 0.015]]);
cov('SCREE', [['rock', 6, 0.05], ['tuftAlp', 6, 0.05]]);
cov('GRANITE', [['rock', 6, 0.03], ['pebble', 6, 0.04], ['tuftAlp', 6, 0.03]]);
cov('GRAVEL', [['weed', 4, 0.03], ['tuftDry', 8, 0.012]]);
cov('BEACH', [['shell', 4, 0.007], ['pebble', 6, 0.02], ['starfish', 1, 0.002], ['seaweed', 4, 0.004]]);   // (shells a third of what they were: the owner, 11-23 - "shells too thick")
cov('BASALT', [['starfish', 1, 0.012], ['seaweed', 4, 0.03], ['shell', 4, 0.008]]);
// The tideline (11-25; NS1-F, the plan's "kelp wrack and seaweed on the tideline"): on a sea beach the last high
// tide's line - seaweed thick along a band `w` px wide that wanders `wander` px about `at` px up the sand from the
// water (above the swash's reach, lightgame.js: 30), a shell among it. wrackW: how much of it at nd px from the shore.
export const WRACK = { at: 34, wander: 12, w: 4.5, fill: 0.85, shell: 0.1, sea: 20 };
export const wrackW = (nd, X, Y, seed) => { const w = Math.abs(nd - (WRACK.at + (vnc(X, Y, 70, seed + 221) - 0.5) * WRACK.wander)); return w < WRACK.w ? 1 - w / WRACK.w : 0; };
cov('SHINGLE', [['seaweed', 4, 0.01], ['shell', 4, 0.006], ['rock', 3, 0.01]]);
cov('ROCKSHORE', [['rock', 6, 0.04], ['seaweed', 4, 0.012], ['tuftAlp', 6, 0.02]]);
cov('DUNE', [['duneGrass', 6, 0.03], ['pebble', 6, 0.006], ['tuftDry', 8, 0.01]]);
cov('UNDERDECK', [['pebble', 6, 0.03], ['weed', 4, 0.02]]);
cov('SHOULDER', [['pebble', 6, 0.04], ['tuftDry', 8, 0.04], ['weed', 4, 0.03]]);
cov('GRAVLOT', [['weed', 4, 0.012], ['pebble', 6, 0.02]]);
cov('QUARRY', [['rock', 6, 0.03], ['pebble', 6, 0.05]]);
cov('BALLAST', [['weed', 4, 0.01]]);
// 8b. talus: what has come down off a crag lies at its foot. South of solid rock (a relief band's wall, a rock rib)
// the wild ground is pale broken stone for TALUS.reach px and up to TALUS.vary more, its edge ragged and dithered out, and the decor
// pass strews fallen blocks and stones over it, thickest by the wall - so a wall does not stand on bare earth (the
// owner, 11-25: "big rock structure and mountain side and cliffs and rocky terrain systems"; his pick, look B).
// b.tal: 1 + px south of the rock for an apron pixel, 0 elsewhere.
export const TALUS = { reach: 54, vary: 46, rocks: 0.7, drop: 3, cover: 0.72 };   // (drop: metres the rock must stand over the ground for an apron - a flat slab in a meadow sheds nothing; cover: how much of the apron is stone, the ground showing between)
function talus(C, G) {
  const { b, seed, WX0, WY0 } = C, Mt = b.mat, tal = b.tal || (b.tal = new Uint8Array(WA)), A2 = C.ap === 2;
  tal.fill(0);
  let any = false;
  for (let i = 0; i < WA; i += 5) if (Mt[i] === M_.CRAG) { any = true; break; }
  if (!any || !SHADER[M_.WASH]) return;
  const far = TALUS.reach + TALUS.vary, Mp = C.M, R = Mp.relief;
  const zAtPx = (qx, qy) => { if (!R) return 0; const tx = Math.floor((WX0 + qx) / TILE), ty = Math.floor((WY0 + qy) / TILE); return Mp.inside(tx, ty) ? reliefMetres(R[Mp.row(ty) + Mp.col(tx)]) : 0; };
  for (let px = 0; px < WN; px++) {
    let d = 255, hc = 0;
    for (let py = 0; py < WN; py++) {
      const i = py * WN + px, m = Mt[i];
      if (m === M_.CRAG) { if (d !== 0) hc = 0; d = 0; if (R && (py & 15) === 0) hc = Math.max(hc, zAtPx(px, py - 2 * TILE)); continue; }
      if (!WILD_BANK.has(m) && m !== M_.SCREE && m !== M_.GRANITE) { d = 255; continue; }   // (a road, water, a yard: the apron ends there)
      if (d < 255) d++;
      if (d > far) continue;
      const x = px - PAD, y = py - PAD, X = WX0 + (A2 ? (x & ~1) + PAD : px), Y = WY0 + (A2 ? (y & ~1) + PAD : py);
      const edge = (TALUS.reach + TALUS.vary * vnc(X, 0, 52, seed + 311)) * (0.7 + 0.6 * vnc(X, Y, 11, seed + 313));
      if (d > edge) continue;
      if (R && hc - zAtPx(px, py) < TALUS.drop) continue;   // (no height over it: nothing came down)
      tal[i] = 1 + d;
      if (x < 0 || y < 0 || x >= CHUNK || y >= CHUNK) continue;
      if (d > edge * 0.55 && hh(X, Y, seed + 315) > (edge - d) / (edge * 0.45)) continue;   // (thinning out toward its edge)
      if (hh(X >> 1, Y >> 1, seed + 317) > TALUS.cover) continue;   // (the ground shows between the stones)
      { const c = SHADER[M_.WASH](X, Y, seed), j = (y * CHUNK + x) * 4; G.col[j] = c[0] * 0.88; G.col[j + 1] = c[1] * 0.88; G.col[j + 2] = c[2] * 0.9; }   // (pale broken stone, the granite's own grey - the mountains' ground is the brown scree)
    }
  }
}
function decor(C, G) {
  const { M, b, q, seed } = C;
  if (q <= 0) return;
  const dens = q === 1 ? 0.45 : q === 2 ? 1 : 1.5;
  // fallen leaves and tree pits under the trees
  for (const p of propsNear(C, 60)) {
    if (!TREES.has(p.t)) continue;
    const pi = Math.floor(p.y - C.WY0) * WN + Math.floor(p.x - C.WX0);
    const m = pi >= 0 && pi < WA ? b.mat[pi] : 0;
    if (raised(m)) treePit(C, G, p.x, p.y);
    const n = Math.round((raised(m) || roadLike(m) ? 26 : 40) * dens);
    for (let k = 0; k < n; k++) {
      const a = hh(k, Math.round(p.x), seed + 81) * 6.283, r = Math.sqrt(hh(k, Math.round(p.y), seed + 83)) * 52;
      stamp(C, G, cover(C, 'leaf', (hh(k, 7, seed + Math.round(p.x)) * 5) | 0), p.x + Math.cos(a) * r * 1.25, p.y + Math.sin(a) * r * 0.85 + 6, zAt(C, p.x + Math.cos(a) * r * 1.25, p.y + Math.sin(a) * r * 0.85 + 6));
    }
  }
  turf(C, G, 1);                                              // (the grass itself: full density from q1 up)
  crops(C, G, dens);
  // cover on soft ground and loose decals: one candidate per CELL x CELL world cell
  const c0x = Math.floor((C.X0 - 16) / CELL), c1x = Math.ceil((C.X0 + CHUNK + 16) / CELL), c0y = Math.floor((C.Y0 - 4) / CELL), c1y = Math.ceil((C.Y0 + CHUNK + 20) / CELL);
  for (let cy = c0y; cy < c1y; cy++) for (let cx = c0x; cx < c1x; cx++) {
    const h0 = hh(cx, cy, seed + 91), X = cx * CELL + hh(cy, cx, seed + 93) * CELL, Y = cy * CELL + hh(cx + 3, cy, seed + 95) * CELL;
    const px = Math.floor(X - C.WX0), py = Math.floor(Y - C.WY0);
    if (px < 0 || py < 0 || px >= WN || py >= WN) continue;
    const i = py * WN + px, m = b.mat[i];
    // (the talus under a crag: fallen blocks and stones, thickest by the wall)
    if (b.tal && b.tal[i] && h0 > 1 - TALUS.rocks * dens * (1 - (b.tal[i] - 1) / (TALUS.reach + TALUS.vary + 1))) { stamp(C, G, cover(C, h0 > 0.8 && b.tal[i] < 60 ? 'rock' : 'pebble', (hh(cx, cy, seed + 97) * 6) | 0), X, Y, b.zb[i]); continue; }
    const list = COVER[m];
    if (list) {
      const nd = b.dist[i] / 10, bk = nd < 30 ? bankKind(m, X, Y, seed) : 0;
      if (WILD_BANK.has(m) && nd < 18 && h0 > 1 - (bk > 1 ? 0.3 : 0.18) * dens) { stamp(C, G, cover(C, h0 > 0.94 ? 'rock' : 'pebble', (hh(cx, cy, seed + 97) * 6) | 0), X, Y, b.zb[i]); continue; }
      if (bk > 1 && nd < beachW(X, Y, seed)) continue;
      if (m === M_.BEACH && nd < 60 && M.distSea) { const ww = wrackW(nd, X, Y, seed), tx = Math.floor(X / TILE), ty = Math.floor(Y / TILE); if (ww > 0 && M.inside(tx, ty) && M.distSea[M.idx(tx, ty)] < WRACK.sea && h0 < WRACK.fill * dens * ww) { stamp(C, G, cover(C, hh(cx, cy, seed + 223) < WRACK.shell ? 'shell' : hh(cx, cy, seed + 225) < 0.7 ? 'wrack' : 'seaweed', (hh(cx, cy, seed + 97) * 6) | 0), X, Y, b.zb[i]); continue; } }
      let acc = 0;
      for (const [kind, nv, p] of list) {
        acc += p * dens;
        if (h0 < acc) { stamp(C, G, cover(C, kind, (hh(cx, cy, seed + 97) * nv) | 0), X, Y, b.zb[i]); break; }
      }
      continue;
    }
    if (isWater(m)) {                                        // reeds standing in the shallows, rafts of lily pads on still water
      const gx = px - PAD, gy = py - PAD;
      if (gx >= 0 && gy >= 0 && gx < CHUNK && gy < CHUNK && !(G.flag[gy * CHUNK + gx] & F_WATER)) continue;   // (a boulder)
      const d = b.dist[i] / 10, w = waterAt(C, X, Y, d, TN);
      if (!w || w.k === WK.SEA || b.tt[(Math.floor(Y / TILE) - C.TY0) * TN + Math.floor(X / TILE) - C.TX0] === T.WALL) continue;   // (nor on a ledge fall's lip)
      const still = (w.k === WK.POND || w.k === WK.LAKE || w.k === WK.MARSH || w.fv < 0.2) && !(w.pk > 0.05);   // (a river's calm pocket: no lilies)
      const reedy = vnc(X, Y, 150, seed + 103) + (w.k === WK.MARSH ? 0.25 : w.k === WK.POND ? 0.1 : 0);
      const rd = reedAt(w.k, w.fv, w.pk, w.depth, d, reedy);
      if (rd && h0 < rd * dens) stamp(C, G, cover(C, 'reed', (hh(cx, cy, seed + 101) * 6) | 0), X, Y, 0);
      else if (still && w.depth > 0.25 && w.depth < 1.9 && d > 5 && vnc(X, Y, 110, seed + 105) > (w.k === WK.LAKE ? 0.68 : w.k === WK.MARSH ? 0.7 : 0.6) && h0 < 0.55 * dens) stamp(C, G, cover(C, 'lily', (hh(cx, cy, seed + 99) * 6) | 0), X, Y, LILY_Z, F_NOCAST);
      continue;
    }
    // paving and asphalt: litter and weeds by wealth
    const ti = (Math.floor(Y / TILE) - C.TY0) * TN + Math.floor(X / TILE) - C.TX0, D = DISTRICTS[b.td[ti]] || DISTRICTS[1];
    const lit = (LITTER[D.tier] ?? 0.3) * dens;
    if ((raised(m) || roadLike(m)) && h0 < 0.004 * lit) litterAt(C, G, X, Y, b.zb[i], cx * 7 + cy);
    else if ((raised(m) || m === M_.LOT || m === M_.YARD) && h0 > 1 - 0.025 * lit * (WEAR[D.tier] ?? 0.3)) stamp(C, G, cover(C, 'weed', (h0 * 400) & 3), X, Y, b.zb[i]);
  }
}
// grass as E1 draws it: overlapping tufts in staggered rows, each a fan of blades with sunlit tips, stamped north
// to south so nearer tufts cover farther ones (on dry and alpine grass they thin out and the ground shows)
function turf(C, G, dens) {
  const { b, seed } = C, RY = 4, RX = 6;
  const r0 = Math.floor((C.Y0 - 2) / RY), r1 = Math.ceil((C.Y0 + CHUNK + 10) / RY);
  for (let r = r0; r < r1; r++) {
    const ox = (r & 1) * 3 + (r % 3);
    for (let c = Math.floor((C.X0 - 8 - ox) / RX); c <= Math.ceil((C.X0 + CHUNK + 8) / RX); c++) {
      const h0 = hh(c, r, seed + 111);
      if (dens < 1 && h0 > dens + 0.15) continue;
      const X = c * RX + ox + (hh(r, c, seed + 113) - 0.5) * 3, Y = r * RY + (h0 - 0.5) * 2;
      const px = Math.floor(X - C.WX0), py = Math.floor(Y - C.WY0);
      if (px < 0 || py < 0 || px >= WN || py >= WN) continue;
      const m = b.mat[py * WN + px], pal = TURFPAL[m];
      if (pal < 0) continue;
      if ((m === M_.DRYGRASS || m === M_.ALPINE) && h0 > 0.55) continue;
      if (m === M_.FOREST && (h0 > 0.3 || vnc(X, Y, 29, seed + 121) < 0.45)) continue;   // grass only in sunny patches
      if (TURFCLOV[m] && cloverAt(X | 0, Y | 0, seed, TURFCLOV[m])) continue;
      const tall = m === M_.MEADOW && vnc(X, Y, 31, seed + 115) > 0.45 ? 5 : pal, pv = vnc(X, Y, 53, seed + 119) + (h0 - 0.5) * 0.3;
      const shade = pv < 0.38 ? 0 : pv > 0.64 ? 2 : 1;
      stamp(C, G, cover(C, 'turf', (tall * 3 + shade) * 16 + ((hh(c, r, seed + 117) * 12) | 0)), X, Y, b.zb[py * WN + px]);
    }
  }
}
// standing wheat: rows of clumps 6 px apart, rows 8 px apart (each row's ears over the stems of the one behind), stamped north to south so nearer stalks cover
// farther ones (corn is drawn by its ground shader, plants seen from above). The ears are F_LEAF: they sway in
// the wind (engine STATIC_FS) and gusts roll across the field as bands of brighter ears.
function crops(C, G, dens) {
  const { b, seed } = C;
  for (const [mats, kind, RY, RX, nv] of [[[M_.WHEAT], 'wheat', 8, 6, 8]]) {
    const r0 = Math.floor((C.Y0 - 2) / RY), r1 = Math.ceil((C.Y0 + CHUNK + 16) / RY);
    for (let r = r0; r < r1; r++) {
      const ox = (r & 1) * (RX >> 1);
      for (let c = Math.floor((C.X0 - 8 - ox) / RX); c <= Math.ceil((C.X0 + CHUNK + 8) / RX); c++) {
        const h0 = hh(c, r, seed + 131);
        if (h0 > 0.55 + dens * 0.4) continue;                   // (a few gaps; fewer on the lower tiers)
        const X = c * RX + ox + (hh(r, c, seed + 133) - 0.5) * 1.5, Y = r * RY + (h0 - 0.5);
        const px = Math.floor(X - C.WX0), py = Math.floor(Y - C.WY0);
        if (px < 0 || py < 0 || px >= WN || py >= WN || !mats.includes(b.mat[py * WN + px])) continue;
        stamp(C, G, cover(C, kind, ((hh(c, r, seed + 137) * nv) | 0) + (vnc(X, Y, 90, seed + 141) > 0.5 ? nv : 0)), X, Y, b.zb[py * WN + px]);   // (in patches a head taller)
      }
    }
  }
}
function zAt(C, X, Y) { const px = Math.floor(X - C.WX0), py = Math.floor(Y - C.WY0); return px >= 0 && py >= 0 && px < WN && py < WN ? C.b.zb[py * WN + px] : 0; }
// a square tree pit in the paving: an iron grate over soil, framed by a kerb
function treePit(C, G, X, Y) {
  const s = 11;
  rect(C, X, Y, 1, 0, s + 0.5, s + 0.5, (gi, x, y) => {
    const e = Math.max(Math.abs(Math.floor(x)), Math.abs(Math.floor(y)));
    setC(G, gi, e >= s ? MAT.curb[2] : e === s - 1 ? MAT.curb[4] : e % 3 === 0 ? MAT.metalDark[1] : ((Math.floor(x) + Math.floor(y)) & 1) ? MAT.soil[1] : MAT.soil[2]);
  });
}
const LITTER_COLS = [[226, 222, 210], [200, 60, 50], [70, 120, 190], [236, 200, 80], [120, 120, 126], [190, 160, 120], [60, 140, 80]];
function litterAt(C, G, X, Y, z, k) {
  const c = LITTER_COLS[k % LITTER_COLS.length], kind = (k >> 3) % 3;
  const pts = kind === 0 ? [[0, 0, 1], [1, 0, 1], [0, 1, 0.75], [1, 1, 0.6]] : kind === 1 ? [[0, 0, 1], [1, 0, 0.8], [2, 0, 0.7]] : [[0, 0, 1], [1, 1, 0.8]];
  for (const [dx, dy, k2] of pts) plot(C, G, X + dx, Y + dy, (gi) => { const j = gi * 4; G.col[j] = c[0] * k2; G.col[j + 1] = c[1] * k2; G.col[j + 2] = c[2] * k2; });
}
