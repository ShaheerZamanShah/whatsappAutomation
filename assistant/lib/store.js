// Everything the assistant remembers: settings, chats and messages, kept in the data folder on this computer.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULTS = {
  mode: 'test',            // off | test (only testNumbers) | on (everyone except skipNumbers)
  testNumbers: [],
  skipNumbers: [],
  businessName: 'Naqsha Estates',
  assistantName: 'Zara',
  rules: [
    'Never agree a final price or a discount.',
    'Never promise a possession date.',
    'Never share an owner’s name or number.',
    'Never give legal or tax advice.'
  ],
  collect: [               // the request, a colon, then what must be known before it is passed to you
    'Visit a property: which property, the day, the time, their name',
    'Sell or rent out their own property: area, size, asking price, their name',
    'Reserve a property or pay token money: which property, their name',
    'Look for something that is not on the list: buy or rent, type, area, budget'
  ],
  // how the assistant talks and sells, all set on the Zara page
  tone: 'friendly',        // friendly | professional | respectful | direct
  length: 'medium',        // short | medium | full
  emoji: 'none',           // none | few
  language: 'same',        // same as the customer | English | Roman Urdu | Urdu script
  greeting: '', introduce: true,
  perReply: 3, vague: 'ask', closest: true, invite: true,
  photos: 4,               // how many photos of a property go out at a time, 0 for none
  sharePrice: true, shareBlock: true, shareRef: true,
  // quiet: pass it to you and stop in that chat. stay: pass it to you and keep answering. self: the assistant deals with it alone.
  handle: { unknown: 'stay', discount: 'quiet', complaint: 'quiet', person: 'quiet', request: 'stay', media: 'stay' },
  hours: { on: false, days: [1, 2, 3, 4, 5, 6], from: '10:00', to: '19:00', when: 'inside' },   // when: inside or outside these hours
  stepIn: true,            // your quiet time is over and the customer is still waiting: answer, instead of reminding you
  model: 'claude-haiku-5-5',
  waitSeconds: 6,          // quiet time before answering, so several short messages get one reply
  pauseMinutes: 120,       // how long the assistant stays out of a chat after you reply
  catchUpMinutes: 720,     // messages that came while the program was closed are answered up to this late; older ones are left for you
  perChatHourly: 15,       // stops two bots talking to each other forever
  monthlyLimit: 900,       // Meta gives 1,000 free replies per number per month
  alertNumber: '',
  phoneNumberId: '',
  phoneLabel: ''
};

