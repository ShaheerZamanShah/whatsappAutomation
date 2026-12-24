// Finds what the assistant needs for one chat, so it reads the right few properties instead of the whole list.
import { TYPES, FEATURES, GROUPS, POSSESSION, group, money, price, size, sqft, forWhat, statusText } from '../public/property.js';
import { parse, search, misses, lexicon, describe, hasNeeds, meant, homes, spots, distance, around, read } from '../public/search.js';

const cut = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s\S*$/, '') + '…' : s; };
const both = p => { const f = sqft(p.size, p.unit); return !f ? '' : p.unit === 'kanal' ? `, the same as ${Math.round(p.size * 20 * 100) / 100} marla` : p.unit === 'sqft' || p.unit === 'sqyd' || p.unit === 'sqm' ? `, about ${Math.round(f / 225 * 10) / 10} marla` : ''; };

// What you chose not to share is also taken out of the free text, such as "Block C park" or "demand 8.75 crore".
const AMOUNT = /(?:(?:rs|pkr)\.?\s*)?\d[\d,.]*\s*(?:crores?|karor|cr|lakhs?|lacs?|million|thousand|hazar|k)\b|(?:rs|pkr)\.?\s*\d[\d,.]*/gi;
function open(t, p, s) {
  t = String(t ?? ''); if (s.sharePrice === false) t = t.replace(AMOUNT, '(ask the team)');
  if (s.shareBlock === false && p.block) t = t.replace(new RegExp(p.block.replace(/[.*+?^$\{}()|[\]\\]/g, '\\$&') + '(?![\\w-])\\s*', 'gi'), '');
  return t.trim();
}
// The few words under the first photo of a property.
export const caption = (p, s = {}) => [[size(p), TYPES[p.type].label.toLowerCase(), forWhat(p).toLowerCase()].filter(Boolean).join(' ').replace(/^./, c => c.toUpperCase()), [p.area, s.shareBlock !== false && p.block].filter(Boolean).join(', '), s.shareRef !== false && p.ref].filter(Boolean).join(' · ');
// Photos that went out one after the other are one line of the chat.
export const tidy = messages => messages.reduce((out, m) => {
  const meta = m.type === 'image' && m.who === 'assistant' && m.meta ? JSON.parse(m.meta) : null, last = out.at(-1); if (!meta?.photo) return out.push(m), out;
  if (last?.photos && last.ref === meta.refs[0]) last.photos++; else out.push({ ...m, type: 'text', text: '', photos: 1, ref: meta.refs[0] }); return out;
}, []);
// One line per property. Private notes are never part of it. sent: how many of its photos this person already has.
export function line(p, s = {}, sent = 0) {
  const place = [p.area, s.shareBlock !== false && p.block, p.city].filter(Boolean).join(', ');
  const facts = [p.beds && `${p.beds} bed`, p.baths && `${p.baths} bath`, p.floors && `${p.floors} ${p.floors === 1 ? 'floor' : 'floors'}`, p.floor && (p.floor === 'G' ? 'ground floor' : `floor ${p.floor}`), p.parking && `parking for ${p.parking}`, p.year && `built ${p.year}`, p.road && `${p.road} ft road`, p.possession && `possession: ${POSSESSION[p.possession].toLowerCase()}`].filter(Boolean).join(', ');
  return [p.ref, statusText(p), `${TYPES[p.type].label} ${forWhat(p).toLowerCase()}`, place, p.size ? size(p) + both(p) : 'size not known', s.sharePrice === false ? 'price: only the team tells it' : p.price ? price(p) : 'price not known', facts, p.features.map(f => FEATURES[f].label.toLowerCase()).join(', '), p.landmarks && 'near: ' + cut(open(p.landmarks, p, s), 160), cut(open([p.title, p.notes].filter(Boolean).join('. '), p, s), 260), s.photos > 0 && (p.photos?.length ? `photos: ${p.photos.length}${sent ? ' (they already have ' + (sent >= p.photos.length ? 'all' : sent) + ')' : ''}` : 'no photos')].filter(Boolean).join(' | ');
}

