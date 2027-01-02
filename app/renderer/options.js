/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';
/* Skins and the Options window (fonts, background, colours, verse numbers, layout, modules,
 * [E1] language switcher, and [E2] customizable keyboard shortcuts). */
/* global state, save, renderChapter, TimotheosIcons, TimotheosDock, TimotheosModules, TimotheosI18n */
(function () {
  const $ = s => document.querySelector(s);

  /* ------------------------------------------------------------ skins */
  const SKINS = {
    parchment: { name: 'Parchment', dark: false, v: {
      bg: '#f7f5f0', panel: '#efece5', card: '#fffdf8', line: '#ddd7cb', text: '#24221f', muted: '#6f6a60', accent: '#8a5a12', 'accent-soft': '#f1e3c8',
      woj: '#b3261e', added: '#5d5850', strong: '#2f6fb0', morph: '#7a4fa0', sel: '#fff1c9', heading: '#3b3428', fn: '#2f6fb0',
      textbg: '#fffdf8', tool: '#ebe6db', tooltext: '#2c2822', 'cap-bible': '#8a5a12', 'cap-lib': '#5e6b2f', 'cap-cmt': '#a2501f', 'cap-dict': '#6b4a91', 'cap-search': '#2f6a8a', 'cap-study': '#9a3d5c', captext: '#ffffff', tex: 'rgba(90,60,20,.05)', 'sb-track': '#ebe6dc', 'sb-thumb': '#b89660', 'sb-thumb-hover': '#9e7129', 'sb-thumb-active': '#8a5a12' } },
    office: { name: 'Office Blue', dark: false, v: {
      bg: '#eef2f7', panel: '#e4eaf2', card: '#ffffff', line: '#cdd6e2', text: '#1d2633', muted: '#5b6676', accent: '#2a63b8', 'accent-soft': '#dde8f8',
      woj: '#c0262d', added: '#566070', strong: '#2a63b8', morph: '#7a4fa0', sel: '#fff3c4', heading: '#1d2a40', fn: '#2a63b8',
      textbg: '#ffffff', tool: '#dfe7f2', tooltext: '#1d2633', 'cap-bible': '#2a63b8', 'cap-lib': '#3d7f5a', 'cap-cmt': '#c2662a', 'cap-dict': '#6f4fb0', 'cap-search': '#1f8496', 'cap-study': '#b0436d', captext: '#ffffff', tex: 'rgba(30,60,110,.045)', 'sb-track': '#dfe7f2', 'sb-thumb': '#7ca0d6', 'sb-thumb-hover': '#4b7ec9', 'sb-thumb-active': '#2a63b8' } },
    sampaguita: { name: 'Sampaguita', dark: false, v: {
      bg: '#f4f6f1', panel: '#ecf0e8', card: '#ffffff', line: '#dde3da', text: '#1d2420', muted: '#5a645c', accent: '#2f7d4f', 'accent-soft': '#e1f0e6',
      woj: '#b3261e', added: '#56605a', strong: '#2f64a3', morph: '#7448ae', sel: '#fff6d6', heading: '#1d2a22', fn: '#2f64a3',
      textbg: '#ffffff', tool: '#ffffff', tooltext: '#1d2420', 'cap-bible': '#2f7d4f', 'cap-lib': '#5b7a2a', 'cap-cmt': '#b0541a', 'cap-dict': '#7448ae', 'cap-search': '#2f64a3', 'cap-study': '#a83e64', captext: '#ffffff', tex: 'rgba(40,90,50,.045)', 'sb-track': '#e6ece1', 'sb-thumb': '#7ab08e', 'sb-thumb-hover': '#4b9468', 'sb-thumb-active': '#2f7d4f' } },
    narra: { name: 'Narra', dark: false, v: {
      bg: '#f1e8dc', panel: '#eadfcf', card: '#fffaf2', line: '#e0d2bf', text: '#2e2218', muted: '#6a5948', accent: '#9c5b22', 'accent-soft': '#f4e3cf',
      woj: '#a3271e', added: '#5e4f40', strong: '#355e8c', morph: '#74466f', sel: '#fbebc8', heading: '#3b2a1e', fn: '#355e8c',
      textbg: '#fffaf2', tool: '#3b2a1e', tooltext: '#f6ebdd', 'cap-bible': '#7a4518', 'cap-lib': '#5f6b2c', 'cap-cmt': '#9c5b22', 'cap-dict': '#74466f', 'cap-search': '#355e8c', 'cap-study': '#8e3b3b', captext: '#fff8ee', tex: 'rgba(110,60,20,.06)', 'sb-track': '#e5d7c3', 'sb-thumb': '#be8858', 'sb-thumb-hover': '#ab6e38', 'sb-thumb-active': '#9c5b22' } },
    sepia: { name: 'Sepia', dark: false, v: {
      bg: '#efe4cf', panel: '#e8dcc4', card: '#f8efdc', line: '#d8c8a8', text: '#3a2e1f', muted: '#6e5f49', accent: '#8b5e2b', 'accent-soft': '#ead7b3',
      woj: '#9e2a1c', added: '#5f513e', strong: '#3d5f80', morph: '#6c4a7a', sel: '#f6e2a6', heading: '#3a2e1f', fn: '#3d5f80',
      textbg: '#f8efdc', tool: '#e3d4b6', tooltext: '#3a2e1f', 'cap-bible': '#8b5e2b', 'cap-lib': '#6b6a2e', 'cap-cmt': '#9a5530', 'cap-dict': '#6c4a7a', 'cap-search': '#3d5f80', 'cap-study': '#8e4253', captext: '#fffaf0', tex: 'rgba(100,70,30,.07)', 'sb-track': '#e3d4b6', 'sb-thumb': '#b38c5c', 'sb-thumb-hover': '#9d723f', 'sb-thumb-active': '#8b5e2b' } },
    slate: { name: 'Slate', dark: true, v: {
      bg: '#1d1f23', panel: '#23262b', card: '#272a30', line: '#393d45', text: '#e6e2d9', muted: '#a29d93', accent: '#e2b36a', 'accent-soft': '#3d3426',
      woj: '#ff8a80', added: '#b9b2a6', strong: '#8ab8f0', morph: '#c9a6f0', sel: '#3b3523', heading: '#efe6d2', fn: '#8ab8f0',
      textbg: '#202227', tool: '#16181b', tooltext: '#e6e2d9', 'cap-bible': '#6b5326', 'cap-lib': '#4a5a2e', 'cap-cmt': '#7a4526', 'cap-dict': '#55407a', 'cap-search': '#2d5870', 'cap-study': '#743650', captext: '#f4efe6', tex: 'rgba(255,255,255,.025)', 'sb-track': '#1e2025', 'sb-thumb': '#7a6643', 'sb-thumb-hover': '#b08d52', 'sb-thumb-active': '#e2b36a' } },
    midnight: { name: 'Midnight', dark: true, v: {
      bg: '#0f1522', panel: '#141b2b', card: '#1a2234', line: '#2a3550', text: '#e4e9f5', muted: '#9aa6bf', accent: '#7aa7ff', 'accent-soft': '#1f2d4d',
      woj: '#ff9a8f', added: '#b5bfd4', strong: '#8fc0ff', morph: '#d0a8ff', sel: '#2b3350', heading: '#f0f3fa', fn: '#8fc0ff',
      textbg: '#131a29', tool: '#0b101b', tooltext: '#e4e9f5', 'cap-bible': '#2c4a86', 'cap-lib': '#2f5a4a', 'cap-cmt': '#7a4a2a', 'cap-dict': '#4f3c86', 'cap-search': '#235f75', 'cap-study': '#6e3256', captext: '#f2f5fc', tex: 'rgba(255,255,255,.025)', 'sb-track': '#101726', 'sb-thumb': '#3b5994', 'sb-thumb-hover': '#567cc7', 'sb-thumb-active': '#7aa7ff' } },
    dusk: { name: 'Dusk', dark: true, v: {
      bg: '#12161c', panel: '#171c24', card: '#1c222c', line: '#2c3441', text: '#e5e9ef', muted: '#9ea8b6', accent: '#5ed1b5', 'accent-soft': '#173a33',
      woj: '#ff9189', added: '#b3bcc8', strong: '#8bb6f5', morph: '#c7a2ff', sel: '#2a2f22', heading: '#f1f4f8', fn: '#8bb6f5',
      textbg: '#161b22', tool: '#0f1318', tooltext: '#e5e9ef', 'cap-bible': '#1f6b5c', 'cap-lib': '#4a6130', 'cap-cmt': '#7d4a24', 'cap-dict': '#56408a', 'cap-search': '#2b5d84', 'cap-study': '#7a3552', captext: '#f1f4f8', tex: 'rgba(255,255,255,.025)', 'sb-track': '#131820', 'sb-thumb': '#2d6e62', 'sb-thumb-hover': '#439e8c', 'sb-thumb-active': '#5ed1b5' } },
    angled_slate: { name: 'Angled Slate & Gold', dark: true, uiStyle: 'angled-slate', v: {
      bg: '#14181d', panel: '#1d2228', card: '#282f37', line: '#444d57', text: '#f5f7fa', muted: '#99a4b0', accent: '#d6ae66', 'accent-soft': 'rgba(214,174,102,0.22)',
      woj: '#ff9085', added: '#b3bcc6', strong: '#8ebcf0', morph: '#c8a6ee', sel: '#342e1f', heading: '#f5f0e6', fn: '#8ebcf0',
      textbg: '#191d23', tool: '#121519', tooltext: '#eef1f4', 'cap-bible': '#313942', 'cap-lib': '#313942', 'cap-cmt': '#313942', 'cap-dict': '#313942', 'cap-search': '#313942', 'cap-study': '#313942', captext: '#eef1f4', tex: 'rgba(255,255,255,.045)', 'sb-track': '#171b20', 'sb-thumb': '#505a65', 'sb-thumb-hover': '#9d7f4b', 'sb-thumb-active': '#d6ae66' } },
    navy_paper: { name: 'Navy & Paper Folder', dark: false, uiStyle: 'angled-folder', v: {
      bg: '#1d2736', panel: '#dfe4ea', card: '#f4f6f9', line: '#9aa6b5', text: '#18202b', muted: '#485466', accent: '#9d7f46', 'accent-soft': 'rgba(157,127,70,0.20)',
      woj: '#b3261e', added: '#485466', strong: '#245896', morph: '#6e4a96', sel: '#efe3c6', heading: '#131b26', fn: '#245896',
      textbg: '#edf0f4', tool: '#1d2736', tooltext: '#edf1f6', 'cap-bible': '#c5b080', 'cap-lib': '#7a8c89', 'cap-cmt': '#9aa794', 'cap-dict': '#5f6e82', 'cap-search': '#5f6e82', 'cap-study': '#9aa794', captext: '#18202b', tex: 'rgba(30,45,65,.065)', 'sb-track': '#d0d7e0', 'sb-thumb': '#7c8999', 'sb-thumb-hover': '#5a687a', 'sb-thumb-active': '#1d2736' } },
    studio_gunmetal: { name: 'Studio Gunmetal & Amber', dark: true, uiStyle: 'studio', v: {
      bg: '#111110', panel: '#1b1a18', card: '#282724', line: '#524f47', text: '#f7f4ee', muted: '#a09c92', accent: '#f2a52e', 'accent-soft': 'rgba(242,165,46,0.18)',
      woj: '#ff8f7d', added: '#b9b5aa', strong: '#8ebcf0', morph: '#caa7f0', sel: '#362a16', heading: '#f7f3ea', fn: '#8ebcf0',
      textbg: '#161614', tool: '#121210', tooltext: '#f0ece3', 'cap-bible': '#45433d', 'cap-lib': '#45433d', 'cap-cmt': '#45433d', 'cap-dict': '#45433d', 'cap-search': '#45433d', 'cap-study': '#45433d', captext: '#f0ece3', tex: 'rgba(255,250,238,.045)', 'sb-track': '#131311', 'sb-thumb': '#5e5b52', 'sb-thumb-hover': '#b37a24', 'sb-thumb-active': '#f2a52e' } },
    frosted_slate: { name: 'Frosted Slate Glass', dark: true, uiStyle: 'frosted', v: {
      bg: '#151a20', panel: '#1f2630', card: '#2c3542', line: '#4e5d6e', text: '#f7fbff', muted: '#99a6b5', accent: '#9acbff', 'accent-soft': 'rgba(154,203,255,0.16)',
      woj: '#ff968f', added: '#b5c1ce', strong: '#8ec0ff', morph: '#cca9ff', sel: '#283749', heading: '#f6fbff', fn: '#8ec0ff',
      textbg: '#1a2028', tool: '#13171d', tooltext: '#f2f9ff', 'cap-bible': '#313b47', 'cap-lib': '#313b47', 'cap-cmt': '#313b47', 'cap-dict': '#313b47', 'cap-search': '#313b47', 'cap-study': '#313b47', captext: '#f2f9ff', tex: 'rgba(235,245,255,.045)', 'sb-track': '#151a20', 'sb-thumb': '#4c5968', 'sb-thumb-hover': '#728499', 'sb-thumb-active': '#9acbff' } },
    drafting_silver: { name: 'Drafting Silver Grid', dark: false, uiStyle: 'chamfered', v: {
      bg: '#dcdcd7', panel: '#e9e9e5', card: '#f5f5f2', line: '#222220', text: '#141413', muted: '#4d4d4a', accent: '#141413', 'accent-soft': 'rgba(20,20,19,0.13)',
      woj: '#a8221a', added: '#4d4d4a', strong: '#1e4b82', morph: '#5f3f85', sel: '#d0d0cb', heading: '#10100f', fn: '#1e4b82',
      textbg: '#f7f7f4', tool: '#d3d3cf', tooltext: '#141413', 'cap-bible': '#cbcbc7', 'cap-lib': '#cbcbc7', 'cap-cmt': '#cbcbc7', 'cap-dict': '#cbcbc7', 'cap-search': '#cbcbc7', 'cap-study': '#cbcbc7', captext: '#141413', tex: 'rgba(20,20,19,.06)', 'sb-track': '#d7d7d3', 'sb-thumb': '#969693', 'sb-thumb-hover': '#555552', 'sb-thumb-active': '#141413' } }
  };

  // [E2] Default customizable keyboard shortcuts
  const DEFAULT_SHORTCUTS = {
    import: 'Ctrl+I',
    addFolder: 'Ctrl+O',
    rescan: 'Ctrl+Shift+F5',
    search: 'Ctrl+F',
    verseSearch: 'Ctrl+Shift+F',
    bookSearch: 'Ctrl+Alt+F',
    goto: 'Ctrl+G',
    copyVerses: 'F9',
    undoLayout: 'Ctrl+Alt+Z',
    redoLayout: 'Ctrl+Alt+Y',
    guide: 'F1',
    options: 'Ctrl+,',
    devtools: 'Ctrl+Shift+I',
    addVerseList: 'Ctrl+L',
    layoutCols: 'Ctrl+H',
    layoutRows: 'Ctrl+J',
    columnsMode: 'Alt+I',
    toggleStrongs: 'S',
    toggleMorph: 'M',
    toggleLemma: 'L',
    toggleFootnotes: 'F',
    toggleHeadings: 'H',
    toggleWoj: 'J',
    toggleAdded: 'Shift+I',
    toggleXrefs: 'X',
    toggleParagraph: 'P',
    toggleHighlights: 'U',
    toggleNotes: 'N',
  };

  const SHORTCUT_LABELS = [
    ['search', 'Word Search (Bibles)'],
    ['verseSearch', 'Bible Verse Search'],
    ['bookSearch', 'Word Search (Books & Modules)'],
    ['goto', 'Go to reference'],
    ['copyVerses', 'Copy verses window'],
    ['undoLayout', 'Undo a layout change'],
    ['redoLayout', 'Redo a layout change'],
    ['addVerseList', 'Add current verse to list'],
    ['import', 'Import modules'],
    ['addFolder', 'Add module folder'],
    ['rescan', 'Rescan modules'],
    ['options', 'Options window'],
    ['guide', 'User Guide'],
    ['devtools', 'Developer Tools'],
    ['layoutCols', 'Bible views side by side'],
    ['layoutRows', 'Bible views one under another'],
    ['columnsMode', 'Intralinear View'],
    ['toggleStrongs', "Toggle Strong's numbers"],
    ['toggleMorph', 'Toggle morphology codes'],
    ['toggleLemma', 'Toggle lemmas'],
    ['toggleFootnotes', 'Toggle footnotes'],
    ['toggleHeadings', 'Toggle headings'],
    ['toggleWoj', 'Toggle words of Jesus in red'],
    ['toggleAdded', 'Toggle added words in italics'],
    ['toggleXrefs', 'Toggle cross-references'],
    ['toggleParagraph', 'Toggle paragraph mode'],
    ['toggleHighlights', 'Toggle my highlighting'],
    ['toggleNotes', 'Toggle my notes under verses'],
  ];

  const DEFAULTS = {
    skin: 'parchment', uiStyle: 'classic', winCtrlStyle: 'classic', winCtrlBlend: false, bgMode: 'skin', bgColor: '#fffdf8', texture: 'none', paneTexture: 'none', colors: {}, capColor: true, addedSameColor: false,
    fontText: 'Gentium Plus', fontGreek: 'Gentium Plus', fontHebrew: 'Noto Serif Hebrew', greekSizeDelta: 0, hebrewSizeDelta: 0, fontUi: 'system', uiSize: 13, paneSize: 14,
    lineH: 1.65, textWidth: 0, useModFont: true, vnPos: 'inline', vnStyle: 'normal', vnSize: 0.75, chapNum: 'none', otqLayout: 'default', otqBold: false, otqItalic: false,
    tbMode: 'both', density: 'comfy', showStatus: true, roundedWindow: false, nativeFrame: false, customSkins: {},
    wmPage: 'skin', wmPageSurface: 'default', wmPageTone: 'default', wmSurface: 'brushed', wmTone: 'matched', wmFinish: 'metal', wmKey: 'matched', wmMenuSide: 'left', wmSize: '1', wmPillMovable: true, wmPillTilt: '0', wmNavPillStyle: 'classic', wmNavPillSize: '1', wmNavPillColorMode: 'natural', wmHideStatus: true, wmBibleMode: false, wmBibleModeScope: 'all', wmBibleModeBooks: true, wmWelcomePrompt: true, wmTbmDevMode: false
  };
  const BUNDLED = ['Gentium Plus', 'Literata', 'Source Serif 4', 'Inter', 'Noto Serif Hebrew'];
  const COMMON = ['Cambria', 'Constantia', 'Georgia', 'Palatino Linotype', 'Book Antiqua', 'Times New Roman', 'Segoe UI', 'Calibri', 'Verdana', 'Tahoma', 'Arial', 'SBL Greek', 'SBL Hebrew', 'Ezra SIL', 'Cardo'];
  /* on a phone the list of fonts shows only what the phone really has (the Windows names would change nothing there); on a computer the list is as before */
  const _fx = {};
  function hasFont(f) {
    if (!document.documentElement.classList.contains('mobile')) return true;
    if (f in _fx) return _fx[f];
    let r = true;
    try {
      const c = document.createElement('canvas').getContext('2d'), t = 'mmmmmmmmmmlli0Oq@Ωאα';
      const w = fam => { c.font = `72px ${fam}`; return c.measureText(t).width; };
      const q = `'${String(f).replace(/['\\]/g, '')}'`;
      r = w(`${q}, monospace`) !== w('monospace') || w(`${q}, serif`) !== w('serif') || w(`${q}, sans-serif`) !== w('sans-serif');
    } catch (e) { r = true; }
    return (_fx[f] = r);
  }
  let installed = null;

  const A = () => state.settings.appearance;
  function shortcuts() {
    const own = (state && state.settings && state.settings.shortcuts) || {};
    // 0.6.127: Copy verses moved from F5 to F9; a saved F5 (the old default) follows it
    if (own.copyVerses === 'F5' && !state.settings.scCopyF9) { own.copyVerses = 'F9'; try { save({ shortcuts: own, scCopyF9: true }); } catch (e) { /* */ } }
    return Object.assign({}, DEFAULT_SHORTCUTS, own);
  }
  /* ------------------------------------------------------------ Firefox themes (copied from the user's own Firefox)
     A Firefox theme gives the frame, toolbar, popup and field colours and a header picture. The frame and toolbar take them
     as they are, the picture over the title bar and the toolbar below it; the reading surfaces get calm colours worked out
     from the frame, light or dark as the theme is. */
  let fxDone = false, addFx = null;
  /* themes from the user's own Firefox (copied by "Import from my Firefox"; kept in the data folder) */
  async function loadMyFx() {
    if (!window.api || !api.fxList) return;
    try { const l = await api.fxList(); fxSkins(); for (const k of Object.keys(SKINS)) if (k.startsWith('fxu-')) delete SKINS[k]; for (const t of l) addFx(t); } catch (e) { /* none */ }
    if (pendingFx && SKINS[pendingFx]) { A().skin = pendingFx; pendingFx = null; apply(); syncFormSafe(); }
    else if (A().skin && A().skin.startsWith('fxu-') && SKINS[A().skin]) apply();
  }
  async function importMyFx() {
    if (!window.api || !api.fxImport) return;
    const r = await api.fxImport(); fxSkins(); for (const k of Object.keys(SKINS)) if (k.startsWith('fxu-')) delete SKINS[k]; for (const t of r.list) addFx(t);
    const n = r.themes.length;
    TimotheosModules.modal('Firefox themes', n ? `<p>${n} theme${n === 1 ? '' : 's'} copied from your Firefox (${r.profiles} profile${r.profiles === 1 ? '' : 's'}): ${r.themes.map(t => esc(t.name)).join(', ')}.</p><p class="small">They are under <b>Skin › My Firefox themes</b>. They stay on this computer and keep their authors' terms. Firefox's own built-in themes (System, Light, Dark, Alpenglow) are inside Firefox itself and are not copied.</p>`
      : `<p>No installed Firefox themes were found${r.profiles ? ` in your ${r.profiles} Firefox profile${r.profiles === 1 ? '' : 's'}` : ' (no Firefox profile on this computer)'}.</p><p class="small">Firefox's own built-in themes (System, Light, Dark, Alpenglow) are inside Firefox itself and cannot be copied. Themes you added from addons.mozilla.org are found.</p>`,
      [{ label: 'OK', value: true, primary: true }]);
    fillSkinMenu(); if ($('#skinGrid')) fillSkinGrid();
    return r;
  }
  function fxSkins() {
    if (fxDone || !document.body) return; fxDone = true;
    const probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe);
    const rgb = c => { probe.style.color = ''; probe.style.color = c || ''; if (!probe.style.color) return null; const m = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] == null ? 1 : m[3]]; };
    const hex = c => '#' + c.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
    const mix = (a, b, t) => [0, 1, 2].map(i => a[i] * (1 - t) + b[i] * t).concat(1);
    const lum = c => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
    const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    const reach = (c, base, want) => { let k = 0, out = c; while (con(out, base) < want && k < 20) { k++; out = mix(c, lum(base) > .4 ? [0, 0, 0] : [255, 255, 255], k * .05); } return out; };
    const build = (t, picture) => {
      const c = k => rgb(t.colors[k]);
      const frame = picture || c('frame') || [60, 60, 70, 1]; const ftext = c('tab_background_text') || (lum(frame) < .4 ? [240, 240, 240, 1] : [20, 20, 20, 1]);
      const dark = lum(frame) < .3;
      const ink = dark ? [233, 230, 226, 1] : [31, 29, 26, 1];
      const base = dark ? mix([24, 25, 29], frame, .18) : mix([252, 251, 248], frame, .07);
      const panel = mix(base, frame, dark ? .28 : .12);
      const tline = c('tab_line'); const fld = c('toolbar_field_border_focus');
      let acc = [tline, fld, c('tab_loading'), c('icons_attention'), frame].find(x => x && x[3] > .5 && con(x, base) > 1.6) || frame;
      acc = reach(acc, base, 3.2);
      const tb = c('toolbar'); const tool = tb ? mix(frame, tb, tb[3]) : frame;
      const ttext = c('toolbar_text') || ftext;
      const pop = c('popup'); const popt = c('popup_text');
      const v = { bg: hex(base), panel: hex(panel), card: hex(pop && pop[3] > .9 && con(pop, ink) > 4.5 && Math.abs(lum(pop) - lum(base)) < .5 ? pop : mix(base, dark ? [0, 0, 0] : [255, 255, 255], .5)),
        line: hex(mix(panel, ink, .14)), text: hex(ink), muted: hex(mix(ink, base, .42)), accent: hex(acc), 'accent-soft': hex(mix(base, acc, .18)),
        woj: dark ? '#ff8f86' : '#b3261e', added: hex(mix(ink, base, .35)), strong: hex(reach(mix(acc, [60, 120, 200], .5), base, 3.5)), morph: hex(reach(mix(acc, [130, 80, 170], .5), base, 3.5)),
        sel: hex(mix(base, acc, dark ? .26 : .16)), heading: hex(mix(ink, acc, .35)), fn: hex(reach(mix(acc, [60, 120, 200], .5), base, 3.5)),
        textbg: hex(dark ? mix(base, [0, 0, 0], .1) : mix(base, [255, 255, 255], .6)), tool: hex(tool), tooltext: hex(ttext),
        captext: hex(ftext), tex: 'transparent', 'sb-track': hex(panel), 'sb-thumb': hex(mix(panel, ink, .3)), 'sb-thumb-hover': hex(mix(panel, ink, .45)), 'sb-thumb-active': hex(acc) };
      for (const k of ['cap-bible', 'cap-lib', 'cap-cmt', 'cap-dict', 'cap-search', 'cap-study']) v[k] = hex(frame);
      const lay = t.layers || [];
      return { name: t.name, dark, fxt: t, v, fx: { frame: hex(frame), ftext: hex(ftext), toolbar: tb ? `rgba(${tb.slice(0, 3).map(Math.round).join(',')},${tb[3]})` : 'transparent', ttext: hex(ttext),
        img: lay.map(l => `url("${l.src}")`).join(', ') || 'none', pos: lay.map(l => l.pos).join(', ') || 'right top', rep: lay.map(l => l.rep).join(', ') || 'no-repeat', thumb: lay[0] ? lay[0].src : '' } };
    }
    addFx = t => {
      SKINS[t.key] = build(t);
      // an old-style theme (a picture with only a frame and text colour) is judged by its picture: its colours come from it
      if (!t.colors.toolbar && t.layers && t.layers[0]) {
        const im = new Image(); im.onload = () => {
          try {
            const cv = document.createElement('canvas'); const w = 48, h = 12; cv.width = w; cv.height = h; const g = cv.getContext('2d');
            g.drawImage(im, Math.max(0, im.naturalWidth - im.naturalHeight * 6), 0, Math.min(im.naturalWidth, im.naturalHeight * 6), im.naturalHeight, 0, 0, w, h);
            const d = g.getImageData(0, 0, w, h).data; let r = 0, gg = 0, b = 0, n = 0; for (let k = 0; k < d.length; k += 4) { r += d[k]; gg += d[k + 1]; b += d[k + 2]; n++; }
            SKINS[t.key] = build(t, [r / n, gg / n, b / n, 1]); SKINS[t.key].fx.frame = t.colors.frame ? hex(rgb(t.colors.frame) || [0, 0, 0]) : SKINS[t.key].fx.frame;
            if (A().skin === t.key) apply();
          } catch (e) { /* the picture could not be read: its own colours stay */ }
        };
        im.src = t.layers[0].src;
      }
    };

  }
  function syncCustomSkins(a) {
    for (const k of Object.keys(SKINS)) if (k.startsWith('usr-')) delete SKINS[k];
    const cs = (a && a.customSkins && typeof a.customSkins === 'object') ? a.customSkins : {};
    for (const [id, raw] of Object.entries(cs)) {
      if (!id.startsWith('usr-') || !raw || typeof raw !== 'object' || !raw.v) continue;
      const base = raw.dark ? SKINS.slate.v : SKINS.parchment.v;
      const entry = { name: String(raw.name || 'Custom Skin').slice(0, 48), dark: !!raw.dark, custom: true, v: Object.assign({}, base, raw.v) };
      if (raw.wm && typeof raw.wm === 'object') entry.wm = Object.assign({}, raw.wm);
      if (typeof raw.winCtrlStyle === 'string' && raw.winCtrlStyle) entry.winCtrlStyle = raw.winCtrlStyle;
      if (typeof raw.winCtrlBlend === 'boolean') entry.winCtrlBlend = raw.winCtrlBlend;
      if (typeof raw.capPattern === 'string' && raw.capPattern) entry.capPattern = raw.capPattern;
      SKINS[id] = entry;
    }
  }
  function ensure() {
    fxSkins();
    const a = state.settings.appearance = Object.assign({}, DEFAULTS, state.settings.appearance || {});
    a.customSkins = Object.assign({}, a.customSkins || {});
    syncCustomSkins(a);
    a.colors = Object.assign({}, a.colors || {});
    a.zoom = Object.assign({}, a.zoom || {});
    a.uiSize = Math.max(11, Math.min(22, +a.uiSize || 13));
    a.paneSize = Math.max(11, Math.min(24, +a.paneSize || 14));
    if (!SKINS[a.skin]) {
      // a theme imported from Firefox or an add-on is read from the data folder a moment later: until then a built-in
      // skin stands in, but the choice itself is kept and comes back as soon as the theme is there
      if (String(a.skin || '').startsWith('fxu-') || String(a.skin || '').startsWith('addon-')) pendingFx = a.skin;
      a.skin = state.settings.theme === 'dark' ? 'slate' : 'parchment';
    }
    return a;
  }
  let pendingFx = null;
  function store() { const a = A(); save({ appearance: pendingFx ? Object.assign({}, a, { skin: pendingFx }) : a }); }

  /* ------------------------------------------------------------ applying */
  const q = f => `'${String(f).replace(/['\\]/g, '')}'`;
  function textStack(f) { return `'TwGreek', 'TwHebrew', ${q(f)}, 'Gentium Plus', Georgia, serif`; }

  function apply() {
    const a = ensure();
    const sk = SKINS[a.skin];
    const root = document.documentElement;
    root.dataset.theme = sk.dark ? 'dark' : 'light';
    root.dataset.skin = a.skin;
    root.dataset.uistyle = a.uiStyle || 'classic';
    root.dataset.winctrl = a.winCtrlStyle || 'classic';
    if (a.winCtrlBlend) root.dataset.winctrlBlend = '1';
    else delete root.dataset.winctrlBlend;
    if (a.capPattern && a.capPattern !== 'none') root.dataset.capPat = a.capPattern;
    else delete root.dataset.capPat;
    const isDefaultPack = !a.iconPack || a.iconPack === 'default';
    if (window.TimotheosIcons && typeof TimotheosIcons.setBuiltinPack === 'function') {
      TimotheosIcons.setBuiltinPack(a.iconPack || 'default');
    }
    root.dataset.iconBorders = (isDefaultPack || !!a.iconBorders) ? '1' : '0';
    const icSz = Math.max(14, Math.min(26, Number(a.iconSize) || 20));
    root.style.setProperty('--tb-ic-size', icSz + 'px');
    root.style.removeProperty('--icon-color');
    root.style.removeProperty('--cap-pat-color');
    for (const [k, v] of Object.entries(sk.v)) root.style.setProperty('--' + k, v);
    if (a.capPatternColor) root.style.setProperty('--cap-pat-color', a.capPatternColor);
    if (sk.fx) { root.dataset.fx = '1'; for (const [k, v] of Object.entries(sk.fx)) root.style.setProperty('--fx-' + k, v); }
    else delete root.dataset.fx;
    if (window.TimotheosAddons && TimotheosAddons.syncActiveSkinCss) TimotheosAddons.syncActiveSkinCss();
    const c = a.colors;
    if (c.woj) root.style.setProperty('--woj', c.woj);
    if (a.addedSameColor) root.style.setProperty('--added', 'inherit');
    else if (c.added) root.style.setProperty('--added', c.added);
    if (c.strong) { root.style.setProperty('--strong', c.strong); root.style.setProperty('--fn', c.strong); }
    if (c.sel) root.style.setProperty('--sel', c.sel);
    root.style.setProperty('--vnum', c.vnum || sk.accent || sk.v.accent);
    const autoCol = a.autoModColor !== false;
    root.dataset.autoModColor = autoCol ? '1' : '0';
    const textBg = a.bgMode === 'color' ? a.bgColor : sk.v.textbg;
    const adjCol = raw => (raw && autoCol && window.TimotheosColorAdjust)
      ? (window.TimotheosColorAdjust.adjustColorForTheme(raw, !!sk.dark, textBg) || raw)
      : raw;
    if (c.modGreek) { root.dataset.modGreekColor = '1'; root.style.setProperty('--mod-greek-color', adjCol(c.modGreek)); }
    else { delete root.dataset.modGreekColor; root.style.removeProperty('--mod-greek-color'); }
    if (c.modHebrew) { root.dataset.modHebrewColor = '1'; root.style.setProperty('--mod-hebrew-color', adjCol(c.modHebrew)); }
    else { delete root.dataset.modHebrewColor; root.style.removeProperty('--mod-hebrew-color'); }
    const gd = Math.max(-4, Math.min(8, Number(a.greekSizeDelta) || 0));
    const hd = Math.max(-4, Math.min(8, Number(a.hebrewSizeDelta) || 0));
    if (gd) { root.dataset.greekDelta = '1'; root.style.setProperty('--greek-size-delta', gd + 'pt'); }
    else { delete root.dataset.greekDelta; root.style.removeProperty('--greek-size-delta'); }
    if (hd) { root.dataset.hebrewDelta = '1'; root.style.setProperty('--hebrew-size-delta', hd + 'pt'); }
    else { delete root.dataset.hebrewDelta; root.style.removeProperty('--hebrew-size-delta'); }
    try { TimotheosLogo.sync(a.skin, sk.dark, sk.v.accent); } catch (e) { /* the icon stays as it was */ }
    root.style.setProperty('--textbg', a.bgMode === 'color' ? a.bgColor : sk.v.textbg);
    root.dataset.texture = a.texture;
    root.dataset.panetexture = a.paneTexture === 'same' ? a.texture : (a.paneTexture || 'none');
    root.style.setProperty('--font-text', textStack(a.fontText));
    root.style.setProperty('--font-ui', a.fontUi === 'system' ? "'Segoe UI', system-ui, -apple-system, sans-serif" : `${q(a.fontUi)}, 'Segoe UI', system-ui, sans-serif`);
    root.style.setProperty('--ui-size', a.uiSize + 'px');
    root.style.setProperty('--pane-size', a.paneSize + 'px');
    root.style.setProperty('--lh', a.lineH);
    root.style.setProperty('--textw', a.textWidth ? a.textWidth + 'px' : 'none');
    root.style.setProperty('--vn-size', a.vnSize);
    root.style.setProperty('--size', (state.settings.fontSize || 17) + 'px');
    root.dataset.vnstyle = a.vnStyle;
    root.dataset.vnpos = a.vnPos;
    root.dataset.otqLayout = a.otqLayout || 'default';
    root.dataset.otqBold = a.otqBold ? '1' : '0';
    root.dataset.otqItalic = a.otqItalic ? '1' : '0';
    root.dataset.caps = a.capColor ? 'color' : 'plain';
    root.dataset.tb = a.tbMode;
    root.dataset.density = a.density;
    $('#statusbar').classList.toggle('hidden', !a.showStatus);
    root.dataset.rounded = a.roundedWindow ? '1' : '0';
    greekHebrewFaces(a);
    if (window.refreshPaneLooks) window.refreshPaneLooks();
    if (window.applyZoom) window.applyZoom();
    if (window.applyLibSide) window.applyLibSide();
    if (window.TimotheosI18n) TimotheosI18n.apply(state.settings.lang || 'en');
    if (window.TimotheosSkins && TimotheosSkins.colors) TimotheosSkins.colors();   // the phone screens take the skin's colours (or keep their own)
    if (window.TimotheosColorAdjust && TimotheosColorAdjust.refreshAll) TimotheosColorAdjust.refreshAll();
  }

  /** faces "TwGreek"/"TwHebrew" cover only Greek/Hebrew letters, so a Greek font can differ from the Latin one */
  function greekHebrewFaces(a) {
    let css = '';
    const bundledRules = [];
    for (const ss of document.styleSheets) {
      if (!/fonts\.css$/.test(ss.href || '')) continue;
      try { for (const r of ss.cssRules) if (r instanceof CSSFontFaceRule) bundledRules.push(r); } catch (e) { /* not readable */ }
    }
    const alias = (alias, fam, subsetRx, range) => {
      if (BUNDLED.includes(fam)) {
        for (const r of bundledRules) {
          if (r.style.getPropertyValue('font-family').replace(/['"]/g, '') !== fam) continue;
          const src = r.style.getPropertyValue('src'); if (!subsetRx.test(src)) continue;
          css += `@font-face{font-family:'${alias}';font-style:${r.style.getPropertyValue('font-style')};font-weight:${r.style.getPropertyValue('font-weight')};src:${src};unicode-range:${r.style.getPropertyValue('unicode-range')};}\n`;
        }
      } else {
        for (const [w, s] of [[400, 'normal'], [700, 'normal'], [400, 'italic'], [700, 'italic']]) css += `@font-face{font-family:'${alias}';font-weight:${w};font-style:${s};src:local(${q(fam)});unicode-range:${range};}\n`;
      }
    };
    alias('TwGreek', a.fontGreek, /greek/, 'U+0370-03FF, U+1F00-1FFF');
    alias('TwHebrew', a.fontHebrew, /hebrew-hebrew/, 'U+0590-05FF, U+FB1D-FB4F');
    let st = document.getElementById('dynFonts');
    if (!st) { st = document.createElement('style'); st.id = 'dynFonts'; document.head.appendChild(st); }
    st.textContent = css;
  }

  /* ------------------------------------------------------------ skin quick menu */
  function skinSwatch(id) {
    const v = SKINS[id].v;
    if (SKINS[id].fx) return `<span class="swatch fxsw" style="background:${SKINS[id].fx.frame} url('${SKINS[id].fx.thumb}') right top / cover no-repeat"></span>`;
    return `<span class="swatch" style="background:linear-gradient(135deg, ${v.textbg} 0 50%, ${v['cap-bible']} 50% 75%, ${v.tool} 75%)"></span>`;
  }
  function fillSkinMenu() {
    const m = $('#skinMenu');
    const it = ([id, s]) => `<button data-skin="${id}" class="${A().skin === id ? 'on' : ''}">${skinSwatch(id)}${esc(s.name)}${s.dark ? ' <span class="small">dark</span>' : ''}</button>`;
    const all = Object.entries(SKINS);
    m.innerHTML = '<div class="mh">Skin</div>' + all.filter(([, s]) => !s.fx).map(it).join('') +
      (all.some(([id]) => id.startsWith('fxu-')) ? '<div class="mh">My Firefox themes</div>' + all.filter(([id]) => id.startsWith('fxu-')).map(it).join('') : '') +
      (window.api && api.fxImport ? '<button data-act="fximport">Import themes from my Firefox…</button>' : '') +
      '<div class="msep"></div><button data-act="opts">More appearance options…</button>';
    m.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => { setSkin(b.dataset.skin); closeMenus(); });
    m.querySelector('[data-act="opts"]').onclick = () => { closeMenus(); open('look'); };
    const fi = m.querySelector('[data-act="fximport"]'); if (fi) fi.onclick = () => { closeMenus(); importMyFx(); };
  }
  function syncFormSafe() { try { syncForm(); } catch (e) { /* the Options form is not built yet */ } }
  function setSkin(id) {
    pendingFx = null;
    A().skin = id;
    if (SKINS[id] && SKINS[id].uiStyle) A().uiStyle = SKINS[id].uiStyle;
    if (SKINS[id] && SKINS[id].winCtrlStyle) A().winCtrlStyle = SKINS[id].winCtrlStyle;
    if (SKINS[id] && typeof SKINS[id].winCtrlBlend === 'boolean') A().winCtrlBlend = SKINS[id].winCtrlBlend;
    if (SKINS[id] && typeof SKINS[id].capPattern === 'string') A().capPattern = SKINS[id].capPattern;
    save({ theme: SKINS[id].dark ? 'dark' : 'light' }); store(); apply(); syncForm();
  }

  /* ------------------------------------------------------------ panels menu */
  function syncDockToggles() {
    const det = !!(window.TimotheosDock && TimotheosDock.getDetachMode && TimotheosDock.getDetachMode());
    const snap = !!(window.TimotheosDock && TimotheosDock.getSnapGrid && TimotheosDock.getSnapGrid());
    const db = $('#detachBtn'); if (db) db.classList.toggle('on', det);
    const cd = $('#optDetachEdges'); if (cd) cd.checked = det;
    const cs = $('#optSnapGrid'); if (cs) cs.checked = snap;
  }
  function presetParts(label) {
    const m = /^([^(]+?)\s*\((.+)\)$/.exec(String(label || ''));
    return m ? [m[1].trim(), m[2].trim()] : [String(label || ''), ''];
  }
  let panelsDlgWired = false;
  let panelsDlgPos = null;
  function clampPanelsDlg(m) {
    if (!m || m.classList.contains('hidden')) return;
    const w = m.offsetWidth || 340, h = Math.min(m.offsetHeight || 420, innerHeight - 24);
    let x = panelsDlgPos ? panelsDlgPos.x : Math.max(12, innerWidth - w - 16);
    let y = panelsDlgPos ? panelsDlgPos.y : 52;
    x = Math.max(8, Math.min(innerWidth - w - 8, x));
    y = Math.max(8, Math.min(innerHeight - Math.min(h, 120) - 8, y));
    m.style.left = x + 'px';
    m.style.top = y + 'px';
    m.style.right = 'auto';
    m.style.maxHeight = Math.max(200, innerHeight - y - 12) + 'px';
  }
  function closePanelsDialog(keepEdit) {
    const m = $('#panelsMenu');
    if (m) m.classList.add('hidden');
    const b = $('#panelsBtn');
    if (b) b.classList.remove('on');
    if (!keepEdit) editLayoutOff();
  }
  /** Edit Layout belongs to the Layout & Panels window: closing the window turns it off */
  function editLayoutOff() {
    if (window.TimotheosDock && TimotheosDock.getDetachMode && TimotheosDock.getDetachMode()) { TimotheosDock.setDetachMode(false); syncDockToggles(); }
  }
  function togglePanelsDialog() {
    const m = $('#panelsMenu'); if (!m) return;
    const wasOpen = !m.classList.contains('hidden');
    closeMenus();
    if (wasOpen) { closePanelsDialog(); return; }
    if (!panelsDlgPos) {
      const btn = $('#panelsBtn');
      const r = btn ? btn.getBoundingClientRect() : null;
      const w = 340;
      panelsDlgPos = {
        x: r ? Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) : Math.max(12, innerWidth - w - 16),
        y: r ? Math.min(innerHeight - 240, r.bottom + 6) : 52
      };
    }
    if (m.parentNode !== document.body) document.body.appendChild(m);
    m.classList.add('panels-dlg');
    m.classList.remove('hidden');
    fillPanelsMenu();
    clampPanelsDlg(m);
    const b = $('#panelsBtn'); if (b) b.classList.add('on');
  }
  function wirePanelsDlgChrome(m) {
    if (panelsDlgWired) return;
    panelsDlgWired = true;
    const canPopout = !!(window.TimotheosHost && TimotheosHost.openPanelsWindow && !document.documentElement.classList.contains('mobile'));
    m.innerHTML = `<div class="pm-dlg-head" title="Drag to move this dialog">${TimotheosIcons.icon('grip', 14)}<span class="pm-dlg-title">Layout &amp; Panels</span><span class="pm-dlg-hist" role="group" aria-label="Undo and redo layout changes"><button type="button" data-hist="undo" disabled title="Undo a layout change (${esc(shortcutOf('undoLayout'))})">${TimotheosIcons.icon('undo', 15)}</button><button type="button" data-hist="redo" disabled title="Redo a layout change (${esc(shortcutOf('redoLayout'))})">${TimotheosIcons.icon('redo', 15)}</button></span>${canPopout ? `<button type="button" class="pm-dlg-popout" aria-label="Pop out to separate window" title="Pop out to a separate window (drag to any monitor)">${TimotheosIcons.icon('float', 14)}</button>` : ''}<button type="button" class="pm-dlg-close" aria-label="Close Panels" title="Close">${TimotheosIcons.icon('close', 15)}</button></div><div class="pm-dlg-body"></div>`;
    m.querySelector('.pm-dlg-close').onclick = () => closePanelsDialog();
    m.querySelectorAll('[data-hist]').forEach(b => b.onclick = async e => { e.stopPropagation(); if (b.dataset.hist === 'undo') await TimotheosDock.undo(); else await TimotheosDock.redo(); syncLayoutHistory(); });
    syncLayoutHistory();
    const po = m.querySelector('.pm-dlg-popout');
    if (po) po.onclick = () => { closePanelsDialog(true); TimotheosHost.openPanelsWindow(); setTimeout(broadcastPanelsState, 250); };
    const head = m.querySelector('.pm-dlg-head');
    head.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('.pm-dlg-close, .pm-dlg-hist, .pm-dlg-popout')) return;
      e.preventDefault();
      const r = m.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const move = ev => {
        if (ev.buttons === 0) { up(); return; }
        panelsDlgPos = { x: ev.clientX - ox, y: ev.clientY - oy };
        clampPanelsDlg(m);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('mouseup', up);
        window.removeEventListener('pointercancel', up);
        window.removeEventListener('blur', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('mouseup', up);
      window.addEventListener('pointercancel', up);
      window.addEventListener('blur', up);
    });
  }
  function fillPanelsMenu() {
    const m = $('#panelsMenu');
    if (!m) return;
    wirePanelsDlgChrome(m);
    const body = m.querySelector('.pm-dlg-body');
    const prevScroll = body ? body.scrollTop : 0;
    const isExtraPanel = id => !!(window.TimotheosMultiPanels && TimotheosMultiPanels.isExtra(id));
    const kinds = [
      { id: 'newbv', title: 'Bible View', icon: 'bible', cap: 'bible', isNewBible: true },
      { id: 'newbm', title: 'Book Module', icon: 'book', cap: 'lib', isNewBookMod: true },
      ...TimotheosDock.panels().filter(p => !TimotheosDock.isBible(p.id) && !(TimotheosDock.isBookMod && TimotheosDock.isBookMod(p.id)) && !isExtraPanel(p.id)).map(p => Object.assign({}, p, { title: window.TimotheosI18n && TimotheosI18n.t ? TimotheosI18n.t(p.baseTitle || p.title) : (p.baseTitle || p.title) }))
    ];
    const spaces = TimotheosDock.findAvailableSpaces ? TimotheosDock.findAvailableSpaces() : [];
    const hasSpace = spaces.length > 0;
    const warn = hasSpace ? '' : `<div class="pm-warn" role="status"><div class="pm-warn-title">There is no more space available.</div><div class="pm-warn-sub">To make available space, turn on <b>Edit Layout</b> and move or resize some panels to open an empty space (at least 1&Prime; &times; 1&Prime;).</div></div>`;
    const isAlreadyOpen = k => {
      if (k.isNewBible || k.isNewBookMod) return false;
      const loc = TimotheosDock.located && TimotheosDock.located(k.id);
      return !!(loc && !loc.hidden);
    };
    const rows = kinds.map(k => {
      const open = isAlreadyOpen(k);
      const canDrag = hasSpace;
      const tip = hasSpace ? (open ? `Drag onto an empty space to open another ${k.title}` : 'Click, hold, and drag onto an empty space') : 'No empty space available (at least 1\u2033 \u00d7 1\u2033 needed)';
      return `<div class="pm-drag${canDrag ? '' : ' disabled'}" data-drag-kind="${esc(k.id)}" role="button" tabindex="${canDrag ? '0' : '-1'}" aria-disabled="${canDrag ? 'false' : 'true'}" title="${esc(tip)}"><span class="pm-grip">${TimotheosIcons.icon('grip', 14)}</span><span class="pic" style="color:var(--cap-${k.cap})">${TimotheosIcons.icon(k.icon, 15)}</span><span class="pm-lbl">${esc(k.title)}</span>${hasSpace ? `<span class="small">${open ? '+ new' : 'drag'}</span>` : ''}</div>`;
    }).join('');
    const detOn = TimotheosDock.getDetachMode ? TimotheosDock.getDetachMode() : false;
    const thumb = (lay) => TimotheosDock.thumbnailSvg ? TimotheosDock.thumbnailSvg(lay, { width: 32, height: 24 }) : TimotheosIcons.icon('layout', 15);
    const presets = Object.entries(TimotheosDock.PRESETS).map(([id, p]) => {
      const [ttl, sub] = presetParts(p.label);
      return `<button class="laymenu-btn" data-preset="${id}">${thumb(p.layout)}<span class="laymenu-txt"><b>${esc(ttl)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
    }).join('');
    const savedObj = state.settings.savedLayouts || {};
    const saved = Object.keys(savedObj).map(n => `<div class="laymenu-row"><button class="laymenu-btn" data-saved="${esc(n)}">${thumb(savedObj[n])}<span class="laymenu-txt"><b>${esc(n)}</b></span></button><button type="button" class="laymenu-act" data-saved-ren="${esc(n)}" title="Rename “${esc(n)}”" aria-label="Rename ${esc(n)}">✎</button><button type="button" class="laymenu-act laymenu-del" data-saved-del="${esc(n)}" title="Remove “${esc(n)}”" aria-label="Remove ${esc(n)}">−</button></div>`).join('');
    body.innerHTML = `<div class="mh">Panels <span class="small">(click, hold &amp; drag)</span></div>${warn}${rows}
      <div class="msep"></div><div class="mh">Arranging</div>
      <button data-act="detach" class="${detOn ? 'on' : ''}">${TimotheosIcons.icon(detOn ? 'check' : 'detach', 15)}Edit Layout <span class="small">(leave empty spaces)</span></button>
      <button data-act="reset">${TimotheosIcons.icon('refresh', 15)}Reset Layout <span class="small">(back to Classic)</span></button>
      <button data-act="clearall">${TimotheosIcons.icon('close', 15)}Close all panels <span class="small">(design layout)</span></button>
      <div class="msep"></div><div class="mh">Layouts</div>${presets}${saved}
      <div class="msep"></div><button data-act="save">${TimotheosIcons.icon('plus', 15)}Save current layout as…</button>
`;
    body.scrollTop = prevScroll;
    const kindMap = new Map(kinds.map(k => [k.id, k]));
    body.querySelectorAll('[data-drag-kind]').forEach(el => {
      el.addEventListener('pointerdown', e => {
        if (!hasSpace || el.classList.contains('disabled')) return;
        const k = kindMap.get(el.dataset.dragKind);
        if (!k || !TimotheosDock.startMenuDrag) return;
        TimotheosDock.startMenuDrag(e, {
          id: k.id, title: k.title, icon: k.icon, cap: k.cap,
          onDrop: async sp => {
            if (k.isNewBible) {
              const bid = (state.settings.views[state.active] || {}).bible || (state.modules.bibles[0] && state.modules.bibles[0].id);
              if (bid) await window.addView(bid, sp);
            } else if (k.isNewBookMod) {
              if (window.TimotheosNewBookModIn) await window.TimotheosNewBookModIn(sp);
            } else if (isAlreadyOpen(k) && window.TimotheosMultiPanels && TimotheosMultiPanels.add) {
              TimotheosMultiPanels.add(k.id, sp);
            } else {
              TimotheosDock.placeInSpace(k.id, sp, { onlyIfHidden: true });
            }
          },
          onAfterDrop: () => { if (!m.classList.contains('hidden')) fillPanelsMenu(); }
        });
      });
    });
    body.querySelector('[data-act="detach"]').onclick = () => { TimotheosDock.toggleDetachMode(); syncDockToggles(); fillPanelsMenu(); };
    body.querySelector('[data-act="reset"]').onclick = () => { if (state && state.settings) save({ activeLayoutKey: 'preset:classic' }); window.runCommand('resetLayout'); renderLayoutStrip(); fillPanelsMenu(); };
    body.querySelector('[data-act="clearall"]').onclick = () => { TimotheosDock.clearAll(); fillPanelsMenu(); };
    body.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { usePresetLayout(b.dataset.preset); fillPanelsMenu(); });
    body.querySelectorAll('[data-saved]').forEach(b => b.onclick = () => { useSavedLayout(b.dataset.saved); fillPanelsMenu(); });
    body.querySelectorAll('[data-saved-ren]').forEach(b => b.onclick = e => { e.stopPropagation(); renameSavedLayout(b.dataset.savedRen); });
    body.querySelectorAll('[data-saved-del]').forEach(b => b.onclick = e => { e.stopPropagation(); deleteSavedLayout(b.dataset.savedDel); });
    body.querySelector('[data-act="save"]').onclick = () => { saveLayoutAs(); };
  }
  function autoSaveCustomLayouts() {
    return !(state && state.settings && state.settings.autoSaveCustomLayouts === false);
  }
  function layoutSnapshot() {
    const st = TimotheosDock.state();
    if (window.TimotheosPop && typeof TimotheosPop.snapshot === 'function') {
      st.popWindows = TimotheosPop.snapshot();
    }
    return st;
  }
  function saveActiveCustomLayout(nextKey) {
    if (!autoSaveCustomLayouts() || !window.TimotheosDock) return;
    const cur = (state && state.settings && state.settings.activeLayoutKey) || '';
    if (!cur.startsWith('saved:') || cur === nextKey) return;
    const name = cur.slice(6);
    const saved = state && state.settings && state.settings.savedLayouts;
    if (!saved || !Object.prototype.hasOwnProperty.call(saved, name)) return;
    const next = Object.assign({}, saved);
    next[name] = layoutSnapshot();
    save({ savedLayouts: next });
    renderSavedLayouts();
  }
  function usePresetLayout(id) {
    if (!window.TimotheosDock) return;
    saveActiveCustomLayout('preset:' + id);
    TimotheosDock.applyPreset(id);
    save({ activeLayoutKey: 'preset:' + id });
    if (window.TimotheosPop && typeof TimotheosPop.syncForLayout === 'function') TimotheosPop.syncForLayout([]);
    renderLayoutStrip();
  }
  function useSavedLayout(name) {
    const all = (state && state.settings && state.settings.savedLayouts) || {};
    if (!window.TimotheosDock || !all[name]) return;
    saveActiveCustomLayout('saved:' + name);
    const target = (state.settings && state.settings.savedLayouts && state.settings.savedLayouts[name]) || all[name];
    TimotheosDock.setLayout(target);
    save({ activeLayoutKey: 'saved:' + name });
    if (window.TimotheosPop && typeof TimotheosPop.syncForLayout === 'function') {
      TimotheosPop.syncForLayout(Array.isArray(target && target.popWindows) ? target.popWindows : []);
    }
    renderLayoutStrip();
  }
  function refreshLayoutMenus() {
    renderSavedLayouts();
    renderLayoutStrip();
    const m = $('#layMenu');
    if (m && !m.classList.contains('hidden')) fillPanelsMenu();
  }
  async function deleteSavedLayout(name) {
    const all = (state && state.settings && state.settings.savedLayouts) || {};
    if (!all[name]) return false;
    const ok = await TimotheosModules.confirmBox('Remove layout', `Remove the saved layout “${esc(name)}”?`);
    if (!ok) return false;
    const next = Object.assign({}, all);
    delete next[name];
    const patch = { savedLayouts: next };
    if (state.settings.activeLayoutKey === 'saved:' + name) patch.activeLayoutKey = '';
    save(patch);
    refreshLayoutMenus();
    return true;
  }
  async function renameSavedLayout(oldName) {
    const all = (state && state.settings && state.settings.savedLayouts) || {};
    if (!Object.prototype.hasOwnProperty.call(all, oldName)) return false;
    const p = TimotheosModules.modal('Rename layout', `<label class="field">New name for this layout <input id="layRenameInput" type="text" value="${esc(oldName)}"></label>`,
      [{ label: 'Cancel', value: null }, { label: 'Rename', value: 'ok', primary: true }]);
    setTimeout(() => { const inp = document.getElementById('layRenameInput'); if (inp) { inp.focus(); inp.select(); } }, 20);
    const v = await p;
    const newName = v === 'ok' ? (document.getElementById('layRenameInput') ? document.getElementById('layRenameInput').value.trim() : '') : '';
    if (!newName || newName === oldName) return false;
    if (Object.prototype.hasOwnProperty.call(all, newName)) {
      if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash(`A layout named “${newName}” already exists.`);
      return false;
    }
    const next = {};
    for (const k of Object.keys(all)) next[k === oldName ? newName : k] = all[k];
    const patch = { savedLayouts: next };
    if (state.settings.activeLayoutKey === 'saved:' + oldName) patch.activeLayoutKey = 'saved:' + newName;
    save(patch);
    refreshLayoutMenus();
    return true;
  }
  function reorderSavedLayouts(fromName, toName) {
    if (!fromName || !toName || fromName === toName) return false;
    const all = (state && state.settings && state.settings.savedLayouts) || {};
    const keys = Object.keys(all);
    const fromIdx = keys.indexOf(fromName);
    const toIdx = keys.indexOf(toName);
    if (fromIdx < 0 || toIdx < 0) return false;
    keys.splice(fromIdx, 1);
    keys.splice(toIdx, 0, fromName);
    const next = {};
    for (const k of keys) next[k] = all[k];
    save({ savedLayouts: next });
    refreshLayoutMenus();
    return true;
  }
  async function saveLayoutAs() {
    const name = await TimotheosModules.modal('Save layout', '<label class="field">Name of this layout <input id="layName" type="text" placeholder="e.g. Sermon preparation"></label>',
      [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }]).then(v => v && document.getElementById('layName').value.trim());
    if (!name) return;
    const all = Object.assign({}, state.settings.savedLayouts || {}); all[name] = layoutSnapshot();
    save({ savedLayouts: all, activeLayoutKey: 'saved:' + name });
    refreshLayoutMenus();
  }
  function renderSavedLayouts() {
    const ul = $('#savedLayouts'); if (!ul) return;
    const all = state.settings.savedLayouts || {};
    const thumb = lay => TimotheosDock.thumbnailSvg ? TimotheosDock.thumbnailSvg(lay, { width: 56, height: 42 }) : '';
    ul.innerHTML = Object.keys(all).map(n => `<li>${thumb(all[n])}<span class="saved-name">${esc(n)}</span><button data-use="${esc(n)}">Use</button><button data-ren="${esc(n)}" title="Rename this layout">Rename</button><button data-del="${esc(n)}" title="Delete this layout">×</button></li>`).join('');
    ul.querySelectorAll('[data-use]').forEach(b => b.onclick = () => useSavedLayout(b.dataset.use));
    ul.querySelectorAll('[data-ren]').forEach(b => b.onclick = () => renameSavedLayout(b.dataset.ren));
    ul.querySelectorAll('[data-del]').forEach(b => b.onclick = () => deleteSavedLayout(b.dataset.del));
  }
  function layoutStripPos() {
    const p = state && state.settings && state.settings.layoutStripPos;
    return ['off', 'left', 'top', 'bottom'].includes(p) ? p : 'off';
  }
  function setLayoutStripPos(pos) {
    const valid = ['off', 'left', 'top', 'bottom'].includes(pos) ? pos : 'off';
    if (state && state.settings) save({ layoutStripPos: valid });
    const sel = $('#optLayoutStripPos'); if (sel) sel.value = valid;
    renderLayoutStrip();
    window.dispatchEvent(new Event('resize'));
  }
  function renderLayoutStrip() {
    const wrap = $('#wbWrap'), strip = $('#layoutStrip');
    if (!wrap || !strip) return;
    const pos = layoutStripPos();
    wrap.dataset.strip = pos;
    strip.classList.toggle('hidden', pos === 'off');
    if (pos === 'off') { strip.innerHTML = ''; return; }
    const presets = (window.TimotheosDock && TimotheosDock.PRESETS) || {};
    const savedObj = (state && state.settings && state.settings.savedLayouts) || {};
    const actKey = (state && state.settings && state.settings.activeLayoutKey) || '';
    const presetTabs = Object.entries(presets).map(([id, p]) => {
      const [ttl] = presetParts(p.label);
      const key = 'preset:' + id;
      return `<button type="button" class="laytab${actKey === key ? ' on' : ''}" data-lkey="${esc(key)}" data-preset="${esc(id)}" title="Preset layout: ${esc(p.label)}">${esc(ttl)}</button>`;
    });
    const savedNames = Object.keys(savedObj);
    const savedTabs = savedNames.map(name => {
      const key = 'saved:' + name;
      return `<button type="button" class="laytab${actKey === key ? ' on' : ''}" draggable="true" data-lkey="${esc(key)}" data-saved="${esc(name)}" title="Saved layout: ${esc(name)} (drag to reorder · right-click to rename or remove)">${esc(name)}</button>`;
    });
    const activeSavedName = actKey.startsWith('saved:') ? actKey.slice(6) : '';
    const canRemove = savedNames.length > 0;
    const posLabels = { left: 'Move strip to Top', top: 'Move strip to Bottom', bottom: 'Move strip to Left' };
    const nextPos = { left: 'top', top: 'bottom', bottom: 'left' }[pos] || 'left';
    strip.innerHTML = `<div class="laystrip-tabs" role="tablist" aria-label="Layouts">${presetTabs.concat(savedTabs).join('')}</div>
      <div class="laystrip-acts">
        <button type="button" class="laybtn" data-lact="add" title="Save current layout as a new tab (+)" aria-label="Add layout">+</button>
        <button type="button" class="laybtn" data-lact="del" title="${activeSavedName ? `Remove “${esc(activeSavedName)}”` : (canRemove ? 'Remove a saved layout (−)' : 'No saved custom layouts to remove')}" aria-label="Remove layout"${canRemove ? '' : ' disabled'}>−</button>
        <button type="button" class="laybtn" data-lact="pos" title="${esc(posLabels[pos] || 'Move layout strip')} (right-click for options)" aria-label="Move layout strip">⇄</button>
      </div>`;
    strip.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => usePresetLayout(b.dataset.preset));
    let draggedSaved = null;
    const closeLayCtx = () => { const old = document.getElementById('layTabCtx'); if (old) old.remove(); };
    const openLayCtx = (name, x, y) => {
      closeLayCtx();
      const menu = document.createElement('div');
      menu.id = 'layTabCtx';
      menu.className = 'layctx';
      menu.innerHTML = `<button type="button" data-cact="ren">✎ Rename “${esc(name)}”…</button><button type="button" data-cact="del">− Remove “${esc(name)}”…</button>`;
      document.body.appendChild(menu);
      const mr = menu.getBoundingClientRect();
      menu.style.left = Math.max(6, Math.min(x, innerWidth - mr.width - 8)) + 'px';
      menu.style.top = Math.max(6, Math.min(y, innerHeight - mr.height - 8)) + 'px';
      menu.onclick = ev => {
        const btn = ev.target.closest('button'); if (!btn) return;
        closeLayCtx();
        if (btn.dataset.cact === 'ren') renameSavedLayout(name);
        else if (btn.dataset.cact === 'del') deleteSavedLayout(name);
      };
      const away = ev => { if (!menu.contains(ev.target)) { closeLayCtx(); document.removeEventListener('pointerdown', away, true); } };
      setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
    };
    strip.querySelectorAll('[data-saved]').forEach(b => {
      b.onclick = () => useSavedLayout(b.dataset.saved);
      b.addEventListener('contextmenu', e => {
        e.preventDefault();
        openLayCtx(b.dataset.saved, e.clientX, e.clientY);
      });
      b.addEventListener('dragstart', e => {
        draggedSaved = b.dataset.saved;
        b.classList.add('dragging');
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', draggedSaved); }
      });
      b.addEventListener('dragover', e => {
        if (!draggedSaved || draggedSaved === b.dataset.saved) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        b.classList.add('drag-over');
      });
      b.addEventListener('dragleave', () => b.classList.remove('drag-over'));
      b.addEventListener('drop', e => {
        e.preventDefault();
        b.classList.remove('drag-over');
        const from = draggedSaved || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
        if (from && from !== b.dataset.saved) reorderSavedLayouts(from, b.dataset.saved);
      });
      b.addEventListener('dragend', () => {
        draggedSaved = null;
        strip.querySelectorAll('.laytab.dragging, .laytab.drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
      });
    });
    strip.querySelector('[data-lact="add"]').onclick = () => saveLayoutAs();
    strip.querySelector('[data-lact="pos"]').onclick = () => setLayoutStripPos(nextPos);
    strip.querySelector('[data-lact="del"]').onclick = async () => {
      if (activeSavedName && savedObj[activeSavedName]) return deleteSavedLayout(activeSavedName);
      if (savedNames.length === 1) return deleteSavedLayout(savedNames[0]);
      if (savedNames.length > 1) {
        const html = `<label class="field">Which saved layout do you want to remove?<select id="layDelPick">${savedNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label>`;
        const ok = await TimotheosModules.modal('Remove layout', html, [{ label: 'Cancel', value: null }, { label: 'Remove', value: 'ok', primary: true }]);
        const pick = document.getElementById('layDelPick');
        if (ok === 'ok' && pick && pick.value) await deleteSavedLayout(pick.value);
      }
    };
  }

  function closeMenus() { document.querySelectorAll('#skinMenu, #viewMenu').forEach(m => m.classList.add('hidden')); }
  function toggleMenu(id, fill) {
    const m = $(id); const was = !m.classList.contains('hidden');
    closeMenus(); if (was) return;
    if (fill) fill(); m.classList.remove('hidden');
    // a long list (many skins) scrolls inside the menu instead of running off the bottom of the window
    m.style.maxHeight = Math.max(160, innerHeight - m.getBoundingClientRect().top - 12) + 'px';
    const on = m.querySelector('button.on'); if (on && on.offsetTop > m.clientHeight - 40) m.scrollTop = on.offsetTop - m.clientHeight / 3;
  }

  /* ------------------------------------------------------------ [E2] Keyboard Shortcuts Editor */
  function formatKeyCombo(e) {
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
    const parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey && (e.ctrlKey || e.altKey || e.key.length > 1)) parts.push('Shift');
    const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    parts.push(k);
    return parts.join('+');
  }

  function renderShortcutsEditor() {
    const box = $('#optKeysList');
    if (!box) return;
    const cur = shortcuts();
    box.innerHTML = `<table class="imp"><thead><tr><th>Action</th><th>Shortcut (click to change)</th><th></th></tr></thead><tbody>` +
      SHORTCUT_LABELS.map(([id, label]) => `<tr><td>${esc(label)}</td><td><button type="button" class="scbtn" data-sc="${id}">${esc(cur[id] || 'None')}</button></td><td>${cur[id] !== DEFAULT_SHORTCUTS[id] ? `<button type="button" class="link0" data-screset="${id}">default (${esc(DEFAULT_SHORTCUTS[id])})</button>` : ''}</td></tr>`).join('') +
      `</tbody></table>`;
    box.querySelectorAll('.scbtn').forEach(btn => {
      btn.onclick = () => {
        box.querySelectorAll('.scbtn.rec').forEach(b => { b.classList.remove('rec'); b.textContent = shortcuts()[b.dataset.sc] || 'None'; });
        btn.classList.add('rec');
        btn.textContent = 'Press a key… (Esc: cancel, Backspace: clear)';
        const onKey = ev => {
          ev.preventDefault(); ev.stopPropagation();
          if (ev.key === 'Escape') { document.removeEventListener('keydown', onKey, true); renderShortcutsEditor(); return; }
          const next = Object.assign({}, state.settings.shortcuts || {});
          if (ev.key === 'Backspace' || ev.key === 'Delete') {
            next[btn.dataset.sc] = '';
          } else {
            const combo = formatKeyCombo(ev);
            if (!combo) return;
            // Clear any conflicting command that uses the same key combination
            const allCur = shortcuts();
            for (const [otherId, otherKey] of Object.entries(allCur)) {
              if (otherId !== btn.dataset.sc && otherKey && otherKey.toLowerCase() === combo.toLowerCase()) {
                next[otherId] = '';
              }
            }
            next[btn.dataset.sc] = combo;
          }
          document.removeEventListener('keydown', onKey, true);
          save({ shortcuts: next });
          if (window.TimotheosTitlebar && TimotheosTitlebar.rebuild) TimotheosTitlebar.rebuild();
          renderShortcutsEditor();
        };
        document.addEventListener('keydown', onKey, true);
      };
    });
    box.querySelectorAll('[data-screset]').forEach(btn => {
      btn.onclick = () => {
        const next = Object.assign({}, state.settings.shortcuts || {});
        delete next[btn.dataset.screset];
        save({ shortcuts: next });
        if (window.TimotheosTitlebar && TimotheosTitlebar.rebuild) TimotheosTitlebar.rebuild();
        renderShortcutsEditor();
      };
    });
    const resetAll = $('#resetShortcutsBtn');
    if (resetAll) {
      resetAll.onclick = () => {
        save({ shortcuts: {} });
        if (window.TimotheosTitlebar && TimotheosTitlebar.rebuild) TimotheosTitlebar.rebuild();
        renderShortcutsEditor();
      };
    }
  }

  /* ------------------------------------------------------------ the Options window */
  async function listFonts() {
    if (installed) return;
    try {
      if (window.queryLocalFonts) {
        const fonts = await window.queryLocalFonts();
        installed = [...new Set(fonts.map(f => f.family))].sort((x, y) => x.localeCompare(y));
      }
    } catch (e) { installed = null; }
  }
  function fontOptions(sel, cur, withSystem) {
    const grp = (label, list) => `<optgroup label="${label}">${list.map(f => `<option value="${esc(f)}" style="font-family:${esc(q(f))}">${esc(f)}</option>`).join('')}</optgroup>`;
    let h = withSystem ? `<option value="system">${/Windows/.test(navigator.userAgent) ? 'Windows default (Segoe UI)' : 'System default'}</option>` : '';
    const addonFonts = (window.TimotheosAddons && TimotheosAddons.fonts) ? TimotheosAddons.fonts() : [];
    if (addonFonts.length) h += grp('Add-on fonts (.tmfont)', addonFonts);
    h += grp('Included with Timotheos', BUNDLED);
    if (installed && installed.length) h += grp('Installed on this computer', installed.filter(f => !BUNDLED.includes(f) && !addonFonts.includes(f)));
    else h += grp('Common Windows fonts (if installed)', COMMON);
    sel.innerHTML = h;
    if (![...sel.options].some(o => o.value === cur)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(cur)}" style="font-family:${esc(q(cur))}">${esc(cur)}</option>`);
    sel.value = cur;
  }

  function fillSkinGrid() {
    const a = A(); const phone = document.documentElement.classList.contains('sk');
    const onId = phone ? (a.phoneSkin || 'screen') : a.skin;
    const grid = $('#skinGrid'), head = $('#skinSecHead');
    if (phone) {
      // On phones, hide desktop built-in skin cards; show #skinGrid for user-created custom skins and installed .tmskin add-ons
      const phoneEntries = Object.entries(SKINS).filter(([, s]) => s && (s.custom || s.addon));
      if (!phoneEntries.length) {
        if (grid) { grid.innerHTML = ''; grid.classList.add('hidden'); }
        if (head) head.classList.add('hidden');
        return;
      }
      const hasCust = phoneEntries.some(([, s]) => s.custom);
      const hasAdd = phoneEntries.some(([, s]) => s.addon);
      if (grid) grid.classList.remove('hidden');
      if (head) {
        head.classList.remove('hidden');
        head.textContent = (hasCust && hasAdd) ? 'Custom & Add-on skins' : (hasCust ? 'My custom skins' : 'Add-on skins');
      }
      const [bg, ink, ac] = (window.TimotheosSkins && TimotheosSkins.screenColors()) || ['#0f1013', '#ece6d8', '#d8b46f'];
      const own = `<button class="skincard${onId === 'screen' ? ' on' : ''}" data-skin="screen" title="Default phone look"><span class="sk sk-own" style="background:${bg}"><span class="skm" style="background:${bg};color:${ink}"><b style="color:${ac}">16</b> For God so <i style="color:${ac}">loved</i></span></span><span class="skn">Phone Studio (default)</span></button>`;
      grid.innerHTML = own + phoneEntries.map(([id, s]) => {
        const v = s.v;
        const badge = s.custom ? ' · Custom' : (s.addon ? ' · Add-on' : '');
        return `<button class="skincard${onId === id ? ' on' : ''}" data-skin="${id}" title="${esc(s.name)}">
          <span class="sk" style="background:${v.bg}">
            <span class="skt" style="background:${v.tool}"></span>
            <span class="skl" style="background:${v.panel}"><i style="background:${v['cap-bible']}"></i><i style="background:${v['cap-lib']}"></i></span>
            <span class="skm" style="background:${v.textbg};color:${v.text}"><b style="color:${v.accent}">16</b> For God so <i style="color:${v.woj}">loved</i></span>
            <span class="skr" style="background:${v.panel}"><i style="background:${v['cap-cmt']}"></i><i style="background:${v['cap-dict']}"></i></span>
          </span><span class="skn">${esc(s.name)}${s.dark ? ' · dark' : ''}${badge}</span></button>`;
      }).join('');
      grid.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => {
        const id = b.dataset.skin;
        const aCur = A();
        aCur.phoneSkin = id;
        aCur.wmPage = 'skin';
        aCur.wmPageTone = 'default';
        const sk = SKINS[id];
        if (sk && sk.wm) applyWmSnapshot(aCur, sk.wm);
        store(); apply();
        fillSkinGrid();
        syncWatchmakerForm();
      });
      return;
    }
    if (grid) grid.classList.remove('hidden');
    if (head) { head.classList.remove('hidden'); head.textContent = 'Skin'; }
    grid.innerHTML = Object.entries(SKINS).map(([id, s]) => {
      const v = s.v; const fx = s.fx;
      return `<button class="skincard${onId === id ? ' on' : ''}${fx ? ' fxcard' : ''}" data-skin="${id}" title="${esc(s.name)}${fx ? ` — from your Firefox${s.fxt.author ? ', by ' + esc(s.fxt.author) : ''}` : ''}">
        <span class="sk" style="background:${v.bg}">
          <span class="skt" style="background:${fx ? `${fx.frame} url('${fx.thumb}') right top / cover no-repeat` : v.tool}"></span>
          <span class="skl" style="background:${v.panel}"><i style="background:${v['cap-bible']}"></i><i style="background:${v['cap-lib']}"></i></span>
          <span class="skm" style="background:${v.textbg};color:${v.text}"><b style="color:${v.accent}">16</b> For God so <i style="color:${v.woj}">loved</i></span>
          <span class="skr" style="background:${v.panel}"><i style="background:${v['cap-cmt']}"></i><i style="background:${v['cap-dict']}"></i></span>
        </span><span class="skn">${esc(s.name)}${s.dark ? ' · dark' : ''}${s.custom ? ' · Custom' : ''}${s.addon ? ' · Add-on' : ''}${fx ? ' · Firefox' : ''}</span></button>`;
    }).join('');
    grid.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => {
      setSkin(b.dataset.skin);
      fillSkinGrid();
      syncWatchmakerForm();
    });
  }

  function syncWatchmakerForm() {
    const WM = window.TimotheosSkins && TimotheosSkins.WM;
    if (!WM || !$('#wmPageSel')) return;
    const fill = (sel, pairs, val) => {
      const el = $(sel); if (!el) return;
      if (!el.options.length) el.innerHTML = pairs.map(([k, label]) => `<option value="${esc(k)}">${esc(label)}</option>`).join('');
      el.value = val;
    };
    const cfg = WM.cfg();
    fill('#wmPageSel', Object.entries(WM.PAGES).map(([k, v]) => [k, v.name]), cfg.page);
    fill('#wmPageSurfaceSel', WM.PAGE_SURFACES || [['default', 'Default (from background)']], cfg.pageSurface);
    fill('#wmPageToneSel', Object.entries(WM.PAGE_TONES || { default: { name: 'Default (from background)' } }).map(([k, v]) => [k, v.name]), cfg.pageTone);
    fill('#wmSurfaceSel', WM.SURFACES, cfg.surface);
    fill('#wmToneSel', Object.entries(WM.TONES).map(([k, v]) => [k, v.name]), cfg.tone);
    fill('#wmFinishSel', WM.FINISHES, cfg.finish);
    fill('#wmKeySel', Object.entries(WM.KEYS).map(([k, v]) => [k, v.name]), cfg.key);
    fill('#wmMenuSideSel', WM.MENU_SIDES || [['left', 'Left'], ['right', 'Right']], cfg.menuSide);
    fill('#wmSizeSel', WM.SIZES || [['1', 'Compact (100%)'], ['1.15', 'Medium (115%)'], ['1.3', 'Large (130%)'], ['1.45', 'Extra Large (145%)'], ['1.6', 'Huge (160%)']], cfg.size);
    fill('#wmPillTiltSel', WM.PILL_TILTS || [['0', 'Horizontal (0°)'], ['-90', 'Tilted 90° left'], ['90', 'Tilted 90° right']], cfg.pillTilt || '0');
    {
      const npEl = $('#wmNavPillStyleSel');
      const npPairs = typeof WM.NAV_PILL_STYLES === 'function' ? WM.NAV_PILL_STYLES() : (WM.NAV_PILL_STYLES || [['classic', 'Classic Capsule']]);
      if (npEl) {
        if (npEl.options.length !== npPairs.length) npEl.innerHTML = npPairs.map(([k, label]) => `<option value="${esc(k)}">${esc(label)}</option>`).join('');
        npEl.value = cfg.navPillStyle || 'classic';
      }
    }
    fill('#wmNavPillSizeSel', WM.NAV_PILL_SIZES || [['0.75', 'Extra Small (75%)'], ['0.85', 'Small (85%)'], ['1', 'Normal (100%)'], ['1.15', 'Large (115%)'], ['1.3', 'Extra Large (130%)'], ['1.45', 'Huge (145%)']], cfg.navPillSize || '1');
    fill('#wmNavPillColorSel', WM.NAV_PILL_COLORS || [['natural', 'Natural colors'], ['matched', 'Matched to skin']], cfg.navPillColor || 'natural');
    if ($('#wmNavPillColorRow')) $('#wmNavPillColorRow').style.display = /^nature-/.test(cfg.navPillStyle || '') ? '' : 'none';
    if ($('#wmPillMovable')) $('#wmPillMovable').checked = cfg.pillMovable !== false;
    if ($('#wmBibleMode')) $('#wmBibleMode').checked = !!cfg.bibleMode;
    if ($('#wmBibleModeBooks')) $('#wmBibleModeBooks').checked = cfg.bibleModeBooks !== false;
    if ($('#wmWelcomePrompt')) $('#wmWelcomePrompt').checked = cfg.welcomePrompt !== false;
    if ($('#wmTbmDevMode')) $('#wmTbmDevMode').checked = !!A().wmTbmDevMode;
    const pv = $('#wmPreview');
    if (pv) {
      pv.className = `wm-prev wm-tex-${cfg.surface} wm-fin-${cfg.finish}${cfg.menuSide === 'right' ? ' wm-menu-right' : ''}`;
    }
  }

  function syncForm() {
    const a = A(); const sk = SKINS[a.skin].v;
    document.querySelectorAll('input[name="bgMode"]').forEach(r => { r.checked = r.value === a.bgMode; });
    $('#bgColor').value = a.bgMode === 'color' ? a.bgColor : sk.textbg;
    $('#bgTexture').value = a.texture;
    if ($('#paneTexture')) $('#paneTexture').value = a.paneTexture || 'none';
    $('#colWoj').value = a.colors.woj || sk.woj; $('#colVnum').value = a.colors.vnum || sk.accent;
    if ($('#colAdded')) { $('#colAdded').value = a.colors.added || sk.added || sk.text; $('#colAdded').disabled = !!a.addedSameColor; }
    if ($('#optAddedSameColor')) $('#optAddedSameColor').checked = !!a.addedSameColor;
    $('#colStrong').value = a.colors.strong || sk.strong; $('#colSel').value = a.colors.sel || sk.sel;
    if ($('#colModGreek')) $('#colModGreek').value = a.colors.modGreek || sk.text;
    if ($('#colModHebrew')) $('#colModHebrew').value = a.colors.modHebrew || sk.text;
    if ($('#optAutoModColor')) $('#optAutoModColor').checked = a.autoModColor !== false;
    $('#optCapColor').checked = a.capColor;
    $('#fontSize').value = state.settings.fontSize || 17; $('#fontSizeV').textContent = (state.settings.fontSize || 17) + ' px';
    $('#lineH').value = a.lineH; $('#lineHV').textContent = (+a.lineH).toFixed(2);
    $('#textWidth').value = String(a.textWidth);
    $('#useModFont').checked = a.useModFont;
    if ($('#greekSizeDelta')) $('#greekSizeDelta').value = String(Number(a.greekSizeDelta) || 0);
    if ($('#hebrewSizeDelta')) $('#hebrewSizeDelta').value = String(Number(a.hebrewSizeDelta) || 0);
    $('#uiSize').value = a.uiSize; $('#uiSizeV').textContent = a.uiSize + ' px';
    $('#paneSize').value = a.paneSize; $('#paneSizeV').textContent = a.paneSize + ' px';
    document.querySelectorAll('input[name="vnPos"]').forEach(r => { r.checked = r.value === (a.vnPos === 'hidden' ? 'hidden' : 'inline'); });   // the verses flow as paragraphs: no number column
    $('#vnStyle').value = a.vnStyle; $('#vnSize').value = a.vnSize; $('#vnSizeV').textContent = Math.round(a.vnSize * 100) + '%';
    $('#chapNum').value = a.chapNum;
    if ($('#otqLayout')) $('#otqLayout').value = a.otqLayout || 'default';
    if ($('#otqBold')) $('#otqBold').checked = !!a.otqBold;
    if ($('#otqItalic')) $('#otqItalic').checked = !!a.otqItalic;
    document.querySelectorAll('input[name="tbMode"]').forEach(r => { r.checked = r.value === a.tbMode; });
    $('#density').value = a.density; $('#showStatus').checked = a.showStatus;
    if ($('#roundedWindow')) $('#roundedWindow').checked = !!a.roundedWindow;
    if ($('#nativeFrame')) $('#nativeFrame').checked = !!a.nativeFrame;
    if ($('#uiLang')) $('#uiLang').value = state.settings.lang || 'en';
    if ($('#uiStyleSel')) $('#uiStyleSel').value = a.uiStyle || 'classic';
    if ($('#winCtrlBlend')) $('#winCtrlBlend').checked = !!a.winCtrlBlend;
    fillWinCtrlGrid();
    if ($('#optLayoutStripPos')) $('#optLayoutStripPos').value = layoutStripPos();
    if ($('#optAutoSaveLayouts')) $('#optAutoSaveLayouts').checked = autoSaveCustomLayouts();
    if ($('#optTreeAutoCollapse')) $('#optTreeAutoCollapse').checked = !!(state.settings && state.settings.treeAutoCollapse);
    if (window.TimotheosNet && TimotheosNet.syncUi) TimotheosNet.syncUi();
    if ($('#skinGrid').children.length) fillSkinGrid();
    syncWatchmakerForm();
    renderShortcutsEditor();
  }

  const WINCTRL_STYLES = [
    ['classic', 'Classic'],
    ['jewel', 'Jewel Dot Pills'],
    ['underbar', 'Neon Underbar Glow'],
    ['capsule', 'Gradient Accent Capsule'],
    ['orbs', 'Jewel Traffic Orbs'],
    ['bezel', 'Stained-Glass Bezel'],
    ['menuonly', 'Menu · Minimal (⋮)'],
    ['menuonly-orb', 'Menu · Jewel Orb'],
    ['menuonly-diamond', 'Menu · Diamond Crest'],
    ['menuonly-medallion', 'Menu · Gold Medallion'],
    ['menuonly-bento', 'Menu · Bento Grid'],
    ['menuonly-chevron', 'Menu · Chevron Drop'],
    ['menuonly-sliders', 'Menu · Control Sliders'],
    ['menuonly-bars', 'Menu · Staggered Bars'],
    ['menuonly-glass', 'Menu · Split-Tone Glass'],
  ];
  function fillWinCtrlGrid() {
    const g = $('#winCtrlGrid');
    if (!g) return;
    const a = ensure();
    const cur = a.winCtrlStyle || 'classic';
    const blend = !!a.winCtrlBlend;
    g.dataset.winctrlBlend = blend ? '1' : '';
    const dotsV = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2.3"/><circle cx="12" cy="12" r="2.3"/><circle cx="12" cy="19" r="2.3"/></svg>';
    const minIc = '<svg width="10" height="10" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7h8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
    const maxIc = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
    const clsIc = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';
    g.innerHTML = WINCTRL_STYLES.map(([id, label]) =>
      `<button type="button" class="wccard${cur === id ? ' on' : ''}" data-wcstyle="${id}" role="radio" aria-checked="${cur === id}">` +
        `<span class="wcprev" data-winctrl="${id}"${blend ? ' data-winctrl-blend="1"' : ''}>` +
          `<span class="wcprev-tab">AMB</span>` +
          `<span class="dbtns">` +
            `<span class="dbtn dmore" data-act="more">${dotsV}</span>` +
            `<span class="dbtn" data-act="min">${minIc}</span>` +
            `<span class="dbtn" data-act="max">${maxIc}</span>` +
            `<span class="dbtn" data-act="close">${clsIc}</span>` +
          `</span>` +
        `</span>` +
        `<span class="wclbl">${esc(label)}</span>` +
      `</button>`
    ).join('');
    g.querySelectorAll('.wccard').forEach(btn => {
      btn.onclick = () => set({ winCtrlStyle: btn.dataset.wcstyle });
    });
    fillCapPatternGrid();
    fillIconPackGrid();
  }

  const CAP_PATTERNS = [
    ['none', 'None (Clean)', 'Default uncluttered panel title bar'],
    ['pinstripes', 'Diagonal Pinstripes', 'Clean 45° architectural hairline hatching'],
    ['dotmatrix', 'Micro Dot Matrix', 'Precision machined dot perforation'],
    ['grip', 'Horizontal Grip', 'Refined horizontal pinstripe track'],
    ['crosshatch', 'Diamond Crosshatch', 'Subtle woven linen diamond lattice'],
    ['chevron', 'Carbon Chevron', 'Sleek micro-chevron twill weave'],
    ['greekkey', 'Greek Key Fret', 'Subtle antique meander fretwork border'],
    ['honeycomb', 'Micro-Hex Mesh', 'Crisp geometric hexagonal mesh'],
    ['olivevine', 'Olive Branch Vine', 'Repeating Scripture-inspired olive leaves'],
    ['waves', 'Ocean Waves', 'Serene overlapping Seigaiha wave arcs'],
    ['mountains', 'Mountain Horizon', 'Layered monochrome mountain peaks'],
    ['fern', 'Botanical Fern', 'Crisp repeating fine fern fronds'],
    ['bamboo', 'Woven Bamboo', 'Organic natural basket-weave texture'],
    ['river', 'River Ripples', 'Smooth undulating living-water currents'],
    ['stars', 'Constellations', 'Subtle night-sky stars and lines'],
    ['olive-right', 'Olive Branch (Right 25%)', 'Botanical olive sprig tucked at right corner'],
    ['olive-twin', 'Olive Branch (Twin 25%)', 'Mirrored botanical olive sprigs at both corners'],
    ['laurel-right', 'Engraved Laurel (Right 25%)', 'Classical bay-laurel sprig at right corner'],
    ['fern-left', 'Fine Fern Frond (Left 25%)', 'Delicate tapering fern frond at left corner'],
  ];
  function fillCapPatternGrid() {
    const g = $('#capPatternGrid');
    if (!g) return;
    const a = ensure();
    const cur = a.capPattern || 'none';
    const dotsV = '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2.3"/><circle cx="12" cy="12" r="2.3"/><circle cx="12" cy="19" r="2.3"/></svg>';
    g.innerHTML = CAP_PATTERNS.map(([id, label, desc]) =>
      `<button type="button" class="cpat-card${cur === id ? ' on' : ''}" data-cpat="${id}" role="radio" aria-checked="${cur === id}" title="${esc(desc)}">` +
        `<span class="cpat-prev" data-cap-pat="${id}">` +
          `<span class="cpat-tab">LIB</span>` +
          `<span class="dcap-fill" aria-hidden="true"></span>` +
          `<span class="cpat-dots">${dotsV}</span>` +
        `</span>` +
        `<span class="cpat-lbl">${esc(label)}</span>` +
      `</button>`
    ).join('');
    g.querySelectorAll('.cpat-card').forEach(btn => {
      btn.onclick = () => set({ capPattern: btn.dataset.cpat });
    });
    const colIn = $('#optCapPatColor'), colRst = $('#optCapPatColorReset');
    const sk = SKINS[a.skin] || SKINS.parchment;
    const curCol = a.capPatternColor || (sk && sk.v && (sk.v['cap-pat-color'] || sk.v.captext || sk.v.text)) || '#808080';
    if (colIn) {
      colIn.value = toHex6(curCol, '#808080');
      if (!colIn._wired) {
        colIn._wired = true;
        colIn.oninput = () => set({ capPatternColor: colIn.value });
      }
    }
    if (colRst && !colRst._wired) {
      colRst._wired = true;
      colRst.onclick = () => set({ capPatternColor: '' });
    }
  }

  function fillIconPackGrid() {
    const g = $('#iconPackGrid');
    if (!g || !window.TimotheosIcons || typeof TimotheosIcons.listBuiltinPacks !== 'function') return;
    const a = ensure();
    const cur = a.iconPack || 'default';
    const sample = ['bible', 'library', 'search', 'study', 'palette', 'gear'];
    const packs = TimotheosIcons.listBuiltinPacks();
    g.innerHTML = packs.map(p =>
      `<button type="button" class="ipcard${cur === p.id ? ' on' : ''}" data-ipack="${esc(p.id)}" role="radio" aria-checked="${cur === p.id}" title="${esc(p.desc || '')}">` +
        `<span class="ipprev">${sample.map(n => TimotheosIcons.previewIcon(p.id, n, 19)).join('')}</span>` +
        `<span class="iplbl">${esc(p.name)}</span>` +
        `<span class="ipdesc">${esc(p.desc || '')}</span>` +
      `</button>`
    ).join('');
    g.querySelectorAll('.ipcard').forEach(btn => {
      btn.onclick = () => set({ iconPack: btn.dataset.ipack });
    });
    const szIn = $('#optIconSize'), szVal = $('#optIconSizeV'), szRst = $('#optIconSizeReset');
    const curSz = Math.max(14, Math.min(26, Number(a.iconSize) || 20));
    if (szIn) {
      szIn.value = String(curSz);
      if (!szIn._wired) {
        szIn._wired = true;
        szIn.oninput = () => {
          const v = Math.max(14, Math.min(26, Number(szIn.value) || 20));
          if (szVal) szVal.textContent = v + 'px';
          set({ iconSize: v });
        };
      }
    }
    if (szVal) szVal.textContent = curSz + 'px';
    if (szRst && !szRst._wired) {
      szRst._wired = true;
      szRst.onclick = () => set({ iconSize: 20 });
    }
    const bdrChk = $('#optIconBorders'), bdrHint = $('#optIconBordersHint');
    const isDefPack = cur === 'default';
    if (bdrChk) {
      bdrChk.checked = isDefPack ? true : !!a.iconBorders;
      bdrChk.disabled = isDefPack;
      if (!bdrChk._wired) {
        bdrChk._wired = true;
        bdrChk.onchange = () => set({ iconBorders: bdrChk.checked });
      }
    }
    if (bdrHint) {
      bdrHint.textContent = isDefPack
        ? 'Always on for Timotheos Default'
        : 'Applies globally across all panels';
    }
    const instBtn = $('#installIconPackBtn');
    if (instBtn && !instBtn._wired) {
      instBtn._wired = true;
      instBtn.onclick = () => {
        const b = document.getElementById('addonInstallBtn') || document.getElementById('installAddonBtn');
        if (b) b.click();
        else if (window.api && api.addonsInstallDialog) {
          api.addonsInstallDialog().then(async r => {
            if (r && r.ok && window.TimotheosAddons) { await TimotheosAddons.refresh(true); fillIconPackGrid(); }
          });
        }
      };
    }
    const note = $('#iconPackAddonNote');
    if (note && window.TimotheosAddons && typeof TimotheosAddons.list === 'function') {
      const activeAddons = TimotheosAddons.list().filter(x => x && x.enabled && x.iconPack);
      note.textContent = activeAddons.length
        ? `3rd-party icon add-on active: ${activeAddons.map(x => (x.manifest && x.manifest.name) || x.id).join(', ')} (manage in Options → Add-ons)`
        : 'Pick any built-in set above, or install a 3rd-party .tmx / SVG .zip pack.';
    }
  }

  function set(patch, rerender) { Object.assign(A(), patch); store(); apply(); syncForm(); if (rerender) renderChapter(); }

  function wireForm() {
    document.querySelectorAll('input[name="bgMode"]').forEach(r => r.onchange = () => set({ bgMode: r.value }));
    $('#bgColor').oninput = () => set({ bgMode: 'color', bgColor: $('#bgColor').value });
    $('#bgTexture').onchange = () => set({ texture: $('#bgTexture').value });
    if ($('#paneTexture')) $('#paneTexture').onchange = () => set({ paneTexture: $('#paneTexture').value });
    if ($('#wmPageSel')) $('#wmPageSel').onchange = () => set({ wmPage: $('#wmPageSel').value });
    if ($('#wmPageSurfaceSel')) $('#wmPageSurfaceSel').onchange = () => set({ wmPageSurface: $('#wmPageSurfaceSel').value });
    if ($('#wmPageToneSel')) $('#wmPageToneSel').onchange = () => set({ wmPageTone: $('#wmPageToneSel').value });
    if ($('#wmSurfaceSel')) $('#wmSurfaceSel').onchange = () => set({ wmSurface: $('#wmSurfaceSel').value });
    if ($('#wmToneSel')) $('#wmToneSel').onchange = () => set({ wmTone: $('#wmToneSel').value });
    if ($('#wmFinishSel')) $('#wmFinishSel').onchange = () => set({ wmFinish: $('#wmFinishSel').value });
    if ($('#wmKeySel')) $('#wmKeySel').onchange = () => set({ wmKey: $('#wmKeySel').value });
    if ($('#wmMenuSideSel')) $('#wmMenuSideSel').onchange = () => set({ wmMenuSide: $('#wmMenuSideSel').value });
    if ($('#wmSizeSel')) $('#wmSizeSel').onchange = () => set({ wmSize: $('#wmSizeSel').value });
    if ($('#wmPillTiltSel')) $('#wmPillTiltSel').onchange = () => set({ wmPillTilt: $('#wmPillTiltSel').value });
    if ($('#wmNavPillStyleSel')) $('#wmNavPillStyleSel').onchange = () => set({ wmNavPillStyle: $('#wmNavPillStyleSel').value });
    if ($('#wmNavPillSizeSel')) $('#wmNavPillSizeSel').onchange = () => set({ wmNavPillSize: $('#wmNavPillSizeSel').value });
    if ($('#wmNavPillColorSel')) $('#wmNavPillColorSel').onchange = () => set({ wmNavPillColorMode: $('#wmNavPillColorSel').value });
    if ($('#wmPillMovable')) $('#wmPillMovable').onchange = () => set({ wmPillMovable: $('#wmPillMovable').checked });
    if ($('#wmBibleMode')) $('#wmBibleMode').onchange = () => {
      const want = $('#wmBibleMode').checked;
      if (want && window.TimotheosSkins && TimotheosSkins.openBibleModeDialog) {
        $('#wmBibleMode').checked = false;
        TimotheosSkins.openBibleModeDialog(() => syncWatchmakerForm());
      } else if (window.TimotheosSkins && TimotheosSkins.setBibleMode) {
        TimotheosSkins.setBibleMode(want);
      } else set({ wmBibleMode: want });
    };
    if ($('#wmBibleModeBooks')) $('#wmBibleModeBooks').onchange = () => {
      const inc = $('#wmBibleModeBooks').checked;
      set({ wmBibleModeBooks: inc });
      if (window.TimotheosSkins && TimotheosSkins.WM && TimotheosSkins.WM.cfg().bibleMode && TimotheosSkins.setBibleMode) {
        TimotheosSkins.setBibleMode(true, undefined, undefined, true, inc);
      }
    };
    if ($('#wmWelcomePrompt')) $('#wmWelcomePrompt').onchange = () => set({ wmWelcomePrompt: $('#wmWelcomePrompt').checked });
    if ($('#wmTbmDevMode')) $('#wmTbmDevMode').onchange = () => set({ wmTbmDevMode: $('#wmTbmDevMode').checked });
    const col = (id, k) => { $(id).oninput = () => { A().colors[k] = $(id).value; set({}); }; };
    col('#colWoj', 'woj'); if ($('#colAdded')) col('#colAdded', 'added'); col('#colVnum', 'vnum'); col('#colStrong', 'strong'); col('#colSel', 'sel');
    if ($('#colModGreek')) col('#colModGreek', 'modGreek');
    if ($('#colModHebrew')) col('#colModHebrew', 'modHebrew');
    if ($('#optAutoModColor')) $('#optAutoModColor').onchange = () => set({ autoModColor: $('#optAutoModColor').checked });
    if ($('#optAutoSaveLayouts')) $('#optAutoSaveLayouts').onchange = () => save({ autoSaveCustomLayouts: $('#optAutoSaveLayouts').checked });
    if ($('#optAddedSameColor')) $('#optAddedSameColor').onchange = () => set({ addedSameColor: $('#optAddedSameColor').checked });
    document.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => { delete A().colors[b.dataset.reset]; set({}); });
    $('#optCapColor').onchange = () => set({ capColor: $('#optCapColor').checked });
    if ($('#uiStyleSel')) $('#uiStyleSel').onchange = () => set({ uiStyle: $('#uiStyleSel').value });
    if ($('#winCtrlBlend')) $('#winCtrlBlend').onchange = () => set({ winCtrlBlend: $('#winCtrlBlend').checked });
    if ($('#uiLang')) {
      $('#uiLang').onchange = () => {
        save({ lang: $('#uiLang').value });
        if (state.settings) state.settings.lang = $('#uiLang').value;
        if (window.TimotheosI18n) TimotheosI18n.apply($('#uiLang').value);
        if (typeof langChanged === 'function') langChanged();   // book names follow the program language
      };
    }
    $('#fontText').onchange = () => set({ fontText: $('#fontText').value });
    $('#fontGreek').onchange = () => set({ fontGreek: $('#fontGreek').value });
    $('#fontHebrew').onchange = () => set({ fontHebrew: $('#fontHebrew').value });
    if ($('#greekSizeDelta')) $('#greekSizeDelta').onchange = () => set({ greekSizeDelta: +$('#greekSizeDelta').value });
    if ($('#hebrewSizeDelta')) $('#hebrewSizeDelta').onchange = () => set({ hebrewSizeDelta: +$('#hebrewSizeDelta').value });
    $('#fontUi').onchange = () => set({ fontUi: $('#fontUi').value });
    $('#fontSize').oninput = () => { save({ fontSize: +$('#fontSize').value }); set({}); };
    $('#lineH').oninput = () => set({ lineH: +$('#lineH').value });
    $('#textWidth').onchange = () => set({ textWidth: +$('#textWidth').value });
    $('#useModFont').onchange = () => set({ useModFont: $('#useModFont').checked }, true);
    $('#uiSize').oninput = () => set({ uiSize: +$('#uiSize').value });
    $('#paneSize').oninput = () => set({ paneSize: +$('#paneSize').value });
    document.querySelectorAll('input[name="vnPos"]').forEach(r => r.onchange = () => set({ vnPos: r.value }, true));
    $('#vnStyle').onchange = () => set({ vnStyle: $('#vnStyle').value });
    $('#vnSize').oninput = () => set({ vnSize: +$('#vnSize').value });
    $('#chapNum').onchange = () => set({ chapNum: $('#chapNum').value }, true);
    if ($('#otqLayout')) $('#otqLayout').onchange = () => set({ otqLayout: $('#otqLayout').value });
    if ($('#otqBold')) $('#otqBold').onchange = () => set({ otqBold: $('#otqBold').checked });
    if ($('#otqItalic')) $('#otqItalic').onchange = () => set({ otqItalic: $('#otqItalic').checked });
    document.querySelectorAll('input[name="tbMode"]').forEach(r => r.onchange = () => set({ tbMode: r.value }));
    $('#density').onchange = () => set({ density: $('#density').value });
    $('#showStatus').onchange = () => set({ showStatus: $('#showStatus').checked });
    if ($('#roundedWindow')) $('#roundedWindow').onchange = () => {
      const on = $('#roundedWindow').checked;
      set({ roundedWindow: on });
      if (window.TimotheosStudy && TimotheosStudy.flash) {
        TimotheosStudy.flash(on ? 'Rounded window corners on (restart Timotheos for transparent outer corners)' : 'Rounded window corners off');
      }
    };
    if ($('#nativeFrame')) $('#nativeFrame').onchange = () => {
      const on = $('#nativeFrame').checked;
      set({ nativeFrame: on });
      if (window.TimotheosStudy && TimotheosStudy.flash) {
        TimotheosStudy.flash(on ? 'Native Linux window decorations enabled (restart Timotheos to apply)' : 'Custom Timotheos window frame restored (restart Timotheos to apply)');
      }
    };
    wireSkinEditor();
    $('#optReset').onclick = async () => {
      const ok = await TimotheosModules.confirmBox('Reset appearance', 'Put the skin, fonts, colours, verse numbers and toolbar back to how Timotheos starts? Your modules, notes and layouts are not touched.');
      if (!ok) return;
      state.settings.appearance = Object.assign({}, DEFAULTS, { colors: {} }); save({ fontSize: 17, theme: 'light' }); store(); apply(); syncForm(); fillFontSelects(); renderChapter();
    };
    $('#saveLayoutBtn').onclick = saveLayoutAs;
    const optDet = $('#optDetachEdges');
    if (optDet) optDet.onchange = () => { if (window.TimotheosDock) TimotheosDock.setDetachMode(optDet.checked); syncDockToggles(); };
    const optSnap = $('#optSnapGrid');
    if (optSnap) optSnap.onchange = () => { if (window.TimotheosDock) TimotheosDock.setSnapGrid(optSnap.checked); save({ snapGrid: optSnap.checked }); syncDockToggles(); };
    const optLayPos = $('#optLayoutStripPos');
    if (optLayPos) optLayPos.onchange = () => setLayoutStripPos(optLayPos.value);
    const optTac = $('#optTreeAutoCollapse');
    if (optTac) optTac.onchange = () => {
      save({ treeAutoCollapse: optTac.checked });
      if (state && state.settings) state.settings.treeAutoCollapse = optTac.checked;
      if (window.TimotheosNav && TimotheosNav.syncTreeAutoCollapse) TimotheosNav.syncTreeAutoCollapse();
    };
    const optNet = $('#optInternetEnabled');
    if (optNet) optNet.onchange = async () => {
      if (optNet.checked) {
        const ok = window.TimotheosNet && TimotheosNet.confirmEnable ? await TimotheosNet.confirmEnable() : true;
        if (!ok) { optNet.checked = false; if (window.TimotheosNet) TimotheosNet.syncUi(); return; }
        if (window.TimotheosNet) await TimotheosNet.setEnabled(true, { prompted: true });
        else save({ internetEnabled: true, internetPrompted: true });
      } else {
        if (window.TimotheosNet) await TimotheosNet.setEnabled(false, { prompted: true });
        else save({ internetEnabled: false, internetPrompted: true });
      }
    };
    const optUpd = $('#optUpdAuto');
    if (optUpd) optUpd.onchange = () => save({ updAuto: optUpd.checked });
    const optAmb = $('#optAmbAuto');
    if (optAmb) optAmb.onchange = () => save({ ambAutoUpdate: optAmb.checked });
    $('#optNav').querySelectorAll('button').forEach(b => b.onclick = () => page(b.dataset.o));
    const close = () => $('#optionsDlg').classList.add('hidden');
    $('#optClose').onclick = close; $('#optDone').onclick = close;
    $('#optionsDlg').addEventListener('mousedown', e => { if (e.target.id === 'optionsDlg') close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#optionsDlg').classList.contains('hidden') && $('#modal').classList.contains('hidden')) close(); });
  }
  function fillFontSelects() {
    const a = A();
    fontOptions($('#fontText'), a.fontText); fontOptions($('#fontGreek'), a.fontGreek); fontOptions($('#fontHebrew'), a.fontHebrew); fontOptions($('#fontUi'), a.fontUi, true);
    $('#fontNote').textContent = installed && installed.length
      ? `The fonts installed on this computer are listed (${installed.length}). Fonts "Included with Timotheos" work on every computer.`
      : 'Timotheos could not list the fonts on this computer, so common fonts are offered; one that is not installed shows as the fallback font. Fonts "Included with Timotheos" always work.';
  }
  function page(o) {
    $('#optNav').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.o === o));
    // "Reset appearance" belongs to the pages about the look: not to Modules, Shortcuts, Internet or Sync
    const rs = $('#optReset'); if (rs) rs.style.visibility = (o === 'mods' || o === 'keys' || o === 'internet' || o === 'sync') ? 'hidden' : '';
    document.querySelectorAll('.optpage').forEach(p => p.classList.toggle('hidden', p.dataset.o !== o));
    if (o === 'speech' && window.TimotheosSpeech) TimotheosSpeech.fillOptions(document.getElementById('ttsOpt'));
  }
  async function open(pg) {
    const fontsP = listFonts();
    syncForm(); syncDockToggles(); fillSkinGrid(); renderSavedLayouts();
    const thumb = lay => TimotheosDock.thumbnailSvg ? TimotheosDock.thumbnailSvg(lay, { width: 72, height: 54 }) : TimotheosIcons.icon('layout', 16);
    $('#layoutPresets').innerHTML = Object.entries(TimotheosDock.PRESETS).map(([id, p]) => {
      const [ttl, sub] = presetParts(p.label);
      return `<button data-preset="${id}" class="presetbtn presetcard">${thumb(p.layout)}<span class="preset-txt"><b>${esc(ttl)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
    }).join('');
    $('#layoutPresets').querySelectorAll('[data-preset]').forEach(b => b.onclick = () => usePresetLayout(b.dataset.preset));
    wireSyncPage(); loadSyncPage();
    if (window.TimotheosBackup && TimotheosBackup.wire) TimotheosBackup.wire();
    page(pg || 'look');
    $('#optionsDlg').classList.remove('hidden');
    fillFontSelects();
    await fontsP; fillFontSelects();
  }

  function refreshAddons() {
    if (pendingFx && SKINS[pendingFx]) { A().skin = pendingFx; pendingFx = null; apply(); syncFormSafe(); }
    else if (A().skin && String(A().skin).startsWith('addon-') && SKINS[A().skin]) apply();
    else if (A().skin && String(A().skin).startsWith('addon-') && !SKINS[A().skin]) { A().skin = state.settings.theme === 'dark' ? 'slate' : 'parchment'; apply(); syncFormSafe(); }
    if ($('#skinGrid') && $('#skinGrid').children.length) fillSkinGrid();
    try { fillFontSelects(); } catch (e) { /* none */ }
    try { syncWatchmakerForm(); } catch (e) { /* none */ }
    try { if (window.TimotheosIcons && TimotheosIcons.fillIcons) TimotheosIcons.fillIcons(); } catch (e) { /* none */ }
  }

  function init() {
    ensure(); apply(); loadMyFx();
    if (window.TimotheosAddons && TimotheosAddons.init) TimotheosAddons.init();
    TimotheosIcons.fillIcons();
    wireForm();
    if ($('#optionsBtn')) $('#optionsBtn').onclick = () => open();
    { const fb = $('#fxImportBtn'); if (fb) { if (window.api && api.fxImport && !document.documentElement.classList.contains('sk')) fb.onclick = () => importMyFx(); else fb.closest('.fxrow').classList.add('hidden'); } }
    const detBtn = $('#detachBtn');
    if (detBtn) detBtn.onclick = () => toggleDetachEdges();
    if ($('#skinBtn')) $('#skinBtn').onclick = e => { e.stopPropagation(); toggleMenu('#skinMenu', fillSkinMenu); };
    if ($('#panelsBtn')) $('#panelsBtn').onclick = e => { e.stopPropagation(); togglePanelsDialog(); };
    document.addEventListener('mousedown', e => { if (!e.target.closest('.menuwrap')) document.querySelectorAll('#skinMenu').forEach(m => m.classList.add('hidden')); });
    const refreshOpenPanelsDlg = () => {
      const m = $('#panelsMenu');
      if (!m || m.classList.contains('hidden') || document.body.classList.contains('dragging')) return;
      fillPanelsMenu();
    };
    window.addEventListener('timotheos:dock-change', () => { refreshOpenPanelsDlg(); broadcastPanelsState(); renderLayoutStrip(); });
    window.addEventListener('resize', () => { const m = $('#panelsMenu'); if (m && !m.classList.contains('hidden')) { clampPanelsDlg(m); refreshOpenPanelsDlg(); } });
    document.documentElement.dataset.platform = /Android/i.test(navigator.userAgent) ? 'android' : (/Linux/i.test(navigator.userAgent) ? 'linux' : (/Mac/i.test(navigator.userAgent) ? 'darwin' : 'win32'));
    if (window.api && api.onWindowState) {
      api.onWindowState(st => {
        if (!st) return;
        document.documentElement.dataset.maximized = (st.maximized || st.fullScreen) ? '1' : '0';
        if (st.nativeFrame != null) document.documentElement.dataset.nativeframe = st.nativeFrame ? '1' : '0';
      });
    }
    syncDockToggles();
    renderLayoutStrip();
  }

  /* ------------------------------------------------------------ Built-in Skin Editor */
  const SE_GROUPS = [
    ['Window & Surfaces', [['bg', 'Window BG'], ['panel', 'Panel BG'], ['card', 'Card / Buttons'], ['line', 'Borders'], ['tool', 'Toolbar BG'], ['tooltext', 'Toolbar Text'], ['icon-color', 'Toolbar Icons'], ['textbg', 'Reading BG']]],
    ['Text & Accents', [['text', 'Main Text'], ['muted', 'Muted Text'], ['heading', 'Headings'], ['accent', 'Accent'], ['accent-soft', 'Soft Accent'], ['sel', 'Selection']]],
    ['Bible & Study Marks', [['woj', 'Words of Jesus'], ['added', 'Added / Italics'], ['strong', "Strong's"], ['morph', 'Morphology'], ['fn', 'Footnotes']]],
    ['Panel Captions', [['cap-bible', 'Bible'], ['cap-lib', 'Library'], ['cap-cmt', 'Commentary'], ['cap-dict', 'Dictionary'], ['cap-search', 'Search'], ['cap-study', 'My Study'], ['captext', 'Caption Text'], ['cap-pat-color', 'Title-Bar Pattern']]],
    ['Scrollbars', [['sb-track', 'Track'], ['sb-thumb', 'Thumb'], ['sb-thumb-hover', 'Thumb Hover'], ['sb-thumb-active', 'Thumb Active']]]
  ];
  let seWired = false;
  let seEditId = null;
  let seDraft = null;
  function toHex6(val, fallback) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(val || '').trim());
    if (m) {
      const h = m[1];
      return '#' + (h.length === 3 ? h[0]+h[0]+h[1]+h[1]+h[2]+h[2] : h).toLowerCase();
    }
    try {
      const probe = document.createElement('i');
      probe.style.color = val || '';
      document.body.appendChild(probe);
      const cs = getComputedStyle(probe).color;
      probe.remove();
      const nums = cs.match(/\d+/g);
      if (nums && nums.length >= 3) {
        return '#' + nums.slice(0, 3).map(n => Math.max(0, Math.min(255, +n)).toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    return fallback || '#808080';
  }
  function captureWmSnapshot(a) {
    return {
      surface: a.wmSurface || 'linen',
      tone: a.wmTone || 'matched',
      key: a.wmKey || 'matched',
      finish: a.wmFinish || 'metal',
      pageSurface: a.wmPageSurface || 'default',
      size: a.wmSize || '1',
      menuSide: a.wmMenuSide || 'left'
    };
  }
  function applyWmSnapshot(a, wm) {
    if (!wm || typeof wm !== 'object') return;
    if (wm.surface) a.wmSurface = wm.surface;
    if (wm.tone) a.wmTone = wm.tone;
    if (wm.key) a.wmKey = wm.key;
    if (wm.finish) a.wmFinish = wm.finish;
    if (wm.pageSurface) a.wmPageSurface = wm.pageSurface;
    if (wm.size) a.wmSize = wm.size;
    if (wm.menuSide) a.wmMenuSide = wm.menuSide;
  }
  function seedPhonePaletteFromLive(a) {
    const W = window.TimotheosSkins && TimotheosSkins.WM;
    const pt = W && a.wmPageTone && a.wmPageTone !== 'default' ? W.PAGE_TONES[a.wmPageTone] : null;
    const pg = !pt && W && a.wmPage && a.wmPage !== 'skin' ? W.PAGES[a.wmPage] : null;
    const src = pt || pg;
    if (!src) return null;
    const dark = !!src.dark;
    const base = Object.assign({}, dark ? SKINS.slate.v : SKINS.parchment.v);
    if (src.bg) { base.textbg = src.bg; base.bg = src.bg; }
    if (src.bg2) { base.panel = src.bg2; base.tool = src.bg2; }
    if (src.card) base.card = src.card;
    if (src.line) base.line = toHex6(src.line, base.line);
    if (src.ink) { base.text = src.ink; base.heading = src.ink; base.tooltext = src.ink; }
    if (src.muted) base.muted = src.muted;
    if (src.acc) base.accent = src.acc;
    return { name: String(src.name || 'Phone').split('·')[0].trim() + ' Custom', dark, v: base };
  }
  function previewDraft() {
    if (!seDraft) return;
    const root = document.documentElement;
    root.dataset.theme = seDraft.dark ? 'dark' : 'light';
    if (seDraft.winCtrlStyle) root.dataset.winctrl = seDraft.winCtrlStyle;
    if (seDraft.winCtrlBlend) root.dataset.winctrlBlend = '1';
    else delete root.dataset.winctrlBlend;
    if (seDraft.capPattern && seDraft.capPattern !== 'none') root.dataset.capPat = seDraft.capPattern;
    else delete root.dataset.capPat;
    root.style.removeProperty('--icon-color');
    root.style.removeProperty('--cap-pat-color');
    for (const [k, v] of Object.entries(seDraft.v)) root.style.setProperty('--' + k, v);
    if (root.classList.contains('sk') && window.TimotheosSkins && TimotheosSkins.previewCustom) {
      TimotheosSkins.previewCustom(seDraft);
    }
  }
  function renderSeFields() {
    const host = $('#seFields');
    if (!host || !seDraft) return;
    const isPhone = document.documentElement.classList.contains('sk');
    const groups = isPhone ? SE_GROUPS.slice(0, 3) : SE_GROUPS;
    host.innerHTML = groups.map(([title, items]) =>
      `<div class="se-group"><div class="se-gtitle">${esc(title)}</div><div class="se-grid">` +
      items.map(([k, lbl]) => {
        const rawVal = k === 'icon-color'
          ? (seDraft.v[k] || seDraft.v.tooltext || seDraft.v.text)
          : k === 'cap-pat-color'
            ? (seDraft.v[k] || A().capPatternColor || seDraft.v.captext || seDraft.v.text)
            : seDraft.v[k];
        const tip = k === 'icon-color'
          ? ' title="Applies to tintable / monochrome icon sets (Default, Phosphor Duotone, Copperplate, Bold Solid Ink, Quill & Scroll, Blueprint)"'
          : k === 'cap-pat-color'
            ? ' title="Permanent tint for the monochrome Panel Title-Bar Pattern (stays across pattern changes until changed or reset)"'
            : '';
        return `<label class="se-item"${tip}><span>${esc(lbl)}</span><input type="color" data-sek="${k}" value="${toHex6(rawVal, '#808080')}"></label>`;
      }).join('') +
      '</div></div>'
    ).join('');
    host.querySelectorAll('input[data-sek]').forEach(inp => {
      inp.oninput = () => {
        seDraft.v[inp.dataset.sek] = inp.value;
        if (inp.dataset.sek === 'cap-pat-color') {
          A().capPatternColor = inp.value;
          store();
          const colIn = $('#optCapPatColor');
          if (colIn) colIn.value = inp.value;
        }
        previewDraft();
      };
    });
  }
  function openSkinEditor() {
    const ed = $('#skinEditor');
    if (!ed) return;
    const a = ensure();
    const isPhone = document.documentElement.classList.contains('sk');
    const curId = isPhone ? (a.phoneSkin || 'screen') : a.skin;
    const src = SKINS[curId] || SKINS.parchment;
    seEditId = curId && curId.startsWith('usr-') ? curId : null;
    if (isPhone && !seEditId) {
      const liveSeed = seedPhonePaletteFromLive(a);
      seDraft = liveSeed
        ? Object.assign(liveSeed, { wm: captureWmSnapshot(a) })
        : { name: 'My Phone Skin', dark: !!(SKINS[curId] ? SKINS[curId].dark : true), v: Object.assign({}, (SKINS[curId] || SKINS.slate).v), wm: captureWmSnapshot(a) };
    } else {
      seDraft = {
        name: seEditId ? src.name : (src.name + ' Custom'),
        dark: !!src.dark,
        v: Object.assign({}, src.v),
        winCtrlStyle: (seEditId && src.winCtrlStyle) || a.winCtrlStyle || 'classic',
        winCtrlBlend: (seEditId && typeof src.winCtrlBlend === 'boolean') ? src.winCtrlBlend : !!a.winCtrlBlend,
        capPattern: (seEditId && src.capPattern) || a.capPattern || 'none',
        wm: isPhone ? captureWmSnapshot(a) : (src.wm ? Object.assign({}, src.wm) : null)
      };
    }
    const sel = $('#seClone');
    if (sel) {
      sel.innerHTML = '<option value="">Copy colours from…</option>' +
        Object.entries(SKINS).filter(([, s]) => !s.fx).map(([id, s]) => `<option value="${esc(id)}">${esc(s.name)}</option>`).join('');
      sel.value = '';
    }
    const cpSel = $('#seCapPattern');
    if (cpSel) {
      cpSel.innerHTML = CAP_PATTERNS.map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join('');
      cpSel.value = seDraft.capPattern || 'none';
    }
    if ($('#seName')) $('#seName').value = seDraft.name;
    if ($('#seDark')) $('#seDark').checked = seDraft.dark;
    if ($('#seWinCtrl')) $('#seWinCtrl').value = seDraft.winCtrlStyle || 'classic';
    if ($('#seWinCtrlBlend')) $('#seWinCtrlBlend').checked = !!seDraft.winCtrlBlend;
    if ($('#seDelete')) $('#seDelete').classList.toggle('hidden', !seEditId);
    renderSeFields();
    ed.classList.remove('hidden');
  }
  function closeSkinEditor(revert) {
    const ed = $('#skinEditor');
    if (ed) ed.classList.add('hidden');
    seDraft = null;
    seEditId = null;
    if (revert) apply();
  }
  function wireSkinEditor() {
    if (seWired) return;
    const btn = $('#skinEditBtn');
    if (!btn) return;
    seWired = true;
    btn.onclick = () => {
      const ed = $('#skinEditor');
      if (ed && !ed.classList.contains('hidden')) closeSkinEditor(true);
      else openSkinEditor();
    };
    if ($('#seClone')) $('#seClone').onchange = () => {
      const id = $('#seClone').value;
      if (!id || !SKINS[id] || !seDraft) return;
      seDraft.v = Object.assign({}, SKINS[id].v);
      seDraft.dark = !!SKINS[id].dark;
      if (SKINS[id].winCtrlStyle) {
        seDraft.winCtrlStyle = SKINS[id].winCtrlStyle;
        if ($('#seWinCtrl')) $('#seWinCtrl').value = seDraft.winCtrlStyle;
      }
      if (typeof SKINS[id].winCtrlBlend === 'boolean') {
        seDraft.winCtrlBlend = SKINS[id].winCtrlBlend;
        if ($('#seWinCtrlBlend')) $('#seWinCtrlBlend').checked = seDraft.winCtrlBlend;
      }
      if (typeof SKINS[id].capPattern === 'string') {
        seDraft.capPattern = SKINS[id].capPattern;
        if ($('#seCapPattern')) $('#seCapPattern').value = seDraft.capPattern;
      }
      if ($('#seDark')) $('#seDark').checked = seDraft.dark;
      renderSeFields();
      previewDraft();
      $('#seClone').value = '';
    };
    if ($('#seDark')) $('#seDark').onchange = () => {
      if (!seDraft) return;
      seDraft.dark = $('#seDark').checked;
      previewDraft();
    };
    if ($('#seWinCtrl')) $('#seWinCtrl').onchange = () => {
      if (!seDraft) return;
      seDraft.winCtrlStyle = $('#seWinCtrl').value;
      previewDraft();
    };
    if ($('#seWinCtrlBlend')) $('#seWinCtrlBlend').onchange = () => {
      if (!seDraft) return;
      seDraft.winCtrlBlend = $('#seWinCtrlBlend').checked;
      previewDraft();
    };
    if ($('#seCapPattern')) $('#seCapPattern').onchange = () => {
      if (!seDraft) return;
      seDraft.capPattern = $('#seCapPattern').value || 'none';
      previewDraft();
    };
    if ($('#seCancel')) $('#seCancel').onclick = () => closeSkinEditor(true);
    if ($('#seSave')) $('#seSave').onclick = () => {
      if (!seDraft) return;
      const a = ensure();
      const isPhone = document.documentElement.classList.contains('sk');
      const name = ($('#seName') && $('#seName').value.trim()) || 'Custom Skin';
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom';
      const id = seEditId || ('usr-' + slug + (a.customSkins['usr-' + slug] ? '-' + Date.now().toString(36).slice(-4) : ''));
      const saved = { name: name.slice(0, 48), dark: !!seDraft.dark, v: Object.assign({}, seDraft.v) };
      if (!isPhone) {
        saved.winCtrlStyle = ($('#seWinCtrl') && $('#seWinCtrl').value) || seDraft.winCtrlStyle || 'classic';
        saved.winCtrlBlend = !!($('#seWinCtrlBlend') ? $('#seWinCtrlBlend').checked : seDraft.winCtrlBlend);
        saved.capPattern = ($('#seCapPattern') && $('#seCapPattern').value) || seDraft.capPattern || 'none';
      }
      if (isPhone) saved.wm = captureWmSnapshot(a);
      else if (seDraft.wm) saved.wm = Object.assign({}, seDraft.wm);
      a.customSkins[id] = saved;
      syncCustomSkins(a);
      closeSkinEditor(false);
      if (isPhone) {
        a.phoneSkin = id;
        a.wmPage = 'skin';
        a.wmPageTone = 'default';
        store(); apply(); fillSkinGrid(); syncWatchmakerForm();
      } else {
        setSkin(id);
        fillSkinGrid();
      }
      if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash(`Saved skin "${name}"`);
    };
    if ($('#seDelete')) $('#seDelete').onclick = async () => {
      if (!seEditId) return;
      const a = ensure();
      const isPhone = document.documentElement.classList.contains('sk');
      const nm = (a.customSkins[seEditId] && a.customSkins[seEditId].name) || 'this custom skin';
      const ok = window.TimotheosModules && TimotheosModules.confirmBox
        ? await TimotheosModules.confirmBox('Delete custom skin', `Delete "${nm}"?`)
        : true;
      if (!ok) return;
      const delId = seEditId;
      delete a.customSkins[delId];
      syncCustomSkins(a);
      closeSkinEditor(false);
      if (isPhone) {
        if (a.phoneSkin === delId) a.phoneSkin = 'screen';
        store(); apply(); fillSkinGrid(); syncWatchmakerForm();
      } else {
        setSkin(a.skin === delId ? 'parchment' : a.skin);
        fillSkinGrid();
      }
    };
    if ($('#seExport')) $('#seExport').onclick = () => {
      if (!seDraft) return;
      const a = ensure();
      const name = ($('#seName') && $('#seName').value.trim()) || 'Custom Skin';
      const obj = { format: 'timotheos-skin-v1', name, dark: !!seDraft.dark, v: seDraft.v };
      if (!document.documentElement.classList.contains('sk')) {
        obj.winCtrlStyle = ($('#seWinCtrl') && $('#seWinCtrl').value) || seDraft.winCtrlStyle || 'classic';
        obj.winCtrlBlend = !!($('#seWinCtrlBlend') ? $('#seWinCtrlBlend').checked : seDraft.winCtrlBlend);
        obj.capPattern = ($('#seCapPattern') && $('#seCapPattern').value) || seDraft.capPattern || 'none';
      }
      if (document.documentElement.classList.contains('sk')) obj.wm = captureWmSnapshot(a);
      else if (seDraft.wm) obj.wm = seDraft.wm;
      const payload = JSON.stringify(obj, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const aEl = document.createElement('a');
      aEl.href = url;
      aEl.download = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.timotheos-skin.json';
      document.body.appendChild(aEl);
      aEl.click();
      aEl.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    if ($('#skinImportBtn') && $('#skinImportFile')) {
      $('#skinImportBtn').onclick = () => $('#skinImportFile').click();
      $('#skinImportFile').onchange = async () => {
        const f = $('#skinImportFile').files && $('#skinImportFile').files[0];
        $('#skinImportFile').value = '';
        if (!f) return;
        try {
          const obj = JSON.parse(await f.text());
          if (!obj || typeof obj !== 'object' || !obj.v || typeof obj.v !== 'object') throw new Error('Invalid skin JSON.');
          const a = ensure();
          const isPhone = document.documentElement.classList.contains('sk');
          const name = String(obj.name || f.name.replace(/(\.timotheos-skin)?\.json$/i, '') || 'Imported Skin').slice(0, 48);
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'imported';
          const id = 'usr-' + slug + (a.customSkins['usr-' + slug] ? '-' + Date.now().toString(36).slice(-4) : '');
          const base = obj.dark ? SKINS.slate.v : SKINS.parchment.v;
          const cleanV = Object.assign({}, base);
          for (const k of [...Object.keys(base), 'icon-color', 'cap-pat-color']) {
            if (typeof obj.v[k] === 'string' && obj.v[k].trim()) cleanV[k] = obj.v[k].trim();
          }
          const saved = { name, dark: !!obj.dark, v: cleanV };
          if (typeof obj.winCtrlStyle === 'string' && obj.winCtrlStyle) saved.winCtrlStyle = obj.winCtrlStyle;
          if (typeof obj.winCtrlBlend === 'boolean') saved.winCtrlBlend = obj.winCtrlBlend;
          if (typeof obj.capPattern === 'string' && obj.capPattern) saved.capPattern = obj.capPattern;
          if (obj.wm && typeof obj.wm === 'object') saved.wm = Object.assign({}, obj.wm);
          a.customSkins[id] = saved;
          syncCustomSkins(a);
          if (isPhone) {
            a.phoneSkin = id;
            a.wmPage = 'skin';
            a.wmPageTone = 'default';
            if (saved.wm) applyWmSnapshot(a, saved.wm);
            store(); apply(); fillSkinGrid(); syncWatchmakerForm();
          } else {
            setSkin(id);
            fillSkinGrid();
          }
          if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash(`Imported skin "${name}"`);
        } catch (err) {
          if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash('Could not import skin JSON: ' + ((err && err.message) || err));
        }
      };
    }
  }

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function stepUiSize(d) {
    const a = ensure();
    const next = Math.round(Math.max(11, Math.min(22, (+a.uiSize || 13) + d * 0.5)) * 2) / 2;
    set({ uiSize: next });
    if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash(`Menus & panels size ${next} px`);
  }

  
  /* ------------------------------------------------------------ Multi-device PC Config Sync UI */
  let syncWired = false;
  let autoPushTimer = null;
  function applyPulledSettings(nextSettings) {
    if (!nextSettings || typeof nextSettings !== 'object') return;
    Object.assign(state.settings, nextSettings);
    apply();
    if (window.TimotheosDock && nextSettings.dock) TimotheosDock.setLayout(nextSettings.dock);
    renderSavedLayouts();
    if (typeof window.refreshPaneNames === 'function') window.refreshPaneNames();
    if (typeof window.refreshPaneLooks === 'function') window.refreshPaneLooks();
    if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash('Synced layouts & settings from cloud');
  }
  async function loadSyncPage() {
    if (!window.api || !api.syncStatus) return;
    const st = await api.syncStatus();
    const cfg = st.cfg || {};
    const en = $('#syncEnabled'), au = $('#syncAuto'), pr = $('#syncProvider'), mo = $('#syncMode');
    const fl = $('#syncFolder'), cid = $('#syncClientId'), csec = $('#syncClientSecret');
    if (en) en.checked = !!cfg.enabled;
    if (au) au.checked = cfg.autoSync !== false;
    if (pr) pr.value = cfg.provider || 'gdrive';
    if (mo) mo.value = cfg.mode || 'folder';
    if (fl) fl.value = cfg.folder || '';
    const p = pr ? pr.value : 'gdrive';
    if (cid) cid.value = (cfg.clientIds && cfg.clientIds[p]) || '';
    if (csec) csec.value = (cfg.clientSecrets && cfg.clientSecrets[p]) || '';
    const isAcc = (mo && mo.value === 'account');
    const fb = $('#syncFolderBox'), ab = $('#syncAccountBox'), sr = $('#syncSecretRow');
    if (fb) fb.classList.toggle('hidden', isAcc);
    if (ab) ab.classList.toggle('hidden', !isAcc);
    if (sr) sr.classList.toggle('hidden', p !== 'gdrive');
    const signed = !!(st.signedIn && st.signedIn[p]);
    const as = $('#syncAuthState'), so = $('#syncSignOutBtn');
    if (as) as.textContent = signed ? 'Signed in' : 'Not signed in';
    if (so) so.classList.toggle('hidden', !signed);
    const det = st.detected || {};
    const dr = $('#syncDetectedRow');
    if (dr) {
      const btns = [['gdrive', 'Use detected Google Drive'], ['dropbox', 'Use detected Dropbox'], ['onedrive', 'Use detected OneDrive']]
        .filter(([k]) => !!det[k])
        .map(([k, lbl]) => `<button type="button" data-det-p="${k}" data-det-dir="${esc(det[k])}">${lbl}</button>`).join('');
      dr.innerHTML = btns ? `<span class="olbl">Detected</span>${btns}` : '';
      dr.querySelectorAll('[data-det-dir]').forEach(b => b.onclick = async () => {
        if (pr) pr.value = b.dataset.detP;
        if (fl) fl.value = b.dataset.detDir;
        if (en) en.checked = true;
        await api.syncSaveConfig({ enabled: true, provider: b.dataset.detP, mode: 'folder', folder: b.dataset.detDir });
        loadSyncPage();
      });
    }
    const msg = $('#syncStatusMsg');
    if (msg) {
      msg.textContent = cfg.lastSyncAt
        ? `Last synced: ${new Date(cfg.lastSyncAt).toLocaleString()} (${cfg.lastAction || 'ok'}${cfg.lastDevice ? ' · ' + cfg.lastDevice : ''})`
        : 'Not synced yet.';
    }
  }
  function wireSyncPage() {
    if (syncWired || !$('#syncProvider') || !window.api || !api.syncStatus) return;
    syncWired = true;
    const persist = async () => {
      const p = $('#syncProvider').value;
      const st = await api.syncStatus();
      const cids = Object.assign({}, (st.cfg && st.cfg.clientIds) || {}, { [p]: ($('#syncClientId').value || '').trim() });
      const csecs = Object.assign({}, (st.cfg && st.cfg.clientSecrets) || {});
      if (p === 'gdrive') csecs.gdrive = ($('#syncClientSecret').value || '').trim();
      await api.syncSaveConfig({
        enabled: $('#syncEnabled').checked,
        autoSync: $('#syncAuto').checked,
        provider: p,
        mode: $('#syncMode').value,
        folder: ($('#syncFolder').value || '').trim(),
        clientIds: cids,
        clientSecrets: csecs,
      });
      loadSyncPage();
    };
    ['#syncEnabled', '#syncAuto', '#syncMode'].forEach(sel => { const el = $(sel); if (el) el.onchange = persist; });
    $('#syncProvider').onchange = async () => {
      await api.syncSaveConfig({ provider: $('#syncProvider').value });
      loadSyncPage();
    };
    ['#syncClientId', '#syncClientSecret'].forEach(sel => { const el = $(sel); if (el) el.onchange = persist; });
    $('#syncChooseFolderBtn').onclick = async () => {
      const f = await api.syncChooseFolder();
      if (!f) return;
      $('#syncFolder').value = f;
      $('#syncEnabled').checked = true;
      await persist();
    };
    $('#syncSignInBtn').onclick = async () => {
      if (window.TimotheosNet && !TimotheosNet.isAllowed(state.settings)) {
        if (!(await TimotheosNet.requireOnline('PC Cloud Sync'))) return;
      }
      const msg = $('#syncStatusMsg');
      try {
        await persist();
        if (msg) msg.textContent = 'Opening browser for sign-in…';
        await api.syncOAuthSignIn($('#syncProvider').value, $('#syncClientId').value.trim(), $('#syncClientSecret').value.trim());
        if (msg) msg.textContent = 'Signed in successfully! Click Sync now to sync your config.';
        loadSyncPage();
      } catch (e) { if (msg) msg.textContent = 'Sign-in error: ' + e.message; }
    };
    $('#syncSignOutBtn').onclick = async () => {
      await api.syncSignOut($('#syncProvider').value);
      loadSyncPage();
    };
    const run = async dir => {
      if (window.TimotheosNet && !TimotheosNet.isAllowed(state.settings)) {
        if (!(await TimotheosNet.requireOnline('PC Cloud Sync'))) return;
      }
      const msg = $('#syncStatusMsg');
      if (msg) msg.textContent = 'Syncing…';
      try {
        await persist();
        const r = await api.syncRun(dir);
        if (r && r.action === 'pulled' && r.settings) applyPulledSettings(r.settings);
        if (msg) msg.textContent = r.action === 'pushed' ? 'Pushed this PC’s layouts & settings to cloud.' : r.action === 'pulled' ? 'Pulled latest layouts & settings from cloud.' : 'Already up to date.';
        loadSyncPage();
      } catch (e) { if (msg) msg.textContent = 'Sync failed: ' + e.message; }
    };
    $('#syncNowBtn').onclick = () => run('auto');
    $('#syncPushBtn').onclick = () => run('push');
    $('#syncPullBtn').onclick = () => run('pull');
  }
  async function startupAutoSync() {
    if (window.TimotheosNet && !TimotheosNet.isAllowed(typeof state !== 'undefined' ? state.settings : null)) return;
    if (document.documentElement.classList.contains('mobile') || !window.api || !api.syncStatus) return;
    try {
      const st = await api.syncStatus();
      if (!st || !st.cfg || !st.cfg.enabled || st.cfg.autoSync === false) return;
      const r = await api.syncRun('auto');
      if (r && r.action === 'pulled' && r.settings) applyPulledSettings(r.settings);
    } catch (e) { /* quiet startup sync */ }
  }
  function scheduleAutoSyncPush() {
    if (window.TimotheosNet && !TimotheosNet.isAllowed(typeof state !== 'undefined' ? state.settings : null)) return;
    if (document.documentElement.classList.contains('mobile') || !window.api || !api.syncStatus) return;
    clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(async () => {
      try {
        const st = await api.syncStatus();
        if (!st || !st.cfg || !st.cfg.enabled || st.cfg.autoSync === false) return;
        await api.syncRun('auto');
      } catch (e) { /* quiet background sync */ }
    }, 4000);
  }

  
  /* undo / redo of layout changes live only in the Layout & Panels window (here, or popped out) */
  let panelsPopped = false;
  function shortcutOf(k) { try { return (shortcuts()[k] || '').trim(); } catch (e) { return ''; } }
  function layoutWindowOpen() { const m = $('#panelsMenu'); return panelsPopped || !!(m && !m.classList.contains('hidden')); }
  function syncLayoutHistory() {
    const u = !!(window.TimotheosDock && TimotheosDock.canUndo && TimotheosDock.canUndo()), r = !!(window.TimotheosDock && TimotheosDock.canRedo && TimotheosDock.canRedo());
    const a = document.querySelector('#panelsMenu [data-hist="undo"]'), b = document.querySelector('#panelsMenu [data-hist="redo"]');
    if (a) a.disabled = !u; if (b) b.disabled = !r;
    if (panelsPopped) broadcastPanelsState();
  }
  /* Cross-window BroadcastChannel bridge for popped-out multi-monitor Panels & Layouts window */
  const panelsCh = typeof BroadcastChannel === 'function' ? new BroadcastChannel('timotheos-panels') : null;
  function broadcastPanelsState() {
    if (!panelsCh || !window.TimotheosDock) return;
    const kinds = [{ id: 'newbv', title: 'Bible View' }, ...TimotheosDock.panels().filter(p => !TimotheosDock.isBible(p.id)).map(p => ({ id: p.id, title: window.TimotheosI18n && TimotheosI18n.t ? TimotheosI18n.t(p.baseTitle || p.title) : (p.baseTitle || p.title) }))];
    const spaces = TimotheosDock.findAvailableSpaces ? TimotheosDock.findAvailableSpaces().length : 0;
    const presets = Object.entries(TimotheosDock.PRESETS).map(([id, p]) => ({ id, title: presetParts(p.label)[0] }));
    panelsCh.postMessage({ type: 'state', state: { spaces, kinds, presets, detach: TimotheosDock.getDetachMode(), canUndo: !!(TimotheosDock.canUndo && TimotheosDock.canUndo()), canRedo: !!(TimotheosDock.canRedo && TimotheosDock.canRedo()) } });
  }
  if (panelsCh) {
    panelsCh.onmessage = async e => {
      const msg = e.data || {};
      if (msg.type === 'hello') { panelsPopped = true; return broadcastPanelsState(); }
      if (msg.type === 'bye') { panelsPopped = false; setTimeout(() => { if (!layoutWindowOpen()) editLayoutOff(); }, 400); return; }
      if (msg.type === 'dockBack') { openPanelsDialog(); return; }
      if (msg.type === 'preset') { TimotheosDock.applyPreset(msg.id); broadcastPanelsState(); return; }
      if (msg.type === 'cmd') {
        if (msg.cmd === 'detach') { TimotheosDock.toggleDetachMode(); syncDockToggles(); }
        else if (msg.cmd === 'clearAll') TimotheosDock.clearAll();
        else if (msg.cmd === 'reset') window.runCommand('resetLayout');
        else if (msg.cmd === 'save') saveLayoutAs();
        else if (msg.cmd === 'undo') await TimotheosDock.undo();
        else if (msg.cmd === 'redo') await TimotheosDock.redo();
        broadcastPanelsState();
        return;
      }
      if (msg.type === 'place') {
        const sps = TimotheosDock.findAvailableSpaces ? TimotheosDock.findAvailableSpaces() : [];
        if (!sps.length) return broadcastPanelsState();
        if (msg.id === 'newbv') {
          const bid = (state.settings.views[state.active] || {}).bible || (state.modules.bibles[0] && state.modules.bibles[0].id);
          if (bid) await window.addView(bid, sps[0]);
        } else if (msg.id === 'newbm') {
          if (window.TimotheosNewBookModIn) await window.TimotheosNewBookModIn(sps[0]);
        } else {
          TimotheosDock.placeInSpace(msg.id, sps[0], { onlyIfHidden: true });
        }
        broadcastPanelsState();
      }
    };
  }
  function toggleDetachEdges() {
    if (!window.TimotheosDock) return false;
    const on = TimotheosDock.toggleDetachMode();
    syncDockToggles();
    if (window.TimotheosStudy && TimotheosStudy.flash) TimotheosStudy.flash(on ? 'Edit Layout ON — drag any panel edge inward to open space' : 'Edit Layout OFF');
    return on;
  }
  function openPanelsDialog() {
    const m = $('#panelsMenu');
    if (m && m.classList.contains('hidden')) togglePanelsDialog();
    else if (m) fillPanelsMenu();
  }

  window.TimotheosOptions = { layoutWindowOpen, syncLayoutHistory, setLayoutStripPos, renderLayoutStrip, init, apply, syncForm: syncFormSafe, importMyFx, loadMyFx, refreshAddons, open, openPanelsDialog, togglePanelsDialog, toggleDetachEdges, stepUiSize, syncDockToggles, startupAutoSync, scheduleAutoSyncPush, SKINS, DEFAULTS, DEFAULT_SHORTCUTS, shortcuts, setSkin, appearance: () => A(), fonts: () => { const af = (window.TimotheosAddons && TimotheosAddons.fonts) ? TimotheosAddons.fonts() : []; return [...new Set([...af, ...BUNDLED, ...COMMON, ...(installed || [])])].filter(f => af.includes(f) || BUNDLED.includes(f) || hasFont(f)); } };
})();
