// Turns an uploaded file into plain text or a table, on this computer. No file is sent anywhere by this part.
import { inflateRawSync, inflateSync } from 'node:zlib';

export class FileError extends Error {}
const un = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/* ---------- Excel and Word are zip files with text inside ---------- */
export function unzip(buf) {
  let end = buf.length - 22; while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new FileError('This file is damaged or incomplete.');
  const files = new Map(); let at = buf.readUInt32LE(end + 16), total = 0;
  for (let i = 0, n = buf.readUInt16LE(end + 10); i < n && buf.readUInt32LE(at) === 0x02014b50; i++) {
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), nl = buf.readUInt16LE(at + 28), xl = buf.readUInt16LE(at + 30), cl = buf.readUInt16LE(at + 32), local = buf.readUInt32LE(at + 42), name = buf.toString('utf8', at + 46, at + 46 + nl);
    files.set(name.replace(/\\/g, '/'), () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), raw = buf.subarray(start, start + size), out = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: 60e6 });
      if ((total += out.length) > 120e6) throw new FileError('This file is too big.');
      return out.toString('utf8');
    });
    at += 46 + nl + xl + cl;
  }
  return files;
}
const col = r => [...r.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
function xlsx(buf) {
  const z = unzip(buf), read = n => z.get(n)?.() ?? '';
  const wb = read('xl/workbook.xml'), rels = read('xl/_rels/workbook.xml.rels');
  if (!wb) throw new FileError('This Excel file could not be read. Save it again as .xlsx or .csv.');
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(m => [...(m[1] ?? '').replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => un(t[1])).join(''));
  const target = Object.fromEntries([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => [m[0].match(/\bId="([^"]+)"/)?.[1], m[0].match(/\bTarget="([^"]+)"/)?.[1]]));
  const tables = [];
  for (const s of wb.matchAll(/<sheet\b[^>]*>/g)) {
    if (/state="(?:hidden|veryHidden)"/.test(s[0])) continue;
    const t = target[s[0].match(/r:id="([^"]+)"/)?.[1]]; if (!t) continue;
    const xml = read(t.startsWith('/') ? t.slice(1) : 'xl/' + t), rows = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row = [];
      for (const c of (r[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const kind = c[1].match(/\bt="(\w+)"/)?.[1], i = c[1].match(/\br="([A-Z]+)\d+"/)?.[1], v = c[2]?.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1];
        const val = kind === 's' ? shared[+v] : kind === 'inlineStr' ? [...(c[2] ?? '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => un(x[1])).join('') : kind === 'b' ? (v === '1' ? 'yes' : 'no') : kind === 'e' ? '' : v == null ? '' : kind === 'str' ? un(v) : String(+Number(v).toFixed(6));
        row[i ? col(i) : row.length] = String(val ?? '').trim();
      }
      rows.push(Array.from(row, x => x ?? ''));
    }
    if (rows.some(r => r.some(Boolean))) tables.push({ name: un(s[0].match(/\bname="([^"]*)"/)?.[1] ?? ''), rows });
  }
  return { tables };
}
function docx(buf) {
  const xml = unzip(buf).get('word/document.xml')?.();
  if (!xml) throw new FileError('This Word file could not be read. Save it again as .docx.');
  const para = x => un([...x.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>|<\/w:(p)>/g)].map(m => m[1] ?? (m[2] === 'tab' ? '\t' : '\n')).join('')).trim();
  const body = xml.replace(/<w:del\b[\s\S]*?<\/w:del>/g, ''), out = [], tables = [];
  for (const m of body.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>|<w:p\b[^>]*?(?:\/>|>[\s\S]*?<\/w:p>)/g)) {
    if (m[1]) { const rows = [...m[1].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map(r => [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>|<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g)].map(c => para(c[0]).replace(/\n+/g, ' '))); tables.push({ name: '', rows }); out.push(...rows.map(r => r.join(' | ')), ''); }
    else out.push(para(m[0]));
  }
  return { text: out.join('\n'), tables };
}

/* ---------- tables saved as text ---------- */
export function csv(text) {
  const head = text.split('\n').slice(0, 5).join('\n'), n = c => head.split(c).length, sep = [',', ';', '\t', '|'].sort((a, b) => n(b) - n(a))[0], rows = [[]]; let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; } else if (c === sep) { rows.at(-1).push(cell.trim()); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; rows.push([]); } else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell.trim());
  return rows.filter(r => r.some(Boolean));
}
function decode(buf) {
  if (buf[0] === 0xFF && buf[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf); if (buf[0] === 0xFE && buf[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

/* ---------- PDF ---------- */
const WIN = new TextDecoder('windows-1252'), bytes = s => Buffer.from(s, 'latin1');
const GLYPHS = { space: ' ', bullet: '•', endash: '–', emdash: '—', quoteright: '’', quoteleft: '‘', quotedblleft: '“', quotedblright: '”', hyphen: '-', period: '.', comma: ',', slash: '/', colon: ':', semicolon: ';', parenleft: '(', parenright: ')', plus: '+', ampersand: '&', percent: '%', at: '@', numbersign: '#', underscore: '_', bar: '|', equal: '=', asterisk: '*', question: '?', exclam: '!', quotesingle: "'", quotedbl: '"', fi: 'fi', fl: 'fl', ff: 'ff', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
class Pdf {
  constructor(buf) {
    this.s = buf.toString('latin1'); this.objs = new Map();
    if (!this.s.slice(0, 1024).includes('%PDF')) throw new FileError('This PDF is damaged.');
    if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(this.s)) throw new FileError('This PDF is locked with a password. Remove the password, or copy its text and paste it here.');
    const re = /(?:^|[\s>])(\d+)\s+(\d+)\s+obj\b/g; let m;
    while ((m = re.exec(this.s))) this.objs.set(+m[1], { at: re.lastIndex });
    for (const [, o] of [...this.objs]) { const d = this.dict(o); if (/\/Type\s*\/ObjStm\b/.test(d)) this.unpack(o, d); }
  }
  dict(o) { if (o.d != null) return o.d; const end = this.s.indexOf('endobj', o.at), st = this.s.indexOf('stream', o.at), cut = st >= 0 && (end < 0 || st < end) ? st : end; o.stream = cut === st && st >= 0 ? st : -1; return o.d = this.s.slice(o.at, cut < 0 ? undefined : cut); }
  data(o) {
    const d = this.dict(o); if (o.stream < 0 || o.stream == null) return '';
    let a = o.stream + 6; if (this.s[a] === '\r') a++; if (this.s[a] === '\n') a++;
    const len = this.val(d, 'Length'), n = /^\d+$/.test(len) ? +len : -1; let b = n >= 0 && /^\s*endstream/.test(this.s.slice(a + n, a + n + 14)) ? a + n : this.s.indexOf('endstream', a);
    let raw = bytes(this.s.slice(a, b)); const f = this.val(d, 'Filter') ?? '';
    for (const x of f.match(/\/\w+/g) ?? []) {
      if (x === '/FlateDecode' || x === '/Fl') raw = inflateSync(raw, { finishFlush: 2, maxOutputLength: 60e6 });
      else if (x === '/ASCII85Decode' || x === '/A85') raw = a85(raw.toString('latin1')); else if (x === '/ASCIIHexDecode' || x === '/AHx') raw = Buffer.from(raw.toString('latin1').replace(/[^0-9a-f]/gi, ''), 'hex'); else return '';
    }
    const pred = +(d.match(/\/Predictor\s+(\d+)/)?.[1] ?? 1); if (pred >= 10) raw = unpredict(raw, +(d.match(/\/Columns\s+(\d+)/)?.[1] ?? 1));
    return raw.toString('latin1');
  }
  unpack(o, d) {
    let body; try { body = this.data(o); } catch { return; }
    const first = +(this.val(d, 'First') ?? 0), nums = body.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < nums.length; i += 2) if (!this.objs.has(nums[i])) this.objs.set(nums[i], { d: body.slice(first + nums[i + 1], nums[i + 3] == null ? undefined : first + nums[i + 3]), stream: -1 });
  }
  // The value of a key at the top level of a dictionary, following references.
  raw(d, key) {
    let i = d.indexOf('<<'); if (i < 0) return null; i += 2;
    while (i < d.length) {
      const t = token(d, i); if (!t || t.v === '>>') return null; const v = value(d, t.end); if (t.v === '/' + key) return v.v; i = v.end;
    }
    return null;
  }
  val(d, key) { const v = this.raw(d, key); return v == null ? null : this.deref(v); }
  deref(v) { const m = v.match(/^\s*(\d+)\s+\d+\s+R\s*$/); if (!m) return v; const o = this.objs.get(+m[1]); return o ? this.dict(o).trim() : ''; }
  ref(v) { const m = v?.match(/^\s*(\d+)\s+\d+\s+R/); return m ? this.objs.get(+m[1]) : null; }
  pages() {
    const out = [], seen = new Set();
    const walk = (o, res) => { if (!o || seen.has(o) || out.length > 400) return; seen.add(o); const d = this.dict(o), r = this.val(d, 'Resources') ?? res, kids = this.val(d, 'Kids'); if (kids) for (const k of kids.matchAll(/(\d+)\s+\d+\s+R/g)) walk(this.objs.get(+k[1]), r); else out.push({ d, res: r }); };
    for (const o of this.objs.values()) if (/\/Type\s*\/Catalog\b/.test(this.dict(o))) walk(this.ref(this.raw(this.dict(o), 'Pages')), '');
    if (!out.length) for (const o of this.objs.values()) if (/\/Type\s*\/Page\b/.test(this.dict(o))) out.push({ d: this.dict(o), res: this.val(this.dict(o), 'Resources') ?? '' });
    return out;
  }
  font(d) {
    const f = { map: null, wide: false, enc: null, width: () => 0.5 }; if (!d) return f;
    const sub = this.val(d, 'Subtype'), enc = this.val(d, 'Encoding') ?? ''; f.wide = sub?.trim() === '/Type0';
    const tu = this.ref(this.raw(d, 'ToUnicode')); if (tu) f.map = cmap(this.data(tu));
    if (f.wide) {
      const df = this.deref((this.val(d, 'DescendantFonts') ?? '').replace(/^\s*\[|\]\s*$/g, '')), w = new Map(), W = this.val(df, 'W') ?? '', dw = +(this.val(df, 'DW') ?? 1000);
      for (const m of W.replace(/^\s*\[/, '').matchAll(/(\d+)\s*\[([^\]]*)\]|(\d+)\s+(\d+)\s+([\d.]+)/g)) { if (m[1]) m[2].trim().split(/\s+/).forEach((x, i) => w.set(+m[1] + i, +x)); else for (let c = +m[3]; c <= +m[4] && c - m[3] < 5000; c++) w.set(c, +m[5]); }
      f.width = c => (w.get(c) ?? dw) / 1000;
    } else {
      const first = +(this.val(d, 'FirstChar') ?? 0), W = (this.val(d, 'Widths') ?? '').replace(/[[\]]/g, ' ').trim().split(/\s+/).map(Number); if (W.length > 1) f.width = c => (W[c - first] || 500) / 1000;
      const diff = enc.match(/\/Differences\s*\[([\s\S]*?)\]/)?.[1]; if (diff) { f.enc = new Map(); let c = 0; for (const t of diff.match(/\/[^\s/[\]]+|\d+/g) ?? []) { if (t[0] !== '/') c = +t; else { const g = t.slice(1), u = GLYPHS[g] ?? (g.length === 1 ? g : g.match(/^uni([0-9A-F]{4})$/)?.[1] ? String.fromCharCode(parseInt(g.slice(3), 16)) : null); if (u) f.enc.set(c, u); c++; } } }
    }
    return f;
  }
  text() {
    const pages = [];
    for (const p of this.pages()) {
      const c = this.raw(p.d, 'Contents') ?? '', inner = this.ref(c) && this.ref(c).stream === -1 ? this.deref(c) : c, refs = [...inner.matchAll(/(\d+)\s+\d+\s+R/g)].map(m => this.objs.get(+m[1])).filter(Boolean), out = [];
      try { this.draw(refs.map(o => this.data(o)).join('\n'), p.res, [1, 0, 0, 1, 0, 0], out, 0); } catch { /* a page that cannot be read is left out */ }
      pages.push(layout(out));
    }
    return pages;
  }
  draw(code, res, base, out, deep) {
    const fonts = this.val(res, 'Font') ?? '', forms = this.val(res, 'XObject') ?? '', known = (this.known ??= new Map());
    const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
    let ctm = base, tm = [1, 0, 0, 1, 0, 0], tl = tm, font = null, size = 1, lead = 0, cs = 0, ws = 0, hz = 1; const stack = [], args = [];
    const show = str => {
      if (!font) return; const start = mul(tm, ctm); let s = '', w = 0; const step = font.wide ? 2 : 1;
      for (let i = 0; i < str.length; i += step) { const c = font.wide ? (str.charCodeAt(i) << 8 | str.charCodeAt(i + 1)) : str.charCodeAt(i); s += font.map?.get(c) ?? font.enc?.get(c) ?? (font.wide ? '' : WIN.decode(Uint8Array.of(c))); w += font.width(c) * size + cs + (step === 1 && c === 32 ? ws : 0); }
      tm = mul([1, 0, 0, 1, w * hz, 0], tm); const end = mul(tm, ctm);
      if (s) out.push({ x: start[4], y: start[5], x2: end[4], h: Math.hypot(start[2], start[3]) * size || size, s });
    };
    for (let i = 0; i < code.length;) {
      const t = token(code, i); if (!t) break; i = t.end; const v = t.v, c = v[0];
      if (c === '(' || c === '<' && v !== '<<' || c === '/' || /^[+-.\d]/.test(v)) { args.push(v); continue; }
      if (v === '[' || v === '<<') { const x = value(code, t.start); args.push(x.v); i = x.end; continue; }
      const n = k => Number(args[k]) || 0;
      if (v === 'q') stack.push([ctm, font, size, lead, cs, ws, hz]); else if (v === 'Q') { if (stack.length) [ctm, font, size, lead, cs, ws, hz] = stack.pop(); }
      else if (v === 'cm') ctm = mul([0, 1, 2, 3, 4, 5].map(n), ctm); else if (v === 'BT') tm = tl = [1, 0, 0, 1, 0, 0];
      else if (v === 'Tf') { const o = this.raw(fonts, args[0]?.slice(1)); if (!known.has(o)) known.set(o, this.font(o && this.deref(o))); font = known.get(o); size = n(1); }
      else if (v === 'Tm') tm = tl = [0, 1, 2, 3, 4, 5].map(n); else if (v === 'Td' || v === 'TD') { if (v === 'TD') lead = -n(1); tm = tl = mul([1, 0, 0, 1, n(0), n(1)], tl); }
      else if (v === 'TL') lead = n(0); else if (v === 'Tc') cs = n(0); else if (v === 'Tw') ws = n(0); else if (v === 'Tz') hz = n(0) / 100; else if (v === 'T*') tm = tl = mul([1, 0, 0, 1, 0, -lead], tl);
      else if (v === 'Tj') show(str(args.at(-1))); else if (v === "'" || v === '"') { tm = tl = mul([1, 0, 0, 1, 0, -lead], tl); show(str(args.at(-1))); }
      else if (v === 'TJ') { const a = args.at(-1) ?? ''; for (let k = 1; k < a.length;) { const x = token(a, k); if (!x || x.v === ']') break; k = x.end; if (x.v[0] === '(' || x.v[0] === '<') show(str(x.v)); else tm = mul([1, 0, 0, 1, -Number(x.v) / 1000 * size * hz, 0], tm); } }
      else if (v === 'Do' && deep < 6) { const o = this.ref(this.raw(forms, args[0]?.slice(1))); if (o && /\/Subtype\s*\/Form\b/.test(this.dict(o))) { const d = this.dict(o), m = (this.val(d, 'Matrix') ?? '').match(/-?[\d.]+/g)?.map(Number); this.draw(this.data(o), this.val(d, 'Resources') ?? res, m?.length === 6 ? mul(m, ctm) : ctm, out, deep + 1); } }
      else if (v === 'BI') { const e = code.slice(i).search(/\sEI\s/); i = e < 0 ? code.length : i + e + 4; }
      args.length = 0;
    }
  }
}
function token(s, i) {
  for (;;) { while (i < s.length && ' \t\r\n\f\0'.includes(s[i])) i++; if (s[i] !== '%') break; while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; }
  if (i >= s.length) return null; const start = i, c = s[i];
  if (c === '(') { let d = 1; i++; while (i < s.length && d) { if (s[i] === '\\') i++; else if (s[i] === '(') d++; else if (s[i] === ')') d--; i++; } }
  else if (c === '<' && s[i + 1] === '<' || c === '>' && s[i + 1] === '>') i += 2; else if (c === '<') { i = s.indexOf('>', i); i = i < 0 ? s.length : i + 1; } else if ('[]{}>)'.includes(c)) i++;
  else { i++; while (i < s.length && !' \t\r\n\f\0()<>[]{}/%'.includes(s[i])) i++; }
  return { v: s.slice(start, i), start, end: i };
}
function value(s, i) {
  const t = token(s, i); if (!t) return { v: '', end: s.length };
  if (t.v === '[' || t.v === '<<') { const shut = t.v === '[' ? ']' : '>>'; let k = t.end; for (;;) { const x = token(s, k); if (!x) return { v: s.slice(t.start), end: s.length }; if (x.v === shut) return { v: s.slice(t.start, x.end), end: x.end }; k = x.v === '[' || x.v === '<<' ? value(s, x.start).end : x.end; } }
  const m = /^\d+$/.test(t.v) && /^\s+\d+\s+R(?![A-Za-z])/.exec(s.slice(t.end, t.end + 24)); return m ? { v: t.v + m[0], end: t.end + m[0].length } : { v: t.v, end: t.end };
}
function str(v = '') {
  if (v[0] === '<') { const h = v.replace(/[^0-9a-f]/gi, ''); return Buffer.from(h.length % 2 ? h + '0' : h, 'hex').toString('latin1'); }
  return v.slice(1, -1).replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' })[c] ?? (/^[0-7]/.test(c) ? String.fromCharCode(parseInt(c, 8) & 255) : /^[\r\n]/.test(c) ? '' : c));
}
function cmap(t) {
  const m = new Map(), u = h => { let s = ''; for (let i = 0; i + 3 < h.length + 1 && i < h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return s; };
  for (const b of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const x of b[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f\s]*)>/gi)) m.set(parseInt(x[1], 16), u(x[2].replace(/\s/g, '')));
  for (const b of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const x of b[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(?:<([0-9a-f]+)>|\[([^\]]*)\])/gi)) {
    const a = parseInt(x[1], 16), z = Math.min(parseInt(x[2], 16), a + 65535);
    if (x[4]) [...x[4].matchAll(/<([0-9a-f]+)>/gi)].forEach((y, i) => m.set(a + i, u(y[1]))); else { const s = u(x[3]), last = s.charCodeAt(s.length - 1); for (let c = a; c <= z; c++) m.set(c, s.slice(0, -1) + String.fromCharCode(last + c - a)); }
  }
  return m;
}
function a85(s) { const out = []; let n = 0, k = 0; for (const c of s.replace(/^<~/, '')) { if (c === '~') break; if (c === 'z' && !k) { out.push(0, 0, 0, 0); continue; } if (c < '!' || c > 'u') continue; n = n * 85 + c.charCodeAt(0) - 33; if (++k === 5) { out.push(n / 16777216 & 255, n >> 16 & 255, n >> 8 & 255, n & 255); n = k = 0; } } if (k) { for (let i = k; i < 5; i++) n = n * 85 + 84; out.push(...[n / 16777216 & 255, n >> 16 & 255, n >> 8 & 255].slice(0, k - 1)); } return Buffer.from(out); }
function unpredict(b, w) { const out = []; let prev = Buffer.alloc(w); for (let i = 0; i + w < b.length + 1 && i < b.length; i += w + 1) { const f = b[i], r = Buffer.from(b.subarray(i + 1, i + 1 + w)); for (let k = 0; k < r.length; k++) { const a = k ? r[k - 1] : 0, u = prev[k], c = k ? prev[k - 1] : 0; let p = 0; if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; } r[k] = r[k] + p & 255; } out.push(r); prev = r; } return Buffer.concat(out); }
// Urdu in a PDF is often stored back to front. The version with more everyday words wins.
const EVERY = /مرلہ|کنال|پلاٹ|گھر|مکان|برائے|فروخت|کرایہ|میں|کا|کی|ہے|لاکھ|کروڑ|قریب|ٹا[ؤو]ن|بلاک|فیز/g;
function rtl(s) { if (!/[\u0600-\u06FF]{2}/.test(s)) return s; const back = [...s].reverse().join('').replace(/[A-Za-z0-9.,/-]*[A-Za-z0-9][A-Za-z0-9.,/ -]*/g, m => [...m].reverse().join('')); return (back.match(EVERY) ?? []).length > (s.match(EVERY) ?? []).length ? back : s; }
// Pieces of text are put back into lines, and wide gaps become columns.
function layout(items) {
  const lines = []; items = items.filter(i => i.s !== '');
  for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) { const l = lines.find(l => Math.abs(l.y - it.y) < Math.max(2, it.h * 0.45)); if (l) l.items.push(it); else lines.push({ y: it.y, h: it.h, items: [it] }); }
  let prev = null; const out = [];
  for (const l of lines.sort((a, b) => b.y - a.y)) {
    let s = '', end = null; for (const it of l.items.sort((a, b) => a.x - b.x)) { const gap = end == null ? 0 : it.x - end; s += (gap > it.h * 1.6 ? '\t' : gap > it.h * 0.16 && !/\s$/.test(s) && !/^\s/.test(it.s) ? ' ' : '') + it.s; end = it.x2; }
    if (prev != null && prev - l.y > l.h * 2.1) out.push(''); prev = l.y; if (s.trim()) out.push(rtl(s.normalize('NFKC').replace(/[^\S\t]+/g, ' ').trim()));
  }
  return out.join('\n').normalize('NFKC');
}

