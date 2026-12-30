// The world map's side panel (the UI concept U7): MAP, the place categories with a box each that shows or hides
// their icons on the map (pick a category's name for its places, nearest first - picking one sets your waypoint),
// your waypoint, the transit legend, zoom, Set Waypoint (where the cross is, on a pad), your homes and who's online.
// Built from the shared map data, so new places show up by themselves. client/worldmap.js draws the map itself.
import { DISTRICTS } from '../shared/mapcore.js';
import { TILE } from '../shared/constants.js';
import { racePlaceHidden } from '../shared/hidden.js';
// the district a place is in, by name (as the paused tour's districtAt: kept here so the tour stays out of the page)
const districtAt = (map, x, y) => { const d = map.dist[map.idx(Math.floor(x / TILE), Math.floor(y / TILE))]; return DISTRICTS[d] ? DISTRICTS[d].name : null; };
import { iconImg } from './pixicons.js';
import { icon as pix } from './touchicons.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// the categories: [id, icon, title, place kinds] (a kind goes in the first that lists it)
export const MAP_CATS = [
  { id: 'shops', icon: 'shop', title: 'Shops', kinds: ['convenience', 'gasstation', 'gunshop', 'sports', 'hardware', 'pharmacy', 'grocery', 'clothing', 'tackle', 'pawn', 'fishmarket', 'butcher', 'lodge', 'barber'] },
  { id: 'jobs', icon: 'jobs', title: 'Jobs', kinds: ['jobcenter', 'warehouse', 'farm', 'courthouse', 'salvage', 'huntcamp', 'trapper', 'sar'] },
  { id: 'services', icon: 'services', title: 'Services', kinds: ['hospital', 'police', 'bank', 'atm', 'garage', 'paint', 'dealer'] },
  { id: 'transit', icon: 'transit', title: 'Transit', kinds: ['station', 'airport', 'marina', 'rental', 'charter'] },
  { id: 'homes', icon: 'home', title: 'Safehouses', kinds: ['home'] },
  { id: 'fun', icon: 'activity', title: 'Activities', kinds: ['ride', 'race', 'clubhouse', 'roadhouse', 'winery', 'market', 'fruitstand', 'farmstand', 'snack', 'club', 'coffee', 'bowling', 'cinema', 'arena'] },
  { id: 'baths', icon: 'activity', title: 'Bathhouses', kinds: ['bathhouse'] },   // (nat5: shared/regionpack.js lists a bathhouse's door as one)
  { id: 'gangs', icon: 'skull', title: 'Gangs', kinds: ['gang', 'smuggler', 'fence'] },
  { id: 'sewers', icon: 'sewer', title: 'Sewers', kinds: ['sewerdoor', 'manhole', 'grate', 'outfall'] },   // (12-19: the ways down - sewerPlaces)
];
// each kind's icon (client/pixicons.js)
export const KIND_ICON = {
  convenience: 'shop', gasstation: 'fuel', gunshop: 'gun', sports: 'activity', hardware: 'services', pharmacy: 'pharmacy', grocery: 'shop',
  clothing: 'shirt', tackle: 'fish', pawn: 'shop', fishmarket: 'fish', butcher: 'shop', lodge: 'tent', barber: 'shirt',
  jobcenter: 'jobs', warehouse: 'jobs', farm: 'farm', courthouse: 'jobs', salvage: 'services', huntcamp: 'tent', trapper: 'tent', sar: 'hospital',
  hospital: 'hospital', police: 'police', bank: 'bank', atm: 'bank', garage: 'car', paint: 'car', dealer: 'car', usedlot: 'car',
  sewerdoor: 'sewer', manhole: 'sewer', grate: 'sewer', outfall: 'sewer',
  station: 'transit', airport: 'plane', marina: 'anchor', rental: 'anchor', charter: 'anchor',
  home: 'home', ride: 'star', race: 'car', clubhouse: 'activity', roadhouse: 'bar', winery: 'bar', market: 'shop', fruitstand: 'shop', farmstand: 'shop', snack: 'food',
  club: 'bar', coffee: 'food', gang: 'skull', smuggler: 'skull', fence: 'skull', bowling: 'activity', cinema: 'activity', bathhouse: 'activity', arena: 'star',
};
// the car soccer arenas (map.arenas: not among the world's places) as places at their gates - the big map, this panel
// and the phone's Places list them (the owner, 11-06: "Can't figure out the rocket league arena")
export const arenaPlaces = (map) => (map.arenas || []).map((a, i) => ({ id: `arena${i}`, kind: 'arena', label: `${a.name} (car soccer)`, x: a.gate.x, y: a.gate.y }));
// the ways into the sewers (the map's plan, m.sewers - 12-19, the owner: "Is there a map in game that shows how to
// access it?"): every manhole cover by its street, the alleys' grates, the outfall on the beach, the service door in
// the subway station and the mine whose drain runs down to it
export const sewerPlaces = (map) => {
  const S = map.sewers, out = [];
  for (const [i, r] of ((S && S.routes) || []).entries()) {
    if (r.door) out.push({ id: `sw${i}d`, kind: 'sewerdoor', label: `Sewer door - ${r.door.name} subway`, x: r.door.x, y: r.door.y });
    if (r.cave) out.push({ id: `sw${i}c`, kind: 'sewerdoor', label: `Sewer drain - ${r.cave.name} mine`, x: r.cave.mx, y: r.cave.my });
    if (r.out) out.push({ id: `sw${i}o`, kind: 'outfall', label: 'Storm drain outfall', x: r.out.mx, y: r.out.my });
    r.manholes.forEach((c, k) => out.push({ id: `sw${i}m${k}`, kind: c.g ? 'grate' : 'manhole', label: c.g ? 'Sewer grate - alley' : `Manhole - ${S.names[c.s] || 'street'}`, x: c.x, y: c.y }));
  }
  return out;
};
export const placesOf = (map) => [...(map.places || map.pois), ...arenaPlaces(map), ...sewerPlaces(map)].filter((p) => !racePlaceHidden(map, p));   // (a hidden race's start: not listed)
// shown zoomed all the way out; the rest (the corner shops, the ATMs) once zoomed in
export const MAJOR_KINDS = new Set(['jobcenter', 'hospital', 'sar', 'police', 'bank', 'gunshop', 'station', 'airport', 'garage', 'paint', 'dealer', 'clothing', 'farm', 'warehouse',
  'courthouse', 'marina', 'ride', 'race', 'clubhouse', 'roadhouse', 'gang', 'smuggler', 'winery', 'club', 'pawn', 'fence', 'salvage', 'huntcamp', 'lodge', 'bowling', 'cinema', 'bathhouse', 'arena']);

