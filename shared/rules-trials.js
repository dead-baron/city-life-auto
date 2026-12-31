// A title's road: its four trials (the owner, 12-27: "keep building out the titles and have more cool rewards ...
// custom weapons and gear and vehicles and tools and equipment and house upgrades and questlines" - "it should be a
// grind but not a punishing grind it should be fun and rewarding and interesting" - "give you permanent stuff").
// The ranks are the long climb (rules-titles.js); a trial is a feat on the way, one for each tier: something to set
// out to do, counted from the same things the title is fed by (careers.js note), and paid at once -
//   the first (open from your first XP): the trade's KIT - its tools, in your bag - and a piece of XP;
//   the three after (each opens when the one before is done - 12-27 11:43: they were tied to the tiers, four
//   checkpoints on a long climb; now a short series): XP, and a SPONSOR - from then on every XP the
//   title earns also pays its retainer into your bank (TRIAL_PAY dollars an XP: more with each trial done).
// One at a time, in order; nothing counts toward a trial that is not open yet. server/systems/titles.js keeps them
// (profile.titles.tr); the phone's Titles shows the one you are on. All numbers the owner's to tune.
import { SHIFT_TITLE, TITLES } from './rules-titles.js';

export const TRIAL_XP = [60, 150, 300, 500];
export const TRIAL_PAY = [0, 0, 2, 4, 6];   // (dollars an XP with n trials done: the sponsor comes with the second)
// ...and a title whose sponsor pays another rate. The Gladiator's is half: quick play's dollars have a day's ceiling that
// is about half of what honest work pays (rules-quickplay.js QUICK.day), and a sponsor at the full rate would have paid
// more than that ceiling again on top of it.
const TRIAL_PAY_OF = { arena: [0, 0, 1, 2, 3] };
export const trialPay = (k, n) => (TRIAL_PAY_OF[k] || TRIAL_PAY)[n] || 0;
// the kit of the first trial: [item, how many] (shared/items.js ITEMS - tools and supplies, yours like anything bought)
export const TRIAL_KIT = {
  angler: [['gameRod', 1], ['glowlure', 10]], hunter: [['camoCloak', 1], ['coverScent', 5]], driver: [['coffee', 6], ['energy', 6]], pilot: [['parachute', 3], ['flare', 6]],
  medic: [['revivekit', 1], ['medkit', 3]], farmer: [['chainsaw', 1], ['sawfuel', 5]], treasure: [['shovel', 1], ['goldPan', 1], ['mapScrap', 2]], racer: [['energy', 8], ['medkit', 2]],
  thief: [['drill', 1], ['headlamp', 1], ['glowstick', 6]], bounty: [['revivekit', 1], ['flare', 6], ['bandage', 6]],
  explorer: [['headlamp', 1], ['campkit', 2], ['flare', 4]], contender: [['energy', 6], ['bandage', 4]], performer: [['guitar', 1], ['dancemat', 1], ['coffee', 4]],
};
// (the Guide is open before the pages that make these three: leisure.js, music.js; test/titlesthree.test.js holds the names to theirs)
export const KIT_NAME = { campkit: 'Campfire Kit', guitar: 'Acoustic Guitar', dancemat: 'Cardboard Mat' };

