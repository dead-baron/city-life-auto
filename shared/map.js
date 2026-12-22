// Deterministic world generator + tile queries. Server and client both call generateCity(seed)
// and get byte-identical maps, so the map is never sent over the wire.
//
// The world follows the world map concept (tools/data/worldmap-concept.webp, one pixel = one
// tile). On the central island stands Metro City (citylayout.js and metro.js for the plan): avenues,
// each district's own real-sized blocks, Broadway on the diagonal, an elevated ring highway with slip ramps, curving coast and river
// drives, wealth tiers that blend into each other from the downtown towers and Bayside Heights
// to the rough Yards and Southside; across the river the winding streets of Southbank,
// east of town the farms and desert of Dry Creek. Around it (islands.js): Westport with its port
// and international airport on the west island, Northshore under the Granite Peaks in the north,
// Cedar Isle in the south, the little town on Pelican Key, all joined by highways over long
// bridges; the Gull Isles villages and Smuggler's Rock are reached by boat.
//
// Roads are polylines at any angle (roads.js); tiles are rasterized from them for collision and
// surfaces, and the renderer draws the roads as curves.

import { T, TILE, MAP_W, MAP_H, PITCH_LONG } from './constants.js';
import { mulberry32, hash2 } from './rng.js';
import { propGrid } from './propgrid.js';
import { withDeterministicMath } from './dmath.js';
import { PREFABS } from './prefab-data.js';
import { LAND, TERRAIN, TERRAIN_CELL, MASK_W, MASK_H } from './worldmask.js';
import { buildNetwork, stampEdge, stampLine, edgeZ, ROAD_KINDS, sidewalkPx, laneOffset } from './roads.js';
import { measure, pointAt, rounded, project, cubic, quad, segX } from './geom.js';
import {
  Z, BAND, PARK, SEEDS,
  clipLine, offsetLoop, contours, smoothLine, ringLine, rampSites, diamondRamp, acrossWater,
} from './citylayout.js';
import { metroRoads, HERO, ARTS, MUSEUM_SQUARE } from './metro.js';
import { buildLevels } from './levels.js';
import { buildTunnels, spurTunnels } from './tunnels.js';
import { islandRoads, ISLAND_SEEDS, LAKES, PARKS, AIRPORTS, FIELDS, ISLAND_ESTATES, FARM_STANDS, RINGS, SCENE_SPOTS, SCENE_ISLANDS } from './islands.js';
import { SCENE_MASKS } from './interior-art.js';
import { ROAD_RANK } from './roads.js';
import { countrysideRoads, buildCountryside, buildPowerLines, runwayLights } from './countryside.js';
import { buildNatureSites, REDWOOD_TRUNK, setFlow, inBluffsGarden, pruneRestSpots } from './naturesites.js';
import { mushroomAtFoot } from './foraging.js';
import { EDGE_OUT } from './border.js';
import './props2.js'; // code-drawn street furniture: its sizes join PROP_SIZES
import { buildCellBlocks, barsRay } from './cells.js';
import { buildBowlingAlley } from './bowling.js';
import { buildCinema } from './cinema.js';
import { buildLoadingBays } from './loadbays.js';   // (the forklift yards' loading bays: m.loadBays)
import {
  ISLANDS, PED_BLOCK, CAR_BLOCK, BOAT_BLOCK, SWIM_BLOCK, CAR_SPAWN_BLOCK, WATER_T, SURFACE, DISTRICTS,
  WILD_STYLES, WILD_DISTRICTS, CityMap, isSwimming, inHotSpring, nearestLand, isTurf, waterKind, cityData,
  cityFromData, terrainAt, RAIL_GAUGE, TRAIN_CARS, CONSIST, CAR_GAP, TRAIN_LEN, COACH_SEATS, COACH_STAND, CAB_OX,
  LOCO_SEATS, LOCO_STAND, MAIL_BOX, MAIL_POSTS, railAt, BREAKABLE, HEAVY_PROPS, SEA_ISLES,
  wildBiome, mapSignature, WATER_D
} from './mapcore.js';
export * from './mapcore.js';   // (the map's runtime: shared/mapcore.js - the page imports it from there, never this module)

export { Z };

const ISLAND_BOX0 = Object.fromEntries(Object.entries(ISLANDS).map(([k, I]) => [k, I.box.slice()]));   // (as declared: buildCity starts from them)
// Which land component is which part of the world: a land point on each.
export const ISLAND_AT = [[[300, 500], Z.WEST], [[800, 150], Z.NORTH], [[620, 1000], Z.ISLE], [[120, 1020], Z.GULL], [[1120, 1070], Z.GULL], [[600, 360], Z.KEY], [[1230, 978], Z.ROCK]];

// Subdivision + fill parameters per style. gen: generic prefab weights.
const STYLE = {
  houses: { minW: 16, minH: 18, gen: { house1: 3, house2: 3, house3: 3, apt2: 0.6, rest2: 0.3, house4: 2, house5: 2, house7: 2.5, house8: 2.5, house9: 2.5 }, filler: 'park', roof: 0.06, roofKinds: ['tile'] },
  commercial: { minW: 12, minH: 12, gen: { shops1: 0.6, shops2: 0.6, conv: 3, rest1: 2, rest2: 2, gas: 1, apt1: 1, club: 0.3, tower2: 1, trail: 0.6, boutique: 0.6, quickstop: 0.6, fuel: 0.3, motors: 0.3, bank2: 0.3, liquor: 0.5, diner: 1, arcade: 0.5, tattoo: 0.4, redawning: 0.6, greenbistro: 0.5 }, filler: 'parking', roof: 0.5, roofKinds: ['tar', 'gravel'] },
  apartments: { minW: 14, minH: 14, gen: { apt1: 3, apt2: 3, house2: 1, conv: 1.8, tower2: 1, apt3: 1.5, apt4: 1.5 }, filler: 'park', roof: 0.4, roofKinds: ['tar', 'gravel'] },
  industrial: { minW: 14, minH: 13, gen: { warehouse: 3, industrial: 2, repair: 1, junkyard: 0.6, construction: 0.4 }, filler: 'yard', roof: 0.45, roofKinds: ['metal', 'tar'] },
  factory: { minW: 14, minH: 13, gen: { industrial: 3, warehouse: 2, repair: 1, gas: 0.4, junkyard: 0.5, construction: 0.5 }, filler: 'yard', roof: 0.6, roofKinds: ['metal', 'metal', 'tar'] },
  towers: { minW: 11, minH: 11, gen: { tower1: 3, tower2: 3, apt1: 1, hotel: 1, bank2: 0.5, apt3: 0.5, vellori: 0.6, monarch: 0.6, theatre: 0.4, diamond: 0.5 }, filler: 'plaza', roof: 0.78, roofKinds: ['glass', 'gravel', 'tar'] },
  civic: { minW: 14, minH: 14, gen: { apt1: 1, tower2: 1, house1: 1, conv: 1, rest1: 1, church: 0.3, bank2: 0.6, apt4: 0.5, theatre: 0.5, greenbistro: 0.5, house8: 0.6 }, filler: 'park', roof: 0.35, roofKinds: ['gravel', 'tile'] },
  southside: { minW: 14, minH: 14, gen: { house1: 1, house3: 1, warehouse: 1, industrial: 1, apt2: 1, conv: 0.5, quickstop: 1.6, junkyard: 0.5, house5: 0.6, liquor: 0.8, shanty2: 0.5, shanty3: 0.5, tattoo: 0.4 }, filler: 'yard', roof: 0.3, roofKinds: ['tar', 'metal'] },
  nightlife: { minW: 10, minH: 10, gen: { shops1: 0.6, shops2: 0.6, club: 1, rest1: 1, rest2: 1, hotel: 1, conv: 1, clubnova: 1.4, clubeclipse: 1.4, arcade: 0.8, tattoo: 0.6, theatre: 0.6, diner: 0.6 }, filler: 'plaza', roof: 0.5, roofKinds: ['tar', 'tile', 'gravel'] },
  harbor: { minW: 14, minH: 13, gen: { warehouse: 4, industrial: 1, repair: 1, junkyard: 0.3 }, filler: 'yard', roof: 0.55, roofKinds: ['metal', 'tar'] },
  luxury: { minW: 14, minH: 14, gen: { house1: 2, house2: 2, house3: 1, hotel: 1, rest2: 0.6, tower2: 0.5, house6: 1.5, house4: 1, house5: 1, house9: 1.2, royale: 0.6, diamond: 0.6, crown: 0.5 }, filler: 'park', roof: 0.2, roofKinds: ['tile', 'glass'] },
  redlight: { minW: 12, minH: 12, gen: { shops1: 0.6, shops2: 0.6, club: 1, rest1: 1, conv: 1, hotel: 1, apt2: 1, clubnova: 0.6, clubeclipse: 0.8, quickstop: 0.5, liquor: 0.6, tattoo: 0.8, shanty1: 0.4 }, filler: 'parking', roof: 0.45, roofKinds: ['tar', 'tile'] },
  // the Arts District: galleries and boutiques, cafes and bistros, lofts over the studios, a theatre or two
  arts: { minW: 12, minH: 12, gen: { shops1: 0.7, shops2: 0.7, rest2: 2, greenbistro: 1.6, redawning: 1.2, boutique: 1.4, rest1: 0.8, diner: 0.6, apt1: 1.4, apt3: 1, apt4: 1.2, theatre: 0.5, tattoo: 0.6, club: 0.4, conv: 0.8, arcade: 0.3 }, filler: 'plaza', roof: 0.5, roofKinds: ['tar', 'gravel'] },
  oldtown: { minW: 12, minH: 12, gen: { shops1: 0.6, shops2: 0.6, apt2: 2, house1: 1, house3: 1, conv: 2, rest1: 1.5, club: 0.3, repair: 0.6, quickstop: 1.4, apt3: 0.6, boutique: 0.4, liquor: 0.8, diner: 0.6, greenbistro: 0.5, house7: 0.6 }, filler: 'yard', roof: 0.5, roofKinds: ['tar', 'tile', 'gravel'] },
  beach: { minW: 14, minH: 14, gen: { house1: 2, house2: 2, rest2: 1.5, rest1: 1, hotel: 0.6, conv: 0.5, beachbar: 1.2, house5: 0.6, house9: 0.8, diner: 0.6 }, filler: 'plaza', roof: 0.15, roofKinds: ['tile'] },
  park: { minW: 14, minH: 14, gen: { rest2: 1 }, filler: 'park', roof: 0, roofKinds: ['tile'] },
};

// Every business the game systems rely on, placed in a specific district (alt: where it goes when its
// own district has no lot big enough - Sunset Beach's strip and the harbor's quays are narrow).
// strip prefabs host one business per storefront door.
const SPECIALS = [
  { d: 5, prefab: 'hospital', biz: ['hospital'], names: ['St. Neon General'] },
  { d: 0, prefab: 'hospital', biz: ['hospital'], names: ['Southbank Medical'] },
  { d: 10, alt: [1], prefab: 'hospital', biz: ['hospital'], names: ['Westside Clinic'] },
  { d: 18, prefab: 'hospital', biz: ['hospital'], names: ['Old Town Infirmary'] },
  { d: 4, prefab: 'police', biz: ['police'], names: ['Metro City PD - HQ'] },
  { d: 0, prefab: 'police', biz: ['police'], names: ['Southbank Precinct'] },
  { d: 4, prefab: 'bank', biz: ['bank'], names: ['First Pixel Bank'] },
  { d: 5, prefab: 'bank', biz: ['courthouse'], names: ['Hall of Justice'] },
  { d: 4, prefab: 'hotel', biz: ['delivery'], names: ['Grand Neon Hotel'] },
  { d: 1, prefab: 'strip', biz: ['gunshop', 'sports', 'hardware', 'clothing'], names: ['Iron Sights Arms', 'Home Run Sports', 'Nail & Gear Hardware', 'Threads Outfitters'] },
  { d: 1, prefab: 'strip', biz: ['grocery'], names: ['FreshHub Grocery'] },
  { d: 1, prefab: 'conv', biz: ['pharmacy'], names: ['MediMart Pharmacy'] },
  { d: 1, prefab: 'rest2', biz: ['coffee'], names: ['Bean Machine Coffee'] },
  { d: 1, prefab: 'dealer', biz: ['dealer'], names: ['Motor Row Dealership'] },
  { d: 1, prefab: 'repair', biz: ['garage'], names: ['Fresh Coat Garage'] },
  { d: 6, prefab: 'strip', biz: ['pawn', 'delivery', 'delivery', 'delivery'], names: ['Second Chance Pawn', 'Lucky Laundromat', 'Cut & Fade', 'Quick Mart 24/7'] },
  { d: 3, prefab: 'club', biz: ['fence'], names: ['Back-Alley Exchange'] },
  { d: 3, prefab: 'construction', biz: ['construction'], names: ['Construction Site'] },
  { d: 8, alt: [3, 6], prefab: 'warehouse', biz: ['warehouse'], names: ['Portside Logistics'] },
  { d: 8, prefab: 'rest1', biz: ['fishmarket'], names: ['Dockside Fish Market'] },
  { d: 8, prefab: 'conv', biz: ['marina'], names: ['Harbor Marina (boats)'] },
  { d: 2, prefab: 'bank', biz: ['delivery'], names: ['Northgate Public Library'] },   // (World v3: no schools - the owner, 10-16; the high school's lot a library)
  { d: 2, prefab: 'fire', biz: ['delivery'], names: ['Fire Station 7'] },
  { d: 5, prefab: 'church', biz: ['delivery'], names: ['St. Pixel Chapel'] },
  { d: 7, prefab: 'clubnova', biz: ['delivery'], names: ['Club Ultraviolet'] },
  { d: 7, prefab: 'clubeclipse', biz: ['delivery'], names: ['The Midnight'] },
  { d: 7, prefab: 'club', biz: ['delivery'], names: ['Luna Lounge'] },
  { d: 7, prefab: 'arcade', biz: ['delivery'], names: ['Pixel Arcade'] },
  { d: 17, prefab: 'clubeclipse', biz: ['delivery'], names: ['Pink Moon Lounge'] },
  { d: 4, prefab: 'theatre', biz: ['delivery'], names: ['The Grand Theater'] },
  { d: 4, prefab: 'vellori', biz: ['delivery'], names: ['Vellori'] },
  { d: 16, prefab: 'monarch', biz: ['delivery'], names: ['Monarch'] },
  { d: 16, prefab: 'diamond', biz: ['delivery'], names: ['Diamond & Co.'] },
  { d: 7, prefab: 'club', biz: ['delivery'], names: ['The Violet Room'] },
  { d: 7, prefab: 'hotel', biz: ['delivery'], names: ['Neon Palms Hotel'] },
  { d: 17, prefab: 'club', biz: ['delivery'], names: ['The Pink Pussycat Lounge'] },
  { d: 17, prefab: 'hotel', biz: ['delivery'], names: ['Hourly Hearts Motel'] },
  { d: 18, prefab: 'conv', biz: ['delivery'], names: ['Rusty Anchor Motel'] },
  { d: 16, prefab: 'hotel', biz: ['delivery'], names: ['The Bayside Ritz'] },
  // the Arts District
  { d: 46, prefab: 'bank', biz: ['delivery'], names: ['Metro Museum of Art'], at: [978, 505] },   // (its front on Museum Square)
  { d: 46, prefab: 'theatre', biz: ['delivery'], names: ['The Playhouse'], at: [930, 505] },
  { d: 46, prefab: 'boutique', biz: ['delivery'], names: ['Gallery Nine'] },
  { d: 46, prefab: 'greenbistro', biz: ['coffee'], names: ['Easel Cafe'] },
  { d: 46, prefab: 'redawning', biz: ['delivery'], names: ['Second Spin Records'] },
  // Westport
  { d: 23, prefab: 'hospital', biz: ['hospital'], names: ['Westport General'] },
  { d: 23, prefab: 'police2', biz: ['police'], names: ['Westport PD'] },
  { d: 23, prefab: 'hotel', biz: ['delivery'], names: ['The Westport Grand'] },
  { d: 23, prefab: 'bank', biz: ['delivery'], names: ['Westport Trade Center'] },
  { d: 25, prefab: 'strip', biz: ['delivery'], names: ['Stadium Megastore'] },
  { d: 25, prefab: 'club', biz: ['delivery'], names: ['The Turnstile Bar'] },
  { d: 30, prefab: 'strip', biz: ['delivery', 'delivery', 'delivery', 'delivery'], names: ['Old Quarter Books', 'Salt & Pepper Diner', 'Harborview Tattoo', 'Corner Laundry'] },
  { d: 30, prefab: 'church', biz: ['delivery'], names: ['St. Brine Chapel'] },
  { d: 26, prefab: 'warehouse', biz: ['delivery'], names: ['Westport Freight'] },
  { d: 28, prefab: 'hotel', biz: ['delivery'], names: ['West Hills Athletic Club'] },   // (no schools: the academy's lot an athletic club)
  // Northshore
  { d: 31, prefab: 'hospital', biz: ['hospital'], names: ['Northshore Medical'] },
  { d: 31, prefab: 'police3', biz: ['police'], names: ['Northshore Sheriff'] },
  { d: 31, prefab: 'fire', biz: ['delivery'], names: ['Fire Station 12'] },
  { d: 32, prefab: 'hotel', biz: ['delivery'], names: ['Peakview Lodge Hotel'] },
  // Cedar Isle
  { d: 36, prefab: 'hospital', biz: ['hospital'], names: ['Cedar Falls Clinic'] },
  { d: 36, prefab: 'police3', biz: ['police'], names: ['Cedar Falls Police'] },
  { d: 36, prefab: 'strip', biz: ['delivery', 'delivery', 'delivery', 'delivery'], names: ['Falls Hardware', 'Main Street Diner', 'Cedar Books', 'Pine & Petal Florist'] },
  { d: 35, prefab: 'theatre', biz: ['delivery'], names: ['Cedar Falls Playhouse'] },   // (no schools: the high school's lot the town's playhouse)
  { d: 39, prefab: 'warehouse', biz: ['delivery'], names: ['South Port Cannery'] },
  { d: 37, prefab: 'tackle2', biz: ['tackle'], names: ['Lakeside Bait & Tackle'] },
  { d: 24, prefab: 'pool', biz: ['delivery'], names: ['Lakeview Community Pool'] },
  { d: 25, prefab: 'motors', biz: ['delivery'], names: ['Westport Motors'] },
  { d: 25, prefab: 'trail', biz: ['delivery'], names: ['Trail & Field Outfitters'] },
  { d: 23, prefab: 'boutique', biz: ['delivery'], names: ['Crown Boutique'] },
  { d: 30, prefab: 'clubeclipse', biz: ['delivery'], names: ['Club Eclipse'] },
  { d: 31, prefab: 'clubnova', biz: ['delivery'], names: ['Club Nova'] },
  { d: 35, prefab: 'fuel', biz: ['delivery'], names: ['FuelMax Cedar Falls'] },
  { d: 26, prefab: 'junkyard', biz: ['delivery'], names: ['J&R Salvage'] },
  { d: 30, prefab: 'construction', biz: ['construction'], names: ['Old Quarter Redevelopment'] },
  // Gull Harbor, the fishing village on the Gull Isles (its quay and jetties: buildGullIsles)
  { d: 43, prefab: 'rest1', biz: ['fishmarket'], names: ['Gull Harbor Fish Shack'] },
  { d: 43, prefab: 'conv', biz: ['convenience'], names: ['Harbor General Store'] },
  { d: 43, prefab: 'rest2', biz: ['coffee'], names: ['The Salty Gull Cafe'] },
  { d: 43, prefab: 'beachbar', biz: ['delivery'], names: ['The Anchor'] },
  // storefront rows cut whole from the street paintings: one business behind each door
  { d: 23, prefab: 'shops1', biz: ['delivery', 'delivery', 'delivery', 'clothing', 'coffee'], names: ["Joe's Burgers", 'Riverside Books', 'Pixel Tech', 'Thread & Co.', 'Brew Haven Coffee'] },
  { d: 31, prefab: 'shops1', biz: ['delivery', 'delivery', 'delivery', 'clothing', 'coffee'], names: ["Joe's Burgers North", 'Northshore Books', 'Pixel Tech Northshore', 'Thread & Co. North', 'Brew Haven North'] },
  { d: 36, prefab: 'shops2', biz: ['delivery', 'convenience', 'coffee', 'clothing', 'pharmacy'], names: ['Falls Pizza', '24/7 Mart', 'Bean There Coffee', 'Urban Wear', 'Falls Pharmacy'] },
  { d: 30, prefab: 'shops2', biz: ['delivery', 'convenience', 'coffee', 'clothing', 'pharmacy'], names: ['Old Quarter Pizza', '24/7 Mart Old Quarter', 'Bean There Old Quarter', 'Urban Wear Old Quarter', 'Old Quarter Pharmacy'] },
  // clothes to buy (task #364): the clothing stores and the salon where no storefront was free (buildClothesShops
  // gives each its store by name)
  { d: 7, alt: [17, 1], prefab: 'boutique', biz: ['clothing'], names: ['Afterglow'] },
  { d: 10, alt: [14, 43, 44], prefab: 'rest2', biz: ['clothing'], names: ['Salt & Swell Surf Shop'] },
  { d: 4, alt: [5, 1, 46], prefab: 'boutique', biz: ['clothing'], names: ['Marlow & Finch'] },
  { d: 4, alt: [5, 46, 1], prefab: 'boutique', biz: ['barber'], names: ['Silk & Shears Salon'] },
  { d: 11, alt: [3, 8, 26, 39], prefab: 'trail', biz: ['clothing'], names: ['Hardline Workwear'] },
  { d: 8, alt: [6, 3, 26], prefab: 'trail', biz: ['clothing'], names: ['Ironside Army Surplus'] },
];

const GENERIC_NAMES = {
  conv: ['Quick Mart', 'Corner Deli', '24/7 Market', 'Speedy Stop'], rest1: ['Pizza Planet Express', 'Hot Wok', 'Taco Loco', 'Burger Barn'],
  rest2: ['Cafe Retro', 'Noodle House', 'The Brick Oven'], club: ['Club Neon', 'Bass Cave', 'Pink Flamingo'], gas: ['Gas-N-Go', 'Fuel Stop'],
  tower1: ['Office Tower'], tower2: ['Glass Tower'], hotel: ['Hotel'], warehouse: ['Warehouse'], industrial: ['Factory'], repair: ['Auto Repair'],
  apt1: ['Apartments'], apt2: ['Apartments'], house1: ['Residence'], house2: ['Residence'], house3: ['Residence'], church: ['Chapel'],
  // lots cut from the concept scene paintings
  fuel: ['FuelMax'], clubnova: ['Club Nova'], clubeclipse: ['Club Eclipse'], motors: ['Riverside Motors'], trail: ['Trail & Field'],
  boutique: ['Crown Boutique'], quickstop: ['Quick Stop'], apt3: ['Pinecrest Apartments'], apt4: ['Apartments'], house4: ['Residence'],
  house5: ['Residence'], house6: ['Villa'], bank2: ['First City Bank'], junkyard: ['J&R Salvage'],
  beachbar: ['Beach Shack'], pool: ['Community Pool'], tackle2: ['Bait & Tackle'], shack: ['Homestead'], farmstead: ['Farmstead'],
  police2: ['Police Station'], police3: ['Police Station'], liquor: ['Liquor Mart', 'Corner Liquor', 'Spirits & More', 'Beer Wine Spirits'],
  shops1: ['Storefronts'], shops2: ['Storefronts'],
  // round 7 lots
  house7: ['Residence'], house8: ['Residence'], house9: ['Residence'], diner: ['City Diner', 'Eat Drink Local'],
  royale: ['Royale Fashion'], vellori: ['Vellori'], monarch: ['Monarch'], shanty1: ['Shack'], shanty2: ['Shack'], shanty3: ['Shack'],
  arcade: ['Pixel Arcade', 'Game Zone'], tattoo: ['Bold Ink Tattoo'], crown: ['Crown Couture'], greenbistro: ['Garden Bistro'],
  theatre: ['The Grand Theater'], diamond: ['Diamond & Co.'], redawning: ['Cafe Rouge'],
};
// Lots with a nightclub inside: walk in after dark (closed by day)
export const CLUB_LOTS = new Set(['club', 'clubnova', 'clubeclipse']);

// ---------------------------------------------------------------------------
// The world from its seed. The server and every client build it and must get the same map to the bit (the client
// checks mapSignature on joining), so it's built with deterministic trigonometry: the JavaScript engines' own Math.sin
// & co. differ in the last bit (Safari - every browser on an iPhone or iPad - against Chrome and Node), enough to move
// a tile or a prop (shared/dmath.js).
// (opts: World v3's only - { island: 'metro' } builds one of shared/world3.js PLACEMENTS' pieces alone, once
// shared/world3-islands.js is imported (it registers the builder: none of it is in the page's code); the spike,
// tools/world3-spike.mjs, passes its hooks itself. The live world never passes it, and without it the world is
// today's to the bit: test/world3.test.js)
let islandBuilds = null;
export function setIslandBuilds(f) { islandBuilds = f; }
// World v3's passes (shared/world3-passes.js; importing shared/world3-islands.js registers them, as it does the island
// builds): the container port, the main line's loops as one (their level crossings, the stations, the switches) and
// its bores. Only v3 builds reach them, so the city worker's fallback generator doesn't carry them (docs/WORLD-V3.md 8.23).
let world3Passes = null;
export function setWorld3Passes(f) { world3Passes = f({ addProp, clearArea, simpleBuilding, buildRailway, markUnderpasses, underpassed, PLATFORM_IN, PLATFORM_OUT }); }
const v3 = () => { if (!world3Passes) throw new Error('World v3 passes: import shared/world3-islands.js first'); return world3Passes; };
export function generateCity(seed = 1337, opts = null) {
  if (opts && (opts.island || opts.world3) && !islandBuilds) throw new Error('island builds: import shared/world3-islands.js first');
  const frame = opts && opts.frame;   // ({ w, h }: World v3's server)
  if (opts && 'frame' in opts) { const { frame: _f, ...rest } = opts; opts = Object.keys(rest).length ? rest : null; }
  const key = opts && (opts.island || (opts.world3 && 'world'));   // (world3: the whole v3 world, shared/world3-world.js)
  return withDeterministicMath(() => buildCity(seed, key ? islandBuilds(key, opts) : opts, frame));
}
// ---------------------------------------------------------------------------
// The generator (from here to the end; mapSignature: shared/mapcore.js) builds the map's frame, m.w x m.h from 0, 0: a tile's index is
// `y * m.w + x`. Code that reads a built map goes through its idx / inside.
let OPTS = null;   // (World v3's spike: what generateCity was asked to build; null for the live world)
// (World v3's placed builds, docs/WORLD-V3.md 8.4 - opts.place, shared/world3-islands.js placement: every position the
// build takes from today's world goes through at + (p - from) * s - PX / PY in tiles, QX / QY in px; sizes don't scale.
// Position seeds and hashes read today's coordinates back, LX / LY (the tile less the placement's offset), so a place
// built at scale 1 is today's, moved; IX / IY: the true inverse, for reading today's grids. The identity without it.)
let PL = null, WD = null;   // (WD: the whole v3 world in one build, 8.6 - PL is then the piece today's district at a source position belongs to: pin / unpin, shared/world3-world.js)
const pin = (x, y) => { if (WD) PL = WD.pick(x, y); }, unpin = () => { if (WD) PL = WD.base; };
const PX = (x) => (PL ? PL.at[0] + (x - PL.from[0]) * PL.s : x), PY = (y) => (PL ? PL.at[1] + (y - PL.from[1]) * PL.s : y);
const QX = (x) => (PL ? PX(x / TILE) * TILE : x), QY = (y) => (PL ? PY(y / TILE) * TILE : y);
const LX = (x) => (PL && !WD ? x - PL.dx : x), LY = (y) => (PL && !WD ? y - PL.dy : y);
const IX = (x) => (PL ? PL.from[0] + (x - PL.at[0]) / PL.s : x), IY = (y) => (PL ? PL.from[1] + (y - PL.at[1]) / PL.s : y);
const IQX = (x) => (PL ? IX(x / TILE) * TILE : x), IQY = (y) => (PL ? IY(y / TILE) * TILE : y);
const LQX = (x) => (PL && !WD ? x - PL.dx * TILE : x), LQY = (y) => (PL && !WD ? y - PL.dy * TILE : y);   // (LX / LY in px)
const gridOff = (d, c) => (d && !WD ? ((d % c) + c) % c : 0);   // (a sampling grid's origin: placed with the build, LX / LY)
function buildCity(seed, opts = null, frame = null) {
  OPTS = opts;
  PL = opts?.place || null; WD = opts?.world || null;
  for (const k in ISLANDS) ISLANDS[k].box = ISLAND_BOX0[k].slice();   // (each build starts clean: terrain sets the boxes of the islands it has)
  const m = new CityMap(seed, frame?.w, frame?.h);
  const rand = mulberry32(seed);
  terrain(m, opts);
  paintDistricts(m);
  const lines = layoutRoads(m, rand);
  if (OPTS?.lines) OPTS.lines(lines, m);   // (World v3's spike: the roads of the islands not being built left out)
  const net = repairRoads(m, lines, seed);
  m.net = net; m.nodes = net.nodes; m.edges = net.edges; m.roads = net.edges;
  for (const n of m.nodes) if (n.light && m.zone[Math.floor(n.y / TILE) * m.w + Math.floor(n.x / TILE)] === Z.GULL) n.light = false;   // (no traffic lights in the island villages)
  rasterRoads(m);
  // (World v3 step 1: a junction out in the country, where no road has a pavement, has no traffic lights - and so no
  // zebra crossings either, shared/roadcore.js)
  for (const n of m.nodes) if (n.light && n.lvl === 0 && (n.edges.every((id) => !m.edges[id].walk) || !sidewalkPx('st', DISTRICTS[m.dist[Math.floor(n.y / TILE) * m.w + Math.floor(n.x / TILE)]].style))) n.light = false;
  rampGores(m);
  const railPts = m.railPts;
  reserveRail(m, railPts);
  const railLines = OPTS?.rails ? OPTS.rails(m) : null;   // (World v3: the main line's loops, a list of lines - shared/world3-rail.js)
  if (railLines) for (const line of railLines) reserveRail(m, line.pts, line);
  buildStationLots(m);
  reserveSubwayPlazas(m, railLines);   // (World v3: the subway lines' stops too - shared/world3-subway.js)
  waterfrontStrip(m);
  paveMuseumSquare(m);   // (before the blocks: the museum's block fronts onto it)
  // (World v3's handcrafted districts - shared/world3-hand.js: every lot laid by hand before the blocks are found, so
  // the block filler only gets what the hand plans leave)
  if (OPTS?.hand) OPTS.hand(m, handApi(seed));
  // Pelican Key's beach end (the bar, the charter dock, the court) stays open; the town is east of it
  {
    const [px0, py0, px1, py1] = ISLANDS.P.box;
    const pcx = Math.floor((px0 + px1) / 2), pcy = Math.floor((py0 + py1) / 2);
    for (let y = pcy - 20; y < pcy + 24; y++) for (let x = pcx - 34; x < pcx + 16; x++) { const i = y * m.w + x; if (m.zone[i] === Z.KEY && m.tiles[i] === T.GRASS) m.reserve[i] |= 16; }
  }

  // --- blocks -> rows -> concept-art lots and rooftops ------------------------------------------
  findBlocks(m);
  const rows = [];
  const estateRows = [];
  // the mansion takes the biggest lot in Bayside Heights that opens north onto a street
  const mlot = (m.mansions || []).length ? null : m.blocks.filter((b) => b.d === 16 && b.w >= MANSION_SIZE[0] + 1 && b.h >= MANSION_SIZE[1] + 1 && facesStreet(m, { x: b.x + Math.floor((b.w - MANSION_SIZE[0]) / 2), y: b.y, w: MANSION_SIZE[0], h: 1 }, 'N')).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (mlot) mlot.mansion = true;
  // Sunset Beach's volleyball court takes a whole block by the sea
  const clot = m.blocks.filter((b) => b.d === 10 && !b.mansion && b.w >= 16 && b.h >= 10).sort((a, b) => m.distSea[(a.y + (a.h >> 1)) * m.w + a.x] - m.distSea[(b.y + (b.h >> 1)) * m.w + b.x])[0];
  if (clot) clot.court = true;
  for (const b of m.blocks) {
    const st = OPTS?.styles?.[b.d] || STYLE[DISTRICTS[b.d].style];
    b.ix = b.x; b.iy = b.y; b.iw = b.w; b.ih = b.h;
    if (b.court) {
      m.fill(b.x, b.y, b.w, b.h, T.SAND);
      volleyCourt(m, 'Sunset Beach Volleyball', b.x + ((b.w - 16) >> 1), b.y + ((b.h - 8) >> 1), 16, 8, b.w >= 18 ? 1 : 0);
      continue;
    }
    if (b.mansion) {
      m.fill(b.x, b.y, b.w, b.h, T.GRASS);
      // the rest of the block around the walled lot stays garden
      const gr = mulberry32(seed ^ 0x6d61);
      for (let k = 0; k < (b.w * b.h) / 40; k++) { const tx = b.x + 1 + Math.floor(gr() * (b.w - 2)), ty = b.y + 1 + Math.floor(gr() * (b.h - 2)); const mx = b.x + Math.floor((b.w - MANSION_SIZE[0]) / 2); if (tx >= mx - 1 && tx <= mx + MANSION_SIZE[0] && ty <= b.y + MANSION_SIZE[1] + 1) continue; addProp(m, gr() < 0.6 ? 'tree_a' : 'shrub_a', (tx + 0.5) * TILE, (ty + 0.5) * TILE, 12); }
      continue;
    }
    if (!st) { m.fill(b.x, b.y, b.w, b.h, DISTRICTS[b.d].ground === T.WATER ? T.GRASS : DISTRICTS[b.d].ground); continue; }
    m.fill(b.x, b.y, b.w, b.h, DISTRICTS[b.d].ground);
    if (b.park) continue;
    if (b.green) { filler(m, { b, d: b.d, x: b.x, y: b.y, w: b.w, h: b.h, face: 'S' }, b.x, b.w, STYLE.park, mulberry32(seed ^ (LX(b.x) * 17 + LY(b.y)))); continue; }
    if (v2At(m, b)) { b.v2 = true; v2Block(m, b, rows, mulberry32(seed ^ (LX(b.x) * 97 + LY(b.y) * 13))); continue; } // World v2: real-sized lots
    const minH = Math.min(...Object.keys(st.gen).map((k) => PREFABS[k].th));
    const minW = Math.min(...Object.keys(st.gen).map((k) => PREFABS[k].tw));
    const fS = facesStreet(m, b, 'S'), fN = facesStreet(m, b, 'N');
    // land no street reaches (behind the ring roads, along wild coasts): left as greenery - and in the districts on
    // winding drives, every strip along a street running north-south and every scrap too small for a row, as lawn the
    // houses along the drives are put on (driveHouses), never a plain block of a building
    const sideways = !fS && !fN && (facesStreet(m, b, 'E') || facesStreet(m, b, 'W'));
    const drives = !!DRIVE_HOUSES[b.d];
    if ((!fS && !fN && !sideways) || (drives && (sideways || b.h < minH || b.w < minW)) || (sideways && (b.w > 20 || b.h > 20) && ['houses', 'beach', 'luxury'].includes(DISTRICTS[b.d].style))) {
      filler(m, { b, d: b.d, x: b.x, y: b.y, w: b.w, h: b.h, face: 'S' }, b.x, b.w, STYLE.park, mulberry32(seed ^ (LX(b.x) * 29 + LY(b.y) * 3)));
      continue;
    }
    if (b.h < minH || b.w < minW || (!fS && !fN)) {
      // too small (or nowhere for a door): one solid building or a pocket park / plaza
      const row = { b, d: b.d, x: b.x, y: b.y, w: b.w, h: b.h, face: 'S' };
      const rr = mulberry32(seed ^ (LX(b.x) * 131 + LY(b.y) * 7));
      // with no street along its north side, the shops across that edge may open onto it: keep a
      // strip of paving there in front of their doors
      const gap = !fN && b.h >= 6 ? 2 : 0;
      if (st.roof && b.w >= 4 && b.h - gap >= 4 && rr() < (st.roof >= 0.4 ? 0.85 : st.roof * 2)) roofBuilding(m, row, b.x, b.y + gap, b.w, b.h - gap, st, rr);
      else if (!fS && !fN && b.w >= 12 && b.h >= 12 && (b.w > 30 || b.h > 30)) { const half = { ...b }; splitBlock(m, half, st, rr); }
      else filler(m, row, b.x, b.w, st, rr);
      continue;
    }
    // Every building is painted from the same viewpoint, front at the bottom, so every lot faces
    // south: a block with a street along its south side is one row of fronts as deep as the block
    // (yards and back lots fill in behind shorter buildings); a block reached only from the north
    // gets the backs of buildings - roofs, yards and parking - and no doors.
    if (fS) rows.push({ b, d: b.d, x: b.x, y: b.y, w: b.w, h: b.h, face: 'S', iv: [[b.x, b.x + b.w]] });
    else {
      // (a strip along the north side stays open: it may be the only way to a door across it)
      const row = { b, d: b.d, x: b.x, y: b.y, w: b.w, h: b.h, face: 'N' };
      const rr = mulberry32(seed ^ (LX(b.x) * 173 + LY(b.y) * 11));
      const s0 = m.stalls.length;
      filler(m, row, b.x, b.w, { ...st, roof: 0 }, rr);
      // (World v3 - the owner, notes 2: "parking lots ... aligned with the roof of a building below it, makes it
      // confusing to pull out": a car park the filler laid stays one open lot, unless the block is deep enough for the
      // building to stand behind its row of bays and an aisle - and the bays it would cover go)
      const lot = WD && m.stalls.length > s0, ry = lot ? b.y + LOT_FRONT : b.y + 3;
      if (st.roof && !drives && b.w >= 6 && b.h >= 8 && rr() < Math.max(0.5, st.roof) && b.y + b.h - 1 - ry >= 4) {
        const b0 = m.buildings.length;
        roofBuilding(m, row, b.x + 1, ry, b.w - 2, b.y + b.h - 1 - ry, st, rr);
        // (and low - one storey, its roof not drawn up over the bays in front: the owner's "lower the building below it")
        if (lot) { dropBays(m, s0, (b.x + 1) * TILE, ry * TILE, (b.x + b.w - 1) * TILE, (b.y + b.h - 1) * TILE); for (let k = b0; k < m.buildings.length; k++) m.buildings[k].art = { spec: { floors: 1 } }; }
      }
    }
  }
  claimEstates(m, rows, estateRows, rand); // beach houses first: the beach blocks are few
  placeSpecials(m, rows, seed);
  for (const row of rows) (row.v2 ? fillRowV2 : fillRow)(m, row, mulberry32(seed ^ (LX(row.x) * 31 + LY(row.y) * 977)));
  for (const b of m.blocks) if (b.park) buildPark(m, b, mulberry32(seed ^ (LX(b.x) * 13 + LY(b.y))), b.park);
  for (const [type, key, x, y, south, , dims] of estateRows) estateHouse(m, rand, type, key, x, y, south, dims);
  fillScraps(m, mulberry32(seed ^ 0x5c4a)); // the stepped edges along Broadway and the curving streets
  clearDoorways(m);
  driveHouses(m, mulberry32(seed ^ 0x48d5)); // the winding drives of Pine Hills, the Lake District and The Bluffs
  m.garages ||= []; m.mansions ||= [];
  if (mlot) mansion(m, rand, mlot.x + Math.floor((mlot.w - MANSION_SIZE[0]) / 2), mlot.y);

  // --- waterfronts, farms, islands, street furniture, traffic graph ------------------------------
  buildWaterfronts(m, rand);
  if (OPTS?.quays) v3().quays(m, OPTS.quays);   // (World v3's Port Westport: docs/WORLD-V3.md 8.5 - shared/world3-passes.js)
  buildFarm(m, rand); unpin();
  buildAirports(m); unpin();
  runwayLights(m, { addProp });
  buildCountryside(m, { simpleBuilding, placePrefab, addProp, clearArea });
  buildEstates(m, rand); unpin();
  buildOutposts(m, rand);
  buildScenePaintings(m); unpin();
  buildGullIsles(m, rand);
  buildNatureSites(m, { addProp, terrainAt: (cls, cw, tx, ty) => wildBiome(m.dist[ty * m.w + tx], clsAt(cls, cw, tx, ty)), distStyle: DISTRICTS.map((d) => (d ? d.style : '')), place: PL ? { x: (x, y) => (y !== undefined && pin(x, y), Math.round(PX(x))), y: (y) => Math.round(PY(y)), s: PL.s, lx: LX, ly: LY, d: WD?.dist } : null }); unpin();
  if (OPTS?.dress) OPTS.dress(m, { addProp, simpleBuilding, removeProps, farmstead: PREFABS.farmstead, farmhouse: (x, y) => placePrefab(m, { d: m.dist[y * m.w + x], x, y, w: PREFABS.farmstead.tw, h: PREFABS.farmstead.th, face: 'S' }, 'farmstead', x, null, mulberry32(seed ^ (x * 977 + y))) });   // (World v3: the mainland's biomes - shared/world3-biomes.js)
  buildWilds(m, rand);
  buildTownGreen(m);
  buildStreetProps(m);
  dressMuseumSquare(m);
  buildPowerLines(m, { addProp, distStyle: DISTRICTS.map((d) => (d ? d.style : '')) }, (tx, ty) => wildAt(m, tx, ty));
  buildHeroCorner(m);
  buildBanking(m);
  buildGangHQs(m);
  buildTackleShops(m);
  buildGunShops(m);
  buildPaintShops(m);
  buildMotorPools(m);
  buildCornerStores(m);
  buildClothesShops(m);   // (task #364: the clothing stores by style and district, the barbers and salons)
  if (OPTS?.clinics) OPTS.clinics(m);   // (World v3: a clinic in each part of the world that has none near - shared/world3-medics.js; walk-ins next)
  buildInteriors(m);
  buildBowlingAlley(m, { T, DISTRICTS, keep: [...(OPTS?.quays ? OPTS.quays.map((q) => q.freight).filter(Boolean) : []), 'Westport Air Cargo', 'Bayline Air Freight'] });   // (the airport's cargo sheds never: with the giants cut down, 12-02, they'd be the biggest) (Pinwheel Lanes: eight lanes in the biggest plain warehouse - shared/bowling.js; World v3's ports keep their freight stop)
  buildCinema(m, { T, DISTRICTS });   // (The Grand Theater becomes a cinema: the lobby, two screens - shared/cinema.js)
  buildCellBlocks(m);   // (task #362: the cells at the back of every police station - shared/cells.js)
  buildDealerLots(m);
  clearHospitalFronts(m);
  buildRailway(m, railPts);
  if (railLines) v3().rails(m, railLines);   // (World v3: each loop its own rail, m.rail the first; the level crossings once each, the stations as one, the switches - shared/world3-passes.js)
  buildOffshore(m, rand);
  buildBoatDocks(m); unpin();
  buildSignals(m);
  buildStreetAtms(m);
  if (OPTS?.shops) { ATM_PG = propGrid(m); try { OPTS.shops(m, { addProp, removeProps, simpleBuilding, walkInRoom, WALK_IN, wallAtm: (b, x, look, loose) => wallAtm(m, b, x, look, false, loose) }); } finally { ATM_PG = null; } }   // (World v3: shops where you need them - shared/world3-shops.js)
  m.atms = m.pois.filter((p) => p.kind === 'atm');
  if (WD) {
    const L = breakPlainBlocks(m);   // (World v3: no huge plain buildings - the owner, 11-03)
    if (OPTS?.lots) OPTS.lots(m, { addProp, walkInRoom, lots: L.lots });   // (Southside's lots on a street: rough small shops - shared/world3-lots.js)
  }
  aimLamps(m);
  m.levels = buildLevels(m);
  buildCameras(m, rand);
  pruneRestSpots(m);   // (a rest spot something was built near after all goes: naturesites.js)
  lateTiles(m);
  buildTunnels(m, OPTS ? (OPTS.tunnels ? OPTS.tunnels(m) : []) : spurTunnels(m));   // (the roads under the ground: m.cover, m.tunnels - shared/tunnels.js; World v3 hands in its own: opts.tunnels(m) -> specs)
  if (m.rails) v3().bores(m);   // (H33: World v3's main line through the mountains - its bores under the hill's cover: shared/world3-passes.js)

  const hosp = m.pois.find((p) => p.kind === 'hospital' && m.zoneAt(p.x, p.y) === Z.CITY) || m.pois.find((p) => p.kind === 'hospital');
  const pd = m.pois.find((p) => p.kind === 'police' && !p.sub) || m.pois.find((p) => p.kind === 'police');   // (sub: a hand plan's precinct - shared/world3-hand.js)
  m.hospitals = m.pois.filter((p) => p.kind === 'hospital').map((p) => ({ id: p.id, name: p.label, x: p.x, y: p.y + 44 }));
  // (an island build may have neither: the world's are elsewhere; World v3b's build has none until its city is laid -
  // its world hook's `spawn`, tiles)
  const fb = !hosp || !pd ? WD?.spawn && { x: WD.spawn[0] * TILE, y: WD.spawn[1] * TILE } : null;
  if (hosp || !(OPTS?.island || fb)) m.spawns.hospital = { x: hosp.x, y: hosp.y + 44 }; else if (fb) m.spawns.hospital = fb;
  if (pd || !(OPTS?.island || fb)) m.spawns.police = { x: pd.x, y: pd.y + 44 }; else if (fb) m.spawns.police = fb;
  m.spawns.default = m.spawns.hospital;
  if (OPTS?.done) OPTS.done(m, { removeProps, addProp, walkInRoom, WALK_IN });   // (walkInRoom: a hand-built block laid late gets its rooms - Greenfield Park's shops, 11-23)   // (World v3: the terrain classes at the v3 frame - shared/world3-biomes.js; the main line's dressing cleared)
  naturalFinds(m);   // (Nature-D1: the wilds' finds - shared/foraging.js)
  buildLoadingBays(m);   // (the forklift yards' pallet rows and their marked loading bays across the yard - shared/loadbays.js: data only, no tile or prop)
  mapSignature(m); // fingerprint the freshly built world (before anything changes at runtime)
  m.softEdge = true; // (from here on the sea runs on past the edge: tileAt)
  return m;
}

// ---- the wilds' finds (Nature-D1, 2026-10-20: shared/foraging.js) ------------------------------------------------------
// Some 2,300 across World v3's wild country (about 90 on the old map), each where it belongs: gold to pan on a creek's
// gravel and mussel beds on a river's banks; geodes in the rock of the desert's canyons and the peaks, fossils in the
// desert's; old arrowheads in its sand; truffles, shed antlers and now and then a wild hive under the trees of the woods;
// berries at the woods' edges, in the meadows (with the herbs) and in the farms' hedgerows; an eagle's feather by the
// lakes and the cliffs, rarely. One look per 14-tile cell (hashes of the cell: no random stream), never on or by a road,
// a path, a field or anything built.
const FIND_C = 14;
const FIND_STYLES = new Set(['wild', 'rural', 'desert']);
const FIND_BLOCK = new Set([T.ROAD, T.BRIDGE, T.BUILDING, T.SIDEWALK, T.PLAZA, T.LOT, T.DOCK, T.FIELD]);
function naturalFinds(m) {
  const forage = (m.forage ||= []), TC = m.terrainCls;
  const at = (tx, ty) => (m.inside(tx, ty) ? m.idx(tx, ty) : -1);
  const tile = (tx, ty) => { const i = at(tx, ty); return i < 0 ? -1 : m.tiles[i]; };
  const any = (tx, ty, r, f) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (f(tx + dx, ty + dy)) return true; return false; };
  const water = (j) => j >= 0 && (m.tiles[j] === T.WATER || m.tiles[j] === T.DEEP);
  // a tree beside (tx, ty): a solid prop of a trunk's size within two tiles - [x, y] or null
  const treeBy = (tx, ty) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = at(tx + dx, ty + dy), arr = j >= 0 && m.solidProps.get(j); if (arr) for (const p of arr) if (!p.off && p.r >= 8 && p.r <= 40) return [p.x, p.y, p.r]; } return null; };
  // the rock: the walls and cliffs (tiles), and the boulders, outcrops, mesas and buttes (props) - their boxes, by 8-tile cell
  const RG = new Map(), RC = 8 * TILE;
  for (const p of m.props || []) {
    if (p.t !== 'boulder' && p.t !== 'outcrop' && p.t !== 'cliff') continue;
    const hw = (p.w || p.s || 40) / 2, hd = (p.d || p.s || 40) / 2, b = [p.x - hw, p.y - hd, p.x + hw, p.y + hd];
    for (let gy = Math.floor(b[1] / RC); gy <= Math.floor(b[3] / RC); gy++) for (let gx = Math.floor(b[0] / RC); gx <= Math.floor(b[2] / RC); gx++) { const key = gy * 65536 + gx; let a = RG.get(key); if (!a) RG.set(key, (a = [])); a.push(b); }
  }
  const rockProp = (x, y, r) => { for (let gy = Math.floor((y - r) / RC); gy <= Math.floor((y + r) / RC); gy++) for (let gx = Math.floor((x - r) / RC); gx <= Math.floor((x + r) / RC); gx++) for (const b of RG.get(gy * 65536 + gx) || []) if (x > b[0] - r && x < b[2] + r && y > b[1] - r && y < b[3] + r) return true; return false; };
  const y0 = Math.floor(m.y0 / FIND_C), y1 = Math.floor((m.y0 + m.h - 1) / FIND_C), x0 = Math.floor(m.x0 / FIND_C), x1 = Math.floor((m.x0 + m.w - 1) / FIND_C);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (hash2(cx, cy, 70301) > 0.55) continue;
    const tx = cx * FIND_C + Math.floor(hash2(cx, cy, 70302) * FIND_C), ty = cy * FIND_C + Math.floor(hash2(cx, cy, 70303) * FIND_C), i = at(tx, ty);
    if (i < 0) continue;
    const D = DISTRICTS[m.dist[i]], t = m.tiles[i];
    if (!D || !FIND_STYLES.has(D.style) || (t !== T.GRASS && t !== T.DIRT && t !== T.SAND) || (m.reserve && m.reserve[i])) continue;
    if (any(tx, ty, 2, (x, y) => FIND_BLOCK.has(tile(x, y)))) continue;
    const b = TC ? wildBiome(m.dist[i], terrainAt(TC.cls, TC.cw, tx, ty)) : 0;   // (0 open grass, 1 scrub, 2 forest, 3 desert, 4 / 9 the peaks)
    const river = any(tx, ty, 2, (x, y) => { const j = at(x, y); return water(j) && !!m.river[j]; });
    const lake = !river && any(tx, ty, 3, (x, y) => { const j = at(x, y); return water(j) && !!m.lake[j]; });
    const rock = any(tx, ty, 2, (x, y) => tile(x, y) === T.WALL) || rockProp(tx * TILE + 16, ty * TILE + 16, 40);
    const desert = D.style === 'desert' || b === 3, forest = b === 2, peaks = b === 4 || b === 9, meadow = b === 0 && D.style === 'wild';
    const v = hash2(cx, cy, 70304);
    let k = null, x = tx * TILE + 16, y = ty * TILE + 18;
    if (river) {
      // a creek (narrow: the water across it in a few strides) or a river
      let n = 0;
      for (let d = -4; d <= 4; d++) { if (water(at(tx + d, ty))) n++; if (water(at(tx, ty + d))) n++; }
      k = n < 6 ? (v < 0.55 ? 'goldpan' : null) : v < 0.45 ? 'mussels' : null;
    } else if (rock && desert) k = v < 0.3 ? 'geode' : v < 0.62 ? 'fossil' : null;
    else if (rock && peaks) k = v < 0.32 ? 'geode' : null;
    else if (desert) k = v < 0.06 ? 'arrowhead' : null;   // (the desert is wide: rarer than they'd look)
    else if (forest) {
      k = v < 0.05 ? 'truffle' : v < 0.11 ? 'antler' : v < 0.15 ? 'hive' : v < 0.26 ? 'berries' : null;
      if (k === 'truffle' || k === 'hive') { const tr = treeBy(tx, ty); if (!tr) k = null; else { x = Math.round(tr[0] + (k === 'hive' ? tr[2] + 8 : 6)); y = Math.round(tr[1] + tr[2] * 0.6 + 6); } }   // (under a tree; a hive in one)
    } else if (meadow || peaks) k = v < 0.14 ? 'herbs' : v < 0.24 ? 'berries' : v < 0.27 ? 'antler' : null;
    else if (D.style === 'rural') k = v < 0.07 ? 'berries' : null;   // (the hedgerows)
    if (!k && (lake || rock) && v > 0.975) k = 'feather';
    if (k) forage.push({ x, y, k });
  }
}

// ---------------------------------------------------------------------------
// Terrain: land and sea from the world map, shallows, beaches, wild ground; distances to the
// sea and to the river; which part of the world each tile belongs to.
function decodeLand(m) {
  const W = m.w, pw = Math.min(MASK_W, W), ph = Math.min(MASK_H, m.h);
  const land = new Uint8Array(W * m.h);
  LAND.split('|').forEach((row, y) => {
    if (y >= ph) return;
    let x = 0, v = 0;
    for (const r of row.split(',')) { const n = parseInt(r, 36); if (v && x < pw) land.fill(1, y * W + x, y * W + Math.min(pw, x + n)); x += n; v ^= 1; }
  });
  return land;
}
function decodeTerrain() {
  const cw = Math.floor(MASK_W / TERRAIN_CELL), ch = Math.floor(MASK_H / TERRAIN_CELL);
  const cls = new Uint8Array(cw * ch);
  const code = { W: 0, G: 1, F: 2, D: 3, R: 4, S: 5 };
  TERRAIN.split('|').forEach((row, y) => {
    let x = 0;
    for (const m of row.matchAll(/([A-Z])([0-9a-z]+)/g)) { const n = parseInt(m[2], 36); cls.fill(code[m[1]], y * cw + x, y * cw + x + n); x += n; }
  });
  return { cls, cw, ch };
}

// Chamfer distance (in quarter tiles, capped at 255) to the tiles where src is set.
function chamfer(m, src, cap = 255) {
  const W = m.w, H = m.h;
  const d = new Uint8Array(W * H).fill(cap);
  for (let i = 0; i < W * H; i++) if (src[i]) d[i] = 0;
  const A = 4, B = 6; // 1 tile, a diagonal (~1.41)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    let v = d[i];
    if (x > 0 && d[i - 1] + A < v) v = d[i - 1] + A;
    if (y > 0) {
      if (d[i - W] + A < v) v = d[i - W] + A;
      if (x > 0 && d[i - W - 1] + B < v) v = d[i - W - 1] + B;
      if (x < W - 1 && d[i - W + 1] + B < v) v = d[i - W + 1] + B;
    }
    d[i] = Math.min(cap, v);
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    let v = d[i];
    if (x < W - 1 && d[i + 1] + A < v) v = d[i + 1] + A;
    if (y < H - 1) {
      if (d[i + W] + A < v) v = d[i + W] + A;
      if (x < W - 1 && d[i + W + 1] + B < v) v = d[i + W + 1] + B;
      if (x > 0 && d[i + W - 1] + B < v) v = d[i + W - 1] + B;
    }
    d[i] = Math.min(cap, v);
  }
  return d;
}

function components(m, land) {
  const W = m.w, H = m.h, N = W * H;
  const lab = new Int32Array(N).fill(-1);
  const comps = [];
  const st = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    if (!land[i] || lab[i] >= 0) continue;
    let sp = 0; st[sp++] = i; lab[i] = comps.length;
    let n = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    while (sp) {
      const j = st[--sp]; n++;
      const x = j % W, y = (j / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && land[j - 1] && lab[j - 1] < 0) { lab[j - 1] = comps.length; st[sp++] = j - 1; }
      if (x < W - 1 && land[j + 1] && lab[j + 1] < 0) { lab[j + 1] = comps.length; st[sp++] = j + 1; }
      if (y > 0 && land[j - W] && lab[j - W] < 0) { lab[j - W] = comps.length; st[sp++] = j - W; }
      if (y < H - 1 && land[j + W] && lab[j + W] < 0) { lab[j + W] = comps.length; st[sp++] = j + W; }
    }
    comps.push({ n, box: [x0, y0, x1 + 1, y1 + 1] });
  }
  return { lab, comps };
}

function terrain(m, opts = null) {
  const W = m.w, H = m.h, N = W * H;
  const land = decodeLand(m);
  raiseSceneIslands(m, land);
  if (opts && opts.land) opts.land(land, m);   // (World v3's spike: one island's land alone, the rest sea)
  m.land = land;
  const { lab, comps } = components(m, land);
  const compAt = (x, y) => lab[Math.floor(PY(y)) * W + Math.floor(PX(x))];   // (today's tile: placed, PX / PY)
  const main = compAt(800, 500);
  // the river: the channel of sea that cuts into the central island from the south-west.
  // Trace its centre column by column (water runs between the north city and Southbank).
  const riverMid = new Map();
  let prev = PY(690);
  const rx0 = Math.ceil(PX(772)), rx1 = PX(1016), ry0 = Math.ceil(PY(560)), ry1 = PY(760);
  for (let x = rx0; x <= rx1 && !OPTS?.ownRiver; x++) {   // (World v3's land brings its own: the canal)
    let best = null;
    for (let y = ry0; y < ry1; y++) {
      if (land[y * W + x]) continue;
      let y2 = y; while (y2 < ry1 && !land[y2 * W + x]) y2++;
      const mid = (y + y2 - 1) / 2;
      if (y2 - y < 60 && (!best || Math.abs(mid - prev) < Math.abs(best.mid - prev))) best = { y0: y, y1: y2 - 1, mid };
      y = y2;
    }
    if (!best) continue;
    prev = best.mid;
    riverMid.set(x, best.mid);
    for (let y = best.y0; y <= best.y1; y++) m.river[y * W + x] = 1;
  }
  // it runs west, out to the sea (m.flow: naturesites.js setFlow)
  for (const [x, mid] of riverMid) {
    const a = riverMid.get(x + 2) ?? mid, b = riverMid.get(x - 2) ?? mid;
    for (let y = ry0; y < ry1; y++) if (m.river[y * W + x]) setFlow(m, y * W + x, -4, b - a);
  }
  const yRiver = (x) => {
    if (x < rx0) return Infinity;
    if (x > rx1) return PY(600);
    for (let k = 0; k < 12; k++) { if (riverMid.has(x - k)) return riverMid.get(x - k); if (riverMid.has(x + k)) return riverMid.get(x + k); }
    return PY(690);
  };
  m.yRiver = yRiver;
  // zones
  const compZone = new Map(ISLAND_AT.map(([[x, y], z]) => [compAt(x, y), z]).concat((OPTS?.islandAt || []).map(([[x, y], z]) => [lab[y * W + x], z])));   // (an island build: its pieces of a landmass keep the landmass's zone)
  for (let i = 0; i < N; i++) {
    if (!land[i]) continue;
    const c = lab[i], x = i % W, y = (i / W) | 0;
    if (c === main) m.zone[i] = x >= PX(1045) ? Z.EAST : y < yRiver(x) ? Z.CITY : Z.SOUTH;
    else m.zone[i] = compZone.get(c) ?? Z.WILD;
  }
  if (OPTS?.zones) OPTS.zones(m);   // (World v3's placed builds on the v3 land: its zones, shared/world3-land.js)
  // island boxes for the tour and the map
  const box = {};
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const z = m.zone[y * W + x];
    if (!z) continue;
    const b = box[z] ||= [W, H, 0, 0];
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x + 2 > b[2]) b[2] = x + 2; if (y + 2 > b[3]) b[3] = y + 2;
  }
  for (const I of Object.values(ISLANDS)) if (box[I.zone]) I.box = box[I.zone];
  // distances to the sea and to the river (quarter tiles)
  const sea = new Uint8Array(N), riv = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (!land[i]) { if (m.river[i]) riv[i] = 1; else sea[i] = 1; }
  m.distSea = chamfer(m, sea);
  m.distRiver = chamfer(m, riv);
  const wet = new Uint8Array(N);
  for (let i = 0; i < N; i++) wet[i] = land[i] ? 0 : 1;
  const toLand = chamfer(m, land, 40);
  // tiles: deep sea, shallows near land, land by its wild terrain (the city paints over it)
  const { cls, cw } = decodeTerrain();
  for (let i = 0; i < N; i++) {
    const x = i % W, y = (i / W) | 0;
    if (!land[i]) { m.tiles[i] = toLand[i] <= 12 || m.river[i] ? T.WATER : T.DEEP; continue; }
    const nearSea = m.distSea[i] <= 10;
    const z = m.zone[i];
    if (z === Z.CITY || z === Z.SOUTH) { m.tiles[i] = T.GRASS; continue; }
    const c = clsAt(cls, cw, x, y);   // (only where it counts: the city is all grass to start with)
    if (nearSea && (z !== Z.EAST || c !== 4)) { m.tiles[i] = T.SAND; continue; }
    const lx = LX(x), ly = LY(y);
    m.tiles[i] = c === 3 ? (Math.sin(lx * 0.045 + Math.cos(ly * 0.06) * 2) + Math.sin(ly * 0.05 - lx * 0.02) + (hash2(lx, ly, 5) - 0.5) * 0.5 > 0.9 ? T.SAND : T.DIRT) : c === 4 ? T.DIRT : T.GRASS;
  }
  m.terrainCls = { cls, cw };
  // districts of the places without seeds: Smuggler's Rock, the lighthouse rock, the islets
  const lighthouse = compAt(300, 70);   // (compAt places it)
  for (let i = 0; i < N; i++) {
    const z = m.zone[i];
    if (z === Z.EAST) m.dist[i] = 9;
    else if (z === Z.KEY) m.dist[i] = 14;
    else if (z === Z.ROCK) m.dist[i] = 15;
    else if (z === Z.GULL) m.dist[i] = 22;
    else if (z === Z.WILD) m.dist[i] = lab[i] === lighthouse ? 19 : 20;
  }
  m.comps = comps; m.compLab = lab;
}

// Districts inside the city and Southbank: nearest seed in the same zone, borders wobbled with a
// little noise so they don't run along straight lines; the park is a hard rectangle.
function paintDistricts(m) {
  const W = m.w, H = m.h;
  const seeds = SEEDS.concat(ISLAND_SEEDS).map(([d, x, y]) => ({ d, x: PX(x), y: PY(y), z: m.zone[Math.floor(PY(y)) * W + Math.floor(PX(x))] })).filter((s) => s.z);
  const seeded = new Set(seeds.map((s) => s.z));
  // (each zone's seeds in their order; and the wobble's sines worked out once per row, column and diagonal - the same
  // numbers from the same arguments, without four of them for every tile)
  const byZone = new Map();
  for (const s of seeds) { let l = byZone.get(s.z); if (!l) byZone.set(s.z, (l = [])); l.push(s); }
  const sinY = new Float64Array(H), sinX = new Float64Array(W), sinS = new Float64Array(W + H), cosD = new Float64Array(W + H);
  for (let y = 0; y < H; y++) sinY[y] = Math.sin(y / 17.3);
  for (let x = 0; x < W; x++) sinX[x] = Math.sin(x / 15.7);
  for (let k = 0; k < W + H; k++) { sinS[k] = Math.sin(k / 9.1); cosD[k] = Math.cos((k - H) / 8.3); }   // (x + y; x - y + H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const z = m.zone[i];
    if (!seeded.has(z)) continue;
    if (x >= PX(PARK.x0) + 3 && x < PX(PARK.x1) - 3 && y >= PY(PARK.y0) + 3 && y < PY(PARK.y1) - 3) { m.dist[i] = 12; continue; }
    if (z === Z.CITY && x >= PX(ARTS.x0) && x < PX(ARTS.x1) && y >= PY(ARTS.y0) && y < PY(ARTS.y1)) { m.dist[i] = 46; continue; }
    const lx = LX(x), ly = LY(y);   // (the wobble: today's)
    const wx = x + 7 * sinY[ly] + 4 * sinS[lx + ly], wy = y + 7 * sinX[lx] + 4 * cosD[lx - ly + H];
    let best = null, bd = Infinity;
    for (const s of byZone.get(z)) {
      const d = (s.x - wx) ** 2 + (s.y - wy) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    if (best) m.dist[i] = best.d;
  }
  if (OPTS?.dists) OPTS.dists(m);   // (World v3's placed builds on the v3 land: its districts, shared/world3-land.js)
  // built-up districts start out as plain ground for the streets and lots; the rest keeps its
  // woods, scrub and sand
  for (let i = 0; i < W * H; i++) {
    if (!m.land[i]) continue;
    const st = DISTRICTS[m.dist[i]].style;
    if (STYLE[st] && st !== 'beach') m.tiles[i] = T.GRASS;
    else if (st === 'beach' && m.zone[i] !== Z.CITY && m.tiles[i] !== T.SAND) m.tiles[i] = T.GRASS;
    else if (st === 'airport') m.tiles[i] = m.distSea[i] <= 8 ? T.SAND : T.GRASS;
  }
  // inland lakes (fresh water: fishable like the river)
  m.lake = new Uint8Array(W * H);
  for (const [lx0, ly0, rx, ry] of LAKES) {
    pin(lx0, ly0);
    const lx = PX(lx0), ly = PY(ly0);
    for (let y = Math.floor(ly - ry - 1); y <= ly + ry + 1; y++) for (let x = Math.floor(lx - rx - 1); x <= lx + rx + 1; x++) {
      const k = ((x - lx) / rx) ** 2 + ((y - ly) / ry) ** 2 + 0.12 * Math.sin(LX(x) * 0.7 + LY(y) * 0.4);
      const i = y * W + x;
      if (k > 1 || x < 0 || y < 0 || x >= W || y >= H || !m.land[i]) continue;
      m.lake[i] = 1; m.river[i] = 1;
      m.tiles[i] = k < 0.4 ? T.DEEP : T.WATER;
    }
  }
  unpin();
}

// ---------------------------------------------------------------------------
// Road lines (px) for the network builder.
// Districts with a street plan of their own (no blocks from metro.js): Pine Hills' winding drives and
// courts, Greenfield Park. (Bayside Heights' crescents and their spokes are gone: a wheel of asphalt round a green
// with nothing built on it. The Arts District stands there now, on streets like the rest of the city's.)
const OWN_PLAN = new Set([0, 12]);
function layoutRoads(m, rand) {
  const W = m.w, H = m.h;
  const lines = [];
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : Math.floor(y) * W + Math.floor(x));
  const isLand = (x, y) => { const i = at(x, y); return i >= 0 && !!m.land[i]; };
  const zoneOf = (x, y) => { const i = at(x, y); return i < 0 ? 0 : m.zone[i]; };
  const distOf = (x, y) => { const i = at(x, y); return i < 0 ? WATER_D : m.dist[i]; };
  const seaD = (x, y) => { const i = at(x, y); return i < 0 ? 0 : m.distSea[i] / 4; };
  const rivD = (x, y) => { const i = at(x, y); return i < 0 ? 0 : m.distRiver[i] / 4; };
  const inPark = (x, y) => x > PARK.x0 + 2 && x < PARK.x1 - 2 && y > PARK.y0 + 2 && y < PARK.y1 - 2;
  // (a placed build, PL: the parts that lay their lines in today's coordinates - metro.js, islands.js, the countryside -
  // look the map up at the placed tile, and what they laid is placed after them, each point once)
  const seen = PL ? new WeakSet() : null;
  const mark = () => { if (PL) for (const l of lines) for (const p of l.pts) seen.add(p); };
  const placeNew = () => { if (PL) for (const l of lines) if (WD) WD.placeLine(l.pts, seen); else for (const p of l.pts) if (!seen.has(p)) { seen.add(p); p.x = QX(p.x); p.y = QY(p.y); } };
  const placed = (f) => (PL ? (x, y) => { pin(x, y); const r = f(PX(x), PY(y)); unpin(); return r; } : f);
  const back = (p) => (PL && p ? { x: IQX(p.x), y: IQY(p.y) } : p);

  // ring highway, its distance field and the frontage roads
  const ring = ringLine(PL ? (x, y) => [PX(x), PY(y)] : null);
  m.ring = ring;
  // distance to the ring (tiles) and which way it runs there (1 east-west, 2 north-south)
  const core = new Uint8Array(W * H);
  stampLine(ring, 20, (tx, ty) => { const i = at(tx, ty); if (i >= 0) core[i] = 1; });
  const cd = chamfer(m, core);
  const ringD = new Uint8Array(W * H).fill(255);
  const ringH = new Uint8Array(W * H);
  for (let ty = 1; ty < H - 1; ty++) for (let tx = 1; tx < W - 1; tx++) {
    const i = ty * W + tx;
    if (cd[i] >= 255) continue;
    ringD[i] = Math.round(cd[i] / 4);
    ringH[i] = Math.abs(cd[i + W] - cd[i - W]) >= Math.abs(cd[i + 1] - cd[i - 1]) ? 1 : 2;
  }
  m.ringD = ringD;
  m.railPts = OPTS?.noRail ? [] : railLine(m);   // (a place on the v3 land: the railway isn't the island's - world3-islands.js)
  const rD = (x, y) => { const i = at(x, y); return i < 0 ? 255 : ringD[i]; };
  lines.push({ pts: ring, kind: 'hwy', lvl: 1, name: 'Metro Ring' });
  const inner = offsetLoop(ring, BAND * TILE);
  const outer = offsetLoop(ring, -BAND * TILE).reverse();
  const frontOk = (x, y) => isLand(x, y) && (zoneOf(x, y) === Z.CITY) && !m.river[at(x, y)];
  const innerPieces = clipLine(inner, frontOk, 10 * TILE);
  const outerPieces = clipLine(outer, (x, y) => frontOk(x, y) && seaD(x, y) >= 3, 10 * TILE);
  for (const p of innerPieces) lines.push({ pts: p, kind: 'front', lvl: 0, name: 'Ring Road (inner)' });
  for (const p of outerPieces) lines.push({ pts: p, kind: 'front', lvl: 0, name: 'Ring Road (outer)' });

  // the streets of Metro City (metro.js): the avenues across the island, Broadway, and each district's own
  // irregular blocks, service alleys and plazas between them
  // (a placed build: the plan runs in the placed frame - its anchors placed, its pitches today's, its hashes on today's
  // coordinates: metro.js tf - so its lines are placed already)
  const metro = metroRoads({ m, Z, BAND, at, inPark: PL ? (x, y) => inPark(IX(x), IY(y)) : inPark, lines, ringH, styleOf: (d) => DISTRICTS[d].style, gridded: (d) => !OWN_PLAN.has(d), tf: PL ? { x: PX, y: PY, lx: LX, ly: LY } : null });
  mark();
  m.plazas = metro.plazas;
  // coast drives (around the city and Southbank, away from the ring) and river drives
  const coastOk = (x, y) => { const z = zoneOf(x, y); return (z === Z.CITY || z === Z.SOUTH) && rD(x, y) >= BAND + 1 && !inPark(IX(x), IY(y)); };
  const noCity = !!(PL && PL.key === 'none');   // (World v3b: today's Metro City isn't placed - its coast and river drives would be traced over nothing, off the frame)
  if (!noCity) for (const c of contours(m.distSea, W, H, 9 * 4, (x, y) => { const z = m.zone[y * W + x]; return z === Z.CITY || z === Z.SOUTH; }, Math.floor(PX(540)), Math.floor(PY(220)), Math.max(Math.ceil(PX(1060)), OPTS?.box?.[2] ?? 0), Math.max(Math.ceil(PY(920)), OPTS?.box?.[3] ?? 0))) {   // (OPTS.box: a place's land reaching past today's - Metro City's new east shore)
    for (const p of clipLine(smoothLine(c, 40), coastOk, 14 * TILE, 12)) lines.push({ pts: p, kind: 'drive', lvl: 0, name: 'Coast Drive' });
  }
  if (!noCity) for (const c of contours(m.distRiver, W, H, 8 * 4, (x, y) => { const z = m.zone[y * W + x]; return (z === Z.CITY || z === Z.SOUTH) && m.distSea[y * W + x] > 10 * 4; }, Math.floor(PX(700)), Math.floor(PY(540)), Math.ceil(PX(1060)), Math.ceil(PY(800)))) {
    for (const p of clipLine(smoothLine(c, 40), coastOk, 14 * TILE, 12)) lines.push({ pts: p, kind: 'drive', lvl: 0, name: 'Riverside Drive' });
  }
  // Pine Hills: winding collectors with cul-de-sacs off them
  const phOk = (x, y) => isLand(x, y) && zoneOf(x, y) === Z.SOUTH && distOf(x, y) !== 6 && seaD(x, y) >= 8 && rivD(x, y) >= 7;
  const collectors = [
    cubic({ x: 790, y: 735 }, { x: 830, y: 690 }, { x: 880, y: 790 }, { x: 935, y: 715 }, 24),
    cubic({ x: 795, y: 790 }, { x: 850, y: 830 }, { x: 870, y: 740 }, { x: 932, y: 780 }, 24),
    cubic({ x: 845, y: 700 }, { x: 860, y: 740 }, { x: 830, y: 770 }, { x: 850, y: 815 }, 18),
  ].map((c) => c.map((p) => ({ x: PX(p.x) * TILE, y: PY(p.y) * TILE })));
  for (const c of collectors) {
    for (const p of clipLine(c, phOk, 12 * TILE, 12)) {
      lines.push({ pts: p, kind: 'drive', lvl: 0, name: 'Pine Hills Drive' });
      // cul-de-sacs every ~26 tiles, alternating sides
      const L = measure(p);
      let side = 1;
      for (let s = 12 * TILE; s < L - 10 * TILE; s += 26 * TILE) {
        const q = pointAt(p, s);
        const nx = -q.ty * side, ny = q.tx * side;
        side = -side;
        const len = (14 + rand() * 8) * TILE;
        const bend = (rand() - 0.5) * 0.6;
        const c2 = { x: q.x + nx * len * 0.6 + q.tx * len * bend, y: q.y + ny * len * 0.6 + q.ty * len * bend };
        const end = { x: q.x + nx * len, y: q.y + ny * len };
        const sac = quad({ x: q.x, y: q.y }, c2, end, 10);
        // stop short of anything else (it must stay a dead end)
        const ok = (x, y) => phOk(x, y) && (Math.hypot(x * TILE - q.x, y * TILE - q.y) < 4 * TILE || !nearLine(lines, x * TILE, y * TILE, 9 * TILE, p));
        const piece = clipLine(sac, ok, 8 * TILE, 12)[0];
        if (piece && Math.hypot(piece[0].x - q.x, piece[0].y - q.y) < 2 * TILE) lines.push({ pts: piece, kind: 'minor', lvl: 0, name: 'Court', culdesac: true });
      }
    }
  }

  // highway interchanges: diamonds where the ring crosses an avenue (citylayout.js diamondRamp). Each carriageway
  // gets an off-ramp before the avenue and an on-ramp after it, meeting the avenue at their own signalled
  // junction out beside the bridge (the frontage roads keep their own junctions further out).
  const crossS = [], crossAt = [];
  for (const g of metro.aves.filter((q) => q.kind === 'ave' || q.kind === 'blvd')) {
    for (let k = 0; k + 1 < g.pts.length; k++) {
      for (let j = 0; j + 1 < ring.length; j++) {
        const a = g.pts[k], b = g.pts[k + 1], c = ring[j], d = ring[j + 1];
        const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
        if (Math.abs(den) < 1e-9) continue;
        const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
        const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        crossS.push(c.s + (d.s - c.s) * u);
        crossAt.push({ s: c.s + (d.s - c.s) * u, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: (b.x - a.x) / l, dy: (b.y - a.y) / l, ave: g });
      }
    }
  }
  m.ringCross = crossS;
  const keep = crossS.concat(m.railRingCross || []);
  const sites = rampSites(ring, crossS, keep);
  const HWY = ROAD_KINDS.hwy, laneOut = laneOffset({ w: HWY.w * TILE, nl: HWY.nl, median: HWY.median, oneway: false }, 0);
  const RAMP_O = { lane: laneOut, aux: laneOut + (HWY.w * TILE / 2 - HWY.median / 2) / HWY.nl, D: 320 };
  m.ramps = [];
  for (const s of sites) {
    const cx = crossAt.find((c) => Math.abs(c.s - s) < 1);
    if (!cx) continue;
    for (const dir of [1, -1]) {
      const pair = [true, false].map((off) => diamondRamp(ring, s, cx, dir, off, RAMP_O));
      // both ramps of a side, or neither: their foot and run-out on land, the junction on the avenue's land
      if (pair.some((r) => !r)) continue;
      // (the lower half of a ramp is an embankment and a street: it can't stand in the water)
      const wet = (r) => {
        const P = r.pts.map((q) => ({ x: q.x, y: q.y })), len = measure(P), mid = (r.zr[0] + r.zr[1]) / 2;
        return P.some((q) => { const low = r.z0 > 0.5 ? q.s / len > mid : q.s / len < mid; return low && (!isLand(q.x / TILE, q.y / TILE) || !isLand(q.x / TILE + 2, q.y / TILE) || !isLand(q.x / TILE - 2, q.y / TILE)); });
      };
      if (pair.some(wet)) continue;
      // nor cross another street on the ground (the frontage road, a side street): only the avenue it meets
      const near = lines.filter((l) => l.lvl === 0 && l !== cx.ave && l.pts.length >= 2);
      const crosses = (r) => {
        const P = r.pts.map((q) => ({ x: q.x, y: q.y })), len = measure(P), mid = (r.zr[0] + r.zr[1]) / 2, hwR = ROAD_KINDS.ramp.w * TILE / 2;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const q of P) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
        const cand = near.filter((l) => { const b = l.box || (l.box = l.pts.reduce((a, q) => [Math.min(a[0], q.x), Math.min(a[1], q.y), Math.max(a[2], q.x), Math.max(a[3], q.y)], [Infinity, Infinity, -Infinity, -Infinity])); return b[0] < x1 + 500 && b[2] > x0 - 500 && b[1] < y1 + 500 && b[3] > y0 - 500; });
        return P.some((q) => {
          const low = r.z0 > 0.5 ? q.s / len > mid : q.s / len < mid;
          if (!low || Math.hypot(q.x - r.end.x, q.y - r.end.y) < 260) return false;   // (the end meets the avenue)
          return cand.some((l) => { const pr = project(l.pts.map((p) => ({ x: p.x, y: p.y })), q); return pr && pr.d < hwR + ((ROAD_KINDS[l.kind] || ROAD_KINDS.st).w * TILE) / 2 + 24; });
        });
      };
      if (pair.some(crosses)) continue;
      pair.forEach((r, k) => {
        const off = k === 0;
        lines.push({ pts: r.pts, kind: 'ramp', lvl: 'ramp', z0: r.z0, z1: r.z1, zr: r.zr, name: off ? `Exit to ${cx.ave.name || 'the avenue'}` : `On-ramp from ${cx.ave.name || 'the avenue'}` });
        m.ramps.push({ s, dir, off, foot: r.foot, end: r.end, ave: cx.ave.name || '' });
      });
    }
  }

  // Dry Creek: the county road east, the farm road north-south, back into Southside
  const ruralOk = (x, y) => isLand(x, y) && seaD(x, y) >= 6;
  const county = [{ x: 1036 * TILE, y: 528 * TILE }, { x: 1140 * TILE, y: 528 * TILE }, { x: 1200 * TILE, y: 514 * TILE }].map((q) => ({ x: QX(q.x), y: QY(q.y) }));
  for (const p of clipLine(county, ruralOk, 10 * TILE)) lines.push({ pts: p, kind: 'rural', lvl: 0, name: 'County Road' });
  const farmRd = [{ x: 1140 * TILE, y: 452 * TILE }, { x: 1140 * TILE, y: 690 * TILE }, { x: 1110 * TILE, y: 730 * TILE }, { x: 1040 * TILE, y: 734 * TILE }].map((q) => ({ x: QX(q.x), y: QY(q.y) }));
  for (const p of clipLine(rounded(farmRd, 18 * TILE), ruralOk, 10 * TILE)) lines.push({ pts: p, kind: 'rural', lvl: 0, name: 'Farm Road' });
  // the Eastern Parkway: where town meets the country, every street from the grid ends on it
  for (const p of clipLine([{ x: QX(1047 * TILE), y: QY(296 * TILE) }, { x: QX(1047 * TILE), y: QY(910 * TILE) }], (x, y) => isLand(x, y) && seaD(x, y) >= 4 && !m.river[at(x, y)], 10 * TILE)) lines.push({ pts: p, kind: 'art', lvl: 0, name: 'Eastern Parkway' });

  // the other islands, the highways and bridges between them (islands.js)
  const ctx = {
    m, lines, rand, Z, isLand: placed(isLand), zoneOf: placed(zoneOf), seaD: placed(seaD),
    lake: placed((x, y) => { const i = at(x, y); return i >= 0 && !!m.lake[i]; }),
    metroWestEnd: back(metro.westEnd), metroNorthEnd: PL ? (x) => back(metro.northEnd(x)) : metro.northEnd, metroSouthEnd: PL ? (x) => back(metro.southEnd(x)) : metro.southEnd,
    ownShore: PL && OPTS?.ownShore ? (x, y) => back(OPTS.ownShore(Math.floor(PX(x)), Math.floor(PY(y)))) : OPTS?.ownShore,   // (World v3's island builds only: where a road from another island meets this one's shore)
  };
  mark();
  m.islandRings = islandRoads(ctx);
  placeNew();
  stationAccess(m, lines, isLand, seaD);
  // campgrounds, roadside stops, masts, wind farms... out in the wild, each with its own road in
  const avoid = (OPTS?.airports || AIRPORTS).map((A) => airportPlan(A)).flatMap((A) => [A.runway, A.apron, A.taxi, A.terminal, ...A.hangars].map(([x, y, w, h]) => [x - 5, y - 5, w + 10, h + 10])).concat(FIELDS.map(([x, y, w, h]) => (pin(x, y), [PTX(x) - 2, PTY(y) - 2, w + 4, h + 4])), FARM_FIELDS.map(([x, y, w, h]) => [PTX(x) - 2, PTY(y) - 2, w + 4, h + 4]));
  unpin();
  // (a placed build: the sites are looked for round their spots placed, in the place's frame - countryside.js `at`; the
  // lots keep their size)
  if (PL) countrysideRoads({ m, lines, isLand, seaD, lake: (x, y) => { const i = at(x, y); return i >= 0 && !!m.lake[i]; }, wildAt: (tx, ty) => wildAt(m, tx, ty), avoid, at: (x, y) => (pin(x, y), [PTX(x), PTY(y)]) });
  else countrysideRoads({ m, lines, isLand, seaD, lake: (x, y) => { const i = at(x, y); return i >= 0 && !!m.lake[i]; }, wildAt: (tx, ty) => wildAt(m, tx, ty), avoid });
  unpin();
  return lines;
}

// The car parks beside the country stations: asphalt, and a row of spaces down each long side
// that parked cars turn up in now and then.
// Subway entrances: before the blocks are cut up, each underground stop claims a small paved
// plaza on the street nearest its platform - room for the entrance kiosk (stairs down, with its
// railings, lamps and sign), the countdown board and a marked queue lane beside the mouth. The
// plaza fronts a street on its south side where it can (the street at the bottom, like the rest
// of the art), else on its north side.
export const SUBWAY_PLAZA = { w: 8, h: 4 };
function reserveSubwayPlazas(m, lines = null) {
  m.subwayPlazas = [];
  const pts = m.railPts, { w: PW, h: PH } = SUBWAY_PLAZA;
  const free = (i) => m.land[i] && m.tiles[i] === T.GRASS && !m.reserve[i] && !m.deck[i];
  const stops = pts.length ? stationIndex(m, pts).map(({ name, i }) => ({ name, q: pts[i] })) : [];
  // (World v3's subway lines, shared/world3-subway.js: a stop on each track, one plaza for the two)
  for (const line of lines || []) {
    if (!line.subway) continue;
    for (const { name, i } of stationIndex(m, line.pts, line)) if (!stops.some((o) => o.name === name)) stops.push({ name, q: line.pts[i], R: 48 });   // (further afield in the dense core)
  }
  // (a World v3 subway stop with no such plaza near - a park, a lot kept for later - takes grass kept for anything but
  // the railway, another plaza or a deck)
  const loose = (i) => m.land[i] && m.tiles[i] === T.GRASS && !(m.reserve[i] & (2 | 8 | 16)) && !m.deck[i];
  for (const { name, q, R = 30 } of stops) {
    if (!q.under) continue;
    const cx = Math.floor(q.x / TILE), cy = Math.floor(q.y / TILE);
    let best = null, found = false;
    for (const ok0 of R > 30 ? [free, loose] : [free]) for (let ty = cy - R; ty <= cy + R && !(ok0 === loose && found); ty++) for (let tx = cx - R; tx <= cx + R; tx++) {
      let ok = true;
      for (let y = 0; y < PH && ok; y++) for (let x = 0; x < PW; x++) if (!ok0((ty + y) * m.w + tx + x)) { ok = false; break; }
      if (!ok) continue;
      let south = true, north = true, ns = 0, nn = 0;
      for (let x = 0; x < PW; x++) {
        if (m.tileAt(tx + x, ty + PH) !== T.SIDEWALK) south = false; else ns++;
        if (m.tileAt(tx + x, ty - 1) !== T.SIDEWALK) north = false; else nn++;
      }
      if (ok0 === loose) { south = ns >= PW - 2; north = nn >= PW - 2; }   // (the loose pass: most of its edge on the pavement)
      if (!south && !north) continue;
      const d = Math.hypot((tx + PW / 2) * TILE - q.x, (ty + PH / 2) * TILE - q.y) + (south ? 0 : 2000); // the street below it whenever possible
      if (!best || d < best.d) best = { name, x: tx, y: ty, w: PW, h: PH, south, d };
      if (ok0 === free) found = true;
    }
    if (!best) continue;
    for (let y = best.y; y < best.y + PH; y++) for (let x = best.x; x < best.x + PW; x++) { m.tiles[y * m.w + x] = T.PLAZA; m.reserve[y * m.w + x] |= 16; }
    m.subwayPlazas.push(best);
  }
}

function buildStationLots(m) {
  for (const l of m.stationLots || []) {
    for (let y = l.y; y < l.y + l.h; y++) for (let x = l.x; x < l.x + l.w; x++) {
      const i = y * m.w + x;
      if (!m.land[i] || m.tiles[i] === T.ROAD) continue;
      m.tiles[i] = T.LOT; m.reserve[i] |= 16;
    }
    const spots = [];
    if (l.along) for (let x = l.x + 1.5; x < l.x + l.w - 1; x += 2) { spots.push({ x: x * TILE, y: (l.y + 1.3) * TILE, a: Math.PI / 2 }); spots.push({ x: x * TILE, y: (l.y + l.h - 1.3) * TILE, a: -Math.PI / 2 }); }
    else for (let y = l.y + 1.5; y < l.y + l.h - 1; y += 2) { spots.push({ x: (l.x + 1.3) * TILE, y: y * TILE, a: 0 }); spots.push({ x: (l.x + l.w - 1.3) * TILE, y: y * TILE, a: Math.PI }); }
    l.spots = spots;
    for (const sp of spots) m.parking.push({ ...sp, sparse: true }); // a country car park: only a car or two
  }
}

// Stations out in open country (no road anywhere near the platform) get a car park beside the
// track and a county road out to the nearest road of the network, so you can drive to the train
// and maybe find a car to take when you get off.
const STATION_LOT = { w: 14, h: 8 };
function stationAccess(m, lines, isLand, seaD) {
  m.stationLots = [];
  const pts = m.railPts;
  const ok = (l) => l.lvl === 0 && !['hwy', 'ramp', 'front'].includes(l.kind);
  for (const [name, tx, ty] of RAIL_STATIONS) {
    let best = null, bd = Infinity;
    for (const p of pts) { const d = Math.hypot(p.x - QX(tx * TILE), p.y - QY(ty * TILE)); if (d < bd) { bd = d; best = p; } }
    if (!best || best.under) continue;
    let near = Infinity, tgt = null;
    for (const l of lines) {
      if (!ok(l)) continue;
      for (let k = 0; k < l.pts.length - 1; k++) {
        const a = l.pts[k], b = l.pts[k + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((best.x - a.x) * dx + (best.y - a.y) * dy) / l2));
        const x = a.x + dx * t, y = a.y + dy * t, d = Math.hypot(x - best.x, y - best.y);
        if (d < near) { near = d; tgt = { x, y }; }
      }
    }
    if (near < 16 * TILE || !tgt) continue; // in town: the streets come right up to it
    // the car park on the dry side of the track, a little off it
    const i = pts.indexOf(best), q = pts[(i + 1) % pts.length];
    const a = Math.atan2(q.y - best.y, q.x - best.x), nx = -Math.sin(a), ny = Math.cos(a);
    const score = (sd) => { let n = 0; for (let d = 140; d <= 460; d += 32) { const x = best.x + nx * sd * d, y = best.y + ny * sd * d; if (isLand(Math.floor(x / TILE), Math.floor(y / TILE)) && seaD(Math.floor(x / TILE), Math.floor(y / TILE)) > 4) n++; } return n - (Math.sign((tgt.x - best.x) * nx + (tgt.y - best.y) * ny) === sd ? 0 : 0.5); };
    const side = score(1) >= score(-1) ? 1 : -1;
    const cx = best.x + nx * side * (PLATFORM_OUT + 6 * TILE), cy = best.y + ny * side * (PLATFORM_OUT + 6 * TILE);
    const along = Math.abs(Math.cos(a)) >= 0.7; // the long side of the car park lies along the track
    const lw = along ? STATION_LOT.w : STATION_LOT.h, lh = along ? STATION_LOT.h : STATION_LOT.w;
    const lot = { name, x: Math.round(cx / TILE - lw / 2), y: Math.round(cy / TILE - lh / 2), w: lw, h: lh, side, along };
    m.stationLots.push(lot);
    // the access road: from the car park's entrance (its far side from the track) out to the network
    const ex = (lot.x + lot.w / 2) * TILE + nx * side * (STATION_LOT.h / 2 + 1) * TILE, ey = (lot.y + lot.h / 2) * TILE + ny * side * (STATION_LOT.h / 2 + 1) * TILE;
    const road = rounded([{ x: (lot.x + lot.w / 2) * TILE, y: (lot.y + lot.h / 2) * TILE }, { x: ex, y: ey }, { x: tgt.x, y: tgt.y }], 6 * TILE);
    lines.push({ pts: road, kind: 'rural', lvl: 0, name: `${name} Station Road`, culdesac: true });
  }
}

// Make the network hang together: a road that just stops gets joined to the nearest road ahead
// of it of about its own rank (a street to a street or an avenue, a dirt track to a county road;
// only arterials and county roads meet a highway), then the graph is rebuilt. Designed dead ends
// (cul-de-sacs, lanes to the shore) are left alone. Finally a one-way piece you could drive into
// but not out of becomes two-way.
const CONNECT_R = { hwy: 40, ave: 36, blvd: 36, art: 30, front: 30, drive: 28 }; // tiles; everything else 22
const ONTO_HWY = new Set(['ave', 'blvd', 'art', 'rural', 'front']);
// Streets and lanes don't cross a ground-level highway: they stop short of it (and get joined
// to something else or turned into a cul-de-sac); arterials and county roads cross at junctions.
const CROSS_HWY = new Set(['ave', 'blvd', 'art', 'rural', 'front', 'hwy', 'ramp']);
// a cul-de-sac bulb's radius (tiles) for a road of half width hw (px), and the outer edge of its pavement ring (px) for a
// line (rasterRoads lays them)
const bulbR = (hw) => Math.max(3.6, hw / TILE + 0.8);
const bulbRing = (l) => (bulbR(((l.w || (ROAD_KINDS[l.kind] || ROAD_KINDS.st).w) * TILE) / 2) + 2) * TILE;
function clipAtHighways(lines) {
  const hw = lines.filter((l) => l.kind === 'hwy' && l.lvl === 0);
  const boxOf = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; } return { x0, y0, x1, y1 }; };
  for (const h of hw) h.box = boxOf(h.pts);
  const out = [];
  for (const l of lines) {
    if (CROSS_HWY.has(l.kind) || l.lvl !== 0) { out.push(l); continue; }
    const pts = l.pts.map((p) => ({ x: p.x, y: p.y }));
    const L = measure(pts);
    const lb = boxOf(pts);
    const cuts = [];
    for (const h of hw) {
      if (lb.x1 < h.box.x0 - 300 || lb.x0 > h.box.x1 + 300 || lb.y1 < h.box.y0 - 300 || lb.y0 > h.box.y1 + 300) continue;
      for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j + 1 < h.pts.length; j++) {
        const x = segX(pts[i], pts[i + 1], h.pts[j], h.pts[j + 1]);
        if (x) cuts.push(pts[i].s + (pts[i + 1].s - pts[i].s) * x.t);
      }
    }
    // (3 tiles clear of the highway's edge. World v3: a town street's cut end gets a turning circle - rasterRoads' bulb,
    // its pavement ring 2 tiles round it - so it stops that much further back, 3 tiles of verge between the ring and the
    // highway's edge: the owner, 2026-10-23, "two cul-de-sacs touching the major arterial road")
    const gap = ROAD_KINDS.hwy.w * TILE / 2 + 3 * TILE + (WD && CITY_KINDS.has(l.kind) ? bulbRing(l) : 0);
    // an end that stops right beside a highway is pulled back too (it would snap onto it)
    const near = (q) => hw.some((h) => { if (q.x < h.box.x0 - gap || q.x > h.box.x1 + gap || q.y < h.box.y0 - gap || q.y > h.box.y1 + gap) return false; const pr = project(h.pts, q); return pr && pr.d < gap; });
    if (near(pts[0])) { let s1 = 0; while (s1 < L && near(pointAt(pts, s1))) s1 += 16; cuts.push(Math.min(L, s1) - gap); }
    if (near(pts[pts.length - 1])) { let s1 = L; while (s1 > 0 && near(pointAt(pts, s1))) s1 -= 16; cuts.push(Math.max(0, s1) + gap); }
    if (!cuts.length) { out.push(l); continue; }
    let s0 = 0;
    const keep = [];
    for (const c of cuts.sort((a, b) => a - b)) { if (c - gap > s0) keep.push([s0, c - gap]); s0 = Math.max(s0, c + gap); }
    if (s0 < L) keep.push([s0, L]);
    for (const [a0, a1] of keep) {
      if (a1 - a0 < 6 * TILE) continue;
      const piece = [pointAt(pts, a0)];
      for (const p of pts) if (p.s > a0 && p.s < a1) piece.push({ x: p.x, y: p.y });
      piece.push(pointAt(pts, a1));
      out.push({ ...l, pts: piece.map((p) => ({ x: p.x, y: p.y })) });
    }
  }
  lines.length = 0;
  lines.push(...out);
}

function repairRoads(m, lines, seed) {
  const W = m.w, H = m.h;
  clipAtHighways(lines);
  const wetAt = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); return tx < 0 || ty < 0 || tx >= W || ty >= H || !m.land[ty * W + tx] || !!m.lake[ty * W + tx]; };
  const lower = (a, b) => { let k = (ROAD_RANK[a] ?? 3) <= (ROAD_RANK[b] ?? 3) ? a : b; if (k === 'hwy' || k === 'ramp') k = k === a ? b : a; if (k === 'hwy' || k === 'ramp') k = 'art'; if (k === 'alley') k = k === a ? b : a; if (k === 'alley') k = 'st'; return k === 'front' ? 'art' : k; };
  let net = null;
  const hwys = lines.filter((l) => l.kind === 'hwy' && l.lvl === 0);
  const crossesHwy = (a, b) => hwys.some((h) => { for (let j = 0; j + 1 < h.pts.length; j++) if (segX(a, b, h.pts[j], h.pts[j + 1])) return true; return false; });
  for (let iter = 0; iter < 4; iter++) {
    net = buildNetwork(lines, seed);
    const add = [];
    for (const n of net.nodes) {
      if (n.lvl !== 0 || n.edges.length !== 1) continue;
      const e = net.edges[n.edges[0]];
      if (e.lvl !== 0 || e.culdesac || e.kind === 'ramp') continue;
      const pts = e.a === n.id ? e.pts : e.pts.slice().reverse();
      let k = 1;
      while (k < pts.length - 1 && Math.hypot(pts[k].x - pts[0].x, pts[k].y - pts[0].y) < 64) k++;
      let ox = pts[0].x - pts[k].x, oy = pts[0].y - pts[k].y;
      const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
      const rank = ROAD_RANK[e.kind] ?? 3;
      const R = (CONNECT_R[e.kind] || 22) * TILE;
      let best = null;
      for (const o of net.edges) {
        if (o === e || o.lvl !== 0) continue;
        const ro = ROAD_RANK[o.kind] ?? 3;
        if (o.kind === 'hwy' || e.kind === 'hwy' ? !(ONTO_HWY.has(e.kind) || ONTO_HWY.has(o.kind) || (o.kind === 'hwy' && e.kind === 'hwy')) : Math.abs(ro - rank) > 2) continue;
        const bb = o.bb || (o.bb = { x0: Math.min(...o.pts.map((q) => q.x)), y0: Math.min(...o.pts.map((q) => q.y)), x1: Math.max(...o.pts.map((q) => q.x)), y1: Math.max(...o.pts.map((q) => q.y)) });
        if (n.x < bb.x0 - R || n.x > bb.x1 + R || n.y < bb.y0 - R || n.y > bb.y1 + R) continue;
        const pr = project(o.pts, n);
        if (!pr || pr.d > R || pr.d < 6) continue;
        const dx = pr.x - n.x, dy = pr.y - n.y;
        const cos = (dx * ox + dy * oy) / pr.d;
        if (cos < 0.25) continue;
        let dry = true;
        for (let t = 16; t < pr.d; t += 16) if (wetAt(n.x + dx * t / pr.d, n.y + dy * t / pr.d)) { dry = false; break; }
        if (!dry) continue;
        const kind = lower(e.kind, o.kind);
        if (!CROSS_HWY.has(kind) && o.kind !== 'hwy' && crossesHwy(n, { x: pr.x, y: pr.y })) continue;
        const score = pr.d * (1.8 - cos);
        if (!best || score < best.score) best = { score, x: pr.x + (dx / pr.d) * 4, y: pr.y + (dy / pr.d) * 4, o };
      }
      if (best) add.push({ pts: [{ x: n.x, y: n.y }, { x: best.x, y: best.y }], kind: lower(e.kind, best.o.kind), lvl: 0, name: e.name || best.o.name });
    }
    if (!add.length) break;
    lines.push(...add);
  }
  if (WD && joinDeadEnds(lines, net, wetAt) + setBulbsBack(lines, net)) net = buildNetwork(lines, seed);
  fixOneWays(net);
  return net;
}

// Two town streets' dead ends within JOIN_REACH of each other, neither pointing away from the other (World v3): one
// street through - the two lines joined end to end (a jog where they were offset; a hand plan's street left as drawn,
// the other carried on to meet it) - instead of two turning circles side by side. -> how many were joined (the caller rebuilds the network).
const JOIN_REACH = 14 * TILE;
function joinDeadEnds(lines, net, wetAt) {
  const ends = [];
  for (const n of net.nodes) {
    if (n.lvl !== 0 || n.edges.length !== 1) continue;
    const e = net.edges[n.edges[0]];
    if (!e || e.lvl !== 0 || !CITY_KINDS.has(e.kind) || BIG_ROAD.has(e.kind)) continue;
    const near = (p) => Math.abs(p.x - n.x) < 2 && Math.abs(p.y - n.y) < 2;
    const l = lines.find((q) => q.lvl === 0 && q.kind === e.kind && q.pts.length >= 2 && (near(q.pts[0]) || near(q.pts[q.pts.length - 1])));
    if (!l || l.culdesac) continue;   // (a mews or a court ends in its circle)
    const atStart = near(l.pts[0]), p0 = atStart ? l.pts[1] : l.pts[l.pts.length - 2], d = Math.hypot(n.x - p0.x, n.y - p0.y) || 1;
    ends.push({ n, l, atStart, ux: (n.x - p0.x) / d, uy: (n.y - p0.y) / d });
  }
  let joined = 0;
  const used = new Set();
  for (let i = 0; i < ends.length; i++) {
    const A = ends[i];
    if (used.has(A.l)) continue;
    let best = null;
    for (let j = 0; j < ends.length; j++) {
      const B = ends[j];
      if (j === i || B.l === A.l || used.has(B.l) || B.l.kind !== A.l.kind || (A.l.hand && B.l.hand)) continue;
      const dx = B.n.x - A.n.x, dy = B.n.y - A.n.y, D = Math.hypot(dx, dy);
      if (D < 1 || D > JOIN_REACH || A.ux * dx + A.uy * dy < -0.2 * D || -(B.ux * dx + B.uy * dy) < -0.2 * D) continue;
      let dry = true;
      for (let t = 16; t < D; t += 16) if (wetAt(A.n.x + dx * t / D, A.n.y + dy * t / D)) { dry = false; break; }
      // (across no other road)
      if (dry) for (const o of lines) {
        if (o === A.l || o === B.l || o.lvl !== 0 || o.pts.some((q) => Math.hypot(q.x - A.n.x, q.y - A.n.y) < 6 || Math.hypot(q.x - B.n.x, q.y - B.n.y) < 6)) continue;   // (a line ending at either end too: the same street's)
        for (let k = 0; k + 1 < o.pts.length && dry; k++) if (segX(A.n, B.n, o.pts[k], o.pts[k + 1])) dry = false;
        if (!dry) break;
      }
      if (dry && (!best || D < best.D)) best = { B, D };
    }
    if (!best) continue;
    const B = best.B;
    if (A.l.hand || B.l.hand) {
      // (a hand plan's street stays as drawn: the other is carried on to its end, the two meeting there)
      const [G, H] = A.l.hand ? [B, A] : [A, B];
      if (G.atStart) G.l.pts.unshift({ x: H.n.x, y: H.n.y }); else G.l.pts.push({ x: H.n.x, y: H.n.y });
      measure(G.l.pts);
    } else {
      const P1 = A.atStart ? A.l.pts.slice().reverse() : A.l.pts.slice(), P2 = B.atStart ? B.l.pts.slice() : B.l.pts.slice().reverse();
      A.l.pts = [...P1, ...P2].map((p) => ({ x: p.x, y: p.y }));
      measure(A.l.pts);
      lines.splice(lines.indexOf(B.l), 1);
    }
    used.add(A.l); used.add(B.l);
    joined++;
  }
  return joined;
}

// (notes 2, the owner: "I like the random cul-de-sac or turnouts in the city but this formation seems off": a turning
// circle jammed against a side street - a stub a few tiles long off a street with its bulb lying over that street's
// asphalt, or two streets' dead ends side by side, their circles overlapping): a side street's ring must leave a tile
// of verge to any other street's asphalt too, cut back the same way - and two dead ends that close are joined first)
// World v3 (the owner, 2026-10-23: "Weird intersection formation here with two cul-de-sacs touching the major arterial
// road"): a town street's dead end whose turning circle - rasterRoads' bulb and its pavement ring - would reach a bigger
// road (the highway, an avenue, an arterial) is cut back along itself until 3 tiles of verge are left between the ring
// and that road's edge; a stub that can't clear it (a few tiles of road on past a junction) is cut back to the junction
// (a T). -> how many ends were moved (the caller rebuilds the network).
const BIG_ROAD = new Set(['hwy', 'ramp', 'ave', 'blvd', 'front', 'art', 'drive']);
function setBulbsBack(lines, net) {
  const big = lines.filter((l) => l.lvl === 0 && (BIG_ROAD.has(l.kind) || CITY_KINDS.has(l.kind)));
  const verge = (o) => (BIG_ROAD.has(o.kind) ? 3 : 1) * TILE;
  const box = new Map(big.map((l) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of l.pts) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; } return [l, [x0, y0, x1, y1]]; }));
  const hwOf = (l) => ((l.w || (ROAD_KINDS[l.kind] || ROAD_KINDS.st).w) * TILE) / 2;
  // the big road whose verge the ring at q would cut into, and how near (null: clear)
  const blocker = (own, q, R) => {
    for (const o of big) {
      if (o === own) continue;
      const bb = box.get(o), need = hwOf(o) + R + verge(o);
      if (q.x < bb[0] - need || q.x > bb[2] + need || q.y < bb[1] - need || q.y > bb[3] + need) continue;
      const pr = project(o.pts, q);
      if (pr && pr.d < need) return { o, pr };
    }
    return null;
  };
  let moved = 0;
  for (const n of net.nodes) {
    if (n.lvl !== 0 || n.edges.length !== 1) continue;
    const e = net.edges[n.edges[0]];
    if (!e || e.lvl !== 0 || !CITY_KINDS.has(e.kind)) continue;
    const near = (p) => Math.abs(p.x - n.x) < 2 && Math.abs(p.y - n.y) < 2;
    // (every line ending here: a road carried on to another can lie along the last stretch of one)
    for (const l of lines.filter((q) => q.lvl === 0 && q.kind === e.kind && q.pts.length >= 2 && (near(q.pts[0]) || near(q.pts[q.pts.length - 1])))) {
      const R = bulbRing(l);
      if (!blocker(l, n, R)) continue;
      if (l.hand && !BIG_ROAD.has(blocker(l, n, R).o.kind)) continue;   // (a hand plan's street ends where it was drawn: only a big road moves it)
      const atStart = near(l.pts[0]);
      const pts = (atStart ? l.pts.slice().reverse() : l.pts.slice()).map((p) => ({ x: p.x, y: p.y }));
      const L = measure(pts);
      let cut = null;
      for (let s = L - TILE / 2; s > 0; s -= TILE / 2) {
        const q = pointAt(pts, s), b = blocker(l, q, R);
        if (!b) { cut = { s, end: { x: q.x, y: q.y } }; break; }
        // (on the big road's roadway: the junction the stub hangs off - the street ends on it, 4 px past its centre line,
        // as repairRoads joins one)
        if (b.pr.d < hwOf(b.o) && b.pr.d > 1) { cut = { s, end: { x: b.pr.x + ((b.pr.x - q.x) / b.pr.d) * 4, y: b.pr.y + ((b.pr.y - q.y) / b.pr.d) * 4 } }; break; }
      }
      const keep = cut ? pts.filter((p) => p.s < cut.s - 1).map((p) => ({ x: p.x, y: p.y })) : [];
      if (cut) keep.push(cut.end);
      let kl = 0;
      for (let k = 1; k < keep.length; k++) kl += Math.hypot(keep[k].x - keep[k - 1].x, keep[k].y - keep[k - 1].y);
      if (keep.length < 2 || kl < TILE) lines.splice(lines.indexOf(l), 1);   // (all of it by the big road: it goes)
      else l.pts = atStart ? keep.reverse() : keep;
      moved++;
    }
  }
  return moved;
}

// One-way edges whose ends aren't mutually reachable become two-way (so nothing gets trapped).
function fixOneWays(net) {
  for (let pass = 0; pass < 3; pass++) {
    const N = net.nodes.length;
    const adj = net.nodes.map((n) => Object.values(n.links));
    const radj = net.nodes.map(() => []);
    adj.forEach((l, i) => l.forEach((j) => radj[j].push(i)));
    const order = [], seen = new Uint8Array(N);
    for (let s0 = 0; s0 < N; s0++) {
      if (seen[s0]) continue;
      const st = [[s0, 0]]; seen[s0] = 1;
      while (st.length) { const top = st[st.length - 1]; if (top[1] < adj[top[0]].length) { const v = adj[top[0]][top[1]++]; if (!seen[v]) { seen[v] = 1; st.push([v, 0]); } } else { order.push(top[0]); st.pop(); } }
    }
    const comp = new Int32Array(N).fill(-1);
    let c = 0;
    for (let k = N - 1; k >= 0; k--) { const s0 = order[k]; if (comp[s0] >= 0) continue; const st = [s0]; comp[s0] = c; while (st.length) { const u = st.pop(); for (const v of radj[u]) if (comp[v] < 0) { comp[v] = c; st.push(v); } } c++; }
    let changed = false;
    for (const e of net.edges) {
      if (!e.oneway || e.lvl !== 0 || comp[e.a] === comp[e.b]) continue;
      e.oneway = false; e.nl = 1;
      net.nodes[e.a].links[e.id] = e.b; net.nodes[e.b].links[e.id] = e.a;
      changed = true;
    }
    if (!changed) break;
  }
}

function nearLine(lines, x, y, r, except) {
  for (const l of lines) {
    if (l.pts === except || l.lvl === 1 || l.lvl === 'ramp') continue;
    const p0 = l.pts[0];
    if (l.pts.length === 2 && Math.abs(p0.x - x) > 20000 && Math.abs(l.pts[1].x - x) > 20000) continue;
    for (let k = 0; k + 1 < l.pts.length; k++) {
      const a = l.pts[k], b = l.pts[k + 1];
      if (Math.min(a.x, b.x) - r > x || Math.max(a.x, b.x) + r < x || Math.min(a.y, b.y) - r > y || Math.max(a.y, b.y) + r < y) continue;
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
      if (Math.hypot(a.x + dx * t - x, a.y + dy * t - y) < r) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Tiles from the road network: asphalt (bridge decks over water), sidewalks along city roads,
// the strip under and beside the elevated highway, ramp embankments, pillars.
const CITY_KINDS = new Set(['ave', 'blvd', 'st', 'minor', 'drive', 'front', 'art']);
// The pavement beside a road (px, roads.js sidewalkPx): by the class of the districts it runs through -
// the commonest one along both sides of it - so a block face keeps one width from corner to corner.
function edgeWalk(m, e) {
  const K = ROAD_KINDS[e.kind] || ROAD_KINDS.st;
  if (K.walk !== 'district') return K.walk || 0;
  const votes = new Map();
  for (let s = 0; s <= e.len; s += 3 * TILE) {
    const q = pointAt(e.pts, Math.min(s, e.len));
    for (const side of [-1, 1]) {
      const r = e.hw + 2 * TILE;
      const tx = Math.floor((q.x - q.ty * side * r) / TILE), ty = Math.floor((q.y + q.tx * side * r) / TILE);
      if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h || !m.land[ty * m.w + tx]) continue;
      const w = sidewalkPx(e.kind, DISTRICTS[m.dist[ty * m.w + tx]].style);
      votes.set(w, (votes.get(w) || 0) + 1);
    }
  }
  let best = sidewalkPx(e.kind, 'houses'), bn = 0;
  for (const [w, n] of votes) if (n > bn || (n === bn && w > best)) { best = w; bn = n; }
  // (a road out in the country has none - roads.js SIDEWALK_CLASS; one running through a town on its way has the
  // town's, laid only where the town is: rasterRoads)
  if (best === 0) { let pn = 0; for (const [w, n] of votes) if (w > 0 && n > pn) { best = w; pn = n; } }
  return best;
}
function rasterRoads(m) {
  const W = m.w, H = m.h;
  const at = (tx, ty) => (tx < 0 || ty < 0 || tx >= W || ty >= H ? -1 : ty * W + tx);
  const isWet = (t) => t === T.WATER || t === T.DEEP;
  const ground = m.edges.filter((e) => e.lvl === 0);
  for (const e of m.edges) e.walk = e.lvl === 0 ? edgeWalk(m, e) : 0;
  const past = OPTS?.roadEnds?.(m);   // (World v3)
  // sidewalks first (roads win where they overlap); none out in the country (a road on its way through a town has its
  // pavement there only). A beach district's county road (art) has its pavement only through its towns too - where the
  // town's streets run (8-tile cells with one in them, and the cells round them): World v3's coasts are long and mostly
  // empty (Nature, 2026-10-20: "country roads without sidewalks")
  const TOWN_K = new Set(['st', 'minor', 'ave', 'blvd', 'drive', 'front']), TC = 8 * TILE, townCells = new Set();
  for (const e of ground) if (TOWN_K.has(e.kind)) for (let s = 0; s <= e.len; s += TC / 2) { const q = pointAt(e.pts, Math.min(s, e.len)); townCells.add(Math.floor(q.y / TC) * 65536 + Math.floor(q.x / TC)); }
  const BT = m.beachTowns && m.beachTowns.box;   // (World v3's Northshore beach towns: their whole stretch of the Shore Road keeps its pavement - world3-beach.js)
  const nearTown = (tx, ty) => {
    if (BT && tx >= BT[0] && tx <= BT[2] && ty >= BT[1] && ty <= BT[3]) return true;
    const cx = Math.floor(tx * TILE / TC), cy = Math.floor(ty * TILE / TC);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (townCells.has((cy + dy) * 65536 + cx + dx)) return true;
    return false;
  };
  for (const e of ground) {
    if (!CITY_KINDS.has(e.kind) || !e.walk) continue;
    const district = ROAD_KINDS[e.kind] && ROAD_KINDS[e.kind].walk === 'district';
    stampEdge(e, e.hw + e.walk + 4, (tx, ty, d) => {
      const i = at(tx, ty);
      if (i < 0 || d <= e.hw) return;
      if (district && !sidewalkPx(e.kind, DISTRICTS[m.dist[i]].style)) return;
      if (m.world3 && e.kind === 'art' && DISTRICTS[m.dist[i]].style === 'beach' && !nearTown(tx, ty)) return;   // (World v3's: today's map keeps its own)
      const t = m.tiles[i];
      if (isWet(t) || t === T.ROAD || t === T.BRIDGE) return;
      m.tiles[i] = T.SIDEWALK;
    });
  }
  for (const e of ground) {
    if (e.kind === 'dirt') { // unpaved: packed dirt, no kerbs
      stampEdge(e, e.hw - 12, (tx, ty) => { const i = at(tx, ty); if (i >= 0 && !isWet(m.tiles[i]) && m.tiles[i] !== T.ROAD && m.tiles[i] !== T.BRIDGE) { m.tiles[i] = T.DIRT; m.reserve[i] &= ~1; } });
      continue;
    }
    // roads with no pavement beside them only take the tiles well inside their edge, so the
    // smooth road drawn over them covers every asphalt tile (no staircase showing at the side)
    const hwT = CITY_KINDS.has(e.kind) || e.kind === 'alley' ? e.hw : e.hw - 14; // (an alley has walls, not kerbs, but its asphalt is all road)
    stampEdge(e, e.hw, (tx, ty, d, horiz) => {
      const i = at(tx, ty);
      if (i < 0) return;
      const t = m.tiles[i];
      if (d > hwT && !isWet(t) && t !== T.BRIDGE) return;
      if (past?.(e, tx, ty, t)) return;
      if (isWet(t) || t === T.BRIDGE) { m.tiles[i] = T.BRIDGE; e.bridge = true; } else m.tiles[i] = T.ROAD;
      m.roadAxis[i] |= horiz ? 2 : 1;
      m.roadRank[i] = Math.max(m.roadRank[i], e.kind === 'alley' ? 1 : e.kind === 'hwy' ? 3 : 2);
      m.reserve[i] &= ~1;
    });
    if (e.kind === 'rural') stampEdge(e, e.hw + 20, (tx, ty, d) => { const i = at(tx, ty); if (i >= 0 && d > e.hw && m.tiles[i] === T.GRASS) m.tiles[i] = T.DIRT; });
  }
  // cul-de-sac bulbs (turning circles) at the dead ends of town streets
  for (const n of m.nodes) {
    if (n.lvl !== 0 || n.edges.length !== 1) continue;
    const e = m.edges[n.edges[0]];
    if (!CITY_KINDS.has(e.kind)) continue;
    if (!m.land[at(Math.floor(n.x / TILE), Math.floor(n.y / TILE))]) continue;
    const cx = n.x / TILE, cy = n.y / TILE;
    const rr = bulbR(e.hw), R = rr + 2;
    for (let dy = -Math.ceil(R); dy <= Math.ceil(R); dy++) for (let dx = -Math.ceil(R); dx <= Math.ceil(R); dx++) {
      const i = at(Math.floor(cx + dx), Math.floor(cy + dy));
      if (i < 0 || !m.land[i] || m.deck[i]) continue;
      const d = Math.hypot(dx, dy);
      if (d <= rr) m.tiles[i] = T.ROAD;
      else if (d <= R && m.tiles[i] !== T.ROAD) m.tiles[i] = T.SIDEWALK;
    }
    n.culdesac = true; n.bulb = rr * TILE;
  }
  // junction boxes (no lane markings across them)
  for (const n of m.nodes) {
    if (n.lvl !== 0 || n.edges.length < 3) continue;
    const r = Math.min(n.half, 10 * TILE);
    for (let ty = Math.floor((n.y - r) / TILE); ty <= Math.floor((n.y + r) / TILE); ty++) for (let tx = Math.floor((n.x - r) / TILE); tx <= Math.floor((n.x + r) / TILE); tx++) {
      const i = at(tx, ty);
      if (i >= 0 && (m.tiles[i] === T.ROAD || m.tiles[i] === T.BRIDGE) && Math.hypot((tx + 0.5) * TILE - n.x, (ty + 0.5) * TILE - n.y) < r) m.roadAxis[i] = 3;
    }
  }
  // the highway band: everything between the two frontage roads is kept clear of buildings
  for (let i = 0; i < W * H; i++) {
    if (!m.ringD || m.ringD[i] > BAND - 3 || !m.land[i]) continue;
    const t = m.tiles[i];
    if (t === T.ROAD || t === T.BRIDGE || t === T.SIDEWALK) continue;
    m.reserve[i] |= 1;
    m.tiles[i] = m.ringD[i] <= 8 ? T.LOT : T.GRASS;
  }
  if (OPTS?.liftRamps) OPTS.liftRamps(m);   // (World v3: a ramp kept up over a street that passes under it - world3-roads.js)
  // under the deck (and its ramps' upper reaches): no walls through it, pillars to hold it up
  for (const e of m.edges) {
    if (e.lvl === 1) {
      stampEdge(e, e.hw + 6, (tx, ty) => { const i = at(tx, ty); if (i >= 0) m.deck[i] = 1; });
      for (let s = 3 * TILE; s < e.len; s += 7 * TILE) {
        const q = pointAt(e.pts, s);
        for (const o of [-(e.hw - 16), 0, e.hw - 16]) { // near the edges, so they show under the deck
          const x = q.x - q.ty * o, y = q.y + q.tx * o;
          const t = m.tileAtPx(x, y);
          if (t === T.ROAD || t === T.BRIDGE || t === T.SIDEWALK) continue;
          const p = m.addSolidProp(x, y, 11);
          p.pillar = true;
          m.pillars.push({ x, y, wet: t === T.WATER || t === T.DEEP });
        }
      }
    } else if (e.lvl === 'ramp') {
      stampEdge(e, e.hw + 4, (tx, ty, d, horiz, s) => {
        const i = at(tx, ty);
        if (i < 0) return;
        const z = edgeZ(e, e.a, s);
        if (z <= 0.4) {
          if (d > e.hw) return;
          m.tiles[i] = m.land[i] ? T.ROAD : T.BRIDGE;
          m.roadAxis[i] |= horiz ? 2 : 1;
          return;
        }
        m.deck[i] = 1;
        if (m.land[i] && m.tiles[i] !== T.ROAD && m.tiles[i] !== T.BRIDGE) { m.lvl0Block[i] = 1; m.reserve[i] |= 8; if (m.tiles[i] !== T.SIDEWALK) m.tiles[i] = T.GRASS; }
      });
    }
  }
  // (World v3: its highways cross the city on their own - no frontage roads round them as round today's ring: the
  // band under the deck and along it at grade, the highway's width and two tiles each side, kept clear of buildings as
  // the ring's band is; under the deck a paved lot - the owner, 2026-10-15: "highways are going through some buildings")
  if (WD) for (const e of m.edges) {
    if (e.kind !== 'hwy' && e.kind !== 'ramp') continue;
    stampEdge(e, e.hw + 2 * TILE, (tx, ty) => {
      const i = at(tx, ty);
      if (i < 0 || !m.land[i]) return;
      const t = m.tiles[i];
      if (t === T.ROAD || t === T.BRIDGE || t === T.SIDEWALK || isWet(t)) return;
      m.reserve[i] |= 1;
      if (m.deck[i] && (t === T.GRASS || t === T.PLAZA)) m.tiles[i] = T.LOT;
    });
  }
}

// Where a slip ramp comes down beside the frontage road (or leaves it), the two run side by side for a
// stretch: the strip between them is paved road (a painted gore with chevrons, client/render/roads.js),
// not a sliver of pavement, so the ramp joins the street the way a real one does.
function rampGores(m) {
  m.gores = [];
  for (const e of m.edges) {
    if (e.lvl !== 'ramp') continue;
    const groundA = e.za < 0.5, gnode = m.nodes[groundA ? e.a : e.b];
    const road = gnode.edges.map((id) => m.edges[id]).find((o) => o.lvl === 0 && o !== e);
    if (!road) continue;
    if (OPTS?.noGore?.(gnode, e, road)) continue;
    const pts = [];
    for (let s = 0; s < e.len; s += 12) {
      const sr = groundA ? s : e.len - s;
      const z = edgeZ(e, e.a, sr);
      if (z > 0.55) break;
      const p = pointAt(e.pts, sr);
      const q = project(road.pts, p);
      if (!q) break;
      if (q.d > road.hw + e.hw + 4 * TILE) break;
      pts.push({ x: p.x, y: p.y, qx: q.x, qy: q.y, d: q.d, z });
    }
    if (pts.length < 3) continue;
    // the gore is road: no pavement, kerb or street furniture in it
    for (const g of pts) {
      const n = Math.ceil(g.d / 12);
      for (let k = 0; k <= n; k++) {
        const x = g.qx + (g.x - g.qx) * (k / n), y = g.qy + (g.y - g.qy) * (k / n);
        const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), i = ty * m.w + tx;
        if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) continue;
        const t = m.tiles[i];
        if ((t === T.SIDEWALK || t === T.GRASS || t === T.PLAZA || t === T.DIRT) && m.land[i]) { m.tiles[i] = T.ROAD; m.reserve[i] &= ~1; }
      }
    }
    m.gores.push({ ramp: e.id, road: road.id, pts, hw: e.hw, rhw: road.hw });
  }
}

// Keep the land along every shore free for promenades, beaches and quays.
const BUILT_ZONES = new Set([Z.CITY, Z.SOUTH, Z.WEST, Z.NORTH, Z.ISLE, Z.KEY, Z.GULL]);
const builtAt = (m, i) => BUILT_ZONES.has(m.zone[i]) && !!STYLE[DISTRICTS[m.dist[i]].style] && !OPTS?.unbuilt?.has(m.dist[i]);   // (unbuilt: World v3's beach towns, until their streets are laid)
function waterfrontStrip(m) {
  const W = m.w, H = m.h;
  for (let i = 0; i < W * H; i++) {
    if (!builtAt(m, i) || m.lake[i]) continue;
    if (!m.land[i] || m.reserve[i]) continue;
    const t = m.tiles[i];
    if (t !== T.GRASS) continue;
    const ds = m.distSea[i] / 4, dr = m.distRiver[i] / 4;
    if (ds > 5.5 && dr > 4.5) continue;
    m.reserve[i] |= 4;
    const st = DISTRICTS[m.dist[i]].style;
    if (dr <= 4.5 && ds > 5.5) m.tiles[i] = dr <= 1.2 ? T.PLAZA : (st === 'houses' || st === 'park' || st === 'luxury' ? T.GRASS : T.PLAZA);
    else if (st === 'beach') m.tiles[i] = T.SAND;
    else if (st === 'harbor' || st === 'industrial' || st === 'factory') m.tiles[i] = T.LOT;
    else if (st === 'houses' || st === 'southside') m.tiles[i] = ds <= 2.5 ? T.SAND : T.GRASS;
    else m.tiles[i] = T.PLAZA;
  }
}

// Building land: what's left between the streets, cut into rectangles (biggest first). Irregular
// corners left over become pocket parks, plazas or yards.
function findBlocks(m) {
  const W = m.w, H = m.h;
  ALL_PARKS = OPTS?.parks ? OPTS.parks.map((q) => ({ ...q })) : [{ ...PARK, pond: true, pitch: true }, ...PARKS.map((q) => ({ ...q, pond: !q.lake && !q.pitch }))];   // (opts.parks: World v3b's, frame tiles - shared/world3-city.js)
  if (PL && !OPTS?.parks) ALL_PARKS = ALL_PARKS.map((q) => (pin(q.x0, q.y0), { ...q, x0: PX(q.x0), y0: PY(q.y0), x1: PX(q.x1), y1: PY(q.y1) }));
  unpin();   // (a placed build)
  const free = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (builtAt(m, i) && m.tiles[i] === T.GRASS && !m.reserve[i]) free[i] = 1;
  }
  const lab = new Int32Array(W * H).fill(-1);
  const st = new Int32Array(W * H);
  let nreg = 0;
  m.leftover = [];
  for (let i0 = 0; i0 < W * H; i0++) {
    if (!free[i0] || lab[i0] >= 0) continue;
    let sp = 0; st[sp++] = i0; lab[i0] = nreg;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0;
    while (sp) {
      const j = st[--sp]; n++;
      const x = j % W, y = (j / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      // (the four neighbours, in this order: left, right, up, down - unrolled, no array per tile)
      for (let q = 0; q < 4; q++) {
        const k = q === 0 ? j - 1 : q === 1 ? j + 1 : q === 2 ? j - W : j + W;
        if (k >= 0 && k < W * H && free[k] && lab[k] < 0 && Math.abs((k % W) - x) <= 1) { lab[k] = nreg; st[sp++] = k; }
      }
    }
    // biggest rectangles first (histogram method), down to a minimum lot
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const hgt = new Int32Array(bw);
    const stK = new Int32Array(bw + 1), stH = new Int32Array(bw + 1);   // (the histogram's stack: start, height)
    for (let guard = 0; guard < 40; guard++) {
      let best = null;
      hgt.fill(0);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) { const i = y * W + x; hgt[x - x0] = free[i] && lab[i] === nreg ? hgt[x - x0] + 1 : 0; }
        let sn = 0;
        for (let k = 0; k <= bw; k++) {
          const h = k < bw ? hgt[k] : 0;
          let start = k;
          while (sn && stH[sn - 1] >= h) {
            sn--;
            const sk = stK[sn], sh = stH[sn];
            const w = k - sk;
            const area = sh * w;
            if (sh >= 5 && w >= 5 && (!best || area > best.area)) best = { x: x0 + sk, y: y - sh + 1, w, h: sh, area };
            start = sk;
          }
          stK[sn] = start; stH[sn] = h; sn++;
        }
      }
      if (!best || best.area < 36) break;
      for (let y = best.y; y < best.y + best.h; y++) for (let x = best.x; x < best.x + best.w; x++) free[y * W + x] = 0;
      const d = m.dist[(best.y + (best.h >> 1)) * W + best.x + (best.w >> 1)];
      const blk = { x: best.x, y: best.y, w: best.w, h: best.h, d };
      // parks and the stadium: the first big block inside one is laid out; any others stay green
      const pk = ALL_PARKS.find((q) => best.x >= q.x0 - 3 && best.x + best.w <= q.x1 + 3 && best.y >= q.y0 - 3 && best.y + best.h <= q.y1 + 3);
      if (pk) {
        if (!pk.used && best.w >= 24 && best.h >= 24) { pk.used = true; blk.park = { label: pk.label, pond: !!pk.pond, pitch: !!pk.pitch }; } else blk.green = true;
      }
      m.blocks.push(blk);
    }
    nreg++;
  }
  // leftover scraps: greenery or paving by district
  for (let i = 0; i < W * H; i++) {
    if (!free[i]) continue;
    const x = i % W, y = (i / W) | 0;
    const stl = DISTRICTS[m.dist[i]].style;
    m.tiles[i] = stl === 'towers' || stl === 'nightlife' || stl === 'redlight' || stl === 'commercial' ? T.PLAZA : stl === 'industrial' || stl === 'harbor' || stl === 'factory' ? T.LOT : T.GRASS;
    m.leftover.push(i);
    void x; void y;
  }
}

let ALL_PARKS = [];

// A block side "faces a street" when the tiles just outside it are mostly pavement or road.
// (a highway at grade isn't a street: nothing has its front door or its drive on one)
function facesStreet(m, b, face) {
  const road = (tx, ty) => m.tileAt(tx, ty) === T.ROAD && m.roadRank[ty * m.w + tx] !== 3;
  const front = (tx, ty, tx2, ty2) => { const t = m.tileAt(tx, ty); return t === T.SIDEWALK || t === T.PLAZA || road(tx, ty) || road(tx2, ty2); };
  if (face === 'E' || face === 'W') {
    const x = face === 'E' ? b.x + b.w : b.x - 1, x2 = face === 'E' ? x + 1 : x - 1;
    let ok = 0;
    for (let y = b.y; y < b.y + b.h; y++) if (front(x, y, x2, y)) ok++;
    return ok >= b.h * 0.35;
  }
  const y = face === 'S' ? b.y + b.h : b.y - 1, y2 = face === 'S' ? y + 1 : y - 1;
  let ok = 0;
  for (let x = b.x; x < b.x + b.w; x++) if (front(x, y, x, y2)) ok++;
  return ok >= b.w * 0.35;
}

// A big block with no street on its north or south side (between curving roads): a courtyard
// of greenery or paving with low buildings round it.
// A door must open onto open ground. Where two blocks meet with no street between them, a plain
// roofed building across the way can end up right in front of someone's door: it gives up its
// front rows to paving.
function clearDoorways(m) {
  for (const b of m.buildings) {
    if (b.prefab < 0 || !b.door) continue;
    const at = m.bld[b.door.ty * m.w + b.door.tx];
    const r = at >= 0 ? m.buildings[at] : null;
    if (!r || r.kind !== 'roof' || r.gone) continue;
    const cut = Math.min(r.th, b.door.ty - r.ty + 2);
    const ground = DISTRICTS[m.dist[r.ty * m.w + r.tx]].ground;
    for (let ty = r.ty; ty < r.ty + cut; ty++) for (let tx = r.tx; tx < r.tx + r.tw; tx++) { m.set(tx, ty, ground === T.WATER ? T.PLAZA : ground); m.bld[ty * m.w + tx] = -1; }
    r.ty += cut; r.th -= cut;
    const roof = m.roofs[r.roof];
    roof.ty = r.ty; roof.th = r.th;
    if (r.th < 2) { r.gone = true; roof.gone = true; for (let ty = r.ty; ty < r.ty + r.th; ty++) for (let tx = r.tx; tx < r.tx + r.tw; tx++) { m.set(tx, ty, ground === T.WATER ? T.PLAZA : ground); m.bld[ty * m.w + tx] = -1; } }
  }
}

function splitBlock(m, b, st, rand) {
  const row = { b, d: b.d, x: b.x, y: b.y, w: b.w, h: b.h, face: 'S' }, s0 = m.stalls.length;
  filler(m, row, b.x, b.w, { ...st, roof: 0 }, rand);
  if (st.roof) {
    const w = Math.min(10, Math.floor(b.w / 3)), h = Math.min(10, Math.floor(b.h / 3));
    if (w >= 4 && h >= 4) {
      roofBuilding(m, { d: b.d }, b.x + 1, b.y + 1, w, h, st, rand);
      roofBuilding(m, { d: b.d }, b.x + b.w - w - 1, b.y + b.h - h - 1, w, h, st, rand);
      // (World v3: no bay left under them - notes 2)
      if (WD) for (const [x, y] of [[b.x + 1, b.y + 1], [b.x + b.w - w - 1, b.y + b.h - h - 1]]) dropBays(m, s0, x * TILE, y * TILE, (x + w) * TILE, (y + h) * TILE);
    }
  }
}

// ---------------------------------------------------------------------------
// Back rows face north (prefab rotated 180) so every door opens onto a street.
// A lot of this kind in this row: the painted lot's own size, or (World v2 rows) a real-sized lot -
// at least the kind's narrowest, at most its widest or what's left, as deep as the row allows.
function lotDims(row, key, avail) {
  if (!row.v2) return { tw: PREFABS[key].tw, th: PREFABS[key].th };
  const L = LOT[key] || [PREFABS[key].tw, PREFABS[key].tw, PREFABS[key].th];
  return { tw: Math.min(L[1], Math.max(L[0], avail)), th: Math.min(row.h, L[2]) };
}
function rowFits(row, pf, iv) {
  if (row.v2) { const L = LOT[pf]; return !!L && iv[1] - iv[0] >= L[0] && row.h >= Math.ceil(L[2] * 0.62); }
  if (PREFABS[pf].th > row.h) return false;
  return iv[1] - iv[0] >= PREFABS[pf].tw;
}

function placeSpecials(m, rows, seed) {
  const order = (OPTS?.specials ? [...SPECIALS, ...OPTS.specials] : SPECIALS).map((s, i) => ({ ...s, i })).filter((s) => !OPTS?.special || OPTS.special(s, s.at || seedOf(s.d).map((v) => v / TILE), m)).sort((a, b) => (b.at ? 1 : 0) - (a.at ? 1 : 0) || PREFABS[b.prefab].tw - PREFABS[a.prefab].tw);   // (one planned for a spot goes first)
  // each draws from a generator of its own, so reworking one district's streets doesn't send every business in the
  // city somewhere new (one that picked differently used to change the numbers all the rest got)
  const own = new Map(order.map((sp) => [sp, mulberry32(seed ^ Math.imul(sp.i + 1, 0x9e3779b1))]));
  // Two rounds: first every business looks for a lot in its own district (so a big one from elsewhere
  // can't take the only lot a district has for its own); then the rest look in the districts named as
  // their second home (alt), elsewhere on the same part of the world, then for a smaller lot there, and
  // only then anywhere at all (a World v2 row hosts a special on a real-sized lot: lotDims).
  const later = [];
  for (const sp of order) if (!placeSpecial(m, rows, own.get(sp), sp, [0, 1])) later.push(sp);
  for (const sp of later) {
    const rand = own.get(sp);
    if (placeSpecial(m, rows, rand, sp, [5]) || placeSpecial(m, rows, rand, sp, [5], 0.75) || placeSpecial(m, rows, rand, sp, [2]) || placeSpecial(m, rows, rand, sp, [0, 2], 0.75)
      || placeSpecial(m, rows, rand, sp, [3, 4]) || placeSpecial(m, rows, rand, sp, [0, 1, 2, 3, 4], 0.6)) continue;
    if (OPTS?.island) { m.islandBuild.noRoom.push(sp.names[0]); continue; }   // (an island build: no lot for it on this island - today it takes one on another)
    throw new Error(`city generator: no room for ${sp.prefab} (${sp.names[0]})`);
  }
}
function placeSpecial(m, rows, rand, sp, passes, shrink = 1) {
  // (a special planned for a spot takes a real-sized v2 lot there, like any other in that row)
  const fits = (row, iv) => ((shrink < 1 || sp.at) && row.v2 ? !!LOT[sp.prefab] && iv[1] - iv[0] >= Math.ceil(LOT[sp.prefab][0] * shrink) && row.h >= Math.ceil(LOT[sp.prefab][2] * 0.62 * shrink) : rowFits(row, sp.prefab, iv));
  // the boat shop wants the water: any south-facing row in the city near the sea
  const seaSide = sp.biz.includes('marina');
  const nearSea = (row) => m.distSea[Math.min(m.h - 1, row.y + row.h) * m.w + row.x + (row.w >> 1)] < 24 * 4;
  let cands = [];
  if (seaSide) for (const row of rows) {
    if (row.face !== 'S' || !nearSea(row) || m.zoneAt(row.x * TILE, row.y * TILE) !== Z.CITY) continue;
    for (let k = 0; k < row.iv.length; k++) if (fits(row, row.iv[k]) && !nearHero(row, row.iv[k])) cands.push([row, k]);
  }
  // a building drawn with its front at the bottom (hospitals, stations, shops...) only goes on the
  // north side of a street, facing south, so it's never upside-down; others may face either way
  const upright = !PREFABS[sp.prefab].rot;
  for (const pass of passes) {
    if (cands.length) break;
    for (const row of rows) {
      if ((pass <= 1 || pass === 4) && row.d !== sp.d) continue;
      if (pass === 5 && !(sp.alt || []).includes(row.d)) continue;
      if (pass === 2 && m.zoneAt(row.x * TILE, row.y * TILE) !== m.zoneAt(...seedOf(sp.d))) continue;
      if (pass === 1 && upright) continue;
      if (row.face !== 'S' && pass !== 1 && pass !== 4) continue;
      for (let k = 0; k < row.iv.length; k++) if (fits(row, row.iv[k]) && !nearHero(row, row.iv[k])) cands.push([row, k]);
    }
    if (cands.length) break;
  }
  if (!cands.length) return false;
  if (seaSide) { const near = cands.filter(([row]) => nearSea(row)); if (near.length) cands = near; const home = cands.filter(([row]) => row.d === sp.d); if (home.length) cands = home; }
  // prefer lots near the heart of the district (or right at the spot a special was planned for: at, tiles)
  const own = sp.at && OPTS?.spotOf ? OPTS.spotOf(sp) : null;   // (World v3b: a fixed spot at its v3b place, frame tiles - world3-city.js CITY_SPOTS)
  const [sx, sy] = own ? [own[0] * TILE, own[1] * TILE] : sp.at ? (pin(sp.at[0], sp.at[1]), [QX(sp.at[0] * TILE), QY(sp.at[1] * TILE)]) : seedOf(sp.d);
  unpin();
  const mid = (c) => [(c[0].iv[c[1]][0] + c[0].iv[c[1]][1]) / 2 * TILE, (c[0].y + c[0].h / 2) * TILE];
  cands.sort((a, b) => (sp.at ? Math.hypot(mid(a)[0] - sx, mid(a)[1] - sy) - Math.hypot(mid(b)[0] - sx, mid(b)[1] - sy) : Math.hypot(a[0].x * TILE - sx, a[0].y * TILE - sy) - Math.hypot(b[0].x * TILE - sx, b[0].y * TILE - sy)));
  const pickR = rand();
  const [row, k] = cands[sp.at ? 0 : Math.floor(pickR * Math.min(cands.length, 4))];
  const iv = row.iv[k];
  const pf = lotDims(row, sp.prefab, iv[1] - iv[0]);
  if (row.v2) { pf.tw = Math.min(pf.tw, iv[1] - iv[0]); pf.th = Math.min(pf.th, row.h); }
  const slack = iv[1] - iv[0] - pf.tw;
  const x = iv[0] + (rand() < 0.5 ? 0 : slack);
  placePrefab(m, row, sp.prefab, x, sp, rand, row.v2 ? pf : null);
  row.iv.splice(k, 1, [iv[0], x], [x + pf.tw, iv[1]]);
  row.iv = row.iv.filter((v) => v[1] - v[0] > 0);
  return true;
}
// the rows round the hero corner are rebuilt by buildHeroCorner: no special business (the only dealership, a
// hospital...) is put where it would be cleared away
const nearHero = (row, iv) => row.y < PY(HERO.y) + 20 && row.y + row.h > PY(HERO.y) - 20 && iv[0] < PX(HERO.x) + 30 && iv[1] > PX(HERO.x) - 30;
function seedOf(d) { const o = OPTS?.seedOf?.(d); if (o) return [(o[0] + 0.5) * TILE, (o[1] + 0.5) * TILE];   // (opts.seedOf: World v3b's district hearts, frame tiles - shared/world3-city.js)
  const [x, y] = seedOf0(d); pin(x / TILE, y / TILE); const r = [QX(x), QY(y)]; unpin(); return r; }   // (placed: PL)
function seedOf0(d) {
  const s = SEEDS.filter((q) => q[0] === d);
  if (d === 46) return [(ARTS.x0 + ARTS.x1) / 2 * TILE, (ARTS.y0 + ARTS.y1) / 2 * TILE];   // (laid out by a rectangle, not seeds)
  if (!s.length) return [800 * TILE, 500 * TILE];
  return [s.reduce((a, q) => a + q[1], 0) / s.length * TILE, s.reduce((a, q) => a + q[2], 0) / s.length * TILE];
}

// Estates inside the city: beach houses on Sunset Beach's rows (a house plus its garage).
function claimEstates(m, rows, out, rand) {
  const want = [['beach', 'house8'], ['beach', 'house3'], ['beach', 'house7']];
  const used = [];
  for (const [type, key] of want) {
    const pf0 = PREFABS[key];
    const cands = [];
    for (const row of rows) {
      const pf = lotDims(row, key, 0);
      const need = pf0.cars ? pf.tw : pf.tw + 4; // a painted house brings its own garage and driveway
      if (DISTRICTS[row.d].style !== 'beach' || row.h < (row.v2 ? Math.ceil(LOT[key][2] * 0.62) : pf.th) || row.face !== 'S') continue;
      for (let k = 0; k < row.iv.length; k++) if (row.iv[k][1] - row.iv[k][0] >= need) cands.push([row, k]);
    }
    const ok = cands.filter(([row]) => used.every((q) => Math.hypot(q.x - row.x, q.y - row.y) > 30));
    const pool0 = ok.length ? ok : cands;
    // Sunset Beach gets one, the other beaches the rest (the strip's blocks are few)
    const sunset = pool0.filter(([row]) => row.d === 10), other = pool0.filter(([row]) => row.d !== 10);
    const pool = !out.some((e) => e[5] === 10) && sunset.length ? sunset : other.length ? other : pool0;
    const pick = pool[Math.floor(rand() * Math.max(1, pool.length))];
    if (!pick) continue;
    const [row, k] = pick;
    const iv = row.iv[k];
    const x = iv[0];
    const pf = lotDims(row, key, 0);
    const need = pf0.cars ? pf.tw : pf.tw + 4;
    const y = row.face === 'S' ? row.y + row.h - pf.th : row.y;
    out.push([type, key, x, y, row.face === 'S', row.d, row.v2 ? pf : null]);
    used.push({ x: row.x, y: row.y });
    row.iv.splice(k, 1, [x + need, iv[1]]);
    row.iv = row.iv.filter((v) => v[1] - v[0] > 0);
  }
}

// Fill a row with the district's buildings. Near a border the neighbour's style creeps in, so
// wealth tiers blend into each other instead of changing at a line.
function fillRow(m, row, rand) {
  let st = OPTS?.styles?.[row.d] || STYLE[DISTRICTS[row.d].style];
  const near = [];
  for (const [dx, dy] of [[-14, 0], [14 + row.w, 0], [row.w / 2, -12], [row.w / 2, row.h + 12], [-10, row.h / 2], [row.w + 10, row.h / 2]]) {
    const d = m.dist[Math.max(0, Math.min(m.h - 1, Math.floor(row.y + dy))) * m.w + Math.max(0, Math.min(m.w - 1, Math.floor(row.x + dx)))];
    if (d !== row.d && STYLE[DISTRICTS[d].style] && DISTRICTS[d].style !== 'park') near.push(STYLE[DISTRICTS[d].style]);
  }
  for (const [a, b] of row.iv) {
    let x = a;
    while (x < b) {
      const rem = b - x;
      const sty = near.length && rand() < 0.3 ? near[Math.floor(rand() * near.length)] : st;
      // a long town block is a continuous frontage: few gaps, and a gap is a brick-walled yard or a
      // narrow passage, not an open lot
      const walled = URBAN.has(DISTRICTS[row.d].style) && row.w >= 30;
      if (rem >= 6 && rand() < (walled ? 0.06 : 0.12)) { const gw = Math.min(rem, 4 + Math.floor(rand() * 4)); if (walled) walledGap(m, row, x, gw, rand); else filler(m, row, x, gw, sty, rand); x += gw; continue; }
      const keys = Object.keys(sty.gen);
      const fits = keys.filter((k) => rowFits(row, k, [x, b]) && !(!PREFABS[k].rot && row.face === 'N')); // fronts drawn at the bottom never face north (upside-down)
      if (!fits.length) { if (walled && rem <= 12) walledGap(m, row, x, rem, rand); else filler(m, row, x, rem, st, rand); break; }
      let tot = 0;
      for (const k of fits) tot += sty.gen[k];
      let r = rand() * tot, pick = fits[0];
      for (const k of fits) { r -= sty.gen[k]; if (r <= 0) { pick = k; break; } }
      placePrefab(m, row, pick, x, null, rand);
      x += PREFABS[pick].tw;
    }
  }
  void st;
}

// dims (World v2): the lot's real size, the building scaled into it the way the prefab sits in its own lot.
function placePrefab(m, row, key, x, special, rand, dims = null) {
  const pf = dims ? scaledPrefab(PREFABS[key], dims.tw, dims.th, key) : PREFABS[key];
  const rot = row.face === 'N' && pf.rot ? 2 : 0; // a painted 3/4 lot is never turned upside-down (out in the country it just faces south)
  const y = row.face === 'S' ? row.y + row.h - pf.th : row.y;
  // dress the leftover strip behind a shorter building (back lots, yards, gardens)
  const left = row.h - pf.th;
  if (left >= 2 && STYLE[DISTRICTS[row.d].style]) {
    const back = { d: row.d, y: row.face === 'S' ? row.y : row.y + pf.th, h: left, face: row.face === 'S' ? 'N' : 'S', house: key.startsWith('house') || key.startsWith('shanty') };   // (house: its garden - fillerInner)
    filler(m, back, x, pf.tw, STYLE[DISTRICTS[row.d].style], rand, true);
  }
  // the lot sits on the district's own paving/lawn so its feathered edges melt into the block
  const dg = DISTRICTS[row.d].ground;
  const groundT = pf.ground === 'dirt' ? T.DIRT : pf.ground === 'grass' ? T.GRASS : dg === T.SAND || dg === T.WATER ? T.PLAZA : dg;
  m.fill(x, y, pf.tw, pf.th, groundT);
  let [sx0, sy0, sx1, sy1] = pf.solid;
  if (rot === 2) [sx0, sy0, sx1, sy1] = [pf.tw - sx1, pf.th - sy1, pf.tw - sx0, pf.th - sy0];
  const pi = m.prefabs.length;
  m.prefabs.push({ key, tx: x, ty: y, tw: pf.tw, th: pf.th, rot, d: row.d, ...(dims ? { solid: pf.solid } : {}) });
  const names = special ? special.names : (GENERIC_NAMES[key] || ['Building']);
  const bid = m.buildings.length;
  const b = {
    id: bid, prefab: pi, tx: x + sx0, ty: y + sy0, tw: sx1 - sx0, th: sy1 - sy0, kind: key,
    name: special ? special.names[0] : names[Math.floor(rand() * names.length)], business: special ? special.biz[0] : null,
    signs: [],
  };
  m.buildings.push(b);
  for (let ty = b.ty; ty < b.ty + b.th; ty++) for (let tx = b.tx; tx < b.tx + b.tw; tx++) {
    m.set(tx, ty, T.BUILDING);
    m.bld[ty * m.w + tx] = bid;
  }
  // doors -> points of interest just outside the footprint
  const doors = pf.doors.map((fx) => {
    const fxr = rot === 2 ? 1 - fx : fx;
    const dx = x + Math.min(pf.tw - 1, Math.floor(fxr * pf.tw));
    const px = (dx + 0.5) * TILE;
    const py = rot === 0 ? (b.ty + b.th + 0.7) * TILE : (b.ty - 0.7) * TILE;
    return { tx: dx, px, py };
  });
  b.door = { tx: doors[0].tx, ty: rot === 0 ? b.ty + b.th : b.ty - 1 };
  const isHome = !special && (key.startsWith('house') || key.startsWith('apt') || key.startsWith('shanty'));
  if (special) {
    special.biz.forEach((kind, i) => {
      const dd = doors[Math.min(i, doors.length - 1)];
      const label = special.names[i] || special.names[0];
      if (kind === 'construction') { m.dropSites.push({ x: (x + pf.tw * 0.15) * TILE, y: (y + pf.th * 0.85) * TILE, name: 'the construction site' }); return; }
      const poi = { id: m.pois.length, kind, label, x: dd.px, y: dd.py, r: kind === 'delivery' ? 40 : 48, b: bid };
      if (key.startsWith('shops') || special.fixed) poi.fixed = true; // a painted storefront keeps the business its sign says (and World v3's towns' places theirs)
      m.pois.push(poi);
      b.signs.push({ x: dd.px, y: rot === 0 ? (b.ty + b.th - 0.6) * TILE : (b.ty + 0.6) * TILE, text: label });
      const front = rot === 0 ? (y + pf.th + 2.6) * TILE : (y - 2.6) * TILE;
      if (kind === 'police' || kind === 'dealer' || kind === 'garage') poi.spawnLot = { x: (x + pf.tw * 0.8) * TILE, y: (y + pf.th - 2) * TILE, a: -Math.PI / 2 };
      if (kind === 'warehouse') poi.cargoPad = { x: (x + pf.tw * 0.25) * TILE, y: (y + pf.th - 1.2) * TILE };
      if (kind === 'police') m.pois.push({ id: m.pois.length, kind: 'evidence', label: 'Evidence Locker', x: (x + pf.tw - 1) * TILE, y: dd.py, r: 56, b: bid });
      if (kind === 'hospital') {
        m.pois.push({ id: m.pois.length, kind: 'reception', label: 'ER Reception', x: dd.px, y: dd.py, r: 36, b: bid });
        // forecourt like the reference: paved apron, tree planters either side of the doors, lamps, benches
        const fy0 = rot === 0 ? b.ty + b.th : y, fy1 = rot === 0 ? y + pf.th : b.ty;
        m.fill(x, fy0, pf.tw, fy1 - fy0, T.PLAZA);
        const py = ((fy0 + fy1) / 2) * TILE;
        for (const fx of [0.16, 0.36, 0.64, 0.84]) addProp(m, 'planter_g', (x + pf.tw * fx) * TILE, py, 12);
        for (const fx of [0.06, 0.94]) addProp(m, 'lamp', (x + pf.tw * fx) * TILE, py);
        addProp(m, 'bench_m', (x + pf.tw * 0.26) * TILE, py + 6, 0);
        addProp(m, 'bench_m', (x + pf.tw * 0.74) * TILE, py + 6, 0);
      }
      if (kind === 'bank') {
        // the branch's cash machine: the one painted beside its door, or one set into the wall
        if (PAINTED_ATM[key] !== undefined && !onSubwayPlaza(m, (x + PAINTED_ATM[key] * pf.tw) * TILE, (b.ty + b.th) * TILE + 26)) m.pois.push({ id: m.pois.length, kind: 'atm', label: 'ATM', x: (x + PAINTED_ATM[key] * pf.tw) * TILE, y: (b.ty + b.th) * TILE + 26, r: 36 });
        else if (![-64, 64, -100, 100].some((dx) => wallAtm(m, b, dd.px + dx, 'bank'))) wallAtm(m, b, dd.px + (dd.px - 64 > b.tx * TILE + 20 ? -64 : 64), 'bank', true);
      }
      if (kind === 'coffee' || kind === 'sports' || kind === 'pharmacy') {
        const vx = dd.px + 56, vy = dd.py + 12;
        m.props.push({ t: 'vend_cola', x: vx, y: vy });
        m.pois.push({ id: m.pois.length, kind: 'vending', label: 'Vending Machine', x: vx, y: vy + 18, r: 32 });
      }
      if (kind === 'fence') m.dropSites.push({ x: (x + 2) * TILE, y: front, name: 'the Syndicate yards' });
      void front;
    });
  } else if (isHome) {
    const id = m.homes.length;
    const dd = doors[0];
    const apt = key.startsWith('apt');
    const dist = DISTRICTS[row.d];
    const shack = key.startsWith('shanty');
    const price = shack ? 6000 : apt ? (dist.tier === 'lux' ? 30000 : dist.tier === 'low' || dist.tier === 'rough' ? 11000 : 15000) : (dist.turf ? 12000 : dist.tier === 'lux' ? 60000 : 25000);
    const gx = (x + (rot === 0 ? pf.tw * 0.22 : pf.tw * 0.78)) * TILE;
    const gy = rot === 0 ? (y + pf.th - 2.2) * TILE : (y + 2.2) * TILE;
    const home = { id, kind: apt ? 'apartment' : shack ? 'shack' : 'house', name: `${dist.name} ${apt ? 'Apt' : shack ? 'Shack' : 'House'} #${id + 1}`, price, slots: apt ? 2 : shack ? 1 : 3, x: dd.px, y: dd.py, garage: { x: gx, y: gy, a: rot === 0 ? -Math.PI / 2 : Math.PI / 2 }, b: bid };
    m.homes.push(home);
    m.pois.push({ id: m.pois.length, kind: 'home', home: id, label: home.name, x: dd.px, y: dd.py, r: 40, b: bid });
    b.home = id;
  } else if (key !== 'gas' && key !== 'construction') {
    // (World v3: a big works or warehouse is a firm with its name over its doors - the owner's 11-03 "huge, plain
    // buildings"; the name from where it stands, so no draw moves)
    const firm = WD && b.tw * b.th > ROOF_CAP && rot === 0 ? BIG_FIRMS[key] || BIG_FIRMS.warehouse : null;
    if (firm) b.name = firm[Math.floor(hash2(LX(x), LY(y), 1351) * firm.length)];
    m.pois.push({ id: m.pois.length, kind: 'delivery', label: b.name, x: doors[0].px, y: doors[0].py, r: 40, b: bid });
    if (firm) b.signs.push({ x: doors[0].px, y: (b.ty + b.th - 0.6) * TILE, text: b.name });
  }
  // a v2 strip mall: its car park in front, bays nose-in toward the shops
  if (dims && key === 'strip' && pf.th - sy1 >= 5) {
    const yy = y + sy1 + 2;
    for (let sx = x + 1; sx + 2 <= x + pf.tw - 1; sx += 2) {
      m.parking.push({ x: (sx + 1) * TILE, y: yy * TILE, a: -Math.PI / 2 });
      m.stalls.push({ x: sx * TILE, y: (yy - 2) * TILE, w: 2 * TILE, h: 4 * TILE });
    }
  }
  // the cars painted on the lot were painted out: their spots are parking where a real one may stand
  if (pf.cars) {
    const spots = pf.cars.map(([fx, fy, a]) => ({ x: (x + fx * pf.tw) * TILE, y: (y + fy * pf.th) * TILE, a, drive: true }));
    for (const sp of spots) m.parking.push(sp);
    const h = b.home !== undefined ? m.homes[b.home] : null;
    if (h && spots.length) h.garage = { x: spots[0].x, y: spots[0].y, a: spots[0].a }; // your car comes out onto the driveway
  }
  if (key === 'construction') m.dropSites.push({ x: (x + 1.5) * TILE, y: (y + pf.th - 1.5) * TILE, name: 'the construction site' });
  if (key === 'industrial' && row.d === 3 && !m.dropSites.some((s) => s.name === 'the industrial yards')) m.dropSites.push({ x: (x + pf.tw / 2) * TILE, y: (rot === 0 ? y + pf.th - 1 : y + 1) * TILE, name: 'the industrial yards' });
  return b;
}

// (a back block's car park: its row of bays along the street - 4 tiles - and an aisle of 4 behind them before a
// building may stand: World v3)
const LOT_FRONT = 8;
// the parking bays laid since stalls[s0] that a building now stands on (px rect): gone, with their parked cars
function dropBays(m, s0, x0, y0, x1, y1) {
  const over = (x, y, w, h) => x < x1 && x + w > x0 && y < y1 && y + h > y0;
  m.stalls.splice(s0, m.stalls.length - s0, ...m.stalls.slice(s0).filter((q) => !over(q.x, q.y, q.w, q.h)));
  m.parking = m.parking.filter((q) => !(q.x > x0 && q.x < x1 && q.y > y0 - 2 * TILE && q.y < y1));
}
// Procedural flat-roof building filling a leftover lot (GTA-style dense blocks). The renderer
// draws the roof (parapet, texture, AC units, vents, skylights, helipads) from r.kind + r.seed.
function roofBuilding(m, row, x, y, w, h, st, rand) {
  // a long run is never one long building: it's a row of separate buildings of different widths,
  // roofs and heights standing shoulder to shoulder (the widths come from where they stand, so the
  // rest of the city's random draws don't move)
  if (w > 13 && h >= 4) {
    let x0 = x;
    const kinds = st.roofKinds || ['tar'];
    while (x0 < x + w) {
      const left = x + w - x0;
      let bw = left <= 13 ? left : 5 + Math.floor(hash2(LX(x0), LY(y), 301) * 8);
      if (left - bw < 4) bw = left;
      const kind = kinds[Math.floor(hash2(LX(x0), LY(y), 302) * kinds.length)];
      roofOne(m, row, x0, y, bw, h, kind, Math.floor(hash2(LX(x0), LY(y), 303) * 1e9));
      x0 += bw;
    }
    rand(); rand(); // the same draws as one building, so nothing else in the city moves
    return;
  }
  const kinds = st.roofKinds || ['tar'];
  const kind = kinds[Math.floor(rand() * kinds.length)];
  roofOne(m, row, x, y, w, h, kind, Math.floor(rand() * 1e9));
}
// back: the building's front faces away from the camera (World v2: a plain back wall to the south)
function roofOne(m, row, x, y, w, h, kind, seed, back = false) {
  const bid = m.buildings.length;
  const r = { tx: x, ty: y, tw: w, th: h, kind, seed, d: row.d, b: bid };
  m.roofs.push(r);
  m.buildings.push({ id: bid, prefab: -1, roof: m.roofs.length - 1, tx: x, ty: y, tw: w, th: h, kind: 'roof', name: 'Building', business: null, signs: [], ...(back ? { back: true } : {}) });
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) { m.set(tx, ty, T.BUILDING); m.bld[ty * m.w + tx] = bid; }
}
// ---- no huge plain buildings (World v3; the owner, 11-03: "Huge, plain buildings block the street from view and add
// nothing") ---- Once built, every plain building (no sign, business, home, walk-in, hand plan or look: roofOne's) deeper
// than ROOF_DEEP becomes a column of lots 10-15 tiles deep with a paved passage between them, each fronting open ground (a
// shopfront or a door, not a blank wall); a lot over ROOF_CAP tiles is split. The building keeps its southmost lot (its
// id, its back wall); the others are new buildings at the end of the list, so no other id or look moves. The cuts come
// from the rows alone (hash2 of top and depth): neighbours of one depth are cut alike and their passages run on through.
const ROOF_DEEP = 20, ROOF_CAP = 400;
const BIG_FIRMS = {
  industrial: ['Ironside Works', 'Delta Metalworks', 'Keystone Machining', 'Bayline Fabrication', 'Harbor Plastics', 'Summit Castings'],
  warehouse: ['Coastal Freight', 'Bayline Storage', 'Pacific Distribution', 'Redline Cargo', 'Gulf Logistics', 'Anchor Supply Co'],
};
function breakPlainBlocks(m) {
  const placed = new Set();
  for (const p of m.pois) if (p && p.b !== undefined) placed.add(p.b);
  const n0 = m.buildings.length, lots3 = [];   // (lots3: each lot [building, its row in the column - 0 the southmost, the column])
  let cut = 0, made = 0;
  for (let i = 0; i < n0; i++) {
    const b = m.buildings[i];
    if (!b || b.gone || b.prefab !== -1 || b.kind !== 'roof' || !(b.roof >= 0) || !m.roofs[b.roof] || b.hand || b.hero || b.art || b.look || b.business || b.walkIn || b.home !== undefined || (b.signs && b.signs.length) || placed.has(b.id)) continue;
    if (b.th <= ROOF_DEEP && b.tw * b.th <= ROOF_CAP) continue;
    const R = m.roofs[b.roof], x = b.tx, y = b.ty, w = b.tw, h = b.th;
    // the column's lots, south to north: [top, depth] and the passage north of each but the last
    const lots = [];
    let yb = y + h, k = 0;
    while (yb - y > ROOF_DEEP) {
      const g = 3 + (hash2(y * 7 + h, yb, 1311 + k) < 0.35 ? 1 : 0);
      const d = Math.min(10 + Math.floor(hash2(y * 7 + h, yb, 1301 + k) * 6), yb - y - g - 8);   // (the north end's lot: 8 deep at least)
      lots.push([yb - d, d, g]);
      yb -= d + g; k++;
    }
    lots.push([y, yb - y, 0]);
    cut++;
    lots.forEach(([ty, d, g], j) => {
      // a lot bigger than the cap: neighbours side by side
      const n = w * d > ROOF_CAP ? Math.ceil(w * d / ROOF_CAP) : 1, bw = Math.ceil(w / n);
      for (let x0 = x, q = 0; x0 < x + w; x0 += bw, q++) {
        const ww = Math.min(bw, x + w - x0);
        if (j === 0 && q === 0) { b.ty = ty; b.th = d; b.tw = ww; R.ty = ty; R.th = d; R.tw = ww; lots3.push([b.id, j, cut]); continue; }   // (the building keeps the southmost lot)
        const bid = m.buildings.length;
        m.roofs.push({ tx: x0, ty, tw: ww, th: d, kind: R.kind, seed: Math.floor(hash2(x0, ty, 1321) * 1e9), d: R.d, b: bid });
        m.buildings.push({ id: bid, prefab: -1, roof: m.roofs.length - 1, tx: x0, ty, tw: ww, th: d, kind: 'roof', name: b.name, business: null, signs: [], ...(j === 0 && b.back ? { back: true } : {}) });
        for (let yy = ty; yy < ty + d; yy++) for (let xx = x0; xx < x0 + ww; xx++) m.bld[m.idx(xx, yy)] = bid;
        lots3.push([bid, j, cut]);
        made++;
      }
      if (g) passage(m, x, ty - g, w, g);
    });
  }
  return { cut, made, lots: lots3 };
}
// A passage between two lots of a column: paved through from side to side, bins or a bike rack at one end against the
// lot to the north, now and then a planter at the other (placed by where it is).
function passage(m, x, y, w, g) {
  for (let yy = y; yy < y + g; yy++) for (let xx = x; xx < x + w; xx++) { const i = m.idx(xx, yy); m.tiles[i] = T.PLAZA; m.bld[i] = -1; }
  if (w < 6) return;
  const east = hash2(x, y, 1341) < 0.5;
  addProp(m, ['dump_g', 'dump_b', 'bikerack', 'trashcan'][Math.floor(hash2(x, y, 1342) * 4)], (east ? x + w - 1.6 : x + 1.6) * TILE, (y + 0.9) * TILE, 10);
  if (hash2(x, y, 1343) < 0.5) addProp(m, ['planter_g', 'planter_sq', 'potted'][Math.floor(hash2(x, y, 1344) * 3)], (east ? x + 1.4 : x + w - 1.4) * TILE, (y + g - 0.8) * TILE, 10);
}

// ---------------------------------------------------------------------------
// World v2 lots (docs/WORLD-V2.md): Metro City's blocks are filled with real-sized buildings. A person is
// 42 px (1.75 m), so a metre is 24 px, three quarters of a tile: shopfronts 6-12 m (5-9 tiles), houses
// 10-15 m on their lots, downtown towers 20-40 m (16-30 tiles). LOT: [narrowest, widest, depth] in tiles
// for each kind of building (the prefab's own layout - where the building stands in its lot, the doors,
// the parking - is scaled into the lot).
const LOT = {
  tower1: [16, 24, 22], tower2: [18, 28, 26], hotel: [16, 22, 20], bank: [16, 20, 16], bank2: [14, 18, 14], theatre: [14, 18, 18],
  vellori: [9, 12, 14], monarch: [9, 12, 14], royale: [8, 10, 12], diamond: [8, 11, 12], crown: [8, 11, 12], boutique: [9, 12, 12],
  conv: [7, 10, 12], quickstop: [8, 11, 13], liquor: [7, 10, 12], rest1: [6, 9, 12], rest2: [6, 9, 12], diner: [7, 10, 12],
  redawning: [6, 9, 12], greenbistro: [6, 9, 12], arcade: [7, 9, 13], tattoo: [5, 7, 12], club: [10, 13, 14], clubnova: [12, 16, 14],
  clubeclipse: [12, 16, 14], shops1: [30, 36, 12], shops2: [30, 36, 12], strip: [24, 30, 22], trail: [12, 16, 14], motors: [18, 22, 18],
  dealer: [20, 26, 18], fuel: [16, 20, 12], gas: [14, 18, 14], repair: [12, 15, 14], beachbar: [12, 16, 12],
  apt1: [10, 14, 16], apt2: [10, 14, 16], apt3: [16, 22, 14], apt4: [14, 18, 16],
  house1: [11, 14, 18], house2: [11, 14, 18], house3: [11, 14, 18], house4: [12, 15, 18], house5: [12, 15, 18], house6: [14, 18, 20],
  house7: [11, 14, 18], house8: [11, 14, 18], house9: [11, 14, 18], shanty1: [8, 11, 12], shanty2: [8, 11, 12], shanty3: [8, 11, 12],
  hospital: [26, 32, 22], police: [28, 34, 18], police2: [20, 26, 18], police3: [18, 24, 16], fire: [14, 18, 14], school: [22, 28, 20],
  church: [12, 16, 18], warehouse: [20, 28, 24], industrial: [26, 34, 24], construction: [16, 22, 18], junkyard: [20, 26, 18], pool: [18, 22, 16],
  park: [14, 18, 14], tackle2: [12, 16, 10], shack: [10, 13, 12], farmstead: [18, 22, 14],
};
// How deep a row of fronts is, by district (tiles); and how wide the plain buildings are (the backs
// along a street to the north, the infill).
const V2DEPTH = { towers: [20, 28], civic: [16, 26], commercial: [12, 18], nightlife: [12, 16], redlight: [11, 15], oldtown: [8, 12], apartments: [13, 18],
  southside: [10, 15], industrial: [18, 28], factory: [18, 28], harbor: [18, 28], beach: [12, 18], luxury: [14, 22], houses: [14, 20], park: [10, 14], arts: [16, 20] };
const V2W = { towers: [16, 26], civic: [16, 26], commercial: [6, 12], nightlife: [6, 12], redlight: [6, 10], oldtown: [4, 8], apartments: [10, 16],
  southside: [7, 12], industrial: [18, 32], factory: [18, 32], harbor: [18, 32], beach: [8, 14], luxury: [12, 20], houses: [10, 14], park: [8, 12], arts: [5, 10] };
// Metro City is World v2 (the whole central island north of the river, and Southside south of it).
// (and the Gull Isles' villages: a few small blocks between their lanes, lots sized to fit)
const v2At = (m, b) => { const i = (b.y + (b.h >> 1)) * m.w + b.x + (b.w >> 1); return m.zone[i] === Z.CITY || m.dist[i] === 6 || (m.zone[i] === Z.GULL && (frontage(m, b, 'S') === 'street' || frontage(m, b, 'N') === 'street')); };

// Where the building stands in a v2 lot that needs open ground (fractions of the lot): the police station's
// yard for its motor pool, the car dealer's display lot, the strip mall's car park, the school yard, the
// warehouse's loading yard.
const V2_SOLID = { police: [0, 0, 0.62, 0.78], dealer: [0, 0, 0.6, 0.5], motors: [0, 0, 0.7, 0.55], strip: [0, 0, 1, 0.56], school: [0, 0, 1, 0.66], warehouse: [0, 0, 1, 0.7] };
// A prefab's layout in a lot of another size: the building and its yards scaled with the lot.
function scaledPrefab(pf, tw, th, key = null) {
  const sx = tw / pf.tw, sy = th / pf.th;
  const f = key && V2_SOLID[key];
  const [a, b, c, d] = f ? [f[0] * pf.tw, f[1] * pf.th, f[2] * pf.tw, f[3] * pf.th] : pf.solid;
  const x0 = Math.round(a * sx), y0 = Math.round(b * sy);
  const x1 = Math.max(x0 + 2, Math.round(c * sx)), y1 = Math.max(y0 + 2, Math.round(d * sy));
  return { ...pf, tw, th, solid: [x0, y0, Math.min(tw, x1), Math.min(th, y1)] };
}

// What lies just outside one side of a block: 'street' (pavement, a street's asphalt, a plaza), 'alley'
// (an alley's asphalt) or null (more land, water...).
function frontage(m, b, face) {
  let street = 0, alley = 0, n = 0;
  const look = (tx, ty) => {
    n++;
    const t = m.tileAt(tx, ty);
    if (t === T.SIDEWALK || t === T.PLAZA) street++;
    else if (t === T.ROAD || t === T.BRIDGE) { const r = m.roadRank[ty * m.w + tx]; if (r === 1) alley++; else if (r !== 3) street++; }
  };
  if (face === 'S' || face === 'N') { const y = face === 'S' ? b.y + b.h : b.y - 1; for (let x = b.x; x < b.x + b.w; x++) look(x, y); }
  else { const x = face === 'E' ? b.x + b.w : b.x - 1; for (let y = b.y; y < b.y + b.h; y++) look(x, y); }
  return street >= n * 0.3 ? 'street' : alley >= n * 0.45 ? 'alley' : null;
}
// Districts built wall to wall: what's left inside a block is built over rather than left open.
const BUILT_UP = new Set(['towers', 'civic', 'commercial', 'nightlife', 'redlight', 'oldtown', 'apartments', 'southside', 'industrial', 'factory', 'harbor', 'arts']);

// A row of fronts that runs on across the Arts District's west edge (the Civic Center's long block below North
// Boulevard) is two rows, each its own district's, so the galleries and the theatre get the arts end of it.
function artsSplit(m, row) {
  const X = PX(ARTS.x0);
  if (row.y + row.h <= PY(ARTS.y0) || row.y >= PY(ARTS.y1) || row.x > X - 8 || row.x + row.w < X + 8) return [row];
  const left = { ...row, w: X - row.x, iv: [[row.x, X]], d: m.dist[(row.y + (row.h >> 1)) * m.w + row.x + ((X - row.x) >> 1)] };
  const right = { ...row, x: X, w: row.x + row.w - X, iv: [[X, row.x + row.w]], d: 46 };
  return [left, right];
}

// One block of the v2 city. The side on a street to the south is the front: a row of lots facing the
// camera, as deep as the district builds (businesses and homes go there, filled later by placeSpecials
// and fillRowV2). Behind it, or in a block that only reaches a street on its north side, a row of plain
// buildings backs onto that street (their fronts face away from the camera: the backs and roofs of the
// south side of a street). Whatever is left inside is back lots: yards, parking, the odd building.
function v2Block(m, b, rows, rand) {
  const st = DISTRICTS[b.d].style;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  if ((m.plazas || []).some((p) => cx > p.x0 && cx < p.x1 && cy > p.y0 && cy < p.y1)) { plazaFill(m, b, rand); return; }
  const D = V2DEPTH[st] || [12, 18];
  const fS = frontage(m, b, 'S'), fN = frontage(m, b, 'N');
  let y1 = b.y + b.h;
  if (fS === 'street' && b.h >= 6 && b.w >= 5) {
    let depth = Math.min(b.h, D[0] + Math.floor(rand() * (D[1] - D[0] + 1)));
    if (fN === 'street' && b.h >= 2 * D[0] + 2) depth = Math.min(depth, Math.floor(b.h / 2)); // two rows back to back
    if (b.h - depth < 5) depth = b.h;                                                         // no thin strip behind
    rows.push(...artsSplit(m, { b, d: b.d, x: b.x, y: y1 - depth, w: b.w, h: depth, face: 'S', iv: [[b.x, b.x + b.w]], v2: true }));
    y1 -= depth;
  }
  const h = y1 - b.y;
  if (h < 3) return;
  const row = { b, d: b.d, x: b.x, y: b.y, w: b.w, h, face: 'N' };
  if (fN === 'street' || (fN === 'alley' && fS !== 'street')) {
    // the backs along the street to the north (plain buildings, fronts facing away)
    const depth = Math.min(h, D[1] + 2);
    roofRowV2(m, row, b.x, b.y, b.w, h - depth < 4 ? h : depth, st, rand, true);
    if (h - depth >= 4) backLots(m, { ...row, y: b.y + depth, h: h - depth }, st, rand);
  } else if (fS !== 'street' && ((frontage(m, b, 'E') || frontage(m, b, 'W')) && b.w <= 40 || (BUILT_UP.has(st) && b.w >= 4 && h >= 4))) {
    roofRowV2(m, row, b.x, b.y, b.w, h, st, rand, true); // a sliver between side streets, the odd corner of a dense block: built over
  } else backLots(m, row, st, rand);
}

// A run of plain buildings, shoulder to shoulder, each its own width by the district (a long run is never
// one long building). back: their fronts face away from the camera (the renderer shows a plain back wall).
function roofRowV2(m, row, x, y, w, h, st, rand, back = false) {
  const W = V2W[st] || [8, 14];
  const kinds = (STYLE[st] && STYLE[st].roofKinds) || ['tar'];
  let x0 = x;
  while (x0 < x + w) {
    const left = x + w - x0;
    let bw = left <= W[1] ? left : W[0] + Math.floor(rand() * (W[1] - W[0] + 1));
    if (left - bw < W[0]) bw = left;
    if (bw < 3) break;
    roofOne(m, row, x0, y, bw, h, kinds[Math.floor(rand() * kinds.length)], Math.floor(rand() * 1e9), back);
    x0 += bw;
  }
}

// Back lots: the inside of a block behind its buildings - car parks, yards, now and then another building.
function backLots(m, row, st, rand) {
  const S = STYLE[st] || STYLE.commercial;
  const { x, y, w, h } = row;
  // the yards and works of the industrial blocks: sheds and warehouses with their yards between
  if ((st === 'industrial' || st === 'factory' || st === 'harbor') && w >= 10 && h >= 10) {
    const bh = Math.min(h, 14 + Math.floor(rand() * 10));
    roofRowV2(m, row, x, y, w, bh, st, rand, true);
    if (h - bh >= 4) filler(m, { ...row, y: y + bh, h: h - bh, face: 'S' }, x, w, { ...S, roof: 0, filler: 'yard' }, rand, false);
    return;
  }
  if (w >= 6 && h >= 6 && rand() < (BUILT_UP.has(st) ? 0.7 : 0.4)) { roofRowV2(m, row, x, y, w, h, st, rand, true); return; }
  filler(m, { ...row, face: 'S' }, x, w, { ...S, roof: 0, filler: st === 'towers' || st === 'civic' ? 'plaza' : S.filler === 'park' ? 'park' : 'parking' }, rand, false);
}

// The scraps of land the blocks leave along a diagonal or curving street (too small or too ragged for a
// row of lots): in the dense districts of the v2 city, small buildings step along the street's edge the
// way axis-aligned boxes have to (docs/WORLD-V2.md), instead of a sawtooth of empty paving.
function fillScraps(m, rand) {
  const W = m.w, H = m.h;
  const free = new Uint8Array(W * H);
  for (const i of m.leftover) {
    const t = m.tiles[i], st = DISTRICTS[m.dist[i]].style;
    if (m.bld[i] < 0 && !m.reserve[i] && BUILT_UP.has(st) && (t === T.PLAZA || t === T.LOT || t === T.GRASS) && v2At(m, { x: i % W, y: (i / W) | 0, w: 1, h: 1 })) free[i] = 1;
  }
  const order = m.leftover.slice().sort((a, b) => a - b);
  for (const i0 of order) {
    if (!free[i0]) continue;
    const x0 = i0 % W, y0 = (i0 / W) | 0, st = DISTRICTS[m.dist[i0]].style;
    const Wm = (V2W[st] || [8, 14])[1];
    let w = 0;
    while (w < Wm && free[y0 * W + x0 + w]) w++;
    if (w < 4) continue;
    let h = 0;
    while (h < 20) { let ok = true; for (let x = x0; x < x0 + w; x++) if (!free[(y0 + h) * W + x]) { ok = false; break; } if (!ok) break; h++; }
    if (h < 4) continue;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) free[y * W + x] = 0;
    const kinds = (STYLE[st] && STYLE[st].roofKinds) || ['tar'];
    roofOne(m, { d: m.dist[i0] }, x0, y0, w, h, kinds[Math.floor(rand() * kinds.length)], Math.floor(rand() * 1e9));
  }
}

// Museum Square (metro.js MUSEUM_SQUARE): the open ground between the Metro Museum of Art's block, Northbridge Avenue
// and the bend of the highway's frontage road, paved and kept open before the blocks are found.
function paveSquare(m, R) {
  const out = [];
  for (let ty = R.y0; ty < R.y1; ty++) for (let tx = R.x0; tx < R.x1; tx++) {
    const i = ty * m.w + tx;
    if (!m.land[i] || m.zone[i] !== Z.CITY || m.tiles[i] !== T.GRASS || (m.reserve[i] & ~16) || m.deck[i] || m.lvl0Block[i]) continue;
    m.tiles[i] = T.PLAZA; m.reserve[i] |= 16; out.push(i);
  }
  return out;
}
function paveMuseumSquare(m) {
  const R = { x0: Math.ceil(PX(MUSEUM_SQUARE.x0)), y0: Math.round(PY(MUSEUM_SQUARE.y0)), x1: Math.floor(PX(MUSEUM_SQUARE.x1)), y1: Math.round(PY(MUSEUM_SQUARE.y1)) };
  Object.defineProperty(m, '_museumSq', { value: paveSquare(m, R), enumerable: false, configurable: true });
}
// ...and dressed once the buildings stand: the fountain at its heart, statues on their plinths round it, plane trees and
// benches along its edges, cafe tables out in front of the museum's steps, lamps.
function dressMuseumSquare(m) {
  const sq = m._museumSq || [];
  if (sq.length < 40) return;
  const W = m.w, H = m.h, open = new Set(sq);
  // how far each tile is from the square's edge (tiles), so the big pieces stand in the open middle
  const inner = (i, r) => { const x = i % W, y = (i / W) | 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!open.has((y + dy) * W + x + dx) || m.bld[(y + dy) * W + x + dx] >= 0) return false; return true; };
  let sx = 0, sy = 0, n = 0;
  for (const i of sq) if (inner(i, 2)) { sx += i % W; sy += (i / W) | 0; n++; }
  if (!n) return;
  const cx = sx / n, cy = sy / n;
  const best = (pred, score) => { let b = -1, bs = Infinity; for (const i of sq) { if (!pred(i)) continue; const v = score(i % W, (i / W) | 0); if (v < bs) { bs = v; b = i; } } return b; };
  const used = [];
  const free = (x, y, r) => used.every(([ux, uy, ur]) => Math.hypot(ux - x, uy - y) >= ur + r);
  const put = (t, i, r, solid = 0, extra = null) => { const x = (i % W) + 0.5, y = ((i / W) | 0) + 0.5; used.push([x, y, r]); addProp(m, t, x * TILE, y * TILE, solid, extra); };
  const f = best((i) => inner(i, 3), (x, y) => Math.hypot(x - cx, y - cy));
  if (f >= 0) put('fountain', f, 4, 36);
  // statues round the fountain
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + 0.6;
    const tx = cx + Math.cos(a) * 9, ty = cy + Math.sin(a) * 6;
    const i = best((j) => inner(j, 1) && free(j % W + 0.5, ((j / W) | 0) + 0.5, 2.5), (x, y) => Math.hypot(x - tx, y - ty));
    if (i >= 0 && Math.hypot(i % W - tx, ((i / W) | 0) - ty) < 6) put('statue', i, 2.5, 8);
  }
  // trees and benches along the edges, lamps between
  let k = 0;
  for (const i of sq) {
    const x = i % W, y = (i / W) | 0;
    if (inner(i, 1) || (x * 7 + y * 3) % 5) continue;
    if (!free(x + 0.5, y + 0.5, 2.6)) continue;
    const t = k % 3 === 0 ? 'tree_b' : k % 3 === 1 ? 'bench_m' : 'lamp';
    put(t, i, 2.6, t === 'tree_b' ? 12 : 0);
    k++;
  }
  // cafe tables in front of the museum's steps
  const mus = m.buildings.find((b) => b.name === 'Metro Museum of Art' && !b.gone);
  if (mus) for (let j = 0; j < 4; j++) {
    const tx = mus.tx + mus.tw * (0.18 + j * 0.21), ty = mus.ty + mus.th + 2.2;
    const i = Math.floor(ty) * W + Math.floor(tx);
    if (open.has(i) && free(tx, ty, 1.6)) { used.push([tx, ty, 1.6]); addProp(m, j % 2 ? 'cafetable' : 'umbrella_r', tx * TILE, ty * TILE, 0); }
  }
  (m.squares ||= []).push({ x: Math.floor(cx) - 6, y: Math.floor(cy) - 4, w: 12, h: 8, name: 'Museum Square' });
  (m.landmarks ||= []).push({ name: 'Museum Square', type: 'square', x: Math.round((cx - 8) * TILE), y: Math.round((cy - 6) * TILE), w: 16 * TILE, h: 12 * TILE });
}

// An open square: paving, a fountain in the middle, trees and benches round it, lamps at the corners.
function plazaFill(m, b, rand) {
  m.fill(b.x, b.y, b.w, b.h, T.PLAZA);
  const cx = (b.x + b.w / 2) * TILE, cy = (b.y + b.h / 2) * TILE;
  if (b.w >= 8 && b.h >= 8) addProp(m, 'fountain', cx, cy, 36);
  for (let k = 0; k < Math.min(10, Math.floor((b.w * b.h) / 60)); k++) {
    const a = (k / 10) * Math.PI * 2 + rand(), r = 0.35 + rand() * 0.1;
    const x = cx + Math.cos(a) * b.w * TILE * r, y = cy + Math.sin(a) * b.h * TILE * r;
    addProp(m, k % 3 === 0 ? 'tree_b' : k % 3 === 1 ? 'bench_m' : 'planter_sq', x, y, k % 3 === 0 ? 12 : 0);
  }
  for (const [fx, fy] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) if (b.w >= 10 && b.h >= 10) addProp(m, 'lamp', (b.x + b.w * fx) * TILE, (b.y + b.h * fy) * TILE);
  m.squares ||= [];
  m.squares.push({ x: b.x, y: b.y, w: b.w, h: b.h });
}

// A row of fronts in the v2 city: real-sized lots of the district's kinds side by side, the gaps between
// them walled yards or narrow passages; the neighbouring district's style creeps in near a border.
function fillRowV2(m, row, rand) {
  const style = DISTRICTS[row.d].style;
  const st = OPTS?.styles?.[row.d] || STYLE[style];   // (World v3: a town's own style, world3-towns.js TOWN_STYLES)
  const near = [];
  for (const [dx, dy] of [[-14, 0], [14 + row.w, 0], [row.w / 2, -12], [row.w / 2, row.h + 12]]) {
    const d = m.dist[Math.max(0, Math.min(m.h - 1, Math.floor(row.y + dy))) * m.w + Math.max(0, Math.min(m.w - 1, Math.floor(row.x + dx)))];
    if (d !== row.d && STYLE[DISTRICTS[d].style] && DISTRICTS[d].style !== 'park') near.push(STYLE[DISTRICTS[d].style]);
  }
  const minW = Math.min(...Object.keys(st.gen).filter((k) => LOT[k]).map((k) => LOT[k][0]));
  for (const [a, b] of row.iv) {
    let x = a;
    while (x < b) {
      const rem = b - x;
      const sty = near.length && rand() < 0.25 ? near[Math.floor(rand() * near.length)] : st;
      const walled = URBAN.has(style);
      if (rem >= minW + 4 && rand() < (walled ? 0.05 : 0.1)) { const gw = Math.min(rem, 3 + Math.floor(rand() * 3)); if (walled) walledGap(m, row, x, gw, rand); else filler(m, row, x, gw, sty, rand); x += gw; continue; }
      const fits = Object.keys(sty.gen).filter((k) => rowFits(row, k, [x, b]));
      if (!fits.length) {
        if (rem >= 3) roofRowV2(m, row, x, row.y, rem, row.h, style, rand);
        break;
      }
      let tot = 0;
      for (const k of fits) tot += sty.gen[k];
      let r = rand() * tot, pick = fits[0];
      for (const k of fits) { r -= sty.gen[k]; if (r <= 0) { pick = k; break; } }
      const L = LOT[pick];
      let tw = Math.min(rem, L[0] + Math.floor(rand() * (L[1] - L[0] + 1)));
      if (rem - tw < minW) tw = rem - tw < 3 && rem <= L[1] + 4 ? rem : tw; // no sliver left over at the end
      const th = Math.min(row.h, L[2] + Math.floor(rand() * 3));
      placePrefab(m, row, pick, x, null, rand, { tw, th });
      x += tw;
    }
  }
}

// Bank branches (one per part of the world that lacks one) and street ATMs (up to two per
// district), made from existing storefronts so the city layout doesn't move.
function buildBanking(m) {
  const distOf = (p) => m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)];
  const walk = (x, y) => { const t = m.tileAtPx(x, y); return t === T.SIDEWALK || t === T.PLAZA || t === T.LOT || t === T.GRASS; };
  const addAtm = (b, x, side) => { if (b && ![1.6, -1.6, 2.4, -2.4].some((k) => wallAtm(m, b, x + side * k, 'bank'))) wallAtm(m, b, x + side * 1.6, 'bank', true); };
  const shops = () => m.pois.filter((p) => p.kind === 'delivery' && p.b !== undefined && !p.fixed);
  // a branch in each part of the world, and in the outlying neighbourhoods of the big city
  const areas = Object.values(ISLANDS).filter((I) => !I.boatOnly).map((I) => ({ name: I.name, box: I.box, inside: (p) => m.zoneAt(p.x, p.y) === I.zone }));
  for (const d of [18, 10, 6, 2]) areas.push({ name: DISTRICTS[d].name, box: null, inside: (p) => distOf(p) === d, d });
  for (const I of areas) {
    const inIsl = I.inside;
    if (m.pois.some((p) => p.kind === 'bank' && inIsl(p))) continue;
    if (!I.box) { let sx = 0, sy = 0, n = 0; for (const p of shops()) if (inIsl(p)) { sx += p.x / TILE; sy += p.y / TILE; n++; } if (!n) continue; I.box = [sx / n, sy / n, sx / n, sy / n]; }
    const [x0, y0, x1, y1] = I.box;
    const cx = (x0 + x1) / 2 * TILE, cy = (y0 + y1) / 2 * TILE;
    const heavy = (p) => /warehouse|factory|depot|plant|yard/i.test(p.label) ? 1 : 0; // a bank in a factory would be odd
    const c = shops().filter((p) => inIsl(p) && (walk(p.x - 40, p.y) || walk(p.x + 40, p.y))).sort((a, b) => heavy(a) - heavy(b) || Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
    if (!c) continue;
    const side = walk(c.x - 40, c.y) ? -40 : 40;
    const old = c.label;
    const dname = DISTRICTS[distOf(c)] ? DISTRICTS[distOf(c)].name : I.name;
    c.kind = 'bank'; c.label = `First Pixel Bank - ${dname}`; c.r = 48;
    const b = m.buildings[c.b];
    if (b) for (const s of b.signs) if (s.text === old) s.text = 'First Pixel Bank';
    addAtm(b, c.x, side);
  }
}

// Cash machines. Nearly all of them are set into a building front: against the wall beside a
// shop, bank or bar door, on the pavement in front (wallAtm). Every district with streets gets a
// few - busy districts more - spread out and preferring spots near shops and landmarks; the
// nightclubs and some corner stores have one inside. Only where a district has no building
// front to use at all does a freestanding kiosk go up, at the edge of the pavement. Deposits are
// quick (see server/systems/economy.js), so cash need never be carried far.
const ATM_TARGET = { towers: 5, commercial: 5, nightlife: 4, redlight: 4, oldtown: 4, civic: 4, apartments: 4, southside: 4, arts: 4, houses: 3, luxury: 3, beach: 3, harbor: 3, industrial: 3, factory: 2, park: 2, airport: 2, rural: 2, desert: 2, rocky: 0, wild: 1, water: 0 };
const ATM_SPACING = 700;
// lots with a cash machine painted beside the door: x fraction of the lot (no sprite needed)
const PAINTED_ATM = { bank2: 0.488 };
const ATM_LOOKS = ['blue', 'red', 'green', 'gold', 'grey', 'canopy', 'leaf', 'hood', 'recess', 'cash', 'wood', 'frame'];
const NO_ATM_FRONT = /^(house|apt|shanty|shack|farm|estate|church|school|park|construction|site|junkyard|pool)/;
const FOOT = new Set([T.SIDEWALK, T.PLAZA, T.LOT]);

// Can a cash machine stand against building b's front at x (world px)? Its base is on paving
// right below the wall, clear of doors, other machines and street furniture.
const FOOT_LOOSE = new Set([T.SIDEWALK, T.PLAZA, T.LOT, T.DIRT, T.GRASS, T.SAND]);
function atmSpot(m, b, x, loose = false) {
  const F = loose ? FOOT_LOOSE : FOOT;
  const wy = (b.ty + b.th) * TILE;
  if (onSubwayPlaza(m, x, wy + 8)) return false;
  if (/Museum|Playhouse|Theat(?:re|er)|Chapel/.test(b.name || '')) return false;   // (not set into the front of a museum or a theatre)
  if (x < b.tx * TILE + 22 || x > (b.tx + b.tw) * TILE - 22) return false;
  for (const dx of [-18, 0, 18]) if (m.tileAtPx(x + dx, wy - 6) !== T.BUILDING || !F.has(m.tileAtPx(x + dx, wy + 8))) return false;
  if (!FOOT_LOOSE.has(m.tileAtPx(x, wy + 36))) return false; // room to stand at it
  for (const p of m.pois) if (Math.abs(p.x - x) < 52 && p.y > wy - 8 && p.y < wy + 60) return false; // a door (or another ATM) right there
  if (ATM_PG && ATM_PG.m === m) { if (ATM_PG.any(x - 31, wy - 41, x + 31, wy + 41, (q) => Math.abs(q.x - x) < 30 && Math.abs(q.y - wy) < 40)) return false; }
  else for (const q of m.props) if (Math.abs(q.x - x) < 30 && Math.abs(q.y - wy) < 40) return false;
  for (const pu of m.pumps || []) if (Math.hypot(pu.x - x, pu.y - wy) < 60) return false;
  return true;
}
// (the props near a spot while the ATMs are placed: propgrid.js - that pass only adds props)
let ATM_PG = null;
function wallAtm(m, b, x, look, force = false, loose = false) {
  if (!force && !atmSpot(m, b, x, loose)) return null;
  const wy = (b.ty + b.th) * TILE;
  addProp(m, 'atmw', x, wy + 5, 11, { v: look });
  const poi = { id: m.pois.length, kind: 'atm', label: 'ATM', x, y: wy + 28, r: 36 };
  m.pois.push(poi);
  return poi;
}

function buildStreetAtms(m) {
  ATM_PG = propGrid(m);
  try { streetAtms(m); } finally { ATM_PG = null; ATM_BOX = null; }
}
function streetAtms(m) {
  const atms = m.pois.filter((p) => p.kind === 'atm');
  const distAt = (x, y) => m.dist[Math.floor(y / TILE) * m.w + Math.floor(x / TILE)];
  // inside: every nightclub, and every other corner store ("ATM inside")
  let shop = 0;
  for (const bid of m.walkIns || []) {
    const b = m.buildings[bid], wi = b.walkIn;
    for (const u of wi.units) {
      if (u.kind !== 'club' && !(u.kind === 'convenience' && shop++ % 2 === 0)) continue;
      const dir = wi.south ? 1 : -1;
      const row = u.counterRow + dir * 2; // in the room, a step out from the counter
      if (row < wi.y0 || row > wi.y1) continue;
      const doorX = u.door.tx + 1;
      const col = Math.abs(u.x0 - doorX) >= 3 ? u.x0 : Math.abs(u.x1 - doorX) >= 3 ? u.x1 : -1;
      if (col < 0) continue;
      const x = (col + 0.5) * TILE + (col === u.x0 ? 2 : -2), y = (row + 1) * TILE - 3;
      addProp(m, 'atmw', x, y, 11, { v: u.kind === 'club' ? 'neon' : 'allday', inside: bid });
      const poi = { id: m.pois.length, kind: 'atm', label: 'ATM', x, y: y + 22, r: 36, b: bid };
      m.pois.push(poi);
      atms.push(poi);
    }
  }
  // building fronts: three spots along each one that isn't a home / chapel / yard
  const cands = DISTRICTS.map(() => []);
  // (out in the country, where the stores front onto dirt and grass, the base may stand on that)
  const strict = DISTRICTS.map(() => 0);
  for (const loose of [false, true]) for (const b of m.buildings) {
    if (b.gone || b.tw < 3 || b.walkIn && b.walkIn.units.some((u) => u.kind === 'club') || NO_ATM_FRONT.test(b.kind)) continue;
    for (const fx of [0.18, 0.5, 0.82]) {
      const x = Math.round((b.tx + fx * b.tw) * 2) / 2 * TILE;
      const di = distAt(x, (b.ty + b.th) * TILE + 8);
      if (loose && (strict[di] || !['rural', 'desert', 'wild', 'park', 'beach', 'airport', 'factory'].includes(DISTRICTS[di].style))) continue;
      if (!atmSpot(m, b, x, loose)) continue;
      cands[di].push({ b, x, y: (b.ty + b.th) * TILE + 28, prefab: b.prefab >= 0, loose });
      if (!loose) strict[di]++;
    }
  }
  const busy = (c) => m.pois.reduce((n, p) => n + (p.kind !== 'atm' && Math.abs(p.x - c.x) < 360 && Math.abs(p.y - c.y) < 360 ? 1 : 0), 0);
  DISTRICTS.forEach((d, di) => {
    const want = ATM_TARGET[d.style] ?? 2;
    let have = atms.filter((p) => distAt(p.x, p.y) === di).length;
    if (have >= want) return;
    const list = cands[di].map((c) => ({ ...c, w: busy(c) + hash2(LQX(c.x) | 0, LQY(c.y) | 0, 7) + (c.prefab ? 2 : 0) })).sort((a, b) => b.w - a.w);
    for (const c of list) {
      if (have >= want) break;
      if (atms.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < ATM_SPACING)) continue;
      const look = d.style === 'nightlife' || d.style === 'redlight' ? (hash2(LQX(c.x) | 0, LQY(c.y) | 0, 3) < 0.5 ? 'neon' : 'cash')
        : ATM_LOOKS[Math.floor(hash2(LQX(c.x) | 0, LQY(c.y) | 0, 5) * ATM_LOOKS.length)];
      const poi = wallAtm(m, c.b, c.x, look, false, c.loose);
      if (!poi) continue;
      atms.push(poi);
      have++;
    }
    if (!have && d.style !== 'wild' && d.style !== 'rocky') kioskAtm(m, di, atms, ['rural', 'desert'].includes(d.style));
  });
}

// A district with streets but not one building front to use (farm country, the desert): a
// freestanding kiosk at the back edge of the pavement or verge, never out in the middle of it.
// The wild places - woods, peaks, the islets - have none.
function kioskAtm(m, di, atms, loose) {
  const F = loose ? FOOT_LOOSE : FOOT;
  // (only the district's own box of tiles: the same scan, row by row, without the rest of the map)
  const bb = distBoxes(m)[di];
  if (!bb) return;
  for (let ty = Math.max(2, bb[1]); ty < Math.min(m.h - 2, bb[3] + 1); ty++) for (let tx = Math.max(2, bb[0]); tx < Math.min(m.w - 2, bb[2] + 1); tx++) {
    const i = ty * m.w + tx;
    if (m.dist[i] !== di || !F.has(m.tiles[i]) || m.reserve[i] & 3 || m.deck[i] || hash2(LX(tx), LY(ty), 41) > 0.3) continue;
    // pavement with the road in front (south) and no pavement behind it: the back edge
    if (m.tileAt(tx, ty + 2) !== T.ROAD && m.tileAt(tx, ty + 1) !== T.ROAD) continue;
    const back = m.tileAt(tx, ty - 1);
    if ((!loose && FOOT.has(back)) || back === T.ROAD || back === T.WATER || back === T.DEEP) continue;
    if (m.tileAt(tx - 1, ty) === T.ROAD || m.tileAt(tx + 1, ty) === T.ROAD) continue;
    const x = (tx + 0.5) * TILE, y = ty * TILE + 4;
    if (ATM_PG && ATM_PG.m === m ? ATM_PG.any(x - 41, y - 41, x + 41, y + 41, (q) => Math.abs(q.x - x) < 40 && Math.abs(q.y - y) < 40) : m.props.some((q) => Math.abs(q.x - x) < 40 && Math.abs(q.y - y) < 40)) continue;
    addProp(m, 'atmw', x, y + 20, 11, { v: 'kiosk' });
    const poi = { id: m.pois.length, kind: 'atm', label: 'ATM', x, y: y + 42, r: 36 };
    m.pois.push(poi);
    atms.push(poi);
    return;
  }
}

// every district's box of tiles [x0, y0, x1, y1] (inclusive), while the ATMs are placed
let ATM_BOX = null;
function distBoxes(m) {
  if (ATM_BOX && ATM_BOX.m === m) return ATM_BOX.out;
  const out = [];
  for (let ty = 0; ty < m.h; ty++) for (let tx = 0, r = ty * m.w; tx < m.w; tx++) {
    const d = m.dist[r + tx];
    const b = out[d];
    if (!b) out[d] = [tx, ty, tx, ty];
    else { if (tx < b[0]) b[0] = tx; if (tx > b[2]) b[2] = tx; if (ty > b[3]) b[3] = ty; }
  }
  ATM_BOX = { m, out };
  return out;
}

// ---- keeping set pieces off the roads ---------------------------------------------------------
// The farmhouses, cottages, the co-op, the mansion on the hill and the airports' hangars go down at fixed spots, laid
// out for the first world. World v2's roads run where they like, and a few ran straight through them (the Desert
// Highway through the Dry Creek Farm Co-op): the house painted over the road's tiles, but the road itself - what the art
// draws and the traffic drives - went on through it. Before such a piece goes down, its rectangle is checked against
// every ground-level road (its centreline, half its width and a margin), and a crossed piece moves to the nearest
// open spot round it.
const ROAD_CELL = 512;   // px: the grid the roads' segments are bucketed into
function roadGrid(m) {
  if (m._roadGrid && m._roadGrid.n === m.edges.length) return m._roadGrid;
  const cols = Math.ceil((m.w * TILE) / ROAD_CELL), rows = Math.ceil((m.h * TILE) / ROAD_CELL);
  const cells = new Map();
  for (const e of m.edges) {
    if (e.lvl !== 0) continue;
    const hw = e.hw || 64;
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1], b = e.pts[i];
      const c0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - hw) / ROAD_CELL)), c1 = Math.min(cols - 1, Math.floor((Math.max(a.x, b.x) + hw) / ROAD_CELL));
      const r0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - hw) / ROAD_CELL)), r1 = Math.min(rows - 1, Math.floor((Math.max(a.y, b.y) + hw) / ROAD_CELL));
      const seg = [a.x, a.y, b.x, b.y, hw, e.id];
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const k = r * cols + c; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(seg); }
    }
  }
  const g = { n: m.edges.length, cols, rows, cells };
  Object.defineProperty(m, '_roadGrid', { value: g, enumerable: false, configurable: true, writable: true });
  return g;
}
// does the segment a-b pass through the box [x0, x1] x [y0, y1]? (Liang-Barsky clipping)
function segInBox(ax, ay, bx, by, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  const P = [-dx, dx, -dy, dy], Q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
  for (let k = 0; k < 4; k++) {
    if (P[k] === 0) { if (Q[k] < 0) return false; continue; }
    const r = Q[k] / P[k];
    if (P[k] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}
// does a ground-level road's pavement (half its width + pad px) reach into the tile rectangle? skip: an edge id to leave
// out (the track an outpost sits at the end of)
export function roadCrosses(m, x, y, w, h, pad = 8, skip = -1) {
  const G = roadGrid(m);
  const X0 = x * TILE, Y0 = y * TILE, X1 = (x + w) * TILE, Y1 = (y + h) * TILE;
  const c0 = Math.max(0, Math.floor(X0 / ROAD_CELL)), c1 = Math.min(G.cols - 1, Math.floor(X1 / ROAD_CELL));
  const r0 = Math.max(0, Math.floor(Y0 / ROAD_CELL)), r1 = Math.min(G.rows - 1, Math.floor(Y1 / ROAD_CELL));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const l = G.cells.get(r * G.cols + c);
    if (!l) continue;
    for (const s of l) {
      if (s[5] === skip) continue;
      const e = s[4] + pad;
      if (segInBox(s[0], s[1], s[2], s[3], X0 - e, Y0 - e, X1 + e, Y1 + e)) return true;
    }
  }
  return false;
}
// open land for a piece: on the map, dry land (no lake), no road, building, field or lot under it, nothing reserved -
// and no other building within gap tiles of it (the houses' roofs stand up to the north in the art)
function openLand(m, x, y, w, h, gap = 4) {
  if (x - gap < 2 || y - gap < 2 || x + w + gap > m.w - 2 || y + h + gap > m.h - 2) return false;
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) {
    const i = ty * m.w + tx, t = m.tiles[i];
    if (!m.land[i] || m.lake[i] || m.reserve[i] || m.deck[i] || m.bld[i] >= 0) return false;
    if (t === T.ROAD || t === T.BRIDGE || t === T.WATER || t === T.DEEP || t === T.BUILDING || t === T.FIELD || t === T.LOT || t === T.DOCK || t === T.SIDEWALK) return false;
  }
  for (let ty = y - gap; ty < y + h + gap; ty++) for (let tx = x - gap; tx < x + w + gap; tx++) {
    const i = ty * m.w + tx;
    if (m.bld[i] >= 0 || m.tiles[i] === T.BUILDING) return false;
  }
  return true;
}
// a road within max tiles of a driveway leaving the row y0 of columns [x0, x0 + w) in direction dir (+1 south, -1 north)
function roadAhead(m, x0, w, y0, dir, max = 14) {
  for (let k = 0; k < max; k++) for (let i = 0; i < w; i++) { const t = m.tileAt(x0 + i, y0 + k * dir); if (t === T.ROAD || t === T.BRIDGE) return true; if (t === T.WATER || t === T.DEEP) return false; }
  return false;
}
// a road within d tiles beside the front of a w x h piece (west or east of its front row, or the row in front of it):
// a house moved off a road may have its road alongside rather than ahead (its drive turns to it: sideDrive)
function roadBeside(m, x, y, w, h, south, d = 6) {
  for (const row of south ? [y + h - 1, y + h, y + h + 1] : [y, y - 1, y - 2]) {
    for (let k = 1; k <= d; k++) for (const tx of [x - k, x + w - 1 + k]) { const t = m.tileAt(tx, row); if (t === T.ROAD || t === T.BRIDGE) return true; }
  }
  return false;
}
// The drive from a moved house's door (x0, y0: the first tile in front of it, dir its way out): straight ahead when a
// road is there, else along the row in front of the door to the nearer road beside it (open ground all the way), else
// straight ahead as far as the drive goes (driveTracks gives a drive that stops short of a road a dirt track).
function driveTo(m, x0, y0, dir, w = 1) {
  if (roadAhead(m, x0, w, y0, dir, 24)) return driveway(m, x0, w, y0, dir);
  const open = (t) => t === T.GRASS || t === T.DIRT || t === T.SAND || t === T.LOT;
  for (const row of [y0, y0 + dir]) {
    let best = null;
    for (const sx of [-1, 1]) {
      for (let k = 1; k <= 24; k++) {
        const t = m.tileAt(x0 + sx * k, row);
        if (t === T.ROAD || t === T.BRIDGE) { if (!best || k < best[1]) best = [sx, k]; break; }
        if (!open(t)) break;
      }
    }
    if (!best) continue;
    for (let k = 0; k < best[1]; k++) for (let i = 0; i < w; i++) { const x = x0 + best[0] * k + (best[0] < 0 ? 0 : i); for (const y of [y0, row]) if (open(m.tileAt(x, y))) m.set(x, y, T.LOT); }
    return true;
  }
  return driveway(m, x0, w, y0, dir);
}
// Where a w x h piece meant for (x, y) goes: there if no road's pavement reaches into it, else the nearest spot round
// it (rings out to r tiles, nearest first) that is open land, clear of the roads, passes must(x, y) and want(x, y) -
// or, when no spot passes want, the nearest that passes the rest. null: nowhere near. (Only a piece a road crosses
// moves: one that fronts a road, right up to its kerb, stays where it was laid out.)
function offTheRoad(m, x, y, w, h, want = null, r = 40, must = null) {
  if (!roadCrosses(m, x, y, w, h, 0)) return [x, y];
  let fallback = null;
  for (let d = 1; d <= r; d++) {
    const ring = [];
    for (let k = -d; k <= d; k++) ring.push([k, -d], [k, d]);
    for (let k = -d + 1; k < d; k++) ring.push([-d, k], [d, k]);
    ring.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]) || a[1] - b[1] || a[0] - b[0]);
    for (const [dx, dy] of ring) {
      const X = x + dx, Y = y + dy;
      if (!openLand(m, X, Y, w, h) || roadCrosses(m, X, Y, w, h, 8) || (must && !must(X, Y))) continue;
      if (!want || want(X, Y)) return [X, Y];
      fallback ||= [X, Y];
    }
  }
  return fallback;
}

// ---- estates: homes outside the city grid -----------------------------------------------------
// Farmhouses and cottages out in Dry Creek, the mansion up in Bayside Heights, beach houses on
// Sunset Beach. Each has a detached garage (a door that opens for its owner) and a driveway.
export const ESTATE_TYPES = {
  farmhouse: { name: 'Farmhouse', price: 18000, slots: 3 },
  cottage: { name: 'Creekside Cottage', price: 30000, slots: 2 },
  beach: { name: 'Beach House', price: 45000, slots: 3 },
  mansion: { name: 'Hilltop Mansion', price: 150000, slots: 6 },
};
const MANSION_SIZE = [26, 24];
// Dry Creek's farmhouses and cottages, either side of the county road: [type, prefab, x, y, fronts south]
const DRY_CREEK_ESTATES = [
  ['farmhouse', 'house2', 1112, 512, true], ['cottage', 'house1', 1124, 512, true], ['farmhouse', 'house3', 1172, 498, true],
  ['cottage', 'house3', 1146, 534, false], ['farmhouse', 'house1', 1182, 532, false],
];
// does a w x h rectangle come within g tiles of a Dry Creek farmhouse's lot (house and garage) - one moved off the
// roads must not land where another is still to go (skip: its own entry)
function nearDryCreek(X, Y, w, h, g, skip = -1) {
  return DRY_CREEK_ESTATES.some(([, key, x, y], i) => i !== skip && X < x + PREFABS[key].tw + 3 + g && X + w + g > x && Y < y + PREFABS[key].th + g && Y + h + g > y);
}

function buildEstates(m, rand) {
  m.garages ||= [];
  m.mansions ||= [];
  // Dry Creek: either side of the county road
  const plan = WD ? [] : DRY_CREEK_ESTATES;   // (the world build: Dry Creek is none of its places)
  // (a house and the garage beside it, off the roads, with a road ahead of its front for the driveway)
  const spot = (key, x, y, south, i = -1) => {
    const pf = PREFABS[key], s = pf.rot ? south : true;
    return offTheRoad(m, x, y, pf.tw + 3, pf.th, (X, Y) => roadAhead(m, X, pf.tw, s ? Y + pf.th : Y - 1, s ? 1 : -1) || roadBeside(m, X, Y, pf.tw + 3, pf.th, s), 40, (X, Y) => i < 0 || !nearDryCreek(X, Y, pf.tw + 3, pf.th, 4, i));
  };
  for (const [i, [type, key, x0, y0, south]] of plan.entries()) {
    const pf = PREFABS[key], p = spot(key, x0, y0, south, i);
    if (!p) continue;
    const [x, y] = p;
    m.fill(x - 1, y - 1, pf.tw + 6, pf.th + 2, T.GRASS);
    estateHouse(m, rand, type, key, x, y, south, null, x !== x0 || y !== y0);
  }
  // cabins, lodges and farmhouses out on the other islands
  for (const [type, key, ex, ey, south] of ISLAND_ESTATES) {
    pin(ex, ey);
    const x0 = PTX(ex), y0 = PTY(ey);   // (placed: World v3's gulf places)
    const pf = PREFABS[key], p = m.inside(x0, y0) && spot(key, x0, y0, south);
    if (!p) continue;
    const [x, y] = p;
    clearArea(m, x - 2, y - 2, pf.tw + 8, pf.th + 4);
    m.fill(x - 1, y - 1, pf.tw + 6, pf.th + 2, T.GRASS);
    estateHouse(m, rand, type, key, x, y, south, null, x !== x0 || y !== y0);
  }
  // no lot for it in town: the mansion goes up on the hill above Dry Creek (its gate to the north, onto a road)
  if (!m.mansions.length) {
    const [x, y] = offTheRoad(m, 1196, 480, MANSION_SIZE[0], MANSION_SIZE[1], (X, Y) => roadAhead(m, X + 11, 4, Y - 1, -1)) || [1196, 480];
    m.fill(x, y, MANSION_SIZE[0], MANSION_SIZE[1], T.GRASS);
    mansion(m, rand, x, y);
  }
}

// Remove whatever stands in a rectangle (buildings, their POIs and homes, props) - used to
// make room for a set piece after the general fill.
function clearArea(m, x, y, w, h) {
  const inside = (tx, ty) => tx >= x && tx < x + w && ty >= y && ty < y + h;
  for (const b of m.buildings) {
    if (b.gone || !(b.tx < x + w && b.tx + b.tw > x && b.ty < y + h && b.ty + b.th > y)) continue;
    b.gone = true;
    for (let ty = b.ty; ty < b.ty + b.th; ty++) for (let tx = b.tx; tx < b.tx + b.tw; tx++) { m.set(tx, ty, T.GRASS); m.bld[ty * m.w + tx] = -1; }
    if (b.roof >= 0 && m.roofs[b.roof]) m.roofs[b.roof].gone = true;
    if (b.prefab >= 0 && m.prefabs[b.prefab]) m.prefabs[b.prefab].gone = true;
    for (const p of m.pois) if (p.b === b.id) p.gone = true;
    if (b.home !== undefined && m.homes[b.home]) m.homes[b.home].gone = true;
  }
  m.pois = m.pois.filter((p) => !p.gone);
  m.pois.forEach((p, i) => { p.id = i; });
  // homes are referenced by index: keep the list, but a gone home is never offered
  m.prefabs = m.prefabs.map((p) => (p.gone ? { ...p, tw: 0, th: 0 } : p));
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) if (m.tiles[ty * m.w + tx] !== T.BUILDING) m.set(tx, ty, T.GRASS);
  // (most clearings take no props: then nothing below changes, and the lists aren't rebuilt for nothing)
  let any = false;
  for (const p of m.props) if (inside(Math.floor(p.x / TILE), Math.floor(p.y / TILE))) { any = true; break; }
  const keep = [];
  const remap = new Map();
  if (any) m.props.forEach((p, i) => { if (inside(Math.floor(p.x / TILE), Math.floor(p.y / TILE))) return; remap.set(i, keep.length); keep.push(p); });
  if (any && keep.length !== m.props.length) {
    const gone = new Set(m.props.filter((p, i) => !remap.has(i)));
    m.props = keep;
    m.lamps = m.lamps.filter((l) => !gone.has(l));
    m.propSolid = new Map();
    for (const [k, arr] of m.solidProps) {
      const kept = arr.filter((e) => (e.pi < 0 ? !inside(Math.floor(e.x / TILE), Math.floor(e.y / TILE)) : remap.has(e.pi)));
      for (const e of kept) if (e.pi >= 0) { e.pi = remap.get(e.pi); m.propSolid.set(e.pi, e); }
      if (kept.length) m.solidProps.set(k, kept); else m.solidProps.delete(k);
    }
  }
  m.parking = m.parking.filter((s) => !inside(Math.floor(s.x / TILE), Math.floor(s.y / TILE)));
  m.stalls = m.stalls.filter((s) => !inside(Math.floor(s.x / TILE), Math.floor(s.y / TILE)));
}

const nearestDist = (m, x, y) => m.dist[Math.min(m.h - 1, y) * m.w + Math.min(m.w - 1, x)];

// carve a driveway from (x0..x0+w-1, y) toward the road, straight up or down
function driveway(m, x0, w, y, dir) {
  for (let k = 0; k < 24; k++) {
    const yy = y + k * dir;
    if ([...Array(w).keys()].some((i) => { const t = m.tileAt(x0 + i, yy); return t === T.ROAD || t === T.BRIDGE; })) return true;
    for (let i = 0; i < w; i++) { const t = m.tileAt(x0 + i, yy); if (t !== T.WATER && t !== T.DEEP && t !== T.BUILDING && t !== T.SIDEWALK) m.set(x0 + i, yy, T.LOT); }
  }
  return false;
}

function addGarage(m, home, tx, ty, south, w = 3, moved = false) {
  for (let y = ty; y < ty + 3; y++) for (let x = tx; x < tx + w; x++) m.set(x, y, T.BUILDING);
  const g = { tx, ty, tw: w, th: 3, south, home: home.id };
  m.garages.push(g);
  // pull up in front of the door
  home.garage = { x: (tx + w / 2) * TILE, y: (south ? ty + 4.2 : ty - 1.2) * TILE, a: south ? Math.PI / 2 : -Math.PI / 2 };
  home.garageDoor = { x: (tx + w / 2) * TILE, y: (south ? ty + 3 : ty) * TILE, w: w * TILE };
  if (moved) driveTo(m, tx, south ? ty + 3 : ty - 1, south ? 1 : -1, w); else driveway(m, tx, w, south ? ty + 3 : ty - 1, south ? 1 : -1);
}

// moved: the house was moved off a road (offTheRoad) - its drives turn to the road beside it when none is ahead
function estateHouse(m, rand, type, key, x, y, south, dims = null, moved = false) {
  m.garages ||= [];
  m.mansions ||= [];
  const pf = dims ? scaledPrefab(PREFABS[key], dims.tw, dims.th, key) : PREFABS[key];
  if (!pf.rot) south = true; // painted lots face the camera: they only ever front onto a street to their south
  const d = nearestDist(m, x + 3, y + 7);
  const before = m.homes.length;
  placePrefab(m, { d, y, h: pf.th, face: south ? 'S' : 'N' }, key, x, null, rand, dims);
  const home = m.homes[before];
  if (!home) return;
  const T_ = ESTATE_TYPES[type];
  const n = m.homes.filter((h) => h.kind === type).length + 1;
  home.kind = type; home.name = `${T_.name} #${n}`; home.price = T_.price; home.slots = T_.slots;
  const poi = m.pois.find((q) => q.kind === 'home' && q.home === home.id);
  if (poi) poi.label = home.name;
  // the house's own walk to its door connects to the road too
  if (moved) driveTo(m, Math.floor(home.x / TILE), Math.floor(home.y / TILE) + (south ? 1 : -1), south ? 1 : -1);
  else driveway(m, Math.floor(home.x / TILE), 1, Math.floor(home.y / TILE) + (south ? 1 : -1), south ? 1 : -1);
  if (!pf.cars) addGarage(m, home, x + pf.tw, south ? y + pf.th - 3 : y, south, 3, moved); // (a painted house has its own garage and driveway)
  // yard dressing
  const yard = type === 'beach' ? ['palm_a', 'palm_b', 'umbrella_r', 'umbrella_y'] : type === 'farmhouse' ? ['tree_a', 'pallet', 'drum', 'wheelbarrow'] : ['tree_b', 'shrub_a', 'flowers_a', 'bush_c'];
  for (let k = 0; k < 4; k++) {
    // somewhere open in the yard - never on the roof, the path or the driveway
    for (let tries = 0; tries < 16; tries++) {
      const px = (x + 0.8 + rand() * (pf.tw - 1.6)) * TILE, py = (y + 0.8 + rand() * (pf.th - 1.6)) * TILE;
      const t = m.tileAtPx(px, py);
      if (t !== T.GRASS && t !== T.SAND && t !== T.DIRT && t !== T.PLAZA) continue;
      if ([[-14, 0], [14, 0], [0, -14], [0, 14]].some(([dx, dy]) => m.tileAtPx(px + dx, py + dy) === T.BUILDING)) continue;
      addProp(m, yard[k], px, py, yard[k].startsWith('tree') || yard[k].startsWith('palm') ? 12 : 0);
      break;
    }
  }
}

// ---- houses along the winding drives -------------------------------------------------------------------------------
// Pine Hills, the Lake District and The Bluffs are laid out on curving drives and courts, and the block fill (rows of
// lots along straight streets to their south) left them almost empty: lawns round winding asphalt. Walk each drive and
// court and put houses along it. A painted house always faces south, so where the road runs east-west a house goes on
// its north side, its front to the road and its walk straight down to it; where the road runs north-south a house
// stands beside it, its walk turning out to the road along the front. A house without a painted drive gets a garage
// beside it with its own drive down to the road. The lawns and trees round them stay.
const DRIVE_HOUSES = { 0: ['house1', 'house2', 'house3', 'house4', 'house5', 'house8', 'house9'], 37: ['house4', 'house6', 'house7', 'house9', 'house3'], 34: ['house6', 'house7', 'house4', 'house6'] };
function driveHouses(m, rand) {
  m.garages ||= [];
  const W = m.w, used = new Uint8Array(W * m.h), cleared = [], paved = new Set();
  const at = (tx, ty) => (tx < 0 || ty < 0 || tx >= W || ty >= m.h ? -1 : ty * W + tx);
  const lawn = (tx, ty, d) => { const i = at(tx, ty); return i >= 0 && !used[i] && m.dist[i] === d && !!m.land[i] && m.tiles[i] === T.GRASS && m.bld[i] < 0 && !m.reserve[i] && !m.deck[i] && (d !== 34 || !inBluffsGarden(tx, ty)); };
  // a lot of lawn with a tile of lawn round it - though it may come right up to a pavement, and its back (the side away
  // from the road it fronts, [dx, dy]) to a wall or open ground behind
  const rectLawn = (x, y, w, h, d, back) => {
    for (let ty = y - 1; ty <= y + h; ty++) for (let tx = x - 1; tx <= x + w; tx++) {
      if (lawn(tx, ty, d)) continue;
      const rim = (back[1] < 0 && ty === y - 1) || (back[0] < 0 && tx === x - 1) || (back[0] > 0 && tx === x + w);
      const edge = ty === y - 1 || ty === y + h || tx === x - 1 || tx === x + w;
      const i = at(tx, ty), t = m.tileAt(tx, ty);
      if (edge && i >= 0 && !used[i] && m.bld[i] < 0 && (t === T.SIDEWALK || (rim && (t === T.WALL || t === T.GRASS || t === T.PLAZA || t === T.DIRT)))) continue;
      return false;
    }
    return true;
  };
  // the walk from (tx, ty) stepping (dx, dy) to the road: its tiles, or null (water, a building, nothing within max)
  const walk = (tx, ty, dx, dy, max) => {
    const out = [];
    for (let k = 0; k < max; k++, tx += dx, ty += dy) {
      const i = at(tx, ty), t = m.tileAt(tx, ty);
      if (t === T.ROAD || t === T.BRIDGE) return out;
      if (i < 0 || used[i] || m.bld[i] >= 0 || (t !== T.GRASS && t !== T.SIDEWALK && t !== T.LOT && t !== T.PLAZA)) return null;
      out.push(i);
    }
    return null;
  };
  const take = (x, y, w, h) => { for (let ty = y - 1; ty <= y + h; ty++) for (let tx = x - 1; tx <= x + w; tx++) { const i = at(tx, ty); if (i >= 0) used[i] = 1; } cleared.push([x, y, w, h]); };
  const pave = (tiles) => { for (const i of tiles) { const tx = i % W, ty = (i - tx) / W; if (m.tiles[i] !== T.SIDEWALK) m.set(tx, ty, T.LOT); paved.add(i); used[i] = 1; } };
  // the house for a spot (by the spot, so the choice doesn't hang on the order things were tried in): a kind for the
  // district, sized like the city's lots (LOT), a little shallower - a curving block has less depth
  const memo = new Map(), kinds = {};
  for (const d in DRIVE_HOUSES) kinds[d] = [DRIVE_HOUSES[d], DRIVE_HOUSES[d].filter((k) => PREFABS[k].cars)];
  const houseAt = (d, tx, ty, painted, th) => {
    const ks = kinds[d][painted ? 1 : 0], key = ks[Math.floor(hash2(LX(tx), LY(ty), 71) * ks.length)], L = LOT[key];
    const tw = L[0] - 1 + Math.floor(hash2(LX(tx), LY(ty), 73) * 3), mk = key + ':' + tw + ':' + th;   // (the narrower end of the city's lots)
    let pf = memo.get(mk);
    if (!pf) memo.set(mk, (pf = scaledPrefab(PREFABS[key], tw, th, key)));
    return { key, dims: { tw, th }, pf };
  };
  const doorCol = (pf, x0) => x0 + Math.min(pf.tw - 1, Math.floor(pf.doors[0] * pf.tw));
  // A lot whose bottom-left corner is (tx, ty): fronting a road just below it (its walk straight down, at most a few
  // tiles - where the road runs east-west) or beside it (its walk out along the front to a road on its left or right -
  // where it runs north-south). Returns the plan, or null.
  const plan = (d, tx, ty) => {
    for (const side of [0, -1, 1]) {
      const H0 = houseAt(d, tx, ty, side !== 0, 12), gar = side === 0 && !H0.pf.cars ? 3 : 0, w = H0.pf.tw + gar, x0 = tx;
      if (!lawn(x0 + w - 1, ty, d)) continue;
      let walks, len;   // (the way out to the road doesn't hang on the lot's depth)
      if (side === 0) {
        const door = walk(doorCol(H0.pf, x0), ty + 1, 0, 1, 8), drive = door && gar ? walk(x0 + H0.pf.tw + 1, ty + 1, 0, 1, 8) : [];
        if (!door || !drive) continue;
        walks = [door, drive]; len = door.length;
      } else {
        const path = walk(doorCol(H0.pf, x0), ty + 1, side, 0, Math.ceil(w / 2) + 8);
        if (!path) continue;
        walks = [path]; len = path.length + 4;
      }
      for (const th of [12, 11, 10, 9, 8]) {   // (as deep a lot as the block has room for)
        const H = th === 12 ? H0 : houseAt(d, tx, ty, side !== 0, th), y0 = ty - th + 1;
        if (!lawn(x0, y0, d) || !rectLawn(x0, y0, w, side === 0 ? th : th + 1, d, side === 0 ? [0, -1] : [-side, 0])) continue;
        return { H, x0, y0, walks, gar, len };
      }
    }
    return null;
  };
  // every district on drives: every spot a house could go, the ones nearest their road first
  const box = {};
  for (let i = 0; i < W * m.h; i++) { const d = m.dist[i]; if (!DRIVE_HOUSES[d]) continue; const tx = i % W, ty = (i - tx) / W, b = box[d] || (box[d] = [tx, ty, tx, ty]); if (tx < b[0]) b[0] = tx; if (ty < b[1]) b[1] = ty; if (tx > b[2]) b[2] = tx; if (ty > b[3]) b[3] = ty; }
  for (const d of Object.keys(box).map(Number).sort((a, b) => a - b)) {
    const [bx0, by0, bx1, by1] = box[d], cands = [];
    for (let ty = by0; ty <= by1; ty++) for (let tx = bx0; tx <= bx1; tx++) {
      if (!lawn(tx, ty, d)) continue;
      const p = plan(d, tx, ty);
      if (p) cands.push(p);
    }
    cands.sort((a, b) => a.len - b.len || a.y0 - b.y0 || a.x0 - b.x0);
    for (const c of cands) {
      const p = plan(d, c.x0, c.y0 + c.H.pf.th - 1);   // (still room? what went before may have taken it)
      if (!p || p.H.key !== c.H.key || p.y0 !== c.y0) continue;
      const { H, x0, y0, walks, gar } = p, pf = H.pf, before = m.homes.length;
      placePrefab(m, { d, y: y0, h: pf.th, face: 'S' }, H.key, x0, null, rand, H.dims);
      take(x0, y0, pf.tw, pf.th);
      const home = m.homes[before];
      if (home && gar) { addGarage(m, home, x0 + pf.tw, y0 + pf.th - 3, true); take(x0 + pf.tw, y0 + pf.th - 3, 3, 3); }
      for (const wk of walks) pave(wk);
    }
  }
  clearPropsIn(m, cleared, paved);
}
// Props standing where the drive houses went (the lawns' trees and shrubs): taken away, the indices into the props
// kept straight for everything that refers to them (clearArea's way).
function clearPropsIn(m, rects, tiles = new Set()) {
  if (!rects.length && !tiles.size) return;
  const inside = (tx, ty) => tiles.has(ty * m.w + tx) || rects.some(([x, y, w, h]) => tx >= x - 1 && tx <= x + w && ty >= y - 1 && ty <= y + h);
  const keep = [], remap = new Map();
  m.props.forEach((p, i) => { if (inside(Math.floor(p.x / TILE), Math.floor(p.y / TILE))) return; remap.set(i, keep.length); keep.push(p); });
  if (keep.length === m.props.length) return;
  const gone = new Set(m.props.filter((p, i) => !remap.has(i)));
  m.props = keep;
  m.lamps = m.lamps.filter((l) => !gone.has(l));
  m.propSolid = new Map();
  for (const [k, arr] of m.solidProps) {
    const kept = arr.filter((e) => (e.pi < 0 ? !inside(Math.floor(e.x / TILE), Math.floor(e.y / TILE)) : remap.has(e.pi)));
    for (const e of kept) if (e.pi >= 0) { e.pi = remap.get(e.pi); m.propSolid.set(e.pi, e); }
    if (kept.length) m.solidProps.set(k, kept); else m.solidProps.delete(k);
  }
}

// A mansion: big hip-roofed house on a walled lawn with a fountain, pool, hedges and a
// three-car garage at the end of a long driveway.
function mansion(m, rand, x, y) {
  const [W, H] = MANSION_SIZE;
  const d = nearestDist(m, x + 8, y + 8);
  m.fill(x, y, W, H, T.GRASS);
  const bx = x + 7, by = y + 9, bw = 12, bh = 8; // the house
  for (let yy = by; yy < by + bh; yy++) for (let xx = bx; xx < bx + bw; xx++) m.set(xx, yy, T.BUILDING);
  const bid = m.buildings.length;
  const b = { id: bid, prefab: -1, roof: -1, tx: bx, ty: by, tw: bw, th: bh, kind: 'mansion', name: 'Mansion', business: null, signs: [] };
  m.buildings.push(b);
  for (let yy = by; yy < by + bh; yy++) for (let xx = bx; xx < bx + bw; xx++) m.bld[yy * m.w + xx] = bid;
  m.mansions.push({ tx: bx, ty: by, tw: bw, th: bh, lot: { tx: x, ty: y, tw: W, th: H } });
  // front terrace + walk to the gate (door faces north, toward the street)
  m.fill(bx + 4, y + 1, 4, by - y - 1, T.PLAZA);
  const id = m.homes.length;
  const T_ = ESTATE_TYPES.mansion;
  // the door: on the south side, the one you see (art v2 draws the house's front and its portico on its south wall) -
  // every place you go into opens south (the owner, 12-02); the terrace door to the north, toward the street and the
  // drive, is the second way in (server/systems/homes.js backDoorNear; the owner, 10-16: a door on each side)
  const door = { x: (bx + 6) * TILE, y: (by + bh + 1.2) * TILE };
  const home = { id, kind: 'mansion', name: `${T_.name}`, price: T_.price, slots: T_.slots, x: door.x, y: door.y, garage: null, b: bid };
  home.back = { x: (bx + 6) * TILE, y: (by - 1.5) * TILE };
  m.fill(bx + 4, by + bh, 4, 2, T.PLAZA);
  m.homes.push(home);
  m.pois.push({ id: m.pois.length, kind: 'home', home: id, label: home.name, x: door.x, y: door.y, r: 44, b: bid });
  b.home = id;
  driveway(m, bx + 5, 2, y - 1, -1);
  // three-car garage to the side, its own driveway out to the road
  addGarage(m, home, x + W - 6, y + 2, false, 5);
  // grounds: fountain, pool deck, hedges around the lot, trees, lamps
  addProp(m, 'fountain', (bx + 6) * TILE, (y + 5) * TILE, 36);
  m.fill(x + 2, by + 1, 4, 6, T.PLAZA);
  m.mansions[m.mansions.length - 1].pool = { tx: x + 2.5, ty: by + 1.5, tw: 3, th: 5 };
  for (let k = 0; k < W; k += 3) { addProp(m, 'shrub_a', (x + k + 0.5) * TILE, (y + H - 0.6) * TILE, 0); }
  for (let k = 3; k < H - 2; k += 3) { addProp(m, 'shrub_b', (x + 0.6) * TILE, (y + k) * TILE, 0); addProp(m, 'shrub_b', (x + W - 0.6) * TILE, (y + k) * TILE, 0); }
  for (const [tx, ty] of [[x + 3, y + 3], [x + 20, y + 20], [x + 3, y + 21], [x + 22, y + 13], [x + 14, y + 20], [x + 9, y + 21]]) addProp(m, rand() < 0.5 ? 'tree_a' : 'tree_b', tx * TILE, ty * TILE, 12);
  for (const fy of [y + 2, y + 5]) { addProp(m, 'lamp', (bx + 3.6) * TILE, fy * TILE); addProp(m, 'lamp', (bx + 8.4) * TILE, fy * TILE); }
  addProp(m, 'flowers_big', (bx + 2) * TILE, (by - 1.5) * TILE, 0);
  addProp(m, 'flowers_big', (bx + 10) * TILE, (by - 1.5) * TILE, 0);
  void d;
}

// no shop in a building drawn as a bank, hospital, station, church or school (12-01; test/world3shopfronts.test.js)
export const LOOKS_AS = new Set(['bank', 'bank2', 'hospital', 'police', 'police2', 'police3', 'fire', 'church', 'school']);
const plainHost = (b) => !!b && !LOOKS_AS.has(b.kind);

// Paint shops ("Spray & Go"): a storefront gets a 3x3-tile drive-in bay carved into its front.
// Drive in, and if nobody is watching the shutter comes down and the car gets a new colour.
function buildPaintShops(m) {
  m.bays = [];
  const distOf = (p) => m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)];
  const road = (tx, ty) => { const t = m.tileAt(tx, ty); return t === T.ROAD || t === T.LOT || t === T.SIDEWALK || t === T.PLAZA; };
  const cands = m.pois.filter((p) => {
    if (p.kind !== 'delivery' || p.b === undefined || p.fixed) return false;
    if (m.zoneAt(p.x, p.y) === Z.GULL) return false;   // (a respray shop on an island you can't drive to)
    const b = m.buildings[p.b];
    return plainHost(b) && b.tw >= 5 && b.th >= 5;
  });
  cands.sort((a, b) => hash2(LQX(a.x) | 0, LQY(a.y) | 0, 31) - hash2(LQX(b.x) | 0, LQY(b.y) | 0, 31));
  const picked = [];
  const isl = (p) => m.zoneAt(p.x, p.y);
  // one per part of the world first, then anywhere
  for (const pass of [0, 1]) for (const c of cands) {
    if (picked.length >= 7) break;
    if (picked.includes(c) || picked.some((q) => distOf(q) === distOf(c) || Math.hypot(q.x - c.x, q.y - c.y) < 4000)) continue;
    if (pass === 0 && picked.some((q) => isl(q) === isl(c))) continue;
    const b = m.buildings[c.b];
    const south = c.y > (b.ty + b.th / 2) * TILE; // door on the south edge
    const dtx = Math.floor(c.x / TILE);
    const tx0 = Math.max(b.tx, Math.min(b.tx + b.tw - 3, dtx - 1));
    const ty0 = south ? b.ty + b.th - 3 : b.ty;
    // the tiles in front of the bay must be drivable
    const fy = south ? b.ty + b.th : b.ty - 1;
    if (![0, 1, 2].every((k) => road(tx0 + k, fy))) continue;
    picked.push(c);
    for (let y = ty0; y < ty0 + 3; y++) for (let x = tx0; x < tx0 + 3; x++) m.set(x, y, T.LOT);
    const old = c.label;
    c.kind = 'paint'; c.label = `Spray & Go - ${DISTRICTS[distOf(c)].name}`;
    c.x = (tx0 + 1.5) * TILE; c.y = south ? (ty0 + 3.6) * TILE : (ty0 - 0.6) * TILE;
    if (b) for (const s of b.signs) if (s.text === old) s.text = 'Spray & Go';
    m.bays.push({ poi: c.id, tx: tx0, ty: ty0, tw: 3, th: 3, south });
  }
}

// Police motor pools: a fenced lot beside each police station, carved out of a neighbouring
// plain building. Cruisers and police motorcycles wait inside; the sliding gate on the street
// side opens only for officers. Officers who sign up walk out of the armory into the lot.
export const POOL_MODELS = ['police', 'police', 'police', 'policebike', 'policebike'];
// The railway's ground (reserveRail: the track bed and a train's width either side of it, the platforms): a motor pool
// - its lot and the apron out to its road - never takes any of it. (One was carved out of the yard beside a station
// with the line beside it, and the trains ran through its lot: task #419.)
const onRailway = (m, tx, ty) => tx >= 0 && ty >= 0 && tx < m.w && ty < m.h && (m.reserve[ty * m.w + tx] & 2) !== 0;
function railwayIn(m, x0, y0, w, h) {
  for (let ty = y0; ty < y0 + h; ty++) for (let tx = x0; tx < x0 + w; tx++) if (onRailway(m, tx, ty)) return true;
  return false;
}
// The apron a motor pool's gate opens onto (buildMotorPools: out from the gate row gy, across the lot's width inside
// its corner posts, to the road at its middle or 9 tiles) is clear of the railway.
function apronClear(m, x0, w, gy, south, isRoad) {
  for (let k = 1; k <= 9; k++) {
    const yy = south ? gy + k : gy - k;
    if (isRoad(x0 + Math.floor(w / 2), yy)) return true;
    if (railwayIn(m, x0 + 1, yy, w - 2, 1)) return false;
  }
  return true;
}
// The nearest plain building at most maxGap tiles from the station sb that a motor pool fits in, with a road on its
// north or south side for the gate: { b, south } or null.
function poolBuilding(m, sb, maxGap, isRoad) {
  const used = new Set(m.pois.map((q) => q.b).filter((b) => b !== undefined));
  let best = null, bd = Infinity;
  for (const b of m.buildings) {
    if (b.gone || b.prefab !== -1 || b.kind !== 'roof' || used.has(b.id) || b.tw < 8 || b.tw > 20 || b.th < 7 || (b.th < 12 && b.tw < 14)) continue; // (room for the cars)
    const gapX = Math.max(0, b.tx - (sb.tx + sb.tw), sb.tx - (b.tx + b.tw));
    const gapY = Math.max(0, b.ty - (sb.ty + sb.th), sb.ty - (b.ty + b.th));
    if (gapX > maxGap || gapY > maxGap || railwayIn(m, b.tx, b.ty, b.tw, b.th)) continue;
    // the gate goes on the short side that faces a road
    const south = [1, 2, 3, 4, 5, 6].some((k) => isRoad(b.tx + Math.floor(b.tw / 2), b.ty + b.th - 1 + k)) && apronClear(m, b.tx, b.tw, b.ty + b.th - 1, true, isRoad); // (across a wide pavement)
    const north = [1, 2, 3, 4, 5, 6].some((k) => isRoad(b.tx + Math.floor(b.tw / 2), b.ty - k)) && apronClear(m, b.tx, b.tw, b.ty, false, isRoad);
    if (!south && !north) continue;
    const d = Math.hypot(b.tx + b.tw / 2 - (sb.tx + sb.tw / 2), b.ty + b.th / 2 - (sb.ty + sb.th / 2));
    if (d < bd) { bd = d; best = { b, south }; }
  }
  return best;
}
function buildMotorPools(m) {
  m.motorPools = [];
  const isRoad = (tx, ty) => { const t = m.tileAt(tx, ty); return t === T.ROAD || t === T.BRIDGE; };
  for (const st of m.pois.filter((q) => q.kind === 'police')) {
    const sb = m.buildings[st.b];
    if (!sb) continue;
    // a plain building next door; else the yard beside the station; else (no room beside it - the railway along its
    // back) a plain building across the street
    const best = poolBuilding(m, sb, 3, isRoad) || carvePoolLot(m, sb) || poolBuilding(m, sb, 16, isRoad);
    if (!best) continue;
    const { b, south } = best;
    if (b.roof >= 0 && m.roofs[b.roof]) m.roofs[b.roof].gone = true;
    b.kind = 'motorpool'; b.name = 'Motor Pool'; b.roof = -1;
    const x0 = b.tx, y0 = b.ty, w = b.tw, h = b.th;
    for (let ty = y0; ty < y0 + h; ty++) for (let tx = x0; tx < x0 + w; tx++) {
      m.bld[ty * m.w + tx] = -1;
      const edge = tx === x0 || tx === x0 + w - 1 || ty === (south ? y0 : y0 + h - 1);
      m.set(tx, ty, edge ? T.WALL : T.LOT);
    }
    // the gate: the whole street-side end between the corner posts
    const gy = south ? y0 + h - 1 : y0;
    for (let tx = x0 + 1; tx < x0 + w - 1; tx++) m.set(tx, gy, T.LOT);
    // apron out to the road so cars can get in and out
    for (let k = 1; k <= 9; k++) {
      const yy = south ? gy + k : gy - k;
      if (isRoad(x0 + Math.floor(w / 2), yy)) break;
      for (let tx = x0 + 1; tx < x0 + w - 1; tx++) { const t = m.tileAt(tx, yy); if (t !== T.ROAD && t !== T.BRIDGE && t !== T.WATER && t !== T.DEEP) m.set(tx, yy, T.LOT); }
    }
    const gate = { x: (x0 + w / 2) * TILE, y: (gy + 0.5) * TILE, w: (w - 2) * TILE, south, props: [], rule: 'police', rect: { tx: x0, ty: y0, tw: w, th: h } };
    m.gates.push(gate);
    for (let px = (x0 + 1) * TILE + 8; px <= (x0 + w - 1) * TILE - 8; px += 14) {
      const e = m.addSolidProp(px, gate.y, 10);
      e.gate = m.motorPools.length;
      gate.props.push(e);
    }
    // vehicles: cruisers down the far wall, nose to the gate; bikes in the second column
    const dir = south ? 1 : -1, heading = south ? Math.PI / 2 : -Math.PI / 2;
    const far = south ? y0 + 1 : y0 + h - 2; // first interior row away from the gate
    const spots = [];
    const colA = (x0 + 1) * TILE + 30, colB = (x0 + 1) * TILE + 30 + 64;
    let ya = (far + 0.5) * TILE + dir * 46, yb = ya;
    if (h < 11 && w >= 14) {
      // a wide, shallow lot: everything parked side by side along the far wall, nose to the gate
      let x = (x0 + 1) * TILE + 30;
      for (const model of POOL_MODELS) { spots.push({ x, y: (far + 0.5) * TILE + dir * 34, a: heading, model }); x += model === 'police' ? 76 : 56; }
    } else for (const model of POOL_MODELS) {
      if (model === 'police') { spots.push({ x: colA, y: ya, a: heading, model }); ya += dir * 104; }
      else { spots.push({ x: colB, y: yb, a: heading, model }); yb += dir * 64; }
    }
    // where a new officer walks out of the armory: the station-side corner, away from the cars
    const exit = { x: (x0 + w - 2) * TILE, y: (far + 0.5) * TILE + dir * 20 };
    m.motorPools.push({ station: st.id, b: b.id, tx: x0, ty: y0, tw: w, th: h, south, gate, gateIdx: m.gates.length - 1, spots, exit });
    st.pool = m.motorPools.length - 1;
  }
}
// A lot for the motor pool right beside a station that has no plain building next to it.
function carvePoolLot(m, sb) {
  // anything standing there may go, unless it's a business or someone's home
  const busy = new Set(m.pois.map((q) => q.b).filter((b) => b !== undefined));
  const keep = (bi) => bi >= 0 && (busy.has(bi) || m.buildings[bi].home !== undefined || bi === sb.id);
  const spots = [];
  // (deep enough for the cruisers parked nose to tail, or wide enough to park them side by side)
  for (const [w, h] of [[14, 12], [12, 12], [8, 12], [16, 10], [14, 10]]) for (const side of [1, -1]) for (const gap of [1, 2, 3, 0]) {
    const x0 = side > 0 ? sb.tx + sb.tw + gap : sb.tx - w - gap;
    for (const y0 of [sb.ty + sb.th - h, sb.ty, sb.ty + sb.th - h + 2, sb.ty - 2, sb.ty + sb.th - h - 2]) spots.push([x0, y0, w, h]);
  }
  // or the yard right behind the station (a wide, shallow lot; never in front of its doors)
  for (const h of [8, 7]) for (const w of [16, 14]) for (const dx of [0, 1, 2]) spots.push([sb.tx + dx, sb.ty - h, w, h]);
  // or across the street, in the next block up or down (a wide, shallow yard)
  for (const dy of [8, 9, 10, 11, 12, 13, 14]) for (const [w, h] of [[16, 8], [14, 8]]) for (const dx of [0, 2, -2, 4]) {
    spots.push([sb.tx + dx, sb.ty + sb.th + dy - 4, w, h]);
    spots.push([sb.tx + dx, sb.ty - dy - h + 4, w, h]);
  }
  const isRoad = (tx, ty) => { const t = m.tileAt(tx, ty); return t === T.ROAD || t === T.BRIDGE; };   // (the apron's road: buildMotorPools)
  for (const [x0, y0, w, h] of spots) {
    {
      let ok = !railwayIn(m, x0, y0, w, h);
      for (let ty = y0; ty < y0 + h && ok; ty++) for (let tx = x0; tx < x0 + w; tx++) { const t = m.tileAt(tx, ty); if (t === T.ROAD || t === T.BRIDGE || t === T.WATER || t === T.DEEP || keep(m.bld[ty * m.w + tx])) ok = false; }
      if (!ok) continue;
      const south = [1, 2, 3, 4, 5, 6, 7, 8, 9].some((k) => { const t = m.tileAt(x0 + 4, y0 + h - 1 + k); return t === T.ROAD; }) && apronClear(m, x0, w, y0 + h - 1, true, isRoad); // (across a forecourt and a wide pavement)
      const north = [1, 2, 3, 4, 5, 6, 7, 8, 9].some((k) => { const t = m.tileAt(x0 + 4, y0 - k); return t === T.ROAD; }) && apronClear(m, x0, w, y0, false, isRoad);
      if (!south && !north) continue;
      clearArea(m, x0, y0, w, h);
      const bid = m.buildings.length;
      const b = { id: bid, prefab: -1, roof: -1, tx: x0, ty: y0, tw: w, th: h, kind: 'roof', name: 'Lot', business: null, signs: [] };
      m.buildings.push(b);
      return { b, south };
    }
  }
  return null;
}

// Ground a designed place repaves once every business, cash machine and camera has found its spot, so none of
// those choices move because of it (naturesites.js route9: the fuel forecourt and the airstrip). Pairs in m._late:
// tile index, new tile.
function lateTiles(m) {
  const L = m._late;
  if (!L) return;
  for (let k = 0; k < L.length; k += 2) m.tiles[L[k]] = L[k + 1];
  delete m._late;
}

// Corner stores: the convenience-store storefronts become real shops you can walk into (and
// rob). A few of them, out on the main roads, are Gas 'n Go stations with pumps out front.
function buildCornerStores(m) {
  const conv = m.pois.filter((p) => p.kind === 'delivery' && m.buildings[p.b] && (m.buildings[p.b].kind === 'conv' || m.buildings[p.b].kind === 'liquor' || m.buildings[p.b].kind === 'quickstop'));
  const distOf = (p) => m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)];
  m.pumps = (m.sitePumps || []).slice();   // (the designed places' own forecourts first: naturesites.js route9)
  const gas = [];
  for (const p of [...conv].sort((a, b) => hash2(LQX(a.x) | 0, LQY(a.y) | 0, 41) - hash2(LQX(b.x) | 0, LQY(b.y) | 0, 41))) {
    if (m.buildings[p.b].kind === 'liquor' || gas.length >= 5 || gas.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 3500)) continue;
    // needs open paving in front for the pumps
    const ok = [-48, 48].every((dx) => [40, 64].every((dy) => { const t = m.tileAtPx(p.x + dx, p.y + (p.y > m.buildings[p.b].ty * TILE ? dy : -dy)); return t === T.SIDEWALK || t === T.PLAZA || t === T.LOT || t === T.GRASS; }));
    if (ok) gas.push(p);
  }
  for (const p of conv) {
    const d = DISTRICTS[distOf(p)];
    if (gas.includes(p)) {
      p.kind = 'gasstation'; p.label = `Gas 'n Go - ${d.name}`;
      const south = p.y > m.buildings[p.b].ty * TILE;
      for (const dx of [-48, 48]) {
        const x = p.x + dx, y = p.y + (south ? 52 : -52);
        m.pumps.push({ x, y });
        m.addSolidProp(x, y, 9);
      }
    } else p.kind = 'convenience';
    for (const s of m.buildings[p.b].signs) if (s.text === p.label || gas.includes(p)) s.text = gas.includes(p) ? "Gas 'n Go" : s.text;
  }
  if (WD) forecourts(m);   // (every pump a prop once the world's done: world3-world.js pumpProps3)
}

// World v3's filling stations by the street (the prefabs 'gas' and 'fuel': a shop on a paved lot - the old painted lot
// had its pumps and canopy in the picture; art v2 draws the lot bare: the owner, 11-12, "GAS-N-GO is just an empty paved
// lot"): pump islands on the forecourt, the open part of the lot in front of (or beside) the shop - two rows of two or
// three, four tiles apart, clear of the shop's front and the parking; the art puts a canopy over them (statics.js
// addSetPieces). Positions from the lot alone: no draw.
export const FORECOURT_KEYS = new Set(['gas', 'fuel']);
function forecourts(m) {
  const pave = (tx, ty) => { if (!m.inside(tx, ty)) return false; const t = m.tiles[m.idx(tx, ty)]; return t === T.LOT || t === T.PLAZA || t === T.SIDEWALK; };
  m.prefabs.forEach((pf, pi) => {
    if (!FORECOURT_KEYS.has(pf.key)) return;
    const b = m.buildings.find((q) => q && q.prefab === pi);
    if (!b || m.pumps.some((q) => q.x >= pf.tx * TILE && q.x < (pf.tx + pf.tw) * TILE && q.y >= pf.ty * TILE && q.y < (pf.ty + pf.th) * TILE)) return;
    // the open part of the lot: beside the shop when it runs the lot's depth, else in front of it (the bigger side)
    let x0 = pf.tx, x1 = pf.tx + pf.tw, y0 = pf.ty, y1 = pf.ty + pf.th;
    if (b.th >= pf.th - 2) { if (b.tx - pf.tx >= pf.tx + pf.tw - (b.tx + b.tw)) x1 = b.tx - 1; else x0 = b.tx + b.tw + 1; }
    else if (b.ty - pf.ty >= pf.ty + pf.th - (b.ty + b.th)) y1 = b.ty - 1; else y0 = b.ty + b.th + 2;   // (two tiles clear of the shop's front)
    x0 += 1; x1 -= 1; y0 += 1; y1 -= 1;
    const w = x1 - x0, h = y1 - y0;
    if (w < 4 || h < 3) return;
    // (a lot laid on the district's grass or dirt - out of town: paved for its forecourt)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (m.inside(x, y) && m.bld[m.idx(x, y)] < 0) { const t = m.tiles[m.idx(x, y)]; if (t === T.GRASS || t === T.DIRT) m.set(x, y, T.LOT); }
    const nx = w >= 12 ? 3 : w >= 8 ? 2 : 1, ny = h >= 6 ? 2 : 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const spots = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const tx = cx + (i - (nx - 1) / 2) * 4, ty = cy + (j - (ny - 1) / 2) * 3.2, x = Math.round(tx * TILE), y = Math.round(ty * TILE);
      if (!pave(Math.floor(tx), Math.floor(ty)) || !pave(Math.floor(tx), Math.floor(ty) + 1) || !pave(Math.floor(tx), Math.floor(ty) - 1)) continue;
      if (m.parking.some((s) => Math.abs(s.x - x) < 52 && Math.abs(s.y - y) < 60)) continue;
      if ((m.solidProps.get(m.idx(Math.floor(tx), Math.floor(ty))) || []).some((e) => Math.hypot(e.x - x, e.y - y) < e.r + 14)) continue;   // (a tree, a lamp already there)
      spots.push({ x, y });
    }
    if (spots.length < 2) return;
    for (const s of spots) { m.pumps.push(s); m.addSolidProp(s.x, s.y, 9); }
  });
}

// Walk-in buildings: shops, banks, hospitals, the courthouse and police stations get a real
// interior behind their front door - a room just inside it walled all round, a floor, partition
// walls between the units of a strip mall, and a counter with a clerk behind it. The roof art
// fades out over the room while you are inside (client). The place's interaction point moves in
// front of its counter.
export const WALK_IN = new Set(['club', 'convenience', 'gasstation', 'hospital', 'gunshop', 'sports', 'hardware', 'clothing', 'grocery', 'pawn', 'bank', 'courthouse', 'pharmacy', 'police', 'fence', 'fishmarket', 'coffee', 'tackle',
  'barber', 'roadhouse', 'charter']);   // (roadhouse: the Rusty Spur, countryside.js - task #366; charter: a charter office's desk, 11-16)
const HELPER_POIS = new Set(['reception', 'evidence', 'atm']);
// places served at the wall that may share a row with walk-ins (a butcher's or a lodge's counter at the front, a snack
// stand, the gang's contact, a hunt camp's desk): a closed storefront in the row, as a delivery front is - the walk-ins
// beside them get their rooms (11-22: the audit's wallOnly - Timber Bend's and Sandpiper Bay's strips, the Copper Room)
const WALL_POIS = new Set(['butcher', 'lodge', 'snack', 'gang', 'huntcamp']);
// How deep a walk-in's room is (rows, the counter and the stock room behind it included): about as deep as the shop is
// wide - roughly square to a modest rectangle - however deep the building is. A narrow shop thirty tiles deep (World v3's
// hand plans: Midtown's long block) was one long empty corridor to a counter at the far end (the owner's 2026-10-17
// report). The rest of a deep footprint stays solid building, its back rooms, roofed over even from inside
// (client/art2/game/statics.js cutRecipe, client/render/tiles.js interiorArt). The bank, the courthouse, the hospital and
// the police station (its cells along the back: shared/cells.js wants ten rows for three-deep cells), the clubs (a dance
// floor) and the food places (their tables in front of the counter: shared/foodrooms.js) a little deeper; a footprint only
// a little deeper than the room keeps the whole of it.
export const WALKIN_ROOM = { perWide: 1.2, min: 6, max: 10, slack: 2 };
const BIG_ROOM = { bank: [8, 12], courthouse: [8, 12], hospital: [8, 12], police: [10, 12], club: [6, 12], coffee: [8, 10], casino: [10, 14] };
// kinds: the units' POI kinds; wide: the widest unit (tiles); full: the rows the footprint has inside its walls
export function roomDepth(kinds, wide, full) {
  let lo = WALKIN_ROOM.min, hi = WALKIN_ROOM.max;
  for (const k of kinds) { const r = BIG_ROOM[k]; if (r) { lo = Math.max(lo, r[0]); hi = Math.max(hi, r[1]); } }
  const want = Math.max(lo, Math.min(hi, Math.round(wide * WALKIN_ROOM.perWide)));
  return full <= want + WALKIN_ROOM.slack ? full : want;
}
function buildInteriors(m) {
  m.walkIns = [];
  // the nightclubs become walk-ins (their doors open after dark)
  for (const p of m.pois) {
    const b = p.b !== undefined ? m.buildings[p.b] : null;
    if (b && p.kind === 'delivery' && CLUB_LOTS.has(b.kind)) p.kind = 'club';
  }
  const byB = new Map();
  for (const p of m.pois) if (p.b !== undefined) { if (!byB.has(p.b)) byB.set(p.b, []); byB.get(p.b).push(p); }
  const bays = new Set((m.bays || []).map((bay) => m.bld[bay.ty * m.w + bay.tx]));
  for (const [bid, list] of byB) {
    const b = m.buildings[bid];
    // (b.rooms: a hand-built village's business, no lot of its own - World v3's shared/world3-west.js Egret Point - walked
    // into all the same: the owner, 11-16, "these places don't have interiors, they just have you interact at the wall")
    if (!b || b.gone || (b.prefab < 0 && !b.rooms && !list.some((p) => p.casino)) || b.tw < 5 || b.th < 5 || bays.has(bid)) continue;
    // (p.walk: a hand plan's shop you can walk into - its counter by its trade, p.store; b.hand: a flat over the shop
    // has its own door beside it - shared/world3-hand.js)
    const main = list.filter((p) => isWalk(p) || p.kind === 'delivery' || WALL_POIS.has(p.kind));
    if (!main.some(isWalk) || list.some((p) => !isWalk(p) && !HELPER_POIS.has(p.kind) && p.kind !== 'delivery' && !WALL_POIS.has(p.kind) && !(b.hand && p.kind === 'home'))) continue;
    walkInRoom(m, b, list, main, walkInSouth(m, b, b.tx + 1, b.tx + b.tw - 2));
  }
}
const isWalk = (p) => WALK_IN.has(p.kind) || !!p.walk || !!p.casino;   // (a casino: its gaming floor - shared/casinorooms.js)
// A walk-in's room laid out in building b (buildInteriors; World v3's Southside shops on the plain blocks' lots, later:
// shared/world3-lots.js): its units along the front from `main` (its doors' POIs, west to east), the floor, the doorways,
// the counters, each unit's POI moved in front of its counter. south: the doorways in the south wall. -> false if no unit fits
function walkInRoom(m, b, list, main, south) {
  {
    const bid = b.id, x0 = b.tx + 1, x1 = b.tx + b.tw - 2; // inside the side walls (inclusive)
    main.sort((a, c) => a.x - c.x);
    // the units along the front, split halfway between their doors (a walk-in's spot, once laid out, is in front of its
    // counter: where the next one along splits from it); other storefronts in the row stay closed
    const spans = [], at = main.map((p) => p.x);
    main.forEach((p, i) => {
      const dc = Math.max(x0, Math.min(x1, Math.floor(p.x / TILE)));
      const ux0 = i === 0 ? x0 : Math.floor((Math.floor(at[i - 1] / TILE) + dc) / 2) + 1;
      const ux1 = i === main.length - 1 ? x1 : Math.floor((dc + Math.floor(at[i + 1] / TILE)) / 2) - 1;
      if (!isWalk(p) || ux1 - ux0 < 1) return;
      spans.push({ p, dc, ux0, ux1 });
      at[i] = (ux0 + ux1 + 1) / 2 * TILE;
    });
    if (!spans.length) return false;
    // the room: just inside the front wall, as deep as the widest unit wants (roomDepth); behind it, a wall and the back
    // rooms, solid
    const depth = roomDepth(spans.map((q) => (q.p.casino ? 'casino' : q.p.kind)), Math.max(...spans.map((q) => q.ux1 - q.ux0 + 1)), b.th - 2);
    const y0 = south ? b.ty + b.th - 1 - depth : b.ty + 1, y1 = y0 + depth - 1; // the room (inclusive)
    const back = south ? y0 : y1, dir = south ? 1 : -1;
    const counterRow = back + dir * Math.max(1, Math.min(3, Math.floor(depth * 0.3)));
    const units = [];
    for (const sp of spans) {
      const { p, ux0, ux1 } = sp;
      let dc = sp.dc;
      for (let ty = y0; ty <= y1; ty++) for (let tx = ux0; tx <= ux1; tx++) m.set(tx, ty, T.FLOOR);
      // the doorway: two tiles of the front wall
      const fy = south ? b.ty + b.th - 1 : b.ty;
      // (World v3: the doorway where it opens onto ground you can walk on - along the unit's front from its sign)
      const oy = south ? fy + 1 : fy - 1, open = (x) => !WD || walkable(m.tileAt(x, oy));
      if (!open(dc)) for (let k = 1; k <= ux1 - ux0; k++) { if (dc - k >= ux0 && open(dc - k)) { dc = dc - k; break; } if (dc + k <= ux1 && open(dc + k)) { dc = dc + k; break; } }
      const d2 = dc - 1 >= ux0 && open(dc - 1) ? dc - 1 : dc + 1 <= ux1 ? dc + 1 : dc - 1;
      const dx0 = Math.min(dc, d2);
      m.set(dc, fy, T.FLOOR); if (d2 <= ux1) m.set(d2, fy, T.FLOOR);
      // the counter, with a gap at the far end so staff could get round (not on tiny units)
      const cw = ux1 - ux0 + 1;
      // (a casino's: the cashier's cage at the east end, the rest of its row the gaming floor)
      const cs = p.casino && cw >= 6, ca = cs ? Math.max(ux0, ux1 - 4) : ux0;
      for (let tx = ca; tx <= ux1; tx++) if (cw < 4 || tx !== ux1) m.set(tx, counterRow, T.COUNTER);
      const cx = cs ? (ca + ux1) / 2 * TILE : (ux0 + ux1 + 1) / 2 * TILE;
      const staffY = (counterRow - dir + 0.5) * TILE, frontY = (counterRow + dir + 0.55) * TILE;
      p.outside = { x: p.x, y: (p.y < b.ty * TILE) === !south ? p.y : (south ? fy + 1.7 : fy - 0.7) * TILE };   // (the door turned to the other side: out of it there)
      p.x = cx; p.y = frontY; p.r = Math.max(p.r || 40, 40);
      units.push({ poi: p.id, kind: p.kind, x0: ux0, x1: ux1, counterRow, clerk: { x: cx, y: staffY, a: south ? Math.PI / 2 : -Math.PI / 2 }, door: { tx: dx0, ty: fy, w: 2 }, ...(p.walk ? { trade: p.store || 'mart' } : null), ...(cs ? { casino: p.tier || 1 } : null) });
      if (p.kind === 'club') {
        // a roller shutter over the club's doors: down all day, up from dusk till dawn
        const gate = { x: (dx0 + 1) * TILE, y: (fy + 0.5) * TILE, w: 2 * TILE, props: [], rule: 'night', club: true, rect: { tx: b.tx, ty: b.ty, tw: b.tw, th: b.th } };
        for (let gx = dx0 * TILE + 8; gx <= (dx0 + 2) * TILE - 8; gx += 14) gate.props.push(m.addSolidProp(gx, gate.y, 9));
        m.gates.push(gate);
        p.gate = m.gates.length - 1;
      }
      // a hospital's ER mat sits beside its desk
      for (const q of list) if (q.kind === 'reception') { q.x = cx - 48; q.y = frontY + dir * 10; }
    }
    b.walkIn = { south, units, x0, x1, y0, y1 };
    if (WD && b.door && (b.door.ty < b.ty) === south) { b.door = { tx: units[0].door.tx, ty: south ? b.ty + b.th : b.ty - 1 }; if (b.hand && !south) b.back = true; }
    m.walkIns.push(bid);
    return true;
  }
}

// Which wall a walk-in's doorway goes in: its front as its prefab is drawn (south, or north for a back row turned
// round). World v3 (the owner, notes 2: "some building entrances are still not put in correctly"): a hand plan's
// building faces where its own door is (b.door - a front on the north is drawn as its back), and a front whose doorway
// would open onto another building, or into a yard no street can be walked to from, gives way to the other side when
// that one can (walkReach) - the walk-in, its POI and b.door all on that side.
function walkInSouth(m, b, x0, x1) {
  const rot0 = b.prefab >= 0 ? m.prefabs[b.prefab].rot === 0 : true;   // (no prefab - Old Downtown's casinos: drawn facing south)
  if (!WD) return rot0;
  const want = b.door ? b.door.ty >= b.ty + b.th : rot0;
  if (walkReach(m, x0, x1, want ? b.ty + b.th : b.ty - 1) >= 0) return want;
  return walkReach(m, x0, x1, want ? b.ty - 1 : b.ty + b.th) >= 0 ? !want : want;
}
// How many steps on foot from the row ty outside a building's wall (columns x0..x1) to the nearest road, over what a
// pedestrian walks on (no building, wall, water or counter): -1 when no road is that near (WALK_REACH steps).
const WALK_REACH = 160, WALK_SEEN = 9000;
const walkable = (t) => !PED_BLOCK[t] && t !== T.WATER && t !== T.DEEP && t !== T.BUILDING && t !== T.FLOOR && t !== T.COUNTER;
function walkReach(m, x0, x1, ty) {
  const seen = new Map(), q = [];
  for (let tx = x0; tx <= x1; tx++) if (m.inside(tx, ty) && walkable(m.tiles[m.idx(tx, ty)])) { const i = m.idx(tx, ty); seen.set(i, 0); q.push(tx, ty); }
  for (let h = 0; h < q.length && seen.size < WALK_SEEN; h += 2) {
    const tx = q[h], ty0 = q[h + 1], i = m.idx(tx, ty0), d = seen.get(i);
    if (m.tiles[i] === T.ROAD) return d;
    if (d >= WALK_REACH) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = tx + dx, ny = ty0 + dy;
      if (!m.inside(nx, ny)) continue;
      const j = m.idx(nx, ny);
      if (seen.has(j) || !walkable(m.tiles[j])) continue;
      seen.set(j, d + 1); q.push(nx, ny);
    }
  }
  return -1;
}

// Dealership display lots: parking spaces on the open lot around each dealership where cars
// in stock wait with price tags. Walk up to one to buy it.
function buildDealerLots(m) {
  m.dealerLots = [];
  const L = 108, W = 62; // a parking space (a little bigger than a sedan)
  for (const d of m.pois.filter((q) => q.kind === 'dealer')) {
    const b = m.buildings[d.b];
    if (!b) continue;
    // the showroom's own forecourt is the display lot
    const own = m.prefabs[b.prefab];
    if (own) for (let ty = own.ty; ty < own.ty + own.th; ty++) for (let tx = own.tx; tx < own.tx + own.tw; tx++) {
      const t = m.tileAt(tx, ty);
      if ((t === T.GRASS || t === T.PLAZA || t === T.DIRT) && m.bld[ty * m.w + tx] < 0) m.set(tx, ty, T.LOT);
    }
    // no open lot round the showroom: the plain building next door is knocked down for one
    let lot = 0;
    for (let ty = b.ty - 8; ty < b.ty + b.th + 8; ty++) for (let tx = b.tx - 8; tx < b.tx + b.tw + 8; tx++) if (m.tileAt(tx, ty) === T.LOT) lot++;
    if (lot < 140) {
      const busy = new Set(m.pois.map((q) => q.b).filter((x) => x !== undefined));
      const nb = m.buildings.filter((o) => !o.gone && o.id !== b.id && !busy.has(o.id) && o.home === undefined && Math.max(0, o.tx - (b.tx + b.tw), b.tx - (o.tx + o.tw)) <= 2 && Math.max(0, o.ty - (b.ty + b.th), b.ty - (o.ty + o.th)) <= 2)
        .sort((p2, q2) => q2.tw * q2.th - p2.tw * p2.th)[0];
      if (nb) {
        nb.gone = true;
        if (nb.roof >= 0 && m.roofs[nb.roof]) m.roofs[nb.roof].gone = true;
        if (nb.prefab >= 0 && m.prefabs[nb.prefab]) m.prefabs[nb.prefab] = { ...m.prefabs[nb.prefab], gone: true, tw: 0, th: 0 };
        for (let ty = nb.ty; ty < nb.ty + nb.th; ty++) for (let tx = nb.tx; tx < nb.tx + nb.tw; tx++) { m.bld[ty * m.w + tx] = -1; m.set(tx, ty, T.LOT); }
      } else {
        // nothing to knock down: the lawns and paving round the showroom are paved over for the lot
        for (let ty = b.ty - 8; ty < b.ty + b.th + 8; ty++) for (let tx = b.tx - 8; tx < b.tx + b.tw + 8; tx++) {
          const t = m.tileAt(tx, ty);
          if ((t === T.GRASS || t === T.PLAZA || t === T.DIRT) && m.bld[ty * m.w + tx] < 0) m.set(tx, ty, T.LOT);
        }
      }
    }
    const slots = [];
    const free = (x, y, a) => {
      const hl = (a ? W : L) / 2, hw = (a ? L : W) / 2;
      for (let yy = y - hw; yy <= y + hw; yy += 8) for (let xx = x - hl; xx <= x + hl; xx += 8) if (m.tileAtPx(xx, yy) !== T.LOT) return false;
      return !slots.some((s) => Math.abs(s.x - x) < ((s.a ? W : L) + (a ? W : L)) / 2 + 4 && Math.abs(s.y - y) < ((s.a ? L : W) + (a ? L : W)) / 2 + 4);
    };
    const cands = [];
    for (let y = (b.ty - 8) * TILE; y <= (b.ty + b.th + 8) * TILE; y += 16) for (let x = (b.tx - 8) * TILE; x <= (b.tx + b.tw + 8) * TILE; x += 16) cands.push({ x, y, d: Math.hypot(x - d.x, y - d.y) });
    cands.sort((a, c) => a.d - c.d);
    for (const c of cands) {
      if (slots.length >= 6) break;
      if (free(c.x, c.y, 0)) slots.push({ x: c.x, y: c.y, a: 0 });
      else if (free(c.x, c.y, 1)) slots.push({ x: c.x, y: c.y, a: 1 });
    }
    m.dealerLots.push({ poi: d.id, slots: slots.map((s) => ({ x: s.x, y: s.y, a: s.a ? Math.PI / 2 : 0 })) });
    m.parking = m.parking.filter((s) => !slots.some((q) => Math.hypot(q.x - s.x, q.y - s.y) < 80)); // the lot is the dealer's now
  }
}

// A sand volleyball court with a net across the middle (net posts are solid).
function volleyCourt(m, name, x, y, w, h, margin = 1) {
  m.fill(x - margin, y - 1, w + 2 * margin, h + 2, T.SAND);
  const rect = { x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE };
  const netX = rect.x + rect.w / 2;
  m.addSolidProp(netX, rect.y - 6, 5); m.addSolidProp(netX, rect.y + rect.h + 6, 5);
  m.venues.push({ id: m.venues.length, kind: 'volley', name, rect, netX });
}

// ---- the railway -----------------------------------------------------------------------------
// One big loop round the whole map, all of it at grade: out of Westport through the Westport
// Center grid, over the long bay bridge to Granite Peaks, through Northshore and over the channel
// into Old Town, a long rural run down through the Dry Creek fields, back west through Southside
// and Pine Hills, up through the core (Civic Center, Downtown, Midtown) under the elevated Metro
// Ring, down through The Yards and over the river mouth to Cedar Isle, west across Lake District
// and Cedar Falls, and over the strait back to West Hills. Every road it meets is a level
// crossing with gates; the stations are open-air platforms beside the track. Trains follow
// `rail.pts` by arc length; stations and crossings are positions along it.
const RAIL_ROUTE = [ // [tx, ty, 'sub'] corners of the one big loop (rounded); between two 'sub' corners it's a subway tunnel
  [302, 620], [302, 240], [362, 165], [482, 143], [545, 141], [560, 212], [640, 212], [800, 212], [880, 216], [975, 216],
  [975, 432], [1094, 440], [1094, 765], [885, 765], [885, 647, 'sub'], [885, 487, 'sub'], [705, 487, 'sub'], [705, 612, 'sub'], [705, 917],
  [372, 917], [372, 850], [330, 790], [326, 700],
];
const RAIL_STATIONS = [ // [name, tx, ty] nearest point on the line becomes the stop
  ['West Hills', 302, 585], ['Westport Center', 302, 325], ['Granite Peaks', 640, 212], ['Northshore', 915, 215],
  ['Old Town', 975, 375], ['Dry Creek', 1094, 510], ['Southside', 995, 765], ['Civic Center', 885, 540],
  ['Downtown', 806, 487], ['Midtown', 705, 540], ['The Yards', 705, 680], ['Cedar Falls', 450, 917],
];
export const UNDERPASS_RAMP = 9 * TILE; // the line dips into a short tunnel this far either side of a highway it meets
export const RAIL_MAX_BRIDGE_TILES = 115; // the longest stretch of open water the line may cross (on a bridge)

function railLine(m) {
  const C = RAIL_ROUTE.map(([x, y, f]) => ({ x: PX(x) * TILE, y: PY(y) * TILE, sub: f === 'sub' }));
  const loop = rounded(C, 12 * TILE, true, 14);
  // a point is in the subway when the corners either side of its stretch of the route both are
  const subAt = (p) => {
    let best = false, bd = Infinity;
    for (let i = 0; i < C.length; i++) {
      const a = C[i], b = C[(i + 1) % C.length];
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
      const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
      if (d < bd) { bd = d; best = a.sub && b.sub; }
    }
    return best;
  };
  const pts = [];
  for (let k = 0; k < loop.length - 1; k++) {
    const a = loop[k], b = loop[k + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(len / 8));
    for (let j = 0; j < steps; j++) { const t = j / steps; const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; p.under = subAt(p); p.subway = p.under; pts.push(p); }
  }
  let s = 0;
  for (let i = 0; i < pts.length; i++) { if (i) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); pts[i].s = s; }
  // where the line passes under the elevated ring highway (slip ramps keep clear of it)
  m.railRingCross = [];
  if (m.ring) for (const p of pts) if (!p.under && m.ringD && m.ringD[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)] === 0) { const pr = project(m.ring, p); if (pr && !m.railRingCross.some((q) => Math.abs(q - pr.s) < 600)) m.railRingCross.push(pr.s); }
  return pts;
}

// Keep the at-grade track bed free of buildings (roads it crosses stay roads: level crossings),
// and a platform's worth of room either side of every station.
export const PLATFORM_HALF = Math.ceil(TRAIN_LEN / 2) + 4; // px either side of the station mark - as long as a train
const PLATFORM_IN = 40, PLATFORM_OUT = 104; // the platform runs from this far off the track centre to this far
// Where each station stands on the line: near its named spot, on the stretch between level
// crossings that best fits a whole platform - a train waiting at a station shouldn't sit across
// a street. Stations never share track. Worked out from the road tiles, so the reserve pass
// (before the lots go down) and the build pass agree.
const lineStations = new WeakMap();   // (a line of a list: World v3's loops, each with its own stations)
function stationIndex(m, pts, line = null) {
  if (line ? lineStations.has(line) : m.railStationIdx) return line ? lineStations.get(line) : m.railStationIdx;
  const n = pts.length;
  const roadPt = pts.map((p) => {
    if (p.underpass) return 1;
    if (p.under) return 0;
    for (const [dx, dy] of [[0, 0], [-24, 0], [24, 0], [0, -24], [0, 24]]) {
      const tx = Math.floor((p.x + dx) / TILE), ty = Math.floor((p.y + dy) / TILE), t = m.tileAt(tx, ty);
      if (t === T.ROAD || (t === T.BRIDGE && m.roadAxis[ty * m.w + tx])) return 1;
    }
    return 0;
  });
  // prefix sums of road points round the loop (doubled, so a window can wrap)
  const pre = new Int32Array(2 * n + 1);
  for (let k = 0; k < 2 * n; k++) pre[k + 1] = pre[k] + roadPt[k % n];
  const half = Math.ceil((PLATFORM_HALF + 4) / 8), WINDOW = 170;
  const used = [];
  const clash = (c) => used.some((u) => { const d = Math.abs(c - u); return Math.min(d, n - d) < 2 * half + 40; });
  const defs = line ? line.stations.map((st) => [st.name, st.x, st.y]) : RAIL_STATIONS.map(([name, tx, ty]) => [name, QX(tx * TILE), QY(ty * TILE)]);
  const out = defs.map(([name, sx, sy]) => {
    if (line && line.hub) return { name, i: v3().hubIndex(m, line, name, sx, sy) };   // (World v3: one station, every loop's platform at one spot - shared/world3-passes.js)
    let i0 = 0, bd = Infinity;
    pts.forEach((p, i) => { const d = Math.hypot(p.x - sx, p.y - sy); if (d < bd) { bd = d; i0 = i; } });
    let best = i0, bc = Infinity;
    for (let k = -WINDOW; k <= WINDOW; k++) {
      const c = (i0 + k + n) % n;
      if (clash(c)) continue;
      const a = (c - half + n) % n;
      const roads = pre[a + 2 * half + 1] - pre[a];
      const cost = roads * 1000 + Math.abs(k);
      if (cost < bc) { bc = cost; best = c; }
    }
    used.push(best);
    return { name, i: best };
  });
  if (line) lineStations.set(line, out); else m.railStationIdx = out;
  return out;
}
const underpassed = new WeakSet();   // (the loops whose underpasses are marked: buildRailway, and World v3's hubIndex in shared/world3-passes.js)
// Where the line meets a highway at ground level it dips under it in a short tunnel (no level
// crossing on a highway) - unless that would put the tunnel under water or a station.
function markUnderpasses(m, pts) {
  // (the tiles near a highway: a mark per tile of the map, a set for any key outside it - the same answers as one set)
  const N = m.w * m.h, marks = new Uint8Array(N), outside = new Set();
  const hwy = { add: (k) => { if (k >= 0 && k < N) marks[k] = 1; else outside.add(k); }, has: (k) => (k >= 0 && k < N ? marks[k] === 1 : outside.has(k)) };
  for (const e of m.edges || []) {
    if ((e.kind !== 'hwy' && e.kind !== 'ramp') || e.lvl) continue;
    const r = (e.w || 128) / 2 + 20;
    for (let k = 0; k < e.pts.length - 1; k++) {
      const a = e.pts[k], b = e.pts[k + 1], len = Math.hypot(b.x - a.x, b.y - a.y);
      for (let d = 0; d <= len; d += 16) {
        const x = a.x + (b.x - a.x) * d / len, y = a.y + (b.y - a.y) * d / len;
        for (let oy = -r; oy <= r; oy += 16) for (let ox = -r; ox <= r; ox += 16) if (ox * ox + oy * oy <= r * r) hwy.add(Math.floor((y + oy) / TILE) * m.w + Math.floor((x + ox) / TILE));
      }
    }
  }
  const n = pts.length, step = Math.ceil(UNDERPASS_RAMP / 8);
  const onHwy = pts.map((p) => !p.under && hwy.has(Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)));
  const wet = (p) => { const t = m.tileAtPx(p.x, p.y); return t === T.WATER || t === T.DEEP || t === T.BRIDGE; };
  for (let i = 0; i < n; i++) {
    if (!onHwy[i] || onHwy[(i - 1 + n) % n]) continue;
    let j = i; while (onHwy[(j + 1) % n] && j - i < n) j++;
    const range = []; for (let k = i - step; k <= j + step; k++) range.push(pts[(k + n) % n]);
    if (range.some(wet)) continue;
    for (const p of range) { p.under = true; p.underpass = true; }
  }
}
function reserveRail(m, pts, line = null) {
  if (!pts.length) return;   // (no railway: OPTS.noRail)
  if (!line || !underpassed.has(line)) { markUnderpasses(m, pts); if (line) underpassed.add(line); }
  for (const p of pts) {
    if (p.under) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const tx = Math.floor(p.x / TILE) + dx, ty = Math.floor(p.y / TILE) + dy;
      if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) continue;
      if (Math.hypot((tx + 0.5) * TILE - p.x, (ty + 0.5) * TILE - p.y) > 62) continue;
      const i = ty * m.w + tx;
      m.reserve[i] |= 2;
      const t = m.tiles[i];
      if (t === T.GRASS || t === T.SIDEWALK || t === T.PLAZA || t === T.LOT || t === T.SAND) m.tiles[i] = T.DIRT;
    }
  }
  const n = pts.length;
  for (const { i } of stationIndex(m, pts, line)) {
    if (pts[i].under) continue; // subway stations need nothing up top but a stairway
    const span = Math.ceil((PLATFORM_HALF + 48) / 8);
    for (let k = -span; k <= span; k++) {
      const p = pts[(i + k + n) % n], q = pts[(i + k + 1 + n) % n];
      const a = Math.atan2(q.y - p.y, q.x - p.x), nx = -Math.sin(a), ny = Math.cos(a);
      for (let off = -PLATFORM_OUT - 16; off <= PLATFORM_OUT + 16; off += 12) {
        const tx = Math.floor((p.x + nx * off) / TILE), ty = Math.floor((p.y + ny * off) / TILE);
        if (tx >= 0 && ty >= 0 && tx < m.w && ty < m.h) m.reserve[ty * m.w + tx] |= 2;
      }
    }
  }
}

// (a line of a list - World v3's loops: `line` - is returned, its platforms on its `side`, a station's map point shared
// by the loops that stop there; today's one is m.rail)
function buildRailway(m, pts, line = null) {
  if (!pts.length) { m.rail = { pts, len: 0, stations: [], crossings: [], rural: [] }; return; }   // (no railway: OPTS.noRail)
  const total = pts[pts.length - 1].s + Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  // Where the line meets open water: a long run of water under the centre line is a crossing (a
  // bridge deck); anything else - the ragged edge of a bank - is filled in as embankment.
  const wetT = (t) => t === T.WATER || t === T.DEEP;
  let run = [];
  const closeRun = () => { const len = run.length ? run[run.length - 1].s - run[0].s : 0; for (const q of run) q.bridge = len > 5 * TILE; run = []; };
  for (const p of pts) { if (!p.under && wetT(m.tileAtPx(p.x, p.y))) run.push(p); else closeRun(); }
  closeRun();
  for (let i = 0; i < pts.length; i++) if (pts[i].bridge) for (let k = -6; k <= 6; k++) { const q = pts[(i + k + pts.length) % pts.length]; if (!q.under) q.deck = true; }
  // lay the track bed: ballast (dirt) on land and embankment, a deck on the bridges; road crossings stay road
  const crossings = [];
  const OFFS = [[-24, -24], [24, -24], [-24, 24], [24, 24], [0, 0], [-24, 0], [24, 0], [0, -24], [0, 24]];
  for (const p of pts) {
    if (p.under) continue;
    for (const [dx, dy] of OFFS) {
      const tx = Math.floor((p.x + dx) / TILE), ty = Math.floor((p.y + dy) / TILE);
      const t = m.tileAt(tx, ty);
      if (t === T.ROAD || (t === T.BRIDGE && m.roadAxis[ty * m.w + tx])) {
        const last = crossings[crossings.length - 1];
        if (!last || p.s - last.s1 > 40) crossings.push({ s0: p.s, s1: p.s, x: p.x, y: p.y });
        else { last.s1 = p.s; }
        continue;
      }
      if (wetT(t)) m.set(tx, ty, p.deck ? T.BRIDGE : T.DIRT);
      else if (t !== T.BRIDGE && t !== T.DOCK && t !== T.BUILDING && t !== T.WALL) m.set(tx, ty, T.DIRT);
    }
    if (!p.deck) for (const [dx, dy] of [[-40, 0], [40, 0], [0, -40], [0, 40]]) { const tx = Math.floor((p.x + dx) / TILE), ty = Math.floor((p.y + dy) / TILE); if (wetT(m.tileAt(tx, ty))) m.set(tx, ty, T.GRASS); }
  }
  clearPropsOnRail(m, pts);
  clearPropsOnPlazas(m);
  for (const c of crossings) {
    const mid = (c.s0 + c.s1) / 2; const q = railAt({ pts, len: total }, mid); c.s = mid; c.x = q.x; c.y = q.y; c.a = q.a;
    const onRoad = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), t = m.tileAt(tx, ty); return t === T.ROAD || (t === T.BRIDGE && !!m.roadAxis[ty * m.w + tx]); };
    let hw = 16;
    for (const sg of [-1, 1]) { let d = 0; while (d < 260 && onRoad(q.x + Math.cos(q.a) * sg * (d + 8), q.y + Math.sin(q.a) * sg * (d + 8))) d += 8; hw = Math.max(hw, d + 4); }
    c.hw = hw;
  }
  // stations: an open-air platform alongside the track, as long as a train, on whichever side
  // has fewer roads and buildings in the way (over water it stands on piers)
  const stations = [];
  const rail0 = { pts, len: total };
  const along = (s0, fn) => { for (let d = -PLATFORM_HALF; d <= PLATFORM_HALF; d += 16) { const r = railAt(rail0, s0 + d); fn(r, -Math.sin(r.a), Math.cos(r.a), d); } };
  for (const { name, i } of stationIndex(m, pts, line)) {
    const best = pts[i];
    const q = railAt(rail0, best.s);
    if (best.under) {
      // a subway station: the platform is down below; the way in is a stairway on the nearest
      // pavement up top (not under the elevated highway)
      let ent = null;
      for (let r = 48; r < 700 && !ent; r += 16) for (let k = 0; k < 16; k++) {
        const x = q.x + Math.cos(k / 16 * 6.283) * r, y = q.y + Math.sin(k / 16 * 6.283) * r;
        if (m.tileAtPx(x, y) === T.SIDEWALK && !m.deck[Math.floor(y / TILE) * m.w + Math.floor(x / TILE)]) { ent = { x, y }; break; }
      }
      const st = { name: `${name} Station`, s: best.s, x: q.x, y: q.y, a: q.a, side: 1, half: PLATFORM_HALF, inner: PLATFORM_IN, outer: PLATFORM_OUT, under: true, clockD: 0 };
      st.platform = ent || { x: q.x, y: q.y };
      const plaza = (m.subwayPlazas || []).find((pl) => pl.name === name);
      if (plaza) {   // (a World v3 subway line stops at a station on each track: one kiosk on its plaza for the two)
        let k = line && line.subway ? plazaKiosks.get(plaza) : null;
        if (!k) { k = subwayKiosk(m, plaza, stations.length); if (line && line.subway) plazaKiosks.set(plaza, k); }
        st.kiosk = k; st.platform = k.out;
      }
      const hubPoi = line && line.hub && m.pois.find((o) => o.kind === 'station' && o.label === st.name && o.hub);
      if (hubPoi) { st.poi = hubPoi.id; st.shared = true; stations.push(st); continue; }   // (World v3: the station's one map point)
      const subPoi = line && line.subway && m.pois.find((o) => o.kind === 'station' && o.label === st.name && o.sub === line.subway);
      if (subPoi) { st.poi = subPoi.id; st.shared = true; stations.push(st); continue; }   // (the subway's other track: the station's one map point)
      st.poi = m.pois.length;
      m.pois.push({ id: m.pois.length, kind: 'station', label: st.name, x: st.platform.x, y: st.platform.y, r: 70, station: stations.length });
      if (line && line.hub) m.pois[st.poi].hub = 1;
      if (line && line.subway) { m.pois[st.poi].sub = line.subway; m.pois[st.poi].services = [line.service]; }
      stations.push(st);
      continue;
    }
    const bad = (sd) => { let n = 0; along(best.s, (r, nx, ny) => { for (let off = PLATFORM_IN; off <= PLATFORM_OUT; off += 16) { const t = m.tileAtPx(r.x + nx * sd * off, r.y + ny * sd * off); if (t === T.ROAD || t === T.BUILDING || t === T.WALL || t === T.BRIDGE) n++; else if (t === T.WATER || t === T.DEEP) n += 0.5; } }); return n; };
    const lot = (m.stationLots || []).find((l) => l.name === name);
    const side = line ? line.side : lot ? lot.side : bad(1) <= bad(-1) ? 1 : -1;
    // (World v3, a track at an angle to the grid: paved only the tiles wholly on the platform - the art draws the platform
    // itself along the track, over whatever ground is under it, and a tile half off it left a ragged apron of paving
    // round it: the owner, 10-16, "Stations at an angle look awkward". Over the water every tile it touches stands on
    // piers, as ever.)
    along(best.s, (r, nx, ny, d) => {
      const slant = line && Math.abs(Math.sin(2 * r.a)) > 0.14, tx = Math.cos(r.a), ty = Math.sin(r.a);
      for (let off = PLATFORM_IN; off <= PLATFORM_OUT; off += 12) {
        const x = r.x + nx * side * off, y = r.y + ny * side * off;
        const t = m.tileAtPx(x, y);
        if (t === T.WATER || t === T.DEEP) m.set(Math.floor(x / TILE), Math.floor(y / TILE), T.DOCK);
        else if (t !== T.BUILDING && t !== T.WALL && t !== T.ROAD && t !== T.BRIDGE && t !== T.DOCK) {
          if (slant) {
            const cx = (Math.floor(x / TILE) + 0.5) * TILE - r.x, cy = (Math.floor(y / TILE) + 0.5) * TILE - r.y, o = (cx * nx + cy * ny) * side, u = d + cx * tx + cy * ty;
            if (o < PLATFORM_IN + TILE * 0.71 || o > PLATFORM_OUT - TILE * 0.71 || Math.abs(u) > PLATFORM_HALF - TILE * 0.71) continue;   // (0.71: half a tile's diagonal)
          }
          m.set(Math.floor(x / TILE), Math.floor(y / TILE), T.PLAZA);
        }
      }
    });
    const nx = -Math.sin(q.a), ny = Math.cos(q.a);
    const st = { name: `${name} Station`, s: best.s, x: q.x, y: q.y, a: q.a, side, half: PLATFORM_HALF, inner: PLATFORM_IN, outer: PLATFORM_OUT };
    // the platform clock (and the station's map point) stand where the platform isn't a street
    st.clockD = 0;
    for (const d of [0, 110, -110, 220, -220, 330, -330]) {
      const r = railAt(rail0, best.s + d), t = m.tileAtPx(r.x - Math.sin(r.a) * side * 72, r.y + Math.cos(r.a) * side * 72);
      if (t !== T.ROAD && t !== T.BRIDGE) { st.clockD = d; break; }
    }
    const qc = railAt(rail0, best.s + st.clockD);
    st.platform = { x: qc.x - Math.sin(qc.a) * side * 72, y: qc.y + Math.cos(qc.a) * side * 72 };
    const same = line && m.pois.find((o) => o.kind === 'station' && o.label === st.name && (line.hub ? o.hub : Math.hypot(o.x - st.platform.x, o.y - st.platform.y) < 400));
    if (same) { st.poi = same.id; st.shared = true; stations.push(st); continue; }   // (another loop's platform here: its map point)
    st.poi = m.pois.length;
    m.pois.push({ id: m.pois.length, kind: 'station', label: st.name, x: st.platform.x, y: st.platform.y, r: 150, station: stations.length });
    if (line && line.hub) m.pois[st.poi].hub = 1;
    stations.push(st);
  }
  stations.sort((a, b) => a.s - b.s);
  stations.forEach((st, i) => { if (!st.shared) m.pois[st.poi].station = i; });
  // the long rural run: the stretch of line through Dry Creek's fields, clear of the station
  const nearStation = (p) => stations.some((st) => { const d = Math.abs(p.s - st.s); return Math.min(d, total - d) < PLATFORM_HALF + 900; });
  const RURAL = new Set([9, 41, 42]); // Dry Creek's farms, the desert and the airstrip
  const ruralIdx = pts.map((p, i) => (!p.under && RURAL.has(m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)]) && !nearStation(p) ? i : -1)).filter((i) => i >= 0);
  let rural = null;
  if (ruralIdx.length) {
    let bestRun = null, cur = [ruralIdx[0]];
    for (let k = 1; k < ruralIdx.length; k++) { if (ruralIdx[k] === ruralIdx[k - 1] + 1) cur.push(ruralIdx[k]); else { if (!bestRun || cur.length > bestRun.length) bestRun = cur; cur = [ruralIdx[k]]; } }
    if (!bestRun || cur.length > bestRun.length) bestRun = cur;
    rural = { s0: pts[bestRun[0]].s + 200, s1: pts[bestRun[bestRun.length - 1]].s - 100 };
  }
  if (line) return { name: line.name, service: line.service, way: line.way, pts, len: total, stations, crossings, rural, ...(line.bores && line.bores.length ? { bores: line.bores } : {}), ...(line.subway ? { subway: line.subway, color: line.color } : {}) };
  m.rail = { pts, len: total, stations, crossings, rural };
}

// The street entrance of a subway stop on its plaza: the kiosk (stairs down inside its railings)
// at one end, its mouth facing a marked queue lane at the other, and the countdown board on a
// post at the back of the lane. Geometry in world px from the kiosk art (SUBWAY_ART: 128 x 95,
// mouth on the left; the mirrored kiosk, flip, has its mouth on the right). The railings are
// solid; the stairwell between them is walkable - people walk in at the mouth, down the steps,
// and are gone below (the client sinks them into the stairwell as they go).
export const SUBWAY_ART = { w: 128, h: 95, pit: [10, 43, 114, 81], rail: [36, 88], mouthY: 62, top: 16, deep: 96 };
const plazaKiosks = new WeakMap();   // (World v3's subway lines: a plaza's kiosk, shared by the stops on its two tracks)
function subwayKiosk(m, pl, k) {
  const A = SUBWAY_ART, flip = k % 2 === 1;
  const px0 = pl.x * TILE, py0 = pl.y * TILE, pw = pl.w * TILE;
  const x0 = flip ? px0 + 8 : px0 + pw - A.w - 8, y0 = py0 + 8;
  const lx = (x) => (flip ? x0 + A.w - x : x0 + x); // kiosk-local x -> world (mirrored for flip)
  const my = y0 + A.mouthY, dir = flip ? 1 : -1;  // dir: from the mouth out into the lane
  const pit = flip ? [lx(A.pit[2]), y0 + A.pit[1], lx(A.pit[0]), y0 + A.pit[3]] : [lx(A.pit[0]), y0 + A.pit[1], lx(A.pit[2]), y0 + A.pit[3]];
  const out = { x: lx(0) + dir * 16, y: my };
  const queue = [];
  for (let q = 0; q < 5; q++) queue.push({ x: out.x + dir * (14 + q * 20), y: my + (q % 2 ? 3 : -3) });
  const laneEnd = flip ? px0 + pw - 6 : px0 + 6;
  const lane = [Math.min(out.x, laneEnd), my - 20, Math.max(out.x, laneEnd), my + 20];
  // railings: the back (with the sign and lamps above it), the front, and the closed far end
  for (let x = 4; x <= A.w - 4; x += 10) { m.addSolidProp(lx(x), y0 + A.rail[0], 8); m.addSolidProp(lx(x), y0 + A.rail[1], 8); m.addSolidProp(lx(x), y0 + 16, 10); }
  for (let y = A.rail[0]; y <= A.rail[1]; y += 10) m.addSolidProp(lx(A.w - 6), y0 + y, 8);
  const board = { x: (lane[0] + lane[2]) / 2, y: py0 + 22 };
  m.addSolidProp(board.x, board.y + 10, 5);
  return { x0, y0, w: A.w, h: A.h, flip, pit, out, top: { x: lx(A.top), y: my }, deep: { x: lx(A.deep), y: my + 4 }, queue, lane, board };
}

// Clear street furniture standing on the track bed (and re-index what's left: props are
// referenced by index on the wire, and both ends build the map the same way).
// Nothing stands on a subway plaza but the entrance (benches, lamps and bins from the street
// dressing are cleared off it).
export function onSubwayPlaza(m, x, y) {
  return (m.subwayPlazas || []).some((pl) => x > pl.x * TILE - 8 && x < (pl.x + pl.w) * TILE + 8 && y > pl.y * TILE - 8 && y < (pl.y + pl.h) * TILE + 4);
}
function clearPropsOnPlazas(m) {
  if ((m.subwayPlazas || []).length) removeProps(m, (x, y) => onSubwayPlaza(m, x, y));
}

function removeProps(m, near) {
  const keep = [], remap = new Map(), gone = new Set();
  m.props.forEach((pr, i) => { if (near(pr.x, pr.y)) { gone.add(pr); return; } remap.set(i, keep.length); keep.push(pr); });
  if (!gone.size) return;
  m.props = keep;
  m.lamps = m.lamps.filter((l) => !gone.has(l));
  m.propSolid = new Map();
  for (const [k, arr] of m.solidProps) {
    const kept = arr.filter((e) => e.pi < 0 ? !near(e.x, e.y) : remap.has(e.pi));
    for (const e of kept) if (e.pi >= 0) { e.pi = remap.get(e.pi); m.propSolid.set(e.pi, e); }
    if (kept.length) m.solidProps.set(k, kept); else m.solidProps.delete(k);
  }
}

function clearPropsOnRail(m, pts) {
  const grid = new Set();
  for (const p of pts) if (!p.under) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) grid.add((Math.floor(p.y / TILE) + dy) * m.w + Math.floor(p.x / TILE) + dx);
  const near = (x, y) => { if (!grid.has(Math.floor(y / TILE) * m.w + Math.floor(x / TILE))) return false; for (const p of pts) if (!p.under && Math.abs(p.x - x) < 46 && Math.abs(p.y - y) < 46 && Math.hypot(p.x - x, p.y - y) < 46) return true; return false; };
  const keep = [], remap = new Map(), gone = new Set();
  m.props.forEach((pr, i) => { if (near(pr.x, pr.y)) { gone.add(pr); return; } remap.set(i, keep.length); keep.push(pr); });
  if (!gone.size) return;
  m.props = keep;
  m.lamps = m.lamps.filter((l) => !gone.has(l));
  m.propSolid = new Map();
  for (const [k, arr] of m.solidProps) {
    const kept = arr.filter((e) => e.pi < 0 ? !near(e.x, e.y) : remap.has(e.pi));
    for (const e of kept) if (e.pi >= 0) { e.pi = remap.get(e.pi); m.propSolid.set(e.pi, e); }
    if (kept.length) m.solidProps.set(k, kept); else m.solidProps.delete(k);
  }
}

// ---- out on the water ------------------------------------------------------------------------
// Two islands you can only reach by boat (Pelican Key: beach, bar, charter dock; Smuggler's Rock:
// the Syndicate's walled compound), open-sea waypoints for boats, offshore fishing grounds and
// the race courses.
function simpleBuilding(m, x, y, w, h, name, kind, d, roofKind = 'tar', sign = null) {
  const bid = m.buildings.length;
  m.roofs.push({ tx: x, ty: y, tw: w, th: h, kind: roofKind, seed: (LX(x) * 7919 + LY(y) * 104729) | 0, d, b: bid });
  const b = { id: bid, prefab: -1, roof: m.roofs.length - 1, tx: x, ty: y, tw: w, th: h, kind, name, business: null, signs: [] };
  if (sign) b.signs.push(sign);
  m.buildings.push(b);
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) { m.set(tx, ty, T.BUILDING); m.bld[ty * m.w + tx] = bid; }
  return b;
}
const isWater = (t) => t === T.WATER || t === T.DEEP;
function shoreSand(m, box, ground, zone) {
  const [x0, y0, x1, y1] = box;
  for (let ty = y0 - 4; ty < y1 + 4; ty++) for (let tx = x0 - 4; tx < x1 + 4; tx++) {
    const i = ty * m.w + tx;
    if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h || m.zone[i] !== zone) continue;
    const t0 = m.tiles[i];
    if (t0 !== T.GRASS && t0 !== T.SAND && t0 !== T.DIRT) continue; // leave streets and lots alone
    if (OPTS?.handAt?.(tx, ty)) continue;   // (and a handcrafted district's ground: World v3's Pelican Point lays its own beach - shared/world3-pelican.js)
    let near = false;
    for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) if (isWater(m.tileAt(tx + dx, ty + dy))) { near = true; break; }
    m.set(tx, ty, near ? T.SAND : ground);
  }
}
// A jetty from the shore at (sx, sy) heading dx/dy until it is `len` tiles into the water.
function jetty(m, sx, sy, dx, dy, len, w = 3) {
  let x = sx, y = sy, k = 0;
  while (k < 60 && !isWater(m.tileAt(x, y))) { x += dx; y += dy; k++; }
  const px = dy !== 0 ? 1 : 0, py = dx !== 0 ? 1 : 0;
  const tip = { x, y };
  for (let i = -2; i < len; i++) for (let o = 0; o < w; o++) {
    const tx = x + dx * i + px * (o - 1), ty = y + dy * i + py * (o - 1);
    if (isWater(m.tileAt(tx, ty)) || i < 0) m.set(tx, ty, T.DOCK);
    tip.x = x + dx * i; tip.y = y + dy * i;
  }
  return tip;
}

// The Gull Isles' two villages, reached by boat (their streets: islands.js islandRoads). Gull Harbor: the quay along
// the harbour below Quay Street - timber decking from the pavement to the water - with three jetties out into the
// sheltered bay and the fishing boats tied up along them, nets and crates on the quay, and a lighthouse on the south-
// west point at the end of its track. Coral Cay: the beach bar and a few cabins along the lane round the cove, palms
// and loungers on the sand; the boat hire's pier (buildBoatDocks) goes into the cove.
function buildGullIsles(m, rand) {
  const W = m.w, H = m.h, at = (x, y) => y * W + x;
  m.gullIsles = [];
  if (OPTS?.handAt) return;   // (World v3: the islands are handcrafted - shared/world3-gullharbor.js, world3-coralcay.js; these were today's map's tiles)
  // --- Gull Harbor ---
  const quay = [];
  for (let tx = 128; tx <= 194; tx++) {
    let seenRoad = false, y = 1046;
    for (; y < 1064; y++) { const t = m.tiles[at(tx, y)]; if (t === T.ROAD) seenRoad = true; else if (seenRoad && t !== T.SIDEWALK) break; }
    if (!seenRoad) continue;
    for (let k = 0; k < 9 && y < 1072; k++, y++) {
      const i = at(tx, y), t = m.tiles[i];
      if (t === T.WATER || t === T.DEEP) break;
      if (t !== T.GRASS && t !== T.SAND && t !== T.DIRT && t !== T.PLAZA) break;
      if (m.zone[i] !== Z.GULL || m.bld[i] >= 0) break;
      m.tiles[i] = T.DOCK; m.reserve[i] |= 16; quay.push(i);
    }
  }
  const boats = [];
  for (const jx of [146, 164, 180]) {
    // from the quay out into the bay (only where the water is right below the quay)
    let y0 = 1050; while (y0 < 1070 && m.tiles[at(jx, y0)] !== T.DOCK) y0++;
    if (y0 >= 1070) continue;
    const tip = jetty(m, jx, y0, 0, 1, 8);
    for (let k = 0; k < 3; k++) for (const side of [-1, 1]) if (rand() < 0.75) boats.push({ x: (jx + side * 2.6) * TILE, y: (tip.y - 1 - k * 2.6) * TILE, a: Math.PI / 2, kind: rand() < 0.75 ? 'dinghy' : 'speedboat' });
    addProp(m, 'lamp', (jx + 1.6) * TILE, (tip.y + 0.4) * TILE);
  }
  for (const b of boats) m.marina.push(b);
  // nets, crates and lobster pots on the quay, a bench or two looking out over the water
  let k = 0;
  for (const i of quay) {
    const x = i % W, y = (i / W) | 0;
    if (hash2(LX(x), LY(y), 801) > 0.05 || m.tiles[at(x, y + 1)] === T.WATER) continue;
    addProp(m, ['crates', 'pallet', 'bench_m', 'drum', 'crates'][k++ % 5], (x + 0.5) * TILE, (y + 0.5) * TILE, 0);
  }
  // the lighthouse on the south-west point, where its track ends
  const lh = [139, 1093];
  if (m.zone[at(lh[0], lh[1])] === Z.GULL && m.land[at(lh[0], lh[1])]) {
    clearArea(m, lh[0] - 4, lh[1] - 4, 10, 10);
    for (let ty = lh[1] - 3; ty < lh[1] + 5; ty++) for (let tx = lh[0] - 3; tx < lh[0] + 6; tx++) if (m.land[at(tx, ty)] && m.tiles[at(tx, ty)] !== T.ROAD) { m.tiles[at(tx, ty)] = T.DIRT; m.reserve[at(tx, ty)] |= 16; }
    simpleBuilding(m, lh[0] - 1, lh[1] - 2, 4, 4, 'Gull Point Light', 'lighthouse', 43, 'tile', { x: (lh[0] + 1) * TILE, y: (lh[1] + 2.4) * TILE, text: 'Gull Point Light' });
    (m.landmarks ||= []).push({ name: 'Gull Point Light', type: 'lighthouse', x: (lh[0] - 6) * TILE, y: (lh[1] - 8) * TILE, w: 14 * TILE, h: 14 * TILE });
  }
  (m.landmarks ||= []).push({ name: 'Gull Harbor', type: 'harbor', x: 128 * TILE, y: 1040 * TILE, w: 66 * TILE, h: 34 * TILE });
  m.gullIsles.push({ name: 'Gull Harbor', x: 186 * TILE, y: 1060 * TILE, rent: 'Gull Harbor Boat Rental' });
  // --- Coral Cay ---
  const lane = 1095;   // Cove Lane, along the cove's north shore
  const cabins = [[1090, 'Coral Cay Beach Bar'], [1116, 'Beach Cabin'], [1127, 'Beach Cabin'], [1138, 'Beach Cabin']];
  for (const [cx, name] of cabins) {
    const bar = name !== 'Beach Cabin', w = bar ? 10 : 7, h = 5, y = lane - 3 - h;
    let ok = true;
    for (let ty = y - 1; ty < y + h + 1 && ok; ty++) for (let tx = cx - 1; tx < cx + w + 1; tx++) { const i = at(tx, ty); if (!m.land[i] || m.zone[i] !== Z.GULL || m.tiles[i] === T.ROAD || m.tiles[i] === T.DIRT || m.bld[i] >= 0 || m.tiles[i] === T.WATER) { ok = false; break; } }
    if (!ok) continue;
    clearArea(m, cx - 1, y - 1, w + 2, h + 4);
    for (let ty = y + h; ty < lane - 1; ty++) for (let tx = cx + 1; tx < cx + w - 1; tx++) { m.tiles[at(tx, ty)] = T.SAND; m.reserve[at(tx, ty)] |= 16; }   // (the porch steps down to the lane)
    const b = simpleBuilding(m, cx, y, w, h, name, bar ? 'beachbar' : 'cabin', 44, 'tile', bar ? { x: (cx + w / 2) * TILE, y: (y + h + 0.4) * TILE, text: 'Beach Bar' } : null);
    if (bar) {
      m.pois.push({ id: m.pois.length, kind: 'delivery', label: name, x: (cx + w / 2) * TILE, y: (y + h + 0.8) * TILE, r: 44, b: b.id, fixed: true });
      addProp(m, 'umbrella_y', (cx + w + 1.6) * TILE, (y + h + 1.2) * TILE, 0); addProp(m, 'cafetable', (cx - 1.4) * TILE, (y + h + 1.4) * TILE, 0);
    }
  }
  for (let j = 0; j < 30; j++) {
    const tx = 1100 + Math.floor(rand() * 26), ty = 1098 + Math.floor(rand() * 6), t = m.tiles[at(tx, ty)];
    if (t === T.SAND && m.zone[at(tx, ty)] === Z.GULL && !m.reserve[at(tx, ty)]) addProp(m, j % 3 ? 'palm_a' : 'lounger', (tx + 0.5) * TILE, (ty + 0.5) * TILE, j % 3 ? 10 : 0, j % 3 ? { sp: 'coconut', k: 1.25 } : { a: Math.PI / 2, v: j % 4 });
  }
  (m.landmarks ||= []).push({ name: 'Coral Cay Cove', type: 'cove', x: 1096 * TILE, y: 1096 * TILE, w: 30 * TILE, h: 28 * TILE });
  m.gullIsles.push({ name: 'Coral Cay', x: 1111 * TILE, y: 1101 * TILE, rent: 'Coral Cay Dive & Boat Rental' });
}

// Smuggler's Rock (today's world): the Syndicate's walled compound on its island, the gate members only, the dock
function buildRock(m, rand) {
  const C = ISLANDS.C;
  shoreSand(m, C.box, T.DIRT, Z.ROCK);
  const [cx0, cy0, cx1, cy1] = C.box;
  const ccx = Math.floor((cx0 + cx1) / 2), ccy = Math.floor((cy0 + cy1) / 2);
  const W = 26, H = 22, wx = ccx - 11, wy = ccy - H / 2;
  m.fill(wx, wy, W, H, T.LOT);
  for (let x = wx; x < wx + W; x++) { m.set(x, wy, T.WALL); m.set(x, wy + H - 1, T.WALL); }
  for (let y = wy; y < wy + H; y++) { m.set(wx, y, T.WALL); m.set(wx + W - 1, y, T.WALL); }
  const gy0 = ccy - 2; // the gate: 4 tiles of the west wall, facing the dock
  for (let y = gy0; y < gy0 + 4; y++) m.set(wx, y, T.LOT);
  m.fill(wx - 14, gy0, 14, 4, T.DIRT); // track down to the dock
  const den = simpleBuilding(m, wx + 12, wy + 3, 11, 7, 'Syndicate Den', 'den', 15, 'metal', { x: (wx + 17.5) * TILE, y: (wy + 10.4) * TILE, text: 'NO TRESPASSING' });
  m.pois.push({ id: m.pois.length, kind: 'smuggler', label: "Smuggler's Den", x: (wx + 17.5) * TILE, y: (wy + 10.8) * TILE, r: 46, b: den.id });
  const ctip = jetty(m, wx - 12, gy0 + 1, -1, 0, 8);
  for (let k = 0; k < 3; k++) m.marina.push({ x: (ctip.x + 2 + k * 3) * TILE, y: (gy0 - 1.6) * TILE, a: -Math.PI / 2, kind: k === 2 ? 'speedboat' : 'dinghy', gang: true });
  for (const [x, y] of [[wx + 4, wy + 14], [wx + 6, wy + 16], [wx + 20, wy + 15], [wx + 3, wy + 3]]) addProp(m, ['pallet', 'drum', 'spool', 'pallet_b'][Math.floor(rand() * 4)], (x + 0.5) * TILE, (y + 0.5) * TILE, 10);
  const gate = { x: (wx + 0.5) * TILE, y: (gy0 + 2) * TILE, w: 4 * TILE, vertical: true, props: [], rule: 'gang', rect: { tx: wx, ty: wy, tw: W, th: H } };
  for (let py = gy0 * TILE + 8; py <= (gy0 + 4) * TILE - 8; py += 14) { const e = m.addSolidProp(gate.x, py, 10); gate.props.push(e); }
  m.gates.push(gate);
  m.rock = { x: ccx * TILE, y: ccy * TILE, compound: { tx: wx, ty: wy, tw: W, th: H }, dock: { x: ctip.x * TILE, y: (gy0 + 1) * TILE },
    guards: [[wx - 3, gy0 - 1], [wx - 3, gy0 + 4], [wx + 3, gy0 + 1], [wx + 8, wy + 5], [wx + 9, wy + H - 4], [ctip.x + 1, gy0 + 1]].map(([x, y]) => ({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE })) };
}

function buildOffshore(m, rand) {
  // --- Pelican Key: beach island with a bar, a charter dock and jetskis -------------------------
  const P = ISLANDS.P;
  shoreSand(m, P.box, T.GRASS, Z.KEY);
  const [px0, py0, px1, py1] = P.box;
  const pcx = Math.floor((px0 + px1) / 2), pcy = Math.floor((py0 + py1) / 2);
  m.fill(pcx - 8, pcy - 2, 16, 4, T.PLAZA); // boardwalk
  const court = [pcx - 30, pcy + 8, 16, 8];
  volleyCourt(m, 'Pelican Key Volleyball', ...court);
  const onCourt = (tx, ty) => tx >= court[0] - 2 && tx <= court[0] + court[2] + 1 && ty >= court[1] - 2 && ty <= court[1] + court[3] + 1;
  m.fill(pcx - 2, pcy - 16, 4, 36, T.PLAZA);
  const bar = simpleBuilding(m, pcx + 3, pcy - 9, 9, 6, 'Pelican Key Beach Bar', 'beachbar', 14, 'tile', { x: (pcx + 7.5) * TILE, y: (pcy - 2.6) * TILE, text: 'Beach Bar' });
  m.pois.push({ id: m.pois.length, kind: 'delivery', label: 'Pelican Key Beach Bar', x: (pcx + 7.5) * TILE, y: (pcy - 2.3) * TILE, r: 44, b: bar.id });
  const tip = jetty(m, pcx, pcy, 0, -1, 9);
  const charter = simpleBuilding(m, pcx - 12, pcy - 12, 6, 4, 'Pelican Key Charters', 'charter', 14, 'metal', { x: (pcx - 9) * TILE, y: (pcy - 7.6) * TILE, text: 'Charters' });
  m.pois.push({ id: m.pois.length, kind: 'charter', label: 'Pelican Key Charters', x: (pcx - 9) * TILE, y: (pcy - 7.3) * TILE, r: 44, b: charter.id });
  // jetskis and a speedboat tied up along the jetty (it runs north into the bay)
  for (let k = 0; k < 4; k++) m.marina.push({ x: (tip.x + 2.6) * TILE, y: (tip.y + 2 + k * 2.2) * TILE, a: 0, kind: k < 3 ? 'jetski' : 'speedboat' });
  for (let k = 0; k < 2; k++) m.marina.push({ x: (tip.x - 2.6) * TILE, y: (tip.y + 2 + k * 3.2) * TILE, a: Math.PI, kind: 'jetski' });
  for (let k = 0; k < 120; k++) {
    const tx = px0 + Math.floor(rand() * (px1 - px0)), ty = py0 + Math.floor(rand() * (py1 - py0));
    if (m.zone[ty * m.w + tx] !== Z.KEY || tx > pcx + 14 || OPTS?.handAt?.(tx, ty)) continue;
    const t = m.tileAt(tx, ty);
    if (onCourt(tx, ty)) continue;
    if (t === T.SAND && rand() < 0.5) addProp(m, ['palm_a', 'palm_b', 'palm_c', 'umbrella_r', 'umbrella_y'][Math.floor(rand() * 5)], (tx + 0.5) * TILE, (ty + 0.5) * TILE, 0);
    else if (t === T.GRASS) addProp(m, rand() < 0.7 ? 'palm_d' : 'shrub_a', (tx + 0.5) * TILE, (ty + 0.5) * TILE, 10);
  }
  m.pelican = { x: pcx * TILE, y: pcy * TILE, dock: { x: tip.x * TILE, y: tip.y * TILE } };

  // --- Smuggler's Rock: rocky island, walled Syndicate compound, gate for members only --------
  // (the whole v3 world has no such island - it came out in Highland Woods: World v3 builds the compound out in the
  // desert instead, shared/world3-compound.js; the stream's draws kept, so nothing after this moves)
  if (WD) { for (let k = 0; k < 4; k++) rand(); } else buildRock(m, rand);

  // --- open-sea waypoints, offshore grounds ----------------------------------------------------
  m.seaPoints = []; m.offshore = [];
  for (let ty = 4; ty < m.h - 4; ty += 10) for (let tx = 4; tx < m.w - 4; tx += 10) {
    let ok = true;
    for (let dy = -3; dy <= 3 && ok; dy++) for (let dx = -3; dx <= 3; dx++) if (!isWater(m.tileAt(tx + dx, ty + dy))) { ok = false; break; }
    if (!ok || m.river[ty * m.w + tx]) continue;
    const p = { x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE };
    m.seaPoints.push(p);
    let far = true;
    for (let dy = -14; dy <= 14 && far; dy += 2) for (let dx = -14; dx <= 14; dx += 2) { const t = m.tileAt(tx + dx, ty + dy); if (!isWater(t) && t !== T.WALL) { far = false; break; } }
    if (far) m.offshore.push(p);
  }

  // --- race courses: buoys in open water around Pelican Key -------------------------------------
  const ring = (pad, n, phase) => {
    const pts = [];
    const rx = (px1 - px0) / 2 + pad, ry = (py1 - py0) / 2 + pad;
    for (let k = 0; k < n; k++) {
      const a = phase + (k / n) * Math.PI * 2;
      let x = pcx + Math.cos(a) * rx, y = pcy + Math.sin(a) * ry;
      for (let tries = 0; tries < 12 && !(isWater(m.tileAt(Math.floor(x), Math.floor(y))) && isWater(m.tileAt(Math.floor(x) + 2, Math.floor(y))) && isWater(m.tileAt(Math.floor(x) - 2, Math.floor(y)))); tries++) { x += Math.cos(a) * 2; y += Math.sin(a) * 2; }
      x = Math.min(m.w - 3, Math.max(2, x)); y = Math.min(m.h - 3, Math.max(2, y));
      pts.push({ x: x * TILE, y: y * TILE });
    }
    return pts;
  };
  const jetCourse = ring(8, 8, Math.PI);
  const boatCourse = ring(22, 10, Math.PI);
  m.races = [
    { id: 0, name: 'Pelican Key Jetski Sprint', kind: 'jetski', start: jetCourse[0], cps: jetCourse.slice(1).concat([jetCourse[0]]), prize: 400 },
    { id: 1, name: 'Bay Boat Classic', kind: 'boat', start: boatCourse[0], cps: boatCourse.slice(1).concat([boatCourse[0]]), prize: 700 },
  ];
  // the Westport Raceway oval: three laps for anything with wheels, from the grid behind the chequered line on the
  // bottom straight, west down the straight and round (eight checkpoints a lap on the middle of the band)
  const rw = (m.raceways || []).find((r) => r.start);
  if (rw) {
    const b = rw.band, X = rw.x + b / 2, Y = rw.y + b / 2, W = rw.w - b, Hh = rw.h - b, R = Hh / 2, cx0 = X + R, cx1 = X + W - R, cy = Y + R, yb = Y + Hh;
    const line = rw.start.x + rw.start.w / 2, LAPS = 3;
    const arc = (cx, a) => ({ x: Math.round(cx + Math.cos(a) * R), y: Math.round(cy + Math.sin(a) * R) });
    const lap = [{ x: Math.round((line + cx0) / 2), y: Math.round(yb) }, arc(cx0, Math.PI * 0.75), arc(cx0, Math.PI * 1.25), { x: Math.round(cx0 + (cx1 - cx0) * 0.33), y: Math.round(Y) },
      { x: Math.round(cx0 + (cx1 - cx0) * 0.67), y: Math.round(Y) }, arc(cx1, -Math.PI * 0.25), arc(cx1, Math.PI * 0.25), { x: Math.round(line), y: Math.round(yb) }];
    const cps = [];
    for (let k = 0; k < LAPS; k++) cps.push(...lap.map((q) => ({ ...q })));
    m.races.push({ id: m.races.length, name: 'Westport Raceway', kind: 'wheels', start: { x: Math.round(line + 130), y: Math.round(yb) }, cps, prize: 300, laps: LAPS, lapLen: lap.length, where: 'the start line' });
  }
  // (each race's start is a place on the phone and the maps; the race itself starts when you pull up there)
  for (const r of m.races) m.pois.push({ id: m.pois.length, kind: 'race', label: r.name, x: Math.round(r.start.x), y: Math.round(r.start.y), r: 60 });
}

// Bait & tackle shops: storefronts close to the water, in different districts, spread apart.
function buildTackleShops(m) {
  const nearWater = (p) => m.distSea[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)] < 44 * 4 || m.distRiver[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)] < 34 * 4;
  const distOf = (p) => m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)];
  const cands = m.pois.filter((p) => p.kind === 'delivery' && p.b !== undefined && !p.fixed && nearWater(p) && !DISTRICTS[distOf(p)].turf && !/warehouse|factory|hotel|motel|lounge|ritz/i.test(p.label));
  cands.sort((a, b) => hash2(LQX(a.x) | 0, LQY(a.y) | 0, 23) - hash2(LQX(b.x) | 0, LQY(b.y) | 0, 23));
  const picked = [];
  for (const c of cands) {
    if (picked.length >= 6) break;
    if (picked.some((q) => distOf(q) === distOf(c) || Math.hypot(q.x - c.x, q.y - c.y) < 1600)) continue;
    picked.push(c);
  }
  for (const c of picked) {
    const old = c.label;
    c.kind = 'tackle'; c.label = `Hook & Line Bait - ${DISTRICTS[distOf(c)].name}`;
    const b = m.buildings[c.b];
    if (b) for (const s of b.signs) if (s.text === old) s.text = 'Bait & Tackle';
  }
}

// Gun shops (2026-10-08: one wasn't enough): storefronts spread round the world so one is never far - each picked
// as far as it can be from every gun shop already there (farthest-point picking), at most one per district, none in
// the rough of a gang's turf, a walk-in front with room for a counter. Up to GUN_SHOPS in all, none nearer than
// GUN_GAP px to another.
const GUN_SHOPS = 11, GUN_GAP = 2400;
const GUN_NAMES = ['Lock & Load Arms', 'Bullseye Gun Supply', 'Steel Sight Firearms', 'Hollow Point Outfitters', 'Ranger Arms Depot', 'Copper Jacket Guns', 'Long Shot Firearms', 'Brass Casing Gun Shop', 'Six Shooter Supply', 'Iron Range Arms', 'Northwind Firearms', 'Canyon Creek Guns'];
function buildGunShops(m) {
  const distOf = (p) => m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)];
  const have = m.pois.filter((p) => p.kind === 'gunshop');
  const cands = m.pois.filter((p) => {
    if (p.kind !== 'delivery' || p.b === undefined || p.fixed) return false;
    const b = m.buildings[p.b], d = DISTRICTS[distOf(p)];
    if (!plainHost(b) || b.gone || b.prefab < 0 || b.tw < 5 || b.th < 5 || !d || d.turf) return false;
    return !/warehouse|factory|hotel|motel|lounge|ritz|school|high|academy|chapel|church|museum|theat(?:re|er)|playhouse|station|club|bar|cannery|freight|salvage|pool|records/i.test(p.label || '') && !/hotel|warehouse|school|church|fire|club|theatre|pool|junkyard|construction|beachbar|royale|diamond|monarch|vellori|arcade|diner|rest\d|bistro|cafe|bar/.test(b.kind || '');
  });
  cands.sort((a, b) => hash2(LQX(a.x) | 0, LQY(a.y) | 0, 41) - hash2(LQX(b.x) | 0, LQY(b.y) | 0, 41));
  const used = new Set(have.map(distOf));
  let n = 0;
  while (have.length < GUN_SHOPS) {
    let best = null, bd = GUN_GAP;
    for (const c of cands) {
      if (used.has(distOf(c)) || c.kind !== 'delivery') continue;
      let d = Infinity;
      for (const g of have) d = Math.min(d, Math.hypot(g.x - c.x, g.y - c.y));
      if (d > bd) { bd = d; best = c; }
    }
    if (!best) break;
    const old = best.label;
    best.kind = 'gunshop'; best.label = GUN_NAMES[n++ % GUN_NAMES.length];
    const b = m.buildings[best.b];
    if (b) {
      let signed = false;
      for (const sg of b.signs) if (sg.text === old) { sg.text = best.label; signed = true; }
      // (a front with no sign of its own gets one over the door, so it reads as a gun shop from the street)
      if (!signed && b.prefab >= 0) { const south = m.prefabs[b.prefab].rot === 0; b.signs.push({ x: best.x, y: south ? (b.ty + b.th - 0.6) * TILE : (b.ty + 0.6) * TILE, text: best.label }); }
    }
    used.add(distOf(best)); have.push(best);
  }
}

// ---- clothes to buy (task #364) -------------------------------------------------------------------------------------
// Storefronts become the city's clothing stores, by style and district (shared/wardrobe.js STORES: what each sells),
// and its barbershops and hair salons. Each takes a walk-in storefront - a 'delivery' door in a building with room for
// a counter - in the first of its districts that has one. The old clothes shops (Threads Outfitters, Thread & Co.,
// Urban Wear) stay the high-street stores; the Trail & Field lots become the outdoor outfitters and Southside's
// Cut & Fade a barbershop. [kind, store ('salon' for a barber), name, districts in order of preference]
const CLOTHES_SHOPS = [
  ['clothing', 'velvet', 'Velvet & Vine', [16, 4, 23]],
  ['clothing', 'velvet', 'Velvet & Vine Lakeview', [24, 23, 34]],
  ['clothing', 'dept', 'Marlow & Finch', [4, 1, 5]],
  ['clothing', 'dept', 'Marlow & Finch Westport', [23, 25, 31]],
  ['clothing', 'afterglow', 'Afterglow', [7, 17]],
  ['clothing', 'kicks', 'Corner Kicks', [1, 6, 2]],
  ['clothing', 'kicks', 'Corner Kicks Stadium', [25, 30, 31]],
  ['clothing', 'kickflip', 'Kickflip Skate Co.', [46, 2, 10]],
  ['clothing', 'surf', 'Salt & Swell Surf Shop', [10, 14, 43]],
  ['clothing', 'surf', 'Salt & Swell Pelican Key', [14, 43, 44]],
  ['clothing', 'thrift', 'Second Skin Vintage', [18, 6, 46]],
  ['clothing', 'thrift', 'Second Skin Old Quarter', [30, 18]],
  ['clothing', 'feed', 'Cedar Feed & Western Wear', [36, 35, 31]],
  ['clothing', 'workwear', 'Hardline Workwear', [11, 3, 8]],
  ['clothing', 'surplus', 'Ironside Army Surplus', [8, 6, 3]],
  ['clothing', 'outfitter', 'Trail & Field Outfitters', [25, 31, 1]],
  ['barber', null, 'Old Town Barbers', [18, 30]],
  ['barber', null, 'Northshore Barber Co.', [31, 32, 36]],
  ['barber', 'salon', 'Silk & Shears Salon', [4, 46, 5]],
  ['barber', 'salon', 'Golden Locks Hair Salon', [23, 36, 31]],
];
function buildClothesShops(m) {
  const distOf = (p) => m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)];
  const bays = new Set((m.bays || []).map((bay) => m.bld[bay.ty * m.w + bay.tx]));
  const ok = (p) => {
    if (p.kind !== 'delivery' || p.b === undefined || p.fixed) return false;
    const b = m.buildings[p.b];
    if (!plainHost(b) || b.gone || b.prefab < 0 || b.tw < 5 || b.th < 5 || bays.has(b.id) || CLUB_LOTS.has(b.kind)) return false;
    if (m.pois.some((q) => q.b === p.b && q !== p && !WALK_IN.has(q.kind) && !HELPER_POIS.has(q.kind) && q.kind !== 'delivery')) return false;   // (buildInteriors: every door in it a shop)
    return !/warehouse|factory|hotel|motel|lounge|ritz|school|high|academy|chapel|church|museum|theat(?:re|er)|playhouse|station|club|bar|cannery|freight|salvage|pool|records|gallery/i.test(p.label || '') && !/hotel|warehouse|school|church|fire|club|theatre|pool|junkyard|construction|beachbar|royale|diamond|monarch|vellori|arcade|diner|rest\d|bistro|cafe|bar|motors|dealer/.test(b.kind || '');
  };
  const take = (p, kind, store, name) => {
    const old = p.label;
    p.kind = kind; p.label = name;
    if (kind === 'clothing') p.store = store; else if (store === 'salon') p.salon = true;
    const b = m.buildings[p.b];
    if (!b) return;
    let signed = false;
    for (const sg of b.signs) if (sg.text === old) { sg.text = name; signed = true; }
    if (!signed && b.prefab >= 0) { const south = m.prefabs[b.prefab].rot === 0; b.signs.push({ x: p.x, y: south ? (b.ty + b.th - 0.6) * TILE : (b.ty + 0.6) * TILE, text: name }); }
  };
  // the ones placed as SPECIALS take their store by name; the Trail & Field lots sell outdoor clothes; Cut & Fade
  // cuts hair
  const byName = new Map(CLOTHES_SHOPS.map((e) => [e[2], e]));
  for (const p of m.pois) {
    const e = (p.kind === 'clothing' || p.kind === 'barber') && byName.get(p.label);
    if (e && e[0] === p.kind) { if (p.kind === 'clothing') p.store = e[1]; else if (e[1] === 'salon') p.salon = true; continue; }
    if (!ok(p)) continue;
    if (/^Trail & Field/.test(p.label || '')) take(p, 'clothing', 'outfitter', p.label);
    else if (p.label === 'Cut & Fade') take(p, 'barber', null, p.label);
  }
  const cands = m.pois.filter(ok).sort((a, b) => hash2(LQX(a.x) | 0, LQY(a.y) | 0, 364) - hash2(LQX(b.x) | 0, LQY(b.y) | 0, 364));
  for (const [kind, store, name, ds] of CLOTHES_SHOPS) {
    if (m.pois.some((q) => q.kind === kind && q.label === name)) continue;   // (placed already)
    if (kind === 'clothing' && store === 'outfitter' && m.pois.some((q) => q.store === 'outfitter')) continue;
    let best = null;
    for (const d of ds) { best = cands.find((c) => c.kind === 'delivery' && distOf(c) === d); if (best) break; }
    if (best) take(best, kind, store, name);
  }
}

// One syndicate headquarters per gang-turf district: the storefront nearest the district's heart.
function buildGangHQs(m) {
  DISTRICTS.forEach((d, di) => {
    if (!d.turf) return;
    let sx = 0, sy = 0, n = 0;
    for (let ty = 0; ty < m.h; ty += 3) for (let tx = 0; tx < m.w; tx += 3) if (m.dist[ty * m.w + tx] === di) { sx += tx; sy += ty; n++; }
    if (!n) return;
    const cx = (sx / n) * TILE, cy = (sy / n) * TILE;
    let c = m.pois.filter((p) => p.kind === 'delivery' && p.b !== undefined && !p.fixed && m.dist[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)] === di)
      .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
    if (!c) c = hqInPlainBuilding(m, di, cx, cy); // no storefront on the turf: they hole up in a plain building
    if (!c) return;
    const old = c.label;
    c.kind = 'gang'; c.label = `Syndicate HQ - ${d.name}`;
    const b = m.buildings[c.b];
    if (b) for (const s of b.signs) if (s.text === old) s.text = 'Syndicate HQ';
  });
}

// A door on the street side of an ordinary (procedural-roof) building in district di, nearest
// (cx, cy), made into a delivery-style POI the caller can take over.
function hqInPlainBuilding(m, di, cx, cy) {
  const used = new Set(m.pois.map((q) => q.b).filter((b) => b !== undefined));
  const walk = (tx, ty) => { const t = m.tileAt(tx, ty); return t === T.SIDEWALK || t === T.PLAZA || t === T.LOT; };
  const cands = [];
  for (const b of m.buildings) {
    if (b.gone || b.kind !== 'roof' || used.has(b.id) || b.tw < 5 || b.th < 5) continue;
    if (m.dist[(b.ty + (b.th >> 1)) * m.w + b.tx + (b.tw >> 1)] !== di) continue;
    const mx = b.tx + (b.tw >> 1);
    const side = walk(mx, b.ty + b.th) ? 1 : walk(mx, b.ty - 1) ? -1 : 0;
    if (!side) continue;
    const x = (mx + 0.5) * TILE, y = side > 0 ? (b.ty + b.th + 0.7) * TILE : (b.ty - 0.7) * TILE;
    cands.push({ b, x, y, d: Math.hypot(x - cx, y - cy) });
  }
  cands.sort((a, b) => a.d - b.d);
  const best = cands[0];
  if (!best) return null;
  const poi = { id: m.pois.length, kind: 'delivery', label: 'Building', x: best.x, y: best.y, r: 44, b: best.b.id };
  m.pois.push(poi);
  return poi;
}

function filler(m, row, x, w, st, rand, backLot = false) {
  if (w <= 0) return;
  // in town the yards and car parks behind the buildings are walled off from the back street
  if (backLot && URBAN.has(DISTRICTS[row.d].style) && row.h >= 3) {
    const before = m.brickWalls.length;
    fillerInner(m, row, x, w, st, rand, backLot);
    if (m.brickWalls.length === before && !(m.tileAt(x, row.y) === T.BUILDING)) streetWall(m, x, row.face === 'S' ? row.y + row.h - 1 : row.y, w, rand, w >= 6);
    return;
  }
  fillerInner(m, row, x, w, st, rand, backLot);
}
// Town styles where the street frontage runs on in brick between the buildings.
const URBAN = new Set(['commercial', 'oldtown', 'nightlife', 'redlight', 'southside', 'industrial', 'factory', 'harbor', 'towers', 'apartments', 'arts']);
// A brick wall along a row of tiles (1 tile deep) - with a gateway somewhere along it when asked.
function streetWall(m, x, y, w, rand, gate) {
  if (w < 2) return;
  const gx = gate ? x + 1 + Math.floor(rand() * Math.max(1, w - 3)) : -99; // a 2-tile gateway
  let run = null;
  for (let tx = x; tx <= x + w; tx++) {
    const i = y * m.w + tx;
    const ok = tx < x + w && (tx < gx || tx > gx + 1) && m.bld[i] < 0 && !(m.reserve[i] & 16) && m.tiles[i] !== T.ROAD && m.tiles[i] !== T.BUILDING;
    if (ok) { m.tiles[i] = T.WALL; if (run) run.tw++; else run = { tx, ty: y, tw: 1 }; continue; }
    if (run) { m.brickWalls.push(run); run = null; }
  }
}
// A gap in a long frontage: a narrow paved passage between the buildings, or a yard behind a
// brick wall (with a gateway) - so the street side stays a continuous run of brick and storefronts.
function walledGap(m, row, x, w, rand) {
  const y0 = row.y, h = row.h;
  if (w <= 3) { m.fill(x, y0, w, h, T.PLAZA); addProp(m, rand() < 0.5 ? 'dump_g' : 'dump_b', (x + w / 2) * TILE, (y0 + 2) * TILE, 16); return; }
  m.fill(x, y0, w, h, T.LOT);
  const pool = ['pallet', 'pallet_b', 'drum', 'dump_g', 'dump_b', 'tires', 'planks'];
  for (let k = 0; k < Math.max(1, (w * h) / 40); k++) {
    const t = pool[Math.floor(rand() * pool.length)];
    addProp(m, t, (x + 1 + rand() * (w - 2)) * TILE, (y0 + 1 + rand() * Math.max(1, h - 4)) * TILE, t.startsWith('dump') ? 16 : 10);
  }
  streetWall(m, x, row.face === 'S' ? y0 + h - 1 : y0, w, rand, w >= 5);
}
const HOME_STYLES = new Set(['houses', 'luxury', 'beach']);
function fillerInner(m, row, x, w, st, rand, backLot = false) {
  const x0 = x, y0 = row.y, h = row.h;
  // (behind a house on the winding drives, its garden. World v3: behind every house, its garden - a plain roof block
  // there stood right behind the house, the house's roof drawn over it and its own over the next row's front: the owner,
  // 2026-10-23, "The way some buildings overlap each other doesn't look very good". Only a house's: behind a beach
  // town's diners and stores on its main street the back block stays - Sandpiper Bay's were all gardens, more asphalt
  // than building - test/world3towns.test.js)
  const garden = backLot && (DRIVE_HOUSES[row.d] || (WD && row.house && HOME_STYLES.has(DISTRICTS[row.d].style)));
  if (st.roof && w >= 4 && h >= 4 && !garden && rand() < (backLot ? Math.max(st.roof, 0.7) : st.roof)) { roofBuilding(m, row, x0, y0, w, h, st, rand); return; }
  let kind = garden && WD ? 'park' : w >= 5 && (st.filler === 'parking' || st.filler === 'yard' || (st.filler === 'plaza' && rand() < 0.4)) ? 'parking' : st.filler;
  if (backLot && kind === 'parking' && h < 4) kind = st.filler === 'parking' ? 'plaza' : st.filler;
  if (backLot && st.filler === 'yard' && rand() < 0.5 && h >= 4) kind = 'parking';
  if (kind === 'parking') {
    m.fill(x0, y0, w, h, T.LOT);
    // stalls along the road-side edge, cars nose-in
    const sy = row.face === 'S' ? y0 + h - 2 : y0 + 2;
    if (h < 4) return;
    for (let sx = x0 + 1; sx + 2 <= x0 + w; sx += 2) {
      m.parking.push({ x: (sx + 1) * TILE, y: sy * TILE, a: row.face === 'S' ? -Math.PI / 2 : Math.PI / 2 });
      m.stalls.push({ x: sx * TILE, y: (sy - 2) * TILE, w: 2 * TILE, h: 4 * TILE });
    }
    if (h >= 9) for (let sx = x0 + 1; sx + 2 <= x0 + w; sx += 2) {
      const yy = row.face === 'S' ? y0 + 2 : y0 + h - 2;
      m.parking.push({ x: (sx + 1) * TILE, y: yy * TILE, a: row.face === 'S' ? Math.PI / 2 : -Math.PI / 2 });
      m.stalls.push({ x: sx * TILE, y: (yy - 2) * TILE, w: 2 * TILE, h: 4 * TILE });
    }
    return;
  }
  if (kind === 'yard') {
    m.fill(x0, y0, w, h, T.LOT);
    const pool = ['pallet', 'pallet_b', 'drum', 'spool', 'pipes', 'dump_g', 'dump_b', 'tires', 'lumber', 'planks'];
    for (let k = 0; k < Math.max(1, (w * h) / 30); k++) {
      const px = (x0 + 1 + rand() * (w - 2)) * TILE, py = (y0 + 1 + rand() * (h - 2)) * TILE;
      const t = pool[Math.floor(rand() * pool.length)];
      addProp(m, t, px, py, t.startsWith('dump') ? 16 : 10);
    }
    return;
  }
  if (kind === 'plaza') {
    m.fill(x0, y0, w, h, T.PLAZA);
    const cx = (x0 + w / 2) * TILE, cy = (y0 + h / 2) * TILE;
    if (w >= 5 && h >= 5 && rand() < 0.5) addProp(m, 'fountain', cx, cy, 36);
    else addProp(m, rand() < 0.5 ? 'flowers_big' : 'planter_fl', cx, cy, 14);
    for (let k = 0; k < 3; k++) addProp(m, ['bench_a', 'bench_m', 'potted', 'trashcan', 'umbrella_r', 'umbrella_b'][Math.floor(rand() * 6)], (x0 + 0.8 + rand() * (w - 1.6)) * TILE, (y0 + 0.8 + rand() * (h - 1.6)) * TILE, 0);
    return;
  }
  // park / greenery
  m.fill(x0, y0, w, h, T.GRASS);
  for (let k = 0; k < Math.max(1, (w * h) / 18); k++) {
    const t = ['tree_a', 'tree_b', 'shrub_a', 'shrub_b', 'bush_c', 'flowers_a'][Math.floor(rand() * 6)];
    addProp(m, t, (x0 + 0.7 + rand() * (w - 1.4)) * TILE, (y0 + 0.7 + rand() * (h - 1.4)) * TILE, t.startsWith('tree') ? 12 : 0);
  }
}

function buildPark(m, b, rand, info) {
  const { ix, iy, iw, ih } = b;
  m.fill(ix, iy, iw, ih, T.GRASS);
  const cx = ix + Math.floor(iw / 2), cy = iy + Math.floor(ih / 2);
  // cross paths, a plaza with a fountain, a ring path
  m.fill(ix, cy - 1, iw, 2, T.PLAZA);
  m.fill(cx - 1, iy, 2, ih, T.PLAZA);
  for (let x = ix + 4; x < ix + iw - 4; x++) { m.set(x, iy + 4, T.PLAZA); m.set(x, iy + ih - 5, T.PLAZA); }
  for (let y = iy + 4; y < iy + ih - 4; y++) { m.set(ix + 4, y, T.PLAZA); m.set(ix + iw - 5, y, T.PLAZA); }
  m.fill(cx - 4, cy - 4, 8, 8, T.PLAZA);
  addProp(m, 'fountain', cx * TILE, cy * TILE, 36);
  for (const [dx, dy] of [[-5, -2.5], [5, -2.5], [-5, 2.5], [5, 2.5]]) addProp(m, 'pbench', (cx + dx) * TILE, (cy + dy) * TILE, 0);
  if (info.pond) {
    // duck pond in the north-east quarter (fishable)
    const px = cx + Math.floor(iw / 4), py = cy - Math.floor(ih / 4), rx = Math.floor(iw / 6), ry = Math.floor(ih / 7);
    for (let y = py - ry; y <= py + ry; y++) for (let x = px - rx; x <= px + rx; x++) {
      const k = ((x - px) / rx) ** 2 + ((y - py) / ry) ** 2;
      if (k <= 1 && m.tileAt(x, y) === T.GRASS) m.set(x, y, k < 0.45 ? T.DEEP : T.WATER);
    }
  }
  // a pitch in the park's south half (soccer mini-game): half as long again as it's wide, in the middle (it ran the
  // half's whole length - Westport Stadium's 91 x 36; the owner, 10-16: "Soccer fields are far too long: make them
  // normal size")
  let pitch = null;
  if (info.pitch) {
    const y0 = cy + 6, y1 = iy + ih - 6, len = Math.min(iw - 13, Math.round((y1 - y0) * PITCH_LONG)), x0 = cx - Math.floor(len / 2);
    pitch = { x0, y0, x1: x0 + len, y1 };
    m.fill(pitch.x0 - 1, pitch.y0 - 1, pitch.x1 - pitch.x0 + 2, pitch.y1 - pitch.y0 + 2, T.GRASS);
    m.venues.push({ id: m.venues.length, kind: 'soccer', name: `${info.label} Soccer Field`, rect: { x: pitch.x0 * TILE, y: pitch.y0 * TILE, w: (pitch.x1 - pitch.x0) * TILE, h: (pitch.y1 - pitch.y0) * TILE }, goalW: 5 * TILE });
  }
  const onPitch = (tx, ty) => pitch && tx >= pitch.x0 - 2 && tx <= pitch.x1 + 1 && ty >= pitch.y0 - 2 && ty <= pitch.y1 + 1;
  for (let k = 0; k < (iw * ih) / 12; k++) {
    const tx = ix + 1 + Math.floor(rand() * (iw - 2)), ty = iy + 1 + Math.floor(rand() * (ih - 2));
    if (m.tileAt(tx, ty) !== T.GRASS || onPitch(tx, ty)) continue;
    const t = ['tree_a', 'tree_b', 'tree_a', 'tree_b', 'shrub_a', 'flowers_a', 'flowers_big', 'mosaic'][Math.floor(rand() * 8)];
    addProp(m, t, (tx + 0.5) * TILE, (ty + 0.5) * TILE, t.startsWith('tree') ? 12 : 0);
  }
  for (let x = ix + 6; x < ix + iw - 6; x += 9) { addProp(m, 'lamp', (x + 0.5) * TILE, (iy + 4.5) * TILE); if (!onPitch(x, iy + ih - 5)) addProp(m, 'lamp', (x + 0.5) * TILE, (iy + ih - 4.5) * TILE); }
  m.pois.push({ id: m.pois.length, kind: 'delivery', label: info.label, x: cx * TILE, y: (cy + 4.5) * TILE, r: 48 });
}

// What a handcrafted district's plan builds with (World v3: shared/world3-hand.js has the rest - the building maker
// and the composers - out of the page's generator code)
function handApi(seed) {
  // (mansion: the Hilltop Mansion's walled lot, its north edge on a street - a handcrafted Bayside Heights places it: shared/world3-bayside.js)
  return { seed, addProp, streetWall, mansion: (m, x, y) => { m.garages ||= []; m.mansions ||= []; mansion(m, mulberry32(seed ^ 0x6d61), x, y); return m.mansions[m.mansions.length - 1]; }, MANSION_SIZE };
}

function addProp(m, t, x, y, solidR = 0, extra = null) {
  const p = { t, x, y };
  if (extra) Object.assign(p, extra);
  m.props.push(p);
  if (t === 'lamp' && !solidR) solidR = 5; // lamp posts are solid poles (and can be knocked down)
  if (solidR > 0) { const e = m.addSolidProp(x, y, solidR); e.pi = m.props.length - 1; e.brk = BREAKABLE.has(t); m.propSolid.set(e.pi, e); }
  if (t === 'lamp') m.lamps.push(p);
  if (t === 'qpipe') qpipeSolids(m, p);
  return p;
}
// A quarter pipe (the owner, b1c: "you can just walk through the quarter pipe in the skatepark"): its deck and the tall
// part of its curve are solid - two rows of posts across its width, out to where the face is ~4 px high; the low toe in
// front of them is open (walked onto, a little up it: client/skate.js rampAt). A rider going up the face passes over
// them (shared/physics.js: a board in a quarter pipe's air skips the props - shared/skate.js airK 2). (Its art:
// client/art2/props-park.js skateQuarter, 48 px deep, centred on the prop.)
export function qpipeSolids(m, p) {
  const w = p.w || 128, r = 9, n = Math.ceil((w - 2 * r) / 12);
  for (const dy of [-15, -6]) for (let k = 0; k <= n; k++) m.addSolidProp(Math.round(p.x - w / 2 + r + (w - 2 * r) * k / n), Math.round(p.y + dy), r).qp = 1;
}

// Point every lamp's arm at the nearest road so the head hangs over the street.
function aimLamps(m) {
  for (const l of m.lamps) {
    if (l.wall || l.hx !== undefined) continue; // aimed already (alley wall lamps, painted lamps)
    const tx = Math.floor(l.x / TILE), ty = Math.floor(l.y / TILE);
    let best = null, bd = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const t = m.tileAt(tx + dx, ty + dy);
      if (t !== T.ROAD && t !== T.BRIDGE) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = [dx, dy]; }
    }
    l.a = best ? Math.atan2(best[1], best[0]) : -Math.PI / 2;
  }
}

// ---------------------------------------------------------------------------
// Shores: promenades with palms and lamps, beaches with umbrellas, the harbor's piers and
// berths, the public fishing pier.
function buildWaterfronts(m, rand) {
  const W = m.w, H = m.h;
  for (let ty = 2; ty < H - 2; ty += 3) for (let tx = 2; tx < W - 2; tx += 3) {
    const i = ty * W + tx;
    if (!(m.reserve[i] & 4)) continue;
    if (OPTS?.handAt?.(tx, ty)) continue;   // (a handcrafted district dresses its own shore: shared/world3-hand.js)
    const t = m.tiles[i];
    let nearRoad = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = m.tileAt(tx + dx, ty + dy); if (q === T.ROAD || q === T.BRIDGE) nearRoad = true; }
    if (nearRoad || m.reserve[i] & 3) continue;
    const st = DISTRICTS[m.dist[i]].style;
    const h = hash2(LX(tx), LY(ty), 91);
    const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
    if (st === 'harbor' || st === 'industrial' || st === 'factory') { if (h < 0.18) addProp(m, ['pallet', 'drum', 'spool', 'pallet_b', 'dump_b', 'pipes'][Math.floor(h * 33) % 6], x, y, 10); }
    else if (t === T.SAND) { if (h < 0.06) addProp(m, ['palm_a', 'palm_b', 'palm_c', 'palm_d'][Math.floor(h * 66) % 4], x, y, 10); else if (h > 0.95) addProp(m, ['umbrella_r', 'umbrella_y', 'umbrella_b', 'umbrella_g'][Math.floor(h * 400) % 4], x, y, 0); }
    else if (t === T.PLAZA) { if (h < 0.14) addProp(m, ['palm_a', 'palm_b', 'bench_m', 'palm_c', 'planter_sq'][Math.floor(h * 35) % 5], x, y, h < 0.08 ? 10 : 0); else if (h > 0.94) addProp(m, 'lamp', x, y); }
    else if (h < 0.16) addProp(m, h < 0.1 ? 'tree_b' : 'shrub_a', x, y, h < 0.1 ? 12 : 0);
  }
  // seawalls: where a paved shore meets the water the renderer draws a wall; remember those runs
  m.seawall = [];
  // Harbor piers: out from the quays into the bay, boats berthed alongside
  const piers = [];
  const perD = new Map();
  for (let ty = 2; ty < H - 2; ty += 2) for (let tx = 2; tx < W - 2; tx += 2) {
    const i = ty * W + tx;
    const dd = m.dist[i];
    if ((DISTRICTS[dd].style !== 'harbor' && dd !== 3) || (perD.get(dd) || 0) >= 5 || !(m.reserve[i] & 4) || m.reserve[i] & 3 || OPTS?.handAt?.(tx, ty)) continue;   // (a handcrafted harbour lays its own piers)
    if (piers.some((p) => Math.abs(p.tx - tx) + Math.abs(p.ty - ty) < 18)) continue;
    for (const [dx, dy] of [[-1, 0], [0, 1], [1, 0], [0, -1]]) {
      if (!isWater(m.tileAt(tx + dx, ty + dy))) continue;
      let k = 1; while (k < 24 && isWater(m.tileAt(tx + dx * k, ty + dy * k)) && !m.river[(ty + dy * k) * W + tx + dx * k]) k++;
      if (k < 20) continue;
      const tip = jetty(m, tx, ty, dx, dy, 13);
      piers.push({ tx, ty });
      perD.set(dd, (perD.get(dd) || 0) + 1);
      addProp(m, 'lamp', (tip.x + 0.5) * TILE, (tip.y + 0.5) * TILE);
      const px = -dy, py = dx; // either side of the pier
      for (const sd of [-1, 1]) m.marina.push({ x: (tip.x - dx * 4 + px * sd * 2.6 + 0.5) * TILE, y: (tip.y - dy * 4 + py * sd * 2.6 + 0.5) * TILE, a: Math.atan2(dy, dx) });
      break;
    }
  }
  // Sunset Beach: the public fishing pier straight out to sea, plus the volleyball court
  let pier = null;
  for (let ty = PY(470); ty < PY(600) && !pier; ty += 2) for (let tx = PX(560); tx < PX(640); tx++) {
    const i = ty * W + tx;
    if (m.dist[i] === 10 && m.tiles[i] === T.SAND && isWater(m.tileAt(tx - 1, ty)) && isWater(m.tileAt(tx - 10, ty))) { pier = { tx, ty }; break; }
  }
  if (pier) {
    m.fill(pier.tx - 18, pier.ty, 20, 3, T.DOCK);
    m.fill(pier.tx - 21, pier.ty - 3, 4, 9, T.DOCK);
    for (let y = pier.ty; y < pier.ty + 3; y++) for (let x = pier.tx - 18; x < pier.tx + 2; x++) if (!isWater(m.tileAt(x, y)) && m.tileAt(x, y) !== T.DOCK) m.set(x, y, T.DOCK);
    addProp(m, 'lamp', (pier.tx - 19.5) * TILE, (pier.ty + 1.5) * TILE);
    m.marina.push({ x: (pier.tx - 14) * TILE, y: (pier.ty - 1.6) * TILE, a: Math.PI });
    m.publicPier = { x: pier.tx * TILE, y: (pier.ty + 1.5) * TILE };
    m.dropSites.push({ x: (pier.tx - 19) * TILE, y: (pier.ty + 1.5) * TILE, name: 'the end of the public pier' });
  }
  // a beach volleyball court on the widest sand
  let court = null;
  for (let ty = PY(440); ty < PY(620) && !court; ty += 2) for (let tx = PX(566); tx < PX(640); tx += 2) {
    let ok = true;
    for (let y = ty - 2; y < ty + 10 && ok; y++) for (let x = tx - 2; x < tx + 18; x++) { const i = y * W + x; if (m.tiles[i] !== T.SAND || m.dist[i] !== 10) { ok = false; break; } }
    if (ok) court = [tx, ty];
  }
  if (court) volleyCourt(m, 'Sunset Beach Volleyball', court[0], court[1], 16, 8);
  void rand;
}

// Dry Creek: crop fields either side of the railway, the farm co-op on the farm road, woods.
const FARM_FIELDS = [[1056, 548, 30, 40], [1100, 548, 34, 40], [1056, 594, 32, 40], [1100, 594, 34, 46], [1160, 560, 40, 30], [1146, 600, 50, 34], [1060, 640, 26, 36]];
// (World v3's gulf places, docs/WORLD-V3.md 8.5: a spot of today's world placed, whole tiles - the fields, the farm
// stands, the estates, the scene spots, the airports, the country sites; and the concept picture's terrain class at a
// placed tile, read back through the placement)
const PTX = (x) => (PL ? Math.round(PX(x)) : x), PTY = (y) => (PL ? Math.round(PY(y)) : y);
const clsAt = (cls, cw, tx, ty) => (WD ? WD.cls(tx, ty, (x, y) => terrainAt(cls, cw, x, y)) : PL ? terrainAt(cls, cw, Math.floor(IX(tx)), Math.floor(IY(ty))) : terrainAt(cls, cw, tx, ty));
// An airport where it is built: today's, or placed - each part keeps its size. On a smaller place (scale < 1: the v3
// airport, 0.65) a runway, a terminal and hangars can't shrink: the layout keeps today's spacing across (the runway,
// the taxiway, the apron, the terminal, the planes, the hangars side by side, from the runway's placed corner) and is
// shorter along the runway: the runway and the taxiway by the scale, the apron as deep as its planes need, the hangars
// in a row under it (buildAirports keeps those that stand on the land)
function airportPlan(A) {
  if (!PL || OPTS?.airports) return A;   // (opts.airports: placed already)
  pin(A.runway[0], A.runway[1]);   // (the world build: the airport's piece - callers unpin)
  if (PL.s >= 1) {
    const P = ([x, y, w, h]) => [PTX(x), PTY(y), w, h];
    return { ...A, runway: P(A.runway), taxi: P(A.taxi), apron: P(A.apron), terminal: P(A.terminal), hangars: A.hangars.map(P), planes: A.planes.map(([x, y]) => [PX(x), PY(y)]), poiAt: [PX(A.poiAt[0]), PY(A.poiAt[1])] };
  }
  const ox = PTX(A.runway[0]) - A.runway[0], oy = PTY(A.runway[1]) - A.runway[1], R = ([x, y, w, h]) => [x + ox, y + oy, w, h];
  const runway = R(A.runway), taxi = R(A.taxi), apron = R(A.apron);
  runway[3] = Math.round(A.runway[3] * PL.s); taxi[3] = Math.round(A.taxi[3] * PL.s);
  apron[3] = Math.max(Math.round(A.apron[3] * PL.s), ...A.planes.map(([, y]) => y - A.apron[1] + 12), A.terminal[1] + A.terminal[3] - A.apron[1] + 8);
  const hy = apron[1] + apron[3] + (A.hangars.length ? A.hangars[0][1] - A.apron[1] - A.apron[3] : 0);
  return { ...A, runway, taxi, apron, terminal: R(A.terminal), hangars: A.hangars.map((h) => [h[0] + ox, hy, h[2], h[3]]), planes: A.planes.map(([x, y]) => [x + ox, y + oy]), poiAt: [A.poiAt[0] + ox, A.poiAt[1] + oy] };
}
// open country (the woods, hills, desert, farmland and the airfields), not town
function wildAt(m, tx, ty) {
  const d = DISTRICTS[m.dist[ty * m.w + tx]];
  return !!d && WILD_STYLES.has(d.style) && d.style !== 'water';
}
function buildFarm(m, rand) {
  const W = m.w, H = m.h;
  const fields = FARM_FIELDS;
  for (const [fx, fy, fw, fh] of fields) {
    let n = 0;
    for (let y = fy; y < fy + fh; y++) for (let x = fx; x < fx + fw; x++) {
      const i = y * W + x;
      if (m.zone[i] === Z.EAST && (m.tiles[i] === T.GRASS || m.tiles[i] === T.DIRT || m.tiles[i] === T.SAND) && !m.reserve[i] && m.distSea[i] > 6 * 4) { m.tiles[i] = T.FIELD; n++; }
    }
    if (n > 200) m.fields.push({ x: fx * TILE, y: fy * TILE, w: fw * TILE, h: fh * TILE });
  }
  if (!WD) {   // (the world build: Dry Creek is none of its places)
    const pf = PREFABS.house2;
    // beside the Desert Highway, its yard to the west and its drive north to a road (off the highway itself: offTheRoad)
    // (and clear of the Dry Creek farmhouses still to come: buildEstates)
    const [fx, fy] = (offTheRoad(m, 1157, 534, pf.tw + 4, pf.th, (X, Y) => roadAhead(m, X + 6, 2, Y - 2, -1), 40, (X, Y) => !nearDryCreek(X, Y, pf.tw + 4, pf.th, 4)) || [1157, 534]).map((v, k) => v + (k ? 0 : 3));
    m.fill(fx - 4, fy - 1, pf.tw + 8, pf.th + 2, T.DIRT);
    const row = { d: 9, x: fx, y: fy, w: pf.tw, h: pf.th, face: 'N' };
    placePrefab(m, row, 'house2', fx, { biz: ['farm'], names: ['Dry Creek Farm Co-op'] }, rand);
    driveway(m, fx + 3, 2, fy - 2, -1);
    const farm = m.pois.find((p) => p.kind === 'farm');
    farm.cargoPad = { x: (fx - 2.5) * TILE, y: (fy + 3) * TILE };
    // the drop site out in the boonies, and woods
    m.dropSites.push({ x: 1176 * TILE, y: 760 * TILE, name: 'the Dry Creek boonies' });
  }
  if (WD?.farm) WD.farm(m, rand, { FARM_FIELDS, DRY_CREEK_ESTATES, PREFABS, placePrefab, driveway, offTheRoad, roadAhead, roadBeside, estateHouse });   // (World v3: Dry Creek's farm in the valley - world3-wild.js wildFarm3)
  // Cedar Farms: fields between the section roads and a market stand that takes harvests
  for (const [fx1, fy1, fw, fh] of FIELDS) {
    pin(fx1, fy1);
    const fx2 = PTX(fx1), fy2 = PTY(fy1);   // (placed: World v3's gulf places)
    let n = 0;
    for (let y = fy2; y < fy2 + fh; y++) for (let x = fx2; x < fx2 + fw; x++) {
      const i = y * W + x;
      if (m.dist[i] === 38 && (m.tiles[i] === T.GRASS || m.tiles[i] === T.DIRT || m.tiles[i] === T.SAND) && !m.reserve[i] && !m.lake[i]) { m.tiles[i] = T.FIELD; n++; }
    }
    if (n > 200) m.fields.push({ x: fx2 * TILE, y: fy2 * TILE, w: fw * TILE, h: fh * TILE });
  }
  for (const [sx1, sy1, name, south] of FARM_STANDS) {
    pin(sx1, sy1);
    const sx = PTX(sx1), sy = PTY(sy1);
    if (PL && (!m.inside(sx, sy) || !m.land[sy * W + sx])) continue;   // (placed: built by the place it stands on)
    // the farmstead from the concept painting: farmhouse, barn, silos, paddock
    const pf2 = PREFABS.farmstead || PREFABS.house2, key = PREFABS.farmstead ? 'farmstead' : 'house2';
    clearArea(m, sx, sy, pf2.tw, pf2.th);
    m.fill(sx, sy, pf2.tw, pf2.th, T.DIRT);
    placePrefab(m, { d: m.dist[sy * W + sx], x: sx, y: sy, w: pf2.tw, h: pf2.th, face: south ? 'S' : 'N' }, key, sx, { biz: ['farm'], names: [name] }, rand);
    const st = m.pois.filter((p) => p.kind === 'farm').pop();
    st.cargoPad = { x: (sx + 3) * TILE, y: (south ? sy + pf2.th - 1.5 : sy + 1.5) * TILE };
  }
}

// Out at the end of the dirt tracks: a cabin for sale in the woods and hills, a homestead
// shack in the desert, a lighthouse on Lighthouse Rock. Gives every track somewhere to go.
function buildOutposts(m, rand) {
  const W = m.w, H = m.h;
  const free = (x, y, w, h) => {
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) {
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
      const i = ty * W + tx, t = m.tiles[i];
      if (!m.land[i] || m.lake[i] || m.reserve[i] || t === T.ROAD || t === T.BRIDGE || t === T.BUILDING || t === T.WATER || t === T.DEEP || t === T.FIELD || t === T.LOT) return false;
    }
    return true;
  };
  let cabins = 0;
  for (const n of m.nodes) {
    if (n.lvl !== 0 || n.edges.length !== 1) continue;
    const e = m.edges[n.edges[0]];
    if (e.kind !== 'dirt' || e.culdesac) continue;
    const tx = Math.floor(n.x / TILE), ty = Math.floor(n.y / TILE);
    if ((m.countrySites || []).some((s) => tx > s.x - 8 && tx < s.x + s.w + 8 && ty > s.y - 8 && ty < s.y + s.h + 8)) continue;
    const st = DISTRICTS[m.dist[ty * W + tx]].style;
    const desert = st === 'desert' || (m.terrainCls && clsAt(m.terrainCls.cls, m.terrainCls.cw, tx, ty) === 3);
    const key = desert ? 'shack' : cabins % 2 ? 'house3' : 'house1';
    const pf = PREFABS[key];
    if (!pf) continue;
    // the lot beside the end of the track, its front facing it
    const spots = [[tx - (pf.tw >> 1), ty - pf.th - 1, true], [tx - (pf.tw >> 1), ty + 2, false], [tx + 2, ty - (pf.th >> 1), true], [tx - pf.tw - 2, ty - (pf.th >> 1), true]];
    // (and not on the side the track comes in from: its own pavement may only reach the lot right by its end)
    const ownClear = (x, y, w, h) => {
      const X0 = x * TILE - 8, Y0 = y * TILE - 8, X1 = (x + w) * TILE + 8, Y1 = (y + h) * TILE + 8;
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1], b = e.pts[i], k = Math.max(1, Math.ceil((Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 8));
        for (let j = 0; j <= k; j++) {
          const px = a.x + ((b.x - a.x) * j) / k, py = a.y + ((b.y - a.y) * j) / k;
          if ((px - n.x) * (px - n.x) + (py - n.y) * (py - n.y) < 80 * 80) continue;
          if (px > X0 && px < X1 && py > Y0 && py < Y1) return false;
        }
      }
      return true;
    };
    // (a little further out too, where the nearest lots are crossed)
    for (const k of [2, 4]) spots.push([tx - (pf.tw >> 1), ty - pf.th - 1 - k, true], [tx - (pf.tw >> 1), ty + 2 + k, false], [tx + 2 + k, ty - (pf.th >> 1), true], [tx - pf.tw - 2 - k, ty - (pf.th >> 1), true]);
    // (and clear of what the country sites build round themselves later: their keep boxes, countryside.js)
    const kept = (x, y, w, h) => (m.countrySites || []).some((q) => q.keep && x < q.x + q.keep[2] && x + w > q.x + q.keep[0] && y < q.y + q.keep[3] && y + h > q.y + q.keep[1]);
    const spot = spots.find(([x, y]) => free(x - 1, y - 1, pf.tw + (desert ? 2 : 6), pf.th + 2) && !roadCrosses(m, x, y, pf.tw + (desert ? 0 : 3), pf.th, 0, e.id) && ownClear(x, y, pf.tw, pf.th) && !kept(x - 1, y - 1, pf.tw + 2, pf.th + 2));
    if (!spot) continue;
    const [x, y, south] = spot;
    m.fill(x - 1, y - 1, pf.tw + (desert ? 2 : 6), pf.th + 2, desert ? T.DIRT : T.GRASS);
    if (desert) {
      placePrefab(m, { d: m.dist[ty * W + tx], x, y, w: pf.tw, h: pf.th, face: south ? 'S' : 'N' }, key, x, null, rand);
      for (const [dx, dy, t] of [[-2, 2, 'drum'], [pf.tw + 1, 3, 'tires'], [pf.tw + 1, pf.th - 2, 'pallet']]) addProp(m, t, (x + dx) * TILE, (y + dy) * TILE, 10);
    } else {
      estateHouse(m, rand, 'cottage', key, x, y, south);
      cabins++;
    }
    for (let k = 0; k < Math.min(6, Math.abs(Math.round((south ? y + pf.th : y) - ty))); k++) m.set(tx, south ? ty - 1 - k : ty + 1 + k, T.DIRT); // the track runs up to the door
  }
  // the lighthouse on its rock off the north-west coast
  const comp = m.compLab[70 * W + 300];
  if (comp >= 0) {
    const [x0, y0, x1, y1] = m.comps[comp].box;
    const cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2);
    m.fill(cx - 6, cy - 6, 12, 12, T.PLAZA);
    simpleBuilding(m, cx - 2, cy - 2, 5, 5, 'Lighthouse', 'lighthouse', m.dist[cy * W + cx], 'tile', { x: (cx + 0.5) * TILE, y: (cy + 3.4) * TILE, text: 'Lighthouse' });
    addProp(m, 'lamp', (cx + 4.5) * TILE, (cy + 4.5) * TILE);
    jetty(m, cx, cy + 6, 0, 1, 6);
  }
}

// Airports: the runway, taxiway and apron, the terminal and hangars, aircraft on the stands.
// Islands raised from open sea in the shape of a painting's mask, in the clearest water nearest
// their spot (a margin of sea all round). The jetty stays water underneath (it becomes planks
// later); everything else in the mask is land.
const PARADISE_D = 45;
function raiseSceneIslands(m, land) {
  m.sceneIslands = [];
  const W = m.w, H = m.h;
  for (const si of SCENE_ISLANDS) {
    const mk = SCENE_MASKS[si.key];
    if (!mk) continue;
    const M = 10;
    const sat = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sat[(y + 1) * (W + 1) + x + 1] = land[y * W + x] + sat[y * (W + 1) + x + 1] + sat[(y + 1) * (W + 1) + x] - sat[y * (W + 1) + x];
    const landIn = (x, y, w, h) => sat[(y + h) * (W + 1) + x + w] - sat[y * (W + 1) + x + w] - sat[(y + h) * (W + 1) + x] + sat[y * (W + 1) + x];
    let best = null, bd = Infinity;
    for (let y = M; y + mk.h + M < H; y += 2) for (let x = M; x + mk.w + M < W; x += 2) {
      if (landIn(x - M, y - M, mk.w + 2 * M, mk.h + 2 * M)) continue;
      const d = Math.hypot(x + mk.w / 2 - si.near[0], y + mk.h / 2 - si.near[1]);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    if (!best) continue;
    for (let ty = 0; ty < mk.h; ty++) for (let tx = 0; tx < mk.w; tx++) {
      const c = mk.rows[ty][tx];
      land[(best.y + ty) * W + best.x + tx] = c === '.' || c === 'd' ? 0 : 1;
    }
    m.sceneIslands.push({ key: si.key, name: si.name, x: best.x, y: best.y, w: mk.w, h: mk.h });
  }
}

// Whole scene paintings from the concepts (a golf course...) on open wild ground: the biggest
// clear stretch of the district nearest the preferred spot - all land, no roads, buildings,
// fields or lakes - kept free of the scattered wild trees and rocks.
// ---- boat docks ----------------------------------------------------------------------------------
// Homes near open water get a private pier with a covered boat slip (their boat garage); a few
// beaches, the harbor and the bigger lakes get a rental dock (a kiosk, a pier, boats for hire).
const LAUNCH_LAND = new Set([T.GRASS, T.SAND, T.DIRT, T.PLAZA, T.LOT, T.SIDEWALK]);
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const WATERFRONT_MAX = 14;
const tileIdx = (m, tx, ty) => (m.inside(tx, ty) ? ty * m.w + tx : -1);

// A shore tile near (cx, cy) with a straight run of open water ahead: nothing over it (no road or
// rail bridge, no highway deck) and wide enough for a pier with a slip on one side.
function findLaunch(m, cx, cy, R, run, used, half = 3, clear = 0) {   // (clear: no planks within that many tiles either side - a hire's berths)
  let best = null, bd = Infinity;
  for (let ty = cy - R; ty <= cy + R; ty++) for (let tx = cx - R; tx <= cx + R; tx++) {
    const i = tileIdx(m, tx, ty);
    if (i < 0 || !LAUNCH_LAND.has(m.tiles[i]) || m.reserve[i] & 11 || m.deck[i]) continue;
    const d0 = Math.hypot(tx - cx, ty - cy);
    if (d0 > R || d0 >= bd) continue;
    if (used.some((u) => Math.abs(u.tx - tx) + Math.abs(u.ty - ty) < 16)) continue;
    for (const [dx, dy] of DIRS4) {
      const px = -dy, py = dx;
      // the tile behind is land too, so the pier starts from a real shore
      const back = tileIdx(m, tx - dx, ty - dy);
      if (back < 0 || isWater(m.tiles[back]) || m.tiles[back] === T.BRIDGE) continue;
      let ok = true;
      for (let k = 1; k <= run && ok; k++) for (let o = -half; o <= half; o++) {
        const j = tileIdx(m, tx + dx * k + px * o, ty + dy * k + py * o);
        if (j < 0 || !isWater(m.tiles[j]) || m.reserve[j] & 2 || m.deck[j]) { ok = false; break; }
      }
      // (a hire pier's berths clear of the piers already there: World v3's Harbor hire went in a tile off a finger pier,
      // its boats on the planks)
      for (let k = 0; k <= run && ok && clear; k++) for (let o = -clear; o <= clear; o++) { const j = tileIdx(m, tx + dx * k + px * o, ty + dy * k + py * o); if (j >= 0 && (m.tiles[j] === T.DOCK || m.tiles[j] === T.BRIDGE)) { ok = false; break; } }
      if (!ok) continue;
      best = { tx, ty, dx, dy };
      bd = d0;
      break;
    }
  }
  return best;
}

// Lay a 2-wide pier `len` tiles out from the launch tile. side: which side the berths are on
// (+1 / -1 along the perpendicular); the pier itself takes the launch line and the other side.
function layPier(m, L, len, side) {
  const { tx, ty, dx, dy } = L;
  const px = -dy, py = dx;
  for (let k = 0; k <= len; k++) for (const o of [0, -side]) {
    const x = tx + dx * k + px * o, y = ty + dy * k + py * o;
    if (k === 0 || isWater(m.tileAt(x, y))) m.set(x, y, T.DOCK);
  }
}
// World position of a berth beside a pier: k tiles out, 1.5 tiles off the pier line on `side`.
function berth(L, k, side) {
  const px = -L.dy, py = L.dx;
  return { x: (L.tx + 0.5 + L.dx * k + px * 1.5 * side) * TILE, y: (L.ty + 0.5 + L.dy * k + py * 1.5 * side) * TILE, a: Math.atan2(L.dy, L.dx) };
}

function buildBoatDocks(m) {
  m.boathouses = [];
  m.rentals = [];
  const used = [];
  // --- waterfront homes: a private pier and a covered slip ---------------------------------------
  const cands = m.homes.filter((h) => !h.gone && h.kind !== 'apartment')
    .map((h) => ({ h, L: findLaunch(m, Math.floor(h.x / TILE), Math.floor(h.y / TILE), 28, 9, used) }))
    .filter((c) => c.L)
    .sort((a, b) => Math.hypot(a.L.tx * TILE - a.h.x, a.L.ty * TILE - a.h.y) - Math.hypot(b.L.tx * TILE - b.h.x, b.L.ty * TILE - b.h.y));
  for (const { h } of cands) {
    if (m.homes.filter((q) => q.dock).length >= WATERFRONT_MAX) break;
    // re-check: an earlier pier may have taken this stretch of shore
    const L = findLaunch(m, Math.floor(h.x / TILE), Math.floor(h.y / TILE), 28, 9, used);
    if (!L) continue;
    used.push(L);
    const side = (LX(L.tx) + LY(L.ty)) % 2 ? 1 : -1;
    layPier(m, L, 6, side);
    const px = -L.dy, py = L.dx;
    // the boathouse: a roofed slip two tiles wide, four long, beside the pier
    const a = { x: L.tx + L.dx * 1 + px * side, y: L.ty + L.dy * 1 + py * side };
    const b = { x: L.tx + L.dx * 4 + px * 2 * side, y: L.ty + L.dy * 4 + py * 2 * side };
    m.boathouses.push({ home: h.id, tx: Math.min(a.x, b.x), ty: Math.min(a.y, b.y), tw: Math.abs(b.x - a.x) + 1, th: Math.abs(b.y - a.y) + 1, dx: L.dx, dy: L.dy });
    h.dock = berth(L, 2.5, side);
    h.dock.walk = { x: (L.tx + 0.5 - L.dx * 0.2) * TILE, y: (L.ty + 0.5 - L.dy * 0.2) * TILE };
    h.waterfront = true;
    h.slots += 1;
    h.price = Math.round((h.price * 1.3) / 500) * 500;
    addProp(m, 'lamp', (L.tx + 0.5 + L.dx * 6 - px * side) * TILE, (L.ty + 0.5 + L.dy * 6 - py * side) * TILE);
  }
  // --- rental docks ------------------------------------------------------------------------------
  const anchors = [];
  const marinaPoi = m.pois.find((p) => p.kind === 'marina');
  if (m.publicPier) anchors.push({ x: m.publicPier.x, y: m.publicPier.y + 6 * TILE, name: 'Sunset Beach Boat Rentals' });
  for (const a of m.handRentals || []) anchors.push(a);   // (a handcrafted district's own boat hire: World v3's Coral Cay - shared/world3-coralcay.js)
  if (marinaPoi) anchors.push({ x: marinaPoi.x, y: marinaPoi.y, name: 'Harbor Boat & Jet Ski Rental' });
  if (m.pelican) anchors.push({ x: m.pelican.dock.x, y: m.pelican.dock.y, name: 'Pelican Key Jet Skis' });
  for (const v of m.gullIsles || []) anchors.push({ x: v.x, y: v.y, name: v.rent });   // (the only way off the Gull Isles is by boat)
  for (const lk of LAKES) if (lk[4] === 'Cedar Lake' || lk[4] === 'Lakeview Lake') anchors.push({ x: (pin(lk[0] + lk[2] / 2, lk[1] + lk[3] / 2), QX((lk[0] + lk[2] / 2) * TILE)), y: QY((lk[1] + lk[3] / 2) * TILE), name: `${lk[4]} Boat Rental`, lake: true });   // (QX / QY: World v3's gulf places)
  for (const an of anchors) {
    const cx = Math.floor(an.x / TILE), cy = Math.floor(an.y / TILE);
    const L = findLaunch(m, cx, cy, an.lake ? 22 : 34, an.lake ? 6 : 8, used, 2, 4);
    if (!L) continue;
    used.push(L);
    const len = an.lake ? 5 : 8;
    // berths on both sides: the pier is the launch line plus one tile to the right
    layPier(m, L, len, -1);
    const px = -L.dy, py = L.dx;
    // kiosk ashore behind the pier if there's room, else a booth on the pier head
    const kx = L.tx - L.dx * 3 + Math.min(0, px) * 2 - (px === 0 ? 1 : 0), ky = L.ty - L.dy * 3 + Math.min(0, py) * 2 - (py === 0 ? 1 : 0);
    let room = true;
    for (let y = ky; y < ky + 2 && room; y++) for (let x = kx; x < kx + 3; x++) { const i = tileIdx(m, x, y); if (i < 0 || !LAUNCH_LAND.has(m.tiles[i]) || m.reserve[i] & 11 || m.bld[i] >= 0) { room = false; break; } }
    let bid;
    if (room) bid = simpleBuilding(m, kx, ky, 3, 2, an.name, 'charter', m.dist[tileIdx(m, kx, ky)], 'metal', { x: (kx + 1.5) * TILE, y: (ky + 2.4) * TILE, text: 'Rentals' }).id;
    const door = { x: (L.tx + 0.5 - L.dx * 0.6) * TILE, y: (L.ty + 0.5 - L.dy * 0.6) * TILE };
    const poi = { id: m.pois.length, kind: 'rental', label: an.name, x: door.x, y: door.y, r: 48, ...(bid !== undefined ? { b: bid } : {}) };
    m.pois.push(poi);
    const spots = [];
    // the pier covers offsets 0 and +1: berths at -1.5 on one side and +2.5 on the other
    for (let k = 2; k <= len - 1; k += 2.5) for (const sd of [-1, 1]) {
      const s = berth(L, k, sd);
      if (sd > 0) { s.x += px * TILE; s.y += py * TILE; }
      spots.push(s);
    }
    m.rentals.push({ poi: poi.id, name: an.name, spots, lake: !!an.lake, dock: door });
    // a couple of hire boats tied up for show (and for the light-fingered)
    if (spots.length > 2) m.marina.push({ ...spots[spots.length - 1], kind: 'jetski' });
    addProp(m, 'lamp', (L.tx + 0.5 + L.dx * len) * TILE, (L.ty + 0.5 + L.dy * len) * TILE);
  }
}

function buildScenePaintings(m) {
  m.paintings = (m.paintings || []).filter((p) => p && p.hand);   // (a handcrafted district's own: World v3's Lakeside Greens - shared/world3-lakeside.js)
  const W = m.w, H = m.h;
  // the painted islands: sand, grass, the jetty's planks and the cabin, exactly as painted
  for (const si of m.sceneIslands || []) {
    const mk = SCENE_MASKS[si.key];
    for (let ty = 0; ty < mk.h; ty++) for (let tx = 0; tx < mk.w; tx++) {
      const i = (si.y + ty) * W + si.x + tx, c = mk.rows[ty][tx];
      m.reserve[i] |= 16;
      if (c !== '.') m.dist[i] = PARADISE_D;
      if (c === 's') m.tiles[i] = T.SAND; else if (c === 'g') m.tiles[i] = T.GRASS; else if (c === 'd') m.tiles[i] = T.DOCK; else if (c === '#') m.tiles[i] = T.WALL;
    }
    m.paintings.push({ key: si.key, name: si.name, x: si.x * TILE, y: si.y * TILE, w: mk.w * TILE, h: mk.h * TILE, island: true });
  }
  for (const sp0 of SCENE_SPOTS) {
    const mk = sp0.masked ? SCENE_MASKS[sp0.key] : null;
    if (sp0.masked && !mk) continue;
    const sp = { ...sp0, ...(mk && { w: mk.w, h: mk.h }), dist: WD ? WD.dist(sp0.dist) : sp0.dist };   // (WD.dist: the canyon's v3 region - 8.19)
    // summed-area table of "can't paint here" tiles
    const sat = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, t = m.tiles[i];
      const bad = !m.land[i] || m.lake[i] || m.dist[i] !== sp.dist || m.reserve[i] || (t !== T.GRASS && t !== T.DIRT && t !== T.SAND) ? 1 : 0;
      sat[(y + 1) * (W + 1) + x + 1] = bad + sat[y * (W + 1) + x + 1] + sat[(y + 1) * (W + 1) + x] - sat[y * (W + 1) + x];
    }
    const badIn = (x, y, w, h) => sat[(y + h) * (W + 1) + x + w] - sat[y * (W + 1) + x + w] - sat[(y + h) * (W + 1) + x] + sat[y * (W + 1) + x];
    let best = null, bd = Infinity;
    const nx = PL ? (pin(sp.near[0], sp.near[1]), PX(sp.near[0])) : sp.near[0], ny = PL ? PY(sp.near[1]) : sp.near[1];   // (placed: World v3's gulf places)
    if (!m.inside(Math.floor(nx), Math.floor(ny))) continue;   // (the world build: a spot of a place it doesn't build)
    for (let y = 2 + gridOff(PL?.dy, 2); y + sp.h + 4 < H; y += 2) for (let x = 2 + gridOff(PL?.dx, 2); x + sp.w + 4 < W; x += 2) {
      if (badIn(x - 2, y - 2, sp.w + 4, sp.h + 4)) continue;
      const d = Math.hypot(x + sp.w / 2 - nx, y + sp.h / 2 - ny);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    if (!best) continue;
    for (let y = best.y; y < best.y + sp.h; y++) for (let x = best.x; x < best.x + sp.w; x++) { m.tiles[y * W + x] = T.GRASS; m.reserve[y * W + x] |= 16; }
    if (mk) for (let ty = 0; ty < mk.h; ty++) for (let tx = 0; tx < mk.w; tx++) { const c = mk.rows[ty][tx]; m.tiles[(best.y + ty) * W + best.x + tx] = c === '#' ? T.WALL : c === 'g' ? T.GRASS : T.DIRT; }
    for (const [fx0, fy0, fx1, fy1] of sp.solid || []) // the painted clubhouse etc. is solid (its art comes from the painting)
      for (let y = best.y + Math.round(fy0 * sp.h); y < best.y + Math.round(fy1 * sp.h); y++) for (let x = best.x + Math.round(fx0 * sp.w); x < best.x + Math.round(fx1 * sp.w); x++) m.tiles[y * W + x] = T.WALL;
    m.paintings.push({ key: sp.key, name: sp.name, x: best.x * TILE, y: best.y * TILE, w: sp.w * TILE, h: sp.h * TILE });
  }
}

function buildAirports(m) {
  m.airports = (m.airports || []).filter((a) => a.hand);   // (a handcrafted airport registered its own field: World v3's Westport International - shared/world3-airport.js)
  const onLand = (x, y, w, h) => { for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) if (!m.inside(tx, ty) || !m.land[ty * m.w + tx]) return false; return true; };
  for (const A0 of OPTS?.airports || AIRPORTS) {   // (World v3b: the airport at its v3b spot, frame tiles - shared/world3-city.js)
    if (A0.hand) continue;   // (laid by its plan: the runway, the terminal, the stands, the hangars)
    const A = airportPlan(A0);
    if (PL && !onLand(A.terminal[0], A.terminal[1], 1, 1)) continue;   // (placed: an airport is built by the place it stands on)
    if (PL && PL.s < 1) A.hangars = A.hangars.filter(([x, y, w, h]) => onLand(x, y, w, h));
    const [rx, ry, rw, rh] = A.runway, [ax, ay, aw, ah] = A.apron, [tx2, ty2, tw, th] = A.terminal;
    const tax = A.taxi;
    clearArea(m, Math.min(rx, ax) - 2, Math.min(ry, ay) - 2, Math.max(rx + rw, ax + aw) - Math.min(rx, ax) + 4, Math.max(ry + rh, ay + ah) - Math.min(ry, ay) + 4);
    const paint = (x, y, w, h, t) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const t0 = m.tileAt(xx, yy); if (t0 !== T.ROAD && t0 !== T.BRIDGE && t0 !== T.WATER && t0 !== T.DEEP) m.set(xx, yy, t); } };
    paint(rx - 3, ry - 3, rw + 6, rh + 6, T.GRASS);
    paint(rx, ry, rw, rh, T.LOT);
    paint(tax[0], tax[1], tax[2], tax[3], T.LOT);
    paint(ax, ay, aw, ah, T.LOT);
    // links from the taxiway to the apron every so often
    for (let y = tax[1] + 10; y < tax[1] + tax[3] - 6; y += 40) paint(Math.min(tax[0], ax), y, Math.abs(ax - tax[0]) + 2, 4, T.LOT);
    const term = simpleBuilding(m, tx2, ty2, tw, th, A.name, 'terminal', m.dist[ty2 * m.w + tx2], 'glass', { x: (tx2 + tw / 2) * TILE, y: (ty2 + th) * TILE, text: A.name });
    for (const [hx, hy, hw, hh] of A.hangars) if (!roadCrosses(m, hx, hy, hw, hh)) simpleBuilding(m, hx, hy, hw, hh, 'Hangar', 'hangar', m.dist[hy * m.w + hx], 'metal');   // (the access road round to the cargo hangars may take one's place)
    const [px, py] = A.poiAt;
    m.pois.push({ id: m.pois.length, kind: 'airport', label: A.name, x: px * TILE, y: py * TILE, r: 56, b: term.id });
    const planes = [];
    for (const [qx, qy] of A.planes) { addProp(m, 'plane', qx * TILE, qy * TILE, 40, { a: -Math.PI / 2 }); planes.push({ x: qx * TILE, y: qy * TILE }); }
    m.airports.push({ name: A.name, runway: { x: rx * TILE, y: ry * TILE, w: rw * TILE, h: rh * TILE }, taxi: { x: tax[0] * TILE, y: tax[1] * TILE, w: tax[2] * TILE, h: tax[3] * TILE }, planes });
  }
}

// Wild ground everywhere that isn't built: woods on green land, scrub in the desert, palms on beaches, and a
// few big rock outcrops. Kept sparse so the prop list stays light.
const WILD_CLEAR = new Set([T.ROAD, T.BRIDGE, T.BUILDING, T.FIELD, T.LOT, T.WALL]);
const seaIsle = wildBiome;
// The open grass in town (the suburbs, the luxury hills, the beach towns, old town): groves of mature trees with
// lawns between, three tiles clear of every road, building, pavement and lot; the species by district (statics.js
// plantFor). The plants under them are the renderer's (coverAt, light drifts).
const TOWN_GREEN = { houses: 0.5, luxury: 0.55, beach: 0.35, apartments: 0.3, oldtown: 0.3 };
function buildTownGreen(m) {
  const W = m.w, H = m.h, CELL = 3;
  for (let gy = 3 + gridOff(PL?.dy, CELL); gy < H - 4; gy += CELL) for (let gx = 3 + gridOff(PL?.dx, CELL); gx < W - 4; gx += CELL) {
    const tx = gx + Math.floor(hash2(LX(gx), LY(gy), 151) * CELL), ty = gy + Math.floor(hash2(LX(gx), LY(gy), 152) * CELL), i = ty * W + tx;
    if (m.tiles[i] !== T.GRASS || m.reserve[i] || m.lake[i]) continue;
    const D = DISTRICTS[m.dist[i]], dens = D && TOWN_GREEN[D.style];
    if (!dens) continue;
    let open = true;
    for (let dy = -3; dy <= 3 && open; dy++) for (let dx = -3; dx <= 3; dx++) { const j = (ty + dy) * W + tx + dx; if (m.tiles[j] !== T.GRASS || (m.reserve[j] & ~32)) { open = false; break; } }
    if (!open) continue;
    const g = 0.6 * vnoise2(LX(gx), LY(gy), 14, 153) + 0.4 * vnoise2(LX(gx), LY(gy), 5, 154);
    if (hash2(LX(gx), LY(gy), 155) >= smooth01(0.5, 0.75, g) * dens) continue;
    const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
    if (D.style === 'beach') addProp(m, ['palm_a', 'palm_b', 'palm_d'][Math.floor(hash2(LX(gx), LY(gy), 156) * 3)], x, y, 10);
    else addProp(m, hash2(LX(gx), LY(gy), 157) < 0.5 ? 'tree_a' : 'tree_b', x, y, 12);
  }
}
// value noise over tiles (s: feature size in tiles), 0..1
function vnoise2(x, y, s, seed) {
  const fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy);
  let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
const smooth01 = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// The wild's trees, laid out like woods rather than scattered: groves with sunlit clearings in the forests (a
// stand of one kind of tree - conifers, mixed, broadleaf, birch and aspen - by a slower noise: g on the prop),
// copses and lone trees in the meadows, stands of pine on the mountains, joshua trees and mesquite in the desert,
// palms behind the beaches; fallen logs at the edges of the groves. Trees keep two tiles clear of every road,
// track, field and building. What carpets the ground between them (ferns, flowers, scrub) is the renderer's
// (statics.js coverItems): decoration, made per chunk. (docs/WORLD-V2.md "Nature is designed, not scattered")
function buildWilds(m, rand) {
  const W = m.w, H = m.h;
  const { cls, cw } = m.terrainCls;
  const wild = (i) => m.land[i] && WILD_STYLES.has(DISTRICTS[m.dist[i]].style) && DISTRICTS[m.dist[i]].style !== 'airport' && !m.reserve[i];
  const inField = (tx, ty, pad) => m.fields.some((f) => tx * TILE >= f.x - pad && tx * TILE < f.x + f.w + pad && ty * TILE >= f.y - pad && ty * TILE < f.y + f.h + pad);
  const clear = (tx, ty, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (WILD_CLEAR.has(m.tileAt(tx + dx, ty + dy))) return false; return true; };
  // Rock outcrops: at most one per 12-tile cell (jittered), likeliest in the mountains and the desert - a big
  // rock (52-82 px, car-sized and up: tall, easy to see and to steer round) with plants round its foot and
  // sometimes a pine beside it, well clear of roads, tracks, fields and buildings. (World v2's country stage lays
  // nature out properly: docs/WORLD-V2.md "Nature is designed, not scattered".)
  const RCELL = 12, rocky = new Uint8Array(W * H); // (the trees keep off the outcrops)
  for (let gy = 0 + gridOff(PL?.dy, RCELL); gy < H; gy += RCELL) for (let gx = 0 + gridOff(PL?.dx, RCELL); gx < W; gx += RCELL) {
    const tx = gx + 2 + Math.floor(hash2(LX(gx), LY(gy), 91) * (RCELL - 4)), ty = gy + 2 + Math.floor(hash2(LX(gx), LY(gy), 92) * (RCELL - 4));
    if (tx < 4 || ty < 4 || tx >= W - 4 || ty >= H - 4) continue;
    const i = ty * W + tx;
    if (!wild(i) || (m.tiles[i] !== T.GRASS && m.tiles[i] !== T.DIRT) || OPTS?.dressed?.(m.dist[i])) continue;
    const c = seaIsle(m.dist[i], clsAt(cls, cw, tx, ty));
    if (hash2(LX(gx), LY(gy), 93) >= (c === 4 ? 0.4 : c === 3 ? 0.25 : c === 2 ? 0.1 : 0.06)) continue;
    if (inField(tx, ty, 96) || !clear(tx, ty, 4)) continue;
    const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE, s = 52 + Math.floor(hash2(LX(gx), LY(gy), 94) * 4) * 10;
    addProp(m, 'boulder', x, y, Math.round(s * 0.5), { s });
    for (let dy = -4; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) { const j = (ty + dy) * W + tx + dx; if (j >= 0 && j < rocky.length) rocky[j] = 1; }
    const n = 2 + Math.floor(hash2(LX(gx), LY(gy), 95) * 3);
    for (let k = 0; k < n; k++) {
      const a = hash2(LX(gx) + k, LY(gy), 96) * Math.PI * 2, r = s * 0.85 + hash2(LX(gx), LY(gy) + k, 97) * 28;
      const kind = c === 3 ? (k % 2 ? 'bush_a' : 'cactus') : c === 4 ? (k % 2 ? 'shrub_b' : 'flowers_a') : k % 2 ? 'shrub_a' : 'flowers_a';
      addProp(m, kind, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7 + 8, 0);
    }
    if (c !== 3 && hash2(LX(gx), LY(gy), 98) < 0.35) addProp(m, 'tree_b', x - s * 0.95, y - 18, 12);
  }
  const CELL = 2; // a tree at most every 2 x 2 tiles (64 px: crowns overlap, trunks leave room to walk and steer)
  for (let gy = 2 + gridOff(PL?.dy, CELL); gy < H - 3; gy += CELL) for (let gx = 2 + gridOff(PL?.dx, CELL); gx < W - 3; gx += CELL) {
    const fx = gx + hash2(LX(gx), LY(gy), 3) * CELL, fy = gy + hash2(LX(gx), LY(gy), 4) * CELL, tx = Math.floor(fx), ty = Math.floor(fy);
    const i = ty * W + tx;
    if (!wild(i) || RWD(m.dist[i]) || OPTS?.dressed?.(m.dist[i])) continue;   // (Highland Woods: redwoodGroves below; World v3's biomes: world3-biomes.js)
    const t = m.tiles[i];
    if (t !== T.GRASS && t !== T.DIRT && t !== T.SAND) continue;
    const c = seaIsle(m.dist[i], clsAt(cls, cw, tx, ty)), h = hash2(LX(gx), LY(gy), 61);
    const g = 0.65 * vnoise2(LX(gx), LY(gy), 16, 71) + 0.35 * vnoise2(LX(gx), LY(gy), 6, 72); // where the groves are
    const x = Math.round(fx * TILE), y = Math.round(fy * TILE);
    let p = 0;
    if (t === T.SAND) p = 0.012;
    else if (c === 2) p = smooth01(0.3, 0.55, g) * (m.dist[i] === 29 ? 0.45 : 0.9) + 0.03;   // (the redwoods stand wider apart)
    else if (c === 1) p = smooth01(0.7, 0.86, g) * 0.55 + 0.005;
    else if (c === 4) p = smooth01(0.5, 0.74, g) * 0.42 + 0.008;
    else if (c === 3) p = smooth01(0.76, 0.92, g) * 0.08 + 0.005;
    if (h >= p) {
      // the edge of a forest grove: now and then a fallen log (solid along its length, not smashable)
      if (c === 2 && t !== T.SAND && !rocky[i] && g > 0.3 && g < 0.42 && hash2(LX(gx), LY(gy), 66) < 0.035 && !inField(tx, ty, 64) && clear(tx, ty, 3)) {
        const a = hash2(LX(gx), LY(gy), 67) * Math.PI, len = 90 + Math.floor(hash2(LX(gx), LY(gy), 68) * 4) * 20;
        if (!WD || logClear(m, x, y, a, len + 40)) {   // (World v3: never across a track's bed or a road)
          addProp(m, 'log', x, y, 0, { a: Math.round(a * 100) / 100, len });
          for (const k of [-0.36, 0, 0.36]) m.addSolidProp(x + Math.cos(a) * len * k, y + Math.sin(a) * len * k * 0.7, 11);
        }
      }
      continue;
    }
    if (rocky[i] || inField(tx, ty, 32) || !clear(tx, ty, 2)) continue;
    if (t === T.SAND) { addProp(m, ['palm_a', 'palm_b', 'palm_d'][Math.floor(h * 997) % 3], x, y, 10); continue; }
    // the stand: one kind of tree over a wide area (conifers 0, mixed 1, broadleaf 2, birch and aspen 3)
    const sv = vnoise2(LX(gx), LY(gy), 40, 73), stand = sv < 0.38 ? 0 : sv < 0.55 ? 1 : sv < 0.78 ? 2 : 3;
    addProp(m, hash2(LX(gx), LY(gy), 62) < 0.5 ? 'tree_a' : 'tree_b', x, y, 12, { g: stand });
  }
  redwoodGroves(m, wild, inField, clear, rocky);
  void rand;
}

// Highland Woods: old-growth coast redwoods (concepts N1-A, N1-B, N1-E). Giants stand in groves with sunlit clearings
// between (a jittered 7-tile grid: a tree every 7 m or so where the grove is thick), three sizes - the tallest
// 720 px, trunks three to five strides across; now and then a fairy ring instead - five to seven second-growth
// redwoods round the old stump they sprouted from - or a fallen giant (a nurse log) lying across the floor. Between
// the giants, a Douglas fir or a tanoak where there's room, big-leaf maples by the water. The giants are their own
// prop type ('redwood': no car knocks one over); everything keeps three tiles off roads and buildings. The fern beds
// and the sorrel are the renderer's (statics.js coverAt).
export const REDWOOD_SIZES = REDWOOD_TRUNK;   // species -> trunk radius (solid)
const RWD = (d) => d === 29 || d === 47;   // (Highland Woods, and World v3's: district 47)
function redwoodGroves(m, wild, inField, clear, rocky) {
  const W = m.w, H = m.h, CG = 7, forage = (m.forage ||= []);   // (forage: shared/foraging.js)
  const okAt = (tx, ty, pad) => {
    const i = ty * W + tx, t = m.tiles[i];
    return wild(i) && RWD(m.dist[i]) && (t === T.GRASS || t === T.DIRT) && !rocky[i] && !m.lake[i] && !(m.noTree && m.noTree.has(i)) && !inField(tx, ty, 64) && clear(tx, ty, pad);
  };
  const nearWater = (tx, ty, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const t = m.tileAt(tx + dx, ty + dy); if (t === T.WATER || t === T.DEEP) return true; } return false; };
  // (the giants by 256 px cell: room is looked for in the cells within reach of the biggest - the same answer as over
  // all of them, without a pass over every giant for each new one: a v3 forest has tens of thousands)
  const gcell = new Map();
  let gmax = 0;
  const gadd = (g) => { if (g[2] > gmax) gmax = g[2]; const k = Math.floor(g[0] / 256) * 65536 + Math.floor(g[1] / 256); let l = gcell.get(k); if (!l) gcell.set(k, (l = [])); l.push(g); };
  const roomFor = (x, y, r) => {
    const R = gmax + r + 18;
    for (let cy = Math.floor((y - R) / 256); cy <= Math.floor((y + R) / 256); cy++) for (let cx = Math.floor((x - R) / 256); cx <= Math.floor((x + R) / 256); cx++) for (const [gx2, gy2, gr] of gcell.get(cx * 65536 + cy) || []) if (!(Math.hypot(gx2 - x, gy2 - y) > gr + r + 18)) return false;
    return true;
  };
  for (let gy = 2 + gridOff(PL?.dy, CG); gy < H - 3; gy += CG) for (let gx = 2 + gridOff(PL?.dx, CG); gx < W - 3; gx += CG) {
    const tx = gx + Math.floor(hash2(LX(gx), LY(gy), 301) * CG), ty = gy + Math.floor(hash2(LX(gx), LY(gy), 302) * CG);
    if (tx < 3 || ty < 3 || tx >= W - 3 || ty >= H - 3 || !RWD(m.dist[ty * W + tx]) || OPTS?.pine?.(tx, ty)) continue;   // (World v3: stands of pine - no giants)
    const g = 0.6 * vnoise2(LX(gx), LY(gy), 20, 303) + 0.4 * vnoise2(LX(gx), LY(gy), 8, 304), h = hash2(LX(gx), LY(gy), 305);   // (g: the groves; low g a clearing)
    if (h >= smooth01(0.26, 0.5, g) * 0.92) continue;
    if (!okAt(tx, ty, 3) || nearWater(tx, ty, 2)) continue;
    const x = Math.round((tx + hash2(LX(gx), LY(gy), 306)) * TILE), y = Math.round((ty + hash2(LX(gx), LY(gy), 307)) * TILE), u = hash2(LX(gx), LY(gy), 308);
    // a fairy ring: second-growth redwoods round an old stump (in the thick of a grove)
    if (g > 0.45 && u < 0.08 && okAt(tx, ty, 5) && roomFor(x, y, 110)) {
      addProp(m, 'rwstump', x, y, 18, { r: 26 });
      gadd([x, y, 26]);
      forage.push({ x: x + 6, y: y + 30, k: hash2(LX(gx) * 7 + 1, LY(gy) * 11 + 2, 93491) < 0.55 ? 'ghostglass' : 'goldTrumpet' });   // (the old stump's rot feeds them)
      const n = 5 + Math.floor(hash2(LX(gx), LY(gy), 309) * 3), R = 78 + hash2(LX(gx), LY(gy), 310) * 22, a0 = hash2(LX(gx), LY(gy), 311) * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2 + (hash2(LX(gx) + k, LY(gy), 312) - 0.5) * 0.4, rx = Math.round(x + Math.cos(a) * R), ry = Math.round(y + Math.sin(a) * R * 0.8);
        const ktx = Math.floor(rx / TILE), kty = Math.floor(ry / TILE);
        if (!okAt(ktx, kty, 2)) continue;
        addProp(m, 'redwood', rx, ry, REDWOOD_SIZES.redwood2, { sp: 'redwood2', k: 1 });
        gadd([rx, ry, 16]);
      }
      continue;
    }
    // a fallen giant, lying roughly east-west, solid along its length
    if (g > 0.35 && u > 0.94 && okAt(tx, ty, 6) && roomFor(x, y, 150) && (!WD || logClear(m, x, y, 0, 180 + Math.floor(hash2(LX(gx), LY(gy), 313) * 5) * 24 + 80))) {   // (World v3: the giant never across a track's bed)
      const len = 180 + Math.floor(hash2(LX(gx), LY(gy), 313) * 5) * 24, a = 0, flip = hash2(LX(gx), LY(gy), 315) < 0.5 ? 1 : 0;   // (drawn east-west: redwoods.js nurseLog)
      addProp(m, 'rwlog', x, y, 0, { len, a: Math.round(a * 100) / 100, flip });
      for (const kk of [-0.4, -0.2, 0, 0.2, 0.4]) m.addSolidProp(x + Math.cos(a) * len * kk, y + Math.sin(a) * len * kk * 0.7 - 6, 15);
      gadd([x, y, 60]);
      forage.push({ x: Math.round(x + (hash2(LX(gx), LY(gy), 334) - 0.5) * len * 0.5), y: y + 24, k: 'shelfOyster' });   // (on its side, toward you)
      if (hash2(LX(gx) * 5 + 9, LY(gy) * 7 + 4, 61331) < 0.3) forage.push({ x: Math.round(x + (flip ? 1 : -1) * (len / 2 + 6)), y: y + 26, k: 'ghostglass' });   // (by the root plate)
      continue;
    }
    const sp = u < 0.22 ? 'giantL' : u < 0.7 ? 'giant' : 'giantS', r = REDWOOD_SIZES[sp];
    if (!roomFor(x, y, r) || (r > 40 && !okAt(tx, ty, 4))) continue;   // (the biggest keep their flared feet off the road)
    addProp(m, 'redwood', x, y, r, { sp, k: 1 });
    gadd([x, y, r]);
    // mushrooms in the damp at the foot of one giant in three (on the side toward you - behind it they'd be hidden -
    // clear of the trunk)
    if (hash2(LX(gx), LY(gy), 330) < 0.34) {
      const a = Math.PI * (0.14 + hash2(LX(gx) * 13 + 7, LY(gy) * 3 + 1, 52711) * 0.72), d = r + 24;
      forage.push({ x: Math.round(x + Math.cos(a) * d), y: Math.round(y + Math.sin(a) * d * 0.8), k: mushroomAtFoot(hash2(LX(gx) * 3 + 17, LY(gy) * 5 + 3, 77177)) });
    }
  }
  // between the giants: a Douglas fir or a tanoak where there's room, big-leaf maples by the water
  const CU = 3;
  for (let gy = 2 + gridOff(PL?.dy, CU); gy < H - 3; gy += CU) for (let gx = 2 + gridOff(PL?.dx, CU); gx < W - 3; gx += CU) {
    const tx = gx + Math.floor(hash2(LX(gx), LY(gy), 321) * CU), ty = gy + Math.floor(hash2(LX(gx), LY(gy), 322) * CU);
    if (tx < 3 || ty < 3 || tx >= W - 3 || ty >= H - 3 || !RWD(m.dist[ty * W + tx])) continue;
    const h = hash2(LX(gx), LY(gy), 323), wet = nearWater(tx, ty, 4), pine = OPTS?.pine?.(tx, ty);
    if (h >= (pine ? 0.4 : wet ? 0.3 : 0.11) || !okAt(tx, ty, 2)) continue;
    const x = Math.round((tx + hash2(LX(gx), LY(gy), 324)) * TILE), y = Math.round((ty + hash2(LX(gx), LY(gy), 325)) * TILE);
    if (!roomFor(x, y, 30)) continue;
    const u = hash2(LX(gx), LY(gy), 326);
    const sp = pine ? (u < 0.35 ? 'pondPine' : u < 0.65 ? 'fir' : u < 0.85 ? 'cedar' : 'spruce') : wet ? (u < 0.7 ? 'maple' : 'mapleAutumn') : u < 0.45 ? 'fir' : u < 0.8 ? 'oak' : 'redwood2';
    if (sp === 'redwood2') { addProp(m, 'redwood', x, y, REDWOOD_SIZES.redwood2, { sp, k: 1 }); gadd([x, y, 16]); continue; }
    addProp(m, 'tree_a', x, y, 12, { sp, k: pine ? 1.45 + hash2(LX(gx), LY(gy), 327) * 0.3 : sp === 'fir' ? 1.7 + hash2(LX(gx), LY(gy), 327) * 0.3 : sp === 'oak' ? 1.0 + hash2(LX(gx), LY(gy), 327) * 0.2 : 1.3 });
    gadd([x, y, 14]);
  }
}

// You respawn at the hospitals and clinics: nothing may stand in front of one (in this view a building south of
// it hides its door and forecourt). Plain filler buildings (no business, no home) in the band from its front
// down to the street go, and their ground joins the forecourt.
function clearHospitalFronts(m) {
  for (const h of m.buildings) {
    if (!h || h.gone || h.kind !== 'hospital') continue;
    for (let ty = h.ty + h.th; ty < h.ty + h.th + 8; ty++) for (let tx = h.tx; tx < h.tx + h.tw; tx++) {
      const id = m.bld[ty * m.w + tx];
      if (id < 0 || id === h.id) continue;
      const b = m.buildings[id];
      if (!b || b.gone || b.kind !== 'roof' || b.business || b.home !== undefined || b.walkIn || m.pois.some((p) => p.b === id)) continue;
      b.gone = true;
      if (b.roof >= 0 && m.roofs[b.roof]) m.roofs[b.roof].gone = true;
      for (let y = b.ty; y < b.ty + b.th; y++) for (let x = b.tx; x < b.tx + b.tw; x++) { m.set(x, y, T.PLAZA); m.bld[y * m.w + x] = -1; }
    }
  }
}

// a tile's key in the set of tiles with a door (or anything you use) on them: unique for any tile within 4000 of the map
// (a POI out past its edge included), which the "x,y" strings it replaces were too
const doorKey = (tx, ty) => (ty + 4096) * 16384 + tx + 4096;
function buildStreetProps(m) {
  const doorsNear = new Set();
  for (const p of m.pois) doorsNear.add(doorKey(Math.floor(p.x / TILE), Math.floor(p.y / TILE)));
  const W = m.w, H = m.h;
  for (let ty = 1; ty < H - 1; ty++) for (let tx = 1; tx < W - 1; tx++) {
    if (m.tiles[ty * W + tx] !== T.SIDEWALK) continue;
    if (m.deck[ty * W + tx]) continue; // nothing tall under the highway
    const isRoad = (a, b) => { const q = m.tileAt(a, b); return q === T.ROAD || q === T.BRIDGE; };
    const nearRoad = isRoad(tx + 1, ty) || isRoad(tx - 1, ty) || isRoad(tx, ty + 1) || isRoad(tx, ty - 1);
    const d = DISTRICTS[m.dist[ty * W + tx]];
    const h = hash2(LX(tx), LY(ty), 77);
    let skip = false;
    for (let dy = -1; dy <= 1 && !skip; dy++) for (let dx = -2; dx <= 2; dx++) if (doorsNear.has(doorKey(tx + dx, ty + dy))) skip = true;
    if (skip) continue;
    const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
    if (nearRoad) {
      if ((LX(tx) * 7 + LY(ty) * 13) % 9 === 0 && (LX(tx) + LY(ty)) % 2 === 0) { if (!OPTS?.ownLamps?.(tx, ty)) addProp(m, 'lamp', x, y); }   // (a handcrafted district that lights its own kerbs at a rhythm: none of these - shared/world3-hand.js ownLamps)
      else if (h < 0.025) addProp(m, 'hydrant', x, y, 6);
      continue;
    }
    if (OPTS?.handAt?.(tx, ty)) continue;   // (a handcrafted district dresses its own pavements: shared/world3-hand.js)
    // inner sidewalk ring: district dressing (the rough end of town gets more bins, dumpsters and junk - but no garbage
    // piled on the pavement: the owner, 2026-10-10, "I'd rather not have garbage like that piled up everywhere in the city")
    if (h < (d.tier === 'rough' || d.tier === 'low' ? 0.08 : 0.05)) {
      const pool = OPTS?.pavement?.[d.style] || {   // (World v3: furniture only, no junk on the pavement - shared/world3-clutter.js)
        houses: ['tree_a', 'shrub_a', 'mailbox', 'bush_a'], apartments: ['tree_b', 'bench_a', 'bush_b', 'trashcan'], civic: ['tree_a', 'bench_b', 'planter_sq'],
        towers: ['planter_sq', 'bench_m', 'news_a', 'news_b', 'trashcan', 'palm_s', 'bollard', 'tree_b'], commercial: ['news_c', 'trashcan', 'bench_a', 'planter_g', 'bikerack', 'phonebox', 'tree_a', 'mailbox'],
        nightlife: ['palm_s', 'palm_d', 'trashcan', 'news_b', 'foodcart', 'phonebox', 'bollard'], industrial: ['dump_g', 'drum', 'pallet_s', 'cone', 'crates', 'spool'],
        southside: ['trashcan', 'dump_o', 'tires', 'shrub_b', 'phonebox', 'news_c'], harbor: ['drum', 'pallet', 'spool', 'dump_b', 'crates'], factory: ['dump_g', 'drum', 'pallet_s', 'cone', 'tires', 'crates'], park: ['tree_a', 'bench_a', 'shrub_a'],
        luxury: ['palm_s', 'planter_sq', 'flowers_a', 'tree_a', 'bench_m', 'bollard'], redlight: ['trashcan', 'news_b', 'dump_o', 'palm_s', 'phonebox', 'bollard'], oldtown: ['trashcan', 'bench_a', 'mailbox', 'dump_g', 'news_c', 'tires', 'phonebox', 'tree_b'],
        beach: ['palm_a', 'palm_d', 'bench_m', 'umbrella_y', 'trashcan'],
        arts: ['bikerack', 'planter_g', 'bench_m', 'news_c', 'trashcan', 'tree_b', 'flowers_a', 'bikerack'],
      }[d.style] || ['trashcan'];
      const t = pool[Math.floor(hash2(LX(tx), LY(ty), 5) * pool.length)];
      addProp(m, t, x, y, t.startsWith('tree') || t.startsWith('dump') || t === 'crates' || t === 'phonebox' ? 10 : t === 'bollard' ? 5 : 0);
      // now and then a few black bin bags beside a street bin (the owner: "a few black bin bags around the city ...
      // next to a garbage can occasionally, just not everywhere"): more often at the rough end of town
      if (t === 'trashcan' && hash2(LX(tx), LY(ty), 6) < (d.tier === 'rough' || d.tier === 'low' ? 0.35 : 0.05)) {
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (m.tiles[(ty + oy) * W + tx + ox] === T.SIDEWALK) { addProp(m, 'bags', x + ox * 20, y + oy * 20, 0); break; }
      }
    }
  }
  buildBusStops(m, doorsNear);
  dressAlleys(m);
  landscapeHighway(m);
}

// The grass strips between the ring highway and its frontage roads: planted like a real
// interchange - rows of trees, clumps of shrubs and flowers - and a billboard now and then facing
// the traffic below.
function landscapeHighway(m) {
  if (!m.ringD) return;
  const W = m.w, H = m.h;
  let lastBoard = [];
  for (let ty = 2; ty < H - 2; ty++) for (let tx = 2; tx < W - 2; tx++) {
    const i = ty * W + tx;
    if (m.tiles[i] !== T.GRASS || m.deck[i] || m.reserve[i] & 24 || m.lvl0Block[i]) continue;
    const rd = m.ringD[i];
    if (rd < 9 || rd > BAND - 3) continue;
    let clear = true;
    for (let dy = -1; dy <= 1 && clear; dy++) for (let dx = -1; dx <= 1; dx++) { const t = m.tiles[i + dy * W + dx]; if (t !== T.GRASS || m.deck[i + dy * W + dx]) { clear = false; break; } }
    if (!clear) continue;
    const h = hash2(LX(tx), LY(ty), 707);
    const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
    if (rd >= 12 && rd <= 15 && h < 0.012 && lastBoard.every((b) => Math.hypot(b[0] - tx, b[1] - ty) > 30)) {
      let room = true;
      for (let dx = -3; dx <= 3 && room; dx++) for (let dy = -1; dy <= 1; dy++) { const j = i + dy * W + dx; if (m.tiles[j] !== T.GRASS || m.deck[j]) { room = false; break; } }
      if (room) { addProp(m, 'billboard', x, y, 10, { ad: Math.floor(hash2(LX(tx), LY(ty), 708) * 6) }); lastBoard.push([tx, ty]); continue; }
    }
    if (h < 0.05 && (LX(tx) + LY(ty)) % 3 === 0) addProp(m, hash2(LX(tx), LY(ty), 709) < 0.7 ? 'tree_a' : 'tree_b', x, y, 12);
    else if (h < 0.075) addProp(m, ['shrub_a', 'shrub_b', 'bush_a', 'bush_c', 'flowers_a'][Math.floor(hash2(LX(tx), LY(ty), 710) * 5)], x, y, 0);
  }
}

// Bus shelters along the avenues and arterials in town, on the pavement beside east-west stretches
// (the shelter's open front faces the road below it).
function buildBusStops(m, doorsNear) {
  const near = (x, y, r) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) for (const e of m.solidProps.get((ty + dy) * m.w + tx + dx) || []) if (Math.hypot(e.x - x, e.y - y) < r) return true; return false; };
  for (const e of m.edges) {
    if (e.lvl !== 0 || !['ave', 'art', 'blvd'].includes(e.kind) || e.len < 18 * TILE) continue;
    const a = e.pts[0], b = e.pts[e.pts.length - 1];
    if (Math.abs(a.y - b.y) > 4) continue; // east-west only
    const z = m.zoneAt(a.x, a.y);
    if (z !== Z.CITY && z !== Z.SOUTH && z !== Z.WEST && z !== Z.NORTH && z !== Z.ISLE) continue;
    for (let s = 8 * TILE; s < e.len - 8 * TILE; s += 26 * TILE) {
      const q = pointAt(e.pts, s);
      if (hash2(Math.round(LQX(q.x) / TILE), Math.round(LQY(q.y) / TILE), 404) < 0.35) continue;
      const side = hash2(Math.round(LQX(q.x) / TILE), 7, 405) < 0.5 ? -1 : 1; // either side of the road
      const y = side < 0 ? q.y - e.hw - TILE * 1.25 : q.y + e.hw + TILE * 1.6;
      const tx = Math.floor(q.x / TILE), ty = Math.floor(y / TILE);
      let ok = true;
      for (let dx = -2; dx <= 2 && ok; dx++) { const t = m.tileAt(tx + dx, ty); if (t !== T.SIDEWALK || m.deck[ty * m.w + tx + dx]) ok = false; }
      for (let dx = -3; dx <= 3 && ok; dx++) for (let dy = -1; dy <= 1; dy++) if (doorsNear.has(doorKey(tx + dx, ty + dy))) ok = false;
      if (!ok || near(q.x, y, 70) || onSubwayPlaza(m, q.x, y)) continue;
      addProp(m, 'busstop', (tx + 0.5) * TILE, y, 14, { face: side < 0 ? 'S' : 'N' });
    }
  }
}

// (World v3) a spot on an alley's own asphalt, no street or pavement round it; a fallen log (heading a, length len)
// lying clear of the track beds, the roads and the pavements
const inAlley = (m, x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const t = m.tileAt(tx + dx, ty + dy); if (t === T.SIDEWALK || ((t === T.ROAD || t === T.BRIDGE) && m.roadRank[m.idx(tx + dx, ty + dy)] !== 1)) return false; } return m.tileAt(tx, ty) === T.ROAD; };
const logClear = (m, x, y, a, len) => { const c = Math.cos(a), s = Math.sin(a); for (let k = -len / 2; k <= len / 2; k += 16) { const tx = Math.floor((x + c * k) / TILE), ty = Math.floor((y + s * k) / TILE); if (!m.inside(tx, ty) || m.reserve[m.idx(tx, ty)] & 3 || WILD_CLEAR.has(m.tiles[m.idx(tx, ty)]) || m.tiles[m.idx(tx, ty)] === T.SIDEWALK) return false; } return true; };
// Back alleys: dumpsters (a few bin bags beside one now and then, mostly in the rough districts), crates, AC units,
// drums and pallets against the walls, the odd wall lamp - all of it smashable by anything driving through. (No heaps
// of loose garbage: the owner, 2026-10-10.)
// World v3 (the owner, 2026-10-23: "really long empty alleyways ... decorating them with more dressing to make them
// unique"): more kinds - the rough end's trash heaps, cable spools, pipes, planks, a burn barrel; a steam vent on the
// wall, a hand truck of boxes - and never more than ALLEY_BARE tiles of an alley's walls with nothing against them.
const ALLEY_POOL3 = ['dump_g', 'dump_b', 'dump_o', 'crates', 'acunit', 'drum', 'tires', 'pallet', 'pallet_b', 'pallet_s', 'crates', 'steamvent', 'handtruck', 'spool', 'pipes', 'planks', 'acunit', 'dump_g'];
const ALLEY_ROUGH3 = ['trashpile', 'burnbarrel', 'tires', 'drum', 'pallet_b'];
const ALLEY_SOLID = { dump_g: 14, dump_b: 14, dump_o: 14, crates: 12, acunit: 12, drum: 9, tires: 9, spool: 12, steamvent: 9, handtruck: 8, burnbarrel: 9, trashpile: 10 };
const ALLEY_BARE = 6;
function dressAlleys(m) {
  const pool = WD ? ALLEY_POOL3 : ['dump_g', 'dump_b', 'crates', 'acunit', 'drum', 'tires', 'pallet', 'dump_g', 'crates', 'pallet'];
  for (const e of m.edges) {
    if (e.kind !== 'alley' || e.lvl !== 0) continue;
    let k = 0, last = 0;
    for (let s = 2.5 * TILE; s < e.len - 2.5 * TILE; s += 2.6 * TILE, k++) {
      const q = pointAt(e.pts, s);
      const h = hash2(Math.round(LQX(q.x)), Math.round(LQY(q.y)), 611);
      if (h > 0.55 && !(WD && s - last >= ALLEY_BARE * TILE)) continue;
      const side = hash2(Math.round(LQX(q.x)), Math.round(LQY(q.y)), 612) < 0.5 ? -1 : 1;
      const x = q.x - q.ty * side * (e.hw - 12), y = q.y + q.tx * side * (e.hw - 12);
      const dd0 = WD ? DISTRICTS[m.dist[Math.floor(q.y / TILE) * m.w + Math.floor(q.x / TILE)]] : null;
      const u = hash2(Math.round(LQX(q.x)), Math.round(LQY(q.y)), 613);
      const t = dd0 && (dd0.tier === 'rough' || dd0.tier === 'low') && hash2(Math.round(LQX(q.x)), Math.round(LQY(q.y)), 615) < 0.25 ? ALLEY_ROUGH3[Math.floor(u * ALLEY_ROUGH3.length)] : pool[Math.floor(u * pool.length)];
      if (!(WD && !inAlley(m, x, y))) {   // (World v3: only on the alley's own asphalt, never out at its mouth on the street)
        last = s;
        if (WD) addProp(m, t, x, y, ALLEY_SOLID[t] || 0);
        else addProp(m, t, x, y, t.startsWith('dump') ? 14 : t === 'crates' || t === 'acunit' ? 12 : t === 'drum' || t === 'tires' ? 9 : 0);
        const dd = DISTRICTS[m.dist[Math.floor(y / TILE) * m.w + Math.floor(x / TILE)]], rough = !!dd && (dd.tier === 'rough' || dd.tier === 'low');
        if (t.startsWith('dump') && hash2(Math.round(LQX(q.x)), Math.round(LQY(q.y)), 614) < (rough ? 0.5 : 0.06) && !(WD && !inAlley(m, x + q.tx * 34, y + q.ty * 34))) addProp(m, 'bags', x + q.tx * 34, y + q.ty * 34, 0);   // (bags by the dumpster: mostly in the rough districts)
      }
      if (k % 5 === 2) { const l = addProp(m, 'lamp', q.x + q.ty * side * (e.hw - 4), q.y - q.tx * side * (e.hw - 4)); l.a = Math.atan2(q.tx * side, -q.ty * side); l.wall = true; }
    }
  }
}

// ---- traffic signals ---------------------------------------------------------------------------
// Every signalled ground-level junction gets its lights one of two ways. At a small crossing of
// side streets downtown, heads hang from span wires: a pole at each corner, a wire straight across
// each street (spanSignal). Everywhere else - avenues, boulevards, the highway junctions - each approach
// has a mast-arm pole on its kerb with an arm reaching right across the incoming lanes and a head
// over every lane, so a wide road is covered end to end. A pole is street furniture: hit it hard
// enough and it goes over.
const SPAN_WIRE_STYLES = new Set(['towers', 'commercial', 'nightlife', 'oldtown', 'redlight', 'civic', 'apartments', 'arts']);
const SPAN_WIRE_ROADS = new Set(['st', 'minor', 'drive', 'front']);
const POLE_GROUND = new Set([T.SIDEWALK, T.PLAZA, T.GRASS, T.LOT, T.DIRT, T.SAND]);
// the middles of an approach's incoming lanes (px to the right of the road's centre line, for the traffic coming
// in), at most five: a head over each
const laneOffs = (e) => {
  const inner = e.oneway ? -e.hw : e.median / 2, lanes = Math.max(1, e.nl), lw = (e.hw - inner - (e.oneway ? 0 : e.park || 0)) / lanes, o = []; // incoming lanes run from inner out to the kerb (inside a parking lane)
  for (let i = 0; i < Math.min(lanes, 5); i++) o.push(inner + lw * (lanes <= 5 ? i + 0.5 : (i + 0.5) * (lanes / 5)));
  return o;
};

// Where the pole for one approach stands and where its heads hang - one over the middle of each
// incoming lane (the same geometry the renderer uses). The pole stands on the first open kerb spot
// out from the road edge; with none (a wall or water right at the kerb) it stands at the road edge.
export function signalArm(m, n, id) {
  const e = m.edges[id];
  const oa = n.dirs[id], ox = Math.cos(oa), oy = Math.sin(oa);
  const rx = oy, ry = -ox; // right-hand side for traffic arriving (heading -o)
  const back = (n.trim[id] || n.half || 60) + 14;
  const bx = n.x + ox * back, by = n.y + oy * back;
  const heads = laneOffs(e).map((off) => ({ x: bx + rx * off, y: by + ry * off }));
  heads.reverse(); // nearest the pole first
  const tip = heads[heads.length - 1];
  for (const extra of [12, 22, 32, 44, 60]) {
    const px = bx + rx * (e.hw + extra), py = by + ry * (e.hw + extra);
    if (POLE_GROUND.has(m.tileAtPx(px, py)) && !onSubwayPlaza(m, px, py)) return { x: px, y: py, hx: tip.x, hy: tip.y, heads, a: Math.atan2(ry, rx), open: true };
  }
  const px = bx + rx * (e.hw + 10), py = by + ry * (e.hw + 10);
  return { x: px, y: py, hx: tip.x, hy: tip.y, heads, a: Math.atan2(ry, rx), open: false };
}

// ---- the hero corner (docs/art-v2/targets R1-A..E, AT1-A..C, AT2) ------------------------------------------------
// The crossroads the art targets show, built for real in Midtown where Holly Street crosses Madison Street (metro.js
// HERO lays the crossroads): on the north-west corner a diner with the coffee-cup neon (it sells coffee: a walk-in),
// on the north-east the corner mart with its striped awning (a convenience store: the clerk, the till, a robbery) and
// the brick walk-up with its fire escape and water tank beside it, the low flat roofs of the south side, and the
// street furniture where the targets have it. Whatever the general fill put there is cleared first; the rest of each
// row is filled back with plain buildings. Buildings carry `art`: the look the renderer gives them (statics.js
// specOf), so they are the targets' buildings and not the district's dice. Tiles from each block's corner at the
// crossroads; props in world px from the crossroads' centre.
export const HERO_CORNER = { district: 'Midtown', diner: 'Starlite Diner', mart: 'Corner Mart', walkup: 'Madison Walk-up' };
const HERO_BLDS = [
  // corner: NW | NE | SW | SE; x, y: from the block's corner (tiles, + away from the crossroads); w, h; kind; poi
  { c: 'NW', x: 0, y: 2, w: 8, h: 8, kind: 'diner', name: HERO_CORNER.diner, poi: 'coffee', door: 2,
    art: { spec: { floors: 1, style: 'diner', trim: [255, 70, 90], neon: { icon: 'cup', col: [70, 210, 255], x: 150, y: -4 }, parapet: 10, roofMat: 'membrane', lip: 8, rimW: 4 },
      shop: { kind: 'diner', door: 'right', open: true, people: 4, awning: null, band: null, sign: null },
      kit: [['ac', 44, 40], ['ac', 92, 40], ['acs', 150, 44], ['vent', 30, 96], ['vent', 210, 92], ['hatch', 180, 120], ['plant', 60, 150], ['ac', 120, 170], ['palm', 214, 168]] } },
  { c: 'NE', x: 0, y: 1, w: 8, h: 6, kind: 'conv', name: HERO_CORNER.mart, poi: 'convenience', door: 1,
    art: { spec: { floors: 1, style: 'concrete', wallColor: '#d8d2c4', parapet: 26, roofMat: 'membrane', lip: 10, rimW: 4 },
      shop: { kind: 'mart', door: 'left', open: true, people: 2, awning: ['#2f8a72', '#f0ece4'], band: ['#d24a4a', '#f0ece4'], clerkShirt: [44, 140, 120], sign: null, grille: false, openSign: { col: [255, 60, 70] } },
      kit: [['plant', 40, 30], ['plant', 120, 26], ['ac', 190, 44], ['acs', 60, 90], ['vent', 140, 96], ['palm', 214, 120], ['plant', 100, 150]] } },
  { c: 'NE', x: 8, y: 1, w: 10, h: 8, kind: 'apt2', name: HERO_CORNER.walkup,
    art: { spec: { floors: 4, style: 'brick', wallColor: '#b0563e', parapet: 8, fireEscape: [168, 96], balconies: false, grime: 0.12, graffiti: 0, ivy: 0, roofMat: 'tar', lip: 10, rimW: 4,
      doors: [{ x: 48, w: 22, kind: 'door', open: false }], windows: [14, 96, 136, 212, 252, 284], porchLight: true, blank: false },
      noShop: true, kit: [['tank', 254, 48], ['acs', 60, 40], ['acs', 100, 40], ['vent', 150, 60], ['plant', 210, 120], ['hatch', 40, 150], ['chim', 290, 30]] } },
  { c: 'NE', x: 18, y: 1, w: 6, h: 8, kind: 'apt1', name: 'Madison Row',
    art: { spec: { floors: 3, style: 'brickDark', parapet: 8, roofMat: 'tar', lip: 10, rimW: 4, doors: [{ x: 70, w: 20, kind: 'door' }], windows: [16, 44, 120, 150], porchLight: true, blank: false },
      noShop: true, kit: [['acs', 60, 44], ['vent', 140, 60], ['plant', 100, 150]] } },
  { c: 'SW', x: 2, y: 2, w: 5, h: 6, kind: 'roof', roof: 'membrane', back: true,
    art: { spec: { floors: 1, roofMat: 'membrane', lip: 8, rimW: 4 }, kit: [['acs', 40, 40], ['vent', 110, 50], ['acs', 60, 120], ['plant', 120, 150]] } },
  { c: 'SE', x: 2, y: 1, w: 8, h: 7, kind: 'roof', roof: 'membrane', back: true,
    art: { spec: { floors: 1, roofMat: 'membrane', lip: 8, rimW: 4 }, kit: [['plant', 44, 30], ['ac', 100, 60], ['acs', 160, 50], ['dish', 200, 120], ['sky', 60, 150], ['vent', 210, 60], ['palm', 230, 180], ['acs', 140, 170]] } },
  { c: 'SE', x: 11, y: 2, w: 6, h: 6, kind: 'roof', roof: 'tar', back: true,
    art: { spec: { floors: 1, roofMat: 'tar', lip: 8, rimW: 4 }, kit: [['ac', 60, 50], ['dish', 140, 120], ['vent', 40, 140], ['plant', 150, 40]] } },
];
// [prop, dx, dy, solid radius, extra]: the targets' street furniture round the crossroads (black iron lamps, round
// street trees in grates, the big oak and the palm, planters, benches, hydrants, bins, the hot-dog cart, the hedge)
const IRON = { style: 'iron' };
const HERO_PROPS = [
  ['lamp', -150, -248, 0, IRON], ['lamp', 132, -196, 0, IRON], ['lamp', 118, -520, 0, IRON], ['lamp', -150, 244, 0, IRON], ['lamp', 150, 248, 0, IRON],
  ['tree_a', -128, -470, 10, { sp: 'street', k: 1.25 }], ['tree_a', -360, -132, 10, { sp: 'maple', k: 1.2 }], ['tree_b', 770, -150, 10, { sp: 'oak', k: 1.35 }],
  ['tree_a', -232, 170, 10, { sp: 'street', k: 1.2 }], ['palm_a', 772, 150, 10, { sp: 'coconut', k: 1.3 }],
  ['planter_g', -420, -240, 12], ['planter_g', -300, -240, 12], ['bench_m', -360, -226, 0], ['trashcan', -212, -150, 7],
  ['potted', 168, -300, 10], ['hydrant', 168, -130, 6], ['trashcan', 192, -118, 7], ['hydrant', 292, -118, 6],
  ['news_b', 312, -224, 0], ['bench_m', 356, -226, 0], ['vend_cola', 404, -226, 9], ['bags', 548, -226, 0], ['foodcart', 380, -112, 14],
  ['shrub_a', 600, -110, 0], ['shrub_b', 650, -110, 0], ['shrub_a', 700, -110, 0], ['bollard', -170, 128, 5], ['bollard', 214, 132, 5],
  ['news_a', -260, -228, 0], ['trashcan', 176, 168, 7],
];
function buildHeroCorner(m) {
  const X0 = QX(HERO.x * TILE), Y0 = QY(HERO.y * TILE);
  const node = m.nodes.find((n) => n && n.lvl === 0 && n.edges.length === 4 && Math.hypot(n.x - X0, n.y - Y0) < 64);
  if (!node) return;
  node.hero = true;
  const cx = Math.floor(node.x / TILE), cy = Math.floor(node.y / TILE);
  const blockAt = (tx, ty) => m.blocks.find((b) => tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h);
  const find = (sx, sy) => { for (let k = 4; k < 16; k++) { const b = blockAt(cx + sx * k, cy + sy * k); if (b) return b; } return null; };
  const B = { NW: find(-1, -1), NE: find(1, -1), SW: find(-1, 1), SE: find(1, 1) };
  if (!B.NW || !B.NE || !B.SW || !B.SE) return;
  // each block's corner at the crossroads, and which way is away from it (sx, sy)
  const C = {
    NW: { x: B.NW.x + B.NW.w, y: B.NW.y + B.NW.h, sx: -1, sy: -1 }, NE: { x: B.NE.x, y: B.NE.y + B.NE.h, sx: 1, sy: -1 },
    SW: { x: B.SW.x + B.SW.w, y: B.SW.y, sx: -1, sy: 1 }, SE: { x: B.SE.x, y: B.SE.y, sx: 1, sy: 1 },
  };
  const rect = (d) => { const c = C[d.c]; return { x: c.sx > 0 ? c.x + d.x : c.x - d.x - d.w, y: c.sy > 0 ? c.y + d.y : c.y - d.y - d.h, w: d.w, h: d.h }; };
  // clear what the fill put round each corner (the whole depth of the block, as far along as the hero buildings
  // reach, and the whole of anything that pokes in), then fill the rest of those rows back with plain buildings
  const ground = DISTRICTS[m.districtAt(node.x, node.y).id].ground;
  for (const k of ['NW', 'NE', 'SW', 'SE']) {
    const b = B[k], c = C[k], mine = HERO_BLDS.filter((d) => d.c === k).map(rect);
    const x0 = Math.min(...mine.map((r) => r.x)), x1 = Math.max(...mine.map((r) => r.x + r.w));
    const zx0 = c.sx > 0 ? c.x : x0, zx1 = c.sx > 0 ? x1 : c.x;
    let ex0 = zx0, ex1 = zx1;
    for (let grew = true; grew;) {   // (until nothing more pokes into the stretch)
      grew = false;
      for (const o of m.buildings) if (!o.gone && o.tx < ex1 && o.tx + o.tw > ex0 && o.ty < b.y + b.h && o.ty + o.th > b.y && (o.tx < ex0 || o.tx + o.tw > ex1)) { ex0 = Math.max(b.x, Math.min(ex0, o.tx)); ex1 = Math.min(b.x + b.w, Math.max(ex1, o.tx + o.tw)); grew = true; }
      if (ex0 <= b.x && ex1 >= b.x + b.w) break;
    }
    clearArea(m, ex0, b.y, ex1 - ex0, b.h);
    m.fill(ex0, b.y, ex1 - ex0, b.h, ground === T.WATER ? T.PLAZA : ground);
    // the leftovers of the cleared stretch: plain buildings (fronts on the street side of the north blocks)
    const north = c.sy < 0, fy = north ? b.y : b.y, fh = b.h;
    for (const [a0, a1] of [[ex0, zx0], [zx1, ex1]]) {
      let x = a0;
      while (a1 - x >= 3) {
        let w = a1 - x <= 12 ? a1 - x : 6 + (hash2(LX(x), LY(fy), 811) * 5 | 0);
        if (a1 - x - w < 3) w = a1 - x;
        roofOne(m, { d: b.d }, x, fy + (north ? 0 : 1), w, fh - (north ? 1 : 1), 'tar', Math.floor(hash2(LX(x), LY(fy), 812) * 1e9), !north);
        x += w;
      }
    }
  }
  // the hero buildings
  for (const d of HERO_BLDS) {
    const r = rect(d), bid = m.buildings.length, c = C[d.c];
    const b = { id: bid, prefab: -1, tx: r.x, ty: r.y, tw: r.w, th: r.h, kind: d.kind, name: d.name || 'Building', business: null, signs: [], hero: true, art: d.art };
    if (d.back) b.back = true;
    if (d.kind === 'roof') { m.roofs.push({ tx: r.x, ty: r.y, tw: r.w, th: r.h, kind: d.roof || 'tar', seed: bid * 7919, d: m.dist[r.y * m.w + r.x], b: bid }); b.roof = m.roofs.length - 1; }
    else { b.prefab = m.prefabs.length; m.prefabs.push({ key: d.kind, tx: r.x, ty: r.y, tw: r.w, th: r.h, rot: 0, d: m.dist[r.y * m.w + r.x], solid: [0, 0, r.w, r.h], hero: true }); }
    m.buildings.push(b);
    for (let ty = r.y; ty < r.y + r.h; ty++) for (let tx = r.x; tx < r.x + r.w; tx++) { m.set(tx, ty, T.BUILDING); m.bld[ty * m.w + tx] = bid; }
    if (c.sy < 0 && d.kind !== 'roof') {
      // the front door (the tile under the doorway) and the business there
      const dtx = d.door !== undefined ? (c.sx < 0 ? r.x + r.w - 1 - d.door : r.x + d.door) : r.x + 2;
      b.door = { tx: dtx, ty: r.y + r.h };
      if (d.poi) {
        const px = (dtx + 0.5) * TILE, py = (r.y + r.h + 0.7) * TILE;
        m.pois.push({ id: m.pois.length, kind: d.poi, label: d.name, x: px, y: py, r: 48, b: bid, fixed: true });
        b.signs.push({ x: px, y: (r.y + r.h - 0.6) * TILE, text: d.name });
      }
    }
  }
  // the street furniture: the fill's own is cleared from the pavements round the crossroads first
  const fx0 = cx - 26, fy0 = cy - 20;
  dropProps(m, (p) => p.x > fx0 * TILE && p.x < (cx + 27) * TILE && p.y > fy0 * TILE && p.y < (cy + 20) * TILE && m.bld[Math.floor(p.y / TILE) * m.w + Math.floor(p.x / TILE)] < 0);
  for (const [t, dx, dy, sr, ex] of HERO_PROPS) addProp(m, t, node.x + dx, node.y + dy, sr, ex || null);
}
// remove the props that match (and their solid bodies)
function dropProps(m, drop) {
  const keep = [], remap = new Map(), gone = new Set();
  m.props.forEach((p, i) => { if (drop(p)) { gone.add(p); return; } remap.set(i, keep.length); keep.push(p); });
  if (!gone.size) return;
  m.props = keep;
  m.lamps = m.lamps.filter((l) => !gone.has(l));
  m.propSolid = new Map();
  for (const [k, arr] of m.solidProps) {
    const kept = arr.filter((e) => (e.pi < 0 ? true : remap.has(e.pi)));
    for (const e of kept) if (e.pi >= 0) { e.pi = remap.get(e.pi); m.propSolid.set(e.pi, e); }
    if (kept.length) m.solidProps.set(k, kept); else m.solidProps.delete(k);
  }
}

// Span wires (the owner, #431: no heads hanging in the middle of the junction from nothing - "straight across the
// street they hang from a wire but still attach to poles"): a pole on the pavement at each corner between
// neighbouring streets, just behind the middle of the kerb's quarter round (as art v2's ground bake rounds it:
// groundbake.js fillets) - on the straight side of a T, one at each street's mouth - and a wire straight across
// every street with traffic coming in, from the pole on its right to the pole on its left, over its stop line. A
// head hangs from the wire over each incoming lane, its lenses to that traffic. null when a pole has nowhere to
// stand (a wall or water at the kerb): mast arms instead.
//   { node, wire: true, x, y, poles: [[x, y]], wires: [[right pole, left pole]], heads: [{ edge, x, y, a, w }] }
//   (a head's a: the way its lenses face, w: its wire; the poles are 'sigpole' props with span: 1)
function spanSignal(m, n, ins) {
  const ids = n.edges.slice().sort((p, q) => n.dirs[p] - n.dirs[q]), k = ids.length, all = [], side = {};
  // a pole from the kerb point (x, y) out along (dx, dy): on the first open pavement 14-44 px out (the tiles are coarser
  // than the kerb the art draws)
  const pole = (x, y, dx, dy) => { for (const d of [14, 22, 32, 44]) { const px = x + dx * d, py = y + dy * d; if (POLE_GROUND.has(m.tileAtPx(px, py)) && !onSubwayPlaza(m, px, py)) return all.push([Math.round(px), Math.round(py)]) - 1; } return -1; };
  const mouth = (e, s) => { const a = n.dirs[e.id], c = Math.cos(a), sn = Math.sin(a), b = (n.trim[e.id] || n.half || 60) + 14; return pole(n.x + c * b - sn * e.hw * s, n.y + sn * b + c * e.hw * s, -sn * s, c * s); };
  for (let i = 0; i < k; i++) {
    const a = m.edges[ids[i]], b = m.edges[ids[(i + 1) % k]], a1 = n.dirs[a.id], a2 = n.dirs[b.id], th = a2 - a1 + (i === k - 1 ? Math.PI * 2 : 0);
    let pa, pb;
    if (th >= 0.35 && th <= 2.75) {
      // where the kerbs facing each other meet, then in along the bisector to the middle of the quarter round
      const u1x = Math.cos(a1), u1y = Math.sin(a1), u2x = Math.cos(a2), u2y = Math.sin(a2);
      const p1x = n.x - u1y * a.hw, p1y = n.y + u1x * a.hw, p2x = n.x + u2y * b.hw, p2y = n.y - u2x * b.hw;
      const t = ((p2x - p1x) * u2y - (p2y - p1y) * u2x) / (u1x * u2y - u1y * u2x);
      const bl = Math.hypot(u1x + u2x, u1y + u2y), bx = (u1x + u2x) / bl, by = (u1y + u2y) / bl, r = Math.min(44, 46 * Math.tan(th / 2)), d = r / Math.sin(th / 2) - r;
      pa = pb = pole(p1x + u1x * t + bx * d, p1y + u1y * t + by * d, bx, by);
    } else { pa = mouth(a, 1); pb = mouth(b, -1); }
    (side[a.id] ||= [-1, -1])[1] = pa; (side[b.id] ||= [-1, -1])[0] = pb;
  }
  const poles = [], at = new Map(), wires = [], heads = [];
  const use = (i) => { if (!at.has(i)) at.set(i, poles.push(all[i]) - 1); return at.get(i); };
  for (const id of ins) {
    const [ri, li] = side[id];
    if (ri < 0 || li < 0) return null;
    const A = all[ri], B = all[li], a = n.dirs[id], rx = Math.sin(a), ry = -Math.cos(a);   // (right-hand side for the traffic coming in)
    const oa = (A[0] - n.x) * rx + (A[1] - n.y) * ry, ob = (B[0] - n.x) * rx + (B[1] - n.y) * ry, w = wires.push([use(ri), use(li)]) - 1;
    for (const off of laneOffs(m.edges[id])) {
      const t = Math.max(0.05, Math.min(0.95, (oa - off) / (oa - ob)));
      const hx = Math.round(A[0] + (B[0] - A[0]) * t), hy = Math.round(A[1] + (B[1] - A[1]) * t);
      // (a wire slanting in toward the middle - a corner pole on a tight quarter round - would hang the head over the
      // junction box, short of the stop line: mast arms there instead)
      if ((hx - n.x) * Math.cos(a) + (hy - n.y) * Math.sin(a) < (n.trim[id] || 0) - 8) return null;
      heads.push({ edge: id, x: hx, y: hy, a: +a.toFixed(3), w });
    }
  }
  return { node: n.id, wire: true, x: n.x, y: n.y, poles, wires, heads };
}

function buildSignals(m) {
  m.signals = [];
  for (const n of m.nodes) {
    if (!n.light || n.lvl !== 0) continue;
    const ins = n.edges.filter((id) => !(m.edges[id].oneway && m.edges[id].b !== n.id));
    if (!ins.length) continue;
    const st = DISTRICTS[m.districtAt(n.x, n.y).id].style;
    const small = n.edges.every((id) => SPAN_WIRE_ROADS.has(m.edges[id].kind));
    if (small && SPAN_WIRE_STYLES.has(st) && !n.hero) {   // (the hero corner has its signals on mast arms, as the art targets)
      // a small crossing hemmed in by buildings (a wall just behind two corners or more, past the pavement: a wide
      // one puts the walls further back): span wires
      const dirs = n.edges.map((id) => n.dirs[id]).sort((a, b) => a - b);
      const reach = Math.min(160, Math.max(...n.edges.map((id) => n.trim[id] || n.half || 60)) * 1.15 + 34);
      const far = 3 * TILE + Math.max(0, ...n.edges.map((id) => (m.edges[id].walk || 64) - 64)) * 1.5 + (st === 'towers' || st === 'civic' ? 3 * TILE : 0); // (past a tower's forecourt)
      let walls = 0;
      for (let k = 0; k < dirs.length; k++) {
        const mid = (dirs[k] + dirs[(k + 1) % dirs.length] + (k + 1 === dirs.length ? Math.PI * 2 : 0)) / 2;
        for (let r = 0; r <= far; r += 8) if (m.tileAtPx(n.x + Math.cos(mid) * (reach + r), n.y + Math.sin(mid) * (reach + r)) === T.BUILDING) { walls++; break; }
      }
      const sp = walls >= 2 && spanSignal(m, n, ins);
      if (sp) {
        for (const [x, y] of sp.poles) addProp(m, 'sigpole', x, y, 4, { span: 1 });
        m.signals.push(sp);
        continue;
      }
    }
    for (const id of ins) {
      const arm = signalArm(m, n, id);
      const p = addProp(m, 'sigpole', arm.x, arm.y, arm.open ? 5 : 0, { a: arm.a });
      m.signals.push({ node: n.id, edge: id, x: arm.x, y: arm.y, hx: arm.hx, hy: arm.hy, hs: arm.heads.map((h) => [Math.round(h.x), Math.round(h.y)]), pi: m.props.indexOf(p) });
    }
  }
}

function buildCameras(m, rand) {
  const lit = m.nodes.filter((n) => n.light && n.lvl === 0);
  const picks = [];
  // spread cameras: prefer avenue crossings in each district
  for (let d = 0; d < DISTRICTS.length; d++) {
    const inD = lit.filter((n) => m.districtAt(n.x, n.y).id === d);
    if (!inD.length) continue;
    picks.push(inD[Math.floor(rand() * inD.length)]);
    if ((d === 4 || d === 1) && inD.length > 2) picks.push(inD[Math.floor(rand() * inD.length)]);
  }
  for (const n of picks) m.cameras.push({ id: m.cameras.length, x: n.x + Math.min(n.half, 200) + 20, y: n.y - Math.min(n.half, 200) - 20, r: 300 });
  // security cameras in the rich districts (design notes: "a few clearly visible security cameras"): a pole on the
  // pavement before a bank, a shop or a cash machine, a few to a district and spread out, watching the street; they
  // report what they see like the junction cameras (their own numbers: nothing else moves for them)
  const sr = mulberry32(m.seed ^ 0x5ecc), SEC = new Set(['bank', 'coffee', 'clothing', 'convenience', 'pharmacy', 'atm', 'delivery']);
  for (let d = 0; d < DISTRICTS.length; d++) {
    if (!DISTRICTS[d] || DISTRICTS[d].tier !== 'lux') continue;
    const cands = m.pois.filter((q) => SEC.has(q.kind) && m.districtAt(q.x, q.y).id === d && m.zoneAt(q.x, q.y) !== Z.GULL);
    for (let k = cands.length - 1; k > 0; k--) { const j = Math.floor(sr() * (k + 1)); [cands[k], cands[j]] = [cands[j], cands[k]]; }
    let n = 0;
    for (const q of cands) {
      if (n >= 4) break;
      const x = q.x + 22, y = q.y + 44;
      if (m.cameras.some((c) => Math.hypot(c.x - x, c.y - y) < 14 * TILE)) continue;
      m.cameras.push({ id: m.cameras.length, x, y, r: 240, sec: true });
      n++;
    }
  }
  // toll cameras: a gantry over the road at each end of every long road bridge
  for (const e of m.edges) {
    if (!e.bridge || e.lvl !== 0) continue;
    const pts = e.pts.map((p) => ({ x: p.x, y: p.y }));
    const L = measure(pts);
    let run = null;
    const close = (s1) => {
      if (run && s1 - run.s0 > 20 * TILE) {
        for (const s of [run.s0 + 2 * TILE, s1 - 2 * TILE]) {
          const p = pointAt(pts, s);
          m.cameras.push({ id: m.cameras.length, x: p.x, y: p.y, r: 340, toll: true, a: Math.atan2(p.ty, p.tx), hw: e.hw });
        }
      }
      run = null;
    };
    for (let s = 0; s <= L; s += TILE / 2) {
      const p = pointAt(pts, s);
      if (m.tileAtPx(p.x, p.y) === T.BRIDGE) { if (!run) run = { s0: s }; } else close(s);
    }
    close(L);
  }
}
