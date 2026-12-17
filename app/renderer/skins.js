/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* Android has two screens: Quiet Reader on phones (skin-a.js, built from the pieces in pui.js) and the Tablet Workbench on tablets.
 * The first start chooses by the size of the device (no picker); More → Change screen switches between the two.
 * Clear Tabs and Study Desk were retired in 0.6.188: a phone that used one opens in Quiet Reader and is told so once. */
/* global PUI, TimotheosSkinIcons, TimotheosPhone, state, views, addView, ensureInfo */
(function () {
  const $ = s => document.querySelector(s);
  const root = document.documentElement;
  const SK = {
    a: { name: 'Quiet Reader', dark: true, line: 'Only the words. A tap, a hold or a swipe brings the tools.', mod: () => window.SkinA }
  };
  let cur = null, timer = 0;
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };

  /* ---- a second Bible below the first (Parallel / split desk) ---- */
  function otherBibleId() { const g = TimotheosPhone.groups().find(x => x.bv && x.id !== bibleGroupId()); return g ? g.id : null; }
  function bibleGroupId() { const g = TimotheosPhone.groups().find(x => x.bv && x.id === 'bv' + state.active) || TimotheosPhone.groups().find(x => x.bv); return g ? g.id : 'bv0'; }
  async function secondBible() {
    let id = otherBibleId(); if (id) return id;
    const have = new Set(views().map(v => v.bible)); const other = (state.modules.bibles || []).find(b => !have.has(b.id));
    if (!other || typeof addView !== 'function') return null;
    const keep = state.active; await addView(other.id); await new Promise(r => setTimeout(r, 350));
    if (typeof setActive === 'function') setActive(keep); TimotheosPhone.show(bibleGroupId());
    return otherBibleId();
  }
  async function parallel(on) {
    const now = !!TimotheosPhone.splitId(); const want = on == null ? !now : on;
    if (!want) { TimotheosPhone.split(null); return refresh(); }
    PUI.clearPages(); TimotheosPhone.show(bibleGroupId());
    const id = await secondBible(); if (!id) { PUI.flash('Only one Bible is installed. Import a second Bible to read two side by side.'); return; }
    TimotheosPhone.split(id); plain(); refresh();
  }
  // the lower Bible starts as plain text like the top one: a view kept from the desktop layout may have had the
  // word-over-word (interlinear) display or Strong's turned on; once reset, what is chosen for it later is kept
  function plain() {
    const t = PUI.par.top(), b = PUI.par.bot(); const v = views()[b]; if (t == null || b == null || !v || v.parPlain) return;
    v.parPlain = true;
    for (const k of ['columns', 'strongs', 'morph', 'lemma']) if (effShow(k, b) !== effShow(k, t) && typeof toggleViewShow === 'function') toggleViewShow(b, k, effShow(k, t));
    if (typeof storeViews === 'function') storeViews();
  }
  // (made again after the screen's icons are in, so the arrows show)
  function fillStrip() {
    const d = document.querySelector('.pdiv'); if (!d) return;
    d.innerHTML = `<i></i><button type="button" class="pd-ref" data-pd="ref"><span></span>${PUI.ic('chevD', 20)}</button><button type="button" class="pchip pd-bib" data-pd="bible"><span></span>${PUI.ic('chevD', 14)}</button><button type="button" class="pchip ghost pd-sync" data-pd="sync" aria-label="Sync with the top Bible" title="Sync with the top Bible">${PUI.ic('sync', 18)}</button><button type="button" class="pchip ghost pd-aa" data-pd="aa" aria-label="Text format for the lower Bible">${PUI.ic('text', 18)}</button>`;
  }
  // choose a place / a Bible for one pane (the lower Bible, when it is the one asked, starts reading by itself)
  function place(i) {
    if (i == null) i = PUI.par.top(); PUI.par.focus(i);
    if (PUI.par.on() && i === PUI.par.bot() && PUI.par.linked(i) && typeof toggleLink === 'function') toggleLink(i);
    PUI.goSheetGrid();
  }
  function bible(i) { if (i == null) i = PUI.par.top(); PUI.par.focus(i); PUI.chooseBible(); }
  function wireDivider() {
    const d = document.createElement('div'); d.className = 'pdiv';
    document.body.appendChild(d); fillStrip();
    // the lower Bible has its own place and its own Bible: these two choose them
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-pd]'); if (!b) return; e.stopPropagation();
      const i = PUI.par.bot(); if (i == null) return;
      if (b.dataset.pd === 'bible') return bible(i);
      if (b.dataset.pd === 'aa') return PUI.formatFor(i);
      if (b.dataset.pd === 'sync') { PUI.par.focus(i); if (typeof toggleLink === 'function' && !PUI.par.linked(i)) toggleLink(i); return refresh(); }
      place(i);
    });
    d.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      e.preventDefault(); d.setPointerCapture(e.pointerId);
      const mv = ev => { const top = parseFloat(getComputedStyle(root).getPropertyValue('--sk-top')) || 0, bot = parseFloat(getComputedStyle(root).getPropertyValue('--sk-bot')) || 0;
        const f = Math.max(.2, Math.min(.8, (ev.clientY - top) / (innerHeight - top - bot))); root.style.setProperty('--sk-sp', f.toFixed(3)); };
      const up = () => { d.removeEventListener('pointermove', mv); d.removeEventListener('pointerup', up); d.removeEventListener('pointercancel', up); };
      d.addEventListener('pointermove', mv); d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
    });
  }
  // the strip shows the lower Bible's place and Bible; the top label and the strip share one width so the two Bible names line up
  function strip() {
    const d = document.querySelector('.pdiv'); if (!d) return;
    if (!PUI.par.on() || !cur) { root.style.removeProperty('--par-w'); root.style.removeProperty('--par-bw'); return; }
    const t = PUI.par.top(), b = PUI.par.bot(); if (b == null) return;
    const lab = PUI.par.label(b), ab = PUI.par.abbr(b);
    const rs = d.querySelector('.pd-ref span'); if (rs.textContent !== lab) rs.textContent = lab;
    const bs = d.querySelector('.pd-bib span'); if (bs.textContent !== ab) bs.textContent = ab;
    d.querySelector('.pd-sync').style.display = PUI.par.linked(b) ? 'none' : '';
    const tl = document.querySelector(`#workbench .bv[data-i="${t}"] .bvtext .sk-ttl span`);
    const w = el => { if (!el) return 0; const r = document.createRange(); r.selectNodeContents(el); return Math.ceil(r.getBoundingClientRect().width); };
    const need = Math.min(Math.max(w(tl), w(rs)) + 2, Math.round(innerWidth * .5));
    if (root.style.getPropertyValue('--par-w') !== need + 'px') root.style.setProperty('--par-w', need + 'px');
  }
  function refresh() { if (!cur || document.hidden) return; try { PUI.decorateAll(); } catch (e) { /* */ } try { strip(); } catch (e) { /* */ } const m = SK[cur].mod(); if (m && m.refresh) m.refresh(); }

  /* ---- choosing ---- */
  function apply(k) {
    if (!SK[k]) return;
    if (cur && SK[cur].mod()) SK[cur].mod().unmount();
    PUI.closeSheet(); PUI.clearPages(); PUI.H.tap = null; PUI.H.hold = null;
    TimotheosPhone.split(null); TimotheosPhone.overlay(null); TimotheosPhone.show(bibleGroupId());
    cur = k; root.classList.add('sk', 'sk-a');
    root.classList.remove('sk-selecting', 'pg-open', 'sk-baroff'); root.style.removeProperty('--sk-sp');
    root.dataset.ui = k; colors();
    if (window.TimotheosSkinIcons) TimotheosSkinIcons.install(); fillStrip();
    SK[k].mod().mount(); PUI.decorateAll();
    lsSet('tw.ui', k); try { sessionStorage.setItem('tw.ui', k); } catch (e) { /* */ } if (typeof save === 'function' && state && state.settings) save({ androidUi: k });
    clearInterval(timer); timer = setInterval(refresh, 1500);
    window.dispatchEvent(new Event('resize'));
  }
  // the Options' own skins set data-theme back: the screen's own stays
  new MutationObserver(() => { if (!cur || !root.classList.contains('sk')) return; const w = effDark() ? 'dark' : 'light'; if (root.dataset.theme !== w) root.dataset.theme = w; }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  const MINI = {
    a: '<div class="mp a"><i class="t"></i><i class="t s"></i><i class="t"></i><i class="t s"></i><i class="t"></i><b class="cap"></b></div>'
  };
  function picker(again) {
    const old = $('#skPick'); if (old) old.remove(); if (window.PUI) PUI.closeSheet();
    const last = lsGet('tw.ui');
    const d = document.createElement('div'); d.id = 'skPick';
    const tabCard = `<button type="button" class="skp-card" data-k="tablet"><div class="mp c"><u class="bar"></u><i class="t"></i><i class="t"></i><s class="dr"></s></div><span class="skp-t">Tablet Workbench${last === 'tablet' ? '<em>last time</em>' : ''}</span><span class="skp-d">Full multi-pane desktop layout with touch-friendly buttons, icons, and menus.</span></button>`;
    d.innerHTML = `<div class="skp-in"><h1>Timotheos</h1><p class="skp-sub">Choose the screen. Timotheos remembers your choice.</p><div class="skp-cards">${['a'].map(k => `<button type="button" class="skp-card" data-k="${k}">${MINI[k]}<span class="skp-t">${SK[k].name}${last === k ? '<em>last time</em>' : ''}</span><span class="skp-d">${SK[k].line}</span></button>`).join('')}${tabCard}</div><p class="skp-foot">Both screens have every feature of Timotheos. You can change this later from More → Change screen.</p>${again ? '<button type="button" class="skp-x" data-k="">Keep the current screen</button>' : ''}</div>`;
    document.body.appendChild(d);
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k;
      d.classList.add('out'); setTimeout(() => d.remove(), 220);
      if (k === 'tablet') {
        lsSet('tw.ui', 'tablet'); if (typeof save === 'function' && state && state.settings) save({ androidUi: 'tablet' });
        if (cur && SK[cur].mod()) SK[cur].mod().unmount();
        cur = null;
        root.classList.remove('mobile', 'phone', 'sk', 'sk-a', 'sk-selecting', 'pg-open', 'sk-baroff');
        root.classList.add('tablet', 'sk-boot-done');
        bars();
        window.dispatchEvent(new Event('resize'));
      } else if (k) {
        root.classList.remove('tablet');
        root.classList.add('mobile');
        apply(k);
      }
    });
    return d;
  }
  // Android: tell the system which colour to paint behind the status and navigation bars, and whether their icons are light or dark
  function bars() {
    if (!window.TwBars) return;
    try {
      const cs = getComputedStyle(root);
      let c = root.classList.contains('sk')
        ? cs.getPropertyValue('--p-bg').trim()
        : (root.classList.contains('tablet') ? (cs.getPropertyValue('--bg').trim() || cs.getPropertyValue('--panel').trim()) : '');
      if (!/^#[0-9a-f]{6}$/i.test(c)) c = '#0d0f13';
      const n = parseInt(c.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      window.TwBars.set(c, lum > 0.6);
    } catch (e) { /* no bars to colour */ }
  }
  /* the colour skins of Options (Narra, Sepia, Slate, ...) recolour every page of the three screens; the structure stays.
     "Screen colours" (the default) keeps each screen's own palette. */
  const hexRgb = h => { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgba = (h, a) => `rgba(${hexRgb(h).join(',')},${a})`;
  const lumOf = h => { const [r, g, b] = hexRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  function themeVars(s) {
    const v = s.v, dk = !!s.dark;
    return { '--p-bg': v.textbg, '--p-bg2': v.panel, '--p-ink': v.text, '--p-ink2': v.heading, '--p-muted': v.muted, '--p-acc': v.accent, '--p-acc2': v.accent,
      '--p-onacc': lumOf(v.accent) > 0.55 ? '#15120d' : '#ffffff', '--p-accsoft': rgba(v.accent, .14), '--p-accline': rgba(v.accent, .4),
      '--p-surf': v.panel, '--p-segon': v.card, '--p-segsh': dk ? 'none' : '0 1px 3px rgba(0,0,0,.08)', '--p-chip': v.panel, '--p-pill': v.panel, '--p-tile': v.panel, '--p-card': v.card, '--p-sheet': v.card,
      '--p-line': v.line, '--p-grab': rgba(v.text, .2), '--p-selv': rgba(v.text, .04), '--p-markv': rgba(v.text, .07), '--p-speak': rgba(v.accent, .14), '--p-markw': rgba(v.accent, .3),
      '--p-bar': rgba(v.accent, .25), '--p-on2': rgba(v.accent, .15), '--p-on2line': rgba(v.accent, .4), '--p-glass': rgba(v.card, .96), '--p-drawer': v.card,
      '--p-float': v.card, '--p-tabs': rgba(v.textbg, .97), '--p-pop': dk ? v.card : v.heading, '--p-popink': dk ? v.text : v.textbg };
  }
  const PV = Object.keys(themeVars({ v: new Proxy({}, { get: () => '#000000' }) }));

  /* ---- Watchmaker Phone Toolbar & 10 Bible Text Backgrounds ---- */
  const WM_PAGES = {
    skin:      { name: 'Skin default (follow chosen skin)', dark: null },
    vellum:    { name: 'Warm Vellum · light', dark: false, bg: '#faf6ee', bg2: '#f2ebe0', card: '#fffcf6', line: 'rgba(45,34,20,.11)', ink: '#1f1c18', muted: '#786e60', acc: '#9c7435', recTone: 'obsidian', recKey: 'gold',
      tex: 'radial-gradient(rgba(130,100,55,.045) .7px, transparent .7px)', size: '6px 6px', vig: 'inset 0 0 36px rgba(130,95,45,.07)' },
    cotton:    { name: 'Cotton Rag Book · light', dark: false, bg: '#f6f5f1', bg2: '#ecebe6', card: '#ffffff', line: 'rgba(30,28,24,.10)', ink: '#1c1b19', muted: '#6b6964', acc: '#87632a', recTone: 'alabaster', recKey: 'gold',
      tex: 'repeating-linear-gradient(0deg, rgba(0,0,0,.015) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgba(0,0,0,.012) 0 1px, transparent 1px 4px)', size: 'auto', vig: 'none' },
    parchment: { name: 'Heirloom Parchment · light', dark: false, bg: '#efe4ce', bg2: '#e5d6b8', card: '#f8eed9', line: 'rgba(85,58,32,.15)', ink: '#302317', muted: '#6e5c47', acc: '#87252f', recTone: 'walnut', recKey: 'oxblood',
      tex: 'radial-gradient(ellipse at 50% 35%, rgba(255,250,238,.45) 0%, transparent 72%), repeating-linear-gradient(45deg, rgba(110,76,36,.025) 0 1px, transparent 1px 5px)', size: 'auto', vig: 'inset 0 0 44px rgba(105,68,26,.14)' },
    sage:      { name: 'Sage Botanical · light', dark: false, bg: '#eef4ee', bg2: '#e3ece3', card: '#f8fcf8', line: 'rgba(26,62,42,.11)', ink: '#18261e', muted: '#536b5c', acc: '#2a7549', recTone: 'forest', recKey: 'brass',
      tex: 'radial-gradient(rgba(36,84,56,.038) .7px, transparent .7px)', size: '7px 7px', vig: 'inset 0 0 34px rgba(32,74,48,.06)' },
    mist:      { name: 'Morning Mist · light', dark: false, bg: '#edf1f7', bg2: '#e1e8f2', card: '#f7faff', line: 'rgba(26,42,68,.11)', ink: '#162132', muted: '#54647d', acc: '#2b5ea8', recTone: 'navy', recKey: 'silver',
      tex: 'linear-gradient(180deg, rgba(255,255,255,.45) 0%, transparent 40%, rgba(165,185,215,.12) 100%)', size: 'auto', vig: 'none' },
    blush:     { name: 'Blush Linen · light', dark: false, bg: '#f8f0ec', bg2: '#efe3dd', card: '#fff9f7', line: 'rgba(110,46,52,.12)', ink: '#291c1b', muted: '#755c5a', acc: '#8a2b36', recTone: 'oxblood', recKey: 'gold',
      tex: 'repeating-linear-gradient(90deg, rgba(120,52,58,.022) 0 1px, transparent 1px 5px)', size: 'auto', vig: 'inset 0 0 36px rgba(120,52,58,.07)' },
    obsidian:  { name: 'Quiet Obsidian · dark', dark: true, bg: '#0f1013', bg2: '#171a21', card: '#1b1f27', line: 'rgba(255,255,255,.09)', ink: '#ece6d8', muted: '#8f897c', acc: '#d8b46f', recTone: 'obsidian', recKey: 'gold',
      tex: 'radial-gradient(ellipse at 50% 0%, rgba(216,180,111,.045) 0%, transparent 55%)', size: 'auto', vig: 'none' },
    oled:      { name: 'True OLED Ink · dark', dark: true, bg: '#000000', bg2: '#111111', card: '#161616', line: 'rgba(255,255,255,.11)', ink: '#e6e0d4', muted: '#8a857b', acc: '#e8a63c', recTone: 'obsidian', recKey: 'amber',
      tex: 'none', size: 'auto', vig: 'none' },
    midnight:  { name: 'Midnight Velvet · dark', dark: true, bg: '#0e1525', bg2: '#152038', card: '#1a2742', line: 'rgba(140,182,255,.15)', ink: '#e4eaf6', muted: '#8d9cb8', acc: '#8ab4ff', recTone: 'navy', recKey: 'silver',
      tex: 'radial-gradient(ellipse at 50% 0%, rgba(125,170,255,.08) 0%, transparent 58%)', size: 'auto', vig: 'inset 0 0 42px rgba(0,0,0,.30)' },
    espresso:  { name: 'Warm Espresso Night · dark', dark: true, bg: '#17120e', bg2: '#221a14', card: '#281f18', line: 'rgba(235,200,160,.13)', ink: '#eadcc9', muted: '#9c8a76', acc: '#de9a60', recTone: 'walnut', recKey: 'copper',
      tex: 'radial-gradient(ellipse at 50% 10%, rgba(214,141,84,.06) 0%, transparent 60%)', size: 'auto', vig: 'inset 0 0 40px rgba(0,0,0,.34)' }
  };
  const WM_SURFACES = [
    ['brushed', 'Brushed Hairline Metal'],
    ['cloth', 'Bookcloth Weave'],
    ['glass', 'Smoked Crystal Glass'],
    ['fluted', 'Fluted Watch Bezel'],
    ['bookplate', 'Inlaid Bookplate Rule'],
    ['sunray', 'Sunray Dial Sheen'],
    ['leather', 'Debossed Fine Leather'],
    ['aperture', 'Date-Window Aperture']
  ];
  const WM_PAGE_SURFACES = [
    ['default', 'Default (from background)'],
    ['none', 'Smooth solid (no texture)'],
    ['cloth', 'Bookcloth Weave'],
    ['brushed', 'Brushed Hairline Metal'],
    ['glass', 'Soft Frosted Sheen'],
    ['fluted', 'Fluted Vertical Ribbing'],
    ['bookplate', 'Inlaid Bookplate Vignette'],
    ['sunray', 'Sunray Dial Glow'],
    ['leather', 'Debossed Fine Leather']
  ];
  const WM_PAGE_TONES = {
    default:   { name: 'Default (from background)', dark: null },
    obsidian:  { name: 'Obsidian · dark', dark: true, bg: '#131417', bg2: '#1b1d22', card: '#20232a', line: 'rgba(255,255,255,.09)', ink: '#f2ece0', muted: '#958f83', acc: '#d8b46f', recTone: 'obsidian', recKey: 'gold' },
    alabaster: { name: 'Alabaster · light', dark: false, bg: '#faf7f1', bg2: '#f0eae0', card: '#ffffff', line: 'rgba(45,34,20,.10)', ink: '#1e1b18', muted: '#70685c', acc: '#9a7239', recTone: 'alabaster', recKey: 'gold' },
    linen:     { name: 'Warm Linen · light', dark: false, bg: '#ebe2d1', bg2: '#e0d5c0', card: '#f5eee0', line: 'rgba(85,58,32,.14)', ink: '#2f2114', muted: '#6b5845', acc: '#8c5a26', recTone: 'linen', recKey: 'copper' },
    navy:      { name: 'Tailored Navy · dark', dark: true, bg: '#131d30', bg2: '#1a2740', card: '#20304f', line: 'rgba(212,182,115,.16)', ink: '#eff3fa', muted: '#93a2bd', acc: '#dfb860', recTone: 'navy', recKey: 'gold' },
    walnut:    { name: 'Espresso Walnut · dark', dark: true, bg: '#1d150f', bg2: '#291e16', card: '#31241a', line: 'rgba(235,208,148,.14)', ink: '#f0e2ca', muted: '#a5917a', acc: '#e2b578', recTone: 'walnut', recKey: 'copper' },
    oxblood:   { name: 'Imperial Oxblood · dark', dark: true, bg: '#2b1015', bg2: '#3b161d', card: '#451a22', line: 'rgba(232,198,130,.16)', ink: '#faf1e2', muted: '#bfa19b', acc: '#e3c078', recTone: 'oxblood', recKey: 'gold' },
    forest:    { name: 'Botanical Forest · dark', dark: true, bg: '#112119', bg2: '#183024', card: '#1e3b2c', line: 'rgba(220,200,138,.15)', ink: '#eef5ef', muted: '#8fa99a', acc: '#d4ba77', recTone: 'forest', recKey: 'brass' }
  };
  const WM_TONES = {
    matched:   { name: 'Matched to page' },
    obsidian:  { name: 'Obsidian', base: '#181715', top: '#272522', bot: '#141311', ink: '#faf6ee', ring: 'rgba(216,180,111,.34)', inlay: 'rgba(216,180,111,.46)', hi: 'rgba(255,250,235,.15)', lo: 'rgba(255,255,255,.045)', glass: 'rgba(22,21,19,.74)', well: 'rgba(0,0,0,.36)', wline: 'rgba(255,255,255,.09)', sh: '0 8px 20px rgba(12,10,8,.28)' },
    alabaster: { name: 'Alabaster', base: '#f4efe6', top: '#fffdf9', bot: '#ece5d8', ink: '#1e1b18', ring: 'rgba(130,104,62,.24)', inlay: 'rgba(165,130,72,.48)', hi: 'rgba(255,255,255,.85)', lo: 'rgba(95,75,45,.055)', glass: 'rgba(255,252,246,.76)', well: 'rgba(95,78,52,.08)', wline: 'rgba(95,78,52,.14)', sh: '0 6px 16px rgba(30,22,10,.12)' },
    linen:     { name: 'Warm Linen', base: '#e6dccb', top: '#f0e8da', bot: '#dfd3be', ink: '#332314', ring: 'rgba(110,78,42,.24)', inlay: 'rgba(138,96,46,.48)', hi: 'rgba(255,250,240,.68)', lo: 'rgba(90,62,30,.065)', glass: 'rgba(235,225,206,.78)', well: 'rgba(85,58,28,.09)', wline: 'rgba(85,58,28,.16)', sh: '0 6px 16px rgba(45,28,10,.13)' },
    navy:      { name: 'Tailored Navy', base: '#18243a', top: '#243554', bot: '#131d30', ink: '#f3f6fc', ring: 'rgba(212,182,115,.36)', inlay: 'rgba(218,188,122,.48)', hi: 'rgba(215,232,255,.17)', lo: 'rgba(255,255,255,.05)', glass: 'rgba(22,34,56,.76)', well: 'rgba(7,13,25,.42)', wline: 'rgba(180,205,245,.12)', sh: '0 8px 20px rgba(10,18,36,.30)' },
    walnut:    { name: 'Espresso Walnut', base: '#2d2016', top: '#3e2c1f', bot: '#231810', ink: '#ebd094', ring: 'rgba(235,208,148,.34)', inlay: 'rgba(225,190,120,.48)', hi: 'rgba(255,232,196,.15)', lo: 'rgba(255,228,190,.048)', glass: 'rgba(44,30,20,.78)', well: 'rgba(16,9,4,.42)', wline: 'rgba(235,208,148,.14)', sh: '0 8px 20px rgba(32,18,8,.32)' },
    oxblood:   { name: 'Imperial Oxblood', base: '#541820', top: '#6b202a', bot: '#421118', ink: '#fcf4e4', ring: 'rgba(232,198,130,.36)', inlay: 'rgba(238,204,134,.50)', hi: 'rgba(255,220,220,.16)', lo: 'rgba(255,225,225,.05)', glass: 'rgba(86,24,32,.78)', well: 'rgba(32,6,10,.42)', wline: 'rgba(255,215,200,.14)', sh: '0 8px 20px rgba(52,10,16,.32)' },
    forest:    { name: 'Botanical Forest', base: '#173124', top: '#214433', bot: '#11261c', ink: '#f2f7f2', ring: 'rgba(220,200,138,.32)', inlay: 'rgba(220,200,138,.46)', hi: 'rgba(215,250,232,.15)', lo: 'rgba(220,255,235,.048)', glass: 'rgba(22,48,36,.78)', well: 'rgba(6,20,13,.42)', wline: 'rgba(200,240,218,.12)', sh: '0 8px 20px rgba(10,32,20,.30)' }
  };
  const WM_FINISHES = [['metal', 'Brushed Metal'], ['enamel', 'Matte Enamel']];
  const WM_MENU_SIDES = [['left', 'Left'], ['right', 'Right']];
  const WM_SIZES = [['1', 'Compact (100%)'], ['1.15', 'Medium (115%)'], ['1.3', 'Large (130%)'], ['1.45', 'Extra Large (145%)'], ['1.6', 'Huge (160%)']];
  const WM_PILL_TILTS = [['0', 'Horizontal (0°)'], ['-90', 'Tilted 90° left'], ['90', 'Tilted 90° right']];
  const WM_NAV_PILL_STYLES = [
    ['classic', 'Classic Capsule'],
    ['split-pebbles', 'Split Twin Pebbles'],
    ['vertical-totem', 'Stacked Vertical Totem'],
    ['liquid-mercury', 'Liquid Mercury Drop'],
    ['clover-dpad', 'Clover D-Pad'],
    ['teardrop-leaf', 'Teardrop Leaf'],
    ['vertical-beads', 'Vertical Split Beads'],
    ['peanut-hourglass', 'Peanut Hourglass'],
    ['half-moon-dock', 'Half-Moon Edge Dock'],
    ['nature-sunflower', 'Nature · Sunflower Bloom'],
    ['nature-dove', 'Nature · Dove Wings'],
    ['nature-monarch', 'Nature · Monarch Butterfly'],
    ['nature-olive', 'Nature · Olive Branch'],
    ['nature-lotus', 'Nature · Lotus Blossom'],
    ['nature-cedar', 'Nature · Cedar Crest'],
    ['nature-honeycomb', 'Nature · Honeybee Comb'],
    ['nature-wave', 'Nature · Ocean Wave Crest']
  ];
  const WM_NAV_PILL_COLORS = [['natural', 'Natural colors'], ['matched', 'Matched to skin']];
  const _sfPetals = Array.from({ length: 12 }, (_, i) => `<ellipse class="nat-petal" cx="0" cy="-22" rx="5.5" ry="10.5" fill="${i % 2 ? '#f4b938' : '#ffd45c'}" transform="rotate(${i * 30})"/>`).join('');
  const WM_NAV_PILL_SVGS = {
    'nature-sunflower': `<svg class="np-svg" width="174" height="68" viewBox="0 0 174 68" fill="none"><path class="nat-wing" d="M87 34 C64 16, 26 16, 8 34 C26 52, 64 52, 87 34 Z" fill="#3a6b42" stroke="#6aa66e" stroke-width="1.3"/><path class="nat-wing" d="M87 34 C110 16, 148 16, 166 34 C148 52, 110 52, 87 34 Z" fill="#3a6b42" stroke="#6aa66e" stroke-width="1.3"/><g transform="translate(87 34)">${_sfPetals}</g><circle class="nat-core" cx="87" cy="34" r="16.5" fill="#4e2e16" stroke="#f7c954" stroke-width="2"/><circle cx="87" cy="34" r="13" fill="none" stroke="rgba(255,212,92,0.35)" stroke-dasharray="2 2"/></svg>`,
    'nature-dove': `<svg class="np-svg" width="184" height="66" viewBox="0 0 184 66" fill="none"><path class="nat-wing" d="M86 38 C70 20, 42 8, 8 14 C18 26, 20 34, 14 40 C28 42, 34 46, 28 52 C48 54, 70 50, 86 44 Z" fill="#f3efe6" stroke="#d8c8a8" stroke-width="1.4"/><path d="M74 36 C56 26, 36 22, 18 24" stroke="rgba(160,136,96,0.38)" stroke-width="1.2" stroke-linecap="round"/><path d="M72 42 C54 36, 38 35, 24 38" stroke="rgba(160,136,96,0.32)" stroke-width="1.1" stroke-linecap="round"/><path class="nat-wing" d="M98 38 C114 20, 142 8, 176 14 C166 26, 164 34, 170 40 C156 42, 150 46, 156 52 C136 54, 114 50, 98 44 Z" fill="#f3efe6" stroke="#d8c8a8" stroke-width="1.4"/><path d="M110 36 C128 26, 148 22, 166 24" stroke="rgba(160,136,96,0.38)" stroke-width="1.2" stroke-linecap="round"/><path d="M112 42 C130 36, 146 35, 160 38" stroke="rgba(160,136,96,0.32)" stroke-width="1.1" stroke-linecap="round"/><circle class="nat-core" cx="92" cy="38" r="19" fill="#d8b46f" stroke="#faf6ee" stroke-width="2.2"/></svg>`,
    'nature-monarch': `<svg class="np-svg" width="168" height="74" viewBox="0 0 168 74" fill="none"><path class="nat-wing" d="M80 36 C68 10, 26 2, 12 18 C4 28, 16 42, 34 43 C18 48, 18 64, 38 66 C58 68, 72 52, 80 42 Z" fill="#d9722c" stroke="#2a1910" stroke-width="2.2"/><path class="nat-wing" d="M88 36 C100 10, 142 2, 156 18 C164 28, 152 42, 134 43 C150 48, 150 64, 130 66 C110 68, 96 52, 88 42 Z" fill="#d9722c" stroke="#2a1910" stroke-width="2.2"/><circle cx="24" cy="20" r="2.2" fill="#fff2d6" opacity=".8"/><circle cx="144" cy="20" r="2.2" fill="#fff2d6" opacity=".8"/><rect class="nat-core" x="70" y="14" width="28" height="48" rx="14" fill="#231812" stroke="#f2c46d" stroke-width="1.8"/></svg>`,
    'nature-olive': `<svg class="np-svg" width="176" height="62" viewBox="0 0 176 62" fill="none"><path d="M16 42 Q88 26 160 42" stroke="#8a6d43" stroke-width="2.6" stroke-linecap="round"/><path class="nat-wing" d="M84 32 C62 10, 26 12, 10 30 C28 48, 60 48, 84 34 Z" fill="#5c7858" stroke="#9ab594" stroke-width="1.3"/><path class="nat-wing" d="M92 32 C114 10, 150 12, 166 30 C148 48, 116 48, 92 34 Z" fill="#5c7858" stroke="#9ab594" stroke-width="1.3"/><ellipse class="nat-core" cx="88" cy="31" rx="17" ry="20" fill="#c79e4a" stroke="#f5e6c4" stroke-width="1.8"/></svg>`,
    'nature-lotus': `<svg class="np-svg" width="172" height="68" viewBox="0 0 172 68" fill="none"><path class="nat-wing2" d="M86 52 C56 54, 24 48, 8 30 C28 18, 60 22, 86 40 Z" fill="#b55b72" stroke="#f0b6c4" stroke-width="1.3"/><path class="nat-wing2" d="M86 52 C116 54, 148 48, 164 30 C144 18, 112 22, 86 40 Z" fill="#b55b72" stroke="#f0b6c4" stroke-width="1.3"/><path class="nat-wing" d="M86 54 C64 48, 52 30, 58 14 C74 16, 84 28, 86 42 Z" fill="#d97b93" stroke="#f8ced8" stroke-width="1.2"/><path class="nat-wing" d="M86 54 C108 48, 120 30, 114 14 C98 16, 88 28, 86 42 Z" fill="#d97b93" stroke="#f8ced8" stroke-width="1.2"/><path class="nat-core" d="M86 8 C98 18, 104 34, 102 48 C96 56, 76 56, 70 48 C68 34, 74 18, 86 8 Z" fill="#efc267" stroke="#fff4d6" stroke-width="1.6"/></svg>`,
    'nature-cedar': `<svg class="np-svg" width="176" height="64" viewBox="0 0 176 64" fill="none"><path class="nat-wing" d="M84 32 L58 14 L54 22 L30 16 L28 26 L8 28 L24 44 L48 42 L54 50 L84 42 Z" fill="#234a38" stroke="#5c9c7d" stroke-width="1.3" stroke-linejoin="round"/><path class="nat-wing" d="M92 32 L118 14 L122 22 L146 16 L148 26 L168 28 L152 44 L128 42 L122 50 L92 42 Z" fill="#234a38" stroke="#5c9c7d" stroke-width="1.3" stroke-linejoin="round"/><circle class="nat-core" cx="88" cy="34" r="18.5" fill="#d99432" stroke="#f7dca4" stroke-width="1.8"/></svg>`,
    'nature-honeycomb': `<svg class="np-svg" width="154" height="62" viewBox="0 0 154 62" fill="none"><polygon class="nat-wing" points="30,10 52,10 63,31 52,52 30,52 19,31" fill="#4f3918" stroke="#d8a846" stroke-width="1.6"/><polygon class="nat-wing" points="102,10 124,10 135,31 124,52 102,52 91,31" fill="#4f3918" stroke="#d8a846" stroke-width="1.6"/><polygon class="nat-core" points="64,6 90,6 103,31 90,56 64,56 51,31" fill="#e5a928" stroke="#fff0b8" stroke-width="2"/></svg>`,
    'nature-wave': `<svg class="np-svg" width="172" height="64" viewBox="0 0 172 64" fill="none"><path class="nat-wing" d="M12 40 C22 14, 52 12, 86 24 C120 36, 146 14, 160 22 C168 38, 148 56, 114 54 C84 52, 54 58, 22 50 C14 48, 10 44, 12 40 Z" fill="#1b5d6e" stroke="#6cc9d8" stroke-width="1.5"/><path d="M18 36 C34 22, 60 22, 86 30 C114 38, 138 28, 154 26" stroke="rgba(224,250,255,0.55)" stroke-width="2" stroke-linecap="round"/><circle class="nat-core" cx="86" cy="34" r="18" fill="#9ae2e8" stroke="#f0fdff" stroke-width="2"/></svg>`
  };
  const WM_NAV_PILL_SIZES = [
    ['0.75', 'Extra Small (75%)'],
    ['0.85', 'Small (85%)'],
    ['1', 'Normal (100%)'],
    ['1.15', 'Large (115%)'],
    ['1.3', 'Extra Large (130%)'],
    ['1.45', 'Huge (145%)']
  ];
  const _navPillAddons = [];
  function allNavPillStyles() { return WM_NAV_PILL_STYLES.concat(_navPillAddons.map(x => [x.id, x.name])); }
  function applyNavPillArt(np, styleId) {
    if (!np) return;
    const svg = WM_NAV_PILL_SVGS[styleId] || '';
    let art = np.querySelector(':scope > .np-art');
    if (!svg) { if (art) art.remove(); return; }
    if (!art) { art = document.createElement('div'); art.className = 'np-art'; art.setAttribute('aria-hidden', 'true'); np.insertBefore(art, np.firstChild); }
    if (art.dataset.svgId !== styleId) { art.dataset.svgId = styleId; art.innerHTML = svg; }
  }
  window.TimotheosNavPills = {
    list: allNavPillStyles,
    applyArt: applyNavPillArt,
    register(spec) {
      if (!spec || !spec.id || !spec.name) return false;
      const id = String(spec.id).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!id) return false;
      const idx = _navPillAddons.findIndex(x => x.id === id);
      if (idx >= 0) _navPillAddons[idx] = { id, name: String(spec.name) };
      else _navPillAddons.push({ id, name: String(spec.name) });
      if (spec.svg) WM_NAV_PILL_SVGS[id] = String(spec.svg);
      if (spec.css) {
        let st = document.querySelector(`style[data-np-addon="${id}"]`);
        if (!st) { st = document.createElement('style'); st.dataset.npAddon = id; document.head.appendChild(st); }
        st.textContent = String(spec.css);
      }
      if (window.TimotheosSkins && TimotheosSkins.colors) TimotheosSkins.colors();
      return true;
    }
  };
  const WM_KEYS = {
    matched: { name: 'Matched to page' },
    gold:    { name: 'Champagne Gold', metal: 'linear-gradient(135deg,#ebd094 0%,#c89f54 55%,#b68a3e 100%)', mink: '#1a1409', enamel: '#8a5a12', eink: '#fffaf0' },
    silver:  { name: 'Brushed Silver', metal: 'linear-gradient(135deg,#dce6f7 0%,#a5badc 55%,#849ec9 100%)', mink: '#0f1626', enamel: '#3c74d6', eink: '#f4f8ff' },
    oxblood: { name: 'Oxblood Ruby', metal: 'linear-gradient(135deg,#a8333f 0%,#7c1f28 60%,#63161e 100%)', mink: '#faecd0', enamel: '#7e2029', eink: '#faecd0' },
    teal:    { name: 'Seafoam Titanium', metal: 'linear-gradient(135deg,#8ae5ce 0%,#4ec2a5 55%,#38a388 100%)', mink: '#0b1a16', enamel: '#2b947b', eink: '#f2fdf9' },
    copper:  { name: 'Burnished Copper', metal: 'linear-gradient(135deg,#e9b27e 0%,#c47d43 55%,#a8622b 100%)', mink: '#211207', enamel: '#a35622', eink: '#fff7ec' },
    brass:   { name: 'Forest Brass', metal: 'linear-gradient(135deg,#e5d29a 0%,#bfa35e 60%,#a58943 100%)', mink: '#122118', enamel: '#2f7d4f', eink: '#f6fbf7' },
    amber:   { name: 'Studio Amber', metal: 'linear-gradient(135deg,#ffbe55 0%,#e4941d 58%,#c77b0f 100%)', mink: '#181104', enamel: '#d98816', eink: '#181104' }
  };
  const SKIN_WM_REC = {
    parchment: ['obsidian', 'gold'], office: ['navy', 'silver'], sampaguita: ['forest', 'brass'],
    narra: ['walnut', 'copper'], sepia: ['walnut', 'oxblood'], slate: ['obsidian', 'gold'],
    midnight: ['navy', 'silver'], dusk: ['obsidian', 'teal'], angled_slate: ['obsidian', 'gold'],
    navy_paper: ['navy', 'gold'], studio_gunmetal: ['obsidian', 'amber'], frosted_slate: ['navy', 'silver'],
    drafting_silver: ['alabaster', 'silver']
  };
  function wmCfg() {
    const O = window.TimotheosOptions; const a = (O && O.appearance ? O.appearance() : null) || {};
    return {
      page: WM_PAGES[a.wmPage] ? a.wmPage : 'skin',
      pageSurface: WM_PAGE_SURFACES.some(x => x[0] === a.wmPageSurface) ? a.wmPageSurface : 'default',
      pageTone: WM_PAGE_TONES[a.wmPageTone] ? a.wmPageTone : 'default',
      surface: WM_SURFACES.some(x => x[0] === a.wmSurface) ? a.wmSurface : 'brushed',
      tone: WM_TONES[a.wmTone] ? a.wmTone : 'matched',
      finish: a.wmFinish === 'enamel' ? 'enamel' : 'metal',
      key: WM_KEYS[a.wmKey] ? a.wmKey : 'matched',
      menuSide: a.wmMenuSide === 'right' ? 'right' : 'left',
      size: WM_SIZES.some(x => x[0] === String(a.wmSize)) ? String(a.wmSize) : '1',
      pillMovable: a.wmPillMovable !== false,
      pillTilt: (a.wmPillTilt === '-90' || a.wmPillTilt === '90') ? a.wmPillTilt : '0',
      navPillStyle: allNavPillStyles().some(x => x[0] === a.wmNavPillStyle) ? a.wmNavPillStyle : 'classic',
      navPillSize: WM_NAV_PILL_SIZES.some(x => x[0] === String(a.wmNavPillSize)) ? String(a.wmNavPillSize) : '1',
      navPillColor: a.wmNavPillColorMode === 'matched' ? 'matched' : 'natural',
      hideStatus: a.wmHideStatus !== false,
      bibleMode: !!a.wmBibleMode,
      bibleModeScope: (a.wmBibleModeScope === 'notifications' || a.wmBibleModeScope === 'calls') ? a.wmBibleModeScope : 'all',
      bibleModeBooks: a.wmBibleModeBooks !== false,
      welcomePrompt: a.wmWelcomePrompt !== false
    };
  }
  function pageThemeVars(p) {
    const dk = !!p.dark;
    return {
      '--p-bg': p.bg, '--p-bg2': p.bg2, '--p-ink': p.ink, '--p-ink2': p.ink, '--p-muted': p.muted, '--p-acc': p.acc, '--p-acc2': p.acc,
      '--p-onacc': lumOf(p.acc) > 0.55 ? '#15120d' : '#ffffff', '--p-accsoft': rgba(p.acc, .14), '--p-accline': rgba(p.acc, .4),
      '--p-surf': p.bg2, '--p-segon': p.card, '--p-segsh': dk ? 'none' : '0 1px 3px rgba(0,0,0,.08)', '--p-chip': p.bg2, '--p-pill': p.bg2, '--p-tile': p.bg2, '--p-card': p.card, '--p-sheet': p.card,
      '--p-line': p.line, '--p-grab': rgba(p.ink, .2), '--p-selv': rgba(p.acc, .11), '--p-markv': rgba(p.ink, .07), '--p-speak': rgba(p.acc, .14), '--p-markw': rgba(p.acc, .3),
      '--p-bar': rgba(p.acc, .25), '--p-on2': rgba(p.acc, .15), '--p-on2line': rgba(p.acc, .4), '--p-glass': rgba(p.card, .94), '--p-drawer': p.card,
      '--p-float': p.card, '--p-tabs': rgba(p.bg, .97), '--p-pop': dk ? p.card : p.ink, '--p-popink': dk ? p.ink : p.bg
    };
  }
  function pageSurfaceStyle(surf, dk) {
    const lo = dk ? 'rgba(255,255,255,.038)' : 'rgba(65,48,24,.042)';
    const hi = dk ? 'rgba(255,250,235,.075)' : 'rgba(255,255,255,.55)';
    if (surf === 'none') return { tex: 'none', size: 'auto', vig: 'none' };
    if (surf === 'cloth') return { tex: `repeating-linear-gradient(45deg,${lo} 0 1px,transparent 1px 4px),repeating-linear-gradient(-45deg,${lo} 0 1px,transparent 1px 4px)`, size: 'auto', vig: 'none' };
    if (surf === 'brushed') return { tex: `repeating-linear-gradient(0deg,transparent 0 1px,${lo} 1px 2px),linear-gradient(125deg,transparent 20%,${hi} 48%,transparent 68%)`, size: 'auto', vig: 'none' };
    if (surf === 'glass') return { tex: `linear-gradient(180deg,${hi} 0%,transparent 36%,${lo} 100%)`, size: 'auto', vig: dk ? 'inset 0 0 36px rgba(255,255,255,.04)' : 'inset 0 0 36px rgba(60,45,20,.05)' };
    if (surf === 'fluted') return { tex: `repeating-linear-gradient(90deg,${lo} 0 1px,transparent 1px 6px)`, size: 'auto', vig: 'none' };
    if (surf === 'bookplate') return { tex: `radial-gradient(ellipse at 50% 35%,${hi} 0%,transparent 70%)`, size: 'auto', vig: dk ? 'inset 0 0 46px rgba(0,0,0,.38)' : 'inset 0 0 44px rgba(105,68,26,.14)' };
    if (surf === 'sunray') return { tex: `radial-gradient(ellipse 95% 65% at 50% 0%,${hi} 0%,transparent 62%)`, size: 'auto', vig: 'none' };
    if (surf === 'leather') return { tex: `radial-gradient(${lo} .8px,transparent .8px)`, size: '4px 4px', vig: dk ? 'inset 0 0 42px rgba(0,0,0,.35)' : 'inset 0 0 36px rgba(95,62,28,.11)' };
    return null;
  }
  function applyWatchmaker(skinId, dk) {
    const cfg = wmCfg();
    const pt = cfg.pageTone !== 'default' ? WM_PAGE_TONES[cfg.pageTone] : null;
    const pg = cfg.page !== 'skin' ? WM_PAGES[cfg.page] : null;
    const rec = pt ? [pt.recTone, pt.recKey] : (pg ? [pg.recTone, pg.recKey] : (SKIN_WM_REC[skinId] || ['obsidian', 'gold']));
    const toneId = cfg.tone === 'matched' ? rec[0] : cfg.tone;
    const keyId = cfg.key === 'matched' ? rec[1] : cfg.key;
    const tn = WM_TONES[toneId] || WM_TONES.obsidian;
    const ky = WM_KEYS[keyId] || WM_KEYS.gold;
    for (const [id] of WM_SURFACES) root.classList.toggle('wm-tex-' + id, id === cfg.surface);
    root.classList.toggle('wm-fin-metal', cfg.finish === 'metal');
    root.classList.toggle('wm-fin-enamel', cfg.finish === 'enamel');
    root.classList.toggle('wm-menu-right', cfg.menuSide === 'right');
    root.classList.toggle('wm-pill-movable', !!cfg.pillMovable);
    root.classList.toggle('wm-tilt-left', cfg.pillTilt === '-90');
    root.classList.toggle('wm-tilt-right', cfg.pillTilt === '90');
    root.style.setProperty('--wm-scale', cfg.size);
    root.style.setProperty('--np-scale', cfg.navPillSize || '1');
    root.classList.toggle('np-skin-matched', cfg.navPillColor === 'matched');
    const np = document.getElementById('pNavPill');
    if (np) { np.dataset.pillStyle = cfg.navPillStyle || 'classic'; applyNavPillArt(np, np.dataset.pillStyle); }
    root.style.setProperty('--wm-c-base', tn.base);
    root.style.setProperty('--wm-c-top', tn.top);
    root.style.setProperty('--wm-c-bot', tn.bot);
    root.style.setProperty('--wm-c-ink', tn.ink);
    root.style.setProperty('--wm-c-ring', tn.ring);
    root.style.setProperty('--wm-c-inlay', tn.inlay);
    root.style.setProperty('--wm-c-hi', tn.hi);
    root.style.setProperty('--wm-c-lo', tn.lo);
    root.style.setProperty('--wm-c-glass', tn.glass);
    root.style.setProperty('--wm-c-well', tn.well);
    root.style.setProperty('--wm-c-wline', tn.wline);
    root.style.setProperty('--wm-c-sh', tn.sh);
    root.style.setProperty('--wm-k-metal', ky.metal);
    root.style.setProperty('--wm-k-mink', ky.mink);
    root.style.setProperty('--wm-k-enamel', ky.enamel);
    root.style.setProperty('--wm-k-eink', ky.eink);
    const ps = pageSurfaceStyle(cfg.pageSurface, dk);
    root.style.setProperty('--p-bg-tex', ps ? ps.tex : (pg ? pg.tex : 'none'));
    root.style.setProperty('--p-bg-size', ps ? ps.size : (pg ? pg.size : 'auto'));
    root.style.setProperty('--p-vignette', ps ? ps.vig : (pg ? pg.vig : 'none'));
    root.style.setProperty('--wm-orb-bg', dk ? 'rgba(30,33,41,.86)' : 'rgba(255,252,246,.88)');
    root.style.setProperty('--wm-orb-line', dk ? 'rgba(255,255,255,.11)' : 'rgba(45,34,20,.12)');
    root.style.setProperty('--wm-orb-ink', dk ? '#d6cfc0' : '#332e27');
    root.style.setProperty('--wm-orb-sh', dk ? '0 4px 12px rgba(0,0,0,.42)' : '0 3px 10px rgba(30,22,10,.08)');
    if (window.SkinA && SkinA.placePill) SkinA.placePill();
    if (window.PUI && PUI.placeNavPill) PUI.placeNavPill();
  }

  function colorSkin() {
    const O = window.TimotheosOptions; const a = O && O.appearance ? O.appearance() : null; const id = a && a.phoneSkin;
    return root.classList.contains('sk') && id && id !== 'screen' && O.SKINS[id] ? O.SKINS[id] : null;
  }
  function effDark() {
    const cfg = wmCfg();
    if (cfg.pageTone !== 'default' && WM_PAGE_TONES[cfg.pageTone]) return !!WM_PAGE_TONES[cfg.pageTone].dark;
    if (cfg.page !== 'skin' && WM_PAGES[cfg.page]) return !!WM_PAGES[cfg.page].dark;
    const s = colorSkin(); return s ? !!s.dark : cur === 'a';
  }
  function previewCustom(draft) {
    if (!root.classList.contains('sk') || !draft || !draft.v) return;
    const vars = themeVars(draft);
    for (const k of PV) root.style.setProperty(k, vars[k]);
    root.classList.add('sk-themed');
    root.dataset.theme = draft.dark ? 'dark' : 'light';
    bars();
  }
  function colors() {
    if (!root.classList.contains('sk')) return;
    const cfg = wmCfg();
    const pt = cfg.pageTone !== 'default' ? WM_PAGE_TONES[cfg.pageTone] : null;
    const pg = !pt && cfg.page !== 'skin' ? WM_PAGES[cfg.page] : null;
    const s = (pt || pg) ? null : colorSkin();
    const vars = pt ? pageThemeVars(pt) : (pg ? pageThemeVars(pg) : (s ? themeVars(s) : null));
    for (const k of PV) { if (vars) root.style.setProperty(k, vars[k]); else root.style.removeProperty(k); }
    root.classList.toggle('sk-themed', !!(pt || pg || s));
    const dk = effDark();
    root.dataset.theme = dk ? 'dark' : 'light';
    lsSet('tw.splashDark', dk ? '1' : '0');
    const O = window.TimotheosOptions; const a = (O && O.appearance ? O.appearance() : null) || {};
    applyWatchmaker(a.phoneSkin || a.skin || '', dk);
    bars();
    edge();
  }
  // Android: on the Bible view (nothing laid over it) the navigation bar is see-through and the text runs under it;
  // when Quiet Time Mode is enabled, the Android status bar can be hidden and Do Not Disturb engaged while reading
  // (optionally including non-Bible books in the Library), and everything restores automatically when leaving.
  let lastEdge = null, lastHideStatus = null, lastBibleMode = null;
  function edge() {
    const on = root.classList.contains('sk') && !/(^|\s)(sk-dlg|pg-open|c-deskon|sk-selecting)(\s|$)/.test(root.className) && !document.getElementById('skPick') && !(window.TimotheosPhone && TimotheosPhone.over());
    if (window.TwBars && window.TwBars.edge) { root.classList.toggle('tw-edge', on); if (on !== lastEdge) { lastEdge = on; try { window.TwBars.edge(on); } catch (e) { /* */ } } }
    const cfg = wmCfg();
    const inBook = !!(root.classList.contains('pg-open') && document.querySelector('.ppage.modpage'));
    const readingSurface = on || (!!cfg.bibleModeBooks && inBook && !/(^|\s)(sk-dlg|c-deskon|sk-selecting)(\s|$)/.test(root.className) && !document.getElementById('skPick'));
    if (window.TwBars && window.TwBars.statusBar) {
      const hide = readingSurface && !!cfg.bibleMode && !!cfg.hideStatus;
      if (hide !== lastHideStatus) { lastHideStatus = hide; try { window.TwBars.statusBar(hide); } catch (e) { /* */ } }
    }
    if (window.TwBars && window.TwBars.setBibleMode) {
      const bm = root.classList.contains('sk') && !!cfg.bibleMode && (cfg.bibleModeBooks || !inBook);
      const bmKey = bm ? ('1:' + cfg.bibleModeScope) : '0';
      if (bmKey !== lastBibleMode) { lastBibleMode = bmKey; try { window.TwBars.setBibleMode(bm, cfg.bibleModeScope); } catch (e) { /* */ } }
    }
  }
  const BM_SCOPES = [
    ['notifications', 'Notifications only', 'Silence app & message alerts; phone calls still ring'],
    ['calls', 'Calls & notifications', 'Silence incoming calls and alerts; alarms still work'],
    ['all', 'Silence everything (All)', 'Block all notifications, calls, and alerts completely']
  ];
  function setBibleMode(on, scope, hideSt, silent, incBooks) {
    const want = !!on;
    const sc = (scope === 'notifications' || scope === 'calls' || scope === 'all') ? scope : wmCfg().bibleModeScope;
    const hs = hideSt == null ? wmCfg().hideStatus : !!hideSt;
    const ib = incBooks == null ? wmCfg().bibleModeBooks : !!incBooks;
    const O = window.TimotheosOptions;
    if (O && O.appearance) {
      const a = O.appearance();
      a.wmBibleMode = want;
      a.wmBibleModeScope = sc;
      a.wmHideStatus = hs;
      a.wmBibleModeBooks = ib;
      if (typeof save === 'function' && state && state.settings) save({ appearance: a });
    }
    if (want && window.TwBars && window.TwBars.hasDndAccess && !window.TwBars.hasDndAccess()) {
      if (!silent && window.PUI && PUI.flash) PUI.flash('Allow Do Not Disturb access for Timotheos so Quiet Time Mode can silence interruptions.');
      try { window.TwBars.requestDndAccess(); } catch (e) { /* */ }
    } else if (!silent && window.PUI && PUI.flash) {
      const lbl = (BM_SCOPES.find(x => x[0] === sc) || BM_SCOPES[2])[1];
      PUI.flash(want ? `Quiet Time Mode on — ${lbl}${ib ? ' (Bible & Books)' : ' (Bible only)'}` : 'Quiet Time Mode off — phone restored');
    }
    lastBibleMode = null; lastHideStatus = null;
    edge();
    if (O && O.apply) try { O.apply(); } catch (e) { /* */ }
    return want;
  }
  function openBibleModeDialog(onDone) {
    if (!window.PUI || !PUI.sheet) { setBibleMode(true, wmCfg().bibleModeScope, wmCfg().hideStatus, false, wmCfg().bibleModeBooks); if (onDone) onDone(true); return; }
    const cfg = wmCfg();
    let chosen = cfg.bibleModeScope || 'all';
    let hideSt = cfg.hideStatus !== false;
    let incBooks = cfg.bibleModeBooks !== false;
    const needPerm = !!(window.TwBars && window.TwBars.hasDndAccess && !window.TwBars.hasDndAccess());
    const html = `
      <p style="margin:0 0 12px;font:400 14px/1.5 var(--p-ui,sans-serif);color:var(--p-muted)">
        Quiet Time Mode helps you focus on reading by silencing selected phone interruptions and keeping the screen awake.
        <strong style="color:var(--p-ink)">Everything returns to normal automatically</strong> the moment you leave Timotheos or turn Quiet Time Mode off.
      </p>
      <div class="grp" style="margin:10px 2px 8px">What to silence</div>
      <div class="rows" id="bmScopes">
        ${BM_SCOPES.map(([k, t, d]) => `<button type="button" class="prr${k === chosen ? ' hl' : ''}" data-bm-sc="${k}"><span>${t}</span><small>${d}</small></button>`).join('')}
      </div>
      <label style="display:flex;align-items:center;gap:10px;margin:12px 4px 0;font:500 13.5px var(--p-ui,sans-serif);color:var(--p-ink)"><input type="checkbox" id="bmHideStatusCb" ${hideSt ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--p-acc)"> Hide top status bar (Wi-Fi, battery, clock) while reading</label>
      <label style="display:flex;align-items:center;gap:10px;margin:10px 4px 0;font:500 13.5px var(--p-ui,sans-serif);color:var(--p-ink)"><input type="checkbox" id="bmBooksCb" ${incBooks ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--p-acc)"> Include non-Bible books (Library &amp; Books section)</label>
      ${needPerm ? `<p style="margin:10px 2px 0;font:400 12.5px/1.4 var(--p-ui,sans-serif);color:var(--p-acc)">First time: Android will open Do Not Disturb access settings so you can allow Timotheos.</p>` : ''}
      <div style="display:flex;gap:8px;margin-top:16px">
        <button type="button" class="pchip" data-bm-act="cancel" style="flex:1;justify-content:center;height:42px">Cancel</button>
        <button type="button" class="pchip" data-bm-act="start" style="flex:1.5;justify-content:center;height:42px;background:var(--p-acc);color:var(--p-onacc);border-color:transparent;font-weight:700">Turn on Quiet Time Mode</button>
      </div>`;
    let settled = false;
    const s = PUI.sheet(html, { title: 'Quiet Time Mode', onClose: () => { if (!settled && onDone) onDone(false); } });
    s.addEventListener('click', e => {
      const sc = e.target.closest('[data-bm-sc]');
      if (sc) {
        chosen = sc.dataset.bmSc;
        s.querySelectorAll('[data-bm-sc]').forEach(b => b.classList.toggle('hl', b === sc));
        return;
      }
      const act = e.target.closest('[data-bm-act]');
      if (!act) return;
      settled = true;
      const cb = s.querySelector('#bmHideStatusCb');
      hideSt = cb ? cb.checked : hideSt;
      const bcb = s.querySelector('#bmBooksCb');
      incBooks = bcb ? bcb.checked : incBooks;
      PUI.closeSheet();
      if (act.dataset.bmAct === 'start') {
        setBibleMode(true, chosen, hideSt, false, incBooks);
        if (onDone) onDone(true);
      } else if (onDone) {
        onDone(false);
      }
    });
  }
  function toggleBibleMode() {
    if (wmCfg().bibleMode) return setBibleMode(false);
    openBibleModeDialog();
    return false;
  }
  /* ---- Startup Welcome Prompt ("Go back to last session" / "What's on your mind?" / "Give me some interesting Bible topics") ---- */
  const INTERESTING_TOPICS = [
    ['The Armor of God', 'Standing firm in spiritual battle', 49, 6, 10, 'Ephesians 6:10'],
    ['Faith’s Hall of Fame', 'Stories of courage and trust', 58, 11, 1, 'Hebrews 11:1'],
    ['Love That Never Fails', 'What true love looks like', 46, 13, 1, '1 Corinthians 13:1'],
    ['The Beatitudes', 'Jesus’ surprising path to blessing', 40, 5, 1, 'Matthew 5:1'],
    ['The Prodigal Son', 'A father’s radical forgiveness', 42, 15, 11, 'Luke 15:11'],
    ['The Road to Emmaus', 'Hearts burning as Scripture opens', 42, 24, 13, 'Luke 24:13'],
    ['Jesus Calms the Storm', 'Peace when the waves rise', 41, 4, 35, 'Mark 4:35'],
    ['The Vine and the Branches', 'Abiding in Christ day by day', 43, 15, 1, 'John 15:1'],
    ['The New Heaven & Earth', 'Every tear wiped away forever', 66, 21, 1, 'Revelation 21:1'],
    ['Nothing Can Separate Us', 'Unshakable assurance in God’s love', 45, 8, 31, 'Romans 8:31'],
    ['The Sermon on Mars Hill', 'Paul speaks of the Unknown God', 44, 17, 22, 'Acts 17:22'],
    ['The Transfiguration', 'A glimpse of Christ’s glory', 40, 17, 1, 'Matthew 17:1'],
    ['The Good Shepherd', 'Walking through the dark valley', 19, 23, 1, 'Psalm 23:1'],
    ['The Suffering Servant', 'Prophecy of the pierced Messiah', 23, 53, 1, 'Isaiah 53:1'],
    ['The Fiery Furnace', 'Faith that refuses to bow', 27, 3, 16, 'Daniel 3:16'],
    ['Trust in the Lord', 'Wisdom for life’s crossroads', 20, 3, 5, 'Proverbs 3:5'],
    ['The Still Small Voice', 'God meets Elijah in the quiet', 11, 19, 9, '1 Kings 19:9'],
    ['Valley of Dry Bones', 'God breathes new life into hope', 26, 37, 1, 'Ezekiel 37:1'],
    ['In the Beginning', 'The creation of heaven and earth', 1, 1, 1, 'Genesis 1:1'],
    ['Daniel in the Lions’ Den', 'Deliverance through steadfast prayer', 27, 6, 16, 'Daniel 6:16']
  ];
  let welcomeShown = false;
  let welcomeHydrate = null;
  function showWelcomePrompt(early) {
    if (welcomeShown) { if (welcomeHydrate) welcomeHydrate(); return; }
    if (!early && !root.classList.contains('sk')) return;
    if (early ? (lsGet('tw.welcomePrompt') === '0') : !wmCfg().welcomePrompt) return;
    if (document.getElementById('pWelcome')) { if (welcomeHydrate) welcomeHydrate(); return; }
    const getBibles = () => (typeof state !== 'undefined' && state.modules && state.modules.bibles) || [];
    const allBibles = getBibles();
    if (!early && !allBibles.length) return;   // wait for modules (or let empty-state show Import / Restore directly)
    welcomeShown = true;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const getCurBid = () => {
      try {
        if (typeof state === 'undefined' || !state.settings) return '';
        const p = window.PUI;
        const ti = (p && p.par) ? p.par.top() : 0;
        return (typeof views === 'function' && views()[ti] && views()[ti].bible) || (state.settings.openBibles && state.settings.openBibles[0]) || '';
      } catch (_) { return ''; }
    };
    const buildSub = () => {
      try {
        if (typeof state === 'undefined' || !state.settings) return 'Resume your last passage';
        const p = window.PUI;
        const ti = (p && p.par) ? p.par.top() : 0;
        const refTxt = (p && p.rn && state.ref) ? p.rn(state.ref) : ((p && p.par && p.par.label(ti)) || 'Resume your last passage');
        const bibAbbr = (p && p.par && p.par.shortAbbr) ? p.par.shortAbbr(ti) : ((p && p.bibleAbbr && p.bibleAbbr()) || '');
        return refTxt + (bibAbbr ? ' · ' + bibAbbr : '');
      } catch (_) { return 'Resume your last passage'; }
    };
    const buildBibleOpts = () => {
      try {
        const bs = getBibles(); if (!bs.length) return '';
        const cid = getCurBid();
        return bs.map(b => {
          const inf = (typeof state !== 'undefined' && state.infos && state.infos.get(b.id)) || {};
          const lbl = (inf.abbr || b.abbr || b.name) + (inf.title && inf.title !== (inf.abbr || b.abbr) ? ` — ${inf.title}` : '');
          return `<option value="${esc(b.id)}"${b.id === cid ? ' selected' : ''}>${esc(lbl)}</option>`;
        }).join('');
      } catch (_) { return ''; }
    };
    const chips = ['Peace', 'Strength', 'Wisdom', 'Comfort', 'Forgive', 'Hope', 'Faith', 'Grace'];
    const pickTopics = () => {
      const availBooks = new Set((typeof state !== 'undefined' && state.nav || []).map(x => x.id));
      const topicPool = INTERESTING_TOPICS.filter(t => !availBooks.size || availBooks.has(t[2]));
      const arr = (topicPool.length ? topicPool : INTERESTING_TOPICS).slice();
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
      return arr.slice(0, 6);
    };
    const renderTopics = () => pickTopics().map(([title, sub, b, c, v, refLbl]) =>
      `<button type="button" class="pw-topic" data-pw-go="${b}.${c}.${v}"><strong>${esc(title)}</strong><small>${esc(sub)} · <em>${esc(refLbl)}</em></small></button>`).join('');
    const bibleOpts = buildBibleOpts();
    const el = document.createElement('div');
    el.id = 'pWelcome';
    el.innerHTML = `<div class="pw-card">
      <div class="pw-kicker">TIMOTHEOS</div>
      <div class="pw-step" data-step="1">
        <h2 class="pw-title">How would you like to begin?</h2>
        <div class="pw-choices">
          <button type="button" class="pw-choice" data-pw="last">
            <strong>Go back to last session</strong>
            <small class="pw-last-sub">${esc(buildSub())}</small>
          </button>
          <button type="button" class="pw-choice pw-accent" data-pw="mind">
            <strong>What’s on your mind?</strong>
            <small>Describe a verse or topic you’re looking for</small>
          </button>
          <button type="button" class="pw-choice" data-pw="topics">
            <strong>Give me some interesting Bible topics</strong>
            <small>Explore memorable passages &amp; themes</small>
          </button>
        </div>
      </div>
      <div class="pw-step hidden" data-step="2">
        <h2 class="pw-title">What’s on your mind?</h2>
        <label class="pw-q">
          <span>1. Give one or two words that describe the verse you want to look for</span>
          <input type="search" id="pwWords" placeholder="e.g. peace, strength, shepherd…" autocomplete="off" enterkeyhint="search">
        </label>
        <div class="pw-chips">${chips.map(w => `<button type="button" class="pw-chip" data-pw-chip="${w.toLowerCase()}">${w}</button>`).join('')}</div>
        <div class="pw-q" style="margin-top:14px">
          <span>2. Where would you like to look?</span>
          <div class="pw-scopes">
            <button type="button" class="pw-sc on" data-pw-sc="cur">One Bible</button>
            <button type="button" class="pw-sc" data-pw-sc="all">All Bibles</button>
            <button type="button" class="pw-sc" data-pw-sc="books">Books &amp; Library</button>
          </div>
          <select id="pwBibleSel" class="pw-bsel${bibleOpts ? '' : ' hidden'}" aria-label="Choose Bible to search">${bibleOpts}</select>
        </div>
        <div class="pw-acts">
          <button type="button" class="pw-btn" data-pw="back">Back</button>
          <button type="button" class="pw-btn primary" data-pw="go">Find verses</button>
        </div>
      </div>
      <div class="pw-step hidden" data-step="3">
        <h2 class="pw-title">Interesting Bible topics</h2>
        <div class="pw-topics" id="pwTopicsList">${renderTopics()}</div>
        <div class="pw-acts">
          <button type="button" class="pw-btn" data-pw="back">Back</button>
          <button type="button" class="pw-btn primary" data-pw="shuffle">More topics</button>
        </div>
      </div>
      <label class="pw-foot">
        <input type="checkbox" id="pwEnableCb" checked>
        <span>Show this screen when opening Timotheos</span>
      </label>
    </div>`;
    document.body.appendChild(el);
    let scope = 'cur';
    welcomeHydrate = () => {
      if (!el.isConnected) return;
      const sub = el.querySelector('.pw-last-sub');
      if (sub) sub.textContent = buildSub();
      const bsel = el.querySelector('#pwBibleSel');
      if (bsel) {
        const opts = buildBibleOpts();
        if (opts) {
          const prev = bsel.value;
          bsel.innerHTML = opts;
          if (prev && bsel.querySelector(`option[value="${CSS.escape(prev)}"]`)) bsel.value = prev;
          bsel.classList.remove('hidden');
          bsel.style.display = scope === 'cur' ? '' : 'none';
        }
      }
    };
    const close = () => { welcomeHydrate = null; el.classList.add('out'); setTimeout(() => el.remove(), 180); };
    const showStep = n => { el.querySelectorAll('.pw-step').forEach(s => s.classList.toggle('hidden', s.dataset.step !== String(n))); };
    const runSearch = () => {
      const inp = el.querySelector('#pwWords');
      const q = (inp ? inp.value : '').trim();
      if (!q) { if (inp) inp.focus(); return; }
      const bsel = el.querySelector('#pwBibleSel');
      const targetBid = (bsel && bsel.value) || getCurBid();
      close();
      if (window.PUI && PUI.search) {
        if (scope === 'books') PUI.search({ q, mode: 'books' });
        else if (scope === 'cur' && targetBid) PUI.search({ q, only: targetBid });
        else PUI.search({ q });
      }
    };
    el.addEventListener('change', e => {
      if (e.target && e.target.id === 'pwBibleSel') {
        scope = 'cur';
        el.querySelectorAll('[data-pw-sc]').forEach(b => b.classList.toggle('on', b.dataset.pwSc === 'cur'));
        return;
      }
      if (e.target && e.target.id === 'pwEnableCb') {
        const on = !!e.target.checked;
        lsSet('tw.welcomePrompt', on ? '1' : '0');
        const O = window.TimotheosOptions;
        if (O && O.appearance) {
          const a = O.appearance(); a.wmWelcomePrompt = on;
          if (typeof save === 'function' && state && state.settings) save({ appearance: a });
        }
      }
    });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'pwWords') { e.preventDefault(); runSearch(); } });
    el.addEventListener('click', e => {
      const tp = e.target.closest('[data-pw-go]');
      if (tp) {
        const [b, c, v] = tp.dataset.pwGo.split('.').map(Number);
        close();
        if (typeof go === 'function') go({ b, c, v });
        return;
      }
      const ch = e.target.closest('[data-pw-chip]');
      if (ch) { const inp = el.querySelector('#pwWords'); if (inp) { inp.value = ch.dataset.pwChip; inp.focus(); } return; }
      const sc = e.target.closest('[data-pw-sc]');
      if (sc) {
        scope = sc.dataset.pwSc;
        el.querySelectorAll('[data-pw-sc]').forEach(b => b.classList.toggle('on', b === sc));
        const bsel = el.querySelector('#pwBibleSel');
        if (bsel) bsel.style.display = scope === 'cur' ? '' : 'none';
        return;
      }
      const act = e.target.closest('[data-pw]');
      if (!act) return;
      const k = act.dataset.pw;
      if (k === 'last') return close();
      if (k === 'mind') { showStep(2); setTimeout(() => { const inp = el.querySelector('#pwWords'); if (inp) inp.focus(); }, 60); return; }
      if (k === 'topics') { showStep(3); return; }
      if (k === 'shuffle') { const box = el.querySelector('#pwTopicsList'); if (box) box.innerHTML = renderTopics(); return; }
      if (k === 'back') { showStep(1); return; }
      if (k === 'go') runSearch();
    });
  }

  // A phone starts in Quiet Reader (a tablet in the Tablet Workbench, see tauri-shim/host.js); "Change screen" switches between the two.
  // Splash animation removed: opens immediately into Quiet Reader (and shows the startup Welcome prompt when enabled).
  let pendingBoot = null;
  function start() {
    const last = 'a';
    if (!SK[lsGet('tw.ui')]) lsSet('tw.ui', 'a');
    const savedDark = lsGet('tw.splashDark');
    const isDark = savedDark === '0' ? false : (savedDark === '1' ? true : true);
    const d = $('#skPick');
    if (d) d.classList.toggle('skp-light', !isDark);
    if (window.TwBars) { try { window.TwBars.set(isDark ? '#0d0f13' : '#faf7f0', !isDark); } catch (e) { /* none */ } }
    const t0 = Date.now();
    let timer = null, done = false;
    const finish = () => {
      if (done) return;
      done = true; pendingBoot = null; clearTimeout(timer);
      try { sessionStorage.removeItem('tw.bootReload'); } catch (e) { /* none */ }
      try { apply(last); retiredNote(); } catch (e) { picker(false); }
      try { if (wmCfg().welcomePrompt) showWelcomePrompt(false); } catch (_) {}
      root.classList.add('sk-boot-done');
      if (d) d.remove();
    };
    const isReady = () => !!(window.PUI && window.TimotheosPhone && typeof state !== 'undefined' && state.settings && (document.querySelector('.bv') || ($('#empty') && !$('#empty').classList.contains('hidden'))));
    const tryFinish = () => { if (!done && isReady()) finish(); };
    const go = () => {
      if (done) return;
      if (isReady()) return finish();
      const elapsed = Date.now() - t0;
      if (elapsed >= 15000) {
        let reloaded = false;
        try { reloaded = sessionStorage.getItem('tw.bootReload') === '1'; } catch (e) { /* none */ }
        if (!reloaded) {
          try { sessionStorage.setItem('tw.bootReload', '1'); } catch (e) { /* none */ }
          location.reload();
          return;
        }
      }
      timer = setTimeout(go, 120);
    };
    pendingBoot = () => { tryFinish(); };
    go();
    if (!done && lsGet('tw.welcomePrompt') !== '0') { try { showWelcomePrompt(true); } catch (_) {} }
  }
  // once, after a phone's Clear Tabs or Study Desk was replaced by Quiet Reader (the marker is set in tauri-shim/host.js)
  function retiredNote() {
    if (lsGet('tw.retiredNote') !== '1') return;
    lsSet('tw.retiredNote', '0');
    const n = document.createElement('div'); n.id = 'skNote';
    n.innerHTML = '<div class="skn-box"><h2>Your screen changed</h2><p>Clear Tabs and Study Desk were retired, so you are now in <b>Quiet Reader</b>.</p><p>Tablet Workbench is in <b>More → Change screen</b>.</p><button type="button" class="skn-ok">OK</button></div>';
    document.body.appendChild(n);
    n.addEventListener('click', e => { if (e.target === n || e.target.closest('.skn-ok')) n.remove(); });
  }
  function onAppReady() {
    if (pendingBoot) pendingBoot();
    const wpOn = wmCfg().welcomePrompt;
    lsSet('tw.welcomePrompt', wpOn ? '1' : '0');
    const pw = document.getElementById('pWelcome');
    const hasBibles = !!(typeof state !== 'undefined' && state.modules && state.modules.bibles && state.modules.bibles.length);
    if (pw) {
      if (!wpOn || !hasBibles) { welcomeHydrate = null; pw.remove(); }
      else if (welcomeHydrate) welcomeHydrate();
    } else if (!welcomeShown && root.classList.contains('sk') && wpOn && hasBibles) {
      showWelcomePrompt(false);
    }
    // the old two-Bible split (top and bottom) is no longer offered (0.6.126): a split left on is closed
    setTimeout(() => { try { if (root.classList.contains('mobile') && window.TimotheosPhone && TimotheosPhone.splitId()) parallel(false); } catch (e) { /* */ } }, 1200);
  }
  function wireTabletTouch() {
    let lp = null, sx = 0, sy = 0;
    document.addEventListener('touchstart', e => {
      if (!root.classList.contains('tablet') || e.touches.length !== 1) return;
      const t = e.touches[0], tg = e.target;
      if (!tg || !tg.closest || !tg.closest('.bv .bvtext, .parbody')) return;
      sx = t.clientX; sy = t.clientY; clearTimeout(lp);
      lp = setTimeout(() => {
        try {
          tg.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: sx, clientY: sy }));
        } catch (err) { /* */ }
      }, 480);
    }, { capture: true, passive: true });
    document.addEventListener('touchmove', e => { const t = e.touches[0]; if (t && (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10)) clearTimeout(lp); }, { capture: true, passive: true });
    document.addEventListener('touchend', () => clearTimeout(lp), { capture: true, passive: true });
    document.addEventListener('touchcancel', () => clearTimeout(lp), { capture: true, passive: true });
  }
  function init() {
    wireDivider();
    wireTabletTouch();
    if (root.classList.contains('mobile')) start();
    else { root.classList.add('sk-boot-done'); const boot = $('#skPick.skp-boot'); if (boot) boot.remove(); }
    bars();
    new MutationObserver(() => { bars(); edge(); }).observe(root, { attributes: true, attributeFilter: ['class', 'data-skin', 'data-theme'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.TimotheosSkins = { start, retiredNote, onAppReady, plain, colors, previewCustom, screenColors: () => ({ a: ['#0f1013', '#ece6d8', '#d8b46f'] })[cur], place, bible, picker, apply, current: () => cur, parallel, secondBible, refresh, setBibleMode, toggleBibleMode, openBibleModeDialog, WM: { PAGES: WM_PAGES, PAGE_SURFACES: WM_PAGE_SURFACES, PAGE_TONES: WM_PAGE_TONES, SURFACES: WM_SURFACES, TONES: WM_TONES, FINISHES: WM_FINISHES, KEYS: WM_KEYS, MENU_SIDES: WM_MENU_SIDES, SIZES: WM_SIZES, PILL_TILTS: WM_PILL_TILTS, NAV_PILL_STYLES: allNavPillStyles, NAV_PILL_SIZES: WM_NAV_PILL_SIZES, NAV_PILL_COLORS: WM_NAV_PILL_COLORS, SKIN_REC: SKIN_WM_REC, cfg: wmCfg } };
})();
