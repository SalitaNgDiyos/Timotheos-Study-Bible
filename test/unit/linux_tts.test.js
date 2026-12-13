/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { EventEmitter } = require('events');

const ROOT = path.resolve(__dirname, '../..');
const {
  createLinuxTts,
  PIPER_CATALOG,
  piperTarUrl,
  sanitizePiperConfig,
  parseSpdVoices,
  parseEspeakVoices,
  parseFliteVoices,
  describePiperModel,
  cleanSpeechText
} = require(path.join(ROOT, 'app/lib/linuxtts'));

let ok = 0;
function check(cond, msg) {
  assert(cond, msg);
  ok++;
  console.log('ok - ' + msg);
}

async function run() {
  // 1. parseSpdVoices + pruning huge espeak-ng variant lists
  {
    const lines = ['                     NAME                 LANGUAGE                  VARIANT'];
    lines.push('        English (America)                    en-US                     none');
    lines.push('English (America)+female1                    en-US                  female1');
    lines.push('  English (America)+male1                    en-US                    male1');
    lines.push('  English (America)+croak                    en-US                    croak');
    lines.push('                    Greek                       el                     none');
    for (let i = 0; i < 420; i++) {
      lines.push(`         TestLang+var${i}                       xx                   var${i}`);
    }
    const parsed = parseSpdVoices(lines.join('\n'));
    check(parsed.some(v => v.name === 'English (America)' && v.default === true && v.backend === 'spd-say'),
      'parseSpdVoices finds default en-US base voice');
    check(parsed.some(v => v.name === 'English (America)+female1') && parsed.some(v => v.name === 'Greek' && v.lang === 'el'),
      'parseSpdVoices keeps female1/male1 and non-variant language voices');
    check(!parsed.some(v => v.name === 'English (America)+croak'),
      'parseSpdVoices prunes bloat variants when list exceeds 400 voices');
  }

  // 2. parseEspeakVoices & parseFliteVoices
  {
    const esOut = [
      'Pty Language       Age/Gender VoiceName          File                 Other Languages',
      ' 5  en-us           --/M      english_us         gmw/en-US            (en 2)',
      ' 5  el              --/M      Greek              grc/el'
    ].join('\n');
    const es = parseEspeakVoices(esOut, 'espeak-ng');
    check(es.length === 2 && es[0].backend === 'espeak-ng' && es[0].rawVoice === 'gmw/en-US' && es[0].default,
      'parseEspeakVoices parses espeak-ng --voices table');
    const fl = parseFliteVoices('Voices available: kal awb slt\n');
    check(fl.length === 3 && fl[0].backend === 'flite' && fl[2].rawVoice === 'slt',
      'parseFliteVoices parses flite -lv output');
  }

  // 3. cleanSpeechText & buildCommand parameter mapping
  {
    check(cleanSpeechText('In\u0007 the   beginning\tGod') === 'In the beginning God',
      'cleanSpeechText strips control bytes and normalizes whitespace');

    const tts = createLinuxTts();
    const spdCmd = tts.buildCommand({
      text: '- test',
      voiceURI: 'linux:spdsay:English (America)',
      lang: 'en-US',
      rate: 1.5,
      pitch: 0.75,
      volume: 1.0
    }, '- test');
    check(spdCmd.cmd === 'spd-say' && spdCmd.args.includes('-w') && spdCmd.args.includes('--rate=50')
      && spdCmd.args.includes('--pitch=-25') && spdCmd.args.includes('--volume=100')
      && spdCmd.args.slice(-2)[0] === '--',
      'buildCommand maps Web Speech rate/pitch/volume (1.0 -> 100) and guards leading dash with --');

    const esCmd = tts.buildCommand({
      voiceURI: 'linux:espeak-ng:gmw/en-US',
      rate: 1.0,
      pitch: 1.2,
      volume: 0.8
    }, 'Hello world');
    check(esCmd.cmd === 'espeak-ng' && esCmd.args.includes('--stdin') && esCmd.stdinText === 'Hello world\n',
      'buildCommand builds espeak-ng stdin invocation');
  }

  // 4. Linux voices() exposes Piper natural voices + Speech Dispatcher (spd-say) voices, never raw espeak/flite
  {
    const probedCmds = [];
    const tts = createLinuxTts({
      platform: 'linux',
      execFile(cmd, args, opts, cb) {
        probedCmds.push(cmd);
        if (cmd === 'spd-say' && args[0] === '-L') {
          return cb(null, 'NAME LANGUAGE VARIANT\nRHVoice-Alan en-GB none\nPiper-Lessac en-US none\n');
        }
        cb(new Error('unexpected probe: ' + cmd));
      }
    });
    const list = await tts.voices(true);
    const speechUiSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/speech-ui.js'), 'utf8');
    check(probedCmds.length === 1 && probedCmds[0] === 'spd-say'
      && list.some(v => v.backend === 'spd-say' && v.name === 'RHVoice-Alan')
      && list.every(v => v.backend === 'piper' || v.backend === 'spd-say')
      && /if \(isLinuxHost\(\)\) return nativeList\.filter\(v => v && \(v\.backend === 'piper' \|\| v\.backend === 'spd-say'\)\)/.test(speechUiSrc),
      'Linux Read Aloud exposes Piper natural voices and Speech Dispatcher (spd-say) voices (no raw espeak/flite)');
  }

  // 5. Stop cancels spd-say cleanly before next speak starts
  {
    const events = [];
    const procs = [];
    const tts = createLinuxTts({
      platform: 'linux',
      execFile(cmd, args, opts, cb) {
        events.push([cmd, ...args]);
        if (args[0] === '-L') {
          return cb(null, 'NAME LANGUAGE VARIANT\nEnglish (America) en-US none\n');
        }
        if (args[0] === '-C') {
          setTimeout(() => { events.push('cancel-done'); cb(null, ''); }, 20);
          return;
        }
        cb(null, '');
      },
      spawn(cmd, args) {
        events.push(['spawn', cmd, args[args.length - 1]]);
        const p = new EventEmitter();
        p.stderr = new EventEmitter();
        p.stdin = { on() {}, end() {} };
        p.killed = false;
        p.kill = () => { p.killed = true; };
        procs.push(p);
        return p;
      }
    });
    await tts.voices(true);
    const p1 = tts.speak({ text: 'First verse', voiceURI: 'linux:spdsay:English (America)' });
    await new Promise(r => setTimeout(r, 5));
    await tts.stop();
    const res1 = await p1;
    const p2 = tts.speak({ text: 'Second verse', voiceURI: 'linux:spdsay:English (America)' });
    await new Promise(r => setTimeout(r, 5));
    procs[1].emit('close', 0);
    const res2 = await p2;
    const cancelIdx = events.indexOf('cancel-done');
    const secondSpawnIdx = events.findIndex(e => Array.isArray(e) && e[0] === 'spawn' && e[2] === 'Second verse');
    check(res1.canceled === true && res2.ok === true && cancelIdx >= 0 && cancelIdx < secondSpawnIdx,
      'stop() runs spd-say -C to completion before subsequent utterance spawns');
  }

  // 6. Piper neural TTS catalog, model naming, and buildCommand
  {
    check(Array.isArray(PIPER_CATALOG) && PIPER_CATALOG.length >= 25
      && PIPER_CATALOG.some(v => v.id === 'en_US-lessac-medium')
      && PIPER_CATALOG.some(v => v.id === 'en_US-ryan-high')
      && PIPER_CATALOG.some(v => v.id === 'en_GB-cori-high')
      && PIPER_CATALOG.some(v => v.id === 'el_GR-rapunzelina-medium')
      && PIPER_CATALOG.some(v => v.id === 'he_IL-saspeech-medium')
      && /piper_linux_x86_64\.tar\.gz$/.test(piperTarUrl('x64', 'linux'))
      && /piper_windows_amd64\.zip$/.test(piperTarUrl('x64', 'win32'))
      && /piper_macos_aarch64\.tar\.gz$/.test(piperTarUrl('arm64', 'darwin'))
      && /piper_macos_x64\.tar\.gz$/.test(piperTarUrl('x64', 'darwin')),
      'PIPER_CATALOG includes 29 curated natural voices (US/UK/Greek/Hebrew/international) and resolves official Linux, Windows, and macOS archives');
    const winCat = createLinuxTts({ platform: 'win32' }).piperCatalog();
    const macCat = createLinuxTts({ platform: 'darwin' }).piperCatalog();
    check(winCat.hasPlayer === true && macCat.hasPlayer === true,
      'piperCatalog reports audio playback available on Windows (PowerShell SoundPlayer) and macOS (afplay)');
    const dm = describePiperModel('/tmp/en_US-lessac-medium.onnx');
    check(dm.backend === 'piper' && dm.lang === 'en-US' && /Natural/i.test(dm.name) && dm.default === true,
      'describePiperModel marks curated Piper neural voices as Natural so voiceFor auto-selects them');
    const tts = createLinuxTts();
    const pCmd = tts.buildCommand({
      backend: 'piper',
      rawVoice: '/tmp/en_US-lessac-medium.onnx',
      rate: 1.25,
      volume: 0.8
    }, 'Hello');
    check(pCmd.backend === 'piper' && pCmd.lenScale === '0.80' && pCmd.modelPath === '/tmp/en_US-lessac-medium.onnx',
      'buildCommand computes Piper length-scale inverse of rate (1.25 -> 0.80)');

    // sanitizePiperConfig strips multi-codepoint phoneme_id_map keys that crash piper 1.2.0
    const os = require('os');
    const tmpModel = path.join(os.tmpdir(), 'timotheos-piper-test-' + Date.now() + '.onnx');
    const tmpJson = tmpModel + '.json';
    fs.writeFileSync(tmpJson, JSON.stringify({
      audio: { sample_rate: 22050 },
      phoneme_id_map: { 'a': [14], 'ɪ': [74], 'aɪ': [161], 'aʊ': [162], 'oʊ': [165] }
    }));
    const changed1 = sanitizePiperConfig(tmpModel);
    const cleaned = JSON.parse(fs.readFileSync(tmpJson, 'utf8'));
    const changed2 = sanitizePiperConfig(tmpModel);
    try { fs.unlinkSync(tmpJson); } catch {}
    check(changed1 === true && changed2 === false
      && cleaned.phoneme_id_map['a'] && cleaned.phoneme_id_map['ɪ']
      && !('aɪ' in cleaned.phoneme_id_map) && !('aʊ' in cleaned.phoneme_id_map) && !('oʊ' in cleaned.phoneme_id_map),
      'sanitizePiperConfig strips multi-codepoint diphthong keys while preserving single-codepoint phonemes');
  }

  // 7. Main, Preload, and Renderer wiring checks
  {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'app/main.js'), 'utf8');
    const preloadSrc = fs.readFileSync(path.join(ROOT, 'app/preload.js'), 'utf8');
    const speechSrc = fs.readFileSync(path.join(ROOT, 'app/renderer/speech-ui.js'), 'utf8');
    check(mainSrc.includes("appendSwitch('enable-speech-dispatcher')") && mainSrc.includes("handle('tts:speak'")
      && mainSrc.includes("handle('tts:piperCatalog'") && mainSrc.includes("ipcMain.handle('tts:installPiper'")
      && mainSrc.includes("require('./lib/linuxtts')"),
      'app/main.js enables Chromium speech-dispatcher and registers tts:* and Piper IPC handlers on Linux');
    check(preloadSrc.includes("ttsVoices:") && preloadSrc.includes("ttsSpeak:") && preloadSrc.includes("ttsInstallPiper:")
      && preloadSrc.includes("onTtsProgress:") && preloadSrc.includes("linuxTts:"),
      'app/preload.js exposes Linux TTS & Piper installer IPC methods');
    check(speechSrc.includes('isLinuxHost') && speechSrc.includes('cancelSpeech') && speechSrc.includes('api.ttsSpeak')
      && speechSrc.includes('compactVoices') && speechSrc.includes('ttsPiperInstall'),
      'app/renderer/speech-ui.js routes Linux speech through native host bridge and includes Piper natural voice downloader');
  }

  console.log(`linux_tts: ${ok} ok, 0 failed`);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
