// Gameplay rules shared by the authoritative server and the client (the phone's Guide, HUD hints).
// Change a number here and both the game and the Guide's text (shared/guide.js) follow automatically.
// Nothing here may change what the art draws: the art hash leaves this file out (tools/stamp-version.mjs ART_SKIP), so
// tweaking a rule doesn't throw away the chunks every browser has baked.

// Police force
export const ENFORCER_MIN_SAMARITAN = 25;     // Samaritan points needed for a badge (plus a record cleared: POLICE_RECORD)
export const HUNTER_MIN_SAMARITAN = 10;       // bounty hunter license
export const MISCONDUCT_GRACE = 3;            // forgiven offences while on duty
export const MISCONDUCT_RESET_MS = 10 * 60 * 1000; // each offence is forgotten after this long (one more than the grace ends the shift: POLICE_RECORD)
export const MISCONDUCT_WEIGHT = { murder: 2, copMurder: 3, vehKill: 2 };
export const SERVICE_AMMO = 75;               // service pistol rounds issued / restocked at the armory
export const SERVICE_MAG = 15;
export const CALL_COOLDOWN_S = 15;            // wait before dispatch replaces a lost cruiser
export const SUBDUE_S = 6;                    // a floored suspect stays down this long for the cuffs
// Careers (docs/PROGRESSION.md, owner-approved 11-07; server/systems/careers.js): Crime, Police and Business, 8 ranks each.
// Rank comes from career XP, from what the game already hands out - crime: criminal EXP (profile.criminalExp; fencing adds
// fencePer of it per $ fenced); police: service points (profile.policePts: arrests, bounties brought in alive, patrol calls -
// dispatchXp - and Samaritan points earned on duty, samPer each); business: clean money earned (cleanPer XP per $, from the
// honest sources: careers.js CLEAN) and property bought (propPer XP per $ paid). xp: the rank's threshold. The old police
// ranks (Officer 0 .. Chief of Police 800) are the first ranks here at the same points (careers.js LEGACY_POLICE): nobody
// drops. Each rank's unlocks: { k, v?, name, soon? } - k the key the game asks (careers.js hasUnlock / unlockValue: the
// highest v at or under your rank), soon: listed as coming in the app, not built yet. contact: who calls at a rank-up
// (early: below lateFrom; late from it). The tension: a crime on duty costs dutyLoss x its heat of police XP (off duty
// none: the owner, 12-27); what stands between a crime and the badge is the record and the waits - POLICE_RECORD.
export const CAREERS = {
  crime: { name: 'Crime', icon: 'rob', contact: ['Rosa Vance', '"Deacon" Marsh'], lateFrom: 4, fencePer: 0.01, ranks: [
    { name: 'Corner Kid', xp: 0 },
    { name: 'Hustler', xp: 50, unlock: [{ k: 'fenceCut', v: 0.03, name: 'Better fence prices: a 3-point smaller cut' }] },
    { name: 'Booster', xp: 150, unlock: [{ k: 'armor', v: 1, name: 'Black-market armor: a light vest' }] },
    { name: 'Enforcer', xp: 400, unlock: [{ k: 'fenceCut', v: 0.06, name: 'Better fence prices: a 6-point smaller cut' }] },
    { name: 'Lieutenant', xp: 800, unlock: [{ k: 'crew', name: 'A crew of your own: a name and tag, a crew bank' }, { k: 'armor', v: 2, name: 'Black-market armor: a plated vest' }] },
    { name: 'Captain', xp: 1500, unlock: [{ k: 'fenceCut', v: 0.1, name: 'Better fence prices: a 10-point smaller cut' }, { k: 'heists', name: 'Heist contracts' }] },
    { name: 'Underboss', xp: 2500, unlock: [{ k: 'hideout', name: 'A hideout: a stash, and somewhere to lie low' }, { k: 'armor', v: 3, name: 'Black-market armor: a heavy plate carrier' }] },
    { name: 'Kingpin', xp: 4000, unlock: [{ k: 'kingpin', name: 'The Kingpin title over your name' }] },
  ] },
  police: { name: 'Police', icon: 'siren', contact: ['Sgt. Dana Okafor', 'Captain Luis Reyes'], lateFrom: 4, samPer: 1, dispatchXp: 8, dutyLoss: 0.5, ranks: [
    { name: 'Recruit', xp: 0, unlock: [{ k: 'pool', name: 'Cruisers, motorcycles and patrol boats' }] },
    { name: 'Officer', xp: 40, unlock: [{ k: 'dispatch', name: 'Dispatch priority: reports stay on your map longer' }] },
    { name: 'Corporal', xp: 120, unlock: [{ k: 'k9', name: 'A K9 partner: a police dog in your cruiser' }] },
    { name: 'Sergeant', xp: 260, unlock: [{ k: 'swat', name: 'The SWAT truck' }] },
    { name: 'Detective', xp: 480, unlock: [{ k: 'tracking', name: 'Detective tracking tools' }] },
    { name: 'Lieutenant', xp: 800, unlock: [{ k: 'patrolPay', v: 0.25, name: 'Patrol calls pay 25% more' }] },
    { name: 'Captain', xp: 1300, unlock: [{ k: 'heli', name: 'The police helicopter' }] },
    { name: 'Chief', xp: 2000, unlock: [{ k: 'office', name: 'A station office' }, { k: 'chief', name: 'The Chief title over your name' }] },
  ] },
  business: { name: 'Business', icon: 'money', contact: ['Mae Holloway', 'Victor Lin'], lateFrom: 4, cleanPer: 0.02, propPer: 0.004, ranks: [
    { name: 'Vendor', xp: 0 },
    { name: 'Shopkeeper', xp: 60, unlock: [{ k: 'deposit', v: 0.18, name: 'Bigger loans: an 18% mortgage deposit' }] },
    { name: 'Owner', xp: 200, unlock: [{ k: 'commercial', v: 2, name: 'Commercial property: up to 2 shop units for rent' }] },
    { name: 'Proprietor', xp: 500, unlock: [{ k: 'loans', v: 1, name: 'Bigger loans: one more mortgage at once' }] },
    { name: 'Landlord', xp: 1000, unlock: [{ k: 'second', name: 'A second and third business' }, { k: 'commercial', v: 4, name: 'Commercial property: up to 4 units' }] },
    { name: 'Investor', xp: 1800, unlock: [{ k: 'deposit', v: 0.12, name: 'Bigger loans: a 12% mortgage deposit' }] },
    { name: 'Mogul', xp: 3000, unlock: [{ k: 'staff', name: 'Staff to run a shop while you\'re away' }] },
    { name: 'Tycoon', xp: 5000, unlock: [{ k: 'loans', v: 2, name: 'Bigger loans: two more mortgages at once' }, { k: 'penthouse', name: 'A penthouse, for less' }, { k: 'tycoon', name: 'The Tycoon title over your name' }] },
  ] },
};
export const CAREER_KEYS = ['crime', 'police', 'business'];
// Police and crime, back and forth (the owner, 12-27 12:03: players "flex how they want to play" and keep "the ranks and
// progression and benefits" of every path - but "shouldnt be able to jump back and forth between cops and criminal
// instantly ... so they cant be part of a criminal heist but then switch over to police with the intel"; his word for
// the five rules, 14:25: "The police changed make sense let's go for it."). server/systems/careers.js, the police record.
// The numbers are Claude's first ones: his to tune.
//   the record    every crime the law pins on you adds to it by its heat: a point for every heatPer of heat (a stolen
//                 car a little over 1, a murder nearly 6, a bank heist 20 and up - `light` points are three stars'
//                 heat, where the old rule locked duty); killing another player killPts more, seen or not;
//                 never more than `most`. The points say how heavy it is, not what it costs.
//   light / heavy under `light` points with no felony on file it fades by itself, fadePerMin a minute; a heavy one
//                 stays until it is cleared at a police station's desk (or paid at a courthouse)
//   clearing it   costs what paying off the felonies always did (the owner, 12-27 17:22: "the same amount as just paying
//                 off the felony ... I want more to encourage people to be police"): FELONY_FINE a felony on file,
//                 FELONY_FINE_MOST of them at the most, and one felony's fine for a record with none. Paid, it is
//                 filed payMin minutes later - or a bribe at the station, `bribe` times the price, cleared on the
//                 spot. Each clearing in the last repeatDays days makes the next `repeat` dearer, up to repeatMost
//                 times the price. (An ad instead, when the game has them: economy.js AD HOOK.)
//   the waits     money skips neither: crimeMin minutes after your last crime before the badge; offMin minutes after
//                 the badge comes off before a heist (setting a drill, clearing one, a contract, a cut of the drawers)
//   your own crew for crewMin minutes after a heist an officer gets nothing for arresting anyone who was on it with them
// A crime on duty past the forgiven slips (MISCONDUCT_GRACE) ends the shift: the badge comes off, the crime goes on the
// record and the wait starts. (This took the place of three rules: a 3-star record locking duty for an hour, a fired
// officer's ten minutes, and "zero felonies" at the desk.)
export const POLICE_RECORD = { heatPer: 8, killPts: 40, most: 100, light: 20, fadePerMin: 1,
  bribe: 2, payMin: 10, repeat: 0.25, repeatDays: 7, repeatMost: 3, crimeMin: 20, offMin: 20, crewMin: 60 };
// police vehicles by rank (careers.js vehicleRank): an officer on duty below the rank can't take one (anyone else stealing
// it is the crime it always was)
export const POLICE_VEHICLE_RANK = { swat: 3, policeheli: 6 };
// (the police ladder as law.js has always read it: { name, pts })
export const POLICE_RANKS = CAREERS.police.ranks.map((r) => ({ name: r.name, pts: r.xp }));

// The "What's next" app (server/systems/whatsnext.js; docs/PROGRESSION.md): three cards - the main career's, a daily goal's,
// a happening near you - ranked on the server by fit (w.fit: your main career 1, another career's half, anyone's fitAny),
// distance (w.dist / (1 + d / distPx)), novelty (w.novel: never tried) and pay per time (w.pay x $ a minute / payMin, at
// most 1). A card skipped skipDrop times is gone for the day; every novelEvery-th card shown is something never tried.
// everyS: cards worked out again this often per player; nearPx: a happening this close counts as near.
export const NEXT = { w: { fit: 1, dist: 0.8, novel: 0.5, pay: 0.6 }, fitAny: 0.6, distPx: 2400, payMin: 150, skipDrop: 2, novelEvery: 5, everyS: 8, nearPx: 3200 };

// Daily and weekly goals (server/systems/goals.js; docs/PROGRESSION.md): 3 a day - your main career's, any career's, a side
// activity's - and 1 a week (the main career's, scaled to rank). The day turns at resetUtcH:00 UTC for everyone; the week
// on Monday's. A goal's n by rank tier ([ranks 0-2, 3-5, 6-7]); its reward cash + xp of its career (a side goal's: your
// main career's). All 3 done: allCash / allXp more, x (1 + streakStep per day of the streak after the first, up to
// streakMax days); a day missed pauses the streak (graceDays), another resets it. One free reroll a day (rerolls). The
// weekly: a crate of your career's tier by rank (weekTier) - paid as the crate's cash (shared/items.js CRATE_TIERS' middle)
// until crates can be delivered home - plus a cosmetic token and weekXp. Every goal has a solo route.
//   ev: what counts (careers.js note); min: d.lb at least; job: the shift's job type; need: 'cop' (fit for duty or on it),
//   'biz' (owns a business), 'notcop' (not yet fit for duty); place: the kinds of place its card points at.
export const GOALS = {
  resetUtcH: 9, rerolls: 1, allCash: 300, allXp: 20, streakStep: 0.15, streakMax: 7, graceDays: 1,
  weekTier: [1, 1, 2, 2, 3, 3, 4, 4], weekXp: 60,
  daily: [
    { id: 'fence', c: 'crime', ev: 'fence', n: [1000, 2000, 4000], money: 1, t: 'Fence {n} of hot money', cash: 250, xp: 15, place: ['fence', 'pawn'] },
    { id: 'hotcar', c: 'crime', ev: 'hotEscape', n: [1, 1, 2], t: 'Steal a car at 2 stars and lose them', cash: 300, xp: 20 },
    { id: 'cleanrob', c: 'crime', ev: 'cleanRob', n: [1, 1, 2], t: 'Rob a store without hurting anyone', cash: 250, xp: 20, place: ['convenience', 'gasstation'] },
    { id: 'thefts', c: 'crime', ev: 'theft', n: [2, 3, 5], t: 'Steal {n} vehicles', cash: 200, xp: 12 },
    { id: 'arrests', c: 'police', need: 'cop', ev: 'arrest', n: [2, 3, 5], t: 'Make {n} arrests', cash: 250, xp: 15, place: ['police'] },
    { id: 'patrols', c: 'police', need: 'cop', ev: 'dispatch', n: [1, 2, 3], t: 'Answer {n} patrol calls', cash: 250, xp: 15, place: ['police'] },
    { id: 'samaritan', c: 'police', need: 'notcop', ev: 'sam', n: [10, 15, 25], t: 'Earn {n} Samaritan points (help people out)', cash: 150, xp: 10 },
    { id: 'shifts', c: 'business', ev: 'shift', n: [2, 3, 4], t: 'Finish {n} job shifts', cash: 200, xp: 12 },
    { id: 'forklift', c: 'business', ev: 'shift', job: 'forklift', n: [1, 1, 2], t: 'A forklift shift', cash: 200, xp: 12, place: ['warehouse'] },
    { id: 'fishsale', c: 'business', ev: 'fishSold', n: [500, 1500, 3000], money: 1, t: 'Sell {n} of fish', cash: 200, xp: 12, place: ['fishmarket', 'tackle'] },
    { id: 'clean', c: 'business', ev: 'clean', n: [1000, 2500, 5000], money: 1, t: 'Earn {n} in clean money', cash: 250, xp: 15 },
    { id: 'takings', c: 'business', need: 'biz', ev: 'takings', n: [1, 2, 2], t: 'Collect takings from your business {n} times', cash: 200, xp: 15 },
    { id: 'bigfish', c: 'side', ev: 'fish', min: 10, n: [1, 1, 1], t: 'Land a 10 lb+ fish', cash: 150, xp: 10, place: ['tackle', 'fishmarket'] },
    { id: 'catch', c: 'side', ev: 'fish', n: [3, 5, 8], t: 'Catch {n} fish', cash: 120, xp: 8, place: ['tackle', 'fishmarket'] },
    { id: 'soccer', c: 'side', ev: 'soccerWin', n: [1, 1, 2], t: 'Win a car soccer match', cash: 200, xp: 10, place: ['arena'] },
    { id: 'strike', c: 'side', ev: 'strike', n: [1, 2, 3], t: 'Bowl {n} strikes', cash: 150, xp: 8, place: ['bowling'] },
    { id: 'racewin', c: 'side', ev: 'raceWin', n: [1, 1, 2], t: 'Win a race', cash: 200, xp: 10, place: ['race'] },
  ],
  weekly: {
    crime: { ev: 'xp:crime', n: [150, 400, 900], t: 'Earn {n} crime XP this week' },
    police: { ev: 'xp:police', n: [120, 350, 800], t: 'Earn {n} police XP this week' },
    business: { ev: 'xp:business', n: [150, 400, 900], t: 'Earn {n} business XP this week' },
  },
};

// The starter car (server/systems/starter.js; the owner, 11-03), kept for the players who have one (the owner, 11-06: the
// first car is earned now - FTUE below; a new character gets none): a rusty compact registered to you, slow, unsellable and
// easy to steal (no lock). It was waiting in the arrival station's car park on their first day; after that, lost (wrecked, sunk,
// towed, taken away) it's free again at any public garage - a station's car park, a Fresh Coat Garage, a dealership -
// cooldownS after it was lost; own a home with a garage and it lives there instead. Taken and left empty by someone else
// (strayed), out of everyone's sight strayS, it's taken away (lost: free again after the cooldown). lotR: how far round a
// station (px) its car park's spaces are looked for (960: World v3's Metro Central has its own 934 px from its building).
// overflow: a station's lot full, how many of the nearest parking spaces beyond it are tried (server/systems/starter.js).
// paint: shared/vehicles.js PAINTS index (the rust brown). The car's
// own numbers (slower, weaker than the Hatchback it's drawn as) are its model's: shared/vehicles.js 'starter'.
export const STARTER = { cooldownS: 300, strayS: 90, lotR: 960, overflow: 400, paint: 11 };

// The first-time experience (server/systems/ftue.js; the owner, 11-04: "short and sweet and give people general
// direction"): a new character picks where they arrive (pickS: the card waits this long, then the default -
// arriveDefault, World v3's region: shared/world3-arrivals.js) and arrives by train (loadS: how long at most the arrival
// waits for the page to have the station on the screen before its train rolls - the owner, 12-01: "you should watch
// yourself roll into the new user area on the train"; arriveS: the staged arrival's length,
// skippable; on its own line the train stops stopS in, its doors open and you step off at doorS - when everyone else sees
// you there - and it pulls out at leaveS, into the far tunnel goneS later), is asked one question
// and gets a first goal of at most three steps (the first car's - bought or stolen - then the drive, then the action).
// carR: (no longer read - the first step is the car got, not walked to); goalR: how near the goal
// is "there"; the goal is looked for goalMin..goalMax px from the station (the nearest beyond goalMin, else the nearest);
// fishR: how far (tiles) round the station for a bank to fish from; none that near (Greenfield Park, Red Rock: the owner, 12-01,
// "Long drive to real water"), the nearest real water out to fishFar tiles - a longer drive, the same three steps. The end: reward ($, cash) and xp goes of SKILL.act
// 'drive' (skills.js gain). The outdoors answer brings a rod and bait if you have none (rod, bait: shared/items.js ids).
// lineS: a step's or a tip's line on screen this long, then it fades. The first-time moments (once each, ever): tipGapS
// apart at least; hurtAt: under this share of health is "hurt"; transitR: this near a stop, a station or a pier; wakeS: none
// while you're down or dead, nor this long after you're back up (the wake-up screen: server/systems/ftue.js moment).
// (Everyone goes through it once: profiles from before it are reset to new characters - server/store.js PROGRESS_EPOCH.)
// The first car is earned, by the path you pick (the owner, 11-06 22:49; server/systems/firstcar.js): honest work, the
// great outdoors and "just let me roam" get cash (added to a new character's own) - enough for one of the used lots'
// beaters, only just - and the hustle steals one in the alley by the station, once without anyone calling it in. cash: what
// the answer adds to a new character's own (store.js defaultProfile's); hustleCash: the hustle's smaller grant (the owner,
// 11-07: "let's add cash to the hustle path") - pocket money for food, an ammo top-up or a bail (a 2-star one, or a
// 1-star bust's fine with the bail after it), but with a new character's own still short of a used-lot beater, so the
// hustle's car stays the one in the alley; each once a character, like FTUE.cash; lot:
// the used lots' beaters and their prices (the cheap stock by every arrival station - a used lot in the city, a junkyard
// in the desert, a farm stand's truck lot in the country, a beach lot on the coast; the dealerships sell them too);
// lotR: how far from the station (px) its used lot and its alley are looked for.
export const FTUE = { cash: 450, hustleCash: 200, lot: { starter: 600, rustpickup: 640 }, lotR: 2600, pickS: 60, arriveDefault: 'city', loadS: 45, arriveS: 13, stopS: 6, doorS: 7.2, leaveS: 8.4, goneS: 4.6, carR: 120, goalR: 230, goalMin: 700, goalMax: 5200, fishR: 160, fishFar: 480, reward: 100, xp: 5, rod: 'caneRod', bait: ['worms', 5], lineS: 7, tipGapS: 25, hurtAt: 0.6, transitR: 170, wakeS: 10, hurtMax: 2, tipsPlayH: 3, tipsDays: 7 };
// (the first-time moments only while a character is new: none after tipsPlayH hours played or tipsDays days after the
// FTUE ended - the six come up in a new player's first hour or so; anyone still missing one after three hours or a
// week has found their feet or the Guide. hurtMax: the hurt line, un-marked by going down right after it, twice at most)

// Email + password accounts (the owner, 11-12; server/passwords.js, authhttp.js): a password is pwMin to pwMax
// characters (a long passphrase is welcome); lockTries wrong ones for one address inside lockMin minutes lock its
// password sign-in for lockMin minutes; a reset link lasts resetMin minutes, a verify link verifyDays days.
export const ACCOUNT = { pwMin: 10, pwMax: 200, lockTries: 8, lockMin: 15, resetMin: 30, verifyDays: 7, deleteDays: 30 };   // (deleteDays: Delete account's grace - restorable that long, then erased: server/accounts.js)
export { BUG_REPORT, PHOTO } from './rules-page.js';   // Report a bug: the text, the screenshot, the rate limits, what's kept

// Getting caught / hurt
// (the owner, 12-14: "make paying for crimes cheaper ... so you can have some fun with crimes but not make it not fun
// because it's so expensive": busted 100 a star (was 250), bail 50 (was 100), a felony's fine 250 (was 750) and never
// more than FELONY_FINE_MOST of them; 12-15 12:42, the owner: "Lets make paying off a felony maybe 1/10 the cost it is
// now, so $100 maybe?" - 100 a felony)
export const BUST_FINE_PER_STAR = 100;
export const ARREST_REWARD_PER_STAR = 150;
// ...and a suspect brought in unhurt (a taser, a tackle, their hands up: not bullets or a beating) pays an officer this many times as
// much, in dollars and police XP (the owner, 12-26 11:42). A player's arrest: the XP alone (two friends could farm the rest)
export const BY_THE_BOOK = 1.5;
// Arrests (server/systems/custody.js; design notes 2026-10-08): cuffed, a wanted player is held face down on the ground
// a few seconds, walked to a police car that's close by (or one is sent for them), driven to the nearest station and
// booked into a cell - only then fined and stripped of their contraband and illegal guns. In the cell: pay the bail to
// walk out now, or wait it out. Killing the officer holding them, or the car being blown up, wrecked in a bad crash or
// taken off the police, sets them free - still wanted, and wanted more for escaping.
export const HOLD_S = 4;               // held face down this long before they're walked to a car
export const ESCORT_WALK_PX = 700;     // the officer who cuffed them walks them to their own car if it's this close and the way
                                       //   there is clear on foot (task #376); further, a car is brought over or sent
export const ESCORT_PX = 650;          // a police car this close with a seat free takes them in; else one is sent
export const TRANSPORT_WAIT_S = 45;    // ...and if none has them in the back in this long, they're taken in anyway
export const RIDE_MAX_S = 150;         // a ride to the station that takes longer than this (stuck, lost) gets there anyway
export const CUSTODY_STUCK_S = 12;     // the car coming for you, or the one you're in, getting no nearer this long (stuck, or going
                                       //   round in circles): "Make a break for it" comes up (an escape: wanted again)
export const CUSTODY_WAIT_BREAK_S = 20; // ...and the same once you've waited this long for the car to come at all
export const CUSTODY_SKIP_S = 20;      // the ride getting no nearer this long: a fade to black, booked at the station (was 30)
export const CUSTODY_FADE_S = 1.5;     // ...the fade (and the same for a ride that can't be driven: an island with no station on its roads)
export const CUSTODY_REPLAN_S = 6;     // ...and before that: getting no nearer this long, it backs up and plans its way again
export const JAIL_S = 60;              // in the cell this long...
export const BAIL_PER_STAR = 50;       // ...or out now for this much a star (from the bank, then cash; 100 until 12-14)
// Giving yourself up, in the street (server/systems/giveup.js; docs/NPC-LIFE-PLAN.md idea 1, built 12-24): at `stars`
// or under, on foot, hands empty, standing still stillS in front of an officer who can see you within seePx - your
// hands go up. Nobody fires, tases or dives at you then (from holdS of standing still already); the nearest officer
// walks up and cuffs you where you stand (cuffPx), the others stand by standPx off. It is an arrest like any other -
// the cells, the fine, illegal guns and contraband gone, the robbery's bag - but the fine is fineK of what a run-down
// costs and the time in the cell (and the bail that buys it off) jailK. Move, draw, or get in a car and it is off -
// and not on offer again for againS, whether the hands were up yet or the officers had only begun to hold off (nobody
// freezes a chase by stopping and starting); nor within calmS of hurting someone. No officer in sight for loseS: the
// hands come down by themselves. (An officer already in the air, or a taser already fired, when you stop: too late.)
export const GIVEUP = { stars: 3, stillS: 1, holdS: 0.25, stillPx: 14, seePx: 400, cuffPx: 30, standPx: 110, againS: 8, calmS: 3, loseS: 6, fineK: 0.5, jailK: 0.5, brokeS: 60, freshS: 6 };   // (freshS: stars that rose this lately are no surrender yet - caught in the act, you have this long to move)
export { CELL_CAP } from './rules-base.js';             // people a cell takes (a prisoner goes to the cell with the fewest in it - shared/cells.js)
export const CELL_WALK_S = 45;         // the walk from the police car to the cell: stuck longer than this, they're put in it
export const INMATE_S = 240;           // an NPC crook the police arrest sits this long in the nearest station's cells
export const CELL_SHARE = 0.6;         // booked into a cell block where someone's doing time (an NPC, a cell with room), you're put
                                       //   in with them this often (task #380) - else the cell with the fewest in it
