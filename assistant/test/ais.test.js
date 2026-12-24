// Three AIs in one line: Gemini first, then Groq, then Claude. The next one takes over when the one before can't answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { A, B, C, wait, until, setup } from './setup.js';
import { googleDay } from '../lib/ai.js';

const G = ['gemini-helium', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'], Q = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], ALL = ['gemini', 'groq', 'claude'];
const day = { status: 429, message: 'Rate limit reached on tokens per day (TPD). Please try again in 2h10m4.5s.' }, says = reply => () => ({ reply }), models = ai => ai.calls.map(c => c.model), states = x => x.engine.ai.status(x.store.settings).map(a => a.state);
const ask = async (x, who, n, text = 'When do you open?') => { x.kapso.customer(who, text); await until(() => x.kapso.sent.length === n); return x.kapso.sent.at(-1).text; };

test('Gemini answers first, in the exact format Google expects, and the others are left alone', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: says('We open at 10 am.') } });
  assert.equal(await ask(x, A, 1), 'We open at 10 am.'); assert.deepEqual([x.groq.calls.length, x.claude.calls.length], [0, 0]); assert.deepEqual(states(x), ['now', 'next', 'next']);
  const b = x.gemini.calls[0], g = b.generationConfig, f = g.responseJsonSchema;
  assert.equal(b.model, G[0]); assert.match(b.systemInstruction.parts[0].text, /Office opens at 10 am/); assert.equal(b.contents.length, 1); assert.equal(b.contents[0].role, 'user'); assert.match(b.contents[0].parts[0].text, /When do you open/);
  assert.equal(g.responseMimeType, 'application/json'); assert.deepEqual(f.propertyOrdering, Object.keys(f.properties)); assert.deepEqual(f.required, f.propertyOrdering); assert.equal(g.thinkingConfig.thinkingLevel, 'LOW'); assert.ok(g.maxOutputTokens >= 8192); assert.equal(x.store.spend(x.engine.month()), 0);
});

test('when Gemini’s day is used up Groq answers, and when Groq’s is used up Claude does, without asking the used-up ones again', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: () => ({ limit: 'day' }), groq: says('From Groq.'), claude: says('From Claude.') } });
  assert.equal(await ask(x, A, 1), 'From Groq.'); assert.deepEqual(models(x.gemini), G); assert.deepEqual(models(x.groq), [Q[0]]); assert.deepEqual(states(x), ['full', 'now', 'next']);
  x.groq.answer = () => day; assert.equal(await ask(x, B, 2), 'From Claude.'); assert.equal(x.gemini.calls.length, 3); assert.deepEqual(models(x.groq), [Q[0], ...Q]); assert.deepEqual(states(x), ['full', 'full', 'now']); assert.ok(x.store.spend(x.engine.month()) > 0);
  assert.equal(await ask(x, C, 3), 'From Claude.'); assert.deepEqual([x.gemini.calls.length, x.groq.calls.length], [3, 3]); assert.equal(x.engine.problems.ai, undefined); for (const c of [A, B, C]) assert.equal(x.store.chat(c).needs, null);
  // and back to the top as soon as it opens again
  for (const e of Object.values(x.engine.ai.rests)) e.until = e.opens = 0; x.gemini.answer = says('From Gemini.'); assert.equal(await ask(x, A, 4, 'And on Friday?'), 'From Gemini.'); assert.deepEqual(states(x), ['now', 'next', 'next']);
});

test('one Gemini model used up: the next Gemini model answers before Groq is asked', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: b => b.model === G[0] ? { limit: 'day' } : { reply: 'From Gemini.' } } });
  assert.equal(await ask(x, A, 1), 'From Gemini.'); assert.deepEqual(models(x.gemini), G.slice(0, 2)); assert.equal(x.groq.calls.length, 0); assert.deepEqual(states(x), ['now', 'next', 'next']);
});

