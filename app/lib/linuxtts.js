/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

// Native Linux text-to-speech bridge for Electron:
// 1. Piper neural ONNX voices (human-sounding, 100% offline once downloaded/installed)
// 2. Speech Dispatcher (spd-say), espeak-ng, espeak, and flite as automatic fallbacks
//    and for languages without an installed Piper model (e.g. Greek, Hebrew).

const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function loadNodeMod(name) {
  return typeof require === 'function' ? require(name) : null;
}

/** Piper 1.2.0 crashes if phoneme_id_map contains multi-codepoint keys (e.g. "aɪ" in en_US-amy / en_GB-alan).
 *  Strip any multi-codepoint entries in place so all Piper voices work cleanly. */
function sanitizePiperConfig(modelPath, fsMod = fs) {
  const jsonPath = String(modelPath || '').endsWith('.json') ? String(modelPath) : `${modelPath}.json`;
  try {
    if (!fsMod.existsSync(jsonPath)) return false;
    const raw = fsMod.readFileSync(jsonPath, 'utf8');
    const cfg = JSON.parse(raw);
    if (!cfg || !cfg.phoneme_id_map || typeof cfg.phoneme_id_map !== 'object') return false;
    let changed = false;
    for (const k of Object.keys(cfg.phoneme_id_map)) {
      if ([...k].length > 1) {
        delete cfg.phoneme_id_map[k];
        changed = true;
      }
    }
    if (changed) {
      const tmp = jsonPath + '.tmp';
      fsMod.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
      fsMod.renameSync(tmp, jsonPath);
    }
    return changed;
  } catch (_) {
    return false;
  }
}

const HF_PIPER_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
const piperEntry = (id, name, lang, sizeMB, rel, group) => ({
  id, name, lang, sizeMB, group,
  onnxUrl: `${HF_PIPER_BASE}${rel}.onnx`,
  jsonUrl: `${HF_PIPER_BASE}${rel}.onnx.json`
});

