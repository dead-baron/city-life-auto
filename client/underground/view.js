// The view under the ground: down the sewers or in the cave (shared/underground.js has the layout; main.js loads this
// module the first time you go down - nothing of it loads before). While you're underground it draws the whole frame on
// the overlay canvas instead of the city renderer: the tunnels and chambers (baked into 512 px tiles of pixel art the
// first time they come into view), the water moving, the dressing (grates, pipes and ladders in the sewers; stalagmites,
// glowing mushrooms, glow worms, crystals, the den in the cave; the subway's track behind the grille at the station
// door), the people, animals and boats down there, rats and bats, dust and falling rocks, sparks off a pickaxe - and
// then the dark over all of it, lifted only round carried lights (main.js carriedLights: the flashlight and every light
// item that goes through it), the street light coming down the grates, and the glowing things.
// The caverns (World v3's Redwood Caverns, Nature-B1): timber docks out over the river with their lanterns, the rowboats,
// the cascades' white water, the creek falling in through the gallery's roof, stairs on the banks, old chests (open or
// shut: S.ugChests), the smugglers' barrels and crates, the miners' cart and shoring, gold glinting by lantern light, the
// den's moss and the sea cave's cobbles; their lanterns light the dark.
// The caves' rock, floor and water and the things in them are client/underground/caveart.js's (notes 2: the caves' own
// art; the shafts of daylight, the hung lanterns, the timbering and the finds: shared/caverns.js lightCave); the sewers'
// are still made here in the game's palette (the sewer sheets SW1-SW2 replace them).
import { undergroundOf, C, UG, UG_AMBIENT, LANTERN, SHAFT, cellAtPx, mouthsOf } from '../../shared/underground.js';
import { bakeCave, glowThing, lantern, shaftBeam, find, drip, roostBats, exitBeam, exitGround, A } from './caveart.js';
import { sewerCell, sewerKit, drawWater, drawThings, lights as sewerLights, glows as sewerGlows } from './sewerart.js';   // (the sewers' own art, 12-19)
import * as life from './sewerlife.js';   // (what there is to do down there: things to pick up, the three who live there - 12-22)
import { drainEnd } from '../../shared/caverns.js';   // (the caverns' layout, registered with it: the page doesn't carry it till you're near one)
import { TILE, K, PF } from '../../shared/constants.js';
import { VEHICLE_BY_INDEX } from '../../shared/vehicles.js';

