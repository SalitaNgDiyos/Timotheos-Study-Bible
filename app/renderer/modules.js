/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* global api, state, $, esc, go, openTab, sanitize, versePreview, refreshModules, setLookupHtml, TimotheosIcons, TimotheosOptions, TimotheosProps, TimotheosTools, TimotheosSpeech, TimotheosStudy */
// Book modules (commentaries, dictionaries, books, devotionals), importing, cross-references,
// [A1-A3] user module creation & topic authoring, and [B1-B3] tw:// bookmark popups & anchor scrolling.

const KIND_LABEL = { commentary: 'Commentaries', dictionary: 'Dictionaries', book: 'Books', devotional: 'Devotionals', map: 'Maps & images', readingplan: 'Reading plans' };
const KIND_ORDER = ['commentary', 'dictionary', 'book', 'devotional', 'map', 'readingplan'];
const lib = { cur: null, history: [], topics: [], cmtSel: null, xr: {}, marks: {} };

/* ---------------- sidebar: library list ---------------- */
function renderLibraryList() {
  const ul = $('#libList'); ul.innerHTML = '';
  const books = state.modules.books || [];
  if (!books.length) { ul.innerHTML = '<li class="hint">None yet – use <b>Import modules…</b> or add a folder. ' + (window.GET_MODS_LINK || '') + '</li>'; return; }
  for (const kind of KIND_ORDER) {
    const list = books.filter(b => b.kind === kind).sort((a, b) => (a.title || a.name).localeCompare(b.title || b.name));
    if (!list.length) continue;
    const li = document.createElement('li');
    li.innerHTML = `<details${kind === 'commentary' || kind === 'dictionary' ? ' open' : ''}><summary>${KIND_LABEL[kind] || kind} <span class="count">${list.length}</span></summary><ul class="modlist sub"></ul></details>`;
    const sub = li.querySelector('ul');
    for (const b of list) {
      const it = document.createElement('li');
      it.className = b.locked ? 'locked' : '';
      it.title = `${b.title || b.name}\n${b.file}${b.locked ? '\n\nCannot be opened: ' + b.reason : ''}`;
      it.innerHTML = `<span class="ttl2">${esc(b.title && b.opened ? b.title : b.name.replace(/\.[^.]+(\.twm)?$/i, ''))}</span>${b.user ? '<span class="fmt" title="Editable user module">user</span>' : ''}<span class="fmt">${b.format === 'e-Sword' ? 'e-Sword' : 'theWord'}</span><button class="pp" title="Properties">${TimotheosIcons.icon('info', 13)}</button>${b.imported ? '<button class="rm" title="Remove this imported copy (moves it to the Recycle Bin)">×</button>' : ''}`;
      it.querySelector('.ttl2').onclick = () => openBookModule(b.id);
      it.querySelector('.pp').onclick = e => { e.stopPropagation(); TimotheosProps.open(b.id); };
      const rm = it.querySelector('.rm');
      if (rm) rm.onclick = async e => { e.stopPropagation(); if (await confirmBox('Remove module', `Move the imported copy of <b>${esc(b.name)}</b> to the Recycle Bin?`)) { const l = await api.removeImported(b.file); await refreshModules(l); } };
      sub.appendChild(it);
    }
    ul.appendChild(li);
  }
}

/* ---------------- import ---------------- */
/* the import window: it shows how far the import is while it runs, then the report of what was imported (same window) */
const imp = { on: false, quiet: false, t0: 0, timer: null, last: null, hidden: false, hadTransfer: false };
const impMb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
function impDraw() {
  const d = imp.last || { step: 'start', done: 0, total: 1 };
  const tot = Math.max(1, d.total || 1);
  let frac;
  if (d.step === 'transfer') {
    const bt = d.bytesTotal > 0 ? Math.min(1, (d.bytesDone || 0) / d.bytesTotal) : ((d.done || 0) / tot);
    frac = 0.02 + bt * 0.43;
  } else if (d.step === 'scan') frac = 0.96;
  else if (d.step === 'copied') frac = 0.92;
  else {
    const base = imp.hadTransfer ? 0.48 : 0.04;
    const span = 0.90 - base;
    const sub = d.step === 'copy' ? 0.65 : d.step === 'check' ? 0.35 : d.step === 'unpack' ? 0.15 : 0;
    frac = Math.min(0.90, base + ((d.done || 0) + sub) / tot * span);
  }
  const what = { transfer: 'Reading file', start: 'Preparing', unpack: 'Unpacking', check: 'Checking', copy: 'Installing', copied: 'All files are in', scan: 'Adding modules to your library…' }[d.step] || '';
  const sec = Math.max(0, Math.round((Date.now() - imp.t0) / 1000));
  const body = $('#modalBody'); if (!body) return;
  let box = body.querySelector('.impprog');
  if (!box) { body.innerHTML = '<div class="impprog"><div class="ipbar"><i></i></div><p class="iptxt"></p><p class="small ipsub"></p></div>'; box = body.querySelector('.impprog'); }
  box.querySelector('.ipbar i').style.width = Math.round(frac * 100) + '%';
  box.querySelector('.iptxt').innerHTML = `${esc(what)}${d.name ? ' <b>' + esc(d.name) + '</b>' : ''}`;
  const detail = d.step === 'transfer' && d.bytesTotal > 0
    ? `${impMb(d.bytesDone || 0)} of ${impMb(d.bytesTotal)}`
    : `${d.step === 'scan' || d.step === 'copied' ? (d.total || 0) : Math.min((d.done || 0) + 1, tot)} of ${tot} file${tot === 1 ? '' : 's'}`;
  box.querySelector('.ipsub').textContent = `${detail} · ${Math.round(frac * 100)}% · ${sec} s`;
}
function impShow() {
  if (imp.quiet || imp.hidden) return;
  if ($('#modal').classList.contains('hidden') || !$('#modalBody .impprog')) {
    $('#modalTitle').textContent = 'Importing modules…'; $('#modalBody').innerHTML = ''; $('#modal').classList.remove('wide');
    const bar = $('#modalBtns'); bar.innerHTML = '';
    const h = document.createElement('button'); h.textContent = 'Hide'; h.title = 'The import goes on; the report shows when it is done';
    h.onclick = () => { imp.hidden = true; $('#modal').classList.add('hidden'); }; bar.appendChild(h);
    $('#modal').classList.remove('hidden');
  }
  impDraw();
}
function impStart(quiet, immediateTotal) {
  imp.on = true; imp.quiet = !!quiet; imp.hidden = false; imp.t0 = Date.now(); imp.last = null; imp.hadTransfer = false;
  clearInterval(imp.timer); imp.timer = setInterval(() => { if (imp.last) impShow(); }, 500);
  if (immediateTotal) { imp.last = { step: 'start', done: 0, total: immediateTotal, name: '' }; impShow(); }
}
function impEnd() { imp.on = false; imp.hadTransfer = false; clearInterval(imp.timer); imp.timer = null; if ($('#modalBody .impprog')) $('#modal').classList.add('hidden'); }
// archives found in a modules folder are unpacked at start: say so, and show the new modules
if (window.api && api.onAutoImport) api.onAutoImport(async d => {
  try { state.infos.clear(); await refreshModules(d.list); } catch (e) { /* the list stays as it was */ }
  const bits = [];
  if (d.added) bits.push(`${d.added} module${d.added === 1 ? '' : 's'} added from ${d.archives} archive${d.archives === 1 ? '' : 's'} in your modules folders`);
  if (d.protectedN) bits.push(`${d.protectedN} protected archive${d.protectedN === 1 ? ' needs' : 's need'} a password: import ${d.protectedN === 1 ? 'it' : 'them'} with Import to enter it`);
  if (!bits.length && !d.already && (d.emptyCount == null ? d.archives > 0 : d.emptyCount > 0)) bits.push(`${d.archives} archive${d.archives === 1 ? '' : 's'} in your modules folders had no module Timotheos can read`);
  if (bits.length && window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash(bits.join('. '));
});
if (window.api && api.onImportProgress) api.onImportProgress(d => { if (!imp.on) return; if (!imp.last) imp.t0 = Date.now(); if (d && d.step === 'transfer') imp.hadTransfer = true; imp.last = d; impShow(); });

/** the password box for a protected archive: the password, or null */
async function archivePassword(name, wrong) {
  const html = `<p>The archive <b>${esc(name)}</b> is protected by a password.${wrong ? ' <span class="bad">The password you typed was wrong.</span>' : ''}</p>
    <label class="field">Password <input id="arcPw" type="password" autocomplete="off" spellcheck="false"></label>
    <p class="small">The password is only used to open this archive now. It is not saved.</p>`;
  const v = await modal('Password needed', html, [{ label: 'Skip this archive', value: null }, { label: 'Open', value: 'ok', primary: true }]);
  const pw = (document.querySelector('#modalBody #arcPw') || {}).value || '';
  return v === 'ok' && pw ? pw : null;
}
/** what should a document (.txt .rtf .docx .odt) become? → {as, title} or null to skip it. `more` = how many other documents wait (offers "same for all") */
async function docChoice(name, title, more) {
  const html = `<p>How should <b>${esc(name)}</b> be imported?</p>
    <div class="docchoice">
      <label><input type="radio" name="docAs" value="book" checked> <b>Library book</b><div class="small">Read it in the Library. It is split into sections by its headings; bold, italic, underline, lists, tables and pictures stay.</div></label>
      <label><input type="radio" name="docAs" value="bible"> <b>Bible text</b><div class="small">For a whole Bible or some books of one: book names, chapters ("Chapter 2") and verse numbers at the start of each verse.</div></label>
      <label><input type="radio" name="docAs" value="notes"> <b>Notes in My Study</b><div class="small">Paragraphs that start with a verse reference (John 3:16 …) become your notes on that verse.</div></label>
    </div>
    <label class="field" id="docTitleRow">Name <input id="docTitle" type="text" value="${esc(title || '')}" spellcheck="false"></label>
    ${more ? `<label class="small"><input type="checkbox" id="docAll"> Do the same for the other ${more} document${more === 1 ? '' : 's'}</label>` : ''}`;
  const p = modal('Import a document', html, [{ label: 'Skip this file', value: null }, { label: 'Import', value: 'ok', primary: true }]);
  const upd = () => { const v = (document.querySelector('#modalBody input[name=docAs]:checked') || {}).value; const row = document.querySelector('#modalBody #docTitleRow'); if (row) row.style.display = v === 'notes' ? 'none' : ''; };
  document.querySelectorAll('#modalBody input[name=docAs]').forEach(i => i.addEventListener('change', upd));
  const v = await p;
  const as = (document.querySelector('#modalBody input[name=docAs]:checked') || {}).value || 'book';
  const t = ((document.querySelector('#modalBody #docTitle') || {}).value || '').trim();
  const all = !!(document.querySelector('#modalBody #docAll') || {}).checked;
  return v === 'ok' ? { as, title: t || title, all } : null;
}
async function importModules(paths, quiet) {
  let r;
  impStart(quiet, paths ? paths.length : 0);
  try { r = paths ? await api.importFiles(paths) : await api.importDialog(); }
  catch (e) { impEnd(); return messageBox('Import failed', esc(e.message)); }
  impEnd();
  if (!r) return;
  // protected archives: ask for each password, then import those again (up to 3 tries each)
  for (let round = 0; round < 3 && !quiet; round++) {
    const need = r.results.filter(x => x.status === 'password' && x.from);
    if (!need.length) break;
    const pw = {};
    for (const x of need) { const v = await archivePassword(x.name, x.wrong); if (v) pw[x.from] = v; }
    const retry = Object.keys(pw); if (!retry.length) break;
    impStart(false);
    let r2; try { r2 = await api.importFiles(retry, { passwords: pw }); } catch (e) { impEnd(); break; }
    impEnd();
    if (!r2) break;
    const done = new Set(retry);
    r = { results: r.results.filter(x => !(x.status === 'password' && done.has(x.from))).concat(r2.results), list: r2.list };
  }
  // documents: ask what each becomes, then import them again with the answers
  if (!quiet && r.results.some(x => x.status === 'choose' && x.from)) {
    const waiting = r.results.filter(x => x.status === 'choose' && x.from);
    const docs = {}; let sameFor = null;
    for (const [i, x] of waiting.entries()) {
      if (sameFor) { docs[x.from] = { as: sameFor.as, title: x.title }; continue; }
      const c = await docChoice(x.name, x.title, waiting.length - i - 1);
      if (c) { docs[x.from] = { as: c.as, title: c.title }; if (c.all) sameFor = c; }
    }
    const go = Object.keys(docs);
    const skipped = waiting.filter(x => !docs[x.from]).map(x => Object.assign(x, { status: 'skipped', reason: 'you chose to skip it' }));
    let r2 = { results: [], list: r.list };
    if (go.length) { impStart(false); try { r2 = await api.importFiles(go, { docs }) || r2; } catch (e) { r2 = { results: [{ name: 'documents', status: 'skipped', reason: e.message }], list: r.list }; } impEnd(); }
    r = { results: r.results.filter(x => x.status !== 'choose').concat(r2.results), list: r2.list || r.list };
  }
  state.infos.clear();
  if (r.results && r.results.some(x => x.studyData) && window.TimotheosStudy) {
    TimotheosStudy.study.ud = await api.userData();
  }
  await refreshModules(r.list);
  if (quiet) return r;   // the caller says what happened itself (Download modules)
  const label = { imported: 'Imported', updated: 'Updated', already: 'Already in library', skipped: 'Not imported', password: 'Needs a password' };
  const rows = r.results.map(x => `<tr class="st-${x.status}"><td>${esc(label[x.status] || x.status)}</td><td><b>${esc(x.title || x.name)}</b><div class="small">${esc(x.name)}${x.from && x.from.includes('›') ? ' · from ' + esc(x.from.split(' › ')[0]) : ''}</div></td><td>${esc(x.format || '')} ${esc(x.kind || '')}</td><td class="small">${esc(x.reason || x.note || '')}</td></tr>`).join('');
  const n = r.results.filter(x => x.status === 'imported' || x.status === 'updated').length;
  messageBox(`Import: ${n} module${n === 1 ? '' : 's'} added`, `<table class="imp"><thead><tr><th>Result</th><th>Module</th><th>Type</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table>`, true);
}
function wireDrop() {
  let depth = 0;
  const dz = $('#dropzone');
  window.addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { depth++; dz.classList.remove('hidden'); e.preventDefault(); } });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) dz.classList.add('hidden'); });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => {
    e.preventDefault(); depth = 0; dz.classList.add('hidden');
    const paths = [...(e.dataTransfer.files || [])].map(f => api.pathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    const isAddon = p => window.TimotheosAddons && TimotheosAddons.isAddonFile(p);
    const addonPaths = paths.filter(isAddon);
    const modPaths = paths.filter(p => !isAddon(p));
    if (addonPaths.length) TimotheosAddons.installPaths(addonPaths);
    if (modPaths.length) importModules(modPaths);
  });
}

