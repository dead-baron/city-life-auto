// The Grand Theatre as a cinema (IN14): the building found by its name becomes a walk-in - the lobby by the door with the
// ticket and popcorn counter (a clerk) and the poster wall, and through the doorway in it one auditorium with stepped
// rows of red seats facing a big screen on the back wall (one screen since 12-02, the owner's). Buy a ticket (and popcorn) at the counter, walk into a
// screen, sit in a seat and watch a short invented film (server/systems/cinema.js; drawn by client/cinema.js). Shared and
// deterministic: the layout, the films and their running time. Numbers in px; one tile is a metre.
import { TILE } from './constants.js';

export const CINE = {
  NAME: 'The Grand Theater',
  // (12-02, the owner: one screen, its shape a real cinema's. One auditorium across the inside's width: the stage, a row
  // clear, SEAT_ROWS rows of seats with an aisle up the middle, the walkway; the screen SCREEN_W wide at most, its height
  // from the flat cinema shape, 1.85 to 1. Before: two or four rooms, each screen a strip 44 px high and 300 wide.)
  ROOM_T: 2 + 5 + 1,      // tiles from the back wall to the front wall: the stage and the clear row, SEAT_ROWS of seats, the walkway
  LOBBY_T: 7,             // rows of lobby between the front wall and the building's front, when the building is deeper than it needs
  MAX_W: 23,              // the inside's width at most
  SEAT_ROWS: 5, SEAT_PITCH: 16, AISLE: 28,
  SCREEN_W: 12 * TILE, SCREEN_AR: 1.85,
  TICKET: 12, POPCORN: 5, // at the counter
  FILM_S: 75,             // a film's running time
  NPC_PER_ROOM: 10,       // watching while a player is near
  NEAR_PX: 900, FAR_PX: 1300,
};
// what's on: invented films, drawn as plain shapes of coloured light (client/cinema.js). pal: the sky, the light, the
// figure, the accent.
export const FILMS = [
  { title: 'Neon Harbor', tag: 'a night chase by the water', kind: 'chase', pal: ['#0e1430', '#ff4ab0', '#5ad8ff', '#ffe08a'] },
  { title: 'The Last Lighthouse', tag: 'a keeper and a storm', kind: 'sea', pal: ['#14243a', '#ffd27a', '#e8f0ff', '#3a7ab0'] },
  { title: 'Gravity Rodeo', tag: 'cowboys in orbit', kind: 'space', pal: ['#08060f', '#ff8a3a', '#a0ffd0', '#c070ff'] },
  { title: 'Moonlight Diner', tag: 'two strangers, one booth', kind: 'romance', pal: ['#2a1420', '#ff7a8a', '#ffe4c0', '#7ac0ff'] },
];
// (one screen: the films in turn)
export const filmFor = (room, k) => (room + k) % FILMS.length;
export const POSTERS = [
  { title: 'NEON HARBOR', c: ['#1a1440', '#ff4ab0', '#5ad8ff'] },
  { title: 'LIGHTHOUSE', c: ['#14243a', '#ffd27a', '#e8f0ff'] },
  { title: 'GRAVITY RODEO', c: ['#120a20', '#ff8a3a', '#a0ffd0'] },
  { title: 'MOONLIGHT DINER', c: ['#3a1428', '#ff7a8a', '#ffe4c0'] },
  { title: 'COMING SOON', c: ['#202428', '#e8e2d0', '#c03030'] },
];

