// A window of World v3 (shared/regionpack.js assembleCity { window }) holds each loop of the line only by its points in
// the window (DENSE: compacted, in order) but every loop's stations whole. In a window with none of a loop's points - the
// redwoods, the Sea Cave's cove - the bake's station furniture (statics.js addRailLoop) looked along an empty loop and
// threw for every chunk there (shared/mapcore.js railAt: no point to read): the page's own bakes all failed and the
// screen stayed stand-ins until the server's came (the owner, 11-29: "still seeing slow loading art ... in the red wood
// forest"). Such a loop's stations are outside the window: the bake workers take it without them (worker.js takeWorld).
// Kept out of the bake's own modules on purpose: the art's hash doesn't move for it.
export function bareLoops(m) {
  const bare = (R) => (R && Array.isArray(R.pts) && !R.pts.length && R.stations && R.stations.length ? { ...R, stations: [] } : R);
  if (m && Array.isArray(m.rails)) m.rails = m.rails.map(bare);
  if (m && Array.isArray(m.arrivals)) m.arrivals = m.arrivals.map(bare);
  if (m && m.rail) m.rail = bare(m.rail);
  return m;
}
