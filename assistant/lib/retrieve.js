// Finds what the assistant needs for one chat, so it reads the right few properties instead of the whole list.
import { TYPES, FEATURES, GROUPS, POSSESSION, group, money, price, size, sqft, forWhat, statusText } from '../public/property.js';
import { parse, search, lexicon, describe, hasNeeds, meant } from '../public/search.js';

const cut = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s\S*$/, '') + '…' : s; };
const both = p => { const f = sqft(p.size, p.unit); return !f ? '' : p.unit === 'kanal' ? `, ${Math.round(p.size * 20 * 100) / 100} marla` : p.unit === 'sqft' || p.unit === 'sqyd' || p.unit === 'sqm' ? `, about ${Math.round(f / 225 * 10) / 10} marla` : ''; };

// What you chose not to share is also taken out of the free text, such as "Block C park" or "demand 8.75 crore".
const AMOUNT = /(?:(?:rs|pkr)\.?\s*)?\d[\d,.]*\s*(?:crores?|karor|cr|lakhs?|lacs?|million|thousand|hazar|k)\b|(?:rs|pkr)\.?\s*\d[\d,.]*/gi;
function open(t, p, s) {
  t = String(t ?? ''); if (s.sharePrice === false) t = t.replace(AMOUNT, '(ask the team)');
  if (s.shareBlock === false && p.block) t = t.replace(new RegExp(p.block.replace(/[.*+?^$\{}()|[\]\\]/g, '\\$&') + '(?![\\w-])\\s*', 'gi'), '');
  return t.trim();
}
// One line per property. Private notes are never part of it.
export function line(p, s = {}) {
  const place = [p.area, s.shareBlock !== false && p.block, p.city].filter(Boolean).join(', ');
  const facts = [p.beds && `${p.beds} bed`, p.baths && `${p.baths} bath`, p.floors && `${p.floors} ${p.floors === 1 ? 'floor' : 'floors'}`, p.floor && (p.floor === 'G' ? 'ground floor' : `floor ${p.floor}`), p.parking && `parking for ${p.parking}`, p.year && `built ${p.year}`, p.road && `${p.road} ft road`, p.possession && `possession: ${POSSESSION[p.possession].toLowerCase()}`].filter(Boolean).join(', ');
  return [p.ref, statusText(p), `${TYPES[p.type].label} ${forWhat(p).toLowerCase()}`, place, p.size ? size(p) + both(p) : 'size not known', s.sharePrice === false ? 'price: only the team tells it' : p.price ? price(p) : 'price not known', facts, p.features.map(f => FEATURES[f].label.toLowerCase()).join(', '), p.landmarks && 'near: ' + cut(open(p.landmarks, p, s), 160), cut(open([p.title, p.notes].filter(Boolean).join('. '), p, s), 260)].filter(Boolean).join(' | ');
}

export function stock(list) {
  const rows = new Map();
  for (const p of list) { const k = `${GROUPS[group(p.type)]} ${forWhat(p).toLowerCase()}`, r = rows.get(k) ?? rows.set(k, { n: 0, areas: new Map(), low: Infinity, high: 0 }).get(k); r.n++; if (p.area) r.areas.set(p.area, (r.areas.get(p.area) ?? 0) + 1); if (p.price) { r.low = Math.min(r.low, p.price); r.high = Math.max(r.high, p.price); } }
  return [...rows].sort((a, b) => b[1].n - a[1].n).map(([k, r]) => `${k}: ${r.n} (${[...r.areas].sort((a, b) => b[1] - a[1]).slice(0, 8).map(a => a[0]).join(', ')}${r.areas.size > 8 ? ' and more' : ''})`);
}

// What the person wants, from everything they wrote: newer messages change older wishes.
export function wishes(messages, lex) {
  let want = {}; const start = messages.findLastIndex((m, i) => i && m.ts - messages[i - 1].ts > 14 * 864e5);
  for (const m of messages.slice(Math.max(0, start)).filter(m => m.who === 'customer' && m.text && m.type !== 'deleted').slice(-14)) {
    const n = parse(m.text, lex, { chat: true }); if (n.selling) continue;
    if (n.types && want.types && !n.types.some(t => want.types.some(x => group(x) === group(t)))) { const { places, cities, purpose, price } = want; want = { places, cities, purpose, price }; }
    if (n.purpose && want.purpose && n.purpose !== want.purpose) delete want.price;
    for (const k of ['purpose', 'types', 'price', 'size', 'unit', 'beds', 'baths', 'places', 'cities', 'possession', 'road', 'floor', 'floors', 'parking', 'order']) if (n[k]) want[k] = n[k];
    if (n.features) want.features = [...new Set([...(want.features ?? []), ...n.features])]; if (n.either) want.either = n.either; if (n.without) want.without = n.without; if (n.words) want.words = n.words;
  }
  // A budget in crore can only mean buying, and one in thousands only renting.
  want.purpose ??= meant(want.price);
  return Object.fromEntries(Object.entries({ ...want, chat: true }).filter(([, v]) => v));
}