export const CELL_REGULARS = 2;        // ...and a block you're booked into has at least this many NPCs doing time (sleeping it off)
export const GUARD_PX = 420;           // a player officer who leaves their prisoner further away than this loses them
export const BREAKOUT_IMPACT = 380;    // a crash at least this hard (closing speed, px/s) can throw the prisoner out
export const DELIVER_BONUS = 0.5;      // an officer who drives the prisoner in themselves earns this much more again
// The owner's note of 11-07: "make it a bit harder to get arrested and have cops be more lenient building up to a 1 star
// ... wait for 4 to 5 star wanted levels before the cops get better".
// Leniency before the first star (law.js tallied): with no stars, a lesser crime people see (a vehicle stolen, a hit and
// run, a carjacking, shots fired - not a felony, not an assault) goes on a tally rather than being a star: `star` of its
// heat makes the first star, and until then you're told the police have your description. An officer who sees it counts
// it `cop` times over; the tally fades `fade` a second once `holdS` go by without another. So a car stolen is a warning
// and the third in a while a star (the second in front of an officer); a carjacking a warning, the second a star. Felonies
// (murder, hitting or killing an officer, a robbery, an escape) and assaults are stars at once, as ever; small crimes
// (a punch, a bike lifted) have their own count (SUSPICION_*).
// (the owner, 11-22: "You get wanted levels too easily still": 24 -> 36 - a car stolen is a warning twice and a star the
// fourth time in a while (the second in front of an officer), a hit and run the third, a carjacking the second)
// (the owner, 12-14: "significantly raise amount of crimes committed per wanted level so getting wanted takes more
// effort": 36 -> 50 - a car stolen is a warning four times and a star the fifth in a while, a hit and run the fourth,
// someone run down or a carjacking the third; cop 2 -> 2.5, so a car stolen in front of an officer is still a warning
// once and a star the second time)
export const LENIENCY = { star: 50, cop: 2.5, holdS: 45, fade: 0.4 };
// The police by your stars (police.js, struggle.js, custody.js, law.js): sharp at 4-5 as they've always been, worse at
// 1-3. drive: their top speed in a chase (x 720 px/s after a car, 520 on the roads); react: how stale (s) the spot they
// steer for is - they turn late and wide; ram: they lean on your car to spin it (a PIT) - only at 4-5; foot / drain:
// their running pace (x yours - a player sprinting at 1-2 stars pulls away) and how fast they tire (x yours); cuffS:
// how long they take to get the cuffs on in the struggle (s: more time to fight); lostS / coolS: out in the open and out
// of their sight this long before the heat cools at all, and then a whole star takes coolS to cool (law.js update; the
// owner, 12-14: "maybe make losing [the] wanted level a little more challenging" - until then it cooled from 3 s out of
// sight, a fresh star gone in five, five stars in a minute and a half; now about 11 s, and four minutes from the top);
// exitS: you made a
// break for it out of the back of their car - the crew take this long to get out after you. Numbers, 1 -> 5 stars:
// a 1-star car tops out near a fast sedan's cruise (520) rather than a sports car's, 0.6 s behind your turns.
// (the NPC reaction ladder's skill tiers, part 3 - the owner's go 11-27: how they fight on foot, by stars - rookies at
// 1-2, regulars at 3, veterans at 4, SWAT at 5. aim: their shots' spread, a share of the weapon's (combat.js aimK);
// drawS: the weapon up before the first shot; gap: seconds between shots [min, max]; cover: the share of them who get
// behind a car first when you have a gun - react.js coverFight; police.js)
export const COP_LEVEL = [null,
  { drive: 0.72, react: 0.6, ram: false, foot: 0.9, drain: 0.8, cuffS: 5.5, lostS: 10, coolS: 20, exitS: 2.4, aim: 1.6, drawS: 1.4, gap: [0.4, 0.75], cover: 0 },
  { drive: 0.78, react: 0.5, ram: false, foot: 0.93, drain: 0.7, cuffS: 5, lostS: 12, coolS: 25, exitS: 2, aim: 1.4, drawS: 1.2, gap: [0.35, 0.7], cover: 0 },
  { drive: 0.86, react: 0.35, ram: false, foot: 0.97, drain: 0.5, cuffS: 4.5, lostS: 15, coolS: 35, exitS: 1.5, aim: 1, drawS: 0.8, gap: [0.25, 0.6], cover: 0.5 },
  { drive: 1, react: 0, ram: true, foot: 1, drain: 0.35, cuffS: 4, lostS: 20, coolS: 45, exitS: 0.8, aim: 0.75, drawS: 0.5, gap: [0.22, 0.45], cover: 0.8 },
  { drive: 1, react: 0, ram: true, foot: 1, drain: 0.35, cuffS: 4, lostS: 20, coolS: 60, exitS: 0.6, aim: 0.55, drawS: 0.3, gap: [0.18, 0.35], cover: 1 },
  // (six: the army - ARMY below; sharper again on foot, and the longest to lose)
  { drive: 1, react: 0, ram: true, foot: 1, drain: 0.3, cuffS: 4, lostS: 30, coolS: 90, exitS: 0.6, aim: 0.5, drawS: 0.25, gap: [0.16, 0.32], cover: 1 },
];
// The sixth star (server/systems/police.js forceFor, runTank; policeair.js; the owner, 12-14): the army. Of the units
// sent, tankShare are tanks while fewer than `tanks` are after you, the rest army trucks of soldiers (swatShare of them
// SWAT) - any number at once, where five stars sends one truck at a time. A tank comes on until it's standPx away
// with you in sight, lays its gun on you, and once it has held it there lockS it fires - a shell at where you are
// (shared TANK: it wrecks a car, and a blast that near kills) - then reloadS before the next; out of rangePx or out of
// sight it only drives. warnS: you're told a tank has you at most this often. The gunship (heli): up from
// headquarters beside the police helicopter, circling; with you in sight lockS, a missile at where you are, the next
// everyS later; brought down, another againS on; it goes home once you're under six stars.
export const ARMY = {
  stars: 6, tanks: 2, tankShare: 0.34, swatShare: 0.25,
  lockS: 1.6, reloadS: 4.5, rangePx: 760, standPx: 520, onPx: 0.1, warnS: 12,
  heli: { lockS: 2.2, everyS: 7, againS: 150, speed: 900 },
};
export const GUARD_AIM = { mall: 1.5, armored: 0.75 };   // (a shop's or mall's guard: a rookie's aim; an armored truck's crew: a veteran's)
export const copLevel = (stars) => COP_LEVEL[Math.max(1, Math.min(COP_LEVEL.length - 1, stars | 0))];
// Escaping custody puts you up a star (ESCAPE_STARS) - not two or three as its heat used to (CRIMES.escape's 25) - and
// throwing an officer off before the cuffs (struggle.js) is resisting arrest, which does too; but from 1-2 stars neither
// takes you past ESCAPE_LOW_MAX (the owner, 11-14: "breaking free and running or fighting the police will raise your
// wanted level but you still get a chance to escape and hide and wait it out"): a 1-star escape puts you on 2, a 2-star
// one keeps you on 2 with the heat up near 3 (a fresh crime and it's 3); from 3 a star more, as before.
export const ESCAPE_STARS = 1;
export const ESCAPE_LOW_MAX = 2;
// Got away - thrown an officer off, broken away from the one holding you, out of the back of the car: a real head start
// at low stars (the owner, 11-14: "lower wanted level police interactions are less harsh"), by your stars. grace: no
// tackle or grab lands on you for this long (s; STRUGGLE_GRACE_S was it at every level); startle: the other officers
// within px of you stop short this long (s), caught off guard; wind: you're back on your feet with this share of a
// full sprint in you (being held down gave you no breath back - you'd been sprinting before the tackle); copWind: the
// officers you threw off, or broke away from, and those caught off guard keep this share of theirs (winded: a sprint
// after you only once they've their breath back - they tire slower than you at 1-3 stars and used to run you down
// just as the grace ran out).
export const BREAK_HEADSTART = { grace: [0, 4.5, 4.5, 2.5, 2.5, 2.5], startle: [0, 1.6, 1.4, 0, 0, 0], px: 320, wind: [0, 1, 1, 0, 0, 0], copWind: [0, 0, 0.25, 1, 1, 1] };
// Making a break for it from the back of the police car (custody.js): while the car is crawling or stopped (under
// speed[stars] px/s - at the lights, in a jam, round a corner at 1-2 stars) the action button kicks at the door, a try
// that works chance[stars] of the time (x your strength; less each time it fails, as on the ground); the car stuck or
// going nowhere, it always works. Pressed while it's too fast, you brace for it: the kick comes the moment it slows
// (custody.js arm). (11-14: at 1-2 stars it was 50% / 35% under 60 px/s, the button there only then - with the siren on
// the traffic pulls over, the car was that slow about 3% of the ride, and the owner never got out.)
// (11-15, the owner: "trying to run when the car slows down doesn't ever seem to work": a slow-down was over before a
// phone's press reached the server - now the chance stays open windowS seconds after the car was last that slow, the
// action button red and saying ESCAPE all that time (client/hud.js); and 3 stars, among the easier police since 11-07,
// gets a car slow often enough and a fair kick)
// The back seat's door is a game of timing (the owner, 12-16: "Let's make the escape on cop car more interesting maybe a
// timing mini game"): a marker sweeps a bar there and back, and the action button as it crosses the mark is a kick that
// tells. By stars 1-5: the sweep's period (s, there and back), the mark's width (a share of the bar), the kicks the door
// takes. Hurt, the mark is narrower (struggle.power, never under `weak` of it - nor under one input step's travel). The
// sweep is counted in input steps (20 a second: the page shows the step its next input will be judged at, so a thumb a
// round trip away is judged by what it saw), `grace` of a step forgiven at each end of the mark. A miss: `missS` to get
// your breath, and at `slip` stars and up one kick's worth of the door's give lost. When it goes you are thrown clear
// of the car at whatever it is doing, as anyone who bails out is (BAIL_HURT_SPEED). Until 12-16 the kick was a roll of
// the dice (BREAK_CAR: 85% at one star to 1% at five), to be had only while the car crawled.
export const KICK = { period: [0, 1.9, 1.7, 1.5, 1.3, 1.2], zone: [0, 0.28, 0.24, 0.2, 0.16, 0.13], need: [0, 2, 3, 3, 4, 5], weak: 0.6, grace: 0.5, missS: 1.2, slip: 4 };
// How hard the police come at you, by stars (server/systems/police.js; design notes 2026-10-08): 1-2 they chase you
// down and tackle you; 3 tasers, a few officers with pistols (and all of them once you shoot at the police); 4 they open
// fire, still diving at you up close; 5 the FBI, SWAT and now and then the army.
export const TACKLE_PX = 95;           // an officer this close on foot dives at you...
export const TACKLE_DOWN_S = 2.5;      // ...and a tackle that lands puts you down this long (dragged out of a car too)
// at low stars a tackle is often less (the owner, 2026-10-09 07:06: "1 or 2 stars should give you a good chance of getting
// away"): by your stars, the share of tackles that only trip you (a tumble, and you're up), how long a real one puts you
// down, and how long the officer who dove is down too - then they come on at a walk; moving while you're down from a
// tackle gets you up sooner (the time runs this much faster). Only an officer who reaches you while you're down pins you.
export const TACKLE_TRIP_SHARE = [0, 0.4, 0.3, 0.12, 0, 0];      // by stars: this share of tackles only trip you (a tumble)...
export const TACKLE_TRIP_S = 0.5;                                  // ...down this long, and you're up
export const TACKLE_DOWN_BY_STARS = [2.5, 1.5, 1.8, 2.3, 2.5, 2.5]; // a real one: on your face or your back this long (a player)
export const TACKLE_RECOVER_S = [0, 1, 0.8, 0.4, 0, 0];           // the officer who dove is down this long too
export const TACKLE_SCRAMBLE = 1.2;                                // moving while you're down: the time runs this much faster again
export const TACKLE_APPROACH = 0.5;                                // at 1-2 stars an officer walks up to you on the ground (x walking pace)
export const PISTOL_SHARE_3 = 0.25;    // at 3 stars this share of officers carry a pistol instead of a taser
export const FBI_SHARE_5 = 0.4;        // at 5 stars this share of the units sent are the FBI...
export const ARMY_SHARE_5 = 0.2;       // ...and this share the army (one truck at a time)
// Fighting back (server/systems/struggle.js; the owner's note 2026-10-09 05:01): tackled, grabbed or dragged down by an
// officer, you aren't pinned and cuffed on the spot. The officer gets on top of you and goes for the cuffs while you
// struggle: each press of the attack button fills the struggle meter, and so does working the move stick (each wriggle
// round to a new direction, and pushing against them while it's held), and the officer pushes it back down, harder the
// longer they hold you. Fill it and you throw them off; let it run out, or still be held when the cuffs come out, and
// you're cuffed (custody.js). Once cuffed there's no struggle. Tuned with test/struggle.test.js's simulated struggles
// (punching ~7 times a second and working the stick, full health; the owner, 07:06: "1 or 2 stars should give you a good
// chance of getting away"): one cop - nearly always free at 1-2 stars, about half the time at 3, rarely at 4, hardly ever
// at 5; a car's two officers both on you at 1 star, about 4 in 5; half your health, about 3 in 4; a third, under half;
// punching only half as fast, about 3 in 4 at 1 star. The stick alone never frees you: you have to fight.
export const STRUGGLE_START = 0.3;     // the meter starts here (0-1; full: you're free)
export const STRUGGLE_PRESS = 0.075;   // each press of the attack button (at full health)...
export const STRUGGLE_WRIGGLE = 0.045; // ...each wriggle (the move stick swung round to a new direction)...
export const STRUGGLE_PUSH = 0.08;     // ...and pushing against them: this much a second while the move stick is held (2026-10-09 07:06)
export const STRUGGLE_MOVE_K = [1, 1, 1, 0.5, 0.2, 0.1];   // the wriggling and pushing count this much by your stars (in full at 1-2, little at 4-5)
export const STRUGGLE_HOLD = 0.22;     // an ordinary cop pushes it back down this much a second...
export const STRUGGLE_STARS = [1, 0.8, 0.8, 1.3, 1.7, 2];   // ...times this by your stars (1-2 a good chance, 3 fair, 4 much harder, 5 very hard; 1-2 were 0.9 / 1 until 11-14)
export const STRUGGLE_KIND = { cop: 1, agent: 1.2, swat: 1.45, soldier: 1.55 };   // ...and by who's on you
export const STRUGGLE_BUILD = 0.35;    // ...and their build (a brute's grip: 1 + 0.35 x 0.6 stronger than an average officer's)
export const STRUGGLE_GRIP_VAR = 0.4;  // ...and how well they got hold of you this time (rolled: +-40%)
// a second officer on you adds this much of their own hold, by your stars (a patrol car brings two; 0.6 at every level
// until 11-07, when two on you at 1 star was about a coin toss - the owner: "it's hard to fight the cop off"; 0.35 / 0.45
// at 1-2 until 11-14; 0.4 now, with the lighter hold above)
export const STRUGGLE_SECOND = [0, 0.4, 0.4, 0.6, 0.6, 0.6];
// the attack button held down rather than mashed (a thumb on FIRE): this much a second, by your stars - at 1-2 about as
// good as mashing (11-14: 0.27 at every level, and a phone's held thumb almost never won), at 3-5 as before
export const STRUGGLE_HELD = [0, 0.6, 0.6, 0.27, 0.27, 0.27];
export const STRUGGLE_RAMP = 0.3;      // the hold grows this much (x its start) for every second you've been held...
export const STRUGGLE_CUFF_S = 4;      // ...and this long after they got you, the cuffs are on, whatever the meter says
export const STRUGGLE_HP_FLOOR = 0.45; // your strength is your health (there's no strength stat): floor + (1 - floor) x health/100
export const STRUGGLE_HP_CAP = 1.3;    //   (a hearty meal's extra health counts, to this much health/100); worn down, much weaker
export const STRUGGLE_ENERGY = 1.15;   // an energy drink in you: this much stronger
export const STRUGGLE_STUNNED = 0.7;   // still twitching from a taser or the pepper spray: this much weaker
export const STRUGGLE_GRACE_S = 2.5;   // broke free: no tackle or grab lands on you for this long
export const STRUGGLE_KNOCK_S = [0, 3.2, 2.8, 1.8, 1.2, 1];   // the officer you threw off is down this long, by your stars (a second one 60%)
export const STRUGGLE_NPC_FREE = 0.3;  // an NPC crook the police take down shakes them off this often (x their build's strength)
// Making a break for it from the cuffs (server/systems/custody.js breakAway; the owner's note, task #377): cuffed and held on
// the ground, or walked to the police car, the action button tries to get away - no fighting. A try works this often by your
// stars, times your strength (health, as in the struggle), less against SWAT, agents and soldiers (STRUGGLE_KIND), and less
// each time it fails (they're ready for it), a try every BREAK_RETRY_S. Away, the officer stumbles back, or goes over
// backwards or rolls, down BREAK_KNOCK_S by your stars; those who come after you can trip, on the face or in a roll, dazed
// a moment. Simulated (test/arrests.test.js: four tries, full health, a cop): away 85% of the time at 1 star, 78% at 2,
// 45% at 3, 9% at 4, 5% at 5 (with the struggle before it, 4-5 stars stay nearly hopeless).
export const BREAK_CHANCE = [0, 0.75, 0.6, 0.18, 0.04, 0.015];   // by stars: a try works this often (1-2: 0.6 / 0.45 until 11-14)...
export const BREAK_FAIL_K = 0.7;                                   // ...this much less for every try that failed
export const BREAK_RETRY_S = 2.5;                                  // a try at most this often
export const BREAK_KNOCK_S = [0, 1.8, 1.5, 1.1, 0.8, 0.6];        // the officer you broke away from: down (or staggered) this long
export const BREAK_TRIP_SHARE = [0, 0.5, 0.4, 0.25, 0.1, 0.05];   // the share of the officers coming after you who trip...
export const BREAK_DAZE_S = 1;                                     // ...on their face or in a roll, down and dazed this long
export const RESPAWN_SECONDS = 18;           // down: you wake up this long after going down, whatever you press (unless help or an ambulance is on the way)
export const DEATH_REVEAL_S = 3;             // down: the camera pulls back over where it happened for this long before the choices come up
// Downed, revives and the paid ambulance
export const HELP_S = 120;                    // Call for Help: you stay down (revivable) this long instead
export const HELP_PING_S = 10;                // pressing it again re-alerts nearby players at most this often
export const HELP_PING_PX = 2400;             // ...everyone within this range hears it
export const REVIVE_KIT_S = 3;                // hold this long over a downed player with a Revive Kit (full health)
export const REVIVE_HAND_S = 6;               // ...or bare-handed (they come round on low health)
export const REVIVE_LOW_HP = 0.15;            // bare-handed revive: back on this share of health...
export const REVIVE_LIMP_S = 10;              // ...limping and bleeding, healing to half over this long
export const REVIVE_LIMP_SPEED = 0.55;        // move speed while limping
export const FINISH_S = 2;                    // hold interact over a downed player this long to finish them
export const GIVE_AFTER_REVIVE_S = 15;        // after a revive you may hand them a bandage (to half) or med kit (full)
export { REVIVE_KIT_PRICE } from './rules-base.js';           // hospitals and pharmacies; never used up, only works on someone else
export const AMBULANCE_FEE = 200;             // paid from the bank, and only if the paramedics actually revive you
export const GHOST_SECONDS = 30;              // a disconnected player's body lingers this long
// The safe exit (LOG OFF in the pause menu; server/systems/logoff.js): stand still for countS and you leave the city
// cleanly - saved, no body left behind. At once inside a home of your own. Not while wanted, nor within calmS of taking
// or dealing damage (and a tab closed then leaves the body for GHOST_SECONDS, as always: players.js safeToIdle).
export const LOGOFF = { countS: 10, calmS: 60 };
export const DROP_LIFE_S = 300;               // something you drop from the bag (client/bag.js Drop) waits in a bag at your feet this long
export const PACK_LIFE_S = 600;               // the backpack (and the cash) you drop when you die stays this long
export const PACK_BLINK_S = 30;               // ...and blinks for its last seconds
// Your weapons (the owner, 2026-11-14: "carried guns are at risk, with one stash"; server/systems/arms.js). The guns you
// carry are what you can lose: die and each one falls where you lay, a pickup anyone can take for dropS seconds (blinking
// its last blinkS), then it's gone; you wake up with your fists - and with any legal melee weapon or tool that sells for
// keepMax or less (a bat, a knife, a crowbar, a fishing pole, pepper spray: cheap, and never worth a fight). At risk: every
// gun, bow, launcher and grenade, anything illegal, the dear blades (a sword, a katana, the plasma blade). Booked, the
// illegal ones are taken for good and the legal ones go to your stash. carry: the at-risk weapons you carry, by class
// (the owner's loadout, claude/launch-plan-2026-11-03.md: 2 guns - bows and launchers too - 1 melee, 1 throwable); a new
// one with its class full sends the one of that class in your hand (else the oldest) to your stash. carryMax: the caps
// the carry upgrades to come may raise them to (a shoulder holster +1 gun, a back sling +1 long gun, a chest rig +1 melee
// +1 throwable - profile.carryUp; not built yet). Your stash (one per
// character): opened at your home's safe, and at any gun shop or pawn shop; a gun bought "to stash" goes straight into
// it. giveR: hand a weapon to a crewmate this close (px). Police issue is the department's: never at risk, never a slot.
export { ARMS, STASH, TRUNK } from './rules-arms.js';   // (its own file: the page's quick keys read the carry classes - shared/loadout.js)
export { GUN_PRICES } from './rules-base.js';   // (the basic pistol's prices: kept low now a carried gun can be lost - shared/rules-base.js)
// Your car (the owner, 2026-11-14: "map + valet delivery, no teleport"; server/systems/mycar.js): the car you last took
// out stays where you left it (through a logout, and a restart: profile.carAt) and shows on your map. The phone's "Have it
// delivered": a valet parks it for you at the nearest proper space - a kerb bay on a street, a car park's bay - out of
// your sight, minD to maxD px away, waitS seconds after you call, for fee (wreckFee if it was wrecked: it comes from the
// insurer's body shop), once every cooldownS. Not while you're wanted, not in the wilds, not where no road reaches.
export const VALET = { fee: 40, wreckFee: 150, cooldownS: 240, waitS: 12, minD: 220, maxD: 1300, clearPx: 60 };
export const HOSPITAL_FEE = 150;
export const BAIL_SPEED = 140;                // bailing out faster than this means a tumble (slower: you just step out)
export const BAIL_HURT_SPEED = 330;           // ...but below this you only tuck and roll - no injury at all
export const BAIL_HURT_PER_PX = 0.2;          // above it, landing damage per px/s over the line (a faceplant hurts more)

// Phone job board: delivery jobs are priced by distance. $ = across the neighbourhood,
// $$ = across town, $$$ = island to island. Pay = base + distance * perPx; limit = seconds.
export const JOB_TIERS = [
  { name: '$', minDist: 0, maxDist: 3000, base: 120, perPx: 0.03, limit: 360 },
  { name: '$$', minDist: 3000, maxDist: 6500, base: 250, perPx: 0.05, limit: 540 },
  { name: '$$$', minDist: 6500, maxDist: 30000, base: 450, perPx: 0.025, limit: 780 },   // (0.07 before 12-31: a trip across World v3 paid $2,500 for three minutes)
];
export const PATROL_PAY = [250, 450];        // police patrol call reward range (paid to the bank)
export const PATROL_SEARCH_S = [6, 14];      // how long you look around before the crime kicks off

// Combat balance
export const NPC_GUN_MULT = 6;          // gun damage vs NPCs and police (1-2 shots most people, ~3 for SWAT / brutes)
export const NPC_GRIT = [[0.75, 30], [1, 45], [1.6, 17], [2.5, 8]]; // [how much more a bullet takes to drop them, % of people]: some go down at the first shot, a few take three or four
export { ROTOR_WASH, AIR_UP, washK } from './rules-page.js';   // a helicopter's rotor wash: only near the surface (11-06)
export { NPC_CRITICAL } from './rules-page.js';   // below this share of health people bleed; NPCs stop fighting and limp off
export const LIMP_SPEED = 0.35;         // a critically hurt NPC limps along at this fraction of walking pace
export const SHOTGUN_CLOSE_PX = 130;     // a shotgun blast (3+ pellets in) closer than this hits harder the closer it is and throws people off their feet...
export const SHOTGUN_CLOSE_MULT = 2.6;   // ...up to this many times its damage at point blank: almost always a kill, player or not
export const HIT_LIMP_S = 25;            // knocked off their feet by a bullet, people get back up limping this long
export const CRAWL_HP = 0.15;            // below this share of health the badly hurt may crawl off on their stomachs instead of limping
// Players are tougher than they were (2026-10-08, the user: "a little bit stronger all around - survive a few more bullets
// from the police or being hit by a car"): every hit a player takes is divided by PLAYER_GRIT (a police pistol now takes
// seven hits, not five), a car's by PLAYER_GRIT_CAUSE.vehicle on top (a car at city speed leaves you hurt, not dead).
export const PLAYER_GRIT = 1.4;
export const PLAYER_GRIT_CAUSE = { vehicle: 1.25, crash: 1.15 };
// A train still kills, mostly: now and then it throws you clear instead, alive but critically hurt (bleeding, this share of
// your health left) - get to a hospital or a medkit fast.
export const TRAIN_SURVIVE = 0.3;
export const TRAIN_SURVIVE_HP = 0.07;
// Vehicle toughness: crash, gunfire and blast damage is divided by this, by kind (heavy: trucks, vans, buses -
// anything with mass 2.4 and up). Motorcycles are the most fragile but no longer take it all.
export const VEHICLE_TOUGH = { car: 1.8, heavy: 2.1, boat: 1.6, bike: 1.25 };
// A crash with a closing speed over CRASH_BOOM_IMPACT (px/s, a serious head-on or something very fast hitting you)
// blows a motorcycle up on the spot, and a car, truck or boat when it was already below CRASH_BOOM_HP of its
// health (or the crash takes the last of it). Anything else that runs out of health dies slowly: the engine cuts
// out and it rolls to a stop, smoking; it catches fire after DEAD_FIRE_S and explodes after DEAD_BOOM_S - time
// to get out and run (gunfire brings the end sooner, a blast or a rocket ends it at once).
export const CRASH_BOOM_IMPACT = 600;
export const CRASH_BOOM_HP = 0.35;
export const DEAD_FIRE_S = 3;
export const DEAD_BOOM_S = 9;
export const ARMORED_ROCKETS = 2;       // rockets to destroy an armored van / SWAT truck (everything else: one)
export const ARMORED_VEHICLES = ['armored', 'swat', 'army'];
// huge blasts, chain reactions (task #398: server/systems/explosions.js)
export { TANKER_BLAST } from './rules-page.js';
export { EXPLOSIVES_BLAST } from './rules-page.js';   // a crate, + per crate
export const BLAST_FLING = 1.5;
export const CHAIN_K = 2;                 // chance f x this (f 1 at the heart)
export const CHAIN_DELAY_S = [0.3, 0.8];
export const CHAIN_GAP_S = 0.2;
export const CHAIN_GENS = 4;
export const CHAIN_MAX = 10;

