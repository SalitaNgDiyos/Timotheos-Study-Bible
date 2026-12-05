/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* global api, state, $, esc, go, openTab, save, views, navList, TWRender, TimotheosModules, TimotheosStudy, TimotheosBookSearch, TimotheosRefParser */
// Unified Search panel (Word Search across Bibles/Books/All + Bible Verse Search with Spotlight & 100-ref paste)
// and shared Option 1 Spotlight Dropdown controller for both the Search panel and Bible view reference bar.

const srch = { last: null, filterBook: null, filterText: '', timer: null, ranges: [], mode: 'word', target: 'bibles', vsRefs: [], vsBlocks: [] };

/* ============================================================================
 * 1. Shared Option 1 Spotlight Dropdown (Books -> Chapters -> Verses)
 * ========================================================================== */
function verseCountLookup(b, c) {
  const act = (views()[state.active] || {}).bible;
  const inf = act ? state.infos.get(act) : null;
  if (inf && inf.books && inf.books[b] && inf.books[b][c - 1]) return inf.books[b][c - 1];
  for (const v of views()) {
    const m = state.infos.get(v.bible);
    if (m && m.books && m.books[b] && m.books[b][c - 1]) return m.books[b][c - 1];
  }
  return 0;
}

function attachSpotlight(inputEl, opts = {}) {
  if (!inputEl || !window.TimotheosRefParser) return null;
  const RP = window.TimotheosRefParser;
  let drop = null;
  let selIdx = 0;
  let lastState = null;

  const isMultiText = val => /[;,\n]/.test(String(val || ''));
  const close = () => { if (drop) { drop.remove(); drop = null; } };

  const setFx = (valid, invalid, reason) => {
    inputEl.classList.toggle('ref-valid', !!valid);
    inputEl.classList.toggle('ref-invalid', !!invalid);
    if (invalid) {
      inputEl.classList.remove('ref-shake');
      void inputEl.offsetWidth;
      inputEl.classList.add('ref-shake');
      inputEl.title = reason || 'Invalid verse or reference';
    } else if (valid) {
      inputEl.title = reason || 'Valid reference — press Enter';
    }
  };

  const ensureDrop = () => {
    if (drop && drop.isConnected) return drop;
    drop = document.createElement('div');
    drop.className = 'ref-spot';
    document.body.appendChild(drop);
    const r = inputEl.getBoundingClientRect();
    const w = Math.max(300, Math.min(480, Math.max(r.width, 340)));
    drop.style.width = w + 'px';
    drop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    drop.style.top = Math.min(r.bottom + 4, window.innerHeight - 240) + 'px';
    return drop;
  };

  const replaceActiveSeg = (replacement, keepOpen) => {
    const seg = lastState && lastState.segment;
    if (opts.allowMulti && seg && seg.hasMultiple) {
      const nextVal = seg.before + replacement + seg.after;
      const caret = seg.before.length + replacement.length;
      inputEl.value = nextVal;
      inputEl.focus();
      try { inputEl.setSelectionRange(caret, caret); } catch (e) { /* ignore */ }
      update(keepOpen);
      return true;
    }
    inputEl.value = replacement;
    inputEl.focus();
    update(keepOpen);
    return false;
  };

  const pickItem = (kind, val) => {
    if (!lastState) return;
    if (kind === 'book') {
      replaceActiveSeg(`${val} `, true);
    } else if (kind === 'chapter') {
      const bkName = lastState.book ? lastState.book.name : '';
      replaceActiveSeg(`${bkName} ${val}:`, true);
    } else if (kind === 'verse') {
      const bkName = lastState.book ? lastState.book.name : '';
      const isMultiSeg = replaceActiveSeg(`${bkName} ${lastState.chapter}:${val}`, false);
      close();
      if (isMultiSeg) {
        if (opts.onMultiSubmit) opts.onMultiSubmit(inputEl.value);
      } else if (opts.onValidSubmit) {
        opts.onValidSubmit({ b: lastState.book.id, c: lastState.chapter, v: +val, label: inputEl.value });
      }
    }
  };

  const renderDrop = st => {
    const el = ensureDrop();
    let html = '';
    if (st.invalid) {
      html = `<div class="rs-hdr rs-err">Invalid reference</div><div class="rs-msg rs-err">${esc(st.reason || 'Not found in the active Bible')}</div>`;
    } else if (st.stage === 'book') {
      const items = st.bookMatches.slice(0, 10);
      selIdx = Math.min(selIdx, Math.max(0, items.length - 1));
      html = `<div class="rs-hdr">Matching books (${st.bookMatches.length})</div><div class="rs-list">`
        + items.map((b, i) => `<button type="button" class="rs-row${i === selIdx ? ' on' : ''}" data-k="book" data-val="${esc(b.name)}"><b>${esc(b.name)}</b><span class="rs-sub">${esc(b.abbr || '')}</span></button>`).join('')
        + '</div>';
    } else if (st.stage === 'chapter') {
      const items = st.chapterMatches.slice(0, 48);
      selIdx = Math.min(selIdx, Math.max(0, items.length - 1));
      html = `<div class="rs-hdr">${esc(st.book.name)} — chapters (${st.chapterMatches.length})</div><div class="rs-grid">`
        + items.map((n, i) => `<button type="button" class="rs-chip${i === selIdx ? ' on' : ''}" data-k="chapter" data-val="${n}">${n}</button>`).join('')
        + '</div>';
    } else if (st.stage === 'verse') {
      const items = st.verseMatches.slice(0, 48);
      selIdx = Math.min(selIdx, Math.max(0, items.length - 1));
      const badge = st.valid ? `<span class="rs-ok">Valid: ${esc(st.normalized)}</span>` : '';
      html = `<div class="rs-hdr">${esc(st.book.name)} ${st.chapter} — verses (${st.verseMatches.length})${badge}</div><div class="rs-grid">`
        + items.map((n, i) => `<button type="button" class="rs-chip${i === selIdx ? ' on' : ''}" data-k="verse" data-val="${n}">${n}</button>`).join('')
        + '</div>';
    }
    el.innerHTML = html;
    el.querySelectorAll('button[data-k]').forEach(bt => {
      bt.onmousedown = e => { e.preventDefault(); pickItem(bt.dataset.k, bt.dataset.val); };
    });
  };

  const update = (showDrop = true) => {
    const val = inputEl.value;
    const books = typeof navList === 'function' ? navList() : (state.nav || []);
    if (!val.trim()) {
      setFx(false, false, '');
      close();
      lastState = null;
      return;
    }
    if (opts.allowMulti && isMultiText(val)) {
      const caret = inputEl.selectionStart != null ? inputEl.selectionStart : val.length;
      const st = RP.parseMultiSpotlightState(val, caret, books, verseCountLookup);
      lastState = st;
      selIdx = 0;
      setFx(st.valid, st.invalid, st.invalid ? st.reason : st.normalized);
      if (showDrop && document.activeElement === inputEl && st.stage !== 'idle') renderDrop(st);
      else close();
      return;
    }
    const st = RP.parseSpotlightState(val, books, verseCountLookup);
    lastState = st;
    selIdx = 0;
    setFx(st.valid, st.invalid, st.invalid ? st.reason : st.normalized);
    if (showDrop && document.activeElement === inputEl) renderDrop(st);
    else close();
  };

  inputEl.addEventListener('input', () => update(true));
  inputEl.addEventListener('focus', () => { if (inputEl.value.trim()) update(true); });
  inputEl.addEventListener('blur', () => setTimeout(close, 120));
  inputEl.addEventListener('keydown', e => {
    if (e.key === 'Escape') { close(); return; }
    if (drop && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const btns = [...drop.querySelectorAll('button[data-k]')];
      if (!btns.length) return;
      e.preventDefault();
      selIdx = (selIdx + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
      btns.forEach((b, i) => b.classList.toggle('on', i === selIdx));
      btns[selIdx].scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key === 'Tab' && drop && lastState && !lastState.invalid) {
      const btn = drop.querySelector('button[data-k].on') || drop.querySelector('button[data-k]');
      if (btn) { e.preventDefault(); pickItem(btn.dataset.k, btn.dataset.val); }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (opts.allowMulti && isMultiText(inputEl.value)) {
        if (lastState && lastState.stage === 'book' && lastState.bookMatches && lastState.bookMatches.length === 1 && !lastState.valid) {
          e.preventDefault();
          pickItem('book', lastState.bookMatches[0].name);
          return;
        }
        e.preventDefault();
        close();
        if (opts.onMultiSubmit) opts.onMultiSubmit(inputEl.value);
        return;
      }
      if (lastState && lastState.valid && lastState.book && lastState.chapter != null) {
        e.preventDefault();
        close();
        if (opts.onValidSubmit) {
          opts.onValidSubmit({
            b: lastState.book.id,
            c: lastState.chapter,
            v: lastState.verse || 1,
            v2: lastState.verseEnd || lastState.verse || 1,
            wholeChapter: lastState.verse == null,
            label: lastState.normalized,
          });
        }
        return;
      }
      if (lastState && lastState.stage === 'book' && lastState.bookMatches.length === 1) {
        e.preventDefault();
        pickItem('book', lastState.bookMatches[0].name);
        return;
      }
      if (lastState && lastState.invalid) {
        e.preventDefault();
        setFx(false, true, lastState.reason);
      }
    }
  });

  return { update, close, setFx };
}

window.TimotheosSpotlight = { attach: attachSpotlight };

/* ============================================================================
 * 2. Unified Search Panel (Word Search + Bible Verse Search)
 * ========================================================================== */
function opts() {
  return Object.assign(
    { defaultOr: false, whole: false, matchCase: false, matchDiac: false, regex: false, nearW: 30, nearV: 3, nearAcross: false, bibles: 'open', vsBibles: 'open', scope: 'all', mode: 'word', target: 'bibles' },
    state.settings.search || {}
  );
}
function saveOpts() {
  const acrossEl = $('#optNearAcross');
  const o = {
    defaultOr: $('#optDefault').value === 'or',
    whole: $('#optWhole').checked,
    matchCase: $('#optCase').checked,
    matchDiac: $('#optDiac').checked,
    regex: $('#optRegex').checked,
    nearW: +$('#optNearW').value || 30,
    nearV: +$('#optNearV').value || 3,
    nearAcross: !!(acrossEl && acrossEl.checked),
    bibles: $('#searchBibles').value,
    vsBibles: ($('#vsBibles') && $('#vsBibles').value) || 'open',
    scope: $('#searchScope').value,
    mode: srch.mode,
    target: srch.target,
  };
  save({ search: o });
  return o;
}
function engineOpts(o) {
  return { defaultOr: o.defaultOr, wholeWords: o.whole, ignoreCase: !o.matchCase, ignoreDiacritics: !o.matchDiac, regex: o.regex, nearW: o.nearW, nearV: o.nearV, nearAcross: !!o.nearAcross, scope: o.scope, current: { b: state.ref.b, c: state.ref.c } };
}

function setMode(mode) {
  srch.mode = mode === 'verse' ? 'verse' : 'word';
  document.querySelectorAll('#srchModeSeg button[data-sm]').forEach(b => b.classList.toggle('active', b.dataset.sm === srch.mode));
  if ($('#srchModeWord')) $('#srchModeWord').classList.toggle('hidden', srch.mode !== 'word');
  if ($('#srchModeVerse')) $('#srchModeVerse').classList.toggle('hidden', srch.mode !== 'verse');
  saveOpts();
}

function setTarget(target) {
  srch.target = ['bibles', 'books', 'all'].includes(target) ? target : 'bibles';
  document.querySelectorAll('#srchTargetSeg button[data-stgt]').forEach(b => b.classList.toggle('active', b.dataset.stgt === srch.target));
  const showBible = srch.target === 'bibles' || srch.target === 'all';
  const showBook = srch.target === 'books' || srch.target === 'all';
  if ($('#srchBibleOpts')) $('#srchBibleOpts').classList.toggle('hidden', !showBible);
  if ($('#srchBookOpts')) $('#srchBookOpts').classList.toggle('hidden', !showBook);
  if ($('#srchBibleOut')) $('#srchBibleOut').classList.toggle('hidden', !showBible);
  if ($('#srchBookOut')) $('#srchBookOut').classList.toggle('hidden', !showBook);
  saveOpts();
}

function applyBuilderChip(kind) {
  const inp = $('#searchInput');
  if (!inp) return;
  const val = inp.value;
  const s = inp.selectionStart != null ? inp.selectionStart : val.length;
  const e = inp.selectionEnd != null ? inp.selectionEnd : val.length;
  const sel = val.slice(s, e).trim();
  let insert = '';
  if (kind === 'phrase') insert = sel ? `"${sel}"` : '""';
  else if (kind === 'and') insert = ' AND ';
  else if (kind === 'or') insert = ' OR ';
  else if (kind === 'near') insert = ' @5 ';
  else if (kind === 'strong') insert = sel ? `G${sel.replace(/\D+/g, '')}` : 'G26';
  else if (kind === 'morph') insert = sel ? `m/ ${sel}` : 'm/ V-AAI*';
  inp.value = val.slice(0, s) + insert + val.slice(e);
  const pos = kind === 'phrase' && !sel ? s + 1 : s + insert.length;
  inp.focus();
  inp.setSelectionRange(pos, pos);
  explainSoon();
}

async function init() {
  const o = opts();
  srch.mode = o.mode || 'word';
  srch.target = o.target || 'bibles';
  srch.ranges = await api.searchRanges();
  fillScopes(o.scope);

  $('#optDefault').value = o.defaultOr ? 'or' : 'and';
  $('#optWhole').checked = o.whole;
  $('#optCase').checked = o.matchCase;
  $('#optDiac').checked = o.matchDiac;
  $('#optRegex').checked = o.regex;
  $('#optNearW').value = o.nearW;
  $('#optNearV').value = o.nearV;
  $('#searchBibles').value = o.bibles;
  if ($('#vsBibles')) $('#vsBibles').value = o.vsBibles || 'open';
  if ($('#optNearAcross')) $('#optNearAcross').checked = !!o.nearAcross;

  // Mode & Target switchers
  if ($('#srchModeSeg')) $('#srchModeSeg').onclick = e => { const b = e.target.closest('button[data-sm]'); if (b) setMode(b.dataset.sm); };
  if ($('#srchTargetSeg')) $('#srchTargetSeg').onclick = e => { const b = e.target.closest('button[data-stgt]'); if (b) setTarget(b.dataset.stgt); };
  if ($('#srchBuilder')) $('#srchBuilder').onclick = e => { const b = e.target.closest('button[data-qb]'); if (b) applyBuilderChip(b.dataset.qb); };
  if ($('#srchSyntaxToggle') && $('#srchBuilder')) {
    $('#srchSyntaxToggle').onclick = () => {
      const open = !$('#srchBuilder').classList.toggle('hidden');
      $('#srchSyntaxToggle').textContent = open ? '− Syntax ▴' : '+ Syntax ▾';
      $('#srchSyntaxToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    };
  }

  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); run(); });
  wireBibleList(); fillBibleList(); if (o.bibles === 'chosen') $('#searchPick').open = true;
  wireVsBibleList(); fillVsBibleList(); if (o.vsBibles === 'chosen' && $('#vsPick')) $('#vsPick').open = true;
  const syncPick = () => $('#searchPick').classList.toggle('hidden', $('#searchBibles').value !== 'chosen');
  syncPick(); $('#searchBibles').addEventListener('change', syncPick);
  $('#searchInput').addEventListener('input', explainSoon);
  for (const id of ['optDefault', 'optWhole', 'optCase', 'optDiac', 'optRegex', 'optNearW', 'optNearV', 'optNearAcross', 'searchBibles']) {
    const el = $('#' + id);
    if (el) el.addEventListener('change', () => { saveOpts(); explainSoon(); });
  }
  $('#searchScope').addEventListener('change', async () => { if ($('#searchScope').value === '__custom') { await customRange(); } saveOpts(); });
  $('#rangeBtn').onclick = async () => { await customRange(); saveOpts(); };
  $('#searchHistBtn').onclick = e => historyMenu(e);
  $('#searchTabs').onclick = e => { const b = e.target.closest('button[data-st]'); if (b) showPart(b.dataset.st); };
  $('#searchToList').onclick = () => { if (!srch.last) return; TimotheosStudy.addToList(visible().map(x => ({ b: x.b, c: x.c, v: x.v, v2: x.v2 > x.v ? x.v2 : undefined }))); };
  $('#searchCopy').onclick = async () => { if (!srch.last) return; await api.copyText(visible().map(x => `${x.ref} ${x.text}`).join('\n')); TimotheosStudy.flash(`${visible().length} verses copied`); };

  // Instant filter inside results
  if ($('#searchResultFilter')) {
    $('#searchResultFilter').addEventListener('input', () => {
      srch.filterText = ($('#searchResultFilter').value || '').trim().toLowerCase();
      renderResults();
    });
  }

  // Click hit to jump OR click ±1 button for inline surrounding-verse context peek
  $('#searchResults').onclick = async e => {
    const ctxBtn = e.target.closest('button[data-ctx]');
    if (ctxBtn) {
      e.stopPropagation();
      const li = ctxBtn.closest('li[data-i]');
      const x = visible()[+li.dataset.i];
      if (x) await toggleContextPeek(li, x);
      return;
    }
    const li = e.target.closest('li[data-i]');
    if (li) { const x = visible()[+li.dataset.i]; if (x) go({ b: x.b, c: x.c, v: x.v }); }
  };
  $('#searchResults').addEventListener('contextmenu', e => {
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    const vis = visible();
    const x = vis[+li.dataset.i];
    if (!x || !window.TimotheosStudy || !TimotheosStudy.openSearchVerseMenu) return;
    e.preventDefault();
    const allRefs = vis.map(h => ({ b: h.b, c: h.c, v: h.v, v2: h.v2 > h.v ? h.v2 : undefined }));
    TimotheosStudy.openSearchVerseMenu(e, {
      b: x.b, c: x.c, v: x.v, v2: x.v2 || x.v, bibleId: x.id, abbr: x.abbr, label: x.ref, plainText: x.text,
      allRefs,
      copyAll: async () => {
        if (!vis.length) return;
        await api.copyText(vis.map(h => `${h.ref} ${h.text}`).join('\n'));
        TimotheosStudy.flash(`${vis.length} verse${vis.length === 1 ? '' : 's'} copied`);
      },
      addAllToList: () => { if (allRefs.length) TimotheosStudy.addToList(allRefs); },
    });
  });
  $('#searchBooks').onclick = e => { const r = e.target.closest('[data-fb]'); if (r) { srch.filterBook = r.dataset.fb === srch.filterBook ? null : r.dataset.fb; renderResults(); showPart('res'); } };

  // Bible Verse Search (Option 2) with Spotlight + Multi-verse paste (up to 100 refs)
  const vsInp = $('#vsInput');
  if (vsInp) {
    attachSpotlight(vsInp, {
      allowMulti: true,
      onValidSubmit: () => runVerseSearch(),
      onMultiSubmit: () => runVerseSearch(),
    });
  }
  if ($('#vsForm')) $('#vsForm').addEventListener('submit', e => { e.preventDefault(); runVerseSearch(); });
  if ($('#vsClear')) $('#vsClear').onclick = () => {
    if (vsInp) { vsInp.value = ''; vsInp.classList.remove('ref-valid', 'ref-invalid', 'ref-shake'); }
    srch.vsRefs = []; srch.vsBlocks = [];
    if ($('#vsStatus')) $('#vsStatus').textContent = '';
    if ($('#vsResults')) $('#vsResults').innerHTML = '';
    if ($('#vsActions')) $('#vsActions').classList.add('hidden');
  };
  if ($('#vsToList')) $('#vsToList').onclick = () => {
    if (!srch.vsRefs.length) return;
    TimotheosStudy.addToList(srch.vsRefs.map(r => ({ b: r.b, c: r.c, v: r.v, v2: r.v2 > r.v ? r.v2 : undefined })));
  };
  if ($('#vsCopy')) $('#vsCopy').onclick = async () => {
    if (!srch.vsBlocks.length) return;
    const plain = srch.vsBlocks.map(blk => `${blk.label}\n` + blk.entries.map(en => `[${en.abbr}] ${en.plain}`).join('\n')).join('\n\n');
    await api.copyText(plain);
    TimotheosStudy.flash(`${srch.vsBlocks.length} passage${srch.vsBlocks.length === 1 ? '' : 's'} copied`);
  };
  if ($('#vsResults')) {
    $('#vsResults').onclick = e => {
      const hd = e.target.closest('[data-jump-b]');
      if (hd) go({ b: +hd.dataset.jumpB, c: +hd.dataset.jumpC, v: +hd.dataset.jumpV });
    };
    $('#vsResults').addEventListener('contextmenu', e => {
      const card = e.target.closest('article.vs-card[data-vi]');
      if (!card || !window.TimotheosStudy || !TimotheosStudy.openSearchVerseMenu) return;
      const blk = srch.vsBlocks[+card.dataset.vi];
      if (!blk || !blk.ref) return;
      e.preventDefault();
      const rowEl = e.target.closest('.vs-stack-row[data-bid]');
      const bid = rowEl ? rowEl.dataset.bid : (blk.entries[0] && blk.entries[0].bid);
      const ent = blk.entries.find(en => en.bid === bid) || blk.entries[0];
      const allRefs = (srch.vsRefs || []).map(r => ({ b: r.b, c: r.c, v: r.v, v2: r.v2 > r.v ? r.v2 : undefined }));
      TimotheosStudy.openSearchVerseMenu(e, {
        b: blk.ref.b,
        c: blk.ref.c,
        v: blk.ref.v,
        v2: blk.ref.v2 || blk.ref.v,
        bibleId: bid,
        abbr: ent ? ent.abbr : '',
        label: blk.label,
        plainText: ent ? ent.plain : '',
        allRefs,
        copyAll: async () => {
          if (!srch.vsBlocks.length) return;
          const plain = srch.vsBlocks.map(b0 => `${b0.label}\n` + b0.entries.map(en0 => `[${en0.abbr}] ${en0.plain}`).join('\n')).join('\n\n');
          await api.copyText(plain);
          TimotheosStudy.flash(`${srch.vsBlocks.length} passage${srch.vsBlocks.length === 1 ? '' : 's'} copied`);
        },
        addAllToList: () => { if (allRefs.length) TimotheosStudy.addToList(allRefs); },
      });
    });
  }

  setMode(srch.mode);
  setTarget(srch.target);
  initSearchRowOverflow();
}

