// The control page and its small API. On your computer it only listens to that computer (127.0.0.1), never to the internet or your Wi-Fi.
// On a server it listens to the internet, and only once a password is set (PAGE_PASSWORD).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, phone } from './lib/store.js';
import { Knowledge } from './lib/knowledge.js';
import { Engine } from './lib/engine.js';
import { AI, MODELS, MAKERS, FIRST } from './lib/ai.js';
import { WhatsApp } from './lib/whatsapp.js';
import { Properties } from './lib/properties.js';
import { Importer } from './lib/importer.js';
import { Door } from './lib/door.js';
import { pack, unpack } from './lib/copy.js';

const ROOT = dirname(fileURLToPath(import.meta.url)), PORT = Number(process.env.PORT) || 4200;
const E = process.env, PASSWORD = (E.PAGE_PASSWORD ?? '').trim(), ONLINE = !!(PASSWORD || E.RAILWAY_ENVIRONMENT_NAME || E.RAILWAY_ENVIRONMENT || E.FLY_APP_NAME || E.RENDER), READY = !ONLINE || PASSWORD.length >= 10;
const DATA = E.DATA_DIR || E.RAILWAY_VOLUME_MOUNT_PATH || join(ROOT, 'data'), KEPT = !ONLINE || !!(E.DATA_DIR || E.RAILWAY_VOLUME_MOUNT_PATH);
const store = new Store(DATA), knowledge = new Knowledge(E.KNOWLEDGE_DIR || join(ONLINE ? DATA : ROOT, 'knowledge')), door = new Door({ store, password: PASSWORD });
const makeAI = (keys, signedIn = !!store.get('claudeSignIn')) => new AI({ keys, signedIn, claudeBase: E.CLAUDE_BASE, groqBase: E.GROQ_BASE, geminiBase: E.GEMINI_BASE });
if (!MODELS[store.settings.model]) store.saveSettings({ model: FIRST });            // from before, when one AI was chosen for everything
const properties = new Properties(store); properties.begin(knowledge);
const engine = new Engine({
  store, knowledge, properties, log: (what, e) => console.log(new Date().toLocaleTimeString(), what, e?.message ?? e),
  makeAI, makeWhatsApp: (key, numberId) => new WhatsApp({ key, numberId })
});

if (!KEPT) engine.problem('storage', 'No storage is connected, so your properties, settings and chats are lost at the next restart. Add a volume to this service in Railway.');

