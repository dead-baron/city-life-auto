// The phone's Medals: the achievements (server/systems/feats.js panel; shared/rules-feats.js): how many medals, what the next count of
// them brings, the eleven sets - a tile each, its ten medals as it stands - and a set's own page: the ten, what each
// takes, how far along, and for the places still to find the way to the nearest. Loaded when the app first opens
// (client/phone.js). ctx: { send, setWaypoint, toast, close, refocus }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (n) => n.toLocaleString('en-US');
const METAL = ['#c98a4b', '#cfd8e2', '#f2c233'], METAL_D = ['#7e4d22', '#7d8895', '#a8780f'], NAMES = ['Bronze', 'Silver', 'Gold'];
const CSS = `
.ft-top { display: grid; gap: 4px; padding: var(--s2); margin-bottom: var(--s2); background: var(--navy3); border-left: 4px solid var(--gold); }
.ft-top b { font: 700 var(--fs-4)/1 var(--pixel); }
.ft-top .pbar, .ft-row .pbar { display: block; height: 8px; }
.ft-top small, .ft-set small, .ft-row small { color: var(--dim); }
.ft-miles { display: flex; gap: var(--s2); overflow-x: auto; padding: 2px 0 var(--s2); }
.ft-mile { flex: 0 0 122px; display: grid; gap: 3px; align-content: start; padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); color: var(--cream); font: 500 var(--fs-1)/1.25 var(--ui); text-align: left; }
.ft-mile b { font: 700 var(--fs-3)/1 var(--pixel); color: var(--dim); }
.ft-mile.got b, .ft-mile.next b { color: var(--gold); }
.ft-mile.next { border-color: var(--gold); }
button.ft-mile { cursor: pointer; }
.ft-sets { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2); margin: var(--s2) 0; }
.ft-set { display: grid; gap: 4px; text-align: left; padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); color: var(--cream); font: inherit; cursor: pointer; }
.ft-set.all { border-color: var(--gold); }
.ft-set b { font: 700 var(--fs-2)/1.1 var(--pixel); }
.ft-dots { display: flex; gap: 2px; }
.ft-dots i { width: 9px; height: 9px; background: var(--navy); border: 1px solid var(--line); }
.ft-row { display: grid; grid-template-columns: 26px 1fr; gap: 2px var(--s2); align-items: center; padding: var(--s2); margin-bottom: var(--s2); background: var(--navy3); border: 2px solid var(--line); }
.ft-row.got { border-color: var(--gold); }
.ft-row b { font: 700 var(--fs-2)/1.15 var(--pixel); }
.ft-row span { font: 500 var(--fs-1)/1.35 var(--ui); }
.ft-row > :not(svg) { grid-column: 2; }
.ft-row > svg { grid-row: 1 / span 2; }
.ft-row .ph-row { margin: 4px 0 0; }
`;
let styled = 0;
const css = () => { if (styled || typeof document === 'undefined') return; styled = 1; const e = document.createElement('style'); e.textContent = CSS; document.head.appendChild(e); };
const bar = (n, need) => `<i class="pbar"><i style="width:${Math.max(0, Math.min(100, Math.round(100 * n / Math.max(1, need))))}%"></i></i>`;
// a medal: two ribbon tails and a disc, at the page's pixel; not earned: its outline
const medal = (m, got, px = 26) => `<svg width="${px}" height="${px}" viewBox="0 0 13 13" shape-rendering="crispEdges" aria-label="${NAMES[m]}${got ? '' : ', not earned yet'}"><path d="M3 0h3v5H4V3H3zM7 0h3v3H9v2H7z" fill="${got ? '#a02434' : '#4a5680'}"/><path d="M5 4h3v1h2v2h1v3h-1v2H8v1H5v-1H3v-2H2V7h1V5h2z" fill="${got ? METAL_D[m] : '#5d6a98'}"/><path d="M5 5h3v1h1v1h1v3H9v1H8v1H5v-1H4v-1H3V7h1V6h1z" fill="${got ? METAL[m] : '#1c2440'}"/>${got ? '<path d="M5 6h2v1H6v1H5z" fill="#fffbe8"/>' : ''}</svg>`;
const row = (q, pay) => `<div class="ft-row${q.d ? ' got' : ''}">${medal(q.m, q.d)}<b>${esc(q.n)}</b><span>${esc(q.w)}${q.d ? '' : ` <small>+$${num(pay[q.m])}</small>`}</span>`
  + (!q.d && q.q > 1 ? `${bar(q.c, q.q)}<small>${num(q.c)} / ${num(q.q)}</small>` : '')
  + (q.l && q.l.length > 1 ? `<small>Still to find: ${esc(q.l.join(', '))}</small>` : '')
  + (q.go ? `<button class="ph-row" data-way="${q.go.x},${q.go.y},${esc(q.go.n)}">⚑ Nearest: ${esc(q.go.n)}</button>` : '') + '</div>';

