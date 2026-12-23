// A stall of your own at a market (12-23; DECISIONS "Life-sim ideas: ... market stalls", 11-03, and "The run's
// questions, decided" 11): the numbers and the words of server/systems/stalls.js. Not page start code and in neither
// hash: the Guide reads it (shared/guide.js).
//   At a market, a farm co-op, a farm or fruit stand or a fish market you can set out a stall of what you grew, caught,
//   picked or cooked yourself - and only that: a thing any shop sells is not a stall's (the rule of 12-17, no money
//   loops: what cannot be bought cannot be bought and sold on), nor is a thing dearer than `dear` a piece at the
//   counters (a tuna goes to the fish market). A round is `customers` people in at most roundS s, the next no sooner
//   than everyS s after the last began, perDay rounds a day. Each customer wants one of your goods - `basket` dollars'
//   worth at the counters' best price, `most` pieces at the most - and says so in a way that tells how keen they are.
//   You name a price: asks[] times the counters' best. Each mood pays takes[mood] at the most: ask more and they walk
//   (the goods are still yours), ask less and you have left money on the crate.
//   At the very best a round is customers x basket x (asks[2] - 1) over the counters' price: $224.
export const STALL = {
  kinds: ['market', 'farm', 'farmstand', 'fruitstand', 'fishmarket'],
  customers: 8, roundS: 150, everyS: 300, perDay: 5,
  dear: 60, basket: 40, most: 6,
  asks: [1.2, 1.4, 1.7],
  takes: { careful: 1.2, fair: 1.4, keen: 1.7 },
  moods: [['careful', 3], ['fair', 4], ['keen', 3]],
  also: ['lavender', 'wildHerbs'],   // (picked, with no flag of their own in items.js)
};
export const stallBest = () => Math.round(STALL.customers * STALL.basket * (STALL.asks[2] - 1));
export const STALL_ASKS = ['A fair price', 'A good price', 'Top dollar'];
// what a customer says - the tell. {x}: the goods, in the plural as the bag names them
export const STALL_SAYS = {
  careful: ['"How much for the {x}? I\'m only looking, mind."', '"Hm. {x}. I\'ve seen them cheaper up the road."', '"I\'ve a few dollars left over - what will they get me in {x}?"', '"{x}... I shouldn\'t, really."'],
  fair: ['"Those {x} look all right. What are you asking?"', '"I\'ll take some {x}, if the price is sensible."', '"{x}, is it? Go on then - how much?"', '"My neighbour said to try your {x}."'],
  keen: ['"{x}! I\'ve been looking everywhere."', '"Are those your own {x}? I must have some."', '"Whatever you want for the {x} - my guests arrive at six."', '"Oh, proper {x}. You don\'t see these in the shops."'],
};
export const STALL_SOLD = ['Sold.', 'Done.', 'A pleasure.', 'Into the bag they go.'];
export const STALL_WALKS = ['"Too rich for me."', '"For that? No, thank you."', '"I\'ll leave it."', '"Not at that price."'];
