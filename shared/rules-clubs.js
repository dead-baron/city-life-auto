// THE CLUBS (docs/HEISTS-AND-MISSIONS-PLAN.md part 4, "Factions, clubs and exclusive rooms"; the owner, 12-27 11:43: "you can
// gain access to exclusive buildings or factions or clubs", and to the plan, 12-28: "Let's do it."). Four of them, each
// behind a counter that is in the city already - no new building, no world update. Joining is free and for good; what
// opens the door is what you have done (a title at a tier, or a career's rank). Nothing in them hits harder or runs
// faster: a member gets work done for them, a word, company, and something to wear. server/systems/clubs.js runs them.
//   at      the kinds of place whose counter it is behind
//   need    any one of these opens it: { t: a title, tier } or { c: a career, rank: the rank's name }
//   only    'hunter' (licensed) | 'badge' (on duty): while you are that, and not otherwise
//   word    who it is for, in a few words (the counter's row says it to everyone else)
//   piece   the piece of clothing a member gets (shared/lookcore.js); the riders' is by club: cuts
export const ROOMS = {
  back: { id: 'back', name: 'The Back Room', at: ['fence'], need: [{ t: 'thief', tier: 1 }, { c: 'crime', rank: 'Captain' }], word: 'for a Skilled Thief, or a Captain in crime', piece: 'Back Room coat' },
  bond: { id: 'bond', name: "The Bondsman's Office", at: ['courthouse'], need: [{ t: 'bounty', tier: 1 }], only: 'hunter', word: 'for a Skilled Bounty Hunter with a license', piece: "Bondsman's duster" },
  squad: { id: 'squad', name: 'Major Crimes', at: ['police'], need: [{ c: 'police', rank: 'Sergeant' }], only: 'badge', word: 'for a police Sergeant and up, on duty', piece: 'Major Crimes windbreaker' },
  ride: { id: 'ride', name: 'The riders', at: ['roadhouse'], need: [{ t: 'driver', tier: 1 }, { t: 'racer', tier: 1 }], word: 'for a Skilled Driver or Racer', cuts: ['Ashcrow cut', 'Drifter cut', 'Jackal cut'] },
};
// which club a title leads to (its page in the Titles app says so)
export const ROOM_OF = { thief: 'back', bounty: 'bond', driver: 'ride', racer: 'ride' };

// THE BACK ROOM: somebody does a setup of yours for you - one a day, a job whose way you have picked
export const BACK = { setup: 1000 };
// THE BONDSMAN: a word on a posting you have taken - where they really are, not the district they were seen in
// ...the wall: everybody you bring in alive, by how dangerous they were; `legends` of the last kind and the hat is yours. And
// what a hunter needs to do it: the net launcher and its nets, a member's price (off: that share less than the gun shop's)
export const BOND = { word: 250, legends: 3, legendPiece: "Manhunter's hat", off: 0.25 };
// MAJOR CRIMES: the big jobs going on now, each to answer. Two or more of the squad within nearPx of it when it fails, and
// everyone of them who answered is paid (into the bank, dayMost times a day)
// The board of what is back: stolen loads brought in this week by everybody on duty, and your own; `back` of your own in a week pays
// backUsd and backXp once that week - the first time, the cap
export const SQUAD = { back: 5, backUsd: 2500, backXp: 40, backPiece: 'Commendation cap', bonus: 600, xp: 12, nearPx: 2600, dayMost: 4 };
// THE RIDERS: out with the club and home again, on two wheels. By how much of the way you were within nearPx of the
// leader: `least` of it to be paid at all, the whole pay for `full` of it. restS: the next one pays this much later
export const RIDE = { pay: 700, xp: 25, nearPx: 620, least: 0.5, full: 0.85, restS: 2700, everyS: 900 };
