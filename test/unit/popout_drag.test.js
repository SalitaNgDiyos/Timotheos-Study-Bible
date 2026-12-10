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
  const hidden = [];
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
    state: {
      active: 0,
      ref: { b: 1, c: 15, v: 3 },
      infos: new Map(),
      settings: { views: [{ bible: 'kjv', linked: true }], popWindows: [] }
    },
    save: () => {},
    TimotheosCloseView: () => {},
    TimotheosDock: {
      panels: () => extra.panels || [{ id: 'bv0' }, { id: 'bv1' }, { id: 'tree' }, { id: 'par' }],
      isVisible: id => (extra.visible || []).includes(id),
      hide: id => hidden.push(id),
      rectOf: () => ({ width: 600, height: 500 })
    }
  };
  sandbox.window = {
    TimotheosHost: { pop: isPopMode, openPopWindow: async () => {} },
    TimotheosDock: sandbox.TimotheosDock,
    TimotheosCloseView: sandbox.TimotheosCloseView,
    addEventListener: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext(popSrc, sandbox);
  return { Pop: sandbox.window.TimotheosPop, docClassAdded, hidden };
}

{
  const { Pop, docClassAdded } = loadPopwin('?pop=par');
  check(docClassAdded.includes('popwin'), 'popwin.js adds html.popwin class when ?pop= is present');
  const st = Pop.adjustSettings({
    views: [{ bible: 'kjv', linked: true }, { bible: 'esv', linked: true }],
    popWindows: [{ label: 'x', panel: 'par' }]
  });
  check(Array.isArray(st.popWindows) && st.popWindows.length === 0,
    'adjustSettings(?pop=par) clears popWindows');
  check(st.dock.areas.length === 1 && JSON.stringify(st.dock.areas[0].panels) === '["par"]' && st.dock.hidden.includes('bv0'),
    'adjustSettings(?pop=par) isolates dock layout to ["par"] only and hides bv0');
}

{
  const { Pop } = loadPopwin('?pop=par');
  const localOnly = Pop.stripLocalPatch({
    dock: { v: 3 }, views: [], openBibles: [], activeView: 0, popWindows: [], androidUi: 'a'
  });
  check(localOnly === null,
    'stripLocalPatch drops all pop-out local workspace keys and returns null when nothing global remains');
  const mixed = Pop.stripLocalPatch({ dock: { v: 3 }, appearance: { skin: 'slate' } });
  check(mixed && !('dock' in mixed) && mixed.appearance.skin === 'slate',
    'stripLocalPatch preserves global settings such as appearance while stripping local keys');
  const cur = { dock: { v: 3, areas: [{ panels: ['par'] }] }, views: [{ bible: 'kjv' }], popWindows: [], appearance: { skin: 'parchment' } };
  const merged = Pop.mergeRemoteSettings(cur, { dock: { v: 3, areas: [{ panels: ['tree'] }] }, appearance: { skin: 'slate' } });
  check(merged.dock.areas[0].panels[0] === 'par' && merged.appearance.skin === 'slate',
    'mergeRemoteSettings keeps pop-out dock/views intact while applying global updates');
}

{
  const { Pop, hidden } = loadPopwin('?pop=par', {
    visible: ['par', 'bv0', 'bv1', 'tree']
  });
  Pop.afterInit();
  check(hidden.includes('bv0') && hidden.includes('bv1') && hidden.includes('tree') && !hidden.includes('par'),
    'afterInit hides every registered panel other than the popped-out panel');
}

console.log(`popout_drag: ${ok} ok, 0 failed`);