// Hot springs (Granite Hot Springs): a soak in the hot water stops bleeding and brings health back quickly, even
// when badly hurt (out of the water, health only creeps back above the critical line).
export const SOAK_HEAL = 5;             // health per second while soaking
export const SOAK_AFTER_HIT_S = 3;      // ...once you've been out of the fight this long

// Campfires (server/systems/campfires.js): light one, sit by it and warm up; one someone lit or put out goes back the
// way it was after a while (it burns down; the campers light theirs again)
export const FIRE_REACH = 46;           // stand this close to light it or sit down by it
export const FIRE_HEAL = 2;             // health per second while sitting by a lit fire...
export const FIRE_AFTER_HIT_S = 5;      // ...once you've been out of the fight this long
export const FIRE_BURN_S = 900;         // how long a change lasts
export { CALM_PROMPT_S, PROMPT_FADE_S } from './rules-page.js';   // sitting by a fire this long without touching anything: its prompt fades...
export { CALM_HUD_S } from './rules-page.js';
import { HOSE_LEN } from './rules-page.js';
import { QUICK } from './chatdefs.js';
export { HOSE_LEN };   // ...and this long, the whole HUD, for the scene (task #375)

// Wine (the winery, the golf club bar): health comes back this many times faster for WINE_S
export const WINE_S = 120;
export const WINE_REGEN = 2.5;

// Picking fruit (Willow River Orchard, the vineyard's vines): a tree or a vine gives a few, then it's bare a while
export const PICK_MAX = 3;              // up to this many from one tree or vine...
export const PICK_REGROW_S = 240;       // ...then nothing more on it for this long
export const PICK_REACH = 40;           // stand this close to the trunk / the row

// Foraging (shared/foraging.js, server/systems/foraging.js): mushrooms on the redwood floor, the tidepools' golden stars.
// A spot gives a few, then it's bare until it grows back (by kind, seconds)
export const FORAGE_REACH = 38;          // stand this close to it
export const FORAGE_REGROW_S = { goldTrumpet: 420, bunCap: 420, shelfOyster: 360, redcap: 300, ghostglass: 1200, goldStar: 2400,
  // the wilds' finds (Nature-D1): the bushes and meadows soon, the hives and the river beds a while, the rock's and the
  // ground's finds long (another turns up in time)
  berries: 480, herbs: 480, hive: 1500, truffle: 1800, geode: 3000, fossil: 3000, arrowhead: 3600, mussels: 900, goldpan: 900, antler: 2400, feather: 3600 };
export { FORAGE_FENCE_GHOSTGLASS } from './rules-base.js';   // what the Back-Alley Exchange pays a cap (nobody else will touch them)

// Hunting (server/systems/hunting.js): field-dressing what you shot, cooking the meat over a campfire
export const HUNT_REACH = 40;            // stand this close to the carcass / the fire
export const HUNT_DRESS_S = 3;           // standing still, working
export const HUNT_COOK_S = 4;
export const WARDEN_FINE = 750;          // shooting a protected animal (the sea otters)
export const ARROW_PICKUP_PX = 22;       // walk this close to an arrow lying on the ground to pick it up...
export const ARROW_KEEP_S = 240;         // ...before it's lost in the grass
// A hearty meal (the big game cooked: steaks, roasts, stews) builds you up: this much more health, for this long
export const HEARTY_HP = 25;
export const HEARTY_S = 600;
export const SCENT_S = 300;               // cover scent: no animal smells you this long

// The wanderer (server/systems/wanderer.js): a rare hooded stranger out in the wilds at night who sells the plasma blade
export const PLASMA_PRICE = 45000;
export const WANDERER_CHANCE = 0.3;       // ...the chance, each night, that he's out somewhere
export const WANDERER_GONE_S = 7200;      // hit him and he's gone in a flash for this long (game seconds)

// Stripping the boneyard's stored airliners for parts (server/systems/places.js): stand by a fuselage and work at it
// a few seconds for component scrap (the yard office buys it); then that plane is stripped bare a while
export const SALVAGE_S = 4;             // standing still, working
export const SALVAGE_REGROW_S = 900;    // ...then nothing more on that plane for this long
export const SALVAGE_REACH = 58;        // this close to the fuselage's line
// ...chipping at the Old Granite Mine's seams with the old pick: quartz, and now and then a gold nugget
export const PROSPECT_S = 6;
export const PROSPECT_REGROW_S = 600;
export const PROSPECT_GOLD = 0.18;      // the chance of a nugget
// ...searching the wreck on Wreck Island: an old doubloon now and then
export const WRECK_S = 5;
export const WRECK_REGROW_S = 900;
export const WRECK_COIN = 0.4;          // the chance of a coin (a quarter of those: two)

// The Bluffs Maze against the clock (server/systems/places.js): in through a gate, the clock runs till you reach the
// gazebo in the middle; your best time is kept, and the first time you make it the gardeners pay you a prize
export const MAZE_PRIZE = 50;
// ...and a lap of the Stadium Lido's lanes (the shallow wall to the rope across the deep end and back)
export const LAP_PRIZE = 25;

// Rides (shared/rides.js, server/systems/rides.js): the Ferris wheel on Westport Pier (one turn of the wheel) and
// hot-air balloon flights from the Dry Creek Balloon Field (out over the country and back). Not while wanted.
export const FERRIS_PRICE = 5;
export { FERRIS_S } from './rules-page.js';   // one turn of the wheel (it turns all the time)
export const BALLOON_PRICE = 40;
export const BALLOON_S = 100;           // take-off to touch-down
export const BALLOONS_UP = 3;           // flights in the air at once (the field has three balloons)

// Clearing your record: pay the fines at the courthouse or Police HQ (not while wanted)
export const FELONY_FINE = 100;        // (750 until 12-14, 250 for a day; 12-15: the owner's "$100 maybe")
export const FELONY_FINE_MOST = 12;    // the fine counts at most this many felonies (a long record: 1,200, not tens of thousands)

// Gangs vs police
export const GANG_PROVOKE_SPEED = 330;     // a cop driving faster than this right past gang members sets them off
export const SHOOTOUT_EVERY_S = [180, 300]; // how often a gang-police shootout breaks out near turf (if a player is around)
// A grudge with a clock on it (12-24; docs/NPC-LIFE-PLAN.md, Claude's own addition 7; server/systems/grudge.js): put
// down `hits` of a gang's people on their ground inside windowS and one car of theirs comes looking for you that
// night - once, and the grudge is spent.
//   n        how many are in the car (as many as it seats, at the most)
//   afterS   it sets off this long after dark at the soonest - after the hit, by night
//   leastS   a night with less than this left of it is not "that night": the next one is
//   tryS     while it is due, a way to you is looked for this often (a junction nobody can see, a road from it)
//   stars    not while the police are on you with more stars than this: it waits
//   rangePx  it looks for you round their part of town: within this of a place of theirs on their ground
//   chaseS   from the car setting off, everyone of it lets it go after this; then they are off, and gone once nobody
//            is looking (leaveS at the longest)
//   answerS  let go or not, one of them the target has hit within this may answer it - they are not made to run
//   homeS    still in someone's sight after leaveS, they are walked on back toward their own ground for this long at
//            the most - on it, or out of sight, they are nobody's errand any more
//   most     grudges waiting in the whole world at once;   cars: of them on the road at once
//   againS   once one has come for you, nothing sets another for this long (a day of the game's)
export const GRUDGE = { hits: 2, windowS: 300, n: [3, 4], afterS: [45, 150], leastS: 120, tryS: 8, stars: 2, rangePx: 9000, chaseS: 110, leaveS: 45, answerS: 6, homeS: 240, most: 6, cars: 2, againS: 1200 };

// Lying low in the wilds (woods, farmland, desert): fewer eyes and more cover than in town
export const WILD_SIGHT = 0.7;       // the police spot a wanted suspect out there at this share of their town range...
export const COVER_SIGHT = 0.45;     // ...and on foot in thick trees or rocks, up to this much less again
// Wanted: heat -> stars (law.js; 4 and 5 were 100, 160 - the owner, 10-22). Not constants.js's old copy: test/wantedladder
// (the owner, 12-14: "it shouldn't be as sensitive to build your wanted level and get that big of a police turnout so
// fast. We should significantly raise amount of crimes committed per wanted level": [0, 10, 30, 60, 110, 200] until then
// - two murders were 3 stars, four 4, seven 5, and three officers killed 5. Now a murder is one star, two 2, four 3,
// about a dozen 4 and nearly thirty 5; an officer killed is 3 at once (law.js CRIMES stars), five 4, a dozen 5.)
// (the same day: "maybe we add a 6th star that brings the military after you with tanks and soldiers and the military
// helicopters but it should be really really hard and a lot of crimes before that happens, like seriously challenging" -
// the sixth is more than twice the fifth again: some seventy murders called in, or two dozen officers shot dead; ARMY)
export const STAR_HEAT = [0, 20, 70, 160, 400, 900, 2000];
export const WANTED_MAX = STAR_HEAT.length - 1;      // the top star
// crimes that are at least so many stars at once, whatever a star's heat is (law.js CRIMES stars, firstHeat): striking or
// shooting at an officer, killing one, a blast in public, a train robbed - as they were while a star's heat was half this
export const CRIME_STARS = { copPunch: 2, copAssault: 2, copMurder: 3, explosion: 2, trainRobbery: 2, smuggling: 2 };
export const HEAT_CAP = STAR_HEAT[WANTED_MAX] + 200; // heat stops here (the top star's own span: it cools like the rest)
export function starsForHeat(heat) {
  let s = 0;
  for (let i = 1; i < STAR_HEAT.length; i++) if (heat >= STAR_HEAT[i]) s = i;
  return s;
}
// above STAR_HEAT[from] a crime's heat counts `mult` of itself (law.js heatAfter)
export const HEAT_TOP = { from: 3, mult: 0.6 };
// the cars after you, by your stars (police.js dispatch, times the district's POLICE_UNITS): one a star (the owner,
// 12-14: "you get way too many police chasing you over a few crimes" - 1, 2, 4, 5, 6 until then)
export const UNITS_BY_STARS = [0, 1, 2, 3, 4, 5, 6];
export const WILD_COOL = 1.8;        // out of sight in the wilds, heat cools this many times faster
export const WILD_UNITS = 1;         // ...and once they've lost you, no more cars join the search beyond this many

// Witnesses by who and where (server/systems/law.js witnesses; design notes 2026-10-07): how likely someone who saw a
// crime is to call it in. Who they are: the executive, the senior and the socialite pick up the phone, a casual
// passer-by half the time, the hustler almost never (drunks and gang members never do; the police always do).
export const WITNESS_REPORT = {
  executive: 0.9, socialite: 0.85, senior: 0.95, medic: 0.75, farmer: 0.7, hiker: 0.65, casual: 0.6, camper: 0.6,
  athlete: 0.55, sweeper: 0.5, construction: 0.45, nomad: 0.2, hustler: 0.08,
};
// Where it happens (the district's wealth tier): in the rich parts of town people are watchful and quick to call; in
// the rough parts most look away, see less (WITNESS_SIGHT) - and the police are fewer and further off (POLICE_UNITS,
// POLICE_FAR: the units sent, and how far away they set out from)
export const WITNESS_TIER = { lux: 1.35, suburb: 1.15, mid: 1, rural: 1, wild: 1, neon: 0.75, industrial: 0.7, low: 0.6, red: 0.5, rough: 0.4 };
export const WITNESS_SIGHT = { lux: 1.15, suburb: 1.05, mid: 1, rural: 1, wild: 1, neon: 0.9, industrial: 0.85, low: 0.85, red: 0.8, rough: 0.75 };
export const POLICE_UNITS = { lux: 1.25, suburb: 1.1, mid: 1, rural: 1, wild: 1, neon: 0.85, industrial: 0.8, low: 0.75, red: 0.65, rough: 0.5 };
export const POLICE_FAR = { lux: 0.85, suburb: 0.95, mid: 1, rural: 1, wild: 1, neon: 1.1, industrial: 1.15, low: 1.2, red: 1.25, rough: 1.4 };
// The victim calls it in at least this often, wherever they are; a person's own disposition shifts their odds this much
// either way (npc.snitch, 1 - WITNESS_SPREAD .. 1 + WITNESS_SPREAD)
export const VICTIM_REPORT = 0.55;
export const WITNESS_SPREAD = 0.3;
// Players who saw a crime aren't counted as witnesses: they're told, and can call it in from the phone for a while.
// One squad car comes to where they are and looks for that suspect: still about in the same clothes, they're it.
export const SAW_S = 60;                 // how long a crime you saw can be called in
export const REPORT_COOLDOWN_S = 90;     // one call per player this often
export const SAW_NOTE_S = 600;           // "you saw a crime" pops up at most this often (each one is still on the phone to call in)
export const REPORT_SEARCH_S = 45;       // the unit looks round the caller this long
export const REPORT_SPOT_PX = 360;       // ...and knows the suspect when it has them in sight this close
// Small crimes seen add up (law.js): this many is a star (one an officer sees: at once); each fades after a quiet while
export const SUSPICION_STAR = 6;   // (4 -> 5, the owner 11-22: too easily wanted; 5 -> 6, 12-14: a sixth punch or bump people see in a while)
export const SUSPICION_HOLD_S = 30;
export const SUSPICION_FADE_S = 40;
// That star: an officer for a word (stops.js). A word ends [warn, fine, arrest]; ran first: STOP_RAN of the warning
export const COP_TEMPER = { easy: 0.6, book: 0.3, hot: 0.1 };
export const STOP_OUTCOME = { easy: [0.85, 0.13, 0.02], book: [0.3, 0.6, 0.1] };
export const STOP_RAN = 0.4;
export const STOP_FINE = 100;
export const STOP_CHASE = { easy: 0.3, book: 0.85 };
export const STOP_ESCALATE_S = 12;       // out of reach this long: 2 stars
export const STOP_LOOK_S = 30;
// Street fights: the starter (or both) fair game; the police called; one on foot runs down a crook (police.js)
export const FIGHT_MUTUAL = 0.35;
export const BRAWL_AFTER_S = 20;
export const FIGHT_POLICE = 0.45;
export const PATROL_PURSUE = 0.3;

// Bounties (server/systems/bounties.js): a revenge measure. The same player kills you again and again, and you can put a
// price on their head - your own money, held in escrow, paid only to a hunter who took the contract and kills, arrests or
// detains them, and back in your bank if nobody does before it runs out.
export const BOUNTY_KILLS = 3;                    // the same player kills you this many times...
export const BOUNTY_KILLS_S = 3600;               // ...within this long (s), and you can put a bounty on them
export const BOUNTY_UNLOCK_S = 3600;              // the chance to place it lasts this long
export const BOUNTY_AMOUNTS = [250, 500, 1000, 2500]; // what a bounty can be (from your bank)
export const BOUNTY_FREE = 250;   // (12-29; the owner, 12-26 11:42: "a free bounty on a player who killed you several times" ... "without it being exploited": one a day the city puts up itself - never on a crewmate, and nothing comes back to anyone when it runs out)
export const BOUNTY_RUN_S = 2700;                 // a bounty lasts this long, counted only while its target is out in the city
export const BOUNTY_LAPSE_DAYS = 3;               // ...and is refunded anyway if its target hasn't been back for this many days
export const BOUNTY_SEEN_S = 30;                  // the board's "last seen" for a target is this fresh at best
export const BOUNTY_ALIVE_SAM = 5;                // a hunter who brings the target in alive (detained) earns this many Samaritan points more

// Fugitives: the board's own postings (server/systems/fugitives.js; the owner, 12-26: "NPC targets for bounty hunters").
// The courthouse always has `posts` named fugitives out - people of the city's own, not players - so a licensed bounty
// hunter (or an officer on duty) has work on a quiet server. A posting names them, what they are wanted for, a tier,
// the reward, what they wear and the district they were last seen in; whoever took it and brings them in is paid by
// the courthouse - `alive` (detained or cuffed), `dead` otherwise. All of it the owner's to tune.
//   tiers     name; alive / dead $; w: how often a new posting is of this tier (of the weights' sum) - the Bounty
//             Hunter XP for one brought in alive is rules-titles.js TITLE_XP.fugitive, none over a shift's cap;
//             hp: their health against anyone else's; gun: what they carry; spotPx: how near a hunter they notice;
//             windS: how long they run before they are winded; plan: what they do when found - run / hide / car /
//             fight, by weight; yieldHp: with a gun on them they give up under this share of their health (1: at once)
//   dayMost   a player's fugitive pay a day in full; what is over it pays overK of its worth (the title's XP,
//             trials and jobs go on as ever) - the day turns with the city's goals (goals.js dayKey)
//   Guard rail (docs/HEISTS-AND-MISSIONS-PLAN.md part 8): an hour of it is to pay at most about twice the best honest
//   shift's hour ($2,700: rules-shifts.js). A hunt is the trip, the search and the chase - about 6 a good hour; at
//   the mix the board comes to (never ordinary ones only: about 57 / 38 / 5 in a hundred) one brought in alive
//   averages $1,340, so the day's ceiling is what holds the hour: $5,000 - about $5,800 in the day's first hour at
//   six an hour (2.1 shifts), $2,000 an hour after it.
export const FUGITIVE = {
  posts: 3,             // out at once, for the whole server
  replaceS: 300,        // a closed posting's place is filled this long after
  standS: 2700,         // one nobody is hunting stands this long, then makes way for another
  dayMost: 5000, overK: 0.25,
  aliveSam: 5,          // Samaritan points for one brought in alive (as BOUNTY_ALIVE_SAM)
  copPts: 15,           // police XP for an officer on duty who brings one in that they took (as a player's bounty: bounties.js)
  tiers: [
    { name: 'Ordinary', alive: 800, dead: 400, w: 70, hp: 1, gun: '', spotPx: 170, windS: 16, yieldHp: 1, plan: { run: 50, hide: 25, car: 15, fight: 10 } },
    { name: 'Dangerous', alive: 1800, dead: 900, w: 24, hp: 1.25, gun: 'pistol', spotPx: 210, windS: 24, yieldHp: 0.6, plan: { fight: 40, run: 25, car: 25, hide: 10 } },
    { name: 'Legendary', alive: 4000, dead: 2000, w: 6, hp: 1.6, gun: 'pistol', spotPx: 240, windS: 32, yieldHp: 0.45, plan: { fight: 55, car: 30, run: 15 } },
  ],
  guards: 2,            // a legendary one's bodyguards
  wakePx: 1100,         // a hunter on the posting this near the last-seen spot: the fugitive is there, in the flesh
  sleepPx: 1700, sleepS: 20,   // ...and gone again once every hunter has been this far off this long (never found: still there next time)
  losePx: 900, loseS: 60,      // found, then every hunter this far off for this long: they got away - last seen somewhere else
  driveLosePx: 1800, driveLoseS: 20,   // ...at the wheel of a car, this far off for this long is enough
  seenR: 300,           // the radar's ring round the last-seen spot before they are found (px)...
  pingR: 140,           // ...and round about where they are once they are there (as a player target's: bounties.js radar)
  yieldPx: 150, yieldS: 0.8,   // a gun on them this near, this long: hands up (by tier: tiers.yieldHp, or winded)
  upS: 14,              // hands stay up this long with nobody near to take them in - then they run again
  carPx: 520,           // a parked car this near is one to run for
};

// Spray & Go paint shops
export const PAINT_PRICE = 150;      // a new colour (no repairs)
export const PAINT_TIME_S = 3.5;     // shutter down this long while they spray

// Homes
export const HIDE_TIME_S = 2.5;      // standing at your own front door this long gets you inside (move = cancel)
export const SPAWN_PROTECT_S = 2;    // after spawning or stepping out of a home: you can move, but can't shoot or be hurt

// Police stations
export { POLICE_ARMORY } from './rules-page.js';   // department weapons in the HQ armory

// Out on the water
export const GANG_JOIN_FEE = 500;                       // Syndicate initiation (at any gang HQ) - opens the Smuggler's Rock compound
export const POACH_PAY = { turtle: 900, dolphin: 1300 }; // illegal hauls sold at the Smuggler's Den (a felony if anyone sees the netting)
export const NET_TIME_S = 4;                            // hold your boat still over the spot this long to haul the catch in
export const DEEPSEA_CATCH = 3;                         // offshore fish a deep-sea charter asks for
export const DEEPSEA_PAY = 500;                         // charter bonus on top of selling the fish
// Fishing (server/systems/fishing.js; the fish, rods and baits: shared/fish.js)
export const FISHING = {
  creel: 30,          // fish your cooler holds (sell them at a fish market, a bait shop or a charter desk)
  baitShopCut: 0.9,   // what a bait shop or a charter desk pays of the fish market's price
  maxS: 300,          // a line out this long (s) is reeled in
};

// Mini-games (soccer pitch, beach volleyball)
export const MATCH_COUNTDOWN_S = 5;   // once two or more players are on the pitch / court
export const SOCCER_GOALS = 3;        // first to this many goals (or most after SOCCER_MATCH_S)
export const SOCCER_MATCH_S = 180;
export const VOLLEY_POINTS = 5;       // first to this many points
export const MATCH_PRIZE = 100;       // each winner, paid to the bank

// Quitting an activity (the owner, 11-12: golf's waypoint stayed on screen after walking away - server/systems/activityquit.js).
// The phone's Jobs app (the tracker line tapped opens it) quits whatever is in the tracker. Walking off the course, the
// alley, the court or the pitch: a warning line counting down awayS, then the activity ends; getting in a vehicle ends it
// at once. Logged off (the connection gone) this long: ended quietly.
export const QUIT = {
  awayS: 8,           // out of the venue this long (s) and the activity's over - the warning counts it down
  coursePadPx: 64,    // golf: the course's own area, this much past its edge, is still the course
};

// Store robberies
export const ROB_WARMUP_S = 1.5;          // gun on the clerk this long before the money starts coming
export const ROB_TOSS_S = 0.8;            // the clerk throws another wad of cash this often
export const ROB_TAKE = { convenience: 25, gasstation: 25, bank: 120, default: 35 }; // per toss (it creeps up the longer you stay)
export const ROB_ALARM_S = [10, 15, 20];  // the silent alarm trips after one of these (you never know which)
export const ROB_RESPONSE_S = [10, 15];   // squad cars arrive this long after the alarm
export const ROB_SQUADS = { bank: 3, default: 2 };   // ...this many of them (3 everywhere until 12-14: "that big of a police turnout so fast")
export const ROB_ALARM_STARS = 1;         // wanted level the alarm puts you on (then it grows: Robberies v2 below)

