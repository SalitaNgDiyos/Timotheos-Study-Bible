/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
const { packager } = require('@electron/packager');
const fs = require('fs');
const path = require('path');

const KEEP_LOCALES = new Set(['en-US.pak', 'fil.pak']);
const KEEP_SQLJS = new Set(['sql-wasm.js', 'sql-wasm.wasm']);
const KEEP_RUNTIME_DEPS = new Set(['sql.js', '7z-wasm', 'fflate', 'fzstd']);

const KEEP_LPROJ = new Set(['en.lproj', 'en_US.lproj', 'fil.lproj', 'Base.lproj']);

function trimElectron(buildPath, electronVersion, platform, arch, done) {
  const loc = path.join(buildPath, 'locales');
  if (fs.existsSync(loc)) {
    for (const f of fs.readdirSync(loc)) if (!KEEP_LOCALES.has(f)) fs.unlinkSync(path.join(loc, f));
  }
  const macRes = path.join(buildPath, 'Electron.app', 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Resources');
  if (fs.existsSync(macRes)) {
    for (const f of fs.readdirSync(macRes)) {
      if (f.endsWith('.lproj') && !KEEP_LPROJ.has(f)) fs.rmSync(path.join(macRes, f), { recursive: true, force: true });
    }
  }
  done();
}

function trimApp(buildPath, electronVersion, platform, arch, done) {
  const sq = path.join(buildPath, 'node_modules', 'sql.js');
  if (fs.existsSync(sq)) {
    for (const f of fs.readdirSync(sq)) if (!['dist', 'package.json', 'LICENSE'].includes(f)) fs.rmSync(path.join(sq, f), { recursive: true, force: true });
    const dist = path.join(sq, 'dist');
    if (fs.existsSync(dist)) {
      for (const f of fs.readdirSync(dist)) if (!KEEP_SQLJS.has(f)) fs.unlinkSync(path.join(dist, f));
    }
  }
  const nm = path.join(buildPath, 'node_modules');
  if (fs.existsSync(nm)) {
    for (const d of fs.readdirSync(nm)) {
      const p = path.join(nm, d);
      if (!KEEP_RUNTIME_DEPS.has(d) && fs.statSync(p).isDirectory()) fs.rmSync(p, { recursive: true, force: true });
    }
  }
  for (const f of ['README.md', 'package-lock.json']) {
    const p = path.join(buildPath, f);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  done();
}

(async () => {
  const plat = process.env.TIMOTHEOS_PLATFORM || process.platform;
  const outDir = process.env.TIMOTHEOS_OUT || path.join(__dirname, 'dist');
  const opts = {
    dir: __dirname,
    out: outDir,
    overwrite: true,
    platform: plat,
    arch: process.env.TIMOTHEOS_ARCH || 'x64',
    electronVersion: '37.10.3',
    name: 'Timotheos',
    executableName: 'Timotheos',
    appVersion: require('./package.json').version,
    icon: plat === 'win32'
      ? path.join(__dirname, 'src-tauri', 'icons', 'icon.ico')
      : plat === 'darwin'
        ? path.join(__dirname, 'src-tauri', 'icons', 'icon.icns')
        : path.join(__dirname, 'src-tauri', 'icons', 'icon.png'),
    appBundleId: 'org.timotheos.bible',
    appCategoryType: 'public.app-category.reference',
    asar: true,
    prune: true,
    afterExtract: [trimElectron],
    afterPrune: [trimApp],
    ignore: [
      /^\/build\.js$/,
      /^\/\.github($|\/)/,
      /^\/android($|\/)/,
      /^\/src-tauri($|\/)/,
      /^\/tauri-shim($|\/)/,
      /^\/rel($|\/)/,
      /^\/release-notes($|\/)/,
      /^\/scripts($|\/)/,
      /^\/test($|\/)/,
      /^\/node_modules\/electron($|\/)/,
      /^\/node_modules\/@electron($|\/)/,
      /^\/node_modules\/@tauri-apps($|\/)/,
      /^\/dist($|\/)/,
      /^\/installer($|\/)/,
      /^\/catalog($|\/)/,
    ],
    win32metadata: { CompanyName: 'Timotheos', FileDescription: 'Timotheos Bible Study', ProductName: 'Timotheos' },
  };
  if (process.env.ELECTRON_ZIP_DIR) opts.electronZipDir = process.env.ELECTRON_ZIP_DIR;
  else if (fs.existsSync('/tmp/ezip')) opts.electronZipDir = '/tmp/ezip';
  const out = await packager(opts);
  console.log(out);
})().catch(e => { console.error(e); process.exit(1); });
