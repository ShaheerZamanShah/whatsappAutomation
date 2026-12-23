// Small building blocks shared by the three pages.
export const $ = s => document.querySelector(s);
export const st = { S: null, page: 'properties', lost: false };          // S is the latest news from the program

// Text is always added as text, never as HTML, so nothing a customer types can run on this page.
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(k => k != null && k !== false && k !== '')); return e;
}
const HERE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export async function api(path, body) {
  let r;
  try { r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'X-Assistant': '1', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); }
  catch { throw new Error(HERE ? 'The assistant is not running. Open “Start assistant” again.' : 'No connection to the assistant. Trying again…'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { status: r.status });
  return d;
}
let timer;
export const toast = t => { const e = $('#toast'); (document.querySelector('dialog[open]:last-of-type') ?? document.body).append(e); e.textContent = t; clearTimeout(timer); timer = setTimeout(() => e.textContent = '', 4600); };
export const run = fn => async e => { e?.preventDefault?.(); try { await fn(e); } catch (x) { toast(x.message); } };
export const link = (href, t) => h('a', { href, target: '_blank', rel: 'noreferrer' }, t);
export const many = (n, one, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
export const clock = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const day = ts => new Date(ts).toDateString() === new Date().toDateString() ? clock(ts) : new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
export const ago = ms => ms < 60e3 ? 'just now' : ms < 3600e3 ? many(Math.round(ms / 60e3), 'minute') : ms < 86400e3 ? many(Math.round(ms / 3600e3), 'hour') : many(Math.round(ms / 86400e3), 'day');
export const urdu = t => /[؀-ۿ]/.test(t);
const KIND = { audio: 'Voice note', image: 'Photo', video: 'Video', document: 'Document', sticker: 'Sticker', location: 'Location', contacts: 'Contact card', order: 'Order', template: 'Template message', unsupported: 'Message this page cannot show' };
export const body = m => m.type === 'deleted' ? 'Deleted message' : KIND[m.type] ? KIND[m.type] + (m.text ? ': ' + m.text : '') : m.text ?? '';
export const nice = p => p ? '+' + String(p).replace(/^92(\d{3})(\d+)$/, '92 $1 $2') : 'Number hidden';
export const who = c => c.name || nice(c.phone);
export const me = () => st.S.settings.assistantName;

const ICONS = {
  search: '<circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 4 4"/>', plus: '<path d="M10 4v12M4 10h12"/>', up: '<path d="M10 13V4M6.5 7.2 10 3.7l3.5 3.5M4 13.5V16h12v-2.5"/>', x: '<path d="m5 5 10 10M15 5 5 15"/>', down: '<path d="m6 8 4 4 4-4"/>', back: '<path d="m11.5 5-5 5 5 5"/>',
  lock: '<rect x="4.5" y="9" width="11" height="7.5" rx="2"/><path d="M7 9V6.8a3 3 0 0 1 6 0V9"/>', send: '<path d="M3.5 10 16.5 4l-4 12.5-3-5z"/><path d="m9.500 11.500 7-7.500"/>', home: '<path d="M3.500 9 10 3.800 16.500 9v7.200h-13z"/><path d="M8 16.200v-4.500h4v4.500"/>', chat: '<path d="M3.500 4.500h13v9h-7l-3.500 3v-3H3.500z"/>', dial: '<path d="M4 6h7M15 6h1M4 14h1M9 14h7"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/>', check: '<path d="m4.500 10.500 3.500 3.500 7.500-8"/>', copy: '<rect x="7" y="7" width="9" height="9.500" rx="2"/><path d="M13 7V5.500a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2h1"/>', file: '<path d="M5 3h6.500L15 6.500V17H5z"/><path d="M8 10h4M8 13h4"/>'
};
// Only fixed drawings from this program go through here, never text from outside.
export function draw(markup) { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; }
export const icon = (k, cls = 'ic') => draw(`<svg class="${cls}" viewBox="0 0 20 20" aria-hidden="true">${ICONS[k]}</svg>`);

export function ask(title, lines, yes, danger, extra) {
  return new Promise(done => {
    const d = h('dialog.box', { 'aria-label': title }, h('h2', {}, title), lines.filter(Boolean).map(l => l instanceof Node ? l : h('p', {}, l)), extra,
      h('div.row.end', {}, h('button.btn', { onclick: () => d.close('') }, 'Cancel'), h(danger ? 'button.btn.red' : 'button.btn.pri', { onclick: () => d.close('yes') }, yes)));
    d.addEventListener('close', () => { done(d.returnValue === 'yes'); keep(d); }); document.body.append(d); d.showModal();
  });
}
function keep(d) { document.body.append($('#toast')); d.remove(); }
// A panel that slides in from the right. guard: return false to stay open.
export function drawer(label, fill, { wide, guard = () => true, onclose } = {}) {
  const d = h('dialog.drawer' + (wide ? '.wide' : ''), { 'aria-label': label }), close = async force => { if (force === true || await guard()) d.close(); };
  d.addEventListener('cancel', e => { e.preventDefault(); close(); }); let down; d.addEventListener('mousedown', e => down = e.target === d); d.addEventListener('click', e => { if (e.target === d && down) close(); });
  d.addEventListener('close', () => { keep(d); onclose?.(); }); d.append(...[fill(close)].flat(9).filter(Boolean)); document.body.append(d); d.showModal(); return { d, close, set: f => d.replaceChildren(...[f(close)].flat(9).filter(Boolean)) };
}

// Pick one of a few.
export function seg(label, options, value, pick, cls = '') {
  const box = h('div.seg' + cls, { role: 'group', 'aria-label': label });
  const set = v => { value = v; for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  box.append(...options.map(([v, t]) => h('button', { type: 'button', 'data-v': v, onclick: () => { if (String(value) === String(v)) return; set(v); pick?.(v); } }, t))); set(value); box.set = set; box.get = () => value; return box;
}
// On or off.
export function flip(label, on, pick, hint) {
  const b = h('button.flip', { type: 'button', role: 'switch', 'aria-checked': String(!!on), onclick: () => { on = !on; b.setAttribute('aria-checked', String(on)); pick(on); } }, h('span', {}, h('b', {}, label), hint && h('small', {}, hint)), h('i', {})); return b;
}
// A row of small buttons, any number of them on.
export function chips(options, chosen, change, one) {
  const set = new Set(chosen), box = h('div.chips');
  box.append(...options.map(([v, t]) => h('button.chip', { type: 'button', 'aria-pressed': String(set.has(v)), onclick: e => { const had = set.has(v); if (one) { set.clear(); for (const b of box.children) b.setAttribute('aria-pressed', 'false'); } if (had) set.delete(v); else set.add(v); e.currentTarget.setAttribute('aria-pressed', String(!had)); change?.([...set]); } }, t)));
  box.get = () => [...set]; return box;
}
export const field = (label, el, hint, cls = '') => { el.id ||= 'f' + Math.random().toString(36).slice(2, 8); return h('div.fld' + cls, {}, h('label', { for: el.id }, label), el, hint && h('small', {}, hint)); };
export const pick = (options, value, change, o = {}) => { const s = h('select.inp', { ...o, onchange: () => change?.(s.value) }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))); return s; };
