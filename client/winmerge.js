// The page's side of a moved World v3 window's parts (client/worldwindow.js splitWindow; client/boot.js gathers them as
// they come, each read in a task of its own): each part's lists back into the window's data, then each rail line's points
// into its line. Loaded with the first window that moves.
export function mergeWindow(rest, parts) {
  for (const d of parts) if (d.railPts === undefined) Object.assign(rest, d);
  for (const d of parts) { const r = d.railPts !== undefined && rest.rails && rest.rails[d.railPts]; if (r) r.pts = d.pts; }
  return rest;
}
