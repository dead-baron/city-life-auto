// How this device is doing, out of the page's first load (main.js loads it when it's needed):
//  - perfPayload: the report sent once a page (twenty seconds after the screen was first fully drawn, or two minutes in
//    if it never was: the load timeline, the frame rate, the sharpness it settled on, what the device is) and a second
//    four minutes into play (how well the art kept up as they went round) - the server keeps the latest and lists them
//    at /perf (server/perfreports.js);
//  - diagDraw: the diagnostics overlay (?diag, or Settings) - frame rate and where the frame goes, the render size,
//    memory, the controller, how often the input device flips. Made for reading off a TV or a phone screenshot.

import { TIGHT } from './platform.js';
// what the device is and how the graphics stand (every report's start)
function baseOf(c) {
  const { S, W, H, DPR, GOV, gfx, getDevice } = c, d = getDevice();
  return {
    kind: d.kind, gpu: (d.gpu || '').slice(0, 80), ua: navigator.userAgent.slice(0, 160), cores: navigator.hardwareConcurrency || 0, mem: navigator.deviceMemory || 0,
    tight: TIGHT ? 1 : 0, preset: gfx.preset, w: W, h: H, dpr: +DPR.toFixed(2), scale: +GOV.scale.toFixed(2), steps: GOV.steps, halfLight: GOV.light ? 1 : S.art2 && S.art2.E && S.art2.E.light && (S.art2.E.light.halfX || (S.art2.E.light.T && S.art2.E.light.T.half)) ? 2 : 0,   // (1: the governor's step, 2: this device's from the start)
  };
}
export function perfPayload(c, stage) {
  const { S, LOAD, framePct } = c, base = baseOf(c);
  if (stage === 'play') {
    const a2 = S.art2.stats(), L = a2.late || {};
    return {
      stage: 'play', ...base, fps: S.fps, p50: +framePct(0.5).toFixed(1), p95: +framePct(0.95).toFixed(1),
      bake: a2.t ? Math.round(a2.t.bakeAvg || 0) : 0, kept: a2.n ? a2.n.kept || 0 : 0, workers: a2.pool ? a2.pool.workers : 0,
      late: L.of ? +(100 * L.frames / L.of).toFixed(1) : 0, lateMove: L.moving ? +(100 * L.movingLate / L.moving).toFixed(1) : 0, lateMax: +(L.max || 0).toFixed(1), moving: L.of ? +(100 * L.moving / L.of).toFixed(0) : 0,
      ahead: a2.ahead ? a2.ahead.baked : 0,
      cdn: a2.n ? a2.n.cdn || 0 : 0, cdnMs: a2.n && a2.n.cdn && a2.t ? Math.round((a2.t.cdnSum || 0) / a2.n.cdn) : 0,
      fetched: a2.fetched ? a2.fetched.got + a2.fetched.had : 0, fetchMiss: a2.fetched ? a2.fetched.miss : 0, cdnOff: a2.fetched && a2.fetched.off ? 1 : 0,
    };
  }
  const a2 = S.art2 ? S.art2.stats() : null;
  return {
    ...base,
    at: LOAD.at, ms: LOAD.ms, city: LOAD.city || '', fps: S.fps, p50: +framePct(0.5).toFixed(1), p95: +framePct(0.95).toFixed(1),
    bake: a2 && a2.t ? Math.round(a2.t.bakeAvg || 0) : 0, kept: a2 && a2.n ? a2.n.kept || 0 : 0, workers: a2 && a2.pool ? a2.pool.workers : 0,
  };
}