/* ---------------- dialogs ---------------- */
function modal(title, html, buttons, wide) {
  return new Promise(resolve => {
    const box = $('#modal .box');
    if (box) { box.classList.remove('cvmbox', 'aboutbox'); box.style.width = ''; box.style.height = ''; }
    $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html;
    $('#modal').classList.toggle('wide', !!wide);
    const bar = $('#modalBtns'); bar.innerHTML = '';
    const close = v => { $('#modal').classList.add('hidden'); document.removeEventListener('keydown', key); resolve(v); };
    const key = e => { if (e.key === 'Escape') close(null); if (e.key === 'Enter' && e.target.tagName === 'INPUT') close((buttons.find(b => b.primary) || {}).value); };
    for (const b of buttons) { const btn = document.createElement('button'); btn.textContent = b.label; if (b.primary) btn.className = 'primary'; btn.onclick = () => close(b.value); bar.appendChild(btn); }
    document.addEventListener('keydown', key);
    $('#modal').classList.remove('hidden');
    const inp = $('#modalBody input'); if (inp) setTimeout(() => inp.focus(), 30);
  });
}
const messageBox = (t, h, wide) => modal(t, h, [{ label: 'OK', value: true, primary: true }], wide);
const confirmBox = (t, h) => modal(t, h, [{ label: 'Cancel', value: false }, { label: 'OK', value: true, primary: true }]);

/* ---------------- [A1-A3] User Module Creation & Authoring ---------------- */
async function newUserModuleDialog(defaultKind = 'commentary') {
  const html = `<label class="field">Kind of module
      <select id="umKind">
        <option value="commentary"${defaultKind === 'commentary' ? ' selected' : ''}>Commentary (.cmt.twm – verse, passage, chapter & book comments)</option>
        <option value="dictionary"${defaultKind === 'dictionary' ? ' selected' : ''}>Dictionary / Lexicon (.dct.twm – word or Strong's entries)</option>
        <option value="book"${defaultKind === 'book' ? ' selected' : ''}>General Book (.gbk.twm – chapters & hierarchical outline)</option>
      </select></label>
    <div class="grid2">
      <label>Title <input id="umTitle" type="text" placeholder="e.g. My Study Commentary"></label>
      <label>Abbreviation <input id="umAbbr" type="text" placeholder="e.g. MyCmt"></label>
    </div>
    <label class="field">Description (optional) <input id="umDesc" type="text" placeholder="Short summary of this module"></label>
    <p class="small">Saved in your Timotheos modules folder as a theWord module (.twm) that you can edit. theWord can open it too.</p>`;
  const res = await modal('New user module', html, [{ label: 'Cancel', value: null }, { label: 'Create module', value: 'ok', primary: true }]);
  if (res !== 'ok') return null;
  const kind = $('#umKind').value;
  const title = ($('#umTitle').value || '').trim() || ('My ' + kind);
  const abbr = ($('#umAbbr').value || '').trim() || title.replace(/\s+/g, '').slice(0, 8);
  const description = ($('#umDesc').value || '').trim();
  try {
    const out = await api.userModCreate({ kind, title, abbr, description });
    await refreshModules(out.list);
    TimotheosStudy.flash(`Created ${out.created.name}`);
    if (kind === 'commentary') {
      lib.cmtSel = out.id;
      openTab('cmt');
      await updateCommentary();
    } else {
      await openBookModule(out.id);
    }
    return out;
  } catch (e) {
    await messageBox('Could not create module', esc(e.message));
    return null;
  }
}

async function editUserTopicDialog(modId, existingTopic, parentId = 0) {
  const info = (state.modules.books || []).find(b => b.id === modId) || {};
  const isNew = !existingTopic;
  const curSubj = existingTopic ? existingTopic.subject : '';
  const curHtml = existingTopic ? existingTopic.html : '<p></p>';
  const html = `<label class="field">${info.kind === 'dictionary' ? "Word / Headword (or Strong's code e.g. G26)" : 'Topic title'}
      <input id="utSubj" type="text" value="${esc(curSubj)}" placeholder="${info.kind === 'dictionary' ? 'e.g. Grace or G5485' : 'e.g. Chapter 1'}"></label>
    <div class="row tight noted">
      <button type="button" data-cmd="bold"><b>B</b></button>
      <button type="button" data-cmd="italic"><i>I</i></button>
      <button type="button" data-cmd="underline"><u>U</u></button>
      <button type="button" data-cmd="insertUnorderedList">• List</button>
    </div>
    <div id="utEd" class="noteed" contenteditable="true">${curHtml}</div>
    <p class="small">Bible references you write (e.g. John 3:16, Rom 5:8) automatically become links when shown.</p>`;
  const p = modal(isNew ? `New topic in ${info.title || info.name}` : `Edit topic: ${curSubj}`, html, [
    !isNew ? { label: 'Delete topic', value: 'del' } : null,
    { label: 'Cancel', value: null },
    { label: 'Save', value: 'save', primary: true },
  ].filter(Boolean), true);
  let richEd = null;
  setTimeout(async () => {
    const inp = $('#utSubj'), ed = $('#utEd');
    if (ed && window.TimotheosAddons && TimotheosAddons.hasRichEditor && TimotheosAddons.hasRichEditor()) {
      richEd = await TimotheosAddons.mountRichEditor(ed, curHtml);
      if (richEd) {
        const box = ed.closest('.modal-box, .mbox, .modal > div');
        if (box) box.style.width = 'min(880px, 94vw)';
        const bar = ed.previousElementSibling;
        if (bar && bar.classList.contains('noted')) bar.style.display = 'none';
      }
    }
    if (!richEd) {
      document.querySelectorAll('.noted button').forEach(bt => { bt.onmousedown = e => { e.preventDefault(); document.execCommand(bt.dataset.cmd); }; });
    }
    if (isNew && inp) inp.focus();
    else if (richEd && richEd.focus) richEd.focus();
    else if (ed) ed.focus();
  }, 40);
  const res = await p;
  const bodyHtml = richEd ? richEd.getHtml() : (($('#utEd') || {}).innerHTML || '');
  if (richEd && richEd.destroy) { try { richEd.destroy(); } catch (_) {} }
  if (res === 'del' && existingTopic) {
    await api.userModDeleteTopic(modId, existingTopic.id);
    await notifyModuleMutated(modId, null);
    return;
  }
  if (res !== 'save') return;
  const subject = ($('#utSubj').value || '').trim() || 'Untitled';
  const saved = await api.userModSaveTopic(modId, {
    id: existingTopic ? existingTopic.id : null,
    pid: existingTopic ? existingTopic.pid : parentId,
    subject,
    html: bodyHtml,
  });
  await notifyModuleMutated(modId, saved.id);
  TimotheosStudy.flash('Topic saved');
}

async function editUserCommentaryDialog(modId) {
  const info = (state.modules.books || []).find(b => b.id === modId) || {};
  const { b, c, v } = state.ref;
  const bkName = (state.nav.find(x => x.id === b) || { name: 'Book ' + b }).name;
  const hitList = await api.commentaries(b, c, v).catch(() => []);
  const hitEntry = hitList.find(x => x.id === modId);
  const existingTopic = hitEntry && hitEntry.hit ? await api.bookTopic(modId, hitEntry.hit.id).catch(() => null) : null;
  const html = `<div class="grid2">
      <label>Scope
        <select id="ucScope">
          <option value="verse">Verse (${esc(bkName)} ${c}:${v} or verse range)</option>
          <option value="chapter">Whole chapter (${esc(bkName)} ${c})</option>
          <option value="book">Book introduction (${esc(bkName)})</option>
        </select>
      </label>
      <label id="ucEndBox">End verse (for a passage range) <input id="ucV2" type="number" min="${v}" max="200" value="${v}"></label>
    </div>
    <div class="row tight noted">
      <button type="button" data-cmd="bold"><b>B</b></button>
      <button type="button" data-cmd="italic"><i>I</i></button>
      <button type="button" data-cmd="underline"><u>U</u></button>
      <button type="button" data-cmd="insertUnorderedList">• List</button>
    </div>
    <div id="ucEd" class="noteed" contenteditable="true">${existingTopic ? existingTopic.html : ''}</div>
    <p class="small">Saved directly into <b>${esc(info.title || info.name)}</b> in theWord .cmt.twm format.</p>`;
  const p = modal(`Comment on ${bkName} ${c}:${v} – ${info.abbr || info.title}`, html, [
    existingTopic ? { label: 'Delete comment', value: 'del' } : null,
    { label: 'Cancel', value: null },
    { label: 'Save', value: 'save', primary: true },
  ].filter(Boolean), true);
  setTimeout(() => {
    document.querySelectorAll('.noted button').forEach(bt => { bt.onmousedown = e => { e.preventDefault(); document.execCommand(bt.dataset.cmd); }; });
    const sc = $('#ucScope');
    if (sc) sc.onchange = () => $('#ucEndBox').classList.toggle('hidden', sc.value !== 'verse');
    const ed = $('#ucEd'); if (ed) ed.focus();
  }, 40);
  const res = await p;
  if (!res) return;
  const scope = ($('#ucScope') || {}).value || 'verse';
  const v2 = +($('#ucV2') || {}).value || v;
  const ref = scope === 'book' ? { b, c: 0, fvi: 0, tvi: 0 } : scope === 'chapter' ? { b, c, fvi: 0, tvi: 0 } : { b, c, fvi: v, tvi: Math.max(v, v2) };
  const bodyHtml = res === 'del' ? '' : (($('#ucEd') || {}).innerHTML || '');
  await api.userModSaveCmt(modId, ref, bodyHtml);
  invalidateChapterCache();
  await updateCommentary();
  await window.renderChapter(false);
  TimotheosStudy.flash(res === 'del' ? 'Comment deleted' : 'Comment saved');
}

/* ---------------- Library tab ---------------- */
async function fillLibSelect() {
  const sel = $('#libMod'); const keep = sel.value; sel.innerHTML = '<option value="">— choose a module —</option>';
  for (const kind of KIND_ORDER) {
    const list = (state.modules.books || []).filter(b => b.kind === kind && !b.locked);
    if (!list.length) continue;
    const og = document.createElement('optgroup'); og.label = KIND_LABEL[kind];
    const lbl = b => (b.opened ? b.title : b.name.replace(/\.[^.]+(\.twm)?$/i, ''));
    for (const b of list.sort((x, y) => (x.title || x.name).localeCompare(y.title || y.name))) { const o = document.createElement('option'); o.value = b.id; const f = window.dupFile(list, b, lbl); o.textContent = lbl(b) + (f ? ' — ' + f : '') + (b.user ? ' [user]' : ''); og.appendChild(o); }
    sel.appendChild(og);
  }
  if (keep && [...sel.options].some(o => o.value === keep)) sel.value = keep;
  renderLibGroups();
}

/* the group tiles above the Library (they replace the module list): a tile per group, its modules drop down under it */
function renderLibGroups() {
  const box = $('#libGroups'); if (!box || !window.TimotheosLibGroups) return;
  const G = TimotheosLibGroups, all = (state.modules.books || []).filter(b => !b.hidden);
  const cur = all.find(b => b.id === lib.cur), curG = cur ? G.groupOf(cur) : null;
  const gs = G.shown(all);
  box.innerHTML = gs.length ? gs.map(g => `<button type="button" class="lgtile${g.id === curG ? ' on' : ''}" data-g="${esc(g.id)}" aria-haspopup="menu" title="${esc(g.name)}: ${g.list.length} module${g.list.length === 1 ? '' : 's'}${g.id === curG && cur ? ' · open: ' + esc(G.title(cur)) : ''}">${esc(g.name)}<span class="lgn">${g.list.length}</span>${icon('down', 12)}</button>`).join('')
    : '<span class="small muted">No commentaries, dictionaries or books yet</span>';
  fitLibGroups();
}
/** one row only: the tiles that do not fit fold into a last tile "+N" that lists those groups with their modules; the tile
 *  of the open module always stays in view (and only it shortens its name when even one tile hardly fits) */
