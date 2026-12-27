// One way of fighting with sense, for the police, the gangs and quick play's bots (the owner, 12-23 23:09: "I want
// cops to hide behind objects and cars and feel more alive and strategic ... Some will charge you and try to tackle you,
// some are more aggressive than others ... working together ... calling for backup when they're losing a fight ...
// reacting appropriately to what threat they're posed with"; docs/NPC-LIFE-PLAN.md). The numbers, and who is which kind.
// Pure and small: the server's systems apply it (police.js, react.js), and an arena's bots will.
//   kinds      an officer is one of three, fixed for them by who they are: careful (cover first, hangs back, falls back
//              when hurt), steady, bold (the one who charges and dives - less cover, never falls back)
//   cover      added to the share of a wanted level's officers who take cover against a gun (rules.js COP_LEVEL cover)
//   underFire  the least share who take cover once the suspect has been shooting at them - the bold excepted
//   activeS / coverMost  cover is for active shooting: only while the suspect fired this long ago or less (or has been
//              hitting them), and never more than this share of each kind
//   perCar     officers behind any one car
//   stopPx     a unit pulls up this far from a suspect with a gun out, its car side cover (190 px from anyone else)
//   pinnedS    hit behind cover: head down this long
//   hurt       the share of their health under which one falls back to cover and calls it in
//   standPx    how near they close before they stand and shoot (careful ones stay further off)
//   flankPx / flankFrom  the steady and the bold come round to one side: aimed this far off the line, from this far out
//   dive       a bold one dives at you from this much further than the others (x TACKLE_PX) - in a chase, when you
//              have empty hands: nobody rushes a gun
//   lane       fire discipline: nobody shoots through a colleague - one stood within px of an officer's line to the
//              suspect, between the two, and the officer holds fire and steps to one side for stepS; the one in
//              front, if they are standing to shoot, takes a knee and is fired over. Officers are looked for within
//              farPx of the suspect. (And an officer's stray round passes other officers by: combat.js.)
//   armedS     a suspect who hurt someone is dangerous this long after; with empty hands and that long quiet they are
//              run down and tackled, not shot (up to four stars - at five it is as it was)
//   backup     an officer down or falling back, or the unit's last one standing: units more sent at once, at most
//              `most` over what the stars send, for forS seconds; a unit calls at most every everyS
//   bound      in turn (12-24): every everyS it is one officer's turn in their unit; with a colleague on their feet who
//              has a line to the suspect they move for moveS at the most - px nearer (not the careful; nobody nearer
//              than `close` x their own standPx) and rad round the suspect to their side - not firing, while the
//              colleague's shots come at `gap` x their usual wait. Not from inside minPx of a gun, nor from beyond
//              maxPx; a move shorter than leastPx is not made
//   down       an officer under `hp` of their health goes down where they stand; the nearest colleague within fromPx
//              with over `fit` of theirs pulls them back - hold taken at holdPx, walked at `pace` of a walk to the far
//              side of the unit's car (if it is within carPx) or a way back from the suspect; let go after giveUpS;
//              up again upS after the danger is over
//   crowd      a bystander in the line (12-24): someone who is no part of it where the round could go - within `px`
//              of the line from the officer (from nearPx in front of them), wider by the weapon's spread at their
//              aim for every px of distance, movePx more for an officer on the move; as far as pastPx beyond the
//              suspect, or - where the round can miss them, its spread at the suspect over missPx - on to the
//              weapon's range (beyondPx past them at the most) - and the shot is not taken: a step to
//              their side for stepS, "Get down!" at most every sayS (and one just standing there runs for runS).
//              The police, up to `stars` stars: SWAT, the FBI and the army do not wait. A suspect with empty hands
//              they could not shoot at for that reason is run down and tackled instead, for tackleS at a time.
//              Behind a car or a corner with no line for leaveS (looks no more than gapS apart), they come out
//              from behind it for one, and stay out outS
export const TACT = {
  kinds: [['careful', 0.3], ['steady', 0.45], ['bold', 0.25]],
  cover: { careful: 0.35, steady: 0, bold: -0.3 }, underFire: 0.6, perCar: 2, stopPx: 300, pinnedS: 1.3,
  // COVER IS FOR ACTIVE SHOOTING (12-25; the owner, 15:12: "they don't always have to take cover, they should be taking
  // cover (not always some act differently) if there's active shooting"): the shares above apply only while the
  // suspect has fired in the last `activeS` or has been hitting the police - a gun that is only out sends nobody behind
  // a car - and even then no more than `coverMost` of each kind go: the rest stand, close in, come round.
  activeS: 12, coverMost: { careful: 0.9, steady: 0.75, bold: 0.4 },
  hurt: { careful: 0.55, steady: 0.35, bold: 0 }, standPx: { careful: 240, steady: 180, bold: 150 },
  flankPx: 150, flankFrom: 200, dive: 1.35, armedS: 20,
  lane: { px: 16, farPx: 460, stepS: 0.35 },
  backup: { units: 1, most: 2, forS: 90, everyS: 25 },
  bound: { everyS: 5, moveS: 1.8, px: 70, rad: 0.5, close: 0.8, minPx: 120, maxPx: 360, leastPx: 40, gap: 0.6 },
  down: { hp: 0.15, fit: 0.5, fromPx: 320, carPx: 260, holdPx: 16, pace: 0.7, giveUpS: 18, upS: 12 },
  crowd: { px: 16, bodyPx: 11, nearPx: 1, movePx: 10, missPx: 10, pastPx: 40, beyondPx: 300, stepS: 0.35, stars: 4, sayS: 5, runS: 6, tackleS: 2.5, gapS: 2, leaveS: 3, outS: 8 },
  // THE POLICE'S VOICE IN A FIGHT (12-25; the owner, of the staged shootout's pictures: "a lot of cops are talking at once
  // which I think will get visually overwhelming ... a few periodic speech bubbles would be a good detail but not all
  // the cops talking at once"). One voice at a time (react.js copSay): a line from any officer within `px` of the last
  // one waits `gapS` after it - a bubble's 2.6 s on the page and a breath; the same kind of line again only after
  // `sameS`; an officer hit, the call for more, the call to someone in the line cut in after `urgentS`; an officer
  // down and the words to someone giving themselves up are always said (not twice in `urgentS`); the answer to a call
  // ("Moving up!" - "Covering!") is one exchange, said `answerS` after it by the one called to.
  voice: { px: 900, gapS: 5, urgentS: 2.5, sameS: 12, answerS: 0.6 },
};
const hash = (n, k) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// which kind someone is: the same every time they are asked
export function kindOf(id) {
  let r = hash(id | 0, 77);
  for (const [k, share] of TACT.kinds) { if (r < share) return k; r -= share; }
  return 'steady';
}
// a share of a second or two of their own, so a line of them behind cars does not bob up as one (0 .. span)
export const phaseOf = (id, span) => hash(id | 0, 31) * span;
// the share of a kind who take cover against a gun: the level's own (rules.js COP_LEVEL cover) moved by the kind - and
// once the suspect has been shooting at them (hot), most of them whatever the level, the bold excepted
// (active: there is shooting - the suspect has fired, or has been hitting them. Without it nobody goes behind a car
// for a gun that is only out; with it, never all of them - coverMost: "not always some act differently", the owner)
export const coverShareOf = (kind, levelCover, hot, active = true) => (active ? Math.min(TACT.coverMost[kind], Math.max(hot && kind !== 'bold' ? TACT.underFire : 0, levelCover + TACT.cover[kind])) : 0);
// a number from 0 to 1 that is this person's own for a question k - the same every time it is asked
export const rollOf = (id, k) => hash(id | 0, k);
// which side they come round by: -1 or 1
export const sideOf = (id) => (hash(id | 0, 53) < 0.5 ? -1 : 1);

