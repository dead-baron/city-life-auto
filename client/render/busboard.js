// The departure boards in the world - the bus shelters' and the train platforms' (the owner, 11-17 16:18: "World info
// belongs in the world" - the boards were web text over the scene, tiny and blurry; notes 2: "a clock or information
// saying when the next bus should be there"). Each is a sign standing in the world: a dark housing on a post, upright
// to the camera like every other sign (never turned with the track), its words an amber LED matrix in the game's own
// 3 x 5 pixel letters (client/art2/font.js - read here, never changed: it is in the art's hash) at the art's 2 px
// pixel, a lit face that glows a little at night. Loaded with the first board in view (main.js drawBusBoards /
// drawStationClocks).
//
// Bus: on each shelter's stop pole (client/art2/props-district.js busShelter), counting down to the next bus of the
// line that calls there - its colour on the left, "3 MIN", "DUE" as it comes in, "--" with none out. The server sends
// the times about once a second (server/systems/transit.js stopBoards); counted down in between.
// bt: { l: [[prop index, s, line], ...], c: the lines' colours, at: when it came (s) }
// Train: by the platform (or a subway platform's kiosk), "NEXT TRAIN" over the minutes and seconds, BOARDING while
// one's in.
import { drawText, textWidth } from '../art2/font.js';
import { railAt } from '../../shared/mapcore.js';

const PX = 2;   // a letter's pixel: the art's pixel (gbuf.js downsample2)
const AMBER = '#ffb020', AMBER_DIM = '#6b4a10', GREEN = '#7dff7a', GREEN_DIM = '#3a9a38', GREY = '#8a8f99';

// a line of LED letters at (x, y) - its top-left, in world px; ':' drawn here (the font has none)
function led(g, text, x, y, col, sx = 1) {
  const s = PX * sx;
  g.fillStyle = col;
  x = Math.round(x / PX) * PX; y = Math.round(y / PX) * PX;
  let cx = x;
  for (const ch of text) {
    if (ch === ':') { g.fillRect(cx, y + s, s, s); g.fillRect(cx, y + 3 * s, s, s); cx += 2 * s; continue; }
    drawText((px, py) => g.fillRect(cx + px * s, y + py * s, s, s), ch, 0, 0, { gap: 0 });   // (a letter pixel a whole art pixel - or two)
    cx += 4 * s;
  }
}
export function ledWidth(text, sx = 1) {
  const s = PX * sx;
  let w = 0;
  for (const ch of text) w += ch === ':' ? 2 * s : 4 * s;
  return w - s;
}
// the sign's body: a post down to the ground, the housing, the black face; (x, y) the face's centre, w x h its size
function housing(g, x, y, w, h, post, night) {
  const L = Math.round((x - w / 2) / PX) * PX, T0 = Math.round((y - h / 2) / PX) * PX;
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(L + 4, T0 + h + 2, w, 4);                 // its shadow on the ground
  g.fillStyle = '#3d4048'; g.fillRect(L + w / 2 - PX, T0 + h, 2 * PX, post);           // the post
  g.fillStyle = '#5a5e66'; g.fillRect(L + w / 2 - PX, T0 + h, PX, post);
  g.fillStyle = '#16181c'; g.fillRect(L - PX, T0 - PX, w + 2 * PX, h + 2 * PX);         // the housing
  g.fillStyle = '#2a2d34'; g.fillRect(L - PX, T0 - PX, w + 2 * PX, PX);                 // its lit top edge
  g.fillStyle = '#050607'; g.fillRect(L, T0, w, h);                                     // the face
  if (night) { g.fillStyle = 'rgba(255,176,32,.07)'; g.fillRect(L - 3 * PX, T0 - 3 * PX, w + 6 * PX, h + 6 * PX); }   // a glow round it after dark
  return { L, T: T0 };
}

