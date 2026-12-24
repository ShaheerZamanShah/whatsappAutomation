// Photos of a property. They are made small on this device before they are sent, so they load fast and take little space.
import { h, api, icon, me } from './ui.js';

const LONG = 1600, THUMB = 480, MOST = 20;
export const src = (id, small) => `/photo/${id}${small ? '/small' : ''}`;
const code = url => url.slice(url.indexOf(',') + 1);
function draw(img, most, quality) {
  const k = Math.min(1, most / Math.max(img.width, img.height)), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', quality);
}
export async function shrink(file, asIs = '') {
  let img; try { img = await createImageBitmap(file); } catch { throw new Error(`${file.name ? `“${file.name}”` : 'A photo'} could not be opened. Use a JPG or PNG photo.`); }
  const out = { data: asIs && Math.max(img.width, img.height) <= LONG ? asIs : draw(img, LONG, 0.82), small: draw(img, THUMB, 0.78) }; img.close(); return out;
}
export const send = (property, x) => api('photos', { property, data: code(x.data), small: code(x.small) });

// The photos inside the "Edit property" form. Nothing changes until save() is called.
export function photoBox(ids = []) {
  const items = ids.map(id => ({ id })), grid = h('div.shots'), err = h('p.err', { role: 'alert' }); let busy = 0;
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, 'aria-label': 'Add photos', onchange: () => { const f = [...input.files]; input.value = ''; add(f); } });
  const tile = h('label.addshot', {}, icon('plus'), h('span', {}), input);
  const paint = () => {
    tile.children[1].textContent = busy ? 'Reading…' : items.length ? 'Add more' : 'Add photos'; tile.hidden = items.length >= MOST;
    grid.replaceChildren(...items.map((x, i) => h('div.shot', {}, h('img', { src: x.id ? src(x.id, true) : x.small, alt: `Photo ${i + 1}` }), i ? h('button.lead', { type: 'button', onclick: () => { items.splice(i, 1); items.unshift(x); paint(); } }, 'Make first') : h('span.lead', {}, 'First'), h('button.round', { type: 'button', 'aria-label': `Remove photo ${i + 1}`, onclick: () => { items.splice(items.indexOf(x), 1); paint(); } }, icon('x')))), tile);
  };
  async function add(files) {
    err.textContent = ''; busy++; paint();
    for (const f of files) { if (items.length >= MOST) { err.textContent = `A property can have up to ${MOST} photos.`; break; } try { items.push(await shrink(f)); } catch (x) { err.textContent = x.message; } paint(); }
    busy--; paint();
  }
  const files = e => [...e.dataTransfer.types].includes('Files');
  const node = h('section', { ondragover: e => { if (files(e)) { e.preventDefault(); tile.classList.add('on'); } }, ondragleave: () => tile.classList.remove('on'), ondrop: e => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); tile.classList.remove('on'); add([...e.dataTransfer.files]); } }, h('h3', {}, 'Photos'), grid, err, h('p.hint', {}, `${me()} sends them when a customer asks for photos or details, starting with the first one.`));
  paint();
  return {
    node, open: () => input.click(), busy: () => busy > 0, key: () => items.map(x => x.id ?? 'new' + x.small.length).join(),
    async save(property) {
      if (items.map(x => x.id).join() === ids.join()) return false;
      for (const x of items) if (!x.id) x.id = (await send(property, x)).id;
      await api('photos/keep', { property, ids: items.map(x => x.id) }); return true;
    }
  };
}

// Looking at the photos of one property.
export function gallery(ids, name) {
  const big = h('img.wide', { src: src(ids[0]), alt: `${name}, photo 1` }), strip = ids.length > 1 && h('div.strip', {}, ids.map((id, i) => h('button', { type: 'button', 'aria-label': `Photo ${i + 1}`, 'aria-pressed': String(!i), onclick: e => { big.src = src(id); big.alt = `${name}, photo ${i + 1}`; for (const b of strip.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, h('img', { src: src(id, true), alt: '' }))));
  return [big, strip];
}

/* ---------- photos inside a saved copy ---------- */
const read = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(code(String(r.result))); r.onerror = no; r.readAsDataURL(blob); });
export async function addPhotos(copy, tell) {
  const all = copy.properties.reduce((n, p) => n + (p.photos?.length ?? 0), 0); let n = 0;
  for (const p of copy.properties) { const out = []; for (const id of p.photos ?? []) { const r = await fetch(src(id)); if (r.ok) out.push(await read(await r.blob())); tell(++n, all); } if (out.length) p.photos = out; else delete p.photos; }
  return copy;
}
export const inCopy = copy => copy.properties.reduce((n, p) => n + (p.photos ?? []).filter(x => typeof x === 'string' && x.length > 100).length, 0);
export async function loadPhotos(copy, list, tell) {
  const all = inCopy(copy); let n = 0, ok = 0;
  for (const p of copy.properties) { const to = p.photos?.length && list.find(x => x.ref.toUpperCase() === String(p.ref).toUpperCase()); if (!to) continue;
    for (const x of p.photos) { if (typeof x !== 'string' || x.length <= 100) continue; tell(++n, all); try { const b = atob(x), bytes = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i); await send(to.id, await shrink(new Blob([bytes], { type: 'image/jpeg' }), 'data:image/jpeg;base64,' + x)); ok++; } catch (e) { if (e.status === 401) throw e; } } }
  return ok;
}
