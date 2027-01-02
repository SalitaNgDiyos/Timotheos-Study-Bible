/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, nativeTheme, clipboard, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const dns = require('dns');
try { dns.setDefaultResultOrder('ipv4first'); } catch (_) {}
const { spawn } = require('child_process');

// Linux stability: avoid Chromium VSync presentation stalls and /dev/shm exhaustion
if (process.platform === 'linux') {
  let track = '';
  try {
    const bi = fs.readFileSync(path.join(__dirname, 'renderer', 'buildinfo.js'), 'utf8');
    const m = /\btrack\s*:\s*['"]([^'"]+)['"]/.exec(bi);
    if (m) track = m[1].toLowerCase();
  } catch (_) {}
  const desk = track === 'timotheos-xpc' ? 'timotheos-xpc' : 'timotheos';
  if (typeof app.setDesktopName === 'function') app.setDesktopName(desk + '.desktop');
  app.commandLine.appendSwitch('class', desk);
  app.commandLine.appendSwitch('disable-gpu-vsync');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
  app.commandLine.appendSwitch('font-render-hinting', 'medium');
  app.commandLine.appendSwitch('enable-speech-dispatcher');
  app.commandLine.appendSwitch('enable-transparent-visuals');
}
const linuxTts = require('./lib/linuxtts');
if (process.env.TIMOTHEOS_DISABLE_GPU === '1') {
  app.disableHardwareAcceleration();
}
const { Library } = require('./lib/library');
const { scanArchives, clearArchiveSeenUnder, markArchiveDestDeleted } = require('./lib/archivescan');
const canon = require('./lib/canon');
const { Xrefs } = require('./lib/xrefs');
const { importFiles } = require('./lib/importer');
const { UserData } = require('./lib/userdata');
const plans = require('./lib/plans');
const searchLib = require('./lib/search');
const modprops = require('./lib/modprops');
const usermod = require('./lib/usermod');
const twstudy = require('./lib/twstudy');
const syncLib = require('./lib/sync');
const fastdl = require('./lib/fastdl');
const winUpdater = require('./lib/win_updater');

/** Start the Windows updater script without any visible console windows.
 *  Normal case: wscript.exe runs launch.vbs, which starts apply.cmd in one hidden console.
 *  If wscript is missing or blocked, fall back to cmd.exe WITHOUT detached (detached gives
 *  cmd no console, so every tool it runs opened its own window); windowsHide + ignored stdio
 *  makes Node start it with CREATE_NO_WINDOW, a hidden console the tools share. */
function spawnHiddenUpdater(spec, cmdPath, cmdExe, appendLog) {
  const fallback = why => {
    appendLog(`Hidden launcher failed (${why}); starting cmd.exe directly.`);
    try {
      const c = spawn(cmdExe, ['/d', '/c', cmdPath], { stdio: 'ignore', windowsHide: true });
      c.on('error', err => appendLog(`Fallback spawn error: ${err && err.message || err}`));
      appendLog(`Spawned fallback updater PID=${c.pid || 'none'}`);
      c.unref();
    } catch (e) { appendLog(`Fallback spawn threw: ${e && e.message || e}`); }
  };
  let child;
  try {
    child = spawn(spec.exe, spec.args, spec.hiddenLauncher
      ? { detached: true, stdio: 'ignore', windowsHide: true }
      : { stdio: 'ignore', windowsHide: true });
  } catch (e) {
    if (spec.hiddenLauncher) return fallback(e && e.message || e);
    appendLog(`Spawn threw: ${e && e.message || e}`); return;
  }
  child.on('error', err => {
    appendLog(`Spawn error: ${err && err.message || err}`);
    if (spec.hiddenLauncher) fallback(err && err.message || err);
  });
  appendLog(`Spawned updater PID=${child.pid || 'none'} via ${spec.hiddenLauncher ? 'hidden wscript launcher' : spec.exe}`);
  child.unref();
}
let rawFs;
try { rawFs = (process.versions && process.versions.electron) ? require('original-fs') : fs; } catch (_) { rawFs = fs; }

// [E3] Portable Mode detection: if "Timotheos Data" or "portable.json" exists next to the executable
// (or TIMOTHEOS_PORTABLE_DIR is set), keep settings, imported modules, and study data there.
(function detectPortableMode() {
  const exeDir = path.dirname(process.execPath);
  const candidates = [
    process.env.TIMOTHEOS_PORTABLE_DIR,
    fs.existsSync(path.join(exeDir, 'portable.json')) ? path.join(exeDir, 'Timotheos Data') : null,
    fs.existsSync(path.join(exeDir, 'Timotheos Data')) ? path.join(exeDir, 'Timotheos Data') : null,
    fs.existsSync(path.join(__dirname, '..', 'portable.json')) ? path.join(__dirname, '..', 'Timotheos Data') : null,
  ].filter(Boolean);
  if (candidates.length) {
    try {
      fs.mkdirSync(candidates[0], { recursive: true });
      app.setPath('userData', candidates[0]);
      process.env.TIMOTHEOS_IS_PORTABLE = '1';
    } catch (e) { /* fallback to standard userData */ }
    return;
  }
  // If upgrading from the Tauri desktop build, automatically reuse its org.timotheos.bible data folder
  // when Electron's default userData does not yet have its own settings.json or modules.
  try {
    const cur = app.getPath('userData');
    const hasCur = fs.existsSync(path.join(cur, 'settings.json')) || (fs.existsSync(path.join(cur, 'modules')) && fs.readdirSync(path.join(cur, 'modules')).length > 0);
    if (!hasCur) {
      const tauriDirs = [];
      if (process.platform === 'linux') {
        tauriDirs.push(path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'org.timotheos.bible'));
      } else if (process.platform === 'win32') {
        tauriDirs.push(path.join(process.env.APPDATA || app.getPath('appData'), 'org.timotheos.bible'));
      } else if (process.platform === 'darwin') {
        tauriDirs.push(path.join(os.homedir(), 'Library', 'Application Support', 'org.timotheos.bible'));
      }
      for (const td of tauriDirs) {
        if (td && td !== cur && (fs.existsSync(path.join(td, 'settings.json')) || fs.existsSync(path.join(td, 'modules')))) {
          app.setPath('userData', td);
          break;
        }
      }
    }
  } catch (e) { /* fallback to standard userData */ }
})();

// Timotheos was called Tanglaw Bible: on the first start, take over the settings, modules and study data of the old folder.
(function takeOverTanglaw() {
  try {
    const here = app.getPath('userData');
    if (fs.existsSync(path.join(here, 'settings.json'))) return;
    const exeDir = path.dirname(process.execPath);
    const olds = process.env.TIMOTHEOS_IS_PORTABLE === '1'
      ? [path.join(exeDir, 'Tanglaw Data')]
      : [path.join(app.getPath('appData'), 'Tanglaw Bible')];
    for (const o of olds) {
      if (o !== here && fs.existsSync(path.join(o, 'settings.json'))) { fs.cpSync(o, here, { recursive: true, force: false }); return; }
    }
  } catch (e) { /* start fresh */ }
})();

const DEFAULT_MODULES_DIR = () => path.join(app.getPath('userData'), 'modules');
const MODULES_DIR = () => {
  const custom = settings && typeof settings.workingModulesDir === 'string' ? settings.workingModulesDir.trim() : '';
  return custom ? path.resolve(custom) : DEFAULT_MODULES_DIR();
};   // imported & user modules live here
const USER_XREFS = () => path.join(app.getPath('userData'), 'My cross-references.xrefs.twm');

const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = {
  moduleFolders: [], openBibles: [], ref: { b: 43, c: 1, v: 1 },
  greekDict: null, hebrewDict: null, morphDict: null,
  show: { strongs: false, morph: false, footnotes: true, headings: true, woj: true, added: true, xrefs: true },
  eswordBookMap: {}, fontSize: 17, theme: 'light', lang: 'en',
  windowBounds: { width: 1280, height: 860, maximized: false, fullScreen: false },
  apocryphaPlacement: 'file', // 'file' = as the Bible itself orders its books (USFM/USFX); others fall back to 1611 // '1611' = between Malachi and Matthew (1611 KJV order); 'end' = after Revelation; 'nets'; 'orthodox'
};

function loadSettings() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8')); } catch (e) { /* first run */ }
  const hasSavedFolders = Object.prototype.hasOwnProperty.call(raw, 'moduleFolders') || !!raw.moduleFoldersInitialized;
  let s = Object.assign({}, DEFAULTS, raw, { show: Object.assign({}, DEFAULTS.show, raw.show || {}) });
  { const j = JSON.stringify(s); if (j.includes('nb:My Topical Verses')) s = JSON.parse(j.split('nb:My Topical Verses').join('nb:My Topical Verses')); }   // 0.6.143: My Topical Verses is now My Topical Verses
  // [F1] Sync canon.js book order with saved apocryphaPlacement on startup
  canon.setOrder(s.apocryphaPlacement);
  if (!hasSavedFolders && !s.moduleFolders.length) {
    // common module locations, if present (first run only — never re-add folders the user removed)
    const env = process.env;
    const cands = [
      env.ProgramData && path.join(env.ProgramData, 'The Word'),
      env.APPDATA && path.join(env.APPDATA, 'The Word'),
      env['ProgramFiles(x86)'] && path.join(env['ProgramFiles(x86)'], 'The Word'),
      env.ProgramFiles && path.join(env.ProgramFiles, 'The Word'),
      env.APPDATA && path.join(env.APPDATA, 'e-Sword'),
      env['ProgramFiles(x86)'] && path.join(env['ProgramFiles(x86)'], 'e-Sword'),
      env.TIMOTHEOS_MODULES,
    ].filter(Boolean);
    s.moduleFolders = cands.filter(p => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } });
  }
  s.moduleFoldersInitialized = true;
  return s;
}
let settings = null;
let saveSettingsTimer = null;
function writeSettingsSyncNow() {
  if (!settings) return;
  try {
    const f = SETTINGS_FILE();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const data = JSON.stringify(settings, null, 2);
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, data, 'utf8');
    try { fs.renameSync(tmp, f); } catch (_) { fs.writeFileSync(f, data, 'utf8'); try { fs.unlinkSync(tmp); } catch (__) {} }
  } catch (e) { console.error(e); }
}
function saveSettings(sync = false) {
  if (!settings) return;
  if (sync) {
    if (saveSettingsTimer) { clearTimeout(saveSettingsTimer); saveSettingsTimer = null; }
    writeSettingsSyncNow();
    return;
  }
  if (saveSettingsTimer) clearTimeout(saveSettingsTimer);
  saveSettingsTimer = setTimeout(() => {
    saveSettingsTimer = null;
    if (!settings) return;
    const f = SETTINGS_FILE();
    const data = JSON.stringify(settings, null, 2);
    const tmp = f + '.tmp';
    fs.promises.mkdir(path.dirname(f), { recursive: true })
      .then(() => fs.promises.writeFile(tmp, data, 'utf8'))
      .then(() => fs.promises.rename(tmp, f).catch(() => fs.promises.writeFile(f, data, 'utf8')))
      .catch(e => console.error(e));
  }, 150);
  if (saveSettingsTimer.unref) saveSettingsTimer.unref();
}

let lib = null;
let xrefs = null;
let userData = null;
let win = null;

async function rescanAll() {
  const l = await lib.scan();
  await xrefs.load(lib.xrefFiles);
  xrefs.list().forEach(x => { if ((settings.xrefsDisabled || []).includes(x.file)) xrefs.setEnabled(x.i, false); });
  return l;
}

/** archives left in a modules folder (or any of its subfolders) are unpacked at start and on rescan; Rescan re-unpacks any whose unpacked module is missing */
let activeArchiveScan = null;
function scanArchiveFolders(opts = {}) {
  const prev = activeArchiveScan;
  const run = (async () => {
    if (prev) { try { await prev; } catch (e) { /* previous run finished */ } }
    const folders = [...new Set([...(settings.moduleFolders || []), MODULES_DIR()])];
    const summary = await scanArchives({
      folders,
      destRoot: MODULES_DIR(),
      settings,
      userData,
      forceMissing: !!opts.forceMissing,
      saveSettings,
    });
    if (!summary.archives) return summary;
    const list = summary.added > 0 ? await rescanAll() : lib.list();
    const shouldNotify = !opts.silent && (
      summary.added > 0 ||
      summary.protectedN > 0 ||
      (opts.notifyEmpty && summary.emptyCount > 0 && summary.already === 0)
    );
    if (shouldNotify) {
      try {
        if (win && !win.isDestroyed?.()) {
          win.webContents.send('import:auto', {
            list,
            added: summary.added,
            already: summary.already,
            archives: summary.archives,
            emptyCount: summary.emptyCount,
            protectedN: summary.protectedN,
            results: summary.results,
          });
        }
      } catch (e) { /* no window */ }
    }
    return summary;
  })();
  activeArchiveScan = run.finally(() => { if (activeArchiveScan === run) activeArchiveScan = null; });
  return activeArchiveScan;
}

