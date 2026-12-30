// Chat (the owner, 11-03): the channels, the emotes and the limits - read by the server (server/chat.js) and the page
// (client/chat.js). No global or district chat: you talk to people near you, your crew, your faction, and by phone
// to the people you've met.
//   near    - proximity text, about 40 m, as speech bubbles over heads and a line in the log
//   crew    - your crew (free text)
//   faction - police on duty, or the gang you're in (biker groups: FACTIONS.biker, off until they exist)
//   phone   - a message to one contact (someone you've met, traded or crewed with) or a crewmate, anywhere; kept
//             for them while they're offline
export const CHANNELS = ['near', 'crew', 'faction', 'phone'];
export const CHAT = {
  nearM: 40,              // proximity chat reaches this far (1 tile = 1 m = 32 px)
  metM: 15,               // someone this close for metS seconds becomes a contact
  metS: 4,
  maxLen: 200, guestMaxLen: 120,
  // per player: lines a window (all channels together) - guests get less
  rate: { n: 6, s: 10 }, guestRate: { n: 3, s: 10 },
  phoneRate: { n: 20, s: 60 }, guestPhoneRate: { n: 5, s: 60 },
  dupS: 20,               // the same line again this soon is dropped
  emoteGapS: 2,           // one emote this often at most
  emoteS: 2,              // an emote's animation on the body (moving cuts it short; EMOTES' s for the longer ones)
  balloonS: 2,            // an emote's balloon over the head: pops up, holds, blinks out - the bounty skull gives way meanwhile
  zzzS: 5,                // asleep (the Sleep pose): the Zzz balloon again this often
  bubbleMax: 48,          // a line said near you longer than this goes to the chat log only, not a speech bubble (QUICK lines always bubble)
  typingS: 6,             // the typing dots over a head go after this long with no word from the page that it's still typing
  inboxMax: 30, contactsMax: 100, logMax: 60,
  strikesToMute: 3, muteH: 24, filterStrikeGapS: 600,
  reportsToStrike: 3, reportWindowH: 24, reportGapS: 30,
  // friends (the owner, 11-15: crews are only 4 - a way to keep a specific person easy to find): asked from a contact's row
  // or thread, or a tapped name; a star, first in the contacts, never pushed out by contactsMax
  friendsMax: 100,
  friendReqS: 3 * 86400,      // a friend request waits this long for an answer, then lapses
  friendReqMax: 20,           // requests waiting for one player at most
  friendAgainS: 86400,        // the same person asked again (declined or lapsed) only after this long
  friendRate: { n: 6, s: 600 },   // requests a player sends, a window
  // safety (the owner, 11-15 - the beta is 13+): contact details masked in every line; a line fishing for personal info
  // goes to the staff's Review list (server/chatfilter.js fishing), a player's at most once this often
  safetyGapS: 60,
  safetyTipS: 1800,           // the "never share personal info" tip to whoever such a line reached, this often at most
  maskToldS: 600,             // "contact details are hidden in chat" to the sender, this often at most
  undoS: 6,                   // the page's Undo after a block stays this long
};
// Who can text me (the owner, 11-15): everyone you've met (the default), or only friends and crew - kept with the
// account (server/chat.js, the phone channel and the inbox)
export const WHO_TEXT = { met: 'Everyone I\'ve met', friends: 'Friends and crew only' };
// The emotes (the owner, 2026-11-13: apart from chat, a button of their own; round 2, 11-13: "emotes are body animations
// first"). Every one plays on the body (server/systems/emote.js: the descriptor's gt 'emote' and em, its id -
// client/art2/dances.js and poses.js pose it) for s seconds (CHAT.emoteS when not given), or - hold - until you move.
// tab: the picker's tab ('emote' | 'pose'; the Dances tab is DANCES below; none: not in the picker). b: the pixel
// balloon over the head (client/emotes.js BALLOONS) - only where it adds meaning: a laugh, anger, love, ?, !, sorry,
// sleep, an idea; and a gesture a symbol says better at game size (11-14: a waving hand, a thumbs up, over here's down
// arrow, a shrug's ?). log: a line in the log of the people near ("Ann sat down") - dancing and the lasting poses only, no
// log spam for the rest. text / me: that line for the people near and your own. The server decides who's sent what
// (server/chat.js emote: emoteWire).
export const EMOTES = {
  wave: { n: 'Wave', tab: 'emote', b: 'wave', text: 'waves', me: 'wave' },
  cheer: { n: 'Cheer', tab: 'emote', text: 'cheers', me: 'cheer' },
  laugh: { n: 'Laugh', tab: 'emote', b: 'haha', text: 'laughs', me: 'laugh' },
  // (round 3, 12-23 - "LOL/LMAO/ROFL": a chuckle behind the hand; doubled over, the hands on the knees; down on the back,
  // kicking)
  lol: { n: 'LOL', tab: 'emote', b: 'lol', text: 'chuckles', me: 'chuckle' },
  lmao: { n: 'LMAO', tab: 'emote', s: 3, b: 'haha', text: 'is doubled over laughing', me: 'are doubled over laughing' },
  rofl: { n: 'ROFL', tab: 'emote', s: 4, b: 'haha', text: 'is rolling on the floor laughing', me: 'are rolling on the floor laughing' },
  // (round 3's dances, 12-23: the Dances tab, after the dance button's ten - held till you walk off; client/art2/poses.js)
  twist: { n: 'Twist', tab: 'dance', hold: 1, log: 1, text: 'does the twist', me: 'do the twist' },
  runman: { n: 'Running man', tab: 'dance', hold: 1, log: 1, text: 'does the running man', me: 'do the running man' },
  roof: { n: 'Raise the roof', tab: 'dance', hold: 1, log: 1, text: 'raises the roof', me: 'raise the roof' },
  armwave: { n: 'Arm wave', tab: 'dance', hold: 1, log: 1, text: 'does the arm wave', me: 'do the arm wave' },
  thumbs: { n: 'Thumbs up', tab: 'emote', b: 'thumbs', text: 'gives a thumbs up', me: 'give a thumbs up' },
  love: { n: 'Love', tab: 'emote', b: 'heart', text: 'loves it', me: 'love it' },
  huh: { n: 'Huh?', tab: 'emote', b: 'question', text: 'is puzzled', me: 'are puzzled' },
  wow: { n: 'Wow!', tab: 'emote', b: 'exclaim', text: 'is surprised', me: 'are surprised' },
  idea: { n: 'Idea', tab: 'emote', b: 'idea', text: 'has an idea', me: 'have an idea' },
  point: { n: 'Point', tab: 'emote', text: 'points', me: 'point' },
  shrug: { n: 'Shrug', tab: 'emote', b: 'question', text: 'shrugs', me: 'shrug' },
  clap: { n: 'Clap', tab: 'emote', text: 'claps', me: 'clap' },
  facepalm: { n: 'Facepalm', tab: 'emote', text: 'facepalms', me: 'facepalm' },
  whistle: { n: 'Whistle', tab: 'emote', s: 1.6, text: 'whistles', me: 'whistle' },   // (12-29: two fingers and a blast of it - your pet comes back to it: server petlife.js whistle)
  salute: { n: 'Salute', tab: 'emote', text: 'salutes', me: 'salute' },
  sorry: { n: 'Sorry', tab: 'emote', b: 'sweat', text: 'apologizes', me: 'apologize' },
  angry: { n: 'Angry', tab: 'emote', b: 'anger', text: 'is angry', me: 'are angry' },
  // (fo: the founder's own, in his Dead Baron look only - server chat.js; the picker shows them to him alone: client/emotes.js.
  // Peace: the logo's peace sign, held up till he moves - its pose is his model's, client/art2/baron.js bpeace. Wings: no
  // emote on the body - his wings out on the ground, or tucked away: server founder.js wings. Sparkles: nor this - the
  // trail of them behind him as he flies, on or off: founder.js sparkles)
  peace: { n: 'Peace', tab: 'emote', hold: 1, log: 1, fo: 1, text: 'holds up a peace sign', me: 'hold up a peace sign' },
  wings: { n: 'Wings', tab: 'emote', fo: 1, text: 'spreads his wings', me: 'spread your wings' },
  sparkles: { n: 'Sparkles', tab: 'emote', fo: 1, text: 'sparkles', me: 'sparkle' },
  dance: { n: 'Dance', log: 1, text: 'started dancing', me: 'started dancing' },   // (the Dances tab, the dance button)
  sit: { n: 'Sit', tab: 'pose', hold: 1, log: 1, text: 'sat down', me: 'sat down' },
  lie: { n: 'Lie down', tab: 'pose', hold: 1, log: 1, text: 'lay down', me: 'lay down' },
  sleep: { n: 'Sleep', tab: 'pose', hold: 1, log: 1, b: 'zzz', text: 'fell asleep', me: 'fell asleep' },
  phone: { n: 'Scroll phone', tab: 'pose', hold: 1, log: 1, text: 'is on their phone', me: 'are on your phone' },
  lean: { n: 'Lean', tab: 'pose', hold: 1, log: 1, text: 'leans back', me: 'lean back' },
  crouch: { n: 'Crouch', tab: 'pose', hold: 1, log: 1, text: 'crouches down', me: 'crouch down' },
  kneel: { n: 'Kneel', tab: 'pose', hold: 1, log: 1, text: 'kneels', me: 'kneel' },
  faceplant: { n: 'Faceplant', tab: 'pose', hold: 1, log: 1, text: 'faceplants', me: 'faceplant' },   // (stays down till you move - the owner, 11-14)
  pushups: { n: 'Push-ups', tab: 'pose', s: 4, text: 'does push-ups', me: 'do push-ups' },
  flex: { n: 'Flex', tab: 'pose', s: 3, text: 'flexes', me: 'flex' },
  cry: { n: 'Cry', tab: 'pose', s: 3, text: 'cries', me: 'cry' },
  overhere: { n: 'Over here', tab: 'pose', s: 1.6, b: 'here', text: 'points here', me: 'point here' },   // (the owner, 11-14 20:46: replaces Come here - two jabs of a finger at the spot beside you, a down arrow)
  watch: { n: 'Check watch', tab: 'pose', s: 2.5, text: 'checks the time', me: 'check the time' },
  guitar: { n: 'Air guitar', tab: 'pose', s: 3, text: 'plays air guitar', me: 'play air guitar' },
  stretch: { n: 'Stretch', tab: 'pose', s: 3, text: 'stretches', me: 'stretch' },
};
// NPC emotes (round 3, 12-23; server/systems/npcemote.js): the people near answer a player's emote with one of their
// own. replies[e]: { to: 'faced' (the one you are turned to, within facePx and faceRad of the way you face - or anyone
// within closePx) | 'near' (up to `most` of those within nearPx), p: the odds each answers, e: what with (one of them),
// cop: what an officer answers with instead }. An answer comes afterS s later and lasts s; nobody answers twice within
// gapS s.
export const NPC_EMOTES = {
  nearPx: 150, facePx: 230, faceRad: 0.7, closePx: 60, most: 2, gapS: 10, afterS: [0.45, 1.1], s: 2.2,
  replies: {
    wave: { to: 'faced', p: 0.75, e: ['wave'] },
    thumbs: { to: 'faced', p: 0.5, e: ['thumbs'] },
    salute: { to: 'faced', p: 0.2, e: ['salute'], cop: { p: 0.9, e: ['salute'] } },
    point: { to: 'faced', p: 0.35, e: ['huh'] },
    angry: { to: 'faced', p: 0.6, e: ['sorry', 'huh', 'shrug'] },
    sorry: { to: 'faced', p: 0.5, e: ['thumbs', 'wave'] },
    love: { to: 'faced', p: 0.3, e: ['love', 'laugh', 'wave'] },
    huh: { to: 'faced', p: 0.3, e: ['shrug'] },
    shrug: { to: 'faced', p: 0.3, e: ['shrug'] },
    laugh: { to: 'near', p: 0.35, e: ['laugh', 'lol'] },
    lol: { to: 'near', p: 0.3, e: ['lol', 'laugh'] },
    lmao: { to: 'near', p: 0.4, e: ['laugh', 'lol', 'huh'] },
    rofl: { to: 'near', p: 0.45, e: ['laugh', 'huh', 'point'] },
    cheer: { to: 'near', p: 0.35, e: ['cheer', 'clap'] },
    clap: { to: 'near', p: 0.35, e: ['clap'] },
    wow: { to: 'near', p: 0.25, e: ['huh'] },
    faceplant: { to: 'near', p: 0.5, e: ['laugh', 'lol', 'wow', 'point'] },
    flex: { to: 'near', p: 0.3, e: ['clap', 'laugh', 'thumbs'] },
    guitar: { to: 'near', p: 0.3, e: ['clap', 'cheer'] },
    cry: { to: 'faced', p: 0.3, e: ['sorry', 'huh'] },
  },
};
// an emote's old ids, still taken (a page from before, a typed /beckon): the emote it became
export const EMOTE_ALIAS = { beckon: 'overhere' };
export const emoteId = (e) => (Object.hasOwn(EMOTE_ALIAS, e) ? EMOTE_ALIAS[e] : e);
// the picker's Dances tab: the dance button's moves (shared/dance.js DANCE_PLAYER), one each - { t: 'emote', e = 'dance',
// m: its index here } starts that very move (server/systems/dance.js start)
export const DANCES = ['Two-step', 'Bounce', 'Fist pump', 'Disco point', 'Spin', 'Toprock', 'Robot', 'Freeze', 'Sway', 'Jump'];
// what the people near are sent for an emote, beyond who and which (server/chat.js, systems/director.js): its balloon,
// and whether it goes in their log - nothing at all for one with neither (the body says it)
export function emoteWire(e) {
  const E = Object.hasOwn(EMOTES, e) ? EMOTES[e] : null;
  return E ? { ...(E.b ? { b: E.b } : null), ...(E.log ? { lg: 1 } : null) } : null;
}
// the pad's quick radial (hold LB: client/emotes.js): its slots clockwise from the top - type a line (the on-screen
// keyboard), the near quick lines by their index in QUICK.near, emotes, and More (every emote: the phone's Emote screen)
export const RADIAL = ['type', 'q:0', 'q:4', 'q:2', 'q:3', 'q:5', 'e:wave', 'e:laugh', 'e:thumbs', 'e:love', 'e:huh', 'more'];
// the factions that have a chat: biker groups don't exist yet (the owner, 11-04) - their channel waits behind this flag
export const FACTIONS = { police: true, gang: true, biker: false };
export const REPORT_WHY = ['hate', 'sexual', 'harassment', 'spam', 'cheating', 'name', 'other'];
export const REPORT_LABEL = { hate: 'Hate speech', sexual: 'Sexual content', harassment: 'Harassment or bullying', spam: 'Spam', cheating: 'Cheating', name: 'An offensive name', other: 'Something else' };
// The quick lines (the chat's chips and the phone's Messages app - a pad or a thumb picks one, no typing): each goes as an
// ordinary line of its channel, through the same filter and limits as anything typed. The crew's are the Crew app's
// own (shared/rules.js CREW.says reads them from here).
export const QUICK = {
  near: ['Hi!', 'Need a ride?', 'Follow me', 'Wait up!', 'Thanks!', 'Sorry!', 'Nice ride!', 'Race you?', 'Watch out!', 'Bye!'],
  crew: ['On my way!', 'Need backup!', 'Meet me where I am', 'Go go go!', 'Get in!', 'Lie low for a bit', 'Nice one!', 'Thanks!'],
  faction: ['Need backup!', 'On my way!', 'Heads up - trouble here', 'All clear', 'Fall back!', 'Good work'],
  phone: ['Hey!', 'Where are you?', 'On my way', 'Want to team up?', 'Thanks!', 'Later!'],
};
