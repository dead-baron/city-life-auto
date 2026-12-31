// Art v2's batch-4 fleet (the owner's shipping notes: "Add more vehicle and boat types"): the vintage convertible, the
// lowrider, the muscle car, the hot hatch, the open-top 4x4, the moving van, the ice-cream van; the sailboat, the pontoon,
// the fishing trawler, the cabin cruiser, the sport RIB. Built with vehicles.js's kit (KIT: the car body, the truck cab,
// the shells, the wheels and lamps) and added to its tables when this loads (addModels) - out of the renderer's code:
// the page loads this the first time one is seen (game/actors.js vehType), the workers before their first job.
// Coordinates as vehicles.js: x from the rear (0) to the front, y across (0 the left side), z up.
import { addModels, KIT } from './vehicles.js';
import { MAT } from './palette.js';
import { hash } from './gbuf.js';
import '../../shared/vehicles2.js';   // (the second lot of cars, 12-16: whoever loads the fleet has the lot in its tables - a bake worker has no welcome to learn it from; game/actors.js needsArt)

const { R, deco, shell, glassy, wheels, crateOn, carBody, thirdBrake, cutBed, truckCab, chassis, truckRear, boxBody, roofKit, rescueBoat } = KIT;
const DIMS = { convertible: [104, 50], lowrider: [112, 50], muscle: [104, 50], hothatch: [82, 46], jeep: [92, 50], movingvan: [132, 56], icecream: [114, 54], sailboat: [118, 40], pontoon: [112, 52], trawler: [150, 56], cabincruiser: [128, 50], rib: [88, 42], semi: [124, 58], trailer: [250, 60], boxtrailer: [250, 60], forklift: [96, 32],
  // the second lot (12-16, shared/vehicles2.js; suv, limo, foodtruck and tugboat are vehicles.js's own models)
  coupe: [96, 48], supercar: [100, 52], luxsedan: [112, 50], wagon: [106, 48], minivan: [102, 52], roadster: [84, 44], rally: [88, 48], monster: [112, 56], camper: [118, 54], buggy: [76, 48],
  vaultvan: [118, 56], heron: [108, 42], dustdevil: [98, 54], blackout: [98, 50], tank: [150, 80], tankturret: [190, 64] };   // (the jobs' own: shared/vehicles2.js)
const TALL = { convertible: 30, lowrider: 29, muscle: 30, hothatch: 31, jeep: 40, movingvan: 60, icecream: 64, sailboat: 96, pontoon: 34, trawler: 70, cabincruiser: 46, rib: 26, semi: 60, trailer: 30, boxtrailer: 66, forklift: 44,
  coupe: 30, supercar: 27, luxsedan: 34, wagon: 35, minivan: 43, roadster: 26, rally: 37, monster: 60, camper: 62, buggy: 40, vaultvan: 58, heron: 30, dustdevil: 54, blackout: 30, tank: 24, tankturret: 40 };
const PAINT = { convertible: '#5ab0a8', lowrider: '#7a2a8a', muscle: '#d88a2a', hothatch: '#c8302c', jeep: '#5e6e3e', movingvan: '#e8702a', icecream: '#f2a6c0', sailboat: '#22305a', pontoon: '#2f8a86', trawler: '#a8342a', cabincruiser: '#22305a', rib: '#4a4c52', semi: '#c8302c', trailer: '#5a5e66', boxtrailer: '#e8e6e0', forklift: '#e8b018',
  coupe: '#3a6ab0', supercar: '#e8b018', luxsedan: '#1e2430', wagon: '#6a7a5a', minivan: '#8a94a0', roadster: '#c8302c', rally: '#e8e6e0', monster: '#c8401c', camper: '#3f8a86', buggy: '#e8702a', vaultvan: '#3a4658', heron: '#121826', dustdevil: '#d8a04a', blackout: '#101116', tank: '#5a6440', tankturret: '#5a6440' };
// the car bodies (vehicles.js carBody's spec: x along the length as a fraction of it)
const BODY = {
  convertible: { belt: 17, nose: 13, tail: 15.5, hood: 0.64, boot: 0.24, roof: 17, wheels: [0.19, 0.8], wr: 7.5, seams: [0.52], lampW: 9, rf: 8, rr: 6, shoulder: 0.4, tailUp: 2 },
  lowrider: { belt: 15.5, nose: 12, tail: 14, hood: 0.7, boot: 0.24, cab: [0.27, 0.72], roof: 28, fr: 12, br: 10, ci0: 3, ci1: 6.5, wheels: [0.17, 0.82], wr: 6.5, ww: 6, wi: 3.5, z0: 2, seams: [0.36, 0.55], pillars: [0.5], lampW: 8 },
  muscle: { belt: 18, nose: 14, tail: 17, hood: 0.66, boot: 0.12, cab: [0.16, 0.66], roof: 29, fr: 15, br: 19, ci0: 3.5, ci1: 7, wheels: [0.18, 0.8], wr: 7.6, ww: 8, wi: 1.8, seams: [0.5], pillars: [], lampW: 9, rf: 6, rr: 5, shoulder: 0.35 },
  hothatch: { belt: 17, nose: 12.5, tail: 16, hood: 0.76, boot: 0.04, cab: [0.05, 0.74], roof: 30, fr: 11, br: 4, ci0: 3, ci1: 6, wheels: [0.17, 0.82], wr: 7.2, ww: 7.5, wi: 1.6, rf: 8, rr: 6, lampW: 8, seams: [0.5], pillars: [0.48], tailUp: 3 },
  jeep: { belt: 24, nose: 22, tail: 23, hood: 0.64, boot: 0.02, roof: 24, wheels: [0.18, 0.8], wr: 9, ww: 8, wi: 1.4, z0: 7, rf: 3, rr: 3, lampW: 7, lampZ: 17, seams: [0.46], shoulder: 0.1, frontRound: 0.3, rearRound: 0.3 },
  icecream: { belt: 25, nose: 21, tail: 24.5, hood: 0.84, boot: 0, cab: [0, 0.88], roof: 46, fr: 9, br: 0, ci0: 0.5, ci1: 2.5, wheels: [0.17, 0.81], wr: 8, z0: 5, seams: [0.7], pillars: [], lampW: 8, lampZ: 17, tailUp: 4, rr: 4, rf: 8,
    win: (x, y, z, face) => face === 'front' || (face === 'side' && x > 77 && x < 93 && z > 31) || (face === 'back' && z > 30 && z < 41) },
  // ---- the second lot (12-16)
  coupe: { belt: 17, nose: 12, tail: 15.5, hood: 0.66, boot: 0.2, cab: [0.24, 0.68], roof: 29, fr: 16, br: 15, ci0: 3.5, ci1: 7, wheels: [0.18, 0.81], wr: 7.4, seams: [0.5], pillars: [], lampW: 9, rf: 10, rr: 8 },
  supercar: { belt: 16, nose: 10, tail: 16, hood: 0.6, boot: 0.08, cab: [0.36, 0.73], roof: 25.5, fr: 19, br: 12, ci0: 4, ci1: 8, wheels: [0.2, 0.8], wr: 7, ww: 8.5, wi: 1.8, z0: 2, seams: [0.56], pillars: [], lampW: 11, lampH: 3, rf: 12, rr: 6, shoulder: 0.45 },
  luxsedan: { belt: 18.5, nose: 14, tail: 17, hood: 0.7, boot: 0.24, cab: [0.25, 0.73], roof: 32.5, fr: 13, br: 11, wheels: [0.17, 0.81], wr: 7.8, seams: [0.35, 0.56], pillars: [0.5], lampW: 10, rf: 8, rr: 7 },
  wagon: { belt: 18, nose: 13, tail: 17.5, hood: 0.73, boot: 0.03, cab: [0.04, 0.74], roof: 33, fr: 13, br: 3, wheels: [0.2, 0.81], wr: 7.5, seams: [0.36, 0.56], pillars: [0.2, 0.4, 0.57], lampW: 8, tailUp: 3 },
  minivan: { belt: 21, nose: 15, tail: 20.5, hood: 0.84, boot: 0.02, cab: [0.03, 0.86], roof: 41, fr: 16, br: 2.5, ci0: 2, ci1: 4.5, wheels: [0.19, 0.82], wr: 7.5, z0: 4, seams: [0.4, 0.62], pillars: [0.4, 0.62], lampW: 8, lampZ: 14, tailUp: 4 },
  roadster: { belt: 15.5, nose: 11, tail: 14.5, hood: 0.6, boot: 0.22, roof: 15.5, wheels: [0.2, 0.8], wr: 7, seams: [0.48], lampW: 8, rf: 9, rr: 8, shoulder: 0.45 },
  rally: { belt: 18, nose: 13.5, tail: 17, hood: 0.75, boot: 0.04, cab: [0.05, 0.73], roof: 31, fr: 11, br: 5, ci0: 3, ci1: 6, wheels: [0.17, 0.82], wr: 8, ww: 8, wi: 1.4, z0: 5, rf: 8, rr: 6, lampW: 8, seams: [0.5], pillars: [0.46], tailUp: 3 },
  monster: { belt: 31, nose: 26, tail: 30.5, hood: 0.78, boot: 0.02, cab: [0.45, 0.76], roof: 46, fr: 10, br: 1.5, ci0: 2.5, ci1: 5, wheels: [0.2, 0.8], wr: 13, ww: 12, wi: 0, z0: 14, seams: [0.62], pillars: [], lampW: 7, lampZ: 23, tailUp: 3, rr: 4 },
  camper: { belt: 25, nose: 21, tail: 24.5, hood: 0.84, boot: 0, cab: [0, 0.88], roof: 47, fr: 9, br: 0, ci0: 0.5, ci1: 2.5, wheels: [0.17, 0.81], wr: 8, z0: 5, seams: [0.7], pillars: [], lampW: 8, lampZ: 17, tailUp: 4, rr: 4, rf: 8,
    win: (x, y, z, face) => face === 'front' || (face === 'side' && z > 31 && z < 42 && ((x > 80 && x < 97) || (x > 24 && x < 44) || (x > 50 && x < 70))) || (face === 'back' && z > 30 && z < 41) },
  buggy: { belt: 15, nose: 10.5, tail: 14, hood: 0.62, boot: 0.18, roof: 15, wheels: [0.21, 0.8], wr: 8.5, ww: 9, wi: 0, z0: 6, seams: [], lampW: 6, rf: 10, rr: 6, shoulder: 0.3 },
  // ---- the jobs' own (12-29)
  vaultvan: { belt: 25, nose: 20.5, tail: 24.5, hood: 0.8, boot: 0, cab: [0, 0.85], roof: 45, fr: 8, br: 0, ci0: 0.5, ci1: 2, wheels: [0.17, 0.81], wr: 8.5, ww: 8, z0: 5, seams: [0.64], pillars: [], lampW: 8, lampZ: 16, rr: 3, rf: 5,
    win: (x, y, z, face) => (face === 'front' && z > 29) || (face === 'side' && x > 76 && x < 91 && z > 30 && z < 40) },
  dustdevil: { belt: 25, nose: 20, tail: 23, hood: 0.74, boot: 0.02, cab: [0.36, 0.72], roof: 39, fr: 12, br: 3, ci0: 3, ci1: 5.5, wheels: [0.2, 0.81], wr: 10.5, ww: 10, wi: 0.2, z0: 9, seams: [0.56], pillars: [], lampW: 7, lampZ: 18, tailUp: 3, rf: 7, rr: 4 },
  blackout: { belt: 16.5, nose: 11.5, tail: 15.5, hood: 0.66, boot: 0.16, cab: [0.2, 0.68], roof: 27.5, fr: 17, br: 17, ci0: 4, ci1: 7.5, wheels: [0.18, 0.81], wr: 7.6, ww: 8.5, wi: 1.4, z0: 2, seams: [0.5], pillars: [], lampW: 9, lampH: 3, rf: 10, rr: 8, shoulder: 0.42 },
};
const PASTEL = ['#f2a6c0', '#a8e0c8', '#a8c8f0', '#f2e0a0'];

