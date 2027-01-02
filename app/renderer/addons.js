/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* Timotheos Modular Add-on Host (Renderer — PC + Android)
 * Phase 1: Zero-JS .tmskin (themes, phone Watchmaker presets, icon packs) & .tmfont (script font packs),
 * plus manifest registration & management for .tmx extensions and .tmpkg bundles. */
(() => {
  const ADDON_EXT_RE = /\.(tmskin|tmfont|tmx|tmpkg)$/i;
  const MIME = {
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'
  };
  const FONT_WEIGHTS = {
    regular: { weight: '400', style: 'normal' }, italic: { weight: '400', style: 'italic' },
    medium: { weight: '500', style: 'normal' }, semibold: { weight: '600', style: 'normal' },
    bold: { weight: '700', style: 'normal' }, boldItalic: { weight: '700', style: 'italic' }
  };

  let cachedList = [];
  let loadedFonts = [];
  let activeSkinCssMap = new Map();
  let origIcons = null;
  let origWmKeys = null;
  let activeFilter = 'all';

  const hasNative = () => !!(window.api && typeof api.addonsList === 'function');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeId = s => String(s || '').trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '_');
  const extOf = name => { const m = /\.[^.]+$/.exec(String(name || '')); return m ? m[0].toLowerCase() : ''; };

  /* ---------------- Browser / Android IndexedDB fallback ---------------- */
  const IDB_NAME = 'timotheos_addons_v1';
  const IDB_STORE = 'addons';

  function idbOpen() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE, { keyPath: 'id' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbAll() {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbPut(rec) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbDel(id) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function inflateRaw(u8) {
    if (typeof DecompressionStream !== 'function') throw new Error('Browser cannot decompress ZIP deflate streams');
    const ds = new DecompressionStream('deflate-raw');
    const w = ds.writable.getWriter();
    w.write(u8); w.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }

  async function unzipBrowser(arrayBuf) {
    const u8 = new Uint8Array(arrayBuf);
    const dv = new DataView(arrayBuf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Not a valid ZIP archive');
    const count = dv.getUint16(eocd + 10, true);
    if (count > 250) throw new Error('Add-on archive has too many files');
    let p = dv.getUint32(eocd + 16, true);
    const td = new TextDecoder('utf-8');
    const files = new Map();
    let total = 0;
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Damaged ZIP directory');
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const size = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const offset = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nlen)).replace(/\\/g, '/').replace(/^\/+/, '');
      p += 46 + nlen + xlen + clen;
      if (!name || name.endsWith('/')) continue;
      if (name.includes('..') || /^[A-Za-z]:/.test(name)) throw new Error('Unsafe path in archive: ' + name);
      total += size;
      if (total > 32 * 1024 * 1024) throw new Error('Add-on exceeds 32 MB limit');
      if (dv.getUint32(offset, true) !== 0x04034b50) throw new Error('Damaged ZIP entry');
      const start = offset + 30 + dv.getUint16(offset + 26, true) + dv.getUint16(offset + 28, true);
      const slice = u8.subarray(start, start + compSize);
      const data = method === 0 ? slice.slice() : method === 8 ? await inflateRaw(slice) : (() => { throw new Error('Unsupported ZIP method ' + method); })();
      files.set(name, data);
    }
    if (!files.has('manifest.json')) {
      const mf = [...files.keys()].find(k => /(^|\/)manifest\.json$/i.test(k) && k.split('/').length === 2);
      if (mf) {
        const pref = mf.slice(0, mf.length - 'manifest.json'.length);
        const stripped = new Map();
        for (const [k, v] of files.entries()) if (k.startsWith(pref)) stripped.set(k.slice(pref.length), v);
        return stripped;
      }
    }
    return files;
  }

  function u8ToBase64(u8) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    return btoa(bin);
  }

  async function sha256Hex(arrayBuf) {
    try {
      const h = await crypto.subtle.digest('SHA-256', arrayBuf);
      return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return ''; }
  }

  async function installBrowserFile(file) {
    const ab = await file.arrayBuffer();
    const ext = extOf(file.name);
    const sha256 = await sha256Hex(ab);
    const files = await unzipBrowser(ab);
    const mfBytes = files.get('manifest.json');
    if (!mfBytes) throw new Error('Add-on package is missing manifest.json');
    const raw = JSON.parse(new TextDecoder('utf-8').decode(mfBytes));
    const id = String(raw.id || '').trim();
    if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(id)) throw new Error('Invalid add-on id in manifest.json');
    const name = String(raw.name || '').trim();
    if (!name) throw new Error('manifest.json is missing a "name"');
    const typeRaw = String(raw.type || '').toLowerCase();
    const type = ['skin', 'theme', 'font', 'extension', 'bundle'].includes(typeRaw)
      ? (typeRaw === 'theme' ? 'skin' : typeRaw)
      : (ext === '.tmskin' ? 'skin' : ext === '.tmfont' ? 'font' : ext === '.tmpkg' ? 'bundle' : 'extension');
    const license = String(raw.license || 'Free').trim();
    if (/\b(paid|commercial-only|paywall)\b/i.test(license)) throw new Error('Only free add-ons are permitted in Timotheos');

    if (type === 'bundle') {
      const out = [];
      for (const [k, v] of files.entries()) {
        if (ADDON_EXT_RE.test(k) && !/\.tmpkg$/i.test(k)) {
          out.push(...await installBrowserFile(new File([v], k.split('/').pop())));
        }
      }
      if (!out.length) throw new Error('Bundle contains no .tmskin, .tmfont, or .tmx packages');
      return out;
    }

    const contributes = raw.contributes && typeof raw.contributes === 'object' ? raw.contributes : {};
    const td = new TextDecoder('utf-8');
    const themes = [];
    let phonePresets = null;
    let iconPack = null;
    const fonts = [];

    if (type === 'skin') {
      for (const t of (Array.isArray(contributes.themes) ? contributes.themes : [])) {
        if (!t || !t.id) continue;
        let css = '';
        if (t.css && files.has(t.css)) {
          css = td.decode(files.get(t.css)).replace(/@import\s+[^;]+;/gi, '/* @import removed */');
          const base = t.css.includes('/') ? t.css.slice(0, t.css.lastIndexOf('/') + 1) : '';
          css = css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (m, q, ref) => {
            const r = String(ref || '').trim();
            if (!r || r.startsWith('data:') || r.startsWith('#')) return m;
            if (/^[a-z]+:/i.test(r)) return 'none';
            const key = (base + r).replace(/^\.\//, '');
            const b = files.get(key) || files.get(r);
            const mime = MIME[extOf(key)];
            return (b && mime) ? `url("data:${mime};base64,${u8ToBase64(b)}")` : 'none';
          });
        }
        themes.push({
          id: String(t.id),
          key: `addon-${safeId(id)}-${safeId(t.id)}`,
          label: String(t.label || t.name || t.id),
          dark: String(t.mode || '').toLowerCase() === 'dark' || !!t.dark,
          vars: t.vars && typeof t.vars === 'object' ? t.vars : {},
          css
        });
      }
      if (contributes.phonePresets && typeof contributes.phonePresets === 'object') phonePresets = contributes.phonePresets;
      if (contributes.iconPack && files.has(contributes.iconPack)) {
        try { iconPack = JSON.parse(td.decode(files.get(contributes.iconPack))); } catch (e) { /* ignore */ }
      }
    } else if (type === 'font') {
      for (const f of (Array.isArray(contributes.fonts) ? contributes.fonts : [])) {
        if (!f || !f.family || !f.files) continue;
        const faces = [];
        for (const [slot, rel] of Object.entries(f.files)) {
          const b = files.get(rel);
          const fext = extOf(rel);
          const mime = MIME[fext];
          if (!b || !mime || !mime.startsWith('font/')) continue;
          const meta = FONT_WEIGHTS[slot] || { weight: '400', style: 'normal' };
          const fmt = fext === '.woff2' ? 'woff2' : fext === '.woff' ? 'woff' : fext === '.otf' ? 'opentype' : 'truetype';
          faces.push({ weight: meta.weight, style: meta.style, format: fmt, src: `data:${mime};base64,${u8ToBase64(b)}` });
        }
        if (faces.length) {
          fonts.push({
            family: String(f.family),
            scripts: Array.isArray(f.scripts) ? f.scripts.map(String) : ['latin'],
            role: String(f.role || 'bible'),
            lineHeight: Number(f.lineHeight || 0) || null,
            faces
          });
        }
      }
    }

    const rec = {
      id,
      type,
      enabled: true,
      installedAt: new Date().toISOString(),
      sha256,
      manifest: {
        schema: Number(raw.schema || 1),
        id, type, name,
        version: String(raw.version || '1.0.0'),
        description: String(raw.description || ''),
        author: String(raw.author || 'Unknown'),
        license,
        homepage: String(raw.homepage || ''),
        minAppVersion: String(raw.minAppVersion || ''),
        platforms: Array.isArray(raw.platforms) && raw.platforms.length ? raw.platforms.map(String) : ['desktop', 'android'],
        permissions: Array.isArray(raw.permissions) ? raw.permissions.map(String) : [],
        contributes
      },
      themes, phonePresets, iconPack, fonts
    };
    await idbPut(rec);
    return [rec];
  }

  /* ---------------- Applying Add-ons to Live App ---------------- */
  function buildSkinVars(rawVars, dark) {
    const base = dark ? {
      bg: '#16181d', panel: '#1e2128', card: '#242832', line: '#2f3542',
      text: '#e8e4dc', muted: '#9aa0ac', accent: '#d8b46f', 'accent-soft': '#2c271e',
      woj: '#ff8f86', added: '#9aa0ac', strong: '#7db4ff', morph: '#c79dff',
      sel: '#2a261e', heading: '#e5cfa0', fn: '#7db4ff', textbg: '#14161b',
      tool: '#1a1d24', tooltext: '#e8e4dc', captext: '#e8e4dc', tex: 'transparent',
      'sb-track': '#1c1f26', 'sb-thumb': '#3a404f', 'sb-thumb-hover': '#4d5568', 'sb-thumb-active': '#d8b46f'
    } : {
      bg: '#f7f4ee', panel: '#eee9df', card: '#ffffff', line: '#dcd5c7',
      text: '#231f1a', muted: '#6b6459', accent: '#8c5a2b', 'accent-soft': '#efe3d3',
      woj: '#b3261e', added: '#6b6459', strong: '#255c99', morph: '#733e99',
      sel: '#efe5d1', heading: '#5c3c1e', fn: '#255c99', textbg: '#fcfaf5',
      tool: '#e9e2d4', tooltext: '#231f1a', captext: '#ffffff', tex: 'transparent',
      'sb-track': '#eee9df', 'sb-thumb': '#c6beb0', 'sb-thumb-hover': '#aba192', 'sb-thumb-active': '#8c5a2b'
    };
    const v = Object.assign({}, base, rawVars || {});
    for (const k of ['cap-bible', 'cap-lib', 'cap-cmt', 'cap-dict', 'cap-search', 'cap-study']) {
      if (!v[k]) v[k] = v.accent;
    }
    return v;
  }

  function applySkins(list) {
    activeSkinCssMap.clear();
    // 1. Register / refresh desktop & phone SKINS
    const SKINS = window.TimotheosOptions && TimotheosOptions.SKINS;
    if (SKINS) {
      for (const k of Object.keys(SKINS)) if (k.startsWith('addon-')) delete SKINS[k];
      for (const a of list) {
        if (!a.enabled || a.type !== 'skin') continue;
        for (const t of (a.themes || [])) {
          SKINS[t.key] = {
            name: t.label,
            dark: !!t.dark,
            addon: true,
            addonId: a.id,
            author: (a.manifest && a.manifest.author) || '',
            v: buildSkinVars(t.vars, !!t.dark)
          };
          if (t.css) activeSkinCssMap.set(t.key, t.css);
        }
      }
    }

    // 2. Register phone Watchmaker presets (.tmskin phonePresets)
    const WM = window.TimotheosSkins && TimotheosSkins.WM;
    if (WM) {
      if (!origWmKeys) {
        origWmKeys = {
          pages: new Set(Object.keys(WM.PAGES || {})),
          tones: new Set(Object.keys(WM.TONES || {})),
          pageTones: new Set(Object.keys(WM.PAGE_TONES || {})),
          keys: new Set(Object.keys(WM.KEYS || {}))
        };
      }
      // Clean previously injected add-on presets
      for (const k of Object.keys(WM.PAGES || {})) if (!origWmKeys.pages.has(k)) delete WM.PAGES[k];
      for (const k of Object.keys(WM.TONES || {})) if (!origWmKeys.tones.has(k)) delete WM.TONES[k];
      for (const k of Object.keys(WM.PAGE_TONES || {})) if (!origWmKeys.pageTones.has(k)) delete WM.PAGE_TONES[k];
      for (const k of Object.keys(WM.KEYS || {})) if (!origWmKeys.keys.has(k)) delete WM.KEYS[k];

      for (const a of list) {
        if (!a.enabled || a.type !== 'skin' || !a.phonePresets) continue;
        const pp = a.phonePresets;
        for (const p of (Array.isArray(pp.bibleBackgrounds) ? pp.bibleBackgrounds : [])) {
          if (!p || !p.id || !p.bg) continue;
          const k = `addon-${safeId(a.id)}-${safeId(p.id)}`;
          WM.PAGES[k] = {
            name: `${p.label || p.name || p.id} (Add-on)`,
            bg: p.bg, ink: p.ink || '#222222', muted: p.muted || p.ink || '#666666',
            acc: p.accent || p.acc || '#8c5a2b', dark: !!p.dark
          };
        }
        for (const t of (Array.isArray(pp.toolbarTones) ? pp.toolbarTones : [])) {
          if (!t || !t.id || !t.bg) continue;
          const k = `addon-${safeId(a.id)}-${safeId(t.id)}`;
          WM.TONES[k] = { name: `${t.label || t.id} (Add-on)`, bg: t.bg, ink: t.ink || '#ffffff', dark: t.dark !== false };
        }
        for (const kdef of (Array.isArray(pp.keycaps) ? pp.keycaps : [])) {
          if (!kdef || !kdef.id || !kdef.bg) continue;
          const k = `addon-${safeId(a.id)}-${safeId(kdef.id)}`;
          WM.KEYS[k] = { name: `${kdef.label || kdef.id} (Add-on)`, bg: kdef.bg, ink: kdef.ink || '#ffffff', bdr: kdef.border || kdef.bdr || 'rgba(255,255,255,0.2)' };
        }
      }
      // Reset cached Watchmaker <select> options so new add-on presets appear immediately
      ['#wmPageSel', '#wmToneSel', '#wmKeySel'].forEach(sel => { const el = document.querySelector(sel); if (el) el.innerHTML = ''; });
    }

    // 3. Apply custom SVG icon packs (layered cleanly over any selected built-in icon set)
    if (window.TimotheosIcons && typeof TimotheosIcons.setAddonPack === 'function') {
      const merged = {};
      for (const a of list) {
        if (!a.enabled || !a.iconPack) continue;
        for (const [k, svg] of Object.entries(a.iconPack)) {
          if (typeof svg === 'string' && !/<script|on\w+\s*=/i.test(svg)) merged[k] = svg;
        }
      }
      TimotheosIcons.setAddonPack(merged);
    } else {
      const iconsMap = (window.TimotheosIcons && window.TimotheosIcons.ICONS) || window.ICONS;
      if (iconsMap) {
        if (!origIcons) origIcons = Object.assign({}, iconsMap);
        else Object.assign(iconsMap, origIcons);
        for (const a of list) {
          if (!a.enabled || !a.iconPack) continue;
          for (const [k, svg] of Object.entries(a.iconPack)) {
            if (typeof svg === 'string' && !/<script|on\w+\s*=/i.test(svg)) iconsMap[k] = svg;
          }
        }
        if (window.TimotheosIcons && TimotheosIcons.refreshIcons) TimotheosIcons.refreshIcons(document);
      }
    }

    syncActiveSkinCss();
  }

  function syncActiveSkinCss() {
    let el = document.getElementById('timotheos-addon-skin-css');
    const a = window.TimotheosOptions && TimotheosOptions.appearance ? TimotheosOptions.appearance() : null;
    const phone = document.documentElement.classList.contains('sk');
    const skinKey = a ? (phone ? (a.phoneSkin || a.skin) : a.skin) : '';
    const css = (skinKey && activeSkinCssMap.get(skinKey)) || '';
    if (!css) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('style'); el.id = 'timotheos-addon-skin-css'; document.head.appendChild(el); }
    el.textContent = css;
  }

  function applyFonts(list) {
    loadedFonts = [];
    const rules = [];
    for (const a of list) {
      if (!a.enabled || a.type !== 'font') continue;
      for (const f of (a.fonts || [])) {
        if (!f || !f.family || !Array.isArray(f.faces)) continue;
        const fam = String(f.family).replace(/['"\\]/g, '');
        if (!loadedFonts.includes(fam)) loadedFonts.push(fam);
        for (const face of f.faces) {
          rules.push(`@font-face{font-family:'${fam}';src:url("${face.src}") format("${face.format}");font-weight:${face.weight};font-style:${face.style};font-display:swap;}`);
        }
      }
    }
    let el = document.getElementById('timotheos-addon-fonts-css');
    if (!rules.length) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('style'); el.id = 'timotheos-addon-fonts-css'; document.head.appendChild(el); }
    el.textContent = rules.join('\n');
  }

  async function refresh(applyNow = true) {
    try {
      cachedList = hasNative() ? (await api.addonsList()) : (await idbAll());
    } catch (e) { cachedList = []; }
    applySkins(cachedList);
    applyFonts(cachedList);
    syncActiveEditorState();
    if (applyNow && window.TimotheosOptions) {
      try {
        if (TimotheosOptions.refreshAddons) TimotheosOptions.refreshAddons();
      } catch (e) { /* none */ }
    }
    renderPanel();
    return cachedList;
  }

  /* ---------------- Install / Toggle / Remove ---------------- */
  async function installFromPicker() {
    let res;
    if (hasNative()) {
      res = await api.addonsInstallDialog();
      if (res.canceled) return res;
    } else {
      const files = await new Promise(resolve => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.multiple = true; inp.accept = '.tmskin,.tmfont,.tmx,.tmpkg,.zip';
        inp.onchange = () => resolve([...(inp.files || [])]);
        inp.click();
      });
      if (!files.length) return { canceled: true, installed: [] };
      const installed = [], errors = [];
      for (const f of files) {
        try { installed.push(...await installBrowserFile(f)); }
        catch (e) { errors.push({ file: f.name, error: e.message || String(e) }); }
      }
      res = { canceled: false, installed, errors };
    }
    await refresh(true);
    notifyInstallResult(res);
    return res;
  }

  async function installPaths(paths) {
    if (!hasNative()) return { installed: [], errors: [] };
    const res = await api.addonsInstallFiles(paths);
    await refresh(true);
    notifyInstallResult(res);
    return res;
  }

  function notifyInstallResult(res) {
    const ok = (res && res.installed) || [];
    const errs = (res && res.errors) || [];
    const msg = [];
    if (ok.length) msg.push(`Installed ${ok.length} add-on${ok.length === 1 ? '' : 's'}: ${ok.map(a => a.manifest.name).join(', ')}`);
    if (errs.length) msg.push(`Could not install: ${errs.map(e => `${e.file} (${e.error})`).join('; ')}`);
    if (!msg.length) return;
    if (window.flashMsg) flashMsg(msg.join(' · '));
    else if (window.PUI && PUI.flash) PUI.flash(msg.join(' · '));
  }

  async function toggleEnabled(id, on) {
    if (hasNative()) {
      cachedList = await api.addonsSetEnabled(id, on);
    } else {
      const all = await idbAll();
      const rec = all.find(a => a.id === id);
      if (rec) { rec.enabled = !!on; await idbPut(rec); }
    }
    await refresh(true);
  }

  async function removeAddon(id) {
    const item = cachedList.find(a => a.id === id);
    const label = (item && item.manifest && item.manifest.name) || id;
    if (window.TimotheosModules && TimotheosModules.modal) {
      const ok = await TimotheosModules.modal('Remove add-on', `<p>Remove <b>${esc(label)}</b> from Timotheos?</p><p class="small">Your Bible modules, notes, and highlights are not affected.</p>`, [
        { label: 'Cancel', value: false },
        { label: 'Remove', value: true, primary: true }
      ]);
      if (!ok) return;
    }
    if (hasNative()) cachedList = await api.addonsRemove(id);
    else await idbDel(id);
    await refresh(true);
  }

  function showInfo(id) {
    const a = cachedList.find(x => x.id === id);
    if (!a || !window.TimotheosModules || !TimotheosModules.modal) return;
    const m = a.manifest || {};
    const perms = (m.permissions && m.permissions.length) ? m.permissions.map(p => `<code>${esc(p)}</code>`).join(', ') : 'None (zero-JS declarative pack)';
    const html = `
      <div class="addon-info">
        <p><b>${esc(m.name)}</b> <span class="small">v${esc(m.version || '1.0.0')} · ${esc(a.type)}</span></p>
        ${m.description ? `<p>${esc(m.description)}</p>` : ''}
        <p class="small"><b>ID:</b> <code>${esc(a.id)}</code><br>
        <b>Author:</b> ${esc(m.author || 'Unknown')}<br>
        <b>License:</b> ${esc(m.license || 'Free')}<br>
        <b>Platforms:</b> ${esc((m.platforms || ['desktop', 'android']).join(', '))}<br>
        <b>Permissions:</b> ${perms}<br>
        ${a.sha256 ? `<b>SHA-256:</b> <code>${esc(a.sha256.slice(0, 16))}…</code>` : ''}</p>
      </div>`;
    TimotheosModules.modal(m.name || 'Add-on details', html, [{ label: 'Close', value: true, primary: true }]);
  }

  /* ---------------- Options -> Add-ons UI ---------------- */
  function summaryOf(a) {
    if (a.type === 'skin') {
      const parts = [];
      if (a.themes && a.themes.length) parts.push(`${a.themes.length} theme${a.themes.length === 1 ? '' : 's'}`);
      if (a.phonePresets) parts.push('phone presets');
      if (a.iconPack) parts.push('icon pack');
      return parts.join(' · ') || 'Skin pack';
    }
    if (a.type === 'font') {
      const fams = (a.fonts || []).map(f => f.family);
      return fams.length ? `${fams.length} font${fams.length === 1 ? '' : 's'}: ${fams.join(', ')}` : 'Font pack';
    }
    const parts = [];
    if (a.editor) parts.push('Rich text editor');
    if (a.iconPack) parts.push(`Icon pack (${Object.keys(a.iconPack).length} icons)`);
    return parts.length ? parts.join(' · ') : 'Extension (.tmx)';
  }

  const ICON_SOURCES_HTML = `<div class="addon-sources small" style="margin-top:10px;padding:8px 10px;border:1px solid var(--line);border-radius:7px;line-height:1.5">
    <b>More free icon sets</b> (download any SVG <code>.zip</code> and install it here — Timotheos auto-converts &amp; applies it live):
    <a class="link" data-href="https://phosphoricons.com/">Phosphor Icons</a> ·
    <a class="link" data-href="https://tabler.io/icons">Tabler Icons</a> ·
    <a class="link" data-href="https://lucide.dev/icons/">Lucide</a> ·
    <a class="link" data-href="https://github.com/microsoft/fluentui-system-icons">Fluent UI</a> ·
    <a class="link" data-href="https://www.mingcute.com/">MingCute</a>
  </div>`;

  function renderPanel() {
    const box = document.getElementById('addonsList');
    if (!box) return;
    const filtered = activeFilter === 'all' ? cachedList : cachedList.filter(a => a.type === activeFilter);
    const filters = document.querySelectorAll('#addonFilters [data-af]');
    filters.forEach(b => b.classList.toggle('on', b.dataset.af === activeFilter));

    if (!filtered.length) {
      box.innerHTML = `<div class="addon-empty">
        <p><b>${cachedList.length ? 'No add-ons in this category.' : 'No add-ons installed yet.'}</b></p>
        <p class="small">Install free community packs using <b>Install add-on…</b> (or drag and drop files onto Timotheos on PC):</p>
        <ul class="small">
          <li><code>.tmskin</code> — Themes, phone toolbar &amp; Bible background presets, icon packs (zero-JS, safe)</li>
          <li><code>.tmfont</code> — Script font packs for Greek, Hebrew, Latin, and more (zero-JS, safe)</li>
          <li><code>.tmx</code> — Extensions (rich text editor, icon packs) — live immediately, no restart</li>
          <li><code>.zip</code> — Raw SVG icon packs (auto-converted to a Timotheos icon pack on install)</li>
        </ul>
      </div>${ICON_SOURCES_HTML}`;
      return;
    }

    box.innerHTML = filtered.map(a => {
      const m = a.manifest || {};
      const badge = a.type === 'skin' ? 'Skin' : a.type === 'font' ? 'Font' : 'Extension';
      return `<div class="addon-card${a.enabled ? '' : ' off'}" data-aid="${esc(a.id)}">
        <div class="addon-head">
          <span class="addon-badge addon-b-${esc(a.type)}">${badge}</span>
          <b class="addon-name">${esc(m.name || a.id)}</b>
          <span class="addon-ver">v${esc(m.version || '1.0.0')}</span>
          <span class="grow"></span>
          <label class="addon-tog"><input type="checkbox" data-act="toggle" ${a.enabled ? 'checked' : ''}><span>${a.enabled ? 'On' : 'Off'}</span></label>
        </div>
        ${m.description ? `<p class="addon-desc">${esc(m.description)}</p>` : ''}
        <div class="addon-meta">
          <span>By ${esc(m.author || 'Unknown')} · ${esc(m.license || 'Free')} · ${esc(summaryOf(a))}</span>
          <span class="addon-acts">
            <button type="button" class="pill" data-act="info">Details</button>
            <button type="button" class="pill" data-act="remove">Remove</button>
          </span>
        </div>
      </div>`;
    }).join('') + ICON_SOURCES_HTML;
  }

  function wireUi() {
    const btn = document.getElementById('addonInstallBtn');
    if (btn && !btn._wired) {
      btn._wired = true;
      btn.addEventListener('click', () => installFromPicker());
    }
    const flt = document.getElementById('addonFilters');
    if (flt && !flt._wired) {
      flt._wired = true;
      flt.addEventListener('click', e => {
        const b = e.target.closest('[data-af]'); if (!b) return;
        activeFilter = b.dataset.af;
        renderPanel();
      });
    }
    const list = document.getElementById('addonsList');
    if (list && !list._wired) {
      list._wired = true;
      list.addEventListener('click', e => {
        const card = e.target.closest('[data-aid]'); if (!card) return;
        const id = card.dataset.aid;
        const act = e.target.closest('[data-act]'); if (!act) return;
        if (act.dataset.act === 'info') showInfo(id);
        else if (act.dataset.act === 'remove') removeAddon(id);
      });
      list.addEventListener('change', e => {
        const cb = e.target.closest('[data-act="toggle"]'); if (!cb) return;
        const card = cb.closest('[data-aid]'); if (!card) return;
        toggleEnabled(card.dataset.aid, cb.checked);
      });
    }
  }

  let loadedEditorKey = null;
  function activeEditorAddon() {
    return cachedList.find(a => a && a.enabled !== false && a.editor && a.editor.script) || null;
  }
  function editorKeyOf(a) {
    return a ? `${a.id}@${(a.manifest && a.manifest.version) || ''}:${a.sha256 || ''}` : null;
  }
  function syncActiveEditorState() {
    const key = editorKeyOf(activeEditorAddon());
    if (key !== loadedEditorKey) {
      loadedEditorKey = null;
      document.querySelectorAll('style[data-tm-addon-editor]').forEach(el => el.remove());
      if (!key) window.TimotheosEditorExtension = null;
    }
  }
  function hasRichEditor() {
    return !!activeEditorAddon();
  }
  function loadBlobScript(code) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const sc = document.createElement('script');
      sc.src = url;
      sc.onload = () => { URL.revokeObjectURL(url); sc.remove(); resolve(); };
      sc.onerror = e => { URL.revokeObjectURL(url); sc.remove(); reject(e); };
      document.head.appendChild(sc);
    });
  }
  async function mountRichEditor(hostEl, initialHtml) {
    const addon = activeEditorAddon();
    if (!addon || !hostEl) return null;
    const key = editorKeyOf(addon);
    try {
      if (loadedEditorKey !== key) {
        document.querySelectorAll('style[data-tm-addon-editor]').forEach(el => el.remove());
        if (addon.editor.css) {
          const st = document.createElement('style');
          st.dataset.tmAddonEditor = addon.id;
          st.textContent = addon.editor.css;
          document.head.appendChild(st);
        }
        window.TimotheosEditorExtension = null;
        await loadBlobScript(addon.editor.script);
        loadedEditorKey = key;
      }
      if (window.TimotheosEditorExtension && typeof window.TimotheosEditorExtension.mount === 'function') {
        return window.TimotheosEditorExtension.mount(hostEl, initialHtml);
      }
    } catch (e) {
      console.error('Rich editor add-on failed to mount:', e);
    }
    return null;
  }

  async function init() {
    wireUi();
    await refresh(true);
  }

  window.TimotheosAddons = {
    init,
    refresh,
    list: () => cachedList.slice(),
    fonts: () => loadedFonts.slice(),
    hasRichEditor,
    mountRichEditor,
    installFromPicker,
    installPaths,
    toggleEnabled,
    removeAddon,
    syncActiveSkinCss,
    isAddonFile: p => ADDON_EXT_RE.test(String(p || ''))
  };
})();
