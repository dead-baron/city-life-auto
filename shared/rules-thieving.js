// THE THIEF'S OWN WORK (12-29; the owner, 12-26 11:42, of the Thief: "pickpocketing NPCs or maybe even players, breaking into
// houses, stealth heists at night"). NPCs' pockets and houses only: never another player's. Both are for a thief's kit in
// use (the bag, or the quick bar) - put away, nobody's back and nobody's door offers anything, so no crime by accident.
// server/systems/pickpocket.js, server/systems/burglary.js. Every number is a first one.
// (its price is on the black market's shelf: items.js SHOPS.fence)
export const KIT = { id: 'thiefkit' };

// A POCKET: from behind, within reach px, while they are not looking (behind: radians off their way that is behind them); s
// seconds with a hand in it, staying within slip px and behind them as they walk. feel: the chance they feel it anyway,
// [at the least, and so much more for the quickest of them] (server/entities.js ARCHETYPES reflex)
//   share    of what somebody of their kind carries (ARCHETYPES cash), times the district's wealth (rules.js ROB_TILL_TIER)
//   item     the chance of the thing their kind carries, as a share of the chance they have it on them
//   dayMost  what a day's pockets pay in full; past it, `thin` of it
//   missS    so long after, some of them (misses) feel for it and find it gone - far enough on not to know who
export const PICK = { reach: 38, slip: 56, behind: 1.7, s: 1.1, feel: [0.02, 0.1], share: 0.35, item: 0.3, dayMost: 900, thin: 0.2, misses: 0.5, missS: [8, 16] };

// A HOUSE AT NIGHT: any home on the map you do not own, after dark: its lock picked (lockS, standing at its door), and inside
// a copy of it that is yours alone. Somebody is asleep in there.
//   day      so many houses a day pay in full, `thin` of it after; restH: the same house again, so many hours later
//   noise    0 to 1, less by `fade` a second. step: your feet within stepPx of the bed, more the nearer; board: a floorboard
//            that creaks (boards: how many by the home's tier, lit so you can go round); each thing gone through has its own.
//            At `stir` they stir; at 1 they are up, and the police are called: out in outS seconds
//   up       in the better homes (from tier upTier) they get up for a glass of water, [first, last] seconds after you came,
//            and see as people see (rules-missions.js TOWER see, half) - walk: how fast
export const BREAK = { lockS: 4, reach: 34, day: 4, thin: 0.25, restH: 20, fade: 0.09, stepPx: 150, step: 0.34, board: 0.42, boards: [2, 3, 5, 7], stir: 0.55, outS: 12, upTier: 1, up: [16, 34], againS: [30, 50], drinkS: 3.5, walk: 52, heat: 26, sit: 1.6 };
// what is worth going through, by the plan's letter (homelayout.js): what the button says; s seconds of it; noise in all;
// cash [by the home's tier]; item: [what, how many by tier, the chance by tier]
export const LOOT = {
  K: { say: 'Go through the kitchen drawers', got: 'the kitchen', s: 2.2, noise: 0.3, cash: [15, 0, 0, 0], item: ['candlesticks', [0, 1, 1, 2], [0, 1, 1, 1]] },
  W: { say: 'Go through the wardrobe', got: 'the wardrobe', s: 2.6, noise: 0.26, cash: [25, 45, 60, 90], item: ['jewelry', [1, 1, 1, 1], [0.1, 0.3, 0.45, 0.8]] },
  A: { say: 'Go through the hall table', got: 'the hall table', s: 1.5, noise: 0.2, cash: [30, 55, 80, 140] },
  b: { say: 'The bedside table - right beside them', got: 'the bedside table', s: 1.6, noise: 0.34, cash: [0, 0, 0, 0], item: ['goldWatch', [1, 1, 1, 1], [0.2, 0.7, 1, 1]] },
  S: { say: 'Crack the safe', got: 'the safe', s: 8, noise: 0.3, cash: [90, 220, 320, 520], item: ['bonds', [0, 1, 2, 3], [0, 1, 1, 1]] },
  Q: { say: 'Go through the bookshelf', got: 'the bookshelf', s: 2, noise: 0.24, cash: [0, 0, 40, 80], item: ['laptop', [0, 1, 1, 1], [0, 0.6, 1, 1]] },
};
