// What a match of quick play adds to the screen (12-24; the owner, 09:37: "It was supposed to actually be the actual
// game gameplay ... You would still be playing your character with the same graphics and all, it would just put you
// into little quick play sessions instead"; docs/QUICKPLAY-BUILD.md "The page's word"). The match itself is the game:
// the game's own view, its own controls, your own figure. This is only what a match says on top of it:
//   - at the top centre, where the objective's line stands: THE MATCH'S LINE - your score (or your team's), the clock
//     with the score it is played to, and the one to beat (the leader, or whoever is behind you; the other team) -
//     and under it, where the notices come and go, THE FEED: who got whom, with what;
//   - under your own plate at the top right, where a screen has the room, THE BOARD: every seat, best first - and
//     where it has none (a phone), a tap on the line brings the board up for a few seconds;
//   - over each player and bot in it, in the world, A MARK in their side's colour - yours gold - and a bot's name
//     (the people's names the page draws already);
//   - before it starts, who is in and the count; down, who got you and the count back; over, the result - the board,
//     what you were paid, the experience and the rank - until the server says it is done.
// SURVIVAL (the server's word carries a `wave`): everyone in it is on your side, so the line says the wave, how many
// of them are left - or the count to the next - and the waves held of those that win; the others' marks are your
// side's colour; down, you are back when the wave is held.
// BATTLE ROYALE (its word carries a `round`): one life a round and a ring that closes - the line says the rounds you
// have taken, the round on, and how many are still standing; the ring is drawn in the world, closing between the
// server's words at the speed it says; the board's two numbers are rounds won and kills (the word's `cols`).
// COPS AND ROBBERS (its word carries a `half`): two sides, one of them the crew - the line says which you are, each
// side's bags out, and the half; on the ground the bag (gold - over its carrier's head while it is carried), the
// middle it lies at and the crew's way out.
// TANK WARS (its word carries `tw`: each seat's tank and what is left of its armour): nobody is on foot, so the marks
// stand over the tanks - the arrow, a bot's name, and under them the armour as a short bar in the art's pixels; the
// line's own end says your armour in place of your place (the board has that).
// LAST ONE STANDING (its word carries your `lives`): a few lives each and no rounds - the line says the lives you have
// left and how many are still in it; the board's two numbers are lives and kills; the ring is BATTLE ROYALE's, late;
// down with a life left you are back in a moment, and with none you watch to the end.
// GUN GAME (its word carries the rack's length, `rungs`): every kill is the next gun - the line says the gun you are
// on of how many, and the gun the one to beat is on.
// KING OF THE HILL (its word carries the `hill`: its middle, its radius, who has it, the seconds until it moves): two
// sides and a marked ground - the line is a team match's, each side's points, and under the clock who has the hill
// (yours, theirs, contested, nobody's); the hill itself is light studs on the ground, in the colour of the side that
// has it alone - washed with it - and pale while nobody has, or both are on it.
// SABER BATTLE: nothing of its own here - a deathmatch's line and board. The blade in everyone's hands, its colour (a
// person's the one they picked, a bot's by its place), the guard's pose, the clash and the sear are the game's own
// (main.js, render/sprites.js: the Plasma Blade as the city has it) - not a pixel of it is drawn for the match.
// GUNSHIPS (its word carries an `air`): every seat in an attack helicopter at one height over open water - the line's
// middle says your hull beside the score it is played to, and to turn back when you are outside the ring; the ring of
// sky is drawn where its aircraft are drawn (up the screen by their height), and each of the match's aircraft has its
// mark - there is nobody on foot to carry one.
// GUNNERY (its word carries a `hunt` beside the `air`): GUNSHIPS' sky with nobody against you - the balloons go round in it,
// each where the match's clock says it is (balloonAt: the server's own sum), its points written on it; a burst one leaves
// its points in the air for a moment, gold when they are yours; the board's two numbers are points and balloons.
// Nothing here is page start code. The server's word rides car soccer's ({ t: 'soc', qp }: client/carsoccer.js onMsg
// loads this with the first one), the marks are drawn through the page's one call to S.soc.draw, and the rest are
// plates of the HUD's own kind (index.html #hud: the zone map in style.css), put into its top band so that the notices
// and the objective flow round them as they do round each other. The pure parts are tested without a page
// (test/matchhud.test.js); tools/matchlook.py shows the whole of it in a browser in seconds.
import { PF } from '../shared/constants.js';
import { glyph, glyphOfWeapon, GLYPH_NAMES } from './touchicons.js';

