// The films a TV can show, and which are where on a day (the owner, 12-14: "home theatres can actually let you watch
// movies and you should expand the amount of movies there are. And have movies out in the world you can buy and bring
// home and add to your collection of movies, maybe DVDs or something. Or just add a variety of movies to the tv").
// The library is every film the game has - the Grand Theatre's and the drive-in's (shared/films.js FILMS,
// shared/drivein.js FEATURES), each with an id; the page draws them (client/cinema.js film). A few are on the air each
// game day; a film you own plays any day. Shared: the server's menus and the page's listing agree.
import { FEATURES } from './drivein.js';
import { FILMS } from './films.js';
import { HOME_TV } from './rules.js';

export const LIBRARY = FEATURES;
export const filmById = (id) => LIBRARY.find((f) => f.id === id) || null;
const mix = (a, b) => { let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); return (h ^ (h >>> 13)) >>> 0; };
// n films by a seed, no two the same (the first n of a shuffle that seed makes) - of the whole library, or of `from`
export function pick(seed, n, from = LIBRARY) {
  const ids = from.map((f) => f.id), out = [];
  for (let i = 0; i < n && ids.length; i++) out.push(ids.splice(mix(seed, i + 1) % ids.length, 1)[0]);
  return out;
}
// on the air that game day
export const onTv = (day) => pick((day | 0) * 7 + 3, HOME_TV.onTv);
// new on DVD at the Grand Theatre's counter that day: some of its own films
export const atGrand = (day) => pick((day | 0) * 17 + 11, HOME_TV.grand, FILMS);
// a pawn shop's second-hand shelf that day (each shop its own)
export const atPawn = (day, poiId) => pick((day | 0) * 13 + (poiId | 0) * 31 + 5, HOME_TV.pawn);
// what someone can watch that day: the films on the air, then their own that aren't among them (ids, in that order)
export function watchable(day, own) {
  const air = onTv(day), mine = (own || []).filter((id) => filmById(id) && !air.includes(id));
  return { air, mine, all: air.concat(mine) };
}
