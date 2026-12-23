// What a property is: its types, features, units and wording. Used by the page and by the assistant, so both say the same thing.

export const TYPES = {
  house: { label: 'House', group: 'houses' },
  upper: { label: 'Upper portion', group: 'houses' },
  lower: { label: 'Lower portion', group: 'houses' },
  farmhouse: { label: 'Farmhouse', group: 'houses' },
  flat: { label: 'Apartment', group: 'apartments' },
  penthouse: { label: 'Penthouse', group: 'apartments' },
  room: { label: 'Room', group: 'apartments' },
  plot: { label: 'Plot', group: 'plots' },
  commercialplot: { label: 'Commercial plot', group: 'plots' },
  land: { label: 'Farm land', group: 'plots' },
  shop: { label: 'Shop', group: 'commercial' },
  office: { label: 'Office', group: 'commercial' },
  building: { label: 'Building or plaza', group: 'commercial' },
  warehouse: { label: 'Warehouse', group: 'commercial' }
};
export const GROUPS = { houses: 'Houses', apartments: 'Apartments', plots: 'Plots', commercial: 'Commercial' };
export const group = t => TYPES[t]?.group ?? 'houses';
export const isPlot = t => group(t) === 'plots';
export const isHome = t => ['houses', 'apartments'].includes(group(t));

// for: which groups of property the feature makes sense for. words: how people write it, in English, Roman Urdu and Urdu.
const ALL = ['houses', 'apartments', 'plots', 'commercial'], BUILT = ['houses', 'apartments', 'commercial'], LAND = ['houses', 'plots', 'commercial'];
export const FEATURES = {
  corner: { label: 'Corner', set: 'Position', for: LAND, words: ['corner', 'corner wala', 'two side open', 'two open sides', '2 side open', 'کارنر', 'کونے'] },
  park: { label: 'Park facing', set: 'Position', for: ALL, words: ['park facing', 'facing park', 'park face', 'parkfacing', 'park view', 'park ke samne', 'opposite park', 'in front of park', 'پارک کے سامنے', 'پارک فیسنگ'] },
  mainroad: { label: 'On main road', set: 'Position', for: ALL, words: ['main road', 'main boulevard', 'main blvd', 'main double road', 'double road', 'مین روڈ', 'مین بلیوارڈ'] },
  gated: { label: 'Gated or secured', set: 'Position', for: ALL, words: ['gated', 'gated community', 'gated street', 'secured', 'security', 'guards', 'guarded', 'cctv', 'گیٹڈ', 'سیکیورٹی'] },
  electricity: { label: 'Electricity', set: 'Utilities', for: LAND, words: ['electricity', 'bijli', 'light connection', 'بجلی'] },
  gas: { label: 'Gas', set: 'Utilities', for: ALL, words: ['sui gas', 'gas', 'suigas', 'گیس', 'سوئی گیس'] },
  water: { label: 'Water supply', set: 'Utilities', for: LAND, words: ['water supply', 'water connection', 'pani', 'پانی'] },
  sewerage: { label: 'Sewerage', set: 'Utilities', for: LAND, words: ['sewerage', 'sewage', 'سیوریج'] },
  backup: { label: 'Backup power', set: 'Utilities', for: BUILT, words: ['backup power', 'power backup', 'electricity backup', 'generator', 'ups', 'جنریٹر'] },
  solar: { label: 'Solar', set: 'Utilities', for: BUILT, words: ['solar', 'solar panel', 'solar panels', 'solar system', 'سولر'] },
  boundary: { label: 'Boundary wall', set: 'Land', for: ['plots'], words: ['boundary wall', 'char diwari', 'chardiwari', 'چار دیواری'] },
  level: { label: 'Level ground', set: 'Land', for: ['plots'], words: ['level plot', 'level ground', 'leveled', 'levelled', 'hamwar'] },
  balloted: { label: 'Balloted', set: 'Land', for: ['plots'], words: ['balloted', 'balloting done', 'ballotted'] },
  noc: { label: 'Approved society (NOC)', set: 'Papers and payment', for: ALL, words: ['noc', 'approved society', 'lda approved', 'rda approved', 'cda approved', 'noc approved', 'approved'] },
  instalments: { label: 'Instalments', set: 'Papers and payment', for: ALL, words: ['instalment', 'instalments', 'installment', 'installments', 'installment plan', 'qist', 'qistein', 'qiston', 'aqsat', 'قسطوں', 'اقساط', 'قسط'] },
  file: { label: 'File only', set: 'Land', for: ['plots'], words: ['plot file', 'file', 'plot files', 'فائل'] },
  new: { label: 'Brand new', set: 'Building', for: BUILT, words: ['brand new', 'newly built', 'new house', 'new construction', 'naya', 'nayi', 'نیا', 'نئی'] },
  furnished: { label: 'Furnished', set: 'Building', for: BUILT, words: ['fully furnished', 'furnished', 'furniture ke sath', 'فرنشڈ'] },
  basement: { label: 'Basement', set: 'Building', for: ['houses', 'commercial'], words: ['basement', 'tehkhana', 'تہہ خانہ', 'بیسمنٹ'] },
  lift: { label: 'Lift', set: 'Building', for: BUILT, words: ['lift', 'elevator', 'lift shaft', 'لفٹ'] },
  ac: { label: 'Air conditioning', set: 'Building', for: BUILT, words: ['central ac', 'air conditioning', 'air conditioned', 'central air conditioning', 'ac', 'اے سی'] },
  garden: { label: 'Garden or lawn', set: 'Building', for: ['houses', 'apartments'], words: ['garden', 'lawn', 'bagh', 'لان', 'باغیچہ'] },
  pool: { label: 'Swimming pool', set: 'Building', for: ['houses', 'apartments'], words: ['swimming pool', 'pool', 'سوئمنگ پول'] },
  servant: { label: 'Servant quarter', set: 'Rooms', for: ['houses', 'apartments'], words: ['servant quarter', 'servant quarters', 'servant room', 'maid room', 'سرونٹ کوارٹر'] },
  drawing: { label: 'Drawing room', set: 'Rooms', for: ['houses', 'apartments'], words: ['drawing room', 'drawing', 'baithak', 'ڈرائنگ روم'] },
  store: { label: 'Store room', set: 'Rooms', for: ['houses', 'apartments'], words: ['store room', 'storeroom'] },
  study: { label: 'Study', set: 'Rooms', for: ['houses', 'apartments'], words: ['study room', 'study'] },
  prayer: { label: 'Prayer room', set: 'Rooms', for: ['houses', 'apartments'], words: ['prayer room', 'namaz room'] },
  separategate: { label: 'Separate gate', set: 'Rooms', for: ['houses'], words: ['separate gate', 'separate entrance', 'alag gate', 'الگ گیٹ'] },
  separatemeter: { label: 'Separate meter', set: 'Rooms', for: ['houses', 'apartments'], words: ['separate meter', 'separate meters', 'separate electricity meter', 'alag meter', 'الگ میٹر'] }
};

