// The debug menu's Give section: pick anything from the game's catalogs - a weapon (with magazines of
// ammo), a tool or piece of equipment (the flashlight, the revive kit), medical supplies, drinks, bait, fish,
// loot - how many, and who gets it (you, or anyone online), then Give; or Give all: every weapon and item in
// the game at once. The server checks everything (server/dev.js give) and tells whoever received it.
// And the other way (the owner, 12-14: "a way for me to remove items from people"): Take the chosen thing from whoever
// is picked, or every weapon, or everything they carry (server/dev.js take) - the two sweeping ones ask to be pressed
// twice.
// Plain selects and buttons, so the debug menu's gamepad / keyboard navigation works here too (up / down to
// move, left / right to change a choice, A / Enter to press); on touch the selects open the phone's picker.
import { WEAPONS, ITEMS, ITEM_CATS, itemCat } from '../shared/items.js';

const QTY = [1, 2, 3, 5, 10, 25, 50, 99];
// a button that sweeps (every weapon, everything): the first press arms it for five seconds, the second does it
function twice(b, text, label, press, run) {
  let t = 0;
  const idle = () => { clearTimeout(t); b.textContent = text; b.classList.remove('dev-armed'); press(b, 'Press again to confirm', arm); };
  const arm = () => { b.textContent = '⚠ Press again'; b.classList.add('dev-armed'); press(b, label, () => { idle(); run(); }); t = setTimeout(idle, 5000); };
  idle();
}
const CATS = [{ id: 'weapons', name: 'Weapons (with ammo)' }, ...ITEM_CATS];

function things(cat) {
  if (cat === 'weapons') {
    return Object.values(WEAPONS).filter((w) => w.id !== 'fists').sort((a, b) => a.i - b.i)
      .map((w) => ({ kind: 'weapon', id: w.id, name: w.name + (w.police ? ' (police)' : '') }));
  }
  return Object.keys(ITEMS).filter((id) => itemCat(id) === cat).map((id) => ({ kind: 'item', id, name: ITEMS[id].name }));
}

// box: the element to fill; send(msg); press(button, label, run): the debug menu's button press (sound, toast);
// players(): the online list (S.plist.l - devs get ids). Returns { refreshTargets } (call when the list changes).
export function buildGive(box, { send, press, players }) {
  box.innerHTML = '';
  const select = (label) => {
    const l = document.createElement('label');
    const s = document.createElement('span'); s.textContent = label;
    const el = document.createElement('select');
    l.append(s, el); box.appendChild(l);
    return el;
  };
  const catS = select('Category'), itemS = select('Thing'), qtyS = select('How many'), toS = select('Who');
  for (const c of CATS) catS.add(new Option(c.name, c.id));
  for (const n of QTY) qtyS.add(new Option(String(n), String(n)));
  const note = document.createElement('p'); note.className = 'dev-give-note';
  const fillThings = () => {
    itemS.innerHTML = '';
    for (const t of things(catS.value)) itemS.add(new Option(t.name, `${t.kind}:${t.id}`));
    note.textContent = (catS.value === 'weapons' ? 'Guns: how many magazines of ammo (one goes in the gun). Melee weapons: just the weapon. '
      : catS.value === 'tools' ? 'Tools never wear out: you get one. ' : '') + 'Take: the chosen thing from whoever is picked (an item: how many).';
  };
  catS.onchange = fillThings;
  fillThings();
  const target = () => toS.value || undefined;
  const row = document.createElement('div'); row.className = 'dev-give-btns';
  const go = document.createElement('button'); go.className = 'dev-give-go'; go.textContent = '🎁 Give';
  const all = document.createElement('button'); all.className = 'dev-give-all'; all.textContent = '🎁 Give all (everything)';
  press(go, 'Give', () => {
    const [kind, id] = itemS.value.split(':');
    if (!id) return;
    send({ t: 'dev', c: 'give', kind, id, n: Number(qtyS.value) || 1, pid: target() });
  });
  press(all, 'Give everything', () => send({ t: 'dev', c: 'give', kind: 'all', n: Number(qtyS.value) || 1, pid: target() }));
  row.append(go, all);
  // the other way: the chosen thing, every weapon, or everything they carry - from whoever is picked
  const row2 = document.createElement('div'); row2.className = 'dev-give-btns dev-take-btns';
  const tk = document.createElement('button'); tk.className = 'dev-take'; tk.textContent = '🧹 Take';
  const tkW = document.createElement('button'); tkW.className = 'dev-take dev-take-all';
  const tkA = document.createElement('button'); tkA.className = 'dev-take dev-take-all';
  press(tk, 'Take', () => {
    const [kind, id] = itemS.value.split(':');
    if (id) send({ t: 'dev', c: 'take', kind, id, n: kind === 'item' ? Number(qtyS.value) || 1 : undefined, pid: target() });
  });
  twice(tkW, '🧹 Take all weapons', 'Take all weapons', press, () => send({ t: 'dev', c: 'take', kind: 'weapons', pid: target() }));
  twice(tkA, '🧹 Take everything', 'Take everything', press, () => send({ t: 'dev', c: 'take', kind: 'all', pid: target() }));
  row2.append(tk, tkW, tkA);
  box.append(row, row2, note);
  // you, then everyone else online (by name; the server gets their id) - rebuilt only when the list changes,
  // so an open picker isn't disturbed by the regular player-list refresh
  let sig = null;
  function refreshTargets() {
    const others = players().filter((q) => !q.me && q.id);
    const s = others.map((q) => q.id + ':' + q.n).join('|');
    if (s === sig) return;
    sig = s;
    const keep = toS.value;
    toS.innerHTML = '';
    toS.add(new Option('Me', ''));
    for (const q of others) toS.add(new Option(q.n, q.id));
    toS.value = [...toS.options].some((o) => o.value === keep) ? keep : '';
  }
  refreshTargets();
  return { refreshTargets };
}