// the two sides of a team match (the seats' t: 0 / 1), their colours on the canvas - style.css --pad-roll and --heat,
// the pair a colour-blind eye tells apart - and the others: you, someone against you with no sides
export const TEAMS = ['BLUE', 'ORANGE'];
export const COL = { t0: '#4aa8ff', t1: '#ffa63d', me: '#f6c945', foe: '#e8434b', ink: '#0b1020', cream: '#f4ecd8' };
export const DRAW = 99;                   // (win: nobody's - the contract's)
export const FEED = { s: 6, n: 3, tablet: 2, phone: 1, phoneS: 4 };   // (a feed line stands this long; so many at once - fewer on a tablet, one on a phone and for less long: each pushes the notices under it toward the middle)
export const PEEK_S = 4;                  // (the board brought up by a tap on the line - a phone has no room to keep it up - stands this long)
export const STALE_S = 12;                // (the server says its word once a second while a match runs: this long with none and the match is gone without its `off` - a dropped line, a server stopped in the middle)
export const IN_NOTE = 'leave the match'; // (the menu's QUICK PLAY rows say so while you are in one: the same menu leaves it)
const HEAD = 46, HEAD_POLISH = 50;        // (world px from someone's feet to the top of their head: main.js SKULL_HEAD)
const NAME_PX = 12, TAG_UP = 15;          // (a name over a head, screen px: main.js drawWorldLabels - a mark stands above it)
const AIR_L = 160;                        // (GUNSHIPS: a helicopter's length, world px, where the page has not said it - main.js v._L; its mark stands half of it above its middle)

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// ---- what the screen works out (no page in any of it: test/matchhud.test.js) -------------------------------------------
// seconds as a clock
export const clockText = (s) => { const n = Math.max(0, Math.ceil(num(s))); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
// 1ST, 2ND, 3RD, 4TH ...
export const placeText = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'TH' : ['TH', 'ST', 'ND', 'RD'][n % 10] || 'TH'}`;
// is it SURVIVAL: the people together against waves (its word carries the wave it is on)
export const wavesOf = (q) => !!q && typeof q.wave === 'number';
// is it BATTLE ROYALE: one life a round (its word carries the round it is on)
export const royaleOf = (q) => !!q && typeof q.round === 'number';
// is it DROP ZONE: a royale of one round you arm yourself in (its word carries what lies on the ground, `loot`: [x, y, which kind] - shared/rules-quickplay.js
// loot.kinds - `shut`: seconds until the ring starts to close, then until it is shut, and `place`: what you came in, once you are out). A seat's k is
// its kills, its d its place (0: still in it)
export const dropOf = (q) => !!q && Array.isArray(q.loot);
// is it LAST ONE STANDING: a few lives each, out for good after the last (its word carries the lives you have left)
export const lastOf = (q) => !!q && typeof q.lives === 'number';
// out with no count back: for the round, the wave - or for good
export const outOf = (q) => wavesOf(q) || royaleOf(q) || (lastOf(q) && !(num(q.lives) > 0));
// is it GUN GAME: a kill a rung up the rack (its word carries the rack's length); the gun a seat is on, from 1
export const gunOf = (q) => !!q && typeof q.rungs === 'number';
export const rungOf = (q, k) => Math.max(1, Math.min(num(q.rungs), num(k) + 1));
// the ring now: [x, y, radius] from the word's [x, y, radius when said, px a second it closes] - or null
export const ringNow = (q, saidAt, now) => (!!q && Array.isArray(q.ring) && q.ring.length >= 3 ? [num(q.ring[0]), num(q.ring[1]), Math.max(0, num(q.ring[2]) - num(q.ring[3]) * Math.max(0, (now - saidAt) / 1000))] : null);
// is it COPS AND ROBBERS: the crew and the police, swapped at half time (its word carries the half)
export const heistOf = (q) => !!q && typeof q.half === 'number';
// is it TANK WARS: a seat is its tank (its word carries `tw`: for each seat [its tank's id, what is left of its armour of
// a hundred] - or 0 while it has none)
export const tanksOf = (q) => !!q && Array.isArray(q.tw);
// what is left of a seat's armour, of a hundred (mine, unless told whose) - null: no tank just now
export const armourOf = (q, i = q ? q.me : -1) => { const t = tanksOf(q) ? q.tw[i] : null; return Array.isArray(t) && num(t[0]) > 0 ? Math.max(0, Math.min(100, Math.round(num(t[1])))) : null; };
// KING OF THE HILL: the server's word carries the hill - [x, y, radius, who has it (-1 nobody, 0 / 1 that side alone, 2
// both on it), seconds until it moves]; what the line says of it, for the side `t` reading it
export const hillOf = (q) => !!q && Array.isArray(q.hill);
export const hillWord = (q, t, small = false) => { const h = num(q.hill[3], -1); return h === 2 ? 'CONTESTED' : h === t ? (small ? 'YOURS' : 'HILL: YOURS') : h === 0 || h === 1 ? (small ? 'THEIRS' : 'HILL: THEIRS') : small ? 'EMPTY' : 'HILL: NOBODY\'S'; };
export const hillCol = (q) => { const h = num(q.hill[3], -1); return h === 0 ? COL.t0 : h === 1 ? COL.t1 : COL.cream; };
// is it GUNSHIPS: a match in the air (its word carries `air` - server gunships.js hud: { hp: your hull of a hundred,
// ring: [x, y, r] where it is drawn, lift: the px its aircraft are drawn up the screen, v: each seat's aircraft })
export const airOf = (q) => !!q && !!q.air && typeof q.air === 'object';
// is it GUNNERY (server/systems/gunnery.js word: t: the match's clock; b: the balloons [id, their circle's middle x, y, its radius,
// rad a second, rad at the start, their own radius, points]; pop: those just burst [x, y, points, whose])
export const huntOf = (q) => airOf(q) && !!q.hunt && Array.isArray(q.hunt.b);
export const balloonAt = (b, t) => { const a = num(b[5]) + num(b[4]) * t; return [num(b[1]) + Math.cos(a) * num(b[3]), num(b[2]) + Math.sin(a) * num(b[3])]; };
export const hullOf = (q) => (airOf(q) ? Math.max(0, Math.min(100, Math.round(num(q.air.hp)))) : 0);
// GUNSHIPS: outside the ring of sky - your aircraft, where the page has it (ents: its entities by id), against the ring
export function airOut(q, ents) {
  if (!airOf(q) || huntOf(q) || q.st !== 'play' || !Array.isArray(q.air.ring) || !Array.isArray(q.air.v) || !ents || typeof ents.get !== 'function') return false;
  const e = ents.get(q.air.v[q.me]);
  return !!e && Math.hypot(num(e.rx, num(e.x)) - num(q.air.ring[0]), num(e.ry, num(e.y)) - num(q.air.lift) - num(q.air.ring[1])) > num(q.air.ring[2]);
}
// is it a race on the water (its word carries `race` - server courserace.js hud: g: the gates in order [x, y, the way through,
// half its width], land: on a track and not the water, n: gates to a lap, laps, v: each seat's craft, full: the clock it started with, rest: seconds the
// others have once someone is home, miss: past a gate not taken, home: the place they came in at). A seat's k is the gates
// it is past, its d its place
export const raceOf = (q) => !!q && !!q.race && Array.isArray(q.race.g) && q.race.g.length > 1;
// the gate a seat with k behind it makes for (the start is gate 0's line, and so is the end of a lap)
export const gateOf = (q, k) => q.race.g[(num(k) + 1) % q.race.g.length];
// the board's two of a race: the lap it is on and the gate of it - or that it is home
export const raceRow = (q, r) => { const n = Math.max(1, num(q.race.n)), L = num(q.race.laps), k = num(r.k); return k >= n * L ? ['IN', ''] : [Math.floor(k / n) + 1, k % n]; };
// is it a match of two sides
export const teamsOf = (q) => !!q && Array.isArray(q.seats) && q.seats.some((s) => s && num(s.t, -1) >= 0);
// a team's total: the server's (sc), or the seats' kills added up
export const teamScore = (q, t) => (Array.isArray(q.sc) && Number.isFinite(Number(q.sc[t])) ? Number(q.sc[t]) : (q.seats || []).reduce((n, s) => n + (s && s.t === t ? num(s.k) : 0), 0));
// the board: the seats that are taken, best first - kills, then the fewer times down, then the seat
// (more: the second number is better the higher it is - BATTLE ROYALE's kills behind its rounds)
export function ranked(seats, more = false) {
  return (seats || []).map((s, i) => (s ? { i, n: String(s.n ?? ''), k: num(s.k), d: num(s.d), t: num(s.t, -1), bot: !!s.bot, down: num(s.down) > 0, c: s.c ? String(s.c) : '', ct: num(s.ct) } : null)).filter(Boolean)
    .sort((a, b) => b.k - a.k || (more ? b.d - a.d : a.d - b.d) || a.i - b.i);
}
// the board's two numbers' names: the word's own (two short words), else kills and times down
export const colsOf = (q) => (raceOf(q) ? ['LAP', 'GT'] : dropOf(q) ? ['K', 'PL'] : q && Array.isArray(q.cols) && q.cols.length === 2 ? q.cols.map((c) => String(c).slice(0, 3)) : ['K', 'D']);
const rankedOf = (q) => (dropOf(q) ? ranked(q.seats).sort((a, b) => (a.d || 0) - (b.d || 0) || b.k - a.k || a.i - b.i) : ranked(q.seats, royaleOf(q) || lastOf(q)));   // (DROP ZONE: whoever is still in it, by kills, then the places as they fell)
// a phone on its side: the top band has a line or two before it is over the middle of the screen (style.css keeps its
// own to that - max-height: 430px), so there the word that you are down is the line's own middle and the feed stands
// after the HUD's notices
export const shortBand = (w, h, touch) => !!touch && w > h && h <= 430;
// the room the board has when it hangs from the line on a phone (the peek): right of the minimap's zone where that
// reaches down beside it, left of whatever a thumb presses on the right at that height - the switches' row, the weapon
// card (boxes [x0, y0, x1, y1]). -> { x, w, two, cp }: its middle and width; two columns where the screen is on its
// side; cp, kills only and no BOT tags, where two columns have little room (a small phone)
export function peekRoom(W, H, top, mapBox, thumbs, teams, seats) {
  const tall = 130;
  let x0 = 8, x1 = W - 8;
  if (mapBox && mapBox[3] > top) x0 = Math.max(x0, mapBox[2] + 8);
  for (const b of thumbs || []) if (b && b[1] < top + tall && b[3] > top && b[0] > W / 2) x1 = Math.min(x1, b[0] - 8);
  if (x1 - x0 < 200) { x0 = 8; x1 = W - 8; }   // (no room at all: over what is there - it takes no touch)
  const two = W > H && (teams || seats > 5), w = Math.min(x1 - x0, two ? 560 : 440);
  return { x: Math.round((x0 + x1) / 2), w: Math.round(w), two, cp: two && w < 400 };
}
// has the match gone without its `off`: no word for STALE_S - while it is played, or once the count it was on (to the
// start, back to the city) has run out. A lobby with no count waits as long as it must
export const stale = (q, saidAt, now) => !!q && now - saidAt > STALE_S * 1000 && (q.st === 'play' || (num(q.left) > 0 && leftNow(q.left, saidAt, now) <= 0));
// seconds left now: what the server said, less the time since it said it
export const leftNow = (left, saidAt, now) => Math.max(0, num(left) - Math.max(0, (now - saidAt) / 1000));
// the line's two ends and its middle while a match is played: { a: mine, b: theirs, mid: [clock, under it] } - each end
// { label, score, cls }. With sides, yours and the other; without, you with your place and the one to beat: the leader,
// or - when that is you - whoever is second. small: where the top's middle column is narrow (a small phone on its side),
// the labels at their shortest
export function standing(q, left = q.left, small = false, next = q.next) {
  if (wavesOf(q)) {   // (SURVIVAL: the wave - the one coming, between two; the waves held; how many of them are up, or the count to the next)
    const on = num(q.wave) > num(q.held), held = num(q.held), to = num(q.to);
    return { a: { label: 'WAVE', score: num(q.wave) + (on ? 0 : 1), cls: 'me' }, b: on ? { label: 'LEFT', score: num(q.foes), cls: 'foe' } : { label: small ? 'IN' : 'NEXT IN', score: Math.ceil(num(next)), cls: 'foe' },
      mid: [clockText(left), small ? `${held}/${to}` : held >= to ? `HELD ${held} - WON` : `HELD ${held} OF ${to}`] };
  }
  if (dropOf(q)) {   // (DROP ZONE: how many still stand; how long until the ring starts to close, or is shut; who you have put down)
    const closing = Array.isArray(q.ring) && num(q.ring[3]) > 0, shut = Math.max(0, num(q.shut) - (num(q.left) - num(left)));
    return { a: { label: small ? 'UP' : 'STANDING', score: num(q.alive), cls: 'me' }, b: { label: 'KILLS', score: q.seats && q.seats[q.me] ? num(q.seats[q.me].k) : 0, cls: 'foe' },
      mid: [clockText(shut), closing || !shut ? (small ? 'RING' : 'RING CLOSING') : small ? 'TO RING' : 'UNTIL THE RING'] };
  }
  if (royaleOf(q)) {   // (BATTLE ROYALE: the rounds you have taken; the round on; how many still stand - or, between two, the count to the next)
    const mine = q.seats && q.seats[q.me] ? num(q.seats[q.me].k) : 0, on = !(num(next) > 0);
    return { a: { label: small ? 'WON' : 'ROUNDS WON', score: mine, cls: 'me' }, b: on ? { label: small ? 'UP' : 'STANDING', score: num(q.alive), cls: 'foe' } : { label: small ? 'IN' : 'NEXT IN', score: Math.ceil(num(next)), cls: 'foe' },
      mid: [clockText(left), small ? `R${num(q.round)}` : `ROUND ${num(q.round)} - TO ${num(q.to)}`] };
  }
  if (lastOf(q)) {   // (LAST ONE STANDING: the lives you have left; how many are still in it)
    return { a: { label: 'LIVES', score: num(q.lives), cls: 'me' }, b: { label: small ? 'IN' : 'STILL IN', score: num(q.alive), cls: 'foe' }, mid: [clockText(left), small ? 'LAST' : 'LAST ONE WINS'] };
  }
  const mid = [clockText(left), `TO ${num(q.to)}`], me = q.seats && q.seats[q.me];
  if (raceOf(q)) {   // (a race: your place; how long it has run - or, with someone home, how long the rest have - over the gate of the lap; the lap)
    const X = q.race, k = me ? num(me.k) : 0, [lap, gt] = raceRow(q, { k }), rest = num(X.rest) > 0 ? Math.max(0, num(X.rest) - (num(q.left) - num(left))) : 0;
    return { a: { label: small ? 'POS' : 'PLACE', score: placeText(me ? num(me.d, 1) : 1), cls: 'me' }, b: { label: 'LAP', score: lap === 'IN' ? 'IN' : `${lap}/${num(X.laps)}`, cls: 'foe' },
      mid: [clockText(rest || Math.floor(num(X.full) - num(left))), num(X.home) > 0 ? (small ? 'HOME' : 'YOU ARE HOME') : num(X.miss) ? (small ? 'BACK' : 'MISSED - GO BACK') : rest ? (small ? 'LEFT' : 'LEFT TO COME IN') : `GATE ${gt + 1}/${num(X.n)}`] };
  }
  if (airOf(q) && !huntOf(q)) mid[1] = small ? `${hullOf(q)}%` : `${mid[1]} - HULL ${hullOf(q)}%`;   // (GUNSHIPS: your aircraft's hull, of a hundred)
  if (heistOf(q) && teamsOf(q)) {   // (COPS AND ROBBERS: what you are this half and your side's bags out; the half; the others')
    const t = me && num(me.t, -1) >= 0 ? me.t : 0, o = t ^ 1, crew = !!q.crew, mine = crew ? 'CREW' : 'POLICE', theirs = crew ? 'POLICE' : 'CREW';
    return { a: { label: small ? mine : `YOU: ${mine}`, score: teamScore(q, t), cls: `t${t} me` }, b: { label: theirs, score: teamScore(q, o), cls: `t${o}` },
      mid: num(next) > 0 ? [`${Math.ceil(num(next))}`, small ? 'SWAP' : 'SIDES SWAP'] : [clockText(left), `HALF ${num(q.half)}${small ? '' : ' OF 2'}`] };
  }
  if (teamsOf(q)) {
    const t = me && num(me.t, -1) >= 0 ? me.t : 0, o = t ^ 1;
    // (KING OF THE HILL: under the clock, who has the hill - the number it is played to is the Guide's and the lobby's)
    return { a: { label: small ? 'YOURS' : `${TEAMS[t]} - YOU`, score: teamScore(q, t), cls: `t${t} me` }, b: { label: small ? 'THEIRS' : TEAMS[o], score: teamScore(q, o), cls: `t${o}` }, mid: hillOf(q) ? [clockText(left), hillWord(q, t, small)] : mid };
  }
  if (tanksOf(q)) {   // (TANK WARS: your kills under what is left of your armour - your place is the board's; the clock; the one to beat)
    const other = ranked(q.seats).find((r) => r.i !== q.me) || null, arm = armourOf(q);
    return { a: { label: arm === null ? 'YOU' : small ? `ARM ${arm}` : `ARMOR ${arm}`, score: me ? num(me.k) : 0, cls: 'me' }, b: other ? { label: (small ? other.n.slice(0, 6) : other.n).toUpperCase(), score: other.k, cls: 'foe' } : { label: '-', score: 0, cls: 'foe' }, mid };
  }
  const R = ranked(q.seats), at = R.findIndex((r) => r.i === q.me), other = R.find((r) => r.i !== q.me) || null;
  if (gunOf(q)) {   // (GUN GAME: the gun you are on of the rack, and the one to beat's)
    const n = num(q.rungs), of = (k) => `${rungOf(q, k)}/${n}`;
    return { a: { label: small ? 'GUN' : 'YOUR GUN', score: of(me ? me.k : 0), cls: 'me' }, b: other ? { label: (small ? other.n.slice(0, 6) : other.n).toUpperCase(), score: of(other.k), cls: 'foe' } : { label: '-', score: of(0), cls: 'foe' }, mid: [clockText(left), small ? 'RACK' : `RACK OF ${n}`] };
  }
  return {
    a: { label: at >= 0 ? (small ? placeText(at + 1) : `YOU - ${placeText(at + 1)}`) : 'YOU', score: me ? num(me.k) : 0, cls: 'me' },
    b: other ? { label: (small ? other.n.slice(0, 6) : other.n).toUpperCase(), score: other.k, cls: 'foe' } : { label: '-', score: 0, cls: 'foe' },
    mid,
  };
}
// whose side a seat is on, as I see it: 'me', 'mate' (my side), 'foe'
export function toneOf(q, i) {
  if (i === q.me) return 'me';
  const me = q.seats && q.seats[q.me], s = q.seats && q.seats[i];
  return wavesOf(q) || (teamsOf(q) && me && s && s.t === me.t) ? 'mate' : 'foe';   // (SURVIVAL: everyone in it is with you)
}
// a seat's colour: its side's; with no sides, mine gold and the rest the red of something against you
export function colOf(q, i) {
  if (i === q.me) return COL.me;
  const s = q.seats && q.seats[i];
  if (raceOf(q)) return COL.cream;   // (a race: nobody is against you but by being ahead)
  return wavesOf(q) ? COL.t0 : teamsOf(q) && s ? (s.t === 1 ? COL.t1 : COL.t0) : COL.foe;
}
// what got someone, as one of the page's line icons (client/touchicons.js): a weapon's own, else the cause's
const CAUSE = { explosion: 'bomb', fire: 'flame', vehicle: 'car-front', crash: 'car-front', fall: 'arrow-big-down', melee: 'fist', ring: 'circle-dot' };
export const glyphFor = (w) => { const g = CAUSE[w] || glyphOfWeapon(w, null); return GLYPH_NAMES.includes(g) ? g : 'crosshair'; };
// a line of the feed: who, whom, with what - and whether it is about me, and each one's side
export function feedLine(f, q) {
  const [a, b, w] = Array.isArray(f) ? f : [], S = q.seats || [], nm = (i) => (i === q.me ? 'YOU' : S[i] ? String(S[i].n ?? '') : '?');
  const own = a === b || a < 0 || a === undefined || a === null;   // (nobody else did it: a fall, their own grenade)
  return { who: own ? '' : nm(a), whom: nm(b), w: String(w || ''), glyph: glyphFor(w), mine: a === q.me || b === q.me, got: a === q.me && !own, lost: b === q.me, ta: own ? '' : toneOf(q, a), tb: toneOf(q, b), ca: own ? '' : sideCls(q, a), cb: sideCls(q, b) };
}
const sideCls = (q, i) => (i === q.me ? 'me' : wavesOf(q) ? 't0' : teamsOf(q) && q.seats[i] ? `t${q.seats[i].t === 1 ? 1 : 0}` : 'foe');
// did I win (a draw: nobody)
export function wonBy(q, i = q.me) {
  if (!(q.win >= 0) || q.win === DRAW) return false;
  if (wavesOf(q)) return q.win === 0;   // (SURVIVAL: all of you, or none - the waves that win were held, or not)
  const s = q.seats && q.seats[i];
  return teamsOf(q) ? !!s && s.t === q.win : i === q.win;
}
// the result's headline and its tone
export function headline(q) {
  if (q.win === DRAW) return ['A DRAW', 'draw'];
  if (!(q.win >= 0)) return ['MATCH OVER', 'draw'];
  const won = wonBy(q);
  if (wavesOf(q)) return [won ? 'YOU HELD OUT' : 'OVERRUN', won ? 'won' : 'lost'];
  if (raceOf(q) && !won) return [`YOU CAME ${placeText(q.seats && q.seats[q.me] ? num(q.seats[q.me].d, 1) : 1)}`, 'draw'];
  if (dropOf(q) && !won) return [`YOU CAME ${placeText(Math.max(2, num(q.place, 2)))}`, 'draw'];
  if (huntOf(q) && !won) return [`YOU CAME ${placeText(Math.max(1, ranked(q.seats).findIndex((r) => r.i === q.me) + 1))}`, 'draw'];
  return [teamsOf(q) ? (won ? 'YOUR TEAM WINS' : 'YOUR TEAM LOSES') : won ? 'YOU WIN' : 'YOU LOSE', won ? 'won' : 'lost'];
}
// what the result says you got: [[label, value, tone]...] - the pay, the experience, the rank; then what a rank opened
export function resultLines(res) {
  if (!res) return { cells: [], up: false, upText: '', got: [], more: [] };
  const cells = [];
  if (res.pay !== undefined) cells.push(['PAID', `$${Math.round(num(res.pay)).toLocaleString('en-US')}`, num(res.pay) > 0 ? 'cash' : 'none']);
  if (res.xp !== undefined) cells.push(['EXPERIENCE', `+${Math.round(num(res.xp)).toLocaleString('en-US')}`, 'xp']);
  if (res.rank !== undefined) cells.push(['RANK', String(num(res.rank)), res.up ? 'up' : 'rank']);
  // (the server's result, 12-24: day / cap the day's dollars so far and its ceiling; name the rank's name, up how many
  // ranks gained, next the next rank's name - '' at the top - and left the experience to it. A match stood through pays 0)
  const money = (v) => `$${Math.round(num(v)).toLocaleString('en-US')}`, name = res.name ? String(res.name) : '', up = Math.max(0, Math.floor(num(res.up))), more = [];
  const rank = [];
  if (!up && name) rank.push(name);
  if (res.next) rank.push(`Next: ${String(res.next)}${res.left !== undefined ? ` in ${Math.max(0, Math.round(num(res.left))).toLocaleString('en-US')} XP` : ''}`);
  else if (res.next === '' && name) rank.push('Top rank');
  if (rank.length) more.push(rank.join(' - '));
  // (the Arena title's share of it - server/systems/quickplay.js paidReal: axp the title's XP this match gave, aname the rank held now)
  if (num(res.axp) > 0) more.push(`Arena title +${Math.round(num(res.axp)).toLocaleString('en-US')} XP${res.aname ? ` - ${String(res.aname)}` : ''}`);
  if (num(res.cap) > 0 && res.day !== undefined) more.push(num(res.day) >= num(res.cap) ? `Today's ${money(res.cap)} reached` : `Today ${money(res.day)} of ${money(res.cap)}`);
  return { cells, up: up > 0, upText: up ? `RANK UP${up > 1 ? ` x${up}` : ''}${name ? ` - ${name.toUpperCase()}` : ''}` : '', got: Array.isArray(res.got) ? res.got.map(String).filter(Boolean) : [], more };
}
// is there room for the board at the side while a match is played: not on a phone - upright, or on its side with the
// buttons under your plate - but on anything with a keyboard or a pad, and a tablet on its side
export const sideBoard = (w, h, touch) => w > h && h >= (touch ? 600 : 500) && w >= 900;
// how many feed lines at once, and how long each stands: by the screen
export const feedRoom = (w, h, touch) => (!touch ? { n: FEED.n, s: FEED.s } : Math.min(w, h) >= 600 ? { n: FEED.tablet, s: FEED.s } : { n: FEED.phone, s: FEED.phoneS });
// who got me last (the feed's newest line about my going down), for the words while I am down
export const lastOnMe = (feed, q) => { for (let i = feed.length - 1; i >= 0; i--) if (feed[i].f[1] === q.me) return feed[i].f; return null; };

