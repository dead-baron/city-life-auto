// The world's ground markers, in the art's pixels (the owner, 11-30: the world's markers as pixel ground marks; 12-01 08:08
// on the three designs: "B looks the best ... A would be a close second, so maybe a mix of A and B works too"). B is what
// this file draws: LIGHT STUDS SET IN THE GROUND for a marker that comes and goes - a job's spot, a search circle, an
// event's area, the platform while a train is in. Each stud is a block of 2 x 2 art pixels in the marker's colour in a
// dark seat a pixel wide all round (so it reads on grass and flowers as on paving); a white light chases round them; an area may carry a faint wash of its colour, filled in art-pixel rows.
// (A, paint, is for a mark that stays put: that is the ground's own art - client/art2/game/groundbake.js.)
// Drawn on the page's canvas in the world's transform, every block on the art's grid (one art pixel = 2 world px:
// client/carsoccer.js, render/fx.js waterRing). Nothing is made per frame: the studs' places go through one kept buffer.
// Loaded lazily (client/main.js S.gm; client/jobway.js and client/lostposter.js import it) - out of the page's first load.
//   studRing(g, x, y, rx, ry, col, now, o)    round an ellipse (o.rot: turned; o.wash: its fill; o.view: culled to it)
//   studRect(g, x, y, hx, hy, a, col, now, o) round a box of half-sizes hx, hy turned by a
//   studPath(g, pts, n, col, now, o)          along a line of points [x0, y0, x1, y1, ...] (n of them; o.closed)
//   chevron(g, x, y, a, s, col)               a pixel chevron pointing along a (snapped to the four ways), s art pixels
// `test/groundmarks.test.js` holds every marker to it (and no dashed stroke comes back as a marker).
const P = 2;   // one art pixel, world px
export const GM = {
  px: P,
  gap: 12,       // world px between studs along a marker's edge
  every: 6,      // one stud in so many is lit ...
  speed: 7,      // ... and the light moves this many studs a second
  wash: 0.2,     // an area's fill
  seat: 'rgba(7,11,22,.6)', lit: '#ffffff',
};
const snap = (v) => Math.round(v / P) * P;

let BUF = new Float32Array(1024), N = 0;
const put = (x, y) => { if (N * 2 + 2 > BUF.length) { const B = new Float32Array(BUF.length * 2); B.set(BUF); BUF = B; } BUF[N * 2] = snap(x); BUF[N * 2 + 1] = snap(y); N++; };

// the studs in the buffer: their seats, their colour, the lit ones (a whole number of lights round a closed marker, so
// the chase has no seam)
function plot(g, col, now, o) {
  const n = N;
  if (!n) return;
  const v = o && o.view, x0 = v ? v.x0 - 8 : -Infinity, x1 = v ? v.x1 + 8 : Infinity, y0 = v ? v.y0 - 8 : -Infinity, y1 = v ? v.y1 + 8 : Infinity;
  const a0 = g.globalAlpha, al = o && o.alpha !== undefined ? o.alpha : 1;
  g.globalAlpha = a0 * al;
  g.fillStyle = GM.seat;
  for (let i = 0; i < n; i++) { const x = BUF[i * 2], y = BUF[i * 2 + 1]; if (x < x0 || x > x1 || y < y0 || y > y1) continue; g.fillRect(x - 2 * P, y - 2 * P, 4 * P, 4 * P); }
  g.fillStyle = col;
  for (let i = 0; i < n; i++) { const x = BUF[i * 2], y = BUF[i * 2 + 1]; if (x < x0 || x > x1 || y < y0 || y > y1) continue; g.fillRect(x - P, y - P, 2 * P, 2 * P); }
  if (!(o && o.still)) {
    const lights = Math.max(1, Math.round(n / GM.every)), period = n / lights, at = ((now * GM.speed) % n + n) % n;
    g.fillStyle = GM.lit;
    for (let k = 0; k < lights; k++) {
      const i = Math.floor(at + k * period) % n, x = BUF[i * 2], y = BUF[i * 2 + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      g.fillRect(x - P, y - P, 2 * P, 2 * P);
    }
    // (the stud behind each light, half lit: the chase reads as moving, not blinking)
    g.globalAlpha = a0 * al * 0.45;
    for (let k = 0; k < lights; k++) {
      const i = (Math.floor(at + k * period) + n - 1) % n, x = BUF[i * 2], y = BUF[i * 2 + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      g.fillRect(x - P, y - P, 2 * P, 2 * P);
    }
  }
  g.globalAlpha = a0;
}
const count = (len) => Math.max(8, Math.round(len / GM.gap));

export function studRing(g, x, y, rx, ry, col, now, o) {
  const rot = (o && o.rot) || 0, wash = o && o.wash;
  if (wash && !rot) {   // (an ellipse filled in art-pixel rows)
    const X = snap(x), Y = snap(y), a0 = g.globalAlpha, v = o.view;
    g.globalAlpha = a0 * (wash === true ? GM.wash : wash); g.fillStyle = col;
    for (let dy = -Math.round(ry / P) * P; dy < ry; dy += P) {
      if (v && (Y + dy < v.y0 - P || Y + dy > v.y1)) continue;
      const k = 1 - ((dy + P / 2) / ry) ** 2; if (k <= 0) continue;
      const hw = Math.round(rx * Math.sqrt(k) / P) * P; if (hw > 0) g.fillRect(X - hw, Y + dy, hw * 2, P);
    }
    g.globalAlpha = a0;
  }
  // (evenly along the edge, not by angle: a long ellipse would bunch its studs at its ends)
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry))), n = count(per), step = per / n, c = Math.cos(rot), s = Math.sin(rot);
  N = 0;
  let t = 0, T = 0;
  for (let i = 0; i < n; i++) { const sp = Math.hypot(rx * Math.sin(T), ry * Math.cos(T)) || 1; T += step / sp; }   // (how far round the walk gets: scaled to a whole turn)
  const k = 6.283185307 / T;
  for (let i = 0; i < n; i++) {
    const ex = rx * Math.cos(t * k), ey = ry * Math.sin(t * k);
    put(x + ex * c - ey * s, y + ex * s + ey * c);
    t += step / (Math.hypot(rx * Math.sin(t), ry * Math.cos(t)) || 1);
  }
  plot(g, col, now, o);
}