function fitLibGroups() {
  const box = document.getElementById('libGroups'); if (!box) return;
  box.querySelectorAll('.lgtile').forEach(t => t.classList.remove('lgfold'));
  const old = box.querySelector('.lgplus'); if (old) old.remove();
  box.classList.remove('compact');
  const tiles = [...box.querySelectorAll('.lgtile[data-g]')]; if (tiles.length < 2) return;
  if (box.scrollWidth <= box.clientWidth + 1) return;
  box.classList.add('compact');   // first the counts and the little arrows go, then tiles fold
  if (box.scrollWidth <= box.clientWidth + 1) return;
  const plus = document.createElement('button'); plus.type = 'button'; plus.className = 'lgtile lgplus'; plus.dataset.more = '1'; plus.setAttribute('aria-haspopup', 'menu');
  box.appendChild(plus);
  const order = tiles.filter(t => !t.classList.contains('on')).reverse();   // the last ones fold first; the open one never
  for (const t of order) {
    t.classList.add('lgfold');
    const n = box.querySelectorAll('.lgfold').length; plus.innerHTML = `+${n}${icon('down', 12)}`; plus.title = 'More groups: ' + [...box.querySelectorAll('.lgfold')].map(x => x.firstChild.textContent).join(', ');
    if (box.scrollWidth <= box.clientWidth + 1) break;
  }
}
if (typeof ResizeObserver === 'function') {
  let lgRaf = 0, lgLastW = -1;
  const ro = new ResizeObserver(() => {
    const b = document.getElementById('libGroups');
    if (!b || b.clientWidth === lgLastW) return;
    lgLastW = b.clientWidth;
    if (!lgRaf) lgRaf = requestAnimationFrame(() => { lgRaf = 0; fitLibGroups(); });
  });
  const watch = () => { const b = document.getElementById('libGroups'); if (b) ro.observe(b); else setTimeout(watch, 500); };
  setTimeout(watch, 0);
}
function closeLibMenus() { document.querySelectorAll('.lgmenu').forEach(m => m.remove()); document.querySelectorAll('.lgtile.open').forEach(t => t.classList.remove('open')); const mm = $('#libMoreMenu'); if (mm) mm.classList.add('hidden'); const mb = $('#libMoreBtn'); if (mb) mb.classList.remove('on'); }
function openGroupMenu(tile) {
  const was = tile.classList.contains('open'); closeLibMenus(); if (was) return;
  const G = TimotheosLibGroups, mods = (state.modules.books || []).filter(b => !b.hidden);
  const m = document.createElement('div'); m.className = 'lgmenu menu'; m.setAttribute('role', 'menu');
  const one = list => list.map(b => { const f = window.dupFile ? window.dupFile(list, b, G.title) : ''; return `<button type="button" role="menuitem" data-id="${esc(b.id)}" class="${b.id === lib.cur ? 'cur' : ''}"${b.locked ? ' disabled title="Locked: it opens only in theWord"' : ''}>${esc(G.title(b))}${f ? ` <span class="small">${esc(f)}</span>` : ''}${b.user ? ' <span class="small">[mine]</span>' : ''}</button>`; }).join('');
  m.innerHTML = tile.dataset.more   // "+N": the folded groups, each with its modules
    ? [...document.querySelectorAll('#libGroups .lgfold')].map(t => { const g = G.shown(mods).find(x => x.id === t.dataset.g); return g ? `<div class="lghead">${esc(g.name)}</div>${one(g.list)}` : ''; }).join('')
    : one(G.members(tile.dataset.g, mods));
  document.body.appendChild(m); tile.classList.add('open');
  const r = tile.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  m.style.left = Math.max(6, Math.min(r.left, W - m.offsetWidth - 6)) + 'px';
  const below = H - r.bottom - 8; if (m.offsetHeight > below && r.top > below) { m.style.maxHeight = Math.min(m.offsetHeight, r.top - 8) + 'px'; m.style.top = (r.top - 4 - Math.min(m.offsetHeight, r.top - 8)) + 'px'; } else { m.style.maxHeight = below + 'px'; m.style.top = (r.bottom + 4) + 'px'; }
  const c = m.querySelector('.cur'); if (c) c.scrollIntoView({ block: 'nearest' });
  if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, tile, closeLibMenus);
  m.onclick = e => { const b = e.target.closest('button[data-id]'); if (!b || b.disabled) return; closeLibMenus(); openBookModule(b.dataset.id); };
}
function wireLibGroups() {
  const box = $('#libGroups'); if (!box || box.dataset.wired) return; box.dataset.wired = '1';
  box.addEventListener('click', e => { const t = e.target.closest('.lgtile'); if (t) { e.stopPropagation(); openGroupMenu(t); } });
  const mb = $('#libMoreBtn'), mm = $('#libMoreMenu');
  if (mb && mm) {
    mb.onclick = e => { e.stopPropagation(); const open = mm.classList.contains('hidden'); closeLibMenus(); if (!open) return; mm.classList.remove('hidden'); mb.classList.add('on');
      const r = mb.getBoundingClientRect(); mm.style.top = (r.bottom + 4) + 'px'; mm.style.left = Math.max(6, Math.min(r.right - mm.offsetWidth, innerWidth - mm.offsetWidth - 6)) + 'px'; };
    mm.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.classList.contains('grabbtn')) setTimeout(closeLibMenus, 0); });
  }
  const gb = $('#libGroupsBtn'); if (gb) gb.onclick = async () => { closeLibMenus(); if (await TimotheosLibGroups.manage()) renderLibGroups(); };
  document.addEventListener('click', e => { if (!e.target.closest('.lgmenu, #libMoreMenu, .lgtile, #libMoreBtn')) closeLibMenus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLibMenus(); });
  window.addEventListener('libgroups', renderLibGroups);
}

async function openBookModule(id, topicId, addHistory = true, anchor = null, opts = {}) {
  if (window.hideLookupFeed) window.hideLookupFeed();
  if (!opts || !opts.quiet) openTab('lib');
  let info;
  try { info = await api.bookOpen(id); } catch (e) { $('#libBody').innerHTML = `<p class="note">${esc(e.message)}</p>`; return; }
  const m = (state.modules.books || []).find(b => b.id === id); if (m) Object.assign(m, info);
  if (info.locked) { $('#libTopics').innerHTML = ''; if (window.TimotheosDock) TimotheosDock.retitle('lib', (info.title || info.abbr) ? `Library · ${info.title || info.abbr}` : 'Library'); $('#libBody').innerHTML = `<div class="entry"><p class="note">This module cannot be opened in Timotheos: ${esc(info.reason)}.</p></div>`; return; }
  if (lib.cur !== id || (opts && opts.force)) {
    lib.cur = id; lib.topics = await api.bookTopics(id);
    if (window.TimotheosDock) TimotheosDock.retitle('lib', (info.title || info.abbr) ? `Library · ${info.title || info.abbr}` : 'Library');
    await fillLibSelect(); $('#libMod').value = id; if (!(opts && opts.force)) $('#libFilter').value = ''; renderLibGroups();
    const fltVal = ($('#libFilter') && $('#libFilter').value || '').trim();
    if (fltVal) $('#libFilter').dispatchEvent(new Event('input'));
    else renderTopicList(lib.topics);
  }
  if (topicId != null && lib.topics.length && !lib.topics.some(t => String(t.id) === String(topicId))) topicId = null;
  const prevLib = state.settings && state.settings.libState;
  if (!prevLib || prevLib.mod !== id) save({ libState: { mod: id, tid: topicId != null ? topicId : null } });
  $('#libToday').classList.toggle('hidden', info.kind !== 'devotional');
  const ubar = $('#libUserBar');
  if (ubar) {
    ubar.classList.toggle('hidden', !info.user);
    const subBtn = $('#libAddSub');
    if (subBtn) subBtn.classList.toggle('hidden', info.kind !== 'book');
  }
  if (topicId == null && info.kind === 'devotional') { const d = new Date(); const t = await api.devotionsToday(d.getMonth() + 1, d.getDate()); const mine = t.find(x => x.id === id); if (mine) topicId = mine.topics[0].id; }
  const canSync = info.kind === 'commentary' || !!info.hasVerseSync;
  const syncBtn = $('#libSync');
  if (syncBtn) {
    syncBtn.classList.toggle('hidden', !canSync);
    const on = !(state.settings && state.settings.libSync === false);
    syncBtn.classList.toggle('on', on);
    syncBtn.setAttribute('aria-pressed', String(on));
  }
  if (topicId == null && canSync) { const { b, c, v } = state.ref; const hit = (await api.commentaries(b, c, v)).find(x => x.id === id); if (hit && hit.hit) { topicId = hit.hit.id; anchor = anchor || hit.hit.anchor; } }
  if (topicId == null) { const first = lib.topics.find(t => !t.pid) || lib.topics[0]; topicId = first ? first.id : null; }
  if (topicId != null) await showTopic(id, topicId, addHistory, anchor);
}

/* My Topical Verses is made from your topical verses (their own store): after one is saved, deleted, moved or a topic renamed, the list and the page are made again.
   `to` = { topic, path } names the topic or subtopic to show (after a rename its id has changed). */
const nbNorm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
async function refreshNotebook(to) {
  const id = 'nb:My Topical Verses'; if (lib.cur !== id) return;
  lib.topics = await api.bookTopics(id);
  const f = $('#libFilter'); if (f && f.value) f.dispatchEvent(new Event('input')); else renderTopicList(lib.topics);
  const want = to ? (to.path ? 't:' + nbNorm(to.topic) + '|' + nbNorm(to.path) : 't:' + nbNorm(to.topic)) : lib.curTid;
  let hit = lib.topics.find(x => x.id === want);
  if (!hit && lib.curTid != null) { const gone = String(lib.curTid); const top = gone.includes('|') ? gone.slice(0, gone.indexOf('|')) : gone; hit = lib.topics.find(x => x.id === top); }   // the page is gone: its topic
  if (hit) await showTopic(id, hit.id, false);
  else { $('#libBody').innerHTML = '<div class="entry"><p class="hint">My Topical Verses is empty. Right-click a verse and choose Add verse to My Topical Verses, and it appears here.</p></div>'; lib.curTid = null; }
}
// the Edit, Delete and Rename buttons of a My Topical Verses page
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button[data-nb]'); if (!b || !window.TimotheosStudy) return;
  e.preventDefault(); e.stopPropagation(); TimotheosStudy.learningAction(b);
}, true);

// the branches you opened, per module (kept in the settings so they are open again next time)
function openSet(mod) { const all = state.settings.libOpen || {}; return new Set((all[mod] || []).map(String)); }
function keepOpen(mod, set) {
  const all = Object.assign({}, state.settings.libOpen || {}); all[mod] = [...set].slice(-2000);
  const keys = Object.keys(all); if (keys.length > 60) delete all[keys[0]];   // the oldest module goes when there are many
  window.save({ libOpen: all });
}
// show or hide the lines below a parent line (everything after it that is indented deeper)
function foldBranch(li, open) {
  li.classList.toggle('open', open); li.setAttribute('aria-expanded', open ? 'true' : 'false');
  const d = +li.dataset.depth; const shut = [];   // depths of closed parents on the way down
  for (let n = li.nextElementSibling; n && n.dataset.depth != null && +n.dataset.depth > d; n = n.nextElementSibling) {
    const nd = +n.dataset.depth; while (shut.length && shut[shut.length - 1] >= nd) shut.pop();
    n.hidden = !open || shut.length > 0;
    if (n.classList.contains('parent') && !n.classList.contains('open')) shut.push(nd);
  }
}
function setBranch(li, open, remember = true) {
  if (!li || !li.classList.contains('parent') || li.classList.contains('open') === open) return;
  foldBranch(li, open);
  if (remember && lib.cur && !li.closest('ul').classList.contains('found')) { const s = openSet(lib.cur); if (open) s.add(li.dataset.tid); else s.delete(li.dataset.tid); keepOpen(lib.cur, s); }
}
// open every branch above a line, so that the line can be seen
function revealTopic(li) {
  const chain = []; let d = +li.dataset.depth;
  for (let p = li.previousElementSibling; p && d > 0; p = p.previousElementSibling) if (p.dataset.depth != null && +p.dataset.depth < d) { chain.unshift(p); d = +p.dataset.depth; }
  for (const p of chain) setBranch(p, true);
}

function renderTopicList(list, maxRender = 500, startAt = 0) {
  const ul = $('#libTopics'); ul.innerHTML = '';
  // the page is counted in top entries (a topic with no parent, or whose parent is not in the list): each one is shown with everything below it
  // (a Greek word with its G-numbers), so a big dictionary shows its sub-topics at once and not 12,000 entries further on
  const ids = new Set(list.map(t => t.id));
  const kids = new Map(); for (const t of list) if (t.pid && ids.has(t.pid)) (kids.get(t.pid) || kids.set(t.pid, []).get(t.pid)).push(t);
  const roots = list.filter(t => !t.pid || !ids.has(t.pid));
  const from = Math.max(0, Math.min(startAt || 0, Math.max(0, roots.length - 1)));
  const slice = roots.length > maxRender || from > 0 ? roots.slice(from, from + maxRender) : roots;
  // an outline: a parent has an arrow (closed or open) and the number of lines under it; a list with no parents at all stays a plain list
  const flat = kids.size === 0;
  const found = !!(($('#libFilter') && $('#libFilter').value) || '').trim();   // search results: every branch open, nothing remembered
  ul.classList.toggle('outline', !flat); ul.classList.toggle('found', found);
  ul.setAttribute('role', flat ? 'listbox' : 'tree');
  const opened = found ? null : openSet(lib.cur);
  const lines = [];
  if (from > 0) {
    const prev = document.createElement('li');
    prev.className = 'hint';
    prev.textContent = `Show earlier topics… (${from.toLocaleString()} above)`;
    prev.onclick = () => renderTopicList(list, maxRender, Math.max(0, from - 500));
    ul.appendChild(prev);
  }
  const add = (t, depth) => {
    const li = document.createElement('li'); li.dataset.tid = t.id; li.dataset.depth = depth; li.textContent = t.subject || '(untitled)';
    li.style.paddingLeft = (6 + Math.min(depth, 12) * 14 + (flat ? 0 : 16)) + 'px';
    li.style.setProperty('--ind', (4 + Math.min(depth, 12) * 14) + 'px');
    const k = kids.get(t.id);
    if (k) { li.classList.add('parent'); li.dataset.n = k.length; if (found || opened.has(String(t.id))) li.classList.add('open'); li.setAttribute('aria-expanded', li.classList.contains('open') ? 'true' : 'false'); }
    li.onclick = e => {
      // the arrow opens or closes the branch; the name opens the page and its branch
      const arrow = li.classList.contains('parent') && e.clientX - li.getBoundingClientRect().left < parseInt(li.style.paddingLeft);
      if (arrow) { setBranch(li, !li.classList.contains('open')); return; }
      setBranch(li, true); showTopic(lib.cur, t.id);
    };
    lines.push(li);
    if (depth < 40) for (const c of k || []) add(c, depth + 1);
  };
  for (const t of slice) add(t, 0);
  ul.append(...lines);
  // hide what sits under a closed branch
  if (!flat) { const shut = []; for (const li of lines) { const d = +li.dataset.depth; while (shut.length && shut[shut.length - 1] >= d) shut.pop(); li.hidden = shut.length > 0; if (li.classList.contains('parent') && !li.classList.contains('open')) shut.push(d); } }
  if (roots.length > from + maxRender) {
    const more = document.createElement('li');
    more.className = 'hint';
    more.textContent = `Show next 500… (${(roots.length - from - maxRender).toLocaleString()} more)`;
    more.onclick = () => renderTopicList(list, maxRender + 500, from);
    ul.appendChild(more);
  }
  const curInfo = (state.modules.books || []).find(b => b.id === lib.cur) || {};
  const q = ($('#libFilter') && $('#libFilter').value || '').trim();
  if (!q && curInfo.totalTopics && curInfo.totalTopics > list.length) {
    $('#libCount').textContent = `Showing ${slice.length.toLocaleString()} of ~${curInfo.totalTopics.toLocaleString()} topics (use Filter to search)`;
  } else {
    $('#libCount').textContent = !list.length ? 'No topics' : flat ? `${list.length.toLocaleString()} topic${list.length === 1 ? '' : 's'}`
      : `${roots.length.toLocaleString()} topic${roots.length === 1 ? '' : 's'}, ${list.length.toLocaleString()} entries in all`;   // an outline counts its top lines
  }
}