// ---- a rough stretch of play, reported (01-01) ---------------------------------------------------------------------
// The owner, 01-01, his phone, flying: "really choppy and laggy" - and nothing to say whose it was: the page's frames,
// the graphics chip's, or the connection's (in the sky the camera follows the server's word of you: nothing of it is
// predicted, a late snapshot is a jolt of the whole screen). The readout says, when it is on and someone sends a
// picture of it. So from its first report on a page counts, frame by frame: the time between the frames it drew; the
// time between the server's snapshots and the frames that had no newer one to show; the ping; long tasks and what the
// slow frames went on (Chrome); the worst each part of a frame took; what it was doing and how fast the view moved.
// Every half minute of play it looks (roughOf): a rough one goes to the server with what the bake workers say of the
// server's art (each asked: their counts are their own) - three a page at most, two minutes apart. The server keeps
// the latest beside the other reports (server/perfreports.js addRough; /stats "rough", /perf). Numbers and the names
// of the game's own functions: nothing of who plays.
export const ROUGH = { everyMs: 30000, playMs: 15000, frames: 120, dbl: 0.05, slow: 8, late: 6, starve: 0.03, max: 3, apartMs: 120000 };
// a half minute's frames and snapshots: null when it was fine (or too little of it was play), else its figures
export function roughOf(w) {
  const n = w.gaps.length;
  if (n < ROUGH.frames || w.ms < ROUGH.playMs) return null;
  const g = Float32Array.from(w.gaps).sort(), p50 = g[n >> 1], p95 = g[Math.min(n - 1, Math.floor(n * 0.95))];
  let dbl = 0, slow = 0;
  for (const v of g) { if (v >= p50 * 1.4) dbl++; if (v >= 50) slow++; }   // (a frame half as long again as the usual one: a refresh missed)
  if (dbl / n < ROUGH.dbl && slow < ROUGH.slow && w.snapLate < ROUGH.late && w.starved / n < ROUGH.starve) return null;
  return { fr: n, p50: +p50.toFixed(1), p95: +p95.toFixed(1), max: Math.round(g[n - 1]), dbl: +(100 * dbl / n).toFixed(1), slow, snapMax: Math.round(w.snapMax), snapLate: w.snapLate, starve: +(100 * w.starved / n).toFixed(1) };
}
const CTRL_WORD = ['none', 'foot', 'drive', 'ride', 'carried', 'air', 'sky'];
const fresh = () => ({ gaps: [], starved: 0, snapMax: 0, snapLate: 0, rttN: 0, rttSum: 0, rttMax: 0, ctrl: [0, 0, 0, 0, 0, 0, 0], dist: 0, ms: 0, longN: 0, longMs: 0, who: new Map(), parts: {} });
// the bake workers' own counts of the server's art, summed (each asked directly: the pool has no such job; 400 ms at most)
function artSays(S, env) {
  const P = S.art2 && S.art2.pool, ws = P && P.workers ? P.workers.filter((x) => x.alive && x.wk && x.wk.addEventListener) : [];
  const out = { n: 0, ms: 0, failN: 0, slowN: 0, pauses: 0, misses: 0, same: 0, got: 0, idbMs: 0, headMs: 0, bodyMs: 0, bytes: 0, off: 0, paused: 0, err: '' };
  if (!ws.length) return Promise.resolve(out);
  return new Promise((res) => {
    const id = `dg${Math.round(env.now())}`;
    let left = ws.length, done = false;
    const end = () => { if (!done) { done = true; res(out); } };
    for (const x of ws) {
      const on = (e) => {
        const m = e.data;
        if (!m || m.id !== id) return;
        x.wk.removeEventListener('message', on);
        const c = m.result && m.result.cdn;
        if (c) { for (const k of ['n', 'ms', 'failN', 'slowN', 'pauses', 'misses', 'same', 'got', 'idbMs', 'headMs', 'bodyMs', 'bytes']) out[k] += c[k] || 0; if (c.off) out.off++; if (c.paused) out.paused++; if (c.err && !out.err) out.err = String(c.err).slice(0, 60); }
        if (--left <= 0) end();
      };
      x.wk.addEventListener('message', on);
      try { x.wk.postMessage({ id, op: 'stats', args: {} }); } catch { left--; }
    }
    env.later(end, 400);
    if (left <= 0) end();
  });
}
let watching = false;
export function watch(ctx, send, env0 = null) {
  if (watching && !env0) return null;
  const env = { raf: (f) => requestAnimationFrame(f), now: () => performance.now(), hidden: () => document.hidden, later: (f, ms) => setTimeout(f, ms), Obs: typeof PerformanceObserver === 'function' ? PerformanceObserver : null, ...(env0 || {}) };
  const S = ctx().S, st = { w: fresh(), t0: env.now(), sent: 0, sentAt: -1e9, stop: false };
  let last = 0, drawn = 0, tick = -1, snapAt = 0, worst = 0, rtt = -1, cx = 0, cy = 0, fold = 0;
  watching = true;
  if (env.Obs) {
    try { new env.Obs((l) => { for (const e of l.getEntries()) { st.w.longN++; st.w.longMs += e.duration; } }).observe({ type: 'longtask' }); } catch { /* not this browser's */ }
    try {
      new env.Obs((l) => {
        for (const e of l.getEntries()) {
          if (e.duration < 50) continue;
          const add = (k, ms) => { const o = st.w.who.get(k) || { ms: 0, n: 0 }; o.ms += ms; o.n++; st.w.who.set(k, o); };
          for (const sc of e.scripts || []) if (sc.duration >= 8) add(`${sc.sourceFunctionName || sc.invokerType || '?'}@${(sc.sourceURL || sc.invoker || '?').split('/').pop().split('?')[0]}`.slice(0, 40), sc.duration);
          if (e.styleAndLayoutStart > 0) add('(layout)', e.startTime + e.duration - e.styleAndLayoutStart);
        }
      }).observe({ type: 'long-animation-frame' });
    } catch { /* not this browser's */ }
  }
  const step = () => { if (st.stop) return; env.raf(step); try { look(); } catch { st.stop = true; } };   // (whatever goes wrong in the counting ends it: never the game's frame)
  const look = () => {
    const now = env.now(), w = st.w, a2 = S.art2;
    const play = !!S.playing && !env.hidden() && !S.probing && !(a2 && a2.warming);
    if (!play) { drawn = snapAt = 0; worst = 0; }
    else {
      const gap = last ? now - last : 0;
      if (gap > worst) worst = gap;
      // the server's snapshots: the time between two, when the page's own frames were not what held it up
      if (S.latestTick !== tick) { if (snapAt && tick >= 0) { const d = now - snapAt; if (worst < 80) { if (d > w.snapMax) w.snapMax = d; if (d >= 160) w.snapLate++; } } tick = S.latestTick; snapAt = now; worst = 0; }
      const d = S.drawnAt || 0;
      if (d !== drawn) {   // (a frame the game drew)
        if (drawn && d - drawn < 2000) {
          w.gaps.push(d - drawn); w.ms += d - drawn;
          if (S.renderTick >= S.latestTick - 0.01) w.starved++;
          const k = S.pred && S.pred.air ? 5 : S.ctrlKind === 4 && (S.ents.get(S.myPedId) || {}).sky ? 6 : S.ctrlKind | 0;
          w.ctrl[k < 7 ? k : 0]++;
          if (S.cam) { const dx = S.cam.x - cx, dy = S.cam.y - cy, m = Math.hypot(dx, dy); if (m < 400) w.dist += m; }
        }
        drawn = d;
        if (S.cam) { cx = S.cam.x; cy = S.cam.y; }
      }
      if (S.rtt !== rtt && S.rtt >= 0) { rtt = S.rtt; w.rttN++; w.rttSum += rtt; if (rtt > w.rttMax) w.rttMax = rtt; }
      if (++fold % 15 === 0) {   // (the worst each part of a frame took: main.js mark, host.js mk - theirs to reset, or the readout's)
        const all = [...Object.entries(S.perfMax || {}), ...Object.entries((a2 && a2.partMax) || {}).map(([k, v]) => [`art.${k}`, v])];
        for (const [k, v] of all) if (v > (w.parts[k] || 0)) w.parts[k] = v;
      }
    }
    last = now;
    if (now - st.t0 < ROUGH.everyMs) return;
    st.t0 = now; st.w = fresh();
    if (typeof document === 'undefined' || !document.getElementById('perfhud')) { for (const o of [S.perfMax, a2 && a2.partMax]) if (o) for (const k in o) o[k] = 0; }   // (the readout off: nobody else starts them again)
    const r = roughOf(w);
    if (!r || st.sent >= ROUGH.max || now - st.sentAt < ROUGH.apartMs) return;
    st.sent++; st.sentAt = now;
    artSays(S, env).then((art) => {
      const c = ctx(), s2 = a2 && a2.stats ? a2.stats() : {}, t = s2.t || {}, nn = s2.n || {}, L = s2.late || {}, fa = s2.fetched || {}, ws = S.winStat || {};
      const top = (m, k) => [...m].sort((x, y) => y[1] - x[1]).slice(0, k);
      const mostly = w.ctrl.indexOf(Math.max(...w.ctrl));
      send({ t: 'perf', r: {
        stage: 'rough', ...baseOf(c), ...r, sec: Math.round(w.ms / 1000), cap: S.fpsCap || 0,
        rtt: w.rttN ? Math.round(w.rttSum / w.rttN) : 0, rttMax: Math.round(w.rttMax), ctrl: CTRL_WORD[mostly] || 'none', spd: w.ms ? Math.round(1000 * w.dist / w.ms) : 0,
        long: w.longN, longMs: Math.round(w.longMs),
        who: top([...w.who].map(([k, o]) => [`${k} ${Math.round(o.ms)} (${o.n})`, o.ms]), 3).map((x) => x[0]).join(', ').slice(0, 160),   // (plain letters: the server keeps no others)
        parts: top(Object.entries(w.parts).filter(([, v]) => v >= 4), 5).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ').slice(0, 120),
        late: L.of ? +(100 * L.frames / L.of).toFixed(1) : 0, here: nn.here || 0, cdn: nn.cdn || 0, cdnMs: art.n ? Math.round(art.ms / art.n) : 0,
        fails: art.failN, slows: art.slowN, pauses: art.pauses, paused: art.paused, cdnOff: art.off || (fa.off ? 1 : 0), misses: art.misses, same: art.same, err: art.err,
        // (a download's time on average: the store, the wait for the server's answer, the body; a stream's speed; all that came)
        idb: art.got ? Math.round(art.idbMs / art.got) : 0, head: art.got ? Math.round(art.headMs / art.got) : 0, body: art.got > art.same ? Math.round(art.bodyMs / (art.got - art.same)) : 0,
        kbps: art.bodyMs > 0 ? Math.round(8 * art.bytes / art.bodyMs) : 0, dlMB: +(art.bytes / 1e6).toFixed(1), interp: S.interp ? +S.interp.d.toFixed(1) : 0,
        // (what the page steps of its own - ped, veh, fly - and how far the view may pull back at speed just now: main.js zoMax)
        pr: S.pred ? String(S.pred.kind || '') : '', zo: +(S.zoMax ?? 0.5).toFixed(2),
        upMax: Math.round(t.upMax || 0), up: nn.chunkUp ? +((t.upSum || 0) / nn.chunkUp).toFixed(1) : 0, win: ws.n || 0, winMs: Math.round(ws.ms || 0),
        heap: typeof performance !== 'undefined' && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0,
      } });
    }, () => {});
  };
  env.raf(step);
  return st;
}

