// A pad's keys for typing (the owner, 12-27: "I didn't have a way to leave a note using a controller ... It wouldn't
// let me select the text field to type something in"). A pad on a PC has no keyboard behind it: when its select button
// is pressed on a text field - the bug report's note, a line in Messages, your name, a crew's name, a search box - the
// field takes the caret and these keys come up; the D-pad or the stick moves, A types. Loaded the first time a pad
// selects a field (client/chat.js keysFor - never with the page), one keyboard for every field and the chat sheet's too.
//   A types · X deletes · Y or Start is DONE · B closes (what was typed stays in the field) · CANCEL puts the field
//   back as it was when the keys came up · SHIFT: one capital; pressed again, capitals until it is pressed once more.
// It types INTO the field - the caret's place, the field's own maxlength, an `input` event after every key - so what a
// field does with typed text (the note's count, the chat's typing dots, a search as you type) runs as for a keyboard,
// and what is sent goes the field's own way (the server's filters with it). A field whose Enter sends
// (enterkeyhint="send": the chat's lines) has SEND for DONE, and it submits the field's form.
// openKeys(field, { host (an element to sit in, else it floats clear of the field), closed(why) }) · closeKeys(why) ·
// pad({ nav, lr, select, back, x, y, start }) -> true while the keys are up · press(key) · isOpen() · isText(el)
export const KEYS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', "'"],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '?'],
  ['!', '@', '#', '-', '_', '+', '/', ':', '(', ')'],
  ['SHIFT', 'SPACE', 'DEL', 'CANCEL', 'DONE'],
];
const TYPES = /^(text|search|email|url|tel|password)$/;
export const isText = (el) => !!el && !el.disabled && !el.readOnly && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TYPES.test(el.type || 'text')));
const sends = (f) => f.tagName === 'INPUT' && !!f.form && f.getAttribute('enterkeyhint') === 'send';

// (the kit's tokens only: test/uitokens.test.js reads this)
const CSS = `
.pk { position: fixed; left: 50%; bottom: var(--s2); z-index: 10000; box-sizing: border-box; width: min(560px, calc(100vw - 16px)); margin-left: max(-280px, calc(8px - 50vw)); padding: var(--s2); user-select: none; -webkit-user-select: none; }
.pk.top { top: var(--s2); bottom: auto; }
.pk.lt { left: var(--s2); margin-left: 0; }
.pk.rt { left: auto; right: var(--s2); margin-left: 0; }
.pk.in { position: static; width: auto; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; clip-path: none; }
.pk-line { display: flex; align-items: baseline; gap: var(--s2); min-height: 24px; padding: var(--s1) var(--s2); background: var(--navy); border: 2px solid var(--steel); color: var(--cream); font: 600 var(--fs-3) var(--ui); }
.pk.in .pk-line { display: none; }
.pk-line b { position: relative; flex: 1; min-width: 0; overflow: hidden; white-space: pre; font-weight: 600; }
.pk-line b i { display: inline-block; width: 2px; height: 1em; margin: 0 1px; vertical-align: -2px; background: var(--gold); }
.pk-line b.ph span { color: var(--dim); }
.pk-line small { color: var(--dim); font: 700 var(--fs-1) var(--pixel); }
.pk-line small.full { color: var(--danger); }
.pk-r { display: flex; gap: 3px; margin-top: 3px; }
.pk .pk-k { flex: 1; min-width: 0; min-height: 34px; padding: 0; gap: 0; letter-spacing: 0; font: 700 var(--fs-4) var(--pixel); }
.pk .pk-k.w { font-size: var(--fs-1); }
.pk .pk-k.go { border-color: var(--money); }
.pk .pk-k.on { background: var(--gold); border-color: var(--gold); color: var(--ink); box-shadow: var(--ring-in); }
.pk.caps .pk-k:not(.w) { text-transform: uppercase; }
.pk.caps .pk-k.sh { border-color: var(--cream); }
.pk-h { margin: var(--s1) 0 0; color: var(--dim); font: 700 var(--fs-1) var(--pixel); text-align: center; }
`;
let styled = false;
let K = null;   // the keys while they're up: { field, opts, doc, was, mode, el, btns, x, y, caps, lock, shift (its key), lit, shown (what was last drawn), line, text, rest, bar, count, off[], label }

export const isOpen = () => !!K;

