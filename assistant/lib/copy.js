// One file with everything you filled in, to keep safe or to move to another computer or server.
// Keys and chats are left out: keys are typed in again, and recent chats come from WhatsApp by themselves.
const KIND = 'whatsapp-assistant';

export function pack({ store, properties, knowledge }) {
  const { phoneNumberId, phoneLabel, model, mode, ...settings } = store.settings;
  return { kind: KIND, version: 1, saved: new Date().toISOString(), settings, properties: properties.all().map(({ id, updated, ...p }) => p),       /* photos are only named here: the page adds them */ pages: knowledge.pages().map(p => ({ title: p.title, text: (p.sample ? '[SAMPLE]\n' : '') + p.text })) };
}

export function unpack(b, { store, properties, knowledge, cleanSettings }) {
  if (b?.kind !== KIND || !Array.isArray(b.properties) || !Array.isArray(b.pages)) throw new Error('This is not a copy made by the assistant.');
  if (b.version > 1) throw new Error('This copy was made by a newer version. Update this one first.');
  const { mode, model, ...settings } = b.settings ?? {}; let left = 0;
  store.saveSettings(cleanSettings(settings));                     // who gets answers is never changed by a copy
  properties.remove(properties.all().map(p => p.id));
  for (const p of [...b.properties].reverse()) try { properties.save(p); } catch { left++; }
  for (const p of knowledge.pages()) knowledge.remove(p.file);
  for (const p of b.pages) try { knowledge.save(p); } catch { left++; }
  store.set('properties', true);
  return { properties: properties.all().length, pages: knowledge.pages().length, left };
}
