import { GUN_PRICES, STONE_PRICE, REVIVE_KIT_PRICE, FLASHLIGHT_PRICE, SURFBOARD_PRICE, ROLLERBLADES_PRICE, PARACHUTE_PRICE, DRILL_PRICE, FORAGE_FENCE_GHOSTGLASS, LIGHT_PRICES, FELL_TOOL_PRICES, PICK_PRICES, ASSAY_PAYS, GARDEN, GARDEN_CROPS } from './rules-base.js';   // (the slice of shared/rules.js it needs: the bake workers load this)
import { SPECIES } from './fauna.js';
// Weapons, items, crates, loot bags and shop catalogs (GDD §8, §9, §11, §14A).

export const WEAPONS = {
  fists:    { i: 0,  name: 'Fists',            type: 'melee', dmg: 10, range: 28, arc: 1.4, cd: 0.42, push: 95, guard: 0.7 },
  bat:      { i: 1,  name: 'Baseball Bat',     type: 'melee', dmg: 22, range: 36, arc: 1.5, cd: 0.6, guard: 0.85 },
  knife:    { i: 2,  name: 'Knife',            type: 'melee', dmg: 26, range: 26, arc: 1.1, cd: 0.4, bleed: true, quiet: true, backstab: true, blade: 0.35 },
  crowbar:  { i: 3,  name: 'Crowbar',          type: 'melee', dmg: 24, range: 32, arc: 1.3, cd: 0.55 },
  sledge:   { i: 4,  name: 'Sledgehammer',     type: 'melee', dmg: 42, range: 36, arc: 1.4, cd: 1.0, knock: true },
  baton:    { i: 5,  name: 'Nightstick Baton', type: 'melee', dmg: 14, range: 32, arc: 1.3, cd: 0.5, stunChance: 0.35, nonLethal: true },
  taser:    { i: 6,  name: 'Taser Stun Gun',   type: 'taser', dmg: 2,  range: 170, cd: 1.6, stun: 2.5, nonLethal: true },
  pistol:   { i: 7,  name: 'Pistol',           type: 'gun', dmg: 18, range: 440, spread: 0.05, cd: 0.28, mag: 12 },
  revolver: { i: 8,  name: 'Revolver',         type: 'gun', dmg: 34, range: 460, spread: 0.03, cd: 0.55, mag: 6 },
  shotgun:  { i: 9,  name: 'Pump Shotgun',     type: 'gun', dmg: 10, range: 280, spread: 0.22, cd: 0.9, mag: 6, pellets: 6 },
  rifle:    { i: 10, name: 'Semi-Auto Rifle',  type: 'gun', dmg: 28, range: 680, spread: 0.02, cd: 0.3, mag: 20 },
  smg:      { i: 11, name: 'Micro SMG',        type: 'gun', dmg: 11, range: 380, spread: 0.1, cd: 0.085, mag: 30, illegal: true },
  rocket:   { i: 12, name: 'Bazooka',          type: 'rocket', dmg: 130, radius: 110, range: 720, cd: 1.6, mag: 1, illegal: true },
  rod:      { i: 13, name: 'Fishing Pole',     type: 'tool' },
  service:  { i: 14, name: 'Police Service Pistol', type: 'gun', dmg: 20, range: 470, spread: 0.04, cd: 0.26, mag: 15, police: true },
  prifle:   { i: 15, name: 'Police Patrol Rifle',     type: 'gun', dmg: 28, range: 700, spread: 0.02, cd: 0.32, mag: 20, police: true },
  psniper:  { i: 16, name: 'Police Marksman Rifle',   type: 'gun', dmg: 95, range: 1050, spread: 0.004, cd: 1.3, mag: 5, police: true },
  passault: { i: 17, name: 'Police Semi-Auto Assault Rifle', type: 'gun', dmg: 19, range: 600, spread: 0.05, cd: 0.13, mag: 30, police: true },
  spistol:  { i: 19, name: 'Silenced Pistol',        type: 'gun', dmg: 22, range: 380, spread: 0.04, cd: 0.42, mag: 10, silenced: true, illegal: true },
  pshotgun: { i: 18, name: 'Police Shotgun',          type: 'gun', dmg: 11, range: 300, spread: 0.2, cd: 0.85, mag: 7, pellets: 7, police: true },
  pepper:   { i: 20, name: 'Pepper Spray',    type: 'spray', dmg: 1, range: 95, arc: 0.95, cd: 0.9, stun: 3, mag: 6, nonLethal: true },
  spikes:   { i: 21, name: 'Spike Strip',     type: 'deploy', cd: 2, police: true },
  huntrifle: { i: 22, name: 'Hunting Rifle',  type: 'gun', dmg: 75, range: 950, spread: 0.005, cd: 1.25, mag: 5, hunting: true, wild: 2.1 },   // bolt-action, scoped: one clean shot drops a deer
  // the rest of the hunter's kit (server/systems/hunting.js): the knife that skins a hide whole, a bow that kills
  // without a sound (an arrow in flight: combat.js), and a light rifle for small game and birds
  huntknife: { i: 23, name: 'Hunting Knife',  type: 'melee', dmg: 30, range: 27, arc: 1.1, cd: 0.42, bleed: true, quiet: true, backstab: true, skins: true, blade: 0.35 },
  bow:      { i: 24, name: 'Hunting Bow',     type: 'bow', dmg: 62, range: 560, speed: 860, spread: 0.01, cd: 0.3, mag: 1, reload: 0.75, quiet: true, hunting: true, wild: 1.5, ammoName: 'arrows', starter: 12 },
  varmint:  { i: 25, name: 'Varmint Rifle',   type: 'gun', dmg: 30, range: 820, spread: 0.006, cd: 0.6, mag: 10, hunting: true },
  // blades (combat.js, reactions.js): a wide slashing arc, and they bleed. blade: the chance a killing blow is a
  // finisher - a stab or a slash that drops them where they stand - and blades bring a variety of deaths (sinking
  // to the knees, spun round, slumping back). The plasma blade, sold only by a rare wanderer (wanderer.js), cuts
  // through anything in one stroke, sears the wound shut, turns bullets aside now and then (deflect), and what it
  // kills falls in two halves.
  sword:    { i: 26, name: 'Sword',           type: 'melee', dmg: 40, range: 36, arc: 1.7, cd: 0.6, bleed: true, blade: 0.5, guard: 0.9 },
  katana:   { i: 27, name: 'Katana',          type: 'melee', dmg: 46, range: 38, arc: 1.6, cd: 0.46, bleed: true, quiet: true, blade: 0.6, guard: 0.9 },
  plasma:   { i: 28, name: 'Plasma Blade',    type: 'melee', dmg: 160, range: 42, arc: 1.9, cd: 0.36, plasma: true, blade: 1, deflect: 0.35, guard: 1 },
  // ---- lights to carry (task #359): the heavy flashlight - a strong beam (shared/lights.js) and a solid club with a
  // chance to stun. (Index 31, the top of the wire's five bits: net.js extra.)
  heavyflash: { i: 31, name: 'Heavy Flashlight', type: 'melee', dmg: 21, range: 32, arc: 1.3, cd: 0.55, stunChance: 0.3, light: true },
  // ---- end lights to carry ----
  // the fire bow: its arrows burn (combat.js stepArrow, rules.js FIRE_ARROW)
  firebow:  { i: 30, name: 'Emberfang Bow',   type: 'bow', dmg: 62, range: 560, speed: 900, spread: 0.012, cd: 0.3, mag: 1, reload: 0.85, quiet: true, fire: true, ammoName: 'fire arrows', starter: 8 },
  // the explosion tester (H58, dev only: the debug menu's give list): its shot flies like a rocket and sets off the kind
  // of explosion picked (the reload key steps through shared/rules.js BOOM_TEST_KINDS) where it lands - server boomtest.js
  // (index 29: the last free one of the wire's five bits)
  boomtest: { i: 29, name: 'Boom Tester (dev)', type: 'boomtest', range: 620, speed: 1100, cd: 0.3, dev: true },
  // grenades (task #303): thrown in an arc, they bounce and roll, then go off when the fuse burns down (server
  // grenades.js; the numbers: rules.js GRENADE). Index 32 is past the wire's five bits: in your hand others see empty
  // hands (hand: 0 - net.js handIndex); the grenade in flight is a ball on the wire (t 5)
  grenade:  { i: 32, name: 'Grenade',         type: 'grenade', cd: 0.7, mag: 1, reload: 0.45, illegal: true, ammoName: 'grenades', starter: 3, hand: 0 },
  // fully automatic (task #318; the owner, 10-15: "flamethrower and fully automatic assault rifles in the debug menu"):
  // the assault rifle hammers out shots as long as you hold the trigger; the flamethrower a cone of fire that sets
  // people alight and scorches cars (combat.js flame). Past the wire's five bits: in hand they show as the police
  // assault rifle and the bazooka's tube (hand - net.js handIndex)
  arifle:   { i: 33, name: 'Assault Rifle',   type: 'gun', dmg: 17, range: 620, spread: 0.06, cd: 0.095, mag: 30, reload: 1.8, illegal: true, hand: 17 },
  // the SAM launcher (the owner, 10-16: "A way to fight back against helicopters (a SAM launcher, or aiming up), without
  // making them weak"): aimed at an aircraft up in the air it locks on, and its missile chases it (combat.js
  // stepMissile) - two hits bring down a helicopter or a plane, three the gunship (the owner, 11-25: "two hits, three at
  // most"; 240 so the gunship's 700 takes three, not four). Shown in hand as the bazooka.
  sam:      { i: 35, name: 'SAM Launcher',    type: 'rocket', sam: true, dmg: 240, radius: 60, range: 1700, speed: 760, turn: 2.6, cd: 2.4, mag: 1, reload: 2.8, illegal: true, hand: 12, ammoName: 'missiles', starter: 2 },
  flamer:   { i: 34, name: 'Flamethrower',    type: 'flame', dmg: 5, range: 340, arc: 0.5, cd: 0.1, mag: 60, reload: 2.4, illegal: true, ammoName: 'fuel', hand: 12 },
  // the first new lot (12-29, docs/HEISTS-AND-MISSIONS-PLAN.md part 6): side-grades anyone can buy. Past the wire's five bits, so
  // others see the nearest thing in your hand (hand); fly: what the page draws in the air (a weapon's number whose shot it has)
  //   crossbow  a pistol's size and as quiet as the bow: a bolt less strong than an arrow, a long pull between two
  //   netgun    a net over them: down and held `net` seconds, no harm done - for whoever has to bring somebody in alive. One
  //             shot, slow to fold the next. A player is out of it sooner the more often it happens (combat.js stunFor), and by
  //             moving (scrambleUntil, as after a tackle)
  //   flaregun  a burning flare: little harm where it hits, a while of fire, a fire lit where it lands, seen by everybody
  crossbow: { i: 36, name: 'Compact Crossbow', type: 'bow', bolt: true, dmg: 44, range: 430, speed: 1020, spread: 0.014, cd: 0.3, mag: 1, reload: 1.45, quiet: true, wild: 1.3, ammoName: 'bolts', starter: 8, hand: 19, fly: 24 },
  netgun:   { i: 37, name: 'Net Launcher',     type: 'net', dmg: 0, range: 270, speed: 640, spread: 0.02, cd: 0.5, mag: 1, reload: 4.2, net: 3.4, nonLethal: true, ammoName: 'nets', starter: 3, hand: 12, fly: 24 },
  flaregun: { i: 38, name: 'Flare Pistol',     type: 'bow', bolt: true, fire: true, dmg: 7, range: 470, speed: 620, spread: 0.03, cd: 0.4, mag: 1, reload: 2.3, ammoName: 'flares', starter: 4, hand: 7, fly: 29 },
};
export const WEAPON_BY_INDEX = [];
for (const [id, w] of Object.entries(WEAPONS)) { w.id = id; WEAPON_BY_INDEX[w.i] = w; }

