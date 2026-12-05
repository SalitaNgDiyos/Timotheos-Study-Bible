/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
const RP = require('../../app/renderer/ref-parser');

let ok = 0, bad = 0;
const T = (c, m) => { if (c) ok++; else { bad++; console.error('FAIL:', m); } };

const NAV = [
  { id: 1, name: 'Genesis', abbr: 'Gen', abbrs: ['Ge', 'Gn'], chapters: 50, chapterList: Array.from({ length: 50 }, (_, i) => i + 1) },
  { id: 5, name: 'Deuteronomy', abbr: 'Deut', abbrs: ['Dt', 'Deu'], chapters: 34, chapterList: Array.from({ length: 34 }, (_, i) => i + 1) },
  { id: 19, name: 'Psalms', abbr: 'Ps', abbrs: ['Psa', 'Psalm'], chapters: 150, chapterList: Array.from({ length: 150 }, (_, i) => i + 1) },
  { id: 43, name: 'John', abbr: 'Jn', abbrs: ['Joh', 'Jhn'], chapters: 21, chapterList: Array.from({ length: 21 }, (_, i) => i + 1) },
  { id: 46, name: '1 Corinthians', abbr: '1Cor', abbrs: ['1Co', '1 Cor'], chapters: 16, chapterList: Array.from({ length: 16 }, (_, i) => i + 1) },
  { id: 48, name: 'Galatians', abbr: 'Gal', abbrs: ['Ga'], chapters: 6, chapterList: Array.from({ length: 6 }, (_, i) => i + 1) },
  { id: 62, name: '1 John', abbr: '1Jn', abbrs: ['1Jo', '1 John'], chapters: 5, chapterList: Array.from({ length: 5 }, (_, i) => i + 1) },
];
const VMAX = { '1.1': 31, '1.2': 25, '1.9': 29, '19.1': 6, '19.23': 6, '43.3': 36, '46.13': 13, '48.5': 26, '62.4': 21 };
const vCount = (b, c) => VMAX[`${b}.${c}`] || 30;

// 1. Real-time book prefix filtering from 1st letter & 3-char acceptance
const gHits = RP.filterBooks('g', NAV);
T(gHits.length === 2 && gHits[0].name === 'Genesis' && gHits[1].name === 'Galatians', 'filterBooks("g") returns Genesis and Galatians');
const genHits = RP.filterBooks('gen', NAV);
T(genHits.length === 1 && genHits[0].name === 'Genesis', 'filterBooks("gen") accepts 3-char prefix -> Genesis');
const johHits = RP.filterBooks('joh', NAV);
T(johHits.length >= 1 && johHits[0].name === 'John', 'filterBooks("joh") ranks John first');
const corHits = RP.filterBooks('1co', NAV);
T(corHits.length === 1 && corHits[0].name === '1 Corinthians', 'filterBooks("1co") matches 1 Corinthians');

// 2. Spotlight live state: Space -> chapters, any special char -> verses, green valid / red invalid
const st1 = RP.parseSpotlightState('joh ', NAV, vCount);
T(st1.stage === 'chapter' && st1.book && st1.book.id === 43 && st1.chapterMatches.length === 21, 'Space after "joh" locks John and lists 21 chapters');
const st2 = RP.parseSpotlightState('joh 3:16', NAV, vCount);
T(st2.valid && !st2.invalid && st2.book.id === 43 && st2.chapter === 3 && st2.verse === 16, 'joh 3:16 is valid');
const st3 = RP.parseSpotlightState('gen 9.14', NAV, vCount);
T(st3.valid && st3.book.id === 1 && st3.chapter === 9 && st3.verse === 14, 'gen 9.14 (dot divider) is valid');
const st4 = RP.parseSpotlightState('psa 23/1', NAV, vCount);
T(st4.valid && st4.book.id === 19 && st4.chapter === 23 && st4.verse === 1, 'psa 23/1 (slash divider) is valid');
const st5 = RP.parseSpotlightState('psa 23-6', NAV, vCount);
T(st5.valid && st5.book.id === 19 && st5.chapter === 23 && st5.verse === 6, 'psa 23-6 (hyphen divider) is valid');
const stBadV = RP.parseSpotlightState('joh 3:99', NAV, vCount);
T(!stBadV.valid && stBadV.invalid && /36/.test(stBadV.reason), 'joh 3:99 is invalid with max-verse reason');
const stBadC = RP.parseSpotlightState('joh 99:1', NAV, vCount);
T(!stBadC.valid && stBadC.invalid && /21/.test(stBadC.reason), 'joh 99:1 is invalid with max-chapter reason');

