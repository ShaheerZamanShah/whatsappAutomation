// Page 1: every property, a search that understands plain words, and adding by hand or from a file.
import { st, h, api, toast, run, icon, ask, drawer, seg, chips, field, pick, many, me, ago } from './ui.js';
import { TYPES, GROUPS, FEATURES, STATUS, POSSESSION, UNITS, group, isHome, isPlot, sqft, money, price, size, place, near, title, forWhat, facts, missing, statusText } from './property.js';
import { parse, search, lexicon, describe, moneyIn, hasNeeds } from './search.js';
import { plan } from './plan.js';
import { src, photoBox, gallery } from './photos.js';

const NONE = { tab: 'all', purpose: '', areas: [], price: null, size: null, beds: [], baths: 0, features: [], possession: '', status: 'open', sort: 'new' };
let list = [], next = '', stamp = -1, q = '', f = { ...NONE }, picked = null, review = null;       // kept while you visit another page
const lex = () => lexicon(list);
const reads = (t, sale = true) => { const m = moneyIn(t); if (m.length) return Math.round(m[0]); const n = Number(String(t).replace(/,/g, '')); return !n ? null : n >= 1000 ? n : sale ? n * 1e7 : n * 1e3; };        // "2.5" means crore when buying, "90" thousand when renting

export async function load(force) { if (force || stamp !== st.S.props.at || list.length !== st.S.props.n) { const r = await api('properties'); list = r.list; next = r.next; stamp = st.S.props.at; } return list; }
export const find = ref => list.find(p => p.ref.toUpperCase() === String(ref).toUpperCase());

/* ---------- one line in the list ---------- */
export function line(p, { onclick, extra, miss, before } = {}) {
  const tag = p.status !== 'available' && h('span.tag.' + p.status, {}, statusText(p)), lacks = !miss && missing(p), some = facts(p).slice(0, 5);
  return h('div.prop' + (p.status === 'done' || p.status === 'hidden' ? '.off' : ''), {}, before, h('button.go', { type: 'button', onclick, 'aria-label': `${title(p)}, ${near(p)}, ${price(p)}` }, p.photos?.length ? h('img.plan.photo', { src: src(p.photos[0], true), alt: '', loading: 'lazy' }) : plan(p),
    h('span.what', {}, h('b', {}, title(p)), h('span', {}, place(p) || 'Location not given'), h('small', {}, some.join('  ·  '), miss?.length ? h('em', {}, (some.length ? '  ·  ' : '') + 'But ' + miss.map(m => m.text).join(', ')) : lacks?.length ? h('em', {}, (some.length ? '  ·  ' : '') + lacks.join(' and ').replace(/^./, c => c.toUpperCase()) + ' not filled in') : null)),
    h('span.cost', {}, h('b', {}, p.price ? money(p.price) : 'No price'), h('span', {}, p.purpose === 'rent' ? 'a month' : 'For sale'), h('small', {}, tag, p.ref))), extra);
}

