// World v3, stage 2, step 4 (docs/WORLD-V3.md 8.6): the whole v3 world in one build -
// generateCity(seed, { world3: true, frame: { w, h }, land, today }), where land is shared/world3-land.js
// buildLand3(today) and today is today's world built (generateCity(1337); only its w, h, dist and land are read).
// Importing shared/world3-islands.js registers it with map.js (none of it is in the page's code). On the land's layers:
// - every gulf place at its gulf place and size (shared/world3-skeleton.js ISLANDS' and PIECES' `picture`: Metro City +
//   Southbank, Cedar Isle, Westport with Port Westport, the airport, Pelican Key, Northshore) and today's small islands
//   placed whole (shared/world3.js PLACEMENTS). Each position the generator takes from today's world goes through the
//   placement of the piece it belongs to: the piece whose picture has today's district there (Metro City's and Cedar
//   Isle's rectangles overlap, their districts don't), else the small island whose rectangle holds it (`pick`; map.js
//   pin / unpin). What is no piece's (Dry Creek, today's wild land) isn't built: its positions go off the frame (NONE).
// - the mainland in its own districts (DISTRICTS3, 47-56: shared/mapcore.js DISTRICTS) and zones (11-18), each biome
//   with its ground and dressing (shared/world3-biomes.js, 8.8: Highland Woods' redwoods and pines are the generator's
//   redwoodGroves, the rest is dress3's), the room along the skeleton's lines left clear for its roads (H27).
// - today's roads between today's islands (laid in today's coordinates, placed point by point) are split where they
//   leave one piece for another and cut at the shore (shared/world3-crossings.js joinPlace, which also lays the canal's
//   bridges); the skeleton's crossings between built places are listed in m.world3.crossings for the next step.
import { TILE, T } from './constants.js';
import { measure } from './geom.js';
import { ISLANDS, PIECES, ARTERIALS, PORT_WESTPORT } from './world3-skeleton.js';
import { WATER3, TERRAIN3 } from './world3-land.js';
import { joinPlace } from './world3-crossings.js';
import { layRoads, roadTunnels, liftRampsOverStreets, climbsClearOfMouths, squareEnds3, noGore3 } from './world3-roads.js';
import { mainLineLoops, clearRailDressing, seatStationHouses, elFurniture, buryStubs, lowByPlatforms } from './world3-rail.js';
import { beachStreets, beachFront, clearBeachFront } from './world3-beach.js';
import { groundOf3, dress3, terrain3, skeletonRoom, dressedBy3, pineAt3, peakHeight, SNOW_LINE, SNOW_CLS } from './world3-biomes.js';
import { terrainAt } from './mapcore.js';
import { paintTowns3, layTowns3, townsDone, townsFront, townModels, TOWN_SPECIALS, TOWN_STYLES } from './world3-towns.js';
import { paintMesa3, layMesa3, mesaLots, buildMesa, mesaDone, MESA_SPECIALS, MESA_STYLES } from './world3-mesa.js';
import { buildFerries3 } from './world3-ferries.js';
import { paintDesert3, layDesert3, buildDesert, desertDone, DESERT_SPECIALS, DESERT_STYLES } from './world3-desert.js';
import { subwayLoops } from './world3-subway.js';
import { paintWater3, buildWater3, waterDone } from './world3-water.js';
import { waterBodies3 } from './world3-waterbodies.js';
import { rapidsAndPockets3 } from './world3-rapids.js';
import { kestrelByHand3 } from './world3-kestrel.js';
import { farmPonds3 } from './world3-farmponds.js';
import { riverBanks3 } from './world3-banks.js';
import { estuaries3 } from './world3-estuary.js';
import { buildMarshBoardwalk3 } from './world3-marsh.js';
import { skateSolids3 } from './world3-skatesolids.js';
import { paintWest3, layWest3, buildWest, westDone } from './world3-west.js';
import { wildSites3, wildDone, movedAt, wildDist, wildFarm3 } from './world3-wild.js';
import { buildRelief3 } from './world3-relief.js';
import { buildTrails3 } from './world3-trails.js';
import { buildDirt3 } from './world3-dirt.js';
import { buildCaves3 } from './world3-caves.js';
import { buildSewers3 } from './world3-sewers.js';
import { bankCameras3 } from './world3-bankcams.js';
import { buildClearings3, forageInSight3 } from './world3-clearings.js';
import { buildWayside3 } from './world3-wayside.js';
import { footbridges3 } from './world3-footbridges.js';
import { woodsCreeks3, peakCreeks3 } from './world3-creeks.js';
import { buildPeaks3, THAW } from './world3-peaks.js';
import { coastByHand3, stacksApart3, marshKnees3 } from './world3-coast.js';
import { tropic3 } from './world3-tropic.js';   // (the nature showcase: Coral Cay's east lobe as NA1-E, Macaw Cove as SC3-H)
import { mirageByHand3 } from './world3-mirage.js';
import { fallsInView3, fallsFeet3 } from './world3-falls.js';
import { deadfall3 } from './world3-deadfall.js';
import { redwoodsByHand3, thinRedwoods3, hollowGiants3, rootCaves3 } from './world3-redwoods.js';
import { ledgeFalls3 } from './world3-ledgefalls.js';
import { footDecks3 } from './world3-footdecks.js';
import { beachCamps3 } from './world3-camps.js';
import { driveTree3 } from './world3-drivetree.js';
import { desertRoadside3 } from './world3-roadside.js';
import { stockTanks3 } from './world3-stocktanks.js';
import { tidyProps3, clearHomePaths3, strayBags3, binBags3, northDoorBoards3, lowBeforeCasinos3, wireEnds3, phoneBoxes3, clearRooms3 } from './world3-tidy.js';
import { boatsAfloat3 } from './world3-boats.js';
import { railTrim3 } from './world3-railtrim.js';
import { badBays3 } from './parkcheck.js';
import { clearDoorSteps3 } from './world3-doorsteps.js';
import { cropScraps3, farmsOffBeach3, stripsOffShore3 } from './world3-croptidy.js';
import { frontNames3 } from './world3-signfix.js';
import { flatDoors3 } from './world3-flatdoors.js';
import { festoonThin3 } from './world3-festoons.js';
import { deckRoots3 } from './world3-deckroots.js';
import { plazaFill3 } from './world3-plazafill.js';
import { forecourts3 } from './world3-forecourts.js';
import { streetLife3 } from './world3-streetlife.js';
import { homesSouth3 } from './world3-homesouth.js';
import { doorPaths3 } from './world3-doorpaths.js';
import { clearWalks3 } from './world3-walks.js';   // (walkways clear of plants - the owner, 11-17)   // (a path to every door - the owner, 11-16)
import { sunkenWrecks3 } from './world3-wrecks.js';
import { desertWaters3 } from './world3-tinajas.js';
import { desertKit3 } from './redrock.js';
import { moreMansions3 } from './world3-mansions.js';
import { desertCompound3 } from './world3-compound.js';
import { matchSites3 } from './world3-arenas.js';   // (quick play's arenas, out on the empty plain - the owner, 12-24)
import { titleHomes3 } from './world3-titlehomes.js';   // (the title homes - the owner, 12-27: earned, each where its title is played)
import { homePads3 } from './world3-homepads.js';
import { strangers3 } from './world3-strangers.js';
import { clinics3, precincts3, southOnly3, DROP_SPECIALS3 } from './world3-medics.js';
import { fenceGaps3 } from './world3-fencegaps.js';
import { fenceExits3 } from './world3-fenceexits.js';
import { waterOutlets3 } from './world3-outlets.js';
import { woodsLake3 } from './world3-woodslake.js';
import { wildEdges3 } from './world3-edges.js';
import { riverRun3 } from './world3-riverrun.js';
import { tarnByHand3 } from './world3-tarn.js';
import { vergesByHand3 } from './world3-verges.js';
import { countyRoads3 } from './world3-countyroad.js';
import { outdoorShowers3 } from './world3-showers.js';
import { farmYards3 } from './world3-farmyards.js';
import { conceptPieces3 } from './world3-concepts.js';
// (v3b, WORLD-V3.md 9.3: the city - its districts, its streets and its places; on the v3b frame only)
import { buildAirstrips3 } from './world3-airstrips.js';
import { buildSarHqs3 } from './world3-sarhq.js';   // (v3b: the rescue pilots' bases)   // (v3b: the crop dusters' strips and Lucky Mesa's)
import { buildNorth, NORTH_STYLES } from './world3-north.js';   // (v3b, WORLD-V3.md 9.6: the north coast's piers, the fish shack, North Point Light)
import { arrivalLines3 } from './world3-arrivals.js';
import { jobCenter3 } from './world3-jobcenter.js';   // (the Employment Center by Greenfield Park: office work and the job computer - laid last)
import { parkWest3, firstCars3 } from './world3-firstcars.js';   // (the first cars: the used lots and steal alleys by the arrival stations; the city's arrival by Greenfield Park)   // (the arrival lines: a short line of its own beside each station new players choose from)
import { paintCity3, layCity3, CITY_FRAME, CITY_PARKS, CITY_AIRPORT, CITY_SEEDS, CITY_SPOTS } from './world3-city.js';
import { buildHand, handPlanAt, HAND_PLANS, lateLots3 } from './world3-hand.js';   // (2026-10-17: the handcrafted districts - Midtown first)   // (H48, 8.22: the land's relief - its heights, cliff bands and the hillshade's layer)
import { shops3, stationAtms3, seatAtms3 } from './world3-shops.js';   // (v3b: the stores and ATMs where you need them)
import { lots3, lotPoisLast } from './world3-lots.js';
import { towers3 } from './world3-towers.js';
import { openBlocks3 } from './world3-openblocks.js';   // (the big plain footprints broken into buildings with alleys and courtyards - the owner, 11-14)   // (the big plain towers split into towers, wings, podiums of shops - the owner, 11-06)   // (Southside's lots on a street: rough small shops; dice down a passage)
import { laneBays3 } from './world3-lanes.js';
import { clearClutter3, handLaid, PAVEMENT3, clearSteps3 } from './world3-clutter.js';   // (v3b: nothing blocking on the streets, the pavements, the tracks, the doors)
import { kerbStreets3, kerbBays3 } from './world3-kerbs.js';   // (notes 2: street parking in some neighbourhoods)
import { streetGreens3, sightlines3 } from './world3-greens.js';   // (notes 2: trees off the signs, more than palms)
import { hangLights3 } from './world3-festoons.js';   // (the hanging lights' anchors and slack - the owner, 11-16)
import { squareCrossings3, planStations3, stampStations3, underpassLeft, underStreets, openRamps, mouthHills } from './world3-stations.js';   // (2026-10-15: the level crossings square on, the stations' streets and car parks)

