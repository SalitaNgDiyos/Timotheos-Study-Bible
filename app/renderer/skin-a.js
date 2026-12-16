/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* Screen A · Quiet Reader: only the text and one floating capsule. A tap shows Back · Forward · Search · More; a swipe turns the
 * chapter; the capsule opens Book → Chapter → Verse; hold a verse for its tools; tap a word for its dictionary entry;
 * More holds everything else; reading aloud turns the capsule into a player. */
/* global PUI, state, views, go, step, save, runCommand, TimotheosSpeech, TimotheosStudy, TimotheosPhone, TimotheosSkins */
(function () {
  const P = () => window.PUI; let ac = null, hideT = 0, els = [], pillObs = null, hintT = 0;
  const root = document.documentElement;
  const HINT_KEY = 'tw.wmPillHintSeen';
  function el(cls, html) { const d = document.createElement('div'); d.className = cls + ' skel'; d.innerHTML = html; document.body.appendChild(d); els.push(d); return d; }
  const ib = (a, i, t, cls = '') => `<button type="button" class="pib ${cls}" data-a="${a}" aria-label="${t}" title="${t}">${P().ic(i, 22)}</button>`;

  function wmCfgSafe() { return (window.TimotheosSkins && TimotheosSkins.WM && TimotheosSkins.WM.cfg) ? TimotheosSkins.WM.cfg() : { pillMovable: true, pillTilt: '0' }; }
  function topInset() { return parseFloat(getComputedStyle(root).getPropertyValue('--safe-t')) || 0; }
  function bottomInset() {
    const cs = getComputedStyle(root);
    const navH = root.classList.contains('tw-edge') ? (parseFloat(cs.getPropertyValue('--nav-h')) || 0) : 0;
    const safeB = parseFloat(cs.getPropertyValue('--safe-b')) || 0;
    return Math.max(navH, safeB);
  }
  function clampCenter(cx, cy, w, h, tilted) {
    const vw = tilted ? h : w, vh = tilted ? w : h;
    const padX = 6, minY = topInset() + 6, maxY = innerHeight - bottomInset() - 8;
    const minCx = padX + vw / 2, maxCx = innerWidth - padX - vw / 2;
    const minCy = minY + vh / 2, maxCy = maxY - vh / 2;
    return {
      cx: minCx > maxCx ? innerWidth / 2 : Math.max(minCx, Math.min(maxCx, cx)),
      cy: minCy > maxCy ? (minY + maxY) / 2 : Math.max(minCy, Math.min(maxCy, cy))
    };
  }
  function placePill() {
    const lab = document.querySelector('.a-chrome .lab'); if (!lab) return;
    const cfg = wmCfgSafe(), tilt = cfg.pillTilt || '0', tilted = tilt !== '0';
    const p = typeof state !== 'undefined' && state && state.settings ? state.settings.wmPillPos : null;
    lab.classList.toggle('wm-tilted', tilted);
    if ((!p || !isFinite(p.x) || !isFinite(p.y)) && !tilted) {
      lab.classList.remove('placed'); lab.style.left = lab.style.top = '';
      return;
    }
    lab.classList.add('placed');
    const w = lab.offsetWidth || 160, h = lab.offsetHeight || 28;
    const tx = (p && isFinite(p.x)) ? p.x * innerWidth : (tilt === '-90' ? 0 : innerWidth);
    const ty = (p && isFinite(p.y)) ? p.y * innerHeight : Math.max(topInset() + 80, innerHeight * 0.35);
    const c = clampCenter(tx, ty, w, h, tilted);
    lab.style.left = (c.cx - w / 2) + 'px';
    lab.style.top = (c.cy - h / 2) + 'px';
  }
  function hasSeenHint() {
    if (typeof state !== 'undefined' && state && state.settings && state.settings.wmPillHintSeen) return true;
    try { return localStorage.getItem(HINT_KEY) === '1'; } catch (e) { return false; }
  }
  function markHintSeen() {
    try { localStorage.setItem(HINT_KEY, '1'); } catch (e) { /* */ }
    if (typeof save === 'function') save({ wmPillHintSeen: true });
    const h = document.getElementById('wmPillHint'); if (h) h.remove();
  }
  function showHintIfNeeded(tries = 0) {
    clearTimeout(hintT);
    if (!ac || hasSeenHint() || !wmCfgSafe().pillMovable) return;
    if (document.getElementById('wmPillHint')) return;
    const busy = document.getElementById('skPick') || document.getElementById('pWelcome')
      || root.classList.contains('pg-open') || root.classList.contains('sk-dlg')
      || (document.getElementById('modal') && !document.getElementById('modal').classList.contains('hidden'));
    if (busy) {
      if (tries < 40) hintT = setTimeout(() => showHintIfNeeded(tries + 1), 1000);
      return;
    }
    const lab = document.querySelector('.a-chrome .lab'); if (!lab) return;
    const r = lab.getBoundingClientRect();
    if (!r.width || !r.height) { if (tries < 10) hintT = setTimeout(() => showHintIfNeeded(tries + 1), 500); return; }
    const tip = document.createElement('div');
    tip.id = 'wmPillHint';
    tip.setAttribute('role', 'status');
    tip.innerHTML = `<div class="wmh-arr" aria-hidden="true"></div><div class="wmh-title">Moveable verse pill</div><p>Press and hold the verse/Bible pill, then drag it anywhere on screen. You can also tilt it 90° left or right in <b>Options → Skin &amp; colours</b>.</p><button type="button" class="wmh-ok">Got it</button>`;
    document.body.appendChild(tip);
    const tw = tip.offsetWidth || 270, th = tip.offsetHeight || 110;
    const cx = r.left + r.width / 2;
    const left = Math.max(12, Math.min(innerWidth - tw - 12, cx - tw / 2));
    const maxBottom = innerHeight - bottomInset() - 12;
    const belowTop = r.bottom + 10;
    const top = (belowTop + th <= maxBottom) ? belowTop : Math.max(topInset() + 12, r.top - th - 10);
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
    const arr = tip.querySelector('.wmh-arr');
    if (arr) {
      arr.style.left = Math.max(18, Math.min(tw - 18, cx - left)) + 'px';
      if (top < r.top) tip.classList.add('wmh-above');
    }
    tip.addEventListener('click', () => markHintSeen());
  }
  function wirePillDrag(lab, sig) {
    let hold = 0, on = false, dx = 0, dy = 0, x0 = 0, y0 = 0;
    const lift = () => {
      if (!wmCfgSafe().pillMovable) return;
      on = true;
      markHintSeen();
      const r = lab.getBoundingClientRect();
      const cx0 = r.left + r.width / 2, cy0 = r.top + r.height / 2;
      dx = x0 - cx0; dy = y0 - cy0;
      const w = lab.offsetWidth || r.width, h = lab.offsetHeight || r.height;
      lab.classList.add('placed', 'dragging');
      lab.style.left = (cx0 - w / 2) + 'px';
      lab.style.top = (cy0 - h / 2) + 'px';
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* */ }
    };
    const start = (x, y) => {
      if (!wmCfgSafe().pillMovable) return;
      x0 = x; y0 = y; clearTimeout(hold); hold = setTimeout(lift, 350);
    };
    const move = (x, y) => {
      if (!on) { if (Math.hypot(x - x0, y - y0) > 12) clearTimeout(hold); return false; }
      const tilted = (wmCfgSafe().pillTilt || '0') !== '0';
      const w = lab.offsetWidth || 160, h = lab.offsetHeight || 28;
      const c = clampCenter(x - dx, y - dy, w, h, tilted);
      lab.style.left = (c.cx - w / 2) + 'px';
      lab.style.top = (c.cy - h / 2) + 'px';
      return true;
    };
    const end = () => {
      clearTimeout(hold); if (!on) return; on = false;
      lab.classList.remove('dragging');
      lab._dragged = true; setTimeout(() => { lab._dragged = false; }, 400);
      const r = lab.getBoundingClientRect();
      const pos = { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight };
      if (typeof save === 'function') save({ wmPillPos: pos });
      else if (typeof state !== 'undefined' && state && state.settings) state.settings.wmPillPos = pos;
      placePill();
    };
    lab.addEventListener('touchstart', e => { if (e.touches.length !== 1) return; start(e.touches[0].clientX, e.touches[0].clientY); }, Object.assign({ passive: true }, sig));
    lab.addEventListener('touchmove', e => { const t = e.touches[0]; if (t && move(t.clientX, t.clientY)) e.preventDefault(); }, Object.assign({ passive: false }, sig));
    lab.addEventListener('touchend', e => { if (on) { e.preventDefault(); end(); return; } clearTimeout(hold); }, Object.assign({ passive: false }, sig));
    lab.addEventListener('touchcancel', end, sig);
    lab.addEventListener('mousedown', e => {
      if (e.button !== 0) return; start(e.clientX, e.clientY);
      const mm = ev => move(ev.clientX, ev.clientY), mu = () => { document.removeEventListener('mousemove', mm); document.removeEventListener('mouseup', mu); end(); };
      document.addEventListener('mousemove', mm); document.addEventListener('mouseup', mu);
    }, sig);
    lab.addEventListener('contextmenu', e => { if (wmCfgSafe().pillMovable) e.preventDefault(); }, sig);
  }

  function showChrome(on, auto = true) {
    root.classList.toggle('a-show', on); clearTimeout(hideT);
    if (on && auto) hideT = setTimeout(() => { root.classList.remove('a-show'); P().fitLabels(); }, 5000);
    P().fitLabels();
  }
  // populate the top strip's Book Chapter + Bible Name label (with DOM fallbacks if state.nav is still loading)
  function updateLabel() {
    const p = P(); if (!p) return;
    const ti = p.par.top();
    const k = p.bookOf(state.ref.b);
    const cl = typeof chapLabel === 'function' ? chapLabel(state.ref.b, state.ref.c) : state.ref.c;
    const ttl = document.querySelector(`#workbench .bv[data-i="${ti}"] .bvtext .sk-ttl`) || document.querySelector('#workbench .bv .bvtext .sk-ttl');
    const ttlSpan = ttl && ttl.querySelector('span');
    const ttlSmall = ttl && ttl.querySelector('small');
    const lt = document.querySelector('.a-chrome .lab span');
    const lb = p.par.label(ti) || (k ? `${k.name} ${cl}` : '') || (ttlSpan ? ttlSpan.textContent.trim() : '');
    if (lt && lb && lt.textContent !== lb) lt.textContent = lb;
    const ae = document.querySelector('.a-chrome .lab em');
    const an = (p.par.shortAbbr ? p.par.shortAbbr(ti) : '') || (ttlSmall && ttlSmall.dataset.ab) || p.bibleAbbr() || '';
    if (ae && ae.textContent !== an) ae.textContent = an;
  }
  // the big chapter title has scrolled under the strip: the strip shows the place in one line
  function compact() {
    updateLabel();
    let on = false;
    if (!root.classList.contains('psplitting')) {
      const ti = P().par.top();
      const tx = document.querySelector(`#workbench .bv[data-i="${ti}"] .bvtext`) || document.querySelector('#workbench .bv .bvtext');
      const t = (tx && tx.querySelector('.sk-ttl')) || document.querySelector('#workbench .bv .bvtext .sk-ttl'), ch = document.querySelector('.a-chrome');
      if (t && ch) { const r = t.getBoundingClientRect(); on = r.height > 0 && r.bottom < ch.getBoundingClientRect().bottom + 2; }
      else if (tx) { on = tx.scrollTop > 40; }
    }
    root.classList.toggle('a-compact', on); P().fitLabels();
  }
  function refresh() {
    const p = P();
    updateLabel();
    placePill();
    compact();
    const k = p.bookOf(state.ref.b); if (!k) return;
    const tts = p.ttsInfo(); const caps = document.querySelector('.a-caps'); if (!caps) return;
    caps.classList.toggle('playing', !!tts.busy);
    const ref = caps.querySelector('.ref'); ref.textContent = tts.busy ? (tts.label || p.rn(state.ref)) : p.rn(state.ref).replace(/^(\S+(?: \S+)??) (\d+):(\d+)$/, (m) => m);
    const pz = caps.querySelector('[data-a="pause"]'); if (pz) pz.innerHTML = p.ic(tts.paused ? 'play' : 'pause', 22);
    const pr = caps.querySelector('.prog i'); if (pr) pr.style.transform = `scaleX(${p.ttsProgress()})`;
    const gb = document.getElementById('gBack'), gf = document.getElementById('gFwd');
    const b = document.querySelector('.a-chrome [data-a="back"]'), f = document.querySelector('.a-chrome [data-a="fwd"]');
    if (b) b.disabled = !gb || gb.disabled; if (f) f.disabled = !gf || gf.disabled;
  }

  const TILES = [['library', 'Library', 'Books, dictionaries', () => P().library()], ['search', 'Bible search', 'Words, phrases, G/H', () => P().search()], ['lexicon', 'Book search', 'Every library book', () => P().search({ mode: 'books' })],
    ['commentary', 'Commentary', 'Single or all', () => P().commentarySheet({ ...state.ref })], ['study', 'My Study', 'Notes, lists, marks', () => P().studyPage()], ['compare', 'Parallel Bibles', 'Up to 8 Bibles, verse by verse', () => P().fullPanel('par')],
    ['copy', 'Copy verses', 'Ranges & formats', () => TimotheosStudy.copyDialog()], ['calendar', 'Daily readings', 'Plans, devotionals', () => P().studySection('plans')], ['speaker', 'Read aloud', 'Voices, repeat', () => readNow()],
    ['import', 'Modules', 'Import, uninstall', () => P().modulesSheet()], ['tune', 'Options', 'Skins, fonts, layout', () => runCommand('options')], ['guide', 'Help', 'Guide, about', () => P().helpSheet()]];
  const PILLS = [['text', 'Reading view', () => P().readingSheet()], ['book', 'Quiet Time Mode', () => window.TimotheosSkins && TimotheosSkins.toggleBibleMode()], ['eye', 'Present to TV', () => window.TimotheosTv && TimotheosTv.openModal()], ['gear', 'Read aloud settings', () => P().readAloudPage()], ['print', 'Print', () => runCommand('print')],
    ['layers', 'Layouts', () => layouts()], ['bookmark', 'Bookmarks', () => P().studySection('marks')], ['highlight', 'Highlights', () => P().highlightsPage()], ['note', 'My notes', () => P().studySection('notes')],
    ['import', 'Export topics', () => runCommand('exportTopics')], ['print', 'Print library topic', () => runCommand('printTopic')], ['plus', 'New user module', () => runCommand('newUserMod')],
    ['info', 'About', () => runCommand('about')], ['guide', 'Start the tour', () => runCommand('tour')], ['grid', 'Change screen', () => window.TimotheosSkins.picker(true)]];
  function layouts() { const s = P().sheet(`<div class="rows"><button type="button" class="prr" data-x="pset">${P().ic('compare', 20)}<span>Parallel Bibles</span><small>Up to 8 Bibles, verse by verse</small></button><button type="button" class="prr nophone" data-x="reset">${P().ic('layout', 20)}<span>Reset panel layout</span></button><button type="button" class="prr" data-x="screen">${P().ic('grid', 20)}<span>Change screen</span><small>Quiet Reader · Clear Tabs · Study Desk</small></button></div>`, { title: 'Layouts' });
    s.onclick = e => { const x = e.target.closest('[data-x]'); if (!x) return; P().closeSheet(); if (x.dataset.x === 'pset') P().fullPanel('par'); if (x.dataset.x === 'reset') runCommand('resetLayout'); if (x.dataset.x === 'screen') window.TimotheosSkins.picker(true); }; }
  function more() {
    const p = P();
    const s = p.sheet(`<label class="pfield">${p.ic('search', 19)}<input type="search" class="mq" placeholder="Search verses, books, commands…" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
      <div class="ptiles">${TILES.map(([i, l, d], k) => `<button type="button" class="ptile" data-t="${k}">${p.ic(i, 24)}<div>${l}<small>${d}</small></div></button>`).join('')}</div>
      <div class="grp">More tools</div><div class="pills">${PILLS.map(([i, l], k) => `<button type="button" class="pill${/^Print/.test(l) ? ' nophone' : ''}" data-p="${k}">${p.ic(i, 16)} ${l}</button>`).join('')}</div>${p.exitButton()}`, { cls: 'more tall', height: '92vh' });
    const q = s.querySelector('.mq');
    q.oninput = () => { const t = q.value.trim().toLowerCase(); s.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('hide', !!t && !b.textContent.toLowerCase().includes(t))); s.querySelectorAll('[data-p]').forEach(b => { b.style.display = !t || b.textContent.toLowerCase().includes(t) ? '' : 'none'; }); };
    q.onkeydown = async e => { if (e.key !== 'Enter') return; e.preventDefault(); const t = q.value.trim(); if (!t) return; const r = await window.api.parseRef(t).catch(() => null); p.closeSheet(); if (r && r.b) go({ b: r.b, c: r.c || 1, v: r.v || 1 }); else p.search({ q: t }); };
    s.addEventListener('click', e => {
      const t = e.target.closest('[data-t]'); if (t) { p.closeSheet(); setTimeout(TILES[+t.dataset.t][3], 120); return; }
      const pl = e.target.closest('[data-p]'); if (pl) { p.closeSheet(); setTimeout(PILLS[+pl.dataset.p][2], 120); }
    });
  }
  function readNow() {
    const S = TimotheosSpeech; if (S.isSpeaking()) { S.stop(); return; }
    if (P().readHere) return P().readHere();   // the page on top (a book topic, Commentary…), else the Bible
    S.speakView(state.active, null);
  }
  function onTap(x, w, e) {
    const p = P();
    if (document.getElementById('pWordPop')) { p.wordPopClose(); return; }
    showChrome(!root.classList.contains('a-show'));
  }
  function onHold(x, w) { showChrome(false); P().verseSheet(x, w); }

  function mount() {
    ac = new AbortController(); const sig = { signal: ac.signal }; const p = P();
    const menuSvg = '<svg class="ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4.5 9h15"/><path d="M4.5 15h15"/></svg>';
    el('a-chrome', `<button type="button" class="pib wm-orb" data-a="more" aria-label="Menu & settings" title="Menu & settings">${menuSvg}</button><div class="mid"><button type="button" class="lab wm-inst" data-a="lab" title="Go to a book or chapter"><span></span><em title="Choose the Bible"></em></button></div><span class="wm-spacer" aria-hidden="true"></span>`);
    const lab = document.querySelector('.a-chrome .lab');
    if (lab) wirePillDrag(lab, sig);
    placePill();
    window.addEventListener('resize', placePill, sig);
    pillObs = new MutationObserver(placePill);
    pillObs.observe(root, { attributes: true, attributeFilter: ['class', 'style'] });
    hintT = setTimeout(() => showHintIfNeeded(0), 900);
    el('a-fade', '');
    el('a-caps', `<button type="button" class="pib" data-a="prevc" data-r aria-label="Previous chapter">${p.ic('chevL', 22)}</button><button type="button" class="pib" data-a="prevv" data-p aria-label="Previous verse">${p.ic('prevv', 21)}</button><button type="button" class="pib gold" data-a="pause" data-p aria-label="Pause">${p.ic('pause', 22)}</button><button type="button" class="pib" data-a="nextv" data-p aria-label="Next verse">${p.ic('nextv', 21)}</button><span class="sep" data-p></span>`
      + `<button type="button" class="ref" data-a="go">John 3:16</button><button type="button" class="pib" data-a="nextc" data-r aria-label="Next chapter">${p.ic('chevR', 22)}</button><span class="sep" data-r></span><button type="button" class="pib gold" data-a="read" data-r aria-label="Read aloud">${p.ic('speaker', 22)}</button><button type="button" class="pib" data-a="stop" data-p aria-label="Stop">${p.ic('stop', 20)}</button><div class="prog"><i></i></div>`);
    document.addEventListener('click', e => {
      const b = e.target.closest('.skel [data-a]'); if (!b) return; const a = b.dataset.a; e.stopPropagation();
      if (a === 'lab') { if (b._dragged) { b._dragged = false; return; } showChrome(false); return e.target.closest('em') ? TimotheosSkins.bible(p.par.top()) : TimotheosSkins.place(p.par.top()); }
      if (b.closest('.a-chrome')) showChrome(true);
      if (a === 'back') { const g = document.getElementById('gBack'); if (g && !g.disabled) g.click(); }
      else if (a === 'fwd') { const g = document.getElementById('gFwd'); if (g && !g.disabled) g.click(); }
      else if (a === 'go') { if (p.ttsInfo().busy && b.classList.contains('ref')) return; showChrome(false); p.goSheetGrid(); }
      else if (a === 'search') { showChrome(false); p.search(); }
      else if (a === 'more') { showChrome(false); more(); }
      else if (a === 'prevc') step(-1); else if (a === 'nextc') step(1);
      else if (a === 'read') readNow();
      else if (a === 'pause' || a === 'stop') TimotheosSpeech.control(a);
      else if (a === 'prevv') TimotheosSpeech.control('prev'); else if (a === 'nextv') TimotheosSpeech.control('next');
      refresh();
    }, Object.assign({ capture: true }, sig));
    // scrolling back up shows the bar again, scrolling on hides it
    let lastY = new WeakMap();
    document.addEventListener('scroll', e => { const t = e.target; if (!t.classList || !t.classList.contains('bvtext')) return; const y = t.scrollTop, y0 = lastY.get(t) || 0; lastY.set(t, y); compact(); if (y < 30) return; if (Math.abs(y - y0) > 12 && root.classList.contains('a-show')) showChrome(false); }, Object.assign({ capture: true, passive: true }, sig));
    window.addEventListener('tw-tts', refresh, sig);
    P().H.tap = onTap; P().H.hold = onHold;
    // the big title and the translation label above it are the way to the Bible browser too
    P().H.title = (tt, tg) => { const sec = tt.closest('.bv'), i = sec ? +sec.dataset.i || 0 : undefined; showChrome(false); if (tg.closest('small')) TimotheosSkins.bible(i); else TimotheosSkins.place(i); return true; };
    showChrome(true);
  }
  function unmount() { if (ac) ac.abort(); ac = null; if (pillObs) { pillObs.disconnect(); pillObs = null; } clearTimeout(hintT); const h = document.getElementById('wmPillHint'); if (h) h.remove(); els.forEach(e => e.remove()); els = []; root.classList.remove('a-show', 'a-compact'); clearTimeout(hideT); }
  window.SkinA = { mount, unmount, refresh, more, showChrome, placePill };
})();
