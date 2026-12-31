// Titles (docs/ENDGAME-PLAN-2026-12-26.md; the owner, 12-26 11:42: "The different titles look like a good start! Let's
// begin with that" - "each type of work or way to play should have its own level system", a symbol "near or above your
// name but nothing too visually distracting", "level up multiple titles"). A title is a ladder of its own for one way
// of playing: TITLE_RANKS ranks in four tiers of five (TIERS), climbed only by doing that thing; one character climbs
// them all. The three careers (Crime, Police, Business: rules.js CAREERS) stay as they are, beside these.
// Here: the ladders, their symbols and what feeds them - numbers the owner can tune. server/systems/titles.js keeps
// the XP; server/systems/cosmetics.js puts the one you wear over your name (its tier and its symbol).
export const TIERS = ['Novice', 'Skilled', 'Expert', 'Master'];
export const TITLE_RANKS = 20, TIER_RANKS = 5;
// the XP that holds rank r (0..19): 0, 50, 140, 270 ... 650 at Skilled, 2,300 at Expert, 4,950 at Master, 7,790 at the top
// (12-27 11:43, the owner's "Yea lets make those changes": the climb halved - Master was 4,950 XP, 124 full shifts at the
// least; it is 2,475 now - and a rank is never empty: rankCash below)
export const rankXp = (r) => 10 * r * r + 15 * r;
// every rank reached pays this into your bank (the tier's prize on top at a tier), and every TITLE_REFILL ranks the
// trade's kit is topped up (its supplies: rules-trials.js TRIAL_KIT)
export const rankCash = (r) => 200 + 100 * r;
export const TITLE_REFILL = 3;
export function rankAt(xp) { let r = 0; while (r + 1 < TITLE_RANKS && (xp || 0) >= rankXp(r + 1)) r++; return r; }
export const tierOf = (r) => Math.min(TIERS.length - 1, Math.floor(r / TIER_RANKS));
const NUM = ['I', 'II', 'III', 'IV', 'V'];
export const rankName = (k, r) => `${TIERS[tierOf(r)]} ${TITLES[k].name} ${NUM[r % TIER_RANKS]}`;   // "Skilled Angler II"
export const plateName = (k, r) => `${TIERS[tierOf(r)]} ${TITLES[k].name}`;                         // over a name: "Skilled Angler"

