// Quick play's own progression (the owner, 12-24 10:23: "they earn actual money and experience and have their own
// progression system to eventually earn cool rewards"; 12-23 16:51: "work towards earning something. In a way that's
// not exploiting it or making the open world gameplay irrelevant or not worth playing"). server/systems/qprank.js
// keeps it; docs/QUICKPLAY-BUILD.md is the contract. Every number and every reward here is Claude's, his to change.
//
//   xp      what a match played to its end is worth to you: `done` for finishing; on top, `win` for a win over
//           other players, `winBots` for one with only bots against you, `draw` for time run out level; `kill` for
//           each kill, the first `killsMax` of a match. A match you were in for less than `fullS` seconds (walked
//           into near its end, or over in a minute) is worth that share of it. With nobody but bots against you the
//           whole of it counts `bots` times. A match stood through and not played is worth nothing: where the match
//           says how much of your time in it you were moving or firing (R.active, 0 to 1), under `activeMin` of it
//           counts as not having played - so queueing and walking away earns no rank. (No word of it: taken as played.)
//   day     the experience a day counts in full (the goals' day: goals.js dayKey); past it a match counts `after`
//           of itself - a long night still moves you, a little - and `dayMax` is the most a day can count at all,
//           so that nothing played round the clock, by people or by a machine, makes the ladder a matter of days.
//   ranks   in order: name; at - the experience it is reached at; gives - what reaching it gives. A plate, a color
//           or a piece is yours for good (server/systems/cosmetics.js, the wardrobe) - through a season's wipe, which
//           takes the rank itself back to the start as it does a career's. tok: cosmetic tokens, a season's as they are.
//   plates  the title plates the ranks give (worn at any clothing store's style counter: over your name for everyone;
//           gold: drawn in gold, as the top of a career's ladder is). Never sold.
//   colors  the name colors the ranks give - not on the style counter's shelf.
//   The two jackets are gift pieces (shared/lookcore.js, at the end of its list, as the Season Zero jacket is):
//   the bomber's art with that jacket's shine - the cloth glossy, the zip and the ribbing in the trim's color - in
//   colorways of their own: the Arena jacket black with red, the Legend jacket white with gold. (Black, not red: a
//   red bomber leaves a stray pixel from one side in the whole-wardrobe drawing check, test/bodyshape.test.js.)
// The dollars a match pays are not here: shared/rules-quickplay.js QUICK.pay, under its day's ceiling.
export const QRANK = {
  xp: { done: 40, win: 60, winBots: 30, draw: 25, kill: 4, killsMax: 15, fullS: 120, bots: 0.6, activeMin: 0.3 },
  day: 1500, after: 0.1, dayMax: 2000,
  ranks: [
    { name: 'Newcomer', at: 0, gives: [] },
    { name: 'Rookie', at: 60, gives: [{ plate: 'qprookie' }] },
    { name: 'Scrapper', at: 250, gives: [{ plate: 'qpscrapper' }, { tok: 1 }] },
    { name: 'Contender', at: 700, gives: [{ plate: 'qpcontender' }] },
    { name: 'Gunslinger', at: 1500, gives: [{ plate: 'qpgunslinger' }, { color: 'qptracer' }] },
    { name: 'Sharpshooter', at: 2500, gives: [{ plate: 'qpsharpshooter' }, { tok: 1 }] },
    { name: 'Veteran', at: 4000, gives: [{ plate: 'qpveteran' }, { piece: 'Arena jacket' }] },
    { name: 'Ace', at: 6100, gives: [{ plate: 'qpace' }, { color: 'qpplasma' }] },
    { name: 'Elite', at: 9000, gives: [{ plate: 'qpelite' }, { tok: 2 }] },
    { name: 'Champion', at: 12900, gives: [{ plate: 'qpchampion' }] },
    { name: 'Grand Champion', at: 18100, gives: [{ plate: 'qpgrand' }, { color: 'qplaser' }, { tok: 2 }] },
    { name: 'Arena Legend', at: 25000, gives: [{ plate: 'qplegend' }, { piece: 'Legend jacket' }] },
  ],
  plates: [
    { id: 'qprookie', t: 'Rookie', gift: 'qprookie' },
    { id: 'qpscrapper', t: 'Scrapper', gift: 'qpscrapper' },
    { id: 'qpcontender', t: 'Contender', gift: 'qpcontender' },
    { id: 'qpgunslinger', t: 'Gunslinger', gift: 'qpgunslinger' },
    { id: 'qpsharpshooter', t: 'Sharpshooter', gift: 'qpsharpshooter' },
    { id: 'qpveteran', t: 'Veteran', gift: 'qpveteran' },
    { id: 'qpace', t: 'Ace', gift: 'qpace' },
    { id: 'qpelite', t: 'Elite', gift: 'qpelite' },
    { id: 'qpchampion', t: 'Champion', gift: 'qpchampion', gold: 1 },
    { id: 'qpgrand', t: 'Grand Champion', gift: 'qpgrand', gold: 1 },
    { id: 'qplegend', t: 'Arena Legend', gift: 'qplegend', gold: 1 },
  ],
  colors: [
    { id: 'qptracer', name: 'Tracer orange', hex: '#ff8a2e', gift: 'qptracer' },
    { id: 'qpplasma', name: 'Plasma cyan', hex: '#3df2ff', gift: 'qpplasma' },
    { id: 'qplaser', name: 'Laser magenta', hex: '#ff4fd8', gift: 'qplaser' },
  ],
  // The season's LEAGUES (12-28, the plan's part 6: "Bronze to Diamond by season XP: the reward is for the league
  // reached, not the place held, and nothing decays"): not a second ladder - names over this one's ranks, in bands.
  // from: the first rank (its place in `ranks`, from 0) of the league. The league you stand in when a season ends is kept
  // for good as a title plate - "S0 Gold League" (cosmetics.js noteLeague, called by seasons.js resetOne: the season's own
  // payout) - drawn in gold from `gold` up. A season with no match counted: no league, no plate.
  leagues: [{ name: 'Bronze', from: 0 }, { name: 'Silver', from: 3 }, { name: 'Gold', from: 6 }, { name: 'Platinum', from: 9 }, { name: 'Diamond', from: 11 }],
  leagueGold: 2,
};
// the league (its place in QRANK.leagues, from 0) that rank r (from 0) stands in
export function leagueAt(r) {
  let l = 0;
  for (let i = 1; i < QRANK.leagues.length; i++) if (r >= QRANK.leagues[i].from) l = i;
  return l;
}

