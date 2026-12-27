// A title's symbol beside its plate over a name (the owner, 12-27: "The title symbol should be really cool (kind of like
// how the bounty symbol is when you have a bounty on you)"). Eleven by eleven, as the bounty's skull is, lit from the
// top left in the metal of the tier held - steel, bronze, silver, gold - with the skull's slow glow at Master. The dots
// come with the nameplate (np.s, np.st: server cosmetics.js, shared/rules-titles.js), so a new title needs no code here.
// Loaded by client/main.js the first time a symbol comes into view: the page's start-up code stays at its budget.
const RAMP = [   // light, body, shade, outline
  ['#eef2f8', '#9aa6b8', '#5f6b7d', '#141a24'],   // Novice: steel
  ['#ffd0a0', '#d0823f', '#8a4a1c', '#2a1408'],   // Skilled: bronze
  ['#ffffff', '#cfd8e3', '#8590a0', '#151a22'],   // Expert: silver
  ['#ffe795', '#f4b929', '#c47f12', '#2a1600'],   // Master: gold (the skull's)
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
// g: the world's canvas; (x, y): the plate text's left edge and its middle; z: the zoom; now: seconds
export function title(g, np, x, y, z, now) {
  const st = np.st | 0, sz = 21 / z, cx = x - sz / 2 - 3 / z;
  if (st >= 3) {
    const r = sz * 0.95, glow = g.createRadialGradient(cx, y, 0, cx, y, r);
    glow.addColorStop(0, `rgba(255,205,70,${0.26 + 0.1 * Math.sin(now * 3.1)})`); glow.addColorStop(1, 'rgba(255,205,70,0)');
    g.fillStyle = glow; g.fillRect(cx - r, y - r, r * 2, r * 2);
  }
  const sm = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.drawImage(sprite(np.s, st), cx - sz / 2, y - sz / 2, sz, sz);
  g.imageSmoothingEnabled = sm;
}