// an open cockpit cut into a body without a roof (the convertible's, the 4x4's): the floor at fz, its seats
function cockpit(m, M, b, x0, x1, fz, seat) {
  m.fill((x, y) => (x > x0 && x < x1 && Math.abs(y - b.cy) < b.hw0 - 2.4 ? 0 : -1), 0, 0, Math.floor(fz), m.w, m.d, m.h);
  deco(m, M.interior, x0, 0, fz - 1, x1, m.d, fz + 1, (x, y, z, v, side) => side === 'z');
  return (sx, w, back) => {   // a seat: from sx (rear) w long, the back at the rear; a bench across, or two buckets
    for (const [ya, yb] of back === 2 ? [[b.cy - b.hw0 + 3, b.cy - 1.5], [b.cy + 1.5, b.cy + b.hw0 - 3]] : [[b.cy - b.hw0 + 3, b.cy + b.hw0 - 3]]) {
      m.box(sx, ya, fz, sx + w, yb, fz + 4, seat); m.box(sx, ya, fz + 4, sx + 2.5, yb, fz + 10, seat);
    }
  };
}
// whitewalls: a white ring on each tyre's outer face
const whitewalls = (m, M, b, white) => deco(m, white, 0, 0, 0, m.w, m.d, b.wr * 2 + 1, (x, y, z, v, side) => v === M.tyre && side === 'y' && b.wx.some((wx) => { const d = Math.hypot(x - wx, z - b.wr); return d > b.wr * 0.7 && d < b.wr * 0.88; }));

function car(type, m, M, A, V, o) {
  const L = m.w, W = m.d, v = (o.variant | 0) & 7, s = { ...BODY[type] }, cream = m.mat({ ramp: R('#e8dcc0'), k: 3 });
  if (type === 'lowrider') M.rim = m.mat({ ramp: R(v & 1 ? '#c8ccd4' : '#e0b040', 6, 3, { light: 0.7 }), k: 3, shade: (x, y, z) => { const L2 = m.look || {}, w = (L2.wheels || []).reduce((a, q) => (Math.abs(x - q) < Math.abs(x - a) ? q : a), 0), a = Math.atan2(z - (L2.wr || 6), x - w); return Math.round(a * 6.4) % 2 ? 0.8 : -0.6; } });   // (wire wheels, gold or chrome)
  if (type === 'convertible' || type === 'lowrider' || type === 'muscle') s.bumper = M.chrome;
  const b = carBody(m, M, s), cy = b.cy;
  if (s.cab) thirdBrake(m, M, b, s.cab[0] + 0.02, s.roof);
  if (type === 'convertible') {
    // a fifties droptop: the cockpit open to the sky, a bench front and back in cream, the wrapround windscreen, the top
    // folded down behind the rear seat, tail fins, a chrome spear down each side, whitewalls; two-tone on some
    const seat = cockpit(m, M, b, L * 0.3, L * 0.62, 9, cream);
    seat(L * 0.48, L * 0.09); seat(L * 0.32, L * 0.09);
    m.box(L * 0.6, cy - b.hw0 + 3, 13, L * 0.62, cy + b.hw0 - 3, 18, M.dark);                                    // the dash
    m.cyl('x', 0, cy - 8, 18, 3, L * 0.575, L * 0.585, M.trim, 2, 0);                                            // the wheel
    for (let z = b.belt; z < b.belt + 8; z++) { const x = L * 0.63 - (z - b.belt) * 0.55; m.box(x, 4, z, x + 1, W - 4, z + 1, z > b.belt + 6.5 ? M.chrome : M.glass); }
    m.ell(L * 0.27, cy, b.belt + 1, L * 0.04, b.hw0 - 3, 2.6, m.mat({ ramp: R(v & 2 ? '#2a2a2e' : '#d8c8a0'), k: 3 }));   // the folded top
    for (const y of [2, W - 4]) for (let x = 0; x < L * 0.2; x++) m.box(x, y, b.belt, x + 1, y + 2, b.belt + 4.5 * (1 - x / (L * 0.2)) + 0.5, M.body);   // the fins
    deco(m, M.chrome, L * 0.12, 0, b.belt - 5, L * 0.86, W, b.belt - 4, (x, y, z, vv, side) => side === 'y');
    if (V.twoTone) deco(m, M.white, L * 0.2, 0, b.belt - 4, L * 0.75, W, b.belt + 1, (x, y, z, vv, side) => side === 'y' && vv === M.body);
    whitewalls(m, M, b, M.white);
    A.seat = [L * 0.52, cy - W * 0.18, 13];
  }
  if (type === 'lowrider') {
    // long and slammed on its little wire wheels, chrome everywhere - the spear down the side, the bumpers - pinstripes on
    // the hood, flames licking back from the front wheels on some, a continental kit (the spare on the back) on others
    deco(m, M.chrome, L * 0.05, 0, b.belt - 3, L * 0.95, W, b.belt - 2, (x, y, z, vv, side) => side === 'y');
    deco(m, M.gold, L * 0.72, 0, 0, L, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body && (Math.abs(Math.abs(y - cy) - 7 - Math.sin(x * 0.25) * 2) < 0.5));
    if (v & 2) deco(m, (x, y, z) => (z > b.belt - 6 + Math.sin(x * 0.7) * 2.5 ? M.stripeYellow : M.stripeRed), L * 0.6, 0, b.z0 + 2, L * 0.97, W, b.belt + 0.5, (x, y, z, vv, side) => side === 'y' && vv === M.body && z > b.belt - 9 + Math.sin(x * 0.9 + y) * 3 - (L * 0.97 - x) * 0.12);
    if (v & 4) { m.box(0, cy - 9, 3, 3, cy + 9, 6, M.chrome); m.cyl('x', 0, cy, 12, 6.5, 0, 3, M.tyre, 3.5, M.rim); }
    if (V.twoTone) deco(m, M.white, 0, 0, s.roof - 1.5, L, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body);
    whitewalls(m, M, b, M.white);
  }
  if (type === 'muscle') {
    // the fastback: a hood scoop, a ducktail spoiler, fat rear tyres, the racing stripes over it nose to tail on most
    m.box(L * 0.74, cy - 5, b.belt - 1, L * 0.86, cy + 5, b.belt + 2.5, M.body);
    m.box(L * 0.855, cy - 4, b.belt - 0.5, L * 0.865, cy + 4, b.belt + 2, M.dark);
    m.box(0, 3, s.tail, L * 0.06, W - 3, s.tail + 2.5, M.body);
    if (!(v & 4)) deco(m, v & 1 ? M.black : M.white, 0, 0, 0, L, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body && Math.abs(Math.abs(y - cy) - 3.5) < 1.6);
    deco(m, M.dark, L - 3, 0, b.lz - 1, L, W, b.lz + b.lh + 1, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < b.hw0 - 1);   // (the full-width black grille)
    for (const y of [cy - 9, cy + 7]) m.box(-1, y, 3, 3, y + 2, 5, M.chrome);
  }
  if (type === 'hothatch') {
    // a hot hatch: the roof spoiler, a stripe along the sills, a red line through the grille, twin pipes
    m.box(L * 0.02, 6, s.roof - 1, L * 0.1, W - 6, s.roof + 0.5, M.dark);
    deco(m, v & 1 ? M.white : M.black, 0, 0, b.z0 + 2, L, W, b.z0 + 5, (x, y, z, vv, side) => side === 'y' && vv === M.body);
    deco(m, M.stripeRed, L - 3, 0, b.lz + 1, L, W, b.lz + 2, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < b.hw0 - 2);
    for (const y of [cy + 4, cy + 8]) m.box(-1, y, 3, 3, y + 2, 5, M.chrome);
  }
  if (type === 'jeep') {
    // an open-top 4x4: the tub open behind the windscreen, two buckets and a bench, the roll bar over them, the spare on
    // the back, round lamps and a slotted grille, knobbly tyres; the back of the tub (A.bed) takes crates
    const seat = cockpit(m, M, b, L * 0.06, L * 0.6, 14, M.seat);
    seat(L * 0.4, L * 0.1, 2); seat(L * 0.14, L * 0.1);
    m.box(L * 0.58, cy - b.hw0 + 2, 14, L * 0.6, cy + b.hw0 - 2, 25, M.dark);
    m.cyl('x', 0, cy - 8, 25, 3, L * 0.55, L * 0.56, M.trim, 2, 0);
    for (let z = b.belt; z < b.belt + 11; z++) m.box(L * 0.62, 3, z, L * 0.64, W - 3, z + 1, z > b.belt + 9.5 || z < b.belt + 1 ? M.trim : M.glass);
    for (const x of [L * 0.36, L * 0.13]) { for (const y of [4, W - 6]) m.box(x, y, b.belt, x + 2, y + 2, b.belt + 15, M.trim); m.box(x, 4, b.belt + 13, x + 2, W - 4, b.belt + 15, M.trim); }
    for (const y of [4, W - 6]) m.box(L * 0.13, y, b.belt + 13, L * 0.36 + 2, y + 2, b.belt + 15, M.trim);
    m.cyl('x', 0, cy, 18, 8, -2, 3, M.tyre, 4.5, M.rim);
    deco(m, M.dark, L - 3, 0, 9, L, W, b.belt - 2, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < 9 && Math.round(y) % 3 === 0);
    A.bed = 14; A.seat = [L * 0.45, cy - W * 0.18, 18];
    (o.cargo || []).forEach((t, i) => crateOn(m, 4 + (i % 2) * 13, 6 + Math.floor(i / 2) * 14, 14, t, M));
  }
  if (type === 'icecream') {
    // the ice-cream van: pastel and white, the serving hatch lit on the kerb side under a striped awning, the menu by
    // it, a giant cone on the roof, the chimes' horn at the front of it
    const pastel = m.mat({ ramp: R(PASTEL[v & 3]), k: 3 }), cone = m.mat({ ramp: R('#d8a858'), k: 3, shade: (x, y, z) => (((x + z) | 0) % 3 === 0 || ((x - z) | 0) % 3 === 0 ? -0.9 : 0) });
    deco(m, (x, y, z) => (z < 22 ? pastel : M.white), 0, 0, 0, L, W, s.roof, (x, y, z, vv, side) => vv === M.body && (side !== 'z' || x > L * 0.86));
    deco(m, (x) => (Math.floor(x / 5) % 2 ? M.white : pastel), 0, 0, s.roof - 1, L * 0.86, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body);
    deco(m, M.hatch, L * 0.28, W - 2, 26, L * 0.62, W, 40, (x, y, z, vv, side) => side === 'y');
    m.box(L * 0.26, W - 2, 40, L * 0.64, W, 42, M.awn); m.box(L * 0.26, W - 1, 38, L * 0.64, W, 40, M.awn2);
    m.box(L * 0.27, W - 3, 25, L * 0.63, W, 26, M.steel);
    for (const [x, c] of [[0.66, '#e8603a'], [0.72, '#5ab0d8'], [0.78, '#e8c040']]) deco(m, m.mat({ ramp: R(c), k: 3 }), L * x, W - 2, 28, L * x + 4, W, 34, (xx, y, z, vv, side) => side === 'y');
    m.box(L * 0.45 - 5, W / 2 - 5, s.roof, L * 0.45 + 5, W / 2 + 5, s.roof + 2, M.steel);
    for (let z = s.roof + 2; z < s.roof + 14; z++) { const r = (z - s.roof - 2) * 0.62 + 1; m.cyl('z', L * 0.45, W / 2, 0, r, z, z + 1, cone); }
    m.ell(L * 0.45, W / 2, s.roof + 17, 8.5, 8.5, 6.5, pastel); m.ell(L * 0.45 + 1, W / 2, s.roof + 23.5, 2, 2, 2, M.stripeRed);
    m.box(L * 0.78, W / 2 - 2, s.roof, L * 0.84, W / 2 + 2, s.roof + 4, M.chrome);
    A.seat = [L * 0.76, cy - W * 0.2, 28];
  }
  if (LOT2.has(type)) car2(type, m, M, A, V, o, b, s, v);
}

