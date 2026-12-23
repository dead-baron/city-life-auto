// The people under the ground, in the street's own character art (the owner, 12-19: "the player models don't use the
// actual character art it looks like the placeholder version ... in the sewers (might need to check the caves as
// well)"). The underground view (view.js) draws on a plain canvas, and drew everyone with the first renderer's figures;
// the city's are art v2's people (client/art2/game/peds.js - the same module the homes' insides draw you with). This
// makes the same figure the street would: the look adapted the same way, the pose, heading and frame chosen as the
// city's renderer chooses them (host.js _ped - the walk and run cycles, swinging a pickaxe, aiming, down, swimming, the
// flashlight in the hand, a headlamp or hard hat on the head), lit once from above in the street's hand-shaded bands,
// and drawn at the game's pixel with its feet where you stand. The dark and the lamps are the view's, over everything.
// A figure takes a few ms to make the first time: one a frame; till it's made, the last one of that person stands in.
//   createUgPeople(api) -> { draw(g, p, now) -> true when it drew p (false: the caller's old figure), frame() }
import { pedSprite, pedKey, adaptApp, pedFrame, idleFrame, loadPolish, usePolish, loadBaron, baronIn, baronPose } from '../art2/game/peds.js';
import { animalSprite, ANIMAL_FRAMES } from '../art2/game/actors.js';   // (the street's dogs and cats: a pet down here with its owner - 12-23)
import { PF } from '../../shared/constants.js';
import { WEAPONS } from '../../shared/items.js';

// a heading -> one of the 8 a figure is made at: 0 S, 1 SW, 2 W, 3 NW, 4 N, 5 NE, 6 E, 7 SE (client/render/chars.js dir8)
const D8 = [6, 7, 0, 1, 2, 3, 4, 5], dir8 = (ang) => D8[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
const LYING = new Set(['down', 'dead', 'deadF', 'deadS', 'downF', 'downB', 'crawl', 'hood']);   // (flat on the ground: main.js pedLook, host.js)
const PLASMA_I = WEAPONS.plasma ? WEAPONS.plasma.i : -1;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.47);
// the light a figure is shaded by: from above and a little to the left, as the street's noon
const LX = -0.32, LY = -0.42, LZ = 0.85;

// a figure's buffer -> a canvas, shaded in bands (the hand-shaded look of the street)
function shade(G) {
  const w = G.w, h = G.h, cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), id = g.createImageData(w, h), o = id.data, col = G.col, nrm = G.nrm, emi = G.emi;
  for (let i = 0, n = w * h; i < n; i++) {
    const j = i * 4;
    if (!col[j + 3]) continue;
    let nx = 0, ny = 0, nz = 1;
    if (nrm[j + 3]) { nx = nrm[j] / 127.5 - 1; ny = nrm[j + 1] / 127.5 - 1; nz = nrm[j + 2] / 127.5 - 1; }
    const lum = 0.62 + 0.46 * Math.max(0, nx * LX + ny * LY + nz * LZ);
    const band = Math.max(0.3, Math.round(lum * 7 + BAYER[(i % w & 3) + (((i / w) | 0) & 3) * 4] * 0.7) / 7);
    let r = col[j] * band, gg = col[j + 1] * band, b = col[j + 2] * band;
    if (emi[j + 3]) { const e = emi[j + 3] / 255; r += emi[j] * e; gg += emi[j + 1] * e; b += emi[j + 2] * e; }
    o[j] = r; o[j + 1] = gg; o[j + 2] = b; o[j + 3] = col[j + 3] > 127 ? 255 : col[j + 3] * 2;
  }
  g.putImageData(id, 0, 0);
  return { cv, ax: G.ax, ay: G.ay, w, h };
}