// The order the weapon keys step through what you carry (RB / Tab / the mouse wheel forward, LB / the wheel back; the
// pad's weapon wheel goes round in it): by the table's index, the plasma blade last - so from your fists one step back
// (a tap of LB) is the blade, if you have it (task #411: "it should be easy to get to").
const cycleKey = (id) => (id === 'plasma' ? 1e3 : WEAPONS[id].i);
export function weaponOrder(ids) { return ids.filter((id) => WEAPONS[id]).sort((a, b) => cycleKey(a) - cycleKey(b)); }
// the weapon dir (1 next, -1 back) steps from cur to, among ids (null if none)
export function stepWeapon(ids, cur, dir) {
  const o = weaponOrder(ids), n = o.length, i = o.indexOf(cur);
  if (!n) return null;
  return o[i < 0 ? (dir > 0 ? 0 : n - 1) : (i + (dir > 0 ? 1 : -1) + n) % n];
}

// The plasma blade's colours (task #411): blue unless the player picks another (Settings, or the bag) - kept with the
// character (server looks.js setBlade) and shown to everyone (the ped's descriptor bc: its index here, 0 left out).
// c: the blade, core: its white-hot middle; both renderers, the light it gives off and its arcs and sparks follow them.
export const BLADE_COLORS = [
  { id: 'blue', name: 'Blue', c: '#3c86ff', core: '#d8ecff' }, { id: 'red', name: 'Red', c: '#ff3a36', core: '#ffd9d2' },
  { id: 'green', name: 'Green', c: '#36e04e', core: '#dcffd8' }, { id: 'purple', name: 'Purple', c: '#a44cff', core: '#efdcff' },
  { id: 'yellow', name: 'Yellow', c: '#ffd22e', core: '#fff7d6' }, { id: 'orange', name: 'Orange', c: '#ff8424', core: '#ffe8d0' },
  { id: 'cyan', name: 'Cyan', c: '#22e4f0', core: '#dcffff' }, { id: 'pink', name: 'Pink', c: '#ff4cc4', core: '#ffdcf3' },
  { id: 'white', name: 'White', c: '#e4ecf8', core: '#ffffff' },
];
export const bladeColor = (i) => BLADE_COLORS[i | 0] || BLADE_COLORS[0];
// '#rrggbb' -> [r, g, b]
export const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export const ITEMS = {
  medkit:  { name: 'Medical Kit',   heal: 60, stopBleed: true, sell: 30 },
  revivekit: { name: 'Revive Kit', tool: true, sell: 20 },   // defib paddles: revive a downed player to full health (never used up; not on yourself)
  flashlight: { name: 'Flashlight', tool: true, light: true, sell: 10 }, // switched on and off (never used up); no hand slot: you keep your weapon
  // the rides you own and carry (ride: server/systems/gear.js - in the bag, in your hand, under you, lying about or at home)
  surfboard: { name: 'Surfboard', tool: true, ride: 'surf', sell: 55 },   // (in the sea, the action button: on it, paddling; at a surf break, the waves - server/systems/surf.js)
  skateboard: { name: 'Skateboard', tool: true, ride: 'skate', sell: 25 },   // (your own board, in the bag: take it in your hand, ride it - server/systems/skate.js)
  rollerblades: { name: 'Rollerblades', tool: true, ride: 'blades', sell: 25 },   // (put on at a bench: worn, not ridden - server/systems/gear.js)
  parachute: { name: 'Parachute', chute: true, sell: 40 },   // out of an aircraft up in the air, the action button opens it - one jump (server skydive.js)
  bandage: { name: 'Field Bandage', heal: 15, stopBleed: true, sell: 8 },
  coffee:  { name: 'Hot Coffee',    stamina: true, buff: 'coffee', sell: 0 },
  energy:  { name: 'Energy Drink',  stamina: true, buff: 'energy', sell: 0 },
  cocktail: { name: 'Neon Cocktail', stamina: true, buff: 'energy', sell: 0 },
  // bait (what each brings to the hook: shared/fish.js BAITS; one goes per fish hooked - server/systems/fishing.js)
  lure:    { name: 'Spinner Lure',  bait: 1, sell: 5 },
  worms:   { name: 'Nightcrawler Worms', bait: 1, sell: 1 },
  crickets: { name: 'Live Crickets', bait: 1, sell: 1 },
  minnows: { name: 'Bait Minnows',  bait: 1, sell: 2 },
  shrimp:  { name: 'Live Shrimp',   bait: 1, sell: 2 },
  squid:   { name: 'Squid Strips',  bait: 1, sell: 4 },
  doughballs: { name: 'Dough Balls', bait: 1, sell: 1 },
  chum:    { name: 'Bucket of Chum', bait: 1, sell: 6 },
  dryfly:  { name: 'Dry Flies',     bait: 1, sell: 4 },
  glowlure: { name: 'Glow Squid Lure', bait: 1, night: true, sell: 4 },
  // the rods (the Fishing Pole is a weapon slot: 'rod'); the one made for the water you face is the one you fish with
  caneRod: { name: 'Cane Pole', tool: true, rod: true, sell: 6 },
  baitcaster: { name: 'Baitcaster Rod', tool: true, rod: true, sell: 60 },
  flyRod:  { name: 'Fly Rod', tool: true, rod: true, sell: 80 },
  surfRod: { name: 'Surf Rod', tool: true, rod: true, sell: 110 },
  gameRod: { name: 'Big-Game Rod', tool: true, rod: true, sell: 500 },
  bass:    { name: 'Common Green Bass', fish: 1, sell: 35 },
  catfish: { name: 'Night Catfish',     fish: 2, sell: 70 },
  salmon:  { name: 'Rare Silver Salmon', fish: 3, sell: 120 },
  tuna:    { name: 'Legendary Bluefin Tuna', fish: 4, sell: 480 },
  grouper: { name: 'Giant Grouper',     fish: 3, deep: true, sell: 150 },
  swordfish: { name: 'Swordfish',       fish: 4, deep: true, sell: 260 },
  marlin:  { name: 'Blue Marlin',       fish: 5, deep: true, sell: 420 },
  purse:   { name: 'Snatched Purse',    loot: true, sell: 180 },
  bonds:   { name: 'Bearer Bonds',      loot: true, sell: 140 },
  jewelry: { name: 'Diamond Earrings',  loot: true, sell: 220 },
  scrap:   { name: 'Component Scrap',   loot: true, mat: 'metal', sell: 30 },   // (mat: a building material - shared/homeups.js MATS)
  wallet:  { name: 'Lost Wallet',       loot: true, sell: 60 },
  // fruit picked at the orchard and the vineyard: eat it for a little health (it doesn't stop bleeding), or sell it
  apple:   { name: 'Crisp Apple',       food: true, heal: 6, sell: 3 },
  orange:  { name: 'Sweet Orange',      food: true, heal: 6, sell: 4 },
  grapes:  { name: 'Bunch of Grapes',   food: true, heal: 8, sell: 6 },
  // food and drink from the new places' counters (the winery, the stands, the snack carts, the market)
  hotdog:  { name: 'Hot Dog',           food: true, heal: 15, sell: 0 },
  bread:   { name: 'Fresh Bread',       food: true, heal: 12, sell: 0 },
  honey:   { name: 'Lavender Honey',    food: true, heal: 10, sell: 8 },
  lavender: { name: 'Lavender Bunch',   sell: 4 },
  nugget:  { name: 'Gold Nugget',       loot: true, sell: 90 },   // (chipped out at the Old Granite Mine)
  quartz:  { name: 'Quartz Crystal',    loot: true, sell: 12 },
  doubloon: { name: 'Old Doubloon',     loot: true, sell: 70 },   // (found in the wreck on Wreck Island)
  // found wild (shared/foraging.js): mushrooms on the redwood floor, the tidepools' rare golden stars
  goldTrumpet: { name: 'Golden Trumpets', food: true, heal: 8, sell: 12 },
  bunCap:  { name: 'Bun Caps',          food: true, heal: 8, sell: 10 },
  shelfOyster: { name: 'Shelf Oysters', food: true, heal: 6, sell: 8 },
  redcap:  { name: 'Redcap Toadstool',  loot: true, sell: 2 },      // (pretty and poisonous: nobody eats one)
  ghostglass: { name: 'Ghostglass Caps', loot: true, illegal: true, sell: 0 },   // the glowing hallucinogen: only the black market buys them, and the police take them
  goldStar: { name: 'Golden Star',      loot: true, sell: 150 },    // a rare sea star that glows, from the tidepools
  drill:    { name: 'Thermal Drill',    tool: true, illegal: true, sell: 0 },   // set on a bank's vault door: a heist (server/systems/heist.js); only the black market sells one, and the police take it
  // the wilds' finds (Nature-D1, shared/foraging.js: where each is found, and who buys it) and the tools two of them take
  wildBerries: { name: 'Wild Berries',  food: true, heal: 6, sell: 4 },
  wildHerbs: { name: 'Wild Herbs',      sell: 7 },
  wildHoneycomb: { name: 'Wild Honeycomb', food: true, heal: 14, sell: 28 },
  blackTruffle: { name: 'Black Truffle', loot: true, sell: 160 },
  geode:   { name: 'Geode',             loot: true, sell: 60 },
  amethystGeode: { name: 'Amethyst Geode', loot: true, sell: 240 },
  fossilFern: { name: 'Fern Fossil',    loot: true, sell: 70 },
  ammonite: { name: 'Ammonite Fossil',  loot: true, sell: 130 },
  arrowhead: { name: 'Old Arrowhead',   loot: true, sell: 45 },
  riverMussels: { name: 'River Mussels', food: true, heal: 5, sell: 3 },
  riverPearl: { name: 'River Pearl',    loot: true, sell: 210 },
  goldFlakes: { name: 'Gold Flakes',    loot: true, sell: 16 },
  antlerShed: { name: 'Shed Antler',    game: true, sell: 30 },
  eagleFeather: { name: 'Eagle Feather', protected: true, sell: 0 },   // (eagles are protected: nobody buys one - it fletches arrows: MATERIALS.feathers)
  trowel:  { name: 'Garden Trowel',     tool: true, sell: 6 },
  // (the Thief's own work, 12-29 - rules-thieving.js: the kit, used from the bag or the quick bar; what a house has worth taking)
  thiefkit: { name: 'Thief\'s Kit', tool: true, fun: 'kit', sell: 60 }, candlesticks: { name: 'Silver Candlesticks', loot: true, sell: 95 }, goldWatch: { name: 'Gold Watch', loot: true, sell: 210 }, laptop: { name: 'Laptop', loot: true, sell: 150 },
  shovel: { name: 'Shovel', tool: true, sell: 18 }, mapScrap: { name: 'Map Scrap', fun: 'map', sell: 90 },
  goldPan: { name: 'Gold Pan',          tool: true, sell: 12 },
  // hunting (server/systems/hunting.js, shared/fauna.js): what a field-dressed animal gives - meat, a hide or a pelt
  // (graded: see GRADED below), the parts the trappers pay for - and the meat cooked over a fire. Cooked game is
  // hearty: it heals and builds you up (a while of more health: HEARTY_HP, HEARTY_S in rules.js).
  venison: { name: 'Raw Venison',       game: true, sell: 9 },
  elkMeat: { name: 'Raw Elk',           game: true, sell: 12 },
  mooseMeat: { name: 'Raw Moose',       game: true, sell: 14 },
  boarMeat: { name: 'Raw Boar',         game: true, sell: 10 },
  bearMeat: { name: 'Raw Bear Meat',    game: true, sell: 12 },
  grizzlyMeat: { name: 'Raw Grizzly Meat', game: true, sell: 14 },
  cougarMeat: { name: 'Raw Lion Meat',  game: true, sell: 8 },
  goatMeat: { name: 'Raw Goat',         game: true, sell: 9 },
  gameMeat: { name: 'Raw Game Meat',    game: true, sell: 5 },
  rabbitMeat: { name: 'Raw Rabbit',     game: true, sell: 4 },
  birdMeat: { name: 'Raw Bird',         game: true, sell: 4 },
  turkeyMeat: { name: 'Raw Turkey',     game: true, sell: 8 },
  gooseMeat: { name: 'Raw Goose',       game: true, sell: 7 },
  venisonSteak: { name: 'Venison Steak', food: true, heal: 35, hearty: true, sell: 16 },
  elkSteak: { name: 'Elk Steak',        food: true, heal: 40, hearty: true, sell: 20 },
  mooseRoast: { name: 'Moose Roast',    food: true, heal: 45, hearty: true, sell: 24 },
  boarChops: { name: 'Boar Chops',      food: true, heal: 35, hearty: true, sell: 18 },
  bearStew: { name: 'Bear Stew',        food: true, heal: 45, hearty: true, sell: 22 },
  goatStew: { name: 'Goat Stew',        food: true, heal: 35, hearty: true, sell: 16 },
  gameSteak: { name: 'Game Steak',      food: true, heal: 25, sell: 10 },
  rabbitRoast: { name: 'Roast Rabbit',  food: true, heal: 18, sell: 8 },
  roastBird: { name: 'Roast Bird',      food: true, heal: 18, sell: 8 },
  roastTurkey: { name: 'Roast Turkey',  food: true, heal: 30, hearty: true, sell: 14 },
  roastGoose: { name: 'Roast Goose',    food: true, heal: 28, hearty: true, sell: 13 },
  deerHide: { name: 'Deer Hide',        game: true, pelt: true, sell: 30 },
  elkHide: { name: 'Elk Hide',          game: true, pelt: true, sell: 45 },
  mooseHide: { name: 'Moose Hide',      game: true, pelt: true, sell: 55 },
  goatHide: { name: 'Mountain Goat Hide', game: true, pelt: true, sell: 34 },
  boarHide: { name: 'Boar Hide',        game: true, pelt: true, sell: 28 },
  bearPelt: { name: 'Black Bear Pelt',  game: true, pelt: true, sell: 85 },
  grizzlyPelt: { name: 'Grizzly Pelt',  game: true, pelt: true, sell: 150 },
  cougarPelt: { name: 'Mountain Lion Pelt', game: true, pelt: true, sell: 120 },
  bobcatPelt: { name: 'Bobcat Pelt',    game: true, pelt: true, sell: 60 },
  coyotePelt: { name: 'Coyote Pelt',    game: true, pelt: true, sell: 24 },
  wolfPelt: { name: 'Gray Wolf Pelt',  game: true, pelt: true, sell: 95 },
  redFoxPelt: { name: 'Red Fox Pelt',   game: true, pelt: true, sell: 55 },
  greyFoxPelt: { name: 'Gray Fox Pelt', game: true, pelt: true, sell: 50 },
  raccoonPelt: { name: 'Raccoon Pelt',  game: true, pelt: true, sell: 14 },
  beaverPelt: { name: 'Beaver Pelt',    game: true, pelt: true, sell: 60 },
  otterPelt: { name: 'River Otter Pelt', game: true, pelt: true, sell: 75 },
  rabbitPelt: { name: 'Rabbit Pelt',    game: true, pelt: true, sell: 10 },
  squirrelPelt: { name: 'Squirrel Pelt', game: true, pelt: true, sell: 6 },
  antlers: { name: 'Deer Antlers',      game: true, sell: 45 },
  elkAntlers: { name: 'Elk Antlers',    game: true, sell: 70 },
  mooseAntlers: { name: 'Moose Antlers', game: true, sell: 90 },
  goatHorns: { name: 'Mountain Goat Horns', game: true, sell: 40 },
  boarTusks: { name: 'Boar Tusks',      game: true, sell: 35 },
  bearClaws: { name: 'Bear Claws',      game: true, sell: 40 },
  cougarFangs: { name: 'Lion Fangs',    game: true, sell: 50 },
  castoreum: { name: 'Castoreum',       game: true, sell: 30 },   // (beaver musk: the perfumers pay for it)
  quailFeathers: { name: 'Quail Plumes', game: true, sell: 3 },
  pheasantFeathers: { name: 'Pheasant Tail Feathers', game: true, sell: 6 },
  turkeyFeathers: { name: 'Turkey Feathers', game: true, sell: 5 },
  duckFeathers: { name: 'Duck Feathers', game: true, sell: 3 },
  gooseFeathers: { name: 'Goose Down',  game: true, sell: 4 },
  // the hunter's gear: the ghillie cloak (in the bag, it's worn: the animals see you far less - wildlife.js), cover
  // scent (dab it on and no animal smells you for a few minutes, whichever way the wind blows)
  camoCloak: { name: 'Ghillie Camo Cloak', tool: true, camo: true, sell: 150 },
  coverScent: { name: 'Cover Scent', buff: 'scent', sell: 4 },
  // made from hides and pelts at a trapper's cabin or the lodge's work bench (CRAFTS): clothing and furs the city's
  // clothing shops pay best for
  leatherGloves: { name: 'Leather Gloves', crafted: true, sell: 70 },
  moccasins: { name: 'Moccasins', crafted: true, sell: 95 },
  furHat: { name: 'Fur Trapper Hat', crafted: true, sell: 130 },
  buckskinJacket: { name: 'Buckskin Jacket', crafted: true, sell: 240 },
  bearCoat: { name: 'Bearskin Coat', crafted: true, sell: 420 },
  bearRug: { name: 'Grizzly Rug', crafted: true, sell: 560 },
  lemonade: { name: 'Lemonade',         stamina: true, buff: 'coffee', sell: 0 },
  cider:   { name: 'Apple Cider',       stamina: true, buff: 'coffee', sell: 0 },
  // the Rusty Spur's bar (task #366)
  beer:    { name: 'Cold Beer',         buff: 'wine', sell: 0 },
  whiskey: { name: 'Shot of Rye',       stamina: true, buff: 'energy', sell: 0 },
  redwine: { name: 'Willow River Red',  buff: 'wine', sell: 12 },   // a glass or two: you heal faster for a couple of minutes
  whitewine: { name: 'Willow River White', buff: 'wine', sell: 12 },
  // The Grand Theatre's counter (shared/cinema.js): a ticket gets you a seat in a screen (server/systems/cinema.js); popcorn's eaten
  filmTicket: { name: 'Movie Ticket',     sell: 0 },
  popcorn: { name: 'Popcorn',           food: true, heal: 8, sell: 0 },
  // cooked at home from what's in the fridge (server/systems/homeinside.js cook: the owner's 10-06 "home life: cooking")
  homeMeal: { name: 'Home-cooked Meal',  food: true, heal: 60, hearty: true, sell: 0, cooked: true },
};