async function toggleContextPeek(li, x) {
  const existing = li.querySelector('.ctx-peek');
  if (existing) { existing.remove(); return; }
  const box = document.createElement('div');
  box.className = 'ctx-peek';
  box.textContent = 'Loading surrounding verses…';
  li.appendChild(box);
  try {
    const ch = await api.chapter([x.id], x.b, x.c);
    const inf = state.infos.get(x.id) || { rules: [] };
    const show = { headings: false, footnotes: false, woj: true, added: true, strongs: false, morph: false };
    const slice = ch.rows.filter(r => r.v >= Math.max(1, x.v - 1) && r.v <= (x.v2 || x.v) + 1 && r.cells[0] != null);
    box.innerHTML = slice.map(r => `<div class="ctx-line${r.v >= x.v && r.v <= (x.v2 || x.v) ? ' cur' : ''}"><b>${r.v}</b> ${TWRender.render(r.cells[0], inf, show)}</div>`).join('');
  } catch (err) {
    box.textContent = 'Could not load context.';
  }
}

async function runVerseSearch() {
  const inp = $('#vsInput');
  const status = $('#vsStatus');
  const out = $('#vsResults');
  const acts = $('#vsActions');
  if (!inp || !window.TimotheosRefParser) return;
  const raw = inp.value.trim();
  if (!raw) return;

  const books = typeof navList === 'function' ? navList() : (state.nav || []);
  const parsed = window.TimotheosRefParser.parseMultiVerseRefs(raw, books, verseCountLookup, 100);
  if (!parsed.refs.length) {
    inp.classList.remove('ref-valid');
    inp.classList.add('ref-invalid');
    inp.classList.remove('ref-shake'); void inp.offsetWidth; inp.classList.add('ref-shake');
    status.innerHTML = `<span class="bad">${esc(parsed.errors.join(' · ') || 'No valid Bible references found.')}</span>`;
    out.innerHTML = '';
    if (acts) acts.classList.add('hidden');
    return;
  }

  inp.classList.toggle('ref-valid', parsed.errors.length === 0);
  inp.classList.toggle('ref-invalid', parsed.errors.length > 0);

  const scopeMode = ($('#vsBibles') && $('#vsBibles').value) || 'open';
  let bIds = [];
  if (scopeMode === 'active') bIds = [(views()[state.active] || {}).bible].filter(Boolean);
  else if (scopeMode === 'all') bIds = state.modules.bibles.map(b => b.id);
  else if (scopeMode === 'chosen') {
    bIds = vsPickedIds();
    if (!bIds.length) {
      status.textContent = 'Tick at least one Bible below to show verses.';
      if ($('#vsPick')) $('#vsPick').open = true;
      return;
    }
  } else bIds = [...new Set(views().map(v => v.bible).filter(Boolean))];
  if (!bIds.length && state.modules.bibles.length) bIds = [state.modules.bibles[0].id];

  status.textContent = `Loading ${parsed.refs.length} reference${parsed.refs.length === 1 ? '' : 's'}…`;
  out.innerHTML = '';

  // Deduplicate chapter fetches
  const chapKeys = [...new Set(parsed.refs.map(r => `${r.b}.${r.c}`))];
  const chapMap = new Map();
  await Promise.all(chapKeys.map(async k => {
    const [b, c] = k.split('.').map(Number);
    try { chapMap.set(k, await api.chapter(bIds, b, c)); } catch (e) { chapMap.set(k, null); }
  }));

  const show = Object.assign({ headings: false, footnotes: false, woj: true, added: true, strongs: false, morph: false }, state.settings.show || {});
  const blocks = [];
  let html = '';

  for (const ref of parsed.refs) {
    const ch = chapMap.get(`${ref.b}.${ref.c}`);
    if (!ch) continue;
    const rows = ch.rows.filter(r => r.v >= ref.v && r.v <= ref.v2);
    if (!rows.length) continue;

    const entries = [];
    let cardInner = '';
    for (let bi = 0; bi < bIds.length; bi++) {
      const bid = bIds[bi];
      const inf = state.infos.get(bid) || { abbr: bid.replace(/^\w+:/, ''), rules: [] };
      const abbr = inf.abbr || bid.replace(/^\w+:/, '');
      const parts = [];
      const plainParts = [];
      for (const r of rows) {
        const cell = r.cells[bi];
        if (cell == null) continue;
        const rendered = TWRender.render(cell, inf, show);
        parts.push(`<sup class="vnum">${r.v}</sup>${rendered}`);
        plainParts.push(`${rows.length > 1 ? r.v + ' ' : ''}${rendered.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}`);
      }
      if (!parts.length) continue;
      entries.push({ bid, abbr, plain: plainParts.join(' ') });
      cardInner += `<div class="vs-stack-row" data-bid="${esc(bid)}"><span class="vs-abbr">${esc(abbr)}</span><div class="vs-txt">${parts.join(' ')}</div></div>`;
    }
    if (!cardInner) continue;
    const blockIdx = blocks.length;
    blocks.push({ label: ref.label, ref, entries });
    html += `<article class="vs-card" data-vi="${blockIdx}"><header class="vs-card-hd" data-jump-b="${ref.b}" data-jump-c="${ref.c}" data-jump-v="${ref.v}" title="Click to open in Bible view (right-click for actions)"><b>${esc(ref.label)}</b><span class="small">${ref.wholeChapter ? 'Whole chapter' : (ref.v2 > ref.v ? `${ref.v2 - ref.v + 1} verses` : '1 verse')} · open ↗</span></header>${cardInner}</article>`;
  }

  srch.vsRefs = parsed.refs;
  srch.vsBlocks = blocks;
  const warnBits = [];
  if (parsed.truncated) warnBits.push('capped at 100 references');
  if (parsed.errors.length) warnBits.push(`${parsed.errors.length} invalid skipped: ${parsed.errors.slice(0, 3).join('; ')}`);
  status.innerHTML = `<span class="${parsed.errors.length ? 'bad' : 'vs-ok-msg'}"><b>${blocks.length}</b> passage${blocks.length === 1 ? '' : 's'} in ${bIds.length} Bible${bIds.length === 1 ? '' : 's'}${warnBits.length ? ' · ' + esc(warnBits.join(' · ')) : ''}</span>`;
  out.innerHTML = html || '<p class="hint">No verses found for those references in the open Bibles.</p>';
  if (acts) acts.classList.toggle('hidden', !blocks.length);
}

