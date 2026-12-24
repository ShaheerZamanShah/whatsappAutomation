import { $, st, h, api, toast, run, ask, body, who, me, many, icon, field } from './ui.js';
import { properties } from './page-properties.js';
import { chats, waits } from './page-chats.js';
import { zara, TABS } from './page-zara.js';

const PAGES = { properties: ['Properties', 'home'], chats: ['Chats', 'chat'], zara: [null, 'dial'] };
let view = {}, first = true;
const alerts = h('div.alerts', { role: 'alert' });

async function go(to, force) {
  const [p, ...more] = String(to).split('/'), page = PAGES[p] ? p : 'properties', sub = decodeURIComponent(more.join('/'));
  if (!force && view.guard && !await view.guard()) return history.replaceState(null, '', '#' + st.page);
  view.leave?.(); st.page = page; history.replaceState(null, '', '#' + page + (sub ? '/' + sub : '')); $('#toast').textContent = '';
  for (const d of document.querySelectorAll('dialog.drawer')) d.close();
  view = page === 'properties' ? properties(sub) : page === 'chats' ? chats(go) : zara(go, setMode, TABS[sub] ? sub : '');
  $('#page').replaceChildren(alerts, ...view.nodes); $('#page').className = page; frame(); if (!first) $('#page').focus({ preventScroll: true }); first = false;
  await Promise.resolve(view.update?.()).catch(e => toast(e.message));
}

const MODE = { off: 'Off', test: 'Test only', on: 'Everyone' };
// Switching on also looks for people who wrote before, and have no reply yet.
async function setMode(mode) {
  const S = st.S, s = S.settings, n = me(); if (mode === s.mode) return;
  let ids = [];
  if (mode !== 'off' && s.phoneNumberId) {
    const box = h('div.openers', {}, h('p.hint', {}, 'Looking for messages without a reply…')), chosen = new Set();
    api('open?mode=' + mode).then(({ chats: l }) => box.replaceChildren(...(l.length ? [h('p', {}, h('b', {}, `${many(l.length, 'person has', 'people have')} no reply yet.`), ` ${n} can answer them right away:`), h('div.names', {}, l.map(c => { chosen.add(c.id); return h('label', {}, h('input.box', { type: 'checkbox', checked: true, onchange: e => e.target.checked ? chosen.add(c.id) : chosen.delete(c.id) }), h('span', {}, h('b', {}, who({ name: c.name, phone: c.id })), h('small', { dir: 'auto' }, body(c)))); }))] : [h('p.hint', {}, 'Nobody from the last day is waiting for a reply.')]))).catch(() => box.replaceChildren());
    const lines = mode === 'on' ? [`Anyone who messages ${s.phoneLabel || 'your number'} gets an automatic reply${s.skipNumbers.length ? `, except the ${many(s.skipNumbers.length, 'person', 'people')} on your “never answer” list` : ''}.`, S.props.sample ? `${S.props.sample} of your properties are still made up. Real people would be told about them.` : null, S.sample.length ? 'Some business information is still made up too.' : null, !s.skipNumbers.length ? 'Your “never answer” list is empty. Add family and friends first, so they don’t get automatic replies.' : null] : [s.testNumbers.length ? `Only ${many(s.testNumbers.length, 'test number')} will get replies.` : `Add a test number under “When ${n} replies”.`];
    if (!await ask(mode === 'on' ? 'Answer everyone?' : 'Answer test numbers only?', lines, mode === 'on' ? 'Answer everyone' : 'Switch', mode === 'on' && S.props.sample, box)) return frame(true);
    ids = [...chosen];
  }
  await api('settings', { mode }); const r = ids.length ? await api('catchup', { ids }) : null; await tick(); frame(true);
  toast({ off: `${n} is off. Nobody gets an automatic reply.`, test: 'Only your test numbers get replies now.', on: `${n} is answering everyone.` }[mode] + (r?.n ? ` ${many(r.n, 'earlier chat')} will be answered first.` : ''));
}

