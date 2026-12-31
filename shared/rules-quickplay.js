// Quick play (the owner, 12-23: docs/QUICKPLAY-PLAN.md; server/systems/quickplay.js). Short games reached from the
// phone, anywhere - never a way out of trouble: going in is the safe log-off's own count, three times as long.
//   waitS   standing still before you go in (his "maybe a 30 second timer"); the log-off's refusals and what calls it
//           off are the log-off's own (logoff.js blocker: wanted, a fight in the last minute, a ride, a crate)
//   fillS   waiting this long for another player, a bot takes the other side
//   safeS   back in the city where you stood: this long before anyone can hurt you
//   noticeS a player hears that a game was opened at most this often; never while wanted or in a fight
//   games   games running at once, the server over
//   arenas  deathmatches at once, waiting or under way (their bots are played on the server: deathmatch.js)
//   pay     dollars a game - beating a player, beating a bot, losing; day: the most in a day. About half of what
//           honest work pays by the hour at its best (a counter shift: rules-shifts.js): twenty duels an hour all
//           won against players is $1,200. No tickets: the VR games earn none (the owner, 12-24 10:32).
export const QUICK = {
  // waitS: the count before you go in (30 until 12-27; the owner: "a bit shorter like 15 seconds if you're not wanted or
  // in a fight" - and the wanted and the fighting are refused outright, as before). inviteS: how often one player may
  // invite everyone; inviteForS: how long an invitation stands in the others' menus. vr: the VR games listed on the
  // phone where the world has no arenas - off since 12-27 (the owner: the VR duel "should actually just be a VR game
  // you play at arcades or at home on a console"); a test of that old way in sets it.
  waitS: 15, fillS: 12, safeS: 3, noticeS: 120, inviteS: 120, inviteForS: 60, vr: false, games: 24, arenas: 6,
  pay: { win: 60, bot: 25, loss: 10 }, day: 1500,
  modes: {
    duel: { name: 'VR DUEL', line: 'a laser duel, first to five tags' },
    dm: { name: 'DEATHMATCH', line: 'six in an arena, everyone for themselves - first to twelve tags' },
    tdm: { name: 'TEAM DEATHMATCH', line: 'three a side - first team to twenty tags' },
    blade: { name: 'PLASMA DUEL', line: 'blade against blade: strike, guard, dash - first to five touches' },
  },
};
// what a game pays someone who has had `had` of the day's ceiling already
export const quickPay = (won, vsBot, had = 0) => Math.max(0, Math.min(QUICK.day - had, won ? (vsBot ? QUICK.pay.bot : QUICK.pay.win) : QUICK.pay.loss));