// Robberies v2 (server/systems/robbery.js, hotmoney.js, standoff.js; the owner's notes, task #323)
// Hot money: what a robbery takes goes into a bag you carry, apart from your cash - no good in the shops. Clean it by
// banking it at an ATM or a bank once you're HOT_FAR_PX from where you stole it (and not wanted), by stashing it at any
// home you own, or by selling it to a fence for clean cash less a cut (a pawn shop takes a bigger one).
export const HOT_FAR_PX = 2400;
// Sending money to another player (the owner, 12-17: "Let's add a way for players to send money to other player"): at a
// bank's teller or an ATM, from your bank to theirs - a player in town now; these amounts; at most dayCap a real day
// (UTC) sent by one player, so a stolen or a cheating account can't empty itself into another in a minute.
export const SEND_MONEY = { amounts: [100, 500, 1000, 5000, 10000, 25000], dayCap: 50000 };
export const HOT_FENCE_CUT = 0.25;
export const HOT_PAWN_CUT = 0.4;
// Limited tills: what a business has in the register ($), by kind, times the district's wealth (ROB_TILL_TIER, which
// also scales each wad the clerk throws). An emptied till fills back up over ROB_REFILL_S.
export const ROB_TILL = { convenience: 400, gasstation: 450, coffee: 300, tackle: 500, fishmarket: 500, grocery: 600, pharmacy: 800, hardware: 800, clothing: 900, sports: 900, pawn: 1200, club: 1200, gunshop: 1500, fence: 2000, bank: 5000, default: 600 };
export const ROB_TILL_TIER = { lux: 1.6, suburb: 1.2, mid: 1, rural: 0.9, wild: 0.8, neon: 1.1, industrial: 0.8, low: 0.7, red: 0.8, rough: 0.6 };
export const ROB_REFILL_S = 900;
// Heat that grows: once the police are called (a witness or a camera saw it, or the silent alarm) you're on 1 star
// (ROB_CALLED_HEAT; stars: STAR_HEAT) - then for as long as it goes on, heat rises ROB_HEAT_S a second
// and ROB_HEAT_PER_100 for every $100 taken, times the kind of place and the district's wealth. A corner store in a rough
// part of town stays minor if you're quick; a bank in a rich one is a huge crime in seconds.
export const ROB_CALLED_HEAT = STAR_HEAT[1] + 2;   // (the first star's heat and a little: 12 while a star was 10)
export const ROB_HEAT_S = 2;
export const ROB_HEAT_PER_100 = 1.5;
export const ROB_HEAT_KIND = { convenience: 0.6, gasstation: 0.6, coffee: 0.6, tackle: 0.7, fishmarket: 0.7, bank: 2, default: 1 };
export const ROB_HEAT_TIER = { lux: 1.5, suburb: 1.2, mid: 1, rural: 0.8, wild: 0.8, neon: 0.9, industrial: 0.8, low: 0.7, red: 0.7, rough: 0.6 };
// The police standoff (server/systems/standoff.js): a suspect holed up in the place they robbed. The cars park round the
// building, the crews take cover behind them and round the walls; after STANDOFF_S (or once STANDOFF_READY officers are
// in position) some go in, one a car staying in cover. Out of sight STANDOFF_LOST_S and it's over.
export const STANDOFF_S = 20;
export const STANDOFF_READY = 3;
export const STANDOFF_LOST_S = 25;
// The stand-off's voice (server/systems/standoff.js; docs/NPC-LIFE-PLAN.md idea 3, built 12-24): out of their cars a
// loudhailer says who they are; once they are ready (STANDOFF_READY in place, or countS short of STANDOFF_S) the count
// is said aloud - countS seconds, called again at each of `calls` - and only at its end do they go in. It is the
// suspect's last chance to give themselves up (giveup.js: hands empty, standing still - GIVEUP.stars or under).
export const STANDOFF_VOICE = { countS: 10, calls: [5] };
// Witnesses point (server/systems/witness.js; docs/NPC-LIFE-PLAN.md "Claude's own additions" 2, 12-24): once the police
// have lost sight of you (afterS - the three seconds the search starts at), whoever on the street sees you go - on foot,
// within sawPx, a clear line; the first `crowd` of a crowd - remembers where for keepS (max of them at once). An officer
// who comes within askPx of one asks - one question every againS - and answerS later that person turns, points for
// pointS and says so: the search moves to where they saw you, a circle of searchR (a sighting's is 60). A place within
// minPx of where the police already look is no news. Not a sighting: your time lying low is not touched.
export const WITNESS = { afterS: 3, lookS: 0.5, sawPx: 260, crowd: 8, keepS: 30, max: 6, askPx: 150, answerS: 0.8, pointS: 2.2, againS: 6, searchR: 90, minPx: 90 };
export const ROB_SCENE_S = 180;          // the police treat the place as the scene of the robbery this long after it
// A tough one behind the counter (react.js temper: more of them in the rough parts of town; the owner, 12-23: "maybe they
// pull a bat out and threaten you and chase after you swinging"): this share of the tough do not put their hands up - a
// bat from under the counter, a word, threatS to think again, and then round the counter at you for chaseS. Nothing goes
// in the bag. Not a bank's teller.
export const ROB_BAT = { share: 0.4, threatS: 1.5, chaseS: 12 };   // (about one clerk in five in the rough parts of town, one in fifteen elsewhere)

// Trains
export const TRAIN_HEADWAY_S = 60;       // a train pulls into each station about this often (the fleet size follows from the loop's run time)
export const TRAIN_LOOP_HEADWAY_S = 120; // World v3's loops: a train into each station about this often (the owner, 10-16: "one every 1-2 minutes")
export const TRAIN_LOOP_MAX = 10;        // ...but no more than this many trains to a loop
export const TRAIN_HOLD_MAX_S = 75;      // a train close behind the one before waits at a platform at most this long, to space out
export const TRAIN_SPEED = 560;          // cruising speed (px/s) - as quick as a fast car; nothing stops it, nothing damages it
export const TRAIN_ACCEL = 85;           // pulling away (px/s^2) - eased in and out, no lurch
export const TRAIN_BRAKE = 115;          // braking into a station
export const TRAIN_DWELL_S = 8;          // stop at each station this long
export const TRAIN_DRAG_EXPLODE_S = 3.5; // a vehicle shoved along in front of the engine this long blows up
export const CROSSING_WARN_PX = 2600;    // crossing gates come down when a train is this close
export const MAIL_WARN_S = 4;            // mail-car guards order you out this long before they open fire (they shout a warning at the door first)
export const GUARD_DRAW_S = 1;           // a guard who turns on you (you shot at them, or cracked the box) takes this long to draw and fire
export const TRAIN_JOB_PAY = 3000;       // the mail-car strongbox, fenced
export const STRONGBOX_CRACK_S = 5;      // stay on the mail car this long to crack it
export const TRAIN_ALARM_STARS = 3;      // crack it in town (off the Dry Creek run) and the alarm bell puts you here
// Buses (server/systems/transit.js): free, like the trains and the ferries
export const BUS_DWELL_S = 7;              // a bus waits at each stop this long with its doors open
// Ferries (server/systems/ferries.js): free, on foot or with a car (the user, 2026-10-08: no fares on the buses, the
// ferries, the trains and the subway)
export const FERRY_DWELL_S = 20;           // a ferry lies at each pier this long
// Taxis (server/systems/transit.js)
export const TAXI_FLAG = 5;                // the meter starts at this...
export const TAXI_PER_KM = 30;             // ...and runs this much a kilometre driven (1 m = a tile); paid getting out
export const TAXI_WAIT_S = 60;             // a taxi you hailed or called waits this long at the kerb for you
export const TAXI_REFUSE_STARS = 2;        // no taxi stops for anyone this wanted
// the Transit app's rideshare tiers (the owner, 10-06): the meter times `fare`; the car; the Ultra Saver drives flat out
// once you're in (reckless px/s: it may well crash - then the ride's on them)
export const RIDESHARE = {
  premium: { name: 'Cruise Black', fare: 2.2, model: 'sedan', paint: 3, note: 'a black sedan and a smooth ride - 2.2x the fare' },
  std: { name: 'Taxi', fare: 1, note: `the meter: $${TAXI_FLAG} + $${TAXI_PER_KM} a km, paid when you get out - or hail one going by` },
  saver: { name: 'Ultra Saver', fare: 0.45, model: 'compact', paint: 11, reckless: 420, note: 'under half the fare. Your driver is in a hurry' },
};
export const HIGHWAY_SPEED = 560;          // traffic cruising speed up on the ring highway (px/s)
export { BARRIER_BREAK_SPEED } from './rules-base.js';    // ram a highway barrier this fast (px/s, straight into it) and it gives way
export const BARRIER_REPAIR_S = 300;       // the road crew puts a smashed barrier back after this long (when nobody's looking)

// Boats
export const BOAT_RENTAL_S = 300;          // a hired boat or jet ski is yours this long; bring it back to any rental dock
export const BOAT_RENTAL_GRACE_S = 45;     // overdue this long and the hire company reports it stolen
export const BOAT_RENTAL_PRICE = { jetski: 120, dinghy: 150, speedboat: 350, rowboat: 40, kayak: 30, rib: 300, pontoon: 280, sailboat: 260 }; // per hire (the rowboat and the kayak: Silver Thread Lake's hire, the Redwood River run)

// Police gear
export const SPIKE_STRIP_S = 45;           // a deployed spike strip stays across the road this long (one per officer)

// Money
export const ATM_DEPOSIT_PX = 48;          // an ATM's reach (it used to bank your cash on its own this close: now its pop-up does - economy.js)

// Gear
// Skateboarding, part 1 (the owner, 2026-10-17; server/systems/skate.js; the board's physics: shared/physics.js BOARD):
// the board's price at a skate shop, a sports shop or a surf shop; a bail - thrown off into a wall, a post or a car, or off
// a fall - hurts this much at bailHit speed and up to the most at full speed, and you're down this long
import { DRILL_PRICE } from './rules-base.js';
export { DRILL_PRICE };
export { SKATEBOARD_PRICE, SURFBOARD_PRICE, PARACHUTE_PRICE, HORSE } from './rules-base.js';   // (the numbers: shared/rules-base.js)
export const BAIL = { hurt: 6, hurtMax: 18, downS: 1.1, roughS: 0.35 };   // (roughS: rolling onto grass or dirt this long and you step off)
// Rides you own and carry (the owner, 11-03: "things you find, keep or carry, and lose, not something you can just equip
// and go faster on" - server/systems/gear.js, skate.js, surf.js). A skate park's rack board is borrowed: ridden more than
// borrowPad tiles past the park's edge it goes back on its rack. A board of your own wears with each bail - wear, and up
// to hard more for a bail at full speed into a wall - and snaps at 1: gone until you buy another (in a skate session a
// fresh one lands where it stopped instead); past warnAt you're told it's cracking. A surfboard you set down stays
// surfLieS s, then goes home (once nobody's looking): take it out at home or at a surf shop.
export const RIDE_GEAR = { borrowPad: 3, wear: 0.1, hard: 0.25, warnAt: 0.6, surfLieS: 180 };   // (a full-speed wall: 0.35 - the third snaps it; a trick's bail about 0.16; knocked off 0.1)
export { ROLLERBLADES_PRICE, SURF_PADDLE } from './rules-base.js';   // (rollerblades' price; a surfboard's paddle, px/s)
// Rollerblades (gear.js): worn, not ridden - put on or taken off sitting on a bench (reach px from it) for laceS s (the
// stick gets you up). On them you glide at speedMul times the walk-to-run curve (full stick ~200 px/s: quicker than
// walking, slower than a board's 270) with no sprint and no getting into a vehicle; on grass, dirt or sand you clump
// along at roughMul, and rolling onto it faster than fallV px/s you go down for fallS s.
export const BLADES = { laceS: 3, reach: 40, speedMul: 1.12, roughMul: 0.34, fallV: 70, fallS: 1.2 };
// Skateboarding's score (server/systems/skate.js): a combo banked after comboGap s rolling on is its points x its tricks
// (a trick again in the same combo: half); perS - a grind, grab, manual by the second; the special meter full at
// specialPts: specialS s of tricks worth specialMul, till you bail; the gaps' points (shared/skate.js)
export const SKATE_SCORE = { comboGap: 0.6, specialPts: 2500, specialMul: 3, specialS: 25, perS: { grind: 120, grab: 150, manual: 100 },
  gaps: { kicker: 250, pyramid: 150, vert: 200, street: 300, streetPer: 100 }, kickerTiles: 5, streetRoads: 3 };
// A shopping cart's crash (server vehicles.js cartCrash): from hit px/s the one in the basket is thrown, the driver at
// driverP's chance (sure from hard, and when two loaded carts meet head on); hurt: the landing's, from hit to hard
export const CART = { hit: 70, hard: 230, driverP: 0.55, hurt: [3, 14] };
// a session at a skate spot: s seconds, each goal pays goalPay
export const SKATE_SESSION = { s: 120, goalPay: 40, goals: [['bank', 3000, 'Bank a 3,000-point combo'], ['tricks', 5, 'Land a 5-trick combo'], ['gap', 1, 'Hit a gap'], ['score', 15000, 'Score 15,000']] };
export { FLASHLIGHT_PRICE } from './rules-base.js';        // hardware stores, corner stores and gas stations; it goes in your inventory and never wears out

// Lost pets (server/systems/pets.js)
export const PET_EVERY_S = 480;            // about how often one goes missing near a player
export const PET_MAX_LOST = 3;             // at most this many at once
export const PET_LOST_PX = [900, 2200];    // its last-seen area this far from home
export const PET_AREA_R = 320;             // ...this big
export const PET_POSTERS = 4;
export const PET_LOST_S = 1800;            // not home by then: it finds its own way back
export const PET_REWARD = { base: 300, perM: 8, max: 1200 };   // + perM a metre from where you found it to its door
export const PET_SAMARITAN = 12;

// Nightclubs (server/systems/nightclubs.js, task #432): open from dusk; at the end of the night the music stops, the
// dancers walk out and the line breaks up, and the shutter comes down once the floor's empty
export const CLUB_CLOSE_MAX_S = 45;        // the shutter comes down at the latest this long after the music stops
export const CLUB_DANCERS = 6;             // people on the dance floor at most (while a player is near)
export const CLUB_LINE = 5;                // people waiting in line outside, at most
export const CLUB_ADMIT_S = [14, 26];      // the bouncer lets the next one in about this often (once it's full, one heads home)
// ...the dancing (task #394): the floor fills up through the night - more at the busiest clubs - to its peak (PEAK_H: from
// 23:00 to half past two), when the hot clubs (the top third) keep a line out the door and now and then the whole floor jumps
export const CLUB_DANCERS_MAX = 16;        // on the floor at the busiest club at its peak (CLUB_DANCERS at the quietest's)
export const CLUB_PEAK_H = [23, 2.5];      // the peak of the night (clock hours)
export const CLUB_MOVE_S = [8, 22];        // a dancer changes moves about this often
export const CLUB_COUPLE_P = 0.25;         // ...and then pairs up with someone for a slow dance or the salsa this often
export const CLUB_DROP_S = [10, [40, 80]]; // at the peak the floor jumps this long, about this often
// ...and its bouncers, one or two at the door: hurt a patron (dancing, in the line, inside) or one of them and they come
// for you - with their fists, but built like brutes
export const BOUNCER_HP = 280;             // a bouncer's health (a brute's build)
export const BOUNCER_STR = 1.7;            // the weight of his punches: x the fists' damage and shove (a brute's is 1.6)
export const BOUNCER_FIGHT_S = 30;         // they're after whoever did it this long...
export const BOUNCER_CHASE_PX = 560;       // ...but go no further than this from their door

// Little happenings round the players (server/systems/happenings.js): a street fight, someone collapsing, a dropped wallet
// Street talk (server/systems/streettalk.js): two passers-by stop and talk near a player about every everyS (max at
// once, more with more players out); the two within pair px of each other, within nearPx of the player. What they talk
// of: a player wanted at wantedStars or more within wantedPx, the feed's news of the last newsS, a player with knownSam
// Samaritan points, a place within placePx. A street personality's word in passing: one about every barkS to a player
// on foot within barkPx, the same person again after barkAgainS.
export const TALK = { everyS: 50, max: 3, nearPx: 420, pair: [14, 62], wantedStars: 2, wantedPx: 340, newsS: 300, knownSam: 40, placePx: 800, barkS: 40, barkPx: 150, barkAgainS: 75 };
export const HAPPEN_EVERY_S = 150;         // roughly how often one happens somewhere near someone in town
// The calm streets (the owner, 10-22): server events.js roughAt, busyNear
export const CALM_STREETS = { fightShare: 0.2, snatchShare: 0.5, incidents: 2, incidentPx: 900 };
// No knots of walkers (the owner, 11-12: eight people on one stretch of Coral Cay's jungle trail): the passers-by round a
// player at most this many within r px - on the pavements and plazas `town` x the place's crowd (downtown's busier),
// out on trails, grass and sand `open`; the rest are sent off another way and drift no closer for a while (npc.js spread)
export const CROWD_CAP = { r: 320, town: 9, open: 3, offS: 40 };
// A filling station's pumps go up (server props.js; the owner, 11-12): rammed hard, shot `shots` times or caught in a
// blast, a pump blows `delay` s later - a fuel blast of r px and dmg (big: its size class, shared/explosions.js) that sets
// off the pumps round it in turn (at most `chain` in a station's go). The wreck stands till the tidy-up crew has a new
// one in, `respawnS` s on and only with nobody within `seePx` (out of everyone's view).
export const FUEL_PUMP = { shots: 6, delay: 0.45, r: 150, dmg: 85, big: 2, chain: 8, chainS: 6, respawnS: 420, seePx: 1400 };
export const FIGHT_BREAKUP_SAMARITAN = 4;  // breaking up a street fight
export const FAINT_HELP_REWARD = 40;       // helping someone who collapsed back on their feet (cash, from them)...
export const FAINT_HELP_SAMARITAN = 6;     // ...and the Samaritan points
export const FAINT_HELP_HOLD_S = 1.5;      // hold ACT this long to help them up
export const FAINT_EMS_S = 30;             // left lying this long: an ambulance is called
export const WALLET_TIP = [40, 90];        // handing a dropped wallet back: their thank-you
export const WALLET_SAMARITAN = 8;

// Getting unstuck
export const UNSTUCK_S = 5;                // stand still this long and you're moved to the nearest open ground
export const UNSTUCK_CALM_S = 20;          // ...only when you haven't fought, shot or been hurt for this long, and aren't wanted

// The city's people (server/systems/personas.js): a coin for the busker
export const BUSKER_TIP = 2;               // $ a coin in the guitar case
export const BUSKER_SAMARITAN = 1;         // ...and the Samaritan credit for it
export const BUSKER_EVERY_S = 90;          // once per busker in this long
// What someone sat on a street bench has in their hands (the owner, 12-23 23:09: "sitting on benches reading newspapers
// or on their phones"): of ten, so many read a newspaper, text on a phone, are on a call - the rest sit with empty
// hands. `after`: of those with empty hands, how many take their phone out as they get up and walk on - half, as
// everyone off a bench did before (the ones who sat with a phone or a call walk on with it; a newspaper is folded
// away): about half of all walk off with a phone out. server/systems/personas.js sitWith.
export const SEATED = { paper: 0.3, phone: 0.25, call: 0.1, after: 0.5 };

// Biker clubs (server/systems/bikers.js, task #366): three clubs of five at the Rusty Spur roadhouse
export const CLUB_SIZE = 5;                // members in each club
export const CLUB_RIDE_EVERY_S = [150, 300]; // how often a club rides out from the Rusty Spur (two by two, there and back)
export const CLUB_RIDE_MAX_S = 240;        // ...and turns for home after this long out
export const CLUB_FIGHT_PX = 900;          // hurt one member and every member this close comes for you
export const CLUB_GRUDGE_S = 180;          // ...and the club stays after you this long
// ...not all at once (the owner, 11-17 13:38: "stagger it - the first patrons come out and yell, then fight; others join a
// few at a time"): the one you hurt and the nearest `first` straight in; the rest come out to you shouting and join
// `per` at a time, the first of them after yellS, the next waveS later each (bikers.js clubAttacked)
export const CLUB_JOIN = { first: 2, per: 2, yellS: 1.6, waveS: 2.2, standPx: 90 };
export const BIKE_THIEF_EVERY_S = [240, 420]; // how often someone tries to ride off on a club bike outside the Spur (a player near)
export const BIKE_THIEF_REWARD = 150;      // stop the thief and the club pays you this (cash)...
export const BIKE_THIEF_RESPECT = 6;       // ...and the Samaritan points

// Clothes to buy (task #364: shared/wardrobe.js, server/systems/looks.js): the stores sell the catalogue's pieces
// (shared/look.js PIECES) at its prices times this, times the store's own markup (the uptown boutique asks more,
// thrift and vintage less, the fence a lot more)
export const CLOTHES_PRICE_K = 1;
export const STARTER_BASICS = ['Plain tee', 'Jeans', 'Sneakers'];
// the starter wardrobe: everyday pieces everyone can wear from day one, on top of what they own (the owner, 11-17: plenty
// to make a look you like at the start; the stand-out pieces are what you work toward - shared/wardrobe.js owns)
export const STARTER_WARDROBE = ['Plain tee', 'Graphic tee', 'Long-sleeve tee', 'Tank top', 'Hoodie', 'Flannel shirt', 'Blouse', 'Crop top',
  'Jeans', 'Black jeans', 'Chinos', 'Joggers', 'Shorts', 'Skirt', 'Leggings', 'Sundress',
  'Sneakers', 'Skate shoes', 'Slip-ons', 'Sandals', 'Ballet flats',
  'Zip hoodie', 'Denim jacket', 'Baseball cap', 'Beanie', 'Sunglasses',
  'Boxers', 'Briefs', 'Boxer briefs', 'Undershirt and boxers', 'Tank and briefs', 'Bra and briefs', 'Sports bra and shorts', 'Crew socks'];   // (the underwear basics: the owner, 11-19; a pair of socks)   // what every player owns from the start (with the starting look's pieces)
// the barbershop and the hair salon (ST3): what each change costs; the salon charges SALON_K times as much
export const BARBER_PRICES = { cut: 15, colour: 25, beard: 12, moustache: 8 };
export const SALON_K = 2;

// Hit by a car (task #361: server/systems/carhits.js): besides being knocked flying, a car can go right over you
// (run over: under it, left lying face down or on your back) or scoop you up onto its hood for a ride
export const RUNOVER_LIE_S = 3.5;          // run over: lying there about this long (critically hurt)...
export const RUNOVER_LEFT = 0.14;          // ...on about this much of your health, slow - fast, or under a truck, it can kill
export const HOOD_RIDE_S = [0.5, 2];       // onto the hood: riding it this long at most, unless it brakes or turns hard (or you roll off: move)
export const HOOD_MAX_SPEED = 380;         // ...only below this closing speed (px/s); faster, you go flying

// The tow service (server/systems/tow.js, task #314)
export const TOW_WRECK_S = 25;            // a burnt-out wreck is towed away after this long (s)
export const TOW_STUCK_S = 60;            // an NPC car broken down or jammed in a lane this long gets the tow truck
export const TOW_HOPELESS_S = 20;         // ...one whose driver gave up (wedged again and again: traffic.js parkIt) this long - it won't move by itself
// ...and one LEFT FOR GOOD IN A JUNCTION'S BOX (12-25): nobody in it and no driver's mind - its driver dead, taken in or
// walked off (traffic.js update, slips.js finish). It will not move by itself and nothing gets round it there: every
// way in waits. On twelve seeds of the junction test a compact left like that held all four ways 108 s and a
// motorbike 78 s - the truck was not called for a minute, and for a bike never. Stood this long: the truck, for a bike too.
export const TOW_BOX_S = 3;
export const TOW_IDLE_S = 300;            // a car a player drove: only once left in a lane, untouched by any player this long
// ...and a PLAYER'S vehicle left standing in a junction's box, in the way (the owner, 12-25 13:21, to "tow it sooner
// when it is blocking a junction, say after a minute?": "agreed, a minute"): untouched this long - a motorbike too. Left
// there for nine minutes on the junction test, the four-way ran at about three quarters with the cars going round it and
// jammed for a minute or more in 2 runs of 10. Its owner is told TOW_BOX_WARN_S in (once, each time they leave it).
export const TOW_BOX_LEFT_S = 60;
export const TOW_BOX_WARN_S = 20;
export const TOW_FEE = 150;               // your own car towed back to your garage: from your bank

// ---- Lights to carry (task #359: shared/lights.js, server/systems/lights.js) ----------------------------------------
export { LIGHT_PRICES } from './rules-base.js';   // (the numbers: shared/rules-base.js)
export { BATTERY_S } from './rules-page.js';   // a set of batteries: half an hour switched on (a light lasts a little more or less by its kind)
export { FLARE_S } from './rules-page.js';   // a road flare burns about a minute
export { GLOWSTICK_S } from './rules-page.js';   // a glow stick glows a few minutes
export const GROUND_LIGHTS_MAX = 10;       // lights one player has set down at once (the oldest goes out)
export const HARDHAT_GUARD = 0.4;          // a hard hat takes this share off the hurt of a falling tree or rock
// ---- Felling trees (task #358: shared/felling.js, server/systems/felling.js) ----------------------------------------
export { FELL_TOOL_PRICES } from './rules-base.js';   // (the numbers: shared/rules-base.js)
export const CHAINSAW_FUEL_S = 240;        // a tank of fuel: four minutes of cutting (a can of fuel fills it again)
export const TREE_REGROW_S = 1500;         // a felled tree grows back after about 25 minutes...
export const TREE_REGROW_NEAR = 900;       // ...when no player is within this many px of it
export const LOG_BUNDLE_PRICE = 45;        // what the hardware store and the lumber buyers pay for a bundle of logs
export const LOGS_LIFE_S = 1800;           // log bundles nobody touches are cleared away after this long
export const FELL_HEAT = 6;                // felling a tree in town or a park: vandalism (a little heat); in the wilds it's free

// ---- underground: the sewers, the cave, mining (server/systems/underground.js, shared/underground.js) ----------------
export const MANHOLE_REACH = 30;           // px: stand on a cover (over a sewer route) to climb down
export const LADDER_REACH = 34;            // px: at the foot of a ladder underground, to climb up
export const OUTFALL_REACH = 44;           // px: at the outfall's arch on the beach, or at the tunnel's end inside it (the sewers' network, 12-15)
export const DRAIN_REACH = 46;             // px: at a mine drain's grate down the sewer, or where it comes out in the cave
export const POLICE_FOLLOW_R = 520;        // px: officers on foot this close who saw you go down a manhole come down after you...
export const POLICE_FOLLOW_S = 2.5;        // ...this long after you (the next a little later)
export const POLICE_GIVE_UP_S = 40;        // down there, an officer who hasn't seen you this long climbs back up
export const ROCKFALL_WARN_S = 1.6;        // a cracked roof: a trickle of dust this long before the rock comes down...
export const ROCKFALL_DMG = 34;            // ...hurting anyone under it this much
export const ROCKFALL_R = 34;              // px
export const ROCKFALL_EVERY_S = [22, 50];  // s between falls at one spot (only while someone is near)
export const BATS_REST_S = 45;             // a roost that burst out settles again after this long
export const BEAR_WAKE_R = 260;            // px: the den bear wakes when you come this close
export const BEAR_BITE = 18;               // its bite...
export const BEAR_BITE_S = 1.3;            // ...this often while you stay
export const MINE_REACH = 44;              // px: face a vein this close to work it
export const VEIN_REGROW_S = 300;          // a worked-out vein grows back (somewhere near) after this long
// a cavern's old chests (the Redwood Caverns' - shared/world3-caves.js): open one close enough for what's in it - a few of
// these (each [item, least, most]), a little cash - and it fills again this long after (the next explorer's)
export const CHEST_REACH = 44;
export const CHEST_REFILL_S = 2700;
export const CHEST_LOOT = { items: [['doubloon', 1, 4], ['nugget', 0, 2], ['geode', 0, 2], ['amethystGeode', 0, 1], ['arrowhead', 0, 1]], cash: [40, 180] };
// a light someone left behind (notes 2): now and then on going into a cave (chance a visit) a lantern or a flashlight lies
// somewhere in its light (shared/caverns.js K.finds) for you to find - its batteries this share of full; reach: px
export const CAVE_FIND = { chance: 0.12, reach: 36, fuel: 0.35, items: ['lantern', 'flashlight'] };
// the way out of a cave (the owner, 11-06: "have the exit of the cave look like an exit"): px from the way out's passage
// (from just in from where you come in out to the mouth) to be offered it
export const CAVE_LEAVE_REACH = 56;
export { PICK_PRICES } from './rules-base.js';   // (the numbers: shared/rules-base.js)
export { ASSAY_PAYS } from './rules-base.js';             // the quarry's assay office pays this much over what a pawn shop does

