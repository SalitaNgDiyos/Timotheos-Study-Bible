/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// Unit tests for theWord paragraph formatting tags (<CM>, <CI>, <CL>, <PI>, <PF>, <TS>, <_CM>, <_HTML_>)
// Run: node test/unit/paragraph_tags.test.js
const fs = require('fs');
const path = require('path');
const TWRender = require('../../app/renderer/render');
const usfm = require('../../app/lib/usfm');
const kjv = require('../../app/lib/kjv_versification.json');

let ok = 0;
let bad = 0;
const T = (c, m) => {
  if (c) ok++;
  else { bad++; console.log('✗', m); }
};

const SHOW = { strongs: false, morph: false, footnotes: true, headings: true, woj: true, added: true, xrefs: true };
const MOD = { rules: [] };
const R0 = (s, ctx) => TWRender.render(s, MOD, SHOW, ctx || { fn: { n: 0 } });
const mkRows = (verses, startV = 1) => verses.map((txt, i) => ({ v: startV + i, cells: [txt] }));

// 1. Single-verse TWRender.render() core invariants & strict theWord spec rules
T(!/pbr|pind|piblk/.test(R0('He said, <PI1>"Come."')), '<PI1> mid-text does not break or indent');
T(!/pbr|pind|piblk/.test(R0('one <PF1>two')), '<PF1> mid-text does not break or indent');
T(R0('one<CL>two') === 'one<br>two', '<CL> breaks the line inside the same paragraph');
T(R0('one<CM>two') === 'one<span class="pbr cm"></span>two', '<CM> emits a spaced paragraph break');
T(R0('one<CI>two') === 'one<span class="pbr ci"></span>two', '<CI> emits a tight paragraph break');
T(/class="piblk first" data-pi="1" style="--pi:1"/.test(R0('<PI1>Psalm line')), '<PI1> at verse start emits .piblk --pi:1');
T(/<br><span class="pind" style="width:60px"><\/span>two/.test(R0('one<CL><PI2>two')), '<CL><PI2> inside unindented paragraph indents 60px');

// <CL> inside an already-indented <PI1> paragraph must NOT double-indent
{
  const piCl = R0('<PI1>Line 1<CL>Line 2<CL><PI1>Line 3');
  T(!/class="pind"/.test(piCl), '<CL> and <CL><PI1> inside <PI1> .piblk do not emit duplicate .pind width');
}

// Reversed <PF><PI1> retains both indent levels
{
  const rev = R0('<PF><PI1>Quoted text');
  T(/data-pi="1" style="--pi:1;--pf:1"/.test(rev), 'reversed <PF><PI1> retains both --pi:1 and --pf:1');
}

// Strict case-sensitivity and range checks (theWord spec: PI0..PI7, Pi, PF0..PF7 only)
T(!/pbr|cm/.test(R0('one<cm>two')), 'lowercase <cm> is ignored per case-sensitive theWord spec');
T(!/piblk|pind/.test(R0('<pi1>two')), 'lowercase <pi1> is ignored per case-sensitive theWord spec');
T(!/pind/.test(R0('<pf1>two')), 'lowercase <pf1> is ignored per case-sensitive theWord spec');
T(!/pind/.test(R0('<Pi2>two')), 'invalid mixed-case <Pi2> is ignored');
T(!/pind/.test(R0('<Pf>two')), 'invalid <Pf> is ignored');
T(!/piblk/.test(R0('<PI8>two')), 'out-of-range <PI8> is ignored');
T(!/pind/.test(R0('<PF9>two')), 'out-of-range <PF9> is ignored');
T(!/piblk/.test(R0('<Pi>Reset line')), '<Pi> resets paragraph left indent to 0');