// sym: the symbol by the name - eleven rows of eleven, '#' a dot (the bounty skull's size; the page shades it in the
// tier's metal from the nameplate itself, no art file: client/namemarks.js)
export const TITLES = {
  angler: { name: 'Angler', by: 'Fish landed - the rarer and heavier, the more. Shifts on the fishing boats and the deep-sea charters. Three Waters.',
    sym: ['...........', '...##....#.', '..####..##.', '.######.##.', '#########..', '#.#######..', '#########..', '.######.##.', '..####..##.', '...##....#.', '...........'] },
  hunter: { name: 'Hunter', by: 'Animals field-dressed - a clean kill pays more, a legendary animal far more. On the Trail.',
    sym: ['#..#...#..#', '#.##...##.#', '###.....###', '.##.....##.', '..#######..', '..#######..', '..#.###.#..', '..#######..', '...#####...', '...#.#.#...', '....###....'] },
  driver: { name: 'Driver', by: 'Paid shifts on the road and the rails: taxi, bus, mail, haulage, towing, deliveries, the trains. The Run, by road. Secure hauls.',
    sym: ['...#####...', '.##.....##.', '.#.......#.', '#...###...#', '###########', '#...###...#', '#....#....#', '.#...#...#.', '.##..#..##.', '...#####...', '...........'] },
  pilot: { name: 'Pilot', by: 'Paid flying: charter flights and crop dusting. The Run, by air. VIP tours.',
    sym: ['...........', '#....#....#', '##..###..##', '###.###.###', '###########', '.#########.', '..#######..', '....###....', '....###....', '.....#.....', '...........'] },
  medic: { name: 'Medic', by: 'Paid shifts saving people: paramedic, firefighter, search and rescue, the coast guard. Major incidents.',
    sym: ['....###....', '....###....', '....###....', '....###....', '###########', '###########', '###########', '....###....', '....###....', '....###....', '....###....'] },
  farmer: { name: 'Farmer', by: 'Paid work on the land: the farm, the fields, the woods. The Blue Ribbon.',
    sym: ['.....#.....', '....###....', '..#.###.#..', '..##.#.##..', '...#####...', '..#.###.#..', '..##.#.##..', '...#####...', '.....#.....', '.....#.....', '.....#.....'] },
  treasure: { name: 'Treasure Hunter', by: 'Buried chests dug up from a map scrap - the richer the chest, the more. Torn maps.',
    sym: ['...........', '..#######..', '.#########.', '###.###.###', '.#########.', '..#######..', '...#####...', '....###....', '.....#.....', '...........', '...........'] },
  racer: { name: 'Racer', by: 'Street races run to the line - a win counts most. Car soccer matches played out. The Circuit.',
    sym: ['##.##.##.#.', '##.##.##.#.', '..#..#..##.', '##.##.##.#.', '##.##.##.#.', '..#..#..##.', '#..........', '#..........', '#..........', '#..........', '#..........'] },
  // (12-27, from the owner's list of 12-26 11:42 - "Treasure hunter, Thief titles", "Bounty hunter")
  thief: { name: 'Thief', by: 'Stores robbed - a clean job, nobody hurt, counts more. Pockets picked, houses gone through at night. Heists pulled off, contraband run to a buyer. Stolen goods and hot money fenced.',
    sym: ['...........', '...........', '.#########.', '###########', '##...#...##', '##...#...##', '###########', '.####.####.', '..##...##..', '...........', '...........'] },
  bounty: { name: 'Bounty Hunter', by: 'Bounties brought in alive - the wanted handed over, not killed.',
    sym: ['.....#.....', '...#####...', '..#..#..#..', '.#...#...#.', '.#.......#.', '####.#.####', '.#.......#.', '.#...#...#.', '..#..#..#..', '...#####...', '.....#.....'] },
  // (12-28, the owner's "titles and rankings and rewards and progression systems for the quick play stuff too" - the plan's
  // one Arena title: docs/HEISTS-AND-MISSIONS-PLAN.md part 6. Fed by quick play's matches through the season ladder's own
  // gate - server/systems/qprank.js award; its badges, cards and looks: shared/rules-arena.js. Two crossed blades.)
  arena: { name: 'Gladiator', by: 'Quick Play matches played to their end, any mode - a win counts more. A match you leave, or stand through, counts nothing.',
    sym: ['#.........#', '##.......##', '.##.....##.', '..##...##..', '...##.##...', '....###....', '#..##.##..#', '##.#...#.##', '.###...###.', '..##...##..', '.#..#.#..#.'] },
  // (12-30, the last three of the plan he said yes to - docs/ENDGAME-PLAN-2026-12-26.md part 1; "lets make sure we're building all
  // the different titles we discussed", 12-27 11:43. The plan's Outlaw is the Thief; its Lawman and Tycoon are the Police and
  // the Business careers. Its gambler plays every game but the ones with a wager in them. A compass; a cup; a note.)
  explorer: { name: 'Explorer', by: 'Places found: every landmark and every district you set foot in for the first time. Assignment photos. A place seen from the air is not found. Your phone\'s Medals app knows the nearest one still waiting.',
    sym: ['.....#.....', '....###....', '....###....', '...#####...', '.####.####.', '####...####', '.####.####.', '...#####...', '....###....', '....###....', '.....#.....'] },
  contender: { name: 'Contender', by: 'Games played to the end: bowling, golf, tennis, pool, chess, hoops, air hockey, skating, surfing, the arcade. A win counts most, and against a person more.',
    sym: ['.#########.', '###########', '#.#######.#', '#.#######.#', '##.#####.##', '.#.#####.#.', '....###....', '.....#.....', '.....#.....', '...#####...', '..#######..'] },
  performer: { name: 'Performer', by: 'Sets played through: a song on the cardboard mat, or a gig on an instrument. The closer to the beat and the bigger the crowd, the more.',
    sym: ['....#######', '....#######', '....#.....#', '....#.....#', '....#.....#', '....#.....#', '....#.....#', '.####..####', '#####.#####', '#####.#####', '.###...###.'] },
};
// what a tier gives when it is reached (server/systems/titles.js give; once each, kept through a season's reset as the
// title is): a prize into the bank at Skilled, Expert, Master and at the top rank, and at Master the title's own
// piece of clothing (shared/lookcore.js: a gift piece - never sold). The numbers are small beside a day's play on
// purpose: the reward is the title and the piece. The owner's to tune.
export const TITLE_PRIZE = { tier: [0, 2500, 7500, 20000], top: 50000 };
export const MASTER_PIECE = { angler: "Captain's oilskin", hunter: 'Albino fur coat', driver: 'Racing leathers', pilot: "Aviator's jacket", medic: "Lifesaver's dress jacket", farmer: 'Harvest overalls',
  treasure: "Prospector's coat", racer: 'Podium jacket', thief: "Burglar's jacket", bounty: 'Bounty coat',
  explorer: 'Expedition coat', contender: "Champion's jacket", performer: 'Sequined jacket' };