// The building's interior (tiles x0..x1, y0..y1), its door on the south (south: true) or the north: one auditorium across
// the whole width at the back, the lobby and the counter at the door. Rows count from the back wall (k = 0) toward the
// door: the stage under the screen, a row clear, SEAT_ROWS rows of seats (an aisle up the middle), the walkway, then the
// wall across the front with its doorway in the middle (the owner, 12-02: "I'd like to just have one screen, and the
// screen would be in landscape orientation and dimensions like a real theater instead of the super long short screen").
export function cinemaLayout(wi) {
  const south = wi.south, dir = south ? 1 : -1, back = south ? wi.y0 : wi.y1;
  const row = (k) => back + dir * k;
  // (a small building - the first city's: as many rows of seats as leave the front wall, the counter and a row in front of
  // it; at least two)
  const W = wi.x1 - wi.x0 + 1, D = Math.abs(wi.y1 - wi.y0) + 1, cc = wi.x0 + Math.floor((W - 1) / 2), RT = Math.max(5, Math.min(CINE.ROOM_T, D - 4)), ROWS = RT - 3;
  const ya = Math.min(row(0), row(RT - 1)), yb = Math.max(row(0), row(RT - 1));
  const x0 = wi.x0 * TILE, x1 = (wi.x1 + 1) * TILE, w = x1 - x0;
  const backEdge = south ? row(0) * TILE : (row(0) + 1) * TILE;
  const seats = [], aisle = (cc + 0.5) * TILE;
  const n = Math.floor((w - 8) / CINE.SEAT_PITCH), left = x0 + (w - n * CINE.SEAT_PITCH) / 2 + CINE.SEAT_PITCH / 2;
  for (let r = 0; r < ROWS; r++) for (let q = 0; q < n; q++) {
    const x = Math.round(left + q * CINE.SEAT_PITCH);
    if (Math.abs(x - aisle) < CINE.AISLE / 2) continue;   // (the aisle up the middle, from the doorway to the stage)
    seats.push({ x, y: (row(2 + r) + 0.5) * TILE + dir * 4, a: south ? -Math.PI / 2 : Math.PI / 2, row: r });
  }
  // the screen: as wide as the room allows up to SCREEN_W, and its height from the shape of a real one
  const sw = Math.min(CINE.SCREEN_W, w - 64), sx0 = Math.round(x0 + (w - sw) / 2);
  const room = { i: 0, tier: 0, x0, x1, y0: ya * TILE, y1: (yb + 1) * TILE, tx0: wi.x0, tx1: wi.x1, backEdge, dir, screen: { x0: sx0, x1: sx0 + sw, h: Math.round(sw / CINE.SCREEN_AR), lift: 14 }, seats, door: { tx: cc, ty: row(RT - 1) } };
  const counterRow = row(RT + 2), ca = cc + 2, cb = wi.x1 - 1;
  return { south, dir, back, cc, tiers: 1, rooms: [room], tierWalls: [], deep: RT, wallRow: row(RT), counterRow, ca, cb, lobbyRows: [row(RT + 1), south ? wi.y1 : wi.y0] };
}
// The inside's box in a building (tiles): the whole of a small one; in a big one MAX_W wide about the door and only as
// deep as the auditorium, its front wall and LOBBY_T rows of lobby need - at the door. -> { x0, x1, y0, y1, tiers }
export function cinemaBox(b, south) {
  const fx0 = b.tx + 1, fx1 = b.tx + b.tw - 2, fy0 = b.ty + 1, fy1 = b.ty + b.th - 2, dc = Math.floor((fx0 + fx1) / 2);
  let x0 = fx0, x1 = fx1;
  if (fx1 - fx0 + 1 > CINE.MAX_W) { const h = (CINE.MAX_W - 1) >> 1; x0 = dc - h; x1 = dc + h; }
  const D = fy1 - fy0 + 1, need = CINE.ROOM_T + 1 + CINE.LOBBY_T;
  let y0 = fy0, y1 = fy1;
  if (D > need) { if (south) y0 = fy1 - need + 1; else y1 = fy0 + need - 1; }
  return { x0, x1, y0, y1, tiers: 1 };
}
// the screen room (x, y) is in, or -1
export function roomAt(C, x, y) {
  for (const R of C.rooms) if (x >= R.x0 && x < R.x1 && y >= R.y0 && y < R.y1) return R.i;
  return -1;
}

// ---- the cinema in the world (shared/map.js calls this once the walk-ins are built) ------------------------------------
// The building whose storefront is The Grand Theatre (found by its name) becomes the cinema: a walk-in with one unit, the
// counter's; m.cinema holds the rooms and their seats.
export function buildCinema(m, { T, DISTRICTS }) {
  const p = m.pois.find((q) => q && q.label === CINE.NAME && q.b !== undefined);
  const b = p && m.buildings[p.b];
  if (!b || b.gone || b.prefab < 0 || b.walkIn || b.tw < 9 || b.th < 11) return;
  const south = m.prefabs[b.prefab].rot === 0, dir = south ? 1 : -1;
  const { x0, x1, y0, y1 } = cinemaBox(b, south);
  const L = cinemaLayout({ south, x0, x1, y0, y1 });
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) m.set(tx, ty, T.FLOOR);
  // the wall across the front of the auditorium (the poster wall on its lobby side), its doorway in the middle
  for (let tx = x0; tx <= x1; tx++) if (tx !== L.cc) m.set(tx, L.wallRow, T.WALL);
  // the door: two tiles of the front wall, in the middle
  const fy = south ? b.ty + b.th - 1 : b.ty, dc = Math.floor((b.tx + 1 + b.tx + b.tw - 2) / 2);
  m.set(dc, fy, T.FLOOR); m.set(dc + 1, fy, T.FLOOR);
  // the ticket and popcorn counter on the right as you come in, the clerk behind it
  for (let tx = L.ca; tx <= L.cb; tx++) m.set(tx, L.counterRow, T.COUNTER);
  const cx = (L.ca + L.cb + 1) / 2 * TILE;
  const old = p.label;
  p.kind = 'cinema';
  p.outside = { x: p.x, y: p.y };
  p.x = cx; p.y = (L.counterRow + dir + 0.5) * TILE; p.r = 40;
  for (const s of b.signs || []) if (s.text === old) s.text = p.label;
  const unit = { poi: p.id, kind: 'cinema', x0, x1, counterRow: L.counterRow, clerk: { x: cx, y: (L.counterRow - dir + 0.5) * TILE, a: south ? Math.PI / 2 : -Math.PI / 2 }, door: { tx: dc, ty: fy, w: 2 } };
  b.walkIn = { south, units: [unit], x0, x1, y0, y1 };
  b.business = 'cinema';
  m.walkIns.push(b.id);
  const d = m.dist[m.idx(Math.floor(p.x / TILE), Math.floor(p.y / TILE))];
  m.cinema = { b: b.id, poi: p.id, name: p.label, district: DISTRICTS[d] ? DISTRICTS[d].name : '', south, counter: { x: p.x, y: p.y }, rooms: L.rooms, cc: L.cc, wallRow: L.wallRow, counterRow: L.counterRow, ca: L.ca, cb: L.cb, tiers: L.tiers, tierWalls: L.tierWalls, box: [x0, y0, x1, y1] };
}