// ---- the second lot (the owner, 12-16: "Let's add more vehicles and cars"; shared/vehicles2.js): each a car body
// (BODY) and what makes it itself
const LOT2 = new Set(['vaultvan', 'dustdevil', 'blackout', 'coupe', 'supercar', 'luxsedan', 'wagon', 'minivan', 'roadster', 'rally', 'monster', 'camper', 'buggy']);
function car2(type, m, M, A, V, o, b, s, v) {
  const L = m.w, W = m.d, cy = b.cy;
  const pipes = (ys, z = 3) => { for (const y of ys) m.box(-1, y, z, 3, y + 2, z + 2, M.chrome); };
  if (type === 'coupe') {
    // a two-door fastback: the long doors, a bright line under the windows, a lip on the tail, twin pipes; a stripe
    // down the middle on some
    deco(m, M.chrome, L * 0.2, 0, b.belt - 1, L * 0.72, W, b.belt, (x, y, z, vv, side) => side === 'y');
    m.box(0, 4, s.tail, L * 0.05, W - 4, s.tail + 1.5, M.body);
    if (v & 2) deco(m, v & 1 ? M.black : M.white, 0, 0, 0, L, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body && Math.abs(y - cy) < 2.5);
    deco(m, M.dark, L - 3, 0, b.lz - 1, L, W, b.lz + 2, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < b.hw0 - 9);
    pipes([cy - 9, cy + 7]);
  }
  if (type === 'supercar') {
    // a mid-engined wedge: the cabin far forward, the engine under slats behind it, an intake ahead of each rear wheel,
    // a wing on two struts, the lamps a thin bar across the tail, four pipes in the middle
    const x0 = L * 0.1, x1 = L * 0.34;
    deco(m, M.dark, x0, 0, 0, x1, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body && Math.abs(y - cy) < b.hw0 - 9 && Math.round(x) % 3 === 0);   // the engine cover's slats
    deco(m, M.dark, L * 0.3, 0, b.z0 + 4, L * 0.42, W, b.belt - 3, (x, y, z, vv, side) => side === 'y' && vv === M.body && z - b.z0 - 4 < (x - L * 0.3) * 0.9);   // the side intakes
    for (const y of [cy - 14, cy + 12]) m.box(L * 0.03, y, s.tail, L * 0.05, y + 2, s.tail + 5, M.dark);
    m.box(0, 3, s.tail + 5, L * 0.09, W - 3, s.tail + 6.5, v & 4 ? M.dark : M.body);                                                                // the wing
    deco(m, M.stripeRed, 0, 0, b.belt - 4, 2, W, b.belt - 2.5, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < b.hw0 - 3);                // the tail's light bar
    if (v & 1) deco(m, M.black, 0, 0, 0, L, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body && Math.abs(Math.abs(y - cy) - 4) < 1.2);
    deco(m, M.dark, L - 4, 0, b.z0 + 1, L, W, b.z0 + 4, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < b.hw0 - 6);                       // the splitter's mouth
    pipes([cy - 5, cy - 2, cy + 1, cy + 4], 4);
  }
  if (type === 'luxsedan') {
    // the executive's saloon: long and formal - chrome along the sills and under the glass, a tall bright grille and
    // its mascot, a darker roof on some, the back window small
    deco(m, M.chrome, L * 0.06, 0, b.z0 + 2, L * 0.94, W, b.z0 + 3, (x, y, z, vv, side) => side === 'y');
    deco(m, M.chrome, L * 0.2, 0, b.belt - 1, L * 0.76, W, b.belt, (x, y, z, vv, side) => side === 'y');
    deco(m, M.chrome, L - 3, 0, b.lz - 2, L, W, b.lz + b.lh + 2, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < 6 && Math.round(y) % 2 === 0);
    m.box(L - 2, cy - 0.6, s.nose + 0.5, L - 0.5, cy + 0.6, s.nose + 3, M.chrome);
    if (v & 1) deco(m, M.dark, 0, 0, s.roof - 1.5, L, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body);
    for (const y of [cy - 9, cy + 7]) m.box(-1, y, 3, 3, y + 2, 5, M.chrome);
    A.seat = [L * 0.56, cy - W * 0.18, b.belt + 2];
  }
  if (type === 'vaultvan') {
    // a money van out of service: steel panels and their rivets, the gold band and its shield still on the side, slits high up,
    // the back's two doors and their bar, a dead beacon on the roof
    const gold = m.mat({ ramp: R('#d8a838'), k: 4 }), rivet = m.mat({ ramp: R('#6a788c'), k: 3 });
    deco(m, gold, 0, 0, b.belt - 6, L * 0.8, W, b.belt - 3, (x, y, z, vv, side) => side === 'y' && vv === M.body);
    deco(m, rivet, 0, 0, b.z0 + 4, L * 0.62, W, s.roof - 2, (x, y, z, vv, side) => side === 'y' && vv === M.body && (Math.round(x) % 24 === 0 || (Math.round(z) % 12 === 0 && Math.round(x) % 4 === 0)));
    deco(m, M.dark, L * 0.12, 0, s.roof - 8, L * 0.5, W, s.roof - 5, (x, y, z, vv, side) => side === 'y' && Math.round(x) % 20 < 12);
    deco(m, gold, L * 0.26, 0, b.belt + 1, L * 0.4, W, b.belt + 10, (x, y, z, vv, side) => side === 'y' && Math.abs(x - L * 0.33) < 5 - Math.max(0, b.belt + 6 - z) * 0.8);
    deco(m, M.seam, 0, 0, b.z0 + 3, 2, W, s.roof - 3, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < 0.6);
    m.box(-1, cy - 8, b.belt + 2, 1, cy + 8, b.belt + 4, M.trim);
    m.box(L * 0.7, cy - 9, s.roof, L * 0.76, cy + 9, s.roof + 3, M.dark);
    A.seat = [L * 0.7, cy - W * 0.19, b.belt + 3];
  }
  if (type === 'dustdevil') {
    // a desert racer: high on its long springs, the bed open behind a two-seat cab with the spare lying in it, a cage over
    // that, six lamps on the roof, a number on the doors, skid plate, knobbly tyres
    const plate = m.mat({ ramp: R('#b8bec8'), k: 4 }), yl = m.mat({ ramp: R('#ffe8a0', 5, 3), k: 3 });
    m.fill((x, y) => (x > L * 0.05 && x < L * 0.32 && Math.abs(y - cy) < b.hw0 - 4 ? 0 : -1), 0, 0, Math.floor(b.belt - 7), m.w, m.d, m.h);
    m.cyl('z', L * 0.18, cy, 0, 10, b.belt - 7, b.belt - 2, M.tyre, 5, M.rim);
    for (const x of [L * 0.06, L * 0.32]) { for (const y of [5, W - 7]) m.box(x, y, b.belt - 1, x + 2, y + 2, s.roof, M.trim); m.box(x, 5, s.roof - 2, x + 2, W - 5, s.roof, M.trim); }
    for (const y of [5, W - 7]) m.box(L * 0.06, y, s.roof - 2, L * 0.34, y + 2, s.roof, M.trim);
    m.box(L * 0.62, cy - 15, s.roof, L * 0.65, cy + 15, s.roof + 1.5, M.dark); for (let k = 0; k < 6; k++) m.box(L * 0.64, cy - 14.5 + k * 5, s.roof + 1, L * 0.67, cy - 10.5 + k * 5, s.roof + 5, yl);
    deco(m, M.white, L * 0.42, 0, b.z0 + 5, L * 0.56, W, b.belt - 1, (x, y, z, vv, side) => side === 'y' && vv === M.body); 
    { const x0 = L * 0.46, w = 6, z0 = b.z0 + 6.5, z1 = b.belt - 2.5; deco(m, M.black, x0, 0, z0, x0 + w, W, z1, (x, y, z, vv, side) => { const u = y > cy ? x - x0 : x0 + w - x; return side === 'y' && (z > z1 - 1.8 || Math.abs(u - 1.6 - (z - z0) * 3.4 / (z1 - z0)) < 1); }); }   // (its number: a 7 the right way round on both sides)
    deco(m, M.stripeRed, 0, 0, b.z0 + 2, L, W, b.z0 + 5, (x, y, z, vv, side) => side === 'y' && vv === M.body);
    m.box(L - 7, 8, b.z0 - 3, L + 1, W - 8, b.z0 + 2, plate);
    A.seat = [L * 0.55, cy - W * 0.18, b.belt + 2];
  }
  if (type === 'blackout') {
    m.look.sheen = 0.12;
    // the getaway: everything on it dull and dark - the glass, the rims, the badges gone - low and wide, a lip on the boot; one
    // thin red line along the sills is all there is to see
    deco(m, M.dark, 0, 0, b.belt - 1, L, W, b.belt, (x, y, z, vv, side) => side === 'y');
    deco(m, M.stripeRed, L * 0.2, 0, b.z0 + 2, L * 0.8, W, b.z0 + 3, (x, y, z, vv, side) => side === 'y');
    m.box(0, 4, s.tail, L * 0.05, W - 4, s.tail + 1.6, M.dark);
    m.box(L * 0.74, cy - 7, b.belt - 2, L * 0.84, cy + 7, b.belt - 0.5, M.dark);
    deco(m, M.black, L - 3, 0, b.z0 + 1, L, W, b.lz - 1, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < b.hw0 - 5);
    for (const y of [cy - 9, cy + 7]) m.box(-1, y, 3, 3, y + 2, 5, M.dark);
  }
  if (type === 'wagon') {
    // the family's estate: the roof run right to the tail, rails along it and a box on some, wood down the sides on the
    // old ones
    for (const y of [cy - b.hw0 + 6, cy + b.hw0 - 7]) m.box(L * 0.1, y, s.roof, L * 0.68, y + 1, s.roof + 2, M.trim);
    if (v & 2) shell(m, { x0: L * 0.2, x1: L * 0.52, y0: cy - 9, y1: cy + 9, z0: s.roof + 2, z1: s.roof + 7, r: 3, rz: 2, mat: M.dark });
    if (v & 1) {
      const wood = m.mat({ ramp: R('#8a5a34'), k: 3, shade: (x, y, z) => (Math.round(z) % 3 === 0 ? -0.5 : 0) }), lite = m.mat({ ramp: R('#c8a06a'), k: 3 });
      deco(m, wood, L * 0.06, 0, b.z0 + 4, L * 0.84, W, b.belt - 2, (x, y, z, vv, side) => side === 'y' && vv === M.body);
      deco(m, lite, L * 0.06, 0, b.belt - 2, L * 0.84, W, b.belt - 1, (x, y, z, vv, side) => side === 'y' && vv === M.body);
    }
    deco(m, M.seam, 0, 0, b.z0 + 4, 2, W, s.roof - 3, (x, y, z, vv, side) => side === 'x' && Math.abs(z - (b.belt + 1)) < 0.5);   // the tailgate's line
  }
  if (type === 'minivan') {
    // a people carrier: one box from the short nose back, the sliding door's rail along the side, roof rails, a wiper's
    // worth of glass at the back
    deco(m, M.seam, L * 0.18, 0, b.belt - 3, L * 0.62, W, b.belt - 2, (x, y, z, vv, side) => side === 'y');
    for (const y of [cy - b.hw0 + 6, cy + b.hw0 - 7]) m.box(L * 0.14, y, s.roof, L * 0.7, y + 1, s.roof + 2, M.trim);
    if (v & 2) deco(m, M.dark, 0, 0, b.z0 + 2, L, W, b.z0 + 6, (x, y, z, vv, side) => side === 'y' && vv === M.body);
    A.seat = [L * 0.7, cy - W * 0.19, b.belt + 3];
  }
  if (type === 'roadster') {
    // a little two-seater with the top off: two buckets low behind a raked screen, a hoop behind each head, the lid of
    // the folded top, a stripe over it on some, wire wheels' bright rims
    const seat = cockpit(m, M, b, L * 0.3, L * 0.56, 8, M.seat);
    seat(L * 0.33, L * 0.1, 2);
    m.box(L * 0.54, cy - b.hw0 + 3, 12, L * 0.56, cy + b.hw0 - 3, 16, M.dark);
    m.cyl('x', 0, cy - 7, 16, 2.6, L * 0.52, L * 0.53, M.trim, 1.6, 0);
    for (let z = b.belt; z < b.belt + 7; z++) { const x = L * 0.575 - (z - b.belt) * 0.6; m.box(x, 5, z, x + 1, W - 5, z + 1, z > b.belt + 5.5 ? M.chrome : M.glass); }
    for (const y of [cy - 9, cy + 5]) { m.box(L * 0.29, y, b.belt, L * 0.3, y + 4, b.belt + 6, M.chrome); m.box(L * 0.29, y, b.belt + 5, L * 0.31, y + 4, b.belt + 6, M.chrome); }
    m.ell(L * 0.24, cy, b.belt + 0.5, L * 0.045, b.hw0 - 4, 1.6, M.dark);
    if (v & 1) deco(m, M.white, 0, 0, 0, L, W, m.h, (x, y, z, vv, side) => side === 'z' && vv === M.body && Math.abs(y - cy) < 2.2);
    pipes([cy + 5]);
    A.seat = [L * 0.4, cy - W * 0.17, 11];
  }
  if (type === 'rally') {
    // a stage car: white with its colours in a slash down each side and a number on the door, a wing on struts, a
    // scoop on the roof, four lamps in a pod on the bonnet, mud flaps behind tall knobbly wheels
    const alt = v & 1 ? M.stripeRed : M.stripeBlue, flap = M.dark;
    deco(m, alt, 0, 0, b.z0 + 2, L, W, b.belt, (x, y, z, vv, side) => side === 'y' && vv === M.body && Math.abs((x - L * 0.2) - (z - b.z0) * 1.6) < 7);
    deco(m, v & 2 ? M.stripeYellow : M.stripeRed, 0, 0, b.z0 + 2, L, W, b.belt, (x, y, z, vv, side) => side === 'y' && vv === M.body && Math.abs((x - L * 0.2) - (z - b.z0) * 1.6 - 10) < 2);
    deco(m, M.white, L * 0.4, 0, b.z0 + 5, L * 0.56, W, b.belt - 1, (x, y, z, vv, side) => side === 'y' && (x - L * 0.48) ** 2 + (z - (b.z0 + b.belt + 4) / 2) ** 2 < 22);   // the door's roundel
    deco(m, M.black, L * 0.45, 0, b.z0 + 7, L * 0.51, W, b.belt - 3, (x, y, z, vv, side) => side === 'y' && Math.abs(x - L * 0.48) < 1);                                       // its number
    for (const y of [cy - 11, cy + 9]) m.box(L * 0.03, y, s.roof - 6, L * 0.05, y + 2, s.roof, M.dark);
    m.box(L * 0.01, 7, s.roof, L * 0.08, W - 7, s.roof + 1.5, alt);
    m.box(L * 0.5, cy - 4, s.roof, L * 0.6, cy + 4, s.roof + 2.5, M.dark);
    for (const y of [cy - 9, cy - 4, cy + 1, cy + 6]) { m.box(L * 0.86, y, s.nose + 1, L * 0.89, y + 3, s.nose + 4, M.chrome); A.head.push([L * 0.89, y + 1.5, s.nose + 2.5]); }
    for (const wx of b.wx) for (const y of [1, W - 3]) m.box(wx - b.wr - 3, y, 1, wx - b.wr - 1.5, y + 2, b.z0 + 4, flap);
    pipes([cy + 6], 5);
  }
  if (type === 'monster') {
    // a pickup lifted over tractor tyres: the bed cut out behind the cab, a bar of lamps over it, running boards on
    // drop links, flames licking back from the nose on some, a bull bar
    cutBed(m, M, b, 0, L * 0.44, 20);
    A.bed = 20;
    thirdBrake(m, M, b, s.cab[0] + 0.005, s.roof);
    for (const y of [4, W - 6]) m.box(L * 0.43, y, b.belt, L * 0.45, y + 2, s.roof + 5, M.trim);
    m.box(L * 0.43, 4, s.roof + 3, L * 0.45, W - 4, s.roof + 5, M.trim);
    for (const y of [9, 19, W - 22, W - 12]) { m.box(L * 0.45, y, s.roof + 5, L * 0.47, y + 3, s.roof + 8, M.chrome); A.head.push([L * 0.47, y + 1.5, s.roof + 6.5]); }
    for (const y of [0, W - 2]) m.box(L * 0.34, y, b.z0 - 4, L * 0.7, y + 2, b.z0 - 2.5, M.chrome);
    m.box(L - 2, 8, b.z0 + 1, L + 1, W - 8, b.z0 + 3, M.chrome); for (const y of [12, W - 14]) m.box(L - 1, y, b.z0 + 1, L + 1, y + 2, b.belt - 6, M.chrome);
    if (!(v & 4)) deco(m, (x, y, z) => (z > b.belt - 8 + Math.sin(x * 0.7) * 2.5 ? M.stripeYellow : M.stripeRed), L * 0.56, 0, b.z0 + 3, L * 0.98, W, b.belt - 1, (x, y, z, vv, side) => side === 'y' && vv === M.body && z > b.belt - 12 + Math.sin(x * 0.9 + y) * 3 - (L * 0.98 - x) * 0.32);
    deco(m, M.seam, 1.5, 0, b.z0 + 4, 2.5, W, b.belt, (x, y, z, vv, side) => side === 'x' && Math.abs(y - cy) < b.hw0 - 3);
    (o.cargo || []).forEach((t, i) => crateOn(m, 8 + (i % 3) * 13, 8 + Math.floor(i / 3) * 16, 21, t, M));
    A.seat = [L * 0.6, cy - W * 0.18, b.belt + 3];
  }
  if (type === 'camper') {
    // a camper van: its paint below and cream above, a pop-top on the roof with a vent, the awning rolled along the kerb
    // side, a band at the waist, the spare on the back door, curtains in the windows
    const cream = m.mat({ ramp: R('#ece4cc'), k: 3 }), curtain = m.mat({ ramp: R('#d8a050'), k: 3 });
    deco(m, cream, 0, 0, 30, L, W, m.h, (x, y, z, vv) => vv === M.body);
    deco(m, M.white, 0, 0, 28, L * 0.9, W, 30, (x, y, z, vv, side) => side === 'y' && vv === M.body);
    shell(m, { x0: L * 0.14, x1: L * 0.68, y0: 6, y1: W - 6, z0: s.roof, z1: s.roof + 7, r: 4, rz: 3, mat: cream });
    m.box(L * 0.36, cy - 4, s.roof + 7, L * 0.46, cy + 4, s.roof + 9, M.steel);
    m.cyl('x', 0, W - 2.5, s.roof - 1, 2.5, L * 0.16, L * 0.66, M.awn || M.stripeRed);
    deco(m, curtain, 20, 0, 39, 72, W, 42, (x, y, z, vv, side) => side === 'y' && vv === M.glass);
    m.cyl('x', 0, cy, 22, 8, -2, 3, M.tyre, 4.5, M.rim);
    A.seat = [L * 0.76, cy - W * 0.2, 28];
  }
  if (type === 'buggy') {
    // a dune buggy: a little tub on fat tyres, two buckets, a cage of bars over them with lamps on its front, the
    // engine bare at the back with its pipes up
    const seat = cockpit(m, M, b, L * 0.3, L * 0.6, 9, M.seat);
    seat(L * 0.36, L * 0.11, 2);
    m.box(L * 0.58, cy - b.hw0 + 3, 12, L * 0.6, cy + b.hw0 - 3, 17, M.dark);
    m.cyl('x', 0, cy - 8, 18, 2.6, L * 0.56, L * 0.57, M.trim, 1.6, 0);
    const z1 = b.belt + 16, xa = L * 0.3, xb = L * 0.62;
    for (const y of [5, W - 7]) { m.box(xa, y, b.belt, xa + 2, y + 2, z1, M.trim); m.box(xb, y, b.belt, xb + 2, y + 2, z1 - 3, M.trim); m.box(xa, y, z1 - 2, xb + 2, y + 2, z1, M.trim); }
    m.box(xa, 5, z1 - 2, xa + 2, W - 5, z1, M.trim); m.box(xb, 5, z1 - 5, xb + 2, W - 5, z1 - 3, M.trim);
    for (const y of [10, W - 13]) { m.box(xb + 2, y, z1 - 5, xb + 4, y + 3, z1 - 2, M.chrome); A.head.push([xb + 4, y + 1.5, z1 - 3.5]); }
    m.box(L * 0.05, cy - 8, b.belt - 2, L * 0.24, cy + 8, b.belt + 5, M.steel);
    m.box(L * 0.08, cy - 6, b.belt + 5, L * 0.2, cy + 6, b.belt + 7, M.dark);
    for (const y of [cy - 10, cy + 8]) m.box(L * 0.04, y, b.belt - 2, L * 0.06, y + 2, b.belt + 12, M.chrome);
    A.seat = [L * 0.44, cy - W * 0.19, 13];
  }
}