function fillScopes(sel) {
  const s = $('#searchScope'); const ud = TimotheosStudy.study.ud || {};
  const ap = state.settings.apocryphaPlacement !== 'end';
  s.innerHTML = srch.ranges.map(r => `<option value="${esc(r.id)}">${esc(r.id === 'OT' && !ap ? 'Old Testament' : r.label)}</option>`).join('')
    + '<option value="book">Current book</option><option value="chapter">Current chapter</option>'
    + Object.entries(ud.ranges || {}).map(([n, t]) => `<option value="${esc(t)}" class="saved">${esc(n)}</option>`).join('')
    + (sel && ![...srch.ranges.map(r => r.id), 'book', 'chapter', ...Object.values(ud.ranges || {})].includes(sel) ? `<option value="${esc(sel)}">${esc(sel)}</option>` : '')
    + '<option value="__custom">Custom range…</option>';
  s.value = sel || 'all'; if (s.selectedIndex < 0) s.value = 'all';
}
async function customRange() {
  const cur = $('#searchScope').value; const isText = ![...srch.ranges.map(r => r.id), 'book', 'chapter', '__custom'].includes(cur);
  const p = TimotheosModules.modal('Custom search range', `<label class="field">Passages, separated by ; or new lines<textarea id="rgText" rows="4" placeholder="Gen-Deut; Matt 5-7; Rom 3:21-26">${isText ? esc(cur) : ''}</textarea></label><div id="rgCheck" class="small"></div><label class="field">Save as (optional) <input id="rgName" placeholder="e.g. Sermon on the Mount"></label>`,
    [{ label: 'Cancel', value: null }, { label: 'Use range', value: 'ok', primary: true }]);
  setTimeout(() => { $('#rgText').oninput = async () => { const r = await api.checkRange($('#rgText').value); $('#rgCheck').textContent = r.ok ? '✓ understood' : r.errors.length ? 'Not understood: ' + r.errors.join('; ') : ''; }; $('#rgText').focus(); }, 30);
  const res = await p;
  if (res !== 'ok') { fillScopes(opts().scope); return; }
  const text = $('#rgText').value.trim(); const name = $('#rgName').value.trim();
  const chk = await api.checkRange(text);
  if (!chk.ok) { TimotheosModules.messageBox('Range not understood', esc(chk.errors.join('; ') || 'empty range')); fillScopes(opts().scope); return; }
  if (name) { TimotheosStudy.study.ud.ranges[name] = text; api.setUserData('ranges', TimotheosStudy.study.ud.ranges); }
  fillScopes(text);
}
function explainSoon() {
  clearTimeout(srch.timer);
  srch.timer = setTimeout(async () => {
    const q = $('#searchInput').value.trim(); const box = $('#searchExplain');
    if (!q || srch.target === 'books') { box.textContent = ''; return; }
    const r = await api.searchDescribe(q, engineOpts(opts()));
    box.textContent = (r.ok ? 'Looking for ' : '⚠ ') + r.text; box.classList.toggle('bad', !r.ok);
  }, 200);
}
const pickedIds = () => (state.settings.searchBibleIds || []).filter(id => state.modules.bibles.some(b => b.id === id));
const vsPickedIds = () => (state.settings.vsBibleIds || []).filter(id => state.modules.bibles.some(b => b.id === id));
function fillVsBibleList() {
  const box = $('#vsBibleList'); if (!box) return;
  const on = new Set(vsPickedIds());
  const q = ($('#vsPickFind') && $('#vsPickFind').value || '').trim().toLowerCase();
  box.innerHTML = state.modules.bibles.map(b => {
    const inf = state.infos.get(b.id);
    const abbr = inf ? inf.abbr : b.abbr, ttl = inf ? inf.title : b.name;
    return `<label data-s="${esc((abbr + ' ' + ttl).toLowerCase())}"${q && !(abbr + ' ' + ttl).toLowerCase().includes(q) ? ' class="hidden"' : ''}><input type="checkbox" value="${esc(b.id)}"${on.has(b.id) ? ' checked' : ''}> <b>${esc(abbr)}</b> <span class="small">${esc(ttl)}</span></label>`;
  }).join('');
  if ($('#vsPickCount')) $('#vsPickCount').textContent = `(${on.size} of ${state.modules.bibles.length})`;
}
function wireVsBibleList() {
  const sel = $('#vsBibles'), pick = $('#vsPick'), list = $('#vsBibleList');
  if (!sel || !pick || !list) return;
  const sync = () => pick.classList.toggle('hidden', sel.value !== 'chosen');
  const setPicked = ids => {
    save({ vsBibleIds: ids });
    sel.value = 'chosen';
    sync();
    saveOpts();
    fillVsBibleList();
    if (srch.vsRefs.length) runVerseSearch();
  };
  list.addEventListener('change', () => setPicked([...list.querySelectorAll('input:checked')].map(i => i.value)));
  if ($('#vspAll')) $('#vspAll').onclick = () => setPicked(state.modules.bibles.map(b => b.id));
  if ($('#vspNone')) $('#vspNone').onclick = () => setPicked([]);
  if ($('#vspOpen')) $('#vspOpen').onclick = () => setPicked(state.settings.openBibles.slice());
  if ($('#vsPickFind')) $('#vsPickFind').oninput = fillVsBibleList;
  sel.addEventListener('change', () => {
    if (sel.value === 'chosen') {
      if (!vsPickedIds().length) save({ vsBibleIds: state.settings.openBibles.slice() });
      pick.open = true;
    }
    sync();
    saveOpts();
    fillVsBibleList();
    if (srch.vsRefs.length) runVerseSearch();
  });
  sync();
}
function fillBibleList() {
  const box = $('#searchBibleList'); if (!box) return;
  const on = new Set(pickedIds()); const q = ($('#searchPickFind').value || '').trim().toLowerCase();
  box.innerHTML = state.modules.bibles.map(b => { const inf = state.infos.get(b.id); const abbr = inf ? inf.abbr : b.abbr, ttl = inf ? inf.title : b.name; return `<label data-s="${esc((abbr + ' ' + ttl).toLowerCase())}"${q && !(abbr + ' ' + ttl).toLowerCase().includes(q) ? ' class="hidden"' : ''}><input type="checkbox" value="${esc(b.id)}"${on.has(b.id) ? ' checked' : ''}> <b>${esc(abbr)}</b> <span class="small">${esc(ttl)}</span></label>`; }).join('');
  $('#searchPickCount').textContent = `(${on.size} of ${state.modules.bibles.length})`;
}
function wireBibleList() {
  const setPicked = ids => { save({ searchBibleIds: ids }); $('#searchBibles').value = 'chosen'; $('#searchPick').classList.remove('hidden'); saveOpts(); fillBibleList(); explainSoon(); };
  $('#searchBibleList').addEventListener('change', () => setPicked([...document.querySelectorAll('#searchBibleList input:checked')].map(i => i.value)));
  $('#spAll').onclick = () => setPicked(state.modules.bibles.map(b => b.id));
  $('#spNone').onclick = () => setPicked([]);
  $('#spOpen').onclick = () => setPicked(state.settings.openBibles.slice());
  $('#searchPickFind').oninput = fillBibleList;
  $('#searchBibles').addEventListener('change', () => { if ($('#searchBibles').value === 'chosen') { if (!pickedIds().length) save({ searchBibleIds: state.settings.openBibles.slice() }); $('#searchPick').open = true; } fillBibleList(); });
}
function bibleIds(o) {
  const open = state.settings.openBibles;
  if (o.bibles === 'chosen') return pickedIds();
  if (o.bibles === 'first') return open.slice(0, 1);
  if (o.bibles === 'all') return state.modules.bibles.map(b => b.id);
  return open;
}

