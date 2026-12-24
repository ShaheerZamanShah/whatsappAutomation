// Photos: keeping them, choosing them and sending them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { A, wait, until, setup } from './setup.js';
import { noPhotos, withPhotos, systemPrompt } from '../lib/ai.js';
import { line, tidy, caption, pick } from '../lib/retrieve.js';
import { Properties } from '../lib/properties.js';
import { Store, DEFAULTS } from '../lib/store.js';
import { SAMPLES } from '../lib/samples.js';

const JPG = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]).toString('base64');
const give = (properties, ref, n) => { const { id } = properties.byRef(ref); return Array.from({ length: n }, () => properties.addPhoto(id, JPG, JPG).id); };
const sent = x => x.kapso.sent.map(s => s.photo ? `[${s.photo}]${s.text}` : s.text);

test('photos are kept with the property, in your order, and leave with it', () => {
  const s = new Store(':memory:'), p = new Properties(s); for (const x of SAMPLES) p.save(x); const [a, b, c] = give(p, 'NQ-104', 3), id = p.byRef('NQ-104').id;
  assert.deepEqual(p.byRef('NQ-104').photos, [a, b, c]); p.save({ ...p.byRef('NQ-104'), price: 1e8 }, id); assert.deepEqual(p.byRef('NQ-104').photos, [a, b, c], 'an edit keeps them');
  p.keepPhotos(id, [c, a, 'other']); assert.deepEqual(p.byRef('NQ-104').photos, [c, a]); assert.equal(p.photo(b), undefined); assert.equal(p.photo(c, true).data[0], 0xFF);
  assert.throws(() => p.addPhoto(id, Buffer.from('<svg>').toString('base64'), JPG), /could not be read/); assert.throws(() => p.addPhoto(999, JPG, JPG), /deleted/);
  p.remove([id]); assert.equal(s.q('SELECT COUNT(*) AS n FROM photos').get().n, 0);
});

