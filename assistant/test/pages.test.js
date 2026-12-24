import test from 'node:test';
import assert from 'node:assert/strict';
import { A, B, C, wait, until, setup } from './setup.js';
import { parse, search, lexicon, describe } from '../public/search.js';
import { pick, line } from '../lib/retrieve.js';
import { Importer, readPrice, readSize } from '../lib/importer.js';
import { Properties, clean } from '../lib/properties.js';
import { Store, DEFAULTS } from '../lib/store.js';
import { SAMPLES } from '../lib/samples.js';

const list = SAMPLES.map((p, i) => ({ ...clean(p), sample: true, id: i + 1, updated: i })), lex = lexicon(list), HOUR = 3600e3;
const finds = (q, o) => search(list.filter(p => p.status === 'available' || p.status === 'hold'), parse(q, lex, o)).hits.map(p => p.ref).sort();
const said = (text, o = {}) => ({ id: 'm' + Math.random(), who: 'customer', type: 'text', text, ts: Date.now(), ...o });
const handle = b => ({ ...DEFAULTS.handle, ...b });

test('search: the way people type it, in three languages', () => {
  for (const [q, want] of [
    ['10 marla house in bahria town under 4 crore', ['NQ-117']], ['1 kanal ghar dha corner ya park 9 crore tak', ['NQ-104']], ['corner plot dha', ['NQ-109']], ['furnished flat for rent gulberg', ['NQ-112']], ['nq104', ['NQ-104']], ['bharia town 10 marla', ['NQ-117']],
    ['ڈی ایچ اے فیز 6 میں ایک کنال کا گھر', ['NQ-104']], ['گلبرگ میں کرائے کا فلیٹ دو لاکھ تک', ['NQ-112']], ['house with basement and solar', ['NQ-104']], ['near expo centre', ['NQ-121']]
  ]) assert.deepEqual(finds(q), want, q);
});
test('search: a budget in crore means buying, one in thousands means renting', () => {
  assert.equal(parse('house under 5 crore', lex).purpose, 'sale'); assert.equal(parse('flat 80 thousand', lex).purpose, 'rent'); assert.equal(parse('house for rent 5 crore', lex).purpose, 'rent');
  const near = search(list, parse('10 marla house in DHA under 5 crore', lex)).close.map(c => c.p); assert.ok(near.length && near.every(p => p.purpose === 'sale'));
});
test('search: when nothing fits, the nearest ones say what is different', () => {
  const r = search(list, parse('sarhe teen crore tak 10 marla house bahria', lex)); assert.equal(r.hits.length, 0); assert.equal(r.close[0].p.ref, 'NQ-117'); assert.match(r.close[0].miss[0].text, /15 lakh over/);
  assert.deepEqual(describe(parse('corner or park facing plot in park view city', lex)), ['Plot', 'Park View City', 'Corner or park facing']);
});

test('what the AI is given: the matching properties, never your private notes, never hidden ones', () => {
  const all = list.map(p => p.ref === 'NQ-117' ? { ...p, private: 'Owner Asif 0300 9998887, lowest 3.40' } : p.ref === 'NQ-121' ? { ...p, status: 'hidden' } : p), out = pick(all, { messages: [said('10 marla ghar bahria town lahore mein, budget 4 crore')], settings: DEFAULTS });
  assert.match(out.text, /NQ-117 \| available \| House for sale \| Bahria Town/i); assert.doesNotMatch(out.text, /Asif|9998887|3\.40|NQ-121/);
  const quiet = line(all[0], { ...DEFAULTS, sharePrice: false, shareBlock: false }); assert.match(quiet, /only the team tells it/); assert.doesNotMatch(quiet, /crore|Block C/); assert.doesNotMatch(line({ ...all[0], notes: 'Demand Rs 8.75 crore, lift' }, { ...DEFAULTS, sharePrice: false }), /8\.75|crore/);
});
test('what the AI is given: earlier wishes stay, newer ones win, and a property that was talked about stays in view', () => {
  const chat = [said('DHA mein ghar chahiye 1 kanal'), said('We have NQ-104', { who: 'assistant', meta: JSON.stringify({ refs: ['NQ-104'] }) }), said('is ka road kitna hai?')], out = pick(list, { messages: chat, waiting: [chat[2]], settings: DEFAULTS });
  assert.match(out.text, /Talked about in this chat:\nNQ-104/); assert.match(out.need, /House/); assert.match(out.need, /1 kanal/);
  assert.match(pick(list, { messages: [...chat, said('ab plot dikhao 5 marla')], settings: DEFAULTS }).need, /Plot.*5 marla/);
});

