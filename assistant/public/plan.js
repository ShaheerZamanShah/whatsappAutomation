// A small site plan for each property, drawn from its own details: how big it is, which sides have roads, a park, what is built on it.
import { draw } from './ui.js';
import { group, sqft } from './property.js';

const n = v => Math.round(v * 10) / 10;
export function plan(p, big) {
  const W = big ? 220 : 80, H = 80, f = new Set(p.features ?? []), kind = group(p.type), area = sqft(p.size, p.unit) ?? 1800, gone = p.status === 'done' || p.status === 'hidden';
  const seed = [...String(p.ref || p.area || 'x')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
  const road = Math.min(20, Math.max(9, (p.road ? p.road / 4.2 : 10) + (f.has('mainroad') ? 7 : 0))), side = f.has('corner') ? 11 : 0, park = f.has('park') ? 17 : 0;
  const top = park, left = big ? 0 : 0, bottom = H - road, s = [];
  s.push(`<rect width="${W}" height="${H}" class="g"/>`);
  if (park) { s.push(`<rect width="${W}" height="${park}" class="k"/>`); for (let i = 0; i < W / 11; i++) s.push(`<circle cx="${n(6 + i * 11 + (seed * (i + 3)) % 4)}" cy="${n(6.5 + (seed * (i + 1)) % 5)}" r="${n(2.6 + (seed + i) % 2)}" class="t"/>`); }
  // Bigger land gets a wider and deeper parcel. 5 marla is a narrow strip, 4 kanal nearly fills the block.
  const big1 = Math.min(1, Math.max(0, Math.log(area / 500) / Math.log(40))), w = n((kind === 'apartments' ? 34 : 17 + big1 * 38)), d = n(Math.min(bottom - top - 5, 27 + big1 * 26)), cx = big ? 96 : 40, x = n(side ? (big ? 72 : 15) : cx - w / 2), y = n(bottom - d);
  if (side) s.push(`<rect x="${n(x - side)}" y="${top}" width="${side}" height="${H - top}" class="r"/><path d="M${n(x - side / 2)} ${top + 2}V${n(bottom - 2)}" class="c"/>`);
  // the neighbours
  const lots = []; for (let a = x + w; a < W; a += w) lots.push(a); for (let a = x - side; a > 0; a -= w) lots.push(-a);
  s.push(`<path d="M0 ${n(y)}H${n(side ? x - side : x)}M${n(x + w)} ${n(y)}H${W}${lots.map(a => a > 0 ? `M${n(a)} ${n(top)}V${bottom}` : `M${n(-a)} ${n(top)}V${bottom}`).join('')}" class="l"/>`);
  s.push(`<rect y="${bottom}" width="${W}" height="${road}" class="r"/><path d="M3 ${n(bottom + road / 2)}H${W}" class="c"/>`);
  s.push(`<rect x="${x}" y="${y}" width="${w}" height="${d}" class="p"/>`);
  const inset = kind === 'commercial' ? 2.2 : 3.6, bx = x + inset, bw = w - inset * 2, front = kind === 'houses' ? Math.min(9, d * 0.24) : 3.4, by = y + inset, bh = d - inset - front;
  if (kind === 'plots') s.push(`<path d="M${n(x + 4)} ${n(y + 4)}h4m-4 0v4M${n(x + w - 4)} ${n(y + 4)}h-4m4 0v4M${n(x + 4)} ${n(y + d - 4)}h4m-4 0v-4M${n(x + w - 4)} ${n(y + d - 4)}h-4m4 0v-4" class="m"/>${f.has('boundary') ? `<rect x="${n(x + 2)}" y="${n(y + 2)}" width="${n(w - 4)}" height="${n(d - 4)}" class="w"/>` : ''}`);
  else if (kind === 'apartments') { const c = bw / 3, r = bh / 3, at = (Number(p.floor) || seed) % 9; for (let i = 0; i < 9; i++) s.push(`<rect x="${n(bx + (i % 3) * c + 0.7)}" y="${n(by + Math.floor(i / 3) * r + 0.7)}" width="${n(c - 1.4)}" height="${n(r - 1.4)}" class="${i === at ? 'h' : 'b2'}"/>`); }
  else if (p.type === 'farmhouse') s.push(`<rect x="${n(bx + bw * 0.42)}" y="${n(by + 3)}" width="${n(bw * 0.5)}" height="${n(bh * 0.5)}" class="h"/>${f.has('pool') ? `<rect x="${n(bx + 2)}" y="${n(by + bh * 0.58)}" width="${n(bw * 0.4)}" height="${n(bh * 0.24)}" rx="3" class="q"/>` : ''}<circle cx="${n(bx + 5)}" cy="${n(by + 6)}" r="3" class="t"/><circle cx="${n(bx + 12)}" cy="${n(by + 10)}" r="2.500" class="t"/><circle cx="${n(bx + bw - 5)}" cy="${n(by + bh - 4)}" r="2.800" class="t"/>`);
  else {
    s.push(`<rect x="${n(bx)}" y="${n(by)}" width="${n(bw)}" height="${n(bh)}" class="h"/>`);
    if (kind === 'commercial') for (let i = 1; i < 4; i++) s.push(`<path d="M${n(bx + bw * i / 4)} ${n(by + bh * 0.62)}V${n(by + bh)}" class="i"/>`); else if (p.floors > 1 || f.has('basement')) s.push(`<rect x="${n(bx + bw * 0.16)}" y="${n(by + bh * 0.12)}" width="${n(bw * 0.68)}" height="${n(bh * 0.6)}" class="i"/>`);
    if (f.has('solar')) for (let i = 0; i < 3; i++) s.push(`<rect x="${n(bx + bw * 0.24 + i * bw * 0.19)}" y="${n(by + bh * 0.2)}" width="${n(bw * 0.13)}" height="${n(bh * 0.24)}" class="s"/>`);
    if (f.has('garden') || f.has('pool')) s.push(`<rect x="${n(x + 2)}" y="${n(y + d - front + 1.5)}" width="${n(w * 0.55)}" height="${n(front - 3)}" class="k"/>`);
  }
  return draw(`<svg class="plan${gone ? ' gone' : ''}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s.join('')}</svg>`);
}
