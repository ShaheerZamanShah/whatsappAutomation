// Page 2: every chat, who is answering it, and a place to write yourself.
import { st, h, api, toast, run, icon, ask, seg, clock, day, ago, urdu, body, nice, who, me, many } from './ui.js';
import { src } from './photos.js';

let sel = null, only = 'all';
const need = c => c.needs ? c.needs.split('\n').filter(Boolean) : [], mine = c => !!(c.pausedUntil || c.optedOut);
// Waiting means: they wrote last, and nobody is about to answer.
export const waits = c => !!c.open && !c.queued && !st.S.busy.includes(c.id);

export function bubbles(list, busy) {
  let last = null, was = '';
  // Photos of one property that went out together are shown together.
  const rows = list.reduce((o, m) => { const l = o.at(-1); if (m.photo && l?.shots && l.status === m.status && l.refs[0] === m.refs[0]) l.shots.push(m.photo); else o.push(m.photo ? { ...m, shots: [m.photo] } : m); return o; }, []);
  const out = rows.flatMap(m => {
    const side = m.who === 'customer' ? '' : m.who === 'you' ? '.out.you' : '.out', t = body(m), date = new Date(m.ts).toDateString(), head = m.who !== last || date !== was, first = date !== was; last = m.who; was = date;
    const why = m.who === 'assistant' && [m.questions?.length > 1 && `Answered ${m.questions.length} questions`, m.reason].filter(Boolean).join(' · ');
    return [first && h('div.date', {}, date === new Date().toDateString() ? 'Today' : new Date(m.ts).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })), h('div.m' + side, {}, m.who !== 'customer' && head && h('div.w', {}, m.who === 'you' ? 'You' : me()), m.shots ? h('div.bub.pics', {}, m.shots.map(id => { const a = h('a', { href: src(id), target: '_blank' }, h('img', { src: src(id, true), alt: 'Photo of ' + m.refs[0], onerror: () => a.replaceWith(h('span', {}, 'Photo, since removed')) })); return a; }), m.text && h('p', {}, m.text)) : h('div.bub' + (m.type === 'deleted' ? '.gone' : urdu(t) ? '.ur' : ''), { dir: 'auto' }, t),
      h('small', {}, m.status === 'failed' ? h('b.bad', {}, 'Not delivered') : [clock(m.ts), m.refs?.map(r => h('a.refl', { href: '#properties/' + r }, r))]), why && h('small.why', {}, why))].filter(Boolean);
  });
  return busy ? [...out, h('div.typing', {}, h('i'), h('i'), h('i'), `${me()} is writing`)] : out;
}
export function thread(id, log) {
  let key = '', fresh = true;
  return async () => {
    const list = await api('messages?id=' + encodeURIComponent(id)), busy = st.S.busy.includes(id), k = JSON.stringify([list, busy]); if (k === key) return list; key = k;
    const low = log.scrollHeight - log.scrollTop - log.clientHeight < 80; log.replaceChildren(...bubbles(list, busy)); if (low || fresh) log.scrollTop = log.scrollHeight; fresh = false; return list;
  };
}
function status(c) {
  const S = st.S, wait = c.open && ago(S.now - c.open.since);
  if (need(c).length) return ['need', need(c).at(-1)];
  if (c.optedOut) return ['no', 'Asked for no automatic replies'];
  if (S.busy.includes(c.id)) return ['bot', `${me()} is writing…`];
  if (c.queued) return ['bot', S.awake ? `${me()} is about to answer` : `${me()} answers when the hours begin`];
  if (c.open) return ['wait', wait === 'just now' ? 'Waiting for a reply' : `Waiting for ${wait}`];
  if (c.pausedUntil) return ['hum', `With you until ${clock(c.pausedUntil)}`];
  return S.settings.mode === 'off' ? ['no', `${me()} is off`] : ['bot', `${me()} answers here`];
}

