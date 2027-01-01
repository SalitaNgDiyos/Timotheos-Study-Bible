/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
// Timotheos Modular Add-on Manager (Phase 1: .tmskin, .tmfont, .tmx manifest, .tmpkg bundles).
// Unpacks verified ZIP-based add-ons into <userData>/addons/<id>/, maintains registry.json,
// enforces zero-JS isolation for .tmskin and .tmfont packs, and returns renderer-ready payloads.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zip = require('./zip');

const ADDON_EXTS = new Set(['.tmskin', '.tmfont', '.tmx', '.tmpkg']);
const MAX_ENTRIES = 250;
const MAX_UNCOMPRESSED = 32 * 1024 * 1024; // 32 MB per pack

const MIME = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};

const FONT_WEIGHTS = {
  regular: { weight: '400', style: 'normal' },
  italic: { weight: '400', style: 'italic' },
  medium: { weight: '500', style: 'normal' },
  semibold: { weight: '600', style: 'normal' },
  bold: { weight: '700', style: 'normal' },
  boldItalic: { weight: '700', style: 'italic' }
};

function safeDirName(id) {
  return String(id || '').trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '_');
}

function isSafeRel(rel) {
  if (!rel || typeof rel !== 'string') return false;
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('/') || norm.includes('..') || /^[A-Za-z]:/.test(norm)) return false;
  return true;
}

function readRegistry(dir) {
  const p = path.join(dir, 'registry.json');
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (j && Array.isArray(j.addons)) return j;
  } catch (e) { /* fresh registry */ }
  return { schema: 1, addons: [] };
}

function writeRegistry(dir, reg) {
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, 'registry.json.tmp');
  const dst = path.join(dir, 'registry.json');
  fs.writeFileSync(tmp, JSON.stringify(reg, null, 2), 'utf8');
  fs.renameSync(tmp, dst);
}

function inferType(manifest, ext) {
  if (manifest && manifest.type) {
    const t = String(manifest.type).toLowerCase();
    if (['skin', 'theme', 'font', 'extension', 'bundle'].includes(t)) return t === 'theme' ? 'skin' : t;
  }
  if (ext === '.tmskin') return 'skin';
  if (ext === '.tmfont') return 'font';
  if (ext === '.tmpkg') return 'bundle';
  return 'extension';
}

function validateManifest(raw, ext) {
  if (!raw || typeof raw !== 'object') throw new Error('manifest.json must be a JSON object');
  const id = String(raw.id || '').trim();
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(id)) throw new Error('Invalid add-on id in manifest.json (use e.g. org.author.name)');
  const name = String(raw.name || '').trim();
  if (!name) throw new Error('manifest.json is missing a "name"');
  const version = String(raw.version || '1.0.0').trim();
  const type = inferType(raw, ext);
  const license = String(raw.license || 'Free').trim();
  if (/\b(paid|commercial-only|paywall)\b/i.test(license)) {
    throw new Error('Only free add-ons are permitted in Timotheos');
  }
  return {
    schema: Number(raw.schema || 1),
    id,
    type,
    name,
    version,
    description: String(raw.description || '').trim(),
    author: String(raw.author || 'Unknown').trim(),
    license,
    homepage: String(raw.homepage || '').trim(),
    minAppVersion: String(raw.minAppVersion || '').trim(),
    platforms: Array.isArray(raw.platforms) && raw.platforms.length ? raw.platforms.map(String) : ['desktop', 'android'],
    permissions: Array.isArray(raw.permissions) ? raw.permissions.map(String) : [],
    contributes: raw.contributes && typeof raw.contributes === 'object' ? raw.contributes : {},
    entry: raw.entry ? String(raw.entry) : ''
  };
}

