// Photo commissions (12-23; DECISIONS "Life-sim ideas: photo commissions ...", 11-03): the numbers and the words of
// server/systems/photos.js. Not page start code and in neither hash: the Guide reads it (shared/guide.js).
//   The picture desk wants a picture of a named place somewhere else in the world - between minPx and maxPx from where
//   you are when the job is offered. Go there (limitS s), stand within reachPx of it (of the edge of its own reach), on foot, and take the picture:
//   holdS s stood still with the phone up. Pay: base, and perKm for each kilometre it was away (32,000 px), at most max.
//   perDay of them a real day; an offer you have not taken is the same one for keepS s.
export const PHOTO = {
  perDay: 6, limitS: 900, keepS: 1200, reachPx: 150, holdS: 2, minPx: 6000, maxPx: 60000,
  pay: { base: 80, perKm: 120, max: 400 },
};
export const photoPay = (px) => Math.min(PHOTO.pay.max, Math.round((PHOTO.pay.base + PHOTO.pay.perKm * px / 32000) / 5) * 5);
// the places worth a picture, by a place's kind (a place needs a name of its own on the map)
export const PHOTO_KINDS = ['cinema', 'bowling', 'courthouse', 'airport', 'marina', 'winery', 'lodge', 'hospital', 'station', 'market', 'club', 'roadhouse', 'fishmarket', 'charter', 'ride', 'race', 'farm', 'assay', 'salvage', 'trapper', 'huntcamp', 'sar', 'police', 'bank', 'coffee', 'fruitstand', 'farmstand', 'butcher', 'dealer', 'tackle', 'hardware', 'sports', 'clothing', 'barber', 'grocery', 'pharmacy', 'gasstation'];
// why the desk wants it (one by the job), and what it says when the picture comes in
export const PHOTO_WHY = ['for the weekend pages', 'for a piece on the neighbourhood', 'the one in the files is twenty years old', 'for the travel page', 'a reader wrote in about it', 'for the front of the local section', 'to go with a story running tomorrow', 'for the "then and now" column'];
export const PHOTO_THANKS = ['"That\'s the one. Nice light."', '"Sharp. It runs tomorrow."', '"Good - just what the page needed."', '"Got it. You have an eye."'];
