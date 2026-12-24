// Understands a search the way people type it, in English, Roman Urdu or Urdu, and decides which properties fit.
// The Properties page and the assistant both use this file, so they always agree.
import { TYPES, FEATURES, group, sqft, money, size as sizeText, place as placeText, UNITS } from './property.js';
import { WHERE, SAME } from './areas.js';

const L = '(?<![\\p{L}\\p{N}_])', R = '(?![\\p{L}\\p{N}_])';
const rx = s => new RegExp(L + '(?:' + s + ')' + R, 'gu');
const N = '(\\d+(?:\\.\\d+)?)';

export function norm(s) {
  return String(s ?? '').replace(/(\d)\s?½/g, '$1.5').replace(/½/g, '0.5').normalize('NFKC').toLowerCase()
    .replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660)
    .replace(/[\u064B-\u065F\u0670\u200B-\u200F\u2066-\u2069]/g, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[’‘`´]/g, "'").replace(/[–—−]/g, '-').replace(/،/g, ',').replace(/۔/g, '. ').replace(/؟/g, '?')
    .replace(/(\d),(?=\d{3}(?!\d)|\d{2},)/g, '$1').replace(/\s+/g, ' ').trim();
}

/* ---------- one spelling for everything ---------- */
const UNIT_WORDS = 'crore|lakh|thousand|million|billion|marla|kanal|sqft|sqyd|sqm|bed|bath';
const CANON = [
  ['sq\\.? ?f(?:ee)?t|square (?:feet|foot|ft)|sft|ft2|مربع فٹ|ا?سکوائر فٹ', 'sqft'], ['sq\\.? ?(?:yards?|yds?)|square yards?|gazz?|gaj|گز', 'sqyd'], ['sq\\.? ?(?:met(?:er|re)s?|m)|square met(?:er|re)s?|m2', 'sqm'],
  ['crores?|karor[ea]?|karod|kror[ea]?|(?<=\\d )cr|کروڑ', 'crore'], ['lakhs?|lacs?|laakh|لاکھ', 'lakh'], ['thousands?|hazaa?r|(?<=\\d )k|ہزار', 'thousand'], ['millions?|mn', 'million'], ['billions?|arab|ارب', 'billion'],
  ['marlas?|marl[ae]y|marle|mrla|مرلہ|مرلے|مرلا', 'marla'], ['kanals?|kanaals?|kana[al]?l|کنال', 'kanal'],
  ['bed ?rooms?|beds?|bhk|kamr[aeo]n?|kamray|bed|کمر(?:ے|ہ|وں|ا)|بیڈ(?: ?روم)?s?', 'bed'], ['bath ?rooms?|baths?|wash ?rooms?|باتھ(?: ?روم)?', 'bath'],
  ['d\\.h\\.a\\.?|defen[cs]e|ڈیفنس|ڈی ایچ اے', 'dha'], ['behria|bahriya|بحریہ', 'bahria'], ['گلبرگ', 'gulberg'], ['johr|jauhar|jouhar|جوہر', 'johar'], ['واپڈا', 'wapda'], ['ماڈل', 'model'], ['ٹا[ؤو]ن', 'town'], ['عسکری', 'askari'], ['ویلنشیا|ویلینشیا', 'valencia'], ['لیک سٹی', 'lake city'], ['بیدیاں', 'bedian'], ['کینٹ|cantonment', 'cantt'],
  ['لاہور|lhr', 'lahore'], ['کراچی|khi', 'karachi'], ['اسلام آباد|isb|isl', 'islamabad'], ['راولپنڈی|pindi', 'rawalpindi'], ['فیصل آباد', 'faisalabad'], ['ملتان', 'multan'],
  ['blvd|بلیوارڈ', 'boulevard'], ['روڈ', 'road'], ['centre', 'center'], ['مسجد|masjid', 'mosque'], ['سکول|اسکول', 'school'], ['ہسپتال|hospitals|haspatal', 'hospital'], ['بازار|bazar|markeet', 'market'], ['universities|uni', 'university']
].map(([a, b]) => [rx(a), b]);
const NUM = { ek: 1, aik: 1, one: 1, ایک: 1, two: 2, do: 2, دو: 2, teen: 3, three: 3, تین: 3, char: 4, chaar: 4, four: 4, چار: 4, paanch: 5, panch: 5, five: 5, پانچ: 5, chay: 6, chhe: 6, six: 6, چھ: 6, saat: 7, seven: 7, سات: 7, aath: 8, ath: 8, eight: 8, آٹھ: 8, nau: 9, nine: 9, نو: 9, das: 10, dus: 10, ten: 10, دس: 10, bees: 20, twenty: 20, بیس: 20, dedh: 1.5, daidh: 1.5, ڈیڑھ: 1.5, dhai: 2.5, dhaai: 2.5, arhai: 2.5, ڈھائی: 2.5, half: 0.5, aadha: 0.5, adha: 0.5, آدھا: 0.5, sawa: 1.25, سوا: 1.25 };
const numWord = new RegExp(`${L}(${Object.keys(NUM).join('|')})(?= (?:(?:a )?(?:${UNIT_WORDS}))${R})`, 'gu');
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13 };
const NOT_BLOCK = new Set(['me', 'mn', 'ka', 'ki', 'ke', 'ko', 'he', 'is', 'in', 'or', 'se', 'pe', 'ya', 'of', 'at', 'to', 'k', 'hy', 'on', 'by', 'my', 'no', 'jo', 'ye', 'wo', 'kr', 'do', 'ji', 'plz']);
const free = `(?!\\.\\d|\\d| ?-? ?(?:${UNIT_WORDS})${R}| ?(?:-|to|se|or|ya|and|aur|,) ?\\d+(?:\\.\\d+)? ?(?:${UNIT_WORDS})${R})`;   // a number that is not an amount

// "DHA Ph-6, C block" becomes "dha phase_6 , block_c", so 6 can never be mistaken for a price or matched with 16.
export function canon(s) {
  let t = ' ' + norm(s) + ' ';
  t = t.replace(/(\d)(?=(?!st|nd|rd|th|x\d)\p{L}{2,})/gu, '$1 ').replace(/(\d)k(?![\p{L}\p{N}])/gu, '$1 k').replace(/(\d)-(?=(marla|kanal|bed|bath|crore|lakh)s?\b)/g, '$1 ');
  for (const [a, b] of CANON) t = t.replace(a, b);
  t = t.replace(/\b(phase|فیز|ph|phas|phse|pahse|phaze|fase)[ .:#-]*(\d{1,2}|x?(?:i{1,3}|iv|vi{0,3}|ix)|x)(?![\p{L}\p{N}])/gu, (_, a, n) => 'phase_' + (ROMAN[n] ?? n)).replace(/فیز[ -]*(\d{1,2})(?!\d)/g, 'phase_$1');
  t = t.replace(new RegExp(`${L}dha[ -]*(\\d{1,2})${free}`, 'gu'), 'dha phase_$1');
  t = t.replace(new RegExp(`(phase_\\d{1,2}) ?(?:or|ya|and|aur|,|/|&) ?(?:phase_)?(\\d{1,2})${free}`, 'gu'), '$1 or phase_$2').replace(new RegExp(`(phase_\\d{1,2}) ?(?:or|ya|and|aur|,|/|&) ?(\\d{1,2})${free}`, 'gu'), '$1 or phase_$2');
  t = t.replace(/(phase_\d{1,2}) ?(?:or|ya|and|aur|,|\/|&) ?([3-9]|1[0-3]) (?=kanal)/g, '$1 or phase_$2 ');   // "phase 5 or 6 kanal house": nobody means 6 kanal here
  t = t.replace(/(?<![\p{L}\p{N}_])(?:block|blk|بلاک)[ .:#-]*([a-z]{1,2}-?\d{0,2}|\d{1,2}[a-z]?)(?![\p{L}\p{N}])/gu, (m, b) => NOT_BLOCK.has(b) ? m : 'block_' + b.replace('-', ''));
  t = t.replace(/(?<![\p{L}\p{N}_])([a-z]{1,2}-?\d{0,2}) (?:block|blk)(?![\p{L}\p{N}_])/gu, (m, b) => NOT_BLOCK.has(b) ? m : 'block_' + b.replace('-', ''));
  t = t.replace(/(?<![\p{L}\p{N}_])(?:sector|سیکٹر)[ .:#-]*([a-z]{1,2}-?\d{1,2}|[a-z]|\d{1,2})(?![\p{L}\p{N}])/gu, (_, b) => (/^[b-i]-?\d/.test(b) ? '' : 'sector_') + b.replace('-', ''));
  t = t.replace(/(?<![\p{L}\p{N}_])(precinct|street|scheme) ?(?:no\.? ?)?#?(\d{1,3})(?![\p{L}\p{N}])/gu, '$1_$2');
  t = t.replace(/(?<![\p{L}\p{N}_])park ?view (?=city|society|housing|villas?)/gu, 'parkview ');   // a society, not a view of a park
  t = t.replace(/(?<![\p{L}\p{N}_])gulberg[ -]*(i{1,3}|iv|v)(?![\p{L}\p{N}])/gu, (_, r) => 'gulberg ' + ROMAN[r]);
  t = t.replace(new RegExp(`${L}(gulberg|askari|johar town|model town)[ -]*(\\d{1,2})${free}`, 'gu'), (_, a, n) => `${a} ${a.split(' ')[0]}_${n}`);
  t = t.replace(/(?<![\p{L}\p{N}_])([b-i])-(\d{1,2})(?:\/\d)?(?![\p{L}\p{N}])/gu, '$1$2');
  t = t.replace(numWord, w => NUM[w]).replace(/(?<![\p{L}\p{N}_])(?:a|an) (?=kanal|crore)/gu, '1 ');
  t = t.replace(/(?:s[a]{1,2}rhe|s[a]{1,2}dhe|ساڑھے) (\d+)/gu, (_, n) => +n + 0.5).replace(/(?:sawa|سوا|1\.25) (\d+) (?=crore|lakh|marla|kanal)/gu, (_, n) => +n + 0.25 + ' ').replace(/(?:pau?ne|پونے) (\d+)/gu, (_, n) => +n - 0.25).replace(/(\d+) and a half/g, '$1.5');
  t = t.replace(/(\d+(?:\.\d+)?) lakh (?:and |aur )?(\d{1,2}(?:\.\d+)?) thousand/g, (_, l, k) => +(+l + k / 100).toFixed(4) + ' lakh').replace(/(\d+(?:\.\d+)?) crore (?:and |aur )?(\d{1,2}(?:\.\d+)?) lakh/g, (_, c, l) => +(+c + l / 100).toFixed(6) + ' crore');   // 1 lakh 60 hazar, 3 crore 25 lakh
  return t.replace(/\s+/g, ' ');
}

/* ---------- amounts: prices, sizes, bedrooms ---------- */
const BEFORE_MAX = 'under|below|up ?to|within|max(?:imum)?|less than|lower than|not more than|no more than|not over|<=?|zyada se zyada|(?:my |mera |hamara |our )?budget(?: is| hai| he| hy| of| max| around| about| approx| tak|:)*|بجٹ';
const AFTER_MAX = 'tak|taak|se kam|se neeche|se niche|max(?:imum)?|(?:ka |ki |is my |my )?budget|ke andar|andar|or less|or below|تک|سے کم|کے اندر|کا بجٹ|بجٹ';
const BEFORE_MIN = 'above|over|more than|at least|min(?:imum)?|from|starting(?: from| at)?|greater than|bigger than|larger than|>=?|kam az kam|kam se kam|کم از کم';
const AFTER_MIN = '\\+|se zyad[ae]h?|se upar|se ooper|se bar[ae]|plus|or more|or above|or bigger|and above|and up|سے زیادہ|سے اوپر|سے بڑا';
const CUR = '(?:(?:rs|pkr|rupees|rupay|rupees)\\.? ?)?';
function amounts(t, unit, value, { list = false, exact = 0 } = {}) {
  const out = [], u = `[ -]?(${unit})${R}`, val = (n, w) => value(Number(n), w);
  const grab = (re, fn) => { t = t.replace(new RegExp(re, 'gu'), (...m) => { out.push(fn(m)); return ' ; '; }); };
  const near = v => exact ? { min: v * (1 - exact), max: v * (1 + exact), at: v } : { min: v, max: v, at: v };
  const between = m => { const b = val(m[3], m[4]), a = val(m[1], m[2] ?? m[4]); return a <= b ? { min: a, max: b } : { min: b, max: a }; };
  const two = sep => `${L}${CUR}${N}(?:[ -]?(${unit}))? ?(?:${sep}) ?${CUR}${N}${u}`;
  if (list) {
    grab(`${L}${N}(?:[ -]?(?:${unit}))? ?(?:or|ya|یا|,|/|aur|and) ?${N} ?(?:or|ya|یا|,|/|aur|and) ?${N}${u}`, m => [m[1], m[2], m[3]].map(n => near(val(n, m[4]))));
    grab(two('or|ya|یا|,|/|aur|and'), m => [near(val(m[1], m[2] ?? m[4])), near(val(m[3], m[4]))]);
  }
  grab(two('-|to|se|and|or|aur|ya|till|سے|تا|یا'), between);
  grab(`${L}(?:${BEFORE_MAX}) ?${CUR}${N}${u}(?: ?(?:${AFTER_MAX})${R})?`, m => ({ max: val(m[1], m[2]) }));
  grab(`${L}${CUR}${N}${u} ?(?:rs |rupees |rupay )?(?:${AFTER_MAX})${R}`, m => ({ max: val(m[1], m[2]) }));
  grab(`${L}(?:${BEFORE_MIN}) ?${CUR}${N}${u}`, m => ({ min: val(m[1], m[2]) }));
  grab(`${L}${N} ?(?:\\+|plus) ?(${unit})${R}`, m => ({ min: val(m[1], m[2]) }));
  grab(`${L}${CUR}${N}${u} ?(?:${AFTER_MIN})(?![\\p{L}\\p{N}])`, m => ({ min: val(m[1], m[2]) }));
  grab(`${L}${CUR}${N}${u}`, m => near(val(m[1], m[2])));
  // "above 2 crore" with "below 4 crore" is one range; "5 or 10 marla" stays two choices
  const all = out.flat(), open = all.filter(r => r.min == null || r.max == null), shut = all.filter(r => r.min != null && r.max != null);
  if (open.length) shut.push({ ...(open.some(r => r.min != null) && { min: Math.max(...open.filter(r => r.min != null).map(r => r.min)) }), ...(open.some(r => r.max != null) && { max: Math.min(...open.filter(r => r.max != null).map(r => r.max)) }) });
  return [t, shut];
}
const RUPEES = { crore: 1e7, lakh: 1e5, thousand: 1e3, million: 1e6, billion: 1e9 };
// Every amount of money in a text, in rupees. Used to check the assistant's replies.
export function moneyIn(text) {
  const t = canon(text), out = [];
  for (const m of t.matchAll(new RegExp(`${N} ?-? ?(${Object.keys(RUPEES).join('|')})${R}`, 'gu'))) out.push(m[1] * RUPEES[m[2]]);
  for (const m of t.matchAll(new RegExp(`${N} ?(?:-|to|se|and|or|ya|aur) ?${N} ?(${Object.keys(RUPEES).join('|')})${R}`, 'gu'))) out.push(m[1] * RUPEES[m[3]]);
  for (const m of t.matchAll(/(?:rs|pkr)\.? ?(\d{4,})(?![\d.])/g)) out.push(+m[1]);
  return out;
}

/* ---------- words ---------- */
const KINDS = [
  ['commercial plots?|کمرشل پلاٹ', ['commercialplot']], ['residential plots?|رہائشی پلاٹ', ['plot']], ['farm ?houses?|فارم ہا[ؤو]س', ['farmhouse']],
  ['upper portions?|upar (?:ka |wala )?portion|اپر پورشن', ['upper']], ['lower portions?|ground portions?|neeche (?:ka |wala )?portion|لوئر پورشن', ['lower']], ['portions?|پورشن', ['upper', 'lower']],
  ['pent ?houses?', ['penthouse']], ['flats?|apartments?|appartments?|apartment|studio|فلیٹ|اپارٹمنٹ', ['flat', 'penthouse']],
  ['houses?|homes?|ghar|makaa?n|kothi|bunga?low|villas?|گھر|مکان|کوٹھی', ['house']], ['plots?|پلاٹ', ['plot', 'commercialplot']],
  ['agricultural land|farm ?land|land|zameen(?! ?\\.? ?com| app| pe| par)|زمین', ['land']],
  ['shops?|dukaa?n|دکان', ['shop']], ['plazas?|buildings?|پلازہ', ['building']], ['warehouses?|godowns?|گودام', ['warehouse']]
].map(([a, b]) => [rx(a), b]);
const OFFICE = rx('offices?|daftar|دفتر'), OFFICE_CHAT = rx('office (?:space|for (?:rent|sale)|chahiye|on rent)|commercial office|(?:rent|buy|need|want) (?:an |a )?office'), ROOM = rx('(?:single |a )?room (?:for|on) rent|(?:single )?room chahiye');
const COMMERCIAL = rx('commercial|کمرشل'), RENT = rx('rent(?:al|als|ed)?|kira(?:ya|ye|e|ay|i)|kiray[ae]|karaye|lease|to let|monthly|per month|mahana|کرائے|کرایہ|کرایے|ماہانہ'), SALE = rx('sale|buy(?:ing|er)?|purchase|khar[ie]+d\\p{L}*|invest\\p{L}*|خرید\\p{L}*|فروخت');
const SELL = rx('sell(?:ing)?|bech\\p{L}*|بیچ\\p{L}*|rent out|kiraye (?:pe|par) dena');
const NO = "(?:without|no|not|non|baghair|bina|بغیر)(?: a| any| the)?", NAHI = 'ke baghair|nahi chahiye|nahin chahiye|nahi|ke bina|کے بغیر|نہیں';
const feats = Object.entries(FEATURES).map(([k, f]) => { const w = f.words.map(x => canon(x).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|'); return [k, rx(`(?:${NO}) (?:${w})|(?:${w}) (?:${NAHI})`), rx(w)]; });
const ORDER = [[rx('cheapest|lowest price|low price|sab se sast[ai]|sast[aie]|سست[اےی]'), 'cheap'], [rx('newest|latest|naye wale'), 'new'], [rx('biggest|largest|sab se bar[ai]'), 'big']];
const STOP = new Set(('a an the of in on at for to from with and or is are be am i we you my me our your it this that these those there any some all show find search get want wants wanted need needs needed looking look see please plz pls kindly property properties available availability option options good best nice new near nearby close around about approx approximately area areas location located side size price prices budget range within between side etc under up do does have has had can could would like tell details detail info information send share give hello hi hey salam slam assalam alaikum aoa walaikum sir madam bhai dear thanks thank ok okay yes no not what which where when how much many ' +
  'mein main mn mai me ma ka ki ke k ko kay hai hain he hy hen ho hoon hun tha thi se say par pe pay ya aur or bhi koi kuch kya kia kaun kon konsa konsi kahan kidhar kab kitna kitne kitni kaisa wala wali walay wale walon chahiye chaiye chahye chahie chahta chahti chahte hota hoti jo jis is us un yeh ye wo woh to tak liye lye lia apna apni apne mera meri mere hamara hamari hamare aap ap ap ka ji jee han haan nahi nahin dikhao dikhaen dikhain dikha dikhaye bata batao batain bataen batayen bata dein den dain dekhna dekh dekhni dekhain rakha rakhi karna karni karne kar kr raha rahi rahe hoga hogi janab bari chota choti bara bare paas pas qareeb kareeb taqreeban lena leni lene ' +
  'میں کا کی کے کو ہے ہیں ہو سے پر یا اور بھی کوئی کچھ کیا کون کہاں کب کتنا کتنے کتنی والا والی والے چاہیے چاہئے چاہیئے تک لیے مجھے مجھ ہمیں ہم آپ جی ہاں نہیں دکھائیں دکھاؤ بتائیں بتا دیں یہ وہ جو اس قریب پاس لینا لینی rs pkr rupees rupay sq ft per marla kanal bed bath').split(/\s+/));

// Well-known areas, so a place you have nothing in is still understood as a place.
const AREAS = 'dha|bahria town|bahria|bahria orchard|johar town|johar|wapda town|wapda|gulberg|valencia|askari|model town|lake city|garden town|iqbal town|allama iqbal town|faisal town|township|cantt|park view city|park view|state life|eme|raiwind road|raiwind|bedian road|bedian|barki road|barki|airport road|canal road|canal view|ferozepur road|jail road|mall road|mm alam road|mm alam|paragon city|paragon|eden|etihad town|etihad|al kabir town|lda city|lda avenue|central park|izmir town|sabzazar|samanabad|shadman|ichra|muslim town|walton|cavalry ground|green town|architects|nespak|nfc|punjab society|khayaban e amin|audit and accounts|pcsir|tariq gardens|awan town|thokar|harbanspura|mughalpura|shalimar|clifton|pechs|gulshan e iqbal|gulshan|gulistan e johar|nazimabad|north nazimabad|scheme_33|malir|korangi|saddar|tariq road|blue area|bani gala|gulberg greens|top city|mumtaz city|chaklala|citi housing|city housing'.split('|');
const CITIES = 'lahore|karachi|islamabad|rawalpindi|faisalabad|multan|gujranwala|sialkot|peshawar|quetta|hyderabad|bahawalpur|sargodha|gujrat|sheikhupura|kasur|murree|gwadar|abbottabad'.split('|');
const UNIT = /^(?:phase|block|sector|precinct|street|scheme|gulberg|askari|johar|model)_|^[b-i]\d{1,2}$/;
const words = s => canon(s).match(/[\p{L}\p{N}_']+/gu) ?? [];

/* ---------- which city, and what is close to what ---------- */
const MAP = Object.fromEntries(Object.entries(WHERE).map(([city, rows]) => [city, new Map(rows.trim().split(/\s*\n\s*/).map(r => { const [name, at] = r.replace('?', '').split(': '); return [words(name).join(' '), { quiet: r[0] === '?', at: at ? at.split(' / ').map(x => x.split(',').map(Number)) : [] }]; }))]));
const TWIN = { islamabad: 'rawalpindi', rawalpindi: 'islamabad' };
export const around = cities => [...new Set(cities.flatMap(c => [c, TWIN[c]]).filter(Boolean))];
// What the map has for a place, such as ["dha", "phase_6"]. A place that is not on it itself, such as "dha", has all its parts.
function onMap(tokens, city) {
  const w = tokens.filter((x, i) => !/^(block|street|precinct)_/.test(x) && !(i && /^(sector_|[b-i]\d)/.test(x))), m = MAP[city]; let key = w.join(' '); key = SAME[key] ?? key; if (!m || !key) return [];
  for (let whole = true; ; whole = false) {
    const unit = UNIT.test(key.split(' ').at(-1)), out = m.has(key) ? [m.get(key)] : [...m].filter(([k]) => k.startsWith(key + ' ') && (unit || whole && UNIT.test(k.slice(key.length + 1).split(' ')[0]))).map(x => x[1]);
    if (out.length || !key.includes(' ') || unit) return out;
    const cut = key.lastIndexOf(' '), rest = key.slice(0, cut); if (!rest.split(' ').some(x => UNIT.test(x)) && !/^(extension|ext|society|housing|scheme|colony)$/.test(key.slice(cut + 1))) return []; key = rest;      // "DHA Phase 9 Prism" is in "DHA Phase 9", but "Gulberg Greens" is not in "Gulberg"
  }
}
export const spots = (tokens, cities = Object.keys(MAP)) => cities.flatMap(c => onMap(tokens, c).flatMap(x => x.at));
export const homes = places => Object.keys(MAP).filter(c => places.some(x => onMap(x, c).some(r => !r.quiet)));
let BASE = null; const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos(a[0] * Math.PI / 180));
// How far a property is from a place, in kilometres between the middles of both areas. Null when one of them is not on the map.
export function distance(p, from) {
  const b = bag(p), name = p.area && (parse(p.area, BASE ??= lexicon([]), { chat: true }).places?.[0] ?? words(p.area)); b.at ??= name ? spots(name, p.city && MAP[words(p.city)[0]] ? around([words(p.city)[0]]) : p.city ? [] : undefined) : [];
  return from.length && b.at.length ? Math.min(...from.flatMap(x => b.at.map(y => km(x, y)))) : null;
}
export const read = t => words(t);

const memo = new WeakMap();
function bag(p) {
  let b = memo.get(p);
  if (!b) memo.set(p, b = { place: new Set(words([p.area, p.block].join(' , '))), city: new Set(words(p.city)), all: new Set(words([p.ref, p.title, TYPES[p.type]?.label, p.area, p.block, p.city, p.landmarks, p.notes, ...(p.features ?? []).map(f => FEATURES[f]?.label)].join(' , '))), marks: new Set(words([p.landmarks, p.notes].join(' , '))) });
  return b;
}
const compact = r => String(r ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// What the search knows about your own list: reference numbers and area names.
export function lexicon(list) {
  const refs = new Map(list.filter(p => p.ref).map(p => [compact(p.ref), p.ref])), names = new Set([...AREAS, ...Object.values(MAP).flatMap(m => [...m.keys()])].map(a => words(a).filter(x => !UNIT.test(x)).join(' ')).filter(Boolean));
  for (const p of list) if (p.area) { const w = words(p.area).filter(x => !UNIT.test(x)); if (w.length) { names.add(w.join(' ')); } }
  const phrases = [...names].map(n => n.split(' ')).sort((a, b) => b.length - a.length);
  return { refs, phrases, vocab: new Set([...phrases.flat(), ...CITIES].filter(w => w.length > 4)), text: new Set(list.flatMap(p => [...bag(p).all])) };
}
function oneOff(a, b) {                                        // one letter wrong, missing, extra or swapped
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let x = a.length - 1, y = b.length - 1; while (x > i - 1 && y > i - 1 && x >= 0 && y >= 0 && a[x] === b[y]) { x--; y--; }
  return x <= i && y <= i || (x === i + 1 && y === i + 1 && a[i] === b[i + 1] && a[i + 1] === b[i]);
}

// chat: the text is a customer's message, so an amount is a budget and unknown words mean nothing.
export function parse(text, lex, { chat = false } = {}) {
  const n = {}; let t = canon(text);
  const hit = (re, fn) => { let found = false; t = t.replace(re, (...m) => { found = true; fn?.(m); return ' ; '; }); return found; };
  const refs = [];
  t = t.replace(/(?<![\p{L}\p{N}_])([a-z]{1,6})[ -]?(\d{1,6})(?![\p{L}\p{N}_])/gu, (m, a, d) => { const r = lex.refs.get(a + d); if (!r) return m; refs.push(r); return ' ; '; });
  if (!chat) t = t.replace(/^ #?(\d{1,6}) $/, (m, d) => { const all = [...lex.refs].filter(([k]) => k.replace(/^\D+/, '') === d).map(x => x[1]); if (!all.length) return m; refs.push(...all); return ' '; });
  if (refs.length) n.refs = [...new Set(refs)];

  if (chat) hit(new RegExp(`${L}(?:from|living in|live in|lives in|based in|moving from|shifting from) (?:${CITIES.join('|')})${R}|${L}(?:${CITIES.join('|')}) (?:se (?:hoon|hun|hu|hain|shift|aa|move)|mein (?:rehta|rehti|rehte))`, 'gu'));   // where they are now, not where they look
  hit(new RegExp(`${N} ?(?:crore|lakh|thousand) ?(?:per|/|fi) ?(?:marla|kanal|sqft)`, 'gu'));
  let r;
  [t, r] = amounts(t, 'crore|lakh|thousand|million|billion', (v, u) => v * RUPEES[u], { exact: chat ? 0 : 0.15 });
  const raw = []; t = t.replace(/(?<![\p{L}\p{N}_.+])(under|below|upto|up to|max|above|over|min)?(?: ?(?:rs|pkr)\.?)? ?(\d{5,10})(?: ?rs| ?rupees|\/-)?(?![\p{L}\p{N}_])/gu, (m, w, d) => { const v = +d; if (d[0] === '0' || v > 4e9 || (d.length === 10 && d[0] === '3')) return m; raw.push(/above|over|min/.test(w) ? { min: v } : /under|below|up|max/.test(w) || chat ? { max: v } : { min: v * 0.85, max: v * 1.15, at: v }); return ' ; '; });
  r.push(...raw);
  if (r.length) {
    if (chat) r = r.map(x => x.at ? { max: x.at } : x);
    const lo = r.filter(x => x.min != null).map(x => x.min), hi = r.filter(x => x.max != null).map(x => x.max);
    n.price = { ...(lo.length && { min: Math.min(...lo) }), ...(hi.length && { max: Math.max(...hi) }), ...(r.length === 1 && r[0].at && { at: r[0].at }) };
  }
  const plan = []; t = t.replace(/(?<![\p{L}\p{N}_])(\d{2,3}) ?(?:x|×|\*|by) ?(\d{2,3})(?: ?(?:ft|feet))?(?![\p{L}\p{N}_])/gu, (_, a, b) => { plan.push({ min: a * b * 0.9, max: a * b * 1.1, at: a * b, unit: 'sqft', n: a * b }); return ' ; '; });
  const seen = [];
  [t, r] = amounts(t, 'marla|kanal|sqft|sqyd|sqm', (v, u) => { seen.push(u); return sqft(v, u); }, { list: true, exact: 0.1 });
  if (!r.length && !plan.length && hit(rx('kanal'))) r = [{ min: 4050, max: 4950, at: 4500 }], seen.push('kanal');
  if (r.length || plan.length) { n.size = [...plan, ...r]; n.unit = seen.includes('marla') ? 'marla' : seen[0] ?? 'sqft'; }
  hit(new RegExp(`${L}(\\d{2,3}) ?(?:ft|feet|foot|فٹ)?(?: wide)? ?(?:road|street|sarak|سڑک)${R}`, 'gu'), m => { n.road = +m[1]; });
  hit(new RegExp(`${L}(\\d{1,2}) ?(?:cars?|gaariyan|gariyan|gari)(?: parking| garage| porch)?${R}`, 'gu'), m => { n.parking = +m[1]; }); hit(rx('parking(?: for)?|garage|car porch|پارکنگ'), () => { n.parking ??= 1; });
  [t, r] = amounts(t, 'bed', v => v, { list: true }); if (r.length) n.beds = r;
  if (!n.beds && !chat) hit(new RegExp(`${L}(\\d) rooms?${R}`, 'gu'), m => { n.beds = [{ min: +m[1], max: +m[1], at: +m[1] }]; });
  [t, r] = amounts(t, 'bath', v => v, { list: true }); if (r.length) n.baths = r.map(x => x.at ? { min: x.at } : x);
  hit(rx('single (?:storey|story)|(?:1|one|ek) (?:storey|story|floors?|manzila?)'), () => { n.floors = 1; }); hit(rx('double (?:storey|story|unit)|(?:2|two|do) (?:storey|story|floors|manzila?)|دو منزلہ'), () => { n.floors = 2; }); hit(rx('triple (?:storey|story)|(?:3|three|teen) (?:storey|story|floors|manzila?)'), () => { n.floors = 3; });
  hit(rx('ground floor|گرا[ؤو]نڈ فلور'), () => { n.floor = 'G'; }); hit(new RegExp(`${L}(\\d{1,2})(?:st|nd|rd|th) floor${R}`, 'gu'), m => { n.floor = m[1]; });
  if (hit(rx('(?:ready|immediate|with|on)[ -]*(?:possession|ground)|ready to (?:move|build)|possession|qab[sz]a|kabza|قبضہ'))) n.possession = 'ready';
  if (hit(rx('un ?furnished|non furnished'))) n.without = ['furnished'];
  const f = [];
  t = t.replace(/( (?:or|ya|یا) park)(?! \w*(?:facing|face|view|city|road)|\w)/gu, '$1 facing').replace(/ park(?= (?:or|ya|یا) )/gu, ' park facing');
  for (const [k, no, yes] of feats) { if (hit(no)) (n.without ??= []).push(k); else { let found = false; t = t.replace(yes, () => { found = true; return ' ;f_' + k + '; '; }); if (found) f.push(k); } }
  // "corner or park facing": one of them is enough
  t = t.replace(/;f_\w+;(?:[ ,]*(?:or|ya|یا|\/)[ ,]*;f_\w+;)+/gu, m => { const g = [...new Set(m.match(/f_\w+/g).map(x => x.slice(2)))]; if (g.length > 1) (n.either ??= []).push(g); return ' ; '; }).replace(/;f_\w+;/g, ' ; ');
  const some = new Set((n.either ?? []).flat()), must = f.filter(k => !some.has(k)); if (must.length) n.features = must;

  const kinds = []; for (const [re, k] of KINDS) if (hit(re)) kinds.push(...k);
  if (hit(chat ? OFFICE_CHAT : OFFICE)) kinds.push('office'); if (hit(ROOM)) { kinds.push('room'); n.purpose = 'rent'; }
  if (hit(COMMERCIAL) && !kinds.length) kinds.push(...Object.keys(TYPES).filter(k => group(k) === 'commercial'), 'commercialplot');
  if (kinds.length) n.types = [...new Set(kinds)];
  if (hit(SELL)) n.selling = true;
  const rent = hit(RENT), sale = hit(SALE); if (rent !== sale) n.purpose = rent ? 'rent' : 'sale';
  for (const [re, k] of ORDER) if (hit(re)) n.order ??= k;
  // A budget in crore can only mean buying, and one in thousands only renting. In a chat the whole conversation decides, see retrieve.js.
  if (!chat && !n.purpose && !rent && !sale) n.purpose = meant(n.price) ?? undefined; if (!n.purpose) delete n.purpose;

  const list = (t.match(/[\p{L}\p{N}_']+|[;,/]/gu) ?? []).map(w => w.length > 4 && !lex.vocab.has(w) && !STOP.has(w) && !lex.text.has(w) ? [...lex.vocab].find(v => v[0] === w[0] && oneOff(w, v)) ?? w : w);
  const places = [], cities = [], left = []; let cur = null, loose = [];
  const kind = u => u.includes('_') ? u.split('_')[0] : 'sector';
  for (let i = 0; i < list.length;) {
    const w = list[i], phrase = lex.phrases.find(p => p.every((x, j) => list[i + j] === x));
    if (phrase) {
      if (cur && !cur.head && loose.length) { cur.tokens.unshift(...phrase); cur.head = phrase; loose = []; } else places.push(cur = { head: phrase, tokens: [...phrase], units: {} });
      i += phrase.length; continue;
    }
    if (UNIT.test(w)) {
      const k = kind(w);
      if (!cur) { places.push(cur = { head: null, tokens: [], units: {} }); }
      else if (cur.units[k] && cur.units[k] !== w) places.push(cur = { head: cur.head, tokens: [...(cur.head ?? [])], units: {} });
      if (!cur.tokens.includes(w)) { cur.tokens.push(w); cur.units[k] = w; } if (!cur.head) loose.push(w);
    } else if (CITIES.includes(w)) cities.push(w);
    else if (/[\p{L}\p{N}]/u.test(w) && !STOP.has(w) && !(chat && /^\d/.test(w))) left.push(w);
    i++;
  }
  if (places.length) n.places = places.map(p => p.tokens).filter((p, i, a) => a.findIndex(q => q.join() === p.join()) === i);
  if (cities.length) n.cities = [...new Set(cities)];
  if (left.length) n.words = [...new Set(left)].slice(0, 12);
  if (chat) n.chat = true;
  return n;
}
export const meant = price => { const top = price?.max ?? price?.at ?? price?.min; return !top ? null : top >= 2.5e6 ? 'sale' : top <= 3e5 ? 'rent' : null; };
export const hasNeeds = n => ['refs', 'purpose', 'types', 'price', 'size', 'beds', 'places', 'cities', 'features', 'either', 'possession'].some(k => n[k]);

/* ---------- does it fit? ---------- */
// "Johar Town Phase 2" and a home that only says "Johar Town": it may well be there, so that is said and not "no".
const PART = /^(phase|gulberg|askari|johar|model)_/, unsure = (x, set) => x.some(w => PART.test(w)) && ![...set].some(w => PART.test(w)) && x.every(w => PART.test(w) || set.has(w));
const within = (v, r) => (r.min == null || v >= r.min * 0.9999) && (r.max == null || v <= r.max * 1.0001);
const sees = (set, w) => set.has(w) || [...set].some(x => (w.length > 1 && x.startsWith(w)) || (w.length > 4 && x.length > 4 && oneOff(w, x)));
const nameOf = tokens => tokens.map(w => w.includes('_') ? w.replace(/^(gulberg|askari|johar|model)_/, '').replace('_', ' ') : w).join(' ').replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\bParkview\b/, 'Park View').replace(/\bDha\b/, 'DHA').replace(/\bMm\b/, 'MM').replace(/\b(Block|Sector) ([a-z]\w*)/gi, (_, a, b) => a + ' ' + b.toUpperCase());

// Everything about this property that is not what they asked for. An empty list means it fits.
export function misses(p, n) {
  const m = [], add = (w, text, k) => m.push({ w, text, k }), b = bag(p);
  if (n.refs?.length && !n.refs.includes(p.ref)) add(9, 'another reference', 'ref');
  if (n.purpose && p.purpose !== n.purpose) add(8, p.purpose === 'rent' ? 'for rent' : 'for sale', 'purpose');
  if (n.types?.length && !n.types.includes(p.type)) add(n.types.some(t => group(t) === group(p.type)) ? 2 : 7, (TYPES[p.type]?.label ?? 'other type').toLowerCase(), 'type');
  if (n.places?.length && !n.places.some(x => x.every(w => b.place.has(w)))) { const part = n.places.some(x => unsure(x, b.place)); add(part ? 0.5 : n.places.some(x => b.place.has(x[0])) ? 1.6 : 3.2, 'in ' + (p.area || p.city || 'another area') + (part ? ', which phase or part is not given' : ''), part ? 'part' : 'place'); }
  if (n.cities?.length && p.city && !(n.places ? around(n.cities) : n.cities).some(c => b.city.has(c))) add(6, 'in ' + p.city, 'city');
  if (n.price) {
    if (!p.price) add(1.5, 'no price set', 'price');
    else if (n.price.max != null && p.price > n.price.max * 1.0001) add(1 + (p.price / n.price.max - 1) * 7, `${money(p.price - n.price.max)} over ${n.price.at ? 'that' : 'the budget'}`, 'price');
    else if (n.price.min != null && p.price < n.price.min * 0.9999) add(0.8 + (1 - p.price / n.price.min) * 5.5, `${money(p.price)}, below that`, 'price');
  }
  if (n.size) {
    const v = sqft(p.size, p.unit);
    if (!v) add(1.5, 'no size set', 'size');
    else if (!n.size.some(r => within(v, r))) { const off = Math.min(...n.size.flatMap(r => [r.min, r.max]).filter(Boolean).map(x => Math.abs(Math.log(v / x)))); add(0.8 + off * 3.2, `${n.size.some(r => r.min && v < r.min) ? 'smaller' : 'bigger'}: ${sizeText(p)}`, 'size'); }
  }
  for (const [k, word] of [['beds', 'bed'], ['baths', 'bath']]) if (n[k]) {
    if (!p[k]) add(1.4, `${word}rooms not given`, k); else if (!n[k].some(r => within(p[k], r))) add(0.7 + Math.min(...n[k].flatMap(r => [r.min, r.max]).filter(x => x != null).map(x => Math.abs(p[k] - x))) * 0.7, `${p[k]} ${word}`, k);
  }
  if (n.floors && p.floors !== n.floors) add(1, p.floors ? `${p.floors} floors` : 'floors not given', 'floors');
  if (n.floor && String(p.floor ?? '') !== n.floor) add(1, p.floor ? `floor ${p.floor}` : 'floor not given', 'floor');
  if (n.parking && !(p.parking >= n.parking)) add(0.8, p.parking ? `parking for ${p.parking}` : 'parking not given', 'parking');
  if (n.road && !(p.road >= n.road)) add(0.8, p.road ? `${p.road} ft road` : 'road width not given', 'road');
  if (n.possession && p.possession !== n.possession) add(1, p.possession ? 'possession later' : 'possession not given', 'possession');
  for (const f of n.features ?? []) if (!p.features?.includes(f) && !(n.places && f === 'park' && b.place.has('park'))) add(0.9, `not marked “${FEATURES[f].label.toLowerCase()}”`, f);
  for (const g of n.either ?? []) if (!g.some(f => p.features?.includes(f))) add(0.9, `not marked “${g.map(f => FEATURES[f].label.toLowerCase()).join('” or “')}”`, g[0]);
  for (const f of n.without ?? []) if (p.features?.includes(f)) add(1.2, FEATURES[f].label.toLowerCase(), f);
  if (n.status?.length && !n.status.includes(p.status)) add(9, p.status, 'status');
  if (!n.chat) for (const w of n.words ?? []) if (!sees(b.all, w)) add(5, `no “${w}”`, 'word');
  return m;
}
const SORT = {
  new: (a, b) => (b.updated ?? 0) - (a.updated ?? 0) || (b.id ?? 0) - (a.id ?? 0), cheap: (a, b) => (a.price || Infinity) - (b.price || Infinity), dear: (a, b) => (b.price || 0) - (a.price || 0),
  big: (a, b) => (sqft(b.size, b.unit) ?? 0) - (sqft(a.size, a.unit) ?? 0), small: (a, b) => (sqft(a.size, a.unit) ?? 1e12) - (sqft(b.size, b.unit) ?? 1e12)
};
// needs: one or more, and a property has to fit them all. hits: fits everything. close: the nearest ones, each with what differs.
export function search(list, needs, sort) {
  needs = [needs].flat(); const hits = [], close = [];
  for (const p of list) { const m = needs.flatMap(n => misses(p, n)); if (!m.length) hits.push(p); else { const w = m.reduce((s, x) => s + x.w, 0); if (w < 5.5) close.push({ p, w, miss: m }); } }
  const key = sort || needs.find(n => n.order)?.order || 'new', at = needs.find(n => n.price?.max)?.price.max, marks = needs.flatMap(n => n.chat ? n.words ?? [] : []);
  const near = p => marks.filter(w => w.length > 3 && bag(p).marks.has(w)).length;
  hits.sort((a, b) => near(b) - near(a) || (!sort && !needs.some(n => n.order) && at && needs.some(n => n.chat) ? Math.abs(at - a.price) - Math.abs(at - b.price) : SORT[key](a, b)));
  close.sort((a, b) => a.w - b.w || SORT.new(a.p, b.p));
  return { hits, close };
}

/* ---------- saying it back ---------- */
const short = v => money(v).replace(/^Rs /, '');
function span(r, show) {
  if (r.at) return show(r.at); if (r.min != null && r.max != null) return r.min === r.max ? show(r.min) : `${show(r.min)} to ${show(r.max)}`;
  return r.max != null ? 'up to ' + show(r.max) : show(r.min) + ' or more';
}
export function describe(n) {
  const out = [], unit = n.unit ?? 'marla', per = sqft(1, unit), area = v => { const x = v / per; return unit === 'marla' && x >= 20 && x % 20 < 0.01 ? `${x / 20} kanal` : `${Number(x.toFixed(x < 100 ? 2 : 0)).toLocaleString('en-US')} ${UNITS[unit]}`; };
  if (n.refs) out.push(...n.refs);
  if (n.types) { const g = [...new Set(n.types.map(group))], full = n.types.length > 2; out.push(full ? 'Commercial' : [...new Set(n.types.filter(t => t !== 'penthouse' || n.types.length === 1).filter(t => t !== 'commercialplot' || n.types.length === 1).map(t => TYPES[t].label))].join(' or ') || g[0]); }
  if (n.purpose) out.push(n.purpose === 'rent' ? 'For rent' : 'For sale');
  if (n.places) out.push(n.places.map(nameOf).join(' or ')); if (n.cities) out.push(nameOf(n.cities));
  if (n.size) out.push(n.size.map(r => span(r, area)).join(' or '));
  if (n.price) out.push((n.price.at ? 'about ' : '') + 'Rs ' + span(n.price, short).replace(/^up to /, '\u0000').replace(/^(.*)$/, '$1'));
  if (n.beds) out.push(n.beds.map(r => span(r, String)).join(' or ') + ' bed'); if (n.baths) out.push(n.baths.map(r => span(r, String)).join(' or ') + ' bath');
  if (n.floors) out.push(n.floors + (n.floors > 1 ? ' floors' : ' floor')); if (n.floor) out.push(n.floor === 'G' ? 'Ground floor' : 'Floor ' + n.floor); if (n.parking) out.push(n.parking > 1 ? `Parking for ${n.parking}` : 'Parking'); if (n.road) out.push(`${n.road} ft road or wider`);
  if (n.possession) out.push('Ready possession');
  for (const f of n.features ?? []) out.push(FEATURES[f].label); for (const g of n.either ?? []) out.push(g.map((f, i) => i ? FEATURES[f].label.toLowerCase() : FEATURES[f].label).join(' or ')); for (const f of n.without ?? []) out.push('Without ' + FEATURES[f].label.toLowerCase());
  if (!n.chat && n.words) out.push(...n.words.map(w => `“${w}”`));
  return out.map(x => x.startsWith('Rs \u0000') ? 'up to Rs ' + x.slice(4) : x);
}