// guarding (combat.js blocked): walk speed, front arc (rad); the plasma blade's deflection odds by angle (deflectChance);
// fire arrows: extra damage, to a vehicle (burning for vehBurnS), a campfire within lightPx catches
export const GUARD = { speed: 0.55, arc: 1.31, strikeS: 0.3 };   // strikeS: a blow from the guard drops it this long
export const PLASMA_DEFLECT = { front: 0.9, frontArc: 1.05, side: 0.3, sideArc: 1.92, idleArc: 1.21 };
export const FIRE_ARROW = { burn: 18, veh: 14, vehBurnS: 3, lightPx: 48 };
// The streets coming alive (server/systems/streetlife.js, the owner 2026-10-10): now and then, near someone out in town,
// a street race (at night), a police chase or an armored truck's run - one at a time, never the same twice running
export const STREET_EVERY_S = 300;        // something like this happens about this often (randomised a little)
export const STREET_RACE_COPS = 0.45;     // a street race a patrol car happens on (the police go after the racers)
export const ARMORED_ESCORT = 0.4;        // an armored truck with a squad car escorting it
export const ARMORED_UNLOCK_S = 3;        // hold ACT this long at the back of a stopped armored truck to get it open
export const ARMORED_ASSESS_S = [0.8, 1.6];   // an armored truck's guards, out of it, size things up this long (s) before they fire

// ---- Extraction payouts and the event calendar (docs/PROGRESSION.md "Extraction and scheduled events"; the server:
// server/systems/extract.js, server/systems/calendar.js) ----------------------------------------------------------------
// The valuable crates (an event's, an armored truck's, a bank vault's) pay only when they're delivered - CRATE_PAY by tier
// (1 wood, 2 steel, 3 iron, 4 carbon-gold) times where they go: a fence or the black market (`fence`, into the bank, the
// Criminal EXP a $xpPer), the bank vault for an honest hauler not wanted (`vault`, clean cash, vaultSam Samaritan), an
// officer or a licensed bounty hunter bringing a stolen one back to a bank or a police station (`recover`, recoverSam,
// an officer recoverPts service points), or your own home's stash (kept there, up to stashMax, to take out again). A
// crate lost on the way - in the water, blown up, left lying till it's cleared - is a payout lost. A carbon-gold crate on
// the move shows on every player's map (position only); steel and iron show to the players in the chunks round it (the
// net-culling's: their own and the eight about it).
export const CRATE_PAY = [0, 300, 1200, 3200, 8000];
export const EXTRACT = { fence: 1, vault: 0.7, recover: 0.8, xpPer: 100, vaultSam: 5, recoverSam: 20, recoverPts: 2, stashMax: 6, reach: 80 };
// The event calendar: each on a wall-clock schedule (so a restart keeps it): it starts every periodS seconds, offsetS
// past each period (from 1970-01-01 UTC), and runs up to durationS; on: built and running (the rest are listed, coming).
// A server that comes up inside an event's first graceS seconds still starts it; later than that it waits for the next.
export const EVENTS = [
  { id: 'armored', title: 'Armored truck run', periodS: 1800, offsetS: 600, durationS: 600, on: true },
  { id: 'dock', title: 'Dock shipment', periodS: 3600, offsetS: 2100, durationS: 900, on: true },
  { id: 'gangwar', title: 'Gang war', periodS: 28800, offsetS: 14400, durationS: 900, on: true },          // (3 a day: 04:00, 12:00, 20:00 UTC)
  { id: 'crackdown', title: 'District crackdown', periodS: 86400, offsetS: 61200, durationS: 3600, on: true },   // (17:00 UTC daily)
  { id: 'racenight', title: 'Street race night', periodS: 86400, offsetS: 3600, durationS: 1800, on: true },     // (01:00 UTC: evening in the Americas)
  { id: 'soccercup', title: 'Car soccer cup', periodS: 604800, offsetS: 237600, durationS: 3600, on: true },     // (Saturdays 18:00 UTC)
  { id: 'derby', title: 'Fishing derby', periodS: 21600, offsetS: 9000, durationS: 1200, on: true },           // (4 a day: 02:30, 08:30, 14:30, 20:30 UTC)
  { id: 'skatejam', title: 'Skate jam', periodS: 21600, offsetS: 19800, durationS: 600, on: true },            // (4 a day: 05:30, 11:30, 17:30, 23:30 UTC)
];
export const EVENT_GRACE_S = 90;
// The armored truck run: `gold` carbon-gold crates from one bank to another runPx apart by road (on the same land),
// its route clear of the new characters' arrival stations, used lots and steal alleys by ftuePx; `guards` guards with
// pistols, no one in the back and no squad car - one player can take it. Officers and licensed bounty hunters within
// guardPx of the truck for guardMinS of its run each get guardPay (an officer guardPts service points too) when it gets there.
export const ARMORED_EVENT = { gold: 2, guards: 2, runPx: [5000, 40000], ftuePx: 900, guardPx: 700, guardMinS: 45, guardPay: 900, guardPts: 2 };
// The dock shipment: a cargo ship unloads `steel` steel and `iron` iron crates on Port Westport's quay - first come,
// first served; the ones nobody takes are cleared away when it's over
export const DOCK_EVENT = { steel: 4, iron: 2 };
// The gang war (server/systems/calevents.js): two gangs - the Syndicate and one of the biker clubs (shared/clubs.js), the
// block's holder defending it - fight over a gang hideout's block (radius px round it) for the event's length. side
// members a side on the block from the start and reserve more each as they fall, only while a player is within nearPx
// (one more each every reinforceS, up to reserve waiting; nobody there: the result is the dice's, the holder favored by
// holdOdds). Walk up to a side's end of the block (joinPx
// of its rally point) to fight for it: each of the other side's members you take down pays killPay and killXp crime XP
// (and standKill standing with your side); your side winning pays winPay into the bank, winXp crime XP and standWin
// standing with it (the other gang: standLose). Officers on duty police it: an arrest on the block while it's on pays
// copXp times the police XP, and the war's fighters - downed or stunned - can be cuffed. The winner holds the block.
export const GANGWAR_EVENT = { radius: 560, side: 4, reserve: 6, reinforceS: 30, nearPx: 2400, joinPx: 170, killPay: 120, killXp: 6, standKill: 1, winPay: 1500, winXp: 60, standWin: 10, standLose: -5, copXp: 2, holdOdds: 0.6, ftuePx: 1200 };
// The district crackdown: for its hour the police double in one district (taken in turn): the units sent after a wanted
// player there doubled (units, at most extraUnits more), and up to beat more officers on foot about the players there;
// criminals pay more there - bail and the fines fee times, the heat heat times as fast - and officers on duty earn more:
// an arrest's cash copPay times, its police XP copXp times.
export const CRACKDOWN_EVENT = { units: 2, extraUnits: 2, beat: 4, beatPx: [500, 900], heat: 1.5, fee: 1.5, copPay: 1.5, copXp: 1.5 };
// Street race night: a chain of `races` street sprints, one every gapS from the start - the grid forms signupS before the
// off at a start line on the city streets (drive any car or bike into startR of it), checkpoint to checkpoint along the
// road route (cpR round each, one every cpEvery px; the course runPx long by road, ftuePx clear of the new characters'
// places) to the finish. The city's racers fill the grid to `grid` (at npcSpeed px/s, no faster than their car). Places
// score points; the pot - pot, plus perEntrant for each player entered in each race - goes to the night's top three by
// points (share; a city racer's share stays with the house). A race is called after maxS.
export const RACENIGHT_EVENT = { races: 3, gapS: 600, signupS: 150, grid: 6, startR: 240, cpR: 180, cpEvery: 1100, runPx: [4500, 9000], ftuePx: 900, lostPx: 2600, maxS: 300, npcSpeed: 600, pot: 2000, perEntrant: 500, share: [0.6, 0.3, 0.1], points: [10, 6, 4, 3, 2, 1] };
// The car soccer cup at the arena (Waves Arena: server/systems/carsoccer.js): your own run through a short bracket -
// win `rounds` matches in a row while it's on to lift the cup (a tie replays the round, a loss knocks you out). Each
// round won pays roundPay; the cup, prize into the bank and xp of your main career (toward the week's goal).
export const SOCCERCUP_EVENT = { rounds: 2, roundPay: 400, prize: 3000, xp: 80 };
// The fishing derby and the skate jam (server/systems/tourneys.js; DECISIONS "Life-sim ideas: ... fishing/skate
// tournaments", 11-03): open to everyone in town for the event's length, nothing to sign - `prizes` to the first three.
//   the derby: your best fish - how big it is for its kind (0-100) and rarePts for each step of rarity above common
//   the jam: your best single combo banked at a skate spot, minPts or more
export const DERBY_EVENT = { prizes: [600, 300, 150], rarePts: 15 };
export const SKATEJAM_EVENT = { prizes: [500, 250, 125], minPts: 1000 };

// Vehicle damage (task #402; the owner: "weapons damage vehicles (strong ones significantly); lightsabers destroy a
// vehicle in a few hits"). What a weapon does to a vehicle, as a multiple of what it does to a person (then divided by
// the vehicle's toughness, VEHICLE_TOUGH): a pistol plinks, a rifle or a shotgun blast tears into it - a sedan takes
// about 10 rifle rounds or 5 shotgun blasts to kill its engine; a sledgehammer dents it, fists barely scuff it.
export const VEHICLE_WEAPON = {
  fists: 0.1, bat: 0.5, knife: 0.15, crowbar: 0.7, sledge: 1.2, baton: 0.25, heavyflash: 0.35, sword: 0.4, katana: 0.45, huntknife: 0.15,
  pistol: 0.6, service: 0.6, spistol: 0.55, revolver: 0.9, smg: 0.5, passault: 0.9, rifle: 1.5, prifle: 1.5, varmint: 1.1, huntrifle: 1.6, psniper: 1.6,
  shotgun: 1.4, pshotgun: 1.4,
};
export const VEHICLE_WEAPON_DEFAULT = 0.6;
// The plasma blade cuts a vehicle in two: this many hits by kind (a heavy truck or a bus: heavy) and it's sliced through
// - the halves slide apart (slide px each, over slideS) with glowing edges, the engine dead, and it explodes boomS later.
export const PLASMA_CUT = { car: 3, heavy: 5, bike: 1, boat: 3, slide: 14, slideS: 0.7, boomS: 1.8 };
// a fight on a club's floor (server nightclubs.js dancerHurt)
export const CLUB_FIGHT = { near: 64, r: 260, backS: [3, 5], film: 0.6, filmS: [5, 9] };
// a weapon damaging someone else's vehicle (server law.js vehicleDamaged, npc.js onVehicleHit)
export const VANDAL_HEAT = 8;
export const VEH_CRIME = { repeatS: 5, fight: 1, stopPx: 120 };
// an NPC's guard, and showing anyone's (server combat.js npcGuard, players.js)
export const NPC_GUARD = { chance: { fists: 0.22, bat: 0.3, sword: 0.35, katana: 0.4, plasma: 0.45 }, temper: [0.5, 0.8], holdS: 0.7, coolS: 1.4, showS: 0.4 };
// Work trucks and the honest living (the owner, 2026-10-11; server jobs.js workTruck / returnTruck, homes.js storeVehicle):
// bring the company truck back to where it was issued once the job's done for WORK_TRUCK_RETURN ($), within returnR px,
// up to returnS seconds after the job ends (then it's the company's to collect); the job keeps it for you (never tidied
// away) and a garage won't keep one.
export const WORK_TRUCK_RETURN = 150;
export const WORK_TRUCK = { returnR: 240, returnS: 900, searchR: 1400, runway: 1.5 };   // (runway: vehicle lengths of open ground ahead of a job's vehicle where it's put - jobs.js workTruck; the owner, 11-25)
// A job's vehicle recalled (the owner, 2026-10-23: "Canceling a job should make you have to give up the vehicle like a
// helicopter"; server jobs.js recall): a job that ends undone - cancelled, quit, expired, lost - and a return window run
// out take back what the job issued. On the ground you're set down beside it outS seconds after (a moment to pull over);
// a boat once it's by a shore or a pier (and slower than slowPx px/s); an aircraft only once it's down on the ground -
// never in mid-air. Nobody aboard: it's gone goneS seconds later. remindS: how often you're told while it waits.
export const RECALL = { outS: 3, goneS: 4, slowPx: 70, remindS: 25 };
// Safety mode (server safety.js): the first act that would be a crime only warns; pressing again within confirmS does it
export { SAFETY_CONFIRM_S } from './rules-page.js';

// ---- fire on people (H58; the owner, 2026-10-11: "NPCs and players catch on fire if they are near an explosion or their
// vehicle blows up or they run into fire ... Rain makes the fire go out faster. Player characters: you want to roll on the
// ground to put yourself out, running around on fire makes you go out but a little slower, jumping in water puts you out
// immediately") - server/systems/burning.js. secs: how long a fire burns on someone who does nothing about it (s); dps:
// health it takes a second (a player's grit divides it); run: running about burns it out this many times faster than
// standing still, roll: a dive roll on the ground this many (two or three rolls and it's out), rain: the rain this many
// times faster again; blast: the chance a blast sets you alight at its heart (falling off to nothing at its edge);
// touch: the chance a second of brushing against something burning (a wreck, a campfire, someone alight) sets you alight;
// npc: what a burning NPC does - run (off, as far as they can), roll (run, then stop, drop and roll: out in rollS),
// fall (a few steps, then down, burning until they die: fallDps); near water (within waterPx) water of them run for it.
export const BURN = {
  secs: 9, dps: 6, run: 1.6, roll: 9, rain: 2.2, blast: 0.85, touch: 1.6, campPx: 20, vehPx: 12, pedPx: 18,
  npc: { run: 0.44, roll: 0.44, fall: 0.12 }, rollAfter: [1.2, 2.6], rollS: 2.4, fallAfter: [0.6, 1.4], fallDps: 14,
  water: 0.7, waterPx: 380, screamS: [1.6, 3.4],
  // a lit campfire takes campS seconds of standing in its flames (within campPx) before you go up; stepping out cools
  // it off campCool times as fast (the owner's notes 2, 10-24: "it should take a few seconds of standing in it")
  campS: 2.5, campCool: 2,
};
// ---- the tank (H58; the owner: "Add a tank you can drive and shoot and blow things up with, can spawn in debug"):
// the turret turns to the driver's aim at turretRate rad/s, independently of the hull; a shell every reload s, flying at
// speed px/s up to range px, then going up as a blast of r px doing dmg (shared/explosions.js sizes); small arms barely
// scratch it (armor: what a gun's damage to it is multiplied by - a blast or a shell does its full share).
export const TANK = { turretRate: 2.4, reload: 1.8, speed: 900, range: 900, r: 120, dmg: 95, armor: 0.06 };
// ---- the explosion tester (H58; the owner: "Maybe this debug should be an item you shoot or something you can trigger
// while in game so we can test explosions as rapidly as we had before"): a dev-only launcher (shared/items.js boomtest)
// whose shot sets off the kind picked (the reload key steps through them) where it lands - server/systems/boomtest.js
export const BOOM_TEST_KINDS = ['small', 'medium', 'big', 'ultra', 'car', 'launch', 'pieces', 'wheel', 'tanker', 'truck', 'fire'];
// ---- search and rescue pilot (H59; the owner, 2026-10-11: "search and rescue helicopter pilot job: patrol around and
// respond to calls of missing or hurt hikers out in nature spots, and you get a general idea where they may be but you
// gotta go out and search for them and retrieve them") - server/systems/sar.js. A shift of calls, one after another:
// firstS after signing on, then gapS after each; a call nobody answers in callS is dropped (the next one comes). Calls
// come from dist px from the base you signed on at - of draws spots drawn that near, the nearest (sar.js pick); the
// search circle is circleR px across the middle of it (the spot somewhere inside); within
// seeR px they see you - they wave and a smoke flare goes up. Landed within landR px of them they're helped aboard
// (boardS); the harness: hovering within reach px of them across, the cable pays out (payout px/s, while you hold Act)
// up to maxLen px - higher than that above them, or drifting faster than drift px/s, and it can't reach; clipped on,
// it winches in (winch px/s). A hurt patient has life s from the call (aboard it keeps running down; a hard landing
// takes hardLife s off it); lost or found dead the call pays nothing. Paid at a hospital's pad (the roof's or the
// yard's): base + perKm a km (1000 px) of the call's distance from the hospital, up to +fast (a fraction) for a quick
// rescue (the time against parS + a second per perKmS px), less hardCut a hard landing with someone aboard (down to
// minPay of it); samaritan points a rescue. (perKm 90 -> 18, 12-31: set for the small city; on World v3's distances a rescue paid
// $2,600 where its card said $990 at most, and an hour of them five times what any other honest work brings)
export const SAR = {
  firstS: 8, gapS: [25, 50], callS: 720, shiftS: 3600, dist: [1400, 24000], draws: 4, circleR: 900, seeR: 560, landR: 320, boardS: 3,
  hoist: { reach: 80, maxLen: 300, payout: 85, winch: 110, drift: 120 },
  life: [260, 380], hardLife: 40, base: 260, perKm: 18, fast: 0.6, parS: 120, perKmS: 70, hardCut: 0.25, minPay: 0.4, samaritan: 6,
};
// ---- charter pilot (H59; the owner: "Private helicopter pilot for rich billionaire customers flying around the world from
// location to location") - server/systems/charter.js. Bookings one after another (firstS after signing on, gapS after
// each; a customer waits waitS, picked up within pickupMax px of you if there's one, going at least minTrip px); land
// within landR px and they board (boardS); landed within destR px of the destination they step out. The fare: base +
// perKm a km (1000 px); the tip up to tip of the fare: none after a hard landing, less the more health the helicopter
// loses on the way (none at hurtHp), and the quicker the better (par: parS + a second per perKmS px).
// (perKm 70 -> 7 and nobody going further than maxTrip, 12-31: World v3 is ten times the small city these were set for - a flight
// across it paid $8,700 for three minutes where its card said $1,110 at most, twelve times any other honest work)
export const CHARTER = { firstS: 8, gapS: 20, shiftS: 3600, waitS: 600, pickupMax: 6000, minTrip: 3000, maxTrip: 60000, landR: 320, boardS: 3, destR: 240, base: 180, perKm: 7, tip: 0.5, hurtHp: 60, parS: 60, perKmS: 300 };
// ---- crop dusting (the owner, 2026-10-14: "the farm should have a small farm runway or two for crop dusters for the crop
// duster missions") - server/systems/dusting.js. The co-op's crop duster issued at the nearest farm strip; a contract is
// fields of the crop patches within range px of the strip (a patch: a cell of cell x cell tiles at least minCrop crops,
// looked at as subs x subs pieces). Airborne and no higher than alt px over the ground, at minSpd px/s or more, the spray
// goes down under the wing (swath: the share of the wingspan it covers); a patch is done when cover of its crop pieces
// have been sprayed - pay each, bonus for the lot. A field row of the farms' (farming.js) sprayed while sown grows boost
// of the way at once. contractS: the time for it; hurtHp: the plane's health you can lose and keep the bonus.
export const DUST = { fields: 3, range: 38000, cell: 24, subs: 4, minCrop: 0.45, alt: 150, minSpd: 300, swath: 0.85, cover: 0.75, pay: 140, bonus: 220, boost: 0.25, contractS: 1500, hurtHp: 60, spread: 3 };
// ---- the coast guard (H59; the owner: "Coastguard jobs: patrol in boats and helicopters to hunt down criminal activity on
// the water, usually smugglers or traffickers. Do search and rescue type missions too") - server/systems/coastguard.js.
// Calls firstS after signing on, gapS after each, from dist px off; smuggle: the share that are smugglers (the rest:
// someone overboard). Smugglers run run px along the coast at top px/s; within stopR px of them in a boat (a helicopter:
// stopHeliR px across, below stopAlt px) for stopS s and they heave to; board them from a boat within boardR px (a
// helicopter below boardAlt px, within boardR px); further than loseR px for loseS s and they're gone. The bust pays bust +
// cut of the cargo's value. Overboard: a search circle of circleR px, found within seeR px, a call nobody reaches in callS
// s goes to another boat; hauled aboard from a boat within reachBoat px; ashore (the boat slow within ashoreR px of dry
// land, the helicopter landed on dry ground) pays rescue, up to fast more for a quick one (par parS s). samaritan: points
// a call.
export const COAST = {
  firstS: 8, gapS: [20, 40], shiftS: 3600, dist: [1200, 4000], smuggle: 0.65,
  run: [2500, 5000], top: 470, stopR: 240, stopHeliR: 320, stopAlt: 320, stopS: 4, boardR: 180, boardAlt: 220, loseR: 5000, loseS: 25, bust: 300, cut: 0.07,
  circleR: 500, seeR: 600, callS: 600, reachBoat: 120, ashoreR: 110, rescue: 280, fast: 0.5, parS: 150, samaritan: 10,
};
// ---- gardening (H61; the owner, 2026-10-11: "Have we added farm jobs and gardening mechanics yet?") - server/systems/
// gardening.js. An owned home's yard has up to plots garden plots (found from the built map: the lot's open ground),
// worked within reach px. Seeds from the farm co-op's counter, the market or the hardware store; plant one at an empty
// plot, water it (or let the rain): a watering lasts waterDays in-game days (DAY_LOOP_S each) and a plant grows only
// while it's wet - ripe after its crop's days of wet growing. Dry wiltDays it wilts (water perks it up, but the prize is
// lost); dry dieDays it dies. Picked ripe: the crop's yield (eat one for its heal; the grocery and the co-op buy them at
// sell each); now and then (prize: the chance, rolled at planting) a prize one, worth prizeX times a plain one.
export { GARDEN } from './rules-base.js';   // (the numbers: shared/rules-base.js)
export { GARDEN_CROPS } from './rules-base.js';   // (the numbers: shared/rules-base.js)
// ---- farm work (H61) - server/systems/farming.js. The farms' fields in rows rowW px wide along their length, each
// going round stubble -> ploughed -> sown -> growing (growDays in-game days) -> ripe -> harvested (stubble again).
// Driving a tractor down a row does the job it needs - plough, sow or harvest - once cover of its length is done
// (its length in segs pieces). On the farm-work contract (the co-op's counter, the phone) each row pays pay[job], rows
// rows finish it (+bonus); it runs contractS s; the tractor's issued like a work truck (jobs.js workTruck). By hand at
// harvest time: on foot in a ripe row you pick the plants within handR px of you - a small patch, cut to stubble on
// every page, growing back after handRegrowS s (the orchard's PICK_REGROW_S) - never the row: a picked patch blocks
// another pick until you've moved handR px on. Every handPer patches fill a crate (a Produce Box worth handBox at the
// farm stand or the grocery). handMax: the patches a field keeps at once (the oldest grows back first).
export const FARM = { rowW: 64, segs: 10, cover: 0.8, growDays: 1, pay: { plough: 22, sow: 18, harvest: 30 }, rows: 8, bonus: 150, contractS: 1500, near: 1600, handPer: 3, handBox: 45, handR: 18, handRegrowS: PICK_REGROW_S, handMax: 160 };

// ---- inside your home (H62; the owner, 2026-10-11: "going inside your own house would be great to get going") -
// server/systems/homeinside.js, the plans in shared/homelayout.js. walk: your pace in there (px/s); reach: how near a thing
// (px) for the action button to use it; sleepS: a sleep (the screen goes dark while the night passes for you - and for the
// whole city when everyone online is asleep at home: the clock jumps to wakeH o'clock); showerS: a shower; showerHeal: the
// health it gives back (and it stops bleeding); eatS: between two bites at the fridge.
// (hintS: how long after you go in the prompt says "walk up to something to use it" - then nothing in the way of the
// rooms until you're by something to use; the owner, 10-16: the prompt stayed up on a phone and blocked the view)
// (cookN, cookS: a meal at home takes that many things from the fridge and that long at the stove - homeinside.js cook)
export const HOME_IN = { walk: 150, reach: 26, sleepS: 6, wakeH: 7, showerS: 3, showerHeal: 10, eatS: 0.6, hintS: 6, cookN: 3, cookS: 5, restHeal: 0.8 };   // (restHeal: health a second sat on the couch)