export function stock(list, prices = false) {
  const rows = new Map();
  for (const p of list) { const k = `${GROUPS[group(p.type)]} ${forWhat(p).toLowerCase()}`, r = rows.get(k) ?? rows.set(k, { n: 0, areas: new Map(), low: Infinity, high: 0 }).get(k); r.n++; if (p.area) r.areas.set(p.area, (r.areas.get(p.area) ?? 0) + 1); if (p.price) { r.low = Math.min(r.low, p.price); r.high = Math.max(r.high, p.price); } }
  return [...rows].sort((a, b) => b[1].n - a[1].n).map(([k, r]) => `${k}: ${r.n} (${[...r.areas].sort((a, b) => b[1] - a[1]).slice(0, 8).map(a => a[0]).join(', ')}${r.areas.size > 8 ? ' and more' : ''}${prices && r.high ? `, ${r.low === r.high ? money(r.low) : `${money(r.low)} to ${money(r.high)}`}` : ''})`);
}

// What the person wants, from everything they wrote: newer messages change older wishes.
export function wishes(messages, lex) {
  let want = {}; const start = messages.findLastIndex((m, i) => i && m.ts - messages[i - 1].ts > 14 * 864e5);
  for (const m of messages.slice(Math.max(0, start)).filter(m => m.who === 'customer' && m.text && m.type !== 'deleted').slice(-14)) {
    const n = parse(m.text, lex, { chat: true }); if (n.selling) continue;
    if (n.types && want.types && !n.types.some(t => want.types.some(x => group(x) === group(t)))) { const { places, cities, purpose, price } = want; want = { places, cities, purpose, price }; }
    if (n.purpose && want.purpose && n.purpose !== want.purpose) delete want.price;
    for (const k of ['purpose', 'types', 'price', 'size', 'unit', 'beds', 'baths', 'places', 'cities', 'possession', 'road', 'floor', 'floors', 'parking', 'order']) if (n[k]) want[k] = n[k];
    // A place that is only in one city says which city, and a new city leaves an old place behind.
    if (n.places && !n.cities) { const h = homes(n.places); if (h.length === 1) want.cities = h; else if (h.length && want.cities && !around(want.cities).some(c => h.includes(c))) delete want.cities; }
    if (n.cities && !n.places && want.places) { const h = homes(want.places); if (h.length && !around(n.cities).some(c => h.includes(c))) delete want.places; }
    if (n.features) want.features = [...new Set([...(want.features ?? []), ...n.features])]; if (n.either) want.either = n.either; if (n.without) want.without = n.without; if (n.words) want.words = n.words;
  }
  // A budget in crore can only mean buying, and one in thousands only renting.
  want.purpose ??= meant(want.price);
  return Object.fromEntries(Object.entries({ ...want, chat: true }).filter(([, v]) => v));
}