/** the text of a study backup: the .json file itself, or the .json inside a compressed file or archive */
async function backupText(file) {
  const archive = require('./lib/archive');
  if (!archive.isArchiveName(path.basename(file))) return fs.readFileSync(file, 'utf8');
  let ents; try { ents = await archive.unpack(fs.readFileSync(file), path.basename(file), {}); } catch (e) { throw new Error(e.code === 'PASSWORD' || e.code === 'BADPASSWORD' ? 'This backup is in a password-protected archive. Unpack it first, then restore the .json file.' : 'This compressed backup could not be opened: ' + e.message); }
  const j = ents.find(e => /\.json$/i.test(e.name) && !/(^|\/)\._/.test(e.name));
  if (!j) throw new Error('There is no .json study backup inside this archive.');
  return j.data.toString('utf8');
}

function resolveWindowBounds(saved, defW, defH, minW, minH) {
  const s = Object.assign({ width: defW, height: defH, maximized: false, fullScreen: false }, saved || {});
  const width = Math.max(minW, Math.round(+s.width || defW));
  const height = Math.max(minH, Math.round(+s.height || defH));
  const out = { width, height, maximized: !!s.maximized, fullScreen: !!s.fullScreen };
  if (typeof s.x === 'number' && typeof s.y === 'number' && Number.isFinite(s.x) && Number.isFinite(s.y)) {
    const x = Math.round(s.x), y = Math.round(s.y);
    try {
      const displays = screen.getAllDisplays();
      const visible = !displays.length || displays.some(d => {
        const wa = d.workArea || d.bounds;
        const ix = Math.min(x + width, wa.x + wa.width) - Math.max(x, wa.x);
        const iy = Math.min(y + height, wa.y + wa.height) - Math.max(y, wa.y);
        return ix >= 100 && iy >= 60;
      });
      if (visible) { out.x = x; out.y = y; }
    } catch (_) {
      out.x = x; out.y = y;
    }
  }
  return out;
}

function attachWindowBoundsPersistence(targetWin, settingsKey, defW, defH, minW, minH) {
  let boundsTimer = null;
  function recordWindowBounds(saveNow) {
    if (!targetWin || targetWin.isDestroyed()) return;
    try {
      const isMax = targetWin.isMaximized();
      const isMin = targetWin.isMinimized();
      const isFull = targetWin.isFullScreen();
      const prev = Object.assign({ width: defW, height: defH, maximized: false, fullScreen: false }, settings[settingsKey] || {});
      if (!isMax && !isMin && !isFull) {
        const b = targetWin.getBounds();
        if (b && b.width >= minW && b.height >= minH) {
          prev.width = b.width; prev.height = b.height; prev.x = b.x; prev.y = b.y;
        }
      } else if (!isMin && typeof targetWin.getNormalBounds === 'function') {
        const nb = targetWin.getNormalBounds();
        if (nb && nb.width >= minW && nb.height >= minH) {
          prev.width = nb.width; prev.height = nb.height; prev.x = nb.x; prev.y = nb.y;
        }
      }
      prev.maximized = isMax;
      prev.fullScreen = isFull;
      settings[settingsKey] = prev;
      clearTimeout(boundsTimer);
      if (saveNow) saveSettings();
      else boundsTimer = setTimeout(saveSettings, 180);
    } catch (_) {}
  }
  targetWin.on('resize', () => recordWindowBounds(false));
  targetWin.on('move', () => recordWindowBounds(false));
  targetWin.on('maximize', () => recordWindowBounds(true));
  targetWin.on('unmaximize', () => recordWindowBounds(true));
  targetWin.on('enter-full-screen', () => recordWindowBounds(true));
  targetWin.on('leave-full-screen', () => recordWindowBounds(true));
  targetWin.on('close', () => recordWindowBounds(true));
}

const VALID_LOGOS = new Set(['emerald', 'crimson', 'ember', 'sapphire', 'pearlgold', 'pearlgreen', 'pearlred']);
function appWindowIcon(variant) {
  const cands = [];
  if (variant && VALID_LOGOS.has(variant)) {
    cands.push(path.join(__dirname, 'renderer', `logo-${variant}-384.png`));
    cands.push(path.join(__dirname, 'renderer', `logo-${variant}-64.png`));
  }
  cands.push(
    '/usr/share/icons/hicolor/512x512/apps/timotheos.png',
    '/usr/share/icons/hicolor/256x256/apps/timotheos.png',
    '/usr/share/pixmaps/timotheos.png',
    path.join(__dirname, 'renderer', 'logo-sapphire-384.png'),
    path.join(__dirname, 'renderer', 'logo-emerald-384.png')
  );
  for (const cand of cands) {
    try {
      if (fs.existsSync(cand)) {
        const img = nativeImage.createFromPath(cand);
        if (img && !img.isEmpty()) return img;
      }
    } catch (_) {}
  }
  return undefined;
}

function createWindow() {
  const wb = resolveWindowBounds(settings.windowBounds, 1280, 860, 720, 480);
  const nativeFrame = process.platform === 'linux' && !!(settings.appearance && settings.appearance.nativeFrame);
  const roundedWin = !nativeFrame && !!(settings.appearance && settings.appearance.roundedWindow);
  const curSkin = (settings.appearance || {}).skin;
  const customBg = settings.appearance && settings.appearance.customSkins && settings.appearance.customSkins[curSkin] && settings.appearance.customSkins[curSkin].v && settings.appearance.customSkins[curSkin].v.bg;
  const bgCol = customBg || ({ slate: '#1d1f23', midnight: '#0f1522', dusk: '#12161c', angled_slate: '#14181d', studio_gunmetal: '#111110', frosted_slate: '#151a20', office: '#eef2f7', sampaguita: '#f4f6f1', narra: '#f1e8dc', sepia: '#efe4cf', navy_paper: '#1d2736', drafting_silver: '#dcdcd7' })[curSkin] || (settings.theme === 'dark' ? '#1d1f23' : '#f7f5f0');
  const winOpts = {
    width: wb.width, height: wb.height, minWidth: 720, minHeight: 480,
    title: 'Timotheos',
    icon: appWindowIcon(),
    // Timotheos draws its own title bar, menus, and transparent min/max/close buttons in the skin's colours (unless native Linux decorations are enabled)
    frame: nativeFrame,
    transparent: roundedWin,
    roundedCorners: roundedWin,
    backgroundColor: roundedWin ? '#00000000' : bgCol,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  };
  if (typeof wb.x === 'number' && typeof wb.y === 'number') { winOpts.x = wb.x; winOpts.y = wb.y; }
  win = new BrowserWindow(winOpts);
  if (wb.maximized) win.maximize();
  if (wb.fullScreen) win.setFullScreen(true);
  const emitWinState = () => {
    if (!win || win.isDestroyed()) return;
    try { win.webContents.send('win:state', { maximized: win.isMaximized(), fullScreen: win.isFullScreen(), nativeFrame }); } catch (_) {}
  };
  win.on('maximize', emitWinState);
  win.on('unmaximize', emitWinState);
  win.on('enter-full-screen', emitWinState);
  win.on('leave-full-screen', emitWinState);
  win.webContents.on('did-finish-load', emitWinState);
  win.on('closed', () => {
    stopMainClipPoll();
    if (clipWin && !clipWin.isDestroyed()) { try { clipWin.close(); } catch (_) {} clipWin = null; }
  });
  attachWindowBoundsPersistence(win, 'windowBounds', 1280, 860, 720, 480);
  // let the Options window list the fonts installed on this computer (nothing else is allowed)
  session.defaultSession.setPermissionCheckHandler((wc, perm) => perm === 'local-fonts');
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'local-fonts'));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (process.env.TIMOTHEOS_SCREENSHOT) {
    // test hook: run a script in the page, capture the window, then quit
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      try {
        if (process.env.TIMOTHEOS_SCRIPT) await win.webContents.executeJavaScript(fs.readFileSync(process.env.TIMOTHEOS_SCRIPT, 'utf8'));
        await new Promise(r => setTimeout(r, +(process.env.TIMOTHEOS_WAIT || 2500)));
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.TIMOTHEOS_SCREENSHOT, img.toPNG());
        if (guideWin && !guideWin.isDestroyed()) fs.writeFileSync(process.env.TIMOTHEOS_SCREENSHOT.replace(/\.png$/, '') + '-guide.png', (await guideWin.webContents.capturePage()).toPNG());
      } catch (e) { console.error('screenshot failed', e); }
      app.quit();
    }, 3000));
  }
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('unresponsive', () => recordCrashEvent('window-unresponsive', 'Renderer window stopped responding'));
  win.on('responsive', () => recordCrashEvent('window-responsive', 'Renderer window became responsive again'));
  win.webContents.on('render-process-gone', (ev, d) => recordCrashEvent('render-process-gone', `${d && d.reason ? d.reason : 'unknown'} (exitCode=${d && d.exitCode})`));
  // the menus are drawn in the page (renderer/titlebar.js) so they follow the skin; no native menu bar
  Menu.setApplicationMenu(null);
}

let crashState = {
  startedAt: new Date().toISOString(),
  cleanExit: false,
  pid: process.pid,
  platform: process.platform,
  arch: process.arch,
  events: [],
  renderer: null,
  prev: null
};
const crashFile = () => path.join(DATA_DIR(), 'crash-report.json');
function writeCrashFile() {
  try {
    const out = {
      startedAt: crashState.startedAt,
      updatedAt: new Date().toISOString(),
      cleanExit: !!crashState.cleanExit,
      pid: crashState.pid,
      platform: crashState.platform,
      arch: crashState.arch,
      events: crashState.events.slice(-30),
      renderer: crashState.renderer
    };
    fs.writeFileSync(crashFile(), JSON.stringify(out, null, 2), 'utf8');
  } catch (_) {}
}
function initCrashTracker() {
  try {
    if (fs.existsSync(crashFile())) {
      const prev = JSON.parse(fs.readFileSync(crashFile(), 'utf8'));
      if (prev && (!prev.cleanExit || (Array.isArray(prev.events) && prev.events.length))) crashState.prev = prev;
    }
  } catch (_) {}
  writeCrashFile();
}
function recordCrashEvent(kind, detail) {
  crashState.events.push({ at: new Date().toISOString(), kind, detail: String(detail || '').slice(0, 500) });
  if (crashState.events.length > 30) crashState.events.shift();
  writeCrashFile();
}
process.on('uncaughtException', err => recordCrashEvent('main-uncaughtException', err && (err.stack || err.message || err)));
process.on('unhandledRejection', reason => recordCrashEvent('main-unhandledRejection', reason && (reason.stack || reason.message || reason)));

const SKIN_BARS = { parchment: ['#ebe6db', '#2c2822', false], office: ['#dfe7f2', '#1d2633', false], sampaguita: ['#ffffff', '#1d2420', false],
  narra: ['#3b2a1e', '#f6ebdd', false], sepia: ['#e3d4b6', '#3a2e1f', false], slate: ['#16181b', '#e6e2d9', true], midnight: ['#0b101b', '#e4e9f5', true], dusk: ['#0f1318', '#e5e9ef', true],
  angled_slate: ['#121519', '#eef1f4', true], navy_paper: ['#1d2736', '#edf1f6', false], studio_gunmetal: ['#121210', '#f0ece3', true], frosted_slate: ['#13171d', '#f2f9ff', true], drafting_silver: ['#d3d3cf', '#141413', false] };
function titleBarColours() {
  const b = SKIN_BARS[(settings.appearance || {}).skin] || SKIN_BARS[settings.theme === 'dark' ? 'slate' : 'parchment'];
  nativeTheme.themeSource = b[2] ? 'dark' : 'light';
  return { color: b[0], symbolColor: b[1], height: 29 };
}

let clipWin = null;
let clipWinReady = false;
let pendingClipPayload = null;
let mainClipTimer = null;
let mainClipLast = null;

function syncMainClipPoll() {
  const on = !!(settings.clipmon && settings.clipmon.on);
  if (win && !win.isDestroyed() && win.webContents && typeof win.webContents.setBackgroundThrottling === 'function') {
    try { win.webContents.setBackgroundThrottling(!on); } catch (_) {}
  }
  if (!on) { stopMainClipPoll(); return; }
  if (mainClipTimer) return;
  try { mainClipLast = clipboard.readText() || ''; } catch (_) { mainClipLast = ''; }
  mainClipTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !(settings.clipmon && settings.clipmon.on)) return;
    let t = '';
    try { t = clipboard.readText() || ''; } catch (_) { return; }
    if (t === mainClipLast) return;
    mainClipLast = t;
    if (!t.trim()) return;
    try { win.webContents.send('clip:changed', t); } catch (_) {}
  }, 900);
}
function stopMainClipPoll() {
  if (mainClipTimer) { clearInterval(mainClipTimer); mainClipTimer = null; }
  mainClipLast = null;
}

