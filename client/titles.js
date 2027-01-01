// The phone's Titles (the owner, 12-26: "a clear way to see that progression system and different titles"; server
// server/systems/titles.js panel, shared/rules-titles.js): every title - its symbol, the rank you hold, the bar to the
// next, what feeds it - and the one you wear over your name. Loaded when the app first opens (client/phone.js).
import { PERKS } from '../shared/rules-perks.js';
import { TIERS } from '../shared/rules-titles.js';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TIER_C = ['#aab2c0', '#d9a066', '#dfe6f0', 'url(#tl-ir)'];   // novice, skilled, expert, master
// Master: iridescent platinum (the owner, 12-27 11:43: "even better looking that gold like maybe an iridescent platinum
// super premium looking title") - a sheen of pale pink, ice blue and mint that crosses the symbol; client/namemarks.js
// draws the same over a name
const IRID = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="tl-ir" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="11" y2="11" spreadMethod="reflect"><stop offset="0" stop-color="#f4f7fb"/><stop offset=".3" stop-color="#ffd6f2"/><stop offset=".55" stop-color="#bfe9ff"/><stop offset=".8" stop-color="#c9ffe6"/><stop offset="1" stop-color="#f4f7fb"/><animateTransform attributeName="gradientTransform" type="translate" values="-11 -11;11 11;-11 -11" dur="5s" repeatCount="indefinite"/></linearGradient></defs></svg>';
const num = (n) => n.toLocaleString('en-US');
// a title's symbol: its dots, a square of them (eleven a row)
export const symSvg = (s, c, px = 33) => { const n = Math.round(Math.sqrt(s.length)); return `<svg class="tl-sym" width="${px}" height="${px}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-hidden="true">${[...s].map((d, i) => (d === '#' ? `<rect x="${i % n}" y="${(i / n) | 0}" width="1" height="1" fill="${c}"/>` : '')).join('')}</svg>`; };