async function notifyModuleMutated(modId, tid) {
  if (lib.cur === modId) {
    lib.cur = null;
    await openBookModule(modId, tid, false);
  }
  if (window.TimotheosBookViews && TimotheosBookViews.onModuleMutated) {
    await TimotheosBookViews.onModuleMutated(modId, tid);
  }
}

function canEditTopicsOf(modId) {
  const info = (state.modules.books || []).find(b => b.id === modId) || {};
  if (info.locked || info.readonly) return false;
  if (String(modId || '').startsWith('nb:')) return false;
  return !!(info.user || /\.twm$/i.test(String(modId || '')));
}

async function renameTopicDialog(modId, tid, topics) {
  const meta = (topics || []).find(x => String(x.id) === String(tid));
  const p = modal('Rename topic', `<label class="field">New topic name <input id="rnInput" type="text" value="${esc(meta ? meta.subject : '')}"></label>`,
    [{ label: 'Cancel', value: null }, { label: 'Rename', value: 'ok', primary: true }]);
  setTimeout(() => { const inp = $('#rnInput'); if (inp) { inp.focus(); inp.select(); } }, 20);
  const res = await p;
  const nextName = res === 'ok' && $('#rnInput') ? $('#rnInput').value.trim() : '';
  if (!nextName || (meta && nextName === meta.subject)) return false;
  await api.userModRenameTopic(modId, tid, nextName);
  await notifyModuleMutated(modId, tid);
  if (window.TimotheosStudy) TimotheosStudy.flash('Topic renamed');
  return true;
}

async function moveTopicLocationDialog(modId, tid, topics) {
  const list = Array.isArray(topics) ? topics : [];
  const meta = list.find(x => String(x.id) === String(tid));
  if (!meta) return false;
  const kids = new Map();
  const byId = new Map(list.map(t => [String(t.id), t]));
  for (const t of list) {
    if (t.pid && byId.has(String(t.pid))) {
      const k = String(t.pid);
      (kids.get(k) || kids.set(k, []).get(k)).push(t);
    }
  }
  const blocked = new Set([String(tid)]);
  const markDesc = id => { for (const c of kids.get(String(id)) || []) { blocked.add(String(c.id)); markDesc(c.id); } };
  markDesc(tid);
  const opts = [`<option value="0"${!meta.pid ? ' selected' : ''}>(Top level)</option>`];
  const walk = (arr, depth) => {
    for (const t of arr) {
      if (blocked.has(String(t.id))) continue;
      const ind = '\u00A0\u00A0'.repeat(Math.min(depth, 8));
      opts.push(`<option value="${esc(String(t.id))}"${String(meta.pid || 0) === String(t.id) ? ' selected' : ''}>${ind}${esc(t.subject || '(untitled)')}</option>`);
      walk(kids.get(String(t.id)) || [], depth + 1);
    }
  };
  const roots = list.filter(t => !t.pid || !byId.has(String(t.pid)));
  walk(roots, 0);
  const html = `<p class="small">Choose where <b>${esc(meta.subject || String(tid))}</b> should appear in the topic tree.</p>
    <label class="field">Parent location <select id="mvParent">${opts.join('')}</select></label>
    <label class="field">Position <select id="mvPos"><option value="bottom">At bottom of location</option><option value="top">At top of location</option></select></label>`;
  const res = await modal('Move topic location', html, [{ label: 'Cancel', value: null }, { label: 'Move', value: 'ok', primary: true }]);
  if (res !== 'ok') return false;
  const pid = Number($('#mvParent') ? $('#mvParent').value : 0) || 0;
  const position = $('#mvPos') ? $('#mvPos').value : 'bottom';
  await api.userModMoveTopic(modId, tid, { pid, position });
  if (pid > 0) {
    const s = openSet(modId);
    s.add(String(pid));
    keepOpen(modId, s);
  }
  await notifyModuleMutated(modId, tid);
  if (window.TimotheosStudy) TimotheosStudy.flash('Topic moved');
  return true;
}

function setAllBranchesIn(ul, modId, open) {
  if (!ul || !ul.classList.contains('outline')) return;
  const s = new Set();
  for (const li of ul.querySelectorAll('li[data-tid]')) {
    const d = +(li.dataset.depth || 0);
    if (li.classList.contains('parent')) {
      li.classList.toggle('open', open);
      li.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) s.add(String(li.dataset.tid));
    }
    li.hidden = !open && d > 0;
  }
  if (modId && !ul.classList.contains('found')) keepOpen(modId, open ? s : new Set());
}

function openTopicContextMenu({ modId, tid, topics, x, y, ul }) {
  document.querySelectorAll('#topicCtxMenu').forEach(el => el.remove());
  if (!modId || tid == null) return;
  const list = Array.isArray(topics) ? topics : [];
  const meta = list.find(t => String(t.id) === String(tid)) || { id: tid, subject: '' };
  const info = (state.modules.books || []).find(b => b.id === modId) || {};
  const editable = canEditTopicsOf(modId);
  const isOutline = !!(ul && ul.classList.contains('outline'));
  const menu = document.createElement('div');
  menu.id = 'topicCtxMenu';
  menu.className = 'layctx';
  const rows = [];
  if (isOutline) {
    rows.push(`<button type="button" data-tact="collapse-all">Collapse all</button>`);
    rows.push(`<button type="button" data-tact="expand-all">Expand all</button>`);
    rows.push(`<div class="msep"></div>`);
  }
  if (editable) {
    rows.push(`<button type="button" data-tact="ren">✎ Rename topic…</button>`);
    rows.push(`<button type="button" data-tact="loc">↕ Change location…</button>`);
    rows.push(`<button type="button" data-tact="up">↑ Move up</button>`);
    rows.push(`<button type="button" data-tact="down">↓ Move down</button>`);
    if (info.user) {
      rows.push(`<div class="msep"></div>`);
      rows.push(`<button type="button" data-tact="edit">✎ Edit topic content…</button>`);
      if (info.kind === 'book') rows.push(`<button type="button" data-tact="sub">+ New sub-topic…</button>`);
      rows.push(`<button type="button" data-tact="del">− Delete topic…</button>`);
    }
  } else {
    rows.push(`<button type="button" disabled title="This module is read-only or locked">Topic editing unavailable (read-only)</button>`);
  }
  rows.push(`<div class="msep"></div>`);
  rows.push(`<button type="button" data-tact="copytitle">Copy topic name</button>`);
  menu.innerHTML = rows.join('');
  document.body.appendChild(menu);
  const mr = menu.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(x, innerWidth - mr.width - 8)) + 'px';
  menu.style.top = Math.max(6, Math.min(y, innerHeight - mr.height - 8)) + 'px';
  const close = () => { menu.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', onKey, true); };
  const away = ev => { if (!menu.contains(ev.target)) close(); };
  const onKey = ev => { if (ev.key === 'Escape') close(); };
  setTimeout(() => { document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', onKey, true); }, 0);
  menu.onclick = async ev => {
    const b = ev.target.closest('button[data-tact]'); if (!b || b.disabled) return;
    const act = b.dataset.tact;
    close();
    try {
      if (act === 'collapse-all' || act === 'expand-all') {
        setAllBranchesIn(ul, modId, act === 'expand-all');
      } else if (act === 'copytitle') {
        if (window.api && api.copyText) await api.copyText(meta.subject || '');
        if (window.TimotheosStudy) TimotheosStudy.flash('Topic name copied');
      } else if (act === 'ren') {
        await renameTopicDialog(modId, tid, list);
      } else if (act === 'loc') {
        await moveTopicLocationDialog(modId, tid, list);
      } else if (act === 'up' || act === 'down') {
        await api.userModMoveTopic(modId, tid, act === 'up' ? -1 : 1);
        await notifyModuleMutated(modId, tid);
      } else if (act === 'edit') {
        const t = await api.bookTopic(modId, tid);
        if (t) await editUserTopicDialog(modId, Object.assign({}, meta, t), meta.pid || 0);
      } else if (act === 'sub') {
        await editUserTopicDialog(modId, null, tid);
      } else if (act === 'del') {
        if (await confirmBox('Delete topic', `Delete <b>${esc(meta.subject || String(tid))}</b>?`)) {
          await api.userModDeleteTopic(modId, tid);
          await notifyModuleMutated(modId, null);
        }
      }
    } catch (err) {
      if (window.TimotheosStudy) TimotheosStudy.flash(err && err.message ? err.message : 'Could not update topic');
    }
  };
}
window.TimotheosTopicMenu = { open: openTopicContextMenu, rename: renameTopicDialog, moveLocation: moveTopicLocationDialog, notifyModuleMutated, openSet, keepOpen, setAllBranchesIn };

function scrollToBookmark(container, anchor) {
  if (!anchor || !container) return;
  const startName = String(anchor).replace(/-.*$/, '');
  const target = container.querySelector(`[id="bkm:${CSS.escape(startName)}"]`) || container.querySelector(`[id="bkm:${CSS.escape(anchor)}"]`);
  if (target) {
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const p = target.closest('p, div, span') || target.parentElement;
    if (p) { p.classList.add('flash'); setTimeout(() => p.classList.remove('flash'), 1400); }
  }
}

async function showTopic(id, tid, addHistory = true, anchor = null) {
  const t = await api.bookTopic(id, tid);
  if (!t) return;
  const effectiveTid = t.targetId != null ? t.targetId : tid;
  lib.curTid = effectiveTid;
  const prevLib = state.settings && state.settings.libState;
  if (!prevLib || prevLib.mod !== id || prevLib.tid !== effectiveTid) save({ libState: { mod: id, tid: effectiveTid } });
  const effectiveAnchor = anchor || t.anchor || null;
  if (addHistory) { lib.history.push({ id, tid: effectiveTid, anchor: effectiveAnchor }); if (lib.history.length > 100) lib.history.shift(); }
  const info = (state.modules.books || []).find(b => b.id === id) || {};
  if (window.TimotheosDock) TimotheosDock.retitle('lib', (info.title || info.abbr) ? `Library · ${info.title || info.abbr}` : 'Library');
  const rawBodyHtml = TimotheosTools.bodyHtml(id, effectiveTid, sanitize(t.html) || '<p class="hint">(empty)</p>');
  const normHead = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().replace(/[:.\-–—]+$/, '').toLowerCase();
  const leadChunk = rawBodyHtml.replace(/^\s*(?:<(?:style|script)\b[^>]*>[\s\S]*?<\/(?:style|script)>)+/i, '').match(/^\s*<(?:h[1-6]|p|div|b|strong)[^>]*>([\s\S]*?)<\/(?:h[1-6]|p|div|b|strong)>/i);
  const dupHead = !!(t.subject && leadChunk && normHead(leadChunk[1]) === normHead(t.subject));
  const showHead = !!(t.subject && t.includeTopic !== false && !dupHead);
  $('#libBody').innerHTML = `<div class="entry" data-subject="${esc(t.subject)}">${showHead ? `<h4 class="topic-head">${esc(t.subject)}</h4>` : ''}${rawBodyHtml}</div>`;
  TimotheosTools.applyMarks($('#libBody'));
  enhanceHcfStreams($('#libBody'));
  if (window.TimotheosColorAdjust) TimotheosColorAdjust.applyToContainer($('#libBody'));
  $('#libBody').scrollTop = 0;
  if (window.TimotheosTv && TimotheosTv.onBookTopicChanged) {
    const scroller = $('#libBody').closest('.pgbody') || $('#libBody');
    TimotheosTv.onBookTopicChanged({ modId: id, topic: t.subject || '', modTitle: info.title || info.abbr || 'Library', bodyEl: $('#libBody'), scrollEl: scroller });
  }
  if (!$('#libBody')._tvScrollWired) {
    $('#libBody')._tvScrollWired = true;
    $('#libBody').addEventListener('scroll', () => {
      if (!window.TimotheosTv || !TimotheosTv.onBookScrolled) return;
      const e = $('#libBody .entry');
      const curInfo = (state.modules.books || []).find(b => b.id === lib.cur) || {};
      TimotheosTv.onBookScrolled({ topic: (e && e.dataset.subject) || '', modTitle: curInfo.title || curInfo.abbr || 'Library', bodyEl: $('#libBody'), scrollEl: $('#libBody') });
    }, { passive: true });
  }
  document.querySelectorAll('#libTopics li.cur').forEach(x => x.classList.remove('cur'));
  let li = document.querySelector(`#libTopics li[data-tid="${CSS.escape(String(tid))}"]`) || document.querySelector(`#libTopics li[data-tid="${CSS.escape(String(effectiveTid))}"]`);
  if (!li && Array.isArray(lib.topics) && lib.topics.length) {
    const byId = new Map(lib.topics.map(x => [String(x.id), x]));
    let cur = byId.get(String(effectiveTid)) || byId.get(String(tid));
    let guard = 0;
    while (cur && cur.pid && byId.has(String(cur.pid)) && guard++ < 40) cur = byId.get(String(cur.pid));
    if (cur) {
      const ids = new Set(lib.topics.map(x => x.id));
      const roots = lib.topics.filter(x => !x.pid || !ids.has(x.pid));
      const idx = roots.findIndex(x => String(x.id) === String(cur.id));
      if (idx >= 0) {
        renderTopicList(lib.topics, 500, Math.max(0, idx - 120));
        li = document.querySelector(`#libTopics li[data-tid="${CSS.escape(String(tid))}"]`) || document.querySelector(`#libTopics li[data-tid="${CSS.escape(String(effectiveTid))}"]`);
      }
    }
  }
  if (li) { revealTopic(li); li.classList.add('cur'); li.scrollIntoView({ block: 'center', inline: 'nearest' }); }
  if (effectiveAnchor) scrollToBookmark($('#libBody'), effectiveAnchor);
  updateStepButtons();
}

let filterTimer = null;
function wireLibrary() {
  wireLibGroups();
  $('#libMod').onchange = () => { if ($('#libMod').value) openBookModule($('#libMod').value); };
  $('#libFilter').oninput = () => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(async () => {
      const q = $('#libFilter').value.trim();
      if (!lib.cur) return;
      renderTopicList(q ? await api.bookSearch(lib.cur, q) : lib.topics);
    }, 180);
  };
  $('#libBack').onclick = () => { if (lib.history.length < 2) return; lib.history.pop(); const p = lib.history[lib.history.length - 1]; if (p.id !== lib.cur) openBookModule(p.id, p.tid, false, p.anchor); else showTopic(p.id, p.tid, false, p.anchor); };
  $('#libToday').onclick = () => openBookModule(lib.cur);
  if ($('#libSync')) $('#libSync').onclick = async () => {
    const on = state.settings.libSync === false;
    state.settings.libSync = on;
    save({ libSync: on });
    $('#libSync').classList.toggle('on', on);
    $('#libSync').setAttribute('aria-pressed', String(on));
    if (on && lib.cur) syncLibraryToBible(lastCmtList || await api.commentaries(state.ref.b, state.ref.c, state.ref.v).catch(() => []));
  };
  $('#libInfo').onclick = () => { if (lib.cur) TimotheosProps.open(lib.cur); };
  $('#libCompress').onclick = () => { if (lib.cur) TimotheosProps.open(lib.cur, 'file'); };
  if ($('#libDelMod')) $('#libDelMod').onclick = () => { if (lib.cur && window.confirmAndDeleteModule) window.confirmAndDeleteModule(lib.cur); };
  $('#libPrev').onclick = () => stepTopic(-1);
  $('#libNext').onclick = () => stepTopic(1);
  // [A1-A3] User module authoring buttons in Library bar
  const curTid = () => { const li = $('#libTopics li.cur'); return li ? (isNaN(+li.dataset.tid) ? li.dataset.tid : +li.dataset.tid) : null; };
  if ($('#libAddTopic')) $('#libAddTopic').onclick = () => { if (lib.cur) editUserTopicDialog(lib.cur, null, 0); };
  if ($('#libAddSub')) $('#libAddSub').onclick = () => { const tid = curTid(); if (lib.cur) editUserTopicDialog(lib.cur, null, tid || 0); };
  if ($('#libEditTopic')) $('#libEditTopic').onclick = async () => {
    const tid = curTid(); if (!lib.cur || tid == null) return;
    const info = (state.modules.books || []).find(b => b.id === lib.cur) || {};
    if (info.kind === 'commentary') return editUserCommentaryDialog(lib.cur);
    const t = await api.bookTopic(lib.cur, tid);
    const meta = lib.topics.find(x => String(x.id) === String(tid)) || {};
    if (t) editUserTopicDialog(lib.cur, Object.assign({}, meta, t), meta.pid || 0);
  };
  if ($('#libRenameTopic')) $('#libRenameTopic').onclick = async () => {
    const tid = curTid(); if (!lib.cur || tid == null) return;
    const meta = lib.topics.find(x => String(x.id) === String(tid));
    const res = await modal('Rename topic', `<label class="field">New title <input id="rnInput" type="text" value="${esc(meta ? meta.subject : '')}"></label>`, [{ label: 'Cancel', value: null }, { label: 'Rename', value: 'ok', primary: true }]);
    if (res === 'ok' && $('#rnInput').value.trim()) {
      await api.userModRenameTopic(lib.cur, tid, $('#rnInput').value.trim());
      const keep = lib.cur; lib.cur = null; await openBookModule(keep, tid, false);
    }
  };
  if ($('#libMoveUp')) $('#libMoveUp').onclick = async () => { const tid = curTid(); if (lib.cur && tid != null) { await api.userModMoveTopic(lib.cur, tid, -1); const keep = lib.cur; lib.cur = null; await openBookModule(keep, tid, false); } };
  if ($('#libMoveDown')) $('#libMoveDown').onclick = async () => { const tid = curTid(); if (lib.cur && tid != null) { await api.userModMoveTopic(lib.cur, tid, 1); const keep = lib.cur; lib.cur = null; await openBookModule(keep, tid, false); } };
  if ($('#libDelTopic')) $('#libDelTopic').onclick = async () => {
    const tid = curTid(); if (!lib.cur || tid == null) return;
    const meta = lib.topics.find(x => String(x.id) === String(tid));
    if (await confirmBox('Delete topic', `Delete <b>${esc(meta ? meta.subject : String(tid))}</b>?`)) {
      await api.userModDeleteTopic(lib.cur, tid);
      const keep = lib.cur; lib.cur = null; await openBookModule(keep);
    }
  };
  if ($('#newUserModBtn')) $('#newUserModBtn').onclick = () => newUserModuleDialog();

  $('#libTopics').addEventListener('contextmenu', e => {
    const li = e.target.closest && e.target.closest('li[data-tid]');
    if (!li || !lib.cur) return;
    e.preventDefault();
    const tid = isNaN(+li.dataset.tid) ? li.dataset.tid : +li.dataset.tid;
    openTopicContextMenu({ modId: lib.cur, tid, topics: lib.topics, x: e.clientX, y: e.clientY, ul: $('#libTopics') });
  });
  $('#libTopics').addEventListener('keydown', e => {
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.altKey) {   // open or close the branch of the line you are on
      const li = $('#libTopics li.cur'); if (li && li.classList.contains('parent')) { e.preventDefault(); e.stopPropagation(); setBranch(li, e.key === 'ArrowRight'); }
      return;
    }
    const k = { ArrowUp: -1, ArrowDown: 1, PageUp: -15, PageDown: 15, Home: -1e6, End: 1e6 }[e.key];
    if (k == null && e.key !== 'Enter') return;
    e.preventDefault(); e.stopPropagation();
    if (k != null) stepTopic(k);
  });
  $('#tab-lib').addEventListener('keydown', e => {
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); stepTopic(e.key === 'ArrowLeft' ? -1 : 1); }
  });
  const ap = () => TimotheosOptions.appearance();
  const applySide = () => {
    const a = ap(); const w = Math.max(0, Math.min(4000, a.libSideW == null ? 230 : a.libSideW));
    // the usual width (230px) gives way in a narrow panel so that the text keeps most of the room; a width you dragged is kept as it is
    $('#libSplit').style.gridTemplateColumns = a.libSideHidden ? 'minmax(0, 1fr)' : `${w === 230 ? 'min(230px, 40%)' : w + 'px'} 6px minmax(0, 1fr)`;
    $('#libSide').classList.toggle('collapsed', !a.libSideHidden && w === 0);
    $('#libSide').classList.toggle('hidden', !!a.libSideHidden); $('#libSplitter').classList.toggle('hidden', !!a.libSideHidden);
    $('#libSideBtn').classList.toggle('on', !a.libSideHidden);
  };
  window.applyLibSide = applySide;
  applySide();
  $('#libSideBtn').onclick = () => { const a = ap(); a.libSideHidden = !a.libSideHidden; a.libSideW = 230; window.save({ appearance: a }); applySide(); };
  const sp = $('#libSplitter');
  sp.addEventListener('pointerdown', e => {
    e.preventDefault(); try { sp.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
    const x0 = e.clientX, w0 = $('#libSide').offsetWidth;
    const max = () => Math.max(0, $('#libSplit').offsetWidth - 6); // all the way to either edge of the panel
    const move = ev => { const a = ap(); a.libSideW = Math.round(Math.max(0, Math.min(max(), w0 + ev.clientX - x0))); applySide(); };
    const up = () => { sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up); document.removeEventListener('pointerup', up); window.save({ appearance: ap() }); };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up); document.addEventListener('pointerup', up);
  });
  sp.addEventListener('dblclick', () => { const a = ap(); a.libSideW = 230; window.save({ appearance: a }); applySide(); });
  $('#importBtn').onclick = () => importModules();
  wireDrop();
}

