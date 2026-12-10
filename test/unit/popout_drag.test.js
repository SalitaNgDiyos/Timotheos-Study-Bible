/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

const fs = require('fs');
const path = require('path');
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

check(/html\.popwin\s+\.dcap\s*\{[^}]*-webkit-app-region:\s*drag\b/i.test(css),
  'workbench.css makes html.popwin .dcap a desktop window drag region');
check(/html\.popwin\s+\.dcap\s*\{[^}]*padding-right:\s*max\(136px,\s*calc\(100vw\s*-\s*env\(titlebar-area-x[^}]*\)\)/i.test(css),
  'workbench.css pads popped-out panel caption clear of native titleBarOverlay controls');
check(/html\.popwin\s+\.dcap\s+button:not\(\.dtab\)[^}]*\.dbtns[^}]*\.bvbible[^}]*\.bmbible[^}]*\{[^}]*-webkit-app-region:\s*no-drag\b/i.test(css),
  'workbench.css keeps interactive controls inside popped-out caption non-draggable');
check(/dblclick[\s\S]{0,120}classList\.contains\(['"]popwin['"]\)\)\s*return/.test(dockSrc),
  'dock.js skips floating toggle on dblclick inside popped-out windows');

console.log(`popout_drag: ${ok} ok, 0 failed`);
