// The Arena title's own rules (the owner, 12-27 22:54: "we should add titles and rankings and rewards and progression
// systems for the quick play stuff too ... let's make sure it really gives players different ways to enjoy the game and
// feel accomplished"; 12-28 12:37, of the plan: "it sounds great. Let's do it." - docs/HEISTS-AND-MISSIONS-PLAN.md part 6:
// ONE permanent title with mode badges, not five titles). The title itself is a row of shared/rules-titles.js TITLES
// (`arena`: its twenty ranks, its symbol), its trials and jobs rows of shared/rules-trials.js; here is what only it has.
// server/systems/arena.js keeps it. Every number, name and line is Claude's, the owner's to change.
//   NEVER POWER ("Never sell power: ads and cosmetics only"): nothing here is a weapon, a vehicle, health or anything a
//   match or the city reads - money into the bank as every title pays it, and looks.
//   countS    a match you were in for less than this (the match's own account of your time: R.secs) still gives its
//             share of XP, but is not a match "finished" for a job, a trial or a badge: losing SURVIVAL's first wave in
//             a quarter of a minute, over and over, counts for none of them
//   families  the mode badges - six kinds of match; every mode of shared/rules-quickplay.js MATCH.modes is in exactly
//             one (checked below). COPS AND ROBBERS is a team gunfight over the bags: Gunfighter. KING OF THE HILL is won
//             by standing your ground at close quarters, as SABER BATTLE is: Duelist.
//             each: name; modes; plate - the title plate its four feats give (cosmetics.js: a gift, never sold); card -
//             the score-screen line they give; star - its fourth feat, the standout: { name, its own numbers, what(star),
//             ok(R, star) } where R is
//             the match's own account of you (matches.js end: won, kills, deaths, top - the most kills of anyone in it,
//             alone; streak - the most you put down in a row without going down)
//   feats     the three every family shares, counted in that family's matches: [name, what a line says, which count
//             ('n' finished, 'w' won), how many]
//   prize     dollars into the bank for a family's four feats, once
//   cards     the lines shown beside your name on a match's score screen, for everyone in it to read: one for each tier
//             from Skilled up (the title's own), one for each family's badge. You show one - the last earned unless you
//             pick another on the title's page. tone: the metal the page writes it in (client/matchhud.js). Short: a
//             phone held upright has some sixteen letters beside a name (looked at, 12-28) - the test holds them to it
//   paints    what your own match's tank and gunship are painted in (TANK WARS, GUNSHIPS), for everyone in it to see: one for each
//             tier from Skilled, one more with the Tanker's and the Ace's badge (`fam`). You wear one - the last earned unless
//             you pick another on the title's page. tank: a paint of shared/vehicles.js PAINTS, or 100 + a finish of
//             rules-looks.js; air: the livery in client/art2/aircraft.js LIVERIES.gunship (GUNSHIP_VR + it on the wire). Loud
//             ones only: a paint that hides you would be power
//   color     the name colour Expert gives (cosmetics.js: a gift - not on the style counter's shelf)
import { MATCH } from './rules-quickplay.js';