// 3. Multi-verse paste parser: ';', ',', ':', '.', '-', whole chapters, and 100-ref cap
const m1 = RP.parseMultiVerseRefs('Gen 1:1; John 3.16-18, 20; Ps 23; Gen 1-2', NAV, vCount, 100);
T(m1.errors.length === 0 && m1.refs.length === 6, `multi-verse parsed 6 refs (got ${m1.refs.length}, errs=${m1.errors.join('|')})`);
T(m1.refs[0].b === 1 && m1.refs[0].c === 1 && m1.refs[0].v === 1 && m1.refs[0].v2 === 1, 'ref 0 is Gen 1:1');
T(m1.refs[1].b === 43 && m1.refs[1].c === 3 && m1.refs[1].v === 16 && m1.refs[1].v2 === 18, 'ref 1 is John 3:16-18 (dot + dash)');
T(m1.refs[2].b === 43 && m1.refs[2].c === 3 && m1.refs[2].v === 20 && m1.refs[2].v2 === 20, 'ref 2 inherits John 3 for ", 20"');
T(m1.refs[3].b === 19 && m1.refs[3].c === 23 && m1.refs[3].wholeChapter === true && m1.refs[3].v2 === 6, 'ref 3 treats "Ps 23" (no : or .) as whole chapter');
T(m1.refs[4].b === 1 && m1.refs[4].c === 1 && m1.refs[4].wholeChapter === true && m1.refs[5].c === 2 && m1.refs[5].wholeChapter === true, 'ref 4-5 expand "Gen 1-2" as whole chapters 1 and 2');

// 4. 100-reference cap enforcement
const many = Array.from({ length: 120 }, (_, i) => `John 3:${(i % 36) + 1}`).join('; ');
const mCap = RP.parseMultiVerseRefs(many, NAV, vCount, 100);
T(mCap.refs.length === 100 && mCap.truncated === true, 'multi-verse enforces 100 reference cap');

// 5. Invalid verse inside multi-verse list
const mBad = RP.parseMultiVerseRefs('John 3:16; John 3:99', NAV, vCount, 100);
T(mBad.refs.length === 1 && mBad.errors.length === 1, 'invalid verse inside multi-verse reports error while keeping valid refs');


// 6. Space and special-character chapter/verse dividers in Bible Verse Search (e.g. "john 3 16", "john 3 16-18", "psa 23/1")
const mSpace = RP.parseMultiVerseRefs('john 3 16; john 3 16-18; psa 23/1', NAV, vCount, 100);
T(mSpace.errors.length === 0 && mSpace.refs.length === 3, `space/slash dividers parsed cleanly (got ${mSpace.refs.length}, errs=${mSpace.errors.join('|')})`);
T(mSpace.refs[0].b === 43 && mSpace.refs[0].c === 3 && mSpace.refs[0].v === 16 && mSpace.refs[0].v2 === 16, 'john 3 16 parses as John 3:16');
T(mSpace.refs[1].b === 43 && mSpace.refs[1].c === 3 && mSpace.refs[1].v === 16 && mSpace.refs[1].v2 === 18, 'john 3 16-18 parses as John 3:16-18');
T(mSpace.refs[2].b === 19 && mSpace.refs[2].c === 23 && mSpace.refs[2].v === 1 && mSpace.refs[2].v2 === 1, 'psa 23/1 parses as Psalms 23:1');



// Multi-verse Spotlight tests (0.6.149)
{
  const st = RP.parseMultiSpotlightState('deut 1.4, ps', 12, NAV, vCount);
  T(st.invalid === false && st.stage === 'book' && st.bookMatches.some(b => b.id === 19) && st.priorRefs.length === 1 && st.priorRefs[0].b === 5 && st.segment.before === 'deut 1.4, ' && st.segment.seg === 'ps',
    'multi-verse Spotlight suggests Psalms for "deut 1.4, ps" without red error');

  const stIdle = RP.parseMultiSpotlightState('deut 1.4, ', 10, NAV, vCount);
  T(stIdle.stage === 'idle' && stIdle.valid === true && stIdle.invalid === false,
    'multi-verse Spotlight stays idle and valid after trailing comma');

  const stCh = RP.parseMultiSpotlightState('deut 1.4, Psalms 23:', 20, NAV, vCount);
  T(stCh.stage === 'verse' && stCh.book && stCh.book.id === 19 && stCh.chapter === 23 && stCh.invalid === false,
    'multi-verse Spotlight resolves chapter and verse choices for second reference');

  const stDone = RP.parseMultiSpotlightState('deut 1.4, Psalms 23:1', 21, NAV, vCount);
  T(stDone.valid === true && stDone.invalid === false && stDone.priorRefs.length === 1,
    'multi-verse Spotlight marks completed second reference valid');

  const stBad = RP.parseMultiSpotlightState('deut 1.4, xyz', 13, NAV, vCount);
  T(stBad.invalid === true,
    'multi-verse Spotlight flags genuinely unknown second book as invalid');
}

console.log(`ref_parser: ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
