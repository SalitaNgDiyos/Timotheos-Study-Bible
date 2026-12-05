// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// The Bible Maker & LXX (Rahlfs) versification checks: node test/unit/tbm_lxx.test.js
const fs = require('fs');
const path = require('path');
const os = require('os');
const canon = require('../../app/lib/canon');
const eswordfmt = require('../../app/lib/eswordfmt');
const usfm = require('../../app/lib/usfm');
const arrange = require('../../app/lib/arrange');
const { Library } = require('../../app/lib/library');

let ok = 0;
let bad = 0;
const T = (c, m) => {
  if (c) ok++;
  else { bad++; console.log('✗', m); }
};

(async () => {
  // 1. TBM Apocrypha 67..87 auto-detection in eswordfmt (with non-English text / no English hints)
  const tbmChCounts = {
    1: 50,
    67: 9,   // 1 Esdras
    68: 16,  // 2 Esdras
    69: 14,  // Tobit
    70: 16,  // Judith
    71: 16,  // 1 Maccabees
    72: 15,  // 2 Maccabees
    73: 7,   // 3 Maccabees
    74: 18,  // 4 Maccabees
    75: 1,   // Prayer of Manasseh
    76: 19,  // Wisdom
    77: 51,  // Sirach
    78: 5,   // Baruch
    79: 1,   // Letter of Jeremiah
    80: 1,   // Prayer of Azariah
    81: 1,   // Susanna
    82: 1,   // Bel and the Dragon
    83: 10,  // Additions to Esther
    84: 1,   // Psalm 151
    85: 18,  // Psalms of Solomon
    86: 14,  // Odes
    87: 1,   // Laodiceans
  };
  const { map, scheme } = eswordfmt.detectBookMap(tbmChCounts, {});
  T(scheme === 'tbm', 'detectBookMap detects tbm scheme: ' + scheme);
  T(map[67] === 79 && map[69] === 67 && map[77] === 71 && map[85] === 86 && map[86] === 85, 'TBM 67..87 maps to Timotheos IDs');

  // 2. USFM parsing: Chapter 0 (Sirach Prologue & Lam 0:1), lettered verses, and TBM Strong's rem
  const usfmSample = [
    '\\id SIR LXX Rahlfs',
    '\\rem The Bible Maker: Strong\'s numbers are written exactly as tagged',
    '\\c 0',
    '\\v 1\\w Unang\\w*\\wg G13970\\wg* talata ng prologo.',
    '\\v 2 Ikalawang talata.',
    '\\c 1',
    '\\v 1 Unang kabanata.',
    '\\id 1KI 3 Kingdoms',
    '\\c 2',
    '\\v 35 Regular 35.',
    '\\v 35a Unang dugtong.',
    '\\v 35b Ikalawang dugtong.',
    '\\id EST Greek Esther',
    '\\c 1',
    '\\v 1a Alpha verse.',
    '\\v 1b Beta verse.',
    '\\v 1 Canonical verse 1.',
  ].join('\n');
  const pUsfm = usfm.parseUsfmTexts([usfmSample]);
  T(pUsfm.chapter0[71] === 2, 'USFM Sirach Prologue chapter0 count = 2: ' + pUsfm.chapter0[71]);
  T(Array.isArray(pUsfm.books[71]) && pUsfm.books[71][0] === 1, 'USFM Sirach ch 1 preserved');
  T((pUsfm.verseMap.get('71.0.1') || '').includes('data-strong="G13970"'), 'TBM rem preserves 5-digit G13970 Strong number');
  const v35 = pUsfm.verseMap.get('11.2.35') || '';
  T(v35.includes('Regular 35.') && v35.includes('35a') && v35.includes('Unang dugtong.') && v35.includes('35b'),
    'USFM lettered verses 35, 35a, 35b kept: ' + v35);
  const est1 = pUsfm.verseMap.get('17.1.1') || '';
  T(est1.includes('<sup class="vsub">a</sup>') && est1.includes('1b') && est1.includes('>1</sup>'),
    'USFM leading lettered verses 1a, 1b, 1 kept: ' + est1);

  // 3. USFX parsing: <c id="0"/> and <v id="35a"/>
  const usfxSample = '<?xml version="1.0"?><usfx>'
    + '<book id="LAM"><c id="0"/><v id="1"/>Pambungad ng Panaghoy.<ve/><c id="1"/><v id="1"/>Unang talata.<ve/></book>'
    + '<book id="1KI"><c id="2"/><v id="35"/>Base.<ve/><v id="35a"/>Ext A.<ve/></book>'
    + '</usfx>';
  const pUsfx = usfm.parseUsfxXml(usfxSample);
  T(pUsfx.chapter0[25] === 1, 'USFX Lamentations chapter 0 = 1');
  T((pUsfx.verseMap.get('11.2.35') || '').includes('35a'), 'USFX lettered verse 35a preserved');

  // 4. canon.js Rahlfs order, names, and parseRef
  canon.setOrder('rahlfs');
  T(canon.getOrder() === 'rahlfs', 'canon.setOrder rahlfs');
  T(canon.book(9, 'rahlfs').name === '1 Kingdoms', 'Rahlfs book 9 = 1 Kingdoms');
  T(canon.book(15, 'rahlfs').name === '2 Esdras', 'Rahlfs book 15 = 2 Esdras');
  T(canon.book(79, 'rahlfs').name === '1 Esdras', 'Rahlfs book 79 = 1 Esdras');
  T(canon.orderKey(67, 'rahlfs') < canon.orderKey(15, 'rahlfs') === false, 'Rahlfs places 1 Esdras (79) before 2 Esdras (15), Tobit (67) later');
  T(canon.orderKey(79, 'rahlfs') < canon.orderKey(15, 'rahlfs'), 'Rahlfs places 1 Esdras (79) before Ezra/2 Esdras (15)');

  const r1 = canon.parseRef('3 Kgdms 2:35a');
  T(r1 && r1.b === 11 && r1.c === 2 && r1.v === 35, 'parseRef 3 Kgdms 2:35a -> 11.2.35');
  const r2 = canon.parseRef('Sirach Prologue 2');
  T(r2 && r2.b === 71 && r2.c === 0 && r2.v === 2, 'parseRef Sirach Prologue 2 -> 71.0.2');
  const r3 = canon.parseRef('Sir 0:1');
  T(r3 && r3.b === 71 && r3.c === 0 && r3.v === 1, 'parseRef Sir 0:1 -> 71.0.1');

  // 5. arrange.js with Chapter 0 and TBM Apocrypha IDs + Library navigation/chapter
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tbm-lxx-'));
  const usfmPath = path.join(tmpDir, 'lxx-test.usfm');
  fs.writeFileSync(usfmPath, usfmSample, 'utf8');
  fs.writeFileSync(usfmPath + '.order', [
    'ibiblia-order 1',
    'B 77', // TBM ID for Sirach (71 in Timotheos)
    'C 77:0',
    'V 77:0:1-2',
    'C 77:1',
    'V 77:1:1',
    'B 11',
    'C 11:2',
    'V 11:2:35',
  ].join('\n'), 'utf8');

  const lib = new Library({ moduleFolders: [tmpDir], apocryphaPlacement: 'rahlfs' }, {});
  await lib.scan();
  const id = lib._bibleId(lib.entries[0]);
  const mod = await lib.bible(id);
  T(mod.arr && mod.arr.books[0].b === 71, 'arrange remapped TBM Sirach 77 -> Timotheos 71: ' + (mod.arr && mod.arr.books[0].b));
  const nav = await lib.navigation([id]);
  const sirNav = nav.find(x => x.id === 71);
  T(sirNav && sirNav.chapterList.join(',') === '0,1', 'Library navigation includes chapter 0 then 1: ' + (sirNav && sirNav.chapterList));
  const ch0 = await lib.chapter([id], 71, 0);
  T(ch0 && ch0.rows.length === 2 && ch0.rows[0].v === 1, 'Library chapter(71, 0) returns 2 Prologue verses');

  fs.rmSync(tmpDir, { recursive: true, force: true });

  // 6. download.js source excludes The-Bible-Maker repo & zip installers
  const dlSrc = fs.readFileSync(path.join(__dirname, '../../app/renderer/download.js'), 'utf8');
  T(dlSrc.includes("'the-bible-maker'") && /the\[-_ \]\?bible\[-_ \]\?maker/i.test(dlSrc),
    'download.js excludes The-Bible-Maker app repo and installers');

  canon.setOrder('1611');
  console.log(`tbm_lxx: ${ok} ok, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})().catch(e => {
  console.log('✗', e.stack || e);
  process.exit(1);
});
