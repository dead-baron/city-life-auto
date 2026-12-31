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
//   handCut      what the hired hands take of whatever is fenced (HANDS, below)
//   sharePx      "there" for a finale's crime: this near it (as CREW.share at a vault)
import { CRATE_PAY, HEIST, CREW } from './rules.js';
import { SHIFT, shiftBest } from './rules-shifts.js';

export const MISSION = {
  setupKeepH: 48, cooldownS: 2700, restS: HEIST.cooldownS, readyS: 75,
  inviteForS: 60, inviteS: 120, noticeS: 120,
  featureK: 1.5, featureOf: 3, playerMost: 20000, handCut: 0.4, sharePx: CREW.share,
};
// HIRED HANDS (plan section 3, "solo with NPC crew"; server/systems/hands.js): someone alone on a job that has `hands: 1`
// (Gold on Wheels; the bank, loud, which takes two) can take on a pair before it starts. Not the bank by keycard, which one
// person can do as it is (with them it came to $11,160 a time, past the plan's rail), nor the quiet way: two more to be seen. The approved plan's word: "who take about 40%".
//   n         they come as a pair; as: for the load, for what guards it and for how many it takes they count as this many
//             more of the crew. So the pay stands inside the plan's rail (three to five best honest shifts an hour) alone
//             with hands too: Gold on Wheels $16,000 less their cut is $9,600 against $9,200 alone
//   cut       of whatever is fenced - whatever becomes of them (nobody gains by getting them shot)
//   hp, arms, aimK   what they can take, what they carry, how steady they aim (an armored truck's guards 0.75, a mall's 1.5)
//   copStars  they fire on the police only from this many stars of yours up, and only at officers who are after you
//   grudgeS   someone who hurt you or them is fair game for this long; seePx, firePx, standPx, leashPx: how far they look,
//             shoot, stand off, and stray from you; everyS: between two shots
//   nearPx    how near they keep; ridePx, stepOffPx: they get in from this near, and out below this speed
//   fromPx    where they turn up from (out of sight); lostPx, stuckS: this far behind, or held up this long, they turn up again; wedgeS: wedged between things this long, they climb out
//   clearS    to clear a jammed drill; reach; haulPx: a vehicle with a bed this near is loaded; fetchPx: a loose case this
//             near is fetched; fencePx: a fence this near is carried to; leavePx: driven off from this far, a case is let drop
export const HANDS = {
  n: 2, as: 1, cut: MISSION.handCut, hp: 170, arms: ['smg', 'pistol'], aimK: 1.25, copStars: 2, grudgeS: 12, seePx: 430, firePx: 380, standPx: 210, leashPx: 520, everyS: [0.28, 0.75],
  nearPx: 52, ridePx: 700, stepOffPx: 60, fromPx: [420, 900], lostPx: 900, stuckS: 6, wedgeS: 2.5, clearS: 4, reach: 40, haulPx: 620, fetchPx: 420, fencePx: 420, leavePx: 260,
  names: ['Dez', 'Marla', 'Frankie', 'Oso', 'Nix', 'Teague', 'Lupe', 'Rook', 'Sully', 'Wren', 'Baz', 'Coyle'], looks: ['worker', 'casual'],
};
// TWO SWAT OFFICERS OF YOUR OWN (hands.js squad; the owner, 12-26 11:42: "SWAT trucks with NPC officers at high rank"): taken along at
// the armory by an officer of the SWAT truck's rank; as hired hands do, but the law's: they shoot at nobody who has not started
export const SQUAD_HANDS = { hp: 240, arms: ['rifle', 'smg'], names: ['Officer Vance', 'Officer Holt', 'Officer Iyer', 'Officer Brandt', 'Officer Osei', 'Officer Kade', 'Officer Ruiz', 'Officer Lund'], restS: 600 };
// THE LONG HAUL (plan item 5: "the richest loads must be driven the length of the world while everyone knows"; the approved
// "pays: 1.5x the finale it follows"; server/systems/longhaul.js): not a job of its own but a choice in the getaway of a
// job with `haul: 1` (Gold on Wheels; the bank, any way): the cases go to a fence near by as ever, or - once one of them is
// loaded in a crew member's vehicle - across the map to a buyer who pays more.
//   k        the buyer pays the fence's price this many times; waitK: and the wait before the crew's next job of that kind
//            is this many times as long, from the moment it is chosen - so an hour of it pays what an hour of the job did
//            (the plan's rail of three to five best shifts holds as it did)
//   way      how far by road, px; pace, slack, slackS: the time for it - `slack` times the way at `pace`, slackS at least
//   dropPx, slowPx, handS   handed over within dropPx of the buyer, slower than slowPx, for handS seconds - never while wanted
//   tellS    the crew is marked: officers on duty and licensed hunters hear the district they are in, this often
//   rivals   a rival crew's car comes for the load at these parts of the way, rivalN in it; posts: officers by the road at
//            these parts, who know the load within seePx and in sight - postStars stars, once a post
//   mostPlayers  nobody is asked to share it with more than were on the job; a thief who brings it in is paid the same
export const HAUL = {
  k: 1.5, waitK: 1.5, way: [12000, 60000], pace: 300, slack: 2.4, slackS: 420, dropPx: 260, slowPx: 70, handS: 4,
  tellS: 40, rivals: [0.28, 0.62], rivalN: 3, posts: [0.45, 0.8], postPx: 1700, seePx: 380, postStars: 3,
};
// the app's tiles, in order (client/missions.js shows the ones that hold something)
export const MISSION_TILES = [['heists', 'Heists'], ['bounties', 'Bounties'], ['runs', 'Runs'], ['rescue', 'Rescue'], ['expeditions', 'Expeditions'], ['circuits', 'Circuits'], ['story', 'Story'], ['people', 'Strangers']];