// ---- the plates (the HUD's own look: style.css - navy, a near-black edge, a gold rim inside, a hard shadow, CLA Pixel;
// every colour, type size and corner from its tokens: test/uitokens.test.js holds this to them) ---------------------------
const CSS = `
#mh-line{display:flex;align-items:stretch;flex:none;z-index:6;min-height:36px;color:var(--pad-cream);font:700 var(--fs-2) var(--pixel);white-space:nowrap;animation:enter var(--t2) var(--ease)}
#mh-line .mh-c{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:76px;padding:2px var(--s3);line-height:1.05}
#mh-line .mh-c small{max-width:150px;overflow:hidden;font:700 var(--fs-1) var(--pixel);letter-spacing:1px;color:var(--pad-mute)}
#mh-line .mh-c b{font:700 var(--fs-4) var(--pixel);color:var(--pad-cream)}
#mh-line .mh-m{min-width:64px;border-left:2px solid var(--pad-ink);border-right:2px solid var(--pad-ink)}
#mh-line .mh-m b{color:var(--pad-gold)}
#mh-line .mh-m.low b{color:var(--pad-fire)}
#mh-line .mh-m.dn :is(b,small){color:var(--pad-fire)}
#mh-line .me small{color:var(--pad-gold)}
#mh-line .foe small{color:var(--pad-cream)}
#mh-line .t0{box-shadow:inset 0 -4px 0 var(--pad-roll)}
#mh-line .t1{box-shadow:inset 0 -4px 0 var(--heat)}
#mh-line .t0 b{color:var(--pad-roll)}
#mh-line .t1 b{color:var(--heat)}
#mh-line.msg{align-items:center;gap:var(--s2);padding:0 var(--s3)}
#mh-line.msg b{font:700 var(--fs-3) var(--pixel);color:var(--pad-gold);letter-spacing:1px}
#mh-line.msg span{font:700 var(--fs-2) var(--pixel);color:var(--pad-cream);overflow:hidden}
#mh-feed{display:flex;flex-direction:column;align-items:center;gap:2px;flex:none;z-index:6}
#mh-feed:empty{display:none}
.mh-f{display:flex;align-items:center;gap:6px;max-width:100%;box-sizing:border-box;padding:2px 8px;background:var(--pad-veil);border:2px solid var(--pad-ink);font:700 var(--fs-2) var(--pixel);line-height:1.2;color:var(--pad-cream);white-space:nowrap;transition:opacity var(--t3) var(--ease)}
.mh-f svg{flex:none;width:18px;height:18px;color:var(--pad-mute)}
.mh-f span{min-width:0;overflow:hidden}
.mh-f.mine{border-color:var(--pad-gold)}
.mh-f.old{opacity:0}
.mh-f .me,.mh-r.me span{color:var(--pad-gold)}
.mh-f .t0,.mh-r.t0 span{color:var(--pad-roll)}
.mh-f .t1,.mh-r.t1 span{color:var(--heat)}
.mh-f .foe{color:var(--pad-cream)}
#mh-note{display:flex;flex-direction:column;align-items:center;gap:2px;flex:none;z-index:6;padding:var(--s2) var(--s4);color:var(--pad-cream);font:700 var(--fs-2) var(--pixel);text-align:center;animation:enter var(--t2) var(--ease)}
#mh-note h3{margin:0;font:700 var(--fs-5) var(--pixel);letter-spacing:2px;color:var(--pad-gold)}
#mh-note.down{box-shadow:inset 0 0 0 2px var(--pad-fire),var(--pn-drop)}
#mh-note.down h3{color:var(--pad-fire)}
#mh-note p{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px;margin:0;max-width:min(420px,80vw);font:700 var(--fs-2) var(--pixel);color:var(--pad-cream)}
#mh-note p.dim{color:var(--pad-mute)}
#mh-note p svg{width:18px;height:18px;color:var(--pad-mute)}
#mh-note b{color:var(--pad-gold)}
#mh-side{flex:none;width:var(--trw);box-sizing:border-box;padding:var(--s1) 0;text-align:left;animation:enter var(--t2) var(--ease)}
.mh-h,.mh-r{display:grid;grid-template-columns:22px minmax(0,1fr) 30px 30px;align-items:center;column-gap:4px;padding:0 var(--s2);font:700 var(--fs-2) var(--pixel);line-height:1.5;color:var(--pad-cream);white-space:nowrap}
.mh-h{font:700 var(--fs-1) var(--pixel);letter-spacing:1px;color:var(--pad-mute)}
.mh-h.t0 span{color:var(--pad-roll)}
.mh-h.t1 span{color:var(--heat)}
.mh-h+.mh-h,.mh-r+.mh-h{margin-top:var(--s1);border-top:2px solid var(--pad-ink);padding-top:2px}
.mh-r i,.mh-h i{font-style:normal;color:var(--pad-mute);text-align:right}
.mh-r span{overflow:hidden;text-overflow:ellipsis}
.mh-r span small{margin-left:6px;font:700 var(--fs-1) var(--pixel);color:var(--pad-mute)}
.mh-r span small.cd{letter-spacing:.5px}
.mh-r span small.c1{color:var(--pad-obj)}
.mh-r span small.c2{color:var(--pad-cream)}
.mh-r span small.c3{color:var(--pad-gold)}
.mh-r b,.mh-h b,.mh-r em,.mh-h em{font-style:normal;text-align:right}
.mh-r em,.mh-h em{color:var(--pad-mute)}
.mh-r.me{background:var(--gold-t)}
.mh-r.down span{opacity:.5}
.mh-r.win i{color:var(--pad-gold)}
#mh-panel{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;pointer-events:none}
#mh-panel.peek{align-items:flex-start;justify-content:flex-start}
.mh-p{flex:none;box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-height:calc(100dvh - 24px);overflow:hidden;padding:var(--s3) var(--s2);text-align:center;color:var(--pad-cream);font:700 var(--fs-2) var(--pixel);animation:enter var(--t2) var(--ease)}
#mh-panel h2{margin:0;font:700 var(--fs-5) var(--pixel);letter-spacing:2px;color:var(--pad-cream)}
#mh-panel h2.won{color:var(--pad-cash)}
#mh-panel h2.lost{color:var(--pad-fire)}
#mh-panel .mh-sub{margin:2px 0 var(--s2);color:var(--pad-mute)}
#mh-panel .mh-b{text-align:left}
#mh-panel .mh-res{display:flex;justify-content:center;gap:var(--s2);margin-top:var(--s2);padding-top:var(--s2);border-top:2px solid var(--pad-ink)}
#mh-panel .mh-res div{display:flex;flex-direction:column;flex:1;min-width:0;padding:var(--s1);background:var(--pad-ink)}
#mh-panel .mh-res small{font:700 var(--fs-1) var(--pixel);letter-spacing:1px;color:var(--pad-mute)}
#mh-panel .mh-res b{font:700 var(--fs-4) var(--pixel);color:var(--pad-cream)}
#mh-panel .mh-res .cash b{color:var(--pad-cash)}
#mh-panel .mh-res .up b,#mh-panel .mh-up{color:var(--pad-gold)}
#mh-panel .mh-up{margin-top:var(--s1);font:700 var(--fs-3) var(--pixel);letter-spacing:1px}
#mh-panel .mh-got{margin-top:2px;color:var(--pad-cream)}
#mh-panel .mh-more{margin-top:2px;color:var(--pad-mute)}
#mh-panel .mh-back{margin-top:var(--s2);color:var(--pad-mute)}
.mh-p.two .mh-b{display:grid;grid-template-columns:1fr 1fr;column-gap:var(--s2);align-items:start}
.mh-p.two{width:min(640px,calc(100vw - 32px))}
.mh-p.peek{padding:var(--s1)}
.mh-p.peek :is(.mh-h,.mh-r){line-height:1.25}
.mh-p.cp :is(.mh-h,.mh-r){grid-template-columns:16px minmax(0,1fr) 26px;padding:0 var(--s1)}
.mh-p.cp :is(.mh-h,.mh-r) :is(em,small){display:none}
#mh-line.tap{position:relative;margin-bottom:5px;pointer-events:auto;cursor:pointer;touch-action:manipulation}
#mh-line.tap::after{content:'';position:absolute;left:50%;top:100%;margin:3px 0 0 -5px;border:5px solid transparent;border-top-color:var(--pad-gold)}
#mh-side .mh-col+.mh-col,.mh-p:not(.two) .mh-col+.mh-col{margin-top:var(--s1);border-top:2px solid var(--pad-ink);padding-top:2px}
.mh-h span{overflow:hidden}
body:not(.touch) :is(#mh-line,#mh-feed,#mh-note,#mh-side,.mh-p){zoom:var(--zk,1)}
.touch:not(.portrait) #hud-tr>#mh-side{grid-column:1/-1;justify-self:end}
@media (max-height:430px){.touch:not(.portrait) #hud-tc>#mh-feed{order:1}.touch:not(.portrait) #hud-tc:has(#toasts .toast) #mh-feed{display:none}}
.touch #mh-line{min-height:40px}
.touch #mh-line .mh-c{min-width:60px;padding:3px var(--s2)}
.touch #mh-line .mh-c b{font:700 var(--fs-3) var(--pixel)}
#mh-line.sm .mh-c{min-width:40px;padding:3px 6px}
#mh-line.sm .mh-c small{max-width:56px;letter-spacing:0}
#mh-line.sm .mh-m{min-width:46px}
#mh-line.sm.msg{padding:0 var(--s2)}
#mh-note.sm{padding:var(--s1) var(--s2)}
#mh-note.sm p{max-width:100%}
.touch #mh-note h3,.touch #mh-panel h2{font:700 var(--fs-4) var(--pixel)}
.touch .mh-p{padding:var(--s2) var(--s1)}
.touch .mh-h,.touch .mh-r{line-height:1.35}
body.portrait #hud-tc>:is(#mh-line,#mh-feed,#mh-note){align-self:center}
`;

