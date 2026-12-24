// Page 3: how the assistant talks, what it does, when it replies, what it knows, and the connections. Every change saves at once.
import { st, h, api, toast, run, icon, ask, seg, flip, chips, field, pick, link, nice, many, me, urdu, clock } from './ui.js';
import { thread } from './page-chats.js';
import { addPhotos, loadPhotos, inCopy } from './photos.js';

let tab = 'talk', maker = null, live = null;       // maker: whose key is being typed in. live: keeps the AI list up to date while it is on screen
const cut = t => { t = t.replace(/\s+/g, ' ').trim(); return t.length > 110 ? t.slice(0, 109).replace(/\s\S*$/, '') + '…' : t; };
export const TABS = { talk: n => `How ${n} talks`, does: n => `What ${n} does`, when: n => `When ${n} replies`, knows: n => `What ${n} knows`, connect: () => 'Connections' };

/* ---------- the example at the top of "How Zara talks" ---------- */
const HI = { friendly: { e: 'Hi! ', r: 'Salam! ', u: 'السلام علیکم! ' }, professional: { e: 'Good afternoon. ', r: 'Assalam o alaikum. ', u: 'السلام علیکم۔ ' }, respectful: { e: 'Assalam o alaikum ji, thank you for writing to us. ', r: 'Assalam o alaikum ji, rabta karne ka shukriya. ', u: 'السلام علیکم جی، رابطہ کرنے کا شکریہ۔ ' }, direct: { e: '', r: '', u: '' } };
const SAID = {
  short: { e: 'Yes, a 10 marla house in Johar Town{p}{r}. It is a corner house with 4 bedrooms.', r: 'Ji, Johar Town mein 10 marla ghar hai{p}{r}. Corner hai, 4 bedroom.', u: 'جی، جوہر ٹاؤن میں 10 مرلہ گھر ہے{p}{r}۔ کارنر ہے، 4 بیڈروم۔' },
  medium: { e: 'Yes, we have a 10 marla corner house in Johar Town{b}{p}{r}. It has 4 bedrooms, 5 bathrooms and parking for 2 cars.', r: 'Ji, hamare paas Johar Town{b} mein 10 marla corner ghar hai{p}{r}. 4 bedroom, 5 bathroom aur 2 gariyon ki parking hai.', u: 'جی، ہمارے پاس جوہر ٹاؤن{b} میں 10 مرلہ کارنر گھر ہے{p}{r}۔ 4 بیڈروم، 5 باتھ روم اور 2 گاڑیوں کی پارکنگ ہے۔' },
  full: { e: 'Yes, we have a 10 marla corner house in Johar Town{b}{p}{r}.\n4 bedrooms, 5 bathrooms, 2 floors\nParking for 2 cars, gas, solar\n40 ft road, near a park and Emporium Mall\nPossession: ready now', r: 'Ji, hamare paas Johar Town{b} mein 10 marla corner ghar hai{p}{r}.\n4 bedroom, 5 bathroom, 2 floor\n2 gariyon ki parking, gas, solar\n40 ft road, park aur Emporium Mall ke qareeb\nPossession tayyar hai', u: 'جی، ہمارے پاس جوہر ٹاؤن{b} میں 10 مرلہ کارنر گھر ہے{p}{r}۔\n4 بیڈروم، 5 باتھ روم، 2 منزلیں\n2 گاڑیوں کی پارکنگ، گیس، سولر\n40 فٹ روڈ، پارک اور ایمپوریم مال کے قریب\nقبضہ تیار ہے' }
};
const THEN = { friendly: { e: ' Would you like to see it?', r: ' Dekhna chahenge?', u: ' کیا آپ دیکھنا چاہیں گے؟' }, professional: { e: ' Would you like to arrange a visit?', r: ' Kya aap visit karna chahenge?', u: ' کیا آپ وزٹ کرنا چاہیں گے؟' }, respectful: { e: ' If it suits you, may we know when you would like to visit?', r: ' Agar munasib lage to kab dekhna pasand karenge?', u: ' اگر مناسب لگے تو کب دیکھنا پسند کریں گے؟' }, direct: { e: ' Visit?', r: ' Kab dekhna hai?', u: ' کب دیکھنا ہے؟' } };
export function example(s) {
  const k = s.language === 'Urdu script' ? 'u' : s.language === 'Roman Urdu' ? 'r' : 'e', team = { e: '. Our team shares the price', r: ', price hamari team batayegi', u: '، قیمت ہماری ٹیم بتائے گی' }[k], intro = !s.greeting && s.introduce ? { e: `This is ${s.assistantName} from ${s.businessName}. `, r: `Main ${s.assistantName}, ${s.businessName} se. `, u: `میں ${s.businessName} سے ${s.assistantName}۔ ` }[k] : '';
  const t = SAID[s.length][k].replace('{b}', s.shareBlock ? { e: ', Block H', r: ', Block H', u: '، بلاک H' }[k] : '').replace('{p}', s.sharePrice ? { e: ' for Rs 4.2 crore', r: ', Rs 4.2 crore', u: '، 4.2 کروڑ روپے' }[k] : team).replace('{r}', s.shareRef ? ' (JT-12)' : '');
  return (s.greeting ? s.greeting + ' ' : HI[s.tone][k] + intro) + t + (s.invite ? (s.length === 'full' ? '\n' : '') + THEN[s.tone][k].slice(s.length === 'full' ? 1 : 0) : '') + (s.emoji === 'few' ? ' 🏡' : '');
}

