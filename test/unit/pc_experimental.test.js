/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { DatabaseSync } = require('node:sqlite');

const netgate = require('../../app/renderer/netgate');
const bookmod = require('../../app/lib/bookmod');
const { Library } = require('../../app/lib/library');

let ok = 0, bad = 0;
function T(c, m) {
  if (c) { ok++; console.log('ok -', m); }
  else { bad++; console.error('FAIL:', m); }
}

function readRel(rel) {
  return fs.readFileSync(path.join(__dirname, '../..', rel), 'utf8');
}

(async () => {
  // 1. Offline-by-default & restricted-country warning (Item #8)
  T(netgate.DEFAULT_ENABLED === false, 'netgate defaults to offline (false)');
  T(netgate.isAllowed(null) === false, 'isAllowed(null) is false');
  T(netgate.isAllowed(undefined) === false, 'isAllowed(undefined) is false');
  T(netgate.isAllowed({}) === false, 'isAllowed({}) is false');
  T(netgate.isAllowed({ internetEnabled: false }) === false, 'isAllowed({ internetEnabled: false }) is false');
  T(netgate.isAllowed({ internetEnabled: true }) === true, 'isAllowed({ internetEnabled: true }) is true');
  T(/restricted countries/i.test(netgate.WARNING_TEXT) && /restricted countries/i.test(netgate.WARNING_HTML),
    'netgate warning text and HTML warn about restricted countries');

  // 2. tw:// commentary config.id matching, verse-key lookup, -0.0.0 & chapter 0 Bible links (Item #3)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'timotheos-pc-exp-'));
  try {
    const cmtPath = path.join(tmp, 'WesleyNotes.cmt.twm');
    const db = new DatabaseSync(cmtPath);
    db.exec(`
      CREATE TABLE config (name text, value text);
      CREATE TABLE topics (id integer primary key, pid integer, subject text, rel_order integer, content_type text);
      CREATE TABLE content (topic_id integer primary key, data blob, data2 blob);
      CREATE TABLE bible_refs (topic_id integer, bi integer, ci integer, fvi integer, tvi integer);
    `);
    db.prepare('INSERT INTO config (name, value) VALUES (?, ?)').run('id', 'explanatory-notes-on-the-bible-wesley');
    db.prepare('INSERT INTO config (name, value) VALUES (?, ?)').run('title', "Wesley's Explanatory Notes");
    db.prepare('INSERT INTO config (name, value) VALUES (?, ?)').run('abbrev', 'Wesley');
    db.prepare('INSERT INTO config (name, value) VALUES (?, ?)').run('type', '2');
    db.prepare('INSERT INTO config (name, value) VALUES (?, ?)').run('content.type', 'html');
    db.prepare('INSERT INTO topics (id, pid, subject, rel_order, content_type) VALUES (1, 0, ?, 1, ?)').run('Isa 49:3', 'html');
    db.prepare('INSERT INTO content (topic_id, data) VALUES (1, ?)').run('<p>Wesley on Isaiah 49:3</p>');
    db.prepare('INSERT INTO bible_refs (topic_id, bi, ci, fvi, tvi) VALUES (1, 23, 49, 3, 3)').run();
    db.close();

    const lib = new Library({ moduleFolders: [tmp] }, { extraFolders: [] });
    await lib.scan();
    const list = lib.list();
    const entry = list.books.find(b => b.name === 'WesleyNotes.cmt.twm');
    T(!!entry, 'library scanned test .cmt.twm commentary');

    const opened = await lib.bookOpen(entry.id);
    T(opened.modId === 'explanatory-notes-on-the-bible-wesley', 'bookInfo exposes config.id as modId after open');

    const resolved = await lib.bookLookup(entry.id, '23.49.3');
    T(!!resolved && resolved.id === 1 && /Wesley on/.test(resolved.html) && /Isaiah 49:3/.test(resolved.html),
      'bookLookup resolves verse-key 23.49.3 via forVerse()');

    // Verify cached modId persists without reopening module
    const lib2 = new Library({ moduleFolders: [tmp] }, { extraFolders: [] });
    lib2.cache = JSON.parse(JSON.stringify(lib.cache));
    await lib2.scan();
    const cachedInfo = lib2.list().books.find(b => b.name === 'WesleyNotes.cmt.twm');
    T(cachedInfo && cachedInfo.modId === 'explanatory-notes-on-the-bible-wesley', 'cached bookInfo preserves modId before open');

    const modRaw = await bookmod.open(cmtPath);
    const lkpRaw = modRaw.lookup('23.49.3');
    T(!!lkpRaw && /Wesley on Isaiah 49:3/.test(lkpRaw.html), 'bookmod.lookup resolves b.c.v directly');
    modRaw.close();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // Test parseTwBibleRef / isTwBookHref behavior cleanly in a minimal VM context
  const modulesSrc = readRel('app/renderer/modules.js');
  T(/function parseTwBibleRef/.test(modulesSrc) && /function isTwBookHref/.test(modulesSrc),
    'modules.js defines parseTwBibleRef and isTwBookHref');
  const fnMatch = /function parseTwBibleRef[\s\S]*?function isTwBookHref[\s\S]*?\n\}/.exec(modulesSrc);
  T(!!fnMatch, 'extracted parseTwBibleRef and isTwBookHref functions');
  if (fnMatch) {
    const helper = new Function(`${fnMatch[0]}; return { parseTwBibleRef, isTwBookHref };`)();
    const rSingle = helper.parseTwBibleRef('tw://bible.*?id=47.1.20-0.0.0');
    T(rSingle && rSingle.b === 47 && rSingle.c === 1 && rSingle.v1 === 20 && rSingle.v2 === 20,
      'parseTwBibleRef handles -0.0.0 without treating 0 as end verse');
    const rChap = helper.parseTwBibleRef('tw://bible.*?id=23.49.0-0.0.0');
    T(rChap && rChap.b === 23 && rChap.c === 49 && rChap.v1 === 1 && rChap.v2 === 1,
      'parseTwBibleRef converts v=0 whole-chapter links cleanly to v1=1');
    const rSpan = helper.parseTwBibleRef('tw://bible.KJV?id=19.23.1-19.23.6');
    T(rSpan && rSpan.modSpec === 'KJV' && rSpan.v1 === 1 && rSpan.v2 === 6,
      'parseTwBibleRef preserves multi-verse ranges');
    T(helper.isTwBookHref('tw://cmt.explanatory-notes-on-the-bible-wesley?t=23.49.3') === true,
      'isTwBookHref accepts tw://cmt.<modId>');
    T(helper.isTwBookHref('tw://MyDict?t=Grace') === true,
      'isTwBookHref accepts prefix-free tw://<module>');
    T(helper.isTwBookHref('tw://bible.*?id=47.1.20-0.0.0') === false,
      'isTwBookHref rejects tw://bible links');
    T(helper.isTwBookHref('tw://[strong]?t=G26') === false,
      'isTwBookHref rejects [strong] links');
  }

  // 3. Structural / integration assertions for Items #1, #2, #4, #5, #6, #7, #8
  const titlebarSrc = readRel('app/renderer/titlebar.js');
  T(/changeScreen/.test(titlebarSrc) && /Change Screen/.test(titlebarSrc), 'Item #1: titlebar adds Change Screen on Android/tablet');
  T(/layoutStrip:left/.test(titlebarSrc) && /layoutStrip:top/.test(titlebarSrc) && /layoutStrip:bottom/.test(titlebarSrc),
    'Item #6: titlebar adds Layout Tab Strip position submenu');

  const optionsSrc = readRel('app/renderer/options.js');
  const htmlSrc = readRel('app/renderer/index.html');
  T(/addedSameColor/.test(optionsSrc) && /--added',\s*'inherit'/.test(optionsSrc) && /id="optAddedSameColor"/.test(htmlSrc),
    'Item #2: added words normal text colour option wired in options.js and index.html');
  T(/layoutStripPos/.test(optionsSrc) && /id="layoutStrip"/.test(htmlSrc) && /data-lact="add"/.test(optionsSrc) && /data-lact="del"/.test(optionsSrc),
    'Item #6: layout tab strip with Left/Top/Bottom/Hidden and +/- buttons wired');

  const dockSrc = readRel('app/renderer/dock.js');
  const parallelSrc = readRel('app/renderer/parallel.js');
  const appSrc = readRel('app/renderer/app.js');
  T(/class="bvparbtn"/.test(appSrc) && /icon\('parallel'/.test(appSrc) && !/class="bvpickers"/.test(dockSrc),
    'Task #1 / Item #4: Bible view places matching Parallel icon button inside .bvside');
  T(/function openPaneSetMenu/.test(parallelSrc) && /function renderIntoPane/.test(parallelSrc) && /syncPanePickerState/.test(appSrc),
    'Item #4: inline parallel set switching & rendering wired into Bible view');

  T(/\.bv \.pv/.test(modulesSrc) && /modId/.test(modulesSrc),
    'Items #3/#5: modules.js matches modId and supports .bv .pv word-click lookup');
  T(/located\('lib'\)/.test(appSrc),
    'Item #5: clickLooksUp checks docked Library panel');

  const navSrc = readRel('app/renderer/nav-ui.js');
  T(/treeAutoCollapse/.test(navSrc) && /collapseOtherTreeBooks/.test(navSrc) && /id="treeAutoCollapseBtn"/.test(htmlSrc) && /id="optTreeAutoCollapse"/.test(htmlSrc),
    'Item #7: Bible tree accordion auto-collapse option wired');

  // Task #2: Real VM load check for nav-ui.js so window.TimotheosNav cannot fail with a ReferenceError
  {
    const navCtx = {
      window: {},
      document: { addEventListener() {}, querySelectorAll: () => [], documentElement: { dataset: {} } },
      state: { settings: {}, nav: [], ref: { b: 43, c: 1, v: 1 } },
      save: () => {},
      navigator: { userAgent: '' },
      TimotheosIcons: { icon: () => '' },
      api: { parseRef: async () => null },
    };
    navCtx.window = navCtx;
    vm.runInNewContext(navSrc, navCtx, { filename: 'nav-ui.js' });
    T(navCtx.TimotheosNav && typeof navCtx.TimotheosNav.init === 'function'
      && typeof navCtx.TimotheosNav.syncAll === 'function'
      && typeof navCtx.TimotheosNav.syncTreeAutoCollapse === 'function'
      && typeof navCtx.TimotheosNav.renderEnhancedTree === 'function',
      'Task #2: nav-ui.js loads cleanly and exports TimotheosNav + syncTreeAutoCollapse');
  }

  const updSrc = readRel('app/renderer/updates.js');
  const dlSrc = readRel('app/renderer/download.js');
  const buildWebSrc = readRel('scripts/build-web.mjs');
  T(/TimotheosNet\.isAllowed/.test(updSrc) && /TimotheosNet\.requireOnline/.test(updSrc),
    'Item #8: updates.js enforces offline-by-default gate');
  T(/TimotheosNet\.isAllowed/.test(dlSrc) && /TimotheosNet\.requireOnline/.test(dlSrc),
    'Item #8: download.js enforces offline-by-default gate');
  T(/TimotheosNet\.promptFirstRun/.test(appSrc) && /TimotheosNet\.isAllowed/.test(optionsSrc),
    'Item #8: app startup prompt and Options/Sync offline gates wired');
  const titleSrc = readRel('app/renderer/titlebar.js');
  T(/TIMOTHEOS_RELEASE_TRACK/.test(buildWebSrc) && /PC_EXP_TAG/.test(updSrc) && /Timotheos PC Experimental/.test(updSrc) && /Timotheos PC Experimental/.test(titleSrc),
    'PC-Experimental: updates.js, titlebar.js, and build-web.mjs configure isolated pc-experimental track');

  // Real VM check of updates.js PC-Experimental track isolation & installer matching
  {
    const updCtx = {
      window: {},
      navigator: { userAgent: 'Mozilla/5.0 Electron/37.0.0', platform: 'Linux' },
      document: { querySelector: () => null, getElementById: () => null },
      state: { settings: { version: '0.6.189' } },
      TIMOTHEOS_BUILD: { n: 490, sha: 'abc1234', track: 'pc-experimental' },
      TimotheosHost: { info: () => ({ platform: 'linux', env: {} }), net: { text: async () => '' } },
    };
    updCtx.window = updCtx;
    vm.runInNewContext(updSrc, updCtx, { filename: 'updates.js' });
    const U = updCtx.TimotheosUpdates;
    T(U.isPcExperimental() === true && U.appTitle() === 'Timotheos PC Experimental',
      'PC-Experimental: isPcExperimental() and appTitle() detect pc-experimental track');
    T(U.isPcExperimentalRelease({ tag_name: 'pc-experimental', name: 'Timotheos PC Experimental 0.6.189 build 490' }) === true,
      'PC-Experimental: isPcExperimentalRelease detects pc-experimental release');
    T(U.isPcExperimentalRelease({ tag_name: 'test', name: 'Timotheos_0.6.189 build 486' }) === false
      && U.isPcExperimentalRelease({ tag_name: 'tablet-s', name: 'Timotheos Tablet S 0.6.189 build 488' }) === false,
      'PC-Experimental: isPcExperimentalRelease rejects regular Neon and Tablet-S releases');
    const linRel = {
      assets: [
        { name: 'Timotheos_PC_Experimental_0.6.189_b490_Linux_amd64.deb', url: 'https://example.invalid/deb' },
        { name: 'Timotheos_PC_Experimental_0.6.189_b490_Linux_x64.tar.gz', url: 'https://example.invalid/tgz' },
        { name: 'Timotheos_PC_Experimental_0.6.189_b490_Windows_x64-setup.exe', url: 'https://example.invalid/exe' },
      ],
    };
    const debFile = U.fileFor(linRel, 'electron');
    T(!!(debFile && debFile.name === 'Timotheos_PC_Experimental_0.6.189_b490_Linux_amd64.deb'),
      'PC-Experimental: fileFor() picks Timotheos_PC_Experimental Linux .deb');
    const winCtx = {
      window: {},
      navigator: { userAgent: 'Mozilla/5.0 Electron/37.0.0', platform: 'Win32' },
      document: { querySelector: () => null, getElementById: () => null },
      state: { settings: { version: '0.6.189' } },
      TIMOTHEOS_BUILD: { n: 490, sha: 'abc1234', track: 'pc-experimental' },
      TimotheosHost: { info: () => ({ platform: 'win32', env: {} }), net: { text: async () => '' } },
    };
    winCtx.window = winCtx;
    vm.runInNewContext(updSrc, winCtx, { filename: 'updates.js' });
    const exeFile = winCtx.TimotheosUpdates.fileFor(linRel, 'electron');
    T(!!(exeFile && exeFile.name === 'Timotheos_PC_Experimental_0.6.189_b490_Windows_x64-setup.exe'),
      'PC-Experimental: fileFor() picks Timotheos_PC_Experimental Windows .exe');
  }

  console.log(`pc_experimental: ${ok} ok, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