test('the reply uses your property list, and shows which ones it was about', async t => {
  const x = await setup(t, { homes: true, answer: () => ({ reply: 'NQ-117 is Rs 3.65 crore.', refs: ['NQ-117', 'NQ-999'], questions: ['price', 'place'] }) });
  x.kapso.customer(A, '10 marla house in Bahria Town Lahore?'); await until(() => x.store.history(A).at(-1)?.who === 'assistant');
  assert.match(x.prompt(), /NQ-117[^\n]*Bahria Town[^\n]*3\.65 crore/); assert.deepEqual(JSON.parse(x.store.history(A).at(-1).meta).refs, ['NQ-117']);
});
test('a wrong price is never sent: it looks again, and if it is still wrong the customer gets a holding reply and you are told', async t => {
  let x = await setup(t, { homes: true, answer: (b, n) => ({ reply: n === 1 ? 'NQ-117 is Rs 2.95 crore.' : 'NQ-117 is Rs 3.65 crore.', refs: ['NQ-117'] }) });
  x.kapso.customer(A, 'NQ-117 price?'); await until(() => x.kapso.sent.length); assert.equal(x.kapso.sent[0].text, 'NQ-117 is Rs 3.65 crore.'); assert.equal(x.claude.calls.length, 2);
  x = await setup(t, { homes: true, answer: () => ({ language: 'English', reply: 'NQ-117 is Rs 2.95 crore.', refs: ['NQ-117'] }) });
  x.kapso.customer(A, 'NQ-117 price?'); await until(() => x.kapso.sent.length); await wait(200); assert.doesNotMatch(x.kapso.sent[0].text, /2\.95/); assert.ok(x.store.chat(A).needs);
});
test('a visit is never called confirmed before you confirm it', async t => {
  const x = await setup(t, { homes: true, answer: (b, n) => ({ language: 'Roman Urdu', request: 'Visit a property', details: 'NQ-104, Saturday, 3 pm, Ali', missing: [], action: 'handover', topic: 'request', reply: n === 1 ? 'Aap ka visit Saturday 3 baje confirm hai.' : 'Theek hai Ali, hamari team Saturday 3 baje ka visit confirm karegi.', refs: ['NQ-104'] }) });
  x.kapso.customer(A, 'NQ-104 Saturday 3 baje, Ali'); await until(() => x.kapso.sent.length); assert.match(x.kapso.sent[0].text, /team/); assert.match(x.store.chat(A).needs, /Visit a property: NQ-104/);
  assert.equal(x.store.chat(A).paused_until, 0, 'keeps chatting after a visit request');
});
test('“your visit is confirmed” slipped into a normal answer is corrected at once, without a second AI call', async t => {
  const x = await setup(t, { homes: true, answer: () => ({ language: 'Roman Urdu', reply: 'Ji, NQ-121 mein gas hai. Aap ka visit kal 3 baje confirm hai.', refs: ['NQ-121'] }) });
  x.kapso.customer(A, 'aur gas hai is mein?'); await until(() => x.kapso.sent.length); assert.equal(x.kapso.sent[0].text, 'Ji, NQ-121 mein gas hai. Aap ki request hamari team ke paas hai, woh confirm karegi.'); assert.equal(x.claude.calls.length, 1);
});
test('a name never comes with a guess at man or woman', async t => {
  const x = await setup(t, { answer: () => ({ language: 'Roman Urdu', reply: 'Shukriya Bilal sahab. Sara ji sahiba bhi aa sakti hain.' }) }); x.kapso.customer(A, 'Mera naam Bilal hai'); await until(() => x.kapso.sent.length); assert.equal(x.kapso.sent[0].text, 'Shukriya Bilal ji. Sara ji bhi aa sakti hain.');
});
test('something you have not written down: the customer hears you will check, and you are told what', async t => {
  const x = await setup(t, { homes: true, answer: () => ({ reply: 'It is available. We will check the distance to the mosque.', for_team: 'distance to the mosque from NQ-121', refs: ['NQ-121'] }) });
  x.kapso.customer(A, 'NQ-121 available? mosque?'); await until(() => x.store.chat(A)?.needs); assert.equal(x.store.chat(A).needs, 'They were told you will check: distance to the mosque from NQ-121'); assert.equal(x.store.chat(A).paused_until, 0);
});

