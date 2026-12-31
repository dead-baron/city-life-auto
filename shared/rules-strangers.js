// STRANGERS (docs/ENDGAME-PLAN-2026-12-26.md 5: "Side quests from people met in the world: ... a ghost town's secret, a
// rival angler"): five people who stand somewhere in the world and want something. Every word of them and what each kind
// of step is; the doing of it is server/systems/strangers.js. Not page start code and in neither hash: the server and the
// Guide read it (shared/guide.js).
//
// STRANGER: seePx - they are at their place while somebody is this near; hiPx - they speak up; talkPx - near enough to
//   talk; nearPx - a place reached; reachPx - near enough for a place's button; holdS - a picture's stillness; restS - after
//   something went wrong, how long before it can be fetched again; nearCard - how near an unmet one is a "What's next" card
// A stranger: { id, name, short, look (server/systems/cast.js), at (the place they stand by: strangers.js placeOf), what (who
//   they are, in the app before you meet), hint (where), hi (said as you come near), steps, end (or ends, by the choice),
//   again (said to you ever after, in turn) }
// A step: { id, t, say (what they ask), sub (what to do), hud (the same on the screen's card: STORY.hudMax), got (what is said once it is done), cash } and one of
//   fish: lb        a fish of at least so many pounds, landed anywhere
//   win: [game]     a game won: chess, pool, hockey ... (careers.js note 'game')
//   legs: [{ at, act (a button: without one, being there is enough), hud, got, when ('night' | 'day'), lamp (a light stands
//         there and goes out as you reach it), snap (it is a picture: stand still) }]
//   parcel: { to, limitS (0: none), whole (you, not hurt on the way), open (a button that opens it: its way) }
//   back: 1         go back and tell them (act: the button)
//   ways: { way: { at, act, cash } }   a choice: whom you bring it to, or what you do with it
export const STRANGER = { seePx: 2200, hiPx: 200, talkPx: 84, nearPx: 150, reachPx: 120, holdS: 2, restS: 12, nearCard: 9000 };