async function run(q, only) {
  if (q != null) $('#searchInput').value = q;
  q = $('#searchInput').value.trim(); if (!q) return;
  if (only) { setMode('word'); setTarget('bibles'); }
  const o = saveOpts();

  const ud = TimotheosStudy.study.ud;
  ud.searchHistory = [q, ...(ud.searchHistory || []).filter(x => x !== q)].slice(0, 50);
  api.setUserData('searchHistory', ud.searchHistory);

  const runBibles = srch.target === 'bibles' || srch.target === 'all';
  const runBooks = srch.target === 'books' || srch.target === 'all';

  const tasks = [];
  if (runBibles) {
    tasks.push((async () => {
      const ids = only ? [only] : bibleIds(o);
      if (!ids.length) { $('#searchStatus').textContent = 'Tick at least one Bible to search in.'; $('#searchPick').open = true; return; }
      $('#searchStatus').textContent = 'Searching Bibles…'; $('#searchResults').innerHTML = ''; $('#searchTabs').classList.add('hidden');
      try {
        const r = await api.search(ids, q, Object.assign(engineOpts(o), { limit: 3000 }));
        srch.last = r; srch.filterBook = null; srch.filterText = '';
        if ($('#searchResultFilter')) $('#searchResultFilter').value = '';
        $('#searchStatus').innerHTML = `<b>${r.total}</b> ${r.total === 1 ? 'verse' : 'verses'} in ${ids.length} Bible${ids.length === 1 ? '' : 's'}${r.total > r.results.length ? ` (first ${r.results.length} listed)` : ''} · ${(r.ms / 1000).toFixed(2)} s<div class="small">${esc(r.explanation)}</div>`;
        $('#searchTabs').classList.toggle('hidden', !r.total);
        if ($('#searchFilterRow')) $('#searchFilterRow').classList.toggle('hidden', !r.total);
        renderResults(); renderBooks(); renderStats(); showPart('res');
      } catch (err) { $('#searchStatus').innerHTML = `<span class="bad">${esc(err.message)}</span>`; }
    })());
  }
  if (runBooks && window.TimotheosBookSearch && TimotheosBookSearch.run) {
    tasks.push(TimotheosBookSearch.run(q));
  }
  await Promise.all(tasks);
}

