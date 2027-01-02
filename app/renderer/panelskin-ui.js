/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* Every panel has its own look: font, text colour, link colour (verse references, Strong's numbers) and background.
 * Page Background Color is the background of the main text only. Colours: text, tab name (in the caption), headings & titles, notes / hints / field labels, verse numbers, verse links, page background.
 * Set from the palette button in the panel's caption; kept in settings.panelSkins and applied only to that panel. */
/* global state, save, esc, paneMenu, TimotheosDock, TimotheosOptions, TimotheosStudy */
(function () {
  const $ = s => document.querySelector(s);
  const NAMES = { tree: 'Bible Tree', library: 'Modules', cmt: 'Commentary', lib: 'Library', search: 'Bible search', bsearch: 'Book search', study: 'My Study' };
  const QUICK = ['#222222', '#5b3a12', '#7a1f1f', '#1f4f8a', '#1e6b3a', '#5a2d82', '#ffffff', '#f5ecd7', '#e8f0e4', '#e4ecf5', '#2b2d31', '#10141a'];
  const skins = () => state.settings.panelSkins || {};
  const nameOf = id => /^bv\d+$/.test(id) ? (window.viewName ? viewName(+id.slice(2)) : 'Bible view') + ' (Bible view)' : /^bm\d+$/.test(id) ? ((TimotheosDock.panel(id) || {}).title || 'Book Module') + ' (Book Module)' : NAMES[id] || id;
  const allIds = () => TimotheosDock.panels().map(p => p.id);
  const elOf = id => { const p = (TimotheosDock.panel && TimotheosDock.panel(id)) || null; return p ? p.el : document.querySelector({ tree: '#pane-tree', library: '#pane-library', cmt: '#tab-cmt', lib: '#tab-lib', search: '#tab-search', bsearch: '#tab-bsearch', study: '#tab-study' }[id]); };

  function apply(id) {
    const el = elOf(id); if (!el) return;
    const k = skins()[id] || {};
    for (const p of ['--font-ui', '--font-text', '--text', '--heading', '--strong', '--fn', '--textbg', '--pbg', '--muted', '--vnum', '--pbtn']) el.style.removeProperty(p);
    el.style.fontFamily = ''; el.style.color = '';
    if (k.font) {
      const f = `'TwGreek', 'TwHebrew', '${String(k.font).replace(/['\\]/g, '')}', serif`;
      el.style.setProperty('--font-text', f);
    }
    if (k.uiFont) {
      const uf = `'${String(k.uiFont).replace(/['\\]/g, '')}', system-ui, sans-serif`;
      el.style.fontFamily = uf;
      el.style.setProperty('--font-ui', uf);
    }
    if (k.color) { el.style.color = k.color; el.style.setProperty('--text', k.color); if (!k.head) el.style.setProperty('--heading', k.color); }
    if (k.btn) el.style.setProperty('--pbtn', k.btn);
    if (k.head) el.style.setProperty('--heading', k.head);
    if (k.note) el.style.setProperty('--muted', k.note);
    if (k.vnum) el.style.setProperty('--vnum', k.vnum);
    if (k.link) { el.style.setProperty('--strong', k.link); el.style.setProperty('--fn', k.link); }
    // the page colour is the background of the main text of the panel (the verses, the topic, the results), not of its buttons and boxes
    if (k.bg) { el.style.setProperty('--textbg', k.bg); el.style.setProperty('--pbg', k.bg); }
    el.classList.toggle('pbgc', !!k.bg);
    el.style.zoom = k.scale && k.scale !== 1 ? k.scale : '';
    el.classList.toggle('pskin', !!(k.font || k.uiFont || k.color || k.btn || k.link || k.bg || k.head || k.note || k.vnum || k.tab || k.scale));
    el.classList.toggle('pheadc', !!k.head); el.classList.toggle('pnotec', !!k.note); el.classList.toggle('pbtnc', !!k.btn);
    el.style.setProperty('--phead', k.head || ''); el.style.setProperty('--pnote', k.note || '');
    // the tab name sits in the caption of the area, which belongs to the panel in front
    const grp = el.closest('.dgroup'); const tab = grp && grp.querySelector(`.dtab[data-id="${id}"]`);
    if (tab) tab.style.color = k.tab || '';
    // solo Bible Views and Book Modules display their name in .bvbible / .bmbible (or .dnav on phones)
    const nav = grp && /^bv\d+$/.test(id) && grp.querySelector('.dnav'); if (nav) nav.style.color = k.tab || '';
    const bvb = grp && /^bv\d+$/.test(id) && grp.querySelector('.dcap .bvbible'); if (bvb) bvb.style.color = k.tab || '';
    const bmb = grp && /^bm\d+$/.test(id) && grp.querySelector('.dcap .bmbible'); if (bmb) bmb.style.color = k.tab || '';
  }
  function applyAll() { for (const id of allIds()) apply(id); }
  function set(id, key, val) {
    const all = Object.assign({}, skins()); const k = Object.assign({}, all[id]);
    if (val) k[key] = val; else delete k[key];
    if (Object.keys(k).length) all[id] = k; else delete all[id];
    save({ panelSkins: all }); apply(id);
  }
  function resetAll() { save({ panelSkins: {} }); applyAll(); TimotheosStudy.flash('All panels are back to the default colours'); }
  /** Default Colors: this panel goes back to the colours (and font) of the skin */
  function defaults(id) { const all = Object.assign({}, skins()); delete all[id]; save({ panelSkins: all }); apply(id); TimotheosStudy.flash(nameOf(id) + ': default colours'); }

  function menu(id, btn) {
    const k = skins()[id] || {}; const fonts = TimotheosOptions.fonts();
    const fontOpts = val => `<option value="">As in Options</option>${fonts.map(f => `<option value="${esc(f)}" style="font-family:'${esc(String(f).replace(/['\\]/g, ''))}'"${f === val ? ' selected' : ''}>${esc(f)}</option>`).join('')}`;
    const textFontLbl = /^bv\d+$/.test(id) ? 'Bible text font' : 'Reading text font';
    const row = (key, label) => `<div class="pskrow" data-k="${key}"><span class="pskl">${label}</span><span class="pskc">${QUICK.map(c => `<button type="button" class="swc" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}<input type="color" value="${/^#[0-9a-f]{6}$/i.test(k[key] || '') ? k[key] : '#808080'}" title="Any colour"><button type="button" class="pskx" title="As in the skin">✕</button></span></div>`;
    paneMenu(btn, `<div class="mh pskhead"><span>${esc(nameOf(id))} – own fonts and colours</span><button type="button" class="pskclose" title="Close" aria-label="Close">×</button></div>
      <label class="pskfont">${textFontLbl} <select class="psktextfont">${fontOpts(k.font)}</select></label>
      <label class="pskfont">Buttons &amp; UI font <select class="pskuifont">${fontOpts(k.uiFont)}</select></label>
      <label class="pskfont" title="Makes the whole panel (its fonts, buttons and boxes) smaller or larger">Size of everything in this panel <input type="range" class="pskscale" min="60" max="220" step="5" value="${Math.round((k.scale || 1) * 100)}"> <b class="pskpct">${Math.round((k.scale || 1) * 100)}%</b></label>
      ${row('color', 'Text')}${row('btn', 'Buttons &amp; icons')}${row('tab', 'Tab name')}${row('head', 'Headings &amp; titles')}${row('note', 'Notes, hints &amp; field labels')}${row('vnum', 'Verse numbers')}${row('link', 'Verse links')}${row('bg', 'Page Background Color')}
      <div class="swrow"><button type="button" class="pskdef" title="This panel goes back to the colours of the skin">Default Colors</button></div>`, m => {
      m.classList.add('pskmenu');
      const grp = (btn && btn.closest && btn.closest('.dgroup')) || (document.querySelector(`.dtab[data-id="${id}"]`) && document.querySelector(`.dtab[data-id="${id}"]`).closest('.dgroup'));
      requestAnimationFrame(() => {
        if (!m.isConnected) return;
        const vw = innerWidth, vh = innerHeight, w = m.offsetWidth, h = m.offsetHeight, gap = 8;
        let left = null, top = null;
        if (grp) {
          const gr = grp.getBoundingClientRect();
          if (gr.width > 0 && gr.height > 0) {
            if (gr.top - gap - h >= 4) {
              top = gr.top - gap - h;
              left = Math.max(4, Math.min(gr.left, vw - w - 4));
            } else if (gr.left - gap - w >= 4) {
              left = gr.left - gap - w;
              top = Math.max(4, Math.min(gr.top, vh - h - 4));
            } else if (gr.right + gap + w <= vw - 4) {
              left = gr.right + gap;
              top = Math.max(4, Math.min(gr.top, vh - h - 4));
            } else if (gr.bottom + gap + h <= vh - 4) {
              top = gr.bottom + gap;
              left = Math.max(4, Math.min(gr.left, vw - w - 4));
            }
          }
        }
        if (left === null || top === null) {
          const visBtn = (btn && btn.getBoundingClientRect && btn.getBoundingClientRect().width > 0)
            ? btn
            : (grp && grp.querySelector(':scope > .dcap .dmore'));
          if (visBtn) {
            const br = visBtn.getBoundingClientRect();
            left = Math.max(4, Math.min(br.right - w, vw - w - 4));
            top = Math.max(4, Math.min(br.bottom + 4, vh - h - 4));
          }
        }
        if (left !== null && top !== null) {
          m.style.left = Math.round(left) + 'px';
          m.style.top = Math.round(top) + 'px';
        }
      });
      const sc = m.querySelector('.pskscale'); sc.oninput = () => { m.querySelector('.pskpct').textContent = sc.value + '%'; set(id, 'scale', +sc.value === 100 ? null : +sc.value / 100); };
      m.querySelector('.psktextfont').onchange = e => set(id, 'font', e.target.value || null);
      m.querySelector('.pskuifont').onchange = e => set(id, 'uiFont', e.target.value || null);
      const head = m.querySelector('.pskhead');
      if (head) {
        head.addEventListener('pointerdown', ev => {
          if (ev.button !== 0 || ev.target.closest('.pskclose')) return;
          ev.preventDefault();
          const r = m.getBoundingClientRect();
          const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
          const mv = e2 => {
            m.style.left = Math.max(4, Math.min(e2.clientX - ox, innerWidth - m.offsetWidth - 4)) + 'px';
            m.style.top = Math.max(4, Math.min(e2.clientY - oy, innerHeight - m.offsetHeight - 4)) + 'px';
          };
          const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
          document.addEventListener('pointermove', mv);
          document.addEventListener('pointerup', up);
        });
      }
      m.addEventListener('click', e => {
        if (e.target.closest('.pskclose')) { m.remove(); return; }
        const row = e.target.closest('.pskrow');
        if (row && e.target.closest('.swc')) {
          const c = e.target.closest('.swc').dataset.c;
          set(id, row.dataset.k, c);
          const inp = row.querySelector('input[type="color"]'); if (inp) inp.value = c;
        }
        else if (row && e.target.closest('.pskx')) {
          set(id, row.dataset.k, null);
          const inp = row.querySelector('input[type="color"]'); if (inp) inp.value = '#808080';
        }
        else if (e.target.closest('.pskdef')) {
          defaults(id);
          m.querySelectorAll('.pskfont select').forEach(sel => { sel.value = ''; });
          if (sc) { sc.value = '100'; m.querySelector('.pskpct').textContent = '100%'; }
          m.querySelectorAll('.pskrow input[type="color"]').forEach(inp => { inp.value = '#808080'; });
        }
      });
      m.addEventListener('input', e => { const row = e.target.closest('.pskrow'); if (row && e.target.type === 'color') set(id, row.dataset.k, e.target.value); });
    }, { sticky: true });
  }
  window.TimotheosPanelSkin = { menu, apply, applyAll, resetAll, defaults, set };
})();
