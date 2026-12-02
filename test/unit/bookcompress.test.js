// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Compressing a theWord book module: every topic is packed as theWord does it (data2), the RichView ones too, and still reads the same: node test/unit/bookcompress.test.js
const fs = require('fs'), os = require('os'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const bookmod = require('../../app/lib/bookmod');
const modprops = require('../../app/lib/modprops');
let n = 0, bad = 0; const ok = (c, m) => { if (c) n++; else { bad++; console.log('✗ ' + m); } };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-bookz-')), f = path.join(dir, 'Fathers.gbk.twm');
  const db = new DatabaseSync(f);
  db.exec(`create table config(name text, value text); create table topics(id integer primary key, pid integer default 0, subject text, rel_order, content_type string);
    create table content(topic_id integer, data, data2);`);
  db.exec("insert into config values('type','3'),('compressed','0'),('title','Fathers test')");
  const ins = db.prepare('insert into topics(id, pid, subject, rel_order, content_type) values(?,?,?,?,?)'), c = db.prepare('insert into content(topic_id, data) values(?,?)');
  const body = i => `<p>Chapter ${i}. ${'The Refutation of All Heresies, a long text that repeats. '.repeat(40)}</p>`;
  for (let i = 1; i <= 30; i++) { ins.run(i, i > 1 ? 1 : 0, 'Chapter ' + i, i, 'html'); c.run(i, body(i)); }
  // a topic stored as a binary blob (as RichView topics are)
  ins.run(31, 0, 'Binary', 31, 'html'); c.run(31, Buffer.from(body(31), 'utf8'));
  db.close();
  const before = fs.statSync(f).size;
  const r = await modprops.compress(f, { zlib: true });
  ok(r.zipped === 31 && !r.skipped, 'every topic was packed, the binary one too: ' + JSON.stringify({ zipped: r.zipped, skipped: r.skipped }));
  ok(r.after < before, 'the file got smaller: ' + before + ' -> ' + r.after);
  const d2 = new DatabaseSync(f);
  const row = d2.prepare('select data, data2 from content where topic_id = 5').get();
  ok(row.data == null && row.data2 && row.data2.length > 0, 'packed in data2, as theWord does');
  ok(d2.prepare("select value from config where name = 'compressed'").get().value === '1', 'marked compressed');
  d2.close();
  const m = await bookmod.open(f);
  const t5 = await m.topic(5), t31 = await m.topic(31);
  ok(t5 && /Chapter 5\. The Refutation/.test(t5.html), 'a compressed topic reads the same');
  ok(t31 && /Chapter 31\. The Refutation/.test(t31.html), 'the packed binary topic reads the same');
  m.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(bad ? `bookcompress: ${n} ok, ${bad} failed` : `bookcompress: ${n} ok`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('bookcompress FAILED: ' + e.stack); process.exit(1); });
