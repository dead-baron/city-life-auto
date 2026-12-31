// The real-estate app on the phone (H65; server/systems/realestate.js works out the list): the homes for sale - where
// (the district and how well-to-do it is), the price, the kind, the bedrooms, the parking, the yard, a picture of the
// plan - a waypoint to each, and your own homes with what they're worth. Loaded the first time the app opens (the
// page's start-up code only has its button: client/phone.js), so it costs the page nothing until then.
// Also each place's upkeep (a day's, what's unpaid, shabby - server upkeep.js) with a button to pay it, and your vehicles'
// insurance (insure one, pay a held one's claim - server insurance.js).
import { layout } from '../shared/homelayout.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const TIER = { lux: 'upscale', mid: 'middling', low: 'modest', rough: 'rough end' };
const SORTS = [['near', 'Nearest'], ['cheap', 'Cheapest'], ['dear', 'Priciest']];
const KINDS = [['all', 'All'], ['apartment', 'Apartments'], ['house', 'Houses'], ['big', 'Big'], ['cheap', 'Under $15k'], ['biz', 'Businesses']];
const BIZ_ICON = { farm: '🌾', club: '🪩', hideout: '🕶', shop: '🔧', truck: '🚚', unit: '🏪' };

// ---- the plan's picture: the rooms from above, a few pixels a tile (made once a plan and furnishing) -------------------
const FLOOR = { '.': '#b08a5e', c: '#8f6276', t: '#cdd6da', g: '#8e8e8e', '+': '#a07c52' };
const WALL = { '#': '#262b35', '=': '#8fc6e8', D: '#e08a3c', R: '#5c6470' };
const PIECE = { B: '#5d7fd8', W: '#7a5230', S: '#3b3b3b', F: '#eef2f3', H: '#6fc3df', A: '#9c6b3c', Y: '#c0392b', K: '#9ea3a8', T: '#8b5a2b', C: '#8a5a9a', V: '#1d1d1d', L: '#fafafa', N: '#dcdcdc', O: '#a0522d', Q: '#5d4037', P: '#3c9a40' };
const pics = new Map();
function planPic(plan, tier) {
  const k = plan + ':' + tier;
  if (pics.has(k)) return pics.get(k);
  let url = '';
  try {
    const L = layout(plan, tier), px = 5;
    const cv = document.createElement('canvas');
    cv.width = L.cols * px; cv.height = L.rows * px;
    const g = cv.getContext('2d');
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      const ch = L.cell(tx, ty);
      g.fillStyle = WALL[ch] || FLOOR[ch] || FLOOR['.'];
      g.fillRect(tx * px, ty * px, px, px);
    }
    for (const q of L.pieces) { g.fillStyle = PIECE[q.ch] || '#777'; g.fillRect(q.tx * px + 1, q.ty * px + 1, q.tw * px - 2, q.th * px - 2); }
    url = cv.toDataURL();
  } catch (e) { url = ''; }
  pics.set(k, url);
  return url;
}

// a place's upkeep line: a day's, what's unpaid, shabby (server upkeep.js rowInfo)
const upLine = (u) => (u ? `<small${u.due ? ' class="re-bad"' : ''}>upkeep ${money(u.day)} a day${u.due ? ` · ${money(u.due)} unpaid (${u.n} day${u.n === 1 ? '' : 's'})${u.shab ? ' · looking shabby' : ''}` : ''}</small>` : '');
let style = false;
function addStyle() {
  if (style) return;
  style = true;
  const st = document.createElement('style');
  st.textContent = '.re-chips{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}.re-chips button{padding:3px 8px;border-radius:10px;border:1px solid #4a5568;background:#1c2230;color:#cbd5e1;font-size:12px}.re-chips button.on{background:#2f855a;border-color:#48bb78;color:#fff}'
    + '.re-row{display:flex;gap:8px;align-items:center;width:100%;text-align:left}.re-row img{width:64px;height:auto;max-height:56px;object-fit:contain;image-rendering:pixelated;border-radius:3px;background:#111;flex:none}.re-row .nm{flex:1;min-width:0}.re-row .d{white-space:nowrap;text-align:right}.re-row .d b{display:block;color:#9ae6b4}'
    + '.re-mine{border-left:3px solid #48bb78}.re-bad,.ph-row small.re-bad{color:#feb2b2}.re-act{flex:none;padding:4px 8px;border-radius:6px;border:1px solid #48bb78;background:#22543d;color:#fff;font-size:12px}';
  document.head.appendChild(st);
}

