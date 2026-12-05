// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// USFM/USFX Bibles bring their own book names (\toc2, \toc3, \h) and book order; unknown codes are kept: node test/unit/usfm_booknames.test.js
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Library } = require('../../app/lib/library');

let ok = 0, bad = 0;
const T = (c, m) => { if (c) ok++; else { bad++; console.log('✗', m); } };
const book = (code, toc2, toc3, h, extra = '') => `\\id ${code} Test\n\\h ${h}\n\\toc1 The Book of ${h}\n${toc2 ? `\\toc2 ${toc2}\n` : ''}${toc3 ? `\\toc3 ${toc3}\n` : ''}\\mt1 ${h}\n${extra}\\c 1\n\\p\n\\v 1 First verse of ${code}.\n\\v 2 Second verse.\n`;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-usfmnames-'));
  // Catholic-style order: Tobit and Wisdom among the OT books; an unknown code (PSX); a book with only \h; Tagalog names
  const txt = [book('GEN', 'Henesis', 'Hen', 'Henesis'), book('TOB', 'Tobit', 'Tob', 'Tobit'), book('PSA', 'Mga Awit', 'Awit', 'Mga Awit'),
    book('WIS', 'Karunungan', 'Kar', 'Karunungan'), book('PSX', 'Ikalimang Awit', 'IAw', 'Ikalimang Awit'), book('ISA', '', '', 'Isaias'),
    book('MAT', 'Mateo', 'Mat', 'Mateo')].join('\n');
  fs.writeFileSync(path.join(dir, 'Test.usfm'), txt);
  const mk = mode => new Library({ moduleFolders: [dir], apocryphaPlacement: mode }, {});
  let lib = mk('file'); await lib.scan();
  const id = lib._bibleId(lib.entries[0]);
  let nav = await lib.navigation([id]);
  const names = nav.map(k => k.name);
  T(names.join('|') === 'Henesis|Tobit|Mga Awit|Karunungan|Ikalimang Awit|Isaias|Mateo', 'file order and own names: ' + names.join('|'));
  T(nav.find(k => k.name === 'Mga Awit').abbr === 'Awit', 'short name from \\toc3');
  T(nav.find(k => k.name === 'Isaias').id === 23, '\\h used when \\toc2 is missing, still book 23');
  const psx = nav.find(k => k.name === 'Ikalimang Awit');
  T(psx && psx.id >= 1000 && psx.own.code === 'PSX', 'unknown code kept as its own book: ' + (psx && psx.id));
  T(nav.find(k => k.id === 70).grp === 'OT' && nav.find(k => k.id === 67).grp === 'OT', 'Tobit and Wisdom among the OT books count as OT');
  T(nav.find(k => k.id === 1).en.name === 'Genesis', 'the English name is still known (for typed references)');
  const ch = await lib.chapter([id], psx.id, 1);
  T(ch && ch.rows && ch.rows.length === 2, 'the unknown-code book opens: ' + (ch && ch.rows && ch.rows.length));
  // another placement chosen: the usual order, the own names stay
  lib = mk('1611'); await lib.scan();
  nav = await lib.navigation([lib._bibleId(lib.entries[0])]);
  T(nav[0].id === 1 && nav[1].id === 19 && nav[2].id === 23, '1611 placement overrides the file order: ' + nav.map(k => k.id).join());
  T(nav[0].name === 'Henesis', 'own names kept in any placement');
  T(nav.find(k => k.id === 70).grp === 'AP', 'KJV versification, 1611 placement: Tobit in the Apocrypha');
  const m = await lib.bible(lib._bibleId(lib.entries[0])); m.sword = { versification: 'LXX' };
  nav = await lib.navigation([lib._bibleId(lib.entries[0])]);
  T(nav.find(k => k.id === 70).grp === 'OT' && nav.find(k => k.id === 67).grp === 'OT', 'non-KJV versification: the Apocrypha counts as Old Testament');
  T(require('../../app/lib/canon').inScope(70, 'OT', '1611'), 'an Old Testament search covers the Apocrypha');
  // USFX
  const ux = `<?xml version="1.0" encoding="utf-8"?><usfx><book id="GEN"><id id="GEN">x</id><h>Henesis</h><toc level="2">Henesis</toc><toc level="3">Hen</toc><c id="1"/><p><v id="1"/>Sa pasimula.<ve/></p></book><book id="SIR"><h>Sirac</h><toc level="2">Ang Karunungan ni Sirac</toc><c id="1"/><p><v id="1"/>Lahat ng karunungan.<ve/></p></book></usfx>`;
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-usfxnames-'));
  fs.writeFileSync(path.join(d2, 'Test.usfx'), ux);
  lib = new Library({ moduleFolders: [d2], apocryphaPlacement: 'file' }, {}); await lib.scan();
  nav = await lib.navigation([lib._bibleId(lib.entries[0])]);
  T(nav.map(k => k.name).join('|') === 'Henesis|Ang Karunungan ni Sirac', 'USFX names: ' + nav.map(k => k.name).join('|'));
  // theWord Bibles keep the built-in names
  console.log(bad ? `usfm_booknames: ${ok} ok, ${bad} failed` : `usfm_booknames: ${ok} ok`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('✗', e.stack); process.exit(1); });
