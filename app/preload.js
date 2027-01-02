/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
let fs;
try { fs = (process.versions && process.versions.electron) ? require('original-fs') : require('fs'); } catch (_) { fs = require('fs'); }
const path = require('path');

function canPatchAppAsar() {
  try {
    const exeDir = path.dirname(process.execPath);
    const resDir = process.platform === 'darwin'
      ? path.resolve(exeDir, '..', 'Resources')
      : path.join(exeDir, 'resources');
    if (!fs.existsSync(path.join(resDir, 'app.asar'))) return false;
    if (process.platform === 'linux' || process.platform === 'win32') return true;
    fs.accessSync(resDir, fs.constants.W_OK);
    return true;
  } catch (_) {
    return false;
  }
}

async function call(ch, ...args) {
  const r = await ipcRenderer.invoke(ch, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

contextBridge.exposeInMainWorld('api', {
  getSettings: () => call('settings:get'),
  fxImport: () => call('fx:import'),
  fxList: () => call('fx:list'),
  fxRemove: id => call('fx:remove', id),
  addonsList: () => call('addons:list'),
  addonsInstallDialog: () => call('addons:installDialog'),
  addonsInstallFiles: paths => call('addons:installFiles', paths),
  addonsSetEnabled: (id, on) => call('addons:setEnabled', id, on),
  addonsRemove: id => call('addons:remove', id),
  setSettings: p => call('settings:set', p),
  flushSettings: p => call('settings:flush', p),
  listModules: () => call('modules:list'),
  rescan: () => call('modules:rescan'),
  addFolder: () => call('modules:addFolder'),
  removeFolder: p => call('modules:removeFolder', p),
  importDialog: () => call('modules:importDialog'),
  importFiles: (paths, opts) => call('modules:import', paths, opts),
  onAutoImport: fn => ipcRenderer.on('import:auto', (e, t) => fn(t)),
  removeImported: file => call('modules:removeImported', file),
  setHiddenModules: ids => call('modules:setHidden', ids),
  locateModuleFolder: id => call('modules:locateFolder', id),
  syncStatus: () => call('sync:status'),
  syncDetectFolders: () => call('sync:detectFolders'),
  syncChooseFolder: () => call('sync:chooseFolder'),
  syncSaveConfig: cfg => call('sync:saveConfig', cfg),
  syncRun: dir => call('sync:run', dir),
  syncOAuthSignIn: (p, cid, csec) => call('sync:oauthSignIn', p, cid, csec),
  syncSignOut: p => call('sync:signOut', p),
  deleteModuleFile: id => call('modules:deleteFile', id),
  importedFolder: () => call('modules:importedFolder'),
  setWorkingModulesDir: dir => call('modules:setWorkingDir', dir),
  describeModules: () => call('modules:describe'),
  pathForFile: f => { try { return webUtils.getPathForFile(f); } catch (e) { return f.path || ''; } },
  bibleInfo: (id, o) => call('bible:info', id, o),
  nav: ids => call('bible:nav', ids),
  chapter: (ids, b, c) => call('bible:chapter', ids, b, c),
  search: (ids, q, opts) => call('search', ids, q, opts),
  searchDescribe: (q, opts) => call('search:describe', q, opts),
  searchRanges: () => call('search:ranges'),
  checkRange: t => call('search:checkRange', t),
  userData: () => call('ud:get'), studyBackup: () => call('study:backup'), studyRestoreRead: () => call('study:restoreRead'), studyRestoreApply: (f, m) => call('study:restoreApply', f, m),
  backupLocalSave: opts => call('backup:localSave', opts),
  backupLocalInspect: () => call('backup:localInspect'),
  backupLocalRestore: (p, opts) => call('backup:localRestore', p, opts),
  backupCloudSave: opts => call('backup:cloudSave', opts),
  backupCloudList: () => call('backup:cloudList'),
  backupCloudInspect: p => call('backup:cloudInspect', p),
  backupCloudRestore: (p, opts) => call('backup:cloudRestore', p, opts),
  backupCloudDelete: p => call('backup:cloudDelete', p),
  backupPackB64: opts => call('backup:packB64', opts),
  backupInspectB64: b64 => call('backup:inspectB64', b64),
  backupRestoreB64: (b64, opts) => call('backup:restoreB64', b64, opts),
  backupPreparePlan: opts => call('backup:preparePlan', opts),
  backupInspectFile: p => call('backup:inspectFile', p),
  backupRestoreFile: (p, opts) => call('backup:restoreFile', p, opts),
  backupEstimate: () => call('backup:estimate'),
  setUserData: (k, v) => call('ud:set', k, v),
  planPresets: () => call('plans:presets'),
  createPlan: (o, ids) => call('plans:create', o, ids),
  planCatchUp: p => call('plans:catchUp', p),
  planRestart: p => call('plans:restart', p),
  copyText: (text, html) => call('clipboard:write', text, html),
  print: () => call('print'),
  ttsVoices: () => call('tts:voices'),
  ttsSpeak: o => call('tts:speak', o),
  ttsSynthWav: o => call('tts:synthWav', o),
  ttsStop: () => call('tts:stop'),
  ttsPiperCatalog: () => call('tts:piperCatalog'),
  ttsInstallPiper: id => call('tts:installPiper', id),
  onTtsProgress: fn => ipcRenderer.on('tts:progress', (e, p) => fn(p)),
  lookup: (kind, key, bibleId) => call('lookup', kind, key, bibleId),
  bookOpen: id => call('book:open', id),
  bookAbout: id => call('book:about', id),
  bookTopics: id => call('book:topics', id),
  bookSearch: (id, q) => call('book:search', id, q),
  bookSearchAll: (q, o) => call('bsearch', q, o),
  clipRead: () => call('clip:read'),
  clipShow: p => call('clip:show', p),
  clipClose: () => call('clip:close'),
  clipAction: a => call('clip:action', a),
  onClipData: fn => ipcRenderer.on('clip:data', (e, d) => fn(d)),
  onClipAction: fn => ipcRenderer.on('clip:action', (e, a) => fn(a)),
  onClipChanged: fn => ipcRenderer.on('clip:changed', (e, t) => fn(t)),
  findRefs: t => call('refs:find', t),
  exportSave: (name, fmt, data) => call('export:save', name, fmt, data),
  onBookSearchProgress: fn => ipcRenderer.on('bsearch:progress', (e, t) => fn(t)),
  onImportProgress: fn => ipcRenderer.on('import:progress', (e, t) => fn(t)),
  bookTopic: (id, tid) => call('book:topic', id, tid),
  bookLookup: (id, key) => call('book:lookup', id, key),
  commentaries: (b, c, v) => call('cmt:verse', b, c, v),
  commentaryMarks: (b, c) => libMarksCall(b, c),
  wordLookup: (w, fuzzy) => call('word:lookup', w, fuzzy),
  devotionsToday: (m, d) => call('dev:today', m, d),
  xrefsChapter: (b, c) => call('xrefs:chapter', b, c),
  xrefsAdd: (from, to) => call('xrefs:add', from, to),
  xrefsRemove: (from, to) => call('xrefs:remove', from, to),
  xrefsSets: () => call('xrefs:sets'),
  xrefsEnable: (i, on) => call('xrefs:enable', i, on),
  parseRef: s => call('ref:parse', s),
  books: () => call('canon:books'),
  openExternal: u => call('shell:open', u),
  sendThankYou: data => call('feedback:send', data),
  modProps: id => call('mod:props', id),
  modSave: (id, changes, about) => call('mod:save', id, changes, about),
  modCompress: (id, opts) => call('mod:compress', id, opts),
  modRestore: id => call('mod:restore', id),
  modVerseLinks: (id, opts, write) => call('mod:verselinks', id, opts, write),
  // [A1-A4] User modules
  userModCreate: opts => call('usermod:create', opts),
  userModSaveCmt: (id, ref, html) => call('usermod:saveCmt', id, ref, html),
  userModSaveTopic: (id, topic) => call('usermod:saveTopic', id, topic),
  userModRenameTopic: (id, tid, subject) => call('usermod:renameTopic', id, tid, subject),
  userModMoveTopic: (id, tid, d) => call('usermod:moveTopic', id, tid, d),
  userModDeleteTopic: (id, tid) => call('usermod:deleteTopic', id, tid),
  userModExportNotes: opts => call('usermod:exportNotes', opts),
  userModExportNotebook: opts => call('usermod:exportNotebook', opts),
  // [D4] theWord study exports
  exportVsls: (name, lists) => call('twstudy:exportVsls', name, lists),
  exportRdp: plan => call('twstudy:exportRdp', plan),
  setTitleBar: c => call('win:titlebar', c),
  windowControl: act => call('win:control', act),
  onWindowState: fn => ipcRenderer.on('win:state', (e, s) => fn(s)),
  setWindowIcon: name => call('win:icon', name),
  openDialogWindow: (dlg, arg, opts) => call('win:openDialog', dlg, arg, opts || {}),
  onSettingsChanged: fn => ipcRenderer.on('settings:changed', (e, s) => fn(s)),
  appCmd: (cmd, arg) => call('app:cmd', cmd, arg),
  onMenu: fn => ipcRenderer.on('menu', (e, cmd) => fn(cmd)),
  syncOut: p => call('sync:out', p),
  onExternalSync: fn => ipcRenderer.on('external:sync', (e, d) => fn(d)),
});

function libMarksCall(b, c) { return call('cmt:marks', b, c); }

let dlSeq = 0;
const progressListeners = new Map();
ipcRenderer.on('net:progress', (e, p) => {
  if (!p) return;
  const fn = progressListeners.get(p.reqId);
  if (fn) { try { fn(p); } catch (_) {} }
});

const isPopQuery = typeof location !== 'undefined' && /[?&]pop=/.test(location.search || '');
ipcRenderer.on('pop:msg', (e, msg) => {
  try { window.dispatchEvent(new CustomEvent('timotheos:popmsg', { detail: msg })); } catch (_) {}
});

contextBridge.exposeInMainWorld('TimotheosHost', {
  isAndroid: false,
  platform: process.platform,
  linuxTts: process.platform === 'linux',
  piperTts: true,
  pop: isPopQuery,
  openPopWindow: (label, url, opts) => call('win:openPop', label, url, opts || {}),
  closeAllPopWindows: () => call('win:closeAllPops'),
  reportRead: () => call('report:read'),
  reportWrite: data => call('report:write', data),
  reportOpenFolder: () => call('report:openFolder'),
  dockBackPopWindow: payload => call('win:dockBackPop', payload || {}),
  tv: {
    start: opts => call('tv:start', opts || {}),
    stop: () => call('tv:stop'),
    update: slide => call('tv:update', slide),
    setAudio: (id, wavPath) => call('tv:setAudio', id, wavPath),
    status: () => call('tv:status'),
    openLocal: () => call('tv:openLocal'),
  },
  info: () => ({
    platform: process.platform,
    arch: process.arch,
    appImage: !!process.env.APPIMAGE,
    portable: process.env.TIMOTHEOS_IS_PORTABLE === '1',
    isElectron: true,
    electronVersion: (process.versions && process.versions.electron) || '',
    canPatchAsar: canPatchAppAsar(),
    env: { TIMOTHEOS_REPOS: process.env.TIMOTHEOS_REPOS || '' },
  }),
  net: {
    text: (url, o) => call('net:text', url, o),
    get: async (url, filename, onProgress, handle) => {
      const reqId = 'dl_' + (++dlSeq);
      if (typeof onProgress === 'function') progressListeners.set(reqId, p => {
        if (handle && p.dest) handle.dest = p.dest;
        onProgress(p);
      });
      try {
        const dest = await call('net:get', url, filename, reqId);
        if (handle) handle.dest = dest;
        return dest;
      } finally {
        progressListeners.delete(reqId);
      }
    },
    stop: target => call('net:stop', target),
    sha256: filePath => call('net:sha256', filePath),
    install: filePath => call('net:install', filePath),
  },
});