function showClipWin(payload) {
  pendingClipPayload = payload || {};
  if (!clipWin || clipWin.isDestroyed()) {
    clipWinReady = false;
    const cwb = resolveWindowBounds(settings.clipWindowBounds, 440, 320, 320, 160);
    const rounded = !!(settings.appearance && settings.appearance.roundedWindow);
    const cOpts = {
      width: cwb.width, height: cwb.height, minWidth: 320, minHeight: 160,
      title: 'Timotheos – Clipboard Monitor',
      icon: appWindowIcon(),
      frame: false,
      transparent: rounded,
      roundedCorners: rounded,
      alwaysOnTop: true,
      skipTaskbar: false,
      resizable: true,
      show: false,
      backgroundColor: rounded ? '#00000000' : titleBarColours().color,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
    };
    if (typeof cwb.x === 'number' && typeof cwb.y === 'number') {
      cOpts.x = cwb.x; cOpts.y = cwb.y;
    } else {
      try {
        const wa = screen.getPrimaryDisplay().workArea;
        cOpts.x = Math.max(wa.x, wa.x + wa.width - cwb.width - 20);
        cOpts.y = Math.max(wa.y, wa.y + wa.height - cwb.height - 24);
      } catch (_) {}
    }
    clipWin = new BrowserWindow(cOpts);
    try { clipWin.setAlwaysOnTop(true, 'floating'); } catch (_) {}
    attachWindowBoundsPersistence(clipWin, 'clipWindowBounds', 440, 320, 320, 160);
    clipWin.loadFile(path.join(__dirname, 'renderer', 'clipmon.html'));
    clipWin.webContents.once('did-finish-load', () => {
      clipWinReady = true;
      if (!clipWin || clipWin.isDestroyed()) return;
      if (pendingClipPayload) {
        try { clipWin.webContents.send('clip:data', pendingClipPayload); } catch (_) {}
      }
      if (pendingClipPayload && pendingClipPayload.focus) clipWin.show();
      else clipWin.showInactive();
    });
    clipWin.on('closed', () => { clipWin = null; clipWinReady = false; });
    return true;
  }
  if (clipWinReady) {
    try { clipWin.webContents.send('clip:data', pendingClipPayload); } catch (_) {}
    try { clipWin.setAlwaysOnTop(true, 'floating'); } catch (_) {}
    if (pendingClipPayload && pendingClipPayload.focus) clipWin.show();
    else clipWin.showInactive();
  }
  return true;
}

let guideWin = null;
function openGuide(skin) {
  if (guideWin && !guideWin.isDestroyed()) { guideWin.focus(); return; }
  const gwb = resolveWindowBounds(settings.guideWindowBounds, 980, 820, 560, 400);
  const gOpts = {
    width: gwb.width, height: gwb.height, minWidth: 560, minHeight: 400, title: 'Timotheos – User Guide',
    icon: appWindowIcon(),
    titleBarStyle: 'hidden', titleBarOverlay: titleBarColours(), backgroundColor: (SKIN_BARS[(settings.appearance || {}).skin] || SKIN_BARS[settings.theme === 'dark' ? 'slate' : 'parchment'])[0],
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  };
  if (typeof gwb.x === 'number' && typeof gwb.y === 'number') { gOpts.x = gwb.x; gOpts.y = gwb.y; }
  guideWin = new BrowserWindow(gOpts);
  if (gwb.maximized) guideWin.maximize();
  attachWindowBoundsPersistence(guideWin, 'guideWindowBounds', 980, 820, 560, 400);
  guideWin.loadFile(path.join(__dirname, 'renderer', 'guide.html'), { query: { skin: skin || (settings.appearance && settings.appearance.skin) || '', theme: settings.theme === 'dark' ? 'dark' : 'light' } });
  guideWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  guideWin.on('closed', () => { guideWin = null; });
}

const popWins = new Map();
function openPopWin(label, relUrl, opts = {}) {
  const key = String(label || ('pop-' + Date.now().toString(36)));
  if (popWins.has(key)) {
    const existing = popWins.get(key);
    if (existing && !existing.isDestroyed()) { existing.focus(); return true; }
    popWins.delete(key);
  }
  const w = Math.max(400, Math.round(+opts.w || 540));
  const h = Math.max(360, Math.round(+opts.h || 640));
  const nativeFrame = process.platform === 'linux' && !!(settings.appearance && settings.appearance.nativeFrame);
  const pOpts = {
    width: w, height: h, minWidth: 360, minHeight: 300,
    title: 'Timotheos',
    icon: appWindowIcon(),
    frame: nativeFrame,
    backgroundColor: titleBarColours().color,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  };
  if (typeof opts.x === 'number' && typeof opts.y === 'number' && Number.isFinite(opts.x) && Number.isFinite(opts.y)) {
    pOpts.x = Math.round(opts.x); pOpts.y = Math.round(opts.y);
  }
  const pw = new BrowserWindow(pOpts);
  const emitPopState = () => {
    if (!pw || pw.isDestroyed()) return;
    try { pw.webContents.send('win:state', { maximized: pw.isMaximized(), fullScreen: pw.isFullScreen(), nativeFrame }); } catch (_) {}
  };
  pw.on('maximize', emitPopState);
  pw.on('unmaximize', emitPopState);
  pw.on('enter-full-screen', emitPopState);
  pw.on('leave-full-screen', emitPopState);
  pw.webContents.on('did-finish-load', emitPopState);
  popWins.set(key, pw);
  const qStr = String(relUrl || '').includes('?') ? String(relUrl).split('?')[1] : '';
  const query = {};
  if (qStr) {
    for (const [k, v] of new URLSearchParams(qStr).entries()) query[k] = v;
  }
  query.poplabel = key;
  pw.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query });
  pw.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  let bTimer = null;
  const sendBounds = () => {
    if (!pw || pw.isDestroyed() || !win || win.isDestroyed()) return;
    try {
      const b = pw.getBounds();
      win.webContents.send('pop:msg', { t: 'bounds', label: key, x: b.x, y: b.y, w: b.width, h: b.height });
    } catch (_) {}
  };
  pw.on('move', () => { clearTimeout(bTimer); bTimer = setTimeout(sendBounds, 200); });
  pw.on('resize', () => { clearTimeout(bTimer); bTimer = setTimeout(sendBounds, 200); });
  pw.on('closed', () => {
    clearTimeout(bTimer);
    popWins.delete(key);
    if (!pw.__redocking && win && !win.isDestroyed()) {
      try { win.webContents.send('pop:msg', { t: 'closed', label: key }); } catch (_) {}
    }
  });
  return true;
}

const dlgWins = new Map();
function openDialogWin(dlg, arg, opts = {}) {
  const key = String(dlg || 'options');
  if (dlgWins.has(key)) {
    const existing = dlgWins.get(key);
    if (existing && !existing.isDestroyed()) { existing.focus(); return true; }
    dlgWins.delete(key);
  }
  const sizes = {
    options: [880, 650], props: [820, 600], copyVerses: [760, 560],
    downloadModules: [740, 580], checkUpdates: [540, 480], about: [540, 500],
    keys: [660, 560], panels: [560, 580],
  };
  const def = sizes[key] || [680, 540];
  const w = Math.max(420, Math.round(+opts.w || def[0]));
  const h = Math.max(320, Math.round(+opts.h || def[1]));
  const dOpts = {
    width: w, height: h, minWidth: 380, minHeight: 280,
    title: 'Timotheos',
    icon: appWindowIcon(),
    titleBarStyle: 'hidden', titleBarOverlay: titleBarColours(),
    backgroundColor: titleBarColours().color,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  };
  if (typeof opts.x === 'number' && typeof opts.y === 'number' && Number.isFinite(opts.x) && Number.isFinite(opts.y)) {
    dOpts.x = Math.round(opts.x); dOpts.y = Math.round(opts.y);
  }
  const dw = new BrowserWindow(dOpts);
  dlgWins.set(key, dw);
  const query = { dlg: key };
  if (arg != null && arg !== '') query.arg = String(arg);
  dw.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query });
  dw.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  dw.on('closed', () => { dlgWins.delete(key); });
  return true;
}

async function doImport(paths, opts) {
  // the import window shows how far it is (import:progress)
  const send = d => { try { if (win && !win.isDestroyed?.()) win.webContents.send('import:progress', d); } catch (e) { /* no window */ } };
  send({ step: 'start', done: 0, total: paths.length, name: '' });
  lib.releaseUnder(MODULES_DIR());
  const results = await importFiles(paths, MODULES_DIR(), settings, userData, send, opts || {});
  send({ step: 'scan', done: results.length, total: results.length, name: '' });
  const list = await rescanAll();
  return { results, list };
}

function handle(name, fn) {
  ipcMain.handle(name, async (e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (err) { return { ok: false, error: err.message || String(err) }; }
  });
}