// Hides and pelts come in grades (shared/fauna.js gradeOf: how cleanly it was taken, and skinned with a hunting
// knife or not): the plain id is a good one; id_1 a poor one (torn, holed), id_3 a perfect one. The rare pure white
// animals give a legendary pelt of their own (legend_<kind>), worth a great deal to the right buyer.
export const GRADED = Object.keys(ITEMS).filter((id) => ITEMS[id].pelt);
for (const id of GRADED) {
  const b = ITEMS[id];
  ITEMS[id + '_1'] = { name: 'Poor ' + b.name, game: true, pelt: true, grade: 1, base: id, sell: Math.max(1, Math.round(b.sell * 0.45)) };
  ITEMS[id + '_3'] = { name: 'Perfect ' + b.name, game: true, pelt: true, grade: 3, base: id, sell: Math.round(b.sell * 1.75) };
}
for (const [kind, S] of Object.entries(SPECIES)) {
  if (!S.legend) continue;
  const big = { tiny: 220, small: 380, medium: 650, large: 950, huge: 1300 }[S.size] || 500;
  ITEMS['legend_' + kind] = { name: `Pelt of ${S.legend.name.replace(/^the /, 'the ')}`, game: true, pelt: true, legendary: kind, sell: big };
}
// the pelt / hide item of a species (the loot entry that is a pelt), or null
export const peltOf = (kind) => { const S = SPECIES[kind]; const e = S && S.loot.find(([id]) => ITEMS[id] && ITEMS[id].pelt); return e ? e[0] : null; };
// an item id with its grade (2: the plain id)
export const graded = (id, g) => (ITEMS[id] && ITEMS[id].pelt && g !== 2 && ITEMS[id + '_' + g] ? id + '_' + g : id);

