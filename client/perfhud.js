// The performance readout (the debug menu's Performance section; perf work, 2026-10-26): a small panel at the top of the
// screen, twice a second, for reading off a phone screenshot - the frame rate and frame times, the page's own work a
// frame, how the art keeps up (chunks baking, waiting to go up, stand-ins on screen, bake and upload times, sprites
// being made), the canvases' sizes against the screen's, the graphics tier and the device. Loaded the first time it's
// switched on; remembered in this browser (main.js loads it at start while it's on).
import { gfx } from './gfx.js';

const KEY = 'cla.perfhud';
const TIER = ['Low', 'Medium', 'High', 'Ultra'];
const N = 240;
const ft = new Float32Array(N);
let n = 0, last = 0, el = null, on = false, timer = 0, raf = 0, longN = 0, longMs = 0, obs = null, S = null;
// the frames the game drew (main.js S.drawnAt: a phone draws 60 a second of a 120 Hz screen's) - the screen's own rate apart
const gt = new Float32Array(N);
let gn = 0, glast = 0;
// compact (a few lines, the default) or the whole readout - a tap on it switches (12-04: the owner, "can we get this
// performance screen to display in a way that doesn't take up the entire portrait screen?")
const FULL = 'cla.perfhud.full';
let full = false;
// what the slow frames were spent on (Chrome's long animation frames: the scripts in them, by function and file, and the
// browser's own drawing) - the owner's Pixel, 12-04: 39 long tasks while driving and nothing to say whose
let loaf = null;
const who = new Map();
// long tasks behind a loading screen (the first load, a respawn's or a teleport's "Loading the area...": the renderer
// warming - host.js, which spends a frame's time freely there) counted apart from those while you play (11-06: the owner's
// "long tasks 63 (8297 ms)" after a drive held both): the spans the screen was loading, by performance.now()
let ldN = 0, ldMs = 0, ldFrom = -1;
const spans = [];
const loading = () => !!S && (!S.playing || !(window.CLA && window.CLA.load && window.CLA.load.at && window.CLA.load.at.screen !== undefined) || !!(S.art2 && S.art2.warming));
const inLoading = (t) => (ldFrom >= 0 && t >= ldFrom) || spans.some(([a, b]) => t >= a && t <= b);