function visible() {
  const r = srch.last; if (!r) return [];
  let list = srch.filterBook ? r.results.filter(x => `${x.id}|${x.b}` === srch.filterBook) : r.results;
  if (srch.filterText) list = list.filter(x => x.text.toLowerCase().includes(srch.filterText) || x.ref.toLowerCase().includes(srch.filterText));
  return list;
}
function marked(text, marks) {
  let out = '', p = 0;
  for (const [s, e] of marks || []) { if (s < p) continue; out += esc(text.slice(p, s)) + '<mark>' + esc(text.slice(s, e)) + '</mark>'; p = e; }
  return out + esc(text.slice(p));
}

function renderResults() {
  if (!srch.last) return;
  const multi = new Set(srch.last.results.map(x => x.id)).size > 1;
  const list = visible();
  $('#searchResults').innerHTML = (srch.filterBook ? `<li class="filter">Showing filtered book (${list.length} hits) · <a data-fb="${esc(srch.filterBook)}">show all</a></li>` : '')
    + list.map((x, i) => `<li data-i="${i}"><div class="sr-top"><span class="r">${esc(x.ref)}</span>${multi ? `<span class="m">${esc(x.abbr)}</span>` : ''}${x.other ? `<span class="m"> near ${esc(x.other)}</span>` : ''}<span class="grow"></span><button type="button" class="ctx-btn" data-ctx="1" title="Peek at surrounding verses (±1)">±1</button></div><div class="sr-txt">${marked(x.text, x.marks)}</div></li>`).join('');
  const f = $('#searchResults .filter a');
  if (f) f.onclick = e => { e.stopPropagation(); srch.filterBook = null; renderResults(); };
}
function renderBooks() {
  const r = srch.last; const max = Math.max(1, ...r.books.map(b => b.n)); const multi = new Set(r.books.map(b => b.id)).size > 1;
  $('#searchBooks').innerHTML = `<table class="bookbars">${r.books.map(b => `<tr data-fb="${esc(b.id + '|' + b.b)}" title="Show only ${esc(b.name)}"><td>${esc(b.name)}${multi ? ` <span class="m">${esc((state.infos.get(b.id) || {}).abbr || '')}</span>` : ''}</td><td class="n">${b.n}</td><td class="pc">${Math.round(100 * b.n / r.total)}%</td><td class="barc"><span style="width:${Math.max(2, Math.round(100 * b.n / max))}%"></span></td></tr>`).join('')}</table>`;
}
function renderStats() {
  const r = srch.last; let html = '';
  if (r.stats.length) {
    const groups = {};
    for (const s of r.stats) (groups[s.code || s.what] = groups[s.code || s.what] || []).push(s);
    html += '<div class="paneHead">How the tagged words are rendered</div>' + Object.entries(groups).map(([code, list]) => `<div class="stg"><b>${esc(code)}</b> ${list.slice(0, 40).map(s => `<span class="chip st">${esc(s.text)} <span class="m">${s.n}</span></span>`).join(' ')}</div>`).join('');
  }
  if (r.words.length) html += '<div class="paneHead">Word forms found</div><div class="stg">' + r.words.slice(0, 120).map(s => `<span class="chip st">${esc(s.text)} <span class="m">${s.n}</span></span>`).join(' ') + '</div>';
  $('#searchStats').innerHTML = html || '<p class="small">No statistics for this search.</p>';
}
function showPart(p) {
  document.querySelectorAll('#searchTabs button[data-st]').forEach(b => b.classList.toggle('active', b.dataset.st === p));
  $('#searchResults').classList.toggle('hidden', p !== 'res');
  $('#searchBooks').classList.toggle('hidden', p !== 'books');
  $('#searchStats').classList.toggle('hidden', p !== 'stats');
}
function historyMenu(e) {
  e.stopPropagation();
  const h = (TimotheosStudy.study.ud.searchHistory || []).slice(0, 25);
  const m = $('#ctxMenu');
  m.innerHTML = '<div class="mh">Earlier searches</div>' + (h.map(q => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('') || '<div class="small" style="padding:4px 10px">none yet</div>');
  m.classList.remove('hidden');
  if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, e.target, () => m.classList.add('hidden'));
  const r = e.target.getBoundingClientRect(); m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px'; m.style.top = (r.bottom + 4) + 'px';
  m.onclick = ev => { const b = ev.target.closest('button[data-q]'); if (b) { m.classList.add('hidden'); run(b.dataset.q); } };
}
function onOpen(focus, optsIn = {}) {
  fillScopes($('#searchScope').value || opts().scope);
  if (optsIn.mode) setMode(optsIn.mode);
  if (optsIn.target) setTarget(optsIn.target);
  if (focus) {
    const el = srch.mode === 'verse' ? $('#vsInput') : $('#searchInput');
    if (el) el.focus();
  }
}
/** "Find …" from elsewhere (context menu, popups) */
function find(q, bibleId) { openTab('search'); setMode('word'); setTarget('bibles'); run(q, bibleId); }

