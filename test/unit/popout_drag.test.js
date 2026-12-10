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
const css = fs.readFileSync(path.join(ROOT, 'app/renderer/workbench.css'), 'utf8');
const dockSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/dock.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/app.js'), 'utf8');
const popSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/popwin.js'), 'utf8');

check(/html\.popwin\s+\.dcap\s*\{[^}]*-webkit-app-region:\s*drag\b/i.test(css),
  'workbench.css makes html.popwin .dcap a desktop window drag region');
check(/html\.popwin\s+\.dcap\s*\{[^}]*padding-right:\s*max\(136px,\s*calc\(100vw\s*-\s*env\(titlebar-area-x[^}]*\)\s*!important\b/i.test(css),
  'workbench.css pads popped-out panel caption clear of native titleBarOverlay controls with !important');
check(/html\.popwin\s+\.dcap\s*\{[^}]*min-height:\s*29px\s*!important[^}]*height:\s*29px\s*!important\b/i.test(css),
  'workbench.css gives popped-out .dcap 29px height to clear the native titleBarOverlay');
check(/html\.popwin\s+[^}]*\.laystrip[^}]*#layoutStrip[^}]*display:\s*none\s*!important/i.test(css),
  'workbench.css hides the layout strip inside popped-out windows');
check(/html\.popwin\s+\.dcap\s+button:not\(\.dtab\)[^}]*\.dbtns[^}]*\.bvbible[^}]*\.bmbible[^}]*\{[^}]*-webkit-app-region:\s*no-drag\b/i.test(css),
  'workbench.css keeps interactive controls inside popped-out caption non-draggable');
