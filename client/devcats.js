// The debug menu's test sections (client/main.js setupDev), one per feature. Each button sends a dev command
// (server/dev.js): most spawn the thing, or take you to the nearest place it happens ('near' + the kind of
// place - pois, landmarks, nature places, race starts, pitches). Commands starting with '@' only change your own
// screen (fog, a lightning strike). An entry: [label, command, extra fields for the message].
import { TOWER_FLOORS } from '../shared/towerrooms.js';
import { FINISHES, TRAILS } from '../shared/rules-looks.js';
import { FEAT_SETS } from '../shared/rules-feats.js';
import { FISH, RARITY, WATER_NAME } from '../shared/fish.js';
import { VEHICLES } from '../shared/vehicles.js';
import '../shared/vehicles2.js';   // (the second lot of cars, 12-16: in the table before the lists below are made from it - this file loads with the debug menu, not with the page)
import { SCENE_LIST } from '../shared/scenes/index.js';
import { TITLES, TITLE_KEYS, TIERS } from '../shared/rules-titles.js';
import { CAREERS } from '../shared/rules.js';

// The owner's own testing tools (12-27 17:22: "make sure I have testing abilities in the debug mode personally so I can
// test out all the titles and ranks and homes and rewards and everything"; server/devtitles.js): pick a title - it is
// worn - then put the one worn at any tier's first rank or the top (the rewards come as a player's do), a rank up, its
// jobs and its trial finished, and all of it back to nothing. `heads` (client/devmenu.js fillSection): a heading before
// the item at that place in the list.
const T_ICON = { angler: '🎣', hunter: '🦌', driver: '🚕', pilot: '✈', medic: '🚑', farmer: '🌾', treasure: '🗺', racer: '🏁', thief: '🕶', bounty: '🎯', arena: '⚔' };
const LOOKS_N = 7 + 2 * (FINISHES.length - 1) + TRAILS.length - 1;   // (how far past the ranks' buttons the homes' begin: the jobs' and the looks' between)
const titleItems = () => [
  ...TITLE_KEYS.map((k) => [`${T_ICON[k] || '🏅'} ${TITLES[k].name}`, 'ttl', { op: 'pick', k }]),
  ...TIERS.map((n, tier) => [`${n} (its first rank)`, 'ttl', { op: 'tier', tier }]),   // (never a field named t or c: those are the message's own)
  ['👑 The top rank', 'ttl', { op: 'top' }], ['⬆ +1 rank', 'ttl', { op: 'up' }],
  ['✅ Finish today\'s job', 'ttl', { op: 'day' }], ['✅ Finish this week\'s job', 'ttl', { op: 'week' }], ['✅ Finish the trial it is on', 'ttl', { op: 'trial' }],
  ['⚔ Gladiator: the next feat of each mode badge', 'ttl', { op: 'feat' }],   // (the Arena title's badges: server/systems/arena.js devFeat)
  ...FINISHES.slice(1).map((q, i) => [`🔫 Weapons in ${q.name}`, 'look', { wf: i + 1 }]), ...FINISHES.slice(1).map((q, i) => [`🚗 The vehicle I am in, in ${q.name}`, 'look', { car: i + 1 }]), ...TRAILS.slice(1).map((q, i) => [`✨ Trail: ${q.name}`, 'look', { tr: i + 1 }]), ['✨ No finish, no trail', 'look', { wf: 0, tr: 0 }],   // (a Master's looks: server/systems/masterlooks.js)
  // the title homes (the owner, 12-27: homes as a title's rewards - server/systems/titlehomes.js): the home of the title
  // worn, by tier - handed over as the title hands it (dev.js 'titlehome': the title raised to that tier, so what the
  // tiers on the way give comes too), and its door ('titlehomego'). No title named: the server takes the one worn.
  ...TIERS.slice(1).map((n, i) => [`🏠 Give me its ${n} home`, 'titlehome', { tier: i + 1 }]),
  ...TIERS.slice(1).map((n, i) => [`📍 Go to its ${n} home`, 'titlehomego', { tier: i + 1 }]),
  ['↺ Reset my titles (what was handed out stays)', 'ttl', { op: 'reset' }],
  ['🎁 Perks: every pick can be changed now', 'ttl', { op: 'perks' }],
];
const POLICE_RANKS = CAREERS.police.ranks;

