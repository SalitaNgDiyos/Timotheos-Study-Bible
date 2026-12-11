/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { rvfToHtml, looksRvf } = require('../../app/lib/rvf');

let ok = 0;
function check(cond, msg) {
  assert(cond, msg);
  ok++;
  console.log('ok - ' + msg);
}

// Helpers to construct real Delphi DFM vaCollection style streams for RVF tests
function wSstr(s) {
  const b = Buffer.from(s, 'latin1');
  return Buffer.concat([Buffer.from([b.length]), b]);
}
function wVal(v) {
  if (typeof v === 'number') {
    if (v >= -128 && v <= 127) return Buffer.concat([Buffer.from([2]), Buffer.from([v & 0xff])]);
    const b = Buffer.alloc(5); b[0] = 4; b.writeInt32LE(v, 1); return b;
  }
  if (typeof v === 'string') {
    const b = Buffer.from(v, 'latin1');
    return Buffer.concat([Buffer.from([6, b.length]), b]);
  }
  if (Array.isArray(v)) {
    return wCollection(v);
  }
  if (v && typeof v === 'object' && v.ident) {
    const b = Buffer.from(v.ident, 'latin1');
    return Buffer.concat([Buffer.from([7, b.length]), b]);
  }
  throw new Error('unsupported val');
}
function wProps(obj) {
  const parts = [];
  for (const [k, v] of Object.entries(obj)) parts.push(wSstr(k), wVal(v));
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}
function wCollection(items) {
  const parts = [Buffer.from([14])];
  for (const it of items) parts.push(Buffer.from([1]), wProps(it));
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}
function wBlock(hdr, bin) {
  const len = Buffer.alloc(4);
  len.writeUInt32LE(bin.length, 0);
  return Buffer.concat([Buffer.from(hdr + '\r\n', 'latin1'), len, bin, Buffer.from('\r\n', 'latin1')]);
}

const textCol = wCollection([
  { FontName: 'Segoe UI', Size: 10 },
  { FontName: 'Segoe UI', Size: 10, Style: { ident: 'fsBold' } }, // minimal check uses Style array below
]);
// Use ident array for Style cleanly
function wStyleIdentArray(names) {
  const parts = [Buffer.from([11])];
  for (const n of names) parts.push(wSstr(n));
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}
const textColReal = Buffer.concat([
  Buffer.from([14, 1]), wSstr('FontName'), wVal('Arial'), wSstr('Size'), wVal(10), Buffer.from([0]),
  Buffer.from([1]), wSstr('FontName'), wVal('Arial'), wSstr('Size'), wVal(11), wSstr('Style'), wStyleIdentArray(['fsBold']), Buffer.from([0]),
  Buffer.from([0]),
]);
const paraCol = wCollection([
  { Alignment: { ident: 'rvaLeft' }, SpaceAfter: 6 },
  { Alignment: { ident: 'rvaLeft' }, SpaceBefore: 6 },
  { Alignment: { ident: 'rvaLeft' } },
  { Alignment: { ident: 'rvaLeft' }, LeftIndent: 40 },
  { Alignment: { ident: 'rvaLeft' }, LeftIndent: 80 },
]);
const listCol = wCollection([
  { Levels: [{}] },
  { Levels: [{ LeftIndent: 40, FirstIndent: 0, MarkerIndent: 16, FormatStringCodeW: '2022', 'Font.Name': 'Tahoma' }] },
  { Levels: [
    { LeftIndent: 40, FirstIndent: 0, MarkerIndent: 16, FormatStringCodeW: '2022', 'Font.Name': 'Tahoma' },
    { LeftIndent: 80, FirstIndent: 0, MarkerIndent: 56, FormatStringCodeW: '25CB', 'Font.Name': 'Tahoma' },
  ] },
  { Levels: [{ LeftIndent: 40, FirstIndent: 0, MarkerIndent: 16, FormatStringCodeW: '2022', 'Font.Name': 'Tahoma' }] },
  { Levels: [
    { ListType: { ident: 'rvlstDecimal' }, LeftIndent: 32, MarkerIndent: 8, FormatString: '%0:s.', StartFrom: 1 },
    { ListType: { ident: 'rvlstLowerAlpha' }, LeftIndent: 64, MarkerIndent: 40, FormatString: '%1:s)', StartFrom: 1 },
  ] },
]);

