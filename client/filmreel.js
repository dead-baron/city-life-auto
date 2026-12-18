// The films, made to feel like films (the owner, 12-16: "Movies are old graphics can you update into better movie
// experiences"). Each invented film is a short picture with a story: the studio's card, the title over the opening
// shot, eight to ten shots cut together - wide shots, people walking and running, faces in close-up speaking their
// lines (subtitled), the big moment of its kind - and THE END and the credits rolling. Drawn small at the game's pixel
// (a reel of RW art pixels across, the shape of the screen it's on) and blown up sharp, letterboxed to 2.39:1, with the
// grain, the flicker and the vignette of a print. Every screen that plays films draws them through this: the Grand
// Theatre (client/cinema.js), the Starlite Drive-In (client/drivein.js), the TV at home (client/hometv.js). All of it
// is the page's: the server only says which film and how far in (server/systems/cinema.js, hometv.js, drivein).
//   reel(g, x, y, w, h, t, f, len) - one frame of film f, t seconds into its len, in the screen's rect; returns the
//   colour its light throws on the room ([r, g, b]).

const RW = 192;                                   // (the reel's width in art pixels, whatever the screen's size)
const SCOPE = 2.39;                               // (the picture's shape: the bars take the rest)
const IDENT = 2.6, TITLE = 4.6, OUTRO = 7.5;      // (the studio's card, the title's hold over the first shot, THE END + the credits)

let buf = null, bg = null;
const surface = (w, h) => {
  if (!buf || buf.width !== w || buf.height !== h) {
    buf = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    bg = buf.getContext('2d');
  }
  return bg;
};