test('a full minute at Gemini does not keep the customer waiting', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: () => ({ limit: 'minute' }), groq: says('From Groq.') } }), sleeps = [], sleep = x.engine.sleep; x.engine.sleep = function (ms) { sleeps.push(ms); return sleep.call(this, ms); };
  assert.equal(await ask(x, A, 1), 'From Groq.'); assert.ok(!sleeps.some(ms => ms > 20000)); const left = x.engine.ai.rests[G[0]].until - Date.now(); assert.ok(left > 15000 && left < 23000, String(left));
});

test('Groq asks for a moment: up to five seconds is waited for once, anything longer goes straight to the next one', async t => {
  const full = s => () => ({ status: 429, after: s, message: `Rate limit reached on tokens per minute (TPM). Please try again in ${s}s.` }), x = await setup(t, { ai: ['groq', 'claude'], answer: { groq: full(3), claude: says('From Claude.') } }), sleeps = [], sleep = x.engine.sleep; x.engine.sleep = function (ms) { sleeps.push(ms); return sleep.call(this, ms); };
  assert.equal(await ask(x, A, 1), 'From Claude.'); assert.deepEqual(models(x.groq), [Q[0], ...Q]); assert.ok(sleeps.includes(3500)); assert.equal(x.claude.calls.length, 1);
  const y = await setup(t, { ai: ['groq', 'claude'], answer: { groq: full(8), claude: says('From Claude.') } }); assert.equal(await ask(y, A, 1), 'From Claude.'); assert.deepEqual(models(y.groq), Q); await wait(200); assert.equal(y.kapso.sent.length, 1);
});

test('an AI that takes too long: the next company answers, and is asked first for the next minute', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: () => new Promise(() => {}), groq: says('From Groq.') } }); x.engine.ai.slow = 150;
  assert.equal(await ask(x, A, 1), 'From Groq.'); assert.equal(x.gemini.calls.length, 1); assert.equal(await ask(x, B, 2), 'From Groq.'); assert.equal(x.gemini.calls.length, 1); const [g] = x.engine.ai.status(x.store.settings); assert.equal(g.state, 'rest'); assert.match(g.text, /slow right now/);
  for (const e of Object.values(x.engine.ai.rests)) e.until = 0; x.gemini.answer = says('From Gemini.'); assert.equal(await ask(x, C, 3), 'From Gemini.'); assert.equal(x.claude.calls.length, 0);
});

test('a little slow is fine: the first good answer counts, and only one reply goes out', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: async () => { await wait(600); return { reply: 'From Gemini.' }; }, groq: async () => { await wait(900); return { reply: 'From Groq.' }; } } }); x.engine.ai.slow = 400;
  assert.equal(await ask(x, A, 1), 'From Gemini.'); assert.equal(x.groq.calls.length, 1); await wait(900); assert.equal(x.kapso.sent.length, 1); assert.deepEqual(states(x), ['now', 'next', 'next']);
});

test('two slow ones in a row: the third answers', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: () => new Promise(() => {}), groq: () => new Promise(() => {}), claude: says('From Claude.') } }); x.engine.ai.slow = 100;
  assert.equal(await ask(x, A, 1), 'From Claude.'); assert.deepEqual([x.gemini.calls.length, x.groq.calls.length], [1, 1]);
});

test('a slow one and a full one: nobody waits for the slow one', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: () => new Promise(() => {}), groq: () => day, claude: says('From Claude.') } }); x.engine.ai.slow = 100;
  assert.equal(await ask(x, A, 1), 'From Claude.'); assert.equal(x.gemini.calls.length, 1);
});

test('a key that stopped working: the next one answers, and the page says what is wrong', async t => {
  const x = await setup(t, { ai: ALL, answer: { groq: says('From Groq.') } }); x.engine.ai.keys = { ...x.engine.ai.keys, gemini: 'old' };
  assert.equal(await ask(x, A, 1), 'From Groq.'); const [g] = x.engine.ai.status(x.store.settings); assert.equal(g.state, 'bad'); assert.match(g.text, /did not accept the Gemini key/); assert.equal(x.store.chat(A).needs, null);
});