// ---- the match as this page holds it ----------------------------------------------------------------------------------
let V = null;   // { S, q, at (when q came, ms), feed: [{ f, at }], ids: Map(ped id -> seat), el: { css, line, feed, note, side, panel }, html: {}, timer, peek (the board up until, ms), rows: [[el, its own words]] }
const DOC = () => (typeof document !== 'undefined' ? document : null);
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const isTouch = () => { const d = DOC(); return !!(d && d.body && d.body.classList && d.body.classList.contains('touch')); };
const size = () => (typeof innerWidth === 'number' ? [innerWidth, innerHeight] : [1280, 720]);
// the photo mode's clean screen (client/director.js body.cine-clean: no marks, labels or HUD - its own rule hides the plates)
const isClean = () => { const d = DOC(); return !!(d && d.body && d.body.classList && d.body.classList.contains('cine-clean')); };

function make(S) {
  const d = DOC(), el = {};
  if (d) {
    el.css = d.createElement('style'); el.css.textContent = CSS; d.head.appendChild(el.css);
    const mk = (id, cls) => { const e = d.createElement('div'); e.id = id; if (cls) e.className = cls; return e; };
    el.line = mk('mh-line', 'plate'); el.feed = mk('mh-feed'); el.note = mk('mh-note', 'plate'); el.side = mk('mh-side', 'plate'); el.panel = mk('mh-panel');   // (the panel: a layer over the HUD that places its plate - in the middle for the result, hung from the line for the peek. The plate comes in with the HUD's own `enter`, which moves it: the placing is the layer's, not the plate's)
    const tc = d.getElementById('hud-tc'), tr = d.getElementById('hud-tr'), hud = d.getElementById('hud') || d.body;
    // the top centre: the match's line first, its word and its feed under it - then the objective, the bars, the notices
    if (tc) { tc.prepend(el.line, el.note, el.feed); } else { hud.append(el.line, el.note, el.feed); }
    (tr || hud).append(el.side);
    hud.append(el.panel);
    for (const e of [el.line, el.feed, el.note, el.side, el.panel]) e.hidden = true;
    // a tap on the line (where it says it takes one: sync): the board up, or away again. The board itself takes no
    // touch: what is under it - the game, a thumb's button - still gets it
    if (el.line.addEventListener) el.line.addEventListener('click', () => { if (V && V.q && V.q.st === 'play') { V.peek = V.peek > nowMs() ? 0 : nowMs() + PEEK_S * 1000; sync(); } });
  }
  const v = { S, q: null, at: 0, feed: [], ids: new Map(), el, html: {}, timer: 0, peek: 0, rows: [] };
  // the menu's two QUICK PLAY entries (index.html: the pause list's row, Settings > GAME) say what they do now
  if (d && d.querySelector) for (const sel of ['#pause [data-p="quick"] small', '#settings [data-h="quick"] .note']) { const e = d.querySelector(sel); if (e) { v.rows.push([e, e.textContent]); e.textContent = IN_NOTE; } }
  if (typeof setInterval === 'function') { v.timer = setInterval(() => { if (V === v) sync(); }, 250); if (v.timer && v.timer.unref) v.timer.unref(); }
  return v;
}
function clear() {
  if (!V) return;
  if (V.S && V.S.watch && V.S.watch.qp) V.S.watch = null;   // (the match is gone: the camera back on you)
  if (V.timer) clearInterval(V.timer);
  for (const e of Object.values(V.el)) if (e && e.remove) e.remove();
  for (const [e, words] of V.rows) e.textContent = words;
  V = null;
}
// put words into a plate only when they change; hidden with none
function put(key, html, cls = null) {
  const e = V.el[key];
  if (!e) return;
  const on = html !== null && html !== '';
  if (e.hidden !== !on) e.hidden = !on;
  if (cls !== null && V.html[`${key}:c`] !== cls) { V.html[`${key}:c`] = cls; e.className = cls; }
  if (on && V.html[key] !== html) { V.html[key] = html; e.innerHTML = html; }
}

