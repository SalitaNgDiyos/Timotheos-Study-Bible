/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* global api, state, $, esc, go, openTab, save, setShow, renderChapter, selectVerse, step, stepBook, historyGo, font,
   TWRender, EMPTY_MOD, refName, TimotheosModules, TimotheosOptions, effShow, activeText, ownSwitchKeys, toggleOwnSwitch, refreshModules */
// Study tools: View options & quick keys, history keys, bookmarks 0–9,
// verse lists (with .vsls.twm export), user highlighting, personal verse notes (with .cmt.twm export),
// Copy Verses dialog, compare differences, paragraph mode, Bible tree, reading plans (with .rdp.twm export).

const study = { ud: null, timers: {}, textCache: new Map(), treeSig: '', seg: 'lists', typed: '', typedTimer: null, typedChapter: false };
const HL_STYLES = [['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'], ['pink', 'Pink'], ['orange', 'Orange'], ['purple', 'Purple'], ['teal', 'Teal'], ['red', 'Red'], ['gray', 'Grey'], ['ul', 'Underline'], ['bold', 'Bold']];
/** underline and bold sit on top of a colour highlight; colours replace each other */
const isDeco = s => s === 'bold' || (typeof s === 'string' && s.startsWith('ul'));
const vkey = (b, c, v) => `${b}.${c}.${v}`;
const parseKey = k => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(k)) || []; return { b: +m[1], c: +m[2], v: +m[3] }; };
/* a note on one word (0.6.141): "b.c.v~start-end~Bible" (start-end: the word's place in the verse text of that Bible) */
const wordKey = (b, c, v, s0, e0, bid) => `${b}.${c}.${v}~${s0}-${e0}~${encodeURIComponent(bid).replace(/\./g, '%2E')}`;
const isWordKey = k => String(k).includes('~');
const orderOf = b => { const i = state.nav.findIndex(x => x.id === b); return i < 0 ? 1000 + b : i; };

async function init() {
  study.ud = await api.userData();
  const show = state.settings.show;
  for (const [k, d] of [['highlights', true], ['notes', true]]) if (show[k] === undefined) show[k] = d;
  document.querySelectorAll('[data-show]').forEach(cb => { cb.checked = !!show[cb.dataset.show]; });
  wireViewMenu(); wireKeys(); wireContextMenu(); wireStudyTab();
}
function saveUD(key, now) {
  clearTimeout(study.timers[key]);
  const f = () => api.setUserData(key, study.ud[key]).catch(e => console.error(e));
  if (now) f(); else study.timers[key] = setTimeout(f, 250);
}

/* ======================================================================= View menu */
function wireViewMenu() {
  const menu = $('#viewMenu');
  $('#viewBtn').onclick = e => {
    e.stopPropagation();
    const openNow = menu.classList.contains('hidden');
    menu.classList.toggle('hidden');
    if (openNow && window.wireMenuHoverClose) window.wireMenuHoverClose(menu, $('#viewBtn'), () => menu.classList.add('hidden'));
  };
  document.addEventListener('click', e => {
    const isTouch = document.documentElement.classList.contains('sk') || document.documentElement.classList.contains('mobile');
    if (!isTouch) return;
    if (!e.target.closest('#viewMenu, #viewBtn')) menu.classList.add('hidden');
    if (!e.target.closest('#ctxMenu')) hideCtx();
  });
  $('#fontUp').onclick = () => font(1); $('#fontDown').onclick = () => font(-1);
  $('#printBtn').onclick = () => { menu.classList.add('hidden'); window.print(); };
  $('#copyBtn').onclick = () => copyDialog();
}
function setLayout(l) {
  save({ layout: l }); document.querySelectorAll('input[name="layout"]').forEach(r => { r.checked = r.value === l; });
  if (window.TimotheosDock) TimotheosDock.arrangeBible(l);
  renderChapter();
}

/* ======================================================================= [E2] keyboard shortcuts */
const TOGGLE_MAP = [
  ['toggleStrongs', 'strongs'], ['toggleMorph', 'morph'], ['toggleLemma', 'lemma'],
  ['toggleFootnotes', 'footnotes'], ['toggleHeadings', 'headings'], ['toggleWoj', 'woj'],
  ['toggleAdded', 'added'], ['toggleXrefs', 'xrefs'], ['toggleParagraph', 'paragraph'],
  ['toggleHighlights', 'highlights'], ['toggleNotes', 'notes'],
];
function typing(e) { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t.classList && t.classList.contains('rec'))); }
function comboOf(e) {
  const k = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return (e.ctrlKey ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey && !(e.key.length === 1 && !e.ctrlKey && !e.altKey) ? 'shift+' : '') + k;
}
function wireKeys() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { hideCtx(); $('#viewMenu').classList.add('hidden'); $('#popup').classList.add('hidden'); return; }
    if (!$('#modal').classList.contains('hidden')) return;
    if (!$('#optionsDlg').classList.contains('hidden') || !$('#propsDlg').classList.contains('hidden')) return;
    if (e.ctrlKey && !e.altKey && (e.key === '=' || e.key === '+')) { e.preventDefault(); return font(1); }
    if (e.ctrlKey && !e.altKey && e.key === '-') { e.preventDefault(); return font(-1); }
    if (typing(e)) return;
    const k = e.key; const digit = /^Digit(\d)$/.exec(e.code); const d = digit ? +digit[1] : null;
    if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); return historyGo(-1); }
    if (e.altKey && k === 'ArrowRight') { e.preventDefault(); return historyGo(1); }
    if (!e.altKey && !e.ctrlKey && k === 'Backspace') { e.preventDefault(); return historyGo(-1); }
    if (e.ctrlKey && k === 'ArrowLeft') { e.preventDefault(); return stepBook(-1); }
    if (e.ctrlKey && k === 'ArrowRight') { e.preventDefault(); return stepBook(1); }
    if (!e.ctrlKey && !e.altKey && k === 'ArrowLeft') { e.preventDefault(); return step(-1); }
    if (!e.ctrlKey && !e.altKey && k === 'ArrowRight') { e.preventDefault(); return step(1); }
    if (!e.ctrlKey && !e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); return moveVerse(k === 'ArrowUp' ? -1 : 1); }
    if (e.ctrlKey && e.shiftKey && d != null) { e.preventDefault(); return setBookmark(d); }
    if (e.ctrlKey && !e.shiftKey && d != null) { e.preventDefault(); return gotoBookmark(d); }
    if (e.ctrlKey && k.toLowerCase() === 'p') { e.preventDefault(); return window.print(); }
    if (e.ctrlKey && k.toLowerCase() === 'c' && !String(window.getSelection())) { e.preventDefault(); return quickCopy(); }
    if (!e.ctrlKey && !e.altKey && !e.metaKey && d != null) { e.preventDefault(); return typeNumber(d, e.shiftKey); }

    // [E2] Check customizable shortcuts
    const sc = window.TimotheosOptions && TimotheosOptions.shortcuts ? TimotheosOptions.shortcuts() : {};
    const cb = comboOf(e);
    if (sc.addVerseList && sc.addVerseList.toLowerCase() === cb) { e.preventDefault(); return addToList([{ ...state.ref }]); }
    if (sc.layoutCols && sc.layoutCols.toLowerCase() === cb) { e.preventDefault(); return setLayout('cols'); }
    if (sc.layoutRows && sc.layoutRows.toLowerCase() === cb) { e.preventDefault(); return setLayout('rows'); }
    if (sc.columnsMode && sc.columnsMode.toLowerCase() === cb) { e.preventDefault(); return setShow('columns', !effShow('columns')); }
    for (const [scId, showKey] of TOGGLE_MAP) {
      if (sc[scId] && sc[scId].toLowerCase() === cb) {
        e.preventDefault();
        return setShow(showKey, !effShow(showKey));
      }
    }
    // a Bible's own one-letter switch (e.g. V for variants)
    if (!e.ctrlKey && !e.altKey && !e.metaKey && /^[a-z]$/i.test(k) && window.ownSwitchKeys) {
      const n = ownSwitchKeys().find(x => x.toLowerCase() === k.toLowerCase());
      if (n) { e.preventDefault(); return toggleOwnSwitch(n); }
    }
  });
}
function moveVerse(d) {
  const vs = [...new Set([...activeText().querySelectorAll('[data-v]')].map(x => +x.dataset.v))].sort((a, b) => a - b);
  const i = vs.indexOf(state.ref.v);
  if (i + d < 0) return step(-1);
  if (i + d >= vs.length) return step(1);
  selectVerse(vs[i + d]);
}
function typeNumber(d, chapter) {
  if (study.typedChapter !== chapter) study.typed = '';
  study.typedChapter = chapter; study.typed += String(d);
  clearTimeout(study.typedTimer);
  flash(`${chapter ? 'Chapter' : 'Verse'} ${study.typed}`);
  study.typedTimer = setTimeout(() => {
    const n = +study.typed; study.typed = '';
    if (chapter) go({ b: state.ref.b, c: n, v: 1 }); else if (!selectVerse(n)) flash(`No verse ${n}`);
  }, 650);
}
function flash(msg) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 1400);
}

/* ======================================================================= after each render */
function afterRender(p) {
  if (state.settings.show.highlights) applyHighlights(p);
  showNotes(p);   // verse notes in the first Bible of the view, word notes in the Bible they were made in
}

const SKIP_SEL = 'sup, .xrs, .heading, .unote, .rabbr, .noteicon, .vnum, .cm, .diffpct, .dropcap';
function coreNodes(el) {
  const els = Array.isArray(el) ? el : [el];
  const out = [];
  for (const host of els) {
    if (!host) continue;
    const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && n.parentElement.closest(SKIP_SEL) && host.contains(n.parentElement.closest(SKIP_SEL))) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let n; while ((n = w.nextNode())) out.push(n);
  }
  return out;
}
function cellFor(root, v, col) { return root.querySelector(`[data-v="${v}"][data-col="${col}"]`) || root.querySelector(`tr[data-v="${v}"] [data-col="${col}"]`); }
function cellsFor(root, v, col) {
  const list = [...root.querySelectorAll(`.pv[data-v="${v}"][data-col="${col}"]`)];
  if (list.length) return list;
  const one = cellFor(root, v, col);
  return one ? [one] : [];
}

/* ======================================================================= highlighting */
function applyHighlights(p) {
  const hl = (study.ud.highlights || {})[p.id]; if (!hl) return;
  for (const k in hl) {
    const r = parseKey(k); if (r.b !== p.b || r.c !== p.c) continue;
    const els = cellsFor(p.root, r.v, p.col); if (!els.length) continue;
    for (const m of hl[k]) wrapRange(els, m.s, m.e, m.style);
  }
}
function wrapRange(el, s, e, style) {
  let pos = 0;
  for (const n of coreNodes(el)) {
    const len = n.length, a = Math.max(s, pos), z = Math.min(e, pos + len);
    if (a < z) {
      const r = document.createRange(); r.setStart(n, a - pos); r.setEnd(n, z - pos);
      const mk = document.createElement('mark'); mk.className = 'hl hl-' + style;
      try { r.surroundContents(mk); } catch (err) { /* crosses an element boundary: skip this piece */ }
    }
    pos += len;
    if (pos >= e) break;
  }
}
function selectionTarget(fallbackEl) {
  const sel = window.getSelection();
  if (sel && sel.rangeCount && String(sel).trim()) {
    const range = sel.getRangeAt(0);
    const startEl = (range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer).closest('[data-col]');
    if (startEl && startEl.closest && startEl.closest('.bv')) {
      const col = +startEl.dataset.col;
      const vEl = startEl.closest('[data-v]');
      const v = vEl ? +vEl.dataset.v : 0;
      const scope = startEl.closest('.bvtext') || document;
      const nodes = coreNodes(v ? cellsFor(scope, v, col) : startEl);
      let pos = 0, s = null, e = null;
      for (const n of nodes) {
        if (range.intersectsNode(n)) {
          const from = n === range.startContainer ? range.startOffset : 0;
          const to = n === range.endContainer ? range.endOffset : n.length;
          if (s === null) s = pos + from; e = pos + to;
        }
        pos += n.length;
      }
      if (s !== null && e > s) return { col, v, s, e, partial: true };
    }
  }
  if (fallbackEl) {
    const col = +fallbackEl.dataset.col;
    const v = +fallbackEl.closest('[data-v]').dataset.v;
    const scope = fallbackEl.closest('.bvtext') || document;
    const len = coreNodes(cellsFor(scope, v, col)).reduce((a, n) => a + n.length, 0);
    return { col, v, s: 0, e: len, partial: false };
  }
  return null;
}
function highlight(t, style) {
  const id = t.bid || state.settings.openBibles[t.col]; if (!id) return;
  const hl = study.ud.highlights[id] || (study.ud.highlights[id] = {});
  const sec = t.bid ? null : panes()[t.col]; const [rb, rc] = t.bid ? [t.b, t.c] : sec && sec.dataset.ref ? sec.dataset.ref.split('.').map(Number) : [state.ref.b, state.ref.c];
  const k = vkey(rb, rc, t.v);
  let list = (hl[k] || []).filter(m => m.e <= t.s || m.s >= t.e || (style !== null && m.style !== style && isDeco(m.style) !== isDeco(style)));
  if (style) list.push({ s: t.s, e: t.e, style });
  list.sort((a, b) => a.s - b.s);
  if (list.length) hl[k] = list; else delete hl[k];
  saveUD('highlights');
  window.getSelection().removeAllRanges();
  if (!state.settings.show.highlights && style) setShow('highlights', true); else renderChapter();
  if (window.TimotheosParallel) TimotheosParallel.render(false);
}
/** a verse cell of the Parallel Bibles panel: the selected part of it, or the whole verse */
function cellTarget(cell, info) {
  const sel = window.getSelection(); const nodes = coreNodes(cell);
  if (sel && sel.rangeCount && String(sel).trim()) {
    const range = sel.getRangeAt(0); let pos = 0, s = null, e = null;
    if (cell.contains(range.startContainer)) for (const n of nodes) {
      if (range.intersectsNode(n)) { const from = n === range.startContainer ? range.startOffset : 0; const to = n === range.endContainer ? range.endOffset : n.length; if (s === null) s = pos + from; e = pos + to; }
      pos += n.length;
    }
    if (s !== null && e > s) return Object.assign({ s, e, partial: true }, info);
  }
  return Object.assign({ s: 0, e: nodes.reduce((a, n) => a + n.length, 0), partial: false }, info);
}
/** the saved highlights of one verse of one Bible, painted into an element (the Parallel Bibles panel) */
function paintHighlights(el, id, b, c, v) {
  const list = ((study.ud.highlights || {})[id] || {})[vkey(b, c, v)]; if (!list) return;
  for (const m of list) wrapRange(el, m.s, m.e, m.style);
}

