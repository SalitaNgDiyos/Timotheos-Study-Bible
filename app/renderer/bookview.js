/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* global api, state, save, esc, sanitize, TimotheosDock, TimotheosIcons, TimotheosTools, TimotheosColorAdjust, TimotheosSpeech, TimotheosProps, TimotheosStudy, TimotheosViewUI, TimotheosOptions, TimotheosAlign, paneMenu, zoomPanel */
// Multi-instance "Book Module" panels: each panel picks any book/module from the library without categories,
// shows the active module's title in its top bar, and omits the duplicate in-body topic/module header.

const TimotheosBookViews = (() => {
  const paneEls = [];
  const runState = []; // per-pane { mod, curSubj, topics, curTid, history }
  const isBookMod = id => /^bm\d+$/.test(id);

  function list() {
    return Array.isArray(state && state.settings && state.settings.bookViews) ? state.settings.bookViews : [];
  }

  function store(next) {
    state.settings.bookViews = next;
    save({ bookViews: next });
  }

  function allLibraryBooks() {
    return ((state.modules && state.modules.books) || [])
      .filter(b => !b.hidden)
      .slice()
      .sort((a, b) => (a.title || a.abbr || a.name).localeCompare(b.title || b.abbr || b.name));
  }

  function labelOf(modId) {
    if (!modId) return 'Book Module';
    const b = ((state.modules && state.modules.books) || []).find(x => x.id === modId);
    return (b && (b.title || b.abbr || b.name)) || 'Book Module';
  }

  function patchCfg(i, patch) {
    const items = list();
    if (!items[i]) return;
    const next = { ...items[i], ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === null || next[k] === '') delete next[k];
    items[i] = next;
    store([...items]);
    applyLook(i);
  }

  function applyLook(i) {
    const sec = paneEls[i]; if (!sec) return;
    const cfg = list()[i] || {};
    const bodyEl = sec.querySelector('.bmbody');
    if (bodyEl) {
      if (cfg.font) {
        const stack = `'TwGreek', 'TwHebrew', '${String(cfg.font).replace(/['\\]/g, '')}', var(--font-text)`;
        bodyEl.style.fontFamily = stack;
        bodyEl.style.setProperty('--font-text', `'TwGreek', 'TwHebrew', '${String(cfg.font).replace(/['\\]/g, '')}', 'Gentium Plus', Georgia, serif`);
      } else {
        bodyEl.style.fontFamily = '';
        bodyEl.style.removeProperty('--font-text');
      }
      if (cfg.color) bodyEl.style.color = cfg.color; else bodyEl.style.removeProperty('color');
      if (cfg.bg) bodyEl.style.backgroundColor = cfg.bg; else bodyEl.style.removeProperty('background-color');
      if (cfg.align) bodyEl.dataset.align = cfg.align; else delete bodyEl.dataset.align;
      if (cfg.lh) bodyEl.style.lineHeight = String(cfg.lh); else bodyEl.style.removeProperty('line-height');
      if (window.TimotheosColorAdjust) {
        if (cfg.bg && TimotheosColorAdjust.parseCssColor && TimotheosColorAdjust.relLuma) {
          const pc = TimotheosColorAdjust.parseCssColor(cfg.bg);
          const auto = document.documentElement.dataset.autoModColor !== '0';
          const dark = pc ? TimotheosColorAdjust.relLuma(pc) < 0.25 : document.documentElement.dataset.theme === 'dark';
          TimotheosColorAdjust.applyToContainer(bodyEl, { isDark: dark, bg: cfg.bg, auto });
        } else {
          TimotheosColorAdjust.applyToContainer(bodyEl);
        }
      }
    }
    const bar = (sel, col) => { const el = sec.querySelector(sel + ' .bar'); if (el) el.style.background = col || 'transparent'; };
    bar('.bmfcolor', cfg.color);
    bar('.bmbg', cfg.bg);
    const pen = state && state.pen;
    bar('.bmpen', pen && pen.kind === 'hl' ? pen.color : null);
    bar('.bmul', pen && pen.kind === 'ul' ? pen.color : null);
    const pb = sec.querySelector('.bmpen'); if (pb) pb.classList.toggle('on', !!(pen && pen.kind === 'hl'));
    const ub = sec.querySelector('.bmul'); if (ub) ub.classList.toggle('on', !!(pen && pen.kind === 'ul'));
    const ab = sec.querySelector('.bmalign');
    if (ab && window.TimotheosAlign) ab.innerHTML = TimotheosAlign.icon(cfg.align || 'left', 15);
  }

  function syncTitle(i, title) {
    const lbl = title || labelOf((list()[i] || {}).mod) || 'Book Module';
    if (window.TimotheosDock) TimotheosDock.retitle('bm' + i, lbl);
    document.querySelectorAll(`.dcap .bmbible[data-bm-idx="${i}"]`).forEach(x => { x.textContent = lbl; });
  }

  function renderTopics(i, items) {
    const sec = paneEls[i], rs = runState[i];
    if (!sec || !rs) return;
    const ul = sec.querySelector('.bmtopics');
    const cnt = sec.querySelector('.bmcount');
    if (!ul) return;
    const maxRender = 500;
    const slice = (items || []).slice(0, maxRender);
    const byId = new Map(slice.map(t => [String(t.id), t]));
    const depthOf = t => { let d = 0, p = t.pid; while (p && byId.has(String(p)) && d < 8) { d++; p = byId.get(String(p)).pid; } return d; };
    ul.innerHTML = slice.map(t => {
      const d = depthOf(t);
      const pad = d ? ` style="padding-left:${6 + d * 12}px"` : '';
      return `<li data-tid="${esc(String(t.id))}"${t.id === rs.curTid ? ' class="cur"' : ''}${pad} title="${esc(t.subject)}">${esc(t.subject)}</li>`;
    }).join('');
    if ((items || []).length > maxRender) {
      const more = document.createElement('li');
      more.className = 'bm-more';
      more.textContent = `Showing first ${maxRender} of ${items.length} topics (filter to narrow)`;
      ul.appendChild(more);
    }
    if (cnt) cnt.textContent = `${(items || []).length} topic${items && items.length === 1 ? '' : 's'}`;
    ul.querySelectorAll('li[data-tid]').forEach(li => {
      li.onclick = () => showTopic(i, isNaN(+li.dataset.tid) ? li.dataset.tid : +li.dataset.tid, true);
    });
  }

  function updateButtons(i) {
    const sec = paneEls[i], rs = runState[i];
    if (!sec || !rs) return;
    const back = sec.querySelector('.bmback');
    if (back) back.disabled = !rs.history || rs.history.length < 2;
    const idx = rs.topics ? rs.topics.findIndex(x => x.id === rs.curTid) : -1;
    const prev = sec.querySelector('.bmprev'), next = sec.querySelector('.bmnext');
    if (prev) prev.disabled = idx <= 0;
    if (next) next.disabled = idx < 0 || idx >= rs.topics.length - 1;
    const hasMod = !!rs.mod;
    const hasTopic = hasMod && rs.curTid != null;
    for (const sel of ['.bmspeak', '.bmcopy', '.bmprint']) { const b = sec.querySelector(sel); if (b) b.disabled = !hasTopic; }
    for (const sel of ['.bmexport', '.bminfo', '.bmcompress']) { const b = sec.querySelector(sel); if (b) b.disabled = !hasMod; }
  }

  async function showTopic(i, tid, addHistory = true, anchor = null) {
    const sec = paneEls[i], rs = runState[i];
    if (!sec || !rs || !rs.mod) return;
    const t = await api.bookTopic(rs.mod, tid).catch(() => null);
    if (!t) return;
    const effectiveTid = t.targetId != null ? t.targetId : tid;
    rs.curTid = effectiveTid;
    rs.curSubj = t.subject || '';
    const effectiveAnchor = anchor || t.anchor || null;
    if (addHistory) {
      rs.history.push({ mod: rs.mod, tid: effectiveTid, anchor: effectiveAnchor });
      if (rs.history.length > 80) rs.history.shift();
    }
    const items = list();
    if (items[i] && items[i].tid !== effectiveTid) {
      items[i] = { ...items[i], mod: rs.mod, tid: effectiveTid };
      store([...items]);
    }
    const bodyEl = sec.querySelector('.bmbody');
    if (bodyEl) {
      const inner = typeof sanitize === 'function' ? sanitize(t.html) : (t.html || '');
      const styled = window.TimotheosTools ? TimotheosTools.bodyHtml(rs.mod, effectiveTid, inner || '<p class="hint">(empty)</p>') : (inner || '<p class="hint">(empty)</p>');
      bodyEl.innerHTML = `<div class="entry" data-subject="${esc(t.subject || '')}">${styled}</div>`;
      if (window.TimotheosTools) TimotheosTools.applyMarks(bodyEl);
      applyLook(i);
      bodyEl.scrollTop = 0;
      if (effectiveAnchor) {
        const startName = String(effectiveAnchor).replace(/-.*$/, '');
        const trg = bodyEl.querySelector(`[id="bkm:${CSS.escape(startName)}"]`) || bodyEl.querySelector(`[id="bkm:${CSS.escape(effectiveAnchor)}"]`);
        if (trg) trg.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    }
    sec.querySelectorAll('.bmtopics li.cur').forEach(x => x.classList.remove('cur'));
    const curLi = sec.querySelector(`.bmtopics li[data-tid="${CSS.escape(String(tid))}"]`) || sec.querySelector(`.bmtopics li[data-tid="${CSS.escape(String(effectiveTid))}"]`);
    if (curLi) { curLi.classList.add('cur'); curLi.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    updateButtons(i);
  }

  async function openModule(i, modId, tid = null, addHistory = true) {
    const sec = paneEls[i], rs = runState[i];
    if (!sec || !rs || !modId) return;
    let info;
    try { info = await api.bookOpen(modId); } catch (e) {
      const bodyEl = sec.querySelector('.bmbody');
      if (bodyEl) bodyEl.innerHTML = `<p class="note">${esc(e.message)}</p>`;
      return;
    }
    const m = (state.modules.books || []).find(b => b.id === modId);
    if (m) Object.assign(m, info);
    if (info.locked) {
      const bodyEl = sec.querySelector('.bmbody');
      if (bodyEl) bodyEl.innerHTML = `<p class="note">This module cannot be opened in Timotheos: ${esc(info.reason)}.</p>`;
      syncTitle(i, info.title || info.abbr || 'Locked');
      return;
    }
    rs.mod = modId;
    rs.topics = await api.bookTopics(modId).catch(() => []);
    const items = list();
    if (items[i]) { items[i] = { ...items[i], mod: modId }; store([...items]); }
    syncTitle(i, info.title || info.abbr || m && m.name || 'Book Module');
    const tb = sec.querySelector('.bmtoday');
    if (tb) tb.classList.toggle('hidden', info.kind !== 'devotional');
    const flt = sec.querySelector('.bmfilter');
    if (flt) flt.value = '';
    renderTopics(i, rs.topics);
    let pickTid = tid;
    if (pickTid == null && info.kind === 'devotional') {
      const d = new Date();
      const td = await api.devotionsToday(d.getMonth() + 1, d.getDate()).catch(() => []);
      const mine = (td || []).find(x => x.id === modId);
      if (mine && mine.topics && mine.topics[0]) pickTid = mine.topics[0].id;
    }
    if (pickTid == null) {
      const first = rs.topics.find(t => !t.pid) || rs.topics[0];
      pickTid = first ? first.id : null;
    }
    if (pickTid != null) await showTopic(i, pickTid, addHistory);
    else {
      const bodyEl = sec.querySelector('.bmbody');
      if (bodyEl) bodyEl.innerHTML = '<p class="hint">No topics in this module.</p>';
      updateButtons(i);
    }
  }

  function openModulePicker(i, anchor) {
    document.querySelectorAll('.bm-modmenu').forEach(x => x.remove());
    const books = allLibraryBooks();
    const curMod = (list()[i] || {}).mod || (runState[i] && runState[i].mod) || '';
    const m = document.createElement('div');
    m.className = 'menu bm-modmenu';
    m.innerHTML = `<div class="bm-mhead"><input type="search" class="bm-mfind" placeholder="Filter ${books.length} library modules…" spellcheck="false" autocomplete="off"></div><div class="bm-mlist"></div>`;
    const listBox = m.querySelector('.bm-mlist');
    const draw = q => {
      const low = (q || '').trim().toLowerCase();
      const hits = books.filter(b => !low || `${b.title || ''} ${b.abbr || ''} ${b.name || ''}`.toLowerCase().includes(low));
      listBox.innerHTML = hits.length
        ? hits.map(b => `<button type="button" data-id="${esc(b.id)}" class="${b.id === curMod ? 'on' : ''}"${b.locked ? ' disabled title="Locked: opens only in theWord"' : ''}><span>${esc(b.title || b.abbr || b.name)}</span></button>`).join('')
        : '<div class="hint" style="padding:8px 10px">No matching modules.</div>';
      const curBtn = listBox.querySelector('button.on');
      if (curBtn) curBtn.scrollIntoView({ block: 'nearest' });
    };
    draw('');
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(r.left, innerWidth - m.offsetWidth - 6)) + 'px';
    m.style.top = Math.max(6, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 6)) + 'px';
    const off = () => { m.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', key, true); };
    const away = e => { if (!m.contains(e.target) && (!anchor || !anchor.contains(e.target))) off(); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); off(); } };
    if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, anchor, off);
    setTimeout(() => { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', key, true); }, 0);
    const inp = m.querySelector('.bm-mfind');
    inp.oninput = () => draw(inp.value);
    listBox.onclick = e => {
      const b = e.target.closest('button[data-id]');
      if (!b || b.disabled) return;
      off();
      openModule(i, b.dataset.id, null, true);
    };
    inp.focus();
  }

  function toggleSide(i, force) {
    const sec = paneEls[i]; if (!sec) return;
    const split = sec.querySelector('.bmsplit');
    const btn = sec.querySelector('.bmsidebtn');
    const items = list();
    const open = force != null ? !!force : (split ? split.classList.contains('bm-noside') : true);
    if (split) split.classList.toggle('bm-noside', !open);
    if (btn) btn.classList.toggle('on', open);
    if (items[i]) { items[i] = { ...items[i], sideOpen: open }; store([...items]); }
  }

  function buildPane(i) {
    const cfg = list()[i] || {};
    const sideOpen = cfg.sideOpen !== false;
    const sec = document.createElement('section');
    sec.className = 'tab bmview';
    sec.dataset.bmi = i;
    sec.innerHTML = `<div class="bmbar">
        <button type="button" class="lbtn bmsidebtn${sideOpen ? ' on' : ''}" title="Show or hide the list of topics" aria-label="Topic list">${TimotheosIcons.icon('sidebar', 16)}</button>
        <button type="button" class="lbtn bmback" title="Back to the topic you read before" aria-label="Back" disabled>${TimotheosIcons.icon('back', 16)}</button>
        <button type="button" class="lbtn bmprev" title="Previous topic in the list" aria-label="Previous topic" disabled>${TimotheosIcons.icon('prev', 16)}</button>
        <button type="button" class="lbtn bmnext" title="Next topic in the list" aria-label="Next topic" disabled>${TimotheosIcons.icon('next', 16)}</button>
        <button type="button" class="lbtn bmtoday hidden" title="Today's reading" aria-label="Today's reading">${TimotheosIcons.icon('study', 16)}</button>
        <span class="lsep"></span>
        <button type="button" class="lbtn bmspeak" title="Read this topic aloud (again: stop)" aria-label="Read aloud" disabled>${TimotheosIcons.icon('speaker', 16)}</button>
        <button type="button" class="lbtn bmcopy" title="Copy this topic" aria-label="Copy topic" disabled>${TimotheosIcons.icon('copy', 15)}</button>
        <button type="button" class="lbtn bmprint" title="Print this topic" aria-label="Print" disabled>${TimotheosIcons.icon('print', 16)}</button>
        <button type="button" class="lbtn bmexport" title="Export topics (.docx, .rtf, .html, .txt)" aria-label="Export topics" disabled>${TimotheosIcons.icon('import', 16)}</button>
        <button type="button" class="lbtn bminfo" title="Properties of this module (view and edit)" aria-label="Properties" disabled>${TimotheosIcons.icon('info', 16)}</button>
        <button type="button" class="lbtn bmcompress" title="Make this module file smaller" aria-label="Compress module" disabled>${TimotheosIcons.icon('compress', 16)}</button>
        <span class="lsep"></span>
        <button type="button" class="lbtn bmzout" title="Smaller text (Ctrl + mouse wheel down)" aria-label="Smaller text">${TimotheosIcons.icon('textDown', 15)}</button>
        <button type="button" class="lbtn bmzin" title="Larger text (Ctrl + mouse wheel up)" aria-label="Larger text">${TimotheosIcons.icon('textUp', 15)}</button>
        <button type="button" class="lbtn bmfcolor" title="Font colour" aria-label="Font colour">${TimotheosIcons.icon('fontColor', 15)}<i class="bar"></i></button>
        <button type="button" class="lbtn bmfont" title="Font of this panel" aria-label="Font">${TimotheosIcons.icon('type', 15)}</button>
        <button type="button" class="lbtn bmbg" title="Background colour" aria-label="Background colour">${TimotheosIcons.icon('verseBg', 15)}<i class="bar"></i></button>
        <button type="button" class="lbtn bmalign" title="Alignment and line spacing" aria-label="Alignment and line spacing">${window.TimotheosAlign ? TimotheosAlign.icon(cfg.align || 'left', 15) : TimotheosIcons.icon('menu', 15)}</button>
        <button type="button" class="lbtn bmpen" title="Highlighter: choose a colour, then select text" aria-label="Highlighter">${TimotheosIcons.icon('highlighter', 15)}<i class="bar"></i></button>
        <button type="button" class="lbtn bmul" title="Underline: choose a style and colour, then select text" aria-label="Underline">${TimotheosIcons.icon('underline', 15)}<i class="bar"></i></button>
        <span class="grow"></span>
        <button type="button" class="lbtn grabbtn bmgrab" data-grab="bm" title="Drag to scroll: when on, hold the left mouse button on the text and drag to scroll it (Shift+drag selects text; the middle button always drags)" aria-label="Drag to scroll" aria-pressed="false">${TimotheosIcons.icon('hand', 15)}</button>
      </div>
      <div class="bmsplit${sideOpen ? '' : ' bm-noside'}">
        <div class="bmside">
          <input class="bmfilter" type="search" placeholder="Find a topic…" spellcheck="false">
          <ul class="topics bmtopics" tabindex="0" aria-label="Topics"></ul>
          <div class="libcount small bmcount"></div>
        </div>
        <div class="lsplitter bmsplitter" title="Drag to resize topic list"></div>
        <div class="bmbody lookup"><p class="hint">Click the module title in the bar above to pick any book in your library.</p></div>
      </div>`;
    paneEls.push(sec);
    runState.push({ mod: cfg.mod || null, curSubj: '', topics: [], curTid: cfg.tid || null, history: [] });

    const idx = () => +sec.dataset.bmi;
    sec.querySelector('.bmsidebtn').onclick = () => toggleSide(idx());
    sec.querySelector('.bmtoday').onclick = () => { const k = idx(), rs = runState[k]; if (rs && rs.mod) openModule(k, rs.mod, null, true); };
    sec.querySelector('.bmspeak').onclick = e => {
      const k = idx(), rs = runState[k];
      if (rs && rs.mod && window.TimotheosSpeech) TimotheosSpeech.speakTopic(e.currentTarget, sec.querySelector('.bmbody'), rs.mod);
    };
    sec.querySelector('.bmcopy').onclick = () => {
      const b = sec.querySelector('.bmbody');
      if (b && window.api && api.copyText) api.copyText(b.innerText, b.innerHTML).then(() => { if (window.TimotheosStudy) TimotheosStudy.flash('Copied'); });
    };
    sec.querySelector('.bmprint').onclick = () => {
      if (window.TimotheosTools) TimotheosTools.printTopic(sec.querySelector('.bmbody .entry'));
    };
    sec.querySelector('.bmexport').onclick = () => {
      const k = idx(), rs = runState[k];
      if (rs && rs.mod && window.TimotheosTools) TimotheosTools.exportTopics({ id: rs.mod, topics: rs.topics, curTid: rs.curTid, curSubject: rs.curSubj });
    };
    sec.querySelector('.bminfo').onclick = () => { const k = idx(), rs = runState[k]; if (rs && rs.mod && window.TimotheosProps) TimotheosProps.open(rs.mod); };
    sec.querySelector('.bmcompress').onclick = () => { const k = idx(), rs = runState[k]; if (rs && rs.mod && window.TimotheosProps) TimotheosProps.open(rs.mod, 'file'); };
    sec.querySelector('.bmzout').onclick = () => { if (typeof zoomPanel === 'function') zoomPanel('bm' + idx(), -1); };
    sec.querySelector('.bmzin').onclick = () => { if (typeof zoomPanel === 'function') zoomPanel('bm' + idx(), 1); };
    sec.querySelector('.bmfcolor').onclick = e => {
      const k = idx(), cfg0 = list()[k] || {};
      if (window.TimotheosViewUI) TimotheosViewUI.colorMenu(e.currentTarget, 'Font colour of this panel', cfg0.color, c => patchCfg(k, { color: c || null }));
    };
    sec.querySelector('.bmbg').onclick = e => {
      const k = idx(), cfg0 = list()[k] || {};
      if (window.TimotheosViewUI) TimotheosViewUI.colorMenu(e.currentTarget, 'Background colour of this panel', cfg0.bg, c => patchCfg(k, { bg: c || null }));
    };
    sec.querySelector('.bmfont').onclick = e => {
      const k = idx(), cfg0 = list()[k] || {};
      const fonts = window.TimotheosOptions && TimotheosOptions.fonts ? TimotheosOptions.fonts() : [];
      if (typeof paneMenu !== 'function') return;
      paneMenu(e.currentTarget, `<div class="mh">Font of this panel</div><select class="bvfont" size="12"><option value="">As in Options</option>${fonts.map(f => `<option value="${esc(f)}" style="font-family:'${esc(String(f).replace(/['\\]/g, ''))}'"${f === cfg0.font ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>`, m => {
        const s = m.querySelector('select'); if (!cfg0.font) s.value = '';
        s.onchange = () => patchCfg(k, { font: s.value || null });
      });
    };
    sec.querySelector('.bmalign').onclick = e => {
      const k = idx();
      if (typeof paneMenu !== 'function' || !window.TimotheosAlign) return;
      const lhNow = () => +((list()[k] || {}).lh || (window.TimotheosOptions && TimotheosOptions.appearance().lineH) || 1.65);
      const cur = list()[k] || {};
      paneMenu(e.currentTarget, `<div class="mh">Formatting</div>
        ${TimotheosAlign.row(cur.align || 'left')}
        <div class="alignrow lhrow" role="group" aria-label="Line spacing"><span>Line spacing</span><button type="button" data-lh="-1" title="Less space between lines" aria-label="Less line spacing">−</button><b class="lhv">${lhNow().toFixed(2)}</b><button type="button" data-lh="1" title="More space between lines" aria-label="More line spacing">+</button><button type="button" data-lh="0" class="lhdef${cur.lh ? '' : ' on'}" title="The line spacing set in Options › Fonts">Default</button></div>
        <div class="msep"></div><button type="button" data-reset>Reset formatting</button>`, m => {
        m.addEventListener('click', ev => {
          const al = ev.target.closest('button[data-al]');
          if (al) { patchCfg(k, { align: al.dataset.al === 'left' ? null : al.dataset.al }); m.querySelectorAll('[data-al]').forEach(x => x.classList.toggle('on', x === al)); return; }
          const lb = ev.target.closest('button[data-lh]');
          if (lb) {
            const d = +lb.dataset.lh;
            const val = d ? Math.round(Math.min(2.6, Math.max(1.1, lhNow() + d * 0.05)) * 100) / 100 : null;
            patchCfg(k, { lh: val });
            const c2 = list()[k] || {};
            m.querySelector('.lhv').textContent = lhNow().toFixed(2);
            m.querySelector('.lhdef').classList.toggle('on', !c2.lh);
            return;
          }
          if (ev.target.closest('[data-reset]')) { patchCfg(k, { font: null, color: null, bg: null, align: null, lh: null }); m.remove(); }
        });
      });
    };
    sec.querySelector('.bmpen').onclick = e => { if (window.TimotheosViewUI) TimotheosViewUI.penMenu(e.currentTarget); };
    sec.querySelector('.bmul').onclick = e => { if (window.TimotheosViewUI) TimotheosViewUI.underlineMenu(e.currentTarget); };
    sec.querySelector('.bmback').onclick = () => {
      const k = idx(), rs = runState[k];
      if (!rs || rs.history.length < 2) return;
      rs.history.pop();
      const prev = rs.history[rs.history.length - 1];
      if (prev.mod !== rs.mod) openModule(k, prev.mod, prev.tid, false);
      else showTopic(k, prev.tid, false, prev.anchor);
    };
    sec.querySelector('.bmprev').onclick = () => {
      const k = idx(), rs = runState[k]; if (!rs || !rs.topics.length) return;
      const cur = rs.topics.findIndex(x => x.id === rs.curTid);
      if (cur > 0) showTopic(k, rs.topics[cur - 1].id, true);
    };
    sec.querySelector('.bmnext').onclick = () => {
      const k = idx(), rs = runState[k]; if (!rs || !rs.topics.length) return;
      const cur = rs.topics.findIndex(x => x.id === rs.curTid);
      if (cur >= 0 && cur < rs.topics.length - 1) showTopic(k, rs.topics[cur + 1].id, true);
    };
    let fltTimer = null;
    sec.querySelector('.bmfilter').oninput = () => {
      clearTimeout(fltTimer);
      fltTimer = setTimeout(async () => {
        const k = idx(), rs = runState[k]; if (!rs || !rs.mod) return;
        const q = sec.querySelector('.bmfilter').value.trim();
        renderTopics(k, q ? await api.bookSearch(rs.mod, q) : rs.topics);
      }, 180);
    };
    const spl = sec.querySelector('.bmsplitter'), split = sec.querySelector('.bmsplit');
    if (spl && split) {
      spl.addEventListener('pointerdown', e => {
        e.preventDefault();
        spl.setPointerCapture(e.pointerId);
        const r = split.getBoundingClientRect();
        const move = ev => {
          const w = Math.max(120, Math.min(r.width - 140, Math.round(ev.clientX - r.left)));
          split.style.gridTemplateColumns = `${w}px 6px minmax(0, 1fr)`;
        };
        const up = () => { spl.removeEventListener('pointermove', move); spl.removeEventListener('pointerup', up); };
        spl.addEventListener('pointermove', move);
        spl.addEventListener('pointerup', up);
      });
    }
    const title = labelOf(cfg.mod);
    const panel = { id: 'bm' + i, title, icon: 'book', cap: 'lib', el: sec };
    if (window.TimotheosDock) TimotheosDock.add(panel);
    syncTitle(i, title);
    applyLook(i);
    if (window.TimotheosGrabRefresh) TimotheosGrabRefresh();
    return sec;
  }

  function ensurePanes() {
    const items = list();
    while (paneEls.length > items.length) {
      const k = paneEls.length - 1;
      paneEls.pop(); runState.pop();
      if (window.TimotheosDock) TimotheosDock.remove('bm' + k);
    }
    while (paneEls.length < items.length) buildPane(paneEls.length);
    paneEls.forEach((sec, i) => {
      sec.dataset.bmi = i;
      const cfg = items[i] || {};
      syncTitle(i, labelOf(cfg.mod));
      applyLook(i);
    });
  }

  async function add(modId, targetRect) {
    if (targetRect && window.TimotheosDock && TimotheosDock.setNextRect) TimotheosDock.setNextRect(targetRect);
    const items = list();
    const pick = modId || (allLibraryBooks()[0] && allLibraryBooks()[0].id) || null;
    const next = [...items, { mod: pick, tid: null, sideOpen: true }];
    store(next);
    ensurePanes();
    const i = next.length - 1;
    if (pick) await openModule(i, pick, null, false);
    return i;
  }

  function close(i) {
    const cur = list();
    if (i < 0 || i >= cur.length) return;
    if (window.TimotheosDock && TimotheosDock.closeBookModView) TimotheosDock.closeBookModView(i, cur.length);
    const next = cur.filter((_, k) => k !== i);
    paneEls.splice(i, 1);
    runState.splice(i, 1);
    paneEls.forEach((sec, k) => { sec.dataset.bmi = k; });
    store(next);
    ensurePanes();
  }

  async function refreshAll() {
    const items = list();
    ensurePanes();
    for (let i = 0; i < items.length; i++) {
      const cfg = items[i];
      if (!cfg || !cfg.mod) {
        const first = allLibraryBooks()[0];
        if (first) await openModule(i, first.id, null, false);
        continue;
      }
      if (!runState[i] || runState[i].mod !== cfg.mod || !runState[i].topics.length) {
        await openModule(i, cfg.mod, cfg.tid || null, false);
      } else {
        syncTitle(i, labelOf(cfg.mod));
      }
    }
  }

  return {
    isBookMod,
    ensurePanes,
    add,
    close,
    openModule,
    openModulePicker,
    refreshAll,
    syncLooks: () => paneEls.forEach((_, i) => applyLook(i)),
    snapshot: () => JSON.parse(JSON.stringify(list())),
    restore: async snap => { store(Array.isArray(snap) ? snap : []); await refreshAll(); }
  };
})();

window.TimotheosBookViews = TimotheosBookViews;
window.TimotheosNewBookModIn = rect => TimotheosBookViews.add(null, rect);
