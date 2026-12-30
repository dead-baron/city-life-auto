// RUNNING SLOWLY (12-29: /stats shows laptops on Ultra at 11 and 25 frames a second). The page eases its own picture off while it
// is slow (gfx.js governStep: the lights at half size, the sharpness down) - with nothing left to give and the frames still
// slow for twenty seconds, it asks once: lighter graphics, or keep them. Keep is remembered for two weeks. Loaded when it is
// needed (main.js govern). The first-time line's own card (style.css #ftue-line.tip), in its place, when nothing is in it.
const KEPT = 'cla.slowKept', KEPT_MS = 14 * 86400e3;
export const lighter = (preset, p75) => ({ ultra: p75 > 66 ? 'medium' : 'high', high: 'medium', medium: 'low' }[preset] || null);
export function kept(now = Date.now()) { try { return now - (Number(localStorage.getItem(KEPT)) || 0) < KEPT_MS; } catch { return false; } }
// -> false: not now (something else is on the line)
export function ask({ preset, p75, names, set, toast }) {
  const next = lighter(preset, p75), el = document.getElementById('ftue-line');
  if (!next || kept() || !el) return true;
  if (el.classList.contains('in') && !el.classList.contains('off') && !el.classList.contains('faded')) return false;
  delete el.dataset.guide; delete el.dataset.app;
  // (short, its two buttons side by side: on a phone it stands over the player - seen 12-30, a new player's first goal under it)
  el.innerHTML = `<div class="fl-body" style="margin-right:-34px"><small>Running slowly</small><span>About ${Math.max(1, Math.round(1000 / p75))} frames a second. ${names[next]} graphics would be smoother.</span><div class="fl-acts"><button class="fl-more">USE ${names[next].toUpperCase()}</button><button class="fl-x fl-later">KEEP ${names[preset].toUpperCase()}</button></div></div>`;
  el.classList.remove('off', 'faded'); el.classList.add('tip', 'in');
  const shut = () => { clearTimeout(t); el.classList.add('faded'); setTimeout(() => { if (el.classList.contains('faded')) el.classList.add('off'); }, 700); }, t = setTimeout(shut, 25000);
  const on = (sel, fn) => { const b = el.querySelector(sel); b.addEventListener('click', (e) => { e.stopPropagation(); shut(); fn(); }); };
  on('.fl-more', () => { set(next); toast(`${names[next]} graphics now. Settings has them all.`, 'info'); });
  on('.fl-later', () => { try { localStorage.setItem(KEPT, String(Date.now())); } catch { /* storage blocked */ } });
  return true;
}