export const STRANGERS = [
  { id: 'amos', name: 'Amos Pell', short: 'Amos', look: 'amos', at: 'pier', what: 'An old man with two rods', hint: 'He fishes off the pier and says nobody has beaten him since 1988.',
    hi: 'You\'re standing in my light.',
    steps: [
      { id: 'four', t: 'His breakfast', fish: 4, hud: 'Land a 4 lb fish', sub: 'Land a fish of 4 lb or more, anywhere.', cash: 150,
        say: 'Two rods. One for fishing, one for company. I had a four-pounder before breakfast. You? Go on, then. Any water you like.',
        got: 'Four pounds. My sister catches four pounds. By accident.' },
      { id: 'twelve', t: 'His Tuesday', fish: 12, hud: 'Land a 12 lb fish', sub: 'Land a fish of 12 lb or more, anywhere.', cash: 300,
        say: 'Twelve pounds. That\'s what a Tuesday looks like. Not on a worm, if you ask me. You didn\'t ask me.',
        got: 'Twelve. Big mouth on it, I expect. Runs in the family.' },
      { id: 'thirty', t: 'The one from 1988', fish: 30, hud: 'Land a 30 lb fish', sub: 'Land a fish of 30 lb or more, anywhere.', cash: 700,
        say: '1988. Thirty pounds. Off this pier, with witnesses. They\'re all dead now, the witnesses. Thirty, or I don\'t want to hear about it.',
        got: 'Thirty.' },
      { id: 'back', t: 'To his face', back: 1, act: 'Tell Amos', hud: 'Go back to Amos', sub: 'Go back to Amos on the pier.', cash: 0, say: 'You\'d better come and say that to my face.' },
    ],
    end: { piece: "Amos's lucky hat", title: 'THE ONE FROM 1988', sub: 'Amos gives you his hat',
      line: 'Thirty pounds. Well. It was twenty-six, in 1988. Nobody ever asked. Take the hat. It never did a thing for me anyway.' },
    again: ['Catch anything? Me neither. Best day I\'ve had.', 'That hat looks better on a hook.', 'I told my sister about you. She doesn\'t believe in you either.'] },

  { id: 'edie', name: 'Edie Crane', short: 'Edie', look: 'edie', at: 'hollow', what: 'The last of Dusty Hollow', hint: 'By the old chapel, in a ghost town. The gang in the boarding house doesn\'t count, she says.',
    hi: 'If you\'re selling, they all left in 1911.',
    steps: [
      { id: 'names', t: 'Twelve empty buildings', hud: 'Look round Dusty Hollow', sub: 'Look round Dusty Hollow for Edie: the bank, the telegraph office, the jailhouse.', cash: 150,
        say: 'Twelve buildings and me. And those boys in the boarding house, who don\'t count. They say the marshal ran off with the payroll, in 1911. He was my great-grandfather. He couldn\'t run to the outhouse. Look round for me? My eyes are no good for it.',
        legs: [
          { at: 'bank', act: 'Read the ledger', hud: 'Look in the old bank', got: 'The last page of the ledger: "Payroll, $11,400. Paid to nobody." The rest is mice.' },
          { at: 'telegraph', act: 'Read what is pinned up', hud: 'Try the telegraph office', got: '"MARSHAL TO ALL. BOX NOT STOLEN. REPEAT, NOT STOLEN. WILL EXPLAIN SUNDAY." It is dated a Thursday.' },
          { at: 'jail', act: 'Look at the wall', hud: 'Try the jailhouse', got: 'Scratched by the door, at the height of a tall man\'s hand: "FOLLOW THE LAMP."' },
        ],
        got: '' },
      { id: 'lamp', t: 'The lamp', hud: 'Follow the lamp', sub: 'After dark, follow the lamp through Dusty Hollow.', cash: 0,
        say: 'He never saw that Sunday. The lamp? Some nights there is one. I don\'t go out to it. I\'m eighty-one, I\'ll meet him soon enough. You go.',
        legs: [
          { at: 'saloon', lamp: 1, when: 'night', hud: 'A lamp, by the saloon', got: 'It goes out as you reach it. There it is again, further on.' },
          { at: 'smithy', lamp: 1, when: 'night', hud: 'A lamp, by the smithy', got: 'Out. Nobody there. There are no footprints but yours.' },
          { at: 'undertaker', lamp: 1, when: 'night', hud: 'A lamp, further on', got: 'He could have picked another door.' },
          { at: 'grave', lamp: 1, when: 'night', hud: 'A lamp, behind the chapel', got: 'It stops by a stone behind the chapel, and this time it does not come back. The stone says CRANE.' },
        ],
        got: '' },
      { id: 'box', t: 'Under him', hud: 'Dig by the stone', sub: 'Dig by the marshal\'s stone, behind the chapel.', cash: 0, say: '',
        legs: [{ at: 'grave', act: 'Dig by the stone', hud: 'Dig by the stone', got: 'A strongbox, a foot down. $11,400 in notes nobody has printed for a hundred years, and a star with a dent in it.' }],
        got: '' },
      { id: 'whose', t: 'Not stolen', hud: 'Bring the box to Edie', sub: 'Bring the box to Edie. Or sell it at a pawn shop: nobody would know.', cash: 0, say: '',
        ways: { give: { at: 'edie', act: 'Put it in her lap', cash: 300 }, sell: { at: 'pawn', act: 'Sell the strongbox', cash: 1500 } } },
    ],
    ends: {
      give: { piece: "The marshal's hat", title: 'NOT STOLEN', sub: 'Edie gives you the marshal\'s hat', line: 'Not stolen. Not stolen. ... You\'d better have his hat. It\'s been on that nail a hundred years, waiting for a head.' },
      sell: { title: 'PAID TO SOMEBODY', sub: 'A collector took the lot', line: 'The man at the counter pays for the lot and asks nothing. The star he slides back across to you. You leave it.' },
    },
    again: ['Quiet tonight. No lamp.', 'I\'ve swept the bank. In case anybody wants to open an account.', 'Sunday. He explained it on a Sunday after all.'],
    againSell: ['You found nothing, then. ... No. Well. Thank you for looking.', 'Quiet tonight. No lamp.'] },

  { id: 'birdie', name: 'Birdie Malone', short: 'Birdie', look: 'birdie', at: 'square', what: 'A courier on foot', hint: 'She is in the market square, between two deliveries. Her bike was stolen. Twice.',
    hi: 'You! You\'ve got legs!',
    steps: [
      { id: 'eggs', t: 'This way up', hud: 'To the lighthouse, unhurt', sub: 'Carry the parcel to the lighthouse without getting hurt on the way.', cash: 200,
        say: 'Three parcels, two feet, one of me. This one goes to the lighthouse. Don\'t drop it. Don\'t fall over. Don\'t get hit by anything. It says "this way up" on every side, so do your best.',
        parcel: { to: 'harborlight', limitS: 0, whole: 1 }, lost: 'Something in the parcel goes crunch. Birdie has another. Birdie always has another.',
        got: 'The keeper opens it on the step. Eggs. "She does this every week," he says. "I\'m allergic."' },
      { id: 'tick', t: 'It is ticking', hud: 'To the theater, quickly', sub: 'Get the parcel to the theater before it stops ticking.', cash: 350,
        say: 'This one ticks. I asked. They said "don\'t worry about it", which I think was meant to help. The Grand Theater. I would run.',
        parcel: { to: 'theater', limitS: 240 }, lost: 'The parcel stops ticking. Nothing happens. It is somehow worse. Birdie has another.',
        got: 'It is an alarm clock. It goes off in his hands. "For the second act," says the stage manager. "They fall asleep."' },
      { id: 'shut', t: 'Do not open', hud: 'To Depot Square, unopened', sub: 'Bring the parcel to Depot Square. Do not open it. (You could open it.)', cash: 0,
        say: 'Last one. It says DO NOT OPEN. It says it nicely. Depot Square, a man with a bicycle pump. I don\'t know either.',
        parcel: { to: 'depot', limitS: 0, open: 'open' }, lost: 'Birdie has another. Birdie always has another.',
        ways: { shut: { act: 'Hand it over', cash: 500 }, open: { act: 'Open the parcel', cash: 60 } } },
    ],
    ends: {
      shut: { piece: "Birdie's windbreaker", title: 'DO NOT OPEN', sub: 'Birdie\'s windbreaker is yours', line: 'A bicycle bell. "She finds me one part at a time," he says. "This is the last of it." There is a whole bicycle behind him. "Tell her to bring the lock."' },
      open: { title: 'YOU OPENED IT', sub: 'Everybody does', line: 'A bicycle bell, three twenties and a note: "Knew you would. Everybody does. Bell goes to Depot Square. - B."' },
    },
    again: ['Got a bike! Got a lock! Somebody stole the lock!', 'Did you eat? I ate on the way. I eat everything on the way.', 'You\'ve still got legs!'],
    againOpen: ['Was it a bell? I never look. ... I looked.', 'You\'ve still got legs!'] },

  { id: 'margot', name: 'Margot Duval', short: 'Margot', look: 'margot', at: 'overlook', what: 'A painter who does not travel', hint: 'She sits at the overlook above the Bluffs with a blank canvas.',
    hi: 'Don\'t tell me what it looks like. Everybody tells me what it looks like.',
    steps: [
      { id: 'light', t: 'The sea, the right way up', hud: 'Photograph the lighthouse', sub: 'Photograph North Point Light for Margot, by day.', cash: 300,
        say: 'I paint places I have never been. I don\'t travel: boats, trains, people. You do. Bring me North Point Light. By day, please. I have the sea and I think I have it upside down.',
        legs: [{ at: 'northlight', snap: 1, act: 'Take the picture', when: 'day', hud: 'Photograph the lighthouse', got: 'Sent. A minute later: "Oh. The blue goes at the BOTTOM."' }],
        got: 'That\'s one wall.' },
      { id: 'falls', t: 'Bigger than a tap', hud: 'Photograph the falls', sub: 'Photograph the Redwood Creek Falls for Margot.', cash: 450,
        say: 'Now something that moves and doesn\'t. A waterfall. I have only ever seen a tap. The one in the redwoods, up the creek.',
        legs: [{ at: 'falls', snap: 1, act: 'Take the picture', hud: 'Photograph the falls', got: 'Sent. "That is a very big tap."' }],
        got: 'Two.' },
      { id: 'stars', t: 'Somebody told me there are stars', hud: 'Photograph the observatory', sub: 'Photograph the observatory for Margot, at night.', cash: 700,
        say: 'One more. The dark. I have lived under a street lamp for forty years. Somebody told me there are stars. The observatory, up on Granite Peak. At night, obviously.',
        legs: [{ at: 'observatory', snap: 1, act: 'Take the picture', when: 'night', hud: 'Photograph the observatory', got: 'Sent. She does not answer.' }],
        got: '' },
      { id: 'back', t: 'Three walls', back: 1, act: 'Look at the painting', hud: 'Go back to Margot', sub: 'Go back to Margot at the overlook.', cash: 0, say: 'You had better come and see this.' },
    ],
    end: { piece: "Margot's beret", furn: 'art', title: 'THREE WALLS', sub: 'Margot\'s beret, and a painting for a wall at home',
      line: 'All of it on one canvas: the sea, the tap, and more stars than I had paint for. It\'s yours. And the beret. I\'ve bought a train ticket. Nobody said anything about a hat.' },
    again: ['I went as far as the next stop. There was a pigeon. I\'m doing the pigeon.', 'The train was late. It was wonderful.', 'I know what it looks like now. You\'re very welcome to tell me.'] },

  { id: 'colonel', name: 'The Colonel', short: 'the Colonel', look: 'colonel', at: 'chess', what: 'A colonel of something', hint: 'He sits by the chess tables and has not lost since the last time.',
    hi: 'Sit. Or stand and lose from there.',
    steps: [
      { id: 'chess', t: 'The opening', win: 'chess', hud: 'Win a game of chess', sub: 'Win a game of chess, against anybody.', cash: 200,
        say: 'I don\'t play people. I play people who have won something. Win a game of chess. Anybody will do. The old boys at that table will do.',
        got: 'Checkmate, was it? I would have resigned at move nine. Out of politeness.' },
      { id: 'pool', t: 'The middle game', win: 'pool', hud: 'Win a game of pool', sub: 'Win a game of pool, against anybody.', cash: 300,
        say: 'Pool. It is chess for people who like noise. Any table, anybody.',
        got: 'I lost a house on a pool table once. It was a small house. It was a small table.' },
      { id: 'hockey', t: 'The end game', win: 'hockey', hud: 'Win at air hockey', sub: 'Win a game of air hockey, against anybody.', cash: 400,
        say: 'And air hockey. Don\'t look at me like that. It is the only honest game there is: nobody can stop to think.',
        got: 'Then you have won something.' },
      { id: 'back', t: 'Of what', back: 1, act: 'Ask him: a colonel of what?', hud: 'Go back to the Colonel', sub: 'Go back to the Colonel at the chess tables.', cash: 0, say: 'Come here.' },
    ],
    end: { piece: "The Colonel's watch", title: 'OF WHAT', sub: 'The Colonel\'s watch is yours',
      line: 'Of the Westport Junior Chess Club. 1961. We had a hat, a whistle and a watch. My mother kept the hat. Have the watch. It is right twice a day, which is more than I was.' },
    again: ['Sit. It\'s your move. It has been your move since Tuesday.', 'Stand up straight. Or don\'t. I\'m retired.', 'I taught that pigeon the Sicilian.'] },
];
export const STRANGER_BY_ID = Object.fromEntries(STRANGERS.map((s) => [s.id, s]));
// all five: a plate for over your name (cosmetics.js; given like the story's)
export const STRANGER_PLATE = { id: 'goodcompany', t: 'Good Company', gift: 'strangers5', sym: ['...........', '..##...##..', '..##...##..', '...........', '.####.####.', '.####.####.', '.####.####.', '..##...##..', '..##...##..', '..##...##..', '...........'] };