window.TimotheosSearch = { init, run, find, onOpen, fillBibleList: () => { fillBibleList(); fillVsBibleList(); }, setMode, setTarget, runVerseSearch };

/* Horizontal overflow » menu for Search panel button rows (no horizontal scrollbar under buttons) */
function initSearchRowOverflow() {
  const host = document.getElementById('tab-search');
  if (!host || host._hovfWired) return;
  host._hovfWired = true;
  const DBL_ARROW = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7l5 5-5 5"/><path d="M13 7l5 5-5 5"/></svg>';
  const closeMenus = () => document.querySelectorAll('.hovf-menu').forEach(m => m.remove());
  const getBars = () => [
    document.getElementById('srchModeSeg'),
    document.getElementById('searchTabs'),
    document.querySelector('#vsForm > .row.tight'),
  ].filter(Boolean);

  function openMenu(bar, arrow, hiddenBtns) {
    const prev = document.querySelector('.hovf-menu');
    closeMenus();
    if (prev && prev.dataset.for === bar.id) return;
    if (!hiddenBtns.length) return;
    const m = document.createElement('div');
    m.className = 'hovf-menu menu';
    m.setAttribute('role', 'menu');
    m.dataset.for = bar.id || '';
    hiddenBtns.forEach(orig => {
      const it = document.createElement('button');
      it.type = 'button';
      it.setAttribute('role', 'menuitem');
      it.textContent = (orig.textContent || orig.title || '').trim();
      if (orig.classList.contains('active') || orig.classList.contains('on')) it.style.fontWeight = '700';
      it.onclick = e => { e.stopPropagation(); closeMenus(); orig.click(); requestAnimationFrame(() => fitBar(bar)); };
      m.appendChild(it);
    });
    document.body.appendChild(m);
    const r = arrow.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 6)) + 'px';
    m.style.top = Math.max(6, Math.min(r.bottom + 4, window.innerHeight - m.offsetHeight - 6)) + 'px';
    if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, arrow, closeMenus);
  }

  function fitBar(bar) {
    if (!bar || !bar.isConnected || bar.classList.contains('hidden') || !bar.clientWidth) return;
    let arrow = bar.querySelector(':scope > .hovf-btn');
    const btns = [...bar.querySelectorAll('button:not(.hovf-btn)')].filter(b => {
      const p = b.parentElement;
      if (p && p !== bar && p.classList.contains('hidden')) return false;
      return !b.classList.contains('hidden');
    });
    btns.forEach(b => b.classList.remove('hovf-hid'));
    if (arrow) arrow.classList.add('hidden');
    if (bar.scrollWidth <= bar.clientWidth + 1) return;
    if (!arrow) {
      arrow = document.createElement('button');
      arrow.type = 'button';
      arrow.className = 'hovf-btn';
      arrow.title = 'More options';
      arrow.setAttribute('aria-label', 'More options');
      arrow.innerHTML = DBL_ARROW;
      arrow.addEventListener('click', e => {
        e.stopPropagation();
        const hid = [...bar.querySelectorAll('button.hovf-hid')];
        openMenu(bar, arrow, hid);
      });
      bar.appendChild(arrow);
    }
    arrow.classList.remove('hidden');
    for (let i = btns.length - 1; i >= 1; i--) {
      btns[i].classList.add('hovf-hid');
      if (bar.scrollWidth <= bar.clientWidth + 1) break;
    }
  }

  let raf = 0;
  const fitAll = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { raf = 0; getBars().forEach(fitBar); });
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(fitAll).observe(host);
  new MutationObserver(fitAll).observe(host, { attributes: true, subtree: true, attributeFilter: ['class'] });
  document.addEventListener('click', e => { if (!e.target.closest('.hovf-menu, .hovf-btn')) closeMenus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
  fitAll();
}
