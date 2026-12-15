// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
/* Side toolbars that are too short for all their icons (the icons at the left of every Bible view): instead of a scroll
 * bar, the icons that do not fit are folded away and a double arrow at the foot lists them. A folded icon still works
 * the same: the list clicks it (and what it opens shows beside the arrow). */
'use strict';
(() => {
  const SEL = '.bvside:not(.parside)';
  const ARROW = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7l5 5 5-5"/><path d="M7 13l5 5 5-5"/></svg>';
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(es => es.forEach(e => {
    const el = e.target; if (!el || !el.isConnected) return;
    const h = el.clientHeight; if (el._lastSovfH === h) return;
    el._lastSovfH = h; requestAnimationFrame(() => fit(el));
  })) : null;
  const seen = new WeakSet();
  const fitting = new WeakSet();
  const items = bar => [...bar.children].filter(c => !c.classList.contains('sovf') && !c.classList.contains('hidden') && getComputedStyle(c).display !== 'none' || c.classList.contains('ovf'));
  function fit(bar) {
    if (!bar || !bar.isConnected || fitting.has(bar)) return;
    fitting.add(bar);
    try {
      let arrow = bar.querySelector(':scope > .sovf');
      const kids = items(bar);
      kids.forEach(c => c.classList.remove('ovf'));
      if (arrow) arrow.classList.add('hidden');
      if (bar.scrollHeight <= bar.clientHeight + 1) return;   // everything fits: no arrow
      if (!arrow) {
        arrow = document.createElement('button'); arrow.type = 'button'; arrow.className = 'sovf'; arrow.title = 'More buttons'; arrow.setAttribute('aria-label', 'More buttons'); arrow.innerHTML = ARROW;
        arrow.addEventListener('click', e => { e.stopPropagation(); openList(bar, arrow); });
        bar.appendChild(arrow);
      }
      arrow.classList.remove('hidden');
      // fold from the foot up until the arrow fits under the last icon that stays
      const limit = () => bar.clientHeight - arrow.offsetHeight - 8;
      const visible = items(bar).filter(c => c !== arrow);
      for (let i = visible.length - 1; i >= 0; i--) {
        const c = visible[i]; if (c.offsetTop + c.offsetHeight <= limit()) break;
        c.classList.add('ovf');
      }
      // a separator left at the foot is folded too
      const left = items(bar).filter(c => c !== arrow && !c.classList.contains('ovf'));
      const last = left[left.length - 1]; if (last && last.classList.contains('bvsep')) last.classList.add('ovf');
    } finally {
      if (bar._sovfMO) bar._sovfMO.takeRecords();
      fitting.delete(bar);
    }
  }
  function closeList() { document.querySelectorAll('.sovfmenu').forEach(m => m.remove()); }
  function openList(bar, arrow) {
    const open = document.querySelector('.sovfmenu'); closeList(); if (open && open.dataset.for === bar.dataset.sovfId) return;
    const hid = [...bar.querySelectorAll(':scope > .ovf')].filter(c => c.tagName === 'BUTTON');
    if (!hid.length) return;
    const m = document.createElement('div'); m.className = 'sovfmenu menu'; m.setAttribute('role', 'menu'); m.dataset.for = bar.dataset.sovfId || '';
    hid.forEach((b, k) => {
      const it = document.createElement('button'); it.type = 'button'; it.setAttribute('role', 'menuitem'); it.dataset.k = k;
      let label = (b.getAttribute('aria-label') || b.title || b.textContent || '').replace(/\s*\(.*\)$/, '').trim().split(/\.\s/)[0];
      if (label.length > 28 && label.includes(': ')) label = label.split(': ')[0];   // the name, not the whole explanation
      it.innerHTML = `<span class="sovfic">${b.innerHTML}</span><span></span>`; it.lastChild.textContent = label;
      if (b.classList.contains('on')) it.style.fontWeight = '700';
      m.appendChild(it);
    });
    document.body.appendChild(m);
    const r = arrow.getBoundingClientRect();
    m.style.left = Math.min(r.right + 4, innerWidth - m.offsetWidth - 6) + 'px';
    m.style.top = Math.max(6, Math.min(r.bottom - m.offsetHeight, innerHeight - m.offsetHeight - 6)) + 'px';
    if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, arrow, closeList);
    m.addEventListener('click', e => { const it = e.target.closest('button[data-k]'); if (!it) return; e.stopPropagation(); closeList(); const b = hid[+it.dataset.k]; if (b) b.click(); setTimeout(() => fit(bar), 50); });
  }
  let n = 0;
  function scan() {
    document.querySelectorAll(SEL).forEach(bar => {
      if (seen.has(bar)) return; seen.add(bar); bar.dataset.sovfId = 's' + (++n);
      if (ro) ro.observe(bar);
      const mo = new MutationObserver(() => {
        if (fitting.has(bar) || bar._sovfRaf) return;
        bar._sovfRaf = requestAnimationFrame(() => { bar._sovfRaf = 0; fit(bar); });
      });
      bar._sovfMO = mo;
      mo.observe(bar, { childList: true, attributes: true, subtree: false, attributeFilter: ['class', 'style'] });
      requestAnimationFrame(() => fit(bar));
    });
  }
  document.addEventListener('click', e => { if (!e.target.closest('.sovfmenu, .sovf')) closeList(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeList(); });
  let queued = false;
  const soon = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; scanAll(); }, 300); };   // new panels are looked for at most a few times a second
  /* ---- Universal horizontal » overflow for ALL panel button/tool bars (no horizontal scrollbars) ---- */
  const HSEL = [
    '#toolbar',
    '#srchModeSeg',
    '#searchTabs',
    '#vsForm > .row.tight',
    '#studySeg',
    '#cmtBar',
    '.cmtbar',
    '.bmbar',
    '.mp-bar',
    '.bv-parallel .bvparbar',
    '.libbar',
    '.lkpbar',
    '.parbar',
    '.bvhead',
    '.dgroup .seg:not(#srchTargetSeg)',
  ].join(', ');
  const HARROW = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7l5 5-5 5"/><path d="M13 7l5 5-5 5"/></svg>';
  const hseen = new WeakSet();
  const hro = typeof ResizeObserver === 'function' ? new ResizeObserver(es => es.forEach(e => {
    const el = e.target; if (!el || !el.isConnected) return;
    const w = el.clientWidth; if (el._lastHovfW === w) return;
    el._lastHovfW = w;
    if (!el._hovfRaf) el._hovfRaf = requestAnimationFrame(() => { el._hovfRaf = 0; hfit(el); });
  })) : null;
  const hfitting = new WeakSet();
  let hn = 0;

  function hclose() { document.querySelectorAll('.hovf-menu').forEach(m => m.remove()); }

  function hfoldables(bar) {
    // Direct buttons, or buttons inside non-hidden direct button-group spans (e.g. #vsActions, .navsteps)
    const out = [];
    for (const ch of bar.children) {
      if (ch.classList.contains('hovf-btn') || ch.classList.contains('grow') || ch.classList.contains('hidden')) continue;
      if (ch.tagName === 'BUTTON') {
        out.push(ch);
      } else if (ch.matches && ch.matches('.navsteps, #vsActions, .parseg, .cmtpick, .libacts, .lkpacts, .bmuser, .libuser')) {
        for (const b of ch.querySelectorAll(':scope > button')) {
          if (!b.classList.contains('hidden')) out.push(b);
        }
      }
    }
    return out;
  }

  function hopen(bar, arrow) {
    const prev = document.querySelector('.hovf-menu');
    hclose();
    if (prev && prev.dataset.for === bar.dataset.hovfId) return;
    const hid = [...bar.querySelectorAll('button.hovf-hid')];
    if (!hid.length) return;
    const m = document.createElement('div');
    m.className = 'hovf-menu menu';
    m.setAttribute('role', 'menu');
    m.dataset.for = bar.dataset.hovfId || '';
    hid.forEach(orig => {
      const it = document.createElement('button');
      it.type = 'button';
      it.setAttribute('role', 'menuitem');
      const txt = (orig.textContent || '').trim();
      const rawLbl = (txt.length > 2 ? txt : (orig.getAttribute('aria-label') || orig.title || txt)).trim();
      const lbl = rawLbl.replace(/\s*\(.*\)$/, '').trim().split(/\.\s/)[0];
      const svg = orig.querySelector('svg');
      if (svg) {
        it.innerHTML = `<span class="hovfic">${svg.outerHTML}</span><span></span>`;
        it.lastChild.textContent = lbl || orig.title || 'Tool';
      } else {
        it.textContent = lbl || orig.title || 'Option';
      }
      if (orig.classList.contains('active') || orig.classList.contains('on')) it.style.fontWeight = '700';
      if (orig.disabled) it.disabled = true;
      it.addEventListener('click', e => {
        e.stopPropagation();
        const rect = arrow.getBoundingClientRect();
        hclose();
        orig.getBoundingClientRect = () => rect;
        try {
          orig.click();
        } finally {
          setTimeout(() => { delete orig.getBoundingClientRect; }, 0);
        }
        requestAnimationFrame(() => hfit(bar));
      });
      m.appendChild(it);
    });
    document.body.appendChild(m);
    const r = arrow.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 6)) + 'px';
    m.style.top = Math.max(6, Math.min(r.bottom + 4, window.innerHeight - m.offsetHeight - 6)) + 'px';
    if (window.wireMenuHoverClose) window.wireMenuHoverClose(m, arrow, hclose);
  }

  function hfit(bar) {
    if (!bar || !bar.isConnected || hfitting.has(bar) || document.documentElement.classList.contains('sk')) return;
    if (bar.classList.contains('hidden') || !bar.clientWidth) return;
    hfitting.add(bar);
    try {
      bar.classList.add('hovf-bar');
      let arrow = bar.querySelector(':scope > .hovf-btn');
      const btns = hfoldables(bar);
      btns.forEach(b => b.classList.remove('hovf-hid'));
      bar.querySelectorAll(':scope > .lsep, :scope > .tsep, :scope > .grow, :scope > .bmuser > .lsep, :scope > .libuser > .lsep').forEach(el => el.classList.remove('hovf-hid'));
      if (arrow) arrow.classList.add('hidden');
      if (bar.scrollWidth <= bar.clientWidth + 1 || btns.length < 2) return;
      bar.querySelectorAll(':scope > .grow').forEach(g => g.classList.add('hovf-hid'));
      if (!arrow) {
        arrow = document.createElement('button');
        arrow.type = 'button';
        arrow.className = 'hovf-btn';
        arrow.title = 'More tools';
        arrow.setAttribute('aria-label', 'More tools');
        arrow.innerHTML = HARROW;
        arrow.addEventListener('click', e => { e.stopPropagation(); hopen(bar, arrow); });
        bar.appendChild(arrow);
      }
      arrow.classList.remove('hidden');
      for (let i = btns.length - 1; i >= 1; i--) {
        btns[i].classList.add('hovf-hid');
        if (bar.scrollWidth <= bar.clientWidth + 1) break;
      }
      // Hide orphan/trailing/consecutive separators after folding buttons
      const seps = [...bar.querySelectorAll(':scope > .lsep, :scope > .tsep, :scope > .bmuser > .lsep, :scope > .libuser > .lsep')];
      seps.forEach(sep => {
        const parent = sep.parentElement;
        if (parent && parent.matches && parent.matches('.bmuser, .libuser')) {
          const anyVis = [...parent.querySelectorAll(':scope > button')].some(b => !b.classList.contains('hidden') && !b.classList.contains('hovf-hid'));
          if (!anyVis) { sep.classList.add('hovf-hid'); return; }
        }
        let hasAfter = false;
        for (let n = sep.nextElementSibling; n; n = n.nextElementSibling) {
          if (n === arrow || n.classList.contains('grow') || n.classList.contains('hidden') || n.classList.contains('hovf-hid')) continue;
          if (n.classList.contains('lsep') || n.classList.contains('tsep')) continue;
          if (n.matches && n.matches('.bmuser, .libuser')) {
            if ([...n.querySelectorAll(':scope > button')].some(b => !b.classList.contains('hidden') && !b.classList.contains('hovf-hid'))) { hasAfter = true; break; }
            continue;
          }
          hasAfter = true;
          break;
        }
        if (!hasAfter) sep.classList.add('hovf-hid');
      });
    } finally {
      if (bar._hovfMO) bar._hovfMO.takeRecords();
      hfitting.delete(bar);
    }
  }

  function hscan() {
    if (document.documentElement.classList.contains('sk')) return;
    document.querySelectorAll(HSEL).forEach(bar => {
      if (hseen.has(bar)) return;
      hseen.add(bar);
      bar.dataset.hovfId = 'h' + (++hn);
      if (hro) hro.observe(bar);
      const mo = new MutationObserver(() => {
        if (hfitting.has(bar) || bar._hovfRaf) return;
        bar._hovfRaf = requestAnimationFrame(() => { bar._hovfRaf = 0; hfit(bar); });
      });
      bar._hovfMO = mo;
      mo.observe(bar, { childList: true, attributes: false });
      requestAnimationFrame(() => hfit(bar));
    });
  }

  const origScan = scan;
  function scanAll() { origScan(); hscan(); }
  document.addEventListener('click', e => { if (!e.target.closest('.hovf-menu, .hovf-btn')) hclose(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hclose(); });
  const startAll = () => {
    scanAll();
    new MutationObserver(ms => {
      for (const m of ms) {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && ((n.matches && n.matches('.bv, .bvside, .dcap, .bvbar, .bmbar, .dock, .dslot, .dgrp')) || (n.querySelector && n.querySelector('.bvside, .bvbar, .bmbar')))) {
            soon(); return;
          }
        }
      }
    }).observe(document.getElementById('grid') || document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startAll); else startAll();
  window.TimotheosSideOvf = { fit, scan: scanAll, hfit, hscan };
})();