// ---- small things -------------------------------------------------------------------------------------------------
const hash = (n) => { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
const sid = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, k) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * k));
const dark = (a, k) => mix(a, '#000000', k), pale = (a, k) => mix(a, '#ffffff', k);
const R = (b, x, y, w, h, c) => { b.fillStyle = c; b.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (u) => u * u * (3 - 2 * u);
// a filled ellipse in whole pixels (rows), as the art draws round things
function ell(b, cx, cy, rx, ry, c) {
  b.fillStyle = c;
  for (let dy = -ry; dy <= ry; dy++) { const k = 1 - (dy / (ry + 0.5)) ** 2; if (k <= 0) continue; const hw = Math.round(rx * Math.sqrt(k)); b.fillRect(Math.round(cx - hw), Math.round(cy + dy), hw * 2 + 1, 1); }
}
// a sky in bands, dithered where they meet
function sky(b, W, H, top, bot, to = 1) {
  const n = 7, hh = H * to;
  for (let k = 0; k < n; k++) {
    const c = mix(top, bot, k / (n - 1)), y0 = Math.floor(hh * k / n), y1 = Math.floor(hh * (k + 1) / n);
    R(b, 0, y0, W, y1 - y0 + 1, c);
    if (k) { b.fillStyle = mix(top, bot, (k - 1) / (n - 1)); for (let x = (k & 1); x < W; x += 2) b.fillRect(x, y0, 1, 1); }
  }
}
function stars(b, W, H, n, seed, t, c = '#dfe6ff') {
  for (let k = 0; k < n; k++) { const tw = (Math.sin(t * 2 + k * 1.7) + 1) / 2; b.fillStyle = tw > 0.25 ? c : dark(c, 0.5); b.fillRect(Math.floor(hash(seed + k) * W), Math.floor(hash(seed + k * 7 + 3) * H), 1, 1); }
}
function moon(b, x, y, r, c = '#f4f0dc') { ell(b, x, y, r, r, c); ell(b, x - r * 0.3, y - r * 0.2, r * 0.25, r * 0.25, dark(c, 0.12)); ell(b, x + r * 0.35, y + r * 0.3, r * 0.18, r * 0.18, dark(c, 0.12)); }
// a row of buildings, scrolling with the camera at par of its speed; lit windows
function skyline(b, W, base, cam, par, seed, c, win, minH, maxH, wide = 14) {
  const off = cam * par, span = W + 80;
  for (let k = 0; k < 40; k++) {
    const bw = Math.round(wide * (0.7 + hash(seed + k) * 0.8)), bh = Math.round(minH + hash(seed + k * 5) * (maxH - minH));
    const bx = ((k * (wide + 2) - off) % span + span) % span - 40;
    if (bx > W) continue;
    R(b, bx, base - bh, bw, bh, c);
    if (win) for (let wy = base - bh + 3; wy < base - 3; wy += 4) for (let wx = bx + 2; wx < bx + bw - 2; wx += 3) if (hash(seed + k * 131 + wx * 7 + wy * 13) > 0.55) R(b, wx, wy, 1, 2, win);
  }
}
function hills(b, W, base, amp, cam, par, seed, c) {
  b.fillStyle = c;
  for (let x = 0; x < W; x++) { const u = (x + cam * par) * 0.03; const hy = base - amp * (0.5 + 0.3 * Math.sin(u + seed) + 0.2 * Math.sin(u * 2.3 + seed * 2)); b.fillRect(x, Math.round(hy), 1, b.canvas.height); }
}
function water(b, W, y0, H, c, t, cam = 0) {
  R(b, 0, y0, W, H - y0, c);
  for (let k = 0; k < 18; k++) { const wy = y0 + 2 + Math.floor(hash(k * 3) * (H - y0 - 2)), wx = ((hash(k) * W * 2 - cam * 0.8 + t * (6 + k % 4)) % (W + 20) + W + 20) % (W + 20) - 10; R(b, wx, wy, 3 + (k % 4), 1, pale(c, 0.35)); }
}
function rain(b, W, H, t, c = 'rgba(200,215,255,.45)') { b.fillStyle = c; for (let k = 0; k < 60; k++) { const x = (hash(k) * W + t * 40) % W, y = (hash(k * 7) * H + t * 160) % H; b.fillRect(Math.floor(x), Math.floor(y), 1, 3); } }
function fog(b, W, H, y, c, a) { b.globalAlpha = a; R(b, 0, y, W, H - y, c); b.globalAlpha = 1; }
function tree(b, x, base, s, trunk, leaf) { R(b, x - 1, base - s, 2, s, trunk); ell(b, x, base - s, s * 0.45, s * 0.35, leaf); }
function palm(b, x, base, s, trunk, leaf, t) { for (let k = 0; k < s; k++) R(b, x + Math.round(Math.sin(k * 0.12) * 2), base - k, 2, 1, trunk); const tx = x + Math.round(Math.sin(s * 0.12) * 2), ty = base - s; for (let a = 0; a < 5; a++) { const an = -2.6 + a * 0.55 + Math.sin(t + a) * 0.06; for (let k = 0; k < s * 0.45; k++) R(b, tx + Math.cos(an) * k, ty + Math.sin(an) * k * 0.6 + k * k * 0.02, 1, 1, leaf); } }

// ---- people -------------------------------------------------------------------------------------------------------
// a whole figure, feet at (x, y), H art pixels tall. o: skin, hair, top, bottom, hat, coat; ph: the walk's phase (0 still);
// dir: 1 facing right, -1 left; pose: 'stand' | 'walk' | 'run' | 'point' | 'fight' | 'swim' | 'sit'
function person(b, x, y, H, o, ph = 0, dir = 1, pose = 'stand') {
  x = Math.round(x); y = Math.round(y);
  const hh = Math.max(2, Math.round(H * 0.22)), bh = Math.max(2, Math.round(H * 0.38)), lh = H - hh - bh, w = Math.max(3, Math.round(H * 0.3));
  const run = pose === 'run', sw = pose === 'walk' || run ? Math.round(Math.sin(ph) * (run ? 0.3 : 0.18) * H) : 0;
  const by = y - lh - bh, hx = x - Math.floor(w / 2);
  if (pose === 'sit') { R(b, hx, y - lh * 0.5, w, Math.ceil(lh * 0.5), o.bottom); R(b, hx + (dir > 0 ? w - 1 : -lh * 0.6), y - lh * 0.5, lh * 0.6 + 1, 2, o.bottom); }
  else if (pose === 'swim') { R(b, x - H * 0.5, y - 3, H * 0.6, 3, o.top); R(b, x + (dir > 0 ? H * 0.1 : -H * 0.5), y - 4, H * 0.22, 4, o.skin); return; }
  else {
    const lw = Math.max(1, Math.floor(w / 2) - (w > 4 ? 0 : 0));
    R(b, hx + sw * (dir > 0 ? 1 : -1) * 0.5, y - lh, lw, lh, o.bottom); R(b, hx + w - lw - sw * (dir > 0 ? 1 : -1) * 0.5, y - lh, lw, lh, dark(o.bottom, 0.2));
    if (H >= 12) { R(b, hx + sw * dir * 0.5 - (dir < 0 ? 1 : 0), y - 1, lw + 1, 1, '#141014'); R(b, hx + w - lw - sw * dir * 0.5, y - 1, lw + 1, 1, '#141014'); }
  }
  const sy = pose === 'sit' ? y - lh * 0.5 - bh : by;
  R(b, hx, sy, w, bh, o.top);
  if (o.coat) R(b, hx - 1, sy + 1, w + 2, bh + Math.round(lh * 0.5), o.top);
  // the arms: swinging, pointing, a fist up
  const aw = Math.max(1, Math.round(w * 0.3)), ah = Math.round(bh * 0.9);
  if (pose === 'point') { R(b, dir > 0 ? hx + w : hx - Math.round(H * 0.35), sy + 1, Math.round(H * 0.35), aw, o.top); R(b, dir > 0 ? hx + w + Math.round(H * 0.35) : hx - Math.round(H * 0.35) - 1, sy + 1, 1, aw, o.skin); }
  else if (pose === 'fight') { const jab = Math.sin(ph * 2) > 0 ? Math.round(H * 0.3) : Math.round(H * 0.12); R(b, dir > 0 ? hx + w : hx - jab, sy + 1, jab, aw, o.top); R(b, dir > 0 ? hx + w + jab : hx - jab - 2, sy, 2, aw + 1, o.skin); }
  else { R(b, hx - aw, sy + 1 - sw * 0.2, aw, ah, dark(o.top, 0.15)); R(b, hx + w, sy + 1 + sw * 0.2, aw, ah, dark(o.top, 0.15)); if (H >= 14) { R(b, hx - aw, sy + ah - sw * 0.2, aw, 1, o.skin); R(b, hx + w, sy + ah + sw * 0.2, aw, 1, o.skin); } }
  // the head
  const hy = sy - hh, hw = Math.max(2, w - 1), hxx = x - Math.floor(hw / 2);
  R(b, hxx, hy, hw, hh, o.skin);
  R(b, hxx, hy, hw, Math.max(1, Math.round(hh * 0.35)), o.hair); R(b, dir > 0 ? hxx : hxx + hw - 1, hy, 1, Math.round(hh * 0.8), o.hair);
  if (H >= 14) R(b, dir > 0 ? hxx + hw - 2 : hxx + 1, hy + Math.round(hh * 0.5), 1, 1, '#120e10');
  hat(b, hxx, hy, hw, hh, o, dir);
}
function hat(b, x, y, w, h, o, dir) {
  const c = o.hatC || '#1a1414';
  if (o.hat === 'fedora') { R(b, x - 1, y, w + 2, 1, c); R(b, x, y - Math.max(1, Math.round(h * 0.4)), w, Math.max(1, Math.round(h * 0.4)), c); }
  else if (o.hat === 'cowboy') { R(b, x - 2, y, w + 4, 1, c); R(b, x, y - Math.max(1, Math.round(h * 0.45)), w, Math.max(1, Math.round(h * 0.45)), c); }
  else if (o.hat === 'pirate') { R(b, x - 1, y - 1, w + 2, 2, c); R(b, x + Math.floor(w / 2) - 1, y - Math.round(h * 0.5), 2, Math.round(h * 0.5), c); }
  else if (o.hat === 'helmet') { R(b, x - 1, y - 1, w + 2, Math.round(h * 0.75), c); R(b, dir > 0 ? x + Math.floor(w / 2) : x - 1, y + Math.round(h * 0.25), Math.ceil(w / 2) + 1, Math.max(1, Math.round(h * 0.3)), o.visor || '#9ad8ff'); }
  else if (o.hat === 'bowl') { ell(b, x + w / 2, y + h * 0.5, w * 0.9, h * 0.9, 'rgba(190,230,255,.35)'); }
  else if (o.hat === 'band') { R(b, x, y + Math.round(h * 0.3), w, 1, c); R(b, dir > 0 ? x - 2 : x + w, y + Math.round(h * 0.3), 2, 1, c); }
}
// a face in close-up, its chin at (cx, cy + r): the shoulders under it, eyes that blink, a mouth that speaks
function face(b, cx, cy, r, o, t, talk, dir = 1) {
  cx = Math.round(cx); cy = Math.round(cy);
  const sh = Math.round(r * 2.6);
  ell(b, cx, cy + r * 2.25, sh * 0.55, r * 0.9, o.top);                         // (the shoulders)
  if (o.coat) { R(b, cx - 2, cy + r * 1.3, 4, r, pale(o.top, 0.15)); }
  R(b, cx - Math.round(r * 0.3), cy + r * 0.7, Math.round(r * 0.6), r * 0.7, dark(o.skin, 0.15)); // (the neck)
  ell(b, cx, cy, Math.round(r * 0.78), r, o.skin);                              // (the head)
  ell(b, cx + dir * r * 0.25, cy + r * 0.15, Math.round(r * 0.45), Math.round(r * 0.7), pale(o.skin, 0.08));
  // the hair over the top and down the back
  b.fillStyle = o.hair;
  for (let dy = -r; dy < -r * 0.35; dy++) { const k = 1 - (dy / (r + 0.5)) ** 2; const hw = Math.round(r * 0.8 * Math.sqrt(Math.max(0, k))); b.fillRect(cx - hw, cy + dy, hw * 2 + 1, 1); }
  if (o.long) { R(b, cx - r * 0.86, cy - r * 0.5, Math.round(r * 0.26), r * 1.5, o.hair); R(b, cx + r * 0.6, cy - r * 0.5, Math.round(r * 0.26), r * 1.5, o.hair); }
  else R(b, dir > 0 ? cx - r * 0.74 : cx + r * 0.56, cy - r * 0.5, Math.max(1, Math.round(r * 0.18)), r * 0.45, o.hair);   // (a sideburn)
  // eyes, brows, nose, mouth
  const ex = Math.round(r * 0.3), ey = cy - Math.round(r * 0.08), blink = (t % 3.7) < 0.12, ew = Math.max(1, Math.round(r * 0.16));
  for (const s of [-1, 1]) {
    const px = cx + s * ex + dir * Math.round(r * 0.08);
    R(b, px - ew, ey - Math.round(r * 0.22), ew * 2 + 1, 1, dark(o.hair, 0.2));
    if (blink) R(b, px - ew, ey, ew * 2 + 1, 1, dark(o.skin, 0.35));
    else { R(b, px - ew, ey - 1, ew * 2 + 1, 2, '#f4f0ea'); R(b, px - 1 + dir, ey - 1, 2, 2, o.eye || '#2a1a12'); }
  }
  R(b, cx + dir * Math.round(r * 0.12), cy + Math.round(r * 0.08), Math.max(1, Math.round(r * 0.1)), Math.round(r * 0.25), dark(o.skin, 0.18));
  const open = talk ? Math.max(0, Math.round((Math.sin(t * 13) * 0.5 + Math.sin(t * 7.3) * 0.5 + 0.4) * r * 0.16)) : 0;
  R(b, cx - Math.round(r * 0.22) + dir, cy + Math.round(r * 0.48), Math.round(r * 0.44), 1 + open, open ? '#3a1414' : dark(o.skin, 0.3));
  if (o.beard) for (let dy = Math.round(r * 0.4); dy < r; dy++) R(b, cx - r * 0.55 + (dy - r * 0.4) * 0.4, cy + dy, r * 1.1 - (dy - r * 0.4) * 0.8, 1, o.hair);
  // the hat, big
  const c = o.hatC || '#1a1414';
  if (o.hat === 'fedora') { R(b, cx - r * 1.15, cy - r * 0.7, r * 2.3, Math.max(2, r * 0.15), c); R(b, cx - r * 0.7, cy - r * 1.35, r * 1.4, r * 0.68, c); R(b, cx - r * 0.7, cy - r * 0.85, r * 1.4, Math.max(1, r * 0.1), o.band || '#6a2a2a'); }
  else if (o.hat === 'cowboy') { R(b, cx - r * 1.4, cy - r * 0.72, r * 2.8, Math.max(2, r * 0.14), c); R(b, cx - r * 0.66, cy - r * 1.4, r * 1.32, r * 0.72, c); }
  else if (o.hat === 'pirate') { R(b, cx - r * 1.1, cy - r * 0.85, r * 2.2, r * 0.3, c); ell(b, cx, cy - r * 1.05, r * 0.8, r * 0.4, c); R(b, cx - 2, cy - r * 1.15, 4, 3, '#f4f0ea'); }
  else if (o.hat === 'helmet') { b.globalAlpha = 0.9; ell(b, cx, cy - r * 0.15, r * 1.05, r * 1.2, o.hatC || '#e8e8ee'); b.globalAlpha = 1; ell(b, cx + dir * 2, cy, r * 0.7, r * 0.62, o.visor || 'rgba(120,200,255,.55)'); }
  else if (o.hat === 'bowl') { b.globalAlpha = 0.25; ell(b, cx, cy - r * 0.1, r * 1.25, r * 1.3, '#cfefff'); b.globalAlpha = 1; R(b, cx + r * 0.5, cy - r * 0.9, 2, 3, '#ffffff'); }
  else if (o.hat === 'band') { R(b, cx - r * 0.8, cy - r * 0.55, r * 1.6, Math.max(2, r * 0.16), c); R(b, cx - dir * r * 0.9, cy - r * 0.55, Math.max(2, r * 0.25), r * 0.5, c); }
}
// a car side-on: its bottom at y, facing dir; len in art pixels
function car(b, x, y, len, c, dir, t, lights = true) {
  x = Math.round(x); y = Math.round(y);
  const h = Math.round(len * 0.28);
  R(b, x - len / 2, y - h, len, h * 0.6, c); R(b, x - len * 0.22 + dir * len * 0.04, y - h * 1.5, len * 0.45, h * 0.55, dark(c, 0.1));
  R(b, x - len * 0.18 + dir * len * 0.04, y - h * 1.38, len * 0.37, h * 0.35, '#9fc0d8');
  for (const s of [-0.3, 0.3]) { ell(b, x + s * len, y - 1, Math.max(1, h * 0.3), Math.max(1, h * 0.3), '#101014'); }
  if (lights) { R(b, x + dir * len / 2 - (dir > 0 ? 1 : 0), y - h * 0.9, 1, 2, '#fff3c0'); R(b, x - dir * len / 2 - (dir > 0 ? 0 : 1), y - h * 0.9, 1, 2, '#ff3a3a'); }
}

// ---- the films' worlds ------------------------------------------------------------------------------------------------
// each set paints the shot's world at the camera's pan cam (art pixels); returns where its ground is and its light
const SETS = {
  city(b, W, H, cam, t, P) {
    sky(b, W, H, '#06081a', P.sky, 0.75); stars(b, W, H * 0.4, 18, 3, t); moon(b, W * 0.8 - cam * 0.02, H * 0.18, 5);
    skyline(b, W, H * 0.7, cam, 0.2, 11, '#0b0e22', dark(P.lit, 0.3), 14, 38, 16);
    skyline(b, W, H * 0.72, cam, 0.5, 29, '#05060f', P.lit, 10, 30, 12);
    R(b, 0, H * 0.72, W, H, '#0c0d16'); for (let x = -((cam * 1.2) % 16); x < W; x += 16) R(b, x, H * 0.86, 7, 1, '#e8d27a');
    return { g: H * 0.95, light: P.lit };
  },
  harbor(b, W, H, cam, t, P) {
    sky(b, W, H, '#060816', P.sky, 0.6); stars(b, W, H * 0.4, 14, 5, t);
    skyline(b, W, H * 0.52, cam, 0.15, 41, '#090b1c', P.lit, 12, 34, 14);
    water(b, W, Math.round(H * 0.52), H, '#0a1430', t, cam);
    for (let k = 0; k < 6; k++) { const lx = ((k * 37 - cam * 0.15) % (W + 40) + W + 40) % (W + 40) - 20; b.globalAlpha = 0.5; R(b, lx, H * 0.55, 2, H * 0.3, P.lit); b.globalAlpha = 1; }
    R(b, 0, H * 0.82, W, H, '#1a1a22'); for (let x = -((cam) % 24); x < W; x += 24) R(b, x, H * 0.78, 2, 6, '#2a2a34');
    return { g: H * 0.95, light: P.lit };
  },
  coast(b, W, H, cam, t, P) {
    sky(b, W, H, '#0a1222', P.sky, 0.7);
    const fl = Math.sin(t * 7) > 0.97;   // (lightning)
    if (fl) R(b, 0, 0, W, H * 0.7, '#9aa8c8');
    for (let k = 0; k < 5; k++) { b.globalAlpha = 0.35; ell(b, ((k * 60 - t * 6 - cam * 0.1) % (W + 80) + W + 80) % (W + 80) - 40, H * 0.15 + k * 3, 30, 6, '#26324a'); b.globalAlpha = 1; }
    water(b, W, Math.round(H * 0.62), H, '#10243a', t * 2, cam);
    const lx = W * 0.62 - cam * 0.3, base = H * 0.66;
    ell(b, lx, base + 4, 22, 6, '#14181e');
    R(b, lx - 4, base - 30, 8, 30, '#e8e8f0'); R(b, lx - 4, base - 22, 8, 4, P.acc); R(b, lx - 4, base - 10, 8, 4, P.acc);
    R(b, lx - 5, base - 36, 10, 6, '#20242c'); R(b, lx - 3, base - 35, 6, 4, P.lit);
    const a = Math.sin(t * 1.3); b.globalAlpha = 0.3; b.fillStyle = P.lit; b.beginPath(); b.moveTo(lx, base - 33); b.lineTo(lx + a * W, base - 46); b.lineTo(lx + a * W, base - 20); b.closePath(); b.fill(); b.globalAlpha = 1;
    rain(b, W, H, t);
    return { g: H * 0.98, light: fl ? '#c8d8ff' : (a > 0.6 ? P.lit : '#3a5a8a') };
  },
  space(b, W, H, cam, t, P) {
    R(b, 0, 0, W, H, '#05040c'); stars(b, W, H, 60, 9, t); stars(b, W, H, 12, 77, t, P.acc);
    const px = W * 0.7 - cam * 0.1, py = H * 0.38;
    ell(b, px, py, 20, 20, P.lit); ell(b, px + 6, py + 4, 15, 15, dark(P.lit, 0.25)); for (let k = -22; k < 22; k += 7) R(b, px - 20, py + k * 0.2 + Math.sin(k) * 2, 40, 1, dark(P.lit, 0.4));
    b.strokeStyle = P.acc; b.lineWidth = 1; b.beginPath(); b.ellipse(px, py, 34, 7, -0.25, 0, Math.PI * 2); b.stroke();
    R(b, 0, H * 0.82, W, H, '#2a2440'); for (let k = 0; k < 9; k++) ell(b, ((k * 31 - cam) % (W + 30) + W + 30) % (W + 30) - 15, H * 0.86, 5, 2, '#1c1830');
    return { g: H * 0.84, light: P.lit };
  },
  diner(b, W, H, cam, t, P) {
    R(b, 0, 0, W, H, '#1c0e16'); R(b, W * 0.12, H * 0.1, W * 0.76, H * 0.45, '#0a0a1e'); stars(b, W, H * 0.5, 10, 13, t);
    moon(b, W * 0.7 - cam * 0.05, H * 0.24, 4);
    for (let k = 0; k < 4; k++) R(b, W * 0.12 + k * W * 0.19, H * 0.1, 2, H * 0.45, '#3a2a30');
    R(b, W * 0.1, H * 0.08, W * 0.8, 2, P.acc); b.globalAlpha = 0.6 + Math.sin(t * 5) * 0.1; R(b, W * 0.3, H * 0.02, W * 0.4, 4, P.lit); b.globalAlpha = 1;
    R(b, 0, H * 0.6, W, H * 0.06, '#c8c0b0'); R(b, 0, H * 0.66, W, H, '#5a1a24');
    for (let x = 0; x < W; x += 8) R(b, x, H * 0.92, 4, H, (x / 8) % 2 ? '#e8e2d8' : '#1a1418');
    R(b, W * 0.46, H * 0.54, 3, 5, '#e8e2d0'); R(b, W * 0.54, H * 0.55, 4, 4, '#a0522d');
    return { g: H * 0.7, light: P.acc };
  },
  vault(b, W, H, cam, t, P) {
    R(b, 0, 0, W, H, '#0c1018'); for (let x = -(cam * 0.5 % 20); x < W; x += 20) R(b, x, 0, 1, H, '#141a26');
    const vx = W * 0.55 - cam * 0.4; ell(b, vx, H * 0.45, 26, 26, '#4a5262'); ell(b, vx, H * 0.45, 20, 20, '#626c80'); ell(b, vx, H * 0.45, 5, 5, '#2a303c');
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + t * 0.2; R(b, vx + Math.cos(a) * 11, H * 0.45 + Math.sin(a) * 11, 2, 2, '#c8ccd6'); }
    b.globalAlpha = 0.8; for (let k = 0; k < 4; k++) { const ly = H * (0.3 + k * 0.15) + Math.sin(t + k) * 4; R(b, 0, ly, W, 1, P.lit); } b.globalAlpha = 1;
    R(b, 0, H * 0.82, W, H, '#1a1e28');
    return { g: H * 0.95, light: P.lit };
  },
  rooftop(b, W, H, cam, t, P) {
    sky(b, W, H, '#2a0c1c', P.lit, 0.7); ell(b, W * 0.3 - cam * 0.03, H * 0.6, 14, 14, '#ffd8a0');
    skyline(b, W, H * 0.7, cam, 0.25, 53, '#24101a', '#ffb04a', 10, 30, 18);
    R(b, 0, H * 0.72, W, H, '#1a0c12'); R(b, 0, H * 0.72, W, 2, '#3a1a24');
    b.strokeStyle = '#1a0a10'; b.beginPath(); b.moveTo(0, H * 0.2); b.quadraticCurveTo(W / 2, H * 0.32, W, H * 0.18); b.stroke();
    for (let k = 0; k < 9; k++) { const lx = ((k * 24 - cam * 0.6) % (W + 24) + W + 24) % (W + 24) - 12, ly = H * 0.2 + Math.sin((lx / W) * Math.PI) * H * 0.11; R(b, lx - 2, ly, 4, 5, P.acc); R(b, lx - 1, ly + 1, 2, 3, '#ffe08a'); }
    return { g: H * 0.95, light: '#ffb04a' };
  },
  deep(b, W, H, cam, t, P) {
    sky(b, W, H, '#0a4a6a', '#020c16', 1);
    for (let k = 0; k < 5; k++) { b.globalAlpha = 0.08; b.fillStyle = '#bff'; b.beginPath(); const x = W * (0.1 + k * 0.2) - cam * 0.1; b.moveTo(x, 0); b.lineTo(x + 10, 0); b.lineTo(x + 30, H); b.lineTo(x + 18, H); b.fill(); b.globalAlpha = 1; }
    for (let k = 0; k < 14; k++) { const by = (H - ((t * 10 + hash(k) * H) % H)), bx = hash(k * 3) * W + Math.sin(t + k) * 2; R(b, bx, by, 1, 1, '#9ee8ff'); }
    hills(b, W, H * 0.92, H * 0.15, cam, 0.6, 4, '#06141c');
    for (let k = 0; k < 7; k++) { const kx = ((k * 30 - cam * 0.6) % (W + 30) + W + 30) % (W + 30) - 15; for (let j = 0; j < 12; j++) R(b, kx + Math.sin(t * 1.5 + j * 0.4 + k) * 2, H * 0.92 - j * 2, 1, 2, '#1a6a4a'); }
    return { g: H * 0.95, light: '#3aa0c0' };
  },
  track(b, W, H, cam, t, P) {
    sky(b, W, H, '#4a90e0', P.sky, 0.5); for (let k = 0; k < 4; k++) ell(b, ((k * 70 - cam * 0.05 - t * 2) % (W + 60) + W + 60) % (W + 60) - 30, H * 0.12 + k * 4, 14, 3, '#f4f8ff');
    R(b, 0, H * 0.4, W, H * 0.18, '#3a3f4a'); for (let x = -(cam * 0.4 % 6); x < W; x += 3) R(b, x, H * 0.42, 1, H * 0.12, ['#e8262b', '#ffd23a', '#2a7ae0', '#f4f4f4'][Math.floor(hash(Math.floor(x + cam * 0.4)) * 4)]);
    R(b, 0, H * 0.58, W, H * 0.04, '#e8e8e8'); R(b, 0, H * 0.62, W, H, '#2a2c30');
    for (let x = -(cam % 20); x < W; x += 20) { R(b, x, H * 0.58, 10, H * 0.04, '#e8262b'); R(b, x, H * 0.8, 10, 1, '#f4f4f4'); }
    return { g: H * 0.98, light: '#ffffff' };
  },
  manor(b, W, H, cam, t, P) {
    sky(b, W, H, '#0a0820', P.sky, 0.8); stars(b, W, H * 0.5, 10, 17, t); moon(b, W * 0.22 - cam * 0.03, H * 0.2, 8, '#dfe4ff');
    hills(b, W, H * 0.7, H * 0.2, cam, 0.2, 2, '#0a0814');
    const hx = W * 0.62 - cam * 0.3, hy = H * 0.52;
    R(b, hx - 26, hy - 20, 52, 26, '#08060e'); b.fillStyle = '#08060e'; b.beginPath(); b.moveTo(hx - 30, hy - 20); b.lineTo(hx, hy - 42); b.lineTo(hx + 30, hy - 20); b.fill();
    R(b, hx + 14, hy - 48, 6, 20, '#08060e');
    for (let k = 0; k < 5; k++) { const on = Math.sin(t * 0.9 + k * 1.9) > 0.35; R(b, hx - 20 + k * 9, hy - 13, 4, 6, on ? P.acc : '#16121e'); }
    for (let k = 0; k < 6; k++) { const tx = ((k * 41 - cam * 0.7) % (W + 40) + W + 40) % (W + 40) - 20; R(b, tx, H * 0.55, 2, H * 0.35, '#05040a'); R(b, tx - 6, H * 0.55 + 3, 6, 1, '#05040a'); R(b, tx + 2, H * 0.55 + 7, 7, 1, '#05040a'); }
    R(b, 0, H * 0.88, W, H, '#06050c'); fog(b, W, H, H * 0.78, '#8a90c0', 0.12 + Math.sin(t * 0.5) * 0.04);
    return { g: H * 0.97, light: '#8a90d0' };
  },
  alley(b, W, H, cam, t, P) {
    R(b, 0, 0, W, H, '#0a0a0e');
    for (let k = 0; k < 6; k++) { const wx = ((k * 46 - cam * 0.5) % (W + 46) + W + 46) % (W + 46) - 23; R(b, wx, 0, 30, H * 0.75, '#141418'); for (let j = 0; j < 4; j++) R(b, wx + 4 + (j % 2) * 12, 6 + Math.floor(j / 2) * 18, 8, 10, hash(k * 9 + j) > 0.6 ? '#e8c27a' : '#1c1c22'); }
    const sx = W * 0.35 - cam * 0.5; R(b, sx, H * 0.2, 2, H * 0.6, '#222'); R(b, sx - 3, H * 0.2, 8, 2, '#333');
    b.globalAlpha = 0.18; b.fillStyle = P.lit; b.beginPath(); b.moveTo(sx, H * 0.22); b.lineTo(sx - 26, H * 0.95); b.lineTo(sx + 30, H * 0.95); b.fill(); b.globalAlpha = 1;
    R(b, 0, H * 0.82, W, H, '#16161a'); for (let k = 0; k < 6; k++) { b.globalAlpha = 0.4; R(b, ((k * 37 - cam * 1.1) % W + W) % W, H * 0.87 + (k % 3) * 2, 8, 1, P.lit); b.globalAlpha = 1; }
    rain(b, W, H, t, 'rgba(220,220,230,.35)');
    return { g: H * 0.97, light: '#c8c0a8' };
  },
  ship(b, W, H, cam, t, P) {
    sky(b, W, H, '#0e1a30', P.sky, 0.65); ell(b, W * 0.2, H * 0.2, 6, 6, '#fff0c0');
    const roll = Math.sin(t * 0.8) * 2;
    water(b, W, Math.round(H * 0.6 + roll), H, '#0c2440', t, cam);
    const sx = W * 0.55 - cam * 0.3, sy = H * 0.66 + roll;
    b.fillStyle = '#2a1a0e'; b.beginPath(); b.moveTo(sx - 40, sy - 10); b.lineTo(sx + 40, sy - 10); b.lineTo(sx + 32, sy + 2); b.lineTo(sx - 34, sy + 2); b.fill();
    R(b, sx - 2, sy - 50, 2, 40, '#1a0e06'); R(b, sx + 18, sy - 40, 2, 30, '#1a0e06');
    ell(b, sx - 1, sy - 32, 14, 12, '#e8dcc0'); ell(b, sx + 19, sy - 26, 10, 9, '#e8dcc0');
    R(b, sx - 4, sy - 54, 6, 4, '#120a06'); R(b, sx - 3, sy - 53, 2, 2, '#f4f0ea');
    for (let k = -3; k <= 3; k++) R(b, sx + k * 10, sy - 6, 3, 2, P.lit);
    return { g: H * 0.96, light: P.lit };
  },
  valley(b, W, H, cam, t, P) {
    sky(b, W, H, P.sky, P.lit, 0.6); ell(b, W * 0.75 - cam * 0.02, H * 0.3, 12, 12, '#fff2c0');
    hills(b, W, H * 0.55, H * 0.25, cam, 0.15, 1, '#7a5a3a');
    b.fillStyle = '#5a4a3a'; b.beginPath(); b.moveTo(W * 0.15 - cam * 0.15, H * 0.55); b.lineTo(W * 0.28 - cam * 0.15, H * 0.18); b.lineTo(W * 0.4 - cam * 0.15, H * 0.55); b.fill();
    for (let k = 0; k < 3; k++) { b.globalAlpha = 0.35; ell(b, W * 0.28 - cam * 0.15 + Math.sin(t + k) * 2, H * 0.15 - k * 5 - ((t * 3) % 5), 4 + k * 2, 3 + k, '#e8e2d0'); b.globalAlpha = 1; }
    hills(b, W, H * 0.78, H * 0.15, cam, 0.5, 5, '#2a4a1e');
    for (let k = 0; k < 8; k++) palm(b, ((k * 33 - cam * 0.8) % (W + 33) + W + 33) % (W + 33) - 16, H * 0.92, 18 + (k % 3) * 4, '#4a3020', '#2a6a2a', t);
    R(b, 0, H * 0.9, W, H, '#3a2e1a');
    return { g: H * 0.98, light: P.lit };
  },
  mesa(b, W, H, cam, t, P) {
    sky(b, W, H, '#0a0618', P.sky, 0.75); stars(b, W, H * 0.6, 30, 21, t);
    b.fillStyle = '#1c1024'; for (const [mx, mw, mh] of [[0.1, 50, 22], [0.6, 70, 30]]) { const x0 = W * mx - cam * 0.15; b.fillRect(x0, H * 0.72 - mh, mw, mh); b.fillRect(x0 - 6, H * 0.72 - mh * 0.4, mw + 12, mh * 0.4); }
    R(b, 0, H * 0.72, W, H, '#140c10');
    for (let k = 0; k < 7; k++) { const bx = ((k * 30 - cam * 0.6) % (W + 30) + W + 30) % (W + 30) - 15, bh = 8 + (k % 3) * 4; R(b, bx, H * 0.78 - bh, 20, bh, '#0a0608'); if ((k + Math.floor(t)) % 3) R(b, bx + 4, H * 0.78 - bh + 3, 3, 2, P.lit); }
    return { g: H * 0.96, light: P.lit };
  },
  field(b, W, H, cam, t, P) {
    sky(b, W, H, '#040616', P.sky, 0.8); stars(b, W, H * 0.7, 40, 31, t, '#e0e6ff');
    hills(b, W, H * 0.78, H * 0.06, cam, 0.2, 7, '#0a1a10');
    R(b, 0, H * 0.8, W, H, '#0c2012'); for (let x = -(cam % 6); x < W; x += 6) R(b, x, H * 0.82 + (x % 4), 1, 3, '#14301c');
    const bx = W * 0.15 - cam * 0.5; R(b, bx, H * 0.6, 22, 18, '#3a1410'); b.fillStyle = '#3a1410'; b.beginPath(); b.moveTo(bx - 3, H * 0.6); b.lineTo(bx + 11, H * 0.5); b.lineTo(bx + 25, H * 0.6); b.fill(); R(b, bx + 8, H * 0.68, 6, 10, '#1a0806');
    return { g: H * 0.95, light: '#4a6a8a' };
  },
  town(b, W, H, cam, t, P) {
    sky(b, W, H, P.sky, '#ffd27a', 0.65); ell(b, W * 0.5 - cam * 0.02, H * 0.62, 16, 16, '#fff0b0');
    hills(b, W, H * 0.62, H * 0.12, cam, 0.1, 3, '#8a4a2a');
    for (let k = 0; k < 7; k++) { const bx = ((k * 34 - cam * 0.6) % (W + 34) + W + 34) % (W + 34) - 17, bh = 18 + (k % 3) * 6; R(b, bx, H * 0.74 - bh, 28, bh, ['#5a3a22', '#6a4428', '#4a301c'][k % 3]); R(b, bx - 1, H * 0.74 - bh, 30, 3, '#2a180c'); R(b, bx + 10, H * 0.74 - 10, 8, 10, '#1a0e06'); R(b, bx, H * 0.74 - bh + 6, 28, 2, '#7a5434'); }
    R(b, 0, H * 0.74, W, H, '#b07a4a'); for (let k = 0; k < 4; k++) { const tx = ((k * 63 + t * 14 - cam) % (W + 20) + W + 20) % (W + 20) - 10; ell(b, tx, H * 0.86, 3, 3, '#7a5a30'); }
    return { g: H * 0.96, light: '#ffb060' };
  },
  beach(b, W, H, cam, t, P) {
    sky(b, W, H, P.sky, pale(P.sky, 0.5), 0.5); ell(b, W * 0.8, H * 0.18, 9, 9, '#fff6c0');
    for (let k = 0; k < 3; k++) ell(b, ((k * 80 - t * 3 - cam * 0.05) % (W + 60) + W + 60) % (W + 60) - 30, H * 0.12 + k * 5, 16, 3, '#ffffff');
    water(b, W, Math.round(H * 0.42), H, '#2a7ac0', t, cam);
    for (let k = 0; k < 3; k++) { const wy = H * (0.52 + k * 0.06) + Math.sin(t * 1.5 + k) * 2; R(b, 0, wy, W, 1, '#e8f8ff'); }
    b.fillStyle = '#f0d890'; b.beginPath(); b.moveTo(0, H * 0.7); for (let x = 0; x <= W; x += 8) b.lineTo(x, H * 0.7 + Math.sin(x * 0.05 + t) * 2); b.lineTo(W, H); b.lineTo(0, H); b.fill();
    for (let k = 0; k < 4; k++) palm(b, ((k * 60 - cam * 0.8) % (W + 60) + W + 60) % (W + 60) - 30, H * 0.85, 26, '#7a5a30', '#2a8a3a', t);
    for (let k = 0; k < 3; k++) { const ux = ((k * 70 - cam * 0.9) % (W + 70) + W + 70) % (W + 70) - 35; R(b, ux, H * 0.78, 1, 12, '#ddd'); ell(b, ux, H * 0.78, 9, 3, ['#ff6a8a', '#ffd23a', '#4ac0f0'][k]); }
    return { g: H * 0.97, light: '#fff2c0' };
  },
};

