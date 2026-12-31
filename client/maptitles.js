// The map's way into the titles (12-29; the owner, 12-27 11:43: "lets make sure the UI/UX for progression and titles are really simple to
// find and easy to understand and know what you're working towards"): pick a title in the map's list, and the map shows the places its work
// starts at, nearest first. Loaded when it is asked for (mapwaypoints.js).
//   PLACES   a title -> the kinds of place it is climbed at (each one of mapwaypoints.js MAP_CATS'), and a few words on what is there.
//            The Gladiator has none: Quick Play is on the phone.
import { TITLES } from '../shared/rules-titles.js';

export const PLACES = {
  angler: { kinds: ['tackle', 'fishmarket', 'marina', 'charter'], say: 'Rods and bait, a boat, and who buys the catch' },
  hunter: { kinds: ['huntcamp', 'lodge', 'trapper', 'butcher'], say: 'Licenses and rifles, and who buys meat and hides' },
  driver: { kinds: ['jobcenter', 'warehouse', 'station'], say: 'Loads to haul, and taxis at the stations' },
  pilot: { kinds: ['airport', 'charter'], say: 'Lessons, charters and hangars' },
  medic: { kinds: ['hospital', 'sar'], say: 'Ambulance shifts, and search and rescue' },
  farmer: { kinds: ['farm', 'farmstand', 'fruitstand', 'market'], say: 'Fields to work, and stands that buy' },
  treasure: { kinds: ['pawn', 'sewerdoor', 'outfall'], say: 'Who buys what you dig up, and the ways underground' },
  racer: { kinds: ['race', 'arena'], say: 'Start lines, and car soccer' },
  thief: { kinds: ['fence', 'smuggler', 'pawn'], say: 'The black market, and who asks no questions' },
  bounty: { kinds: ['courthouse', 'police'], say: 'The license and the postings, and where they are handed in' },
  explorer: { kinds: ['jobcenter', 'rental', 'charter', 'airport'], say: 'Photo assignments, and boats and planes to get out there' },
  contender: { kinds: ['bowling', 'clubhouse', 'roadhouse', 'club'], say: 'Lanes, golf courses, and pool tables at the bars' },
  performer: { kinds: ['market', 'station', 'club'], say: 'Where a crowd is: markets, stations, outside the clubs' },
};
export const LIST = Object.keys(PLACES).map((k) => ({ k, name: TITLES[k].name, ...PLACES[k] }));