/* ---------- looking at one property ---------- */
const cell = (k, v) => v && h('div', {}, h('dt', {}, k), h('dd', {}, v));
export const words = p => [`*${title(p)} ${forWhat(p).toLowerCase()}*`, place(p), p.price && price(p), [p.beds && `${p.beds} bed`, p.baths && `${p.baths} bath`, p.floors && many(p.floors, 'floor'), p.parking && `parking for ${p.parking}`, p.road && `${p.road} ft road`].filter(Boolean).join(', '), p.features.map(x => FEATURES[x].label).join(', '), p.landmarks && 'Near ' + p.landmarks, p.notes, 'Ref ' + p.ref].filter(Boolean).join('\n');
export function openProperty(p, changed = async () => {}) {
  const u = p.size && p.unit !== 'marla' ? `${size(p)} (${Number((sqft(p.size, p.unit) / 225).toFixed(1))} marla)` : size(p), by = {};
  for (const k of p.features) (by[FEATURES[k].set] ??= []).push(FEATURES[k].label);
  drawer(title(p), close => {
    const status = pick([['available', 'Available'], ['hold', 'Under offer'], ['done', p.purpose === 'rent' ? 'Rented' : 'Sold'], ['hidden', 'Hidden from customers']], p.status, v => run(async () => { p = await api('properties', { id: p.id, p: { ...p, status: v } }); await changed(); toast(v === 'available' ? `${me()} offers it to customers.` : `${me()} no longer offers it.`); })(), { 'aria-label': 'Status' });
    const lacks = missing(p);
    return [h('div.hero', {}, p.photos.length ? gallery(p.photos, title(p)) : plan(p, true), h('button.round', { type: 'button', onclick: close, 'aria-label': 'Close' }, icon('x'))), h('div.pad', {},
      h('p.ref', {}, `${p.ref} · ${forWhat(p)}`), h('h2', {}, title(p)), h('p.at', {}, place(p)), h('p.big', {}, price(p)),
      h('div.row.todo', {}, h('div.grow', {}, status), h('button.btn', { type: 'button', onclick: run(async () => { await navigator.clipboard.writeText(words(p)); toast('Copied. Paste it into any chat.'); }) }, icon('copy'), 'Copy details'), h('button.btn.pri', { type: 'button', onclick: () => { close(true); editProperty(p, changed); } }, 'Edit')),
      !p.photos.length && h('button.btn', { type: 'button', onclick: () => { close(true); editProperty(p, changed, { photos: true }); } }, icon('plus'), 'Add photos'),
      lacks.length > 0 && h('p.note', {}, `Customers usually ask about the ${lacks.join(' and the ')}. Add it so ${me()} can answer.`),
      h('dl.facts', {}, cell('Size', u), cell('Bedrooms', p.beds), cell('Bathrooms', p.baths), cell('Floors', p.floors), cell('On floor', p.floor === 'G' ? 'Ground' : p.floor), cell('Parking', p.parking && many(p.parking, 'car')), cell('Road', p.road && p.road + ' ft wide'), cell('Possession', POSSESSION[p.possession]), cell('Built', p.year)),
      Object.entries(by).map(([k, v]) => h('div.part', {}, h('h3', {}, k), h('p', {}, v.join(', ')))), p.landmarks && h('div.part', {}, h('h3', {}, 'Nearby'), h('p', {}, p.landmarks)), p.notes && h('div.part', {}, h('h3', {}, 'Details'), h('p.pre', {}, p.notes)),
      p.private && h('div.part.mine', {}, h('h3', {}, icon('lock'), 'Only you see this'), h('p.pre', {}, p.private)),
      h('p.foot', {}, `Changed ${ago(st.S.now - p.updated)}${ago(st.S.now - p.updated) === 'just now' ? '' : ' ago'}`, h('button.txt.red', { type: 'button', onclick: run(async () => { if (!await ask('Delete this property?', [`${p.ref}, ${title(p)}, will be removed from your list. This can’t be undone. If it is sold, choose “Sold” instead, so ${me()} can still tell people about it.`], 'Delete', true)) return; await api('properties/remove', { ids: [p.id] }); close(true); await changed(); toast('Property deleted.'); }) }, 'Delete')))];
  });
}

