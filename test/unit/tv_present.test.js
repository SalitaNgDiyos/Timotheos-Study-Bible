/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..', '..');
const { createTvServer } = require(path.join(ROOT, 'app', 'lib', 'tv-server.js'));

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', c => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    }).on('error', reject);
  });
}

test('tv-server serves slide HTML, state JSON, and updates cleanly', async () => {
  const srv = createTvServer(path.join(ROOT, 'app', 'renderer', 'tv-slide.html'));
  const st = await srv.start({ port: 0 });
  try {
    assert.equal(st.running, true);
    assert.ok(st.port > 0);
    assert.ok(st.primaryUrl.startsWith('http://'));

    const page = await httpGet(`http://127.0.0.1:${st.port}/`);
    assert.equal(page.status, 200);
    assert.match(page.body, /Timotheos · TV Presentation/);
    assert.match(page.body, /data-tpl="navy_gold"/);

    srv.update({
      heading: 'John 3:16',
      bible: 'KJV',
      verses: [{ v: 16, text: 'For God so loved the world' }],
      template: 'parchment',
      blank: false,
    });
    const stRes = await httpGet(`http://127.0.0.1:${st.port}/state.json`);
    assert.equal(stRes.status, 200);
    const parsed = JSON.parse(stRes.body);
    assert.equal(parsed.heading, 'John 3:16');
    assert.equal(parsed.bible, 'KJV');
    assert.equal(parsed.template, 'parchment');

    srv.setAudio('a1', Buffer.from('RIFFdemoWAVE'));
    const audRes = await httpGet(`http://127.0.0.1:${st.port}/audio/a1.wav`);
    assert.equal(audRes.status, 200);
    assert.equal(audRes.body, 'RIFFdemoWAVE');

    const doneRes = await httpGet(`http://127.0.0.1:${st.port}/audio-done?id=a1`);
    assert.equal(doneRes.status, 200);
    assert.equal(srv.status().doneAudioId, 'a1');
  } finally {
    const after = await srv.stop();
    assert.equal(after.running, false);
  }
});

test('RTF hex escapes in tw:// txt popups are decoded case-insensitively', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'modules.js'), 'utf8');
  assert.match(src, /function decodeRtfHexEscapes/);
  assert.match(src, /raw = decodeRtfHexEscapes\(raw\)/);
  assert.match(src, /\.replace\(\/\\r\\n\|\\r\|\\n\/g,\s*'<br>'\)/);

  const fnMatch = src.match(/const CP1252_80_9F = \[[\s\S]*?\];\s*function decodeRtfHexEscapes[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'decodeRtfHexEscapes helper should exist');
  const decode = new Function(`${fnMatch[0]}; return decodeRtfHexEscapes;`)();
  assert.equal(decode("Line1\\'0D\\'A0\\'a0Indented"), "Line1\r\u00A0\u00A0Indented");
  assert.equal(decode("Quote: \\'93Hi\\'94"), "Quote: \u201CHi\u201D");
});

test('rescan forces reload of active Book Module and Library panels', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'app.js'), 'utf8');
  const modSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'modules.js'), 'utf8');
  assert.match(appSrc, /await refreshModules\(l,\s*\{\s*force:\s*true\s*\}\)/);
  assert.match(modSrc, /if \(lib\.cur !== id \|\| \(opts && opts\.force\)\)/);
  const bvPath = path.join(ROOT, 'app', 'renderer', 'bookview.js');
  if (fs.existsSync(bvPath)) {
    const bvSrc = fs.readFileSync(bvPath, 'utf8');
    assert.match(appSrc, /TimotheosBookViews\.refreshAll\(force\)/);
    assert.match(bvSrc, /async function refreshAll\(force = false\)/);
  }
});

test('phone.js skips 250ms history polling interval on desktop', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'phone.js'), 'utf8');
  assert.match(src, /function syncTickTimer\(active\)/);
  assert.match(src, /if \(!phone\) \{ syncTickTimer\(false\)/);
  assert.doesNotMatch(src, /document\.getElementById\('gFwd'\)\.onclick[^\n]*\n\s*setInterval\(tick,\s*250\)/);
});

