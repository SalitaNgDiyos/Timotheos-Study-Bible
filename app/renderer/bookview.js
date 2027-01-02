/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* global api, state, save, esc, sanitize, TimotheosDock, TimotheosIcons, TimotheosTools, TimotheosColorAdjust, TimotheosSpeech, TimotheosProps, TimotheosStudy, TimotheosViewUI, TimotheosOptions, TimotheosAlign, paneMenu, zoomPanel */
// Multi-instance "Book Module" panels: each panel picks any book/module from the library without categories,
// shows the active module's title in its top bar, and omits the duplicate in-body topic/module header.

const TimotheosBookViews = (() => {
  const paneEls = [];
  const runState = []; // per-pane { mod, curSubj, topics, curTid, history }
  let activeIdx = 0;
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
      if (cfg.lh) {
        bodyEl.style.lineHeight = String(cfg.lh);
        bodyEl.style.setProperty('--bm-lh', String(cfg.lh));
        bodyEl.dataset.lh = '1';
      } else {
        bodyEl.style.removeProperty('line-height');
        bodyEl.style.removeProperty('--bm-lh');
        delete bodyEl.dataset.lh;
      }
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
    const sec = paneEls[i];
    const pid = (sec && sec.dataset && sec.dataset.panel) || ('bm' + i);
    if (window.TimotheosDock) {
      TimotheosDock.retitle('bm' + i, lbl);
      if (pid !== 'bm' + i) TimotheosDock.retitle(pid, lbl);
    }
    document.querySelectorAll(`.dcap .bmbible[data-bm-idx="${i}"]`).forEach(x => { x.textContent = lbl; });
    const grp = sec && sec.closest && sec.closest('.dgroup');
    if (grp) {
      const btn = grp.querySelector('.dcap .bmbible');
      if (btn) { btn.dataset.bmIdx = String(i); btn.textContent = lbl; }
    }
  }

  function bmOpenSet(mod) {
    if (window.TimotheosTopicMenu && TimotheosTopicMenu.openSet) return TimotheosTopicMenu.openSet(mod);
    const all = (state && state.settings && state.settings.libOpen) || {};
    return new Set((all[mod] || []).map(String));
  }
  function bmKeepOpen(mod, set) {
    if (window.TimotheosTopicMenu && TimotheosTopicMenu.keepOpen) return TimotheosTopicMenu.keepOpen(mod, set);
    const all = Object.assign({}, (state && state.settings && state.settings.libOpen) || {});
    all[mod] = [...set].slice(-2000);
    const keys = Object.keys(all); if (keys.length > 60) delete all[keys[0]];
    save({ libOpen: all });
  }
  function foldBranch(li, open) {
    li.classList.toggle('open', open);
    li.setAttribute('aria-expanded', open ? 'true' : 'false');
    const d = +li.dataset.depth;
    const shut = [];
    for (let n = li.nextElementSibling; n && n.dataset.depth != null && +n.dataset.depth > d; n = n.nextElementSibling) {
      const nd = +n.dataset.depth;
      while (shut.length && shut[shut.length - 1] >= nd) shut.pop();
      n.hidden = !open || shut.length > 0;
      if (n.classList.contains('parent') && !n.classList.contains('open')) shut.push(nd);
    }
  }
  function setBranch(i, li, open, remember = true) {
    if (!li || !li.classList.contains('parent') || li.classList.contains('open') === open) return;
    foldBranch(li, open);
    const rs = runState[i];
    if (remember && rs && rs.mod && !li.closest('ul').classList.contains('found')) {
      const s = bmOpenSet(rs.mod);
      if (open) s.add(li.dataset.tid); else s.delete(li.dataset.tid);
      bmKeepOpen(rs.mod, s);
    }
  }
  function revealTopic(i, li) {
    if (!li) return;
    const chain = [];
    let d = +li.dataset.depth;
    for (let p = li.previousElementSibling; p && d > 0; p = p.previousElementSibling) {
      if (p.dataset.depth != null && +p.dataset.depth < d) { chain.unshift(p); d = +p.dataset.depth; }
    }
    for (const p of chain) setBranch(i, p, true);
  }
  function stepVisibleTopic(i, delta) {
    const sec = paneEls[i]; if (!sec) return;
    const rows = [...sec.querySelectorAll('.bmtopics li[data-tid]')].filter(li => !li.hidden);
    if (!rows.length) return;
    const cur = rows.findIndex(li => li.classList.contains('cur'));
    const nextIdx = cur < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, cur + delta));
    const li = rows[nextIdx];
    if (!li) return;
    const tid = isNaN(+li.dataset.tid) ? li.dataset.tid : +li.dataset.tid;
    showTopic(i, tid, true);
  }

  function renderTopics(i, items, maxRender = 500, startAt = 0) {
    const sec = paneEls[i], rs = runState[i];
    if (!sec || !rs) return;
    const ul = sec.querySelector('.bmtopics');
    const cnt = sec.querySelector('.bmcount');
    const flt = sec.querySelector('.bmfilter');
    if (!ul) return;
    const listArr = Array.isArray(items) ? items : [];
    ul.innerHTML = '';
    const ids = new Set(listArr.map(t => t.id));
    const kids = new Map();
    for (const t of listArr) if (t.pid && ids.has(t.pid)) (kids.get(t.pid) || kids.set(t.pid, []).get(t.pid)).push(t);
    const roots = listArr.filter(t => !t.pid || !ids.has(t.pid));
    const from = Math.max(0, Math.min(startAt || 0, Math.max(0, roots.length - 1)));
    const slice = roots.slice(from, from + maxRender);
    const flat = kids.size === 0;
    const found = !!(flt && flt.value || '').trim();
    ul.classList.toggle('outline', !flat);
    ul.classList.toggle('found', found);
    ul.setAttribute('role', flat ? 'listbox' : 'tree');
    const opened = found ? null : bmOpenSet(rs.mod);
    const lines = [];
    const addNode = (t, depth) => {
      const li = document.createElement('li');
      li.dataset.tid = t.id;
      li.dataset.depth = depth;
      li.textContent = t.subject || '(untitled)';
      li.title = t.subject || '';
      if (String(t.id) === String(rs.curTid)) li.classList.add('cur');
      li.style.paddingLeft = (6 + Math.min(depth, 12) * 14 + (flat ? 0 : 16)) + 'px';
      li.style.setProperty('--ind', (4 + Math.min(depth, 12) * 14) + 'px');
      const k = kids.get(t.id);
      if (k) {
        li.classList.add('parent');
        li.dataset.n = k.length;
        if (found || (opened && opened.has(String(t.id)))) li.classList.add('open');
        li.setAttribute('aria-expanded', li.classList.contains('open') ? 'true' : 'false');
      }
      li.onclick = e => {
        const arrow = li.classList.contains('parent') && e.clientX - li.getBoundingClientRect().left < parseInt(li.style.paddingLeft, 10);
        if (arrow) { setBranch(i, li, !li.classList.contains('open')); return; }
        setBranch(i, li, true);
        showTopic(i, t.id, true);
      };
      lines.push(li);
      if (depth < 40) for (const c of k || []) addNode(c, depth + 1);
    };
    if (from > 0) {
      const prev = document.createElement('li');
      prev.className = 'hint';
      prev.textContent = `Show earlier topics… (${from.toLocaleString()} above)`;
      prev.onclick = () => renderTopics(i, listArr, maxRender, Math.max(0, from - 500));
      ul.appendChild(prev);
    }
    for (const t of slice) addNode(t, 0);
    ul.append(...lines);
    if (!flat) {
      const shut = [];
      for (const li of lines) {
        const d = +li.dataset.depth;
        while (shut.length && shut[shut.length - 1] >= d) shut.pop();
        li.hidden = shut.length > 0;
        if (li.classList.contains('parent') && !li.classList.contains('open')) shut.push(d);
      }
    }
    if (from + slice.length < roots.length) {
      const more = document.createElement('li');
      more.className = 'hint';
      more.textContent = `Show next 500… (${(roots.length - from - slice.length).toLocaleString()} more)`;
      more.onclick = () => renderTopics(i, listArr, maxRender + 500, from);
      ul.appendChild(more);
    }
    if (cnt) {
      const curInfo = (state.modules.books || []).find(b => b.id === rs.mod) || {};
      const q = (flt && flt.value || '').trim();
      if (!q && curInfo.totalTopics && curInfo.totalTopics > listArr.length) {
        cnt.textContent = `Showing ${slice.length.toLocaleString()} of ~${curInfo.totalTopics.toLocaleString()} topics (use Filter to search)`;
      } else {
        cnt.textContent = !listArr.length ? 'No topics'
          : flat ? `${listArr.length.toLocaleString()} topic${listArr.length === 1 ? '' : 's'}`
          : `${roots.length.toLocaleString()} topic${roots.length === 1 ? '' : 's'}, ${listArr.length.toLocaleString()} entries in all`;
      }
    }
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
    for (const sel of ['.bmexport', '.bminfo', '.bmcompress', '.bmdelmod']) { const b = sec.querySelector(sel); if (b) b.disabled = !hasMod; }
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
      const normHead = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().replace(/[:.\-–—]+$/, '').toLowerCase();
      const leadChunk = styled.replace(/^\s*(?:<(?:style|script)\b[^>]*>[\s\S]*?<\/(?:style|script)>)+/i, '').match(/^\s*<(?:h[1-6]|p|div|b|strong)[^>]*>([\s\S]*?)<\/(?:h[1-6]|p|div|b|strong)>/i);
      const dupHead = !!(t.subject && leadChunk && normHead(leadChunk[1]) === normHead(t.subject));
      const showHead = !!(t.subject && t.includeTopic !== false && !dupHead);
      bodyEl.innerHTML = `<div class="entry" data-subject="${esc(t.subject || '')}">${showHead ? `<h4 class="topic-head">${esc(t.subject)}</h4>` : ''}${styled}</div>`;
      if (window.TimotheosTools) TimotheosTools.applyMarks(bodyEl);
      if (window.TimotheosModules && TimotheosModules.enhanceHcfStreams) TimotheosModules.enhanceHcfStreams(bodyEl);
      applyLook(i);
      bodyEl.scrollTop = 0;
      if (window.TimotheosTv && TimotheosTv.onBookTopicChanged) {
        TimotheosTv.onBookTopicChanged({ modId: rs.mod, topic: t.subject || '', modTitle: rs.title || labelOf(rs.mod), bodyEl, scrollEl: bodyEl });
      }
      if (!bodyEl._tvScrollWired) {
        bodyEl._tvScrollWired = true;
        bodyEl.addEventListener('scroll', () => {
          if (window.TimotheosTv && TimotheosTv.onBookScrolled) {
            TimotheosTv.onBookScrolled({ topic: rs.curSubj || '', modTitle: rs.title || labelOf(rs.mod), bodyEl, scrollEl: bodyEl });
          }
        }, { passive: true });
      }
      if (effectiveAnchor) {
        const startName = String(effectiveAnchor).replace(/-.*$/, '');
        const trg = bodyEl.querySelector(`[id="bkm:${CSS.escape(startName)}"]`) || bodyEl.querySelector(`[id="bkm:${CSS.escape(effectiveAnchor)}"]`);
        if (trg) trg.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    }
    sec.querySelectorAll('.bmtopics li.cur').forEach(x => x.classList.remove('cur'));
    const findLi = () => sec.querySelector(`.bmtopics li[data-tid="${CSS.escape(String(tid))}"]`) || sec.querySelector(`.bmtopics li[data-tid="${CSS.escape(String(effectiveTid))}"]`);
    let curLi = findLi();
    if (!curLi && Array.isArray(rs.topics) && rs.topics.length) {
      const byId = new Map(rs.topics.map(x => [String(x.id), x]));
      let root = byId.get(String(effectiveTid)) || byId.get(String(tid));
      let guard = 0;
      while (root && root.pid && byId.has(String(root.pid)) && guard++ < 40) root = byId.get(String(root.pid));
      if (root) {
        const roots = rs.topics.filter(x => !x.pid || !byId.has(String(x.pid)));
        const rIdx = roots.findIndex(x => String(x.id) === String(root.id));
        if (rIdx >= 0) {
          renderTopics(i, rs.topics, 500, Math.max(0, rIdx - 120));
          curLi = findLi();
        }
      }
    }
    if (curLi) { revealTopic(i, curLi); curLi.classList.add('cur'); curLi.scrollIntoView({ block: 'center', inline: 'nearest' }); }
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
    rs.title = info.title || info.abbr || (m && m.name) || 'Book Module';
    rs.topics = await api.bookTopics(modId).catch(() => []);
    const items = list();
    if (items[i]) { items[i] = { ...items[i], mod: modId }; store([...items]); }
    syncTitle(i, rs.title);
    const tb = sec.querySelector('.bmtoday');
    if (tb) tb.classList.toggle('hidden', info.kind !== 'devotional');
    const ubar = sec.querySelector('.bmuser');
    if (ubar) {
      ubar.classList.toggle('hidden', !info.user);
      if (window.TimotheosSideOvf && TimotheosSideOvf.hfit) requestAnimationFrame(() => TimotheosSideOvf.hfit(sec.querySelector('.bmbar')));
      const subBtn = sec.querySelector('.bmaddsub');
      if (subBtn) subBtn.classList.toggle('hidden', info.kind !== 'book');
    }
    const flt = sec.querySelector('.bmfilter');
    if (flt) flt.value = '';
    renderTopics(i, rs.topics);
    let pickTid = tid;
    if (pickTid != null && rs.topics.length && !rs.topics.some(t => String(t.id) === String(pickTid))) pickTid = null;
    if (pickTid == null && info.kind === 'devotional') {
      const d = new Date();
      const td = await api.devotionsToday(d.getMonth() + 1, d.getDate()).catch(() => []);
      const mine = (td || []).find(x => x.id === modId);
      if (mine && mine.topics && mine.topics[0]) pickTid = mine.topics[0].id;
    }
    const canSync = info.kind === 'commentary' || !!info.hasVerseSync;
    const syncBtn = sec.querySelector('.bmsync');
    if (syncBtn) {
      const on = (list()[i] || {}).sync !== false;
      syncBtn.classList.toggle('hidden', !canSync);
      syncBtn.classList.toggle('on', on);
      syncBtn.setAttribute('aria-pressed', String(on));
    }
    if (pickTid == null && canSync && state && state.ref) {
      const { b, c, v } = state.ref;
      const hit = (await api.commentaries(b, c, v).catch(() => [])).find(x => x.id === modId);
      if (hit && hit.hit) pickTid = hit.hit.id;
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
    if (split) {
      split.classList.toggle('bm-noside', !open);
      const w = items[i] && items[i].sideW;
      split.style.gridTemplateColumns = open ? (w ? `${Math.round(w)}px 6px minmax(0, 1fr)` : '') : 'minmax(0, 1fr)';
    }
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
        <button type="button" class="lbtn bmsync hidden" title="Sync with Bible: follow the active Bible verse automatically" aria-label="Sync with Bible" aria-pressed="true">${TimotheosIcons.icon('link', 15)}</button>
        <span class="lsep"></span>
        <button type="button" class="lbtn bmspeak" title="Read this topic aloud (again: stop)" aria-label="Read aloud" disabled>${TimotheosIcons.icon('speaker', 16)}</button>
        <button type="button" class="lbtn bmvoice tts-dd" title="Switch Read Aloud voice" aria-label="Switch Read Aloud voice">▾</button>
        <button type="button" class="lbtn bmcopy" title="Copy this topic" aria-label="Copy topic" disabled>${TimotheosIcons.icon('copy', 15)}</button>
        <button type="button" class="lbtn bmprint" title="Print this topic" aria-label="Print" disabled>${TimotheosIcons.icon('print', 16)}</button>
        <button type="button" class="lbtn bmexport" title="Export topics (.docx, .rtf, .html, .txt)" aria-label="Export topics" disabled>${TimotheosIcons.icon('import', 16)}</button>
        <button type="button" class="lbtn bminfo" title="Properties of this module (view and edit)" aria-label="Properties" disabled>${TimotheosIcons.icon('info', 16)}</button>
        <button type="button" class="lbtn bmcompress" title="Make this module file smaller" aria-label="Compress module" disabled>${TimotheosIcons.icon('compress', 16)}</button>
        <button type="button" class="lbtn bmdelmod" title="Delete this module file…" aria-label="Delete module" disabled>${TimotheosIcons.icon('trash', 15)}</button>
        <span class="lsep"></span>
        <button type="button" class="lbtn bmzout" title="Smaller text (Ctrl + mouse wheel down)" aria-label="Smaller text">${TimotheosIcons.icon('textDown', 15)}</button>
        <button type="button" class="lbtn bmzin" title="Larger text (Ctrl + mouse wheel up)" aria-label="Larger text">${TimotheosIcons.icon('textUp', 15)}</button>
        <button type="button" class="lbtn bmfcolor" title="Font colour" aria-label="Font colour">${TimotheosIcons.icon('fontColor', 15)}<i class="bar"></i></button>
        <button type="button" class="lbtn bmfont" title="Font of this panel" aria-label="Font">${TimotheosIcons.icon('type', 15)}</button>
        <button type="button" class="lbtn bmbg" title="Background colour" aria-label="Background colour">${TimotheosIcons.icon('verseBg', 15)}<i class="bar"></i></button>
        <button type="button" class="lbtn bmalign" title="Alignment and line spacing" aria-label="Alignment and line spacing">${window.TimotheosAlign ? TimotheosAlign.icon(cfg.align || 'left', 15) : TimotheosIcons.icon('menu', 15)}</button>
        <button type="button" class="lbtn bmpen" title="Highlighter: choose a colour, then select text" aria-label="Highlighter">${TimotheosIcons.icon('highlighter', 15)}<i class="bar"></i></button>
        <button type="button" class="lbtn bmul" title="Underline: choose a style and colour, then select text" aria-label="Underline">${TimotheosIcons.icon('underline', 15)}<i class="bar"></i></button>
        <span class="bmuser hidden"><span class="lsep"></span>
          <button type="button" class="lbtn bmaddtopic" title="New topic" aria-label="New topic">${TimotheosIcons.icon('plus', 15)}</button>
          <button type="button" class="lbtn bmaddsub" title="New child sub-topic" aria-label="New sub-topic">${TimotheosIcons.icon('subTopic', 15)}</button>
          <button type="button" class="lbtn bmedittopic" title="Edit this topic" aria-label="Edit topic">${TimotheosIcons.icon('edit', 15)}</button>
          <button type="button" class="lbtn bmrentopic" title="Rename this topic" aria-label="Rename topic">${TimotheosIcons.icon('type', 15)}</button>
          <button type="button" class="lbtn bmmoveup" title="Move topic up" aria-label="Move topic up">${TimotheosIcons.icon('up', 14)}</button>
          <button type="button" class="lbtn bmmovedown" title="Move topic down" aria-label="Move topic down">${TimotheosIcons.icon('down', 14)}</button>
          <button type="button" class="lbtn bmdeltopic" title="Delete this topic" aria-label="Delete topic">${TimotheosIcons.icon('close', 14)}</button>
        </span>
        <span class="grow"></span>
        <button type="button" class="lbtn grabbtn bmgrab" data-grab="bm" title="Drag to scroll: when on, hold the left mouse button on the text and drag to scroll it (Shift+drag selects text; the middle button always drags)" aria-label="Drag to scroll" aria-pressed="false">${TimotheosIcons.icon('hand', 15)}</button>
      </div>
      <div class="bmsplit${sideOpen ? '' : ' bm-noside'}"${cfg.sideW ? ` style="grid-template-columns:${Math.round(cfg.sideW)}px 6px minmax(0, 1fr)"` : ''}>
        <div class="bmside">
          <input class="bmfilter" type="search" placeholder="Find a topic…" spellcheck="false">
          <ul class="topics bmtopics" tabindex="0" aria-label="Topics"></ul>
          <div class="libcount small bmcount"></div>
        </div>
        <div class="lsplitter bmsplitter" title="Drag to resize topic list (double-click to reset)"></div>
        <div class="bmbody lookup"><p class="hint">Click the module title in the bar above to pick any book in your library.</p></div>
      </div>`;
    paneEls.push(sec);
    runState.push({ mod: cfg.mod || null, curSubj: '', topics: [], curTid: cfg.tid || null, history: [] });

    const idx = () => +sec.dataset.bmi;
    sec.addEventListener('pointerdown', () => { activeIdx = idx(); }, true);
    sec.querySelector('.bmsidebtn').onclick = () => toggleSide(idx());
    sec.querySelector('.bmtoday').onclick = () => { const k = idx(), rs = runState[k]; if (rs && rs.mod) openModule(k, rs.mod, null, true); };
    const syncBtn = sec.querySelector('.bmsync');
    if (syncBtn) syncBtn.onclick = async () => {
      const k = idx(), rs = runState[k];
      const on = (list()[k] || {}).sync === false;
      patchCfg(k, { sync: on });
      syncBtn.classList.toggle('on', on);
      syncBtn.setAttribute('aria-pressed', String(on));
      if (on && rs && rs.mod && state && state.ref) {
        const cmtList = await api.commentaries(state.ref.b, state.ref.c, state.ref.v).catch(() => []);
        syncOneToBible(k, cmtList);
      }
    };
    sec.querySelector('.bmspeak').onclick = e => {
      const k = idx(), rs = runState[k];
      if (rs && rs.mod && window.TimotheosSpeech) TimotheosSpeech.speakTopic(e.currentTarget, sec.querySelector('.bmbody'), rs.mod);
    };
    sec.querySelector('.bmvoice').onclick = e => {
      const k = idx(), rs = runState[k];
      const m = rs && rs.mod ? state.infos.get(rs.mod) : null;
      if (window.TimotheosSpeech && TimotheosSpeech.openVoiceMenu) TimotheosSpeech.openVoiceMenu(e.currentTarget, { lang: m && m.lang });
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
    sec.querySelector('.bmdelmod').onclick = () => { const k = idx(), rs = runState[k]; if (rs && rs.mod && window.confirmAndDeleteModule) window.confirmAndDeleteModule(rs.mod); };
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
    sec.querySelector('.bmprev').onclick = () => stepVisibleTopic(idx(), -1);
    sec.querySelector('.bmnext').onclick = () => stepVisibleTopic(idx(), 1);
    const bmCurTid = () => { const rs = runState[idx()]; return rs ? rs.curTid : null; };
    sec.querySelector('.bmaddtopic').onclick = () => { const rs = runState[idx()]; if (rs && rs.mod && window.TimotheosModules) TimotheosModules.editUserTopicDialog(rs.mod, null, 0); };
    sec.querySelector('.bmaddsub').onclick = () => { const rs = runState[idx()]; if (rs && rs.mod && window.TimotheosModules) TimotheosModules.editUserTopicDialog(rs.mod, null, bmCurTid() || 0); };
    sec.querySelector('.bmedittopic').onclick = async () => {
      const rs = runState[idx()], tid = bmCurTid(); if (!rs || !rs.mod || tid == null || !window.TimotheosModules) return;
      const info = (state.modules.books || []).find(b => b.id === rs.mod) || {};
      if (info.kind === 'commentary') return TimotheosModules.editUserCommentaryDialog(rs.mod);
      const t = await api.bookTopic(rs.mod, tid);
      const meta = (rs.topics || []).find(x => String(x.id) === String(tid)) || {};
      if (t) TimotheosModules.editUserTopicDialog(rs.mod, Object.assign({}, meta, t), meta.pid || 0);
    };
    sec.querySelector('.bmrentopic').onclick = () => { const rs = runState[idx()], tid = bmCurTid(); if (rs && rs.mod && tid != null && window.TimotheosTopicMenu) TimotheosTopicMenu.rename(rs.mod, tid, rs.topics); };
    sec.querySelector('.bmmoveup').onclick = async () => { const rs = runState[idx()], tid = bmCurTid(); if (rs && rs.mod && tid != null) { await api.userModMoveTopic(rs.mod, tid, -1); if (window.TimotheosTopicMenu) await TimotheosTopicMenu.notifyModuleMutated(rs.mod, tid); } };
    sec.querySelector('.bmmovedown').onclick = async () => { const rs = runState[idx()], tid = bmCurTid(); if (rs && rs.mod && tid != null) { await api.userModMoveTopic(rs.mod, tid, 1); if (window.TimotheosTopicMenu) await TimotheosTopicMenu.notifyModuleMutated(rs.mod, tid); } };
    sec.querySelector('.bmdeltopic').onclick = async () => {
      const rs = runState[idx()], tid = bmCurTid(); if (!rs || !rs.mod || tid == null || !window.TimotheosModules) return;
      const meta = (rs.topics || []).find(x => String(x.id) === String(tid));
      if (await TimotheosModules.confirmBox('Delete topic', `Delete <b>${esc(meta ? meta.subject : String(tid))}</b>?`)) {
        await api.userModDeleteTopic(rs.mod, tid);
        if (window.TimotheosTopicMenu) await TimotheosTopicMenu.notifyModuleMutated(rs.mod, null);
      }
    };
    const ulEl = sec.querySelector('.bmtopics');
    ulEl.addEventListener('contextmenu', e => {
      const li = e.target.closest && e.target.closest('li[data-tid]');
      const rs = runState[idx()];
      if (!li || !rs || !rs.mod || !window.TimotheosTopicMenu) return;
      e.preventDefault();
      const tid = isNaN(+li.dataset.tid) ? li.dataset.tid : +li.dataset.tid;
      TimotheosTopicMenu.open({ modId: rs.mod, tid, topics: rs.topics, x: e.clientX, y: e.clientY, ul: ulEl });
    });
    ulEl.addEventListener('keydown', e => {
      const k = idx();
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.altKey) {
        const li = ulEl.querySelector('li.cur');
        if (li && li.classList.contains('parent')) { e.preventDefault(); e.stopPropagation(); setBranch(k, li, e.key === 'ArrowRight'); }
        return;
      }
      const d = { ArrowUp: -1, ArrowDown: 1, PageUp: -15, PageDown: 15, Home: -1e6, End: 1e6 }[e.key];
      if (d == null && e.key !== 'Enter') return;
      e.preventDefault(); e.stopPropagation();
      if (d != null) stepVisibleTopic(k, d);
    });
    sec.addEventListener('keydown', e => {
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); stepVisibleTopic(idx(), e.key === 'ArrowLeft' ? -1 : 1); }
    });
    const bmBodyEl = sec.querySelector('.bmbody');
    if (bmBodyEl) {
      bmBodyEl.addEventListener('click', async e => {
        if (!e.ctrlKey || e.altKey || e.shiftKey || e.button !== 0) return;
        if (e.target.closest('a, button, input, select, textarea, .menu')) return;
        if (String(window.getSelection ? window.getSelection() : '').trim()) return;
        if (!window.TimotheosModules || !TimotheosModules.wordAt) return;
        const w = TimotheosModules.wordAt(e);
        if (!w || w.length < 2) return;
        e.preventDefault();
        e.stopPropagation();
        const k = idx();
        const hit = await lookupWord(w, k);
        if (!hit && TimotheosModules.lookupWord) TimotheosModules.lookupWord(w);
      });
    }
    let fltTimer = null;
    sec.querySelector('.bmfilter').oninput = () => {
      clearTimeout(fltTimer);
      fltTimer = setTimeout(async () => {
        const k = idx(), rs = runState[k]; if (!rs || !rs.mod) return;
        const q = sec.querySelector('.bmfilter').value.trim();
        renderTopics(k, q ? await api.bookSearch(rs.mod, q) : rs.topics);
      }, 180);
    };
    const spl = sec.querySelector('.bmsplitter'), split = sec.querySelector('.bmsplit'), sideEl = sec.querySelector('.bmside');
    if (spl && split && sideEl) {
      spl.addEventListener('pointerdown', e => {
        e.preventDefault();
        try { spl.setPointerCapture(e.pointerId); } catch (_) {}
        const x0 = e.clientX, w0 = sideEl.offsetWidth;
        const maxW = () => Math.max(120, split.offsetWidth - 140);
        let lastW = w0;
        const move = ev => {
          lastW = Math.round(Math.max(120, Math.min(maxW(), w0 + ev.clientX - x0)));
          split.style.gridTemplateColumns = `${lastW}px 6px minmax(0, 1fr)`;
        };
        const up = () => {
          spl.removeEventListener('pointermove', move);
          spl.removeEventListener('pointerup', up);
          document.removeEventListener('pointerup', up);
          if (lastW !== w0) patchCfg(idx(), { sideW: lastW });
        };
        spl.addEventListener('pointermove', move);
        spl.addEventListener('pointerup', up);
        document.addEventListener('pointerup', up);
      });
      spl.addEventListener('dblclick', () => {
        split.style.gridTemplateColumns = '';
        patchCfg(idx(), { sideW: null });
      });
    }
    const title = labelOf(cfg.mod);
    const panel = { id: 'bm' + i, title, icon: 'book', cap: 'lib', el: sec };
    if (window.TimotheosDock) TimotheosDock.add(panel);
    syncTitle(i, title);
    applyLook(i);
    if (window.TimotheosGrabRefresh) TimotheosGrabRefresh();
    if (window.TimotheosSideOvf && TimotheosSideOvf.scan) requestAnimationFrame(() => TimotheosSideOvf.scan());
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
    const oldLen = cur.length;
    if (window.TimotheosDock && TimotheosDock.closeBookModView) TimotheosDock.closeBookModView(i, oldLen);
    const [closedEl] = paneEls.splice(i, 1);
    runState.splice(i, 1);
    if (closedEl && closedEl.parentNode) closedEl.remove();
    const next = cur.filter((_, k) => k !== i);
    paneEls.forEach((sec, k) => {
      sec.dataset.bmi = k;
      const ttl = labelOf((next[k] || {}).mod);
      if (window.TimotheosDock) TimotheosDock.register({ id: 'bm' + k, title: ttl, icon: 'book', cap: 'lib', el: sec });
    });
    store(next);
    if (window.TimotheosDock && TimotheosDock.remove) TimotheosDock.remove('bm' + (oldLen - 1));
    ensurePanes();
  }

  async function refreshAll(force = false) {
    const items = list();
    ensurePanes();
    for (let i = 0; i < items.length; i++) {
      const cfg = items[i];
      const stillThere = cfg && cfg.mod && allLibraryBooks().some(b => b.id === cfg.mod);
      if (!cfg || !cfg.mod || !stillThere) {
        const first = allLibraryBooks()[0];
        if (first) await openModule(i, first.id, null, false);
        else {
          if (runState[i]) { runState[i].mod = null; runState[i].topics = []; runState[i].curTid = null; }
          syncTitle(i, 'Book Module');
          updateButtons(i);
        }
        continue;
      }
      if (force || !runState[i] || runState[i].mod !== cfg.mod || !runState[i].topics.length) {
        await openModule(i, cfg.mod, cfg.tid || (runState[i] && runState[i].curTid) || null, false);
      } else {
        syncTitle(i, labelOf(cfg.mod));
      }
    }
  }

  async function onModuleMutated(modId, tid) {
    for (let i = 0; i < runState.length; i++) {
      if (runState[i] && runState[i].mod === modId) {
        await openModule(i, modId, tid != null ? tid : runState[i].curTid, false);
      }
    }
  }

  function visibleIndices() {
    const out = [];
    for (let i = 0; i < paneEls.length; i++) {
      const loc = window.TimotheosDock && TimotheosDock.located ? TimotheosDock.located('bm' + i) : null;
      if (!loc || !loc.hidden) out.push(i);
    }
    return out;
  }

  function hasOpen() {
    return visibleIndices().length > 0;
  }

  function setActive(i) {
    if (i >= 0 && i < paneEls.length) activeIdx = i;
  }

  async function openSearchHit(modId, tid, words) {
    const vis = visibleIndices();
    if (!vis.length) return null;
    // Prefer active Book Module if it already shows modId, else any visible Book Module showing modId,
    // else the active visible Book Module (switching it to modId so the user gets the hit right there).
    let target = (vis.includes(activeIdx) && runState[activeIdx] && runState[activeIdx].mod === modId)
      ? activeIdx
      : vis.find(i => runState[i] && runState[i].mod === modId);
    if (target == null) target = vis.includes(activeIdx) ? activeIdx : vis[0];
    activeIdx = target;
    await openModule(target, modId, tid, true);
    if (window.TimotheosDock && TimotheosDock.activate) TimotheosDock.activate('bm' + target);
    syncTitle(target, (runState[target] && runState[target].title) || labelOf(modId));
    const bodyEl = paneEls[target] && paneEls[target].querySelector('.bmbody');
    if (bodyEl && words && window.TimotheosBookSearch && TimotheosBookSearch.markIn) {
      TimotheosBookSearch.markIn(bodyEl, words);
    }
    return bodyEl || null;
  }

  async function lookupWord(word, preferredIdx = -1) {
    const rawList = Array.isArray(word) ? word : [word];
    const queries = rawList.map(w => String(w || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim().toLowerCase()).filter(Boolean);
    if (!queries.length) return false;
    const vis = visibleIndices();
    if (!vis.length) return false;
    const lead = (preferredIdx >= 0 && vis.includes(preferredIdx)) ? preferredIdx : (vis.includes(activeIdx) ? activeIdx : -1);
    const ordered = lead >= 0 ? [lead, ...vis.filter(i => i !== lead)] : vis;
    let firstHit = -1;
    for (const i of ordered) {
      const rs = runState[i];
      if (!rs || !rs.mod) continue;
      if (!Array.isArray(rs.topics) || !rs.topics.length) {
        rs.topics = await api.bookTopics(rs.mod).catch(() => []);
      }
      const topics = rs.topics || [];
      let best = null, bestRank = 9;
      for (const q of queries) {
        for (const t of topics) {
          const sub = String(t.subject || '').trim().toLowerCase();
          if (!sub) continue;
          let rank = 9;
          if (sub === q) rank = 0;
          else if (sub.startsWith(q + ' ') || sub.startsWith(q + ',') || sub.startsWith(q + ':') || sub.startsWith(q)) rank = 1;
          else if (q.length >= 3 && sub.includes(q)) rank = 2;
          if (rank < bestRank) {
            best = t;
            bestRank = rank;
            if (rank === 0) break;
          }
        }
        if (bestRank === 0) break;
      }
      if (best) {
        await showTopic(i, best.id, true);
        if (firstHit < 0) firstHit = i;
      }
    }
    if (firstHit >= 0) {
      activeIdx = firstHit;
      if (window.TimotheosDock && TimotheosDock.activate) TimotheosDock.activate('bm' + firstHit);
      syncTitle(firstHit, (runState[firstHit] && runState[firstHit].title) || labelOf(runState[firstHit] && runState[firstHit].mod));
      return true;
    }
    return false;
  }

  function moduleAt(i) {
    return (runState[i] && runState[i].mod) || null;
  }

  async function followSelfLink(i, modId, tid = null, anchor = null) {
    const rs = runState[i];
    if (!rs || !rs.mod || rs.mod !== modId) return false;
    activeIdx = i;
    if (tid != null) await showTopic(i, tid, true, anchor || null);
    else await openModule(i, modId, null, true);
    if (window.TimotheosDock && TimotheosDock.activate) TimotheosDock.activate('bm' + i);
    return true;
  }

  async function syncOneToBible(i, cmtList) {
    const rs = runState[i];
    if (!rs || !rs.mod) return;
    const cfg = list()[i] || {};
    if (cfg.sync === false) return;
    const info = ((state.modules && state.modules.books) || []).find(b => b.id === rs.mod);
    if (!info || (info.kind !== 'commentary' && !info.hasVerseSync)) return;
    const hit = (cmtList || []).find(x => x.id === rs.mod);
    if (!hit || !hit.hit) return;
    if (String(rs.curTid) === String(hit.hit.id) && !hit.hit.anchor) return;
    await showTopic(i, hit.hit.id, false, hit.hit.anchor);
  }

  function syncToBible(cmtList) {
    for (let i = 0; i < paneEls.length; i++) syncOneToBible(i, cmtList);
  }

  return {
    isBookMod,
    syncToBible,
    lookupWord,
    ensurePanes,
    add,
    close,
    openModule,
    openModulePicker,
    openSearchHit,
    moduleAt,
    followSelfLink,
    hasOpen,
    setActive,
    refreshAll,
    onModuleMutated,
    syncLooks: () => paneEls.forEach((_, i) => applyLook(i)),
    snapshot: () => JSON.parse(JSON.stringify(list())),
    restore: async snap => { store(Array.isArray(snap) ? snap : []); await refreshAll(); }
  };
})();

window.TimotheosBookViews = TimotheosBookViews;
window.TimotheosNewBookModIn = rect => TimotheosBookViews.add(null, rect);