/* ======================================================================= compare differences */
function words(t) { return (t.match(/\S+/g) || []).map(w => ({ w, k: w.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '') })); }
function lcsMarks(a, b) {
  const n = a.length, m = b.length; const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i].k === b[j].k ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ia = new Set(), ib = new Set(); let i = 0, j = 0;
  while (i < n && j < m) { if (a[i].k === b[j].k) { ia.add(i); ib.add(j); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return { ia, ib, common: L[0][0] };
}
function markDifferences() {
  const secs = [...panes()].filter(s => s.dataset.linked === '1');
  if (secs.length < 2) return;
  const layout = state.settings.layout === 'rows' ? 'rows' : 'cols';
  const seen = new Set();
  for (const pv of secs[0].querySelectorAll('.pv[data-v]')) {
    const v = pv.dataset.v;
    if (seen.has(v)) continue;
    seen.add(v);
    const groups = secs.map(s => [...s.querySelectorAll(`.pv[data-v="${v}"]`)]).filter(g => g.length);
    if (groups.length < 2) continue;
    const texts = groups.map(g => coreNodes(g).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim());
    const base = words(texts[0]);
    const baseMarks = new Set();
    groups.forEach((grp, i) => {
      if (i === 0) return;
      const other = words(texts[i]); const { ia, ib, common } = lcsMarks(base, other);
      if (groups.length === 2) base.forEach((x, k) => { if (!ia.has(k)) baseMarks.add(k); });
      const pct = Math.round(100 * (1 - (2 * common) / Math.max(1, base.length + other.length)));
      rebuild(grp[0], other, ib, layout === 'rows' ? pct : null, null, grp.slice(1));
    });
    rebuild(groups[0][0], base, null, null, baseMarks, groups[0].slice(1));
  }
  function rebuild(el, ws, keep, pct, marks, extra) {
    const abbr = el.querySelector('.rabbr'); const num = el.querySelector('sup.vnum, .dropcap');
    const html = ws.map((x, k) => ((keep && !keep.has(k)) || (marks && marks.has(k))) ? `<mark class="dif">${esc(x.w)}</mark>` : esc(x.w)).join(' ');
    el.innerHTML = (num ? num.outerHTML : '') + (abbr ? abbr.outerHTML + ' ' : '') + html + (pct != null ? ` <span class="diffpct" title="share of words that differ from ${esc((state.infos.get(state.settings.openBibles[0]) || {}).abbr || 'the first Bible')}">${pct}%</span>` : '');
    el.title = 'Differences are shown on plain text (Strong\'s numbers and formatting are hidden while “Mark differences” is on)';
    if (extra) for (const x of extra) x.innerHTML = '';
  }
}

/* ======================================================================= notes */
function showNotes(p) {
  // only the mark ✎ is in the text (0.6.141): a click on it shows the whole note in a popup; "My notes" in Show hides the marks
  if (state.settings.show.notes === false) return;
  const notes = study.ud.notes || {}; const { b, c, root } = p;
  const titleOf = n => { const sb = noteSubs(n); return 'My note' + (n.topic ? ': ' + n.topic + (sb.length ? ' › ' + sb.join(', ') : '') : sb.length ? ': ' + sb.join(', ') : '') + ' (click to read)'; };
  for (const k in notes) {
    const r = parseKey(k); if (r.b !== b || r.c !== c) continue;
    const n = notes[k];
    if (isWordKey(k)) {
      if (!n || n.wbid !== p.id) continue;
      const m = /~(\d+)-(\d+)~/.exec(k); if (!m) continue;
      const els = cellsFor(root, r.v, p.col); if (!els.length) continue;
      const marks = wrapWord(els, +m[1], +m[2]); const last = marks[marks.length - 1];
      if (last) last.insertAdjacentHTML('afterend', `<span class="noteicon wnoteicon" data-note="${esc(k)}" title="${esc(titleOf(n))}">✎</span>`);
      continue;
    }
    if (!p.notes) continue;
    const pvs = root.querySelectorAll(`.pv[data-v="${r.v}"]`);
    const pv = pvs.length ? pvs[pvs.length - 1] : null;
    if (!pv) continue;
    verseEnd(pv, `<span class="noteicon" data-note="${esc(k)}" title="${esc(titleOf(n))}">✎</span>`);
  }
}
/** the word of a word note gets a dotted line under it; the pieces are returned */
function wrapWord(el, s0, e0) {
  let pos = 0; const out = [];
  for (const n of coreNodes(el)) {
    const len = n.length, a = Math.max(s0, pos), z = Math.min(e0, pos + len);
    if (a < z) { const rg = document.createRange(); rg.setStart(n, a - pos); rg.setEnd(n, z - pos); const sp = document.createElement('span'); sp.className = 'wnoted'; try { rg.surroundContents(sp); out.push(sp); } catch (err) { /* crosses an element */ } }
    pos += len; if (pos >= e0) break;
  }
  return out;
}
/** the word under a point of the screen in a Bible view: its verse and its place in the verse text of that Bible */
function wordAtPoint(x, y) {
  let rg = null; try { rg = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null; } catch (e) { rg = null; }
  if (!rg && document.caretPositionFromPoint) { const cp = document.caretPositionFromPoint(x, y); if (cp) { rg = document.createRange(); rg.setStart(cp.offsetNode, cp.offset); } }
  if (!rg || rg.startContainer.nodeType !== 3) return null;
  const node = rg.startContainer, cell = node.parentElement && node.parentElement.closest('[data-col]'); if (!cell || !cell.closest('.bv')) return null;
  const vEl = cell.closest('[data-v]'); if (!vEl) return null;
  const col = +cell.dataset.col, v = +vEl.dataset.v, scope = cell.closest('.bvtext') || document, sec = cell.closest('.bv');
  const nodes = coreNodes(cellsFor(scope, v, col)); let pos = 0, base = -1;
  for (const n of nodes) { if (n === node) { base = pos; break; } pos += n.length; }
  if (base < 0) return null;
  const t = node.textContent, isW = ch => /[\p{L}\p{N}'’\-]/u.test(ch); let a = rg.startOffset, z = rg.startOffset;
  if (a >= t.length || !isW(t[a])) { if (a > 0 && isW(t[a - 1])) a = z = a - 1; else return null; }
  while (a > 0 && isW(t[a - 1])) a--; while (z < t.length && isW(t[z])) z++;
  const word = t.slice(a, z).replace(/^['’\-]+|['’\-]+$/g, ''); if (!word) return null;
  const [rb, rc] = sec && sec.dataset.ref ? sec.dataset.ref.split('.').map(Number) : [state.ref.b, state.ref.c];
  const bid = (views()[+sec.dataset.i] || {}).bible || state.settings.openBibles[col];
  return { b: rb, c: rc, v, s: base + a, e: base + z, word, bid };
}
/** a note on the word under a point (from the verse menu on the computer, or the phone's long press) */
function noteOnWordAt(x, y) {
  const w = wordAtPoint(x, y); if (!w) { flash('No word there to put a note on.'); return; }
  const k = wordKey(w.b, w.c, w.v, w.s, w.e, w.bid);
  editNote(k, study.ud.notes[k] ? null : { topic: '', subs: [''], html: '', word: w.word, wbid: w.bid, cite: null });
}
/** the whole note, in a popup near its mark (on the phone a sheet): Edit opens the note window */
function notePopup(k, el) {
  const n = study.ud.notes[k]; if (!n) return editNote(k);
  const r = parseKey(k), sb = noteSubs(n);
  const head = n.word ? `My note on “${esc(n.word)}” · ${esc(refName(r))}` : `My note on ${esc(refName(r))}`;
  const cite = n.cite && (n.cite.text || n.cite.ref) ? `<div class="npcite"><div class="small">${esc(n.cite.ref || '')}${n.cite.bid ? ' (' + esc(bibleLabel(n.cite.bid)) + ')' : ''}</div><div>${esc(n.cite.text || '')}</div></div>` : '';
  const html = `<div class="notepop"><div class="nph">${head}</div>${n.topic ? `<div class="npt"><b>${esc(n.topic)}</b>${sb.length ? ` <span class="small">› ${esc(sb.join(' · '))}</span>` : ''}</div>` : sb.length ? `<div class="npt">${esc(sb.join(' · '))}</div>` : ''}${cite}<div class="npx">${n.html || ''}</div><div class="npb"><button type="button" class="pill" data-noteedit="${esc(k)}">Edit</button></div></div>`;
  if (document.documentElement.classList.contains('sk') && window.PUI && PUI.sheet) { PUI.sheet(html, { title: 'My note' }); return; }
  if (window.showPopupHtml) window.showPopupHtml(el, html, { fit: true }); else editNote(k);
}
/* My Topical Verses page: an entry saved before it had a Verse section shows the verse from the Bible being read */
let citeFillQ = false;
new MutationObserver(ms => {
  if (citeFillQ) return;
  let relevant = false;
  for (const m of ms) {
    for (const n of m.addedNodes) {
      if (n.nodeType === 1 && ((n.matches && n.matches('.nbcite[data-cite]')) || (n.querySelector && n.querySelector('.nbcite[data-cite]:not([data-done])')))) {
        relevant = true; break;
      }
    }
    if (relevant) break;
  }
  if (!relevant) return;
  citeFillQ = true;
  requestAnimationFrame(async () => {
    citeFillQ = false;
    for (const el of document.querySelectorAll('.nbcite[data-cite]:not([data-done])')) {
      el.dataset.done = '1'; const r = parseKey(el.dataset.cite), bid = activeBibleId(); if (!bid || !r.b) continue;
      const tx = await citeText(bid, r); if (!tx) continue; el.textContent = tx;
      const a = el.previousElementSibling && el.previousElementSibling.querySelector('a.link'); if (a && !/\)$/.test(a.textContent)) a.textContent = `${a.textContent} (${bibleLabel(bid)})`;
    }
  });
}).observe(document.body, { childList: true, subtree: true });
document.addEventListener('click', e => { const b = e.target.closest('[data-noteedit]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const k = b.dataset.noteedit; if (window.PUI && PUI.closeSheet) try { PUI.closeSheet(); } catch (x) { /* */ } const pp = document.getElementById('popup'); if (pp) pp.classList.add('hidden'); editNote(k); }, true);
/* A note has three levels: Topic (a short name, level 1), up to four Subtopics (level 2) and the Explanation (what was learned
   from the verse, level 3). Verses added with "Add to My Topical Verses" (their own store, lib/notebook.js) make up that dictionary; the topics and subtopics used in any
   note are offered again in every other note, so the notebook grows over time. */
let NS = 'notes';   // the store the note window works on: 'notes' (My Study) or 'topical' (My Topical Verses)
const topicNorm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** the subtopics of a note; the "statement" of 0.6.51 / 0.6.52 notes counts as the first one */
/* a subtopic can sit inside another one, as deep as you like: it is kept as a path, "Grace › Free gift" (Free gift inside Grace) */
const SUBSEP = ' › ';
const pathParts = p => String(p || '').split('›').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
const tidyPath = p => pathParts(p).join(SUBSEP);
const noteSubs = n => { const raw = Array.isArray(n && n.subs) && n.subs.length ? n.subs : (n && n.stmt ? [n.stmt] : []); const seen = new Set(), o = []; for (const x of raw) { const t = tidyPath(x); if (t && !seen.has(topicNorm(t))) { seen.add(topicNorm(t)); o.push(t); } } return o.slice(0, 4); };
/** every topic used so far, with how many notes it has, alphabetical */
function noteTopics(st = NS) {
  const by = new Map();
  for (const n of Object.values(study.ud[st] || {})) {
    const t = String((n && n.topic) || '').replace(/\s+/g, ' ').trim(); if (!t) continue;
    const k = topicNorm(t), x = by.get(k);
    if (!x) by.set(k, { topic: t, n: 1, t: n.t || 0 }); else { x.n++; if ((n.t || 0) > x.t) { x.t = n.t || 0; x.topic = t; } }
  }
  return [...by.values()].sort((a, z) => topicNorm(a.topic).localeCompare(topicNorm(z.topic)));
}
/** the subtopics already used under a topic, most used first: [{ sub, n }] (but not the note being edited) */
function topicSubs(topic, exceptKey, st = NS) {
  const tk = topicNorm(topic), by = new Map(); if (!tk) return [];
  for (const [k, n] of Object.entries(study.ud[st] || {})) {
    if (k === exceptKey || !n || topicNorm(n.topic) !== tk) continue;
    for (const sub of noteSubs(n)) { const sk = topicNorm(sub), x = by.get(sk); if (x) { x.n++; if ((n.t || 0) >= x.t) { x.t = n.t || 0; x.sub = sub; } } else by.set(sk, { sub, n: 1, t: n.t || 0 }); }
  }
  return [...by.values()].sort((a, z) => z.n - a.n || topicNorm(a.sub).localeCompare(topicNorm(z.sub)));
}
/** every subtopic path under a topic, with the ones that only hold other subtopics, in outline order */
function topicPaths(topic, exceptKey, st = NS) {
  const by = new Map();
  for (const x of topicSubs(topic, exceptKey, st)) { const P = pathParts(x.sub); for (let i = 1; i <= P.length; i++) { const p = P.slice(0, i).join(SUBSEP); if (!by.has(topicNorm(p))) by.set(topicNorm(p), p); } }
  return [...by.entries()].sort((a, z) => a[0].localeCompare(z[0])).map(x => x[1]);
}
/** the whole path of a subtopic box: the subtopic it goes inside, then the typed name */
const rowPath = el => { const sel = el.parentNode && el.parentNode.querySelector('.nSubUnder'); return pathParts(el.value).length ? [...pathParts(sel ? sel.value : ''), ...pathParts(el.value)].join(SUBSEP) : ''; };
const cap = t => t ? t.charAt(0).toLocaleUpperCase() + t.slice(1) : t;
/** the text as it will be kept: any characters (0.6.141: no limits), extra spaces taken out; an existing spelling is kept, a new one starts with a capital */
function cleanName(t, known) {
  t = String(t || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(); if (!t) return '';
  const old = (known || []).find(x => topicNorm(x) === topicNorm(t));
  return old || cap(t);
}
const cleanTopic = (t, st = NS) => cleanName(t, noteTopics(st).map(x => x.topic));
const TOPIC_WORDS = 4, TOPIC_LEN = 40, SUB_WORDS = 5, SUB_LEN = 60, MAX_SUBS = 4;
/* the verse a note is about: "Wis 1:13 (AMB)" and its text, kept with the note; it can be changed, and Refresh reads it again */
const activeBibleId = () => ((views()[state.active] || {}).bible) || (state.settings.openBibles || [])[0] || '';
const shortRef = r => { const bk = state.nav.find(x => x.id === r.b) || {}; const a = bk.name || bk.abbr || (window.BOOK_ABBR || {})[r.b] || r.b; /* the full book name (0.6.141) */ return `${a} ${chapLabel(r.b, r.c)}:${r.v}${r.v2 && r.v2 > r.v ? '-' + r.v2 : ''}`; };
/** the text of a citation (one verse, or a range in one chapter: each verse then starts with its number) */
async function citeText(bid, r) {
  const vs = await verseText(bid, r.b, r.c, r.v, r.v2 && r.v2 > r.v ? r.v2 : r.v).catch(() => []);
  if (!vs.length) return '';
  return vs.length === 1 ? vs[0].text : vs.map(x => `${x.v} ${x.text}`).join(' ');
}
/** what a typed citation means: "Wis 1:13", "Wis 1:13-15" (a range stays in one chapter) */
async function parseCite(t) {
  const m = /^(.*?\d+\s*[:.]\s*\d+)\s*[-–]\s*(\d+)\s*$/.exec(String(t || '').trim());
  const r = await api.parseRef(m ? m[1] : String(t || '').trim()).catch(() => null);
  if (!r || !r.b) return null;
  return { b: r.b, c: r.c || 1, v: r.v || 1, ...(m && +m[2] > (r.v || 1) ? { v2: +m[2] } : {}) };
}
const bibleLabel = id => { const i = state.infos.get(id) || (state.modules.bibles || []).find(x => x.id === id) || {}; return i.abbr || i.title || id; };
/** the note window; store 'notes' = a note in My Study, 'topical' = a verse in My Topical Verses (its own list, with topic and subtopics required) */
async function editNote(k, draft, store = 'notes') {
  NS = store;
  try { return await editNoteIn(k, draft, store); } finally { NS = 'notes'; }
}
async function editNoteIn(k, draft, store) {
  const topical = store === 'topical';
  const r = parseKey(k); const was = (study.ud[store] || {})[k] || null;
  const cur = draft || { topic: (was && was.topic) || '', subs: noteSubs(was), html: (was && was.html) || '', cite: was && was.cite ? { ...was.cite } : null };
  if (!cur.cite) { const bid = (was && was.wbid) || activeBibleId(); const cr = { b: r.b, c: r.c, v: r.v }; cur.cite = { ref: shortRef(cr), bid, text: await citeText(bid, cr) }; }
  const wordOf = was ? was.word : (draft && draft.word);
  if (!cur.subs.length) cur.subs = [''];
  const legacy = !topical || !!(was && !was.topic);   // a note in My Study may be saved with or without a topic; a topical verse needs one
  const tops = noteTopics();
  // each subtopic box has a list in front of it: the subtopic it goes inside (or directly under the topic)
  const subBox = (v, i, upOver) => { const P = pathParts(v), leaf = P.pop() || '', up = upOver != null ? upOver : P.join(SUBSEP);
    return `<div class="nsub"><select class="nSubUnder" aria-label="Put this subtopic inside" title="Where this subtopic goes: directly under the topic, or inside another subtopic" data-was="${esc(up)}"><option value="">Under the topic</option>${up ? `<option value="${esc(up)}" selected>Inside: ${esc(up)}</option>` : ''}</select><input class="nSub" autocomplete="off" value="${esc(leaf)}" placeholder="Subtopic${i ? ' ' + (i + 1) : ''}">${i ? '<button type="button" class="nsubx" title="Remove this subtopic" aria-label="Remove this subtopic">×</button>' : ''}</div>`; };
  const html = `<div class="nform">
    ${draft && draft.err ? `<p class="nerr" role="alert">${esc(draft.err)}</p>` : ''}
    <label class="field nlev"><span><b>Topic</b> <span class="small">the main subject, a short name: Love, Faith, Holy Spirit</span></span>
      <input id="nTopic" autocomplete="off" value="${esc(cur.topic)}" placeholder="Topic"></label>
    <datalist id="nTopicList">${tops.map(x => `<option value="${esc(x.topic)}">${x.n} note${x.n === 1 ? '' : 's'}</option>`).join('')}</datalist>
    <datalist id="nSubList"></datalist>
    <div class="nlev"><b>Subtopic</b> <span class="small">what this verse says about the topic, e.g. Faith under Love. The list in front puts it inside another subtopic</span></div>
    <div id="nPrev" class="nprev"></div>
    <div id="nSubs">${cur.subs.map((v, i) => subBox(v, i, i === 0 && draft && draft.under != null ? tidyPath(draft.under) : null)).join('')}</div>
    <div class="nsubadd"><button type="button" id="nAddSub">+ Add a subtopic</button></div>
    <div class="nlev"><b>Verse</b> <span class="small">the verse this note is about; change the reference or the Bible to bring in another, or edit the text</span></div>
    <div class="ncite"><div class="row tight"><input id="nCiteRef" value="${esc(cur.cite.ref)}" autocomplete="off" spellcheck="false" aria-label="Reference, e.g. Wis 1:13 or Wis 1:13-15"><select id="nCiteBible" aria-label="Bible">${(state.modules.bibles || []).map(b => `<option value="${esc(b.id)}"${b.id === cur.cite.bid ? ' selected' : ''}>${esc(b.abbr || b.title || b.id)}</option>`).join('')}</select><button type="button" id="nCiteRefresh" title="Put in the verse again, as it reads now in this Bible">Refresh</button></div>
      <div class="small ncitehead" id="nCiteHead">${esc(cur.cite.ref)} (${esc(bibleLabel(cur.cite.bid))})</div>
      <textarea id="nCiteText" rows="3" aria-label="The verse text">${esc(cur.cite.text || '')}</textarea></div>
    <div class="nlev"><b>Explanation</b> <span class="small">what you learned from this ${wordOf ? 'word' : 'verse'}</span></div>
    <div class="row tight noted"><button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button><button type="button" data-cmd="insertUnorderedList">• List</button></div>
    <div id="noteEd" class="noteed" contenteditable="true">${cur.html}</div>
    <p class="small">${topical ? 'Verses with the same topic are gathered in <b>My Topical Verses</b> (Library → Dictionaries), with their subtopics.' : 'This note stays in <b>My Study</b>. The Topic and Subtopic are optional here; to gather verses by topic in the Library, use <b>Add verse to My Topical Verses</b> in the verse menu.'} Bible references you type (e.g. Rom 5:8) become links.</p></div>`;
  const p = TimotheosModules.modal(topical ? `My topical verse: ${refName(r)}` : wordOf ? `My note on “${esc(wordOf)}” (${refName(r)})` : `My note on ${refName(r)}`, html, [was ? { label: topical ? 'Delete verse' : 'Delete note', value: 'del' } : null, { label: 'Cancel', value: null }, { label: 'Save', value: 'save', primary: true }].filter(Boolean));
  setTimeout(() => {
    document.querySelectorAll('.noted button').forEach(bt => { bt.onmousedown = e => { e.preventDefault(); document.execCommand(bt.dataset.cmd); }; });
    const t = $('#nTopic'), box = $('#nSubs'), add = $('#nAddSub'), prev = $('#nPrev'), dl = $('#nSubList');
    const subs = () => [...box.querySelectorAll('.nSub')];
    const underOf = el => el.parentNode.querySelector('.nSubUnder');
    const fillUnder = () => {   // the places a subtopic can go: under the topic, or inside any subtopic used before or typed in another box
      const known = topicPaths(t.value, k);
      for (const el of subs()) {
        const sel = underOf(el), keep = sel.value || sel.dataset.was || '', mine = topicNorm(rowPath(el));
        const others = subs().filter(x => x !== el).map(rowPath).filter(Boolean);
        const L = [], seen = new Set();
        for (const p of known.concat(others, keep ? [keep] : [])) { const n = topicNorm(p); if (!p || seen.has(n) || (mine && (n === mine || n.startsWith(mine + ' › ')))) continue; seen.add(n); L.push(p); }
        L.sort((a, z) => topicNorm(a).localeCompare(topicNorm(z)));
        sel.innerHTML = `<option value="">Under the topic</option>${L.map(p => `<option value="${esc(p)}"${topicNorm(p) === topicNorm(keep) ? ' selected' : ''}>Inside: ${esc(p)}</option>`).join('')}`;
        sel.dataset.was = sel.value;
      }
    };
    const refresh = () => {   // the subtopics used before under this topic, to pick again
      fillUnder();
      const used = new Set(subs().map(x => topicNorm(rowPath(x)))), all = topicSubs(t.value, k);
      dl.innerHTML = all.map(x => `<option value="${esc(x.sub)}"></option>`).join('');
      const L = all.filter(x => !used.has(topicNorm(x.sub)));
      prev.innerHTML = all.length ? `<span class="small">Earlier under <b>${esc(cleanTopic(t.value))}</b>:</span> ${L.map(x => `<button type="button" class="nchip" data-sub="${esc(x.sub)}" title="${x.n} note${x.n === 1 ? '' : 's'}">${esc(x.sub)} <small>${x.n}</small></button>`).join('') || '<span class="small">all added</span>'}` : '';
      add.hidden = subs().length >= MAX_SUBS;
    };
    const bind = el => { el.oninput = () => { refresh(); }; underOf(el).onchange = () => { underOf(el).dataset.was = underOf(el).value; refresh(); }; const x = el.parentNode.querySelector('.nsubx'); if (x) x.onclick = () => { el.parentNode.remove(); refresh(); }; };
    const addBox = v => { if (subs().length >= MAX_SUBS) return null; const d = document.createElement('div'); d.innerHTML = subBox(v || '', subs().length); box.appendChild(d.firstChild); const el = subs().pop(); bind(el); refresh(); return el; };
    subs().forEach(bind);
    add.onclick = () => { const el = addBox(''); if (el) el.focus(); };
    prev.onclick = e => { const c = e.target.closest('.nchip'); if (!c) return; let el = subs().find(x => !x.value.trim()) || addBox(''); if (!el) return; { const P = pathParts(c.dataset.sub); el.value = P.pop() || ''; underOf(el).dataset.was = P.join(SUBSEP); underOf(el).value = ''; } refresh(); const n = subs().find(x => !x.value.trim()); (n || $('#noteEd')).focus(); };
    t.oninput = () => { refresh(); };
    t.onchange = refresh;
    refresh();
    // suggestions only while the typed text matches a topic (or a subtopic of this topic) already used; a new word gets none
    const sug = document.createElement('div'); sug.className = 'nsug hidden'; sug.setAttribute('role', 'listbox'); $('.nform').appendChild(sug);
    let sugFor = null;
    const hideSug = () => { sug.classList.add('hidden'); sugFor = null; };
    const showSug = (el, all) => {
      const q = topicNorm(el.value); if (!q) return hideSug();
      const L = all.filter(x => topicNorm(x).includes(q) && topicNorm(x) !== q).sort((a, z) => (topicNorm(z).startsWith(q) - topicNorm(a).startsWith(q)) || a.localeCompare(z)).slice(0, 8);
      if (!L.length) return hideSug();
      sugFor = el; sug.innerHTML = L.map(x => `<button type="button" data-v="${esc(x)}">${esc(x)}</button>`).join('');
      const fr = $('.nform').getBoundingClientRect(), r2 = el.getBoundingClientRect();
      sug.style.left = (r2.left - fr.left) + 'px'; sug.style.top = (r2.bottom - fr.top + 2) + 'px'; sug.style.width = r2.width + 'px'; sug.classList.remove('hidden');
    };
    sug.addEventListener('mousedown', e => e.preventDefault());
    sug.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b || !sugFor) return; const el = sugFor; el.value = b.dataset.v; hideSug(); el.dispatchEvent(new Event('input')); refresh(); });
    const sugTopic = () => showSug(t, tops.map(x => x.topic));
    const sugSub = el => { const up = topicNorm(underOf(el).value); showSug(el, [...new Set(topicPaths(t.value, k).map(pathParts).filter(P => topicNorm(P.slice(0, -1).join(SUBSEP)) === up).map(P => P[P.length - 1]))]); };   // names already used in the same place
    t.addEventListener('input', sugTopic); t.addEventListener('blur', () => setTimeout(hideSug, 150));
    box.addEventListener('input', e => { if (e.target.classList.contains('nSub')) sugSub(e.target); });
    box.addEventListener('focusout', () => setTimeout(hideSug, 150));
    // the Verse section: a new reference or Bible brings in its text; Refresh reads it again
    const cRef = $('#nCiteRef'), cBib = $('#nCiteBible'), cTxt = $('#nCiteText'), cHead = $('#nCiteHead');
    const loadCite = async () => {
      const cr = await parseCite(cRef.value); if (!cr) { cHead.textContent = 'Not a reference this Bible knows: ' + cRef.value; return; }
      cRef.value = shortRef(cr); cHead.textContent = `${shortRef(cr)} (${bibleLabel(cBib.value)})`;
      const tx = await citeText(cBib.value, cr); cTxt.value = tx || ''; if (!tx) cHead.textContent += ' · this Bible has no text here';
    };
    if (cRef) { cRef.onchange = loadCite; cRef.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); loadCite(); } }; cBib.onchange = loadCite; $('#nCiteRefresh').onclick = loadCite; }
    const first = draft && draft.focus ? $(draft.focus) : !cur.topic ? t : !cur.subs.some(x => x) ? subs()[0] : $('#noteEd');
    if (first) { first.focus(); if (first.id === 'noteEd') { const s = window.getSelection(); s.selectAllChildren(first); s.collapseToEnd(); } }
  }, 40);
  const res = await p;
  if (res === 'del') delete study.ud[store][k];
  else if (res === 'save') {
    const ed = $('#noteEd'); const clean = sanitizeNote(ed ? ed.innerHTML : '');
    const topic = cleanTopic(($('#nTopic') || {}).value);
    const known = topicPaths(topic, k), seen = new Set(), subs = [];
    for (const el of document.querySelectorAll('#nSubs .nSub')) {
      const up = tidyPath(el.parentNode.querySelector('.nSubUnder').value), P = pathParts(el.value);   // a name typed with "›" goes deeper by itself
      if (!P.length) continue;
      const full = [...pathParts(up), ...P].map((x, i, A) => { const pre = A.slice(0, i).join(SUBSEP); const same = known.concat(subs).flatMap(q => { const Q = pathParts(q); return topicNorm(Q.slice(0, i).join(SUBSEP)) === topicNorm(pre) && Q[i] ? [Q[i]] : []; }); return cleanName(x, same); }).join(SUBSEP);
      if (!seen.has(topicNorm(full))) { seen.add(topicNorm(full)); subs.push(full); }
    }
    const body = !!clean.replace(/<[^>]*>|&nbsp;|\s/g, '');
    const cbid = ($('#nCiteBible') || {}).value || '', cref = (($('#nCiteRef') || {}).value || '').trim();
    const cite = { ref: cref, bid: cbid, babbr: bibleLabel(cbid), text: (($('#nCiteText') || {}).value || '').trim(), r: (await parseCite(cref)) || undefined };
    const wordBits = was && was.word ? { word: was.word, wbid: was.wbid } : draft && draft.word ? { word: draft.word, wbid: draft.wbid } : {};
    const again = (err, focus) => editNote(k, { topic: ($('#nTopic') || {}).value || '', subs: [...document.querySelectorAll('#nSubs .nSub')].map(rowPath), html: clean, cite, ...wordBits, err, focus }, store);
    if (!topic && !subs.length && !body) delete study.ud[store][k];                       // all empty: nothing kept
    else if (!topic && !legacy) return again('Give the note a topic: the main subject, such as Love or Faith.', '#nTopic');
    else if (topical && topic && !subs.length) return again('Add a subtopic: what this verse says about the topic.', '#nSubs .nSub');
    else study.ud[store] = Object.assign(study.ud[store] || {}, { [k]: Object.assign({ html: clean, t: Date.now(), cite }, wordBits, topic ? { topic, subs, stmt: subs[0] } : subs.length ? { subs, stmt: subs[0] } : {}) });
  } else return;
  saveUD(store, true); renderChapter(); if (!topical && study.seg === 'notes') renderStudy();
  if (topical && window.TimotheosModules && TimotheosModules.refreshNotebook) TimotheosModules.refreshNotebook();
}
function sanitizeNote(h) {
  const t = document.createElement('template'); t.innerHTML = h;
  t.content.querySelectorAll('*').forEach(n => { if (!/^(B|I|U|EM|STRONG|BR|DIV|P|UL|OL|LI|SPAN|A)$/.test(n.tagName)) n.replaceWith(...n.childNodes); else for (const a of [...n.attributes]) if (!(n.tagName === 'A' && a.name === 'data-href') && a.name !== 'class') n.removeAttribute(a.name); });
  const w = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT); const texts = []; let n; while ((n = w.nextNode())) if (!n.parentElement || !n.parentElement.closest('a')) texts.push(n);
  const RE = /\b((?:[1-4]\s?)?[A-Z][a-z]{1,12}\.?)\s(\d{1,3}):(\d{1,3})(?:[-–](\d{1,3}))?/g;
  for (const tn of texts) {
    if (!RE.test(tn.textContent)) continue; RE.lastIndex = 0;
    const span = document.createElement('span');
    span.innerHTML = esc(tn.textContent).replace(RE, (m, bk, c, v, v2) => { const id = bookIdOf(bk); return id ? `<a class="link" data-href="tw://bible.*?id=${id}.${c}.${v}${v2 ? '-' + id + '.' + c + '.' + v2 : ''}">${m}</a>` : m; });
    tn.replaceWith(...span.childNodes);
  }
  return t.innerHTML;
}
function bookIdOf(name) {
  const n = name.replace(/\.$/, '').toLowerCase().replace(/\s/g, '');
  for (const bk of state.nav) if (bk.name.toLowerCase().replace(/\s/g, '') === n || (bk.abbrs || [bk.abbr]).some(a => a.toLowerCase().replace(/\s/g, '') === n)) return bk.id;
  for (const id in (window.BOOK_ABBR || {})) if (window.BOOK_ABBR[id].toLowerCase() === n) return +id;
  return null;
}

