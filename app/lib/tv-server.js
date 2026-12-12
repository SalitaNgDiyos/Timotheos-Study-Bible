/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

function getLanIps() {
  const ips = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces || {})) {
    for (const info of (list || [])) {
      if (!info || info.internal || info.family !== 'IPv4') continue;
      if (info.address && !ips.includes(info.address)) ips.push(info.address);
    }
  }
  // Prefer typical Wi-Fi / LAN subnets (192.168.x.x, 10.x.x.x, 172.16-31.x.x) first
  const score = ip => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  ips.sort((a, b) => score(a) - score(b));
  return ips;
}

function createTvServer(htmlPath) {
  let server = null;
  let port = 0;
  let stateJson = JSON.stringify({
    heading: 'Timotheos',
    bible: '',
    verses: [],
    text: 'Select any verse in Timotheos to present it here.',
    template: 'navy_gold',
    fontScale: 1,
    showVerseNums: false,
    bgImage: '',
    blank: false,
  });
  const clients = new Set();
  let pingTimer = null;
  let audioId = '';
  let audioBuf = null;
  let doneAudioId = '';

  function loadHtml() {
    try {
      return fs.readFileSync(htmlPath || path.join(__dirname, '..', 'renderer', 'tv-slide.html'), 'utf8');
    } catch (_) {
      return '<!doctype html><html><body><h1>Timotheos TV Presentation</h1></body></html>';
    }
  }

  function status() {
    if (!server || !port) return { running: false, port: 0, urls: [], primaryUrl: '', clients: 0 };
    const ips = getLanIps();
    const urls = ips.map(ip => `http://${ip}:${port}`);
    if (!urls.length) urls.push(`http://127.0.0.1:${port}`);
    return {
      running: true,
      port,
      urls,
      primaryUrl: urls[0],
      localUrl: `http://127.0.0.1:${port}`,
      clients: clients.size,
      audioId,
      doneAudioId,
    };
  }

  function setAudio(id, wavPathOrBuf) {
    audioId = String(id || '');
    doneAudioId = '';
    if (!wavPathOrBuf) {
      audioBuf = null;
      return status();
    }
    if (Buffer.isBuffer(wavPathOrBuf)) {
      audioBuf = wavPathOrBuf;
    } else if (typeof wavPathOrBuf === 'string') {
      try {
        audioBuf = fs.readFileSync(wavPathOrBuf);
        try { fs.unlinkSync(wavPathOrBuf); } catch (_) {}
      } catch (_) {
        audioBuf = null;
      }
    }
    return status();
  }

  function broadcast(jsonStr) {
    const chunk = `data: ${jsonStr}\n\n`;
    for (const res of [...clients]) {
      try { res.write(chunk); } catch (_) { clients.delete(res); }
    }
  }

  function update(slideObj) {
    stateJson = typeof slideObj === 'string' ? slideObj : JSON.stringify(slideObj || {});
    broadcast(stateJson);
    return status();
  }

  function listenOn(srv, wantPort) {
    return new Promise((resolve, reject) => {
      const onErr = err => {
        srv.removeListener('listening', onOk);
        reject(err);
      };
      const onOk = () => {
        srv.removeListener('error', onErr);
        const addr = srv.address();
        resolve(addr && typeof addr === 'object' ? addr.port : wantPort);
      };
      srv.once('error', onErr);
      srv.once('listening', onOk);
      srv.listen(wantPort, '0.0.0.0');
    });
  }

  async function start(opts = {}) {
    if (server && port) return status();
    const wantPort = Number(opts && opts.port) || 8765;
    const srv = http.createServer((req, res) => {
      const urlPath = String((req && req.url) || '/').split('?')[0];
      if (urlPath === '/state.json') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(stateJson);
        return;
      }
      if (urlPath === '/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store',
          'Connection': 'keep-alive',
          'Access-Control-Allow-Origin': '*',
        });
        res.write(`data: ${stateJson}\n\n`);
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (urlPath === '/audio-done') {
        const q = String((req && req.url) || '').split('?')[1] || '';
        const m = /(?:^|&)id=([^&]+)/.exec(q);
        if (m) doneAudioId = decodeURIComponent(m[1]);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end('{"ok":true}');
        return;
      }
      if (urlPath.startsWith('/audio/')) {
        if (audioBuf && audioBuf.length) {
          res.writeHead(200, {
            'Content-Type': 'audio/wav',
            'Content-Length': audioBuf.length,
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
          });
          res.end(audioBuf);
        } else {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('No audio');
        }
        return;
      }
      if (urlPath === '/' || urlPath === '/index.html') {
        const html = loadHtml();
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(html);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    });

    try {
      port = await listenOn(srv, wantPort);
    } catch (_) {
      port = await listenOn(srv, 0);
    }
    server = srv;
    pingTimer = setInterval(() => {
      for (const res of [...clients]) {
        try { res.write(': ping\n\n'); } catch (_) { clients.delete(res); }
      }
    }, 20000);
    if (pingTimer.unref) pingTimer.unref();
    return status();
  }

  async function stop() {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    for (const res of [...clients]) {
      try { res.end(); } catch (_) {}
    }
    clients.clear();
    const srv = server;
    server = null;
    port = 0;
    if (srv) {
      await new Promise(resolve => {
        try { srv.close(() => resolve()); } catch (_) { resolve(); }
      });
    }
    return status();
  }

  return { start, stop, update, setAudio, status, getLanIps };
}

module.exports = { createTvServer, getLanIps };