// Did they say enough to choose from? "ask": one question first. "mix": they want to see everything, or were asked already. "enough": show the best ones.
// The city and the kind of property always come first, each asked once at most, and never when it is already clear.
const ANYWHERE = /\banywhere\b(?! (in|near|around)\b)|\bany (city|area|place|location)\b|\bkahin bhi\b|\bkisi bhi (sh[ae]?h[ae]?r|jagah|area|ilaq\w*|city)\b|کہیں بھی|کسی بھی (شہر|جگہ|علاقے)/i, CITY = /\b(city|cities|sh[ae]?h[ae]?r|lahore|karachi|islamabad)\b|شہر|لاہور|کراچی|اسلام آباد/i, AREA = /\b(area|location|ilaq\w*)\b|علاق/i;
const THAT = /\b(this|that|the)\b[^.?!\n]{0,30}\b(house|home|flat|apartment|plot|portion|shop|office|farmhouse|penthouse)\b(?! (options|prices|files))|\b(ye|yeh|wo|woh|is|us)\b (\w+ ){0,4}(ghar|makan|flat|plot|dukan|portion)\b|(?<!\p{L})(یہ|وہ|اس|اُس)(?!\p{L})[^۔؟\n]{0,25}(گھر|مکان|فلیٹ|پلاٹ|دکان)/iu;
const ALL = /\b(show|send|give|share|tell|list|see|want)\b[^.?!\n]{0,25}\b(all|everything)\b|^\W*(all|everything|anything|any|both|whatever)\b(?! \w+ (in|for|near|under)\b)|\ball (of (them|it)|your|the|available|kinds?|types?|propert\w+|options|listings)\b|\b(anything|whatever|anywhere) (is fine|works|will do|is ok\w*)|doesn'?t matter|don'?t mind|no preference|\b(koi|kuch|jo) ?bhi\b|\b(saari|sari|saare|sare|tamam)\b|\bsab(?! ?se\b)[^.?!\n]{0,15}(dikh|bhej|bata)|(dikh|bhej|bata)\w*[^.?!\n]{0,10}\bsab\b|^\W*sab\W*$|سب(?! سے)|ساری|سارے|تمام|کوئی بھی|کچھ بھی|جو بھی/i;
const KIND = /\b(house|home|flat|apartment|plot|portion|shop|office|commercial|ghar|makan|dukan)s?\b|گھر|مکان|فلیٹ|اپارٹمنٹ|پلاٹ|دکان|دفتر/gi, MORE = /\b(area|budget|size|marla|kanal|phase|location|ilaq\w*|price range)\b|علاق|بجٹ|سائز/i;
const QUESTION = /[?؟]|\blet (us|me) know\b|\bbat(a|ay)(en|ein|yen|iye|ye| dein| dijiye)\b|بتائیں|بتا دیں/i, WISH = /\b(propert\w*|listings?|options|jai?dad)\b|پراپرٹی|جائیداد/i;
// "Hi" and nothing more. Then there is nothing to ask or to show yet.
const HELLO = /^[\s.!,?؟۔]*((hi+|hello+|hey+|salam|salaam|slam|aoa|a\.?o\.?a\.?|as+al[ao]+m[ -]?[ou]?[ -]?al[ae]i?ku?m|w[ao] ?al[ae]i?ku?m[ -]?(as+)?[ -]?sala+m|good (morning|afternoon|evening|day)|sir|madam|bhai|dear|there|ji|kaise hain( aap)?|how are you|السلام علیکم|سلام|ہیلو|جی)[\s.!,?؟۔]*)+$/i;
const metaOf = m => m.who !== 'customer' && m.meta ? JSON.parse(m.meta) : {};
export function step(messages, waiting, want, { fits, most, kinds, city, last, since = 0 }) {
  const text = waiting.map(m => m.text ?? '').join('\n'), said = ['places', 'size', 'price', 'beds', 'features', 'either', 'possession', 'order'].filter(k => want[k]).length;
  const start = messages.findLastIndex((m, i) => i && m.ts - messages[i - 1].ts > 14 * 864e5), past = messages.slice(Math.max(0, start)), all = ALL.test(text);
  const shown = past.some(m => metaOf(m).refs?.length), asked = past.filter(m => m.who !== 'customer' && m.ts >= since && QUESTION.test(m.text ?? '') && !metaOf(m).refs?.length).map(m => m.text), kindly = asked.some(q => new Set(q.toLowerCase().match(KIND)).size > 1);
  if (!fits || THAT.test(text) && fits <= 4) return { step: 'enough' };                          // nothing of this kind anywhere, or they mean a certain one
  const need = { city: city && !want.cities && !asked.some(q => CITY.test(q)) && !past.some(m => m.who === 'customer' && ANYWHERE.test(m.text ?? '')), kind: !want.types && kinds > 1 && !all && !kindly && !(shown && !last.places) };
  if (need.city || need.kind) return { step: 'ask', need };
  if (all && fits > most) return { step: 'mix' };
  if (fits <= most || (want.types ? said >= 1 || asked.some(q => CITY.test(q)) : said >= 3)) return { step: 'enough' };
  return { step: asked.some(q => want.types ? MORE.test(q) : 1) && (want.types || kindly) ? 'mix' : 'ask', need };          // the same question is never asked twice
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
  const ours = [...new Set(open.map(p => p.city).filter(Boolean))], known = named.find(p => p.city)?.city.toLowerCase();
  if (!want.cities && known && (!want.places || !homes(want.places).length || homes(want.places).includes(known))) want.cities = [known];          // they already talked about homes in this city
  // Nothing at all in the place they named: say so, and offer what is close to it. Only when they want that, the ones close by are shown.
  const odd = want.places ? '' : unknownPlace(messages.filter(m => m.who === 'customer').slice(-6), lex), strange = SOCIETY.test(odd) && odd;
  const away = beside(open, want, settings, ours, strange); if (away) { out.away = away; if (messages.some(m => metaOf(m).near === away.key)) { out.told = true; delete want.places; delete want.cities; } }
  const pool = out.told ? away.list : open, total = search(pool, want), said = describe(want).join(', ');
  // Not in the area they named, but near it, comes before what is far from it.
  if (want.places) { const from = want.places.flatMap(x => spots(x, want.cities ? around(want.cities) : undefined)); for (const c of total.close) { const m = c.miss.find(x => x.k === 'place'), d = m && distance(c.p, from); if (d != null) { c.w += d <= CLOSE ? d / CLOSE - 1.2 : 1; if (d <= CLOSE) m.text += ', close by'; } } total.close.sort((a, b) => a.w - b.w); }
  out.need = hasNeeds(want) ? said : '';
  const fit = out.need ? total.hits : pool, most = settings.perReply ?? 3, kinds = [...new Set(fit.map(p => GROUPS[group(p.type)].toLowerCase()))]; delete last.refs;
  // A question in the greeting only counts when their first wish answers it, such as "a house in Lahore".
  const needs = m => parse(m.text, lex, { chat: true }), wish = messages.find(m => m.who === 'customer' && m.text && (WISH.test(m.text) || hasNeeds(needs(m)))), since = wish && !needs(wish).cities ? wish.ts : 0;
  const wide = { ...want, places: undefined, cities: undefined }, any = away || !fit.length ? search(open, wide).hits : fit, first = step(messages, waiting, want, { fits: out.told ? fit.length : any.length, most, kinds: new Set(any.map(p => group(p.type))).size, city: ours.length > 0 && !out.told, last, since }); out.step = first.step;
  if (out.step === 'ask' && settings.vague === 'show') out.step = 'mix'; if (lookUp && !first.need?.city) out.step = 'enough';
  const hello = !out.need && !named.length && waiting.length > 0 && waiting.every(m => m.type === 'text' && HELLO.test(m.text ?? '')); if (hello) out.step = 'ask';
  out.cityFirst = out.step === 'ask' && !hello && !!first.need?.city && waiting.some(m => m.text && (WISH.test(m.text) || (n => n.types || n.size || n.price || n.purpose)(needs(m))));
  if (away && !out.told && (out.step !== 'ask' || !first.need?.city || away.guess)) { out.step = 'near'; out.near = away.key; out.names = away.areas; }
  if (out.step === 'ask' || out.step === 'near') out.found = fit.length;                    // nothing is listed yet, so nothing can be offered too early
  else if (out.step === 'mix') {                                   // the best of every kind in turn, the most common kinds first
    const rows = {}; for (const p of fit) (rows[group(p.type) + p.purpose] ??= []).push(p); const turn = Object.values(rows).sort((a, b) => b.length - a.length), mix = [];
    for (let i = 0; mix.length < 9 && turn.some(r => r[i]); i++) for (const r of turn) if (r[i] && mix.length < 9) mix.push({ p: r[i] });
    out.found = fit.length; add('A mix of them', mix);
  }
  else if (out.told) { out.found = fit.length; add(`${away.close ? 'Close to' : 'Instead of'} ${away.place}, the nearest first`, (fit.length ? fit : pool).slice().sort((a, b) => pool.indexOf(a) - pool.indexOf(b)).slice(0, 7).map(p => ({ p, miss: misses(p, want) }))); }
  else if (open.length <= 9) { out.all = true; add('All available properties', open.map(p => ({ p, miss: out.need ? total.close.find(c => c.p === p)?.miss : null }))); }
  else if (out.need) {
    out.found = total.hits.length;
    add(`Fit all of it (${total.hits.length}${total.hits.length > 7 ? ', the best 7 are here' : ''})`, total.hits.slice(0, 7).map(p => ({ p })));
    if (total.hits.length < 3) add(total.hits.length ? 'Close to it' : 'Closest', total.close.slice(0, 5 - total.hits.length).map(c => ({ p: c.p, miss: c.miss })));
    if (!lookUp && hasNeeds({ ...last, cities: undefined }) && describe(last).join() !== said) add('Fit the newest message on its own', search(open, last).hits.slice(0, 4).map(p => ({ p })));
  } else {
    const seen = {}; add('A few examples', open.filter(p => { const k = group(p.type) + p.purpose; return (seen[k] = (seen[k] ?? 0) + 1) <= 1; }).slice(0, 5).map(p => ({ p })));
  }
  out.shown = [...shown.values()]; out.open = open.length; out.total = list.length;
  // Until they have said which city, she isn't told where things are or what they cost, so she can't assume it or give it away.
  const head = [`On the full list now: ${open.length} available${!out.cityFirst && ours.length && ours.length < 5 ? ' in ' + ours.join(', ') : ''}${list.length - open.length ? `, ${list.length - open.length} under offer or sold` : ''}.${open.length ? ' ' + stock(open).map(x => out.cityFirst ? x.replace(/ \(.*\)$/, '') : x).join('; ') + '.' : ''}`];
  if (out.need) head.push(`${out.told ? `Searched only ${away.close ? 'close to' : 'outside'} ${away.place}` : 'Searched the full list'} for: ${out.need}.${out.all ? '' : out.found ? ` ${out.found} fit.` : ' Nothing fits all of it.'}`);
  if (out.told) head.push(`We have ${away.none}. They were told, and were offered ${away.close ? 'the ones close by' : 'the ones elsewhere'}, which are these.`);
  if (out.need && out.step !== 'enough' && out.step !== 'near' && !out.cityFirst && fit.length) head.push('Those are ' + stock(fit, settings.sharePrice !== false).join('; ') + '.');
  const sent = {}; for (const m of messages) if (m.photos) sent[m.ref] = (sent[m.ref] ?? 0) + m.photos;
  const pics = settings.photos > 0 && out.shown.some(p => p.photos?.length), visit = settings.invite !== false, offer = pics ? `if they would like to see photos of any of them${visit ? ' or arrange a visit' : ''}` : '';
  const names = [...new Set(any.map(p => GROUPS[group(p.type)].toLowerCase()))], both = new Set(any.map(p => p.purpose)).size > 1 && !want.purpose, noKind = !want.types && names.length > 1 && !ALL.test(waiting.map(m => m.text ?? '').join('\n'));
  const open2 = [first.need?.city && `which city${want.places || noKind ? '' : ' and area'} (such as Lahore, Karachi or Islamabad: ask, do not assume one)`, noKind && `which kind (${names.slice(0, 4).join(', ')})`, both && 'to buy or to rent', want.types && !want.places && !first.need?.city && 'which area', want.types && !want.price && !first.need?.city && 'the budget'].filter(Boolean);
  const NEXT = { ask: `ask first, offer nothing yet. Not said yet: ${open2.slice(0, noKind ? 3 : 2).join('; ')}. Ask for ${open2.length > 1 ? 'these together in one short question' : 'this in one short question'}`,
    near: away && `say plainly that we have ${away.none} right now${away.there}. Then say that${away.guess ? `, if they are looking in ${away.guess},` : ''} we do have ${away.list.length === 1 ? 'one' : 'some'} ${away.close ? 'close by, in' : away.where + ', such as'} ${away.areas.join(', ')}, and ask if they would like to see ${!want.types && away.kinds.length > 1 ? `those, and which kind (${away.kinds.join(', ')})` : away.list.length === 1 ? 'its details' : 'their details'}. Do not list them or give prices yet`, mix: `show a mix, at most ${Math.max(most, 6)}. Open with one line on what there is, then each property on a new line with at most two facts, and end on a new line by asking which one or which kind suits them${offer && ', and ' + offer}`, enough: `enough is known, answer straight away: a few words, the best ones (at most ${most}), then ask only ${offer || 'which one they like'}. Not the day or their name until they pick one` };
  if (odd && !strange) head.push(`If "${odd}" is an area they want: we have nothing there. Say so before anything else is offered.`);
  head.push(hello ? 'They only greet you: greet back and ask how you can help. Do not ask about a city, a kind or anything else yet.' : `If they want to see properties: ${NEXT[out.step]}.`);
  out.text = [...head, ...out.parts.flatMap(x => [`${x.title}:`, ...x.items.map(i => line(i.p, settings, sent[i.p.ref]) + (i.miss?.length ? ` | differs from what they want: ${i.miss.filter(m => settings.sharePrice !== false || m.k !== 'price').map(m => m.text).join(', ')}` : ''))])].join('\n');
  return out;
}