// the rank (its place in QRANK.ranks, from 0) that so much experience has reached
export function rankAt(xp) {
  let r = 0;
  for (let i = 1; i < QRANK.ranks.length; i++) if (xp >= QRANK.ranks[i].at) r = i;
  return r;
}
// what a match is worth before the day's share: R = { won, draw, vsPeople, kills, secs, active } (the match's own account)
export function matchXp(R) {
  const X = QRANK.xp, secs = Number(R && R.secs), kills = Number(R && R.kills);
  if (!R || R.left || !(secs > 0)) return 0;
  if (R.active !== undefined && !(Number(R.active) >= X.activeMin)) return 0;   // (stood through, not played)
  if (R.acts !== undefined && !(Number(R.acts) > 0) && !(kills > 0)) return 0;   // (...or nothing done in it: no hit landed, no kill, no bag touched)
  const part = Math.min(1, secs / X.fullS);
  const bonus = R.won ? (R.vsPeople ? X.win : X.winBots) : R.draw ? X.draw : 0;
  const raw = part * (X.done + bonus + X.kill * Math.max(0, Math.min(X.killsMax, Number.isFinite(kills) ? Math.floor(kills) : 0)));
  return raw * (R.vsPeople ? 1 : X.bots);
}
// ...and after it. counted: what a day that has had `had` of matches' worth has counted; dayShare: what one worth `raw`
// counts on top of that
export const counted = (had) => Math.min(QRANK.dayMax, Math.min(had, QRANK.day) + Math.max(0, had - QRANK.day) * QRANK.after);
export const dayShare = (raw, had) => Math.max(0, Math.round(counted(had + raw) - counted(had)));