export function createUgPeople(api) {
  const adapted = new WeakMap(), lamped = new WeakMap(), bagged = new WeakMap(), made = new Map();
  let budget = 1, failed = 0;
  // (the polish pass the street's figures have: the same switch - host.js)
  try { if (localStorage.getItem('cla.polish') !== '0') loadPolish(new URL('../art2/peoplepolish.js', import.meta.url).href).then(() => usePolish(true), () => {}); } catch { /* off */ }
  const appOf = (p) => {
    const a = p.d.app || {};
    let A = adapted.get(a);
    if (!A) { A = adaptApp(a, p.d.ar || null); adapted.set(a, A); }
    if (p.d.mb) { let v = bagged.get(A); if (!v) { v = { ...A, back: 'moneybag' }; bagged.set(A, v); } A = v; }   // (a robbery's takings on the back)
    if (p.d.hh || p.d.fl === 2) {   // (a hard hat with its lamp, a headlamp)
      const m = lamped.get(A) || [], hard = p.d.hh ? 1 : 0;
      if (!m[hard]) { m[hard] = { ...A, hat: hard ? { kind: 'hard', color: 'yellow', lamp: 1 } : { kind: 'headband', color: '#2a2a30', lamp: 1 } }; lamped.set(A, m); }
      A = m[hard];
    }
    return A;
  };
  // the figure for this moment (as host.js _ped picks it), or null while it's still to be made
  const figure = (p, now) => {
    const L = api.pedLook(p, now), pose = L.pose;
    const d8 = dir8(p.ra + (L.turn || 0));
    const lying = !L.upright && LYING.has(pose) && !L.flying && !L.swimming;
    let ppose = L.swimming ? 'swim' : L.upright ? (pose === 'move' ? 'walk' + L.lvl : pose) : lying ? pose : pose === 'roll' ? 'roll' : 'down';
    let pf = ppose === 'idle' ? idleFrame(p.id, now) : pedFrame(ppose, L.fr);
    const phone = !!p.d.ph && (ppose === 'idle' || ppose.startsWith('walk'));
    if (p.d.ch && L.upright) { ppose = 'swing'; pf = p.d.ch === 4 ? 1 + (Math.floor(now * 14) & 1) : pedFrame('swing', Math.floor(now * 6 + p.id) % 4); }   // (felling, mining: the tool swung)
    const wpn = phone ? (p.d.ph === 2 ? 'phoneUp' : p.d.ph === 3 ? 'phoneSelfie' : 'phone') : p.d.ch ? (p.d.ch === 4 ? 'chainsaw' : p.d.ch === 5 ? 'pickaxe' : 'axe') : (p.extra | 0) || (p.d.fl === 1 ? 'flashlight' : p.d.fl === 4 ? 'lantern' : 0);
    const A = appOf(p), opt = wpn === PLASMA_I && p.d.bc ? { bc: p.d.bc } : undefined;
    if (A.founder) { const q = baronPose(false, ppose, p, now, wpn, null); if (q) { ppose = q[0]; pf = q[1]; } }   // (the Dead Baron stands as he does up top: art2/baron.js)
    const key = pedKey(A, ppose, d8, pf, wpn, opt);
    let f = made.get(key);
    if (!f && key[1] === 'F' && key[0] === '~' && !baronIn()) loadBaron(new URL('../art2/baron.js', import.meta.url).href);   // (the founder's look: its own drawing first - peds.js)
    else if (!f && budget > 0) {
      budget--;
      if (made.size > 420) made.clear();
      f = shade(pedSprite(A, ppose, d8, pf, wpn, opt));
      made.set(key, f);
    }
    return { f, L, lying };
  };
  // a pet (a dog or a cat: not the caves' bears, which keep the view's own drawing): the street's sprite for what it is
  // doing - running, walking, hopping up happy, sat once it has stood a moment (host.js _pet)
  const PETS = /^pet:(dog_|cat_|cat[A-Z]|husky|bulldog|terrier|dalmatian)/;
  const pet = (g, p, now) => {
    const sp = p.as || 0, happy = ((p.extra || 0) & 31) === 21, still = now - (p.stillSince ?? now) > 1.2;
    const pose = sp > 70 ? 'run' : sp > 12 ? 'walk' : !still || happy ? 'idle' : 'sit';
    const n = ANIMAL_FRAMES[pose] || 1, fr = Math.floor(now * (pose === 'run' ? 14 : pose === 'walk' ? 8 : pose === 'idle' ? (happy ? 12 : 3) : 1.5) + p.id) % n;
    const key = `~pet|${p.d.ar}|${pose}|${dir8(p.ra)}|${fr}`;
    let f = made.get(key);
    if (!f && budget > 0) { budget--; const G = animalSprite(p.d.ar, pose, dir8(p.ra), fr); f = shade(G); f.s = G.ap || 1; made.set(key, f); }
    f = f || p._ugFig;
    if (!f) return false;
    p._ugFig = f;
    const s = f.s || 1, x = Math.round(p.rx), y = Math.round(p.ry) - (happy && pose === 'idle' ? Math.round(Math.abs(Math.sin(now * 9 + p.id)) * 5) : 0);
    g.save(); g.imageSmoothingEnabled = false;
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(Math.round(p.rx) + 1, Math.round(p.ry) + 1, 9, 4, 0, 0, 6.283); g.fill();
    g.drawImage(f.cv, x - f.ax * s, y - f.ay * s, f.w * s, f.h * s);
    g.restore();
    return true;
  };
  return {
    frame() { budget = 1; },   // (once a frame: how many figures may be made in it)
    get made() { return made.size; },
    draw(g, p, now) {
      if (failed > 3 || !p.d || (p.flags & PF.INVEH) || p.blink === 3) return false;
      if (p.d.ar && p.d.ar.startsWith('pet:')) { if (!PETS.test(p.d.ar) || (p.flags & PF.DEAD)) return false; try { return pet(g, p, now); } catch (e) { if (!failed++) console.warn('[underground] a pet', e); return false; } }
      let q;
      try { q = figure(p, now); } catch (e) { if (!failed++) console.warn('[underground] a figure', e); return false; }
      const f = q.f || p._ugFig;   // (the last one of theirs while this one's made)
      if (!f) return false;
      p._ugFig = f;
      const L = q.L, fl = p.flags, hitK = L.hitK || 0;
      let lift = L.lift || 0;
      if (L.flying) lift = Math.sin(Math.PI * (L.flT / (p.flingDur || 1))) * 20;
      const x = Math.round(p.rx + (hitK ? Math.cos(p.hitA) * 4 * hitK : 0)), y = Math.round(p.ry + (hitK ? Math.sin(p.hitA) * 3 * hitK : 0));
      g.save();
      g.imageSmoothingEnabled = false;
      if (L.swimming) {   // (the water round them: two rings widening)
        for (let k = 0; k < 2; k++) { const ph = (now * 0.9 + k * 0.5 + p.id * 0.13) % 1; g.strokeStyle = `rgba(190,215,205,${0.4 * (1 - ph)})`; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, 10 + ph * 12, 5 + ph * 6, 0, 0, 6.283); g.stroke(); }
      } else {
        g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath();
        if (q.lying) g.ellipse(x, y + 1, 18, 8, 0, 0, 6.283); else g.ellipse(x + 1, y + 1, 9 * (1 - lift / 60), 4 * (1 - lift / 60), 0, 0, 6.283);
        g.fill();
      }
      if (fl & PF.GHOST) g.globalAlpha = 0.45 + 0.2 * Math.sin(now * 8);
      if (p.blink) g.globalAlpha *= Math.floor(now * (p.blink === 1 ? 3 : 10)) % 2 ? 0.18 : 1;   // (going indoors, spawn protection)
      if (L.swimming && (fl & PF.DEAD)) g.globalAlpha *= 0.6;
      if (p.char && (fl & PF.DEAD)) g.filter = 'brightness(0.3)';   // (burned)
      g.drawImage(f.cv, x - f.ax, y - f.ay - Math.round(lift));
      if (hitK > 0.4) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = hitK - 0.4; g.drawImage(f.cv, x - f.ax, y - f.ay - Math.round(lift)); }
      g.restore();
      return true;
    },
  };
}
