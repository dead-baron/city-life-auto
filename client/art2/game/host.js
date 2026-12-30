// Art v2 live renderer: the host (docs/art-v2/GAME-RENDERER.md) - the bridge between client/main.js and
// the WebGL2 engine (engine.js). World2 owns the engine and the bake worker pool and turns main.js's
// frame packet F (camera, sky, who is on screen, the fx pools; see main.js prepFrame) into engine calls:
//   chunks   the static world baked per 768 px chunk in the workers (chunkbake.js): in view first, then a ring
//            round it and the road ahead; a placeholder until a bake lands; a walk-in shop you stand in in cutaway
//   sprites  moving things' keys from the providers (actors.js, peds.js), their sprites from the workers (people
//            and small things here, within a budget); a thing keeps its last sprite while a new one is made
//   fades    buildings round the player ease to transparent, so nothing in front of you hides you
//   live     signal heads' lenses, flags, fountains (liveart.js), crossing arms, gates, spike strips
//   lights   the chunks' static lights and the moving ones (headlights, flashlights, sirens, trains, muzzle
//            flashes, explosions, fires, signal heads), ranked by strength and distance, capped per tier
//   sky      skyAt() -> PRESETS_GAME blended by the time of day, toward rain / storm / fog by the
//            weather, the sun direction from the same sky that drives v1, lightning
// Height: a moving thing stands on the ground under it - kerbs and bridge decks come from the chunks'
// ground heights (chunkbake.groundZ) - or DECK_Z * lz up on the elevated highway (DECK_Z is shared with
// the statics so decks and the traffic on them agree). Boats and swimmers sit on the water (0).
//
//   const w = await World2.create({ S, map, canvas, gfx, lowMem, api, onFail })   null: no WebGL2
//   w.ready, w.resize(W, H, dpr), w.frame(F), w.propChanged(i), w.resync(), w.diag(), w.stats(), w.dispose()
// api: helpers lent by main.js (pedLook, vehLift, birds, umbrella colours, seats, scales).
import { CHUNK, DECK_Z, EL_Z, groundZ } from './chunkgeom.js';   // (not the bake itself: that runs in the workers)
// see-through buildings (_fades): seconds to ease in and out; the clear space's radius round you on foot, in a vehicle at
// most (else half its length + 34 px), round another player
export const FADE_IN = 0.35, FADE_OUT = 0.5, CLR_FOOT = 64, CLR_VEH_MAX = 130, CLR_OTHER = 48;
export const FADE_REACH = 20, FADE_ACROSS = 7;   // tiles: how far the open ground round you is followed, along and up or down - what lies over it fades (_fades)
// FADE_OPEN: the street-wide fade (11-25), off since 12-02 ("half buildings" everywhere); FADE_LINE took its place
// Whether a flat piece on the water (a foam streak: half its length hl, half its width hw, turned a) lies wholly clear of
// a bridge's or the highway's deck - its middle, both ends and both sides (_wakeTrail)
export function deckFree(M, x, y, a, hl, hw) {
  const c = Math.cos(a), s = Math.sin(a);
  return !underDeckAt(M, x, y) && !underDeckAt(M, x + c * hl, y + s * hl) && !underDeckAt(M, x - c * hl, y - s * hl) &&
    !underDeckAt(M, x - s * hw, y + c * hw) && !underDeckAt(M, x + s * hw, y - c * hw);
}
export const FADE_OPEN = false;
export const FADE_LINE = 12;   // tiles: how far your row and column of open ground are followed out - what lies over them fades (_fades)
export const FADE_NEAR = 4;   // tiles: a building you stand in front of fades only for the open ground behind it this few steps from you - going round it (_fades)
const AWN_MIN = 6;   // a building's picture this far south of its foot is an overhang you can stand under (_fades)
const XF_MS = 320;   // a walk-in's swap: its pixel dissolve (engine.js XF_MS - the same; the engine loads lazily)
const TURRET_TOP = 47;   // (_turret)
// a bush a vehicle goes through (_bushes): knocked aside for KNOCK_S s, a burst of leaves once per BURST_GAP s; the
// props that are bushes (never a tree), bucketed BUSH_CELL px; the leaves' colours (green, the desert's grey-green)
const PUSH_N = 8;   // (engine.js PUSH_N: uPush's slots)
const KNOCK_S = 20, BURST_GAP = 3, BUSH_CELL = 256, BUSH_PROPS = new Set(['shrub_a', 'shrub_b', 'bush_a', 'bush_b', 'bush_c']), BUSH_LEAF = ['#5f8a3a', '#7a9a48', '#869a80', '#4e7a34'];
// (someone seen through a shop's window, _atWindow: how far up a front its glass is looked for; a pane worth standing
// in - this much glass, its sill no higher than that; a figure's head, and the most it is lowered to get it under the
// glass's top; the glass's cast on them)
const WIN_TOP = 56, WIN_MIN = 14, WIN_SILL = 16, WIN_HEAD = 44, WIN_DROP = 14, WIN_TINT = [0.8, 0.86, 0.92];
export const DOOR_LIFT = 600;   // (px of depth over a walk-in's front and roof while its cut-away isn't drawn yet: _ped - taller than any walk-in)
const VEH_XRAY_LOW = 80;   // (px over a vehicle's ground: what's no taller than this never outlines it - _veh)
import { WorkerPool, takeWarmPool, isPhone, SPRITE_LANE, laneBudget } from './pool.js';
import { canopyGrid } from './canopy.js';
import { FORAGE_KINDS } from '../../../shared/foraging.js';
import { drawStandIn, STANDIN_PX } from './standin.js';
import { jumpLift } from './jumps.js';   // (the MX park's tabletops: a bike drawn up over them and through the air)
import { TILE, K, PF, VF, DAY_LOOP_S, SKY_LIFT, DT } from '../../../shared/constants.js';
import { AIR_UP, washK } from '../../../shared/rules-page.js';
import { PADDLE } from '../../../shared/rules-base.js';   // (a kayak's strokes: _paddleFr)
import { WATER_T, TRAIN_CARS, CROSSING_ARM, DISTRICTS, crossingGate, underDeckAt } from '../../../shared/mapcore.js';
import { T as TT } from '../../../shared/constants.js';
import { wadeBand, WB } from '../../../shared/physics.js';
import { signalFor } from '../../../shared/signals.js';   // (the signals' timing: green, yellow, red)
import { BARRIER_PIECE } from '../../../shared/levels.js';
import { pointAt } from '../../../shared/geom.js';
import { VEHICLE_BY_INDEX } from '../../../shared/vehicles.js';
import { dir8 } from '../../render/chars.js';
const TENNIS_OUT = 160, TENNIS_RUN = 48;   // (px round a court: how far out a ball still counts as that court's, how far off it a player still holds the racket)
import { lampHead } from '../../render/tiles.js';
import { countryLightY } from '../../render/country.js';
import { wind } from '../../render/flora/wind.js';
import { bioAt } from '../../render/atmos.js';
import { F_GROUND, F_NOCAST, F_WATER, F_GLASS } from '../gbuf.js';
import { FERRIS, ferrisSite, ferrisCab, balloonRoutes, balloonAt, slideSite, slideRider } from '../../../shared/rides.js';
import { SPECIES, APOSE } from '../../../shared/fauna.js';
import { WEAPONS, BLADE_COLORS, hexRgb } from '../../../shared/items.js';
const BOOM_I = WEAPONS.boomtest.i, BOOM_COL = [1, 0.62, 0.24], BOOM_LIFT = 6, BOOM_SIDE_Y = 0.3;   // (BOOM_SIDE_Y: from the side the hands are near the figure's middle line; BOOM_LIFT: the glow raised in depth, clear of the arm)
const BOOM_HANDS = { idle: [2, 8, 12], aim: [12, 3, 24], back: [1, 7, 18], punch: [[5, 4, 23], [12, 3, 25], [16, 2, 25]] };
// walking and running: each hand swings against its leg as the people's art does (art2/people.js gait: GAIT's stance
// travel Ss, swing back Sb / forward Sf, stance share duty and arm swing, by gait level walk0-walk3); a run carries the
// hands higher, arms bent (the owner, 12-02: the flames "stay in the center of the player where the flames would be if
// the player was idling" while walking or running)
const BOOM_GAIT = [{ Ss: 16, Sb: 8, Sf: 8, duty: 0.6, arm: 7, run: 0 }, { Ss: 12, Sb: 10, Sf: 8, duty: 0.42, arm: 6, run: 1 }, { Ss: 14, Sb: 13, Sf: 10, duty: 0.36, arm: 7, run: 1 }, { Ss: 16, Sb: 16, Sf: 11, duty: 0.32, arm: 8.5, run: 1 }];
export function boomGaitHand(pose, frame, right, out = [0, 0, 0]) {
  const G = BOOM_GAIT[+pose[4] || 0] || BOOM_GAIT[0], ph = ((frame % 6) + 6) % 6 / 6, q = (ph + (right ? 0.5 : 0)) % 1;
  // the leg on the hand's side: forward (+) or back (-) of the hips, through its stance and its swing
  let y;
  if (q < G.duty) y = G.Ss * (0.5 - q / G.duty);   // (planted: carried back under the body)
  else {   // (swung forward again: a run's foot first goes up behind, then reaches out - people.js gait's swing path)
    const u = (q - G.duty) / (1 - G.duty), K = G.run ? [[0, -G.Ss / 2], [0.22, -G.Sb], [0.55, -G.Sb * 0.1], [0.8, G.Sf], [1, G.Ss / 2]] : [[0, -G.Ss / 2], [1, G.Ss / 2]];
    let i = 1; while (i < K.length - 1 && u > K[i][0]) i++;
    y = K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (u - K[i - 1][0]) / (K[i][0] - K[i - 1][0]);
  }
  const sw = Math.max(-1.2, Math.min(1.2, -y / (G.run ? (G.Sb + G.Sf) / 2 : G.Ss / 2))) * G.arm;
  const I = BOOM_HANDS.idle;
  out[0] = I[0] + sw; out[1] = G.run ? I[1] - 1 : I[1]; out[2] = G.run ? I[2] + 5 + Math.max(0, sw) * 0.8 : I[2] + Math.abs(sw) * 0.25;
  return out;
}
import { flagPose, flagWind, flagSprite, FLAG_LIFTS, FLAG_DIRS, FLAG_FRAMES, umbrellaStyle, umbrellaSprite, umbrellaShape, parachuteSprite, fountainSprite, FOUNTAIN_FRAMES, FOUNTAIN_S, partSprite, handGlow } from './liveart.js';   // (flags in the wind, umbrellas' canopies, fountains' water)
const PLASMA_I = WEAPONS.plasma.i;   // (the plasma blade: its light in the hand, _lights)

export { DECK_Z };
const TAU = Math.PI * 2;
// the art's chunk grid over the world's frame (the map's m.frame, a window's too): [chunks across, chunks down]
export const artGrid = (M) => [Math.ceil(M.frame.w * TILE / CHUNK), Math.ceil(M.frame.h * TILE / CHUNK)];
// per quality tier (Low/Xbox, Medium, High, Ultra): chunk cache, lights, vehicle headings, uploads a frame
// syncMs: how long a frame may spend making sprites on this thread (people and small things)
// results: bakes back from the workers that may wait for an upload (2.3 MB each), so the road ahead keeps baking while
// the slots fill
// upMs: the time a frame may spend on texture uploads past its first (perf 10-26: upBudget)
const TIERS = [
  { chunks: 16, lights: 16, N: 16, chunkUp: 1, sprUp: 8, convert: 3, sprJobs: 12, syncMs: 2.5, results: 6, upMs: 3 },
  { chunks: 20, lights: 32, N: 32, chunkUp: 1, sprUp: 10, convert: 4, sprJobs: 16, syncMs: 3.5, results: 8, upMs: 4 },
  { chunks: 24, lights: 64, N: 32, chunkUp: 2, sprUp: 12, convert: 5, sprJobs: 24, syncMs: 4.5, results: 10, upMs: 5 },
  { chunks: 32, lights: 96, N: 64, chunkUp: 2, sprUp: 14, convert: 6, sprJobs: 32, syncMs: 6, results: 12, upMs: 6 },
];
// (perf 10-26) WARM_MS: the budgets behind the loading screen; OWN_MS: your figure made here (else by the workers first
// in line, unless you have none yet); GEN_MS: generated sprites a frame. A person here: ~7 ms desktop, 15-40 phone
const WARM_MS = 40, OWN_MS = 8, GEN_MS = 4;
// A phone's lighter crowd (this.lite; 12-07 - the owner's Pixel 7 Pro made 36-50 sprites a second standing on a pavement,
// both sprite workers flat out, a hundred sprites a person in a minute and a half): someone else's heading is drawn
// once held 0.15 s (a turn's in-between headings ask for nothing), standing still they neither breathe nor blink, a
// figure with empty hands facing west is the mirror image of one facing east (MIRROR: the heading whose sprite is
// drawn, flipped when it isn't the heading itself), a car asks ahead only for the next heading the way it turns and has no sprites of its own with the brake or reversing lamps lit, and
// what's off screen is readied over LITE_RING px round the view, not 520 (the way you go still stretched). ?crowd=full: all of it.
const MIRROR = [0, 1, 2, 3, 4, 3, 2, 1], LITE_RING = 140;   // (a figure's headings: 0 facing you, round by the west to 4 its back, 5-7 the east side)
// ...and of a stride's six frames four are drawn (a foot down, legs passing, the other foot down, passing), two while
// the view moves at a car's pace (LITE_FAST px/s: nobody watches a stride from a moving car)
const STRIDE4 = [0, 1, 1, 3, 4, 4], STRIDE2 = [0, 0, 0, 3, 3, 3], LITE_FAST = 240;
export const upBudget = (spent, est, budget, first) => first || spent + est <= budget;
const LOWMEM_CHUNKS = 10;
const MARGIN = 420;        // world px baked round the view (shadows fall in from beyond its edge)
const PEEK_AGAIN_MS = 2500; // a chunk the view needs that the server didn't have yet: looked for again this often (_chunks)
const JUMP_UP = 4;          // chunks uploaded a frame just after a jump, until the screen is drawn (_chunks)
const TOWN = new Set(['towers', 'commercial', 'civic', 'nightlife', 'redlight', 'industrial', 'factory', 'harbor', 'apartments', 'southside', 'oldtown', 'arts']);
const BAG_TINT = [0.86, 0.92, 1.0];  // a plastic bag: a paper sheet tinted cool
const CHAR_TINT = [0.32, 0.27, 0.25]; // a fire arrow burnt out (a deflected one dropped: _arrowDrop)
const CHAR_PED = [0.2, 0.18, 0.17], SINGED = [0.72, 0.66, 0.62];   // (someone burned to death; just put out: _ped)
const GRAZERS = new Set(['deer', 'rabbit', 'cow', 'sheep', 'horse', 'goat']); // animals.js kinds that graze when still
const LYING = new Set(['down', 'dead', 'deadF', 'deadS', 'downF', 'downB', 'crawl', 'hood']); // people flat on the ground (main.js pedLook)
const WILD_IDLE = new Set(['coyote', 'raccoon', 'pig']);                     // ...and wild ones that just stand (a pet sits)
const snapTo = (v, ap) => Math.round(v / ap) * ap;   // (an offset in whole art pixels)
// a flying bird's wingspan (px) for its shadow (_flyShadow); and the shadow itself: seen from above, head along +x - the
// body, the tail's fan, the wings swept back and narrowing to the tips; w 0 spread, 1 half up, 2 tucked in (a dive)
const SPAN = { quail: 14, pheasant: 18, turkey: 26, duck: 20, goose: 32, heron: 40, osprey: 32, eagle: 44 };
function birdShadow(s, w) {
  const hw = s / 2 * [1, 0.62, 0.3][w], L = Math.max(6, s * 0.42), W = Math.ceil(Math.max(hw, L / 2)) * 2 + 4, G = gbuf(W, W, W >> 1, W >> 1), c = W / 2, rgb = [14, 16, 24];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = i + 0.5 - c, y = Math.abs(j + 0.5 - c), t = y / Math.max(1, hw);
    const body = (x / (L / 2)) ** 2 + (y / Math.max(1.5, s * 0.06)) ** 2 < 1;
    const tail = x < -L * 0.3 && x > -L * 0.62 && y < 1 + (-L * 0.3 - x) * 0.45;
    const cw = s * 0.21 * (1 - 0.55 * t), sx = -y * 0.2 * (w ? 0.5 : 1);
    const wing = t < 1 && x > sx - cw * 0.55 && x < sx + cw * 0.45;
    if (body || tail || wing) put(G, i, j, rgb, 0, UP_N, F_GROUND);
  }
  return G;
}
// something small up in the air (a ball in flight, a thrown grenade): a round shadow on the ground below it, s px across -
// the one rule for anything in the air (the pre-beta list C, "Shadows"; birds and leaping fish draw their own shapes)
function blobShadow(s) {
  const W = s + 2, G = gbuf(W, W, W >> 1, W >> 1), c = W / 2, rx = s / 2, ry = s / 2 * 0.62, rgb = [14, 16, 24];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = (i + 0.5 - c) / rx, y = (j + 0.5 - c) / ry; if (x * x + y * y < 1) put(G, i, j, rgb, 0, UP_N, F_GROUND); }
  return G;
}
// a happy pet's hops (px up): quick little bounces, a beat between them, each pet in its own time
const petHop = (t, id) => { const k = (t * 2.4 + id * 0.37) % 1; return k < 0.55 ? Math.sin(Math.PI * k / 0.55) * 7 : 0; };
// A wild animal's pose (actors.js ANIMAL_FRAMES) from what the server says it's doing (shared/fauna.js APOSE, the
// snapshot's extra byte) and how fast it's going: flying, swimming (a sea otter floats on its back), up a trunk,
// reared, charging, stalking low, bedded down, head down feeding, head up and alert; else by its speed. Dead: on its
// side (a bird with a wing out).
const BEARS = new Set(['blackbear', 'grizzly']), CATS = new Set(['cougar', 'bobcat']);
// how high a bird of prey is drawn above its shadow (px): soaring high, carrying its catch off lower, stooping down at it
const HIGH = { soar: 74, carryfish: 46, carrygame: 46, stoop: 20 };
// the art kind of an animal ('pet:<kind>' on the wire): a covey's two adult quail (a pair of mallards) spawn one after
// the other, so the odd id is drawn as the hen (birds.js ':f') and the even one as the cock (the drake)
const HENS = new Set(['quail', 'duck']);
const petKind = (p) => { const k = p.d.ar.slice(4); return HENS.has(k) && (p.id & 1) ? `${k}:f` : k; };
function wildPose(p, S2, base, sp, now, M) {
  if (p.flags & PF.DEAD) return 'dead';
  if (base === 'shark') { const a = (p.extra || 0) & 31; return a === APOSE.pounce ? 'pounce' : a === APOSE.dive ? 'dive' : a === APOSE.attack ? 'swipe' : 'swim'; }   // (a great white: its fin through the water; gone under - its shape alone; breaching, jaws open - sharks.js; animals.js sharkModel)
  if (p.flags & PF.DOWN) return 'fall';   // (knocked off its feet: on its side, the legs going - AN7)
  if (p.hitAt !== undefined && now - p.hitAt < 0.3 && !S2.bird) return 'hit';   // (the flinch as the hit lands - AN7)
  const ap = (p.extra || 0) & 31;
  if (ap === APOSE.fly) return 'fly';
  // the hunt (Nature-A2): a bird of prey up soaring, stooping, carrying off its catch, in the water after a fish; a heron
  // on the bank or in the shallows - poised, stalking, striking, a fish in its bill; a bear's grab and its salmon (in the
  // white water under a falls); a fox's leap into the long grass and its mouse
  if (S2.soars) { if (ap === APOSE.soar) return 'soar'; if (ap === APOSE.stoop) return 'stoop'; if (ap === APOSE.carryFish) return 'carryfish'; if (ap === APOSE.carryGame) return 'carrygame'; if (ap === APOSE.dive) return 'plunge'; }
  if (S2.wader) {
    const wd = !!p.swim;
    if (ap === APOSE.strike) return wd ? 'wstrike' : 'strike';
    if (ap === APOSE.fish) return wd ? 'wfish' : 'fishbill';
    if (ap === APOSE.stalk) return sp > 6 ? (wd ? 'wade' : 'stalk') : wd ? 'wpoised' : 'poised';
    if (wd) return sp > 6 ? 'wade' : 'wstand';
  }
  if (ap === APOSE.strike) return p.swim ? 'wadeswipe' : 'swipe';
  if (ap === APOSE.fish) return p.swim && !S2.swims ? 'wadecatch' : 'catch';
  if (ap === APOSE.pounce) return 'pounce';
  if (p.swim && !S2.bird && !S2.swims && M && shallows(M, p.rx, p.ry)) return ap === APOSE.drink && sp <= 12 ? 'wadedrink' : 'wade';   // (AN5: a deer, a moose in the shallows - the legs in the water to the knees)
  if (p.swim && ap === APOSE.dive && !S2.bird) return 'dive';   // (AN5: going under, the tail up)
  if (p.swim && S2.bird && ap === APOSE.dabble && sp <= 12) return 'dabble';   // (a duck up-ended, feeding)
  if (p.swim) return base === 'seaotter' && (ap === APOSE.float || sp < 25) ? 'float' : 'swim';
  switch (ap) {
    case APOSE.climb: return 'climb';
    case APOSE.attack: if (BEARS.has(base)) return sp > 30 ? 'run' : 'swipe';   // (AN2: at you, a forepaw raking)
      if (CATS.has(base) && sp > 30) return 'pounce';   // (AN4: a cat springs)
    // falls through
    case APOSE.rear: return BEARS.has(base) ? 'rear' : sp > 30 ? 'run' : 'alert';
    case APOSE.charge: return 'run';
    case APOSE.stalk: return sp > 6 ? 'stalk' : 'crouch';   // (AN4: still, crouched to spring, the tail twitching)
    case APOSE.rest: return S2.bird ? 'idle' : p.hp < 0.5 ? 'down' : 'lie';   // (badly hurt: bedded down wounded, the head on the ground - AN7)
    case APOSE.sit: return S2.bird ? 'idle' : 'sit';
    case APOSE.drink: if (sp <= 12 && !S2.bird) return 'drink';   // (AN5: the forelegs splayed, the head down to the water)
    // falls through
    case APOSE.eat: if (sp <= 12 && S2.diet === 'fish') return 'eatfish';   // (AN5: an otter on the bank with its catch)
    // falls through
    case APOSE.graze: case APOSE.gnaw: case APOSE.peck: return sp > 12 ? 'walk' : S2.bird ? 'peck' : 'graze';
    case APOSE.call: if (base === 'turkey' && sp <= 12) return 'strut';   // (AN2: a tom's display, the fan up)
    // falls through
    case APOSE.alert: case APOSE.warn: case APOSE.flinch: return sp > 12 ? 'walk' : 'alert';
    default: return sp > 12 && p.hp < 0.5 && !S2.bird ? 'limp' : sp > 70 ? 'run' : sp > 12 ? 'walk' : 'idle';   // (badly hurt: limping on a foreleg held up - AN7; server: the limp)
  }
}
// the shallows: water (not the deep) with land within a stride of it
const shallows = (M, x, y) => M.tileAtPx(x, y) === TT.WATER && [[22, 0], [-22, 0], [0, 22], [0, -22]].some(([dx, dy]) => WATER_T[M.tileAtPx(x + dx, y + dy)] !== 1);
const UP_N = [128, 128, 255, 255], FACE_N = [128, 196, 230, 255]; // flat ground; an upright figure facing the camera
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Which chunks to bake, and in what order (lower runs sooner): need - the view plus the scene's margins, by distance
// (on the move the margins wait: 2000 + MARGIN_S * 1000 + distance); bake - then the sweep ahead at (vx, vy): every
// chunk the view passes over in the next 1.5 s + 1 s per 250 px/s (at most SWEEP_MAX), 2000 + ms until in view; then
// a ring of MARGIN (6000 + distance), not behind you when moving. Returns those in view within SOON_S, soonest first.
const SWEEP_MAX = 6, SOON_S = 1.5, MARGIN_S = 1.2;
export function planBake(need, bake, view, vx, vy, reach, out = [], grid = [Infinity, Infinity]) {   // grid: artGrid(map)
  out.length = 0;
  const [CX, CY] = grid;
  const camX = view.cx, camY = view.cy, gx = view.gx || 0, gy = view.gy || 0;
  const span = (a0, a1, b0, b1, v) => (v > 1e-3 ? [(a0 - b1) / v, (a1 - b0) / v] : v < -1e-3 ? [(a1 - b0) / v, (a0 - b1) / v] : a1 > b0 && a0 < b1 ? [-Infinity, Infinity] : null);
  // reach: the scene's margins round the view [left, top, right, bottom] (the shadow reach is on the sun's side
  // only), or one number for all sides (+64 on top)
  const m = Array.isArray(reach) ? reach : [reach, reach + 64, reach, reach];
  const R0 = view.x0 - m[0], R1 = view.y0 - m[1], R2 = view.x1 + m[2], R3 = view.y1 + m[3];
  const range = (a, b, n) => [Math.max(0, Math.floor(a / CHUNK)), Math.min(n - 1, Math.floor(b / CHUNK))];
  let [cx0, cx1] = range(R0, R2, CX), [cy0, cy1] = range(R1, R3, CY);
  const speed = Math.hypot(vx, vy), moving = speed > 300;
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const k = cy * 1000 + cx, d = Math.hypot((cx + 0.5) * CHUNK - camX, (cy + 0.5) * CHUNK - camY);
    const seen = (cx + 1) * CHUNK > view.x0 && cx * CHUNK < view.x1 && (cy + 1) * CHUNK > view.y0 && cy * CHUNK < view.y1;
    need.set(k, d); bake.set(k, moving && !seen ? 2000 + MARGIN_S * 1000 + d : d);
  }
  if (speed > 60) {
    const T = Math.min(SWEEP_MAX, 1.5 + speed / 250), S0 = R0 - gx, S1 = R1 - gy, S2 = R2 + gx, S3 = R3 + gy;
    [cx0, cx1] = range(Math.min(S0, S0 + vx * T), Math.max(S2, S2 + vx * T), CX);
    [cy0, cy1] = range(Math.min(S1, S1 + vy * T), Math.max(S3, S3 + vy * T), CY);
    const soon = [];
    for (let cy = cy0; cy <= cy1; cy++) {
      const sy = span(cy * CHUNK, (cy + 1) * CHUNK, S1, S3, vy);
      if (!sy) continue;
      for (let cx = cx0; cx <= cx1; cx++) {
        const sx = span(cx * CHUNK, (cx + 1) * CHUNK, S0, S2, vx);
        if (!sx) continue;
        const lo = Math.max(0, sx[0], sy[0]), hi = Math.min(T, sx[1], sy[1]);
        if (lo > hi) continue;
        // (within a row coming into view at once, the middle first: the edges of the screen matter least)
        const lat = Math.abs(((cx + 0.5) * CHUNK - camX) * vy - ((cy + 0.5) * CHUNK - camY) * vx) / speed;
        const k = cy * 1000 + cx, p = 2000 + lo * 1000 + lat * 0.12, cur = bake.get(k);
        if (cur === undefined || p < cur) bake.set(k, p);
        if (!need.has(k) && lo < SOON_S) soon.push([lo, k]);
      }
    }
    soon.sort((a, b) => a[0] - b[0]);
    for (const s of soon) out.push(s[1]);
  }
  if (speed < 450) {
    const ux = speed > 1 ? vx / speed : 0, uy = speed > 1 ? vy / speed : 0;
    [cx0, cx1] = range(view.x0 - MARGIN, view.x1 + MARGIN, CX);
    [cy0, cy1] = range(view.y0 - MARGIN, view.y1 + MARGIN, CY);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const k = cy * 1000 + cx;
      if (bake.has(k)) continue;
      const dx = (cx + 0.5) * CHUNK - camX, dy = (cy + 0.5) * CHUNK - camY;
      if (speed > 150 && dx * ux + dy * uy < -CHUNK * 0.5) continue; // behind you
      bake.set(k, 6000 + Math.hypot(dx, dy));
    }
  }
  return out;
}

// The frame's lights: the best n moved to the front of L (in place; returns n) - the strongest and nearest (s) up to cap, but the
// moving ones (mv: the vehicles' headlights, tail lights, sirens) are sure of MOVE_SHARE of it before the rest fill it -
// a street full of neon never puts out the cars' lamps.
export const MOVE_SHARE = 0.25;
// (no sort: an insertion into the best cap kept - the cap is small - so nothing is allocated per frame; the kept ones
// end up first in L, in no order: the engine orders its own)
const PK_I = new Int32Array(256), PK_S = new Float64Array(256), PM_I = new Int32Array(64), PM_S = new Float64Array(64);
let pkStamp = 0;
function topInto(I, S, cap, m, i, s) {
  if (m === cap && s <= S[m - 1]) return m;
  let j = m < cap ? m++ : m - 1;
  while (j > 0 && S[j - 1] < s) { S[j] = S[j - 1]; I[j] = I[j - 1]; j--; }
  S[j] = s; I[j] = i;
  return m;
}
export function pickLights(L, cap) {
  const n = L.length;
  if (n <= cap) return n;
  cap = Math.min(cap, PK_I.length);
  let m = 0;
  for (let i = 0; i < n; i++) m = topInto(PK_I, PK_S, cap, m, i, L[i].s);
  const res = Math.min(PM_I.length, Math.ceil(cap * MOVE_SHARE));
  let mv = 0;
  for (let k = 0; k < m; k++) if (L[PK_I[k]].mv) mv++;
  const st = ++pkStamp;
  for (let k = 0; k < m; k++) L[PK_I[k]]._pk = st;
  if (mv < res) {
    // (short of the share: the best moving ones not kept, in for the weakest of the rest)
    let q = 0;
    for (let i = 0; i < n; i++) if (L[i].mv && L[i]._pk !== st) q = topInto(PM_I, PM_S, res - mv, q, i, L[i].s);
    for (let j = 0, k = m - 1; j < q && k >= 0; j++) {
      while (k >= 0 && L[PK_I[k]].mv) k--;
      if (k < 0) break;
      L[PK_I[k]]._pk = 0; L[PM_I[j]]._pk = st; PK_I[k] = PM_I[j]; k--;
    }
  }
  let w = 0;
  for (let i = 0; i < n; i++) if (L[i]._pk === st) { const t = L[i]; L[i] = L[w]; L[w] = t; w++; }
  return w;
}

export function qualityOf(gfx, lowMem) {
  if (lowMem) return 0;
  const named = { low: 0, medium: 1, high: 2, ultra: 3 }[gfx.preset];
  if (named !== undefined) return named;
  return gfx.lighting >= 2 ? (gfx.resolution >= 2 ? 3 : 2) : gfx.lighting;
}

// WorldData: the client's CityMap as plain data for the workers (functions can't be cloned)
export function worldData(map) {
  const o = {};
  for (const k of Object.keys(map)) if (typeof map[k] !== 'function') o[k] = map[k];
  return o;
}

// ---- small raster helpers (the generated sprites: signal lenses, barrier arms, gates, umbrellas...) ----------
function gbuf(w, h, ax, ay) {
  const n = w * h;
  return { w, h, ax, ay, col: new Uint8ClampedArray(n * 4), nrm: new Uint8ClampedArray(n * 4), z: new Uint16Array(n), emi: new Uint8ClampedArray(n * 4), flag: new Uint8Array(n) };
}
function put(G, x, y, rgb, z, n = UP_N, flag = 0, e = 0) {
  if (x < 0 || y < 0 || x >= G.w || y >= G.h) return;
  const i = y * G.w + x, j = i * 4;
  G.col[j] = rgb[0]; G.col[j + 1] = rgb[1]; G.col[j + 2] = rgb[2]; G.col[j + 3] = 255;
  G.nrm[j] = n[0]; G.nrm[j + 1] = n[1]; G.nrm[j + 2] = n[2]; G.nrm[j + 3] = 255;
  G.z[i] = z; G.flag[i] = flag;
  if (e) { G.emi[j] = rgb[0]; G.emi[j + 1] = rgb[1]; G.emi[j + 2] = rgb[2]; G.emi[j + 3] = e; }
}
// a canvas's pixels as a sprite: alpha cut at half, a height per pixel from zf(x, y)
function fromCanvas(cv, ax, ay, zf, n = UP_N, flag = 0, out = null, oy = 0) {
  const w = cv.width, h = cv.height;
  const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const G = out || gbuf(w, h, ax, ay);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4;
    if (d[s + 3] < 128) continue;
    const yy = y + oy;
    if (yy < 0 || yy >= G.h) continue;
    const i = yy * G.w + x, j = i * 4;
    G.col[j] = d[s]; G.col[j + 1] = d[s + 1]; G.col[j + 2] = d[s + 2]; G.col[j + 3] = 255;
    G.nrm[j] = n[0]; G.nrm[j + 1] = n[1]; G.nrm[j + 2] = n[2]; G.nrm[j + 3] = 255;
    G.z[i] = zf(x, yy); G.flag[i] = flag;
  }
  return G;
}
const rgbCache = new Map();
function rgbOf(c) {
  let v = rgbCache.get(c);
  if (v) return v;
  if (c[0] === '#') { const n = parseInt(c.slice(1, 7), 16); v = [n >> 16, (n >> 8) & 255, n & 255]; }
  else { const m = c.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/); v = m ? [+m[1], +m[2], +m[3]] : [200, 200, 200]; }
  rgbCache.set(c, v);
  return v;
}
const quant = (a, N) => ((Math.round(a / TAU * N) % N) + N) % N;
// A train car's turns: twice a car's (64 on most screens, 128 on High). A coach 212 px long rounded to 32 turns snapped
// round a wide curve an 11-degree step at a time (10-16).
export const trainSteps = (N) => Math.min(128, N * 2);

// The giant redwoods' fade ids (statics.js TREE_FADE + the prop's index) and outlines: the half width (px) a tree covers
// in each 40 px of its height, foot up, measured from the art (redwoods.js giantRedwood). Faded only in front of you.
const TREE_FADE = 1e6, EL_FADE = 4e5, UP_Z = 24;   // (EL_FADE..TREE_FADE: the El's deck and the highway decks - statics.js; UP_Z: you are up on one, not under it)
const RW_OUTLINE = {
  giantL: [112, 80, 72, 64, 64, 64, 64, 64, 64, 104, 136, 144, 144, 136, 104, 88, 88, 80],
  gate: [124, 88, 80, 72, 72, 72, 72, 72, 72, 112, 144, 152, 152, 144, 112, 96, 96, 88, 80],   // (Giant's Gate: giantL a size up)
  giant: [80, 56, 56, 56, 48, 48, 48, 48, 104, 128, 128, 112, 88, 80, 72, 64],
  giantS: [64, 40, 40, 40, 40, 40, 40, 88, 104, 96, 80, 72, 56],
  redwood2: [24, 16, 80, 80, 72, 64, 56, 48, 16],
};
// the time-of-day keys of the presets (minutes after midnight), blended in between: a long dark night (20:26-05:05,
// lit by the lamps, windows and headlights), first light, sunrise, the day, golden hour, sunset and blue hour
// (v1's sky, render/atmos.js KEYS, keeps to the same times; the night part of the loop runs at 0.6 s a minute)
const INDOOR_NIGHT = 0.75, INDOOR_EASE = 4;   // (inside a walk-in at night: how far to the indoor light; how fast it eases, per second)
const SKY_KEYS = [[0, 'night'], [305, 'night'], [338, 'predawn'], [372, 'dawn'], [400, 'dawn'], [470, 'morning'], [600, 'noon'], [900, 'noon'], [1000, 'afternoon'],
  [1085, 'golden'], [1140, 'golden'], [1172, 'sunset'], [1198, 'dusk'], [1226, 'night'], [1440, 'night']];