function extractArchiveToMap(buf) {
  const ents = zip.entries(buf);
  if (ents.length > MAX_ENTRIES) throw new Error(`Add-on archive has too many files (${ents.length} > ${MAX_ENTRIES})`);
  let total = 0;
  const files = new Map();
  for (const ent of ents) {
    const clean = String(ent.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean || clean.endsWith('/')) continue;
    if (!isSafeRel(clean)) throw new Error(`Unsafe path in archive: ${clean}`);
    total += ent.size || 0;
    if (total > MAX_UNCOMPRESSED) throw new Error('Add-on archive exceeds 32 MB uncompressed limit');
    files.set(clean, zip.extract(buf, ent));
  }
  // Support archives that wrap everything in a single top-level folder
  let prefix = '';
  if (!files.has('manifest.json')) {
    const mf = [...files.keys()].find(k => /(^|\/)manifest\.json$/i.test(k) && k.split('/').length === 2);
    if (mf) prefix = mf.slice(0, mf.length - 'manifest.json'.length);
  }
  if (!prefix) return files;
  const stripped = new Map();
  for (const [k, v] of files.entries()) {
    if (k.startsWith(prefix)) stripped.set(k.slice(prefix.length), v);
  }
  return stripped;
}

function inlineCssAssets(cssText, baseDir, rootDir) {
  if (!cssText) return '';
  // Strip any @import of external http/https URLs for offline/restricted-country safety
  const safe = String(cssText).replace(/@import\s+[^;]+;/gi, '/* @import removed */');
  return safe.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (m, q, ref) => {
    const raw = String(ref || '').trim();
    if (!raw || raw.startsWith('data:') || raw.startsWith('#')) return m;
    if (/^[a-z]+:/i.test(raw)) return 'none'; // block external URLs in zero-JS skins
    const abs = path.resolve(baseDir, raw);
    if (!abs.startsWith(path.resolve(rootDir) + path.sep)) return 'none';
    if (!fs.existsSync(abs)) return 'none';
    const mime = MIME[path.extname(abs).toLowerCase()];
    if (!mime) return 'none';
    const b64 = fs.readFileSync(abs).toString('base64');
    return `url("data:${mime};base64,${b64}")`;
  });
}

function buildPayload(rec, dir) {
  const root = path.join(dir, rec.dir);
  const mf = rec.manifest || {};
  const contributes = mf.contributes || {};
  const payload = {
    id: rec.id,
    type: rec.type,
    enabled: rec.enabled !== false,
    installedAt: rec.installedAt,
    sha256: rec.sha256,
    manifest: mf,
    themes: [],
    phonePresets: null,
    iconPack: null,
    fonts: []
  };
  if (!payload.enabled || !fs.existsSync(root)) return payload;

  if (rec.type === 'skin') {
    const themes = Array.isArray(contributes.themes) ? contributes.themes : [];
    for (const t of themes) {
      if (!t || !t.id) continue;
      let css = '';
      if (t.css && isSafeRel(t.css)) {
        const cp = path.join(root, t.css);
        if (fs.existsSync(cp)) css = inlineCssAssets(fs.readFileSync(cp, 'utf8'), path.dirname(cp), root);
      }
      payload.themes.push({
        id: String(t.id),
        key: `addon-${safeDirName(rec.id)}-${safeDirName(t.id)}`,
        label: String(t.label || t.name || t.id),
        dark: String(t.mode || '').toLowerCase() === 'dark' || !!t.dark,
        vars: t.vars && typeof t.vars === 'object' ? t.vars : {},
        css
      });
    }
    if (contributes.phonePresets && typeof contributes.phonePresets === 'object') {
      payload.phonePresets = contributes.phonePresets;
    }
    if (contributes.iconPack && isSafeRel(contributes.iconPack)) {
      const ip = path.join(root, contributes.iconPack);
      if (fs.existsSync(ip)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(ip, 'utf8'));
          if (parsed && typeof parsed === 'object') payload.iconPack = parsed;
        } catch (e) { /* ignore malformed icon pack */ }
      }
    }
  } else if (rec.type === 'font') {
    const fonts = Array.isArray(contributes.fonts) ? contributes.fonts : [];
    for (const f of fonts) {
      if (!f || !f.family || !f.files || typeof f.files !== 'object') continue;
      const faces = [];
      for (const [slot, rel] of Object.entries(f.files)) {
        if (!isSafeRel(rel)) continue;
        const fp = path.join(root, rel);
        if (!fs.existsSync(fp)) continue;
        const ext = path.extname(fp).toLowerCase();
        const mime = MIME[ext];
        if (!mime || !mime.startsWith('font/')) continue;
        const meta = FONT_WEIGHTS[slot] || { weight: '400', style: 'normal' };
        const fmt = ext === '.woff2' ? 'woff2' : ext === '.woff' ? 'woff' : ext === '.otf' ? 'opentype' : 'truetype';
        faces.push({
          weight: meta.weight,
          style: meta.style,
          format: fmt,
          src: `data:${mime};base64,${fs.readFileSync(fp).toString('base64')}`
        });
      }
      if (faces.length) {
        payload.fonts.push({
          family: String(f.family),
          scripts: Array.isArray(f.scripts) ? f.scripts.map(String) : ['latin'],
          role: String(f.role || 'bible'),
          lineHeight: Number(f.lineHeight || 0) || null,
          faces
        });
      }
    }
  } else if (rec.type === 'extension') {
    const ed = contributes.editor;
    if (ed && typeof ed === 'object' && isSafeRel(ed.script)) {
      const sp = path.join(root, ed.script);
      if (fs.existsSync(sp)) {
        let css = '';
        if (ed.css && isSafeRel(ed.css)) {
          const cp = path.join(root, ed.css);
          if (fs.existsSync(cp)) css = fs.readFileSync(cp, 'utf8');
        }
        payload.editor = {
          id: rec.id,
          name: rec.name,
          script: fs.readFileSync(sp, 'utf8'),
          css
        };
      }
    }
  }
  return payload;
}