// The quick row under "Give every weapon + tools": one weapon or tool, to you or anyone online, in one press - the
// same give as the full panel (two magazines with a gun). Returns { refreshTargets }.
export function buildQuickGive(box, { send, press, players }) {
  box.innerHTML = '';
  const row = document.createElement('div'); row.className = 'dev-qg';
  const what = document.createElement('select'); what.title = 'A weapon or a tool';
  const weapons = Object.values(WEAPONS).filter((w) => w.id !== 'fists').sort((a, b) => a.i - b.i);
  const og = document.createElement('optgroup'); og.label = 'Weapons';
  for (const w of weapons) og.appendChild(new Option(w.name + (w.police ? ' (police)' : ''), `weapon:${w.id}`));
  what.appendChild(og);
  const ot = document.createElement('optgroup'); ot.label = 'Tools & equipment';
  for (const id of Object.keys(ITEMS).filter((k) => itemCat(k) === 'tools')) ot.appendChild(new Option(ITEMS[id].name, `item:${id}`));
  what.appendChild(ot);
  const to = document.createElement('select'); to.title = 'Who: gets it, or has it taken';
  const go = document.createElement('button'); go.className = 'dev-qg-go'; go.textContent = '🔫 Give';
  press(go, 'Give one', () => {
    const [kind, id] = what.value.split(':');
    if (id) send({ t: 'dev', c: 'give', kind, id, n: kind === 'weapon' ? 2 : 1, pid: to.value || undefined });
  });
  const tk = document.createElement('button'); tk.className = 'dev-take'; tk.textContent = '🧹 Take'; tk.title = 'Take it from them (all they have of it)';
  press(tk, 'Take one', () => {
    const [kind, id] = what.value.split(':');
    if (id) send({ t: 'dev', c: 'take', kind, id, pid: to.value || undefined });
  });
  row.append(what, to, go, tk);
  box.appendChild(row);
  let sig = null;
  function refreshTargets() {
    const others = players().filter((q) => !q.me && q.id);
    const s = others.map((q) => q.id + ':' + q.n).join('|');
    if (s === sig) return;
    sig = s;
    const keep = to.value;
    to.innerHTML = '';
    to.add(new Option('me', ''));
    for (const q of others) to.add(new Option(q.n, q.id));
    to.value = [...to.options].some((o) => o.value === keep) ? keep : '';
  }
  refreshTargets();
  return { refreshTargets };
}
