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
const updSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/updates.js'), 'utf8');
const mainSrc = fs.readFileSync(path.join(ROOT, 'app/main.js'), 'utf8');
const preloadSrc = fs.readFileSync(path.join(ROOT, 'app/preload.js'), 'utf8');
const ymlSrc = fs.readFileSync(path.join(ROOT, '.github/workflows/build.yml'), 'utf8');

function pick(platform, portable, assets) {
  const ctx = {
    window: {},
    navigator: { userAgent: 'Mozilla/5.0 Electron/37.0.0', platform: platform === 'win32' ? 'Win32' : 'Linux' },
    document: { querySelector: () => null, getElementById: () => null },
    state: { settings: { version: '0.6.189' } },
    TIMOTHEOS_BUILD: { n: 495, sha: 'abc1234' },
    TimotheosHost: { info: () => ({ platform, portable, env: {} }), net: { text: async () => '' } },
  };
  ctx.window = ctx;
  vm.runInNewContext(updSrc, ctx, { filename: 'updates.js' });
  return ctx.TimotheosUpdates.fileFor({ assets }, 'electron');
}

const assets = [
  { name: 'Timotheos_0.6.189_b495_Linux_amd64.deb', url: 'https://example.invalid/deb' },
  { name: 'Timotheos_0.6.189_b495_Linux_x64.tar.gz', url: 'https://example.invalid/targz' },
  { name: 'Timotheos_0.6.189_b495_Windows_x64-setup.exe', url: 'https://example.invalid/exe' },
  { name: 'Timotheos_0.6.189_b495_Windows_x64_Portable.zip', url: 'https://example.invalid/zip' },
];

const linPort = pick('linux', true, assets);
check(!!(linPort && linPort.name === 'Timotheos_0.6.189_b495_Linux_x64.tar.gz'),
  'portable:true on Linux selects _Linux_x64.tar.gz over .deb');

const linStd = pick('linux', false, assets);
check(!!(linStd && linStd.name === 'Timotheos_0.6.189_b495_Linux_amd64.deb'),
  'portable:false on Linux selects _Linux_amd64.deb over .tar.gz');

const winPort = pick('win32', true, assets);
check(!!(winPort && winPort.name === 'Timotheos_0.6.189_b495_Windows_x64_Portable.zip'),
  'portable:true on Windows selects _Windows_x64_Portable.zip over setup .exe');

const winStd = pick('win32', false, assets);
check(!!(winStd && winStd.name === 'Timotheos_0.6.189_b495_Windows_x64-setup.exe'),
  'portable:false on Windows selects _Windows_x64-setup.exe over portable .zip');

check(/portable:\s*process\.env\.TIMOTHEOS_IS_PORTABLE\s*===\s*'1'/.test(preloadSrc),
  'preload.js exposes portable flag in TimotheosHost.info()');
check(/TIMOTHEOS_IS_PORTABLE\s*===\s*'1'.*tar\\\.gz|tar\\\.gz.*TIMOTHEOS_IS_PORTABLE/s.test(mainSrc)
  && /TIMOTHEOS_IS_PORTABLE\s*===\s*'1'.*zip|zip.*TIMOTHEOS_IS_PORTABLE/s.test(mainSrc),
  'main.js implements in-place portable update handlers for Linux .tar.gz and Windows .zip');
check(/portable\.json/.test(ymlSrc) && /Timotheos Data/.test(ymlSrc),
  'build.yml stages portable.json and Timotheos Data into portable archives');

console.log(`portable_mode: ${ok} ok, 0 failed`);