export const ROLE_ICON = { citizen: '•', criminal: '☠', police: '★', hunter: '◎' };
export const ROLE_NAME = { citizen: 'Citizen', criminal: 'Wanted', police: 'Police', hunter: 'Bounty hunter' };

const KEY = 'cla.mapcats';
function loadCats() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (Array.isArray(v)) return new Set(v); } catch { /* private mode */ }
  return new Set(MAP_CATS.map((c) => c.id).filter((id) => id !== 'homes'));
}

export function createMapWaypoints(ctx) {
  // ctx: { map(), pos(), setWaypoint(w|null), waypoint(), refocus(), setFilter(list|null), myHomes(), players(), transit(),
  //        police(), zoom(k), findMe(), markHere(), device() }
  let group = null, query = '', MT = null;   // (MT: client/maptitles.js, once asked for)
  const cats = loadCats();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...cats])); } catch { /* private mode */ } };
  const dist = (p) => { const me = ctx.pos(); return Math.hypot(p.x - me.x, p.y - me.y); };
  const fmt = (d) => (d >= 1000 * 32 ? `${(d / 32000).toFixed(1)} km` : `${Math.round(d / 32)} m`);

  function places(g) {
    const map = ctx.map();
    let list = placesOf(map).filter((p) => p && g.kinds.includes(p.kind));   // (World v3's window: the whole world's places)
    if (g.id === 'homes') {
      const mine = new Set(ctx.myHomes().map((h) => h.id));
      list = list.filter((p) => !mine.has(p.home));
    }
    return list.map((p) => ({ p, d: dist(p) })).sort((a, b) => a.d - b.d)
      .filter((q, i, all) => !all.slice(0, i).some((o) => o.p.label === q.p.label && Math.hypot(o.p.x - q.p.x, o.p.y - q.p.y) < 640))   // (the market's rows of stalls: once)
      .slice(0, g.id === 'homes' ? 12 : 30);
  }
  const padGlyph = (b, label) => (ctx.device() === 'gamepad' ? `<span class="g-pad pad-${b.toLowerCase()}">${b}</span> ` : '') + label;

  function legend() {
    const T = ctx.transit();
    const rows = [];
    for (const L of (T && T.lines) || []) rows.push(`<div class="lg"><i class="ln" style="background:${esc(L.col)}"></i>${esc(L.name)}</div>`);
    rows.push('<div class="lg"><i class="ln rail"></i>Railroad</div>');
    if (T && T.ferries && T.ferries.length) rows.push('<div class="lg"><i class="ln ferry"></i>Ferry route</div>');
    rows.push('<div class="lg"><i class="dot"></i>Bus stop</div>');
    rows.push(`<div class="lg">${iconImg('anchor', 14)}Ferry pier</div>`);
    return `<div class="bm-legend">${rows.join('')}</div>`;
  }

  function render() {
    const el = $('bm-list');
    const wp = ctx.waypoint();
    if (!group) {
      ctx.setFilter(null);
      const mine = ctx.myHomes(), ps = ctx.players();
      // (LandHub: the waypoint first, then what's shown - a chip a category, the colour of its marks - then the places by
      // kind, nearest first; zoom and find-me sit on the map itself)
      const j = ctx.job && ctx.job();
      el.innerHTML = (j ? `<div class="bm-card job" data-job="1"><small>${ctx.police() ? 'DISPATCH' : 'YOUR JOB'}</small><b>${esc(j.text)}</b><div class="bm-cr"><span>${fmt(dist(j))}</span><button class="btn" data-jobgo="1">Show</button></div></div>` : '')
        + (wp ? `<div class="bm-card"><small>WAYPOINT</small><b>${esc(wp.label)}</b><div class="bm-cr"><span>${fmt(dist(wp))}</span><button class="btn" data-clear="1">Clear</button></div></div>` : '')
        // (UI-10, UIC-01: a search box; then the legend - each kind of place a row: its name lists them nearest first, its
        // switch shows or hides its marks on the map - one row a kind, where the chips and the list were two)
        + `<label class="bm-search">${pix('search')}<input class="field" id="bm-q" type="search" placeholder="Search places..." autocomplete="off" spellcheck="false" value="${esc(query)}"></label><div id="bm-found"></div>`
        + '<div class="bm-h">LEGEND</div><div class="bm-cats">' + MAP_CATS.map((c) => `<div class="bm-cat"><button class="bm-catname" data-group="${c.id}">${iconImg(c.icon, 20)}<span>${c.title}</span></button><input type="checkbox" class="toggle bm-chip" data-toggle="${c.id}" aria-label="Show ${esc(c.title)} on the map"${cats.has(c.id) ? ' checked' : ''}></div>`).join('') + '</div>'
        + (ctx.device() === 'gamepad' ? `<button class="bm-setwp" data-mark="1">${padGlyph('Y', 'Set Waypoint')}</button>` : '')
        + legend()
        + '<div class="bm-more">'
        + (mine.length ? `<button class="bm-row" data-mine="1">${iconImg('home', 16)}My homes (${mine.length})</button>` : '')
        + `<button class="bm-row" data-titles="1">${iconImg('star', 16)}Titles: where to go</button>`
        + `<button class="bm-row" data-players="1">${iconImg('people', 16)}Players online${ps.length ? ` (${ps.length})` : ''}</button>`
        + '</div>';
    } else if (group === 'players') {
      // everyone online: name, role and district (devs also get their spot on the map)
      ctx.setFilter(null);
      const ps = ctx.players();
      el.innerHTML = `<button class="bm-row back" data-back="1">◀ Players online (${ps.length})</button>`
        + (ps.length ? ps.map((q, i) => `<button class="bm-row" data-pl="${i}"${q.x === undefined ? ' disabled' : ''}><span class="ic">${q.me ? '★' : ROLE_ICON[q.r] || '•'}</span><span class="nm">${esc(q.n)}${q.me ? ' (you)' : ''}${q.dm ? ' [dev]' : ''}<small>${esc(ROLE_NAME[q.r] || '')}${q.w ? ' ' + '★'.repeat(q.w) : ''}${q.d ? ' · ' + esc(q.d) : ''}</small></span></button>`).join('') : '<p class="bm-hint">Just you.</p>');
      el.querySelectorAll('[data-pl]').forEach((b) => { b.onclick = () => { const q = ps[Number(b.dataset.pl)]; if (q && q.x !== undefined) { ctx.setWaypoint({ x: q.x, y: q.y, label: q.n }); render(); } }; });
    } else if (group === 'titles') {
      ctx.setFilter(null);
      el.innerHTML = '<button class="bm-row back" data-back="1">◀ Titles: where to go</button>' + (MT ? MT.LIST.map((t) => `<button class="bm-row" data-group="t:${t.k}"><span class="nm">${esc(t.name)}<small>${esc(t.say)}</small></span></button>`).join('') : '<div class="bm-h">Loading...</div>');
      if (!MT) import('./maptitles.js').then((m) => { MT = m; if (group === 'titles') render(); }, () => {});
    } else {
      const T = group.startsWith('t:') && MT ? MT.LIST.find((t) => t.k === group.slice(2)) : null, g = T ? { id: group, title: T.name, kinds: T.kinds } : MAP_CATS.find((q) => q.id === group);
      const list = group === 'mine'
        ? ctx.myHomes().map((h) => ({ p: { id: -1, x: h.x, y: h.y, label: h.name, home: h.id }, d: dist(h) }))
        : places(g);
      ctx.setFilter(list.map(({ p }) => p));
      const title = group === 'mine' ? 'My homes' : g.title;
      el.innerHTML = `<button class="bm-row back" data-back="1">◀ ${esc(title)}</button>`
        + (list.length ? list.map(({ p, d }, i) => `<button class="bm-row" data-i="${i}"><span class="ic">${i + 1}</span><span class="nm">${esc(p.label)}<small>${esc((DISTRICTS[p.d] && DISTRICTS[p.d].name) || districtAt(ctx.map(), p.x, p.y) || '')}</small></span><span class="d">${fmt(d)}</span></button>`).join('') : '<p class="bm-hint">None in the city.</p>');
      el.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { const { p } = list[Number(b.dataset.i)]; ctx.setWaypoint({ x: p.x, y: p.y, label: p.label }); render(); }; });
    }
    el.querySelectorAll('[data-group]').forEach((b) => { b.onclick = () => { group = b.dataset.group; render(); }; });
    el.querySelectorAll('[data-toggle]').forEach((b) => { b.onchange = () => toggle(b.dataset.toggle, b.checked); });
    const q = el.querySelector('#bm-q');
    if (q) { q.oninput = () => { query = q.value; found(); }; q.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') q.blur(); }; found(); }
    el.querySelectorAll('[data-mine]').forEach((b) => { b.onclick = () => { group = 'mine'; render(); }; });
    el.querySelectorAll('[data-players]').forEach((b) => { b.onclick = () => { group = 'players'; render(); }; });
    el.querySelectorAll('[data-titles]').forEach((b) => { b.onclick = () => { group = 'titles'; render(); }; });
    el.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { group = group && group.startsWith('t:') ? 'titles' : null; render(); }; });
    el.querySelectorAll('[data-jobgo]').forEach((b) => { b.onclick = () => { const j = ctx.job(); if (j) ctx.center(j.x, j.y); }; });
    el.querySelectorAll('[data-clear]').forEach((b) => { b.onclick = () => { ctx.setWaypoint(null); render(); }; });
    el.querySelectorAll('[data-zoom]').forEach((b) => { b.onclick = () => ctx.zoom(Number(b.dataset.zoom) > 0 ? 1.6 : 1 / 1.6); });
    el.querySelectorAll('[data-me]').forEach((b) => { b.onclick = () => ctx.findMe(); });
    el.querySelectorAll('[data-mark]').forEach((b) => { b.onclick = () => { ctx.markHere(); render(); }; });
    ctx.refocus();
  }
  function toggle(id, on = !cats.has(id)) {
    if (on) cats.add(id); else cats.delete(id);
    save();
    const b = $('bm-list').querySelector(`[data-toggle="${id}"]`);
    if (b) b.checked = cats.has(id);
  }
  // the search: every place whose name has the words in it, nearest first (a tap sets the waypoint)
  function found() {
    const el = $('bm-found');
    if (!el) return;
    const w = query.trim().toLowerCase();
    if (w.length < 2) { el.innerHTML = ''; return; }
    const map = ctx.map(), seen = new Set();
    const hits = placesOf(map).filter((p) => p && p.label && p.label.toLowerCase().includes(w)).map((p) => ({ p, d: dist(p) })).sort((a, b) => a.d - b.d)
      .filter(({ p }) => { if (seen.has(p.label)) return false; seen.add(p.label); return true; }).slice(0, 6);
    el.innerHTML = hits.length ? hits.map(({ p, d }, i) => `<button class="bm-row" data-hit="${i}"><span class="ic">${iconImg(KIND_ICON[p.kind] || 'star', 16)}</span><span class="nm">${esc(p.label)}<small>${esc((DISTRICTS[p.d] && DISTRICTS[p.d].name) || districtAt(map, p.x, p.y) || '')}</small></span><span class="d">${fmt(d)}</span></button>`).join('') : '<p class="bm-hint">Nothing by that name.</p>';
    el.querySelectorAll('[data-hit]').forEach((b) => { b.onclick = () => { const { p } = hits[Number(b.dataset.hit)]; ctx.setWaypoint({ x: p.x, y: p.y, label: p.label }); ctx.center(p.x, p.y); render(); }; });
  }

  return {
    open() { group = null; render(); },
    back() { if (group) { group = group.startsWith('t:') ? 'titles' : null; render(); return true; } return false; },
    refresh: render,
    refreshPlayers() { if (group === 'players') render(); },
    // the transit legend, when the lines come in (in place: the panel's focus stays where it is)
    refreshLegend() { const el = $('bm-list').querySelector('.bm-legend'); if (el) el.outerHTML = legend(); },
    toggle,
    cats,
    get inGroup() { return !!group; },
  };
}