// a TERRAIN3 class as today's wild class (map.js terrainAt: 1 grass, 2 forest, 3 desert, 4 rock, 5 sand): farm and
// marsh as grass, scrub as rock
const CLS = [0, 1, 2, 3, 4, 5, 1, 1, 4];
const NONE = { key: 'none', at: [-1e5, -1e5], from: [0, 0], s: 1, dx: 0, dy: 0, k: -1 };
// The container yard on PORT_WESTPORT's rectangle (shared/world3-passes.js quays), in Port Westport's district (the city
// generator paints the rectangle as Port Westport: shared/world3-city.js)
export const QUAYS = true;
// The regional modules (the towns, Lucky Mesa, the desert towns, the water's places, Egret Point, the wild land's moved
// sites, the beach towns, the relief), re-anchored on World v3b's layout. (Off: the build lays the land, the skeleton's
// roads and rail, the biomes' ground and dressing and the ferries only.)
export const REGIONAL = true;

// The pieces: the places of today's world built at their place in the frame (WR3's islands' and PIECES' pictures).
// World v3b has none (part 9: the city generator lays the districts anew) - the list is empty and every position of
// today's world goes off the frame (NONE).
export function worldPieces() {
  const out = [];
  for (const I of [...ISLANDS, ...PIECES]) {
    if (!I.picture) continue;
    const { at, from, scale, ids } = I.picture;
    out.push({ key: I.key, name: I.name, at: [at[0], at[1]], from: [from[0], from[1]], s: scale, dx: at[0] - from[0], dy: at[1] - from[1], ids, rect: from });
  }
  out.forEach((p, k) => { p.k = k; });
  return out;
}