// A mortgage (H65; server/systems/mortgage.js): buy a home for a deposit (that share of its price) and the bank lends the
// rest, plus `rate` on top, paid back from your bank account in `days` equal payments - one each in-game day (DAY_LOOP_S)
// you're in the city. A payment your bank can't cover is missed; more than `miss` in a row and the bank takes the home
// back (what you paid is kept by the bank; your cars and your stash are yours). Selling a mortgaged home pays off what's
// owed first. `max`: homes on a mortgage at once.
export const MORTGAGE = { deposit: 0.2, rate: 0.1, days: 10, miss: 2, max: 3 };

// ---- money sinks (docs/PROGRESSION.md "Money sinks", progression build item 6). The rule: a sink should feel like care,
// never a tax - a typical day of play covers a modest lifestyle with some left over (the arithmetic: docs/DEVLOG.md,
// 2026-11-08). The season these numbers belong to: SEASON (n 0 = the public beta - its gift: COSMETICS.beta).
// Seasons (docs/PROGRESSION.md "Seasons, the beta gift and the wipe"; progression build item 7; server/systems/seasons.js).
// About `weeks` weeks each; a season ends only when the owner ends it (the admin command 'season' with end - never by
// itself), and the next one in SEASONS starts. Its end resets money, property, ranks and career XP, district reputation,
// the contacts' chains and goals (the progress-epoch reset: server/store.js resetProfile - accounts, names, looks, clothes
// and crews kept) and carries over the cosmetics, the top-of-ladder titles with their season, a season badge for each
// season played, and the skill levels x skillKeep (rounded down). The leaderboards (each career's by career XP, and the
// side boards from the records the game keeps) are worked out on the server every refreshS s, never per request; a career
// board's top `top` at the end get a gold plate for good ("S0 Top 10 Kingpin").
// A season: { n, name, theme (its name: one line in What's next), blurb, start / end (wall-clock dates, 'YYYY-MM-DD' UTC;
// end null: `weeks` weeks from when it started - except the beta's, which ends with the wipe before launch), beta (the
// public beta), mods }. mods: a few rule values changed for the season - { 'TABLE.key[.key]': x (a multiplier) |
// { set: v } }, applied on the server as the season starts (and at load), put back when it ends; they reach what's read
// when it's used, e.g. a "Gold Rush" season: mods: { 'CRATE_PAY.4': 1.5 } (carbon-gold crates pay half as much again).
export const SEASONS = [
  { n: 0, name: 'Season 0', theme: 'The public beta', blurb: 'Everything new and still changing. It ends with the wipe before launch - your cosmetics and a badge come with you.', start: '2026-11-08', end: null, beta: true, mods: {} },
  { n: 1, name: 'Season 1', theme: 'Grand Opening', blurb: 'The city opens its doors for good.', start: null, end: null, beta: false, mods: {} },
];
// the season now (the server sets it from what it keeps: seasons.js use) and the seasons' numbers
export const SEASON = { ...SEASONS[0], weeks: 10, skillKeep: 0.5, top: 10, refreshS: 300 };
// Property upkeep (server/systems/upkeep.js): every home and business you own costs a little a day - a home its price x
// homeRate, a business what you paid x bizRate (the food truck: none, it's a van), each at least min and at most max -
// charged from the bank when the wall-clock day turns (GOALS.resetUtcH: the goals' day), worked out from the days that have
// passed when you're next in the city (a day away is billed too, but at most backDays of them at once). What the bank can't
// cover waits (arrears, paid from the bank the moment it can, or in the Homes app); unpaid shabbyDays days the place looks
// shabby (the Homes app, the line on going in); unpaid repoDays days it's repossessed - only after a final warning by phone
// at least finalWarnH hours before, never while you're inside it: the city sells it and pays you repoBack of its price,
// less what's owed (a mortgage's debt too); its furniture goes into storage, to place in your next home.
export const UPKEEP = { homeRate: 0.003, bizRate: 0.0025, min: 20, max: 400, backDays: 7, shabbyDays: 3, repoDays: 7, finalWarnH: 12, repoBack: 0.5 };
// Vehicle insurance (server/systems/insurance.js): optional, a policy per owned vehicle bought once (its value x premium,
// at least minPremium) at a dealership, a marina, the used lots or in the phone's Homes app (Your vehicles). Insured, a
// wrecked or sunk vehicle comes back to your garage for a claim (value x fee, at least minFee, x (1 + perWreck for each claim
// in the last recentDays days), at most maxK times the base); an impounded one (towed: tow.js) for the tow fee (TOW_FEE).
// Paid from the bank; what it can't cover holds the vehicle at the insurer's yard until it's paid. Uninsured, it's gone -
// except the first time (goodwill: once per character, it's back for the claim). value: the model's list price (a used
// lot's beater: its lot price; anything else: noValue).
export const INSURANCE = { premium: 0.06, minPremium: 60, fee: 0.1, minFee: 50, perWreck: 0.5, recentDays: 7, maxK: 3, noValue: 2000 };
// Status and cosmetics (server/systems/cosmetics.js) - priced as goals, no combat power. A name color and a title plate by
// your name (the nameplate over your head), bought at any clothing store's style counter for cash or the weekly goals'
// cosmetic tokens (GOALS weekly: one a week). Kept through a season's wipe (cosmetics carry over: docs/PROGRESSION.md).
// colors: { id, name, hex, cash | tok }; plates: { id, t (the text), cash | tok | gift }, plus each career's ranks (a rank's
// title on your plate while you hold it; the top rank's for good, with its season); paint: a color of your choice at a Fresh
// Coat garage (shared/vehicles.js PAINTS) for cash or a token. beta: the gift of Season 0 (SEASON.beta) to every account
// that plays during it - the Season Zero jacket (shared/lookcore.js, a gift piece: never sold; it was the "Founding Citizen
// jacket" until 12-26: read as the supporters' Founder's Pack), the gold Beta plate (card: 1 - on the player's own card
// only, never over their name: the owner, 11-16) and the Season Zero title (worn over the name only if they choose).
export const COSMETICS = {
  colors: [
    { id: 'sky', name: 'Sky blue', hex: '#8fd3ff', cash: 2500 },
    { id: 'mint', name: 'Mint', hex: '#9df5c4', cash: 2500 },
    { id: 'coral', name: 'Coral', hex: '#ff9e86', cash: 3500 },
    { id: 'lilac', name: 'Lilac', hex: '#cdb4ff', cash: 3500 },
    { id: 'sun', name: 'Sunflower', hex: '#ffe066', cash: 5000 },
    { id: 'crimson', name: 'Crimson', hex: '#ff5a6a', tok: 1 },
    { id: 'emerald', name: 'Emerald', hex: '#3ee08f', tok: 1 },
    { id: 'violet', name: 'Neon violet', hex: '#c86bff', tok: 2 },
    { id: 'gold', name: 'Gold', hex: '#ffcc33', tok: 3 },
  ],
  plates: [
    { id: 'local', t: 'Local', cash: 2000 },
    { id: 'angler', t: 'Angler', cash: 4000 },
    { id: 'nightowl', t: 'Night Owl', cash: 5000 },
    { id: 'roadwarrior', t: 'Road Warrior', cash: 7500 },
    { id: 'highroller', t: 'High Roller', cash: 25000 },
    { id: 'grinder', t: 'Grinder', tok: 1 },
    { id: 'regular', t: 'Regular', tok: 2 },
    { id: 'legend', t: 'Legend', tok: 4 },
    { id: 'beta', t: 'Beta', gift: 'beta', gold: 1, card: 1 },
    // (the owner, 12-26: the beta's players get a reward of their own, not the supporters' Founder's Pack - "a few aesthetic
    // cosmetics and maybe a unique title (... a symbol near or above your name but nothing too visually distracting)": a
    // title to wear over the name if they choose, with its symbol - sym: eleven rows of eleven, as a title's, rules-titles.js)
    { id: 'seasonzero', t: 'Season Zero', gift: 'beta', gold: 1, sym: ['...#####...', '..#.....#..', '.#..###..#.', '#..#...#..#', '#..#...#..#', '#..#...#..#', '#..#...#..#', '#..#...#..#', '.#..###..#.', '..#.....#..', '...#####...'] },
  ],
  rankPlatesFrom: 1,   // a career's ranks from this one up are plates (rank 0 - Corner Kid, Recruit, Vendor - isn't)
  paint: { cash: 600, tok: 1 },
  beta: { season: 0, jacket: 'Season Zero jacket', plate: 'beta' },
};
// The admin panel's gifts (server/admin.js gift; the owner, 11-16: "gift things to people"): money into the bank (the
// panel's quick amounts; maxMoney at most a gift), items and weapons (maxItems at most: of an item, or magazines of a gun),
// and the bought cosmetics (never a season's gift). Every one in the admin log.
export const GIFT = { money: [500, 2500, 10000, 50000], maxMoney: 1000000, maxItems: 50 };
// Existing fees scale gently with rank (your highest rank in any career, 0-7): bail, the arrest fine, felony fines, the
// hospital and the ambulance cost x this. (The fence's cut already moves with rank the other way - the crime ladder's
// smaller cut: careers.js fenceCut - so it's left alone.)
export const FEES = { rank: [1, 1, 1, 1.1, 1.15, 1.2, 1.3, 1.4] };

// ---- the police air unit (H66) - server/systems/policeair.js. At stars a police helicopter takes off from headquarters'
// pad and follows the suspect overhead: alt px up (or clear px over the roofs round it, if they're taller), circling them
// at orbitR px; its crew see them within sightPx (out in the open) and radio where they are to the cars. Unseen for lostS
// s (or the stars gone) it flies home and lands; brought down (or gone home), another isn't sent for againS s.
export const POLICE_AIR = { stars: 4, alt: 300, clear: 70, sightPx: 1100, orbitR: 200, lostS: 25, againS: 90, sep: 120 };   // (sep: the height it keeps from a suspect up in an aircraft - H69)
// ...and an officer flying one (server/systems/spotter.js; 12-29): px - how far round it they see; mapPx - how far off the
// suspects the squad cars are after are on their map; an arrest on the ground of someone they held in sight holdS seconds,
// within freshS of the last look, pays them too: share of a wanted player's reward and XP, npcUsd / npcXp for one of the
// city's own. ahead: where the searchlight falls with nobody in sight, px in front of the nose.
export const SPOT = { px: 1100, mapPx: 3200, holdS: 5, freshS: 45, share: 0.5, npcUsd: 60, npcXp: 4, ahead: 300 };
// ---- aircraft about the world (H66) - server/systems/airtraffic.js. Every everyS s or so (the first after firstS) a light
// plane at a runway or an airstrip with someone within nearPx: out (the take-off roll, a climb out to cruise px and away)
// or in (from approachPx out on the runway's line, at approachV px/s, gliding down glide px a px to the touch-down point,
// rolling out and stopping). A news helicopter over a chase at newsStars or more: circling newsR px out at newsAlt for
// newsS s, then away; another not before newsEveryS s.
export const AIR_TRAFFIC = { firstS: 60, everyS: 150, nearPx: 3200, approachPx: 2600, approachV: 470, glide: 0.11, cruise: 420, newsStars: 3, newsR: 520, newsAlt: 420, newsS: 90, newsEveryS: 240 };
// ---- the firefighter (H68; the owner, 2026-10-11: "more jobs for players trying to make an honest living") -
// server/systems/firefighter.js. Sign on at a fire station (Act there) or from the phone's job list: a fire engine is
// issued (a work truck: jobs.js). Calls, one after another: firstS after signing on, gapS after each, from minD to maxD
// px away; a call left callS s is over (the fire did its worst). The hose: on foot within hose.len px of your engine,
// hold fire - the stream reaches hose.range px (w px either side) and takes hose.rate of a fire's heat a second.
// car: a car alight blows boomS s after the call unless the water's on it douseS s (each second of water holds it
// off a few more). wreck: a wreck burning burnS s; douseS s of water puts it out; after spreadS s left alone it lights
// what's beside it (the grass, a car). person: someone catches fire as you come within nearR px and lives lifeS s
// burning (douse them with the hose). grass: a fire in dry grass, tile to tile - every stepS s each burning tile lights
// a neighbour with chance spread a second (diagonals 0.6 of it; x rain in the rain), burns burnS s (/ rainOut in the
// rain) and leaves it scorched scorchS s (no fire there again); water leaves a tile wet wetS s (the front stops there);
// heat each tile (the water to put it out), start tiles lit, never more than max burning at once nor further than
// maxR tiles from where it started. spot: a dumpster's or a kitchen's heat; it grows grow a second up to max x where
// it started, and over spreadAt x it lights the grass beside it. pay: the call's base by kind; up to + fast x it for
// a fire out quickly (against parS s + a second per kmS px of the drive); + saved for a car saved from blowing up,
// + life for a person saved; a grass fire less perTile a tile it burned (down to a third); samaritan points a call.
// near: tile fires within this many px of you are sent to your page.
export const FIRE = {
  firstS: 15, gapS: 30, shiftS: 1800, minD: 700, maxD: 5000, callS: 300,
  hose: { len: HOSE_LEN, range: 190, w: 24, rate: 1 },
  car: { boomS: 80, douseS: 4, hold: 3 },
  wreck: { burnS: 160, douseS: 5, spreadS: 70 },
  person: { nearR: 520, lifeS: 20 },
  grass: { stepS: 0.5, spread: 0.1, burnS: 11, scorchS: 900, wetS: 150, rain: 0.05, rainOut: 4, heat: 0.6, start: 4, max: 200, maxR: 14 },
  spot: { dumpster: 3.5, kitchen: 7, grow: 0.03, max: 1.6, spreadAt: 1.4 },
  pay: { car: 200, wreck: 170, person: 220, grass: 280, dumpster: 150, kitchen: 240, fast: 0.5, parS: 60, kmS: 600, saved: 150, life: 200, perTile: 4, samaritan: 1 },
  near: 1600,
};
// ---- the paramedic (H68) - server/systems/paramedic.js. Sign on at a hospital or from the phone: an ambulance is
// issued. Calls: firstS after signing on, gapS after each, from minD to maxD px away (a player down within maxD first).
// Treat: hold Act within treatR px of the patient for treatS s (letting go loses it at half the rate). A minor patient
// untreated lifeS.minor s gives up; a serious one dies at lifeS.serious s; treated, they're aboard when the ambulance
// stops within 160 px, and must reach a hospital (stopped within hospitalR px of its doors) within rideS s. pay: by kind,
// up to + fast x it for a quick call (against parS s + a second per kmS px of the drive), + perKm a km from the scene to
// the hospital; samaritan points a call.
export const MEDIC = {
  firstS: 12, gapS: 25, shiftS: 1800, minD: 600, maxD: 4500, callS: 240,
  treatS: 3, treatR: 60, sideR: 260, lifeS: { minor: 240, serious: 150 }, rideS: 180, hospitalR: 460,
  pay: { minor: 140, serious: 220, player: 200, perKm: 8, fast: 0.5, parS: 60, kmS: 600, samaritan: 2 },
};


// ---- decorating your home (H67; shared/homedecor.js has the pieces): the furniture's prices at the hardware store's
// counter, a placed piece sold back for sellBack of its price, a room's walls painted (paint) or a new floor (floor), at
// most max pieces placed in a home
// (12-16, the owner: "finish interior decorations": 25 more pieces - a home holds 60 of them now, was 40)
export const DECOR = { sellBack: 0.5, paint: 80, floor: 150, max: 60, price: { couch: 350, armchair: 220, table: 260, bedside: 90, lamp: 70, bookshelf: 180, plant: 45, tv: 400, walltv: 650, art: 120, rug: 150, washer: 480, workbench: 300, turntable: 260, crates: 60,
  poster: 40, mirror: 140, clock: 60, shelf: 90, antlers: 220, fish: 180, guitar: 240, curtains: 110, sconce: 85, neon: 320, chandelier: 900,
  vase: 75, statue: 650, globe: 190, gclock: 780, aquarium: 850, tree: 160, coffee: 130, desk: 520, dresser: 340, piano: 2400, jukebox: 1800, roundrug: 170, runner: 120, bearskin: 600 } };
// (H71) the mail: utilities billed per home each `week` in-game days (late: added if unpaid by the next), a letter or a
// coupon (`off` % at the furniture counter) on `odds` of the days, at most `keep` kept; a pet's pace at home
export const MAIL = { util: 45, week: 7, late: 15, odds: 0.35, off: 20, keep: 12, petWalk: 110 };

// ---- driving for a living (H72): taxijob.js (fares: flag + perKm a 1000 px, tip for quick and smooth; bail after bail
// scares), busjob.js (perStop on time - late s grace - and perPax), towjob.js (pay + perKm to the yard)
export const CAB = { firstS: 5, gapS: 12, shiftS: 1800, waitS: 300, flag: 25, perKm: 50, tip: 0.4, parS: 30, kmS: 450, boardR: 150, dropR: 240, trip: [1500, 6000], hail: [350, 1500], bump: 140, bail: 3 };
// (towjob and paramedic: perKm 60 -> 25 and 60 -> 8, 12-31: from the live city's country a hospital or an impound is ten or twenty km off)
// (perKm: ...and by how far it was from the stop before - 12-31: World v3's lines are ten times the small city's, and a round of
// one paid $1,600 an hour)
export const BUSJOB = { perStop: 40, perKm: 8, perPax: 12, late: 25, haltR: 170, dwellS: 4, wait: [1, 4], speed: 140 };
// (b8a) a player hailing a cab: offered to the on-duty cab drivers within hailR px for hailS s (the city's taxi races
// them there); the rider pays the meter (flag + perKm) to the driver
export const CABHAIL = { hailR: 9000, hailS: 240, moveR: 320, boardR: 170 };
// (b8a) Crazy Taxi (crazytaxi.js): the clock starts at startS (at most maxS); waiting fares keep `waiting` hailing within
// spot px; a fare's tier by trip px (green, yellow, red: its pay and a bonus in seconds); its own clock par = parS + d / pxS
// (late: they jump out); picked up stopping under boardV px/s within boardR for boardS s, set down under dropV within dropR;
// tips while aboard: a near miss (passing a vehicle under nearPx apart at nearV px/s), a drift (driftS s of it at speed),
// a dash (dashK of the top speed for dashS s) - each times the combo (at most comboMax), lost on a crash over bump;
// the licence by the run's takings (rank: [min $, letter])
export const CRAZY = { startS: 50, maxS: 150, waiting: 3, spot: [200, 1000], tiers: [{ trip: [1100, 2400], pay: 60, bonus: 8, col: 'g' }, { trip: [2400, 4200], pay: 120, bonus: 12, col: 'y' }, { trip: [4200, 6800], pay: 210, bonus: 18, col: 'r' }],
  parS: 8, pxS: 330, boardV: 90, boardR: 150, boardS: 0.4, dropV: 140, dropR: 230, nearPx: 26, nearV: 300, nearTip: 6, driftS: 0.8, driftTip: 5, dashK: 0.88, dashS: 2, dashTip: 4, comboMax: 10, bump: 150,
  rank: [[1500, 'S'], [1000, 'A'], [650, 'B'], [380, 'C'], [180, 'D'], [0, 'E']] };
// (b8a) the trucker (truckjob.js, rigs.js): a load of `crates` open crates on a flatbed trailer from a depot to a buyer
// haul px away; paid base + perKm a 1000 px, times the share of the crates delivered, less hitCut a hard hit over bump
// (at most to floor); stopped within dropR of the buyer for dropS s it's delivered; the clock limitS + d / pxS. A trailer
// hitches within hitchR px of the fifth wheel, lined up within hitchA rad; it folds at most jack rad; npc: the share of
// the highway's traffic that's a rig and its box trailer
export const RIG = { crates: 8, haul: [25000, 140000], base: 250, perKm: 14, hitCut: 0.05, floor: 0.4, bump: 160, dropR: 420, dropS: 1.5, limitS: 240, pxS: 260, hitchR: 40, hitchA: 0.6, jack: 1.75, npc: 0.1 };
// (b8a) the mail carrier (mailjob.js): a van route of van stops (parcels of them parcels in the van) in a neighbourhood
// hood px from the post office within routeR, or a walking round of walk stops within walkR of it; letter / parcel pay
// a stop, bonus for the whole round in its time (limitS a stop + 120); post within postR on foot or vanR stopped in the van
// (12-31: no home of World v3's middle has a mailbox by it, and the van could only post into one: at a door it is doorVanR from
// the van's middle, and a van's round goes to homes with a road within kerbR of the door)
export const MAILJOB = { van: 8, walk: 5, parcels: 2, letter: 22, parcel: 48, bonus: 120, limitS: 70, hood: [1800, 7000], routeR: 900, walkR: 1300, postR: 70, vanR: 120, doorR: 80, kerbR: 190, doorVanR: 270 };
export const TOWJOB = { firstS: 8, gapS: 20, shiftS: 1800, pay: 150, perKm: 25, touch: 16, hookS: 3, yardR: 340 };
// the Employment Center (the owner, 11-16: "office work or employment center options in the city so we can send beta
// players that way" - server/systems/jobcenter.js): office work at its front desk, a round of `items` tasks (sorting
// the mail, typing up invoices, putting calls through) in at most roundS s; pay a task right, bonus for a clean round;
// a new round at most every roundS s, start to start - a modest, safe wage (about $1.9k an hour at best, under the mail
// round's and the riskier jobs'). Its job computer (JOBAD below) has the listings - and, when ads are on, the ad.
export const OFFICE = { roundS: 45, items: 10, pay: 2, bonus: 4, opts: 4 };
// the job computer's rewarded ad (server/systems/jobcenter.js; the page: client/ads.js - only when the server's CLA_ADS
// says test or on): reward $ to your wallet for an ad watched to its end, at most perDay a day (the goals' day: GOALS
// resetUtcH) per character; offered once a character has played playS s (none in a first session - the 11-13 plan); a
// view is paid only minS s or more after it began, on a ticket the server hands out with the menu - started within
// maxS s of it and ended within maxS s of the start
export const JOBAD = { reward: 150, perDay: 5, playS: 900, minS: 5, maxS: 300 };

// jumping out of an aircraft: the fall (px, px/s, px/s²) - what each number is: server/systems/skydive.js
export const SKYDIVE = { carry: 0.75, grav: 260, fall: 480, steer: 320, drag: 0.4, freeMax: 280, openS: 1.1, lowOpen: 260, chuteFall: 70, chuteEase: 2.4, chuteSteer: 360, chuteDrag: 1.3, chuteMax: 200, hurtFrom: 150, hurtPer: 0.4, splat: 400, waterHurt: 0.12, carHurt: 0.55, rollAt: 120 };
// grenades (server/systems/grenades.js): thrown at speed px/s (plus a share of your own), up at lift; gravity grav;
// bouncing back up bounce of the speed it lands at, keeping keep across, rolling to a stop (roll a second); off after
// fuse s - a blast r px round, dmg at its heart
export const GRENADE = { speed: 320, carry: 0.5, lift: 230, grav: 720, bounce: 0.38, keep: 0.6, roll: 2.6, fuse: 2.4, r: 92, dmg: 95 };
// tennis with the club pro (server/systems/tennis.js): a hit flies at pace px/s across; a stretched one (the ball at the
// edge of reach) strays up to spray px; the pro runs at proSpeed of a person's pace and misses proMiss of its swings, plus
// proStretch more at the edge of its reach; prize to the bank for beating it; leave px off the court ends the game;
// between s between points; a serve not hit in serveWait s ends it
export const TENNIS = { pace: 430, spray: 120, proSpeed: 0.92, proMiss: 0.06, proStretch: 0.25, prize: 60, leave: 90, between: 1.6, serveWait: 45 };
// Prison Island (server/systems/prison.js): only for the worst - a booking at `stars` (five) with a long record behind it:
// `record` bookings before this one, or a criminal rating (Criminal EXP) of `rating` - or an admin sending someone there
// (server/admin.js prison). Everyone else does their time in a station's cells (the owner, 11-07: "Prison should be saved
// for very very high criminal ratings with 5 stars and long arrest records"; it was four stars, or the third booking in
// two hours). The sentence: base s + perStar a star + perRepeat for each booking in the last repeatMs (wall-clock ms), up
// to max s; adminMins: an admin's sentence, minutes at most; the wall takes climbS s to get over; over it, escapeStars
export const PRISON = { stars: 5, record: 4, rating: 2000, repeatMs: 2 * 3600e3, base: 90, perStar: 35, perRepeat: 30, max: 300, adminMins: 60, climbS: 5, escapeStars: 3,
  // things to do inside (server/systems/prison.js; the owner's yes of 11-28): a shift (workS s, standing at it) takes
  // workOff s off the sentence and pays workPay, at most `shifts` a sentence; trainK: a workout set counts this many times
  // (under the day's cap); boss: the yard's boss - his package (a crate of `tier`) left at the drop site nearest you past
  // minPx on the way out, kept keepS s
  workS: 12, workOff: 20, workPay: 5, shifts: 3, jobs: ['laundry', 'kitchen', 'yard clean-up'], trainK: 1.5,
  boss: { name: '"Knuckles" Moran', reachPx: 60, line: 'You look like someone who can carry a box. Come see me.', package: "Moran's package", tier: 3, minPx: 1200, keepS: 1800 } };