// how far the light comes from the sun's own place (v1's sky) rather than the night preset's moon: eased over in
// the faint light before sunrise (05:15-05:47) and after blue hour (20:00-20:32)
const sunUp = (m) => smooth((m - 315) / 32) * (1 - smooth((m - 1200) / 32));
// how dark the hour is (0 day .. 1 night, without the weather): rain turns to a storm and fog to a night mist by it
const darkAt = (m) => (m < 720 ? 1 - smooth((m - 330) / 70) : smooth((m - 1180) / 45));
// v1 light colours (0-255) in the Lighter's 0..1
const C = {
  head: [1, 0.93, 0.76], tail: [1, 0.16, 0.12], red: [1, 0.18, 0.14], blue: [0.3, 0.5, 1], fire: [1, 0.55, 0.2], flash: [1, 0.9, 0.67],
  sodium: [1, 0.73, 0.43], window: [1, 0.77, 0.47], warm: [1, 0.8, 0.55], white: [0.92, 0.94, 1], moon: [0.6, 0.67, 1], cyan: [0.47, 0.9, 1],
  legend: [0.82, 0.9, 1], plasma: [0.42, 0.66, 1], bolt: [0.74, 0.82, 1], tunnel: [1, 0.84, 0.6],   // (tunnel: the subway's wall lamps - tunnel.js)
  rare: [0.35, 0.65, 1], epic: [0.78, 0.47, 1], gold: [1, 0.8, 0.38],   // the dropped backpacks' glows
};
const CUT_A = { cut: 'a' }, CUT_B = { cut: 'b' };   // (the plasma blade's two halves: peds.js pedSprite opt)
// the plasma blade in a colour of its owner's choosing (the descriptor's bc, shared/items.js BLADE_COLORS): the sprite's
// opt (peds.js recolours it; blue, 0, is none) and the light it gives off in the hand
const BLADE_OPT = BLADE_COLORS.map((_, i) => (i ? { bc: i } : undefined));
const BLADE_LIGHT = BLADE_COLORS.map((b, i) => (i ? hexRgb(b.c).map((v) => 0.2 + 0.8 * v / 255) : C.plasma));
// a rep of a workout (server workout.js: the descriptor's cv counts them): down for a moment at each, then back up
function repFrame(p, now) {
  if (p._cv !== p.d.cv) { p._cv = p.d.cv; p._cvAt = now; }
  return now - (p._cvAt ?? -9) < 0.45 ? 1 : 0;
}
const FIN_OPT = [undefined, { wf: 1 }, { wf: 2 }, { wf: 3 }];   // (a Master's finish on the weapon in hand: the descriptor's wf - art2/looks.js)
const bladeOpt = (p, wpn) => (!p.d || !wpn ? undefined : wpn === PLASMA_I ? BLADE_OPT[p.d.bc | 0] : FIN_OPT[p.d.wf | 0]);
// the depth a boat under a bridge is held to: over the water (ground, tested 4 px down) and a pier (4), under a deck (6)
const UNDER_Z = 1.5;
// signal lenses red, amber, green (v1's SIG_COL), and as light colours
const SIG_RGB = [[255, 59, 59], [255, 194, 61], [61, 220, 132]], SIG_RGB01 = SIG_RGB.map((c) => c.map((v) => v / 255));
const XARM_Z = 20, XPOST_H = 24;           // level crossing barrier: pivot height, post height
const XING0 = { d: 0, b: [0, 0] };

// (the 2D stand-in for the engine, ?art2stub, World v3's window swap and the debug line: hostextra.js, loaded when needed)
const extra = () => World2.extra || (World2.extra = import('./hostextra.js'));

// ---- the host -----------------------------------------------------------------------------------------------
// ---- walk-ins ahead, and the way out (10-16): a walk-in is drawn cut away (no roof, the shop floor) once its chunks
// are baked that way.
//   walkInSoon(S, sp)   the walk-in you're about to go into - one whose door is a few steps off, on foot; or, down, the
//                       hospital you'll wake up in - for World2._precut to bake cut away into the store ahead
//   exitHint            inside one while what's on screen of it isn't drawn cut away yet: which way the door is,
//                       under you, so you're not lost under the roof (hostextra.js: loaded with the loading screen)
// (fifteen tiles from its door: about three seconds at a run; 12-01)
export const WALKIN_SOON_PX = 480;
const WINDOW_PEOPLE = 0;   // (off: the owner, 12-27 - DEVLOG)

// Someone on a room's floor is seen only from in that room (a faded taller neighbour showed the Bench & Bar's barman on
// its wall, 11-28): not drawn unless it's you, you're in that room, or below ground.
export function hidInRoom(m, p, F, myId) {
  if (!m || F.sub || p.id === myId) return false;
  const b = walkInAtM(m, p.rx ?? p.x, p.ry ?? p.y);   // (the page's figures have rx / ry and no x: until 12-23 this hid nobody)
  return !!b && !(F.insideB && F.insideB.id === b.id);
}

function walkInAtM(m, x, y) {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (!m.inside(tx, ty)) return null;
  const t = m.tileAt(tx, ty);
  if (t !== TT.FLOOR && t !== TT.COUNTER) return null;
  const b = m.buildings[m.bld[m.idx(tx, ty)]];
  return b && b.walkIn ? b : null;
}

// (looked for every few frames)
export function walkInSoon(S, sp) {
  if ((S.wsT = (S.wsT || 0) + 1) % 8) return S.wsB || null;
  const m = S.map;
  let b = null;
  if (S.me && S.me.dead) {
    const id = (S.hud && S.hud.spawnPick) ?? S.me.spawnChoice, h = typeof id === 'string' && id.startsWith('h:') ? (m.hospitals || [])[Number(id.slice(2))] : null;
    if (h) b = walkInAtM(m, h.x, h.y);
  } else if (S.playing && S.pred && S.pred.kind === 'ped' && !(S.me && S.me.ride)) {   // (on foot: not every shop you drive past)
    let bd = WALKIN_SOON_PX;
    for (const id of m.walkIns || []) {
      const w = m.buildings[id];
      if (!w || !w.walkIn || sp.x < w.tx * TILE - bd || sp.x > (w.tx + w.tw) * TILE + bd || sp.y < w.ty * TILE - bd || sp.y > (w.ty + w.th) * TILE + bd) continue;
      for (const u of w.walkIn.units) { const d = Math.hypot((u.door.tx + u.door.w / 2) * TILE - sp.x, (u.door.ty + 0.5) * TILE - sp.y); if (d < bd) { bd = d; b = w; } }
    }
  }
  return (S.wsB = b);
}

// (shop symbols: shopMarks - full within SHOP_NEAR px of where you'd stand, gone by SHOP_FAR; not the ones that have
// marks of their own or aren't a door to walk into)
const SHOP_NEAR = 150, SHOP_FAR = 260, SHOP_SKIP = new Set(['home', 'atm', 'station', 'ride', 'race', 'farm', 'sar']);
// Where a walk-in's badge floats (wave A2, the 11-03 concept audit, gap 3): small, hung just under its door's lintel -
// never in the shop's sign, whose board sits on the shopfront from the window head up (client/art2/buildings.js
// storefront: a door 50 px tall, the board's foot 48 px up). (doorX, doorY): the door tile's middle, as shopMarks has it;
// the wall's foot is half a tile below. test/storeicons.test.js checks it against a baked front.
export const BADGE = { doorH: 50, drop: 13, size: 19 };   // (19: a little bigger again, still under the lintel - the owner, 11-14)
export function badgeAt(doorX, doorY) { const foot = doorY + TILE / 2; return { x: doorX, y: foot - BADGE.doorH + BADGE.drop, size: BADGE.size }; }
// A place's badge: a walk-in's under its door's lintel (door: its doorway's middle); a place at a building's front wall -
// served at the wall - under the lintel's height on that wall too, never up in the sign board over it (the owner, 11-16:
// a place's badge over a shop's name - the placement lint's signCovered); anything else 64 px over where you stand at it
export function badgeOf(m, p, door) {
  if (door) return badgeAt(door.x, door.y);
  const b = p.b !== undefined && p.b !== null && m.buildings ? m.buildings[p.b] : null;
  if (b && b.tw !== undefined) { const foot = (b.ty + b.th) * TILE; if (p.y >= foot - 4 && p.y <= foot + 1.5 * TILE && p.x >= b.tx * TILE && p.x <= (b.tx + b.tw) * TILE) return badgeAt(p.x, foot - TILE / 2); }
  return { x: p.x, y: p.y - 64, size: 24 };
}
// a hospital's badge is the red H on white, a clinic's the white cross on green (the owner, 2026-10-18: never the red
// cross); the names decide which, as the signs' do (client/art2/signfont.js tradeOf)
const glyphOf = (p, kinds) => (p.kind === 'hospital' && /HOSPITAL|MEDICAL CENTER/i.test(p.label || '') ? 'hosp' : kinds[p.kind]);
// The part of the world a walk-in's cut-away covers: round the building, and up the screen over it (its roof's height)
// (its sprites reach 2 px past its walls, 4 below its foot: statics.js ext)
export const CUT_PX = 1400, CUT_N = 6;   // (_cutsNear)
export function cutBoxOf(b) { return [b.tx * TILE - 4, b.ty * TILE - 360, (b.tx + b.tw) * TILE + 4, (b.ty + b.th) * TILE + 8]; }
// Does another building's picture lie over the room you are in (the owner, 11-17: "nothing drawn over a room you're in";
// the placement lint's interiorOverlap - 24 rooms with a taller building south of them drawn up over the floor)? r: its
// row of a chunk's buildings [index, x0, top, x1, bottom, foot] in world px; b: the walk-in. It does when it stands
// south of the room's back wall and its picture covers ROOM_OVER px of the floor each way. _fades then fades it.
export const ROOM_OVER = 16;
export function overRoom(r, b) {
  const W = b.walkIn && b.walkIn.x1 >= b.walkIn.x0 ? b.walkIn : null;   // (the room's own tiles - as the lint measures it - or the footprint)
  const X0 = (W ? W.x0 : b.tx) * TILE, Y0 = (W ? W.y0 : b.ty) * TILE, X1 = (W ? W.x1 + 1 : b.tx + b.tw) * TILE, Y1 = (W ? W.y1 + 1 : b.ty + b.th) * TILE;
  return r[0] !== b.id && r[5] > Y0 + TILE && Math.min(r[3], X1) - Math.max(r[1], X0) >= ROOM_OVER && Math.min(r[4], Y1) - Math.max(r[2], Y0) >= ROOM_OVER;
}
// A walk-in's bakes (lower goes first; the screen's: their distance, the store's looks d - 1e6, ahead 40000 up). entryPrio:
// inside, not drawn yet - under you, on screen, the rest - before all else. precutPrio: about to walk in - after the
// screen's own, before the ring.
export function entryPrio(under, onScreen, prio) { return (under ? -3e6 : onScreen ? -2.5e6 : -2e6) + Math.min(prio, 1e5); }
export function precutPrio(chunksAway) { return 900 + chunksAway * 50; }

export class World2 {
  // null when it can't run here; World2.lastWhy then says why
  static async create(o) {
    let E = null, L = null, why = '';
    World2.lastWhy = '';
    try { E = await import('./engine.js'); } catch (e) { why = 'the renderer could not load: ' + String((e && e.message) || e); }
    try { L = await import('./lightgame.js'); } catch { L = null; }
    const q = qualityOf(o.gfx, o.lowMem);
    let engine = null;
    if (/[?&]art2nogl\b/.test(location.search)) { World2.lastWhy = 'no WebGL2 (?art2nogl)'; return null; } // (testing: as if there were no WebGL2)
    // the art pixel: 2 world px (the 16-bit look); ?artpx=1 draws the art at full resolution (comparisons)
    const artPx = /[?&]artpx=1\b/.test(location.search) ? 1 : 2;
    if (E && E.Art2Engine) { try { engine = E.Art2Engine.create(o.canvas, { quality: q, lowMem: !!o.lowMem, artPx, halfLight: !!o.halfLight, moreChunks: !o.lowMem && ((typeof navigator !== 'undefined' && navigator.deviceMemory) || 0) >= 8 ? 6 : 0 }); } catch (e) { console.error('[art2] engine', e); engine = null; why = String((e && e.message) || e); } if (!engine) why = why || E.Art2Engine.lastWhy || ''; }
    if (!engine && /[?&]art2stub\b/.test(location.search)) { try { engine = new (await extra()).StubEngine(o.canvas); } catch (e) { console.error('[art2] stub', e); } }
    if (!engine) { World2.lastWhy = why || 'WebGL2 is not available'; console.warn('[art2] no engine:', World2.lastWhy); return null; }
    const w = new World2(o, engine, L, q);
    w.init();
    return w;
  }

  constructor(o, engine, L, q) {
    this.S = o.S; this.map = o.map; this.grid = artGrid(o.map); this.gfx = o.gfx; this.lowMem = !!o.lowMem; this.api = o.api; this.onFail = o.onFail || (() => {});
    this.worldKey = o.worldKey || null;            // the city is in this browser's copy under this key: the workers read it
    this.artKey = o.artKey || null;                // baked chunks are kept in the browser under this build of the art (chunkstore.js)
    this.cdn = o.artCdn || null;                   // the art from the server: where its baked chunks are (server/artcdn.js; worker.js)
    this.cityWorker = typeof o.cityWorker === 'function' ? o.cityWorker : null;   // (World v3's windows straight to the bake workers: pool.js linkWindows)
    this.E = engine; this.L = L; this.q = q; this.tier = TIERS[q];
    this.W = 0; this.H = 0; this.dpr = 1;
    this.prov = { ground: false, statics: false, actors: false, peds: false };
    this.A = null; this.Pd = null;                 // provider modules on this thread (sprite keys)
    this.pool = null; this.failed = false; this.lost = 0;
    this.chunkState = new Map();                   // cy*1000+cx -> { mode, gh, lights, live, blds } of an uploaded bake
    this.fallbacks = new Set();                    // chunks showing a placeholder (the tiles' colours)
    this.results = new Map();                      // job key -> { key, cx, cy, mode, r, prio } waiting for upload
    this.wantJobs = new Set(); this.wantChunks = new Map();
    this.chunkFails = new Map();                   // chunk -> { n, t }: bakes that failed, tried again from t (backing off)
    this.upQ = new Map();                          // sprites back from the workers, waiting for upload (key -> planes)
    this.badKeys = new Set(); this.badAt = 0;      // sprite keys a provider failed on (tried again now and then)
    this.warmQ = []; this.warmed = false;          // sprites asked for ahead of need (the little things everyone sees)
    this.critInfo = {}; this.fxInf = {}; this.projWarm = new Set();
    this.losses = [];                              // when the graphics memory was lost (visible page only)
    this.convBudget = 0; this.genBudget = 0; this.sprOut = 0; this.sprPrio = -1; this.syncLeft = 0;
    this.warming = false; this.missN = 0; this.miss = 0; this.est = { chunk: 3, spr: 0.3, ped: 4 };   // (warmth(); upBudget's averages, ms)
    this.bigMem = !this.lowMem && ((typeof navigator !== 'undefined' && navigator.deviceMemory) || 0) >= 8;
    this.lite = isPhone() && !(typeof location !== 'undefined' && /[?&]crowd=full\b/.test(location.search));
    this.fades = new Map();                        // building index -> 0..1 (eased round the player)
    this.glass = new Map();                        // a south-fronted walk-in's index -> its front's glass (_glass)
    this.phs = new Map();                          // placeholder canvases (chunk key -> canvas)
    this.cycles = new Map();                       // walk cycles asked for lately (key -> time)
    this.cvs = [];                                 // scratch canvases
    this.lights = []; this.lightPool = [];
    this.liveHeads = [];                           // signal heads lit this frame: head, lens index, ...
    this.fLights = []; this.nfL = 0;               // furniture lights this frame (crossing flashers)
    this.presetA = {}; this.presetB = {}; this.presetC = {};
    this.lampGrid = null;
    this.ver = new Map();                          // chunk -> bake version (raised when the world changes there)
    this.adapted = new WeakMap();
    this.t = { clonePrep: 0, post: 0, workerInit: 0, bakeN: 0, bakeSum: 0, bakeMax: 0, upChunkMs: 0, frameMs: 0, convMs: 0, syncMs: 0 };
    this.n = { chunkUp: 0, fbSet: 0, sprReq: 0, sprUp: 0, conv: 0, gen: 0, sync: 0, pre: 0, lights: 0, drawn: 0, bakeErr: 0, sprErr: 0 };
    this.ghOf = (cx, cy) => { const s = this.chunkState.get(cy * 1000 + cx); return s ? s.gh : null; };
    this.lastErr = '';
    this.part = {}; this.pt = 0;
    this.noBake = /[?&]art2nobake\b/.test(typeof location !== 'undefined' ? location.search : '');
    this.ready = true; // drawable at once: placeholders stand in until bakes land
    if (engine.onContextLost) engine.onContextLost((what) => this._contextLost(what));
    // (the server's low-detail picture for the stand-ins, and the look-ahead's plan: lowres.js)
    if (this.cdn) import('./lowres.js').then((m) => { this.LR = m; this.low = new m.LowRes(this); }, () => {});
    // the redwoods' canopy for the light (sunflecks, the beams through the gaps): once per map
    if (engine.setCanopy) { try { engine.setCanopy(canopyGrid(this.map)); } catch (e) { console.warn('[art2] canopy', e); } }
  }

  async init() {
    try {
      const t = performance.now();
      const [A, Pd] = await Promise.all([import('./actors.js').catch(() => null), import('./peds.js').catch(() => null)]);
      this.A = A; this.Pd = Pd;
      try { if (Pd && localStorage.getItem('cla.polish') !== '0') { await Pd.loadPolish(new URL('../peoplepolish.js', import.meta.url).href); Pd.usePolish(true); } } catch { /* off */ }
      if (A && A.artFrom) A.artFrom({ fleet: () => import('../fleet.js'), horse: () => import('../horse.js') });   // (the batch-4 fleet's models, the horse: when first needed - actors.js)
      this._loadMark('artmods', performance.now() - t);
    } catch { /* providers optional */ }
    if (this.failed) return;
    const t0 = performance.now();
    const M = worldData(this.map);
    this.t.clonePrep = performance.now() - t0;
    try {
      this.pool = takeWarmPool({ lowMem: this.lowMem, artPx: this.E.ap || 1 });
      const r = await this.pool.init(M, this.worldKey, { artKey: this.artKey, cdn: this.cdn });
      if (this.cityWorker && this.pool.linkWindows) this.pool.linkWindows(this.cityWorker());   // (World v3's next windows: straight from the city worker)
      this.resync(false);   // (what players changed in the world so far: a city read from the browser's copy has none of it)
      this.t.post = r.ms.post; this.t.workerInit = r.ms.init;
      this._providers(r.providers);
      this._loadMark('workers', r.ms.init);
      if (r.providers && r.providers.modsMs !== undefined) this._loadMark('workermods', r.providers.modsMs);
      if (r.providers && r.providers.readMs) this._loadMark('workerread', r.providers.readMs);
      this._loadMark('post', r.ms.post);
      console.info(`[art2] ${r.workers} bake worker(s) ready: send ${this.t.post.toFixed(0)} ms, init ${this.t.workerInit.toFixed(0)} ms; providers ${JSON.stringify(this.prov)}; caches ${JSON.stringify(this.pool.budget)} MB`);
    } catch (e) { console.error('[art2] worker pool', e); this.pool = null; }
    // without its workers nothing but people could be drawn: main.js starts the renderer again
    if (!this.failed && (!this.pool || this.pool.dead)) this._noWorkers();
    else this._startLane();
  }
  // the sprite lane (pool.js SPRITE_LANE): people's sprites, none made here (_now) once it's up; not lowMem, nor ?nolane
  _startLane() {
    if (this.lane || this.lowMem || this.failed || !this.prov.peds || typeof Worker === 'undefined' || (typeof location !== 'undefined' && /[?&]nolane\b/.test(location.search))) return;
    let L = null;
    try { L = new WorkerPool({ name: SPRITE_LANE.name, size: isPhone() ? SPRITE_LANE.phone : SPRITE_LANE.size, lowMem: false, artPx: this.E.ap || 1, budget: laneBudget(this.pool.budget) }); } catch (e) { console.warn('[art2] sprite lane', e); return; }
    this.lane = L;
    L.init(null, null, { noWorld: true }).then((r) => {
      if (this.failed || this.lane !== L) { L.dispose(); return; }
      if (!r || !r.providers || !r.providers.peds || L.dead) { console.warn('[art2] no sprite lane:', L.lastWhy || 'no people provider'); L.dispose(); this.lane = null; return; }
      this.laneOn = true;
    }, () => { if (this.lane === L) this.lane = null; L.dispose(); });
  }
  // the pool a sprite is asked of: people wanted now (prio < 0) and aircraft the lane's (a phone's two: all but props), the rest the bake workers'
  _sprPool(kind, prio) {
    const L = this.lane;
    if (L && this.laneOn && (kind === 'ped' ? prio < 0 || L.size > 1 : kind === 'air' || kind === 'airRotor' || (kind !== 'prop' && L.size > 1))) { if (!L.dead) return L; this.lane = null; this.laneOn = false; }
    return this.pool;
  }
  // the load timeline (main.js): the workers ready, the first chunk of art, the whole screen drawn - each once
  _loadMark(k, ms) {
    const seen = this.loadSeen || (this.loadSeen = new Set());
    if (seen.has(k)) return;
    seen.add(k);
    if (this.onLoad) this.onLoad(k, ms); else (this.loadQ || (this.loadQ = [])).push([k, ms]);
  }
  _providers(p) {
    p = p || {};
    this.prov = { ground: !!p.ground, statics: !!p.statics, actors: !!p.actors && !!this.A, peds: !!p.peds && !!this.Pd };
    this.provErrors = p.errors || {};
  }
  _noWorkers() { this.failed = true; this.ready = false; this.onFail('its background workers could not start'); }
  // Every worker gone and the pool given up on replacing them (pool.js): a new pool, with the world and what is
  // broken in it - the stand-ins show meanwhile. At most three times in five minutes; after that (false) the
  // renderer stops and main.js starts it again from scratch.
  _revivePool() {
    if (this.reviving) return true;
    const now = performance.now();
    this.revives = (this.revives || []).filter((t) => now - t < 300000);
    if (this.revives.length >= 3) return false;
    this.revives.push(now); this.reviving = true; this.n.revived = (this.n.revived || 0) + 1;
    const old = this.pool;
    this.pool = null;
    try { if (old) old.dispose(); } catch { /* gone */ }
    this.sprOut = 0; this.results.clear(); this.upQ.clear(); this.chunkFails.clear(); this.badKeys.clear();
    console.warn('[art2] the bake workers were lost - starting new ones', old ? old.lastWhy : '');
    let p = null;
    try { p = new WorkerPool({ lowMem: this.lowMem, artPx: this.E.ap || 1 }); } catch (e) { console.error('[art2] worker pool', e); this.reviving = false; return false; }
    this.workerMap = this.map;
    p.init(worldData(this.map), null, { artKey: this.artKey, cdn: this.cdn }).then((r) => {
      this.reviving = false;
      if (this.failed) { p.dispose(); return; }
      if (p.dead) { this.pool = p; return; } // (the next frame tries again, or gives up)
      this.pool = p;
      this._providers(r.providers);
      this.resync();
    }, () => { this.reviving = false; p.dispose(); this.pool = null; this._noWorkers(); });
    return true;
  }

  resize(W, H, dpr) { this.W = W; this.H = H; this.dpr = dpr; if (this.E.resize) this.E.resize(W, H, dpr); }

  // World v3's window moved (client/main.js swapWorld, docs/WORLD-V3.md 8.12): the map now, the rest - the workers' new
  // window, the chunks baked against the old one - as soon as hostextra.js is in (reworld; a few ms the first time)
  setMap(map, wid = 0) {
    const old = this.workerMap || this.map;
    this.workerMap = this.workerMap || old;
    this.map = map; this.grid = artGrid(map);
    this.lampGrid = null; this.lampG = null; this.poiG = null; this.seaK = null;
    this.tunMap = null;   // (the tunnel's chunks baked from the old window: kept on screen, baked again from this one - _tunnel)
    extra().then((X) => { if (!this.failed && this.map === map) X.reworld(this, map, this.workerMap || old, wid); }, (e) => console.error('[art2] setMap', e));
  }

  // engine.onContextLost: 'lost', 'restored' (everything must be uploaded again: has* answer false, and what
  // was waiting is dropped), 'failed' (the rebuild failed). Phones drop the graphics of a page in the
  // background (and sometimes when it comes back): that is not counted. Only losses while it is on screen,
  // three within three minutes, give up on the new renderer for the session.
  _contextLost(what = 'lost') {
    const now = performance.now();
    if (what === 'lost') {
      const seen = typeof document === 'undefined' || (!document.hidden && now - (World2.shownAt || 0) > 3000);
      if (seen) this.losses.push(now);
      this.lost++;
    }
    this.chunkState.clear(); this.fallbacks.clear(); this.results.clear(); this.upQ.clear();
    this.losses = this.losses.filter((t) => now - t < 180000);
    if (this.losses.length >= 3 || what === 'failed') { this.failed = true; this.ready = false; this.onFail(what === 'failed' ? 'the graphics could not be rebuilt' : 'the graphics memory kept running out'); }
  }

  dispose() {
    this.ready = false; this.failed = true;
    if (this.lane) { this.lane.dispose(); this.lane = null; this.laneOn = false; }
    if (typeof document !== 'undefined') { const el = document.getElementById('exithint'); if (el) el.classList.add('hidden'); }   // (the way-out note: nothing hides it once we're gone)
    if (this.pool) this.pool.dispose();
    try { this.E.dispose(); } catch { /* gone */ }
    this.chunkState.clear(); this.results.clear(); this.upQ.clear(); this.phs.clear(); this.fades.clear(); if (this.fadeP) this.fadeP.clear();
  }

  // ---- while another view draws the frame (riding through a tunnel: main.js v1Draws) -----------------------------
  // Nothing drawn, but the chunks along the train's line ahead are fetched and baked (_prebakeList), ready when it comes up.
  stream(F) {
    if (this.failed || this.q === undefined) return;
    if (this.pool && this.pool.dead && !this._revivePool()) return;
    const S = this.S, z = F.z || 1;
    this.F = F;
    this.camX = S.cam.x; this.camY = S.cam.y;
    const hw = this.W / 2 / z, hh = this.H / 2 / z;
    this.vx0 = this.camX - hw; this.vx1 = this.camX + hw; this.vy0 = this.camY - hh; this.vy1 = this.camY + hh;
    this._camVel(F);
    if (!this.streaming) {   // (the bakes the screen wanted on the way in are for a view no one sees now)
      this.streaming = true;
      this.wantChunks.clear();
      if (this.pool && !this.pool.dead) this.pool.cancelWhere((jk) => jk[0] === 'c' && jk[1] !== 'B' && jk[1] !== 'C');
    }
    this._fetchAhead(F); this._prebake(F);
  }

  // ---- the frame ---------------------------------------------------------------------------------------------
  frame(F) {
    if (this.failed) return;
    this.streaming = false;
    if (this.pool && this.pool.dead && !this._revivePool()) { this._noWorkers(); return; }
    const t0 = performance.now();
    const E = this.E, S = this.S, z = F.z;
    this.F = F;
    const q = qualityOf(this.gfx, this.lowMem);
    if (q !== this.q) { this.q = q; this.tier = TIERS[q]; if (E.setQuality) E.setQuality(q); }
    // sprites snap to the art grid: the camera moves with the player's position rounded to it (plus the smooth
    // look-ahead) so the player stays steady on screen (engine.js integration notes)
    // (riding a train: where you're drawn - your car's spot on the grid plus your place in it, _ped - so the train and its
    // riders hold still on screen together: b2a)
    const ap = E.ap || 1, sp = F.sp, tc = F.myTrain >= 0 ? F.myCar : null, gx = tc ? tc.rx + snapTo(sp.x - tc.rx, ap) : Math.round(sp.x / ap) * ap, gy = tc ? tc.ry + snapTo(sp.y - tc.ry, ap) : Math.round(sp.y / ap) * ap;
    const camX = gx + (S.cam.x - sp.x) - F.shx / z, camY = gy + (S.cam.y - sp.y) - F.shy / z;
    const hw = this.W / 2 / z, hh = this.H / 2 / z;
    this.vx0 = camX - hw; this.vx1 = camX + hw; this.vy0 = camY - hh; this.vy1 = camY + hh;
    this.camX = camX; this.camY = camY;
    this.convBudget = this.tier.convert; this.genBudget = 48;
    // people made on this thread this frame: more while the workers are still starting, plenty behind the loading screen
    const wm = this.warming;
    this.syncLeft = wm ? WARM_MS : this.prov.peds ? this.tier.syncMs : Math.max(8, this.tier.syncMs * 2);
    this.genLeft = wm ? WARM_MS : GEN_MS; this.upMax = wm ? WARM_MS : this.tier.upMs; this.upSpent = 0; this.upFirst = true;
    this.miss = this.missN; this.missN = 0;   // (sprites drawn with nothing exact last frame: warmth)
    if (F.now - this.badAt > 20) { this.badKeys.clear(); this.badAt = F.now; } // (a failure may have been passing)
    const T = this.part, Tm = this.partMax ||= {}, mk = (k) => { const n = performance.now(), d = n - this.pt; T[k] = (T[k] || 0) * 0.9 + d * 0.1; if (d > (Tm[k] || 0)) Tm[k] = d; this.pt = n; };
    this.pt = t0;
    // (riding under the city: the tunnel's own chunks - art2/game/tunnel.js - the city's kept, the way ahead still baked)
    const sub = !!F.sub && !!this.TN;
    if (sub) this._tunnel(F); else { this.tunIn = false; this._chunks(F); }
    mk('chunks');
    if (!F.sub && !F.spec) F.nearB = F.insideB ? null : walkInSoon(S, F.sp);   // (a walk-in ahead: _precut)
    this._fetchAhead(F); if (!sub) this._precut(F); this._prebake(F); mk('prebake');
    const preset = sub ? this._tunnelPreset() : this._preset(F);
    const wet = Math.max(S.rainK || 0, (S.wx ? S.wx.wet : 0) * 0.8, this._slick(F, camX, camY));
    const flash = S.wx ? Math.min(1, S.wx.flash || 0) : 0, fog = F.sky.fog ? F.sky.fog.k : 0;
    // (viewW / viewH: the view in world px, what the scene covers)
    if (!sub) { this._fades(F, sp); this._bushes(F); this._push(F, sp); }
    // the wind the vegetation sways in (render/flora/wind.js, from the shared world clock); Settings' "Wind sway"
    // switch turns the swaying off
    E.swayOn = this.gfx.wind !== false;
    const Wd = this.windArr || (this.windArr = [0, 0, 1, 0]);
    Wd[0] = wind.strength; Wd[1] = wind.gust; Wd[2] = wind.dx; Wd[3] = wind.dy;
    // the sea's sparkle tonight (render/atmos.js bioAt: some nights, along some shores; the day from the server)
    const bio = S.bioForce || bioAt((S.day || 0) * DAY_LOOP_S + (S.loopTime || 0), F.sky.minutes, this.bioArr || (this.bioArr = [0, 0]));   // (S.bioForce: the debug menu's)
    if (E.beginFrame({ camX, camY, zoom: z, viewW: this.W / z, viewH: this.H / z, time: globalThis.__claArtTime ?? F.now, preset, wet: sub ? 0 : wet, quality: this.q, flash: sub ? 0 : flash, fog: sub ? 0 : fog, fades: this.fades, clear: this.clr || null, dry: sub ? null : this._dryOf(F), push: sub ? null : this.pushA, wind: Wd, gd: wind.gd, ft: wind.ft, air: wind.air, bio: sub ? null : bio, layer: sub ? this.TN.TUNNEL.layer : 0 }) === false) return;
    this.n.drawn = 0;
    mk('begin');
    this._uploadSprites(); mk('upload');
    if (!sub) {   // (none of the city's own life down in the tunnel)
      this._waterLife(F); mk('waterlife');
      // (the fields' rows first: drawn after, their looks - the ripe crop's, the stubble's - painted over the tracks
      // through them and the blood and the skids on them; decals don't write depth, so the last drawn wins)
      if (S.farmArt) S.farmArt.drawV2(this, F, gbuf, put);   // (the garden plots near you, the fields' rows: render/farmart.js)
      this._decals(F); this._wakeTrail(F); this._surf(F); mk('decals');
    }
    this._entities(F); mk('entities');
    this._prefetch(F); mk('prefetch');
    if (!sub) { this._furniture(F); mk('furniture'); }
    this._particles(F); mk('particles');
    if (sub) this._tunnelLights(F); else this._lights(F);
    mk('lights');
    E.endFrame(); mk('end');
    this.t.frameMs = this.t.frameMs * 0.9 + (performance.now() - t0) * 0.1;
    F.mark('art2');
  }

  // ---- the surf breaks' waves (art2/game/surfart.js: loaded the first time a break is near you - me.surf) ------------
  _surf(F) {
    const me = this.S.me && this.S.me.surf;
    if (!me || !me.b || !me.b.length) return;
    if (!this.SA) { if (!this.saP) this.saP = import('./surfart.js').then((m) => { this.SA = m; }, (e) => { console.warn('[art2] surf', e); setTimeout(() => { this.saP = null; }, 30e3); }); return; }
    const by = this.surfBy || (this.surfBy = new Map()), list = this.surfL || (this.surfL = []);
    list.length = 0;
    for (const r of me.b) { let B = by.get(r[0]); if (!B) by.set(r[0], (B = { id: r[0], x: r[1], y: r[2], nx: r[3], ny: r[4], half: r[5], ph: r[6], side: r[7] })); list.push(B); }
    this.SA.drawWaves(this, F, list, (this.S.renderTick || 0) * DT);
  }