// ---- the gangs, on the same three kinds - louder and looser than the police (the owner, 12-23 23:09: "Gang NPCs should
// also have a behavior overhaul similar to the cops but with more gang member or criminal attributes and
// characteristics"; server/systems/gangfight.js) -----------------------------------------------------------------------
//   standPx   how near they come before they stand and shoot: a bold one walks it right up to you, firing
//             (and never gets behind a car - the careful and the steady do, against a gun)
//   hurt      the share of their health under which one breaks off - away from you, a shout - for breakS seconds
//             (above rules.js NPC_CRITICAL, 0.3, under which anyone but an officer stops fighting and limps off - a
//             bold one fights on until then)
//   awayPx    ...as far as this from you and no further: out of the shooting, not out of the fight
//   back      the chance they then come back for more (else they are gone); a bold one never breaks off
//   crew      the crew that comes running when one of theirs breaks off hurt or is put down, on their turf or within
//             turfPx of a place of theirs: n of them from fromPx out, where nobody is looking and with a straight
//             way in on foot (`tries` places looked at; none - nobody comes this time) (a fight lets go of
//             anyone past 650 px - npc.js; one on their way in is held to reachPx instead); for whoever they are
//             after at most `most` times, everyS seconds apart, forgotten after forgetS - and to any one place
//             (a square of placePx) one crew in everyS, whoever it is for
//   car       the crew arrives by car this share of the time (12-24): one of `models` from a junction fromPx away where
//             nobody is looking, driven at `speed`, pulled up stopPx from whoever they are after - everyone out, the
//             car left there; on its way no longer than giveUpS
//   scatter   the police in force (12-24): `force` officers or more on foot within px of a gang member fighting one,
//             and `ratio` times the gang's own within gangPx - the share of each kind who break and run (fixed for a
//             member), each their own way (spread radians of it), for S seconds, and not drawn back for quietS;
//             looked at every everyS by each of them
//   lookout   a corner keeps a lookout (12-24; server/systems/lookout.js). The corner: by a place of theirs on their
//             ground, whoever of them is at a loose end within gather.px of it comes to stand about its front -
//             the gather.most nearest it who have a straight way there on foot, its lookout one of them (held
//             up gather.walkS on the way: let be for gather.noS); the rest walk their ground as ever, and move on
//             - inside gather.inPx of it, stood gather.idleS at a spot, another spot every gather.moveS. `least` or
//             more of them on their ground - at their place atPlace is enough: there are seldom more of them about
//             - within half of cellPx of one of them and nearPx of a player (a post is kept while that many are
//             within cellPx of where it was set), and one of their own - nobody new -
//             stands at the end of the block: outPx from them along their street (no further than streetPx off it)
//             toward its nearer junction, on the pavement, looking out; given up for a while (noS) if they are not
//             there in walkS. Twice a second (everyS; the corners are looked for every scanS) they look seePx about
//             them, with a line to it: an officer on foot, a police car coming their corner's way at carPxS or
//             more, someone the gang has a score with (grudge.js), a war's fighter of another crew - and it is the
//             whistle. Everyone of the corner within hearPx of the lookout who is at a loose end: the careful off
//             for goS, the steady down behind a car or a wall within coverPx for coverS (nothing there: off, as the
//             careful), the bold turned to face it for faceS. A whistle is for someone arriving: not again
//             thereabouts for quietS, whoever is at the post by then - nor for the same one for sameS
export const GANG = {
  standPx: { careful: 240, steady: 170, bold: 90 },
  hurt: { careful: 0.7, steady: 0.5, bold: 0 }, breakS: [5, 9], back: { careful: 0.4, steady: 0.8, bold: 1 },
  awayPx: 430,
  crew: { n: [2, 3], fromPx: [700, 950], reachPx: 1100, everyS: 75, turfPx: 900, most: 2, forgetS: 300, tries: 48, placePx: 1600 },
  car: { share: 0.5, models: ['lowrider', 'lowrider', 'sedan'], fromPx: [900, 1500], speed: 330, stopPx: 230, giveUpS: 40 },
  scatter: { force: 4, ratio: 1.5, px: 520, gangPx: 420, share: { careful: 1, steady: 0.6, bold: 0 }, spread: 1.6, S: [12, 18], quietS: 60, everyS: 0.5 },
  lookout: { least: 3, atPlace: 2, cellPx: 560, nearPx: 1000, gather: { px: 900, inPx: 170, most: 5, idleS: [5, 12], moveS: 30, walkS: 30, noS: 60 }, outPx: [170, 380], streetPx: 420, walkS: 25, noS: 60, seePx: 520, carPxS: 60, hearPx: 560, goS: [4, 7], coverPx: 150, coverS: 10, faceS: 6, quietS: 45, sameS: 240, scanS: 2, everyS: 0.5 },
};