export function drawBusBoards(g, map, bt, view, now, night = false) {
  const since = performance.now() / 1000 - bt.at, best = new Map();
  for (const [pi, eta, li] of bt.l) {
    const p = map.props[pi];
    if (!p || p.x < view.x0 - 200 || p.x > view.x1 + 200 || p.y < view.y0 - 200 || p.y > view.y1 + 200) continue;
    const secs = eta < 0 ? -1 : Math.max(0, eta - since), o = best.get(pi);
    if (!o || (secs >= 0 && (o.secs < 0 || secs < o.secs))) best.set(pi, { p, secs, col: bt.c[li] || '#2a5ab8', no: li + 1 });
  }
  for (const { p, secs, col, no } of best.values()) busBoard(g, p, secs, col, now, night, no);
}
// (12-01: the board names its line by number - BUS 7 - the number painted on that line's buses' roofs)
function busBoard(g, p, secs, col, now, night, no = 0) {
  // the pole stands past the shelter's east end (west, turned round to face north), the board up it
  const n = p.face === 'N', x = p.x + (n ? -43 : 43), y = p.y + (n ? -4 : 4) - 40;
  let text = '--', tc = AMBER;
  if (secs >= 0 && secs < 20) { text = 'DUE'; tc = Math.floor(now * 2) % 2 ? GREEN : GREEN_DIM; }
  else if (secs >= 0) text = `${Math.min(99, Math.max(1, Math.round(secs / 60)))} MIN`;
  const w = 4 * PX + ledWidth('NEXT BUS') + 3 * PX, h = 14 * PX;
  const { L, T } = housing(g, x, y, w, h, 18, night);
  g.fillStyle = col; g.fillRect(L, T, 3 * PX, h);                                         // the line's colour
  const head = no ? `BUS ${no}` : 'NEXT BUS';
  led(g, head, L + 4 * PX + Math.round((ledWidth('NEXT BUS') - ledWidth(head)) / 2 / PX) * PX, T + PX, no ? '#e8eaee' : GREY);
  const tw = ledWidth(text, 1);
  led(g, text, L + 4 * PX + Math.round((ledWidth('NEXT BUS') - tw) / 2 / PX) * PX, T + 7 * PX, tc);
  if (tc === AMBER) { g.fillStyle = AMBER_DIM; g.fillRect(L + 4 * PX, T + 13 * PX, ledWidth('NEXT BUS'), 1); }
}

export function drawStationClock(g, rail, st, secs, now, night = false) {
  let x, y;
  if (st.under && st.kiosk) { x = st.kiosk.board.x; y = st.kiosk.board.y; }
  else if (st.under) { x = st.platform.x + 44; y = st.platform.y - 26; }
  else {
    // on the platform's side of the track, upright: the post's foot on the platform, the board over it
    const q = railAt(rail, st.s + (st.clockD || 0));
    x = q.x - Math.sin(q.a) * st.side * 72; y = q.y + Math.cos(q.a) * st.side * 72 - 20;
  }
  let text, tc = AMBER;
  if (secs < 0) text = '--:--';
  else if (secs === 0) { text = 'BOARDING'; tc = Math.floor(now * 2) % 2 ? GREEN : GREEN_DIM; }
  else { const s = Math.max(0, Math.ceil(secs)); text = s <= 0 ? 'ARRIVING' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  const big = text.length <= 5 ? 2 : 1, top = 'NEXT TRAIN';
  const w = Math.max(ledWidth(top), ledWidth(text, big)) + 6 * PX, h = (big === 2 ? 19 : 14) * PX;
  const { L, T } = housing(g, x, y, w, h, 20, night);
  led(g, top, L + Math.round((w - ledWidth(top)) / 2 / PX) * PX, T + 2 * PX, GREY);
  led(g, text, L + Math.round((w - ledWidth(text, big)) / 2 / PX) * PX, T + 8 * PX, tc, big);
}
export const __test = { ledWidth, textWidth };
