// The phone's Titles (the owner, 12-26: "a clear way to see that progression system and different titles"; server
// server/systems/titles.js panel, shared/rules-titles.js): every title - its symbol, the rank you hold, the bar to the
// next, what feeds it - and the one you wear over your name. Loaded when the app first opens (client/phone.js).
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TIER_C = ['#aab2c0', '#d9a066', '#dfe6f0', '#ffcc33'];   // novice, skilled, expert, master
// a title's symbol: its dots, a square of them (eleven a row)
export const symSvg = (s, c, px = 33) => { const n = Math.round(Math.sqrt(s.length)); return `<svg class="tl-sym" width="${px}" height="${px}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-hidden="true">${[...s].map((d, i) => (d === '#' ? `<rect x="${i % n}" y="${(i / n) | 0}" width="1" height="1" fill="${c}"/>` : '')).join('')}</svg>`; };

// the title's road (shared/rules-trials.js): the trial you are on - its count, what it gives - or what opens it
const usd = (n) => `$${n.toLocaleString('en-US')}`;
function trialRow(q) {
  if (!q) return '';
  const paid = q.pay ? ` Sponsor: ${usd(q.pay)} an XP${q.paid ? ` - ${usd(q.paid)} paid so far` : ''}.` : '';
  if (!q.name) return `<small class="tl-tr" style="color:var(--gold)">All ${q.of} trials done ✓${esc(paid)}</small>`;
  const gives = [`${q.xp} XP`, q.kit, q.to ? (q.pay ? `the retainer raised to ${usd(q.to)} an XP` : `a sponsor: ${usd(q.to)} to your bank for every XP after`) : ''].filter(Boolean).join(', ');
  return `<small class="tl-tr" style="margin-top:4px"><b>Trial ${q.done + 1} of ${q.of} - ${esc(q.name)}</b>${q.open ? `: ${esc(q.what)} (${q.n.toLocaleString('en-US')} / ${q.need.toLocaleString('en-US')}).` : ` opens when you are ${esc(q.at)}: ${esc(q.what)}.`} It gives ${esc(gives)}.${esc(paid)}</small>`;
}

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
      + (t.rw ? `<small class="tl-rw">${t.rw.map((q) => `<span class="${q.got ? 'got' : ''}">${esc(q.at)}: $${q.cash.toLocaleString('en-US')}${q.piece ? ` + the ${esc(q.piece)}` : ''}${q.wpn ? ` + ${/^[AEIOU]/.test(q.wpn) ? 'an' : 'a'} ${esc(q.wpn)} at your stash, yours for good` : ''}${q.veh ? ` + a ${esc(q.veh)} of your own` : ''}${q.got ? ' ✓' : ''}</span>`).join(' · ')}</small>` : '')
      + trialRow(t.tr)
      + (t.xp ? `<button class="ph-row tl-wear${on ? ' on' : ''}" data-tl="${on ? '' : esc(t.k)}">${on ? `Wearing "${esc(t.pn)}" - take it off` : `Wear "${esc(t.pn)}" over your name`}</button>` : '')
      + '</span></div>';
  }).join('');
  if (D.also && D.also.length) h += '<h3>Yours for being there</h3>' + D.also.map((q) => `<div class="ph-skl tl-row"><span class="ic">${symSvg(q.s, q.g ? TIER_C[3] : TIER_C[2])}</span><span class="nm"><span class="ph-skl-t">${esc(q.t)}</span><button class="ph-row tl-wear${q.on ? ' on' : ''}" data-tp="${q.on ? '' : esc(q.id)}">${q.on ? `Wearing "${esc(q.t)}" - take it off` : `Wear "${esc(q.t)}" over your name`}</button></span></div>`).join('');
  h += '<p class="ph-hint">Crime, Police and Business keep their own ranks and plates: the careers, at a clothing store\'s style counter.</p>';
  el.innerHTML = h;
  for (const b of el.querySelectorAll('[data-tp]')) b.onclick = () => ctx.send(b.dataset.tp ? { t: 'phone', a: 'titles', do: 'plate', id: b.dataset.tp } : { t: 'phone', a: 'titles', do: 'off' });
  for (const b of el.querySelectorAll('[data-tl]')) b.onclick = () => ctx.send(b.dataset.tl ? { t: 'phone', a: 'titles', do: 'wear', k: b.dataset.tl } : { t: 'phone', a: 'titles', do: 'off' });
}