  // ---- the subway's tunnel (art2/game/tunnel.js: loaded the first time anyone rides under the city) --------------------
  // Can this frame under the city be drawn as the tunnel? Not until its code is in: meanwhile the classic tunnel view
  // draws it (main.js), and this keeps the way ahead baking (stream).
  tunnelReady() {
    if (!this.E || !this.E.keepChunk) return false;   // (the ?art2stub test engine: no chunk layers - the classic tunnel view)
    if (this.TN) return true;
    if (!this.tnP) this.tnP = import('./tunnel.js').then((m) => { this.TN = m; }, (e) => { console.warn('[art2] tunnel', e); setTimeout(() => { this.tnP = null; }, 30e3); });
    return false;
  }
  // the tunnel's chunks round the view: what's there kept, the nearest one missing baked here (two a frame: a chunk
  // takes a few ms) - none where no tunnel runs (remembered per map); the bakes the city's view wanted on the way down
  // dropped (the way ahead still bakes: _prebake)
  _tunnel(F) {
    const E = this.E, TN = this.TN, L = TN.TUNNEL.layer, ap = E.ap || 2;
    this._camVel(F);
    if (!this.tunIn) {
      this.tunIn = true; this.wantChunks.clear();
      if (this.pool && !this.pool.dead) this.pool.cancelWhere((jk) => jk[0] === 'c' && jk[1] !== 'B' && jk[1] !== 'C');
    }
    // a new window of the world (setMap): the baked chunks stay and are baked again after the missing ones
    if (this.tunMap !== this.map) { this.tunMap = this.map; this.tunNone = new Set(); this.tunGen = (this.tunGen | 0) + 1; this.tunOf ||= new Map(); }
    const c0 = Math.floor((this.vx0 - 200) / CHUNK), c1 = Math.floor((this.vx1 + 200) / CHUNK), r0 = Math.floor((this.vy0 - 200) / CHUNK), r1 = Math.floor((this.vy1 + 260) / CHUNK);
    const want = [];
    for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
      const k = cy * 100000 + cx;
      if (this.tunNone.has(k)) continue;
      const have = E.hasChunk(cx, cy, L);
      if (have) { E.keepChunk(cx, cy, L); if (this.tunOf.get(k) === this.tunGen) continue; }
      want.push([cx, cy, k, Math.hypot((cx + 0.5) * CHUNK - this.camX, (cy + 0.5) * CHUNK - this.camY) + (have ? 1e7 : 0), have]);
    }
    if (E.reserveChunks) E.reserveChunks((c1 - c0 + 1) * (r1 - r0 + 1) + 1);
    want.sort((a, b) => a[3] - b[3]);
    let budget = isPhone() ? 1 : 2;   // (a chunk is some 15 ms here, a phone's three times that)
    for (const [cx, cy, k, , have] of want) {
      if (budget-- <= 0) break;
      const g = TN.bakeTunnel(this.map, cx, cy, ap, this.tunBuf);   // (one buffer baked into again: uploaded at once)
      if (g) this.tunBuf = g;
      if (!g) { this.tunNone.add(k); if (have) E.dropChunk(cx, cy, L); continue; }
      E.uploadChunk(cx, cy, g, L);
      this.tunOf.set(k, this.tunGen);
      this.n.chunkUp = (this.n.chunkUp || 0) + 1;
    }
  }
  // the tunnel's light: no sky, a little cold fill, the lamps do the rest (lightgame.js 'indoor' darkened)
  _tunnelPreset() {
    if (this.tunP) return this.tunP;
    const P = this.L && this.L.PRESETS_GAME, base = (P && (P.indoor || P.night)) || {};
    return (this.tunP = { ...base, sunCol: [0, 0, 0], ambSky: [0.07, 0.072, 0.095], ambGround: [0.055, 0.055, 0.068], shadowLen: 0, emiK: 1.25, bloomThr: 0.5, bloomK: 1.25, haze: 0.05, hazeCol: [0.12, 0.1, 0.08], vign: 0.7, sat: 1.05, contrast: 1.12, lift: [0.004, 0.004, 0.012], gain: [1.06, 1.0, 0.94], lampsOn: 1, wet: 0, rain: 0, fog: 0, motes: 0 });
  }
  // the tunnel's lamps (the nearest the tier's lights allow), the trains' lit coaches and headlamps, shots and blasts
  _tunnelLights(F) {
    const S = this.S, now = F.now;
    this.lights.length = 0;
    const x0 = this.vx0 - 220, x1 = this.vx1 + 220, y0 = this.vy0 - 220, y1 = this.vy1 + 300;
    for (const Lp of this.TN.tunnelLamps(this.map, x0, y0, x1, y1, this.tunLamps || (this.tunLamps = []))) this._light(Lp.x - Lp.nx * 6, Lp.y - Lp.ny * 6, this.TN.TUNNEL.lampZ, Lp.st ? 160 : 180, C.tunnel, Lp.st ? 1.8 : 1.9);
    for (const c of F.cars) {
      const def = TRAIN_CARS[c.d.c];
      if (!def) continue;
      this._light(c.rx, c.ry, 20, def.L * 0.75, C.window, 1.3);
      if (c.d.c === 0) this._light(c.rx + Math.cos(c.ra) * def.L / 2, c.ry + Math.sin(c.ra) * def.L / 2, 14, 520, C.head, 2.6, [c.ra, 0.36, 520]);
    }
    for (const f of S.flashes) {
      if (f.kind === 'boom') { const e = Math.min(1.6, f.t * 3.2); this._light(f.x, f.y, 30, f.r * 1.3, C.fire, 2.4 * e); }
      else this._light(f.x, f.y, 20, f.r || 150, C.flash, 2.2 * Math.min(1.4, f.t * 22));
    }
    void now;
    const out = this.lights;
    out.sort((a, b) => b.s - a.s);
    const n = Math.min(out.length, this.tier.lights);
    for (let i = 0; i < n; i++) this.E.addLight(out[i]);
    this.n.lights = n;
  }

  // ---- chunks ---------------------------------------------------------------------------------------------
  // need: what the engine draws this frame (a placeholder until its bake lands); bake: that, the road ahead, a ring (planBake)
  _chunks(F) {
    const E = this.E, S = this.S, tier = this.tier;
    const need = this.needChunks || (this.needChunks = new Map()), bake = this.wantChunks;
    need.clear(); bake.clear();
    const v = this._camVel(F), P = S.pred;
    if (this.low) this.low.want();
    this.hi = !!this.LR && !!P && !!P.air && this.LR.highAir(P.s.alt || 0, Math.hypot(v.x, v.y), this.hi);   // (high and fast: the low-detail ground, no bakes here)
    // the view the camera is easing toward (it zooms out with speed): the sweep uses the larger of the two
    const zt = Math.min(F.z, (S.cam && S.cam.tz) || F.z), grow = Math.max(0, (this.W / 2 / zt) - (this.W / 2 / F.z)), growY = Math.max(0, (this.H / 2 / zt) - (this.H / 2 / F.z));
    const soon = planBake(need, bake, { x0: this.vx0, y0: this.vy0, x1: this.vx1, y1: this.vy1, cx: this.camX, cy: this.camY, gx: grow, gy: growY }, v.x, v.y, E.margins || [36, 200, 300, 300][this.q], this.soonKeys || (this.soonKeys = []), this.grid);
    // the chunks coming into view within 1.5 s get their placeholder drawn ahead (one a frame), so a bake that is
    // late shows the simple version at once
    for (const k of soon) {
      const cx = k % 1000, cy = Math.floor(k / 1000);
      if (this.phs.has(k) || E.hasChunk(cx, cy)) continue;
      this._placeholder(cx, cy);
      break;
    }
    // standing in a walk-in shop: its chunks are baked cut away
    const cut = F.insideB ? F.insideB.id : -1;
    const cutBox = cut >= 0 ? cutBoxOf(F.insideB) : null;
    const modeOf = (cx, cy) => (cutBox && (cx + 1) * CHUNK > cutBox[0] && cx * CHUNK < cutBox[2] && (cy + 1) * CHUNK > cutBox[1] && cy * CHUNK < cutBox[3] ? cut : -1);
    const offSea = this._offSea();   // (past the map's edge: open sea)
    if (E.reserveChunks) E.reserveChunks(need.size + offSea + 1);
    // the placeholder where nothing baked is resident: at once for what is on screen, one a frame for the
    // margins
    let fbBudget = 1;
    for (const k of need.keys()) {
      const cx = k % 1000, cy = Math.floor(k / 1000);
      if (E.hasChunk(cx, cy) || this._fallback(cx, cy)) continue;
      const onScreen = (cx + 1) * CHUNK > this.vx0 && cx * CHUNK < this.vx1 && (cy + 1) * CHUNK > this.vy0 && cy * CHUNK < this.vy1;
      if (!onScreen && fbBudget-- <= 0) continue;
      // (a chunk of open sea - the bakes get to these last - waits as the sea's own stand-in, rolling with waves like
      // the sea past the map's edge, not a flat patch of blue: the user's 2026-10-08 report of the ocean "not loading")
      if (this._openSea(cx, cy)) E.setChunkFallback(cx, cy, this._seaStandIn(), F_GROUND | F_WATER);
      else E.setChunkFallback(cx, cy, this._placeholder(cx, cy));
      this.fallbacks.add(k); this.n.fbSet++;
    }
    const jobs = this.wantJobs; jobs.clear();
    const baking = !this.noBake && this.pool && !this.pool.dead && this.pool.ready && (this.prov.ground || this.prov.statics);
    // (inside a walk-in not drawn yet: its cut-away first - entryPrio)
    const inWait = cut >= 0 && !this.insideReady(F.insideB), me = F.sp || { x: this.camX, y: this.camY }, sx = Math.floor(me.x / CHUNK), sy = Math.floor(me.y / CHUNK);
    this.entering = inWait;
    const X = World2.X, srv = X && X.fromServer(this, F.now);   // (the server's art on: hostextra.js fromServer, cdnFirst)
    if (baking) {
      for (const [k, prio0] of bake) {
        const cx = k % 1000, cy = Math.floor(k / 1000), mode = modeOf(cx, cy);
        const prio = inWait && mode >= 0 ? entryPrio(cx === sx && cy === sy, need.has(k) && (cx + 1) * CHUNK > this.vx0 && cx * CHUNK < this.vx1 && (cy + 1) * CHUNK > this.vy0 && cy * CHUNK < this.vy1, prio0) : prio0;
        const st = this.chunkState.get(k), ver = this.ver.get(k) || 0;
        if (st && st.mode === mode && st.ver === ver && !st.preview && E.hasChunk(cx, cy)) continue;
        const fail = this.chunkFails.get(k);
        if ((fail && performance.now() < fail.t) || (this.hi && this.low.has(cx, cy))) continue;
        const jk = `c${cx},${cy},${mode},${ver}`;
        jobs.add(jk);
        if (this.results.has(jk) || this.pool.has(jk) || this.results.size >= (tier.results || 6)) continue;
        if (srv && mode < 0 && !ver && !(st && st.preview) && X.cdnFirst(this, k, need.has(k), prio)) continue;
        // (stepping in while the walk-in's pre-cut of this chunk is still baking: it's in the store in a moment - not baked
        // twice, the other workers kept for the chunks it hasn't done yet: _precut)
        if (mode >= 0 && this.pool.running && this.pool.running(`cC${cx},${cy},${mode},${this.q}`)) continue;
        const opt = { quality: this.q, seed: this.map.seed, lowMem: this.lowMem };
        if (mode >= 0) opt.cutaway = mode;
        // (it may come from - and go into - the browser's store of baked chunks: cut away round the building you're
        // in, it's kept as that; the worker adds what players changed there to the key)
        const ck = this.artKey ? `q${this.q}|a${this.E.ap || 1}|u1|${cx},${cy}${mode >= 0 ? `|c${mode}` : ''}` : null;
        this.pool.request(jk, 'bakeChunk', { cx, cy, opt, ck }, prio, (r, err) => this._baked(jk, k, cx, cy, mode, prio, r, err, ver));
      }
    }
    // a look in the browser's store of baked chunks first, for what the view needs and doesn't have: drawn at once,
    // and when it was kept with other props broken (exact: false) it stands in until its own bake lands
    if (baking && this.artKey) {
      // (1 asked, 2 answered; else the time to look again while the view needs it: docs/WORLD-V3.md 8.12.1)
      const peeks = this.peeks || (this.peeks = new Map()), tNow = performance.now();
      for (const [k, d] of need) {
        const cx = k % 1000, cy = Math.floor(k / 1000);
        if (E.hasChunk(cx, cy)) continue;
        const mode = modeOf(cx, cy), ver = this.ver.get(k) || 0, pk = `p${cx},${cy},${ver},${mode}`, st0 = peeks.get(pk);
        if (st0 === 1 || st0 === 2 || tNow < st0) continue;
        peeks.set(pk, 1);
        this.pool.request(pk, 'peekChunk', { cx, cy, q: this.q, ck: `q${this.q}|a${this.E.ap || 1}|u1|${cx},${cy}${mode >= 0 ? `|c${mode}` : ''}` }, d - 1e6, (r, err) => {
          if (err || !r || r.none || !r.g || this.failed) { peeks.set(pk, !err && this.cdn && !this.cdnOff && mode < 0 ? performance.now() + PEEK_AGAIN_MS : 2); return; }
          peeks.set(pk, 2);
          if (r.cdn) { this.n.cdn = (this.n.cdn || 0) + 1; this.t.cdnSum = (this.t.cdnSum || 0) + (r.dlMs || 0); }   // (the server's: worker.js)
          this.results.set(pk, { jk: pk, key: k, cx, cy, mode, r, prio: d - 1e6, ver, preview: !r.exact });
        });
      }
      // (waiting, or landed and not yet up; one asked for a chunk the view's left - a teleport's old place - called off, 12-04)
      for (const [pk, st] of peeks) { const c = pk.slice(1).split(','); if (this.results.has(pk) || (st === 1 && need.has(c[1] * 1000 + +c[0]))) jobs.add(pk); else if (st === 1) { peeks.delete(pk); this.pool.cancel(pk); } }
      if (peeks.size > 400) for (const [pk, st] of peeks) if (st !== 1 && !this.results.has(pk)) peeks.delete(pk);
    }
    if (this.pre) for (const jk of this.pre.out) jobs.add(jk);   // (baking ahead into the store: _prebake)
    if (this.pc) for (const jk of this.pc.out) jobs.add(jk);   // (and a walk-in's cut-away ahead: _precut)
    if (this.pool && !this.pool.dead) this.pool.cancelWhere((jk) => jk[0] === 'c' && !jobs.has(jk));
    for (const jk of this.results.keys()) if (!jobs.has(jk)) this.results.delete(jk); // landed too late to matter
    // the view's own chunks always have slots (engine.js reserveChunks: a view needing more than the quality's count -
    // zoomed out, a cinematic, an aircraft - took one on screen for another, and the art came and went, 11-23)
    if (E.reserveChunks) E.reserveChunks(need.size + 2, 'city');
    // the road ahead already resident (not on screen yet) is kept like what is drawn: the chunks left behind go first
    if (E.keepChunk) for (const k of bake.keys()) if (!need.has(k)) E.keepChunk(k % 1000, Math.floor(k / 1000));
    // uploads, nearest first: what is needed now; the rest into the slots not taken by what is wanted (a slot whose
    // chunk was left behind is free for the road ahead)
    if (this.results.size) {
      const ready = this.readyL || (this.readyL = []);
      ready.length = 0;
      for (const r of this.results.values()) ready.push(r);
      ready.sort((a, b) => a.prio - b.prio);
      const cap = E.chunkCap ? E.chunkCap() : this.lowMem ? Math.min(LOWMEM_CHUNKS, tier.chunks) : tier.chunks;
      let held = 0;
      if (E.chunkKeys) for (const ck of E.chunkKeys()) { const [x, y] = typeof ck === 'string' ? ck.split(',') : ck; if (bake.has(+y * 1000 + +x)) held++; }
      // (just after a jump - a teleport, a respawn - the screen is all stand-ins: up to JUMP_UP a frame until it's drawn,
      // not one or two - in a slow page, a frame a chunk was most of the wait. docs/WORLD-V3.md 8.12.1)
      const jmp = (!!this.jump && !this.jump.drawn && !this.jump.over) || !!this.entering;   // (all stand-ins, or entering: not held to the budget)
      let n = this.warming ? 2 * JUMP_UP : jmp ? Math.max(tier.chunkUp, JUMP_UP) : tier.chunkUp, free = Math.max(0, cap - held);
      for (const res of ready) {
        if (n <= 0 || (!jmp && !this._upOk('chunk'))) break;
        if (!need.has(res.key)) { if (free <= 0) continue; free--; }
        if (res.preview || res.jk[0] === 'p') {   // (a look in the store: never over the real bake, or after it)
          const st = this.chunkState.get(res.key);
          if (st && !st.preview && st.ver === res.ver && E.hasChunk(res.cx, res.cy)) { this.results.delete(res.jk); continue; }
        }
        // (walking in or out of a walk-in: its chunks swap between the street's picture and the cut-away one. The owner,
        // 11-22: "the inside view pops up"; 11-23: not the whole screen dimming either - "the interior/exterior art just
        // faded from one to the other". A chunk on screen that changes its cut swaps at once and dissolves from the old
        // picture to the new, pixel by pixel over XF_MS (engine.js uploadChunk xf), all of the building's chunks from one
        // start; nothing else on screen changes)
        const st0 = this.chunkState.get(res.key);
        let xf = 0;
        if ((st0 && !res.preview && st0.mode !== res.mode && (st0.mode >= 0 || res.mode >= 0) && E.hasChunk(res.cx, res.cy) && (res.cx + 1) * CHUNK > this.vx0 && res.cx * CHUNK < this.vx1 && (res.cy + 1) * CHUNK > this.vy0 && res.cy * CHUNK < this.vy1)) {
          const now = performance.now();
          if (!this.xfAt || now - this.xfAt > XF_MS) this.xfAt = now;
          xf = this.xfAt;
        }
        n--;
        const t = performance.now();
        let ok = false;
        try { const g = res.r.g; if (res.r.under) g.under = res.r.under; g.blds = res.r.blds || null; ok = E.uploadChunk(res.cx, res.cy, g, 0, xf) !== false; } catch (e) { console.error('[art2] uploadChunk', e); }
        this.results.delete(res.jk);
        if (!ok) continue;
        this.t.upChunkMs = performance.now() - t; this._upDone('chunk', this.t.upChunkMs);
        this.t.upMax = Math.max(this.t.upMax || 0, this.t.upChunkMs); this.t.upSum = (this.t.upSum || 0) + this.t.upChunkMs;
        this.chunkState.set(res.key, { mode: res.mode, ver: res.ver, preview: !!res.preview, gh: res.r.gh, lights: this._prepLights(res.r.lights || []), live: res.r.live || null, blds: res.r.blds && res.r.blds.length ? res.r.blds : null });
        if (res.r.kept) this.n.kept = (this.n.kept || 0) + 1;
        try { this._glass(res.cx, res.cy, res.r.g); } catch (e) { console.error('[art2] glass', e); }
        this.fallbacks.delete(res.key);
        this.n.chunkUp++;
        this._loadMark('art');
      }
    }
    // after a jump (a teleport, a respawn): how long until every chunk on screen was in the page (landed: drawn or
    // waiting to be), and until all were drawn, in how many frames (stats().jump; docs/WORLD-V3.md 8.12.1)
    const J = this.jump;
    if (J && !J.drawn && !J.over && performance.now() - J.t0 > 30000) J.over = true;   // (a chunk that won't bake: not counted on)
    if (J && !J.drawn && !J.over) {
      J.frames++;
      let landed = true, drawn = true;
      for (const k of need.keys()) {
        const cx = k % 1000, cy = Math.floor(k / 1000);
        if (!((cx + 1) * CHUNK > this.vx0 && cx * CHUNK < this.vx1 && (cy + 1) * CHUNK > this.vy0 && cy * CHUNK < this.vy1) || E.hasChunk(cx, cy)) continue;
        drawn = false;
        let has = false;
        for (const r of this.results.values()) if (r.key === k) { has = true; break; }
        if (!has) { landed = false; break; }
      }
      const ms = performance.now() - J.t0;
      if (landed && !J.landed) J.landed = Math.max(1, Math.round(ms));
      if (drawn) J.drawn = Math.max(1, Math.round(ms));
    }
    // how often a chunk on screen is still a stand-in once the game is under way (the perf report: main.js), and how
    // long the longest such stretch lasted - on the move (over 300 px/s) and overall
    if (baking && this.loadSeen && this.loadSeen.has('screen')) {
      let miss = false;
      for (const k of need.keys()) {
        const cx = k % 1000, cy = Math.floor(k / 1000);
        if ((cx + 1) * CHUNK > this.vx0 && cx * CHUNK < this.vx1 && (cy + 1) * CHUNK > this.vy0 && cy * CHUNK < this.vy1 && !E.hasChunk(cx, cy)) { miss = true; break; }
      }
      const L = this.late || (this.late = { frames: 0, of: 0, run: 0, max: 0, moving: 0, movingLate: 0 }), dt = Math.min(0.2, F.dt || 0.016), mv = Math.hypot(v.x, v.y) > 300;
      L.of++; if (mv) L.moving++;
      if (miss) { L.frames++; if (mv) L.movingLate++; L.run += dt; if (L.run > L.max) L.max = L.run; } else L.run = 0;
      L.now = miss && mv; L.miss = miss;
    } else if (this.late) this.late.miss = false;
    // (the load timeline: the first time nothing on screen is a stand-in any more)
    if (baking && !(this.loadSeen && this.loadSeen.has('screen'))) {
      let missing = 0;
      for (const k of need.keys()) {
        const cx = k % 1000, cy = Math.floor(k / 1000);
        if ((cx + 1) * CHUNK > this.vx0 && cx * CHUNK < this.vx1 && (cy + 1) * CHUNK > this.vy0 && cy * CHUNK < this.vy1 && !E.hasChunk(cx, cy)) missing++;
      }
      if (!missing && this.n.chunkUp) this._loadMark('screen');
    }
    // the engine keeps its chunk slots (least recently drawn goes first): forget what it let go
    if ((this.frameNo = (this.frameNo || 0) + 1) % 30 === 0) {
      for (const k of this.chunkState.keys()) {
        if (E.hasChunk(k % 1000, Math.floor(k / 1000))) continue;
        this.chunkState.delete(k);
        if (this.peeks) for (const pk of this.peeks.keys()) if (pk.startsWith(`p${k % 1000},${Math.floor(k / 1000)},`)) this.peeks.delete(pk);   // (back in view: a look in the store again)
      }
      for (const k of this.fallbacks) if (!this._fallback(k % 1000, Math.floor(k / 1000))) this.fallbacks.delete(k);
    }
  }
  // whether any of a hull's length (bow, middle, stern, and its foam just past each end) lies under a bridge deck
  _underDeck(x, y, a, L) {
    const M = this.map, c = Math.cos(a) * L * 0.5, s = Math.sin(a) * L * 0.5;
    // (a bridge's tiles, or water under the highway's deck; out to half a length past each end - the bow's foam collar
    // reaches ahead of the hull, and it drew on the deck while the hull was still clear of it: the owner, 12-01)
    for (let k = -3; k <= 3; k++) if (underDeckAt(M, x + c * k / 2, y + s * k / 2)) return true;
    return false;
  }

  // ---- baking ahead into the browser's store --------------------------------------------------------------
  // Nothing waiting for the screen: the chunks round you and ahead baked into the store (chunkstore.js), one worker kept
  // free, none while hidden or flying high (lowres.js); a walk-in you're about to enter (F.nearB) baked cut away (10-16).
  _precut(F) {
    const b = F.nearB, P = this.pool;
    if (!b || F.insideB || !this.artKey || this.noBake || !P || P.dead || !P.ready || !(this.prov.ground || this.prov.statics)) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    // (after the screen's own - a chunk on screen with nothing drawn - before the ring: precutPrio)
    const need = this.needChunks;
    if (need) for (const k of need.keys()) { const cx = k % 1000, cy = Math.floor(k / 1000); if ((cx + 1) * CHUNK > this.vx0 && cx * CHUNK < this.vx1 && (cy + 1) * CHUNK > this.vy0 && cy * CHUNK < this.vy1 && !this.E.hasChunk(cx, cy)) return; }
    const pc = this.pc || (this.pc = { kept: new Set(), out: new Set(), b: -1 }), q = this.q, [x0, y0, x1, y1] = cutBoxOf(b);
    const sx = Math.floor(F.sp.x / CHUNK), sy = Math.floor(F.sp.y / CHUNK);
    // (walking on past one shop to the next: what's still queued for the last is let go - one shop's at a time, not a
    // street's worth holding the workers while the screen's bakes wait)
    if (pc.b !== b.id) {
      const mine = `,${b.id},${q}`;
      P.cancelWhere((jk) => jk[0] === 'c' && jk[1] === 'C' && !jk.endsWith(mine));
      for (const jk of [...pc.out]) if (!jk.endsWith(mine)) pc.out.delete(jk);
      pc.b = b.id;
    }
    for (let cy = Math.floor(y0 / CHUNK); cy <= Math.floor((y1 - 1) / CHUNK); cy++) for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor((x1 - 1) / CHUNK); cx++) {
      const kk = `${q}:${cx},${cy}:${b.id}`, jk = `cC${cx},${cy},${b.id},${q}`;
      if (pc.out.has(jk) && !P.has(jk)) pc.out.delete(jk);   // (cancelled: asked again)
      if (pc.kept.has(kk) || pc.out.has(jk) || P.has(jk)) continue;
      pc.out.add(jk);
      P.request(jk, 'prebakeChunk', { cx, cy, opt: { quality: q, seed: this.map.seed, lowMem: this.lowMem, cutaway: b.id }, ck: `q${q}|a${this.E.ap || 1}|u1|${cx},${cy}|c${b.id}` }, precutPrio(Math.hypot(cx - sx, cy - sy)), (r, err) => {
        pc.out.delete(jk);
        if (err === 'no workers') return;
        pc.kept.add(kk);   // (kept now - or failed: not tried again this session)
      });
    }
  }
  // Shop symbols over the doors you're near (SI1): each place's icon within a few steps of you, on foot, over where you'd
  // go in, fading in and out; off in Settings. g: the overlay, in world coordinates; icon(g, name, x, y, size) and the
  // icons by kind: client/storeicons.js.
  shopMarks(g, F, icon, kinds) {
    const S = this.S, sp = F.sp, m = this.map, list = m.pois || [];
    if (!S.playing || !S.pred || S.pred.kind !== 'ped' || (S.me && S.me.dead) || F.insideB) return;
    const near = (this.marks ||= { at: -1, list: [] });
    if (F.now - near.at > 0.5) {   // (looked for twice a second: the places within reach - a walk-in's over its door, not its counter)
      near.at = F.now; near.list = [];
      const doors = new Map(), far = SHOP_FAR + 200;
      for (const id of m.walkIns || []) {
        const b = m.buildings[id];
        if (!b || !b.walkIn || Math.abs((b.tx + b.tw / 2) * TILE - sp.x) > far + b.tw * TILE || Math.abs((b.ty + b.th / 2) * TILE - sp.y) > far + b.th * TILE) continue;
        for (const u of b.walkIn.units) doors.set(u.poi, { x: (u.door.tx + u.door.w / 2) * TILE, y: (u.door.ty + 0.5) * TILE });
      }
      for (const p of list) {
        if (!p || !kinds[p.kind] || SHOP_SKIP.has(p.kind)) continue;
        const at = doors.get(p.id) || p;
        if (Math.abs(at.x - sp.x) < SHOP_FAR && Math.abs(at.y - sp.y) < SHOP_FAR) near.list.push({ x: at.x, y: at.y, kind: p.kind, glyph: glyphOf(p, kinds), door: at !== p, B: badgeOf(m, p, at !== p ? at : null) });
      }
    }
    for (const p of near.list) {
      const d = Math.hypot(p.x - sp.x, p.y - sp.y), k = d < SHOP_NEAR ? 1 : Math.max(0, 1 - (d - SHOP_NEAR) / (SHOP_FAR - SHOP_NEAR));
      if (k <= 0.02) continue;
      const B = p.B, y = B.y + Math.sin(F.now * 2.2 + p.x * 0.013) * (B.size < 24 ? 0.5 : 1.5);
      g.save();
      g.globalAlpha = k;
      icon(g, p.glyph, B.x, y, B.size);   // (the round gold-rimmed badge: client/storeicons.js)
      g.restore();
    }
  }
  // Inside a walk-in while its inside isn't on screen yet: the way out (hostextra.js exitHint; main.js calls it each frame)
  exitHint(F, on) { const X = World2.X; if (X) X.exitHint(this.S, F, on, (b) => this.insideReady(b)); else if (on && F.insideB) extra().then((m) => { World2.X = m; }, () => {}); }
  // Inside a walk-in: is what's on screen of it drawn cut away yet
  insideReady(b) {
    if (!b) return true;
    const [x0, y0, x1, y1] = cutBoxOf(b);
    for (let cy = Math.floor(y0 / CHUNK); cy <= Math.floor((y1 - 1) / CHUNK); cy++) for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor((x1 - 1) / CHUNK); cx++) {
      const k = cy * 1000 + cx;
      if (!this.wantChunks.has(k)) continue;
      const st = this.chunkState.get(k);
      if (!st || st.mode !== b.id || !this.E.hasChunk(cx, cy)) return false;
    }
    return true;
  }
  _prebake(F) {
    const P = this.pool;
    if (!this.artKey || this.lowMem || this.noBake || this.hi || !P || P.dead || !P.ready || !(this.prov.ground || this.prov.statics)) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const pre = this.pre || (this.pre = { list: [], at: -1e9, out: new Set(), kept: new Set(), cx: -99, cy: -99, n: 0, done: 0, had: 0 });
    if (P.waiting && P.waiting((k) => k[0] === 'c' && k[1] !== 'B') > 0) return;   // a bake for the screen or the road ahead waits
    for (const k of this.wantChunks.keys()) { const cx = k % 1000, cy = Math.floor(k / 1000); if (!this.E.hasChunk(cx, cy) && !this.results.has(`c${cx},${cy},-1,${this.ver.get(k) || 0}`)) return; }
    // (a phone: two at most - four workers and the sprite lane busy for minutes ran one hot, 11-06; the screen's take all)
    const room = Math.max(1, Math.min(isPhone() ? 2 : 99, (P.size || 1) - 1)) - pre.out.size;
    if (room <= 0) return;
    const now = F.now, pcx = Math.floor(this.camX / CHUNK), pcy = Math.floor(this.camY / CHUNK);
    if (now - pre.at > 1.5 || pcx !== pre.cx || pcy !== pre.cy) { pre.list = this._prebakeList(); pre.at = now; pre.cx = pcx; pre.cy = pcy; }
    // (the server's art on: only what it hasn't got - hostextra.js cdnFirst)
    const fa = this.fa, cand = World2.X && World2.X.fromServer(this, F.now) ? pre.list.filter((k) => fa && fa.missed && fa.missed.has(`${this.q}:${k}`)) : pre.list;
    let n = room;
    while (n > 0 && cand.length) {
      const k = cand.shift(), cx = k % 1000, cy = Math.floor(k / 1000), kk = `${this.q}:${k}`;
      if (pre.kept.has(kk) || this.E.hasChunk(cx, cy) || (this.ver.get(k) || 0)) continue;   // (kept, drawn, or changed by players)
      if (this.fa && this.fa.out.has(`f${cx},${cy},${this.q}`)) continue;   // (on its way from the server: _fetchAhead)
      const jk = `cB${cx},${cy},${this.q}`;
      if (P.has(jk)) continue;
      n--; pre.out.add(jk);
      const q = this.q;
      P.request(jk, 'prebakeChunk', { cx, cy, opt: { quality: q, seed: this.map.seed, lowMem: this.lowMem }, ck: `q${q}|a${this.E.ap || 1}|u1|${cx},${cy}` }, 50000 + pre.n++, (r, err) => {
        pre.out.delete(jk);
        if (err === 'no workers' || (r && r.soon)) return;   // (the server has it in a moment: _fetchAhead picks it up)
        pre.kept.add(`${q}:${k}`);   // (kept now - or failed: not tried again this session)
        if (r && r.kept) { if (r.had) pre.had++; else pre.done++; }
      });
    }
  }
  // The server's chunks round you and ahead downloaded into the store (worker.js fetchChunk), never waiting on the bakes;
  // what it hasn't baked is _prebake's. Off with the data saver, while hidden, and once the server's art is off.
  _fetchAhead(F) {
    const P = this.pool;
    if (!this.cdn || this.cdnOff || !this.artKey || this.lowMem || this.noBake || !P || P.dead || !P.ready) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const pre = this.pre || (this.pre = { list: [], at: -1e9, out: new Set(), kept: new Set(), cx: -99, cy: -99, n: 0, done: 0, had: 0 });
    const fa = this.fa || (this.fa = { out: new Set(), tried: new Map(), n: 0, got: 0, had: 0, miss: 0, pausedAt: -1e9 });
    const now = F.now;
    if (now - fa.pausedAt < 15) return;   // (the server's still baking this part of the world: look again in a bit)
    const pcx = Math.floor(this.camX / CHUNK), pcy = Math.floor(this.camY / CHUNK);
    if (now - pre.at > 1.5 || pcx !== pre.cx || pcy !== pre.cy) { pre.list = this._prebakeList(); pre.at = now; pre.cx = pcx; pre.cy = pcy; }
    const MAX = World2.X && World2.X.screenShort(this) ? 1 : this.fetchN || (isPhone() ? 4 : 8);
    // on foot: the near walk-ins' insides first (the server's: artcdn.js cutJobs; 12-03)
    const pc = this.pc || (this.pc = { kept: new Set(), out: new Set(), b: -1 });
    for (const [cx, cy, bid] of this._cutsNear(F)) {
      if (fa.out.size >= MAX) break;
      const q = this.q, kk = `${q}:${cx},${cy}:${bid}`, jk = `f${cx},${cy},${q},${bid}`;
      if (pc.kept.has(kk) || now - (fa.tried.get(kk) ?? -1e9) < 20 || P.has(jk) || P.has(`cC${cx},${cy},${bid},${q}`)) continue;
      fa.out.add(jk); fa.tried.set(kk, now);
      P.request(jk, 'fetchChunk', { cx, cy, q, cut: bid, ck: `q${q}|a${this.E.ap || 1}|u1|${cx},${cy}|c${bid}` }, 39000 + fa.n++, (r, err) => {
        fa.out.delete(jk);
        if (err || !r) return;
        if (r.off) { this.cdnOff = true; return; }
        if (r.kept) pc.kept.add(kk);
      });
    }
    for (const k of pre.list) {
      if (fa.out.size >= MAX) break;
      const cx = k % 1000, cy = Math.floor(k / 1000), q = this.q, kk = `${q}:${k}`;
      if (pre.kept.has(kk) || this.E.hasChunk(cx, cy) || (this.ver.get(k) || 0)) continue;
      if (now - (fa.tried.get(kk) ?? -1e9) < 20) continue;   // (not there a moment ago)
      const jk = `f${cx},${cy},${q}`;
      if (P.has(jk)) continue;
      fa.out.add(jk); fa.tried.set(kk, now);
      if (fa.tried.size > 4000) fa.tried.clear();
      P.request(jk, 'fetchChunk', { cx, cy, q, ck: `q${q}|a${this.E.ap || 1}|u1|${cx},${cy}` }, 40000 + fa.n++, (r, err) => {
        fa.out.delete(jk);
        if (err || !r) return;
        if (r.off) { this.cdnOff = true; return; }
        if (r.kept) { pre.kept.add(kk); if (r.had) fa.had++; else fa.got++; }
        else { fa.miss++; if (r.paused) fa.pausedAt = now; else if (!r.soon) (fa.missed ||= new Set()).add(kk); }
      });
    }
  }
  // the nearest walk-ins' cut-away chunks on foot: [[cx, cy, building]]
  _cutsNear(F) {
    const S = this.S, m = this.map, sp = F.sp, c = this.cutsAt || (this.cutsAt = { at: -1e9, list: [] });
    if (!S.pred || S.pred.kind !== 'ped' || F.insideB || !sp) return [];
    if (F.now - c.at < 1) return c.list;
    c.at = F.now;
    const near = [];
    for (const id of m.walkIns || []) {
      const b = m.buildings[id];
      if (!b || !b.walkIn) continue;
      const d = Math.hypot((b.tx + b.tw / 2) * TILE - sp.x, (b.ty + b.th / 2) * TILE - sp.y);
      if (d < CUT_PX) near.push([d, b]);
    }
    near.sort((a, b) => a[0] - b[0]);
    c.list = [];
    for (const [, b] of near.slice(0, CUT_N)) { const [x0, y0, x1, y1] = cutBoxOf(b); for (let cy = Math.floor(y0 / CHUNK); cy <= Math.floor((y1 - 1) / CHUNK); cy++) for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor((x1 - 1) / CHUNK); cx++) c.list.push([cx, cy, b.id]); }
    return c.list;
  }
  // the chunks to bake ahead, best first (see _prebake)
  _prebakeList() {
    const phone = isPhone(), big = phone && this.bigMem, RING = phone ? 3 : 5, ROAD = big ? 4500 : phone ? 3500 : 10000, AHEAD_S = 15, MAXN = big ? 80 : phone ? 60 : 300;   // (a phone's cut 12-04)
    const out = new Map(), add = (cx, cy, p) => {
      if (cx < 0 || cy < 0 || cx >= this.grid[0] || cy >= this.grid[1]) return;
      const k = cy * 1000 + cx, c = out.get(k);
      if (c === undefined || p < c) out.set(k, p);
    };
    const x0 = this.camX, y0 = this.camY;
    // 1. the way you're heading, past the stretch _chunks bakes: a band three chunks wide, up to AHEAD_S s on. Flying
    // (straight over the blocks): the band as wide as the view and nothing along the roads (10-11)
    const v = this.camV ? this.camV.out : null, sp = v ? Math.hypot(v.x, v.y) : 0, air = !!(this.S.pred && this.S.pred.air);
    // 1a. riding a train: along the line ahead (it bends where a straight band doesn't: 10-15), ~20 s of it, as wide as the
    // view; no roads
    const rail = this.S.rideTrain && sp > 60 ? this._railAhead(x0, y0, v.x, v.y, Math.min(sp * 20, 16000)) : null;
    if (rail) {
      const w = Math.max(1, Math.min(2, Math.round(Math.max(this.vx1 - this.vx0, this.vy1 - this.vy0) / 2 / CHUNK + 0.25)));
      for (const [px, py, d] of rail) for (let oy = -w; oy <= w; oy++) for (let ox = -w; ox <= w; ox++) add(Math.floor(px / CHUNK) + ox, Math.floor(py / CHUNK) + oy, d * 0.5 + Math.max(Math.abs(ox), Math.abs(oy)) * 200);
    }
    // (the plan: lowres.js aheadPlan - longer at speed, 20 s flying)
    const pl = this.LR ? this.LR.aheadPlan(sp, { air, phone, big }) : null;
    this.fetchN = pl && pl.fetch;
    if (sp > 120 && !rail) {
      const ux = v.x / sp, uy = v.y / sp, L = pl ? pl.L : Math.min(sp * AHEAD_S, 14000), w = air ? Math.min(3, Math.ceil((Math.abs(uy) * (this.vx1 - this.vx0) + Math.abs(ux) * (this.vy1 - this.vy0)) / 2 / CHUNK + 0.5)) : 1;   // (w: the chunks either side of the line - the view's half-width across the way you fly)
      for (let d = 0; d <= L; d += CHUNK / 2) for (let o = -w; o <= w; o++) add(Math.floor((x0 + ux * d - uy * o * CHUNK) / CHUNK), Math.floor((y0 + uy * d + ux * o * CHUNK) / CHUNK), d * 0.5 + Math.abs(o) * (air ? 150 : 300));
    }
    // 2. along the roads from here, by the distance along them (the ground level: a deck's chunks are its ground's)
    const net = air || rail ? null : this.map.net;
    // (fast, the roads behind you wait BEHIND_S s - a turn round - so the downloads go to the way ahead: P2, 11-23)
    const bx = sp > 300 ? v.x / sp : 0, by = sp > 300 ? v.y / sp : 0, late = Math.min(sp, 1500) * (this.LR ? this.LR.BEHIND_S : 4);
    if (net && net.nodes && net.nodes.length) {
      const dist = new Map(), open = [];
      for (const nd of net.nodes) { const d = Math.hypot(nd.x - x0, nd.y - y0); if (d < 700) { dist.set(nd.id, d); open.push(nd.id); } }
      while (open.length) {
        let bi = 0;
        for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bi])) bi = i;
        const id = open[bi]; open[bi] = open[open.length - 1]; open.pop();
        const d0 = dist.get(id), nd = net.nodes[id];
        if (!nd || d0 > ROAD) continue;
        for (const eid of nd.edges) {
          const e = net.edges[eid];
          if (!e || !e.pts || e.dead) continue;
          const other = e.a === id ? e.b : e.a, back = e.a !== id;
          // its chunks, every 300 px along it from this end
          let along = 0;
          for (let i = 0; i < e.pts.length; i++) {
            const pt = e.pts[back ? e.pts.length - 1 - i : i], nx = e.pts[back ? Math.max(0, e.pts.length - 2 - i) : Math.min(e.pts.length - 1, i + 1)];
            const seg = Math.hypot(nx.x - pt.x, nx.y - pt.y), steps = Math.max(1, Math.ceil(seg / 300));
            for (let t = 0; t < steps; t++) { const f = t / steps, px = pt.x + (nx.x - pt.x) * f, py = pt.y + (nx.y - pt.y) * f; if (d0 + along + seg * f <= ROAD) add(Math.floor(px / CHUNK), Math.floor(py / CHUNK), d0 + along + seg * f + ((px - x0) * bx + (py - y0) * by < -CHUNK ? late : 0)); }
            along += seg;
          }
          const nd2 = d0 + (e.len || along);
          if (nd2 < (dist.get(other) ?? Infinity)) { if (!dist.has(other)) open.push(other); dist.set(other, nd2); }
        }
      }
    }
    // 3. a ring round you
    const pcx = Math.floor(x0 / CHUNK), pcy = Math.floor(y0 / CHUNK);
    for (let dy = -RING; dy <= RING; dy++) for (let dx = -RING; dx <= RING; dx++) add(pcx + dx, pcy + dy, 2500 + Math.hypot(dx, dy) * CHUNK);
    return [...out].sort((a, b) => a[1] - b[1]).slice(0, pl ? Math.max(MAXN, pl.maxN) : MAXN).map((e) => e[0]);
  }
  // The line a train you ride runs on ahead of (x, y) heading (vx, vy): [[x, y, d], ...] every ~400 px for L px, or null;
  // indexed by 512 px cell per map (each new window afresh: 10-22)
  _railAhead(x, y, vx, vy, L) {
    const rails = this.map.rails || (this.map.rail ? [this.map.rail] : []);
    if (!rails.length) return null;
    let idx = this.railIdxOf === this.map ? this.railIdx : null;
    if (!idx) {
      idx = this.railIdx = new Map(); this.railIdxOf = this.map;
      rails.forEach((r, ri) => { const P = r.pts || []; for (let i = 0; i < P.length; i += 4) { if (!P[i]) continue; const k = Math.floor(P[i].x / 512) * 4096 + Math.floor(P[i].y / 512); let a = idx.get(k); if (!a) idx.set(k, (a = [])); a.push(ri, i); } });
    }
    let best = null, bd = 160 * 160;
    const cx = Math.floor(x / 512), cy = Math.floor(y / 512);
    for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const a = idx.get(gx * 4096 + gy);
      if (!a) continue;
      for (let j = 0; j < a.length; j += 2) {
        const P = rails[a[j]] && rails[a[j]].pts, i = a[j + 1], P0 = P && P[i];
        if (!P0) continue;
        const d = (P0.x - x) ** 2 + (P0.y - y) ** 2;
        if (d >= bd) continue;
        const Q = P[Math.min(P.length - 1, i + 1)] || P0, R0 = P[Math.max(0, i - 1)] || P0, tx = Q.x - R0.x, ty = Q.y - R0.y;
        const along = tx * vx + ty * vy, tl = Math.hypot(tx, ty) * Math.hypot(vx, vy) || 1;
        if (Math.abs(along) / tl < 0.7) continue;   // (a crossing line, not the one you ride)
        bd = d; best = [a[j], i, along > 0 ? 1 : -1];
      }
    }
    if (!best) return null;
    const [ri, i0, dir] = best, P = rails[ri].pts, n = P.length;
    const loop = n > 2 && Math.hypot(P[n - 1].x - P[0].x, P[n - 1].y - P[0].y) < 64;
    const out = [];
    let d = 0, i = i0, last = P[i0], acc = 1e9;
    while (d < L) {
      let j = i + dir;
      if (j < 0 || j >= n) { if (!loop) break; j = (j + n) % n; }
      const q = P[j];
      if (!q) break;
      const s = Math.hypot(q.x - last.x, q.y - last.y);
      d += s; acc += s; last = q; i = j;
      if (acc >= 400) { acc = 0; out.push([q.x, q.y, d]); }
      if (j === i0) break;
    }
    return out.length ? out : null;
  }
  // Where the camera is heading (world px/s): the driven vehicle's own velocity (no lag), else the camera's
  // smoothed motion (riding a train, a bus or a taxi, spectating); a jump (teleport, respawn) resets it.
  _camVel(F) {
    const S = this.S, v = this.camV || (this.camV = { x: 0, y: 0, px: this.camX, py: this.camY, out: { x: 0, y: 0 } });
    const dt = Math.min(0.1, Math.max(0.001, F.dt || 0.016)), dx = this.camX - v.px, dy = this.camY - v.py;
    v.px = this.camX; v.py = this.camY;
    if (Math.abs(dx) + Math.abs(dy) > 900) { v.x = 0; v.y = 0; this.jump = { t0: performance.now(), frames: 0, landed: 0, drawn: 0 }; } else { const k = 1 - Math.exp(-5 * dt); v.x += (dx / dt - v.x) * k; v.y += (dy / dt - v.y) * k; }
    const o = v.out, p = S.pred && S.pred.kind === 'veh' && S.pred.s;
    o.x = p ? p.vx : v.x; o.y = p ? p.vy : v.y;
    this.fastV = this.lite && Math.hypot(o.x, o.y) > LITE_FAST;
    return o;
  }
  _fallback(cx, cy) { return this.E.hasFallback ? this.E.hasFallback(cx, cy) : this.fallbacks.has(cy * 1000 + cx); }
  // Past the map's edge the sea runs on (shared/border.js): baked but kept apart (cy * 1000 + cx holds inside the map
  // only), a deep-sea stand-in till then. Returns how many the view takes (the engine keeps that many slots more).
  _offSea() {
    const E = this.E, pool = this.pool;
    if (!E.hasFallback) return 0;   // (the 2D stub engine keys chunks the map's way: no sea past the edge there)
    const x0 = Math.floor((this.vx0 - 64) / CHUNK), x1 = Math.floor((this.vx1 + 64) / CHUNK), y0 = Math.floor((this.vy0 - 64) / CHUNK), y1 = Math.floor((this.vy1 + 128) / CHUNK);
    const want = this.seaWant || (this.seaWant = new Set()), res = this.seaRes || (this.seaRes = new Map());
    want.clear();
    let n = 0;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      if (cx >= 0 && cy >= 0 && cx < this.grid[0] && cy < this.grid[1]) continue;
      n++;
      if (E.hasChunk(cx, cy)) continue;
      if (!E.hasFallback(cx, cy)) E.setChunkFallback(cx, cy, this._seaStandIn(), F_GROUND | F_WATER);
      const jk = `o${cx},${cy}`;
      want.add(jk);
      if (!pool || pool.dead || !pool.ready || this.noBake || res.has(jk) || pool.has(jk)) continue;
      pool.request(jk, 'bakeChunk', { cx, cy, opt: { quality: this.q, seed: this.map.seed, lowMem: this.lowMem, under: false }, ck: this.artKey ? `q${this.q}|a${this.E.ap || 1}|u0|${cx},${cy}` : null }, 1, (r, err) => { if (!err && r && r.g && !this.failed) res.set(jk, { cx, cy, g: r.g }); });
    }
    if (n || this.seaActive) {   // (bakes for sea that has gone out of view are called off)
      if (pool && !pool.dead) pool.cancelWhere((jk) => jk[0] === 'o' && !want.has(jk));
      this.seaActive = n > 0;
    }
    for (const [jk, r] of res) {   // (one landed bake a frame)
      res.delete(jk);
      if (!want.has(jk)) continue;
      try { E.uploadChunk(r.cx, r.cy, r.g); } catch (e) { console.error('[art2] uploadChunk (sea)', e); }
      break;
    }
    return n;
  }
  // is the chunk open sea (deep water all over, and nothing standing in it)? kept per chunk
  _openSea(cx, cy) {
    const k = cy * 1000 + cx, M = this.map, seaK = this.seaK || (this.seaK = new Map());
    let v = seaK.get(k);
    if (v === undefined) {
      v = true;
      for (let ty = cy * 24 - 1; ty < cy * 24 + 26 && v; ty += 2) for (let tx = cx * 24 - 1; tx < cx * 24 + 26; tx += 2) if (M.tileAt(tx, ty) !== TT.DEEP) { v = false; break; }
      seaK.set(k, v);
    }
    return v;
  }
  _seaStandIn() {
    if (this.seaCv) return this.seaCv;
    const cv = document.createElement('canvas'); cv.width = cv.height = 16;
    const g = cv.getContext('2d'); g.fillStyle = 'rgb(23,96,150)'; g.fillRect(0, 0, 16, 16);   // (the baked deep sea's average)
    return (this.seaCv = cv);
  }
  // A chunk's stand-in until its bake lands: its thumbnail from the server's low-detail picture (lowres.js), else the
  // map drawn simply (standin.js, a ms or two).
  _placeholder(cx, cy) {
    const k = cy * 1000 + cx;
    let cv = this.phs.get(k);
    if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = cv.height = STANDIN_PX;
    const t = performance.now();
    try { if (!(cv.lo = !!this.low && this.low.draw(cv.getContext('2d'), cx, cy, STANDIN_PX))) drawStandIn(cv.getContext('2d'), this.map, cx, cy); } catch (e) { if (!this.loggedStandIn) { this.loggedStandIn = true; console.warn('[art2] stand-in', e); } }
    this.t.standIn = (this.t.standIn || 0) * 0.8 + (performance.now() - t) * 0.2;
    if (this.phs.size >= 48) this.phs.delete(this.phs.keys().next().value);
    this.phs.set(k, cv);
    return cv;
  }

  // the walk-in you're inside, world px [x0, y0, x1, y1] - its footprint and two tiles up for its back wall: no rain marks
  // or wet shine on it (lightgame.js dryR; the streaks over the screen: main.js drawRain)
  _dryOf(F) {
    const B = F.insideB && F.insideB.walkIn && F.insideB.tw ? F.insideB : null;
    if (!B) return null;
    const d = this._dry || (this._dry = [0, 0, 0, 0]);
    d[0] = B.tx * TILE; d[1] = (B.ty - 2) * TILE; d[2] = (B.tx + B.tw) * TILE; d[3] = (B.ty + B.th) * TILE;
    return d;
  }
  // ---- see-through buildings --------------------------------------------------------------------------------
  // A building whose picture covers you (or the vehicle you're in, all of it) eases to a ghost and back - a smoothstep
  // over FADE_IN / FADE_OUT s, not a snap - clear round you and the players near you (engine.js STATIC_FS: GHOST, uClr,
  // its edge feathered over CLR_SOFT); its footprint never fades; a tall thin one fades less (GHOST_THIN); whatever is
  // behind it shows through (GHOST_FS) (10-23, 10-24).
  _fades(F, sp) {
    const S = this.S, inVeh = S.pred ? S.pred.kind === 'veh' : false, onTrain = F.myTrain !== undefined && F.myTrain >= 0;
    const z0 = (sp.z || 0) > 0.01 ? DECK_Z * sp.z : this._gz(sp.x, sp.y), px = sp.x, py = sp.y, sy = py - z0;
    // your figure on screen (from your feet up): in a vehicle the whole of it, whichever way it faces (half its length);
    // on foot 8 px either side - beside a wall (11 px off it at the nearest) nothing fades (12-03: 30, the back faded)
    const half = inVeh ? Math.max(40, ((S.pred.def && S.pred.def.L) || 90) * 0.5) : 0;
    const rx = onTrain ? 28 : inVeh ? half + 6 : 8, up = onTrain ? 70 : inVeh ? half + 36 : 62, down = onTrain ? 12 : inVeh ? half : 12;
    const want = this._fadeWant || (this._fadeWant = new Map());
    want.clear();
    const riding = !!(S.me && S.me.ride);   // (up on the wheel or in a balloon: nothing round your feet to see past)
    if (!F.sub && !F.spec && !riding) for (const st of this.chunkState.values()) { // (none while spectating)
      if (!st.blds) continue;
      for (const r of st.blds) {
        const b = r[0], fading = (this.fades.get(b) || 0) !== 0, m = fading ? 16 : 0, el = b >= EL_FADE && b < TREE_FADE;
        if (el && (z0 > UP_Z || onTrain)) continue;   // (up on the deck or the platform, or riding the train on it: it stays)
        // (its foot north of yours: it stands behind you - unless its picture hangs out over you: an awning, a canopy over
        // its door. The owner, 11-22: "the awning over the doorway still hides a lot ... as soon as you go under the awning
        // ... it makes the awning partly transparent ... so you can see the doors open as you go inside". Its footprint
        // never fades, so only the overhang goes see-through, clear round you)
        if (r[5] <= py + 2 && !(b < TREE_FADE && r[4] > r[5] + AWN_MIN && sy < r[4] + 4 && sy > r[5] - 10)) continue;   // (a building, not a tree)
        // a giant redwood only when it's really in front of you (not every tree whose box you're near)
        if (b >= TREE_FADE) { if (!onTrain && this._treeCovers(b - TREE_FADE, px, sy, inVeh, fading ? 10 : 0)) want.set(b, 1); continue; }
        if (r[3] < px - rx - m || r[1] > px + rx + m || r[4] < sy - up - m || r[2] > sy + down + m) continue;
        // (thin: its picture much taller than wide, or narrow - a hut by a mast, a lighthouse, a silo)
        const pw = r[3] - r[1], ph = r[4] - r[2];
        want.set(b, !el && (pw < 72 || pw * 2.2 < ph) ? -1 : 1);
      }
    }
    // the open ground round you (the owner, 11-25: "see the entire street and sidewalk from anywhere in the street ...
    // so nobody can hide"; "more buildings go transparent when they're blocking an alley or street"): the street,
    // sidewalk or alley you stand on is followed out from your tile - FADE_REACH tiles either way along, FADE_ACROSS
    // up and down, never through a building or a wall - and every building whose picture lies over that ground fades.
    // A building you face from its own street covers none of it, and keeps its front. Worked out when you change tile.
    const M = this.map;
    this._upZ = z0 > UP_Z;
    if (FADE_OPEN && M && M.tiles && M.inside && !F.sub && !F.spec && !riding && !onTrain) {
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE), key = tx + ty * 65536 + this.chunkState.size * 4294967296;
      if (this._openKey !== key || (this._openN = (this._openN | 0) + 1) > 40) {   // (and now and then: chunks' buildings arrive)
        this._openKey = key; this._openN = 0;
        const RX = FADE_REACH, RY = FADE_ACROSS, GW = RX * 2 + 1, GH = RY * 2 + 1, G = this._openG || (this._openG = new Uint8Array(GW * GH)), out = this._openB || (this._openB = new Map());
        G.fill(0); out.clear();
        // (a walk-in's room is not ground behind it: through its door the floor reached its back, and a bank's whole
        // roof went see-through over the car park behind while you stood at the barber's door - the owner, 12-01:
        // "the building shouldn't turn transparent until you're above the line ... and you're approaching going behind")
        const open = (x, y) => { if (!M.inside(x, y)) return false; const t = M.tiles[M.idx(x, y)]; return t !== TT.BUILDING && t !== TT.WALL && t !== TT.FLOOR; };
        if (open(tx, ty)) {
          const q = [RX, RY]; G[RY * GW + RX] = 1;
          for (let h = 0; h < q.length; h += 2) {
            const gx = q[h], gy = q[h + 1];
            for (let d = 0; d < 4; d++) { const nx = gx + (d === 0) - (d === 1), ny = gy + (d === 2) - (d === 3); if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || G[ny * GW + nx] || !open(tx - RX + nx, ty - RY + ny)) continue; G[ny * GW + nx] = Math.min(255, G[gy * GW + gx] + 1); q.push(nx, ny); }   // (1 + the steps from you: FADE_NEAR)
          }
          for (const st of this.chunkState.values()) for (const r of st.blds || []) {
            if (r[0] >= TREE_FADE) continue;
            const el = r[0] >= EL_FADE;
            // (the ground its picture lies over: tiles of the open ground inside its picture, north of its foot)
            const a0 = Math.max(0, Math.ceil((r[1] + 8) / TILE - 0.5) - (tx - RX)), a1 = Math.min(GW - 1, Math.floor((r[3] - 8) / TILE - 0.5) - (tx - RX));
            const b0 = Math.max(0, Math.ceil(r[2] / TILE - 0.5) - (ty - RY)), b1 = Math.min(GH - 1, Math.floor(Math.min(r[4], r[5]) / TILE - 0.5) - (ty - RY));
            // (one whose foot is north of yours - you stand in front of it, its front to you - covers only the ground
            // behind it: that fades it only within FADE_NEAR steps of you on the open ground, as you go round it into the
            // street or alley behind. Followed round the corner from in front, the open ground behind it faded it from
            // across the street, its back half see-through over a front you could see whole - the owner, 11-29: "go
            // transparent when you're closer to going behind it rather than when you're standing in front of it")
            const lim = r[5] <= py + 2 ? FADE_NEAR + 1 : 255;
            let n = 0;
            for (let gy = b0; gy <= b1 && n < 2; gy++) for (let gx = a0; gx <= a1; gx++) if (G[gy * GW + gx] && G[gy * GW + gx] <= lim && ++n >= 2) break;
            if (n >= 2) { const pw = r[3] - r[1], ph = r[4] - r[2]; out.set(r[0], !el && (pw < 72 || pw * 2.2 < ph) ? -1 : 1); }
          }
        }
      }
      for (const [b, sg] of this._openB) if (!want.has(b) && !(this._upZ && b >= EL_FADE && b < TREE_FADE)) want.set(b, sg);
    }
    // the line you're on (12-02: "the buildings should show further ahead"): what lies over your row or column of open
    // ground, FADE_LINE tiles each way, fades - not what covers other ground (a wide street's far side)
    if (!FADE_OPEN && M && M.tiles && M.inside && !F.sub && !F.spec && !riding && !onTrain && !this._upZ) {
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE), key = tx + ty * 65536 + this.chunkState.size * 4294967296;
      if (this._lineKey !== key || (this._lineN = (this._lineN | 0) + 1) > 40) {
        this._lineKey = key; this._lineN = 0;
        const out = this._lineB || (this._lineB = new Map()), cells = this._lineC || (this._lineC = []);
        out.clear(); cells.length = 0;
        const open = (x, y) => { if (!M.inside(x, y)) return false; const t = M.tiles[M.idx(x, y)]; return t !== TT.BUILDING && t !== TT.WALL && t !== TT.FLOOR; };
        if (open(tx, ty)) {
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let k = 1; k <= FADE_LINE && open(tx + dx * k, ty + dy * k); k++) cells.push(tx + dx * k, ty + dy * k);
          for (const st of this.chunkState.values()) for (const r of st.blds || []) {
            if (r[0] >= EL_FADE) continue;   // (buildings only: not the El's deck, not a tree)
            for (let i = 0; i < cells.length; i += 2) {
              const cx = (cells[i] + 0.5) * TILE, cy = (cells[i + 1] + 0.5) * TILE;
              if (cx > r[1] + 8 && cx < r[3] - 8 && cy > r[2] && cy < Math.min(r[4], r[5]) && r[5] > py + 2) { const pw = r[3] - r[1], ph = r[4] - r[2]; out.set(r[0], pw < 72 || pw * 2.2 < ph ? -1 : 1); break; }
            }
          }
        }
      }
      for (const [b, sg] of this._lineB) if (!want.has(b)) want.set(b, sg);
    }
    // in a walk-in's room: whatever stands south of it and is drawn up over its floor fades while you're in (overRoom)
    const ib = F.insideB && F.insideB.walkIn && !F.sub && !F.spec ? F.insideB : null;
    if (ib) {
      const key = ib.id + this.chunkState.size * 1e7;
      if (this._roomKey !== key) {
        this._roomKey = key; (this._roomB ||= new Map()).clear();
        for (const st of this.chunkState.values()) for (const r of st.blds || []) if (r[0] < EL_FADE && overRoom(r, ib)) this._roomB.set(r[0], 1);
      }
      for (const b of this._roomB.keys()) want.set(b, 1);
    } else this._roomKey = -1;
    // each one's progress runs linearly (fadeP) and is shown through a smoothstep, so it eases in and out at both ends
    const dt = Math.min(0.1, F.dt || 0.016), P = this.fadeP || (this.fadeP = new Map());
    for (const [b, sg] of want) if (!P.has(b)) P.set(b, sg * 1e-3);
    this.fades.clear();
    for (const [b, f] of P) {
      const on = want.has(b), sg = on ? want.get(b) : f < 0 ? -1 : 1, a = Math.abs(f);
      const na = on ? Math.min(1, a + dt / FADE_IN) : a - dt / FADE_OUT;
      if (!on && na <= 0) { P.delete(b); continue; }
      P.set(b, sg * Math.max(1e-3, na));
      this.fades.set(b, sg * Math.max(1e-3, na * na * (3 - 2 * na)));
    }
    // the clear spaces: round you - on foot CLR_FOOT, in a vehicle the whole of it (eased as you get in or out) - then
    // the players near you (engine.js uClr)
    const C = this.clr || (this.clr = new Float32Array(16));
    C.fill(0);
    const tr = inVeh ? Math.min(CLR_VEH_MAX, half + 34) : CLR_FOOT, ty = inVeh ? 16 : 22;
    const ke = 1 - Math.exp(-8 * dt);
    if (!this.clrR) { this.clrR = tr; this.clrY = ty; } else { this.clrR += (tr - this.clrR) * ke; this.clrY += (ty - this.clrY) * ke; }
    if (this.fades.size && !F.spec) {
      C[0] = px; C[1] = sy - this.clrY; C[2] = this.clrR; C[3] = 1;
      let n = 1;
      for (const p of F.peds || []) {
        if (n >= 4) break;
        if (p.id === S.myPedId || !p.d || !p.d.pl || (p.flags & PF.DEAD) || Math.abs(p.rx - px) > 360 || Math.abs(p.ry - py) > 300) continue;
        C[n * 4] = p.rx; C[n * 4 + 1] = p.ry - 22; C[n * 4 + 2] = CLR_OTHER; C[n * 4 + 3] = 1; n++;
      }
    }
  }
  // the grass, the crops and the bushes part round you and the people and the cars near you (engine.js uPush, PUSH_N
  // slots of [x, y, radius, strength]): the first four who's there now, the last four where a car went through a bush a
  // little while ago (_bushes: knocked aside, standing back up over KNOCK_S)
  _push(F, sp) {
    const P = this.pushA || (this.pushA = new Float32Array(PUSH_N * 4)), S = this.S, v = S.pred && S.pred.kind === 'veh' ? S.pred.def : null;
    P.fill(0);
    // (flying: a helicopter bends the grass round its rotor only low down - rules-page.js washK; a plane on the ground only)
    const a = v && v.kind === 'air' ? S.pred.s.alt || 0 : -1, k = a < 0 ? 1 : v.rotor ? washK(a) : a > AIR_UP ? 0 : 1;
    P[0] = sp.x; P[1] = sp.y - 4; P[2] = k < 0.02 ? 0 : v ? (a >= 0 && v.rotor ? v.rotor * 1.3 : Math.min(64, (v.W || 40) * 0.5 + 16)) : 22; P[3] = v ? 5 * k : 4;
    let n = 1;
    for (const p of F.peds || []) {
      if (n >= 4) break;
      if (p.id === S.myPedId || (p.flags & (PF.DEAD | PF.INVEH)) || Math.abs(p.rx - sp.x) > 260 || Math.abs(p.ry - sp.y) > 200) continue;
      P[n * 4] = p.rx; P[n * 4 + 1] = p.ry - 4; P[n * 4 + 2] = 20; P[n * 4 + 3] = 4; n++;
    }
    // (and the cars, the tractors and the bikes on the ground near you - a car through the wheat parts it too)
    const mine = v ? S.ctrlId : -1;
    for (const q of F.vehs || []) {
      if (n >= 4) break;
      const def = q.d && VEHICLE_BY_INDEX[q.d.m];
      if (!def || q.id === mine || def.kind === 'boat' || def.kind === 'air' || (q.flags & VF.WRECK) || q.rz > 0.05 || Math.abs(q.rx - sp.x) > 300 || Math.abs(q.ry - sp.y) > 220) continue;
      P[n * 4] = q.rx; P[n * 4 + 1] = q.ry - 4; P[n * 4 + 2] = Math.min(64, (def.W || 40) * 0.5 + 16); P[n * 4 + 3] = 5; n++;
    }
    // the bushes knocked aside lately, the nearest four to you, standing back up (an ease over KNOCK_S)
    const K = this.knocks;
    if (K) {
      const now = F.now, best = this._kBest || (this._kBest = []);
      best.length = 0;
      for (const q of K) { if (now - q.t >= KNOCK_S || now < q.t) continue; const d = Math.abs(q.x - sp.x) + Math.abs(q.y - sp.y); if (d < 900) best.push(d, q); }
      for (let j = 0; j < 4 && best.length; j++) {
        let bi = 0; for (let i = 2; i < best.length; i += 2) if (best[i] < best[bi]) bi = i;
        const q = best[bi + 1], u = 1 - (now - q.t) / KNOCK_S;
        best.splice(bi, 2);
        const o = (4 + j) * 4; P[o] = q.x; P[o + 1] = q.y - 4; P[o + 2] = q.r; P[o + 3] = 5 * u * u * (3 - 2 * u);
      }
    }
  }
  // A car, a truck or a bike driven through a bush (the map's shrub and bush props; trees never): a burst of its leaves
  // (render/fx.js particles - the pooled ring, art v2's pLeaf) and the bush knocked aside where it went through for
  // KNOCK_S (_push). Once a bush per BURST_GAP s. The props are put in 256 px buckets once (_bushIdx).
  _bushes(F) {
    const S = this.S, fx = S.fx, now = F.now, dt = Math.min(0.1, F.dt || 0.016);
    if (!fx || !(dt > 0)) return;
    const idx = this._bushIdx();
    if (!idx) return;
    const hit = this.bushHit || (this.bushHit = new Map()), K = this.knocks || (this.knocks = []);
    for (const v of F.vehs || []) {
      const def = v.d && VEHICLE_BY_INDEX[v.d.m];
      if (!def || def.kind === 'boat' || def.kind === 'air' || (v.flags & VF.WRECK) || v.rz > 0.05) continue;
      if (v.rx < this.vx0 - 80 || v.rx > this.vx1 + 80 || v.ry < this.vy0 - 80 || v.ry > this.vy1 + 80) { v._bx = undefined; continue; }
      const lx = v._bx, ly = v._by;
      v._bx = v.rx; v._by = v.ry;
      if (lx === undefined) continue;
      const mv = Math.hypot(v.rx - lx, v.ry - ly), spd = mv / dt;
      if (spd < 40 || mv > 120) continue;   // (standing, creeping, or a jump: a teleport)
      const ca = Math.cos(v.ra || 0), sa = Math.sin(v.ra || 0), hl = (def.L || 80) * 0.5, hw = (def.W || 40) * 0.5 + 6;
      const cx0 = Math.floor((v.rx - hl - 40) / BUSH_CELL), cx1 = Math.floor((v.rx + hl + 40) / BUSH_CELL), cy0 = Math.floor((v.ry - hl - 40) / BUSH_CELL), cy1 = Math.floor((v.ry + hl + 40) / BUSH_CELL);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const list = idx.get(cy * 65536 + cx);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 4) {
          const bx = list[i], by = list[i + 1], br = list[i + 2], dx = bx - v.rx, dy = by - v.ry;
          const along = dx * ca + dy * sa, across = -dx * sa + dy * ca;   // (in the car's own frame: inside its box, grown by the bush)
          if (Math.abs(along) > hl + br * 0.5 || Math.abs(across) > hw + br * 0.5) continue;
          const pi = list[i + 3], last = hit.get(pi);
          if (last !== undefined && now - last < BURST_GAP && now >= last) continue;
          hit.set(pi, now);
          if (hit.size > 400) hit.delete(hit.keys().next().value);
          K.push({ x: bx, y: by, r: br + 14, t: now });
          if (K.length > 24) K.shift();
          const col = BUSH_LEAF[pi % BUSH_LEAF.length], n = this.q <= 0 ? 4 : 9, r = Math.random;
          for (let k = 0; k < n; k++) {   // the leaves thrown up and off it, along the way the car went and to the sides
            const a = Math.atan2(sa, ca) + (r() - 0.5) * 2.4, sp = 40 + r() * 90 + spd * 0.15;
            const q = fx.spawn(8, bx + (r() - 0.5) * br, by + (r() - 0.5) * br * 0.6, Math.cos(a) * sp, Math.sin(a) * sp, 0.9 + r() * 0.7, 3, col, 0, 30 + r() * 50);
            q.ph = r() * 6.28; q.z = 10 + r() * 12;
          }
        }
      }
    }
  }
  // the bushes of the map in 256 px buckets: key cy * 65536 + cx -> [x, y, radius, prop index, ...] (made again when the
  // map's props change in number - World v3's page fills them in by region)
  _bushIdx() {
    const props = this.map && this.map.props;
    if (!props || !props.length) return null;
    if (this._bIdx && this._bIdxN === props.length && this._bIdxM === this.map) return this._bIdx;
    const out = new Map();
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!p || !BUSH_PROPS.has(p.t) || p.broken) continue;
      const k = Math.floor(p.y / BUSH_CELL) * 65536 + Math.floor(p.x / BUSH_CELL);
      let l = out.get(k);
      if (!l) out.set(k, (l = []));
      l.push(p.x, p.y, 14 * (p.k || 1), i);
    }
    this._bIdx = out; this._bIdxN = props.length; this._bIdxM = this.map;
    return out;
  }
  // does the redwood (its prop index) stand in front of you? Your figure on screen - 12 px either side of you
  // (30 in a car), from your feet to 46 px up (40) - against the tree's outline at those heights on it (RW_OUTLINE).
  // pad: a little more once it's fading, so it doesn't flicker at the edge.
  _treeCovers(pi, px, sy, inVeh, pad) {
    const p = this.map.props && this.map.props[pi];
    if (!p) return false;
    const W = RW_OUTLINE[p.sp] || RW_OUTLINE.giant, dx = Math.abs(px - p.x) - (inVeh ? 30 : 12) - pad, fh = inVeh ? 40 : 46;
    if (dx >= 150) return false;
    for (let z = Math.max(0, p.y - sy), z1 = p.y - sy + fh; z <= z1; z += 10) {
      const i = Math.floor(z / 40);
      if (i >= W.length) break;
      if (dx < W[i]) return true;
    }
    return false;
  }
  _baked(jk, key, cx, cy, mode, prio, r, err, ver = 0) {
    if (err || !r) {
      this.n.bakeErr++; this.lastErr = String(err).slice(0, 300);
      if (this.n.bakeErr <= 3) console.warn('[art2] chunk bake failed', cx, cy, this.lastErr);
      if (err === 'no workers') return; // (the pool is being replaced: asked again once it is back)
      // tried again later, never given up on (a phone short of memory fails bakes for a while, then has room
      // again): 1 s, 2, 4 ... up to 30 s between tries - 2 minutes after a bake that hung its worker
      const f = this.chunkFails.get(key) || { n: 0, t: 0 }, now = performance.now();
      f.n++;
      f.t = now + (/too long/.test(this.lastErr) ? 120000 : Math.min(30000, 1000 * 2 ** Math.min(5, f.n - 1)));
      this.chunkFails.set(key, f);
      return;
    }
    // (a bake that went wrong in part - a provider missing or throwing: never over what's on screen already, tried again
    // as a failed bake is; with nothing there yet it stands in until a whole one lands - preview)
    if (r.errors) {
      this.n.bakeErr++; this.lastErr = JSON.stringify(r.errors).slice(0, 300);
      const f = this.chunkFails.get(key) || { n: 0, t: 0 };
      f.n++; f.t = performance.now() + Math.min(30000, 1000 * 2 ** Math.min(5, f.n - 1));   // (the next try, as a failed bake's)
      this.chunkFails.set(key, f);
      if (this.E.hasChunk(cx, cy)) return;
    } else this.chunkFails.delete(key);
    if (this.pre && mode < 0 && !r.errors) this.pre.kept.add(`${this.q}:${key}`);   // (the worker kept it: worker.js)
    if (r.errors && !this.loggedBakeErr) { this.loggedBakeErr = true; console.warn('[art2] chunk bake reported provider errors (fallbacks used)', JSON.stringify(r.errors).slice(0, 600)); }
    const ms = r.workerMs || 0;
    if (r.cdn) { this.n.cdn = (this.n.cdn || 0) + 1; this.t.cdnSum = (this.t.cdnSum || 0) + ms; }   // (downloaded from the server: worker.js)
    else { this.t.bakeN++; this.t.bakeSum += ms; this.t.bakeMax = Math.max(this.t.bakeMax, ms); if (!r.kept) this.n.here = (this.n.here || 0) + 1; }
    this.t.lastBake = r.bake;
    if (this.failed) return;
    this.results.set(jk, { jk, key, cx, cy, mode, r, prio, ver, ...(r.errors ? { preview: true } : null) });
  }
  // the Neon Strip after dark (the owner, 10-25): a sheen of wet on its streets, the signs' colour lying in it
  _slick(F, x, y) {
    const M = this.map, tx = Math.floor(x / 32), ty = Math.floor(y / 32), d = M.inside && M.inside(tx, ty) ? DISTRICTS[M.dist[M.idx(tx, ty)]] : null;
    const want = d && d.tier === 'neon' ? 0.85 * smooth((F.sky.night - 0.1) / 0.45) : 0;   // (carried from `neon2`, the owner 11-30: wetter and from earlier dusk - the neon lying in the street, WC012)
    this.slickK = (this.slickK || 0) + (want - (this.slickK || 0)) * 0.03;
    return this.slickK < 0.01 ? 0 : this.slickK;
  }
  // static lights of a chunk: lamps matched to the v1 lamps (for their warm-up, flicker and breakage)
  _prepLights(list) {
    if (!list.length) return list;
    if (!this.lampGrid) {
      this.lampGrid = new Map();
      for (const l of this.map.lamps || []) { if (!l) continue; const k = Math.floor(l.y / 256) * 1000 + Math.floor(l.x / 256); let a = this.lampGrid.get(k); if (!a) this.lampGrid.set(k, a = []); a.push(l); }
    }
    for (const L of list) {
      if (L.kind !== 'lamp') continue;
      let best = null, bd = 72 * 72;
      const gx = Math.floor(L.x / 256), gy = Math.floor(L.y / 256);
      for (let y = gy - 1; y <= gy + 1; y++) for (let x = gx - 1; x <= gx + 1; x++) for (const l of this.lampGrid.get(y * 1000 + x) || []) {
        const h = lampHead(l);
        const d = Math.min((l.x - L.x) ** 2 + (l.y - L.y) ** 2, (h.x - L.x) ** 2 + (h.y - L.y) ** 2);
        if (d < bd) { bd = d; best = l; }
      }
      L._lamp = best;
    }
    return list;
  }

  // ---- the sky ---------------------------------------------------------------------------------------------
  // SKY_KEYS blend the presets by the clock, then toward rain (a storm after dark) and fog (a misty night stays dark).
  // The sun stands where v1's sky puts it (the shadows agree with the HUD clock and the v1 views) from first light to
  // blue hour; at night the light comes from the night preset's moon. The change-over is eased (sunUp) while the
  // direct light is faint, so neither the shadows nor the light jump - and nothing switches at a threshold.
  _preset(F) {
    const P = this.L && this.L.PRESETS_GAME, blend = this.L && this.L.blendPresets;
    const sky = F.sky, S = this.S;
    if (!P || !blend) return null;
    const m = sky.minutes;
    let i = 0;
    while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1][0] <= m) i++;
    const [ma, a] = SKY_KEYS[i], [mb, b] = SKY_KEYS[i + 1];
    let p = blend(P[a], P[b], smooth((m - ma) / Math.max(1, mb - ma)), this.presetA);
    const dark = darkAt(m), rk = S.rainK || 0;
    if (rk > 0.01) {
      const wetP = dark <= 0 ? P.rain : dark >= 1 ? P.storm : blend(P.rain, P.storm, dark, this.presetD || (this.presetD = {}));
      p = blend(p, wetP, Math.min(1, rk) * 0.92, this.presetB);
    }
    const fog = sky.fog ? sky.fog.k : 0;
    if (fog > 0.02) {
      const fogP = !P.fogNight || dark <= 0 ? P.fog : dark >= 1 ? P.fogNight : blend(P.fog, P.fogNight, dark, this.presetE || (this.presetE = {}));
      p = blend(p, fogP, Math.min(1, fog) * 0.75, p === this.presetB ? this.presetC : this.presetB);
    }
    const up = sunUp(m);
    if (up > 0 && sky.sunDir) {
      const sx = sky.sunDir.x, sy = sky.sunDir.y, l = Math.hypot(sx, sy) || 1;
      const elev = Math.atan(0.62 / Math.max(0.3, sky.shadowLen));
      const c = Math.cos(elev), s = Math.sin(elev);
      const d = p.sunDir || (p.sunDir = [0, 0, 1]), dl = Math.hypot(d[0], d[1], d[2]) || 1, pz = d[2] / dl;
      const x = d[0] / dl + (-sx / l * c - d[0] / dl) * up, y = d[1] / dl + (-sy / l * c - d[1] / dl) * up, zz = pz + (s - pz) * up, n = Math.hypot(x, y, zz) || 1;
      d[0] = x / n; d[1] = y / n; d[2] = zz / n;
      if (this.L.sunKeep) this.L.sunKeep(p, pz, s, up);
    }
    // inside a walk-in after dark: its own lights on - the light eases most of the way to the indoor one (a warm fill, the
    // room's lamps) as you go in, and back out as you leave (11-22, N14: "the hospital's inside is dark at night")
    const inW = F.insideB && F.insideB.walkIn ? 1 : 0, at = this.inAt ?? F.now;
    this.inK = (this.inK ?? inW) + (inW - (this.inK ?? inW)) * Math.min(1, Math.max(0, F.now - at) * INDOOR_EASE);
    this.inAt = F.now;
    const ik = this.inK * dark * INDOOR_NIGHT;
    if (ik > 0.01 && P.indoor) p = blend(p, P.indoor, ik, this.presetF || (this.presetF = {}));
    p.lampsOn = Math.max(p.lampsOn || 0, sky.night);
    p.rain = Math.max(p.rain || 0, rk);
    // (the Strip after dark, carried from `neon2` - WC421: a warm glow off its fronts on the ground, the street
    // mirroring more. Into a kept copy: the frame's settings may be a preset's own object)
    const sk = this.slickK || 0;
    if (sk > 0.01) {
      const q = Object.assign(this._slickP || (this._slickP = {}), p), g = this._slickG || (this._slickG = [0, 0, 0]), a = p.ambGround;
      g[0] = a[0] + 0.055 * sk; g[1] = a[1] + 0.032 * sk; g[2] = a[2] + 0.03 * sk;
      q.ambGround = g; q.reflK = Math.max(p.reflK || 0, 0.7 + 0.4 * sk);
      p = q;
    }
    p.motes = this._nature(F);
    return p;
  }
  // how much of the view is growing ground (grass, fields, the woods' floor; parks in town count for less): the dust
  // drifting in the low sun (lightgame.js). Sampled twice a second round the camera and eased.
  _nature(F) {
    const now = F.now, M = this.map;
    if (!M || !M.tiles) return 0;
    if (!(now - (this.natAt ?? -9) < 0.5)) {
      this.natAt = now;
      let n = 0, g = 0;
      for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) {
        const tx = Math.floor((this.camX + i * 90) / TILE), ty = Math.floor((this.camY + j * 80) / TILE);
        if (!M.inside(tx, ty)) continue;
        n++;
        const k = M.idx(tx, ty), t = M.tiles[k];
        if (t === TT.GRASS || t === TT.FIELD || t === TT.DIRT) g += TOWN.has((DISTRICTS[M.dist[k]] || {}).style) ? 0.35 : 1;
      }
      this.natT = n ? Math.min(1, (g / n) * 1.4) : 0;
    }
    const dt = Math.min(0.1, Math.max(0, now - (this.natPrev ?? now)));
    this.natPrev = now;
    this.natK = (this.natK ?? this.natT) + ((this.natT || 0) - (this.natK ?? this.natT)) * (1 - Math.exp(-dt * 0.8));
    return this.natK;
  }

  // ---- sprites --------------------------------------------------------------------------------------------
  // Only the new art is drawn. A sprite is resident, made here at once (people, while the frame's budget lasts: _now),
  // or asked of the workers and drawn once it lands; meanwhile a thing keeps its last sprite (_v2k), and a vehicle or
  // train seen the first time the nearest heading made.
  _spr(prov, kind, key, args) {
    if (!key) return null;
    if (this.E.hasSprite(key)) return key;
    const g = this.upQ.get(key);                   // back from a worker, not uploaded yet: now
    if (g) { this.upQ.delete(key); if (this._upload(key, g)) return key; }
    if (this.badKeys.has(key)) return null;
    if (kind === 'ped' && this._now(key, args)) return key;
    this._ask(prov, kind, key, args, this.sprPrio);
    this.missN++;
    return null;
  }
  // a person made on this thread, now, while what one takes (est.ped) fits the frame's budget - yours within OWN_MS, or
  // whatever it takes when you have no figure yet (this.meNone: _ped)
  _now(key, args) {
    const fn = this.Pd && this.Pd.pedSprite, est = this.est.ped;
    if (key[1] === 'F' && key[0] === '~' && this.Pd && this.Pd.baronIn && !this.Pd.baronIn()) { this.Pd.loadBaron(new URL('../baron.js', import.meta.url).href); return false; }   // (the founder's look: its own drawing first - peds.js loadBaron; before the lane's word: this page picks his poses by it, _ped)
    if (this.laneOn) return false;   // (the sprite lane makes them: nothing on this thread)
    if (!fn || (this.sprPrio === -3 ? !this.meNone && est > Math.max(OWN_MS, this.syncLeft) : this.syncLeft <= 0 || est > this.syncLeft)) return false;
    const t = performance.now();
    let G = null;
    try { G = fn(...args); } catch (e) { this.badKeys.add(key); this.n.sprErr++; if (this.n.sprErr <= 3) console.warn('[art2] sprite failed', key, e); return false; }
    const ok = !!(G && G.w) && this._upload(key, G);
    const ms = performance.now() - t;
    this.syncLeft -= ms; this.t.syncMs += ms; this.n.sync++; this.est.ped = this.est.ped * 0.8 + ms * 0.2;
    if (ok && this.pool) { const jk = 's' + key; if (this.pool.has(jk)) { this.pool.cancel(jk); this.sprOut = Math.max(0, this.sprOut - 1); } }
    return ok;
  }
  // Ask the workers for a sprite. prio: lower runs sooner (-3 yours, -1 on screen, 0 and up ahead of need).
  // At most a tier's worth of jobs are out at once (asking ahead: half of that). An ask already queued only
  // has its priority raised. true when a job went out.
  _ask(prov, kind, key, args, prio = -1) {
    const pool = this._sprPool(kind, prio);
    if (!key || !pool || pool.dead || !pool.ready || !this.prov[prov]) return false;
    if (this.E.hasSprite(key) || this.upQ.has(key) || this.badKeys.has(key)) return false;
    const jk = 's' + key;
    if (pool.has(jk)) { pool.request(jk, 'sprite', null, prio, null); return false; }
    // (asked ahead of the bake workers, wanted now: over to the lane unless it's being made already)
    if (pool !== this.lane && this.lane && this.lane.has(jk)) return false;   // (on its way from the lane)
    const other = pool === this.lane ? this.pool : null;
    if (other && other.has(jk)) { if (!other.running(jk)) { other.cancel(jk); this.sprOut = Math.max(0, this.sprOut - 1); } else return false; }
    if (this.sprOut >= (prio >= 0 ? this.tier.sprJobs >> 1 : this.tier.sprJobs)) return false;
    this.n.sprReq++; this.sprOut++;
    pool.request(jk, 'sprite', { kind, key, a: args }, prio, (r, err) => {
      this.sprOut = Math.max(0, this.sprOut - 1);
      if (err || !r || !r.g) { this.n.sprErr++; this.badKeys.add(key); if (this.n.sprErr <= 3) console.warn('[art2] sprite failed', key, String(err).slice(0, 300)); return; }
      if (!this.failed && !this.E.hasSprite(key)) this.upQ.set(key, r.g);
    });
    return true;
  }
  // the frame's upload budget (upBudget): may one more of kind ('chunk' | 'spr') go up; and what one took
  _upOk(kind) { const e = this.est; return !e || upBudget(this.upSpent, e[kind], this.upMax, this.upFirst); }
  _upDone(kind, ms) { const e = this.est; if (e) { this.upSpent += ms; this.upFirst = false; e[kind] = e[kind] * 0.8 + ms * 0.2; } }
  _upload(key, g) {
    let ok = false;
    const t = performance.now();
    try { ok = this.E.uploadSprite(key, g) !== false; } catch (e) { console.warn('[art2] uploadSprite', key, e); }
    if (ok) { this.n.sprUp++; this._upDone('spr', performance.now() - t); }
    return ok; // (a full atlas refuses for now: the sprite is asked for again when it is next needed)
  }
  _uploadSprites() {
    let n = this.warming ? 64 : this.tier.sprUp;
    for (const [key, g] of this.upQ) {
      if (n-- <= 0 || !this._upOk('spr')) break;
      this.upQ.delete(key);
      if (!this.E.hasSprite(key)) this._upload(key, g);
    }
  }
  _canvas(i, w, h) {
    let c = this.cvs[i];
    if (!c) c = this.cvs[i] = document.createElement('canvas');
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
    return [c, g];
  }
  // exact-size scratch: getImageData reads the whole canvas
  _sized(i, w, h) { const [c, g] = this._canvas(i, 1, 1); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } g.imageSmoothingEnabled = false; g.clearRect(0, 0, w, h); return [c, g]; }
  // a generated sprite (gen: from the frame's generous budget - GEN_MS of it, gen 2: whatever it takes, when there's
  // nothing to show meanwhile), made once and kept
  _conv(key, make, gen = false) {
    if (this.E.hasSprite(key)) return key;
    if (gen ? this.genBudget-- <= 0 || (gen !== 2 && this.genLeft <= 0) : this.convBudget-- <= 0) return null;
    const t = performance.now();
    let G = null;
    try { G = make(); } catch (e) { console.warn('[art2] generated sprite', key, e); G = null; }
    if (!G) return null;
    let ok = false;
    try { ok = this.E.uploadSprite(key, G) !== false; } catch (e) { console.warn('[art2] uploadSprite', key, e); }
    if (!ok) return null;
    const ms = performance.now() - t;
    this.t.convMs += ms; if (gen) { this.n.gen++; this.genLeft -= ms; } else this.n.conv++;
    return key;
  }
  // the nearest heading already made (within an eighth of a turn either way), for a thing seen the first time
  // a tank's turret (H58: server tank.js): its own model at the hull's angle plus the turret's from it (the damage word's
  // top byte), over the pivot
  // (TURRET_TOP: the turret's top over the tank's ground - art2/vehicles.js 'tankturret', its aerial at 24 + 22)
  // A kayak's stroke (people.js 'paddle' 0-3): yours from your paddling's phase, anyone else's from how they move
  _paddleFr(v, now) { return (v._pfr = this._paddleFr0(v, now)); }   // (kept on it for the splash of each stroke: sound/vehicles.js strokes)
  _paddleFr0(v, now) {
    const pr = this.S.pred;
    if (pr && pr.s && this.S.ctrlId === v.id) return Math.floor((pr.s.pph || 0) * 4) & 3;
    const dt = Math.min(0.2, Math.max(0, now - (v._pt ?? now))), sp = dt > 0 ? Math.hypot(v.rx - (v._px ?? v.rx), v.ry - (v._py ?? v.ry)) / dt : 0;
    v._pt = now; v._px = v.rx; v._py = v.ry;
    v._psp = (v._psp || 0) + (sp - (v._psp || 0)) * Math.min(1, dt * 4);
    if (v._psp > 10 || Math.abs(v.av || 0) > 0.15) v._pph = ((v._pph ?? v.id * 0.37) + dt * PADDLE.rate * (0.55 + 0.45 * Math.min(1, v._psp / 160))) % 1;
    return Math.floor((v._pph ?? 0) * 4) & 3;
  }
  // a vehicle on fire (VF.BURN): the art's looping flames standing up off it, each tongue on its own beat (12-02)
  _vehFlames(v, def, now, z0, wreck) {
    const A = this.A; if (!A || !A.fxKey) return;
    const c = Math.cos(v.ra), s = Math.sin(v.ra), L = def.L || 90, top = def.kind === 'bike' ? 10 : 16;
    const spots = def.kind === 'bike' ? [[0.05, 'fireSmall']] : wreck ? [[0.28, 'fireLarge'], [-0.02, 'fireLarge'], [-0.3, 'fireSmall']] : L > 110 ? [[0.32, 'fireLarge'], [0.05, 'fireSmall'], [-0.28, 'fireSmall']] : [[0.3, 'fireLarge'], [0.0, 'fireSmall']];
    const o = this.flameO || (this.flameO = {}); o.alpha = 1; o.shadow = false; o.flash = 0; o.xray = false; o.flipX = false; o.tint = null;
    for (let i = 0; i < spots.length; i++) {
      const [k, name] = spots[i], inf = this._fx(name); if (!inf) continue;
      const frm = Math.floor(now * (inf.fps || 10) + v.id * 1.7 + i * 2.3) % inf.frames;
      const key = this._spr('actors', 'fx', A.fxKey(name, frm), [name, frm]);
      if (!key) continue;
      const side = (i === 1 ? 0.12 : -0.08) * (def.W || 40);
      this.E.drawSprite(key, v.rx + c * L * k - s * side, v.ry + s * L * k + c * side, Math.max(0, z0) + top, o);
    }
  }
  _turret(v, f, N, z0) {
    const A = this.A, a = v.ra + ((v.parent >>> 24) & 255) / 256 * TAU, hi = quant(a, N), st = A.vehState(f & (VF.WRECK | VF.BURN), 1, 1, 0);
    const d = v._tud || (v._tud = { m: v.d.m, p: v.d.p, vr: v.d.vr, tn: v.d.tn, tt: 1 });
    const key = this._spr('actors', 'vehicle', A.vehicleKey(d, st, hi, N), [d, st, hi, N]) || this._near((h) => A.vehicleKey(d, st, h, N), hi, N);
    if (key) { this.E.drawSprite(key, v.rx - Math.cos(v.ra) * 8, v.ry - Math.sin(v.ra) * 8, Math.max(0, z0), this.opts); this.n.drawn++; }
  }
  _near(keyOf, hi, N) {
    for (let d = 1; d <= N >> 3; d++) for (let s = -1; s <= 1; s += 2) { const k = keyOf((hi + s * d + N) % N); if (this.E.hasSprite(k)) return k; }
    return null;
  }
  // the server appearance as the peds provider wants it (adapted once per descriptor, with its archetype)
  _app(a, ar) {
    if (!this.Pd || !this.Pd.adaptApp || !a) return a;
    let v = this.adapted.get(a);
    if (!v) { v = this.Pd.adaptApp(a, ar || null); this.adapted.set(a, v); }
    return v;
  }
  // ...with a street personality's prop (the descriptor's pp: a cane, a trolley, a cart, dog leads, a guitar: peds.js withProp)
  _propped(A, pp) {
    const m = (this.propped ||= new WeakMap()).get(A) || new Map();
    let v = m.get(pp);
    if (!v) { v = this.Pd.withProp(A, pp); m.set(pp, v); this.propped.set(A, m); }
    return v;
  }
  // someone lying on a paramedic's stretcher (the descriptor's pa: { app, ar } - server ems.js, net.js): their own look in
  // the litter pose at the medic's heading (peds.js litterApp / art2/litter.js), its sprite asked for; its key once made
  _patient(pa, d8) {
    const Pd = this.Pd, m = this.litters || (this.litters = new WeakMap());
    let A = m.get(pa);
    if (!A) { A = Pd.litterApp(this._app(pa.app || {}, pa.ar)); m.set(pa, A); }
    return this._spr('peds', 'ped', Pd.pedKey(A, 'litter', d8, 0, 0), [A, 'litter', d8, 0, 0]);
  }
  // ...with a lamp on the forehead (lights to carry: the descriptor's hh - the hard hat, its lamp - or fl 2, the headlamp)
  _lamped(A, hard) {
    const m = (this.lamped ||= new WeakMap()).get(A) || [];
    if (!m[hard]) { m[hard] = { ...A, hat: hard ? { kind: 'hard', color: 'yellow', lamp: 1 } : { kind: 'headband', color: '#2a2a30', lamp: 1 } }; this.lamped.set(A, m); }
    return m[hard];
  }
  // ...carrying a robbery's takings (the descriptor's mb: server hotmoney.js): the same look with the money sack on the back
  _bagged(A) {
    let v = (this.bagged ||= new WeakMap()).get(A);
    if (!v) { v = { ...A, back: 'moneybag' }; this.bagged.set(A, v); }
    return v;
  }

  // ---- people ---------------------------------------------------------------------------------------------
  // A person: the peds provider's figure (people.js) for their pose, heading and stride, the weapon in hand -
  // or the flashlight when they carry nothing and have it switched on. The rest of a stride is asked for as
  // soon as a walk starts (or turns), so the next frames are there in time.
  // car: the train car they ride - drawn from its spot plus a whole-pixel offset, at its height (no jitter: 10-23)
  // Is this walker in a game of tennis? Anyone on a court ('court' props, k 'tennis': north edge's middle, w across, d
  // down) while a ball is in play on it (server tennis.js). Worked out once a frame.
  _tennisOn(p) {
    const S = this.S, m = S.map;
    if (!m || !m.props) return false;
    if (!this._tc) this._tc = m.props.filter((q) => q && q.t === 'court' && q.k === 'tennis' && q.w && q.d).map((q) => [q.x - q.w / 2, q.y, q.x + q.w / 2, q.y + q.d]);
    if (!this._tc.length) return false;
    if (this._tcF !== this.frameNo) {
      this._tcF = this.frameNo; this._tcOn = [];
      for (const b of S.ents.values()) if (b.kind === K.BALL && b.d && b.d.t === 6) for (const c of this._tc) if (b.rx > c[0] - TENNIS_OUT && b.rx < c[2] + TENNIS_OUT && b.ry > c[1] - TENNIS_OUT && b.ry < c[3] + TENNIS_OUT) this._tcOn.push(c);
    }
    for (const c of this._tcOn) if (p.rx > c[0] - TENNIS_RUN && p.rx < c[2] + TENNIS_RUN && p.ry > c[1] - TENNIS_RUN && p.ry < c[3] + TENNIS_RUN) return true;
    return false;
  }
  // Real people through a shop's window (the owner, 11-26: "if we have humans in the window we want it to be actual
  // NPCs through the window, not static images of humans"). Whoever is in a room that fronts south - its clerk, its
  // customers, another player - is drawn from the street the way the window's own picture is: in elevation, where they
  // are along the front, as a card just behind it that the engine shows through glass and through nothing else
  // (engine.js o.win): the mullions, the door, the wall under the sill, an OPEN sign and whatever stands before the
  // window all hide them. Lowered until the head is under the glass's top (an awning's edge), as far as the sill hides
  // it. The clerk, who stands at the counter in line with the door, is shown at the pane beside the door.
  // _glass: a chunk just in - each such front in it, per art column: the glass's foot and head over the base line.
  _glass(cx, cy, g) {
    const m = this.map, f = g.flag, p1 = g.p1, k = CHUNK / g.w, x0 = cx * CHUNK, y0 = cy * CHUNK;
    if (!this.E.glassSink || !f && !p1) return;
    if (this._frOf !== m.walkIns) { this._frOf = m.walkIns; this._fronts = (m.walkIns || []).map((id) => m.buildings[id]).filter((b) => b && b.walkIn && b.walkIn.south); }   // (the fronts there are, listed once: a thousand in World v3)
    for (const b of this._fronts) {
      const bx = b.tx * TILE, n = b.tw * TILE >> 1;
      if (bx >= x0 + CHUNK || bx + n * 2 <= x0) continue;
      const u = b.walkIn.units[0], gz = this._gz((u.door.tx + 1) * TILE, u.door.ty * TILE + 24), by = (u.door.ty + 1) * TILE - gz;
      if (by <= y0 || by - WIN_TOP >= y0 + CHUNK) continue;
      let G = this.glass.get(b.id);
      if (!G || G.gz !== gz) this.glass.set(b.id, G = { a: new Uint8Array(n * 2), gz, pane: [] });
      G.pane.length = 0;
      for (let c = 0; c < n; c++) {
        const x = bx + c * 2 + 1 - x0;
        if (x < 0 || x >= CHUNK) continue;
        let lo = 0, hi = 0;
        for (let z = 2; z < WIN_TOP; z += 2) {
          const y = by - z - y0;
          if (y < 0 || y >= CHUNK) continue;
          const i = Math.floor(y / k) * g.w + Math.floor(x / k);
          if ((f ? f[i] : p1[i * 4 + 2]) & F_GLASS) { if (!lo) lo = z; hi = z + 2; } else if (lo) break;
        }
        if (lo) { G.a[c * 2] = G.a[c * 2] ? Math.min(G.a[c * 2], lo) : lo; G.a[c * 2 + 1] = Math.max(G.a[c * 2 + 1], hi); }
      }
    }
  }
  _atWindow(p, now, F) {
    const m = this.map, b = !F.spec && !(p.flags & (PF.DEAD | PF.DOWN)) && walkInAtM(m, p.rx, p.ry), G = b && this.glass.get(b.id);
    if (!G) return;
    const W = b.walkIn, tx = p.rx / TILE, ui = Math.max(0, W.units.findIndex((q) => tx >= q.x0 && tx < q.x1 + 1)), u = W.units[ui], bx = b.tx * TILE, A = G.a;
    const tall = (x) => { const c = (x - bx >> 1) * 2; return A[c + 1] - A[c] >= WIN_MIN && A[c] <= WIN_SILL ? A[c + 1] : 0; };
    let x = p.rx;
    if (Math.abs(x - u.clerk.x) < 20 && Math.abs(p.ry - u.clerk.y) < 20) {
      if (G.pane[ui] === undefined) {   // (the pane nearest the clerk's place with room for a figure: looked for once)
        G.pane[ui] = 0;
        for (let d = 0; d < (u.x1 + 1 - u.x0) * TILE; d += 2) { const q = [x - d, x + d].find((v) => v > u.x0 * TILE + 8 && v < (u.x1 + 1) * TILE - 8 && tall(v - 8) && tall(v) && tall(v + 8)); if (q) { G.pane[ui] = q; break; } }
      }
      x = G.pane[ui];
    }
    const hi = x ? Math.min(tall(x) || 99, tall(x - 4) || 99, tall(x + 4) || 99) : 99, by = (u.door.ty + 1) * TILE - G.gz;   // (the lowest of the glass's head round them: an awning's scallops don't bob a walker)
    if (hi > 98 || this._gz((W.units[0].door.tx + 1) * TILE, W.units[0].door.ty * TILE + 24) !== G.gz) return;
    if (this.fades.size) {   // (not on a ghost: that front's own, or of what is drawn over it - the fading ones' pictures, looked up once a frame)
      let R = this._fr || (this._fr = []);
      if (this._frN !== this.frameNo) { this._frN = this.frameNo; R.length = 0; for (const st of this.chunkState.values()) for (const r of st.blds || []) if (this.fades.has(r[0])) R.push(r); }
      if (this.fades.has(b.id) || R.some((r) => x + 12 > r[1] && x - 12 < r[3] && by > r[2] && by - WIN_TOP < r[4])) return;
    }
    const w = this.win = this._win || (this._win = [0, 0, 0, 0]);
    w[0] = x; w[1] = by + G.gz; w[2] = Math.max(0, Math.min(WIN_DROP, WIN_HEAD - hi)); w[3] = G.gz;
    this.sprPrio = -1; this._ped(p, now, false, F); this.win = null;
  }
  // (a phone's lighter crowd) the frame of its pose someone else's figure is drawn at
  _lf(ppose, pf) { return ppose === 'idle' ? 0 : ppose.startsWith('walk') ? (this.fastV ? STRIDE2 : STRIDE4)[pf] ?? pf : pf; }
  _ped(p, now, me, F, extraZ = 0, car = null) {
    const E = this.E, Pd = this.Pd;
    if (p.flags & PF.INVEH) return;
    if (p.d && p.d.ar && p.d.ar.startsWith('pet:')) { this._pet(p, now); return; }
    if (p.blink === 3 || !Pd || !Pd.pedKey) return;
    const api = this.api, L = api.pedLook(p, now), f = p.flags, pose = L.pose;
    let d8 = dir8(p.ra + (L.turn || 0));   // (spun round as they go down; a dancer's spin: below)
    const lite = this.lite && !me;
    if (lite) { if (d8 !== p._tc) { p._tc = d8; p._tt = now; } if (p._td === undefined || now - p._tt > 0.15) p._td = d8; d8 = p._td; }
    const lying = !L.upright && LYING.has(pose) && !L.flying && !L.swimming;
    let ppose = L.surf ? pose : L.swimming ? 'swim' : L.upright ? (pose === 'move' ? 'walk' + L.lvl : pose) : lying ? pose : pose === 'roll' ? 'roll' : 'down';   // (L.surf: on a surfboard - surf poses, people.js)
    let lift = L.lift || 0;   // (an ollie on a skateboard: client pedLook)
    if (L.flying) { const k = L.flT / (p.flingDur || 1); lift = Math.sin(Math.PI * k) * 20; }
    // falling from an aircraft (server skydive.js): spread out face down in free fall, hanging upright under the canopy
    const sky = p.sky ? (p.rsky || p.sky) : 0;
    if (sky) { ppose = p.chute ? 'idle' : 'swim'; lift = 0; }
    // (a paramedic wheeling someone on the stretcher - the descriptor's pa, server ems.js: that very person lies on it, drawn
    // after them; the stretcher empty under them - or with the blanket figure till their sprite is ready)
    const ptk = p.d.pp === 'stretcherPt' && p.d.pa && Pd.litterApp && L.upright ? this._patient(p.d.pa, d8) : null;
    const A1 = this._app(p.d.app || {}, p.d.ar), A0 = p.d.mb && A1 ? this._bagged(A1) : A1, A3 = p.d.pp && A0 && Pd.withProp ? this._propped(A0, ptk ? 'stretcher' : p.d.pp) : A0;
    const A2 = (p.d.hh || p.d.fl === 2) && A3 ? this._lamped(A3, p.d.hh ? 1 : 0) : A3;   // (a hard hat, a headlamp: lights to carry)
    let pf = ppose === 'idle' && Pd.idleFrame ? Pd.idleFrame(p.id, now) : Pd.pedFrame(ppose, L.fr);
    if (lying && (f & PF.DEAD) && p.deadK === 'halved' && this._halves(p, A2, ppose, d8, pf)) return;   // (cut in two by the plasma blade)
    // unarmed with the flashlight on: it's in your hand; under an open umbrella (standing or walking): its shaft is
    const umb = !!(f & PF.UMBRELLA) && !(p.extra | 0) && !p.d.fl && (ppose === 'idle' || ppose.startsWith('walk')) && !!Pd.umbrellaTop;
    // (a player with their phone menu open holds the phone: d.ph 1, server phone.js - in place of the weapon; someone
    // filming or taking photos holds it up in both hands: d.ph 2, server npc.js spectacle)
    const phone = !!p.d.ph && (ppose === 'idle' || ppose.startsWith('walk'));
    // felling a tree (d.ch: server felling.js): the axe swung, the chainsaw held out; the lantern carried by its bail
    if (p.d.ch && L.upright) { ppose = 'swing'; pf = p.d.ch === 4 ? 1 + (Math.floor(now * 14) & 1) : Pd.pedFrame('swing', Math.floor(now * 6 + p.id) % 4); }
    let wpn = L.board || L.surf || sky ? 0 : phone ? (p.d.ph === 2 ? 'phoneUp' : p.d.ph === 3 ? 'phoneSelfie' : 'phone') : p.d.ch ? (p.d.ch === 4 ? 'chainsaw' : p.d.ch === 5 ? 'pickaxe' : 'axe') : (p.extra | 0) || (p.d.fl === 1 ? 'flashlight' : p.d.fl === 4 ? 'lantern' : umb ? 'umbrella' : 0);
    // (the Boom Tester, shared/items.js boomtest: nothing in the hands - they glow, and a shot is thrown as a punch:
    // main.js pedPose; _boomHands below)
    const boomH = wpn === BOOM_I;
    if (boomH) wpn = 0;
    // (in a game of tennis - the owner's "tennis rackets in hand": a racket, and the hit a swing, not a punch)
    if (!wpn && L.upright && this._tennisOn(p)) { wpn = 'racket'; if (ppose === 'punch') ppose = 'swing'; }
    // a street personality's own walk (the descriptor's gt: a hunch, a strut, a board, blades, dancing) or a seat on a bench (sb)
    if ((p.d.gt || p.d.sb) && (!wpn || (p.d.gt === 'dance' && p.d.dm !== undefined) || p.d.gt === 'emote') && Pd.personaPose) { const q = Pd.personaPose(p.d, ppose); if (q !== ppose) { ppose = q; pf = q === 'dance' ? Math.floor(now * 3.4 + p.id * 0.37) % 4 : q === 'sitx' && Pd.sitFrame ? Pd.sitFrame(p.d, p.id, now) : q === 'sit' && Pd.actSitFrame ? Pd.actSitFrame(p.d, p.id, now) : q === 'pushup' || q === 'situp' ? repFrame(p, now) : q === 'cue' && Pd.cueFrame ? Pd.cueFrame(p, p.id) : Pd.pedFrame(q, L.fr); } }   // (a dance move: danced whatever's in hand - task #394)
    if (Pd.isDance && Pd.isDance(ppose)) { pf = Pd.danceFrame(p.d.dm, p.id, now); d8 = Pd.danceDir(p.d.dm, d8, pf); }   // (a dance move, task #394: on the beat; the spin goes round)
    if (Pd.emoteAt && Pd.emoteAt(p, ppose, now)) { ppose = p._emQ; pf = p._emF; }   // (an emote on the body - its way in, its beats, its way out: art2/poses.js)
    if (A1 && A1.founder && Pd.baronPose) { const q = Pd.baronPose(sky && !p.chute, ppose, p, now, wpn, this); if (q) { ppose = q[0]; pf = q[1]; } }   // (the Dead Baron's wings beat, and he flies: art2/baron.js)
    const bo = bladeOpt(p, wpn);   // (a plasma blade in its owner's colour)
    this.meNone = me && !(p._v2k && E.hasSprite(p._v2k));
    if (me && this.warming && World2.X) World2.X.warmMe(this, A2, wpn, bo);
    if (lite) pf = this._lf(ppose, pf);
    const fx = lite && !wpn && !ptk && L.upright && MIRROR[d8] !== d8, dk = fx ? MIRROR[d8] : d8;   // (dk: the heading its sprite is made at)
    let sk = this._spr('peds', 'ped', Pd.pedKey(A2, ppose, dk, pf, wpn, bo), [A2, ppose, dk, pf, wpn, bo]);
    // (a blink, peds.js blinkAt: the same figure, the eyes shut - asked for a second ahead, shown only once it's made)
    const bk = !lite && sk && Pd.blinkAt && Pd.BLINKS.test(ppose) && !lying ? Pd.blinkAt(p.id, now) : 0;
    if (bk) { const ob = { ...(bo || {}), bl: 1 }, kb = this._spr('peds', 'ped', Pd.pedKey(A2, ppose, d8, pf, wpn, ob), [A2, ppose, d8, pf, wpn, ob]); if (bk === 1 && kb) sk = kb; }
    if (!sk) sk = p._v2k && E.hasSprite(p._v2k) ? p._v2k : null; // (the last one while the new one is made)
    if (ppose !== p._cp || dk !== p._cd || wpn !== p._cw || A2 !== p._ca || (this.frameNo + p.id) % 40 === 0) {
      p._cp = ppose; p._cd = dk; p._cw = wpn; p._ca = A2;
      if (!lite || ppose !== 'idle') this._cycle(A2, ppose, dk, wpn, me ? -2 : 0, bo, false, lite);
    }
    if (!sk) return;
    p._v2k = sk;
    const o = this.opts;
    o.alpha = 1; o.flash = L.hitK > 0.4 ? L.hitK - 0.4 : 0; o.xray = !!me && !sky && !p.parent && !L.board && !L.surf; o.flipX = fx; o.shadow = !sky; o.tint = null;   // (up in the sky: its shadow on the ground is the overlay's - main.js drawSkyShadows)
    // burned to death: blackened (the record's charred bit, server combat.js kill); just put out: singed a while (FI1)
    const sg = now - (p.burnOff ?? -99);
    if (p.char && (f & PF.DEAD)) o.tint = CHAR_PED;
    else if (sg < 14) { const t = p._sg || (p._sg = [1, 1, 1]), u = sg / 14; for (let i = 0; i < 3; i++) t[i] = SINGED[i] + (1 - SINGED[i]) * u * u; o.tint = t; }
    if (f & PF.GHOST) o.alpha = 0.45 + 0.2 * Math.sin(now * 8);
    if (p.blink) o.alpha *= Math.floor(now * (p.blink === 1 ? 3 : 10)) % 2 ? 0.18 : 1;
    const w = this.win;   // (seen through a shop's window: _atWindow)
    if (w) { o.xray = false; o.shadow = false; o.tint = WIN_TINT; o.win = w[1]; E.drawSprite(sk, w[0], w[1] + w[2], w[3], o); o.win = 0; this.n.drawn++; return; }
    const hx = L.hitK ? Math.cos(p.hitA) * 4 * L.hitK : 0, hy = L.hitK ? Math.sin(p.hitA) * 3 * L.hitK : 0;
    const z0 = (sky ? sky * SKY_LIFT : (car ? 0 : this._z0(p, L.swimming)) + lift) + extraZ, ap = E.ap || 1;
    o.under = L.swimming && underDeckAt(this.map, p.rx, p.ry) ? UNDER_Z : 0;   // (swimming under a bridge or the highway's deck)
    // (stepping into a walk-in before its cut-away is drawn: the shop's front and roof are still the street's picture, and
    // under the depth test you went behind them - an outline up over the front, then down into the shop when the cut-away
    // landed: the hop at the door, the owner 11-25. Meanwhile you're drawn over its picture, where you stand: the sprite
    // raised by DOOR_LIFT in depth only, its place on screen the same - y and z0 both up by it)
    const dl = me && !car && !sky && F.insideB && F.insideB.walkIn && !this.insideReady(F.insideB) ? DOOR_LIFT : 0;
    if (dl) { o.xray = false; o.shadow = false; }
    E.drawSprite(sk, (car ? car.rx + snapTo(p.rx - car.rx, ap) : p.rx) + hx, (car ? car.ry + snapTo(p.ry - car.ry, ap) : p.ry) + hy + dl, z0 + dl, o);
    o.under = 0; o.flipX = false;
    this.n.drawn++;
    if (boomH && !lying && !car) this._boomHands(p, now, z0, ppose, pf);
    if (sky && p.chute) {   // the canopy over them, its span across the way they're drifting (liveart.js parachuteSprite)
      const q = ((Math.round(p.ra / (Math.PI / 4)) % 8) + 8) % 8, k = p.id & 1, ck = this._conv(`chute|${q}|${k}`, () => parachuteSprite(q, k), true);
      if (ck) { o.flash = 0; E.drawSprite(ck, p.rx, p.ry, z0 + 30, o); this.n.drawn++; }
    }
    if (ptk) {   // (the patient, on the stretcher's pad in front: art2/litter.js)
      const at = Pd.litterAt(d8, this._ltAt || (this._ltAt = [0, 0]));
      o.xray = false; o.flash = 0;
      E.drawSprite(ptk, p.rx + hx + at[0], p.ry + hy + at[1], z0 + Pd.LITTER.z, o);
      this.n.drawn++;
    }
    if (f & PF.UMBRELLA) {
      // (the canopy: their own look, liveart.js umbrellaStyle; its rim drop px below the shaft's top - or, the
      // umbrella not in hand, centred over them at that height)
      const ui = umbrellaStyle(p.id), uk = this._conv(`gumb|${ui}`, () => umbrellaSprite(ui), true), U = umbrellaShape(ui), drop = U.drop;
      if (uk) {
        o.flash = 0; o.xray = false;
        if (umb) { const t = Pd.umbrellaTop(d8, this._umbT || (this._umbT = [0, 0, 0]), U.k); E.drawSprite(uk, p.rx + hx + t[0], p.ry + hy + t[1], z0 + t[2] - drop, o); }  // on the shaft in the hand
        else E.drawSprite(uk, p.rx, p.ry, z0 + 44 - drop, o);
      }
    }
  }
  // The Boom Tester's glowing hands: an ember on each (liveart.js handGlow), the throwing hand's a flare as the punch
  // goes out; where the hands are, by the pose (BOOM_HANDS: [reach ahead, out to the side, height] px - the people's
  // art, measured by eye off its idle, aim and punch poses); each lights what's round it (_lights).
  _boomHands(p, now, z0, ppose, pf) {
    const a = p.ra || 0, ca = Math.cos(a), sa = Math.sin(a), o = this.opts, E = this.E;
    const punch = ppose === 'punch', fr = punch ? pf % 3 : 0, side = punch && pf >= 3 ? -1 : 1;
    const H = punch ? BOOM_HANDS.punch[fr] : ppose === 'aim' || ppose === 'aimw' ? BOOM_HANDS.aim : BOOM_HANDS.idle;
    const walk = !punch && typeof ppose === 'string' && ppose.startsWith('walk');   // (walk0-walk3: the hands swing - boomGaitHand)
    const fl = Math.floor(now * 9 + p.id) & 1;
    o.alpha = 1; o.flash = 0; o.xray = false; o.shadow = false; o.tint = null; o.flipX = false; o.air = true;
    for (const s of [1, -1]) {
      const thrown = punch && s === side, h = thrown ? H : punch ? BOOM_HANDS.back : walk ? boomGaitHand(ppose, pf, s > 0, s > 0 ? this._bgR || (this._bgR = [0, 0, 0]) : this._bgL || (this._bgL = [0, 0, 0])) : H, k = thrown && fr > 0 ? 2 : fl;
      const x = p.rx + ca * h[0] - sa * h[1] * s, y = p.ry + sa * h[0] + ca * h[1] * s * BOOM_SIDE_Y, key = this._conv(`bhand|${k}`, () => handGlow(k), true);
      if (key) { E.drawSprite(key, x, y + BOOM_LIFT, z0 + h[2] + BOOM_LIFT, o); this.n.drawn++; }
      const L = this.boomL[this.nBoomL] || (this.boomL[this.nBoomL] = [0, 0, 0, 0, 0]);
      L[0] = x; L[1] = y; L[2] = z0 + h[2]; L[3] = k === 2 ? 150 : 64; L[4] = k === 2 ? 1.5 : 0.7; L[5] = 0; this.nBoomL++;
    }
    o.air = false; o.sky = false; o.shadow = true;
  }
  // Someone the plasma blade cut in two: the body as it lies, in two halves a little apart, the cut edges seared
  // (peds.js pedSprite opt.cut; both halves keep the body's anchor). false while the halves are still being made (the
  // whole body is drawn meanwhile).
  _halves(p, A2, ppose, d8, pf) {
    const Pd = this.Pd, E = this.E;
    const ka = this._spr('peds', 'ped', Pd.pedKey(A2, ppose, d8, pf, 0, CUT_A), [A2, ppose, d8, pf, 0, CUT_A]);
    const kb = this._spr('peds', 'ped', Pd.pedKey(A2, ppose, d8, pf, 0, CUT_B), [A2, ppose, d8, pf, 0, CUT_B]);
    if (!ka || !kb) return false;
    const o = this.opts;
    o.alpha = 1; o.flash = 0; o.xray = false; o.flipX = false; o.shadow = true; o.tint = null;
    const z0 = this._z0(p, false);
    E.drawSprite(ka, p.rx, p.ry, z0, o); E.drawSprite(kb, p.rx, p.ry, z0, o);
    this.n.drawn += 2;
    return true;
  }
  // every frame of a looping pose (stride, idle, carry...) at this heading, asked for ahead
  _cycle(A2, ppose, d8, wpn, prio, bo, queue = false, lite = false) {
    const Pd = this.Pd, n = (Pd.PED_POSES && Pd.PED_POSES[ppose]) || 1;
    if (n < 2 || n > 8) return;
    for (let i = 0; i < n; i++) {
      if (lite && this._lf(ppose, i) !== i) continue;   // (a phone's crowd: only the frames it draws)
      const key = Pd.pedKey(A2, ppose, d8, i, wpn, bo), a = [A2, ppose, d8, i, wpn, bo];
      if (queue) this.warmQ.unshift(['peds', 'ped', key, a, prio]); else this._ask('peds', 'ped', key, a, prio);   // (queue: through warmQ, as room allows)
    }
  }
  // ---- animals, vehicles, trains, small things ------------------------------------------------------------------
  _pet(p, now) {
    const A = this.A, E = this.E;
    if (!A || !A.animalKey) return;
    const kind = petKind(p), base = kind.split(':')[0], sp = p.as || 0, still = now - (p.stillSince ?? now) > 1.2;
    const S2 = SPECIES[base];
    // a pet home with its owner (server pets.js: APOSE.happy): never sitting still - the tail going fast, hopping
    const happy = !S2 && ((p.extra || 0) & 31) === APOSE.happy && !(p.flags & (PF.DEAD | PF.DOWN));
    // a wild animal: what it's doing comes from the server (fauna.js APOSE in the extra byte; bit 7 in the water);
    // a pet or a farm animal: standing still a while it sits, or puts its head down and grazes (now and then looking
    // up); down or dead: lying on its side; hurt (a police dog: server k9.js), limping
    const pose = S2 ? wildPose(p, S2, base, sp, now, this.map)
      : p.flags & (PF.DEAD | PF.DOWN) ? 'lie' : sp > 12 && p.hp < 0.5 ? 'limp' : sp > 70 ? 'run' : sp > 12 ? 'walk' : !still || happy ? 'idle'
        : GRAZERS.has(kind) ? ((Math.floor(now / 3.3) + p.id) % 4 ? 'graze' : 'idle') : WILD_IDLE.has(kind) ? 'idle' : 'sit';
    const n = (A.ANIMAL_FRAMES && A.ANIMAL_FRAMES[pose]) || 1, d8 = dir8(p.ra);
    // cut in two by the plasma blade: the carcass in two halves, the cut edges seared (actors.js 'cutA' / 'cutB')
    if ((p.flags & PF.DEAD) && p.deadK === 'halved' && A.ANIMAL_FRAMES && A.ANIMAL_FRAMES.cutA) {
      const ka = this._spr('actors', 'animal', A.animalKey(kind, 'cutA', d8, 0), [kind, 'cutA', d8, 0]);
      const kb = this._spr('actors', 'animal', A.animalKey(kind, 'cutB', d8, 0), [kind, 'cutB', d8, 0]);
      if (ka && kb) {
        const o = this.opts; o.alpha = 1; o.flash = 0; o.xray = false; o.shadow = true; o.tint = null; o.flipX = false; o.air = false;
        const z0 = this._z0(p, false);
        E.drawSprite(ka, p.rx, p.ry, z0, o); E.drawSprite(kb, p.rx, p.ry, z0, o); this.n.drawn += 2;
        return;
      }
    }
    const rate = pose === 'run' ? 14 : pose === 'limp' ? 6 + sp / 20 : pose === 'fly' ? (S2 && S2.size === 'medium' ? 7 : 11) : pose === 'walk' ? 8 : pose === 'stalk' ? 5 : pose === 'idle' ? (happy ? 12 : 3) : pose === 'swim' ? 2.5 : pose === 'plunge' ? 7 : pose === 'catch' || pose === 'wadecatch' ? 4 : 1.5;   // (happy: the tail wagging nineteen to the dozen)
    if (pose !== p._cp) p._pt = now;
    const brch = base === 'shark' && pose === 'pounce';   // (a breach is played once from when it starts: up, then dropping back)
    const fr = pose === 'dead' || (pose === 'lie' && p.flags & PF.DEAD) ? 0 : brch ? (now - p._pt < 0.45 ? 0 : 1) : Math.floor(now * rate + p.id) % n;
    let sk = this._spr('actors', 'animal', A.animalKey(kind, pose, d8, fr), [kind, pose, d8, fr]);
    if (!sk) sk = p._v2k && E.hasSprite(p._v2k) ? p._v2k : null;
    if (pose !== p._cp || d8 !== p._cd) {
      p._cp = pose; p._cd = d8; for (let i = 0; i < n; i++) this._ask('actors', 'animal', A.animalKey(kind, pose, d8, i), [kind, pose, d8, i], 0);
      if (base === 'shark' && pose === 'dive') for (let i = 0; i < 2; i++) this._ask('actors', 'animal', A.animalKey(kind, 'pounce', d8, i), [kind, 'pounce', d8, i], 0);   // (gone under: its breach is made ready - it comes within two seconds)
    }
    if (!sk) return;
    p._v2k = sk;
    const o = this.opts; o.alpha = 1; o.flash = 0; o.xray = false; o.shadow = true; o.tint = null; o.flipX = false;
    // up in the air (a bird in flight: its shadow on the ground below), up a trunk (a squirrel), or a happy pet's hops
    // (up at its owner standing, a bounce in its stride racing round them: its shadow stays on the ground)
    const hop = happy ? (pose === 'idle' ? petHop(now, p.id) : pose === 'run' || pose === 'walk' ? petHop(now * 1.6, p.id) * 0.35 : 0) : 0;
    const up = p._up = pose === 'fly' ? 34 + Math.sin(now * 2.3 + p.id) * 5 : pose === 'climb' ? 16 : HIGH[pose] ? HIGH[pose] + Math.sin(now * 0.9 + p.id) * (pose === 'soar' ? 6 : 2) : hop;   // (p._up: waterlife.js - no wake in the air)
    o.air = pose === 'fly' || hop > 0.5 || !!HIGH[pose]; o.sky = pose === 'fly' || !!HIGH[pose];
    if (p.hitAt !== undefined && now - p.hitAt < 0.12) o.flash = 0.6;   // (hit: a white flash, like people)
    // a bird up in the air: its own shape on the ground, not the column the shadow march makes of something up off it
    const flies = up > 8 && S2 && S2.bird;
    if (base === 'shark' && pose === 'dive') { o.alpha = 0.6; o.shadow = false; }   // (gone under: a shadow down in the water)
    const gz = this._z0(p, false);
    if (flies) { o.shadow = false; this._flyShadow(p.rx, p.ry, up, p.ra, SPAN[base] || 16, pose === 'fly' ? fr / n : pose === 'stoop' ? -1 : 0, gz); }
    E.drawSprite(sk, p.rx, p.ry, gz + up, o); this.n.drawn++;
    o.air = false; o.sky = false; o.shadow = true; o.alpha = 1;
  }

  // a vehicle: the actors provider's model at heading hi of N (by tier), its lights, brakes, siren, wreck;
  // the headings either side are asked for whenever it turns (yours sooner), and the siren's other flash
  _veh(v, now, me) {
    const def = VEHICLE_BY_INDEX[v.d.m], A = this.A;
    if (def && def.kind === 'air') { this._air(v, now, me); return; }   // (aircraft: their block models - H66)
    if (def && def.horse) { this._horse(v, now, me, def); return; }   // (a horse: the animal's own sprite, its rider up in the saddle - #325)
    if (!def || !A || !A.vehicleKey || !A.vehState) return;
    const E = this.E, api = this.api, f = v.flags, N = this.tier.N;
    const sinking = def.kind !== 'boat' && WATER_T[this.map.tileAtPx(v.rx, v.ry)] === 1 && wadeBand(this.map, v.rx, v.ry, def) === WB.DEEP, sk = Math.min(1, (v.sinkT || 0) / 3);   // (shallower than it can ford: wading, not sinking - shared/physics.js wade)
    const hi = quant(v.ra, N), phase = Math.floor(now * 6) % 2 ? 1 : 2, st = A.vehState(f, phase, v.hp, v.parent);   // (parent: its damage word - task #402)
    if (this.lite) st.brake = st.rev = false;   // (a phone: no sprite of its own for the brake and reversing lamps - every heading again at each)
    if (st.cut) { this._vehCut(v, now, me, st, hi, N); return; }   // (cut in two by a plasma blade)
    if (v.extra & 3 && A.towOf) st.tow = A.towOf(v.extra);
    if (def.id === 'forklift') st.reel = (v.extra >> 4) & 3;   // (the forks' height: server forklift.js)   // (on a tow truck's hook: drawn tilted, the hooked end up - server tow.js)
    // a combine at work: its reel turning (a third of a bat a step, six steps a second) while it moves and a moment after
    if (def.id === 'combine' && !(f & VF.WRECK)) {
      const mv = Math.abs(v.rx - (v._rlx ?? v.rx)) + Math.abs(v.ry - (v._rly ?? v.ry));
      v._rlx = v.rx; v._rly = v.ry;
      if (mv > 0.15) v._reelT = now;
      if (now - (v._reelT ?? -9) < 0.5) {
        st.reel = Math.floor(now * 6) % 3;
        for (let q = 1; q < 3; q++) { const s3 = { ...st, reel: (st.reel + q) % 3 }; this._ask('actors', 'vehicle', A.vehicleKey(v.d, s3, hi, N), [v.d, s3, hi, N], me ? -2 : 0); }
      }
    }
    let use = this._spr('actors', 'vehicle', A.vehicleKey(v.d, st, hi, N), [v.d, st, hi, N]);
    if (!use && v._v2k && E.hasSprite(v._v2k)) use = v._v2k;
    if (!use) use = this._near((h) => A.vehicleKey(v.d, st, h, N), hi, N);
    const fx = f + ((v.extra | 0) & 7) * 65536;   // (the flags and the tow state)
    if (v._hi !== hi || v._hn !== N || v._hf !== fx) {
      const tw = this.lite && !me ? (v._hn === N ? ((hi - v._hi + N * 1.5) % N) - N / 2 : 0) : null;   // (a phone: only the next heading the way it turned)
      v._hi = hi; v._hn = N; v._hf = fx;
      for (let d = -1; d <= 1; d += 2) { if (tw !== null && d * tw <= 0) continue; const h = (hi + d + N) % N; this._ask('actors', 'vehicle', A.vehicleKey(v.d, st, h, N), [v.d, st, h, N], me ? -2 : 1); }
      if (f & (VF.SIREN | VF.BEACON)) { const s2 = A.vehState(f, 3 - phase, v.hp, v.parent); this._ask('actors', 'vehicle', A.vehicleKey(v.d, s2, hi, N), [v.d, s2, hi, N], me ? -2 : 0); }
    }
    // A ferry swings through heading after heading on every trip, and the car ferry's take a while to draw: once one is
    // near, all its headings are asked for, a few a frame and the nearest first, so a turn doesn't show an old heading
    if (def.ferry && v._allF !== (f & 1) + N * 2) { v._allF = (f & 1) + N * 2; v._allN = 0; }   // (its lights on at night: another set)
    if (def.ferry && (v._allN | 0) < N) {
      for (let n = 0; n < 3 && (v._allN | 0) < N && this.sprOut < this.tier.sprJobs >> 1; n++) {
        const k = v._allN | 0, h = (hi + ((k + 1) >> 1) * (k & 1 ? 1 : -1) + 2 * N) % N;
        this._ask('actors', 'vehicle', A.vehicleKey(v.d, st, h, N), [v.d, st, h, N], 3);
        v._allN = k + 1;
      }
    }
    if (!use) return;
    v._v2k = use;
    const o = this.opts;
    // (your own car shows through what hides it; anything ridden in the open - a bike, a cart, a boat, a jet ski -
    // doesn't: its rider drawn over it would read as something in front of it, an outline through the rider - owner, b1c)
    const open = def.kind === 'bike' || def.kind === 'boat' || !!def.crew || !!def.cart || !!def.open;
    o.alpha = sinking ? 1 - 0.75 * sk : 1; o.flash = 0; o.xray = !!me && !open; o.flipX = false; o.shadow = !sinking; o.tint = v.tint || null;   // (render/boom.js)
    if (v.blinkUntil > now) o.alpha *= Math.floor(now * 10) % 2 ? 0.25 : 1;
    const lean = def.kind === 'boat' ? 0 : -(v.lean || 0) * (def.cart ? 0.6 : def.kind === 'bike' ? 2.5 : 1.6);
    const jz = def.kind === 'bike' || def.kind === 'car' ? jumpLift(this.map, v, now) : 0;   // (riding the MX park's tabletops, flying off them: jumps.js - looks only)
    v._jz = jz; o.air = jz > 6;
    const z0 = this._z0(v, def.kind === 'boat') - (sinking ? sk * 8 : 0) + jz;
    // a moving boat: its foam under the hull (bow collar, churned stern, the V close behind) and wake points
    // dropped for the trail that spreads and fades behind it (_wakeTrail)
    // a boat (or a swimmer) part-way under a bridge: the deck over it hides it (o.under caps its depth below a deck's) -
    // its foam too (b1c)
    const under = def.kind === 'boat' && this._underDeck(v.rx, v.ry, v.ra, def.L);
    if (def.kind === 'boat' && A.wakeKey && !sinking) {
      const b = v.buf, sp = b && b.length > 1 ? Math.hypot(b[b.length - 1].x - b[b.length - 2].x, b[b.length - 1].y - b[b.length - 2].y) * 20 : 0;
      if (sp > 40) {
        const fr = Math.floor(now * 8) & 3, wk = this._spr('actors', 'wake', A.wakeKey(v.d, hi, N, fr), [v.d, hi, N, fr]);
        if (wk) { const wo = this.wakeO || (this.wakeO = {}); wo.alpha = Math.min(1, sp / 220); wo.shadow = false; wo.flash = 0; wo.xray = false; wo.flipX = false; wo.tint = null; wo.under = under ? UNDER_Z : 0; E.drawSprite(wk, v.rx, v.ry, 0, wo); }
        if (now - (v._wkT || 0) > 0.09) { v._wkT = now; this._wakeDrop(v.rx - Math.cos(v.ra) * def.L * 0.45, v.ry - Math.sin(v.ra) * def.L * 0.45, v.ra, now, def.W * 0.5, sp); }
      }
    }
    o.under = under ? UNDER_Z : 0;
    // (a tank: its turret over the hull is no reason to outline the hull; and nothing lower than VEH_XRAY_LOW over the
    // car's ground - a bush, a shrub, a fence, a low wall - outlines it: the owner, 11-13, of a car driven through a bush,
    // "leaving out the white transparency that happens because it doesn't look good". A building or a tree's trunk still does)
    o.xrayTop = def.turret ? Math.max(TURRET_TOP, VEH_XRAY_LOW) : VEH_XRAY_LOW;
    E.drawSprite(use, v.rx - Math.sin(v.ra) * lean, v.ry, Math.max(0, z0), o);
    o.air = false;
    o.under = 0; o.xrayTop = 0;
    this.n.drawn++;
    if (def.turret) this._turret(v, f, N, z0);   // (a tank: its turret at its own angle - H58)
    if ((f & VF.BURN) && def.kind !== 'boat' && !sinking) this._vehFlames(v, def, now, z0, !!(f & VF.WRECK));   // (on fire: real flames on it, not only the glow - the owner, 12-02)
    // riders on bikes and jet skis sit in the open; in an open boat at its seats (def.crew: the driver's, the one beside
    // it, then the back seats in turn - task #420), a rescue crew member kneeling at the side to pull someone in
    const Pd = this.Pd;
    // (and in an open car - the convertible, the 4x4 - whoever is in it sits in its seats, the driver's hands on the wheel:
    // def.open, [px forward, px right, px up] a seat; the owner's "NPC drivers shown in open vehicles" - players too)
    if ((def.kind === 'bike' || def.crew || def.open) && Pd && Pd.pedKey) {
      const seats = def.crew || def.open || api.SEAT_BIKE, myPed = this.S.myPedId, kick = def.cart ? this._cartKick(v, now, def) : -1;   // (a shopping cart: its driver behind it, kicking or up on the back rail - one in the basket)
      let nb = 0;
      for (const p of this.S.ents.values()) {
        if (p.kind !== K.PED || p.parent !== v.id || !p.d || (p.flags & PF.DEAD)) continue;
        const pass = (p.flags & PF.PASSENGER) !== 0, seat = !pass && def.seat !== undefined ? [def.seat, 0] : seats[p.back ? Math.min(seats.length - 1, 2 + nb++) : pass ? 1 : 0];   // (a bicycle: where its saddle is)
        const c = Math.cos(v.ra), s = Math.sin(v.ra), x = v.rx + c * seat[0] - s * seat[1], y = v.ry + s * seat[0] + c * seat[1];
        const pp = def.kind === 'boat' ? api.pedPose(p) : null, kneel = pp === 'kneel', angle = pp === 'fish';   // (angle: fishing over the side - you, or an angler's boat: server boats.js)
        const d8 = dir8(kneel || angle ? p.ra ?? v.ra : v.ra), pose = def.open ? 'drive' : def.cart ? (pass ? 'cartsit' : kick >= 0 ? 'cartkick' : 'cartride') : def.pedal ? 'pedal' : def.paddle && !pass ? 'paddle' : kneel ? 'kneel' : angle ? 'fish' : (!pass && def.ride) || 'ride', A2 = this._app(p.d.app || {}, p.d.ar);   // (def.ride: leaned back on a chopper, tucked on a sport bike)
        const fr = pose === 'drive' ? (pass ? 1 : 0) : pose === 'paddle' ? this._paddleFr(v, now) : pose === 'pedal' && (p.as || 0) > 20 ? Math.floor(p.phase || 0) % 4 : pose === 'cartkick' ? kick : pose === 'cartride' ? Math.floor(now * 2 + v.id) & 1 : pose === 'cartsit' && (v._csp || 0) > def.max * 0.55 && (now + v.id * 1.7) % 5 < 1.4 ? 1 : angle && api.fishFrame ? api.fishFrame(p) : 0, wpn = def.cart ? 0 : p.extra | 0;   // (in the basket at speed: now and then both arms up - CC02)
        const was = this.sprPrio;
        if (p.id === myPed) this.sprPrio = -3;
        const bo = bladeOpt(p, wpn);
        let rk = this._spr('peds', 'ped', Pd.pedKey(A2, pose, d8, fr, wpn, bo), [A2, pose, d8, fr, wpn, bo]);
        this.sprPrio = was;
        if (!rk) rk = p._v2r && E.hasSprite(p._v2r) ? p._v2r : null;
        if (!rk) continue;
        p._v2r = rk;
        o.xray = false; o.alpha = 1;   // (a rider sits in the open: no see-through outline through the bike)
        o.under = under ? UNDER_Z : 0;   // (a jet ski under a bridge: its rider too)
        E.drawSprite(rk, x, y, Math.max(0, z0) + (seat[2] || 0), o);
        o.under = 0;
      }
    }
  }

  // A horse (#325): its sprite in its coat, saddled or bare ('horse:s<coat>', 'horse:c<coat>' - art2/horse.js), standing
  // (now and then grazing) or at its gait by its speed (actors.js horseGait), and its rider astride ('saddle', drawn at
  // the horse's feet), rising and falling with the gait
  _horse(v, now, me, def) {
    const A = this.A, E = this.E, Pd = this.Pd;
    if (!A || !A.animalKey) return;
    const vr = v.d.vr | 0, kind = `horse:${vr & 8 ? 'c' : 's'}${vr & 7}`;
    const b = v.buf, sp = b && b.length > 1 ? Math.hypot(b[b.length - 1].x - b[b.length - 2].x, b[b.length - 1].y - b[b.length - 2].y) * 20 : 0;
    const was = v._hsp ?? sp, s2 = v._hsp = was + (sp - was) * 0.3;
    const g = A.horseGait ? A.horseGait(s2, v._hp) : null, pose = g ? g.pose : (Math.floor(now / 3.7) + v.id) % 4 ? 'idle' : 'graze';
    const n = (A.ANIMAL_FRAMES && A.ANIMAL_FRAMES[pose]) || 1, d8 = dir8(v.ra);
    // the legs' cycle by the ground it covers (a stride a cycle), so a canter and a gallop look it
    const dt = Math.min(0.1, Math.max(0, now - (v._hT ?? now))); v._hT = now;
    v._hph = ((v._hph || 0) + dt * (g ? Math.max(0.7, s2 * g.rate) : 0.6)) % 1;
    const fr = Math.floor(v._hph * n) % n;
    let sk = this._spr('actors', 'animal', A.animalKey(kind, pose, d8, fr), [kind, pose, d8, fr]);
    if (!sk) sk = v._v2k && E.hasSprite(v._v2k) ? v._v2k : null;
    if (pose !== v._hp || d8 !== v._hd) { v._hp = pose; v._hd = d8; for (let i = 0; i < n; i++) this._ask('actors', 'animal', A.animalKey(kind, pose, d8, i), [kind, pose, d8, i], me ? -2 : 0); }
    if (!sk) return;
    v._v2k = sk;
    const o = this.opts;
    o.alpha = 1; o.flash = 0; o.xray = false; o.flipX = false; o.shadow = true; o.tint = null; o.air = false; o.under = 0;   // (no outline through its rider)
    if (v.blinkUntil > now) o.alpha *= Math.floor(now * 10) % 2 ? 0.25 : 1;
    const z0 = Math.max(0, this._z0(v, false));
    E.drawSprite(sk, v.rx, v.ry, z0, o);
    this.n.drawn++;
    if (!Pd || !Pd.pedKey) return;
    // the riders: astride, the passenger behind; up and down with the gallop's stride
    const bk = { stride: 0.4, trot: 1.1, canter: 1.3, gallop: 1.5 }[pose] || 0, bob = bk * 0.5 * (1 - Math.cos(v._hph * Math.PI * (pose === 'trot' || pose === 'stride' ? 4 : 2))), myPed = this.S.myPedId;
    for (const p of this.S.ents.values()) {
      if (p.kind !== K.PED || p.parent !== v.id || !p.d || (p.flags & PF.DEAD)) continue;
      const pass = (p.flags & PF.PASSENGER) !== 0, f = pass ? -14 : def.seat ?? 2;
      const x = v.rx + Math.cos(v.ra) * f, y = v.ry + Math.sin(v.ra) * f, A2 = this._app(p.d.app || {}, p.d.ar), wpn = p.extra | 0, bo = bladeOpt(p, wpn);
      const was2 = this.sprPrio;
      if (p.id === myPed) this.sprPrio = -3;
      let rk = this._spr('peds', 'ped', Pd.pedKey(A2, 'saddle', d8, 0, wpn, bo), [A2, 'saddle', d8, 0, wpn, bo]);
      this.sprPrio = was2;
      if (!rk) rk = p._v2r && E.hasSprite(p._v2r) ? p._v2r : null;
      if (!rk) continue;
      p._v2r = rk;
      o.xray = false; o.alpha = 1;
      E.drawSprite(rk, x, y, z0 + bob, o);
    }
  }

  // A shopping cart's driver kicking (the frame, 0-7) or riding the back rail (-1): kicking while it gathers speed, a kick
  // seen through once begun, riding once it's up to speed or coasting (from how fast it's going, the last few steps)
  _cartKick(v, now, def) {
    const b = v.buf, sp = b && b.length > 1 ? Math.hypot(b[b.length - 1].x - b[b.length - 2].x, b[b.length - 1].y - b[b.length - 2].y) * 20 : 0;
    const was = v._csp ?? sp;
    v._csp = was + (sp - was) * 0.25;
    const going = sp > 8 && (sp > was + 0.6 || sp < def.max * 0.35) && sp < def.max * 0.92;
    if (going && v._ck === undefined) v._ck = now;
    if (v._ck === undefined) return -1;
    const k = (now - v._ck) / 0.7;
    if (k >= 1) { if (!going) { v._ck = undefined; return -1; } v._ck = now; return 0; }
    return Math.min(7, Math.floor(k * 8));
  }
  // An aircraft (H66): its block model (art2/aircraft.js - loaded the first time one is near, out of the renderer's code)
  // up the screen by its height, the rotor turning; until it's made the overlay draws it (render/aircraft.js: v._v2at)
  _air(v, now, me) {
    if (!this.AM) { if (!this.amP) this.amP = import('../aircraft.js').then((m) => { this.AM = m; }, (e) => console.warn('[art2] aircraft', e)); return; }
    if (this.AM.drawAir(this, v, now, me)) v._v2at = performance.now();
  }
  // A vehicle cut in two by a plasma blade (task #402; the cut's place on the wire): its halves, each its own sprite (the
  // model cut there, the face molten - cooled once it's burnt out), sliding apart along it from when it was cut (the
  // 'vcut' event: e.cutAt) - one that was cut before it came into view is already apart.
  _vehCut(v, now, me, st, hi, N) {
    const A = this.A, E = this.E, o = this.opts, t0 = v.cutAt ?? (v._cut0 ??= now - 9);
    const k = Math.min(1, Math.max(0, (now - t0) / 0.7)), sep = 14 * (1 - (1 - k) * (1 - k)), c = Math.cos(v.ra), s = Math.sin(v.ra);
    const z0 = this._z0(v, false);
    o.alpha = 1; o.flash = 0; o.xray = !!me; o.flipX = false; o.shadow = true; o.tint = v.tint || null; o.under = 0;
    for (const h of ['a', 'b']) {
      const sh = { ...st, half: h };
      let use = this._spr('actors', 'vehicle', A.vehicleKey(v.d, sh, hi, N), [v.d, sh, hi, N]);
      if (!use) use = this._near((q) => A.vehicleKey(v.d, sh, q, N), hi, N);
      if (!use) continue;
      const d = h === 'a' ? -sep : sep;
      E.drawSprite(use, v.rx + c * d, v.ry + s * d, Math.max(0, z0), o);
      this.n.drawn++;
    }
  }

  // a car's sprite asked for, sooner than what is only on screen (_entities: before everyone's)
  _trainAsk(c, myTrain) {
    const A = this.A;
    if (!TRAIN_CARS[c.d.c] || !A || !A.trainKey) return;
    const N = trainSteps(this.tier.N), mode = `${c.d.tr === myTrain ? 'in' : 'roof'}${c.flags & 8 ? '-lit' : ''}${c.flags & 16 ? '-empty' : ''}`, hi = quant(c.ra, N);
    this._ask('actors', 'train', A.trainKey(c.d.c, mode, hi, N), [c.d.c, mode, hi, N], -2);
  }
  _train(c, now, myTrain, sp) {
    const def = TRAIN_CARS[c.d.c], A = this.A;
    if (!def || !A || !A.trainKey) return;
    const inside = c.d.tr === myTrain, N = trainSteps(this.tier.N);
    const mode = `${inside ? 'in' : 'roof'}${c.flags & 8 ? '-lit' : ''}${c.flags & 16 ? '-empty' : ''}`;
    const hi = quant(c.ra, N);
    let sk = this._spr('actors', 'train', A.trainKey(c.d.c, mode, hi, N), [c.d.c, mode, hi, N]);
    if (!sk && c._v2k && this.E.hasSprite(c._v2k)) sk = c._v2k;
    if (!sk) sk = this._near((h) => A.trainKey(c.d.c, mode, h, N), hi, N);
    if (c._hi !== hi || c._hm !== mode) {
      c._hi = hi; c._hm = mode;
      for (let d = -1; d <= 1; d += 2) { const h = (hi + d + N) % N; this._ask('actors', 'train', A.trainKey(c.d.c, mode, h, N), [c.d.c, mode, h, N], 1); }
    }
    if (!sk) return;
    c._v2k = sk;
    const o = this.opts; o.alpha = 1; o.flash = 0; o.xray = false; o.shadow = true; o.tint = null; o.flipX = false;
    const T = this.S.tunMod; o.cut = T && sp ? T.mouthCut(this.map, sp.x, sp.y, c.rx, c.ry, c.ra || 0) : null;   // (cut at a tunnel's mouth)
    this.E.drawSprite(sk, c.rx, c.ry, (c.rz || 0) * EL_Z, o); this.n.drawn++; o.cut = null;   // (up on the El: World v3's main line over Trestle Street)
  }

  // ---- the rides (shared/rides.js) -------------------------------------------------------------------------------
  // The Ferris wheel's gondolas on the world's loop clock, the balloon flights under way (S.rides; fading in and out on
  // the field, burners lit: _lights), and Splash Canyon's sliders (_slider).
  _rides(F, now) {
    const A = this.A, S = this.S, E = this.E, lit = this.balLit || (this.balLit = []);
    lit.length = 0;
    if (!A || !A.rideKey) return;
    const o = this.opts;
    o.flipX = false; o.tint = null; o.xray = false; o.shadow = true; o.alpha = 1;
    const wheel = ferrisSite(this.map);
    if (wheel && wheel.x > this.vx0 - 240 && wheel.x < this.vx1 + 240 && wheel.y > this.vy0 - 60 && wheel.y < this.vy1 + 400) {
      const t = S.loopTime || 0, mine = S.me && S.me.ride && S.me.ride.k === 'ferris' ? S.me.ride.cab : -1, c = this._cab || (this._cab = {});
      for (let k = 0; k < FERRIS.n; k++) {
        const col = k % FERRIS.cols, key = this._spr('actors', 'ride', A.rideKey('cab', col), ['cab', col]);
        if (!key) continue;
        ferrisCab(wheel, k, t, c);
        o.flash = k === mine ? 0.16 + 0.1 * Math.sin(now * 4) : 0; o.air = false;
        E.drawSprite(key, c.x, c.y, c.z, o); this.n.drawn++;
      }
    }
    if (S.rides && S.rides.size) {
      const routes = balloonRoutes(this.map), at = this._bal || (this._bal = {}), clock = performance.now() / 1000;
      for (const R of S.rides.values()) {
        if (R.k === 'slide') { this._slider(R, clock - R.at, now); continue; }
        const route = R.k === 'balloon' ? routes[R.r] : null;
        if (!route) continue;
        const t = clock - R.at;
        if (t < 0 || t > R.d + 2.5) continue;
        balloonAt(route, Math.min(t, R.d), R.d, at);
        if (at.x < this.vx0 - 200 || at.x > this.vx1 + 200 || at.y - at.z < this.vy0 - 560 || at.y - at.z > this.vy1 + 220) continue;
        const key = this._spr('actors', 'ride', A.rideKey('balloon', R.pal), ['balloon', R.pal]);
        if (!key) continue;
        o.alpha = Math.max(0, Math.min(1, t / 2.5, (R.d + 2.5 - t) / 2.5)); o.flash = 0; o.air = at.z > 24;
        if (o.alpha <= 0) continue;
        E.drawSprite(key, at.x, at.y, at.z, o); this.n.drawn++;
        lit.push(at.x, at.y, at.z, o.alpha);
      }
    }
    o.alpha = 1; o.flash = 0; o.air = false;
  }
  // Someone on a water slide t seconds after boarding (their entity is hidden while they ride: they're drawn from
  // the ride, in the looks it brought): walking up the tower's stair and along its top deck, then lying back in
  // the flume, feet first, on the way down - out of sight inside the tube (you see yourself through it).
  _slider(R, t, now) {
    const site = slideSite(this.map), Pd = this.Pd, S = this.S;
    if (!site || !Pd || !Pd.pedKey || t < 0 || t >= R.d) return;
    const at = slideRider(site, R.sl, t, this._sld || (this._sld = {})), mine = R.ped === S.myPedId;
    if (at.x < this.vx0 - 80 || at.x > this.vx1 + 80 || at.y - at.z < this.vy0 - 80 || at.y - at.z > this.vy1 + 80) return;
    const sl = site.slides[R.sl], tube = at.phase === 1 && sl.kind === 'tube' && at.at > 0.01 && at.at < 0.99;
    if (tube && !mine) return;
    const A2 = this._app(R.app || {}, R.ar), d8 = dir8(at.a), climbing = at.phase === 0;
    const ppose = climbing ? 'walk0' : 'downB', pf = climbing ? Pd.pedFrame('walk0', Math.floor(at.dist / 4.6)) : 0;
    this.sprPrio = mine ? -3 : -1;
    const sk = this._spr('peds', 'ped', Pd.pedKey(A2, ppose, d8, pf, 0), [A2, ppose, d8, pf, 0]);
    if (climbing && (R._cd !== d8 || R._ca !== A2)) { R._cd = d8; R._ca = A2; this._cycle(A2, ppose, d8, 0, mine ? -2 : 0); }
    this.sprPrio = -1;
    if (!sk) return;
    const o = this.opts;
    o.alpha = 1; o.flash = 0; o.xray = mine; o.flipX = false; o.shadow = true; o.tint = null; o.air = false;
    this.E.drawSprite(sk, at.x, at.y, at.z + (climbing ? 1 : tube ? 3 : 2), o); this.n.drawn++;
    o.xray = false;
  }

  // ---- foraging (shared/foraging.js) ---------------------------------------------------------------------------
  // The mushrooms on the redwood floor and the tidepools' golden stars, where they grow, while they're there (the
  // server says which spots are picked bare: S.forageGone). The glowing ones light up the dark round them (_lights).
  _forage(F) {
    const list = this.map.forage, A = this.A, lit = this.fgLit || (this.fgLit = []);
    lit.length = 0;
    if (!list || !list.length || !A || !A.forageKey) return;
    let g = this._fgrid;
    if (!g || this._fgList !== list || this._fgN !== list.length) { this._fgList = list; this._fgN = list.length; g = this._fgrid = new Map(); list.forEach((f, i) => { const k = Math.floor(f.y / 512) * 4096 + Math.floor(f.x / 512); let a = g.get(k); if (!a) g.set(k, (a = [])); a.push(i); }); }
    const gone = this.S.forageGone, o = this.opts;
    o.alpha = 1; o.flash = 0; o.xray = false; o.shadow = true; o.tint = null; o.flipX = false; o.air = false;
    for (let cy = Math.floor((this.vy0 - 40) / 512); cy <= Math.floor((this.vy1 + 60) / 512); cy++) for (let cx = Math.floor((this.vx0 - 40) / 512); cx <= Math.floor((this.vx1 + 40) / 512); cx++) {
      for (const i of g.get(cy * 4096 + cx) || []) {
        const f = list[i], K = f && FORAGE_KINDS[f.k];
        if (!K || (gone && gone.has(i)) || f.x < this.vx0 - 30 || f.x > this.vx1 + 30 || f.y < this.vy0 - 10 || f.y > this.vy1 + 40) continue;
        const v = i & 3, key = this._spr('actors', 'forage', A.forageKey(K.art, v), [K.art, v]);
        if (K.glow) lit.push(f.x, f.y, K.glow);
        if (!key) continue;
        this.E.drawSprite(key, f.x, f.y, this._gz(f.x, f.y), o); this.n.drawn++;
      }
    }
    void F;
  }

  _small(kind, key, args, e, x, y, z0, shadow = true) {
    let sk = this._spr('actors', kind, key, args);
    if (!sk) sk = e._v2k && this.E.hasSprite(e._v2k) ? e._v2k : null;
    if (!sk) return;
    e._v2k = sk;
    const o = this.opts; o.alpha = 1; o.flash = 0; o.xray = false; o.shadow = shadow; o.tint = null; o.flipX = false;
    this.E.drawSprite(sk, x, y, z0, o); this.n.drawn++;
  }

  // A small thing lying on a table or set in a machine's face (a pool table's balls, the casino's cards, chips, wheels
  // and reels: client/poolview.js, casinoview.js make the sprites and say where): in the scene at its own height, so a
  // head nearer the camera covers it and the room's light falls on it - the owner, 11-17: they "float over the scene
  // instead of sitting on the table". tint [r, g, b] 0..1; alpha < 1 a dithered fade.
  tableSpr(key, make, x, y, z, tint = null, alpha = 1) {
    const k = this._conv(key, make, true);
    if (!k) return false;
    const o = this.opts; o.alpha = alpha; o.flash = 0; o.xray = false; o.shadow = false; o.tint = tint; o.flipX = false; o.air = false;
    this.E.drawSprite(k, x, y, z, o); this.n.drawn++;
    o.alpha = 1; o.tint = null; o.shadow = true;
    return true;
  }

  // ---- the moving things on screen -------------------------------------------------------------------------
  _entities(F) {
    const S = this.S, now = F.now, A = this.A && this.A.crateKey ? this.A : null;
    this.opts = this.opts || { alpha: 1, flipX: false, flash: 0, xray: false, shadow: true, tint: null };
    this.boomL ||= []; this.nBoomL = 0;   // (the Boom Tester's hands, lit in _lights)
    const meVeh = S.pred && S.pred.kind === 'veh' ? S.ctrlId : -1;
    // (a train's cars asked for first, ahead of everyone on screen: they were asked for last, and at a busy stop on a
    // page still making people's sprites those took every free job frame after frame - a new character's train came out
    // of its tunnel late and a car at a time, or was never drawn at all. The owner, 12-11: "kind of appears in chunks")
    for (const c of F.cars) this._trainAsk(c, F.myTrain);
    this.sprPrio = -1;
    if (A) {
      for (const c of F.crates) {
        const st = c.flags & 3;
        let lift = st === 0 ? c.hp * 64 : st === 1 ? 26 : 0;
        if (st === 2) { const par = S.ents.get(c.parent), pd = par && par.d ? VEHICLE_BY_INDEX[par.d.m] : null; if (pd) lift = this.api.vehLift(pd) / 0.6 + 4 + c.hp * 64; }
        const tier = c.d.t, label = c.d.l || '', hi = quant(c.ra || 0, 16);
        const par = st === 2 ? S.ents.get(c.parent) : null;
        this._small('crate', A.crateKey(tier, label, hi, 16), [tier, label, hi, 16], c, c.rx, c.ry, this._z0(par || c, false) + lift * 0.6);
      }
      for (const b of F.bags) {
        if ((b.flags & 1) && Math.floor(now * 5) % 2) continue;   // about to vanish: it blinks
        const hi = quant(b.ra || 0, 16); this._small('bag', A.bagKey(b.d.t, hi, 16), [b.d.t, hi, 16], b, b.rx, b.ry, this._z0(b, false));
      }
      for (const b of F.balls) { const t = b.d.t | 0, spin = quant(b.ra || 0, 4), up = (b.extra || 0) * 2; if (up > 4) this._airShadow(b.rx, b.ry, up, 8); this._small('ball', A.ballKey(t, spin), [t, spin], b, b.rx, b.ry, up + this._z0(b, false), up <= 4); }   // (up in the air: a round shadow below it, not the shadow march's column)
      for (const pr of F.projs) {
        const N = 32, hi = quant(pr.ra, N), w = pr.d.w | 0;
        if (!this.projWarm.has(w)) { this.projWarm.add(w); for (let h = 0; h < N; h++) this.warmQ.unshift(['actors', 'proj', A.projKey(w, h, N), [w, h, N], -1]); }
        this._small('proj', A.projKey(w, hi, N), [w, hi, N], pr, pr.rx, pr.ry, 14 + ((pr.rz || 0) > 0.01 ? DECK_Z * pr.rz : 0) + (pr.extra | 0) * 2.64);   // (a gunship's missile at its height: altitude steps of 4 px, drawn 0.66 up as the aircraft are - render/aircraft.js V2_LIFT)
      }
      // your arrows lying where they came down (me.arrows: walk over one to pick it up), on the ground
      const ma = S.me && S.me.arrows;
      if (ma) {
        this._arrowE ||= [];
        ma.forEach(([x, y, a], i) => { const N = 32, hi = quant(a, N), e = this._arrowE[i] || (this._arrowE[i] = {}); this._small('proj', A.projKey(24, hi, N), [24, hi, N], e, x, y, -12); });
      }
    }
    for (const v of F.vehs) { this.sprPrio = v.id === meVeh ? -3 : -1; this._veh(v, now, v.id === meVeh); }
    for (const p of F.peds) { if (hidInRoom(S.map, p, F, S.myPedId)) { if (WINDOW_PEOPLE) this._atWindow(p, now, F); continue; } this.sprPrio = p.id === S.myPedId ? -3 : -1; this._ped(p, now, p.id === S.myPedId, F); }
    for (const p of F.riders) { this.sprPrio = p.id === S.myPedId ? -3 : -1; const car = S.ents.get(p.parent); this._ped(p, now, p.id === S.myPedId, F, 8 + (car ? (car.rz || 0) * EL_Z + (car._jz || 0) : 0), car && car.kind === K.TRAIN ? car : null); }   // (up on the El: its car's height; over a jump: its bike's)
    this.sprPrio = -1;
    for (const c of F.cars) this._train(c, now, F.myTrain, F.sp);
    if (!F.sub) { this._rides(F, now); this._forage(F); }   // (under the city: none of the surface's rides or finds)
    if (!F.sub && (S.poolView || S.casView)) try { if (S.poolView && S.poolView.scene) S.poolView.scene(this, F); if (S.casView && S.casView.scene) S.casView.scene(this, F); } catch (e) { if (!this._tblErr) { this._tblErr = 1; console.warn('[art2] table games', e); } }   // (the games on the tables: tableSpr)
    // the birds (simulated in main.js): the providers' pigeons and gulls, flapping when they fly
    if (A && A.critterKey && A.critterInfo && !F.sub) for (const b of this.api.birds) {   // (not down in the tunnel: they don't fly there)
      const kind = b.gull ? 'seagull' : 'pigeon', info = this.critInfo[kind] || (this.critInfo[kind] = A.critterInfo(kind) || { frames: 1, fps: 10 });
      const nf = info.frames || 1, fps = info.fps || 10, air = info.air || [0, nf - 1], G = info.ground || [0];
      // (on the ground - 12-03: a step as it walks, a peck now and then, a flap of its wings now and again)
      const ph = b.peck || 0, flap = !b.fly && ph > 3 && ph % 13 < 0.5;
      const fr = b.fly ? (b.fly < 0.12 && info.takeoff !== undefined ? info.takeoff : air[0] + Math.floor(b.fly * fps) % (air[1] - air[0] + 1))
        : flap ? air[0] + Math.floor(ph * 12) % (air[1] - air[0] + 1)
        : b.wk && G[2] !== undefined ? G[Math.floor(ph * 6) % 2 ? 2 : 0]
        : G[1] !== undefined && ph % 3.3 > 2.5 ? G[1] : G[0];
      const left = Math.cos(b.a) < 0;
      let k = this._spr('actors', 'critter', A.critterKey(kind, fr, left), [kind, fr, left]);
      if (!k) k = b._v2k && this.E.hasSprite(b._v2k) ? b._v2k : null;
      if (!k) continue;
      b._v2k = k;
      // flying: well up in the air (its shadow, when the sun reaches that far, falls well away from it) and no
      // mirror image in wet streets or water
      const o = this.opts, z = b.fly ? b.z ?? Math.min(140, 10 + b.fly * 55) : 0; o.alpha = 1; o.xray = false; o.flash = 0; o.shadow = z < 8; o.tint = null; o.flipX = false; o.air = !!b.fly; o.sky = !!b.fly;
      if (z >= 8) this._flyShadow(b.x, b.y, z, b.a, b.gull ? 22 : 14, Math.max(0, fr - air[0]) / (air[1] - air[0] + 1));   // (up in the air: its shape on the ground below)
      this.E.drawSprite(k, b.x, b.y, z, o);   // (b.z: gliding in to land, climbing away - client/birds.js)
    }
    this.opts.air = false; this.opts.sky = false; this.opts.shadow = true;
    // muzzle flashes (S.flashes, lit in _lights): the providers' flash sprite along the shot
    if (A && A.muzzleKey) for (const f of S.flashes) {
      if (f.kind === 'boom' || f.a === undefined) continue;
      const hi = quant(f.a, 16), frm = f.t > 0.045 ? 0 : f.t > 0.02 ? 1 : 2;
      const k = this._spr('actors', 'muzzle', A.muzzleKey(1, hi, 16, frm), [1, hi, 16, frm]);
      if (k) { const o = this.opts; o.alpha = 1; o.flash = 0; o.xray = false; o.shadow = false; o.tint = null; o.flipX = false; this.E.drawSprite(k, f.x, f.y, f.z ?? 18, o); }   // (f.z: the barrel's height - main.js MUZZLE)
    }
  }

  // Something small up in the air (blobShadow): a round shadow s px across on the ground, away from the sun by its
  // height, fainter higher up, at night and in the rain - as a bird's (_flyShadow)
  _airShadow(x, y, z, s) {
    const sky = this.F && this.F.sky;
    if (!sky || !sky.sunDir || this.F.sub) return;
    const al = 0.5 * (1 - sky.night) * (1 - 0.7 * Math.min(1, this.F.rain || 0)) * Math.max(0.3, 1 - z / 240);
    if (al < 0.04) return;
    const key = this._conv(`ash|${s}`, () => blobShadow(s), true);
    if (!key) return;
    const u = sky.sunDir, l = Math.hypot(u.x, u.y) || 1, d = z * Math.max(0.3, Math.min(2.5, sky.shadowLen)) / 0.62;
    this.E.drawDecal(key, x + u.x / l * d, y + u.y / l * d, 0, al, 0);
  }

  // A flying bird's shadow (10-23: no column): its shape from above (span; k the wingbeat, -1 tucked) on the ground,
  // away from the sun by its height, fainter higher up, at night and in the rain
  _flyShadow(x, y, z, a, span, k, gz = 0) {
    const sky = this.F && this.F.sky;
    if (!sky || !sky.sunDir || this.F.sub) return;
    const al = 0.6 * (1 - sky.night) * (1 - 0.7 * Math.min(1, this.F.rain || 0)) * Math.max(0.3, 1 - z / 320);
    if (al < 0.04) return;
    const w = k < 0 ? 2 : k === 0 ? 0 : Math.round(Math.abs(Math.sin(k * Math.PI)) * 2), s = Math.max(8, Math.round(span / 4) * 4);
    const key = this._conv(`bsh|${s}|${w}`, () => birdShadow(s, w), true);
    if (!key) return;
    const u = sky.sunDir, l = Math.hypot(u.x, u.y) || 1, d = z * Math.max(0.3, Math.min(2.5, sky.shadowLen)) / 0.62;
    this.E.drawDecal(key, x + u.x / l * d, y + u.y / l * d, a, al, gz);
  }

  // ---- getting sprites ready before they are needed ---------------------------------------------------------------
  // Everything the server has sent that isn't on screen yet (within a ring round the view, longer the way you go) has
  // its sprite asked for now - every few frames each, a few asks a frame - so it's there when it comes into view; then
  // the queue asked for ahead (warmQ: the little sprites everyone sees, rockets once fired) while there is room.
  _prefetch(F) {
    const pool = this.pool;
    if (!pool || pool.dead || !pool.ready) return;
    if (!this.warmed && this.prov.actors && this.A) this._warm();
    const q = this.warmQ;
    for (let n = this.warming ? 24 : 4; q.length && n > 0;) {
      const it = q[0], key = it[2];
      if (this.E.hasSprite(key) || this.upQ.has(key) || this.badKeys.has(key) || pool.has('s' + key)) { q.shift(); continue; }
      if (!this._ask(it[0], it[1], key, it[3], it[4])) break; // (no room for more jobs yet)
      q.shift(); n--;
    }
    const S = this.S, now = F.now, A = this.A, Pd = this.Pd, fn = this.frameNo || 0;
    const v = this.camV && this.camV.out, lx = v ? Math.max(-1600, Math.min(1600, v.x * 1.5)) : 0, ly = v ? Math.max(-1600, Math.min(1600, v.y * 1.5)) : 0;
    const R = this.lite ? LITE_RING : 520;
    const x0 = this.vx0 - R + (lx < 0 ? lx : 0), x1 = this.vx1 + R + (lx > 0 ? lx : 0), y0 = this.vy0 - R + (ly < 0 ? ly : 0), y1 = this.vy1 + R + (ly > 0 ? ly : 0);
    const ox0 = this.vx0 - 60, ox1 = this.vx1 + 60, oy0 = this.vy0 - 100, oy1 = this.vy1 + 100;
    let budget = this.warming ? 32 : (lx || ly) ? 12 : 8;
    for (const e of S.ents.values()) {
      if (budget <= 0) break;
      if (!e.d || (!this.warming && (e.id + fn) % 6) || e.rx === undefined || e.rx < x0 || e.rx > x1 || e.ry < y0 || e.ry > y1) continue;
      if (e.rx > ox0 && e.rx < ox1 && e.ry > oy0 && e.ry < oy1) continue; // (on screen: drawn, so already asked)
      const prio = 2 + Math.hypot(e.rx - this.camX, e.ry - this.camY) / 1000;
      if (e.kind === K.PED && Pd && Pd.pedKey) {
        if ((e.flags & PF.INVEH) || e.blink === 3) continue;
        if (e.d.ar && e.d.ar.startsWith('pet:')) {
          if (!A || !A.animalKey) continue;
          const kind = petKind(e), d8 = dir8(e.ra), pose = (e.as || 0) > 12 ? 'walk' : 'idle';
          if (this._ask('actors', 'animal', A.animalKey(kind, pose, d8, 0), [kind, pose, d8, 0], prio)) budget--;
          continue;
        }
        const L = this.api.pedLook(e, now), pose = L.pose;
        if (!L.upright && !L.swimming) continue;
        let ppose = L.swimming ? 'swim' : pose === 'move' ? 'walk' + L.lvl : pose, d8 = dir8(e.ra), A2 = this._app(e.d.app || {}, e.d.ar);
        if (e.d.pp && A2 && Pd.withProp) A2 = this._propped(A2, e.d.pp);   // (a street personality: their prop and walk, as _ped draws them)
        if ((e.d.gt || e.d.sb) && Pd.personaPose) ppose = Pd.personaPose(e.d, ppose);
        const wpn = L.board ? 0 : (e.extra | 0) || (e.d.fl ? 'flashlight' : 0), pf = ppose === 'sitx' && Pd.sitFrame ? Pd.sitFrame(e.d, e.id, now) : ppose === 'sit' && e.d && e.d.gt === 'sit' && Pd.actSitFrame ? Pd.actSitFrame(e.d, e.id, now) : ppose === 'idle' && Pd.idleFrame ? Pd.idleFrame(e.id, now) : Pd.pedFrame(ppose, L.fr);
        const bo = bladeOpt(e, wpn), dk = this.lite && !wpn && L.upright ? MIRROR[d8] : d8, pk = this.lite ? this._lf(ppose, pf) : pf;   // (a phone's crowd: as _ped draws them)
        if (this._ask('peds', 'ped', Pd.pedKey(A2, ppose, dk, pk, wpn, bo), [A2, ppose, dk, pk, wpn, bo], prio)) budget--;
      } else if (e.kind === K.VEH && A && A.vehicleKey && A.vehState && !(e.d && (VEHICLE_BY_INDEX[e.d.m] || {}).horse)) {   // (a horse: its animal sprites, asked for as it's drawn - _horse)
        const N = this.tier.N, hi = quant(e.ra || 0, N), st = A.vehState(e.flags, 1, e.hp, e.parent);
        if (this.lite) st.brake = st.rev = false;
        if (this._ask('actors', 'vehicle', A.vehicleKey(e.d, st, hi, N), [e.d, st, hi, N], prio)) budget--;
      } else if (e.kind === K.TRAIN && A && A.trainKey && TRAIN_CARS[e.d.c]) {
        const N = trainSteps(this.tier.N), hi = quant(e.ra || 0, N), mode = `roof${e.flags & 8 ? '-lit' : ''}${e.flags & 16 ? '-empty' : ''}`;
        if (this._ask('actors', 'train', A.trainKey(e.d.c, mode, hi, N), [e.d.c, mode, hi, N], prio)) budget--;
      } else if (e.kind === K.CRATE && A && A.crateKey) {
        const hi = quant(e.ra || 0, 16), label = e.d.l || '';
        if (this._ask('actors', 'crate', A.crateKey(e.d.t, label, hi, 16), [e.d.t, label, hi, 16], prio)) budget--;
      } else if (e.kind === K.BAG && A && A.bagKey) {
        const hi = quant(e.ra || 0, 16);
        if (this._ask('actors', 'bag', A.bagKey(e.d.t, hi, 16), [e.d.t, hi, 16], prio)) budget--;
      }
    }
  }
  // once the workers are up: the sprites of the little things everyone sees, asked for a few a frame - the
  // pooled particles and decals (their art2 sets), muzzle flashes, pigeons and gulls, balls
  _warm() {
    this.warmed = true;
    const A = this.A, q = this.warmQ, P = 6;
    if (A.fxKey && A.fxInfo && A.FX_FOR_V1) {
      const names = new Set(['pSmokeDark', 'pSteam', 'pLeaf', 'pLeafAutumn', 'pPaper', 'dOil']);
      for (const t of Object.values(A.FX_FOR_V1.particle || {})) names.add(t.name);
      for (const t of Object.values(A.FX_FOR_V1.decal || {})) names.add(t.name);
      for (const n of names) { const inf = A.fxInfo(n); if (inf) for (let f = 0; f < inf.frames; f++) q.push(['actors', 'fx', A.fxKey(n, f), [n, f], P]); }
    }
    if (A.muzzleKey) for (let f = 0; f < 3; f++) for (let hi = 0; hi < 16; hi++) q.push(['actors', 'muzzle', A.muzzleKey(1, hi, 16, f), [1, hi, 16, f], P + 1]);
    if (A.critterKey && A.critterInfo) for (const kind of ['pigeon', 'seagull']) { const inf = A.critterInfo(kind); if (inf) for (let f = 0; f < inf.frames; f++) for (const l of [false, true]) q.push(['actors', 'critter', A.critterKey(kind, f, l), [kind, f, l], P]); }
    if (A.ballKey) for (const t of [0, 1, 2, 3, 4]) for (let s = 0; s < 4; s++) q.push(['actors', 'ball', A.ballKey(t, s), [t, s], P + 1]);
  }
  _fx(name) { let i = this.fxInf[name]; if (i === undefined) i = this.fxInf[name] = (this.A && this.A.fxInfo ? this.A.fxInfo(name) : null) || null; return i; }
  _z0(e, water) {
    if ((e.rz || 0) > 0.01) return DECK_Z * e.rz;
    if (water) return 0;
    return this._gz(e.rx, e.ry);
  }
  _gz(x, y) { const z = groundZ(this.ghOf, x, y); return z > 4 ? z : 0; } // (kerbs and sidewalks: the engine lets feet through 4 px of ground)

  // ---- the live parts of the static world ----------------------------------------------------------------------
  // Lit signal lenses (the junction's phase on the statics' heads; heads whose lenses face away only light up
  // the street), level crossing barrier arms on their posts (raised, lowering while a train comes, the red
  // lamps flashing), sliding gates rolled aside as far as they are open, and police spike strips (decals).
  _furniture(F) {
    const S = this.S, M = this.map, E = this.E, o = this.opts, now = F.now;
    const x0 = this.vx0 - 120, x1 = this.vx1 + 120, y0 = this.vy0 - 40, y1 = this.vy1 + 160;
    o.alpha = 1; o.flash = 0; o.xray = false; o.flipX = false; o.tint = null; o.shadow = false;
    const heads = this.liveHeads; heads.length = 0; this.nfL = 0;
    const DL = this.doorL || (this.doorL = []); DL.length = 0;
    this._flagStep(F);
    for (const [k, st] of this.chunkState) {
      const lv = st.live;
      if (!lv) continue;
      const cx = k % 1000, cy = Math.floor(k / 1000);
      if ((cx + 1) * CHUNK < x0 || cx * CHUNK > x1 || (cy + 1) * CHUNK < y0 || cy * CHUNK > y1) continue;
      for (const h of lv.heads) {
        if (h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1) continue;
        const pr = h.pi >= 0 ? M.props[h.pi] : null, p2 = h.pi2 >= 0 ? M.props[h.pi2] : null, n = M.nodes[h.node];   // (pi2: a span wire's other pole)
        if ((pr && pr.broken) || (p2 && p2.broken) || !n) continue;
        const s = signalFor(n, h.edge, S.loopTime), i = s === 'R' ? 0 : s === 'Y' ? 1 : 2;
        heads.push(h, i);
        if (h.ny < 0.25) continue;
        const c = h.L[i], key = this._genLamp(i);
        o.shadow = false;
        if (key) E.drawSprite(key, c[0], c[1], c[2] - 2, o);
      }
      if (lv.flags) for (const fl of lv.flags) if (fl[1] > x0 && fl[1] < x1 && fl[2] > y0 && fl[2] < y1) this._flag(fl);
      if (lv.fnt) for (const fn of lv.fnt) if (fn[0] > x0 && fn[0] < x1 && fn[1] > y0 && fn[1] < y1) this._fountain(fn);
      if (lv.doors) for (const dr of lv.doors) if (dr[0] > x0 - 60 && dr[0] < x1 && dr[1] > y0 && dr[1] < y1 + 60) DL.push(dr);
    }
    if (DL.length) this._doors(F, DL);
    o.shadow = false;
    // level crossings (v1's arm pivots, beside the statics' crossbuck posts)
    const xs = M.railXings || (M.rail && M.rail.crossings) || [];   // (World v3: every loop's crossings, once each)
    for (let i = 0; i < xs.length; i++) {
      const c = xs[i];
      if (c.x < x0 - 320 || c.x > x1 + 320 || c.y < y0 - 320 || c.y > y1 + 320) continue;
      const st = (S.xing && S.xing[i]) || XING0, anim = Math.max(0, Math.min(1, (S.xingAnim && S.xingAnim[i]) || 0)), down = !!st.d;
      const flash = Math.floor(now * 3) % 2;
      for (let side = 0; side < 2; side++) {
        const sg = side ? -1 : 1;
        // (the gate across the road, one each side of the tracks - World v3: outside both tracks - mapcore.js crossingGate)
        const g = crossingGate(c, sg), px = g.px, py = g.py, gz = this._gz(px, py);
        o.shadow = true;
        const post = this._genXPost();
        if (post) E.drawSprite(post, px, py, gz, o);
        if (!(st.b && st.b[side])) { // (an arm knocked off is gone)
          const arm = this._genXArm(quant(Math.atan2(g.dy, g.dx), 16), Math.round(anim * 6), Math.max(8, Math.round(g.len / 4) * 4));
          if (arm) E.drawSprite(arm, px, py, gz + XARM_Z, o);
        }
        if (down && (side ? !flash : flash)) { // the flashers, side to side
          o.shadow = false;
          const lk = this._genLamp(0);
          if (lk) E.drawSprite(lk, px, py + 2, gz + XPOST_H - 6, o);
          this._fLight(px, py + 4, gz + XPOST_H - 4, 90, SIG_RGB01[0], 1.6);
        }
      }
    }
    // sliding gates: the panel's visible part, from its leading edge to the far post
    const gates = M.gates || [];
    o.shadow = true;
    for (let i = 0; i < gates.length; i++) {
      const gt = gates[i];
      if (gt.club || gt.x < x0 - 200 || gt.x > x1 + 200 || gt.y < y0 - 200 || gt.y > y1 + 200) continue;
      const k = Math.max(0, Math.min(1, (S.gateAnim && S.gateAnim[i]) ?? (S.gateOpen && S.gateOpen[i] ? 1 : 0)));
      const vis = Math.round(gt.w * (1 - 0.92 * k) / 4) * 4;
      if (vis < 4) continue;
      const mid = gt.w / 2 - vis / 2, vert = !!gt.vertical, key = this._genGate(vert, vis, gt.rule === 'police');
      if (key) E.drawSprite(key, vert ? gt.x : gt.x + mid, vert ? gt.y + mid : gt.y, this._gz(gt.x, gt.y), o);
    }
    // police spike strips
    if (S.spikes && S.spikes.size) {
      const nowMs = performance.now();
      for (const s of S.spikes.values()) {
        if (nowMs > s.until || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
        const key = this._genSpikes(Math.max(8, Math.round((s.half || 40) / 4) * 4));
        if (key) E.drawDecal(key, s.x, s.y, s.a || 0, 1, this._gz(s.x, s.y));
      }
    }
  }
  // the street fronts' doors opening as someone comes up to them (doorart.js: loaded the first time one is in view)
  _doors(F, L) {
    if (!this.DA) { if (!this.daP) this.daP = import('./doorart.js').then((m) => { this.DA = m; }, (e) => { console.warn('[art2] doors', e); setTimeout(() => { this.daP = null; }, 30e3); }); return; }
    this.DA.drawDoors(this, F, L);
  }
  // Flags in the wind (task #426: liveart.js, the chunks' live.flags): out as far as the wind says, flapping at its pace,
  // the phase summed frame by frame (task #388); still with Settings' wind sway off.
  _flagStep(F) {
    const P = (this.flagP ||= {}), dt = Math.min(0.1, Math.max(0, F.dt || 0));
    flagPose(wind.strength, P);
    this.flagPh = ((this.flagPh || 0) + dt * P.hz) % 1;
    this.flagDi = ((Math.round(wind.dir / TAU * FLAG_DIRS) % FLAG_DIRS) + FLAG_DIRS) % FLAG_DIRS;
    this.fntT = ((this.fntT || 0) + dt / FOUNTAIN_S) % 1;   // (the fountains' loop: _fountain)
  }
  _flag(fl) {
    const [kind, x, y, z0] = fl, E = this.E, o = this.opts;
    const li = Math.round(flagPose(flagWind(wind, x, y), this.flagQ || (this.flagQ = {})).lift * (FLAG_LIFTS - 1)), di = this.flagDi;
    const fr = this.gfx.wind === false ? 0 : Math.floor((this.flagPh + (((Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663)) >>> 0) / 4294967296)) * FLAG_FRAMES) % FLAG_FRAMES;
    let key = this._conv(`gflag|${kind}|${li}|${di}|${fr}`, () => flagSprite(kind, li, di, fr), true);
    if (!key) key = fl._k && E.hasSprite(fl._k) ? fl._k : null;
    if (!key) return;
    fl._k = key;
    o.shadow = true;
    E.drawSprite(key, x, y, z0 || 0, o);
  }
  // A fountain's water (task #417: liveart.js fountainSprite; the chunks' live.fnt, [x, y, z0] of every fountain): its
  // jet rising and falling, the drops falling into the bowl and the basin, the ripples and the glints - a frame of the
  // loop a frame, each fountain at its own moment in it, made as needed (the last one shown meanwhile).
  _fountain(fn) {
    const [x, y, z0] = fn, E = this.E, o = this.opts;
    const fr = Math.floor((this.fntT + (((Math.imul(x | 0, 2654435761) ^ Math.imul(y | 0, 40503)) >>> 0) / 4294967296)) * FOUNTAIN_FRAMES) % FOUNTAIN_FRAMES;
    let key = this._conv(`gfnt|${fr}`, () => fountainSprite(fr), true);
    if (!key) key = fn._k && E.hasSprite(fn._k) ? fn._k : null;
    if (!key) return;
    fn._k = key;
    o.shadow = false;
    E.drawSprite(key, x, y, z0 || 0, o);
  }
  _fLight(x, y, z, r, col, k) {
    let L = this.fLights[this.nfL];
    if (!L) L = this.fLights[this.nfL] = { x: 0, y: 0, z: 0, r: 0, col: null, k: 0 };
    L.x = x; L.y = y; L.z = z; L.r = r; L.col = col; L.k = k;
    this.nfL++;
  }
  // a lit signal lens: an upright 3 x 4 face, glowing (anchor: its bottom row)
  _genLamp(i) {
    return this._conv(`glamp|${i}`, () => {
      const G = gbuf(3, 4, 1, 3);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) put(G, x, y, SIG_RGB[i], 4 - y, FACE_N, F_NOCAST, 255);
      return G;
    }, true);
  }
  // a crossing barrier's post: a dark pole with a pale cap
  _genXPost() {
    return this._conv('gxpost', () => {
      const H = XPOST_H, G = gbuf(3, H, 1, H - 1);
      for (let r = 0; r < H; r++) for (let x = 0; x < 3; x++) put(G, x, r, r < 2 ? [214, 214, 218] : x === 2 ? [52, 54, 62] : [88, 92, 102], H - 1 - r, r < 2 ? UP_N : FACE_N);
      return G;
    }, true);
  }
  // a barrier arm from its pivot, pointing ai/16 of a turn, lowered step/6 of a quarter turn (0 straight up,
  // 6 across the road), len px long, in red and white bands
  _genXArm(ai, step, len) {
    return this._conv(`gxarm|${ai}|${step}|${len}`, () => {
      const a = ai * TAU / 16, dx = Math.cos(a), dy = Math.sin(a), ph = step / 6 * Math.PI / 2, sp = Math.sin(ph), cp = Math.cos(ph);
      const ex = dx * len * sp, ey = dy * len * sp - len * cp; // the tip on screen, from the pivot
      const ax = Math.ceil(Math.max(0, -ex)) + 3, ay = Math.ceil(Math.max(0, -ey)) + 5;
      const G = gbuf(ax + Math.ceil(Math.max(0, ex)) + 4, ay + Math.ceil(Math.max(0, ey)) + 4, ax, ay), qx = -dy, qy = dx;
      for (let s = 0; s <= len; s += 0.5) {
        const band = s > 6 && Math.floor(s / 7) % 2 === 1, top = band ? [200, 38, 43] : [244, 244, 244], side = band ? [150, 28, 32] : [190, 190, 196];
        const gx = dx * s * sp, gy = dy * s * sp, z = s * cp;
        for (let t = -1.5; t <= 1.5; t += 0.5) for (let kz = 0; kz < 3; kz++) {
          const X = Math.round(ax + gx + qx * t), Y = Math.round(ay + gy + qy * t - z - kz), zz = Math.round(z + kz);
          if (X < 0 || Y < 0 || X >= G.w || Y >= G.h || (G.col[(Y * G.w + X) * 4 + 3] && G.z[Y * G.w + X] > zz)) continue; // (the topmost stays)
          put(G, X, Y, kz === 2 ? top : side, zz, kz === 2 ? UP_N : FACE_N);
        }
      }
      return G;
    }, true);
  }
  // a sliding gate panel with vis px of it showing (along x, or y when vertical): 8 px thick, 22 tall
  _genGate(vert, vis, police) {
    return this._conv(`ggate|${vert ? 1 : 0}|${vis}|${police ? 1 : 0}`, () => {
      const H = 22, gw = vert ? 8 : vis, gd = vert ? vis : 8;
      const base = police ? [216, 220, 228] : [90, 80, 72], mark = police ? [29, 58, 138] : [200, 38, 43], top = police ? [236, 238, 242] : [112, 102, 92];
      const G = gbuf(gw, gd + H + 1, gw >> 1, (gd >> 1) + H);
      const band = (u) => u % 24 >= 6 && u % 24 < 16;
      for (let y = 0; y < gd; y++) for (let x = 0; x < gw; x++) put(G, x, y, vert && band(y) && x > 1 && x < gw - 2 ? mark : top, H, UP_N);
      for (let r = 1; r <= H; r++) for (let x = 0; x < gw; x++) put(G, x, gd - 1 + r, !vert && band(x) && r > 3 && r < H - 3 ? mark : base, H - r, FACE_N);
      return G;
    }, true);
  }
  // a spike strip (v1's): a black band of steel teeth, yellow ends; a decal rotated with the strip
  _genSpikes(half) {
    return this._conv(`gspk|${half}`, () => {
      const w = half * 2 + 8, h = 18, [cv, g] = this._sized(0, w, h);
      g.translate(w / 2, h / 2);
      g.fillStyle = '#1c1e24'; g.fillRect(-half, -4, half * 2, 8);
      g.fillStyle = '#d8dde2';
      for (let x = -half + 4; x < half - 2; x += 7) { g.beginPath(); g.moveTo(x, -4); g.lineTo(x + 3, -8); g.lineTo(x + 6, -4); g.fill(); g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 3, 8); g.lineTo(x + 6, 4); g.fill(); }
      g.fillStyle = '#f2c21b'; g.fillRect(-half - 3, -5, 4, 10); g.fillRect(half - 1, -5, 4, 10);
      return fromCanvas(cv, w / 2, h / 2, () => 0, UP_N, F_GROUND);
    }, true);
  }

  // ---- particles and decals ------------------------------------------------------------------------------------
  // The pooled particles (render/fx.js) drawn as the art2 effect frames (actors.js FX_FOR_V1 maps each
  // particle onto its set, the frame by its age). A frame not made yet is skipped (they are asked for as soon
  // as the workers start, so that is the first second at most).
  _particles(F) {
    this.Pd && this.Pd.baronFx(this, F);
    if (this.LK) this.LK.trail(this, F);   // (a Master's trail: art2/looks.js, loaded when someone who has one comes into view)
    else if (F.peds && F.peds.some((p) => p.d && p.d.tr)) { this.LK = { trail() {} }; import(new URL('../looks.js', import.meta.url).href).then((m) => { this.LK = m; }, () => {}); }
    const fx = F.fx, E = this.E, o = this.opts, A = this.A && this.A.fxKey && this.A.v1ParticleFx ? this.A : null;
    if (!A) return;
    const x0 = this.vx0 - 40, x1 = this.vx1 + 40, y0 = this.vy0 - 40, y1 = this.vy1 + 120;
    o.flash = 0; o.xray = false; o.shadow = false; o.tint = null; o.flipX = false;
    for (let i = 0; i < fx.p.length; i++) {
      const p = fx.p[i];
      if (!p.on || p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const k = p.life / p.max, name = A.v1ParticleFx(p), frm = A.v1ParticleFrame(p);
      const key = this._spr('actors', 'fx', A.fxKey(name, frm), [name, frm]);
      if (!key) continue;
      o.alpha = (p.type === 2 ? (p.lift ? Math.min(1, k * 2.5) * 0.85 : Math.min(1, (1 - k) * 6) * k * 0.9 + 0.1) : p.type === 3 ? Math.min(1, k * 1.5) : p.type === 8 ? 1 : Math.min(1, k * 2)) * (p.veil ?? 1);
      E.drawSprite(key, p.x, p.y, Math.max(0, p.z * (p.type === 8 ? 0.5 : 0.3)) + (p.lift || 0), o); // (v1's heights; lift: a combine's chaff up over the crop)
    }
    // pieces off vehicles, tumbling and then lying where they fell (render/fx.js chunks tagged with what they are:
    // render/vehdmg.js a part that came off, render/boom.js an explosion's pieces - task #402), turned in eighths
    for (const c of fx.chunks) {
      if (!c.on || !c.vp || c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
      if (c.vp.k === 'arrow') { this._arrowDrop(c, o); continue; }   // (a deflected arrow: render/vehdmg.js)
      const r = ((Math.round(c.a / (Math.PI / 4)) % 8) + 8) % 8, vp = c.vp, key = this._conv(`vpart|${vp.k}|${vp.paint}|${r}`, () => partSprite(vp.k, vp.paint, r), true);
      if (!key) continue;
      o.alpha = c.life > c.rest ? Math.max(0, 1 - (c.life - c.rest) / 1.5) : 1;
      E.drawSprite(key, c.x, c.y, Math.max(0, (c.z || 0) * 0.5), o);
    }
    this._blown(F, o);
  }
  // a deflected arrow dropping and lying where it fell, fading (render/vehdmg.js arrowDrop): the plain arrow's own
  // sprite (a fire arrow's flame is out by then - it burns away charred, a little darker)
  _arrowDrop(c, o) {
    const A = this.A;
    if (!A || !A.projKey) return;
    const N = 32, hi = quant(c.a, N), key = this._spr('actors', 'proj', A.projKey(24, hi, N), [24, hi, N]);
    if (!key) return;
    o.alpha = c.life > c.rest ? Math.max(0, 1 - (c.life - c.rest) / 1.5) : 1;
    o.tint = c.vp.f ? CHAR_TINT : null;
    this.E.drawSprite(key, c.x, c.y, Math.max(0, (c.z || 0) * 0.5) - 12, o);
    o.tint = null;
  }
  // What the wind carries, only in windy spells and gales (render/flora/wind.js: rare) - otherwise you see the
  // wind in the plants: leaves where trees grow (woods, parks, gardens, the country), now and then a sheet of
  // paper or a plastic bag in town, nothing over water, sand or desert. They blow in from the upwind side of
  // the view and tumble across it (a pool of 36).
  _blown(F, o) {
    const A = this.A, E = this.E, s = wind.strength, dt = Math.min(0.1, F.dt || 0.016);
    const B = this.blownPool || (this.blownPool = Array.from({ length: 36 }, () => ({ on: false, k: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, a: 0, life: 0 })));
    if (s > 0.45 && !F.sub && !F.spec) {
      this.blownAcc = (this.blownAcc || 0) + dt * (s - 0.45) * 12;
      for (; this.blownAcc >= 1; this.blownAcc -= 1) {
        const fromLeft = wind.dx >= 0, x = fromLeft ? this.vx0 - 20 : this.vx1 + 20, y = this.vy0 + Math.random() * (this.vy1 - this.vy0);
        const k = this._blownKind(x + (fromLeft ? 160 : -160), y);
        if (k < 0) continue;
        const b = B.find((q) => !q.on);
        if (!b) break;
        const sp = (k >= 2 ? 110 : 150) + s * 220;
        b.on = true; b.k = k; b.x = x; b.y = y; b.z = 8 + Math.random() * 30; b.life = 5 + Math.random() * 3; b.a = Math.random() * 6.28;
        b.vx = wind.dx * sp * (0.7 + Math.random() * 0.6); b.vy = wind.dy * sp * 0.4 + (Math.random() - 0.5) * 40;
      }
    }
    o.alpha = 1;
    for (const b of B) {
      if (!b.on) continue;
      b.life -= dt;
      if (b.life <= 0 || b.x < this.vx0 - 80 || b.x > this.vx1 + 80) { b.on = false; continue; }
      b.x += b.vx * dt; b.y += b.vy * dt + Math.sin(F.now * 3 + b.a) * 20 * dt; b.a += dt * (b.k === 3 ? 2.5 : 6);
      b.z = Math.max(2, b.z + Math.sin(F.now * 2 + b.a) * 10 * dt);
      const name = b.k === 0 ? 'pLeaf' : b.k === 1 ? 'pLeafAutumn' : 'pPaper', inf = this._fx(name), n = inf ? inf.frames : 1, frm = Math.floor(Math.abs(b.a) * 2) % n;
      const key = A && this._spr('actors', 'fx', A.fxKey(name, frm), [name, frm]);
      o.tint = b.k === 3 ? BAG_TINT : null;
      if (key) E.drawSprite(key, b.x, b.y, b.z * 0.3, o);
    }
    o.tint = null;
  }
  // 0 green leaves, 1 autumn leaves (where things grow), 2 a sheet of paper, 3 a plastic bag (in town, and only
  // a third as often), -1 nothing (water, sand, desert, bare ground)
  _blownKind(x, y) {
    const M = this.map, tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (!M.inside(tx, ty)) return -1;
    const i = M.idx(tx, ty), t = M.tiles[i], st = (DISTRICTS[M.dist[i]] || {}).style;
    if (t === TT.WATER || t === TT.DEEP || t === TT.SAND || st === 'desert' || st === 'beach') return -1;
    if (TOWN.has(st)) return Math.random() < 0.33 ? (Math.random() < 0.3 ? 3 : 2) : -1;
    return t === TT.GRASS ? (Math.random() < 0.25 ? 1 : 0) : -1;
  }
  // ---- the life in the water --------------------------------------------------------------------------------
  // the fish seen through the water, a fish to each bobber, swimmers' wakes; the spray at the falls (waterlife.js)
  _waterLife(F) {
    if (this.wl) { try { this.wl.frame(this, F); } catch (e) { if (!this.wlErr) { this.wlErr = true; console.warn('[art2] waterlife', e); } } return; }
    if (!this.wlP) this.wlP = import('./waterlife.js').then((m) => { this.wl = new m.WaterLife(this.q); }, (e) => console.warn('[art2] waterlife', e));
  }
  // ---- boat wakes ------------------------------------------------------------------------------------------
  // Each moving boat drops a wake point every ~0.1 s at its stern (a pooled ring of 320). A point draws two foam
  // streaks that spread outward from its track and fade over 3.6 s - the V a boat leaves behind it - and, for its
  // first second, the churned water of the stern. Flat foam decals on the water (the waves and glints stay).
  _wakeDrop(x, y, a, now, hw, sp) {
    const W = this.wakePts || (this.wakePts = { i: 0, n: 0, d: new Float32Array(320 * 6) });
    const j = W.i * 6;
    W.d[j] = x; W.d[j + 1] = y; W.d[j + 2] = a; W.d[j + 3] = now; W.d[j + 4] = hw; W.d[j + 5] = sp;
    W.i = (W.i + 1) % 320; W.n = Math.min(320, W.n + 1);
  }
  _wakeTrail(F) {
    const W = this.wakePts;
    if (!W || !W.n) return;
    const E = this.E, now = F.now, LIFE = 3.6, x0 = this.vx0 - 60, x1 = this.vx1 + 60, y0 = this.vy0 - 60, y1 = this.vy1 + 60;
    const streak = [this._genFoam(0), this._genFoam(1), this._genFoam(2)], churn = this._genFoam(3);
    for (let k = 0; k < W.n; k++) {
      const j = k * 6, age = now - W.d[j + 3];
      if (age < 0 || age > LIFE) continue;
      const x = W.d[j], y = W.d[j + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      // (dropped under a bridge or a highway deck: the deck over it hides the foam - b1c. And a piece dropped beside a
      // deck isn't drawn if any of it would lie over the deck: a 16 px streak or the stern's churn just off the deck's
      // edge drew a white streak on the road above - the owner, 12-01, a boat under a redwoods river bridge in the rain)
      if (underDeckAt(this.map, x, y)) continue;
      const a = W.d[j + 2], hw = W.d[j + 4], sp = W.d[j + 5], f = 1 - age / LIFE, alpha = Math.pow(f, 1.3) * Math.min(1, sp / 300) * 0.9;
      const spread = hw * 0.8 + age * (10 + sp * 0.035), nx = -Math.sin(a), ny = Math.cos(a);
      for (let s = -1; s <= 1; s += 2) {
        const key = streak[(k + (s > 0 ? 1 : 0)) % 3];
        const qx = x + nx * spread * s, qy = y + ny * spread * s;
        if (key && deckFree(this.map, qx, qy, a + s * 0.35, 8, 3)) E.drawDecal(key, qx, qy, a + s * 0.35, alpha, 0);
      }
      if (age < 1 && churn && deckFree(this.map, x, y, a, 12, 7)) E.drawDecal(churn, x, y, a, (1 - age) * alpha, 0);
    }
  }
  // foam: k 0-2 a streak along x (16 x 5), 3 the churned stern patch (24 x 14), white with blue-grey shading
  _genFoam(k) {
    return this._conv(`gfoam|${k}`, () => {
      const w = k < 3 ? 16 : 24, h = k < 3 ? 5 : 14, G = gbuf(w, h, w >> 1, h >> 1), rx = w / 2, ry = h / 2;
      const C1 = [236, 247, 252], C2 = [196, 224, 238];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - rx) / rx, dy = (y + 0.5 - ry) / ry, d = dx * dx + dy * dy;
        const n = ((((x + k * 7) * 73856093) ^ ((y + k * 3) * 19349663)) >>> 8 & 15) / 15;
        if (d > 1 || n < d * 0.9 - 0.05) continue;
        put(G, x, y, n > 0.55 ? C1 : C2, 0, UP_N, F_GROUND);
      }
      return G;
    }, true);
  }
  // decals (render/fx.js ring): the same fading and rain-washing as v1's drawDecals; the art2 decal sets
  // (blood, footprints, scorch, skids, pools, oil, litter), tiny droplet spots as a few pixels of their colour
  _decals(F) {
    const fx = F.fx, E = this.E, now = F.now, wet = F.rain, A = this.A && this.A.v1DecalFx && this.A.fxKey ? this.A : null;
    fx.now = now;
    const x0 = this.vx0 - 40, x1 = this.vx1 + 40, y0 = this.vy0 - 40, y1 = this.vy1 + 40;
    // the crops flattened (render/fx.js crush): under everything else, standing back up after a couple of minutes
    if (fx.c && A) for (let i = 0; i < fx.c.length; i++) {
      const c = fx.c[i];
      if (!c.on || c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
      const age = now - c.born, hold = c.small ? 1.5 : 150, a = c.alpha * (age > hold ? 1 - (age - hold) / (c.small ? 3.5 : 40) : 1);   // (feet: pushed down a moment, back up within seconds - the owner, 11-14)
      if (a <= 0.02) { c.on = false; continue; }
      const frm = c.small * 8 + (Math.round(((((c.a || 0) % Math.PI) + Math.PI) % Math.PI) / Math.PI * 8) & 7);
      const CK = this.crushK || (this.crushK = []), ck = CK[frm] || (CK[frm] = [A.fxKey('dCrush', frm), ['dCrush', frm]]);
      E.drawDecal(this._spr('actors', 'fx', ck[0], ck[1]), c.x, c.y, 0, a, 0, 18);   // (zt: over the standing crop, as farmart.js CROP_Z - it lies flat where it was)
    }
    for (let i = 0; i < fx.d.length; i++) {
      const d = fx.d[i];
      if (!d.on || d.x < x0 || d.x > x1 || d.y < y0 || d.y > y1) continue;
      const age = now - d.born;
      let a = d.alpha * (age > 240 ? Math.max(0, 1 - (age - 240) / 60) : 1);
      if (wet && d.type !== 3) { a *= 0.995; d.alpha *= 0.9995; }
      if (a <= 0.02) { d.on = false; continue; }
      let key = null;
      if (d.type === 1 && d.size < 4) key = this._genDecal(d);
      else if (A) { if (d._kc !== d.color || d._kt !== d.type) { d._kc = d.color; d._kt = d.type; d._knm = A.v1DecalFx(d); } const name = d._knm, frm = A.v1DecalFrame(d);   // (its set's name kept on it: v1DecalFx cut its colour apart each frame)
        if (d._kn !== name || d._kf !== frm) { d._kn = name; d._kf = frm; d._kk = A.fxKey(name, frm); d._ka = [name, frm]; } key = this._spr('actors', 'fx', d._kk, d._ka); }   // (its key kept on it: built per decal per frame, a drive's garbage - drivebench --alloc, 11-24)
      if (key) E.drawDecal(key, d.x, d.y, d.a, a, 0);
    }
  }
  _genDecal(d) {
    if (d._gk && d._gc === d.color && d._gs === d.size && this.E.hasSprite(d._gk)) return d._gk;   // (kept on it: no key string or maker per frame)
    const t = d.type, sz = t === 1 || t === 5 ? Math.max(1, Math.min(24, Math.round(d.size))) : t === 3 ? Math.max(4, Math.min(64, Math.round(d.size / 4) * 4)) : t === 6 ? Math.max(1, Math.min(5, Math.round(d.size))) : 1;
    const rgb = rgbOf(d.color);
    d._gk = `gdc|${t}|${sz}|${rgb.join(',')}`; d._gc = d.color; d._gs = d.size;
    return this._conv(d._gk, () => {
      const blob = (rx, ry, extra) => {
        const w = Math.ceil(rx * 2 + (extra ? rx * 1.4 : 0)) + 2, h = Math.ceil(ry * 2) + 2, G = gbuf(w, h, Math.ceil(rx) + 1, h >> 1);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const dx = (x - G.ax + 0.5) / rx, dy = (y - G.ay + 0.5) / ry;
          const sat = extra && ((x - G.ax - rx) / (rx * 0.35)) ** 2 + ((y - G.ay) / (rx * 0.35)) ** 2 < 1;
          if (dx * dx + dy * dy <= 1 || sat) put(G, x, y, rgb, 0, UP_N, F_GROUND);
        }
        return G;
      };
      if (t === 1) return blob(sz, sz * 0.7, true);
      if (t === 5) return blob(sz, sz * 0.8, false);
      if (t === 3) { // scorch: a sooty dithered blotch
        const r = sz * 1.2, w = Math.ceil(r * 2), G = gbuf(w, w, w >> 1, w >> 1);
        for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
          const dd = Math.hypot(x - w / 2, y - w / 2) / r;
          if (dd > 1 || (dd > 0.6 && ((x * 7 + y * 13) % 5) > 5 * (1 - dd) * 2)) continue;
          put(G, x, y, [16 + dd * 20, 13 + dd * 16, 10 + dd * 12], 0, UP_N, F_GROUND);
        }
        return G;
      }
      const [w, h] = t === 2 ? [6, 3] : t === 4 ? [8, 3] : [sz * 2, Math.max(1, Math.round(sz * 1.2))];
      const G = gbuf(w, h, w >> 1, h >> 1);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(G, x, y, rgb, 0, UP_N, F_GROUND);
      return G;
    }, true);
  }

  // ---- lights -------------------------------------------------------------------------------------------------
  _light(x, y, z, r, col, k, cone = null) {
    if (k < 0.02) return;
    let L = this.lightPool[this.lights.length];
    if (!L) L = this.lightPool[this.lights.length] = { x: 0, y: 0, z: 0, r: 0, col: null, k: 0, cone: null, s: 0, cn: { a: 0, spread: 0, len: 0 } };
    L.x = x; L.y = y; L.z = z; L.r = r; L.col = col; L.k = k;
    if (cone) { L.cn.a = cone[0]; L.cn.spread = cone[1]; L.cn.len = cone[2]; L.cone = L.cn; } else L.cone = null;
    const d = Math.hypot(x - this.camX, y - this.camY);
    L.s = k * Math.sqrt(r) / (1 + (d / 700) ** 2); L.mv = this.mvOn;
    this.lights.push(L);
  }
  _lights(F) {
    const S = this.S, sky = F.sky, night = sky.night, nightK = smooth((night - 0.05) / 0.5), now = F.now;
    this.lights.length = 0;
    const x0 = this.vx0 - 260, x1 = this.vx1 + 260, y0 = this.vy0 - 260, y1 = this.vy1 + 360;
    const inV = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
    // 1. the chunks' static lights (where a chunk has none baked yet: v1's lamps, windows and doors)
    for (const k of this.chunkState.keys()) {   // (keys, not [k, st] entries: an array per chunk per frame)
      const st = this.chunkState.get(k);
      if (!st.lights.length) continue;
      const cx = k % 1000, cy = Math.floor(k / 1000);
      if ((cx + 1) * CHUNK < x0 || cx * CHUNK > x1 || (cy + 1) * CHUNK < y0 || cy * CHUNK > y1) continue;
      for (const L of st.lights) {
        if (L.kind === 'fire' || !inV(L.x, L.y)) continue;
        let kk = L.k;
        if (L.kind === 'lamp' && L._lamp) { if (L._lamp.broken) continue; kk *= L._lamp._lv ?? (night > 0.05 ? 1 : 0); }
        else if (L.night) kk *= nightK;
        if (L.kind === 'neonf') { const ph = (now * 0.43 + L.x * 0.0017 + L.y * 0.0031) % 5; if (ph < 0.5) kk *= (Math.floor(now * 23 + L.x) % 3) ? 0.3 : 1; }   // (a tube on the blink)
        this._light(L.x, L.y, L.z || 0, L.r, L.col, kk);
      }
    }
    if (night > 0.05) this._v1StaticLights(F, (x, y) => inV(x, y) && !this._litChunk(x, y), nightK);
    // the glowing mushrooms and golden stars (_forage): a soft pool of their colour in the dark
    if (nightK > 0.02 && this.fgLit) for (let i = 0; i < this.fgLit.length; i += 3) this._light(this.fgLit[i], this.fgLit[i + 1], 5, 58, this.fgLit[i + 2], 1.2 * nightK);
    // 2. moving lights (their own share of the cap: MOVE_SHARE)
    this.mvOn = 1;
    for (const v of F.vehs) {
      const def = VEHICLE_BY_INDEX[v.d.m];
      if (!def) continue;
      if (def.kind === 'air') { if (this.AM) this.AM.airLights(this, v, now, night); continue; }   // (their lamps, the searchlight's pool - H66)
      if (def.horse) continue;   // (a horse: no lamps)
      const f = v.flags, c = Math.cos(v.ra), s = Math.sin(v.ra), zb = this._z0(v, def.kind === 'boat');
      const vL = this.prov.actors && this.A.vehicleLength ? this.A.vehicleLength(v.d) : null;   // (not vehicleLights: that builds the model here)
      const hl = (vL || def.L) / 2;
      if (f & VF.LIGHTS) {
        const fx = v.rx + c * hl, fy = v.ry + s * hl;
        const hc = this.hcone || (this.hcone = [0, 0.42, 340]); hc[0] = v.ra;   // (_light copies it: one array for every car)
        this._light(fx, fy, zb + 8, 340, C.head, 2.4 * (0.35 + 0.65 * nightK), hc);
        for (let sd = -1; sd <= 1; sd += 2) this._light(v.rx - c * hl - s * def.W * 0.31 * sd, v.ry - s * hl + c * def.W * 0.31 * sd, zb + 8, f & VF.BRAKE ? 60 : 36, C.tail, f & VF.BRAKE ? 1.4 : 0.7);
      } else if (f & VF.BRAKE) this._light(v.rx - c * hl, v.ry - s * hl, zb + 8, 40, C.tail, 0.9);
      if (f & (VF.SIREN | VF.BEACON)) this._light(v.rx, v.ry, zb + 24, 240, Math.floor(now * 6) % 2 ? C.red : C.blue, 2.2);
      if (f & VF.BURN) this._light(v.rx, v.ry, zb + 20, 200, C.fire, 2.2 * (0.75 + 0.25 * Math.sin(now * 23 + v.id)));
    }
    this.mvOn = 0;
    for (const c of F.cars) {
      if (!(c.flags & 8)) continue;
      const def = TRAIN_CARS[c.d.c];
      this._light(c.rx, c.ry, 20, def.L * 0.75, C.window, 1.2);
      if (c.d.c === 0) { const tc = this.tcone || (this.tcone = [0, 0.36, 460]); tc[0] = c.ra; this._light(c.rx + Math.cos(c.ra) * def.L / 2, c.ry + Math.sin(c.ra) * def.L / 2, 14, 460, C.head, 2.4, tc); }
    }
    // signal heads: the lit lens of every head in a baked chunk (a little out in front), v1's heads elsewhere
    const hs = this.liveHeads, sigK = 0.25 + 1.2 * nightK;
    for (let j = 0; j < hs.length; j += 2) { const h = hs[j], i = hs[j + 1], c = h.L[i]; this._light(c[0] + h.nx * 8, c[1] + h.ny * 8, c[2], 56, SIG_RGB01[i], sigK); }
    for (const h of S.sigHeads || []) if (!this._liveAt(h.x, h.y)) this._light(h.x, h.y, 44, 56, h.rgb01 || (h.rgb01 = rgbOf(h.c).map((v) => v / 255)), sigK);
    for (let j = 0; j < this.nfL; j++) { const L = this.fLights[j]; this._light(L.x, L.y, L.z, L.r, L.col, L.k); }
    for (let j = 0; j < (this.nBoomL | 0); j++) { const L = this.boomL[j]; this._light(L[0], L[1], L[2], L[3], L[5] || BOOM_COL, L[4]); }   // (the Boom Tester's hands; L[5]: the Dead Baron's wings, their own colour - art2/baron.js)
    // flashlights: police on foot after dark (switched on as it gets dark, eased); a player's whenever it's
    // switched on (d.fl), brightest at night
    const copK = smooth((night - 0.25) / 0.3);
    for (const p of F.peds) {
      if ((p.flags & (PF.INVEH | PF.DEAD | PF.DOWN)) || p.swim || p.blink === 3) continue;
      const torch = !!(p.d && p.d.fl), cop = copK > 0.01 && !!(p.flags & PF.BADGE);
      if (!torch && !cop) continue;
      // (the kind of light: S.lightOf - shared/lights.js - a cone where they face or a round glow, its reach and colour)
      const LD = torch && S.lightOf ? S.lightOf(p.d.fl) : null, len = LD ? LD.range : torch ? 240 : 200, z0 = this._z0(p, false);
      if (LD && LD.beam === 'glow') { this._light(p.rx + Math.cos(p.ra) * 6, p.ry + Math.sin(p.ra) * 6, 22 + z0, len, LD.col, LD.k * Math.max(night, 0.3)); continue; }
      this._light(p.rx + Math.cos(p.ra) * 8, p.ry + Math.sin(p.ra) * 8, (LD && !LD.hand ? 40 : 30) + z0, len, LD ? LD.col : C.white, (LD ? LD.k : 1.6) * (torch ? Math.max(night, 0.3) : night * copK), [p.ra, LD ? LD.spread : 0.32, len]);
    }
    // lights set down or thrown (lights to carry: main.js keeps S.glights from the server's 'glight'): flares sputter red,
    // glow sticks hold their colour, lanterns burn warm
    if (S.glights && S.glights.size && S.lightOf) for (const g of S.glights.values()) {
      if (g.dark || !inV(g.x, g.y)) continue;
      const LD = S.lightOf(g.k), fl = g.k === 6 ? 0.75 + 0.25 * Math.sin(now * 31 + g.id) * Math.sin(now * 13.7 + g.id * 3) : 1;
      this._light(g.x, g.y, g.k === 4 ? 16 : 6, LD.range, g.col || LD.col, LD.k * fl * Math.max(night, 0.35));
    }
    // the dark is dark: a faint pool of moonlight round your own figure so you can see where you are (eased in)
    const selfK = smooth((night - 0.2) / 0.5);
    if (selfK > 0.01) { const sp = F.sp; this._light(sp.x, sp.y, 40 + (sp.z ? DECK_Z * sp.z : 0), 115, C.moon, 0.55 * selfK); }
    // dropped backpacks: the rare ones glow their rarity's colour (blue, purple; the legendary one gold and pulsing)
    for (const b of F.bags) {
      const t = (b.d.t | 0) - 4;
      if (t < 3 || !inV(b.rx, b.ry) || ((b.flags & 1) && Math.floor(now * 5) % 2)) continue;
      const pulse = t === 5 ? 0.8 + 0.2 * Math.sin(now * 2.6 + b.id) : 1;
      this._light(b.rx, b.ry, 16, t === 5 ? 130 : t === 4 ? 90 : 60, t === 5 ? C.gold : t === 4 ? C.epic : C.rare, (t === 5 ? 1.1 : t === 4 ? 0.8 : 0.5) * (0.6 + 0.9 * nightK) * pulse);
    }
    // the legends (the pure white animals, 'pet:<kind>:L'): a faint pale glow about them, plain at night
    for (const p of F.peds) if (p.d && p.d.ar && p.d.ar.endsWith(':L') && !(p.flags & PF.DEAD) && inV(p.rx, p.ry)) this._light(p.rx, p.ry, 14, 110, C.legend, 0.35 + 1.1 * nightK * (0.85 + 0.15 * Math.sin(now * 1.7 + p.id)));
    for (const f of S.flashes) {
      if (f.kind === 'boom') { const e = Math.min(1.6, f.t * 3.2); this._light(f.x, f.y, 30, f.r * 1.3, C.fire, 2.4 * e); }
      else if (f.kind === 'plasma') this._light(f.x, f.y, 26, f.r, C.plasma, 2.6 * Math.min(1.4, f.t * 5));   // (the hooded stranger, gone in a flash)
      else this._light(f.x, f.y, 20, f.r || 150, C.flash, 2.2 * Math.min(1.4, f.t * 22));
    }
    if (S.xlights) for (const l of S.xlights) if (inV(l.x, l.y)) this._light(l.x, l.y, l.z, l.r, l.col, l.k);   // (client/leisure/stage.js)
    // lightning coming down near you (render/weather.js strikeLight): the ground lit blue-white where it strikes, as
    // its flash flickers
    const SL = S.wx && S.wx.strikeLight;
    if (SL && SL.k > 0.02) this._light(SL.x, SL.y, 60, 620, C.bolt, 3.6 * SL.k);
    // the drive-in's film thrown over the lot, its colour shifting with the picture (client/drivein.js)
    const DL = S.dinLight;
    if (DL && DL.k > 0.02 && inV(DL.x, DL.y - 200)) this._light(DL.x, DL.y, DL.z, DL.r, DL.col, DL.k);
    // the plasma blade gives off its own light in the hand (blue, or the colour its owner picked)
    for (const p of F.peds) {
      if ((p.extra | 0) !== PLASMA_I || (p.flags & (PF.INVEH | PF.DEAD)) || p.blink === 3 || !inV(p.rx, p.ry)) continue;
      this._light(p.rx + Math.cos(p.ra) * 10, p.ry + Math.sin(p.ra) * 10, 22 + this._z0(p, false), 96, BLADE_LIGHT[(p.d && p.d.bc) | 0] || C.plasma, 0.7 + 1.5 * nightK);
    }
    // the balloons' burners (the flame over the basket: shared/rides.js, client/art2/props-rural.js hotAirBalloon)
    const bl = this.balLit || [];
    for (let j = 0; j < bl.length; j += 4) this._light(bl[j], bl[j + 1], bl[j + 2] + 46, 150, C.fire, (0.5 + 1.5 * night) * bl[j + 3] * (0.85 + 0.15 * Math.sin(now * 19 + j)));
    let fires = 0;
    for (const o of F.fx.p) { if (!o.on || o.type !== 3 || fires > 26 || !inV(o.x, o.y)) continue; fires++; this._light(o.x, o.y, 10, 70, C.fire, 0.6); }
    // camp fires and flare stacks flicker (the statics' fire lights are left to these)
    const g = S.ground;
    if (g && g.fires) {
      const [cx0, cx1, cy0, cy1] = F.chunkView;
      for (let cy = Math.max(0, cy0); cy <= cy1 + 2; cy++) for (let cx = Math.max(0, cx0 - 1); cx <= cx1 + 1; cx++) for (const p of g.fires(cx, cy)) {
        if (p.broken || (p.t !== 'campfire' && p.t !== 'flare') || !inV(p.x, p.y)) continue;
        const fl = 0.8 + 0.2 * Math.sin(S.loopClock * 17 + p.x) * Math.sin(S.loopClock * 7.3 + p.y);
        if (p.t === 'campfire') { if (p.lit) this._light(p.x, p.y, 10, 170, C.fire, (0.6 + 1.6 * night) * fl); }
        else this._light(p.x, p.y, p.y - countryLightY(p, 0.96), 280, C.fire, (0.8 + 1.8 * night) * fl);
      }
    }
    // the strongest and nearest, up to the tier's cap - the vehicles' lamps with a share of their own (the owner: headlights
    // lost on the Neon Strip, where its signs and lamps took every one of the 96)
    const n = pickLights(this.lights, this.tier.lights);
    for (let i = 0; i < n; i++) this.E.addLight(this.lights[i]);
    this.n.lights = n;
  }
  // is (x, y) in a chunk whose bake brought its own static lights?
  _litChunk(x, y) { const st = this.chunkState.get(Math.floor(y / CHUNK) * 1000 + Math.floor(x / CHUNK)); return !!(st && st.lights.length); }
  // ... and a bake that brought its live parts (signal heads)?
  _liveAt(x, y) { const st = this.chunkState.get(Math.floor(y / CHUNK) * 1000 + Math.floor(x / CHUNK)); return !!(st && st.live); }
  // without the statics' lights: v1's street lamps, lit windows and shop doors (grid lookups, not scans)
  _grid(list, cell) {
    const m = new Map();
    for (const o of list || []) { if (!o) continue; const k = Math.floor(o.y / cell) * 4096 + Math.floor(o.x / cell); let a = m.get(k); if (!a) m.set(k, a = []); a.push(o); }
    return m;
  }
  _eachIn(grid, cell, fn) {
    const gx0 = Math.floor((this.vx0 - 260) / cell), gx1 = Math.floor((this.vx1 + 260) / cell), gy0 = Math.floor((this.vy0 - 260) / cell), gy1 = Math.floor((this.vy1 + 360) / cell);
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) { const a = grid.get(gy * 4096 + gx); if (a) for (const o of a) fn(o); }
  }
  _v1StaticLights(F, inV, nightK) {
    const S = this.S;
    this.lampG ||= this._grid(this.map.lamps, 512);
    this.poiG ||= this._grid(this.map.pois, 512);
    this._eachIn(this.lampG, 512, (l) => {
      if (l.broken || !(l._lv > 0) || !inV(l.x, l.y)) return;
      const h = lampHead(l);
      this._light(h.x, h.y, 60, 200, C.sodium, 2.6 * l._lv);
    });
    for (const it of F.bl || []) {
      const b = it.b;
      if (b.kind === 'motorpool' || ((S.roofFade && S.roofFade[b.id]) || 0) > 0.3) continue;
      const k = nightK * (0.6 + 0.6 * ((b.id * 2654435761 >>> 0) % 100) / 100);
      for (let x = it.x0 + 48; x < it.x1 - 16; x += 110) if (inV(x, it.y1)) this._light(x, it.y1 + 10, 18, 90, C.window, k);
    }
    this._eachIn(this.poiG, 512, (p) => {
      if (!inV(p.x, p.y) || p.kind === 'home' || p.kind === 'evidence' || p.kind === 'reception' || p.kind === 'race') return;
      this._light(p.x, p.y, 16, p.kind === 'atm' ? 60 : 120, p.kind === 'atm' ? C.cyan : C.warm, 1.2 * nightK);
    });
  }

  // ---- the world changing under the bakes ---------------------------------------------------------------------
  // A prop smashed or put back (main.js setPropBroken / propfix), a campfire lit or put out (setFire): every worker's
  // copy of the world learns it and the chunks it shows in are baked again (the old bake stays up until the new one lands).
  propChanged(i) {
    const p = this.map.props[i];
    if (!p) return;
    if (this.pool && !this.pool.dead) this.pool.broadcast('patch', { props: [[i, p.broken ? { a: p.broken.a || 0, ...(p.broken.f ? { f: 1 } : null) } : null]], ...(p.t === 'campfire' ? { lit: [[i, p.lit ? 1 : 0]] } : null) });
    // its screen footprint: standing up to ~320 px above its ground point, debris round it (a signal pole: what it
    // holds up too - a mast arm, a span wire's wires and heads across the street)
    const r = p.t === 'sigpole' ? 300 : 120;
    for (let cy = Math.floor((p.y - 320) / CHUNK); cy <= Math.floor((p.y + (r > 120 ? r : 40)) / CHUNK); cy++)
      for (let cx = Math.floor((p.x - r) / CHUNK); cx <= Math.floor((p.x + r) / CHUNK); cx++) { const k = cy * 1000 + cx; this.ver.set(k, (this.ver.get(k) || 0) + 1); }
  }
  // A highway barrier smashed through or put back (main.js 'barrier' / 'barrierfix'): the workers learn it and the
  // chunks the pieces show in are baked again - the deck drawn open there, with its broken stubs (statics.js makeDeck)
  barrierChanged(keys, on) {
    if (!keys || !keys.length) return;
    if (this.pool && !this.pool.dead) this.pool.broadcast('patch', { barriers: keys.map((k) => [k, on ? 1 : 0]) });
    for (const k of keys) {
      const [ei, , pc] = String(k).split(':').map(Number), e = this.map.edges && this.map.edges[ei];
      if (!e || !e.pts || e.pts.length < 2) continue;
      const q = pointAt(e.pts, Math.max(0, Math.min(e.len || 0, (pc + 0.5) * BARRIER_PIECE)));
      // (the deck stands DECK_Z above its ground point: up to ~130 px of screen above it)
      for (let cy = Math.floor((q.y - 160) / CHUNK); cy <= Math.floor((q.y + 60) / CHUNK); cy++)
        for (let cx = Math.floor((q.x - 120) / CHUNK); cx <= Math.floor((q.x + 120) / CHUNK); cx++) { const ck = cy * 1000 + cx; this.ver.set(ck, (this.ver.get(ck) || 0) + 1); }
    }
  }
  // after a reconnect: the server's list of what is broken replaces the workers' and everything rebakes
  resync(rebake = true) {
    const list = [], lit = [], props = this.map.props || [];
    for (let i = 0; i < props.length; i++) { if (!props[i]) continue; if (props[i].broken) list.push([i, { a: props[i].broken.a || 0, ...(props[i].broken.f ? { f: 1 } : null) }]); if (props[i].t === 'campfire') lit.push([i, props[i].lit ? 1 : 0]); }
    const L = this.map.levels, barriers = L && L.broken ? [...L.broken.keys()].map((k) => [k, 1]) : [];
    if (this.pool && !this.pool.dead) this.pool.broadcast('patch', { props: list, lit, barriers, reset: true });
    if (rebake) for (const k of this.chunkState.keys()) this.ver.set(k, (this.ver.get(k) || 0) + 1);
  }

  // whether a chunk on screen is a stand-in right now while moving fast (main.js eases the camera's pull-back at speed
  // off while this keeps happening: a phone's bakes keep up with a smaller view)
  lateNow() { return !!(this.late && this.late.now); }
  // what the loading screen waits on (client/warmup.js; hostextra.js warmth - null until it's in)
  warmth() { if (World2.X) return World2.X.warmth(this); extra().then((X) => { World2.X = X; }, () => {}); return null; }
  waiting() { if (World2.X) return World2.X.waiting(this); extra().then((X) => { World2.X = X; }, () => {}); return null; }   // (the performance readout: hostextra.js)

  // ---- reporting ---------------------------------------------------------------------------------------------
  stats() {
    const es = this.E.stats ? this.E.stats() : {};
    return {
      q: this.q, providers: this.prov, chunks: this.chunkState.size, placeholders: this.fallbacks.size, results: this.results.size,
      pool: this.pool ? this.pool.stats() : null, lane: this.laneOn && this.lane ? this.lane.stats() : null, t: { ...this.t, bakeAvg: this.t.bakeN ? this.t.bakeSum / this.t.bakeN : 0 }, n: { ...this.n },
      upQ: this.upQ.size, sprOut: this.sprOut, warmQ: this.warmQ.length, fades: this.fades.size, badKeys: this.badKeys.size, lastErr: this.lastErr, engine: es, part: this.part,
      ahead: this.pre ? { baked: this.pre.done, had: this.pre.had, out: this.pre.out.size, list: this.pre.list.length } : null, late: this.late || null,
      fetched: this.fa ? { got: this.fa.got, had: this.fa.had, miss: this.fa.miss, out: this.fa.out.size, off: !!this.cdnOff } : null,
      jump: this.jump ? { landed: this.jump.landed, drawn: this.jump.drawn, frames: this.jump.frames } : null,
    };
  }
  // the debug overlay's line (hostextra.js: '...' until it's in)
  diag() {
    if (World2.X) return World2.X.diag(this);
    extra().then((X) => { World2.X = X; }, () => {});
    return '...';
  }
}

// when the page last came back on screen (a phone drops the graphics of a page in the background: losses
// just after coming back are not held against the renderer)
World2.shownAt = 0;
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) World2.shownAt = performance.now(); });