// A trial: name, what (the line for the player, from its own numbers), ev (the events that can count), ok(d) (which of
// them do), need, and how they count - by 'n' (each one; the default), 'sum' (the dollars of each: d.n) or 'kinds'
// (how many different d[of]).
const n = (x) => x.toLocaleString('en-US');
const shiftsOf = (k) => (d) => SHIFT_TITLE[d.job] === k;
const work = (k, a, b, c, d, names) => [
  { name: names[0], need: a, ev: ['shift'], ok: shiftsOf(k), what: (t) => `Finish ${t.need} paid shifts` },
  { name: names[1], need: b, ev: ['shift'], ok: shiftsOf(k), by: 'kinds', of: 'job', what: (t) => `Finish a shift in ${t.need} different lines of this work` },
  { name: names[2], need: c, ev: ['shift'], ok: shiftsOf(k), by: 'sum', what: (t) => `Earn $${n(t.need)} in shift pay` },
  { name: names[3], need: d, ev: ['shift'], ok: shiftsOf(k), what: (t) => `Finish ${t.need} more shifts` },
];
export const TRIALS = {
  angler: [
    { name: 'First haul', need: 10, ev: ['fish'], what: (t) => `Land ${t.need} fish` },
    { name: 'Heavyweights', need: 5, lb: 10, ev: ['fish'], ok: (d) => d.lb >= 10, what: (t) => `Land ${t.need} fish of ${t.lb} lb or more` },
    { name: 'A season on the boats', need: 5, ev: ['shift'], ok: shiftsOf('angler'), what: (t) => `Finish ${t.need} shifts on the fishing boats or the deep-sea charters` },
    { name: 'The big one', need: 1, lb: 60, ev: ['fish'], ok: (d) => d.lb >= 60, what: (t) => `Land a fish of ${t.lb} lb or more` },
  ],
  hunter: [
    { name: 'Meat for the table', need: 8, ev: ['hunt'], what: (t) => `Field-dress ${t.need} animals you hunted` },
    { name: 'Clean kills', need: 5, ev: ['hunt'], ok: (d) => d.grade >= 3, what: (t) => `Take ${t.need} animals cleanly - a perfect hide` },
    { name: 'The whole country', need: 6, ev: ['hunt'], by: 'kinds', of: 'kind', what: (t) => `Take ${t.need} different kinds of animal` },
    { name: 'The legend', need: 1, ev: ['hunt'], ok: (d) => !!d.legend, what: () => 'Take a legendary animal' },
  ],
  driver: work('driver', 5, 3, 15000, 40, ['Learning the streets', 'Any wheel', 'A living on the road', 'The long haul']),
  pilot: work('pilot', 3, 2, 20000, 25, ['First hours', 'Both kinds of sky', 'A living in the air', 'A thousand landings']),
  medic: work('medic', 3, 3, 15000, 30, ['First calls', 'Every uniform', 'A living saving lives', 'The ones who come']),
  farmer: work('farmer', 3, 3, 10000, 30, ['First harvest', 'Field, farm and forest', 'A living off the land', 'Seasons']),
  treasure: [
    { name: 'X marks the spot', need: 2, ev: ['treasure'], what: (t) => `Dig up ${t.need} buried chests` },
    { name: 'Steel', need: 2, ev: ['treasure'], ok: (d) => d.tier >= 2, what: (t) => `Dig up ${t.need} chests of steel or better` },
    { name: 'Iron', need: 2, ev: ['treasure'], ok: (d) => d.tier >= 3, what: (t) => `Dig up ${t.need} chests of iron or better` },
    { name: 'Carbon and gold', need: 1, ev: ['treasure'], ok: (d) => d.tier >= 4, what: () => 'Dig up a carbon-gold chest' },
  ],
  racer: [
    { name: 'On the grid', need: 5, ev: ['race', 'raceWin'], what: (t) => `Run ${t.need} street races to the line` },
    { name: 'First across', need: 3, ev: ['raceWin'], what: (t) => `Win ${t.need} street races` },
    { name: 'Ball control', need: 5, ev: ['soccer', 'soccerWin'], what: (t) => `Play out ${t.need} car soccer matches` },
    { name: 'The one to beat', need: 15, ev: ['raceWin'], what: (t) => `Win ${t.need} more street races` },
  ],
  thief: [
    { name: 'Light fingers', need: 3, ev: ['rob'], what: (t) => `Rob ${t.need} stores` },
    { name: 'Nobody got hurt', need: 5, ev: ['rob'], ok: (d) => !d.hurt, what: (t) => `Rob ${t.need} stores with nobody hurt` },
    { name: 'A good fence', need: 20000, ev: ['fence'], by: 'sum', what: (t) => `Fence $${n(t.need)} of stolen goods and hot money` },
    { name: 'The big score', need: 3, ev: ['heist'], what: (t) => `Pull off ${t.need} heists` },
  ],
  bounty: [
    { name: 'First collar', need: 1, ev: ['bounty'], what: () => 'Bring in a bounty alive' },
    { name: 'Dead or alive - alive', need: 5, ev: ['bounty'], what: (t) => `Bring in ${t.need} more, alive` },
    { name: 'The long list', need: 12, ev: ['bounty'], what: (t) => `Bring in ${t.need} more` },
    { name: 'Nowhere to run', need: 25, ev: ['bounty'], what: (t) => `Bring in ${t.need} more` },
  ],
  // (12-28: the Arena title - a quick play match played to its end and counted by the season ladder's gate, qprank.js
  // award; d.fin: you were in it long enough to have finished it - rules-arena.js countS; d.fam: its badge family;
  // d.top: the most kills of anyone in it. No kit: nothing this title gives is of use in a fight.)
  arena: [
    { name: 'Into the arena', need: 5, ev: ['match'], ok: (d) => !!d.fin, what: (t) => `Finish ${t.need} Quick Play matches, any mode` },
    { name: 'First blood', need: 3, ev: ['match'], ok: (d) => !!d.fin && !!d.won, what: (t) => `Win ${t.need} matches, any mode` },
    { name: 'All-rounder', need: 3, ev: ['match'], ok: (d) => !!d.fin && !!d.won, by: 'kinds', of: 'fam', what: (t) => `Win in ${t.need} different kinds of match - Gunfighter, Survivor, Duelist, Ace, Tanker` },
    { name: 'Top of the board', need: 5, ev: ['match'], ok: (d) => !!d.fin && !!d.won && !!d.top, what: (t) => `Win ${t.need} matches with the most kills of anyone in them` },
  ],
  explorer: [
    { name: 'Out of the front door', need: 5, ev: ['found'], ok: (d) => d.k === 'mark', what: (t) => `Find ${t.need} landmarks you have not been to` },
    { name: 'Wish you were here', need: 3, ev: ['photo'], what: (t) => `Take ${t.need} assignment photos` },
    { name: 'No two streets alike', need: 12, ev: ['found'], ok: (d) => d.k === 'dist', what: (t) => `Set foot in ${t.need} new districts` },
    { name: 'The edge of the map', need: 40, ev: ['found'], ok: (d) => d.k === 'mark', what: (t) => `Find ${t.need} more landmarks` },
  ],
  contender: [
    { name: 'Showing up', need: 5, ev: ['game'], what: (t) => `Play ${t.need} games to the end, any kind` },
    { name: 'A bit of everything', need: 5, ev: ['game'], ok: (d) => !!d.won, by: 'kinds', of: 'k', what: (t) => `Win at ${t.need} different games` },
    { name: 'Good at this', need: 20, ev: ['game'], ok: (d) => !!d.won, what: (t) => `Win ${t.need} games` },
    { name: 'The one to beat', need: 8, ev: ['game'], ok: (d) => !!d.won, by: 'kinds', of: 'k', what: (t) => `Win at ${t.need} different games, all over again` },
  ],
  performer: [
    { name: 'Open mic', need: 3, ev: ['gig'], what: (t) => `Play ${t.need} sets through` },
    { name: 'On the beat', need: 3, ev: ['gig'], ok: (d) => d.acc >= 0.85, what: (t) => `Play ${t.need} sets with 85% on the beat or better` },
    { name: 'Passing the hat', need: 500, ev: ['gig'], by: 'sum', what: (t) => `Make $${n(t.need)} in tips` },
    { name: 'Headliner', need: 5, ev: ['gig'], ok: (d) => d.acc >= 0.85 && d.crowd >= 8, what: (t) => `Play ${t.need} sets with 85% on the beat and eight people watching` },
  ],
};
export const TRIAL_COUNT = 4;

