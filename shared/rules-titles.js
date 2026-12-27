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
export const rankXp = (r) => 20 * r * r + 30 * r;
export function rankAt(xp) { let r = 0; while (r + 1 < TITLE_RANKS && (xp || 0) >= rankXp(r + 1)) r++; return r; }
export const tierOf = (r) => Math.min(TIERS.length - 1, Math.floor(r / TIER_RANKS));
const NUM = ['I', 'II', 'III', 'IV', 'V'];
export const rankName = (k, r) => `${TIERS[tierOf(r)]} ${TITLES[k].name} ${NUM[r % TIER_RANKS]}`;   // "Skilled Angler II"
export const plateName = (k, r) => `${TIERS[tierOf(r)]} ${TITLES[k].name}`;                         // over a name: "Skilled Angler"

// sym: the symbol by the name - seven rows of seven, '1' a dot (drawn by the page from the nameplate itself: no art file)
export const TITLES = {
  angler: { name: 'Angler', by: 'Fish landed - the rarer and heavier, the more. Shifts on the fishing boats and the deep-sea charters.',
    sym: ['0000000', '0110001', '1111011', '1111110', '1111011', '0110001', '0000000'] },
  hunter: { name: 'Hunter', by: 'Animals field-dressed - a clean kill pays more, a legendary animal far more.',
    sym: ['0111110', '1111111', '1011101', '1111111', '0110110', '0111110', '0101010'] },
  driver: { name: 'Driver', by: 'Paid shifts on the road and the rails: taxi, bus, mail, haulage, towing, deliveries, the trains.',
    sym: ['0111110', '1000001', '1111111', '1011101', '1001001', '1001001', '0111110'] },
  pilot: { name: 'Pilot', by: 'Paid flying: charter flights and crop dusting.',
    sym: ['0000000', '1100011', '1111111', '0111110', '0011100', '0001000', '0000000'] },
  medic: { name: 'Medic', by: 'Paid shifts saving people: paramedic, firefighter, search and rescue, the coast guard.',
    sym: ['0011100', '0011100', '1111111', '1111111', '1111111', '0011100', '0011100'] },
  farmer: { name: 'Farmer', by: 'Paid work on the land: the farm, the fields, the woods.',
    sym: ['0001000', '0101010', '0011100', '0101010', '0011100', '0001000', '0001000'] },
  treasure: { name: 'Treasure Hunter', by: 'Buried chests dug up from a map scrap - the richer the chest, the more.',
    sym: ['0001000', '0011100', '0111110', '1111111', '0111110', '0011100', '0001000'] },
  racer: { name: 'Racer', by: 'Street races run to the line - a win counts most. Car soccer matches played out.',
    sym: ['1010101', '0101010', '1010101', '0101010', '1000000', '1000000', '1000000'] },
};
// what a tier gives when it is reached (server/systems/titles.js give; once each, kept through a season's reset as the
// title is): a prize into the bank at Skilled, Expert, Master and at the top rank, and at Master the title's own
// piece of clothing (shared/lookcore.js: a gift piece - never sold). The numbers are small beside a day's play on
// purpose: the reward is the title and the piece. The owner's to tune.
export const TITLE_PRIZE = { tier: [0, 2500, 7500, 20000], top: 50000 };
export const MASTER_PIECE = { angler: "Captain's oilskin", hunter: 'Albino fur coat', driver: 'Racing leathers', pilot: "Aviator's jacket", medic: "Lifesaver's dress jacket", farmer: 'Harvest overalls',
  treasure: "Prospector's coat", racer: 'Podium jacket' };
export const TITLE_KEYS = Object.keys(TITLES);
export const symOf = (k) => TITLES[k].sym.join('');   // (49 characters: the nameplate's `s`)

// what feeds them (server/systems/titles.js, from the game's own progress events: careers.js note)
//   fish   a fish landed: base + the square root of its value, `most` at the most (a sardine 4, a striped bass 12)
//   hunt   an animal dressed, by its hide's grade (1..3); a legendary animal `legend`
//   shift  a paid shift ended (the job's type -> the title): 1 XP for every `per` dollars it paid, `most` a shift -
//          the cap keeps money made some other way while on the job from counting for much
//   treasure  a buried chest dug up, by its tier (1..4: wood, steel, iron, carbon-gold - rules-play.js TREASURE)
//   race      a street race finished / won; soccer: a car soccer match played out / won
export const TITLE_XP = { fish: { base: 2, most: 60 }, hunt: { grade: [0, 6, 10, 16], legend: 60 }, shift: { per: 25, most: 40 },
  treasure: [0, 20, 35, 55, 90], race: { run: 8, win: 20 }, soccer: { played: 6, win: 14 } };
export const SHIFT_TITLE = {
  cab: 'driver', crazy: 'driver', bus: 'driver', mail: 'driver', haul: 'driver', towjob: 'driver', trainjob: 'driver', job: 'driver', forklift: 'driver',
  charter: 'pilot', dusting: 'pilot',
  medic: 'medic', fire: 'medic', sar: 'medic', coast: 'medic',
  farm: 'farmer', fieldwork: 'farmer', wood: 'farmer',
  deepsea: 'angler', fishboat: 'angler', poach: 'hunter', ranger: 'hunter',
};
// a title's plate on the nameplate: 't:<key>' (cosmetics.js - worn like any plate; its text is the tier you hold now)
export const titlePlate = (id) => { const m = /^t:(\w+)$/.exec(id || ''); return m && TITLES[m[1]] ? m[1] : null; };