export function pick(all, { messages = [], waiting = [], lookUp = '', settings = {} }) {
  const list = all.filter(p => p.status !== 'hidden'), open = list.filter(p => p.status === 'available'), lex = lexicon(list), out = { shown: [], all: false, parts: [] };
  const shown = new Map(), add = (title, items) => { const fresh = items.filter(({ p }) => !shown.has(p.id)); if (!fresh.length) return; for (const { p } of fresh) shown.set(p.id, p); out.parts.push({ title, items: fresh }); };
  // Anything named in the chat by its reference stays in view, so "the second one" can be understood.
  const named = [], now = new Set(waiting.map(m => m.id));
  for (const m of messages.slice(-16).reverse()) { const refs = m.type === 'deleted' ? [] : [...(m.meta ? JSON.parse(m.meta).refs ?? [] : []), ...(parse(m.text ?? '', lex, { chat: true }).refs ?? [])]; for (const r of refs) { const p = list.find(x => x.ref.toUpperCase() === String(r).toUpperCase()); if (p && !named.includes(p)) named.push(p); } }
  add('Talked about in this chat', named.slice(0, 6).map(p => ({ p })));
  const want = lookUp ? { ...parse(lookUp, lex, { chat: true }) } : wishes(messages, lex), last = parse(waiting.map(m => m.text ?? '').join(' . '), lex, { chat: true });
  delete want.refs;
  const total = search(open, want), said = describe(want).join(', ');
  out.need = hasNeeds(want) ? said : '';
  if (open.length <= 9) { out.all = true; add('All available properties', open.map(p => ({ p, miss: out.need ? total.close.find(c => c.p === p)?.miss : null }))); }
  else if (out.need) {
    out.found = total.hits.length;
    add(`Fit all of it (${total.hits.length}${total.hits.length > 7 ? ', the best 7 are here' : ''})`, total.hits.slice(0, 7).map(p => ({ p })));
    if (total.hits.length < 3) add(total.hits.length ? 'Close to it' : 'Closest', total.close.slice(0, 5 - total.hits.length).map(c => ({ p: c.p, miss: c.miss })));
    delete last.refs;
    if (!lookUp && hasNeeds(last) && describe(last).join() !== said) add('Fit the newest message on its own', search(open, last).hits.slice(0, 4).map(p => ({ p })));
  } else {
    const seen = {}; add('A few examples', open.filter(p => { const k = group(p.type) + p.purpose; return (seen[k] = (seen[k] ?? 0) + 1) <= 1; }).slice(0, 5).map(p => ({ p })));
  }
  out.shown = [...shown.values()]; out.open = open.length; out.total = list.length;
  const head = [`On the full list now: ${open.length} available${list.length - open.length ? `, ${list.length - open.length} under offer or sold` : ''}.${open.length ? ' ' + stock(open).join('; ') + '.' : ''}`];
  if (out.need) head.push(`Searched the full list for: ${out.need}.${out.all ? '' : out.found ? ` ${out.found} fit.` : ' Nothing fits all of it.'}`);
  out.text = [...head, ...out.parts.flatMap(x => [`${x.title}:`, ...x.items.map(i => line(i.p, settings) + (i.miss?.length ? ` | differs from what they want: ${i.miss.filter(m => settings.sharePrice !== false || m.k !== 'price').map(m => m.text).join(', ')}` : ''))])].join('\n');
  return out;
}

/* ---------- business pages ---------- */
// Short pages are read in full. When they get long, only the parts that match the question are sent.
const SAME = [['time', 'timing', 'timings', 'hours', 'open', 'close', 'closed', 'waqt', 'khula', 'band', 'kab', 'office', 'daftar', 'sunday', 'friday', 'itwar'], ['commission', 'fee', 'fees', 'charges', 'charge', 'percent', 'service'], ['document', 'documents', 'papers', 'kaghaz', 'kaghzat', 'kaghzaat', 'cnic', 'nicop', 'registry', 'noc', 'file'], ['token', 'bayana', 'biyana', 'advance', 'booking', 'reserve'], ['transfer', 'ndc', 'registration', 'society'], ['visit', 'dekhna', 'dekh', 'see', 'show', 'viewing', 'appointment'], ['payment', 'pay', 'instalment', 'installment', 'qist', 'bank', 'loan', 'cash', 'overseas', 'abroad', 'remittance', 'roshan'], ['address', 'location', 'where', 'kahan', 'pata', 'office'], ['tax', 'taxes', 'fbr', 'filer'], ['sell', 'bechna', 'rent', 'owner', 'list']];
const tokens = t => (String(t).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
export function facts(pages, question, max) {
  const total = pages.reduce((n, p) => n + p.text.length, 0);
  if (total <= max) return { pages, extra: '' };
  const parts = pages.flatMap(p => p.text.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map((text, i) => ({ page: p.title, text: text.slice(0, 1500), i }))), q = new Set(tokens(question));
  for (const g of SAME) if (g.some(w => q.has(w))) g.forEach(w => q.add(w));
  const score = x => { const t = new Set(tokens(x.text)); let n = 0; for (const w of q) if (t.has(w)) n++; return n / Math.sqrt(t.size + 8); };
  let left = max; const best = parts.map(x => ({ ...x, s: score(x) + (x.i === 0 ? 0.02 : 0) })).sort((a, b) => b.s - a.s).filter(x => x.s > 0 && (left -= x.text.length) > 0);
  return { pages: [], extra: best.map(x => `[${x.page}] ${x.text}`).join('\n\n') };
}
export { money };
