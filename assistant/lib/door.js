// The front door. On your own computer the page opens for you alone. On the internet it asks for the password first.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const DAYS = 30, WINDOW = 15 * 60e3, PER_PLACE = 8, IN_ALL = 60, NAME = '__Host-door';
const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());

export class Door {
  constructor({ store, password = '' }) {
    this.password = password; this.wrong = [];
    if (!password) return;
    let secret = store.get('door'); if (!secret) store.set('door', secret = randomBytes(32).toString('hex'));
    this.key = secret + password;                                  // a new password signs everyone out
  }
  sign(until) { return createHmac('sha256', this.key).update('door ' + until).digest('hex'); }
  cookie(value, seconds) { return `${NAME}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`; }

  open(req) {
    if (!this.password) return true;
    const [until, mark] = (new RegExp(`(?:^|;\\s*)${NAME}=(\\d+\\.[0-9a-f]{64})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1] ?? '').split('.');
    return !!mark && Number(until) > Date.now() && same(mark, this.sign(until));
  }
  // Returns the cookie, or says why not. Too many wrong tries close the door for a while.
  async enter(req, given) {
    const now = Date.now(), place = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim() || req.socket.remoteAddress;
    this.wrong = this.wrong.filter(w => now - w.at < WINDOW);
    if (this.wrong.length >= IN_ALL || this.wrong.filter(w => w.place === place).length >= PER_PLACE) throw new Error('Too many wrong tries. Wait 15 minutes and try again.');
    if (!same(given, this.password)) { this.wrong.push({ at: now, place }); await new Promise(r => setTimeout(r, 600)); throw new Error('That password is not right.'); }
    this.wrong = this.wrong.filter(w => w.place !== place);
    const until = now + DAYS * 864e5; return this.cookie(`${until}.${this.sign(until)}`, DAYS * 86400);
  }
  leave() { return this.cookie('', 0); }
}