const importer = new Importer({ properties, settings: () => store.settings, ai: () => engine.ai, patient: (fn, n) => engine.patient(fn, n), free: () => !engine.busy.size && !store.waitingChats().length, log: (what, e) => console.log(new Date().toLocaleTimeString(), what, e?.message ?? e) });

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
const line = (v, max = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const numbers = v => [...new Set((Array.isArray(v) ? v : []).map(phone).filter(n => n.length >= 8 && n.length <= 15))];
const ends = k => k ? '••••' + k.slice(-4) : null;

const CHOICES = { tone: ['friendly', 'professional', 'respectful', 'direct'], length: ['short', 'medium', 'full'], emoji: ['none', 'few'], language: ['same', 'English', 'Roman Urdu', 'Urdu script'], vague: ['ask', 'show'], photos: [0, 2, 4, 6, 10] };
const HANDLE = { unknown: ['stay', 'quiet', 'self'], discount: ['quiet', 'stay', 'self'], complaint: ['quiet', 'stay'], person: ['quiet', 'stay'], request: ['stay', 'quiet'], media: ['stay', 'quiet', 'self'] };

function cleanSettings(b) {
  const now = store.settings, out = {};
  if (['off', 'test', 'on'].includes(b.mode)) out.mode = b.mode;
  if ('testNumbers' in b) out.testNumbers = numbers(b.testNumbers);
  if ('skipNumbers' in b) out.skipNumbers = numbers(b.skipNumbers);
  if ('businessName' in b) out.businessName = line(b.businessName) || now.businessName;
  if ('assistantName' in b) out.assistantName = line(b.assistantName, 40) || now.assistantName;
  if ('rules' in b) out.rules = (Array.isArray(b.rules) ? b.rules : []).map(r => ({ text: line(r?.text ?? r, 300), on: r?.on !== false })).filter(r => r.text).slice(0, 40);
  for (const [k, all] of Object.entries(CHOICES)) if (all.includes(b[k])) out[k] = b[k];
  for (const k of ['introduce', 'closest', 'invite', 'sharePrice', 'shareBlock', 'shareRef', 'stepIn']) if (typeof b[k] === 'boolean') out[k] = b[k];
  if ('greeting' in b) out.greeting = line(b.greeting, 300);
  if ('perReply' in b) out.perReply = clamp(b.perReply, 1, 6, now.perReply);
  if (b.handle && typeof b.handle === 'object') out.handle = { ...now.handle, ...Object.fromEntries(Object.entries(HANDLE).filter(([k, all]) => all.includes(b.handle[k])).map(([k]) => [k, b.handle[k]])) };
  if (b.hours && typeof b.hours === 'object') { const h = b.hours, t = (v, d) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d; out.hours = { on: !!h.on, when: h.when === 'outside' ? 'outside' : 'inside', from: t(h.from, now.hours.from), to: t(h.to, now.hours.to), days: Array.isArray(h.days) ? [0, 1, 2, 3, 4, 5, 6].filter(d => h.days.includes(d)) : now.hours.days }; }
  if ('catchUpMinutes' in b) out.catchUpMinutes = clamp(b.catchUpMinutes, 0, 1380, now.catchUpMinutes);
  if ('collect' in b) out.collect = (Array.isArray(b.collect) ? b.collect : []).map(r => line(r, 300)).filter(Boolean).slice(0, 20);
  if (MODELS[b.model]) out.model = b.model;
  if ('waitSeconds' in b) out.waitSeconds = clamp(b.waitSeconds, 2, 60, now.waitSeconds);
  if ('pauseMinutes' in b) out.pauseMinutes = clamp(b.pauseMinutes, 5, 2880, now.pauseMinutes);
  if ('monthlyLimit' in b) out.monthlyLimit = clamp(b.monthlyLimit, 0, 100000, now.monthlyLimit);
  if ('alertNumber' in b) out.alertNumber = phone(b.alertNumber);
  return out;
}

function state() {
  const { keys, settings } = store, month = engine.month(), now = engine.now();
  const view = c => c && { id: c.id, name: c.name, phone: c.phone, needs: c.needs, summary: c.summary, optedOut: !!c.opted_out, pausedUntil: c.paused_until > now ? c.paused_until : 0, pausedBy: c.paused_by };
  return {
    settings, models: Object.entries(MODELS).map(([id, m]) => ({ id, name: m.name, note: m.note })), ais: engine.ai.status(settings),
    keys: { gemini: ends(keys.gemini), groq: ends(keys.groq), claude: ends(keys.claude) || (store.get('claudeSignIn') ? 'signed in' : null), kapso: ends(keys.kapso) }, aiOK: Object.keys(MAKERS).some(p => engine.ai.has(p)),
    sample: knowledge.pages().filter(p => p.sample).map(p => p.title), practised: !!store.get('practised'),
    lastSync: engine.lastSync, problems: Object.entries(engine.problems).map(([k, v]) => ({ where: k, ...v })),
    month: { sent: store.sentSince(month), cost: store.spend(month), usual: store.usual() },
    online: ONLINE, awake: engine.awake(now), props: { n: properties.all().length, open: properties.all().filter(p => p.status === 'available').length, sample: properties.all().filter(p => p.sample).length, photos: properties.all().reduce((n, p) => n + p.photos.length, 0), at: properties.all().reduce((n, p) => Math.max(n, p.updated), 0) }, import: importer.view(),
    chats: store.chats().map(c => ({ ...view(c), open: engine.unanswered(c.id), queued: store.waiting(c.id).length > 0, last: { text: c.last_text, type: c.last_type, who: c.last_who, ts: c.last_ts } })),
    practice: view(store.chat('practice')) ?? null, busy: [...engine.busy], now
  };
}
const messages = id => store.history(id, 120).map(m => ({ id: m.id, ts: m.ts, who: m.who, type: m.type, text: m.text, status: m.status, waiting: !!m.waiting, ...(m.meta && JSON.parse(m.meta)) }));

const api = {
  'GET state': () => state(),
  'GET messages': q => messages(String(q.get('id'))),
  'GET properties': () => ({ list: properties.all(), next: properties.nextRef() }),
  'POST properties': b => properties.save(b.p ?? {}, b.id ?? null),
  'POST properties/remove': b => { properties.remove([b.ids].flat()); return {}; },
  'POST properties/samples': () => ({ removed: properties.removeSamples() }),
  'POST properties/status': b => { for (const id of [b.ids].flat()) { const p = properties.get(id); if (p) properties.save({ ...p, status: b.status }, p.id); } return {}; },
  'POST photos': b => properties.addPhoto(b.property, b.data, b.small),
  'POST photos/keep': b => { properties.keepPhotos(b.property, b.ids); return {}; },
  'POST import': b => importer.start(b),
  'GET import': () => importer.drafts() ?? {},
  'POST import/cancel': () => { importer.cancel(); return {}; },
  'POST import/save': b => importer.save(Array.isArray(b.items) ? b.items : []),
  'GET open': async q => ({ chats: await engine.open(q.get('mode') === 'on' ? 'on' : 'test') }),
  'POST catchup': async b => ({ n: await engine.catchUp((Array.isArray(b.ids) ? b.ids : []).map(String)) }),
  'POST write': async b => { await engine.write(String(b.id), b.text); return {}; },
  'GET copy': () => pack({ store, properties, knowledge }),
  'POST copy': b => unpack(b, { store, properties, knowledge, cleanSettings }),
  'GET knowledge': () => knowledge.pages(),
  'POST knowledge': b => ({ file: knowledge.save(b) }),
  'POST knowledge/remove': b => { knowledge.remove(String(b.file)); return {}; },
  'POST ai': async b => {
    const p = MAKERS[b.provider] ? b.provider : 'claude', key = String(b.key ?? '').trim(), looks = /^sk-ant-/.test(key) ? 'claude' : /^gsk_/.test(key) ? 'groq' : /^AIza/.test(key) ? 'gemini' : '';
    if (b.remove) { store.saveKeys({ [p]: undefined }); if (p === 'claude') store.set('claudeSignIn', false); engine.problem('ai'); engine.connect(); return {}; }
    if (/^xai-/.test(key)) throw new Error('That key is for Grok, a different company. A Groq key comes from console.groq.com and starts with gsk_.');
    if (looks && looks !== p) throw new Error(`That is a ${MAKERS[looks]} key. Paste it under ${MAKERS[looks]}.`);
    if (!key && p !== 'claude') throw new Error(`Paste your ${MAKERS[p]} key first.`);
    await makeAI({ ...store.keys, ...(key && { [p]: key }) }, p === 'claude').check(p, store.settings);
    if (key) store.saveKeys({ [p]: key });
    if (p === 'claude') store.set('claudeSignIn', !key && !store.keys.claude);
    engine.problem('ai'); engine.connect(p);
    return {};
  },
  'POST kapso': async b => {
    const key = String(b.key ?? '').trim() || store.keys.kapso;
    if (!key) throw new Error('Paste your Kapso key first.');
    const list = await new WhatsApp({ key }).numbers();
    store.saveKeys({ kapso: key }); engine.problem('whatsapp');
    if (list.length === 1 && store.settings.phoneNumberId !== list[0].id) pick(list[0]); else engine.connect();
    return { numbers: list };
  },
  'POST number': async b => {
    const n = (await new WhatsApp({ key: store.keys.kapso }).numbers()).find(x => x.id === String(b.id));
    if (!n) throw new Error('That number is not in your Kapso account.');
    pick(n); return {};
  },
  'POST settings': b => {
    const old = store.settings, next = store.saveSettings(cleanSettings(b));
    if (old.mode !== next.mode || String(old.testNumbers) !== String(next.testNumbers)) { engine.seen.clear(); store.set('live', engine.lastSync ? engine.now() - 1000 : 0); }   // applies to messages from now on
    return next;
  },
  'POST chat': b => engine.act(String(b.id), String(b.what)) ?? {},
  'POST practise': b => {
    if (b.reset) { store.dropChat('practice'); return {}; }
    const text = String(b.text ?? '').trim().slice(0, 2000);
    if (text) { store.set('practised', true); engine.practise(text, b.as === 'you' ? 'you' : 'customer'); }
    return {};
  }
};
function pick(n) { store.saveSettings({ phoneNumberId: n.id, phoneLabel: n.label }); store.set('live', 0); engine.seen.clear(); engine.connect(); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const BIG = new Set(['/api/import', '/api/copy', '/api/photos']), HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

const server = http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json', more = {}) => {
    const small = Buffer.byteLength(body) > 900 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      ...(ONLINE && { 'Strict-Transport-Security': 'max-age=31536000', 'X-Robots-Tag': 'noindex' }), ...(small && { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }), ...more });
    res.end(small ? gzipSync(body) : body);
  };
  const read = async limit => { let raw = '', n = 0; req.setEncoding('utf8'); for await (const c of req) { raw += c; if ((n += c.length) > limit) return null; } return raw ? JSON.parse(raw) : {}; };
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') return send(200, 'ok', 'text/plain');
    if (!READY) return send(503, 'Almost ready. In your hosting settings, add a variable named PAGE_PASSWORD with a password of at least 10 characters, then deploy again.', 'text/plain; charset=utf-8');
    if (!ONLINE && !HOSTS.has(req.headers.host)) return send(403, '{}');            // stops other websites reaching this page through your browser
    if (url.pathname.startsWith('/api/')) {
      const what = `${req.method} ${url.pathname.slice(5)}`;
      if (req.headers['x-assistant'] !== '1') return send(403, '{}');
      if (what === 'POST enter' && ONLINE) { const b = await read(2000); try { return send(200, '{}', undefined, { 'Set-Cookie': await door.enter(req, b?.password ?? '') }); } catch (e) { return send(400, JSON.stringify({ error: e.message })); } }
      if (!door.open(req)) return send(401, '{"error":"Sign in first."}');
      if (what === 'POST leave') return send(200, '{}', undefined, { 'Set-Cookie': door.leave() });
      const fn = api[what]; if (!fn) return send(404, '{}');
      const arg = req.method === 'POST' ? await read(BIG.has(url.pathname) ? 28e6 : 2e6) : url.searchParams;
      if (!arg) return send(413, '{"error":"This file is too big. The limit is 20 MB."}');
      try { return send(200, JSON.stringify(await fn(arg) ?? {})); } catch (e) { return send(400, JSON.stringify({ error: e.message })); }
    }
    // A photo of a property, for this page only. Its name never changes hands, so the browser may keep it.
    const shot = url.pathname.match(/^\/photo\/([\w-]{12})(\/small)?$/);
    if (shot) {
      if (!door.open(req) || !['same-origin', undefined].includes(req.headers['sec-fetch-site'])) return send(401, 'Sign in first.', 'text/plain');
      const row = properties.photo(shot[1], !!shot[2]); if (!row) return send(404, 'Not found', 'text/plain');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=2592000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Length': row.data.length }); return res.end(row.data);
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[\w-]+\.(html|css|js|svg)$/.test(name)) return send(404, 'Not found', 'text/plain');
    send(200, await readFile(join(ROOT, 'public', name)), TYPES[extname(name)]);
  } catch { if (!res.headersSent) send(404, 'Not found', 'text/plain'); }
});

