// A shift behind a counter (12-23; DECISIONS "Life-sim ideas: ... bartending/barista", 11-03): the numbers and the words
// of server/systems/shifts.js. Not page start code and in neither hash: the Guide reads it (shared/guide.js).
//   A round is `orders` customers in at most roundS s; the next no sooner than everyS s after the last began.
//   barista (a cafe's counter): each order is said once, then made from memory - a pick for each part of it
//     (parts: how many parts the n-th customer's order has); pay an order right, tip[0] more - tip[1] if it was made
//     within quickS s of being said; bonus for a round with none wrong. About $2,100 an hour at the very best.
//   bar (a club's bar, the roadhouse's): each order is a cocktail by name, poured in its order from a shelf of
//     `shelf` bottles. Until you have made one right knowAt times its card is read out with the order and it pays
//     card; after that it is from memory and pays know, with the tip. About $1,500 an hour off the card, $2,700 at the
//     very best from memory - between the office's desk and the mail round.
export const SHIFT = {
  orders: 6, roundS: 90, everyS: 90, quickS: 10,
  barista: { pay: 5, tip: [1, 3], bonus: 6, parts: [2, 2, 3, 3, 4, 4] },
  bar: { card: 5, know: 7, tip: [1, 3], bonus: 8, shelf: 6, knowAt: 3 },
  cardNear: 1400,   // (px: the What's next card for a counter this near)
};
// the best a round can pay
export const shiftBest = (k) => (k === 'bar' ? SHIFT.orders * (SHIFT.bar.know + SHIFT.bar.tip[1]) + SHIFT.bar.bonus : SHIFT.orders * (SHIFT.barista.pay + SHIFT.barista.tip[1]) + SHIFT.barista.bonus);

// ---- the cafe ------------------------------------------------------------------------------------------------------------
// an order's parts, in the order they are made; `say` is how each is spoken ('' : left unsaid)
export const CAFE = {
  size: { ask: 'Which size?', opts: ['Small', 'Medium', 'Large'], say: ['small', 'medium', 'large'] },
  drink: { ask: 'Which drink?', opts: ['Latte', 'Cappuccino', 'Mocha', 'Flat white', 'Chai', 'Hot chocolate'], say: ['latte', 'cappuccino', 'mocha', 'flat white', 'chai', 'hot chocolate'] },
  milk: { ask: 'Which milk?', opts: ['Whole milk', 'Oat milk', 'Almond milk', 'Skim milk'], say: ['whole-milk', 'oat-milk', 'almond-milk', 'skim-milk'] },
  extra: { ask: 'Anything in it?', opts: ['Nothing extra', 'An extra shot', 'Vanilla', 'Caramel', 'Cinnamon'], say: ['', 'an extra shot', 'vanilla', 'caramel', 'cinnamon'] },
};
export const CAFE_PARTS = { 2: ['size', 'drink'], 3: ['size', 'drink', 'milk'], 4: ['size', 'drink', 'milk', 'extra'] };

// ---- the bar ---------------------------------------------------------------------------------------------------------------
export const BOTTLES = ['Rum', 'Gin', 'Vodka', 'Whiskey', 'Tequila', 'Lime', 'Orange juice', 'Cola', 'Soda', 'Mint', 'Grenadine', 'Bitters', 'Coffee', 'Cream', 'Ginger beer', 'Cranberry', 'Sugar'];
// the house cocktails: three pours each, in this order
export const COCKTAILS = [
  { id: 'sunset', name: 'Neon Sunset', mix: ['Tequila', 'Orange juice', 'Grenadine'] },
  { id: 'mule', name: 'Harbor Mule', mix: ['Vodka', 'Lime', 'Ginger beer'] },
  { id: 'express', name: 'Midnight Express', mix: ['Vodka', 'Coffee', 'Cream'] },
  { id: 'quarter', name: 'Old Quarter', mix: ['Whiskey', 'Sugar', 'Bitters'] },
  { id: 'fizz', name: 'Park West Fizz', mix: ['Gin', 'Lime', 'Soda'] },
  { id: 'boardwalk', name: 'Boardwalk', mix: ['Rum', 'Lime', 'Mint'] },
  { id: 'redlight', name: 'Red Light', mix: ['Vodka', 'Cranberry', 'Lime'] },
  { id: 'spur', name: 'Rusty Spur', mix: ['Whiskey', 'Cola', 'Lime'] },
];

export const REGULARS = ['Dana', 'Rico', 'Mei', 'Otis', 'Priya', 'Hank', 'Lola', 'Sven', 'Nadia', 'Gus', 'Imani', 'Theo', 'Rosa', 'Kenji', 'Bea', 'Marcus', 'Ines', 'Walt', 'Yara', 'Cole', 'Tess', 'Omar', 'June', 'Felix'];
export const THANKS = { quick: ['"That was quick - thanks!"', '"Perfect. Keep the change."', '"Just right."'], right: ['"Thanks."', '"That\'s the one."', '"Lovely, thank you."'] };