// Every vehicle there is, beside you (the owner's notes 2: "Art dirtbikes available to spawn in the debug menu? Or other
// vehicles we've added in like golf carts, etc."): made from shared/vehicles.js, so a new type turns up here by itself,
// in its group by its kind - the work vehicles and the odd ones by name. The 'car' command (server/dev.js) keeps the
// one-of-a-kind rule: a new one takes your last car, boat or aircraft away.
const WORK = new Set(['flatbed', 'van', 'bus', 'police', 'swat', 'ambulance', 'armored', 'boxtruck', 'dumptruck', 'mixer', 'tanker', 'garbage', 'firetruck', 'towtruck', 'fbi', 'army', 'tractor', 'combine', 'movingvan', 'icecream', 'rescue4x4', 'taxi', 'policebike', 'policeboat', 'rescueboat', 'ferry', 'waterbus', 'trawler', 'semi', 'trailer', 'boxtrailer']);
const ODD = new Set(['horse', 'cart', 'skateboard', 'surfboard', 'golfcart', 'tank']);
export const vehGroup = (id) => { const d = VEHICLES[id]; return ODD.has(id) ? 'other' : WORK.has(id) ? 'work' : d.kind === 'air' ? 'air' : d.kind === 'boat' ? 'boats' : d.kind === 'bike' ? 'bikes' : 'cars'; };
export const VEH_GROUPS = [['cars', '🚗 Spawn: cars'], ['bikes', '🏍 Spawn: bikes & motorcycles'], ['boats', '🚤 Spawn: boats'], ['air', '🚁 Spawn: aircraft'], ['work', '🚚 Spawn: work & emergency vehicles'], ['other', '🐴 Spawn: horses, carts, boards & the rest']];
const spawnSections = () => VEH_GROUPS.map(([g, title]) => ({ id: 'v' + g, title, items: Object.keys(VEHICLES).filter((id) => vehGroup(id) === g).sort((a, b) => VEHICLES[a].name.localeCompare(VEHICLES[b].name)).map((id) => [`${VEHICLES[id].name} (${id})`, 'car', { m: id }]) }));
export const DEV_SECTIONS = [
  { id: 'wx', title: '🌦 Weather & time', items: [
    ['🌧 Rain (10 min)', 'rain', { s: 600 }], ['☀ Clear skies', 'clear'], ['🔒 Hold the weather (toggle)', 'wxhold'],
    ['⚡ Lightning: a strike near you (your screen)', '@bolt', { kind: 'strike' }], ['🌩 Lightning: a bolt in the distance (your screen)', '@bolt', { kind: 'bolt' }],
    ['☁ Lightning: a flash in the clouds (your screen)', '@bolt', { kind: 'sky' }], ['⛈ A thunderstorm while it rains (your screen)', '@storm', { mood: 3 }],
    ['⛈ Storms back to the clock', '@storm', null], ['🌫 Thick fog (your screen)', '@fog', { k: 0.9, spread: 1 }],
    ['🌁 Light mist (your screen)', '@fog', { k: 0.45, spread: 0.4 }], ['🌤 Fog back to the clock', '@fog', null],
    ['🌊 The sea sparkling tonight (your screen)', '@bio', { k: 1 }], ['🌊 Sea sparkle back to the nights', '@bio', null],
    ['🌅 06:00 dawn', 'time', { m: 360 }], ['🌞 09:00 morning', 'time', { m: 540 }], ['☀ 12:00 noon', 'time', { m: 720 }],
    ['🌇 15:00 afternoon', 'time', { m: 900 }], ['🌆 18:30 golden hour', 'time', { m: 1110 }], ['🌃 20:15 dusk', 'time', { m: 1215 }],
    ['🌙 23:00 night', 'time', { m: 1380 }], ['🌌 03:00 small hours', 'time', { m: 180 }], ['⏸ Freeze the clock (toggle)', 'clockhold'],
  ] },
  // what the owner's phone does (the perf work, 10-26): the readout over the screen, kept on in this browser till switched off
  { id: 'perf', title: '📈 Performance', items: [['📈 Performance readout on / off (your screen)', '@perf']] },
  { id: 'polish', title: '🧍 Character polish', items: [['🧍 Character polish on / off - the new people, on for everyone since 11-22; off shows the old ones (your screen; reloads)', '@polish']] },
  { id: 'clouds', title: '☁ Cloud shadows', items: [['☁ Cloud shadows on / off - soft shadows drifting over the land by day (your screen; reloads)', '@clouds']] },
  { id: 'recmusic', title: '🎵 Recorded music', items: [['🎵 The owner\'s recordings on / off - on for everyone since 11-22; off plays the old synth tunes (your screen; reloads)', '@recmusic']] },
  // the scene director's scenes (server/systems/director.js, shared/scenes/): started now, at the place nearest you - your
  // camera follows the script's (client/director.js; Esc gives it back)
  { id: 'scenes', title: '🎬 Director scenes', items: [...SCENE_LIST.map((q) => [`🎬 ${q.n}`, 'scene', { id: q.id, hold: 1 }]), ['⏹ End the scene you\'re watching', 'scene', { k: 'stop' }]] },
  { id: 'me', title: '🧍 Me', items: [
    ['🛡 Invincible (toggle)', 'god'], ['❤ Heal', 'heal'], ['💵 +$25k', 'money'], ['😇 +50 Samaritan', 'samaritan'],
    ['📜 Wipe criminal record', 'record'], ['☠ Die (respawn test)', 'die'], ['🎒 Dropped backpacks, Common to Legendary', 'packs'],
  ] },
  // the owner's 2026-10-18 batch, everything in one place to try (server/devplay.js; World v3's places: the 'place' command)
  { id: 'new', title: '🆕 New: skate, carts, fishing, places', items: [
    ['🛹 A skateboard, and on it', 'skate', { k: 'on' }], ['🛹 The skate spot (Midtown, by the El), on your board', 'skate', { k: 'spot' }],
    ['🛒 Me at a cart\'s handle, a friend in the basket', 'cart', { k: 'pair' }], ['💥 Two loaded carts head on, just ahead', 'cart', { k: 'headon' }],
    ['🎣 Every rod and 20 of every bait', 'fish', { k: 'kit' }], ['🏞 Fishing: the nearest river bank', 'fish', { k: 'go', w: 'river' }],
    ['🌳 Garden Crescent (Midtown)', 'place', { n: 'Garden Crescent' }], ['🏟 Waves Stadium (the Stadium District)', 'place', { n: 'Waves Stadium' }],
    ['🛍 Westport Galleria (the Stadium District)', 'place', { n: 'Westport Galleria' }], ['🦆 Stadium Ponds (fishing)', 'place', { n: 'Stadium Ponds' }],
  ] },
  { id: 'skate', title: '🛹 Skateboarding', items: [
    ['🛹 A skateboard, and on it', 'skate', { k: 'on' }], ['🛹 My own skateboard, beside me', 'skate', { k: 'mine' }], ['🛹 The nearest skate park\'s rack of boards', 'skate', { k: 'rack' }],
    ['🛹 The nearest skate spot, on your board', 'skate', { k: 'spot' }], ['🕹 Into the nearest arcade', 'arcade', { k: 'in' }], ['🎟 500 arcade tickets', 'arcade', { k: 'tickets' }], ['🚶 Play JAYWALKER (new, 12-23)', 'arcade', { k: 'game', g: 'jaywalk' }], ['🥽 VR DUEL against the trainer (new, 12-23)', 'arcade', { k: 'duel' }],
    ['⏱ A skate session there (5 min, goals, a high score)', 'skate', { k: 'session' }],
    ['🛤 Lined up on the nearest ledge, flat bar or bench (grind it)', 'skate', { k: 'rail' }],
    ['📐 Lined up on the nearest kicker, quarter pipe or pyramid', 'skate', { k: 'ramp' }],
    ['⚡ The special meter full (SPECIAL on: tricks worth three times)', 'skate', { k: 'special' }],
    ['🛹 Skaters riding laps at the skate spot', 'act', { k: 'skaters' }], ['🌧 Rain (wet boards)', 'rain'], ['☀ Clear skies', 'clear'],
  ] },
  { id: 'cart', title: '🛒 Shopping carts', items: [
    ['🛒 A cart beside me', 'car', { m: 'cart' }], ['🛒 Me at the handle, a friend in the basket', 'cart', { k: 'pair' }],
    ['🛒 Me at the handle, the basket empty', 'car', { m: 'cart', in: 1 }], ['💥 Two loaded carts head on, just ahead (everyone flies)', 'cart', { k: 'headon' }],
    ['⤵ A cart over on its side (take it to stand it up)', 'cart', { k: 'tipped' }], ['🗑 A crushed cart', 'cart', { k: 'crushed' }],
    ['🛒 The nearest grocery (carts by the door)', 'near', { k: 'grocery' }],
  ] },
  { id: 'fish', title: '🎣 Fishing', items: [
    ['🎣 Every rod and 20 of every bait', 'fish', { k: 'kit' }], ['📖 Half the kinds in your Fish log', 'fish', { k: 'log' }],
    ['🏞 A pond', 'fish', { k: 'go', w: 'pond' }], ['🏞 A lake', 'fish', { k: 'go', w: 'lake' }], ['🏞 A river', 'fish', { k: 'go', w: 'river' }],
    ['🏞 A creek', 'fish', { k: 'go', w: 'creek' }], ['🌀 A river\'s calm pocket (the big trout)', 'fish', { k: 'go', spot: 'pocket' }], ['🪨 The fishing rocks (stripers, redfish)', 'fish', { k: 'go', spot: 'point' }], ['🦢 The marshes', 'fish', { k: 'go', w: 'swamp' }], ['🏖 The shallows', 'fish', { k: 'go', w: 'shore' }],
    ['⚓ A pier', 'fish', { k: 'go', w: 'pier' }], ['🐠 The reef (the southern keys)', 'fish', { k: 'go', w: 'reef' }],
    ['🚤 Out at sea in a boat (open water; the deep after dark)', 'fish', { k: 'boat' }], ['🦇 The cave\'s still pool', 'fish', { k: 'cave' }],
    ['✨ The Golden Koi\'s lily pond (a park\'s)', 'fish', { k: 'go', spot: 'lily' }], ['✨ Old Ironsides\' lake drop-off', 'fish', { k: 'go', w: 'lake', spot: 'drop' }],
    ['✨ The Rainbow King: below a waterfall', 'fish', { k: 'go', spot: 'falls' }], ['✨ Big Muddy: a river under a bridge (at night)', 'fish', { k: 'go', w: 'river', spot: 'bridge' }],
    ['✨ The Swamp Dragon and the Silver King: the salt marsh', 'fish', { k: 'go', w: 'swamp', spot: 'mangrove' }], ['✨ The Barn Door: a pier\'s pilings', 'fish', { k: 'go', w: 'pier', spot: 'pilings' }],
    ['⚡ The next bite at once', 'fish', { k: 'bite', f: 'now' }], ['🐟 The next fish: a rare one or a trophy from this water', 'fish', { k: 'bite', f: 'rare' }],
    ['✨ The next fish: this water\'s legendary', 'fish', { k: 'bite', f: 'legend' }], ['🪶 Easy fights (toggle)', 'fish', { k: 'easy' }],
    ['🌆 18:30 dusk (the dusk fish)', 'time', { m: 1110 }], ['🌙 23:00 night (the night fish)', 'time', { m: 1380 }], ['☀ 12:00 noon', 'time', { m: 720 }],
    ['🧊 Ten fish in my cooler', 'fish', { k: 'cooler' }], ['📒 Empty my fishing log and my cooler', 'fish', { k: 'clear' }], ['🏆 Wipe the records board', 'fish', { k: 'records' }],
    ['🎣 Bait & tackle shop', 'near', { k: 'tackle' }], ['🐟 Fish market (sell the catch)', 'near', { k: 'fishmarket' }], ['🛥 Charter desk (deep-sea charter)', 'near', { k: 'charter' }],
  ] },
  // the next bite, any kind of fish (shared/fish.js FISH): the next cast hooks it, wherever you are
  { id: 'fishes', title: '🐟 The next fish: every kind', items: FISH.map((f) => [`${f.rare === 5 ? '✨' : '🐟'} ${f.name} (${RARITY[f.rare]}; ${f.waters.map((w) => WATER_NAME[w]).join(', ')})`, 'fish', { k: 'bite', f: f.id }]) },
  { id: 'blades', title: '🗡 Blades & practice', items: [
    ['🎯 3 practice dummies in front of you', 'dummy'], ['🎯 3 one-hit dummies (see how they fall)', 'dummy', { hp: 1 }],
    ['🗡 The hooded stranger (sells the plasma blade)', 'wanderer'], ['⚔ Pawn shop (swords)', 'near', { k: 'pawn' }],
    ['🗡 Fence (katanas)', 'near', { k: 'fence' }],
  ] },
  { id: 'law', title: '🚨 Wanted & police', items: [
    ['★ 1 star (a word)', 'wanted', { soft: 1 }], ['★★ 2 stars', 'wanted', { n: 2 }], ['★★★★ 4 stars', 'wanted', { n: 4 }], ['★★★★★★ 6 stars (the army)', 'wanted', { n: 6 }], ['🧽 Clear wanted', 'clean'],
    ['👮 Join the police', 'cop'], ['⬆ Promote police rank', 'promote'], ['🛡 Two SWAT officers of mine (again: home)', 'squad'], ['🏛 Police station', 'near', { k: 'police' }],
    ['⏭ Rosa Vance: next chain step', 'contact', { k: 'rosa' }], ['⏭ Sgt. Okafor: next chain step', 'contact', { k: 'okafor' }], ['⏭ Mae Holloway: next chain step', 'contact', { k: 'mae' }], ['⏭ "Deacon" Marsh: next chain step', 'contact', { k: 'deacon' }], ['⏭ Capt. Reyes: next chain step', 'contact', { k: 'reyes' }], ['⏭ Victor Lin: next chain step', 'contact', { k: 'lin' }], ['↺ Reset the contacts\' chains', 'contact', { k: 'reset' }],
    ['⚖ Courthouse', 'near', { k: 'courthouse' }], ['💥 Gang vs police shootout', 'shootout'], ['🚓 A staged police shootout to watch (again: over)', 'copscene'], ['🚓 ...the same at four stars (they hold fire while you stand in the line)', 'copscene', { stars: 4 }], ['🎯 Quick Play: a stand-in arena here (again: gone)', 'qparena'],
    ['💀 A test bounty on me (the golden skull)', 'bounty'], ['🎯 Licensed bounty hunter', 'hunter'], ['💀 Let me put a bounty on the nearest player', 'revenge'],
    ['🚚 Gold on Wheels: setup done, waits cleared', 'mission', { a: 'setup' }], ['🚚 ...take me to the tip\'s bank', 'mission', { a: 'bank' }], ['🚚 ...send my truck, stopped, me behind it', 'mission', { a: 'truck' }], ['🚚 ...a case from my truck in my hands', 'mission', { a: 'case' }], ['🚚 ...take me to a fence', 'mission', { a: 'fence' }], ['🚚 ...put the 45-minute wait on', 'mission', { a: 'cool' }],
    ['🏦 The bank, loud: my own run (alone), waits cleared', 'mission', { k: 'bank', ap: 'loud', a: 'go' }], ['🏦 The bank, inside job: setups done', 'mission', { k: 'bank', ap: 'inside', a: 'setup' }], ['🏦 The bank, quiet: cased, setups done (then: Night)', 'mission', { k: 'bank', ap: 'quiet', a: 'setup' }], ['🏦 ...quiet, one camera left unmarked', 'mission', { k: 'bank', ap: 'quiet', a: 'setup', miss: 1 }],
    ['🏦 ...take me to the bank\'s front', 'mission', { k: 'bank', a: 'front' }], ['🏦 ...to its alarm box', 'mission', { k: 'bank', a: 'box' }], ['🏦 ...to its vault door, a drill in my bag', 'mission', { k: 'bank', a: 'vault' }], ['🏦 ...the keycard\'s guard, back turned', 'mission', { k: 'bank', a: 'guard' }], ['🏦 ...a witness beside me', 'mission', { k: 'bank', a: 'witness' }], ['🏦 ...my drill nearly through', 'mission', { k: 'bank', a: 'open' }],
    ['🤝 Two hired hands, on the job I am on', 'mission', { a: 'hands' }], ['🤝 ...jam my drill', 'mission', { a: 'jam' }], ['🛣 The long haul: my cases aboard a pickup', 'mission', { a: 'load' }], ['🛣 ...choose it', 'mission', { a: 'haul' }], ['🛣 ...a street from the buyer', 'mission', { a: 'haulnear' }],
    ['🎰 The Cage, clean: my own, by the door', 'mission', { k: 'cage', a: 'go', ap: 'clean' }], ['🎰 The Cage, loud, with hired hands', 'mission', { k: 'cage', a: 'go', ap: 'loud' }], ['🎰 ...at the cage', 'mission', { k: 'cage', a: 'in' }], ['🎰 ...three quarters bagged', 'mission', { k: 'cage', a: 'bag' }], ['🎰 ...the dealer on a break', 'mission', { k: 'cage', a: 'setup', id: 'jacket' }],
    ['🏙 The Top Floor, Union Trust: my own, by the door', 'mission', { k: 'tower', a: 'go' }], ['🏙 ...Sterling Tower', 'mission', { k: 'tower', a: 'go', w: 'sterling' }], ['🏙 ...Starfall Tower', 'mission', { k: 'tower', a: 'go', w: 'starfall' }], ['🏙 ...Westport Center Tower', 'mission', { k: 'tower', a: 'go', w: 'westport' }],
    ...TOWER_FLOORS.map((F, n) => [`🏙 ...${F.name.toLowerCase()}`, 'mission', { k: 'tower', a: 'floor', n }]),
    ['🏙 ...with the prize, by the elevator', 'mission', { k: 'tower', a: 'prize' }], ['🏙 ...the man with the keycard', 'mission', { k: 'tower', a: 'card' }],
    ['🏆 Everything the jobs give: keepsakes, trophy case, four vehicles', 'mission', { a: 'rewards' }],
    ['🎣 Three Waters: my own, by the first', 'mission', { k: 'waters', a: 'go' }], ['🎣 ...a fish landed', 'mission', { k: 'waters', a: 'fish' }], ['🎣 ...time up here', 'mission', { k: 'waters', a: 'end' }], ['🎣 ...to the next water', 'mission', { k: 'waters', a: 'next' }],
    ['🔥 The Signal Fires: my own, by the first', 'mission', { k: 'beacons', a: 'go' }], ['🔥 ...the next fire lit', 'mission', { k: 'beacons', a: 'do' }], ['🔥 ...to the next place', 'mission', { k: 'beacons', a: 'next' }], ['🔥 ...all of it, done well', 'mission', { k: 'beacons', a: 'all' }],
    ['🎳 The All-Rounder: my own, by the first', 'mission', { k: 'allround', a: 'go' }], ['🎳 ...this game won', 'mission', { k: 'allround', a: 'do' }], ['🎳 ...this game lost', 'mission', { k: 'allround', a: 'miss' }], ['🎳 ...to the next place', 'mission', { k: 'allround', a: 'next' }], ['🎳 ...all of it, done well', 'mission', { k: 'allround', a: 'all' }],
    ['🎸 One Night Only: my own, by the first', 'mission', { k: 'onenight', a: 'go' }], ['🎸 ...a fine set played', 'mission', { k: 'onenight', a: 'do' }], ['🎸 ...a poor set played', 'mission', { k: 'onenight', a: 'miss' }], ['🎸 ...to the next place', 'mission', { k: 'onenight', a: 'next' }], ['🎸 ...all of it, done well', 'mission', { k: 'onenight', a: 'all' }],
    ['🏁 The Circuit: my own, on the line', 'mission', { k: 'circuit', a: 'go' }], ['🏁 ...on to the next checkpoint', 'mission', { k: 'circuit', a: 'cp' }], ['🏁 ...the last race', 'mission', { k: 'circuit', a: 'last' }],
    ['🌾 The Blue Ribbon: my own, in the combine', 'mission', { k: 'fair', a: 'go' }], ['🌾 ...all but two rows in', 'mission', { k: 'fair', a: 'cut' }], ['🌾 ...loaded, in the pickup', 'mission', { k: 'fair', a: 'load' }], ['🌾 ...a street from the fair', 'mission', { k: 'fair', a: 'near' }],
    ['🦌 On the Trail: my own', 'mission', { k: 'legend', a: 'go' }], ['🦌 ...beside the sign', 'mission', { k: 'legend', a: 'sign' }], ['🦌 ...near the animal', 'mission', { k: 'legend', a: 'last' }],
    ['🗺 The Torn Map: my own', 'mission', { k: 'tornmap', a: 'go' }], ['🗺 ...onto the piece\'s place', 'mission', { k: 'tornmap', a: 'spot' }], ['🗺 ...a street from the cache', 'mission', { k: 'tornmap', a: 'last' }],
    ['🚁 VIP Tour: my own, at the controls', 'mission', { k: 'vip', a: 'go' }], ['🚁 ...down by the client', 'mission', { k: 'vip', a: 'client' }], ['🚁 ...down at the next stop', 'mission', { k: 'vip', a: 'next' }],
    ['🚛 Secure Haul: my own, at the wheel', 'mission', { k: 'secure', a: 'go' }], ['🚛 ...hijackers now', 'mission', { k: 'secure', a: 'raid' }], ['🚛 ...a street from the bank', 'mission', { k: 'secure', a: 'near' }],
    ['🚑 Major Incident: my own call, at the wheel', 'mission', { k: 'incident', a: 'go' }], ['🚑 ...a street from the scene', 'mission', { k: 'incident', a: 'near' }], ['🚑 ...beside the next one hurt', 'mission', { k: 'incident', a: 'hurt' }], ['🚑 ...the ambulance beside the one treated', 'mission', { k: 'incident', a: 'load' }],
    ['🚤 The Run, by water: my own, at the wheel', 'mission', { k: 'run', ap: 'water', a: 'go' }], ['🛻 The Run, by road', 'mission', { k: 'run', ap: 'road', a: 'go' }], ['🛩 The Run, by air', 'mission', { k: 'run', ap: 'air', a: 'go' }], ['👁 ...a patrol ahead of me', 'mission', { k: 'run', a: 'eye' }], ['🤝 ...a short way from the buyer', 'mission', { k: 'run', a: 'near' }],
    ['🎯 A fugitive near me, the posting mine: ordinary (runs)', 'fugitive', { tier: 0, plan: 'run' }], ['🎯 ...dangerous (fights)', 'fugitive', { tier: 1, plan: 'fight' }], ['🎯 ...legendary, two bodyguards', 'fugitive', { tier: 2, plan: 'fight' }], ['🎯 ...ordinary, runs for a car', 'fugitive', { tier: 0, plan: 'car' }], ['🎯 ...ordinary, on the ground beside me (to detain or cuff)', 'fugitive', { tier: 0, plan: 'run', dist: 40, down: 30 }], ['🎯 Take me to a posted fugitive\'s hiding place', 'fugitive', { goto: 1 }],
  ] },
  { id: 'titles', title: '🏅 Titles: ranks, rewards, jobs', items: titleItems(),
    heads: { 0: 'Pick a title - it is worn, and the buttons below act on it', [TITLE_KEYS.length]: 'The title I wear: put it at a rank (its rewards come as a player\'s do)', [TITLE_KEYS.length + TIERS.length + 2]: 'The title I wear: its jobs and its trial (and the Gladiator\'s mode badges)', [TITLE_KEYS.length + TIERS.length + 6]: 'What a Master is seen in (the titles it takes come with it)', [TITLE_KEYS.length + TIERS.length + LOOKS_N]: 'The title I wear: its homes (Hunter, Angler, Farmer, Pilot, Driver, Racer and Treasure Hunter have them)', [TITLE_KEYS.length + TIERS.length + LOOKS_N + 2 * (TIERS.length - 1)]: 'Start over' } },
  { id: 'feats', title: '🎖 Achievements', items: [
    ['🎖 The next one', 'feat', { n: 1 }], ['🎖 Ten more', 'feat', { n: 10 }], ['🎖 Up to a hundred', 'feat', { n: 100 }], ...FEAT_SETS.map((s) => [`🎖 All ten: ${s.n}`, 'feat', { g: s.k }]), ['↩ Back to nothing', 'feat', { reset: 1 }],
  ] },
  { id: 'story', title: '📖 The story', items: [
    ...['the parcel', 'the car', 'the captain', 'Gold on Wheels', 'the case', 'Danny', 'the vault'].map((n, i) => [`📖 Step ${i + 1}: ${n}`, 'story', { i }]),
    ...['the notice', 'the gray car', 'the ledger', 'The Top Floor', 'Alma', 'Gus'].map((n, i) => [`📗 Chapter two, step ${i + 1}: ${n}`, 'story', { i, ch: 1 }]),
    ...['the postcard', 'The Circuit', 'The Torn Map', 'the mine', 'Starfall Tower', 'the page'].map((n, i) => [`📙 Chapter three, step ${i + 1}: ${n}`, 'story', { i, ch: 2 }]),
    ...['a walk with Sonny', 'The Cage', 'the guard', 'the quiet house', 'The Run', 'the smile'].map((n, i) => [`📕 Chapter four, step ${i + 1}: ${n}`, 'story', { i, ch: 3 }]),
    ['📕 The end: Rosa\'s', 'story', { end: 'rosa' }], ['📕 The end: the captain\'s', 'story', { end: 'badge' }], ['📕 The end: Deacon\'s', 'story', { end: 'street' }],
    ['📍 Take me where it points (in the car I drive, if any)', 'story', { go: 1 }], ['↩ Not begun', 'story', { i: -1 }],
  ] },
  { id: 'strangers', title: '🧓 Strangers', items: [
    ...[['amos', 'Amos (the pier)', 4], ['edie', 'Edie (Dusty Hollow)', 4], ['birdie', 'Birdie (the square)', 3], ['margot', 'Margot (the overlook)', 4], ['colonel', 'The Colonel (chess)', 4]].flatMap(([id, n, k]) => [[`📍 Me beside ${n}`, 'stranger', { go: id }], ...Array.from({ length: k }, (_, i) => [`🧓 ${n}: step ${i + 1}`, 'stranger', { id, i }]), [`↩ ${n}: not met`, 'stranger', { id, i: -1 }]]),
    ['📍 Take me where the card points', 'stranger', { go: 1 }],
  ] },
  { id: 'clubs', title: '🚪 Clubs: the five doors', items: [
    ['🕶 The Back Room: its door opened to me', 'club', { k: 'back' }], ['🕶 ...already a member', 'club', { k: 'back', in: 1 }], ["⚖ The Bondsman's Office", 'club', { k: 'bond' }], ['⚖ ...already a member', 'club', { k: 'bond', in: 1 }],
    ['🛡 Major Crimes, on duty', 'club', { k: 'squad' }], ['🛡 ...already a member', 'club', { k: 'squad', in: 1 }], ['🏍 The riders at the Spur', 'club', { k: 'ride' }], ['🏍 ...already one of the Drifters', 'club', { k: 'ride', in: 1 }],
    ['🏍 ...ride out with them now, a bike beside me', 'club', { k: 'ride', in: 1, a: 'go' }], ['⚓ The Harbor Club, at a yacht club', 'club', { k: 'harbor' }], ['⚓ ...already a member', 'club', { k: 'harbor', in: 1 }], ['⚓ ...with the table\'s fish in my cooler', 'club', { k: 'harbor', in: 1, a: 'fish' }],
    ['🚪 Out of every club', 'club', { k: 'out' }],
  ] },
  { id: 'police', title: '👮 Police: rank, record, waits', items: [
    ...POLICE_RANKS.map((r, i) => [`${i ? '🛡' : '▫'} ${r.name}${i ? ' (plate worn)' : ''}`, 'pol', { op: 'rank', r: i }]),
    ['📄 A light record (it fades)', 'pol', { op: 'light' }], ['📕 A heavy record: 2 felonies', 'pol', { op: 'heavy' }], ['🗂 A paid record still being filed', 'pol', { op: 'file' }], ['🧽 Clear my record', 'record'],
    ['⏩ Skip both waits (and the filing)', 'pol', { op: 'skip' }],
    ['👮 Join the police now (record wiped)', 'cop'], ['🏛 The nearest police station\'s desk', 'near', { k: 'police' }], ['⚖ The nearest courthouse', 'near', { k: 'courthouse' }],
  ], heads: { 0: 'My police rank', [POLICE_RANKS.length]: 'My record (the desk shows it; the phone\'s What\'s next has its line)', [POLICE_RANKS.length + 4]: 'The waits: after a crime before the badge, after the badge before a heist', [POLICE_RANKS.length + 5]: 'Go and see' } },
  ...spawnSections(),
  { id: 'veh', title: '🚗 Vehicles: cargo & places', items: [
    ['📦 Loaded flatbed (cargo)', 'cargo'], ['🔧 Garage', 'near', { k: 'garage' }],
    ['🎨 Paint shop', 'near', { k: 'paint' }], ['🚘 Car dealer', 'near', { k: 'dealer' }], ['🔑 Rentals', 'near', { k: 'rental' }],
    ['⛽ Filling station', 'near', { k: 'gasstation' }], ['⚓ Marina', 'near', { k: 'marina' }],
  ] },
  { id: 'boom', title: '💥 Explosions', items: [
    ['💥 Small blast ahead', 'blast', { k: 'small' }], ['💥 Medium blast ahead', 'blast', { k: 'medium' }], ['💥 Big blast ahead', 'blast', { k: 'big' }],
    ['💥 Ultra blast ahead', 'blast', { k: 'ultra' }], ['🚗 A car goes up', 'blast', { k: 'car' }], ['🛢 A tanker goes up', 'blast', { k: 'tanker' }],
    ['🧨 An explosives truck goes up', 'blast', { k: 'truck' }], ['🔗 A tanker by a row of cars', 'blast', { k: 'row' }], ['🧍 A crowd around a tanker', 'blast', { k: 'crowd' }],
  ] },
  { id: 'bikes', title: '🚲 Bike racks & horses', items: [
    ['🔒 Nearest bike rack', 'near', { k: 'bikerack' }],
    ['🐴 Me up on a horse', 'car', { m: 'horse', in: 1 }], ['🐴 A farm co-op (horses to rent, buy; the farm horses)', 'near', { k: 'farm' }],
  ] },
  { id: 'rail', title: '🚆 Trains', items: [
    ['🚉 Call a train to this station', 'calltrain'], ['🚆 Hop on the nearest train', 'train'], ['🚇 Hop on the nearest subway', 'train', { sub: 1 }],
    ['🚏 Nearest platform', 'near', { k: 'platform' }], ['🚇 Nearest subway entrance', 'near', { k: 'subway' }],
  ] },
  { id: 'jobs', title: '💼 Jobs', items: [
    ['📦 Courier (pick-up counter)', 'near', { k: 'delivery' }], ['🌾 Farm work', 'near', { k: 'farm' }],
    ['🎣 Fishing (tackle shop)', 'near', { k: 'tackle' }], ['🐟 Fish market', 'near', { k: 'fishmarket' }],
    ['🛥 Deep-sea charter', 'near', { k: 'charter' }], ['🏭 Warehouse', 'near', { k: 'warehouse' }],
  ] },
  { id: 'crime', title: '💰 Crime', items: [
    ['🏪 Rob a store', 'near', { k: 'convenience' }], ['🏦 Rob a bank', 'near', { k: 'bank' }], ['🔩 A bank\'s vault (bring a drill)', 'near', { k: 'vault' }], ['🏧 ATM', 'near', { k: 'atm' }],
    ['🔫 Gun shop', 'near', { k: 'gunshop' }], ['💍 Pawn shop', 'near', { k: 'pawn' }], ['🕶 Fence', 'near', { k: 'fence' }], ['💰 +$1,000 hot money (stolen here)', 'hot'],
    ['🏴 Gang HQ', 'near', { k: 'gang' }], ['🏝 Smuggler\'s Den', 'near', { k: 'smuggler' }],
    ['🚂 The mail train (on the desert run if one is)', 'train', { mail: 1 }], ['🎁 Contraband drop', 'drop', { n: 4 }], ['👜 Snatch-and-grab nearby', 'snatch'], ['👊 A street fight nearby', 'happen', { k: 'fight' }], ['🗯 A quarrel nearby (words, a shove - then blows, or not)', 'happen', { k: 'fight', lead: 1 }], ['🔫 A robber holds up the shop nearest you', 'npcrob'], ['🏦 A bank robbery (the bank nearest you)', 'npcrob', { bank: 1 }], ['🏃 A streaker (across the pitch if a match is on)', 'streaker'], ['⛓️ Prison (5 minutes)', 'jail', { s: 300 }], ['👮 A fight the police break up', 'happen', { k: 'fight', cops: 1 }], ['🚑 Someone collapses nearby', 'happen', { k: 'faint' }], ['👛 Someone drops a wallet nearby', 'happen', { k: 'wallet' }],
  ] },
  { id: 'fun', title: '🎉 Events & sport', items: [
    ['🐶 Lost pet nearby', 'pet'], ['🐕 A dog of your own', 'pet', { own: 'dog_golden' }], ['🐈 A cat of your own', 'pet', { own: 'cat_ginger' }], ['🐾 The rescue stand', 'pet', { stand: 1 }], ['🏁 Water race start (craft waiting)', 'near', { k: 'race' }], ['🏐 Field or court', 'near', { k: 'venue' }],
    ['🎬 Drive-in', 'near', { k: 'drivein' }], ['🏎 Raceway', 'near', { k: 'raceway' }], ['🪩 Club', 'near', { k: 'club' }],
    ['🎾 Tennis court', 'near', { k: 'tennis' }], ['🏄 A surf break (with a board)', 'near', { k: 'surf' }], ['🕹 Arcade', 'near', { k: 'arcade' }], ['♨ Bathhouse', 'near', { k: 'bathhouse' }], ['⚽ Car soccer: the arena\'s gate', 'near', { k: 'carsoccer' }], ['🚗 Car soccer: a match now', 'soccer'], ['🎱 Pool table (Rusty Spur)', 'near', { k: 'pooltable' }],
    ['🎰 Casino', 'near', { k: 'casino' }], ['🎲 Street dice', 'near', { k: 'dice' }],
    ['🎆 New Year\'s: at the square, midnight in 20 seconds', 'newyear'], ['🎆 ...midnight in 95 seconds (told, the crowd coming)', 'newyear', { s: 95 }],
    ['🏁 Street race nearby', 'street', { k: 'race' }], ['🚓 Police chase nearby', 'street', { k: 'chase' }], ['🚚 Armored truck nearby', 'street', { k: 'armored' }], ['💰 Calendar: armored truck run', 'street', { k: 'calarmored' }], ['🚢 Calendar: dock shipment', 'street', { k: 'caldock' }], ['🔫 Calendar: gang war', 'street', { k: 'calgangwar' }], ['🚔 Calendar: district crackdown', 'street', { k: 'calcrackdown' }], ['🏎️ Calendar: street race night', 'street', { k: 'calracenight' }], ['⚽ Calendar: car soccer cup', 'street', { k: 'calsoccercup' }], ['🎣 Calendar: fishing derby', 'street', { k: 'calderby' }], ['🛹 Calendar: skate jam', 'street', { k: 'calskatejam' }],
  ] },
  { id: 'shops', title: '🏪 Shops & services', items: [
    ['🏥 Hospital', 'near', { k: 'hospital' }], ['💊 Pharmacy', 'near', { k: 'pharmacy' }], ['👕 Clothing', 'near', { k: 'clothing' }],
    ['☕ Coffee', 'near', { k: 'coffee' }], ['🛒 Grocery', 'near', { k: 'grocery' }], ['🔨 Hardware', 'near', { k: 'hardware' }],
    ['⚽ Sports shop', 'near', { k: 'sports' }], ['🏪 Corner shop', 'near', { k: 'convenience' }], ['✈ Airport', 'near', { k: 'airport' }],
  ] },
  { id: 'hunt', title: '🦌 Hunting & wildlife', items: [
    ['🏹 Hunting kit (rifle, bow, varmint, knife, cloak)', 'hunt'],
    ['🦌 Deer herd', 'animal', { k: 'deer' }], ['🦌 Elk herd', 'animal', { k: 'elk' }], ['🦌 Moose', 'animal', { k: 'moose' }],
    ['🐻 Black bear (maybe with cubs)', 'animal', { k: 'blackbear' }], ['🐻 Grizzly', 'animal', { k: 'grizzly' }],
    ['🐆 Mountain lion stalking you', 'animal', { k: 'cougar', stalk: 1 }], ['🐈 Bobcat', 'animal', { k: 'bobcat' }], ['🐺 Coyotes', 'animal', { k: 'coyote' }],
    ['🦊 Red fox', 'animal', { k: 'redfox' }], ['🦊 Gray fox', 'animal', { k: 'greyfox' }], ['🐐 Mountain goats', 'animal', { k: 'mtgoat' }],
    ['🐗 Wild boar', 'animal', { k: 'boar' }], ['🦝 Raccoons', 'animal', { k: 'raccoon' }], ['🦫 Beavers', 'animal', { k: 'beaver' }],
    ['🦦 River otters', 'animal', { k: 'otter' }], ['🦦 Sea otters (protected)', 'animal', { k: 'seaotter' }], ['🦈 A great white (swim out to sea)', 'animal', { k: 'shark' }], ['🐇 Rabbits', 'animal', { k: 'rabbit' }],
    ['🐺 Gray wolf pack', 'animal', { k: 'wolf' }], ['🪶 Great blue heron', 'animal', { k: 'heron' }], ['🦅 Osprey', 'animal', { k: 'osprey' }], ['🦅 Bald eagle', 'animal', { k: 'eagle' }],
    ['🎯 Watch: wolves run down a deer', 'animal', { scene: 'wolves' }], ['🎯 Watch: a lion stalks a deer', 'animal', { scene: 'cougar' }], ['🎯 Watch: an eagle takes a rabbit', 'animal', { scene: 'eagle' }],
    ['🎯 Watch: a fox mousing', 'animal', { scene: 'fox' }], ['🎯 Watch: a heron fishing', 'animal', { scene: 'heron' }], ['🎯 Watch: a bear fishing', 'animal', { scene: 'bear' }],
    ['🎯 Watch: an otter fishing', 'animal', { scene: 'otter' }], ['🎯 Watch: an osprey dives', 'animal', { scene: 'osprey' }],
    ['🐿 Squirrel', 'animal', { k: 'squirrel' }], ['🐦 Quail covey', 'animal', { k: 'quail' }], ['🐓 Pheasants', 'animal', { k: 'pheasant' }],
    ['🦃 Wild turkeys', 'animal', { k: 'turkey' }], ['🦆 Ducks', 'animal', { k: 'duck' }], ['🦆 Geese', 'animal', { k: 'goose' }],
    ['✨ Legendary white hart', 'animal', { k: 'deer', legend: 1, single: 1 }], ['✨ Legendary pale bear', 'animal', { k: 'blackbear', legend: 1, single: 1 }],
    ['🌬 Wind in your face (scent behind you)', 'wind', { toMe: 1 }], ['🌬 Wind back to the weather', 'wind'],
    ['🏕 Hunting Lodge', 'near', { k: 'lodge' }], ['⛺ Hunting camp', 'near', { k: 'huntcamp' }], ['🪵 Trapper\'s cabin', 'near', { k: 'trapper' }],
    ['🥩 Game butcher', 'near', { k: 'butcher' }], ['🦫 Beaver pond', 'near', { k: 'beaver' }],
  ] },
  { id: 'homes', title: '🏠 Homes', items: [['🏠 Nearest home', 'home', { op: 'near' }], ['⏭ Next home', 'home', { op: 'next' }], ['⏮ Previous home', 'home', { op: 'prev' }], ['🗺 Every home (map, list)…', '@homes']] },
  { id: 'nature', title: '🌲 Nature & landmarks', items: [
    ['🌿 Next nature place', 'near', { k: 'nature' }], ['⛺ Campground', 'near', { k: 'camp' }], ['🔥 Campfire (light it, sit by it)', 'near', { k: 'campfire' }], ['💧 Waterfall', 'near', { k: 'falls' }],
    ['🌴 Canyon oasis', 'near', { k: 'oasis' }], ['🦀 Tidepools', 'near', { k: 'tidepools' }], ['🔥 Bonfire beach', 'near', { k: 'bonfire' }],
    ['🔭 Fire lookout', 'near', { k: 'lookout' }], ['🦢 Heron Marsh', 'near', { k: 'marsh' }], ['🌸 Botanical gardens', 'near', { k: 'gardens' }],
    ['⛏ Old mine', 'near', { k: 'mine' }], ['🕳 Sewers: the outfall on the beach', 'near', { k: 'outfall' }], ['🕳 Sewers: the manhole by a mine\'s drain', 'near', { k: 'drain' }], ['🕳 Sewers: Mags', 'ug', { who: 'mags' }], ['🕳 Sewers: Inspector Voss', 'ug', { who: 'voss' }], ['🕳 Sewers: the Rat King', 'ug', { who: 'king' }], ['🔭 Observatory', 'near', { k: 'observatory' }], ['🔭 Stargazing telescope (after dark)', 'near', { k: 'stargaze' }], ['🪨 Quarry', 'near', { k: 'quarry' }],
    ['🌬 Wind farm', 'near', { k: 'wind' }], ['🛢 Oil field', 'near', { k: 'oil' }], ['☀ Solar farm', 'near', { k: 'solar' }],
    ['⛽ Roadside stop', 'near', { k: 'stop' }], ['🛩 Desert airstrip', 'near', { k: 'airstrip' }], ['🌳 Lakeview Park', 'near', { k: 'park' }],
    ['🛶 Pine Lake camp', 'near', { k: 'lakecamp' }], ['🏊 Stadium Lido (pool)', 'near', { k: 'pool' }], ['🏞 Cedar Creek', 'near', { k: 'towncreek' }], ['⚓ Wreck Island', 'near', { k: 'wreck' }], ['🌿 The maze against the clock', 'near', { k: 'maze' }], ['♨ Granite Hot Springs', 'near', { k: 'springs' }], ['🌊 Splash Canyon Water Park', 'near', { k: 'waterpark' }], ['🪵 Driftwood Point', 'near', { k: 'coastfalls' }], ['🏀 North Point Courts', 'near', { k: 'courts' }], ['🎡 The pier with the Ferris wheel', 'near', { k: 'pier' }], ['🍇 Willow River Vineyard', 'near', { k: 'vineyard' }], ['⛳ The golf course (Lakeside Greens)', 'near', { k: 'golf' }], ['🍎 Willow River Orchard', 'near', { k: 'orchard' }], ['🦭 Seal Islets', 'near', { k: 'seals' }], ['🎈 Dry Creek Balloon Field', 'near', { k: 'balloons' }], ['⛪ Old Mission Ruins', 'near', { k: 'mission' }], ['🌿 Fern Gorge', 'near', { k: 'gorge' }], ['🗿 The Sentinel Stones', 'near', { k: 'stones' }], ['🧺 Old Town Market', 'near', { k: 'market' }], ['✈ Dry Creek Boneyard', 'near', { k: 'boneyard' }], ['💜 Cedar Point Lavender', 'near', { k: 'lavender' }],
  ] },
  { id: 'wardrobe', title: '👗 Debug wardrobe', items: [['👗 Every piece and option (saving adds them to my wardrobe)…', '@wardrobe']] },
  // rescue anywhere (tasks #409, #420: server/dev.js devRescue)
  { id: 'rescue', title: '🛟 Rescue (water & wilds)', items: [
    ['🚤 Go down in the water (the rescue boat comes)', 'rescue', { at: 'water' }], ['🚑 Go down out in the wilds (off-road ambulance)', 'rescue', { at: 'wild' }],
    ['🛥 Boats with people aboard (riders in open boats)', 'rescue', { at: 'crew' }], ['🚤 Rescue boat', 'car', { m: 'rescueboat' }],
  ] },
  // a night out (IN14: server/systems/bowling.js)
  // the Employment Center (server/systems/jobcenter.js): its two counters; the ad readied (played enough, today's count cleared)
  { id: 'jobcenter', title: '💼 Employment Center', items: [['💼 The front desk (office work)', 'near', { k: 'jobcenter' }], ['💻 The job computer (listings; the ad when ads are on)', 'near', { k: 'jobpc' }], ['📺 Ready for the ad (time played, today\'s count cleared)', 'adready']] },
  { id: 'nightout', title: '🎳 Bowling & cinema', items: [['🎳 Pinwheel Lanes (bowling alley, at the shoe counter)', 'near', { k: 'bowling' }], ['🎬 The Grand Theater (cinema, at the ticket counter)', 'near', { k: 'cinema' }]] },
  // people going about their lives (task #423: server/systems/activities.js) - the nearest spot, filled, you a little way off
  { id: 'activities', title: '🎣 People going about', items: [
    ['🎣 Anglers on a pier', 'act', { k: 'anglers' }], ['♟ Chess in the park', 'act', { k: 'chess' }], ['🧺 A picnic', 'act', { k: 'picnic' }],
    ['🎨 A street painter', 'act', { k: 'painter' }], ['🧽 Washing the car', 'act', { k: 'carwash' }], ['💬 Neighbors chatting', 'act', { k: 'chat' }],
    ['🍅 Pickers in a field', 'act', { k: 'pickers' }], ['⛏ Miners at the rock face', 'act', { k: 'miners' }],
    ['🦺 A hunter and his dog', 'act', { k: 'hunter' }], ['🏀 A pickup game at the courts', 'act', { k: 'hoops' }], ['🎱 Pool at a bar', 'act', { k: 'pool' }], ['🎰 A casino floor / a bar\'s card table', 'act', { k: 'cards' }],
    ['🍔 Eating at a diner (a cafe, a bistro)', 'act', { k: 'diners' }],
  ] },
  // the people of the wilds (Nature-C4: server/systems/wildfolk.js) - the nearest spot, filled, you a little way off
  { id: 'wildfolk', title: '🥾 People of the wilds', items: [
    ['🎩 A park ranger on the beat (talk to them)', 'act', { k: 'ranger' }], ['🥾 Backpackers or a runner on a trail', 'act', { k: 'trail' }],
    ['🔭 A birdwatcher by the water', 'act', { k: 'birders' }], ['🎣 An angler at a creek\'s hold', 'act', { k: 'holds' }],
    ['🛶 A kayaker on the shore', 'act', { k: 'kayakers' }], ['🧗 Climbers at a crag', 'act', { k: 'climbers' }],
    ['🍄 A forager on their rounds', 'act', { k: 'foragers' }], ['🏕 A camper cooking by the tent', 'act', { k: 'campcook' }],
  ] },
  // vehicle damage you can see (task #402: server/dev.js 'vdmg')
  { id: 'vdmg', title: '🚗 Vehicle damage', items: [
    ['🚗 Scuffed (front)', 'vdmg', { s: 1 }], ['🚗 Dented (front)', 'vdmg', { s: 2 }], ['🚗 Crumpled (front, bumper off)', 'vdmg', { s: 3 }],
    ['🚗 Rear-ended (crumpled back)', 'vdmg', { s: 3, z: 2 }], ['🚗 Engine dead (door hanging, then fire)', 'vdmg', { s: 4 }], ['🔫 Shot up', 'vdmg', { s: 'shot' }],
    ['🗡 Cut in two (plasma blade)', 'vdmg', { s: 'cut' }], ['🛻 Pickup at its worst', 'vdmg', { s: 4, m: 'pickup' }], ['🚐 Van at its worst', 'vdmg', { s: 4, m: 'van' }],
  ] },
  // flying (shared/flight.js, server/systems/aircraft.js): an aircraft beside you; the airport's runway and the airstrip
  { id: 'air', title: '🚁 Flying', items: [
    ['🛫 A light plane in the air, you flying it', 'car', { m: 'plane', alt: 500, in: 1 }], ['🚁 A helicopter in the air, you flying it', 'car', { m: 'heli', alt: 400, in: 1 }], ['🛫 A runway (take off from it)', 'near', { k: 'runway' }],
    ['🪂 Skydive: high over here, a parachute in your inventory', 'sky', { alt: 900, chute: 1 }], ['🪂 Skydive with no parachute (steer for the water)', 'sky', { alt: 900 }], ['🪂 A parachute in my bag', 'give', { kind: 'item', id: 'parachute', n: 1 }], ['🅷 A helipad', 'near', { k: 'helipad' }], ['🛩 Desert airstrip', 'near', { k: 'airstrip' }],
  ] },
  // fire on people, the tank, the explosion tester (H58: server burning.js, tank.js, boomtest.js)
  { id: 'fire', title: '🔥 Fire, the tank & the Boom Tester', items: [
    ['🧨 Boom Tester (shoot it: the blast where it lands; reload picks the kind)', 'give', { kind: 'weapon', id: 'boomtest', n: 1 }],
    ['🧨 Boom Tester as a real weapon (NPCs react, police come, it counts)', 'give', { kind: 'weapon', id: 'boomtest', n: 1, live: 1 }],
    ['🪖 A tank (drive; the turret follows your aim; fire the cannon)', 'car', { m: 'tank' }],
    ['🔥 Set me on fire (roll, run or find water)', 'burn', { k: 'me' }], ['🔥 People on fire ahead of me', 'burn', { k: 'crowd' }],
    ['🌧 Rain (fires go out faster)', 'rain'],
    ['🚒 Firefighter: a grass fire', 'firejob', { k: 'grass' }], ['🚒 Firefighter: a car on fire', 'firejob', { k: 'car' }], ['🚒 Firefighter: a burning wreck', 'firejob', { k: 'wreck' }],
    ['🚒 Firefighter: someone on fire', 'firejob', { k: 'person' }], ['🚒 Firefighter: a dumpster fire', 'firejob', { k: 'dumpster' }], ['🚒 Firefighter: a kitchen fire', 'firejob', { k: 'kitchen' }],
    ['🚑 Paramedic: someone who fell (treat them)', 'medicjob', { k: 'minor' }], ['🚑 Paramedic: someone badly hurt (to a hospital)', 'medicjob', { k: 'serious' }],
  ] },
  // gardening and farm work (H61: server gardening.js, farming.js)
  { id: 'farm', title: '🌱 Gardening & farm work', items: [
    ['🏡 A garden of my own (the nearest house, plants at every stage, seeds)', 'garden'], ['🍅 Everything in my gardens ripe', 'garden', { k: 'ripe' }],
    ['🚜 A tractor at the fields (the rows in every state)', 'farm'], ['🌾 A combine at the fields (it harvests two ripe rows at once)', 'farm', { k: 'combine' }], ['🌧 Rain (it waters the gardens)', 'rain'],
  ] },
  // driving for a living (H72: server taxijob.js, busjob.js, towjob.js)
  { id: 'drive', title: '🚕 Taxi, bus, tow truck, trucker & mail', items: [
    ['🚕 Taxi driver: a cab, a fare hailing beside me', 'cabjob'], ['🚌 Bus driver: the nearest line', 'busjob'], ['🛻 Tow truck: a car to tow', 'towjob'], ['🚖 Crazy Taxi: a run, me at the wheel', 'crazycab'], ['🚛 Trucker: a haul, the rig by me', 'haul'], ['📬 Mail route: the van', 'mailjob'], ['✉ Mail route: on foot', 'mailjob', { k: 'walk' }], ['✋ Hail a cab (players on duty)', 'cabhail'],
  ] },
  // working for a living, batch 8 (server forklift.js, fishboat.js, rangerjob.js)
  { id: 'work8', title: '🏗 Forklift, fishing boat & ranger', items: [
    ['🏗 Forklift driver: the nearest yard, at the wheel', 'forklift'], ['🎣 Fishing boat: the trawler at the nearest dock', 'fishboat'],
    ['🕶 A Thief\'s Kit, out: pockets', 'thief', {}], ['🕶 The nearest front door, night', 'thief', { door: 1 }], ['🕶 In a house at night', 'thief', { in: 1, kind: 'house' }], ['🕶 In a mansion at night', 'thief', { in: 1, kind: 'mansion' }],
    ['🧹 Community service: feared here, eight bags of litter to pick up', 'service'],
    ['🌲 Ranger: walk the trail', 'ranger', { k: 'patrol' }], ['🌲 Ranger: clear the litter', 'ranger', { k: 'litter' }], ['🌲 Ranger: a campfire left burning', 'ranger', { k: 'fire' }], ['🌲 Ranger: a lost hiker', 'ranger', { k: 'hiker' }],
  ] },
];