/* ======================================================================= My Topical Verses: add from the Bible view, edit on its own page */
/** the topics with the subtopics inside them, as they are used in the notes: Map(topicKey -> { name, path: '', kids: Map(subKey -> { name, path, kids }) }) */
function learnTree() {
  const tops = new Map();
  for (const n of Object.values(study.ud.topical || {})) {
    const t = String((n && n.topic) || '').replace(/\s+/g, ' ').trim(); if (!t) continue;
    const k = topicNorm(t); let g = tops.get(k); if (!g) tops.set(k, g = { name: t, path: '', kids: new Map(), t: 0 });
    if ((n.t || 0) >= g.t) { g.t = n.t || 0; g.name = t; }
    for (const sub of noteSubs(n)) {
      let node = g; const P = pathParts(sub);
      P.forEach((nm, i) => { const nk = topicNorm(nm); if (!node.kids.has(nk)) node.kids.set(nk, { name: nm, path: P.slice(0, i + 1).join(SUBSEP), kids: new Map() }); node = node.kids.get(nk); });
    }
  }
  return tops;
}
const byName = m => [...m.values()].sort((a, z) => topicNorm(a.name).localeCompare(topicNorm(z.name)));
/** the sub-menu of "Add verse to My Topical Verses": every topic opens a list with "Add here", its subtopics (each the same again) and "Add subtopic…" */
function learnMenu(scope) {
  const att = (t, p) => `data-w="${scope}" data-t="${esc(t)}" data-p="${esc(p)}"`;
  const node = (nd, topic) => `<div class="msw"><button type="button" class="msub" data-a="mlnone"><span>${esc(nd.name)}</span><span class="car">›</span></button><div class="mflyout">`
    + `<button type="button" data-a="mlpick" ${att(topic, nd.path)}>Add here</button>`
    + byName(nd.kids).map(c => node(c, topic)).join('')
    + `<button type="button" data-a="mlsub" ${att(topic, nd.path)}>Add subtopic…</button></div></div>`;
  return byName(learnTree()).map(g => node(g, g.name)).join('') + `<button type="button" data-a="mlnew" ${att('', '')}>New topic…</button>`;
}
/** the note window for a pick in that menu (kind: mlpick / mlsub / mlnew); scope '' = the verse, 'w' = the word under the pointer */
async function learnAdd(kind, topic, path, k, cite) {
  const was = (study.ud.topical || {})[k] || null;
  const same = was && topicNorm(was.topic) === topicNorm(topic);
  const draft = { topic: kind === 'mlnew' ? '' : topic, subs: [''], html: was ? was.html : '', cite: was && was.cite ? { ...was.cite } : null };
  if (kind === 'mlpick' && path) { draft.subs = [...new Set([...(same ? noteSubs(was) : []), path])].slice(0, 4); draft.focus = '#noteEd'; }
  else if (kind === 'mlpick') { draft.subs = same ? noteSubs(was) : ['']; if (!draft.subs.length) draft.subs = ['']; draft.focus = '#nSubs .nSub'; }
  else if (kind === 'mlsub') { draft.under = path; draft.subs = ['']; draft.focus = '#nSubs .nSub'; }
  else draft.focus = '#nTopic';
  if (cite) draft.cite = { ...cite };   // the verses of Copy verses: the whole range is the verse of this entry
  await editNote(k, draft, 'topical');
}
/** every note under a topic (path '') or under a subtopic path */
function notesUnder(topic, path) {
  const tk = topicNorm(topic), pk = topicNorm(path), out = [];
  for (const [k, n] of Object.entries(study.ud.topical || {})) {
    if (!n || topicNorm(n.topic) !== tk) continue;
    if (!pk || noteSubs(n).some(x => { const xn = topicNorm(x); return xn === pk || xn.startsWith(pk + ' › '); })) out.push(k);
  }
  return out;
}
async function askName(title, label, value) {
  const res = await TimotheosModules.modal(title, `<label class="field"><span>${esc(label)}</span><input id="rnInput" value="${esc(value)}" autocomplete="off" maxlength="60"></label>`, [{ label: 'Cancel', value: null }, { label: 'Rename', value: 'ok', primary: true }]);
  if (res !== 'ok') return null;
  return (($('#rnInput') || {}).value || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();   // read after the window closed: the box is still in the page
}
/** rename a topic (path '') or a subtopic; a name already used in that place merges the two. Returns { n, merged } or null */
function renameLearning(topic, path, name) {
  const keys = notesUnder(topic, path); if (!keys.length || !name) return null;
  let merged = false;
  if (!path) {
    const other = noteTopics('topical').find(x => topicNorm(x.topic) === topicNorm(name) && topicNorm(x.topic) !== topicNorm(topic));
    const nm = other ? other.topic : (topicNorm(name) === topicNorm(topic) ? name : cap(name)); merged = !!other;
    for (const k of keys) study.ud.topical[k].topic = nm;
    return { n: keys.length, merged, topic: nm, path: '' };
  }
  const P = pathParts(path), parent = P.slice(0, -1).join(SUBSEP);
  const sib = topicPaths(topic, undefined, 'topical').map(pathParts).find(Q => Q.length === P.length && topicNorm(Q.slice(0, -1).join(SUBSEP)) === topicNorm(parent) && topicNorm(Q[Q.length - 1]) === topicNorm(name) && topicNorm(Q[Q.length - 1]) !== topicNorm(P[P.length - 1]));
  const leaf = sib ? sib[sib.length - 1] : (topicNorm(name) === topicNorm(P[P.length - 1]) ? name : cap(name)); merged = !!sib;
  const full = [...P.slice(0, -1), leaf].join(SUBSEP), pk = topicNorm(path);
  for (const k of keys) {
    const n = study.ud.topical[k], seen = new Set(), out = [];
    for (const x of noteSubs(n)) {
      const xn = topicNorm(x); let y = x;
      if (xn === pk) y = full; else if (xn.startsWith(pk + ' › ')) y = full + SUBSEP + pathParts(x).slice(P.length).join(SUBSEP);
      const yn = topicNorm(y); if (!seen.has(yn)) { seen.add(yn); out.push(y); }
    }
    n.subs = out; n.stmt = out[0];
  }
  return { n: keys.length, merged, topic, path: full };
}
async function deleteLearning(k) {
  const n = study.ud.topical[k]; if (!n) return false;
  const ok = await TimotheosModules.modal('Delete this verse?', `<p>The verse <b>${esc(refName(parseKey(k)))}</b>${n.word ? ` (“${esc(n.word)}”)` : ''} will be removed from My Topical Verses. This cannot be undone.</p>`, [{ label: 'Cancel', value: null }, { label: 'Delete', value: 'del', primary: true }]);
  if (ok !== 'del') return false;
  delete study.ud.topical[k]; saveUD('topical', true);
  return true;
}
/** the buttons on a My Topical Verses page (Library): edit, delete, rename */
async function learningAction(el) {
  const a = el.dataset.nb;
  if (a === 'edit') { await editNote(el.dataset.nk, undefined, 'topical'); return; }
  if (a === 'del') { if (await deleteLearning(el.dataset.nk)) TimotheosModules.refreshNotebook(); return; }
  if (a === 'rename') {
    const topic = el.dataset.t, path = el.dataset.p || '', cur = path ? pathParts(path).pop() : topic;
    const name = await askName(path ? 'Rename subtopic' : 'Rename topic', path ? `New name for the subtopic “${cur}” (in ${topic}). A name already used in the same place merges them.` : `New name for the topic “${cur}”. A name already used merges the two topics.`, cur);
    if (!name || name === cur) return;
    const r = renameLearning(topic, path, name); if (!r) return;
    saveUD('topical', true);
    flash(`${r.n} verse${r.n === 1 ? '' : 's'} renamed${r.merged ? ' and merged with the existing name' : ''}`);
    TimotheosModules.refreshNotebook({ topic: r.topic, path: r.path });
  }
}

/** an icon button: the name is the tooltip (and what a screen reader says); a long press shows it on a touch screen */
const ib = (name, label, attrs = '', cls = '', size = 18) => `<button type="button" class="ib${cls ? ' ' + cls : ''}" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${TimotheosIcons.icon(name, size)}</button>`;
(function wireLongPressNames() {
  let timer = 0, shown = false;
  document.addEventListener('pointerdown', e => {
    const b = e.pointerType === 'touch' && e.target.closest && e.target.closest('button.ib'); if (!b) return;
    shown = false; clearTimeout(timer); timer = setTimeout(() => { shown = true; flash(b.getAttribute('aria-label') || b.title); }, 450);
  }, true);
  for (const t of ['pointerup', 'pointercancel', 'pointermove']) document.addEventListener(t, () => clearTimeout(timer), true);
  document.addEventListener('click', e => { if (shown) { shown = false; e.preventDefault(); e.stopPropagation(); } }, true);   // the long press only shows the name
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('button.ib')) e.preventDefault(); }, true);
})();