/* ---------- adding and editing ---------- */
const MAIN = { houses: 'house', apartments: 'flat', plots: 'plot', commercial: 'shop' }, SAY = { houses: 'House', apartments: 'Apartment', plots: 'Plot', commercial: 'Commercial' };
export function editProperty(p = {}, done = async () => {}, { draft, photos } = {}) {
  const v = { type: 'house', purpose: 'sale', status: 'available', unit: 'marla', features: [], city: list.find(x => x.city)?.city ?? 'Lahore', ...p }, shots = photoBox(p.photos); let was = '', made = null;
  const inp = (k, o = {}) => h('input.inp', { value: v[k] ?? '', oninput: e => v[k] = e.target.value, autocomplete: 'off', ...o }), num = (k, o) => inp(k, { inputmode: 'numeric', ...o }), names = k => [...new Set(list.map(x => x[k]).filter(Boolean))].sort();
  const many1 = v.price >= 1e7 ? 1e7 : v.price >= 1e5 ? 1e5 : v.price ? (v.price >= 1e3 && v.price % 1e3 === 0 ? 1e3 : 1) : v.purpose === 'rent' ? 1e3 : 1e7;
  const amount = h('input.inp', { inputmode: 'decimal', value: v.price ? Number((v.price / many1).toFixed(5)) : '', placeholder: '2.35', autocomplete: 'off' }), per = pick([[1e7, 'crore'], [1e5, 'lakh'], [1e3, 'thousand'], [1, 'rupees']], many1, null, { 'aria-label': 'Crore or lakh' }), heard = h('small.heard', { role: 'status' });
  const cost = () => { const t = amount.value.trim(), m = /[a-z\u0600-\u06ff]/i.test(t) ? moneyIn(t)[0] : null, n = m ?? Number(t.replace(/,/g, '')) * per.value; v.price = n > 0 ? Math.round(n) : null; heard.textContent = !t ? 'Leave empty if the price is not fixed yet.' : v.price ? `${money(v.price)}${v.purpose === 'rent' ? ' a month' : ''} (${v.price.toLocaleString('en-US')} rupees)` : 'Type a number, such as 2.35.'; };
  amount.oninput = cost; per.onchange = cost;
  const kinds = h('div'), rooms = h('div.grid4'), feats = h('div.feats'), sub = h('div');
  const shape = () => {
    const g = group(v.type);
    sub.replaceChildren(chips(Object.entries(TYPES).filter(([, t]) => t.group === g).map(([k, t]) => [k, t.label]), [v.type], a => { v.type = a[0] ?? v.type; shape(); }, true));
    rooms.replaceChildren(...[!isPlot(v.type) && field('Bedrooms', num('beds')), !isPlot(v.type) && field('Bathrooms', num('baths')), !isPlot(v.type) && g !== 'apartments' && field('Floors', num('floors')), g === 'apartments' && field('Which floor', inp('floor', { placeholder: 'G, 3, 7' })), !isPlot(v.type) && field('Parking, cars', num('parking')), field('Road width, ft', num('road')), !isPlot(v.type) && field('Year built', num('year')), field('Possession', pick([['', 'Not said'], ...Object.entries(POSSESSION)], v.possession ?? '', x => v.possession = x))].filter(Boolean));
    const sets = {}; for (const [k, x] of Object.entries(FEATURES)) if (x.for.includes(g)) (sets[x.set] ??= []).push([k, x.label]);
    feats.replaceChildren(...Object.entries(sets).map(([name, o]) => h('div.fset', {}, h('span', {}, name), chips(o, v.features, on => { const mine = new Set(o.map(a => a[0])); v.features = [...v.features.filter(k => !mine.has(k)), ...on]; }))));
  };
  const err = h('p.err', { role: 'alert' }), look = () => JSON.stringify(v) + shots.key(), area = (k, rows, o) => h('textarea.inp.ta', { rows, value: v[k] ?? '', oninput: e => v[k] = e.target.value, ...o });
  const lists = ['area', 'block', 'city'].map(k => h('datalist', { id: 'dl-' + k }, names(k).map(x => h('option', { value: x }))));
  drawer(p.id ? 'Edit property' : 'Add a property', close => {
    const save = h('button.btn.pri', {}, draft ? 'Use these details' : p.id ? 'Save changes' : 'Add property');
    kinds.append(seg('Type', Object.entries(SAY), group(v.type), g => { v.type = MAIN[g]; if (g === 'plots' && !p.id && !v.size) v.unit = 'marla'; shape(); }, '.full')); shape(); cost(); was = look();
    return [h('header.dh', {}, h('h2', {}, p.id ? `Edit ${p.ref}` : draft ? 'Check this property' : 'Add a property'), h('button.round', { type: 'button', onclick: close, 'aria-label': 'Close' }, icon('x'))),
      h('form.pad.form', { onsubmit: async e => {
        e.preventDefault(); err.textContent = ''; save.disabled = true;
        try { if (draft) { await done({ ...v, size: Number(String(v.size ?? '').replace(/,/g, '')) || null }); close(true); } else { if (shots.busy()) throw new Error('One moment, the photos are still being read.'); const r = made = await api('properties', { id: p.id ?? made?.id, p: { ...v, sample: undefined } }); await shots.save(r.id); close(true); await done(r); toast(p.id ? 'Saved.' : `${r.ref} is on your list. ${me()} can offer it now.`); } } catch (x) { err.textContent = x.message; err.scrollIntoView({ block: 'nearest' }); }
        save.disabled = false;
      } }, lists,
        !draft && shots.node,
        h('section', {}, kinds, sub, seg('Sale or rent', [['sale', 'For sale'], ['rent', 'For rent']], v.purpose, x => { v.purpose = x; if (!amount.value) per.value = x === 'rent' ? 1e3 : 1e7; cost(); })),
        h('section', {}, h('h3', {}, 'Where is it?'), h('div.grid2', {}, field('Society or area', inp('area', { list: 'dl-area', placeholder: 'DHA Phase 6' })), field('Block, sector or street', inp('block', { list: 'dl-block', placeholder: 'Block C' })), field('City', inp('city', { list: 'dl-city' })), field('Landmarks nearby', inp('landmarks', { placeholder: 'Park, school, mosque, main road' })))),
        h('section', {}, h('h3', {}, 'Price and size'), h('div.grid2', {}, h('div.fld', {}, h('label', { for: (amount.id = 'amt') }, 'Price'), h('div.join', {}, amount, per), heard), h('div.fld', {}, h('label', { for: 'sz' }, 'Size'), h('div.join', {}, inp('size', { id: 'sz', inputmode: 'decimal', placeholder: '10' }), pick(Object.entries(UNITS), v.unit, x => v.unit = x, { 'aria-label': 'Unit' })))), rooms),
        h('section', {}, h('h3', {}, 'What does it have?'), feats),
        h('section', {}, field('More details for customers', area('notes', 3, { placeholder: 'Anything a buyer would like to know' })), field('Private notes', area('private', 2, { placeholder: 'Owner’s name and number, commission, lowest price' }), `Only you see this. ${me()} is never shown it.`),
          h('div.grid2', {}, field('Reference', inp('ref', { placeholder: draft ? 'Given when you save' : next })), field('Status', pick(Object.entries(STATUS), v.status, x => v.status = x)))),
        err, h('div.stick', {}, save, h('button.btn', { type: 'button', onclick: close }, 'Cancel')))];
  }, { wide: true, guard: async () => look() === was || ask('Close without saving?', ['Your changes to this property will be lost.'], 'Close without saving', true) });
  if (photos) shots.open();
}

