// The way to your job (the owner, 10-23: "On jobs let's give a waypoint arrow or line that helps players know where
// they're going for the job"; "Search and rescue missions should give you a waypoint to the area or objective"). The
// server decides where the job wants you (phone.jobTarget: me.job's x, y - the fare, the stop, the wreck, the patient,
// the hospital, the fire, the search circle's middle - and its area, a rescue call's circle); the page only draws it.
// Loaded the first time you have a job (client/main.js) - out of the page's first load.
//   drawJobWay(g, S, view, sp, now, z)   in the world's transform: off screen, an arrow at the screen's edge pointing to
//                                        the target with how far it is; a search circle drawn round its area (and, in
//                                        it, "SEARCH AREA" over you)
//   routeTo(S, inVeh)                    where the GPS line along the roads goes for the job (client/route.js), or null:
//                                        in an aircraft or a boat (no roads up there) - the job's truck first while you're
//                                        out of it; snapped to a grid so a target on the move doesn't re-route every frame
import { VEHICLE_BY_INDEX } from '../shared/vehicles.js';
import { studRing, studRect, chevron } from './render/groundmarks.js';   // (the ground marks: light studs in the art's pixels)

const COL = '#ffd34a', EDGE = '#070b16', PX_M = 32;   // (32 px a metre: the map's own scale - client/mapwaypoints.js)
export const fmtDist = (d) => (d >= 1000 * PX_M ? `${(d / (1000 * PX_M)).toFixed(1)} km` : `${Math.max(1, Math.round(d / PX_M))} m`);

export function drawJobWay(g, S, view, sp, now, z) {
  const j = S.me && S.me.job;
  if (!j || !Number.isFinite(j.x) || !Number.isFinite(j.y)) return;
  const u = 1 / z;
  g.save();
  // a rescue call's search circle (server sar.js target area): light studs round it, in the world
  if (j.area) {
    const [ax, ay, ar] = j.area;
    studRing(g, ax, ay, ar, ar, '#ffae2a', now, { view });
    if (Math.hypot(sp.x - ax, sp.y - ay) < ar) {   // (in it: look about - no arrow to the middle)
      plate(g, sp.x, view.y0 + (open()[1] + 12) * u, 'SEARCH AREA - LOOK FOR THEM', u, '#ffd08a');
      g.restore();
      return;
    }
  }
  if (j.marks) marks(g, S, j.marks, now);   // (Crazy Taxi's fares waving, a mail round's stops: rings on the ground)
  if (j.slot) slotMark(g, j.slot, now, u);   // (the forklift's: the loading bay's slot the pallet goes in, lit up)
  if (j.crazy && !j.veh && j.stage !== 'wait') bigArrow(g, sp, j, now, u);   // (Crazy Taxi's arrow over you, at the target)
  if (j.veh) { g.restore(); return; }   // (get to the job's truck first: its own ring and arrow - main.js drawJobTruck)
  const [ml, mt, mr, mb] = open(), x = j.x, y = j.y, x0 = view.x0 + ml * u, x1 = view.x1 - mr * u, y0 = view.y0 + mt * u, y1 = view.y1 - mb * u;
  if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { g.restore(); return; }   // (on screen: the marker over it - main.js)
  // (from you - or the nearest point of that open part of the screen - out toward the target, to its edge)
  const cx = Math.min(x1, Math.max(x0, sp.x)), cy = Math.min(y1, Math.max(y0, sp.y)), dx = x - cx, dy = y - cy;
  const k = Math.min((dx < 0 ? cx - x0 : x1 - cx) / (Math.abs(dx) || 1e-6), (dy < 0 ? cy - y0 : y1 - cy) / (Math.abs(dy) || 1e-6));
  const ex = cx + dx * k, ey = cy + dy * k, a = Math.atan2(dy, dx), s = 20 * u, pulse = 0.85 + 0.15 * Math.sin(now * 5);
  g.save(); g.translate(ex, ey); g.rotate(a); g.globalAlpha = pulse;
  g.fillStyle = COL; g.strokeStyle = EDGE; g.lineWidth = 2.5 * u;
  g.beginPath(); g.moveTo(s, 0); g.lineTo(-s * 0.8, -s * 0.85); g.lineTo(-s * 0.35, 0); g.lineTo(-s * 0.8, s * 0.85); g.closePath(); g.fill(); g.stroke();
  g.restore();
  // how far, just inside the arrow (toward the middle of the screen)
  const d = Math.hypot(x - sp.x, y - sp.y), back = 46 * u;
  plate(g, ex - Math.cos(a) * back, ey - Math.sin(a) * back, `${j.area ? 'SEARCH ' : ''}${fmtDist(d)}`, u, '#fff');
  g.restore();
}

