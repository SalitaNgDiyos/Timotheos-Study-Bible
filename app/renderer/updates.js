/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// "Check for updates": asks GitHub which release of Timotheos is the newest published one and compares its version with this one.
// It runs when the user asks (Help → Check for Updates, or the button in About) and, quietly, once when Timotheos starts (the user can turn that off in the Check for updates window). Nothing is installed and nothing is sent
// except the request itself; a newer version is shown with "Download and install" (Windows, Android, Linux: the file is fetched here, checked against its SHA-256 fingerprint, then given to the installer) and a button that opens its download page.
const TimotheosUpdates = (() => {
  const E = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const DEFAULT = 'https://api.github.com/repos/SalitaNgDiyos/Timotheos-Study-Bible/releases/latest';
  const TEST = 'https://api.github.com/repos/SalitaNgDiyos/Timotheos-Study-Bible/releases/tags/test';   // today's build: every fix since the last release (the public release is made at 12 am Manila time)
  const TABLET_S_TAG = 'https://api.github.com/repos/SalitaNgDiyos/Timotheos-Study-Bible/releases/tags/tablet-s';
  const TIMOTHEOS_XPC_TAG = 'https://api.github.com/repos/SalitaNgDiyos/Timotheos-Study-Bible/releases/tags/timotheos-xpc';
  const TIMOTHEOS_MACOS_TAG = 'https://api.github.com/repos/SalitaNgDiyos/Timotheos-Study-Bible/releases/tags/timotheos-macos';
  const ELECTRON_TAG = 'https://api.github.com/repos/SalitaNgDiyos/Timotheos-Study-Bible/releases/tags/electron';
  const isElectronApp = () => !!(navigator.userAgent && /Electron\//i.test(navigator.userAgent));
  const isAndroidApp = () => !!(window.TimotheosHost && TimotheosHost.isAndroid) || ((window.TimotheosHost && TimotheosHost.info() || {}).platform === 'android');
  const storeChannel = () => String((window.TIMOTHEOS_BUILD && window.TIMOTHEOS_BUILD.store) || '').trim().toLowerCase();
  const isStoreBuild = () => !!storeChannel();
  const isTabletS = () => !!(window.TIMOTHEOS_BUILD && String(window.TIMOTHEOS_BUILD.track || '').toLowerCase() === 'tablet-s');
  const isTabletSRelease = item => !!(item && (/^tablet-s$/i.test(String(item.tag_name || '')) || /^timotheos\s+tablet\s+s\b/i.test(String(item.name || ''))));
  const isTimotheosXpc = () => !!(window.TIMOTHEOS_BUILD && String(window.TIMOTHEOS_BUILD.track || '').toLowerCase() === 'timotheos-xpc');
  const isTimotheosXpcRelease = item => !!(item && (/^timotheos-xpc$/i.test(String(item.tag_name || '')) || /^timotheos\s+xpc\b/i.test(String(item.name || ''))));
  const isTimotheosMacOs = () => !!(window.TIMOTHEOS_BUILD && String(window.TIMOTHEOS_BUILD.track || '').toLowerCase() === 'timotheos-macos');
  const isTimotheosMacOsRelease = item => !!(item && (/^timotheos-macos$/i.test(String(item.tag_name || '')) || /^timotheos\s+macos\b/i.test(String(item.name || ''))));
  const appTitle = () => (isTimotheosXpc() ? 'Timotheos XPC' : isTimotheosMacOs() ? 'Timotheos macOS' : isTabletS() ? 'Timotheos Tablet S' : 'Timotheos');
  const channel = () => (isAndroidApp() ? 'android' : 'electron');
  const PAGE = 'https://github.com/SalitaNgDiyos/Timotheos-Study-Bible/releases';
  const net = () => (window.TimotheosHost && TimotheosHost.net) || null;
  const env = () => { try { return JSON.parse((TimotheosHost.info().env || {}).TIMOTHEOS_REPOS || '{}'); } catch (e) { return {}; } };
  const place = () => env().updates || DEFAULT;
  const testPlace = () => env().test || TEST;
  const tabletSPlace = () => env().tabletS || TABLET_S_TAG;
  const timotheosXpcPlace = () => env().timotheosXpc || TIMOTHEOS_XPC_TAG;
  const timotheosMacOsPlace = () => env().timotheosMacOs || TIMOTHEOS_MACOS_TAG;
  const parts = v => (String(v || '').match(/\d+/g) || []).slice(0, 4).map(Number);
  /** 1 when a is newer than b, -1 when older, 0 when the same (version, then build: "0.6.130.812" is build 812 of 0.6.130) */
  function compare(a, b) { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } if (!x[3] || !y[3]) return 0; const d = x[3] - y[3]; return d ? (d > 0 ? 1 : -1) : 0; }
  const versionOf = r => { for (const t of [r.tag_name, r.name]) { const m = String(t || '').match(/\d+\.\d+(?:\.\d+)?/); if (m) return m[0]; } return ''; };
  /** what the answer of GitHub says: { latest, url, notes } or throws a plain message */
  function read(text) {
    let r; try { r = JSON.parse(text); } catch (e) { throw new Error('The answer was not a release.'); }
    if (!r || typeof r !== 'object' || !(r.tag_name || r.name)) throw new Error('The answer was not a release.');
    const v = versionOf(r); if (!v) throw new Error('The newest release has no version number in its name (' + String(r.tag_name || r.name).slice(0, 40) + ').');
    const url = /^https:\/\//.test(r.html_url || '') ? r.html_url : PAGE;
    const assets = (Array.isArray(r.assets) ? r.assets : []).map(a => ({ name: String(a.name || ''), url: String(a.browser_download_url || ''), size: +a.size || 0, sha256: /^sha256:([0-9a-f]{64})$/i.test(a.digest || '') ? RegExp.$1.toLowerCase() : '' })).filter(a => a.name && /^https?:\/\//.test(a.url));
    const bm = String(r.name || '').match(/\bbuild (\d+)/i) || String(r.body || '').match(/^Build (\d+) of /m);
    return { latest: v, build: bm ? +bm[1] : 0, url, notes: String(r.body || '').trim(), name: r.name || r.tag_name, assets };
  }
  /** version and build of what this device would install from a release: the build is in the file's name (Timotheos_0.6.130_b812_…) */
  function keyOf(r) { const f = fileFor(r), m = f && /_b(\d+)_/.exec(f.name); return r.latest + '.' + (m ? +m[1] : f ? 0 : r.build || 0); }
  const shown = k => { const p = parts(k); return p.slice(0, 3).join('.') + (p[3] ? ' · build ' + p[3] : ''); };
  /** the file of a release that suits this system: the Windows setup, the Android APK, the Linux AppImage (when this one runs as an AppImage) or .deb */
  function fileFor(r, ch) {
    const useCh = ch || channel();
    const os = (window.TimotheosHost && TimotheosHost.info() || {}).platform || (/Win/i.test(navigator.platform) ? 'win32' : /Linux/i.test(navigator.platform) ? 'linux' : '');
    const appImage = !!(window.TimotheosHost && TimotheosHost.info() || {}).appImage;
    const portable = !!(window.TimotheosHost && TimotheosHost.info() || {}).portable;
    const list = r.assets || [];
    const newest = rx => {
      const hits = list.filter(a => rx.test(a.name));
      if (!hits.length) return null;
      const verKey = name => {
        const vm = String(name).match(/(\d+\.\d+(?:\.\d+)?)/);
        const bm = String(name).match(/_b(\d+)_/);
        return (vm ? vm[1] : '0.0.0') + '.' + (bm ? bm[1] : '0');
      };
      hits.sort((a, b) => compare(verKey(b.name), verKey(a.name)));
      return hits[0];
    };
    if (os === 'android') {
      const fl = (window.TIMOTHEOS_BUILD && window.TIMOTHEOS_BUILD.flavor) || 'pinoy';
      if (fl === 'pinoy') return newest(/_Android_PinoyPackage\.apk$/i) || newest(/_Android\.apk$/i) || null;
      if (fl === 'english' || fl === 'lxx-byz') return newest(/_Android_EnglishPackage\.apk$/i) || newest(/_Android_LXX\+Byz\.apk$/i) || newest(/_Android\.apk$/i) || null;
      return newest(/_Android\.apk$/i) || newest(/\.apk$/i) || null;
    }
    if (useCh === 'electron') {
      const info = (window.TimotheosHost && TimotheosHost.info()) || {};
      const elVer = String(info.electronVersion || '').trim();
      if (info.canPatchAsar && elVer && (os === 'linux' || os === 'win32')) {
        const asarRx = new RegExp('_e' + elVer.replace(/\./g, '\\.') + '_app\\.asar$', 'i');
        const fastAsar = newest(asarRx);
        if (fastAsar) return fastAsar;
      }
      if (os === 'win32') return portable ? (newest(/_Windows_x64_Portable\.zip$/i) || newest(/_Windows_x64-setup\.exe$|_Windows.*\.exe$/i) || null) : (newest(/_Windows_x64-setup\.exe$|_Windows.*\.exe$/i) || newest(/_Windows_x64\.zip$/i) || null);
      if (os === 'linux') return portable ? (newest(/_Linux_x64\.tar\.gz$/i) || newest(/\.tar\.gz$/i) || newest(/\.deb$/i) || null) : (newest(/electron.*\.deb$|_Linux_amd64\.deb$/i) || newest(/\.deb$/i) || newest(/\.tar\.gz$/i) || null);
      return null;
    }
    const want = os === 'win32' ? /_x64-setup\.exe$/i : os === 'linux' ? (appImage ? /\.AppImage$/i : /\.deb$/i) : null;
    return want ? list.find(a => want.test(a.name) && !/electron/i.test(a.name)) || list.find(a => want.test(a.name)) || null : null;
  }
  const mb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
  /** download, check the fingerprint and hand the file to the installer; says what is happening in #upState */
  async function getAndInstall(r, f) {
    const n = net(), st = document.querySelector('#upState'), box = document.querySelector('#upProg'), say = (h, cls) => { if (st) { st.className = cls || ''; st.innerHTML = h; } };
    if (!f.sha256) { say('GitHub gives no fingerprint for this file, so Timotheos will not install it by itself. Use the download page instead.', 'uperr'); return; }
    box.innerHTML = '<progress id="upBar" max="100" value="0" style="width:100%"></progress><p><button type="button" class="pill" id="upStop">Stop</button></p>';
    const bar = box.querySelector('#upBar'); box.querySelector('#upStop').onclick = () => n.stop();
    say('Downloading ' + E(f.name) + '…');
    let path;
    try {
      path = await n.get(f.url, f.name, p => { const t = p.total || f.size; if (t && bar) { bar.value = Math.min(100, Math.round(p.done * 100 / t)); say('Downloading ' + E(f.name) + ' – ' + mb(p.done) + ' of ' + mb(t)); } });
    } catch (e) { box.innerHTML = ''; say(/Stopped/.test(e.message) ? 'The download was stopped. Nothing was changed.' : 'The download did not work: ' + E(e.message), 'uperr'); return; }
    say('Checking the file…');
    let sum = ''; try { sum = await n.sha256(path); } catch (e) { sum = ''; }
    if (sum !== f.sha256) { box.innerHTML = ''; say('The downloaded file does not match the fingerprint that GitHub lists for it, so it was <b>not</b> installed. Try again, or use the download page.', 'uperr'); return; }
    say('The file is complete and matches its fingerprint.');
    let how; try { how = await n.install(path); } catch (e) { how = 'failed'; box.innerHTML = ''; say('The installer could not be started: ' + E(e.message), 'uperr'); return; }
    box.innerHTML = '';
    say({
      started: (window.TimotheosHost && TimotheosHost.isAndroid) ? 'Android\'s installer is open. Tap <b>Install</b> there to finish updating Timotheos.' : 'The installer is starting. Timotheos will close so that it can be replaced.',
      restarting: 'Update verified. Installing silently and restarting Timotheos…',
      cancelled: 'Nothing was installed: the administrator password was not given. Press <b>Download and install</b> to try again.',
      folder: 'Downloaded and checked. The folder with the file is open: install it with your package tool (for the .deb: <code>sudo apt install ./' + E(f.name) + '</code>).',
      permission: 'Android first needs your permission to let Timotheos install apps. Turn <b>Allow from this source</b> on in the screen that opened, come back here, and press <b>Download and install</b> again.',
      failed: 'The installer could not be started.'
    }[how] || 'Done.', how === 'failed' ? 'uperr' : '');
  }
  const myBuild = () => (window.TIMOTHEOS_BUILD && +TIMOTHEOS_BUILD.n) || 0;
  const here = () => String((state.settings && state.settings.version) || '') + '.' + myBuild();
  const daily = () => !(state.settings && state.settings.updDaily === false);   // today's builds are offered unless turned off
  let seen = [];   // what GitHub listed on the last check, shown in the window (0.6.188)
  async function ask(withTest) {
    const n = net(); if (!n) throw new Error('This build of Timotheos cannot go on the internet.');
    const ch = channel();
    const candidates = [];
    let err = null;
    const tryFetch = async (url, isTest) => {
      try {
        const r = read(await n.text(url, { fresh: true }));
        if (isTest) r.test = true;
        candidates.push(r);
      } catch (e) {
        if (!/error 404/.test(e.message) && !err) err = e;
      }
    };
    // Dedicated experimental / tablet tracks: fetch strictly from their own branch release tags
    if (isTimotheosXpc()) {
      await tryFetch(timotheosXpcPlace(), true);
    } else if (isTimotheosMacOs()) {
      await tryFetch(timotheosMacOsPlace(), true);
    } else if (isTabletS()) {
      await tryFetch(tabletSPlace(), true);
    } else {
      // Fetch the active releases in one single GitHub API call to avoid 60/hr rate limits
      const listUrl = place().replace(/\/releases\/latest$/, '/releases?per_page=10');
      let listOk = false;
      if (listUrl !== place()) {
        try {
          const arr = JSON.parse(await n.text(listUrl, { fresh: true }));
          if (Array.isArray(arr) && arr.length) {
            listOk = true;
            for (const item of arr) {
              if (isTabletSRelease(item) || isTimotheosXpcRelease(item) || isTimotheosMacOsRelease(item)) continue;   // regular builds never pull dedicated branch tracks
              const isT = item.tag_name === 'test' || !!item.prerelease;
              if (isT && !withTest) continue;
              const r = read(JSON.stringify(item));
              if (isT) r.test = true;
              candidates.push(r);
            }
          }
        } catch (e) {
          if (!/error 404/.test(e.message) && !err) err = e;
        }
      }
      if (!listOk) {
        await tryFetch(place(), false);
        if (withTest) await tryFetch(testPlace(), true);
      }
    }
    seen = candidates.map(r => shown(keyOf(r)) + (r.test ? " (today's build)" : '')).filter((x, i, a) => a.indexOf(x) === i);
    const matching = candidates.filter(r => fileFor(r, ch));
    const pool = matching.length ? matching : candidates;
    let best = null;
    for (const r of pool) {
      if (!best || compare(keyOf(r), keyOf(best)) > 0) best = r;
    }
    if (best) return best;
    if (err) throw err;
    const x = new Error('none'); x.none = true; throw x;
  }
  const notes = t => t ? `<h4>What is new</h4><pre class="upnotes">${E(t.length > 1800 ? t.slice(0, 1800) + '…' : t)}</pre>` : '';
  async function check() {
    if (isStoreBuild()) {
      const ch = storeChannel();
      const storeLabel = ch === 'play' ? 'Google Play' : ch === 'fdroid' ? 'F-Droid' : 'your app store';
      return TimotheosModules.messageBox('Updates', `<p>Installed: <b>${E(appTitle())} ${E(shown(here()))}</b></p><p>Updates for this edition of Timotheos are delivered automatically through <b>${E(storeLabel)}</b>.</p>`);
    }
    if (window.TimotheosNet && !TimotheosNet.isAllowed(state.settings)) {
      if (!(await TimotheosNet.requireOnline('Check for updates'))) return;
    }
    if (!net()) return TimotheosModules.messageBox('Check for updates', '<p>This build of Timotheos cannot go on the internet. Look for a newer version at <a class="link" data-href="' + PAGE + '">' + PAGE + '</a>.</p>');
    const me = here(); const withTest = daily(); let result, html, btns = [{ label: 'Close', value: null, primary: true }];
    const trackMsg = isTimotheosXpc()
      ? '<p class="small">Update channel: <b>Timotheos XPC</b> (<code>Timotheos-XPC</code> branch only).</p>'
      : isTabletS()
        ? '<p class="small">Update channel: <b>Timotheos Tablet S</b> (<code>Tablet-S</code> branch only).</p>'
        : `<p><label><input type="checkbox" id="upTest"${withTest ? ' checked' : ''}> Include today's builds <span class="small">(fixes made since the last release; the release is made at 12 am Manila time)</span></label></p>`;
    const shell = h => `<div class="updates"><p>Installed: <b>${E(appTitle())} ${E(shown(me))}</b></p>${h}${trackMsg}<p><label><input type="checkbox" id="upAuto"${(state.settings && state.settings.updAuto === false) ? '' : ' checked'}> Look for a new version when ${E(appTitle())} starts</label></p><p class="small">Timotheos goes on the internet here only to read the newest release on GitHub: when you ask, and when it starts unless you turn that off. Nothing is installed or sent. (If this device cannot look up GitHub's address, Timotheos asks a public DNS service, Cloudflare 1.1.1.1 or Google 8.8.8.8, for it: only the site's name is sent.)</p></div>`;
    const p = TimotheosModules.modal('Check for updates', shell('<p id="upState">Looking for the newest version…</p>'), btns);
    try {
      result = await ask(withTest);
      const devFile = fileFor(result);
      if (compare(keyOf(result), me) > 0 && (devFile || !(result.assets && result.assets.length))) {
        html = `<p id="upState" class="upnew">A newer version is available: <b>${E(shown(keyOf(result)))}</b>${result.test ? " (today's build)" : ''}.</p>${notes(result.notes)}<div id="upProg"></div><div id="upAct">${devFile && net() ? `<p><button type="button" class="pill gold" id="upDo">Download and install</button> <span class="small">${E(devFile.name)} · ${mb(devFile.size)}</span></p>` : ''}<p><button type="button" class="pill${devFile ? '' : ' gold'}" id="upGet" data-href="${E(result.url)}">Open the download page</button></p></div>`;
      } else if (compare(keyOf(result), me) > 0 && !devFile) {
        html = `<p id="upState" class="upok">You have the newest version for this device (latest release ${E(shown(keyOf(result)))} is for other platforms only).</p>`;
      } else html = `<p id="upState" class="upok">You have the newest version (the newest is ${E(shown(keyOf(result)))}).</p>`;
      if (seen.length) html += `<p class="small">GitHub lists just now: ${E(seen.join(', '))}.</p>`;
    } catch (e) {
      html = e.none ? `<p id="upState">No release has been published yet, so there is nothing newer to offer. Releases are listed at <a class="link" data-href="${PAGE}">${PAGE}</a>.</p>`
        : `<p id="upState" class="uperr">Could not check: ${E(e.message)}</p><p><button type="button" class="pill" id="upGet" data-href="${PAGE}">Open the download page</button></p>`;
    }
    const box = document.querySelector('#modalBody .updates');
    if (box && !document.querySelector('#modal').classList.contains('hidden')) {
      box.innerHTML = shell(html).replace(/^<div class="updates">|<\/div>$/g, '');
      const tb = box.querySelector('#upTest'); if (tb) tb.onchange = async () => { await save({ updDaily: tb.checked }); const c = document.querySelector('#modalBtns button'); if (c) c.click(); setTimeout(check, 150); };
      const au = box.querySelector('#upAuto'); if (au) au.onchange = () => save({ updAuto: au.checked });
      const dobtn = box.querySelector('#upDo'); if (dobtn) dobtn.onclick = () => { dobtn.disabled = true; getAndInstall(result, fileFor(result)).finally(() => { if (dobtn.isConnected) dobtn.disabled = false; }); };
      const g = box.querySelector('#upGet'); if (g) g.onclick = () => api.openExternal(g.dataset.href);
    }
    await p;
  }
  /* ---- the quiet look at start-up: nothing is shown unless a newer version exists (and was not ignored) ---- */
  const quiet = () => { try { const i = TimotheosHost.info(), r = env(); return !!(i.env && i.env.TIMOTHEOS_SCRIPT) && r.startup !== true; } catch (e) { return true; } };   // the test runs do not go looking
  /** the lines of a release's notes that say what changed (not the build line GitHub adds) */
  const noteLines = t => String(t || '').split(/\r?\n/).map(l => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(l => l && !/^Timotheos(?:\s+(?:Tablet\s+S|XPC|macOS))?\s+(?:\d|build\s+\d)/i.test(l) && !/^(Test build|Build) \d/i.test(l) && !/^Not a finished release/.test(l)).slice(0, 8);
  function notice(r) {
    if (document.getElementById('updNotice')) return;
    const f = fileFor(r), canGet = !!(f && net()), lines = noteLines(r.notes);
    const d = document.createElement('div'); d.id = 'updNotice'; d.className = 'updn'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'updnT');
    d.innerHTML = `<div class="updn-box updates"><h3 id="updnT">A new version is ready</h3><div class="updn-v">${E(appTitle())} ${E(shown(keyOf(r)))}${r.test ? " (today's build)" : ''}</div>
      ${lines.length ? `<h4>What is new</h4><ul class="updn-list">${lines.map(l => `<li>${E(l)}</li>`).join('')}</ul>` : ''}
      <p id="upState" class="small"></p><div id="upProg"></div>
      <button type="button" class="updn-go" id="updnGo">${canGet ? 'Download and install' : 'Open the download page'}</button>
      <button type="button" class="updn-no" id="updnNo">Ignore</button></div>`;
    document.body.appendChild(d);
    const go = d.querySelector('#updnGo'), no = d.querySelector('#updnNo'); let busy = false;
    const close = () => { document.removeEventListener('keydown', key, true); d.remove(); };
    const key = e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); close(); } };   // Escape: not now (it asks again next time)
    document.addEventListener('keydown', key, true);
    no.onclick = async () => { if (busy) return; if (no.dataset.close) return close(); try { await save({ updIgnore: keyOf(r) }); } catch (e) { /* kept for this run only */ } close(); };
    go.onclick = () => {
      if (!canGet) { api.openExternal(r.url); return close(); }
      busy = true; go.disabled = true; no.textContent = 'Close'; no.dataset.close = '1'; no.disabled = true;
      getAndInstall(r, f).finally(() => { busy = false; go.disabled = false; no.disabled = false; });
    };
    setTimeout(() => go.focus(), 30);
  }
  async function startup() {
    if (isStoreBuild()) return;
    const s = state.settings || {};
    if (window.TimotheosNet && !TimotheosNet.isAllowed(s)) return;
    if (s.updAuto === false || !net() || quiet()) return;
    let r; try { r = await ask(isTabletS() || isTimotheosXpc() || isTimotheosMacOs() || daily()); } catch (e) { return; }   // follow "Include today's builds" on Neon; dedicated branch builds check their own release tag
    if (compare(keyOf(r), here()) <= 0) return;
    if (!fileFor(r)) return;   // skip platform-only releases that have no installer/APK for this device
    if (s.updIgnore && compare(s.updIgnore, keyOf(r)) >= 0) return;   // "Ignore": this version is not offered again (a newer one is)
    notice(r);
  }
  return { check, compare, read, fileFor, keyOf, here, startup, noteLines, channel, isStoreBuild, storeChannel, isTabletS, isTabletSRelease, isTimotheosXpc, isTimotheosXpcRelease, appTitle, TABLET_S_TAG, TIMOTHEOS_XPC_TAG };
})();
window.TimotheosUpdates = TimotheosUpdates;