let frameKey = '';
function frame(force) {
  const S = st.S, s = S.settings, need = S.chats.filter(c => c.needs).length, wait = S.chats.filter(c => waits(c) && !c.needs).length, linked = !!s.phoneNumberId, bad = S.problems.some(p => p.where !== 'alert'), on = linked && s.mode !== 'off' && !st.lost, setup = !S.aiOK || !linked;
  const key = JSON.stringify([need, wait, linked, bad, st.lost, st.page, s.mode, s.businessName, s.assistantName, S.awake, setup]); if (key === frameKey && !force) return; frameKey = key;
  $('#biz').textContent = s.businessName; document.title = (need ? `(${need}) ` : '') + s.businessName;
  $('#tabs').replaceChildren(...Object.entries(PAGES).map(([k, [t, i]]) => h('a', { href: '#' + k, 'aria-current': k === st.page && 'page', onclick: e => { e.preventDefault(); go(k); } }, icon(i), h('span', {}, t ?? s.assistantName), k === 'chats' && need + wait > 0 && h('i' + (need ? '.need' : ''), { 'aria-label': `${need} need you, ${wait} waiting` }, need + wait), k === 'zara' && setup && h('i.dot', { 'aria-label': 'Set up is not finished' }))));
  const say = st.lost ? 'is not running' : !linked ? 'is not connected yet' : bad ? 'has a problem' : s.mode === 'off' ? 'is off' : !S.awake ? 'is resting until working hours' : s.mode === 'on' ? 'answers everyone' : 'answers test numbers', p = $('#power'), focus = p.contains(document.activeElement) && document.activeElement.dataset.m;
  p.className = !on ? 'off' : bad ? 'bad' : !S.awake ? 'rest' : '';
  p.replaceChildren(h('span.now', {}, h('b', {}, s.assistantName), ' ' + say), h('div.seg.dark', { role: 'group', 'aria-label': `Who ${s.assistantName} answers` }, Object.entries(MODE).map(([k, t]) => h('button', { type: 'button', 'data-m': k, 'aria-pressed': String(s.mode === k), onclick: run(() => setMode(k)) }, t))));
  if (focus) p.querySelector(`[data-m=${focus}]`)?.focus();
}

let flagged = null;
async function tick() {
  const S = st.S = await api('state'), linked = !!S.settings.phoneNumberId, lines = [...S.problems.map(p => [p.where === 'alert' ? '' : '.need', p.text]), ...S.ais.filter(a => a.state === 'bad' && !S.problems.some(p => p.text.includes(a.text))).map(a => ['.need', a.text, 'zara/connect']), ...(!S.aiOK ? [['.bot', 'Connect the AI to begin. It takes about two minutes.', 'zara/connect']] : !linked && st.page !== 'zara' ? [['.bot', 'Your WhatsApp number is not connected yet.', 'zara/connect']] : [])], k = JSON.stringify([lines, st.page]);
  if (alerts.dataset.k !== k) { alerts.dataset.k = k; alerts.replaceChildren(...lines.map(([c, t, to]) => h('div.banner' + c, {}, h('p', {}, t), to && h('button.btn.s', { type: 'button', onclick: () => go(to) }, 'Open Connections')))); }
  const need = new Map(S.chats.filter(c => c.needs).map(c => [c.id, c]));
  if (flagged && 'Notification' in window && Notification.permission === 'granted') for (const [id, c] of need) if (flagged.get(id)?.needs !== c.needs) new Notification(who(c) + ' needs you', { body: c.needs, tag: id });
  flagged = need;
}
// On the internet the page asks for the password first.
function door() {
  const i = h('input.inp', { type: 'password', autocomplete: 'current-password', required: true }), err = h('p.err', { role: 'alert' }), b = h('button.btn.pri', {}, 'Sign in');
  document.body.classList.add('shut'); for (const d of document.querySelectorAll('dialog')) d.remove(); document.title = 'Sign in';
  $('#page').className = 'door'; $('#page').replaceChildren(h('form.enter', { onsubmit: async e => {
    e.preventDefault(); err.textContent = ''; b.disabled = true;
    try { await api('enter', { password: i.value }); document.body.classList.remove('shut'); frameKey = ''; alerts.dataset.k = ''; await loop(true); } catch (x) { err.textContent = x.message; i.select(); }
    b.disabled = false;
  } }, h('span.mark'), h('h1', {}, 'WhatsApp assistant'), field('Password', i), err, b)); i.focus();
}
let next = null;
async function loop(start) {
  next = null;
  try { await tick(); st.lost = false; if (start) await go(location.hash.slice(1), true); else { frame(); await view.update?.(); } }
  catch (e) {
    if (e.status === 401) return door();
    if (!st.S) { $('#page').replaceChildren(h('div.empty', {}, h('h2', {}, 'Not running'), h('p', {}, e.message))); return next = setTimeout(loop, 2000, true); }
    if (!st.lost) { st.lost = true; alerts.dataset.k = ''; alerts.replaceChildren(h('div.banner.need', {}, h('p', {}, e.message))); frame(); }
  }
  next = setTimeout(loop, document.hidden ? 10000 : st.S?.busy.length || st.page === 'zara' || st.S?.import?.state === 'reading' ? 900 : 1800);
}
loop(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && next && st.S) { clearTimeout(next); loop(); } });
addEventListener('hashchange', () => { const p = location.hash.slice(1); if (st.S && p !== st.page) go(p); });
addEventListener('beforeunload', e => { if (document.querySelector('dialog.drawer.wide[open]')) e.preventDefault(); });