/* ---------- from a file ---------- */
const base64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('This file could not be opened.')); r.readAsDataURL(file); });
export async function sendFile(file) {
  if (file.size > 20e6) throw new Error('This file is too big. The limit is 20 MB.');
  review = null; await api('import', { name: file.name, data: await base64(file) });
}
export function uploadBox(changed) {
  const text = h('textarea.inp.ta', { rows: 6, 'aria-label': 'Text to read', placeholder: 'DHA Phase 6, 1 kanal house, 5 bed, corner, 8.75 crore…' }), err = h('p.err', { role: 'alert' });
  drawer('Add from a file', close => {
    const go = fn => async () => { err.textContent = ''; try { await fn(); close(true); await changed(); } catch (x) { err.textContent = x.message; } };
    const file = h('input', { type: 'file', id: 'file', accept: '.xlsx,.csv,.tsv,.docx,.pdf,.txt,.png,.jpg,.jpeg,.webp', onchange: e => e.target.files[0] && go(() => sendFile(e.target.files[0]))() });
    const drop = h('label.drop', { for: 'file' }, icon('file', 'ic xl'), h('b', {}, 'Choose a file, or drop it here'), h('span', {}, 'Excel, CSV, Word, PDF, text, or a clear photo or screenshot of a list'), file);
    for (const e of ['dragenter', 'dragover']) drop.addEventListener(e, x => { x.preventDefault(); drop.classList.add('on'); }); drop.addEventListener('dragleave', () => drop.classList.remove('on')); drop.addEventListener('drop', x => { x.preventDefault(); x.stopPropagation(); drop.classList.remove('on'); const one = x.dataTransfer.files[0]; if (one) go(() => sendFile(one))(); });
    return [h('header.dh', {}, h('h2', {}, 'Add many at once'), h('button.round', { type: 'button', onclick: close, 'aria-label': 'Close' }, icon('x'))),
      h('div.pad.form', {}, drop, h('section', {}, h('h3', {}, 'Or paste text'), h('p.hint', {}, 'A WhatsApp message, an advert or your notes. English, Roman Urdu or Urdu.'), text, h('button.btn.pri', { type: 'button', onclick: () => text.value.trim() ? go(() => { review = null; return api('import', { text: text.value }); })() : text.focus() }, 'Make listings')), err,
        h('p.hint', {}, 'The AI reads it and makes one listing for each property. You check them before anything is saved. Owners’ names and phone numbers go into your private notes.'))];
  });
}