// the vehicles a title gives, for good (the owner, 12-27: "pilot titles can unlock a helicopter, Driver or Racer titles
// unlock cool vehicles" - "give you permanent stuff"): by the step reached - 2 Expert, 3 Master. A car, bike, boat or
// horse goes into your garage list (profile.vehicles, marked `keep`: wrecked uninsured it is rebuilt like an insured
// one, never gone - insurance.js); an aircraft into your hangar (hangar.js: one you had bought is paid back). Master's
// comes in the title's gold (PAINTS[TITLE_PAINT]).
export const TITLE_VEHICLE = {
  pilot: { 2: 'duster', 3: 'heli' }, driver: { 2: 'suv', 3: 'limo' }, racer: { 2: 'rally', 3: 'supercar' },
  angler: { 2: 'speedboat', 3: 'cabincruiser' }, hunter: { 2: 'jeep', 3: 'monster' }, medic: { 2: 'scooter', 3: 'luxsedan' },
  treasure: { 2: 'dirtbike', 3: 'sailboat' }, farmer: { 2: 'pickup', 3: 'horse' },
  thief: { 2: 'hothatch', 3: 'muscle' }, bounty: { 2: 'chopper', 3: 'convertible' },
  explorer: { 2: 'tourer', 3: 'seaplane' }, contender: { 2: 'pontoon', 3: 'sports' }, performer: { 2: 'icecream', 3: 'lowrider' },
};
export const TITLE_PAINT = 4;
// A title's weapon (the owner, 12-27 09:03: "A titles weapon should stay at your locker or storage so you can always go
// pick it up ... It doesn't stay on you when you respawn you still have to go pick it up from your storage"): at Skilled,
// for the titles a weapon belongs to, one of the game's own (shared/items.js WEAPONS) comes to your stash with
// TITLE_WEAPON_MAGS magazines - and it is yours for good: where you would lose it (you fall, you are booked) it goes
// back to your stash instead, and it cannot be handed to anyone (server/systems/arms.js kept; profile.titleArms).
export const TITLE_WEAPON = { hunter: 'firebow', bounty: 'revolver', thief: 'spistol', farmer: 'shotgun', treasure: 'sword' };
export const TITLE_WEAPON_TIER = 1;
export const TITLE_WEAPON_MAGS = 4;   // (the yellow gold of shared/vehicles.js PAINTS)
export const TITLE_KEYS = Object.keys(TITLES);
// A career's rank worn over your name has its symbol too (the owner, 12-27 09:03, of the police: "it should have title
// symbols too"): the same 11 x 11, drawn in the metal of how far up the ladder the rank is (cosmetics.js plateOf).
// The police: a shield with a star cut into it. (Crime and Business: none yet.)
export const CAREER_SYM = {
  police: ['###########', '###########', '#####.#####', '#####.#####', '##.......##', '####...####', '###..#..###', '.##.###.##.', '.#########.', '..#######..', '....###....'],
};
// the metal of rank r on a ladder whose top is `top`: a quarter of the ladder each (steel, bronze, silver, gold)
export const careerMetal = (r, top) => Math.min(TIERS.length - 1, Math.floor((r * TIERS.length) / (top + 1)));
export const symOf = (k) => TITLES[k].sym.join('');   // (121 characters: the nameplate's `s`)

