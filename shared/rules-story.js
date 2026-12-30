// THE STORY: chapter one, "The Favor", chapter two, "The Landlord", chapter three, "The Postcard", and the last, "The Smile" (docs/HEISTS-AND-MISSIONS-PLAN.md part 5; the owner to the plan, 12-28: "Let's do it.").
// Seven steps, played alone or, where a step is one of the Missions app's jobs, with whoever you ask along. Rosa, Deacon and
// Captain Reyes are the contacts everybody knows (rules-contacts.js) - the story needs none of their own jobs done, and no
// badge. Twice you choose, by what you do and not by a button; the last time you choose how it ends. What you chose is kept
// (profile.story.br), and it changes who writes to you afterwards, what they say and what you get to keep - never a number.
// server/systems/story.js runs it. Everything said is here, so it can be read, and changed, in one place.
//
//   id, t     a step and its title; who: the one who asks (a contact's key), say: their text; more: [who, text] a second one
//   sub       what to do, in a line (the app); cash: into the bank when it is done
//   legs      places to be, in turn: { at, hud (the card, 27 letters at most), act (the action button's words, or none: being
//             there is enough), calm (not while the police are after you), ug (it is down in a cave), got: [who | '', line] }
//   meet      somebody who is there to be seen: { at, who (story.js LOOK), hi, bye (over their head: as you come, and at the end) }
//   car       a car to fetch (its model) and bring to `to`; whole: it is in this good a state or better, wholeCash more
//   job       a mission of the app's to be paid for (rules-missions.js), its setups done for you (ap: which way of it, where that
//             matters; where: what the card points to while there is no tip for it)
//   case      a case to pick up and take to one of two: a fence, or a police station
//   rider     somebody to pick up in a car and take to one of two: a quay, or a police station
//   tail      a car to follow, from Rosa's to `to`, unseen: { model, paint, near, far (px), nearS, farS (how long too near, too far) }
//   house     a house to get into and a thing to find there (server burglary.js): the lock, the rooms, somebody asleep - at any hour;
//             give: { street, badge }: each { at, act } - the two it can be brought to (a step of its own: something in your pocket
//             already; chase: who comes after you for it, once you are in a car)
//   flee      somebody driving off, to be stopped: { model, variant, speed (px/s), to, from [px, px] off, slowS, lostPx, lostS }; out of
//             it he is a rider
//   drop      where a rider can be let out: { street, badge, rosa? }, each a place, or 'police' (any station)
//   ways      a choice: { street, badge, rosa? }, each { who, got: the line at the end of it, cash }; and: a third text, where three ask
//   at        'station' the station nearest Rosa's · 'rosa' 'deacon' 'reyes' their places · 'coffee' a coffee shop near the
//             precinct · 'light' the lighthouse on the postcard · 'mine' the old mine · 'deep' its lower hall · 'court' the courthouse · 'house' the rent man's · 'airfield' · 'danny' 'alma' 'walt' where they hide · 'casino' · 'house2' another house · 'quay' the docks · 'bank' the nearest bank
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
// CHAPTER TWO, "The Landlord" (12-29): six steps, a while after the first. Somebody has bought Rosa's street. It uses what the city has
// got since: a house at night, the tower's top floor. Every word a first one, the owner's to change.
export const STORY2 = {
  id: 'landlord', name: 'The Landlord', chapter: 'Chapter two', line: 'Somebody bought Rosa\'s street. Nobody has met him.',
  nudge: 'The street has a new owner. He sent a letter with a smiley face on it. I need you. Missions, on your phone. Under Story.',
  steps: [
    { id: 'notice', t: 'The notice', who: 'rosa', cash: 500,
      say: 'New owner. The rent doubles on Friday. I paid the same rent since 1998, to a man named Gus. Gus died in March. He was very good about it.',
      sub: 'Read the notice on Crown Pawn\'s door. Then ask at the courthouse who bought the street.',
      legs: [
        { at: 'rosa', hud: 'The notice at Crown Pawn', act: 'Read the notice on the door', got: ['', 'Rent is due in cash, on Fridays, to a man in a gray car. No name. There is a smiley face.'] },
        { at: 'court', hud: 'Ask at the courthouse', act: 'Ask who owns the street', calm: 1, got: ['rosa', 'A mailbox. A mailbox bought my street. I have been threatened by better furniture.'] },
      ] },
    { id: 'rent', t: 'Rent day', who: 'rosa', cash: 900,
      say: 'He is here for the rent. Gray car, nice shoes. I paid him in coins. He is still counting. Follow him home. Don\'t let him see you.',
      sub: 'Be in a car by Crown Pawn. Follow the gray car to where the money goes: not too close, and don\'t lose it.',
      tail: { model: 'sedan', paint: 10, to: 'house', near: 170, far: 1700, nearS: 7, farS: 12, warnS: 3 },
      hud: { fetch: 'In a car, by Crown Pawn', bring: 'Follow the gray car', near: 'Too close. Drop back', far: 'You are losing him' },
      lost: ['rosa', 'You lost him? He drives like my aunt. He\'ll be back, he forgot his receipt.'], seen: ['rosa', 'He saw you. He waved. He\'ll be back for the rest of the coins. Further away this time.'],
      got: ['rosa', 'A house with a porch. I paid for that porch.'] },
    { id: 'ledger', t: 'The ledger', who: 'deacon', more: ['reyes', 'The house with the porch. I can\'t go in without a judge. If a ledger found its way to my desk, I wouldn\'t ask it how.'],
      say: 'A man who collects rent writes it down. He sleeps days. Nobody knows what he does nights. Rosa has a key. Rosa has everybody\'s key.',
      sub: 'Let yourself into the rent man\'s house and find his ledger, quietly. Then bring it to Deacon, or to the captain.',
      house: 'house', act: 'Try Rosa\'s key', find: 'The ledger. Every street, every Friday, in one handwriting.',
      hud: { fetch: 'The house with the porch', in: 'Find the ledger', bring: 'Deacon - or the captain' },
      give: { street: { at: 'deacon', act: 'Give Deacon the ledger' }, badge: { at: 'reyes', act: 'Give the captain the ledger' } },
      lost: ['rosa', 'He woke up? He\'ll think it was the cat. He hasn\'t got a cat. Go again.'],
      ways: {
        street: { who: 'deacon', cash: 1200, got: 'Forty-one streets. I have read worse novels.' },
        badge: { who: 'reyes', cash: 1200, got: 'Every page is a crime, and he numbered them. I could kiss the man.' },
      } },
    { id: 'deed', t: 'The glass case', who: 'rosa', cash: 1500, job: 'tower', ap: 'trust', hud: 'The Top Floor, in Missions',
      say: 'The ledger says the deeds are at the top of Union Trust Tower. In a glass case. My street, in a glass case. Go up and get it.',
      sub: 'Do The Top Floor at Union Trust, alone or with friends. What it needs first is done for you.',
      got: ['rosa', 'My deed was in with it. Signed by Gus, in April. We buried Gus in March.'] },
    { id: 'alma', t: 'The stamp', who: 'reyes', more: ['deacon', 'The notary is a nice lady. Nice ladies talk. There is a train. Somebody should help her with her bag.'],
      say: 'Somebody stamped that deed. Alma Finch, notary, forty years. Now she has packed a bag. Bring her in and she talks.',
      sub: 'Pick Alma up in a car. Drive her to the station and a train, or to a police station and the captain.',
      rider: 'Alma Finch', look: 'alma', from: 'alma', drop: { street: 'station', badge: 'police' }, hud: { fetch: 'Pick Alma up, in a car', bring: 'The train - or the police' },
      out: { street: 'Alma\'s train: let her out', badge: 'The captain\'s people: let Alma out' },
      in: 'Are you with the good ones or the other ones? Never mind, dear. Mind the bag.', chase: 'The gray car, and it brought friends. Keep moving!',
      lost: ['rosa', 'She got out and took a bus? She is back where you found her. She says you corner too fast.'],
      ways: {
        street: { who: 'deacon', cash: 1500, got: 'She sent me a card from the coast. It is notarized.' },
        badge: { who: 'reyes', cash: 1500, got: 'She talked for six hours. We know who owns the mailbox. We also know about her sister.' },
      } },
    { id: 'gus', t: 'The landlord', who: 'rosa', more: ['reyes', 'Gus is on his way to the airport with a bag. I can\'t close a road for a dead man. Stop that car, and bring him in.'],
      say: 'Gus is alive. Gus is the mailbox. I sent flowers. Big ones. He is leaving town in a white limo. Stop him, and bring him to me.',
      sub: 'Stop Gus before he gets to the airport. Then put him in your car and take him to Rosa, or to a police station.',
      flee: { model: 'limo', variant: 0, speed: 430, to: 'airfield', from: [900, 2200], slowS: 2.5, lostPx: 4200, lostS: 14, hp: 0.5 },
      rider: 'Gus', look: 'gus', drop: { street: 'rosa', badge: 'police' }, hud: { car: 'Get in a car', run: 'Stop the white limo', fetch: 'Pick Gus up, in your car', bring: 'Rosa - or a police station' },
      out: { street: 'Crown Pawn: let Gus out', badge: 'The captain\'s people: let Gus out' },
      in: 'Is she angry? She sent flowers. I kept the card.', stop: 'All right, all right! Mind the paint!',
      lost: ['rosa', 'He got away? He forgot his passport. He always forgets his passport. He\'ll be back for it.'],
      ways: {
        street: { who: 'rosa', cash: 4000, got: 'He cried. I cried. He signed the street over to me. Your rent is due on Friday.' },
        badge: { who: 'reyes', cash: 4000, got: 'A dead man, in handcuffs, asking for a lawyer. Best Tuesday I\'ve had in years.' },
      } },
  ],
  end: {
    street: { title: 'THE LANDLORD', sub: 'Rosa owns the street now', piece: "Gus's hat" },
    badge: { title: 'THE LANDLORD', sub: 'Gus is alive, and under arrest', piece: "Alma's reading glasses" },
  },
  after: {
    street: [['rosa', 'I lowered everybody\'s rent. Tell no one. I have a name to think of.'], ['reyes', 'Gus is dead again, I hear. Retired. I sent flowers. Small ones.']],
    badge: [['reyes', 'The street goes to auction on Friday. There is one bidder. She brought coins.'], ['rosa', 'You put Gus in a cell. Good. He owes me a deposit.']],
  },
};
// CHAPTER THREE, "The Postcard" (12-30): six steps, further out than the others - an island, three races, a hole in the ground, a mine,
// the Syndicate's tower - and whose name is on the last page. The owner, 12-26: "take the player around the world ... caves ... islands
// ... treasure hunting ... racing". Every word a first one, his to change.
export const STORY3 = {
  id: 'postcard', name: 'The Postcard', chapter: 'Chapter three', line: 'Danny Vale found half a treasure map. He sent a postcard about it.',
  nudge: 'A postcard came for you, to my shop. I read it. Everybody read it. It is a postcard. Missions, on your phone. Under Story.',
  steps: [
    { id: 'card', t: 'The postcard', who: 'rosa', cash: 800,
      say: 'It is from Danny Vale. He says nobody must ever know where he is. There is a lighthouse on the front.',
      sub: 'Read the postcard at Crown Pawn. Then find the lighthouse on it, and Danny.',
      meet: { at: 'light', who: 'danny', hi: 'You got my card! I used the good stamp.', bye: 'Tell nobody. Tell Rosa hello.' },
      legs: [
        { at: 'rosa', hud: 'The postcard at Crown Pawn', act: 'Read the postcard', got: ['', '"Found HALF A TREASURE MAP. Tell NOBODY." It has been read by nine people. One of them left a thumbprint in jam.'] },
        { at: 'light', hud: 'Danny, at the lighthouse', act: 'Sit down with Danny', calm: 1, got: ['', 'Half a map, in a sock. The other half hangs in a garage, he says. It belongs to a man who races for things.'] },
      ] },
    { id: 'half', t: 'The other half', who: 'deacon', more: ['reyes', 'A treasure map, in my city. I have a drawer for those. It is a big drawer. Drive safely.'], cash: 1200, job: 'circuit', hud: 'The Circuit, in Missions',
      say: 'I know the man. He will not sell it. He will lose it, though. That is cheaper.',
      sub: 'Do The Circuit: three races against his friends. Finish with the best table.',
      got: ['deacon', 'He paid. He said it was only paper. His hands said something else.'] },
    { id: 'hole', t: 'The hole', who: 'rosa', cash: 1200, job: 'tornmap', hud: 'The Torn Map, in Missions',
      say: 'I put the halves together. Then Danny tried to fold it. Now it is in three pieces, and the wind had two of them.',
      sub: 'Do The Torn Map: find the pieces, then dig where they point. Somebody else is reading over your shoulder.',
      got: ['rosa', 'A box in a hole. In the box, a key. On the key, a tag: OLD MINE, LOWER HALL. Somebody had a lot of free time.'] },
    { id: 'deep', t: 'The lower hall', who: 'rosa', more: ['reyes', 'An old mine? IronVault lost a truck out that way in 1987. My father was the one who looked for it.'], cash: 1000,
      say: 'A mine. It had to be a mine. Take a light. Take two. My cousin went in there with one.',
      sub: 'Go into the old mine with a light, and find the lower hall. It is dark, and it is not empty.',
      legs: [
        { at: 'mine', hud: 'The old mine', got: ['', 'Cold air, and old rails going down. There is a number on the key: 4.'] },
        { at: 'deep', ug: 1, hud: 'The lower hall, inside', act: 'Try the key in the strongbox', got: ['', 'No gold. A photograph: three young men and a truck. One of them is Deacon. The one in the middle is smiling.'] },
      ] },
    { id: 'book', t: 'The Black Book', who: 'reyes', more: ['deacon', 'Three men in that picture. One is dead. One is me. The third one owns a tower, and he keeps a book.'], cash: 1500, job: 'tower', ap: 'starfall', hud: 'The Top Floor, in Missions',
      say: 'The one in the middle runs the Syndicate now. He writes everything down, at the top of Starfall Tower. I can\'t ask you to go up there. I\'m only saying where it is.',
      sub: 'Do The Top Floor at Starfall, alone or with friends. Its door is open to you for this.',
      got: ['deacon', 'You sold the book. You tore a page out of it first. I would have too.'] },
    { id: 'page', t: 'The page', who: 'deacon', more: ['reyes', 'That page is the truck, the guard, and who drove. My father never closed it. Bring it to me, and I can.'],
      say: 'My name is on that page. I was nineteen. I drove. The guard lived. I send him money, every month. Bring it here, and we burn it.',
      sub: 'Take the page to Deacon, or to the captain. The Syndicate would like it back.',
      give: { street: { at: 'deacon', act: 'Burn the page with Deacon' }, badge: { at: 'reyes', act: 'Give the captain the page' } },
      hud: { bring: 'Deacon - or the captain' }, chase: 'Black cars, and they want their page. Keep moving!',
      ways: {
        street: { who: 'deacon', cash: 4500, got: 'Four seconds, it took. Thirty-nine years, and then four seconds. Thank you.' },
        badge: { who: 'reyes', cash: 4500, got: 'He came in by himself, before I could send a car. He brought his own coffee. He brought me one.' },
      } },
  ],
  end: {
    street: { title: 'THE POSTCARD', sub: 'Nobody will ever know who drove', piece: "The driver's cap" },
    badge: { title: 'THE POSTCARD', sub: 'The oldest case in the drawer is closed', piece: "The old detective's hat" },
  },
  after: {
    street: [['rosa', 'Danny wants to know what was on the page. I told him it was a recipe.'], ['reyes', 'A page is missing from that book, I hear. The one with my father in it. I\'ll leave the drawer open.']],
    badge: [['reyes', 'He asked for a window on the harbor side. I saw to it. He says the soup is terrible.'], ['rosa', 'I send him soup. You should send him soup.']],
  },
};
// CHAPTER FOUR, "The Smile" (12-30): the last. The man in the middle of the photograph, and what becomes of him - for the first time
// one of THREE (the plan of 12-26: "three endings"): Deacon's boat, the captain's station, or Rosa's shop. Every word a first one, the
// owner's to change.
export const STORY4 = {
  id: 'smile', name: 'The Smile', chapter: 'Chapter four', line: 'The man in the middle of that photograph would like to meet you.',
  nudge: 'A man was in my shop. Good coat. He bought nothing, and he left a tip. It is the one from the photograph. He wants to meet you. Missions, on your phone. Under Story.',
  steps: [
    { id: 'chair', t: 'A walk', who: 'rosa', cash: 1000,
      say: 'His name is Sonny Marr. He runs the Syndicate, and he says please. He wants to take a walk with you. Wear something you can run in.',
      sub: 'Meet Sonny Marr outside the casino. He never goes in.',
      meet: { at: 'casino', who: 'sonny', hi: 'There you are. You\'re taller on the cameras.', bye: 'Think about it. I\'ll know when you have.' },
      legs: [
        { at: 'casino', hud: 'Sonny Marr, at the casino', act: 'Take a walk with Sonny Marr', calm: 1, got: ['', 'He owns half the casino and never goes in. The odds are terrible, he says. He isn\'t angry about the page. He offers you a job. He smiles the whole way round the block.'] },
      ] },
    { id: 'house4', t: 'House money', who: 'deacon', more: ['reyes', 'Somebody I had coffee with is about to rob a casino. I\'m going to look out of the window for an hour.'], cash: 1200, job: 'cage', where: 'casino', hud: 'The Cage, in Missions',
      say: 'Sonny keeps his money where people lose theirs. Take some. I want to see who he calls.',
      sub: 'Do The Cage at a casino, clean or loud, alone or with friends. What it needs first is done for you.',
      got: ['deacon', 'He called me. He laughed. He laughed for too long.'] },
    { id: 'guard', t: 'The guard', who: 'deacon', more: ['reyes', 'Walt Pruitt. My father sent him a card every Christmas. If he\'ll say it to a judge, this is over. If he\'d sooner go fishing, I\'d understand.'],
      say: 'The guard from the truck is called Walt Pruitt. I send him money, every month. This month it came back. Sonny has the address. Get him out of there.',
      sub: 'Pick Walt up in a car. Drive him to the docks and a boat, or to a police station and the captain.',
      rider: 'Walt Pruitt', look: 'walt', from: 'walt', hud: { fetch: 'Pick Walt up, in a car', bring: 'The docks - or a station' },
      out: { street: 'Walt\'s boat: let him out', badge: 'The captain\'s people: let Walt out' },
      in: 'I wondered when one of you would come. Can we stop for a paper?', chase: 'Sonny\'s people, and they are not smiling. Keep moving!',
      lost: ['rosa', 'He got out at a red light. He walks everywhere, he says. He is home again, with his paper.'],
      ways: {
        street: { who: 'deacon', cash: 1800, got: 'He shook my hand. Then he said I still owe him for all of 1994. He had it written down. He was right.' },
        badge: { who: 'reyes', cash: 1800, got: 'He told it like it was last week. The clerk cried. I went for a short walk.' },
      } },
    { id: 'list', t: 'The quiet house', who: 'rosa', more: ['reyes', 'He has a house nobody knows about? I didn\'t hear that. Which one, so I can go on not hearing it.'], cash: 1600,
      say: 'Sonny does not sleep in the tower. He has a small house. I know, because he buys his lamps from me. Go in. Find what he keeps where he sleeps.',
      sub: 'Let yourself into Sonny\'s house, find what he keeps there, and get out again without waking him.',
      house: 'house2', act: 'Try Rosa\'s key', find: 'No money. One page: a list of names, and what each of them costs. It is most of the city. Now out.',
      hud: { fetch: 'Sonny\'s quiet house', in: 'Find what he keeps here', bring: 'Out, quietly' },
      lost: ['rosa', 'He woke up? He\'ll think he dreamed you. Go again. Take your shoes off this time.'],
      got: ['rosa', 'I am not on it. I looked twice. I am a little hurt.'] },
    { id: 'print', t: 'Good news', who: 'reyes', more: ['deacon', 'I am on that list. I was cheap. Print it.'], cash: 1100, job: 'run', where: 'quay', hud: 'The Run, in Missions',
      say: 'If that list comes to me, a judge loses it. He\'s on it. If it\'s in everybody\'s newspaper, nobody can. There\'s a printer, inland. Paper is heavy.',
      sub: 'Do The Run: by water, by road or by air. The crates are full of newspapers. What it needs first is done for you.',
      got: ['reyes', 'It was on my desk this morning. It was on everybody\'s. The mayor has taken up gardening.'] },
    { id: 'smile', t: 'The smile', who: 'rosa', more: ['reyes', 'He\'s on his way to the airport. Bring him to a station, and I close a drawer that is older than you.'], and: ['deacon', 'Bring him to the water. He has a chair in that tower. I am tired. But I can sit.'],
      say: 'Sonny is running. One bag. Everybody wants him, and everybody will ask you nicely. So do I. Bring him to the shop. He owes this street a great deal of money.',
      sub: 'Stop Sonny before the airport. Then take him to one of three: Rosa at Crown Pawn, Deacon at the docks, or a police station.',
      flee: { model: 'limo', variant: 1, speed: 450, to: 'airfield', from: [900, 2200], slowS: 2.5, lostPx: 4200, lostS: 14, hp: 0.5 },
      rider: 'Sonny Marr', look: 'sonny', drop: { street: 'quay', badge: 'police', rosa: 'rosa' }, hud: { car: 'Get in a car', run: 'Stop the black limo', fetch: 'Pick Sonny up, in your car', bring: 'Rosa, Deacon - or a station' },
      out: { street: 'Deacon\'s boat: let Sonny out', badge: 'The captain\'s people: let Sonny out', rosa: 'Crown Pawn: let Sonny out' },
      in: 'Do you know, nobody has driven me anywhere since 1987.', stop: 'Ah. It\'s you. I hoped it would be you.',
      lost: ['rosa', 'He got to the plane. There was no pilot. I know the pilot. He\'ll try again, and so will you.'],
      ways: {
        street: { who: 'deacon', cash: 6000, got: 'His chair is too soft. I will have it seen to. You will not pay for parking in this city again.' },
        badge: { who: 'reyes', cash: 6000, got: 'Thirty-nine years. The drawer is empty. I don\'t know what to put in it. I may put my feet in it.' },
        rosa: { who: 'rosa', cash: 6000, got: 'He works here now, until it is paid back. All of it. The customers like him. They think he is smiling at them.' },
      } },
  ],
  // (its rewards are not clothes: a plate over your name, one an ending - cosmetics.js, STORY_PLATES - the photograph for a wall at home,
  // and the limousine he left in, kept)
  end: {
    street: { title: 'THE SMILE', sub: 'Deacon has the chair now', plate: 'harborsown', photo: 1 },
    badge: { title: 'THE SMILE', sub: 'The oldest drawer in the city is empty', plate: 'drawer', photo: 2 },
    rosa: { title: 'THE SMILE', sub: 'Sonny Marr works Saturdays', plate: 'rosas', photo: 3 },
  },
  car: { model: 'limo', paint: 3 },
  after: {
    street: [['deacon', 'I sat in the chair for a day. Nobody told me the truth once. I see why he smiled.'], ['reyes', 'New man in the tower, I hear. Quiet. Tips well. I have opened a drawer for him. It\'s a small one.'], ['rosa', 'Deacon came by. He paid for a lamp. He paid the price on the tag. I had to sit down.']],
    badge: [['reyes', 'He smiled for the photograph. We took it four times. It is not a smile. It\'s just his face.'], ['deacon', 'He is two doors from my window. He waves. I don\'t wave.'], ['rosa', 'I sent him soup. I did not put salt in it. He will know why.']],
    rosa: [['rosa', 'He sold a lamp today. He sold a woman her own lamp. I may keep him.'], ['reyes', 'I came in for a watch battery. Sonny Marr changed it. I have not slept.'], ['deacon', 'He gave me a discount. I have never been so afraid.']],
  },
};
export const STORY_PLATES = [
  { id: 'harborsown', t: "Harbor's Own", gift: 'story4street', sym: ['.....#.....', '....#.#....', '.....#.....', '...#####...', '.....#.....', '.....#.....', '#....#....#', '##...#...##', '.##..#..##.', '..#######..', '....###....'] },
  { id: 'drawer', t: 'Case Closed', gift: 'story4badge', sym: ['...........', '.#########.', '.#.......#.', '.#..###..#.', '.#.......#.', '.#########.', '.#.......#.', '.#..###..#.', '.#.......#.', '.#########.', '...........'] },
  { id: 'rosas', t: "Rosa's Favorite", gift: 'story4rosa', sym: ['...........', '..##...##..', '.#..#.#..#.', '.#..#.#..#.', '..##...##..', '...........', '....###....', '...#...#...', '...#...#...', '....###....', '...........'] },
];
export const CHAPTERS = [STORY, STORY2, STORY3, STORY4];
export const LASTS = ['vault', 'gus', 'page', 'smile'];   // (the step whose choice is how a chapter ends)
export const STEP_BY_ID = Object.fromEntries(CHAPTERS.flatMap((C, ch) => C.steps.map((s, i) => [s.id, { ...s, i, ch }])));