function stepTopic(d) {
  const items = [...document.querySelectorAll('#libTopics li[data-tid]')].filter(li => !li.hidden || li.classList.contains('cur'));   /* the lines you can see (a closed branch is stepped over) */ if (!items.length || !lib.cur) return;
  const cur = items.findIndex(li => li.classList.contains('cur'));
  const i = Math.max(0, Math.min(items.length - 1, cur < 0 ? (d > 0 ? 0 : items.length - 1) : cur + d));
  if (i === cur) return;
  const tid = items[i].dataset.tid; const t = lib.topics.find(x => String(x.id) === tid);
  showTopic(lib.cur, t ? t.id : isNaN(+tid) ? tid : +tid);
}
function updateStepButtons() {
  const items = [...document.querySelectorAll('#libTopics li[data-tid]')].filter(li => !li.hidden || li.classList.contains('cur'));   /* the lines you can see (a closed branch is stepped over) */ const cur = items.findIndex(li => li.classList.contains('cur'));
  $('#libPrev').disabled = cur <= 0; $('#libNext').disabled = cur < 0 ? !items.length : cur >= items.length - 1;
  $('#libBack').disabled = lib.history.length < 2;
}

/* ---------------- Commentary tab (0.5.6 Design 2: Accordance Header Dropdown + Stepper + Single | All Hits Feed) ---------------- */
let cmtSeq = 0;
let lastCmtList = [];
const collapsedCards = new Set();

function disambiguateCommentaries(list) {
  const counts = {};
  for (const x of list) {
    const k = String(x.abbr || "").trim().toLowerCase();
    counts[k] = (counts[k] || 0) + 1;
  }
  for (const x of list) {
    const k = String(x.abbr || "").trim().toLowerCase();
    if (counts[k] > 1) {
      const stem = String(x.id || "").replace(/^bm:/, "").replace(/\.[^.]+(\.twm)?$/i, "");
      const ext = /\.cmti$/i.test(x.id) ? "cmti" : /\.cmtx$/i.test(x.id) ? "cmtx" : /\.twm$/i.test(x.id) ? "twm" : "";
      x.displayAbbr = stem && stem.toLowerCase() !== k ? `${x.abbr} (${stem})` : `${x.abbr}${ext ? " · " + ext : ""}`;
    } else {
      x.displayAbbr = x.abbr;
    }
  }
  return list;
}

function cmtMode() {
  return (state.settings && state.settings.cmtMode === "all") ? "all" : "single";
}

function setCmtMode(mode) {
  const m = mode === "all" ? "all" : "single";
  if (state.settings) {
    state.settings.cmtMode = m;
    if (window.save) window.save({ cmtMode: m });
  }
  updateCommentary();
}

function stepCommentary(d) {
  if (!lastCmtList.length) return;
  const hits = lastCmtList.filter(x => x.hit);
  const pool = hits.length ? hits : lastCmtList;
  const curIdx = pool.findIndex(x => x.id === lib.cmtSel);
  const nextIdx = curIdx < 0 ? 0 : (curIdx + d + pool.length) % pool.length;
  lib.cmtSel = pool[nextIdx].id;
  if (cmtMode() === "all") {
    const card = document.querySelector(`#cmtBody .cmtcard[data-cid="${CSS.escape(lib.cmtSel)}"]`);
    if (card) {
      card.classList.remove("collapsed");
      collapsedCards.delete(lib.cmtSel);
      card.scrollIntoView({ behavior: "smooth", block: "start" });
      syncCmtHeaderBar(lastCmtList);
      return;
    }
  }
  updateCommentary();
}

function syncCmtHeaderBar(list) {
  const hits = list.filter(x => x.hit);
  const sel = list.find(x => x.id === lib.cmtSel) || list[0];
  const dropBtn = $("#cmtDropBtn"), dropLbl = $("#cmtDropLbl"), dropMeta = $("#cmtDropMeta");
  const prevBtn = $("#cmtPrevBtn"), nextBtn = $("#cmtNextBtn");
  const mSingle = $("#cmtModeSingle"), mAll = $("#cmtModeAll");
  const mode = cmtMode();

  if (mSingle) mSingle.classList.toggle("on", mode === "single");
  if (mAll) {
    mAll.classList.toggle("on", mode === "all");
    mAll.textContent = hits.length ? `All Hits (${hits.length})` : "All Hits";
  }
  if (prevBtn) prevBtn.disabled = hits.length < 2 && list.length < 2;
  if (nextBtn) nextBtn.disabled = hits.length < 2 && list.length < 2;

  if (!sel) {
    if (dropLbl) dropLbl.textContent = "—";
    if (dropMeta) dropMeta.textContent = "";
    if (dropBtn) dropBtn.disabled = true;
    return;
  }
  if (dropBtn) {
    dropBtn.disabled = false;
    dropBtn.title = `${sel.title} — Click to choose commentary (${hits.length} of ${list.length} have notes on this verse) · Scroll wheel to step`;
  }
  const dot = !sel.hit ? "" : sel.hit.level === "verse" ? '<span class="dot full" title="Exact verse comment"></span>' : `<span class="dot light" title="${esc(sel.hit.level)} comment"></span>`;
  if (dropLbl) dropLbl.innerHTML = `<b>${esc(sel.displayAbbr || sel.abbr)}</b>${dot}`;
  if (dropMeta) {
    const hitIdx = hits.findIndex(x => x.id === sel.id);
    dropMeta.textContent = hitIdx >= 0 ? `(${hitIdx + 1} of ${hits.length})` : `(0 of ${hits.length})`;
  }
}