const PIPER_CATALOG = [
  // English (US)
  piperEntry('en_US-lessac-medium',     'English (US) – Lessac (Female, Natural)',         'en-US',  60, 'en/en_US/lessac/medium/en_US-lessac-medium',         'English (US)'),
  piperEntry('en_US-lessac-high',       'English (US) – Lessac (Female, High Quality)',    'en-US', 109, 'en/en_US/lessac/high/en_US-lessac-high',             'English (US)'),
  piperEntry('en_US-ryan-medium',       'English (US) – Ryan (Male, Natural)',             'en-US',  60, 'en/en_US/ryan/medium/en_US-ryan-medium',             'English (US)'),
  piperEntry('en_US-ryan-high',         'English (US) – Ryan (Male, High Quality)',        'en-US', 115, 'en/en_US/ryan/high/en_US-ryan-high',                 'English (US)'),
  piperEntry('en_US-amy-medium',        'English (US) – Amy (Female, Natural)',            'en-US',  60, 'en/en_US/amy/medium/en_US-amy-medium',               'English (US)'),
  piperEntry('en_US-joe-medium',        'English (US) – Joe (Male, Natural)',              'en-US',  60, 'en/en_US/joe/medium/en_US-joe-medium',               'English (US)'),
  piperEntry('en_US-john-medium',       'English (US) – John (Male, Natural)',             'en-US',  61, 'en/en_US/john/medium/en_US-john-medium',             'English (US)'),
  piperEntry('en_US-bryce-medium',      'English (US) – Bryce (Male, Natural)',            'en-US',  61, 'en/en_US/bryce/medium/en_US-bryce-medium',           'English (US)'),
  piperEntry('en_US-kristin-medium',    'English (US) – Kristin (Female, Natural)',        'en-US',  61, 'en/en_US/kristin/medium/en_US-kristin-medium',       'English (US)'),
  piperEntry('en_US-kathleen-medium',   'English (US) – Kathleen (Female, Natural)',       'en-US',  60, 'en/en_US/kathleen/medium/en_US-kathleen-medium',     'English (US)'),
  piperEntry('en_US-hfc_male-medium',   'English (US) – HFC Male (Natural)',               'en-US',  60, 'en/en_US/hfc_male/medium/en_US-hfc_male-medium',     'English (US)'),
  piperEntry('en_US-hfc_female-medium', 'English (US) – HFC Female (Natural)',             'en-US',  60, 'en/en_US/hfc_female/medium/en_US-hfc_female-medium', 'English (US)'),
  // English (UK)
  piperEntry('en_GB-alan-medium',                'English (UK) – Alan (Male, Natural)',             'en-GB',  60, 'en/en_GB/alan/medium/en_GB-alan-medium',                                   'English (UK)'),
  piperEntry('en_GB-cori-medium',                'English (UK) – Cori (Female, Natural)',           'en-GB',  60, 'en/en_GB/cori/medium/en_GB-cori-medium',                                   'English (UK)'),
  piperEntry('en_GB-cori-high',                  'English (UK) – Cori (Female, High Quality)',      'en-GB', 109, 'en/en_GB/cori/high/en_GB-cori-high',                                       'English (UK)'),
  piperEntry('en_GB-alba-medium',                'English (UK) – Alba (Scottish Female, Natural)',  'en-GB',  60, 'en/en_GB/alba/medium/en_GB-alba-medium',                                   'English (UK)'),
  piperEntry('en_GB-jenny_dioco-medium',         'English (UK) – Jenny Dioco (Female, Natural)',    'en-GB',  60, 'en/en_GB/jenny_dioco/medium/en_GB-jenny_dioco-medium',                     'English (UK)'),
  piperEntry('en_GB-northern_english_male-medium','English (UK) – Northern Male (Natural)',         'en-GB',  60, 'en/en_GB/northern_english_male/medium/en_GB-northern_english_male-medium', 'English (UK)'),
  // Greek & Hebrew
  piperEntry('el_GR-rapunzelina-medium', 'Greek – Rapunzelina (Natural)',                  'el-GR',  60, 'el/el_GR/rapunzelina/medium/el_GR-rapunzelina-medium', 'Greek & Hebrew'),
  piperEntry('el_GR-joy-medium',         'Greek – Joy (Natural)',                          'el-GR',  61, 'el/el_GR/joy/medium/el_GR-joy-medium',                 'Greek & Hebrew'),
  piperEntry('he_IL-saspeech-medium',    'Hebrew – SASpeech (Natural)',                    'he-IL',  60, 'he/he_IL/saspeech/medium/he_IL-saspeech-medium',       'Greek & Hebrew'),
  // Other languages
  piperEntry('es_ES-davefx-medium',      'Spanish (Spain) – DaveFX (Male, Natural)',       'es-ES',  60, 'es/es_ES/davefx/medium/es_ES-davefx-medium',           'Other languages'),
  piperEntry('es_MX-claude-high',        'Spanish (Mexico) – Claude (High Quality)',       'es-MX',  60, 'es/es_MX/claude/high/es_MX-claude-high',               'Other languages'),
  piperEntry('fr_FR-siwis-medium',       'French – Siwis (Female, Natural)',               'fr-FR',  60, 'fr/fr_FR/siwis/medium/fr_FR-siwis-medium',             'Other languages'),
  piperEntry('de_DE-thorsten-medium',    'German – Thorsten (Male, Natural)',              'de-DE',  60, 'de/de_DE/thorsten/medium/de_DE-thorsten-medium',       'Other languages'),
  piperEntry('pt_BR-faber-medium',       'Portuguese (Brazil) – Faber (Male, Natural)',    'pt-BR',  60, 'pt/pt_BR/faber/medium/pt_BR-faber-medium',             'Other languages'),
  piperEntry('it_IT-paola-medium',       'Italian – Paola (Female, Natural)',              'it-IT',  60, 'it/it_IT/paola/medium/it_IT-paola-medium',             'Other languages'),
  piperEntry('zh_CN-huayan-medium',      'Chinese – Huayan (Female, Natural)',             'zh-CN',  60, 'zh/zh_CN/huayan/medium/zh_CN-huayan-medium',           'Other languages'),
  piperEntry('id_ID-news_tts-medium',    'Indonesian – News (Natural)',                    'id-ID',  60, 'id/id_ID/news_tts/medium/id_ID-news_tts-medium',       'Other languages')
];