// the app's screen, drawn into the phone (el) from the server's list (msg: null while it's on its way)
let sort = 'near', kind = 'all';
export function render(el, msg, ctx) {
  addStyle();
  if (msg) { sort = msg.sort || sort; kind = msg.kind || kind; }
  let h = '<h3>🏠 Homes</h3>';
  if (!msg) { el.innerHTML = h + '<p class="ph-empty">Loading…</p>'; return; }
  const where = (r) => `${r.d ? esc(r.d) : 'out of town'}${r.dt ? ` (${TIER[r.dt] || esc(r.dt)})` : ''}`;
  const what = (r) => `${esc(r.w)}${r.u ? ` · unit ${r.u}${r.fl > 1 ? `, floor ${r.fl}` : ', ground floor'}` : ''}`;
  const has = (r) => `${r.beds} bed${r.beds === 1 ? '' : 's'} · ${r.k === 'apartment' ? 'parks' : 'garage'} ${r.g}${r.yard ? ` · yard: ${r.yard} plot${r.yard === 1 ? '' : 's'}` : ''}${r.dock ? ' · boathouse' : ''}`;
  if (msg.mine && msg.mine.length) {
    const worth = msg.mine.reduce((n, r) => n + (r.earned ? 0 : r.worth), 0);   // (a title's home is earned: not for sale, worth nothing sold - server titlehomes.js)
    h += `<p class="ph-hint">Yours: ${msg.mine.length} home${msg.mine.length === 1 ? '' : 's'}, worth ${money(worth)}.</p>`;
    h += msg.mine.map((r) => `<button class="ph-row re-row re-mine" data-hwp="m${r.id}"><img alt="" src="${planPic(r.pl, r.tr)}"><span class="nm">${esc(r.n)}${r.spawn ? ' ★' : ''}<small>${what(r)} · ${where(r)}</small><small>${has(r)}</small>${r.owed ? `<small>mortgage: ${money(r.owed)} owed · ${money(r.pay)} a day${r.missed ? ` · ${r.missed} missed!` : ''}</small>` : ''}${upLine(r.up)}</span>${r.earned ? '<span class="d">earned<b>your title\'s</b></span>' : `<span class="d">worth<b>${money(r.worth)}</b><small>sells ${money(r.back)}</small></span>`}</button>`).join('');
  }
  const B = msg.biz || { sale: [], mine: [], total: 0 };   // (the businesses - server/systems/biz.js: the farms, clubs, hideouts, auto shops, the food truck)
  const bizRow = (r, m) => `<button class="ph-row re-row${m ? ' re-mine' : ''}" data-bwp="${m ? 'm' : 's'}${esc(r.id)}"><span class="nm">${BIZ_ICON[r.t] || ''} ${esc(r.n)}<small>${esc(r.w)}${r.f ? ` · ${r.f} field${r.f === 1 ? '' : 's'}` : ''} · ${where(r)}</small>${m ? `<small>${r.rent ? `${money(r.rent)} rent a day, into your bank${r.nx ? ` · ${money(r.rin || 0)} so far · next in ${r.nx <= 1 ? 'under an hour' : `${r.nx} h`}` : ''}` : `${money(r.till)} in the till · ${r.stock} in stock`}</small>${upLine(r.up)}` : `<small>${esc(r.b)}</small>`}</span><span class="d">${m ? `sells<b>${money(r.worth)}</b>` : `<b>${money(r.p)}</b><small>${Math.round(ctx.dist(r) / 32)}m</small>`}</span></button>`;
  const lets = B.mine.filter((r) => r.rent).length, runs = B.mine.length - lets;   // (commercial units: rent, no till)
  if (B.mine.length) h += `<p class="ph-hint">${runs ? `Your businesses: ${runs} - collect their takings at the manager's office.` : ''}${lets ? `${runs ? ' ' : ''}Your commercial units: ${lets} - their rent comes into your bank by itself.` : ''}</p>` + B.mine.map((r) => bizRow(r, true)).join('');
  const U = msg.upkeep;   // (upkeep: a little a day from your bank - server/systems/upkeep.js)
  if (U && U.day) h += `<p class="ph-hint">Upkeep: ${money(U.day)} a day from your bank.${U.due ? ` <b class="re-bad">${money(U.due)} unpaid</b> - unpaid ${U.shabby} days a place looks shabby, ${U.repo} and it's repossessed.` : ' All paid up.'}</p>${U.due ? `<button class="ph-row" data-hup="1">Pay the upkeep owed: ${money(U.due)}</button>` : ''}`;
  if (msg.cars && msg.cars.length) {   // (your vehicles and their insurance: server/systems/insurance.js)
    h += '<h3>Your vehicles</h3><p class="ph-hint">Insured, a wreck or a tow comes back to your garage for a claim; uninsured, it\'s gone.</p>';
    h += msg.cars.map((c) => `<div class="ph-row re-row"><span class="nm">${esc(c.n)}<small>${c.no ? 'no insurance for this one' : c.hold ? `at the insurer's yard: ${money(c.hold)} to pay` : c.ins ? `insured · a claim ${money(c.fee)}${c.k ? ` (${c.k} lately)` : ''}` : `uninsured · worth ${money(c.v)}`}</small></span>${c.no || (c.ins && !c.hold) ? '' : `<button class="re-act" data-${c.hold ? 'hclaim' : 'hins'}="${c.i}">${c.hold ? `Pay ${money(c.hold)}` : `Insure ${money(c.prem)}`}</button>`}</div>`).join('');
  }
  const A = msg.air;   // (aircraft of your own, and where they are sold and kept: server/systems/hangar.js)
  if (A && A.at) {
    const st = (c) => (c.st === 'wr' ? `wrecked · ${money(c.fix)} to rebuild at a hangar` : c.st === 'out' ? 'out - tap for a waypoint to it' : 'in the hangar');
    h += `<h3>Aircraft</h3><p class="ph-hint">Bought and kept at the airports and airstrips - a floatplane at the moorings - from ${money(A.from)}; yours comes out at any of them, and only you fly it.</p>`;
    h += A.mine.map((c, i) => `<${c.x !== undefined ? 'button' : 'div'} class="ph-row re-row re-mine"${c.x !== undefined ? ` data-awp="${i}"` : ''}><span class="nm">${esc(c.n)}<small>${st(c)}</small></span></${c.x !== undefined ? 'button' : 'div'}>`).join('');
    h += `<button class="ph-row" data-awp="at">Waypoint to the nearest hangar: ${esc(A.at.n)}</button>`;
  }
  if (kind === 'biz') {
    h += `<h3>Businesses for sale <small>${B.total}</small></h3><div class="re-chips">${KINDS.map(([k, t]) => `<button data-hkind="${k}" class="${k === kind ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    h += '<p class="ph-hint">Tap one for a waypoint. Buy it at the manager\'s office there - a club\'s at its bar, the garage\'s at its counter, the food truck at the dealership, a shop\'s unit at its counter.</p>';
    h += B.sale.length ? B.sale.map((r) => bizRow(r, false)).join('') : '<p class="ph-empty">Nothing for sale right now.</p>';
    el.innerHTML = h;
    wire(el, msg, ctx, B);
    return;
  }
  h += `<h3>For sale <small>${msg.total} of ${msg.homes} homes</small></h3>`;
  h += `<div class="re-chips">${SORTS.map(([k, t]) => `<button data-hsort="${k}" class="${k === sort ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  h += `<div class="re-chips">${KINDS.map(([k, t]) => `<button data-hkind="${k}" class="${k === kind ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  h += '<p class="ph-hint">Tap one for a waypoint. At its door: take a look inside, then buy it at the front door - or straight from the menu. Apartment buildings list their units in the lobby.</p>';
  h += msg.sale.length ? msg.sale.map((r) => `<button class="ph-row re-row" data-hwp="s${r.id}"><img alt="" src="${planPic(r.pl, r.tr)}"><span class="nm">${esc(r.n)}<small>${what(r)} · ${where(r)}</small><small>${has(r)}</small></span><span class="d"><b>${money(r.p)}</b><small>${r.dep ? `or ${money(r.dep)} down · ` : ''}${Math.round(ctx.dist(r) / 32)}m</small></span></button>`).join('')
    : '<p class="ph-empty">Nothing like that for sale right now.</p>';
  if (msg.matching > msg.sale.length) h += `<p class="ph-hint">… and ${msg.matching - msg.sale.length} more.</p>`;
  el.innerHTML = h;
  wire(el, msg, ctx, B);
}
function wire(el, msg, ctx, B) {
  const A = msg.air || { mine: [] };   // (12-31: it had been render's own, and a tap on an aircraft did nothing)
  for (const b of el.querySelectorAll('[data-awp]')) b.onclick = () => {
    const k = b.dataset.awp, r = k === 'at' ? A.at : A.mine[+k];
    if (!r || r.x === undefined) return;
    ctx.setWaypoint({ x: r.x, y: r.y, label: r.n });
    ctx.toast(`Waypoint: ${r.n}`, 'info');
    ctx.close();
  };
  for (const b of el.querySelectorAll('[data-bwp]')) b.onclick = () => {
    const k = b.dataset.bwp, r = (k[0] === 'm' ? B.mine : B.sale).find((q) => q.id === k.slice(1));
    if (!r) return;
    ctx.setWaypoint({ x: r.x, y: r.y, label: r.n });
    ctx.toast(k[0] === 'm' ? `Waypoint: ${r.n}` : `Waypoint: ${r.n} - ${money(r.p)}. Buy it at the manager's office there.`, 'info');
    ctx.close();
  };
  for (const b of el.querySelectorAll('[data-hup]')) b.onclick = () => ctx.send({ t: 'phone', a: 'upkeep', sort, kind });
  for (const b of el.querySelectorAll('[data-hins]')) b.onclick = () => ctx.send({ t: 'phone', a: 'insure', i: Number(b.dataset.hins), sort, kind });
  for (const b of el.querySelectorAll('[data-hclaim]')) b.onclick = () => ctx.send({ t: 'phone', a: 'claim', i: Number(b.dataset.hclaim), sort, kind });
  for (const b of el.querySelectorAll('[data-hsort]')) b.onclick = () => { sort = b.dataset.hsort; ctx.send({ t: 'phone', a: 'homes', sort, kind }); };
  for (const b of el.querySelectorAll('[data-hkind]')) b.onclick = () => { kind = b.dataset.hkind; ctx.send({ t: 'phone', a: 'homes', sort, kind }); };
  for (const b of el.querySelectorAll('[data-hwp]')) b.onclick = () => {
    const k = b.dataset.hwp, id = Number(k.slice(1));
    const r = (k[0] === 'm' ? msg.mine : msg.sale).find((q) => q.id === id);
    if (!r) return;
    ctx.setWaypoint({ x: r.x, y: r.y, label: r.n });
    ctx.toast(k[0] === 'm' ? `Waypoint: ${r.n}` : `Waypoint: ${r.n} - ${money(r.p)}. At the door: take a look inside.`, 'info');
    ctx.close();
  };
}