// ---- Quick play proper: sessions of the real game (the owner, 12-24 09:37 and 10:23; docs/QUICKPLAY-BUILD.md;
// server/systems/matches.js). Your own character in a custom arena, the mode's guns, bots in the empty places.
//   hp        everyone's health in a match - the same for all, whatever their own is in the city
//   respawnS  down this long, then back up at a spawn point; safeS: this long before anyone can hurt you there (and
//             you cannot fire)
//   overS     the result stands this long, then everyone is put back where they stood
//   outS      out of the arena's bounds this long: put back at a spawn point
//   ammo      rounds of each of the mode's guns - given again each time you come back up
//   a mode: seats; teams; to - the kills it is played to (a team's, in a team mode); matchS - or the clock; kit - the
//   mode's guns (the first is in your hands at the start); line - the menu's words
// BATTLE ROYALE's ring: its radius `rt` seconds into a round - the arena's whole floor (r0) until it starts to close,
// down to `end` when it is shut, and from there to nothing by the round's last second (so a round always ends)
export function ringAt(Y, r0, rt) {
  if (rt <= Y.ringAfterS) return r0;
  if (rt <= Y.ringShutS) return r0 + (Y.ringEnd - r0) * ((rt - Y.ringAfterS) / (Y.ringShutS - Y.ringAfterS));
  return Math.max(0, Y.ringEnd * (1 - (rt - Y.ringShutS) / Math.max(1, Y.roundS - Y.ringShutS)));
}
// how many of a wave come: wave from 1, people - how many of you there are
export const waveSize = (W, wave, people) => Math.max(1, Math.min(W.most, Math.round((W.first + W.more * (wave - 1)) * W.share[Math.max(0, Math.min(W.share.length, people) - 1)])));
export const MATCH = {
  hp: 100, respawnS: 2.5, safeS: 2, overS: 12, outS: 4, ammo: 600,
  // a bot in a seat, badly hurt, FIGHTS ON as a person does. The city's people stop fighting under NPC_CRITICAL of their
  // health (rules-page.js: 30%) and limp off for good - right for a street, and in a match it took a bot out of the
  // game while it still stood: measured 12-25, a third of a deathmatch's bot lives ended in a limp, three quarters of
  // SABER BATTLE's (two blows of three), and KING OF THE HILL's bots spent a quarter of their time up limping off the
  // hill. false: as it was. (A wave's people in SURVIVAL are the street's, not seats: they keep their limp.)
  botsFightOn: true,
  modes: {
    gdm: { name: 'DEATHMATCH', line: 'eight in an arena, everyone for themselves - first to fifteen', seats: 8, teams: false, to: 15, matchS: 300, kit: ['smg', 'pistol', 'shotgun'] },
    gtdm: { name: 'TEAM DEATHMATCH', line: 'four a side - first team to twenty-five', seats: 8, teams: true, to: 25, matchS: 360, kit: ['arifle', 'pistol', 'shotgun'] },
    // SURVIVAL (his list of 12-23: "survival wave like games"): up to four people on one side against waves of the
    // game's armed people. No bots take the empty places: it is played by one to four. on - the arenas it is played
    // in (those laid for that mode); atOnce - so many of it at once at the most (an arena is held as long as one
    // lasts: the others stay free for the matches). waves:
    //   first, more   how many in the first wave for a full four, and how many more each wave after it; share: what of
    //                 that comes for one, two, three, four of you (fewer of you, fewer of them - but not as few)
    //   most          of them up at once at the most
    //   firstS, restS the first wave comes this long after the start; the breath after one is put down to the last -
    //                 everyone who was down is back up, health and guns full
    //   dragS         a wave that has stood this long is outlasted: it counts as held, and the next comes on top of
    //                 whoever of it is still up - nobody waits a wave out behind a wall
    //   win           the waves held that count as a win (its pay); it goes on past them, to the clock or the last
    //                 of you: down, you are out until the wave is held - all of you down at once and it is over
    //   joinBy        someone can still go in while it is on this wave or an earlier one, if there is a place
    //   step, tiers   what a wave's people carry and how hard they are to put down against a person (hp: 1 is as
    //                 hard as you are), a tier every `step` waves
    gsv: { name: 'SURVIVAL', line: 'one to four of you against waves of them - hold eight to win', seats: 4, teams: false, to: 8, matchS: 900, kit: ['arifle', 'shotgun', 'pistol'], on: 'gdm', atOnce: 2,
      waves: { first: 4, more: 2, share: [0.5, 0.7, 0.85, 1], most: 14, firstS: 4, restS: 8, dragS: 75, win: 8, joinBy: 2, step: 2, tiers: [{ hp: 0.55, guns: ['pistol'] }, { hp: 0.7, guns: ['pistol', 'smg'] }, { hp: 0.85, guns: ['smg', 'shotgun'] }, { hp: 1, guns: ['arifle', 'shotgun', 'smg'] }] } },
    // BATTLE ROYALE (his list of 12-23: "Battle Royales"), an arena's size: eight, everyone for themselves, bots in
    // the empty places - ONE LIFE A ROUND, and a ring that closes on a point of the arena: outside it you lose health
    // until you are back in. The last one standing takes the round; the first to `to` rounds takes the match.
    //   ringAfterS, ringShutS  the ring starts to close this long into a round, and is shut (ringEnd px across its
    //                          half) by then; from there it closes to nothing by roundS - a round always ends
    //   ringDps                health a second lost outside it (of a person's hundred)
    //   betweenS               the breath after a round: who took it is said, then everyone is back up, fresh
    gbr: { name: 'BATTLE ROYALE', line: 'eight drop in, one life a round, the ring closes - first to three rounds', seats: 8, teams: false, to: 3, matchS: 540, kit: ['smg', 'shotgun', 'pistol'], on: 'gdm',
      royale: { roundS: 90, ringAfterS: 12, ringShutS: 65, ringEnd: 150, ringDps: 9, betweenS: 5 } },
    // COPS AND ROBBERS (his list of 12-23: "Cops and robber scenarios that set up more instant action"): four a side,
    // bots in the empty places. One side is THE CREW, the other THE POLICE: a bag of money lies at the arena's middle;
    // the crew scores by carrying it out to its own end, the police by nothing but stopping them. Half-way the sides
    // swap. The most bags out after both halves wins. Put down, you are back up in a moment, as in a deathmatch.
    //   halfS      a half's length; betweenS: the breath between the two - everyone back at their own end, swapped
    //   takeR      this near the bag takes it (the crew) or sends it back to the middle (the police, once it lies
    //              where a carrier fell); this near the crew's end with it: a bag out
    //   backS      a bag lying where a carrier fell goes back to the middle by itself after this long
    //   againS     after a bag is out the next lies at the middle this much later
    ght: { name: 'COPS AND ROBBERS', line: 'four a side - the crew runs the bags out, the police stop them, then you swap', seats: 8, teams: true, to: 0, matchS: 400, kit: ['smg', 'pistol', 'shotgun'], on: 'gtdm',
      heist: { halfS: 165, betweenS: 8, takeR: 36, backS: 12, againS: 3 } },
    // LAST ONE STANDING (the owner, 12-25 02:28: "more quick play games like last one to die"): eight, everyone for
    // themselves, bots in the empty places - A FEW LIVES EACH, and no rounds. Put down with a life left you are back
    // up in a moment, as in a deathmatch; with none you are out for good, and watch. The last one with a life takes
    // the match. It always ends: BATTLE ROYALE's ring, late - the whole floor until ringAfterS, shut by ringShutS,
    // nothing by roundS - and from there every life goes in the time the ring takes one (the clock is behind that).
    //   lives      each one's; joinS: someone can still walk into one under way this long after its start - into the
    //              place of a bot that has all its lives yet, and only such a one
    //   the ring's numbers are BATTLE ROYALE's own (ringAt, ringDps)
    // On the clock (it should never come to it): the most lives left, then the most put down, else nobody's.
    glo: { name: 'LAST ONE STANDING', line: 'eight drop in with three lives each - the last one with a life wins', seats: 8, teams: false, to: 0, matchS: 300, kit: ['smg', 'shotgun', 'pistol'], on: 'gdm',
      last: { lives: 3, joinS: 30, roundS: 240, ringAfterS: 120, ringShutS: 210, ringEnd: 150, ringDps: 9 } },
    // DROP ZONE (his list of 12-23: "Battle Royales", as the big ones are played: server/systems/dropzone.js): twelve land all over
    // THE RANGE - TANK WARS' level, twelve walled yards - with nothing but their fists; guns, rounds and medkits lie on the
    // ground; one life, one round, and BATTLE ROYALE's ring closes over the whole of it. Nobody can fire or be hurt for the first
    // calmS seconds: time to find something. The last one standing wins - and with
    // no person left in it, it is over. No guns to start with (kit: none). joinS: someone can still walk into one this long
    // after its start, into a bot's place. loot:
    //   kinds   what lies there and how many of it: gun - a weapon, tier - how good (a better one goes into your hands as you
    //           take it), heal - the share of your health it gives back; pic: the page's picture of it
    //   mags    magazines in each gun; r: this near it is yours, px
    //   bot     hurt: under this share of its health it wants a medkit, within `heal` px; better: a better gun this near is
    //           worth the walk; see: it sees someone this near with nothing between; roamS: it is off to another part of the floor
    //           this long at the most before it thinks again; near: no further off than this, until the ring closes
    // hp: more than a match's hundred - it is one life
    gdz: { name: 'DROP ZONE', line: 'twelve land on The Range with nothing - find a gun, mind the ring, be the last', seats: 12, teams: false, to: 1, matchS: 240, kit: [], on: 'gtw', hp: 180,
      royale: { roundS: 210, ringAfterS: 25, ringShutS: 135, ringEnd: 260, ringDps: 9, betweenS: 1 },
      loot: { calmS: 12, joinS: 12, mags: 3, r: 34, bot: { hurt: 0.5, heal: 900, better: 520, see: 430, roamS: 16, near: 700 },
        kinds: [{ gun: 'pistol', n: 9, tier: 1 }, { gun: 'smg', n: 7, tier: 2 }, { gun: 'shotgun', n: 6, tier: 2 }, { gun: 'rifle', n: 4, tier: 3 }, { gun: 'arifle', n: 4, tier: 4 }, { heal: 0.6, pic: 'medkit', n: 9 }] } },
    // GUN GAME (the owner, 12-25 02:28: "other quick play games that are popular" - this is one of the best known):
    // eight, everyone for themselves, bots in the empty places. Everyone starts on the same gun, and EVERY KILL MOVES
    // YOU ONE UP THE RACK (`ladder`: the game's own, the strongest first, a blade last) - the gun you held is gone,
    // the next is in your hands, full. The first to make a kill with the last of them wins. Put down, you are back
    // up in a moment on the gun you had reached. `to` is the rack's length (a kill a rung); on the clock, whoever is
    // furthest up it. The kit is the rack - and of it you hold only the one you are on (matches.js kitOf).
    ggg: { name: 'GUN GAME', line: 'eight in an arena - every kill is the next gun, the first through the rack wins', seats: 8, teams: false, to: 8, matchS: 300, kit: ['arifle', 'smg', 'shotgun', 'rifle', 'huntrifle', 'revolver', 'pistol', 'katana'], on: 'gdm',
      gun: { ladder: ['arifle', 'smg', 'shotgun', 'rifle', 'huntrifle', 'revolver', 'pistol', 'katana'] } },
    // SABER BATTLE (the owner, 12-25 02:28: "sabrr battles"; PLASMA DUEL stays the VR game it is - this is the real
    // game): your own character with the game's own Plasma Blade, in the colour you picked for it, and nothing else in
    // your hands. Eight, everyone for themselves, bots in the empty places; first to `to`. Everything is the game's
    // melee: the swing, the guard (held: a blow from the front is stopped whole - items.js plasma.guard - and you cannot
    // strike from it), the roll for a dash. hp: a fighter's health here, the mode's own - THREE CLEAN BLOWS put someone
    // down, where a match's hundred would be one (a blade's blow on a player is its dmg / PLAYER_GRIT, give or take a
    // sixth: two never reach it, three always do). saber - the bots' part:
    //   dashPx   a bot dashes (the game's roll, as yours) over the last of the way when the one it is after is this
    //            far off, from - to, with a clear walk to them
    //   dashS    and not again for this long, from - to
    // They guard as anyone with a blade does (rules.js NPC_GUARD.chance.plasma).
    gsb: { name: 'SABER BATTLE', line: 'eight with plasma blades and nothing else - strike, guard, dash; first to fifteen', seats: 8, teams: false, to: 15, matchS: 300, kit: ['plasma'], on: 'gdm', hp: 280,
      saber: { dashPx: [70, 170], dashS: [1.6, 3.4] } },
    // KING OF THE HILL (the owner, 12-25 02:28: "other quick play games that are popular"): four a side, bots in the
    // empty places, a team deathmatch's guns and arenas. A MARKED GROUND - the hill - lies in the arena, at its middle
    // first, and MOVES to another spot every `moveS` seconds. A side scores a point a second while ITS people, and only
    // its people, stand on it: with both sides on it (contested) or nobody on it, no one scores. First side to `to`
    // points - a minute alone on it; on the clock, the most. Putting people down scores nothing by itself - it clears the hill. hill:
    //   r        the hill's radius, px
    //   moveS    it lies this long in a spot (everyone is told `warnS` before it moves)
    //   spots    so many spots laid in an arena at the most: its middle, then others spread as far from each other as
    //            the floor allows - each one open floor both sides can walk to, and about as near the one side's end as
    //            the other's (fairK: the two ways differ by no more than this share of the way from end to end)
    //   botsOn   of a side's bots, so many go and hold it - fighting from it whoever they can see, back to it past
    //            `outK` of its radius - while the rest hunt
    // Someone just back up, in a match's moment of safety, neither holds it nor contests it.
    gkh: { name: 'KING OF THE HILL', line: 'four a side - hold the marked ground alone to score; first side to sixty', seats: 8, teams: true, to: 60, matchS: 300, kit: ['arifle', 'pistol', 'shotgun'], on: 'gtdm',
      hill: { r: 110, moveS: 40, warnS: 5, spots: 5, fairK: 0.35, botsOn: 3, outK: 0.8 } },
    // GUNSHIPS (his list of 12-23: "military helicopter battles and action and competitions"; 12-25 02:28: "attack
    // helicopter competitions"; server/systems/gunships.js): six attack helicopters - the game's own Hornet, nothing of
    // yours - in a ring of sky over open water, everyone for themselves, bots in the empty seats. The trigger fires the
    // gun under the nose: you aim by flying. Shot down, you are back in a fresh one in a moment. No guns of your own
    // (kit: none - you never leave the seat). air:
    //   model, level   the aircraft, and the height the match holds every one of them at (px - the camera is pulled
    //                  well back up there, and nothing on the water is part of it)
    //   ring, least    the ring of sky's radius (px); the smallest it may be where the open water is less (below that
    //                  the world has no sky for it, and the phone does not list the mode); away: this far of open water beyond
    //                  the ring, all round; skies: so many of them at the most, each a match's own
    //   ringDps        outside the ring an aircraft loses this much of its hull a second; wall: this far out it is
    //                  held - nobody flies off with one
    //   sep            two of the match's that come this near (px, middle to middle) are pushed apart, unhurt
    //   gun            every: seconds between rounds; dmg: hull a round takes; range, spread (rad): how far and how
    //                  true; sound: whose report and flash the page plays (items.js)
    //   bot            aim: the error in a bot's aim (rad, drawn afresh every thinkS); cone: it fires with its nose
    //                  this near the line; burstS, restS: a burst and the breath after it; close, strafe: how fast
    //                  it comes on from far off and how fast it works across the line once in range (shares of full
    //                  speed); near: closer than this it breaks off and comes round, for breakS; keep: it turns back
    //                  at this share of the ring
    gair: { name: 'GUNSHIPS', line: 'six attack helicopters in a ring of sky, everyone for themselves - first to eight', seats: 6, teams: false, to: 8, matchS: 300, kit: [], atOnce: 2,
      air: { model: 'gunship', level: 520, ring: 1150, least: 800, away: 450, skies: 2, ringDps: 70, wall: 420, sep: 150,
        gun: { every: 0.1, dmg: 20, range: 760, spread: 0.03, sound: 'arifle' },
        bot: { aim: 0.05, thinkS: 0.5, cone: 0.07, burstS: 1, restS: 0.5, close: 0.9, strafe: 0.4, near: 230, breakS: 1, keep: 0.8 } } },
    // GUNNERY (the same two lists: "military helicopter battles and action and competitions", "attack helicopter
    // competitions"; server/systems/gunnery.js): GUNSHIPS' sky (on) and GUNSHIPS' aircraft - and nobody shoots at anybody. Balloons
    // go round over the water, each on a circle of its own; burst them for points. First to `to` points, or the most when the
    // clock runs out. air: as GUNSHIPS' (ringDps 0: the ring's edge costs nothing here - `wall` px past it you are held;
    // gun.dmg is not read: a balloon counts rounds; bot.ease: a multiple of the error and the thinking time, a seat's each).
    // hunt:
    //   kinds   n: so many of it up at once; r: its radius, px; pts; hits: rounds to burst it; spd: how fast it goes (px a
    //           second); rho: the radius of the circle it goes round, px
    //   backS   another of the kind comes up this long after one is burst; rim: they keep inside this share of the ring;
    //           slack: px a balloon is wider to a round than to the eye
    ggn: { name: 'GUNNERY', line: 'six attack helicopters and a sky full of balloons - nobody is shot at, first to eighty points', seats: 6, teams: false, to: 80, matchS: 240, kit: [], on: 'gair', atOnce: 2,
      hunt: { rim: 0.86, slack: 6, backS: [0.8, 2.4], kinds: [
        { id: 'red', n: 6, r: 44, pts: 1, hits: 3, spd: [15, 50], rho: [60, 260] },
        { id: 'blue', n: 3, r: 36, pts: 3, hits: 4, spd: [80, 130], rho: [160, 460] },
        { id: 'gold', n: 1, r: 28, pts: 8, hits: 4, spd: [190, 240], rho: [320, 700] }] },
      air: { model: 'gunship', level: 520, ring: 1150, least: 800, away: 450, skies: 2, ringDps: 0, wall: 140, sep: 150,
        gun: { every: 0.1, dmg: 0, range: 760, spread: 0.02, sound: 'arifle' },
        bot: { aim: 0.11, thinkS: 1, cone: 0.09, burstS: 0.45, restS: 2.1, close: 0.6, strafe: 0.25, near: 170, breakS: 1.2, keep: 0.94, ease: [0.8, 1, 1.25, 1.5, 1.8, 2.1] } } },
    // TANK WARS (his lists of 12-23 16:51 and 12-25 02:28: "tank wars"; server/systems/tankwars.js): six Ironclads - the
    // game's own (shared/vehicles.js tank), nothing of yours - in a level made for them, EVERYONE FOR THEMSELVES, bots in
    // the empty places. Nobody is on foot: a seat is its tank, the hatch stays shut until the match is over, and a tank
    // put out of action is its driver down - back in a fresh one at a spawn point MATCH.respawnS later. No guns in the
    // kit: the fight is the cannon's (rules.js TANK - its reload, its shell's speed, range and blast). Played only in
    // an arena laid for it (the site's `modes`): where there is none the phone does not list it.
    //   shells   direct hits a fresh tank takes (in the city an Ironclad takes six: vehicles.js tank `rockets`)
    //   wreckS   a wreck burns where it stands this long, then it is cleared away - cover for a moment, never a wall
    //   creditS  a tank finished by its own shell, or by nobody's doing, is the point of whoever else hit it within this
    //   apartPx  a fresh tank is put down at least this far from every other tank and wreck, where it can be
    //   bots     at the ladder's sixth level (shared/dmbots.js LADDER: a lower level's ease stretches the waits and the
    //            errors, a higher one's shortens them - a player's level moves with their wins and losses against bots)
    //     seeS            from first seeing someone to the first shell at them
    //     aimErr, leadK   how far off the gun is laid at the most (rad); how much of a moving tank's lead it takes
    //     standPx         it closes to this and fights from there; rangePx: it fires no further than this; shyPx: nearer
    //                     than this it backs off before it fires (a shell that close is the firer's own blast too)
    //     stuckS, backS   meant to move and has not for stuckS: backS in reverse, turning, then another way
    //     boredS          no shell away and no ground covered for this long: off to another part of the floor
    gtw: { name: 'TANK WARS', line: 'six Ironclads, everyone for themselves - first to eight', seats: 6, teams: false, to: 8, matchS: 360, kit: [],
      tanks: { shells: 3, wreckS: 9, creditS: 10, apartPx: 240, bots: { seeS: 0.7, aimErr: 0.07, leadK: 0.85, standPx: 420, rangePx: 780, shyPx: 270, stuckS: 1.2, backS: 1.0, boredS: 4 } } },
    // THE WATER RACES (his list of 12-23 16:51: "plotted out races with vehicles and dirt bikes and boats and jet skis";
    // server/systems/courserace.js): eight on the water, everyone in the race's own craft - nothing of yours - bots in the
    // empty places, so many laps of a course of gates laid on open water with nothing else near. Through the gates in
    // order; the first home wins, and the rest have `graceS` to come in. Nobody is hurt and no craft is: you may lean on
    // each other. No guns (kit: none - you never leave the craft). `to` is laps x gates (a gate passed is a point). sea:
    //   model           the craft; laps, gates (to a lap); half: a gate's half width, px
    //   r, least        the course's outer radius, px; the smallest it may be where the open water is less (below that
    //                   the world has no water for it, and the phone does not list the mode); away: this far of open water
    //                   beyond it, all round, and from any ferry's way; seas: so many places for a race at the most
    //   wall            this far outside the course a craft is held
    //   bot             pace: a bot's top speed, the slowest's and the fastest's (shares of the craft's); wait: it starts
    //                   this long after the word, from - to; lane: how far off a gate's middle it takes it (a share of
    //                   its half width); pull: what being behind (ahead of) the people's best adds to (takes off) its pace
    //                   at the most, all of it at `far` gates; brake, ease: this near a gate that the way turns sharply after,
    //                   it gives up as much as `ease` of its pace
    gjs: { name: 'JET SKI RACE', line: 'eight jet skis, six laps round the gates - the first home wins', seats: 8, teams: false, to: 72, matchS: 210, kit: [], atOnce: 2,
      race: { model: 'jetski', laps: 6, gates: 12, half: 120, r: 1500, least: 900, away: 500, seas: 2, wall: 500, graceS: 25,
        bot: { pace: [0.8, 0.95], wait: [0.25, 0.9], lane: 0.6, pull: 0.08, far: 6, brake: 330, ease: 0.45 } } },
    gpb: { name: 'POWERBOAT RACE', line: 'eight speedboats, five laps round the gates - the first home wins', seats: 8, teams: false, to: 60, matchS: 210, kit: [], atOnce: 2,
      race: { model: 'speedboat', laps: 5, gates: 12, half: 150, r: 1500, least: 900, away: 500, seas: 2, wall: 500, graceS: 25,
        bot: { pace: [0.82, 0.96], wait: [0.25, 0.9], lane: 0.5, pull: 0.08, far: 6, brake: 330, ease: 0.45 } } },
    // ...AND ON LAND (the same list: "vehicles and dirt bikes"): the same race round a track laid through THE RANGE, TANK WARS'
    // level (courserace.js TRACKS) - so where there is no such level the phone lists neither, and one of the three is on it
    // at a time. race: track - which; cols: craft to a row on the grid; bot: slow - the share of its pace left in the
    // sharpest turn; dec: how hard it brakes for one (px a second a second); lean: how far it goes toward the
    // side of a gate the next one is on (a share of the gate); slide: pointing this far off (rad) at speed, the handbrake
    // brings it round (a car's); lostS: getting nowhere this long, it is put
    // back at its last gate. A bike's rider stays on it, whatever it hits.
    gdb: { name: 'DIRT BIKE RACE', line: 'eight dirt bikes, five laps through The Range - the first home wins', seats: 8, teams: false, to: 90, matchS: 240, kit: [], on: 'gtw',
      race: { model: 'dirtbike', track: 'range', laps: 5, gates: 18, cols: 4, graceS: 25,
        bot: { pace: [0.82, 0.97], wait: [0.25, 0.9], lane: 0.7, pull: 0.08, far: 8, slow: 0.5, dec: 420, lean: 0.55, lostS: 7 } } },
    grl: { name: 'RALLY RACE', line: 'eight rally cars, five laps through The Range - the first home wins', seats: 8, teams: false, to: 90, matchS: 240, kit: [], on: 'gtw',
      race: { model: 'rally', track: 'range', laps: 5, gates: 18, cols: 2, graceS: 25,
        bot: { pace: [0.7, 0.84], wait: [0.25, 0.9], lane: 0.5, pull: 0.08, far: 8, slow: 0.42, dec: 520, lean: 0.55, slide: 0.9, lostS: 7 } } },
  },
};

