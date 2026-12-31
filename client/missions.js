// The phone's Missions (docs/HEISTS-AND-MISSIONS-PLAN.md section 7 - the plan's "Jobs app"; the phone already has a Jobs
// app, the shifts' board, so this one is Missions; server/systems/missions.js panel, shared/rules-missions.js). In the
// Titles app's language (client/titles.js): TILES - Heists, Bounties, Runs, Rescue, Circuits, Story, only the ones that
// hold something - and, in a tile, each job as a NOW card (its name, one line, the pay, the players, ONE button: Start
// setup / Take the tip / Go now / Waypoint) over a short TRACK of its setups to the finale. The wait before the next
// one and the week's featured job are on the card at a glance; an invitation is a card with one Join. A job with
// APPROACHES (the bank: loud, an inside job, quiet) shows them first, as three buttons - each one line: what it needs,
// what it pays - then the one picked: its setups and finale on the track, and a way back to the three. Buttons only, so
// the pad's menu keys work it (client/main.js focusables). Loaded when the app first opens (client/phone.js); the
// styles come with the module (tokens only: test/uitokens.test.js).
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');

const CSS = `
.ms-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2); margin: var(--s2) 0; }
.ms-tile { display: grid; gap: 3px; align-content: start; text-align: left; min-height: var(--tap-l); padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); color: var(--cream); font: inherit; cursor: pointer; }
.ms-tile.live { border-color: var(--gold); }
.ms-tile.pfocus, .ms-go.pfocus, .ms-more button.pfocus, .ms-ap.pfocus { box-shadow: inset 0 0 0 2px var(--cream); }
.ms-aps { display: grid; gap: var(--s1); margin-top: var(--s1); }
.ms-ap { display: grid; gap: 2px; text-align: left; min-height: var(--tap-l); padding: var(--s1) var(--s2); border: 2px solid var(--gold); background: var(--gold-t); color: var(--cream); font: inherit; cursor: pointer; }
.ms-card .ms-ap b { font: 700 var(--fs-3)/1.1 var(--pixel); letter-spacing: .04em; }
.ms-ap:disabled { opacity: .55; border-style: dashed; cursor: default; }
.ms-ap small { color: var(--cream); font: 600 var(--fs-2)/1.2 var(--ui); }
.ms-ap i { font: 600 var(--fs-1)/1.2 var(--ui); font-style: normal; color: var(--gold); }
.ms-tile b { font: 700 var(--fs-2)/1.1 var(--pixel); }
.ms-tile small, .ms-card small, .ms-node small { color: var(--dim); }
.ms-tile i { font: 700 var(--fs-1)/1 var(--pixel); font-style: normal; color: var(--gold); }
.ms-card { display: grid; gap: var(--s1); padding: var(--s2); margin: var(--s2) 0; background: var(--navy3); border-left: 4px solid var(--gold); }
.ms-card.inv { border-left-color: var(--info); }
.ms-card.wait { border-left-color: var(--line); }
.ms-card em { font: 700 var(--fs-1)/1 var(--pixel); font-style: normal; color: var(--gold); letter-spacing: .04em; }
.ms-card b { font: 700 var(--fs-4)/1.1 var(--pixel); }
.ms-card .ms-do { color: var(--cream); font: 600 var(--fs-3)/1.25 var(--ui); }
.ms-card u { text-decoration: none; }
.ms-chips { display: flex; flex-wrap: wrap; gap: var(--s1); }
.ms-chips span { padding: 1px 5px; border: 1px solid var(--line); font: 600 var(--fs-1)/1.3 var(--ui); color: var(--cream); }
.ms-chips span.y { border-color: var(--gold); color: var(--gold); }
.ms-go { width: 100%; min-height: var(--tap-l); margin-top: var(--s1); padding: 0 var(--s3); border: 2px solid var(--gold); background: var(--gold-t); color: var(--cream); font: 700 var(--fs-3)/1 var(--pixel); letter-spacing: .04em; cursor: pointer; }
.ms-go:disabled { opacity: .5; cursor: default; border-color: var(--line); background: transparent; }
.ms-more { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s1); }
.ms-more button { min-height: var(--tap); padding: 0 var(--s2); border: 1px solid var(--line); background: var(--navy2); color: var(--cream); font: 600 var(--fs-2)/1.1 var(--ui); cursor: pointer; }
.ms-more button:disabled { opacity: .45; cursor: default; }
.ms-more button.q, .ms-more button.w { grid-column: 1 / -1; }
.ms-more button.q { color: var(--dim); }
.ms-track { display: flex; align-items: stretch; gap: var(--s2); overflow-x: auto; padding: var(--s1) 0 var(--s2); }
.ms-node { flex: 1 0 96px; display: grid; gap: 3px; align-content: start; padding: var(--s2); background: var(--navy3); border: 2px solid var(--line); }
.ms-node.done { opacity: .6; }
.ms-node.now { border-color: var(--gold); }
.ms-node.fin { border-top-width: 6px; }
.ms-node em { font: 700 var(--fs-1)/1 var(--pixel); font-style: normal; color: var(--gold); }
.ms-node b { font: 700 var(--fs-1)/1.15 var(--pixel); }
.ms-err { color: var(--danger); }
`;
let styled = 0;
const css = () => { if (styled || typeof document === 'undefined') return; styled = 1; const e = document.createElement('style'); e.textContent = CSS; document.head.appendChild(e); };
const pct = (n, need) => Math.max(0, Math.min(100, Math.round(100 * n / Math.max(1, need))));
const bar = (n, need) => `<i class="pbar"><i data-w style="width:${pct(n, need)}%"></i></i>`;
// a number that moves by itself (a count-down, the seconds watched): marked, so a look that changes nothing else
// patches it where it stands - no button is rebuilt under a thumb
const tick = (v) => `<u data-t>${esc(v)}</u>`;
const chips = (a) => `<span class="ms-chips">${a.filter(Boolean).map((c) => (Array.isArray(c) ? `<span class="y">${esc(c[0])}</span>` : `<span>${esc(c)}</span>`)).join('')}</span>`;
const players = (pl) => (pl[0] === pl[1] ? `${pl[0]} player${pl[0] === 1 ? '' : 's'}` : `${pl[0]}-${pl[1]} players`);
const wait = (s) => (s >= 90 ? `${Math.ceil(s / 60)} min` : `${Math.max(0, s)} s`);
// what a job's card says under its name: what to do now, in one line
function doing(j) {
  const r = j.run;
  if (r) return r.st === 'ready' ? `${j.tip || r.line} Starts in \u0001${wait(r.left)}\u0002.` : r.line;
  if (j.st === 'cool') return `The next one in ${wait(j.cd)}.${j.tk.some((t) => t.st === 'done') ? ' Your setup is kept.' : ''}`;
  if (j.st === 'pick') return j.ask || `${j.aps && j.aps.length === 2 ? 'Two' : 'Three'} ways to do it. Pick yours:`;
  if (j.st === 'setup') { const s = j.tk.find((t) => t.st === 'now'); return s ? `${s.n}: ${s.line}` : j.line; }
  return j.why || j.tip || j.line;
}
// a job's NOW card (wide: on the overview too, when it is the job you are on) and, under it, its track
function card(j, withTrack) {
  const r = j.run, label = r ? (r.st === 'ready' ? 'READY' : r.st === 'getaway' ? 'GETAWAY' : 'ON NOW') : j.st === 'cool' ? 'WAIT' : j.st === 'pick' ? 'PICK' : j.st === 'setup' ? 'SETUP' : 'NOW';
  let h = `<div class="ms-card${j.st === 'cool' ? ' wait' : ''}"><em>${label}${j.apn ? ` · ${esc(j.apn.toUpperCase())}` : ''}</em><b>${esc(j.n)}</b><small>${esc(j.line)}</small>`;
  h += chips([j.pay[0] === j.pay[1] ? `up to ${usd(j.pay[1])}` : `${usd(j.pay[0])}-${usd(j.pay[1])} a crew`, players(j.pl), j.feat ? [j.featMine ? `Featured x${j.fx}` : `Featured x${j.fx}: taken today`] : '', j.first ? [`First time +${usd(j.first)}`] : '', j.ks ? [`Keepsake: ${j.ks}`] : '', j.veh ? [`Paid ${j.veh[2]} times: ${j.veh[0]} (${j.veh[1]}/${j.veh[2]})`] : '']);
  h += `<span class="ms-do">${esc(doing(j)).replace(/\u0001(.*?)\u0002/, (_, v) => tick(v))}</span>`;
  if (j.su) h += bar(j.su.n, j.su.need) + `<small>${tick(j.su.n)} / ${j.su.need} ${esc(j.su.unit || 's watched')}</small>`;
  if (r) h += `<small>Crew ${r.crew.length} / ${r.max}: ${esc(r.crew.join(', '))}${r.paid ? ` · paid so far ${usd(r.paid)}` : r.st !== 'ready' ? ` · the load ${usd(r.take)}` : ''}</small>`;
  if (r && r.hands) h += `<small>Hired hands: ${r.hands.map((q) => esc(q.n) + (q.down ? ' (down)' : '')).join(', ')} · they take ${r.hcut}% of what is fenced</small>`;
  // (an approach to pick: its three buttons are the card's - each one line of what it needs, one of what it pays)
  if (j.st === 'pick' && j.aps) h += '<div class="ms-aps">' + j.aps.map((a) => `<button class="ms-ap" data-ap="${esc(a.id)}" data-k="${esc(j.k)}"${a.no ? ' disabled' : ''}><b>${esc(a.n)}</b><small>${esc(a.line)}</small><i>${a.no ? `${esc(a.no.replace(/\.$/, ''))} · ` : ''}${usd(a.pay[0])}-${usd(a.pay[1])} a crew · ${players(a.pl)}</i></button>`).join('') + '</div>';
  if (j.btn) h += `<button class="ms-go" data-do="${esc(j.btn.a)}" data-k="${esc(j.k)}"${j.btn.dis || !j.btn.a ? ' disabled' : ''}>${esc(j.btn.label)}</button>`;
  if (j.more.length) h += '<div class="ms-more">' + j.more.map((m) => `<button data-do="${esc(m.a)}" data-k="${esc(j.k)}"${m.a === 'quit' || m.a === 'setoff' || m.a === 'repick' || m.a === 'nohire' ? ' class="q"' : m.a === 'haul' || m.a === 'hire' ? ' class="w"' : ''}${m.dis ? ' disabled' : ''}>${esc(m.label)}</button>`).join('') + '</div>';
  h += '</div>';
  if (withTrack) h += '<div class="ms-track">' + j.tk.map((t) => `<div class="ms-node ${t.st}${t.id === 'finale' ? ' fin' : ''}"><em>${t.st === 'done' ? `✓ DONE${t.h ? ` · ${t.h} h` : ''}` : t.st === 'now' ? 'NOW' : '&nbsp;'}</em><b>${esc(t.n)}</b><small>${esc(t.line)}</small></div>`).join('') + '</div>';
  return h;
}
const invites = (D) => D.inv.map((v) => `<div class="ms-card inv"><em>INVITATION · ${tick(v.left)} s</em><b>${esc(v.name)}</b><small>${esc(v.from)} has a job on and asked you in. No setup needed.</small><button class="ms-go" data-join="${esc(v.id)}">Join ${esc(v.from)}</button></div>`).join('');

