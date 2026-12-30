// New Year's in the city (12-30; the owner, 12-26 03:56: "I want there to be more reasons to come back"): for the two days the
// new year takes to go round the world, every midnight of the city's own clock - one each twenty minutes - is counted down in
// the sky over Union Square, and the year goes up in stars. server/systems/newyear.js; the stars: shared/leisure.js fwShow
// (kind 3), client/leisure/stage.js. It comes back every year by itself.
export const NEWYEAR = {
  // on from the first midnight on Earth (Kiritimati, UTC+14) to the end of New Year's Day in Los Angeles, UTC
  from: { m: 11, d: 31, h: 10 }, to: { m: 0, d: 2, h: 8 },
  square: 'Union Square',   // (a map without one: its first square, or a plaza - newyear.js placeOf)
  soonS: 90,                // told this long before midnight, and the crowd comes
  countS: 10,               // counted down in the sky from
  showS: 48,                // how long the show goes on after it
  giftS: 7,                 // what they take home comes this long after midnight: the year is over their heads till then
  seenPx: 2600,             // the crowd turns out only for somebody this near
  nearPx: 1000,             // who was there: this near the middle, out in the open
  crowd: 16,
  items: { fwrocket: 3, fwcake: 1 },   // with the year in dollars and the year's plate, the first time that year
  everyMin: 20,
};
// Where it has just turned midnight: [hours from UTC, the place]
export const MIDNIGHTS = [
  [14, 'Kiritimati'], [13, 'Auckland'], [12, 'Fiji'], [11, 'Sydney'], [10, 'Brisbane'], [9, 'Tokyo'], [8, 'Singapore'], [7, 'Bangkok'], [6, 'Dhaka'], [5.5, 'Mumbai'], [5, 'Karachi'],
  [4, 'Dubai'], [3, 'Nairobi'], [2, 'Cairo'], [1, 'Paris'], [0, 'London'], [-1, 'Cape Verde'], [-3, 'Rio de Janeiro'], [-4, 'Halifax'], [-5, 'New York'], [-6, 'Chicago'],
  [-7, 'Denver'], [-8, 'Los Angeles'], [-9, 'Anchorage'], [-10, 'Honolulu'],
];
const at = (y, q) => Date.UTC(y, q.m, q.d, q.h);
// the year being seen in at ms (2027 on the last day of 2026), or 0: nothing on
export function yearAt(ms) {
  const y = new Date(ms).getUTCFullYear();
  if (ms >= at(y, NEWYEAR.from)) return y + 1;
  return ms < at(y, NEWYEAR.to) ? y : 0;
}
export const endsAt = (year) => at(year, NEWYEAR.to);
// the last place it reached by ms (everywhere has it in the end: '')
export function reached(ms, year) {
  const h = (ms - Date.UTC(year, 0, 1)) / 3600e3;   // (hours past midnight in London)
  if (h >= 11) return '';
  let last = '';
  for (const [o, name] of MIDNIGHTS) if (h >= -o) last = name;
  return last;
}
// a plate for over your name, a year's own
export const plateOf = (year) => ({ id: `ny${year}`, t: `Happy ${year}`, gift: `ny${year}`, gold: 1, sym: ['.....#.....', '.#...#...#.', '..#..#..#..', '...#...#...', '....###....', '###.###.###', '....###....', '...#...#...', '..#..#..#..', '.#...#...#.', '.....#.....'] });
export const NEWYEAR_PLATES = [2027, 2028, 2029, 2030].map(plateOf);