export function studRect(g, x, y, hx, hy, a, col, now, o) {
  const c = Math.cos(a), s = Math.sin(a), wash = o && o.wash;
  if (wash) {   // (the box's rows: where each row of art pixels crosses its four edges)
    const a0 = g.globalAlpha, ey = Math.abs(hx * s) + Math.abs(hy * c), Y0 = snap(y - ey);
    g.globalAlpha = a0 * (wash === true ? GM.wash : wash); g.fillStyle = col;
    for (let ry = Y0; ry < y + ey; ry += P) {
      // (a point at height dy in the box's own frame: u * s + w * c = dy; |u| <= hx, |w| <= hy -> the span of x = u * c - w * s)
      const dy = ry + P / 2 - y;
      let lo = Infinity, hi = -Infinity;
      if (Math.abs(c) > 1e-6) for (const u of [-hx, hx]) { const w = (dy - u * s) / c; if (Math.abs(w) <= hy) { const px = u * c - w * s; if (px < lo) lo = px; if (px > hi) hi = px; } }
      if (Math.abs(s) > 1e-6) for (const w of [-hy, hy]) { const u = (dy - w * c) / s; if (Math.abs(u) <= hx) { const px = u * c - w * s; if (px < lo) lo = px; if (px > hi) hi = px; } }
      if (Math.abs(c) <= 1e-6 && Math.abs(dy) <= hx) { lo = -hy; hi = hy; }
      if (Math.abs(s) <= 1e-6 && Math.abs(dy) <= hy) { lo = -hx; hi = hx; }
      if (hi - lo >= P) g.fillRect(snap(x + lo), ry, snap(x + hi) - snap(x + lo), P);
    }
    g.globalAlpha = a0;
  }
  N = 0;
  const nx = Math.max(1, Math.round(2 * hx / GM.gap)), ny = Math.max(1, Math.round(2 * hy / GM.gap));
  const at = (u, w) => put(x + u * c - w * s, y + u * s + w * c);
  for (let i = 0; i < nx; i++) at(-hx + 2 * hx * i / nx, -hy);
  for (let i = 0; i < ny; i++) at(hx, -hy + 2 * hy * i / ny);
  for (let i = 0; i < nx; i++) at(hx - 2 * hx * i / nx, hy);
  for (let i = 0; i < ny; i++) at(-hx, hy - 2 * hy * i / ny);
  plot(g, col, now, o);
}

// along a line of points (pts: x0, y0, x1, y1, ... - n points), a stud every GM.gap; o.closed: back round to the first
export function studPath(g, pts, n, col, now, o) {
  N = 0;
  const closed = o && o.closed, m = closed ? n : n - 1;
  let carry = 0;
  for (let i = 0; i < m; i++) {
    const ax = pts[i * 2], ay = pts[i * 2 + 1], j = (i + 1) % n, dx = pts[j * 2] - ax, dy = pts[j * 2 + 1] - ay, len = Math.hypot(dx, dy);
    if (!len) continue;
    let d = carry;
    for (; d < len; d += GM.gap) put(ax + dx * d / len, ay + dy * d / len);
    carry = d - len;
  }
  if (!closed && n > 1 && carry > GM.gap / 2) put(pts[n * 2 - 2], pts[n * 2 - 1]);
  plot(g, col, now, o);
}

// a pixel chevron pointing along a (the nearest of the four ways), s art pixels to a side, its dark edge under it
export function chevron(g, x, y, a, s, col) {
  const q = ((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4, fx = q === 0 ? 1 : q === 2 ? -1 : 0, fy = q === 1 ? 1 : q === 3 ? -1 : 0;
  const X = snap(x), Y = snap(y);
  for (let pass = 0; pass < 2; pass++) {
    g.fillStyle = pass ? col : GM.seat;
    const o = pass ? 0 : P;
    for (let k = -s; k <= s; k++) {
      const back = Math.abs(k) * P;   // (each row a step further back from the point)
      const px = X + fx * (s * P - back) + (fy ? k * P : 0), py = Y + fy * (s * P - back) + (fx ? k * P : 0);
      g.fillRect(px - (fx ? P : 0) + o, py - (fy ? P : 0) + o, fx ? 2 * P : P, fy ? 2 * P : P);
    }
  }
}