function movingVan(m, M, A, o) {
  // a cab-over moving van: a short-nosed cab in the hire firm's colour, the white box with its loft over the cab, the
  // firm's band and arrow down the sides in that colour, the roll-up door and a loading step at the back
  const L = m.w, W = m.d, cy = W / 2, cabH = 40, cx0 = truckCab(m, M, L - 1, cabH, { cabL: 24, hood: 12, stack: false, hoodZ: 23 });
  chassis(m, M, cx0, cx0 + 4);
  m.look = { ...m.look, belt: 28, z0: 7, roof: cabH, wheels: [L * 0.17, L * 0.82], wr: 8.5 };
  const box = (x, y, z, sh) => (z > 12 && z < 27 && sh.side < 1.6 ? M.body : sh.side < 1.6 && Math.round(x) % 20 === 0 ? M.seam : M.white);
  boxBody(m, 2, cx0 - 1, 9, 58, box, { r: 1.5, rz: 1.5 });
  shell(m, { x0: cx0 - 3, x1: cx0 + 15, y0: 2, y1: W - 2, z0: cabH + 1, z1: 58, fr: 7, r: 2, rz: 2, mat: (x, y, z) => (z < cabH + 4 ? M.body : M.white) });
  roofKit(m, M, 2, cx0 + 12, 57, { step: 20 });
  const ax = L * 0.4, az = 39;
  deco(m, M.body, ax - 26, 0, az - 9, ax + 18, W, az + 9, (x, y, z, vv, side) => side === 'y' && (x < ax + 4 ? Math.abs(z - az) < 3 : Math.abs(z - az) < 9 - (x - ax - 4) * 0.65));   // the arrow
  deco(m, M.seam, 0, 0, 10, 2, W, 56, (x, y, z, vv, side) => side === 'x' && Math.round(z) % 5 === 0);   // (the roll-up door's slats)
  m.box(-1, 6, 5, 4, W - 6, 7, M.steel);
  wheels(m, [L * 0.17, L * 0.82], 8.5, M, { width: 8, inset: 2 });
  truckRear(m, M, 12);
  A.fire.push([L * 0.4, cy, 30]);
}

