// Updates that always take. The game server says which build it runs (the welcome, then a 'build' message
// whenever a new one lands - server/build.js); this page knows its own (window.CLA_BUILD / CLA_BUILT from
// client/boot.js). When the server's build is newer - or, with no server build known (offline practice, an
// older server), version.json on the web shows a newer one (checked every minute) - the page:
//  1. shows a small "Updating to the latest version..." notice (the game carries on meanwhile);
//  2. waits until version.json (uncached) serves that build - GitHub Pages can lag the game server by a
//     minute or two, and now and then skips a push altogether - looking every 5 s, then every 30 s after
//     3 minutes, for as long as it takes: refreshing before the web has the build only loads the old page again
//     (on 2026-10-07 a skipped publish had every page refreshing every few minutes);
//  3. hard-refreshes: drops this game's service-worker caches, forgets the last build (so boot.js re-fetches
//     every file with cache: 'reload'), refreshes the page's own cached copy and reloads with ?fresh=.
// The server puts players back fresh at a spawn point when they return on the new build (players.join).
// Never a reload loop: a device that keeps coming back on the old build tries again at most every 30 s
// (sessionStorage), and after a few tries leaves it to the player.
const KEY = 'cla.build', TRY = 'cla.updateTry';
const POLL_MS = 60000, CHECK_MS = 5000, SLOW_AFTER_MS = 180000, SLOW_MS = 30000, RETRY_MS = 30000, MAX_TRIES = 5;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const bust = () => Date.now().toString(36);

function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function readTry() { try { return JSON.parse(sessionStorage.getItem(TRY) || 'null'); } catch { return null; } }
function writeTry(t) { try { sessionStorage.setItem(TRY, JSON.stringify(t)); } catch { /* blocked */ } }

// this page's build: { v: version id, at: build time (epoch ms) }
const mine = { v: (typeof window !== 'undefined' && window.CLA_BUILD) || lsGet(KEY) || null, at: Date.parse((typeof window !== 'undefined' && window.CLA_BUILT) || '') || 0 };
let server = null;   // { v, at } as the game server last said (null: not told)
let pending = null;  // the build this page is updating to
let gaveUp = false;  // tried too often: left to the player
let el = null;

{ const t = readTry(); if (t && t.v === mine.v) { try { sessionStorage.removeItem(TRY); } catch { /* blocked */ } } } // it took

export function myBuild() { return mine; }

// The server's build (welcome / 'build'). Returns true when this page is updating to it.
export function noteServerBuild(v, at) {
  if (!v) return false;
  server = { v: String(v), at: Number(at) || 0 };
  if (!mine.v || server.v === mine.v) return false;
  if (server.at && mine.at && server.at < mine.at) return false; // the server is behind this page (the web got the push first): it will catch up
  return begin(server.v);
}