// "a house in Nova City": a place that nobody told us about, so nothing on the list is there.
const SOCIETY = /(?<!\b(good|nice|secure|safe|clean|quiet|peaceful|developed|posh|new|same|private|approved|other|big|small)) (city|town|society|colony|gardens?|villas?|enclave|avenue|homes)$/;
const unknownPlace = (list, lex) => { for (const x of list.toReversed()) { const t = (x.text ?? '').toLowerCase(), words = parse(t, lex, { chat: true }).words ?? []; for (const m of [...t.matchAll(/\b(?:in|at) ((?:[a-z]+ )?[a-z]+)/g), ...t.matchAll(/\b((?:[a-z]+ )?[a-z]+) (?:mein|main|mai|me)\b/g)]) if (m[1].split(' ').every(w => words.includes(w)) || words.includes(m[1].split(' ')[0]) && SOCIETY.test(m[1])) return m[1]; } return ''; };
// They named a place where nothing fits. What is there instead, how close is it, and what do we tell them?
const CLOSE = 8;           // kilometres between the middles of two areas
function beside(open, want, settings, ours, strange) {
  if (settings.closest === false || !want.places && !want.cities && !strange) return null;
  const kind = { types: want.types, purpose: want.purpose, chat: true }, where = { places: want.places, cities: want.cities, chat: true }, base = search(open, kind).hits;
  if (!base.length || !strange && (r => r.hits.length || r.close.some(c => c.miss.every(x => x.k === 'part')))(search(base, where))) return null;
  const from = want.places ? want.places.flatMap(x => spots(x, want.cities ? around(want.cities) : undefined)) : [], city = p => !want.cities || !p.city || around(want.cities).includes(p.city.toLowerCase());
  const rows = base.map(p => ({ p, km: distance(p, from) })), near = rows.filter(r => r.km !== null && r.km <= CLOSE), same = rows.filter(r => city(r.p)), pick = near.length ? near : same.length ? same : rows, rest = { ...want, places: undefined, cities: undefined };
  // Those that also suit the budget and the size come first, when there are any.
  const good = pick.filter(r => !misses(r.p, rest).length), other = r => want.places?.some(x => read(r.p.area ?? '').includes(x[0])) ? 0 : 1, list = (good.length ? good : pick).sort((a, b) => near.length || same.length && want.cities ? (a.km ?? 1e4) - (b.km ?? 1e4) : other(a) - other(b)), areas = [...new Set(list.map(r => r.p.area).filter(Boolean))].slice(0, 3);
  const place = [strange && strange.replace(/\b[a-z]/g, c => c.toUpperCase()), describe(where).join(', ')].filter(Boolean).join(', '), what = want.types ? describe({ types: want.types }).join().toLowerCase() : 'property', there = want.types && !strange ? stock(search(open, { ...where, purpose: want.purpose }).hits).map(x => x.replace(/: .*/, '').toLowerCase()) : [], name = want.cities ? describe({ cities: want.cities }).join() : '';
  // The city was not said, but what is close by is all in one: that one is offered, so they need not be asked first.
  const sides = [...new Set(near.map(r => r.p.city).filter(Boolean))], guess = !want.cities && sides.length === 1 ? sides[0] : '';
  return { key: `${strange ? read(strange).join(' ') : (want.places ?? []).map(x => x.join(' ')).join('+')}|${want.cities ? want.cities.join('+') : guess.toLowerCase()}`, guess, place, none: `no ${what}${want.purpose ? (want.purpose === 'rent' ? ' for rent' : ' for sale') : ''} in ${place}`, there: there.length ? ` (there we only have ${there.join(' and ')})` : '', close: near.length > 0, where: same.length && name ? 'in other parts of ' + name : ours.length && ours.length < 4 ? 'in ' + ours.join(' and ') : 'in other places', areas, kinds: [...new Set(list.map(r => GROUPS[group(r.p.type)].toLowerCase()))], list: list.map(r => r.p) };
}
// Did the reply really offer those areas? Then the next message is not told the same thing again.
// Homes, an area or a city named before they said which city they want. The AI then writes it again.
const TOWN = /\b(lahore|karachi|islamabad|rawalpindi)\b|لاہور|کراچی|اسلام آباد|راولپنڈی/i, WHICH = /\b(city|cities|sh[ae]?h[ae]?r)\b|شہر/i;
export const early = (o, areas) => o.action === 'answer' && (o.refs.length > 0 || !(WHICH.test(o.reply) && QUESTION.test(o.reply)) && (TOWN.test(o.reply) || offered(o.reply, areas))) ? 'If they want to see properties: they have not said which city, and the draft assumes one or already names a home or an area. Leave those out and ask which city they are looking in, together with what else is not said yet, in one short question. If they asked about something else, keep the draft.' : '';
export const offered = (reply, areas) => { const said = new Set(read(reply)); return areas.some(a => read(a).some(w => said.has(w) && w.length > 2)); };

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