function openCmtMenu(anchorBtn) {
  document.querySelectorAll(".bvmenu").forEach(m => m.remove());
  if (!lastCmtList.length) return;
  const m = document.createElement("div");
  m.className = "menu bvmenu cmtmenu";
  let hideEmpty = !!(state.settings && state.settings.cmtHideEmpty);
  let q = "";

  const { b, c, v } = state.ref;
  const bk = (state.nav.find(x => x.id === b) || { name: "" }).name;
  const hitsCount = lastCmtList.filter(x => x.hit).length;

  const draw = () => {
    const ql = q.trim().toLowerCase();
    const matchQ = x => !ql || (x.displayAbbr || x.abbr || "").toLowerCase().includes(ql) || (x.title || "").toLowerCase().includes(ql);
    const verseHits = lastCmtList.filter(x => x.hit && x.hit.level === "verse" && matchQ(x));
    const broaderHits = lastCmtList.filter(x => x.hit && x.hit.level !== "verse" && matchQ(x));
    const emptyMods = lastCmtList.filter(x => !x.hit && (!hideEmpty || x.user || !!ql) && matchQ(x));

    const itemBtn = x => {
      const isCur = x.id === lib.cmtSel;
      const dot = !x.hit ? '<span class="cm-dot none"></span>' : x.hit.level === "verse" ? '<span class="dot full"></span>' : '<span class="dot light"></span>';
      const badge = x.hit
        ? (x.hit.level === "verse" ? `<span class="cm-scope verse">${esc(bk)} ${c}:${v}</span>` : `<span class="cm-scope broad">${esc(x.hit.level)}: ${esc(x.hit.subject)}</span>`)
        : (x.user ? '<span class="cm-scope user">+ write note</span>' : '<span class="cm-scope empty">no note</span>');
      return `<button type="button" class="cm-item ${isCur ? "on" : ""} ${x.hit ? "has-hit" : "no-hit"}" data-cid="${esc(x.id)}">
        ${dot}
        <span class="cm-abbr">${esc(x.displayAbbr || x.abbr)}</span>
        <span class="cm-ttl">${esc(x.title)}</span>
        ${badge}
      </button>`;
    };

    let listHtml = "";
    if (verseHits.length) {
      listHtml += `<div class="mh">● Verse Comments (${verseHits.length})</div>` + verseHits.map(itemBtn).join("");
    }
    if (broaderHits.length) {
      listHtml += `<div class="mh">○ Passage &amp; Chapter Notes (${broaderHits.length})</div>` + broaderHits.map(itemBtn).join("");
    }
    if (emptyMods.length) {
      listHtml += `<div class="mh">No Comment on ${esc(bk)} ${c}:${v} (${emptyMods.length})</div>` + emptyMods.map(itemBtn).join("");
    }
    if (!listHtml) {
      listHtml = `<div class="small" style="padding:10px 12px">No matching commentaries found.</div>`;
    }

    const listBox = m.querySelector(".cm-list");
    if (listBox) listBox.innerHTML = listHtml;
    m.querySelectorAll(".cm-item[data-cid]").forEach(bt => {
      bt.onclick = () => {
        lib.cmtSel = bt.dataset.cid;
        m.remove();
        if (cmtMode() === "all") {
          const card = document.querySelector(`#cmtBody .cmtcard[data-cid="${CSS.escape(lib.cmtSel)}"]`);
          if (card) {
            card.classList.remove("collapsed");
            collapsedCards.delete(lib.cmtSel);
            card.scrollIntoView({ behavior: "smooth", block: "start" });
            syncCmtHeaderBar(lastCmtList);
            return;
          }
          setCmtMode("single");
          return;
        }
        updateCommentary();
      };
    });
  };

  m.innerHTML = `
    <div class="cm-top">
      <input id="cmtMenuFilter" type="search" placeholder="Find commentary (${lastCmtList.length} modules)…" spellcheck="false" autocomplete="off">
      <label class="cm-hide-lbl" title="Hide commentaries that have no entry on ${esc(bk)} ${c}:${v}">
        <input type="checkbox" id="cmtHideEmptyCb" ${hideEmpty ? "checked" : ""}>
        <span>Hits only (${hitsCount}/${lastCmtList.length})</span>
      </label>
    </div>
    <div class="cm-list"></div>
    <div class="cm-foot">
      <button type="button" id="cmNewUserBtn">+ New user commentary…</button>
      <button type="button" id="cmAllHitsBtn" class="primary">View All ${hitsCount} Hits Stacked</button>
    </div>`;

  document.body.appendChild(m);
  draw();

  const r = anchorBtn.getBoundingClientRect();
  const mw = Math.min(420, innerWidth - 16);
  m.style.width = mw + "px";
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - mw - 8)) + "px";
  const topPos = r.bottom + 4;
  if (topPos + 340 > innerHeight && r.top > 260) {
    m.style.top = Math.max(8, r.top - Math.min(380, r.top - 12)) + "px";
    m.style.maxHeight = (r.top - 16) + "px";
  } else {
    m.style.top = topPos + "px";
    m.style.maxHeight = Math.max(180, innerHeight - topPos - 12) + "px";
  }

  const fi = m.querySelector("#cmtMenuFilter");
  if (fi) {
    setTimeout(() => fi.focus(), 20);
    fi.oninput = () => { q = fi.value; draw(); };
    fi.onkeydown = e => {
      if (e.key === "Enter") {
        e.preventDefault();
        const first = m.querySelector(".cm-item[data-cid]");
        if (first) first.click();
      } else if (e.key === "Escape") {
        m.remove();
      }
    };
  }
  const cb = m.querySelector("#cmtHideEmptyCb");
  if (cb) {
    cb.onchange = () => {
      hideEmpty = cb.checked;
      if (state.settings) {
        state.settings.cmtHideEmpty = hideEmpty;
        if (window.save) window.save({ cmtHideEmpty: hideEmpty });
      }
      draw();
    };
  }
  const newBtn = m.querySelector("#cmNewUserBtn");
  if (newBtn) newBtn.onclick = () => { m.remove(); newUserModuleDialog("commentary"); };
  const allBtn = m.querySelector("#cmAllHitsBtn");
  if (allBtn) allBtn.onclick = () => { m.remove(); setCmtMode("all"); };

  const curEl = m.querySelector(".cm-item.on");
  if (curEl) curEl.scrollIntoView({ block: "nearest" });

  if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, anchorBtn, () => m.remove());
}

async function syncLibraryToBible(list) {
  if (!lib.cur || (state.settings && state.settings.libSync === false)) return;
  const info = (state.modules.books || []).find(x => x.id === lib.cur);
  if (!info || (info.kind !== 'commentary' && !info.hasVerseSync)) return;
  const hit = (list || []).find(x => x.id === lib.cur);
  if (!hit || !hit.hit) return;
  if (String(lib.curTid) === String(hit.hit.id) && !hit.hit.anchor) return;
  await showTopic(lib.cur, hit.hit.id, false, hit.hit.anchor);
}

async function updateCommentary() {
  const { b, c, v } = state.ref; const seq = ++cmtSeq;
  const rawList = await api.commentaries(b, c, v).catch(() => []);
  if (seq !== cmtSeq) return;
  const list = disambiguateCommentaries(rawList);
  lastCmtList = list;
  syncLibraryToBible(list);
  if (window.TimotheosBookViews && TimotheosBookViews.syncToBible) TimotheosBookViews.syncToBible(list);
  const bk = (state.nav.find(x => x.id === b) || { name: "" }).name;
  $("#cmtHead").textContent = list.length ? `${bk} ${c}:${v}` : "";

  // Populate hidden #cmtTabs for legacy compatibility
  const tabs = $("#cmtTabs");
  if (tabs) {
    tabs.innerHTML = "";
    for (const x of list) {
      const btn = document.createElement("button");
      btn.textContent = x.displayAbbr || x.abbr;
      btn.className = "chip" + (x.id === lib.cmtSel ? " active" : "") + (x.hit ? "" : " none");
      btn.onclick = () => { lib.cmtSel = x.id; updateCommentary(); };
      tabs.appendChild(btn);
    }
  }

  if (!list.length) {
    syncCmtHeaderBar([]);
    $("#cmtBody").innerHTML = `<p class="hint">No commentaries yet. Import theWord (.cmt.twm) or e-Sword (.cmtx / .cmti) commentaries with <b>Import modules…</b>, or create your own commentary below. ${window.GET_MODS_LINK || ''}</p><div class="row"><button id="cmtCreateUserBtn" class="primary">+ New user commentary…</button></div>`;
    const btn = $("#cmtCreateUserBtn"); if (btn) btn.onclick = () => newUserModuleDialog("commentary");
    return;
  }

  if (!list.some(x => x.id === lib.cmtSel)) {
    const firstVerseHit = list.find(x => x.hit && x.hit.level === "verse");
    lib.cmtSel = (firstVerseHit || list.find(x => x.hit) || list[0]).id;
  }

  syncCmtHeaderBar(list);

  // Mode 2 ("All Hits"): Accordance-style Stacked Feed of all matching commentaries
  if (cmtMode() === "all") {
    const verseOnly = !!(state.settings && state.settings.cmtFeedVerseOnly);
    const allHits = list.filter(x => x.hit);
    const verseHits = allHits.filter(x => x.hit.level === "verse");
    const activeHits = (verseOnly ? verseHits : allHits).slice().sort((a, z) => {
      const rank = lv => ({ verse: 0, passage: 1, chapter: 2, book: 3 }[lv] ?? 4);
      return rank(a.hit.level) - rank(z.hit.level) || (a.displayAbbr || a.abbr).localeCompare(z.displayAbbr || z.abbr);
    });

    if (!allHits.length) {
      $("#cmtBody").innerHTML = `<p class="hint">None of your ${list.length} commentaries have a note on <b>${esc(bk)} ${c}:${v}</b>.</p>`;
      return;
    }

    const topics = await Promise.all(activeHits.map(x => api.bookTopic(x.id, x.hit.id).catch(() => null)));
    if (seq !== cmtSeq) return;

    const filterBar = `
      <div class="cmtfeed-bar">
        <div class="cviewsw">
          <button type="button" id="cfAllScopes" class="${!verseOnly ? "on" : ""}" title="Show verse, passage, chapter, and book comments">●+○ All Notes (${allHits.length})</button>
          <button type="button" id="cfVerseOnly" class="${verseOnly ? "on" : ""}" title="Show only exact verse comments on ${esc(bk)} ${c}:${v}">● Verse Only (${verseHits.length})</button>
        </div>
        <span class="grow"></span>
        <button type="button" id="cfExpandAll" class="nplink" title="Expand all cards">Expand all</button>
        <button type="button" id="cfCollapseAll" class="nplink" title="Collapse all cards to titles">Collapse all</button>
      </div>`;

    const cardsHtml = activeHits.map((x, idx) => {
      const t = topics[idx];
      const isCol = collapsedCards.has(x.id);
      const isVerse = x.hit.level === "verse";
      const dot = isVerse ? '<span class="dot full" title="Exact verse comment"></span>' : '<span class="dot light" title="Passage / chapter comment"></span>';
      const lvlBadge = isVerse ? esc(x.hit.subject) : `${esc(x.hit.level)}: ${esc(x.hit.subject)}`;
      const bodyContent = t ? TimotheosTools.bodyHtml(x.id, x.hit.id, sanitize(t.html)) : '<p class="hint">(empty)</p>';
      return `
        <article class="cmtcard ${isCol ? "collapsed" : ""} ${x.id === lib.cmtSel ? "active" : ""}" data-cid="${esc(x.id)}">
          <header class="cmtcard-hdr" data-toggle-card="${esc(x.id)}">
            <span class="cc-chev">${isCol ? "▸" : "▾"}</span>
            ${dot}
            <b class="cc-abbr">${esc(x.displayAbbr || x.abbr)}</b>
            <span class="cc-title">${esc(x.title)}</span>
            <span class="grow"></span>
            <span class="cm-scope ${isVerse ? "verse" : "broad"}">${lvlBadge}</span>
            ${x.user ? `<button type="button" class="cc-btn" data-edit-cmt="${esc(x.id)}" title="Edit this comment">✎</button>` : ""}
            <button type="button" class="cc-btn" data-focus-cmt="${esc(x.id)}" title="Read only ${esc(x.displayAbbr || x.abbr)} in Single view">Single</button>
          </header>
          <div class="cmtcard-body entry">${bodyContent}</div>
        </article>`;
    }).join("");

    $("#cmtBody").innerHTML = filterBar + (`<div class="cmtfeed">${cardsHtml || '<p class="hint">No exact verse comments on this verse. Click <b>●+○ All Notes</b> above to see chapter/passage notes.</p>'}</div>`);
    TimotheosTools.applyMarks($("#cmtBody"));
    enhanceHcfStreams($("#cmtBody"));
    $("#cmtBody").scrollTop = 0;

    const bAll = $("#cfAllScopes"), bVerse = $("#cfVerseOnly"), bExp = $("#cfExpandAll"), bCol = $("#cfCollapseAll");
    if (bAll) bAll.onclick = () => { state.settings.cmtFeedVerseOnly = false; if (window.save) window.save({ cmtFeedVerseOnly: false }); updateCommentary(); };
    if (bVerse) bVerse.onclick = () => { state.settings.cmtFeedVerseOnly = true; if (window.save) window.save({ cmtFeedVerseOnly: true }); updateCommentary(); };
    if (bExp) bExp.onclick = () => { collapsedCards.clear(); document.querySelectorAll("#cmtBody .cmtcard").forEach(c => { c.classList.remove("collapsed"); const ch = c.querySelector(".cc-chev"); if (ch) ch.textContent = "▾"; }); };
    if (bCol) bCol.onclick = () => { activeHits.forEach(x => collapsedCards.add(x.id)); document.querySelectorAll("#cmtBody .cmtcard").forEach(c => { c.classList.add("collapsed"); const ch = c.querySelector(".cc-chev"); if (ch) ch.textContent = "▸"; }); };

    $("#cmtBody").onclick = e => {
      const edBtn = e.target.closest("[data-edit-cmt]");
      if (edBtn) { e.stopPropagation(); editUserCommentaryDialog(edBtn.dataset.editCmt); return; }
      const fBtn = e.target.closest("[data-focus-cmt]");
      if (fBtn) { e.stopPropagation(); lib.cmtSel = fBtn.dataset.focusCmt; setCmtMode("single"); return; }
      const hdr = e.target.closest("[data-toggle-card]");
      if (hdr) {
        const cid = hdr.dataset.toggleCard;
        const card = hdr.closest(".cmtcard");
        if (!card) return;
        const nowCol = card.classList.toggle("collapsed");
        if (nowCol) collapsedCards.add(cid); else collapsedCards.delete(cid);
        const chev = card.querySelector(".cc-chev");
        if (chev) chev.textContent = nowCol ? "▸" : "▾";
      }
    };
    return;
  }

  // Mode 1 ("Single"): Single selected commentary view
  const sel = list.find(x => x.id === lib.cmtSel) || list[0];
  const editBar = sel.user ? `<div class="row tight" style="margin-bottom:6px"><button id="cmtEditUserBtn" class="primary">${sel.hit ? "✎ Edit comment…" : "+ Write comment on " + esc(bk) + " " + c + ":" + v + "…"}</button></div>` : "";
  if (!sel.hit) {
    const avail = list.filter(x => x.hit);
    const quickPills = avail.length
      ? `<div class="cmt-avail"><div class="small" style="margin-bottom:6px"><b>${avail.length} commentar${avail.length === 1 ? "y has" : "ies have"} a note on ${esc(bk)} ${c}:${v}:</b></div><div class="chips">${avail.map(x => `<button type="button" class="chip" data-jump-cmt="${esc(x.id)}" title="${esc(x.title)}">${esc(x.displayAbbr || x.abbr)}${x.hit.level === "verse" ? '<span class="dot full"></span>' : '<span class="dot light"></span>'}</button>`).join("")}</div></div>`
      : "";
    $("#cmtBody").innerHTML = `${editBar}<p class="hint"><b>${esc(sel.title)}</b> has no comment on ${esc(bk)} ${c}:${v}.</p>${quickPills}`;
    const eb = $("#cmtEditUserBtn"); if (eb) eb.onclick = () => editUserCommentaryDialog(sel.id);
    $("#cmtBody").querySelectorAll("[data-jump-cmt]").forEach(bt => {
      bt.onclick = () => { lib.cmtSel = bt.dataset.jumpCmt; updateCommentary(); };
    });
    return;
  }
  const t = await api.bookTopic(sel.id, sel.hit.id);
  if (seq !== cmtSeq) return;
  const lvl = { verse: "", passage: "Comment on the passage", chapter: "Comment on the whole chapter", book: "Introduction to the book" }[sel.hit.level];
  $("#cmtBody").innerHTML = `${editBar}<div class="entry"><h4>${esc(sel.hit.subject)}</h4><div class="src">${esc(sel.title)}${lvl ? " · " + lvl : ""}</div>${t ? TimotheosTools.bodyHtml(sel.id, sel.hit.id, sanitize(t.html)) : ""}</div>`;
  const eb = $("#cmtEditUserBtn"); if (eb) eb.onclick = () => editUserCommentaryDialog(sel.id);
  TimotheosTools.applyMarks($("#cmtBody"));
  enhanceHcfStreams($("#cmtBody"));
  if (window.TimotheosColorAdjust) TimotheosColorAdjust.applyToContainer($("#cmtBody"));
  $("#cmtBody").scrollTop = 0;
  if (sel.hit.anchor) scrollToBookmark($("#cmtBody"), sel.hit.anchor);
}