// What the trapper's cabins and the lodge's work bench make (economy.js): needs [[material, n]], a material an item
// id - any grade of a hide or pelt counts, the poorest used first - or a group (MATERIALS); gives the item, or ammo
// [weapon, n] (arrows fletched with feathers). The legendary pelts are too good to cut up.
export const MATERIALS = {
  feathers: ['quailFeathers', 'pheasantFeathers', 'turkeyFeathers', 'duckFeathers', 'gooseFeathers', 'eagleFeather'],
  furs: ['raccoonPelt', 'redFoxPelt', 'greyFoxPelt', 'beaverPelt', 'otterPelt', 'coyotePelt', 'wolfPelt', 'bobcatPelt'],
  heavyHide: ['elkHide', 'mooseHide'],
};
export const MATERIAL_NAME = { feathers: 'feathers', furs: 'furs (fox, raccoon, beaver, otter, coyote, wolf, bobcat)', heavyHide: 'elk or moose hide' };
export const CRAFTS = [
  { id: 'arrows', name: 'Fletch 8 arrows', needs: [['feathers', 2]], ammo: ['bow', 8] },
  { id: 'leatherGloves', needs: [['deerHide', 1]] },
  { id: 'moccasins', needs: [['heavyHide', 1]] },
  { id: 'furHat', needs: [['furs', 2]] },
  { id: 'buckskinJacket', needs: [['deerHide', 3]] },
  { id: 'camoCloak', needs: [['deerHide', 2], ['rabbitPelt', 2]] },
  { id: 'bearCoat', needs: [['bearPelt', 1], ['deerHide', 1]] },
  { id: 'bearRug', needs: [['grizzlyPelt', 1]] },
];
// the items that count as a material, poorest first
export function materialIds(mat) {
  const out = [];
  for (const b of MATERIALS[mat] || [mat]) for (const id of ITEMS[b] && ITEMS[b].pelt ? [b + '_1', b, b + '_3'] : [b]) if (ITEMS[id]) out.push(id);
  return out;
}
export const CRAFTED = Object.keys(ITEMS).filter((id) => ITEMS[id].crafted);