/* ======================================================================= bookmarks */
const slot = d => (d === 0 ? 9 : d - 1);
function setBookmark(d) { study.ud.bookmarks[slot(d)] = { ...state.ref }; saveUD('bookmarks', true); flash(`Bookmark ${d}: ${refName(state.ref)}`); if (study.seg === 'marks') renderStudy(); if (window.TimotheosNav) TimotheosNav.syncAll(); }
function gotoBookmark(d) { const r = study.ud.bookmarks[slot(d)]; if (r) go(r); else { const mob = document.documentElement.classList.contains('mobile') || document.documentElement.classList.contains('sk'); flash(mob ? `Bookmark ${d} is empty` : `Bookmark ${d} is empty – set it with Ctrl+Shift+${d}`); } }

/* ======================================================================= verse lists */
function curList() { const ud = study.ud; if (!ud.lists[ud.currentList]) { ud.currentList = Object.keys(ud.lists)[0] || 'My verses'; ud.lists[ud.currentList] = ud.lists[ud.currentList] || []; } return ud.lists[ud.currentList]; }
function addToList(refs, targetName) {
  const ud = study.ud;
  let name = targetName;
  if (name && ud.lists) {
    if (!ud.lists[name]) ud.lists[name] = [];
  } else {
    curList();
    name = ud.currentList;
  }
  const list = ud.lists[name]; let n = 0;
  for (const r of refs) if (!list.some(x => x.b === r.b && x.c === r.c && x.v === r.v && (x.v2 || x.v) === (r.v2 || r.v))) { list.push({ b: r.b, c: r.c, v: r.v, v2: r.v2 && r.v2 > r.v ? r.v2 : undefined }); n++; }
  saveUD('lists', true); flash(`${n} verse${n === 1 ? '' : 's'} added to “${name}”`);
  if (study.seg === 'lists' && !$('#tab-study').classList.contains('hidden')) renderStudy();
}

async function verseText(id, b, c, v1, v2 = v1) {
  const key = `${id}|${b}.${c}`;
  if (!study.textCache.has(key)) {
    study.textCache.set(key, api.chapter([id], b, c).then(d => {
      const inf = state.infos.get(id) || EMPTY_MOD; const show = { strongs: false, morph: false, footnotes: false, headings: false, woj: true, added: true };
      const m = new Map();
      for (const r of d.rows) if (r.cells[0] != null) { const h = TWRender.render(r.cells[0], inf, show, { fn: { n: 0 }, b }); m.set(r.v, { html: h.replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, ''), text: h.replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '').replace(/<br>/g, ' ').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() }); }
      return m;
    }));
    if (study.textCache.size > 300) study.textCache.delete(study.textCache.keys().next().value);
  }
  const m = await study.textCache.get(key); const out = [];
  for (let v = v1; v <= v2; v++) if (m.has(v)) out.push({ v, ...m.get(v) });
  return out;
}

async function textAny(r) {
  for (const id of state.settings.openBibles) { const vs = await verseText(id, r.b, r.c, r.v, r.v2 || r.v); if (vs.length) return { id, vs }; }
  return { id: null, vs: [] };
}

/* ======================================================================= Copy Verses dialog */
const COPY_PRESETS = [
  { id: 'para', label: 'Text, then reference', header: '', chapter: '', verse: '%T', sep: ' ', footer: ' (%r %t)' },
  { id: 'num', label: 'Reference heading, numbered verses', header: '%r (%t)%n', chapter: '', verse: '%v %T', sep: '%n', footer: '' },
  { id: 'inline', label: 'Reference before each verse', header: '', chapter: '', verse: '%b %c:%v %T', sep: '%n', footer: '' },
  { id: 'chapters', label: 'Chapter headings, numbered verses', header: '%r (%t)%n', chapter: '%n%b %c%n', verse: '%v %T', sep: ' ', footer: '' },
  { id: 'refs', label: 'Reference only', header: '%r', chapter: '', verse: '', sep: '', footer: '', refsOnly: true },
];
function copyFormat() { return Object.assign({ preset: 'para', shortNames: false, textOnly: false, bible: null, noRefSingle: false }, COPY_PRESETS[0], study.ud.copy || {}); }
function rangeLabel(from, to, short) {
  const nm = b => { const bk = state.nav.find(x => x.id === b) || { name: String(b), abbr: String(b) }; return short ? bk.abbr : bk.name; };
  if (from.b !== to.b) return `${nm(from.b)} ${from.c}:${from.v}–${nm(to.b)} ${to.c}:${to.v}`;
  if (from.c === to.c) return `${nm(from.b)} ${from.c}:${from.v}${to.v > from.v ? '–' + to.v : ''}`;
  return `${nm(from.b)} ${from.c}:${from.v}–${to.c}:${to.v}`;
}

function verseCount(b, c, id) {
  const one = i => { const inf = state.infos.get(i); return inf && inf.books && inf.books[b] ? inf.books[b][c - 1] || 0 : 0; };
  return (id && one(id)) || Math.max(0, ...state.settings.openBibles.map(one));
}
function navIndex(b) { return state.nav.findIndex(x => x.id === b); }
function cmpRef(a, z) { const ia = navIndex(a.b), iz = navIndex(z.b); return ia !== iz ? ia - iz : a.c !== z.c ? a.c - z.c : a.v - z.v; }
function stepRef(r, d, id) {
  let i = navIndex(r.b); if (i < 0) return null;
  let bk = state.nav[i]; let { c, v } = r;
  if (d > 0) {
    if (v < verseCount(bk.id, c, id)) return { b: bk.id, c, v: v + 1 };
    let k = bk.chapterList.indexOf(c) + 1;
    if (k >= bk.chapterList.length) { bk = state.nav[i + 1]; if (!bk) return null; k = 0; }
    return { b: bk.id, c: bk.chapterList[k], v: 1 };
  }
  if (v > 1) return { b: bk.id, c, v: v - 1 };
  let k = bk.chapterList.indexOf(c) - 1;
  if (k < 0) { bk = state.nav[i - 1]; if (!bk) return null; k = bk.chapterList.length - 1; }
  const pc = bk.chapterList[k];
  return { b: bk.id, c: pc, v: Math.max(1, verseCount(bk.id, pc, id)) };
}
function chaptersBetween(from, to) {
  const out = []; const i0 = navIndex(from.b), i1 = navIndex(to.b);
  for (let i = i0; i <= i1 && i >= 0; i++) {
    const bk = state.nav[i];
    for (const c of bk.chapterList) {
      if (i === i0 && c < from.c) continue;
      if (i === i1 && c > to.c) break;
      out.push({ b: bk.id, c, v1: i === i0 && c === from.c ? from.v : 1, v2: i === i1 && c === to.c ? to.v : 999 });
    }
  }
  return out;
}
function countVerses(from, to, id) {
  let n = 0;
  for (const ch of chaptersBetween(from, to)) n += Math.max(0, Math.min(ch.v2, verseCount(ch.b, ch.c, id) || ch.v2) - ch.v1 + 1);
  return n;
}