// the overview: an invitation, the job you are on, then the tiles
function overview(D) {
  const on = D.jobs.find((j) => j.run) || D.jobs.find((j) => j.su);
  let h = invites(D) + (on ? card(on, false) : '');
  h += '<div class="ms-grid">' + D.tiles.map((t) => {
    const feat = D.jobs.find((j) => j.tile === t.id && j.feat);
    const sub = t.sub || (t.jobs === 1 ? D.jobs.find((j) => j.tile === t.id).n : `${t.jobs} jobs`);
    return `<button class="ms-tile${t.live ? ' live' : ''}" ${t.go ? `data-app="${esc(t.go)}"` : `data-open="${esc(t.id)}"`}><b>${esc(t.n)}</b><small>${esc(sub)}</small>${t.live ? '<i>ON NOW</i>' : feat ? `<i>FEATURED x${feat.fx}</i>` : ''}</button>`;
  }).join('') + '</div>';
  return h + `<p class="ph-hint">A setup is kept ${D.keep} hours. A failed job keeps it.</p>`;
}
// the story's own page (server story.js panel): where it stands, who is asking and for what, the way chosen at each fork
function storyPage(S) {
  let h = `<button class="ph-row" data-back="1">← All missions</button><h3>${esc(S.ch)}: ${esc(S.n)}</h3>`;
  const q = S.now;
  if (q) {
    h += `<div class="ms-card"><em>${S.on ? 'ON NOW' : 'NEXT'} · ${q.i} OF ${q.of}</em><b>${esc(q.n)}</b><small>${esc(q.who)}</small><span class="ms-do">"${esc(q.say)}"</span>`
      + (q.also ? `<small>${esc(q.more)}</small><span class="ms-do">"${esc(q.also)}"</span>` : '')
      + (q.and ? `<small>${esc(q.third)}</small><span class="ms-do">"${esc(q.and)}"</span>` : '')
      + `<small>${esc(q.sub)}</small>${q.cash ? chips([`$${q.cash.toLocaleString('en-US')}`]) : ''}`
      + (S.no ? `<small class="ms-err">${esc(S.no)}</small>` : '')
      + (S.on ? (q.job ? `<button class="ms-go" data-open="${esc(q.job)}">Open the job</button>` : '') + '<div class="ms-more"><button data-st="drop" class="q">Leave it for now</button></div>'
        : `<button class="ms-go" data-st="start"${S.no ? ' disabled' : ''}>${q.i === 1 ? 'Begin' : 'Go on'}</button>`) + '</div>';
  } else h += `<div class="ms-card wait"><em>TOLD</em><b>${esc(S.n)}</b><small>${esc(S.end || '')}</small></div>`;
  h += '<div class="ms-track">' + S.steps.map((x, i) => `<div class="ms-node ${x.st}${i === S.steps.length - 1 ? ' fin' : ''}"><em>${x.st === 'done' ? '✓' : x.st === 'now' ? 'NOW' : i + 1}</em><b>${x.st === 'todo' ? '?' : esc(x.n)}</b>${x.for ? `<small>for ${esc(x.for)}</small>` : ''}</div>`).join('') + '</div>';
  return h + `<p class="ph-hint">${esc(S.line)}</p>` + (S.told ? `<p class="ph-hint">Told: ${esc(S.told.n)}. ${esc(S.told.end)}.</p>` : '');
}
// the strangers (server strangers.js panel): the ones not met - who, and where to look - and where you stand with the rest
const LAB = { new: 'NOT MET', on: 'ON NOW', wait: 'WAITING FOR YOU', done: 'TOLD' };
function peoplePage(L) {
  const order = { on: 0, wait: 1, new: 2, done: 3 };
  let h = '<button class="ph-row" data-back="1">← All missions</button><h3>Strangers</h3><p class="ph-hint">Walk up to one and talk. Nothing runs out: leave it and come back.</p>';
  for (const q of [...L].sort((a, b) => order[a.st] - order[b.st])) {
    h += `<div class="ms-card${q.st === 'done' || q.st === 'new' ? ' wait' : ''}"><em>${LAB[q.st]}${q.i ? ` · ${q.i} OF ${q.of}` : ''}</em><b>${esc(q.n)}</b><small>${esc(q.what)}</small>`
      + (q.say ? `<span class="ms-do">"${esc(q.say)}"</span>` : '') + (q.sub ? `<small>${esc(q.sub)}</small>` : '') + (q.end ? `<small>${esc(q.end)}</small>` : '') + (q.cash ? chips([usd(q.cash)]) : '')
      + (q.st === 'wait' ? `<button class="ms-go" data-who="${esc(q.id)}">Go on</button>` : q.st === 'on' ? '<div class="ms-more"><button data-who="" class="q">Put it down for now</button></div>' : '')
      + (q.x !== undefined && (q.st === 'new' || q.st === 'done') ? `<button class="${q.st === 'new' ? 'ms-go' : 'ph-row'}" data-way="${q.x},${q.y},${esc(q.at)}">Show me where</button>` : '') + '</div>';
  }
  return h;
}
// one tile: its jobs, each a NOW card and its track - the one you are on first, then the one whose setup you are on (12-29, two
// players on a page: Secure Haul taken, and The Run's three ways still on top)
const first = (j) => (j.run ? 2 : j.su ? 1 : 0);
const tilePage = (D, t) => `<button class="ph-row" data-back="1">← All missions</button><h3>${esc(t.n)}</h3>` + invites(D) + (D.jobs.filter((j) => j.tile === t.id).sort((a, b) => first(b) - first(a)).map((j) => card(j, true)).join('') || '<p class="ph-empty">Nothing here yet.</p>');