// Parallel Bibles inter-cell carry via ctx.carry
{
  const pCtx = { fn: { n: 0 }, b: 40, carry: null };
  const c1 = TWRender.render('He said,<CM><PI1><PF>', MOD, SHOW, pCtx);
  T(c1 === 'He said,<span class="pbr cm trail"></span>', 'single-verse trailing <CM><PI1><PF> emits trail break');
  T(pCtx.carry && pCtx.carry.brk === true && pCtx.carry.piLvl === 1 && pCtx.carry.pfLvl === 1, 'ctx.carry captures trailing <CM><PI1><PF>');
  const c2 = TWRender.render('<FR>Quote line<Fr>', MOD, SHOW, pCtx);
  T(/class="piblk first" data-pi="1" style="--pi:1;--pf:1"/.test(c2) && pCtx.carry && pCtx.carry.brk === false && pCtx.carry.piLvl === 1, 'next Parallel cell inherits trailing PI1/PF1 and keeps open PI1 carry');
  const c3 = TWRender.render('<CM>Normal after quote', MOD, SHOW, pCtx);
  T(!/piblk/.test(c3) && pCtx.carry === null, 'Parallel cell starting with <CM> breaks out of carried PI1 and clears carry');
}

// 2. Chapter renderer: parseVerse + renderChapter across verses
// Leading <CM> places verse number INSIDE the new paragraph block (never stranded on previous paragraph)
{
  const ch = TWRender.renderChapter(mkRows(['First verse.', '<CM><PF>Second verse.']), MOD, SHOW);
  const blks = ch.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [];
  T(blks.length === 2, 'leading <CM> starts a second .pblk container');
  T(blks[0] && /data-v="1"/.test(blks[0]) && !/data-v="2"/.test(blks[0]), 'v1 paragraph does not contain stranded v2 vnum');
  T(blks[1] && /class="pblk cm"/.test(blks[1]) && /data-pf="1"/.test(blks[1]) && /<sup class="vnum">2<\/sup>Second verse\./.test(blks[1]), 'v2 <CM><PF> puts vnum inside .pblk.cm with --pf:1');
}

// Trailing <CM><PI2>, <CM><PI1><PF>, <CM><PI0><PF> apply cleanly to the next verse
{
  const ch = TWRender.renderChapter(mkRows([
    'He said,<CM><PI2>',
    'Indented quote.<CM><PI0><PF>',
    'Resumed narrative.',
  ]), MOD, SHOW);
  const blks = ch.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [];
  T(blks.length === 3, 'trailing <CM><PI2> and <CM><PI0><PF> produce 3 distinct blocks');
  T(blks[1] && /class="pblk cm" data-pi="2"/.test(blks[1]) && /style="--pi:2"/.test(blks[1]), 'trailing <CM><PI2> indents next verse at level 2');
  T(blks[2] && /class="pblk cm" data-pi="0" data-pf="1"/.test(blks[2]) && /style="--pf:1"/.test(blks[2]), 'trailing <CM><PI0><PF> resets PI to 0 and applies PF1 to next verse');
}

// Multi-verse <PI1> flow keeps continuation verses inline and indented even when <PI1> is omitted on middle verses
{
  const ch = TWRender.renderChapter(mkRows([
    'Opening:<CM>',
    '<PI1><PF>Quote verse 2',
    '<PI1>Quote verse 3',
    'Quote verse 4 without PI tag',
    '<PI1>Quote verse 5<CM>',
    'Narrative verse 6.',
  ]), MOD, SHOW);
  const blks = ch.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [];
  T(blks.length === 3, '5-verse quote letter stays inside one .pblk[data-pi="1"] block');
  T(blks[1] && /data-pi="1" data-pf="1"/.test(blks[1]) && /data-v="2"/.test(blks[1]) && /data-v="3"/.test(blks[1]) && /data-v="4"/.test(blks[1]) && /data-v="5"/.test(blks[1]), 'verses 2..5 all remain in the same PI1/PF1 block without forced breaks');
  T(blks[2] && /data-pi="0"/.test(blks[2]) && /data-v="6"/.test(blks[2]), 'verse 6 after trailing <CM> returns to pi=0');
}