export function diagDraw(diag, c) {
  const { S, W, H, DPR, GOV, canvas, input, deviceStats, canvasStats, loadLine, CHUNK_PX, ART2_WANTED, IS_CONSOLE, now, gfx, framePct, LOW_MEM } = c;
  if (!diag.el) { diag.el = document.createElement('pre'); diag.el.id = 'diag'; document.body.appendChild(diag.el); }
  const f = diag.frames.slice().sort((a, b) => a - b), avg = f.reduce((a, b) => a + b, 0) / (f.length || 1);
  const p = S.perf || {};
  const mem = performance.memory ? `${Math.round(performance.memory.usedJSHeapSize / 1e6)}/${Math.round(performance.memory.jsHeapSizeLimit / 1e6)} MB` : 'n/a';
  const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean);
  const swRate = (deviceStats.switches - diag.sw0) / Math.max(1, (now - diag.swAt) / 60000);
  if (now - diag.swAt > 60000) { diag.sw0 = deviceStats.switches; diag.swAt = now; }
  const cacheMB = (S.ground ? S.ground.cache.size : 0) * CHUNK_PX * CHUNK_PX * 4 / 1e6;
  const cs = canvasStats();
  diag.el.textContent = [
    `fps ${S.fps}  frame avg ${avg.toFixed(1)} ms  worst ${(f[f.length - 1] || 0).toFixed(0)} ms  >50ms: ${diag.long}`,
    `parts ${Object.entries(p).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ')}`,
    `screen ${W}x${H} @${DPR.toFixed(2)} (device ${(window.devicePixelRatio || 1).toFixed(2)}${GOV.scale < 1 ? `, eased to ${Math.round(GOV.scale * 100)}% to keep it smooth` : ''}${GOV.light ? ', lights at half size' : ''}) = ${(canvas.width * canvas.height / 1e6).toFixed(1)} MP  gfx ${gfx.preset} (light ${gfx.lighting}, flora ${gfx.flora})  frames p50 ${framePct(0.5).toFixed(1)} p95 ${framePct(0.95).toFixed(1)} ms`,
    `ground cache ${S.ground ? S.ground.cache.size : 0}/${S.ground ? S.ground.max : 0} chunks (${cacheMB.toFixed(0)} MB)  canvases ${cs.n} (${cs.mb.toFixed(0)} MB)  js heap ${mem}  gfx lost ${diag.lost}${LOW_MEM ? '  low-memory mode' : ''}`,
    ...(ART2_WANTED ? [S.art2 ? `art2 ${S.art2.diag()}` : `art2 off: ${S.art2Off || 'starting'}`] : []),
    `load ${loadLine()}`,
    `input ${input.device}  flips/min ${swRate.toFixed(0)}  pad ${pads.length ? `${pads[0].id.slice(0, 40)} [${pads[0].mapping || 'no mapping'}]` : 'none'}  emulation ${navigator.gamepadInputEmulation ?? 'n/a'}`,
    `${IS_CONSOLE ? 'console · ' : ''}${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 110)}`,
  ].join('\n');
}
