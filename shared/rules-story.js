// THE STORY, chapter one: "The Favor" (docs/HEISTS-AND-MISSIONS-PLAN.md part 5; the owner to the plan, 12-28: "Let's do it.").
// Seven steps, played alone or, where a step is one of the Missions app's jobs, with whoever you ask along. Rosa, Deacon and
// Captain Reyes are the contacts everybody knows (rules-contacts.js) - the story needs none of their own jobs done, and no
// badge. Twice you choose, by what you do and not by a button; the last time you choose how it ends. What you chose is kept
// (profile.story.br), and it changes who writes to you afterwards, what they say and what you get to keep - never a number.
// server/systems/story.js runs it. Everything said is here, so it can be read, and changed, in one place.
//
//   id, t     a step and its title; who: the one who asks (a contact's key), say: their text; more: [who, text] a second one
//   sub       what to do, in a line (the app); cash: into the bank when it is done
//   legs      places to be, in turn: { at, hud (the card, 27 letters at most), act (the action button's words, or none: being
//             there is enough), calm (not while the police are after you), got: [who | '', line] }
//   meet      somebody who is there to be seen: { at, who (story.js LOOK), hi, bye (over their head: as you come, and at the end) }
//   car       a car to fetch (its model) and bring to `to`; whole: it is in this good a state or better, wholeCash more
//   job       a mission of the app's to be paid for (rules-missions.js), its setups done for you
//   case      a case to pick up and take to one of two: a fence, or a police station
//   rider     somebody to pick up in a car and take to one of two: a quay, or a police station
//   ways      a choice: { street, badge }, each { who, got: the line at the end of it, cash }
//   at        'station' the station nearest Rosa's · 'rosa' 'deacon' 'reyes' their places · 'coffee' a coffee shop near the
//             precinct · 'danny' where he hides · 'quay' the docks · 'bank' the nearest bank
export const STORY = {
  id: 'favour', name: 'The Favor', chapter: 'Chapter one', line: 'Rosa did you a favor. Now she would like one back.',
  nudge: 'I hear you work now. Good. You owe me a favor, by the way. Missions, on your phone. Under Story.',
  hudMax: 27, reachPx: 90, nearPx: 240, boardPx: 150, restS: 20, chaseN: 2, bankS: 6, robS: 45, comeS: 5, lateS: 16,
  steps: [
    { id: 'parcel', t: 'Arrival debt', who: 'rosa', cash: 400,
      say: 'You got off a train and nobody asked your name. That was me. So you owe me one. A small one. Probably.',
      sub: 'A parcel is waiting in a locker at the station. Bring it to Rosa at Crown Pawn.',
      legs: [
        { at: 'station', hud: 'The locker at the station', act: 'Take the parcel from locker 9', got: ['', 'Locker 9. The parcel rattles. You decide not to wonder.'] },
        { at: 'rosa', hud: 'The parcel to Crown Pawn', calm: 1, got: ['rosa', 'You didn\'t open it. Everybody opens it. I like you. Don\'t get used to it.'] },
      ] },
    { id: 'wheels', t: 'Wheels', who: 'rosa', cash: 900,
      say: 'The parcel was car keys. The car is around the corner. The man who wants it is at the docks. He doesn\'t talk. Enjoy that.',
      sub: 'Take the car by Crown Pawn to Deacon at the docks. He notices scratches.',
      car: 'muscle', to: 'deacon', meet: { at: 'deacon', who: 'deacon', hi: '...', bye: 'Hm.' }, hud: { fetch: 'The car by Crown Pawn', bring: 'The car to the docks' }, whole: 0.9, wholeCash: 300,
      got: ['deacon', 'They call me Deacon. You were asked to drive, and you drove. That\'s rarer than it sounds.'], wholeGot: ['deacon', 'Not a scratch. Rosa said you were careful. She says that about nobody.'] },
    { id: 'coffee', t: 'The watcher', who: 'reyes', cash: 0,
      say: 'Captain Luis Reyes, detectives. You moved a car for Deacon Marsh today. No cuffs. Just coffee.',
      sub: 'Meet the captain for a coffee. No badge needed, and no stars.',
      meet: { at: 'coffee', who: 'reyes', hi: 'Sit. I ordered for you.', bye: 'Drink up. It gets worse when it\'s cold.' },
      legs: [
        { at: 'coffee', hud: 'Coffee with the captain', act: 'Sit down with the captain', calm: 1, got: ['reyes', 'Eleven years I\'ve been after that man, and he trusts you after one drive. Here\'s my number. Use it or don\'t. Nobody will know which.'] },
      ] },
    { id: 'gold', t: 'Gold on Wheels', who: 'deacon', cash: 1000, job: 'gow', hud: 'Gold on Wheels, in Missions',
      say: 'IronVault. Two guards and a truck. My people have watched the bank for you. You drive.',
      sub: 'Do Gold on Wheels, alone, with hired hands or with friends. Its setup is done for you.',
      got: ['deacon', 'Two guards. I told them it wasn\'t a lot.'] },
    { id: 'case', t: 'The case', who: 'deacon', more: ['reyes', 'He\'s giving you a case to carry, isn\'t he. Any police station will do. I\'ll know who I had coffee with.'],
      say: 'One case was held back. You carry it. The Exchange, nobody else. It\'s at the side of Rosa\'s.',
      sub: 'Pick up the case by Crown Pawn. Fence it for Deacon, or take it to a police station for the captain.',
      case: 3, hud: { fetch: 'The case by Crown Pawn', bring: 'A fence - or a station' }, lost: ['deacon', 'Gone? Then there\'s another one, and it\'s heavier. Same place.'],
      ways: {
        street: { who: 'deacon', cash: 800, got: 'It came in light by nothing at all. I counted twice.' },
        badge: { who: 'reyes', cash: 1400, got: 'You brought it. I owe you a better coffee.' },
      } },
    { id: 'name', t: 'The name', who: 'deacon', more: ['reyes', 'Danny Vale called me. He was crying a bit. Get him to a station before somebody gets him a boat.'],
      say: 'Somebody is talking. Danny Vale. He had your seat before you. Find him. Put him on a boat.',
      sub: 'Pick Danny up in a car. Drive him to the docks and a boat, or to a police station and the captain.',
      rider: 'Danny Vale', hud: { fetch: 'Pick Danny up, in a car', bring: 'The docks - or a station' },
      out: { street: 'Danny\'s boat is here: let him out', badge: 'The captain\'s people: let Danny out' },
      in: 'You\'re from Deacon. Or the captain. Don\'t tell me. Just drive.', chase: 'Somebody else wants a word with Danny. Keep moving!',
      lost: ['rosa', 'Danny fell out of your car? He walked home, he says. He\'s back where you found him. Gently, this time.'],
      ways: {
        street: { who: 'deacon', cash: 1500, got: 'The boat\'s gone and Danny with it. He sent a postcard. It\'s blank. He\'s learning.' },
        badge: { who: 'reyes', cash: 1500, got: 'Danny is talking. He won\'t stop. We\'re up to his childhood.' },
      } },
    { id: 'vault', t: 'The vault', who: 'deacon', more: ['reyes', 'Deacon\'s people hit a bank tonight. Stand in the line like everybody. When the guns come out, get down and tell me. I\'ll be close.'],
      say: 'Tonight a bank opens its own door. You have the card and the hour. Walk in like you work there.',
      sub: 'Take the bank for Deacon, as an inside job. Or stand in the line at a bank, and call the captain when it starts.',
      hud: { street: 'The Bank, in Missions', badge: 'Stand in the line', wait: 'Look bored. Any minute now', door: 'Two men at the door...', call: 'Call it in!', hold: 'Heads down till it\'s over' },
      // (the captain, and two of his: what is said as they come in, and after)
      come: { police: 'Police! Nobody move!', robber: 'Okay! Okay! It was his idea!', captain: 'Gentlemen. Bad day for it.', you: 'Coffee\'s on me.', on: 'On our way. Half a minute. Look at the floor.' },
      call: 'Text the captain: it\'s on', job: 'bank', ap: 'inside',
      ways: {
        street: { who: 'deacon', cash: 4000, got: 'Eleven years he has been after me. Not once did he buy me a coffee.' },
        badge: { who: 'reyes', cash: 4000, got: 'All of them, in one bank, with their hands up. He wasn\'t there. He never is. But he has nobody left to send.' },
      } },
  ],
  // what is left of it: the title card, and something to wear (shared/lookcore.js)
  end: {
    street: { title: 'THE FAVOR', sub: 'You and Deacon are even', piece: "Deacon's ring" },
    badge: { title: 'THE FAVOR', sub: 'The captain owes you a coffee', piece: "The captain's watch" },
  },
  // the day after, once: whoever you did not choose has heard as well
  after: {
    street: [['deacon', 'A quiet night. I had forgotten what they sound like.'], ['reyes', 'I know it was you. I can\'t prove it was you. Same time Thursday? You\'re paying.']],
    badge: [['reyes', 'Deacon asked after you. He sounded proud. It worried me.'], ['rosa', 'You are dead to me. Also I have soup. Come by.']],
  },
};
export const STEP_BY_ID = Object.fromEntries(STORY.steps.map((s, i) => [s.id, { ...s, i }]));
