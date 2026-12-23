// The sewers' second part (the owner, 12-14: "maybe some quests or specific NPCs we come up with later"; 12-19: "there can
// be interesting things to find down there"; 12-22 17:16: "start the next tasks"): what there is to pick up down there,
// who is down there and what they ask. The numbers and the words; the running of it: server/systems/sewerlife.js; the
// drawing: client/underground/sewerlife.js. (Not in shared/rules.js: that is the page's start code.)

export const SEWER = Object.freeze({
  // ---- things to pick up
  drops: [1500, 26],          // something lying on a walkway: one to so many px of tunnel, at most so many in all
  dropBackS: 900,             // taken: another turns up somewhere else after so long
  full: 0.3,                  // of the crates, bags, carts ... down there: the share with something in them at a time
  fullBackS: 1200,            // searched: another of them has something in it after so long
  awayPx: 700,                // nothing turns up nearer than this to anyone down there
  dropReach: 34, searchReach: 42,
  cash: [6, 34],              // $: loose change and folded notes
  // what a search turns up: [what, weight] - '' nothing, '$' cash, else an item (one of it)
  loot: [['', 14], ['$', 40], ['batteries', 12], ['scrap', 10], ['glowstick', 7], ['flare', 5], ['bandage', 5], ['wallet', 4], ['quartz', 2], ['doubloon', 0.7], ['mapScrap', 0.3]],
  // what lies about: [item, weight, how it is drawn]
  lying: [['wallet', 5, 'wallet'], ['$', 6, 'notes'], ['doubloon', 2, 'coin'], ['batteries', 4, 'cell'], ['quartz', 3, 'stone'], ['purse', 0.8, 'purse'], ['jewelry', 0.5, 'ring']],
  // ---- the three of them
  lineMax: 42, lineS: 2.4,    // what they say: letters to a bubble, and s between one and the next (it stays up 2.6)
  talkReach: 54, greetPx: 170, nearPx: 1500, gonePx: 2100,
  areaR: 330,                 // px: how near the HUD's circle says a lost thing is
  lostPay: 90, lostDone: 260, lostDaily: 120,
  valves: 3, valvePay: 280, roundPay: 140, roundsADay: 3, valveReach: 40,
  valveSpare: 16, valveSpeed: 145,   // the round's clock: so many s to spare, and the way at this pace (a walk is 115 px/s, a run 195)
  valveNear: 500, valveFar: 4600,    // px from her: which valves a round picks from
  crownCoins: 4, letterPay: 200,
  giftPay: [40, 110],         // $: what the rats bring, once a day
  cardPx: 6000,               // What's next: offered this near a way down
});

// what can be searched, of the things the kit puts down there (shared/sewerkit.js): its kind -> the action's words
export const SEARCH = Object.freeze({
  crates: 'Search the crates', barrel: 'Look in the barrel', bags: 'Search the bags', cart: 'Search the shopping cart',
  toolbox: 'Search the toolbox', boots: 'Look in the old boots', papers: 'Search the papers', bones: 'Search by the bones',
});

// Mags' lost things: hers to give back to the street. id; what it is; its drawing; what she says of it
export const LOST = Object.freeze([
  { id: 'ring', name: 'a wedding ring', art: 'ring', back: 'Forty years married, and it went down a grate on a Tuesday. He\'ll cry. They always cry.' },
  { id: 'harmonica', name: 'a harmonica', art: 'harmonica', back: 'The busker\'s! He\'s been whistling the songs since spring.' },
  { id: 'locket', name: 'a silver locket', art: 'locket', back: 'There\'s a picture in it still. Dry, too. Would you look at that.' },
]);
export const LOST_DAILY = Object.freeze([
  { name: 'a set of house keys', art: 'keys' }, { name: 'a pocket watch', art: 'watch' }, { name: 'a pair of spectacles', art: 'glasses' },
  { name: 'a trumpet mouthpiece', art: 'harmonica' }, { name: 'a charm bracelet', art: 'locket' }, { name: 'a signet ring', art: 'ring' },
]);

export const FOLK = Object.freeze({
  mags: {
    name: 'Mags', full: 'Mags, Keeper of Lost Things', arche: 'nomad', col: '#ffb45a',
    app: { s: 1, h: 2, hc: '#b9b4ab', t: 4, tc: '#7a4a6a', tc2: '#d8c08a', l: '#3a3f52', sh: '#6b4a2a', ht: 4, htc: '#b8722e', b: 0, bd: 1 },
    greet: ['Mind the kerb, love. It\'s slick.', 'Company! Come by the fire.'],
    ask: 'What the city drops comes down to me. Three things I can\'t find. Would you look?',
    wait: 'Look where the lamps are out. That\'s where things hide.',
    some: 'Oh, you found one! Keep on, love - there\'s more.',
    done: 'All three! You\'ve a good heart, love. Take this lamp. Nobody claimed it.',
    daily: 'Something new came down last night. Fancy a look for it?',
    rest: 'Nothing missing today. Come by tomorrow.',
    letter: 'From HIM? ...He says he\'s sorry about the soup. Twelve years I\'ve waited for that.',
  },
  voss: {
    name: 'Inspector Voss', full: 'Inspector Voss, Water Department', arche: 'construction', col: '#7ad0ff',
    app: { s: 3, h: 5, hc: '#2a1c14', t: 3, tc: '#e8a020', tc2: '#2a4a8a', l: '#2a3a5a', sh: '#6b4a2a', ht: 2, htc: '#f0f0e8', b: 3, bd: 1 },
    greet: ['Hard hats past this point. Fine - heads, at least.', 'You\'re not on my crew. Shame.'],
    ask: 'Pressure\'s climbing, and I\'m one woman. Three valves, quick as you can. Go!',
    wait: 'Red wheels, on the wall. Don\'t stop to read the graffiti!',
    fail: 'Relief line caught it. Breathe - then we go again.',
    again: 'The gauges are at it again. One more round?',
    rest: 'Gauges are flat. That\'s your lot for today. Go and get some air.',
  },
  king: {
    name: 'the Rat King', full: 'the Rat King', arche: 'drunk', col: '#c8ff7a',
    app: { s: 0, h: 0, hc: '#8a8478', t: 7, tc: '#6a2a4a', tc2: '#c8a040', l: '#3a322c', sh: '#6b4a2a', ht: 0, htc: '#5a2a3a', b: 0, bd: 2 },
    greet: ['Who walks in my halls?', 'Wipe your feet. This is a palace.'],
    ask: 'A king does not talk business hungry. Bring me food from the world above.',
    wait: 'Food, I said. Bread. An apple. I am not proud.',
    ate: 'Mm. Now. My crown is gone, off toward the water. Bring it home, and I will know you.',
    crown: 'Toward the water, I said. It shines. You cannot miss it.',
    crowned: 'AH. Look at them, they\'re bowing! Four coins of the realm. And a letter, for Mags. By hand.',
    letter: 'The letter. For Mags, by the station. Do not read it.',
    done: 'She answered? ...Then you are of my court. My rats will find you something, each day you visit.',
    gift: 'My court has been busy. This is yours.',
    rest: 'The court is resting. Come tomorrow.',
  },
});