export function zara(go, setMode, sub) {
  if (TABS[sub]) tab = sub;
  const root = h('div.wrap.zara'), pane = h('div.pane'), nav = h('nav.subs', { 'aria-label': 'Settings' }), tryer = practice();
  let editing = null;
  const save = async (b, say) => { const r = await api('settings', b); st.S = { ...st.S, settings: r }; if (say !== false) toast(say || 'Saved.'); return r; };
  const set = (k, after) => v => run(async () => { await save({ [k]: v }); after?.(); })();
  const txt = (k, o = {}, after) => h('input.inp', { value: st.S.settings[k], autocomplete: 'off', ...o, onchange: run(async e => { await save({ [k]: e.target.value }); after?.(); }) });
  const card = (title, lead, ...kids) => h('section.card', {}, h('h2', {}, title), lead && h('p.lead', {}, lead), kids);
  const swap = (label, el, hint) => h('div.line', {}, h('div.grow', {}, h('b', {}, label), hint && h('small', {}, hint)), el);
  const leave = async () => !editing?.() || ask('Leave without saving?', ['Your changes to this page will be lost.'], 'Leave without saving', true);

  /* ---------- how she talks ---------- */
  function talk() {
    const s = () => st.S.settings, n = me(), say = h('div.bub'), show = () => { const t = example(s()); say.textContent = t; say.dir = 'auto'; say.className = 'bub' + (urdu(t) ? ' ur' : ''); };
    const tones = [['friendly', 'Friendly', 'Warm and natural'], ['professional', 'Professional', 'Polite and businesslike'], ['respectful', 'Respectful', 'Traditional and patient'], ['direct', 'Direct', 'Straight to the answer']];
    const tone = h('div.tones', { role: 'group', 'aria-label': 'Tone' }, tones.map(([k, t, d]) => h('button', { type: 'button', 'data-v': k, 'aria-pressed': String(s().tone === k), onclick: e => { for (const b of tone.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); set('tone', show)(k); } }, h('b', {}, t), h('small', {}, d))));
    show();
    return [h('div.demo', {}, h('p', {}, 'Example'), h('div.m', {}, h('div.bub', {}, 'Do you have a 10 marla house in Johar Town?')), h('div.m.out', {}, say)),
      card('Tone', null, tone),
      card('Length and language', null,
        swap('Length of replies', seg('Length', [['short', 'Short'], ['medium', 'Medium'], ['full', 'Full details']], s().length, set('length', show))),
        swap('Language', pick([['same', 'Same as the customer'], ['English', 'Always English'], ['Roman Urdu', 'Always Roman Urdu'], ['Urdu script', 'Always اردو']], s().language, set('language', show), { 'aria-label': 'Language' }), st.S.ais.find(a => a.state === 'now')?.id === 'groq' ? 'Groq writes English and Roman Urdu well. Its Urdu script has small mistakes.' : null),
        flip('Use an emoji now and then', s().emoji === 'few', v => set('emoji', show)(v ? 'few' : 'none'))),
      card('Names and greeting', null, h('div.grid2', {}, field('Your business', txt('businessName', {}, show)), field('The assistant’s name', txt('assistantName', {}, () => { show(); draw(); }))),
        field('First message of a chat starts with', txt('greeting', { placeholder: 'Leave empty for a natural greeting', dir: 'auto' }, show), `Example: Assalam o alaikum, ${s().businessName} mein khush aamdeed!`), flip(`Say “I’m ${n} from ${s().businessName}” in the first reply`, s().introduce, set('introduce', show), 'Used when the box above is empty.'))];
  }

  /* ---------- what she does ---------- */
  const WAYS = { stay: 'Tell me, and keep chatting', quiet: 'Tell me, and go quiet', self: n => `${n} handles it alone` };
  const CASES = [['request', 'Wants to visit, sell or list a property', 'After collecting the details below'], ['discount', 'Asks for a discount or last price'], ['unknown', 'Asks something you haven’t written down'], ['media', 'Asks for videos, documents or photos you haven’t added'], ['person', 'Wants a person or a call'], ['complaint', 'Complains or is upset']];
  function does() {
    const s = st.S.settings, n = me(), allowed = { unknown: 1, discount: 1, media: 1 };
    return [card('Showing properties', null,
      swap('Properties in one reply', seg('How many', [1, 2, 3, 4, 5].map(x => [x, String(x)]), s.perReply, set('perReply')), 'At most this many, best fit first.'),
      swap('Photos of a property', seg('Photos at a time', [[0, 'None'], [2, '2'], [4, '4'], [6, '6'], [10, '10']], s.photos, set('photos')), 'Sent at a time when someone asks for photos or details. Each photo counts as one WhatsApp message.'),
      swap('When someone only says “I want a house”', seg('First step', [['ask', 'Ask first'], ['show', 'Show a mix']], s.vague, set('vague')), `Ask first: ${n} asks which city they are looking in and what kind of property they want.`),
      flip('Offer the closest ones when nothing fits', s.closest, set('closest'), `Nothing in the area they name? ${n} says so and offers what you have close by.`), flip('Suggest a visit when they like a property', s.invite, set('invite'))),
    card(`What ${n} may tell customers`, null, flip('Prices', s.sharePrice, set('sharePrice'), 'Off: your team tells the price.'), flip('Block, sector or street', s.shareBlock, set('shareBlock'), 'Off: only the society or area.'), flip('Reference numbers, such as JT-12', s.shareRef, set('shareRef'))),
    card('When you are needed', `Whatever you choose, ${n} still answers the rest of the message.`, CASES.map(([k, t, d]) => swap(t, pick(Object.entries(WAYS).filter(([w]) => w !== 'self' || allowed[k]).map(([w, l]) => [w, typeof l === 'function' ? l(n) : l]), s.handle[k], v => run(() => save({ handle: { [k]: v } }))(), { 'aria-label': t }), d))),
    collect(), rules()];
  }
  function collect() {
    const box = h('div.asks'), items = st.S.settings.collect.map(l => { const [a, ...b] = l.split(':'); return { name: a.trim(), need: b.join(':').split(',').map(x => x.trim()).filter(Boolean) }; });
    const put = () => save({ collect: items.filter(x => x.name && x.need.length).map(x => `${x.name}: ${x.need.join(', ')}`) }), paint = () => box.replaceChildren(...items.map((x, i) => {
      const add = h('input', { placeholder: 'Add a detail', 'aria-label': 'Add a detail for ' + (x.name || 'this request') }), push = run(async () => { const v = add.value.replace(/[:,]/g, ' ').trim(); if (!v) return; x.need.push(v); await put(); paint(); box.children[i].querySelector('input:last-of-type')?.focus(); });
      add.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); push(); } }; add.onblur = () => add.value.trim() && push();
      return h('div.askrow', {}, h('div.row', {}, h('input.inp', { value: x.name, placeholder: 'When someone wants to… (Visit a property)', 'aria-label': 'Request', onchange: run(async e => { x.name = e.target.value.replace(/:/g, ' ').trim(); await put(); }) }), h('button.round', { type: 'button', 'aria-label': 'Remove ' + x.name, onclick: run(async () => { items.splice(i, 1); await put(); paint(); }) }, icon('x'))),
        h('div.bits', {}, x.need.map((d, j) => h('span.bit', {}, d, h('button', { type: 'button', 'aria-label': 'Remove ' + d, onclick: run(async () => { x.need.splice(j, 1); await put(); paint(); }) }, icon('x')))), add));
    }), h('button.btn.s', { type: 'button', onclick: () => { items.push({ name: '', need: [] }); paint(); box.querySelector('.askrow:last-of-type .inp').focus(); } }, icon('plus'), 'Add a request'));
    paint(); return card(`What ${me()} finds out first`, 'You only hear about a request once these details are known.', box);
  }
  function rules() {
    const box = h('div.rules'), items = st.S.settings.rules.map(r => ({ ...r })), put = () => save({ rules: items }), add = h('input.inp', { placeholder: 'Example: always ask how they found us', 'aria-label': 'New rule' });
    const paint = () => box.replaceChildren(...items.map((r, i) => h('div.rule' + (r.on ? '' : '.off'), {}, h('button.flip.bare', { type: 'button', role: 'switch', 'aria-checked': String(r.on), 'aria-label': r.text, onclick: run(async () => { r.on = !r.on; await put(); paint(); }) }, h('i', {})), h('input.inp', { value: r.text, 'aria-label': 'Rule', onchange: run(async e => { r.text = e.target.value.trim(); if (!r.text) items.splice(i, 1); await put(); paint(); }) }), h('button.round', { type: 'button', 'aria-label': 'Delete rule', onclick: run(async () => { items.splice(i, 1); await put(); paint(); }) }, icon('x')))));
    paint(); return card('Your own rules', `Write them in plain words. ${me()} follows every rule that is switched on.`, box, h('form.row', { onsubmit: run(async () => { const t = add.value.trim(); if (!t) return; items.push({ text: t, on: true }); add.value = ''; await put(); paint(); add.focus(); }) }, h('div.grow', {}, add), h('button.btn', {}, 'Add rule')));
  }

  /* ---------- when she replies ---------- */
  const numbers = (k, hint, empty) => {
    const box = h('div.bits.block'), add = h('input', { inputmode: 'tel', placeholder: 'Add a number, 0300 1234567', 'aria-label': 'Add a number' });
    const paint = () => box.replaceChildren(...st.S.settings[k].map(x => h('span.bit', {}, nice(x), h('button', { type: 'button', 'aria-label': 'Remove ' + nice(x), onclick: run(async () => { await save({ [k]: st.S.settings[k].filter(y => y !== x) }); paint(); }) }, icon('x')))), add);
    const push = run(async () => { if (!add.value.trim()) return; const n = st.S.settings[k].length, r = await api('settings', { [k]: [...st.S.settings[k], ...add.value.split(/[,\n]/)] }); if (r[k].length === n) throw new Error('Check that number. Type it like 0300 1234567.'); st.S = { ...st.S, settings: r }; add.value = ''; paint(); add.focus(); toast('Saved.'); });
    add.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); push(); } }; add.onblur = () => add.value.trim() && push(); paint(); return [box, h('p.hint', {}, st.S.settings[k].length ? hint : empty)];
  };
  function when() {
    const s = st.S.settings, n = me(), hours = h('div.hours'), days = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']], hs = () => st.S.settings.hours, put = b => run(async () => { await save({ hours: { ...hs(), ...b } }, false); paint(); })();
    const paint = () => { const o = hs(); hours.replaceChildren(...(o.on ? [chips(days, o.days, v => put({ days: v })), h('div.pair', {}, h('input.inp', { type: 'time', value: o.from, 'aria-label': 'From', onchange: e => put({ from: e.target.value }) }), h('span', {}, 'to'), h('input.inp', { type: 'time', value: o.to, 'aria-label': 'To', onchange: e => put({ to: e.target.value }) })), h('p.hint', {}, o.when === 'inside' ? `Messages that come at other times are answered when these hours begin.` : `${n} covers for you outside these hours. During them, messages wait for you, and ${n} answers what is left afterwards.`)] : [])); };
    paint(); const speed = [3, 6, 15].reduce((a, b) => Math.abs(b - s.waitSeconds) < Math.abs(a - s.waitSeconds) ? b : a);
    const pauses = [[30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [720, '12 hours'], [1440, '1 day']], late = [[0, 'Leave them for me'], [60, 'Up to 1 hour old'], [360, 'Up to 6 hours old'], [720, 'Up to 12 hours old'], [1380, 'Up to 23 hours old']];
    const mode = seg('Who gets replies', [['off', 'Nobody'], ['test', 'Test numbers'], ['on', 'Everyone']], s.mode, v => run(async () => { await setMode(v); mode.set(st.S.settings.mode); })());
    return [card(`Who ${n} answers`, null, swap('Right now', mode), h('div.fld', {}, h('label', {}, 'Test numbers'), numbers('testNumbers', 'Only these people get replies while testing.', 'Add your second phone, then choose “Test numbers” above to try the real thing.')), h('div.fld', {}, h('label', {}, 'Never answer'), numbers('skipNumbers', `${n} never writes to these people and doesn’t show their chats.`, 'Add family, friends and suppliers, so they never get an automatic reply.'))),
      card('Working hours', null, swap(`${n} works`, pick([['always', 'All day, every day'], ['inside', 'Only in these hours'], ['outside', 'Only outside these hours']], s.hours.on ? s.hours.when : 'always', v => put(v === 'always' ? { on: false } : { on: true, when: v }), { 'aria-label': 'Working hours' })), hours),
      card('Taking turns with you', `When you reply in a chat, from your phone or from here, ${n} goes quiet in that chat.`,
        swap(`${n} stays quiet for`, pick(pauses.some(p => p[0] === s.pauseMinutes) ? pauses : [[s.pauseMinutes, many(s.pauseMinutes, 'minute')], ...pauses], s.pauseMinutes, set('pauseMinutes'), { 'aria-label': 'Quiet time' })),
        swap('If they are still waiting after that', pick([['true', `${n} answers them`], ['false', 'Only remind me']], String(s.stepIn), v => set('stepIn')(v === 'true'), { 'aria-label': 'After the quiet time' })),
        swap(`Messages from when ${n} was not running`, pick(late.some(p => p[0] === s.catchUpMinutes) ? late : [[s.catchUpMinutes, `Up to ${s.catchUpMinutes} minutes old`], ...late], s.catchUpMinutes, set('catchUpMinutes'), { 'aria-label': 'Old messages' }), `Which ones ${n} answers when it starts again.`)),
      card('Speed and alerts', null, swap('Before answering', pick([[3, 'Answer quickly'], [6, 'Wait a moment'], [15, 'Wait longer']], speed, set('waitSeconds'), { 'aria-label': 'Speed' }), 'Waiting lets people finish when they send several short messages. A finished question is answered sooner.'),
        h('div.grid2', {}, field('Alert this other phone when you are needed', h('input.inp', { value: s.alertNumber ? nice(s.alertNumber) : '', inputmode: 'tel', placeholder: 'Optional', onchange: run(async e => { const v = e.target.value.trim(), r = await save({ alertNumber: v }, false); if (v && !r.alertNumber) throw new Error('Check that number. Type it like 0300 1234567.'); toast('Saved.'); }) }), 'That phone must have written to your number in the last 24 hours.'), field('Stop after this many replies a month', txt('monthlyLimit', { type: 'number', min: 0 }), 'Meta gives 1,000 free replies a month, then charges for each one.')),
        'Notification' in window && Notification.permission === 'default' && h('button.btn.s', { type: 'button', onclick: async e => { const b = e.currentTarget; await Notification.requestPermission(); b.remove(); } }, 'Also show alerts on this computer'))];
  }

  /* ---------- what she knows ---------- */
  function knows() {
    const n = me(), P = st.S.props, box = h('div'); let pages = [], cur = null;
    const load = async file => { pages = await api('knowledge'); show(file === undefined ? null : pages.find(p => p.file === file) ?? null, file === null); };
    const show = (p, fresh) => {
      cur = p; editing = null; if (!p && !fresh) return box.replaceChildren(h('div.pages', {}, pages.map(x => h('button', { type: 'button', onclick: () => show(x) }, h('b', {}, x.title.replace(/^\d+\s+/, '')), x.sample && h('span.tag.hold', {}, 'Made up'), h('small', {}, cut(x.text)))), h('button.add', { type: 'button', onclick: () => show(null, true) }, icon('plus'), 'Add a page')));
      const title = h('input.inp', { value: p?.title ?? '' }), text = h('textarea.inp.ta', { rows: 14, dir: 'auto', value: p?.text ?? '' }), err = h('p.err', { role: 'alert' }), was = title.value + text.value; editing = () => title.value + text.value !== was;
      box.replaceChildren(h('form.form', { onsubmit: async e => { e.preventDefault(); err.textContent = ''; try { await api('knowledge', { file: p?.file, title: title.value, text: text.value }); editing = null; await load(); st.S = await api('state'); toast(`Saved. ${n} uses it from the next reply.`); } catch (x) { err.textContent = x.message; } } },
        p?.sample && h('div.banner', {}, h('p', {}, 'This page is made up. Replace it with your own information.')), field('Title', title), field(`What ${n} should know`, text), err,
        h('div.row', {}, h('button.btn.pri', {}, 'Save page'), h('button.btn', { type: 'button', onclick: async () => { if (await leave()) show(null); } }, 'Back'), p && h('button.txt.red', { type: 'button', onclick: run(async () => { if (!await ask('Delete this page?', [`“${p.title}” will be deleted. This can’t be undone.`], 'Delete page', true)) return; await api('knowledge/remove', { file: p.file }); await load(); toast('Page deleted.'); }) }, 'Delete page'))));
      if (fresh) title.focus();
    };
    load().catch(e => toast(e.message));
    return [card('Your properties', `${n} searches this list for every message, and only says what is written there.`, h('div.line', {}, h('div.grow', {}, h('b', {}, `${many(P.n, 'property', 'properties')}, ${P.open} available`), h('small', {}, [many(P.photos, 'photo'), P.sample > 0 && `${P.sample} of them are made up`].filter(Boolean).join(', '))), h('button.btn', { type: 'button', onclick: () => go('properties') }, 'Open Properties'))),
      card('About your business', 'Office address, timings, commission, how a purchase works, common questions and their answers.', box)];
  }

  /* ---------- connections ---------- */
  function connect() {
    const S = st.S, s = S.settings, picker = h('div');
    const key = (id, label, saved, btn, fn) => { const i = h('input.inp', { type: 'password', id, autocomplete: 'off', spellcheck: 'false', placeholder: saved ? `Saved ${saved}` : 'Paste the key here' }), err = h('p.err', { role: 'alert' }), b = h('button.btn.pri', {}, btn); return h('form.fld', { onsubmit: async e => { e.preventDefault(); err.textContent = ''; b.disabled = true; b.textContent = 'Checking…'; try { await fn(i.value); i.value = ''; } catch (x) { err.textContent = x.message; } b.disabled = false; b.textContent = btn; } }, h('label', { for: id }, label), h('div.row', {}, h('div.grow', {}, i), b), err); };
    const show = l => picker.replaceChildren(l.length ? h('div', {}, h('b', {}, 'Choose your number'), h('div.row', {}, l.map(n => h('button.btn', { type: 'button', onclick: run(async () => { await api('number', { id: n.id }); st.S = await api('state'); draw(); toast('Connected to ' + n.label); }) }, n.label + (n.name ? ` (${n.name})` : ''))))) : h('p.err', {}, 'The key works, but Kapso has no connected number yet. Connect your number in Kapso first, then press the button again.'));
    const steps = (list, done) => done ? h('details.steps', {}, h('summary', {}, 'How to get a key'), list) : list;
    return [card('This month', null, h('dl.use', {}, h('div', {}, h('dt', {}, 'Automatic replies sent'), h('dd', {}, `${S.month.sent.toLocaleString('en-US')} of ${s.monthlyLimit.toLocaleString('en-US')}`)), (S.keys.claude || S.month.cost > 0) && h('div', {}, h('dt', {}, 'Claude cost, about'), h('dd', {}, '$' + S.month.cost.toFixed(S.month.cost < 1 ? 3 : 2))), S.month.usual > 0 && h('div', {}, h('dt', {}, 'Usual time to reply'), h('dd', {}, many(Math.max(1, Math.round(S.month.usual / 1000)), 'second'))), h('div', {}, h('dt', {}, 'WhatsApp last checked'), h('dd', {}, S.lastSync ? clock(S.lastSync) : 'Not yet')))),
      card('The AI', S.aiOK ? `${me()} uses the first one that is open. When its limit is used up, the next one takes over by itself, and she goes back when it opens again.` : 'Add at least one key. You can then try the assistant on the right, without WhatsApp.', makers(key, steps),
        h('p.hint', {}, 'Keys are kept only where this program runs, and are never shown again.')),
      card('WhatsApp', s.phoneNumberId ? `Connected to ${s.phoneLabel}. You can keep using this number in the WhatsApp Business app.` : 'Your own number keeps working in the WhatsApp Business app on your phone.', h('details.steps', { open: !s.phoneNumberId }, h('summary', {}, 'How to connect a number'),
        h('ol.do', {}, h('li', {}, 'Use your number in the “WhatsApp Business” app for about a week. Turn off its Greeting and Away messages.'), h('li', {}, 'Open ', link('https://app.kapso.ai/', 'app.kapso.ai'), ' and create a free account.'), h('li', {}, 'Choose Connected numbers, Connect new number, then WhatsApp Business App.'), h('li', {}, 'Log in with Facebook, enter your number, and create a business portfolio if asked.'), h('li', {}, 'Scan the QR code with the camera inside the WhatsApp Business app and tap Connect.'), h('li', {}, 'In Kapso, open Integrations, API keys, create a key and paste it here.')), h('p.note', {}, 'If Meta wants an SMS code, or offers “a display name with a virtual number”, stop and go back. That path would not connect your own number.')),
        key('kk', 'Kapso API key', S.keys.kapso, 'Save and find my number', async k => { const r = await api('kapso', { key: k }); st.S = await api('state'); if (r.numbers.length === 1) { draw(); toast('Connected to ' + r.numbers[0].label); } else show(r.numbers); }), picker),
      moving(), S.online && card('This page', 'You stay signed in on this device for 30 days.', h('div.row', {}, h('button.btn', { type: 'button', onclick: run(async () => { await api('leave', {}); location.reload(); }) }, 'Sign out')))];
  }

  // The three AIs in the order they are used. Each opens to show how to get its key.
  function makers(key, steps) {
    const S = st.S, s = S.settings, NOTE = { gemini: 'Free', groq: 'Free', claude: 'Paid' };
    const HOW = {
      gemini: [['Open ', link('https://aistudio.google.com/apikey', 'aistudio.google.com/apikey'), ' and sign in with a Google account.'], ['Press Create API key, copy the key and paste it here.']],
      groq: [['Open ', link('https://console.groq.com/keys', 'console.groq.com/keys'), ' and sign in or create a free account.'], ['Press Create API Key, give it any name, copy the key and paste it here. It starts with gsk_.']],
      claude: [['Open ', link('https://platform.claude.com/', 'platform.claude.com'), ' and create an account.'], ['Add $5 of credit under Billing. With the cheapest model that covers thousands of replies.'], ['Open ', link('https://platform.claude.com/keys/api-keys', 'API keys'), ', create a key, copy it and paste it here. It starts with sk-ant-.']]
    }, MORE = {
      gemini: 'It stays free as long as billing is off for that Google project. On the free plan, Google may use the messages to improve its products.',
      groq: 'The free plan covers about 40 to 50 replies a day, then a simpler Groq model takes over.',
      claude: 'Paid per reply, and only used when the free ones can’t answer.' + (S.online ? '' : ' If you already signed in with “ant auth login”, leave the box empty and press the button.')
    };
    const says = a => a.state === 'off' ? 'No key yet' : a.state === 'now' ? 'Answers customers now' : a.state === 'next' ? 'Ready to take over' : a.state === 'full' ? `Limit used up, opens again about ${clock(a.opens)}` : a.text;
    const open = maker ?? (S.aiOK ? '' : 'gemini'), marks = {};
    const node = h('div.ais', {}, S.ais.map(({ id, name }, i) => {
      const saved = S.keys[id], is = marks[id] = h('small.is'), done = async text => { maker = ''; st.S = await api('state'); draw(); toast(text); };
      return h('details.ai', { open: open === id, ontoggle: e => { if (e.target.open) { maker = id; for (const d of node.children) if (d !== e.target) d.open = false; } else if (maker === id) maker = ''; } },
        h('summary', {}, h('i', { 'aria-hidden': 'true' }, String(i + 1)), h('span.grow', {}, h('b', {}, name), h('small', {}, NOTE[id]), is), h('span.txt', {}, saved ? 'Change' : 'Add key')),
        h('div.in', {}, steps(h('ol.do', {}, HOW[id].map(x => h('li', {}, ...x))), saved),
          key('k-' + id, name + ' API key', saved, 'Save and check', async k => { await api('ai', { provider: id, key: k }); await done(name + ' is connected.'); }),
          id === 'claude' && saved && h('div.line', {}, h('b.grow', {}, 'Model'), pick(S.models.map(m => [m.id, `${m.name} (${m.note})`]), s.model, set('model'), { 'aria-label': 'Claude model' })),
          h('p.hint', {}, MORE[id]),
          saved && h('button.txt.red', { type: 'button', onclick: run(async () => { if (!await ask(`Remove the ${name} key?`, [`${me()} stops using ${name}. You can add a key again at any time.`], 'Remove key', true)) return; await api('ai', { provider: id, remove: true }); await done(`${name} is removed.`); }) }, `Remove the ${name} key`)));
    }));
    live = () => { for (const a of st.S.ais) { const el = marks[a.id], text = says(a); if (el.textContent !== text || el.dataset.s !== a.state) { el.textContent = text; el.dataset.s = a.state; } } }; live();
    return node;
  }

  // One file to keep safe, or to move everything to another computer or server.
  function moving() {
    const file = h('input', { type: 'file', accept: '.json', hidden: true, onchange: run(async e => {
      const got = e.target.files[0]; e.target.value = ''; if (!got) return; let b; try { b = JSON.parse(await got.text()); } catch { throw new Error('This is not a copy made by the assistant.'); }
      if (!Array.isArray(b?.properties)) throw new Error('This is not a copy made by the assistant.');
      if (!await ask('Load this copy?', [`It has ${many(b.properties.length, 'property', 'properties')} ${inCopy(b) ? many(inCopy(b), 'photo') + ' ' : ''}and ${many(b.pages?.length ?? 0, 'business page')}, saved on ${new Date(b.saved).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.`, `It replaces the properties${st.S.props.photos ? `, their ${many(st.S.props.photos, 'photo')}` : ''}, business pages and settings that are here now.`], 'Load copy', st.S.props.n > 0)) return;
      const r = await api('copy', { ...b, properties: b.properties.map(({ photos, ...p }) => p) }), n = inCopy(b) && await loadPhotos(b, (await api('properties')).list, (i, all) => toast(`Loading photo ${i} of ${all}. Keep this page open.`)); st.S = await api('state'); draw(); toast(`Loaded ${many(r.properties, 'property', 'properties')}${n ? `, ${many(n, 'photo')}` : ''} and ${many(r.pages, 'business page')}.${r.left ? ` ${r.left} could not be read.` : ''}`);
    }) });
    return card('Move or keep a copy', 'One file with your properties, photos, business pages and settings. Keys and chats are not in it. It includes your private notes, so don’t share it.', h('div.row', {}, h('button.btn', { type: 'button', onclick: run(async () => {
      const b = await addPhotos(await api('copy'), (i, all) => toast(`Adding photo ${i} of ${all}…`)), a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' })), download: `assistant copy ${b.saved.slice(0, 10)}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Saved in your Downloads folder.');
    }) }, 'Save a copy'), h('button.btn', { type: 'button', onclick: () => file.click() }, 'Load a copy'), file));
  }

  const PANES = { talk, does, when, knows, connect };
  function draw() {
    editing = live = null; const n = me();
    nav.replaceChildren(...Object.entries(TABS).map(([k, t]) => h('button', { type: 'button', 'aria-current': k === tab && 'page', onclick: async () => { if (k === tab || !await leave()) return; tab = k; history.replaceState(null, '', '#zara/' + k); draw(); root.parentElement.scrollTop = 0; } }, t(n), k === 'connect' && (!st.S.aiOK || !st.S.settings.phoneNumberId) && h('i', { 'aria-label': 'Not finished' }))));
    pane.replaceChildren(...PANES[tab]().flat(9).filter(Boolean)); tryer.name();
  }
  root.append(h('h1.sr', {}, me()), nav, h('div.cols', {}, pane, tryer.node)); draw();
  return { nodes: [h('div.scroll', {}, root)], update: () => { live?.(); return tryer.update(); }, leave: null, guard: leave };
}

