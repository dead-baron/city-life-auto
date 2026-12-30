// A pet of your own (12-23; DECISIONS 11-14: "pets (phase 1 ambient, phase 2 adoption)" - the dog walkers, the dog runs
// and the lost pets were phase 1; a lost pet you brought back could already be yours, and then never left the house).
// The numbers and the words; the running of it: server/systems/petlife.js. (Not in shared/rules.js: that is the page's
// start code - the Guide and the server read this.)

export const PET = Object.freeze({
  // ---- the rescue stands (by the dog runs: Second Chance Animal Rescue)
  fee: 150,                   // $: the adoption fee (a lost pet its owner gives you costs nothing)
  slots: 4,                   // animals at a stand
  refillS: 150,               // one adopted: the next is brought out after so long
  standNear: 1500, standGone: 2300, standSee: 950,   // px: the stand's people and animals are there this near; its banner drawn this near
  talkReach: 60, helloReach: 36,
  // ---- at your heel
  heelPx: 34,                 // it keeps this far behind you
  farPx: 120,                 // further than this it runs
  lostPx: 460,                // further than this (a car, a fall, a teleport) it is beside you again
  stuckS: 2.5,                // held up by a corner this long: beside you again
  waitPx: 300,                // out of a door this far from where it waits: it finds you
  stayPx: 650,                // told to stay, it comes after you once you are this far
  roamPx: 260, roamS: [3, 9], roamGone: 1500,   // let off: about so far round where it was, off somewhere else so often; gone from the street once you are this far and nobody sees it
  callPx: [330, 430],         // whistled for and nowhere near: it comes running from about here
  faceReach: 48,              // turn to it this near: its menu
  speed: { dog: 122, puppy: 108, cat: 104 },   // (as pets.js PET_SPEED: 100 is a person's walk)
  sniffS: [9, 20],            // you stand about: it noses round you about this often
  // ---- the bond: points, and what a level is called
  levels: [[0, 'your new friend'], [20, 'your buddy'], [60, 'your companion'], [150, 'your best friend']],
  bond: { pet: 1, pets: 3, treat: 2, treats: 2, walkPx: 2500, walks: 6, run: 2, runS: 30 },   // points, and how many times a day they count
  // ---- what it sniffs out, walking with you: by the bond's level
  findS: [360, 300, 240, 200],   // s of walking together between finds
  findsADay: [3, 4, 5, 6],
  findCash: [5, 40],
  finds: [['$', 50], ['wallet', 5], ['quartz', 6], ['doubloon', 2], ['jewelry', 0.5]],
});

// art: the archetype's animal (client/art2/animals.js: the dogs and cats drawn already); k: how it moves and sounds
export const BREEDS = Object.freeze([
  { art: 'dog_golden', k: 'dog', breed: 'golden retriever', look: 'Convinced everyone is his best friend. He is usually right.', names: ['Biscuit', 'Sunny', 'Murphy', 'Honey'] },
  { art: 'dog_black', k: 'dog', breed: 'black Labrador', look: 'Will carry your shoe to the door. Just the one.', names: ['Shadow', 'Bear', 'Pepper', 'Duke'] },
  { art: 'dog_spaniel', k: 'dog', breed: 'spaniel', look: 'Ears first into every puddle in town.', names: ['Bella', 'Patches', 'Cooper', 'Fern'] },
  { art: 'dog_pup', k: 'puppy', breed: 'puppy', look: 'Eleven weeks old. Has met a pigeon and is not over it.', names: ['Peanut', 'Pip', 'Waffles', 'Noodle'] },
  { art: 'dog_shepherd', k: 'dog', breed: 'German shepherd', look: 'Retired from the K9 unit. Still checks the perimeter.', names: ['Sarge', 'Rex', 'Major', 'Echo'] },
  { art: 'husky', k: 'dog', breed: 'husky', look: 'Sings along to sirens. Every siren.', names: ['Blue', 'Koda', 'Juno', 'Storm'] },
  { art: 'bulldog', k: 'dog', breed: 'bulldog', look: 'Snores. Awake, too.', names: ['Tank', 'Winston', 'Olive', 'Meatball'] },
  { art: 'terrier', k: 'dog', breed: 'terrier', look: 'Small dog. Enormous opinions.', names: ['Scout', 'Ziggy', 'Pixie', 'Rocket'] },
  { art: 'dalmatian', k: 'dog', breed: 'dalmatian', look: 'Grew up at the fire station. Loves a ladder.', names: ['Domino', 'Dot', 'Smokey', 'Ember'] },
  { art: 'cat_black', k: 'cat', breed: 'black cat', look: 'Green eyes. Appears in rooms she was not let into.', names: ['Salem', 'Inky', 'Luna', 'Onyx'] },
  { art: 'cat_grey', k: 'cat', breed: 'gray tabby', look: 'Shy for a day. Then the couch is his.', names: ['Misty', 'Earl Grey', 'Ash', 'Pebble'] },
  { art: 'cat_ginger', k: 'cat', breed: 'ginger cat', look: 'Will follow food anywhere. Has.', names: ['Marmalade', 'Tiger', 'Cheddar', 'Rusty'] },
  { art: 'catCalico', k: 'cat', breed: 'calico cat', look: 'Three colors and a favorite windowsill.', names: ['Patch', 'Clementine', 'Mosaic', 'Poppy'] },
  { art: 'catWhite', k: 'cat', breed: 'white cat', look: 'Fluffy. Knows it.', names: ['Snowball', 'Pearl', 'Cloud', 'Duchess'] },
]);
export const breedOf = (art) => BREEDS.find((b) => b.art === art) || null;

// what the volunteer calls out, and says
export const RESCUE = Object.freeze({
  name: 'Second Chance Animal Rescue',
  app: { s: 2, h: 3, hc: '#5a3a22', t: 3, tc: '#2fa39a', tc2: '#f2f2ea', l: '#3a4a6a', sh: '#e8e8e8', ht: 0, htc: '#2fa39a', b: 0, bd: 1 },
  call: ['They\'re all looking for a home!', 'Come and say hello - no pressure.', 'Adoption day, every day!'],
  seen: ['Oh, who\'s this? Hello, gorgeous!', 'Somebody\'s well looked after.'],
  adopted: ['Look after each other, you two.', 'Best day of the week, this.'],
});