/** Keep HistoricalChristian.Faith commentary excerpts always fully expanded (no Read more / Show less clamp). */
function enhanceHcfStreams(root) {
  if (!root) return;
  root.querySelectorAll('.hcf-entry .hcf-body.hcf-clamped').forEach(body => body.classList.remove('hcf-clamped'));
  root.querySelectorAll('.hcf-entry .hcf-more').forEach(btn => btn.remove());
}

/* ---------------- Bible view decorations: cross-references, commentary marks ---------------- */
const xrChapCache = new Map();
function invalidateChapterCache() { xrChapCache.clear(); }
function cachedChap(cache, key, fetchFn) {
  if (cache.has(key)) return cache.get(key);
  const p = fetchFn().catch(() => ({}));
  if (cache.size >= 16) cache.delete(cache.keys().next().value);
  cache.set(key, p);
  return p;
}
async function decorateChapter(b, c, root, show) {
  const backKey = state.settings.show.xrefsBack !== false ? '1' : '0';
  const ck = `${b}.${c}`;
  const xr = show.xrefs ? await cachedChap(xrChapCache, `${ck}.${backKey}`, () => api.xrefsChapter(b, c)) : {};
  const sec = root.closest('.bv'); if (sec && sec.dataset.ref !== `${b}.${c}`) return;
  if (state.ref.b === b && state.ref.c === c) { lib.xr = xr; lib.marks = {}; }
  // the verses flow as paragraphs: a small cross-reference mark ends each verse that has references
  const pvGroups = new Map();
  for (const pv of root.querySelectorAll('.pv[data-v]')) {
    const v = +pv.dataset.v;
    let g = pvGroups.get(v);
    if (!g) { g = []; pvGroups.set(v, g); }
    g.push(pv);
  }
  for (const [v, group] of pvGroups) {
    const lastPv = group[group.length - 1];
    const refs = xr[v] || [];
    if (refs.length) {
      verseEnd(lastPv, `<span class="xrs xrmk" data-v="${v}"><a class="xrmore" data-v="${v}" title="${refs.length} cross-reference${refs.length === 1 ? '' : 's'}: click to list them">†${refs.length}</a></span>`);
    }
  }
}

async function showAllXrefs(v) {
  const { b, c } = state.ref;
  const refs = lib.xr[v] || [];
  const parts = [`<div class="entry"><h4>Cross-references for ${esc((state.nav.find(x => x.id === b) || {}).name || '')} ${c}:${v}</h4><div class="src">[brackets] = verses that point here · ★ = yours</div></div>`];
  for (const r of refs) {
    const prev = await versePreview(r.b, r.c, r.v, r.v + r.span);
    parts.push(prev.replace('<div class="entry">', `<div class="entry">${r.user ? `<button class="rmx" data-from="${b}.${c}.${v}" data-to="${r.b}.${r.c}.${r.v}" title="Delete this cross-reference">×</button>` : ''}${r.back ? '<span class="small">[points here]</span> ' : ''}${r.user ? '★ ' : ''}`));
  }
  parts.push(`<div class="row"><button class="addx" data-v="${v}">Add a cross-reference…</button></div>`);
  setLookupHtml(parts.join(''), true, 'Cross-references');
  openTab('lib');
}

async function addXref(v) {
  const { b, c } = state.ref;
  const name = (state.nav.find(x => x.id === b) || {}).name || '';
  const val = await modal(`Add a cross-reference on ${name} ${c}:${v}`, '<label class="field">Points to (e.g. Rom 5:8 or Isa 53:4-6)<input id="xrInput" type="text" spellcheck="false"></label><p class="small">Saved in your own cross-reference set (“My cross-references”), in theWord’s format.</p>', [{ label: 'Cancel', value: null }, { label: 'Add', value: 'ok', primary: true }]);
  if (val !== 'ok') return;
  const txt = ($('#xrInput') || {}).value || '';
  const r = await api.parseRef(txt);
  if (!r) return messageBox('Not a reference', `Timotheos could not read “${esc(txt)}” as a Bible reference.`);
  const m = /[-–]\s*(\d+)\s*$/.exec(txt);
  await api.xrefsAdd({ b, c, v }, { b: r.b, c: r.c, v: r.v, v2: m ? +m[1] : r.v });
  invalidateChapterCache();
  state.settings.show.xrefs = true;
  await window.renderChapter(false);
}

/* ---------------- word lookup (click a word) ---------------- */
async function lookupWord(word) {
  const w = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!w || w.length < 2) return;
  return window.showLookup({ word: w });
}