// ---- who's in it, and what happens -----------------------------------------------------------------------------------
// the cast of each kind (hero first), the world it's shot in, the big moment's own drawing, and the story in shots:
// [set, what happens, a line spoken (who: 0 the hero, 1 the other), how long it holds (weight)]
const SKIN = ['#f0c8a0', '#d8a078', '#a8704a', '#7a4a2a', '#ffd8b8'];
const HAIR = ['#2a1a10', '#5a3a1a', '#e8c070', '#1a1418', '#a83a1a', '#d8d8d8'];
const pick = (a, n) => a[((n % a.length) + a.length) % a.length];
function castOf(f) {
  const s = sid(f.id), [, lit, fig, acc] = f.pal;
  const base = (k) => ({ skin: pick(SKIN, s + k * 3), hair: pick(HAIR, (s >>> 3) + k * 5), top: k ? acc : fig, bottom: k ? '#2a2a3a' : '#1a1e2e', eye: '#2a1a12' });
  const A = base(0), B = base(1);
  const set = (o, more) => Object.assign(o, more);
  switch (f.kind) {
    case 'noir': set(A, { top: '#6a5a44', coat: true, hat: 'fedora', hatC: '#3a3024', band: '#1a1410' }); set(B, { top: '#8a1a24', long: true, hair: '#1a1418' }); break;
    case 'western': set(A, { top: '#6a3a1a', hat: 'cowboy', hatC: '#3a2410', beard: true }); set(B, { top: '#1a1a1a', hat: 'cowboy', hatC: '#0a0a0a' }); break;
    case 'pirate': set(A, { top: '#8a1a1a', hat: 'pirate', hatC: '#120a06', beard: true }); set(B, { top: '#e8dcc0', hair: '#a83a1a', long: true }); break;
    case 'space': set(A, { top: '#e8e8ee', hat: 'cowboy', hatC: '#c8701a' }); set(B, { top: '#a0ffd0', hat: 'bowl' }); break;
    case 'deep': set(A, { top: '#e8a01a', hat: 'helmet', hatC: '#c8c8d0' }); set(B, { top: '#2a4a6a', hat: 'helmet', hatC: '#8a9098' }); break;
    case 'race': set(A, { top: '#e8262b', hat: 'helmet', hatC: '#f4f4f4', visor: '#202838' }); set(B, { top: '#2a7ae0', hat: 'helmet', hatC: '#1a1a1a', visor: '#ffd23a' }); break;
    case 'kungfu': set(A, { top: '#f4f0e8', hat: 'band', hatC: '#e8262b' }); set(B, { top: '#1a1a1a', beard: true }); break;
    case 'heist': set(A, { top: '#1a1a20', bottom: '#14141a' }); set(B, { top: '#2a2a34', hat: 'band', hatC: '#1a1a20' }); break;
    case 'romance': set(A, { top: '#3a5a8a' }); set(B, { top: '#c83a5a', long: true }); break;
    case 'haunt': set(A, { top: '#5a6a4a', long: true }); set(B, { top: '#3a3a5a' }); break;
    case 'sea': set(A, { top: '#2a3a5a', coat: true, beard: true, hair: '#d8d8d8' }); set(B, { top: '#c8a040' }); break;
    case 'monster': set(A, { top: '#8a6a3a', hat: 'cowboy', hatC: '#5a3a1a' }); set(B, { top: '#e8e2d0', long: true }); break;
    case 'saucer': set(A, { top: '#3a5a9a', bottom: '#3a4a7a', hat: 'cowboy', hatC: '#c8a050' }); set(B, { top: '#a0ffd0', hat: 'bowl' }); break;
    case 'surf': set(A, { top: '#ff6a8a', bottom: '#2a7ac0' }); set(B, { top: '#ffd23a', bottom: '#ff6a8a', long: true, hair: '#e8c070' }); break;
    case 'dino': set(A, { top: '#a08a5a', hat: 'cowboy', hatC: '#c8b080' }); set(B, { top: '#5a7a4a' }); break;
    default: set(A, { coat: true }); break;
  }
  return [A, B];
}