// ---- the big rigs (b8a: server/systems/rigs.js) ----------------------------------------------------------------------
// the tractor unit: a long-nosed conventional with a sleeper box behind the cab, twin chrome stacks, the fuel tanks and the
// fifth wheel's greased plate over the tandem drive axles (shared/vehicles.js semi.hitch: 32 px behind the middle)
function semi(m, M, A) {
  const L = m.w, W = m.d, cy = W / 2, cabH = 52, cx0 = truckCab(m, M, L - 1, cabH, { cabL: 30, hood: 24, hoodZ: 28, stack: false });
  chassis(m, M, cx0, cx0 + 4);
  m.look = { ...m.look, belt: 32, z0: 7, roof: cabH, wheels: [L * 0.14, L * 0.3, L * 0.84], wr: 9.5 };
  shell(m, { x0: cx0 - 18, x1: cx0 + 2, y0: 3, y1: W - 3, z0: 9, z1: cabH + 4, r: 3, rz: 4, mat: (x, y, z, sh) => (sh.side < 1.6 && z > 20 && z < 24 ? M.chrome : M.cab || M.body) });   // the sleeper
  deco(m, M.glass, cx0 - 12, 0, 34, cx0 - 6, W, 40, (x, y, z, vv, side) => side === 'y');
  for (const y of [1.5, W - 3.5]) { m.cyl('z', cx0 - 20, y + 1, 0, 1.8, 14, cabH + 16, M.chrome); m.box(cx0 - 22, y, cabH + 14, cx0 - 18, y + 2, cabH + 16, M.trim); }   // the stacks
  const fifth = L / 2 - 32;
  m.box(4, 8, 11, cx0 - 22, W - 8, 14, M.trim);
  m.cyl('z', fifth, cy, 0, 11, 14, 16, M.steel); m.box(fifth - 11, cy - 2, 14, fifth - 4, cy + 2, 16.5, M.dark);   // the plate and its slot
  for (const y of [1, W - 4]) m.box(0, y, 4, 3, y + 3, 16, M.dark);   // (the mud flaps)
  wheels(m, [L * 0.14, L * 0.3, L * 0.84], 9.5, M, { width: 8, inset: 2 });
  truckRear(m, M, 12);
  A.exhaust = [cx0 - 20, 2.5, cabH + 16];
  A.fire.push([L * 0.62, cy, 30]);
}
// a trailer: the frame and its tandem axles at the back, the landing legs up front, the kingpin under the nose; the
// flatbed's plank deck with stake pockets and a headboard (its load: the crates, drawn on their own), or the box van's
// tall white box with its ribs, a reefer unit on the nose of some, the swing doors and their bars at the back
function trailer(type, m, M, A, V) {
  const L = m.w, W = m.d, cy = W / 2, box = type === 'boxtrailer';
  m.look = { ...m.look, belt: 26, z0: 8, roof: box ? 64 : 26, wheels: [L * 0.07, L * 0.15], wr: 9.5 };
  m.box(2, 8, 12, L - 4, W - 8, 17, M.trim);                                                                          // the frame rails
  for (const x of [L * 0.74, L * 0.76]) for (const y of [7, W - 10]) m.box(x, y, 0, x + 3, y + 3, 14, M.steel);        // the landing legs
  m.box(L * 0.73, 6, 1, L * 0.78, W - 6, 2, M.trim);
  if (!box) {
    m.box(1, 2, 17, L - 2, W - 2, 21, M.body);
    m.box(1, 3, 21, L - 3, W - 3, 23, M.wood);
    deco(m, M.seam, 1, 3, 22, L - 3, W - 3, 23.5, (x, y, z, vv, side) => side === 'z' && Math.round(y) % 9 === 0);
    for (let x = 6; x < L - 8; x += 18) for (const y of [1, W - 3]) m.box(x, y, 17, x + 3, y + 2, 26, M.trim);         // stake pockets, stakes
    m.box(L - 7, 2, 23, L - 2, W - 2, 30, M.body);                                                                    // the headboard
    deco(m, M.steel, L - 7, 2, 23, L - 2, W - 2, 30, (x, y, z) => (z | 0) % 3 === 0);
    A.bed = 23;
  } else {
    boxBody(m, 1, L - 2, 16, 64, (x, y, z, sh) => (sh.side < 1.6 && Math.round(x) % 14 === 0 ? M.seam : sh.side < 1.6 && z > 20 && z < 24 && V.twoTone ? M.stripeRed || M.trim : M.body), { r: 1.5, rz: 1.5 });
    roofKit(m, M, 2, L - 4, 63, { step: 28 });
    if (V.rack) m.box(L - 6, 10, 34, L + 0, W - 10, 58, M.white);                                                     // a reefer unit on the nose
    deco(m, M.seam, 0, cy - 0.5, 17, 2, cy + 0.5, 63, (x, y, z, vv, side) => side === 'x');                           // the swing doors
    for (const y of [cy - 10, cy - 4, cy + 4, cy + 10]) deco(m, M.chrome, 0, y - 0.5, 18, 2, y + 0.5, 62, (x, yy, z, vv, side) => side === 'x');   // their bars
    if (V.rusty) deco(m, M.rust || M.seam, 0, 0, 16, L, W, 30, (x, y, z, vv, side) => side === 'y' && hash(x | 0, z | 0, 9) > 0.86);
  }
  for (const y of [2, W - 5]) m.box(L * 0.03, y, 4, L * 0.04, y + 3, 15, M.dark);                                    // (the mud flaps)
  wheels(m, [L * 0.07, L * 0.15], 9.5, M, { width: 8, inset: 2 });
  truckRear(m, M, 12);
  A.fire.push([L * 0.5, cy, box ? 40 : 24]);
}
// the forklift (batch 8: server forklift.js): the yellow body and its counterweight, the seat under the overhead guard, the
// mast at the front and the carriage with its two tines - up the mast to o.reel's height (0 down, 1 carrying, 2 a pallet's
// height up, 3 higher: the wire's fork stage, as the pallet on them is drawn). The body is the middle 56 px (its length in
// play), the tines out in front of it to where the pallet sits (its cargo slot).
const FORK_Z = [0, 2, 14, 22];
function forklift(m, M, A, o) {
  const W = m.d, cy = W / 2, x0 = 20, x1 = 76, fz = FORK_Z[(o.reel | 0) & 3];
  m.box(x0, 4, 3, x0 + 12, W - 4, 19, M.body); m.box(x0, 5, 3, x0 + 2, W - 5, 17, M.dark);   // (the counterweight, its back)
  m.box(x0 + 10, 5, 4, x1 - 10, W - 5, 13, M.body); m.box(x0 + 10, 5, 4, x1 - 10, W - 5, 6, M.lower);
  m.box(x1 - 12, 7, 6, x1 - 8, W - 7, 16, M.dark);   // (the dash and the levers)
  m.box(x0 + 22, cy - 6, 13, x0 + 30, cy + 6, 16, M.seat || M.dark); m.box(x0 + 21, cy - 6, 16, x0 + 23, cy + 6, 24, M.seat || M.dark);
  for (const x of [x0 + 14, x1 - 12]) for (const y of [5, W - 7]) m.box(x, y, 13, x + 2, y + 2, 37, M.trim);
  for (let x = x0 + 14; x <= x1 - 10; x += 4) m.box(x, 5, 36, x + 1, W - 5, 38, M.trim);
  m.box(x0 + 14, 5, 36, x1 - 10, 7, 38, M.trim); m.box(x0 + 14, W - 7, 36, x1 - 10, W - 5, 38, M.trim);
  m.box(x0 + 30, cy - 1.5, 38, x0 + 33, cy + 1.5, 41, M.amber);   // (the beacon)
  for (const y of [7, W - 9]) m.box(x1 - 6, y, 2, x1 - 3, y + 2, 44, M.steel);   // (the mast)
  m.box(x1 - 6, 7, 42, x1 - 3, W - 7, 44, M.steel);
  m.box(x1 - 3, 6, fz + 1, x1, W - 6, fz + 11, M.dark);   // (the carriage, then the tines out to the front)
  for (const y of [cy - 7, cy + 4]) m.box(x1, y, fz, m.w, y + 3, fz + 1.4, M.steel);
  wheels(m, [x0 + 8, x1 - 12], 6, M, { width: 5, inset: 1 });
  A.head.push([x1 - 4, 6, 30], [x1 - 4, W - 6, 30]); A.tail.push([x0, 7, 14], [x0, W - 7, 14]);
  A.seat = [x0 + 26, cy, 16]; A.fire.push([x0 + 8, cy, 14]); A.bed = 1;
}