// What kind of thing an item is (the bag's sections and the dev give menu).
export const ITEM_CATS = [
  { id: 'tools', name: 'Tools & equipment' }, { id: 'medical', name: 'Medical' }, { id: 'drinks', name: 'Drinks' },
  { id: 'bait', name: 'Fishing bait' }, { id: 'fish', name: 'Fish' }, { id: 'food', name: 'Food' }, { id: 'game', name: 'Game & hides' },
  { id: 'crafted', name: 'Crafted goods' }, { id: 'materials', name: 'Building materials' }, { id: 'loot', name: 'Loot & valuables' },
];
// ---- Lights to carry (task #359) and felling trees (task #358): their items ---------------------------------------
// The lights (shared/lights.js): switched on and off like the flashlight, run on batteries (one set goes in when the
// last runs flat); flares and glow sticks are lit once and burn out. The cutting tools (shared/felling.js): in the bag,
// the best one you carry does the cutting (hold the action button facing a tree); the chainsaw runs on its fuel cans.
Object.assign(ITEMS, {
  headlamp:  { name: 'Headlamp', tool: true, light: true, sell: 14 },
  hardhat:   { name: 'Hard Hat with Lamp', tool: true, light: true, sell: 22 },
  lantern:   { name: 'Lantern', tool: true, light: true, sell: 16 },
  flare:     { name: 'Road Flare', light: true, burn: true, gear: true, sell: 3 },
  glowstick: { name: 'Glow Stick', light: true, burn: true, gear: true, sell: 1 },
  batteries: { name: 'Batteries', gear: true, sell: 2 },
  hatchet:   { name: 'Hatchet', tool: true, fell: true, sell: 12 },
  axe:       { name: 'Axe', tool: true, fell: true, sell: 36 },
  fellaxe:   { name: 'Felling Axe', tool: true, fell: true, sell: 80 },
  chainsaw:  { name: 'Chainsaw', tool: true, fell: true, sell: 200 },
  sawfuel:   { name: 'Chainsaw Fuel', gear: true, sell: 4 },
});
const LIGHT_KIT = [
  { kind: 'item', id: 'headlamp', price: LIGHT_PRICES.headlamp, qty: 1 }, { kind: 'item', id: 'lantern', price: LIGHT_PRICES.lantern, qty: 1 },
  { kind: 'item', id: 'batteries', price: LIGHT_PRICES.batteries, qty: 2 }, { kind: 'item', id: 'glowstick', price: LIGHT_PRICES.glowstick, qty: 3 },
];
const FELL_KIT = [
  { kind: 'item', id: 'hatchet', price: FELL_TOOL_PRICES.hatchet, qty: 1 }, { kind: 'item', id: 'axe', price: FELL_TOOL_PRICES.axe, qty: 1 },
  { kind: 'item', id: 'fellaxe', price: FELL_TOOL_PRICES.fellaxe, qty: 1 }, { kind: 'item', id: 'chainsaw', price: FELL_TOOL_PRICES.chainsaw, qty: 1 },
  { kind: 'item', id: 'sawfuel', price: FELL_TOOL_PRICES.sawfuel, qty: 1 },
];
// ---- end lights and felling items ----
export function itemCat(id) {
  const it = ITEMS[id];
  if (!it) return null;
  return it.tool || it.gear ? 'tools' : it.food ? 'food' : it.heal ? 'medical' : it.buff || it.stamina ? 'drinks' : it.bait ? 'bait' : it.fish ? 'fish' : it.game ? 'game' : it.crafted ? 'crafted' : it.mat ? 'materials' : 'loot';
}

// GDD §8 crate rarity tiers
export const CRATE_TIERS = [
  null,
  { tier: 1, name: 'Standard Box (Wood)',     min: 150,  max: 320,  contraband: false },
  { tier: 2, name: 'Industrial Barrel (Steel)', min: 420, max: 850, contraband: false },
  { tier: 3, name: 'Secure Vault (Iron)',     min: 1600, max: 3200, contraband: true },
  { tier: 4, name: 'Legendary Case (Carbon-Gold)', min: 5000, max: 9500, contraband: true },
];

// GDD §9 loot bag tiers by total value
export function bagTier(value) {
  if (value < 300) return 1;
  if (value < 1500) return 2;
  if (value < 6000) return 3;
  return 4;
}
export const BAG_NAMES = [null, 'Canvas Duffel', 'Tactical Backpack', 'Security Case', 'Gold Lockbox'];

// The backpack you drop when you die (cargo.dropEverything): everything you carried but the cash, which falls
// beside it as a pile of notes. Its look goes by what the gear in it is worth, from a plain canvas pack to a
// glowing gold legendary one (col: the rarity's colour on the radar and the label). On the wire a pack's
// tier is 4 + its rarity (5-9: client/art2/game/actors.js bagModel).
export const PACK_TIERS = [
  null,
  { name: 'Backpack', rarity: 'Common', min: 0, col: '#cfcfcf' },
  { name: 'Trail Pack', rarity: 'Uncommon', min: 200, col: '#62d46a' },
  { name: 'Tactical Pack', rarity: 'Rare', min: 800, col: '#52a8ff' },
  { name: 'Elite Pack', rarity: 'Epic', min: 2500, col: '#bb78ff' },
  { name: 'Legendary Pack', rarity: 'Legendary', min: 8000, col: '#ffb83d' },
];
export function packTier(value) {
  let t = 1;
  for (let i = 2; i < PACK_TIERS.length; i++) if (value >= PACK_TIERS[i].min) t = i;
  return t;
}
export const PACK_WIRE = 4;   // a pack's tier on the wire: PACK_WIRE + its rarity

// What the hunting buyers take: every game item (meat, hides and pelts in every grade, the legends, the parts) and
// the cooked game; payFor: what they pay - the usual price times k
function GAME_GOODS() { return Object.keys(ITEMS).filter((id) => ITEMS[id].game || (ITEMS[id].food && COOKED.has(id))); }
const COOKED = new Set(['venisonSteak', 'elkSteak', 'mooseRoast', 'boarChops', 'bearStew', 'goatStew', 'gameSteak', 'rabbitRoast', 'roastBird', 'roastTurkey', 'roastGoose']);
const COOKED_OR_RAW = (id) => COOKED.has(id) || (ITEMS[id].game && /Meat$|^venison$/.test(id));
function payFor(ids, k) { const o = {}; for (const id of ids) o[id] = Math.round(ITEMS[id].sell * k); return o; }