function piperTarUrl(arch = process.arch, platform = process.platform) {
  if (platform === 'win32') return 'https://github.com/rhasspy/piper/releases/latest/download/piper_windows_amd64.zip';
  if (platform === 'darwin') {
    if (arch === 'arm64') return 'https://github.com/rhasspy/piper/releases/latest/download/piper_macos_aarch64.tar.gz';
    return 'https://github.com/rhasspy/piper/releases/latest/download/piper_macos_x64.tar.gz';
  }
  if (arch === 'arm64') return 'https://github.com/rhasspy/piper/releases/latest/download/piper_linux_aarch64.tar.gz';
  return 'https://github.com/rhasspy/piper/releases/latest/download/piper_linux_x86_64.tar.gz';
}

function clamp(n, lo, hi, fallback) {
  const x = Number(n);
  if (!Number.isFinite(x)) return fallback;
  return Math.max(lo, Math.min(hi, x));
}

function cleanSpeechText(text) {
  return String(text || '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSpdVoices(stdout) {
  const raw = [];
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^NAME\s+LANGUAGE\s+VARIANT$/i.test(trimmed)) continue;
    const m = /^(.+?)\s+(\S+)\s+(\S+)$/.exec(trimmed);
    if (!m) continue;
    raw.push({ name: m[1].trim(), lang: m[2].trim(), variant: m[3].trim() });
  }
  const slim = raw.length > 400
    ? raw.filter(v => v.variant === 'none' || !v.name.includes('+') || v.variant === 'female1' || v.variant === 'male1')
    : raw;
  const list = slim.length ? slim : raw.slice(0, 300);
  return list.map(v => ({
    voiceURI: `linux:spdsay:${v.name}`,
    name: v.name,
    lang: v.lang,
    localService: true,
    default: v.lang === 'en-US' && v.variant === 'none',
    backend: 'spd-say',
    rawVoice: v.name
  }));
}

function parseEspeakVoices(stdout, cmd = 'espeak-ng') {
  const out = [];
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^Pty\s+Language\b/i.test(trimmed)) continue;
    const cols = trimmed.split(/\s+/);
    if (cols.length < 5) continue;
    const lang = cols[1];
    const label = cols[3].replace(/_/g, ' ');
    const file = cols[4];
    out.push({
      voiceURI: `linux:${cmd}:${file}`,
      name: `${label} (${lang})`,
      lang,
      localService: true,
      default: /^en(-us)?$/i.test(lang) && !out.some(v => v.default),
      backend: cmd,
      rawVoice: file
    });
  }
  return out;
}

function parseFliteVoices(stdout) {
  const m = /Voices available:\s*(.+)/i.exec(String(stdout || ''));
  if (!m) return [];
  return m[1].trim().split(/\s+/).filter(Boolean).map((v, idx) => ({
    voiceURI: `linux:flite:${v}`,
    name: `Flite ${v}`,
    lang: 'en-US',
    localService: true,
    default: idx === 0,
    backend: 'flite',
    rawVoice: v
  }));
}

function describePiperModel(filePath) {
  const base = path.basename(filePath, '.onnx');
  const cat = PIPER_CATALOG.find(x => x.id === base);
  if (cat) {
    return {
      voiceURI: `linux:piper:${base}`,
      name: cat.name,
      lang: cat.lang,
      localService: true,
      default: base === 'en_US-lessac-medium',
      backend: 'piper',
      rawVoice: filePath
    };
  }
  const m = /^([a-z]{2,3})(?:_([A-Z]{2}))?-([^-]+)(?:-(.+))?$/.exec(base);
  const lang = m ? (m[2] ? `${m[1]}-${m[2]}` : m[1]) : 'en-US';
  const speaker = m ? m[3].replace(/_/g, ' ') : base;
  const nice = speaker.charAt(0).toUpperCase() + speaker.slice(1);
  return {
    voiceURI: `linux:piper:${base}`,
    name: `${nice} (${lang}, Natural)`,
    lang,
    localService: true,
    default: false,
    backend: 'piper',
    rawVoice: filePath
  };
}