test('after your quiet time, a customer who is still waiting gets an answer', async t => {
  const x = await setup(t); x.kapso.customer(A, 'Hi'); await until(() => x.kapso.sent.length === 1); x.kapso.owner(A, 'Hello'); await until(() => x.store.chat(A).paused_until);
  x.kapso.customer(A, 'Can I visit on Saturday?'); await until(() => x.store.history(A).length === 4); await wait(300); assert.equal(x.kapso.sent.length, 1);
  x.store.patchChat(A, { paused_until: Date.now() - 1 }); await until(() => x.kapso.sent.length === 2); assert.equal(x.store.chat(A).needs, null);
});
test('giving a chat back: “one minute, let me check” from you still leaves the question open', async t => {
  const x = await setup(t); x.kapso.customer(A, 'Hi'); await until(() => x.kapso.sent.length === 1); x.kapso.customer(A, 'Price of NQ-104?'); x.kapso.owner(A, 'One minute, let me check'); await until(() => x.store.chat(A).paused_until); await wait(200);
  assert.equal(x.kapso.sent.length, 1); assert.deepEqual(x.engine.act(A, 'resume'), { waiting: 1 }); await until(() => x.kapso.sent.length === 2);
});
test('switched on later: finds everyone without a reply and answers the ones you choose', async t => {
  const x = await setup(t, { settings: { mode: 'off' }, live: Date.now() });
  x.kapso.customer(A, 'Is the house available?', { ago: 3 * HOUR }); x.kapso.customer(B, 'Plot?', { ago: 2 * HOUR }); x.kapso.owner(B, 'Yes', { ago: HOUR }); x.kapso.customer(C, 'thanks', { ago: HOUR });
  assert.deepEqual((await x.engine.open('on')).map(c => c.id), [A]); x.store.saveSettings({ mode: 'on' }); assert.equal(await x.engine.catchUp([A]), 1);
  await until(() => x.kapso.sent.length); await wait(300); assert.deepEqual(x.kapso.sent.map(s => s.to), [A]);
});
test('writing from the page counts as your own reply', async t => {
  const x = await setup(t); x.kapso.customer(A, 'Hi'); await until(() => x.kapso.sent.length === 1); await x.engine.write(A, 'This is the owner'); assert.equal(x.kapso.sent[1].text, 'This is the owner');
  assert.equal(x.store.history(A).at(-1).who, 'you'); assert.ok(x.store.chat(A).paused_until > Date.now()); x.kapso.customer(A, 'ok when?'); await wait(500); assert.equal(x.kapso.sent.length, 2);
});
test('working hours: outside them messages wait, and are answered when the hours begin', async t => {
  const now = new Date(Date.now() + 5 * HOUR), day = now.getUTCDay(), other = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== day), x = await setup(t, { settings: { hours: { on: true, days: other, from: '00:00', to: '23:59', when: 'inside' } } });
  x.kapso.customer(A, 'Hello?'); await wait(600); assert.equal(x.kapso.sent.length, 0); assert.equal(x.store.waiting(A).length, 1);
  x.store.saveSettings({ hours: { on: true, days: other, from: '00:00', to: '23:59', when: 'outside' } }); await until(() => x.kapso.sent.length);
  const at = (h, d) => Date.UTC(2026, 11, 20 + d, h - 5); x.store.saveSettings({ hours: { on: true, days: [1, 2, 3, 4, 5, 6], from: '20:00', to: '02:00', when: 'inside' } });      // 20 December 2026 is a Sunday
  assert.deepEqual([x.engine.awake(at(21, 1)), x.engine.awake(at(25, 6)), x.engine.awake(at(21, 0)), x.engine.awake(at(12, 1))], [true, true, false, false]);
});
test('your choice for each case: tell me and keep chatting, or go quiet', async t => {
  for (const [way, quiet] of [['stay', false], ['quiet', true]]) { const x = await setup(t, { settings: { handle: handle({ discount: way }) }, answer: () => ({ action: 'handover', topic: 'discount', reply: 'Our team decides.', reason: 'Wants a discount' }) }); x.kapso.customer(A, 'discount?'); await until(() => x.store.chat(A)?.needs); assert.equal(x.store.chat(A).paused_until > Date.now(), quiet, way); }
});
test('the settings reach the AI: tone, length, language, rules that are on, hidden prices', async t => {
  const x = await setup(t, { homes: true, settings: { tone: 'respectful', length: 'short', language: 'Roman Urdu', sharePrice: false, rules: [{ text: 'Always ask how they found us', on: true }, { text: 'Never talk about cricket', on: false }] } });
  x.kapso.customer(A, '10 marla house in Bahria Town?'); await until(() => x.kapso.sent.length); const sys = x.claude.calls[0].system[0].text;
  assert.match(sys, /Roman Urdu/); assert.match(sys, /Always ask how they found us/); assert.doesNotMatch(sys, /cricket/); assert.doesNotMatch(x.prompt(), /3\.65 crore/);
});