test('the AI is told which properties have photos, which were sent already, and to offer them', () => {
  const p = { ...SAMPLES.find(x => x.ref === 'NQ-104'), id: 1, photos: ['a', 'b', 'c'] };
  assert.match(line(p, DEFAULTS), /photos: 3$/); assert.match(line(p, DEFAULTS, 2), /they already have 2/); assert.match(line({ ...p, photos: [] }, DEFAULTS), /no photos$/); assert.doesNotMatch(line(p, { ...DEFAULTS, photos: 0 }), /photo/);
  assert.match(caption(p, DEFAULTS), /^1 kanal house for sale · DHA Phase 6, Block C · NQ-104$/); assert.equal(caption(p, { shareBlock: false, shareRef: false }), '1 kanal house for sale · DHA Phase 6');
  const shot = { who: 'assistant', type: 'image', text: '', meta: '{"photo":"a","refs":["NQ-104"]}' }, t = tidy([shot, shot, { ...shot, meta: '{"photo":"d","refs":["NQ-109"]}' }, { who: 'customer', type: 'image', text: 'this' }]); assert.deepEqual(t.map(m => [m.ref, m.photos]), [['NQ-104', 2], ['NQ-109', 1], [undefined, undefined]]);
  const ask = [{ id: '1', who: 'customer', type: 'text', text: '1 kanal house in DHA Phase 6 Lahore', ts: 1 }], list = SAMPLES.map((x, i) => ({ ...x, id: i, photos: x.ref === 'NQ-104' ? ['a'] : [] }));
  assert.match(pick(list, { messages: ask, waiting: ask, settings: DEFAULTS }).text, /would like to see photos of any of them or arrange a visit/); assert.doesNotMatch(pick(list.map(x => ({ ...x, photos: [] })), { messages: ask, waiting: ask, settings: DEFAULTS }).text, /see photos/);
  assert.match(systemPrompt({ settings: { ...DEFAULTS }, knowledge: [] }), /# Photos/); assert.doesNotMatch(systemPrompt({ settings: { ...DEFAULTS, photos: 0 }, knowledge: [] }), /# Photos/);
});

test('photos go out before the reply, with a caption on the first; they are uploaded once', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 2 }, answer: () => ({ reply: 'Here are the photos. Would you like to visit it?', refs: ['NQ-104'], photos: ['nq-104'] }) }), ids = give(x.properties, 'NQ-104', 5);
  x.kapso.customer(A, 'send photos of NQ-104'); await until(() => x.kapso.sent.length === 3); await until(() => !x.store.waiting(A).length);
  assert.deepEqual(sent(x), [`[${x.kapso.sent[0].photo}]1 kanal house for sale · DHA Phase 6, Block C · NQ-104`, `[${x.kapso.sent[1].photo}]`, 'Here are the photos. Would you like to visit it?']);
  const seen = () => x.store.history(A, 99).filter(m => m.type === 'image').map(m => JSON.parse(m.meta).photo); assert.deepEqual(seen(), ids.slice(0, 2)); await wait(200); assert.equal(x.store.chat(A).paused_until, 0, 'her own photos are never taken for yours'); assert.equal(x.engine.problems.twin, undefined);
  x.kapso.customer(A, 'more photos please'); await until(() => x.kapso.sent.length === 6); assert.deepEqual(seen(), ids.slice(0, 4), 'the next ones, not the same again'); assert.match(x.prompt(), /YOU: \[sent 2 photos of NQ-104\]/); assert.match(x.prompt(), /NQ-104 .*they already have 2/);
  x.kapso.customer(A, 'more?'); await until(() => x.kapso.sent.length === 8); await until(() => !x.store.waiting(A).length); assert.deepEqual(seen(), ids);
  x.kapso.customer(A, 'send the photos again'); await until(() => x.kapso.sent.length === 11); assert.deepEqual(seen().slice(5), ids.slice(0, 2)); assert.equal(x.kapso.uploads.length, 5, 'uploaded once each');
  assert.equal(x.store.repliesSince(A, 0), 4, 'photos do not count as replies in the long-chat check'); assert.equal(x.store.sentSince(0), 11, 'but every one counts towards the month');
});

test('several properties share the number of photos, and a small phone gets a small number', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 4 }, answer: () => ({ reply: 'Here they are.', refs: ['NQ-104', 'NQ-109', 'NQ-117'], photos: ['NQ-104', 'NQ-109', 'NQ-117', 'NQ-999'] }) }); for (const r of ['NQ-104', 'NQ-109', 'NQ-117']) give(x.properties, r, 6);
  x.kapso.customer(A, 'photos of all three'); await until(() => x.kapso.sent.at(-1)?.text === 'Here they are.'); assert.equal(x.kapso.sent.length, 5); assert.equal(x.kapso.sent.filter(s => /NQ-/.test(s.text)).length, 3);
});

test('the photos follow the question even when the AI forgets them, and details bring them once', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 2 }, answer: () => ({ reply: 'NQ-104 is a corner house with 5 bedrooms. Would you like to visit?', refs: ['NQ-104'], photos: [] }) }); give(x.properties, 'NQ-104', 2);
  x.kapso.customer(A, 'is NQ-104 available?'); await until(() => x.kapso.sent.length === 1); await until(() => !x.store.waiting(A).length); await until(() => x.kapso.uploads.length === 2); assert.equal(x.kapso.sent.length, 1, 'made ready, but not asked for, so not sent');
  x.kapso.customer(A, 'give me more details of it'); await until(() => x.kapso.sent.length === 4); await until(() => !x.store.waiting(A).length);
  x.kapso.customer(A, 'any more details?'); await until(() => x.kapso.sent.length === 5); await wait(200); assert.equal(x.kapso.sent.length, 5);
  x.kapso.customer(A, 'تصاویر دوبارہ بھیج دیں'); await until(() => x.kapso.sent.length === 8);
});

