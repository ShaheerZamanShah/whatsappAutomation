// Which city, which kind, and what is close by when there is nothing in the place they named.
import test from 'node:test';
import assert from 'node:assert/strict';
import { A, until, setup } from './setup.js';
import { pick, wishes, offered, early } from '../lib/retrieve.js';
import { parse, lexicon, homes, spots, distance } from '../public/search.js';
import { WHERE, SAME } from '../public/areas.js';
import { SAMPLES } from '../lib/samples.js';

const list = SAMPLES.map((p, i) => ({ ...p, id: i + 1, photos: [], updated: i })), lex = lexicon(list), S = { perReply: 3, vague: 'ask', photos: 4 };
// "@": her answer. "#": her answer that offered the areas close by.
const talk = (chat, settings = {}, all = list) => {
  let ts = Date.now() - 36e5, near = ''; const out = []; let r;
  for (const [i, x] of chat.entries()) { const mine = /^[@#]/.test(x); out.push({ id: 'm' + i, ts: ts += 6e4, type: 'text', who: mine ? 'assistant' : 'customer', text: x.replace(/^[@#]/, ''), meta: mine ? JSON.stringify(x[0] === '#' ? { near } : {}) : null }); if (!mine) { r = pick(all, { messages: [...out], waiting: [out.at(-1)], settings: { ...S, ...settings } }); near = r.near ?? near; } }
  return r;
};
const place = t => parse(t, lex, { chat: true }).places?.[0];

test('every area in the table is well written, close to its city, and the other names lead to one of them', () => {
  const middle = { lahore: [31.48, 74.33], karachi: [24.93, 67.1], islamabad: [33.65, 73.05], rawalpindi: [33.55, 73.0] };
  for (const [city, rows] of Object.entries(WHERE)) for (const row of rows.trim().split('\n')) { const m = row.match(/^\??[^:]+(?:: (.+))?$/); assert.ok(m, row); for (const p of m[1]?.split(' / ') ?? []) { const [a, b] = p.split(',').map(Number); assert.ok(Math.hypot(a - middle[city][0], b - middle[city][1]) < 0.45, city + ' ' + row); } }
  for (const [a, b] of Object.entries(SAME)) assert.ok(homes([b.split(' ')]).length, a + ' to ' + b);
});

test('the city is worked out from the area when only one city has it', () => {
  for (const [t, want] of [['Johar Town', 'lahore'], ['Clifton', 'karachi'], ['F-7', 'islamabad'], ['Gulberg III', 'lahore'], ['Gulberg Greens', 'islamabad'], ['Bahria Town Phase 8', 'rawalpindi'], ['DHA', 'lahore,karachi,islamabad'], ['Bahria Town', 'lahore,karachi,islamabad,rawalpindi']]) assert.equal(homes([place(t)]).join(), want, t);
  const w = (...x) => wishes(x.map((text, i) => ({ who: 'customer', type: 'text', ts: i, text })), lex);
  assert.deepEqual(w('house in johar town').cities, ['lahore']); assert.equal(w('house in DHA').cities, undefined); assert.equal(w('I live in Karachi and want a house').cities, undefined); assert.equal(w('house in Johar Town', 'karachi').places, undefined); assert.deepEqual(w('house in DHA phase 6', 'lahore').places, [['dha', 'phase_6']]);
});

test('distances are in kilometres, and nothing is guessed for a place that is not on the map', () => {
  const at = (area, to) => distance({ area, city: 'Lahore' }, spots(place(to), ['lahore']));
  assert.ok(at('DHA Phase 5', 'DHA Phase 1') < 3); assert.ok(at('Bahria Town', 'DHA Phase 1') > 20); assert.equal(at('Nova City', 'DHA Phase 1'), null); assert.equal(at('DHA Phase 5', 'Etihad Town'), null);
});

test('city and kind are asked first, together, and each only once', () => {
  const first = talk(['I want to see some properties']); assert.equal(first.step, 'ask'); assert.equal(first.parts.length, 0); assert.match(first.text, /which city \(.*; which kind .*Ask for these together in one short question/);
  const dha = talk(['house in DHA for sale']); assert.equal(dha.step, 'ask'); assert.match(dha.text, /Not said yet: which city \(/); assert.doesNotMatch(dha.text, /which kind/);
  assert.equal(talk(['house in Johar Town for sale']).step, 'enough', 'Johar Town is in Lahore'); assert.equal(talk(['house in DHA for sale', '@Which city is that in?', 'lahore']).step, 'enough');
  assert.notEqual(talk(['house in DHA for sale', '@Which city is that in?', 'under 9 crore']).step, 'ask', 'never the same question twice'); assert.notEqual(talk(['a house, any city is fine']).need, undefined); assert.doesNotMatch(talk(['a house, any city is fine']).text, /which city/);
  assert.match(talk(['lahore']).text, /which kind/); assert.doesNotMatch(talk(['house in lahore']).text, /which kind|which city/);
  assert.notEqual(talk(['I want to see some properties'], { vague: 'show' }).step, 'ask'); assert.doesNotMatch(talk(['any house?'], {}, list.map(p => ({ ...p, city: '' }))).text, /which city/, 'no city is filled in on the list');
});

test('she never assumes the city, or names a home, before they have said which city', async t => {
  const areas = list.map(p => p.area), o = (reply, refs = []) => !!early({ action: 'answer', reply, refs }, areas);
  for (const r of ['Yes, we have a house in Johar Town for Rs 4 crore. Would you like photos?', 'کیا آپ لاہور میں خریدنا چاہتے ہیں یا کرایہ پر؟', 'Would you like to buy or rent in Lahore?']) assert.equal(o(r), true, r);
  for (const r of ['Which city are you looking in, Lahore or Karachi?', 'Aap kis shehar mein dekh rahe hain?', 'آپ کس شہر میں دیکھ رہے ہیں؟', 'Yes, we do. Would you like to buy or rent?', 'Our commission is 1 percent.']) assert.equal(o(r), false, r);
  assert.equal(o('Which city? We have NQ-104.', ['NQ-104']), true);
  for (const [chat, want] of [[['do you have any houses?'], true], [['پراپرٹی چاہیے'], true], [['Hi'], false], [['What is your commission?'], false], [['aur gas hai is mein?'], false], [['10 marla under 3 crore'], true], [['a house in Lahore'], false], [['house in Johar Town'], false]]) assert.equal(!!talk(chat).cityFirst, want, chat.at(-1));
  const seen = talk(['do you have any houses?']).text; assert.match(seen, /Houses for sale: \d+/); assert.doesNotMatch(seen, /Johar Town|crore|available in/); assert.match(talk(['a house in Lahore']).text, /available in Lahore.*Johar Town/);
  assert.equal(talk(['ghar chahiye', '@Aap kis shehar mein dekh rahe hain?', 'ghar']).cityFirst, false);          // asked once is enough
  const x = await setup(t, { homes: true, answer: (b, n) => n === 1 ? { reply: 'Yes, we have houses in Johar Town. Would you like to see them?' } : { reply: 'Yes, we do. Which city are you looking in?' } });
  x.kapso.customer(A, 'do you have any houses?'); await until(() => x.kapso.sent.length); assert.equal(x.kapso.sent[0].text, 'Yes, we do. Which city are you looking in?'); assert.equal(x.claude.calls.length, 2);
});

test('a greeting gets a greeting, and a question in it does not count as asked', () => {
  for (const t of ['Hi', 'Assalam o alaikum', 'Hello, how are you?', 'السلام علیکم', 'AOA sir']) { const r = talk([t]); assert.match(r.text, /They only greet you/, t); assert.equal(r.parts.length, 0); assert.doesNotMatch(r.text, /ask first/); }
  assert.doesNotMatch(talk(['Hi, any house?']).text, /only greet/); assert.equal(talk(['Hi', '@Hello! Let us know which city, and a house or a plot.', 'I want to see some properties']).step, 'ask'); assert.doesNotMatch(talk(['Hi', '@Hello! Let us know which city, and a house or a plot.', 'house in Lahore']).text, /which city|which kind/);
});

test('nothing in the place they named: say so, offer the areas close by, and list them only after a yes', () => {
  const chat = ['house in DHA Phase 1 Lahore'], a = talk(chat); assert.equal(a.step, 'near'); assert.equal(a.parts.length, 0); assert.match(a.text, /no house in DHA Phase 1, Lahore right now.*close by, in DHA Phase [46]/); assert.doesNotMatch(a.text, /NQ-\d/);
  const b = talk([...chat, '#We have no house in Phase 1, but some close by in Phase 4 and 6. Would you like to see their details?', 'yes']); assert.equal(b.step, 'enough'); assert.match(b.text, /They were told.*close by/); const houses = b.shown.filter(p => p.type === 'house'); assert.ok(houses.length >= 1); assert.match(houses[0].area, /DHA Phase/); assert.ok(b.shown.every(p => p.area !== 'Bahria Town'), 'far away ones are not called close');
  const c = talk(['house in Karachi']); assert.equal(c.step, 'near'); assert.match(c.text, /no house in Karachi right now.*some in Lahore/); assert.doesNotMatch(c.text, /close by, in/);
  assert.match(talk(['houses in Nova City Lahore']).text, /no house in Nova City, Lahore/); assert.notEqual(talk(chat, { closest: false }).step, 'near');
  const g = talk(['Do you have any properties in DHA Phase 1?']); assert.equal(g.step, 'near'); assert.match(g.text, /no property in DHA Phase 1 right now.*if they are looking in Lahore, we do have some close by/); const told = '#Nothing there right now. In Lahore we have some close by in Phase 4 and 6. See those?';
  assert.match(talk(['Do you have any properties in DHA Phase 1?', told, 'Lahore, a house to buy']).text, /They were told[^\n]*close by/); const far = talk(['Do you have any properties in DHA Phase 1?', told, 'no, in Karachi']); assert.equal(far.step, 'near'); assert.match(far.text, /DHA Phase 1, Karachi right now.*some in Lahore, such as DHA Phase/);
  assert.match(talk(['house in DHA Phase 7 Lahore']).text, /there we only have plots for sale/); assert.equal(talk(['لاہور ڈی ایچ اے فیز 1 میں گھر چاہیے']).step, 'near'); assert.equal(talk(['DHA phase 1 lahore mein ghar hai?']).step, 'near');
  const d = talk(['house in Johar Town Phase 2']); assert.notEqual(d.step, 'near'); assert.match(d.text, /Johar Town.*which phase or part is not given/);
});

test('a new place after the offer is a new search, not the old offer', () => {
  const r = talk(['house in DHA Phase 1 Lahore', '#We have none there, but some close by in Phase 4 and 6. See them?', 'no, what about Bahria Town Lahore']); assert.equal(r.step, 'enough'); assert.ok(r.shown.some(p => p.area === 'Bahria Town')); assert.doesNotMatch(r.text, /They were told/);
});

test('in a real chat: the offer is remembered only when she really made it', async t => {
  const said = ['One moment.', 'We have no house in DHA Phase 1 right now, but we do have some close by in DHA Phase 6. Would you like to see their details?', 'NQ-104 is a 1 kanal house in DHA Phase 6.'], x = await setup(t, { homes: true, answer: (b, n) => ({ reply: said[Math.min(n, 3) - 1], refs: n > 2 ? ['NQ-104'] : [] }) });
  for (const [i, m] of ['house in DHA Phase 1 Lahore', 'are you there?', 'yes please'].entries()) { x.kapso.customer(A, m); await until(() => x.kapso.sent.length === i + 1); await until(() => !x.store.waiting(A).length); }
  const near = x.store.history(A).filter(m => m.who === 'assistant').map(m => Boolean(JSON.parse(m.meta).near)); assert.deepEqual(near, [false, true, false]); assert.match(x.prompt(), /We have no house in DHA Phase 1, Lahore\. They were told/); assert.match(x.prompt(), /Close to DHA Phase 1, Lahore, the nearest first:\nNQ-/);
  assert.equal(offered('We have some in Phase 6.', ['DHA Phase 6']), true); assert.equal(offered('One moment.', ['DHA Phase 6']), false);
});
