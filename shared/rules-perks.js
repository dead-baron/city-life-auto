// Perks: a title's choices (docs/ENDGAME-PLAN-2026-12-26.md part 1, "Trees, not lists: at ranks 5, 10 and 15 a discipline
// offers a choice of two perks that change how it plays, not how hard you hit"; the owner, 12-27 01:00: "some really good
// calls on the progression systems and rewards"). At Skilled and Expert a title asks you to pick one of two; a
// Master has all six (12-31: server/systems/perks.js). Free; changed as often as once a day (PERK_SWAP_H). None of them touches a fight between players or a match in Quick Play - the
// Gladiator has none - and none can be bought.
// PERK: every number, in one place, his to tune. PERKS: the pairs, by title: [id, name, what it does - said in one line,
// from the numbers]. Kept on the profile (profile.titles.pk = { <title>: [id | 0, id | 0, id | 0] }); asked for with
// server/systems/perks.js has(p, id), where each one's own system does what it says.
import { FISHING, WORK_TRUCK_RETURN, FUGITIVE, HOT_FENCE_CUT, FARM, PICK_MAX } from './rules.js';

export const PERK_SWAP_H = 24;
export const PERK = {
  cooler: 50, thrift: 0.5, knots: 0.5, patience: 0.22,
  knife: 0.5, waste: 1, steps: 0.75, tracks: { everyS: 100, farPx: 6000, nearPx: 700 }, books: 0.15,
  shortcuts: 1.25, manners: 1.5, next: 0.5, depot: 2,
  field: 1.6, tailwind: 1.25, booms: 1.35, calls: 0.5, crew: 0.5,
  hands: 0.5, talk: 0.4, board: 0.5, lights: 1.25, name: 2,
  basket: 5, thumb: 1.25, lines: 0.6, chain: 2, stall: 0.2, coop: 2,
  spade: 0.5, near: 4, paper: 2, local: 400, deep: 0.25, assay: 0.2,
  show: 150, trade: 0.25, purse: 0.25,
  fingers: 1.5, shoes: 0.65, wire: 5, lock: 0.5, friend: 0.1, cold: 0.5,
  ear: 0.5, hold: 2, word: 0.2, wind: 0.7, retainer: 7500, thanks: 2,
  eyes: 2, camp: 2, rate: 0.5, press: 0.25, postcard: { pay: 25, day: 20 },
  regular: 0.25, prize: 0.25, allday: 1.5, gallery: { px: 280, n: 5 },
  draw: 1.35, patter: 1.25, loyal: 2, tough: 2, encore: 0.9,
};
// (what counts as fruit and vegetables: picked, or grown at home - a prize one too)
const GROWN = ['tomato', 'carrot', 'lettuce', 'pumpkin', 'corn', 'strawberry', 'sunflower'];
export const PRODUCE = new Set(['apple', 'orange', 'grapes', 'wildBerries', ...GROWN, ...GROWN.map((k) => `prize_${k}`)]);
const P = PERK, pct = (k) => `${Math.round(k * 100)}%`, usd = (n) => `$${n.toLocaleString('en-US')}`;
export const PERKS = {
  angler: [
    [['cooler', 'Bigger cooler', `Your cooler holds ${P.cooler} fish, not ${FISHING.creel}.`], ['thrift', 'Thrifty baiter', 'Half the time, the bait is still on the hook.']],
    [['water', 'Reads the water', 'With a rod out, you see what is biting here.'], ['knots', 'Strong knots', 'A fish too heavy for your rod snaps the line half as often.']],
    [['counter', 'Known at every counter', 'Bait shops and charter desks pay the full market price.'], ['patience', 'Patience', 'What bites tends to be bigger.']],
  ],
  hunter: [
    [['knife', 'Quick knife', 'Field dressing takes half as long.'], ['waste', 'Nothing wasted', 'One more cut of meat from every animal.']],
    [['steps', 'Soft steps', `Animals see and hear you at ${pct(P.steps)} of the distance.`], ['tracks', 'Reads tracks', 'In the wild, now and then: which way the nearest big animal went.']],
    [['hide', 'Careful hand', 'A poor hide comes off as a fair one.'], ['books', "On the lodge's books", `Lodges and trappers pay ${pct(P.books)} more for hides.`]],
  ],
  driver: [
    [['shortcuts', 'Knows the shortcuts', `${pct(P.shortcuts - 1)} more time on fares, mail rounds and hauls.`], ['manners', 'Good company', 'Tips are half as big again.']],
    [['next', 'First in line', 'The next fare or tow comes in half the time.'], ['depot', "The depot's favorite", `Bringing the company's vehicle back pays ${usd(WORK_TRUCK_RETURN * P.depot)}, not ${usd(WORK_TRUCK_RETURN)}.`]],
    [['valet', 'Keys to the lot', 'Your own cars are brought to you free, and towed home free.'], ['card', 'Clean license', 'Insurance claims cost half.']],
  ],
  pilot: [
    [['field', 'Short field', 'Charter passengers accept a landing half as far off again.'], ['tailwind', 'Tailwind', `${pct(P.tailwind - 1)} more time before a flight counts as slow.`]],
    [['booms', 'Wide booms', "A crop duster's spray reaches a third wider."], ['calls', 'Word gets round', 'The next charter booking comes in half the time.']],
    [['chute', 'Always packed', 'You never need to buy a parachute again.'], ['crew', 'Ground crew', 'Rebuilding your own aircraft costs half.']],
  ],
  medic: [
    [['hands', 'Steady hands', 'Bringing someone round takes half as long.'], ['talk', 'Talks them through it', `With bare hands, they come round at ${pct(P.talk)} health.`]],
    [['board', 'Next on the board', 'The next emergency call comes in half the time.'], ['lights', 'Blue lights', `${pct(P.lights - 1)} more time before a call counts as slow.`]],
    [['staff', 'Looked after', 'No hospital or ambulance ever charges you.'], ['name', 'Good name', 'Double the Samaritan points for every call.']],
  ],
  farmer: [
    [['basket', 'Bigger basket', `Up to ${P.basket} from a tree or a vine, not ${PICK_MAX}.`], ['thumb', 'Green thumb', 'What you plant at home grows a quarter faster.']],
    [['lines', 'Straight lines', `A field row counts once ${pct(P.lines)} of it is driven, not ${pct(FARM.cover)}.`], ['chain', 'Sharp chain', 'A can of saw fuel lasts twice as long.']],
    [['stall', 'Market day', `Fruit and vegetables sell for ${pct(P.stall)} more.`], ['coop', "The co-op's favorite", 'The bonus for a finished field or a full wood order is doubled.']],
  ],
  treasure: [
    [['spade', 'Good back', 'Digging takes half as long.'], ['near', 'Near enough', `A hole up to ${P.near} paces off still finds the chest.`]],
    [['paper', 'Nose for paper', 'Map scraps turn up twice as often.'], ['local', 'Local maps', `A scrap's place is never more than ${P.local} paces from where you read it.`]],
    [['deep', 'One shovel deeper', 'One chest in four is a better one than it would have been.'], ['assay', 'Knows what it is worth', `Chests you dig up are worth ${pct(P.assay)} more.`]],
  ],
  racer: [
    [['pit', 'Pit crew', 'Your own car is fixed when it crosses a finish line.'], ['show', 'Appearance money', `${usd(P.show)} for every street race run to the line, win or lose.`]],
    [['trade', 'Trade price', `Paint, repairs and car washes cost ${pct(P.trade)} less.`], ['purse', 'Bigger purses', `Street race prizes pay you ${pct(P.purse)} more.`]],
    [['rockets', 'Crowd favorite', 'Fireworks go up from the line when you win.'], ['spares', 'Spares in the van', 'Your own car, wrecked in a street race, comes back to your garage free.']],
  ],
  thief: [
    [['fingers', 'Light fingers', 'A picked pocket holds half as much again.'], ['shoes', 'Soft shoes', 'In a house at night, your steps make a third less noise.']],
    [['wire', 'Cut the wire', `A store's silent alarm trips ${P.wire} seconds later.`], ['lock', 'Quick pick', 'A house lock takes half as long.']],
    [['friend', 'An old friend', `Fences keep ${pct(HOT_FENCE_CUT - P.friend)} of hot money, not ${pct(HOT_FENCE_CUT)}.`], ['cold', 'Cold trail', 'Hot money can be banked half as far from the robbery.']],
  ],
  bounty: [
    [['ear', 'Good sources', "The ring round a fugitive's last known place is half as wide."], ['hold', 'Hold it there', `Hands stay up ${FUGITIVE.upS * P.hold} seconds, not ${FUGITIVE.upS}.`]],
    [['word', 'They have heard of you', 'Fugitives give up sooner.'], ['wind', 'Long wind', 'Fugitives are out of breath sooner.']],
    [['retainer', 'On retainer', `Fugitives pay in full up to ${usd(P.retainer)} a day, not ${usd(FUGITIVE.dayMost)}.`], ['thanks', 'Alive and grateful', 'Double the Samaritan points for one brought in alive.']],
  ],
  explorer: [
    [['eyes', 'Sharp eyes', 'You find a landmark from twice as far off.'], ['camp', 'Good camp', 'Sitting by a fire heals you twice as fast.']],
    [['margin', 'Notes in the margin', 'In a new part of town, you hear of the nearest place you have not found.'], ['rate', "Traveler's rate", 'Taxi rides cost you half.']],
    [['press', 'Regular contributor', `Assignment photos pay ${pct(P.press)} more.`], ['postcard', 'Postcards', `${usd(P.postcard.pay)} for your first visit of the day to a landmark, up to ${P.postcard.day} a day.`]],
  ],
  contender: [
    [['house', 'House rules', 'Lanes and greens are free for you.'], ['sport', 'Good sport', 'A game you lose earns as much XP as one you win.']],
    [['regular', 'Regular at the arcade', `${pct(P.regular)} more tickets.`], ['prize', 'Prize money', `Prizes on the court, the green and the pitch pay ${pct(P.prize)} more.`]],
    [['allday', 'All day long', 'Half as much XP again from games in a day before it stops.'], ['gallery', 'A gallery', 'People nearby stop and clap when you win.']],
  ],
  performer: [
    [['draw', 'Draws a crowd', 'A third more people stop for you.'], ['patter', 'Good patter', `Tips are ${pct(P.patter - 1)} bigger.`]],
    [['loyal', 'They stay', 'A crowd takes twice as long to walk off.'], ['tough', 'Road-worn', 'Your boombox and radio take twice the knocks.']],
    [['hat', 'Eyes on the hat', 'Nobody can swipe your tips.'], ['encore', 'Encore', `A set ${pct(P.encore)} on the beat or better doubles what it put in the hat.`]],
  ],
};
export const PERK_BY_ID = Object.fromEntries(Object.entries(PERKS).flatMap(([k, L]) => L.flatMap((pair, i) => pair.map(([id, n, what]) => [id, { id, k, st: i + 1, n, what }]))));