const page = `http://localhost:${PORT}`;
const open = () => process.argv.includes('--open') && process.platform === 'win32' && spawn('cmd', ['/c', 'start', '', page], { detached: true, stdio: 'ignore' }).unref();
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log('The assistant is already running. Opening its page.'); open(); setTimeout(() => process.exit(0), 1500);
});
server.listen(PORT, ONLINE ? '0.0.0.0' : '127.0.0.1', () => {
  if (READY) ONLINE ? turn() : engine.start();
  if (ONLINE) return console.log(READY ? `The assistant is running on port ${PORT}.${KEPT ? '' : ' WARNING: no volume is connected, nothing is kept after a restart.'}` : 'Not started: add PAGE_PASSWORD (at least 10 characters) to the variables.');
  open(); console.log(`\n  The assistant is running.\n  Control page: ${page}\n\n  Keep this window open. Closing it stops the assistant.\n`);
});

// During an update the old and the new version can overlap for a moment. Only the one whose turn it is reads and answers.
let closing = false; const ME = Math.random().toString(36).slice(2); let going = false;
function turn() {
  if (closing) return;
  const now = store.get('turn'), free = !now || now.me === ME || Date.now() - now.at > 9000;
  if (free) { store.set('turn', { me: ME, at: Date.now() }); if (!going) { going = true; engine.start(); } }
  else if (going) { going = false; engine.stop(); }
  setTimeout(turn, going ? 2000 : 700);
}

// A host stops the program before each update. Replies on their way are finished first, so nobody gets half an answer or two.
async function stop() {
  if (closing) return; closing = true; engine.stop(); server.close();
  for (let i = 0; i < 80 && engine.busy.size; i++) await new Promise(r => setTimeout(r, 100));
  await engine.lock(() => {}); if (store.get('turn')?.me === ME) store.set('turn', null); store.close(); process.exit(0);
}
process.on('SIGTERM', stop); process.on('SIGINT', stop);
process.on('unhandledRejection', e => console.log(new Date().toLocaleTimeString(), 'unexpected', e?.message ?? e));