// the big moments, one per kind (drawn over the set at the shot's progress u)
const BIG = {
  chase(b, W, H, u, t, P, C) { const x = -30 + (W + 60) * u; car(b, x, H * 0.92, 26, P.fig, 1, t); car(b, x - 50 - Math.sin(t * 3) * 6, H * 0.94, 26, '#2a2a3a', 1, t); b.globalAlpha = 0.6; R(b, x - 90, H * 0.85, 30, 1, P.lit); R(b, x - 60, H * 0.88, 20, 1, P.lit); b.globalAlpha = 1; const fl = Math.floor(t * 6) % 2; R(b, x - 56, H * 0.94 - 12, 3, 2, fl ? '#3a6aff' : '#ff3a3a'); },
  sea(b, W, H, u, t, P, C) { const wx = W * (1 - u * 1.4); b.fillStyle = '#d8e8f8'; b.beginPath(); b.moveTo(wx, H); b.quadraticCurveTo(wx + 20, H * 0.3, wx + 60, H * 0.45); b.lineTo(wx + 90, H); b.fill(); person(b, W * 0.62, H * 0.66, 9, C[0], 0, -1, 'point'); },
  space(b, W, H, u, t, P, C) { const rx = W * (0.15 + u * 0.6), ry = H * 0.5 + Math.sin(t * 2) * 6; person(b, rx, ry, 18, C[0], t * 4, 1, 'point'); b.strokeStyle = P.lit; b.beginPath(); b.ellipse(rx + 16, ry - 22, 12, 4, t * 3, 0, Math.PI * 2); b.stroke(); for (let k = 0; k < 6; k++) R(b, rx - 8 - k * 6, ry - 6 + Math.sin(t * 9 + k) * 2, 3, 1, P.acc); },
  monster(b, W, H, u, t, P, C) { const cx = W * (0.25 + u * 0.5), step = Math.abs(Math.sin(t * 3)) * 3, ch = H * 0.85, g = H * 0.96; R(b, cx - 9, g - ch + step, 18, ch, P.fig); R(b, cx - 26, g - ch * 0.6 + step, 17, 7, P.fig); R(b, cx - 26, g - ch * 0.86 + step, 7, ch * 0.28, P.fig); R(b, cx + 9, g - ch * 0.5 + step, 15, 7, P.fig); R(b, cx + 17, g - ch * 0.74 + step, 7, ch * 0.26, P.fig); for (let k = 0; k < 14; k++) R(b, cx - 9 + hash(k) * 18, g - ch + hash(k * 3) * ch + step, 2, 1, '#e8e2d0'); R(b, cx - 5, g - ch * 0.88 + step, 3, 3, P.acc); R(b, cx + 2, g - ch * 0.88 + step, 3, 3, P.acc); ell(b, cx, g - ch * 0.75 + step, 4, 1 + Math.abs(Math.sin(t * 2)) * 3, '#0a0608'); for (let k = 0; k < 3; k++) person(b, W * (0.7 + k * 0.08) + u * 30, H * 0.96, 10, C[k % 2], t * 12 + k, 1, 'run'); },
  saucer(b, W, H, u, t, P, C) { const sx = W * 0.5 + Math.sin(t * 0.8) * 10, sy = H * 0.22 + Math.sin(t * 2) * 2, lift = ease(clamp(u * 1.3, 0, 1)); b.globalAlpha = 0.25; b.fillStyle = P.lit; b.beginPath(); b.moveTo(sx - 8, sy + 4); b.lineTo(sx + 8, sy + 4); b.lineTo(sx + 28, H * 0.92); b.lineTo(sx - 28, H * 0.92); b.fill(); b.globalAlpha = 1; const cy = H * 0.9 - lift * (H * 0.9 - sy - 16); R(b, sx - 9, cy - 6, 18, 8, '#e8e2d0'); R(b, sx + 7, cy - 9, 6, 5, '#e8e2d0'); R(b, sx - 5, cy - 4, 4, 3, '#1a1414'); R(b, sx + 2, cy - 2, 4, 3, '#1a1414'); R(b, sx - 7, cy + 2, 2, 4, '#1a1414'); R(b, sx + 5, cy + 2, 2, 4, '#1a1414'); ell(b, sx, sy, 22, 4, '#8a94a8'); ell(b, sx, sy - 4, 9, 5, 'rgba(160,255,208,.8)'); for (let k = 0; k < 7; k++) R(b, sx - 18 + k * 6, sy, 2, 1, (Math.floor(t * 8) + k) % 2 ? P.acc : P.lit); person(b, W * 0.12, H * 0.92, 16, C[0], 0, 1, 'point'); },
  western(b, W, H, u, t, P, C) { const draw = u > 0.6; person(b, W * 0.22, H * 0.94, 24, C[0], 0, 1, draw ? 'point' : 'stand'); person(b, W * 0.78, H * 0.94, 24, C[1], 0, -1, u > 0.66 ? 'stand' : 'stand'); if (draw && u < 0.7) { R(b, W * 0.22 + 18, H * 0.94 - 20, 3, 3, '#fff6c0'); } if (u > 0.75) R(b, W * 0.78 - 4, H * 0.94 - 30 + (u - 0.75) * 80, 8, 3, '#0a0a0a'); for (let k = 0; k < 2; k++) { const tx = ((t * 20 + k * 90) % (W + 20)) - 10; ell(b, tx, H * 0.9, 4, 3, '#7a5a30'); } },
  surf(b, W, H, u, t, P, C) { const cx = W * 0.6, cy = H * 0.62; b.fillStyle = '#2a8ad0'; b.beginPath(); b.moveTo(W * 0.1, H * 0.7); b.quadraticCurveTo(cx, H * 0.1, W, H * 0.4); b.lineTo(W, H * 0.7); b.fill(); for (let k = 0; k < 20; k++) R(b, W * 0.55 + k * 4, H * 0.24 + Math.sin(t * 5 + k) * 2 + k * 0.6, 3, 2, '#f4fbff'); const sx = W * (0.2 + u * 0.5), sy = cy - Math.sin(u * Math.PI) * 14; R(b, sx - 9, sy, 18, 2, P.acc); person(b, sx, sy, 16, C[0], 0, 1, 'point'); },
  heist(b, W, H, u, t, P, C) { const px = W * 0.2 + u * W * 0.45; person(b, px, H * 0.95, 22, C[0], t * 3, 1, 'walk'); R(b, W * 0.82, H * 0.45, 3, 3, Math.floor(t * 2) % 2 ? '#ff3a3a' : '#5a1010'); if (u > 0.7) { b.globalAlpha = (u - 0.7) * 3; R(b, 0, 0, W, H, '#ff2a2a'); b.globalAlpha = 1; } },
  kungfu(b, W, H, u, t, P, C) { const a = W * 0.36 + Math.sin(t * 3) * 6, c = W * 0.64 - Math.sin(t * 3) * 6, hop = Math.abs(Math.sin(t * 4)) * 6; person(b, a, H * 0.95 - hop, 24, C[0], t * 3, 1, 'fight'); person(b, c, H * 0.95, 24, C[1], t * 3 + 1, -1, 'fight'); if (Math.sin(t * 6) > 0.85) { for (let k = 0; k < 6; k++) { const an = k * 1.05; R(b, W / 2 + Math.cos(an) * 8, H * 0.7 + Math.sin(an) * 8, 2, 2, '#fff6c0'); } } for (let k = 0; k < 8; k++) R(b, ((hash(k) * W + t * 8) % W), (hash(k * 5) * H + t * 12) % H, 2, 1, '#ff9ab0'); },
  deep(b, W, H, u, t, P, C) { person(b, W * (0.15 + u * 0.5), H * 0.5 + Math.sin(t) * 4, 16, C[0], t * 3, 1, 'swim'); b.globalAlpha = 0.15; b.fillStyle = '#ffffe0'; b.beginPath(); const lx = W * (0.15 + u * 0.5) + 10; b.moveTo(lx, H * 0.48); b.lineTo(lx + 70, H * 0.3); b.lineTo(lx + 70, H * 0.8); b.fill(); b.globalAlpha = 1; const wx = W * 1.1 - u * W * 0.6; ell(b, wx, H * 0.65, 34, 8, '#1a3a4a'); R(b, wx + 30, H * 0.6, 12, 8, '#1a3a4a'); R(b, wx - 6, H * 0.6, 3, 2, '#ffe08a'); for (let k = 0; k < 4; k++) R(b, wx - 20 + k * 10, H * 0.66, 4, 1, '#0a2028'); },
  race(b, W, H, u, t, P, C) { for (let k = 0; k < 3; k++) { const x = W * (0.2 + k * 0.25) + Math.sin(t * 2 + k * 2) * 8 + (k === 0 ? u * 20 : 0); const y = H * (0.75 + k * 0.08); R(b, x - 12, y - 5, 24, 5, [P.acc, '#2a7ae0', '#ffd23a'][k]); R(b, x - 3, y - 8, 6, 3, '#1a1a1a'); ell(b, x - 8, y, 2, 2, '#0a0a0a'); ell(b, x + 8, y, 2, 2, '#0a0a0a'); R(b, x - 13, y - 7, 2, 4, '#1a1a1a'); b.globalAlpha = 0.5; R(b, x - 30, y - 3, 14, 1, '#ffffff'); b.globalAlpha = 1; } if (u > 0.75) for (let x = 0; x < W; x += 4) R(b, W * 0.9, H * 0.62 + (x % 8), 2, 2, (x / 4) % 2 ? '#fff' : '#111'); },
  haunt(b, W, H, u, t, P, C) { person(b, W * 0.3, H * 0.96, 22, C[0], 0, 1, u > 0.5 ? 'point' : 'stand'); const gx = W * (0.85 - u * 0.3), gy = H * 0.5 + Math.sin(t * 2) * 4; b.globalAlpha = 0.55 + Math.sin(t * 5) * 0.15; ell(b, gx, gy, 9, 12, '#e8f0ff'); b.fillStyle = '#e8f0ff'; for (let k = 0; k < 4; k++) b.fillRect(gx - 9 + k * 5, gy + 10 + Math.sin(t * 6 + k) * 2, 4, 5); b.globalAlpha = 1; R(b, gx - 4, gy - 3, 2, 3, '#06040c'); R(b, gx + 2, gy - 3, 2, 3, '#06040c'); ell(b, gx, gy + 4, 2, 2, '#06040c'); },
  noir(b, W, H, u, t, P, C) { person(b, W * (0.1 + u * 0.4), H * 0.96, 26, C[0], t * 3, 1, 'walk'); person(b, W * 0.82, H * 0.96, 24, C[1], 0, -1, 'stand'); if (u > 0.5) { const fl = (t * 3) % 1 < 0.5; R(b, W * 0.82 - 2, H * 0.96 - 22, 1, 1, fl ? '#ff6a2a' : '#ffd27a'); b.globalAlpha = 0.3; R(b, W * 0.82 - 3, H * 0.96 - 26, 1, 3, '#c8c8c8'); b.globalAlpha = 1; } },
  pirate(b, W, H, u, t, P, C) { const fx = W * 0.4, fy = H * 0.6 + Math.sin(t * 0.8) * 2; person(b, fx - 10, fy, 18, C[0], t * 3, 1, 'fight'); person(b, fx + 14, fy, 18, C[1], t * 3 + 1, -1, 'fight'); R(b, fx - 2, fy - 12 + Math.sin(t * 8) * 2, 10, 1, '#e8e8f0'); if (u > 0.6) { ell(b, W * 0.8, H * 0.82, 10, 5, '#6a3a1a'); R(b, W * 0.8 - 6, H * 0.77, 12, 3, '#ffd23a'); for (let k = 0; k < 5; k++) R(b, W * 0.8 - 8 + hash(k) * 16, H * 0.74 - hash(k * 7) * 6 - Math.sin(t * 6 + k) * 2, 1, 1, '#fff6c0'); } },
  dino(b, W, H, u, t, P, C) { const rx = W * (0.95 - u * 0.5), g = H * 0.98, step = Math.abs(Math.sin(t * 4)) * 4; ell(b, rx, g - 30 + step, 26, 14, '#3a5a2a'); R(b, rx - 30, g - 70 + step, 22, 14, '#3a5a2a'); R(b, rx - 22, g - 58 + step, 10, 18, '#3a5a2a'); for (let k = 0; k < 5; k++) R(b, rx - 30 + k * 4, g - 57 + step, 2, 3, '#e8e2d0'); R(b, rx - 24, g - 66 + step, 3, 3, '#ffd23a'); R(b, rx - 6, g - 18, 7, 18, '#2a4a1e'); R(b, rx + 10, g - 18 + step * 0.5, 7, 18, '#2a4a1e'); b.fillStyle = '#3a5a2a'; b.beginPath(); b.moveTo(rx + 20, g - 36 + step); b.lineTo(rx + 60, g - 24 + step); b.lineTo(rx + 20, g - 24 + step); b.fill(); person(b, W * (0.3 - u * 0.25), g, 16, C[0], t * 12, -1, 'run'); person(b, W * (0.38 - u * 0.25), g, 16, C[1], t * 12 + 2, -1, 'run'); },
  romance(b, W, H, u, t, P, C) { const lean = ease(clamp(u * 1.4, 0, 1)) * 6; person(b, W * 0.42 + lean, H * 0.7, 26, C[0], 0, 1, 'sit'); person(b, W * 0.58 - lean, H * 0.7, 26, C[1], 0, -1, 'sit'); if (u > 0.7) { const hy = H * 0.45 - (u - 0.7) * 60; for (const [dx, dy] of [[-2, 0], [2, 0], [-3, 1], [3, 1], [-2, 2], [2, 2], [-1, 3], [1, 3], [0, 4], [0, 1], [-1, 1], [1, 1], [-1, 2], [1, 2], [0, 2], [0, 3]]) R(b, W / 2 + dx, hy + dy, 1, 1, P.acc); } },
};