export function chats(go) {
  const top = h('div'), rows = h('div.rows'), left = h('aside.list', {}, top, rows), th = h('section.th', { 'aria-label': 'Chat' }), wrap = h('div.chat', {}, left, th);
  let load = null, shown = null, headKey = '', listKey = '', topKey = '';
  const refresh = async () => { st.S = await api('state'); await update(); };
  const open = id => { sel = id; shown = null; return update(); };
  const groups = () => { const c = st.S.chats; return { all: c, wait: c.filter(waits), need: c.filter(x => need(x).length) }; };

  function side() {
    const S = st.S, g = groups(), can = g.wait.filter(c => !c.open.late && !c.optedOut), tk = JSON.stringify([only, g.all.length, g.wait.length, g.need.length, can.length, S.settings.mode, me()]);
    if (tk !== topKey) {
      topKey = tk;
      top.replaceChildren(h('div.filter', {}, seg('Which chats', [['all', `All ${g.all.length}`], ['wait', `Waiting ${g.wait.length}`], ['need', `Needs you ${g.need.length}`]], only, v => { only = v; topKey = listKey = ''; side(); }, '.full')),
        ...(can.length && S.settings.mode !== 'off' ? [h('div.catch', {}, h('p', {}, `${many(can.length, 'person is', 'people are')} waiting for a reply.`), h('button.btn.s.pri', { type: 'button', onclick: run(async () => { if (can.length > 1 && !await ask(`Let ${me()} answer them?`, [`${me()} reads each chat and answers what is still open:`, h('ul.names', {}, can.slice(0, 12).map(c => h('li', {}, h('b', {}, who(c)), ' ', body(c.last)))), can.length > 12 && `And ${can.length - 12} more.`], `Let ${me()} answer`)) return; const r = await api('catchup', { ids: can.map(c => c.id) }); await refresh(); toast(r.n ? `${me()} is answering ${many(r.n, 'chat')} now.` : 'Nothing was left to answer.'); }) }, `Let ${me()} answer`))] : []));
    }
    const show = groups()[only], lk = JSON.stringify([show, sel, S.busy, S.settings.mode, S.awake]); if (lk === listKey) return; listKey = lk;
    const f = rows.contains(document.activeElement) && document.activeElement.dataset.id;
    rows.replaceChildren(...(show.length ? show.map(c => { const [k, t] = status(c), from = c.last.who === 'customer' ? '' : c.last.who === 'you' ? 'You: ' : me() + ': ', text = body(c.last); return h('button.c', { type: 'button', 'data-id': c.id, 'aria-current': String(c.id === sel), onclick: run(() => open(c.id)) }, h('span.a', {}, h('b', {}, who(c)), h('time', {}, day(c.last.ts))), h('span.p', { dir: 'auto' }, from + text), h('span.st.' + k, {}, t)); }) : [h('p.none', {}, only === 'wait' ? 'Nobody is waiting for a reply.' : 'No chat needs you right now.')]));
    if (f) rows.querySelector(`[data-id="${CSS.escape(f)}"]`)?.focus();
  }

  async function update() {
    const S = st.S, name = me();
    if (!S.chats.length) { if (shown === 'none') return; shown = 'none'; wrap.classList.add('solo'); const linked = !!S.settings.phoneNumberId; return wrap.replaceChildren(h('div.empty', {}, h('h2', {}, 'No chats yet'), h('p', {}, linked ? `When someone writes to ${S.settings.phoneLabel}, the chat appears here.` : 'Connect your WhatsApp number first. You can already try the assistant on its own page.'), h('button.btn.pri', { type: 'button', onclick: () => go(linked ? 'zara' : 'zara/connect') }, linked ? `Try ${name} yourself` : 'Connect your number'))); }
    if (!wrap.contains(left)) { wrap.classList.remove('solo'); wrap.replaceChildren(left, th); shown = null; }
    side();
    const c = S.chats.find(x => x.id === sel); wrap.classList.toggle('one', !!c);
    if (!c) { if (shown !== 0) { shown = 0; th.replaceChildren(h('div.empty', {}, h('h2', {}, 'Choose a chat'), h('p', {}, 'Chats that need you are at the top of the list.'))); } return; }
    const hk = JSON.stringify([c.needs, c.pausedUntil, c.optedOut, c.name, c.summary, S.settings.mode, waits(c), c.open?.late, name]);
    if (shown !== sel || hk !== headKey) {
      const same = shown === sel, log = same ? th.querySelector('.log') : h('div.log', { tabindex: 0, 'aria-label': 'Messages' }); if (!same) load = thread(sel, log); shown = sel; headKey = hk;
      const give = v => run(async () => {
        const r = await api('chat', { id: c.id, what: v === 'zara' ? 'resume' : 'pause' }); await refresh();
        toast(v !== 'zara' ? `This chat is yours. ${name} stays quiet here.` : S.settings.mode === 'off' ? `${name} has this chat, but is switched off. Turn ${name} on at the top.` : r.waiting ? `${name} is reading the chat and answering now.` : `${name} has this chat and answers their next message.`);
      })();
      const skip = run(async () => { if (!await ask('Never answer this person?', [`${who(c)} goes on your “never answer” list and this chat leaves this page. Your WhatsApp is not affected.`], 'Never answer')) return; await api('chat', { id: c.id, what: 'skip' }); sel = null; shown = null; await refresh(); toast('Added to your “never answer” list.'); });
      const items = need(c), notes = [];
      if (items.length) notes.push(h('div.banner.need', {}, h('div.grow', {}, h('b', {}, 'For you'), items.length > 1 ? h('ul', {}, items.map(t => h('li', {}, t))) : h('p', {}, items[0])), h('button.btn.s', { type: 'button', onclick: run(async () => { await api('chat', { id: c.id, what: 'done' }); await refresh(); toast('Marked as done.'); }) }, icon('check'), 'Done')));
      if (c.optedOut) notes.push(h('div.banner', {}, h('p', {}, 'This person asked for no automatic replies.')));
      else if (waits(c)) notes.push(h('div.banner', {}, h('p', {}, c.open.late ? 'They have waited for more than a day. WhatsApp now only lets you write from your phone.' : `Their last message has no reply yet.`), !c.open.late && S.settings.mode !== 'off' && h('button.btn.s.pri', { type: 'button', onclick: () => give('zara') }, `Let ${name} answer`)));
      else if (c.pausedUntil && c.pausedBy === 'you') notes.push(h('div.banner', {}, h('p', {}, `You wrote in this chat yourself, so ${name} stays quiet here until ${clock(c.pausedUntil)}. ${name} answers what customers send to you, not what you send to them.`)));
      if (same) { for (const e of [...th.children]) if (e !== log && !e.matches('.say')) e.remove(); } else th.replaceChildren(log, compose(c.id));
      th.prepend(h('header', {}, h('button.round.back', { type: 'button', onclick: run(() => open(null)), 'aria-label': 'Back to all chats' }, icon('back')), h('div.grow', {}, h('h2', {}, who(c)), h('small', {}, [c.name && nice(c.phone), c.summary].filter(Boolean).join(' · '))),
        h('div.whose', {}, h('span', {}, 'Who answers'), seg('Who answers this chat', [['zara', name], ['you', 'You']], mine(c) ? 'you' : 'zara', give, '.who')), h('button.txt', { type: 'button', onclick: skip }, 'Never answer')), ...notes);
      if (!same) log.scrollTop = log.scrollHeight;
    }
    await load();
  }
  function compose(id) {
    const t = h('textarea', { rows: 1, 'aria-label': 'Your message', placeholder: innerWidth > 760 ? `Write a reply. ${me()} steps aside when you do` : 'Write a reply', dir: 'auto' }), b = h('button.btn.hum', { 'aria-label': 'Send' }, icon('send'), 'Send');
    const grow = () => { t.style.height = 'auto'; t.style.height = Math.min(150, t.scrollHeight) + 'px'; }; t.oninput = grow; t.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
    const form = h('form.say', { onsubmit: run(async () => { const text = t.value.trim(); if (!text || b.disabled) return; b.disabled = true; try { await api('write', { id, text }); t.value = ''; grow(); await refresh(); } finally { b.disabled = false; t.focus(); } }) }, t, b); return form;
  }
  return { nodes: [wrap], update };
}