/** the text selected on the page, on one line and up to 80 characters ('' when nothing, or too much, is selected) */
function selectedText() { const s = String(window.getSelection ? window.getSelection() : '').replace(/\s+/g, ' ').trim(); return s && s.length <= 80 ? s : ''; }
const trimWord = w => String(w || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const shortQ = s => s.length > 28 ? s.slice(0, 27) + '…' : s;
/* Right-click in the other books (Library, Commentary, dictionaries, lookups): Look up / Find / Copy for the selected word, or the one under the mouse */
document.addEventListener('contextmenu', e => {
  if (document.documentElement.classList.contains('sk')) return;                       // the phone screens have their own
  const host = e.target.closest && e.target.closest('.lookup, .cmtbody'); if (!host || e.target.closest('[data-v], input, textarea, select, #ctxMenu, .menu')) return;
  const sel = selectedText(); const one = sel && !/\s/.test(sel) ? trimWord(sel) : '';
  let w = one; if (!w) { try { w = trimWord(wordAt(e)); } catch (x) { w = ''; } }
  const copyTxt = sel || w; if (!copyTxt) return;
  e.preventDefault();
  const q = esc(w || copyTxt);
  const items = [w && w.length > 1 ? `<button data-a="look" data-q="${q}">Look up “${esc(shortQ(w))}”</button>` : '', w ? `<button data-a="find" data-q="${q}">Find “${esc(shortQ(w))}” in this Bible</button>` : '', `<button data-a="copyword" data-q="${esc(copyTxt)}">Copy “${esc(shortQ(copyTxt))}”</button>`];
  const mn = document.getElementById('ctxMenu'); mn.innerHTML = items.join(''); mn.classList.remove('hidden'); if (window.wireMenuHoverClose) window.wireMenuHoverClose(mn, null, () => mn.classList.add('hidden'));
  mn.style.left = Math.min(e.clientX, innerWidth - mn.offsetWidth - 8) + 'px'; mn.style.top = Math.min(e.clientY, innerHeight - mn.offsetHeight - 8) + 'px';
  mn.onclick = async ev => { const bt = ev.target.closest('button'); if (!bt) return; mn.classList.add('hidden'); const k = bt.dataset.a;
    if (k === 'look') lookupWord(bt.dataset.q); else if (k === 'find') window.TimotheosSearch.find(bt.dataset.q, (state.settings.openBibles || [])[0]);
    else if (k === 'copyword') { await api.copyText(bt.dataset.q, null); TimotheosStudy.flash(`Copied “${shortQ(bt.dataset.q)}”`); } };
});

function wordAt(e) {
  const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  if (!r || r.startContainer.nodeType !== 3) return '';
  const node = r.startContainer;
  const scope = node.parentElement.closest('[data-col], td, .lookup, .bmbody, .pv') || node.parentElement;
  const nodes = []; const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('sup') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let n; while ((n = w.nextNode())) nodes.push(n);
  let text = '', pos = -1;
  for (const t of nodes) { if (t === node) pos = text.length + r.startOffset; text += t.textContent; }
  if (pos < 0) { text = node.textContent; pos = r.startOffset; }
  const isL = ch => /[\p{L}\p{M}\p{N}'’-]/u.test(ch);
  let i = pos, j = pos;
  while (i > 0 && isL(text[i - 1])) i--; while (j < text.length && isL(text[j])) j++;
  return text.slice(i, j);
}

/* ---------------- [B1] link handling & bookmark range popups for book modules ---------------- */
/**
 * Extract HTML slice for a bookmark range:
 *   #bkm          -> from bkm to end of topic
 *   #bkm-         -> from bkm to next bookmark (standard footnote popup)
 *   #bkm1-bkm2    -> from bkm1 up to bkm2
 */
function extractBookmarkSlice(html, hash) {
  if (!html || !hash) return html;
  const cleanHash = String(hash).replace(/^#/, '').split('|')[0];
  let startBkm = cleanHash, endBkm = null, nextOnly = false;
  if (cleanHash.endsWith('-')) {
    startBkm = cleanHash.slice(0, -1);
    nextOnly = true;
  } else if (cleanHash.includes('-')) {
    const idx = cleanHash.indexOf('-');
    const a = cleanHash.slice(0, idx), b = cleanHash.slice(idx + 1);
    if (html.includes(`id="bkm:${a}"`) && html.includes(`id="bkm:${b}"`)) {
      startBkm = a; endBkm = b;
    }
  }
  const startTag = `<a class="bkm" id="bkm:${startBkm}"></a>`;
  const pos0 = html.indexOf(startTag);
  if (pos0 < 0) return html;
  const rest = html.slice(pos0 + startTag.length);
  if (endBkm) {
    const endTag = `<a class="bkm" id="bkm:${endBkm}"></a>`;
    const pos1 = rest.indexOf(endTag);
    return pos1 >= 0 ? rest.slice(0, pos1) : rest;
  }
  if (nextOnly) {
    const nextMatch = /<a class="bkm" id="bkm:[^"]*"><\/a>/.exec(rest);
    return nextMatch ? rest.slice(0, nextMatch.index) : rest;
  }
  return rest;
}

function parseTwBibleRefs(href) {
  const s = String(href || '');
  const bm = /^tw:\/\/bible\.([^?#]*)/i.exec(s);
  const modSpec = bm ? bm[1] : '*';
  const rawM = /[?&|]id=([^&|#]+)/i.exec(s) || /^tw:\/\/bible[^?]*\?([^&|#]+)/i.exec(s);
  if (!rawM) return [];
  const out = [];
  for (const seg of rawM[1].split(/[;,]/)) {
    const t = seg.trim();
    if (!t) continue;
    // Supports: b.c | b.c.0 (whole chapter) | b.c.v | b.c.v1-v2 | b.c.v1-b2.c2.v2
    const m = /^(\d+)\.(\d+)(?:\.(\d+))?(?:-(?:(\d+)\.(\d+)\.)?(\d+))?/.exec(t);
    if (!m) continue;
    const b = +m[1], c = +m[2];
    const hasV = m[3] != null && +m[3] > 0;
    const wholeChapter = !hasV && !m[6];
    const v1 = hasV ? +m[3] : 1;
    let v2 = v1;
    if (wholeChapter) {
      v2 = 999;
    } else if (m[6]) {
      const endB = m[4] ? +m[4] : b;
      const endC = m[5] ? +m[5] : c;
      if (endB === b && endC === c && +m[6] >= v1) v2 = +m[6];
      else if (endB === b && endC > c) v2 = 999;
    }
    out.push({ b, c, v1, v2, wholeChapter, modSpec });
  }
  return out;
}
function parseTwBibleRef(href) {
  const refs = parseTwBibleRefs(href);
  return refs.length ? refs[0] : null;
}
const CP1252_80_9F = [
  0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021,
  0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008D, 0x017D, 0x008F,
  0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
  0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
];
function decodeRtfHexEscapes(str) {
  return String(str || '').replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => {
    const code = parseInt(hex, 16);
    if (code >= 0x80 && code <= 0x9F) return String.fromCharCode(CP1252_80_9F[code - 0x80]);
    return String.fromCharCode(code);
  });
}
function parseTwTextPopup(href) {
  const s = String(href || '').trim();
  if (!/^tw:\/\//i.test(s)) return null;
  const m = /[?&]txt=([^#]*)$/i.exec(s);
  if (!m) return null;
  let raw = m[1].replace(/&(?:popup|id|t|tid)=[^&]*$/i, '');
  try { raw = decodeURIComponent(raw); } catch (_) { /* keep raw */ }
  raw = decodeRtfHexEscapes(raw);
  return raw.trim() ? raw : null;
}
function isTwBookHref(href) {
  const s = String(href || '').trim();
  if (!/^tw:\/\//i.test(s)) return false;
  if (parseTwTextPopup(s) != null) return false;
  return !/^tw:\/\/(?:bible(?:\.|[?#]|$)|\[(?:strong|morph)\])/i.test(s);
}
const KIND_FOR_PREFIX = { dct: 'dictionary', bk: 'book', cmt: 'commentary', map: 'map', dev: 'devotional' };

async function resolveBookLinkTarget(href, contextEl) {
  // tw://[type.]module[?parameters][#start_bkm[-end_bkm]][|annotation]
  const rawHref = String(href || '').split('|')[0];
  if (!isTwBookHref(rawHref)) return null;
  const hashMatch = /#([^|]+)$/.exec(rawHref);
  let hash = hashMatch ? decodeURIComponent(hashMatch[1]) : null;
  const popupMatch = /[?&]popup=(\d)/i.exec(rawHref);
  const popupMode = popupMatch ? +popupMatch[1] : null;
  const m = /^tw:\/\/(?:(dct|bk|cmt|map|dev)\.([^?#]+)|\[(self)\]|([^?#/[\]]+))(?:\?([^#]*))?/i.exec(rawHref);
  if (!m) return null;
  const books = state.modules.books || [];
  let id = null;
  let want = '';
  if (m[3]) {
    const ebody = contextEl && contextEl.closest && contextEl.closest('.ebody[data-amod]');
    const bmSec = contextEl && contextEl.closest && contextEl.closest('.bmview[data-bmi]');
    const bmMod = (bmSec && window.TimotheosBookViews && TimotheosBookViews.moduleAt) ? TimotheosBookViews.moduleAt(+bmSec.dataset.bmi) : null;
    id = (ebody && ebody.dataset.amod) || bmMod || lib.cur;
  } else {
    want = decodeURIComponent(m[2] || m[4] || '').trim().toLowerCase();
    const wantKind = m[1] ? KIND_FOR_PREFIX[m[1].toLowerCase()] : null;
    const stemOf = n => String(n || '').replace(/\.(dct|cmt|gbk|dev|map|top|ref|lex|har|bbl)?\.(twm|mybible|dctx|dcti|cmtx|cmti|topx|topi|refx|refi|devx|devi|mapx|mapi)$/i, '').toLowerCase();
    const matchBook = b => {
      if ((b.modId || '').toLowerCase() === want) return true;
      if ((b.abbr || '').toLowerCase() === want) return true;
      if (b.id.toLowerCase() === 'bm:' + want) return true;
      if (stemOf(b.name) === want) return true;
      if ((b.name || '').toLowerCase().startsWith(want)) return true;
      return false;
    };
    const pool = wantKind ? [...books.filter(b => b.kind === wantKind), ...books.filter(b => b.kind !== wantKind)] : books;
    for (const b of pool) {
      if (matchBook(b)) { id = b.id; break; }
    }
    if (!id) {
      for (const b of pool) {
        const i = await api.bookOpen(b.id).catch(() => null);
        if (i && ((i.modId || '').toLowerCase() === want || (i.abbr || '').toLowerCase() === want)) { id = b.id; break; }
      }
    }
  }
  if (!id) return null;
  const q = m[5] || '';
  const tidM = /(?:^|&)tid=(\d+)/i.exec(q);
  const tM = /(?:^|&)t=([^&]*)/i.exec(q);
  const idM = /(?:^|&)id=([^&]*)/i.exec(q);
  let tid = tidM ? +tidM[1] : null;
  if (tid == null && (tM || idM)) {
    const r = await api.bookLookup(id, decodeURIComponent((tM ? tM[1] : idM[1]) || ''));
    if (r) { tid = r.id; if (!hash && r.anchor) hash = r.anchor; }
  }
  if (tid == null && m[3]) {
    const ebody = contextEl && contextEl.closest && contextEl.closest('.ebody[data-atid]');
    if (ebody && ebody.dataset.atid) tid = isNaN(+ebody.dataset.atid) ? ebody.dataset.atid : +ebody.dataset.atid;
  }
  const openModuleOnly = tid == null && !m[3] && !tidM && !tM && !idM;
  return { id, tid, hash, popupMode, openModuleOnly, want };
}

async function followBookLink(href, contextEl) {
  const tgt = await resolveBookLinkTarget(href, contextEl || null);
  if (!tgt) return false;
  if (tgt.tid == null && !tgt.openModuleOnly) return false;
  const bmSec = contextEl && contextEl.closest && contextEl.closest('.bmview[data-bmi]');
  if (bmSec && window.TimotheosBookViews && TimotheosBookViews.followSelfLink) {
    if (await TimotheosBookViews.followSelfLink(+bmSec.dataset.bmi, tgt.id, tgt.tid, tgt.hash)) return true;
  }
  await openBookModule(tgt.id, tgt.tid, true, tgt.hash);
  return true;
}

/* ---------------- wiring ---------------- */
function wireModules() {
  wireLibrary();
  const cDrop = $("#cmtDropBtn"), cPrev = $("#cmtPrevBtn"), cNext = $("#cmtNextBtn"), cSw = $("#cmtViewSw");
  if (cDrop) {
    cDrop.onclick = e => { e.stopPropagation(); openCmtMenu(cDrop); };
    cDrop.addEventListener("wheel", e => { e.preventDefault(); stepCommentary(e.deltaY > 0 ? 1 : -1); }, { passive: false });
  }
  if (cPrev) cPrev.onclick = () => stepCommentary(-1);
  if (cNext) cNext.onclick = () => stepCommentary(1);
  if (cSw) {
    cSw.onclick = e => {
      const bt = e.target.closest("button[data-cmode]");
      if (bt) setCmtMode(bt.dataset.cmode);
    };
  }
  document.addEventListener('click', async e => {
    const xr = e.target.closest('a.xr');
    if (xr) { e.preventDefault(); e.stopPropagation(); const [b, c, v] = xr.dataset.xr.split('.').map(Number); return go({ b, c, v }); }
    const more = e.target.closest('a.xrmore'); if (more) { e.stopPropagation(); return showAllXrefs(+more.dataset.v); }
    const rmx = e.target.closest('button.rmx');
    if (rmx) { e.stopPropagation(); const [b, c, v] = rmx.dataset.from.split('.').map(Number); const [tb, tc, tv] = rmx.dataset.to.split('.').map(Number); await api.xrefsRemove({ b, c, v }, { b: tb, c: tc, v: tv }); invalidateChapterCache(); await window.renderChapter(false); return showAllXrefs(v); }
    const addx = e.target.closest('button.addx'); if (addx) { e.stopPropagation(); return addXref(+addx.dataset.v); }
    const bl = e.target.closest('a[data-book]');
    if (bl) {
      e.stopPropagation();
      const tid = isNaN(+bl.dataset.tid) ? bl.dataset.tid : +bl.dataset.tid;
      const bmSec = bl.closest && bl.closest('.bmview[data-bmi]');
      if (bmSec && window.TimotheosBookViews && TimotheosBookViews.followSelfLink && await TimotheosBookViews.followSelfLink(+bmSec.dataset.bmi, bl.dataset.book, tid)) return;
      return openBookModule(bl.dataset.book, tid);
    }
  }, true);
  $('#libSpeak').onclick = () => TimotheosSpeech.speakTopic($('#libSpeak'));
  if ($('#libVoice')) $('#libVoice').onclick = e => { const m = state.lib.mod ? state.infos.get(state.lib.mod) : null; if (window.TimotheosSpeech && TimotheosSpeech.openVoiceMenu) TimotheosSpeech.openVoiceMenu(e.currentTarget, { lang: m && m.lang }); };
  $('#workbench').addEventListener('click', e => {
    if (document.documentElement.classList.contains('sk')) return;
    if (e.target.closest('a, button, sup, [data-strong], [data-morph], .xrs, .vnum, .nextch, .fnlist, .bvcap, .bvside, .bvparbar')) return;
    if (!e.target.closest('.bv .pv, .bv td, .bv .pcell, .parpanel .pcell') || String(window.getSelection() || '').trim()) return;
    if (!window.TimotheosClickLookup.on()) return;   // off by default: right-click → Look up
    const w = wordAt(e); if (w) lookupWord(w);
  });
  // a finger tap also sends a "mouse over": on the phone screens a tap on a link goes straight to where the link leads, with no hover pop-up
  let touchAt = 0; document.addEventListener('touchstart', () => { touchAt = Date.now(); }, { passive: true, capture: true });
  const fingerTap = () => document.documentElement.classList.contains('sk') && Date.now() - touchAt < 1500;
  // [B1 & B4] Hover preview for Bible links AND book/footnote bookmark links (deduplicated timer)
  let linkHoverTimer = null, linkHoverEl = null;
  document.addEventListener('mouseover', e => {
    const a = e.target.closest && e.target.closest('a[data-href]');
    if (!a || a.closest('#popup') || fingerTap()) {
      if (linkHoverEl && !a) { clearTimeout(linkHoverTimer); linkHoverTimer = null; linkHoverEl = null; }
      return;
    }
    if (a === linkHoverEl) return;
    linkHoverEl = a;
    clearTimeout(linkHoverTimer);
    const href = a.dataset.href || '';
    const popupParam = /[?&]popup=(\d)/i.exec(href);
    const popupMode = popupParam ? +popupParam[1] : 1;
    if (popupMode === 0) return;
    if (popupMode === 2 && !e.ctrlKey) return;

    const txtPop = parseTwTextPopup(href);
    if (txtPop != null) {
      linkHoverTimer = setTimeout(() => {
        if (!a.matches(':hover')) return;
        window.showPopupHtml(a, `<div class="entry">${esc(txtPop).replace(/\r\n|\r|\n/g, '<br>')}</div>`, { fit: true });
      }, 180);
      return;
    }

    if (/^tw:\/\/bible/i.test(href)) {
      const refs = parseTwBibleRefs(href);
      if (!refs.length) return;
      linkHoverTimer = setTimeout(async () => {
        if (!a.matches(':hover')) return;
        const parts = [];
        for (const ref of refs.slice(0, 6)) {
          const h = await versePreview(ref.b, ref.c, ref.v1, ref.v2, ref.modSpec, { wholeChapter: ref.wholeChapter });
          if (h) parts.push(h);
        }
        const html = parts.join('');
        if (a.matches(':hover') && html) window.showPopupHtml(a, html, { fit: true });
      }, 300);
      return;
    }

    if (isTwBookHref(href)) {
      linkHoverTimer = setTimeout(async () => {
        if (!a.matches(':hover')) return;
        const legacyRef = window.legacyDeuteroForLink ? window.legacyDeuteroForLink(a) : (window.TimotheosPopupBibles ? TimotheosPopupBibles.parseLegacyDeuteroLink(href, a.textContent) : null);
        const tgt = await resolveBookLinkTarget(href, a);
        if (legacyRef) {
          const apSelected = TimotheosPopupBibles.normalizePopupIds(state.settings && state.settings.popupAP, (state.modules.bibles || []).map(x => x.id));
          if (apSelected.length || !tgt || tgt.tid == null) {
            const html = await versePreview(legacyRef.b, legacyRef.c, legacyRef.v1, legacyRef.v2);
            if (a.matches(':hover') && html) { window.showPopupHtml(a, html, { fit: true }); return; }
          }
        }
        if (!tgt || tgt.tid == null) return;
        const topic = await api.bookTopic(tgt.id, tgt.tid).catch(() => null);
        if (!topic || !a.matches(':hover')) return;
        const slice = tgt.hash ? extractBookmarkSlice(topic.html, tgt.hash) : topic.html;
        const info = (state.modules.books || []).find(b => b.id === tgt.id) || {};
        const html = `<div class="entry"><h4>${esc(topic.subject)}</h4><div class="src">${esc(info.title || '')}</div>${sanitize(slice)}</div>`;
        window.showPopupHtml(a, html, { fit: true });
      }, 300);
    }
  });
  document.addEventListener('mouseover', async e => {
    const a = e.target.closest('a.xr'); if (!a || fingerTap()) return;
    const [b, c, v, span] = a.dataset.xr.split('.').map(Number);
    a.title = '';
    const html = await versePreview(b, c, v, v + span);
    if (a.matches(':hover')) window.showPopupHtml(a, html, { fit: true });
  });
}

async function restoreLibraryState() {
  if (lib.cur) return;
  const saved = state.settings && state.settings.libState;
  if (!saved || !saved.mod) return;
  if (!(state.modules.books || []).some(b => b.id === saved.mod)) return;
  await openBookModule(saved.mod, saved.tid != null ? saved.tid : null, false, null, { quiet: true });
}
async function onModuleDeleted(id) {
  if (lib.cur !== id) return;
  lib.cur = null; lib.curTid = null; lib.topics = [];
  if ($('#libTopics')) $('#libTopics').innerHTML = '';
  if ($('#libBody')) $('#libBody').innerHTML = '<div class="entry"><p class="hint">Choose a module from the Library groups above.</p></div>';
  if (window.TimotheosDock) TimotheosDock.retitle('lib', 'Library');
  if (state.settings && state.settings.libState && state.settings.libState.mod === id) save({ libState: null });
}
window.TimotheosModules = { lib, stepTopic, renderLibraryList, fillLibSelect, updateCommentary, enhanceHcfStreams, decorateChapter, invalidateChapterCache, followBookLink, parseTwBibleRef, parseTwTextPopup, isTwBookHref, extractBookmarkSlice, importModules, newUserModuleDialog, editUserTopicDialog, editUserCommentaryDialog, wireModules, openBookModule, restoreLibraryState, onModuleDeleted, refreshNotebook, modal, messageBox, confirmBox, wordAt, selectedText, lookupWord, showAllXrefs, addXref };
