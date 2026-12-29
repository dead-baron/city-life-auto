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
//   finale { name, line }, steps { state: one line } and the job's own numbers. A kind may have APPROACHES
//   (approaches { id: { id, name, needs (one line), players, setups [ids], k, load, finale } }): the player picks one
//   before anything else (profile.ms.k[kind].ap) - its setups, players and load are the ones that count.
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
  // THE BANK, THREE WAYS (plan item 3; the owner, 12-26: "bank robberies done several ways"; server/systems/bankjob.js):
  // ONE job with three APPROACHES - picked in the app before anything else, changed any time you are not on a run. An
  // approach has its own players, setups (ids of `setups` below), finale and load; the vault, its crates, the drawers'
  // cash, the standoff, the fence and the getaway are today's own (heist.js, cargo.js, extract.js, standoff.js).
  //   load     the vault's crates for a run, by approach and crew size (cargo tiers, as GOW.load) - with `cash` (the
  //            drawers: HEIST.cash, hot money split among the crew there, as today) the take. Per member, at one
  //            finale a cooldown: LOUD about 3.0 best honest shifts an hour, INSIDE about 4.1 (1.3 times loud for the
  //            same crew), QUIET about 4.9 (1.6 times) - bankHour() below is that sum. The plan's "loud as today" does
  //            NOT hold for two players: today's vault in an ordinary district (HEIST.load.mid + the drawers: $17,400)
  //            is 4.3 shifts an hour each for two, and 1.6 times that is 6.8 - past the plan's own rail of five. So
  //            the load is by crew size, as Gold on Wheels' is, and loud is the base the other two are multiples of.
  //            A run's load is its own: a vault opened outside a run holds its district's (HEIST.load), as today.
  //   windowS  from the finale starting to the vault door being worked (the drill set, the card swiped): after it the
  //            job has failed. getawayS: from the vault open to the last crate fenced, as GOW.getawayS
  //   LOUD     today's drill job (HEIST: the drill, its jams, the alarm at once), two to four players
  //   INSIDE   two setups, then the door opens to the keycard with no drill and stands open openS seconds (not
  //            HEIST.openS): what is still lying untouched on the vault's floor then is locked back in. The alarm rings
  //            as the door opens. One to three players
  //   QUIET    at night only (the tip, and the cut): one setup; the alarm cut at a box on the bank's front wall (stay
  //            at it cutS seconds), then the drill runs silent for drillS seconds with no jams - no alarm, no stars,
  //            while nobody sees a crew member in the act: a street camera of the bank's block (blockPx of the vault)
  //            that was not marked, a passer-by near and looking that way (witness.js: who can tell; law.js: how far), an officer. Seen: it
  //            is LOUD from then on - the alarm, the stars, the standoff, and loud's load if the vault is not open yet.
  //            tipOffP: the chance the police get a "suspicious activity" line when the alarm is cut; catchPay / catchPts:
  //            what an officer is paid on top of the arrest for cuffing a member of a quiet crew while the job is on
  //   setups   key: off a bank guard (posted in the lobby while someone on this setup is within nearPx) - knocked down
  //            (reach px of them), or lifted from behind while they look away (more than `behind` radians off their
  //            facing). times: `s` seconds in a bank's lobby by day, as a customer (not wanted). cams: every street
  //            camera of the bank's block passed within `px` (where there is none: each side of the building looked at, on
  //            foot), then the alarm box found - that bank is the one cased
  bank: {
    id: 'bank', tile: 'heists', name: 'The Bank, Three Ways', line: 'The same vault, your style.',
    players: [1, 4], crime: 'heist', note: 'heist', first: 2000, keepsake: null,
    cash: HEIST.cash, windowS: 600, getawayS: 900,
    approaches: {
      loud: { id: 'loud', name: 'Loud', needs: 'A thermal drill and a crew. The alarm rings at once.', players: [2, 4], setups: [], k: 1,
        load: [[3], [4, 2, 1], [4, 3, 3, 2], [4, 4, 3, 2, 2]],
        finale: { name: 'The vault, loud', line: 'Set the drill, hold them off, fence the crates.' } },
      inside: { id: 'inside', name: 'Inside job', needs: 'A guard\'s keycard and the tellers\' timetable. No drill.', players: [1, 3], setups: ['key', 'times'], k: 1.3, openS: 90,
        load: [[3, 2, 1, 1], [4, 3, 2, 2], [4, 4, 3, 2, 2]],
        finale: { name: 'The vault, by keycard', line: 'Swipe the card, empty the vault before the door shuts.' } },
      quiet: { id: 'quiet', name: 'Quiet', needs: 'At night, with a thermal drill. The bank cased; nobody sees you.', players: [1, 2], setups: ['cams'], k: 1.6, night: true,
        drillS: 120, cutS: 6, blockPx: 700, tipOffP: 0.35, catchPay: 600, catchPts: 4,
        load: [[3, 3, 1, 1], [4, 4, 1, 1]],
        finale: { name: 'The vault, unseen', line: 'Cut the alarm, drill in silence, slip away.' } },
    },
    setups: [
      { id: 'key', name: 'The guard\'s keycard', line: 'Knock a bank\'s guard down, or lift it from behind.', type: 'take', nearPx: 900, reach: 40, behind: 1.9 },
      { id: 'times', name: 'The teller\'s timetable', line: 'Stand in a bank\'s lobby by day.', type: 'watch', px: 420, s: 30 },
      { id: 'cams', name: 'Case the bank', line: 'Walk round it, mark any street camera, then find the alarm box.', type: 'marks', px: 80 },
    ],
    finale: { name: 'The vault', line: 'Loud, by keycard, or unseen.' },
    steps: {
      ready: 'Get to the bank. It starts soon.',
      drill: 'Set the thermal drill on the vault door, behind the counter.',
      drilling: 'The drill is working. Hold them off, and clear it if it jams.',
      card: 'Swipe the keycard at the vault door, behind the counter.',
      box: 'Cut the alarm at the box on the bank\'s front wall. Let nobody see you.',
      qdrill: 'The alarm is cut. Set the thermal drill on the vault door.',
      silent: 'The drill is working, quietly. Stay out of sight.',
      getaway: 'Carry the crates to a fence.',
    },
  },
};
export const GOW = MISSION_KINDS.gow;
export const BANK = MISSION_KINDS.bank;

