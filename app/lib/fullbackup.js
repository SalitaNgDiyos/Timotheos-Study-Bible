/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
// Full Timotheos Backup & Restore (.tmbak ZIP archive):
// Backs up and restores Settings & Layouts, My Study Data, User Modules (editable),
// optional Installed Add-ons (.tmskin/.tmfont/.tmx), and optional Imported Modules,
// either locally or to a configured Cloud folder (non-blocking fs.promises).
const fs = require('fs');
const path = require('path');
const os = require('os');
const zip = require('./zip');
const studybackup = require('./studybackup');
const syncLib = require('./sync');

const KIND = 'timotheos-full-backup';
const SCHEMA = 1;
const CLOUD_BACKUP_SUBDIR = 'Timotheos-Backups';

function stampNow() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function isSafeRel(rel) {
  if (!rel || typeof rel !== 'string') return false;
  const n = rel.replace(/\\/g, '/');
  return !n.startsWith('/') && !n.includes('..') && !/^[A-Za-z]:/.test(n);
}

function walkDir(rootDir, baseRel = '') {
  const out = [];
  if (!fs.existsSync(rootDir)) return out;
  for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const abs = path.join(rootDir, ent.name);
    const rel = baseRel ? `${baseRel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...walkDir(abs, rel));
    else if (ent.isFile()) out.push({ abs, rel });
  }
  return out;
}

/**
 * Create a .tmbak ZIP buffer.
 * @param {object} ctx { settings, userData, lib, userDataDir, importedDir, addonsDir, appVersion }
 * @param {object} opts { settings: true, study: true, userModules: true, addons: false, importedModules: false }
 */
function packBackup(ctx, opts = {}) {
  const inc = {
    settings: opts.settings !== false,
    study: opts.study !== false,
    bibles: !!opts.bibles,
    userModules: opts.userModules !== false,
    addons: !!opts.addons,
    importedModules: !!opts.importedModules
  };
  const files = {};
  const counts = {
    settings: false,
    study: null,
    bibles: 0,
    userModules: 0,
    importedModules: 0,
    addons: 0
  };
  const bibleNames = [];
  const userModNames = [];
  const importedModNames = [];
  const addonIds = [];

  if (inc.settings && ctx.settings) {
    const clean = syncLib.extractSyncPayload(ctx.settings, os.hostname()).settings;
    files['settings.json'] = Buffer.from(JSON.stringify(clean, null, 2), 'utf8');
    counts.settings = true;
  }

  if (inc.study && ctx.userData) {
    const packed = studybackup.pack(ctx.userData, ctx.appVersion || '');
    files['study-data.json'] = Buffer.from(packed, 'utf8');
    counts.study = studybackup.counts(ctx.userData);
  }

  // Collect Bible files (single-file modules AND multi-file folders such as USFM Bibles)
  const biblePaths = new Set();
  const allowedBibleFiles = Array.isArray(opts.bibleFiles) ? new Set(opts.bibleFiles) : null;
  if (inc.bibles && ctx.lib && typeof ctx.lib.list === 'function') {
    const listed = ctx.lib.list();
    const allBibles = (listed && listed.bibles) || [];
    for (const b of allBibles) {
      if (!b) continue;
      let fp = null;
      try { fp = ctx.lib.fileOf ? ctx.lib.fileOf(b.id) : null; } catch (_) {}
      if (!fp || !fs.existsSync(fp)) continue;
      const base = path.basename(fp);
      if (allowedBibleFiles && !allowedBibleFiles.has(base)) continue;
      const abs = path.resolve(fp);
      if (biblePaths.has(abs)) continue;
      biblePaths.add(abs);
      let isDir = false;
      try { isDir = fs.statSync(fp).isDirectory(); } catch (_) {}
      if (isDir) {
        let addedAny = false;
        for (const f of walkDir(fp)) {
          if (/\.(tmp|bak|wal|shm|journal)$/i.test(f.rel)) continue;
          biblePaths.add(path.resolve(f.abs));
          files[`bibles/${base}/${f.rel}`] = fs.readFileSync(f.abs);
          addedAny = true;
        }
        if (addedAny) bibleNames.push(base);
      } else {
        files[`bibles/${base}`] = fs.readFileSync(fp);
        bibleNames.push(base);
      }
    }
    counts.bibles = bibleNames.length;
  }

  // Collect module files from library
  const userModPaths = new Set();
  const allowedUserFiles = Array.isArray(opts.userModuleFiles) ? new Set(opts.userModuleFiles) : null;
  if (inc.userModules && ctx.lib && typeof ctx.lib.list === 'function') {
    const listed = ctx.lib.list();
    const allBooks = (listed && listed.books) || [];
    for (const m of allBooks) {
      if (!m || !m.user) continue;
      let fp = null;
      try { fp = ctx.lib.fileOf ? ctx.lib.fileOf(m.id) : null; } catch (_) {}
      if (!fp || !fs.existsSync(fp)) continue;
      const base = path.basename(fp);
      if (allowedUserFiles && !allowedUserFiles.has(base)) continue;
      userModPaths.add(path.resolve(fp));
      files[`user-modules/${base}`] = fs.readFileSync(fp);
      userModNames.push(base);
    }
    counts.userModules = userModNames.length;
  }

  if (inc.importedModules && ctx.importedDir && fs.existsSync(ctx.importedDir)) {
    for (const f of walkDir(ctx.importedDir)) {
      if (userModPaths.has(path.resolve(f.abs)) || biblePaths.has(path.resolve(f.abs))) continue;
      // Skip temp/lock/sqlite journal files
      if (/\.(tmp|bak|wal|shm|journal)$/i.test(f.rel)) continue;
      files[`imported-modules/${f.rel}`] = fs.readFileSync(f.abs);
      importedModNames.push(f.rel);
    }
    counts.importedModules = importedModNames.length;
  }

  if (inc.addons && ctx.addonsDir && fs.existsSync(ctx.addonsDir)) {
    const regPath = path.join(ctx.addonsDir, 'registry.json');
    if (fs.existsSync(regPath)) {
      try {
        const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
        for (const a of (reg.addons || [])) if (a && a.id) addonIds.push(a.id);
      } catch (_) {}
    }
    for (const f of walkDir(ctx.addonsDir)) {
      if (/\.tmp$/i.test(f.rel)) continue;
      files[`addons/${f.rel}`] = fs.readFileSync(f.abs);
    }
    counts.addons = addonIds.length;
  }

  const manifest = {
    kind: KIND,
    schema: SCHEMA,
    app: 'Timotheos',
    appVersion: ctx.appVersion || '',
    device: os.hostname(),
    createdAt: new Date().toISOString(),
    included: inc,
    counts,
    bibles: bibleNames,
    userModules: userModNames,
    importedModules: importedModNames,
    addons: addonIds
  };
  files['backup-manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');

  const buffer = zip.write(files);
  return { buffer, manifest, counts, sizeBytes: buffer.length };
}

function inspectBackup(buf) {
  const ents = zip.entries(buf);
  const mfEnt = ents.find(e => e.name === 'backup-manifest.json');
  if (!mfEnt) throw new Error('This file is not a Timotheos full backup (.tmbak).');
  let mf;
  try { mf = JSON.parse(zip.extract(buf, mfEnt).toString('utf8')); }
  catch (e) { throw new Error('Backup manifest is damaged: ' + e.message); }
  if (!mf || mf.kind !== KIND) throw new Error('This file is not a Timotheos full backup (.tmbak).');
  if ((mf.schema || 1) > SCHEMA) throw new Error('This backup was made by a newer Timotheos. Update Timotheos first.');

  const names = new Set(ents.map(e => e.name));
  return {
    manifest: mf,
    createdAt: mf.createdAt || '',
    device: mf.device || '',
    appVersion: mf.appVersion || '',
    sizeBytes: buf.length,
    hasSettings: names.has('settings.json'),
    hasStudy: names.has('study-data.json'),
    bibles: [...new Set(ents.filter(e => e.name.startsWith('bibles/') && !e.name.endsWith('/')).map(e => e.name.slice('bibles/'.length).split('/')[0]).filter(Boolean))],
    userModules: ents.filter(e => e.name.startsWith('user-modules/') && !e.name.endsWith('/')).map(e => e.name.slice('user-modules/'.length)),
    importedModules: ents.filter(e => e.name.startsWith('imported-modules/') && !e.name.endsWith('/')).map(e => e.name.slice('imported-modules/'.length)),
    addons: Array.isArray(mf.addons) ? mf.addons : [],
    hasAddons: ents.some(e => e.name.startsWith('addons/')),
    counts: mf.counts || {}
  };
}

/**
 * Restore selected sections from a .tmbak buffer.
 * @param {Buffer} buf
 * @param {object} ctx { settings, userData, saveSettings, saveUserData, lib, userDataDir, importedDir, addonsDir, appVersion }
 * @param {object} opts { mode: 'merge'|'replace', settings: true, study: true, userModules: true, addons: true, importedModules: false }
 */
function restoreBackup(buf, ctx, opts = {}) {
  const info = inspectBackup(buf);
  const mode = opts.mode === 'replace' ? 'replace' : 'merge';
  const want = {
    settings: opts.settings !== false && info.hasSettings,
    study: opts.study !== false && info.hasStudy,
    bibles: opts.bibles !== false && (info.bibles || []).length > 0,
    userModules: opts.userModules !== false && info.userModules.length > 0,
    addons: !!opts.addons && info.hasAddons,
    importedModules: !!opts.importedModules && info.importedModules.length > 0
  };

  // Automatic local safety snapshot before any destructive replace
  let safetyPath = null;
  if (mode === 'replace' && ctx.userDataDir) {
    try {
      const safetyDir = path.join(ctx.userDataDir, 'backups');
      fs.mkdirSync(safetyDir, { recursive: true });
      const snap = packBackup(ctx, { settings: true, study: true, userModules: true, addons: want.addons, importedModules: false });
      safetyPath = path.join(safetyDir, `pre-restore-safety_${stampNow()}.tmbak`);
      fs.writeFileSync(safetyPath, snap.buffer);
    } catch (_) { /* best effort */ }
  }

  const ents = zip.entries(buf);
  const byName = new Map(ents.map(e => [e.name, e]));
  const restored = { settings: false, study: false, bibles: 0, userModules: 0, importedModules: 0, addons: 0, safetyPath };

  if (want.settings && byName.has('settings.json')) {
    const incoming = JSON.parse(zip.extract(buf, byName.get('settings.json')).toString('utf8'));
    const merged = syncLib.mergeSyncPayload(ctx.settings || {}, { timotheosSync: 1, settings: incoming });
    ctx.applySettings(merged);
    restored.settings = true;
  }

  if (want.study && byName.has('study-data.json')) {
    const raw = zip.extract(buf, byName.get('study-data.json')).toString('utf8');
    const parsed = studybackup.read(raw);
    const nextData = mode === 'replace'
      ? parsed.data
      : studybackup.merge(ctx.userData || {}, parsed.data);
    ctx.applyUserData(nextData);
    restored.study = true;
  }

  if (want.bibles && ctx.importedDir) {
    fs.mkdirSync(ctx.importedDir, { recursive: true });
    const restoredBibNames = new Set();
    for (const e of ents) {
      if (!e.name.startsWith('bibles/') || e.name.endsWith('/')) continue;
      const rel = e.name.slice('bibles/'.length);
      if (!isSafeRel(rel)) continue;
      const dst = path.join(ctx.importedDir, rel);
      if (mode === 'merge' && fs.existsSync(dst)) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (ctx.lib && typeof ctx.lib.release === 'function') try { ctx.lib.release(dst); } catch (_) {}
      fs.writeFileSync(dst, zip.extract(buf, e));
      restoredBibNames.add(rel.split('/')[0]);
    }
    restored.bibles = restoredBibNames.size;
  }

  if (want.userModules && ctx.importedDir) {
    fs.mkdirSync(ctx.importedDir, { recursive: true });
    for (const e of ents) {
      if (!e.name.startsWith('user-modules/') || e.name.endsWith('/')) continue;
      const rel = e.name.slice('user-modules/'.length);
      if (!isSafeRel(rel)) continue;
      const dst = path.join(ctx.importedDir, path.basename(rel));
      if (mode === 'merge' && fs.existsSync(dst)) continue;
      if (ctx.lib && typeof ctx.lib.release === 'function') try { ctx.lib.release(dst); } catch (_) {}
      fs.writeFileSync(dst, zip.extract(buf, e));
      restored.userModules++;
    }
  }

  if (want.importedModules && ctx.importedDir) {
    fs.mkdirSync(ctx.importedDir, { recursive: true });
    for (const e of ents) {
      if (!e.name.startsWith('imported-modules/') || e.name.endsWith('/')) continue;
      const rel = e.name.slice('imported-modules/'.length);
      if (!isSafeRel(rel)) continue;
      const dst = path.join(ctx.importedDir, rel);
      if (mode === 'merge' && fs.existsSync(dst)) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (ctx.lib && typeof ctx.lib.release === 'function') try { ctx.lib.release(dst); } catch (_) {}
      fs.writeFileSync(dst, zip.extract(buf, e));
      restored.importedModules++;
    }
  }

  if (want.addons && ctx.addonsDir) {
    fs.mkdirSync(ctx.addonsDir, { recursive: true });
    if (mode === 'replace') {
      fs.rmSync(ctx.addonsDir, { recursive: true, force: true });
      fs.mkdirSync(ctx.addonsDir, { recursive: true });
    }
    let incomingReg = null;
    if (byName.has('addons/registry.json')) {
      try { incomingReg = JSON.parse(zip.extract(buf, byName.get('addons/registry.json')).toString('utf8')); } catch (_) {}
    }
    for (const e of ents) {
      if (!e.name.startsWith('addons/') || e.name.endsWith('/') || e.name === 'addons/registry.json') continue;
      const rel = e.name.slice('addons/'.length);
      if (!isSafeRel(rel)) continue;
      const dst = path.join(ctx.addonsDir, rel);
      if (mode === 'merge' && fs.existsSync(dst)) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, zip.extract(buf, e));
    }
    // Merge or replace registry.json
    const regPath = path.join(ctx.addonsDir, 'registry.json');
    if (incomingReg && Array.isArray(incomingReg.addons)) {
      let curReg = { schema: 1, addons: [] };
      if (mode === 'merge' && fs.existsSync(regPath)) {
        try { curReg = JSON.parse(fs.readFileSync(regPath, 'utf8')); } catch (_) {}
      }
      const byId = new Map((curReg.addons || []).map(a => [a.id, a]));
      for (const a of incomingReg.addons) {
        if (!a || !a.id) continue;
        if (mode === 'replace' || !byId.has(a.id)) { byId.set(a.id, a); restored.addons++; }
      }
      fs.writeFileSync(regPath, JSON.stringify({ schema: 1, addons: [...byId.values()] }, null, 2), 'utf8');
    }
  }

  return restored;
}

/* ---------- Non-blocking Cloud Folder Backup (FUSE-safe with timeout) ---------- */
function withTimeout(promise, ms, label) {
  let t;
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((_, reject) => { t = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms); })
  ]);
}

function cloudBackupDir(folder) {
  if (!folder) throw new Error('No cloud sync folder configured. Choose a folder in Options → Sync (PC) first.');
  return path.join(folder, CLOUD_BACKUP_SUBDIR);
}

async function cloudSaveBackup(folder, buffer, fileName) {
  const dir = cloudBackupDir(folder);
  await withTimeout(fs.promises.mkdir(dir, { recursive: true }), 12000, 'Preparing cloud backup folder');
  const name = fileName || `timotheos-backup_${stampNow()}.tmbak`;
  const dst = path.join(dir, name);
  const tmp = dst + '.tmp';
  await withTimeout(fs.promises.writeFile(tmp, buffer), 30000, 'Writing cloud backup');
  await withTimeout(fs.promises.rename(tmp, dst), 12000, 'Finalizing cloud backup');
  return { path: dst, name, sizeBytes: buffer.length };
}

async function cloudListBackups(folder) {
  if (!folder) return [];
  const dir = cloudBackupDir(folder);
  let names;
  try { names = await withTimeout(fs.promises.readdir(dir), 10000, 'Listing cloud backups'); }
  catch (e) { if (e && e.code === 'ENOENT') return []; throw e; }
  const out = [];
  for (const n of names) {
    if (!/\.tmbak$/i.test(n)) continue;
    const p = path.join(dir, n);
    try {
      const st = await withTimeout(fs.promises.stat(p), 5000, 'Checking backup file');
      if (st.isFile()) out.push({ name: n, path: p, sizeBytes: st.size, mtime: st.mtime.toISOString() });
    } catch (_) {}
  }
  out.sort((a, b) => b.mtime.localeCompare(a.mtime));
  return out;
}

async function cloudReadBackup(filePath) {
  return await withTimeout(fs.promises.readFile(filePath), 30000, 'Reading cloud backup');
}

async function cloudDeleteBackup(folder, filePath) {
  const dir = path.resolve(cloudBackupDir(folder));
  const target = path.resolve(String(filePath || ''));
  if (!target.startsWith(dir + path.sep) || !/\.tmbak$/i.test(target)) {
    throw new Error('Can only delete .tmbak files inside the cloud backup folder.');
  }
  await withTimeout(fs.promises.unlink(target), 10000, 'Deleting cloud backup');
  return { ok: true };
}

/* ---------- Streaming File-Based Backup & Restore (Android / Low-RAM) ---------- */
/**
 * Prepare a streaming backup plan without reading binary modules into JS memory.
 * Writes only the small JSON metadata files into stageDir and returns { stageDir, entries, manifest, counts }.
 */
function prepareBackupPlan(ctx, opts = {}, stageDir) {
  const inc = {
    settings: opts.settings !== false,
    study: opts.study !== false,
    bibles: !!opts.bibles,
    userModules: opts.userModules !== false,
    addons: !!opts.addons,
    importedModules: !!opts.importedModules
  };
  fs.mkdirSync(stageDir, { recursive: true });
  const entries = [];
  const counts = { settings: false, study: null, bibles: 0, userModules: 0, importedModules: 0, addons: 0 };
  const bibleNames = [];
  const userModNames = [];
  const importedModNames = [];
  const addonIds = [];

  if (inc.settings && ctx.settings) {
    const clean = syncLib.extractSyncPayload(ctx.settings, os.hostname()).settings;
    const p = path.join(stageDir, 'settings.json');
    fs.writeFileSync(p, JSON.stringify(clean, null, 2), 'utf8');
    entries.push({ zipPath: 'settings.json', fsPath: p });
    counts.settings = true;
  }

  if (inc.study && ctx.userData) {
    const packed = studybackup.pack(ctx.userData, ctx.appVersion || '');
    const p = path.join(stageDir, 'study-data.json');
    fs.writeFileSync(p, packed, 'utf8');
    entries.push({ zipPath: 'study-data.json', fsPath: p });
    counts.study = studybackup.counts(ctx.userData);
  }

  const biblePaths = new Set();
  const allowedBibleFiles = Array.isArray(opts.bibleFiles) ? new Set(opts.bibleFiles) : null;
  if (inc.bibles && ctx.lib && typeof ctx.lib.list === 'function') {
    const listed = ctx.lib.list();
    const allBibles = (listed && listed.bibles) || [];
    for (const b of allBibles) {
      if (!b) continue;
      let fp = null;
      try { fp = ctx.lib.fileOf ? ctx.lib.fileOf(b.id) : null; } catch (_) {}
      if (!fp || !fs.existsSync(fp)) continue;
      const base = path.basename(fp);
      if (allowedBibleFiles && !allowedBibleFiles.has(base)) continue;
      const abs = path.resolve(fp);
      if (biblePaths.has(abs)) continue;
      biblePaths.add(abs);
      let isDir = false;
      try { isDir = fs.statSync(fp).isDirectory(); } catch (_) {}
      if (isDir) {
        let addedAny = false;
        for (const f of walkDir(fp)) {
          if (/\.(tmp|bak|wal|shm|journal)$/i.test(f.rel)) continue;
          biblePaths.add(path.resolve(f.abs));
          entries.push({ zipPath: `bibles/${base}/${f.rel}`, fsPath: f.abs });
          addedAny = true;
        }
        if (addedAny) bibleNames.push(base);
      } else {
        entries.push({ zipPath: `bibles/${base}`, fsPath: fp });
        bibleNames.push(base);
      }
    }
    counts.bibles = bibleNames.length;
  }

  const userModPaths = new Set();
  const allowedUserFiles = Array.isArray(opts.userModuleFiles) ? new Set(opts.userModuleFiles) : null;
  if (inc.userModules && ctx.lib && typeof ctx.lib.list === 'function') {
    const listed = ctx.lib.list();
    const allBooks = (listed && listed.books) || [];
    for (const m of allBooks) {
      if (!m || !m.user) continue;
      let fp = null;
      try { fp = ctx.lib.fileOf ? ctx.lib.fileOf(m.id) : null; } catch (_) {}
      if (!fp || !fs.existsSync(fp)) continue;
      const base = path.basename(fp);
      if (allowedUserFiles && !allowedUserFiles.has(base)) continue;
      userModPaths.add(path.resolve(fp));
      entries.push({ zipPath: `user-modules/${base}`, fsPath: fp });
      userModNames.push(base);
    }
    counts.userModules = userModNames.length;
  }

  if (inc.importedModules && ctx.importedDir && fs.existsSync(ctx.importedDir)) {
    for (const f of walkDir(ctx.importedDir)) {
      if (userModPaths.has(path.resolve(f.abs)) || biblePaths.has(path.resolve(f.abs))) continue;
      if (/\.(tmp|bak|wal|shm|journal)$/i.test(f.rel)) continue;
      entries.push({ zipPath: `imported-modules/${f.rel}`, fsPath: f.abs });
      importedModNames.push(f.rel);
    }
    counts.importedModules = importedModNames.length;
  }

  if (inc.addons && ctx.addonsDir && fs.existsSync(ctx.addonsDir)) {
    const regPath = path.join(ctx.addonsDir, 'registry.json');
    if (fs.existsSync(regPath)) {
      try {
        const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
        for (const a of (reg.addons || [])) if (a && a.id) addonIds.push(a.id);
      } catch (_) {}
    }
    for (const f of walkDir(ctx.addonsDir)) {
      if (/\.tmp$/i.test(f.rel)) continue;
      entries.push({ zipPath: `addons/${f.rel}`, fsPath: f.abs });
    }
    counts.addons = addonIds.length;
  }

  const manifest = {
    kind: KIND,
    schema: SCHEMA,
    app: 'Timotheos',
    appVersion: ctx.appVersion || '',
    device: os.hostname(),
    createdAt: new Date().toISOString(),
    included: inc,
    counts,
    bibles: bibleNames,
    userModules: userModNames,
    importedModules: importedModNames,
    addons: addonIds
  };
  const mfPath = path.join(stageDir, 'backup-manifest.json');
  fs.writeFileSync(mfPath, JSON.stringify(manifest, null, 2), 'utf8');
  entries.unshift({ zipPath: 'backup-manifest.json', fsPath: mfPath });

  return { stageDir, entries, manifest, counts };
}

function inspectExtractedDir(dir, sizeBytes) {
  const mfPath = path.join(dir, 'backup-manifest.json');
  if (!fs.existsSync(mfPath)) throw new Error('This file is not a Timotheos full backup (.tmbak).');
  let mf;
  try { mf = JSON.parse(fs.readFileSync(mfPath, 'utf8')); }
  catch (e) { throw new Error('Backup manifest is damaged: ' + e.message); }
  if (!mf || mf.kind !== KIND) throw new Error('This file is not a Timotheos full backup (.tmbak).');
  if ((mf.schema || 1) > SCHEMA) throw new Error('This backup was made by a newer Timotheos. Update Timotheos first.');

  const all = walkDir(dir);
  const rels = all.map(x => x.rel.replace(/\\/g, '/'));
  const names = new Set(rels);
  return {
    manifest: mf,
    createdAt: mf.createdAt || '',
    device: mf.device || '',
    appVersion: mf.appVersion || '',
    sizeBytes: sizeBytes || 0,
    hasSettings: names.has('settings.json'),
    hasStudy: names.has('study-data.json'),
    bibles: [...new Set(rels.filter(n => n.startsWith('bibles/')).map(n => n.slice('bibles/'.length).split('/')[0]).filter(Boolean))],
    userModules: rels.filter(n => n.startsWith('user-modules/')).map(n => n.slice('user-modules/'.length)),
    importedModules: rels.filter(n => n.startsWith('imported-modules/')).map(n => n.slice('imported-modules/'.length)),
    addons: Array.isArray(mf.addons) ? mf.addons : [],
    hasAddons: rels.some(n => n.startsWith('addons/')),
    counts: mf.counts || {}
  };
}

function inspectBackupFile(filePath, tmpDir) {
  const st = fs.statSync(filePath);
  if (typeof fs.unzipToDirSync !== 'function') {
    return inspectBackup(fs.readFileSync(filePath));
  }
  const dir = path.join(tmpDir || os.tmpdir(), `tmbak-insp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  try {
    const r = fs.unzipToDirSync(filePath, dir, 0);
    if (r && r.code === 'ERROR') throw new Error(r.error || 'Could not read backup archive');
    return inspectExtractedDir(dir, st.size);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
}

function restoreBackupFile(filePath, ctx, opts = {}, tmpDir) {
  if (typeof fs.unzipToDirSync !== 'function') {
    return restoreBackup(fs.readFileSync(filePath), ctx, opts);
  }
  const st = fs.statSync(filePath);
  const dir = path.join(tmpDir || os.tmpdir(), `tmbak-rst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  try {
    const r = fs.unzipToDirSync(filePath, dir, 0);
    if (r && r.code === 'ERROR') throw new Error(r.error || 'Could not unpack backup archive');
    const info = inspectExtractedDir(dir, st.size);
    const mode = opts.mode === 'replace' ? 'replace' : 'merge';
    const want = {
      settings: opts.settings !== false && info.hasSettings,
      study: opts.study !== false && info.hasStudy,
      bibles: opts.bibles !== false && (info.bibles || []).length > 0,
      userModules: opts.userModules !== false && info.userModules.length > 0,
      addons: !!opts.addons && info.hasAddons,
      importedModules: !!opts.importedModules && info.importedModules.length > 0
    };
    const restored = { settings: false, study: false, bibles: 0, userModules: 0, importedModules: 0, addons: 0, safetyPath: null };

    const settingsFile = path.join(dir, 'settings.json');
    if (want.settings && fs.existsSync(settingsFile)) {
      const incoming = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      const merged = syncLib.mergeSyncPayload(ctx.settings || {}, { timotheosSync: 1, settings: incoming });
      ctx.applySettings(merged);
      restored.settings = true;
    }

    const studyFile = path.join(dir, 'study-data.json');
    if (want.study && fs.existsSync(studyFile)) {
      const raw = fs.readFileSync(studyFile, 'utf8');
      const parsed = studybackup.read(raw);
      const nextData = mode === 'replace'
        ? parsed.data
        : studybackup.merge(ctx.userData || {}, parsed.data);
      ctx.applyUserData(nextData);
      restored.study = true;
    }

    const bibDir = path.join(dir, 'bibles');
    if (want.bibles && ctx.importedDir && fs.existsSync(bibDir)) {
      fs.mkdirSync(ctx.importedDir, { recursive: true });
      const restoredBibNames = new Set();
      for (const f of walkDir(bibDir)) {
        if (!isSafeRel(f.rel)) continue;
        const dst = path.join(ctx.importedDir, f.rel);
        if (mode === 'merge' && fs.existsSync(dst)) continue;
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        if (ctx.lib && typeof ctx.lib.release === 'function') try { ctx.lib.release(dst); } catch (_) {}
        fs.copyFileSync(f.abs, dst);
        restoredBibNames.add(f.rel.replace(/\\/g, '/').split('/')[0]);
      }
      restored.bibles = restoredBibNames.size;
    }

    const umDir = path.join(dir, 'user-modules');
    if (want.userModules && ctx.importedDir && fs.existsSync(umDir)) {
      fs.mkdirSync(ctx.importedDir, { recursive: true });
      for (const f of walkDir(umDir)) {
        if (!isSafeRel(f.rel)) continue;
        const dst = path.join(ctx.importedDir, path.basename(f.rel));
        if (mode === 'merge' && fs.existsSync(dst)) continue;
        if (ctx.lib && typeof ctx.lib.release === 'function') try { ctx.lib.release(dst); } catch (_) {}
        fs.copyFileSync(f.abs, dst);
        restored.userModules++;
      }
    }

    const imDir = path.join(dir, 'imported-modules');
    if (want.importedModules && ctx.importedDir && fs.existsSync(imDir)) {
      fs.mkdirSync(ctx.importedDir, { recursive: true });
      for (const f of walkDir(imDir)) {
        if (!isSafeRel(f.rel)) continue;
        const dst = path.join(ctx.importedDir, f.rel);
        if (mode === 'merge' && fs.existsSync(dst)) continue;
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        if (ctx.lib && typeof ctx.lib.release === 'function') try { ctx.lib.release(dst); } catch (_) {}
        fs.copyFileSync(f.abs, dst);
        restored.importedModules++;
      }
    }

    const adDir = path.join(dir, 'addons');
    if (want.addons && ctx.addonsDir && fs.existsSync(adDir)) {
      fs.mkdirSync(ctx.addonsDir, { recursive: true });
      if (mode === 'replace') {
        fs.rmSync(ctx.addonsDir, { recursive: true, force: true });
        fs.mkdirSync(ctx.addonsDir, { recursive: true });
      }
      let incomingReg = null;
      const inRegPath = path.join(adDir, 'registry.json');
      if (fs.existsSync(inRegPath)) {
        try { incomingReg = JSON.parse(fs.readFileSync(inRegPath, 'utf8')); } catch (_) {}
      }
      for (const f of walkDir(adDir)) {
        if (f.rel === 'registry.json' || !isSafeRel(f.rel)) continue;
        const dst = path.join(ctx.addonsDir, f.rel);
        if (mode === 'merge' && fs.existsSync(dst)) continue;
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(f.abs, dst);
      }
      const regPath = path.join(ctx.addonsDir, 'registry.json');
      if (incomingReg && Array.isArray(incomingReg.addons)) {
        let curReg = { schema: 1, addons: [] };
        if (mode === 'merge' && fs.existsSync(regPath)) {
          try { curReg = JSON.parse(fs.readFileSync(regPath, 'utf8')); } catch (_) {}
        }
        const byId = new Map((curReg.addons || []).map(a => [a.id, a]));
        for (const a of incomingReg.addons) {
          if (!a || !a.id) continue;
          if (mode === 'replace' || !byId.has(a.id)) { byId.set(a.id, a); restored.addons++; }
        }
        fs.writeFileSync(regPath, JSON.stringify({ schema: 1, addons: [...byId.values()] }, null, 2), 'utf8');
      }
    }

    return restored;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
}

function estimateBackupSizes(ctx) {
  const bibles = [];
  const biblePaths = new Set();
  let biblesTotalBytes = 0;
  const userModules = [];
  const userModPaths = new Set();
  let userModulesTotalBytes = 0;
  if (ctx.lib && typeof ctx.lib.list === 'function') {
    const listed = ctx.lib.list();
    const allBibles = (listed && listed.bibles) || [];
    for (const b of allBibles) {
      if (!b) continue;
      let fp = null;
      try { fp = ctx.lib.fileOf ? ctx.lib.fileOf(b.id) : null; } catch (_) {}
      if (!fp || !fs.existsSync(fp)) continue;
      const abs = path.resolve(fp);
      if (biblePaths.has(abs)) continue;
      let sizeBytes = 0;
      let isDir = false;
      try { const st = fs.statSync(fp); isDir = st.isDirectory(); sizeBytes = isDir ? 0 : (st.size || 0); } catch (_) {}
      biblePaths.add(abs);
      if (isDir) {
        for (const f of walkDir(fp)) {
          if (/\.(tmp|bak|wal|shm|journal)$/i.test(f.rel)) continue;
          biblePaths.add(path.resolve(f.abs));
          try { sizeBytes += fs.statSync(f.abs).size || 0; } catch (_) {}
        }
      }
      const name = path.basename(fp);
      bibles.push({ id: b.id, name, title: b.abbr ? `${b.abbr} — ${b.title || name}` : (b.title || name), sizeBytes });
      biblesTotalBytes += sizeBytes;
    }
    const allBooks = (listed && listed.books) || [];
    for (const m of allBooks) {
      if (!m || !m.user) continue;
      let fp = null;
      try { fp = ctx.lib.fileOf ? ctx.lib.fileOf(m.id) : null; } catch (_) {}
      if (!fp || !fs.existsSync(fp)) continue;
      let sizeBytes = 0;
      try { sizeBytes = fs.statSync(fp).size || 0; } catch (_) {}
      const name = path.basename(fp);
      userModPaths.add(path.resolve(fp));
      userModules.push({ id: m.id, name, title: m.title || m.abbr || name, sizeBytes });
      userModulesTotalBytes += sizeBytes;
    }
  }
  bibles.sort((a, b) => a.title.localeCompare(b.title));
  userModules.sort((a, b) => a.sizeBytes - b.sizeBytes || a.title.localeCompare(b.title));

  let importedCount = 0;
  let importedTotalBytes = 0;
  if (ctx.importedDir && fs.existsSync(ctx.importedDir)) {
    for (const f of walkDir(ctx.importedDir)) {
      if (userModPaths.has(path.resolve(f.abs)) || biblePaths.has(path.resolve(f.abs))) continue;
      if (/\.(tmp|bak|wal|shm|journal)$/i.test(f.rel)) continue;
      importedCount++;
      try { importedTotalBytes += fs.statSync(f.abs).size || 0; } catch (_) {}
    }
  }

  let addonsCount = 0;
  let addonsTotalBytes = 0;
  if (ctx.addonsDir && fs.existsSync(ctx.addonsDir)) {
    const regPath = path.join(ctx.addonsDir, 'registry.json');
    if (fs.existsSync(regPath)) {
      try {
        const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
        addonsCount = Array.isArray(reg.addons) ? reg.addons.length : 0;
      } catch (_) {}
    }
    for (const f of walkDir(ctx.addonsDir)) {
      if (/\.tmp$/i.test(f.rel)) continue;
      try { addonsTotalBytes += fs.statSync(f.abs).size || 0; } catch (_) {}
    }
  }

  return {
    bibles,
    biblesTotalBytes,
    userModules,
    userModulesTotalBytes,
    importedCount,
    importedTotalBytes,
    addonsCount,
    addonsTotalBytes
  };
}

module.exports = {
  KIND,
  SCHEMA,
  stampNow,
  packBackup,
  inspectBackup,
  restoreBackup,
  prepareBackupPlan,
  inspectBackupFile,
  restoreBackupFile,
  estimateBackupSizes,
  cloudBackupDir,
  cloudSaveBackup,
  cloudListBackups,
  cloudReadBackup,
  cloudDeleteBackup
};