// casinos (server/systems/casino.js): slot spins and table stakes ($); the reels' weights and three-of-a-kind pays
// street dice (server/systems/streetdice.js): the stake a roll ($, cash), what the crew has on them, the chance (at its
// most, cleaned out) one takes a winner badly; a roll at most every gapS s
// working out (server/systems/workout.js): a rep counts minGap..maxGap s after the last (sooner: rushed; later: the set's
// over), takes drain stamina; a set is `set` reps
export const WORKOUT = { minGap: 0.75, maxGap: 3.5, set: 10, drain: 8 };
// the arcades (server/systems/arcade.js, client/arcade.js): a credit ($); a ticket for every perTicket points, at most
// maxTickets a game; a score no faster than maxRate points a second of play; the prize counter (an item, or a piece for
// your home - t tickets)
// The TV at home (server/systems/hometv.js, shared/hometv.js; the owner, 12-14: "home theatres can actually let you watch
// movies ... have movies out in the world you can buy and bring home and add to your collection of movies, maybe DVDs
// ... Add some simple video game like a [Pong]-like game to the tv, maybe the same arcade games you can play in your
// tv"): onTv films are on the air each game day, for anyone; a film you own - a DVD - plays any day. dvd / grand: a new
// one at the Grand Theatre's counter, that many of its films a day; pawn / used: a pawn shop's shelf has that many
// second-hand ones a day (the drive-in's features among them), at that price.
// (12-23: and JAYWALKER, client/jaywalk.js - its score no faster than jaywalk.maxRate points a second of the server's
// own clock, and none for a game under jaywalk.minS s)
// games: what the console plays, free and for the high score - the arcade's STARFALL and pinball, and VOLLEY, the TV's
// own (client/volley.js: first to volley.to; minS: the quickest a set can honestly be won).
export const HOME_TV = { onTv: 3, dvd: 40, grand: 4, used: 25, pawn: 3, games: ['starfall', 'volley', 'pinball', 'jaywalk'], vr: ['duel', 'dm', 'tdm', 'blade'], volley: { to: 7, minS: 20 }, jaywalk: { maxRate: 120, minS: 5 },
  theater: { buffS: 300, slackS: 3 } };   // (a film watched to its end from a home theater's own seats: refreshed - stamina back faster this long, as after a hot spring; slackS: the screen may shut this much short of the film's length by the server's clock, which a slow tick holds back; the owner, 12-15: "Let's give the home theater room a function")
export const ARCADE = {
  price: 2, perTicket: 100, maxTickets: 40, maxRate: 60, pool: 1,   // (pool: a frame at the Rusty Spur's table, $)
  // skee-ball (client/skeeball.js): skee.balls rolled for skee.price, a ticket for every skee.perTicket points (a ball's
  // best is 100); air hockey against the machine (client/airhockey.js): first to hockey.to, hockey.win tickets for a win,
  // hockey.perGoal for each goal in a loss; the least time a game can take (server's clock, s)
  skee: { price: 1, balls: 9, perTicket: 30, minS: 12 },
  hockey: { price: 1, to: 7, win: 20, perGoal: 2, minS: 20 },
  // pinball (client/pinball.js, NEON NIGHTS): a ticket for every pinball.perTicket points, no more than maxRate points a second
  pinball: { price: 1, perTicket: 1000, maxRate: 400, minS: 10 },
  // JAYWALKER at an arcade's cabinet (client/jaywalk.js; 12-23): a ticket for every jaywalk.perTicket points - the score
  // itself bounded as on the TV's console (HOME_TV.jaywalk: maxRate a second by the server's clock, minS at the least)
  jaywalk: { price: 2, perTicket: 200 },
  // VR DUEL at an arcade's rig (server/systems/vrduel.js, shared/vrduel.js; 12-23): the rig's price, each game
  duel: { price: 2 },
  // the VR rig's games (12-24, the owner: "keep the work done on the VR games here and put them in the arcades and on game
  // consoles in houses"): each for the rig's price a game (the names: rules-quickplay.js QUICK.modes). They pay no
  // tickets (the owner, 12-24 10:32: "Let's just say the VR games don't earn tickets") - match below is pool's
  vr: ['duel', 'dm', 'tdm', 'blade'],
  // a game of pool against someone (server/systems/poolmatch.js): won in an arcade, match.win tickets against a player,
  // match.cpu against the computer (a table's game costs each player ARCADE.pool)
  match: { win: 30, cpu: 15 },
  prizes: [{ item: 'glowstick', t: 25 }, { item: 'energy', t: 50 }, { item: 'flare', t: 60 }, { decor: 'art', t: 150 }, { item: 'headlamp', t: 200 }, { decor: 'turntable', t: 400 }, { board: 1, t: 500 }],
};
// A stake on a game of pool (server/systems/poolmatch.js; DECISIONS "Arcade leftovers: ... pool stakes", 11-07): whoever
// sits down first names it - one of `amounts` a side, put up when it is named and by whoever sits in; the winner takes
// both. A regular at a bar's table will play for one too, up to cpuMax, and plays the better for it (cpuSkill by the
// stake: pool.js cpuShot's skill, the plain game's is 0.6); an arcade's machine plays for none. dayCap: the most one
// player can lose at it in a real day (UTC) - money between players has its own door at the bank (SEND_MONEY).
export const POOL_STAKES = { amounts: [0, 50, 100, 250, 500], cpuMax: 100, cpuSkill: { 50: 0.72, 100: 0.82 }, dayCap: 5000 };
// NPCs playing pool at a table out in the world (server/systems/poolnpc.js; activities.js fills the table): the chance a
// table has a game on when someone comes near, by day and after dark - the Rusty Spur's the likeliest, a bar's table
// now and then (the owner, 2026-11-13: "Don't need NPCs at every table, just cool to have sometimes at some tables"),
// retryS before an empty table's asked again; how well they play (skill: shared/pool.js cpuShot's, the aim off by
// up to miss radians more for the worst of them), aimS the time bent over the cue before the strike, frameShots a
// frame's length at most before they rack again
export const POOL_NPC = { spur: { day: 0.5, night: 0.9 }, bar: { day: 0.12, night: 0.3 }, retryS: [300, 600], skill: [0.2, 0.65], miss: 0.08, aimS: [1.3, 3], frameShots: 70 };
export const DICE = { bet: 20, pot: 300, sore: 0.25, gapS: 1.2 };
// bank heists (the owner's #306, 10-07 / 10-08: "heists and bank robberies" - server/systems/heist.js, client/vault.js):
// a thermal drill from the black market (drillPrice) set on a bank's vault door works drillS seconds through it - stopped
// while it's jammed (up to `jams` times on the way, each cleared at the drill), taken by the police if nobody clears it
// in abandonS. The bank's alarm goes the moment it starts: `heat` at once (3 stars) and heatS more a second while it
// runs; squads after responseS, `units` of them, and as many again `wave2S` later. Open, the vault holds its district's
// `load` of crates (cargo tiers: 3 an iron safe-deposit box, 4 a carbon-gold case of bars) and `cash` in the drawers
// (hot money to whoever set the drill, times the district: ROB_TILL_TIER); it stands open openS, then it's cleaned out
// for cooldownS. `reach`: how close to the vault door's spot to work it (px). An officer at the door takes the drill off
// crews (the owner, 10-08: "friends and crews (up to 4): crew chat, crew events and heists"; decided: up to 4 for now -
// server/systems/crews.js, the phone's Crew app): `max` in a crew; an invitation stands inviteS seconds; `reach`: how close
// to ask someone or to say yes (px); the quick-chat lines (no free text); sayGapS between your lines; a heist's drawers
// split with the crew there (`share` px of the vault)
export const CREW = {
  max: 10, inviteS: 30, askAgainS: 60,   // (max: 10 since 12-17, the owner: "Let's increase the crew size to 10"; was 4)
  give: [100, 500, 1000, 5000, 10000],   // (the lead pays one member from the crew bank, these amounts: 12-17)
  reach: 90, sayGapS: 2, share: 400,   // (askAgainS: the same asking again only this long after one lapsed)
  says: QUICK.crew,   // (the chat's crew chips too: shared/chatdefs.js QUICK)
  // A crew of your own (the crime career's 'crew' unlock - docs/PROGRESSION.md): its lead, at that rank, founds it for
  // foundCost - a name (shared/names.js's rules) and a tag of up to tagMax letters by every member's name; then a crew bank:
  // cut of what a member earns on a job done with a crewmate within togetherPx goes into it (the members' cut), members
  // put in `put` at a time, the lead pays it out evenly; upkeep a day from it (a money sink), and lapseDays unpaid in a row
  // and the name lapses (the crew stays, the bank too)
  foundCost: 5000, tagMax: 4, cut: 0.1, togetherPx: 1200, put: 500, upkeep: 150, lapseDays: 7,
};
// Progression unlocks built on what's there (docs/PROGRESSION.md "Careers and ranks"):
// - a hideout (the crime 'hideout' rank; server/systems/hideout.js): one per player or crew - buyable at the rank (Deacon's
//   chain gives one), a stash of `cars` cars and `crates` crates at its door, and inside its yard (`lieLowR` px of the
//   door) the wanted heat cools coolX times as fast while no officer can see you
// - heist contracts (the crime 'heists' rank; server/systems/heistjobs.js): a bank's vault to crack in limitMin minutes for
//   pay (by the district's tier, else `base`) and xp on top of what's in it; a thermal drill fronted if you have none (its
//   price off the pay); the next one gapMin minutes after
// - detective tracking (the police 'tracking' rank; server/systems/tracking.js): one wanted player at a time, their
//   position to fuzzPx refreshed every everyS seconds while they're wanted (officeS with a station office), a new one at
//   most every startGapS; lost after lostS hidden from it
// - businesses (biz.js): before the business 'second' rank only `first` at once (the food truck and a hideout not counted;
//   none taken off anyone who has more); staff (the 'staff' rank) hired for hireRate of what the place cost run it while
//   you're away - `share` of each in-game day's takings, up to the till's cap
// - a penthouse (the 'penthouse' rank: homes.js priceFor): `off` off its price
export const HIDEOUT = { cars: 3, crates: 4, lieLowR: 260, coolX: 3 };
export const HEIST_JOB = { limitMin: 30, gapMin: 20, base: 6000, pay: { lux: 12000, suburb: 8000, mid: 7000, neon: 8000 }, xp: 80 };
export const TRACK = { everyS: 10, officeS: 5, startGapS: 30, fuzzPx: 96, lostS: 90 };
export const BIZ_RANK = { first: 1 };
export const STAFF = { hireRate: 0.15, share: 0.5 };
export const PENTHOUSE = { off: 0.25 };
// The last four unlocks (docs/PROGRESSION.md "Careers and ranks"; 2026-11-11):
// - black-market armor (the crime 'armor' unlock - its v the best tier you may buy: a light vest at Booster, plated at
//   Lieutenant, a heavy plate carrier at Underboss; server/systems/armor.js), sold at the black market (the fence). Worn,
//   it takes `absorb` of a gun's, a blade's, a fist's or an arrow's hit (after a player's grit: PLAYER_GRIT) until it has
//   taken `pts` in all - then it's spent. So a vest is at most `pts` more health: a police service pistol drops someone
//   in 7 hits, 9 / 10 / 11 in a vest. Rifle rounds - the police's and SWAT's above all - go partly through it (pierce:
//   absorb x that, by the shooter's weapon), so the marksman rifle still drops anyone in two; a blast, fire, a car or a fall it doesn't stop. The heavier ones slow your running
//   (slow: your speed x it) - a vest doesn't make anyone faster to get away. Others see it: a tactical vest over your
//   clothes in its tier's color (shared/lookcore.js - the K9 handler's vest; no new art). Kept with the account until spent
//   (profile.armor { t, pts }); buying another replaces it. Prices: a goal to save for at each rank, priced like its guns.
export const ARMOR = {
  tiers: [
    { id: 'light', name: 'Light vest', price: 1800, absorb: 0.3, pts: 20, slow: 1, color: 'charcoal' },
    { id: 'plated', name: 'Plated vest', price: 4200, absorb: 0.4, pts: 35, slow: 0.97, color: 'olive' },
    { id: 'heavy', name: 'Heavy plate carrier', price: 8500, absorb: 0.5, pts: 50, slow: 0.93, color: 'black' },
  ],
  causes: ['gun', 'melee', 'arrow'], pierce: { prifle: 0.6, psniper: 0.5, passault: 0.8, rifle: 0.7, arifle: 0.8, huntrifle: 0.5, varmint: 0.7 },
};
// - a K9 partner (the police 'k9' unlock, Corporal; server/systems/k9.js partner): taken at the armory on duty, the dog
//   comes out to the motor pool with you and rides in your cruiser (the K9 unit) - out of it, at your heel. A suspect on
//   foot (wanted, or a flagged NPC) within `sight` px of you that you can see: it's sent after them (a bark - the heads-up),
//   `speed` x a run, and gives up after chaseS; reaching them it takes them down and holds them `holdS` s - down, so you
//   can cuff them (law.js arrestable). It never bites to hurt: non-lethal. A suspect can shake it off by mashing attack
//   (`mash` presses), or by hitting it (it limps off: never killed). After each go - a takedown, shaken off, given up -
//   it needs cooldownS before it's sent again. Left more than strayPx from you, out of your cruiser, it goes back to the
//   kennels (take it again at the armory); it jumps in with you within boardPx of the car.
export const K9_UNIT = { sight: 650, speed: 1.4, reach: 22, holdS: 4, mash: 6, chaseS: 12, cooldownS: 45, boardPx: 220, strayPx: 1600 };
// - aircraft of your own (server/systems/hangar.js; the owner, 12-26: "a way to purchase helicopters and own them since
//   we're locking out stealing them" - "a significant grind"): what each costs at an airport's or an airstrip's hangar
//   (the dearest car is 85,000; a charter flight pays a few hundred), what it sells back for (of what you paid), and what
//   rebuilding a wrecked one costs (of its price). The first numbers: the owner's to tune.
export const AIRCRAFT_SALE = { price: { duster: 120000, seaplane: 160000, plane: 220000, heli: 350000 }, sellBack: 0.6, repair: 0.08 };
// - commercial property (the business 'commercial' unlock - its v how many units you may own: 2 at Owner, 4 at Landlord;
//   server/systems/biz.js type 'unit'): shops already in the city that nobody runs as a player business (kinds; the walk-in
//   shops too), at most perDistrict a district, gapPx apart, max in all - each a commercial unit you buy and let: its tenant
//   keeps the shop running and pays rent (price x rent) into your bank for each day upkeep bills (upkeep.js: the wall-clock
//   day; days away count, up to UPKEEP.backDays) - clean money. Its upkeep is a business's (UPKEEP.bizRate). Not counted
//   toward BIZ.max (a unit isn't a business you run); price: by the district's tier (else `base`)
export const COMMERCIAL = { kinds: ['convenience', 'coffee', 'clothing', 'barber', 'gunshop', 'pharmacy', 'delivery'], max: 24, perDistrict: 2, gapPx: 900,
  base: 40000, price: { lux: 80000, neon: 60000, mid: 55000, red: 50000, suburb: 45000, low: 35000, rough: 30000 }, rent: 0.03 };
export const HEIST = {
  drillPrice: DRILL_PRICE, drillS: 60, jams: 2, abandonS: 150, heat: STAR_HEAT[3] + 2, heatS: 0.4, responseS: [8, 14], units: 4, wave2S: 25,
  openS: 300, cooldownS: 1800, cash: 3000, reach: 46, xp: 60, seizeSam: 5,   // (seizeSam: Samaritan points for an officer who takes the drill off)
  load: { lux: [4, 4, 3, 3], suburb: [4, 3, 3], mid: [4, 3, 3], neon: [4, 3, 3], rural: [3, 3, 3], industrial: [3, 3, 3], red: [3, 3, 3], low: [3, 3], rough: [3, 3], wild: [3, 3] },
};
// skills (shared/skills.js, server/systems/skills.js): levelled 0..max by doing things - each activity earns xp for one
// skill (xp a go: a blow landed, a crate picked up, a second sprinting or swimming or by a campfire, a km driven, a
// race finished, a hit with a gun, a night in your bed, a home-cooked meal), up to `cap` an in-game day; something else
// for the same skill still counts that day. A skill's bonus tops out at `top` (never a hard advantage); level L takes
// perLevel * L * (L + 1) xp in all
export { SKILL } from './rules-page.js';   // (the numbers: shared/rules-page.js)


// NPC drivers are fallible, rarely (the owner's notes, 11-03: "they still should run some people over sometimes, and if
// they stop suddenly the vehicle behind them might rear end them which sometimes might start a fight between the npc
// drivers but not always"; server/systems/slips.js):
// - a miss: a driver coming up on someone on foot in the road ahead reacts late (lateS) - rolled once per person per
//   close encounter, missP, times close (they stepped out inside its stopping distance and a car's length), night, rain,
//   reckless (a street racer, a getaway, a driver spoiling for it) and crossing (on a zebra crossing with the walk light:
//   far less likely);
// - a rear-end: the car ahead of it brakes hard (hardDecel px/s/s or more) and the driver behind is slow to react (rearP,
//   times wet in the rain, times up to inattentive for its least attentive drivers) - it reacts rearLateS late, and if the
//   gap it kept wasn't enough the cars meet (the cars' own crash: real damage);
// - after a rear-end: most often both drive on; argue of the time they pull up and get out to have words (argueS); fight
//   of the time (times the drivers' tempers) it comes to blows - fists, a brawl the police come to like any (police) - the
//   fight broken off at fightStopHp of either's health or fightS; then back in and away. A driver who can't get back
//   (down, arrested, gone) by maxS leaves the car for the clean-up and the tow trucks.
// - never near a hospital (safeR px) - where people wake - nor near a player who is down or woke up or came in under
//   spawnS ago (downR), nor to a player more than once in playerS, nor to anyone lying in the road.
export const DRIVER_SLIPS = {
  on: true,
  missP: 0.03, close: 2.5, night: 1.6, rain: 1.6, reckless: 3, crossing: 0.2, lateS: [0.9, 1.5], minPx: 90,
  hardDecel: 900, rearP: 0.35, wet: 2, inattentive: 2.2, rearLateS: [0.45, 0.85], minRearPx: 110,
  argue: 0.22, fight: 0.08, argueS: [8, 14], fightS: [8, 14], fightStopHp: 0.55, police: 0.45, maxS: 40,
  safeR: 900, downR: 700, spawnS: 90, playerS: 600, cooldownS: 30,
  // NOT IN A JUNCTION'S BOX - a switch, OFF (12-25, Claude's; his to decide: question 33 of
  // docs/RUN-2026-12-24-DAY.md): since 12-24 a knock into a side counts, and that is how cars meet in a crossroads -
  // two drivers out of their cars in the middle of one hold four roads up (two in ten minutes at a busy four-way, 14
  // and 18 s each, longer if it comes to blows or the door). noBox true: in a box the city's drivers drive on, and the
  // words are for the open road (a PLAYER'S wreck as it was, wherever it happens). TRIED ON 12-25 AND LEFT OFF: over 13
  // seeds of the junction harness with it on, a queue's head was held 80 s or more in 7 of 27 runs - in the two a probe
  // watched, behind an ambulance with its crew at work - against none of 20 runs without it and 2 of 36 on the live
  // build; and two of the 27 had a stand of 75 and 80 s, where neither of the others has one over 39. Why driving on
  // should bring more medics to a crossroads was not found: until it is, the rule is as it was on 12-24
  // (docs/DEVLOG.md 12-25).
  noBox: false,
  // After a wreck, the door (12-24; the owner, 12-23 23:09: "one NPC gets out and tries pulling the other driver out of
  // their car and sometimes they do but maybe other times the other driver speeds off in a panic"; slips.js):
  //   sidePx / stop  a wreck that is not a rear-end - into a side, head on - counts from this hard a knock (px/s), and
  //                  the drivers stop for it this many times as often
  //   pull           the share of wrecks where one driver gets out alone and goes for the other's door (x 0.5 .. 2 by
  //                  the hotter temper of the two)
  //   bolt           the chance the one inside floors it as they come, by how timid they are (react.js temper 0, 1,
  //                  2 and up) - when the road ahead of them is clear; boltPx: with the other this near their door;
  //                  panicS: driving in a panic this long after
  //   beatS          a moment at the wheel after the knock before anyone gets out for these
  //   doorS          at the door this long before they are pulled out; scuffle: the chance it then comes to blows (x
  //                  0.5 .. 1.5 by temper), else hands up and an earful for chewS; afterS: shouting after a car that left
  //   a player's car into one of the city's, from playerPx of a knock, the player's the faster, nobody wanted, not again
  //   inside playerS: look - an ordinary driver gets out and comes over to say what they think (half as often a tough
  //   one who does not go for the door), stopping lookPx short; pullPlayer - a tough or hot-headed one comes for your
  //   door: pulled out if your car is under stillPx when they reach it; over goPx and a car's length off, or giveUpPx
  //   away, you got away and are shouted after
  wreck: { sidePx: 150, stop: 1.6, beatS: 0.9, pull: 0.1, bolt: [0.75, 0.5, 0.2], boltPx: [40, 110], panicS: 6, doorS: 0.9, scuffle: 0.35, chewS: [4, 7], afterS: [3, 5],
    playerPx: 190, playerS: 150, look: 0.5, lookPx: 44, pullPlayer: 0.6, stillPx: 45, goPx: 110, giveUpPx: 260 },
};

// District reputation (docs/PROGRESSION.md, "Visible consequences and identity"; server/systems/reputation.js): each
// player has a standing in each district, from feared (-100) to loved (+100), saved with the account (profile.rep). It
// fades toward neutral by the clock, not by a tick: the bad side by fadeBad a day (Feared to Neutral in about a week of
// good behavior), the good side by fadeGood a day. robs: the shops robbed there (fadeRobs a day); offenses: crimes seen
// there (fadeOffenses a day).
//   robShop: one shop robbed there - its standing down by s, a rob and an offense more
//   crime: a crime someone saw there - down by s x the crime's severity (felony: x felony), an offense more (not a small one)
//   samaritan: Samaritan points earned there - up by perPoint each, up to maxAct for one act
//   owner: owning a home or a business there - standing up by bonus while you own it (not saved: worked out from what you own)
//   words: the standing as a word (the phone), from the bottom: Feared up to feared, Disliked up to disliked, Neutral below
//     liked, Liked below loved, then Loved
//   shops: robbed there markup[n] times the price after n robs (the most that applies), refuse: they won't serve you after
//     this many, shotgun: from this many a clerk you point a gun at may pull a shotgun instead (shotgunShare of them);
//     Liked / Loved: a discount (x liked / x loved)
//   repeat: a repeat offender there after this many offenses - with a record on file (felonies, or the peak-wanted memory),
//     an officer who sees you there knows you: 1 star, no witness needed (at most once every cooldownS, game seconds)
//   vouch: Liked or better, a passer-by may vouch for you once - a witness's call about a crime that isn't a felony (not an
//     officer's, not a camera's) dropped; once a district every days
//   react: what people do round you (every 0.5 s, only near you): feared (with fearExp criminal EXP) - passers-by within
//     keepPx step out of your way, gang members within nodPx nod (each every nodS), and now and then (respectP a check, at
//     most every respectS) a small-time crook pays respect money ($respect[0]-[1]); liked - someone within wavePx waves or
//     thanks you (waveP a check, at most every waveS); owner - within ownPx of what you own there, someone greets you (every greetS)
// (the owner, 12-14, on a player's feedback - feared in every district after four crimes in each, every business
// refusing to sell, every bank's clerk shooting: "make it so that it's harder or a lot more work to be feared in a
// district and not as immediate" ... "it shouldn't be as sensitive". Until then: fadeBad 15, fadeRobs 0.45,
// fadeOffenses 0.6, robShop 25, crime 4 x 2.5 for a felony (four murders seen: Feared), markup [1, 1.15, 1.35], no
// service after 3 robberies - for as many days as you'd robbed past that - a shotgun after 2 from 35% of clerks, known
// on sight after 3 offenses. Now a murder seen is 4.5 (Feared after fourteen), a shop robbed 10 (after six); shops put
// their prices up a step a robbery and refuse you after refuse of them - robsMost caps the count, so never for more
// than about a day; a shotgun after 4, from a quarter of the clerks; known on sight after 10 offenses, at most every
// twenty minutes.)
export const REPUTATION = {
  min: -100, max: 100,
  fadeBad: 20, fadeGood: 8, fadeRobs: 1.5, fadeOffenses: 2,
  robShop: { s: 10 },
  crime: { s: 1.5, felony: 2 },
  samaritan: { perPoint: 1.5, maxAct: 15 },
  owner: { bonus: 15 },
  words: { feared: -60, disliked: -20, liked: 20, loved: 60 },
  shops: { markup: [1, 1.1, 1.2, 1.3, 1.4, 1.5], refuse: 6, robsMost: 7, shotgun: 4, shotgunShare: 0.25, liked: 0.95, loved: 0.9 },
  repeat: { offenses: 10, cooldownS: 1200 },
  vouch: { days: 7 },
  react: { fearExp: 100, keepPx: 120, nodPx: 220, nodS: 60, respectP: 0.04, respectS: 300, respect: [20, 60], wavePx: 150, waveP: 0.12, waveS: 20, ownPx: 700, greetS: 45 },
};

// Streakers (server/systems/streakers.js; the owner's notes of 11-25, his yes of 11-28): rarely (everyS, [min, max] s;
// firstS after a start) someone in their underwear sprints past a player in town (nearPx out, out of view) or, sportP of
// the time when a car soccer match is on, across the pitch. zigPx: their zigzag; sayS: a whoop this often; policeS: the
// police come this long after; runS: gone after this long once nobody's looking; stuckS: held up this long, another
// way; tellPx: players this near are told;
// sam: a player who brings one down.
export const STREAK = {
  on: true, everyS: [3600, 7200], firstS: 1800, sportP: 0.5, nearPx: [520, 760], zigPx: 70, sayS: 4, policeS: 4, runS: 35, stuckS: 1, tellPx: 900, sam: 2,
  lines: ['Wooooo!', 'Freedom!', "Can't catch me!", 'Yeeehaw!', 'Woo-hoo!'],
};

