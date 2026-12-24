// Nobody waits longer than needed: when she starts, what she does side by side, and what must never go wrong because of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { A, B, C, wait, until, setup } from './setup.js';
import { WhatsApp } from '../lib/whatsapp.js';

const JPG = Buffer.from([0xFF, 0xD8, 1, 2, 3, 0xFF, 0xD9]).toString('base64'), give = (props, ref, n) => { for (let i = 0; i < n; i++) props.addPhoto(props.byRef(ref).id, JPG, JPG); };

test('she knows when somebody is finished and when more is coming', async t => {
  const x = await setup(t); x.engine.stop(); const done = (...texts) => x.engine.finished(A, texts.map(text => ({ type: 'text', text })));
  for (const s of ['When do you open?', '5 marla house in johar town', 'DHA mein ghar chahiye', 'send photos please', 'کیا یہ مل سکتا ہے؟', 'Thanks a lot.']) assert.equal(done(s), true, s);
  for (const s of ['Hi', 'Salam', 'Assalam o alaikum', 'AOA', 'السلام علیکم', 'good morning', 'I want a house in dha and', 'I need a flat with', 'Ghar', 'lahore', 'listen...', 'house, ']) assert.equal(done(s), false, s);
  assert.equal(done('Salam', 'ghar', 'lahore mein ghar chahiye'), false, 'a row of short messages'); assert.equal(x.engine.finished(A, [{ type: 'image', text: 'is this one available?' }]), false);
  x.store.openChat({ id: A }); const say = (who, text, ts) => x.store.addMessage({ id: 'm' + ts, chat: A, ts, received: ts, who, type: 'text', text });
  say('assistant', 'Which city are you looking in?', 1000); say('customer', 'lahore', 2000); assert.equal(done('lahore'), true, 'the answer to her question'); say('assistant', 'We open at 10.', 3000); assert.equal(done('lahore'), false);
});

test('they write more while the AI is thinking: that answer is dropped at once and the next one covers everything', async t => {
  const x = await setup(t, { answer: (b, n) => n === 1 ? new Promise(() => {}) : { reply: 'Covers both' } });
  x.kapso.customer(A, 'What is the price?'); await until(() => x.claude.calls.length === 1); x.kapso.customer(A, 'of the corner plot'); await until(() => x.kapso.sent.length); await wait(200);
  assert.deepEqual(x.kapso.sent.map(s => s.text), ['Covers both']); assert.equal(x.claude.calls.length, 2); assert.match(x.prompt(), /What is the price\?[\s\S]*corner plot/); assert.equal(x.engine.tries.has(A), false); assert.equal(x.engine.problems.ai, undefined); assert.equal(x.store.chat(A).needs, null);
});

test('somebody who keeps writing still gets a reply', async t => {
  const x = await setup(t, { answer: async (b, n) => { await wait(150); return { reply: 'Reply ' + n }; } }); let i = 0; const more = setInterval(() => x.kapso.customer(A, `And what about number ${++i}?`), 90); t.after(() => clearInterval(more));
  await until(() => x.kapso.sent.length, 4000); clearInterval(more); await until(() => !x.store.waiting(A).length && !x.engine.busy.size); assert.match(x.prompt(), new RegExp(`number ${i}\\?`));
});

test('photos going out to one person do not hold up another', async t => {
  const x = await setup(t, { homes: true, settings: { photos: 4 }, answer: b => /photos of NQ-104/.test(b.messages[0].content) ? { reply: 'Here are the photos.', refs: ['NQ-104'], photos: ['NQ-104'] } : { reply: 'We open at 10 am.' } }); give(x.properties, 'NQ-104', 4); x.kapso.slow = 350;
  x.kapso.customer(A, 'photos of NQ-104 please'); await until(() => x.kapso.sent.some(s => s.to === A)); x.kapso.customer(B, 'When do you open?'); await until(() => x.kapso.sent.some(s => s.to === B)); assert.ok(x.kapso.sent.filter(s => s.to === A).length < 5, 'B is answered while photos are still going to A');
  await until(() => x.kapso.sent.length === 6); await until(() => !x.engine.busy.size); assert.deepEqual(x.kapso.sent.filter(s => s.to === A).map(s => !!s.photo), [true, true, true, true, false]);
  for (const c of [A, B]) { assert.equal(x.store.chat(c).paused_until, 0); assert.ok(x.store.history(c).every(m => m.who !== 'you')); }
});