/* ---------- the page ---------- */
export function properties(ref) {
  const box = h('input', { type: 'search', id: 'q', value: q, placeholder: 'Try “10 marla corner house in DHA under 5 crore”', autocomplete: 'off', spellcheck: 'false', dir: 'auto', 'aria-label': 'Search your properties' });
  const heard = h('div.heardrow'), tabs = h('div.cats', { role: 'group', 'aria-label': 'Type of property' }), pills = h('div.pills'), out = h('div'), job = h('div'), sample = h('div'), select = h('div'), root = h('div.wrap');
  const changed = async () => { st.S = await api('state'); await load(true); paint(); };
  const show = p => openProperty(p, changed);
  box.oninput = () => { q = box.value; if (parse(q, lex()).types) f.tab = 'all'; results(); };

  const needs = () => {
    const a = q.trim() ? parse(q, lex()) : {}, b = {}; if (f.purpose) b.purpose = f.purpose; if (f.price) b.price = f.price; if (f.beds.length) b.beds = f.beds.map(n => n === 6 ? { min: 6 } : { min: n, max: n }); if (f.baths) b.baths = [{ min: f.baths }]; if (f.features.length) b.features = f.features; if (f.possession) b.possession = f.possession;
    if (f.size) b.size = [{ ...(f.size.min && { min: sqft(f.size.min, f.size.unit) * 0.985 }), ...(f.size.max && { max: sqft(f.size.max, f.size.unit) * 1.015 }) }];
    return [a, b];
  };
  const inStatus = (p, a) => a.refs || a.status ? true : f.status === 'all' ? true : f.status === 'open' ? p.status === 'available' || p.status === 'hold' : p.status === f.status;
  const active = () => ['purpose', 'price', 'size', 'possession', 'baths'].filter(k => f[k]).length + ['areas', 'beds', 'features'].filter(k => f[k].length).length + (f.status !== 'open' ? 1 : 0);

  /* filters */
  const pill = (label, value, clear, fill) => {
    const d = h('details.pill' + (value ? '.on' : ''), {}, h('summary', {}, value || label, icon('down')), h('div.pop', {}));
    d.addEventListener('toggle', () => { if (!d.open) return; for (const o of pills.querySelectorAll('details[open]')) if (o !== d) o.open = false; const p = d.lastChild; p.replaceChildren(...[fill(d)].flat(9).filter(Boolean), h('div.row.end', {}, value && h('button.btn.s', { type: 'button', onclick: () => { clear(); refresh(); } }, 'Clear'), h('button.btn.s.pri', { type: 'button', onclick: () => { d.open = false; } }, 'Done'))); p.classList.toggle('flipx', d.getBoundingClientRect().left + p.offsetWidth > innerWidth - 12); p.querySelector('input')?.focus(); });
    return d;
  };
  const span = (r, show) => r.min && r.max ? (r.min === r.max ? show(r.min) : `${show(r.min)} to ${show(r.max)}`) : r.max ? `Up to ${show(r.max)}` : `${show(r.min)} or more`, short = v => money(v).replace('Rs ', '');
  const range = (now, showText, read, change, quick, unit) => {
    const a = h('input.inp', { value: now?.min ? showText(now.min) : '', 'aria-label': 'From', placeholder: 'From' }), b = h('input.inp', { value: now?.max ? showText(now.max) : '', 'aria-label': 'To', placeholder: 'To' });
    const set = () => { const lo = read(a.value), hi = read(b.value); change(lo || hi ? { ...(lo && { min: Math.min(lo, hi || lo) }), ...(hi && { max: Math.max(hi, lo || hi) }) } : null); results(); }; a.onchange = b.onchange = set;
    for (const i of [a, b]) i.onkeydown = e => { if (e.key === 'Enter') { set(); e.target.closest('details').open = false; } };
    return [h('div.pair', {}, a, h('span', {}, 'to'), b, unit), h('div.chips', {}, quick.map(([t, lo, hi]) => h('button.chip', { type: 'button', onclick: () => { a.value = lo ? showText(lo) : ''; b.value = hi ? showText(hi) : ''; set(); } }, t)))];
  };
  function filters() {
    const open = pills.querySelector('details[open]') && [...pills.children].indexOf(pills.querySelector('details[open]')), rent = f.purpose === 'rent', areas = {};
    for (const p of list) if (p.area && inStatus(p, {})) areas[p.area] = (areas[p.area] ?? 0) + 1;
    pills.replaceChildren(...[
      seg('Sale or rent', [['', 'Any'], ['sale', 'For sale'], ['rent', 'For rent']], f.purpose, v => { f.purpose = v; f.price = null; refresh(); }),
      pill('Location', f.areas.length ? f.areas.length === 1 ? f.areas[0] : `${f.areas.length} places` : '', () => f.areas = [], () => { const c = chips(Object.entries(areas).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([a, n]) => [a, `${a} (${n})`]), f.areas, v => { f.areas = v; results(); }), i = h('input.inp', { placeholder: 'Find a place', 'aria-label': 'Find a place', oninput: () => { for (const b of c.children) b.hidden = !b.textContent.toLowerCase().includes(i.value.toLowerCase()); } }); return Object.keys(areas).length ? [Object.keys(areas).length > 8 && i, c] : h('p', {}, 'No locations yet.'); }),
      pill('Price', f.price ? span(f.price, short) : '', () => f.price = null, () => range(f.price, short, t => reads(t, !rent), v => f.price = v, rent ? [['Up to 50 thousand', 0, 5e4], ['50 thousand to 1 lakh', 5e4, 1e5], ['1 to 2 lakh', 1e5, 2e5], ['2 lakh or more', 2e5, 0]] : [['Up to 1 crore', 0, 1e7], ['1 to 3 crore', 1e7, 3e7], ['3 to 6 crore', 3e7, 6e7], ['6 to 10 crore', 6e7, 1e8], ['10 crore or more', 1e8, 0]])),
      pill('Size', f.size ? `${span(f.size, String)} ${UNITS[f.size.unit]}` : '', () => f.size = null, () => { let unit = f.size?.unit ?? 'marla'; const u = pick(Object.entries(UNITS), unit, v => { unit = v; if (f.size) { f.size.unit = v; results(); } }, { 'aria-label': 'Unit' }); return [...range(f.size, String, t => Number(String(t).replace(/,/g, '')) || null, v => f.size = v && { ...v, unit }, [], u), h('div.chips', {}, [[3, 'marla'], [5, 'marla'], [7, 'marla'], [8, 'marla'], [10, 'marla'], [1, 'kanal'], [2, 'kanal'], [4, 'kanal']].map(([n, w]) => h('button.chip', { type: 'button', onclick: () => { f.size = { min: n, max: n, unit: w }; refresh(); } }, `${n} ${w}`)))]; }),
      f.tab !== 'plots' && pill('Bedrooms', f.beds.length ? f.beds.map(n => n === 6 ? '6+' : n).join(', ') + ' bed' : '', () => f.beds = [], () => chips([1, 2, 3, 4, 5, 6].map(n => [n, n === 6 ? '6 or more' : String(n)]), f.beds, v => { f.beds = v.sort(); results(); })),
      pill('More', [f.features.length && many(f.features.length, 'feature'), f.baths && `${f.baths}+ bath`, f.possession && 'Possession', f.status !== 'open' && { all: 'Every status', hold: 'Under offer', done: 'Sold', hidden: 'Hidden', available: 'Available' }[f.status]].filter(Boolean).join(', '), () => Object.assign(f, { features: [], possession: '', status: 'open', baths: 0 }), () => {
        const sets = {}; for (const [k, x] of Object.entries(FEATURES)) if (f.tab === 'all' || x.for.includes(f.tab)) (sets[x.set] ??= []).push([k, x.label]);
        return h('div.more', {}, h('div.fset', {}, h('span', {}, 'Status'), chips([['open', 'On the market'], ['hold', 'Under offer'], ['done', 'Sold or rented'], ['hidden', 'Hidden'], ['all', 'Everything']], [f.status], v => { f.status = v[0] ?? 'open'; results(); }, true)), h('div.fset', {}, h('span', {}, 'Possession'), chips(Object.entries(POSSESSION), f.possession ? [f.possession] : [], v => { f.possession = v[0] ?? ''; results(); }, true)), f.tab !== 'plots' && h('div.fset', {}, h('span', {}, 'Bathrooms'), chips([2, 3, 4, 5].map(n => [n, n + ' or more']), f.baths ? [f.baths] : [], v => { f.baths = v[0] ?? 0; results(); }, true)), Object.entries(sets).map(([n, o]) => h('div.fset', {}, h('span', {}, n), chips(o, f.features, on => { const mine = new Set(o.map(a => a[0])); f.features = [...f.features.filter(k => !mine.has(k)), ...on]; results(); }))));
      }),
      active() > 0 && h('button.txt', { type: 'button', onclick: () => { f = { ...NONE, tab: f.tab, sort: f.sort }; refresh(); } }, 'Clear filters')].filter(Boolean));
    if (open) pills.children[open].open = true;
  }
  pills.addEventListener('toggle', e => { if (!e.target.open && e.target.matches?.('.pill')) filters(); }, true);

  /* results */
  function results() {
    const [a, b] = needs(), all = list.filter(p => inStatus(p, a) && (!f.areas.length || f.areas.includes(p.area))), r = search(all, [a, b], f.sort === 'new' ? undefined : f.sort), n = { all: r.hits.length };
    for (const p of r.hits) n[group(p.type)] = (n[group(p.type)] ?? 0) + 1;
    const mine = p => f.tab === 'all' || group(p.type) === f.tab, hits = r.hits.filter(mine), close = r.close.filter(c => mine(c.p)).slice(0, hits.length ? 4 : 6), asked = hasNeeds(a) || active() > (f.areas.length ? 1 : 0);
    tabs.replaceChildren(...[['all', 'All'], ...Object.entries(GROUPS)].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(f.tab === k), onclick: () => { f.tab = k; refresh(); } }, t, h('i', {}, n[k] ?? 0))));
    const said = q.trim() ? describe(a) : []; heard.replaceChildren(...(said.length ? [h('span', {}, 'Looking for'), ...said.map(t => h('span.said', {}, t))] : q.trim() ? [h('span', {}, 'Showing everything. Add a size, place, price or number of rooms.')] : []));
    const row = (p, miss) => line(p, { miss, onclick: () => picked ? toggle(p.id) : show(p), before: picked && h('input.box', { type: 'checkbox', checked: picked.has(p.id), 'aria-label': 'Select ' + p.ref, onchange: () => toggle(p.id) }) });
    const sort = pick([['new', 'Newest first'], ['cheap', 'Lowest price'], ['dear', 'Highest price'], ['small', 'Smallest'], ['big', 'Largest']], f.sort, v => { f.sort = v; results(); }, { 'aria-label': 'Sort by' });
    const head = h('div.count', {}, h('h2', {}, hits.length ? many(hits.length, 'property', 'properties') : asked ? 'Nothing fits all of that' : 'Nothing here yet'), hits.length > 1 && h('button.txt', { type: 'button', onclick: () => { picked = picked ? null : new Set(); results(); } }, picked ? 'Stop selecting' : 'Select'), hits.length > 1 && sort);
    out.replaceChildren(...(!list.length ? [empty()] : [head, hits.length > 0 && h('div.props', {}, hits.slice(0, 300).map(p => row(p))), hits.length > 300 && h('p.hint', {}, `The first 300 are shown. Add a filter to see the rest.`),
      close.length > 0 && asked && hits.length < 4 && h('div', {}, h('h2.close', {}, hits.length ? 'Close to it' : 'These come closest'), h('div.props.near', {}, close.map(c => row(c.p, c.miss)))),
      !hits.length && !(close.length && asked) && h('p.none', {}, f.tab !== 'all' && r.hits.length ? `${many(r.hits.length, 'property fits', 'properties fit')} in other types.` : asked ? 'Try fewer words, or clear a filter.' : 'Nothing in this group yet.')].filter(Boolean)));
    bulk();
  }
  const toggle = id => { if (picked.has(id)) picked.delete(id); else picked.add(id); const y = root.parentElement?.scrollTop; results(); if (root.parentElement) root.parentElement.scrollTop = y; };
  function bulk() {
    const ids = picked && [...picked].filter(id => list.some(p => p.id === id)); if (!ids?.length) return select.replaceChildren();
    const mark = (status, t) => h('button.btn.s', { type: 'button', onclick: run(async () => { await api('properties/status', { ids, status }); picked = null; await changed(); toast(`${many(ids.length, 'property', 'properties')} marked as ${t}.`); }) }, t.replace(/^./, c => c.toUpperCase()));
    select.replaceChildren(h('div.bulk', {}, h('b', {}, `${ids.length} selected`), mark('available', 'available'), mark('done', 'sold'), mark('hidden', 'hidden'), h('button.btn.s.red', { type: 'button', onclick: run(async () => { if (!await ask(`Delete ${many(ids.length, 'property', 'properties')}?`, ['They will be removed from your list. This can’t be undone.'], 'Delete', true)) return; await api('properties/remove', { ids }); picked = null; await changed(); toast('Deleted.'); }) }, 'Delete')));
  }
  const empty = () => h('div.empty', {}, h('div.trio', {}, plan({ type: 'plot', size: 10, unit: 'marla', features: ['corner'], ref: 'a' }), plan({ type: 'house', size: 1, unit: 'kanal', floors: 2, features: ['park', 'solar'], ref: 'b' }), plan({ type: 'flat', size: 1200, unit: 'sqft', features: [], floor: '5', ref: 'c' })), h('h2', {}, 'Add your first properties'), h('p', {}, `Upload the list you already have, or add one by hand. ${me()} answers customers from this page.`), h('div.row', { style: 'justify-content:center' }, h('button.btn.pri', { type: 'button', onclick: () => uploadBox(changed) }, icon('up'), 'Upload a list'), h('button.btn', { type: 'button', onclick: () => editProperty({}, changed) }, icon('plus'), 'Add one by hand')));

  /* the import: progress, then a list to check */
  let jobKey = '';
  async function importing() {
    const j = st.S.import, k = JSON.stringify(j ?? null) + !!review; if (k === jobKey) return; jobKey = k;
    const stop = h('button.btn.s', { type: 'button', onclick: run(async () => { await api('import/cancel', {}); review = null; await changed(); }) }, j?.state === 'reading' ? 'Cancel' : 'Dismiss');
    job.replaceChildren(...(!j ? [] : j.state === 'reading' ? [h('div.job', {}, h('div.grow', {}, h('b', {}, `${j.step}…`), h('span', {}, `${j.name}${j.found ? ` · ${j.found} found so far` : ''}`), h('progress', { max: j.total, value: j.done || null })), stop)]
      : j.state === 'failed' ? [h('div.job.bad', {}, h('div.grow', {}, h('b', {}, 'That could not be read'), h('span', {}, `${j.name}: ${j.error}`)), stop)]
        : [h('div.job.ok', {}, h('div.grow', {}, h('b', {}, `${many(j.found, 'property', 'properties')} found`), h('span', {}, j.name)), h('button.btn.s.pri', { type: 'button', onclick: run(async () => { await startReview(); }) }, 'Check and add'), stop)]));
    if (j?.state === 'done' && !review) await startReview();
  }
  async function startReview() {
    const r = await api('import'); if (!r.drafts?.length) return;
    review = { ...r, drafts: r.drafts.map(d => ({ ...d, on: true, mode: d.twin ? 'update' : 'add' })) }; paint();
  }
  function reviewing() {
    const on = review.drafts.filter(d => d.on && d.mode !== 'skip'), flagged = review.drafts.filter(d => d.check.length).length, go = h('button.btn.pri', { type: 'button', disabled: !on.length, onclick: run(async () => {
      go.disabled = true; const r = await api('import/save', { items: on.map(d => ({ p: d.p, id: d.mode === 'update' ? d.twin : null })) }).finally(() => go.disabled = false);
      if (r.errors.length && !(r.added + r.updated)) throw new Error(r.errors[0]); review = null; f = { ...NONE }; q = ''; box.value = ''; await changed(); toast([r.added && `${many(r.added, 'property', 'properties')} added`, r.updated && `${r.updated} updated`, r.errors.length && `${r.errors.length} could not be saved: ${r.errors[0]}`].filter(Boolean).join(', ') + '.');
    }) }, `Add ${many(on.length, 'property', 'properties')}`);
    return [h('header.head', {}, h('div.grow', {}, h('h1', {}, 'Check before adding'), h('p', {}, `${many(review.drafts.length, 'listing')} made from ${review.name}. ${flagged ? `${flagged} ${flagged === 1 ? 'has' : 'have'} something to check, shown in amber. ` : ''}Open one to change it.`)), h('button.btn', { type: 'button', onclick: run(async () => { if (!await ask('Throw these listings away?', ['Nothing from this file will be added.'], 'Throw away', true)) return; await api('import/cancel', {}); review = null; await changed(); }) }, 'Throw away')),
      review.notes?.map(n => h('p.note', {}, n)),
      h('div.props', {}, review.drafts.map(d => { const old = d.twin && list.find(p => p.id === d.twin); return line({ ...d.p, ref: d.p.ref || 'New' }, { miss: d.check.length ? d.check.map(text => ({ text })) : [], onclick: () => editProperty(d.p, async v => { d.p = { ...d.p, ...v }; d.check = []; paint(); }, { draft: true }),
        before: h('input.box', { type: 'checkbox', checked: d.on, 'aria-label': 'Add this one', onchange: e => { d.on = e.target.checked; paint(); } }), extra: old && h('div.dup', {}, h('span', {}, `Already on your list as ${old.ref}`), pick([['update', 'Update it'], ['add', 'Add as another one'], ['skip', 'Leave it out']], d.mode, v => { d.mode = v; paint(); }, { 'aria-label': 'What to do' })) }); })),
      h('div.stick.wide', {}, go, h('span', {}, `${review.drafts.length - on.length ? `${review.drafts.length - on.length} left out` : `${me()} can offer them right after`}`))];
  }

  const refresh = () => { filters(); results(); };
  function paint() {
    if (review) { const y = root.parentElement?.scrollTop ?? 0; root.replaceChildren(...reviewing().flat(9).filter(Boolean)); root.classList.add('checking'); if (root.parentElement) root.parentElement.scrollTop = y; return; }
    root.classList.remove('checking'); const n = st.S.props.sample;
    sample.replaceChildren(...(n ? [h('div.banner', {}, h('p', {}, h('b', {}, n === list.length ? 'These properties are made up.' : `${n} of your properties are made up.`), ` They are there so you can try everything. ${st.S.settings.mode === 'on' ? `${me()} is answering real customers from them, so replace them soon.` : 'Remove them when your own are in.'}`), h('button.btn.s', { type: 'button', onclick: run(async () => { if (!await ask('Remove the made-up properties?', [`${n} samples will be deleted. Properties you added yourself stay.`], 'Remove samples', true)) return; await api('properties/samples', {}); await changed(); toast('Samples removed.'); }) }, 'Remove samples'))] : []));
    if (!root.contains(box)) root.replaceChildren(h('header.head.find', {}, h('h1.sr', {}, 'Properties'), h('label.search', { for: 'q' }, icon('search'), box), h('div.acts', {}, h('button.btn', { type: 'button', onclick: () => uploadBox(changed) }, icon('up'), 'Upload a list'), h('button.btn.pri', { type: 'button', onclick: () => editProperty({}, changed) }, icon('plus'), 'Add property'))), heard, job, sample, h('div.tools', {}, tabs, pills), out, select);
    refresh();
  }
  const away = e => { if (!e.target.closest?.('.pill')) for (const d of pills.querySelectorAll('details[open]')) d.open = false; };
  document.addEventListener('mousedown', away);
  const scroller = h('div.scroll', { ondragover: e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); scroller.classList.add('dropping'); } }, ondragleave: e => { if (!scroller.contains(e.relatedTarget)) scroller.classList.remove('dropping'); }, ondrop: run(async e => { scroller.classList.remove('dropping'); const one = e.dataTransfer.files[0]; if (one) { await sendFile(one); st.S = await api('state'); await importing(); } }) }, root);
  let shown = false;
  return { nodes: [scroller], leave: () => document.removeEventListener('mousedown', away), async update() {
    const before = stamp; await load(); if (!shown || before !== stamp) { shown = true; paint(); if (ref) { const p = find(ref); ref = null; if (p) show(p); else toast('That property is no longer on your list.'); } } await importing();
  } };
}