// ---- the boats ------------------------------------------------------------------------------------------------------
// a hull: its plan narrowing to the bow from fraction bow of the length, its sides flaring to the deck at hz; the top
// of the sides (the sheer, rising bowRise toward the bow) in top, a band in band from za to zb, below in low; the deck in
// deck (null: open inside down to floor - an open boat)
function hull(m, o) {
  const L = m.w, W = m.d, cy = W / 2, hz = o.hz, bow = o.bow ?? 0.66;
  m.fill((x, y, z) => {
    const t = x / L, bt = t > bow ? (t - bow) / (1 - bow) : 0, rise = (o.rise || 0) * bt * bt;
    const half = (W / 2 - 1) * (1 - bt * bt * 0.95) * (0.62 + 0.38 * Math.min(1, z / hz)) * (t < 0.02 ? 0.93 : 1);
    if (Math.abs(y - cy) > half || z > hz + rise) return -1;
    if (z > hz + rise - 2) return Math.abs(y - cy) > half - 2.2 ? o.top : o.deck;
    if (z >= o.za && z < o.zb) return o.band;
    return z < o.za ? o.low : o.top;
  }, 0, 0, 0, L, W, Math.ceil(hz + (o.rise || 0) + 1));
}
const rail = (m, M, x0, x1, ys, z, h = 5) => { for (const y of ys) { m.box(x0, y, z + h - 1, x1, y + 1, z + h, M.chrome); for (let x = x0; x < x1; x += 7) m.box(x, y, z, x + 1, y + 1, z + h, M.chrome); } };

