/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const addons = require('../../app/lib/addons');

test('raw SVG .zip archive auto-converts into a Timotheos .tmx icon pack on install', () => {
  const td = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-svg-zip-'));
  const svgDir = path.join(td, 'svgs');
  const zipPath = path.join(td, 'my-pack.zip');
  const installDir = path.join(td, 'addons');
  fs.mkdirSync(svgDir, { recursive: true });
  fs.writeFileSync(path.join(svgDir, 'trash-2.svg'), '<svg viewBox="0 0 24 24"><path d="M3 6h18"/></svg>');
  fs.writeFileSync(path.join(svgDir, 'printer-duotone.svg'), '<svg viewBox="0 0 256 256"><path d="M10 10h200"/></svg>');
  fs.writeFileSync(path.join(svgDir, 'search.svg'), '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><script>alert(1)</script></svg>');
  execFileSync('python3', ['-c', `
import zipfile, pathlib, sys
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as zf:
    for f in src.iterdir():
        zf.write(f, f.name)
`, svgDir, zipPath]);
  try {
    const installed = addons.installFile(zipPath, installDir);
    assert.equal(installed.length, 1);
    const pack = installed[0];
    assert.equal(pack.type, 'extension');
    assert.ok(pack.iconPack && pack.iconPack.trash, 'mapped trash-2.svg -> trash');
    assert.ok(pack.iconPack.print && pack.iconPack.print.includes('scale(0.0938)'), 'scaled 256x256 viewBox to 24x24');
    assert.ok(pack.iconPack.search && !pack.iconPack.search.includes('<script'), 'sanitized <script> tag');
  } finally {
    fs.rmSync(td, { recursive: true, force: true });
  }
});

test('pre-built .tmx icon pack loads iconPack payload cleanly', () => {
  const td = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tmx-ic-'));
  try {
    const installed = addons.installFile('/home/antigravity/timotheos-icons-phosphor-duotone.tmx', td);
    assert.equal(installed.length, 1);
    assert.ok(installed[0].iconPack && Object.keys(installed[0].iconPack).length >= 40, 'loaded 40+ phosphor duotone icons');
  } finally {
    fs.rmSync(td, { recursive: true, force: true });
  }
});