// (a seat's card - the Arena title's line, server/systems/arena.js: beside the name on the RESULT's board only, where
// there is the room and the time to read it; in the metal of its tone - bronze, silver, platinum)
const rowHtml = (q, r, n, win, over = false) => { const [rk, rd] = raceOf(q) ? raceRow(q, r) : dropOf(q) ? [r.k, r.d || (over ? 1 : '')] : [r.k, r.d]; return `<div class="mh-r ${sideCls(q, r.i)}${r.down ? ' down' : ''}${win ? ' win' : ''}"><i>${n}</i><span>${esc(r.n)}${r.bot ? '<small>BOT</small>' : ''}${over && r.c ? `<small class="cd c${Math.max(1, Math.min(3, r.ct | 0))}">◆ ${esc(r.c.toUpperCase())}</small>` : ''}</span><b>${rk}</b><em>${rd}</em></div>`; };
// the board's rows: with sides, each side under its name and total (mine first); without, everyone best first
export function boardHtml(q, over = false, brief = false) {
  const R = rankedOf(q), [c1, c2] = colsOf(q);
  if (!teamsOf(q)) return `<div class="mh-col"><div class="mh-h"><i></i><span>${brief ? '' : esc(String(q.name || 'MATCH').toUpperCase())}</span><b>${esc(c1)}</b><em>${esc(c2)}</em></div>${R.map((r, n) => rowHtml(q, r, n + 1, over && wonBy(q, r.i), over)).join('')}</div>`;
  // (a phone's columns are narrow: "YOURS" there - and at their narrowest the side's name alone: your own row is marked)
  const me = q.seats[q.me], first = me && me.t === 1 ? 1 : 0, mine = brief ? '' : isTouch() ? ' - YOURS' : ' - YOUR TEAM';
  return [first, first ^ 1].map((t) => `<div class="mh-col"><div class="mh-h t${t}"><i></i><span>${TEAMS[t]}${me && me.t === t ? mine : ''}</span><b>${teamScore(q, t)}</b><em>D</em></div>${R.filter((r) => r.t === t).map((r, n) => rowHtml(q, r, n + 1, over && q.win === t, over)).join('')}</div>`).join('');
}
// the board for the middle of the screen (the result; the peek): two columns where the screen is wide enough for them -
// the two sides side by side, or, on a phone on its side, eight seats in two fours; upright, one under the other
const twoCols = (q, w, h) => w >= 560 && (teamsOf(q) || (h < 520 && ranked(q.seats).length > 5));
function boardCols(q, two, over, brief = false) {
  if (!two || teamsOf(q)) return boardHtml(q, over, brief);
  // (the match's name once, over the first column of the result - the peek hangs from the line that says it already)
  const rows = rankedOf(q), half = Math.ceil(rows.length / 2), [c1, c2] = colsOf(q), head = (k) => `<div class="mh-h"><i></i><span>${over && !k ? esc(String(q.name || 'MATCH').toUpperCase()) : ''}</span><b>${esc(c1)}</b><em>${esc(c2)}</em></div>`;
  return [rows.slice(0, half), rows.slice(half)].map((part, k) => `<div class="mh-col">${head(k)}${part.map((r, n) => rowHtml(q, r, n + 1 + k * half, over && wonBy(q, r.i), over)).join('')}</div>`).join('');
}
const cellHtml = (c, mid = false, low = false) => (mid ? `<div class="mh-c mh-m${low ? ' low' : ''}"><b>${esc(c[0])}</b><small>${esc(c[1])}</small></div>` : `<div class="mh-c ${c.cls}"><small>${esc(c.label)}</small><b>${esc(c.score)}</b></div>`);
const feedHtml = (L) => `${L.who ? `<span class="${L.ca}">${esc(L.who)}</span>` : ''}${glyph(L.glyph)}<span class="${L.cb}">${esc(L.whom)}</span>`;

// the plates brought up to what the match is now (each word from the server, and four times a second for the clocks)
function sync() {
  if (!V || !V.q) return;
  const q = V.q, now = nowMs(), left = leftNow(q.left, V.at, now), [w, h] = size(), touch = isTouch(), title = String(q.name || 'MATCH').toUpperCase();
  // (gone without its `off`: the game left for the title, or no word from the server for a long while - stale, above)
  if ((V.S && V.S.playing === false) || stale(q, V.at, now)) { clear(); return; }
  // (the top's middle column: a small phone on its side leaves it some 160 px - the line at its shortest; an upright one
  // some 360 - a word or two, not a sentence)
  const room = feedRoom(w, h, touch), col = V.el.line && V.el.line.parentElement ? V.el.line.parentElement.clientWidth : 0, small = col > 0 && col < 250, narrow = col > 0 && col < 400;
  V.feed = V.feed.filter((x) => now - x.at < (room.s + 0.4) * 1000);
  const me = q.seats && q.seats[q.me], down = q.st === 'play' && me && num(me.down) > 0;
  if (q.st !== 'play') V.peek = 0;
  if (q.st === 'wait') {
    const names = ranked(q.seats).map((r) => (r.i === q.me ? 'You' : r.n));
    put('line', `<b>${esc(title)}</b>${narrow ? '' : `<span>${q.arena ? esc(String(q.arena)) : ''}</span>`}`, `plate msg${small ? ' sm' : ''}`);
    put('note', `<h3>${num(q.left) > 0 ? `${small ? 'IN' : 'STARTS IN'} ${Math.ceil(left)}` : 'WAITING'}</h3>${narrow && q.arena ? `<p>${esc(String(q.arena))}</p>` : ''}<p>${names.length} in: ${esc(names.join(', '))}</p>${q.line && !small ? `<p class="dim">${esc(q.line)}</p>` : ''}`, `plate${small ? ' sm' : ''}`);
    put('feed', ''); put('side', ''); put('panel', '');
    return;
  }
  if (q.st === 'over') {
    // (the line names the match, as in the lobby - the panel under it says how it went, in the server's own words)
    const [hl, tone] = headline(q), R = resultLines(q.res), two = twoCols(q, w, h);
    put('line', small ? `<b>${hl}</b>` : `<b>${esc(title)}</b>${narrow ? '' : `<span>${q.arena ? esc(String(q.arena)) : ''}</span>`}`, `plate msg${small ? ' sm' : ''}`);
    put('panel', `<div class="plate mh-p${two ? ' two' : ''}"><h2 class="${tone}">${hl}</h2><div class="mh-sub">${esc(q.line || '')}</div><div class="mh-b">${boardCols(q, two, true)}</div>`
      + (R.cells.length ? `<div class="mh-res">${R.cells.map(([l, v, t]) => `<div class="${t}"><small>${l}</small><b>${esc(v)}</b></div>`).join('')}</div>` : '')
      + (R.up ? `<div class="mh-up">${esc(R.upText)}</div>` : '') + (R.got.length ? `<div class="mh-got">New: ${esc(R.got.join(', '))}</div>` : '')
      + R.more.map((t) => `<div class="mh-more">${esc(t)}</div>`).join('')
      + (num(q.left) > 0 ? `<div class="mh-back">Back where you stood in ${Math.ceil(left)}</div>` : '') + '</div>', '');
    put('note', ''); put('feed', ''); put('side', '');
    return;
  }
  // played
  const wv = wavesOf(q), ry = royaleOf(q), lo = lastOf(q), st = standing(q, left, small, wv || ry || heistOf(q) ? leftNow(q.next, V.at, now) : 0), side = sideBoard(w, h, touch), peek = !side && V.peek > now, short = shortBand(w, h, touch);
  const back = down ? Math.max(1, Math.ceil(leftNow(me.down, V.at, now))) : 0;
  if (!down && airOut(q, V.S && V.S.ents)) st.mid = [small ? 'BACK' : 'TURN BACK', small ? `${hullOf(q)}%` : `HULL ${hullOf(q)}%`];   // (GUNSHIPS: outside the ring of sky - the middle says so, where the clock stood)
  // (no room for the board at the side: the line takes a tap and brings it up - PEEK_S, or until it is tapped again.
  // Down on a phone on its side, the line's middle says so in place of the clock - no plate of its own under it)
  put('line', cellHtml(st.a) + (down && short ? `<div class="mh-c mh-m dn"><b>DOWN</b><small>${wv ? (small ? 'WAIT' : 'UNTIL IT IS HELD') : dropOf(q) ? (small ? placeText(num(q.place, 2)) : `YOU CAME ${placeText(num(q.place, 2))}`) : ry ? (small ? 'OUT' : 'OUT THIS ROUND') : lo && outOf(q) ? (small ? 'OUT' : 'NO LIVES LEFT') : `${small ? '' : 'BACK IN '}${back}`}</small></div>` : cellHtml(st.mid, true, left <= 30)) + cellHtml(st.b), `plate${small ? ' sm' : ''}${side ? '' : ' tap'}`);
  // (down, the word under the line says who got you: the feed waits, so the band stays short of the middle - but on a
  // phone on its side, where there is no such word, the feed's own line says it)
  const lines = down && !short ? [] : V.feed.slice(-room.n);
  put('feed', lines.map((x) => { const L = feedLine(x.f, q); return `<div class="mh-f${L.mine ? ' mine' : ''}${now - x.at > room.s * 1000 ? ' old' : ''}">${feedHtml(L)}</div>`; }).join(''));
  if (down && !short) {
    const by = lastOnMe(V.feed, q), L = by ? feedLine(by, q) : null;
    put('note', `<h3>DOWN</h3>${L && L.who ? `<p>${glyph(L.glyph)}<span>by <b>${esc(L.who)}</b></span></p>` : ''}<p class="dim">${wv ? 'Back when the wave is held' : dropOf(q) ? `You came ${placeText(num(q.place, 2)).toLowerCase()} of ${(q.seats || []).length} - watch it to the end` : ry ? 'One life a round - back for the next' : lo && outOf(q) ? 'No lives left - watch it to the end' : lo ? `Back in ${back} - ${num(q.lives)} ${num(q.lives) === 1 ? 'life' : 'lives'} left` : `Back in ${back}`}</p>${eyeName(q) ? `<p class="dim">Watching <b>${esc(eyeName(q))}</b></p>` : ''}`, `plate down${small ? ' sm' : ''}`);
  } else put('note', '');
  put('side', side ? boardHtml(q, false, touch) : '');   // (a tablet's plate is the narrow one: the side's name alone)
  // (it hangs from the line, not in the middle of the screen - your own figure stays in sight under it - in the room
  // between the minimap and the thumbs' switches: peekRoom)
  if (peek) {
    const top = V.el.line.getBoundingClientRect ? Math.round(V.el.line.getBoundingClientRect().bottom + 8) : 64, R = peekRoom(w, h, top, boxOf('#hud-tl')[0], boxOf('#tbtns [data-b], #weapon'), teamsOf(q), ranked(q.seats).length);
    put('panel', `<div class="plate mh-p peek${R.two ? ' two' : ''}${R.cp ? ' cp' : ''}" style="margin:${top}px 0 0 ${Math.round(R.x - R.w / 2)}px;width:${R.w}px"><div class="mh-b">${boardCols(q, R.two, false, R.cp)}</div></div>`, 'peek');
  } else put('panel', '', 'peek');
}
// the boxes of what a selector finds on the page and shows
function boxOf(sel) {
  const d = DOC(), out = [];
  if (d && d.querySelectorAll) for (const e of d.querySelectorAll(sel)) { const r = e.getBoundingClientRect ? e.getBoundingClientRect() : null; if (r && r.width > 0 && r.height > 0) out.push([r.left, r.top, r.right, r.bottom]); }
  return out;
}

