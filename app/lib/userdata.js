/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// The user's own study data, kept in one JSON file in Timotheos's data folder:
//   bookmarks[10]  lists{name:[{b,c,v,v2,bible}]}  highlights{bibleId:{"b.c.v":[{s,e,style}]}}
//   notes{"b.c.v": {html, t}}  topical{"b.c.v": {topic, subs, html, cite, t}} (My Topical Verses)  plans[]  searchHistory[]  ranges{name:text}  copy{…}
//   bookMarks{moduleId:{topicId:[{s,e,style}]}}  (your marks in commentaries, dictionaries and books)
// Written atomically (temp file + rename) and backed up once per day.
const fs = require('fs');
const path = require('path');

const EMPTY = () => ({ version: 1, bookmarks: Array(10).fill(null), lists: { 'My verses': [] }, currentList: 'My verses', highlights: {}, notes: {}, topical: {}, topicalMoved: false, plans: [], searchHistory: [], ranges: {}, copy: null, copySize: null, bookMarks: {} });

class UserData {
  constructor(file) {
    this.file = file;
    this.data = EMPTY();
    try { this.data = Object.assign(EMPTY(), JSON.parse(fs.readFileSync(file, 'utf8'))); }
    catch (e) { if (fs.existsSync(file)) { try { fs.copyFileSync(file, file + '.unreadable-' + Date.now()); } catch (e2) { /* ignore */ } } }
  }
  /** 0.6.143: notes that have a topic move, once, into My Topical Verses (their own store); plain notes stay where they are.
   * The study file as it was is kept next to it, once, as my-study-data.before-topical.json. */
  moveTopicalOnce() {
    const d = this.data; if (d.topicalMoved) return 0;
    d.topical = d.topical && typeof d.topical === 'object' ? d.topical : {};
    let n = 0;
    for (const [k, note] of Object.entries(d.notes || {})) {
      if (!note || !String(note.topic || '').trim()) continue;
      if (!d.topical[k]) d.topical[k] = note; else if ((note.t || 0) > (d.topical[k].t || 0)) d.topical[k] = note;
      delete d.notes[k]; n++;
    }
    d.topicalMoved = true;
    if (fs.existsSync(this.file)) { try { const keep = this.file.replace(/\.json$/, '') + '.before-topical.json'; if (!fs.existsSync(keep)) fs.copyFileSync(this.file, keep); } catch (e) { /* best effort */ } }
    this.save(); return n;
  }
  get() { return this.data; }
  set(key, value) {
    if (!(key in EMPTY())) throw new Error('unknown user-data key ' + key);
    this.data[key] = value; this.save(); return true;
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const day = new Date().toISOString().slice(0, 10);
    const bak = this.file.replace(/\.json$/, '') + '.backup-' + day + '.json';
    if (fs.existsSync(this.file) && !fs.existsSync(bak)) {
      try {
        fs.copyFileSync(this.file, bak);
        const dir = path.dirname(this.file); const base = path.basename(this.file).replace(/\.json$/, '') + '.backup-';
        const olds = fs.readdirSync(dir).filter(f => f.startsWith(base)).sort();
        for (const f of olds.slice(0, Math.max(0, olds.length - 7))) fs.unlinkSync(path.join(dir, f)); // keep a week
      } catch (e) { /* backups are best effort */ }
    }
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { UserData };
