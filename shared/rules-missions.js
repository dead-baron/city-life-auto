// Missions (docs/HEISTS-AND-MISSIONS-PLAN.md, approved by the owner 12-28 12:37; server/systems/missions.js is the
// frame, each job a module of its own - goldonwheels.js the first). Every player-facing number of the frame and of its
// jobs lives here: the server reads it, and so do the Guide (shared/guide.js) and the tests. Not page start code and
// in neither the world's nor the art's hash (tools/hashfiles.mjs): a change here is no world update.
//
// THE FRAME (MISSION):
//   setupKeepH   a setup done is kept this many hours, through a failed finale too - only a paid one spends it
//   cooldownS    one finale of a kind per player: from the moment it starts (the truck sent), paid or failed - a
//                failed one costs the attempt and the wait, never the setups. Called off before it starts: nothing
//   restS        the place a finale started at rests this long for everyone, as a bank's vault does (HEIST.cooldownS)
//   readyS       from "take the tip" to the finale starting by itself: the time to invite; the starter may go sooner
//   inviteForS   an invitation stands this long; inviteS: "Invite everyone" at most this often per player; noticeS: a
//                player hears a stranger's invitation at most this often (quick play's own numbers and reasons)
//   featureK     the featured job of the week pays this many times - once a day per player (the day's first paid
//                finale of it); featureOf: week n features the n-th of the jobs counted round, over at least this many
//                weeks - so with one job built it is featured one week in three, not every week
//   playerMost   no finale pays one player more than this (the first-time bonus aside)
//   handCut      a hired NPC hand's cut of the take (plan, Phase B: NOT BUILT - the number waits here for it)
//   sharePx      "there" for a finale's crime: this near it (as CREW.share at a vault)
import { CRATE_PAY, HEIST, CREW } from './rules.js';
import { SHIFT, shiftBest } from './rules-shifts.js';

export const MISSION = {
  setupKeepH: 48, cooldownS: 2700, restS: HEIST.cooldownS, readyS: 75,
  inviteForS: 60, inviteS: 120, noticeS: 120,
  featureK: 1.5, featureOf: 3, playerMost: 20000, handCut: 0.4, sharePx: CREW.share,
};
// the app's tiles, in order (client/missions.js shows the ones that hold something)
export const MISSION_TILES = [['heists', 'Heists'], ['bounties', 'Bounties'], ['runs', 'Runs'], ['rescue', 'Rescue'], ['circuits', 'Circuits'], ['story', 'Story']];

// THE JOBS. A job kind is data (and, on the server, a module that registers its finale's code under the same id):
//   id, tile, name, line (one line), players [min, max], crime (law.js CRIMES type: the record, or null), note (the
//   progress event a paid finale reports for everyone paid - careers.js note), first ($ once per player),
//   keepsake (a wardrobe piece's name, or null: none yet), setups [{ id, name, line, type, ... }] (0-2),
//   finale { name, line }, steps { state: one line } and the job's own numbers.
// GOLD ON WHEELS (plan item 1): the calendar's own IronVault truck, sent for one crew.
//   load       the truck's crates by crew size (cargo tiers: 4 a carbon-gold case, 3 an iron vault, 2 a steel barrel,
//              1 a wood box - CRATE_PAY) - what the crew is paid, split evenly among those still on the job each time
//              one is fenced. One player $9,200, two $16,000, three $19,200, four $19,500: the plan's $12,000-$20,000 a
//              crew holds for crews; one player alone is under it ON PURPOSE - at the plan's 45 minutes a finale,
//              $12,000 alone is six times a best honest shift an hour, and the plan's rail is three to five (hired
//              hands, who will take handCut of a solo take, are Phase B). gowHour() below is that sum.
//   back       a third guard riding in the back, by crew size; escort: a squad car behind the truck (three or more)
//   windowS    the truck's run lasts at most this long: unopened by then, the gold is in the bank
//   getawayS   from the back open to the last case fenced: after it the job is closed with what was fenced
//   scout      the setup: within px of the bank the gold leaves from for s seconds, not wanted
export const MISSION_KINDS = {
  gow: {
    id: 'gow', tile: 'heists', name: 'Gold on Wheels', line: 'Stop the gold before it reaches the bank.',
    players: [1, 4], crime: 'truckHeist', note: 'heist', first: 2000, keepsake: null,
    load: [[4, 2], [4, 4], [4, 4, 3], [4, 4, 3, 1]], back: [0, 1, 1, 1], escort: [0, 0, 1, 1],
    windowS: 480, getawayS: 900,
    setups: [{ id: 'scout', name: 'Scout the pick-up', line: 'Watch the bank the gold leaves from.', type: 'watch', px: 320, s: 20 }],
    finale: { name: 'The truck', line: 'Stop it, open the back, fence the cases.' },
    steps: {
      ready: 'The truck leaves soon. Get to its route.',
      truck: 'Stop the truck: block it, ram it or shoot at it.',
      guards: 'Deal with the guards, then open the back doors.',
      getaway: 'Carry the cases to a fence.',
    },
  },
};
export const GOW = MISSION_KINDS.gow;

// what a job's load is worth to a crew of n (the take before any bonus)
export const takeOf = (kind, n) => { const l = kind.load[Math.max(1, Math.min(kind.load.length, n)) - 1]; let s = 0; for (const t of l) s += CRATE_PAY[t]; return s; };
// the pay range a crew: [one player's, the biggest crew's]
export const payRange = (kind) => [takeOf(kind, kind.players[0]), takeOf(kind, kind.players[1])];
// the week (turning Monday 00:00 UTC; 1970-01-01 was a Thursday) and the job it features, or null
export const weekOf = (ms) => Math.floor((ms / 86400e3 + 3) / 7);
export function featuredKind(ms, ids = Object.keys(MISSION_KINDS)) {
  if (!ids.length) return null;
  const i = weekOf(ms) % Math.max(ids.length, MISSION.featureOf);
  return i < ids.length ? ids[i] : null;
}
// THE RAILS (plan section 8), from the data: the best an honest shift pays an hour, and what one member of a crew of
// n can earn an hour from a job at one finale a cooldown (no bonus)
export const bestShiftHour = () => Math.round(shiftBest('bar') * 3600 / SHIFT.everyS);
export const hourOf = (kind, n) => Math.round((takeOf(kind, n) / n) * 3600 / MISSION.cooldownS);