// Shop catalogs: buy = [{kind:'weapon'|'ammo'|'item'|'vehicle'|'service', id, price, qty}], sells = item ids accepted.
export const SHOPS = {
  gunshop: { title: 'Iron Sights Arms', buy: [
    { kind: 'weapon', id: 'pistol', price: GUN_PRICES.pistol }, { kind: 'weapon', id: 'revolver', price: 700 },
    { kind: 'weapon', id: 'shotgun', price: 950 }, { kind: 'weapon', id: 'rifle', price: 1600 },
    { kind: 'ammo', id: 'pistol', price: 30, qty: 12 }, { kind: 'ammo', id: 'revolver', price: 30, qty: 6 },
    { kind: 'ammo', id: 'shotgun', price: 40, qty: 6 }, { kind: 'ammo', id: 'rifle', price: 60, qty: 20 },
    { kind: 'weapon', id: 'pepper', price: 80 }, { kind: 'ammo', id: 'pepper', price: 15, qty: 6 },
    { kind: 'weapon', id: 'crossbow', price: 620 }, { kind: 'ammo', id: 'crossbow', price: 32, qty: 8 },
    { kind: 'weapon', id: 'netgun', price: 1150 }, { kind: 'ammo', id: 'netgun', price: 60, qty: 3 },
  ] },
  sports: { title: 'Home Run Sports', buy: [
    { kind: 'weapon', id: 'bat', price: 120 }, { kind: 'weapon', id: 'rod', price: 60 },
    { kind: 'weapon', id: 'pepper', price: 70 }, { kind: 'ammo', id: 'pepper', price: 15, qty: 6 },
    { kind: 'item', id: 'lure', price: 20, qty: 3 }, { kind: 'item', id: 'surfboard', price: SURFBOARD_PRICE, qty: 1 }, { kind: 'item', id: 'rollerblades', price: ROLLERBLADES_PRICE, qty: 1 }, { kind: 'item', id: 'parachute', price: PARACHUTE_PRICE, qty: 1 },
  ] },
  hardware: { title: 'Nail & Gear Hardware', buy: [
    { kind: 'weapon', id: 'knife', price: 90 }, { kind: 'weapon', id: 'crowbar', price: 110 },
    { kind: 'weapon', id: 'sledge', price: 260 }, { kind: 'item', id: 'flashlight', price: FLASHLIGHT_PRICE, qty: 1 },
    ...LIGHT_KIT, { kind: 'item', id: 'hardhat', price: LIGHT_PRICES.hardhat, qty: 1 }, { kind: 'weapon', id: 'heavyflash', price: LIGHT_PRICES.heavyflash }, ...FELL_KIT, { kind: 'item', id: 'shovel', price: 60, qty: 1 },   // (lights and felling: #358, #359)
  ] },
  pharmacy: { title: 'MediMart Pharmacy', buy: [
    { kind: 'item', id: 'medkit', price: 80, qty: 1 }, { kind: 'item', id: 'bandage', price: 25, qty: 1 }, { kind: 'item', id: 'revivekit', price: REVIVE_KIT_PRICE, qty: 1 },
  ] },
  coffee: { title: 'Bean Machine Coffee', buy: [{ kind: 'item', id: 'coffee', price: 6, qty: 1 }] },
  convenience: { title: 'Corner Store', buy: [{ kind: 'item', id: 'energy', price: 9, qty: 1 }, { kind: 'item', id: 'coffee', price: 7, qty: 1 }, { kind: 'item', id: 'bandage', price: 30, qty: 1 }, { kind: 'item', id: 'flashlight', price: FLASHLIGHT_PRICE, qty: 1 }], sells: ['apple', 'orange', 'grapes'] },
  gasstation: { title: "Gas 'n Go", buy: [{ kind: 'item', id: 'energy', price: 9, qty: 1 }, { kind: 'item', id: 'coffee', price: 7, qty: 1 }, { kind: 'item', id: 'bandage', price: 30, qty: 1 }, { kind: 'item', id: 'flashlight', price: FLASHLIGHT_PRICE, qty: 1 },
    { kind: 'item', id: 'flare', price: LIGHT_PRICES.flare, qty: 2 }, { kind: 'item', id: 'glowstick', price: LIGHT_PRICES.glowstick, qty: 3 }, { kind: 'item', id: 'batteries', price: LIGHT_PRICES.batteries + 2, qty: 2 }, { kind: 'item', id: 'sawfuel', price: FELL_TOOL_PRICES.sawfuel, qty: 1 }], sells: ['apple', 'orange', 'grapes'] },
  club: { title: 'The Club', buy: [{ kind: 'item', id: 'cocktail', price: 18, qty: 1 }, { kind: 'item', id: 'energy', price: 12, qty: 1 }] },
  vending: { title: 'Vending Machine', buy: [{ kind: 'item', id: 'energy', price: 8, qty: 1 }] },
  pawn: { title: 'Second Chance Pawn', buy: [
    { kind: 'weapon', id: 'pistol', price: GUN_PRICES.pawnPistol }, { kind: 'weapon', id: 'bat', price: 80 }, { kind: 'weapon', id: 'knife', price: 60 },
    { kind: 'weapon', id: 'sword', price: 650 }, { kind: 'item', id: 'mapScrap', price: 350, qty: 1 },
  ], sells: ['purse', 'bonds', 'jewelry', 'candlesticks', 'goldWatch', 'laptop', 'scrap', 'wallet', 'medkit', 'nugget', 'quartz', 'doubloon', 'goldStar', 'redcap', 'mapScrap'], sellsWeapons: true },
  fence: { title: 'Back-Alley Exchange (Black Market)', buy: [
    { kind: 'weapon', id: 'smg', price: 1300 }, { kind: 'ammo', id: 'smg', price: 50, qty: 30 },
    { kind: 'weapon', id: 'spistol', price: 950 }, { kind: 'ammo', id: 'spistol', price: 40, qty: 10 },
    { kind: 'weapon', id: 'rocket', price: 6000 }, { kind: 'ammo', id: 'rocket', price: 400, qty: 1 },
    { kind: 'weapon', id: 'katana', price: 1500 },
    { kind: 'weapon', id: 'grenade', price: 450 }, { kind: 'ammo', id: 'grenade', price: 140, qty: 1 },
    { kind: 'weapon', id: 'arifle', price: 2600 }, { kind: 'ammo', id: 'arifle', price: 80, qty: 30 },
    { kind: 'item', id: 'thiefkit', price: 180, qty: 1 }, { kind: 'item', id: 'drill', price: DRILL_PRICE, qty: 1 },
  ], sells: ['purse', 'bonds', 'jewelry', 'candlesticks', 'goldWatch', 'laptop', 'ghostglass', 'goldStar'], sellPrice: { ghostglass: FORAGE_FENCE_GHOSTGLASS, goldStar: 175 } },
  tackle: { title: 'Hook & Line Bait and Tackle', buy: [
    { kind: 'item', id: 'caneRod', price: 25, qty: 1 }, { kind: 'weapon', id: 'rod', price: 60 }, { kind: 'item', id: 'baitcaster', price: 240, qty: 1 }, { kind: 'item', id: 'flyRod', price: 300, qty: 1 }, { kind: 'item', id: 'surfRod', price: 380, qty: 1 },
    { kind: 'item', id: 'worms', price: 10, qty: 5 }, { kind: 'item', id: 'crickets', price: 10, qty: 5 }, { kind: 'item', id: 'minnows', price: 15, qty: 5 }, { kind: 'item', id: 'doughballs', price: 8, qty: 5 },
    { kind: 'item', id: 'shrimp', price: 20, qty: 5 }, { kind: 'item', id: 'squid', price: 35, qty: 3 }, { kind: 'item', id: 'dryfly', price: 30, qty: 3 }, { kind: 'item', id: 'glowlure', price: 30, qty: 3 }, { kind: 'item', id: 'lure', price: 20, qty: 3 },
    { kind: 'weapon', id: 'huntrifle', price: 1100 }, { kind: 'ammo', id: 'huntrifle', price: 40, qty: 10 },
    { kind: 'weapon', id: 'flaregun', price: 170 }, { kind: 'ammo', id: 'flaregun', price: 28, qty: 4 },
  ], sells: ['bass', 'catfish', 'salmon', 'tuna', 'grouper', 'swordfish', 'marlin'] },
  fishmarket: { title: 'Dockside Fish Market', buy: [{ kind: 'weapon', id: 'rod', price: 75 }, { kind: 'item', id: 'surfRod', price: 400, qty: 1 }, { kind: 'item', id: 'shrimp', price: 22, qty: 5 }, { kind: 'item', id: 'squid', price: 35, qty: 3 }, { kind: 'item', id: 'chum', price: 40, qty: 3 }, { kind: 'item', id: 'lure', price: 25, qty: 3 }], sells: ['bass', 'catfish', 'salmon', 'tuna', 'grouper', 'swordfish', 'marlin'] },
  charter: { title: 'Pelican Key Charters', buy: [{ kind: 'weapon', id: 'rod', price: 90 }, { kind: 'item', id: 'surfRod', price: 400, qty: 1 }, { kind: 'item', id: 'gameRod', price: 1800, qty: 1 }, { kind: 'item', id: 'squid', price: 35, qty: 3 }, { kind: 'item', id: 'chum', price: 40, qty: 3 }, { kind: 'item', id: 'glowlure', price: 30, qty: 3 }, { kind: 'item', id: 'lure', price: 20, qty: 3 }], sells: ['grouper', 'swordfish', 'marlin', 'tuna', 'salmon'] },
  smuggler: { title: "Smuggler's Den (members only)", buy: [
    { kind: 'weapon', id: 'smg', price: 1100 }, { kind: 'ammo', id: 'smg', price: 45, qty: 30 },
    { kind: 'weapon', id: 'rocket', price: 5200 }, { kind: 'ammo', id: 'rocket', price: 350, qty: 1 },
    { kind: 'weapon', id: 'grenade', price: 380 }, { kind: 'ammo', id: 'grenade', price: 120, qty: 1 },
    { kind: 'weapon', id: 'arifle', price: 2300 }, { kind: 'ammo', id: 'arifle', price: 70, qty: 30 },
    { kind: 'weapon', id: 'flamer', price: 4800 }, { kind: 'ammo', id: 'flamer', price: 120, qty: 60 },
    { kind: 'weapon', id: 'sam', price: 9000 }, { kind: 'ammo', id: 'sam', price: 650, qty: 1 },
    { kind: 'weapon', id: 'shotgun', price: 700 }, { kind: 'ammo', id: 'shotgun', price: 40, qty: 12 },
    { kind: 'weapon', id: 'spistol', price: 850 }, { kind: 'ammo', id: 'spistol', price: 35, qty: 10 },
  ], sells: ['purse', 'bonds', 'jewelry'] },
  clothing: { title: 'Threads Outfitters', buy: [{ kind: 'service', id: 'outfit', price: 120 }], sells: CRAFTED, sellPrice: payFor(CRAFTED, 1.5) },   // (the city pays best for furs and buckskin)
  // the designed places' counters (shared/naturesites.js); sellPrice: what this counter pays, when it beats the usual
  winery: { title: 'Willow River Winery - Tasting Room', buy: [{ kind: 'item', id: 'redwine', price: 30, qty: 1 }, { kind: 'item', id: 'whitewine', price: 30, qty: 1 }, { kind: 'item', id: 'bread', price: 8, qty: 1 }], sells: ['grapes'], sellPrice: { grapes: 10 } },
  fruitstand: { title: 'Willow River Orchard Stand', buy: [{ kind: 'item', id: 'cider', price: 6, qty: 1 }, { kind: 'item', id: 'apple', price: 4, qty: 3 }, { kind: 'item', id: 'orange', price: 5, qty: 3 }], sells: ['apple', 'orange'], sellPrice: { apple: 5, orange: 6 } },
  market: { title: 'Old Town Market', buy: [{ kind: 'item', id: 'bread', price: 7, qty: 1 }, { kind: 'item', id: 'apple', price: 4, qty: 3 }, { kind: 'item', id: 'orange', price: 5, qty: 3 }, { kind: 'item', id: 'grapes', price: 8, qty: 2 }, { kind: 'item', id: 'honey', price: 14, qty: 1 }], sells: ['apple', 'orange', 'grapes', 'honey', 'lavender', 'goldTrumpet', 'bunCap', 'shelfOyster'], sellPrice: { goldTrumpet: 18, bunCap: 15, shelfOyster: 11 } },
  snack: { title: 'Snack Cart', buy: [{ kind: 'item', id: 'hotdog', price: 6, qty: 1 }, { kind: 'item', id: 'lemonade', price: 4, qty: 1 }, { kind: 'item', id: 'energy', price: 9, qty: 1 }] },
  roadhouse: { title: 'The Rusty Spur - the bar', buy: [{ kind: 'item', id: 'beer', price: 6, qty: 1 }, { kind: 'item', id: 'whiskey', price: 9, qty: 1 }, { kind: 'item', id: 'coffee', price: 4, qty: 1 }, { kind: 'item', id: 'hotdog', price: 7, qty: 1 }] },
  clubhouse: { title: 'The Nineteenth', buy: [{ kind: 'item', id: 'cocktail', price: 20, qty: 1 }, { kind: 'item', id: 'coffee', price: 7, qty: 1 }, { kind: 'item', id: 'redwine', price: 34, qty: 1 }, { kind: 'item', id: 'hotdog', price: 8, qty: 1 }] },
  farmstand: { title: 'Cedar Point Lavender - Farm Stand', buy: [{ kind: 'item', id: 'honey', price: 12, qty: 1 }, { kind: 'item', id: 'lemonade', price: 4, qty: 1 }], sells: ['honey', 'lavender'], sellPrice: { lavender: 6 } },
  salvage: { title: 'Dry Creek Aircraft Salvage', buy: [], sells: ['scrap'], sellPrice: { scrap: 45 } },
  // the hunting places (shared/naturesites.js): the Highland Hunting Lodge sells the whole kit and buys everything a
  // hunter brings in, best of all; the camps' outfitters (by the cliffs, in the desert, at the marsh, on the farmland's
  // edge) keep ammunition, arrows and knives and buy what's hunted round them; the trapper pays most for pelts and
  // parts (and makes clothing from them: CRAFTS); the butcher pays most for meat
  lodge: { title: 'Highland Hunting Lodge', buy: [
    { kind: 'weapon', id: 'huntrifle', price: 900 }, { kind: 'ammo', id: 'huntrifle', price: 35, qty: 10 },
    { kind: 'weapon', id: 'bow', price: 420 }, { kind: 'ammo', id: 'bow', price: 30, qty: 12 },
    { kind: 'weapon', id: 'varmint', price: 520 }, { kind: 'ammo', id: 'varmint', price: 20, qty: 20 },
    { kind: 'weapon', id: 'huntknife', price: 120 }, { kind: 'item', id: 'flashlight', price: FLASHLIGHT_PRICE, qty: 1 }, ...LIGHT_KIT, { kind: 'item', id: 'flare', price: LIGHT_PRICES.flare, qty: 2 }, ...FELL_KIT.slice(0, 3),
    { kind: 'item', id: 'camoCloak', price: 380, qty: 1 }, { kind: 'item', id: 'coverScent', price: 15, qty: 2 }, { kind: 'item', id: 'venisonSteak', price: 30, qty: 1 },
    { kind: 'weapon', id: 'crossbow', price: 560 }, { kind: 'ammo', id: 'crossbow', price: 28, qty: 8 },
    { kind: 'weapon', id: 'firebow', price: 2600 }, { kind: 'ammo', id: 'firebow', price: 70, qty: 6 }],
    sells: [...GAME_GOODS(), ...CRAFTED], sellPrice: payFor(GAME_GOODS(), 1.4), crafts: true },
  huntcamp: { title: 'Hunting Camp Outfitter', buy: [...LIGHT_KIT.slice(0, 3), { kind: 'item', id: 'flare', price: LIGHT_PRICES.flare, qty: 2 }, { kind: 'item', id: 'hatchet', price: FELL_TOOL_PRICES.hatchet, qty: 1 },
    { kind: 'ammo', id: 'huntrifle', price: 40, qty: 10 }, { kind: 'ammo', id: 'bow', price: 34, qty: 12 }, { kind: 'ammo', id: 'varmint', price: 24, qty: 20 },
    { kind: 'weapon', id: 'huntknife', price: 140 }, { kind: 'weapon', id: 'bow', price: 480 }, { kind: 'item', id: 'coverScent', price: 18, qty: 2 },
    { kind: 'item', id: 'bandage', price: 30, qty: 1 }, { kind: 'item', id: 'coffee', price: 8, qty: 1 }],
    sells: GAME_GOODS(), sellPrice: payFor(GAME_GOODS(), 1.15) },
  trapper: { title: "Trapper's Cabin", buy: [{ kind: 'weapon', id: 'huntknife', price: 110 }, { kind: 'ammo', id: 'bow', price: 28, qty: 12 }, { kind: 'item', id: 'coverScent', price: 12, qty: 2 }],
    sells: [...GAME_GOODS().filter((id) => !COOKED_OR_RAW(id)), ...CRAFTED], sellPrice: { ...payFor(GAME_GOODS().filter((id) => !COOKED_OR_RAW(id)), 1.6), ...payFor(CRAFTED, 1.15) }, crafts: true },
  butcher: { title: 'Butcher', buy: [{ kind: 'item', id: 'venisonSteak', price: 28, qty: 1 }, { kind: 'item', id: 'bearStew', price: 34, qty: 1 }, { kind: 'item', id: 'roastTurkey', price: 22, qty: 1 }],
    sells: GAME_GOODS().filter(COOKED_OR_RAW), sellPrice: payFor(GAME_GOODS().filter(COOKED_OR_RAW), 1.8) },
  garage: { title: 'Fresh Coat Garage', buy: [{ kind: 'service', id: 'respray', price: 250 }, { kind: 'service', id: 'wash', price: 20 }, { kind: 'service', id: 'repair', price: 300 }, { kind: 'service', id: 'garage', price: 0 }] },
  dealer: { title: 'Motor Row Dealership', buy: ['cruiser', 'bicycle', 'bmx', 'mtb', 'roadbike', 'cargobike', 'compact', 'hothatch', 'sedan', 'lowrider', 'bike', 'pickup', 'jeep', 'van', 'icecream', 'movingvan', 'flatbed', 'sports', 'muscle', 'convertible',
    // the motorcycles (MC1, task #366)
    'scooter', 'dirtbike', 'caferacer', 'bobber', 'vtwin', 'ratbike', 'chopper', 'tourer', 'bagger', 'trike'].map((id) => ({ kind: 'vehicle', id })) },
  marina: { title: 'Harbor Marina', buy: ['jetski', 'dinghy', 'rib', 'speedboat', 'pontoon', 'sailboat', 'cabincruiser', 'trawler'].map((id) => ({ kind: 'vehicle', id })) },
};