// ---- the server's word ({ t: 'soc', qp }: client/carsoccer.js onMsg) ----------------------------------------------------
export function onMsg(S, q) {
  if (!q || typeof q !== 'object') return;
  if (q.off) { clear(); return; }
  if (!V) V = make(S);
  const now = nowMs();
  for (const f of Array.isArray(q.feed) ? q.feed : []) if (Array.isArray(f)) V.feed.push({ f, at: now });
  if (V.feed.length > 12) V.feed.splice(0, V.feed.length - 12);
  if (V.q && V.q.st !== q.st) V.feed = q.st === 'play' ? V.feed : [];   // (a new part of it: the lobby's and the last match's lines gone)
  if (huntOf(q)) hunted(q, now);
  V.q = q; V.at = now;
  watch(S, q);
  V.ids.clear();
  (q.seats || []).forEach((s, i) => { if (s && s.id) V.ids.set(s.id, i); });
  sync();
}

// OUT FOR THE ROUND, YOU WATCH: the server names one of the match still up (`eye`, their ped) and sends the world round
// them; the camera goes there by the page's own way of watching someone (main.js watchCam: S.watch { eid, n, at }).
// Ours only - marked `qp` - so someone the page was already watching (an admin's own watch) is left as it was.
export const eyeOf = (q) => (q && q.st === 'play' && num(q.eye) > 0 ? num(q.eye) : 0);
export const eyeName = (q) => { const id = eyeOf(q), s = id ? (q.seats || []).find((x) => x && x.id === id) : null; return s ? String(s.n || '') : ''; };
export function watch(S, q) {
  if (!S) return;
  const eid = eyeOf(q), W = S.watch;
  if (W && !W.qp) return;
  if (!eid) { if (W) S.watch = null; return; }
  if (W && W.eid === eid) { W.at = nowMs(); return; }
  S.watch = { eid, n: eyeName(q), at: nowMs(), qp: 1 };
}