/* ---------- any file ---------- */
// Returns { text }, { tables } or { image }.
export function readFile(name, buf) {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '', head = buf.subarray(0, 8).toString('latin1');
  if (!buf.length) throw new FileError('This file is empty.');
  const image = head.startsWith('\x89PNG') ? 'image/png' : head.startsWith('\xFF\xD8') ? 'image/jpeg' : buf.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null;
  if (image) return { image: { type: image, data: buf.toString('base64') } };
  if (head.startsWith('%PDF') || ext === 'pdf') { const pages = new Pdf(buf).text(), text = pages.join('\n\n'); if (text.replace(/\s/g, '').length < 20) throw new FileError('This PDF is a scan, so it has no text to read. Take a screenshot of the list and upload that, or paste the text.'); return { text, pdf: true }; }
  if (head.startsWith('PK')) return unzip(buf).has('xl/workbook.xml') ? xlsx(buf) : docx(buf);
  if (head.startsWith('\xD0\xCF\x11\xE0')) throw new FileError(`This is an old ${ext === 'doc' ? 'Word' : 'Excel'} file. Open it, choose Save as, pick .${ext === 'doc' ? 'docx' : 'xlsx'}, and upload that.`);
  if (buf.subarray(0, 4000).includes(0) && !(buf[0] >= 0xFE)) throw new FileError('This kind of file can’t be read. Use Excel, CSV, Word, PDF, a text file or a screenshot.');
  const text = decode(buf);
  if (ext === 'csv' || ext === 'tsv') return { tables: [{ name: '', rows: csv(text) }] };
  return { text };
}
