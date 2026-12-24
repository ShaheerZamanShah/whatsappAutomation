// Decides what happens to every message: wait, answer, step aside, or tell the owner.
import { phone } from './store.js';
import { caption } from './retrieve.js';
import { noPhotos, Stopped } from './ai.js';

const MIN = 60e3, HOUR = 60 * MIN;
const STOP = /^(stop|unsubscribe|stop (messages?|replies)|band kar(o|en|ein|do)|بند کر(و|یں|دیں)?)[.! ]*$/i;
const START = /^(start|shuru|shuru kar(o|en|ein)|شروع)[.! ]*$/i;
const ACK = /^(ok(ay|k)?|k|thanks?( you)?|thx|shukriya|shukria|jazak ?allah.*|ji+|jee+|han|haan|theek( hai| he)?|thik( hai)?|acha|great|done|noted|شکریہ|ٹھیک ہے|جی|اچھا|[\p{Extended_Pictographic}‍️\s])+[.! ]*$/iu;
// What people write before the real message, and messages that stop in the middle of a sentence.
const HELLO = /^(hi+|hey+|hello+|hy|slm|sala+m|a\.?o\.?a|a?ss?ala+m.{0,28}|السلام علیکم.*|سلام|good (morning|evening|afternoon)|bhai|sir|madam|dear|listen|suni(ye|ay|en))[\s.!,]*$/i, OPEN = /([,:&-]|\.\.\.?|…|(^|\s)(and|or|for|with|to|the|a|aur|ya|ka|ke|ki|اور|یا|کا|کے|کی))\s*$/i;
const bare = t => String(t ?? '').replace(/[^\p{L}\p{N}]/gu, '') || String(t ?? '').trim();      // to recognise our own text even when WhatsApp lists it with other spaces or signs
const LATE = 'Wrote while the assistant was off', LEFT = 'Still waiting for your reply', SOFT = new Set([LATE, LEFT]);      // reminders, replaced by anything more exact
const STOPPED = 'Theek hai, aap ko yahan automatic replies nahi aayenge.\nYou will not get automatic replies here any more. Send START to turn them back on.';
const STARTED = 'Automatic replies are back on. Aap kya jaanna chahte hain?';

export class Engine {
  constructor({ store, knowledge, properties = { all: () => [] }, makeAI, makeWhatsApp, log = () => {}, speed = 1 }) {
    Object.assign(this, { store, knowledge, properties, log, speed });
    this.handed = new Set(); this.turns = {};
    this.makeAI = makeAI; this.makeWhatsApp = makeWhatsApp;
    this.read = new Map(); this.thinking = new Map(); this.flying = new Map(); this.active = 0;
    this.seen = new Set(); this.busy = new Set(); this.tries = new Map(); this.attempts = new Map(); this.problems = {};
    this.queue = Promise.resolve(); this.lastSync = 0; this.fails = 0;
    for (const x of [store.get('sending')].flat().filter(Boolean)) this.attempts.set(x.chat, [...(this.attempts.get(x.chat) ?? []), x]);      // replies that were going out when the program was cut off
    this.connect();
  }

  connect(fresh) {                  // fresh: the AI whose key was just checked
    const { keys, settings } = this.store, ai = this.makeAI(keys);
    this.ai = this.ai ? ai.keep(this.ai, fresh) : ai;
    this.wa = keys.kapso && settings.phoneNumberId ? this.makeWhatsApp(keys.kapso, settings.phoneNumberId) : null; this.read.clear();
  }