// rings of studs on the ground: [x, y, kind] - a Crazy Taxi fare by its trip (g short, y longer, r long), a mail stop (m letters,
// p a parcel)
const MARK = { g: '#3ddc84', y: '#ffd21f', r: '#ff5a4a', m: '#5ab0ff', p: '#e2bd57' };
// (a mark with an id is round someone who moves: drawn where the page has them now, not where they were when it was sent)
function marks(g, S, L, now) {
  for (const [x0, y0, k, id] of L) { const e = id && S.ents ? S.ents.get(id) : null, on = !!e && e.rx !== undefined, x = on ? e.rx : x0, y = on ? e.ry : y0; const r = k === 'm' || k === 'p' ? 26 : 44; studRing(g, x, y, r, r * 0.6, MARK[k] || COL, now + x * 0.01, { wash: true }); }
}
// The loading bay's slot the server picked for your pallet (server forklift.js target: [x, y, fx, fy, w, d, n] - its
// middle, the way the forks go in, its width and depth, its number): its box edged in yellow studs with a white light
// chasing round, a soft fill, and a pixel chevron at its open side pointing the forks in
function slotMark(g, [x, y, fx, fy, w, d, n], now, u) {
  const a = Math.atan2(fy, fx), hx = d / 2, hy = w / 2 - 3;   // (a: the way in, toward the bay's back)
  studRect(g, x, y, hx, hy, a, COL, now, { wash: 0.2 + 0.08 * Math.sin(now * 5) });
  const cx = -hx - 14 - 6 * Math.sin(now * 4);   // (outside the open side, nudging in)
  chevron(g, x + Math.cos(a) * cx, y + Math.sin(a) * cx, a, 4, COL);
  if (n) plate(g, x, y - Math.max(w, d) / 2 - 22 * u, `SLOT ${n}`, u, COL);
}
// Crazy Taxi's arrow: big, over your head, turning to point the way to the fare or the stop
function bigArrow(g, sp, j, now, u) {
  const a = Math.atan2(j.y - sp.y, j.x - sp.x), s = 30 * u, cx = sp.x, cy = sp.y - 90 * u + Math.sin(now * 4) * 4 * u;
  g.save(); g.translate(cx, cy); g.rotate(a);
  g.fillStyle = '#3ddc84'; g.strokeStyle = EDGE; g.lineWidth = 3.5 * u;
  g.beginPath(); g.moveTo(s * 1.3, 0); g.lineTo(0, -s * 0.9); g.lineTo(0, -s * 0.4); g.lineTo(-s * 1.1, -s * 0.4); g.lineTo(-s * 1.1, s * 0.4); g.lineTo(0, s * 0.4); g.lineTo(0, s * 0.9); g.closePath(); g.fill(); g.stroke();
  g.restore();
  plate(g, cx, cy - 46 * u, fmtDist(Math.hypot(j.x - sp.x, j.y - sp.y)), u, '#fff');
}

// the part of the screen the arrow keeps to, as screen px in from the left, top, right and bottom: on a phone the open
// middle, clear of the HUD along the top, the sticks and the buttons (a phone on its side: the action buttons fill the
// right; upright: the round buttons down the right, the prompt over you, the sticks and the buttons below)
function open() {
  const b = document.body.classList;
  return !b.contains('touch') ? [94, 94, 94, 94] : b.contains('portrait') ? [40, 320, 70, 350] : [175, 110, 370, 130];
}

// a little navy plate with the text on it, centred on (x, y)
function plate(g, x, y, text, u, col) {
  g.font = `700 ${12 * u}px "CLA Pixel", "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 14 * u, h = 20 * u;
  g.globalAlpha = 0.9; g.fillStyle = '#0d162d'; g.strokeStyle = '#c9d6ee'; g.lineWidth = 1.5 * u;
  g.beginPath(); g.rect(x - w / 2, y - h / 2, w, h); g.fill(); g.stroke();
  g.globalAlpha = 1; g.fillStyle = col; g.fillText(text, x, y + u);
}

const SNAP = 96;
export function routeTo(S, inVeh) {
  const j = S.me && S.me.job;
  if (!j || !Number.isFinite(j.x)) return null;
  if (inVeh) {
    const e = S.ents.get(S.ctrlId), def = e && e.d ? VEHICLE_BY_INDEX[e.d.m] : null;
    if (def && (def.kind === 'air' || def.kind === 'boat')) return null;
  }
  const [x, y] = j.veh ? j.veh : [j.x, j.y];
  return { x: Math.round(x / SNAP) * SNAP, y: Math.round(y / SNAP) * SNAP };
}