function list(dir) {
  const reg = readRegistry(dir);
  return reg.addons.map(rec => buildPayload(rec, dir));
}

function installBuffer(buf, filename, dir) {
  const ext = path.extname(String(filename || '')).toLowerCase();
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const files = extractArchiveToMap(buf);
  const mfBuf = files.get('manifest.json');
  if (!mfBuf) throw new Error('Add-on package is missing manifest.json');
  let mfRaw;
  try { mfRaw = JSON.parse(mfBuf.toString('utf8')); } catch (e) { throw new Error('Invalid JSON in manifest.json: ' + e.message); }
  const manifest = validateManifest(mfRaw, ext);

  // Bundle (.tmpkg): install all nested add-on archives inside the bundle
  if (manifest.type === 'bundle') {
    const installed = [];
    for (const [name, data] of files.entries()) {
      const subExt = path.extname(name).toLowerCase();
      if (ADDON_EXTS.has(subExt) && subExt !== '.tmpkg') {
        installed.push(...installBuffer(data, path.basename(name), dir));
      }
    }
    if (!installed.length) throw new Error('Bundle contains no .tmskin, .tmfont, or .tmx packages');
    return installed;
  }

  const targetDirName = safeDirName(manifest.id);
  const targetDir = path.join(dir, targetDirName);
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  // Zero-JS enforcement for .tmskin and .tmfont: never extract executable JS files
  const blockJs = manifest.type === 'skin' || manifest.type === 'font';
  for (const [rel, data] of files.entries()) {
    if (blockJs && /\.(m?js|cjs|ts)$/i.test(rel)) continue;
    const dst = path.join(targetDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, data);
  }

  const reg = readRegistry(dir);
  const rec = {
    id: manifest.id,
    type: manifest.type,
    dir: targetDirName,
    enabled: true,
    installedAt: new Date().toISOString(),
    sha256,
    manifest
  };
  const idx = reg.addons.findIndex(a => a.id === manifest.id);
  if (idx >= 0) reg.addons[idx] = rec; else reg.addons.push(rec);
  writeRegistry(dir, reg);
  return [buildPayload(rec, dir)];
}

function installFile(filePath, dir) {
  const buf = fs.readFileSync(filePath);
  return installBuffer(buf, path.basename(filePath), dir);
}

function setEnabled(id, enabled, dir) {
  const reg = readRegistry(dir);
  const rec = reg.addons.find(a => a.id === id);
  if (!rec) throw new Error('Add-on not found: ' + id);
  rec.enabled = !!enabled;
  writeRegistry(dir, reg);
  return list(dir);
}

function remove(id, dir) {
  const reg = readRegistry(dir);
  const idx = reg.addons.findIndex(a => a.id === id);
  if (idx >= 0) {
    const rec = reg.addons[idx];
    fs.rmSync(path.join(dir, rec.dir), { recursive: true, force: true });
    reg.addons.splice(idx, 1);
    writeRegistry(dir, reg);
  }
  return list(dir);
}

module.exports = {
  ADDON_EXTS,
  list,
  installFile,
  installBuffer,
  setEnabled,
  remove
};