test('Gemini busy, gone, cut off or unwilling: the next one answers', async t => {
  const bad = [{ status: 503 }, { status: 404 }, { raw: '{"language":"Engl' }, { blocked: true }, { status: 400, message: 'Something else' }], x = await setup(t, { ai: ALL, answer: { gemini: () => bad[0], groq: says('From Groq.') } });
  for (const [i] of [...bad].entries()) { x.engine.ai.rests = {}; assert.equal(await ask(x, [A, B, C][i % 3], i + 1, 'Question ' + i), 'From Groq.', JSON.stringify(bad[0])); bad.shift(); }
  x.gemini.close(); x.engine.ai.rests = {}; assert.equal(await ask(x, A, 6, 'One more'), 'From Groq.');
});

test('changing one key does not forget that another one is used up', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: () => ({ limit: 'day' }), groq: says('From Groq.') } }); await ask(x, A, 1); assert.deepEqual(states(x), ['full', 'now', 'next']);
  x.store.saveKeys({ claude: undefined }); x.engine.connect(); assert.deepEqual(states(x), ['full', 'now', 'off']); x.engine.connect('gemini'); assert.deepEqual(states(x), ['now', 'next', 'off']);
  await ask(x, B, 2); x.store.saveKeys({ gemini: 'another' }); x.engine.connect(); assert.deepEqual(states(x), ['now', 'next', 'off']);
});

test('all of them used up: nothing is sent, and you are told why', async t => {
  const x = await setup(t, { ai: ['gemini', 'groq'], answer: { gemini: () => ({ limit: 'day' }), groq: () => day } });
  x.kapso.customer(A, 'Hi'); await until(() => x.store.chat(A)?.needs); assert.equal(x.kapso.sent.length, 0); assert.match(x.engine.problems.ai.text, /^Gemini’s free limit for today is used up\. It opens again in about \d+ (hours|minutes)\. Groq’s free limit is used up\. It opens again in about 2 hours\.$/); assert.deepEqual(states(x), ['full', 'full', 'off']);
});

test('lists and pictures are read by the lighter Gemini first, so the best one is kept for customers', async t => {
  const x = await setup(t, { ai: ALL, answer: { gemini: () => ({ raw: undefined, answer: 'yes' }) } }), form = { type: 'object', additionalProperties: false, properties: { answer: { type: 'string' }, rows: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { b: { type: 'string' }, a: { type: 'string' } }, required: ['b', 'a'] } } }, required: ['answer', 'rows'] };
  assert.equal((await x.engine.ai.form(x.store.settings, { system: 's', user: 'u', form, max: 4600, effort: 'low' })).answer, 'yes'); assert.deepEqual(models(x.gemini), [G[2]]); assert.deepEqual(x.gemini.calls[0].generationConfig.responseJsonSchema.properties.rows.items.propertyOrdering, ['b', 'a']);
  const r = await x.engine.ai.see(x.store.settings, { type: 'image/jpeg', data: 'aGVsbG8=' }); assert.ok(r.text); assert.deepEqual(x.gemini.calls[1].contents[0].parts[0], { inlineData: { mimeType: 'image/jpeg', data: 'aGVsbG8=' } }); assert.equal(x.gemini.calls[1].generationConfig.responseMimeType, undefined);
});

test('a key is checked before it is kept, and a used-up limit does not count against it', async t => {
  const x = await setup(t, { ai: ALL }), check = p => x.engine.ai.check(p, x.store.settings);
  for (const p of ALL) await check(p); x.gemini.answer = () => ({ limit: 'day' }); x.groq.answer = () => day; await check('gemini'); await check('groq');
  x.gemini.answer = b => b.model === G[0] ? { status: 404 } : {}; await check('gemini'); x.engine.ai.keys = { gemini: 'bad' }; await assert.rejects(check('gemini'), /did not accept the Gemini key/);
});

test('Google’s day ends at midnight in California', () => {
  assert.equal(new Date(googleDay(Date.UTC(2026, 11, 24, 13))).toISOString(), '2026-12-25T08:00:00.000Z'); assert.equal(new Date(googleDay(Date.UTC(2026, 11, 24, 7, 59, 30))).toISOString(), '2026-12-24T08:00:00.000Z'); assert.equal(new Date(googleDay(Date.UTC(2026, 6, 1, 12))).toISOString(), '2026-07-02T07:00:00.000Z');
});