// ---- underground: mining (server/systems/underground.js, shared/underground.js ORES and PICKS) -----------------------
// The pickaxes: tools (never used up; the best one you carry is the one you swing). Their tiers gate the ores: coal and
// copper take any pick, iron and silver an iron one, gold and gems steel, a diamond only the diamond-tipped one.
Object.assign(ITEMS, {
  pickStone: { name: 'Stone Pickaxe',          tool: true, sell: 8 },
  pickIron: { name: 'Iron Pickaxe',            tool: true, sell: 30 },
  pickSteel: { name: 'Steel Pickaxe',          tool: true, sell: 90 },
  pickDiamond: { name: 'Diamond-Tipped Pickaxe', tool: true, sell: 400 },
  coal: { name: 'Coal',                        loot: true, sell: 5 },
  copperOre: { name: 'Copper Ore',             loot: true, mat: 'metal', sell: 12 },
  ironOre: { name: 'Iron Ore',                 loot: true, mat: 'metal', sell: 16 },
  silverOre: { name: 'Silver Ore',             loot: true, sell: 34 },
  goldOre: { name: 'Gold Ore',                 loot: true, sell: 70 },
  gem: { name: 'Rough Gemstone',               loot: true, sell: 110 },
  diamond: { name: 'Rough Diamond',            loot: true, sell: 320 },
  // building stone: knocked loose round a vein as you mine it (server underground.js), sold at the hardware store - for
  // your home's upgrades and the workbench (shared/homeups.js MATS: unload it at your garage)
  stone: { name: 'Building Stone',             mat: 'stone', sell: 6 },
});
export const ORE_ITEMS = ['coal', 'copperOre', 'ironOre', 'silverOre', 'goldOre', 'gem', 'diamond'];
const PICK_OFFERS = (ids) => ids.map((id) => ({ kind: 'item', id, price: PICK_PRICES[id], qty: 1 }));
SHOPS.hardware.buy.push(...PICK_OFFERS(['pickStone', 'pickIron', 'pickSteel']), { kind: 'item', id: 'stone', price: STONE_PRICE, qty: 1 });
SHOPS.huntcamp.buy.push(...PICK_OFFERS(['pickStone', 'pickIron', 'pickSteel', 'pickDiamond']));
SHOPS.pawn.sells.push(...ORE_ITEMS);
// the assay office at the Granite Quarry (shared/countryside.js): it buys ore best, and sells the pickaxes
SHOPS.assay = { title: 'Granite Quarry Assay Office', buy: PICK_OFFERS(['pickStone', 'pickIron', 'pickSteel', 'pickDiamond']), sells: ORE_ITEMS.concat(['nugget', 'quartz']),
  sellPrice: Object.fromEntries(ORE_ITEMS.concat(['nugget', 'quartz']).map((id) => [id, Math.round(ITEMS[id].sell * ASSAY_PAYS)])) };
