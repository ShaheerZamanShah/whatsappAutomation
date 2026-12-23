// The pieces every test uses: stand-in WhatsApp and AI services, and a fresh assistant that keeps everything in memory.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../lib/store.js';
import { Knowledge } from '../lib/knowledge.js';
import { Properties } from '../lib/properties.js';
import { SAMPLES } from '../lib/samples.js';
import { Engine } from '../lib/engine.js';
import { AI } from '../lib/ai.js';
import { WhatsApp } from '../lib/whatsapp.js';
import { fakeKapso, fakeClaude, fakeGroq } from './fake.js';

export const A = '923001112233', B = '923004445566', C = '923007778899';
export const wait = ms => new Promise(r => setTimeout(r, ms));
export async function until(fn, ms = 6000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out waiting for: ' + fn); await wait(10); } }

export async function setup(t, { answer = () => ({}), settings = {}, live, clock = 0, homes = false } = {}) {
  const kapso = await fakeKapso(), groq = settings.model === 'openai/gpt-oss-120b', claude = await (groq ? fakeGroq : fakeClaude)(answer);
  const dir = mkdtempSync(join(tmpdir(), 'know-')); writeFileSync(join(dir, 'Facts.txt'), '[SAMPLE]\nOffice opens at 10 am.');
  const store = new Store(':memory:');
  store.saveKeys({ claude: 'k', groq: 'good', kapso: 'good' });
  store.saveSettings({ mode: 'on', phoneNumberId: '111', waitSeconds: 6, ...settings });
  store.set('live', live ?? Date.now() - 5000);
  kapso.clock = clock;
  const properties = new Properties(store); if (homes) for (const p of [...SAMPLES].reverse()) properties.save(p);
  const engine = new Engine({ store, properties, knowledge: new Knowledge(dir), speed: 0.02, makeAI: keys => new AI({ keys, claudeBase: claude.base, groqBase: claude.base }), makeWhatsApp: (key, numberId) => new WhatsApp({ key, numberId, base: kapso.base }) });
  engine.start();
  t.after(async () => { engine.stop(); await wait(80); kapso.close(); claude.close(); store.close(); });
  const prompt = i => claude.calls.at(i ?? -1).messages.at(-1).content;
  return { kapso, claude, store, engine, properties, prompt };
}
