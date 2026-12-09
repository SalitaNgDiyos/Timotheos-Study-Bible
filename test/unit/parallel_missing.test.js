/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

let ok = 0;
function check(cond, msg) {
  assert(cond, msg);
  ok++;
  console.log('ok - ' + msg);
}

const ROOT = path.resolve(__dirname, '../..');
const parSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/parallel.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/style.css'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/app.js'), 'utf8');

const savedCalls = [];
const flashed = [];
const sandbox = {
  window: {},
  document: {
    documentElement: { classList: { contains: () => false, add: () => {}, remove: () => {} } },
    getElementById: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ className: '', innerHTML: '', style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => true }, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, appendChild: () => {}, remove: () => {} }),
    body: { appendChild: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
  },
  state: {
    settings: {
      parSets: [
        {
          id: 'ps1',
          name: 'Work',
          bibles: ['tw:Gen2Exo.ot', 'tw:LXXiBrenton+.ot', 'tw:kjv.ont', 'tw:drc.ont', 'usfm:englxxup.usfm'],
          base: 'tw:Gen2Exo.ot',
        },
        {
          id: 'ps2',
          name: 'HiddenTest',
          bibles: ['tw:drc.ont', 'tw:kjv.ont'],
          base: 'tw:drc.ont',
        },
      ],
      parSetId: 'ps1',
      parAutoSave: true,
    },
    modules: {
      bibles: [
        { id: 'tw:LXXiBrenton+.ot', abbr: 'LXX Brenton+', name: 'LXX Brenton+' },
        { id: 'usfm:englxxup.usfm', abbr: 'Updated Bren', name: 'Updated Brenton' },
      ],
    },
    allModules: {
      bibles: [
        { id: 'tw:LXXiBrenton+.ot', abbr: 'LXX Brenton+', name: 'LXX Brenton+' },
        { id: 'tw:drc.ont', abbr: 'DRC', name: 'Douay-Rheims' },
        { id: 'usfm:englxxup.usfm', abbr: 'Updated Bren', name: 'Updated Brenton' },
      ],
    },
    infos: new Map(),
    ref: { b: 19, c: 2, v: 1 },
    nav: [],
    back: [],
    fwd: [],
  },
  save: obj => {
    savedCalls.push(obj);
    Object.assign(sandbox.state.settings, obj);
  },
  flashMsg: t => flashed.push(t),
  esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  api: {},
  performance: { now: () => 0 },
  setTimeout: () => 0,
  clearTimeout: () => {},
  console,
  Map,
  Set,
  Promise,
  EMPTY_MOD: {},
};
sandbox.window.TimotheosIcons = { icon: () => '<svg></svg>' };

vm.runInNewContext(parSrc, sandbox, { filename: 'parallel.js' });
const P = sandbox.window.TimotheosParallel;
check(!!(P && typeof P._missingBannerHtml === 'function' && typeof P.pruneMissing === 'function' && typeof P.pruneBible === 'function'),
  'TimotheosParallel exposes missing-Bible banner and prune helpers');

const banner1 = P._missingBannerHtml(sandbox.state.settings.parSets[0], ['tw:Gen2Exo.ot', 'tw:kjv.ont', 'tw:drc.ont']);
check(banner1.includes('<div class="parwarn"') && banner1.includes('Not installed: Gen2Exo.ot, kjv.ont'),
  'missingBannerHtml lists uninstalled Bibles cleanly without prefix');
check(banner1.includes('Hidden in Manage Modules: DRC'),
  'missingBannerHtml distinguishes hidden Bibles from uninstalled ones');
check(banner1.includes('data-parwarn="prune"') && banner1.includes('Remove from set') && banner1.includes('data-parwarn="dismiss"'),
  'missingBannerHtml includes Remove from set and dismiss actions');

const pruned = P.pruneMissing('ps1');
check(pruned === true, 'pruneMissing returns true when unavailable Bibles are removed');
check(JSON.stringify(sandbox.state.settings.parSets[0].bibles) === JSON.stringify(['tw:LXXiBrenton+.ot', 'usfm:englxxup.usfm']),
  'pruneMissing removes uninstalled and hidden Bibles from set');
check(sandbox.state.settings.parSets[0].base === 'tw:LXXiBrenton+.ot',
  'pruneMissing reassigns ★ base Bible when old base was removed');
check(P._missingBannerHtml(sandbox.state.settings.parSets[0], []) === '',
  'missingBannerHtml returns empty string once no Bibles are missing');

const prunedOne = P.pruneBible('tw:kjv.ont');
check(prunedOne === true && JSON.stringify(sandbox.state.settings.parSets[1].bibles) === JSON.stringify(['tw:drc.ont']),
  'pruneBible removes explicitly uninstalled Bible across sets');
check(savedCalls.length >= 2, 'prune actions persist updated parSets via save()');

// Static checks on CSS and Manage Modules delete wiring
check(/\.parbody\s+\.hint\s*\{[^}]*font:\s*13px\/1\.45\s+var\(--font-ui\)/.test(cssSrc)
  && /\.parbody\s+\.parwarn\s*\{[^}]*font:\s*12px\/1\.4\s+var\(--font-ui\)/.test(cssSrc),
  'style.css styles .parbody .hint and .parbody .parwarn in compact UI font instead of Bible serif text');
check(/TimotheosParallel\.pruneBible\s*\(\s*id\s*\)/.test(appSrc),
  'app.js calls TimotheosParallel.pruneBible(id) when uninstalling/deleting a module');

console.log(`parallel_missing: ${ok} ok, 0 failed`);
