/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Edmund P. Valdez */
'use strict';
/* The interactive tour (a spotlight tour): the screen dims, the real button glows, a bubble explains it.
 * Back / Next / Skip on every step, and "Don't show tours again" on every step. The tour never takes the real
 * buttons away: a tap on the glowing button works as usual and the tour follows what it opened.
 *
 *   'first'  the tour of a first start (Help → Start the Tour plays it again)
 *   'news'   after an update: the new things of that version, one bubble each (NEWS below)
 *
 * Each new feature that has a place on screen needs its own step in NEWS (a version with no entry shows no tour).
 * Settings: tourOff (turns both tours off), tourIntro (the first tour was shown), tourVer (the version last toured). */
/* global state, save, SkinA, PUI, TimotheosTitlebar */
(function () {
  const root = document.documentElement;
  const $ = s => document.querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const phone = () => root.classList.contains('phone');
  const find = (sel, txt) => { const l = [...document.querySelectorAll(sel)]; return txt ? l.find(e => e.textContent.toLowerCase().includes(txt.toLowerCase())) || null : l[0] || null; };

  /* ---- helpers that open the things a step points at ---- */
  const openMenu = async i => { const b = $(`.tmenu[data-i="${i}"]`); if (!b) return; if (!$(`.tmdrop[data-i="${i}"]:not(.hidden)`)) b.click(); await wait(120); };
  const closeMenus = () => { try { if (window.TimotheosTitlebar) TimotheosTitlebar.close(); } catch (e) { /* none */ } };
  const showBar = async () => { try { SkinA.showChrome(true, false); } catch (e) { /* none */ } await wait(220); };
  const hideBar = () => { try { SkinA.showChrome(false); } catch (e) { /* none */ } };
  const openMore = async () => { if ($('#pSheet .ptiles')) return; try { hideBar(); SkinA.more(); } catch (e) { /* none */ } await wait(450); };
  const closeSheet = () => { try { if (window.PUI) PUI.closeSheet(); } catch (e) { /* none */ } };
  const tile = txt => () => find('#pSheet .ptile', txt);
  const pill = txt => () => find('#pSheet .pill', txt);
  const menuItem = (i, cmd) => () => $(`.tmdrop[data-i="${i}"] [data-cmd="${cmd}"]`);
  const menuSub = (i, txt) => () => find(`.tmdrop[data-i="${i}"] .tmsubbtn`, txt);

  /* ---- the steps: { t: title, x: text, el: what glows (selector or function), pre: opens it, post: tidies up } ---- */
  const FIRST_DESK = [
    { t: 'Welcome to Timotheos', x: 'A short tour of the main things: reading and switching Bibles, getting modules, Search, and My Study with My Topical Verses. You can tap the glowing buttons as you go. Skip ends the tour at any time.' },
    { t: 'Reading: go to a place', el: '.dgroup.isbv .navpill, .navpill, #refInput', x: 'Type a book, chapter and verse here (John 3:16, Exodus 1:13, Tob 1) and press Enter. The arrows beside it go to the previous and the next chapter.' },
    { t: 'Switching Bibles', el: '.dgroup.isbv .bvbible, .bvbible', x: 'Every Bible view shows its Bible\'s name. Click it to choose another Bible. You stay at the same verse, as long as that Bible has the book you are reading.' },
    { t: 'Getting modules', el: menuSub(0, 'Modules'), pre: () => openMenu(0), post: closeMenus, x: 'File → Modules: Download… fetches Bibles and books from the online repositories, Where to Get Them… explains where modules come from, Import… and Add Folder… use the module files you already have. The Library panel then lists your dictionaries, commentaries and books.' },
    { t: 'Search', el: menuItem(1, 'search'), pre: () => openMenu(1), post: closeMenus, x: 'View → Word Search looks for a word or phrase in your Bibles. The same menu has Bible Verse Search (by reference) and Word Search in Books and Modules (your whole library).' },
    { t: 'My Study and My Topical Verses', el: menuSub(0, 'My Study'), pre: () => openMenu(0), post: closeMenus, x: 'My Study holds your notes, highlights and bookmarks. A note is plain and stays in My Study. To collect verses under a topic, right-click a verse and choose Add to My Topical Verses: they appear as a dictionary called My Topical Verses in the Library.' },
    { t: 'Help is always here', el: menuItem(2, 'tour'), pre: () => openMenu(2), post: closeMenus, x: 'Help → User Guide explains everything in detail. Help → Start the Tour plays this tour again. Tours can be switched off in Options.' }
  ];
  const FIRST_PHONE = [
    { t: 'Welcome to Timotheos', x: 'A short tour of the main things: reading and switching Bibles, getting modules, Search, and My Study with My Topical Verses. You can tap the glowing buttons as you go. Skip ends the tour at any time.' },
    { t: 'Reading: go to a place', el: '.a-chrome .lab span', pre: showBar, post: hideBar, x: 'Tap the screen once to bring up the top bar. Tap the book and chapter (John 3) to choose Book, then Chapter, then Verse. To turn the page, swipe left or right, or use the Next chapter card at the end of the chapter.' },
    { t: 'Switching Bibles', el: '.a-chrome .lab em', pre: showBar, post: hideBar, x: 'Tap the screen once to bring up the top bar. The small name beside the book (for example KJV) is the Bible: tap it to choose another Bible. You stay at the same verse, as long as that Bible has the book.' },
    { t: 'The More menu', el: '.a-chrome [data-a="more"]', pre: showBar, post: hideBar, x: 'More opens everything else. The next steps look inside it.' },
    { t: 'Library and Modules', el: tile('Modules'), pre: openMore, x: 'Library shows your books, dictionaries and commentaries. Modules imports files, downloads Bibles and books from the online repositories, and points to your own module folders.' },
    { t: 'Search', el: tile('Bible search'), pre: openMore, x: 'Bible search finds a word or phrase in your Bibles. Book search looks through every book in your library.' },
    { t: 'My Study and My Topical Verses', el: tile('My Study'), pre: openMore, x: 'My Study holds your notes, highlights and bookmarks. Hold a verse and tap Add to My Topical Verses to collect it under a topic: the topics become a dictionary in the Library.' },
    { t: 'Help is always here', el: pill('Start the tour'), pre: openMore, post: closeSheet, x: 'Start the tour plays this tour again. The Help tile has the User Guide. Tours can be switched off in Options.' }
  ];
  const NEWS = {
    '0.6.188': {
      desk: [
        { t: 'New: Start the Tour', el: menuItem(2, 'tour'), pre: () => openMenu(2), post: closeMenus, x: 'This tour is new. Help → Start the Tour plays the first tour again. After each update a short tour like this one shows what is new. Both can be turned off: Skip, "Don\'t show tours again", or the switch in Options.' },
        { t: 'Changed: Check for Updates', el: menuItem(2, 'checkUpdates'), pre: () => openMenu(2), post: closeMenus, x: 'It now asks GitHub every time (no saved answer), says plainly when GitHub refuses (for example too many checks from a shared VPN address), and lists the versions it found.' }
      ],
      phone: [
        { t: 'New: Start the tour', el: pill('Start the tour'), pre: openMore, x: 'This tour is new. More → Start the tour plays the first tour again. After each update a short tour like this one shows what is new. Both can be turned off.' },
        { t: 'Two screens only', el: pill('Change screen'), pre: openMore, x: 'Clear Tabs and Study Desk were retired. Phones use Quiet Reader and tablets use Tablet Workbench. Change screen switches between the two.' },
        { t: 'Changed: Check for updates', el: tile('Help'), pre: openMore, post: closeSheet, x: 'Help → Check for updates now asks GitHub every time, says plainly when GitHub refuses, and lists the versions it found.' }
      ],
      more: 'Also new in this version: Word Search results show again below the search box on phones after Find; switching to a Bible that lacks the book you are reading keeps you where you are and says why; the Next chapter card at the end of a chapter is half the size.'
    }
  };

  /* ---- the screen ---- */
  let L = null, steps = [], at = 0, mode = '', busy = false, token = 0;

  function build() {
    const d = document.createElement('div'); d.id = 'twTour';
    d.innerHTML = '<div class="tt-bk" data-k="t"></div><div class="tt-bk" data-k="b"></div><div class="tt-bk" data-k="l"></div><div class="tt-bk" data-k="r"></div><div class="tt-hole"></div>'
      + '<div class="tt-bub" role="dialog" aria-live="polite"><div class="tt-n"></div><h3 class="tt-h"></h3><p class="tt-x"></p>'
      + '<div class="tt-bt"><button type="button" class="tt-skip" data-t="skip">Skip</button><span class="tt-gap"></span><button type="button" data-t="back">Back</button><button type="button" class="tt-go" data-t="next">Next</button></div>'
      + '<button type="button" class="tt-off" data-t="off">Don\'t show tours again</button></div>';
    document.body.appendChild(d);
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-t]'); if (!b) return; e.stopPropagation();
      const k = b.dataset.t;
      if (k === 'next') go(at + 1); else if (k === 'back') go(at - 1);
      else if (k === 'skip') end(); else if (k === 'off') { turnOff(); end(); }
    });
    return d;
  }
  // a selector list is tried part by part: the first part that is on screen wins (querySelector alone would take the first in the page, even a hidden one)
  const seen = e => !!(e && e.getClientRects().length);
  const target = s => { try { if (typeof s.el === 'function') { const e = s.el(); return seen(e) ? e : null; } if (!s.el) return null; for (const part of s.el.split(',')) { const e = [...document.querySelectorAll(part.trim())].find(seen); if (e) return e; } return null; } catch (e) { return null; } };

  function place() {
    if (!L) return; const s = steps[at]; if (!s) return;
    const W = innerWidth, H = innerHeight, el = target(s);
    let R = null;
    if (el) { try { el.scrollIntoView({ block: el.closest('#pSheet') ? 'start' : 'nearest', inline: 'nearest' }); } catch (e) { /* none */ } const r = el.getBoundingClientRect(); const p = 6; R = { x: Math.max(0, r.left - p), y: Math.max(0, r.top - p), w: Math.min(W, r.width + 2 * p), h: Math.min(H, r.height + 2 * p) }; }
    const set = (k, x, y, w, h) => { const b = L.querySelector(`.tt-bk[data-k="${k}"]`); b.style.cssText = `left:${x}px;top:${y}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`; };
    const hole = L.querySelector('.tt-hole');
    L.classList.toggle('tt-full', !R);
    if (R) {
      hole.style.cssText = `display:block;left:${R.x}px;top:${R.y}px;width:${R.w}px;height:${R.h}px`;
      set('t', 0, 0, W, R.y); set('b', 0, R.y + R.h, W, H - R.y - R.h); set('l', 0, R.y, R.x, R.h); set('r', R.x + R.w, R.y, W - R.x - R.w, R.h);
    } else { hole.style.display = 'none'; set('t', 0, 0, W, H); set('b', 0, 0, 0, 0); set('l', 0, 0, 0, 0); set('r', 0, 0, 0, 0); }
    const bub = L.querySelector('.tt-bub');
    L.querySelector('.tt-n').textContent = steps.length > 1 ? `${at + 1} of ${steps.length}` : '';
    L.querySelector('.tt-h').textContent = s.t; L.querySelector('.tt-x').textContent = s.x;
    L.querySelector('[data-t="back"]').style.visibility = at ? '' : 'hidden';
    L.querySelector('[data-t="next"]').textContent = at === steps.length - 1 ? 'Done' : (at === 0 && !R ? 'Start' : 'Next');
    bub.style.cssText = 'left:0;top:0;visibility:hidden';
    const bw = Math.min(W - 24, 340); bub.style.width = bw + 'px';
    let bh = bub.offsetHeight, x, y, mh = '';
    if (!R) { x = (W - bw) / 2; y = Math.max(12, (H - bh) / 2); }
    else {
      x = Math.min(Math.max(12, R.x + R.w / 2 - bw / 2), W - bw - 12);
      const below = H - (R.y + R.h) - 22, above = R.y - 22;
      if (bh <= below) y = R.y + R.h + 14;
      else if (bh <= above) y = R.y - bh - 14;
      else {   // neither side has room for the whole bubble: it takes the roomier side and scrolls inside
        const useBelow = below >= above, sp = Math.max(120, useBelow ? below : above); bh = Math.min(bh, sp); mh = `max-height:${sp}px;overflow-y:auto;`;
        y = useBelow ? R.y + R.h + 14 : Math.max(8, R.y - bh - 14);
      }
    }
    bub.style.cssText = `${mh}left:${x}px;top:${y}px;width:${bw}px;visibility:visible`;
  }

  async function go(n) {
    if (busy || !L) return; busy = true; const my = token;
    try {
      const prev = steps[at]; if (prev && prev.post && n !== at) { try { prev.post(); } catch (e) { /* none */ } await wait(120); }
      if (n < 0) n = 0;
      if (n >= steps.length) { busy = false; return end(); }
      at = n; const s = steps[at];
      if (s.pre) { try { await s.pre(); } catch (e) { /* none */ } }
      for (let k = 0; k < 8 && s.el && !target(s) && my === token; k++) await wait(80);
      if (my === token) { place(); setTimeout(() => { if (my === token && L) place(); }, 450); }   // again once a sheet or menu has finished sliding in
    } finally { busy = false; }
  }
  function end() {
    token++; const s = steps[at]; if (s && s.post) { try { s.post(); } catch (e) { /* none */ } }
    closeMenus(); if (phone()) { closeSheet(); hideBar(); }
    if (L) { L.remove(); L = null; }
    window.removeEventListener('resize', place); document.removeEventListener('click', onReal, true);
    steps = []; mode = '';
  }
  // a tap on the real, glowing button works as usual: afterwards the bubble follows what it opened
  function onReal(e) { if (!L || e.target.closest('#twTour')) return; setTimeout(() => { if (L) place(); }, 380); }

  function turnOff() { if (typeof save === 'function') save({ tourOff: true }); syncSwitch(); }
  function syncSwitch() { const c = $('#tourOn'); if (c && state && state.settings) c.checked = !state.settings.tourOff; }

  function start(kind) {
    if (L) return;
    const cur = String((state.settings && state.settings.version) || '');
    let list;
    if (kind === 'news') { const n = NEWS[cur]; if (!n) return; list = (phone() ? n.phone : n.desk).slice(); if (n.more) list.push({ t: 'Also in this version', x: n.more }); list.unshift({ t: `What is new in ${cur}`, x: 'A short tour of what changed. Skip ends it at any time.' }); }
    else list = (phone() ? FIRST_PHONE : FIRST_DESK).slice();
    if (kind !== 'news') list.push({ t: 'That is the tour', x: 'After each update a short tour shows what is new. Skip it any time, or switch tours off in Options. Start the tour in Help plays this one again.' });
    steps = list; at = -1; mode = kind; L = build();
    if (typeof save === 'function') save(kind === 'news' ? { tourVer: cur } : { tourIntro: true, tourVer: cur });
    window.addEventListener('resize', place); document.addEventListener('click', onReal, true);
    at = 0; busy = false; go(0);
  }

  // nothing is shown over a dialog, the start-up cover or another message: wait until the screen is quiet
  async function quiet() {
    for (let k = 0; k < 80; k++) {
      const ok = !document.getElementById('skPick') && !document.getElementById('skNote') && !document.getElementById('pSheet')
        && !document.querySelector('.modal:not(.hidden)') && document.querySelector('.bv') && (!phone() || (document.querySelector('.a-caps') && root.classList.contains('sk-boot-done')));
      if (ok) return true; await wait(500);
    }
    return false;
  }
  async function auto() {
    const s = state && state.settings; if (!s) return;
    const cur = String(s.version || ''); if (!cur) return;
    wireSwitch();
    if (s.tourOff) { if (s.tourVer !== cur) save({ tourVer: cur }); return; }
    if (!s.tourIntro) { if (await quiet()) { await wait(600); start('first'); } return; }
    if (s.tourVer !== cur) { if (!NEWS[cur]) { save({ tourVer: cur }); return; } if (await quiet()) { await wait(600); start('news'); } }
  }
  function wireSwitch() {
    const c = $('#tourOn'); if (!c || c.dataset.w) return; c.dataset.w = '1'; syncSwitch();
    c.onchange = () => { save({ tourOff: !c.checked }); };
  }

  window.TimotheosTour = { start, auto, wireSwitch, syncSwitch, active: () => !!L, news: () => NEWS };
})();