export const ARENA_KEY = 'arena';
export const ARENA = {
  countS: 60,
  prize: 2000,
  feats: [['Regular', 'Finish # matches', 'n', 5], ['Winner', 'Win # matches', 'w', 3], ['Champion', 'Win # matches', 'w', 10]],
  families: {
    gun: { name: 'Gunfighter', modes: ['gdm', 'gtdm', 'ggg', 'ght'], plate: 'argun', card: 'Fastest gun',
      star: { name: 'Top gun', what: () => 'Finish a match with the most kills of anyone in it', ok: (R) => !!R.top } },
    surv: { name: 'Survivor', modes: ['gsv', 'gbr', 'glo', 'gdz'], plate: 'arsurv', card: 'Hard to kill',
      star: { name: 'Last alive', downs: 1, what: (s) => `Win a match going down no more than ${s.downs === 1 ? 'once' : `${s.downs} times`}`, ok: (R, s) => !!R.won && !(R.deaths > s.downs) } },
    duel: { name: 'Duelist', modes: ['gsb', 'gkh'], plate: 'arduel', card: 'Holds the line',
      star: { name: 'Unbroken run', row: 5, what: (s) => `Put ${s.row} down in a row without going down yourself`, ok: (R, s) => R.streak >= s.row } },
    ace: { name: 'Ace', modes: ['gair', 'ggn'], plate: 'arace', card: 'Owns the sky',
      star: { name: 'Ace in a match', kills: 5, what: (s) => `Shoot down ${s.kills} in one match of ${MATCH.modes.gair.name}`, ok: (R, s) => R.kills >= s.kills } },
    tank: { name: 'Tanker', modes: ['gtw'], plate: 'artank', card: 'Iron hide',
      star: { name: 'Never destroyed', kills: 3, what: (s) => `Finish a match with ${s.kills} kills or more and your tank never put out of action`, ok: (R, s) => R.kills >= s.kills && !(R.deaths > 0) } },
    // (last: a family's place in this list is a bit of the banner's - badgeBit - and of what players have hanging at home)
    race: { name: 'Racer', modes: ['gjs', 'gpb', 'gdb', 'grl'], plate: 'arrace', card: 'First home',
      star: { name: 'Wire to wire', what: () => 'Win a race in front at the end of every lap', ok: (R) => !!R.won && !!R.led } },
  },
  // (a tier's card: `tier` 1 Skilled, 2 Expert, 3 Master - rules-titles.js TIERS)
  cards: [
    { id: 't1', t: 'Arena blooded', tier: 1, tone: 1 },
    { id: 't2', t: 'Crowd favorite', tier: 2, tone: 2 },
    { id: 't3', t: 'Arena master', tier: 3, tone: 3 },
  ],
  paints: [
    { id: 'ptank', t: 'Hazard yellow', fam: 'tank', tank: 4, air: 4 },
    { id: 'pace', t: 'Sky teal', fam: 'ace', tank: 9, air: 5 },
    { id: 'p1', t: 'Desert tan', tier: 1, tank: 11, air: 1 },
    { id: 'p2', t: 'Arena red', tier: 2, tank: 103, air: 2 },
    { id: 'p3', t: "Champion's gold", tier: 3, tank: 101, air: 3 },
  ],
  color: { id: 'arlaurel', name: 'Laurel green', hex: '#b4f04a', gift: 'arlaurel', tier: 2 },
  plates: [
    { id: 'argun', t: 'Gunfighter', gift: 'argun' },
    { id: 'arsurv', t: 'Survivor', gift: 'arsurv' },
    { id: 'arduel', t: 'Duelist', gift: 'arduel' },
    { id: 'arace', t: 'Sky Ace', gift: 'arace' },
    { id: 'artank', t: 'Tanker', gift: 'artank' },
    { id: 'arrace', t: 'Racer', gift: 'arrace' },
  ],
};
export const FAMILY_KEYS = Object.keys(ARENA.families);
export const FEAT_COUNT = ARENA.feats.length + 1;
// the family a mode's matches count for (null: not a mode of quick play proper)
export const familyOf = (mode) => FAMILY_KEYS.find((f) => ARENA.families[f].modes.includes(mode)) || null;
// a family's four feats as lines: [{ name, what, n (how far), need, done }] from its counts S = { n, w, s } (absent: none)
export function featsOf(f, S) {
  const F = ARENA.families[f], c = S || {};
  const out = ARENA.feats.map(([name, what, by, need]) => ({ name, what: what.replace('#', need), n: Math.min(need, c[by] || 0), need, done: (c[by] || 0) >= need ? 1 : 0 }));
  out.push({ name: F.star.name, what: F.star.what(F.star), n: c.s ? 1 : 0, need: 1, done: c.s ? 1 : 0 });
  return out;
}
export const pipsOf = (f, S) => featsOf(f, S).filter((x) => x.done).length;
// the cards a profile's Arena standing has earned, in the order earned-last-first is read from: tier is the title's
// tier held (0..3), S the families' counts ({ <family>: { n, w, s } })
export function cardsOf(tier, S) {
  const out = ARENA.cards.filter((c) => tier >= c.tier).map((c) => ({ id: c.id, t: c.t, tone: c.tone }));
  for (const f of FAMILY_KEYS) if (pipsOf(f, S && S[f]) >= FEAT_COUNT) out.push({ id: `f:${f}`, t: ARENA.families[f].card, tone: 2 });
  return out;
}
export const GUNSHIP_VR = 1000;   // (a gunship's variant from here up is a livery: anyone else's - the police's, the army's - is the plain grey)
export function paintsOf(tier, S) { return ARENA.paints.filter((c) => (c.tier ? tier >= c.tier : pipsOf(c.fam, S && S[c.fam]) >= FEAT_COUNT)); }
// the banner for your home's wall (shared/homedecor.js `banner`, given with the title's first step or badge): what is on it, as the
// placed piece's look - a bit a family's badge, in this list's order, then the title's tier held (0..3) from bit 5
export const badgeBit = (i) => 1 << (i < 5 ? i : i + 2);   // (the tier has bits 5 and 6: the sixth badge's is the one after them)
export const bannerBits = (tier, S) => FAMILY_KEYS.reduce((b, f, i) => (pipsOf(f, S && S[f]) >= FEAT_COUNT ? b | badgeBit(i) : b), 0) | (tier << 5);
// (every mode has its family, and only one)
for (const m of Object.keys(MATCH.modes)) if (FAMILY_KEYS.filter((f) => ARENA.families[f].modes.includes(m)).length !== 1) throw new Error(`rules-arena: ${m}`);
// did the match's account R earn family f its standout feat
export const starOk = (f, R) => { const s = ARENA.families[f].star; return !!s.ok(R || {}, s); };
