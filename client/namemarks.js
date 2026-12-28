// A title's symbol beside its plate over a name (the owner, 12-27: "The title symbol should be really cool (kind of like
// how the bounty symbol is when you have a bounty on you)"). Eleven by eleven, as the bounty's skull is, lit from the
// top left in the metal of the tier held - steel, bronze, silver - and at Master iridescent platinum (12-27 11:43, the
// owner: "even better looking that gold ... an iridescent platinum super premium looking title"): a platinum body under
// a drifting foil of pastel colours, a white glint now and then, two small twinkles and a soft halo (irid, twinkle). The dots
// come with the nameplate (np.s, np.st: server cosmetics.js, shared/rules-titles.js), so a new title needs no code here.
// Loaded by client/main.js the first time a symbol comes into view: the page's start-up code stays at its budget.
const RAMP = [   // light, body, shade, outline
  ['#eef2f8', '#9aa6b8', '#5f6b7d', '#141a24'],   // Novice: steel
  ['#ffd0a0', '#d0823f', '#8a4a1c', '#2a1408'],   // Skilled: bronze
  ['#ffffff', '#cfd8e3', '#8590a0', '#151a22'],   // Expert: silver
  ['#ffffff', '#e9eef6', '#aab4c6', '#1a1c2a'],   // Master: platinum (its colours are laid over it in title)
  ['#ffe795', '#f4b929', '#c47f12', '#2a1600'],   // gold: the top of a career's ladder, a season's plate (np.st 3 without np.m)
];
const made = new Map();
export function sprite(s, st) {
  const key = st + s;
  let c = made.get(key);
  if (c) return c;
  const n = Math.round(Math.sqrt(s.length)), R = RAMP[st] || RAMP[0];
  c = document.createElement('canvas'); c.width = n + 2; c.height = n + 2;
  const k = c.getContext('2d'), on = (x, y) => x >= 0 && y >= 0 && x < n && y < n && s[y * n + x] === '#';
  k.fillStyle = R[3];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) k.fillRect(x, y, 3, 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!on(x, y)) continue;
    k.fillStyle = !on(x - 1, y - 1) || !on(x, y - 1) ? R[0] : !on(x + 1, y + 1) || !on(x, y + 1) ? R[2] : R[1];
    k.fillRect(x + 1, y + 1, 1, 1);
  }
  made.set(key, c);
  return c;
}
// Master's symbol (12-27 12:03, the owner on the first try: "I'd like the platinum symbol to look better than that, it should
// be iridescent and kind of sparkle a bit maybe, nothing too visually distracting"): the platinum sprite is never plain -
// a foil of soft pink, lavender, ice blue, mint and pale gold lies across it on the slant and drifts slowly, so every
// pixel is tinted and the tints move; once every few seconds a narrow white glint crosses. Redrawn a few times a second
// on one small canvas a symbol (not every frame: it is a dozen pixels wide).
const FOIL = ['255,176,226', '206,178,255', '158,216,255', '168,255,220', '255,236,170'];
const IR = new Map();
function irid(s, now) {
  const step = Math.floor(now * 10);
  let e = IR.get(s);
  if (e && e.step === step) return e.c;
  const base = sprite(s, 3), n = base.width;
  if (!e) { e = { c: document.createElement('canvas'), step: -1 }; e.c.width = n; e.c.height = n; IR.set(s, e); }
  const k = e.c.getContext('2d'), span = n * 1.3, o = -(((now * 0.14) % 1) * span);   // (the foil: its five colours across a symbol and a bit, one pass in 7 s)
  k.globalCompositeOperation = 'source-over'; k.clearRect(0, 0, n, n); k.drawImage(base, 0, 0);
  // the foil multiplies: the platinum takes its colour, the shaded side a deeper one, and the dark outline stays dark
  k.globalCompositeOperation = 'multiply';
  const foil = k.createLinearGradient(o, o * 0.6, o + span * 2, (o + span * 2) * 0.6);
  for (let i = 0; i <= 10; i++) foil.addColorStop(i / 10, `rgb(${FOIL[i % 5]})`);
  k.fillStyle = foil; k.fillRect(0, 0, n, n);
  const gt = (now % 3.6) / 0.9;   // (the glint: 0.9 s of every 3.6)
  if (gt < 1) {
    k.globalCompositeOperation = 'lighter';
    const gx = -n + gt * n * 3, gl = k.createLinearGradient(gx, 0, gx + n * 0.45, n * 0.45);   // (narrow and not full white: a glint, not a flash)
    gl.addColorStop(0, 'rgba(255,255,255,0)'); gl.addColorStop(0.5, 'rgba(255,255,255,.5)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    k.fillStyle = gl; k.fillRect(0, 0, n, n);
  }
  k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0);   // (and only the symbol's own pixels keep any of it)
  e.step = step;
  return e.c;
}
// a twinkle: a four-pointed star of light, a pixel of the symbol across at its middle, that swells and goes
function twinkle(g, x, y, u, a) {
  if (a <= 0.02) return;
  g.fillStyle = `rgba(255,255,255,${a})`;
  g.fillRect(x - u / 2, y - u / 2, u, u);
  g.fillStyle = `rgba(235,245,255,${a * 0.7})`;
  const l = u * (1 + a);
  g.fillRect(x - u / 2 - l, y - u / 4, l, u / 2); g.fillRect(x + u / 2, y - u / 4, l, u / 2);
  g.fillRect(x - u / 4, y - u / 2 - l, u / 2, l); g.fillRect(x - u / 4, y + u / 2, u / 2, l);
}
// A Master title's words in the foil too (the owner, 12-27 14:25, of the sheet: "Let's go with the iridescent title text
// that looks awesome. Maybe a slightly darker outline if readability is an issue"): the plate's text drawn again, exactly
// over the page's gold words, in the symbol's five colours each mixed 45% toward white, on the slant and drifting at the
// foil's own pace; a dark edge all round it so it reads over sand and snow (a guest's: a dimmer shade and no edge, as
// their name is). The page's font, baseline and fill are those of its own words when it calls (client/main.js).
const mix = (k) => FOIL.map((c) => `rgb(${c.split(',').map((v) => Math.round((+v * 0.55 + 255 * 0.45) * k)).join(',')})`);
const WORDS = mix(1), WORDS_DIM = mix(0.72);
function words(g, np, x, y, z, now) {
  const t = np.t.toUpperCase(), w = g.measureText(t).width, o = -(((now * 0.14) % 1) * w), al = g.textAlign, by = y + 4 / z;
  const guest = g.fillStyle !== '#ffcc33', C = guest ? WORDS_DIM : WORDS;   // (the page dims a guest's gold: its fill tells)
  const gr = g.createLinearGradient(x + o, by - 6 / z, x + o + w * 2, by);
  for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, C[i % 5]);
  g.textAlign = 'left';
  if (!guest) { const lw = g.lineWidth, ss = g.strokeStyle; g.lineJoin = 'round'; g.lineWidth = 2.5 / z; g.strokeStyle = 'rgba(8,10,24,.95)'; g.strokeText(t, x, by); g.lineWidth = lw; g.strokeStyle = ss; }
  g.fillStyle = gr; g.fillText(t, x, by);
  g.textAlign = al;
}
// g: the world's canvas; (x, y): the plate text's left edge and its middle; z: the zoom; now: seconds
export function title(g, np, x, y, z, now) {
  const st = np.st | 0, sz = 21 / z, cx = x - sz / 2 - 3 / z;
  if (np.m && np.t) words(g, np, x, y, z, now);   // (np.m: a title held at Master - never a career's rank or a season's plate, which share its metal)
  // (the foil is a Master title's alone - np.m; a Captain's or a Chief's shield and a season's plate are gold, as the owner
  // was told: "steel to gold". From a280cbdc to here they were drawn in the foil too: found by the review of 12-27)
  const mst = !!np.m, gold = st >= 3 && !mst;
  if (gold) {
    const r = sz * 0.95, glow = g.createRadialGradient(cx, y, 0, cx, y, r);
    glow.addColorStop(0, `rgba(255,205,70,${0.26 + 0.1 * Math.sin(now * 3.1)})`); glow.addColorStop(1, 'rgba(255,205,70,0)');
    g.fillStyle = glow; g.fillRect(cx - r, y - r, r * 2, r * 2);
  }
  if (mst) {   // a soft halo that leans through the foil's colours, never bright
    const hue = 200 + 70 * Math.sin(now * 0.5), r = sz * 0.95, glow = g.createRadialGradient(cx, y, 0, cx, y, r);
    glow.addColorStop(0, `hsla(${hue},95%,86%,${0.2 + 0.05 * Math.sin(now * 2.2)})`); glow.addColorStop(1, `hsla(${hue},95%,86%,0)`);
    g.fillStyle = glow; g.fillRect(cx - r, y - r, r * 2, r * 2);
  }
  const sm = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.drawImage(mst ? irid(np.s, now) : sprite(np.s, gold ? 4 : st), cx - sz / 2, y - sz / 2, sz, sz);
  g.imageSmoothingEnabled = sm;
  if (mst) {   // two twinkles at its corners, one after the other, most of the time neither
    const u = sz / 13, p = (now % 4.2) / 4.2, tw = (t0) => { const q = (p - t0) / 0.16; return q > 0 && q < 1 ? Math.sin(q * Math.PI) : 0; };
    twinkle(g, cx + sz * 0.36, y - sz * 0.38, u, tw(0.1));
    twinkle(g, cx - sz * 0.4, y + sz * 0.3, u, tw(0.55));
  }
}
