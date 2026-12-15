// The Grand Theatre as this page sees it (loaded lazily near the cinema: main.js drawCinema). Inside a screen room the
// room is dark and the film on (the one you're watching in your seat, else the audience's) plays on the screen -
// invented films drawn as plain shapes of coloured light, cutting from shot to shot (the title first, THE END last) -
// and its light falls on the seats. The server decides everything (server/systems/cinema.js: the 'me' payload's cine);
// this only keeps each film's clock between 'me' updates.
import { FILMS } from '../shared/films.js';

const TAU = Math.PI * 2;

export class CinemaView {
  constructor(S) { this.S = S; this.clocks = []; this.camK = 0; this.camT = 0; }
  // Sat watching: the camera eases up between your seat and the screen, so the whole screen is in view (one screen,
  // the shape of a real one since 12-02 - a big one from the back rows); null when you're not in a seat
  cam(tx, ty) {
    const S = this.S, C = S.map && S.map.cinema, me = S.me && S.me.cine, R = C && me && me.room >= 0 ? C.rooms[me.room] : null;
    const now = performance.now() / 1000, dt = Math.min(0.1, now - (this.camT || now));
    this.camT = now;
    this.camK = Math.max(0, Math.min(1, this.camK + (R ? dt : -dt) / 0.9));
    if (!this.camK || !(R || this.R)) return null;
    if (R) this.R = R;
    const Q = this.R, top = Q.backEdge - Q.screen.lift - Q.screen.h - 14, e = this.camK * this.camK * (3 - 2 * this.camK);
    const x = tx * 0.4 + ((Q.screen.x0 + Q.screen.x1) / 2) * 0.6, y = (top + ty + 24) / 2;
    return [tx + (x - tx) * e, ty + (y - ty) * e];
  }
  draw(g, F, ctx) {
    const S = this.S, C = S.map.cinema, b = ctx.walkInAt(F.sp.x, F.sp.y);
    if (!C || !b || b.id !== C.b) { this.clocks = []; return; }
    const now = performance.now() / 1000, me = S.me && S.me.cine;
    for (const R of C.rooms) {
      // what's on in this room (yours in your seat, else what the room's audience is watching), its clock kept here
      const show = me ? (me.room >= 0 ? (me.room === R.i ? [me.film, me.at] : null) : me.shows && me.shows[R.i]) : null;
      let k = this.clocks[R.i];
      if (!show) k = null;
      else if (!k || k.film !== show[0] || Math.abs(now - k.t0 - show[1]) > 2) k = { film: show[0], t0: now - show[1] };
      this.clocks[R.i] = k;
      const inRoom = F.sp.x >= R.x0 && F.sp.x < R.x1 && F.sp.y >= R.y0 - 8 && F.sp.y < R.y1 + 8;
      if (!inRoom && !(me && me.room === R.i)) continue;
      const sx = R.screen.x0, sw = R.screen.x1 - R.screen.x0, sh = R.screen.h, sy = R.backEdge - R.screen.lift - sh;
      g.save();
      // the dark (the house lights down while a film plays)
      g.fillStyle = k ? 'rgba(4,4,12,.6)' : 'rgba(6,6,14,.38)';
      g.fillRect(R.x0, sy - 6, R.x1 - R.x0, R.y1 - sy + 6);
      if (k) {
        const light = film(g, sx, sy, sw, sh, now - k.t0, FILMS[k.film] || FILMS[0], (me && me.len) || 75);
        // the screen's light on the audience: a soft fan from the screen over the seats
        const gr = g.createLinearGradient(0, R.backEdge - R.screen.lift, 0, R.y1);
        gr.addColorStop(0, rgba(light, 0.4)); gr.addColorStop(1, rgba(light, 0));
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(sx, R.backEdge - R.screen.lift); g.lineTo(sx + sw, R.backEdge - R.screen.lift); g.lineTo(R.x1, R.y1); g.lineTo(R.x0, R.y1); g.closePath(); g.fill();
        g.globalCompositeOperation = 'source-over';
      } else {
        // between films: the screen pale under the house lights
        g.fillStyle = 'rgba(200,206,220,.18)'; g.fillRect(sx, sy, sw, sh);
      }
      g.restore();
    }
  }
}

