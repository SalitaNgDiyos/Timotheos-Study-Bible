/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* Timotheos Full Backup & Restore UI (.tmbak — Local & Cloud, PC + Android)
 * Backs up and restores Settings & Layouts, My Study Data, User Modules,
 * optional Installed Add-ons (.tmskin/.tmfont/.tmx), and optional Imported Modules. */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hasNative = () => !!(window.api && typeof api.backupLocalSave === 'function');
  const hasAndroidBridge = () => !!(window.TwFiles && typeof window.TwFiles.pickBackupFolder === 'function');
  const hasWorkerPack = () => !!(window.api && typeof api.backupPackB64 === 'function');
  const fmtBytes = n => {
    const v = Number(n) || 0;
    if (v < 1024) return v + ' B';
    if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
    return (v / (1024 * 1024)).toFixed(2) + ' MB';
  };
  const notify = msg => {
    if (window.flashMsg) flashMsg(msg);
    else if (window.PUI && PUI.flash) PUI.flash(msg);
  };

  let lastEstimate = null;

  function selectedBackupOpts() {
    const incBibles = !!($('#bakIncBibles') && $('#bakIncBibles').checked);
    const incUserMods = !!($('#bakIncUserMods') && $('#bakIncUserMods').checked);
    const opts = {
      settings: !$('#bakIncSettings') || $('#bakIncSettings').checked,
      study: !$('#bakIncStudy') || $('#bakIncStudy').checked,
      bibles: incBibles,
      userModules: incUserMods,
      addons: !!($('#bakIncAddons') && $('#bakIncAddons').checked),
      importedModules: !!($('#bakIncImported') && $('#bakIncImported').checked)
    };
    if (incBibles) {
      const bp = $('#bakBiblePicker');
      const boxes = bp ? [...bp.querySelectorAll('input[data-bf]')] : [];
      if (boxes.length) {
        opts.bibleFiles = boxes.filter(c => c.checked).map(c => c.dataset.bf);
        if (!opts.bibleFiles.length) opts.bibles = false;
      }
    }
    if (incUserMods) {
      const picker = $('#bakUserModPicker');
      const boxes = picker ? [...picker.querySelectorAll('input[data-umf]')] : [];
      if (boxes.length) {
        opts.userModuleFiles = boxes.filter(c => c.checked).map(c => c.dataset.umf);
        if (!opts.userModuleFiles.length) opts.userModules = false;
      }
    }
    return opts;
  }

  function updateBiblePickerSummary() {
    const picker = $('#bakBiblePicker');
    if (!picker) return;
    const sumEl = picker.querySelector('.bak-psum');
    if (!sumEl) return;
    const boxes = [...picker.querySelectorAll('input[data-bf]')];
    let n = 0, bytes = 0;
    for (const c of boxes) { if (c.checked) { n++; bytes += Number(c.dataset.bsz) || 0; } }
    sumEl.textContent = `${n} of ${boxes.length} selected (${fmtBytes(bytes)})`;
  }

  function renderBiblePicker(est) {
    const picker = $('#bakBiblePicker');
    if (!picker) return;
    const mods = (est && est.bibles) || [];
    if (!mods.length) {
      picker.innerHTML = '<span class="small">No Bible modules found.</span>';
      return;
    }
    picker.innerHTML =
      `<div class="bak-picker-bar"><span class="bak-psum"></span><span class="bak-pbtns"><button type="button" class="pill" data-bp="all">All</button><button type="button" class="pill" data-bp="none">None</button></span></div>` +
      mods.map(m => `<label title="${esc(m.name)}"><span class="bak-pm-l"><input type="checkbox" data-bf="${esc(m.name)}" data-bsz="${m.sizeBytes}" checked> ${esc(m.title)}</span><span class="bak-pm-sz">${fmtBytes(m.sizeBytes)}</span></label>`).join('');
    updateBiblePickerSummary();
  }

  function updateUserPickerSummary() {
    const picker = $('#bakUserModPicker');
    if (!picker) return;
    const sumEl = picker.querySelector('.bak-psum');
    if (!sumEl) return;
    const boxes = [...picker.querySelectorAll('input[data-umf]')];
    let n = 0, bytes = 0;
    for (const c of boxes) { if (c.checked) { n++; bytes += Number(c.dataset.umsz) || 0; } }
    sumEl.textContent = `${n} of ${boxes.length} selected (${fmtBytes(bytes)})`;
  }

  function renderUserModPicker(est) {
    const picker = $('#bakUserModPicker');
    if (!picker) return;
    const mods = (est && est.userModules) || [];
    if (!mods.length) {
      picker.innerHTML = '<span class="small">No editable user modules found.</span>';
      return;
    }
    const SMALL_LIMIT = 5 * 1024 * 1024;
    picker.innerHTML =
      `<div class="bak-picker-bar"><span class="bak-psum"></span><span class="bak-pbtns"><button type="button" class="pill" data-ump="small">Small (&lt;5 MB)</button><button type="button" class="pill" data-ump="all">All</button><button type="button" class="pill" data-ump="none">None</button></span></div>` +
      mods.map(m => {
        const checked = m.sizeBytes < SMALL_LIMIT ? ' checked' : '';
        return `<label title="${esc(m.name)}"><span class="bak-pm-l"><input type="checkbox" data-umf="${esc(m.name)}" data-umsz="${m.sizeBytes}"${checked}> ${esc(m.title)}</span><span class="bak-pm-sz">${fmtBytes(m.sizeBytes)}</span></label>`;
      }).join('');
    updateUserPickerSummary();
  }

  async function refreshEstimate() {
    if (!window.api || typeof api.backupEstimate !== 'function') return;
    try {
      const est = await api.backupEstimate();
      lastEstimate = est;
      const bMeta = $('#bakBiblesMeta');
      if (bMeta) {
        const nb = (est.bibles || []).length;
        bMeta.textContent = nb ? `(${nb} Bible${nb === 1 ? '' : 's'}, ~${fmtBytes(est.biblesTotalBytes)})` : '(none)';
      }
      const umMeta = $('#bakUserModsMeta');
      if (umMeta) {
        const n = (est.userModules || []).length;
        umMeta.textContent = n ? `(${n} module${n === 1 ? '' : 's'}, ~${fmtBytes(est.userModulesTotalBytes)})` : '(none)';
      }
      const adMeta = $('#bakAddonsMeta');
      if (adMeta) {
        adMeta.textContent = est.addonsCount ? `(optional — ${est.addonsCount} add-on${est.addonsCount === 1 ? '' : 's'}, ~${fmtBytes(est.addonsTotalBytes)})` : '(optional — none installed)';
      }
      const imMeta = $('#bakImportedMeta');
      if (imMeta) {
        imMeta.textContent = est.importedCount ? `(optional — ${est.importedCount} file${est.importedCount === 1 ? '' : 's'}, ~${fmtBytes(est.importedTotalBytes)})` : '(optional — none)';
      }
      renderBiblePicker(est);
      renderUserModPicker(est);
    } catch (_) {}
  }

  function setStatus(msg, isErr) {
    const el = $('#bakStatus');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isErr ? '#e06c75' : '';
  }

  /* ---------------- Browser / Android .tmbak ZIP fallback ---------------- */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; }
    return t;
  })();
  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function makeStoredZip(entries) {
    const te = new TextEncoder();
    const locals = [], centrals = [];
    let off = 0;
    for (const [name, content] of Object.entries(entries)) {
      const nm = te.encode(name);
      const raw = content instanceof Uint8Array ? content : te.encode(String(content));
      const crc = crc32(raw);
      const h = new Uint8Array(30); const hdv = new DataView(h.buffer);
      hdv.setUint32(0, 0x04034b50, true); hdv.setUint16(4, 20, true); hdv.setUint16(6, 0x0800, true);
      hdv.setUint16(8, 0, true); hdv.setUint32(14, crc, true); hdv.setUint32(18, raw.length, true);
      hdv.setUint32(22, raw.length, true); hdv.setUint16(26, nm.length, true);
      const c = new Uint8Array(46); const cdv = new DataView(c.buffer);
      cdv.setUint32(0, 0x02014b50, true); cdv.setUint16(4, 20, true); cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true); cdv.setUint16(10, 0, true); cdv.setUint32(16, crc, true);
      cdv.setUint32(20, raw.length, true); cdv.setUint32(24, raw.length, true);
      cdv.setUint16(28, nm.length, true); cdv.setUint32(42, off, true);
      locals.push(h, nm, raw); centrals.push(c, nm);
      off += 30 + nm.length + raw.length;
    }
    const cdLen = centrals.reduce((s, b) => s + b.length, 0);
    const e = new Uint8Array(22); const edv = new DataView(e.buffer);
    edv.setUint32(0, 0x06054b50, true); edv.setUint16(8, Object.keys(entries).length, true);
    edv.setUint16(10, Object.keys(entries).length, true); edv.setUint32(12, cdLen, true); edv.setUint32(16, off, true);
    const total = off + cdLen + 22;
    const out = new Uint8Array(total);
    let p = 0;
    for (const part of [...locals, ...centrals, e]) { out.set(part, p); p += part.length; }
    return out;
  }
  async function unzipBrowser(ab) {
    const u8 = new Uint8Array(ab); const dv = new DataView(ab);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Not a valid .tmbak ZIP archive');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const td = new TextDecoder('utf-8');
    const map = new Map();
    for (let k = 0; k < count; k++) {
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const offset = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nlen)).replace(/\\/g, '/');
      p += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      const start = offset + 30 + dv.getUint16(offset + 26, true) + dv.getUint16(offset + 28, true);
      const slice = u8.subarray(start, start + compSize);
      if (method === 0) map.set(name, slice.slice());
      else if (method === 8 && typeof DecompressionStream === 'function') {
        const ds = new DecompressionStream('deflate-raw');
        const w = ds.writable.getWriter(); w.write(slice); w.close();
        map.set(name, new Uint8Array(await new Response(ds.readable).arrayBuffer()));
      }
    }
    return map;
  }

  async function browserSaveLocal(opts) {
    const files = {};
    const counts = { settings: false, study: null, userModules: 0, importedModules: 0, addons: 0 };
    if (opts.settings && typeof state !== 'undefined' && state && state.settings) {
      files['settings.json'] = JSON.stringify(state.settings, null, 2);
      counts.settings = true;
    }
    if (opts.study && window.api && api.userData) {
      const ud = await api.userData();
      files['study-data.json'] = JSON.stringify({ kind: 'timotheos-study-backup', format: 1, app: 'Timotheos', made: new Date().toISOString(), data: ud });
      counts.study = { notes: Object.keys(ud.notes || {}).length, highlights: Object.keys(ud.highlights || {}).length };
    }
    if (opts.addons && window.TimotheosAddons) {
      const list = TimotheosAddons.list();
      files['addons-mobile.json'] = JSON.stringify(list);
      counts.addons = list.length;
    }
    const manifest = { kind: 'timotheos-full-backup', schema: 1, app: 'Timotheos', device: 'Android', createdAt: new Date().toISOString(), included: opts, counts };
    files['backup-manifest.json'] = JSON.stringify(manifest, null, 2);
    const bytes = makeStoredZip(files);
    const d = new Date(); const p = n => String(n).padStart(2, '0');
    const name = `Timotheos-Backup_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.tmbak`;
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setStatus(`Saved ${name} (${fmtBytes(bytes.length)})`);
    notify(`Backup saved: ${name}`);
  }

  async function browserRestoreLocal() {
    const file = await new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.tmbak,.zip';
      inp.onchange = () => resolve((inp.files && inp.files[0]) || null);
      inp.click();
    });
    if (!file) return;
    const map = await unzipBrowser(await file.arrayBuffer());
    const td = new TextDecoder('utf-8');
    if (!map.has('backup-manifest.json')) throw new Error('Not a Timotheos full backup (.tmbak)');
    const mf = JSON.parse(td.decode(map.get('backup-manifest.json')));
    const info = {
      createdAt: mf.createdAt || '', device: mf.device || '', sizeBytes: file.size,
      hasSettings: map.has('settings.json'), hasStudy: map.has('study-data.json'),
      userModules: [], importedModules: [], addons: mf.addons || [], hasAddons: map.has('addons-mobile.json'), counts: mf.counts || {}
    };
    const choice = await showRestoreDialog(info, file.name);
    if (!choice) return;
    if (choice.settings && map.has('settings.json') && window.save) {
      const s = JSON.parse(td.decode(map.get('settings.json')));
      save(s);
      if (window.TimotheosOptions && TimotheosOptions.apply) TimotheosOptions.apply();
    }
    if (choice.study && map.has('study-data.json') && window.api && api.setUserData) {
      const parsed = JSON.parse(td.decode(map.get('study-data.json')));
      const d = parsed.data || parsed;
      for (const [k, v] of Object.entries(d)) await api.setUserData(k, v);
      if (window.TimotheosStudy && TimotheosStudy.load) await TimotheosStudy.load();
    }
    setStatus('Backup restored.');
    notify('Backup restored cleanly');
  }

  /* ---------------- Restore Preview Modal ---------------- */
  async function showRestoreDialog(info, label) {
    if (!window.TimotheosModules || !TimotheosModules.modal) return null;
    const when = info.createdAt ? new Date(info.createdAt).toLocaleString() : 'Unknown date';
    const st = info.counts && info.counts.study;
    const studyLine = st ? `${st.notes || 0} notes, ${st.highlights || 0} highlights, ${st.bookmarks || 0} bookmarks` : 'included';
    const html = `
      <p class="small"><b>File:</b> ${esc(label)} (${fmtBytes(info.sizeBytes)})<br>
      <b>Created:</b> ${esc(when)}${info.device ? ` on ${esc(info.device)}` : ''}</p>
      <div class="bak-checks">
        ${info.hasSettings ? `<label><input type="checkbox" id="rstSettings" checked> Settings &amp; Layouts</label>` : ''}
        ${info.hasStudy ? `<label><input type="checkbox" id="rstStudy" checked> My Study Data (${esc(studyLine)})</label>` : ''}
        ${(info.bibles && info.bibles.length) ? `<label><input type="checkbox" id="rstBibles" checked> Bibles (${info.bibles.length})</label>` : ''}
        ${info.userModules.length ? `<label><input type="checkbox" id="rstUserMods" checked> User Modules (${info.userModules.length})</label>` : ''}
        ${info.hasAddons ? `<label><input type="checkbox" id="rstAddons" checked> Installed Add-ons (${info.addons.length || 'included'})</label>` : ''}
        ${info.importedModules.length ? `<label><input type="checkbox" id="rstImported"> Imported Library Modules (${info.importedModules.length})</label>` : ''}
      </div>
      <div class="bak-mode">
        <label><input type="radio" name="rstMode" value="merge" checked> <b>Merge</b> (recommended — keep existing items and add missing ones)</label>
        <label><input type="radio" name="rstMode" value="replace"> <b>Replace</b> (overwrites selected sections; saves an automatic local safety copy first)</label>
      </div>`;
    let picked = null;
    const ok = await TimotheosModules.modal('Restore Timotheos Backup', html, [
      { label: 'Cancel', value: false },
      { label: 'Restore Selected', value: true, primary: true }
    ]);
    if (!ok) return null;
    const modeEl = document.querySelector('input[name="rstMode"]:checked');
    picked = {
      mode: modeEl ? modeEl.value : 'merge',
      settings: !!($('#rstSettings') && $('#rstSettings').checked),
      study: !!($('#rstStudy') && $('#rstStudy').checked),
      bibles: !!($('#rstBibles') && $('#rstBibles').checked),
      userModules: !!($('#rstUserMods') && $('#rstUserMods').checked),
      addons: !!($('#rstAddons') && $('#rstAddons').checked),
      importedModules: !!($('#rstImported') && $('#rstImported').checked)
    };
    return picked;
  }

  async function applyPostRestore(res) {
    if (res && res.addons && window.TimotheosAddons && TimotheosAddons.refresh) {
      try { await TimotheosAddons.refresh(true); } catch (_) {}
    }
    if (res && res.settings && typeof state !== 'undefined' && state) {
      state.settings = Object.assign({}, state.settings || {}, res.settings);
      if (window.TimotheosOptions && TimotheosOptions.apply) TimotheosOptions.apply();
      if (window.TimotheosOptions && TimotheosOptions.syncForm) TimotheosOptions.syncForm();
      if (window.TimotheosSkins && TimotheosSkins.colors) TimotheosSkins.colors();
      if (window.TimotheosDock && res.settings.dock && TimotheosDock.setLayout) {
        try { TimotheosDock.setLayout(res.settings.dock); } catch (_) {}
      }
      if (typeof renderChapter === 'function') {
        try { renderChapter(false); } catch (_) {}
      }
    }
    if (res && res.study && window.TimotheosStudy && TimotheosStudy.load) {
      try { await TimotheosStudy.load(); } catch (_) {}
    }
    if (res && (res.bibles || res.userModules || res.importedModules) && window.refreshModules) {
      try { await refreshModules(); } catch (_) {}
    }
    const parts = [];
    if (res.settings) parts.push('settings');
    if (res.study) parts.push('study data');
    if (res.bibles) parts.push(`${res.bibles} Bible${res.bibles === 1 ? '' : 's'}`);
    if (res.userModules) parts.push(`${res.userModules} user module${res.userModules === 1 ? '' : 's'}`);
    if (res.importedModules) parts.push(`${res.importedModules} imported module${res.importedModules === 1 ? '' : 's'}`);
    if (res.addons) parts.push(`${res.addons} add-on${res.addons === 1 ? '' : 's'}`);
    const summary = parts.length ? `Restored ${parts.join(', ')}.` : 'Nothing new to restore.';
    setStatus(summary);
    notify(summary);
  }

  /* ---------------- Android Native Folder Backup & Restore ---------------- */
  function androidGetFolder() {
    if (!hasAndroidBridge()) return null;
    try {
      const raw = window.TwFiles.getBackupFolder();
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  function androidPickFolder() {
    return new Promise(resolve => {
      if (!hasAndroidBridge()) return resolve(null);
      window.__twBackupFolderPicked = raw => {
        window.__twBackupFolderPicked = null;
        try { resolve(raw ? JSON.parse(raw) : null); } catch (_) { resolve(null); }
      };
      window.TwFiles.pickBackupFolder();
    });
  }

  function androidWritePlanToFolder(name, plan) {
    return new Promise((resolve, reject) => {
      window.__twBackupSaved = raw => {
        window.__twBackupSaved = null;
        try {
          const r = JSON.parse(raw || '{}');
          if (r.ok) resolve(r); else reject(new Error(r.error || 'Could not save backup'));
        } catch (e) { reject(e); }
      };
      window.TwFiles.writeBackupZipToFolder(name, JSON.stringify(plan));
    });
  }

  function androidSaveB64ToFolder(name, b64) {
    return new Promise((resolve, reject) => {
      window.__twBackupSaved = raw => {
        window.__twBackupSaved = null;
        try {
          const r = JSON.parse(raw || '{}');
          if (r.ok) resolve(r); else reject(new Error(r.error || 'Could not save backup'));
        } catch (e) { reject(e); }
      };
      window.TwFiles.saveBackupToFolder(name, b64);
    });
  }

  function androidReadUri(uri) {
    return new Promise((resolve, reject) => {
      window.__twBackupRead = raw => {
        window.__twBackupRead = null;
        try {
          const r = JSON.parse(raw || '{}');
          if (r.canceled) resolve({ canceled: true });
          else if (r.ok) resolve(r);
          else reject(new Error(r.error || 'Could not read backup file'));
        } catch (e) { reject(e); }
      };
      if (uri) window.TwFiles.readBackupUri(uri);
      else window.TwFiles.pickBackupFile();
    });
  }

  function syncAndroidFolderUi() {
    if (!hasAndroidBridge()) return;
    const lbl = $('#bakAndroidFolderLbl');
    const folder = androidGetFolder();
    if (lbl) {
      lbl.innerHTML = folder && folder.uri
        ? `Selected folder: <b>${esc(folder.label)}</b>`
        : 'No backup folder selected yet. Tap below to choose or create a folder.';
    }
    loadAndroidFolderList();
  }

  function loadAndroidFolderList() {
    const box = $('#bakAndroidList');
    if (!box || !hasAndroidBridge()) return;
    const folder = androidGetFolder();
    if (!folder || !folder.uri) {
      box.innerHTML = '<p class="small">Select or create a backup folder above to list saved backups here.</p>';
      return;
    }
    try {
      const items = JSON.parse(window.TwFiles.listFolderBackups() || '[]');
      if (!items.length) {
        box.innerHTML = `<p class="small">No <code>.tmbak</code> backups in <b>${esc(folder.label)}</b> yet.</p>`;
        return;
      }
      box.innerHTML = items.slice(0, 20).map(it => {
        const dt = it.mtime ? new Date(it.mtime).toLocaleString() : '';
        return `<div class="bak-cloud-row"><span><b>${esc(it.name)}</b><small>${esc(dt)}${dt ? ' · ' : ''}${fmtBytes(it.sizeBytes)}</small></span><span class="bak-row-btns" style="display:inline-flex;gap:6px;flex-shrink:0"><button type="button" class="pill" data-arest="${esc(it.uri)}">Restore…</button><button type="button" class="pill" data-adel="${esc(it.uri)}" data-aname="${esc(it.name)}" title="Delete this backup">Delete</button></span></div>`;
      }).join('');
    } catch (e) {
      box.innerHTML = `<p class="small">Could not read backup folder: ${esc(e.message || e)}</p>`;
    }
  }

  async function androidSaveLocal(opts) {
    let folder = androidGetFolder();
    if (!folder || !folder.uri) {
      setStatus('Choose or create a backup folder…');
      folder = await androidPickFolder();
      syncAndroidFolderUi();
      if (!folder || !folder.uri) { setStatus(''); return; }
    }
    setStatus('Preparing backup…');
    if (window.TwFiles && typeof window.TwFiles.writeBackupZipToFolder === 'function' && window.api && typeof api.backupPreparePlan === 'function') {
      const plan = await api.backupPreparePlan(opts);
      setStatus('Writing backup to ' + folder.label + '…');
      const saved = await androidWritePlanToFolder(plan.name, plan);
      const sizeTxt = saved.sizeBytes ? ` (${fmtBytes(saved.sizeBytes)})` : '';
      const msg = `Saved ${saved.name}${sizeTxt} to ${folder.label}`;
      setStatus(msg);
      notify(`Backup saved to ${folder.label}`);
      loadAndroidFolderList();
      return;
    }
    if (!hasWorkerPack()) { await browserSaveLocal(opts); return; }
    const packed = await api.backupPackB64(opts);
    setStatus('Saving backup to ' + folder.label + '…');
    const saved = await androidSaveB64ToFolder(packed.name, packed.b64);
    const msg = `Saved ${saved.name} (${fmtBytes(saved.sizeBytes)}) to ${folder.label}`;
    setStatus(msg);
    notify(`Backup saved to ${folder.label}`);
    loadAndroidFolderList();
  }

  async function androidRestoreFromRead(readRes) {
    if (!readRes || readRes.canceled) return;
    if (readRes.path && window.api && typeof api.backupInspectFile === 'function' && typeof api.backupRestoreFile === 'function') {
      setStatus('Inspecting backup…');
      const insp = await api.backupInspectFile(readRes.path);
      setStatus('');
      const choice = await showRestoreDialog(insp.info, readRes.name || 'backup.tmbak');
      if (!choice) return;
      setStatus('Restoring backup…');
      const out = await api.backupRestoreFile(readRes.path, choice);
      await applyPostRestore(out);
      return;
    }
    if (!hasWorkerPack()) throw new Error('Backup restore engine unavailable');
    setStatus('Inspecting backup…');
    const insp = await api.backupInspectB64(readRes.b64);
    setStatus('');
    const choice = await showRestoreDialog(insp.info, readRes.name || 'backup.tmbak');
    if (!choice) return;
    setStatus('Restoring backup…');
    const out = await api.backupRestoreB64(readRes.b64, choice);
    await applyPostRestore(out);
  }

  /* ---------------- Actions ---------------- */
  async function saveLocal() {
    const opts = selectedBackupOpts();
    if (!opts.settings && !opts.study && !opts.bibles && !opts.userModules && !opts.addons && !opts.importedModules) {
      setStatus('Select at least one item to back up.', true); return;
    }
    setStatus('Creating local backup…');
    try {
      if (hasAndroidBridge()) { await androidSaveLocal(opts); return; }
      if (!hasNative()) { await browserSaveLocal(opts); return; }
      const r = await api.backupLocalSave(opts);
      if (r.canceled) { setStatus(''); return; }
      const msg = `Saved local backup (${fmtBytes(r.sizeBytes)}): ${r.path}`;
      setStatus(msg);
      notify(`Backup saved (${fmtBytes(r.sizeBytes)})`);
    } catch (e) { setStatus('Backup failed: ' + (e.message || e), true); }
  }

  async function restoreLocal() {
    setStatus('');
    try {
      if (hasAndroidBridge()) {
        const readRes = await androidReadUri(null);
        await androidRestoreFromRead(readRes);
        return;
      }
      if (!hasNative()) { await browserRestoreLocal(); return; }
      const r = await api.backupLocalInspect();
      if (r.canceled) return;
      const choice = await showRestoreDialog(r.info, r.path.split(/[\\/]/).pop());
      if (!choice) return;
      setStatus('Restoring backup…');
      const out = await api.backupLocalRestore(r.path, choice);
      await applyPostRestore(out);
    } catch (e) { setStatus('Restore failed: ' + (e.message || e), true); }
  }

  async function saveCloud() {
    if (!hasNative()) { setStatus('Cloud folder backup is available on Desktop; use Local Backup on Android.', true); return; }
    if (window.TimotheosNetGate && !TimotheosNetGate.isAllowed(typeof state !== 'undefined' && state && state.settings)) {
      setStatus('Internet access is OFF (Options → Internet & Privacy). Enable it or use Local Backup.', true);
      return;
    }
    const opts = selectedBackupOpts();
    setStatus('Saving backup to cloud folder…');
    try {
      const r = await api.backupCloudSave(opts);
      const msg = `Saved to cloud: ${r.name} (${fmtBytes(r.sizeBytes)})`;
      setStatus(msg);
      notify(msg);
      await loadCloudList();
    } catch (e) { setStatus('Cloud backup failed: ' + (e.message || e), true); }
  }

  async function loadCloudList() {
    const box = $('#bakCloudList');
    if (!box) return;
    if (!hasNative()) { box.innerHTML = '<p class="small">On Android, save and restore `.tmbak` files locally (you can pick Google Drive or Downloads in Android’s file picker).</p>'; return; }
    try {
      const r = await api.backupCloudList();
      if (!r.folder) {
        box.innerHTML = '<p class="small">No cloud folder configured yet. Set a Google Drive, Dropbox, or OneDrive folder in <b>Options → Sync (PC)</b> to enable 1-click Cloud Backups.</p>';
        return;
      }
      if (!r.list.length) {
        box.innerHTML = `<p class="small">Cloud folder: <code>${esc(r.folder)}</code> — no backups yet.</p>`;
        return;
      }
      box.innerHTML = `<p class="small" style="margin-bottom:6px">Cloud folder: <code>${esc(r.folder)}</code></p>` + r.list.slice(0, 15).map(it => {
        const dt = new Date(it.mtime).toLocaleString();
        return `<div class="bak-cloud-row"><span><b>${esc(it.name)}</b><small>${esc(dt)} · ${fmtBytes(it.sizeBytes)}</small></span><span class="bak-row-btns" style="display:inline-flex;gap:6px;flex-shrink:0"><button type="button" class="pill" data-crest="${esc(it.path)}">Restore…</button><button type="button" class="pill" data-cdel="${esc(it.path)}" data-cname="${esc(it.name)}" title="Delete this backup">Delete</button></span></div>`;
      }).join('');
    } catch (e) {
      box.innerHTML = `<p class="small">Could not list cloud backups: ${esc(e.message || e)}</p>`;
    }
  }

  async function restoreCloud(filePath) {
    setStatus('Inspecting cloud backup…');
    try {
      const r = await api.backupCloudInspect(filePath);
      setStatus('');
      const choice = await showRestoreDialog(r.info, filePath.split(/[\\/]/).pop());
      if (!choice) return;
      setStatus('Restoring from cloud backup…');
      const out = await api.backupCloudRestore(filePath, choice);
      await applyPostRestore(out);
    } catch (e) { setStatus('Cloud restore failed: ' + (e.message || e), true); }
  }

  async function confirmDelete(name) {
    if (window.TimotheosModules && TimotheosModules.modal) {
      return !!(await TimotheosModules.modal(
        'Delete Backup',
        `<p>Permanently delete <b>${esc(name || 'this backup')}</b>?</p><p class="small">This cannot be undone.</p>`,
        [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }]
      ));
    }
    return window.confirm(`Permanently delete ${name || 'this backup'}?`);
  }

  async function deleteAndroidBackup(uri, name) {
    if (!window.TwFiles || typeof window.TwFiles.deleteBackupUri !== 'function') {
      setStatus('Delete is not supported on this build.', true); return;
    }
    if (!(await confirmDelete(name))) return;
    try {
      const r = JSON.parse(window.TwFiles.deleteBackupUri(uri) || '{}');
      if (!r.ok) throw new Error(r.error || 'Could not delete backup');
      setStatus(`Deleted ${name || 'backup'}`);
      notify(`Deleted ${name || 'backup'}`);
      loadAndroidFolderList();
    } catch (e) { setStatus('Delete failed: ' + (e.message || e), true); }
  }

  async function deleteCloudBackup(filePath, name) {
    if (!window.api || typeof api.backupCloudDelete !== 'function') return;
    if (!(await confirmDelete(name))) return;
    try {
      await api.backupCloudDelete(filePath);
      setStatus(`Deleted ${name || 'backup'}`);
      notify(`Deleted ${name || 'backup'}`);
      await loadCloudList();
    } catch (e) { setStatus('Delete failed: ' + (e.message || e), true); }
  }

  function wire() {
    const bLoc = $('#bakLocalSaveBtn'); if (bLoc && !bLoc._w) { bLoc._w = 1; bLoc.onclick = saveLocal; }
    const bLocR = $('#bakLocalRestoreBtn'); if (bLocR && !bLocR._w) { bLocR._w = 1; bLocR.onclick = restoreLocal; }
    const bCld = $('#bakCloudSaveBtn'); if (bCld && !bCld._w) { bCld._w = 1; bCld.onclick = saveCloud; }
    const bRef = $('#bakCloudRefreshBtn'); if (bRef && !bRef._w) { bRef._w = 1; bRef.onclick = loadCloudList; }
    const bPickF = $('#bakPickFolderBtn');
    if (bPickF && !bPickF._w) {
      bPickF._w = 1;
      bPickF.onclick = async () => {
        const f = await androidPickFolder();
        syncAndroidFolderUi();
        if (f && f.label) { setStatus(`Backup folder set to ${f.label}`); notify(`Backup folder: ${f.label}`); }
      };
    }
    const bARef = $('#bakAndroidRefreshBtn');
    if (bARef && !bARef._w) { bARef._w = 1; bARef.onclick = () => { loadAndroidFolderList(); notify('Backup list refreshed'); }; }
    const al = $('#bakAndroidList');
    if (al && !al._w) {
      al._w = 1;
      al.addEventListener('click', async e => {
        const del = e.target.closest('[data-adel]');
        if (del) { await deleteAndroidBackup(del.dataset.adel, del.dataset.aname); return; }
        const b = e.target.closest('[data-arest]');
        if (!b) return;
        try {
          setStatus('Reading backup file…');
          const readRes = await androidReadUri(b.dataset.arest);
          await androidRestoreFromRead(readRes);
        } catch (err) { setStatus('Restore failed: ' + (err.message || err), true); }
      });
    }
    const cl = $('#bakCloudList');
    if (cl && !cl._w) {
      cl._w = 1;
      cl.addEventListener('click', e => {
        const del = e.target.closest('[data-cdel]');
        if (del) { deleteCloudBackup(del.dataset.cdel, del.dataset.cname); return; }
        const b = e.target.closest('[data-crest]');
        if (b) restoreCloud(b.dataset.crest);
      });
    }
    const bibChk = $('#bakIncBibles');
    const bibPick = $('#bakBiblePicker');
    if (bibChk && bibPick && !bibChk._w) {
      bibChk._w = 1;
      bibChk.addEventListener('change', () => {
        bibPick.classList.toggle('hidden', !bibChk.checked);
        if (bibChk.checked && !lastEstimate) refreshEstimate();
      });
    }
    if (bibPick && !bibPick._w) {
      bibPick._w = 1;
      bibPick.addEventListener('change', () => updateBiblePickerSummary());
      bibPick.addEventListener('click', e => {
        const btn = e.target.closest('[data-bp]');
        if (!btn) return;
        const on = btn.dataset.bp === 'all';
        bibPick.querySelectorAll('input[data-bf]').forEach(c => { c.checked = on; });
        updateBiblePickerSummary();
      });
    }
    if (bibChk && bibPick) bibPick.classList.toggle('hidden', !bibChk.checked);
    const umChk = $('#bakIncUserMods');
    const umPick = $('#bakUserModPicker');
    if (umChk && umPick && !umChk._w) {
      umChk._w = 1;
      umChk.addEventListener('change', () => {
        umPick.classList.toggle('hidden', !umChk.checked);
        if (umChk.checked && !lastEstimate) refreshEstimate();
      });
    }
    if (umPick && !umPick._w) {
      umPick._w = 1;
      umPick.addEventListener('change', () => updateUserPickerSummary());
      umPick.addEventListener('click', e => {
        const btn = e.target.closest('[data-ump]');
        if (!btn) return;
        const mode = btn.dataset.ump;
        const SMALL_LIMIT = 5 * 1024 * 1024;
        umPick.querySelectorAll('input[data-umf]').forEach(c => {
          if (mode === 'all') c.checked = true;
          else if (mode === 'none') c.checked = false;
          else if (mode === 'small') c.checked = (Number(c.dataset.umsz) || 0) < SMALL_LIMIT;
        });
        updateUserPickerSummary();
      });
    }
    if (umChk && umPick) umPick.classList.toggle('hidden', !umChk.checked);
    refreshEstimate();
    if (hasAndroidBridge()) syncAndroidFolderUi();
    else loadCloudList();
  }

  window.TimotheosBackup = { wire, loadCloudList, saveLocal, restoreLocal, saveCloud };
})();