// The day's job and the week's job of a title (the owner, 12-27 11:43: "daily jobs, missions, quests, etc. for each title
// that is unique and helps them level up faster if they complete the daily or weekly quests"): the title's own work,
// counted from the same reports, a small feat a day and a larger one a week, paid in XP that speeds the climb and a
// little money. Every title has one of each at once; the day turns and the week turns with the city's goals (goals.js
// dayKey / weekKey). Not done is not lost: nothing is taken, there is no streak to break.
export const TITLE_DAILY = { xp: 80, cash: 500 }, TITLE_WEEKLY = { xp: 400, cash: 3000 };
const some = (n, one, many) => (n > 1 ? many.replace('#', n) : one);
const shiftJob = (k) => ({ ev: ['shift'], ok: shiftsOf(k), day: 1, week: 5, what: (n) => some(n, 'Finish a paid shift', 'Finish # paid shifts') });
export const TITLE_JOBS = {
  angler: { ev: ['fish'], day: 5, week: 30, what: (n) => `Land ${n} fish` },
  hunter: { ev: ['hunt'], day: 3, week: 15, what: (n) => `Field-dress ${n} animals you hunted` },
  driver: shiftJob('driver'), pilot: shiftJob('pilot'), medic: shiftJob('medic'), farmer: shiftJob('farmer'),
  treasure: { ev: ['treasure'], day: 1, week: 4, what: (n) => some(n, 'Dig up a buried chest', 'Dig up # buried chests') },
  racer: { ev: ['race', 'raceWin', 'soccer', 'soccerWin'], day: 2, week: 10, what: (n) => `Finish ${n} street races or car soccer matches` },
  thief: { ev: ['rob', 'heist', 'fence', 'burgle'], day: 1, week: 5, what: (n) => some(n, 'Pull a job: a store, a house, a heist or a sale to a fence', 'Pull # jobs: stores, houses, heists or sales to a fence') },
  bounty: { ev: ['bounty'], day: 1, week: 4, what: (n) => some(n, 'Bring in a bounty alive', 'Bring in # bounties alive') },
  // (the Arena title: the day's fills queues - any mode, win or lose; the week's is its own feat - weekOk: which of the
  // day's matches count toward it, weekOf: counted by how many different d[weekOf], weekWhat: its line)
  arena: { ev: ['match'], ok: (d) => !!d.fin, day: 2, week: 2, what: (n) => `Finish ${n} Quick Play matches, any mode`, weekOk: (d) => !!d.won, weekOf: 'mode', weekWhat: (n) => `Win in ${n} different modes` },
  // (a landmark counts once a day, new to you or not: feats.js 'place')
  explorer: { ev: ['place'], day: 3, week: 15, what: (n) => `Stand at ${n} different landmarks` },
  contender: { ev: ['game'], ok: (d) => !!d.won, day: 2, week: 5, what: (n) => `Win ${n} games, any kind`, weekOf: 'k', weekWhat: (n) => `Win at ${n} different games` },
  performer: { ev: ['gig'], day: 2, week: 10, what: (n) => `Play ${n} sets through` },
};
export const jobCounts = (k, ev, d) => { const j = TITLE_JOBS[k]; return !!j && j.ev.includes(ev) && (!j.ok || j.ok(d || {})); };
export const trialOf = (k, i) => (TRIALS[k] && TRIALS[k][i]) || null;
export const trialWhat = (k, i) => { const t = trialOf(k, i); return t ? t.what(t) : ''; };
// how far event `ev` with data `d` moves trial t whose count stands at `S` ({ n, set }): the new count (S is changed)
export function trialStep(t, S, ev, d) {
  if (!t.ev.includes(ev) || (t.ok && !t.ok(d || {}))) return S.n || 0;
  if (t.by === 'sum') S.n = (S.n || 0) + Math.max(0, Math.round((d && d.n) || 0));
  else if (t.by === 'kinds') { const v = String((d && d[t.of]) ?? ''); S.set = S.set || []; if (v && !S.set.includes(v)) S.set.push(v); S.n = S.set.length; }
  else S.n = (S.n || 0) + 1;
  return S.n;
}
// (every title has its four)
for (const k of Object.keys(TITLES)) if (!TRIALS[k] || TRIALS[k].length !== TRIAL_COUNT || !TITLE_JOBS[k]) throw new Error(`rules-trials: ${k}`);
