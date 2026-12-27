// The phone's Titles (the owner, 12-26: "a clear way to see that progression system and different titles"; server
// server/systems/titles.js panel, shared/rules-titles.js): every title - its symbol, the rank you hold, the bar to the
// next, what feeds it - and the one you wear over your name. Loaded when the app first opens (client/phone.js).
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TIER_C = ['#aab2c0', '#d9a066', '#dfe6f0', '#ffcc33'];   // novice, skilled, expert, master
// a title's symbol: 49 dots, seven a row
export const symSvg = (s, c, px = 28) => `<svg class="tl-sym" width="${px}" height="${px}" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true">${[...s].map((d, i) => (d === '1' ? `<rect x="${i % 7}" y="${(i / 7) | 0}" width="1" height="1" fill="${c}"/>` : '')).join('')}</svg>`;

let asked = 0;   // (opened some way that did not ask the server - the hub's own way in: asked from here, once)
export function render(el, D, ctx) {
  if (!D) { el.innerHTML = '<p class="ph-empty">Loading…</p>'; if (!asked) { asked = 1; ctx.send({ t: 'phone', a: 'titles' }); } return; }
  asked = 0;
  let h = `<p class="ph-hint">A title for each way of playing: ${D.ranks} ranks in ${D.tiers.length} tiers - ${D.tiers.join(', ')}. Climb as many as you like; wear one over your name.</p>`;
  if (D.err) h += `<p class="ph-hint re-bad">${esc(D.err)}</p>`;
  h += D.list.map((t) => {
    const span = t.next ? t.next - t.at : 1, pct = t.next ? Math.max(0, Math.min(100, Math.round(100 * (t.xp - t.at) / span))) : 100, on = D.w === t.k;
    return `<div class="ph-skl tl-row"><span class="ic">${symSvg(t.s, t.xp ? TIER_C[t.tier] : '#5b6472')}</span><span class="nm">`
      + `<span class="ph-skl-t">${esc(t.n)}<b>${t.xp ? esc(t.rn.replace(`${t.n} `, '')) : 'NOT STARTED'}</b></span>`
      + `<i class="pbar"><i style="width:${pct}%"></i></i>`
      + `<small>${t.next ? `${t.xp.toLocaleString('en-US')} / ${t.next.toLocaleString('en-US')} XP to ${esc(t.nn)}` : `${t.xp.toLocaleString('en-US')} XP - the top`}</small>`
      + `<small>${esc(t.by)}</small>`
      + (t.rw ? `<small class="tl-rw">${t.rw.map((q) => `<span class="${q.got ? 'got' : ''}">${esc(q.at)}: $${q.cash.toLocaleString('en-US')}${q.piece ? ` + the ${esc(q.piece)}` : ''}${q.got ? ' ✓' : ''}</span>`).join(' · ')}</small>` : '')
      + (t.xp ? `<button class="ph-row tl-wear${on ? ' on' : ''}" data-tl="${on ? '' : esc(t.k)}">${on ? `Wearing "${esc(t.pn)}" - take it off` : `Wear "${esc(t.pn)}" over your name`}</button>` : '')
      + '</span></div>';
  }).join('');
  if (D.also && D.also.length) h += '<h3>Yours for being there</h3>' + D.also.map((q) => `<div class="ph-skl tl-row"><span class="ic">${symSvg(q.s, q.g ? TIER_C[3] : TIER_C[2])}</span><span class="nm"><span class="ph-skl-t">${esc(q.t)}</span><button class="ph-row tl-wear${q.on ? ' on' : ''}" data-tp="${q.on ? '' : esc(q.id)}">${q.on ? `Wearing "${esc(q.t)}" - take it off` : `Wear "${esc(q.t)}" over your name`}</button></span></div>`).join('');
  h += '<p class="ph-hint">Crime, Police and Business keep their own ranks and plates: the careers, at a clothing store\'s style counter.</p>';
  el.innerHTML = h;
  for (const b of el.querySelectorAll('[data-tp]')) b.onclick = () => ctx.send(b.dataset.tp ? { t: 'phone', a: 'titles', do: 'plate', id: b.dataset.tp } : { t: 'phone', a: 'titles', do: 'off' });
  for (const b of el.querySelectorAll('[data-tl]')) b.onclick = () => ctx.send(b.dataset.tl ? { t: 'phone', a: 'titles', do: 'wear', k: b.dataset.tl } : { t: 'phone', a: 'titles', do: 'off' });
}