let asked = 0, last = null, openT = null, shown = '', poll = 0, liveK = '';
export function openTile(id) { openT = id || null; shown = ''; }   // (opened from a title's page at its own jobs: titles.js)
export function render(el, D, ctx) {
  if (!D) { el.innerHTML = '<p class="ph-empty">Loading…</p>'; shown = ''; if (!asked) { asked = 1; ctx.send({ t: 'phone', a: 'missions' }); } return; }
  asked = 0; last = { el, D, ctx }; css();
  const t = openT && D.tiles.find((x) => x.id === openT), lk = (D.jobs.find((j) => first(j)) || {}).k || '';
  if (lk && lk !== liveK) el.scrollTop = 0;   // (just taken: it is at the top)
  liveK = lk;
  const html = `<div class="ms-root">${D.err ? `<p class="ph-hint ms-err">${esc(D.err)}</p>` : ''}${t ? (t.id === 'story' && D.story ? storyPage(D.story) : t.id === 'people' && D.people ? peoplePage(D.people) : tilePage(D, t)) : overview(D)}</div>`;
  // (the same page again - an answer to the look every few seconds below: nothing redrawn, the pad's place kept; only
  // its moving numbers differ: they are set where they stand)
  const still = (h) => h.replace(/<u data-t>[^<]*<\/u>/g, '<u data-t></u>').replace(/data-w style="width:\d+%"/g, 'data-w');
  if (still(html) === still(shown) && el.querySelector('.ms-root')) {
    const vals = [...html.matchAll(/<u data-t>([^<]*)<\/u>/g)].map((m) => m[1]), ws = [...html.matchAll(/data-w style="width:(\d+%)"/g)].map((m) => m[1]);
    [...el.querySelectorAll('[data-t]')].forEach((n, i) => { if (vals[i] !== undefined) n.textContent = vals[i]; });
    [...el.querySelectorAll('[data-w]')].forEach((n, i) => { if (ws[i]) n.style.width = ws[i]; });
    shown = html;
  } else {
    const was = [...el.querySelectorAll('button')].findIndex((b) => b.classList.contains('pfocus'));
    el.innerHTML = html; shown = html;
    const at = el.querySelector('.ms-node.now');   // (a row of steps opens at the one you are on)
    if (at && at.parentNode) at.parentNode.scrollLeft = Math.max(0, at.offsetLeft - at.parentNode.offsetLeft - 8);
    const f = was >= 0 && el.querySelectorAll('button')[was];
    if (f) f.classList.add('pfocus');
    const go = (o) => ctx.send({ t: 'phone', a: 'missions', ...o });
    for (const b of el.querySelectorAll('[data-open]')) b.onclick = () => { openT = b.dataset.open; shown = ''; render(last.el, last.D, last.ctx); el.scrollTop = 0; if (ctx.refocus) ctx.refocus(); };
    for (const b of el.querySelectorAll('[data-back]')) b.onclick = () => { openT = null; shown = ''; render(last.el, last.D, last.ctx); if (ctx.refocus) ctx.refocus(); };
    for (const b of el.querySelectorAll('[data-app]')) b.onclick = () => { if (ctx.openApp) ctx.openApp(b.dataset.app); };
    for (const b of el.querySelectorAll('[data-join]')) b.onclick = () => go({ do: 'join', id: b.dataset.join });
    for (const b of el.querySelectorAll('[data-st]')) b.onclick = () => { go({ do: 'story', op: b.dataset.st }); el.scrollTop = 0; };
    for (const b of el.querySelectorAll('[data-who]')) b.onclick = () => { go({ do: 'people', id: b.dataset.who, op: b.dataset.who ? 'on' : 'drop' }); el.scrollTop = 0; };
    for (const b of el.querySelectorAll('[data-way]')) b.onclick = () => { const [x, y, ...n] = b.dataset.way.split(','); ctx.setWaypoint({ x: +x, y: +y, label: n.join(',') }); ctx.toast(`Waypoint: ${n.join(',')}`, 'info'); ctx.close(); };
    for (const b of el.querySelectorAll('[data-ap]')) b.onclick = () => go({ do: 'ap', k: b.dataset.k, ap: b.dataset.ap });
    for (const b of el.querySelectorAll('[data-do]')) b.onclick = () => {
      const j = last.D.jobs.find((x) => x.k === b.dataset.k), a = b.dataset.do;
      if (a !== 'way') { go({ do: a, k: b.dataset.k }); return; }
      if (!j || !j.way) return;
      ctx.setWaypoint({ x: j.way.x, y: j.way.y, label: j.way.label });
      ctx.toast(`Waypoint: ${j.way.label}`, 'info');
      ctx.close();
    };
  }
  // while something is moving - a run, a setup being watched, an invitation - look again every few seconds
  clearTimeout(poll);
  if (D.inv.length || D.jobs.some((j) => j.run || j.su)) poll = setTimeout(() => { if (last && last.el.isConnected && last.el.offsetParent !== null && last.el.querySelector('.ms-root')) last.ctx.send({ t: 'phone', a: 'missions' }); }, 3000);
}