function scaleWavVolumeInPlace(wavPath, volume) {
  if (volume >= 0.99) return;
  try {
    const buf = fs.readFileSync(wavPath);
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return;
    const bits = buf.readUInt16LE(34);
    if (bits !== 16) return;
    let off = 12;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4);
      const sz = buf.readUInt32LE(off + 4);
      if (id === 'data') {
        const start = off + 8;
        const end = Math.min(buf.length, start + sz);
        for (let p = start; p + 1 < end; p += 2) {
          const s = Math.max(-32768, Math.min(32767, Math.round(buf.readInt16LE(p) * volume)));
          buf.writeInt16LE(s, p);
        }
        fs.writeFileSync(wavPath, buf);
        return;
      }
      off += 8 + sz + (sz & 1);
    }
  } catch (_) {}
}

function createLinuxTts(deps = {}) {
  const execFileFn = deps.execFile || cp.execFile;
  const spawnFn = deps.spawn || cp.spawn;
  const nowFn = deps.now || (() => Date.now());
  const fsMod = deps.fs || fs;
  const platform = deps.platform || process.platform;
  const arch = deps.arch || process.arch;

  let dataDir = deps.dataDir || path.join(os.homedir(), '.local', 'share', 'timotheos', 'voices');
  let cachedVoices = null;
  let cachedAt = 0;
  let cachedBackend = null;
  let cachedPlayer = undefined;
  let seq = 0;
  let active = null;
  let cancelPromise = null;

  function setDataDir(dir) {
    if (dir && typeof dir === 'string') {
      dataDir = dir;
      cachedVoices = null;
      cachedAt = 0;
    }
  }

  function runProbe(cmd, args, timeout) {
    return new Promise(resolve => {
      try {
        execFileFn(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
          resolve(err ? null : String(stdout || ''));
        });
      } catch (_) {
        resolve(null);
      }
    });
  }

  function isExecFile(p) {
    try {
      if (platform !== 'win32') fsMod.accessSync(p, fs.constants.X_OK);
      return fsMod.statSync(p).isFile();
    } catch (_) {
      return false;
    }
  }

  function findInPath(cmd) {
    const dirs = String(process.env.PATH || (platform === 'win32' ? '' : '/usr/local/bin:/usr/bin:/bin')).split(path.delimiter);
    for (const d of dirs) {
      if (!d) continue;
      const p = path.join(d, cmd);
      if (isExecFile(p)) return p;
    }
    return null;
  }

  function findPiperBinary() {
    const binName = platform === 'win32' ? 'piper.exe' : 'piper';
    const localCandidates = [
      path.join(dataDir, 'piper', 'piper', binName),
      path.join(dataDir, 'piper', binName),
      path.join(dataDir, 'piper', 'bin', binName)
    ];
    for (const p of localCandidates) {
      if (isExecFile(p)) return p;
    }
    return findInPath(binName) || (platform === 'win32' ? null : findInPath('piper-tts'));
  }

  function findAudioPlayer() {
    if (cachedPlayer !== undefined) return cachedPlayer;
    if (platform === 'win32') { cachedPlayer = 'powershell'; return cachedPlayer; }
    if (platform === 'darwin') { cachedPlayer = findInPath('afplay') || 'afplay'; return cachedPlayer; }
    for (const cmd of ['pw-play', 'paplay', 'aplay']) {
      if (findInPath(cmd)) {
        cachedPlayer = cmd;
        return cmd;
      }
    }
    cachedPlayer = null;
    return null;
  }

  function findPiperVoices() {
    if (!findPiperBinary() || !findAudioPlayer()) return [];
    const dirs = [
      path.join(dataDir, 'piper', 'models'),
      path.join(dataDir, 'piper'),
      path.join(os.homedir(), '.local', 'share', 'piper-voices'),
      '/usr/share/piper-voices'
    ];
    const seen = new Set();
    const out = [];
    for (const d of dirs) {
      let entries;
      try { entries = fsMod.readdirSync(d); } catch (_) { continue; }
      for (const f of entries) {
        if (!f.endsWith('.onnx')) continue;
        const full = path.join(d, f);
        const key = path.basename(f, '.onnx');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(describePiperModel(full));
      }
    }
    return out;
  }

  function piperCatalog() {
    const installedIds = new Set(findPiperVoices().map(v => v.voiceURI.replace(/^linux:piper:/, '')));
    return {
      hasEngine: !!findPiperBinary(),
      hasPlayer: !!findAudioPlayer(),
      voices: PIPER_CATALOG.map(v => ({ ...v, installed: installedIds.has(v.id) }))
    };
  }

  async function voices(force = false) {
    const t = nowFn();
    if (!force && cachedVoices && cachedVoices.length && t - cachedAt < 15000) {
      return cachedVoices;
    }
    const piperList = findPiperVoices();
    let spdList = [];
    if (platform === 'linux') {
      const rawSpd = await runProbe('spd-say', ['-L'], 5000);
      if (rawSpd) spdList = parseSpdVoices(rawSpd);
    }
    const combined = [...piperList, ...spdList];
    cachedVoices = combined;
    cachedBackend = piperList.length ? 'piper' : (spdList.length ? 'spd-say' : null);
    cachedAt = nowFn();
    return combined;
  }

  function killProc(proc) {
    if (!proc) return;
    try { proc.kill('SIGTERM'); } catch (_) {}
    const killTimer = setTimeout(() => {
      try { if (!proc.killed) proc.kill('SIGKILL'); } catch (_) {}
    }, 150);
    if (typeof killTimer.unref === 'function') killTimer.unref();
  }

  function finishActive(result) {
    const cur = active;
    active = null;
    if (!cur) return null;
    cur.canceled = !!(result && result.canceled);
    cur.settle(result);
    return cur;
  }

  async function stop() {
    seq++;
    const cur = finishActive({ ok: true, canceled: true });
    if (!cur) {
      if (cancelPromise) await cancelPromise;
      return true;
    }
    killProc(cur.proc);
    if (cur.tmpWav) {
      try { fsMod.unlinkSync(cur.tmpWav); } catch (_) {}
    }
    if (cur.backend === 'spd-say') {
      const p = new Promise(resolve => {
        try {
          execFileFn('spd-say', ['-C'], { timeout: 1500 }, () => resolve());
        } catch (_) {
          resolve();
        }
      });
      cancelPromise = p;
      await p;
      if (cancelPromise === p) cancelPromise = null;
    }
    return true;
  }

  function buildCommand(opts, text) {
    const rate = clamp(opts.rate, 0.5, 2.0, 1.0);
    const pitch = clamp(opts.pitch, 0.5, 2.0, 1.0);
    const volume = clamp(opts.volume, 0.0, 1.0, 1.0);
    let backend = opts.backend || '';
    let rawVoice = opts.rawVoice || '';
    if ((!backend || !rawVoice) && typeof opts.voiceURI === 'string') {
      const m = /^linux:([^:]+):(.*)$/.exec(opts.voiceURI);
      if (m) {
        if (!backend) backend = m[1] === 'spdsay' ? 'spd-say' : m[1];
        if (!rawVoice) rawVoice = m[2];
      }
    }
    if (!backend) backend = cachedBackend || 'spd-say';
    const lang = String(opts.lang || '').trim();

    if (backend === 'piper') {
      let modelPath = rawVoice;
      if (modelPath && !modelPath.endsWith('.onnx')) {
        const hit = findPiperVoices().find(v => v.voiceURI === `linux:piper:${modelPath}`);
        if (hit) modelPath = hit.rawVoice;
      }
      const lenScale = clamp(1 / rate, 0.5, 2.0, 1.0).toFixed(2);
      return { backend: 'piper', modelPath, lenScale, volume, text };
    }

    if (backend === 'espeak-ng' || backend === 'espeak') {
      const wpm = Math.max(80, Math.min(450, Math.round(175 * rate)));
      const ep = Math.max(0, Math.min(99, Math.round(50 * pitch)));
      const amp = Math.max(0, Math.min(200, Math.round(100 * volume)));
      const args = ['-s', String(wpm), '-p', String(ep), '-a', String(amp)];
      if (rawVoice) args.push('-v', rawVoice);
      else if (lang) args.push('-v', lang);
      args.push('--stdin');
      return { backend, cmd: backend, args, stdinText: text + '\n' };
    }

    if (backend === 'flite') {
      const args = [];
      if (rawVoice) args.push('-voice', rawVoice);
      args.push('-t', text);
      return { backend, cmd: 'flite', args, stdinText: null };
    }

    const r = Math.max(-100, Math.min(100, Math.round((rate - 1) * 100)));
    const p = Math.max(-100, Math.min(100, Math.round((pitch - 1) * 100)));
    const v = Math.max(-100, Math.min(100, Math.round(-100 + volume * 200)));
    const args = ['-w', '-N', 'timotheos', '-n', 'tts', `--rate=${r}`, `--pitch=${p}`, `--volume=${v}`];
    if (rawVoice) args.push('-y', rawVoice);
    else if (lang) args.push('-l', lang);
    args.push('--', text);
    return { backend: 'spd-say', cmd: 'spd-say', args, stdinText: null };
  }

  function runChild(cmd, args, opts, token) {
    return new Promise(resolve => {
      let errBuf = '';
      let proc;
      try {
        proc = spawnFn(cmd, args, opts);
      } catch (err) {
        return resolve({ ok: false, error: err && err.message ? err.message : String(err) });
      }
      token.proc = proc;
      if (proc.stderr && typeof proc.stderr.on === 'function') {
        proc.stderr.on('data', chunk => {
          if (errBuf.length < 512) errBuf += String(chunk || '');
        });
      }
      proc.on('error', err => {
        if (token.canceled) return resolve({ ok: true, canceled: true });
        resolve({ ok: false, error: err && err.message ? err.message : String(err) });
      });
      proc.on('close', code => {
        if (token.canceled) return resolve({ ok: true, canceled: true });
        resolve({
          ok: code === 0,
          code,
          error: code === 0 ? '' : (errBuf.trim() || `${cmd} exited with code ${code}`)
        });
      });
      if (opts.stdinText != null && proc.stdin) {
        try {
          proc.stdin.on('error', () => {});
          proc.stdin.end(opts.stdinText);
        } catch (_) {}
      }
    });
  }

  async function speak(opts = {}) {
    const text = cleanSpeechText(opts.text);
    if (!text) return { ok: true };
    const mySeq = ++seq;
    if (active) {
      const prev = finishActive({ ok: true, canceled: true });
      if (prev) {
        killProc(prev.proc);
        if (prev.tmpWav) { try { fsMod.unlinkSync(prev.tmpWav); } catch (_) {} }
      }
      if (prev && prev.backend === 'spd-say') {
        const p = new Promise(resolve => {
          try {
            execFileFn('spd-say', ['-C'], { timeout: 1500 }, () => resolve());
          } catch (_) {
            resolve();
          }
        });
        cancelPromise = p;
      }
    }
    if (cancelPromise) {
      await cancelPromise;
      cancelPromise = null;
    }
    if (mySeq !== seq) return { ok: true, canceled: true };
    if (!opts.backend && !cachedBackend) await voices();
    if (mySeq !== seq) return { ok: true, canceled: true };

    const spec = buildCommand(opts, text);
    if (spec.backend === 'piper') {
      const piperBin = findPiperBinary();
      const player = findAudioPlayer();
      if (!piperBin || !player || !spec.modelPath) {
        return { ok: false, error: 'Piper neural voice engine or audio player is not available' };
      }
      const wavPath = path.join(os.tmpdir(), `timotheos-tts-${process.pid}-${mySeq}.wav`);
      return new Promise(resolve => {
        let settled = false;
        const token = {
          seq: mySeq,
          backend: 'piper',
          proc: null,
          tmpWav: wavPath,
          canceled: false,
          settle(res) {
            if (settled) return;
            settled = true;
            try { fsMod.unlinkSync(wavPath); } catch (_) {}
            if (active === token) active = null;
            resolve(res);
          }
        };
        active = token;
        const piperDir = path.dirname(piperBin);
        sanitizePiperConfig(spec.modelPath, fsMod);
        const env = Object.assign({}, process.env);
        if (platform === 'win32') {
          env.PATH = process.env.PATH ? `${piperDir}${path.delimiter}${process.env.PATH}` : piperDir;
        } else if (platform === 'darwin') {
          env.DYLD_LIBRARY_PATH = process.env.DYLD_LIBRARY_PATH ? `${piperDir}:${process.env.DYLD_LIBRARY_PATH}` : piperDir;
        } else {
          env.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH ? `${piperDir}:${process.env.LD_LIBRARY_PATH}` : piperDir;
        }
        (async () => {
          const synth = await runChild(piperBin, ['--model', spec.modelPath, '--length-scale', spec.lenScale, '--output_file', wavPath], {
            stdio: ['pipe', 'ignore', 'pipe'],
            env,
            cwd: piperDir,
            windowsHide: true,
            stdinText: spec.text + '\n'
          }, token);
          if (token.canceled || mySeq !== seq) return token.settle({ ok: true, canceled: true });
          if (!synth.ok) return token.settle(synth);
          if (spec.volume < 0.99) scaleWavVolumeInPlace(wavPath, spec.volume);
          let play;
          if (platform === 'win32') {
            const psWav = wavPath.replace(/'/g, "''");
            play = await runChild('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `$p = New-Object System.Media.SoundPlayer '${psWav}'; $p.PlaySync()`], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }, token);
          } else {
            play = await runChild(player, [wavPath], { stdio: ['ignore', 'ignore', 'pipe'] }, token);
          }
          token.settle(play);
        })();
      });
    }

    return new Promise(resolve => {
      let settled = false;
      const token = {
        seq: mySeq,
        backend: spec.backend,
        proc: null,
        canceled: false,
        settle(res) {
          if (settled) return;
          settled = true;
          if (active === token) active = null;
          resolve(res);
        }
      };
      active = token;
      runChild(spec.cmd, spec.args, {
        stdio: [spec.stdinText != null ? 'pipe' : 'ignore', 'ignore', 'pipe'],
        stdinText: spec.stdinText
      }, token).then(res => token.settle(res));
    });
  }

  function downloadFile(url, destPath, onProg, hops = 0) {
    if (hops > 8) return Promise.reject(new Error('Too many redirects'));
    return new Promise((resolve, reject) => {
      const mod = loadNodeMod(url.startsWith('http://') ? 'http' : 'https');
      if (!mod) return reject(new Error('HTTP client unavailable'));
      const req = mod.get(url, { headers: { 'User-Agent': 'Timotheos/Linux-TTS' } }, res => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, url).toString();
          return downloadFile(next, destPath, onProg, hops + 1).then(resolve, reject);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode} while downloading`));
        }
        const total = Number(res.headers['content-length']) || 0;
        let got = 0;
        const tmp = destPath + '.part';
        fsMod.mkdirSync(path.dirname(destPath), { recursive: true });
        const ws = fsMod.createWriteStream(tmp);
        res.on('data', chunk => {
          got += chunk.length;
          if (onProg && total > 0) onProg(Math.min(100, Math.round((got / total) * 100)), got, total);
        });
        ws.on('finish', () => {
          ws.close(() => {
            try {
              fsMod.renameSync(tmp, destPath);
              resolve(destPath);
            } catch (e) { reject(e); }
          });
        });
        const fail = err => {
          try { ws.destroy(); } catch (_) {}
          try { fsMod.unlinkSync(tmp); } catch (_) {}
          reject(err);
        };
        res.on('error', fail);
        ws.on('error', fail);
        res.pipe(ws);
      });
      req.on('error', reject);
      req.setTimeout(60000, () => req.destroy(new Error('Download timed out')));
    });
  }

  async function installPiperVoice(voiceId = 'en_US-lessac-medium', onProgress = null) {
    const item = PIPER_CATALOG.find(v => v.id === voiceId) || PIPER_CATALOG[0];
    if (!findAudioPlayer()) {
      return { ok: false, error: 'No Linux audio player found (pw-play, paplay, or aplay required).' };
    }
    const piperRoot = path.join(dataDir, 'piper');
    const modelsDir = path.join(piperRoot, 'models');
    fsMod.mkdirSync(modelsDir, { recursive: true });
    const emit = (stage, pct, text) => { if (typeof onProgress === 'function') try { onProgress({ stage, pct, text }); } catch (_) {} };

    try {
      if (!findPiperBinary()) {
        const archiveUrl = piperTarUrl(arch, platform);
        const isZip = archiveUrl.endsWith('.zip');
        const arcPath = path.join(piperRoot, isZip ? 'piper.zip' : 'piper.tar.gz');
        emit('engine', 0, 'Downloading Piper natural speech engine…');
        await downloadFile(archiveUrl, arcPath, pct => emit('engine', pct, `Downloading Piper engine… ${pct}%`));
        emit('extract', 100, 'Extracting Piper engine…');
        await new Promise((resolve, reject) => {
          if (isZip) {
            const psA = arcPath.replace(/'/g, "''");
            const psD = piperRoot.replace(/'/g, "''");
            execFileFn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Expand-Archive -LiteralPath '${psA}' -DestinationPath '${psD}' -Force`], { timeout: 90000, windowsHide: true }, err => (err ? reject(err) : resolve()));
          } else {
            execFileFn('tar', ['-xzf', arcPath, '-C', piperRoot], { timeout: 60000 }, err => (err ? reject(err) : resolve()));
          }
        });
        try { fsMod.unlinkSync(arcPath); } catch (_) {}
        const bin = findPiperBinary();
        if (bin && platform !== 'win32') { try { fsMod.chmodSync(bin, 0o755); } catch (_) {} }
        if (!findPiperBinary()) return { ok: false, error: 'Piper binary was not found after extraction.' };
      }

      const onnxDest = path.join(modelsDir, item.id + '.onnx');
      const jsonDest = path.join(modelsDir, item.id + '.onnx.json');
      if (!fsMod.existsSync(jsonDest)) {
        emit('config', 0, `Downloading ${item.name} config…`);
        await downloadFile(item.jsonUrl, jsonDest);
      }
      sanitizePiperConfig(jsonDest, fsMod);
      if (!fsMod.existsSync(onnxDest)) {
        emit('model', 0, `Downloading ${item.name} (~${item.sizeMB} MB)…`);
        await downloadFile(item.onnxUrl, onnxDest, pct => emit('model', pct, `Downloading ${item.name}… ${pct}%`));
      }
      cachedVoices = null;
      cachedAt = 0;
      const list = await voices(true);
      const installed = list.find(v => v.voiceURI === `linux:piper:${item.id}`) || describePiperModel(onnxDest);
      emit('done', 100, `${item.name} is ready.`);
      return { ok: true, voice: installed };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  async function synthesizeWav(opts = {}) {
    const text = cleanSpeechText(opts.text);
    if (!text) return { ok: false, error: 'Empty text' };
    if (!opts.backend && !cachedBackend) await voices();
    const spec = buildCommand(opts, text);
    if (spec.backend !== 'piper') {
      return { ok: false, error: 'No Piper voice installed for TV audio streaming' };
    }
    const piperBin = findPiperBinary();
    if (!piperBin || !spec.modelPath) {
      return { ok: false, error: 'Piper neural voice engine is not available' };
    }
    const wavPath = path.join(os.tmpdir(), `timotheos-tv-tts-${process.pid}-${Date.now()}-${++seq}.wav`);
    const piperDir = path.dirname(piperBin);
    sanitizePiperConfig(spec.modelPath, fsMod);
    const env = Object.assign({}, process.env);
    if (platform === 'win32') env.PATH = process.env.PATH ? `${piperDir}${path.delimiter}${process.env.PATH}` : piperDir;
    else if (platform === 'darwin') env.DYLD_LIBRARY_PATH = process.env.DYLD_LIBRARY_PATH ? `${piperDir}:${process.env.DYLD_LIBRARY_PATH}` : piperDir;
    else env.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH ? `${piperDir}:${process.env.LD_LIBRARY_PATH}` : piperDir;
    const token = { proc: null, canceled: false };
    const synth = await runChild(piperBin, ['--model', spec.modelPath, '--length-scale', spec.lenScale, '--output_file', wavPath], {
      stdio: ['pipe', 'ignore', 'pipe'],
      env,
      cwd: piperDir,
      windowsHide: true,
      stdinText: spec.text + '\n'
    }, token);
    if (!synth.ok) {
      try { fsMod.unlinkSync(wavPath); } catch (_) {}
      return synth;
    }
    if (spec.volume < 0.99) scaleWavVolumeInPlace(wavPath, spec.volume);
    return { ok: true, path: wavPath };
  }

  return {
    setDataDir,
    voices,
    speak,
    synthesizeWav,
    stop,
    buildCommand,
    piperCatalog,
    installPiperVoice
  };
}

const defaultInstance = createLinuxTts();

module.exports = {
  ...defaultInstance,
  createLinuxTts,
  PIPER_CATALOG,
  piperTarUrl,
  parseSpdVoices,
  parseEspeakVoices,
  parseFliteVoices,
  describePiperModel,
  sanitizePiperConfig,
  scaleWavVolumeInPlace,
  cleanSpeechText
};
