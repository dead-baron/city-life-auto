// World events shown to players as colour-coded radar blips and a short-lived guide arrow.
// Shared so the HUD, the server and the Guide agree on names and colours.
export const EVENT_KINDS = {
  snatch: { color: '#ff9a1a', label: 'Snatch-and-grab', hint: 'Stop the thief' },
  drop: { color: '#c07aff', label: 'Contraband drop', hint: 'Rare crate landed' },
  ret: { color: '#3ddc84', label: 'Return the purse', hint: 'Take it back to its owner' },
  shootout: { color: '#ff3b3b', label: 'Gang shootout', hint: 'Syndicate vs police' },
  robbery: { color: '#ffd400', label: 'Store robbery', hint: 'Alarm tripped - police responding' },
  heist: { color: '#ff8a1a', label: 'Bank heist', hint: 'A vault being drilled - every unit responding' },   // (heist.js)
  pet: { color: '#7fd8ff', label: 'Lost pet', hint: 'Find it and walk it home', stay: 1 },          // (stay: its arrow doesn't fade -
  petret: { color: '#3ddc84', label: 'Pet\'s owner', hint: 'Walk the pet home', stay: 1 },           //  the owner, 2026-10-11)
  revive: { color: '#ff4d6d', label: 'Player down', hint: 'Revive them' },
  amb: { color: '#ffffff', label: 'Ambulance', hint: 'On its way to you' },
  fight: { color: '#ff7a3d', label: 'Street fight', hint: 'Break it up' },
  faint: { color: '#ff6b8a', label: 'Someone collapsed', hint: 'Help them up' },
  wallet: { color: '#9be15d', label: 'Lost wallet', hint: 'It\'s on the ground behind them' },
  walletret: { color: '#3ddc84', label: 'Wallet\'s owner', hint: 'Give it back' },
  bikethief: { color: '#ff5a2a', label: 'Bike thief', hint: 'A club bike stolen - knock him off it' },   // (bikers.js, task #366)
  streetrace: { color: '#ff2fd0', label: 'Street race', hint: 'Racers flat out - get out of the way' },      // (streetlife.js)
  copchase: { color: '#4d8dff', label: 'Police chase', hint: 'A getaway car with the police behind it' },
  armored: { color: '#e6c34a', label: 'Armored truck', hint: 'Valuables on the move - guarded' },
  petown: { color: '#7fd8ff', label: 'Lost pet\'s owner', hint: 'Waiting at their door for their pet', noArrow: 1, stay: 1 },   // (pets.js targetFor: "Lost my dog!" over them)
  poster: { color: '#f2ead2', label: 'Lost pet poster', hint: 'Read it', noArrow: 1, stay: 1 },
  gold: { color: '#ffcf3a', label: 'Carbon-gold on the move', hint: 'Paid only when it\'s delivered', noArrow: 1, stay: 1 },   // (extract.js: everyone's map)
  cargo: { color: '#c9d2dc', label: 'Valuable cargo', hint: 'Steel or iron crates - paid on delivery', noArrow: 1, stay: 1 },   // (extract.js: the players near)
  dock: { color: '#4fc3d9', label: 'Dock shipment', hint: 'A cargo ship unloading crates - first come, first served' },   // (calendar.js)
  gangwar: { color: '#d23b5a', label: 'Gang war', hint: 'Two gangs fighting over a block - join a side or police it' },   // (calevents.js)
  crackdown: { color: '#3a6dff', label: 'Police crackdown', hint: 'Twice the police in this district for the hour' },
  racenight: { color: '#ff2fd0', label: 'Street race night', hint: 'Drive onto the line to race' },
  soccercup: { color: '#ff9a1a', label: 'Car soccer cup', hint: 'Join at the arena\'s gate' },
  newyear: { color: '#ffd84a', label: 'New Year\'s', hint: 'The countdown', stay: 1 },   // (newyear.js)
  petarea: { color: '#7fd8ff', label: 'Lost pet last seen', hint: 'Search around here', stay: 1 },
};
export const EVENT_RANGE = 1300;    // events further away than this aren't popped up on screen (the phone's city feed has them all)
export const FEED_MAX = 40;         // the city feed keeps this many recent items
export const FEED_KEEP_S = 900;     // ...for at most this long
export const ARROW_SHOW_S = 10;     // the guide arrow fades out after this long
export const ARROW_FADE_S = 2;
