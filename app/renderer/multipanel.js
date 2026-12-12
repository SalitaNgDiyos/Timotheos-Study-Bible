/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* global api, state, save, esc, sanitize, go, refName, views, TWRender, TimotheosDock, TimotheosIcons, TimotheosTools, TimotheosColorAdjust, TimotheosModules, TimotheosBookViews, TimotheosBookSearch, TimotheosStudy */
// Multi-instance support for all panel types (Library, Search, Commentary, Bible Tree, My Study, Parallel Bibles)
// so users can open multiple simultaneous instances of any panel type alongside Bible Views and Book Modules.

const TimotheosMultiPanels = (() => {
  const META = {
    lib:    { title: 'Library',         icon: 'book',       cap: 'lib' },
    search: { title: 'Search',          icon: 'search',     cap: 'search' },
    cmt:    { title: 'Commentary',      icon: 'commentary', cap: 'cmt' },
    tree:   { title: 'Bible Tree',      icon: 'tree',       cap: 'bible' },
    study:  { title: 'My Study',        icon: 'study',      cap: 'study' },
    par:    { title: 'Parallel Bibles', icon: 'parallel',   cap: 'bible' }
  };
  const VALID_KINDS = new Set(Object.keys(META));
  const isExtra = id => /^(lib|search|cmt|tree|study|par):\d+$/.test(String(id || ''));
  const kindOf = id => String(id || '').split(':')[0];
  const paneMap = new Map(); // id -> { el, cfg, refresh, syncRef }

  function list() {
    return Array.isArray(state && state.settings && state.settings.extraPanels)
      ? state.settings.extraPanels.filter(x => x && isExtra(x.id) && VALID_KINDS.has(x.kind))
      : [];
  }

  function store(next) {
    state.settings.extraPanels = next;
    save({ extraPanels: next });
  }

  function patchCfg(id, patch) {
    const items = list();
    const idx = items.findIndex(x => x.id === id);
    if (idx < 0) return;
    items[idx] = Object.assign({}, items[idx], patch);
    store(items);
  }

  function nextId(kind) {
    const used = new Set(list().filter(x => x.kind === kind).map(x => x.id));
    let n = 2;
    while (used.has(`${kind}:${n}`)) n++;
    return `${kind}:${n}`;
  }

  function numOf(id) {
    const m = /:(\d+)$/.exec(String(id || ''));
    return m ? +m[1] : 2;
  }

  function titleFor(cfg) {
    const m = META[cfg.kind] || { title: cfg.kind };
    return `${m.title} ${numOf(cfg.id)}`;
  }

  /* ---- 1. Extra Library instance ---- */
  function buildLib(sec, cfg) {
    sec.innerHTML = `<div class="mp-bar">
        <select class="mp-sel mp-lib-mod" title="Choose a library module"></select>
        <input type="search" class="mp-inp mp-lib-flt" placeholder="Filter topics…" spellcheck="false">
        <button type="button" class="mp-btn mp-lib-del" title="Delete this module file…" aria-label="Delete module">${TimotheosIcons.icon('trash', 14)}</button>
      </div>
      <div class="mp-split">
        <ul class="topics mp-lib-topics"></ul>
        <div class="lookup mp-lib-body" data-pz="1"><p class="hint">Choose a module above.</p></div>
      </div>`;
    const sel = sec.querySelector('.mp-lib-mod');
    const flt = sec.querySelector('.mp-lib-flt');
    const ul = sec.querySelector('.mp-lib-topics');
    const body = sec.querySelector('.mp-lib-body');
    let curTopics = [];

    function fillMods() {
      const books = ((state.modules && state.modules.books) || []).filter(b => !b.hidden)
        .slice().sort((a, b) => (a.title || a.abbr || a.name).localeCompare(b.title || b.abbr || b.name));
      sel.innerHTML = `<option value="">— choose a module —</option>` + books.map(b =>
        `<option value="${esc(b.id)}"${b.id === cfg.mod ? ' selected' : ''}>${esc(b.title || b.abbr || b.name)}</option>`
      ).join('');
    }

    function renderTopics(q = '') {
      const ql = q.trim().toLowerCase();
      const rows = ql ? curTopics.filter(t => String(t.subject || '').toLowerCase().includes(ql)) : curTopics;
      const slice = rows.slice(0, 400);
      ul.innerHTML = slice.map(t => `<li data-tid="${esc(String(t.id))}" class="${String(t.id) === String(cfg.tid) ? 'cur' : ''}">${esc(t.subject || '(untitled)')}</li>`).join('')
        + (rows.length > 400 ? `<li class="hint">${(rows.length - 400).toLocaleString()} more — use Filter</li>` : '');
    }

    async function showTopic(modId, tid) {
      const t = await api.bookTopic(modId, tid).catch(() => null);
      if (!t) return;
      const eff = t.targetId != null ? t.targetId : tid;
      cfg.tid = eff;
      patchCfg(cfg.id, { mod: modId, tid: eff });
      const inner = typeof sanitize === 'function' ? sanitize(t.html) : (t.html || '');
      const styled = window.TimotheosTools ? TimotheosTools.bodyHtml(modId, eff, inner || '<p class="hint">(empty)</p>') : (inner || '<p class="hint">(empty)</p>');
      body.innerHTML = `<div class="entry"><h4>${esc(t.subject || '')}</h4>${styled}</div>`;
      if (window.TimotheosTools) TimotheosTools.applyMarks(body);
      if (window.TimotheosColorAdjust) TimotheosColorAdjust.applyToContainer(body);
      body.scrollTop = 0;
      ul.querySelectorAll('li.cur').forEach(x => x.classList.remove('cur'));
      const li = ul.querySelector(`li[data-tid="${CSS.escape(String(eff))}"]`);
      if (li) li.classList.add('cur');
    }

    async function openMod(modId, tid) {
      if (!modId) return;
      cfg.mod = modId;
      patchCfg(cfg.id, { mod: modId });
      const info = await api.bookOpen(modId).catch(() => null);
      if (!info || info.locked) {
        body.innerHTML = `<p class="note">${esc((info && info.reason) || 'Could not open module')}</p>`;
        return;
      }
      if (window.TimotheosDock) TimotheosDock.retitle(cfg.id, `${info.title || info.abbr || 'Library'} (${numOf(cfg.id)})`);
      curTopics = await api.bookTopics(modId).catch(() => []);
      renderTopics(flt.value);
      const pick = tid != null ? tid : (curTopics[0] ? curTopics[0].id : null);
      if (pick != null) await showTopic(modId, pick);
    }

    sel.onchange = () => { if (sel.value) openMod(sel.value, null); };
    flt.oninput = () => renderTopics(flt.value);
    const delBtn = sec.querySelector('.mp-lib-del');
    if (delBtn) delBtn.onclick = () => { if (cfg.mod && window.confirmAndDeleteModule) window.confirmAndDeleteModule(cfg.mod); };
    ul.onclick = e => {
      const li = e.target.closest('li[data-tid]');
      if (!li || !cfg.mod) return;
      const tid = isNaN(+li.dataset.tid) ? li.dataset.tid : +li.dataset.tid;
      showTopic(cfg.mod, tid);
    };

    const refresh = () => {
      fillMods();
      const books = (state.modules && state.modules.books) || [];
      if (cfg.mod && books.some(b => b.id === cfg.mod && !b.hidden)) openMod(cfg.mod, cfg.tid);
      else {
        cfg.mod = null; cfg.tid = null;
        const first = books.find(b => !b.hidden);
        if (first) { sel.value = first.id; openMod(first.id, null); }
      }
    };
    refresh();
    return { refresh, syncRef: () => {} };
  }

  /* ---- 2. Extra Search instance ---- */
  function buildSearch(sec, cfg) {
    sec.innerHTML = `<div class="mp-bar">
        <input type="search" class="mp-inp mp-sq" placeholder="Search words or phrase…" value="${esc(cfg.query || '')}" spellcheck="false">
        <select class="mp-sel mp-stgt" title="Search in">
          <option value="bibles"${cfg.target !== 'books' ? ' selected' : ''}>Bibles</option>
          <option value="books"${cfg.target === 'books' ? ' selected' : ''}>Books</option>
        </select>
        <button type="button" class="mp-btn mp-sgo">Find</button>
      </div>
      <div class="small mp-sstat"></div>
      <ol class="results mp-sres" data-pz="1"></ol>`;
    const inp = sec.querySelector('.mp-sq');
    const tgt = sec.querySelector('.mp-stgt');
    const goBtn = sec.querySelector('.mp-sgo');
    const stat = sec.querySelector('.mp-sstat');
    const res = sec.querySelector('.mp-sres');
    let lastWords = null;

    async function runSearch() {
      const q = inp.value.trim();
      cfg.query = q; cfg.target = tgt.value;
      patchCfg(cfg.id, { query: q, target: tgt.value });
      if (!q) { stat.textContent = ''; res.innerHTML = ''; return; }
      stat.textContent = 'Searching…';
      res.innerHTML = '';
      if (tgt.value === 'books') {
        const r = await api.bookSearchAll(q, {}).catch(e => ({ error: e.message }));
        if (!r || r.error) { stat.textContent = (r && r.error) || 'Search failed'; return; }
        lastWords = r.words || [q];
        stat.textContent = `${r.total} topic${r.total === 1 ? '' : 's'} in ${r.results.length} module${r.results.length === 1 ? '' : 's'} · ${(r.ms / 1000).toFixed(1)} s`;
        res.innerHTML = r.results.map(m => `<li class="bsmod"><details open><summary><b>${esc(m.title)}</b> <span class="small">· ${m.hits.length}</span></summary><ol>${m.hits.map(h => `<li class="bshit" data-mod="${esc(m.id)}" data-tid="${esc(String(h.tid))}"><a class="bssub">${esc(h.subject)}</a><div class="bssnip">${h.snippet}</div></li>`).join('')}</ol></details></li>`).join('');
      } else {
        const bIds = views().map(v => v.bible).filter(Boolean);
        const r = await api.search(bIds.length ? bIds : (state.modules.bibles[0] ? [state.modules.bibles[0].id] : []), q, { ignoreCase: true, ignoreDiacritics: true }).catch(e => ({ error: e.message }));
        if (!r || r.error) { stat.textContent = (r && r.error) || 'Search failed'; return; }
        stat.textContent = `${r.total} verse${r.total === 1 ? '' : 's'} found`;
        res.innerHTML = (r.hits || []).slice(0, 300).map(h => `<li class="hit" data-b="${h.b}" data-c="${h.c}" data-v="${h.v}"><div class="href"><b>${esc(h.ref || refName(h))}</b> <span class="small">${esc(h.abbr || '')}</span></div><p>${h.html || esc(h.text || '')}</p></li>`).join('');
      }
    }

    goBtn.onclick = runSearch;
    inp.onkeydown = e => { if (e.key === 'Enter') runSearch(); };
    tgt.onchange = () => { if (inp.value.trim()) runSearch(); };
    res.onclick = async e => {
      const bshit = e.target.closest('.bshit');
      if (bshit) {
        const modId = bshit.dataset.mod;
        const tid = isNaN(+bshit.dataset.tid) ? bshit.dataset.tid : +bshit.dataset.tid;
        if (window.TimotheosBookViews && TimotheosBookViews.hasOpen && TimotheosBookViews.hasOpen()) {
          await TimotheosBookViews.openSearchHit(modId, tid, lastWords);
        } else if (window.TimotheosModules && TimotheosModules.openBookModule) {
          await TimotheosModules.openBookModule(modId, tid);
          if (lastWords && window.TimotheosBookSearch && TimotheosBookSearch.markIn) TimotheosBookSearch.markIn(document.getElementById('libBody'), lastWords);
        }
        return;
      }
      const hit = e.target.closest('.hit[data-b]');
      if (hit) go({ b: +hit.dataset.b, c: +hit.dataset.c, v: +hit.dataset.v });
    };

    const refresh = () => { if (cfg.query) runSearch(); };
    refresh();
    return { refresh, syncRef: () => {} };
  }

  /* ---- 3. Extra Commentary instance ---- */
  function buildCmt(sec, cfg) {
    sec.innerHTML = `<div class="mp-bar">
        <select class="mp-sel mp-cmt-mod" title="Filter commentary">
          <option value="">All commentaries</option>
        </select>
        <span class="small mp-cmt-ref"></span>
      </div>
      <div class="cmtbody mp-cmt-body" data-pz="1"><p class="hint">Loading commentary…</p></div>`;
    const sel = sec.querySelector('.mp-cmt-mod');
    const refLbl = sec.querySelector('.mp-cmt-ref');
    const body = sec.querySelector('.mp-cmt-body');

    function fillMods() {
      const cmts = ((state.modules && state.modules.books) || []).filter(b => !b.hidden && (b.kind === 'commentary' || b.hasVerseSync));
      sel.innerHTML = `<option value="">All commentaries</option>` + cmts.map(c =>
        `<option value="${esc(c.id)}"${c.id === cfg.mod ? ' selected' : ''}>${esc(c.title || c.abbr || c.name)}</option>`
      ).join('');
    }

    async function syncRef(b, c, v) {
      const r = b ? { b, c, v } : (state.ref || { b: 1, c: 1, v: 1 });
      refLbl.textContent = refName(r);
      const listRes = await api.commentaries(r.b, r.c, r.v).catch(() => []);
      const filtered = cfg.mod ? listRes.filter(x => x.id === cfg.mod) : listRes;
      const hits = filtered.filter(x => x.hit);
      if (!hits.length) {
        body.innerHTML = `<p class="hint">No commentary entry for ${esc(refName(r))}.</p>`;
        return;
      }
      const parts = await Promise.all(hits.map(async h => {
        const t = await api.bookTopic(h.id, h.hit.id).catch(() => null);
        if (!t) return '';
        const inner = typeof sanitize === 'function' ? sanitize(t.html) : (t.html || '');
        return `<div class="entry"><h4>${esc(h.title || h.abbr)} <span class="small">· ${esc(t.subject || '')}</span></h4>${inner}</div>`;
      }));
      body.innerHTML = parts.filter(Boolean).join('<hr>') || `<p class="hint">No commentary entry for ${esc(refName(r))}.</p>`;
      if (window.TimotheosColorAdjust) TimotheosColorAdjust.applyToContainer(body);
    }

    sel.onchange = () => {
      cfg.mod = sel.value || '';
      patchCfg(cfg.id, { mod: cfg.mod });
      syncRef();
    };

    const refresh = () => { fillMods(); syncRef(); };
    refresh();
    return { refresh, syncRef };
  }

  /* ---- 4. Extra Bible Tree instance ---- */
  function buildTree(sec, cfg) {
    sec.innerHTML = `<div class="mp-bar">
        <input type="search" class="mp-inp mp-tr-flt" placeholder="Filter books…" value="${esc(cfg.filter || '')}" spellcheck="false">
      </div>
      <div class="mp-tr-body" data-pz="1"></div>`;
    const flt = sec.querySelector('.mp-tr-flt');
    const body = sec.querySelector('.mp-tr-body');

    function renderTree() {
      const q = flt.value.trim().toLowerCase();
      cfg.filter = flt.value;
      const books = (state.nav || []).filter(bk => !q || String(bk.name || '').toLowerCase().includes(q));
      body.innerHTML = books.map(bk => {
        const chs = bk.chapterList || Array.from({ length: bk.chapters || 1 }, (_, i) => i + 1);
        return `<details class="mp-tr-bk"${q ? ' open' : ''}><summary>${esc(bk.name)}</summary><div class="mp-tr-chs">${chs.map(c => `<button type="button" data-b="${bk.id}" data-c="${c}">${c}</button>`).join('')}</div></details>`;
      }).join('') || '<p class="hint">No matching books.</p>';
    }

    flt.oninput = () => { patchCfg(cfg.id, { filter: flt.value }); renderTree(); };
    body.onclick = e => {
      const b = e.target.closest('button[data-b]');
      if (b) go({ b: +b.dataset.b, c: +b.dataset.c, v: 1 });
    };

    renderTree();
    return { refresh: renderTree, syncRef: () => {} };
  }

  /* ---- 5. Extra My Study instance ---- */
  function buildStudy(sec, cfg) {
    const curTab = cfg.tab || 'notes';
    sec.innerHTML = `<div class="mp-bar mp-st-tabs">
        ${[['notes', 'Notes'], ['bookmarks', 'Bookmarks'], ['highlights', 'Highlights'], ['history', 'History']].map(([k, l]) =>
          `<button type="button" class="mp-btn${curTab === k ? ' on' : ''}" data-st="${k}">${l}</button>`
        ).join('')}
      </div>
      <div class="mp-st-body" data-pz="1"></div>`;
    const body = sec.querySelector('.mp-st-body');

    async function renderTab(tab) {
      cfg.tab = tab;
      patchCfg(cfg.id, { tab });
      sec.querySelectorAll('.mp-st-tabs button').forEach(b => b.classList.toggle('on', b.dataset.st === tab));
      if (tab === 'notes') {
        const all = await (api.notes ? api.notes().catch(() => []) : Promise.resolve([]));
        const arr = Array.isArray(all) ? all : Object.entries(all || {}).map(([k, v]) => ({ ref: k, text: typeof v === 'string' ? v : (v && v.text) || '' }));
        body.innerHTML = arr.length
          ? arr.slice(0, 200).map(n => {
              const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(n.ref || n.key || ''));
              const lbl = m ? refName({ b: +m[1], c: +m[2], v: +m[3] }) : String(n.ref || n.key || '');
              return `<div class="mp-st-item"${m ? ` data-b="${m[1]}" data-c="${m[2]}" data-v="${m[3]}"` : ''}><b>${esc(lbl)}</b><div class="small">${esc(String(n.text || n.body || '').slice(0, 220))}</div></div>`;
            }).join('')
          : '<p class="hint">No notes yet.</p>';
      } else if (tab === 'bookmarks') {
        const bms = Array.isArray(state.settings && state.settings.bookmarks) ? state.settings.bookmarks : [];
        body.innerHTML = bms.length
          ? bms.map(x => `<div class="mp-st-item" data-b="${x.b}" data-c="${x.c}" data-v="${x.v || 1}"><b>${esc(refName(x))}</b>${x.label ? ` <span class="small">— ${esc(x.label)}</span>` : ''}</div>`).join('')
          : '<p class="hint">No bookmarks yet.</p>';
      } else if (tab === 'highlights') {
        const hls = Object.entries((state.settings && state.settings.highlights) || {});
        body.innerHTML = hls.length
          ? hls.slice(0, 200).map(([k, col]) => {
              const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(k);
              if (!m) return '';
              return `<div class="mp-st-item" data-b="${m[1]}" data-c="${m[2]}" data-v="${m[3]}"><span class="mp-hl-dot" style="background:${esc(String(col))}"></span><b>${esc(refName({ b: +m[1], c: +m[2], v: +m[3] }))}</b></div>`;
            }).join('')
          : '<p class="hint">No highlights yet.</p>';
      } else {
        const hist = Array.isArray(state.history) ? state.history.slice().reverse() : [];
        body.innerHTML = hist.length
          ? hist.slice(0, 100).map(x => `<div class="mp-st-item" data-b="${x.b}" data-c="${x.c}" data-v="${x.v || 1}"><b>${esc(refName(x))}</b></div>`).join('')
          : '<p class="hint">No history yet.</p>';
      }
    }

    sec.querySelector('.mp-st-tabs').onclick = e => {
      const b = e.target.closest('button[data-st]');
      if (b) renderTab(b.dataset.st);
    };
    body.onclick = e => {
      const it = e.target.closest('.mp-st-item[data-b]');
      if (it) go({ b: +it.dataset.b, c: +it.dataset.c, v: +it.dataset.v });
    };

    const refresh = () => renderTab(cfg.tab || 'notes');
    refresh();
    return { refresh, syncRef: () => {} };
  }

  /* ---- 6. Extra Parallel Bibles instance ---- */
  function buildPar(sec, cfg) {
    sec.innerHTML = `<div class="mp-bar">
        <select class="mp-sel mp-par-add" title="Toggle a Bible in this parallel panel"><option value="">+ Toggle Bible…</option></select>
        <span class="small mp-par-ref"></span>
      </div>
      <div class="mp-par-body" data-pz="1"></div>`;
    const addSel = sec.querySelector('.mp-par-add');
    const refLbl = sec.querySelector('.mp-par-ref');
    const body = sec.querySelector('.mp-par-body');

    function chosenBibles() {
      const all = (state.modules && state.modules.bibles) || [];
      const valid = (Array.isArray(cfg.bibles) ? cfg.bibles : []).filter(id => all.some(b => b.id === id));
      if (valid.length) return valid;
      const open = views().map(v => v.bible).filter(Boolean);
      return (open.length >= 2 ? open : all.map(b => b.id)).slice(0, 2);
    }

    function fillPicker() {
      const all = (state.modules && state.modules.bibles) || [];
      const cur = new Set(chosenBibles());
      addSel.innerHTML = `<option value="">Bibles (${cur.size})…</option>` + all.map(b =>
        `<option value="${esc(b.id)}">${cur.has(b.id) ? '✓ ' : ''}${esc(b.abbr || b.title || b.name)}</option>`
      ).join('');
    }

    async function syncRef(b, c, v) {
      const r = b ? { b, c, v } : (state.ref || { b: 1, c: 1, v: 1 });
      const bibles = chosenBibles();
      refLbl.textContent = refName(r);
      if (!bibles.length) { body.innerHTML = '<p class="hint">No Bibles installed.</p>'; return; }
      const data = await api.chapter(bibles, r.b, r.c).catch(() => null);
      if (!data || !data.rows) { body.innerHTML = '<p class="hint">Could not load chapter.</p>'; return; }
      const show = Object.assign({}, state.settings.show || {});
      const heads = bibles.map(id => {
        const inf = (state.infos && state.infos.get(id)) || (state.modules.bibles || []).find(x => x.id === id) || {};
        return `<div class="pth"><b>${esc(inf.abbr || inf.title || id)}</b></div>`;
      }).join('');
      const rowsHtml = data.rows.map(row => {
        const cells = bibles.map((id, ci) => {
          const inf = (state.infos && state.infos.get(id)) || {};
          const raw = row.cells[ci];
          const txt = raw != null ? TWRender.render(raw, inf, show, { fn: { n: 0 }, b: r.b }) : '<span class="small">—</span>';
          return `<div class="pcell${raw == null ? ' pmiss' : ''}" data-v="${row.v}">${txt}</div>`;
        }).join('');
        return `<div class="pvrow${row.v === r.v ? ' cur' : ''}" data-v="${row.v}">${cells}</div>`;
      }).join('');
      body.innerHTML = `<div class="ptable" style="--n:${bibles.length}"><div class="phd">${heads}</div>${rowsHtml}</div>`;
    }

    addSel.onchange = () => {
      const id = addSel.value;
      if (!id) return;
      const cur = new Set(chosenBibles());
      if (cur.has(id) && cur.size > 1) cur.delete(id);
      else cur.add(id);
      cfg.bibles = [...cur];
      patchCfg(cfg.id, { bibles: cfg.bibles });
      fillPicker();
      syncRef();
    };
    body.onclick = e => {
      const row = e.target.closest('.pvrow[data-v]');
      if (row && state.ref) go({ b: state.ref.b, c: state.ref.c, v: +row.dataset.v });
    };

    const refresh = () => { fillPicker(); syncRef(); };
    refresh();
    return { refresh, syncRef };
  }

  function buildPane(cfg) {
    if (paneMap.has(cfg.id)) return paneMap.get(cfg.id);
    const meta = META[cfg.kind];
    if (!meta) return null;
    const sec = document.createElement('section');
    sec.className = `dpanel mppanel mp-${cfg.kind}`;
    sec.dataset.panel = cfg.id;
    sec.dataset.mpkind = cfg.kind;
    let ctrl = { refresh: () => {}, syncRef: () => {} };
    if (cfg.kind === 'lib') ctrl = buildLib(sec, cfg);
    else if (cfg.kind === 'search') ctrl = buildSearch(sec, cfg);
    else if (cfg.kind === 'cmt') ctrl = buildCmt(sec, cfg);
    else if (cfg.kind === 'tree') ctrl = buildTree(sec, cfg);
    else if (cfg.kind === 'study') ctrl = buildStudy(sec, cfg);
    else if (cfg.kind === 'par') ctrl = buildPar(sec, cfg);
    const rec = { el: sec, cfg, refresh: ctrl.refresh, syncRef: ctrl.syncRef };
    paneMap.set(cfg.id, rec);
    if (window.TimotheosDock) {
      TimotheosDock.add({ id: cfg.id, title: titleFor(cfg), icon: meta.icon, cap: meta.cap, el: sec });
    }
    return rec;
  }

  function ensurePanes() {
    const items = list();
    const keep = new Set(items.map(x => x.id));
    for (const [id, rec] of [...paneMap.entries()]) {
      if (!keep.has(id)) {
        paneMap.delete(id);
        if (rec.el && rec.el.parentNode) rec.el.remove();
        if (window.TimotheosDock && TimotheosDock.remove) TimotheosDock.remove(id);
      }
    }
    for (const cfg of items) buildPane(cfg);
  }

  function add(kind, targetRect) {
    if (!VALID_KINDS.has(kind)) return null;
    if (targetRect && window.TimotheosDock && TimotheosDock.setNextRect) TimotheosDock.setNextRect(targetRect);
    const cfg = { id: nextId(kind), kind };
    store([...list(), cfg]);
    buildPane(cfg);
    return cfg.id;
  }

  function close(id) {
    if (!isExtra(id)) return false;
    const rec = paneMap.get(id);
    paneMap.delete(id);
    if (rec && rec.el && rec.el.parentNode) rec.el.remove();
    store(list().filter(x => x.id !== id));
    if (window.TimotheosDock && TimotheosDock.remove) TimotheosDock.remove(id);
    return true;
  }

  function syncRef(b, c, v) {
    for (const rec of paneMap.values()) {
      try { rec.syncRef(b, c, v); } catch (_) {}
    }
  }

  function refreshAll() {
    ensurePanes();
    for (const rec of paneMap.values()) {
      try { rec.refresh(); } catch (_) {}
    }
  }

  return {
    isExtra,
    kindOf,
    ensurePanes,
    add,
    close,
    syncRef,
    refreshAll,
    snapshot: () => JSON.parse(JSON.stringify(list())),
    restore: snap => { store(Array.isArray(snap) ? snap : []); refreshAll(); }
  };
})();

window.TimotheosMultiPanels = TimotheosMultiPanels;