check(/dblclick[\s\S]{0,120}classList\.contains\(['"]popwin['"]\)\)\s*return/.test(dockSrc),
  'dock.js skips floating toggle on dblclick inside popped-out windows');
check(/onSettingsChanged[\s\S]{0,220}TimotheosPop\.mergeRemoteSettings/.test(appSrc),
  'app.js merges remote settings via TimotheosPop.mergeRemoteSettings inside popped-out windows');
check(/function save\(patch\)[\s\S]{0,220}TimotheosPop\.stripLocalPatch/.test(appSrc),
  'app.js filters local workspace keys in save() via TimotheosPop.stripLocalPatch');
check(/function flushAppState\(\)[\s\S]{0,160}TimotheosPop\.isPop\(\)\)\s*return\b/.test(appSrc),
  'app.js skips flushAppState inside popped-out windows so main settings are not overwritten');

function loadPopwin(search, extra = {}) {
  const docClassAdded = [];
  const opened = [];
  const hidden = [];
  const saved = [];
  const closedBm = [];
  const isPopMode = /[?&]pop=/.test(search || '');
  const sandbox = {
    URLSearchParams,
    setTimeout: fn => { void fn; return 1; },
    clearTimeout: () => {},
    location: { search: search || '' },
    document: {
      title: '',
      documentElement: {
        classList: {
          add: (...c) => docClassAdded.push(...c),
          contains: () => false
        }
      }
    },
    state: extra.state || {
      active: 0,
      ref: { b: 1, c: 15, v: 3 },
      infos: new Map(),
      settings: {
        views: [{ bible: 'kjv', linked: true }],
        bookViews: [
          { mod: 'book:a.gbk.twm', tid: 10, sideOpen: true },
          { mod: 'book:test.gbk.twm', tid: 42, sideOpen: false }
        ],
        popWindows: []
      }
    },
    save: p => saved.push(p),
    TimotheosCloseView: () => {},
    TimotheosBookViews: { close: i => closedBm.push(i) },
    TimotheosDock: {
      panels: () => extra.panels || [
        { id: 'bv0' }, { id: 'tree' }, { id: 'par' }, { id: 'bm0', title: 'Book A' }, { id: 'bm1', title: 'Book B' }
      ],
      panel: id => (extra.panels || [{ id: 'bm0', title: 'Test Book' }]).find(p => p.id === id) || null,
      isVisible: id => (extra.visible || []).includes(id),
      hide: id => hidden.push(id),
      rectOf: () => ({ width: 600, height: 500 })
    }
  };
  sandbox.window = {
    TimotheosHost: {
      pop: isPopMode,
      openPopWindow: async (label, url, opts) => { opened.push({ label, url, opts }); }
    },
    TimotheosDock: sandbox.TimotheosDock,
    TimotheosBookViews: sandbox.TimotheosBookViews,
    TimotheosCloseView: sandbox.TimotheosCloseView,
    addEventListener: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext(popSrc, sandbox);
  return { Pop: sandbox.window.TimotheosPop, sandbox, docClassAdded, opened, hidden, saved, closedBm };
}

async function run() {
  // 1. Popping out Parallel Bibles clears bookViews and layoutStripPos, keeping only ['par']
  {
    const { Pop, docClassAdded } = loadPopwin('?pop=par');
    check(docClassAdded.includes('popwin'), 'popwin.js adds html.popwin class when ?pop= is present');
    const st = Pop.adjustSettings({
      views: [{ bible: 'kjv', linked: true }, { bible: 'esv', linked: true }],
      bookViews: [{ mod: 'book:a.gbk.twm', tid: 1 }, { mod: 'book:b.gbk.twm', tid: 2 }],
      popWindows: [{ label: 'x', panel: 'par' }],
      layoutStripPos: 'left'
    });
    check(Array.isArray(st.bookViews) && st.bookViews.length === 0,
      'adjustSettings(?pop=par) clears bookViews so no Book Module panes spawn in the pop-out');
    check(st.layoutStripPos === 'off' && Array.isArray(st.popWindows) && st.popWindows.length === 0,
      'adjustSettings(?pop=par) disables layoutStripPos and clears popWindows');
    check(st.dock.areas.length === 1 && JSON.stringify(st.dock.areas[0].panels) === '["par"]' && st.dock.hidden.includes('bv0'),
      'adjustSettings(?pop=par) isolates dock layout to ["par"] only and hides bv0');
  }

  // 2. Popping out a Book Module panel isolates st.bookViews to that single panel as bm0
  {
    const { Pop } = loadPopwin('?pop=bm1&bmMod=book:test.gbk.twm&bmTid=42&bmSide=0');
    const st = Pop.adjustSettings({
      views: [{ bible: 'kjv' }],
      bookViews: [{ mod: 'book:other.gbk.twm', tid: 5, sideOpen: true }]
    });
    check(JSON.stringify(st.bookViews) === JSON.stringify([{ mod: 'book:test.gbk.twm', tid: 42, sideOpen: false }]),
      'adjustSettings(?pop=bm1&bmMod=...) keeps only the popped-out Book Module config');
    check(st.dock.areas.length === 1 && JSON.stringify(st.dock.areas[0].panels) === '["bm0"]',
      'adjustSettings(?pop=bm1&bmMod=...) maps the Book Module pop-out to bm0');
  }

  // 3. stripLocalPatch and mergeRemoteSettings isolate pop-out settings from main window
  {
    const { Pop } = loadPopwin('?pop=par');
    const localOnly = Pop.stripLocalPatch({
      dock: { v: 3 }, views: [], openBibles: [], activeView: 0, bookViews: [], popWindows: [], androidUi: 'a', layoutStripPos: 'off'
    });
    check(localOnly === null,
      'stripLocalPatch drops all pop-out local workspace keys and returns null when nothing global remains');
    const mixed = Pop.stripLocalPatch({ dock: { v: 3 }, bookViews: [], appearance: { skin: 'slate' } });
    check(mixed && !('dock' in mixed) && !('bookViews' in mixed) && mixed.appearance.skin === 'slate',
      'stripLocalPatch preserves global settings such as appearance while stripping local keys');
    const cur = { dock: { v: 3, areas: [{ panels: ['par'] }] }, views: [{ bible: 'kjv' }], bookViews: [], popWindows: [], layoutStripPos: 'off', appearance: { skin: 'parchment' } };
    const merged = Pop.mergeRemoteSettings(cur, { dock: { v: 3, areas: [{ panels: ['tree'] }] }, bookViews: [{ mod: 'book:main' }], layoutStripPos: 'left', appearance: { skin: 'slate' } });
    check(merged.dock.areas[0].panels[0] === 'par' && merged.bookViews.length === 0 && merged.layoutStripPos === 'off' && merged.appearance.skin === 'slate',
      'mergeRemoteSettings keeps pop-out dock/bookViews/layoutStripPos intact while applying global updates');
  }

  // 4. afterInit hides all registered panels except show (including bm* and bv*)
  {
    const { Pop, hidden } = loadPopwin('?pop=par', {
      visible: ['par', 'bm0', 'bm1', 'bv0', 'tree']
    });
    Pop.afterInit();
    check(hidden.includes('bm0') && hidden.includes('bm1') && hidden.includes('bv0') && hidden.includes('tree') && !hidden.includes('par'),
      'afterInit hides every registered panel (including bm* and bv*) other than the popped-out panel');
  }

  // 5. popOut('bm1') serializes bmMod/bmTid and closes bm1 in the main window
  {
    const { Pop, opened, closedBm } = loadPopwin('');
    const okPop = await Pop.popOut('bm1');
    check(okPop === true && opened.length === 1 && /bmMod=book%3Atest\.gbk\.twm/.test(opened[0].url) && /bmTid=42/.test(opened[0].url) && /bmSide=0/.test(opened[0].url),
      'popOut("bm1") passes bmMod, bmTid, and bmSide in the pop-out URL');
    check(closedBm.length === 1 && closedBm[0] === 1,
      'popOut("bm1") detaches Book Module index 1 from the main window');
  }

  console.log(`popout_drag: ${ok} ok, 0 failed`);
}

run().catch(e => { console.error(e); process.exit(1); });