// THE JOBS. A job kind is data (and, on the server, a module that registers its finale's code under the same id):
//   id, tile, name, line (one line), players [min, max], crime (law.js CRIMES type: the record, or null), note (the
//   progress event a paid finale reports for everyone paid - careers.js note), first ($ once per player),
//   keepsake (a wardrobe piece only this job gives, the first time it is paid: its name in shared/lookcore.js, or null), setups [{ id, name, line, type, ... }] (0-2),
//   word ('tip' unless it says otherwise: "Take the call"), finale { name, line }, steps { state: one line (the app's card) }, hud { state: a few words (the HUD's card, beside
//   how far: missions.js hud) } and the job's own numbers. A kind may have APPROACHES
//   (approaches { id: { id, name, needs (one line), players, setups [ids], k, load, finale } }): the player picks one
//   before anything else (profile.ms.k[kind].ap) - its setups, players and load are the ones that count.
// GOLD ON WHEELS (plan item 1): the calendar's own IronVault truck, sent for one crew.
//   load       the truck's crates by crew size (cargo tiers: 4 a carbon-gold case, 3 an iron vault, 2 a steel barrel,
//              1 a wood box - CRATE_PAY) - what the crew is paid, split evenly among those still on the job each time
//              one is fenced. One player $9,200, two $16,000, three $19,200, four $19,500: the plan's $12,000-$20,000 a
//              crew holds for crews; one player alone is under it ON PURPOSE - at the plan's 45 minutes a finale,
//              $12,000 alone is six times a best honest shift an hour, and the plan's rail is three to five (hired
//              hands make a crew of two of one player and take handCut of it: $9,600 - HANDS). hourOf() below is that sum.
//   back       a third guard riding in the back, by crew size; escort: a squad car behind the truck (three or more)
//   windowS    the truck's run lasts at most this long: unopened by then, the gold is in the bank
//   getawayS   from the back open to the last case fenced: after it the job is closed with what was fenced
//   scout      the setup: within px of the bank the gold leaves from for s seconds, not wanted
const TOWER_SETUPS = (at) => [
  { id: `rota${at}`, name: 'The night rota', line: 'Stand by the tower while the guards change.', hud: 'Watch the tower\'s door', type: 'watch', px: 420, s: 45 },
  { id: `card${at}`, name: 'A keycard', line: 'Someone from the top floor is on the phone outside.', hud: 'The man on the phone', type: 'take', nearPx: 1100, reach: 46, behind: 1.5, pay: 900 }];