// Plain <CL> vs <CL><PIk> vs <CL><PFk>
{
  const ch = TWRender.renderChapter(mkRows([
    '<PI1>Stanza line 1<CL>Stanza line 2<CL><PI2>Deep line 3<CL><PF1>First-line on new CL',
  ]), MOD, SHOW);
  const blks = ch.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [];
  T(blks.length === 3, '<CL> plain stays inline (<br>) while <CL><PI2> and <CL><PF1> start new .pblk.cl segments');
  T(blks[0] && /data-pi="1"/.test(blks[0]) && /Stanza line 1<br>Stanza line 2/.test(blks[0]), 'plain <CL> keeps paragraph PI1 via block container with plain <br>');
  T(blks[1] && /class="pblk cl" data-pi="2"/.test(blks[1]), '<CL><PI2> sets PI2');
  T(blks[2] && /class="pblk cl" data-pi="2" data-pf="1"/.test(blks[2]), '<CL><PF1> keeps previous PI2 and sets PF1');
}

// Trailing <CM> coalesces with leading <CM> (no empty blank gap or spurious extra block)
{
  const ch = TWRender.renderChapter(mkRows(['Para one.<CM>', '<CM>Para two.']), MOD, SHOW);
  const blks = ch.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [];
  T(blks.length === 2 && !/pbr/.test(ch), 'trailing <CM> + leading <CM> produces 2 clean blocks');
}

// Mid-verse <TS> heading splits the verse cleanly without duplicate verse number or double top margin
{
  const ch = TWRender.renderChapter(mkRows([
    'They did not believe.',
    'And He said, <TS>Preach Everywhere<Ts><CM><PI0><PF><FR>"Go into all the world<Fr>',
    '<FR>and proclaim it."<Fr><CM>',
  ], 14), MOD, SHOW);
  const phead = ch.match(/<div class="phead" data-v="15">[\s\S]*?<\/div>/);
  T(!!phead && /Preach Everywhere/.test(phead[0]), 'mid-verse <TS> emits .phead carrying data-v="15"');
  T((ch.match(/<sup class="vnum">15<\/sup>/g) || []).length === 1, 'mid-verse <TS> emits vnum 15 exactly once');
  T(!/class="pblk cm"[^>]*><span class="pv[^"]*" data-v="15"[^>]*><span class="woj">"Go/.test(ch) && /class="pblk ci" data-pi="0" data-pf="1"/.test(ch), '<CM> immediately after <TS> becomes .pblk.ci (no double heading gap) while preserving PF1');
}

// Leading <TS> with show.headings OFF vs <_CM> rule
{
  const modRule = { rules: ['"<_CM>" "<CM>" "toggle=^headings"'] };
  const rowsRule = mkRows(['Verse one.<_CM>', '<TS>Section<Ts>Verse two.']);
  const on = TWRender.renderChapter(rowsRule, modRule, { ...SHOW, headings: true });
  const off = TWRender.renderChapter(rowsRule, modRule, { ...SHOW, headings: false });
  T(/class="phead"/.test(on) && !/class="pblk cm"/.test(on), 'with headings ON, <_CM> is suppressed so heading handles break');
  T(!/class="phead"/.test(off) && /class="pblk cm"/.test(off), 'with headings OFF, <_CM> rule triggers <CM> paragraph break');
}

// Pre-rendered <_HTML_> (USFM) break tags split properly
{
  const rowsHtml = mkRows([
    '<_HTML_>Verse one.<span class="pbr cm trail"></span>',
    '<_HTML_><span class="heading h1">Title</span>Verse two.<span class="para cm"></span>',
    '<_HTML_>Verse three.',
  ]);
  const ch = TWRender.renderChapter(rowsHtml, MOD, SHOW);
  const blks = ch.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [];
  T(blks.length === 3 && /class="phead"/.test(ch), '<_HTML_> handles .pbr, legacy .para, and .heading spans cleanly');
}

