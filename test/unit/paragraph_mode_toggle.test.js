/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '../..');
const TWRender = require(path.join(ROOT, 'app/renderer/render.js'));
const appSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/app.js'), 'utf8');
const menuSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/viewmenu-ui.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'app/renderer/workbench.css'), 'utf8');

let ok = 0;
function check(cond, msg) {
  assert(cond, msg);
  ok++;
  console.log('ok - ' + msg);
}

const sampleRows = [
  { v: 1, cells: ['In the beginning God created the heaven and the earth.'] },
  { v: 2, cells: ['And the earth was without form, and void.'] },
  { v: 3, cells: ['<CM>And God said, Let there be light.'] },
];

// 1. Paragraph mode ON (default / omitted) keeps verses flowing inside one .pblk until <CM>
const paraOnHtml = TWRender.renderChapter(sampleRows, {}, { headings: true });
const onBlocks = (paraOnHtml.match(/class="pblk\b/g) || []).length;
check(onBlocks === 2, `paragraph mode ON merges v1+v2 and breaks at <CM> (got ${onBlocks} blocks)`);

// 2. Paragraph mode OFF inserts a line break at the end of every verse (v1, v2, v3 each get their own .pblk)
const paraOffHtml = TWRender.renderChapter(sampleRows, {}, { headings: true, paragraph: false });
const offBlocks = (paraOffHtml.match(/class="pblk\b/g) || []).length;
check(offBlocks === 3, `paragraph mode OFF puts each verse in its own block (got ${offBlocks} blocks)`);
check(/class="pblk cm"[^>]*>.*data-v="3"/.test(paraOffHtml), 'paragraph mode OFF still preserves <CM> spacing before v3');

// 3. Headings (<TS>) remain separate blocks above their verse when paragraph mode is OFF
const headRows = [
  { v: 1, cells: ['<TS>The Creation<Ts>In the beginning God created the heaven and the earth.'] },
  { v: 2, cells: ['And the earth was without form.'] },
];
const headOffHtml = TWRender.renderChapter(headRows, {}, { headings: true, paragraph: false });
check(/class="phead"[^>]*>.*The Creation/.test(headOffHtml) && (headOffHtml.match(/class="pblk\b/g) || []).length === 2,
  'paragraph mode OFF preserves headings and puts v1 and v2 on separate lines');

// 4. UI & persistence wiring checks
check(/VIEW_KEYS\s*=\s*\[[^\]]*'paragraph'/.test(appSrc) && /defaultShowVal/.test(appSrc),
  'app.js includes paragraph in VIEW_KEYS and persists paragraph:false via defaultShowVal');
check(/s\.paragraph\s*=\s*s\.paragraph\s*!==\s*false/.test(appSrc),
  'app.js respects v.show.paragraph !== false instead of forcing paragraph = true');
check(/data-a="para"\s+class="bvpara"/.test(appSrc) && /act === 'para'/.test(appSrc),
  'app.js adds Paragraph mode toggle button to Bible view side bar');
check(/row\('paragraph',\s*'Paragraph mode'/.test(menuSrc) && /\.bvside\s+\.paraglyph/.test(css),
  'viewmenu-ui.js and workbench.css expose Paragraph mode toggle in Bible view menu and side bar');

console.log(`paragraph_mode_toggle: ${ok} ok, 0 failed`);