app.whenReady().then(async () => {
  settings = loadSettings();
  if (process.env.TIMOTHEOS_MODULES && !settings.moduleFolders.includes(process.env.TIMOTHEOS_MODULES)) settings.moduleFolders.push(process.env.TIMOTHEOS_MODULES);
  fs.mkdirSync(MODULES_DIR(), { recursive: true });
  lib = new Library(settings, { extraFolders: [MODULES_DIR()], cacheFile: path.join(app.getPath('userData'), 'module-cache.json') });
  lib.setHidden(settings.hiddenModules || []);
  xrefs = new Xrefs(USER_XREFS());
  userData = new UserData(path.join(app.getPath('userData'), 'my-study-data.json'));
  userData.moveTopicalOnce();   // notes with a topic go into My Topical Verses, once
  lib.setNotebook(() => userData.get().topical);   // My Topical Verses (lib/notebook.js)
  await rescanAll();

  handle('settings:get', () => Object.assign({}, settings, { portable: process.env.TIMOTHEOS_IS_PORTABLE === '1', userDataDir: app.getPath('userData'), defaultModulesDir: DEFAULT_MODULES_DIR(), workingModulesDir: settings.workingModulesDir || '', appDir: app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(), version: app.getVersion() }));
  ipcMain.handle('win:titlebar', (e, c) => {
    try {
      nativeTheme.themeSource = c.dark ? 'dark' : 'light';
      for (const w of BrowserWindow.getAllWindows()) if (w !== win && w.setTitleBarOverlay) w.setTitleBarOverlay({ color: c.color, symbolColor: c.symbolColor, height: 29 });
      return { ok: true };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('win:control', (e, act) => {
    const w = BrowserWindow.fromWebContents(e.sender) || win;
    if (!w || w.isDestroyed()) return { ok: false };
    if (act === 'min') w.minimize();
    else if (act === 'max') { if (w.isMaximized()) w.unmaximize(); else w.maximize(); }
    else if (act === 'close') w.close();
    return { ok: true, maximized: !w.isDestroyed() && w.isMaximized() };
  });
  handle('win:openPop', (label, relUrl, opts) => openPopWin(label, relUrl, opts || {}));
  handle('win:closeAllPops', () => {
    for (const pw of [...popWins.values()]) {
      if (pw && !pw.isDestroyed()) {
        pw.__redocking = true;
        try { pw.close(); } catch (_) {}
      }
    }
    popWins.clear();
    return true;
  });
  handle('tv:start', async opts => {
    if (!tvServer) tvServer = require('./lib/tv-server').createTvServer(path.join(__dirname, 'renderer', 'tv-slide.html'));
    return await tvServer.start(opts || {});
  });
  handle('tv:stop', async () => {
    if (tvWin && !tvWin.isDestroyed()) { try { tvWin.close(); } catch (_) {} tvWin = null; }
    return tvServer ? await tvServer.stop() : { running: false, port: 0, urls: [], primaryUrl: '', clients: 0 };
  });
  handle('tv:update', slide => (tvServer ? tvServer.update(slide) : { running: false }));
  handle('tv:setAudio', (id, wavPath) => (tvServer ? tvServer.setAudio(id, wavPath) : { running: false }));
  handle('tv:status', () => (tvServer ? tvServer.status() : { running: false, port: 0, urls: [], primaryUrl: '', clients: 0 }));
  handle('tv:openLocal', async () => {
    if (!tvServer) tvServer = require('./lib/tv-server').createTvServer(path.join(__dirname, 'renderer', 'tv-slide.html'));
    const st = tvServer.status().running ? tvServer.status() : await tvServer.start({ port: 8765 });
    const url = st.localUrl || st.primaryUrl;
    if (!url) return false;
    if (tvWin && !tvWin.isDestroyed()) { tvWin.focus(); return true; }
    tvWin = new BrowserWindow({
      width: 1280, height: 720, backgroundColor: '#060d1a',
      title: 'Timotheos · TV Presentation',
      autoHideMenuBar: true,
      icon: appWindowIcon(),
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });
    tvWin.on('closed', () => { tvWin = null; });
    tvWin.loadURL(url);
    return true;
  });
  handle('report:read', () => ({ prev: crashState.prev, current: { startedAt: crashState.startedAt, events: crashState.events }, file: crashFile() }));
  handle('report:write', payload => { if (payload && typeof payload === 'object') { crashState.renderer = payload; writeCrashFile(); } return true; });
  handle('report:openFolder', () => {
    const f = crashFile();
    if (fs.existsSync(f) && shell.showItemInFolder) shell.showItemInFolder(f);
    else shell.openPath(DATA_DIR());
    return f;
  });
  ipcMain.handle('win:dockBackPop', (e, payload) => {
    const data = Object.assign({ t: 'dockBack' }, payload || {});
    if (win && !win.isDestroyed()) {
      try { win.webContents.send('pop:msg', data); } catch (_) {}
      try { if (win.isMinimized()) win.restore(); win.focus(); } catch (_) {}
    }
    const pw = BrowserWindow.fromWebContents(e.sender);
    if (pw && pw !== win && !pw.isDestroyed()) {
      pw.__redocking = true;
      try { pw.close(); } catch (_) {}
    }
    return { ok: true, data: true };
  });
  handle('win:openDialog', (dlg, arg, opts) => openDialogWin(dlg, arg, opts || {}));
  ipcMain.handle('win:icon', (e, variant) => {
    try {
      const v = String(variant || '').trim().toLowerCase();
      if (!VALID_LOGOS.has(v)) return { ok: false, error: 'Unknown icon variant' };
      const img = appWindowIcon(v);
      if (img) {
        for (const w of BrowserWindow.getAllWindows()) {
          if (w && !w.isDestroyed() && typeof w.setIcon === 'function') w.setIcon(img);
        }
      }
      return { ok: true };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  handle('app:cmd', (cmd, arg) => {
    const w = win;
    if (cmd === 'quit') app.quit();
    else if (cmd === 'devtools') w.webContents.toggleDevTools();
    else if (cmd === 'modulesFolder') { fs.mkdirSync(MODULES_DIR(), { recursive: true }); if (shell.showItemInFolder) shell.showItemInFolder(MODULES_DIR()); else shell.openPath(MODULES_DIR()); }
    else if (cmd === 'guide') openGuide(arg);
    else if (cmd === 'front') { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
    else if (cmd === 'minimize') BrowserWindow.getFocusedWindow() && BrowserWindow.getFocusedWindow().minimize();
    return true;
  });
  ipcMain.handle('settings:set', async (ev, patch) => {
    try {
      if (patch && typeof patch === 'object') {
        if (patch.appearance && settings.appearance) {
          const mergedColors = Object.assign({}, settings.appearance.colors || {}, patch.appearance.colors || {});
          const mergedZoom = Object.assign({}, settings.appearance.zoom || {}, patch.appearance.zoom || {});
          patch = Object.assign({}, patch, { appearance: Object.assign({}, settings.appearance, patch.appearance, { colors: mergedColors, zoom: mergedZoom }) });
        }
        if (patch.show && settings.show) {
          patch = Object.assign({}, patch, { show: Object.assign({}, settings.show, patch.show) });
        }
        Object.assign(settings, patch);
      }
      // [F1] Keep canon.js order in sync whenever apocryphaPlacement changes
      if (patch && patch.apocryphaPlacement) canon.setOrder(patch.apocryphaPlacement);
      if (patch && Object.keys(patch).some(k => !syncLib.LOCAL_ONLY_KEYS.has(k))) {
        settings.sync = Object.assign({ enabled: false, provider: 'gdrive', mode: 'folder', autoSync: true }, settings.sync || {}, { localUpdatedAt: new Date().toISOString() });
      }
      if (patch && 'clipmon' in patch) syncMainClipPoll();
      saveSettings();
      for (const bw of BrowserWindow.getAllWindows()) {
        if (bw && !bw.isDestroyed() && bw.webContents && bw.webContents !== ev.sender) {
          try { bw.webContents.send('settings:changed', settings); } catch (_) {}
        }
      }
      return { ok: true, data: settings };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
  handle('settings:flush', patch => {
    if (patch && typeof patch === 'object') {
      if (patch.appearance && settings.appearance) {
        const mergedColors = Object.assign({}, settings.appearance.colors || {}, patch.appearance.colors || {});
        const mergedZoom = Object.assign({}, settings.appearance.zoom || {}, patch.appearance.zoom || {});
        patch = Object.assign({}, patch, { appearance: Object.assign({}, settings.appearance, patch.appearance, { colors: mergedColors, zoom: mergedZoom }) });
      }
      if (patch.show && settings.show) {
        patch = Object.assign({}, patch, { show: Object.assign({}, settings.show, patch.show) });
      }
      Object.assign(settings, patch);
    }
    saveSettings(true);
    return true;
  });
  // Firefox themes installed in this user's Firefox: copied into the data folder and offered as skins
  const FXDIR = () => path.join(app.getPath('userData'), 'firefox-themes');
  handle('fx:import', () => { const fx = require('./lib/fxthemes'); const r = fx.importInstalled(require('os').homedir(), process.platform, process.env, FXDIR()); return Object.assign(r, { list: fx.list(FXDIR()) }); });
  handle('fx:list', () => require('./lib/fxthemes').list(FXDIR()));
  handle('fx:remove', id => { fs.rmSync(path.join(FXDIR(), String(id).replace(/[^A-Za-z0-9._@-]+/g, '_')), { recursive: true, force: true }); return require('./lib/fxthemes').list(FXDIR()); });
  // Timotheos Modular Add-ons (.tmskin, .tmfont, .tmx, .tmpkg)
  const ADDONSDIR = () => path.join(app.getPath('userData'), 'addons');
  handle('addons:list', () => require('./lib/addons').list(ADDONSDIR()));
  handle('addons:installDialog', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Install Timotheos Add-on',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Timotheos Add-ons & SVG Icon Packs', extensions: ['tmskin', 'tmfont', 'tmx', 'tmpkg', 'zip'] },
        { name: 'Skin & Theme Packs (.tmskin)', extensions: ['tmskin'] },
        { name: 'Font Packs (.tmfont)', extensions: ['tmfont'] },
        { name: 'Extensions (.tmx)', extensions: ['tmx'] },
        { name: 'Bundles (.tmpkg)', extensions: ['tmpkg'] }
      ]
    });
    if (r.canceled || !r.filePaths.length) return { canceled: true, installed: [], list: require('./lib/addons').list(ADDONSDIR()) };
    const addons = require('./lib/addons');
    const installed = [], errors = [];
    for (const p of r.filePaths) {
      try { installed.push(...addons.installFile(p, ADDONSDIR())); }
      catch (e) { errors.push({ file: path.basename(p), error: e.message || String(e) }); }
    }
    return { canceled: false, installed, errors, list: addons.list(ADDONSDIR()) };
  });
  handle('addons:installFiles', paths => {
    const addons = require('./lib/addons');
    const installed = [], errors = [];
    for (const p of (Array.isArray(paths) ? paths : [paths])) {
      try { installed.push(...addons.installFile(p, ADDONSDIR())); }
      catch (e) { errors.push({ file: path.basename(String(p)), error: e.message || String(e) }); }
    }
    return { installed, errors, list: addons.list(ADDONSDIR()) };
  });
  handle('addons:setEnabled', (id, on) => require('./lib/addons').setEnabled(id, on, ADDONSDIR()));
  handle('addons:remove', id => require('./lib/addons').remove(id, ADDONSDIR()));
  handle('modules:list', () => lib.list());
  handle('modules:rescan', async () => {
    await scanArchiveFolders({ forceMissing: false });
    return await rescanAll();
  });
  handle('modules:addFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a folder with theWord or e-Sword modules', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    if (!settings.moduleFolders.includes(r.filePaths[0])) settings.moduleFolders.push(r.filePaths[0]);
    saveSettings();
    await scanArchiveFolders({ forceMissing: true });
    return await rescanAll();
  });
  handle('modules:removeFolder', p => {
    settings.moduleFolders = settings.moduleFolders.filter(x => x !== p);
    settings.archiveSeen = clearArchiveSeenUnder(settings.archiveSeen, p).seen;
    saveSettings();
    return rescanAll();
  });
  handle('modules:importDialog', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Import modules or documents', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'All files', extensions: ['*'] }],
    });
    if (r.canceled || !r.filePaths.length) return null;
    return doImport(r.filePaths);
  });
  handle('modules:import', (paths, opts) => doImport(paths || [], opts));
  handle('modules:removeImported', async file => {
    const root = path.resolve(MODULES_DIR());
    const lf = lib.linkFileOf && lib.linkFileOf(file);
    if (lf && path.resolve(lf).startsWith(root + path.sep)) {
      lib.release(file);
      try { fs.unlinkSync(lf); } catch (e) { await shell.trashItem(lf); }
      return rescanAll();
    }
    if (!path.resolve(file).startsWith(root + path.sep)) throw new Error('Only modules imported into Timotheos can be removed here.');
    lib.release(file);
    await shell.trashItem(file);
    return rescanAll();
  });
  // Options → Modules: take a module out of the lists (the file stays), or permanently delete its file/folder from disk
  handle('modules:setHidden', ids => { settings.hiddenModules = [...new Set(ids || [])]; saveSettings(); lib.setHidden(settings.hiddenModules); return rescanAll(); });
  handle('modules:locateFolder', id => {
    const file = lib.fileOf(id);
    if (!file || !fs.existsSync(file)) throw new Error('The file of this module is not there any more.');
    if (shell.showItemInFolder) shell.showItemInFolder(file);
    else shell.openPath(fs.statSync(file).isDirectory() ? file : path.dirname(file));
    return fs.statSync(file).isDirectory() ? file : path.dirname(file);
  });
  handle('modules:deleteFile', async id => {
    const file = lib.fileOf(id);
    const linkFile = lib.linkFileOf && lib.linkFileOf(file);
    if (!file || (!fs.existsSync(file) && !(linkFile && fs.existsSync(linkFile)))) {
      throw new Error('The file of this module is not there any more.');
    }
    lib.release(file);
    if (fs.existsSync(file)) {
      try { await shell.trashItem(file); }
      catch (err) { throw new Error('Could not move the file to Trash: ' + (err && err.message ? err.message : file)); }
    }
    if (fs.existsSync(file)) throw new Error('Could not move the file to Trash: ' + file);
    if (linkFile && fs.existsSync(linkFile)) {
      try { await shell.trashItem(linkFile); } catch (e) {}
    }
    const orderFile = file + '.order';
    if (fs.existsSync(orderFile)) {
      try { await shell.trashItem(orderFile); } catch (e) {}
    }
    settings.archiveSeen = markArchiveDestDeleted(settings.archiveSeen, file).seen;
    if (linkFile) settings.archiveSeen = markArchiveDestDeleted(settings.archiveSeen, linkFile).seen;
    settings.hiddenModules = (settings.hiddenModules || []).filter(x => x !== id);
    saveSettings();
    lib.setHidden(settings.hiddenModules);
    return rescanAll();
  });
  handle('modules:importedFolder', () => MODULES_DIR());
  handle('modules:setWorkingDir', async dirArg => {
    let chosen = null;
    if (dirArg === '__reset__') {
      settings.workingModulesDir = '';
      chosen = DEFAULT_MODULES_DIR();
    } else if (typeof dirArg === 'string' && dirArg.trim()) {
      chosen = path.resolve(dirArg.trim());
      settings.workingModulesDir = chosen;
    } else {
      const r = await dialog.showOpenDialog(win, {
        title: 'Choose working modules directory',
        defaultPath: MODULES_DIR(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (r.canceled || !r.filePaths || !r.filePaths[0]) return null;
      chosen = path.resolve(r.filePaths[0]);
      settings.workingModulesDir = chosen === path.resolve(DEFAULT_MODULES_DIR()) ? '' : chosen;
    }
    fs.mkdirSync(MODULES_DIR(), { recursive: true });
    lib.extraFolders = [MODULES_DIR()];
    saveSettings(true);
    await scanArchiveFolders({ forceMissing: false });
    const list = await rescanAll();
    return { dir: MODULES_DIR(), isCustom: !!settings.workingModulesDir, list };
  });
  // Multi-device PC config sync (Google Drive / Gmail, Dropbox, Microsoft OneDrive)
  const SYNC_TOKENS_FILE = () => path.join(app.getPath('userData'), 'sync-tokens.json');
  const readSyncTokens = () => { try { return JSON.parse(fs.readFileSync(SYNC_TOKENS_FILE(), 'utf8')); } catch (e) { return {}; } };
  const writeSyncTokens = t => { const f = SYNC_TOKENS_FILE(); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(t, null, 2), 'utf8'); };
  const syncCfg = () => Object.assign({ enabled: false, provider: 'gdrive', mode: 'folder', folder: '', autoSync: true, lastSyncAt: '', lastDevice: '', lastAction: '', localUpdatedAt: '', clientIds: {}, clientSecrets: {} }, settings.sync || {});
  const syncHttpReq = async (method, url, headers, body) => {
    if (shell.netRequest) return await shell.netRequest(method, url, headers || {}, body || '');
    const res = await fetch(url, { method, headers: headers || {}, body: (method === 'GET' || method === 'HEAD') ? undefined : (body || '') });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 240)}`);
    return { status: res.status, body: text };
  };
  handle('sync:status', async () => {
    const cfg = syncCfg(), toks = readSyncTokens();
    return { cfg, signedIn: { gdrive: !!(toks.gdrive && toks.gdrive.refreshToken), dropbox: !!(toks.dropbox && toks.dropbox.refreshToken), onedrive: !!(toks.onedrive && toks.onedrive.refreshToken) }, detected: await syncLib.detectCloudFoldersAsync() };
  });
  handle('sync:detectFolders', () => syncLib.detectCloudFoldersAsync());
  handle('sync:chooseFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose your Google Drive, Dropbox, or OneDrive folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return r.filePaths[0];
  });
  handle('sync:saveConfig', patch => {
    settings.sync = Object.assign(syncCfg(), patch || {});
    saveSettings();
    return { cfg: settings.sync };
  });
  handle('sync:signOut', provider => {
    const toks = readSyncTokens();
    if (provider) delete toks[provider]; else for (const k of Object.keys(toks)) delete toks[k];
    writeSyncTokens(toks);
    return { ok: true };
  });
  handle('sync:oauthSignIn', async (provider, clientId, clientSecret) => {
    if (!shell.oauthAuth) throw new Error('Direct browser OAuth sign-in is only supported in the desktop app.');
    const cfg = syncCfg();
    const cid = String(clientId || (cfg.clientIds && cfg.clientIds[provider]) || '').trim();
    const csec = String(clientSecret || (cfg.clientSecrets && cfg.clientSecrets[provider]) || '').trim();
    const pkce = syncLib.createPkcePair();
    const tpl = syncLib.buildAuthUrl(provider, { clientId: cid, redirectUri: '__REDIRECT_URI__', challenge: pkce.challenge, state: pkce.state }).replace(encodeURIComponent('__REDIRECT_URI__'), '__REDIRECT_URI__');
    const cb = await shell.oauthAuth(tpl, 180);
    if (cb.state !== pkce.state) throw new Error('OAuth state mismatch. Please try again.');
    const tok = await syncLib.exchangeOAuthCode(provider, { clientId: cid, clientSecret: csec, code: cb.code, redirectUri: cb.redirectUri, verifier: pkce.verifier }, syncHttpReq);
    const all = readSyncTokens();
    all[provider] = tok;
    writeSyncTokens(all);
    cfg.provider = provider;
    cfg.mode = 'account';
    cfg.enabled = true;
    cfg.clientIds = Object.assign({}, cfg.clientIds || {}, { [provider]: cid });
    if (csec) cfg.clientSecrets = Object.assign({}, cfg.clientSecrets || {}, { [provider]: csec });
    settings.sync = cfg;
    saveSettings();
    return { ok: true, cfg };
  });
  handle('sync:run', async direction => {
    const cfg = syncCfg();
    if (!cfg.enabled && direction === 'auto') return { action: 'disabled' };
    const dir = direction || 'auto';
    let res;
    if (cfg.mode === 'account') {
      const toks = readSyncTokens();
      let tok = toks[cfg.provider];
      if (!tok || !tok.accessToken) throw new Error(`Sign in to ${syncLib.PROVIDERS[cfg.provider].name} first.`);
      const cid = (cfg.clientIds && cfg.clientIds[cfg.provider]) || '';
      const csec = (cfg.clientSecrets && cfg.clientSecrets[cfg.provider]) || '';
      if (!tok.expiresAt || Date.now() >= tok.expiresAt) {
        tok = await syncLib.refreshOAuthToken(cfg.provider, { clientId: cid, clientSecret: csec, refreshToken: tok.refreshToken }, syncHttpReq);
        toks[cfg.provider] = tok; writeSyncTokens(toks);
      }
      res = await syncLib.syncWithCloud(cfg.provider, tok.accessToken, settings, syncHttpReq, { direction: dir, localUpdatedAt: cfg.localUpdatedAt, lastSyncAt: cfg.lastSyncAt });
    } else {
      if (!cfg.folder) throw new Error('Choose a Google Drive, Dropbox, or OneDrive folder first.');
      res = await syncLib.syncWithFolderAsync(settings, cfg.folder, { direction: dir, localUpdatedAt: cfg.localUpdatedAt, lastSyncAt: cfg.lastSyncAt });
    }
    if (res.action === 'pulled' && res.settings) {
      settings = Object.assign(res.settings, { sync: Object.assign(cfg, { lastSyncAt: res.updatedAt, lastDevice: res.device || '', lastAction: 'pulled', localUpdatedAt: res.updatedAt }) });
      if (settings.apocryphaPlacement) canon.setOrder(settings.apocryphaPlacement);
      saveSettings();
      return { action: 'pulled', updatedAt: res.updatedAt, device: res.device, settings };
    }
    settings.sync = Object.assign(cfg, { lastSyncAt: res.updatedAt || new Date().toISOString(), lastDevice: res.device || '', lastAction: res.action });
    saveSettings();
    return { action: res.action, updatedAt: settings.sync.lastSyncAt, device: settings.sync.lastDevice, settings };
  });

  handle('modules:describe', () => lib.describeAll());
  handle('book:open', id => lib.bookOpen(id));
  handle('book:about', id => lib.bookAbout(id));
  // module properties, compacting/compressing (lib/modprops.js); the module is closed first
  handle('mod:props', id => modprops.read(lib.fileOf(id)));
  handle('mod:save', async (id, changes, aboutHtml) => { const f = lib.fileOf(id); lib.release(f); return modprops.write(f, changes, aboutHtml); });
  handle('mod:compress', async (id, opts) => { const f = lib.fileOf(id); lib.release(f); return modprops.compress(f, opts || {}); });
  handle('mod:restore', async id => { const f = lib.fileOf(id); lib.release(f); return modprops.restore(f); });
  // Create verse links (0.6.75): write=false only counts and shows examples; write=true makes the links (a backup is kept, or a new copy is made)
  handle('mod:verselinks', async (id, opts, write) => {
    const f = lib.fileOf(id), vl = require('./lib/verselinks');
    if (!write) return vl.scan(f, opts || {});
    lib.release(f);
    const r = await vl.apply(f, opts || {});
    if (r.file && r.file !== f) r.list = await rescanAll();
    return r;
  });
  // [A1-A4] User module creation and authoring
  handle('usermod:create', async opts => {
    const dir = path.join(MODULES_DIR(), 'theWord');
    fs.mkdirSync(dir, { recursive: true });
    const created = await usermod.createModule(opts, dir);
    const list = await rescanAll();
    return { created, id: 'bm:' + created.name, list };
  });
  handle('usermod:saveCmt', async (id, ref, html) => {
    const f = lib.fileOf(id); lib.release(f);
    const res = await usermod.saveCommentaryEntry(f, ref, html);
    await lib.openBook(id);
    return res;
  });
  handle('usermod:saveTopic', async (id, topic) => {
    const f = lib.fileOf(id); lib.release(f);
    const res = await usermod.saveTopic(f, topic);
    await lib.openBook(id);
    return res;
  });
  handle('usermod:renameTopic', async (id, tid, subject) => {
    const f = lib.fileOf(id); lib.release(f);
    const res = await usermod.renameTopic(f, tid, subject);
    await lib.openBook(id);
    return res;
  });
  handle('usermod:moveTopic', async (id, tid, d) => {
    const f = lib.fileOf(id); lib.release(f);
    const res = await usermod.moveTopic(f, tid, d);
    await lib.openBook(id);
    return res;
  });
  handle('usermod:deleteTopic', async (id, tid) => {
    const f = lib.fileOf(id); lib.release(f);
    const res = await usermod.deleteTopic(f, tid);
    await lib.openBook(id);
    return res;
  });
  handle('usermod:exportNotes', async (opts = {}) => {
    const dir = path.join(MODULES_DIR(), 'theWord');
    fs.mkdirSync(dir, { recursive: true });
    const safe = ((opts.title || 'My Timotheos Notes').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'My Timotheos Notes') + '.cmt.twm';
    const dest = opts.saveDialog ? (await dialog.showSaveDialog(win, { defaultPath: safe, filters: [{ name: 'theWord Commentary (.cmt.twm)', extensions: ['cmt.twm', 'twm'] }] })).filePath : path.join(dir, safe);
    if (!dest) return null;
    lib.release(dest);
    const res = await usermod.exportNotesToCommentary(userData.get().notes, dest, opts);
    const list = await rescanAll();
    return { ...res, id: 'bm:' + path.basename(dest), list };
  });
  handle('usermod:exportNotebook', async (opts = {}) => {
    const dir = path.join(MODULES_DIR(), 'theWord');
    fs.mkdirSync(dir, { recursive: true });
    const safe = ((opts.title || 'My Topical Verses').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'My Topical Verses') + '.dct.twm';
    const dest = opts.saveDialog ? (await dialog.showSaveDialog(win, { defaultPath: safe, filters: [{ name: 'theWord Dictionary (.dct.twm)', extensions: ['dct.twm', 'twm'] }] })).filePath : path.join(dir, safe);
    if (!dest) return null;
    lib.release(dest);
    const res = await usermod.exportNotebookToDictionary(userData.get().topical, dest, opts);
    const list = await rescanAll();
    return { ...res, id: 'bm:' + path.basename(dest), list };
  });
  // [D4] Export theWord Verse Lists (.vsls.twm) & Reading Plans (.rdp.twm)
  handle('twstudy:exportVsls', async (name, listsObj) => {
    const safe = (String(name || 'My Verses').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'My Verses') + '.vsls.twm';
    const r = await dialog.showSaveDialog(win, { defaultPath: safe, filters: [{ name: 'theWord Verse List (.vsls.twm)', extensions: ['vsls.twm', 'twm'] }] });
    if (r.canceled || !r.filePath) return null;
    const buf = await twstudy.exportVerseLists(listsObj, name);
    fs.writeFileSync(r.filePath, buf);
    return r.filePath;
  });
  handle('twstudy:exportRdp', async plan => {
    const safe = (String((plan && plan.name) || 'Reading Plan').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Reading Plan') + '.rdp.twm';
    const r = await dialog.showSaveDialog(win, { defaultPath: safe, filters: [{ name: 'theWord Reading Plan (.rdp.twm)', extensions: ['rdp.twm', 'twm'] }] });
    if (r.canceled || !r.filePath) return null;
    const buf = await twstudy.exportReadingPlan(plan);
    fs.writeFileSync(r.filePath, buf);
    return r.filePath;
  });
  handle('book:topics', id => lib.bookTopics(id));
  handle('book:search', (id, q) => lib.bookSearch(id, q));
  // clipboard monitor: the copied text, and the Bible references in it
  handle('clip:read', () => clipboard.readText());
  handle('clip:show', payload => showClipWin(payload));
  handle('clip:close', () => { if (clipWin && !clipWin.isDestroyed()) clipWin.hide(); return true; });
  handle('clip:action', action => {
    if (action && action.type === 'go' && win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
    if (win && !win.isDestroyed()) {
      try { win.webContents.send('clip:action', action || {}); } catch (_) {}
    }
    return true;
  });
  syncMainClipPoll();
  handle('refs:find', text => require('./lib/refs').findRefs(String(text || '').slice(0, 20000)));
  // export of topics: Word (.docx, a ZIP of XML files), .rtf, .html, .txt
  handle('export:save', async (name, fmt, data) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }] });
    if (r.canceled || !r.filePath) return null;
    const buf = fmt === 'docx' ? require('./lib/zip').write(data) : Buffer.from(String(data), 'utf8');
    fs.writeFileSync(r.filePath, buf); return r.filePath;
  });
  // Book search (all commentaries, dictionaries, books…): one at a time; a new search stops the one before
  let bsToken = 0;
  ipcMain.handle('bsearch', async (e, q, o) => {
    const my = ++bsToken;
    try { return { ok: true, data: await require('./lib/booksearch').run(lib, q, o || {}, t => { if (my === bsToken && !e.sender.isDestroyed()) e.sender.send('bsearch:progress', t); }, () => my !== bsToken) }; }
    catch (err) { return { ok: false, error: err.message || String(err) }; }
  });
  handle('book:topic', (id, tid) => lib.bookTopic(id, tid));
  handle('book:lookup', (id, key) => lib.bookLookup(id, key));
  handle('cmt:verse', (b, c, v) => lib.commentaries(b, c, v));
  handle('cmt:marks', (b, c) => lib.commentaryMarks(b, c));
  handle('word:lookup', (w, fuzzy) => lib.wordLookup(w, fuzzy !== false));
  handle('dev:today', (m, d) => lib.devotionsToday(m, d));
  handle('xrefs:chapter', (b, c) => xrefs.chapter(b, c, settings.show.xrefsBack !== false));
  handle('xrefs:add', (from, to) => xrefs.add(from, to));
  handle('xrefs:remove', (from, to) => xrefs.remove(from, to));
  handle('xrefs:sets', () => xrefs.list());
  handle('xrefs:enable', (i, on) => { xrefs.setEnabled(i, on); settings.xrefsDisabled = xrefs.list().filter(s => s.disabled).map(s => s.file); saveSettings(); return xrefs.list(); });
  handle('bible:info', (id, o) => lib.info(id, o));
  handle('bible:nav', ids => lib.navigation(ids));
  handle('bible:chapter', (ids, b, c) => lib.chapter(ids, b, c));
  handle('search', (ids, q, opts) => lib.search(ids, q, opts));
  handle('search:describe', (q, opts) => searchLib.describe(q, opts));
  handle('search:ranges', () => searchLib.PREDEFINED.map(([id, label]) => ({ id, label })));
  handle('search:checkRange', text => { const r = searchLib.parseRange(text, settings.apocryphaPlacement); return { ok: !r.errors.length && r.ranges.length > 0, errors: r.errors }; });
  // Back up / restore the study data as one file (studybackup.js). Restoring first keeps a copy of what was here.
  handle('study:backup', async () => {
    const sb = require('./lib/studybackup');
    const name = 'Timotheos study ' + new Date().toISOString().slice(0, 10) + '.timotheos.json';
    const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: 'Timotheos study backup (.json)', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, sb.pack(userData.get(), app.getVersion()));
    return { path: r.filePath, counts: sb.counts(userData.get()) };
  });
  handle('study:restoreRead', async () => {
    const sb = require('./lib/studybackup');
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Timotheos study backup (.json, or zipped: .zip .7z .gz .xz …)', extensions: ['json', 'zip', '7z', 'rar', 'tar', 'tgz', 'gz', 'bz2', 'xz', 'zst'] }, { name: 'All files', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return null;
    const b = sb.read(await backupText(r.filePaths[0]));
    return { path: r.filePaths[0], made: b.made, counts: b.counts, here: sb.counts(userData.get()) };
  });
  handle('study:restoreApply', async (file, mode) => {
    const sb = require('./lib/studybackup');
    const b = sb.read(await backupText(String(file)));
    const cur = userData.get();
    const keep = userData.file.replace(/\.json$/, '') + '.before-restore-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    try { fs.writeFileSync(keep, JSON.stringify(cur)); } catch (e) { throw new Error('The study data here could not be set aside first, so nothing was restored.'); }
    const next = mode === 'replace' ? Object.assign({}, cur, b.data) : sb.merge(cur, b.data);
    for (const k of sb.KEYS) if (next[k] !== undefined) userData.data[k] = next[k];
    userData.save();
    return { counts: sb.counts(userData.get()), kept: path.basename(keep) };
  });
  // Full Timotheos Backup & Restore (.tmbak: settings, study data, user modules, optional add-ons & imported modules)
  const fullBackupCtx = () => ({
    settings,
    userData: userData.get(),
    lib,
    userDataDir: app.getPath('userData'),
    importedDir: MODULES_DIR(),
    addonsDir: ADDONSDIR(),
    appVersion: app.getVersion(),
    applySettings: next => {
      settings = Object.assign({}, next);
      if (settings.apocryphaPlacement) canon.setOrder(settings.apocryphaPlacement);
      saveSettings(true);
    },
    applyUserData: next => {
      const sb = require('./lib/studybackup');
      for (const k of sb.KEYS) if (next[k] !== undefined) userData.data[k] = next[k];
      userData.save();
    }
  });
  handle('backup:localSave', async opts => {
    const fb = require('./lib/fullbackup');
    const defName = `Timotheos-Backup_${fb.stampNow()}.tmbak`;
    const r = await dialog.showSaveDialog(win, {
      title: 'Save Timotheos Full Backup',
      defaultPath: defName,
      filters: [{ name: 'Timotheos Full Backup (.tmbak)', extensions: ['tmbak'] }]
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    const packed = fb.packBackup(fullBackupCtx(), opts || {});
    await fs.promises.writeFile(r.filePath, packed.buffer);
    return { canceled: false, path: r.filePath, counts: packed.counts, sizeBytes: packed.sizeBytes };
  });
  handle('backup:localInspect', async () => {
    const fb = require('./lib/fullbackup');
    const r = await dialog.showOpenDialog(win, {
      title: 'Choose a Timotheos Full Backup (.tmbak)',
      properties: ['openFile'],
      filters: [{ name: 'Timotheos Full Backup (.tmbak)', extensions: ['tmbak', 'zip'] }]
    });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return { canceled: true };
    const buf = await fs.promises.readFile(r.filePaths[0]);
    return { canceled: false, path: r.filePaths[0], info: fb.inspectBackup(buf) };
  });
  handle('backup:localRestore', async (filePath, opts) => {
    const fb = require('./lib/fullbackup');
    const buf = await fs.promises.readFile(String(filePath));
    const res = fb.restoreBackup(buf, fullBackupCtx(), opts || {});
    if (res.bibles || res.userModules || res.importedModules) await rescanAll();
    return Object.assign(res, { settings });
  });
  handle('backup:cloudSave', async opts => {
    const fb = require('./lib/fullbackup');
    const cfg = syncCfg();
    if (!cfg.folder) throw new Error('Choose a cloud folder (Google Drive, Dropbox, or OneDrive) in Options → Sync (PC) first.');
    const packed = fb.packBackup(fullBackupCtx(), opts || {});
    const saved = await fb.cloudSaveBackup(cfg.folder, packed.buffer);
    return { path: saved.path, name: saved.name, counts: packed.counts, sizeBytes: saved.sizeBytes };
  });
  handle('backup:cloudList', async () => {
    const fb = require('./lib/fullbackup');
    const cfg = syncCfg();
    return { folder: cfg.folder || '', list: cfg.folder ? await fb.cloudListBackups(cfg.folder) : [] };
  });
  handle('backup:cloudInspect', async filePath => {
    const fb = require('./lib/fullbackup');
    const buf = await fb.cloudReadBackup(String(filePath));
    return { path: String(filePath), info: fb.inspectBackup(buf) };
  });
  handle('backup:cloudRestore', async (filePath, opts) => {
    const fb = require('./lib/fullbackup');
    const buf = await fb.cloudReadBackup(String(filePath));
    const res = fb.restoreBackup(buf, fullBackupCtx(), opts || {});
    if (res.bibles || res.userModules || res.importedModules) await rescanAll();
    return Object.assign(res, { settings });
  });
  handle('backup:cloudDelete', async filePath => {
    const fb = require('./lib/fullbackup');
    const cfg = syncCfg();
    if (!cfg.folder) throw new Error('No cloud folder configured.');
    return await fb.cloudDeleteBackup(cfg.folder, String(filePath));
  });
  handle('backup:packB64', opts => {
    const fb = require('./lib/fullbackup');
    const packed = fb.packBackup(fullBackupCtx(), opts || {});
    return {
      name: `Timotheos-Backup_${fb.stampNow()}.tmbak`,
      b64: packed.buffer.toString('base64'),
      counts: packed.counts,
      sizeBytes: packed.sizeBytes
    };
  });
  handle('backup:inspectB64', b64 => {
    const fb = require('./lib/fullbackup');
    const buf = Buffer.from(String(b64 || ''), 'base64');
    return { info: fb.inspectBackup(buf) };
  });
  handle('backup:restoreB64', async (b64, opts) => {
    const fb = require('./lib/fullbackup');
    const buf = Buffer.from(String(b64 || ''), 'base64');
    const res = fb.restoreBackup(buf, fullBackupCtx(), opts || {});
    if (res.bibles || res.userModules || res.importedModules) await rescanAll();
    return Object.assign(res, { settings });
  });
  handle('backup:preparePlan', opts => {
    const fb = require('./lib/fullbackup');
    const stageDir = path.join(app.getPath('temp'), `tmbak-stage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    const plan = fb.prepareBackupPlan(fullBackupCtx(), opts || {}, stageDir);
    return {
      name: `Timotheos-Backup_${fb.stampNow()}.tmbak`,
      stageDir: plan.stageDir,
      entries: plan.entries,
      counts: plan.counts
    };
  });
  handle('backup:inspectFile', filePath => {
    const fb = require('./lib/fullbackup');
    return { info: fb.inspectBackupFile(String(filePath || ''), app.getPath('temp')) };
  });
  handle('backup:estimate', () => {
    const fb = require('./lib/fullbackup');
    return fb.estimateBackupSizes(fullBackupCtx());
  });
  handle('backup:restoreFile', async (filePath, opts) => {
    const fb = require('./lib/fullbackup');
    const fp = String(filePath || '');
    const res = fb.restoreBackupFile(fp, fullBackupCtx(), opts || {}, app.getPath('temp'));
    try {
      const tmpRoot = path.resolve(app.getPath('temp'));
      if (path.resolve(fp).startsWith(tmpRoot)) fs.rmSync(fp, { force: true });
    } catch (_) {}
    if (res.bibles || res.userModules || res.importedModules) await rescanAll();
    return Object.assign(res, { settings });
  });
  handle('ud:get', () => userData.get());
  handle('ud:set', (key, value) => userData.set(key, value));
  handle('plans:presets', () => Object.entries(plans.PRESETS).map(([id, p]) => ({ id, label: p.label, groups: p.groups })));
  handle('plans:create', async (o, ids) => {
    const counts = {};
    for (const spec of o.groups) for (const b of canon.BOOKS.map(x => x[0])) if (!(b in counts)) counts[b] = await lib.chapterCount(ids || [], b);
    return plans.create(o, b => counts[b] || 0);
  });
  handle('plans:catchUp', plan => plans.catchUp(plan));
  handle('plans:restart', plan => plans.restart(plan));
  handle('clipboard:write', (text, html) => { clipboard.write(html ? { text, html } : { text }); return true; });
  handle('print', () => new Promise(res => win.webContents.print({}, ok => res(ok))));
  const ensureLinuxTtsDir = () => { if (linuxTts) linuxTts.setDataDir(path.join(app.getPath('userData'), 'voices')); };
  handle('tts:voices', () => { ensureLinuxTtsDir(); return linuxTts ? linuxTts.voices() : []; });
  handle('tts:speak', o => { ensureLinuxTtsDir(); return linuxTts ? linuxTts.speak(o || {}) : { ok: false, error: 'unsupported' }; });
  handle('tts:synthWav', o => { ensureLinuxTtsDir(); return (linuxTts && linuxTts.synthesizeWav) ? linuxTts.synthesizeWav(o || {}) : { ok: false, error: 'unsupported' }; });
  handle('tts:stop', () => (linuxTts ? linuxTts.stop() : true));
  handle('tts:piperCatalog', () => {
    if (!linuxTts) return { hasEngine: false, hasPlayer: false, voices: [] };
    ensureLinuxTtsDir();
    return linuxTts.piperCatalog();
  });
  ipcMain.handle('tts:installPiper', async (e, voiceId) => {
    try {
      if (!linuxTts) return { ok: false, error: 'unsupported' };
      ensureLinuxTtsDir();
      const data = await linuxTts.installPiperVoice(voiceId, p => {
        try { if (e && e.sender && !e.sender.isDestroyed()) e.sender.send('tts:progress', p); } catch (_) {}
      });
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
  handle('lookup', (kind, key, bibleId) => lib.lookup(kind, key, bibleId));
  handle('ref:parse', s => canon.parseRef(s));
  handle('canon:books', () => canon.BOOKS.map(b => canon.book(b[0])));
  handle('shell:open', url => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); return true; });

  // "Say Thank You" note submission via Web3Forms (user-triggered only, never automatic).
  // Set WEB3FORMS_ACCESS_KEY to your free key from https://web3forms.com/#start
  const WEB3FORMS_ACCESS_KEY = '219cac42-deb3-467a-a6d0-609778d145a4';
  handle('feedback:send', async data => {
    const d = data && typeof data === 'object' ? data : {};
    const message = String(d.message || '').trim().slice(0, 4000);
    if (!message) return { ok: false, error: 'Please write a short message first.' };
    if (!WEB3FORMS_ACCESS_KEY) return { ok: false, unconfigured: true, error: 'Direct sending is not configured yet.' };
    const name = String(d.name || '').trim().slice(0, 120) || 'Anonymous Timotheos User';
    const location = String(d.location || '').trim().slice(0, 120);
    const mood = String(d.mood || '').trim().slice(0, 40);
    const body = {
      access_key: WEB3FORMS_ACCESS_KEY,
      subject: `Timotheos Thank You${mood ? ' (' + mood + ')' : ''} — ${name}`,
      from_name: name,
      message: `${mood ? 'Feeling: ' + mood + '\n' : ''}${location ? 'From: ' + location + '\n' : ''}${d.version ? 'App: Timotheos ' + String(d.version).slice(0, 40) + '\n' : ''}\n${message}`
    };
    try {
      const res = await syncHttpReq('POST', 'https://api.web3forms.com/submit', { 'Content-Type': 'application/json', Accept: 'application/json' }, JSON.stringify(body));
      let parsed = null;
      try { parsed = JSON.parse(res.body || '{}'); } catch (_) {}
      if (parsed && parsed.success === false) return { ok: false, error: parsed.message || 'Could not send right now.' };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // Native network, download, SHA-256, and installer bridge for Check for Updates & Download Modules
  const activeDownloads = new Map();
  const netHeaders = () => ({ 'User-Agent': `Timotheos/${app.getVersion()} (Electron; ${process.platform})`, 'Accept': 'application/vnd.github+json, */*' });
  const etagCache = new Map();
  handle('net:text', async (url, o) => {   // o.fresh: never answer with a saved copy when GitHub refuses (the update check)
    const u = String(url || '');
    if (!/^https?:\/\//i.test(u)) throw new Error('Only http(s) URLs are allowed.');
    const headers = netHeaders();
    const cached = o && o.fresh ? null : etagCache.get(u);   // the update check always asks GitHub itself
    if (cached && cached.etag) headers['If-None-Match'] = cached.etag;
    const res = await fetch(u, { headers, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (res.status === 304 && cached) return cached.body;
    if (!res.ok) {
      if ((res.status === 403 || res.status === 429) && cached && !(o && o.fresh)) return cached.body;
      const rem = res.headers.get('x-ratelimit-remaining');
      if ((res.status === 403 || res.status === 429) && rem === '0') { const reset = +res.headers.get('x-ratelimit-reset') || 0; const mins = reset ? Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60000)) : 60; throw new Error(`GitHub's limit of checks from this internet address was reached (error ${res.status}). It opens again in about ${mins} minute${mins === 1 ? '' : 's'}. A VPN shares its address with many people, so turning it off for the check usually helps.`); }
      throw new Error(`HTTP error ${res.status}`);
    }
    const body = await res.text();
    const etag = res.headers.get('etag');
    if (etag) etagCache.set(u, { etag, body });
    return body;
  });
  ipcMain.handle('net:get', async (e, url, filename, reqId) => {
    const u = String(url || '');
    if (!/^https?:\/\//i.test(u)) return { ok: false, error: 'Only http(s) URLs are allowed.' };
    const safeName = path.basename(String(filename || 'download.bin')).replace(/[\/:*?"<>|]+/g, '_') || 'download.bin';
    const diskName = /\.asar$/i.test(safeName) ? safeName + '.pkg' : safeName;
    const dlDir = path.join(os.tmpdir(), 'timotheos-downloads');
    fs.mkdirSync(dlDir, { recursive: true });
    const dest = path.join(dlDir, diskName);
    const ac = new AbortController();
    const key = reqId || dest;
    activeDownloads.set(key, { ac, dest });
    try {
      await fastdl.downloadFile(u, dest, {
        headers: netHeaders(),
        signal: ac.signal,
        concurrency: 6,
        onProgress: (done, total) => {
          if (!e.sender.isDestroyed()) e.sender.send('net:progress', { reqId, dest, done, total });
        }
      });
      return { ok: true, data: dest };
    } catch (err) {
      try { if (rawFs.existsSync(dest)) rawFs.unlinkSync(dest); } catch (_) {}
      const msg = (err && err.name === 'AbortError') ? 'Stopped by user.' : (err && err.message) || String(err);
      return { ok: false, error: msg };
    } finally {
      activeDownloads.delete(key);
    }
  });
  handle('net:stop', target => {
    for (const [k, v] of activeDownloads.entries()) {
      if (!target || k === target || v.dest === target) {
        try { v.ac.abort(); } catch (_) {}
        activeDownloads.delete(k);
      }
    }
    return true;
  });
  handle('net:sha256', async filePath => {
    return await new Promise((resolve, reject) => {
      const h = crypto.createHash('sha256');
      const rs = rawFs.createReadStream(String(filePath));
      rs.on('data', chunk => h.update(chunk));
      rs.on('end', () => resolve(h.digest('hex').toLowerCase()));
      rs.on('error', reject);
    });
  });
  handle('net:install', async filePath => {
    const fp = path.resolve(String(filePath || ''));
    if (!rawFs.existsSync(fp)) throw new Error('Downloaded installer file not found.');
    if (/\.asar(?:\.pkg)?$/i.test(fp)) {
      const st = rawFs.statSync(fp);
      if (st.size < 100 * 1024) throw new Error('Downloaded app.asar update is unexpectedly small.');
      const exeDir = path.dirname(process.execPath);
      const targetAsar = process.platform === 'darwin'
        ? path.resolve(exeDir, '..', 'Resources', 'app.asar')
        : path.join(exeDir, 'resources', 'app.asar');
      if (!rawFs.existsSync(targetAsar)) throw new Error('Current installation does not use app.asar.');
      const isDirWritable = dir => {
        try {
          const probe = path.join(dir, `.tw-wcheck-${process.pid}-${Date.now()}`);
          rawFs.writeFileSync(probe, '');
          rawFs.unlinkSync(probe);
          return true;
        } catch (_) {
          return false;
        }
      };
      const writable = isDirWritable(path.dirname(targetAsar));
      if (process.platform === 'darwin' && writable) {
        const appBundle = path.resolve(exeDir, '..', '..');
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'timotheos-asar-'));
        const q = s => `'${String(s).replace(/'/g, "'\\''")}'`;
        const shPath = path.join(tmpDir, 'apply.sh');
        fs.writeFileSync(shPath, [
          '#!/usr/bin/env sh',
          `PID=${process.pid}`,
          'n=0',
          'while kill -0 "$PID" 2>/dev/null && [ "$n" -lt 60 ]; do sleep 0.15; n=$((n+1)); done',
          `cp -f ${q(fp)} ${q(targetAsar)}`,
          `rm -rf ${q(tmpDir)} ${q(fp)}`,
          `open -a ${q(appBundle)} >/dev/null 2>&1 &`,
        ].join('\n') + '\n', { mode: 0o755 });
        const child = spawn('sh', [shPath], { detached: true, stdio: 'ignore' });
        child.unref();
        setTimeout(() => app.exit(0), 400);
        return 'restarting';
      }
      if (process.platform === 'linux') {
        if (writable) {
          const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'timotheos-asar-'));
          const q = s => `'${String(s).replace(/'/g, "'\\''")}'`;
          const shPath = path.join(tmpDir, 'apply.sh');
          fs.writeFileSync(shPath, [
            '#!/usr/bin/env sh',
            `PID=${process.pid}`,
            'n=0',
            'while kill -0 "$PID" 2>/dev/null && [ "$n" -lt 60 ]; do sleep 0.15; n=$((n+1)); done',
            `cp -f ${q(fp)} ${q(targetAsar)}`,
            `rm -rf ${q(tmpDir)} ${q(fp)}`,
            `nohup ${q(process.execPath)} --no-sandbox >/dev/null 2>&1 &`,
          ].join('\n') + '\n', { mode: 0o755 });
          const child = spawn('sh', [shPath], { detached: true, stdio: 'ignore' });
          child.unref();
          setTimeout(() => app.exit(0), 400);
          return 'restarting';
        }
        const code = await new Promise(resolve => {
          const child = spawn('pkexec', ['install', '-m', '644', fp, targetAsar], { stdio: 'ignore' });
          child.on('error', () => resolve(-1));
          child.on('exit', c => resolve(c == null ? -1 : c));
        });
        if (code === 0) {
          try { rawFs.unlinkSync(fp); } catch (_) {}
          setTimeout(() => { app.relaunch(); app.exit(0); }, 500);
          return 'restarting';
        }
        if (code === 126) return 'cancelled';
        throw new Error('Could not replace resources/app.asar (exit ' + code + ').');
      }
      if (process.platform === 'win32') {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'timotheos-asar-'));
        const cmdPath = path.join(tmpDir, 'apply.cmd');
        const logPath = path.join(os.tmpdir(), 'timotheos-update.log');
        const appendLog = msg => {
          const line = `[${new Date().toISOString()}] ${msg}\r\n`;
          try { rawFs.appendFileSync(logPath, line, 'utf8'); } catch (_) {}
          if (process.env.TIMOTHEOS_IS_PORTABLE === '1') {
            try { rawFs.appendFileSync(path.join(app.getPath('userData'), 'timotheos-update.log'), line, 'utf8'); } catch (_) {}
          }
        };
        const script = winUpdater.buildAsarUpdateCmd({
          pid: process.pid,
          execPath: process.execPath,
          srcPkg: fp,
          targetAsar,
          tmpDir,
          logPath,
        });
        rawFs.writeFileSync(cmdPath, script, 'utf8');
        const vbsPath = path.join(tmpDir, 'launch.vbs');
        const cmdExe = winUpdater.resolveCmdExe(process.env, p => rawFs.existsSync(p));
        try { rawFs.writeFileSync(vbsPath, winUpdater.encodeVbs(winUpdater.buildHiddenLauncherVbs(cmdPath, cmdExe))); } catch (e) { appendLog(`Could not write launch.vbs: ${e && e.message || e}`); }
        const spec = winUpdater.buildCmdSpawnSpec(cmdPath, {
          elevated: !writable,
          env: process.env,
          existsSync: p => rawFs.existsSync(p),
          cmdExe,
          vbsPath: rawFs.existsSync(vbsPath) ? vbsPath : null,
        });
        appendLog(`Starting .asar update: fp=${fp} target=${targetAsar} writable=${writable} exe=${spec.exe} args=${JSON.stringify(spec.args)}`);
        spawnHiddenUpdater(spec, cmdPath, cmdExe, appendLog);
        setTimeout(() => {
          try { app.quit(); } catch (_) {}
          setTimeout(() => app.exit(0), 2000);
        }, 400);
        return 'restarting';
      }
      throw new Error('Cannot apply app.asar update in this installation folder.');
    }
    if (process.platform === 'linux' && process.env.TIMOTHEOS_IS_PORTABLE === '1' && /\.tar\.gz$/i.test(fp)) {
      const exeDir = path.dirname(process.execPath);
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'timotheos-upd-'));
      const code = await new Promise(resolve => {
        const child = spawn('tar', ['-xzf', fp, '-C', tmpDir], { stdio: 'ignore' });
        child.on('error', () => resolve(-1));
        child.on('exit', c => resolve(c == null ? -1 : c));
      });
      if (code !== 0) {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
        throw new Error('Could not extract portable update archive.');
      }
      let srcDir = tmpDir;
      if (!fs.existsSync(path.join(srcDir, 'Timotheos'))) {
        const sub = fs.readdirSync(tmpDir).map(n => path.join(tmpDir, n)).find(p => fs.existsSync(path.join(p, 'Timotheos')));
        if (sub) srcDir = sub;
      }
      if (!fs.existsSync(path.join(srcDir, 'Timotheos'))) {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
        throw new Error('Portable update archive does not contain Timotheos.');
      }
      const q = s => `'${String(s).replace(/'/g, "'\\''")}'`;
      const shPath = path.join(tmpDir, 'apply.sh');
      fs.writeFileSync(shPath, [
        '#!/usr/bin/env sh',
        `PID=${process.pid}`,
        'n=0',
        'while kill -0 "$PID" 2>/dev/null && [ "$n" -lt 60 ]; do sleep 0.2; n=$((n+1)); done',
        `SRC=${q(srcDir)}`,
        `DST=${q(exeDir)}`,
        'for item in "$SRC"/* "$SRC"/.*; do',
        '  base=$(basename "$item")',
        '  [ "$base" = "." ] || [ "$base" = ".." ] && continue',
        '  [ -e "$item" ] || continue',
        '  [ "$base" = "Timotheos Data" ] || [ "$base" = "portable.json" ] && continue',
        '  cp -a "$item" "$DST/"',
        'done',
        'chmod 755 "$DST/Timotheos" 2>/dev/null || true',
        '[ -f "$DST/Start-Timotheos.sh" ] && chmod 755 "$DST/Start-Timotheos.sh" 2>/dev/null || true',
        '[ -f "$DST/Start-Timotheos-XPC.sh" ] && chmod 755 "$DST/Start-Timotheos-XPC.sh" 2>/dev/null || true',
        `rm -rf ${q(tmpDir)} ${q(fp)}`,
        'nohup "$DST/Timotheos" --no-sandbox >/dev/null 2>&1 &',
      ].join('\n') + '\n', { mode: 0o755 });
      const child = spawn('sh', [shPath], { detached: true, stdio: 'ignore' });
      child.unref();
      setTimeout(() => app.exit(0), 500);
      return 'restarting';
    }
    if (process.platform === 'linux' && /\.deb$/i.test(fp)) {
      const code = await new Promise(resolve => {
        const child = spawn('pkexec', ['apt-get', 'install', '-y', '--allow-downgrades', fp], { stdio: 'ignore' });
        child.on('error', () => resolve(-1));
        child.on('exit', c => resolve(c == null ? -1 : c));
      });
      if (code === 0) {
        setTimeout(() => { app.relaunch(); app.exit(0); }, 600);
        return 'restarting';
      }
      if (code === 126 || code === 127) {
        if (code === 126) return 'cancelled';
        if (shell.showItemInFolder) shell.showItemInFolder(fp);
        else shell.openPath(path.dirname(fp));
        return 'folder';
      }
      if (shell.showItemInFolder) shell.showItemInFolder(fp);
      else shell.openPath(path.dirname(fp));
      return 'folder';
    }
    if (process.platform === 'win32' && process.env.TIMOTHEOS_IS_PORTABLE === '1' && /\.zip$/i.test(fp)) {
      const exeDir = path.dirname(process.execPath);
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'timotheos-upd-'));
      const cmdPath = path.join(tmpDir, 'apply.cmd');
      const logPath = path.join(os.tmpdir(), 'timotheos-update.log');
      const appendLog = msg => {
        const line = `[${new Date().toISOString()}] ${msg}\r\n`;
        try { rawFs.appendFileSync(logPath, line, 'utf8'); } catch (_) {}
        try { rawFs.appendFileSync(path.join(app.getPath('userData'), 'timotheos-update.log'), line, 'utf8'); } catch (_) {}
      };
      let dirWritable = false;
      try {
        const probe = path.join(exeDir, `.tw-wcheck-${process.pid}-${Date.now()}`);
        rawFs.writeFileSync(probe, '');
        rawFs.unlinkSync(probe);
        dirWritable = true;
      } catch (_) {}
      const script = winUpdater.buildPortableZipUpdateCmd({
        pid: process.pid,
        execPath: process.execPath,
        zipPath: fp,
        tmpDir,
        logPath,
      });
      rawFs.writeFileSync(cmdPath, script, 'utf8');
      const vbsPath = path.join(tmpDir, 'launch.vbs');
      const cmdExe = winUpdater.resolveCmdExe(process.env, p => rawFs.existsSync(p));
      try { rawFs.writeFileSync(vbsPath, winUpdater.encodeVbs(winUpdater.buildHiddenLauncherVbs(cmdPath, cmdExe))); } catch (e) { appendLog(`Could not write launch.vbs: ${e && e.message || e}`); }
      const spec = winUpdater.buildCmdSpawnSpec(cmdPath, {
        elevated: !dirWritable,
        env: process.env,
        existsSync: p => rawFs.existsSync(p),
        cmdExe,
        vbsPath: rawFs.existsSync(vbsPath) ? vbsPath : null,
      });
      appendLog(`Starting portable .zip update: fp=${fp} exeDir=${exeDir} writable=${dirWritable} exe=${spec.exe} args=${JSON.stringify(spec.args)}`);
      spawnHiddenUpdater(spec, cmdPath, cmdExe, appendLog);
      setTimeout(() => {
        try { app.quit(); } catch (_) {}
        setTimeout(() => app.exit(0), 2000);
      }, 500);
      return 'restarting';
    }
    if (process.platform === 'win32' && /\.exe$/i.test(fp)) {
      const installDir = path.dirname(process.execPath);
      const psQ = s => `'${String(s).replace(/'/g, "''")}'`;
      let dirWritable = false;
      try {
        const probe = path.join(installDir, `.tw-wcheck-${process.pid}-${Date.now()}`);
        rawFs.writeFileSync(probe, '');
        rawFs.unlinkSync(probe);
        dirWritable = true;
      } catch (_) {}
      const nsisArgs = `/S /D=${installDir}`;
      const cmd = dirWritable
        ? `Start-Process -FilePath ${psQ(fp)} -ArgumentList ${psQ(nsisArgs)}`
        : `Start-Process -FilePath ${psQ(fp)} -Verb RunAs -ArgumentList ${psQ(nsisArgs)}`;
      const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', cmd], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      setTimeout(() => app.exit(0), 500);
      return 'restarting';
    }
    if (process.platform === 'win32' && /\.msi$/i.test(fp)) {
      const err = await shell.openPath(fp);
      if (err) throw new Error(err);
      setTimeout(() => app.quit(), 600);
      return 'started';
    }
    if (shell.showItemInFolder) shell.showItemInFolder(fp);
    else shell.openPath(path.dirname(fp));
    return 'folder';
  });

  // [iBiblia / The Bible Maker Bidirectional Verse Sync Bridge]
  // Mirror across all existing Timotheos userData folders (Tauri org.timotheos.bible + Electron Timotheos/timotheos)
  // and keep ts strictly monotonic even if the external app writes local-time Unix timestamps (e.g. UTC+8).
  function getSyncDirs() {
    const out = [];
    const add = d => {
      if (!d) return;
      const clean = path.resolve(d);
      if (!out.includes(clean)) {
        try { if (fs.existsSync(clean) && fs.statSync(clean).isDirectory()) out.push(clean); } catch (_) {}
      }
    };
    const primary = app.getPath('userData');
    try { fs.mkdirSync(primary, { recursive: true }); } catch (_) {}
    add(primary);
    if (process.env.TIMOTHEOS_IS_PORTABLE !== '1') {
      if (process.platform === 'linux') {
        const home = os.homedir();
        const dataHome = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
        const cfgHome = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
        for (const base of [dataHome, cfgHome]) {
          for (const name of ['org.timotheos.bible', 'Timotheos', 'timotheos']) add(path.join(base, name));
        }
      } else if (process.platform === 'win32') {
        const ad = process.env.APPDATA || app.getPath('appData');
        for (const name of ['org.timotheos.bible', 'Timotheos', 'timotheos']) add(path.join(ad, name));
      }
    }
    return out;
  }

  let lastSyncInKey = '';
  let lastSyncOutTs = 0;
  let syncWinReady = false;

  function readMaxSyncTs(dirs) {
    let maxTs = lastSyncOutTs;
    for (const dir of dirs) {
      for (const fname of ['ibiblia-sync-out.json', 'ibiblia-sync-in.json']) {
        try {
          const fp = path.join(dir, fname);
          if (!fs.existsSync(fp)) continue;
          const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
          if (d && typeof d.ts === 'number' && Number.isFinite(d.ts) && d.ts > maxTs) maxTs = d.ts;
        } catch (_) {}
      }
    }
    return maxTs;
  }

  function writeSyncOut(refObj, bookName) {
    try {
      const r = refObj || (settings && settings.ref) || { b: 43, c: 1, v: 1 };
      const bk = bookName || (canon.book(r.b, settings ? settings.apocryphaPlacement : '1611') || {}).name || ('Book ' + r.b);
      if (win && !win.isDestroyed()) {
        try { win.setTitle(`${bk} ${r.c}:${r.v} - Timotheos`); } catch (_) {}
      }
      const dirs = getSyncDirs();
      const ts = Math.max(Date.now(), readMaxSyncTs(dirs) + 1);
      lastSyncOutTs = ts;
      const json = JSON.stringify({ b: r.b, c: r.c, v: r.v, bookName: bk, ts });
      for (const dir of dirs) {
        try {
          const target = path.join(dir, 'ibiblia-sync-out.json');
          const tmp = target + '.tmp';
          fs.writeFileSync(tmp, json);
          try { fs.renameSync(tmp, target); } catch (_) { fs.writeFileSync(target, json); try { fs.unlinkSync(tmp); } catch (__) {} }
        } catch (_) {}
      }
    } catch (_) {}
  }

  handle('sync:out', payload => {
    syncWinReady = true;
    if (!payload || !payload.ref) return false;
    settings.ref = payload.ref;
    writeSyncOut(payload.ref, payload.bookName);
    return true;
  });

  function pickNewestSyncIn() {
    const dirs = getSyncDirs();
    let best = null;
    for (const dir of dirs) {
      try {
        const f = path.join(dir, 'ibiblia-sync-in.json');
        if (!fs.existsSync(f)) continue;
        const st = fs.statSync(f);
        const raw = fs.readFileSync(f, 'utf8');
        if (!raw || !raw.trim()) continue;
        const data = JSON.parse(raw);
        if (!data || !data.b) continue;
        const ts = typeof data.ts === 'number' ? data.ts : 0;
        const seq = typeof data.seq === 'number' ? data.seq : 0;
        const score = st.mtimeMs;
        if (!best || score > best.score || (score === best.score && (ts > best.ts || seq > best.seq))) {
          best = { data, ts, seq, score };
        }
      } catch (_) {}
    }
    return best;
  }

  const syncInMtimes = new Map();
  let syncInBusy = false;
  async function checkSyncInFile() {
    if (syncInBusy || !syncWinReady) return;
    syncInBusy = true;
    try {
      const dirs = getSyncDirs();
      let best = null;
      let anyChanged = false;
      const stats = [];
      for (const dir of dirs) {
        const f = path.join(dir, 'ibiblia-sync-in.json');
        try {
          const st = await fs.promises.stat(f);
          stats.push({ f, mtimeMs: st.mtimeMs });
          if (syncInMtimes.get(f) !== st.mtimeMs) anyChanged = true;
        } catch (_) {
          syncInMtimes.delete(f);
        }
      }
      if (!anyChanged || !stats.length) return;
      for (const { f, mtimeMs } of stats) {
        syncInMtimes.set(f, mtimeMs);
        try {
          const raw = await fs.promises.readFile(f, 'utf8');
          if (!raw || !raw.trim()) continue;
          const data = JSON.parse(raw);
          if (!data || !data.b) continue;
          const ts = typeof data.ts === 'number' ? data.ts : 0;
          const seq = typeof data.seq === 'number' ? data.seq : 0;
          if (!best || mtimeMs > best.score || (mtimeMs === best.score && (ts > best.ts || seq > best.seq))) {
            best = { data, ts, seq, score: mtimeMs };
          }
        } catch (_) {}
      }
      if (!best) return;
      const { data, ts, seq } = best;
      const key = `${seq}|${ts}|${data.b}.${data.c}.${data.v}`;
      if (key === lastSyncInKey) return;
      lastSyncInKey = key;
      if (ts > lastSyncOutTs) lastSyncOutTs = ts;
      if (win && !win.isDestroyed() && win.webContents) {
        win.webContents.send('external:sync', data);
      }
    } catch (_) {
    } finally {
      syncInBusy = false;
    }
  }

  // Seed baseline once from any pre-existing ibiblia-sync-in.json before watching live changes
  {
    const initIn = pickNewestSyncIn();
    if (initIn) {
      lastSyncInKey = `${initIn.seq}|${initIn.ts}|${initIn.data.b}.${initIn.data.c}.${initIn.data.v}`;
      if (initIn.ts > lastSyncOutTs) lastSyncOutTs = initIn.ts;
    }
    for (const dir of getSyncDirs()) {
      const f = path.join(dir, 'ibiblia-sync-in.json');
      try { syncInMtimes.set(f, fs.statSync(f).mtimeMs); } catch (_) {}
    }
  }
  setInterval(() => { checkSyncInFile(); }, 1500);
  for (const dir of getSyncDirs()) {
    try {
      fs.watch(dir, (evt, fname) => {
        if (!fname || fname.toLowerCase().includes('ibiblia-sync-in')) checkSyncInFile();
      });
    } catch (_) {}
  }

  initCrashTracker();
  createWindow();
  if (win && win.webContents) win.webContents.once('did-finish-load', () => { setTimeout(() => { syncWinReady = true; }, 800); });
  setTimeout(() => { scanArchiveFolders({ notifyEmpty: true }).catch(() => { /* later */ }); }, 4000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

let tvServer = null, tvWin = null;
app.on('before-quit', () => { crashState.cleanExit = true; writeCrashFile(); if (tvServer) tvServer.stop().catch(() => {}); if (linuxTts) linuxTts.stop().catch(() => {}); if (lib) lib.saveCache(true); saveSettings(true); });
app.on('window-all-closed', () => { crashState.cleanExit = true; writeCrashFile(); if (linuxTts) linuxTts.stop().catch(() => {}); if (lib) lib.saveCache(true); saveSettings(true); if (process.platform !== 'darwin') app.quit(); });