// who buys the wilds' finds (Nature-D1), and where the trowel and the gold pan are sold
SHOPS.market.sells.push('wildBerries', 'wildHerbs', 'wildHoneycomb', 'blackTruffle', 'riverMussels');
Object.assign(SHOPS.market.sellPrice, { wildBerries: 5, wildHerbs: 9, wildHoneycomb: 32, blackTruffle: 175 });
SHOPS.pawn.sells.push('geode', 'amethystGeode', 'fossilFern', 'ammonite', 'arrowhead', 'riverPearl', 'goldFlakes');
SHOPS.assay.sells.push('geode', 'amethystGeode', 'goldFlakes');
Object.assign(SHOPS.assay.sellPrice, Object.fromEntries(['geode', 'amethystGeode', 'goldFlakes'].map((id) => [id, Math.round(ITEMS[id].sell * ASSAY_PAYS)])));
const FIND_KIT = [{ kind: 'item', id: 'trowel', price: 25, qty: 1 }, { kind: 'item', id: 'goldPan', price: 45, qty: 1 }];
SHOPS.hardware.buy.push(...FIND_KIT); SHOPS.lodge.buy.push(...FIND_KIT); SHOPS.huntcamp.buy.push(...FIND_KIT);
// The Grand Theatre's ticket and popcorn counter (shared/cinema.js; the prices are CINE's there)
SHOPS.cinema = { title: 'The Grand Theater - tickets & popcorn', buy: [{ kind: 'item', id: 'filmTicket', price: 12, qty: 1 }, { kind: 'item', id: 'popcorn', price: 5, qty: 1 }] };
// ---- gardening (H61: server/systems/gardening.js; the numbers: shared/rules.js GARDEN, GARDEN_CROPS): a packet of seeds
// for each crop (planted at an empty plot in your yard: seed_<crop>), what it grows (<crop>: eaten for a little health,
// sold to the grocery or the co-op) and the prize ones now and then (prize_<crop>: worth GARDEN.prizeX times as much)
export const GARDEN_CROP_NAMES = { tomato: 'Tomato', carrot: 'Carrot', lettuce: 'Lettuce', pumpkin: 'Pumpkin', corn: 'Corn', strawberry: 'Strawberry', sunflower: 'Sunflower' };
for (const [c, q] of Object.entries(GARDEN_CROPS)) {
  ITEMS[`seed_${c}`] = { name: `${GARDEN_CROP_NAMES[c]} Seeds`, seed: c, sell: 0 };
  ITEMS[c] = { name: `Garden ${GARDEN_CROP_NAMES[c]}`, food: true, heal: q.heal, sell: q.sell, crop: c };
  ITEMS[`prize_${c}`] = { name: `Prize ${GARDEN_CROP_NAMES[c]}`, food: true, heal: q.heal * 3, sell: q.sell * GARDEN.prizeX, crop: c, prize: true };
}
export const GARDEN_PRODUCE = Object.keys(GARDEN_CROPS).flatMap((c) => [c, `prize_${c}`]);
const SEED_OFFERS = Object.entries(GARDEN_CROPS).map(([c, q]) => ({ kind: 'item', id: `seed_${c}`, price: q.seeds, qty: 1 }));
// the farm co-op's counter (Dry Creek's co-op, the Cedar Farms market: kind 'farm') sells seeds and buys what you grow;
// so does the grocery; the hardware store and the Old Town market keep seeds too
SHOPS.farm = { title: 'Farm Co-op', buy: SEED_OFFERS, sells: GARDEN_PRODUCE.slice() };
SHOPS.grocery = { title: 'FreshHub Grocery', buy: [], sells: GARDEN_PRODUCE.slice() };
SHOPS.hardware.buy.push(...SEED_OFFERS);
SHOPS.market.buy.push(...SEED_OFFERS);
SHOPS.market.sells.push(...GARDEN_PRODUCE);

// ---- no money loops (the security audit, 11-19) ----------------------------------------------------------------------
// A shop must never sell an item for less than some place buys it back for: the fruit stand sold apples at $4 for 3 and
// the corner stores paid $5 each - a script made ~$350k an hour. Every item a shop sells costs at least a quarter more per
// piece than the best price anywhere pays for it (picking your own fruit, hunting your own meat stays the way to earn).
// (12-17, the owner: "fix the money exploits in game (buy items and sell for more)": this pass ran before other files
// stocked the shelves - the corner stores' grapes for the ducks at $4 a bunch, the winery paying $10 - and never saw the
// walk-in counters' own lists (a deli's apples at $3, the fruit stand paying $5). The rule now: shopFloor, applied here
// and again to every row of every menu as it is made (server/systems/economy.js buildMenu: noLoops) - whatever stocked it.)
export const LOOP_MARGIN = 1.25;
export const bestBuyback = (id) => Math.max((ITEMS[id] && ITEMS[id].sell) || 0, ...Object.values(SHOPS).map((s) => (s && s.sellPrice && s.sellPrice[id]) || 0));
export const shopFloor = (id, qty = 1) => Math.ceil(Math.max(1, qty || 1) * bestBuyback(id) * LOOP_MARGIN);
{
  for (const sh of Object.values(SHOPS)) for (const b of (sh && sh.buy) || []) {
    if (!b || b.kind !== 'item' || !(b.price > 0) || !ITEMS[b.id]) continue;
    const floor = shopFloor(b.id, b.qty);
    if (b.price < floor) b.price = floor;
  }
}