/* ---------- trying it out ---------- */
const IDEAS = ['Salam, 10 marla ka ghar chahiye', 'DHA mein plot hai? Price kya hai, corner hai, aur possession?', 'What is your commission?', 'Can you give me a discount?', 'I want to visit on Saturday', 'Are you a robot?'];
function practice() {
  const log = h('div.log', { tabindex: 0, 'aria-label': 'Test chat' }), bar = h('div'), load = thread('practice', log), head = h('h2'), inp = h('textarea', { rows: 1, 'aria-label': 'Write as a customer', placeholder: 'Write as a customer', dir: 'auto' });
  let empty = null;
  const grow = () => { inp.style.height = 'auto'; inp.style.height = Math.min(120, inp.scrollHeight) + 'px'; }; inp.oninput = grow; inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); say('customer')(); } };
  const send = (text, as) => run(async () => { await api('practise', { text, as }); st.S = await api('state'); await update(); }), say = as => () => { const t = inp.value.trim(); inp.value = ''; grow(); inp.focus(); if (t) send(t, as)(); };
  async function update() {
    const list = await load(), c = st.S.practice, n = me();
    if (!list.length) { const k = String(st.S.aiOK); if (empty !== k || !log.childElementCount) { empty = k; log.replaceChildren(h('div.ideas', {}, h('p', {}, st.S.aiOK ? 'Write like a customer, or tap one of these. Nothing goes to WhatsApp.' : 'Connect the AI under Connections first.'), st.S.aiOK && IDEAS.map(t => h('button', { type: 'button', onclick: send(t, 'customer') }, t)))); } } else empty = null;
    const k = JSON.stringify([c?.needs, c?.pausedUntil, c?.optedOut, n]); if (bar.dataset.k === k) return; bar.dataset.k = k;
    const items = c?.needs?.split('\n') ?? [], back = (c?.pausedUntil || c?.optedOut) && h('button.btn.s', { type: 'button', onclick: run(async () => { await api('chat', { id: 'practice', what: 'resume' }); st.S = await api('state'); await update(); }) }, `Give it to ${n}`);
    bar.replaceChildren(...(items.length ? [h('div.banner.need', {}, h('p', {}, h('b', {}, 'You would be told: '), items.join('. ')), back)] : c?.optedOut ? [h('div.banner', {}, h('p', {}, 'This customer asked for no automatic replies.'), back)] : c?.pausedUntil ? [h('div.banner.hum', {}, h('p', {}, `You replied, so ${n} is quiet in this chat.`), back)] : []));
  }
  const node = h('aside.try', { 'aria-label': 'Test chat' }, h('header', {}, head, h('button.txt', { type: 'button', onclick: run(async () => { await api('practise', { reset: true }); st.S = await api('state'); await update(); }) }, 'Start again')), bar, log,
    h('form.say', { onsubmit: e => { e.preventDefault(); say('customer')(); } }, inp, h('button.btn.pri', { 'aria-label': 'Send as customer' }, icon('send'))), h('button.txt.as', { type: 'button', onclick: say('you') }, 'Send as yourself instead, to see it step aside'));
  return { node, update, name: () => head.textContent = `Try ${me()}` };
}