export function worldOpts(asked) {
  const land3 = asked.land, today = asked.today;
  if (!land3 || !today) throw new Error('world3: pass land (world3-land.js buildLand3(today)) and today (today\'s world: w, h, dist, land)');
  const L = land3.layers, W = land3.w, H = land3.h, N = W * H;
  const W0 = today.w, H0 = today.h, tDist = today.dist, tLand = today.land;
  const towns = REGIONAL ? paintTowns3(L, W, H) : null;   // (the first mainland towns' ground on the land layer: shared/world3-towns.js, 8.13)
  const mesa = REGIONAL ? paintMesa3(L, W, H) : null;   // (Lucky Mesa's districts on the land layer: shared/world3-mesa.js, 8.15)
  const desert = REGIONAL ? paintDesert3(L, W, H) : null;   // (Copper Gulch's and Dusty Hollow's districts: shared/world3-desert.js, 8.18)
  const water = REGIONAL ? paintWater3(L, W, H) : null;   // (H46, 8.21: Kestrel Lake's island - shared/world3-water.js)
  const west = REGIONAL ? paintWest3(L, W, H) : null;   // (Egret Point's district: shared/world3-west.js, 8.20)
  const city = W === CITY_FRAME[0] && H === CITY_FRAME[1] ? paintCity3(L, W, H, { 26: [PORT_WESTPORT.rect] }) : null;   // (v3b: the city's districts - world3-city.js; Port Westport takes the container quays' rect)
  const pieces = worldPieces();
  const byDist = new Int16Array(256).fill(-1);
  for (const p of pieces) if (p.ids) for (const d of p.ids) byDist[d] = p.k;
  const small = pieces.filter((p) => !p.ids);
  // today's tile -> its piece: by today's district there, else the small island whose rectangle holds it; null on
  // today's water (placeLine: a road's point there takes its neighbours' piece), NONE on land no piece builds
  const pieceAt = (x, y) => {
    const tx = Math.floor(x), ty = Math.floor(y);
    if (!(tx >= 0 && ty >= 0 && tx < W0 && ty < H0)) return NONE;
    const i = ty * W0 + tx;
    if (!tLand[i]) return null;
    const k = byDist[tDist[i]];
    if (k >= 0) return pieces[k];
    for (const p of small) if (tx >= p.rect[0] && ty >= p.rect[1] && tx < p.rect[2] && ty < p.rect[3]) return p;
    return NONE;
  };
  // (a position on today's water - a pier, a spot by the shore - takes the piece of the nearest land within 8 tiles)
  const pick = (x, y) => { const p = pick0(x, y); return p === NONE ? (REGIONAL && movedAt(x, y)) || NONE : p; };   // (H44, 8.19: the wild land's nature sites moved whole - world3-wild.js MOVED)
  const pick0 = (x, y) => {
    const p = pieceAt(x, y);
    if (p) return p;
    for (let r = 1; r <= 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += (Math.abs(dy) === r ? 1 : 2 * r)) { const q = pieceAt(x + dx, y + dy); if (q) return q; }
    return NONE;
  };
  // a line laid in today's coordinates (px), placed point by point by its piece; a point over today's water takes the
  // piece of the point before it, else after it (a bridge's deck goes with its shore). p.pc: the piece's index.
  const placeLine = (pts, seen) => {
    const pc = pts.map((p) => (seen.has(p) ? undefined : pieceAt(p.x / TILE, p.y / TILE)));
    for (let j = 1; j < pts.length; j++) if (pc[j] === null && pc[j - 1]) pc[j] = pc[j - 1];
    for (let j = pts.length - 1; j--;) if (pc[j] === null && pc[j + 1]) pc[j] = pc[j + 1];
    pts.forEach((p, j) => {
      const q = pc[j] === null ? NONE : pc[j];
      if (!q) return;   // (placed already)
      seen.add(p);
      p.x = (q.at[0] + (p.x / TILE - q.from[0]) * q.s) * TILE; p.y = (q.at[1] + (p.y / TILE - q.from[1]) * q.s) * TILE;
      p.pc = q.k;
    });
  };
  // the terrain class of a frame tile: a piece's tile reads today's picture back (f: today's x, y -> class), the
  // mainland's its class in the land layer
  const cls = (tx, ty, f) => {
    if (!(tx >= 0 && ty >= 0 && tx < W && ty < H)) return 0;
    const i = ty * W + tx, d = L.dist[i], k = byDist[d];
    const p = k >= 0 ? pieces[k] : d < 47 ? small.find((q) => tx >= q.rect[0] + q.dx && ty >= q.rect[1] + q.dy && tx < q.rect[2] + q.dx && ty < q.rect[3] + q.dy) : null;
    if (p) return f(Math.floor(p.from[0] + (tx - p.at[0]) / p.s), Math.floor(p.from[1] + (ty - p.at[1]) / p.s));
    return CLS[L.terrain[i]] ?? 1;
  };
  const base = pieces.find((p) => p.key === 'metro') || NONE;   // (World v3b: no pieces - today's world goes off the frame)
  const built = new Set();
  let keep = null;   // (the room along the skeleton's lines: world3-biomes.js skeletonRoom)
  const metro = ISLANDS.find((I) => I.key === 'metro') || ISLANDS.find((I) => I.key === 'big');   // (World v3b: the big Gulf Island)
  const box = [W, H, 0, 0];
  for (const [x, y] of metro.poly) { box[0] = Math.min(box[0], x - 40); box[1] = Math.min(box[1], y - 40); box[2] = Math.max(box[2], x + 40); box[3] = Math.max(box[3], y + 40); }
  // the main line's loops for the generator (the crossings that couldn't be squared carried under their roads), the
  // stations' car parks and forecourts on the tiles before the blocks are cut (shared/world3-stations.js)
  const stationsOnTiles = (m) => {
    const loops = mainLineLoops(m);
    if (m.world3) { m.world3.underpasses = underpassLeft(m, loops, m.world3.squared && m.world3.squared.left); m.world3.stationLots = stampStations3(m); }
    return loops;
  };
  const o = {
    ...(city ? { parks: CITY_PARKS, airports: [CITY_AIRPORT], seedOf: (d) => CITY_SEEDS[d], spotOf: (sp) => ({ 'Metro Museum of Art': CITY_SPOTS.museum, 'The Playhouse': CITY_SPOTS.playhouse })[sp.names && sp.names[0]] || null } : {}),   // (v3b: the park, the stadium and the airport at their v3b spots; each district's heart - world3-city.js)
    world: { spawn: [3248, 1600], pick, base, placeLine, cls, pieces, dist: REGIONAL ? wildDist : (d) => d, farm: (m, rand, G) => { if (REGIONAL && m.world3?.wild) m.world3.wild.farmBuilt = wildFarm3(m, rand, G); } },   // (H51: Dry Creek's farm - map.js buildFarm's hook)   // (dist: today's wild districts' v3 regions, for the moved nature sites - 8.19)
    place: base,
    islandAt: [],
    noRail: true,     // (the railway is the skeleton's main line now)
    ownRiver: true,   // (the inland water is the land's)
    box,              // (map.js's coast drives reach Metro City's new east shore)
    quays: QUAYS ? [{ name: 'Port Westport', rect: PORT_WESTPORT.rect, faces: PORT_WESTPORT.faces, freight: 'Westport Freight' }] : [],   // (World v3b: the city generator lays the port - QUAYS off until it does)
    land(land, m) {
      if (m.w !== W || m.h !== H) throw new Error(`world3: the frame must be the land's (${W} x ${H})`);
      for (let i = 0; i < N; i++) { land[i] = L.land[i]; if (L.land[i]) built.add(L.dist[i]); }
      // inland water is river water (shallow, fresh: the Long Reach, the lakes, the streams, the canal); the canal's
      // within 12 tiles of the open sea is the sea's, and so is what that leaves of it apart from its body (8.4)
      let cx0 = W, cy0 = H, cx1 = 0, cy1 = 0;
      for (let i = 0; i < N; i++) {
        const w = L.water[i];
        if (w !== WATER3.CANAL && w !== WATER3.RIVER && w !== WATER3.LAKE && w !== WATER3.STREAM) continue;
        m.river[i] = 1;
        if (w === WATER3.CANAL) { const x = i % W, y = (i / W) | 0; if (x < cx0) cx0 = x; if (y < cy0) cy0 = y; if (x >= cx1) cx1 = x + 1; if (y >= cy1) cy1 = y + 1; }
      }
      if (cx1 > cx0) {
        const BW = cx1 - cx0 + 2, BH = cy1 - cy0 + 2, bx = cx0 - 1, by = cy0 - 1;
        const canal = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m.river[y * W + x] === 1 && L.water[y * W + x] === WATER3.CANAL;
        const dd = new Int16Array(BW * BH).fill(-1), q = [];
        for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) {
          if (!canal(x, y)) continue;
          for (const [ax, ay] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const w = L.water[ay * W + ax]; if (w === WATER3.SEA || w === WATER3.DEEP) { dd[(y - by) * BW + x - bx] = 0; q.push([x, y]); break; } }
        }
        for (let h = 0; h < q.length; h++) {
          const [x, y] = q[h], d = dd[(y - by) * BW + x - bx];
          if (d >= 12) continue;
          for (const [ax, ay] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const j = (ay - by) * BW + ax - bx; if (canal(ax, ay) && dd[j] < 0) { dd[j] = d + 1; q.push([ax, ay]); } }
        }
        for (const [x, y] of q) m.river[y * W + x] = 0;
        const comp = new Int32Array(BW * BH).fill(-1), sizes = [];
        for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) {
          if (!canal(x, y) || comp[(y - by) * BW + x - bx] >= 0) continue;
          const c = sizes.length, st = [[x, y]];
          comp[(y - by) * BW + x - bx] = c; let n = 0;
          while (st.length) { const [px, py] = st.pop(); n++; for (const [ax, ay] of [[px - 1, py], [px + 1, py], [px, py - 1], [px, py + 1]]) { const j = (ay - by) * BW + ax - bx; if (canal(ax, ay) && comp[j] < 0) { comp[j] = c; st.push([ax, ay]); } } }
          sizes.push(n);
        }
        const body = sizes.indexOf(Math.max(...sizes, 0));
        for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) if (canal(x, y) && comp[(y - by) * BW + x - bx] !== body) m.river[y * W + x] = 0;
      }
    },
    zones(m) { for (let i = 0; i < N; i++) if (m.land[i]) m.zone[i] = L.zone[i]; },   // (the mainland's 11-18: shared/world3-land.js ZONES3)
    dists(m) {
      for (let i = 0; i < N; i++) {
        if (!m.land[i]) continue;
        const d = L.dist[i];
        m.dist[i] = d;
        if (d >= 47 && L.terrain[i] === TERRAIN3.SAND) m.tiles[i] = T.SAND;   // (the mainland's beaches)
      }
      keep = skeletonRoom(W, H);
      Object.defineProperty(m, '_keep3', { value: keep, configurable: true });   // (for the nature sites: naturesites.js; not sent)
      m.world3biomes = { ground: groundOf3(m, L, keep) };   // (the biomes' ground: world3-biomes.js)
    },
    // the biomes' dressing (world3-biomes.js; buildWilds leaves those districts to it, Highland Woods' pines are its
    // redwoodGroves'), and at the end the terrain classes at the v3 frame for the renderer and the wildlife
    dressed: dressedBy3,
    pine: pineAt3(L, W),
    unbuilt: new Set([52]),   // (the Sandpiper Coast: no streets yet; Northshore's beach towns (54) are built - world3-beach.js, 8.14)
    dress(m, H2) { const strips = () => { if (W === CITY_FRAME[0] && H === CITY_FRAME[1]) { m.world3.airstrips = buildAirstrips3(m, H2); m.world3.sarHqs = buildSarHqs3(m, H2); m.world3.sarHq = m.world3.sarHqs[0] || null; } };   // (and the Search & Rescue HQs: the airport's field's, the wild land's - world3-sarhq.js)   // (v3b's airstrips: after the biomes' dressing, which they clear off their ground)
      if (!REGIONAL) { m.world3biomes.dress = dress3(m, L, keep, H2); strips(); return; } if (m.world3?.west) m.world3.west.built = buildWest(m, H2.addProp); if (m.world3 && W === CITY_FRAME[0] && H === CITY_FRAME[1]) m.world3.north = buildNorth(m, H2.addProp); if (m.world3?.mesa) m.world3.mesa.built = buildMesa(m, H2.addProp); if (m.world3?.desert) m.world3.desert.built = buildDesert(m, H2.addProp); if (m.world3) m.world3.water = { painted: water, ...buildWater3(m, H2.addProp) }; if (m.world3) m.world3.relief = buildRelief3(m, L, H2.addProp); m.world3biomes.dress = dress3(m, L, keep, H2); strips(); },   // (8.20: Egret Point, the lights, the falls - world3-west.js; 8.18: the mine, Dusty Hollow, the dam - world3-desert.js; 8.21: Prison Island, the lock, Kestrel Lake - world3-water.js; Lucky Mesa's resorts - world3-mesa.js, 8.15)
    done(m, H3) {
      if (!REGIONAL) {
        const old = m.terrainCls; terrain3(m, (tx, ty) => { const c = cls(tx, ty, (x, y) => terrainAt(old.cls, old.cw, x, y)); return c === 4 && L.dist[ty * W + tx] === 48 && peakHeight(tx, ty) >= SNOW_LINE ? SNOW_CLS : c; });
        m.world3.housesMoved = seatStationHouses(m);
        if (H3) m.world3.railCleared = clearRailDressing(m, H3.removeProps);
        m.world3.ferries = buildFerries3(m, H3);
        return;
      }
      m.world3.mouths = { ramps: openRamps(m, H3 && H3.removeProps), streets: underStreets(m) }; m.world3.mouths.hills = mouthHills(m, H3 && H3.removeProps);   // (the main line's mouths where the ground over it begins: an underpass's ramps open to its road's verge, a run under a street over its paving - world3-stations.js, 12-04)
      m.world3.towns.built = townsDone(m);   // (the towns' gas stations and bus stops: world3-towns.js, 8.13)
      m.world3.towns.models = townModels(m, H3);   // (H40, 8.13.2: the towns' own buildings, their yards, the boardwalk's rails, benches and lamps, the pier's end: world3-towns.js)
      if (m.world3.mesa) m.world3.mesa.done = mesaDone(m);   // (Lucky Mesa's gas station, bus stop and summary: world3-mesa.js, 8.15)
      if (m.world3.desert) m.world3.desert.done = desertDone(m);   // (8.18: the assay office's counter, the summary: world3-desert.js)
      if (m.world3.west) m.world3.west.done = westDone(m);   // (8.20: Egret Point, the raceway's race, the summary: world3-west.js)
      if (m.world3.wild) m.world3.wild = wildDone(m, m.world3.wild);   // (8.19: what was built on the wild land's lots: world3-wild.js)
      // (Granite Peaks by hand: no snow on the designed places up there - the Ridge Trail Hunting Camp, the fire lookout,
      // the mines' yards, the observatory: a thawed round each one's box, 8 tiles out - world3-peaks.js THAW)
      const thaw = (m.landmarks || []).filter((l) => THAW.has(l.type)).map((l) => [(l.x + l.w / 2) / TILE, (l.y + l.h / 2) / TILE, Math.max(l.w, l.h) / 2 / TILE + 8]);
      const thawed = (tx, ty) => thaw.some(([x, y, r]) => (tx - x) * (tx - x) + (ty - y) * (ty - y) < r * r);
      const old = m.terrainCls; terrain3(m, (tx, ty) => { const c = cls(tx, ty, (x, y) => terrainAt(old.cls, old.cw, x, y)); return c === 4 && L.dist[ty * W + tx] === 48 && peakHeight(tx, ty) >= SNOW_LINE && !thawed(tx, ty) ? SNOW_CLS : c; });
      // (no tree on the snowfields: a roadside stop's picnic tree, a grove's edge - whatever a pass planted above the
      // snow line in Granite Peaks goes)
      if (H3) {
        const snow = new Set();
        for (const p of m.props) {
          if (p.t !== 'tree_a' && p.t !== 'tree_b' && p.t !== 'redwood') continue;
          const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
          if (tx >= 0 && ty >= 0 && tx < W && ty < H && L.dist[ty * W + tx] === 48 && peakHeight(tx, ty) >= SNOW_LINE) snow.add(p.x + ',' + p.y);
        }
        if (snow.size) H3.removeProps(m, (x, y) => snow.has(x + ',' + y));
        m.world3.snowTrees = snow.size;
      }
      m.world3.el = elFurniture(m, H3 && H3.removeProps);   // (2026-10-17: the El over Trestle Street - its piers, its station's stairs)
      m.world3.housesMoved = seatStationHouses(m);   // (8.14: each station's house on open ground)
      if (H3 && city && H3.addProp) m.world3.stationAtms = stationAtms3(m, H3);   // (v3b: an ATM by every station and gas station - world3-shops.js)
      if (H3) { m.world3.railCleared = clearRailDressing(m, H3.removeProps); clearBeachFront(m, H3.removeProps); }   // (8.14: no tree over the main line or a platform; the promenade and car parks clear)
      m.world3.ferries = buildFerries3(m, H3);   // (H42, 8.17: the ferries' piers, terminals, ramps and pontoons where each route calls: world3-ferries.js)
      waterDone(m, H3);   // (H46, 8.21: the boat rental at Kestrel Lake, the quays at the River Water Bus's stops, the prison's harbour: world3-water.js)
      m.world3.marsh = buildMarshBoardwalk3(m, H3 && H3.removeProps);   // (Nature-C3, 2026-10-20: the Egret Marsh Boardwalk - world3-marsh.js)
      // (a place held in the list: the mitred walk is a thing shorter than the one before it, and a thing's number is in the drawn
      // world - one place here, one after the knees below, and every later thing keeps the number it had: 12-30, 18,000 of them)
      const hold = (tx, ty) => m.props.push({ t: 'painted', x: tx * TILE, y: ty * TILE });
      if (city) hold(1000, 2513);
      m.world3.banks = riverBanks3(m);   // (the nature program, 2026-10-20: the rivers' gravel bars, cut banks and green banks - world3-banks.js)
      m.world3.waterBodies = waterBodies3(m);   // (2026-10-18, the water upgrade: which water is a creek, a river, a lake, a pond or the marsh, which way each channel runs - m.waters, m.lake: world3-waterbodies.js)
      m.world3.kestrel = kestrelByHand3(m, H3);   // (Kestrel Lake by hand: the south shore's bays and points, Kestrel Beach - world3-kestrel.js)
      m.world3.outlets = waterOutlets3(m, H3);   // (every waterway to the sea: a channel stopping a few tiles short of it cut through, a road over the gap a bridge - the owner, 10-21: world3-outlets.js)
      m.world3.estuaries = estuaries3(m, H3, (i) => L.water[i] === WATER3.SEA || L.water[i] === WATER3.DEEP);   // (every river's mouth at the sea opens out: the channel widening over its last stretch, cut on through the beach into the sea, sand up its banks - the owner, 10-22: world3-estuary.js)
      m.world3.farmPonds = farmPonds3(m, H3);   // (Willow Valley's farm ponds: jetties, rowboats, windmill pumps - world3-farmponds.js)
      m.world3.verges = vergesByHand3(m, H3);   // (Willow Valley's countryside: green banks between the fields and the rivers, the power lines along the county roads - world3-verges.js)
      m.world3.countyRoads = countyRoads3(m, H3);   // (the nature showcase's SC3-E: the wheat county road and its kit along the valley's roads - world3-countyroad.js)
      m.world3.trails = buildTrails3(m, H3);   // (the nature program, 2026-10-20: Highland Woods' trails, their furniture, the glades and the fire lookout - world3-trails.js)
      m.world3.dirt = buildDirt3(m, H3);   // (the nature program, 2026-10-20, Nature-C1: the Red Rock MX Park - world3-dirt.js)
      m.world3.caves = buildCaves3(m, H3);   // (Nature-B1, B2: the Redwood Caverns - their ways in behind Redwood Creek Falls and at Redwood Cove, the plan underground: world3-caves.js)
      m.world3.rapids = rapidsAndPockets3(m);   // (rivers part 2, 2026-10-20: the rapids where the land falls fast, the calm pockets below them and in the bends - world3-rapids.js; after the trails' and the caves' bridges and docks)
      m.world3.clearings = buildClearings3(m, H3);   // (Highland Woods by hand, part 2: the deer meadows, stump clearings and windfalls - world3-clearings.js)
      m.world3.peaks = buildPeaks3(m, H3);   // (Granite Peaks by hand, part 1: the alpine meadows, the stone hut and its spring, the summits' cairns, the Summit Trail - world3-peaks.js)
      m.world3.tarn = tarnByHand3(m, H3);   // (Granite Peaks by hand, part 2: Summit Tarn's shore, beach and camp; Eagle Crag - world3-tarn.js)
      m.world3.coast = coastByHand3(m, H3);   // (the coasts by hand, part 1: North Cape's tidepool shelf, its blowhole and seal rock; Redwood Cove dug back into the woods, its horn's tidepools - world3-coast.js)
      m.world3.stacks = stacksApart3(m, H3);   // (no three sea stacks in a line, each its own size: world3-coast.js, 11-25)
      m.world3.knees = marshKnees3(m, H3);   // (knees along the marsh's water's edge: world3-coast.js, 11-25)
      if (city) hold(996, 2504);   // (one knee stood where the walk is now)
      m.world3.tropic = tropic3(m, H3);   // (the nature showcase, 2026-10-31: Coral Cay's wild east lobe after the owner's NA1-E and SC3-H - its black-rock spine and falls, the inner lagoon, the mangrove inlet, the beach bar, Macaw Cove, the islet - and the kit on Wreck Beach and Tiki Point: world3-tropic.js)
      m.world3.beachCamps = beachCamps3(m, H3);   // (secluded camps on the wild coasts' beaches, the few most out of the way - world3-camps.js)
      m.world3.mirage = mirageByHand3(m, H3);   // (the desert by hand, part 1: Mirage Lake's rim, its green belt and palms, its white beach and jetty - world3-mirage.js)
      m.world3.ledges = ledgeFalls3(m, H3);   // (the falls chain, part 2: the ledge falls at the top of four steep reaches, their plunge pools and viewpoints - world3-ledgefalls.js)
      m.world3.woodsLake = woodsLake3(m, H3);
      m.world3.driveTree = driveTree3(m, H3);   // (Giant's Gate, the drive-through redwood on its dirt lane - world3-drivetree.js)   // (Highland Woods by hand, part 3: Silver Thread Lake's shore, islets and boathouse - world3-woodslake.js)
      m.world3.stockTanks = stockTanks3(m, H3);   // (the desert's windmills and stock tanks out on the range, a two-rut track out to each - world3-stocktanks.js)
      m.world3.riverRun = riverRun3(m, H3);   // (the Redwood River Run: the kayak hire's put-in in the woods, the take-out above the bay - world3-riverrun.js)
      m.world3.edges = wildEdges3(m, H3);   // (the wild districts' tile-stepped borders meander: the valley and the desert, the tree line, the woods and the valley - world3-edges.js)
      m.world3.roadside = desertRoadside3(m, H3);   // (the desert's roads: white delineator posts with red reflectors along their shoulders - world3-roadside.js; after the edges meander, so a post's district is the one it stands in)
      m.world3.compound = desertCompound3(m, H3);   // (the Syndicate's compound out in the desert, not in Highland Woods - the owner, 10-16: world3-compound.js)
      m.world3.desertWaters = desertWaters3(m, H3);   // (the desert's waters: tinajas in the slickrock at the cliffs' feet, seep pools in the dam's dry wash - world3-tinajas.js)
      m.world3.redwoods = redwoodsByHand3(m, H3);   // (the nature showcase: Redwood Creek Falls, Hidden Pool and the Giants Loop by the owner's concepts, their kit spread to the woods' other falls, glades and trails - world3-redwoods.js)
      m.world3.woodsCreeks = woodsCreeks3(m, H3);   // (the redwood overhaul, 11-24: a creek laid by the land's own heights, its riffles, pools and stepping stones - world3-creeks.js)
      m.world3.peakCreeks = peakCreeks3(m, H3);   // (the mountains' streams and tarns by the creeks' rule, Summit Tarn's outflow run on down - world3-creeks.js CREEKS3.alp, 11-25)
      m.world3.redrock = desertKit3(m, H3);   // (the red rock desert by hand - the nature showcase, 10-31: every tinaja a waterhole in a dry wash, the trailhead on the highway, the pull-offs, the Red Rock Trail's start, Mirage Camp and the arch dressed from the kit - redrock.js)
      m.world3.redwoodThin = thinRedwoods3(m, H3);   // (the art pass, 11-24: no redwood's trunk right behind another's - world3-redwoods.js)
      m.world3.hollows = hollowGiants3(m);   // (NS1-A's hollow trunk: one old giant in twenty-five carries a fire hollow at its foot - world3-redwoods.js, 11-25)
      m.world3.wayside = buildWayside3(m, H3);   // (the art pass, 11-24: the woods' and the meadows' found places - ruins, an oak with a bench, a fire ring, a dry-stone wall and its gate, an oak with a swing: world3-wayside.js; after every place made by hand)
      m.world3.fallsView = fallsInView3(m, H3);   // (the falls chain, part 1: no tree standing where it would hide a fall - world3-falls.js)
      m.world3.fallsFeet = fallsFeet3(m, H3);   // (the falls chain, part 2: a fall lands in water, not on a strip of bank - world3-falls.js, 11-25)
      m.world3.deadfall = deadfall3(m, H3);   // (the woods' fallen logs by rule - the world had 13 wild ones: world3-deadfall.js, 11-25)
      m.world3.rootCaves = rootCaves3(m, H3);   // (NS1-A's root cave: a fallen giant's root mass with a dark way in, a few to the grove - world3-redwoods.js, 11-25)
      m.world3.forageSight = forageInSight3(m);   // (...and the woods' finds moved where you can see them)
      m.world3.footbridges = footbridges3(m, H3);   // (the redwood overhaul, 11-24: every footbridge decked, on its banks, met by its path and in sight - world3-footbridges.js)
      m.world3.wrecks = sunkenWrecks3(m);   // (sunken boats on the bed where the water's clear: rowboats in the lakes, a skiff and a sloop in the sea's shallows - world3-wrecks.js)
      m.world3.showers = outdoorShowers3(m, H3);   // (nat5: an outdoor shower on every public beach, a shower block at each campground, showers by the pools - world3-showers.js)
      m.world3.concepts = conceptPieces3(m, H3);   // (the concept sweep, 11-29: a highway rest area, the campgrounds' campfire circles and bear boxes, a substation by each wind and solar farm, a headframe at each mine - world3-concepts.js)
      m.world3.farmYards = farmYards3(m, H3);   // (a track to the road, a tractor, a kitchen garden at every farmstead - the check list's farm yards: world3-farmyards.js)
      m.world3.mansions = moreMansions3(m);   // (the finest villa of each rich district a mansion too - the owner, 10-16: "More than one mansion": world3-mansions.js)
      if (H3 && city) m.world3.greens = streetGreens3(m, H3);   // (notes 2: the street trees off the signs, and not palms everywhere - world3-greens.js)
      if (city) m.world3.kerbBays = kerbBays3(m, (tx, ty) => !!handPlanAt(tx, ty));   // (notes 2: the parked cars' bays along those streets' kerbs - world3-kerbs.js)
      if (city) m.world3.homesSouth = homesSouth3(m, H3);   // (homes face south, 11-30: a planned north front's door settled on its south wall - world3-homesouth.js; before the door paths)
      if (city) m.world3.doorPaths = doorPaths3(m, H3 || {});   // (a paved path from every door on the lawn out to the pavement - the owner, 11-16: "they just sit on grass": world3-doorpaths.js)
      if (H3 && city) m.world3.clutter = clearClutter3(m, H3);   // (v3b: nothing blocking on the streets, the pavements, the tracks, the doors - world3-clutter.js)
      m.world3.skateSolids = skateSolids3(m);   // (the skate parks' ledges, boxes, rails and benches solid on foot - the owner, 11-14: world3-skatesolids.js)
      m.world3.tidy = tidyProps3(m);
      if (H3 && city) m.world3.homePaths = clearHomePaths3(m, H3.removeProps);   // (no plant over a house's path, drive or door step - the owner, 11-14: world3-tidy.js)   // (last: nothing that needs dry ground left standing in the water, no fence run across a road - world3-tidy.js)
      m.world3.footDecks = footDecks3(m);   // (12-01: every footbridge as wide as the tiles it carries, no bridge tile beside one with no deck over it - world3-footdecks.js; before the fences are read)
      if (city) m.world3.fenceGaps = fenceGaps3(m);   // (then: the fences people can't walk through - shared/fences.js - leave every door, gate and path open: world3-fencegaps.js)
      if (city) m.world3.fenceExits = fenceExits3(m);   // (and every fenced place people go into - a court, a pitch, a dog run, a garden, a pier - a way out on two sides, near the corners: world3-fenceexits.js)
      if (city) m.world3.sightlines = sightlines3(m);   // (no tree's crown over a door, a standing sign, a chess table, an ATM, a bus stop - the owner, 11-06: world3-greens.js)
      m.world3.redwoodThin2 = thinRedwoods3(m, H3);   // (once more, last of all the props' passes - the hollows, the falls' views, the root caves, the footbridges move or swap a trunk: the eight that stood behind another again, 12-05; the owner's word for this world update 12-18)
      lotPoisLast(m);   // (last: Southside's lot shops' POIs at the end of the list, so no other place's number moves - world3-lots.js)
      if (H3 && city) m.world3.parkWest = parkWest3(m, H3);   // (then: the city's arrival by Greenfield Park - its used lot, its alley, its shops - all at the ends of the lists: world3-firstcars.js)
      m.world3.arrivals = arrivalLines3(m, H3);   // (last: the new players' arrival lines beside four stations, on ground nothing else uses - world3-arrivals.js)
      if (H3 && city) m.world3.firstCars = firstCars3(m, H3);   // (and by the other three: a small used lot and a back alley each - world3-firstcars.js)
      if (city) { m.world3.towers = towers3(m); Object.defineProperty(m.world3, 'open', { value: openBlocks3(m, H3), enumerable: false }); delete m.homeLanes; if (H3) m.world3.towers.greens = streetGreens3(m, H3); }   // (then the big plain footprints opened up: buildings of their own with walkable alleys, lanes and courtyards between - their new buildings after the towers' parts: world3-openblocks.js)   // (the very last building: the big plain towers split into a tower, wings, podiums of shops, a back block - their new parts at the end of the list, so no other building's number moves: world3-towers.js; then the street trees kept off the slimmer towers' and the new shops' signs again - world3-greens.js)
      if (city) m.world3.sightlinesLate = sightlines3(m);   // (and again, for what came after the first pass: the park block's and the used lots' trees and boards, the split towers' new parts and their shops' street trees - nothing earlier moves again, as it hides nothing now)
      if (city) m.world3.jobCenter = jobCenter3(m, H3);   // (then the Employment Center by Park East Tower, across from the park: its building, places and walk-in at the very end of their lists - world3-jobcenter.js)
      if (city) m.world3.lateLots = lateLots3(m, H3);   // (then the fronts the craft pass adds to districts already laid - Lantern Lane's shophouses - at the very ends of the lists, after everything else that numbers a building or a place: world3-hand.js)
      m.world3.festoons = hangLights3(m, H3);   // (last of the lights: every run of bistro bulbs or lanterns made fast at both ends, slack, over people's heads - the owner, 11-16: shared/festoon.js)
      m.world3.lowByPlatforms = lowByPlatforms(m);
      if (city) m.world3.atmsSeated = seatAtms3(m, H3);   // (last: every ATM set into a front wall or inside, none left standing on its own - the owner, 11-14: world3-shops.js)
      if (city && H3) m.world3.steps = clearSteps3(m, H3);   // (the step out of every door clear of furniture and trees - the owner, 12-02: world3-clutter.js)
      if (city) m.world3.walks = clearWalks3(m);   // (last of the planting: no tree, shrub, hedge or pot out on a sidewalk, a road or a lot - the owner, 11-17, the audit's plantOnWalk: world3-walks.js)
      m.world3.strayBags = strayBags3(m);   // (bin bags only by a bin or in the rough districts - DECISIONS 10-10, the audit's binBags: world3-tidy.js)
      m.world3.binBags = binBags3(m, H3);   // (and a few piled beside some bins in the rough districts - the owner, 11-23: world3-tidy.js)
      m.world3.northBoards = northDoorBoards3(m, H3);   // (an A-board out in front of a walk-in that opens north - the owner, 11-23: world3-tidy.js)
      m.world3.lowBeforeCasinos = lowBeforeCasinos3(m);   // (nothing drawn over a casino's floor from in front of it - the audit's interiorOverlap: world3-tidy.js)
      m.world3.boatsAfloat = boatsAfloat3(m);   // (every canoe and rowboat a real boat in the water beside where it lay - the owner, 11-17, the audit's deadBoat: world3-boats.js)
      m.world3.railTrim = railTrim3(m);   // (no railing or fence out over open water - the audit's railOverWater: world3-railtrim.js)
      m.world3.badBays = badBays3(m);   // (no parking space whose car would stand on a pavement, a lawn or a pier - the audit's parked: parkcheck.js)
      m.world3.laneBays = laneBays3(m);   // (nor one in a traffic lane - Consolidated Freight's trucks out on the boulevard: the road review, 12-12, world3-lanes.js)
      m.world3.farmsOffBeach = farmsOffBeach3(m);   // (the farms back from the beach - the owner, 11-22 16:45: world3-croptidy.js)
      m.world3.stripsOffShore = stripsOffShore3(m);   // (the art pass, 11-24: no planted row on the sand or at the sea's edge - world3-croptidy.js)
      m.world3.cropScraps = cropScraps3(m);   // (no stray crop scrap in a town or by a beach - the audit's cropInTown: world3-croptidy.js)
      m.world3.frontNames = frontNames3(m);   // (a shop's sign names what's behind it - the audit's frontNames: world3-signfix.js)
      m.world3.flatDoors = flatDoors3(m);   // (a flat over a shop: its own door in a pier at the end of the front, the home's spot at it - the audit's lobbyDoor: world3-flatdoors.js)
      m.world3.festoonThin = festoonThin3(m);   // (no curtain of hanging lights - the audit's festoonDensity: world3-festoons.js)
      m.world3.deckRoots = deckRoots3(m);   // (a pier's root on dry land, no sliver of sea on the grass - the audit's beachWater: world3-deckroots.js)
      m.world3.plazaFill = plazaFill3(m, H3);   // (no oversized empty plazas - the audit's bigEmptyPlaza: world3-plazafill.js)
      if (city) m.world3.forecourts = forecourts3(m, H3);   // (then the bands of bare paving it leaves - a tower's forecourt, a block's margin - planted in panels between walks: the craft pass, world3-forecourts.js)
      m.world3.streetLife = streetLife3(m);   // (and people outside the bars, the diners and the cafes of every district that had none stood there: the craft pass's "NPC life per district", world3-streetlife.js)
      if (city) m.world3.sightlinesLast = sightlines3(m);   // (and last, after the walks were cleared and the plazas planted: a tree moved off a walk may stand over a door - the visibility audit, test/visaudit.test.js)
      m.world3.doorSteps = clearDoorSteps3(m, H3.WALK_IN);   // (nothing solid on a door's step or just out past it - the owner, 11-23: the market hall's door behind a planter; the lint's doorBlocked: world3-doorsteps.js)
      m.world3.wireEnds = wireEnds3(m);   // (no phone wire ending in the air where its pole was moved or dropped - the owner's note: world3-tidy.js)
      m.world3.phoneBoxes = phoneBoxes3(m);   // (a phone box against a shop's wall steps out to the kerb, out of the name board: world3-tidy.js)
      m.world3.sewers = buildSewers3(m, H3);   // (the sewers as a network, 12-15: the mains joined, the outfall on the beach by the bridge, a mine's drain - world3-sewers.js; after everything that clears or plants a prop)
      if (m.world3.farmYards && m.world3.farmYards.spots) { (m.parking ||= []).push(...m.world3.farmYards.spots); delete m.world3.farmYards.spots; }   // (the farms' tractors: parking spots after every spot there was - the kerbs' bays above among them)
      if (city) m.world3.fenceGapsLate = fenceGaps3(m);   // (the fences' gates again, for the drives and paths laid after the first pass - Park West Motors' drive shut by Greenfield Park's railings, the owner 12-04: world3-fencegaps.js; before the pumps, last on the list)
      m.world3.pumps = pumpProps3(m);   // (last: every filling station's pump a prop - its solid its own - at the end of the list: they go up, server props.js)   // (then: the buildings just south of a platform drawn low, its roof off the platform - the owner, 11-06: world3-rail.js)
      if (city) m.world3.arenas = matchSites3(m, H3);   // (quick play's arenas - the owner, 12-24: "custom made areas with level design specific to the quick games" - out on the Sandpiper Coast's empty plain, each copy a place of its own: world3-arenas.js; the last of all, after the pumps - what grew there cleared where it stands, its own props at the end of the list, so no other prop's number moves)
      if (city) m.world3.titleHomes = titleHomes3(m, H3);   // (last of all: the homes the titles' tiers give - the owner, 12-27: "put them in logical areas that support the play style of the different titles" - their buildings, homes, places and props at the very ends of their lists: world3-titlehomes.js)
      m.world3.clearRooms = clearRooms3(m);   // (no street lamp, bench or pool left standing in a room built over them: world3-tidy.js)
      if (city) m.world3.homePads = homePads3(m, H3);   // (a helipad on each mansion's lawn - the owner, 12-26: world3-homepads.js)
      if (city) m.world3.strangers = strangers3(m, H3);   // (a stone, an easel, a chair on the pier: world3-strangers.js)
      if (city) m.world3.bankCams = bankCameras3(m);   // (two street cameras to a bank, at the end of their list: world3-bankcams.js)
    },
    // (v3b: shops, the stores and ATMs where you need them - world3-shops.js; map.js calls it after the street ATMs)
    pavement: city ? PAVEMENT3 : null,   // (v3b: the pavements' inner ring, street furniture only - map.js buildStreetProps)
    clinics: city ? (m) => { m.world3.southOnly = southOnly3(m); m.world3.clinics = clinics3(m); m.world3.precincts = precincts3(m); } : null,   // (and a police station on the islands with none: precincts3)   // (a clinic where a region has none near: world3-medics.js; POSTS3 with the shops)
    shops: city ? (m, H2) => { const s = shops3(m, H2); delete s.list; m.world3.shops = s; } : null,   // (the new places themselves: POIs with own: 1)
    lots: city ? (m, H2) => { m.world3.lots = lots3(m, H2); } : null,   // (after the plain blocks are cut: Southside's shops and sheds - world3-lots.js)
    // a planned business is built when its district is (Westport Freight's: Port Westport's new ground) - and not by a
    // handcrafted district's plan, which places its own
    special: (sp) => built.has(sp.d) && !DROP_SPECIALS3.has(sp.names[0]) && !(city && HAND_PLANS.some((P) => P.d === sp.d && P.specials.includes(sp.names[0]))),
    // the handcrafted districts (shared/world3-hand.js): laid before the blocks are found; their pavements dressed by hand
    ...(city ? { hand: (m, api) => { const had = new Set(m.props), hadB = new Set(m.buildings); m.world3hand = buildHand(m, api); handLaid(m, had, hadB); }, handAt: (tx, ty) => !!handPlanAt(tx, ty), ownLamps: (tx, ty) => !!handPlanAt(tx, ty)?.lamps } : {}),
    specials: REGIONAL ? [...TOWN_SPECIALS, ...MESA_SPECIALS, ...DESERT_SPECIALS] : [],   // (the towns' clinics, sheriffs, stores and places: world3-towns.js)
    styles: REGIONAL ? { ...TOWN_STYLES, ...MESA_STYLES, ...DESERT_STYLES, ...(city ? NORTH_STYLES : {}) } : {},   // (the towns' own building styles and the beach towns' sparser one, by district: world3-towns.js, 8.13.1)
    tunnels: (m) => roadTunnels(m),
    roadEnds: squareEnds3, noGore: noGore3,   // (the road review, 12-12: a highway's stub at a ramp junction ends square; no gore where a ramp crosses its road)
    liftRamps: (m) => { let n = 0; for (let k = 0, l; k < 3 && (l = liftRampsOverStreets(m).length); k++) n += l; if (m.world3) { m.world3.rampsLifted = n; m.world3.climbsHeld = climbsClearOfMouths(m).length; } },   // (again, for a street the first lift brought into the ramp's way down)   // (a ramp over a street that passes under it stays up till it's past - world3-roads.js)   // (the skeleton's tunnels on the built edges: shared/world3-roads.js)
    rails: (m) => { if (REGIONAL) { beachFront(m, L); const tf = townsFront(m); if (m.world3?.towns) m.world3.towns.front = tf; if (m.world3?.mesa) m.world3.mesa.lots = mesaLots(m); } const loops = [...stationsOnTiles(m), ...subwayLoops(m)]; const stubs = buryStubs(m, loops); if (m.world3) m.world3.railStubs = stubs; return loops; },     // (the beach towns' promenade, car parks and lifeguard towers before the blocks - world3-beach.js, 8.14; the main line: each service both ways, double track - shared/world3-rail.js, 8.10)
    lines(lines, m) {
      const out = { split: 0, offFrame: 0 };
      const inF = (p) => p.x >= 0 && p.y >= 0 && p.x < W * TILE && p.y < H * TILE;
      for (let k = lines.length; k--;) {
        const l = lines[k], parts = [];
        let run = [];
        for (let j = 0; j < l.pts.length; j++) {
          const p = l.pts[j], prev = l.pts[j - 1];
          // (off the frame: a piece no build makes; and where a road of today's leaves one piece for another)
          const brk = !inF(p) || (prev && p.pc !== undefined && prev.pc !== undefined && p.pc !== prev.pc);
          if (brk) { if (run.length > 1) parts.push(run); if (!inF(p)) { out.offFrame++; run = []; continue; } out.split++; run = [p]; continue; }
          run.push(p);
        }
        if (run.length > 1) parts.push(run);
        if (parts.length === 1 && parts[0].length === l.pts.length) continue;
        lines.splice(k, 1, ...parts.map((pts) => { const q = pts.map((p) => ({ ...p })); measure(q); return { ...l, pts: q }; }));
      }
      const own = new Uint8Array(N);
      for (let i = 0; i < N; i++) own[i] = m.land[i];
      const j = joinPlace(lines, m, own, true);
      // the skeleton's crossings between built places: both ends on land, over the sea between (listed: the next step)
      const isLand = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const tx = Math.round(x + dx), ty = Math.round(y + dy); if (tx >= 0 && ty >= 0 && tx < W && ty < H && m.land[ty * W + tx]) return true; } return false; };
      const sea = (x, y) => { const tx = Math.round(x), ty = Math.round(y); if (!(tx >= 0 && ty >= 0 && tx < W && ty < H)) return false; const w = L.water[ty * W + tx]; return w === WATER3.SEA || w === WATER3.DEEP; };
      const crossings = [];
      for (const A of ARTERIALS) {
        if (/^Canal /.test(A.name)) continue;   // (WR3's canal bridges: none in World v3b)
        const a = A.pts[0], b = A.pts[A.pts.length - 1];
        if (!isLand(a[0], a[1]) || !isLand(b[0], b[1])) continue;
        let wet = 0, len = 0;
        for (let s = 0; s + 1 < A.pts.length; s++) {
          const [x0, y0] = A.pts[s], [x1, y1] = A.pts[s + 1], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
          len += Math.hypot(x1 - x0, y1 - y0);
          for (let t = 0; t < n; t++) if (sea(x0 + (x1 - x0) * t / n, y0 + (y1 - y0) * t / n)) wet++;
        }
        if (wet) crossings.push({ name: A.name, foot: !!A.foot, from: a, to: b, len: Math.round(len), water: wet });
      }
      m.world3 = { pieces: pieces.map((p) => ({ key: p.key, at: p.at, s: p.s })), split: out.split, offFrame: out.offFrame, cut: j.cut, dropped: j.dropped, bridged: j.bridged, canal: j.canal, crossings };
      m.world3.roads = layRoads(lines, m, L);   // (the skeleton's highways and arterials: shared/world3-roads.js, 8.7)
      if (city) m.world3.city = { painted: city, streets: layCity3(lines, m) };   // (v3b: the city's avenues, streets and alleys, the bridges met - world3-city.js)
      if (!REGIONAL) { o.roadsDone(lines, m); return; }
      m.world3.towns = { painted: towns, streets: layTowns3(lines, m) };   // (the towns' street grids: world3-towns.js, 8.13)
      m.world3.beach = beachStreets(lines, m, L);   // (Northshore's beach towns' streets: shared/world3-beach.js, 8.14)
      m.world3.mesa = { painted: mesa, streets: layMesa3(lines, m) };   // (Lucky Mesa's Strip and side streets: shared/world3-mesa.js, 8.15)
      m.world3.desert = { painted: desert, streets: layDesert3(lines, m) };   // (Copper Gulch's main street and side streets: shared/world3-desert.js, 8.18)
      m.world3.west = { painted: west, streets: layWest3(lines, m) };   // (Egret Point's Harbor Road, Light Road, Raceway Road: shared/world3-west.js, 8.20)
      m.world3.wild = wildSites3(lines, m, L, (tx, ty) => L.dist[ty * W + tx] === 48 && peakHeight(tx, ty) >= SNOW_LINE && (!m.terrainCls || cls(tx, ty, (x, y) => terrainAt(m.terrainCls.cls, m.terrainCls.cw, x, y)) === 4));   // (H50: the snow the done hook paints - the tracks keep off it; H44, 8.19: today's wild land's country sites at their v3 spots, each with its road in: shared/world3-wild.js)
      o.roadsDone(lines, m);
    },
    // (2026-10-15, the owner's playtest) Every road laid: the roads that meet the main line at grade at a slant bent to
    // cross it square on, and every main-line station given a street to its front and a car park on a loop
    // (shared/world3-stations.js). Its own hook, called at the end of `lines`.
    roadsDone(lines, m) {
      const loops = mainLineLoops();
      if (city) m.world3.kerbStreets = kerbStreets3(lines, m, (tx, ty) => !!handPlanAt(tx, ty));   // (notes 2: some side streets of the older and residential districts with a parking lane by each kerb - world3-kerbs.js)
      m.world3.squared = squareCrossings3(lines, m, loops);
      m.world3.stations = planStations3(lines, m, loops);
    },
  };
  return o;
}

// Every pump (m.pumps: the forecourts' - map.js forecourts - and the plans' own) is a prop too ('fuelpump': BREAKABLE -
// rammed, shot or caught in a blast it goes up, server props.js), its solid entry the prop's: the art draws it from the
// prop (broken: its wreck), the canopy from m.pumps. Added at the end of the props, so no other prop's number moves.
export function pumpProps3(m) {
  let n = 0;
  for (const pu of m.pumps || []) {
    const arr = m.solidProps.get(m.idx(Math.floor(pu.x / TILE), Math.floor(pu.y / TILE))) || [];
    const e = arr.find((q) => q.pi < 0 && q.x === pu.x && q.y === pu.y);
    m.props.push({ t: 'fuelpump', x: pu.x, y: pu.y });
    const pi = m.props.length - 1;
    if (e) { e.pi = pi; e.brk = true; m.propSolid.set(pi, e); }
    else { const s = m.addSolidProp(pu.x, pu.y, 9); s.pi = pi; s.brk = true; m.propSolid.set(pi, s); }
    n++;
  }
  return n;
}
