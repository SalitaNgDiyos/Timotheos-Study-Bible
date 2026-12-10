/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

// Native Linux text-to-speech bridge for Electron: uses Speech Dispatcher (spd-say)
// when available and falls back to espeak-ng, espeak, or flite so Read Aloud works
// reliably without depending on Chromium's Linux speech-dispatcher sandbox glue.

const cp = require('child_process');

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

function createLinuxTts(deps = {}) {
  const execFileFn = deps.execFile || cp.execFile;
  const spawnFn = deps.spawn || cp.spawn;
  const nowFn = deps.now || (() => Date.now());

  let cachedVoices = null;
  let cachedAt = 0;
  let cachedBackend = null;
  let seq = 0;
  let active = null;
  let cancelPromise = null;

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

  async function voices(force = false) {
    const t = nowFn();
    if (!force && cachedVoices && cachedVoices.length && t - cachedAt < 15000) {
      return cachedVoices;
    }
    const probes = [
      ['spd-say', ['-L'], 5000, parseSpdVoices],
      ['espeak-ng', ['--voices'], 4000, s => parseEspeakVoices(s, 'espeak-ng')],
      ['espeak', ['--voices'], 4000, s => parseEspeakVoices(s, 'espeak')],
      ['flite', ['-lv'], 3000, parseFliteVoices]
    ];
    for (const [cmd, args, to, parse] of probes) {
      const out = await runProbe(cmd, args, to);
      if (out == null) continue;
      const list = parse(out);
      if (list.length) {
        cachedVoices = list;
        cachedBackend = cmd;
        cachedAt = nowFn();
        return list;
      }
    }
    cachedVoices = [];
    cachedBackend = null;
    cachedAt = nowFn();
    return [];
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

  async function speak(opts = {}) {
    const text = cleanSpeechText(opts.text);
    if (!text) return { ok: true };
    const mySeq = ++seq;
    if (active) {
      const prev = finishActive({ ok: true, canceled: true });
      if (prev) killProc(prev.proc);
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
    return new Promise(resolve => {
      let settled = false;
      let errBuf = '';
      const token = {
        seq: mySeq,
        backend: spec.backend,
        proc: null,
        canceled: false,
        settle(res) {
          if (settled) return;
          settled = true;
          resolve(res);
        }
      };
      active = token;

      let proc;
      try {
        proc = spawnFn(spec.cmd, spec.args, {
          stdio: [spec.stdinText != null ? 'pipe' : 'ignore', 'ignore', 'pipe']
        });
      } catch (err) {
        if (active === token) active = null;
        token.settle({ ok: false, error: err && err.message ? err.message : String(err) });
        return;
      }
      token.proc = proc;

      if (proc.stderr && typeof proc.stderr.on === 'function') {
        proc.stderr.on('data', chunk => {
          if (errBuf.length < 512) errBuf += String(chunk || '');
        });
      }
      proc.on('error', err => {
        if (active === token) active = null;
        if (token.canceled) return token.settle({ ok: true, canceled: true });
        token.settle({ ok: false, error: err && err.message ? err.message : String(err) });
      });
      proc.on('close', code => {
        if (active === token) active = null;
        if (token.canceled) return token.settle({ ok: true, canceled: true });
        token.settle({
          ok: code === 0,
          code,
          error: code === 0 ? '' : (errBuf.trim() || `${spec.cmd} exited with code ${code}`)
        });
      });

      if (spec.stdinText != null && proc.stdin) {
        try {
          proc.stdin.on('error', () => {});
          proc.stdin.end(spec.stdinText);
        } catch (_) {}
      }
    });
  }

  return {
    voices,
    speak,
    stop,
    buildCommand
  };
}

const defaultInstance = createLinuxTts();

module.exports = {
  ...defaultInstance,
  createLinuxTts,
  parseSpdVoices,
  parseEspeakVoices,
  parseFliteVoices,
  cleanSpeechText
};