// ---- the marks in the world (the page's S.soc.draw, each frame: g in the world's own coordinates) ------------------------
// a mark over each of the match's people on the screen: a small arrow head in their side's colour, pixels of the art's
// own size, a dark rim - above a player's name, and with a bot's name under it (the page names only players)
export function draw(g, F) {
  if (!V || !V.q || V.q.st === 'over' || !F || isClean()) return;
  const q = V.q, z = F.z || 1, S = V.S || {}, head = typeof window !== 'undefined' && window.CLA_POLISH ? HEAD_POLISH : HEAD, k = markScale();
  // WHAT A MATCH PUTS ON THE GROUND IS THE WORLD'S OWN KIND OF MARKER: light studs in the art's pixels (the owner,
  // 12-01: client/render/groundmarks.js - the page keeps the module at S.gm; `test/groundmarks.test.js` holds every
  // marker to it, and a dashed stroke - what the ring was first drawn as - is none).
  const GM = S.gm, now = typeof F.now === 'number' ? F.now : nowMs() / 1000, cull = F.view ? { view: F.view } : null;
  // BATTLE ROYALE's ring: red studs round it, closing as the server said it would
  const ring = q.st === 'play' ? ringNow(q, V.at, nowMs()) : null;
  if (ring && GM) { const r = Math.max(8, ring[2]); GM.studRing(g, ring[0], ring[1], r, r, COL.foe, now, cull); }
  if (dropOf(q) && q.st === 'play') lying(g, F, q, ring, S);   // (DROP ZONE: what lies on the ground, and the way to a gun, or back into the ring)
  // KING OF THE HILL: the hill - studs round it in the colour of the side that has it alone, with the faintest wash of
  // it; pale, and no wash, while nobody has it or both sides are on it
  if (hillOf(q) && q.st === 'play' && GM) { const h = q.hill, r = Math.max(8, num(h[2])), alone = num(h[3], -1) === 0 || num(h[3], -1) === 1; GM.studRing(g, num(h[0]), num(h[1]), r, r, hillCol(q), now, alone ? { ...(cull || {}), wash: true } : cull); }
  // COPS AND ROBBERS: the middle the bag lies at (pale studs), the crew's way out (studs in the crew's colour, the
  // faintest wash) and the bag - a gold square with a dark rim, on the ground or over its carrier's head
  if (heistOf(q) && q.st === 'play') {
    const spot = (p, col, r, o) => { if (GM && Array.isArray(p)) GM.studRing(g, num(p[0]), num(p[1]), r, r * 0.6, col, now + num(p[0]) * 0.01, o); };
    g.save();
    spot(q.vault, COL.cream, 30, null); spot(q.out, q.att === 1 ? COL.t1 : COL.t0, 40, { wash: true });
    const B = Array.isArray(q.bag) ? q.bag : null;
    if (B && num(B[2]) !== 3) {
      let bx = num(B[0]), by = num(B[1]);
      if (num(B[2]) === 1 && F.peds) { const c = F.peds.find((p) => V.ids.get(p.id) === B[3] && p.rx !== undefined); if (c) { bx = c.rx; by = c.ry - head - 22 / z; } }
      const u = 2 / z;
      g.fillStyle = COL.ink; g.fillRect(bx - 5 * u - u, by - 4 * u - u, 10 * u + 2 * u, 8 * u + 2 * u);
      g.fillStyle = COL.me; g.fillRect(bx - 5 * u, by - 4 * u, 10 * u, 8 * u);
      g.fillStyle = COL.ink; g.fillRect(bx - u, by - 2 * u, 2 * u, 4 * u);
    }
    g.restore();
  }
  if (raceOf(q)) raceMarks(g, F, q, z, k, GM, now, cull);   // (the water races: the gates, the way to the next, a mark over each craft)
  if (tanksOf(q) && F.vehs) tankMarks(g, F, q, z, k);   // (TANK WARS: nobody is on foot - the marks stand over the tanks)
  // GUNSHIPS: the ring of sky - studs where the server put it, up the screen by the match's height (the plane its
  // aircraft are drawn in): pale before the start, red in play - and a mark over each of the match's aircraft, yours
  // gold and larger, a bot's name under its own (a player's the page writes: main.js tagY, half a hull above them)
  if (airOf(q)) {
    const A = q.air, R = Array.isArray(A.ring) && A.ring.length >= 3 ? A.ring : null, ids = Array.isArray(A.v) ? A.v : [];
    // (the ring stands where the page draws the match's aircraft: up the screen by the lift it has drawn them with - the
    // word's own lift where none of them is on the screen, none at all in a view that stands nothing up)
    let up = num(A.lift); for (const a of F.air || []) if (a && a.id && a._lift !== undefined && ids.includes(a.id)) up = Math.min(up, a._lift);
    if (R && GM) { const r = Math.max(8, num(R[2])); GM.studRing(g, num(R[0]), num(R[1]) + num(A.lift) - up, r, r, q.st === 'play' && !huntOf(q) ? COL.foe : COL.cream, now, cull); }
    if (huntOf(q) && q.st === 'play') balloons(g, F, q, z, up, now);
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const a of F.air || []) {
      const i = a && a.id ? ids.indexOf(a.id) : -1, seat = i >= 0 && q.seats ? q.seats[i] : null;
      if (!seat || a.rx === undefined) continue;
      const mine = i === q.me, hd = a.ry - num(a._lift, num(A.lift)) - num(a._L, AIR_L) / 2 - 6 / z;
      if (!mine && seat.bot && seat.n) {
        g.font = `700 ${NAME_PX / z}px "CLA Pixel", "Barlow Condensed", sans-serif`;
        g.lineWidth = 3 / z; g.strokeStyle = COL.ink; g.lineJoin = 'round';
        g.strokeText(seat.n, a.rx, hd - 4 / z); g.fillStyle = COL.cream; g.fillText(seat.n, a.rx, hd - 4 / z);
      }
      arrow(g, a.rx, hd - (mine ? 0 : TAG_UP) / z - 5 / z, z / k, colOf(q, i), mine);
    }
    g.restore();
  }
  if (!F.peds || !V.ids.size) return;
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (const p of F.peds) {
    const i = V.ids.get(p.id);
    if (i === undefined || (p.flags & (PF.DEAD | PF.INVEH)) || p.rx === undefined) continue;
    const seat = q.seats[i], mine = i === q.me || p.id === S.myPedId, hd = p.ry - head, named = !!(p.d && p.d.pl && p.d.n) && !mine;
    let y = hd - (named ? TAG_UP : 0) / z - 5 / z;
    if (!named && !mine && seat && seat.n) {   // (a bot: its name, as a player's is written)
      g.font = `700 ${NAME_PX / z}px "CLA Pixel", "Barlow Condensed", sans-serif`;
      g.lineWidth = 3 / z; g.strokeStyle = COL.ink; g.lineJoin = 'round';
      g.strokeText(seat.n, p.rx, hd - 4 / z); g.fillStyle = COL.cream; g.fillText(seat.n, p.rx, hd - 4 / z);
      y = hd - TAG_UP / z - 5 / z;
    }
    arrow(g, p.rx, y, z / k, colOf(q, i), mine);
  }
  g.restore();
}
// DROP ZONE: each thing on the ground its own picture (client/itemart.js - the Inventory's and the quick bar's), two world px to
// one of its own, on a small pale plate with a rim: pale, gold for a good gun, green for a medkit. By your own figure a
// few squares: red toward the middle of the ring while you are outside it (or it is about to pass you), pale toward the
// nearest gun while you have none and none is close by.
let LIE = null;   // (the pictures and the rules, once they are here: { kinds, pic })
function lieLoad() {
  if (LIE) return LIE;
  LIE = { kinds: null, pic: new Map() };
  Promise.all([import('./itemart.js'), import('../shared/rules-quickplay.js')]).then(([A, R]) => { LIE.kinds = R.MATCH.modes.gdz.loot.kinds; LIE.of = (K) => (K.gun ? A.weaponSprite(K.gun) : A.itemSprite(K.pic)); }).catch(() => { LIE = null; });
  return LIE;
}
function liePic(k) {
  const L = LIE, d = DOC(), had = L.pic.get(k);
  if (had !== undefined || !d || typeof d.createElement !== 'function') return had || null;
  const s = L.of(L.kinds[k]), c = s ? d.createElement('canvas') : null, x = c && ((c.width = s.w), (c.height = s.h), c.getContext) ? c.getContext('2d') : null;
  if (x) { const im = x.createImageData(s.w, s.h); new Uint32Array(im.data.buffer).set(s.px); x.putImageData(im, 0, 0); }
  L.pic.set(k, x ? c : null);
  return x ? c : null;
}
// where the squares by your figure point: { x, y (a unit), tone } - or null
export function dropWay(q, ring, me, armed, kinds) {
  if (!me) return null;
  if (ring) { const d = Math.hypot(ring[0] - me.x, ring[1] - me.y); if (d > ring[2] - 70 && d > 60) return { x: (ring[0] - me.x) / d, y: (ring[1] - me.y) / d, tone: 'foe' }; }
  if (armed || !kinds) return null;
  let b = null, bd = 1e9;
  for (const l of q.loot) { const K = kinds[num(l[2])], d = Math.hypot(num(l[0]) - me.x, num(l[1]) - me.y); if (K && K.gun && d < bd) { bd = d; b = l; } }
  return b && bd > 150 ? { x: (num(b[0]) - me.x) / bd, y: (num(b[1]) - me.y) / bd, tone: 'cream' } : null;
}
function lying(g, F, q, ring, S) {
  const L = lieLoad(), W = F.view;
  if (!L || !L.kinds) return;
  const smooth = g.imageSmoothingEnabled;
  g.save(); g.imageSmoothingEnabled = false;
  for (const l of q.loot) {
    const x = Math.round(num(l[0]) / 2) * 2, y = Math.round(num(l[1]) / 2) * 2, K = L.kinds[num(l[2])];
    if (!K || (W && (x < W.x0 - 40 || x > W.x1 + 40 || y < W.y0 - 40 || y > W.y1 + 40))) continue;
    const rim = K.heal ? '#58c46a' : K.tier > 2 ? COL.me : COL.cream, c = liePic(num(l[2]));
    g.fillStyle = COL.ink; g.fillRect(x - 28, y - 24, 56, 48); g.fillRect(x - 24, y - 28, 48, 56);   // (a dark edge, the rim, a pale plate: a gun's picture is dark)
    g.fillStyle = rim; g.fillRect(x - 26, y - 22, 52, 44); g.fillRect(x - 22, y - 26, 44, 52);
    g.fillStyle = K.heal ? '#dfe9da' : '#cfc6ae'; g.fillRect(x - 22, y - 18, 44, 36); g.fillRect(x - 18, y - 22, 36, 44);
    if (c) g.drawImage(c, x - 24, y - 24, 48, 48);
  }
  const p = (F.peds || []).find((e) => e.id === S.myPedId && e.rx !== undefined), armed = !!(S.me && Array.isArray(S.me.weapons) && S.me.weapons.length > 1);
  const w = p && !(p.flags & (PF.DEAD | PF.INVEH)) ? dropWay(q, ring, { x: p.rx, y: p.ry }, armed, L.kinds) : null;
  if (w) for (let n = 0; n < 3; n++) { const at = 54 + n * 16, u = n === 2 ? 10 : 6, px = Math.round((p.rx + w.x * at) / 2) * 2, py = Math.round((p.ry - 16 + w.y * at) / 2) * 2; g.fillStyle = COL.ink; g.fillRect(px - u / 2 - 2, py - u / 2 - 2, u + 4, u + 4); g.fillStyle = COL[w.tone]; g.fillRect(px - u / 2, py - u / 2, u, u); }
  g.restore();
  g.imageSmoothingEnabled = smooth;
}
// GUNNERY's balloons. Where one is follows from the match's clock: the server says it once a second and with every burst, the
// page runs it on - and takes a new word's clock in gently (a word that came a little late would jerk every balloon back).
// Each is painted once, in the art's own pixels (2 world px), and kept; its points are written on it.
function hunted(q, now) {
  const t = num(q.hunt.t), run = V.hunt && V.q && V.q.st === 'play' ? V.hunt.t + (now - V.hunt.at) / 1000 : t, off = t - run;
  V.hunt = { t: Math.abs(off) > 0.4 ? t : run + off * 0.2, at: now };
  for (const p of Array.isArray(q.hunt.pop) ? q.hunt.pop : []) if (Array.isArray(p)) (V.pops || (V.pops = [])).push({ p, at: now });
  if (V.pops && V.pops.length > 12) V.pops.splice(0, V.pops.length - 12);
}
const SKIN = { 1: [COL.foe, '#a82434', '#ff8a80'], 3: [COL.t0, '#2a6cc0', '#a8d8ff'], 8: [COL.me, '#c08a1c', '#fff0a8'] };   // (by its points: the body, its shade, its light)
const KEPT = new Map();
function balloonPic(r, pts) {
  const key = `${r}:${pts}`, had = KEPT.get(key), d = DOC();
  if (had || !d || typeof d.createElement !== 'function') return had || null;
  const R = Math.round(r / 2), w = R * 2 + 4, h = R * 2 + 16, c = d.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext && c.getContext('2d'), [body, dark, light] = SKIN[pts] || SKIN[1];
  if (!x) return null;
  const mid = w / 2, row = (y, half, col) => { x.fillStyle = col; x.fillRect(Math.round(mid - half), y, Math.round(half) * 2, 1); };
  const half = (y, q) => { const v = 1 - ((y - R - 1) / q) ** 2; return v > 0 ? Math.sqrt(v) * q * (y > R ? 1 - ((y - R) / R) ** 2 * 0.18 : 1) : 0; };   // (a circle, drawn in toward the knot)
  for (let y = 0; y < R * 2 + 3; y++) { const a = half(y, R + 1.4); if (a > 0.5) row(y, a, COL.ink); }
  for (let y = 1; y < R * 2 + 2; y++) { const a = half(y, R); if (a > 0.5) { row(y, a, body); x.fillStyle = dark; x.fillRect(Math.round(mid + a * 0.45), y, Math.max(1, Math.round(a) - Math.round(a * 0.45)), 1); if (y > R * 1.55) row(y, a, dark); } }
  x.fillStyle = light; x.fillRect(Math.round(mid - R * 0.55), Math.round(R * 0.45), Math.max(2, Math.round(R * 0.22)), Math.max(2, Math.round(R * 0.4))); x.fillRect(Math.round(mid - R * 0.4), Math.round(R * 0.3), Math.max(2, Math.round(R * 0.25)), 2);
  x.fillStyle = COL.ink; x.fillRect(mid - 4, R * 2 + 1, 8, 5); x.fillStyle = dark; x.fillRect(mid - 3, R * 2 + 2, 6, 3);   // (the knot, and its string)
  x.fillStyle = COL.cream; x.fillRect(mid - 1, R * 2 + 6, 1, 4); x.fillRect(mid, R * 2 + 9, 1, 4); x.fillRect(mid - 1, R * 2 + 12, 1, 3);
  KEPT.set(key, c);
  return c;
}
// from (x, y): the ways to point at - { x, y (a unit), pts } - to the dearest balloon while it is out of the box, and to the nearest of any while none is in it
export function balloonWays(B, t, x, y, box) {
  const L = (B || []).filter(Array.isArray).map((b) => { const [bx, by] = balloonAt(b, t); return { bx, by, pts: num(b[7], 1), d: Math.hypot(bx - x, by - y), on: !box || (bx > box.x0 && bx < box.x1 && by > box.y0 && by < box.y1) }; });
  if (!L.length) return [];
  const top = L.reduce((a, b) => (b.pts > a.pts || (b.pts === a.pts && b.d < a.d) ? b : a)), near = L.some((b) => b.on) ? null : L.reduce((a, b) => (b.d < a.d ? b : a));
  return [top.on ? null : top, near === top ? null : near].filter((b) => b && b.d > 1).map((b) => ({ x: (b.bx - x) / b.d, y: (b.by - y) / b.d, pts: b.pts }));
}
function balloons(g, F, q, z, up, now) {
  const W = F.view, t = V.hunt ? V.hunt.t + (nowMs() - V.hunt.at) / 1000 : num(q.hunt.t), smooth = g.imageSmoothingEnabled;
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.imageSmoothingEnabled = false;
  for (const b of q.hunt.b) {
    if (!Array.isArray(b)) continue;
    const [bx, by] = balloonAt(b, t), r = num(b[6], 40), pts = num(b[7], 1), x = Math.round(bx / 2) * 2, y = Math.round((by - up + Math.sin(now * 1.6 + num(b[0])) * 4) / 2) * 2;
    if (W && (x < W.x0 - r - 20 || x > W.x1 + r + 20 || y < W.y0 - r - 40 || y > W.y1 + r + 20)) continue;
    const c = balloonPic(r, pts);
    if (c) g.drawImage(c, x - c.width, y - r - 2, c.width * 2, c.height * 2);
    g.font = `700 ${Math.round(r * 0.95)}px "CLA Pixel", "Barlow Condensed", sans-serif`;
    g.lineWidth = 6; g.strokeStyle = COL.ink; g.strokeText(String(pts), x, y + 2); g.fillStyle = COL.cream; g.fillText(String(pts), x, y + 2);
  }
  // (the way to one that is off the screen: the gold one's always, and the nearest's while no balloon is on it - squares by your aircraft, in the balloon's colour)
  const mine = (F.air || []).find((a) => a && a.id && a.id === q.air.v[q.me] && a.rx !== undefined), ways = mine ? balloonWays(q.hunt.b, t, mine.rx, mine.ry, W ? { x0: W.x0, x1: W.x1, y0: W.y0 + up, y1: W.y1 + up } : null) : [];
  for (const w of ways) for (let n = 0; n < 3; n++) { const at = 112 + n * 26, u = n === 2 ? 18 : 12, px = Math.round((mine.rx + w.x * at) / 2) * 2, py = Math.round((mine.ry - up + w.y * at) / 2) * 2; g.fillStyle = COL.ink; g.fillRect(px - u / 2 - 2, py - u / 2 - 2, u + 4, u + 4); g.fillStyle = (SKIN[w.pts] || SKIN[1])[0]; g.fillRect(px - u / 2, py - u / 2, u, u); }
  V.pops = (V.pops || []).filter((p) => nowMs() - p.at < 1100);
  for (const { p, at } of V.pops) {
    const k = (nowMs() - at) / 1100, mine = num(p[3], -1) === q.me;
    g.globalAlpha = k > 0.6 ? Math.max(0, (1 - k) / 0.4) : 1;
    g.font = `700 ${(mine ? 22 : 14) / z}px "CLA Pixel", "Barlow Condensed", sans-serif`;
    g.lineWidth = 4 / z; g.strokeStyle = COL.ink; g.strokeText(`+${num(p[2])}`, num(p[0]), num(p[1]) - k * 46); g.fillStyle = mine ? COL.me : COL.cream; g.fillText(`+${num(p[2])}`, num(p[0]), num(p[1]) - k * 46);
  }
  g.restore();
  g.imageSmoothingEnabled = smooth;
}
// THE RACES: each gate two buoys on the water (two flags on a track) with studs between them - the one to go through next gold, the one
// after it pale, the rest their buoys alone; the start and finish's black and white. From your own craft a few squares
// toward the next gate while it is out of reach of the eye. Over each craft a bot's name, as a player's is written, and
// the arrow - yours gold. All of it in the art's own pixels, on its grid.
const BUOY = { w: 18, h: 26 };
function buoy(g, x, y, a, b) {
  const X = Math.round(x / 2) * 2, Y = Math.round(y / 2) * 2, w = BUOY.w, h = BUOY.h;
  g.fillStyle = COL.ink; g.fillRect(X - w / 2 - 2, Y - h + 2, w + 4, h); g.fillRect(X - 4, Y - h - 4, 8, 8);
  g.fillStyle = a; g.fillRect(X - w / 2, Y - h + 4, w, h - 4); g.fillRect(X - 2, Y - h - 2, 4, 6);
  g.fillStyle = b; g.fillRect(X - w / 2, Y - h + 12, w, 6);
}
// on a track: a stake with a flag on it, in the buoy's colours
function flag(g, x, y, a, b) {
  const X = Math.round(x / 2) * 2, Y = Math.round(y / 2) * 2;
  g.fillStyle = COL.ink; g.fillRect(X - 4, Y - 34, 8, 36); g.fillRect(X - 2, Y - 36, 24, 18);
  g.fillStyle = COL.cream; g.fillRect(X - 2, Y - 32, 4, 32);
  g.fillStyle = a; g.fillRect(X + 2, Y - 34, 18, 14); g.fillStyle = b; g.fillRect(X + 2, Y - 34, 6, 7); g.fillRect(X + 14, Y - 34, 6, 7); g.fillRect(X + 8, Y - 27, 6, 7);
}
function raceMarks(g, F, q, z, k, GM, now, cull) {
  const X = q.race, W = F.view, me = q.seats && q.seats[q.me], next = me ? (num(me.k) + 1) % X.g.length : 0, on = q.st === 'play' && !(num(X.home) > 0), land = !!X.land;
  const seen = (x, y, m) => !W || (x > W.x0 - m && x < W.x1 + m && y > W.y0 - m && y < W.y1 + m);
  X.g.forEach((G, i) => {
    const x = num(G[0]), y = num(G[1]), a = num(G[2]), h = num(G[3], 120);
    if (!seen(x, y, h + 40)) return;
    const dx = Math.sin(a) * h, dy = -Math.cos(a) * h, first = i === 0, up = on && i === next, bob = land ? 0 : Math.round(Math.sin(now * 2 + i) * 1.2) * 2;
    if (GM && (up || (on && i === (next + 1) % X.g.length) || first)) GM.studPath(g, [x - dx, y - dy, x + dx, y + dy], 2, up ? COL.me : COL.cream, now, cull);
    for (const s of [-1, 1]) (land ? flag : buoy)(g, x + dx * s, y + dy * s + bob, first ? COL.cream : up ? COL.me : COL.foe, first ? COL.ink : COL.cream);
  });
  if (!F.vehs || !Array.isArray(X.v)) return;
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (const v of F.vehs) {
    const i = v.id ? X.v.indexOf(v.id) : -1, seat = i >= 0 && q.seats ? q.seats[i] : null;
    if (!seat || v.rx === undefined) continue;
    const mine = i === q.me, hd = v.ry - Math.max(num(v._L, 60), num(v._W, 30)) / 2 - 8 / z;
    if (mine && on) {   // (the way to the next gate, while its middle is not close by)
      const G = X.g[next], gx = num(G[0]) - v.rx, gy = num(G[1]) - v.ry, d = Math.hypot(gx, gy);
      if (d > 260) for (let n = 0; n < 4; n++) { const at = 62 + n * 20, u = n === 3 ? 10 : 6, px = Math.round((v.rx + gx / d * at) / 2) * 2, py = Math.round((v.ry + gy / d * at) / 2) * 2; g.fillStyle = COL.ink; g.fillRect(px - u / 2 - 2, py - u / 2 - 2, u + 4, u + 4); g.fillStyle = num(X.miss) ? COL.foe : COL.me; g.fillRect(px - u / 2, py - u / 2, u, u); }
    }
    if (!mine && seat.bot && seat.n) {
      g.font = `700 ${NAME_PX / z}px "CLA Pixel", "Barlow Condensed", sans-serif`;
      g.lineWidth = 3 / z; g.strokeStyle = COL.ink; g.lineJoin = 'round';
      g.strokeText(seat.n, v.rx, hd - 4 / z); g.fillStyle = COL.cream; g.fillText(seat.n, v.rx, hd - 4 / z);
    }
    arrow(g, v.rx, hd - (mine ? 0 : TAG_UP) / z - 5 / z, z / k, colOf(q, i), mine);
  }
  g.restore();
}
// TANK WARS: over each of the match's tanks on the screen, from the hull up - a bot's name where the page writes a
// player's (main.js tagY: a hull's half length above its middle), the armour as a bar of whole screen pixels in a dark
// rim (pale while it is whole or nearly, gold at two thirds and under, red at a third - and its length says it too), and
// the arrow in the seat's colour, yours gold and larger
const BAR = { w: 14, h: 2, mid: 67, low: 34 };   // (units of two screen px; of a hundred: at these and under it is gold, then red - a tank that has taken one shell of its three, and two)
function tankMarks(g, F, q, z, k) {
  const at = new Map();
  q.tw.forEach((t, i) => { if (Array.isArray(t) && num(t[0]) > 0 && q.seats && q.seats[i]) at.set(num(t[0]), i); });
  if (!at.size) return;
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (const v of F.vehs) {
    const i = at.get(v.id);
    if (i === undefined || v.rx === undefined) continue;
    const seat = q.seats[i], mine = i === q.me, arm = armourOf(q, i), u = 2 / z, base = v.ry - Math.max(num(v._L, 150), num(v._W, 80)) / 2 - 10 / z;
    let y = base;
    if (!mine) {   // (a bot's name, as a player's is written - a player's own is the page's, and stands here)
      if (seat.bot && seat.n) {
        g.font = `700 ${NAME_PX / z}px "CLA Pixel", "Barlow Condensed", sans-serif`;
        g.lineWidth = 3 / z; g.strokeStyle = COL.ink; g.lineJoin = 'round';
        g.strokeText(seat.n, v.rx, base); g.fillStyle = COL.cream; g.fillText(seat.n, v.rx, base);
      }
      y = base - TAG_UP / z - u;   // (clear of the name by the bar's own rim)
    }
    if (arm !== null) {
      const x0 = v.rx - (BAR.w / 2) * u, yb = y - BAR.h * u, n = Math.max(1, Math.round(BAR.w * arm / 100));
      g.fillStyle = COL.ink; g.fillRect(x0 - u, yb - u, BAR.w * u + 2 * u, BAR.h * u + 2 * u);
      g.fillStyle = arm > BAR.mid ? COL.cream : arm > BAR.low ? COL.me : COL.foe; g.fillRect(x0, yb, n * u, BAR.h * u);
      y = yb - 2 * u;
    }
    arrow(g, v.rx, y - 3 / z, z / k, colOf(q, i), mine);
  }
  g.restore();
}
// the marks grow with the screens on a big one (style.css --zk, the page's own scale for a keyboard or a pad: 1.6 on a
// TV) - read now and then, not every frame
let mk = { at: -1e9, k: 1 };
function markScale() {
  const now = nowMs();
  if (now - mk.at > 1000) { mk.at = now; mk.k = 1; const d = DOC(); if (d && !isTouch() && typeof getComputedStyle === 'function') { const v = parseFloat(getComputedStyle(d.documentElement).getPropertyValue('--zk')); if (v > 1 && v <= 2) mk.k = v; } }
  return mk.k;
}
// an arrow head pointing down at (x, its tip y): rows of whole screen pixels two high, a dark rim round them; mine larger
function arrow(g, x, y, z, col, big) {
  const u = 2 / z, rows = big ? [9, 7, 5, 3, 1] : [7, 5, 3, 1], top = y - rows.length * u;
  g.fillStyle = COL.ink;
  rows.forEach((n, r) => g.fillRect(x - (n / 2) * u - u, top + r * u - u, n * u + 2 * u, u * 3));
  g.fillStyle = col;
  rows.forEach((n, r) => g.fillRect(x - (n / 2) * u, top + r * u, n * u, u));
}

export const _test = { state: () => V, sync, clear, CSS };