function boat(type, m, M, A, V, o) {
  const L = m.w, W = m.d, cy = W / 2, v = (o.variant | 0) & 7;
  const teak = m.mat({ ramp: MAT.woodDock, k: 3, shade: (x, y) => ((y | 0) % 3 === 0 ? -0.9 : 0) });
  const nonslip = m.mat({ ramp: R('#e4ddc8'), k: 3, shade: (x, y) => (((x | 0) + (y | 0)) % 4 === 0 ? -0.5 : 0) });
  const anti = m.mat({ ramp: R('#8a2a24'), k: 2 });
  if (type === 'sailboat') {
    // a 26 ft sloop: a white hull with its paint along the boot-top, the cabin trunk and its ports, the cockpit aft with
    // its benches and the tiller, the mast with the mainsail set on its boom and the jib to the bow, the stays, the pulpit
    const hz = 11;
    hull(m, { hz, bow: 0.6, rise: 3, top: M.white, deck: nonslip, band: M.body, za: 4, zb: 7, low: anti });
    m.fill((x, y) => (x > L * 0.06 && x < L * 0.36 && Math.abs(y - cy) < W / 2 - 5 ? 0 : -1), 0, 0, hz - 4, L, W, hz + 1);
    deco(m, teak, L * 0.06, 0, hz - 5, L * 0.36, W, hz - 3, (x, y, z, vv, side) => side === 'z');
    for (const y of [5, W - 10]) m.box(L * 0.08, y, hz - 4, L * 0.34, y + 5, hz - 1, M.white);
    shell(m, { x0: L * 0.36, x1: L * 0.66, y0: 8, y1: W - 8, z0: hz - 1, z1: hz + 6, fr: 5, br: 1, r: 3, rz: 2, mat: (x, y, z, sh) => (sh.side < 1.6 && z > hz + 1 && z < hz + 4 && Math.round(x) % 9 < 3 ? M.glass : M.white) });
    m.box(L * 0.02, cy - 0.5, hz, L * 0.16, cy + 0.5, hz + 2, M.wood);                                         // the tiller
    const mx = L * 0.6, top = hz + 82, bz = hz + 12, bx = L * 0.1;
    m.cyl('z', mx, cy, 0, 1.3, hz, top, M.steel);
    m.box(bx, cy - 0.8, bz - 1, mx, cy + 0.8, bz + 1, M.steel);                                                  // the boom
    const sail = m.mat({ ramp: R('#f4f2ea', 6, 3, { light: 0.6 }), k: 3, shade: (x, y, z) => (Math.round(z) % 11 === 0 ? -0.8 : 0) }), cloth = v & 1 ? M.stripeRed : M.stripeBlue;
    for (let x = Math.ceil(bx + 1); x < mx; x++) {
      const t = (x - bx) / (mx - bx), zt = bz + (top - 4 - bz) * t;
      for (let z = bz + 1; z < zt; z++) { const u = (z - bz) / (top - bz), belly = Math.sin(Math.PI * u) * 3 * (1 - Math.abs(t - 0.6)); m.box(x, cy + belly - 0.5, z, x + 1, cy + belly + 1, z + 1, Math.abs(z - (bz + 14)) < 1.5 ? cloth : sail); }
    }
    for (let x = Math.ceil(mx + 2); x < L * 0.97; x++) {   // the jib: from the masthead's lower part down to the bow, its foot along the deck
      const t = (x - mx) / (L * 0.97 - mx), zt = hz + 64 * (1 - t) + 3;
      for (let z = hz + 3; z < zt; z++) { const belly = Math.sin(Math.PI * (z - hz) / 70) * 2.4 * (1 - t); m.box(x, cy - belly - 0.5, z, x + 1, cy - belly + 0.5, z + 1, sail); }
    }
    for (let k = 0; k <= 1; k += 0.01) m.box(L * 0.01 + (mx - L * 0.01) * k, cy, hz + 3 + (top - hz - 3) * k, L * 0.01 + (mx - L * 0.01) * k + 1, cy + 1, hz + 4 + (top - hz - 3) * k, M.trim);   // the backstay
    rail(m, M, L * 0.82, L * 0.96, [5, W - 6], hz + 1, 4);
    A.seat = [L * 0.24, cy, hz - 2]; A.head.push([L - 2, cy, hz + 2]); A.tail.push([1, cy, hz]); A.fire.push([L * 0.5, cy, hz + 4]);
  }
  if (type === 'pontoon') {
    // a party pontoon: two aluminium tubes under a flat carpeted deck, the fence round it in the paint with its rail,
    // couches down the sides and across the stern, the bimini over the middle, the helm on the right, an outboard
    const alu = m.mat({ ramp: MAT.metal, k: 3, shade: (x) => (Math.round(x) % 12 === 0 ? -0.7 : 0) }), carpet = m.mat({ ramp: R('#5a6a7a'), k: 2, shade: (x) => ((x | 0) % 2 ? -0.4 : 0) });
    for (const y of [11, W - 11]) { m.cyl('x', 0, y, 6, 6, 3, L - 12, alu); for (let k = 0; k < 9; k++) m.cyl('x', 0, y, 6, 6 - k * 0.6, L - 12 + k, L - 11 + k, alu); }
    m.box(2, 1, 11, L - 6, W - 1, 13, carpet);
    deco(m, M.trim, 2, 0, 11, L - 6, W, 12, (x, y, z, vv, side) => side !== 'z');
    for (const [x0, x1] of [[4, L * 0.44], [L * 0.52, L - 10]]) for (const y of [1, W - 2]) { m.box(x0, y, 13, x1, y + 1, 21, M.body); m.box(x0, y, 21, x1, y + 1, 22, M.chrome); }
    m.box(L - 10, 1, 13, L - 8, W - 1, 21, M.body); m.box(2, 1, 13, 4, cy - 6, 21, M.body); m.box(2, cy + 6, 13, 4, W - 1, 21, M.body);
    const vinyl = m.mat({ ramp: R('#ece4d0'), k: 3 }), acc = M.body;
    for (const [x0, x1, y0, y1] of [[6, L * 0.4, 2, 9], [6, L * 0.4, W - 9, W - 2], [L * 0.56, L - 12, 2, 9], [5, 10, 9, W - 9]]) { m.box(x0, y0, 13, x1, y1, 17, vinyl); deco(m, acc, x0, y0, 13, x1, y1, 16, (x, y, z, vv, side) => side !== 'z'); }
    for (const x of [L * 0.3, L * 0.68]) for (const y of [3, W - 4]) m.box(x, y, 13, x + 1, y + 1, 33, M.chrome);
    m.box(L * 0.28, 3, 32, L * 0.7, W - 3, 34, m.mat({ ramp: R(v & 1 ? '#2a3a5a' : '#ece4d0'), k: 3 }));
    m.box(L * 0.52, W - 14, 13, L * 0.6, W - 4, 22, M.white); m.box(L * 0.58, W - 13, 22, L * 0.6, W - 5, 26, M.glass);
    m.box(-2, cy - 4, 4, 5, cy + 4, 20, M.dark); m.box(-2, cy - 3, 18, 6, cy + 3, 22, M.trim);
    A.seat = [L * 0.55, W - 10, 16]; A.head.push([L - 4, cy, 14]); A.tail.push([1, cy - 8, 14], [1, cy + 8, 14]); A.fire.push([L * 0.4, cy, 16]);
  }
  if (type === 'trawler') {
    // a fishing trawler: a deep hull in its paint, white bulwarks, the wheelhouse forward with its windows, a mast and the
    // outrigger booms raised, the net drum and the gantry at the stern, fish boxes on the open deck, life rings
    const hz = 18, cy2 = cy, net = m.mat({ ramp: R('#3a6a4a'), k: 2, shade: (x, y, z) => (((x + z) | 0) % 2 ? -0.7 : 0.3) });
    hull(m, { hz, bow: 0.7, rise: 6, top: M.white, deck: m.mat({ ramp: R('#6a6e70'), k: 2 }), band: M.body, za: 2, zb: 14, low: M.black });
    for (const y of [1, W - 3]) m.box(L * 0.05, y, hz, L * 0.7, y + 2, hz + 4, M.white);
    shell(m, { x0: L * 0.52, x1: L * 0.76, y0: 8, y1: W - 8, z0: hz, z1: hz + 20, fr: 3, r: 2, rz: 2, mat: glassy(M.white, M.glass, { band: [hz + 11, hz + 17], pillars: [L * 0.6, L * 0.68] }) });
    m.box(L * 0.54, 7, hz + 20, L * 0.75, W - 7, hz + 21, M.trim);
    m.cyl('z', L * 0.64, cy2, 0, 1.4, hz + 21, hz + 46, M.trim);
    m.box(L * 0.6, cy2 - 4, hz + 26, L * 0.68, cy2 + 4, hz + 27, M.steel);                                       // (the radar)
    for (const sd of [-1, 1]) for (let k = 0; k < 30; k++) { const y = cy2 + sd * (4 + k * 0.82), z = hz + 20 + k * 1.05; m.box(L * 0.5, y - 0.6, z, L * 0.5 + 1.5, y + 0.6, z + 1, M.steel); }   // the outriggers
    m.cyl('z', L * 0.5, cy2, 0, 1.6, hz, hz + 26, M.steel);
    m.cyl('y', L * 0.12, 0, hz + 6, 6, cy - 14, cy + 14, net);                                                    // the net drum
    for (const y of [cy - 18, cy + 16]) m.box(L * 0.04, y, hz, L * 0.06, y + 2, hz + 22, M.body);
    m.box(L * 0.04, cy - 18, hz + 20, L * 0.06, cy + 18, hz + 22, M.body);                                       // (the gantry)
    const fish = m.mat({ ramp: R('#2f6ab0'), k: 3 });
    for (let k = 0; k < (v & 3) + 2; k++) m.box(L * 0.22 + (k % 3) * 9, 8 + Math.floor(k / 3) * 26, hz, L * 0.22 + (k % 3) * 9 + 7, 18 + Math.floor(k / 3) * 26, hz + 4, fish);
    const ring = m.mat({ ramp: R('#ef6a1a'), k: 3 });
    for (const y of [2, W - 3]) m.cyl('y', L * 0.62, 0, hz + 9, 3.5, y, y + 1, ring, 2, 0);
    if (V.rusty) deco(m, M.rust, 0, 0, 0, L, W, hz + 4, (x, y, z, vv, side) => side === 'y' && hash(x | 0, 1, 5) > 0.82 && hash(x | 0, z | 0, 6) > 0.3);
    A.seat = [L * 0.66, cy, hz + 4]; A.head.push([L - 3, cy, hz + 4]); A.tail.push([1, cy - 6, hz], [1, cy + 6, hz]); A.fire.push([L * 0.6, cy, hz + 10]);
  }
  if (type === 'cabincruiser') {
    // a cabin cruiser: a white hull with its paint along the sheer and the hull's port lights, the foredeck and its rail,
    // the cabin with the raked windscreen, the flybridge on top (its helm and seats, the radar arch), the cockpit's
    // seats aft and the teak swim platform
    const hz = 14;
    hull(m, { hz, bow: 0.62, rise: 4, top: M.white, deck: nonslip, band: M.body, za: 9, zb: 12, low: M.white });
    deco(m, M.black, 0, 0, 0, L, W, 4, (x, y, z, vv, side) => side === 'y');
    deco(m, M.glass, L * 0.42, 0, 6, L * 0.62, W, 8, (x, y, z, vv, side) => side === 'y' && Math.round(x) % 8 < 5);
    m.fill((x, y) => (x > L * 0.07 && x < L * 0.34 && Math.abs(y - cy) < W / 2 - 4 ? 0 : -1), 0, 0, hz - 5, L, W, hz + 1);
    deco(m, teak, L * 0.07, 0, hz - 6, L * 0.34, W, hz - 4, (x, y, z, vv, side) => side === 'z');
    m.box(L * 0.08, 4, hz - 5, L * 0.14, W - 4, hz, M.seat); m.box(L * 0.08, 4, hz - 5, L * 0.3, 9, hz, M.seat);
    m.box(-2, 3, hz - 8, 3, W - 3, hz - 6, teak);
    shell(m, { x0: L * 0.34, x1: L * 0.78, y0: 5, y1: W - 5, z0: hz - 1, z1: hz + 13, fr: 12, br: 0, r: 3, rz: 3, mat: glassy(M.white, M.glass, { band: [hz + 4, hz + 11], pillars: [L * 0.5, L * 0.6] }) });
    m.box(L * 0.38, 8, hz + 13, L * 0.6, W - 8, hz + 15, M.white);
    for (const y of [11, W - 18]) { m.box(L * 0.44, y, hz + 15, L * 0.5, y + 7, hz + 19, M.seat); m.box(L * 0.44, y, hz + 19, L * 0.46, y + 7, hz + 23, M.seat); }
    m.box(L * 0.52, cy - 6, hz + 15, L * 0.56, cy + 6, hz + 20, M.dark);
    rail(m, M, L * 0.38, L * 0.6, [8, W - 9], hz + 15, 5);
    for (const y of [7, W - 9]) m.box(L * 0.38, y, hz + 15, L * 0.4, y + 2, hz + 30, M.white);
    m.box(L * 0.38, 7, hz + 28, L * 0.4, W - 7, hz + 30, M.white); m.box(L * 0.37, cy - 3, hz + 30, L * 0.41, cy + 3, hz + 32, M.dark);   // (the radar arch)
    rail(m, M, L * 0.8, L * 0.97, [4, W - 5], hz + 2, 5);
    A.seat = [L * 0.53, cy - 2, hz + 18]; A.head.push([L - 2, cy, hz + 3]); A.tail.push([1, cy - 8, hz], [1, cy + 8, hz]); A.fire.push([L * 0.5, cy, hz + 8]);
  }
  if (type === 'heron') {
    // the smuggler's: a long knife of a hull in one dark colour, a deck you could lie flat on, a slot of a cockpit behind a low
    // screen, three black engines
    const hz = 12, vinyl = m.mat({ ramp: R('#2c2e36'), k: 2 }); m.look.sheen = 0.1;
    hull(m, { hz, bow: 0.55, rise: 4, top: M.body, deck: M.body, band: M.dark, za: 8, zb: 9, low: M.black });
    m.fill((x, y) => (x > L * 0.16 && x < L * 0.46 && Math.abs(y - cy) < W / 2 - 6 ? 0 : -1), 0, 0, hz - 6, L, W, hz + 1);
    deco(m, M.dark, L * 0.16, 0, hz - 7, L * 0.46, W, hz - 5, (x, y, z, vv, side) => side === 'z');
    for (const y of [9, W - 17]) { m.box(L * 0.32, y, hz - 6, L * 0.39, y + 8, hz - 1, vinyl); m.box(L * 0.32, y, hz - 1, L * 0.34, y + 8, hz + 4, vinyl); }
    m.box(L * 0.17, 7, hz - 6, L * 0.23, W - 7, hz - 1, vinyl);
    m.box(L * 0.44, 7, hz - 4, L * 0.46, W - 7, hz + 2, M.dark);
    for (let z = hz; z < hz + 6; z++) m.box(L * 0.5 - (z - hz) * 0.9, 7, z, L * 0.5 - (z - hz) * 0.9 + 1.4, W - 7, z + 1, M.glass);
    for (const y of [cy - 11, cy, cy + 11]) { m.box(-3, y - 3.5, 5, 6, y + 3.5, 19, M.black); m.box(-3, y - 3, 17, 7, y + 3, 20, M.dark); }
    A.seat = [L * 0.36, cy + 8, hz - 2]; A.head.push([L - 3, cy, hz + 2]); A.tail.push([1, cy - 8, hz], [1, cy + 8, hz]); A.fire.push([L * 0.3, cy, hz + 4]);
  }
  if (type === 'rib') rescueBoat(m, M, A, L, W, true);   // (the rescue boat's hull without its kit: the tubes in its paint)
  if (!A.wake) A.wake = [0, cy];
  if (!A.seat) A.seat = [L * 0.4, cy, 10];
}

