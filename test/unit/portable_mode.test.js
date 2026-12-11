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

const os = require('os');
const fastdl = require(path.join(ROOT, 'app/lib/fastdl'));

function pick(platform, portable, assets, extraInfo = {}) {
  const ctx = {
    window: {},
    navigator: { userAgent: 'Mozilla/5.0 Electron/37.0.0', platform: platform === 'win32' ? 'Win32' : 'Linux' },
    document: { querySelector: () => null, getElementById: () => null },
    state: { settings: { version: '0.6.189' } },
    TIMOTHEOS_BUILD: { n: 495, sha: 'abc1234' },
    TimotheosHost: { info: () => Object.assign({ platform, portable, env: {} }, extraInfo), net: { text: async () => '' } },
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
const fastdlSrc = fs.readFileSync(path.join(ROOT, 'app/lib/fastdl.js'), 'utf8');
check(/original-fs/.test(fastdlSrc) && /original-fs/.test(mainSrc) && /original-fs/.test(preloadSrc),
  'fastdl.js, main.js, and preload.js use original-fs in Electron so .asar updates never trigger Invalid package');

// Fast app.asar update selection when Electron runtime matches & canPatchAsar is true
const assetsWithAsar = assets.concat([
  { name: 'Timotheos_0.6.189_b495_e37.10.3_app.asar', url: 'https://example.invalid/asar' },
]);
const linFast = pick('linux', true, assetsWithAsar, { canPatchAsar: true, electronVersion: '37.10.3' });
check(!!(linFast && linFast.name === 'Timotheos_0.6.189_b495_e37.10.3_app.asar'),
  'canPatchAsar:true + matching electronVersion selects lightweight _app.asar on Linux');

const winFast = pick('win32', false, assetsWithAsar, { canPatchAsar: true, electronVersion: '37.10.3' });
check(!!(winFast && winFast.name === 'Timotheos_0.6.189_b495_e37.10.3_app.asar'),
  'canPatchAsar:true + matching electronVersion selects lightweight _app.asar on Windows');

const mismatchFast = pick('linux', true, assetsWithAsar, { canPatchAsar: true, electronVersion: '38.0.0' });
check(!!(mismatchFast && mismatchFast.name === 'Timotheos_0.6.189_b495_Linux_x64.tar.gz'),
  'mismatched electronVersion falls back to full platform archive');

const noPatchFast = pick('linux', false, assetsWithAsar, { canPatchAsar: false, electronVersion: '37.10.3' });
check(!!(noPatchFast && noPatchFast.name === 'Timotheos_0.6.189_b495_Linux_amd64.deb'),
  'canPatchAsar:false falls back to full platform installer');

check(fastdl.parseContentRangeTotal('bytes 0-0/12345678') === 12345678,
  'fastdl.parseContentRangeTotal extracts total size from Content-Range');
const planned = fastdl.planRanges(12 * 1024 * 1024, 6, 2 * 1024 * 1024);
check(Array.isArray(planned) && planned.length === 6 && planned[0].start === 0 && planned[5].end === 12 * 1024 * 1024 - 1,
  'fastdl.planRanges partitions 12 MB into 6 contiguous byte ranges');

(async () => {
  // Mocked parallel 206 download
  const payload = Buffer.alloc(16384);
  for (let i = 0; i < payload.length; i++) payload[i] = (i * 31 + 7) & 0xff;
  const makeReader = (buf) => {
    let sent = false;
    return {
      getReader: () => ({
        async read() {
          if (sent) return { done: true, value: undefined };
          sent = true;
          return { done: false, value: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
        }
      }),
      async cancel() {}
    };
  };
  const tmpParallel = path.join(os.tmpdir(), 'timotheos-fastdl-par-' + Date.now() + '.bin');
  const tmpFallback = path.join(os.tmpdir(), 'timotheos-fastdl-fb-' + Date.now() + '.bin');
  try {
    const resPar = await fastdl.downloadFile('https://example.invalid/file.bin', tmpParallel, {
      concurrency: 4,
      minChunkBytes: 2048,
      async fetch(_u, opts) {
        const m = /^bytes=(\d+)-(\d+)$/.exec(opts.headers.Range || '');
        const s = Number(m[1]), e = Number(m[2]);
        const slice = payload.subarray(s, e + 1);
        return {
          ok: true,
          status: 206,
          url: 'https://cdn.example.invalid/file.bin',
          headers: new Map([['content-range', `bytes ${s}-${e}/${payload.length}`]]),
          body: makeReader(slice)
        };
      }
    });
    const gotPar = fs.readFileSync(tmpParallel);
    check(resPar.parallel === true && resPar.streams === 4 && gotPar.equals(payload),
      'fastdl.downloadFile reassembles parallel 206 streams byte-for-byte');

    const resFb = await fastdl.downloadFile('https://example.invalid/file.bin', tmpFallback, {
      async fetch() {
        return {
          ok: true,
          status: 200,
          headers: new Map([['content-length', String(payload.length)]]),
          body: makeReader(payload)
        };
      }
    });
    const gotFb = fs.readFileSync(tmpFallback);
    check(resFb.parallel === false && resFb.streams === 1 && gotFb.equals(payload),
      'fastdl.downloadFile falls back cleanly to buffered single-stream on HTTP 200');
  } finally {
    try { fs.unlinkSync(tmpParallel); } catch {}
    try { fs.unlinkSync(tmpFallback); } catch {}
  }
  console.log(`portable_mode: ${ok} ok, 0 failed`);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