// the stories (lines are the films' own, invented)
const STORY = {
  chase: ['city', [['wide'], ['walk', 0], ['close', 0, 'They said it was one last job.'], ['big'], ['close', 1, 'You never learn, do you?'], ['two', 'You should have stayed away.', 1], ['big'], ['close', 0, 'Not tonight. Not ever.'], ['away', 0]]],
  sea: ['coast', [['wide'], ['close', 0, 'Forty years I kept this light.'], ['walk', 1], ['two', 'The storm is turning our way.', 1], ['big'], ['close', 1, 'Keep it burning. Ships are out there.'], ['big'], ['close', 0, 'Then they will see us home.'], ['wide']]],
  space: ['space', [['wide'], ['walk', 0], ['close', 0, 'Out here the herd runs on starlight.'], ['two', 'Partner, that comet is no comet.', 1], ['big'], ['close', 1, 'Rope it, or we lose the whole sky!'], ['big'], ['close', 0, 'Yee - and indeed - haw.'], ['away', 0]]],
  monster: ['mesa', [['wide'], ['close', 1, 'Did you hear that? The ground shook.'], ['walk', 0], ['big'], ['close', 0, 'Get everybody out of town. Now.'], ['big'], ['two', 'What do we do, Sheriff?', 1], ['close', 0, 'We water it. With dynamite.'], ['wide']]],
  saucer: ['field', [['wide'], ['walk', 0], ['close', 0, 'Third cow this week. Something is up.'], ['big'], ['close', 1, 'We come in peace. And for milk.'], ['two', 'You could just have asked.', 0], ['big'], ['close', 0, 'Bring Daisy back by morning.'], ['wide']]],
  western: ['town', [['wide'], ['walk', 0], ['close', 1, 'This town is not big enough.'], ['close', 0, 'Then you had better leave it.'], ['wide'], ['big'], ['two', 'High noon. Main street.', 1], ['big'], ['away', 0]]],
  surf: ['beach', [['wide'], ['walk', 1], ['close', 1, 'The big one comes in at sundown.'], ['close', 0, 'Then that is when I ride.'], ['big'], ['two', 'Nobody has ever made it.', 1], ['big'], ['close', 0, 'Summer is not over yet.'], ['away', 0]]],
  heist: ['vault', [['wide'], ['close', 0, 'Sixty seconds. Not one more.'], ['two', 'The lasers reset every ten.', 1], ['big'], ['close', 1, 'Alarm! They changed the code!'], ['walk', 0], ['big'], ['close', 0, 'Then we leave with nothing but style.'], ['wide']]],
  kungfu: ['rooftop', [['wide'], ['walk', 0], ['close', 1, 'Your master taught you well. Not enough.'], ['close', 0, 'The rooftop remembers what you did.'], ['big'], ['two', 'Nine lanterns. Nine lessons.', 0], ['big'], ['close', 1, 'Then show me the ninth.'], ['wide']]],
  deep: ['deep', [['wide'], ['close', 0, 'Air for one hour. Depth: too much.'], ['big'], ['close', 1, 'The wreck is moving. That is not possible.'], ['two', 'Stay on the line. Stay with me.', 0], ['big'], ['close', 0, 'Something down here is breathing.'], ['wide']]],
  race: ['track', [['wide'], ['walk', 0], ['close', 1, 'Last lap. No brakes. No mercy.'], ['close', 0, 'Brakes are for people who plan to stop.'], ['big'], ['two', 'You will burn out before the flag.', 1], ['big'], ['close', 0, 'Then I burn bright.'], ['wide']]],
  haunt: ['manor', [['wide'], ['walk', 0], ['close', 0, 'Grandmother never mentioned an attic.'], ['two', 'Leave the lights on. All of them.', 1], ['big'], ['close', 1, 'It has been waiting for you.'], ['big'], ['close', 0, 'Then it can keep waiting.'], ['wide']]],
  noir: ['alley', [['wide'], ['walk', 0], ['close', 0, 'Rain on Ninth. Same as every night.'], ['close', 1, 'You are late, detective.'], ['big'], ['two', 'Everybody lies. You lie better.', 0], ['close', 1, 'And some of us pay for it.'], ['big'], ['away', 0]]],
  pirate: ['ship', [['wide'], ['close', 0, 'The map says the gold is under us.'], ['walk', 1], ['close', 1, 'Gold has a long memory, Jack.'], ['big'], ['two', 'Then let it remember me.', 0], ['big'], ['close', 0, 'Hoist the sails. We sail for home.'], ['wide']]],
  dino: ['valley', [['wide'], ['walk', 0], ['close', 0, 'Those tracks are fresh. And huge.'], ['close', 1, 'We are not alone in this valley.'], ['big'], ['two', 'Run. Do not look back.', 0], ['big'], ['close', 1, 'They were here first.'], ['wide']]],
  romance: ['diner', [['wide'], ['close', 0, 'Is this seat taken?'], ['close', 1, 'It is now.'], ['big'], ['two', 'Same booth, same time tomorrow?', 1], ['close', 0, 'And every night after.'], ['big'], ['wide']]],
};
const kindOf = (f) => (STORY[f.kind] ? f.kind : 'romance');