test('"which one?" is a question and not a promise, and photos she speaks of but forgot are added', () => {
  const all = SAMPLES.map((x, i) => ({ ...x, id: i, photos: ['NQ-104', 'NQ-109'].includes(x.ref) ? ['a'] : [] })), go = (reply, refs) => withPhotos({ reply, refs, photos: [], action: 'answer', topic: 'none', language: 'English', request: '' }, { words: 'show me its photos', messages: [], all, settings: DEFAULTS });
  const ask = go('Sure! Which one would you like photos of: NQ-104, NQ-109, or NQ-117?', []); assert.equal(ask.reply, 'Sure! Which one would you like photos of: NQ-104, NQ-109, or NQ-117?'); assert.equal(ask.action, 'answer');
  const both = go('Here are the photos of both.', ['NQ-104', 'NQ-109']); assert.deepEqual(both.photos, ['NQ-104', 'NQ-109']); assert.equal(both.reply, 'Here are the photos of both.');
});

test('no photos of that property: she never says they are here, and you are told', async t => {
  const x = await setup(t, { homes: true, answer: () => ({ language: 'English', reply: 'Here are the photos of NQ-104. It is a corner house with 5 bedrooms.', refs: ['NQ-104'], photos: ['NQ-104'] }) });
  x.kapso.customer(A, 'photos of NQ-104 please'); await until(() => x.store.chat(A)?.needs); assert.deepEqual(sent(x), ['We have no photos of this one here yet, our team will send them to you.\nIt is a corner house with 5 bedrooms.']); assert.match(x.store.chat(A).needs, /Wants photos of NQ-104/); assert.equal(x.store.chat(A).paused_until, 0);
});

test('photos cannot be uploaded: the reply still goes out, corrected, and you are told', async t => {
  const x = await setup(t, { homes: true, answer: () => ({ language: 'Roman Urdu', reply: 'Ye rahi photos. Corner ghar hai, 5 bedroom. Kya aap visit karna chahenge?', refs: ['NQ-104'], photos: ['NQ-104'] }) }); give(x.properties, 'NQ-104', 3); x.kapso.noUpload = true;
  x.kapso.customer(A, 'photos bhej dein'); await until(() => x.store.chat(A)?.needs); await until(() => x.kapso.sent.length); assert.deepEqual(sent(x), ['Photos abhi nahi bheji ja sakin, hamari team aap ko bhej degi.\nCorner ghar hai, 5 bedroom. Kya aap visit karna chahenge?']); assert.match(x.store.chat(A).needs, /Photos of NQ-104 could not be sent/);
});

test('WhatsApp dropped an uploaded photo: it is uploaded again and sent', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 2 }, answer: () => ({ reply: 'Here are the photos.', refs: ['NQ-104'], photos: ['NQ-104'] }) }); give(x.properties, 'NQ-104', 2); x.kapso.gone = new Set(['media1']);
  x.kapso.customer(A, 'photos of NQ-104'); await until(() => x.kapso.sent.length === 3); assert.equal(x.kapso.uploads.length, 3); assert.equal(x.kapso.sent.at(-1).text, 'Here are the photos.');
});

test('a photo that went out but reported an error is found again, and nothing is sent twice', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 2 }, answer: () => ({ reply: 'Here are the photos.', refs: ['NQ-104'], photos: ['NQ-104'] }) }); const ids = give(x.properties, 'NQ-104', 2); x.kapso.fail = [{ status: 500, delivered: true }];
  x.kapso.customer(A, 'photos of NQ-104'); await until(() => x.kapso.sent.at(-1)?.text === 'Here are the photos.'); await until(() => !x.store.waiting(A).length); await wait(300);
  assert.equal(x.kapso.sent.length, 3); assert.equal(x.store.chat(A).paused_until, 0); assert.deepEqual(x.store.history(A).map(m => m.who), ['customer', 'assistant', 'assistant', 'assistant']); assert.deepEqual(x.store.photosSent(A).map(p => p.photo), ids);
});