// ---- the look (12-27 12:14, the owner: "less text based tracking ... visually you see all the different types of titles
// condensed ... pressing/clicking into each title will expand it into a more visual progress bar ... like best practices
// for season passes or battle passes ... what you've already earned, what you're currently working towards, and whats
// next") - two views: the overview, a tile a title (symbol, rank, a bar, three small marks), and a title's own page: its
// bar, three NOW cards with bars (today, the week, the trial), and the TRACK - every rank a card in a row you slide
// along, had / next / to come, with what it gives in a word or two. The styles come with the module (tokens only).
const CSS = `
.tl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2); margin: var(--s2) 0; }
.tl-tile { display: grid; grid-template-columns: auto 1fr; column-gap: var(--s2); row-gap: 2px; align-items: center; text-align: left; padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); color: var(--cream); font: inherit; cursor: pointer; }
.tl-tile.on { border-color: var(--gold); }
.tl-tile.off { opacity: .62; }
.tl-tile b { font: 700 var(--fs-2)/1.1 var(--pixel); }
.tl-tile small, .tl-card small, .tl-node small { color: var(--dim); }
.tl-tile .pbar, .tl-tile .tl-m { grid-column: 1 / -1; }
.tl-tile .pbar { height: 8px; }
.tl-m { display: flex; gap: var(--s2); font: 500 var(--fs-1)/1 var(--ui); }
.tl-m i { font-style: normal; color: var(--dim); }
.tl-m i.y { color: var(--gold); }
.tl-all { grid-column: 1 / -1; cursor: default; border-style: dashed; }
.tl-head { display: grid; grid-template-columns: auto 1fr; gap: var(--s3); align-items: center; margin: var(--s2) 0; }
.tl-head b { font: 700 var(--fs-4)/1.1 var(--pixel); display: block; }
.tl-head span { color: var(--gold); font: 700 var(--fs-2)/1.3 var(--pixel); }
.tl-head .pbar { display: block; margin: 3px 0; }
.tl-ms { display: grid; gap: 2px; text-align: left; }
.tl-ms small { color: var(--dim); }
.tl-card { display: grid; gap: 3px; padding: var(--s2); margin-bottom: var(--s2); background: var(--navy3); border-left: 4px solid var(--gold); }
.tl-card.done { border-left-color: var(--line); opacity: .65; }
.tl-card b { font: 700 var(--fs-1)/1 var(--pixel); color: var(--gold); letter-spacing: .04em; }
.tl-card .pbar { height: 8px; }
.tl-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.tl-chips span { padding: 1px 5px; border: 1px solid var(--line); font: 600 var(--fs-1)/1.3 var(--ui); color: var(--cream); }
.tl-track { display: flex; align-items: flex-start; gap: var(--s2); overflow-x: auto; padding: var(--s1) 0 var(--s2); scroll-snap-type: x proximity; }
.tl-node { flex: 0 0 104px; display: grid; gap: 3px; align-content: start; padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); scroll-snap-align: center; }
.tl-node.got { opacity: .55; }
.tl-node.next { border-color: var(--gold); }
.tl-node.tier { border-top-width: 6px; }
.tl-node b { font: 700 var(--fs-1)/1.1 var(--pixel); }
.tl-node em { font: 700 var(--fs-1)/1 var(--pixel); font-style: normal; color: var(--gold); }
.tl-bd { display: grid; grid-template-columns: 1fr auto; gap: 2px var(--s2); align-items: center; padding: var(--s2); margin-bottom: var(--s2); background: var(--navy3); border: 2px solid var(--line); }
.tl-bd.got { border-color: var(--gold); }
.tl-bd b { font: 700 var(--fs-2)/1.1 var(--pixel); }
.tl-bd small, .tl-bd li { color: var(--dim); font: 500 var(--fs-1)/1.3 var(--ui); }
.tl-bd small, .tl-bd ul, .tl-bd .tl-chips { grid-column: 1 / -1; }
.tl-bd ul { list-style: none; margin: 2px 0; padding: 0; }
.tl-bd li.y { color: var(--cream); }
.tl-pips { display: flex; gap: 3px; }
.tl-pips i { width: 10px; height: 10px; border: 2px solid var(--line); transform: rotate(45deg); margin: 0 2px; }
.tl-pips i.y { background: var(--gold); border-color: var(--gold); }
.tl-pk { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2); margin: var(--s1) 0 var(--s2); }
.tl-pk button { display: grid; gap: 4px; align-content: start; text-align: left; padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); color: var(--cream); font: inherit; cursor: pointer; }
.tl-pk button b { font: 700 var(--fs-1)/1.2 var(--pixel); }
.tl-pk button small { color: var(--dim); line-height: 1.35; }
.tl-pk.pick button { border-color: var(--gold); }
.tl-pk button.on { border-color: var(--gold); background: var(--navy2, var(--navy3)); }
.tl-pk button.on b { color: var(--gold); }
.tl-pk button.off { opacity: .55; }
.tl-pk button[disabled] { cursor: default; }
.tl-tile .tl-new { color: var(--gold); }
.tl-lk { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2); margin: var(--s2) 0; }
.tl-lk button { display: grid; gap: 3px; justify-items: center; padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); color: var(--cream); font: inherit; cursor: pointer; }
.tl-lk button.on { border-color: var(--gold); }
.tl-lk button.no { opacity: .6; cursor: default; }
.tl-lk img, .tl-lk span { width: 132px; max-width: 100%; height: 64px; object-fit: contain; image-rendering: pixelated; }
.tl-lk b { font: 700 var(--fs-1)/1.1 var(--pixel); }
.tl-lk small { color: var(--dim); }
`;
let styled = 0;
const css = () => { if (styled || typeof document === 'undefined') return; styled = 1; const e = document.createElement('style'); e.textContent = CSS; document.head.appendChild(e); };
// the perks (shared/rules-perks.js; server/systems/perks.js): at Skilled and Expert one of two, at Master all six
function perkRows(t) {
  if (!t.pk || !PERKS[t.k]) return '';
  return `<h3>Perks</h3><p class="ph-hint">${t.pk[0][0] === '*' ? 'A Master has all six.' : 'Pick one of each pair. A Master gets all six.'}</p>` + PERKS[t.k].map((pair, i) => {
    const [on, left] = t.pk[i], all = on === '*', open = t.xp && t.tier >= i + 1, soon = !open && (t.xp ? t.tier : 0) === i;
    const hint = all ? 'both yours' : open ? (on ? (left ? `can change in ${left}` : 'tap the other to change') : 'pick one') : 'not yet';
    return `<p class="ph-hint">${TIERS[i + 1]} - ${esc(hint)}</p><div class="tl-pk${open && !on ? ' pick' : ''}">`
      + pair.map(([id, n, what]) => `<button class="${all || on === id ? 'on' : !open || (on && left) ? 'off' : ''}" ${open && !all && on !== id && !left ? `data-pk="${id}"` : 'disabled'}><b>${all || on === id ? '✓ ' : ''}${esc(n)}</b>${open || soon ? `<small>${esc(what)}</small>` : ''}</button>`).join('') + '</div>';
  }).join('');
}
const pct = (n, need) => Math.max(0, Math.min(100, Math.round(100 * n / Math.max(1, need))));
const bar = (n, need) => `<i class="pbar"><i style="width:${pct(n, need)}%"></i></i>`;
const chips = (a) => `<span class="tl-chips">${a.filter(Boolean).map((c) => `<span>${esc(c)}</span>`).join('')}</span>`;
const rankOf = (t) => (t.xp ? t.rn.replace(`${t.n} `, '') : 'Not started');
const symOf = (t, px) => symSvg(t.s, t.xp ? TIER_C[t.tier] : 'var(--dim)', px);