export const isOn = () => on;
// the p-th part of a list of frame times (ms)
export function pct(a, cnt, p) {
  const m = Math.min(cnt, a.length), s = Array.from(a.subarray ? a.subarray(0, m) : a.slice(0, m)).sort((x, y) => x - y);
  return m ? s[Math.min(m - 1, Math.floor(m * p))] : 0;
}
function sample(now) {
  if (!on) return;
  const ld = loading();
  if (ld && ldFrom < 0) ldFrom = now;
  else if (!ld && ldFrom >= 0) { spans.push([ldFrom, now]); if (spans.length > 40) spans.shift(); ldFrom = -1; }
  if (last && now - last < 250 && !GP.phase) ft[n++ % N] = now - last;
  last = now;
  const d = S && S.drawnAt;
  if (d && d !== glast) { if (glast && d - glast < 250 && !GP.phase) gt[gn++ % N] = d - glast; glast = d; gpuProbe(S.art2, now); }   // (the frames of a measurement aren't the game's own pace)
  raf = requestAnimationFrame(sample);
}
const f1 = (v) => (v || 0).toFixed(1), f0 = (v) => Math.round(v || 0);
let spikeAt = 0, spikes = '';
const now0 = () => performance.now();
// a bake worker's view of the server's art (worker.js op 'stats'), asked for at most every 3 s
let cdnAt = 0, cdnLast = null;
function cdnSt(w) {
  const P = w.pool, now = performance.now();
  if (P && !P.dead && P.ready && now - cdnAt > 3000) { cdnAt = now; P.request(`xst${now | 0}`, 'stats', {}, -2e6, (r) => { if (r && r.cdn) cdnLast = r.cdn; }); }
  return cdnLast;
}
// The graphics chip's time on a frame, measured (12-05): a phone's browser has no timer for it (the "gpu" above is only the
// page's time handing the frame over). Every 45 s while the readout is on, for 24 frames, the page waits at the end of
// each frame until the chip has drawn it (a one-pixel read after the renderer's endFrame: the frame's drawing from first
// command to last pixel) - then for 12 more after each pass (engine.js profile), which says how that splits (each wait
// costs a little: the split is for its proportions). On a slow chip it stops sooner: 0.7 s, then 0.5 s, with a few
// frames each. Those frames run slower and are nobody's but the measurement's: the frame record and the governor
// leave them out (main.js S.probing), the readout's own rates and slow-frame counts too, and the running averages are
// put back as they were.
const GP = { at: 0, phase: 0, n: 0, cnt: 0, sum: 0, t0: 0, parts: null, ms: 0, split: '', when: 0, E: null, last: 0, keep: null };
let pbFrom = -1;
const pbSpans = [];
const inProbe = (t) => (pbFrom >= 0 && t >= pbFrom) || pbSpans.some(([a, b]) => t >= a && t <= b + 60);
const AVG = ['perf', 'perfMax'], AVGW = ['part', 'partMax'];
function keepAvgs(w) {
  const k = { fw: S && S.frameWork };
  for (const n of AVG) if (S && S[n]) k[n] = { ...S[n] };
  for (const n of AVGW) if (w && w[n]) k[n] = { ...w[n] };
  return k;
}
function probeEnd(E, w, nowMs, done) {
  if (E) E.profile = false;
  GP.phase = 0;
  if (done) GP.at = GP.when = nowMs;
  const k = GP.keep; GP.keep = null;
  if (k) {
    for (const n of AVG) if (S && S[n] && k[n]) Object.assign(S[n], k[n]);
    for (const n of AVGW) if (w && w[n] && k[n]) Object.assign(w[n], k[n]);
    if (S && k.fw !== undefined) S.frameWork = k.fw;
  }
  if (S) S.probing = false;
  if (pbFrom >= 0) { pbSpans.push([pbFrom, now0()]); if (pbSpans.length > 12) pbSpans.shift(); pbFrom = -1; }
}
function gpuWrap(E) {   // (the wait itself, round this engine's endFrame while a measurement runs)
  if (GP.E === E) return;
  GP.E = E; GP.phase = 0;
  const end = E.endFrame.bind(E), px = new Uint8Array(4);
  E.endFrame = () => {
    if (GP.phase !== 1 || !E.inFrame || E.lost) return end();
    const t0 = performance.now(), gl = E.gl;
    end();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    GP.last = performance.now() - t0;
  };
}
function gpuProbe(w, nowMs) {
  const E = w && w.E;
  if (!E || !w.ready || E.lost || loading()) { if (GP.phase) probeEnd(E, w, nowMs, false); return; }
  gpuWrap(E);
  if (!GP.phase) {
    if (nowMs - GP.at < (GP.when ? 45000 : 6000)) return;
    GP.keep = keepAvgs(w); GP.phase = 1; GP.n = GP.cnt = 0; GP.sum = 0; GP.t0 = nowMs; pbFrom = now0();
    if (S) S.probing = true;
    return;
  }
  if (GP.phase === 1) {
    if (++GP.n > 3) { GP.sum += GP.last; GP.cnt++; }   // (the first few: the wait catching up)
    if (GP.n >= 24 || (GP.cnt >= 4 && nowMs - GP.t0 > 700)) { GP.ms = GP.sum / GP.cnt; E.profile = true; GP.phase = 2; GP.n = GP.cnt = 0; GP.parts = {}; GP.t0 = nowMs; }
    return;
  }
  if (++GP.n > 2) { GP.cnt++; for (const k in E.timesLast) GP.parts[k] = (GP.parts[k] || 0) + E.timesLast[k]; }
  if (GP.n >= 12 || (GP.cnt >= 3 && nowMs - GP.t0 > 500)) {
    const tot = Object.values(GP.parts).reduce((a, b) => a + b, 0) || 1;
    GP.split = Object.entries(GP.parts).filter(([, v]) => v / tot >= 0.04).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${f0(100 * v / tot)}%`).join(' · ');
    probeEnd(E, w, nowMs, true);
  }
}
export const _probe = { GP, gpuProbe: (w, t) => gpuProbe(w, t), sprLine: (w, t) => sprLine(w, t), state: (s) => { S = s; } };   // (test/perfprobe.test.js)
const gpuLine = () => (GP.when ? `graphics chip ${f1(GP.ms)} ms a frame, measured${GP.split ? ` (${GP.split})` : ''}` : 'graphics chip: measuring...');
// the sprites the workers made lately (the sprite lane's finished jobs: pool.js _finish, its own time on each): how many
// a second, their time each, and how busy that keeps the lane's workers
const SM = { at: 0, n: 0, ms: 0, line: '', P: null, cn: 0, cms: 0 };
function sprLine(w, nowMs) {
  const P = w && (w.lane || w.pool);
  if (!P || !P._finish) return SM.line;
  if (SM.P !== P) { SM.P = P; SM.at = 0; const fin = P._finish.bind(P); P._finish = (job, result, err, ms) => { if (job && job.op === 'sprite' && !err) { SM.cn++; SM.cms += ms || 0; } return fin(job, result, err, ms); }; }
  if (!SM.at) { SM.at = nowMs; SM.n = SM.cn; SM.ms = SM.cms; return SM.line; }
  if (nowMs - SM.at < 5000) return SM.line;
  const dn = SM.cn - SM.n, dms = SM.cms - SM.ms, s = (nowMs - SM.at) / 1000, lanes = P.size || 1;
  SM.line = `sprites made ${f0(dn / s)}/s · ${dn ? f1(dms / dn) : '-'} ms each · workers ${f0(100 * dms / (s * 1000 * lanes))}% busy`;
  SM.at = nowMs; SM.n = SM.cn; SM.ms = SM.cms;
  return SM.line;
}
// how hard the device says its processor is pressed (the Compute Pressure API, where the browser has it): nominal, fair,
// serious, critical - a phone throttling for heat shows here
let press = '', pressObs = null;
function pressOn() {
  if (pressObs || typeof PressureObserver !== 'function') return;
  try { pressObs = new PressureObserver((rs) => { const r = rs[rs.length - 1]; if (r) press = r.state; }); pressObs.observe('cpu', { sampleInterval: 2000 }).catch(() => { pressObs = null; }); } catch { pressObs = null; }
}
// a slow frame's script, by a shorter name (the World v3 window's swap is the city worker's message: boot.js)
const WHO = { '(drawing)': 'drawing', 'frame@main.js': 'frame', 'event-listener@boot.js': 'window', 'module-script@main.js': 'start' };
const whoTop = (m) => [...who].sort((a, b) => b[1].ms - a[1].ms).slice(0, m).map(([k, o]) => `${WHO[k] || k} ${f0(o.ms)} (${o.n})`).join(' · ');
// what the workers hold, running+queued by kind (pool.js keys: c a chunk, s a sprite, f a download ahead, p a look for one
// on screen, o the open sea, x stats), the sprite lane's, and the jobs called off still finishing (pool.js cancel)
const KIND = { c: 'chunks', s: 'sprites', f: 'ahead', p: 'looks', o: 'sea', x: 'stats' };
const mix = (Q) => { const o = {}; if (Q && Q.jobs) for (const [k, j] of Q.jobs) { const c = (o[k[0]] ||= [0, 0]); c[j.w ? 0 : 1]++; } return Object.entries(o).filter(([k]) => k !== 'x').map(([k, [r, q]]) => `${KIND[k] || k} ${r}+${q}`).join(' · '); };
const offRunning = (Q) => { let c = 0; if (Q && Q.byId) for (const j of Q.byId.values()) if (j.cancelled) c++; return c; };
// the parts of a frame on average (main.js S.perf, host.js part: running averages), the top few
const avgParts = (w, m) => [...Object.entries(S.perf || {}), ...Object.entries((w && w.part) || {}).map(([k, v]) => [`art.${k}`, v])].filter(([k, v]) => v >= 0.3 && k !== 'art2').sort((a, b) => b[1] - a[1]).slice(0, m).map(([k, v]) => `${k} ${f1(v)}`).join(' · ');
// what holds the frames back (perf, 12-04): the page's own work per frame against the time between the frames drawn - the
// page busy most of it, the page; little of it, the graphics chip or the browser's own drawing
const lightsHalf = (w) => { const L = w && w.E && w.E.light; return !!(L && (L.halfX || (L.T && L.T.half))); };
const limitOf = (gfps, g50, main) => (!g50 || gfps >= (S.fpsCap || 60) * 0.92 ? 'none' : main >= g50 * 0.65 ? 'the page' : main <= g50 * 0.45 ? 'graphics/browser' : 'both');
function draw() {
  const lines = [], k = Math.min(n, N), p50 = pct(ft, k, 0.5), p95 = pct(ft, k, 0.95), fps = p50 ? 1000 / p50 : 0;
  const kg = Math.min(gn, N), g50 = pct(gt, kg, 0.5), g95 = pct(gt, kg, 0.95), gfps = g50 ? 1000 / g50 : fps;
  const main = S.frameWork || (S.perf ? Object.values(S.perf).reduce((a, b) => a + b, 0) : 0);   // (the page's own work in a frame, all of it: main.js frame)
  const w = S.art2;
  spikesNow(w);
  if (!full) {
    lines.push(`fps ${f0(gfps)}${S.fpsCap ? ` (cap ${S.fpsCap}, screen ${f0(fps)})` : ''} · p95 ${f1(kg ? g95 : p95)} ms · page ${f1(main)} ms · long ${longN} (${f1(longMs / 1000)} s)`);
    lines.push(`limit: ${limitOf(gfps, kg ? g50 : p50, main)}${lightsHalf(w) ? ' · lights at half size' : ''}`);
    if (w && w.stats) {
      const s = w.stats(), nn = s.n || {}, W = w.warmth ? w.warmth() : null, C = cdnLast, off = offRunning(w.pool);
      lines.push(`art: screen ${W ? `${W.scrHave}/${W.scr}` : '-'} · server ${!C ? '...' : C.off ? 'OFF' : C.paused ? 'PAUSED' : 'on'} · baked here ${nn.here || 0} · sprites late ${s.late && s.late.of ? f0(100 * s.late.frames / s.late.of) : 0}%`);
      lines.push(`jobs: ${mix(w.pool) || 'none'}${w.lane ? ` · lane ${mix(w.lane) || 'none'}` : ''}${off ? ` · called off ${off}` : ''}`);
      cdnSt(w);
    }
    if (w && w.ready) { const sl = sprLine(w, now0()); lines.push(`chip ${GP.when ? `${f1(GP.ms)} ms${GP.split ? ` (${GP.split.split(' · ')[0]})` : ''}` : '...'}${sl ? ` · ${sl.replace('sprites made ', 'sprites ').replace(' ms each', ' ms').replace(' busy', '')}` : ''}${press ? ` · cpu ${press}` : ''}`); }   // (the graphics chip's measured time a frame and its biggest pass; the sprite workers' load)
    const av = avgParts(w, 4);
    if (av) lines.push(`avg ms: ${av}`);
    if (spikes) lines.push(`worst 5 s: ${spikes.split(' · ').slice(0, 4).join(' · ')}`);
    if (who.size) lines.push(`slow: ${whoTop(3)}`);
    lines.push('(tap: all of it)');
    el.textContent = lines.join('\n');
    return;
  }
  lines.push(`fps ${f0(gfps)} drawn${S.fpsCap ? ` (capped ${S.fpsCap})` : ''} · screen ${f0(fps)} · frame p50 ${f1(kg ? g50 : p50)} p95 ${f1(kg ? g95 : p95)} ms · page ${f1(main)} ms/frame · long tasks ${longN} (${f0(longMs)} ms) · loading ${ldN} (${f0(ldMs)} ms)`);
  lines.push(`limit: ${limitOf(gfps, kg ? g50 : p50, main)}${lightsHalf(w) ? ` · lights at half size${S.govLight ? ' (the graphics chip behind)' : ''}` : ''}`);
  if (w && w.stats) {
    const s = w.stats(), t = s.t || {}, nn = s.n || {}, P = s.pool || {}, E = s.engine || {}, W = w.warmth ? w.warmth() : null;
    const up = nn.chunkUp ? (t.upSum || 0) / nn.chunkUp : 0;
    lines.push(`art ${TIER[s.q] || s.q} · workers ${P.workers || 0} · baking ${P.running || 0} queued ${P.queued || 0} · waiting up ${s.results} · on screen ${W ? `${W.scrHave}/${W.scr}` : '-'} (stand-ins ${W ? W.scr - W.scrHave : '-'})`);
    lines.push(`bake avg ${f0(t.bakeAvg)} ms · chunk upload avg ${f1(up)} max ${f1(t.upMax)} ms · kept ${nn.kept || 0} · server ${nn.cdn || 0} · art frame ${f1(t.frameMs)} ms · gpu ${f1(E.msGpuApprox)} ms (${E.timer || '?'})`);
    // (the server's art, as a bake worker sees it - asked every few seconds: worker.js stats; and the chunks baked here,
    // which with the server's art on should be only what it hasn't got - hostextra.js cdnFirst, 12-04)
    const fa = s.fetched || {}, C = cdnSt(w);
    lines.push(`server art ${!C ? '...' : C.off ? `OFF (${C.err || 'failing'})` : C.paused ? 'PAUSED' : C.on ? 'on' : 'none'}${C ? ` · slow ${C.slow} · fails ${C.fails} · misses ${C.misses}` : ''} · ahead got ${fa.got || 0} had ${fa.had || 0} miss ${fa.miss || 0} out ${fa.out || 0} · baked here ${nn.here || 0}`);
    lines.push(`sprites: making ${s.sprOut} · to upload ${s.upQ} · person ${f1(w.est && w.est.ped)} ms · made here ${nn.sync || 0}${s.lane ? ` · lane ${s.lane.running}+${s.lane.queued}` : ''} · late ${s.late && s.late.of ? f1(100 * s.late.frames / s.late.of) : 0}% · slots ${E.slots || 0} · ${f0(E.gpuMB)} MB`);
    // (the chunks on screen still stand-ins: what each is waiting on - hostextra.js waiting; the pool's failures and
    // restarted workers, the last error)
    const off = offRunning(w.pool);
    lines.push(`jobs: ${mix(w.pool) || 'none'}${w.lane ? ` · lane (${w.lane.size}): ${mix(w.lane) || 'none'}` : ''}${off ? ` · called off, finishing ${off}` : ''}`);
    const Wt = w.waiting ? w.waiting() : null;
    if (Wt && Wt.n) lines.push(`stand-ins ${Wt.n}: baking ${Wt.bake} · queued ${Wt.queue} · server ${Wt.server} · backed off ${Wt.back}${Wt.back ? ` (${f0(Wt.backS)} s)` : ''} · landed ${Wt.landed} · not asked ${Wt.none} · failed ${P.failed || 0} · restarted ${P.restarted || 0}${s.lastErr ? ` · ${String(s.lastErr).slice(0, 60)}` : ''}`);
    if (E.scene) lines.push(`scene ${E.scene[0]}x${E.scene[1]} world px${S.winStat ? ` · windows ${S.winStat.n} (last ${f0(S.winStat.ms)} ms${S.winStat.parts ? `: ${Object.entries(S.winStat.parts).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${k} ${f0(v)}`).join(', ')}` : ''})` : ''} · atlas out ${E.evicted || 0}`);
  } else lines.push(`art: ${S.art2Off ? `off (${S.art2Off})` : 'starting'}`);
  const wc = document.getElementById('world'), vc = document.getElementById('view'), dpr = window.devicePixelRatio || 1;
  lines.push(`canvas ${wc ? `${wc.width}x${wc.height}` : '-'} (overlay ${vc ? `${vc.width}x${vc.height}` : '-'}) for ${innerWidth}x${innerHeight} css @${f1(dpr)} = ${f0(innerWidth * dpr)}x${f0(innerHeight * dpr)} · render ${vc ? f1(vc.width / innerWidth) : '-'}x · ${gfx.preset}`);
  const L = window.CLA && window.CLA.load;
  lines.push(`device ${navigator.hardwareConcurrency || '?'} cores · ${navigator.deviceMemory || '?'} GB · ${L && L.at ? `in ${L.at.warm !== undefined ? f1(L.at.warm / 1000) : '-'} s (waited ${L.ms && L.ms.warm !== undefined ? f1(L.ms.warm / 1000) : '-'}${S.warmEnd ? `, ${S.warmEnd.why}` : ''}) · screen ${L.at.screen !== undefined ? f1(L.at.screen / 1000) : '-'} s` : ''}`);
  if (w && w.ready) { lines.push(gpuLine()); const sl = sprLine(w, now0()); if (sl) lines.push(sl); }
  if (press) lines.push(`processor pressure (the device's own word): ${press}`);
  const av = avgParts(w, 6);
  if (av) lines.push(`parts on average (ms): ${av}`);
  if (spikes) lines.push(`worst parts (5 s, ms): ${spikes}`);
  if (who.size) lines.push(`slow frames: ${whoTop(4)}`);
  lines.push('(tap: fewer lines)');
  el.textContent = lines.join('\n');
}
// the worst each part of a frame took lately (main.js mark, host.js mk), the top few - where a stutter's frame went
function spikesNow(w) {
  if (now0() - spikeAt <= 5000) return;
  spikeAt = now0();
  const all = [...Object.entries(S.perfMax || {}), ...Object.entries((w && w.partMax) || {}).map(([k, v]) => [`art.${k}`, v])];
  spikes = all.filter(([, v]) => v >= 4).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${f0(v)}`).join(' · ');
  if (S.perfMax) for (const k in S.perfMax) S.perfMax[k] = 0;
  if (w && w.partMax) for (const k in w.partMax) w.partMax[k] = 0;
}
export function show(s, yes = !on) {
  S = s; on = !!yes;
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* blocked */ }
  if (!on) {
    if (el) el.remove(); el = null; clearInterval(timer); cancelAnimationFrame(raf); if (obs) obs.disconnect(); obs = null; if (loaf) loaf.disconnect(); loaf = null;
    if (GP.phase) probeEnd(S && S.art2 && S.art2.E, S && S.art2, now0(), false);   // (a measurement under way: called off)
    if (pressObs) { try { pressObs.disconnect(); } catch { /* gone */ } pressObs = null; press = ''; }
    return on;
  }
  pressOn(); GP.at = performance.now(); GP.when = 0; SM.at = 0; SM.line = ''; pbSpans.length = 0; pbFrom = -1;
  if (!el) {
    el = document.createElement('pre'); el.id = 'perfhud';
    el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 100px);transform:translateX(-50%);z-index:40;margin:0;padding:3px 6px;max-width:calc(100vw - 16px);max-height:70vh;overflow:hidden;white-space:pre-wrap;background:rgba(8,10,16,.66);color:#e8f0c8;font:9px/1.3 ui-monospace,Menlo,monospace;border-radius:4px;pointer-events:auto;cursor:pointer';
    try { full = localStorage.getItem(FULL) === '1'; } catch { full = false; }
    el.addEventListener('click', (e) => { e.stopPropagation(); full = !full; try { localStorage.setItem(FULL, full ? '1' : '0'); } catch { /* blocked */ } draw(); });
    for (const t of ['pointerdown', 'touchstart', 'mousedown']) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });   // (a tap on it isn't the game's)
    document.body.appendChild(el);
  }
  n = 0; last = 0; gn = 0; glast = 0; longN = 0; longMs = 0; ldN = 0; ldMs = 0; spans.length = 0; ldFrom = -1;
  try { obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (inProbe(e.startTime)) continue; if (inLoading(e.startTime)) { ldN++; ldMs += e.duration; } else { longN++; longMs += e.duration; } } }); obs.observe({ type: 'longtask' }); } catch { obs = null; }
  who.clear();
  try {
    loaf = new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.duration < 50 || inLoading(e.startTime) || inProbe(e.startTime)) continue;
        const add = (k, ms) => { const o = who.get(k) || { ms: 0, n: 0 }; o.ms += ms; o.n++; who.set(k, o); };
        for (const sc of e.scripts || []) if (sc.duration >= 8) add(`${sc.sourceFunctionName || sc.invokerType || '?'}@${(sc.sourceURL || sc.invoker || '?').split('/').pop().split('?')[0]}`, sc.duration);
        if (e.renderStart > 0) add('(drawing)', e.startTime + e.duration - e.renderStart);
      }
    });
    loaf.observe({ type: 'long-animation-frame' });
  } catch { loaf = null; }
  raf = requestAnimationFrame(sample);
  clearInterval(timer); timer = setInterval(draw, 500);
  return on;
}
export const wanted = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