// ---- names on the credits (invented) ---------------------------------------------------------------------------------
const FIRST = ['Dale', 'Rita', 'Morgan', 'Vera', 'Hank', 'June', 'Otto', 'Lena', 'Cole', 'Ivy', 'Ray', 'Mae', 'Abel', 'Nora', 'Wes', 'Tess'];
const LAST = ['Calloway', 'Brightwater', 'Mendez', 'Okafor', 'Lindqvist', 'Harrow', 'Sato', 'Delacroix', 'Penhale', 'Varga', 'Quill', 'Ashby', 'Moreau', 'Kincaid'];
const nameOf = (s, k) => `${pick(FIRST, s + k * 7)} ${pick(LAST, (s >>> 5) + k * 3)}`;
const ROLE = { noir: ['The Detective', 'The Singer'], western: ['The Stranger', 'Black Hat'], pirate: ['Blackwater Jack', 'The Navigator'], space: ['The Rider', 'The Visitor'], deep: ['The Diver', 'The Captain'], race: ['The Driver', 'The Champion'], kungfu: ['The Student', 'The Master'], heist: ['The Planner', 'The Lookout'], romance: ['The Stranger', 'The Waitress'], haunt: ['The Heir', 'The Cousin'], sea: ['The Keeper', 'The Visitor'], monster: ['The Sheriff', 'The Scientist'], saucer: ['The Farmer', 'The Visitor'], surf: ['The Surfer', 'The Lifeguard'], dino: ['The Explorer', 'The Guide'], chase: ['The Driver', 'The Detective'] };