export const STATUS = { available: 'Available', hold: 'Under offer', done: 'Sold', hidden: 'Hidden' };
export const statusText = p => p.status === 'done' && p.purpose === 'rent' ? 'Rented' : STATUS[p.status] ?? 'Available';
export const POSSESSION = { ready: 'Ready now', soon: 'Later', none: 'Not given yet' };
export const UNITS = { marla: 'marla', kanal: 'kanal', sqft: 'sq ft', sqyd: 'sq yards', sqm: 'sq m' };

// 1 marla is 225 sq ft in most housing societies (Zameen uses the same) and 272.25 on older land papers. It only matters when units are mixed.
const FACTOR = { marla: 225, kanal: 4500, sqft: 1, sqyd: 9, sqm: 10.7639 };
export const sqft = (n, unit) => n > 0 ? n * (FACTOR[unit] ?? 225) : null;

const trim = (n, d = 2) => String(Number(n.toFixed(d)));
export function money(n) {
  if (!(n > 0)) return '';
  if (n >= 1e7) return `Rs ${trim(n / 1e7, n % 1e5 ? 4 : 2)} crore`;
  if (n >= 1e5) return `Rs ${trim(n / 1e5, 2)} lakh`;
  return 'Rs ' + Math.round(n).toLocaleString('en-US');
}
export const price = p => p.price ? money(p.price) + (p.purpose === 'rent' ? ' a month' : '') : 'Price on request';
export const size = p => p.size ? `${Number(p.size).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${UNITS[p.unit] ?? 'marla'}` : '';
export const place = p => [p.area, p.block, p.city].filter(Boolean).join(', ');
export const near = p => [p.area, p.block].filter(Boolean).join(', ') || p.city || '';
export const title = p => p.title || [size(p), (TYPES[p.type]?.label ?? 'Property').toLowerCase()].filter(Boolean).join(' ').replace(/^./, c => c.toUpperCase());
export const forWhat = p => p.purpose === 'rent' ? 'For rent' : 'For sale';

export function facts(p) {
  const f = [];
  if (isHome(p.type) || p.beds) { if (p.beds) f.push(`${p.beds} bed`); if (p.baths) f.push(`${p.baths} bath`); }
  if (p.features?.includes('corner')) f.push('Corner');
  if (p.features?.includes('park')) f.push('Park facing');
  if (p.floors && !p.floor) f.push(`${p.floors} ${p.floors === 1 ? 'floor' : 'floors'}`);
  if (p.road) f.push(`${p.road} ft road`);
  if (p.floor) f.push(p.floor === 'G' ? 'Ground floor' : `Floor ${p.floor}`);
  if (p.possession === 'ready' && isPlot(p.type)) f.push('Ready possession');
  for (const k of ['new', 'furnished', 'basement', 'mainroad', 'solar', 'lift']) if (p.features?.includes(k)) f.push(FEATURES[k].label);
  return f;
}

// What buyers ask first. Without these a listing is hard to find and the assistant has to pass the question to you.
export function missing(p) {
  const m = [];
  if (!p.price) m.push('price'); if (!p.size) m.push('size'); if (!p.area) m.push('location');
  if (isHome(p.type) && !p.beds) m.push('bedrooms');
  if (isPlot(p.type) && !p.possession) m.push('possession');
  return m;
}