async function buildCopy(from, to, fmt, limit) {
  let id = fmt.forceBible || (fmt.bible && state.settings.openBibles.includes(fmt.bible) ? fmt.bible : state.settings.openBibles[0]);
  if (!(await verseText(id, from.b, from.c, from.v)).length) { const alt = await textAny(from); if (alt.id) id = alt.id; }
  const inf = state.infos.get(id) || { abbr: '' };
  const bname = b => { const bk = state.nav.find(x => x.id === b) || { name: '', abbr: '' }; return fmt.shortNames ? bk.abbr : bk.name; };
  const r = rangeLabel(from, to, fmt.shortNames);
  const single = from.b === to.b && from.c === to.c && from.v === to.v;
  const fill = (tpl, o) => tpl.replace(/%([rtbcvnT])/g, (m, k) => ({ r, t: inf.abbr, b: o.b ? bname(o.b) : bname(from.b), c: o.c, v: o.v, n: '\n', T: o.T })[k] ?? m);
  if (fmt.refsOnly) return { text: r, html: esc(r), count: 1, shown: 1 };
  let text = '', html = '';
  const header = (single && fmt.noRefSingle) ? '' : fill(fmt.header || '', {});
  text += header; html += esc(header).replace(/\n/g, '<br>');
  const chs = chaptersBetween(from, to);
  let first = true, count = 0, shown = 0;
  for (const ch of chs) {
    const vs = await verseText(id, ch.b, ch.c, ch.v1, ch.v2);
    if (fmt.chapter && chs.length > 1) { const t = fill(fmt.chapter, { b: ch.b, c: ch.c }); text += t; if (!limit || shown < limit) html += `<b>${esc(t).replace(/\n/g, '<br>')}</b>`; }
    for (const x of vs) {
      const sep = first ? '' : fill(fmt.sep || '', { b: ch.b, c: ch.c, v: x.v, T: '' });
      // in the rich (HTML) copy the verse number of the separator is raised; plain text cannot raise it
      const sepHtml = first ? '' : esc(fill(fmt.sep || '', { b: ch.b, c: ch.c, v: '\u0002' + x.v + '\u0003', T: '' })).replace(/\n/g, '<br>').replace(/\u0002/g, '<sup>').replace(/\u0003/g, '</sup>');
      first = false;
      text += sep + fill(fmt.verse, { b: ch.b, c: ch.c, v: x.v, T: x.text });
      count++;
      if (limit && shown >= limit) continue;
      shown++;
      const hl = fill(fmt.verse.replace('%T', '\u0001'), { b: ch.b, c: ch.c, v: x.v, T: '' }).split('\u0001');
      // the verse text appears only where the "Each verse" template has %T (an empty template copies no verse)
      html += sepHtml + (fmt.verse && fmt.verse.includes('%T') ? `<span>${hl[0] ? '<b>' + esc(hl[0]) + '</b>' : ''}${x.html}${esc(hl[1] || '')}</span>` : `<span>${esc(fill(fmt.verse || '', { b: ch.b, c: ch.c, v: x.v, T: '' })).replace(/\n/g, '<br>')}</span>`);
    }
  }
  const footer = (single && fmt.noRefSingle) ? '' : fill(fmt.footer || '', {});
  text += footer; html += esc(footer).replace(/\n/g, '<br>');
  return { text, html: `<div style="font-family:Georgia,serif">${html}</div>`, count, shown };
}
async function buildCopyRefs(refs, fmt, limit = 0) {
  let id = fmt.forceBible || (fmt.bible && state.settings.openBibles.includes(fmt.bible) ? fmt.bible : state.settings.openBibles[0]);
  const bname = b => { const bk = state.nav.find(x => x.id === b) || { name: '', abbr: '' }; return fmt.shortNames ? bk.abbr : bk.name; };
  if (fmt.refsOnly) {
    const out = refs.map(x => rangeLabel(x, { b: x.b, c: x.c, v: x.v2 || x.v }, fmt.shortNames)).join('; ');
    return { text: out, html: esc(out), count: refs.length, shown: refs.length };
  }
  let text = '', html = '', count = 0, shown = 0, first = true;
  for (const rf of refs) {
    const vs = await verseText(id, rf.b, rf.c, rf.v, rf.v2 || rf.v);
    for (const x of vs) {
      const refStr = `${bname(rf.b)} ${rf.c}:${x.v}`;
      const sep = first ? '' : '\n';
      const sepHtml = first ? '' : '<br>';
      first = false;
      text += sep + `${refStr} ${x.text}`;
      count++;
      if (limit && shown >= limit) continue;
      shown++;
      html += sepHtml + `<span><b>${esc(refStr)}</b> ${x.html}</span>`;
    }
  }
  return { text, html: `<div style="font-family:Georgia,serif">${html}</div>`, count, shown };
}
async function quickCopy(target, bibleId) {
  const from = target || { ...state.ref }; const to = target ? { ...target, v: target.v2 || target.v } : { ...state.ref };
  const fmt = copyFormat(); if (bibleId) fmt.forceBible = bibleId;   // from the Parallel Bibles panel: that column's Bible
  const out = await buildCopy(from, to, fmt);
  await api.copyText(out.text, fmt.textOnly ? null : out.html);
  flash('Copied ' + rangeLabel(from, to, true));
}
function selectedVerses() {
  const sel = window.getSelection(); if (!sel || !sel.rangeCount || !String(sel).trim()) return null;
  const r = sel.getRangeAt(0); const vs = [...document.querySelectorAll('.bv [data-v]')].filter(el => r.intersectsNode(el)).map(el => +el.dataset.v);
  if (!vs.length) return null;
  return { v1: Math.min(...vs), v2: Math.max(...vs) };
}
/** Copy verses → My Topical Verses: the same choice as the menu of the Bible view (a topic, "Add here", a subtopic, "Add subtopic…", "New topic…"), shown as a list; then the note window, with the copied range as its verse */
function topicPicker() {
  const att = (kind, t, p) => `data-pk="${kind}" data-t="${esc(t)}" data-p="${esc(p)}"`;
  const node = (nd, topic) => `<details class="tpnode"><summary>${esc(nd.name)}</summary><div class="tpin">`
    + `<button type="button" class="tpb" ${att('mlpick', topic, nd.path)}>Add here</button>`
    + byName(nd.kids).map(c => node(c, topic)).join('')
    + `<button type="button" class="tpb" ${att('mlsub', topic, nd.path)}>Add subtopic…</button></div></details>`;
  const tree = byName(learnTree());
  const html = `<p class="small">Choose the topic of My Topical Verses where the copied verses go:</p><div id="tpTree" style="max-height:56vh;overflow:auto">${tree.length ? tree.map(g => node(g, g.name)).join('') : '<p class="small">There is no topic yet: start one with New topic.</p>'}</div>`;
  const p = TimotheosModules.modal('Add to My Topical Verses', html, [{ label: 'Cancel', value: null }, { label: 'New topic…', value: { kind: 'mlnew', t: '', p: '' } }, { label: '', value: 'picked' }]);
  const hid = [...document.querySelectorAll('#modalBtns button')].pop(); if (hid) hid.style.display = 'none';
  let chosen = null;
  const tr = document.getElementById('tpTree');
  if (tr) tr.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (!b) return; chosen = { kind: b.dataset.pk, t: b.dataset.t, p: b.dataset.p }; if (hid) hid.click(); });
  return p.then(v => (v === 'picked' ? chosen : (v && v.kind ? v : null)));
}
async function copyToTopical(from, to, bid, customRefs) {
  const a = customRefs ? customRefs[0] : from, z = customRefs ? customRefs[customRefs.length - 1] : to;
  const r = { b: a.b, c: a.c, v: a.v || 1 };
  let note = '';
  if (customRefs) { if (customRefs.length > 1) note = 'Only the first of the verses is added; add the others one by one.'; }
  else if (z.b === a.b && z.c === a.c) { if (z.v > r.v) r.v2 = z.v; }
  else { const n = verseCount(a.b, a.c, bid) || r.v; if (n > r.v) r.v2 = n; note = 'The verses of the first chapter are added; a note holds one chapter, so add the next chapter again.'; }
  const pick = await topicPicker(); if (!pick) return;
  if (note) flash(note);
  const text = await citeText(bid, r);
  await learnAdd(pick.kind, pick.t, pick.p, vkey(r.b, r.c, r.v), { ref: shortRef(r), bid, text });
}
async function copyDialog(range) {
  let customRefs = (range && Array.isArray(range.refs) && range.refs.length) ? range.refs.slice() : null;
  const firstR = customRefs ? customRefs[0] : range;
  const lastR = customRefs ? customRefs[customRefs.length - 1] : range;
  const sv = firstR && firstR.v ? { v1: firstR.v, v2: (lastR && (lastR.v2 || lastR.v)) || firstR.v } : (range || selectedVerses());
  let from = { b: (firstR && firstR.b) || state.ref.b, c: (firstR && firstR.c) || state.ref.c, v: sv ? sv.v1 : state.ref.v };
  let to = { b: (lastR && lastR.b) || from.b, c: (lastR && lastR.c) || from.c, v: sv ? sv.v2 : state.ref.v };
  const fmt = copyFormat();
  const bibles = state.settings.openBibles.map(id => { const inf = state.infos.get(id) || {}; return `<option value="${esc(id)}">${esc(inf.abbr || id)}${inf.title ? ' – ' + esc(inf.title) : ''}</option>`; }).join('');
  const ic = (n, sz = 15) => TimotheosIcons.icon(n, sz);
  const html = `<div class="cvm" id="cvm">
    <div class="cvmleft">
      <section class="cvstep"><h5>Step 1: select the range of verses you want to copy <span class="grow"></span><span id="cpCount" class="cpcount"></span><button id="cpOne" class="cpx" title="Back to one verse">${ic('close', 13)}</button></h5>
        <div class="cprange">
          <button id="cpFromBtn" class="rbtn" data-end="from" title="Choose the first verse. Mouse wheel or Page Up/Page Down: one verse earlier/later"><span class="rl">From:</span><b id="cpFromLbl"></b>${ic('next', 13)}</button>
          <button id="cpToBtn" class="rbtn" data-end="to" title="Choose the last verse. Mouse wheel or Page Up/Page Down: one verse fewer/more"><span class="rl">To:</span><b id="cpToLbl"></b>${ic('next', 13)}</button>
        </div>
        <p class="small cphint nophone">(use the mouse wheel over the buttons or the Page Up / Page Down keys to add or take away verses quickly; Shift: a chapter at a time)</p>
      </section>
      <section class="cvstep"><h5>Step 2: choose the Bible and how the verses look</h5>
        <div class="grid2"><label>Bible <select id="cpBible">${bibles}</select></label>
        <label>Format <select id="cpPreset">${COPY_PRESETS.map(p => `<option value="${p.id}">${esc(p.label)}</option>`).join('')}<option value="custom">Custom…</option></select></label></div>
        <div class="col cpopts"><label><input type="checkbox" id="cpShort"> Short book names</label><label><input type="checkbox" id="cpText"> Plain text only (no formatting)</label><label><input type="checkbox" id="cpNoRef"> No header/footer for a single verse</label></div>
        <details id="cpCustom"><summary>Templates</summary><div class="grid2">
          <label>Header <input type="text" id="cpHeader"></label><label>Footer <input type="text" id="cpFooter"></label>
          <label>Each verse <input type="text" id="cpVerse"></label><label>Between verses <input type="text" id="cpSep"></label>
          <label>Before each chapter <input type="text" id="cpChapter"></label><span class="small">%r range · %t Bible · %b book · %c chapter · %v verse · %T verse text · %n new line · (between verses %b %c %v mean the verse that follows)</span></div></details>
      </section>
    </div>
    <div id="cvSplit" class="cvsplit" title="Drag up or down to give more room to the settings or to the preview"></div>
    <div class="cvmright"><div class="cphead">Preview <span id="cpPrevNote" class="small"></span></div><div id="cpPreview" class="cpprev"></div></div>
    <div id="vpick" class="vpick hidden"></div>
  </div>`;
  const p = TimotheosModules.modal('Copy verses', html, [{ label: 'Close', value: null }, { label: 'To My Topical Verses…', value: 'topical' }, { label: 'Copy', value: 'copy' }, { label: 'Copy and close', value: 'copyclose', primary: true }], true);
  const box = document.querySelector('#modal .box'); box.classList.add('cvmbox');
  const sz = study.ud.copySize; if (sz && sz.w && !document.documentElement.classList.contains('phone')) { box.style.width = sz.w + 'px'; box.style.height = sz.h + 'px'; }
  const f = { ...fmt };
  const bibleId = () => $('#cpBible').value;
  const ui = () => {
    $('#cpBible').value = f.bible && state.settings.openBibles.includes(f.bible) ? f.bible : state.settings.openBibles[0];
    $('#cpPreset').value = COPY_PRESETS.some(x => x.id === f.preset) ? f.preset : 'custom';
    for (const [id, k] of [['cpHeader', 'header'], ['cpFooter', 'footer'], ['cpVerse', 'verse'], ['cpSep', 'sep'], ['cpChapter', 'chapter']]) $('#' + id).value = (f[k] || '').replace(/\n/g, '%n');
    $('#cpShort').checked = !!f.shortNames; $('#cpText').checked = !!f.textOnly; $('#cpNoRef').checked = !!f.noRefSingle;
  };
  const label = r => refName(r);
  let seq = 0;
  const refresh = async () => {
    for (const [id, k] of [['cpHeader', 'header'], ['cpFooter', 'footer'], ['cpVerse', 'verse'], ['cpSep', 'sep'], ['cpChapter', 'chapter']]) f[k] = $('#' + id).value;
    f.bible = bibleId(); f.shortNames = $('#cpShort').checked; f.textOnly = $('#cpText').checked; f.noRefSingle = $('#cpNoRef').checked;
    $('#cpFromLbl').textContent = label(from); $('#cpToLbl').textContent = label(to);
    const n = customRefs ? customRefs.length : countVerses(from, to, bibleId());
    $('#cpCount').textContent = customRefs ? `(${n} search hit${n === 1 ? '' : 's'})` : `(${n} verse${n === 1 ? '' : 's'})`;
    const my = ++seq;
    const out = customRefs ? await buildCopyRefs(customRefs, f, 300) : await buildCopy(from, to, f, 300);
    if (my !== seq) return;
    $('#cpPreview').innerHTML = f.textOnly ? esc(out.text.length > 60000 ? out.text.slice(0, 60000) + '…' : out.text).replace(/\n/g, '<br>') : out.html;
    $('#cpPrevNote').textContent = out.count > out.shown && !f.textOnly ? `– first ${out.shown} of ${out.count} verses shown; all are copied` : '';
  };
  const chapStep = (r, d, end) => {
    const id = bibleId(); const n = verseCount(r.b, r.c, id) || r.v;
    if (end === 'to') {
      if (d > 0) { if (r.v < n) return { ...r, v: n }; const nx = stepRef(r, 1, id); return nx && { ...nx, v: verseCount(nx.b, nx.c, id) || 1 }; }
      return stepRef({ ...r, v: 1 }, -1, id);
    }
    if (d < 0) { if (r.v > 1) return { ...r, v: 1 }; const pv = stepRef(r, -1, id); return pv && { ...pv, v: 1 }; }
    return stepRef({ ...r, v: n }, 1, id);
  };
  const nudge = (end, d, chapter) => {
    customRefs = null;
    const cur = end === 'from' ? from : to;
    const r = chapter ? chapStep(cur, d, end) : stepRef(cur, d, bibleId());
    if (!r) return;
    if (end === 'from') { from = r; if (cmpRef(from, to) > 0) to = { ...from }; }
    else { to = r; if (cmpRef(to, from) < 0) from = { ...to }; }
    refresh();
  };
  let lastEnd = 'to';
  setTimeout(() => {
    ui(); refresh();
    $('#cpPreset').onchange = () => { const pr = COPY_PRESETS.find(x => x.id === $('#cpPreset').value); if (pr) { Object.assign(f, pr, { preset: pr.id }); ui(); } else { f.preset = 'custom'; f.refsOnly = false; $('#cpCustom').open = true; } refresh(); };
    for (const id of ['cpHeader', 'cpFooter', 'cpVerse', 'cpSep', 'cpChapter']) $('#' + id).oninput = () => { f.preset = 'custom'; f.refsOnly = false; $('#cpPreset').value = 'custom'; refresh(); };
    for (const id of ['cpBible', 'cpShort', 'cpText', 'cpNoRef']) $('#' + id).onchange = refresh;
    $('#cpOne').onclick = () => { customRefs = null; to = { ...from }; refresh(); };
    for (const btn of [$('#cpFromBtn'), $('#cpToBtn')]) {
      const end = btn.dataset.end;
      btn.onclick = () => { lastEnd = end; openPicker(end, btn); };
      btn.onfocus = () => { lastEnd = end; };
      btn.addEventListener('wheel', e => { e.preventDefault(); lastEnd = end; nudge(end, e.deltaY > 0 ? 1 : -1, e.shiftKey); }, { passive: false });
    }
    $('#cvm').addEventListener('keydown', e => {
      if (e.key !== 'PageUp' && e.key !== 'PageDown') return;
      if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || !$('#vpick').classList.contains('hidden')) return;
      e.preventDefault(); const rb = e.target.closest && e.target.closest('.rbtn'); if (rb) lastEnd = rb.dataset.end; nudge(lastEnd, e.key === 'PageDown' ? 1 : -1, e.shiftKey);
    });
    new ResizeObserver(() => { if (box.isConnected && box.classList.contains('cvmbox') && !$('#modal').classList.contains('hidden')) study.copySizeNow = { w: box.offsetWidth, h: box.offsetHeight }; }).observe(box);
    document.querySelectorAll('#modalBtns button').forEach(bt => { if (bt.textContent === 'Copy') bt.onclick = async () => { await refresh(); const out = customRefs ? await buildCopyRefs(customRefs, f) : await buildCopy(from, to, f); await api.copyText(out.text, f.textOnly ? null : out.html); flash(`Copied ${out.count} verse${out.count === 1 ? '' : 's'}`); }; });
    const cs = $('#cvSplit'), cl = document.querySelector('.cvmleft');
    cs.addEventListener('pointerdown', e => {
      e.preventDefault(); try { cs.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
      const y0 = e.clientY, h0 = cl.offsetHeight, tot = () => $('#cvm').clientHeight - 14;
      const move = ev => { cl.style.flex = '0 0 ' + Math.round(Math.max(40, Math.min(tot() - 40, h0 + ev.clientY - y0))) + 'px'; };
      const up = () => { cs.removeEventListener('pointermove', move); cs.removeEventListener('pointerup', up); document.removeEventListener('pointerup', up); };
      cs.addEventListener('pointermove', move); cs.addEventListener('pointerup', up); document.addEventListener('pointerup', up);
    });
    $('#cpToBtn').focus();
  }, 30);

  function openPicker(end, btn) {
    const pk = $('#vpick'); const cur = end === 'from' ? from : to;
    let selB = cur.b, selC = cur.c;
    const grpName = g => ({ OT: 'Old Testament', AP: 'Apocrypha', APX: 'Other books', NT: 'New Testament' }[g] || g);
    const draw = () => {
      const bk = state.nav.find(x => x.id === selB) || state.nav[0];
      let books = '', g = null;
      for (const x of state.nav) { if (x.grp !== g) { g = x.grp; books += `<li class="pg">${esc(grpName(g))}</li>`; } books += `<li data-b="${x.id}" class="${x.id === selB ? 'on' : ''}">${esc(x.name)}</li>`; }
      const chs = bk.chapterList.map(c => `<button data-c="${c}" class="${c === selC ? 'on' : ''}">${c}</button>`).join('');
      const n = verseCount(bk.id, selC, bibleId());
      const vs = Array.from({ length: n }, (_, i) => i + 1).map(v => `<button data-v="${v}" class="${selB === cur.b && selC === cur.c && v === cur.v ? 'on' : ''}">${v}</button>`).join('') || '<span class="small">No verses in the open Bibles.</span>';
      const old = pk.querySelector('.vpbooks'); const st = old ? old.scrollTop : 0;
      pk.innerHTML = `<div class="vph"><b>${end === 'from' ? 'From' : 'To'}:</b> ${esc(bk.name)} ${selC}<span class="grow"></span><input id="vpFind" type="search" placeholder="Find a book…" spellcheck="false"><button class="cpx" id="vpClose" title="Close">${ic('close', 13)}</button></div>
        <div class="vpcols"><div class="vpc"><div class="vpt">Book</div><ul class="vpbooks">${books}</ul></div>
        <div class="vpc"><div class="vpt">Chapter</div><div class="vpgrid">${chs}</div></div>
        <div class="vpc"><div class="vpt">Verse</div><div class="vpgrid">${vs}</div></div></div>`;
      pk.querySelector('.vpbooks').scrollTop = st;
      pk.querySelectorAll('.vpbooks li[data-b]').forEach(li => li.onclick = () => { selB = +li.dataset.b; const b2 = state.nav.find(x => x.id === selB); selC = b2.chapterList[0]; draw(); });
      pk.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { selC = +b.dataset.c; draw(); });
      pk.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
        const r = { b: selB, c: selC, v: +b.dataset.v };
        customRefs = null;
        if (end === 'from') { from = r; if (cmpRef(from, to) > 0) to = { ...from }; } else { to = r; if (cmpRef(to, from) < 0) from = { ...to }; }
        close(); refresh();
      });
      $('#vpClose').onclick = close;
      const fi = $('#vpFind');
      fi.oninput = () => { const q = fi.value.trim().toLowerCase(); pk.querySelectorAll('.vpbooks li[data-b]').forEach(li => li.classList.toggle('hidden', !!q && !li.textContent.toLowerCase().includes(q) && !String((state.nav.find(x => x.id === +li.dataset.b) || {}).abbr || '').toLowerCase().startsWith(q))); };
      fi.onkeydown = e => { if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); const li = pk.querySelector('.vpbooks li[data-b]:not(.hidden)'); if (li) li.click(); } };
    };
    const close = () => { pk.classList.add('hidden'); document.removeEventListener('mousedown', outside, true); btn.focus(); };
    const outside = e => { if (!pk.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); };
    pk.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    draw();
    const bb = btn.getBoundingClientRect(), cb = $('#cvm').getBoundingClientRect();
    pk.style.left = Math.max(0, Math.min(bb.left - cb.left, cb.width - 560)) + 'px'; pk.style.top = (bb.bottom - cb.top + 4) + 'px';
    pk.classList.remove('hidden');
    { const on = pk.querySelector('.vpbooks li.on'); if (on) on.scrollIntoView({ block: 'center' }); }
    document.addEventListener('mousedown', outside, true);
    setTimeout(() => { const fi = $('#vpFind'); if (fi) fi.focus(); }, 20);
  }

  const res = await p;
  box.classList.remove('cvmbox'); box.style.width = ''; box.style.height = '';
  for (const k of ['header', 'footer', 'verse', 'sep', 'chapter']) f[k] = (f[k] || '').replace(/%n/g, '\n');
  study.ud.copy = { preset: f.preset, header: f.header, footer: f.footer, verse: f.verse, sep: f.sep, chapter: f.chapter, shortNames: f.shortNames, textOnly: f.textOnly, noRefSingle: f.noRefSingle, bible: f.bible, refsOnly: !!f.refsOnly };
  saveUD('copy', true);
  if (study.copySizeNow) { study.ud.copySize = study.copySizeNow; saveUD('copySize', true); }
  if (res === 'topical') { await copyToTopical(from, to, f.bible || bibleId(), customRefs); return; }
  if (res === 'copyclose') { const out = customRefs ? await buildCopyRefs(customRefs, study.ud.copy) : await buildCopy(from, to, study.ud.copy); await api.copyText(out.text, f.textOnly ? null : out.html); flash(customRefs ? `Copied ${out.count} verse${out.count === 1 ? '' : 's'}` : `Copied ${rangeLabel(from, to, true)}`); }
}

