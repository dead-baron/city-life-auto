// What's on (12-15): the Grand Theatre's films, in a file of their own. They were shared/cinema.js's - but that file
// builds the theatre into the map (buildCinema, read by shared/map.js), so it is part of the world's hash
// (tools/stamp-version.mjs world3Hash): a film added there re-keys World v3 and every chunk of its art, a world update
// and hours of redrawing for a world that has not changed. So the list lives here, where the world's build never
// reads it; shared/cinema.js keeps its own four untouched and nothing reads those any more (test/hometv.test.js checks).
// The owner, 12-14: "you should expand the amount of movies there are" - the four the Grand opened with, and eight
// more: a heist, a rooftop fight, the deep sea, race day, a haunted house, a detective in the rain, a pirate, a valley
// of dinosaurs. The Grand's screen shows them in turn (server/systems/cinema.js), the drive-in's bill has them after
// its own (shared/drivein.js FEATURES), and the TV at home any of them (shared/hometv.js).
// Invented films, drawn as plain shapes of coloured light (client/cinema.js film: each kind its scene). id: a film's
// name in a collection (a DVD of it, the TV's listing); pal: the sky, the light, the figure, the accent.
export const FILMS = [
  { id: 'neonharbor', title: 'Neon Harbor', tag: 'a night chase by the water', kind: 'chase', pal: ['#0e1430', '#ff4ab0', '#5ad8ff', '#ffe08a'] },
  { id: 'lighthouse', title: 'The Last Lighthouse', tag: 'a keeper and a storm', kind: 'sea', pal: ['#14243a', '#ffd27a', '#e8f0ff', '#3a7ab0'] },
  { id: 'gravityrodeo', title: 'Gravity Rodeo', tag: 'cowboys in orbit', kind: 'space', pal: ['#08060f', '#ff8a3a', '#a0ffd0', '#c070ff'] },
  { id: 'moonlight', title: 'Moonlight Diner', tag: 'two strangers, one booth', kind: 'romance', pal: ['#2a1420', '#ff7a8a', '#ffe4c0', '#7ac0ff'] },
  { id: 'longcount', title: 'The Long Count', tag: 'sixty seconds, one vault', kind: 'heist', pal: ['#0c1018', '#ff3a3a', '#d8dde8', '#ffd23a'] },
  { id: 'ninelantern', title: 'Nine Lantern Fist', tag: 'the rooftop remembers', kind: 'kungfu', pal: ['#3a1420', '#ffb04a', '#140a10', '#ff4a3a'] },
  { id: 'quietbelow', title: 'The Quiet Below', tag: 'an hour under the sea', kind: 'deep', pal: ['#04202e', '#7ae0ff', '#0a3a52', '#ffe08a'] },
  { id: 'redline', title: 'Redline Summer', tag: 'last lap, no brakes', kind: 'race', pal: ['#6ac0ff', '#ffffff', '#e8262b', '#ffd23a'] },
  { id: 'marrowhill', title: 'The House on Marrow Hill', tag: 'it has been waiting', kind: 'haunt', pal: ['#17143c', '#c8d0ff', '#06040c', '#8aff9a'] },
  { id: 'rainninth', title: 'Rain on Ninth', tag: 'everybody lies, some pay', kind: 'noir', pal: ['#101014', '#e8e2d0', '#050506', '#ffd27a'] },
  { id: 'blackwater', title: 'Blackwater Jack', tag: 'gold has a long memory', kind: 'pirate', pal: ['#1a2a4a', '#ffd27a', '#120a06', '#ff5a3a'] },
  { id: 'thunder', title: 'Thunder Valley', tag: 'they were here first', kind: 'dino', pal: ['#f0a04a', '#ffe8a0', '#1e2a14', '#3f9a3a'] },
];
// (one screen: the films in turn)
export const filmFor = (room, k) => (room + k) % FILMS.length;