// NPC robberies (server/systems/npcrobbery.js; the owner's notes of 11-25, his yes of 11-28): now and then a robber - two
// at a bank - holds up a shop near someone out in town. everyS: one tried this often (s, [min, max]; firstS after a
// server start); nearPx: the shop this far from that player [min, max]; kinds: the shops it may be (and banks, bankP of
// the time when one's near); bankCrew, bankGun: a bank's crew and its leader's gun; standPx: the robber stands this far
// in front of the clerk; atPx / walkS: there (or this long walking in) and the hold-up starts; holdS: they hold the shop
// this long, then run (runS s before they're gone if nobody's near, gonePx); alarmS: the silent alarm, s into the
// hold-up [min, max]; policeS: the police this long after it; roomPx: the shop's floor, round the clerk; tellPx: players
// this near are told; warnS: a player aiming at them is warned, then shot at this long after; sam / reward: taking one
// down, nobody else hurt by you; shopCoolS: not the same shop again for this long; max: at once, the whole world.
export const NPC_ROB = {
  on: true, everyS: [900, 1800], firstS: 600, nearPx: [240, 1300], max: 1,
  kinds: ['convenience', 'gasstation', 'coffee', 'grocery', 'pharmacy', 'hardware', 'clothing', 'sports', 'pawn', 'tackle', 'fishmarket'],
  bankP: 0.3, bankCrew: 2, bankGun: 'smg', spawnPx: 150,
  standPx: 56, atPx: 22, walkS: 20, holdS: 22, runS: 25, gonePx: 900, alarmS: [8, 16], policeS: 6,
  roomPx: 260, tellPx: 700, warnS: 2.5, warnLine: 'Drop it! Drop it or you\'re dead!',
  sam: 8, reward: 150, shopCoolS: 1800,
};

// The scene director (server/systems/director.js, shared/scenes/; the owner, 2026-11-13): short scripted scenes played
// in the shared city now and then (live events), and on a private capture server for trailers (CLA_CAPTURE=1, tools/capture.mjs).
//   live: the switch for all live events - ON since the owner's word of 11-28 15:14 ("yes" to living city events); CLA_SCENES=none
//     on a server's environment turns them all off there without a code change (CLA_SCENES=all or a list of scene ids on the
//     server's environment turns them on there without a code change); each scene's own `on` below as well
//   everyS: one scene is tried this often (game seconds: [min, max]); maxScenes / maxActors: at once, in the whole world
//     (the server's budget: every actor a ped or a vehicle stepped each tick)
//   nearPx: a scene's place this close to a player [min, max] (seen from the street - not in their lap); ftuePx: never
//     this close to a player still in their first-time experience (or within ftueS seconds of their arrival)
//   goneS: a live scene nobody is within farPx of for this long is over, its people back to the city's own
//   handPx: a player this close aiming at an actor, or standing in an actor's way blockS seconds, takes them off the script
//   scenes: each scene's switch, how likely it is picked (weight) and how soon it may play again anywhere (cooldownS)
export const DIRECTOR = {
  live: true,
  everyS: [480, 1080], maxScenes: 1, maxActors: 30,
  nearPx: [700, 2600], ftuePx: 1600, ftueS: 600,
  goneS: 25, farPx: 3400,
  handPx: 420, blockS: 2.5,
  holdS: 10,   // a scene started from the camera's shot list waits at its first moment (black) till the page's art is in, this at most
  scenes: {
    bikerbrawl: { on: true, weight: 1, cooldownS: 2400 },
    tankerhideout: { on: true, weight: 1, cooldownS: 3600 },
    helipursuit: { on: true, weight: 1, cooldownS: 2400 },
  },
  views: 200,   // the owner's saved views (the camera panel's "Save this view": server/systems/views.js) at most
};
// Racers (server/systems/racers.js: the director's street race and getaway car - the owner, 11-14: "they should be swerving
// in and out of traffic and pedestrians should be jumping out of the way"). px and px/s.
export const RACERS = {
  wideW: 224,          // a street this wide or wider (its corridor, kerb to kerb and the pavements: World v3's avenues, boulevards, arterials) is a wide one: the race's and the chase's way
  narrowK: 2.5,        // a narrower street costs this many times its length on the way (an alley, a driveway, a dirt track: a last resort)
  pace: 0.9,           // of the car's top speed, times its driver's skill (0.9 - 1.08 across the grid)
  look: 150, lookMax: 380,   // how far down the road it steers for (and more the faster it goes: the corners cut)
  width: 240, widthR: 64, step: 16,   // the lines it may take across the road (left of its route's - the kerb lane's - over the oncoming lanes, and right to the kerb) and their spacing
  stick: 0.55,         // how much it keeps to the line it's on (per px across)
  swing: 260,          // px/s it moves across to a new line
  margin: 9,           // px it leaves past what it passes
  brake: 900,          // px/s/s it counts on braking at
  cornerMin: 230,      // px/s through the sharpest corner
  cornerW: 64,         // px either side of the way's line it keeps to coming into a sharp turn (server/systems/racers.js)
  shave: 34,           // px between their sides: a car it passes that close brakes and honks
  startleS: 1.4,
  stuckS: 1.2,         // s stopped against something before it backs off and takes another line
};

// A vehicle into a fence (shared/fences.js fenceVehicle; the owner, 11-23 20:10: "cars/vehicles actually knock over or break
// down or smash through the fence"): faster than this (px/s) it goes through, the panel knocked flat - a low fence (a
// picket, a rail, a board fence, a low hedge) or a tall one (chain-link, a wall's run, a tall hedge); slower, it holds the
// car like a wall. keep: the share of its speed the car keeps going through.
export const FENCE_SMASH = { low: 150, tall: 230, lowKeep: 0.85, tallKeep: 0.7 };


export { WADE } from './rules-base.js';   // (vehicles in the water: shared/physics.js wade - its note is in rules-base.js)
export { PADDLE } from './rules-base.js';   // (a kayak's strokes: shared/physics.js - its note is in rules-base.js)

// What a vehicle smashes hurts it, by how solid it is and how fast it hit (the owner, 11-25 01:00: "you can run over
// infinite things apparently ... after running through enough destructible objects (judging on the size and impact ...
// crashing into a tree vs. driving over a garbage bag) the damage would be comparable"; server props.js smashFor,
// vehicles.js smashHurt). Damage = w (the kind's weight, def for one not listed) x k x (speed / ref)^pow / sqrt(mass),
// then the vehicle's toughness (VEHICLE_TOUGH) - a sedan into a tree at 400 px/s loses about a quarter of its health, a
// bench about a twelfth, a trash bag nothing.
export const SMASH_HURT = {
  k: 2.5, ref: 100, pow: 1.2, def: 0.2, pedalMin: 0.5,   // (12-02, the owner: "let players drive through a lot of breakable world objects before the car breaks down" - a sedan at full speed takes ~20 lamp posts, ~50 benches; was k 12, pow 1.5: three lamps at speed killed it)
    // (pedalMin: a bicycle is hurt only by what weighs this much or more; a horse by nothing)
  w: {
    bags: 0, trashpile: 0, flowers_a: 0, flowers_big: 0, cone: 0.03, umbrella_r: 0.05, umbrella_b: 0.05, umbrella_g: 0.05, umbrella_y: 0.05,
    produce_a: 0.05, produce_b: 0.05, tent: 0.05, shrub_a: 0.08, shrub_b: 0.08, bush_a: 0.08, bush_b: 0.08, bush_c: 0.08, potted: 0.1, planks: 0.1,
    cactus: 0.15, trashcan: 0.15, news_a: 0.15, news_b: 0.15, news_c: 0.15, mailbox: 0.2, bikerack: 0.2, pallet: 0.15, pallet_b: 0.15, pallet_s: 0.15,
    tires: 0.15, wheelbarrow: 0.15, cart: 0.15, crates: 0.2, scope: 0.15, dspeaker: 0.2, drum: 0.25, lumber: 0.25, barrier: 0.3, picnic: 0.3,
    fenceline: 0.15, yfence: 0.15, hedgerun: 0.15, rail: 0.2, pierrail: 0.2, creekrail: 0.2, crail: 0.25, chainfence: 0.35,
    bench_a: 0.4, bench_b: 0.4, bench_m: 0.4, pbench: 0.4, foodcart: 0.4, foodcart_b: 0.4, planter_sq: 0.45, planter_g: 0.45, planter_fl: 0.45,
    pipes: 0.5, spool: 0.5, palm_s: 0.5, vend_a: 0.6, vend_cola: 0.6, vend_c: 0.6, acunit: 0.6, sandbags: 0.7, busstop: 0.7,
    bollard: 0.8, phonebox: 0.8, fuelpump: 0.8, hydrant: 0.9, hydrant_y: 0.9, dumpster_s: 0.9, dumpster_m: 0.9, dump_g: 0.9, dump_b: 0.9, dump_o: 0.9,
    atm: 0.9, lamp: 1, sigpole: 1, palm_a: 1, palm_b: 1, palm_c: 1, palm_d: 1, tree_a: 1.2, tree_b: 1.2, upole: 1.2, billboard: 1.2,
  },
};

// Vehicles and fire (the owner, 11-25 03:23: "badly damaged vehicles sometimes catch fire; fire weapons set a vehicle
// alight only after enough exposure; a burning vehicle goes out or explodes"; server vehicles.js ignite / fireTick):
// a flamethrower on a vehicle for exposeS seconds (its exposure cools at coolRate a second out of the flames) sets it
// alight; a hard crash (impact over crashImpact) that leaves it under crashBelow of its health catches it at crashChance;
// under smoulderBelow it may catch on its own (smoulderPerS a second). Alight, it burns burnS seconds losing dps of its
// full health a second (no toughness): a healthy one comes through scorched and the fire goes out, a battered one's
// engine dies and it goes up (DEAD_FIRE_S, DEAD_BOOM_S). Water puts it out (a wading vehicle - shared/physics.js wadeBand).
export const VEH_FIRE = { exposeS: 2.5, coolRate: 0.5, burnS: 12, dps: 0.04, crashImpact: 220, crashBelow: 0.3, crashChance: 0.35, smoulderBelow: 0.15, smoulderPerS: 0.03 };

// Pepper spray and the taser against players (the owner, 11-25 03:23: "no keeping a player down for good - full effect the
// first time or two, then little for a while. NPCs matter less"; server combat.js stunFor): within windowS seconds of the
// first, a player takes full stuns, the rest at after of their length (NPCs always the full stun).
export const STUN_RESIST = { full: 2, windowS: 60, after: 0.25 };

// The dog runs (server/systems/dogrun.js; the owner, 11-25): how a dog off its lead spends its time - throwChance: the
// chance, each time it's done nosing about a spot, that its owner throws the ball; throwPx: how far (px); flightS: the
// ball's time in the air; roamS: seconds at a spot nosing about; trot / run / back: its speed (of a person's walk) about
// the run, after the ball, bringing it back; happyS: hopping about its owner with the ball dropped.
// cats: the street cats on stoops and down alleys - shyPx: how close before one darts off, dartPx how far, dartS at most;
// calmS: sat still that long before it looks about (or pads back to its spot, pad its speed); run its dart's speed.
export const DOGRUN = { throwChance: 0.45, throwPx: [120, 260], flightS: 0.9, roamS: [2, 5], trot: 0.7, run: 1.5, back: 1.1, happyS: 1.6,
  cats: { shyPx: 70, dartPx: [80, 140], dartS: 2.5, calmS: 6, run: 1.7, pad: 0.45 } };

// ---- They remember (12-24; docs/NPC-LIFE-PLAN.md, Claude's own additions, 10; server/systems/remember.js). A person
// keeps what a player did to them, or for them - by the clock, on the server only (never saved: a restart forgets).
//   robbedS   a clerk you robbed knows you this long - a day of the game's clock (constants.js DAY_LOOP_S): back in
//             their shop the bat is out before you speak (those with a bat in them: not a timid one, not a bank's
//             teller), and a gun pointed at them again gets no hands up and no money - batS and they are round the
//             counter at you, chasing as long as any clerk with a bat does (ROB_BAT.chaseS)
//   hitS      someone you hit keeps their distance this long: nearer than shyPx and they are off the other way (a tough
//             one stands and tells you to walk on), asked again no sooner than shyGapS
//   goodS     someone you were good to - the wallet handed back, the one you helped up, a busker's coin - says hello by
//             your name this long, when you pass within helloPx of them, no sooner again than helloGapS
//   regular   a shop you buy at this many times (visits buyGapS apart, each one remembered goodS) knows you by name too
//   seePx     how far round a player the people who remember are looked for; batBackS: you have gone - this long and
//             the bat is back under the counter; most: so many things remembered at once, the oldest forgotten first
export const REMEMBER = {
  robbedS: 1200, batS: 0.4, batBackS: 4, clerkGapS: 45,
  hitS: 240, shyPx: 110, shyGapS: 6, shyTiles: [6, 4],
  goodS: 1200, helloPx: 90, helloGapS: 90, regular: 3, buyGapS: 60,
  seePx: 170, most: 300,
  // ({name}: the player's)
  hello: ['Hello again, {name}!', '{name}! Good to see you.', 'Hey, {name}!', 'There\'s {name}!'],
  thanks: ['{name}! Thank you again.', 'That was kind of you, {name}.', 'I won\'t forget that, {name}.'],
  regulars: ['Back again, {name}?', 'The usual, {name}?', 'Good to see you, {name}.', '{name}! What can I get you?'],
};

// ---- A ring round a fight (12-24; the same plan, 9; server/systems/ring.js). Two people at it with their fists near a
// player - the street's own quarrel come to blows, or a player and someone who gave it back: the people about stop.
//   seePx     a fight this near a player; closePx: the two of them within this of each other; rings: so many at once
//   joinPx    passers-by at a loose end within this are asked, once a fight: joinP of them come, by temperament (timid,
//             ordinary, tough) - most: so many round one fight (the phones held up further off are npc.js's)
//   r         how far from the two the front row stands, gap: radians between two places tried, elbow: px between
//             two people's places; back: a second row this much further out, when the front is full where they are
//   tooNear   the fight has come within this of someone: they step back to a new place; far: it has left them
//             this far behind: they come after it - neither sooner than reslotS after their last move
//   drift     the two have taken it this far from where the ring last was - and again within chaseS, twice running:
//             it is a chase now, and nobody runs after it
//   shoutS    one of them has something to shout about this often; afterS: over, they stand this long and go
//   gunPx     a gun in one of the two's hands, anyone within this pointing one, a shot: every one of them runs, and
//             that fight gathers nobody again for againS; goneS: no player near this long and it is nobody's show
export const RING = {
  seePx: 320, closePx: 80, rings: 3,
  joinPx: 240, joinP: [0.2, 0.6, 0.8], most: 6,
  r: [58, 76], gap: 0.55, elbow: 26, back: [14, 28], tooNear: 30, far: 140, reslotS: 1.5, drift: 56, chaseS: 4,
  shoutS: [2.2, 4.2], afterS: [1.5, 4],
  gunPx: 280, againS: 40, goneS: 3,
};

// ---- NPC reactions: a ladder, not fight-or-flee (the owner's go, 11-27; docs/tasks/NPC-REACTIONS-DESIGN-2026-11-26.md;
// server/systems/react.js) - part 1, civilians on foot. Every reaction climbs the same steps - 2 back off / warn, 3 run,
// hide or call it in, 4 draw (an armed one: the weapon on you, no shot yet), 6 fight - and a person's temperament says
// how far up they go: timid (0) stop at 3, ordinary (1) at 2 for a shove and 3 for worse, tough (2) warn and then use
// their fists, armed (3: carrying a weapon) draw first. How bad it is (sev: 1 a shove, 2 a weapon - a blade swung, a gun
// pointed at them - 3 gunfire) sets where they start. Again from the same one within memoryS: a step further.
export const REACT = {
  // the temperament by kind of person (the rest ordinary); a persona's tough ones are tough (personas.js)
  temper: { senior: 0, socialite: 0, executive: 0, drunk: 1, sweeper: 1, casual: 1, hustler: 2, construction: 2, athlete: 2 },
  rough: 0.55, lux: 0.55,     // a rough district (tier rough / red) makes someone a notch bolder this often, a rich one (lux) a notch more timid
  spread: 0.15,               // and each person their own way: a notch either side this often (seeded by who they are)
  memoryS: 20,                // the same one again within this: a step further up
  warnS: 2.4, warnPx: 38,     // backing off, hands up or squared up: how long; closer than this and it's over - run (or a tough one swings)
  backPx: 0.4,                // backing off: at this share of a walk
  hidePx: 70, hideS: 9,       // cover within this (a parked car, a wall) on the far side from the trouble: crouched there this long
  hideChance: 0.6,            // of those who'd run with cover that close, this many hide instead
  callChance: [0.5, 0.35, 0.15, 0.1],   // by temperament: on the phone to the police as they run or hide (the call is law.js's witness report)
  callS: 6,
  drawS: [1.6, 2.6],          // armed: the weapon up and on them this long before any shot (step 4) - unless they hit again
  aimPx: 260, aimCone: 0.35,  // a gun pointed at someone within this and this many radians of them: they've seen it (sev 2)
  // step 5, cover (part 2): an armed one fighting someone with a gun gets behind a still car within coverPx first, then
  // fires over it - crouched coverDuckS, up and shooting coverFireS (up, they can be hit: a shot just over the car finds
  // them - combat.js); the fight further off than coverFar, the other with no gun, the car moved: out of cover
  roadArgueS: 3.5,           // a bump on the road (part 4): stopped this long, the horn and a word - again and they floor it, or (tough, armed) get out
  coverPx: 150, coverFar: 520, coverDuckS: 1.1, coverFireS: 1.5, coverRetryS: 4,
  // a wall's corner, for an officer with no car to get behind (12-24): looked for along `dirs` straight lines out from
  // where they stand, a spot every `ring` px as far as `px` - the nearest one out of the suspect's sight that has a step
  // beside it (one of `step` px, sideways to the suspect) in their sight, between `near` and `far` px from them - and
  // `spare` px of that step still out of it; looked for again after retryS
  corner: { dirs: 12, ring: 16, px: 128, step: [20, 32], spare: 7, near: 90, far: 320, retryS: 2.5 },
  // (12-24, the owner: "they may approach you aggressively and chew you out and maybe take a swing at you and then walk
  // away ... or maybe they run and fall down then get back up")
  // a tough one hit with a fist the first time: this share come at you - a word in your face, this share of those one
  // swing - and walk off (the rest square up where they stand, as before); nearer than confrontPx to have their say,
  // done in confrontS at the most
  confront: 0.55, swing: 0.5, confrontPx: 34, confrontS: 6, sayS: 1.2,
  // running away, by temperament (timid, ordinary, tough): this share trip - once, a moment after they set off - down
  // tripS on the pavement, then up and on
  trip: [0.22, 0.12, 0.04], tripAfterS: [0.5, 1.6], tripS: 1.1,   // (a street running from gunfire is thirty people: a few of them, not a pile)
  sayGap: 1.6, sayNear: 300, saySame: 2,   // word bubbles: no more than this many within this many px in this many seconds
  lines: {
    robber: ['Everybody down! This is a robbery!', 'Hands where I can see them!', 'Empty the register - now!', 'Nobody moves, nobody gets hurt!'],
    club: ['You picked the wrong bar!', 'Hey! That\'s one of ours!', 'You\'re dead, pal!', 'Get him!', 'Nobody touches the club!'],
    warn: ['Whoa, easy!', 'Hey - I don\'t want trouble!', 'Okay, okay!', 'Take it easy!'],
    tough: ['Back off.', 'Walk away.', 'You want some?', 'Not today.'],
    draw: ['Drop it!', 'Back off - now!', 'Don\'t make me do this!'],
    aim: ['Don\'t shoot!', 'Please - easy!', 'Whoa whoa whoa!'],
    hide: ['Get down!', 'Somebody call the cops!'],
    road: ['Hey! Watch it!', 'Are you blind?!', 'Learn to drive!', 'Unbelievable...'],
    // (they remember - remember.js: the clerk you robbed, back in their shop - one with a bat in them, a timid one; the
    // bat coming round the counter; someone you hit, when you come near them again)
    memClerk: ['You again.', 'I remember you.', 'Not in my store. Not twice.', 'One more step. Go on.'],
    memTimid: ['Oh no. Not you.', 'Please - not again.', 'I don\'t want any trouble.'],
    memBat: ['I said not twice!', 'Not this time!', 'Out! OUT!'],
    memShy: ['Stay away from me.', 'Not you again.', 'Keep away!', 'Leave me alone.'],
    // (a ring round a fight - ring.js: someone in it with something to shout; a gun; over)
    ring: ['Fight! Fight!', 'Go on, then!', 'Ooooh!', 'Did you see that?', 'Get up! Get up!', 'Again!', 'Somebody stop them!', 'My money is on the other one.'],
    ringGun: ['Gun!', 'Gun! Run!', 'Get out of here!'],
    ringLaw: ['Police!', 'Cops - go!', 'Here they come!'],   // (the player in it is wanted, or an officer comes up on foot: ring.js law)
    ringOver: ['Show is over.', 'That is that, then.', 'Somebody call someone.'],
    // (the police in a fight - tactics.js; police.js: hit and falling back, calling it in, moving up, a runner)
    copHit: ['I\'m hit!', 'Officer down!', 'I\'m hit - cover me!'],
    copBackup: ['Shots fired - send backup!', 'We need more units here!', 'All units - shots fired!'],
    copMove: ['Moving up!', 'Cover me!', 'Going round!'],
    copCover: ['Covering!', 'Go - I\'ve got you!', 'Got you covered!'],
    copDown: ['Officer down!', 'I\'m down!', 'I can\'t move!'],
    copGot: ['I\'ve got you!', 'Hang on - coming!', 'Stay with me!'],
    copSafe: ['Stay down!', 'You\'re alright - stay here!'],
    copRun: ['Stop! Police!', 'They\'re running!', 'On foot - after them!'],
    copClear: ['Get down!', 'Out of the way!', 'Move - get clear!', 'Clear the street!'],   // (a bystander in an officer's line: police.js, TACT.crowd)
    // (someone giving themselves up - giveup.js: seen standing there with their hands up; the cuffs going on)
    copHands: ['Hands! Keep them up!', 'Don\'t move - stay right there!', 'Hands where I can see them!', 'Nice and easy - don\'t move!'],
    // (a stand-off's voice - standoff.js: the loudhailer, the going in, the hands that came up in time)
    copHail: ['This is the police! The building is surrounded!', 'Police! We have the place surrounded!', 'This is the police - there is no way out!'],
    copGoIn: ['Going in!', 'Go, go, go!', 'Move in!'],
    // (witnesses point - witness.js: an officer who has lost someone asks, and the one who saw them go says)
    copAsk: ['Which way did they go?', 'Did you see where they went?', 'Anyone come running through here?'],
    sawThere: ['That way!', 'Down there - just now!', 'They went that way!', 'Over there - I saw them!'],
    copGave: ['Hold your fire!', 'Hands are up - hold your fire!', 'Easy - they are giving up!'],
    copCuff: ['Smart. Hands behind your back.', 'Easy does it - you did the right thing.', 'That\'s it. Nobody gets hurt.'],
    // (the gangs in a fight - gangfight.js, tactics.js GANG: the one who walks it up to you, one hit and breaking off,
    // the shout that brings the crew)
    gangRush: ['Get \'em!', 'You\'re done!', 'Come here!'],
    gangHit: ['I\'m hit!', 'Ahh - I\'m out!', 'Cover me!'],
    gangCall: ['Yo! Get over here!', 'Bring everybody!', 'We need bodies down here!'],
    gangScatter: ['Five-O! Scatter!', 'Cops! Go, go!', 'Too many of them - move!'],
    gangCar: ['There they are!', 'Light \'em up!', 'Out, out, out!'],
    // (a corner's lookout - lookout.js: the whistle for the police, and for someone the gang has a score with; the car
    // that comes for a grudge - grudge.js: a word as they get out)
    gangWhistle: ['Fweet-fweet! Five-O!', 'Fweet! Cops - heads up!', 'Fweet-fweet! Blue coming in!'],
    gangWhistleFoe: ['Fweet! Heads up - company!', 'Fweet-fweet! Eyes up!', 'Fweet! That one\'s back!'],
    gangGrudge: ['Remember us?', 'This is for the corner!', 'Told you we\'d find you!'],
    // (the street's small happenings with a voice - happenings.js: the dropped wallet's owner a little way on, and back)
    walletGone: ['My wallet!', 'Where\'s my wallet?', 'Oh no - my wallet!'],
    walletFound: ['There it is!', 'Oh, thank goodness.', 'Got it!'],
    // (...a quarrel before a fight: the one who starts it, the answer, the shove, the one who walks off, the last word)
    // (...a clerk who is not having it: robbery.js)
    clerkBat: ['Get out of my store!', 'Not today. Out!', 'You picked the wrong store!', 'Out! Now!'],
    // (...someone hit who comes at you for it, has their say, and walks off)
    chew: ['What is your problem?!', 'You think that\'s funny?', 'Try that again. Go on.', 'Are you out of your mind?'],
    walkoff: ['Yeah. Thought so.', 'Not worth my time.', 'Idiot.', 'Stay away from me.'],
    quarrelA: ['Watch where you\'re going!', 'Hey! You bumped me!', 'What\'s your problem?', 'You looking at me?'],
    quarrelB: ['What did you say?', 'You talking to me?', 'Back off!', 'Say that again!'],
    quarrelShove: ['Don\'t touch me!', 'Hey!', 'Get off me!'],
    quarrelLeave: ['Forget it.', 'Not worth it.', 'Whatever.'],
    quarrelAfter: ['Yeah, walk away!', 'That\'s what I thought!', 'Keep walking!'],
  },
};