// The tank (H58: server tank.js; here since 12-31, seldom seen and heavy): the hull on its tracks, and the turret drawn over it at its
// own angle - a model of its own, its pivot in the middle (the barrel reaching forward, the bustle back), sat up at the hull's deck height
// paint in patches: the body's own colour, a darker and a paler of it, in slow lobes (the tank's: whatever colour it is painted)
function camo(m, hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), to = (k, w) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * k + w))).toString(16).padStart(2, '0')).join('');
  const A = m.mat({ ramp: R(hex), k: 3 }), B = m.mat({ ramp: R(to(0.62, 4)), k: 3 }), P = m.mat({ ramp: R(to(1.02, 34)), k: 3 });
  return (x, y) => { const u = Math.sin(x * 0.115 + Math.sin(y * 0.13) * 1.9) + Math.sin(y * 0.17 - x * 0.05 + 2) * 0.9; return u > 0.75 ? B : u < -0.95 ? P : A; };
}
function tankHull(m, M, L, W, hex) {
  // (12-31: road wheels in the tracks, skirts in plates, stowage, a star - and paint in patches: camo below)
  const tw = 18, C = camo(m, hex), crate = m.mat({ ramp: R('#6a5a3a'), k: 3 }), cy = W / 2;
  const cb = (x0, y0, z0, x1, y1, z1) => m.fill(C, x0, y0, z0, x1, y1, z1), cc = (cx, cy, r, z0, z1) => m.fill((x, y) => (Math.hypot(x - cx, y - cy) < r ? C(x, y) : -1), cx - r, cy - r, z0, cx + r, cy + r, z1);
  for (const y of [1, W - 1 - tw]) m.fill((x, yy, z) => (z < 15 - Math.max(0, Math.abs(x - L / 2) - (L / 2 - 14)) * 0.9 && x > 1 && x < L - 1 ? (Math.round(x) % 5 === 0 ? M.dark : M.tyre) : -1), 0, y, 0, L, y + tw, 15);
  deco(m, (x, y, z) => { const i = Math.round((x - 19) / 18.6), d = Math.hypot(x - 19 - i * 18.6, z - 6.5); return d < 2 ? M.dark : M.steel; }, 8, 0, 0, L - 8, W, 13, (x, y, z, vv, side) => side === 'y' && Math.hypot(x - 19 - Math.round((x - 19) / 18.6) * 18.6, z - 6.5) < 5.6);
  m.box(8, tw, 3, L - 8, W - tw, 14, M.dark);                                     // the belly between the tracks
  cb(4, 0, 14, L - 3, W, 18);                                               // the deck over the tracks (the fenders)
  for (const y of [0, W - 2]) for (let x = 6; x < L - 24; x += 24) cb(x, y, 11, x + 22, y + 2, 17);   // the skirts, a plate at a time
  m.fill((x, y, z) => (z < 24 - Math.max(0, x - (L - 30)) * 0.45 ? C(x, y) : -1), 8, 6, 18, L - 4, W - 6, 24);   // the upper hull, the glacis sloping to the nose
  m.box(8, 17, 24, 44, W - 17, 25, M.dark); { const g = m.mat({ ramp: R('#4a5048'), k: 2 }); for (let k = 0; k < 9; k++) m.box(10 + k * 4, 19, 25, 12 + k * 4, W - 19, 26, g); }   // the engine deck's grille
  for (const y of [8, W - 14]) { m.box(L - 6, y, 17, L - 2, y + 6, 21, M.trim); m.box(L - 3, y + 1, 18, L - 1, y + 5, 20, M.head); }     // the headlamps
  cb(L - 24, 14, 20, L - 22, W - 14, 24);                                  // the splash board across the glacis (spare links lay here: dark as the gun, they made it an L)
  cc(L - 34, cy - 14, 5, 24, 26); m.cyl('z', L - 34, cy - 14, 0, 2, 26, 27, M.dark);        // the driver's hatch
  for (const [x, y, w, h] of [[14, 1, 26, 9], [44, 1, 18, 8], [96, 1, 22, 9], [20, W - 10, 30, 9], [84, W - 9, 24, 8]]) cb(x, y, 18, x + w, y + h, 23);   // the boxes on the fenders
  m.box(56, W - 9, 18, 78, W - 2, 22, crate); for (const x of [60, 72]) m.box(x, W - 9, 22, x + 2, W - 2, 23, M.dark);
  m.box(2, cy - 16, 16, 6, cy - 4, 22, M.dark); m.box(2, cy + 4, 16, 6, cy + 16, 22, M.dark);   // the exhausts at the back
}
function tankTurret(m, M, L, W, hex) {
  const cx = L / 2, cy = W / 2, z0 = 24, C = camo(m, hex), white = m.mat({ ramp: R('#e8e4d4'), k: 3 }), roll = m.mat({ ramp: R('#8a7a54'), k: 3 });
  const cb = (x0, y0, z0, x1, y1, z1) => m.fill(C, x0, y0, z0, x1, y1, z1), cc = (cx, cy, r, z0, z1) => m.fill((x, y) => (Math.hypot(x - cx, y - cy) < r ? C(x, y) : -1), cx - r, cy - r, z0, cx + r, cy + r, z1);
  shell(m, { x0: cx - 34, x1: cx + 30, y0: cy - 27, y1: cy + 27, z0, z1: z0 + 13, r: 10, rz: 4, mat: C });
  m.box(cx - 46, cy - 19, z0 + 2, cx - 33, cy + 19, z0 + 9, M.dark); for (const y of [-19, 17]) m.box(cx - 47, cy + y, z0 + 2, cx - 33, cy + y + 2, z0 + 11, M.steel); m.box(cx - 47, cy - 19, z0 + 9, cx - 45, cy + 19, z0 + 11, M.steel);   // the bustle rack
  m.cyl('y', cx - 40, 0, z0 + 10, 3.5, cy - 16, cy - 1, roll); cb(cx - 44, cy + 1, z0 + 8, cx - 36, cy + 15, z0 + 13);                    // a bedroll and a box in it
  cc(cx - 12, cy - 12, 8, z0 + 13, z0 + 17); m.cyl('z', cx - 12, cy - 12, 0, 5.5, z0 + 17, z0 + 18, M.dark);                       // the commander's cupola
  m.box(cx - 8, cy - 13, z0 + 18, cx + 8, cy - 11, z0 + 20, M.dark); m.box(cx - 12, cy - 15, z0 + 17, cx - 4, cy - 9, z0 + 20, M.trim);           // ...and the machine gun on it
  cc(cx - 10, cy + 12, 6, z0 + 13, z0 + 15); m.cyl('z', cx - 10, cy + 12, 0, 1.6, z0 + 15, z0 + 16, M.dark);                       // the loader's hatch
  m.fill((x, y, z) => { const a = Math.atan2(y - cy, x - (cx + 12)), r = Math.hypot(x - (cx + 12), y - cy), k = ((a / (Math.PI * 2 / 5)) % 1 + 1) % 1, e = Math.abs(k - 0.5) * 2; return r < 3.4 + e * e * 5.6 ? white : -1; }, cx + 2, cy - 10, z0 + 12, cx + 22, cy + 10, z0 + 13.6);   // a star
  for (const y of [cy - 29, cy + 26]) for (let k = 0; k < 3; k++) m.box(cx + 10 + k * 5, y, z0 + 4, cx + 13 + k * 5, y + 3, z0 + 9, M.dark);        // the smoke dischargers
  cb(cx + 26, cy - 9, z0 + 2, cx + 34, cy + 9, z0 + 12); m.box(cx + 33, cy - 5, z0 + 3, cx + 38, cy + 5, z0 + 12, M.dark);                     // the mantlet
  m.box(cx + 38, cy - 2.5, z0 + 5.5, cx + 82, cy + 2.5, z0 + 9.5, M.trim); cb(cx + 58, cy - 4, z0 + 4, cx + 68, cy + 4, z0 + 11);            // the barrel and its fume extractor
  m.box(cx + 82, cy - 4, z0 + 4, cx + 90, cy + 4, z0 + 11, M.dark); m.box(cx + 85, cy - 4, z0 + 6, cx + 87, cy + 4, z0 + 9, M.steel);                // the muzzle brake
  m.box(cx - 30, cy + 20, z0 + 11, cx - 28, cy + 22, z0 + 16, M.trim);                                                                             // the radio's mount
}
addModels({
  dims: DIMS, tall: TALL, paint: PAINT, civil: ['convertible', 'lowrider', 'muscle', 'hothatch', 'jeep', 'movingvan', 'sailboat', 'pontoon', 'cabincruiser', 'rib', 'trawler', 'semi',
    'coupe', 'supercar', 'luxsedan', 'wagon', 'minivan', 'roadster', 'monster', 'camper', 'buggy'],   // (the rally car keeps its white: the colours are its livery)
  build(type, m, M, A, V, o) {
    if (BODY[type]) car(type, m, M, A, V, o);
    else if (type === 'movingvan') movingVan(m, M, A, o);
    else if (type === 'semi') semi(m, M, A);
    else if (type === 'tank' || type === 'tankturret') (type === 'tank' ? tankHull : tankTurret)(m, M, m.w, m.d, o.paint || PAINT[type]);
    else if (type === 'trailer' || type === 'boxtrailer') trailer(type, m, M, A, V);
    else if (type === 'forklift') forklift(m, M, A, o);
    else if (DIMS[type]) boat(type, m, M, A, V, o);
    else return false;
    return true;
  },
});
export const FLEET = Object.keys(DIMS).filter((k) => k !== 'tank' && k !== 'tankturret');
