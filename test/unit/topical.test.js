/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// node test/unit/topical.test.js: notes with a topic move, once, into My Topical Verses; plain notes stay; the backup carries both
const fs = require('fs'), os = require('os'), path = require('path');
const { UserData } = require('../../app/lib/userdata');
const sb = require('../../app/lib/studybackup');
const nb = require('../../app/lib/notebook');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topical-')), file = path.join(dir, 'my-study-data.json');
fs.writeFileSync(file, JSON.stringify({ version: 1, notes: {
  '43.3.16': { topic: 'Love', subs: ['God’s love'], html: '<p>a</p>', t: 5 },
  '45.5.8': { html: '<p>plain</p>', t: 6 },
  '43.1.1': { topic: '  ', html: 'blank topic', t: 7 },
}, bookmarks: [], lists: {} }));
const u = new UserData(file);
ok(u.moveTopicalOnce() === 1, 'one note with a topic moved');
const d = u.get();
ok(d.topical['43.3.16'] && d.topical['43.3.16'].topic === 'Love', 'it is in My Topical Verses');
ok(!d.notes['43.3.16'] && d.notes['45.5.8'] && d.notes['43.1.1'], 'it left My Study; plain and blank-topic notes stayed');
ok(fs.existsSync(path.join(dir, 'my-study-data.before-topical.json')), 'the study file as it was is kept');
ok(u.moveTopicalOnce() === 0, 'it moves only once');
d.notes['1.1.1'] = { topic: 'Later', html: 'x', t: 9 }; u.set('notes', d.notes);
const u2 = new UserData(file);
ok(u2.moveTopicalOnce() === 0 && u2.get().notes['1.1.1'], 'a note with a topic written later stays in My Study (no second move)');
const groups = nb.group(u2.get().topical);
ok(groups.length === 1 && groups[0].topic === 'Love', 'the dictionary is made from the topical store only');
const m = sb.merge({ notes: {}, topical: { a: { t: 1 } } }, { topical: { a: { t: 2, x: 1 }, b: { t: 1 } } });
ok(m.topical.a.x === 1 && m.topical.b, 'a backup merges My Topical Verses');
ok(sb.pack({ topical: { a: 1 }, notes: {} }, '1').includes('topical'), 'a backup holds My Topical Verses');
console.log(`topical: ${pass} ok, ${fail} failed`); process.exit(fail ? 1 : 0);