// a flying saucer at (x, y): the hull, the dome, the lights running round its rim
function saucer(g, x, y, k, t, lit, acc) {
  g.fillStyle = '#c8ccd8'; g.beginPath(); g.ellipse(x, y, 16 * k, 4.5 * k, 0, 0, TAU); g.fill();
  g.fillStyle = lit; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(x, y - 3 * k, 6 * k, 5 * k, 0, Math.PI, TAU); g.fill(); g.globalAlpha = 1;
  for (let i = 0; i < 6; i++) { const a = t * 4 + i * 1.05, c = Math.cos(a); if (Math.sin(a) < 0) continue; g.fillStyle = i % 2 ? acc : lit; g.fillRect(x + c * 13 * k - 1, y + 1, 2, 2); }
}
// between the features (the drive-in's intermission, client/drivein.js): the card - TONIGHT before the first, else
// INTERMISSION; a popcorn box and a soda dancing for the snack bar; what's next and how long till it. Returns its light.
export function intermission(g, x, y, w, h, toGo, next, first, t) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#3a0c14'; g.fillRect(x, y, w, h);
  g.fillStyle = '#ffd23a'; g.globalAlpha = 0.25; for (let k = 0; k < 10; k++) g.fillRect(x + ((k * w / 10 + t * 20) % w), y, 2, h); g.globalAlpha = 1;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffd23a'; fit(g, first ? 'TONIGHT AT THE STARLITE' : 'INTERMISSION', Math.max(7, Math.round(h / 7)), w * 0.92, 'bold ');
  g.fillText(first ? 'TONIGHT AT THE STARLITE' : 'INTERMISSION', x + w / 2, y + h * 0.16);
  // the snack bar's dancers
  const bob = (k) => Math.abs(Math.sin(t * 4 + k)) * h * 0.06;
  const px = x + w * 0.22, py = y + h * 0.62 - bob(0);
  g.fillStyle = '#e8e2d0'; g.fillRect(px - 8, py - 12, 16, 18); g.fillStyle = '#c8262b'; g.fillRect(px - 6, py - 12, 3, 18); g.fillRect(px + 3, py - 12, 3, 18);
  g.fillStyle = '#fff6c0'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(px - 6 + k * 3, py - 14 - (k % 2) * 2, 2.5, 0, TAU); g.fill(); }
  const cx = x + w * 0.78, cy = y + h * 0.62 - bob(1.6);
  g.fillStyle = '#2350c8'; g.fillRect(cx - 6, cy - 12, 12, 18); g.fillStyle = '#e8e2d0'; g.fillRect(cx - 6, cy - 6, 12, 3); g.fillRect(cx + 1, cy - 20, 2, 9);
  g.fillStyle = '#ffffff'; fit(g, 'VISIT THE SNACK BAR!', Math.max(5, Math.round(h / 11)), w * 0.5);
  g.fillText('VISIT THE SNACK BAR!', x + w / 2, y + h * 0.4);
  if (next) {
    g.fillStyle = '#ffd23a'; fit(g, next.toUpperCase(), Math.max(5, Math.round(h / 10)), w * 0.5, 'bold ');
    g.fillText(next.toUpperCase(), x + w / 2, y + h * 0.62);
    g.font = `${Math.max(5, Math.round(h / 11))}px serif`;
    const s = Math.max(0, Math.ceil(toGo));
    g.fillStyle = '#e8e2d0'; g.fillText(`STARTS IN ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, x + w / 2, y + h * 0.82);
  }
  g.restore();
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  return [200, 60, 40];
}

// the font at size px, smaller if the text would run wider than maxW
function fit(g, text, size, maxW, wt = '') {
  g.font = `${wt}${size}px serif`;
  const tw = g.measureText(text).width;
  if (tw > maxW) g.font = `${wt}${Math.max(4, Math.floor(size * maxW / tw))}px serif`;
}
const hexRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lum = (h) => { const [r, g, b] = hexRGB(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// one frame of an invented film in the screen's rect, t seconds in: the title card, shots of plain shapes that cut every
// 6 s, THE END. Returns the colour its light throws on the room. (Also the Starlite Drive-In's: client/drivein.js - its
// own creature features and westerns, shared/drivein.js FEATURES.)
// (And the TV's at home: client/hometv.js - every film there is, shared/hometv.js LIBRARY.)
export function film(g, x, y, w, h, t, f, len) {
  const [sky, lit, fig, acc] = f.pal, shot = Math.floor(t / 6), u = (t % 6) / 6;
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = sky; g.fillRect(x, y, w, h);
  let light = hexRGB(lit);
  if (t < 4 || t > len - 3) {
    // the title card / the end
    const end = t > 4;
    g.fillStyle = lit; g.globalAlpha = Math.min(1, end ? (len - t) : t, 1);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    fit(g, end ? 'THE END' : f.title.toUpperCase(), Math.max(7, Math.round(h / 5)), w * 0.92, 'bold ');
    g.fillText(end ? 'THE END' : f.title.toUpperCase(), x + w / 2, y + h * 0.45);
    if (!end) { fit(g, f.tag, Math.max(5, Math.round(h / 9)), w * 0.92); g.fillStyle = Math.abs(lum(fig) - lum(sky)) < 0.2 ? acc : fig; g.fillText(f.tag, x + w / 2, y + h * 0.72); }   // (the figure's colour - or, a dark figure on a dark sky, the accent's: 12-14's films)
    g.globalAlpha = 1;
    light = hexRGB(fig).map((c) => c * 0.6);
  } else if (f.kind === 'chase') {
    // a night city: towers against the glow, a car racing along the waterfront, its lights streaking
    g.fillStyle = lit; g.globalAlpha = 0.35; g.fillRect(x, y + h * 0.5, w, h * 0.1); g.globalAlpha = 1;
    for (let k = 0; k < 9; k++) { const bx = x + ((k * 23 - t * (shot % 2 ? 30 : 14)) % (w + 30) + w + 30) % (w + 30) - 15, bh = h * (0.25 + ((k * 37) % 5) * 0.06); g.fillStyle = '#05060c'; g.fillRect(bx, y + h * 0.6 - bh, 14, bh); g.fillStyle = acc; for (let r = 0; r < 3; r++) g.fillRect(bx + 3 + (r % 2) * 6, y + h * 0.6 - bh + 4 + r * 6, 2, 2); }
    g.fillStyle = '#0a0c18'; g.fillRect(x, y + h * 0.6, w, h * 0.4);
    const cx = x + w * (shot % 2 ? 1 - u : u) * 1.2 - w * 0.1, cy = y + h * 0.74;
    g.fillStyle = fig; g.fillRect(cx - 12, cy - 4, 24, 7); g.fillRect(cx - 6, cy - 8, 12, 5);
    g.fillStyle = lit; g.globalAlpha = 0.6; g.fillRect(shot % 2 ? cx + 12 : cx - 40, cy - 2, 28, 2); g.globalAlpha = 1;
    light = hexRGB(shot % 2 ? lit : fig);
  } else if (f.kind === 'sea') {
    // a lighthouse on its rock, the beam sweeping, the waves rolling in
    const lx = x + w * (0.3 + (shot % 3) * 0.2), base = y + h * 0.7;
    g.fillStyle = '#0c1626'; g.beginPath(); g.ellipse(lx, base + 2, 18, 6, 0, 0, TAU); g.fill();
    g.fillStyle = fig; g.fillRect(lx - 4, base - 22, 8, 22); g.fillStyle = acc; g.fillRect(lx - 4, base - 16, 8, 3); g.fillRect(lx - 4, base - 8, 8, 3);
    const a = Math.sin(t * 1.4) * 1.3;
    g.fillStyle = lit; g.globalAlpha = 0.45; g.beginPath(); g.moveTo(lx, base - 24); g.lineTo(lx + Math.cos(a) * w, base - 24 + Math.sin(a) * 18 - 8); g.lineTo(lx + Math.cos(a) * w, base - 24 + Math.sin(a) * 18 + 8); g.closePath(); g.fill(); g.globalAlpha = 1;
    g.fillStyle = lit; g.beginPath(); g.arc(lx, base - 24, 2.5, 0, TAU); g.fill();
    g.fillStyle = acc; for (let k = 0; k < 3; k++) { const wy = base + 4 + k * 5; g.beginPath(); for (let wx = 0; wx <= w; wx += 6) g.lineTo(x + wx, wy + Math.sin(wx * 0.15 + t * 2 + k) * 2); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill(); }
    light = hexRGB(Math.sin(t * 1.4) > 0.6 ? lit : acc);
  } else if (f.kind === 'space') {
    // stars drifting by, a ringed planet, a rider swinging a lasso of light
    for (let k = 0; k < 24; k++) { g.fillStyle = k % 5 ? '#c8d0ff' : acc; g.fillRect(x + ((k * 41 + t * (8 + k % 3 * 6)) % w), y + ((k * 29) % h), 1, 1); }
    const px = x + w * (0.7 - (shot % 2) * 0.4), py = y + h * 0.4;
    g.fillStyle = lit; g.beginPath(); g.arc(px, py, h * 0.22, 0, TAU); g.fill();
    g.strokeStyle = acc; g.lineWidth = 2; g.beginPath(); g.ellipse(px, py, h * 0.36, h * 0.08, -0.3, 0, TAU); g.stroke();
    const rx = x + w * (0.25 + u * 0.2), ry = y + h * 0.7 + Math.sin(t * 2) * 3;
    g.fillStyle = fig; g.beginPath(); g.arc(rx, ry - 6, 3, 0, TAU); g.fill(); g.fillRect(rx - 2, ry - 3, 4, 7);
    g.strokeStyle = fig; g.lineWidth = 1; g.beginPath(); g.ellipse(rx + 4, ry - 14, 9, 3, t * 3, 0, TAU); g.stroke();
    light = hexRGB(lit);
  } else if (f.kind === 'monster') {
    // a little desert town at night, a cactus the size of a water tower stomping through it, searchlights, cars fleeing
    const wide = shot % 3 !== 1, ground = y + h * 0.78;
    for (let k = 0; k < 18; k++) { g.fillStyle = '#c8d0ff'; g.fillRect(x + ((k * 53) % w), y + ((k * 31) % (h * 0.5)), 1, 1); }
    if (wide) {
      for (let k = 0; k < 2; k++) { const a = Math.sin(t * (0.9 + k * 0.4) + k * 2) * 0.5; g.fillStyle = lit; g.globalAlpha = 0.16; g.beginPath(); g.moveTo(x + w * (0.2 + k * 0.6), ground); g.lineTo(x + w * (0.2 + k * 0.6) + Math.sin(a) * h - 8, y); g.lineTo(x + w * (0.2 + k * 0.6) + Math.sin(a) * h + 8, y); g.closePath(); g.fill(); g.globalAlpha = 1; }
      const cx = x + w * (shot % 2 ? 0.75 - u * 0.4 : 0.25 + u * 0.4), step = Math.abs(Math.sin(t * 3)) * 3, ch = h * 0.62;
      g.fillStyle = fig;
      g.fillRect(cx - 7, ground - ch + step, 14, ch);                                            // (the trunk)
      g.fillRect(cx - 20, ground - ch * 0.62 + step, 13, 6); g.fillRect(cx - 20, ground - ch * 0.85 + step, 6, ch * 0.25);   // (an arm up)
      g.fillRect(cx + 7, ground - ch * 0.5 + step, 12, 6); g.fillRect(cx + 13, ground - ch * 0.72 + step, 6, ch * 0.24);
      g.fillStyle = acc; g.fillRect(cx - 4, ground - ch * 0.86 + step, 3, 2); g.fillRect(cx + 2, ground - ch * 0.86 + step, 3, 2);   // (its eyes)
      g.fillStyle = '#05060c';
      for (let k = 0; k < 7; k++) { const bx = x + k * w / 7 + 3, bh = h * (0.08 + ((k * 29) % 4) * 0.03); g.fillRect(bx, ground - bh, w / 7 - 6, bh); g.fillStyle = lit; if ((k + shot) % 2) g.fillRect(bx + 3, ground - bh + 3, 2, 2); g.fillStyle = '#05060c'; }
      g.fillStyle = '#0a0812'; g.fillRect(x, ground, w, y + h - ground);
      for (let k = 0; k < 3; k++) { const vx = x + ((k * 47 + t * 60) % (w + 20)) - 10; g.fillStyle = '#e8e2d0'; g.fillRect(vx, ground + 5 + k * 3, 8, 3); g.fillStyle = lit; g.fillRect(vx + 8, ground + 6 + k * 3, 3, 1); }
    } else {
      // the close-up: the spines, the glare, the roar
      const sh = Math.sin(t * 40) * (u > 0.5 ? 1.5 : 0);
      g.fillStyle = fig; g.fillRect(x + w * 0.25 + sh, y, w * 0.5, h);
      g.fillStyle = '#e8e2d0'; for (let k = 0; k < 14; k++) g.fillRect(x + w * 0.25 + ((k * 37) % (w * 0.5)) + sh, y + ((k * 23) % h), 2, 1);
      g.fillStyle = acc; g.beginPath(); g.ellipse(x + w * 0.4 + sh, y + h * 0.35, 6, 4, 0, 0, TAU); g.ellipse(x + w * 0.6 + sh, y + h * 0.35, 6, 4, 0, 0, TAU); g.fill();
      g.fillStyle = '#05060c'; g.beginPath(); g.ellipse(x + w * 0.5 + sh, y + h * 0.65, 12, 3 + Math.min(1, u * 2) * 9, 0, 0, TAU); g.fill();
    }
    light = hexRGB(wide ? lit : acc);
  } else if (f.kind === 'saucer') {
    // a field under the stars, a cow, a saucer over it - the beam, up she goes; or the saucer streaking across
    for (let k = 0; k < 26; k++) { g.fillStyle = k % 6 ? '#c8d0ff' : acc; g.fillRect(x + ((k * 41) % w), y + ((k * 29) % (h * 0.6)), 1, 1); }
    const ground = y + h * 0.8;
    g.fillStyle = '#0a1a10'; g.fillRect(x, ground, w, y + h - ground);
    if (shot % 2 === 0) {
      const sx = x + w * 0.5 + Math.sin(t * 0.8) * w * 0.1, sy = y + h * 0.22 + Math.sin(t * 2.1) * 2, lift = Math.min(1, u * 1.25);
      g.fillStyle = lit; g.globalAlpha = 0.28; g.beginPath(); g.moveTo(sx - 8, sy + 4); g.lineTo(sx + 8, sy + 4); g.lineTo(sx + 26, ground + 2); g.lineTo(sx - 26, ground + 2); g.closePath(); g.fill(); g.globalAlpha = 1;
      const cy = ground - 6 - lift * (ground - sy - 18);
      g.fillStyle = fig; g.fillRect(sx - 9, cy - 5, 18, 8); g.fillRect(sx + 7, cy - 8, 6, 5);   // (the cow, legs dangling)
      g.fillStyle = '#05060c'; g.fillRect(sx - 6, cy - 4, 4, 3); g.fillRect(sx + 1, cy - 2, 4, 3); g.fillRect(sx - 8, cy + 3, 2, 3 + lift * 2); g.fillRect(sx + 5, cy + 3, 2, 3 + lift * 2);
      saucer(g, sx, sy, 1, t, lit, acc);
      light = hexRGB(lit);
    } else {
      const sx = x - 30 + (w + 60) * u, sy = y + h * (0.5 - u * 0.25);
      g.fillStyle = lit; g.globalAlpha = 0.3; g.fillRect(sx - 60, sy - 1, 50, 2); g.globalAlpha = 1;
      saucer(g, sx, sy, 0.8, t, lit, acc);
      g.fillStyle = '#05060c'; for (let k = 0; k < 4; k++) g.fillRect(x + w * (0.1 + k * 0.22), ground - 10, 14, 10);   // (the farm's sheds)
      light = hexRGB(acc).map((c) => c * 0.7);
    }
  } else if (f.kind === 'western') {
    // sundown on the main street: the sun, the false fronts, two gunfighters, a tumbleweed - and the draw
    const ground = y + h * 0.74, g2 = g.createLinearGradient(0, y, 0, ground);
    g2.addColorStop(0, sky); g2.addColorStop(1, lit);
    g.fillStyle = g2; g.fillRect(x, y, w, ground - y);
    g.fillStyle = lit; g.beginPath(); g.arc(x + w * 0.5, ground - 4 + u * 4, h * 0.2, 0, TAU); g.fill();
    g.fillStyle = fig;
    for (const [fx, fw, fh] of [[0.02, 0.16, 0.34], [0.2, 0.12, 0.26], [0.7, 0.14, 0.3], [0.86, 0.13, 0.38]]) g.fillRect(x + w * fx, ground - h * fh, w * fw, h * fh);
    g.fillStyle = '#5a3a20'; g.fillRect(x, ground, w, y + h - ground);
    const close = shot % 3 === 1, d = close ? 0.18 : 0.32;
    for (const [k, fx] of [[-1, 0.5 - d], [1, 0.5 + d]]) {
      const px = x + w * fx, hh = close ? h * 0.5 : h * 0.3, top = ground + 2 - hh;
      g.fillStyle = fig; g.fillRect(px - hh * 0.09, top + hh * 0.2, hh * 0.18, hh * 0.8); g.beginPath(); g.arc(px, top + hh * 0.12, hh * 0.1, 0, TAU); g.fill();
      g.fillRect(px - hh * 0.2, top + hh * 0.04, hh * 0.4, hh * 0.04);   // (the hat's brim)
      if (u > 0.82 && (k < 0) === (shot % 2 === 0)) { g.fillStyle = '#fff6c0'; g.beginPath(); g.arc(px - k * hh * 0.25, top + hh * 0.5, 3 + (u - 0.82) * 20, 0, TAU); g.fill(); light = [255, 246, 192]; }
    }
    const tw = x + ((t * 22) % (w + 20)) - 10, ty0 = ground + 6 - Math.abs(Math.sin(t * 4)) * 5;
    g.strokeStyle = '#a07040'; g.lineWidth = 1; g.beginPath(); g.arc(tw, ty0, 4, 0, TAU); g.arc(tw, ty0, 2, 1, 5); g.stroke();
    if (!(u > 0.82)) light = hexRGB(lit);
  } else if (f.kind === 'surf') {
    // a summer beach: the sun, the swell rolling in, a surfer riding the face; a beach party on the sand
    g.fillStyle = lit; g.beginPath(); g.arc(x + w * 0.8, y + h * 0.2, h * 0.12, 0, TAU); g.fill();
    const sea = y + h * 0.45;
    g.fillStyle = fig; g.fillRect(x, sea, w, h - (sea - y));
    if (shot % 3 !== 2) {
      const cx = x + w * (shot % 2 ? 1 - u : u), crest = sea + h * 0.08;
      g.fillStyle = '#2a6aa8'; g.beginPath(); g.moveTo(x, y + h); for (let wx = 0; wx <= w; wx += 4) g.lineTo(x + wx, crest + Math.sin(wx * 0.06 - t * 2) * 4 + (wx < cx - x ? 6 : 0)); g.lineTo(x + w, y + h); g.closePath(); g.fill();
      g.fillStyle = '#e8f4ff'; for (let wx = 0; wx <= w; wx += 3) g.fillRect(x + wx, crest + Math.sin(wx * 0.06 - t * 2) * 4 - 1, 2, 2);
      const by = crest + h * 0.12 + Math.sin(t * 3) * 2;
      g.fillStyle = acc; g.fillRect(cx - 9, by, 18, 3);                                            // (the board)
      g.fillStyle = '#3a2010'; g.fillRect(cx - 2, by - 13, 4, 10); g.beginPath(); g.arc(cx, by - 15, 3, 0, TAU); g.fill();
      g.fillRect(cx - 8, by - 11, 16, 2);                                                          // (arms out)
    } else {
      g.fillStyle = '#f0d890'; g.fillRect(x, y + h * 0.66, w, h * 0.34);
      g.fillStyle = acc; g.beginPath(); g.moveTo(x + w * 0.2, y + h * 0.5); g.lineTo(x + w * 0.36, y + h * 0.62); g.lineTo(x + w * 0.04, y + h * 0.62); g.closePath(); g.fill();
      g.fillStyle = '#5a3a20'; g.fillRect(x + w * 0.2 - 1, y + h * 0.5, 2, h * 0.3);
      for (let k = 0; k < 4; k++) { const dx = x + w * (0.48 + k * 0.12), jump = Math.abs(Math.sin(t * 5 + k)) * 5; g.fillStyle = [acc, '#3a2010', lit, '#e8e2d0'][k]; g.fillRect(dx - 2, y + h * 0.72 - jump, 5, 12); g.beginPath(); g.arc(dx + 0.5, y + h * 0.69 - jump, 3, 0, TAU); g.fill(); }
    }
    light = hexRGB(sky);
  } else if (f.kind === 'heist') {
    // (12-14: eight more films.) A vault's round door, its wheel turning, the beams across the floor before it, a figure
    // coming down on a line; every third shot the van away through the night
    if (shot % 3 !== 2) {
      g.fillStyle = '#1a2030'; g.fillRect(x, y + h * 0.84, w, h * 0.16);
      const vx = x + w * 0.72, vy = y + h * 0.48, R = h * 0.3;
      g.fillStyle = fig; g.beginPath(); g.arc(vx, vy, R, 0, TAU); g.fill();
      g.fillStyle = '#5a6070'; g.beginPath(); g.arc(vx, vy, R * 0.8, 0, TAU); g.fill();
      g.strokeStyle = fig; g.lineWidth = 2;
      for (let k = 0; k < 4; k++) { const a = t * 0.8 + k * TAU / 4; g.beginPath(); g.moveTo(vx, vy); g.lineTo(vx + Math.cos(a) * R * 0.62, vy + Math.sin(a) * R * 0.62); g.stroke(); }
      g.fillStyle = fig; g.beginPath(); g.arc(vx, vy, R * 0.16, 0, TAU); g.fill();
      g.strokeStyle = lit; g.lineWidth = 1; g.globalAlpha = 0.45 + 0.4 * Math.sin(t * 6);
      for (let k = 0; k < 5; k++) { const ly = y + h * (0.22 + k * 0.13); g.beginPath(); g.moveTo(x, ly + (k % 2 ? 7 : -7)); g.lineTo(x + w * 0.46, ly); g.stroke(); }
      g.globalAlpha = 1;
      const rx = x + w * 0.24, drop = y + h * (0.08 + Math.min(1, u * 1.3) * 0.42);
      g.strokeStyle = acc; g.beginPath(); g.moveTo(rx, y); g.lineTo(rx, drop); g.stroke();
      g.fillStyle = acc; g.beginPath(); g.arc(rx, drop + 3, 3, 0, TAU); g.fill(); g.fillRect(rx - 2, drop + 6, 4, 9); g.fillRect(rx - 6, drop + 8, 12, 2);
      light = hexRGB(Math.sin(t * 6) > 0 ? lit : fig).map((c) => c * 0.6);
    } else {
      for (let k = 0, n = Math.ceil((w + 30) / 33); k < n; k++) { const bx = x + (((k * 33 - t * 40) % (n * 33)) + n * 33) % (n * 33) - 15; g.fillStyle = '#05060c'; g.fillRect(bx, y + h * 0.26, 22, h * 0.46); g.fillStyle = acc; g.fillRect(bx + 4, y + h * (0.34 + (k % 3) * 0.1), 3, 3); }
      g.fillStyle = '#1a2030'; g.fillRect(x, y + h * 0.7, w, h * 0.3);
      const cx = x + w * 0.45 + Math.sin(t * 3) * 3, cy = y + h * 0.8;
      g.fillStyle = fig; g.fillRect(cx - 16, cy - 10, 32, 13); g.fillStyle = sky; g.fillRect(cx + 6, cy - 8, 8, 5);
      g.fillStyle = '#05060c'; g.fillRect(cx - 12, cy + 2, 6, 3); g.fillRect(cx + 6, cy + 2, 6, 3);
      g.fillStyle = lit; g.fillRect(cx - 18, cy - 5, 2, 3); g.fillStyle = acc; g.globalAlpha = 0.5; g.fillRect(cx + 16, cy - 4, 28, 3); g.globalAlpha = 1;
      light = hexRGB(acc).map((c) => c * 0.6);
    }
  } else if (f.kind === 'kungfu') {
    // a rooftop at sundown: the big sun, the roof's ridge, lanterns on their line, two fighters closing - and the kick
    g.fillStyle = lit; g.beginPath(); g.arc(x + w * 0.5, y + h * 0.52, h * 0.3, 0, TAU); g.fill();
    const roof = y + h * 0.74;
    g.fillStyle = fig; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, roof + 7); g.lineTo(x + w * 0.5, roof); g.lineTo(x + w, roof + 7); g.lineTo(x + w, y + h); g.closePath(); g.fill();
    g.strokeStyle = fig; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y + h * 0.12); g.quadraticCurveTo(x + w / 2, y + h * 0.24, x + w, y + h * 0.12); g.stroke();
    for (let k = 0; k < 5; k++) { const q = 0.1 + k * 0.2, lx = x + w * q, ly = y + h * (0.12 + 0.24 * q * (1 - q)) + Math.sin(t * 2 + k) * 1.5; g.fillStyle = acc; g.fillRect(lx - 3, ly, 6, 8); g.fillStyle = fig; g.fillRect(lx - 3, ly, 6, 1); g.fillRect(lx - 3, ly + 7, 6, 1); }
    const strike = u > 0.62 && u < 0.8, gap = (shot % 2 ? 0.12 : 0.2) - Math.min(0.07, u * 0.1);
    for (const k of [-1, 1]) {
      const px = x + w * (0.5 + k * gap), back = k > 0 && strike ? 5 : 0, top = roof - h * 0.34 + (k > 0 && strike ? 3 : 0);
      g.fillStyle = fig; g.beginPath(); g.arc(px + back, top, 4, 0, TAU); g.fill(); g.fillRect(px - 3 + back, top + 4, 6, h * 0.17);
      g.fillRect(px - 5 + back, top + 4 + h * 0.17, 3, h * 0.12); if (!(k < 0 && strike)) g.fillRect(px + 2 + back, top + 4 + h * 0.17, 3, h * 0.12);
      if (k < 0 && strike) g.fillRect(px, top + h * 0.15, w * gap * 1.75, 3);   // (the kick)
      else g.fillRect(px + (k < 0 ? 2 : -10) + back, top + 8, 8, 2);
    }
    light = strike ? [255, 240, 200] : hexRGB(lit);
  } else if (f.kind === 'deep') {
    // under the sea: the light coming down in shafts, the kelp swaying, bubbles - a whale gliding through; then a diver
    // and the lamp
    for (let k = 0; k < 4; k++) { const sx = x + w * (0.15 + k * 0.25) + Math.sin(t * 0.4 + k) * 6; g.fillStyle = lit; g.globalAlpha = 0.09; g.beginPath(); g.moveTo(sx - 4, y); g.lineTo(sx + 8, y); g.lineTo(sx + 32, y + h); g.lineTo(sx - 18, y + h); g.closePath(); g.fill(); }
    g.globalAlpha = 1;
    if (shot % 2 === 0) {
      const wx = x + w * (1.25 - u * 1.5), wy = y + h * 0.42 + Math.sin(t) * 4, L = w * 0.36;
      g.fillStyle = fig; g.beginPath(); g.ellipse(wx, wy, L / 2, h * 0.13, 0, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(wx + L * 0.42, wy); g.lineTo(wx + L * 0.64, wy - h * 0.11); g.lineTo(wx + L * 0.58, wy); g.lineTo(wx + L * 0.64, wy + h * 0.11); g.closePath(); g.fill();   // (the flukes)
      g.beginPath(); g.moveTo(wx - L * 0.1, wy + h * 0.1); g.lineTo(wx + L * 0.08, wy + h * 0.22); g.lineTo(wx + L * 0.1, wy + h * 0.1); g.closePath(); g.fill();
      g.fillStyle = lit; g.fillRect(wx - L * 0.36, wy - 2, 2, 2);
      g.fillStyle = '#12506e'; g.fillRect(wx - L * 0.46, wy + h * 0.05, L * 0.5, 1);
    } else {
      const dx = x + w * (0.18 + u * 0.5), dy = y + h * 0.5 + Math.sin(t * 2) * 3;
      g.fillStyle = acc; g.globalAlpha = 0.28; g.beginPath(); g.moveTo(dx + 8, dy); g.lineTo(dx + 70, dy - 18); g.lineTo(dx + 70, dy + 18); g.closePath(); g.fill(); g.globalAlpha = 1;
      g.fillStyle = '#e8e2d0'; g.fillRect(dx - 8, dy - 2, 14, 5); g.beginPath(); g.arc(dx + 8, dy, 3, 0, TAU); g.fill();
      g.fillStyle = acc; g.fillRect(dx - 15, dy - 1, 7, 2); g.fillRect(dx - 2, dy - 5, 6, 3);
    }
    for (let k = 0; k < 9; k++) { const kx = x + k * w / 8, sway = Math.sin(t * 1.2 + k) * 4; g.strokeStyle = fig; g.lineWidth = 3; g.beginPath(); g.moveTo(kx, y + h); g.quadraticCurveTo(kx + sway, y + h * 0.84, kx + sway * 1.6, y + h * (0.66 + (k % 3) * 0.06)); g.stroke(); }
    g.fillStyle = lit; for (let k = 0; k < 10; k++) { const bx = x + ((k * 47) % w), by = y + h - ((t * (14 + k * 3) + k * 31) % h); g.fillRect(bx + Math.sin(t * 2 + k) * 2, by, 2, 2); }
    light = hexRGB(lit).map((c) => c * 0.5);
  } else if (f.kind === 'race') {
    // race day: the stands and the crowd, the kerbs flashing by, two cars nose to tail - and the chequered flag
    g.fillStyle = '#3a3a46'; g.fillRect(x, y + h * 0.2, w, h * 0.22);
    for (let k = 0; k < 44; k++) { g.fillStyle = [fig, acc, lit, '#3a7ab0'][k % 4]; g.fillRect(x + ((k * 13) % w), y + h * (0.23 + ((k * 7) % 5) * 0.035), 2, 2); }
    g.fillStyle = '#5a9a4a'; g.fillRect(x, y + h * 0.42, w, h * 0.1);
    g.fillStyle = '#2a2a30'; g.fillRect(x, y + h * 0.52, w, h * 0.48);
    for (let k = 0, n = Math.ceil((w + 24) / 48) * 2; k < n; k++) { const kx = x + (((k * 24 - t * 170) % (n * 24)) + n * 24) % (n * 24) - 12; g.fillStyle = k % 2 ? fig : lit; g.fillRect(kx, y + h * 0.52, 12, 3); g.fillStyle = lit; g.fillRect(kx, y + h * 0.76, 10, 2); }
    const lead = Math.sin(t * 0.9) * w * 0.09;
    for (const [k, c, lane] of [[0, fig, 0.64], [1, acc, 0.88]]) {
      const cx = x + w * (k ? 0.4 : 0.6) + (k ? -lead : lead), cy = y + h * lane + Math.sin(t * 30 + k) * 0.6;
      g.fillStyle = c; g.fillRect(cx - 14, cy - 4, 28, 7); g.fillRect(cx - 4, cy - 7, 10, 4);
      g.fillStyle = '#0a0a0e'; g.fillRect(cx - 11, cy + 2, 6, 3); g.fillRect(cx + 6, cy + 2, 6, 3); g.fillStyle = lit; g.fillRect(cx - 18, cy - 5, 4, 2);
    }
    if (shot % 4 === 3) for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#0a0a0e' : lit; g.fillRect(x + w * 0.06 + i * 5 + Math.sin(t * 8 + j) * 2, y + h * 0.04 + j * 5, 5, 5); }
    light = hexRGB(sky);
  } else if (f.kind === 'haunt') {
    // the house on its hill under a big moon: one window lit, bats out of the eaves, the lightning - and now and then
    // something pale along the fence
    const flash = (t % 6) > 5.2 && Math.sin(t * 40) > 0;
    if (flash) { g.fillStyle = lit; g.globalAlpha = 0.32; g.fillRect(x, y, w, h); g.globalAlpha = 1; }
    g.fillStyle = lit; g.beginPath(); g.arc(x + w * 0.76, y + h * 0.26, h * 0.15, 0, TAU); g.fill();
    g.fillStyle = fig; g.beginPath(); g.moveTo(x, y + h); g.quadraticCurveTo(x + w * 0.42, y + h * 0.5, x + w, y + h * 0.88); g.lineTo(x + w, y + h); g.closePath(); g.fill();
    const hx = x + w * 0.36, hy = y + h * 0.7;
    g.fillRect(hx - 20, hy - 30, 40, 32); g.beginPath(); g.moveTo(hx - 25, hy - 30); g.lineTo(hx, hy - 50); g.lineTo(hx + 25, hy - 30); g.closePath(); g.fill();
    g.fillRect(hx + 8, hy - 60, 9, 32); g.beginPath(); g.moveTo(hx + 5, hy - 60); g.lineTo(hx + 12.5, hy - 73); g.lineTo(hx + 20, hy - 60); g.closePath(); g.fill();   // (the tower)
    g.fillStyle = acc; g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3); g.fillRect(hx - 12, hy - 22, 6, 8); g.globalAlpha = 1; g.fillStyle = lit; g.fillRect(hx + 10, hy - 54, 4, 5);
    for (let k = 0; k < 14; k++) { g.fillStyle = fig; g.fillRect(x + w * 0.6 + k * 7, y + h * 0.82 + k * 0.5, 2, 9); }
    g.fillStyle = '#3a3458'; for (let k = 0; k < 5; k++) { const bx = x + ((t * (26 + k * 6) + k * 60) % (w + 20)) - 10, by = y + h * (0.14 + k * 0.05) + Math.sin(t * 5 + k) * 4, fl = Math.sin(t * 16 + k) * 2; g.fillRect(bx - 4, by + fl, 3, 1); g.fillRect(bx + 1, by - fl, 3, 1); g.fillRect(bx - 1, by, 2, 2); }
    if (shot % 2) {
      const gx = x + w * (0.98 - u * 0.4), gy = y + h * 0.72 + Math.sin(t * 2) * 3;
      g.fillStyle = lit; g.globalAlpha = 0.55; g.beginPath(); g.arc(gx, gy, 6, Math.PI, 0); g.lineTo(gx + 6, gy + 12); g.lineTo(gx + 2, gy + 9); g.lineTo(gx - 2, gy + 12); g.lineTo(gx - 6, gy + 9); g.closePath(); g.fill(); g.globalAlpha = 1;
      g.fillStyle = fig; g.fillRect(gx - 3, gy - 2, 2, 2); g.fillRect(gx + 1, gy - 2, 2, 2);
    }
    light = flash ? [220, 225, 255] : hexRGB(acc).map((c) => c * 0.35);
  } else if (f.kind === 'noir') {
    // rain on a night street: one lamp and its cone of light, a figure in a hat under it, a car's lamps coming on slow
    const lx = x + w * 0.3, ground = y + h * 0.82;
    g.fillStyle = '#1c1c22'; g.fillRect(x, ground, w, y + h - ground);
    g.fillStyle = acc; g.globalAlpha = 0.17; g.beginPath(); g.moveTo(lx, y + h * 0.2); g.lineTo(lx + 44, ground + 4); g.lineTo(lx - 44, ground + 4); g.closePath(); g.fill(); g.globalAlpha = 1;
    g.fillStyle = '#2a2a32'; g.fillRect(lx - 1, y + h * 0.18, 3, ground - y - h * 0.18); g.fillRect(lx - 8, y + h * 0.17, 16, 3); g.fillStyle = acc; g.fillRect(lx - 4, y + h * 0.2, 8, 3);
    for (let k = 0; k < 4; k++) { g.fillStyle = '#16161c'; g.fillRect(x + w * (0.52 + k * 0.13), y + h * (0.2 + (k % 2) * 0.1), w * 0.11, ground - y - h * (0.2 + (k % 2) * 0.1)); g.fillStyle = k === 2 ? acc : '#2a2a32'; g.fillRect(x + w * (0.55 + k * 0.13), y + h * 0.4, 4, 5); }
    const px = lx + 16 + (shot % 2 ? u * 30 : 0);
    g.fillStyle = fig; g.fillRect(px - 5, ground - 26, 10, 26); g.beginPath(); g.arc(px, ground - 30, 4, 0, TAU); g.fill(); g.fillRect(px - 8, ground - 33, 16, 2); g.fillRect(px - 5, ground - 37, 10, 5);   // (the coat, the hat)
    g.fillStyle = acc; g.globalAlpha = (Math.sin(t * 1.5) + 1) / 2; g.fillRect(px + 6, ground - 27, 2, 2); g.globalAlpha = 1;
    if (shot % 3 === 2) {
      const cx = x + w * (1.1 - u * 0.5);
      g.fillStyle = lit; g.globalAlpha = 0.22; g.beginPath(); g.moveTo(cx, ground - 8); g.lineTo(cx - 90, ground - 22); g.lineTo(cx - 90, ground + 6); g.closePath(); g.fill(); g.globalAlpha = 1;
      g.fillStyle = fig; g.fillRect(cx, ground - 14, 40, 12); g.fillRect(cx + 8, ground - 22, 22, 9); g.fillStyle = lit; g.fillRect(cx - 1, ground - 10, 3, 3);
    }
    g.strokeStyle = lit; g.globalAlpha = 0.32; g.lineWidth = 1; g.beginPath();
    for (let k = 0; k < 46; k++) { const rx = x + ((k * 37 + t * 60) % (w + 20)) - 10, ry = y + ((k * 53 + t * 260) % h); g.moveTo(rx, ry); g.lineTo(rx - 2, ry + 7); }
    g.stroke(); g.globalAlpha = 1;
    light = hexRGB(acc).map((c) => c * 0.45);
  } else if (f.kind === 'pirate') {
    // a ship under a low moon on a rolling sea, her lanterns lit, a broadside's flash; every third shot the island
    g.fillStyle = lit; g.beginPath(); g.arc(x + w * 0.2, y + h * 0.26, h * 0.12, 0, TAU); g.fill();
    const sea = y + h * 0.68, sw = Math.sin(t * 1.3) * 3;
    if (shot % 3 === 2) {
      g.fillStyle = fig; g.beginPath(); g.ellipse(x + w * 0.8, sea + 2, w * 0.15, h * 0.08, 0, Math.PI, 0); g.fill(); g.fillRect(x + w * 0.82, sea - h * 0.3, 3, h * 0.24);
      for (let k = 0; k < 5; k++) { const a = -2.7 + k * 0.55; g.fillRect(x + w * 0.82 + Math.cos(a) * 13 - 2, sea - h * 0.3 + Math.sin(a) * 7 + 5, 6, 2); }
    }
    const cx = x + w * (0.22 + ((t * 0.03) % 0.4)), cy = sea - 4 + sw;
    g.fillStyle = fig; g.beginPath(); g.moveTo(cx - 26, cy - 6); g.lineTo(cx + 30, cy - 6); g.lineTo(cx + 22, cy + 7); g.lineTo(cx - 20, cy + 7); g.closePath(); g.fill();
    g.fillRect(cx - 9, cy - 42, 2, 38); g.fillRect(cx + 11, cy - 34, 2, 30);
    g.fillStyle = '#d8ccb0'; g.fillRect(cx - 18, cy - 38, 18, 13); g.fillRect(cx - 16, cy - 23, 14, 12); g.fillRect(cx + 4, cy - 30, 16, 13);
    g.fillStyle = fig; g.fillRect(cx - 9, cy - 48, 9, 5);   // (her colours)
    g.fillStyle = acc; g.fillRect(cx - 22, cy - 4, 2, 2); g.fillRect(cx + 24, cy - 4, 2, 2);
    const boom = u > 0.7 && u < 0.78;
    if (boom) { g.fillStyle = '#fff6c0'; g.beginPath(); g.arc(cx + 36, cy, 7, 0, TAU); g.fill(); }
    g.fillStyle = '#0e1a30'; g.beginPath(); g.moveTo(x, y + h); for (let wx = 0; wx <= w; wx += 5) g.lineTo(x + wx, sea + Math.sin(wx * 0.09 + t * 1.6) * 3 + Math.sin(wx * 0.03 - t) * 2); g.lineTo(x + w, y + h); g.closePath(); g.fill();
    g.fillStyle = lit; g.globalAlpha = 0.3; for (let k = 0; k < 6; k++) g.fillRect(x + w * 0.15 + k * 4 + Math.sin(t + k) * 3, sea + 8 + k * 4, 14 - k * 2, 1); g.globalAlpha = 1;
    light = boom ? [255, 246, 192] : hexRGB(lit).map((c) => c * 0.5);
  } else if (f.kind === 'dino') {
    // a valley at sunrise: the mountain smoking, the long necks grazing far off; then the big one running a jeep down
    g.fillStyle = lit; g.beginPath(); g.arc(x + w * 0.72, y + h * 0.5, h * 0.16, 0, TAU); g.fill();
    g.fillStyle = '#7a4a3a'; g.beginPath(); g.moveTo(x + w * 0.04, y + h * 0.7); g.lineTo(x + w * 0.22, y + h * 0.26); g.lineTo(x + w * 0.3, y + h * 0.26); g.lineTo(x + w * 0.5, y + h * 0.7); g.closePath(); g.fill();
    g.fillStyle = '#e8e2d0'; g.globalAlpha = 0.5;
    for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + w * 0.26 + Math.sin(t * 0.5 + k) * 4 + k * 3, y + h * (0.22 - k * 0.05) - ((t * 3) % 5), 5 + k * 2, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    const ground = y + h * 0.7;
    g.fillStyle = acc; g.fillRect(x, ground - 4, w, 6); g.fillStyle = fig; g.fillRect(x, ground, w, y + h - ground);
    if (shot % 2 === 0) {
      for (const [fx, sc] of [[0.62, 1], [0.84, 0.75]]) {
        const bx = x + w * fx, by = ground - 5, nod = Math.sin(t * 0.8 + fx * 9) * 3;
        g.fillStyle = fig; g.beginPath(); g.ellipse(bx, by - 7 * sc, 14 * sc, 7 * sc, 0, 0, TAU); g.fill(); g.fillRect(bx - 9 * sc, by - 4 * sc, 3 * sc, 10 * sc); g.fillRect(bx + 6 * sc, by - 4 * sc, 3 * sc, 10 * sc);
        g.lineWidth = 3 * sc; g.strokeStyle = fig; g.beginPath(); g.moveTo(bx - 10 * sc, by - 10 * sc); g.quadraticCurveTo(bx - 20 * sc, by - 26 * sc + nod, bx - 24 * sc, by - 36 * sc + nod); g.stroke();
        g.beginPath(); g.moveTo(bx + 12 * sc, by - 7 * sc); g.lineTo(bx + 27 * sc, by - 2 * sc); g.stroke();
      }
    } else {
      const jx = x + w * (0.3 + u * 0.6), jy = ground + 10 + Math.sin(t * 20) * 0.8, rx = jx - w * 0.3 + Math.sin(t * 2) * 4, step = Math.abs(Math.sin(t * 5)) * 4;
      g.fillStyle = '#e8e2d0'; g.fillRect(jx - 9, jy - 6, 18, 6); g.fillRect(jx - 3, jy - 10, 8, 4); g.fillStyle = '#0a0a0e'; g.fillRect(jx - 7, jy, 4, 3); g.fillRect(jx + 4, jy, 4, 3);
      g.fillStyle = '#2f5a2a'; g.beginPath(); g.ellipse(rx, jy - 22 + step, 20, 11, -0.3, 0, TAU); g.fill();
      g.fillRect(rx + 12, jy - 41 + step, 18, 11); g.fillRect(rx - 6, jy - 14 + step, 5, 16 - step); g.fillRect(rx + 4, jy - 14, 5, 16);
      g.beginPath(); g.moveTo(rx - 16, jy - 25 + step); g.lineTo(rx - 42, jy - 12 + step); g.lineTo(rx - 14, jy - 16 + step); g.closePath(); g.fill();   // (the tail)
      g.fillStyle = '#e8e2d0'; for (let k = 0; k < 4; k++) g.fillRect(rx + 17 + k * 3, jy - 31 + step, 2, 2);
      g.fillStyle = acc; g.fillRect(rx + 23, jy - 38 + step, 2, 2);
    }
    light = hexRGB(sky);
  } else {
    // a diner booth at night: the window and the moon, two figures leaning in, a heart rising now and then
    g.fillStyle = '#1a0c14'; g.fillRect(x, y + h * 0.65, w, h * 0.35);
    g.strokeStyle = acc; g.lineWidth = 2; g.strokeRect(x + w * 0.2, y + h * 0.12, w * 0.6, h * 0.45);
    g.fillStyle = fig; g.beginPath(); g.arc(x + w * (0.65 - (shot % 2) * 0.3), y + h * 0.28, 5, 0, TAU); g.fill();
    const lean = Math.min(1, u * 1.6) * 6;
    for (const [k, c] of [[-1, lit], [1, acc]]) { const fx = x + w / 2 + k * (16 - lean); g.fillStyle = c; g.beginPath(); g.arc(fx, y + h * 0.58, 5, 0, TAU); g.fill(); g.fillRect(fx - 5, y + h * 0.62, 10, h * 0.3); }
    if (shot % 3 === 2) { const hy = y + h * (0.5 - u * 0.4); g.fillStyle = lit; g.beginPath(); g.arc(x + w / 2 - 2, hy, 2.2, 0, TAU); g.arc(x + w / 2 + 2, hy, 2.2, 0, TAU); g.fill(); g.beginPath(); g.moveTo(x + w / 2 - 4, hy + 1); g.lineTo(x + w / 2 + 4, hy + 1); g.lineTo(x + w / 2, hy + 6); g.fill(); }
    light = hexRGB(lit);
  }
  // the grain and the odd scratch on the print
  g.fillStyle = 'rgba(255,255,255,.07)'; for (let k = 0; k < 2; k++) g.fillRect(x + ((t * 89 + k * 53) % w), y, 1, h);
  g.restore();
  // the screen's edge
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  return light;
}
