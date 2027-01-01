// Logical actions and how each device triggers them. The HUD prompts, the first goal's lines and the Guide all read
// these tables, so a rebind here updates every hint in the game.
export const KEY_ACTION = { E: 'action', F: 'vehicle', Q: 'throw', R: 'reload', X: 'use', H: 'horn', SPACE: 'dive', TAB: 'nextw', M: 'map', CLICK: 'fire', SHIFT: 'sprint', V: 'cruiser', P: 'phone', I: 'bag', L: 'light', G: 'dance', T: 'chat', B: 'emote', Z: 'choose' };
// (on a skateboard the fire button is the trick button: shared/skate.js)
// (light shares D-pad up with the horn: the horn is only in a vehicle, the flashlight only on foot)
// On a pad (tasks #301, #411): RT fires and the right stick only aims (Settings: "right stick full push fires" puts the
// stick-ring fire back); at the wheel RT is the gas, so a drive-by is R3 - click the stick you aim with. A tap of RB / LB
// takes out the next / previous weapon (LB from your fists: the plasma blade, if you have it); holding RB opens the
// weapon wheel - point a stick at one and let go (shared/input.js createTapHold, wheelPicker). Holding LB opens the quick
// radial (chat round 2, 11-13: client/emotes.js) - quick lines, emotes, Type (an on-screen keyboard), More - the same way.
export const PAD = {
  action: ['B', 'b'], vehicle: ['X', 'x'], throw: ['Y', 'y'], dive: ['A', 'a'], reload: ['R3', 'stick'], use: ['VIEW', 'sys'],
  horn: ['D↑', 'sys'], nextw: ['RB', 'bumper'], prevw: ['LB', 'bumper'], wpnwheel: ['HOLD RB', 'bumper'], map: ['MENU', 'sys'], fire: ['RT', 'bumper'], drivefire: ['R3', 'stick'],
  sprint: ['FULL STICK', 'stick'], boost: ['B', 'b'], cruiser: ['D↓', 'sys'], phone: ['D←', 'sys'], bag: ['D→', 'sys'], light: ['D↑', 'sys'],
  move: ['L-STICK', 'stick'], aim: ['R-STICK', 'stick'], gas: ['RT', 'bumper'], brake: ['LT', 'bumper'], pause: ['MENU', 'sys'], back: ['B', 'b'],
  steer: ['L-STICK', 'stick'], block: ['LT', 'bumper'],
  dance: ['L3', 'stick'],
  choose: ['D↓', 'sys'],   // (more than one thing to do here: on to the next - players.js choose; before the police car, which shares it)
  chat: ['HOLD LB', 'bumper'],   // (chat on a pad: the quick radial's lines, or its Type - an on-screen keyboard; the phone's Messages app for texts)
  emote: ['HOLD LB', 'bumper'],   // (the emotes on a pad: the quick radial; its More, the phone's Emote screen - every emote, dance and pose)
  trick: ['RT', 'bumper'],   // (on a skateboard: shared/skate.js)
  radio: ['📱 RADIO', 'sys'], lanes: ['D-PAD / X A Y RB', 'sys'], pads: ['D-PAD + X A Y RB', 'sys'], chord: ['LT', 'bumper'],
  climb: ['RT', 'bumper'], descend: ['LT', 'bumper'],   // (flying: shared/flight.js)
  hub: ['MENU', 'sys'], hubtab: ['LB / RB', 'bumper'], invtab: ['LT / RT', 'bumper'], quick: ['HOLD RB', 'bumper'],   // (the hub - map, phone, bag, people, settings: Menu opens it on the last tab, the bumpers change tab)
};
// (back: the death screen's choices folded away to watch the scene, and opened again - task #403)
export const TOUCH = {
  action: 'ACT', vehicle: 'CAR', throw: 'THROW', dive: 'ROLL', reload: 'RELOAD', use: 'ITEMS', bag: '🎒', horn: 'HORN', nextw: 'TAP WEAPON', prevw: 'TAP WEAPON', wpnwheel: 'HOLD WEAPON', map: 'MAP', fire: 'FIRE', drivefire: 'FIRE', sprint: 'FULL THUMB', boost: 'BOOST', cruiser: 'COP CAR', phone: '📱', light: 'LIGHT',
  move: 'LEFT THUMB', aim: 'DRAG FIRE', gas: 'LEFT THUMB', brake: 'BRAKE', pause: '⚙', back: '▾ HIDE',
  steer: 'LEFT THUMB', block: 'HOLD BLOCK',
  dance: '📱 DANCE',
  choose: 'TAP IT',
  chat: 'CHAT',   // (the chat button by the left thumb: client/chat.js, client/main.js)
  emote: 'EMOTE',   // (the emote button beside it: client/emotes.js)
  trick: 'TRICK',
  radio: '📱 RADIO', lanes: 'TAP THE LANES', pads: 'TAP THE PADS', chord: 'CHORD',
  climb: 'CLIMB', descend: 'DOWN',
  hub: 'MENU', hubtab: 'TAP A TAB', invtab: 'TAP A TAB', quick: 'HOLD WEAPON',
};
// (UI-3, the hub: the HUD's row is MENU · PHONE · MAP and a tap of ITEMS opens the Inventory, held the quick wheel - set here
// rather than in the lines above, which the touch controls' own work keeps)
Object.assign(TOUCH, { use: 'HOLD BAG', bag: 'BAG', phone: 'PHONE', pause: 'MENU', dance: 'PHONE · DANCE', aim: 'AIM STICK' });   // (the aim stick: back, by the owner's call)
// (Direction A, 11-12: the vehicle button is a symbol - an arrow into a door, out of it aboard - named by how you mount
// what's there: GET IN a car, GET ON a bike or a horse; EXIT / OFF aboard - shared/touchcontrols.js mountOf)
TOUCH.vehicle = 'GET IN / ON';
export const KB = {
  action: 'E', vehicle: 'F', throw: 'Q', dive: 'SPACE', reload: 'R', use: 'X', horn: 'H', nextw: 'TAB', prevw: 'WHEEL', wpnwheel: 'HOLD TAB', map: 'M', fire: 'CLICK', drivefire: 'CLICK', sprint: 'SHIFT', boost: 'SHIFT', cruiser: 'V', phone: 'P', bag: 'I', light: 'L',
  move: 'WASD', aim: 'RMB', gas: 'W', brake: 'S', pause: 'ESC', back: 'ESC',
  steer: 'A/D', block: 'RMB',
  dance: 'G',
  choose: 'Z',
  chat: 'T',
  emote: 'B',
  trick: 'CLICK',
  radio: 'G', lanes: '← ↓ ↑ → / DFJK', pads: 'A-K', chord: 'SHIFT',
  climb: 'SPACE', descend: 'SHIFT',
  hub: 'ESC', hubtab: 'TAB',
  quick: '1-8',   // (the Inventory's quick bar: 1-4 your weapon slots, 5-8 the four things to use - client/main.js quickKey)
  invtab: 'CLICK',
};
// the music games' keys (client/music/play.js): the lanes, the pads by key code and pad button, the chord (radio: G in a car)
export const MUSIC_KEYS = { lanes: [['ArrowLeft', 'KeyD'], ['ArrowDown', 'KeyF'], ['ArrowUp', 'KeyJ'], ['ArrowRight', 'KeyK']], pads: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK'], padLanes: [[14, 2], [13, 0], [12, 3], [15, 5]], padPads: [14, 13, 12, 15, 2, 0, 3, 5], padChord: 6 };
// the chess board's keys (client/leisure/chess.js): the cursor, pick a square, resign / draw / the regular or a rematch
// by key; on the pad the d-pad, A, X draw, Y resign, RB the regular or a rematch (Esc / B gets up: main.js)
export const CHESS_KEYS = { up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], pick: ['Enter', 'Space'], resign: 'KeyR', draw: 'KeyQ', next: 'KeyN', pad: { up: 12, down: 13, left: 14, right: 15, pick: 0, draw: 2, resign: 3, next: 5 } };
export const ACTIONS = Object.keys(KB);

// The touch controls by slots (UI-2): which button each slot holds in each state - TOUCH_STATES, touchSlots - and how
// FIRE aims when dragged, are this table's other half, shared/touchcontrols.js (loaded with the touch controls, out of
// the page's first load); client/touchslots.js places them.