// the field's text, and where its caret is (an email box has no caret to ask for: the end)
function caret(f) {
  let a = null, b = null;
  try { a = f.selectionStart; b = f.selectionEnd; } catch { /* (a box that won't say) */ }
  const n = f.value.length;
  return a === null || a === undefined || b === null || b === undefined ? [n, n, false] : [a, b, true];
}
function put(f, a, b, text, has) {
  const v = f.value;
  if (has && f.setRangeText) { try { f.setRangeText(text, a, b, 'end'); } catch { f.value = v.slice(0, a) + text + v.slice(b); } } else f.value = v.slice(0, a) + text + v.slice(b);
  let ev = null;
  try { ev = new InputEvent('input', { bubbles: true, inputType: text ? 'insertText' : 'deleteContentBackward', data: text || null }); } catch { ev = new Event('input', { bubbles: true }); }
  f.dispatchEvent(ev);   // (the field's own listeners: a keyboard's key would bring the same)
}
const room = (f, a, b) => { const m = f.maxLength; return m === undefined || m === null || m < 0 ? Infinity : m - (f.value.length - (b - a)); };

// what shows: the lit key, the shift, the line (the field's text up to its caret, a bar, the rest - a password as dots),
// the count against the field's limit. Only what changed is written: the pad's handler runs many times a second.
function paint() {
  if (!K) return;
  const f = K.field;
  const lit = `${K.x},${K.y},${K.caps},${K.lock}`;
  if (lit !== K.lit) {
    K.lit = lit;
    K.el.classList.toggle('caps', K.caps);
    K.shift.textContent = K.lock ? 'CAPS' : 'SHIFT';
    K.btns.forEach((row, y) => row.forEach((b, x) => b.classList.toggle('on', x === K.x && y === K.y)));
  }
  const pw = f.type === 'password', v = pw ? '\u2022'.repeat(f.value.length) : f.value, [a] = caret(f);
  const shown = `${a}\n${v}`;
  if (shown === K.shown) return;
  K.shown = shown;
  K.text.textContent = v ? v.slice(0, a).replace(/\n/g, ' ') : '';
  K.rest.textContent = v ? v.slice(a).replace(/\n/g, ' ') : K.label;   // (empty: the bar first, then what the field asks for)
  K.line.classList.toggle('ph', !v);
  const m = f.maxLength;
  K.count.textContent = m > 0 ? `${f.value.length} / ${m}` : '';
  K.count.classList.toggle('full', m > 0 && f.value.length >= m);
  // (the line follows the bar: a long note shows its last words, where the next key lands)
  K.line.scrollLeft = Math.max(0, K.bar.offsetLeft - K.line.clientWidth + 24) || 0;
}

export function press(k) {
  if (!K) return;
  const f = K.field;
  if (k === 'DONE') { closeKeys('done'); return; }
  if (k === 'CANCEL') { closeKeys('cancel'); return; }
  // (SHIFT: the next letter a capital; again: capitals until it is pressed once more - a transfer code, a shout)
  if (k === 'SHIFT') { if (!K.caps) K.caps = true; else if (!K.lock) K.lock = true; else { K.caps = false; K.lock = false; } paint(); return; }
  const [a, b, has] = caret(f);
  if (k === 'DEL') { if (b > a) put(f, a, b, '', has); else if (a > 0) put(f, a - 1, a, '', has); }
  else {
    const ch = k === 'SPACE' ? ' ' : K.caps ? k.toUpperCase() : k;
    if (room(f, a, b) < 1) { paint(); return; }   // (the field is full: its own limit)
    put(f, a, b, ch, has);
    if (K && K.caps && !K.lock && /[a-z]/.test(k)) K.caps = false;   // (shift is for one letter)
  }
  paint();
}

// p: { nav (-1 up, 1 down), lr (-1, 1), select (A), back (B), x, y, start } - true while the keys have the pad
export function pad(p) {
  if (!K) return false;
  if (!K.field.isConnected) {   // (the screen drew its field again - a search as you type: the new one, or away)
    const d = K.doc.activeElement;
    if (isText(d) && d.isConnected) { K.field = d; d.setAttribute('inputmode', 'none'); } else { closeKeys('gone'); return false; }
  }
  if (p.back) { closeKeys('back'); return true; }
  if (p.start || p.y) { closeKeys('done'); return true; }
  if (!p.nav && !p.lr && !p.select && !p.x) return true;   // (nothing pressed this time: nothing to draw)
  if (p.nav) {
    const at = (K.x + 0.5) / KEYS[K.y].length;
    K.y = (K.y + p.nav + KEYS.length) % KEYS.length;
    K.x = Math.min(KEYS[K.y].length - 1, Math.floor(at * KEYS[K.y].length));   // (the key under the one you left)
  }
  if (p.lr) K.x = (K.x + p.lr + KEYS[K.y].length) % KEYS[K.y].length;
  if (p.select) press(KEYS[K.y][K.x]); else if (p.x) press('DEL'); else paint();
  return true;
}