const importer = (ai = {}) => { const store = new Store(':memory:'), properties = new Properties(store); return { properties, run: async o => { const i = new Importer({ properties, settings: () => store.settings, ai: () => ai, patient: f => f(), free: () => true, log: () => {} }); i.start(o); await until(() => i.view()?.state !== 'reading'); return i; } }; };
test('a list from a file: columns are understood, owners stay private, and the same property is not added twice', async () => {
  const csv = 'Ref,Type,Area,Block,Size,Demand,Beds,Owner,Contact\nAB-1,House,DHA Phase 5,C,10 marla,4.75 crore,4,Asif,0300 1234567\nAB-2,Plot,Bahria Orchard,G2,8 marla,92.5 lac,,Sara,0321 7654321\n', x = importer({ form: async () => ({ data: { columns: [] }, cost: 0 }) });
  let i = await x.run({ name: 'list.csv', data: Buffer.from(csv).toString('base64') }), d = i.drafts().drafts; assert.equal(d.length, 2);
  assert.deepEqual([d[0].p.type, d[0].p.price, d[0].p.size, d[0].p.block, d[1].p.type, d[1].p.price], ['house', 47500000, 10, d[0].p.block, 'plot', 9250000]); assert.match(d[0].p.private, /Asif[\s\S]*0300/); assert.doesNotMatch(JSON.stringify({ ...d[0].p, private: '' }), /Asif|0300/);
  assert.equal(i.save(d.map(a => ({ p: a.p }))).added, 2); i = await x.run({ name: 'list.csv', data: Buffer.from(csv).toString('base64') }); d = i.drafts().drafts; assert.ok(d.every(a => a.twin)); assert.equal(i.save(d.map(a => ({ p: a.p, id: a.twin }))).updated, 2); assert.equal(x.properties.all().length, 2);
});
test('a file that cannot be read says so', async () => { const i = await importer().run({ name: 'x.pdf', data: Buffer.from('not a pdf').toString('base64') }); assert.equal(i.view().state, 'failed'); assert.ok(i.view().error); });
test('prices and sizes in a list are read the way people write them', () => {
  for (const [t, n] of [['4.75 crore', 47500000], ['1 lakh 60 hazar', 160000], ['92.5 lac', 9250000], ['23,500,000', 23500000]]) assert.equal(readPrice(t)?.price ?? readPrice(t), n, t);
  assert.ok(readSize('10 marla'));
});
test('properties: references count on, doubles are refused, the made-up ones can be removed together', () => {
  const s = new Store(':memory:'), p = new Properties(s); for (const x of SAMPLES) p.save(x); const mine = p.save({ type: 'plot', area: 'DHA Phase 8', price: 13500000, size: 5 }); assert.equal(mine.ref, 'NQ-134');
  assert.throws(() => p.save({ ref: 'NQ-134', area: 'X' }), /already uses/); assert.throws(() => p.save({ type: 'plot' }), /area/); assert.equal(p.removeSamples(), SAMPLES.length); assert.deepEqual(p.all().map(x => x.ref), ['NQ-134']);
});
