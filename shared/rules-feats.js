// Achievements (the owner, 12-26 03:56: "I want there to be more reasons to come back ... achievements ... a huge list of
// awesome rewards"): eleven sets of ten, one for each way of living here and one nobody tells you about. Each is a medal -
// bronze, silver or gold - paid once into your bank; a set finished pays again; and the count of medals, whichever they
// are, brings the things to be seen in (MILES). Nothing here is stronger, nothing is sold, nothing is lost: they are kept
// through a season's reset, as titles are. server/systems/feats.js counts them, client/feats.js is the phone's page.
//   An achievement: [id, metal (0-2), name, need, how it counts, the line for the player (from its need)]
//   how:  { ev, ok?, sum? }        the progress events that count (careers.js note), one each - or the dollars of each, d.n
//         { set, of? }             how many different ones of a kind you have to your name (SETS below; of: a part of the
//                                  map's landmarks, by their names - MARKS - and then the map says how many there are)
//         { at }                   something the character has: feats.js STATE reads it
//         { spot }                 a secret: feats.js SPOT knows the moment
// The ids are saved: never one used again for something else. All numbers and words first ones, the owner's to change.
import { SHIFT_TITLE } from './rules-titles.js';
import { MISSION_KINDS } from './rules-missions.js';
import { CHAPTERS } from './rules-story.js';

export const METALS = ['Bronze', 'Silver', 'Gold'];
export const FEAT_PAY = [200, 750, 2000];
export const SET_PAY = 5000;
// the landmarks that make a list of their own, by the last word of their names
export const MARKS = { light: /\bLight$/, falls: /\bFalls$/, camp: /\bCamp(ground)?$/ };

const n = (x) => x.toLocaleString('en-US'), KINDS = Object.keys(MISSION_KINDS).length;
const ev = (e, ok, sum) => ({ ev: Array.isArray(e) ? e : [e], ok, sum });
const set = (s, of) => ({ set: s, of }), at = (k) => ({ at: k }), spot = (k) => ({ spot: k });
const medic = (d) => SHIFT_TITLE[d.job] === 'medic';