test('TV presentation wiring exists for Electron, Tauri/Android, and build:web', () => {
  const rust = fs.readFileSync(path.join(ROOT, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  const hostJs = fs.readFileSync(path.join(ROOT, 'tauri-shim', 'host.js'), 'utf8');
  const buildWeb = fs.readFileSync(path.join(ROOT, 'scripts', 'build-web.mjs'), 'utf8');
  const preload = fs.readFileSync(path.join(ROOT, 'app', 'preload.js'), 'utf8');
  assert.match(rust, /fn tv_start\(/);
  assert.match(rust, /fn tv_stop\(/);
  assert.match(rust, /fn tv_update\(/);
  assert.match(rust, /fn tv_status\(/);
  assert.match(rust, /include_str!\("\.\.\/\.\.\/app\/renderer\/tv-slide\.html"\)/);
  assert.match(hostJs, /invoke\('tv_start'/);
  assert.match(buildWeb, /http:\s*shim\('empty\.js'\)/);
  assert.match(preload, /start:\s*opts => call\('tv:start'/);
  assert.match(preload, /setAudio:\s*\(id, wavPath\) => call\('tv:setAudio'/);
  assert.match(rust, /fn tv_set_audio\(/);
  assert.match(hostJs, /invoke\('tv_set_audio'/);
  assert.ok(fs.existsSync(path.join(ROOT, 'android', 'PiperEngine.kt.tpl')));
  const piperKt = fs.readFileSync(path.join(ROOT, 'android', 'PiperEngine.kt.tpl'), 'utf8');
  assert.match(piperKt, /OfflineTtsVitsModelConfig/);
  assert.match(piperKt, /fun synthSystemWav\(/);
});

test('switching between NT and OT Bibles is unrestricted and prompts Book -> Chapter -> Verse', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'app.js'), 'utf8');
  const puiSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'pui.js'), 'utf8');
  assert.match(appSrc, /let missingCurBook = false/);
  assert.match(appSrc, /PUI\.goSheetGrid\(\{\s*askVerse:\s*true/);
  assert.match(appSrc, /TimotheosNav\.openNavPopover\('book',\s*anchor,\s*i\)/);
  assert.match(puiSrc, /if \(o\.askVerse\) return showVs\(selB,\s*\+c\.dataset\.c\)/);
});

test('TV presenter strips Strongs, morph, and sup tags while preserving tagged word spans', () => {
  const tvSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'tv-present.js'), 'utf8');
  assert.match(tvSrc, /sup,\s*\.strong,/);
  assert.doesNotMatch(tvSrc, /\[data-strong\]/);
  assert.match(tvSrc, /pane\.querySelectorAll\(`\[data-v="\$\{vNum\}"\]`\)/);
});

test('updates.js uses Timotheos-Study-Bible URL, filters timotheos-macos, and checks daily builds on startup', () => {
  const updSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'updates.js'), 'utf8');
  assert.match(updSrc, /SalitaNgDiyos\/Timotheos-Study-Bible\/releases/);
  assert.match(updSrc, /isTimotheosMacOsRelease/);
  assert.match(updSrc, /await ask\(isTabletS\(\) \|\| isTimotheosXpc\(\) \|\| isTimotheosMacOs\(\) \|\| daily\(\)\)/);
});

test('Android api.ttsVoices returns an array so installed Piper voices show in language list', () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'tauri-shim', 'host.js'), 'utf8');
  const spSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'speech-ui.js'), 'utf8');
  assert.match(hostSrc, /api\.ttsVoices = async \(\) =>[\s\S]*?return Array\.isArray\(list\) \? list : \[\];/);
  assert.match(spSrc, /clearVoiceCache:\s*\(\)\s*=>\s*\{\s*linuxCache = null;\s*\}/);
});

test('TV presenter supports Library Books with topic headers and scroll-synced viewport content', () => {
  const tvSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'tv-present.js'), 'utf8');
  const slideSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'tv-slide.html'), 'utf8');
  const puiSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'pui.js'), 'utf8');
  assert.match(tvSrc, /function extractVisibleBookContent\(/);
  assert.match(tvSrc, /function onBookTopicChanged\(/);
  assert.match(tvSrc, /function onBookScrolled\(/);
  assert.match(slideSrc, /mode-book/);
  assert.match(puiSrc, /TimotheosTv\.onBookScrolled/);
  assert.match(puiSrc, /Word lookup \(Dictionary\)/);
  assert.match(puiSrc, /Find in Bible/);
  assert.match(puiSrc, /Copy to clipboard/);
});
