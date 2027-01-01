// The in-game phone, the hub's PHONE tab (UI-3): the job you're on first (what it is, the step, the pay, Show on map,
// Quit job), then every app on one screen as a grid of line icons - no paging - and a row of quick actions apart from
// them. In an app its name is in the header with a 44 px Back. Find places (nearest of each kind, read from the shared
// map), the job board as short cards (what it is, the pay, how far, the first step: client/jobcard.js; one tap to
// accept), the Bounties app (server/systems/bounties.js), the Log of every note in full (client/notelog.js). It lives
// in the overlay system, so a controller navigates it like every other menu.
import { JOB_TIERS } from '../shared/rules.js';
import { DISTRICTS } from '../shared/mapcore.js';
import { TILE } from '../shared/constants.js';
import { jobCardHtml } from './jobcard.js';
import { noteLog, clearLog } from './notelog.js';
import { icon as pix } from './touchicons.js';
import { placesOf, arenaPlaces } from './mapwaypoints.js';
const LISTED = new Set(['patrol', 'fire', 'medic', 'drive', 'delivery', 'mail', 'farm']);   // (the job list's own sections; the rest under Work)
// the district a place is in, by name (as the paused tour's districtAt: kept here so the tour stays out of the page)
const districtAt = (map, x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), d = map.inside(tx, ty) ? map.dist[map.idx(tx, ty)] : -1; return DISTRICTS[d] ? DISTRICTS[d].name : null; };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Place finder categories -> POI kinds (labels say what you'd go there for)
export const PLACE_GROUPS = [
  { id: 'emergency', icon: '<b class="ic-h">H</b>', title: 'Hospitals & police', kinds: ['hospital', 'police'] },
  { id: 'money', icon: '$', title: 'Banks & ATMs', kinds: ['bank', 'atm'] },
  { id: 'shops', icon: '🛒', title: 'Shops', kinds: ['convenience', 'gasstation', 'gunshop', 'sports', 'hardware', 'pharmacy', 'coffee', 'grocery', 'clothing', 'barber', 'tackle'] },
  { id: 'out', icon: '🎡', title: 'Food & days out', kinds: ['winery', 'clubhouse', 'roadhouse', 'market', 'fruitstand', 'farmstand', 'snack', 'ride', 'race', 'bowling', 'cinema', 'arena'] },
  { id: 'baths', icon: '♨', title: 'Bathhouses & spas', kinds: ['bathhouse'] },
  { id: 'sell', icon: '⇄', title: 'Sell stuff', kinds: ['pawn', 'fence', 'fishmarket', 'tackle', 'winery', 'market', 'fruitstand', 'farmstand', 'salvage'] },
  { id: 'cars', icon: '🔧', title: 'Cars & boats', kinds: ['usedlot', 'dealer', 'garage', 'marina', 'rental'] },
  { id: 'work', icon: '💼', title: 'Work & law', kinds: ['jobcenter', 'warehouse', 'farm', 'courthouse'] },
  { id: 'gang', icon: '☠', title: 'Gang HQs', kinds: ['gang', 'smuggler'] },
];
const KIND_NOTE = {
  hospital: 'heal up', police: 'badge, evidence', bank: 'deposit / withdraw', atm: 'deposit / withdraw', gunshop: 'guns & ammo', sports: 'bats, fishing',
  hardware: 'melee tools', pharmacy: 'med kits', coffee: 'stamina', grocery: 'produce drop-off', clothing: 'clothes, fitting room', barber: 'haircuts', pawn: 'buy & sell gear',
  fence: 'black market', fishmarket: 'sell fish, rods', tackle: 'rods, bait, sell fish', paint: 'respray & lose the heat', garage: 'repair, respray', dealer: 'buy cars', usedlot: 'cheap used cars', marina: 'buy boats', rental: 'rent a boat or jet ski', warehouse: 'courier jobs', jobcenter: 'office work, the job computer',
  farm: 'harvest jobs', convenience: 'snacks, drinks, bandages', gasstation: 'snacks, drinks, bandages', courthouse: 'bounties', gang: 'syndicate turf / join the gang', smuggler: 'members only - boat to the Rock', charter: 'deep-sea charters (boat)', sar: 'search & rescue: sign on for rescue shifts',
  winery: 'wine tasting; buys grapes', clubhouse: 'the clubhouse bar', roadhouse: 'biker roadhouse: beer, rye; the clubs hang out', market: 'bread, fruit, honey; buys fruit', fruitstand: 'fruit, cider; pick your own', farmstand: 'honey, lemonade; buys honey',
  snack: 'hot dogs, lemonade', bathhouse: 'showers, hot baths, a sauna', salvage: 'buys scrap', ride: 'rides', race: 'races: pull up to the start', bowling: 'ten-pin bowling: rent a lane', cinema: 'the movies: tickets & popcorn', arena: 'car soccer: join at the gate',
};

const FEED_ICON = { soccer: '⚽', snatch: '👜', drop: '📦', shootout: '💥', robbery: '🚨', arrest: '🚓', bounty: '🎯', wanted: '★', pet: '🐾', fight: '👊', faint: '🚑', wallet: '👛', streetrace: '🏁', copchase: '🚓', armored: '🚚', cargo: '📦', dock: '🚢' };
const CAL_ICON = { armored: '🚚', dock: '🚢', gangwar: '💥', crackdown: '🚓', racenight: '🏁', soccercup: '⚽', derby: '🎣', skatejam: '🛹', newyear: '🎆' };   // (the event calendar: server calendar.js)

// line icons (24 x 24, the stroke in the text's colour): the apps and the quick actions
const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  jobs: P('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
  places: P('<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  transit: P('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/>'),
  feed: P('<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2"/><path d="M8 9h5M8 13h5"/>'),
  bounties: P('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
  homes: P('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  skills: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  crew: P('<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20a6 6 0 0 1 12 0M14 20a4 4 0 0 1 7 0"/>'),
  log: P('<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>'),
  camera: P('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  atm: P('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v6M18 9v6"/>'),
  dance: P('<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>'),
  emote: P('<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>'),
  radio: P('<rect x="3" y="8" width="18" height="12" rx="2"/><circle cx="8" cy="14" r="3"/><path d="M14 12h4M14 16h4M6 8l12-5"/>'),
  clear: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  cruiser: P('<path d="M3 15l2-6h14l2 6v4H3z"/><path d="M10 6h4M12 4v2"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>'),
  stash: P('<rect x="4" y="5" width="16" height="15" rx="2"/><circle cx="12" cy="12.5" r="3"/><path d="M12 9.5v1M16 8h1M4 20v1M20 20v1"/>'),
  valet: P('<path d="M4 15l2-5h12l2 5v3H4z"/><circle cx="8" cy="18" r="1.5"/><circle cx="16" cy="18" r="1.5"/><path d="M12 3v4M10 5l2 2 2-2"/>'),
};
// the apps, in the grid's order: [screen, name] (UI-10, UIC-04: the Guide last - the in-game wiki: client/guide.js; Report
// bug before it, the form to the team: client/bugreport.js)
const APPS = [['next', "What's next"], ['jobs', 'Jobs'], ['missions', 'Missions'], ['places', 'Places'], ['transit', 'Transit'], ['feed', 'City feed'], ['bounties', 'Bounties'], ['homes', 'Homes'], ['quick', 'Quick Play'], ['skills', 'Skills'], ['titles', 'Titles'], ['feats', 'Medals'], ['crew', 'Crew'], ['msgs', 'Messages'], ['radio', 'Radio'], ['log', 'Log'], ['camera', 'Camera'], ['fishlog', 'Fish log'], ['bug', 'Report bug'], ['guide', 'Guide']];
// their pixel icons (client/touchicons.js, the icon sheet's phone apps), a place group's, a skill's
const APP_PIX = { next: 'star', jobs: 'jobs', missions: 'rob', places: 'places', transit: 'transit', feed: 'feed', bounties: 'bounties', homes: 'homes', quick: 'arcade', skills: 'skills', titles: 'shield', feats: 'medal', crew: 'crew', msgs: 'chat', radio: 'radioapp', log: 'log', camera: 'camera', fishlog: 'fish', guide: 'guide', bug: 'bug' };
const GROUP_PIX = { emergency: 'hospital', money: 'bank', shops: 'shop', out: 'food', baths: 'bathhouse', sell: 'sell', cars: 'car', work: 'legal', gang: 'gang' };
const SKILL_PIX = { strength: 'hit', stamina: 'sprint', swimming: 'swim', driving: 'car', shooting: 'aim', constitution: 'heart' };
const JOB_FILTERS = [['all', 'All'], ['driving', 'Driving'], ['delivery', 'Delivery'], ['service', 'Service']];
const NAME = Object.fromEntries([...APPS, ['group', 'Places'], ['home', 'Home'], ['emotes', 'Emotes']]);
// what a job is, by its type (the board's job: server phone.js boardFor)
const JOB_NAME = { courier: 'DELIVERY', farm: 'FARM', fieldwork: 'FARM WORK', patrol: 'PATROL', sar: 'SEARCH & RESCUE', dusting: 'CROP DUSTER', charter: 'CHARTER PILOT', coast: 'COAST GUARD', fire: 'FIREFIGHTER', medic: 'PARAMEDIC', cab: 'TAXI', bus: 'BUS DRIVER', towjob: 'TOW TRUCK', trainjob: 'TRAIN JOB', forklift: 'FORKLIFT', fishboat: 'FISHING BOAT', ranger: 'PARK RANGER' };
// the Skills app's district standing (server reputation.js panel): a word a district - those that aren't Neutral, where
// you own something and where you are
const REP_TONE = { Feared: 'bad', Disliked: 'warn', Liked: 'good', Loved: 'good' };
function repRows(rep) {
  if (!rep) return '';
  return '<h3>Districts</h3>' + rep.map((r) => `<div class="ph-st ph-rep"><span class="nm">${esc(r.n)}${r.here || r.own ? `<small>${[r.here ? 'you are here' : '', r.own ? 'you own property here' : ''].filter(Boolean).join(' · ')}</small>` : ''}</span><b class="${REP_TONE[r.w] || ''}">${esc(r.w)}</b></div>`).join('')
    + '<p class="ph-hint">Everywhere else: Neutral. Robbing shops and crimes people see make a district fear you; helping people makes it like you. It fades over about a week.</p>';
}
export function createPhone(ctx) {
  // ctx: { map(), pos(), isCop(), send(obj), setWaypoint(wp|null), waypoint(), toast(text, tone), refocus() }
  let screen = 'home', group = null, board = null, feed = null, bty = null, transit = null, skl = null, crew = null;
  let homes = null, RE = null, RADIO = null, jobFilter = 'all';   // the real-estate app (H65): the server's list, and its code - client/realestate.js, loaded when it opens
  let GD = null, BR = null;   // the Guide's code (client/guide.js) and Report bug's (client/bugreport.js), loaded when they open
  let TL = null, tlData = null, FT = null, ftData = null;   // (Titles; Achievements: client/feats.js)
  let MS = null, msData = null;   // (the Missions app: client/missions.js - the jobs on the mission frame, their setups, a run's crew)
  let FL = null, fishData = null;   // the Fish log's code (client/fishlog.js, with the fish's art) and the server's log (fishing.js logInfo)
  let cal = null, calAt = 0, calTick = 0;   // the event calendar's "Coming up" (server calendar.js listing), when it came, its countdown's timer
  let WN = null, nxS = null;   // the "What's next" app's code (client/whatsnext.js, loaded when it opens) and the server's state for it
  let taking = null;   // the job just accepted: its waypoint once the server says yes
  const dist = (p) => { const me = ctx.pos(); return Math.hypot(p.x - me.x, p.y - me.y); };
  const m = (d) => `${Math.round(d / 32)}m`; // 1 tile = 1 m, same scale as the event arrows
  const km = (d) => (d >= 32000 ? `${(d / 32000).toFixed(1)} km` : m(d));
  // a group's places, nearest first (a place with more than one counter - the market's rows of stalls - once, at the
  // nearest; World v3's window: the whole world's places, from the index - map.places)
  const PLACES_OPEN = 4;
  function placesIn(g) {
    const map = ctx.map();
    return placesOf(map).filter((p) => p && g.kinds.includes(p.kind)).map((p) => ({ p, d: dist(p) })).sort((a, b) => a.d - b.d)
      .filter((q, i, all) => !all.slice(0, i).some((o) => o.p.label === q.p.label && Math.hypot(o.p.x - q.p.x, o.p.y - q.p.y) < 640));
  }
  function placeRow(p, d, i) {
    const map = ctx.map(), wp = ctx.waypoint(), on = wp && Math.abs(wp.x - p.x) < 1 && Math.abs(wp.y - p.y) < 1;
    return `<button class="ph-row ph-place${on ? ' on' : ''}" data-poi="${p.id}"><span class="ic">${pix(i === 0 || on ? 'pin' : 'places')}</span><span class="nm">${esc(p.label)}<small>${esc(KIND_NOTE[p.kind] || '')} · ${esc((DISTRICTS[p.d] && DISTRICTS[p.d].name) || districtAt(map, p.x, p.y) || '')}</small></span><span class="d">${km(d)}</span></button>`;
  }

  // the season badges you've earned and the titles kept with their season (server seasons.js badges)
  const seasRow = (z) => (z ? `<div class="ph-st"><span class="ic">${pix('star')}</span>Seasons<b>${z.played.length ? z.played.map((n) => `S${n}`).join(' · ') : `S${z.n}`}</b></div>${z.titles.length ? `<p class="ph-hint">Kept for good: ${z.titles.map(esc).join(', ')}</p>` : ''}` : '');
  // (an app that opens another: Missions its Bounties board, a title's page its missions)
  const actx = () => ({ ...ctx, openApp: (a) => { screen = a; render(); if (a === 'bounties') ctx.send({ t: 'phone', a: 'bounties' }); if (ctx.refocus) ctx.refocus(); } });
  function render() {
    const el = $('ph-screen');
    $('ph-back').classList.toggle('hidden', screen === 'home');
    $('phone').classList.toggle('at-home', screen === 'home');
    ctx.title?.(NAME[screen === 'group' ? 'group' : screen] || 'Phone');
    if (screen === 'home') {
      const wp = ctx.waypoint();
      // crimes you saw (server law.js sawCrime): a minute to call each one in
      const saw = (board && board.saw) || [];
      const quick = [['atm', 'Nearest ATM'], ['stash', 'Find my weapons'], ['valet', 'Have my car delivered'], ['dance', 'Dance'], ['emote', 'Emote']];   // (your stash: server arms.js; the valet: server mycar.js)
      if (ctx.canCruiser && ctx.canCruiser()) quick.push(['cruiser', 'Call a cruiser']);
      if (wp) quick.push(['clearwp', 'Clear waypoint']);
      // (the owner, 12-27 21:41: the debug menu "as the top option on the phone too" - for whoever the page lets into it,
      // body.dbg-ok: main.js syncDebugUi; it presses the Start menu's own first row, index.html #pz-dev)
      const dbg = document.body.classList.contains('dbg-ok') ? '<button class="ph-row" data-act="dev"><span class="nm">Debug menu<small>owner and admins only</small></span></button>' : '';
      el.innerHTML = dbg + saw.map((q) => `<div class="ph-card saw"><b>You saw: ${esc(q.label)}</b> by ${esc(q.name)}<small>${esc(q.desc)}</small>${q.done ? '<em>Called in</em>' : `<button data-report="${q.id}">📞 Call it in (${q.left}s)</button>`}</div>`).join('')
        + curJob()
        + `<div class="ph-grid">${APPS.map(([k, n]) => `<button class="ph-app${(k === 'next' && ctx.nextDot && ctx.nextDot()) || (k === 'msgs' && ctx.msgsDot && ctx.msgsDot()) ? ' dot' : ''}" data-go="${k}"><span class="ph-tile">${pix(APP_PIX[k])}</span>${n}</button>`).join('')}</div>`
        + `<div class="ph-quick">${quick.map(([k, n]) => `<button class="btn" data-act="${k === 'atm' ? 'atm' : k === 'clearwp' ? 'clearwp' : k}">${ICON[k === 'clearwp' ? 'clear' : k]}${n}</button>`).join('')}</div>`
        + (wp ? `<p class="ph-hint">Waypoint: <b>${esc(wp.label)}</b> · ${m(dist(wp))}</p>` : '');
    } else if (screen === 'places') {   // (UIC-02: each kind of place a row; open one and its nearest few are under it - a tap sets the waypoint)
      el.innerHTML = '<div class="ph-acc">' + PLACE_GROUPS.map((g) => {
        const open = g.id === group, list = open ? placesIn(g) : null;
        return `<button class="ph-row ph-grp${open ? ' open' : ''}" data-grp="${g.id}" aria-expanded="${open}"><span class="ic">${pix(GROUP_PIX[g.id] || 'pin')}</span><span class="nm">${g.title}</span><span class="chev">${pix('chevron')}</span></button>`
          + (open ? `<div class="ph-sub">${list.length ? list.slice(0, PLACES_OPEN).map(({ p, d }, i) => placeRow(p, d, i)).join('') + (list.length > PLACES_OPEN ? `<button class="ph-row ph-more" data-group="${g.id}"><span class="nm">All ${list.length}</span><span class="chev">${pix('chevron')}</span></button>` : '') : '<p class="ph-empty">None in the city yet.</p>'}</div>` : '');
      }).join('') + '</div>';
    } else if (screen === 'group') {
      const g = PLACE_GROUPS.find((q) => q.id === group);
      const pois = placesIn(g);
      el.innerHTML = `<h3>${g.title}</h3>` + (pois.length ? pois.map(({ p, d }, i) => placeRow(p, d, i)).join('') : '<p class="ph-empty">None in the city yet.</p>');
    } else if (screen === 'next') {   // (careers, the three cards, the goals: client/whatsnext.js - server whatsnext.js)
      if (WN) { WN.render(el, nxS, { send: ctx.send, refocus: ctx.refocus }); return; }
      el.innerHTML = '<p class="ph-empty">Loading…</p>';
      import('./whatsnext.js').then((mod) => { WN = mod; if (screen === 'next') render(); }).catch((e) => console.warn('[next]', e));
    } else if (screen === 'guide') {   // (the in-game wiki, built from the game's data: client/guide.js, shared/guide.js)
      if (GD) { GD.render(el, { map: ctx.map, send: ctx.send, close: ctx.close, refocus: ctx.refocus, me: ctx.me, take: ctx.guideSec }); return; }
      el.innerHTML = '<p class="ph-empty">Loading…</p>';
      import('./guide.js').then((mod) => { GD = mod; if (screen === 'guide') render(); }).catch((e) => console.warn('[guide]', e));
    } else if (screen === 'missions') {   // (client/missions.js; its Bounties tile opens the Bounties app)
      if (MS) { MS.render(el, msData, actx()); return; }
      el.innerHTML = '<p class="ph-empty">Loading…</p>';
      import('./missions.js').then((mod) => { MS = mod; if (screen === 'missions') render(); }).catch((e) => console.warn('[missions]', e));
    } else if (screen === 'titles') {   // (client/titles.js)
      if (TL) { TL.render(el, tlData, actx()); return; }
      el.innerHTML = '<p class="ph-empty">Loading…</p>';
      import('./titles.js').then((mod) => { TL = mod; if (screen === 'titles') render(); }).catch((e) => console.warn('[titles]', e));
    } else if (screen === 'feats') {   // (client/feats.js)
      if (FT) { FT.render(el, ftData, actx()); return; }
      el.innerHTML = '<p class="ph-empty">Loading…</p>';
      import('./feats.js').then((mod) => { FT = mod; if (screen === 'feats') render(); }).catch((e) => console.warn('[feats]', e));
    } else if (screen === 'fishlog') {   // (your cooler, every kind you've caught, the records: client/fishlog.js)
      if (FL) { FL.render(el, fishData); return; }
      el.innerHTML = '<p class="ph-empty">Loading…</p>';
      import('./fishlog.js').then((mod) => { FL = mod; if (screen === 'fishlog') render(); }).catch((e) => console.warn('[fishlog]', e));
    } else if (screen === 'bug') {   // (Report a bug: the form, the screenshot, what goes with it - client/bugreport.js)
      if (BR) { BR.render(el, ctx.bug()); return; }
      el.innerHTML = '<p class="ph-empty">Loading…</p>';
      import('./bugreport.js').then((mod) => { BR = mod; if (screen === 'bug') render(); }).catch((e) => console.warn('[bug]', e));
    } else if (screen === 'feed') {
      const ago = (s) => (s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`);
      const left = (c) => (c.live ? 'NOW' : c.etaS === null ? 'soon' : (() => { const s = Math.max(0, Math.round(c.etaS - (Date.now() - calAt) / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; })());
      const coming = cal && cal.length ? '<p class="ph-hint"><b>Coming up</b></p>' + cal.map((c, i) => `<button class="ph-row feed cal${c.on ? '' : ' off'}" data-cal="${i}"${c.x === null ? ' disabled' : ''}><span class="ic">${CAL_ICON[c.id] || '📅'}</span><span class="nm">${esc(c.title)}<small>${esc(c.sub)}${c.pay ? ` · up to $${Number(c.pay).toLocaleString('en-US')}` : ''}</small></span><span class="d" data-cal-eta="${i}">${left(c)}</span></button>`).join('') + '<p class="ph-hint"><b>Lately</b></p>' : '';
      if (cal && !calTick) calTick = setInterval(() => { if (screen !== 'feed' || !cal) { clearInterval(calTick); calTick = 0; return; } for (const sp of document.querySelectorAll('[data-cal-eta]')) { const c = cal[Number(sp.dataset.calEta)]; if (c) sp.textContent = left(c); } }, 1000);
      el.innerHTML = '<h3>City feed</h3><p class="ph-hint">What\'s going on anywhere in the city. Tap one to set a waypoint.</p>' + coming + (!feed ? '<p class="ph-empty">Loading…</p>'
        : feed.length ? feed.map((f, i) => `<button class="ph-row feed ${esc(f.kind)}" data-feed="${i}"${f.x === null ? ' disabled' : ''}><span class="ic">${FEED_ICON[f.kind] || '•'}</span><span class="nm">${esc(f.text)}<small>${esc(f.where || 'the city')} · ${ago(f.ago)}</small></span><span class="d">${f.x === null ? '' : m(dist(f))}</span></button>`).join('')
          : '<p class="ph-empty">Quiet out there right now.</p>');
    } else if (screen === 'skills') {   // (the six skills, levelled by doing things: server skills.js)
      const me = ctx.me && ctx.me(), fel = me ? me.felonies | 0 : 0;
      // (UIC-03: your standing in a gold card - UI-8 took the numbers off the HUD - then each skill, its level and a bar)
      const standing = me ? `<div class="ph-stand"><h3>Standing</h3><div class="ph-st"><span class="ic">${pix('friend')}</span>Samaritan<b class="good">${(me.sam | 0).toLocaleString('en-US')}</b></div><div class="ph-st"><span class="ic">${pix('mask')}</span>Criminal XP<b class="warn">${(me.cexp | 0).toLocaleString('en-US')}</b></div><div class="ph-st"><span class="ic">${pix('siren')}</span>${fel === 1 ? 'Felony' : 'Felonies'}<b class="${fel ? 'bad' : ''}">${fel}</b></div>${repRows(skl && skl.rep)}${seasRow(skl && skl.seas)}</div>` : '';
      el.innerHTML = standing + (!skl ? '<p class="ph-empty">Loading…</p>' : skl.list.map((k) => `<div class="ph-skl"><span class="ic">${pix(SKILL_PIX[String(k.name).toLowerCase()] || 'skills')}</span><span class="nm"><span class="ph-skl-t">${esc(k.name)}<b>LV ${k.L}</b></span><i class="pbar"><i style="width:${k.need ? Math.round(100 * k.xp / k.need) : 100}%"></i></i><small>${esc(k.does)}: +${k.pct}%${k.need ? ` · ${k.xp}/${k.need} to the next` : ' · the top level'}</small></span></div>`).join('')
        + '<h3>Train</h3><div class="ph-apps ph-says"><button class="ph-app" data-act="workout" data-k="pushups">Push-ups here</button><button class="ph-app" data-act="workout" data-k="situps">Sit-ups here</button></div>'
        + '<h3>Today</h3><p class="ph-hint">Each counts up to a limit an in-game day - something else for the same skill still counts.</p>'
        + skl.today.map((t) => `<div class="ph-row"><span class="nm">${esc(t.name)}<small>${esc(t.skill)} · ${t.left ? `${t.left} xp left today` : 'done for today'}</small></span></div>`).join(''));
    } else if (screen === 'radio') {   // (the stations: the car radio in a vehicle, else your pocket radio or boombox - server music.js)
      if (!RADIO) { import('./music/stage.js').then((mod) => { RADIO = mod; if (screen === 'radio') render(); }).catch((e) => console.warn('[radio]', e)); el.innerHTML = '<p class="ph-empty">Loading…</p>'; return; }   // (loaded with the page's music: client/music/stage.js)
      const { STATIONS, stationAt, TRACK } = RADIO, now = RADIO.current ? RADIO.current.now() : performance.now() / 1000;
      el.innerHTML = '<p class="ph-hint">In a car: its radio (G flicks through them too). On foot: your pocket radio or boombox, if it\'s out. The record stores sell tapes, radios and boomboxes.</p>'
        + STATIONS.map((S, i) => `<button class="ph-row" data-st="${i}"><span class="ic">📻</span><span class="nm">${esc(S.freq)} ${esc(S.name)}<small>now: ${esc(TRACK[stationAt(i, now).track].title)}</small></span></button>`).join('')
        + '<button class="ph-row" data-st="-1"><span class="ic">⏻</span><span class="nm">Off</span></button>';
    } else if (screen === 'msgs') {   // (the Messages app: threads and quick lines - client/chat.js renderApp, with the launch code)
      if (ctx.chatApp) ctx.chatApp(el); else el.innerHTML = '<p class="ph-empty">No messages here.</p>';
    } else if (screen === 'emotes') {   // (the emotes, one tap each - a pad's way to them: client/emotes.js renderApp, with the launch code)
      if (ctx.emoteApp) ctx.emoteApp(el); else el.innerHTML = '<p class="ph-empty">No emotes here.</p>';
    } else if (screen === 'crew') {
      el.innerHTML = crewHtml(crew, m);
    } else if (screen === 'bounties') {
      el.innerHTML = bountiesHtml();
    } else if (screen === 'transit') {
      el.innerHTML = transitHtml();
    } else if (screen === 'homes') {
      if (RE) RE.render(el, homes, { ...ctx, dist });
      else { el.innerHTML = '<p class="ph-empty">Loading…</p>'; import('./realestate.js').then((mod) => { RE = mod; if (screen === 'homes') render(); }).catch((e) => console.warn('[homes]', e)); }
    } else if (screen === 'log') {   // every note in full, newest first (client/notelog.js; the HUD's notes are short)
      const L = noteLog(), ago = (t) => { const q = Math.round((Date.now() - t) / 1000); return q < 60 ? `${q}s ago` : q < 3600 ? `${Math.round(q / 60)} min ago` : `${Math.round(q / 3600)} h ago`; };
      el.innerHTML = L.length ? `<div class="ph-log">${L.map((e) => `<div class="lg-row ${esc(e.tone)}"><i></i><span>${esc(e.text)}${e.n > 1 ? ` ×${e.n}` : ''}<small>${ago(e.at)}</small></span></div>`).join('')}</div><button class="btn" data-act="clearlog">Clear the log</button>`
        : '<p class="ph-empty">Nothing yet. Every note that pops up is kept here in full.</p>';
    } else if (screen === 'jobs') {
      if (!board) { el.innerHTML = '<p class="ph-empty">Loading jobs…</p>'; return; }
      const job = board.job;
      const card = (j) => jobCardHtml(j, { dist: dist(j), busy: !!job, compact: true });
      const sec = (h, list) => (list.length ? `<h3>${h}</h3>` + list.sort((a2, b2) => ((a2.x || a2.y ? dist(a2) : 1e9) - (b2.x || b2.y ? dist(b2) : 1e9))).map(card).join('') : '');
      const J = board.jobs, f = (k) => jobFilter === 'all' || jobFilter === k;
      // (UIC-05: All / Driving / Delivery / Service along the top - one tap to narrow the list; the sections stay under it)
      el.innerHTML = curJob() + `<div class="ph-chips" role="tablist">${JOB_FILTERS.map(([k, n]) => `<button class="chip${k === jobFilter ? ' on' : ''}" role="tab" aria-selected="${k === jobFilter}" data-jf="${k}">${n}</button>`).join('')}</div>`
        + (job ? '' : '<p class="ph-hint">One job at a time. Start one and it\'s on your map - or walk up to a hospital, a fire station or a taxi stand.</p>')
        + (ctx.isCop() && f('service') ? sec('Patrol calls', J.filter((j) => j.kind === 'patrol')) : '')
        + (f('service') ? sec('Emergency services', J.filter((j) => j.kind === 'fire' || j.kind === 'medic')) : '')
        + (f('driving') ? sec('Driving', J.filter((j) => j.kind === 'drive')) : '')
        + (f('delivery') ? sec('Deliveries', J.filter((j) => j.kind === 'delivery' || j.kind === 'mail')) : '')
        + (f('delivery') ? sec('Farm', J.filter((j) => j.kind === 'farm')) : '')
        + (f('service') ? sec('Work', J.filter((j) => !j.fly && !LISTED.has(j.kind))) : '')   // (the forklift, the fishing boat, the ranger, a firewood order - and any new kind)
        + (f('driving') ? sec('Flying and boats', J.filter((j) => j.fly)) : '');
    }
    wire(el);
    ctx.refocus();
  }

  // the job you're on (the board's job; the step from your self record): what it is, the step, the pay; Show on map, Quit
  function curJob() {
    return curAct() + jobNow();
  }
  // an activity going on (golf, bowling, a match, the movie... - server activityquit.js): what the tracker says, Show on
  // map, and Quit <it> - pressed twice, as Quit job is (the owner, 11-12: walking away left golf's waypoint up)
  function curAct() {
    const A = board && board.act, live = ctx.job && ctx.job();
    if (!A) return '';
    return `<div class="ph-cur ph-act"><div class="ph-cur-top"><span>NOW · ${esc(String(A.n || '').toUpperCase())}</span></div>`
      + (live && live.text ? `<b>${esc(live.text)}</b>` : '')
      + `<div class="ph-cur-acts">${live && (live.x || live.y) ? '<button class="btn btn-1" data-act="showjob">Show on map</button>' : ''}<button class="btn btn-x" data-act="quitact" data-k="${esc(A.k)}">Quit ${esc(A.n)}</button></div></div>`;
  }
  function jobNow() {
    const j = board && board.job, live = board && board.act ? null : ctx.job && ctx.job();   // (an activity's in the tracker: the job's own line)
    if (!j) return '';
    return `<div class="ph-cur"><div class="ph-cur-top"><span>ON A JOB · ${esc(JOB_NAME[j.type] || String(j.type || '').toUpperCase())}</span>${j.pay ? `<span>$${Math.round(j.pay).toLocaleString('en-US')}</span>` : ''}</div>`
      + `<b>${esc((live && live.text) || j.text)}</b><div class="ph-cur-acts">${live && (live.x || live.y) ? '<button class="btn btn-1" data-act="showjob">' + (j.again ? 'Map' : 'Show on map') + '</button>' : ''}${j.again ? '<button class="btn" data-act="again">Start over</button>' : ''}<button class="btn btn-x" data-act="cancel">Quit job</button></div></div>`;
  }
  function wire(el) {
    for (const b of el.querySelectorAll('[data-go="camera"]')) b.onclick = () => ctx.cine();   // (the Camera: the cinematic mode - client/director.js)
    for (const b of el.querySelectorAll('[data-go="quick"]')) b.onclick = () => { ctx.send({ t: 'phone', a: 'quick' }); ctx.close(); };   // (Quick Play: the server's own menu - quickplay.js)
    for (const b of el.querySelectorAll('[data-go]:not([data-go="camera"]):not([data-go="quick"])')) b.onclick = () => { screen = b.dataset.go; if (screen === 'jobs') ctx.send({ t: 'phone', a: 'board' }); if (screen === 'feed') { feed = null; ctx.send({ t: 'phone', a: 'feed' }); } if (screen === 'skills') ctx.send({ t: 'phone', a: 'skills' }); if (screen === 'fishlog') { fishData = null; ctx.send({ t: 'phone', a: 'fishlog' }); } if (screen === 'titles') { tlData = null; ctx.send({ t: 'phone', a: 'titles' }); } if (screen === 'feats') { ftData = null; if (FT) FT.reset(); ctx.send({ t: 'phone', a: 'feats' }); } if (screen === 'missions') { msData = null; ctx.send({ t: 'phone', a: 'missions' }); } if (screen === 'crew') ctx.send({ t: 'phone', a: 'crew' }); if (screen === 'bounties') ctx.send({ t: 'phone', a: 'bounties' }); if (screen === 'transit') ctx.send({ t: 'phone', a: 'transit' }); if (screen === 'homes') { homes = null; ctx.send({ t: 'phone', a: 'homes' }); } if (screen === 'guide') guideOpened(); if (screen === 'next') nextOpened(); if (screen === 'bug' && BR) BR.reset(); render(); };
    for (const b of el.querySelectorAll('[data-stop]')) b.onclick = () => {
      const [l, k] = b.dataset.stop.split(':').map(Number);
      const L = transit && transit.lines.find((q) => q.id === l), st = L && L.stops[k];
      if (!st) return;
      ctx.setWaypoint({ x: st.x, y: st.y, label: `${L.name}: ${st.n}` });
      ctx.toast(`Waypoint: the ${L.name} stop at ${st.n}`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-pier]')) b.onclick = () => {
      const [r, k] = b.dataset.pier.split(':').map(Number);
      const R = transit && (transit.ferries || []).find((q) => q.id === r), pr = R && R.piers[k];
      if (!pr) return;
      const name = `${k ? R.island : R.mainland} pier`;
      ctx.setWaypoint({ x: pr.x, y: pr.y, label: `${R.name}: ${name}` });
      ctx.toast(`Waypoint: the ${R.name} at ${name}`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-act="workout"]')) b.onclick = () => { ctx.send({ t: 'phone', a: 'workout', k: b.dataset.k }); ctx.close(); };   // (a set where you stand: server workout.js)
    for (const b of el.querySelectorAll('[data-st]')) b.onclick = () => { ctx.send({ t: 'mus', a: 'tune', st: Number(b.dataset.st) }); ctx.close(); };
    for (const b of el.querySelectorAll('[data-act="dev"]')) b.onclick = () => document.getElementById('pz-dev').click();
    for (const b of el.querySelectorAll('[data-act="dance"]')) b.onclick = () => { ctx.send({ t: 'phone', a: 'dance' }); ctx.close(); };   // (dance where you stand: the next move each time - server dance.js; G / L3 too)
    for (const b of el.querySelectorAll('[data-act="emote"]')) b.onclick = () => { screen = 'emotes'; render(); };   // (the emotes: client/emotes.js)
    for (const b of el.querySelectorAll('[data-act="taxicall"]')) b.onclick = () => { b.disabled = true; ctx.send({ t: 'phone', a: 'taxi', op: 'call', tier: b.dataset.tier }); };
    for (const b of el.querySelectorAll('[data-act="taxicancel"]')) b.onclick = () => { b.disabled = true; ctx.send({ t: 'phone', a: 'taxi', op: 'cancel' }); };
    for (const b of el.querySelectorAll('[data-rail]')) b.onclick = () => {
      const st = railStations(ctx.map())[Number(b.dataset.rail)];
      if (!st) return;
      ctx.setWaypoint({ x: st.x, y: st.y, label: st.name });
      ctx.toast(`Waypoint: ${st.name}`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-btake]')) b.onclick = () => { b.disabled = true; ctx.send({ t: 'phone', a: 'btake', id: b.dataset.btake }); };
    for (const b of el.querySelectorAll('[data-bplace]')) b.onclick = () => { const [pid, amt] = b.dataset.bplace.split(':'); b.disabled = true; ctx.send({ t: 'phone', a: 'bplace', pid, amt: Number(amt) }); };
    for (const b of el.querySelectorAll('[data-bseen]')) b.onclick = () => {
      const c = bty && [...bty.list, ...(bty.npc || [])].find((q) => q.id === b.dataset.bseen);   // (a contract's target, or one of the board's own fugitives)
      if (!c || !c.seen) return;
      ctx.setWaypoint({ x: c.seen.x, y: c.seen.y, label: `${c.name} - last seen` });
      ctx.toast(`Waypoint: around where ${c.name} was last seen (${c.seen.d})`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-act="court"]')) b.onclick = () => {
      const me = ctx.pos();
      const ct = (ctx.map().places || ctx.map().pois).filter((p) => p && p.kind === 'courthouse').sort((a, q) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0];
      if (!ct) return;
      ctx.setWaypoint({ x: ct.x, y: ct.y, label: ct.label });
      ctx.toast(`Waypoint set: ${ct.label}`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-cal]')) b.onclick = () => {
      const c = cal && cal[Number(b.dataset.cal)];
      if (!c || c.x === null) return;
      ctx.setWaypoint({ x: c.x, y: c.y, label: c.title });
      ctx.toast(`Waypoint set: ${c.title}`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-feed]')) b.onclick = () => {
      const f = feed && feed[Number(b.dataset.feed)];
      if (!f || f.x === null) return;
      ctx.setWaypoint({ x: f.x, y: f.y, label: f.text });
      ctx.toast(`Waypoint set: ${f.text}`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-act="atm"]')) b.onclick = () => {
      // the nearest cash machine (a bank counter does the same job)
      const me = ctx.pos();
      let best = null, bd = Infinity;
      for (const p of ctx.map().places || ctx.map().pois) { if (!p || (p.kind !== 'atm' && p.kind !== 'bank')) continue; const d = Math.hypot(p.x - me.x, p.y - me.y); if (d < bd) { bd = d; best = p; } }
      if (!best) { ctx.toast('No ATM anywhere near.', 'warn'); return; }
      ctx.setWaypoint({ x: best.x, y: best.y, label: best.kind === 'atm' ? 'Nearest ATM' : best.label, atm: true });
      ctx.toast(`Nearest ATM: ${m(bd)} away - follow the green $`, 'good');
      ctx.close();
    };
    // Find my weapons: the nearest place to open your stash - a home of yours, a gun shop, a pawn shop (server arms.js)
    for (const b of el.querySelectorAll('[data-act="stash"]')) b.onclick = () => {
      const me = ctx.pos(), mine = ((ctx.me && ctx.me()) || {}).homes || [];
      let best = null, bd = Infinity;
      const see = (p, label) => { const d = Math.hypot(p.x - me.x, p.y - me.y); if (d < bd) { bd = d; best = { x: p.x, y: p.y, label }; } };
      for (const p of ctx.map().places || ctx.map().pois) if (p && (p.kind === 'gunshop' || p.kind === 'pawn')) see(p, `Your stash: ${p.label}`);
      for (const h of mine) see(h, `Your stash: ${h.name}`);
      if (!best) { ctx.toast('Nowhere near to open your stash.', 'warn'); return; }
      ctx.setWaypoint(best);
      ctx.toast(`${best.label} - ${m(bd)} away`, 'good');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-act="valet"]')) b.onclick = () => { ctx.send({ t: 'phone', a: 'valet' }); ctx.close(); };   // (the server says what happens: mycar.js)
    for (const b of el.querySelectorAll('[data-group]')) b.onclick = () => { group = b.dataset.group; screen = 'group'; render(); };
    for (const b of el.querySelectorAll('[data-jf]')) b.onclick = () => { jobFilter = b.dataset.jf; render(); };
    for (const b of el.querySelectorAll('[data-grp]')) b.onclick = () => { group = group === b.dataset.grp ? null : b.dataset.grp; render(); };   // (Places: open a kind, or fold it)
    for (const b of el.querySelectorAll('[data-poi]')) b.onclick = () => {
      const id = b.dataset.poi, p = /^\d+$/.test(id) ? (ctx.map().places || ctx.map().pois)[Number(id)] : arenaPlaces(ctx.map()).find((q) => q.id === id);
      if (!p) return;
      ctx.setWaypoint({ x: p.x, y: p.y, label: p.label });
      ctx.toast(`Waypoint set: ${p.label}`, 'info');
      ctx.close();
    };
    for (const b of el.querySelectorAll('[data-take]')) b.onclick = () => { b.disabled = true; taking = board && board.jobs.find((q) => String(q.id) === b.dataset.take); ctx.send({ t: 'phone', a: 'take', id: b.dataset.take }); };
    for (const b of el.querySelectorAll('[data-act="showjob"]')) b.onclick = () => { const j = ctx.job && ctx.job(); if (j) ctx.showOnMap(j.x, j.y); };
    for (const b of el.querySelectorAll('[data-act="cruiser"]')) b.onclick = () => ctx.cruiser();
    for (const b of el.querySelectorAll('[data-act="clearlog"]')) b.onclick = () => { clearLog(); render(); };
    for (const b of el.querySelectorAll('[data-report]')) b.onclick = () => { b.disabled = true; ctx.send({ t: 'phone', a: 'report', id: b.dataset.report }); };
    for (const b of el.querySelectorAll('[data-act="quitact"]')) b.onclick = () => { if (b.dataset.sure) { b.disabled = true; ctx.send({ t: 'phone', a: 'quit', k: b.dataset.k }); ctx.close(); } else { b.dataset.sure = '1'; b.textContent = 'Press again to quit'; } };
    for (const b of el.querySelectorAll('[data-act="again"]')) b.onclick = () => { if (b.dataset.sure) ctx.send({ t: 'phone', a: 'again' }); else { b.dataset.sure = '1'; b.textContent = 'Press again'; } };
    for (const b of el.querySelectorAll('[data-act="cancel"]')) b.onclick = () => { if (b.dataset.sure) ctx.send({ t: 'phone', a: 'cancel' }); else { b.dataset.sure = '1'; b.textContent = 'Press again to quit'; } };
    wireCrew(el, () => crew, ctx);   // (the Crew app: server crews.js)
    for (const b of el.querySelectorAll('[data-act="clearwp"]')) b.onclick = () => { ctx.setWaypoint(null); render(); };
  }

  // the "What's next" app opened: its state asked for; the phone's dot seen (client/main.js)
  function nextOpened() { if (WN) WN.opened(); ctx.send({ t: 'phone', a: 'next' }); if (ctx.nextSeen) ctx.nextSeen(); }
  // the Guide opened: its rules read afresh, the server told (analytics: server/systems/ftue.js)
  function guideOpened() { if (GD) GD.reset(); ctx.send({ t: 'intro', a: 'guide' }); }

  // ---- the Transit app -----------------------------------------------------------------------------------------------
  // The bus lines (server transit.js): each line's stops in the order its buses call at them, when the next bus comes to
  // each (the nearest stop starred), and the railway's nearest stations. Tap a stop or a station for a waypoint.
  const eta = (s) => (s === null || s === undefined ? 'no bus out' : s < 20 ? 'arriving' : s < 90 ? `${s}s` : `${Math.round(s / 60)} min`);
  function transitHtml() {
    let h = '<h3>Transit</h3>';
    if (!transit) return h + '<p class="ph-empty">Loading…</p>';
    // a taxi: call one (or hail one going by), or how yours is getting on
    const tx = transit.taxi;
    h += '<h3>🚕 Rides</h3>' + (tx
      ? `<div class="ph-card">${tx.st === 'pickup' ? `Your ${tx.tier === 'std' ? 'taxi' : esc(tx.name)} is on its way (about ${Math.max(5, tx.eta)}s) - the yellow square on your map.` : tx.st === 'wait' ? 'Your taxi is waiting at the curb - get in the back.' : tx.st === 'dest' ? 'Where to? Set a waypoint (Places, or tap the map).' : tx.st === 'ride' ? `On the way to ${esc(tx.to)}: ${tx.m} m, $${tx.fare} so far.` : `There: $${tx.fare}.`}${tx.st === 'pickup' || tx.st === 'wait' ? '<button data-act="taxicancel">Cancel the taxi</button>' : ''}</div>`
      : (transit.rs || []).map((r) => `<button class="ph-row" data-act="taxicall" data-tier="${r.k}"><span class="ic">${r.k === 'premium' ? '🎩' : r.k === 'saver' ? '🪫' : '🚕'}</span><span class="nm">${esc(r.name)}<small>${esc(r.note)}</small></span></button>`).join(''))
      + '<p class="ph-hint">Your waypoint is where the driver takes you. Skip the ride on the way for the whole fare.</p>';
    h += `<h3>🚌 Buses</h3><p class="ph-hint">Wait at a stop and board the bus when it pulls up. Free, any distance. Get off at any stop with the vehicle key. Tap a stop for a waypoint.</p>`;
    let near = null, nd = Infinity;
    for (const L of transit.lines) L.stops.forEach((st, k) => { const d = dist(st); if (d < nd) { nd = d; near = `${L.id}:${k}`; } });
    for (const L of transit.lines) {
      h += `<h3><span class="ph-line" style="background:${esc(L.col)}"></span>${L.id + 1} · ${esc(L.name)} <small>${L.buses.length} bus${L.buses.length === 1 ? '' : 'es'} · ${L.stops.length} stops</small></h3>`;
      h += L.stops.map((st, k) => `<button class="ph-row" data-stop="${L.id}:${k}"><span class="ic">${near === `${L.id}:${k}` ? '★' : '•'}</span><span class="nm">${esc(st.n)}<small>next bus: ${eta(st.eta)}</small></span><span class="d">${m(dist(st))}</span></button>`).join('');
    }
    if (!transit.lines.length) h += '<p class="ph-empty">No bus lines in this city.</p>';
    // the ferries to the islands: each route's two piers, when its boat next leaves each (tap one for a waypoint)
    const fr = (transit.ferries || []).filter((R) => !R.custody);   // (World v3's Prison Boat: no passengers)
    if (fr.length) {
      h += `<h3>⛴ Ferries</h3><p class="ph-hint">Walk aboard at the pier while the boat is in. On the car ferry, drive up to its stern and interact to take your car across. Free. Tap a pier for a waypoint.</p>`;
      const when = (s, inHere) => (inHere ? `in now · leaves in ${s}s` : s < 90 ? `next boat leaves in ${s}s` : `next boat leaves in ${Math.round(s / 60)} min`);
      for (const R of fr) {
        h += `<h3>${esc(R.name)} <small>${R.car ? 'cars and foot passengers' : 'foot passengers'} · ${m(R.len)}</small></h3>`;
        h += R.piers.map((pr, k) => `<button class="ph-row" data-pier="${R.id}:${k}"><span class="ic">⚓</span><span class="nm">${esc(R.stops ? R.stops[k] : `${k ? R.island : R.mainland} pier`)}<small>${R.leaves ? when(R.leaves[k], R.boat && R.boat.in === k) : 'no boat running'}</small></span><span class="d">${m(dist(pr))}</span></button>`).join('');
      }
    }
    const rail = ctx.map().rail;
    if (rail) {
      const sts = railStations(ctx.map()).map((st, i) => ({ st, i, d: dist(st) })).sort((a, b) => a.d - b.d).slice(0, 3);
      h += `<h3>🚆 Railroad</h3><p class="ph-hint">${ctx.map().rails ? 'The main line\'s services run both ways around their loops; walk onto a stopped train at its platform.' : 'Trains run the whole loop around the city; walk onto a stopped train at any station.'} Free.</p>`
        + sts.map(({ st, i, d }) => `<button class="ph-row" data-rail="${i}"><span class="ic">≡</span><span class="nm">${esc(st.name)}<small>${st.services ? esc(st.services.join(' · ')) : st.under ? 'underground' : 'platform'}</small></span><span class="d">${m(d)}</span></button>`).join('');
    }
    return h;
  }

  // ---- the Bounties app ----------------------------------------------------------------------------------------------
  const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const mins = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);
  const ago = (s) => (s < 45 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`);
  function bountiesHtml() {
    if (!bty) return '<h3>Bounties</h3><p class="ph-empty">Loading…</p>';
    const list = bty.list || [];
    const onMe = list.filter((c) => c.me), mine = list.filter((c) => c.own && !c.me), board = list.filter((c) => !c.me && !c.own);
    let h = (bty.revenge || []).length || onMe.length || !(bty.npc || []).length ? '<h3>Bounties</h3>' : '';   // (nothing of your own to show: straight to the board)
    // someone who keeps killing you: put a price on their head
    for (const r of bty.revenge || []) {
      h += `<div class="ph-card bty-rev"><b>${esc(r.name)} keeps killing you.</b> Put a price on their head: your own money from the bank, held in escrow and back to you if nobody gets them${bty.free ? ', or one a day that the city puts up' : ''}. It's paid only to a hunter who gets them.<small>${r.has ? 'You have a bounty out on them already.' : `${mins(r.left)} left to decide · bank ${money(bty.bank)}`}</small>`
        + (r.has ? '' : `<div class="ph-amts">${bty.free ? `<button data-bplace="${esc(r.pid)}:0"${bty.wanted ? ' disabled' : ''}>${money(bty.free)} FREE</button>` : ''}${bty.amounts.map((a) => `<button data-bplace="${esc(r.pid)}:${a}"${bty.bank < a || bty.wanted ? ' disabled' : ''}>${money(a)}</button>`).join('')}</div>${bty.wanted ? '<small>Not while you\'re wanted.</small>' : ''}`)
        + '</div>';
    }
    const clock = (c) => (c.on ? `${mins(c.left)} left` : `${mins(c.left)} left · clock stopped while they're away`);
    if (onMe.length) h += `<div class="ph-card bty-me"><b>💀 On your head: ${money(onMe.reduce((n, c) => n + c.amount, 0))}</b>${onMe.map((c) => `<small>${money(c.amount)} from ${esc(c.by)} · ${clock(c)} · ${c.takers ? `${c.takers} hunter${c.takers === 1 ? '' : 's'} on it` : 'no hunter on it yet'}</small>`).join('')}<small>The clock only runs while you're out in the city - hiding at home or logging off stops it.</small></div>`;
    if (mine.length) h += '<h3>Your bounties out</h3>' + mine.map((c) => `<div class="ph-card bty-own"><b>${esc(c.name)}</b> <span class="amt">${money(c.amount)}</span><small>${clock(c)} · ${c.takers ? `${c.takers} hunter${c.takers === 1 ? '' : 's'} on it` : 'no hunter on it yet'}</small></div>`).join('');
    // the board's own postings (server fugitives.js): people of the city's to find and bring in - always a few
    const npc = bty.npc || [], stars = ['★', '★★', '★★★'];
    if (npc.length) {
      h += '<h3>Fugitives</h3>' + (bty.hunter
        ? `<p class="ph-hint">Find them by what they wear - the ring on your radar is rough. Alive pays more.${bty.day && bty.day.got >= bty.day.most ? ` Today's ${money(bty.day.most)} of fugitive pay is done: ${Math.round(bty.day.k * 100)}% until tomorrow.` : ''}</p>`
        : `<p class="ph-hint">The courthouse's own postings, for licensed bounty hunters (${bty.need}+ Samaritan, not wanted) and officers on duty.</p>`);
      // (the tier at a glance - the lead, 12-28: one, two or three stars, its name in bold, and the card's edge gold,
      // orange or red: the edge colours the contracts' cards have already - no new style)
      const edge = ['', ' bty-rev', ' bty-me'];
      h += npc.map((c) => `<div class="ph-card bty${edge[c.tier] || ''}"><b>${esc(c.name)}</b> <span class="amt">${money(c.amount)}</span>`
        + `<small><b>${stars[c.tier] || '★'} ${esc(c.tn)}</b> · wanted for ${esc(c.crime)}</small>`
        + `<small>Wearing: ${esc(c.desc)}</small>`
        + `<small>Last seen: ${esc(c.seen.d)}, ${ago(c.seen.ago)} · ${money(c.dead)} dead${c.takers ? ` · ${c.takers} hunter${c.takers === 1 ? '' : 's'} on it` : ''}</small>`
        + (c.mine ? `<em>✓ Your posting</em><button data-bseen="${esc(c.id)}">📍 Head for where they were last seen</button>`
          : `<button data-btake="${esc(c.id)}"${bty.hunter && !bty.wanted ? '' : ' disabled'}>🎯 Take the posting</button>`)
        + '</div>').join('');
    }
    h += '<h3>Contracts</h3>' + (bty.hunter
      ? '<p class="ph-hint">Take one and its target shows on your radar while they\'re out in the city. Kill, arrest or detain them (knock them down, then walk up) to collect.</p>'
      : `<p class="ph-hint">Contracts are for licensed bounty hunters (${bty.need}+ Samaritan, not wanted) and officers on duty. Register at the courthouse.</p><button class="ph-row" data-act="court"><span class="ic">⚖</span><span class="nm">Courthouse<small>set a waypoint</small></span></button>`);
    h += board.length ? board.map((c) => `<div class="ph-card bty"><b>${esc(c.name)}</b> <span class="amt">${money(c.amount)}</span>`
      + `<small>Wearing: ${esc(c.desc)}</small>`
      + `<small>${c.seen ? `Last seen: ${esc(c.seen.d || 'out of town')}, ${ago(c.seen.ago)}` : 'Not seen yet'}${c.on ? '' : ' · away right now'}</small>`
      + `<small>${clock(c)} · ${c.takers ? `${c.takers} hunter${c.takers === 1 ? '' : 's'} on it` : 'nobody on it yet'}</small>`
      + (c.mine ? `<em>✓ Your contract</em>${c.seen ? `<button data-bseen="${esc(c.id)}">📍 Head for where they were last seen</button>` : ''}`
        : `<button data-btake="${esc(c.id)}"${bty.hunter && !bty.wanted ? '' : ' disabled'}>🎯 Take the contract</button>`)
      + '</div>').join('') : '<p class="ph-empty">No bounties out right now.</p>';
    return h;
  }

  return {
    open() { screen = 'home'; group = null; render(); ctx.send({ t: 'phone', a: 'board' }); },
    // straight to one app (the hub's JOBS tab: 'jobs')
    openApp(s) { screen = s || 'home'; group = null; if (s === 'guide') guideOpened(); if (s === 'next') nextOpened(); if (s === 'bug' && BR) BR.reset(); if (s === 'feats') { ftData = null; if (FT) FT.reset(); } render(); if (s === 'jobs' || !s) ctx.send({ t: 'phone', a: 'board' }); if (s === 'bounties') ctx.send({ t: 'phone', a: 'bounties' }); },   // (straight to the Bounties app: its board asked for, as a tap on its tile does - it stood at "Loading")
    back() { if (screen === 'msgs' && ctx.chatBack && ctx.chatBack()) return true; if (screen === 'feats' && FT && FT.back()) { ftData = null; } else if (screen === 'group') screen = 'places'; else { screen = 'home'; group = null; } render(); return true; },
    onFeed(msg) { feed = msg.items || []; cal = msg.cal || null; calAt = Date.now(); if (screen === 'feed') render(); },
    onSkills(msg) { skl = msg; if (screen === 'skills') render(); },
    onFishLog(msg) { fishData = msg; if (screen === 'fishlog') render(); },
    onTitles(msg) { tlData = msg; if (screen === 'titles') render(); },
    onFeats(msg) { ftData = msg; if (screen === 'feats') render(); },
    onMissions(msg) { msData = msg; if (screen === 'missions') render(); },
    onNext(msg) {   // (the "What's next" app's state, and a button's answer: a waypoint, a refusal)
      nxS = msg;
      if (msg.err || msg.way || msg.close) { const a = () => WN.onAnswer(msg, { toast: ctx.toast, setWaypoint: ctx.setWaypoint, close: ctx.close }); if (WN) a(); else import('./whatsnext.js').then((mod) => { WN = mod; a(); }).catch(() => {}); }
      if (screen === 'next' && !msg.close) { if (ctx.nextSeen) ctx.nextSeen(); render(); }
    },
    onCrew(msg) { crew = msg; if (screen === 'crew') render(); },
    onTransit(msg) { transit = msg; if (screen === 'transit') render(); },
    onHomes(msg) { homes = msg; if (screen === 'homes') render(); },
    onBounties(msg) {
      bty = msg;
      if (msg.err) ctx.toast(msg.err, 'warn');
      if (screen === 'bounties') render();
    },
    onBoard(msg) {
      board = msg;
      if (msg.err) ctx.toast(msg.err, 'warn');
      if (msg.ok) {   // taken: its waypoint, and the hub away (the server's own note confirms the job)
        if (taking && (taking.x || taking.y)) ctx.setWaypoint({ x: taking.x, y: taking.y, label: taking.title });
        taking = null;
        ctx.close();
        return;
      }
      taking = null;
      if (screen === 'jobs' || screen === 'home') render();
    },
    get screen() { return screen; },
  };
}

// The Crew app's view (also the hub's People tab: client/hub.js): who's in it (online, how far, where), the quick lines,
// leaving; asked in by walking up to someone (server crews.js). m: a distance's words
export function crewHtml(crew, m, inPeople = false) {
  const h = (t) => (inPeople ? '' : `<h3>${t}</h3>`);
  if (!crew) return h('Crew') + '<p class="ph-empty">Loading…</p>';
  const F = crew.found, money = (v) => '$' + Math.round(v).toLocaleString('en-US');
  // found a crew of your own (server crews.js found): a name, the tag by everyone's names, the crew bank
  const foundHtml = F && F.can ? `<h3>A crew of your own</h3><p class="ph-hint">Name it (${money(F.cost)}): a tag by every member's name and a crew bank.</p><div class="ph-row"><input id="crew-name" maxlength="16" placeholder="Crew name" aria-label="Crew name"><button data-act="crewfound">Found</button></div>` : '';
  if (!crew.crew) return `${h('Crew')}<p class="ph-hint">No crew yet. Walk up to another player and press the action button to ask them in - up to ${crew.max} in a crew. In a crew you see each other on the map, can't hurt each other, send quick lines here, and split a bank job's drawers.${F && !F.can ? ` At ${esc(F.need)} (crime) you can found a crew of your own.` : ''}</p>${foundHtml}`;
  const C = crew.crew, n = C.members.length, O = C.own;
  const ownHtml = O ? `<h3>${esc(O.name)} [${esc(O.tag)}]</h3><p class="ph-hint">Crew bank ${money(O.bank)} · upkeep ${money(O.day)} a day${O.owed ? ` · <b>${money(O.owed)} owed</b> (${O.lapse - O.n} days before the name lapses)` : ''} · ${Math.round(O.cut * 100)}% of jobs done together goes in.</p>`
    + `<button class="ph-row" data-act="crewput"><span class="ic">$</span><span class="nm">Put ${money(O.put)} in the crew bank</span></button>`
    + (C.lead ? '<button class="ph-row" data-act="crewpay"><span class="ic">÷</span><span class="nm">Pay the bank out evenly</span></button>' : '') : foundHtml;
  return ownHtml + `${inPeople ? `<p class="ph-hint">${n} of ${crew.max} in your crew</p>` : `<h3>Your crew (${n}/${crew.max})</h3>`}`
    + C.members.map((q, k) => `<div class="ph-row"><span class="ic">${q.lead ? '★' : '•'}</span><span class="nm">${esc(q.n)}${q.me ? ' (you)' : ''}<small>${q.me ? (q.where ? esc(q.where) : '') : q.on ? (q.where ? `${esc(q.where)} · ${m(q.d || 0)}` : 'online') : 'offline'}</small></span>`
      + (!q.me && q.x !== null ? `<button data-mate="${k}" aria-label="Waypoint to ${esc(q.n)}">📍</button>` : '') + (C.lead && O && O.give ? `<button data-give="${k}" aria-label="Pay ${esc(q.n)} from the crew bank">$</button>` : '') + (C.lead && !q.me ? `<button data-kick="${k}" aria-label="Take ${esc(q.n)} off the crew">✕</button>` : '') + '</div>'
      + (C.lead && O && O.give ? `<div class="ph-amts hidden" data-gives="${k}">${O.give.map((a) => `<button data-givea="${k}:${a}"${O.bank < a || O.owed ? ' disabled' : ''}>${money(a)}</button>`).join('')}</div>` : '')).join('')
    + '<h3>Say to the crew</h3><div class="ph-apps ph-says">' + crew.says.map((t, i) => `<button class="ph-app" data-say="${i}">${esc(t)}</button>`).join('') + '</div>'
    + '<button class="ph-row" data-act="crewleave"><span class="ic">🚪</span><span class="nm">Leave the crew</span></button>';
}
// its buttons: a quick line to the crew, a waypoint to one of them, taking someone off, leaving. ctx: { send, toast, setWaypoint, close }
export function wireCrew(el, getCrew, ctx) {
  for (const b of el.querySelectorAll('[data-say]')) b.onclick = () => { ctx.send({ t: 'phone', a: 'crewsay', i: Number(b.dataset.say) }); ctx.toast('Sent to the crew', 'info'); };
  for (const b of el.querySelectorAll('[data-mate]')) b.onclick = () => {
    const c = getCrew(), q = c && c.crew && c.crew.members[Number(b.dataset.mate)];
    if (!q || q.x === null) return;
    ctx.setWaypoint({ x: q.x, y: q.y, label: q.n });
    ctx.toast(`Waypoint: ${q.n}`, 'info');
    ctx.close();
  };
  for (const b of el.querySelectorAll('[data-kick]')) b.onclick = () => { b.disabled = true; const c = getCrew(), q = c && c.crew && c.crew.members[Number(b.dataset.kick)]; ctx.send({ t: 'phone', a: 'crewkick', k: Number(b.dataset.kick), n: q ? q.n : '' }); };
  for (const b of el.querySelectorAll('[data-act="crewfound"]')) b.onclick = () => { const i = el.querySelector('#crew-name'), name = i ? i.value.trim() : ''; if (name) ctx.send({ t: 'phone', a: 'crewfound', name }); };
  for (const b of el.querySelectorAll('[data-act="crewput"]')) b.onclick = () => ctx.send({ t: 'phone', a: 'crewput' });
  // (12-17) the lead pays one member: their $ opens the amounts under them
  for (const b of el.querySelectorAll('[data-give]')) b.onclick = () => { const row = el.querySelector(`[data-gives="${b.dataset.give}"]`); if (row) row.classList.toggle('hidden'); };
  for (const b of el.querySelectorAll('[data-givea]')) b.onclick = () => { const [k, amt] = b.dataset.givea.split(':').map(Number), c = getCrew(), q = c && c.crew && c.crew.members[k]; b.disabled = true; ctx.send({ t: 'phone', a: 'crewgive', k, amt, n: q ? q.n : '' }); };
  for (const b of el.querySelectorAll('[data-act="crewpay"]')) b.onclick = () => { if (b.dataset.sure) ctx.send({ t: 'phone', a: 'crewpay' }); else { b.dataset.sure = '1'; b.querySelector('.nm').textContent = 'Press again to pay it out'; } };
  for (const b of el.querySelectorAll('[data-act="crewleave"]')) b.onclick = () => { if (b.dataset.sure) ctx.send({ t: 'phone', a: 'crewleave' }); else { b.dataset.sure = '1'; b.textContent = 'Press again to leave the crew'; } };
}

// (H33) The railway's stations for the phone: today's loop's, or on World v3's main line one per station (its map point,
// every loop's platforms there) with the services calling - not just the first loop's.
function railStations(map) {
  if (!map.rails) return (map.rail && map.rail.stations) || [];
  const out = new Map();
  map.rails.forEach((r) => r.stations.forEach((st) => {
    const poi = map.pois && map.pois[st.poi], k = st.poi ?? st.name;
    let o = out.get(k);
    if (!o) out.set(k, (o = { name: st.name, x: poi ? poi.x : st.x, y: poi ? poi.y : st.y, under: st.under, services: [] }));
    if (r.service && !o.services.includes(r.service)) o.services.push(r.service);
  }));
  return [...out.values()];
}
