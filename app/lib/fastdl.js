/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';

// Fast file downloader for Electron main process: uses parallel HTTP Range
// connections (4-6 streams) when the server supports 206 Partial Content and
// the file is >= 2 MB, with a 1 MB buffered single-stream fallback otherwise.

let fs;
try { fs = (process.versions && process.versions.electron) ? require('original-fs') : require('fs'); } catch (_) { fs = require('fs'); }

function parseContentRangeTotal(hdr) {
  const m = /bytes\s+\d+-\d+\/(\d+)/i.exec(String(hdr || ''));
  return m ? Number(m[1]) : 0;
}

function planRanges(total, maxChunks = 6, minChunkBytes = 2 * 1024 * 1024) {
  if (!total || total < minChunkBytes * 2) return null;
  const count = Math.max(2, Math.min(maxChunks, Math.floor(total / minChunkBytes)));
  const size = Math.ceil(total / count);
  const ranges = [];
  for (let i = 0; i < count; i++) {
    const start = i * size;
    if (start >= total) break;
    const end = Math.min(total - 1, start + size - 1);
    ranges.push({ start, end });
  }
  return ranges.length > 1 ? ranges : null;
}

async function downloadFile(url, dest, opts = {}) {
  const fetchFn = opts.fetch || globalThis.fetch;
  const headers = Object.assign({}, opts.headers || {});
  const signal = opts.signal;
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  const maxChunks = opts.concurrency || 6;

  let lastEmit = 0;
  const emit = (done, total, force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (force || now - lastEmit >= 120) {
      lastEmit = now;
      onProgress(done, total);
    }
  };

  // Probe Range support + resolve final CDN redirect URL in one tiny request
  let probe = null;
  try {
    probe = await fetchFn(url, {
      method: 'GET',
      headers: Object.assign({}, headers, { Range: 'bytes=0-0' }),
      redirect: 'follow',
      signal
    });
  } catch (err) {
    if (signal && signal.aborted) throw err;
    probe = null;
  }

  if (probe && probe.status === 206) {
    const total = parseContentRangeTotal(probe.headers.get('content-range'));
    const finalUrl = probe.url || url;
    try { if (probe.body && probe.body.cancel) await probe.body.cancel(); } catch (_) {}
    const ranges = planRanges(total, maxChunks, opts.minChunkBytes);
    if (ranges) {
      const fh = await fs.promises.open(dest, 'w');
      let done = 0;
      const workerAc = new AbortController();
      const onOuterAbort = () => workerAc.abort();
      if (signal) {
        if (signal.aborted) { await fh.close().catch(() => {}); throw Object.assign(new Error('Aborted'), { name: 'AbortError' }); }
        signal.addEventListener('abort', onOuterAbort, { once: true });
      }
      try {
        await fh.truncate(total);
        await Promise.all(ranges.map(async ({ start, end }) => {
          const r = await fetchFn(finalUrl, {
            method: 'GET',
            headers: Object.assign({}, headers, { Range: `bytes=${start}-${end}` }),
            redirect: 'follow',
            signal: workerAc.signal
          });
          if (r.status !== 206 && r.status !== 200) throw new Error(`HTTP error ${r.status}`);
          let pos = start;
          const reader = r.body.getReader();
          while (true) {
            const { value, done: ended } = await reader.read();
            if (ended) break;
            if (!value || !value.byteLength) continue;
            const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
            const limit = Math.min(buf.length, end - pos + 1);
            if (limit > 0) {
              await fh.write(buf, 0, limit, pos);
              pos += limit;
              done += limit;
              emit(done, total);
            }
          }
        }));
        emit(done, total, true);
        return { dest, done, total, parallel: true, streams: ranges.length };
      } catch (err) {
        workerAc.abort();
        throw err;
      } finally {
        if (signal) signal.removeEventListener('abort', onOuterAbort);
        await fh.close().catch(() => {});
      }
    }
  } else if (probe && probe.ok && probe.status === 200) {
    // Server ignored Range and already sent the full body — stream it directly with 1 MB buffer
    const total = Number(probe.headers.get('content-length')) || 0;
    return await streamToFile(probe, dest, total, emit);
  } else if (probe) {
    try { if (probe.body && probe.body.cancel) await probe.body.cancel(); } catch (_) {}
  }

  // Fallback: single-stream with 1 MB write buffer
  const res = await fetchFn(url, { headers, redirect: 'follow', signal });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  return await streamToFile(res, dest, total, emit);
}

async function streamToFile(res, dest, total, emit) {
  const ws = fs.createWriteStream(dest, { highWaterMark: 1024 * 1024 });
  let done = 0;
  const reader = res.body.getReader();
  try {
    while (true) {
      const { value, done: end } = await reader.read();
      if (end) break;
      if (value && value.byteLength) {
        done += value.byteLength;
        const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
        if (!ws.write(buf)) await new Promise(r => ws.once('drain', r));
        emit(done, total);
      }
    }
  } finally {
    await new Promise((resEnd, rejEnd) => { ws.end(err => (err ? rejEnd(err) : resEnd())); });
  }
  emit(done, total, true);
  return { dest, done, total, parallel: false, streams: 1 };
}

module.exports = { downloadFile, parseContentRangeTotal, planRanges };