// an approach of a kind that has them (the bank's 'loud' | 'inside' | 'quiet'), or null
export const approachOf = (kind, ap) => (kind.approaches && ap && Object.hasOwn(kind.approaches, ap) ? kind.approaches[ap] : null);
// the setups a player on this approach does (a kind with no approaches: its own)
export const setupsOf = (kind, ap) => { const A = approachOf(kind, ap); return A ? kind.setups.filter((s) => A.setups.includes(s.id)) : kind.approaches ? [] : kind.setups; };
// the crates a crew of n finds (by the approach, where the kind has them: the n-th row, the last for a bigger crew)
export const loadOf = (kind, n, ap) => { const L = (approachOf(kind, ap) || kind).load; return L[Math.max(1, Math.min(L.length, n)) - 1]; };
// what a job's load is worth to a crew of n (the take before any bonus): its crates, and the drawers' cash where it has any
export const takeOf = (kind, n, ap) => { let s = kind.cash || 0; for (const t of loadOf(kind, n, ap)) s += CRATE_PAY[t]; return s; };
// the players a job takes: [fewest, most] - an approach's own, or (none named) the kind's
export const playersOf = (kind, ap) => (approachOf(kind, ap) || kind).players;
// the pay range a crew: [the smallest crew's, the biggest crew's] - of one approach, or (none named) across them all
export function payRange(kind, ap) {
  if (kind.approaches && !approachOf(kind, ap)) { let lo = Infinity, hi = 0; for (const a of Object.keys(kind.approaches)) { const [l, h] = payRange(kind, a); lo = Math.min(lo, l); hi = Math.max(hi, h); } return [lo, hi]; }
  const pl = playersOf(kind, ap);
  return [takeOf(kind, pl[0], ap), takeOf(kind, pl[1], ap)];
}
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
export const hourOf = (kind, n, ap) => Math.round((takeOf(kind, n, ap) / n) * 3600 / MISSION.cooldownS);