test('her own reply is never taken for yours, however long WhatsApp takes to confirm it and however it lists the text', async t => {
  const x = await setup(t, { answer: () => ({ reply: 'Yes, it is available. Would you like to visit?' }) }); x.kapso.slow = 250; x.kapso.twist = s => s.replace('. ', '.\u200b  ');
  for (const [i, c] of [A, B, C].entries()) { if (i === 1) x.kapso.fail.push({ status: 500, delivered: true }); x.kapso.customer(c, 'Is it available?'); await until(() => x.kapso.sent.length === i + 1); }
  await until(() => !x.engine.busy.size); await wait(300); assert.equal(x.kapso.sent.length, 3); assert.equal(x.engine.problems.twin, undefined);
  for (const c of [A, B, C]) { assert.equal(x.store.chat(c).paused_until, 0); assert.deepEqual(x.store.history(c).map(m => m.who), ['customer', 'assistant']); }
});

test('a message that comes in while a reply is going out is answered too', async t => {
  const x = await setup(t, { answer: (b, n) => ({ reply: 'Reply ' + n }) }); x.kapso.slow = 250; x.kapso.fail.push({ status: 500, delivered: true });
  x.kapso.customer(A, 'When do you open?'); await until(() => x.kapso.sent.length === 1); x.kapso.customer(A, 'And on Friday?'); await until(() => x.kapso.sent.length === 2); await until(() => !x.engine.busy.size); assert.match(x.prompt(), /And on Friday\?/); await wait(200); assert.equal(x.kapso.sent.length, 2);
});

test('she looks at WhatsApp more often while people are chatting, and slows down before the calls run out', async t => {
  const x = await setup(t); x.engine.stop(); const e = x.engine; e.active = 0; e.wa.left = 100; assert.equal(e.pace(), 1500); e.active = Date.now(); assert.equal(e.pace(), 800); e.wa.left = 39; assert.equal(e.pace(), 2500); e.wa.left = 10; assert.equal(e.pace(), 5000); e.fails = 1; assert.equal(e.pace(), 6000);
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real; }); globalThis.fetch = async () => new Response('{"error":"Rate limit exceeded"}', { status: 429, headers: { 'retry-after': '17', 'x-ratelimit-remaining': '0' } });
  const wa = new WhatsApp({ key: 'k', numberId: '1' }); await assert.rejects(wa.page(), err => err.retry && err.wait === 17000); assert.equal(wa.left, 0);
});

test('the earlier chat is read once, not before every reply', async t => {
  const x = await setup(t), chats = () => x.kapso.log.length && x.engine.read.size; let n = 0; const page = x.engine.wa.page.bind(x.engine.wa); x.engine.wa.page = o => { if (o.conversation) n++; return page(o); };
  for (let i = 1; i < 4; i++) { x.kapso.customer(A, 'Question number ' + i); await until(() => x.kapso.sent.length === i); await until(() => !x.engine.busy.size); } assert.equal(n, 1); assert.equal(chats(), 1);
});

test('the usual time to reply is kept for the Connections page', async t => {
  const x = await setup(t); assert.equal(x.store.usual(), 0); x.kapso.customer(A, 'When do you open?', { ago: 3000 }); await until(() => x.kapso.sent.length); await until(() => !x.engine.busy.size); const ms = x.store.usual(); assert.ok(ms > 1500 && ms < 8000, String(ms));
});