/* ======================================================================= context menu */
function hideCtx() { $('#ctxMenu').classList.add('hidden'); }
function wireContextMenu() {
  // the Parallel Bibles panel shown as a page on the phone is outside the workbench: it gets the same menu
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('.parpanel') && !e.target.closest('#workbench')) onCtx(e); });
  $('#workbench').addEventListener('contextmenu', e => onCtx(e));
  function onCtx(e) {
    // the Parallel Bibles panel (0.6.126): the same menu, for the Bible and verse right-clicked there
    const par = e.target.closest('.parpanel');
    const pCell = par ? e.target.closest('.pcell[data-bid]') : null;
    const vEl = par ? e.target.closest('[data-pv]') : e.target.closest('[data-v]'); if (!vEl || (par && (!pCell || !+vEl.dataset.pv))) return;
    e.preventDefault();
    const v = par ? +vEl.dataset.pv : +vEl.dataset.v;
    const pRef = par && window.TimotheosParallel ? TimotheosParallel.shownRef() : null;
    const cellEl = par ? null : e.target.closest('[data-col]') || vEl.querySelector('[data-col]') || (vEl.matches('[data-col]') ? vEl : null);
    const col = cellEl ? +cellEl.dataset.col : 0;
    const sv = par ? null : selectedVerses();
    const tgt = par ? cellTarget(pCell, { bid: pCell.dataset.bid, b: pRef.b, c: pRef.c, v }) : selectionTarget(cellEl);
    const sel = TimotheosModules.selectedText(), selWord = sel && !/\s/.test(sel) ? sel.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : '';   // what is selected comes first
    const word = selWord || (TimotheosModules.wordAt(e) || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const copyTxt = sel || word, shortQ = t => t.length > 28 ? t.slice(0, 27) + '…' : t;
    const strongEl = e.target.closest('[data-strong]');
    const tagEl = e.target.closest('[data-strong],[data-morph]'), noteEl = e.target.closest('sup.fn,sup.xref');
    const strongs = strongEl ? strongEl.dataset.strong.split(/\s+/).filter(Boolean) : [];
    const ref = pRef ? { b: pRef.b, c: pRef.c, v } : { b: state.ref.b, c: state.ref.c, v };
    const rangeRef = sv && sv.v2 > sv.v1 ? { ...ref, v: sv.v1, v2: sv.v2 } : ref;
    const label = rangeRef.v2 ? `${refName(ref).replace(/:\d+$/, '')}:${rangeRef.v}–${rangeRef.v2}` : refName(ref);
    const id = par ? pCell.dataset.bid : state.settings.openBibles[col]; const abbr = (state.infos.get(id) || {}).abbr || '';
    const nk = vkey(ref.b, ref.c, v);
    const sc = window.TimotheosOptions && TimotheosOptions.shortcuts ? TimotheosOptions.shortcuts() : {};
    const items = [
      `<div class="mh">${esc(label)} <span class="small">${esc(abbr)}</span></div>`,
      `<button data-a="copy">Copy ${rangeRef.v2 ? 'verses' : 'verse'} <kbd>Ctrl+C</kbd></button>`,
      copyTxt ? `<button data-a="copyword" data-q="${esc(copyTxt)}">Copy “${esc(shortQ(copyTxt))}”</button>` : '',
      `<button data-a="copydlg">Copy verses… <kbd>${esc(sc.copyVerses || 'F9')}</kbd></button>`,
      `<button data-a="list">Add to verse list “${esc(study.ud.currentList)}” <kbd>${esc(sc.addVerseList || 'Ctrl+L')}</kbd></button>`,
      `<div class="mrow"><span>Bookmark</span>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(d => `<button data-a="bm" data-d="${d}" title="${study.ud.bookmarks[slot(d)] ? 'replaces ' + esc(refName(study.ud.bookmarks[slot(d)])) : 'empty'}">${d}</button>`).join('')}</div>`,
      `<div class="mrow"><span>${tgt && tgt.partial ? 'Highlight selection' : 'Highlight verse'}</span>${HL_STYLES.map(([s, n]) => `<button data-a="hl" data-s="${s}" class="sw hl-${s}" title="${n}">${s === 'ul' ? 'U' : s === 'bold' ? 'B' : ''}</button>`).join('')}<button data-a="hl" data-s="" title="Remove highlighting">✕</button></div>`,
      `<button data-a="note">${study.ud.notes[nk] ? 'Edit my note…' : 'Add a note…'}</button>`,
      word && !par ? `<button data-a="wnote">Note on “${esc(shortQ(word))}”…</button>` : '',
      `<div class="msw"><button type="button" class="msub" data-a="mlnone"><span>Add verse to My Topical Verses</span><span class="car">›</span></button><div class="mflyout">${learnMenu('')}</div></div>`,
      `<button data-a="xr">Cross-references</button>`,
      `<button data-a="addxr">Add a cross-reference…</button>`,
      `<button data-a="cmt">Commentaries on this verse</button>`,
      word ? `<button data-a="find" data-b="${esc(id)}" data-q="${esc(word)}">Find “${esc(word)}” in this Bible</button>` : '',
      ...strongs.map(s => `<button data-a="find" data-b="${esc(id)}" data-q="${esc(s)}">Find ${esc(s)} in this Bible</button>`),
      tagEl && !noteEl ? `<button data-a="pin">Look up “${esc(shortQ((tagEl.classList.contains('word') && tagEl.textContent.trim()) || word || (tagEl.dataset.strong || tagEl.dataset.morph || '').split(/\s+/)[0]))}”${strongs.length ? ' <span class="small">' + esc(strongs.join(' ')) + '</span>' : ''}</button>`
        : word ? `<button data-a="look" data-q="${esc(word)}">Look up “${esc(word)}”</button>` : '',
      noteEl ? `<button data-a="pin">Show this ${noteEl.classList.contains('fn') ? 'footnote' : 'cross-reference'} in the Library</button>` : '',
    ];
    const m = $('#ctxMenu'); m.innerHTML = items.join(''); m.classList.remove('hidden'); if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, null, hideCtx);
    const W = window.innerWidth, H = window.innerHeight; const mw = m.offsetWidth, mh = m.offsetHeight;
    const cs = getComputedStyle(document.documentElement);
    const safeT = parseFloat(cs.getPropertyValue('--safe-t')) || 0;
    const safeB = Math.max(parseFloat(cs.getPropertyValue('--safe-b')) || 0, document.documentElement.classList.contains('tw-edge') ? (parseFloat(cs.getPropertyValue('--nav-h')) || 0) : 0);
    m.style.left = Math.max(8, Math.min(e.clientX, W - mw - 8)) + 'px';
    m.style.top = Math.max(safeT + 8, Math.min(e.clientY, H - safeB - mh - 8)) + 'px';
    // a topic opens its own list to the right (or the left when there is no room); the list scrolls when it is long
    const openFly = sw => {
      const f = sw.querySelector(':scope > .mflyout'); if (!f) return; sw.classList.add('on');
      if (document.documentElement.classList.contains('sk')) return;   // on the phone the lists open inside the menu, one under the other
      const r = sw.getBoundingClientRect(), w = f.offsetWidth, h = f.offsetHeight, W2 = window.innerWidth, H2 = window.innerHeight;
      f.style.left = (r.right + w + 4 <= W2 ? r.right - 2 : Math.max(4, r.left - w + 2)) + 'px';
      f.style.top = Math.max(4, Math.min(r.top - 6, H2 - h - 8)) + 'px';
    };
    m.onmouseover = ev => {
      const c = ev.target.closest('.mflyout') || m; let sw = ev.target; while (sw && sw.parentNode !== c) sw = sw.parentNode;
      for (const o of c.children) if (o.classList.contains('msw') && o !== sw) o.classList.remove('on');
      if (sw && sw.classList && sw.classList.contains('msw')) openFly(sw);
    };
    m.onclick = async ev => {
      const bt = ev.target.closest('button'); if (!bt) return;
      if (bt.classList.contains('msub')) {   // on a touch screen a tap opens the list; on the phone a second tap closes it again
        const sw = bt.parentNode;
        if (document.documentElement.classList.contains('sk') && sw.classList.contains('on')) sw.classList.remove('on');
        else { for (const o of sw.parentNode.children) if (o !== sw && o.classList && o.classList.contains('msw')) o.classList.remove('on'); openFly(sw); }
        return;
      }
      hideCtx();
      const a = bt.dataset.a;
      if (a === 'copyword') { await api.copyText(bt.dataset.q, null); flash(`Copied “${shortQ(bt.dataset.q)}”`); return; }
      if (par) {   // the main Bible view goes to this verse when the panel follows it; the panel marks it
        const quiet = ['hl', 'copy', 'copydlg', 'list', 'bm', 'note', 'mlpick', 'mlsub', 'mlnew'].includes(a);   // these work on the verse itself
        if (!quiet && (ref.b !== state.ref.b || ref.c !== state.ref.c)) await go({ ...ref });
        else if (!quiet) selectVerse(v, false);
      } else if (a !== 'hl') selectVerse(v, false);
      const onPhone = document.documentElement.classList.contains('sk') && window.PUI;
      if (a === 'copy') quickCopy(rangeRef, par ? id : null);
      else if (a === 'copydlg') copyDialog(par ? rangeRef : sv);
      else if (a === 'list') addToList([rangeRef]);
      else if (a === 'bm') { study.ud.bookmarks[slot(+bt.dataset.d)] = { ...ref }; saveUD('bookmarks', true); flash(`Bookmark ${bt.dataset.d}: ${refName(ref)}`); }
      else if (a === 'hl') { if (tgt) highlight(tgt, bt.dataset.s || null); }
      else if (a === 'note') editNote(nk);
      else if (a === 'wnote') noteOnWordAt(e.clientX, e.clientY);
      else if (a === 'mlpick' || a === 'mlsub' || a === 'mlnew') {
        learnAdd(a, bt.dataset.t, bt.dataset.p, nk);
      }
      else if (a === 'xr') { if (onPhone && PUI.xrefSheet) PUI.xrefSheet(ref); else TimotheosModules.showAllXrefs(v); }
      else if (a === 'addxr') TimotheosModules.addXref(v);
      else if (a === 'cmt') { if (onPhone && PUI.commentarySheet) PUI.commentarySheet(ref); else openTab('cmt'); }
      else if (a === 'find') { if (onPhone && PUI.search) PUI.search({ q: bt.dataset.q, bible: bt.dataset.b || undefined }); else window.TimotheosSearch.find(bt.dataset.q, bt.dataset.b || undefined); }
      else if (a === 'look') { if (onPhone && PUI.wordSheet) PUI.wordSheet({ word: bt.dataset.q }); else TimotheosModules.lookupWord(bt.dataset.q); }
      else if (a === 'pin') {
        if (onPhone) {
          if (noteEl && PUI.sheet) {
            const html = typeof noteHtml === 'function' ? await noteHtml(noteEl) : esc(noteEl.dataset.note || noteEl.textContent || '');
            PUI.sheet(`<div class="pnote-body">${html || '<p class="phint">Nothing to show.</p>'}</div>`, { title: noteEl.classList.contains('fn') ? 'Footnote' : 'Cross-reference' });
          } else if (tagEl && PUI.wordSheet) {
            const sp = k => (tagEl.dataset[k] || '').split(/\s+/).filter(Boolean);
            PUI.wordSheet({ word: (tagEl.classList.contains('word') ? tagEl.textContent.trim() : '') || word, lemma: tagEl.dataset.lemma, strongs: sp('strong'), morphs: sp('morph') });
          }
        } else window.TimotheosPin(noteEl || tagEl);
      }
    };
  }
  $('#workbench').addEventListener('click', e => { const n = e.target.closest('.unote, .noteicon'); if (n) { e.stopPropagation(); e.preventDefault(); notePopup(n.dataset.note, n); } }, true);
}

/* ======================================================================= Bible tree (sidebar) */
function renderTree() {
  if (window.TimotheosNav) return TimotheosNav.renderEnhancedTree(false);
  const NL = navList(), sig = NL.map(b => b.id + ':' + b.chapterList.length).join(',');
  const box = $('#bibleTree');
  if (sig !== study.treeSig) {
    study.treeSig = sig;
    let html = ''; let grp = null;
    for (const bk of NL) {
      if (bk.grp !== grp) { grp = bk.grp; html += `<div class="tgrp">${esc({ OT: 'Old Testament', AP: 'Apocrypha', APX: 'Other books', NT: 'New Testament' }[grp] || grp)}</div>`; }
      html += `<details data-b="${bk.id}"><summary>${esc(bk.name)}</summary><div class="chgrid">${bk.chapterList.map(c => `<button data-b="${bk.id}" data-c="${c}">${c}</button>`).join('')}</div></details>`;
    }
    box.innerHTML = html;
    box.onclick = e => { const bt = e.target.closest('button[data-c]'); if (bt) go({ b: +bt.dataset.b, c: +bt.dataset.c, v: 1 }); };
  }
  box.querySelectorAll('button.cur').forEach(x => x.classList.remove('cur'));
  const cur = box.querySelector(`button[data-b="${state.ref.b}"][data-c="${state.ref.c}"]`); if (cur) cur.classList.add('cur');
  const d = box.querySelector(`details[data-b="${state.ref.b}"]`); if (d && !d.open && !$('#pane-tree').classList.contains('hidden')) { box.querySelectorAll('details[open]').forEach(x => { x.open = false; }); d.open = true; }
}

/* ======================================================================= My Study tab */
function wireStudyTab() {
  $('#studySeg').onclick = e => { const b = e.target.closest('button[data-s]'); if (b) { study.seg = b.dataset.s; renderStudy(); } };
}
/* ---------------- back up and restore the study data ---------------- */
const countLine = c => `${c.notes} note${c.notes === 1 ? '' : 's'}, ${c.highlights} highlighted verse${c.highlights === 1 ? '' : 's'}, ${c.bookmarks} bookmark${c.bookmarks === 1 ? '' : 's'}, ${c.lists} verse list${c.lists === 1 ? '' : 's'} (${c.listVerses} verse${c.listVerses === 1 ? '' : 's'}), ${c.plans} reading plan${c.plans === 1 ? '' : 's'}`;
const plainErr = e => String((e && e.message) || e).replace(/^Error:\s*/, '');
async function backupStudy() {
  try { const r = await api.studyBackup(); if (r) flash(`Backed up: ${countLine(r.counts)}`); }
  catch (e) { TimotheosModules.modal('Back up my study', `<p>The backup could not be saved.</p><p class="small">${esc(plainErr(e))}</p>`, [{ label: 'OK', value: true, primary: true }]); }
}
async function restoreStudy() {
  let r; try { r = await api.studyRestoreRead(); }
  catch (e) { TimotheosModules.modal('Restore my study', `<p>${esc(plainErr(e))}</p>`, [{ label: 'OK', value: true, primary: true }]); return; }
  if (!r) return;
  const made = r.made ? new Date(r.made).toLocaleString() : 'an unknown date';
  const how = await TimotheosModules.modal('Restore my study', `<p>This backup was made on <b>${esc(made)}</b>.</p>
    <table class="imp"><tr><th>In the backup</th><td id="rsIn">${esc(countLine(r.counts))}</td></tr><tr><th>On this device now</th><td id="rsHere">${esc(countLine(r.here))}</td></tr></table>
    <p><b>Add to what is here</b> keeps everything on this device and adds what only the backup has. Where both have a note for the same verse, the one changed last is kept.</p>
    <p><b>Replace what is here</b> makes this device the same as the backup.</p>
    <p class="small">Either way, Timotheos first sets a copy of what is here aside in its data folder.</p>`,
    [{ label: 'Cancel', value: null }, { label: 'Replace what is here', value: 'replace' }, { label: 'Add to what is here', value: 'merge', primary: true }]);
  if (!how) return;
  try {
    const out = await api.studyRestoreApply(r.path, how);
    study.ud = await api.userData();
    if (window.renderChapter) await window.renderChapter(false);
    try { renderStudy(); } catch (e2) { /* the panel is not open */ }
    flash(`Restored. Now here: ${countLine(out.counts)}`);
  } catch (e) { TimotheosModules.modal('Restore my study', `<p>Nothing was changed.</p><p class="small">${esc(plainErr(e))}</p>`, [{ label: 'OK', value: true, primary: true }]); }
}
function onOpen() { renderStudy(); }
function openStudy(seg) { study.seg = seg; openTab('study'); }
async function renderStudy() {
  document.querySelectorAll('#studySeg button').forEach(b => b.classList.toggle('active', b.dataset.s === study.seg));
  const body = $('#studyBody');
  if (study.seg === 'lists') return renderLists(body);
  if (study.seg === 'notes') return renderNotesList(body);
  if (study.seg === 'marks') return renderMarks(body);
  if (study.seg === 'plans') return renderPlans(body);
}

