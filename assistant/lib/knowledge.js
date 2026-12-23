// Your knowledge pages are plain text files in the knowledge folder, so you can also edit them in Notepad.
import { readdirSync, readFileSync, writeFileSync, rmSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join, extname, basename } from 'node:path';

const MARK = '[SAMPLE]';
const OK = new Set(['.txt', '.md', '.csv']);

export class Knowledge {
  constructor(dir) { this.dir = dir; mkdirSync(dir, { recursive: true }); }
  pages() {
    return readdirSync(this.dir).filter(f => OK.has(extname(f).toLowerCase())).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(f => {
      const raw = readFileSync(join(this.dir, f), 'utf8').replace(/^﻿/, ''), sample = raw.startsWith(MARK);
      return { file: f, title: basename(f, extname(f)), sample, text: (sample ? raw.slice(MARK.length) : raw).trim() };
    });
  }
  // Characters Windows does not allow in file names are dropped, which also keeps every page inside this folder.
  name(title) { return String(title ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80); }
  save({ file, title, text }) {
    const t = this.name(title);
    if (!t) throw new Error('Give the page a title.');
    const old = file && this.pages().find(p => p.file === file);
    const next = t + (old ? extname(old.file) : '.txt');
    if ((!old || old.file.toLowerCase() !== next.toLowerCase()) && existsSync(join(this.dir, next))) throw new Error('There is already a page with this title.');
    writeFileSync(join(this.dir, next), String(text ?? '').trim() + '\n');
    if (old && old.file.toLowerCase() !== next.toLowerCase()) rmSync(join(this.dir, old.file));
    return next;
  }
  // Kept out of the assistant's sight but still on this computer.
  archive(file) { const p = this.pages().find(x => x.file === file); if (!p) return; mkdirSync(join(this.dir, 'old'), { recursive: true }); renameSync(join(this.dir, p.file), join(this.dir, 'old', p.file)); }
  remove(file) { const p = this.pages().find(x => x.file === file); if (p) rmSync(join(this.dir, p.file)); }
}
