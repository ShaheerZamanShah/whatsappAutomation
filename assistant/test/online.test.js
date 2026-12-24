// Runs the real program the way a host does: settings from the environment, data on a mounted folder, stopped with SIGTERM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { A, B, wait, until, setup } from './setup.js';
import { fakeKapso, fakeGroq, fakeGemini } from './fake.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), PASS = 'a-long-test-password';
let port = 4600 + Math.floor(Math.random() * 300);
// Windows cannot send SIGTERM to a program, so the test asks for it through a side door that only exists here.
const SIDE = "data:text/javascript,process.on('message',()=>process.emit('SIGTERM'));process.channel?.unref()";

async function host(t, { password = PASS, volume = mkdtempSync(join(tmpdir(), 'vol-')), env = {}, answer = () => ({}) } = {}) {
  const kapso = env.kapso ?? await fakeKapso(), groq = env.groq ?? await fakeGroq(answer), p = ++port, out = [];
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', SIDE, 'server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, PORT: String(p), TZ: 'UTC', RAILWAY_ENVIRONMENT_NAME: 'production', RAILWAY_VOLUME_MOUNT_PATH: volume, KAPSO_BASE: kapso.base, GROQ_BASE: groq.base, ...(password && { PAGE_PASSWORD: password }), ...env.vars } });
  child.stdout.on('data', d => out.push(String(d))); child.stderr.on('data', d => out.push(String(d)));
  const gone = new Promise(r => child.on('exit', code => r(code))); await until(() => /running on port|Not started/.test(out.join('')), 15000);
  const x = { kapso, groq, volume, child, gone, out, cookie: '', url: `http://127.0.0.1:${p}`,
    async raw(path, body, more = {}) { return fetch(`${x.url}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-assistant': '1', ...(x.cookie && { cookie: x.cookie }), ...more }, body: body && JSON.stringify(body) }); },
    async api(path, body) { const r = await x.raw(path, body), d = await r.json(); if (!r.ok) throw new Error(d.error ?? String(r.status)); return d; },
    async enter(given = PASS, more) { const r = await x.raw('enter', { password: given }, more), d = await r.json(); if (!r.ok) throw new Error(d.error); x.cookie = r.headers.get('set-cookie').split(';')[0]; return r.headers.get('set-cookie'); },
    stop: () => { child.send('stop'); return gone; } };
  t.after(async () => { child.kill(); await gone; if (!env.kapso) kapso.close(); if (!env.groq) groq.close(); }); return x;
}
const connect = async x => { await x.enter(); await x.api('ai', { provider: 'groq', key: 'gsk_good' }); await x.api('kapso', { key: 'good' }); await x.api('settings', { mode: 'on', waitSeconds: 2 }); };

test('online without a password: nothing opens, and it says what to do', async t => {
  for (const password of ['', 'short']) {
    const x = await host(t, { password }); assert.equal((await fetch(x.url + '/health')).status, 200);
    for (const path of ['/', '/app.js', '/api/state']) { const r = await fetch(x.url + path, { headers: { 'x-assistant': '1' } }); assert.equal(r.status, 503); assert.match(await r.text(), /PAGE_PASSWORD/); }
  }
});

test('online with a password: every request needs it, and guessing is stopped', async t => {
  const x = await host(t); assert.equal((await fetch(x.url + '/')).status, 200);
  for (const [path, body] of [['state'], ['messages?id=1'], ['properties'], ['copy'], ['knowledge'], ['settings', { mode: 'on' }], ['kapso', { key: 'x' }], ['write', { id: '1', text: 'x' }], ['nothing-here']]) assert.equal((await x.raw(path, body)).status, 401, path);
  await assert.rejects(x.enter('wrong'), /not right/);
  const set = await x.enter(); for (const word of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(set.includes(word), word);
  const r = await x.raw('state'); assert.equal(r.status, 200); assert.equal(r.headers.get('content-encoding'), 'gzip'); assert.match(r.headers.get('strict-transport-security'), /max-age/); assert.equal((await r.json()).online, true);
  assert.equal((await fetch(x.url + '/api/state', { headers: { cookie: x.cookie } })).status, 403, 'another website cannot use your sign-in');
  const good = x.cookie, [until_, mark] = good.split('=')[1].split('.');
  for (const bad of [`__Host-door=${Number(until_) + 1e9}.${mark}`, `__Host-door=${until_}.${'0'.repeat(64)}`, '__Host-door=1.' + mark]) { x.cookie = bad; assert.equal((await x.raw('state')).status, 401); }
  x.cookie = good; assert.match((await x.raw('leave', {})).headers.get('set-cookie'), /Max-Age=0/);
  x.cookie = ''; for (let i = 0; i < 8; i++) await assert.rejects(x.enter('guess ' + i, { 'x-forwarded-for': `9.9.9.${i}, 5.5.5.5` })); await assert.rejects(x.enter(PASS, { 'x-forwarded-for': '1.1.1.1, 5.5.5.5' }), /Too many/); await x.enter(PASS, { 'x-forwarded-for': '6.6.6.6' });
});

test('an update of the program: the reply on its way still goes out once, and everything is kept', async t => {
  const one = await host(t, { answer: async () => { await wait(1200); return { reply: 'Yes, it is available.' }; } }); await connect(one);
  await one.api('properties', { p: { type: 'plot', area: 'DHA Phase 8', size: 5, price: 13500000 } }); await one.api('knowledge', { title: 'Office', text: 'Open 10 to 7.' }); await until(async () => (await one.api('state')).lastSync);
  one.kapso.customer(A, 'Is it available?'); await until(async () => (await one.api('state')).busy.length, 15000);
  const code = await one.stop(); if (process.env.SEE) console.log(code, one.out.join(''), one.groq.calls.length, one.kapso.log.slice(-6).map(l => l.method + ' ' + l.path + ' ' + (l.body?.status ?? ''))); assert.deepEqual([code, one.kapso.sent.map(s => s.text)], [0, ['Yes, it is available.']]);
  const two = await host(t, { volume: one.volume, env: { kapso: one.kapso, groq: one.groq } }); two.cookie = one.cookie;
  const s = await two.api('state'); assert.equal(s.settings.mode, 'on'); assert.equal(s.props.n, 1); assert.ok(s.keys.kapso); assert.deepEqual((await two.api('knowledge')).map(p => p.title), ['Office']);
  await until(async () => (await two.api('state')).lastSync); await wait(1500); assert.equal(one.kapso.sent.length, 1, 'not answered twice'); assert.deepEqual((await two.api('state')).problems, []);
  assert.ok(readdirSync(one.volume).includes('assistant.db')); await two.stop();
  const three = await host(t, { password: 'another-password', volume: one.volume, env: { kapso: one.kapso, groq: one.groq } }); three.cookie = one.cookie; assert.equal((await three.raw('state')).status, 401, 'a new password signs everyone out');
});

test('cut off without warning, right after a reply went out: it is recognised, and nobody is answered twice', async t => {
  const one = await host(t, { answer: () => ({ reply: 'Yes, it is available.' }) }); await connect(one); await until(async () => (await one.api('state')).lastSync); one.kapso.slow = 4000;
  one.kapso.customer(A, 'Is it available?'); await until(() => one.kapso.sent.length, 20000); one.child.kill('SIGKILL'); await one.gone; one.kapso.slow = 0;
  const two = await host(t, { volume: one.volume, env: { kapso: one.kapso, groq: one.groq } }); await two.enter(); await until(async () => (await two.api('state')).lastSync, 20000); await wait(4000);
  const s = await two.api('state'), m = await two.api('messages?id=' + A); assert.equal(one.kapso.sent.length, 1); assert.deepEqual(m.map(x => x.who), ['customer', 'assistant']); assert.deepEqual([s.problems, s.chats[0].pausedUntil, s.chats[0].open], [[], 0, null]);
});

test('old and new version side by side during an update: only one of them answers', async t => {
  const one = await host(t, { answer: () => ({ reply: 'Hello from us.' }) }); await connect(one); await until(async () => (await one.api('state')).lastSync);
  const two = await host(t, { volume: one.volume, env: { kapso: one.kapso, groq: one.groq } }); two.cookie = one.cookie; await wait(2500); assert.equal((await two.api('state')).lastSync, 0, 'the new one waits');
  one.kapso.customer(A, 'Salam'); await until(() => one.kapso.sent.length, 20000); assert.equal(await one.stop(), 0); await until(async () => (await two.api('state')).lastSync, 12000);
  one.kapso.customer(B, 'Hello?'); await until(() => one.kapso.sent.length === 2, 20000); await wait(1500); assert.deepEqual(one.kapso.sent.map(s => s.to), [A, B]); assert.deepEqual((await two.api('state')).problems, []);
});

test('no volume on Railway: the page warns that nothing is kept', async t => {
  const x = await host(t, { env: { vars: { RAILWAY_VOLUME_MOUNT_PATH: '', DATA_DIR: '' , KNOWLEDGE_DIR: mkdtempSync(join(tmpdir(), 'k-')) } } }); await x.enter(); assert.match((await x.api('state')).problems.map(p => p.text).join(), /No storage is connected/);
});

test('moving: one file carries properties, pages and settings, but no keys and no chats', async t => {
  const from = await host(t), to = await host(t); await connect(from); await to.enter();
  await from.api('properties', { p: { ref: 'AB-7', type: 'house', area: 'Johar Town', size: 10, price: 42000000, private: 'Owner Asif' } }); await from.api('knowledge', { title: '1 Office: timings', text: 'Open 10 to 7.' }); await from.api('settings', { assistantName: 'Hina', tone: 'direct', skipNumbers: ['0300 1112223'] });
  const copy = await from.api('copy'); assert.doesNotMatch(JSON.stringify(copy), /gsk_good|"kapso"|phoneNumberId/);
  await to.api('properties', { p: { area: 'Old one' } }); assert.deepEqual(await to.api('copy', copy), { properties: 1, pages: 1, left: 0 });
  const s = await to.api('state'); assert.deepEqual([s.settings.assistantName, s.settings.tone, s.settings.skipNumbers, s.settings.mode, s.settings.phoneNumberId], ['Hina', 'direct', ['923001112223'], 'test', '']);
  const p = (await to.api('properties')).list; assert.deepEqual([p.length, p[0].ref, p[0].private], [1, 'AB-7', 'Owner Asif']); await assert.rejects(to.api('copy', { hello: 1 }), /not a copy/);
});

test('two copies at once: you are warned, and this one steps back in that chat', async t => {
  const x = await setup(t, { live: Date.now() - 60e3 }), other = (to, body, ago) => { x.kapso.owner(to, body, { ago }); x.kapso.list.at(-1).kapso.origin = 'cloud_api'; };
  other(B, 'From the old copy, before the move', 5 * 60e3); await until(() => x.store.history(B).length); assert.equal(x.store.history(B)[0].who, 'assistant'); assert.equal(x.engine.problems.twin, undefined); assert.equal(x.store.chat(B).paused_until, 0);
  other(A, 'From another copy, now', 0); await until(() => x.engine.problems.twin); assert.match(x.engine.problems.twin.text, /only one switched on/); assert.ok(x.store.chat(A).paused_until > Date.now());
});

test('photos: only for someone signed in, only real photos, and gone with the property', async t => {
  const x = await host(t); await x.enter(); const jpg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 9, 9]).toString('base64'), { id } = await x.api('properties', { p: { type: 'house', area: 'Johar Town', price: 42000000 } });
  const a = await x.api('photos', { property: id, data: jpg, small: jpg }), b = await x.api('photos', { property: id, data: jpg, small: jpg }); const look = (path, h = { cookie: x.cookie }) => fetch(x.url + '/photo/' + path, { headers: h });
  const r = await look(a.id); assert.deepEqual([r.status, r.headers.get('content-type'), r.headers.get('cross-origin-resource-policy')], [200, 'image/jpeg', 'same-origin']); assert.equal(Buffer.from(await r.arrayBuffer()).toString('base64'), jpg); assert.equal((await look(a.id + '/small')).status, 200);
  assert.equal((await look(a.id, {})).status, 401); assert.equal((await look(a.id, { cookie: x.cookie, 'sec-fetch-site': 'cross-site' })).status, 401); assert.equal((await look('AAAAAAAAAAAA')).status, 404);
  assert.equal((await x.raw('photos', { property: id, data: jpg, small: jpg }, { cookie: '' })).status, 401); await assert.rejects(x.api('photos', { property: id, data: 'PHN2Zz4=', small: jpg }), /could not be read/);
  await x.api('photos/keep', { property: id, ids: [b.id, a.id] }); assert.deepEqual((await x.api('properties')).list[0].photos, [b.id, a.id]); assert.equal((await x.api('state')).props.photos, 2); assert.deepEqual((await x.api('copy')).properties[0].photos, [b.id, a.id]);
  await x.api('photos/keep', { property: id, ids: [b.id] }); assert.equal((await look(a.id)).status, 404);
});

test('keys: Gemini is added, checked, kept out of sight and removed, and a key in the wrong box is caught', async t => {
  const gemini = await fakeGemini(() => ({})); t.after(() => gemini.close()); const x = await host(t, { env: { vars: { GEMINI_BASE: gemini.base } } }); await x.enter(); const raw = async (...b) => { const r = await x.raw(...b); return [r.status, await r.text()]; }, states = async () => (await x.api('state')).ais.map(a => a.state).join();
  assert.equal((await x.api('state')).aiOK, false); assert.equal(await states(), 'off,off,off');
  assert.match((await raw('ai', { provider: 'gemini', key: 'AIza_wrong' }))[1], /did not accept the Gemini key/); assert.equal(await states(), 'off,off,off');
  for (const [provider, key, says] of [['gemini', 'gsk_good', /That is a Groq key\. Paste it under Groq/], ['groq', 'sk-ant-1', /That is a Claude key/], ['claude', 'AIza_good', /That is a Gemini key/], ['gemini', '', /Paste your Gemini key first/]]) assert.match((await raw('ai', { provider, key }))[1], says);
  await x.api('ai', { provider: 'groq', key: 'gsk_good' }); assert.equal(await states(), 'off,now,off'); await x.api('ai', { provider: 'gemini', key: 'AIza_good' }); assert.equal(await states(), 'now,next,off');
  const s = await x.api('state'); assert.equal(s.aiOK, true); assert.equal(s.keys.gemini, '••••good'); assert.ok(!JSON.stringify(s).includes('AIza_good'));
  await x.api('ai', { provider: 'gemini', remove: true }); assert.equal(await states(), 'off,now,off'); assert.equal((await x.api('state')).keys.gemini, null);
});