export const FEAT_SETS = [
  { k: 'map', n: 'The Map', by: 'Go and look.', list: [
    ['m1', 0, 'Out of Town', 10, set('dist'), (q) => `Set foot in ${q} districts`],
    ['m2', 2, 'Every Corner', 45, set('dist'), (q) => `Set foot in ${q} districts`],
    ['m3', 0, 'Sightseer', 15, set('mark'), (q) => `Find ${q} landmarks`],
    ['m4', 1, 'The Long Way Round', 75, set('mark'), (q) => `Find ${q} landmarks`],
    ['m5', 2, 'Cartographer', 140, set('mark'), (q) => `Find ${q} landmarks`],
    ['m6', 1, 'Keeper', 6, set('mark', 'light'), (q) => `Stand at all ${q} lighthouses`],
    ['m7', 1, 'White Noise', 4, set('mark', 'falls'), (q) => `Stand at all ${q} waterfalls`],
    ['m8', 1, 'Happy Camper', 9, set('mark', 'camp'), (q) => `Find all ${q} camps and campgrounds`],
    ['m9', 0, 'Downstairs', 2, set('ug'), () => 'Go down into the sewers, and into a cave'],
    ['m10', 1, 'Gravity', 1, ev('skyland'), () => 'Jump out of something flying and land under a parachute'],
  ] },
  { k: 'work', n: 'Honest Work', by: 'Somebody has to.', list: [
    ['w1', 0, 'First Paycheck', 1, ev('shift'), () => 'Finish a paid shift'],
    ['w2', 1, 'Regular', 25, ev('shift'), (q) => `Finish ${q} paid shifts`],
    ['w3', 2, 'Lifer', 150, ev('shift'), (q) => `Finish ${q} paid shifts`],
    ['w4', 0, 'Odd Jobs', 5, set('job'), (q) => `Work ${q} different jobs`],
    ['w5', 1, 'Jack of All Trades', 12, set('job'), (q) => `Work ${q} different jobs`],
    ['w6', 0, 'Clean Hands', 10000, at('clean'), (q) => `Earn $${n(q)} honestly`],
    ['w7', 2, 'Quarter Million, Taxed', 250000, at('clean'), (q) => `Earn $${n(q)} honestly`],
    ['w8', 1, 'Trusted', 3, at('honest'), () => 'Finish a Secure Haul, a VIP tour and a Major Incident'],
    ['w9', 1, 'Timber', 40, at('felled'), (q) => `Fell ${q} trees`],
    ['w10', 1, 'Good Neighbor', 250, at('sam'), (q) => `Reach ${q} on the good neighbor count: help people who need it`],
  ] },
  { k: 'road', n: 'The Road', by: 'Drive it like you mean it.', list: [
    ['r1', 0, 'Test Drive', 10, set('veh'), (q) => `Take the wheel of ${q} different kinds of vehicle`],
    ['r2', 1, 'Motor Pool', 30, set('veh'), (q) => `Take the wheel of ${q} different kinds of vehicle`],
    ['r3', 2, 'Every Key on the Board', 60, set('veh'), (q) => `Take the wheel of ${q} different kinds of vehicle`],
    ['r4', 0, 'First Across', 1, at('races'), () => 'Win a street race'],
    ['r5', 2, 'Nothing in the Mirror', 25, at('races'), (q) => `Win ${q} street races`],
    ['r6', 1, 'Extra Time', 5, ev('soccerWin'), (q) => `Win ${q} matches of car soccer`],
    ['r7', 1, 'Full Circuit', 1, ev('mission', (d) => d.job === 'circuit'), () => 'Finish a Circuit'],
    ['r8', 1, 'Keep the Change', 1000, at('crazy'), (q) => `Make $${n(q)} in one crazy taxi run`],
    ['r9', 1, 'Two-Car Garage, Twice', 5, at('cars'), (q) => `Own ${q} vehicles at once`],
    ['r10', 2, 'Wings', 1, at('wings'), () => 'Own an aircraft'],
  ] },
  { k: 'crime', n: 'The Wrong Side', by: 'Nobody saw anything.', list: [
    ['c1', 0, 'Sticky Fingers', 1, ev('rob'), () => 'Rob a store'],
    ['c2', 1, 'Nobody Got Hurt', 10, ev('cleanRob'), (q) => `Rob ${q} stores with nobody hurt`],
    ['c3', 0, 'Light Touch', 10, ev('pick'), (q) => `Pick ${q} pockets`],
    ['c4', 1, 'Sleep Tight', 8, ev('burgle', (d) => !!d.clean), (q) => `Empty ${q} houses without waking anybody`],
    ['c5', 1, 'Gone', 10, ev('hotEscape'), (q) => `Steal a car and lose the police ${q} times`],
    ['c6', 1, 'All Units', 1, ev('fiveOut'), () => 'Get to five stars, and get away'],
    ['c7', 0, 'Drill Sergeant', 1, ev('heist'), () => 'Pull off a heist'],
    ['c8', 2, 'The Professional', 20, ev('heist'), (q) => `Pull off ${q} heists`],
    ['c9', 2, 'Preferred Customer', 250000, ev('fence', null, 1), (q) => `Fence $${n(q)} of stolen goods and hot money`],
    ['c10', 2, 'Three Ways In', 3, at('bank3'), () => 'Take a bank loud, quiet and as an inside job'],
  ] },
  { k: 'law', n: 'The Right Side', by: 'Everybody saw everything.', list: [
    ['l1', 0, 'You Have the Right', 1, ev('arrest'), () => 'Make an arrest'],
    ['l2', 1, 'Known in the Holding Cells', 50, ev('arrest'), (q) => `Make ${q} arrests`],
    ['l3', 1, 'No Rough Stuff', 20, ev('arrest', (d) => !!d.gentle), (q) => `Bring in ${q} suspects unhurt`],
    ['l4', 2, 'The Big One', 1, ev('arrest', (d) => d.stars >= 5), () => 'Arrest somebody with five stars'],
    ['l5', 0, 'Alive, Please', 1, ev('bounty'), () => 'Bring in a bounty alive'],
    ['l6', 1, 'The Long List', 20, ev('bounty'), (q) => `Bring in ${q} bounties alive`],
    ['l7', 2, 'Legend, Retired', 1, ev('bounty', (d) => d.tier >= 3), () => 'Bring in a legendary fugitive alive'],
    ['l8', 0, 'Four Flats', 1, ev('spiked'), () => 'Stop a car with your spike strip'],
    ['l9', 1, 'Safe Hands', 3, ev(['recover', 'escort']), (q) => `Bring back stolen gold, or see an armored truck home, ${q} times`],
    ['l10', 1, 'On Call', 15, ev('shift', medic), (q) => `Finish ${q} shifts saving lives`],
  ] },
  { k: 'wild', n: 'The Wild', by: 'It was here first.', list: [
    ['h1', 0, 'First Bite', 1, at('fish'), () => 'Land a fish'],
    ['h2', 1, 'A Hundred Stories', 100, at('fish'), (q) => `Land ${q} fish`],
    ['h3', 1, 'Field Guide', 25, at('kinds'), (q) => `Catch ${q} different kinds of fish`],
    ['h4', 2, 'The Whole Tank', 60, at('kinds'), (q) => `Catch ${q} different kinds of fish`],
    ['h5', 1, 'This Big', 1, ev('fish', (d) => d.lb >= 60), () => 'Land a fish of 60 lb or more. No need to exaggerate'],
    ['h6', 0, 'Meat and Potatoes', 1, ev('hunt'), () => 'Hunt an animal and dress it'],
    ['h7', 1, 'Every Track', 8, set('game'), (q) => `Hunt ${q} different kinds of animal`],
    ['h8', 2, 'They Said It Was a Story', 1, ev('hunt', (d) => !!d.legend), () => 'Take a legendary animal'],
    ['h9', 0, 'X Marks It', 1, at('chests'), () => 'Dig up a buried chest'],
    ['h10', 2, 'Carbon and Gold', 1, ev('treasure', (d) => d.tier >= 4), () => 'Dig up a carbon-gold chest'],
  ] },
  { k: 'home', n: 'Settling In', by: 'You live here now.', list: [
    ['s1', 0, 'Keys', 1, at('homes'), () => 'Own a home'],
    ['s2', 2, 'Three Doors', 3, at('homes'), (q) => `Own ${q} homes`],
    ['s3', 1, 'Due on the First', 25000, ev('rent', null, 1), (q) => `Collect $${n(q)} in rent`],
    ['s4', 0, 'Somebody Waiting Up', 1, at('pet'), () => 'Give an animal a home'],
    ['s5', 1, 'Inseparable', 3, at('bond'), () => 'Become best friends with your pet'],
    ['s6', 1, 'A Full Shelf', 5, at('keeps'), (q) => `Have ${q} keepsakes in your trophy case`],
    ['s7', 2, 'Seven Figures', 1000000, at('money'), (q) => `Hold $${n(q)} at once`],
    ['s8', 1, 'In Shape', 1, at('skill'), () => 'Take a skill all the way up'],
    ['s9', 0, 'Walk-In Closet', 40, at('clothes'), (q) => `Own ${q} pieces of clothing`],
    ['s10', 1, 'Handy', 5, at('ups'), (q) => `Build ${q} upgrades into your homes`],
  ] },
  { k: 'play', n: 'Day Off', by: 'You earned it. Probably.', list: [
    ['p1', 0, 'Pins and Needles', 3, ev('strike'), (q) => `Bowl ${q} strikes`],
    ['p2', 1, 'The 200 Club', 200, at('bowl'), (q) => `Bowl a game of ${q}`],
    ['p3', 2, 'One Shot', 1, at('ace'), () => 'Hole one in one'],
    ['p4', 1, 'Regular at the Break', 25, at('surf'), (q) => `Ride ${q} waves`],
    ['p5', 1, 'Nothing but Net', 10, at('hoops'), (q) => `Sink ${q} baskets in a row`],
    ['p6', 1, 'Curb Appeal', 5000, at('skate'), (q) => `Land a ${n(q)}-point combo on a skateboard`],
    ['p7', 0, 'Press Pass', 10, at('photos'), (q) => `Take ${q} assignment photos`],
    ['p8', 0, 'Quarters', 4, at('arcade'), (q) => `Put a score on ${q} different arcade games`],
    ['p9', 1, 'Checkmate', 1, at('chess'), () => 'Win a game of chess'],
    ['p10', 0, 'Home Video', 1, at('films'), () => 'Own a film for the TV at home'],
  ] },
  { k: 'arena', n: 'Quick Play', by: 'Three minutes. No hard feelings.', list: [
    ['q1', 0, 'Next', 1, ev('match', (d) => !!d.fin), () => 'Finish a match'],
    ['q2', 1, 'Next, Next, Next', 50, ev('match', (d) => !!d.fin), (q) => `Finish ${q} matches`],
    ['q3', 2, 'One More and Then Bed', 300, ev('match', (d) => !!d.fin), (q) => `Finish ${q} matches`],
    ['q4', 0, 'On the Board', 1, ev('match', (d) => !!d.fin && !!d.won), () => 'Win a match'],
    ['q5', 2, 'House Rules', 50, ev('match', (d) => !!d.fin && !!d.won), (q) => `Win ${q} matches`],
    ['q6', 1, 'A Bit of Everything', 8, set('mode'), (q) => `Finish a match in ${q} different modes`],
    ['q7', 1, 'Somebody Stop Them', 1, ev('match', (d) => !!d.fin && d.streak >= 8), () => 'Get eight in a row without going down, in one match'],
    ['q8', 1, 'Top of the Sheet', 10, ev('match', (d) => !!d.fin && !!d.top), (q) => `Have the most kills in ${q} matches`],
    ['q9', 1, 'Real People', 5, ev('match', (d) => !!d.fin && !!d.won && !!d.vsPeople), (q) => `Win ${q} matches with other players in them`],
    ['q10', 2, 'Five Badges', 5, at('badges'), (q) => `Complete all ${q} mode badges`],
  ] },
  { k: 'jobs', n: 'Big Jobs', by: 'Everyone knows their part.', list: [
    ['j1', 0, 'The Favor', 1, at('story'), () => `Finish the story's first chapter`],
    ['j2', 1, 'Further From Home', 3, at('story'), () => `Finish the story's third chapter`],
    ['j3', 2, 'The Smile', 4, at('story'), () => 'Finish the story'],
    ['j4', 0, 'On the Books', 1, at('kindsOf'), () => 'Finish a job from the Missions app'],
    ['j5', 1, 'A Reputation', 7, at('kindsOf'), (q) => `Finish ${q} different kinds of mission`],
    ['j6', 2, 'The Whole Board', KINDS, at('kindsOf'), (q) => `Finish every kind of mission: all ${q}`],
    ['j7', 2, 'Penthouse View', 4, at('towers'), (q) => `Rob the top floor of all ${q} towers`],
    ['j8', 1, 'Members Only', 1, at('clubs'), () => 'Get into a club: a room behind a counter somewhere'],
    ['j9', 1, 'Known For It', 2, at('tier'), () => 'Reach Expert in any title'],
    ['j10', 2, 'Best in the City', 3, at('tier'), () => 'Reach Master in any title'],
  ] },
  // (nobody tells you these: the page shows the hint, and the name only once it is yours)
  { k: 'odd', n: 'Off the Record', by: 'Ten things nobody told you about.', list: [
    ['x1', 0, 'Early Bird', 1, spot('peak'), () => 'Be on a mountain top as the sun comes up', 'A peak. First light.'],
    ['x2', 0, 'Lights Out', 1, spot('ruins'), () => 'Stand in the Old Mission Ruins at midnight', 'The ruins. The middle of the night.'],
    ['x3', 0, 'Country Comes to Town', 1, spot('horse'), () => 'Ride a horse down The Strip', 'The wrong ride for The Strip.'],
    ['x4', 1, 'Day Visitor', 1, spot('prison'), () => 'Set foot on Prison Island without a sentence', 'An island people leave. You went.'],
    ['x5', 0, 'Rained Off', 1, spot('rain'), () => 'Swim off a beach in the rain', 'You were getting wet anyway.'],
    ['x6', 0, 'Slow Lane', 1, spot('tractor'), () => 'Drive a tractor through Downtown', 'Farm traffic. Rush hour.'],
    ['x7', 1, 'Uninvited', 1, spot('compound'), () => 'Walk into the Syndicate Compound', 'A gate in the desert. They mean it.'],
    ['x8', 1, 'An Audience Below', 1, spot('king'), () => 'Meet the Rat King', 'Somebody rules down there.'],
    ['x9', 1, 'Chum', 1, ev('bitten'), () => 'Get bitten by a shark, and live', 'Something in the water. Come back and tell it.'],
    ['x10', 0, 'Grass Stains', 1, ev('grass'), () => 'Skate onto a lawn', 'Wheels on your feet. Not over there.'],
  ] },
];
export const FEATS = FEAT_SETS.flatMap((s) => s.list.map(([id, m, name, need, how, what, hint]) => ({ id, m, name, need, how, what, hint: hint || '', set: s.k })));
export const FEAT_BY_ID = Object.fromEntries(FEATS.map((f) => [f.id, f]));
// what the count of medals brings (how many, what): the board at home is a piece of furniture given once (server trophies.js),
// the finish and the trail are Master's looks with another way to them (rules-looks.js need { medals }), the plates go over
// the name (cosmetics.js PLATES - worn from the phone's Medals or a clothing store's style counter)
export const MILES = [
  { at: 10, k: 'board', what: 'a Medal board for your wall at home' },
  { at: 25, k: 'plate', id: 'regular', what: 'the "City Regular" plate' },
  { at: 50, k: 'finish', what: 'the Chrome finish' },
  { at: 75, k: 'trail', what: 'the Confetti trail' },
  { at: 100, k: 'plate', id: 'hundred', what: 'the gold "One Hundred" plate' },
];
export const FEAT_PLATES = [
  { id: 'regular', t: 'City Regular', gift: 'feats25', sym: ['...........', '.###...###.', '..###.###..', '...#####...', '....###....', '...#####...', '..##...##..', '..#..#..#..', '..##...##..', '...#####...', '...........'] },
  { id: 'hundred', t: 'One Hundred', gift: 'feats100', gold: 1, sym: ['.###...###.', '..###.###..', '...#####...', '....###....', '..#######..', '.##.....##.', '.#..###..#.', '.#..###..#.', '.##.....##.', '..#######..', '...........'] },
];
// the board (shared/homedecor.js `medals`): a row of hooks, one a set, two bits each - 0 empty, 1 bronze (three of its ten),
// 2 silver (seven), 3 gold (all ten)
export const boardOf = (q) => (q >= 10 ? 3 : q >= 7 ? 2 : q >= 3 ? 1 : 0);
export const boardBits = (counts) => FEAT_SETS.reduceRight((b, s) => b * 4 + boardOf(counts[s.k] || 0), 0);

for (const s of FEAT_SETS) if (s.list.length !== 10) throw new Error(`rules-feats: ${s.k}`);
if (new Set(FEATS.map((f) => f.id)).size !== FEATS.length || CHAPTERS.length !== 4) throw new Error('rules-feats: ids');