// what feeds them (server/systems/titles.js, from the game's own progress events: careers.js note)
//   fish   a fish landed: base + the square root of its value, `most` at the most (a sardine 4, a striped bass 12)
//   hunt   an animal dressed, by its hide's grade (1..3); a legendary animal `legend`
//   shift  a paid shift ended (the job's type -> the title): 1 XP for every `per` dollars it paid, `most` a shift -
//          the cap keeps money made some other way while on the job from counting for much
//   treasure  a buried chest dug up, by its tier (1..4: wood, steel, iron, carbon-gold - rules-play.js TREASURE)
//   race      a street race finished / won; soccer: a car soccer match played out / won
//   rob       a store robbed: base + 1 for every `per` dollars taken, `most` at the most, `clean` more with nobody hurt;
//             heist: a heist pulled off; fence: stolen goods or hot money fenced, 1 for every `per` dollars, `most` a time
//   bounty    a bounty brought in alive (bounties.js: not a kill); fugitive: one of the board's own brought in alive, by
//             its tier (ordinary, dangerous, legendary - rules.js FUGITIVE: none over a shift's `most`)
export const TITLE_XP = { fish: { base: 2, most: 60 }, hunt: { grade: [0, 6, 10, 16], legend: 60 }, shift: { per: 25, most: 120 },
  treasure: [0, 20, 35, 55, 90], race: { run: 8, win: 20 }, soccer: { played: 6, win: 14 },
  rob: { base: 8, per: 50, most: 40, clean: 6 }, pick: 2, burgle: { clean: 45, woke: 20 }, heist: 80, smuggle: { thief: 40, road: 25, air: 40 }, incident: 90, secure: 90, vip: 90, tornmap: 90, legend: 60, fair: 90, circuit: 90, waters: 90, beacons: 90, allround: 90, onenight: 90, fence: { per: 100, most: 30 }, bounty: 45, fugitive: [45, 65, 100],
  // match     a quick play match played to its end: 1 XP for every `per` of the experience the season ladder COUNTED for it
  //           (server/systems/qprank.js award - after its rules: more for a win, bots less, nothing for a match left or
  //           stood through, the day's ceiling) - so the title is never climbed where the ladder is not
  match: { per: 5 },
  // found     a landmark or a district set foot in for the first time (feats.js); photo: an assignment photo taken (photos.js)
  // game      a game played to its end / won, `people` more for a win against a person; a small one (a hole of golf, five baskets in a
  //           row, a combo, a wave) counts half; `most` a day in all (titles.js)
  // gig       a set played through (music.js): base, + up to `acc` for the beat (from half of it on), + `crowd` a person watching
  found: { mark: 12, dist: 8 }, photo: 15, game: { played: 6, won: 14, people: 6, most: 300 }, gig: { base: 6, acc: 24, crowd: 1.5, most: 50 } };
export const SHIFT_TITLE = {
  cab: 'driver', crazy: 'driver', bus: 'driver', mail: 'driver', haul: 'driver', towjob: 'driver', trainjob: 'driver', job: 'driver', forklift: 'driver',
  charter: 'pilot', dusting: 'pilot',
  medic: 'medic', fire: 'medic', sar: 'medic', coast: 'medic',
  farm: 'farmer', fieldwork: 'farmer', wood: 'farmer',
  deepsea: 'angler', fishboat: 'angler', poach: 'hunter', ranger: 'hunter',
};
// a title's plate on the nameplate: 't:<key>' (cosmetics.js - worn like any plate; its text is the tier you hold now)
export const titlePlate = (id) => { const m = /^t:(\w+)$/.exec(id || ''); return m && TITLES[m[1]] ? m[1] : null; };