  now() { return Date.now() + (this.wa?.skew ?? 0); }
  month() { const d = new Date(this.now() + 5 * HOUR); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth()) - 5 * HOUR; }      // Pakistan time, wherever this runs
  // One at a time, so a reply and a fresh check for your own messages can never overlap.
  lock(fn) { const run = this.queue.then(fn, fn); this.queue = run.catch(() => {}); return run; }
  // Within one chat, two replies can never overlap. Always taken before the lock above, never inside it.
  turn(id, fn) { const run = (this.turns[id] ?? Promise.resolve()).then(fn, fn), end = run.catch(() => {}).then(() => { if (this.turns[id] === end) delete this.turns[id]; }); this.turns[id] = end; return run; }
  sleep(ms) { return new Promise(r => setTimeout(r, ms * this.speed)); }
  problem(where, text) { if (text) this.problems[where] = { text, at: Date.now() }; else delete this.problems[where]; }

  start() {
    this.running = true;
    const loop = async (fn, every) => { while (this.running) { try { await fn(); } catch (e) { this.log('error', e); } await this.sleep(every()); } };
    loop(() => this.sync(), () => this.pace());
    loop(() => { this.sweep(); this.work(); }, () => 200);
  }
  // How long until WhatsApp is looked at again: soonest while someone is chatting. Kapso allows 100 calls a minute, so it slows down before they run out.
  pace() {
    if (this.fails) return Math.min(60e3, 3000 * 2 ** this.fails);
    const left = this.wa?.left ?? 100; return left < 15 ? 5000 : left < 40 ? 2500 : Date.now() - this.active < 10 * MIN ? 800 : 1500;
  }
  stop() { this.running = false; }

  /* ---------- reading WhatsApp ---------- */

  async sync() {
    if (!this.wa || this.store.settings.mode === 'off') { this.read.clear(); return; }
    try { await this.lock(() => this.pull()); this.fails = 0; this.lastSync = Date.now(); this.problem('whatsapp'); if (Date.now() - (this.problems.twin?.at ?? Infinity) > HOUR) this.problem('twin'); }
    catch (e) { this.fails++; if (this.fails > 1 || !e.retry) this.problem('whatsapp', e.message); this.log('sync', e.message); }
  }

  async pull() {
    let after = null, fresh = [];
    for (let i = 0; i < 6; i++) {
      const p = await this.wa.page({ after });
      if (!this.store.get('live')) this.store.set('live', this.now() - 5000);   // set on WhatsApp's clock; older messages are never answered
      const unseen = p.messages.filter(m => !this.seen.has(m.id) && !this.store.message(m.id));
      fresh.push(...p.messages);
      if (!unseen.length || !p.after || p.raw < 50) break;
      after = p.after;
    }
    for (const m of fresh.reverse()) this.take(m);
  }

  // The earlier part of a chat, fetched once. After that the regular look at WhatsApp brings everything new.
  known(chat) {
    if (!this.read.has(chat.id)) { const p = this.patient(() => this.lock(() => this.refresh(chat))); this.read.set(chat.id, p); p.catch(() => this.read.delete(chat.id)); }
    return this.read.get(chat.id);
  }
  // The last messages of one chat, straight from WhatsApp, so replies always use the full picture.
  async refresh(chat) {
    if (!this.wa || chat.kind !== 'wa' || !chat.conversation) return;
    const p = await this.wa.page({ conversation: chat.conversation, limit: 40 });
    for (const m of p.messages.reverse()) this.take(m);
  }

  take(m) {
    const s = this.store, id = m.phone || m.userId, known = s.message(m.id);
    if (m.changes) {                                            // someone deleted or edited an earlier message
      const old = s.message(m.changes);
      this.remember(m.id);
      if (known) s.dropMessage(m.id);
      if (old && m.type === 'revoke' && old.type !== 'deleted') s.eraseMessage(old.id);
      if (old && m.type === 'edit' && m.text && old.type !== 'deleted') s.editMessage(old.id, m.text);
      return;
    }
    if (known) {
      if (known.type === 'deleted') return;
      if (known.edited) m = { ...m, text: known.text };         // the list still carries the text from before the edit
      if ((m.text && m.text !== known.text) || (m.status && m.status !== known.status)) {
        s.patchMessage(m.id, m.text || known.text, m.status ?? known.status);
        if (m.status === 'failed' && known.status !== 'failed' && known.who === 'assistant') this.flag(known.chat, 'A reply could not be delivered');
      }
      return;
    }
    if (this.seen.has(m.id)) return;
    const why = this.allowed(id);
    if (why || (s.wasSent(m.id) && m.dir === 'out')) { this.remember(m.id); return; }   // people the assistant doesn't handle are never saved

    if (m.dir === 'out' && m.origin !== 'business_app' && this.flying.has(id)) return;      // most likely the reply that is going out right now. Once it is confirmed, the next look knows it.

    const now = this.now(), chat = s.openChat({ id, name: m.name, phone: m.phone, userId: m.userId, conversation: m.conversation });
    if (m.dir === 'in') {
      const live = m.ts >= s.get('live', 0), age = now - m.ts, fresh = live && (age <= 20 * MIN || (age <= Math.min(23 * HOUR, s.settings.catchUpMinutes * MIN) && !ACK.test(m.text)));
      s.addMessage({ id: m.id, chat: id, ts: m.ts, received: Date.now(), who: 'customer', type: m.type, text: m.text, status: m.status, waiting: fresh });
      if (fresh) { this.active = Date.now(); if ((this.tries.get(id) ?? 0) < 2) this.thinking.get(id)?.abort(); }      // they wrote more, so the answer being thought up is already out of date
      if (live && !fresh && now - m.ts < 24 * HOUR && chat.paused_until <= now && !ACK.test(m.text) && m.type !== 'sticker') this.flag(id, LATE, true);
      return;
    }
    const ours = m.origin !== 'business_app' && this.tried(id).find(a => !a.id && (a.type ?? 'text') === m.type && (m.type === 'image' || bare(a.text) === bare(m.text)) && Math.abs(now - a.at) < 5 * MIN);
    const machine = !ours && m.origin === 'cloud_api', before = machine && m.ts < s.get('live', 0);      // sent by a program, but not by this one
    s.addMessage({ id: m.id, chat: id, ts: m.ts, received: Date.now(), who: ours || before ? 'assistant' : 'you', type: m.type, text: m.text, status: m.status, meta: ours?.meta });
    if (before) return;                                                                                // from the time another copy looked after this number
    if (machine) this.problem('twin', 'Another copy of the assistant, or another tool in Kapso, is also writing to your customers. Keep only one switched on, or people get two answers.');
    if (ours) { s.markSent(m.id, m.ts); ours.id = m.id; if (m.type !== 'image') s.settle(ours.answers ?? s.waiting(id).filter(x => x.ts <= m.ts).map(x => x.id)); } else this.ownerReplied(id, m.ts);
  }

  remember(id) { this.seen.add(id); if (this.seen.size > 5000) this.seen = new Set([...this.seen].slice(-2500)); }

  ownerReplied(id, ts) {
    const s = this.store, until = ts + s.settings.pauseMinutes * MIN, chat = s.chat(id);
    // Anything the customer wrote before your reply is yours now; anything after it stays quiet too.
    s.settle(s.waiting(id).filter(m => m.ts <= ts).map(m => m.id));
    if (chat.needs && (ts >= chat.needs_at || ts >= s.lastFrom(id, 'customer'))) s.patchChat(id, { needs: null, needs_at: null });
    if (until > this.now() && until > chat.paused_until) s.patchChat(id, { paused_until: until, paused_by: 'you' });
  }

  /* ---------- who gets an answer ---------- */

  // Is the assistant working now? The hours are set on the Zara page, in Pakistan time.
  awake(now = this.now()) {
    const h = this.store.settings.hours; if (!h.on) return true;
    const at = new Date(now + 5 * HOUR), day = at.getUTCDay(), t = at.toISOString().slice(11, 16), night = h.from > h.to;
    const inside = night ? (t >= h.from && h.days.includes(day)) || (t < h.to && h.days.includes((day + 6) % 7)) : h.days.includes(day) && t >= h.from && t < h.to;
    return h.when === 'outside' ? !inside : inside;
  }

  allowed(id) {
    const s = this.store.settings;
    if (s.mode === 'off') return 'off';
    if (s.skipNumbers.includes(id)) return 'skip';
    if (s.mode === 'test' && !s.testNumbers.includes(id)) return 'not a test number';
    return null;
  }
  gate(chat) {
    if (chat.kind === 'wa') { const why = this.allowed(chat.id); if (why) return why; }
    return chat.paused_until > this.now() ? 'paused' : null;
  }

  flag(id, needs, quiet = false) {
    const chat = this.store.chat(id), old = chat.needs?.split('\n') ?? [], first = !old.includes(needs);
    this.store.patchChat(id, { needs: [...old.filter(x => x !== needs && !SOFT.has(x)), needs].slice(-3).join('\n'), needs_at: this.now() });
    if (first && !quiet && chat.kind === 'wa') this.alert(chat, needs);
  }

  alert(chat, needs) {
    const to = phone(this.store.settings.alertNumber);
    if (!to || !this.wa || to === chat.id) return;
    const text = `${chat.name || '+' + chat.id} needs you: ${needs}${chat.summary ? `\n${chat.summary}` : ''}${chat.phone ? `\nhttps://wa.me/${chat.phone}` : ''}`;
    this.lock(async () => { const id = await this.wa.send({ phone: to }, text); this.store.markSent(id, this.now()); })
      .then(() => this.problem('alert'), e => this.problem('alert', e.code === '131047' ? 'Alerts to your other phone are paused. Send any message from it to this number to switch them on for 24 hours.' : 'An alert to your other phone was not sent. ' + e.message));
  }

  // When your quiet time is over and the customer wrote last: the assistant steps in, or you get a reminder.
  sweep() {
    const now = this.now(), s = this.store;
    for (const c of s.endedPauses(now)) {
      s.patchChat(c.id, { paused_until: 0, paused_by: null });
      if (c.kind !== 'wa' || c.paused_by === 'handover' || this.allowed(c.id) || !this.unanswered(c.id)) continue;
      if (s.settings.stepIn && s.reopen(c.id, now - 23 * HOUR)) { if (SOFT.has(c.needs)) s.patchChat(c.id, { needs: null, needs_at: null }); } else if (!c.needs) this.flag(c.id, LEFT);
    }
  }

  // The customer wrote last and it needs a reply. Gives the time of their first unanswered message.
  unanswered(id) {
    let first = 0, real = false; const now = this.now();
    for (const m of this.store.history(id, 30).reverse()) { if (m.type === 'deleted') continue; if (m.who !== 'customer') break; first = m.ts; if (m.type !== 'sticker' && !ACK.test(m.text)) real = true; }
    return real && first ? { since: first, late: now - this.store.lastFrom(id, 'customer') > 23 * HOUR } : null;       // after a day WhatsApp only lets you write from the phone
  }

  /* ---------- answering ---------- */

  work() {
    for (const id of this.store.waitingChats()) {
      if (this.busy.has(id)) continue;
      const chat = this.store.chat(id), list = this.store.waiting(id), gate = this.gate(chat);
      if (gate) { this.store.settle(list.map(m => m.id)); this.tries.delete(id); continue; }
      if (chat.kind === 'wa' && !this.awake()) { if (this.now() - list.at(-1).ts > 23 * HOUR) { this.store.settle(list.map(m => m.id)); this.flag(id, LEFT, true); } continue; }   // answered when the assistant's hours begin
      if (chat.kind === 'wa') this.known(chat);
      // A finished message is answered soon. If they do write more, the answer starts again, and from then on she lets them finish first.
      const now = Date.now(), last = list.at(-1), most = (chat.kind === 'sim' ? 1 : this.store.settings.waitSeconds) * 1000 * this.speed;
      const quiet = most * (chat.kind === 'sim' ? 1 : this.tries.has(id) ? 3 / 4 : this.finished(id, list) ? 1 / 4 : 1 / 2), age = m => Math.max(now - m.received, this.now() - m.ts - 1000);      // WhatsApp's times are whole seconds
      const hearing = list.some(m => m.type === 'audio' && !m.text && now - m.received < 25e3 * this.speed);   // voice notes take a moment to turn into text
      if (hearing || (age(last) < quiet && age(list[0]) < most * 4)) continue;
      this.busy.add(id);
      this.answer(id).catch(e => { this.log('answer', e); this.store.settle(list.map(m => m.id)); this.flag(id, 'The assistant could not answer: ' + e.message); })
        .finally(() => { this.busy.delete(id); if (!this.store.waiting(id).length) this.handed.delete(id); });
    }
  }

  // Is this everything they want to say for now?
  finished(id, list) {
    const m = list.at(-1), said = (m.text ?? '').trim(); if (m.type !== 'text' || list.length > 2 || HELLO.test(said) || OPEN.test(said)) return false;
    if (said.length > 60 || /[?؟.!۔]$/.test(said) || said.split(/\s+/).length > 2) return true;
    const before = this.store.history(id, 6).findLast(x => x.who !== 'customer'); return before?.who === 'assistant' && /[?؟]\s*$/.test(before.text);       // "Lahore" after "Which city?"
  }

  async answer(id) {
    const s = this.store, cfg = s.settings;
    let chat = s.chat(id);
    if (chat.kind === 'wa') await this.known(chat);
    chat = s.chat(id);
    const batch = s.waiting(id), ids = new Set(batch.map(m => m.id));
    if (!batch.length || this.gate(chat)) return;
    const text = batch.at(-1).text;

    if (STOP.test(text)) { await this.say(id, STOPPED, ids, { reason: 'Asked to stop' }); s.patchChat(id, { opted_out: 1 }); return; }
    if (START.test(text) && chat.opted_out) { s.patchChat(id, { opted_out: 0 }); await this.say(id, STARTED, ids, { reason: 'Asked to start again' }); return; }
    if (chat.opted_out || batch.every(m => m.type === 'sticker')) { s.settle(ids); return; }

    if (chat.kind === 'wa') {
      if (s.sentSince(this.month()) >= cfg.monthlyLimit) { s.settle(ids); this.problem('limit', `The assistant reached your limit of ${cfg.monthlyLimit} replies this month and has stopped answering. Raise it on the Zara page.`); this.flag(id, 'Monthly reply limit reached', true); return; }
      this.problem('limit');
      if (s.repliesSince(id, this.now() - HOUR) >= cfg.perChatHourly) { s.settle(ids); this.hold(id, 'Very long chat, or another automatic system'); return; }
      this.wa.typing(batch.at(-1).id).catch(() => {});
    }

    const knowledge = this.knowledge.pages(), stop = new AbortController(), began = Date.now();
    let out; this.thinking.set(id, stop);
    try {
      out = await this.patient(() => this.ai.reply({ signal: stop.signal, settings: cfg, knowledge, properties: this.properties.all(), messages: s.history(id, 60), waiting: batch, name: chat.name, now: this.now(), patient: fn => this.patient(fn), handed: this.handed.has(id), passed: chat.needs?.split('\n').filter(x => !SOFT.has(x)).join('; ') }));
      this.problem('ai'); s.spend(this.month(), out.cost);
    } catch (e) { if (!(e instanceof Stopped)) { this.problem('ai', e.message); throw e; } } finally { this.thinking.delete(id); }
    if (stop.signal.aborted) { this.tries.set(id, (this.tries.get(id) ?? 0) + 1); return; }                 // start again with everything they said
    const thought = Date.now() - began;
    if (out.photos?.length) await this.upload(this.choose(id, out.photos, batch[0].id), chat);       // before taking the lock, so other chats don't wait for it

    await this.patient(() => this.turn(id, async () => {
      if (chat.kind === 'wa') await this.lock(() => this.pull());      // did you reply, or did they write more, while the AI was thinking?
      if (this.gate(s.chat(id))) { this.tries.delete(id); return; }
      const n = this.tries.get(id) ?? 0;
      if (n < 2 && s.waiting(id).some(m => !ids.has(m.id))) { this.tries.set(id, n + 1); return; }   // start again with everything they said
      this.tries.delete(id);
      if (out.summary) s.patchChat(id, { summary: out.summary });
      const about = [...new Set(out.refs.map(r => r.toUpperCase()))].filter(r => this.properties.all().some(p => p.ref.toUpperCase() === r));
      const last = batch.at(-1).ts, meta = { took: () => this.now() - last, reason: out.reason, action: out.action, ...(about.length && { refs: about }), ...(out.near && { near: out.near }), ...(out.questions.length > 1 && { questions: out.questions }), ...(out.request && { request: out.request, missing: out.missing.length }) };
      if (out.photos?.length) await this.showPhotos(id, out, batch[0].id);
      if (out.reply) { await this.deliver(id, out.reply, meta, ids); if (chat.kind === 'wa') this.log('replied', `after ${((this.now() - last) / 1000).toFixed(1)} s, the AI took ${(thought / 1000).toFixed(1)} s (${out.by ?? ''})`); }
      s.settle(ids);
      if (out.action === 'answer' && SOFT.has(s.chat(id).needs)) s.patchChat(id, { needs: null, needs_at: null });
      if (out.action === 'handover') {
        const text = out.request && out.details ? `${out.request}: ${out.details}${out.missing.length ? ` (not known: ${out.missing.join(', ')})` : ''}` : out.reason || 'Needs a person';
        if (cfg.handle[out.topic] === 'stay') this.flag(id, text); else this.hold(id, text);
      }
      if (out.team && cfg.handle.unknown !== 'self') { const text = 'They were told you will check: ' + out.team; if (cfg.handle.unknown === 'stay') this.flag(id, text); else this.hold(id, text); }
      if (out.action === 'personal') this.hold(id, 'Looks personal, so nothing was sent', true);
    }));
    if (cfg.photos > 0 && this.wa?.left > 50) this.upload(this.choose(id, out.refs, ''), chat).catch(() => {});      // they may ask for photos of these next, so those are made ready now
  }

  hold(id, reason, quiet = false) {
    this.store.patchChat(id, { paused_until: this.now() + this.store.settings.pauseMinutes * MIN, paused_by: 'handover' });
    this.flag(id, reason, quiet);
  }

  say(id, text, ids, meta) { return this.patient(() => this.turn(id, async () => { if (this.gate(this.store.chat(id))) return; await this.deliver(id, text, meta, ids); this.store.settle(ids); })); }

  async deliver(id, text, meta, ids) {                 // ids: the messages this is the answer to
    const s = this.store, chat = s.chat(id), ts = this.now();
    let mid = `sim.${ts}.${Math.random().toString(36).slice(2, 8)}`;
    if (chat.kind === 'wa') {
      const before = this.tried(id).find(a => a.text === text && (a.type ?? 'text') === 'text');
      if (before) {                                                       // an earlier try may have gone out even though it reported an error
        await this.lock(() => this.pull()); this.attempts.set(id, this.tried(id).filter(a => a !== before));
        if (before.id) return;
      }
      mid = await this.sending(id, { type: 'text', text, answers: [...ids] }, () => this.wa.send(chat, text));
    }
    s.addMessage({ id: mid, chat: id, ts, received: Date.now(), who: 'assistant', type: 'text', text, status: 'sent', meta: { ...meta, took: chat.kind === 'wa' ? meta?.took?.() : undefined } });
  }
  tried(id) { return (this.attempts.get(id) ?? []).filter(a => this.now() - a.at < 5 * MIN); }
  // Remembers what is going out until WhatsApp confirms it, so its copy in the chat is never taken for a message of yours.
  async sending(id, what, go) {
    const mine = { ...what, at: this.now(), id: null }, note = () => this.store.set('sending', [...this.attempts].flatMap(([chat]) => this.tried(chat).filter(a => !a.id).map(a => ({ ...a, chat }))));
    this.attempts.set(id, [...this.tried(id), mine]); note(); this.flying.set(id, (this.flying.get(id) ?? 0) + 1);
    try { const mid = await go(); this.store.markSent(mid, mine.at); this.attempts.set(id, this.tried(id).filter(a => a !== mine)); note(); return mid; }
    finally { const n = this.flying.get(id) - 1; if (n) this.flying.set(id, n); else this.flying.delete(id); }
  }

  /* ---------- photos ---------- */

  // The next photos this person has not seen, as many as you chose. to: the message being answered, so a reply that has to be tried again does not bring the same photos twice.
  choose(id, refs, to) {
    const s = this.store, sent = s.photosSent(id), seen = new Set(sent.map(x => x.photo)), now = new Set(sent.filter(x => x.to === to).map(x => x.photo)), room = s.settings.monthlyLimit - s.sentSince(this.month()) - 1;
    const list = refs.map(r => this.properties.byRef(r)).filter(p => p?.photos.length).slice(0, 3), most = s.settings.photos, share = i => Math.max(1, Math.floor(most / list.length) + (i < most % list.length ? 1 : 0));      // your number is for all of them together
    const all = list.flatMap((p, n) => { const left = p.photos.filter(x => !now.has(x)), fresh = left.filter(x => !seen.has(x)), done = p.photos.length - left.length; return (fresh.length || done ? fresh : left).slice(0, Math.max(0, share(n) - done)).map((photo, i) => ({ photo, ref: p.ref, text: i || done ? '' : caption(p, s.settings) })); });
    return s.chat(id).kind === 'wa' ? all.slice(0, Math.max(0, room)) : all;
  }
  async upload(list, chat, again = false) {
    if (chat.kind !== 'wa') return;
    await Promise.all(list.map(async x => { const row = this.properties.photo(x.photo), m = row?.media && JSON.parse(row.media), number = this.store.settings.phoneNumberId;
      if (!row || (!again && m?.number === number && Date.now() - m.at < 25 * 24 * HOUR)) return;
      try { this.properties.setMedia(x.photo, { id: await this.patient(() => this.wa.upload(row.data), 1), number, at: Date.now() }); } catch (e) { this.properties.setMedia(x.photo, null); this.log('photo', e); } }));
  }
  // Photos go out first and the reply follows, so the question at its end is the last thing they read.
  async showPhotos(id, out, to) {
    const s = this.store, chat = s.chat(id), list = this.choose(id, out.photos, to); let went = s.photosSent(id).filter(x => x.to === to).length;
    for (const x of list) if (await this.sendPhoto(id, chat, { ...x, to })) went++; else break;
    if (!went) { this.flag(id, `Photos of ${out.photos.join(', ')} could not be sent. Please send them from your phone`); Object.assign(out, noPhotos(out, true)); }
    else if (list.length && chat.kind === 'wa') await this.sleep(1200);                       // gives the photos a head start, WhatsApp needs a moment for them
  }
  async sendPhoto(id, chat, x) {
    const s = this.store, ts = this.now(), meta = { photo: x.photo, refs: [x.ref], to: x.to };
    let mid = `sim.${ts}.${Math.random().toString(36).slice(2, 8)}`;
    if (chat.kind === 'wa') for (let again = false; ; again = true) {
      const media = JSON.parse(this.properties.photo(x.photo)?.media ?? 'null')?.id; if (!media) return false;
      try { mid = await this.sending(id, { type: 'image', text: x.text, meta }, () => this.wa.sendPhoto(chat, media, x.text)); break; }
      catch (e) {
        this.log('photo', e); const mine = this.tried(id).findLast(a => a.meta === meta);
        if (e.retry) { await this.sleep(1500); await this.lock(() => this.pull()).catch(() => {}); return !!mine?.id; }          // unclear: look in the chat, and never send it twice
        this.attempts.set(id, this.tried(id).filter(a => a !== mine)); if (again) return false;
        await this.upload([x], chat, true);                                                        // WhatsApp may have dropped the uploaded copy
      }
    }
    s.addMessage({ id: mid, chat: id, ts, received: Date.now(), who: 'assistant', type: 'image', text: x.text, status: 'sent', meta }); return true;
  }

  async patient(fn, tries = 3) {
    for (let i = 0, waited = 0; ;) {
      try { return await fn(); } catch (e) {
        if (!e.retry || (e.wait ? waited > 180e3 : i >= tries)) throw e;
        const wait = e.wait || [1000, 6000, 20000][i++]; if (e.wait) waited += wait;
        this.log('retry', e.message); await this.sleep(wait);
      }
    }
  }

  /* ---------- buttons on the control page ---------- */

  act(id, what) {
    const s = this.store, chat = s.chat(id);
    if (!chat) return;
    if (what === 'pause') s.patchChat(id, { paused_until: this.now() + s.settings.pauseMinutes * MIN, paused_by: 'button' });
    // Handing over: whatever the customer is still waiting for gets an answer now, also when you wrote last but did not settle it.
    if (what === 'resume') {
      s.patchChat(id, { paused_until: 0, paused_by: null, needs: null, needs_at: null, opted_out: 0 });
      const since = this.now() - 23 * HOUR, by = this.store.history(id).filter(m => m.type !== 'deleted').at(-1);
      const n = s.reopen(id, since) || (by?.who === 'you' ? s.reopenLast(id, since) : 0); if (n) this.handed.add(id);
      return { waiting: n };
    }
    if (what === 'done') s.patchChat(id, { needs: null, needs_at: null });
    if (what === 'skip') { s.saveSettings({ skipNumbers: [...new Set([...s.settings.skipNumbers, id])] }); s.dropChat(id); }
  }

  // You write from the page instead of the phone. It counts as your own reply, so the assistant steps aside.
  async write(id, text) {
    const s = this.store, chat = s.chat(id); text = String(text ?? '').trim().slice(0, 4000);
    if (!chat || !text) return;
    if (chat.kind !== 'wa') return this.practise(text, 'you');
    if (!this.wa) throw new Error('WhatsApp is not connected yet.');
    if (this.now() - s.lastFrom(id, 'customer') > 24 * HOUR) throw new Error('Their last message is more than 24 hours old, so WhatsApp only lets you write from your phone.');
    await this.turn(id, () => this.lock(async () => {
      const ts = this.now(); let mid;
      try { mid = await this.wa.send(chat, text); } catch (e) { if (e.retry) await this.pull().catch(() => {}); throw new Error(e.retry ? 'WhatsApp did not answer. Check the chat before you send it again.' : 'Not sent. ' + e.message); }
      s.markSent(mid, ts); s.addMessage({ id: mid, chat: id, ts, received: Date.now(), who: 'you', type: 'text', text, status: 'sent' }); this.ownerReplied(id, ts);
    }));
  }

  // Everyone whose last message has no reply yet, read straight from WhatsApp. Used before switching the assistant on.
  async open(mode = this.store.settings.mode) {
    if (!this.wa) return []; const s = this.store.settings, seen = new Map(), now = this.now(); let after = null;
    for (let i = 0; i < 4; i++) { const p = await this.wa.page({ after }); for (const m of p.messages) { if (m.changes) continue; const id = m.phone || m.userId, c = seen.get(id) ?? seen.set(id, { id, name: m.name, list: [], shut: false }).get(id); c.name ??= m.name; if (m.dir !== 'in') c.shut = true; else if (!c.shut) c.list.push(m); } after = p.after; if (!after || now - (p.messages.at(-1)?.ts ?? 0) > 23 * HOUR) break; }
    return [...seen.values()].filter(c => c.list.some(m => now - m.ts < 23 * HOUR && m.type !== 'sticker' && !ACK.test(m.text ?? '')) && !s.skipNumbers.includes(c.id) && (mode === 'on' || s.testNumbers.includes(c.id))).map(c => ({ id: c.id, name: c.name, text: c.list[0].text, type: c.list[0].type, ts: c.list[0].ts, n: c.list.length }));
  }
  async catchUp(ids) {
    this.seen.clear(); await this.lock(async () => { let after = null, all = []; for (let i = 0; i < 4; i++) { const p = await this.wa.page({ after }); all.push(...p.messages); after = p.after; if (!after) break; } for (const m of all.reverse()) this.take(m); }).catch(e => this.log('catch up', e));
    let n = 0; for (const id of ids) if (this.store.chat(id) && !this.allowed(id) && this.act(id, 'resume')?.waiting) n++;
    return n;
  }

  // The practice chat uses exactly the same steps, without WhatsApp.
  practise(text, as) {
    const id = 'practice', s = this.store, ts = this.now();
    s.openChat({ id, kind: 'sim', name: 'Practice customer' });
    const msg = { id: `sim.${ts}.${Math.random().toString(36).slice(2, 8)}`, chat: id, ts, received: Date.now(), type: 'text', text };
    if (as === 'you') { s.addMessage({ ...msg, who: 'you' }); this.ownerReplied(id, ts); }
    else s.addMessage({ ...msg, who: 'customer', waiting: true });
  }
}