let open = null, asked = 0, shown = null;
function overview(D) {
  const nx = D.miles.find((q) => q.at === D.nx);
  let h = `<div class="ft-top"><b>${D.n} / ${D.of}</b><small>achievements, a medal each</small>${bar(D.n, nx ? nx.at : D.of)}<small>${nx ? `${nx.at - D.n} more: ${esc(nx.w)}` : 'Every count there is something for. The rest are for you.'}</small></div>`;
  h += '<div class="ft-miles">' + D.miles.map((q) => { const c = `ft-mile${q.got ? ' got' : ''}${q.at === D.nx ? ' next' : ''}`, t = `<b>${q.at}</b><span>${esc(q.w)}</span>`; return q.id ? `<button class="${c}" data-plate="${esc(q.id)}">${t}<small>${q.on ? '● Worn' : '○ Wear it'}</small></button>` : `<div class="${c}">${t}<small>${q.got ? 'Yours' : ''}</small></div>`; }).join('') + '</div>';
  if (D.near && D.near.length) h += '<h3>Nearly there</h3>' + D.near.map((q) => row(q, D.pay)).join('');
  h += `<h3>The sets</h3><p class="ph-hint">Ten in each. All ten pays $${num(D.set)} more.</p><div class="ft-sets">` + D.sets.map((s) => `<button class="ft-set${s.c >= 10 ? ' all' : ''}" data-set="${esc(s.k)}"><b>${esc(s.n)}</b><span class="ft-dots">${s.m.map((m) => `<i${m ? ` style="background:${METAL[m - 1]};border-color:${METAL_D[m - 1]}"` : ''}></i>`).join('')}</span><small>${s.c} / 10</small></button>`).join('') + '</div>';
  return h;
}
function setPage(D) {
  const s = D.sets.find((q) => q.k === D.g);
  return `<button class="ph-row" data-back="1">← All achievements</button><div class="ft-top"><b>${esc(s.n)}</b><small>${esc(s.by)} ${s.c} / 10</small></div>` + D.list.map((q) => row(q, D.pay)).join('');
}
export function render(el, D, ctx) {
  css();
  if (!D) { el.innerHTML = '<p class="ph-empty">Loading…</p>'; if (!asked) { asked = 1; ctx.send({ t: 'phone', a: 'feats' }); } return; }
  asked = 0;
  const ask = (m) => ctx.send({ t: 'phone', a: 'feats', ...m });
  el.innerHTML = D.g && D.g === open ? setPage(D) : overview(D);
  const fresh = shown !== (D.g || '');
  shown = D.g || '';
  el.querySelectorAll('[data-set]').forEach((b) => { b.onclick = () => { open = b.dataset.set; ask({ g: open }); }; });
  el.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { open = null; render(el, { ...D, g: null, near: null }, ctx); ask({}); }; });
  el.querySelectorAll('[data-plate]').forEach((b) => { b.onclick = () => ask({ do: 'plate', id: b.dataset.plate }); });
  el.querySelectorAll('[data-way]').forEach((b) => { b.onclick = () => { const [x, y, ...n] = b.dataset.way.split(','), label = n.join(','); ctx.setWaypoint({ x: +x, y: +y, label }); ctx.toast(`Waypoint set: ${label}`, 'info'); }; });
  const nx = el.querySelector && el.querySelector('.ft-mile.next');
  if (nx && nx.parentNode) nx.parentNode.scrollLeft = Math.max(0, nx.offsetLeft - nx.parentNode.offsetLeft - 40);   // (the next count in view)
  if (ctx.refocus) ctx.refocus();
  if (fresh) for (let e = el; e; e = e.parentElement) if (e.scrollTop > 0) e.scrollTop = 0;   // (a page opened: from its top - the first thing to press may be further down)
}
// (the phone's back button: from a set to the sets first)
export const back = () => { if (!open) return false; open = null; return true; };
export const reset = () => { open = null; asked = 0; };
