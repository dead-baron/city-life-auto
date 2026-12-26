// The shops round you solid where their fittings are drawn, on the page as on the server (shared/shopsolid.js; the
// owner, 11-29: "Make the shelves solid") - so your own step, predicted here, stops at a shelf as the server's does
// instead of walking in and being pulled back. Loaded lazily (shoprooms.js is the art's; the page is at its budget).
let mod = null, loading = null, last = 0;
export function shopSolidsTick(S, nowMs) {
  if (nowMs - last < 500 || !S.map || !S.pred || !S.pred.s) return;
  last = nowMs;
  if (!mod) {
    loading ||= Promise.all([import('../shared/shopsolid.js'), import('../shared/shoprooms.js'), import('../shared/fences.js'), import('../shared/physics.js')])
      .then(([a, b, f, ph]) => { ph.setFences(a.guardShops(f.FENCES)); mod = { ensure: a.ensureShopSolids, shopRoom: b.shopRoom }; })   // (the guard: a roll never ends inside a shelf, as on the server)
      .catch((e) => { console.warn('[shopsolids]', e); });
    return;
  }
  mod.ensure(S.map, S.pred.s.x, S.pred.s.y, 900, mod.shopRoom);
}