async function readMeta() {
  try {
    const r = await fetch(`version.json?b=${bust()}`, { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// every minute: is there a newer build on the web? Followed when the server isn't saying (if it is,
// the server leads: it announces a new build once it has it)
async function poll() {
  if (pending || !mine.v || (typeof document !== 'undefined' && document.hidden)) return;
  const m = await readMeta();
  if (!m || !m.version || m.version === mine.v) return;
  const at = Date.parse(m.built) || 0;
  if (at && mine.at && at < mine.at) return; // an older copy (a stale cache somewhere)
  if (server && server.v !== m.version) return;
  begin(m.version);
}
if (typeof window !== 'undefined') setInterval(poll, POLL_MS);

function notice(text, busy = true) {
  if (typeof document === 'undefined') return;
  if (!el) { el = document.createElement('div'); el.id = 'upd-note'; document.body.appendChild(el); }
  el.textContent = text;
  el.classList.toggle('busy', busy);
  const title = document.getElementById('title'), st = document.getElementById('t-status');
  if (st && title && !title.classList.contains('hidden')) st.textContent = text;
}

// returns true while an update to v is under way
function begin(v) {
  if (pending === v) return !gaveUp;
  pending = v; gaveUp = false;
  const t = readTry(), mineTry = t && t.v === v;
  if (mineTry && t.n >= MAX_TRIES) { gaveUp = true; notice('A new version is out - reload the page to get it.', false); return false; }
  notice('Updating to the latest version...');
  const since = mineTry ? Date.now() - t.t : Infinity;
  setTimeout(() => waitForWeb(v), Math.max(0, RETRY_MS - since));
  return true;
}

// GitHub Pages can lag the game server (or skip a push until the next one): wait until the web serves this
// build, however long that takes - only then is there something new to refresh into
async function waitForWeb(v) {
  const t0 = Date.now();
  let slow = false;
  for (;;) {
    if (pending !== v) return; // an even newer build came along
    const m = await readMeta();
    if (m && m.version === v) break;
    if (!slow && Date.now() - t0 > SLOW_AFTER_MS) { slow = true; notice('A new version is on its way - this page will refresh as soon as it is published.'); }
    await wait(slow ? SLOW_MS : CHECK_MS);
  }
  if (pending === v) hardRefresh(v);
}

async function hardRefresh(v) {
  const t = readTry();
  writeTry({ v, t: Date.now(), n: (t && t.v === v ? t.n : 0) + 1 });
  // (the offline copies stay - the service worker fetches fresh first and keeps what it gets - and so does the build
  // stamp: boot.js fetches what changed since this build, and version.json serves the new one by now)
  // the page and its loader come with a 10-minute cache of their own
  await Promise.race([Promise.all(['./', 'index.html', 'client/boot.js', 'manifest.webmanifest'].map((f) => fetch(f, { cache: 'reload' }).catch(() => null))), wait(8000)]);
  try { const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (r) r.update().catch(() => {}); } catch { /* no worker */ }
  const u = new URL(location.href);
  u.searchParams.set('fresh', bust());
  try { sessionStorage.setItem('cla.why', 'update'); } catch { }
  location.replace(u.href);
}

// Back from the background (a phone switching apps, another tab): what the page does with its connection - main.js
// visibilitychange, scheduleReconnect and frameBody (here with the page's other connection-and-build logic: the page is at
// its file budget). The owner, 11-06: "I tabbed out of the game on my phone then tabbed
// back in and it will show a black screen and say reconnecting for a bit". The server keeps the session (players.js
// setAway / unsafeGrace, ws.js AWAY_QUIET_MS); the page gets back into it at once and keeps the last picture up meanwhile.
export const PROBE_MS = 2500;   // an open socket that says nothing this long after coming back died while the phone slept
// 'connect' (no socket: lost while hidden - straight away, not when the retry timer says), 'probe' (an open one: is it
// still alive?) or 'none' (one on its way, or never in the game)
export function onVisible(st) {
  if (st.practice || !st.everConnected) return 'none';
  if (!st.ws) return st.connectFailed ? 'connect' : 'none';
  return st.ws.readyState === 1 ? 'probe' : 'none';
}
// a page out of view that was in the game doesn't reconnect by itself: it waits to be looked at (onVisible). A tab asleep
// in the background reconnecting took the character from the page being played - the newest connection wins - and that
// page fell to the title ("Playing in another tab"; the owner 12-16, "Game keeps showing title on screen randomly")
export const waitForView = (st, hidden) => !!(hidden && st.everConnected && !st.practice);
// the retry timer's wait: longer in the background, none just after coming back into view
export function retryDelay(backoffMs, hidden, sinceVisibleMs) {
  if (hidden) return Math.max(backoffMs, 5000);
  return sinceVisibleMs < 5000 ? 0 : backoffMs;
}
// getting back into the game: the last frame stays up (no black screen), the "Reconnecting..." chip over it
export const holdFrame = (st) => !!(st.playing && st.map && st.everConnected && !st.welcomed && !st.practice);