const bodyBuf = Buffer.concat([
  Buffer.from('-8 1 3 2\r\n-7 0 -1 0 0 0 0 536870911\r\n', 'latin1'),
  wBlock('-9 1 0 0 2 0 1', textColReal),
  wBlock('-9 1 0 0 2 0 2', paraCol),
  wBlock('-9 1 0 0 2 0 4', listCol),
  Buffer.from(
    '1 1 1 0 0 0\r\nMain Heading\r\n'
    + '0 1 2 0 0 0\r\nSubtitle line\r\n'
    + '-11 0 3 0 0 0 1 0 1 0\r\n'
    + '0 1 -1 1 0 0\r\nFirst top bullet\r\n'
    + '-11 0 4 0 0 0 2 1 1 0\r\n'
    + '0 1 -1 1 0 0\r\nNested hollow bullet\r\n'
    + '-11 0 3 0 0 0 3 0 1 0\r\n'
    + '0 1 -1 1 0 0\r\nLater top bullet\r\n'
    + '-11 0 3 0 0 "tag" 4 0 1 1\r\n'
    + '0 1 -1 1 0 0\r\nNumbered one\r\n'
    + '-11 0 4 0 0 "tag" 4 1 1 1\r\n'
    + '0 1 -1 1 0 0\r\nSub letter a\r\n'
    + '-11 0 3 0 0 "tag" 4 0 1 0\r\n'
    + '0 1 -1 1 0 0\r\nNumbered two\r\n'
    + '-11 0 4 0 0 "tag" 4 1 1 0\r\n'
    + '0 1 -1 1 0 0\r\nReset sub letter a\r\n',
    'latin1'
  ),
]);

check(looksRvf(bodyBuf), 'looksRvf identifies test RVF buffer');
const html = rvfToHtml(bodyBuf);

check(/<p class="rvp" style="margin-top:6px">.*Main Heading.*<\/p>/.test(html),
  'Heading with SpaceBefore:6 and omitted SpaceAfter keeps margin-top:6px and omits margin-bottom');
check(/<p class="rvp">Subtitle line<\/p>/.test(html),
  'Subtitle with omitted SpaceAfter/SpaceBefore emits clean .rvp without extra bottom margin');

check(html.includes('<p class="rvp rvli" style="padding-left:40px"><span class="rvlist-mk" style="margin-left:-24px;min-width:24px">\u2022</span>First top bullet</p>'),
  'Top-level bullet uses FormatStringCodeW 2022 (•) with hanging indent 40px / -24px (no double indent)');
check(html.includes('<p class="rvp rvli" style="padding-left:80px"><span class="rvlist-mk" style="margin-left:-24px;min-width:24px">\u25CB</span>Nested hollow bullet</p>'),
  'Nested level-1 bullet uses FormatStringCodeW 25CB (○) with exact 80px indent and -24px hanging marker');
check(html.includes('<p class="rvp rvli" style="padding-left:40px"><span class="rvlist-mk" style="margin-left:-24px;min-width:24px">\u2022</span>Later top bullet</p>'),
  'Later top-level bullet in listNo 3 aligns at 40px without staircasing to level 3');

check(html.includes('<span class="rvlist-mk" style="margin-left:-24px;min-width:24px">1.</span>Numbered one')
  && html.includes('<span class="rvlist-mk" style="margin-left:-24px;min-width:24px">a)</span>Sub letter a')
  && html.includes('<span class="rvlist-mk" style="margin-left:-24px;min-width:24px">2.</span>Numbered two')
  && html.includes('<span class="rvlist-mk" style="margin-left:-24px;min-width:24px">a)</span>Reset sub letter a'),
  'Numbered multi-level list with quoted tags formats %0:s. / %1:s) and resets deeper counter on parent advance');

// Legacy 4-arg -11 header fallback (without item tag)
const legacyBuf = Buffer.concat([
  Buffer.from('-8 1 3 2\r\n', 'latin1'),
  wBlock('-9 1 0 0 2 0 2', paraCol),
  wBlock('-9 1 0 0 2 0 4', listCol),
  Buffer.from('-11 0 3 0 0 2 1 1 0\r\n0 1 -1 1 0 0\r\nLegacy nested\r\n', 'latin1'),
]);
const legacyHtml = rvfToHtml(legacyBuf);
check(legacyHtml.includes('padding-left:80px') && legacyHtml.includes('\u25CB') && legacyHtml.includes('Legacy nested'),
  'Legacy 4-arg -11 list header still parses listNo/level accurately');

// Leading RVF -7 (background/doc property) must not emit an empty leading <p class="rvp"><br></p>
const docPropBuf = Buffer.concat([
  Buffer.from('-8 1 3 2\r\n-7 0 -1 0 0 0 0 536870911\r\n0 1 0 0 0 0\r\nFirst real line\r\n', 'latin1'),
]);
const docPropHtml = rvfToHtml(docPropBuf);
check(docPropHtml === '<p class="rvp">First real line</p>',
  'Leading RVF -7 metadata record does not emit a phantom blank paragraph at top');

const cssSrc = fs.readFileSync(path.resolve(__dirname, '../../app/renderer/style.css'), 'utf8');
check(/\.lookup p\.rvp,\s*p\.rvp\s*\{\s*margin:\s*0;\s*line-height:\s*1\.38;\s*\}/.test(cssSrc)
  && /\.rvlist-mk\s*\{[^}]*display:\s*inline-block;[^}]*font-weight:\s*400;/.test(cssSrc),
  'style.css uses compact .rvp spacing and inline-block hanging .rvlist-mk markers');

console.log(`rvf_formatting: ${ok} ok, 0 failed`);