export const MISSION_KINDS = {
  gow: {
    id: 'gow', tile: 'heists', name: 'Gold on Wheels', line: 'Stop the gold before it reaches the bank.',
    players: [1, 4], crime: 'truckHeist', note: 'heist', first: 2000, keepsake: 'IronVault cap', hands: 1, haul: 1,
    load: [[4, 2], [4, 4], [4, 4, 3], [4, 4, 3, 1]], back: [0, 1, 1, 1], escort: [0, 0, 1, 1],
    windowS: 480, getawayS: 900,
    setups: [{ id: 'scout', name: 'Scout the pick-up', line: 'Watch the bank the gold leaves from.', hud: 'Watch the bank', type: 'watch', px: 320, s: 20 }],
    finale: { name: 'The truck', line: 'Stop it, open the back, fence the cases.' },
    steps: {
      ready: 'The truck leaves soon. Get to its route.',
      truck: 'Stop the truck: block it, ram it or shoot at it.',
      guards: 'Deal with the guards, then open the back doors.',
      getaway: 'Carry the cases to a fence.',
      haul: 'Drive the cases to the far buyer. Everyone knows.',
    },
    hud: { ready: 'Get to the truck\'s route', truck: 'Stop the gold truck', guards: 'The guards, then the doors', getaway: 'Carry the cases to a fence', haul: 'Far buyer - they all know' },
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
    players: [1, 4], crime: 'heist', note: 'heist', first: 2000, keepsake: "Safecracker's waistcoat",
    cash: HEIST.cash, windowS: 600, getawayS: 900, haul: 1,
    approaches: {
      loud: { id: 'loud', name: 'Loud', needs: 'A thermal drill, and a crew or hired hands. It rings at once.', players: [2, 4], setups: [], k: 1, hands: 1,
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
      { id: 'key', name: 'The guard\'s keycard', line: 'Knock a bank\'s guard down, or lift it from behind.', hud: 'A bank guard\'s keycard', type: 'take', nearPx: 900, reach: 40, behind: 1.9 },
      { id: 'times', name: 'The teller\'s timetable', line: 'Stand in a bank\'s lobby by day.', hud: 'Stand in the bank\'s lobby', type: 'watch', px: 420, s: 30 },
      { id: 'cams', name: 'Case the bank', line: 'Walk round it, mark any street camera, then find the alarm box.', hud: 'Walk round the bank', type: 'marks', px: 80 },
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
      haul: 'Drive the crates to the far buyer. Everyone knows.',
    },
    hud: { ready: 'Get to the bank', drill: 'Drill on the vault door', drilling: 'Hold out - mind the drill', card: 'Swipe the card at the vault', box: 'Cut the alarm at its box', qdrill: 'Drill on the vault door', silent: 'Stay out of sight', getaway: 'Carry the crates to a fence', haul: 'Far buyer - they all know' },
  },
  // THE CAGE (plan item 9, the casino heist: "the cage at the back of the grand casino"; server/systems/cage.js): a casino's
  // cash cage, two ways. The richest of them, so it asks a longer wait: cooldownS, its own (waitOf).
  //   approaches   clean (two setups, one to three of you, nobody the wiser) and loud (two to four, or one with hired hands).
  //            load: the cases of chips by crew size (cargo tiers), the richest first out: clean pays more than loud does
  //   bagS     the cage is bagged in this long in all, by whoever stands within `reach` px of it; helpK: each one more of them
  //            adds this much to the pace. A case is out at every even part of it
  //   guards   on the floor, by the casino's tier (1 old town, 2 resort, 3 grand), one more for a loud job; lookS: how long one
  //            stands looking at the cage; guardPx, look: how far one sees, and how far to either side (radians); susS: seen
  //            bagging for this long, or a weapon in hand, and it is a loud job from then on - they shout, and shoot shoutS seconds after
  //   missS    clean to the end: the alarm goes when the count is missed, this long after the last case
  //   nearPx   the guards come on once you are this near; windowS: to empty it; getawayS: to a fence, as the bank's
  //   setups   shift: s seconds on a casino's floor. jacket: a dealer on a break by the door (there once you are within
  //            nearPx) - paid `pay` for it, or knocked down (reach)
  cage: {
    id: 'cage', tile: 'heists', name: 'The Cage', line: 'A casino, its cash cage, and the floor between.', icon: 'money',
    players: [1, 4], crime: 'heist', note: 'heist', first: 3000, keepsake: "High roller's jacket", cooldownS: 5400,
    windowS: 720, getawayS: 900, haul: 1, bagS: 44, helpK: 0.6, reach: 54, guards: [2, 3, 4], lookS: 5, restS: [7, 13], guardPx: 250, look: 0.85, susS: 1.25, shoutS: 1.75, missS: 150, nearPx: 1500,
    approaches: {
      clean: { id: 'clean', name: 'Clean', needs: 'The shift change learned, and a dealer\'s jacket. No guns.', players: [1, 3], setups: ['shift', 'jacket'], k: 1.4,
        load: [[4, 3, 2, 2], [4, 4, 4, 2], [4, 4, 4, 4, 3]],
        finale: { name: 'The cage, clean', line: 'Bag it while nobody looks. Walk out.' } },
      loud: { id: 'loud', name: 'Loud', needs: 'Guns, and a crew or hired hands. It rings at once.', players: [2, 4], setups: [], k: 1, hands: 1,
        load: [[4, 2, 2], [4, 4, 3, 2, 2], [4, 4, 4, 3, 2, 2], [4, 4, 4, 4, 3, 3, 2]],
        finale: { name: 'The cage, loud', line: 'Hold the floor, empty the cage, get out.' } },
    },
    setups: [
      { id: 'shift', name: 'The shift change', line: 'Stand among the players on a casino\'s floor.', hud: 'Stand on the casino floor', type: 'watch', px: 900, s: 60 },
      { id: 'jacket', name: 'A dealer\'s jacket', line: 'A dealer on a break by the door: buy it, or take it.', hud: 'The dealer on a break', type: 'take', nearPx: 900, reach: 44, pay: 500 },
    ],
    finale: { name: 'The cage', line: 'Clean, or loud.' },
    steps: {
      ready: 'Get to the casino. It starts soon.',
      enter: 'Go in, and across the floor to the cage.',
      bag: 'Bag the cage. Stop while a guard is looking.',
      hold: 'Bag the cage and hold the floor.',
      getaway: 'Carry the cases to a fence.',
      haul: 'Drive the cases to the far buyer. Everyone knows.',
    },
    hud: { ready: 'Get to the casino', enter: 'Go in, to the cage', bag: 'Bag it - watch the guards', hold: 'Bag it, and hold the floor', getaway: 'Carry the cases to a fence', haul: 'Far buyer - they all know' },
  },
  // THE TOP FLOOR (plan item 10, the tower job: "a keycard, four floors, a prize everyone can see leave";
  // server/systems/tower.js, the floors: shared/towerrooms.js): four floors of guards, cameras, a code, breakers and beams, up
  // by the lift, the prize out of its case and down again. No fighting in there: a guard who has seen you comes after you,
  // and whoever he reaches is put out on the street. Each floor is the crew's own; the lift takes everybody on it.
  //   whole    what the prize fetches, by crew size: one thing, carried by one of you
  //   windowS  to bring it down; lockS: once the alarm rings, the doors shut in this long; quietS: never seen, the empty
  //            case is found this long after; getawayS: to a fence
  //   see, half  how far a guard (and a camera) sees, px, and how far to each side; near, far: the seconds in sight before he
  //            knows, close to and at the end of his sight; fade: how fast it wears off; walk, run: his pace, px a second
  //            (yours is HOME_IN.walk); lostS: out of his sight this long and he goes back to his round; grab: his reach; nook: this
  //            near where you came in you are in the doorway, unseen till the alarm rings: a place to watch from
  //   keysS    the screen that shows the four colors' order, lit this long after somebody asks it
  //   swipeS, noteS, liftS   the card at the lift, a note read, the case lifted; pullS: how long a breaker stays off
  //   FOUR TOWERS (12-30; the owner, 12-26: "a bank, a commercial empire, a syndicate, a tech mogul", "some of them available for newer
  //   players"), each an approach picked on the card: slots - which of a tower's levels it has (towerrooms.js: the last is the case's);
  //            label: the building; quietS: its own; guard: how its people dress (activities.js); cry: its owner tells every player where the prize is; call 'price': its owners do not call
  //            the police - a price goes on the head of whoever they saw (price, bounties.js); lock: what opens it - { t: a title, tier }
  //            or { any: this many of the other towers done }
  //   setups   rota: s seconds by the tower's door. card: someone from the top floor on the phone out front: the card off his
  //            belt from behind while he looks the other way (reach, behind: radians off his front) - or `pay` for a copy
  tower: {
    id: 'tower', tile: 'heists', name: 'The Top Floor', line: 'Four towers, and at the top of each a glass case.', icon: 'money', ask: 'Four towers, four owners. Pick one:', word2: 'tower',
    players: [1, 4], crime: 'heist', note: 'heist', first: 3000, keepsake: 'Night watch cap', cooldownS: 5400,
    whole: [13000, 24000, 34000, 44000], prize: 'The Meridian', back: 8000,
    approaches: {
      sterling: { id: 'sterling', name: 'Sterling', needs: 'Old money, sleepy guards. Three floors, no keycard.', players: [1, 3], setups: ['rota_st'], label: 'Sterling Tower', slots: [0, 1, 3], quietS: 150, guard: 'nightwatch',
        whole: [7000, 13000, 18000], prize: 'The Sterling Egg', back: 4000, finale: { name: 'The family floor', line: 'Up three floors, unseen. Down with the egg.' } },
      trust: { id: 'trust', name: 'Union Trust', needs: 'A bank. The night rota and a keycard, then four floors.', players: [1, 4], setups: ['rota', 'card'], label: 'Union Trust Tower', slots: [0, 1, 2, 3], quietS: 90, guard: 'nightwatch',
        whole: [13000, 24000, 34000, 44000], prize: 'The Meridian', back: 8000, finale: { name: 'The top floor', line: 'Up four floors, unseen. Down with the prize.' } },
      starfall: { id: 'starfall', name: 'Starfall', needs: 'The Syndicate\'s. No police: they put a price on your head.', players: [1, 4], setups: ['rota_sf', 'card_sf'], label: 'Starfall Tower', slots: [0, 1, 2, 3], quietS: 90, guard: 'heavy', call: 'price', price: 2500, lock: { t: 'thief', tier: 1 },
        whole: [15000, 27000, 38000, 49000], prize: 'The Black Book', back: 9000, finale: { name: 'The penthouse', line: 'Up four floors of them. Down with the book.' } },
      westport: { id: 'westport', name: 'Westport', needs: 'A tech mogul\'s. Once they know, he tells the whole city.', players: [1, 4], setups: ['rota_wp', 'card_wp'], label: 'Westport Center Tower', slots: [0, 1, 2, 3], quietS: 45, guard: 'guard', cry: 1, lock: { any: 1 },
        whole: [15000, 27000, 38000, 49000], prize: 'Prototype Nine', back: 9000, finale: { name: 'The workshop', line: 'Up four floors of puzzles. Down with the prototype.' } },
    },
    windowS: 720, lockS: 110, getawayS: 900, haul: 1, keysS: 9,
    see: 205, half: 0.62, near: 0.55, far: 1.5, fade: 0.45, walk: 64, run: 134, lostS: 4, grab: 21,
    swipeS: 2.4, noteS: 1.2, liftS: 5, pullS: 10, reach: 34, nook: 24,
    setups: [   // (each tower's own: the watch at one door is no use at another)
      ...TOWER_SETUPS(''), ...TOWER_SETUPS('_st'), ...TOWER_SETUPS('_sf'), ...TOWER_SETUPS('_wp'),
    ],
    finale: { name: 'The top floor', line: 'Up four floors, unseen. Down with the prize.' },
    steps: {
      ready: 'Get to the tower. It starts soon.',
      door: 'In by the side door.',
      up: 'Keep out of their sight, and get to the elevator.',
      prize: 'The case is in the middle. Mind the beams.',
      down: 'Back to the elevator with it.',
      getaway: 'Carry it to a fence. The city has heard.',
      haul: 'Drive it to the far buyer. Everyone knows.',
    },
    hud: { ready: 'Get to the tower', door: 'In by the side door', up: 'Unseen, to the elevator', prize: 'The case in the middle', down: 'Back to the elevator', getaway: 'Carry it to a fence', haul: 'Far buyer - they all know' },
  },
  // THE RUN (plan item 4: smuggling, "contraband from the coast to a buyer inland, by boat, truck or plane";
  // server/systems/smuggling.js): no setup - pick a way, take the tip, fetch the goods where they are waiting and bring
  // them to a buyer far off without being looked over on the way. The light one of the crime jobs: a run is worth what a
  // good quarter of an hour is, a clean and quick one more.
  //   crates, price  the goods in each vehicle, and what the buyer pays for one that arrives (the condition: a crate
  //            knocked off in a crash and left behind is not paid)
  //   players  each of a crew has a vehicle and a load of their own (more to look at than the police have eyes for);
  //            crewK: the whole take is this many times as much, by crew size
  //   cleanK   nobody ever saw what you carry: this much on top; fastK: there within the par: this much on top. par: the
  //            way's length at `pace` px a second and `parS` seconds
  //   dumpK    the black market takes the goods from anyone at this share of the buyer's price - what a thief gets for them
  //   dropPx, slowPx, handS  handed over within dropPx of the buyer, slower than slowPx, for handS seconds - never while wanted
  //   fetchS   to get to the goods; then the way at `slack` times its par (slackS at the least)
  //   warnAt, fadeS  being looked over goes from 0 to 1: a warning at warnAt; out of their eyes it is gone in fadeS seconds
  // WATER: the harbor's patrol boats (boats.js: they are out there already, and one more is kept ahead of a run): within
  //   seePx and in plain sight one has read your cargo in lookS seconds. Go round them.
  // ROAD: officers, in cars and at the two posts the police put on the way: within seePx and in sight they look twice
  //   only at someone going faster than fastPx - lookS seconds of it. Drive like you have nothing to hide.
  // AIR: the radar sees whatever is higher than radarPx (lookS seconds). Stay low - over the trees, round the towers.
  run: {
    id: 'run', tile: 'runs', name: 'The Run', line: 'Contraband, from the coast to a buyer.', icon: 'boat',
    players: [1, 3], crime: 'smuggling', note: 'smuggle', first: 1000, keepsake: "Smuggler's cloak",
    crewK: [1, 1.1, 1.2], cleanK: 0.25, fastK: 0.15, dumpK: 0.5,
    slowPx: 70, handS: 3, fetchS: 600, slack: 2.4, slackS: 300, warnAt: 0.35, fadeS: 6,
    approaches: {
      water: { id: 'water', name: 'By water', needs: 'A loaded speedboat. Stay clear of the patrol boats.', players: [1, 3], setups: [], veh: 'speedboat',
        crates: 2, price: 2400, way: [9000, 42000], pace: 420, parS: 30, seePx: 430, lookS: 2.5, dropPx: 280, aheadPx: [1300, 2300], ahead: 2,
        finale: { name: 'Along the coast', line: 'Fetch the boat, keep clear of the patrols, bring it in to the buyer.' } },
      road: { id: 'road', name: 'By road', needs: 'A loaded pickup. No speeding where an officer can see.', players: [1, 3], setups: [], veh: 'pickup',
        crates: 3, price: 1300, way: [9000, 40000], pace: 360, parS: 40, seePx: 400, lookS: 1.8, dropPx: 260, fastPx: 330, posts: [0.4, 0.75], postPx: 1700,
        finale: { name: 'Inland', line: 'Fetch the truck, drive easy past the law, bring it to the buyer.' } },
      air: { id: 'air', name: 'By air', needs: 'A loaded crop duster. Fly low, under the radar.', players: [1, 2], setups: [], veh: 'duster',
        crates: 1, price: 5600, way: [9000, 120000], pace: 640, parS: 60, radarPx: 256, lookS: 4, dropPx: 900,
        finale: { name: 'Under the radar', line: 'Fetch the plane, stay low, set it down at the buyer\'s strip.' } },
    },
    setups: [],
    finale: { name: 'The run', line: 'By water, by road or by air.' },
    steps: {
      ready: 'The goods are loaded soon. Get to them.',
      fetch: 'Get to the goods. They are loaded and waiting.',
      water: 'Bring the boat to the buyer. Stay clear of the patrol boats.',
      road: 'Drive to the buyer. No speeding where an officer can see.',
      air: 'Fly to the buyer\'s strip. Stay low, under the radar.',
      warnwater: 'A patrol boat is looking you over. Get away from it.',
      warnroad: 'An officer is looking at you. Slow down.',
      warnair: 'The radar has you. Get lower.',
      made: 'They know what you carry. Lose them, then find the buyer.',
      hand: 'Handing it over. Stay where you are.',
      again: 'A crate has come off. Pick it up, or leave it.',
    },
    hud: { ready: 'Get to the goods', fetch: 'Get to the goods', water: 'Buyer ahead - dodge patrols', road: 'To the buyer - drive easy', air: 'To the strip - stay low', warnwater: 'They are looking you over!', warnroad: 'Slow down - you are watched', warnair: 'Radar has you - get lower!', made: 'They know. Lose them first', hand: 'Handing over - stay there', again: 'A crate came off' },
  },
  // MAJOR INCIDENT (plan item 6: "the call every unit hears"; server/systems/incident.js): the first honest one, and the
  // Rescue tile's. A pile-up somewhere in the city or out on the land: an ambulance for each of the crew at the hospital
  // nearest them, then the scene - people lying hurt by the road. No setup, no crime, no fail but nobody saved.
  //   hurt     [walking wounded, badly hurt] by crew size. The first are treated where they lie (treatS seconds of
  //            [[action]] held by them); the others are treated, helped into an ambulance (three to one) and driven to any
  //            hospital
  //   pay      for each one saved, split among the crew; allK more on top when nobody was lost. With one of these every
  //            MISSION.cooldownS the best of it is one and a half times a best honest shift an hour (the plan's rail)
  //   reachS   to get there; lifeS a badly hurt one lasts untreated once the first of you is there; rideS more once
  //            treated; waitS the walking wounded wait
  //   sitePx   how far off it is; copPay, copPts, copS, copPx: an officer on duty this near the scene for this long kept
  //            the traffic away from it - paid as the armored truck's escort is
  incident: {
    id: 'incident', tile: 'rescue', name: 'Major Incident', line: 'A pile-up, and people hurt all along the road.', icon: 'medkit', word: 'call',
    players: [1, 4], crime: null, note: 'incident', first: 1000, keepsake: 'First responder jacket', setups: [],
    hurt: [[4, 2], [6, 4], [8, 5], [10, 6]], pay: { minor: 250, bad: 750 }, allK: 0.25,
    treatS: 3, treatPx: 60, reachS: 420, lifeS: 200, rideS: 260, waitS: 420, alongPx: 170, hospitalPx: 460,
    sitePx: [2600, 12000], copPay: 300, copPts: 2, copS: 45, copPx: 600,
    finale: { name: 'The scene', line: 'Treat them, the worst first, and get those to a hospital.' },
    steps: {
      ready: 'Every unit is wanted. Get to a hospital: an ambulance is waiting.',
      fetch: 'Take your ambulance to the pile-up.',
      scene: 'Hold the action button by each of them. The worst hurt first (the red rings).',
      load: 'Treated: bring an ambulance alongside.',
      hospital: 'Get them to a hospital. Any one will do.',
    },
    hud: { ready: 'Get to a hospital', fetch: 'Get to your ambulance', drive: 'Get to the pile-up', scene: 'Treat the red rings first', load: 'Bring the ambulance close', hospital: 'Get them to a hospital' },
  },
  // SECURE HAUL (plan item 7, the Driver's: "the honest mirror of the Long Haul, driving bullion"; server/systems/securehaul.js):
  // IronVault is short of a driver. Its truck from one bank to a second, where more is loaded, and on to a third - you at
  // the wheel, the rest of the crew along in it or behind it - with hijackers after it all the way. No setup, no crime.
  //   whole    the pay by crew size, split as ever; soundK: this much on top when the truck comes in with soundHp of its
  //            health or more. The best of it is about one and a half best honest shifts an hour each (the plan's rail)
  //   reachS   to get to the truck; loadS: standing at the second bank while it is loaded, within stopPx of its door and
  //            slower than slowPx; dropPx: the third bank; pace, slack, slackS: the time for each leg, as the long haul's
  //   raids    a hijackers' car comes at these parts of the two legs together, and one more at the loading; raidN in it, one
  //            more for a crew of three or four
  //   thiefS   somebody who is not of the crew at its wheel this long: its cut-out stops it and the doors open. That, or the
  //            truck wrecked by another player, spills `spill` (cargo tiers) for whoever is there; wrecked any other way the
  //            dye packs have gone off, and there is nothing in it for anybody
  //   copPay, copPts, copS, copPx   an officer on duty this near it for this long, when it comes in: as the armored truck's escort
  secure: {
    id: 'secure', tile: 'runs', name: 'Secure Haul', line: 'Bank gold, door to door. You drive.', icon: 'car', word: 'job',
    players: [1, 4], crime: null, note: 'secure', first: 1000, keepsake: "IronVault driver's vest", setups: [],
    whole: [2400, 4400, 6000, 7200], soundK: 0.25, soundHp: 0.7,
    reachS: 420, loadS: 14, stopPx: 300, slowPx: 30, dropPx: 300, pace: 300, slack: 2.6, slackS: 300,
    raids: [0.2, 0.75], raidN: 2, thiefS: 12, spill: [4, 2], copPay: 400, copPts: 2, copS: 45, copPx: 700,
    finale: { name: 'The haul', line: 'Two banks, one truck, and hijackers all the way.' },
    steps: {
      ready: 'The truck is loaded soon. Get to it.',
      fetch: 'Get to the IronVault truck and take the wheel.',
      first: 'Drive to the second bank. Keep moving: they want what is in the back.',
      load: 'Stay by the bank while the gold is loaded. Hold them off.',
      second: 'Now the last leg. Bring it in - in one piece pays more.',
    },
    hud: { ready: 'Get to the truck', fetch: 'Take the wheel of the truck', first: 'Second bank - keep moving', load: 'Stay put while it is loaded', second: 'Last bank - in one piece' },
  },
  // VIP TOUR (plan item 7, the Pilot's: "a three-leg VIP tour with one demanding client and a tip that grows with each smooth
  // leg"; server/systems/viptour.js): one pilot, the charter company's helicopter, one client, three stops, and a wish for
  // each leg - be quick, be smooth, over a landmark, up high.
  //   leg      each stop pays this; tips: and a wish met this much on top - the first, the second, the third met
  //   way      how far a leg is, px; waitS: the client waits this long to be picked up; destR: landed within it of the stop
  //   parS, pace    'quick': the leg inside parS seconds and its length at `pace`; sightPx: 'over it' is this near it;
  //            highPx, highS: this high for this long in all
  vip: {
    id: 'vip', tile: 'runs', name: 'VIP Tour', line: 'One client, three stops, no patience.', icon: 'air', word: 'booking',
    players: [1, 1], crime: null, note: 'vip', first: 1000, keepsake: "Barnstormer's helmet", setups: [],
    legs: 3, leg: 450, tips: [250, 500, 900], whole: [3000],
    way: [3500, 26000], waitS: 600, destR: 260, parS: 35, pace: 360, sightPx: 520, highPx: 640, highS: 12,
    finale: { name: 'The tour', line: 'Three stops, a wish for each, a bigger tip every time.' },
    steps: {
      ready: 'The helicopter is being readied. It starts soon.',
      fetch: 'Get to the charter helicopter.',
      pickup: 'Land by your client and let them climb in.',
      leg: 'Fly them to the next stop, the way they want it.',
    },
    hud: { ready: 'Your helicopter is coming', fetch: 'Get to the helicopter', pickup: 'Land by your client', leg: 'To the next stop' },
  },
  // THE TORN MAP (plan item 8, the Treasure Hunter's: "three linked map scraps to a guarded cache"; server/systems/tornmap.js):
  // a map in three pieces. The first says so many paces from a landmark's door; dug up there, the second, for another
  // landmark; and the third is where the cache lies - and somebody got there first. Alone or up to three of you.
  //   whole    the pay by crew size, split as ever: about one and a half best honest shifts an hour alone, less each in a crew
  //   legTiles how far from one landmark to the next, tiles; legS: the time for each piece
  //   guards   how many wait at the cache, by crew size; seePx: they see you from here; nearPx: they are there once you are this near
  tornmap: {
    id: 'tornmap', tile: 'expeditions', name: 'The Torn Map', line: 'Three pieces, one cache, and rivals on it.', icon: 'map', word: 'lead',
    players: [1, 3], crime: null, note: 'tornmap', first: 1000, keepsake: 'Expedition hat', setups: [],
    whole: [2900, 4800, 6300], legs: 3, legTiles: [140, 900], legS: 900, guards: [3, 4, 5], seePx: 300, nearPx: 1100,
    finale: { name: 'The cache', line: 'Two digs for the pieces, a third for what they hide.' },
    steps: {
      ready: 'You have the first piece. It starts soon.',
      first: 'The first piece: count the paces from the landmark, and dig.',
      second: 'The second piece: another landmark, and dig again.',
      third: 'The last piece. Somebody may have read it too.',
      guards: 'Rivals are at the cache. Deal with them first.',
      dig: 'They are gone. Dig it up.',
    },
    hud: { ready: 'You have the first piece', first: 'Count the paces, then dig', second: 'Count the paces, then dig', third: 'Count the paces, then dig', guards: 'Rivals at the cache!', dig: 'Dig up the cache' },
  },
  // ON THE TRAIL (plan item 8, the Hunter's: "a legendary animal tracked across two regions"; server/systems/legend.js): the
  // signs of one of the pure white animals (shared/fauna.js, each kind's legend), and at the end of them the animal.
  //   whole    the pay by crew size, split; cleanK: this much on top for a clean kill, or for its picture taken alive. With what
  //            its pelt sells for (items.js legend_*: $650 to $1,300, the skinner's) about one and a half best honest shifts an hour
  //   kinds    which of them; signs: so many, `gap` tiles apart (the least and the most); signS, huntS: the time for each, and
  //            for the animal; sightPx: a sign is seen from here (twice as far with your dog); readPx: and looked at from here
  //   fuzz     the way points this many tiles off, at the most; moveS: how often it is set again as the animal moves on
  //   nearPx   it is about once you are this near; photoPx: near enough for a picture
  legend: {
    id: 'legend', tile: 'expeditions', name: 'On the Trail', line: 'Something pure white, three signs ahead of you.', icon: 'eye', word: 'lead',
    players: [1, 3], crime: null, note: 'legend', first: 1000, keepsake: "Tracker's parka", setups: [],
    whole: [1800, 3300, 4500], cleanK: 0.25, kinds: ['deer', 'elk', 'moose', 'mtgoat', 'boar', 'blackbear', 'cougar', 'wolf'],
    signs: 3, gap: [80, 170], signS: 480, huntS: 900, sightPx: 300, readPx: 64, fuzz: 9, moveS: 15, nearPx: 1300, photoPx: 420,
    finale: { name: 'The animal', line: 'Three signs to find, then a rifle or a camera.' },
    steps: {
      ready: 'Somebody has seen it. It starts soon.',
      first: 'Search the ground for its first signs.',
      second: 'It moved on. Find where it went.',
      third: 'You are gaining on it. One more sign.',
      hunt: 'It is close. Go quietly: a rifle or a picture, the same pay.',
      skin: 'It is down. Skin it.',
    },
    hud: { ready: 'Somebody has seen it', first: 'Look for its tracks', second: 'It moved on - find a sign', third: 'Gaining - one more sign', hunt: 'Go quietly - it is close', skin: 'Skin it' },
  },
  // THE BLUE RIBBON (plan item 8, the Farmer's: "a prize harvest for the county fair"; server/systems/fair.js): a farm's field
  // cut for the judges, and the pick of it driven to the fair at a market across the country.
  //   whole    first prize by crew size, split; placeK: what first, second and third are of it. First alone is about one and a
  //            half best honest shifts an hour
  //   rows     how many are cut, by crew size (a combine each); fieldPx, rowPx: a field this near the farm, its rows no longer
  //   marks    out of a hundred: the crop in, how quickly it was cut (all of them at `par`, none at twice that), how it looks
  //            (knockPts off for every knock on the road); rivals: the marks of the other two, from the least to the most
  //   pace, turnS   par: the rows' length at `pace`, and a turn at the end of each pass; slack: how much longer than par until
  //            the judges leave; least: with this much of it in, it still counts
  //   reachS   to get to a combine; drive, slackS: the time for the road, as the long haul's; dropPx, slowPx: handed over
  //   at, way  where a fair may be (places on the map), and how far off, px
  fair: {
    id: 'fair', tile: 'expeditions', name: 'The Blue Ribbon', line: 'The county fair is today. Bring the best crop.', icon: 'sun', word: 'job',
    players: [1, 3], crime: null, note: 'fair', first: 1000, keepsake: 'Blue ribbon waistcoat', setups: [],
    whole: [2900, 4800, 6300], placeK: [1, 0.75, 0.55], rows: [10, 16, 20], fieldPx: 4200, rowPx: 2400,
    marks: { crop: 40, quick: 30, looks: 30 }, knockPts: 8, rivals: [[74, 88], [55, 70]], pace: 130, turnS: 14, slack: 2.4, least: 0.6,
    reachS: 480, drive: 330, slackS: 300, dropPx: 260, slowPx: 40, at: ['market', 'farmstand', 'fruitstand', 'grocery'], way: [6000, 60000],
    finale: { name: 'The judges', line: 'Cut the field, then drive it in without a bruise.' },
    steps: {
      ready: 'The farm is getting its combine out. It starts soon.',
      fetch: 'Get to the farm and climb into a combine.',
      reap: 'Cut the field: the header takes two rows at a time.',
      load: 'The pick of it is on the farm\'s pickup. Take the wheel.',
      show: 'Drive it to the fair. Every knock bruises it:',
    },
    hud: { ready: 'The combine is coming out', fetch: 'Climb into a combine', reap: 'Cut it, two rows at a time', load: 'Take the farm\'s pickup', show: 'To the fair, no bruises' },
  },
  // THE CIRCUIT (plan item 7, the Racer's: "a weekly circuit of standings and a final over race night"; server/systems/circuit.js):
  // three races through the streets in an evening, three rivals with names, one table.
  //   whole    the winner's prize by crew size, split; placeK: what first, second, third and last are of it. First alone is about
  //            one and a half best honest shifts an hour
  //   races, points   how many, and what first, second ... in each is worth; rivals: how many of them; skill: each one's pace
  //            (racers.js: 1 is a tenth under its car's top speed), in cars held to the crew's best (never
  //            under `slowest` px/s). Measured on the tests' map, empty streets: about 480, 430 and 370 px/s over a race
  //   runPx    a race's length by road; gridPx: its first street at least this long; cpEvery, cpPx: a checkpoint this often,
  //            passed within this much of it; startPx: on the line; waitS: the rest of the crew are waited for; countS
  //   reachS, gapS   to get to the first line, and to the next ones; pace, slack, slackS: how long until a race is over
  //   nearPx   the rivals line up once you are this near; farPx: another evening is offered this far from the last one
  //   lend     the car lent to whoever has none
  circuit: {
    id: 'circuit', tile: 'circuits', name: 'The Circuit', line: 'Three races, three rivals, one table.', icon: 'gas', word: 'job',
    players: [1, 3], crime: null, note: 'circuit', first: 1000, keepsake: 'Checkered flag jacket', setups: [],
    whole: [2900, 4800, 6300], placeK: [1, 0.7, 0.5, 0.35], races: 3, points: [10, 7, 5, 3, 2, 1], rivals: 3, skill: [0.82, 0.74, 0.66],
    models: ['sports', 'muscle', 'hothatch', 'convertible'], slowest: 520, lend: 'hothatch',
    runPx: [16000, 28000], gridPx: 620, cpEvery: 1200, cpPx: 190, startPx: 240, waitS: 45, countS: 5,
    reachS: 480, gapS: 300, pace: 260, slack: 2.2, slackS: 30, nearPx: 1300, farPx: 9000,
    finale: { name: 'The last race', line: 'Points for every race. The table decides.' },
    steps: {
      ready: 'The organizers are closing the streets. It starts soon.',
      grid: 'Drive onto the start line.',
      race: 'Through every checkpoint, to the finish.',
    },
    hud: { ready: 'Streets are being closed', grid: 'Drive onto the start line', race: 'To the next checkpoint' },
  },
  // THREE WATERS (plan item 7, the Angler's: "a weekly circuit of standings and a final over the derby"; server/systems/waters.js):
  // an angling match in three rounds, at a lake, on a river and by the sea, against three anglers with names; one table.
  //   whole    the winner's prize by crew size, split; placeK: what first, second, third and last are of it. First alone is about
  //            one and a half best honest shifts an hour, and the fish are the player's besides
  //   fishS    a round's clock, from when the first of the crew is within nearPx of the water, on foot; graceS: a fish on the
  //            line at the end of it may still come in; waterPx: landed this near the place, it counts
  //   rivals   what each of them scores in a round, from the least to the most (the derby's points: a player who lands four or
  //            five fish in a round has a best of about 55, measured over the game's own bite tables)
  //   points   what first, second ... in a round is worth
  //   reach    how far a water is looked for, tiles; apart: two of them are never nearer each other, px; reachS, gapS: to get
  //            to the first, and to the next ones; farPx: another day is offered this far from the last one
  waters: {
    id: 'waters', tile: 'circuits', name: 'Three Waters', line: 'A lake, a river and the sea. Best fish at each.', icon: 'fish', word: 'job',
    players: [1, 3], crime: null, note: 'waters', first: 1000, keepsake: "Angler's bucket hat", setups: [],
    whole: [2800, 4600, 6000], placeK: [1, 0.7, 0.5, 0.35], points: [10, 7, 5, 3], rivals: [[46, 74], [38, 64], [28, 54]],
    fishS: 180, graceS: 40, nearPx: 420, waterPx: 1100, reach: 260, apart: 1600, reachS: 600, gapS: 480, farPx: 9000,
    finale: { name: 'The last water', line: 'Only your best fish counts at each.' },
    steps: {
      ready: 'The others are getting their rods out. It starts soon.',
      travel: 'Get to the water. The clock starts when you are there.',
      fish: 'Land the best fish you can before the time is up.',
    },
    hud: { ready: 'The others are setting up', travel: 'Get to the water', fish: 'Land your best fish' },
  },
  // THE SIGNAL FIRES (the Explorer's: every title a mission of its own - the owner, 12-27; server/systems/beacons.js): old
  // fires out in the wild country, the map's own campfires, to be burning all at once.
  //   whole    what lighting them pays by crew size, split; dark: ...and this much more when the last is lit by night
  //   fires    how many, by crew size; legPx: how far the next one is from one of them, straight; reach: how far the first may
  //            be; roadPx, offPx: a road this near, straight, and the way to it on foot; apartPx: none nearer another; farPx: another line of them is offered this far from the last one
  //   a fire's burning: the time the whole round takes (ridePx, walkPx: px/s on the roads and off them; roadK: how much
  //            longer the roads are than the straight way; stopS at each) times `burn`, within `burnS`; rain: how much
  //            faster they burn down in it; lowS: said this long before one goes out
  //   allK     how many times that round until it is given up
  beacons: {
    id: 'beacons', tile: 'expeditions', name: 'The Signal Fires', line: 'Old fires in the wild. All of them burning at once.', icon: 'burn', word: 'job',
    players: [1, 3], crime: null, note: 'beacons', first: 1000, keepsake: "Firekeeper's coat", setups: [],
    whole: [2000, 3600, 5000], dark: 1.2, fires: [5, 6, 7], legPx: [3000, 16000], reach: 120000, roadPx: 5200, offPx: 3600, apartPx: 1500, farPx: 14000,
    ridePx: 300, walkPx: 150, roadK: 1.4, stopS: 12, burn: 1.5, burnS: [300, 1500], rain: 1.6, lowS: 60, allK: 3,
    finale: { name: 'The last fire', line: 'They only count while they burn.' },
    steps: {
      ready: 'Somebody is stacking dry wood by them. It starts soon.',
      light: 'Light the fires, in any order. Each burns down again.',
      last: 'One left to light - before the others go out.',
    },
    hud: { ready: 'Dry wood is going out', light: 'Light the signal fires', last: 'One fire left to light' },
  },
  // THE ALL-ROUNDER (the Contender's own; server/systems/allround.js): three games out of a hat, one go at each, against
  // three rivals with names, one table.
  //   whole, placeK, points   as Three Waters' ones; games: how many; skill: how likely each rival is to win a game
  //   kinds    the games in the hat, and what winning one is: the games' own word for it (careers.js note 'game')
  //   playS    a game's clock, from when the first of the crew is within nearPx of the place; reachS, gapS: to get to the
  //            first, and to the next ones; reach: how far a game is looked for, px; apart: none nearer another one
  allround: {
    id: 'allround', tile: 'circuits', name: 'The All-Rounder', line: 'Three games out of a hat. One go at each.', icon: 'medal', word: 'job',
    players: [1, 3], crime: null, note: 'allround', first: 1000, keepsake: 'Champion\'s headband', setups: [],
    whole: [2800, 4600, 6000], placeK: [1, 0.7, 0.5, 0.35], points: [10, 7, 5, 3], skill: [0.55, 0.45, 0.35], games: 3,
    kinds: { bowl: ['Bowling', 'bowl 130 or better, or beat the lane'], tennis: ['Tennis', 'win a game on the court'], hoops: ['Hoops', 'sink five in a row'], golf: ['Golf', 'play a hole in par or better'], pool: ['Pool', 'win a frame'] },
    playS: 420, nearPx: 700, reachS: 600, gapS: 540, reach: 42000, apart: 900, farPx: 9000,
    finale: { name: 'The last game', line: 'Points for every game. The table decides.' },
    steps: {
      ready: 'The names are going in the hat. It starts soon.',
      travel: 'Get to the game. The clock starts when you are there.',
      play: 'Play it once, to the end. The first result counts.',
    },
    hud: { ready: 'Names are in the hat', travel: 'Get to the game', play: 'Play it once, to the end' },
  },
  // ONE NIGHT ONLY (the Performer's own; server/systems/onenight.js): three stages in an evening, a set played through at
  // each, and what the papers make of it.
  //   whole    what a perfect evening pays by crew size, split; least: this much of it for any evening played through
  //   marks    a set's, out of a hundred: how close to the beat, and the crowd (all of them at `crowd` people); last: how many
  //            times the last stage counts; band: added for everyone else of the crew who played a set there too, up to a hundred
  //   setS     a stage's clock, from when the first of the crew is within nearPx of it; graceS: a set still going then may end
  //   at       where a stage may be (places on the map), and how far one is looked for, px; apart, reachS, gapS, farPx
  onenight: {
    id: 'onenight', tile: 'circuits', name: 'One Night Only', line: 'Three stages, one evening, your name on the bill.', icon: 'star', word: 'job',
    players: [1, 3], crime: null, note: 'onenight', first: 1000, keepsake: 'Headliner\'s top hat', setups: [],
    whole: [3000, 5000, 6600], least: 0.35, marks: { beat: 65, crowd: 35 }, crowd: 9, last: 2, band: 12,
    setS: 300, graceS: 75, nearPx: 520, reachS: 600, gapS: 480, at: ['station', 'club', 'market', 'cinema', 'marina', 'ride', 'coffee', 'clothing'], reach: 34000, apart: 2600, farPx: 9000,
    finale: { name: 'The headline', line: 'The last stage counts double.' },
    steps: {
      ready: 'The posters are going up. It starts soon.',
      travel: 'Get to the stage. The clock starts when you are there.',
      play: 'Play a set through: the closer to the beat, the bigger the crowd.',
    },
    hud: { ready: 'Posters are going up', travel: 'Get to the stage', play: 'Play a set through' },
  },
};
// which jobs feed which title (server/systems/titles.js pays the XP; a title's page in the Titles app lists its own; '#bounties':
// not a kind of this frame but a board of its own - the Bounties app)
export const TITLE_MISSIONS = { thief: ['gow', 'bank', 'cage', 'tower', 'run'], bounty: ['#bounties'], medic: ['incident'], driver: ['secure', 'run'], pilot: ['vip', 'run'], treasure: ['tornmap'], hunter: ['legend'], farmer: ['fair'], racer: ['circuit'], angler: ['waters'], explorer: ['beacons'], contender: ['allround'], performer: ['onenight'] };
// what stands in the trophy case for each kind of job, once you have its keepsake (server/systems/trophies.js; drawn by client/art2/
// props-home.js trophyCase). The place in the list is the bit it is sent as: a new one goes at the end
export const TROPHIES = [['gow', 'a gold bar'], ['bank', 'a vault door'], ['cage', 'casino chips'], ['tower', 'a glass tower'], ['run', 'a boat'], ['incident', 'a first aid case'], ['secure', 'a shield'],
  ['vip', 'a propeller'], ['tornmap', 'a treasure map'], ['legend', 'antlers'], ['fair', 'a blue ribbon'], ['circuit', 'a checkered flag'], ['waters', 'a silver fish'], ['story', 'a lighter'], ['story2', 'a street sign'], ['story3', 'a postcard'], ['beacons', 'a signal fire'], ['allround', 'a winner\'s cup'], ['onenight', 'a microphone']];
// a vehicle of its own for whoever has been paid for a job this many times (shared/vehicles2.js: never for sale; into your garage for
// good, `keep`, as a title's are): missions.js finish
export const JOB_VEHICLE_AT = 5;
export const JOB_VEHICLE = { gow: 'vaultvan', run: 'heron', circuit: 'dustdevil', tower: 'blackout' };
export const RUN = MISSION_KINDS.run;
export const TOWER = MISSION_KINDS.tower;
export const INCIDENT = MISSION_KINDS.incident;
export const SECURE = MISSION_KINDS.secure;
export const VIP = MISSION_KINDS.vip;
export const TORNMAP = MISSION_KINDS.tornmap;
export const LEGEND = MISSION_KINDS.legend;
export const FAIR = MISSION_KINDS.fair;
export const CIRCUIT = MISSION_KINDS.circuit;
export const WATERS3 = MISSION_KINDS.waters;
export const BEACONS = MISSION_KINDS.beacons;
export const ALLROUND = MISSION_KINDS.allround;
export const ONENIGHT = MISSION_KINDS.onenight;
export const incidentPay = (n) => { const [a, b] = INCIDENT.hurt[Math.max(1, Math.min(INCIDENT.players[1], n)) - 1]; return a * INCIDENT.pay.minor + b * INCIDENT.pay.bad; };
// what the buyer pays a crew of n for all of it (no bonus): each has a vehicle and its load
export const runPay = (ap, n) => { const A = RUN.approaches[ap], k = Math.max(1, Math.min(A.players[1], n)); return Math.round(A.crates * A.price * k * RUN.crewK[k - 1]); };
export const GOW = MISSION_KINDS.gow;
export const BANK = MISSION_KINDS.bank;
export const CAGE = MISSION_KINDS.cage;

// an approach of a kind that has them (the bank's 'loud' | 'inside' | 'quiet'), or null
export const approachOf = (kind, ap) => (kind.approaches && ap && Object.hasOwn(kind.approaches, ap) ? kind.approaches[ap] : null);
// the setups a player on this approach does (a kind with no approaches: its own)
export const setupsOf = (kind, ap) => { const A = approachOf(kind, ap); return A ? kind.setups.filter((s) => A.setups.includes(s.id)) : kind.approaches ? [] : kind.setups; };
// the crates a crew of n finds (by the approach, where the kind has them: the n-th row, the last for a bigger crew)
export const loadOf = (kind, n, ap) => { const L = (approachOf(kind, ap) || kind).load; return L[Math.max(1, Math.min(L.length, n)) - 1]; };
// what a job's load is worth to a crew of n (the take before any bonus): its crates, and the drawers' cash where it has any
// (the Run's goods have the buyer's price, not the fence's: runPay; an incident is paid by who was saved: incidentPay)
export const takeOf = (kind, n, ap) => { if (kind === INCIDENT) return incidentPay(n); if (kind.whole) { const W = (approachOf(kind, ap) || kind).whole; return W[Math.max(1, Math.min(W.length, n)) - 1]; } if (kind.crewK) return runPay(ap || Object.keys(kind.approaches)[0], n); let s = kind.cash || 0; for (const t of loadOf(kind, n, ap)) s += CRATE_PAY[t]; return s; };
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
// (a kind may ask a longer wait of its own: the casino's cage)
export const waitOf = (kind) => kind.cooldownS || MISSION.cooldownS;
export const hourOf = (kind, n, ap) => Math.round((takeOf(kind, n, ap) / n) * 3600 / waitOf(kind));