// ---- the reel ------------------------------------------------------------------------------------------------------
// where film f stands t seconds in: which part, which shot, how far through it
function shotAt(f, t, len) {
  const [, shots] = STORY[kindOf(f)], body = Math.max(10, len - TITLE - OUTRO - IDENT), d = body / shots.length;
  if (t < IDENT) return { part: 'ident', u: t / IDENT };
  if (t >= len - OUTRO) return { part: 'outro', u: (t - (len - OUTRO)) / OUTRO };
  const s = t - IDENT, k = Math.min(shots.length - 1, Math.floor(Math.max(0, s - TITLE) / d)), t0 = k ? TITLE + k * d : 0, t1 = TITLE + (k + 1) * d;
  return { part: 'shot', k, u: clamp((s - t0) / (t1 - t0), 0, 1), dur: t1 - t0, title: s < TITLE ? s / TITLE : -1, shot: shots[k] };
}

function drawShot(b, W, H, f, P, C, sh, u, t) {
  const [setName] = STORY[kindOf(f)], set = SETS[setName], [kind, a, line, who] = sh.shot;
  const s = sid(f.id) + sh.k * 17, pan = (kind === 'wide' || kind === 'away') ? u * 40 : kind === 'big' ? u * 24 : u * 10;
  const cam = (s % 200) + pan;
  if (kind === 'close') {
    // a face in close-up: the set behind, soft and dark, the face over two thirds of the frame
    set(b, W, H, cam, t, P);
    b.globalAlpha = 0.55; R(b, 0, 0, W, H, '#05050a'); b.globalAlpha = 1;
    const side = (sh.k % 2 ? 1 : -1), cx = W / 2 + side * W * 0.16, r = Math.round(H * 0.3), push = ease(u) * 2;
    face(b, cx, H * 0.42 - push, r + push, C[a], t, true, -side);
    return { light: pale(P.lit, 0.2), line: line ? [a, line] : null };
  }
  const L = set(b, W, H, cam, t, P);
  if (kind === 'big') { BIG[kindOf(f)](b, W, H, u, t, P, C); return { light: L.light, line: null }; }
  if (kind === 'walk') { const d = sh.k % 2 ? -1 : 1, x = d > 0 ? -10 + u * (W * 0.75) : W + 10 - u * (W * 0.75); person(b, x, L.g, Math.round(H * 0.36), C[a], t * 6, d, 'walk'); return { light: L.light, line: null }; }
  if (kind === 'two') {
    const h = Math.round(H * 0.5);
    const spk = line || 0;   // (['two', the line, who says it])
    person(b, W * 0.34, L.g, h, C[0], 0, 1, spk === 0 && Math.sin(t * 2) > 0.6 ? 'point' : 'stand'); person(b, W * 0.66, L.g, h, C[1], 0, -1, spk === 1 && Math.sin(t * 2) > 0.6 ? 'point' : 'stand');
    return { light: L.light, line: a ? [spk, a] : null };
  }
  if (kind === 'away') { person(b, W * 0.5 + u * 10, L.g - u * H * 0.1, Math.round(H * (0.34 - u * 0.18)), C[a], t * 5, 1, 'walk'); return { light: L.light, line: null }; }
  return { light: L.light, line: null };   // ('wide': the world alone)
}