test('the reply fails after the photos went out: the next try sends the reply, not the photos again', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 2 }, answer: () => ({ reply: 'Here are the photos.', refs: ['NQ-104'], photos: ['NQ-104'] }) }); give(x.properties, 'NQ-104', 4); x.kapso.fail = [undefined, undefined, { status: 503 }];
  x.kapso.customer(A, 'photos of NQ-104'); await until(() => x.kapso.sent.at(-1)?.text === 'Here are the photos.'); await wait(200); assert.equal(x.kapso.sent.length, 3);
});

test('the monthly limit also holds for photos', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 4, monthlyLimit: 3 }, answer: () => ({ reply: 'Here are the photos.', refs: ['NQ-104'], photos: ['NQ-104'] }) }); give(x.properties, 'NQ-104', 4);
  x.kapso.customer(A, 'photos of NQ-104'); await until(() => x.kapso.sent.at(-1)?.text === 'Here are the photos.'); assert.equal(x.kapso.sent.length, 3);
});

test('the practice chat shows the photos without WhatsApp', async t => {
  const x = await setup(t, { homes: true, answer: () => ({ reply: 'Here are the photos.', refs: ['NQ-104'], photos: ['NQ-104'] }) }); give(x.properties, 'NQ-104', 2); x.engine.practise('photos of NQ-104', 'customer');
  await until(() => x.store.history('practice').length === 4); assert.deepEqual(x.store.history('practice').map(m => m.type), ['text', 'image', 'image', 'text']); assert.equal(x.kapso.uploads.length + x.kapso.sent.length, 0);
});

test('the check on photos: what is offered or left to the team stays, a false claim does not', () => {
  const all = [{ ref: 'NQ-1', photos: ['a'] }, { ref: 'NQ-2', photos: [] }], go = (reply, words, more = {}) => withPhotos({ action: 'answer', topic: 'none', language: 'English', refs: ['NQ-2'], photos: [], reply, ...more }, { words, messages: [], all, settings: DEFAULTS });
  for (const [reply, words] of [['Would you like to see photos?', 'tell me about NQ-2'], ['We have no photos of it here yet. Our team will send them.', 'photos?'], ['It has 4 bedrooms.', 'photos?']]) assert.equal(go(reply, words).reply, reply);
  assert.deepEqual([go('We have no photos of it yet.', 'photos of NQ-2?').action, go('We have no photos of it yet.', 'photos of NQ-2?').reason], ['handover', 'Wants photos of NQ-2']); assert.equal(go('It has 4 bedrooms.', 'how many rooms?').action, 'answer');
  assert.match(go('Here are some pictures of NQ-2:\nIt has 4 bedrooms.', 'pictures?').reply, /^We have no photos of this one here yet, our team will send them to you\.\nIt has 4 bedrooms\.$/);
  assert.deepEqual(go('Sure.', 'photos of NQ-1', { refs: ['NQ-1'], action: 'handover', topic: 'media', photos: ['NQ-1'] }).action, 'answer'); assert.deepEqual(go('Sure.', 'any video of NQ-1?', { refs: ['NQ-1'], action: 'handover', topic: 'media' }).action, 'handover');
  assert.deepEqual(withPhotos({ action: 'answer', refs: ['NQ-1'], photos: ['NQ-1'], reply: 'x' }, { words: 'photos', messages: [], all, settings: { ...DEFAULTS, photos: 0 } }).photos, []);
  assert.equal(noPhotos({ reply: 'یہ رہیں تصاویر۔ کارنر گھر ہے۔', language: 'Urdu script' }, true).reply, 'تصاویر ابھی نہیں بھیجی جا سکیں، ہماری ٹیم آپ کو بھیج دے گی۔\nکارنر گھر ہے۔');
});