// 3. Real bundled amb.nt chapter regression tests
{
  const ambPath = path.join(__dirname, '../../app/renderer/bundled/amb.nt');
  const lines = fs.readFileSync(ambPath, 'utf8').split(/\r?\n/);
  // Strip UTF-8 BOM from verse 1 if present (handled cleanly here matching sqlite reader)
  if (lines[0]) lines[0] = lines[0].replace(/^\uFEFF/, '');
  const ntStart = new Map();
  let off = 0;
  for (let b = 40; b <= 66; b++) {
    const chs = kjv[b - 1];
    for (let ci = 0; ci < chs.length; ci++) {
      ntStart.set(`${b}.${ci + 1}`, [off, chs[ci]]);
      off += chs[ci];
    }
  }
  const chapRows = (b, c) => {
    const [s, len] = ntStart.get(`${b}.${c}`);
    return Array.from({ length: len }, (_, k) => ({ v: k + 1, cells: [lines[s + k]] }));
  };

  // Matt 12:18-21: 4-verse <PI1> OT quote stays inside ONE PI1 block
  const mt12 = TWRender.renderChapter(chapRows(40, 12), MOD, SHOW, { b: 40 });
  const mt12Pi1 = (mt12.match(/<div class="pblk[^"]*" data-pi="1"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /data-v="18"/.test(x));
  T(mt12Pi1 && /data-v="19"/.test(mt12Pi1) && /data-v="20"/.test(mt12Pi1) && /data-v="21"/.test(mt12Pi1),
    'amb.nt Matt 12:18-21 renders all 4 <PI1> verses in one continuous indented block');

  // Matt 15:8: <FR><CM><PI1><PF>... places vnum 8 inside .pblk.cm[data-pi="1"][data-pf="1"]
  const mt15 = TWRender.renderChapter(chapRows(40, 15), MOD, SHOW, { b: 40 });
  const mt15Pi1 = (mt15.match(/<div class="pblk[^"]*" data-pi="1"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /data-v="8"/.test(x));
  T(mt15Pi1 && /<sup class="vnum">8<\/sup>/.test(mt15Pi1) && /data-v="9"/.test(mt15Pi1),
    'amb.nt Matt 15:8-9 keeps vnum 8 inside <PI1><PF> block and flows v9 inline');

  // Matt 18:26 trailing <CM><PI0><PF> -> v27 gets PF1
  const mt18 = TWRender.renderChapter(chapRows(40, 18), MOD, SHOW, { b: 40 });
  const mt18V27Blk = (mt18.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /data-v="27"/.test(x));
  T(mt18V27Blk && /data-pi="0" data-pf="1"/.test(mt18V27Blk) && /class="pblk cm"/.test(mt18V27Blk),
    'amb.nt Matt 18:26 trailing <CM><PI0><PF> indents first line of v27');

  // Matt 22:43 trailing <CM><PI1><PF> -> v44 gets PI1 + PF1
  const mt22 = TWRender.renderChapter(chapRows(40, 22), MOD, SHOW, { b: 40 });
  const mt22V44Blk = (mt22.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /data-v="44"/.test(x));
  T(mt22V44Blk && /data-pi="1" data-pf="1"/.test(mt22V44Blk) && /class="pblk cm"/.test(mt22V44Blk),
    'amb.nt Matt 22:43 trailing <CM><PI1><PF> indents v44 OT quote');

  // Mark 16:15 mid-verse <TS>...<Ts><CM><PI0><PF> + v16-17 inline continuation
  const mk16 = TWRender.renderChapter(chapRows(41, 16), MOD, SHOW, { b: 41 });
  T(/<div class="phead" data-v="15">/.test(mk16) && (mk16.match(/<sup class="vnum">15<\/sup>/g) || []).length === 1,
    'amb.nt Mark 16:15 splits cleanly around mid-verse heading with single verse number');
  const mk16Commission = (mk16.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /Pumunta/.test(x));
  T(mk16Commission && /class="pblk ci" data-pi="0" data-pf="1"/.test(mk16Commission) && /data-v="16"/.test(mk16Commission) && /data-v="17"/.test(mk16Commission),
    'amb.nt Mark 16:15-17 keeps PF1 after heading without double margin and flows v16-17 inline');

  // Acts 15:24-29 & Acts 23:27-30: omitted-<PI1> middle verses (v26 / v29) remain in PI1 block
  const ac15 = TWRender.renderChapter(chapRows(44, 15), MOD, SHOW, { b: 44 });
  const ac15Letter = (ac15.match(/<div class="pblk[^"]*" data-pi="1"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /data-v="26"/.test(x));
  T(ac15Letter && /data-v="27"/.test(ac15Letter) && /data-v="28"/.test(ac15Letter) && /data-v="29"/.test(ac15Letter),
    'amb.nt Acts 15:25-29 keeps v26 (no PI tag) inside continuous PI1 letter block');

  const ac23 = TWRender.renderChapter(chapRows(44, 23), MOD, SHOW, { b: 44 });
  const ac23Letter = (ac23.match(/<div class="pblk[^"]*" data-pi="1"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /data-v="27"/.test(x));
  T(ac23Letter && /data-v="28"/.test(ac23Letter) && /data-v="29"/.test(ac23Letter) && /data-v="30"/.test(ac23Letter),
    'amb.nt Acts 23:27-30 keeps v29 (no PI tag) inside continuous PI1 letter block');

  // Rev 22:6 trailing <CM><PI2> -> v7 gets PI2
  const rv22 = TWRender.renderChapter(chapRows(66, 22), MOD, SHOW, { b: 66 });
  const rv22V7Blk = (rv22.match(/<div class="pblk[^"]*"[^>]*>[\s\S]*?<\/div>/g) || [])
    .find(x => /data-v="7"/.test(x));
  T(rv22V7Blk && /data-pi="2"/.test(rv22V7Blk) && /class="pblk cm"/.test(rv22V7Blk),
    'amb.nt Rev 22:6 trailing <CM><PI2> indents v7 first segment to level 2');
}

// 4. Static CSS checks for paragraph block styling & RTL + desktop chapter footer
{
  const css = fs.readFileSync(path.join(__dirname, '../../app/renderer/style.css'), 'utf8');
  T(/\.pcol\.rtl\s*\{[^}]*direction:\s*rtl/.test(css), 'style.css sets direction: rtl on .pcol.rtl');
  T(/\.pblk\[data-pi\]:not\(\[data-pi="0"\]\)[^}]*margin-inline-start:/.test(css), 'style.css indents .pblk proportionally using margin-inline-start');
  T(/\.pblk\[data-pf\]:not\(\[data-pf="0"\]\)[^}]*text-indent:/.test(css), 'style.css applies text-indent for .pblk[data-pf]');
  T(/\.pcell\s*>\s*\.pbr\.trail/.test(css), 'style.css hides stray .pbr.trail in Parallel Bibles cells');

  const wbCss = fs.readFileSync(path.join(__dirname, '../../app/renderer/workbench.css'), 'utf8');
  T(!/\.bvtext\s*\{\s*padding-bottom:\s*var\(--half/.test(wbCss), 'workbench.css does not reserve empty half-viewport padding at the bottom of desktop Bible view');
  T(/\.nextch\.nextch-desk\s*\{[^}]*justify-content:\s*center/.test(wbCss), 'workbench.css styles desktop centered .nextch-desk chapter links');

  const appSrc = fs.readFileSync(path.join(__dirname, '../../app/renderer/app.js'), 'utf8');
  T(/&lt;Previous Chapter/.test(appSrc) && /Next Chapter&gt;/.test(appSrc) && /class="nc-card"/.test(appSrc), 'app.js chapterFoot renders <Previous Chapter / Next Chapter> on desktop while keeping .nc-card on phone');
}


// 5. Three-way parity: theWord (.ont) === USFM 3.0 === USFX rendered chapter HTML & Parallel-View rendering
{
  // (a) theWord .ont sample chapter covering:
  //   v1: <TS1>Main Heading<Ts> + normal narrative
  //   v2: <CM> spaced paragraph break + mid-verse <CM> break
  //   v3: <CM><PI1> indented paragraph level 1 + mid-verse <CM><PI2> indent level 2
  //   v4: <CM><PI3> indented paragraph level 3
  //   v5: <CI> tight margin paragraph (no blank-line gap)
  //   v6: <TS2>Poetry Section<Ts> + <CL><PI1> line 1 + mid-verse <CL><PI2> line 2
  //   v7: <CL><PI3> line 3 + mid-verse <CL><PI4> line 4
  //   v8: <TS3>Final Note<Ts> + closing text
  const ontVerses = [
    '<TS1>Main Heading<Ts>Opening narrative.',
    '<CM>Second paragraph.<CM>Mid-verse paragraph.',
    '<CM><PI1><PF>Indented one.<CM><PI2><PF>Mid-verse indent two.',
    '<CM><PI3><PF>Indented three.',
    '<CI>Tight margin line.',
    '<TS2>Poetry Section<Ts><CL><PI1>Poetry line one<CL><PI2>Poetry line two',
    '<CL><PI3>Poetry line three<CL><PI4>Poetry line four',
    '<TS3>Final Note<Ts>Closing line.',
  ];

  // (b) USFM 3.0 encoding of the exact same chapter
  const usfmText = [
    '\\id PSA Sample Parity',
    '\\c 1',
    '\\s1 Main Heading',
    '\\p',
    '\\v 1 Opening narrative.',
    '\\p',
    '\\v 2 Second paragraph.',
    '\\p Mid-verse paragraph.',
    '\\pi1',
    '\\v 3 Indented one.',
    '\\pi2 Mid-verse indent two.',
    '\\pi3',
    '\\v 4 Indented three.',
    '\\m',
    '\\v 5 Tight margin line.',
    '\\s2 Poetry Section',
    '\\q1',
    '\\v 6 Poetry line one',
    '\\q2 Poetry line two',
    '\\q3',
    '\\v 7 Poetry line three',
    '\\q4 Poetry line four',
    '\\s3 Final Note',
    '\\p',
    '\\v 8 Closing line.',
  ].join('\n');

  // (c) USFX encoding of the exact same chapter
  const usfxXml = `<?xml version="1.0" encoding="utf-8"?>
<usfx>
  <book id="PSA">
    <c id="1"/>
    <s level="1">Main Heading</s>
    <p sfm="p"><v id="1"/>Opening narrative.<ve/></p>
    <p sfm="p"><v id="2"/>Second paragraph.</p>
    <p sfm="p">Mid-verse paragraph.<ve/></p>
    <p sfm="pi1"><v id="3"/>Indented one.</p>
    <p sfm="pi2">Mid-verse indent two.<ve/></p>
    <p sfm="pi3"><v id="4"/>Indented three.<ve/></p>
    <p sfm="m"><v id="5"/>Tight margin line.<ve/></p>
    <s level="2">Poetry Section</s>
    <q level="1" sfm="q1"><v id="6"/>Poetry line one</q>
    <q level="2" sfm="q2">Poetry line two<ve/></q>
    <q level="3" sfm="q3"><v id="7"/>Poetry line three</q>
    <q level="4" sfm="q4">Poetry line four<ve/></q>
    <s level="3">Final Note</s>
    <p sfm="p"><v id="8"/>Closing line.<ve/></p>
  </book>
</usfx>`;

  const parsedUsfm = usfm.parseUsfmTexts([usfmText]);
  const parsedUsfx = usfm.parseUsfxXml(usfxXml);

  const ontRows = mkRows(ontVerses, 1);
  const usfmRows = Array.from({ length: 8 }, (_, i) => ({ v: i + 1, cells: [parsedUsfm.verseMap.get(`19.1.${i + 1}`)] }));
  const usfxRows = Array.from({ length: 8 }, (_, i) => ({ v: i + 1, cells: [parsedUsfx.verseMap.get(`19.1.${i + 1}`)] }));

  const htmlOnt = TWRender.renderChapter(ontRows, MOD, SHOW, { b: 19 });
  const htmlUsfm = TWRender.renderChapter(usfmRows, MOD, SHOW, { b: 19 });
  const htmlUsfx = TWRender.renderChapter(usfxRows, MOD, SHOW, { b: 19 });

  if (htmlOnt !== htmlUsfm) {
    console.log('ONT :', htmlOnt);
    console.log('USFM:', htmlUsfm);
  }
  if (htmlOnt !== htmlUsfx) {
    console.log('ONT :', htmlOnt);
    console.log('USFX:', htmlUsfx);
  }
  T(htmlOnt === htmlUsfm, 'USFM 3.0 renderChapter HTML matches theWord .ont character-for-character');
  T(htmlOnt === htmlUsfx, 'USFX renderChapter HTML matches theWord .ont character-for-character');

  // Verify specific structural expectations on all three formats
  for (const [label, html] of [['theWord', htmlOnt], ['USFM', htmlUsfm], ['USFX', htmlUsfx]]) {
    T(/<div class="phead" data-v="1"><span class="heading h1">Main Heading<\/span><\/div>/.test(html), `${label}: h1 heading matches`);
    T(/<div class="phead" data-v="6"><span class="heading h2">Poetry Section<\/span><\/div>/.test(html), `${label}: h2 heading matches`);
    T(/<div class="phead" data-v="8"><span class="heading h3">Final Note<\/span><\/div>/.test(html), `${label}: h3 heading matches`);
    T(/<div class="pblk cm" data-pi="1" data-pf="1" style="--pi:1;--pf:1">/.test(html), `${label}: \\pi1 renders .pblk.cm data-pi=1 data-pf=1`);
    T(/<div class="pblk cm" data-pi="2" data-pf="1" style="--pi:2;--pf:1">/.test(html), `${label}: mid-verse \\pi2 renders .pblk.cm data-pi=2 data-pf=1`);
    T(/<div class="pblk cm" data-pi="3" data-pf="1" style="--pi:3;--pf:1">/.test(html), `${label}: \\pi3 renders .pblk.cm data-pi=3 data-pf=1`);
    T(/<div class="pblk ci" data-pi="0"><span class="pv" data-v="5"[^>]*><sup class="vnum">5<\/sup>Tight margin line\.<\/span><\/div>/.test(html), `${label}: \\m renders tight .pblk.ci (no blank-line gap)`);
    T(/<div class="pblk ci" data-pi="1" style="--pi:1">[\s\S]*Poetry line one/.test(html), `${label}: \\q1 after heading preserves data-pi=1 with .pblk.ci`);
    T(/<div class="pblk cl" data-pi="2" style="--pi:2">[\s\S]*Poetry line two/.test(html), `${label}: mid-verse \\q2 renders .pblk.cl data-pi=2`);
    T(/<div class="pblk cl" data-pi="3" style="--pi:3">[\s\S]*Poetry line three/.test(html), `${label}: \\q3 renders .pblk.cl data-pi=3`);
    T(/<div class="pblk cl" data-pi="4" style="--pi:4">[\s\S]*Poetry line four/.test(html), `${label}: mid-verse \\q4 renders .pblk.cl data-pi=4`);
  }

  // Chapter starting directly with \q1 (no preceding heading) matches theWord <PI1>
  const q1Ont = TWRender.renderChapter(mkRows(['<PI1>Blessed is the man<CL><PI2>who walks not']), MOD, SHOW, { b: 19 });
  const q1Usfm = usfm.parseUsfmTexts(['\\id PSA\n\\c 1\n\\q1\n\\v 1 Blessed is the man\n\\q2 who walks not']);
  const q1Usfx = usfm.parseUsfxXml('<usfx><book id="PSA"><c id="1"/><q level="1" sfm="q1"><v id="1"/>Blessed is the man</q><q level="2" sfm="q2">who walks not<ve/></q></book></usfx>');
  const q1UsfmHtml = TWRender.renderChapter([{ v: 1, cells: [q1Usfm.verseMap.get('19.1.1')] }], MOD, SHOW, { b: 19 });
  const q1UsfxHtml = TWRender.renderChapter([{ v: 1, cells: [q1Usfx.verseMap.get('19.1.1')] }], MOD, SHOW, { b: 19 });
  T(q1Ont === q1UsfmHtml, 'USFM chapter starting with \\q1 matches theWord <PI1> character-for-character');
  T(q1Ont === q1UsfxHtml, 'USFX chapter starting with <q level="1"> matches theWord <PI1> character-for-character');

  // Parallel-View (TWRender.render with ctx.carry): USFM and USFX preserve .piblk indent levels
  const pUsfmV3 = TWRender.render(parsedUsfm.verseMap.get('19.1.3'), MOD, SHOW, { fn: { n: 0 }, b: 19, carry: null });
  const pUsfxV3 = TWRender.render(parsedUsfx.verseMap.get('19.1.3'), MOD, SHOW, { fn: { n: 0 }, b: 19, carry: null });
  T(/class="piblk first" data-pi="1" style="--pi:1;--pf:1"/.test(pUsfmV3) && /class="piblk cm" data-pi="2" style="--pi:2;--pf:1"/.test(pUsfmV3),
    'Parallel-View USFM renders .piblk with data-pi=1 and mid-verse data-pi=2');
  T(pUsfmV3 === pUsfxV3, 'Parallel-View USFX matches USFM .piblk output identically');

  // USFM 3.0 \pi1 / \pm / \pmo carry first-line indent (matching <CM><PI1><PF>), while \mi stays flush-left indented (matching <CM><PI1>)
  const piMiOnt = TWRender.renderChapter(mkRows([
    'Lead narrative.',
    '<CM><PI1><PF>Quoted paragraph with first-line indent.',
    '<CM><PI1>Flush-left indented paragraph without first-line indent.',
  ]), MOD, SHOW, { b: 1 });
  const piMiUsfm = usfm.parseUsfmTexts([[
    '\\id GEN PiMiTest',
    '\\c 1',
    '\\p',
    '\\v 1 Lead narrative.',
    '\\pi1',
    '\\v 2 Quoted paragraph with first-line indent.',
    '\\mi',
    '\\v 3 Flush-left indented paragraph without first-line indent.',
  ].join('\n')]);
  const piMiUsfx = usfm.parseUsfxXml('<usfx><book id="GEN"><c id="1"/><p sfm="p"><v id="1"/>Lead narrative.<ve/></p><p sfm="pi1"><v id="2"/>Quoted paragraph with first-line indent.<ve/></p><p sfm="mi"><v id="3"/>Flush-left indented paragraph without first-line indent.<ve/></p></book></usfx>');
  const piMiUsfmHtml = TWRender.renderChapter([1, 2, 3].map(v => ({ v, cells: [piMiUsfm.verseMap.get(`1.1.${v}`)] })), MOD, SHOW, { b: 1 });
  const piMiUsfxHtml = TWRender.renderChapter([1, 2, 3].map(v => ({ v, cells: [piMiUsfx.verseMap.get(`1.1.${v}`)] })), MOD, SHOW, { b: 1 });
  T(piMiUsfmHtml === piMiOnt, 'USFM \\pi1 matches <CM><PI1><PF> and \\mi matches flush-left <CM><PI1> character-for-character');
  T(piMiUsfxHtml === piMiOnt, 'USFX <p sfm="pi1"> matches <CM><PI1><PF> and <p sfm="mi"> matches flush-left <CM><PI1> character-for-character');
  T(/<div class="pblk cm" data-pi="1" data-pf="1" style="--pi:1;--pf:1">[\s\S]*Quoted paragraph/.test(piMiUsfmHtml), '\\pi1 emits data-pi="1" data-pf="1" with --pf:1');
  T(/<div class="pblk cm" data-pi="1" style="--pi:1">[\s\S]*Flush-left indented/.test(piMiUsfmHtml), '\\mi emits data-pi="1" without data-pf');

  // Chapter starting directly with \pi1 preserves data-pi="1" and data-pf="1"
  const leadPiOnt = TWRender.renderChapter(mkRows(['<PI1><PF>Opening indented quote.']), MOD, SHOW, { b: 1 });
  const leadPiUsfm = usfm.parseUsfmTexts(['\\id GEN LeadPi\n\\c 1\n\\pi1\n\\v 1 Opening indented quote.']);
  const leadPiUsfmHtml = TWRender.renderChapter([{ v: 1, cells: [leadPiUsfm.verseMap.get('1.1.1')] }], MOD, SHOW, { b: 1 });
  T(leadPiUsfmHtml === leadPiOnt, 'USFM chapter starting directly with \\pi1 matches theWord <PI1><PF> character-for-character');
}

console.log(`paragraph_tags: ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