const CH = 512, CT = CH / TILE;   // a baked tile of the underground: px, cells
const up = (t) => String(t || '').toUpperCase();
const hh = (x, y, s = 0) => { let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// the ores' colours (their glints in the rock: here and up at the quarry - main.js drawVeinsTop)
export const ORE_COL = { coal: ['#151515', '#3a3a3a'], copperOre: ['#b8642c', '#e39a5c'], ironOre: ['#8a4a32', '#c47a5a'], silverOre: ['#b9c2cf', '#f1f5fb'], goldOre: ['#c8961e', '#ffe27a'], gem: ['#8d2fb0', '#e48cff'], diamond: ['#b8f1ff', '#ffffff'] };
const SHIRTS = ['#a8433a', '#3f6fa8', '#4f8a4a', '#c08a2e', '#7a4a8a', '#4a8a86', '#b0b0a8', '#6a5040'];
const SKIN = ['#e8bf98', '#c99872', '#a8774f', '#7a5236', '#f0cfae'];

export function createUgView(S, api) { return new UgView(S, api); }

// The light in at a cave's mouth (UgView.mouthSpots): n spots from just outside the mouth (`out` px) along the passage,
// `reach` of the way to the entrance hall's middle; their radius r0 at the mouth to r1, their strength k0 there to nothing
export const MOUTH = Object.freeze({ n: 7, reach: 0.95, r0: 130, r1: 52, k0: 1, out: 14, past: 3 });
// how much light comes in (0..1 of the darkness lifted at the mouth): the day's, a little moonlight at night
export function mouthLevel(sky) { const day = sky ? 1 - Math.max(0, Math.min(1, sky.night || 0)) : 1; return 0.34 + 0.61 * day; }
// its colour: the sky's ambient light at its own hue, at full brightness ([r, g, b, alpha] - the wash fainter at night)
export function mouthTint(sky, out = [0, 0, 0, 0]) {
  const a = (sky && sky.amb) || [1, 1, 1], m = Math.max(a[0], a[1], a[2], 0.001), day = sky ? 1 - Math.max(0, Math.min(1, sky.night || 0)) : 1;
  for (let i = 0; i < 3; i++) out[i] = Math.round(Math.max(0, Math.min(1, a[i] / m)) * 255);
  out[3] = Math.round((0.08 + 0.2 * day) * 1000) / 1000;
  return out;
}

class UgView {
  constructor(S, api) {
    this.S = S; this.api = api || {};
    this.map = S.map; this.L = undergroundOf(S.map);
    this.tiles = new Map();          // key -> canvas (baked)
    this.dark = document.createElement('canvas');
    this.fxs = [];                   // sparks, chips, grit, dust: { x, y, vx, vy, z, vz, t, life, c, s }
    this.bats = [];                  // bats in the air: { x, y, vx, vy, t, life, ph }
    this.rubble = [];                // where rocks came down
    this.rats = (this.L.rats || []).map((r, i) => ({ ...r, ox: r.x, oy: r.y, u: hh(i, 3) * 120 - 60, sp: 0, flee: 0, i }));
    this.drop = 0;
    // the people in the street's own character art (ugpeople.js, 12-19) - loaded with the first frame down here; the
    // first renderer's figures till then, and for what it doesn't draw (pets)
    this.people = null;
    if (this.api.pedLook) import('./ugpeople.js').then((m) => { this.people = m.createUgPeople(this.api); }, (e) => console.warn('[underground] people', e));
    // what lies outside each way out (caveart.js: the ground the floor turns to toward it)
    for (const K2 of this.L.caves || []) { const st = (K2.chambers.find((c) => c.stone) || {}).stone; for (const E of K2.exits || []) E.ground ||= exitGround(E, S.map, st); }
  }
  dispose() { this.tiles.clear(); }

  // ---- the server's events down here ----
  onEvent(ev) {
    const now = performance.now() / 1000;
    if (ev.e === 'pick') {
      const n = ev.done ? 16 : 7;
      for (let k = 0; k < n; k++) {
        const a = Math.random() * 6.283, s = 40 + Math.random() * (ev.done ? 140 : 90);
        this.fxs.push({ x: ev.x, y: ev.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, z: 6, vz: 60 + Math.random() * 80, t: now, life: 0.35 + Math.random() * 0.4, c: k % 3 ? '#ffe9a0' : '#8a8178', s: k % 3 ? 1.5 : 2.5, spark: k % 3 !== 0 });
      }
    } else if (ev.e === 'bats') {
      const ax = ev.x - (ev.fx ?? ev.x - 1), ay = ev.y - (ev.fy ?? ev.y);
      const base = Math.atan2(ay, ax);
      for (let k = 0; k < (ev.n || 14); k++) {
        const a = base + (Math.random() - 0.5) * 2.4, s = 160 + Math.random() * 140;
        this.bats.push({ x: ev.x + (Math.random() - 0.5) * 30, y: ev.y + (Math.random() - 0.5) * 30, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: now + Math.random() * 0.4, life: 2.6 + Math.random() * 1.4, ph: Math.random() * 6 });
      }
    } else if (ev.e === 'dust') {
      this.dust = { x: ev.x, y: ev.y, until: now + (ev.s || 1.6) };
    } else if (ev.e === 'rockfall') {
      this.dust = null;
      for (let k = 0; k < 22; k++) { const a = Math.random() * 6.283, s = 30 + Math.random() * 120; this.fxs.push({ x: ev.x, y: ev.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, z: 4, vz: 30 + Math.random() * 70, t: now, life: 0.6 + Math.random() * 0.8, c: k % 2 ? '#6d6458' : '#9a8f80', s: 2 + Math.random() * 3 }); }
      this.rubble.push({ x: ev.x, y: ev.y, t: now, fall: now });
      if (this.rubble.length > 12) this.rubble.shift();
    }
  }

  // ---- baking the rock, the walkways, the water into tiles ----
  bake(cx, cy) {
    const cv = document.createElement('canvas'); cv.width = CH; cv.height = CH;
    const g = cv.getContext('2d'), L = this.L;
    const x0 = cx * CH, y0 = cy * CH;
    const cell = (tx, ty) => cellAtPx(L, (tx + 0.5) * TILE, (ty + 0.5) * TILE);
    const cave = bakeCave(this, g, cx, cy);   // (a cave's: painted whole - only its docks' planks drawn by the cell below)
    for (let j = 0; j < CT; j++) for (let i = 0; i < CT; i++) {
      const tx = cx * CT + i, ty = cy * CT + j, v = cell(tx, ty), px = i * TILE, py = j * TILE;
      const sewer = this.ugAt(tx, ty) === UG.SEWER;
      if (cave && !sewer) continue;   // (a cave's: painted whole, its docks too - caveart.js)
      if (sewer && (v !== C.ROCK || [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => cell(tx + dx, ty + dy) !== C.ROCK)) && sewerCell(g, px, py, tx, ty, v, cell)) continue;   // (the sewers' own: sewerart.js)
      if (v === C.ROCK) {
        // rock: black deep in; a face where it meets the open (brick in the sewers, rough stone in the cave)
        let open = 0;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (cell(tx + dx, ty + dy) !== C.ROCK) open++;
        g.fillStyle = '#070708'; g.fillRect(px, py, TILE, TILE);
        if (!open) continue;
        if (sewer) {
          g.fillStyle = '#4b2e22'; g.fillRect(px, py, TILE, TILE);
          g.fillStyle = '#6a4030';
          for (let r = 0; r < 4; r++) for (let b = 0; b < 3; b++) { const ox = (r % 2) * 5; g.fillRect(px + b * 11 + ox, py + r * 8 + 1, 9, 6); }
          g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(px, py + TILE - 4, TILE, 4);
        } else {
          const n = hh(tx, ty, 5);
          g.fillStyle = n < 0.5 ? '#2c2824' : '#34302b'; g.fillRect(px, py, TILE, TILE);
          g.fillStyle = '#423c35';
          for (let k = 0; k < 5; k++) g.fillRect(px + Math.floor(hh(tx, ty, 10 + k) * 28), py + Math.floor(hh(tx, ty, 20 + k) * 28), 4, 3);
          g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(px + 1, py + 1, 3, TILE - 2);
        }
      } else if (v === C.WALK || v === C.SHAFT) {
        g.fillStyle = '#4a4943'; g.fillRect(px, py, TILE, TILE);
        g.fillStyle = '#55544d'; g.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
        for (let k = 0; k < 4; k++) { g.fillStyle = hh(tx, ty, k) < 0.5 ? '#3f3e39' : '#5d5b53'; g.fillRect(px + Math.floor(hh(tx, ty, 30 + k) * 30), py + Math.floor(hh(tx, ty, 40 + k) * 30), 2, 2); }
        if (hh(tx, ty, 9) < 0.12) { g.fillStyle = 'rgba(70,90,40,.35)'; g.fillRect(px + 4, py + 6, 14, 9); }   // (slime)
      } else if (v === C.STREAM) {
        g.fillStyle = '#2c3324'; g.fillRect(px, py, TILE, TILE);
        g.fillStyle = '#37402b'; g.fillRect(px, py + 10, TILE, 12);
      } else if (v === C.FLOOR) {
        const n = hh(tx, ty, 2), cx2 = (tx + 0.5) * TILE, cy2 = (ty + 0.5) * TILE;
        const moss = this.inDisc('moss', cx2, cy2), cob = !moss && this.inDisc('cobbles', cx2, cy2);
        if (moss) {   // the den's floor: moss over the rock, old leaves
          g.fillStyle = n < 0.5 ? '#2c3a22' : '#334426'; g.fillRect(px, py, TILE, TILE);
          for (let k = 0; k < 4; k++) { g.fillStyle = hh(tx, ty, 80 + k) < 0.5 ? '#46602e' : '#5a4a2c'; g.fillRect(px + Math.floor(hh(tx, ty, 90 + k) * 28), py + Math.floor(hh(tx, ty, 95 + k) * 28), 3, 2); }
        } else if (cob) {   // the sea cave's cobbles, wet
          g.fillStyle = '#34363a'; g.fillRect(px, py, TILE, TILE);
          for (let k = 0; k < 6; k++) { const r = 2.5 + hh(tx, ty, 110 + k) * 3; g.fillStyle = hh(tx, ty, 120 + k) < 0.5 ? '#5a5c60' : '#4a4c50'; g.beginPath(); g.ellipse(px + 4 + hh(tx, ty, 130 + k) * 24, py + 4 + hh(tx, ty, 140 + k) * 24, r, r * 0.75, 0, 0, 6.283); g.fill(); }
        } else {
          g.fillStyle = n < 0.33 ? '#3a352f' : n < 0.66 ? '#403a33' : '#363129'; g.fillRect(px, py, TILE, TILE);
          for (let k = 0; k < 3; k++) { g.fillStyle = hh(tx, ty, 50 + k) < 0.5 ? '#4d463d' : '#2a2620'; g.fillRect(px + Math.floor(hh(tx, ty, 60 + k) * 28), py + Math.floor(hh(tx, ty, 70 + k) * 28), 3 + (k & 1), 2); }
        }
      } else if (v === C.RIVER) {
        g.fillStyle = '#0d1d2a'; g.fillRect(px, py, TILE, TILE);
        let edge = false;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (cell(tx + dx, ty + dy) !== C.RIVER) edge = true;
        if (edge) { g.fillStyle = '#1a3242'; g.fillRect(px, py, TILE, TILE); }
      } else if (v === C.POOL) {
        g.fillStyle = '#16303a'; g.fillRect(px, py, TILE, TILE);
        g.fillStyle = '#21414c'; g.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
      } else if (v === C.DOCK) {   // a dock's planks over the dark water
        if (this.onTrestle((tx + 0.5) * TILE, (ty + 0.5) * TILE)) continue;   // (a trestle's: its deck drawn whole - caveart.js trestle)
        if (!cave) { g.fillStyle = '#0d1d2a'; g.fillRect(px, py, TILE, TILE); }
        g.fillStyle = '#6a4a2e'; g.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
        g.fillStyle = '#4e3520'; for (let k = 0; k < 4; k++) g.fillRect(px + 1, py + 2 + k * 8, TILE - 2, 1);
        g.fillStyle = '#8a6440'; g.fillRect(px + 2, py + 3 + Math.floor(hh(tx, ty, 7) * 3) * 8, TILE - 6, 2);
      } else if (v === C.CASCADE) {   // where the river steps down: the ledge and the white water over it
        g.fillStyle = '#4e7a8a'; g.fillRect(px, py, TILE, TILE);
        g.fillStyle = '#9ec0cc'; for (let k = 0; k < 9; k++) g.fillRect(px + Math.floor(hh(tx, ty, 150 + k) * 28), py + Math.floor(hh(tx, ty, 160 + k) * 24), 3 + (k & 1) * 2, 6);
        g.fillStyle = '#e8f2f6'; for (let k = 0; k < 6; k++) g.fillRect(px + Math.floor(hh(tx, ty, 170 + k) * 29), py + Math.floor(hh(tx, ty, 180 + k) * 27), 3, 3);
      }
    }
    // the ladders' feet under the manholes
    for (const r of L.routes) for (const m of r.manholes) {
      if (m.x < x0 - 40 || m.x > x0 + CH + 40 || m.y < y0 - 40 || m.y > y0 + CH + 40) continue;
      const lx = m.x - x0, ly = m.y - y0;
      g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(lx, ly, 22, 0, 6.283); g.fill();
      g.strokeStyle = '#8a8f96'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx - 9, ly - 20); g.lineTo(lx - 9, ly + 16); g.moveTo(lx + 9, ly - 20); g.lineTo(lx + 9, ly + 16); g.stroke();
      g.lineWidth = 2; for (let k = -16; k <= 12; k += 7) { g.beginPath(); g.moveTo(lx - 9, ly + k); g.lineTo(lx + 9, ly + k); g.stroke(); }
    }
    // pipes in the sewer walls, outlets dribbling into the stream
    for (const p of L.pipes || []) {
      if (p.x < x0 - 40 || p.x > x0 + CH + 40 || p.y < y0 - 40 || p.y > y0 + CH + 40) continue;
      const lx = p.x - x0, ly = p.y - y0;
      g.fillStyle = '#5e6a5a'; g.beginPath(); g.arc(lx, ly, 9, 0, 6.283); g.fill();
      g.fillStyle = '#1b1f1a'; g.beginPath(); g.arc(lx, ly, 6, 0, 6.283); g.fill();
    }
    return cv;   // (a cave's den, its bed of leaves and bones: baked with its things - caveart.js bakeProps)
  }
  onTrestle(x, y) { for (const K2 of this.L.caves || []) for (const t of (K2.kit && K2.kit.trestles) || []) { const dx = t.x1 - t.x0, dy = t.y1 - t.y0, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - t.x0) * dx + (y - t.y0) * dy) / l2)); if (Math.hypot(t.x0 + dx * u - x, t.y0 + dy * u - y) <= t.hw + 24) return true; } return false; }
  // inside one of the caverns' discs (K.moss, K.cobbles)?
  inDisc(kind, x, y) { for (const K2 of this.L.caves || []) for (const d of K2[kind] || []) if ((x - d.x) * (x - d.x) + (y - d.y) * (y - d.y) < d.r * d.r) return true; return false; }
  inPuddle(K2, x, y) { for (const d of K2.kit.puddles) if ((x - d.x) * (x - d.x) + (y - d.y) * (y - d.y) < d.r * d.r * 0.6) return true; return false; }
  ugAt(tx, ty) { for (const R of this.L.regions) if (tx >= R.x0 && ty >= R.y0 && tx < R.x0 + R.w && ty < R.y0 + R.h) return R.ug; return 0; }
  tile(cx, cy, budget) {
    const k = cy * 4096 + cx;
    let t = this.tiles.get(k);
    if (t === undefined && budget.n > 0) { budget.n--; t = this.bake(cx, cy); this.tiles.set(k, t); if (this.tiles.size > 60) { const first = this.tiles.keys().next().value; this.tiles.delete(first); } }
    return t || null;
  }

  // ---- the frame ----
  draw(g, F, W, H, DPR) {
    const S = this.S, L = this.L, view = F.view, now = performance.now() / 1000, dt = Math.min(0.1, F.dt || 0.016);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#030304'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.imageSmoothingEnabled = false;
    const budget = { n: this.tiles.size < 4 ? 6 : 1 };   // (a cave tile is painted pixel by pixel: one a frame once the first are in)
    const tf = S.worldTf, dvx = (x) => Math.round(tf[0] * x + tf[4]), dvy = (y) => Math.round(tf[3] * y + tf[5]);
    for (let cy = Math.floor(view.y0 / CH); cy <= Math.floor(view.y1 / CH); cy++) for (let cx = Math.floor(view.x0 / CH); cx <= Math.floor(view.x1 / CH); cx++) {
      const t = this.tile(cx, cy, budget);
      if (t) { const X0 = dvx(cx * CH), Y0 = dvy(cy * CH); g.drawImage(t, X0, Y0, dvx(cx * CH + CH) - X0, dvy(cy * CH + CH) - Y0); }   // (at whole device pixels: no seams, no smoothing - the art pixels stay crisp)
    }
    g.setTransform(...S.worldTf);
    g.imageSmoothingEnabled = true;
    this.water(g, view, now);
    const sew = (S.ugLayer || 0) === UG.SEWER ? (this.kit ||= sewerKit(L)) : null, sv = sew && { x0: view.x0, y0: view.y0, x1: view.x1, y1: view.y1, me: F.meEnt ? { x: F.meEnt.rx, y: F.meEnt.ry } : null };
    if (sew) drawWater(g, sew, sv, now);
    this.dressing(g, view, now, F);
    if (sew) drawThings(g, sew, sv, now);
    const sl = sew && S.ugSew ? S.ugSew : null;
    if (sl) { for (const [w, x, y] of sl.w) if (x > view.x0 - 90 && x < view.x1 + 90 && y > view.y0 - 90 && y < view.y1 + 90) life.home(g, w, x, y, now); life.under(g, sl, view, now); }
    this.veins(g, view, now);
    this.subway(g, view, F);
    this.critters(g, view, now, dt, F);
    for (const v of F.vehs) this.vehicle(g, v);
    const peds = F.peds.filter((p) => !p.parent);
    peds.sort((a, b) => a.ry - b.ry);
    if (this.people) this.people.frame();
    for (const p of peds) if (this.people && this.people.draw(g, p, F.now ?? now)) continue; else if (this.api.drawPed) { g.save(); this.api.drawPed(p, F.now ?? now); g.restore(); } else this.ped(g, p, now);   // (the game's own characters and animals: main.js drawPed)
    if (sl && sl.k) { const k = sl.w.find((q) => q[0] === 'king'); if (k) life.over(g, sl, F.peds.find((p) => p.id !== S.myPedId && Math.hypot(p.rx - k[1], p.ry - k[2]) < 6)); }
    this.effects(g, now, dt);
    this.darkness(g, F, W, H, DPR, now);
    this.glows(g, view, now, F);
    if (S.fx && S.fx.drawTexts) { g.save(); g.setTransform(...S.worldTf); S.fx.drawTexts(g); g.restore(); }   // (what people say, over the dark: nobody's words showed down here till 12-22, in the caves either)
  }

  water(g, view, now) {
    const L = this.L, tx0 = Math.floor(view.x0 / TILE), tx1 = Math.floor(view.x1 / TILE), ty0 = Math.floor(view.y0 / TILE), ty1 = Math.floor(view.y1 / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const v = cellAtPx(L, (tx + 0.5) * TILE, (ty + 0.5) * TILE);
      if (v === C.CASCADE) {   // white water tumbling over the ledge
        const h = hh(tx, ty, 78);
        for (let k = 0; k < 6; k++) { const ph = (now * 1.8 + h + k / 6) % 1; g.fillStyle = `rgba(240,248,250,${0.8 * (1 - ph)})`; g.beginPath(); g.arc(tx * TILE + ((h * 13 + k * 7) % 28) + 2, ty * TILE + ph * TILE, 2 + ph * 3, 0, 6.283); g.fill(); }
        continue;
      }
      if (v !== C.RIVER) continue;   // (a sewer's channel: sewerart.js drawWater)
      const h = hh(tx, ty, 77), ph = (now * (v === C.RIVER ? 0.45 : 0.9) + h) % 1;
      g.fillStyle = v === C.RIVER ? 'rgba(120,170,200,.16)' : 'rgba(150,160,90,.18)';
      g.fillRect(tx * TILE + ph * TILE, ty * TILE + 6 + h * 18, 7, 2);
      g.fillRect(tx * TILE + ((ph + 0.5) % 1) * TILE, ty * TILE + 3 + ((h * 7) % 1) * 22, 5, 1.5);
    }
  }
  dressing(g, view, now, F) {
    const L = this.L, inView = (x, y, m = 60) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
    for (const gr of L.grates || []) {   // a grate up in the street: bars of light on the walkway under it
      if (!inView(gr.x, gr.y)) continue;
      g.fillStyle = 'rgba(20,20,22,.6)'; g.fillRect(gr.x - 14, gr.y - 9, 28, 18);
      g.fillStyle = 'rgba(200,190,150,.10)'; for (let k = -12; k <= 10; k += 5) g.fillRect(gr.x + k, gr.y - 8, 2, 16);
    }
    for (const p of L.pipes || []) {   // a dribble from each outlet
      if (!inView(p.x, p.y)) continue;
      const t = (now * 2 + p.x) % 1;
      g.fillStyle = 'rgba(140,150,90,.5)'; g.fillRect(p.x - p.nx * (6 + t * 16) - 1, p.y - p.ny * (6 + t * 16) - 1, 3, 3);
    }
    for (const r of L.routes) if (r.door && inView(r.door.x, r.door.y, 120)) {   // the service door into the station
      const d = r.door;
      g.fillStyle = '#3d4a42'; g.fillRect(d.x - 18, d.y - 26, 36, 40);
      g.fillStyle = '#56685c'; g.fillRect(d.x - 15, d.y - 23, 30, 34);
      g.fillStyle = '#d8c25a'; g.fillRect(d.x + 8, d.y - 6, 4, 4);
      g.fillStyle = '#1e7a46'; g.fillRect(d.x - 16, d.y - 40, 32, 11);
      g.fillStyle = '#e8f4ea'; g.font = 'bold 8px monospace'; g.textAlign = 'center'; g.fillText('METRO', d.x, d.y - 31.5);
    }
    this.network(g, view, now, F);
    if (!L.caves || !L.caves.length) return;
    // (a cave's things that don't move are baked into its tiles - caveart.js bakeProps; here only what moves: drops off the
    // stalactites, the glow-worms twinkling, the lanterns' flames)
    for (const K2 of L.caves) {
      if (K2.kit) for (const d of K2.kit.drips) if (inView(d.x, d.y, 80)) drip(g, d, now);
      for (const gl of K2.glow) if (gl.kind === 'worms' && inView(gl.x, gl.y, 120)) glowThing(g, gl, now);
    }
    const f = this.S.ugFind;   // (the find the server left lying in the light for you: [cave, x, y, item])
    if (f && inView(f[1], f[2])) find(g, f, now);
    for (const K2 of L.caves) if (K2.kind === 'cavern') this.cavern(g, K2, inView, now);
    for (const K2 of L.caves) for (const l of K2.lanterns || []) if (inView(l.x, l.y, 80)) lantern(g, l, now);   // (their flames)
    for (const r of this.rubble) {
      if (!inView(r.x, r.y)) continue;
      const k = Math.min(1, (performance.now() / 1000 - r.fall) / 0.25);
      if (k < 1) { g.fillStyle = '#7a7064'; g.beginPath(); g.arc(r.x, r.y - (1 - k) * 120, 9, 0, 6.283); g.fill(); continue; }
      g.fillStyle = '#6d6458'; for (let j = 0; j < 7; j++) g.fillRect(r.x - 14 + hh(j, r.x | 0) * 28, r.y - 9 + hh(j, r.y | 0) * 18, 5, 4);
      g.fillStyle = '#8a8070'; g.beginPath(); g.arc(r.x, r.y, 7, 0, 6.283); g.fill();
    }
  }
  // a cavern's own things (its plan's: shared/world3-caves.js)
  cavern(g, K2, inView, now) {
    const S = this.S, shut = new Set((S.ugChests || []).filter((q) => q[0] === K2.k && q[2] > 0 && (performance.now() - (S.ugVeinsAt || 0)) / 1000 < q[2]).map((q) => q[1]));
    // (its docks' posts, stairs and things are baked into the tiles: caveart.js bakeProps)
    for (const q of K2.cascades || []) {   // spray rising off the white water
      if (!inView(q.x, q.y, 140)) continue;
      for (let k = 0; k < 10; k++) { const t = (now * 0.7 + k / 10) % 1, ox = (hh(k, 3, q.x | 0) - 0.5) * q.w * 1.6, a = 0.22 * (1 - t); g.fillStyle = `rgba(220,235,240,${a})`; g.beginPath(); g.arc(q.x + ox * (-q.uy) + q.ux * (10 + t * 30), q.y + ox * q.ux + q.uy * (10 + t * 30) - t * 18, 4 + t * 8, 0, 6.283); g.fill(); }
    }
    if (K2.seep && inView(K2.seep.x, K2.seep.y, 120)) {   // the creek falling in through the roof
      const s2 = K2.seep;
      for (let k = 0; k < 8; k++) { const t = (now * 2.2 + k / 8) % 1; g.fillStyle = `rgba(190,220,235,${0.5 * (1 - t * 0.6)})`; g.fillRect(s2.x - 6 + (hh(k, 1) - 0.5) * 10, s2.y - 70 + t * 70, 2, 8); }
      g.fillStyle = 'rgba(220,235,240,.25)'; g.beginPath(); g.ellipse(s2.x, s2.y + 4, 22, 9, 0, 0, 6.283); g.fill();
    }
    for (const c of K2.chests || []) {   // old chests: shut (something in them) or open and empty
      if (!inView(c.x, c.y)) continue;
      const open = shut.has(c.i);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(c.x - 12, c.y + 4, 26, 6);
      g.fillStyle = '#5a3a20'; g.fillRect(c.x - 12, c.y - 8, 24, 14);
      g.fillStyle = '#2a2a2e'; g.fillRect(c.x - 10, c.y - 8, 2, 14); g.fillRect(c.x + 8, c.y - 8, 2, 14);
      if (open) { g.fillStyle = '#1a120a'; g.fillRect(c.x - 11, c.y - 7, 22, 5); g.fillStyle = '#6e4a2a'; g.fillRect(c.x - 12, c.y - 18, 24, 6); }
      else { g.fillStyle = '#6e4a2a'; g.fillRect(c.x - 12, c.y - 12, 24, 6); g.fillStyle = '#d8b040'; g.fillRect(c.x - 1.5, c.y - 7, 3, 4); if ((now * 0.8 + c.i) % 3 < 0.25) { g.fillStyle = 'rgba(255,240,170,.9)'; g.fillRect(c.x + 4, c.y - 11, 2, 2); } }
    }
  }
  veins(g, view, now) {
    const S = this.S, ug = S.ugLayer || 0, bare = new Map((S.ugVeins || []).map((q) => [q[0], q]));
    for (const v of this.L.veins) {
      if ((v.ug || 0) !== ug) continue;
      const st = bare.get(v.i), at = v.alts[st ? st[1] : 0] || v.alts[0];
      if (at.x < view.x0 - 40 || at.x > view.x1 + 40 || at.y < view.y0 - 40 || at.y > view.y1 + 40) continue;
      if (st && st[2] > 0 && (performance.now() - (S.ugVeinsAt || 0)) / 1000 < st[2]) continue;   // (worked out: growing back)
      drawVein(g, v.ore, at.x, at.y, now, v.i);
    }
  }
  // The sewers as a network (the plan: map.sewers - shared/sewerplan.js): where a tunnel leads, stencilled on its walkway
  // with an arrow (signs); the outfall's arch at a tunnel's end, the day coming in and the stream running out; a mine's
  // drain - its grate in the sewer's wall, and the pipe it comes out of in that mine's cave (drainEnd).
  network(g, view, now, F) {
    const L = this.L, P = this.S.map.sewers, ug = this.S.ugLayer;
    const inView = (x, y, m = 140) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
    if (ug === UG.SEWER) for (const q of (P && P.signs) || []) {
      if (!inView(q.x, q.y)) continue;
      const flip = Math.cos(q.a) < -0.01, w = q.t.length * 4.9 + 16;
      g.save(); g.translate(q.x, q.y); g.rotate(flip ? q.a + Math.PI : q.a);
      g.fillStyle = 'rgba(16,18,16,.42)'; g.fillRect(-w / 2 - 2, -6, w + 4, 12);
      g.fillStyle = 'rgba(222,200,96,.9)'; g.font = 'bold 8px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(q.t, flip ? 5 : -5, 0.5);
      const ax = (flip ? -1 : 1) * (w / 2 - 3), d = flip ? -1 : 1;   // the arrow: at the end you walk toward
      g.beginPath(); g.moveTo(ax + 3 * d, 0); g.lineTo(ax - 3 * d, -3.5); g.lineTo(ax - 3 * d, 3.5); g.closePath(); g.fill();
      g.restore();
    }
    const day = F.sky ? 1 - (F.sky.night || 0) : 1;
    for (const r of L.routes) {
      const o = r.out, c = r.cave;
      if (o && ug === UG.SEWER && inView(o.x, o.y, 200)) {
        // the arch: daylight (a little of the moon's by night) across the tunnel's end, the bars of its gate swung back
        const my = o.y + 38, k = 0.16 + 0.5 * day;
        const gr = g.createLinearGradient(0, my + 26, 0, my - 150);
        gr.addColorStop(0, `rgba(210,226,232,${k})`); gr.addColorStop(1, 'rgba(210,226,232,0)');
        g.fillStyle = gr; g.fillRect(o.x - 46, my - 150, 92, 176);
        g.fillStyle = `rgba(232,244,248,${0.35 + 0.5 * day})`; g.fillRect(o.x - 40, my + 20, 80, 6);
        g.fillStyle = '#3a3f3c'; for (let b = -44; b <= -24; b += 5) g.fillRect(o.x + b, my - 6, 2, 30);
        g.fillRect(o.x - 46, my - 8, 26, 3); g.fillRect(o.x - 46, my + 22, 26, 3);
        const t = (now * 0.9) % 1;   // (the stream running out)
        g.fillStyle = 'rgba(190,220,228,.5)'; for (let j = 0; j < 3; j++) g.fillRect(o.x - 9 + j * 7, my - 28 + ((t + j * 0.33) % 1) * 46, 3, 7);
      }
      if (c && ug === UG.SEWER && inView(c.x, c.y)) this.drainPipe(g, c.x, c.y, up(c.name));
      if (c && ug === UG.CAVE) { const e = drainEnd(L, r); if (e && inView(e.x, e.y)) this.drainPipe(g, e.x + e.nx * 26, e.y + e.ny * 26, 'SEWER'); }
    }
  }
  // a drain's end: a rusted iron pipe a person can crawl into, its grate hanging open, what it leads to on a plate
  drainPipe(g, x, y, t) {
    g.fillStyle = '#2b2622'; g.beginPath(); g.arc(x, y, 17, 0, 6.283); g.fill();
    g.strokeStyle = '#7a5236'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 17, 0, 6.283); g.stroke();
    g.strokeStyle = '#a06a40'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 19, 3.6, 5.6); g.stroke();
    g.fillStyle = '#0b0a0a'; g.beginPath(); g.arc(x, y, 12, 0, 6.283); g.fill();
    g.strokeStyle = '#5a4634'; g.lineWidth = 2; for (let b = -1; b <= 1; b++) { g.beginPath(); g.moveTo(x + 22 + b * 6, y - 14); g.lineTo(x + 22 + b * 6, y + 14); g.stroke(); }
    g.beginPath(); g.moveTo(x + 13, y - 14); g.lineTo(x + 31, y - 14); g.moveTo(x + 13, y + 14); g.lineTo(x + 31, y + 14); g.stroke();
    const w = t.length * 4.9 + 8;
    g.fillStyle = '#6a3c26'; g.fillRect(x - w / 2, y - 36, w, 11);
    g.fillStyle = '#ecdcc0'; g.font = 'bold 8px monospace'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(t, x, y - 27.5);
  }
  // the subway's track behind the grille, where a route meets a station
  subway(g, view, F) {
    const rail = this.S.map.rail;
    if (!rail) return;
    const doors = this.L.routes.filter((r) => r.door && r.door.x > view.x0 - 500 && r.door.x < view.x1 + 500 && r.door.y > view.y0 - 500 && r.door.y < view.y1 + 500);
    for (const r of doors) {
      const d = r.door, ox = d.tx - d.x, oy = d.ty - d.y, l = Math.hypot(ox, oy) || 1, ux = -Math.sin(d.a), uy = Math.cos(d.a);
      void ux; void uy;
      // a slot of tunnel beyond the door: the rails, a platform edge, the grille between
      g.save();
      g.translate(d.tx, d.ty); g.rotate(d.a);
      // (SU5-B, 2026-10-10: the platform beyond in white tile with its green band and fluorescent strips, the yellow
      // tactile edge, the track on dark ballast)
      g.fillStyle = '#0b0b0c'; g.fillRect(-260, -46, 520, 92);
      g.fillStyle = '#1a1816'; g.fillRect(-260, -24, 520, 70);
      g.fillStyle = '#3a3026'; for (let x = -256; x < 256; x += 18) g.fillRect(x, -22, 8, 44);
      g.fillStyle = '#9aa0a8'; g.fillRect(-260, -14, 520, 3); g.fillRect(-260, 11, 520, 3);
      g.fillStyle = '#2e7a5a'; g.fillRect(-260, -46, 520, 3);
      g.fillStyle = '#d6d8d2'; g.fillRect(-260, -43, 520, 11);
      g.fillStyle = '#bcc0ba'; for (let x = -256; x < 260; x += 12) g.fillRect(x, -43, 1, 11);
      g.fillStyle = '#e2b432'; g.fillRect(-260, -32, 520, 5);
      g.fillStyle = '#b08a20'; for (let x = -258; x < 260; x += 4) g.fillRect(x, -31, 1, 1), g.fillRect(x + 2, -29, 1, 1);
      g.fillStyle = '#4a4640'; g.fillRect(-260, -27, 520, 3);
      g.restore();
      // the train, when one is in (its cars are sent to whoever is near the line: the subway's own level)
      for (const c of F.cars || []) {
        if (Math.hypot(c.rx - d.tx, c.ry - d.ty) > 600) continue;
        g.save(); g.translate(c.rx, c.ry); g.rotate(c.ra);
        g.fillStyle = '#8d959c'; g.fillRect(-150, -26, 300, 52); g.fillStyle = '#6a737c'; g.fillRect(-150, -26, 300, 4); g.fillRect(-150, 22, 300, 4);   // (SU5-B: silver cars, warm-lit windows, doors)
        g.fillStyle = '#2f5aa8'; g.fillRect(-150, -16, 300, 2);
        g.fillStyle = '#f0c878'; for (let x = -130; x < 140; x += 40) g.fillRect(x, -24, 22, 7);
        g.fillStyle = '#ffe2a0'; for (const x of [-105, -25, 55]) g.fillRect(x, -26, 12, 6);   // (the doors open, warm light in them)
        g.restore();
      }
      g.strokeStyle = 'rgba(160,170,180,.5)'; g.lineWidth = 1;
      const gx = d.x + ox / l * 40, gy = d.y + oy / l * 40;
      for (let k = -40; k <= 40; k += 8) { g.beginPath(); g.moveTo(gx - oy / l * k, gy + ox / l * k - 6); g.lineTo(gx - oy / l * k, gy + ox / l * k + 6); g.stroke(); }
    }
  }
  critters(g, view, now, dt, F) {
    const me = F.meEnt, mx = me ? me.rx : -1e9, my = me ? me.ry : -1e9;
    // rats: scurrying up and down the walkway's edge; off they run when someone comes near
    for (const r of this.rats) {
      if (r.ox < view.x0 - 300 || r.ox > view.x1 + 300 || r.oy < view.y0 - 300 || r.oy > view.y1 + 300) continue;
      const near = Math.hypot(mx - r.x, my - r.y) < 90;
      if (near) r.flee = 1.2;
      r.flee = Math.max(0, r.flee - dt);
      const want = r.flee > 0 ? (r.u > 0 ? 1 : -1) * 160 : Math.sin(now * 0.7 + r.i) * 40;
      r.sp += (want - r.sp) * Math.min(1, dt * 6);
      r.u += r.sp * dt;
      if (Math.abs(r.u) > 120) { r.u = Math.sign(r.u) * 120; r.sp = -r.sp * 0.3; }
      r.x = r.ox + r.dx * r.u; r.y = r.oy + r.dy * r.u;
      const a = Math.atan2(r.dy, r.dx) + (r.sp < 0 ? Math.PI : 0);
      g.save(); g.translate(r.x, r.y); g.rotate(a);
      g.strokeStyle = '#8a6a5a'; g.lineWidth = 1; g.beginPath(); g.moveTo(-5, 0); g.quadraticCurveTo(-10, Math.sin(now * 12 + r.i) * 3, -15, 0); g.stroke();
      g.fillStyle = '#4a3d36'; g.beginPath(); g.ellipse(0, 0, 6, 3.4, 0, 0, 6.283); g.fill();
      g.fillStyle = '#5c4d44'; g.beginPath(); g.ellipse(5, 0, 2.6, 2.2, 0, 0, 6.283); g.fill();
      g.restore();
    }
    // bats: flying off from the roost, wings flapping, gone into the dark
    this.bats = this.bats.filter((b) => now - b.t < b.life);
    for (const b of this.bats) {
      if (now < b.t) continue;
      b.vx += (Math.random() - 0.5) * 600 * dt; b.vy += (Math.random() - 0.5) * 600 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      const f = Math.sin(now * 28 + b.ph) * 5;
      g.strokeStyle = '#151217'; g.lineWidth = 2; g.beginPath(); g.moveTo(b.x - 7, b.y - f); g.lineTo(b.x, b.y); g.lineTo(b.x + 7, b.y - f); g.stroke();
    }
    // a few bats asleep at each roost (dark shapes on the roof)
    if (this.S.ugLayer === UG.CAVE) for (const K2 of this.L.caves || []) for (const r of K2.roosts) {
      if (r.x < view.x0 - 60 || r.x > view.x1 + 60 || r.y < view.y0 - 60 || r.y > view.y1 + 60) continue;
      roostBats(g, r, now);
    }
  }
  vehicle(g, v) {
    const def = v.d && VEHICLE_BY_INDEX[v.d.m];
    if (!def) return;
    g.save(); g.translate(v.rx, v.ry); g.rotate(v.ra);
    const Lh = def.L / 2, Wh = def.W / 2;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(4, 4, Lh, Wh, 0, 0, 6.283); g.fill();
    if (def.oars) {   // a wooden rowboat, its oars out
      const row = Math.sin(performance.now() / 1000 * 3.2 + v.id) * 0.4 * Math.min(1, Math.hypot(v.vx || 0, v.vy || 0) / 60 + 0.15);
      g.strokeStyle = '#8a6440'; g.lineWidth = 2;
      for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(2, sd * Wh * 0.7); g.lineTo(2 - 24 * Math.sin(row), sd * (Wh + 20)); g.stroke(); }
      g.fillStyle = '#5a3c22'; g.beginPath(); g.moveTo(Lh, 0); g.quadraticCurveTo(Lh * 0.5, -Wh, -Lh * 0.3, -Wh); g.lineTo(-Lh, -Wh * 0.7); g.lineTo(-Lh, Wh * 0.7); g.lineTo(-Lh * 0.3, Wh); g.quadraticCurveTo(Lh * 0.5, Wh, Lh, 0); g.fill();
      g.fillStyle = '#3f6a7a'; g.fillRect(-Lh * 0.6, -Wh * 0.95, Lh * 1.2, 2); g.fillRect(-Lh * 0.6, Wh * 0.95 - 2, Lh * 1.2, 2);
      g.fillStyle = '#9a7046'; g.beginPath(); g.ellipse(0, 0, Lh * 0.78, Wh * 0.62, 0, 0, 6.283); g.fill();
      g.fillStyle = '#6a4a2e'; for (const x of [-Lh * 0.45, Lh * 0.1]) g.fillRect(x, -Wh * 0.6, 5, Wh * 1.2);
      g.restore();
      return;
    }
    g.fillStyle = '#e9e4d8'; g.beginPath(); g.moveTo(Lh, 0); g.quadraticCurveTo(Lh * 0.6, -Wh, -Lh * 0.2, -Wh); g.lineTo(-Lh, -Wh * 0.85); g.lineTo(-Lh, Wh * 0.85); g.lineTo(-Lh * 0.2, Wh); g.quadraticCurveTo(Lh * 0.6, Wh, Lh, 0); g.fill();
    g.fillStyle = '#3c6a7a'; g.fillRect(-Lh + 8, -Wh * 0.55, Lh * 1.3, Wh * 1.1);
    g.fillStyle = '#c9c2b2'; g.fillRect(-Lh * 0.1, -Wh * 0.7, 6, Wh * 1.4);
    g.fillStyle = '#26282c'; g.fillRect(-Lh - 8, -5, 10, 10);
    g.restore();
  }
  ped(g, p, now) {
    const x = p.rx, y = p.ry, a = p.ra || 0, dead = !!(p.flags & PF.DEAD), ar = (p.d && p.d.ar) || '';
    if (ar.startsWith('pet:')) return this.animal(g, p, ar.slice(4).split(':')[0], now);
    const h = hh(p.id, 1), shirt = p.flags & PF.BADGE ? '#1f2c4a' : SHIRTS[Math.floor(h * SHIRTS.length)], skin = SKIN[Math.floor(hh(p.id, 2) * SKIN.length)];
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(2, 5, 10, 5, 0, 0, 6.283); g.fill();
    if (dead) { g.rotate(a); g.fillStyle = shirt; g.fillRect(-11, -5, 18, 10); g.fillStyle = skin; g.beginPath(); g.arc(10, 0, 5, 0, 6.283); g.fill(); g.restore(); return; }
    g.rotate(a);
    const st = Math.sin((p.phase || 0) * Math.PI / 4) * 4;
    g.fillStyle = '#2a2a30'; g.fillRect(-3 + st, -6, 6, 4); g.fillRect(-3 - st, 2, 6, 4);   // feet
    g.fillStyle = shirt; g.beginPath(); g.ellipse(0, 0, 6, 9, 0, 0, 6.283); g.fill();
    g.fillStyle = skin; g.beginPath(); g.arc(2 - st * 0.4, -9, 2.6, 0, 6.283); g.arc(2 + st * 0.4, 9, 2.6, 0, 6.283); g.fill();   // hands
    const sw = p.pickAt !== undefined ? (this.S.loopClock - p.pickAt) / 0.42 : 9;
    if (sw < 1) {   // the pickaxe: up over the shoulder and down onto the rock
      const ang = -1.4 + sw * 2.0;
      g.save(); g.rotate(ang);
      g.strokeStyle = '#7a5532'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(2, 4); g.lineTo(20, 4); g.stroke();
      g.strokeStyle = '#a9b0b8'; g.lineWidth = 3; g.beginPath(); g.moveTo(20, -4); g.quadraticCurveTo(23, 4, 20, 12); g.stroke();
      g.restore();
    }
    g.fillStyle = skin; g.beginPath(); g.arc(1, 0, 5, 0, 6.283); g.fill();
    g.fillStyle = hh(p.id, 3) < 0.5 ? '#2a1d14' : '#5a3a22'; g.beginPath(); g.arc(-0.5, 0, 4.4, 1.6, 4.7); g.fill();
    if (p.flags & PF.BADGE) { g.fillStyle = '#16203a'; g.beginPath(); g.arc(0, 0, 5.2, 1.2, 5.1); g.fill(); }
    g.restore();
  }
  animal(g, p, kind, now) {
    const x = p.rx, y = p.ry, a = p.ra || 0, pose = (p.extra || 0) & 31, big = /bear|grizzly/.test(kind);
    g.save(); g.translate(x, y); g.rotate(a);
    const s = big ? 1 : 0.6;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(3, 5, 24 * s, 13 * s, 0, 0, 6.283); g.fill();
    const fur = kind === 'grizzly' ? '#6a4a2a' : big ? '#2a221c' : '#7a6a54';
    if (pose === 8) {   // asleep, curled up
      g.fillStyle = fur; g.beginPath(); g.ellipse(0, 0, 18 * s, 14 * s, 0, 0, 6.283); g.fill();
      g.fillStyle = '#4a3a2c'; g.beginPath(); g.arc(10 * s, 6 * s, 6 * s, 0, 6.283); g.fill();
    } else {
      const st = Math.sin(now * (pose === 4 ? 14 : 6)) * 3 * s;
      g.fillStyle = fur;
      for (const [lx, ly] of [[10, -9], [10, 9], [-10, -9], [-10, 9]]) g.fillRect((lx + (lx > 0 ? st : -st)) * s - 3, ly * s - 3, 6 * s, 6 * s);
      g.beginPath(); g.ellipse(0, 0, 20 * s, 11 * s, 0, 0, 6.283); g.fill();
      g.beginPath(); g.arc(19 * s, 0, 7 * s, 0, 6.283); g.fill();
      g.fillStyle = '#5a4a3a'; g.beginPath(); g.arc(25 * s, 0, 3 * s, 0, 6.283); g.fill();
      g.fillStyle = fur; g.beginPath(); g.arc(17 * s, -6 * s, 2.6 * s, 0, 6.283); g.arc(17 * s, 6 * s, 2.6 * s, 0, 6.283); g.fill();
    }
    g.restore();
  }
  effects(g, now, dt) {
    this.fxs = this.fxs.filter((f) => now - f.t < f.life);
    for (const f of this.fxs) {
      f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= Math.exp(-3 * dt); f.vy *= Math.exp(-3 * dt);
      f.vz -= 400 * dt; f.z = Math.max(0, f.z + f.vz * dt);
      const k = 1 - (now - f.t) / f.life;
      g.globalAlpha = Math.max(0, k);
      g.fillStyle = f.c; g.fillRect(f.x - f.s / 2, f.y - f.z - f.s / 2, f.s, f.s);
    }
    g.globalAlpha = 1;
    if (this.dust && now < this.dust.until) {   // grit trickling from a cracked roof
      const d = this.dust;
      g.fillStyle = 'rgba(170,160,140,.7)';
      for (let k = 0; k < 10; k++) { const t = (now * 1.6 + k / 10) % 1; g.fillRect(d.x + (hh(k, 5) - 0.5) * 22, d.y - 60 + t * 60, 1.5, 3); }
      g.fillStyle = 'rgba(170,160,140,.18)'; g.beginPath(); g.ellipse(d.x, d.y, 16, 7, 0, 0, 6.283); g.fill();
    }
  }
  // The dark: everything above is covered but for round the lights. On its own canvas, one pixel to the game's art pixel
  // (2 world px, on the art's own grid): black, with the lights cut out of it (destination-out), then laid over the frame
  // with no smoothing - the light's edges step with the art's pixels, and a phone fills a fifteenth of the pixels it did.
  darkness(g, F, W, H, DPR, now) {
    const S = this.S, L = this.L, cv = this.dark, view = F.view;
    const ax0 = Math.floor(view.x0 / A) * A, ay0 = Math.floor(view.y0 / A) * A, cw = Math.ceil((view.x1 - ax0) / A) + 1, chh = Math.ceil((view.y1 - ay0) / A) + 1;
    if (cv.width !== cw || cv.height !== chh) { cv.width = cw; cv.height = chh; }
    const d = cv.getContext('2d'), ug = S.ugLayer || 0;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, cv.width, cv.height);
    d.fillStyle = `rgba(2,2,5,${1 - (UG_AMBIENT[ug] || 0)})`;
    d.fillRect(0, 0, cv.width, cv.height);
    d.setTransform(1 / A, 0, 0, 1 / A, -ax0 / A, -ay0 / A);
    d.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, k, flat = 0.55) => {   // (flat: how much of it is left two thirds out - a lantern's pool is broad, a spark's tight; the middle fully lit, so the art shows)
      if (k <= 0.01) return;
      const gr = d.createRadialGradient(x, y, 0, x, y, r), k1 = Math.min(1, k);
      gr.addColorStop(0, `rgba(0,0,0,${k1})`); gr.addColorStop(0.4, `rgba(0,0,0,${k1 * (0.55 + 0.45 * flat)})`); gr.addColorStop(0.72, `rgba(0,0,0,${k1 * flat * 0.62})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = gr; d.beginPath(); d.arc(x, y, r, 0, 6.283); d.fill();
    };
    // carried lights: whatever main.js's carriedLights records (the flashlight's cone and every light item)
    const rec = this.rec || (this.rec = { list: [] });
    rec.list.length = 0;
    const R = {
      cone: (x, y, a, len, deg, c, k) => rec.list.push({ t: 'cone', x, y, a, len, deg, k }),
      beam: (x, y, a, len, w, c, k) => rec.list.push({ t: 'cone', x, y, a, len, deg: 18, k: k * 3 }),
      add: (x, y, r, c, k) => rec.list.push({ t: 'pt', x, y, r, k }),
      glow: (x, y, r, c, k) => rec.list.push({ t: 'pt', x, y, r: r * 1.6, k: k * 0.8 }),
    };
    if (this.api.carriedLights) this.api.carriedLights(R, F.peds, 1, 0);
    for (const l of rec.list) {
      if (l.t === 'pt') { hole(l.x, l.y, l.r, l.k); continue; }
      const half = ((l.deg || 60) / 2) * Math.PI / 180, gr = d.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.len);
      gr.addColorStop(0, `rgba(0,0,0,${Math.min(1, l.k)})`); gr.addColorStop(0.6, `rgba(0,0,0,${Math.min(1, l.k) * 0.7})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = gr; d.beginPath(); d.moveTo(l.x, l.y); d.arc(l.x, l.y, l.len, l.a - half, l.a + half); d.closePath(); d.fill();
      hole(l.x, l.y, 46, Math.min(1, l.k) * 0.6);   // (the spill round your feet)
    }
    // the light of a burning vehicle, muzzle flashes (S.flashes) - anything bright for a moment
    for (const f of S.flashes || []) hole(f.x, f.y, (f.r || 120) * 1.2, 0.9);
    // the street light coming down the sewer grates (the day's, or the street lamps' at night)
    const day = F.sky ? 1 - (F.sky.night || 0) : 1;
    if (ug === UG.SEWER) for (const gr of L.grates || []) hole(gr.x, gr.y, 90, 0.18 + 0.55 * day);
    if (ug === UG.SEWER && this.kit) sewerLights(this.kit, hole, view, now), S.ugSew && life.lights(S.ugSew, S.ugSew.w, hole, view, now);   // (the lamps, the fires, what glows)
    if (ug === UG.SEWER) for (const r of L.routes) if (r.out) hole(r.out.x, r.out.y + 30, 170, 0.3 + 0.65 * day);   // (the outfall's arch: the day comes in)
    // the glowing things
    if (ug === UG.CAVE) for (const K2 of L.caves || []) { for (const gl of K2.glow) hole(gl.x, gl.y, gl.r * 1.15, gl.k * (0.95 + 0.15 * Math.sin(now * 1.3 + gl.x * 0.01)), 0.7); for (const l of K2.lanterns || []) hole(l.x, l.y - 16, LANTERN.r * (l.big ? 1.25 : 1), LANTERN.k * (0.92 + 0.08 * Math.sin(now * 9 + l.x)), 0.8); }
    // the light in at a cave's mouth and down its shafts: day's, or a little moonlight
    if (ug === UG.CAVE) for (const K2 of L.caves) if (K2.kit) {   // (a lake glowing from its bed, a scene's chamber dimly lit all through: the kit's)
      for (const q of K2.kit.lakes) hole(q.x, q.y, q.r * 1.15, 0.5, 0.8);
      const f = K2.kit.fill;
      if (f) hole(f.x, f.y, f.r, 0.5, 0.85);
    }
    if (ug === UG.CAVE) { const sk = SHAFT.k * (SHAFT.moon + (1 - SHAFT.moon) * day) * 1.1; for (const K2 of L.caves) for (const s of K2.shafts || []) hole(s.x, s.y, s.r * 1.25, sk); }
    if (ug === UG.CAVE) { const lk = mouthLevel(F.sky); for (const s of this.mouthSpots()) if (s.x > F.view.x0 - s.r && s.x < F.view.x1 + s.r && s.y > F.view.y0 - s.r && s.y < F.view.y1 + s.r) hole(s.x, s.y, s.r, s.k * lk); }
    // just enough to make yourself out by
    const me = F.meEnt;
    if (me) hole(me.rx, me.ry, 64, ug === UG.SEWER ? 0.3 : 0.18);
    d.globalCompositeOperation = 'source-over';
    const tf = S.worldTf, X0 = Math.round(tf[0] * ax0 + tf[4]), Y0 = Math.round(tf[3] * ay0 + tf[5]);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(cv, X0, Y0, Math.round(tf[0] * (ax0 + cw * A) + tf[4]) - X0, Math.round(tf[3] * (ay0 + chh * A) + tf[5]) - Y0);
    g.imageSmoothingEnabled = true;
    g.setTransform(...S.worldTf);
  }
  // The daylight coming in at each cave's mouth (the owner, 2026-10-15: "have the entrance of the cave lit up with light
  // coming in from the entrance so it's easier to find"): a bright pool at the mouth, fading in along the passage up to
  // the entrance hall - worked out once per cave (MOUTH: spots along the way, each smaller and fainter than the last);
  // each frame the darkness is cut round them like any other light, as strong as the light outside (mouthLevel: the
  // day's, a little moonlight at night), and a wash of the sky's own colour laid over the first of them (warm by day,
  // gold at dusk, blue under the moon) - so from inside, the way out shows.
  mouthSpots() {
    if (this._mouth) return this._mouth;
    const out = [];
    for (const K2 of this.L.caves || []) for (const M of mouthsOf(K2)) {
      const to = (M.toward && K2.ch[M.toward]) || K2.ch.hall || M.inside, ax = M.x, ay = M.y + MOUTH.out * (M.inside.y > M.y ? -1 : 1), bx = to.x, by = to.y;
      for (let i = 0; i < MOUTH.n; i++) {
        const t = i / (MOUTH.n - 1), u = 1 - t;
        out.push({ x: ax + (bx - ax) * t * MOUTH.reach, y: ay + (by - ay) * t * MOUTH.reach, r: MOUTH.r0 + (MOUTH.r1 - MOUTH.r0) * t, k: u * u * u * (MOUTH.k0 - 0.15) + 0.15 * u, t });
      }
      // and out past the mouth: the day outside, as bright as it is (caveart.js paints the ground there and the glare)
      const dx = M.x - M.inside.x, dy = M.y - M.inside.y, l = Math.hypot(dx, dy) || 1;
      for (let i = 1; i <= MOUTH.past; i++) out.push({ x: M.x + dx / l * (MOUTH.out + 56 * i), y: M.y + dy / l * (MOUTH.out + 56 * i), r: MOUTH.r0 + 20, k: 1, t: 0, past: 1 });
    }
    return (this._mouth = out);
  }
  // the glowing things' own colour, added over the dark (soft blue-green halos); the light in at the caves' mouths
  glows(g, view, now, F) {
    const L = this.L, S = this.S;
    if ((S.ugLayer || 0) === UG.SEWER && this.kit) sewerGlows(g, this.kit, view, now), S.ugSew && life.glows(g, S.ugSew, S.ugSew.w, view, now);
    if ((S.ugLayer || 0) !== UG.CAVE || !L.caves || !L.caves.length) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const sky = F && F.sky, tint = mouthTint(sky, this._tint || (this._tint = [0, 0, 0, 0]));
    for (const s of this.mouthSpots()) {
      if (s.t > 0.5 || s.past || s.x < view.x0 - s.r || s.x > view.x1 + s.r || s.y < view.y0 - s.r || s.y > view.y1 + s.r) continue;
      const gr = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
      gr.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},${tint[3] * s.k * 0.5})`); gr.addColorStop(1, `rgba(${tint[0]},${tint[1]},${tint[2]},0)`);   // (half: the way out's own beam is caveart.js exitBeam)
      g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.283); g.fill();
    }
    const day = sky ? 1 - (sky.night || 0) : 1;
    for (const K2 of L.caves) for (const E of K2.exits || []) if (E.x > view.x0 - 300 && E.x < view.x1 + 300 && E.y > view.y0 - 300 && E.y < view.y1 + 300) exitBeam(g, E, now, mouthLevel(sky), tint);   // (the daylight in at the way out - moonlight at night)
    for (const K2 of L.caves) for (const s of K2.shafts || []) if (s.x > view.x0 - 300 && s.x < view.x1 + 300 && s.y > view.y0 - 100 && s.y < view.y1 + 400) shaftBeam(g, s, now, SHAFT.moon + (1 - SHAFT.moon) * day, tint);   // (the daylight down its shafts)
    for (const K2 of L.caves) for (const q of (K2.kit && K2.kit.lakes) || []) {   // a lake that glows teal from its bed (the kit's)
      if (q.x < view.x0 - q.r || q.x > view.x1 + q.r || q.y < view.y0 - q.r || q.y > view.y1 + q.r) continue;
      const pulse = 0.9 + 0.1 * Math.sin(now * 0.8 + q.x), gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r * 1.1);
      gr.addColorStop(0, `rgba(40,200,210,${0.2 * pulse})`); gr.addColorStop(0.6, `rgba(30,160,190,${0.1 * pulse})`); gr.addColorStop(1, 'rgba(20,120,160,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, q.r * 1.1, 0, 6.283); g.fill();
    }
    for (const K2 of L.caves) for (const l of K2.lanterns || []) {   // the lanterns' light in the water below them: a wavering streak of gold
      if (!K2.kit || l.x < view.x0 - 60 || l.x > view.x1 + 60 || l.y < view.y0 - 60 || l.y > view.y1 + 160) continue;
      for (let k = 0; k < 12; k++) {
        const y = l.y + 26 + k * 9, v = cellAtPx(L, l.x, y);
        if (v !== C.POOL && v !== C.RIVER && !this.inPuddle(K2, l.x, y)) continue;
        const w = 5 + Math.sin(now * 3 + k * 1.3 + l.x) * 2.5 - k * 0.25;
        g.fillStyle = `rgba(255,205,120,${0.6 - k * 0.04})`; g.fillRect(l.x - w, y, w * 2, 3);
      }
    }
    for (const K2 of L.caves) for (const d of (K2.kit && K2.kit.puddles) || []) {   // a puddle catching the nearest lantern: its gold glint, wavering
      if (d.x < view.x0 - 80 || d.x > view.x1 + 80 || d.y < view.y0 - 80 || d.y > view.y1 + 80) continue;
      let best = null, bd = 300;
      for (const l of K2.lanterns) { const q = Math.hypot(l.x - d.x, l.y - d.y); if (q < bd) { bd = q; best = l; } }
      const a = best ? 0.55 * (1 - bd / 300) : 0, gx = best ? d.x + (best.x - d.x) * 0.25 : d.x, gy = d.y;
      g.fillStyle = 'rgba(150,200,230,.10)'; g.beginPath(); g.ellipse(d.x, d.y, d.r * 0.7, d.r * 0.35, 0, 0, 6.283); g.fill();
      if (a > 0.02) for (let k = 0; k < 4; k++) { const w = 3 + Math.sin(now * 3 + k + d.x) * 1.5; g.fillStyle = `rgba(255,205,120,${a * (1 - k * 0.2)})`; g.fillRect(gx - w, gy - 6 + k * 5, w * 2, 2); }
    }
    for (const K2 of L.caves) for (const l of K2.lanterns || []) {   // the lanterns' warm light
      if (l.x < view.x0 - 160 || l.x > view.x1 + 160 || l.y < view.y0 - 160 || l.y > view.y1 + 160) continue;
      const R = LANTERN.r * (l.big ? 1.25 : 1), gr = g.createRadialGradient(l.x, l.y - 16, 0, l.x, l.y - 16, R), fl = 0.92 + 0.08 * Math.sin(now * 9 + l.x), kb = l.big ? 1.25 : l.exit ? 0.4 : 1;   // (a way out's pair: faint - the daylight is there already, and it washed out whoever stood in it)   // (a warm pool, flickering; the kit's bigger and warmer)
      gr.addColorStop(0, `rgba(255,190,100,${0.3 * fl * kb})`); gr.addColorStop(0.45, `rgba(255,150,70,${0.11 * fl * kb})`); gr.addColorStop(1, 'rgba(255,140,60,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(l.x, l.y - 16, R, 0, 6.283); g.fill();
    }
    for (const K2 of L.caves) for (const gl of K2.glow) {
      if (gl.x < view.x0 - gl.r || gl.x > view.x1 + gl.r || gl.y < view.y0 - gl.r || gl.y > view.y1 + gl.r) continue;
      const pulse = 0.8 + 0.2 * Math.sin(now * 1.3 + gl.x * 0.01), col = gl.kind === 'crystal' ? (gl.hue ? '80,170,255' : '150,110,255') : gl.kind === 'worms' ? '90,200,255' : '60,230,200';
      const gr = g.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, gl.r);
      gr.addColorStop(0, `rgba(${col},${(gl.kind === 'worms' ? 0.26 : 0.42) * gl.k * pulse})`);   // (the worms' fainter: a grotto of them washed the floor out) gr.addColorStop(0.4, `rgba(${col},${0.14 * gl.k * pulse})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(gl.x, gl.y, gl.r, 0, 6.283); g.fill();
    }
    g.restore();
  }
}

// An ore vein in the rock: a dark seam with glints of its ore (here, and up at the quarry - main.js).
export function drawVein(g, ore, x, y, now, i = 0) {
  const c = ORE_COL[ore] || ORE_COL.coal;
  g.fillStyle = 'rgba(20,18,16,.55)'; g.beginPath(); g.ellipse(x, y, 13, 8, 0, 0, 6.283); g.fill();
  for (let k = 0; k < 6; k++) {
    const gx = x + (hh(i, k, 11) - 0.5) * 20, gy = y + (hh(i, k, 12) - 0.5) * 12, s = 2 + hh(i, k, 13) * 3;
    g.fillStyle = k % 2 ? c[0] : c[1]; g.fillRect(gx - s / 2, gy - s / 2, s, s);
  }
  const tw = Math.sin(now * 3 + i) * 0.5 + 0.5;
  if (tw > 0.85) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x + (hh(i, 1) - 0.5) * 14, y + (hh(i, 2) - 0.5) * 8, 1.5, 1.5); }
}
export { K };
export const layout = (map) => undergroundOf(map);