// the overview: a tile a title - the ones you are climbing first - and the place kept for mastering them all
function overview(D) {
  const L = D.list.slice().sort((a, b) => (b.xp > 0) - (a.xp > 0) || b.xp - a.xp);
  const tile = (t) => `<button class="tl-tile${D.w === t.k ? ' on' : ''}${t.xp ? '' : ' off'}" data-open="${esc(t.k)}">${symOf(t, 30)}<span><b>${esc(t.n)}</b><br><small>${t.pw ? '<span class="tl-new">Pick a perk</span>' : esc(rankOf(t))}</small></span>`
    + bar(t.xp - t.at, t.next ? t.next - t.at : 1)
    + `<span class="tl-m"><i class="${t.dj.day.done ? 'y' : ''}">${t.dj.day.done ? '●' : '○'} Day</i><i class="${t.dj.week.done ? 'y' : ''}">${t.dj.week.done ? '●' : '○'} Week</i><i class="${t.tr.done >= t.tr.of ? 'y' : ''}">◆ ${t.tr.done}/${t.tr.of}</i></span></button>`;
  let h = '<p class="ph-hint">Tap a title to see its track.</p><div class="tl-grid">' + L.map(tile).join('');
  if (D.all) h += `<div class="tl-tile tl-all"><span></span><span><b>Master of all</b><br><small>${D.all.n} / ${D.all.of} titles mastered - something waits at the top</small></span>${bar(D.all.n, D.all.of)}</div>`;
  h += '</div>';
  if (D.looks) { const on = [...D.looks.f, ...D.looks.t].filter((q) => q.i && q.own).length, of = D.looks.f.length + D.looks.t.length - 2; h += `<button class="ph-row" data-open="looks">★ Finishes and trails: ${on} of ${of} yours</button>`; }
  if (D.also && D.also.length) h += '<h3>Yours for being there</h3>' + D.also.map((q) => `<div class="ph-skl tl-row"><span class="ic">${symSvg(q.s, q.g ? 'var(--gold)' : TIER_C[2])}</span><span class="nm"><span class="ph-skl-t">${esc(q.t)}</span><button class="ph-row tl-wear${q.on ? ' on' : ''}" data-tp="${q.on ? '' : esc(q.id)}">${q.on ? `Wearing "${esc(q.t)}" - take it off` : `Wear "${esc(q.t)}" over your name`}</button></span></div>`).join('');
  return h + '<p class="ph-hint">Crime, Police and Business keep their own ranks: the careers.</p>';
}
// The Arena title's own (server/systems/arena.js panelPart): its MODE BADGES - a card a family of match, four pips, the
// feats under them with the one you are on counted - and the card you show beside your name on a match's score screen
function badges(t) {
  const pips = (b) => `<span class="tl-pips" aria-label="${b.pips} of ${b.of}">${b.feats.map((f) => `<i class="${f.done ? 'y' : ''}"></i>`).join('')}</span>`;
  let h = '<h3>Mode badges</h3>' + t.bd.map((b) => `<div class="tl-bd${b.pips >= b.of ? ' got' : ''}"><b>${esc(b.n)}</b>${pips(b)}<small>${esc(b.modes)}</small><ul>${b.feats.map((f) => `<li class="${f.done ? 'y' : ''}">${f.done ? '◆' : '◇'} ${esc(f.name)}: ${esc(f.what)}${f.done || f.need < 2 ? '' : ` (${f.n}/${f.need})`}</li>`).join('')}</ul>${chips([`$${num(b.cash)}`, `"${b.plate}" plate`, `"${b.card}" card`])}</div>`).join('');
  h += '<h3>Score card</h3>';
  if (!t.cards.length) return h + `<p class="ph-hint">A line beside your name on a match's score screen - the first comes at ${esc(t.cardAt)}, one more with each badge.</p>`;
  h += '<p class="ph-hint">The line beside your name on a match\'s score screen. Tap one to show it.</p>' + t.cards.map((c) => `<button class="ph-row tl-wear${c.on ? ' on' : ''}" data-card="${esc(c.id)}">${c.on ? '● ' : '○ '}${esc(c.t)}</button>`).join('');
  h += `<button class="ph-row tl-wear${t.nocard ? ' on' : ''}" data-card="none">${t.nocard ? '● ' : '○ '}Show none</button>`;
  if (!t.paints || !t.paints.length) return h;
  return h + '<h3>Match paint</h3><p class="ph-hint">What your own tank and gunship wear in Quick Play. Tap one to use it.</p>' + t.paints.map((c) => `<button class="ph-row tl-wear${c.on ? ' on' : ''}" data-paint="${esc(c.id)}">${c.on ? '● ' : '○ '}${esc(c.t)}</button>`).join('')
    + `<button class="ph-row tl-wear${t.nopaint ? ' on' : ''}" data-paint="none">${t.nopaint ? '● ' : '○ '}Plain</button>`;
}
// Finishes and trails (server/systems/masterlooks.js): what a Master earns to be seen in - a finish on the weapons in your
// hands (and on a vehicle at a paint shop), a trail as you run - each with its picture, drawn by the renderer's own code
// (client/art2/looks.js), what it takes, and whether it is on
const PICS = new Map();   // 'f1' | 't2' -> a picture's URL
let picAsk = 0;
function pics() {
  if (picAsk) return;
  picAsk = 1;
  Promise.all([import('./art2/items.js'), import('./art2/looks.js')]).then(([I, L]) => {
    const put = (g, G, x0, y0, k) => { for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) { const o = (y * G.w + x) * 4; if (!G.col[o + 3]) continue; g.fillStyle = `rgb(${G.col[o]},${G.col[o + 1]},${G.col[o + 2]})`; g.fillRect(x0 + x * k, y0 + y * k, k, k); } };
    const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    for (let n = 0; n < 5; n++) {
      const c = canvas(132, 64), g = c.getContext('2d');
      ['pistol', 'rifle'].forEach((k, i) => { const draw = () => I.icon(k, 32); put(g, n ? L.arm(I.ITEMS, k, n, draw) : draw(), i * 66, 0, 2); });
      PICS.set('f' + n, c.toDataURL());
      if (!n) continue;
      const t = canvas(132, 64), q = t.getContext('2d');
      for (let i = 0; i < 26; i++) { const u = i / 26, r = (a) => { const v = Math.sin((i + 1) * a) * 43758.5453; return v - Math.floor(v); }; put(q, L.mote(n, Math.floor(r(12.9) * (n === 2 ? 4 : 3)), u > 0.7 ? 0 : u > 0.35 ? 1 : 2), 4 + u * 112, 14 + r(78.2) * 32, 2); }
      PICS.set('t' + n, t.toDataURL());
    }
    if (last && openK === 'looks') render(last.el, last.D, last.ctx);
  }).catch((e) => console.warn('[titles] looks', e));
}
function looksPage(D) {
  pics();
  const row = (L, what, pre) => '<div class="tl-lk">' + L.map((q) => `<button class="${q.on ? 'on' : ''}${q.own ? '' : ' no'}" ${q.own ? `data-look="${what}" data-i="${q.i}"` : 'disabled'}>${PICS.get(pre + q.i) ? `<img src="${PICS.get(pre + q.i)}" alt="">` : '<span></span>'}<b>${esc(q.n)}</b><small>${q.on ? 'On' : q.own ? 'Tap to put on' : esc(q.need)}</small></button>`).join('') + '</div>';
  return `<button class="ph-row" data-back="1">← All titles</button><h3>Weapon finish</h3><p class="ph-hint">On every gun and blade you hold. A paint shop puts the same finishes on a vehicle of yours.</p>${row(D.looks.f, 'wf', 'f')}<h3>Trail</h3><p class="ph-hint">Behind you as you run.</p>${row(D.looks.t, 'tr', 't')}<p class="ph-hint">Looks only: nothing here hits harder or goes faster.</p>`;
}
// one title: where you are, what you are on now, and the whole track
function detail(D, t) {
  const on = D.w === t.k, card = (label, what, n, need, gives, done) => `<div class="tl-card${done ? ' done' : ''}"><b>${label}${done ? ' ✓' : ''}</b><span>${esc(what)}</span>${done ? '' : bar(n, need)}<small>${done ? 'Done' : `${num(n)} / ${num(need)}`}</small>${chips(gives)}</div>`;
  const q = t.tr, nextR = t.tk.find((x) => !x.got);
  let h = `<button class="ph-row" data-back="1">← All titles</button><div class="tl-head">${symOf(t, 54)}<div><b>${esc(t.n)}</b><span>${esc(rankOf(t))}</span>${bar(t.xp - t.at, t.next ? t.next - t.at : 1)}<small>${t.next ? `${num(t.xp)} / ${num(t.next)} XP` : `${num(t.xp)} XP - the top`}</small></div></div>`;
  h += `<p class="ph-hint">${esc(t.by)}</p><h3>Now</h3>`;
  h += card('TODAY', t.dj.day.what, t.dj.day.n, t.dj.day.need, [`+${t.dj.day.xp} XP`, `$${num(t.dj.day.cash)}`], t.dj.day.done);
  h += card('THIS WEEK', t.dj.week.what, t.dj.week.n, t.dj.week.need, [`+${t.dj.week.xp} XP`, `$${num(t.dj.week.cash)}`], t.dj.week.done);
  if (q.name) h += card(`TRIAL ${q.done + 1} OF ${q.of} - ${q.name.toUpperCase()}`, q.what, q.n, q.need, [`+${q.xp} XP`, q.kit ? 'Tool kit' : '', q.to ? `Sponsor $${q.to} / XP` : ''], 0);
  else h += `<div class="tl-card done"><b>TRIALS ✓</b><span>All ${q.of} done</span></div>`;
  if (q.pay) h += `<p class="ph-hint">Sponsor: $${q.pay} for every XP${q.paid ? ` - $${num(q.paid)} so far` : ''}.</p>`;
  if (t.ms && t.ms.length) h += `<h3>${t.mh ? esc(t.mh) : `Mission${t.ms.length > 1 ? 's' : ''}`}</h3>` + t.ms.map((m) => `<button class="ph-row tl-ms" data-ms="${esc(m.a)}" data-t="${esc(m.t || '')}"><b>${esc(m.n)}</b><small>${esc(m.line)}</small></button>`).join('');
  if (t.cl) h += `<h3>Club</h3><button class="ph-row tl-ms" data-cl="${esc(t.k)}"${t.cl.x === undefined ? ' disabled' : ''}><b>${esc(t.cl.n)}</b><small>${t.cl.in ? `You are in. ${esc(t.cl.at)}` : t.cl.open ? `Open to you - ask at ${esc(t.cl.at)}` : `Opens at ${esc(t.cl.need)}`}</small></button>`;
  h += perkRows(t);
  h += '<h3>Track</h3><div class="tl-track">' + t.tk.map((x) => `<div class="tl-node${x.got ? ' got' : ''}${nextR && x.r === nextR.r ? ' next' : ''}${x.tier ? ' tier' : ''}"${nextR && x.r === nextR.r ? ' data-next="1"' : ''}><em>${x.got ? '✓ HAD' : nextR && x.r === nextR.r ? 'NEXT' : '&nbsp;'}</em><b>${esc(x.n)}</b>${chips([`$${num(x.cash)}`, ...x.more])}</div>`).join('') + '</div>';
  if (t.bd) h += badges(t);
  if (t.xp) h += `<button class="ph-row tl-wear${on ? ' on' : ''}" data-tl="${on ? '' : esc(t.k)}">${on ? `Wearing "${esc(t.pn)}" - take it off` : `Wear "${esc(t.pn)}" over your name`}</button>`;
  return h;
}

