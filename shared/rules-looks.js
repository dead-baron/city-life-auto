// Master's looks (the owner, 12-27 11:43: "the things you get from the master level rewards have really awesome cosmetics
// with it, like golden weapons, really awesome vehicle skins, VFX that might sparkle or trail behind you... Nothing is
// stronger necessarily"; 12:03: "Yes raise the budget. Lets make sure we dont break and performance or optimization"; and
// 12-27 22:54, of quick play: "new cosmetics"). A finish for the weapons in your hands, the same finishes for a vehicle
// of yours (the paint shop: server/systems/cosmetics.js paintMenu), and a trail behind you as you move. Looks only, never
// sold: each is earned, and is yours while the title that gives it is (a title is kept through a season's reset).
// The wire: a person's wf (a finish, 1-) and tr (a trail, 1-), a vehicle's tint 100 + the finish. The drawing:
// client/art2/looks.js, loaded the first time one is in view.
//   need   { masters: n } - n titles at Master; { title, tier } - that title at that tier (rules-titles.js TIERS);
//          { medals: n } - n achievements (rules-feats.js MILES)
//   base   the paint a finished vehicle is built in (the finish goes over it as it turns)
export const FINISHES = [null,
  { id: 'gold', name: "Master's gold", need: { masters: 1 }, base: '#dca52b' },
  { id: 'foil', name: 'Iridescent', need: { masters: 3 }, base: '#c3c9df' },
  { id: 'arena', name: 'Arena red', need: { title: 'arena', tier: 2 }, base: '#8c1d2b' },
  { id: 'chrome', name: 'Chrome', need: { medals: 50 }, base: '#aab4c0' },
];
export const TRAILS = [null,
  { id: 'dust', name: 'Gold dust', need: { masters: 1 } },
  { id: 'star', name: 'Stardust', need: { masters: 3 } },
  { id: 'ember', name: 'Embers', need: { title: 'arena', tier: 3 } },
  { id: 'party', name: 'Confetti', need: { medals: 75 } },
];
export const FINISH_TINT = 100;   // (a vehicle's tint past the paints: FINISH_TINT + the finish)
// what one of them takes, in words (titleName: a title's key -> its name; tiers: rules-titles.js TIERS)
export const needLine = (n, titleName, tiers) => (n.medals ? `${n.medals} achievements` : n.masters ? (n.masters === 1 ? 'Master any title' : `Master ${n.masters} titles`) : `${titleName(n.title)} at ${tiers[n.tier]}`);
// tierOf(key): the tier a player has each title at; medals: how many achievements -> is this one theirs
export const looksMet = (n, keys, tierOf, top, medals = 0) => (n.medals ? medals >= n.medals : n.masters ? keys.filter((k) => tierOf(k) >= top).length >= n.masters : tierOf(n.title) >= n.tier);
