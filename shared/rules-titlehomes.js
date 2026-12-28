// The title homes' words and numbers (the owner, 12-27 12:14: "hunters can eventually get a hunting cabin ... a series of
// different hunting cabins that get nicer and nicer ... ones that you might not necessarily get to purchase ... You'd
// have to earn it through the progression system ... they just get to choose to spawn there and make that their default
// home"; 13:20: "put them in logical areas that support the play style of the different titles"). A title's tier gives
// a home (server/systems/titlehomes.js; the places are World v3's - shared/world3-titlehomes.js): by the step reached,
// 1 Skilled, 2 Expert, 3 Master. Earned, never bought or sold, no upkeep; a home like any other otherwise - a place to
// wake up, a stash, a bed, a garage.
// name: the home's (the map's own home carries the same - test/titlehomes.test.js); line: what it is and where, in a
// line. Thief, Bounty Hunter and Medic have none (the owner: "some titles dont need to force the home rewards").
export const TITLE_HOME = {
  hunter: {
    1: { name: "Hunter's Lean-to", line: 'A camp in the Highland Woods, by the elk meadows: a fire to cook over, racks for the hides.' },
    2: { name: "Hunter's Cabin", line: 'A log cabin in the high woods under Granite Peaks, near the granite quarry.' },
    3: { name: "Hunter's Lodge", line: 'The big lodge in the deep woods east of Silver Thread Lake.' },
  },
  angler: {
    1: { name: "Angler's Beach Hut", line: 'A hut on the Egret Coast with its own pier: fish the pilings, keep a boat at the berth.' },
    2: { name: 'Lake Cabin', line: 'A cabin on Silver Thread Lake, with a boat shed: the lake\'s fish at your door.' },
    3: { name: 'Island Shack', line: 'A shack on an islet off Sunset Beach, with a boat garage: open water all round.' },
  },
  farmer: {
    1: { name: 'Smallholding', line: 'A small farm by the Dry Creek co-op, with its own field and a kitchen garden.' },
    2: { name: 'Valley Farm', line: 'A farm by the Willow Valley co-op: a bigger field, beehives, a hay wagon.' },
    3: { name: 'Big Acre Farm', line: 'The big farm in the east of Willow Valley, by Duck Pond: the widest field, a silo, a greenhouse.' },
  },
  pilot: {
    1: { name: 'Hangar Bunk', line: 'A bunk at Brightwater Airstrip, beside the stand your aircraft come out at.' },
    2: { name: "Pilot's House", line: 'A house at Willow Valley Airstrip with a helipad of its own.' },
    3: { name: 'Airfield House', line: 'A home at Lucky Mesa Airstrip with its own pad and a stand for a plane.' },
  },
  driver: {
    1: { name: "Driver's Garage Flat", line: 'A flat with a garage by the Highland stop, on the road into town.' },
    2: { name: "Driver's House", line: 'A house with a big garage by the Rusty Spur roadhouse, on the highway east.' },
    3: { name: 'Roadside Villa', line: 'A home with a showroom garage on the Valley Parkway.' },
  },
  racer: {
    1: { name: "Racer's Garage Flat", line: 'A flat with a garage beside Westport Raceway.' },
    2: { name: "Racer's House", line: 'A house with a big garage by the Red Rock MX Park.' },
    3: { name: 'Hillside Showroom', line: 'A home in West Hills with a showroom garage, above Westport.' },
  },
  treasure: {
    1: { name: "Prospector's Tent", line: "A prospector's camp by the Granite Quarry's assay office, which buys what you dig up." },
    2: { name: 'Dig-site Shack', line: 'A shack at the Old Mission Ruins dig, out in the desert.' },
    3: { name: 'Old Mine Office', line: "Copper Gulch Mine's old office, a short drive from the assay office." },
  },
};
// On your own farm (a farmer's title home with its field): `rows` rows of work at a time, as the co-op's contract, on
// the tractor kept in your yard; a row there pays the co-op's rate and `bonus` of it on top (0.5: half as much again),
// and the last row the co-op's own bonus.
export const TITLE_FARM = { bonus: 0.5 };
// A title home is one address many players hold and wake at (the owner, 12-27 21:41: "a lot of players will own the same
// properties and have them as their spawn points ... if a lot of people are spawning there if there will be a ton of
// fighting and respawning in the same place"). Three rules (server/systems/titlehomes.js; the lead's answer to his
// question, approved by him for the title homes 12-27 22:52 - every number here his to change):
//   - you wake INSIDE your own copy of the home, never at the shared door;
//   - stepping out of its door, other players cannot hurt you for `shieldS` seconds - over at once if you attack, aim a
//     gun or get into a vehicle, and not given if you went in wanted or within `calmS` seconds of a fight;
//   - killed by another player within `nearTiles` tiles of a title home of yours, you cannot wake at that home for
//     `lockS` seconds.
// The owner, 12-27 22:52: "I think that sounds good for the title homes, let's go with that. It might be a good rule for
// all home potentially, let me know." - `allHomes`: the one switch that gives the three rules to EVERY home you own, a
// bought one too. Off: his to turn on (what it would change for an ordinary home: the DEVLOG, 12-27 night).
export const TITLE_PEACE = { shieldS: 10, calmS: 60, lockS: 300, nearTiles: 40, allHomes: false };
export const titleHomeOf = (k, st) => (TITLE_HOME[k] && TITLE_HOME[k][st]) || null;