// 0300 1234567, +92 300 1234567 and 00923001234567 are all the same person.
export function phone(v) {
  let d = String(v ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '92' + d.slice(1);
  return d.replace(/\D/g, '');
}

export class Store {
  constructor(dir) {
    this.dir = dir;
    if (dir !== ':memory:') mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(dir === ':memory:' ? ':memory:' : join(dir, 'assistant.db'));
    this.db.exec(`
      PRAGMA busy_timeout = 4000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS chats(
        id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'wa', name TEXT, phone TEXT, user_id TEXT, conversation TEXT,
        paused_until INTEGER NOT NULL DEFAULT 0, paused_by TEXT, needs TEXT, needs_at INTEGER, opted_out INTEGER NOT NULL DEFAULT 0,
        summary TEXT, updated INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS messages(
        id TEXT PRIMARY KEY, chat TEXT NOT NULL, ts INTEGER NOT NULL, received INTEGER NOT NULL, who TEXT NOT NULL,
        type TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', status TEXT, waiting INTEGER NOT NULL DEFAULT 0, meta TEXT);
      CREATE INDEX IF NOT EXISTS by_chat ON messages(chat, ts);
      CREATE INDEX IF NOT EXISTS by_waiting ON messages(waiting) WHERE waiting = 1;
      CREATE TABLE IF NOT EXISTS properties(id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE COLLATE NOCASE, data TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, property INTEGER NOT NULL, place INTEGER NOT NULL, data BLOB NOT NULL, small BLOB NOT NULL, media TEXT);
      CREATE INDEX IF NOT EXISTS by_property ON photos(property, place);
      CREATE TABLE IF NOT EXISTS sent(id TEXT PRIMARY KEY, ts INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT);`);
    if (!this.db.prepare('PRAGMA table_info(messages)').all().some(c => c.name === 'edited')) this.db.exec('ALTER TABLE messages ADD COLUMN edited INTEGER NOT NULL DEFAULT 0');
    this.cache = new Map();
    this.keyFile = dir === ':memory:' ? null : join(dir, 'keys.json');
    this.memKeys = {};
  }
  q(sql) { let s = this.cache.get(sql); if (!s) this.cache.set(sql, s = this.db.prepare(sql)); return s; }
  get(key, fallback = null) { const r = this.q('SELECT value FROM kv WHERE key = ?').get(key); return r ? JSON.parse(r.value) : fallback; }
  set(key, value) { this.q('INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value)); }

  get settings() {
    const own = this.get('settings', {}), all = { ...DEFAULTS, ...own, handle: { ...DEFAULTS.handle, ...own.handle }, hours: { ...DEFAULTS.hours, ...own.hours } };
    all.rules = all.rules.map(r => typeof r === 'string' ? { text: r, on: true } : r);
    return all;
  }
  saveSettings(patch) { this.set('settings', { ...this.get('settings', {}), ...patch }); return this.settings; }

  // Keys sit in their own file and never go to the control page.
  get keys() {
    if (!this.keyFile) return this.memKeys;
    try { return existsSync(this.keyFile) ? JSON.parse(readFileSync(this.keyFile, 'utf8')) : {}; } catch { return {}; }
  }
  saveKeys(patch) {
    const next = { ...this.keys, ...patch };
    if (!this.keyFile) { this.memKeys = next; return; }
    writeFileSync(this.keyFile + '.tmp', JSON.stringify(next, null, 2), { mode: 0o600 });
    renameSync(this.keyFile + '.tmp', this.keyFile);
  }

  chat(id) { return this.q('SELECT * FROM chats WHERE id = ?').get(id); }
  openChat({ id, kind = 'wa', name, phone, userId, conversation }) {
    this.q(`INSERT INTO chats(id, kind, name, phone, user_id, conversation) VALUES(?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = COALESCE(excluded.name, name), phone = COALESCE(excluded.phone, phone),
      user_id = COALESCE(excluded.user_id, user_id), conversation = COALESCE(excluded.conversation, conversation)`)
      .run(id, kind, name ?? null, phone ?? null, userId ?? null, conversation ?? null);
    return this.chat(id);
  }
  patchChat(id, patch) {
    const k = Object.keys(patch);
    this.q(`UPDATE chats SET ${k.map(x => x + ' = ?').join(', ')} WHERE id = ?`).run(...k.map(x => patch[x] ?? null), id);
  }
  chats() {
    return this.q(`SELECT c.*, m.text AS last_text, m.type AS last_type, m.who AS last_who, m.ts AS last_ts FROM chats c
      JOIN messages m ON m.id = (SELECT id FROM messages WHERE chat = c.id ORDER BY ts / 1000 DESC, received DESC, rowid DESC LIMIT 1)
      WHERE c.kind = 'wa' ORDER BY (c.needs IS NOT NULL) DESC, m.ts DESC LIMIT 200`).all();
  }
  dropChat(id) { this.q('DELETE FROM messages WHERE chat = ?').run(id); this.q('DELETE FROM chats WHERE id = ?').run(id); }

  message(id) { return this.q('SELECT * FROM messages WHERE id = ?').get(id); }
  addMessage({ id, chat, ts, received, who, type, text, status, waiting, meta }) {
    this.q('INSERT OR IGNORE INTO messages(id, chat, ts, received, who, type, text, status, waiting, meta) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, chat, ts, received, who, type, text ?? '', status ?? null, waiting ? 1 : 0, meta ? JSON.stringify(meta) : null);
    this.q('UPDATE chats SET updated = MAX(updated, ?) WHERE id = ?').run(ts, chat);
  }
  patchMessage(id, text, status) { this.q('UPDATE messages SET text = ?, status = ? WHERE id = ?').run(text ?? '', status ?? null, id); }
  editMessage(id, text) { this.q('UPDATE messages SET text = ?, edited = 1 WHERE id = ?').run(text, id); }
  eraseMessage(id) { this.q("UPDATE messages SET type = 'deleted', text = '', waiting = 0, meta = NULL WHERE id = ?").run(id); }
  dropMessage(id) { this.q('DELETE FROM messages WHERE id = ?').run(id); }
  // Handing a chat back: whatever the customer wrote since the last reply is waiting for an answer again.
  reopen(chat, since) {
    const left = []; for (const m of this.history(chat).reverse()) { if (m.type === 'deleted') continue; if (m.who !== 'customer') break; left.push(m); }
    if (!left.some(m => m.type !== 'sticker')) return 0;
    let n = 0; for (const m of left) if (m.ts >= since) { this.q('UPDATE messages SET waiting = 1 WHERE id = ?').run(m.id); n++; }
    return n;
  }
  // Handed over although you wrote last ("one minute"): the customer's last words are looked at again, in case they are still open.
  reopenLast(chat, since) {
    const all = this.history(chat).filter(m => m.type !== 'deleted'), i = all.findLastIndex(m => m.who === 'customer'), left = []; if (i < 0 || all.at(-1).who !== 'you') return 0;
    for (let k = i; k >= 0 && all[k].who === 'customer'; k--) left.push(all[k]);
    for (const m of left) if (m.ts >= since) this.q('UPDATE messages SET waiting = 1 WHERE id = ?').run(m.id);
    return left.filter(m => m.ts >= since).length;
  }
  // WhatsApp times are whole seconds, so within one second the order of arrival decides.
  history(chat, limit = 40) { return this.q('SELECT * FROM messages WHERE chat = ? ORDER BY ts / 1000 DESC, received DESC, rowid DESC LIMIT ?').all(chat, limit).reverse(); }
  waiting(chat) { return this.q('SELECT * FROM messages WHERE chat = ? AND waiting = 1 ORDER BY ts / 1000, received, rowid').all(chat); }
  waitingChats() { return this.q('SELECT DISTINCT chat FROM messages WHERE waiting = 1').all().map(r => r.chat); }
  settle(ids) { for (const id of ids) this.q('UPDATE messages SET waiting = 0 WHERE id = ?').run(id); }

  markSent(id, ts) { this.q('INSERT OR IGNORE INTO sent(id, ts) VALUES(?, ?)').run(id, ts); }
  wasSent(id) { return !!this.q('SELECT 1 FROM sent WHERE id = ?').get(id); }
  sentSince(ts) { return this.q('SELECT COUNT(*) AS n FROM sent WHERE ts >= ?').get(ts).n; }
  spend(month, add = 0) { const v = this.get('spend ' + month, 0) + add; if (add) this.set('spend ' + month, v); return v; }
  // How long people usually wait for a reply: the middle one of the last 20, in milliseconds.
  usual() { const a = this.q("SELECT meta FROM messages WHERE who = 'assistant' AND meta LIKE '%\"took\":%' ORDER BY ts DESC LIMIT 20").all().map(m => JSON.parse(m.meta).took).filter(t => t > 0 && t < 10 * 60e3).sort((a, b) => a - b); return a.length ? a[a.length >> 1] : 0; }
  lastFrom(chat, who) { return this.q('SELECT MAX(ts) AS ts FROM messages WHERE chat = ? AND who = ?').get(chat, who).ts ?? 0; }
  repliesSince(chat, ts) { return this.q("SELECT COUNT(*) AS n FROM messages WHERE chat = ? AND who = 'assistant' AND type != 'image' AND ts >= ?").get(chat, ts).n; }
  photosSent(chat) { return this.q("SELECT meta FROM messages WHERE chat = ? AND who = 'assistant' AND type = 'image' AND meta IS NOT NULL").all(chat).map(m => JSON.parse(m.meta)); }
  endedPauses(now) { return this.q('SELECT * FROM chats WHERE paused_until > 0 AND paused_until <= ?').all(now); }
  close() { this.db.close(); }
}