let asked = 0, last = null, openK = null;
export function render(el, D, ctx) {
  if (!D) { el.innerHTML = '<p class="ph-empty">Loading…</p>'; if (!asked) { asked = 1; ctx.send({ t: 'phone', a: 'titles' }); } return; }
  asked = 0; last = { el, D, ctx }; css();
  const t = openK && D.list.find((x) => x.k === openK);
  el.innerHTML = IRID + (D.err ? `<p class="ph-hint re-bad">${esc(D.err)}</p>` : '') + (openK === 'looks' && D.looks ? looksPage(D) : t ? detail(D, t) : overview(D));
  for (const b of el.querySelectorAll('[data-open]')) b.onclick = () => { openK = b.dataset.open; render(last.el, last.D, last.ctx); el.scrollTop = 0; };
  for (const b of el.querySelectorAll('[data-back]')) b.onclick = () => { openK = null; render(last.el, last.D, last.ctx); };
  for (const b of el.querySelectorAll('[data-tp]')) b.onclick = () => ctx.send(b.dataset.tp ? { t: 'phone', a: 'titles', do: 'plate', id: b.dataset.tp } : { t: 'phone', a: 'titles', do: 'off' });
  for (const b of el.querySelectorAll('[data-tl]')) b.onclick = () => ctx.send(b.dataset.tl ? { t: 'phone', a: 'titles', do: 'wear', k: b.dataset.tl } : { t: 'phone', a: 'titles', do: 'off' });
  for (const b of el.querySelectorAll('[data-paint]')) b.onclick = () => ctx.send({ t: 'phone', a: 'titles', do: 'paint', id: b.dataset.paint });
  for (const b of el.querySelectorAll('[data-pk]')) b.onclick = () => ctx.send({ t: 'phone', a: 'titles', do: 'perk', id: b.dataset.pk });
  for (const b of el.querySelectorAll('[data-card]')) b.onclick = () => ctx.send({ t: 'phone', a: 'titles', do: 'card', id: b.dataset.card });
  // (a mission of the title's: its app, open at its tile)
  for (const b of el.querySelectorAll('[data-ms]')) b.onclick = () => { if (b.dataset.ms !== 'missions') ctx.openApp(b.dataset.ms); else import('./missions.js').then((m) => { m.openTile(b.dataset.t); ctx.openApp('missions'); }); };
  // (its club: the way there)
  for (const b of el.querySelectorAll('[data-cl]')) b.onclick = () => { const q = D.list.find((x) => x.k === b.dataset.cl).cl; ctx.setWaypoint({ x: q.x, y: q.y, label: q.at }); ctx.toast(`Waypoint: ${q.at}`, 'info'); };
  for (const b of el.querySelectorAll('[data-look]')) b.onclick = () => ctx.send({ t: 'phone', a: 'titles', do: 'look', k: b.dataset.look, i: +b.dataset.i });
  const nx = el.querySelector('[data-next]');   // (the track opens at what comes next)
  if (nx && nx.scrollIntoView) nx.scrollIntoView({ inline: 'center', block: 'nearest' });
}
