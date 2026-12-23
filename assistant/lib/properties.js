// Your properties: saved in the same database as the chats, checked and tidied on the way in.
import { TYPES, FEATURES, STATUS, POSSESSION, UNITS } from '../public/property.js';
import { SAMPLES } from './samples.js';

const text = (v, max) => String(v ?? '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const num = (v, lo, hi, whole = true) => { const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v); return v === '' || v == null || !Number.isFinite(n) || n < lo || n > hi ? null : whole ? Math.round(n) : Math.round(n * 1000) / 1000; };

export function clean(b) {
  const type = TYPES[b.type] ? b.type : 'house', feats = Array.isArray(b.features) ? b.features : [];
  return {
    ref: text(b.ref, 20).replace(/\s+/g, '-').toUpperCase(), type, purpose: b.purpose === 'rent' ? 'rent' : 'sale', status: STATUS[b.status] ? b.status : 'available', title: text(b.title, 120).replace(/\n/g, ' '),
    price: num(b.price, 1, 1e12), size: num(b.size, 0.01, 1e7, false), unit: UNITS[b.unit] ? b.unit : 'marla', city: text(b.city, 60), area: text(b.area, 80), block: text(b.block, 80).replace(/^([A-Za-z]{1,2}\d{0,2}|\d{1,2}[A-Za-z]?)$/, 'Block $1'),
    beds: num(b.beds, 1, 60), baths: num(b.baths, 1, 60), floors: num(b.floors, 1, 80), floor: text(b.floor, 12), parking: num(b.parking, 1, 200), year: num(b.year, 1900, 2100), road: num(b.road, 5, 500),
    possession: POSSESSION[b.possession] ? b.possession : '', features: Object.keys(FEATURES).filter(f => feats.includes(f)), landmarks: text(b.landmarks, 400).replace(/^(near(by)?|close to|next to)[:\s]+/i, ''), notes: text(b.notes, 1500), private: text(b.private, 1500), ...(b.sample && { sample: true })
  };
}

export class Properties {
  constructor(store) { this.store = store; this.memory = null; }
  all() { return this.memory ??= this.store.q('SELECT id, data, updated FROM properties ORDER BY updated DESC, id DESC').all().map(r => ({ ...JSON.parse(r.data), id: r.id, updated: r.updated })); }
  get(id) { return this.all().find(p => p.id === Number(id)); }
  byRef(ref) { const r = String(ref ?? '').toUpperCase(); return this.all().find(p => p.ref.toUpperCase() === r); }

  // The next free number after your own, such as NQ-134 after NQ-133.
  nextRef(name = this.store.settings.businessName) {
    const own = this.all().map(p => p.ref.match(/^([A-Z]{1,6})-?(\d{1,6})$/)).filter(Boolean), count = {};
    for (const m of own) count[m[1]] = (count[m[1]] ?? 0) + 1;
    const prefix = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ((name.match(/\b[a-z]/gi) ?? []).join('').toUpperCase().slice(0, 3) || 'P');
    const top = Math.max(100, ...own.filter(m => m[1] === prefix).map(m => +m[2]));
    return `${prefix}-${String(top + 1).padStart(3, '0')}`;
  }

  save(b, id = null) {
    const p = clean(b), old = id ? this.get(id) : null;
    if (id && !old) throw new Error('This property was already deleted.');
    if (!p.ref) p.ref = old?.ref ?? this.nextRef();
    const same = this.byRef(p.ref);
    if (same && same.id !== old?.id) throw new Error(`Another property already uses the reference ${p.ref}.`);
    if (!p.area && !p.city && !p.title) throw new Error('Add at least the area.');
    const now = Date.now();
    if (old) this.store.q('UPDATE properties SET ref = ?, data = ?, updated = ? WHERE id = ?').run(p.ref, JSON.stringify(p), now, old.id);
    else this.store.q('INSERT INTO properties(ref, data, updated) VALUES(?, ?, ?)').run(p.ref, JSON.stringify(p), now);
    this.memory = null;
    return this.byRef(p.ref);
  }
  remove(ids) { for (const id of ids) this.store.q('DELETE FROM properties WHERE id = ?').run(Number(id)); this.memory = null; }
  removeSamples() { const s = this.all().filter(p => p.sample); this.remove(s.map(p => p.id)); return s.length; }

  // First start: the made-up list moves here from the old knowledge page. A page you wrote yourself is left alone.
  begin(knowledge) {
    if (this.store.get('properties')) return;
    const page = knowledge.pages().find(p => /propert/i.test(p.title) && p.sample);
    if (page) { for (const s of [...SAMPLES].reverse()) this.save(s); knowledge.archive(page.file); }
    this.store.set('properties', true);
  }
}

// The same property twice? The reference decides; without one, everything that identifies it has to match.
export const twin = (list, p) => (p.ref && list.find(x => x.ref.toUpperCase() === p.ref.toUpperCase())) ||
  list.find(x => p.area && x.type === p.type && x.purpose === p.purpose && x.size === p.size && x.unit === p.unit && x.price === p.price && x.area.toLowerCase() === p.area.toLowerCase() && (x.block ?? '').toLowerCase() === (p.block ?? '').toLowerCase() && (x.beds ?? null) === (p.beds ?? null));
