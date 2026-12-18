// The Grand Theatre as this page sees it (loaded lazily near the cinema: main.js drawCinema). Inside a screen room the
// room is dark and the film on (the one you're watching in your seat, else the audience's) plays on the screen -
// invented films drawn as plain shapes of coloured light, cutting from shot to shot (the title first, THE END last) -
// and its light falls on the seats. The server decides everything (server/systems/cinema.js: the 'me' payload's cine);
// this only keeps each film's clock between 'me' updates.
import { FILMS } from '../shared/films.js';
import { reel } from './filmreel.js';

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
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// one frame of an invented film in the screen's rect, t seconds in: the title card, shots of plain shapes that cut every
// 6 s, THE END. Returns the colour its light throws on the room. (Also the Starlite Drive-In's: client/drivein.js - its
// own creature features and westerns, shared/drivein.js FEATURES.)
// (And the TV's at home: client/hometv.js - every film there is, shared/hometv.js LIBRARY.)
export function film(g, x, y, w, h, t, f, len) {
  // (12-16: the films made to feel like films - client/filmreel.js: a story in shots, faces, lines, the credits)
  const light = reel(g, x, y, w, h, t, f, len);
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);   // (the screen's edge)
  return light;
}