export function openKeys(field, opts = {}) {
  if (!isText(field)) return false;
  if (K) { if (K.field === field) return true; closeKeys('moved'); }
  const doc = field.ownerDocument || document;
  if (!styled) { styled = true; const st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st); }
  const el = doc.createElement('div');
  el.className = `pk ui-panel${opts.host ? ' in' : ''}`;
  el.setAttribute('aria-hidden', 'true');   // (a pad's own: a screen reader has the field)
  const line = doc.createElement('div'), b = doc.createElement('b'), text = doc.createElement('span'), bar = doc.createElement('i'), rest = doc.createElement('span'), count = doc.createElement('small');
  line.className = 'pk-line';
  b.appendChild(text); b.appendChild(bar); b.appendChild(rest); line.appendChild(b); line.appendChild(count);
  el.appendChild(line);
  const send = sends(field), btns = [];
  KEYS.forEach((row, y) => {
    const r = doc.createElement('div');
    r.className = 'pk-r';
    btns.push(row.map((k, x) => {
      const q = doc.createElement('button');
      q.type = 'button'; q.tabIndex = -1;
      q.className = `btn pk-k${k.length > 1 ? ' w' : ''}${k === 'SHIFT' ? ' sh' : ''}${k === 'DONE' ? ' go' : ''}`;
      q.textContent = k === 'DONE' && send ? 'SEND' : k;
      q.onclick = () => { if (K && K.el === el) { K.x = x; K.y = y; press(k); } };   // (a mouse or a finger may press them too)
      r.appendChild(q);
      return q;
    }));
    el.appendChild(r);
  });
  const hint = doc.createElement('p');
  hint.className = 'pk-h';
  hint.textContent = `A types · X deletes · Y or START ${send ? 'sends' : 'is done'} · B closes`;
  el.appendChild(hint);
  // clear of the field: beside it where the page has the room (the phone's screens sit to one side), else along the
  // foot - or the top, when the field sits in the lower half
  if (!opts.host) {
    const r = field.getBoundingClientRect(), w = doc.defaultView || {}, vw = w.innerWidth || 0, vh = w.innerHeight || 0, kw = Math.min(560, vw - 16) + 16;
    if (vw && r.left >= kw) el.classList.add('lt'); else if (vw && vw - r.right >= kw) el.classList.add('rt');
    if (vh && r.top + r.height / 2 > vh / 2) el.classList.add('top');
  }
  (opts.host || doc.body).appendChild(el);
  const off = [];
  const on = (t, type, fn, cap) => { t.addEventListener(type, fn, cap); off.push(() => t.removeEventListener(type, fn, cap)); };
  on(el, 'pointerdown', (e) => e.preventDefault());   // (the caret stays in the field)
  on(field, 'keydown', (e) => { if (e.key === 'Escape') closeKeys('back'); });   // (a keyboard there after all: Esc is its B)
  on(doc, 'focusin', (e) => { if (K && e.target !== K.field && isText(e.target)) { K.field = e.target; e.target.setAttribute('inputmode', 'none'); paint(); } });   // (the screen drew its field again)
  on(field, 'blur', () => setTimeout(() => { if (K && K.el === el && K.field === field && field.isConnected && doc.activeElement !== field) closeKeys('blur'); }, 0));
  on(doc, 'input', () => paint(), true);   // (a real keyboard typing after all: the line follows)
  const mode = field.getAttribute('inputmode');
  field.setAttribute('inputmode', 'none');   // (no system keyboard over these keys - a TV's, a handheld's)
  K = { field, opts, doc, was: field.value, mode, el, btns, x: 0, y: 1, caps: false, lock: false, shift: btns[KEYS.length - 1][0], lit: '', shown: null, line: b, text, rest, bar, count, off, label: field.getAttribute('aria-label') || field.placeholder || '' };
  // (a capital to start a name, a line or a note - not an address, a password or a search)
  K.caps = !field.value && (field.tagName === 'TEXTAREA' || field.type === 'text');
  if (doc.activeElement !== field) field.focus({ preventScroll: true });
  paint();
  return true;
}

// why: 'done' (DONE, Y, Start: a line that sends is sent) · 'back' (B) · 'cancel' (the field as it was) · else away
export function closeKeys(why = 'away') {
  if (!K) return;
  const k = K, f = k.field;
  K = null;
  for (const fn of k.off) fn();
  k.el.remove();
  if (k.mode === null || k.mode === undefined) f.removeAttribute('inputmode'); else f.setAttribute('inputmode', k.mode);
  if (why === 'cancel' && f.isConnected && f.value !== k.was) put(f, 0, f.value.length, k.was, false);
  if (why === 'done' && f.isConnected && sends(f)) f.form.requestSubmit();
  if (why !== 'blur' && f.isConnected && k.doc.activeElement === f) f.blur();   // (the pad's menu has the buttons again)
  if (k.opts.closed) k.opts.closed(why);
}