async function renderLists(body) {
  const ud = study.ud; const list = curList(); const first = state.settings.openBibles[0];
  body.innerHTML = `<div class="row tight"><select id="vlSel">${Object.keys(ud.lists).map(n => `<option${n === ud.currentList ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>${ib('listNew', 'New list', 'id="vlNew"')}${ib('rename', 'Rename this list', 'id="vlRen"')}${ib('trash', 'Delete this list', 'id="vlDel"', 'danger')}</div>
    <div class="row tight">${ib('addVerse', 'Add the current verse', 'id="vlAdd"', 'primary')}${ib('sort', 'Sort in Bible order', 'id="vlSort"')}${ib('copyRefs', 'Copy references', 'id="vlCopyRefs"')}${ib('copyText', 'Copy with text', 'id="vlCopy"')}${ib('exportList', 'Export as a verse list (.vsls.twm)', 'id="vlExportTwm"')}</div>
    <ol class="vlist">${list.map((r, i) => `<li data-i="${i}"><div class="vlh"><a class="vlref">${esc(refName(r))}${r.v2 ? '–' + r.v2 : ''}</a><span class="grow"></span>${ib('up', 'Move up', 'data-m="-1"', '', 15)}${ib('down', 'Move down', 'data-m="1"', '', 15)}${ib('close', 'Remove from the list', 'data-x', '', 15)}</div><div class="vlt small" data-t="${i}"></div></li>`).join('') || '<li class="hint">This list is empty. Add verses with <b>Ctrl+L</b>, the right-click menu, or from search results.</li>'}</ol>`;
  $('#vlSel').onchange = () => { ud.currentList = $('#vlSel').value; saveUD('currentList', true); renderStudy(); };
  $('#vlNew').onclick = async () => { const n = await ask('New verse list', 'Name'); if (n && !ud.lists[n]) { ud.lists[n] = []; ud.currentList = n; saveUD('lists', true); saveUD('currentList', true); renderStudy(); } };
  $('#vlRen').onclick = async () => { const n = await ask('Rename list', 'New name', ud.currentList); if (n && !ud.lists[n]) { ud.lists[n] = ud.lists[ud.currentList]; delete ud.lists[ud.currentList]; ud.currentList = n; saveUD('lists', true); saveUD('currentList', true); renderStudy(); } };
  $('#vlDel').onclick = async () => { if (await TimotheosModules.confirmBox('Delete list', `Delete the verse list <b>${esc(ud.currentList)}</b>?`)) { delete ud.lists[ud.currentList]; if (!Object.keys(ud.lists).length) ud.lists['My verses'] = []; ud.currentList = Object.keys(ud.lists)[0]; saveUD('lists', true); saveUD('currentList', true); renderStudy(); } };
  $('#vlAdd').onclick = () => addToList([{ ...state.ref }]);
  $('#vlSort').onclick = () => { list.sort((a, b) => orderOf(a.b) - orderOf(b.b) || a.c - b.c || a.v - b.v); saveUD('lists', true); renderStudy(); };
  $('#vlCopyRefs').onclick = async () => { await api.copyText(list.map(r => refName(r) + (r.v2 ? '–' + r.v2 : '')).join('; ')); flash('References copied'); };
  $('#vlCopy').onclick = async () => { const parts = []; for (const r of list) { const { vs } = await textAny(r); parts.push(`${refName(r)}${r.v2 ? '–' + r.v2 : ''} ${vs.map(x => x.text).join(' ')}`); } await api.copyText(parts.join('\n')); flash('List copied'); };
  $('#vlExportTwm').onclick = async () => {
    const p = await api.exportVsls(ud.currentList, { [ud.currentList]: list });
    if (p) flash(`Exported to ${p.split(/[\\/]/).pop()}`);
  };
  body.querySelector('.vlist').onclick = e => {
    const li = e.target.closest('li[data-i]'); if (!li) return; const i = +li.dataset.i;
    if (e.target.closest('[data-x]')) { list.splice(i, 1); saveUD('lists', true); return renderStudy(); }
    const mv = e.target.closest('[data-m]'); if (mv) { const j = i + +mv.dataset.m; if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; saveUD('lists', true); renderStudy(); } return; }
    if (e.target.closest('.vlref, .vlt')) go(list[i]);
  };
  if (first) for (const [i, r] of list.entries()) textAny(r).then(({ id, vs }) => { const el = body.querySelector(`[data-t="${i}"]`); if (el) el.textContent = vs.length ? vs.map(x => x.text).join(' ').slice(0, 260) + (id !== first ? ` (${(state.infos.get(id) || {}).abbr || ''})` : '') : '(not in the open Bibles)'; });
}
function ask(title, label, value = '') {
  const p = TimotheosModules.modal(title, `<label class="field">${esc(label)}<input id="askInput" value="${esc(value)}"></label>`, [{ label: 'Cancel', value: null }, { label: 'OK', value: 'ok', primary: true }]);
  return p.then(r => (r === 'ok' ? ($('#askInput').value || '').trim() : null));
}

/* My notes: by topic (an index like a dictionary: the topics A–Z, each with its subtopics) or by verse; the box filters both */
function renderNotesList(body) {
  const all = Object.entries(study.ud.notes || {}).map(([k, n]) => ({ k, r: parseKey(k), n })).sort((a, b) => orderOf(a.r.b) - orderOf(b.r.b) || a.r.c - b.r.c || a.r.v - b.r.v);
  const view = study.notesView === 'verse' ? 'verse' : 'topic';
  body.innerHTML = `<p class="small">Your notes on verses, each with an optional <b>Topic</b> and <b>Subtopics</b>, and your <b>Explanation</b>. Add one from the menu of a verse. Verses you add with <b>Add verse to My Topical Verses</b> in the verse menu are kept apart, in <b>My Topical Verses</b>, a dictionary in your Library.</p>
    <div class="row tight nbar"><span class="seg2"><button type="button" data-view="topic" class="${view === 'topic' ? 'on' : ''}">By topic</button><button type="button" data-view="verse" class="${view === 'verse' ? 'on' : ''}">By verse</button></span>
      <input id="nFilter" type="search" placeholder="Filter: a topic or a subtopic" value="${esc(study.notesQ || '')}" autocomplete="off"></div>
    <div class="row tight nbtns">${ib('book', 'Open My Topical Verses, the dictionary of verses by topic', 'id="openEncBtn"')}${ib('exportDict', 'Export My Topical Verses as a dictionary (.dct.twm)…', 'id="exportEncBtn"')}${all.length ? ib('exportNote', 'Export all your verse notes as a commentary (.cmt.twm)…', 'id="exportNotesCmtBtn"') : ''}</div>
    <div id="nItems"></div>`;
  const items = body.querySelector('#nItems');
  const textOf = h => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const tag = x => x.n.topic ? ` <span class="ntag">${esc(x.n.topic)}</span>` : '';
  const row = (x, withTags) => { const sb = noteSubs(x.n); return `<li><div class="vlh"><a data-go="${x.k}">${x.n.word ? '“' + esc(x.n.word) + '” · ' : ''}${esc(refName(x.r))}</a>${withTags ? tag(x) : ''}<span class="grow"></span>${ib('edit', 'Edit this note', `data-ed="${x.k}"`, '', 15)}</div>${withTags && sb.length ? `<div class="nstmt">${esc(sb.join(' · '))}</div>` : ''}${textOf(x.n.html) ? `<div class="lookup">${x.n.html}</div>` : ''}</li>`; };
  const draw = () => {
    const q = topicNorm(study.notesQ || ''), has = (t) => !q || topicNorm(t).includes(q);
    if (view === 'verse') {
      const L = all.filter(x => has(refName(x.r)) || has(x.n.topic) || noteSubs(x.n).some(has) || has(textOf(x.n.html)));
      items.innerHTML = `<ul class="nlist">${L.map(x => row(x, true)).join('') || `<li class="hint">${all.length ? 'No note matches.' : 'No notes yet.'}</li>`}</ul>`;
      return;
    }
    const groups = new Map();
    for (const x of all) {
      const key = x.n.topic ? topicNorm(x.n.topic) : '￿';
      if (!groups.has(key)) groups.set(key, { topic: x.n.topic || '', L: [] });
      const g = groups.get(key); g.L.push(x); if (x.n.topic && (x.n.t || 0) >= (g.t || 0)) { g.t = x.n.t || 0; g.topic = x.n.topic; }
    }
    const openNotes = new Set(state.settings.notesOpen || []);   // the branches you opened (kept for next time)
    const G = [...groups.entries()].sort((a, z) => a[0].localeCompare(z[0])).map(([key, g]) => {
      const named = key !== '￿', topicHit = named && has(g.topic);
      // an outline like the Library's: the topic, the subtopics inside it (as deep as they go), and the notes filed at each place
      const root = { kids: new Map(), L: [] }, bare = [];
      for (const x of g.L) {
        const subs = noteSubs(x.n); if (!subs.length) { bare.push(x); continue; }
        for (const sub of subs) {
          let node = root; const P = pathParts(sub);
          P.forEach((name, i) => { const nk = topicNorm(name); if (!node.kids.has(nk)) node.kids.set(nk, { name, path: P.slice(0, i + 1).join(SUBSEP), kids: new Map(), L: [] }); node = node.kids.get(nk); });
          if (!node.L.includes(x)) node.L.push(x);
        }
      }
      const count = nd => { const seen = new Set(nd.L); for (const c of nd.kids.values()) for (const y of count(c)) seen.add(y); return seen; };
      const branch = (nd, depth) => [...nd.kids.entries()].sort((a, z) => a[0].localeCompare(z[0])).map(([, c]) => {
        const hit = !q || topicHit || has(c.path);
        const L = hit ? c.L : c.L.filter(x => has(textOf(x.n.html)) || has(refName(x.r)));
        const inner = branch(c, depth + 1);
        if (!L.length && !inner) return '';
        const okey = (named ? key : '') + '|' + topicNorm(c.path);
        return `<details class="nout" data-okey="${esc(okey)}"${q || openNotes.has(okey) ? ' open' : ''}><summary class="nsubh">${esc(c.name)} <span class="small">[${count(c).size}]</span></summary><div class="noutin">${L.length ? `<ul class="nlist">${L.map(x => row(x, false)).join('')}</ul>` : ''}${inner}</div></details>`;
      }).join('');
      const S = branch(root, 0);
      const B = (!q || topicHit ? bare : bare.filter(x => has(textOf(x.n.html)) || has(refName(x.r)))).map(x => row(x, false)).join('');
      if (!S && !B) return '';
      const tkey = named ? key : '';
      return `<details class="ntopicgrp nout" data-okey="${esc(tkey)}"${q || openNotes.has(tkey) ? ' open' : ''}><summary><h4>${named ? esc(g.topic) : 'Without a topic'} <span class="small">[${g.L.length}]</span></h4></summary><div class="noutin">${S}${B ? `${S ? '<h5 class="nsubh">Notes</h5>' : ''}<ul class="nlist">${B}</ul>` : ''}</div></details>`;
    }).join('');
    items.innerHTML = G || `<p class="hint">${all.length ? 'No topic or subtopic matches.' : 'No notes yet.'}</p>`;
  };
  draw();
  // remember which branches are open (not while a filter opens them all)
  items.addEventListener('toggle', e => {
    const d = e.target; if (!d.matches || !d.matches('details.nout') || (study.notesQ || '').trim()) return;
    const set = new Set(state.settings.notesOpen || []); if (d.open) set.add(d.dataset.okey); else set.delete(d.dataset.okey);
    window.save({ notesOpen: [...set].slice(-1500) });
  }, true);
  const f = body.querySelector('#nFilter'); f.oninput = () => { study.notesQ = f.value; draw(); };
  body.querySelectorAll('[data-view]').forEach(bt => { bt.onclick = () => { study.notesView = bt.dataset.view; renderNotesList(body); }; });
  const oe = $('#openEncBtn'); if (oe) oe.onclick = () => TimotheosModules.openBookModule('nb:My Topical Verses');
  const ee = $('#exportEncBtn');
  if (ee) ee.onclick = async () => {
    const n = noteTopics('topical').length;
    if (!n) return TimotheosModules.messageBox('Export as a dictionary', '<p>My Topical Verses is empty. Right-click a verse and choose Add verse to My Topical Verses first.</p>');
    const res = await TimotheosModules.modal('Export My Topical Verses as a theWord dictionary (.dct.twm)', `<div class="grid2"><label>Title <input id="edTitle" value="My Topical Verses"></label><label>Abbreviation <input id="edAbbr" value="MyTopical"></label></div><p class="small">${n} topic${n === 1 ? '' : 's'}. Each topic becomes one entry, with its subtopics as entries under it, and their verses and explanations. Notes without a topic are left out.</p>`, [{ label: 'Cancel', value: null }, { label: 'Choose where…', value: 'file' }, { label: 'Save in my modules', value: 'lib', primary: true }]);
    if (!res) return;
    try {
      const out = await api.userModExportNotebook({ title: $('#edTitle').value.trim(), abbr: $('#edAbbr').value.trim(), saveDialog: res === 'file' });
      if (out) { await refreshModules(out.list); flash(`Exported ${out.count} topic${out.count === 1 ? '' : 's'} (${out.notes} note${out.notes === 1 ? '' : 's'}) to ${out.title}`); }
    } catch (e) { TimotheosModules.messageBox('Export as a dictionary', `<p>The dictionary could not be saved: ${esc(e.message || e)}</p>`); }
  };
  const exBtn = $('#exportNotesCmtBtn');
  if (exBtn) {
    exBtn.onclick = async () => {
      const res = await TimotheosModules.modal('Export notes as theWord commentary (.cmt.twm)', `<div class="grid2"><label>Title <input id="enTitle" value="My Timotheos Verse Notes"></label><label>Abbreviation <input id="enAbbr" value="MyNotes"></label></div><p class="small">Creates a standard <code>.cmt.twm</code> commentary module in your Timotheos library so it appears in the Commentary panel and can also be opened in theWord.</p>`, [{ label: 'Cancel', value: null }, { label: 'Save to file…', value: 'file' }, { label: 'Add to library', value: 'lib', primary: true }]);
      if (!res) return;
      const out = await api.userModExportNotes({ title: $('#enTitle').value.trim(), abbr: $('#enAbbr').value.trim(), saveDialog: res === 'file' });
      if (out) {
        await refreshModules(out.list);
        flash(`Exported ${out.count} note${out.count === 1 ? '' : 's'} to ${out.title}`);
      }
    };
  }
  body.onclick = e => { const g = e.target.closest('[data-go]'); if (g) go(parseKey(g.dataset.go)); const ed = e.target.closest('[data-ed]'); if (ed) editNote(ed.dataset.ed); };
}

async function renderMarks(body) {
  const first = state.settings.openBibles[0];
  const rows = [];
  for (let d of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) {
    const r = study.ud.bookmarks[slot(d)];
    rows.push(`<li><span class="bmn">${d}</span>${r ? `<a data-go="${d}">${esc(refName(r))}</a> <span class="small" data-bt="${d}"></span>` : '<span class="small">empty</span>'}<span class="grow"></span>${ib('setHere', 'Set to the current verse', `data-set="${d}"`, '', 15)}${r ? ib('close', 'Clear this bookmark', `data-clr="${d}"`, '', 15) : ''}</li>`);
  }
  body.innerHTML = `<p class="small nophone"><kbd>Ctrl+Shift+1…0</kbd> sets a bookmark on the current verse; <kbd>Ctrl+1…0</kbd> jumps to it.</p><ul class="bmlist">${rows.join('')}</ul>`;
  body.onclick = e => {
    const g = e.target.closest('[data-go]'); if (g) return gotoBookmark(+g.dataset.go);
    const s = e.target.closest('[data-set]'); if (s) { setBookmark(+s.dataset.set); return renderStudy(); }
    const c = e.target.closest('[data-clr]'); if (c) { study.ud.bookmarks[slot(+c.dataset.clr)] = null; saveUD('bookmarks', true); renderStudy(); }
  };
  if (first) for (let d of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) { const r = study.ud.bookmarks[slot(d)]; if (r) textAny(r).then(({ vs }) => { const el = body.querySelector(`[data-bt="${d}"]`); if (el && vs[0]) el.textContent = vs[0].text.slice(0, 90); }); }
}

/* ======================================================================= reading plans */
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function passLabel(p) { const bk = state.nav.find(x => x.id === p.b); const name = bk ? bk.name : (window.BOOK_ABBR || {})[p.b] || p.b; return `${name} ${p.c1}${p.c2 > p.c1 ? '–' + p.c2 : ''}`; }
async function renderPlans(body) {
  const plans = study.ud.plans || []; const today = todayIso(); const d = new Date();
  const dev = await api.devotionsToday(d.getMonth() + 1, d.getDate()).catch(() => []);
  let html = `<div class="paneHead">Today, ${esc(d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>`;
  const due = [];
  for (const p of plans) {
    const sessions = p.sessions;
    const next = sessions.find(s => !s.done);
    const todays = sessions.filter(s => s.date ? s.date <= today && !s.done : false);
    const show = sessions[0] && sessions[0].date ? todays : (next ? [next] : []);
    for (const s of show) due.push({ p, s });
  }
  html += due.length ? `<ul class="today">${due.map(({ p, s }) => `<li><label><input type="checkbox" data-done="${p.id}|${p.sessions.indexOf(s)}"> <b>${esc(p.name)}</b>${s.date && s.date < today ? ` <span class="late">(${esc(s.date)})</span>` : ''}</label><div>${s.readings.map(r => `<a data-read="${r.b}.${r.c1}">${esc(passLabel(r))}</a>`).join(' · ')}</div></li>`).join('')}</ul>` : '<p class="small">No readings due today.</p>';
  if (dev.length) html += `<div class="paneHead">Devotionals</div><ul class="today">${dev.map(x => `<li><a data-book="${esc(x.id)}" data-tid="${esc(String(x.topics[0].id))}">${esc(x.title)}: ${esc(x.topics[0].subject)}</a></li>`).join('')}</ul>`;
  html += '<div class="paneHead">Your reading plans</div>';
  html += plans.map(p => {
    const done = p.sessions.filter(s => s.done).length; const pct = Math.round(100 * done / Math.max(1, p.sessions.length));
    const last = p.sessions[p.sessions.length - 1];
    return `<div class="plan" data-p="${p.id}"><div class="vlh"><b>${esc(p.name)}</b><span class="grow"></span><span class="small">${done}/${p.sessions.length} · ${pct}%</span></div><div class="bar"><span style="width:${pct}%"></span></div>
      <div class="small">${last && last.date ? 'Ends ' + esc(last.date) : 'Not tied to dates'}</div>
      <div class="row tight">${ib('calendar', 'Show the schedule', 'data-act="list"')}${p.sessions[0] && p.sessions[0].date ? ib('fastFwd', 'Catch up: move unread readings forward so the next one is today', 'data-act="catch"') : ''}${ib('restart', 'Restart this plan', 'data-act="restart"')}${ib('exportList', 'Export as a reading plan (.rdp.twm)', 'data-act="export"')}${ib('trash', 'Delete this plan', 'data-act="del"', 'danger')}</div><div class="sched hidden"></div></div>`;
  }).join('') || '<p class="small">No plans yet.</p>';
  html += `<div class="row">${ib('calendarPlus', 'New reading plan…', 'id="newPlan"', 'primary')}</div>`;
  body.innerHTML = html;
  body.onclick = async e => {
    const rd = e.target.closest('[data-read]'); if (rd) { const [b, c] = rd.dataset.read.split('.').map(Number); return go({ b, c, v: 1 }); }
    const bk = e.target.closest('a[data-book]'); if (bk) return;
    if (e.target.id === 'newPlan') return newPlanDialog();
    const pl = e.target.closest('.plan'); const act = e.target.closest('[data-act]');
    if (pl && act) {
      const i = plans.findIndex(x => x.id === pl.dataset.p); const p = plans[i];
      if (act.dataset.act === 'del') { if (await TimotheosModules.confirmBox('Delete plan', `Delete <b>${esc(p.name)}</b> and its progress?`)) { plans.splice(i, 1); saveUD('plans', true); renderStudy(); } return; }
      if (act.dataset.act === 'catch') { plans[i] = await api.planCatchUp(p); saveUD('plans', true); return renderStudy(); }
      if (act.dataset.act === 'restart') { if (await TimotheosModules.confirmBox('Restart plan', 'Mark every reading as unread and start again from today?')) { plans[i] = await api.planRestart(p); saveUD('plans', true); renderStudy(); } return; }
      if (act.dataset.act === 'export') { const fp = await api.exportRdp(p); if (fp) flash(`Exported to ${fp.split(/[\\/]/).pop()}`); return; }
      if (act.dataset.act === 'list') {
        const box = pl.querySelector('.sched'); box.classList.toggle('hidden');
        if (!box.classList.contains('hidden')) box.innerHTML = `<ol class="schedlist">${p.sessions.map((s, k) => `<li class="${s.done ? 'done' : ''}${s.date === today ? ' today' : ''}"><label><input type="checkbox" data-done="${p.id}|${k}"${s.done ? ' checked' : ''}> ${s.date ? esc(s.date) : 'Session ' + (k + 1)}</label> ${s.readings.map(r => `<a data-read="${r.b}.${r.c1}">${esc(passLabel(r))}</a>`).join(' · ')}</li>`).join('')}</ol>`;
        const t = box.querySelector('li.today') || box.querySelector('li:not(.done)'); if (t) t.scrollIntoView({ block: 'nearest' });
      }
    }
  };
  body.onchange = e => {
    const cb = e.target.closest('[data-done]'); if (!cb) return;
    const [pid, k] = cb.dataset.done.split('|'); const p = plans.find(x => x.id === pid); if (!p) return;
    p.sessions[+k].done = cb.checked; saveUD('plans', true);
    if (cb.closest('.today')) setTimeout(renderStudy, 300);
  };
}
async function newPlanDialog() {
  const presets = await api.planPresets(); const t = todayIso();
  const html = `<div class="grid2"><label>Name <input id="plName" value="Bible reading"></label><label>Start <input id="plStart" type="date" value="${t}"></label></div>
    <label class="field">Read <select id="plPreset">${presets.map(p => `<option value="${p.id}">${esc(p.label)}</option>`).join('')}<option value="custom">Choose books…</option></select></label>
    <label class="field hidden" id="plCustomBox">Books (one line per part read in parallel each day; e.g. <i>Gen-Mal</i>, <i>Matt-Rev</i>, <i>Ps; Prov</i>)<textarea id="plCustom" rows="3">Gen-Mal\nMatt-Rev</textarea></label>
    <div class="field">On these days<div class="row tight days">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((n, i) => `<label><input type="checkbox" data-day="${i}" checked> ${n}</label>`).join('')}</div></div>
    <div class="field">How much<div class="col">
      <label><input type="radio" name="plMode" value="days" checked> Finish in <input id="plDays" type="number" value="365" min="1" class="num"> reading days</label>
      <label><input type="radio" name="plMode" value="until"> Finish by <input id="plUntil" type="date" value="${(+t.slice(0, 4) + 1) + t.slice(4)}"></label>
      <label><input type="radio" name="plMode" value="perSession"> Read <input id="plPer" type="number" value="3" min="1" class="num"> chapters each time</label>
      <label><input type="checkbox" id="plNoCal"> Don't tie the plan to dates (read sessions whenever you like)</label>
      <label><input type="checkbox" id="plCycle"> Repeat shorter parts so every day has something from each</label></div></div>`;
  const p = TimotheosModules.modal('New reading plan', html, [{ label: 'Cancel', value: null }, { label: 'Create plan', value: 'ok', primary: true }]);
  setTimeout(() => { $('#plPreset').onchange = () => $('#plCustomBox').classList.toggle('hidden', $('#plPreset').value !== 'custom'); }, 30);
  if (await p !== 'ok') return;
  const preset = presets.find(x => x.id === $('#plPreset').value);
  const o = {
    name: $('#plName').value || 'Bible reading', start: $('#plStart').value || t,
    groups: preset ? preset.groups : $('#plCustom').value.split('\n').map(x => x.trim()).filter(Boolean),
    days: [...document.querySelectorAll('[data-day]')].filter(x => x.checked).map(x => +x.dataset.day),
    mode: document.querySelector('input[name="plMode"]:checked').value,
    sessions: +$('#plDays').value, until: $('#plUntil').value, perSession: +$('#plPer').value,
    noCalendar: $('#plNoCal').checked, cycle: $('#plCycle').checked,
  };
  try {
    const plan = await api.createPlan(o, state.settings.openBibles);
    study.ud.plans.push(plan); saveUD('plans', true); flash(`Plan created: ${plan.sessions.length} readings`); renderStudy();
  } catch (e) { TimotheosModules.messageBox('Could not create the plan', esc(e.message)); }
}

/* ======================================================================= keyboard help */
function showKeys() {
  const sc = window.TimotheosOptions && TimotheosOptions.shortcuts ? TimotheosOptions.shortcuts() : {};
  const rows = [['←  →', 'Previous / next chapter'], ['Ctrl+← →', 'Previous / next book'], ['↑  ↓', 'Previous / next verse'], ['Alt+← →, Backspace', 'Back / forward in history'],
    ['type a number', 'Go to that verse (Shift+number: chapter)'], [sc.goto || 'Ctrl+G', 'Go to a reference'], [sc.search || 'Ctrl+F', 'Word Search (Bibles)'], [sc.verseSearch || 'Ctrl+Shift+F', 'Bible Verse Search'], [sc.bookSearch || 'Ctrl+Alt+F', 'Word Search (Books & Modules)'], [sc.guide || 'F1', 'User Guide'], ['Alt+F / Alt+V / Alt+H', 'Open the File, View or Help menu'], [sc.import || 'Ctrl+I', 'Import modules'], [sc.addFolder || 'Ctrl+O', 'Add a module folder'], ['Ctrl+Shift+1…0 / Ctrl+1…0', 'Set / go to bookmark'],
    ['Ctrl+C', 'Copy the current verse (or the selection)'], [sc.copyVerses || 'F9', 'Copy Verses dialog'], [sc.addVerseList || 'Ctrl+L', 'Add the current verse to the verse list'], [`${sc.layoutCols || 'Ctrl+H'} / ${sc.layoutRows || 'Ctrl+J'}`, 'Bibles side by side / one under another'],
    [`${sc.toggleStrongs || 'S'} ${sc.toggleMorph || 'M'} ${sc.toggleLemma || 'L'} ${sc.toggleFootnotes || 'F'} ${sc.toggleHeadings || 'H'} ${sc.toggleWoj || 'J'} ${sc.toggleAdded || 'Shift+I'} ${sc.toggleXrefs || 'X'} ${sc.toggleParagraph || 'P'}`, "Strong's, morphology, lemmas, footnotes, headings, red letters, italics, cross-references, paragraph mode"], [sc.columnsMode || 'Alt+I', 'Intralinear View'], [sc.rescan || 'Ctrl+Shift+F5', 'Rescan modules'], [`${sc.undoLayout || 'Ctrl+Alt+Z'} / ${sc.redoLayout || 'Ctrl+Alt+Y'}`, 'Undo / redo layout change'], [`${sc.toggleHighlights || 'U'} ${sc.toggleNotes || 'N'}`, 'My highlighting, my notes'],
    ['Ctrl + / Ctrl −', 'Bible text size'], ['Ctrl + mouse wheel', 'Text size of the Bible, Commentary, Lookup, Library or Search panel under the mouse'], ['Ctrl+P', 'Print'], [sc.options || 'Ctrl+,', 'Options (fonts, skins, verse numbers, shortcuts…)'], ['drag a panel caption', 'Move, tab, stack or float a panel'], ['Esc', 'Close menus and popups'], ['right-click a verse', 'Copy, bookmark, highlight, note, cross-references, find']];
  TimotheosModules.messageBox('Keyboard shortcuts', `<table class="imp">${rows.map(([k, d]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`).join('')}</table><div class="row"><button id="editKeysFromHelp" class="primary">Customize shortcuts in Options…</button></div>`);
  setTimeout(() => { const b = $('#editKeysFromHelp'); if (b) b.onclick = () => { $('#modal').classList.add('hidden'); TimotheosOptions.open('keys'); }; }, 30);
}

function openSearchVerseMenu(e, item) {
  if (!item || !item.b || !item.c || !item.v) return;
  const ref = { b: item.b, c: item.c, v: item.v };
  const rangeRef = item.v2 && item.v2 > item.v ? { b: item.b, c: item.c, v: item.v, v2: item.v2 } : ref;
  const nk = vkey(ref.b, ref.c, ref.v);
  const label = item.label || refName(rangeRef);
  const abbr = item.abbr || ((item.bibleId && state.infos.get(item.bibleId)) ? state.infos.get(item.bibleId).abbr : '');
  curList();
  const listNames = Object.keys(study.ud.lists || {});
  const listMenu = listNames.map(name => `<button type="button" data-a="listpick" data-ln="${esc(name)}">${name === study.ud.currentList ? '★ ' : ''}${esc(name)}</button>`).join('')
    + '<div class="msep"></div><button type="button" data-a="listnew">New verse list…</button>';
  const items = [
    `<div class="mh">${esc(label)}${abbr ? ` <span class="small">${esc(abbr)}</span>` : ''}</div>`,
    `<div class="msw"><button type="button" class="msub" data-a="list"><span>Add to verse lists</span><span class="car">›</span></button><div class="mflyout">${listMenu}</div></div>`,
    `<div class="msw"><button type="button" class="msub" data-a="mlnone"><span>Add verse to My Topical Verses</span><span class="car">›</span></button><div class="mflyout">${learnMenu('')}</div></div>`,
    `<button type="button" data-a="copyone">Copy selected verse</button>`,
    `<button type="button" data-a="copyall">Copy all verses</button>`,
    `<button type="button" data-a="listall">Copy all verses to list</button>`,
    `<div class="msep"></div>`,
    `<button type="button" data-a="sendrange">Send to Copy Verse Range…</button>`,
    `<button type="button" data-a="sendallrange">Send all to Copy Verse Range…</button>`,
  ];
  const m = $('#ctxMenu');
  m.innerHTML = items.join('');
  m.classList.remove('hidden');
  if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, null, hideCtx);
  const W = window.innerWidth, H = window.innerHeight;
  const mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(e.clientX, W - mw - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(e.clientY, H - mh - 8)) + 'px';
  const openFly = sw => {
    const f = sw.querySelector(':scope > .mflyout'); if (!f) return; sw.classList.add('on');
    if (document.documentElement.classList.contains('sk')) return;
    const r = sw.getBoundingClientRect(), w = f.offsetWidth, h = f.offsetHeight, W2 = window.innerWidth, H2 = window.innerHeight;
    f.style.left = (r.right + w + 4 <= W2 ? r.right - 2 : Math.max(4, r.left - w + 2)) + 'px';
    f.style.top = Math.max(4, Math.min(r.top - 6, H2 - h - 8)) + 'px';
  };
  m.onmouseover = ev => {
    const c = ev.target.closest('.mflyout') || m; let sw = ev.target; while (sw && sw.parentNode !== c) sw = sw.parentNode;
    for (const o of c.children) if (o.classList.contains('msw') && o !== sw) o.classList.remove('on');
    if (sw && sw.classList && sw.classList.contains('msw')) openFly(sw);
  };
  m.onclick = async ev => {
    const bt = ev.target.closest('button'); if (!bt) return;
    if (bt.classList.contains('msub')) {
      const sw = bt.parentNode;
      if (document.documentElement.classList.contains('sk') && sw.classList.contains('on')) sw.classList.remove('on');
      else { for (const o of sw.parentNode.children) if (o !== sw && o.classList && o.classList.contains('msw')) o.classList.remove('on'); openFly(sw); }
      return;
    }
    hideCtx();
    const a = bt.dataset.a;
    if (a === 'listpick') {
      addToList([rangeRef], bt.dataset.ln);
    } else if (a === 'listnew') {
      const n = await ask('New verse list', 'Name');
      if (n) {
        if (!study.ud.lists[n]) study.ud.lists[n] = [];
        study.ud.currentList = n;
        saveUD('currentList', true);
        addToList([rangeRef], n);
      }
    } else if (a === 'mlpick' || a === 'mlsub' || a === 'mlnew') {
      learnAdd(a, bt.dataset.t, bt.dataset.p, nk);
    } else if (a === 'sendrange') {
      copyDialog(rangeRef);
    } else if (a === 'sendallrange') {
      const refs = Array.isArray(item.allRefs) && item.allRefs.length ? item.allRefs : [rangeRef];
      copyDialog({ refs, bibleId: item.bibleId });
    } else if (a === 'copyall') {
      if (typeof item.copyAll === 'function') await item.copyAll();
      else if (item.bibleId) await quickCopy(rangeRef, item.bibleId);
    } else if (a === 'listall') {
      if (typeof item.addAllToList === 'function') item.addAllToList();
      else addToList(Array.isArray(item.allRefs) && item.allRefs.length ? item.allRefs : [rangeRef]);
    } else if (a === 'copyone') {
      if (item.bibleId) await quickCopy(rangeRef, item.bibleId);
      else if (item.plainText) { await api.copyText(`${label} ${item.plainText}`); flash(`Copied ${label}`); }
      else await quickCopy(rangeRef, null);
    }
  };
}

window.TimotheosStudy = { noteOnWordAt, notePopup, backupStudy, restoreStudy, highlight, selectionTarget, paintHighlights, cellTarget, init, afterRender, markDifferences, renderTree, copyDialog, quickCopy, addToList, openSearchVerseMenu, openStudy, onOpen, showKeys, editNote, learningAction, noteSubs, flash, verseText, study };