export function reel(g, x, y, w, h, t, f, len) {
  len = len || 75;
  const RH = clamp(Math.round(RW * h / w), 48, 160), CH = Math.min(RH, Math.round(RW / SCOPE)), by = Math.floor((RH - CH) / 2);
  const b = surface(RW, RH);
  const [sky0, lit, fig, acc] = f.pal, P = { sky: sky0, lit, fig, acc }, C = castOf(f), sh = shotAt(f, t, len), s = sid(f.id);
  R(b, 0, 0, RW, RH, '#000000');
  let light = rgb(lit).map((v) => v * 0.3), line = null, cut = 1;
  b.save(); b.beginPath(); b.rect(0, by, RW, CH); b.clip(); b.translate(0, by);
  if (sh.part === 'shot') {
    const o = drawShot(b, RW, CH, f, P, C, sh, sh.u, t);
    light = rgb(o.light); line = o.line;
    // the cut: a beat of black either side
    const edge = Math.min(sh.u * sh.dur, (1 - sh.u) * sh.dur);
    cut = clamp(edge / 0.3, 0, 1);
    if (sh.title >= 0) { cut = Math.min(1, sh.title * 3); }
  } else if (sh.part === 'ident') {
    // the studio's card: a spotlight sweeping over the name
    const sx = RW * (0.2 + ease(sh.u) * 0.6);
    b.globalAlpha = 0.25; b.fillStyle = '#fff6d8'; b.beginPath(); b.moveTo(sx - 6, 0); b.lineTo(sx + 6, 0); b.lineTo(sx + 30, CH); b.lineTo(sx - 30, CH); b.fill(); b.globalAlpha = 1;
    cut = Math.min(1, sh.u * 4, (1 - sh.u) * 5);
    light = [90, 80, 60];
  } else {
    cut = Math.min(1, sh.u * 6);
  }
  b.restore();
  // the print: grain, a scratch now and then, the flicker
  const fr = Math.floor(t * 24);
  b.fillStyle = 'rgba(255,255,255,.10)';
  for (let k = 0; k < 26; k++) b.fillRect(Math.floor(hash(fr * 97 + k) * RW), by + Math.floor(hash(fr * 31 + k * 5) * CH), 1, 1);
  b.fillStyle = 'rgba(0,0,0,.18)';
  for (let k = 0; k < 18; k++) b.fillRect(Math.floor(hash(fr * 53 + k * 3) * RW), by + Math.floor(hash(fr * 13 + k * 11) * CH), 1, 1);
  if (hash(fr) > 0.92) { b.fillStyle = 'rgba(230,230,220,.22)'; b.fillRect(Math.floor(hash(fr + 7) * RW), by, 1, CH); }
  if (cut < 1) { b.globalAlpha = 1 - cut; R(b, 0, by, RW, CH, '#000000'); b.globalAlpha = 1; }
  // onto the screen, sharp
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.imageSmoothingEnabled = false;
  g.drawImage(buf, 0, 0, RW, RH, x, y, w, h);
  const k = w / RW, top = y + by * k, ch = CH * k;
  // the vignette and the flicker
  const fl = 0.04 + hash(fr * 3) * 0.04, vg = g.createRadialGradient(x + w / 2, top + ch / 2, ch * 0.3, x + w / 2, top + ch / 2, w * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${0.45 + fl})`);
  g.fillStyle = vg; g.fillRect(x, top, w, ch);
  // words: the studio, the title, the lines, THE END and the credits
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const px = (n) => Math.max(5, Math.round(n));
  if (sh.part === 'ident') {
    g.globalAlpha = cut;
    g.fillStyle = '#ffe8b0'; g.font = `bold ${px(ch * 0.2)}px Georgia, 'Times New Roman', serif`; g.fillText('CLA PICTURES', x + w / 2, top + ch * 0.46);
    g.fillStyle = '#b8a888'; g.font = `${px(ch * 0.08)}px Georgia, serif`; g.fillText('presents', x + w / 2, top + ch * 0.68);
    g.globalAlpha = 1;
  } else if (sh.part === 'shot' && sh.title >= 0) {
    const a = Math.min(1, sh.title * 2.5, (1 - sh.title) * 3);
    g.globalAlpha = a;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, top + ch * 0.3, w, ch * 0.42);
    g.fillStyle = lit; const big = fitFont(g, f.title.toUpperCase(), ch * 0.2, w * 0.9, 'bold ', "Georgia, 'Times New Roman', serif");
    g.font = big; g.fillText(f.title.toUpperCase(), x + w / 2, top + ch * 0.46);
    g.fillStyle = '#e8e2d0'; g.font = fitFont(g, f.tag, ch * 0.09, w * 0.9, 'italic ', 'Georgia, serif'); g.fillText(f.tag, x + w / 2, top + ch * 0.62);
    g.globalAlpha = 1;
  } else if (sh.part === 'outro') {
    const u = sh.u;
    if (u < 0.35) {
      g.globalAlpha = Math.min(1, u * 8, (0.35 - u) * 10);
      g.fillStyle = '#f4ecd8'; g.font = `bold ${px(ch * 0.2)}px Georgia, 'Times New Roman', serif`; g.fillText('THE END', x + w / 2, top + ch / 2);
      g.globalAlpha = 1;
    } else {
      // the credits roll up
      const kk = kindOf(f), roles = ROLE[kk] || ['The Lead', 'The Other'], rows = [
        ['', f.title.toUpperCase(), 1.4], ['', '', 1], ['STARRING', '', 0.9],
        [roles[0], nameOf(s, 1), 1], [roles[1], nameOf(s, 2), 1], ['', '', 1],
        ['Directed by', nameOf(s, 3), 1], ['Written by', nameOf(s, 4), 1], ['Music by', nameOf(s, 5), 1], ['', '', 1], ['', 'A CLA PICTURES RELEASE', 0.8]];
      const rowH = ch * 0.13, scroll = (u - 0.35) / 0.65 * (rows.length * rowH + ch * 0.6);
      g.save(); g.beginPath(); g.rect(x, top, w, ch); g.clip();
      rows.forEach(([l, r, sc], i) => {
        const ry = top + ch + rowH * i - scroll;
        if (ry < top - rowH || ry > top + ch + rowH) return;
        g.font = `${px(rowH * 0.62 * sc)}px Georgia, serif`;
        if (l && r) { g.textAlign = 'right'; g.fillStyle = '#b8b0a0'; g.fillText(l, x + w * 0.48, ry); g.textAlign = 'left'; g.fillStyle = '#f4ecd8'; g.fillText(r, x + w * 0.52, ry); g.textAlign = 'center'; }
        else { g.fillStyle = l ? '#b8b0a0' : '#f4ecd8'; g.fillText(l || r, x + w / 2, ry); }
      });
      g.restore();
    }
  }
  // the line spoken, under the picture (the bars are what subtitles sit in)
  if (line && sh.part === 'shot' && sh.title < 0 && sh.u > 0.08 && sh.u < 0.94) {
    const bar = (h - ch) / 2, inBar = bar >= ch * 0.1, words = line[1], sz = px(inBar ? Math.min(bar * 0.62, ch * 0.1) : ch * 0.075), ly = inBar ? top + ch + bar / 2 : top + ch * 0.9;
    g.font = fitFont(g, words, sz, w * 0.94, '', "'Trebuchet MS', Arial, sans-serif");
    g.lineWidth = Math.max(2, sz / 4); g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineJoin = 'round'; g.strokeText(words, x + w / 2, ly);
    g.fillStyle = line[0] ? '#ffe8a0' : '#ffffff'; g.fillText(words, x + w / 2, ly);
  }
  g.restore();
  return light.map((v) => v * (0.35 + 0.65 * cut));
}
function fitFont(g, s, size, maxW, wt, fam) {
  let n = Math.max(5, Math.round(size));
  g.font = `${wt}${n}px ${fam}`;
  while (n > 5 && g.measureText(s).width > maxW) { n--; g.font = `${wt}${n}px ${fam}`; }
  return g.font;
}
// (for tests: the story's shape)
export const reelShape = (f, len) => { const out = []; for (let t = 0; t < len; t += 0.5) { const s = shotAt(f, t, len); out.push(s.part === 'shot' ? `${s.part}:${s.k}` : s.part); } return out; };
export const castFor = castOf;
export const storyKinds = () => Object.keys(STORY);
